import { Inject, Injectable } from '@nestjs/common';
import { and, asc, desc, eq, isNull, ne, type SQL, sql } from 'drizzle-orm';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import type pg from 'pg';
import { SEND_LEASE_MS } from '../channels/message-sender.js';
import { describeError, withoutCustomerData } from '../conversations/data-error.js';
import { type Db, type Tx, withTransaction } from '../db/client.js';
import { DATABASE_POOL, InjectDb } from '../db/database.module.js';
import {
  conversations,
  customers,
  DEAL_IS_OPEN,
  dealEvents,
  deals,
  leads,
  messages,
  offers,
} from '../db/schema.js';
import { SettingsService } from '../settings/settings.service.js';
import {
  autoMove,
  type DealDetails,
  type DealFacts,
  detailsOf,
  factsSinceOfNew,
  latestConversation,
  type MainLead,
  movedAtOf,
  readSearch,
  stageBackToAuto,
} from './deal-facts.js';

/**
 * How far back a read looks (section 5.1, К1): a message becomes `sent` after its lease, without
 * touching the conversation, so a run during a send would miss that fact for good.
 */
export const DEAL_SWEEP_LOOKBACK_MS = SEND_LEASE_MS + 120_000;
/** A conversation with a message of the customer this recent may open a deal (section 4.3). */
export const DEAL_SWEEP_NEW_WINDOW_DAYS = 7;
/** Units of work in a run, over the three steps; the rest come in the next minute. */
export const DEAL_SWEEP_LIMIT = 500;
export const DEAL_SWEEP_MAX_MS = 45_000;
const DAY_MS = 86_400_000;

const epochMs = (value: SQL) => sql`floor(extract(epoch from ${value}) * 1000)::float8`;
const dateOf = (ms: number | null): Date | null => (ms === null ? null : new Date(ms));

/** The leads no deal holds; the erased customers' are left out of the query, and of the limit (К2). */
export function leadsWithoutDeal(limit: number): SQL {
  return sql`select l.id, l.customer_id as "customerId", l.conversation_id as "conversationId",
      ${epochMs(sql`l.created_at`)} as "createdAtMs", v.channel
    from leads l
    join customers c on c.id = l.customer_id
    join conversations v on v.id = l.conversation_id
    where l.deal_id is null and c.erased_at is null
    order by l.created_at, l.id
    limit ${limit}`;
}

/**
 * The conversations that open a deal now (section 4.3). `last_message_at` is here for its index: it
 * is never earlier than the customer's latest message.
 */
export function conversationsForNewDeal(cutoff: Date, quietDays: number, limit: number): SQL {
  const since = cutoff.toISOString();
  return sql`select "conversationId", "customerId", channel from (
      select distinct on (v.customer_id) v.id as "conversationId", v.customer_id as "customerId",
        v.channel, v.last_customer_message_at as written_at
      from conversations v
      join customers c on c.id = v.customer_id
      left join lateral (
        select d.id, d.closed_at from deals d where d.customer_id = v.customer_id
        order by d.closed_at desc nulls last limit 1
      ) prev on true
      where v.last_message_at > ${since}::timestamptz
        and v.last_customer_message_at > ${since}::timestamptz
        and c.erased_at is null
        and not exists (
          select 1 from deals o where o.customer_id = v.customer_id
            and o.stage not in ('returned', 'lost')
        )
        and (
          prev.id is null
          or v.last_customer_message_at > prev.closed_at + make_interval(days => ${quietDays}::int)
          or exists (
            select 1 from ai_runs r join tool_calls t on t.ai_run_id = r.id
            where r.conversation_id = v.id and t.created_at > prev.closed_at
              and t.name in ('search_tours', 'suggest_destinations', 'create_lead')
          )
        )
      order by v.customer_id, v.last_customer_message_at desc, v.id
    ) picked
    order by written_at, "conversationId"
    limit ${limit}`;
}

/** The open deals of not erased customers where a conversation changed within the lookback. */
export function openDealsChanged(limit: number): SQL {
  return sql`select d.id, d.customer_id as "customerId"
    from deals d
    join customers c on c.id = d.customer_id
    where d.stage not in ('returned', 'lost')
      and c.erased_at is null
      and (
        d.synced_at is null
        or exists (
          select 1 from conversations v
          where v.customer_id = d.customer_id
            and v.updated_at > d.synced_at - make_interval(secs => ${DEAL_SWEEP_LOOKBACK_MS / 1_000}::double precision)
        )
      )
    order by d.synced_at nulls first, d.id
    limit ${limit}`;
}

/** The earliest fact of each kind later than `facts_since`, over every conversation of the customer. */
function factsOfDeal(dealId: string): SQL {
  const conversationOf = sql`v.customer_id = d.customer_id`;
  return sql`select
      (select ${epochMs(sql`min(m.occurred_at)`)} from messages m
        join conversations v on v.id = m.conversation_id
        where ${conversationOf} and m.author = 'customer' and m.occurred_at > d.facts_since
      ) as "customerMessageMs",
      (select ${epochMs(sql`min(m.occurred_at)`)} from messages m
        join conversations v on v.id = m.conversation_id
        where ${conversationOf} and m.author in ('ai', 'manager')
          and m.status in ('sent', 'delivered', 'read') and m.occurred_at > d.facts_since
      ) as "replyMs",
      (select ${epochMs(sql`min(o.shown_at)`)} from conversation_offers o
        join conversations v on v.id = o.conversation_id
        where ${conversationOf} and o.shown_at > d.facts_since
      ) as "offersShownMs",
      (select ${epochMs(sql`min(t.created_at)`)} from tool_calls t
        join ai_runs r on r.id = t.ai_run_id
        join conversations v on v.id = r.conversation_id
        where ${conversationOf} and t.created_at > d.facts_since
          and (
            (t.name = 'get_offer_details' and t.status = 'ok')
            or (t.name = 'create_lead' and t.status = 'ok'
                and t.output ->> 'status' in ('price_changed', 'unavailable'))
          )
      ) as "offerChosenMs",
      (select ${epochMs(sql`min(l.created_at)`)} from leads l
        where l.customer_id = d.customer_id and l.created_at > d.facts_since
      ) as "leadMs",
      (select t.input from tool_calls t
        join ai_runs r on r.id = t.ai_run_id
        join conversations v on v.id = r.conversation_id
        where ${conversationOf} and t.name = 'search_tours' and t.status = 'ok'
          and t.output ->> 'status' in ('found', 'nothing_found')
          and t.created_at > d.facts_since
        order by t.created_at desc, t.id desc limit 1
      ) as "lastSearch"
    from deals d where d.id = ${dealId}`;
}

type LeadRow = {
  id: string;
  customerId: string;
  conversationId: string;
  createdAtMs: number;
  channel: string;
};
type ConversationRow = { conversationId: string; customerId: string; channel: string };
type DealRow = { id: string; customerId: string };
type FactsRow = {
  customerMessageMs: number | null;
  replyMs: number | null;
  offersShownMs: number | null;
  offerChosenMs: number | null;
  leadMs: number | null;
  lastSearch: Record<string, unknown> | null;
};

export interface SweepOptions {
  /** The moment of the run, for a test; otherwise the clock at each piece of work. */
  at?: Date;
  /** Aborted when the job is taken away (its time is up). */
  signal?: AbortSignal | undefined;
  /** Units of work; DEAL_SWEEP_LIMIT by default. */
  limit?: number;
}

/** What one run did: counts only (the output of the job). */
export interface SweepOutcome {
  /** Leads linked to a deal. */
  leads: number;
  /** New deals. */
  created: number;
  /** Open deals read. */
  read: number;
  /** Stage changes. */
  moved: number;
  /** Pieces of work that failed (each logged by code and id). */
  failed: number;
  /** Ran out of the limit or the time: the rest come in the next minute. */
  stopped: boolean;
}

/**
 * `deal.sweep` (stage 8, part 2; the spec of the CRM, section 5.1), once a minute: what AI, the
 * channels and the managers already wrote becomes the stages of the deals, with no write on the
 * way of a reply. Three steps — the leads without a deal, the new deals, the open deals where a
 * conversation changed — one short transaction per row: a row that fails is one line of the log
 * and the others go on. The order of the locks: customer, deal, lead (the map, section 6).
 */
@Injectable()
export class DealSweep {
  constructor(
    @InjectDb() private readonly db: Db,
    @Inject(DATABASE_POOL) private readonly pool: pg.Pool,
    @Inject(SettingsService) private readonly settings: Pick<SettingsService, 'get'>,
    @InjectPinoLogger(DealSweep.name) private readonly logger: PinoLogger,
  ) {}

  async run(options: SweepOptions = {}): Promise<SweepOutcome> {
    const started = performance.now();
    const now = () => options.at ?? new Date();
    const outcome: SweepOutcome = {
      leads: 0,
      created: 0,
      read: 0,
      moved: 0,
      failed: 0,
      stopped: false,
    };
    let left = options.limit ?? DEAL_SWEEP_LIMIT;
    const canGoOn = (): boolean => {
      if (
        left > 0 &&
        options.signal?.aborted !== true &&
        performance.now() - started < DEAL_SWEEP_MAX_MS
      ) {
        return true;
      }
      outcome.stopped = true;
      return false;
    };
    /** Runs `work` for each row, each failure a line of the log with the step and the id. */
    const forEach = async <T>(
      rows: readonly T[],
      step: 'lead' | 'new' | 'read',
      idOf: (row: T) => string,
      work: (row: T) => Promise<void>,
    ) => {
      for (const row of rows) {
        if (!canGoOn()) return;
        left -= 1;
        try {
          await work(row);
        } catch (error) {
          outcome.failed += 1;
          this.logger.warn(
            { step, id: idOf(row), reason: describeError(error) },
            'deal.sweep could not handle a row',
          );
        }
      }
    };

    const quietDays = await this.settings.get('crm.newDealQuietDays');
    if (canGoOn()) {
      const { rows } = await this.#read<LeadRow>(leadsWithoutDeal(left));
      await forEach(
        rows,
        'lead',
        (lead) => lead.id,
        async (lead) => {
          const created = await this.#linkLead(lead, now());
          outcome.leads += created === 'none' ? 0 : 1;
          outcome.created += created === 'created' ? 1 : 0;
        },
      );
    }
    if (canGoOn()) {
      const cutoff = new Date(now().getTime() - DEAL_SWEEP_NEW_WINDOW_DAYS * DAY_MS);
      const { rows } = await this.#read<ConversationRow>(
        conversationsForNewDeal(cutoff, quietDays, left),
      );
      await forEach(
        rows,
        'new',
        (row) => row.conversationId,
        async (row) => {
          if (await this.#openFromMessage(row, cutoff, now())) outcome.created += 1;
        },
      );
    }
    if (canGoOn()) {
      const { rows } = await this.#read<DealRow>(openDealsChanged(left));
      await forEach(
        rows,
        'read',
        (deal) => deal.id,
        async (deal) => {
          outcome.read += 1;
          if (await this.#readDeal(deal, now())) outcome.moved += 1;
        },
      );
    }
    return outcome;
  }

  #read<T extends Record<string, unknown>>(query: SQL) {
    return withoutCustomerData('read the rows of deal.sweep', () => this.db.execute<T>(query));
  }

  /**
   * The customer, `FOR KEY SHARE` so an erasure (`FOR UPDATE`) is waited for and seen; undefined
   * when erased or gone. Not `FOR SHARE`: a reply of the AI locks its conversation and then writes
   * this row, and the insert of a deal takes the conversation's key: that is a deadlock.
   */
  async #customer(tx: Tx, customerId: string) {
    const [customer] = await tx
      .select({ erasedAt: customers.erasedAt })
      .from(customers)
      .where(eq(customers.id, customerId))
      .for('key share');
    return customer === undefined || customer.erasedAt !== null ? undefined : customer;
  }

  async #openDeal(tx: Tx, customerId: string): Promise<string | undefined> {
    const [open] = await tx
      .select({ id: deals.id })
      .from(deals)
      .where(and(eq(deals.customerId, customerId), DEAL_IS_OPEN))
      .for('update');
    return open?.id;
  }

  /**
   * A new deal (section 4.3): `facts_since` by the kinds of К3; the unique index of the open deals
   * makes a rival insert one of the two. Undefined when a deal was opened meanwhile.
   */
  async #create(
    tx: Tx,
    values: {
      customerId: string;
      conversationId: string;
      channel: string;
      stage: 'new_contact' | 'lead';
      fact: 'customer_message' | 'lead_created';
      leadAt: Date | null;
      cutoff: Date;
      at: Date;
    },
  ): Promise<string | undefined> {
    const [previous] = await tx
      .select({ id: deals.id, closedAt: deals.closedAt })
      .from(deals)
      .where(eq(deals.customerId, values.customerId))
      .orderBy(sql`${deals.closedAt} desc nulls last`)
      .limit(1);
    const [first] = await tx
      .select({ occurredAt: messages.occurredAt })
      .from(messages)
      .where(
        and(
          eq(messages.conversationId, values.conversationId),
          eq(messages.author, 'customer'),
          sql`${messages.occurredAt} > ${values.cutoff.toISOString()}::timestamptz`,
        ),
      )
      .orderBy(asc(messages.occurredAt))
      .limit(1);
    const [created] = await tx
      .insert(deals)
      .values({
        customerId: values.customerId,
        conversationId: values.conversationId,
        previousDealId: previous?.id ?? null,
        stage: values.stage,
        stageSource: 'auto',
        stageChangedAt: values.at,
        factsSince: factsSinceOfNew(
          previous?.closedAt ?? null,
          first?.occurredAt ?? null,
          values.leadAt,
          values.at,
        ),
        touchedAt: values.at,
        createdAt: values.at,
      })
      .onConflictDoNothing()
      .returning({ id: deals.id });
    if (created === undefined) return undefined;
    await tx.insert(dealEvents).values({
      dealId: created.id,
      at: values.at,
      kind: 'created',
      actor: 'auto',
      toStage: values.stage,
      fact: values.fact,
    });
    return created.id;
  }

  /** Step 1: links the lead; `created` when that opened a deal, `none` when the customer is gone. */
  async #linkLead(lead: LeadRow, at: Date): Promise<'linked' | 'created' | 'none'> {
    const linked = await withTransaction(this.pool, async (tx) => {
      if ((await this.#customer(tx, lead.customerId)) === undefined) return 'none';
      let dealId = await this.#openDeal(tx, lead.customerId);
      let outcome: 'linked' | 'created' = 'linked';
      if (dealId === undefined) {
        dealId = await this.#create(tx, {
          customerId: lead.customerId,
          conversationId: lead.conversationId,
          channel: lead.channel,
          stage: 'lead',
          fact: 'lead_created',
          leadAt: new Date(lead.createdAtMs),
          cutoff: new Date(at.getTime() - DEAL_SWEEP_NEW_WINDOW_DAYS * DAY_MS),
          at,
        });
        if (dealId === undefined) {
          dealId = await this.#openDeal(tx, lead.customerId);
          if (dealId === undefined) return 'none';
        } else {
          outcome = 'created';
        }
      }
      await tx
        .update(leads)
        .set({ dealId })
        .where(and(eq(leads.id, lead.id), isNull(leads.dealId)));
      // Read again by step 3: the lead may come long after its conversation last changed.
      await tx.update(deals).set({ syncedAt: null }).where(eq(deals.id, dealId));
      return outcome;
    });
    if (linked === 'created') await this.#noteInstagram(lead.channel, lead.customerId);
    return linked;
  }

  /** Step 2: a deal for a customer who wrote; false when one was opened meanwhile. */
  async #openFromMessage(row: ConversationRow, cutoff: Date, at: Date): Promise<boolean> {
    const opened = await withTransaction(this.pool, async (tx) => {
      if ((await this.#customer(tx, row.customerId)) === undefined) return false;
      if ((await this.#openDeal(tx, row.customerId)) !== undefined) return false;
      const created = await this.#create(tx, {
        customerId: row.customerId,
        conversationId: row.conversationId,
        channel: row.channel,
        stage: 'new_contact',
        fact: 'customer_message',
        leadAt: null,
        cutoff,
        at,
      });
      return created !== undefined;
    });
    if (opened) await this.#noteInstagram(row.channel, row.customerId);
    return opened;
  }

  /**
   * The source of a customer of Instagram, when empty (section 4.2): a statement of its own after
   * the deal's commit, so the row of the customer is never written while this job holds another.
   */
  async #noteInstagram(channel: string, customerId: string): Promise<void> {
    if (channel !== 'instagram') return;
    await this.db
      .update(customers)
      .set({ source: 'instagram' })
      .where(
        and(eq(customers.id, customerId), isNull(customers.source), isNull(customers.erasedAt)),
      );
  }

  /** Step 3: everything the facts say about one open deal. True when its stage moved. */
  #readDeal(row: DealRow, at: Date): Promise<boolean> {
    return withTransaction(this.pool, async (tx) => {
      if ((await this.#customer(tx, row.customerId)) === undefined) return false;
      const [deal] = await tx
        .select()
        .from(deals)
        .where(and(eq(deals.id, row.id), DEAL_IS_OPEN))
        .for('update');
      if (deal === undefined) return false;

      const { rows: factRows } = await tx.execute<FactsRow>(factsOfDeal(deal.id));
      const fact = factRows[0];
      const facts: DealFacts = {
        customerMessageAt: dateOf(fact?.customerMessageMs ?? null),
        replyAt: dateOf(fact?.replyMs ?? null),
        offersShownAt: dateOf(fact?.offersShownMs ?? null),
        offerChosenAt: dateOf(fact?.offerChosenMs ?? null),
        leadAt: dateOf(fact?.leadMs ?? null),
      };

      const change: Partial<typeof deals.$inferInsert> = { syncedAt: at };
      const events: (typeof dealEvents.$inferInsert)[] = [];

      const conversationRows = await tx
        .select({
          id: conversations.id,
          mode: conversations.mode,
          modeChangedAt: conversations.modeChangedAt,
          assignedManagerId: conversations.assignedManagerId,
          lastCustomerMessageAt: conversations.lastCustomerMessageAt,
        })
        .from(conversations)
        .where(eq(conversations.customerId, deal.customerId));
      const conversation = latestConversation(conversationRows, deal.conversationId);
      if (conversation !== undefined && conversation.id !== deal.conversationId) {
        change.conversationId = conversation.id;
      }

      let stageSource = deal.stageSource;
      if (conversation !== undefined && stageBackToAuto(deal, conversation)) {
        stageSource = 'auto';
        change.stageSource = 'auto';
      }

      const move = autoMove({ ...deal, stageSource }, facts);
      if (move !== null) {
        const movedAt = movedAtOf(move.at, deal.createdAt);
        change.stage = move.stage;
        change.stageChangedAt = movedAt;
        events.push({
          dealId: deal.id,
          at: movedAt,
          kind: 'stage',
          actor: 'auto',
          fromStage: deal.stage,
          toStage: move.stage,
          fact: move.fact,
        });
      }

      if (
        deal.assignedManagerId === null &&
        conversation !== undefined &&
        conversation.assignedManagerId !== null
      ) {
        change.assignedManagerId = conversation.assignedManagerId;
        events.push({
          dealId: deal.id,
          at,
          kind: 'assigned',
          actor: 'auto',
          managerId: conversation.assignedManagerId,
        });
      }

      if (!deal.detailsByManager) {
        const lastSearch = fact?.lastSearch ?? null;
        const search = lastSearch === null ? null : readSearch(lastSearch);
        const current: DealDetails = {
          destination: deal.destination,
          tripFrom: deal.tripFrom,
          tripTo: deal.tripTo,
          amount: deal.amount,
          currency: deal.currency,
        };
        const details = detailsOf(current, search, await this.#mainLead(tx, deal.id));
        if (details.destination !== current.destination) change.destination = details.destination;
        if (details.tripFrom !== current.tripFrom) change.tripFrom = details.tripFrom;
        if (details.tripTo !== current.tripTo) change.tripTo = details.tripTo;
        if (details.amount !== current.amount || details.currency !== current.currency) {
          change.amount = details.amount;
          change.currency = details.currency;
        }
      }

      await tx.update(deals).set(change).where(eq(deals.id, deal.id));
      if (events.length > 0) await tx.insert(dealEvents).values(events);
      return move !== null;
    });
  }

  /** The newest paid lead of the deal, else the newest not cancelled (section 4.1). */
  async #mainLead(tx: Tx, dealId: string): Promise<MainLead | null> {
    const [lead] = await tx
      .select({
        priceAtRecheck: leads.priceAtRecheck,
        priceAtSearch: leads.priceAtSearch,
        currency: leads.currency,
        checkIn: offers.checkIn,
        nights: offers.nights,
        resortName: offers.resortName,
      })
      .from(leads)
      .innerJoin(offers, eq(offers.id, leads.offerId))
      .where(and(eq(leads.dealId, dealId), ne(leads.status, 'cancelled')))
      .orderBy(
        sql`case ${leads.status} when 'paid' then 0 else 1 end`,
        desc(leads.createdAt),
        desc(leads.id),
      )
      .limit(1);
    if (lead === undefined) return null;
    return {
      checkIn: lead.checkIn,
      nights: lead.nights,
      resortName: lead.resortName,
      price: lead.priceAtRecheck ?? lead.priceAtSearch,
      currency: lead.currency,
    };
  }
}
