import {
  CRM_PAGE_SIZE,
  CRM_TABS,
  type CrmCounts,
  type CrmCountsQuery,
  type CrmFilter,
  type CrmRow,
  type CrmRowsQuery,
  type CrmRowsResponse,
  type CrmTab,
  DEAL_ALL_STAGES,
  type DealSort,
  type DealStage,
  PREVIEW_MAX_LENGTH,
  TODAY_KINDS,
  type TodayKind,
  type UnheldCustomer,
} from '@amin/contracts';
import { Injectable } from '@nestjs/common';
import { and, desc, eq, inArray, isNull, type SQL, sql } from 'drizzle-orm';
import { avatarUrlOf } from '../conversations/conversations-reader.js';
import { withoutCustomerData } from '../conversations/data-error.js';
import { waitsForHolder } from '../customers/customer-holder.js';
import { CustomerHolders } from '../customers/customer-holders.js';
import { contains } from '../customers/customer-search.js';
import { customerListSearch, LAST_CONTACT } from '../customers/customers-list.js';
import type { Db } from '../db/client.js';
import { InjectDb } from '../db/database.module.js';
import {
  conversations,
  customers,
  customerTags,
  deals,
  leads,
  managers,
  messages,
  offers,
} from '../db/schema.js';
import { microsOf } from '../db/time-cursor.js';
import { LEAD_HOTEL, LEAD_PRICE } from '../leads/lead-fields.js';
import { assigneeOf, daysAgo, DEAL_IS_CLOSED, STAGE_RANK, tripMonthOf } from './deals-reader.js';
import { DealsReader } from './deals-reader.js';
import { type Ranked, TodayReader, withJunior } from './today-reader.js';

/*
 * The CRM on one page (stage 10, part 62; task 11): one row — one customer with the current affair,
 * the open deal, else the latest one. Everything is read from what «Сделки», «Клиенты», «Сегодня»
 * and «Без ответственного» read; nothing is written. Errors carry no customer's data.
 */

/** The current deal of the customer: the open one (one at most), else the newest. */
const CURRENT_DEAL = sql.raw(
  `(select "d"."id" from "deals" "d" where "d"."customer_id" = "customers"."id" order by ("d"."stage" not in ('returned', 'lost')) desc, "d"."created_at" desc, "d"."id" desc limit 1)`,
);
/** The conversation the customer wrote to last. */
const LATEST_CONVERSATION = sql.raw(
  `(select "v"."id" from "conversations" "v" where "v"."customer_id" = "customers"."id" order by "v"."last_message_at" desc nulls last, "v"."id" desc limit 1)`,
);

/** The Instagram username: the one a manager wrote, else the one the channel gave. */
const INSTAGRAM = sql<
  string | null
>`coalesce(${customers.instagram}, (select i.external_id from customer_identities i where i.customer_id = ${customers.id} and i.channel = 'instagram' and i.kind = 'instagram_username' order by i.created_at limit 1))`;
const TAGS = sql<
  string[]
>`array(select t.tag from customer_tags t where t.customer_id = ${customers.id} order by t.tag)`;

/** The last move, as «Сделки» counts it; a customer without a deal — since added. */
const MOVED_AT = sql`greatest(${deals.stageChangedAt}, ${deals.touchedAt}, ${conversations.lastMessageAt}, ${customers.createdAt})`;
/** Since when the customer is silent. */
const SILENT_SINCE = sql`coalesce(${conversations.lastCustomerMessageAt}, ${conversations.createdAt}, ${deals.createdAt}, ${customers.createdAt})`;

/** Open or no deal, not in the archive, not erased. */
const IN_WORK = sql`(${customers.archivedAt} is null and ${customers.erasedAt} is null and (${deals.id} is null or not (${DEAL_IS_CLOSED})))`;
const FINISHED = sql`(${customers.archivedAt} is not null or ${DEAL_IS_CLOSED})`;

interface SortOf {
  readonly value: SQL;
  readonly direction: 'asc' | 'desc';
  readonly nullable: boolean;
  readonly cursorText: SQL<string | null>;
  readonly fromCursor: (text: string) => SQL;
}

const byTime = (value: SQL, direction: 'asc' | 'desc'): SortOf => ({
  value,
  direction,
  nullable: false,
  cursorText: microsOf(value),
  fromCursor: (text) => sql`('epoch'::timestamptz + ${text}::bigint * interval '1 microsecond')`,
});

/** The orders of «Сделки», by the customer: a customer without a deal has no stage, dates, sum. */
const SORTS: Record<DealSort, SortOf> = {
  moved: byTime(MOVED_AT, 'desc'),
  silent: byTime(SILENT_SINCE, 'asc'),
  created: byTime(sql`coalesce(${deals.createdAt}, ${customers.createdAt})`, 'desc'),
  stage: {
    value: STAGE_RANK,
    direction: 'asc',
    nullable: true,
    cursorText: sql<string | null>`${STAGE_RANK}::text`,
    fromCursor: (text) => sql`${text}::int`,
  },
  tripFrom: {
    value: sql`${deals.tripFrom}`,
    direction: 'asc',
    nullable: true,
    cursorText: sql<string | null>`(${deals.tripFrom} - date '1970-01-01')::text`,
    fromCursor: (text) => sql`(date '1970-01-01' + ${text}::int)`,
  },
  amount: {
    value: sql`${deals.amount}`,
    direction: 'desc',
    nullable: true,
    cursorText: sql<string | null>`${deals.amount}::text`,
    fromCursor: (text) => sql`${text}::numeric`,
  },
};

function orderOf(sort: SortOf): SQL[] {
  const direction = sql.raw(sort.direction);
  return [sql`${sort.value} ${direction} nulls last`, sql`${customers.id} ${direction}`];
}

function afterCursor(sort: SortOf, before: string): SQL {
  const value = before.slice(before.indexOf('_') + 1, before.lastIndexOf('_'));
  const id = sql`${before.slice(before.lastIndexOf('_') + 1)}::uuid`;
  const beyond = sql.raw(sort.direction === 'desc' ? '<' : '>');
  if (value === 'null') return sql`(${isNull(sort.value)} and ${customers.id} ${beyond} ${id})`;
  const further = sql`(${sort.value}, ${customers.id}) ${beyond} (${sort.fromCursor(value)}, ${id})`;
  return sort.nullable ? sql`(${further} or ${isNull(sort.value)})` : further;
}

/** The search: the customer's names, numbers, Instagram and tags, or the hotel of a lead. */
function searchOf(q: string): SQL {
  const pattern = contains(q);
  return sql`(${customerListSearch(q)} or exists (select 1 from ${leads} left join ${offers} on ${offers.id} = ${leads.offerId} where ${leads.customerId} = ${customers.id} and ${LEAD_HOTEL} ilike ${pattern}))`;
}

/**
 * The filters of «Сделки», of the customer and the current deal. A contact marked «Не клиент»
 * (stage 10, part 106) is in no tab, no count and no list of the CRM.
 */
function filtersOf(filter: CrmFilter, managerId: string, withStages = true): SQL | undefined {
  return and(
    isNull(customers.notCustomer),
    !withStages || filter.stages === undefined ? undefined : inArray(deals.stage, filter.stages),
    filter.assignee === undefined ? undefined : assigneeOf(filter.assignee, managerId),
    filter.channel === undefined ? undefined : eq(conversations.channel, filter.channel),
    filter.destination === undefined
      ? undefined
      : sql`${deals.destination} ilike ${contains(filter.destination)}`,
    filter.tripMonth === undefined ? undefined : tripMonthOf(filter.tripMonth),
    filter.minSilentDays === undefined
      ? undefined
      : sql`${SILENT_SINCE} <= ${daysAgo(filter.minSilentDays)}`,
    filter.minIdleDays === undefined
      ? undefined
      : sql`${MOVED_AT} <= ${daysAgo(filter.minIdleDays)}`,
    filter.tag === undefined
      ? undefined
      : sql`exists (select 1 from ${customerTags} where ${customerTags.customerId} = ${customers.id} and ${customerTags.tag} = ${filter.tag})`,
    filter.source === undefined ? undefined : eq(customers.source, filter.source),
    filter.leadStatus === undefined
      ? undefined
      : sql`exists (select 1 from ${leads} where ${leads.customerId} = ${customers.id} and ${leads.status} = ${filter.leadStatus})`,
    filter.q === undefined ? undefined : searchOf(filter.q),
  );
}

/** The condition of a tab; `action` — the customers of the queue. */
function tabOf(tab: CrmTab, managerId: string, queued: readonly string[]): SQL {
  switch (tab) {
    case 'action':
      return queued.length === 0 ? sql`false` : inArray(customers.id, [...queued]);
    case 'unheld':
      return waitsForHolder();
    case 'mine':
      return sql`(${IN_WORK} and ${eq(customers.managerId, managerId)})`;
    case 'open':
      return IN_WORK;
    case 'closed':
      return FINISHED;
  }
}

/** The customers with their current deal and conversation. */
function customerRows(
  db: Db,
  where: SQL | undefined,
  order: SQL[],
  limit: number,
  cursor: SQL<string | null>,
) {
  return db
    .select({
      id: customers.id,
      name: customers.name,
      manualName: customers.manualName,
      phone: customers.phone,
      contactName: customers.contactName,
      whatsappName: customers.whatsappName,
      avatarKey: customers.avatarKey,
      profileCheckedAt: customers.profileCheckedAt,
      erasedAt: customers.erasedAt,
      instagram: INSTAGRAM,
      source: customers.source,
      tags: TAGS,
      archivedAt: customers.archivedAt,
      holderId: managers.id,
      holderName: managers.name,
      dealId: deals.id,
      conversationId: conversations.id,
      channel: conversations.channel,
      lastContactMs: sql<number>`floor(extract(epoch from ${LAST_CONTACT}) * 1000)::float8`,
      cursorValue: cursor,
    })
    .from(customers)
    .leftJoin(deals, sql`${deals.id} = ${CURRENT_DEAL}`)
    .leftJoin(
      conversations,
      sql`${conversations.id} = coalesce(${deals.conversationId}, ${LATEST_CONVERSATION})`,
    )
    .leftJoin(managers, eq(managers.id, customers.managerId))
    .where(where)
    .orderBy(...order)
    .limit(limit);
}
type CustomerRow = Awaited<ReturnType<typeof customerRows>>[number];

/** The ids of the customers under a condition, as one query of the same joins. */
function idsUnder(db: Db, where: SQL | undefined) {
  return db
    .select({ id: customers.id })
    .from(customers)
    .leftJoin(deals, sql`${deals.id} = ${CURRENT_DEAL}`)
    .leftJoin(
      conversations,
      sql`${conversations.id} = coalesce(${deals.conversationId}, ${LATEST_CONVERSATION})`,
    )
    .where(where);
}

/**
 * One case for each customer, the first of the queue, with the junior reminders and payments of
 * the others (stage 10, part 103).
 */
function oneForEachCustomer(cases: readonly Ranked[]): Map<string, Ranked> {
  const first = new Map<string, Ranked>();
  for (const item of cases) {
    const kept = first.get(item.customerId);
    first.set(item.customerId, kept === undefined ? item : withJunior(kept, item));
  }
  return first;
}

/** The kinds a row is counted and found by: its case and the junior ones (stage 10, part 103). */
const kindsOf = (item: Ranked): readonly TodayKind[] => [item.kind, ...(item.also ?? [])];

/**
 * How long a read of the queue serves the CRM page: its rows and its counts are asked at once, and
 * both need the queue — it is read once for the two. The live updates read the page at most every
 * 3 s (`use-realtime.ts`), so a case is never older than that on screen.
 */
const QUEUE_SHARED_MS = 2_000;

@Injectable()
export class CrmReader {
  readonly #queues = new Map<string, { at: number; cases: Promise<Ranked[]> }>();

  constructor(
    @InjectDb() private readonly db: Db,
    private readonly today: TodayReader,
    private readonly dealsReader: DealsReader,
    private readonly holders: CustomerHolders,
  ) {}

  /** The queue of this scope and manager, shared by the requests of one moment. */
  #queue(scope: CrmRowsQuery['scope'], managerId: string): Promise<Ranked[]> {
    const key = `${scope}:${managerId}`;
    const now = Date.now();
    const kept = this.#queues.get(key);
    if (kept !== undefined && now - kept.at < QUEUE_SHARED_MS) return kept.cases;
    for (const [other, entry] of this.#queues) {
      if (now - entry.at >= QUEUE_SHARED_MS) this.#queues.delete(other);
    }
    const cases = this.today.queue(scope, managerId);
    this.#queues.set(key, { at: now, cases });
    // A failed read is not kept for the next request.
    cases.catch(() => this.#queues.delete(key));
    return cases;
  }

  async rows(query: CrmRowsQuery, managerId: string): Promise<CrmRowsResponse> {
    // The case of each customer: of the scope asked for on «Нужно действие», everybody's elsewhere.
    const casesOf = this.#queue(query.tab === 'action' ? query.scope : 'all', managerId);
    const unheldOf = this.holders.unheld();
    if (query.tab === 'action') {
      const [queue, unheld] = await Promise.all([casesOf, unheldOf]);
      return this.#actionRows(query, managerId, oneForEachCustomer(queue), unheld.customers);
    }

    // The page of the tab does not wait for the queue: the three are read at once.
    const sort = SORTS[query.sort];
    const [queue, unheld, found] = await Promise.all([
      casesOf,
      unheldOf,
      withoutCustomerData('read the customers of the CRM', () =>
        customerRows(
          this.db,
          and(
            tabOf(query.tab, managerId, []),
            filtersOf(query, managerId),
            query.before === undefined ? undefined : afterCursor(sort, query.before),
          ),
          orderOf(sort),
          CRM_PAGE_SIZE + 1,
          sort.cursorText,
        ),
      ),
    ]);
    const cases = oneForEachCustomer(queue);
    const page = found.slice(0, CRM_PAGE_SIZE);
    const last = page.at(-1);
    return {
      rows: await this.#views(page, cases, unheld.customers),
      nextBefore:
        found.length > CRM_PAGE_SIZE && last !== undefined
          ? `${query.sort}_${last.cursorValue ?? 'null'}_${last.id}`
          : null,
      queue: null,
    };
  }

  /** «Нужно действие»: the queue in its order, under the filters, the first `limit`. */
  async #actionRows(
    query: CrmRowsQuery,
    managerId: string,
    cases: Map<string, Ranked>,
    unheld: readonly UnheldCustomer[],
  ): Promise<CrmRowsResponse> {
    const passed = await this.#passing([...cases.keys()], query, managerId);
    const counts = Object.fromEntries(TODAY_KINDS.map((kind) => [kind, 0])) as Record<
      TodayKind,
      number
    >;
    const kept: Ranked[] = [];
    for (const item of cases.values()) {
      if (!passed.has(item.customerId)) continue;
      const kinds = kindsOf(item);
      for (const kind of kinds) counts[kind] += 1;
      if (query.kind === undefined || kinds.includes(query.kind)) kept.push(item);
    }
    const shown = kept.slice(0, query.limit);
    const found = await withoutCustomerData('read the customers of the CRM', () =>
      customerRows(
        this.db,
        inArray(
          customers.id,
          shown.map((item) => item.customerId),
        ),
        [sql`${customers.id}`],
        Math.max(shown.length, 1),
        sql<string | null>`null`,
      ),
    );
    const byId = new Map(found.map((row) => [row.id, row]));
    const ordered = shown.flatMap((item) => byId.get(item.customerId) ?? []);
    return {
      rows: await this.#views(ordered, cases, unheld),
      nextBefore: null,
      queue: { total: [...passed].length, counts },
    };
  }

  /** The customers of these ids the filters let through. */
  async #passing(ids: readonly string[], filter: CrmFilter, managerId: string) {
    if (ids.length === 0) return new Set<string>();
    const rows = await withoutCustomerData('filter the customers of the CRM', () =>
      idsUnder(this.db, and(inArray(customers.id, [...ids]), filtersOf(filter, managerId))),
    );
    return new Set(rows.map((row) => row.id));
  }

  /**
   * The count of every tab under the filters but the stage, and of the stages of one tab: the tabs
   * and the counters over the list, in one request.
   */
  async counts(query: CrmCountsQuery, managerId: string): Promise<CrmCounts> {
    const queue = await this.#queue(query.scope, managerId);
    const queued = [...oneForEachCustomer(queue).keys()];
    // The stages are counted under the other filters: the counters do not depend on the stage.
    const filters = filtersOf(query, managerId, false);
    const countOf = (tab: CrmTab) =>
      sql<number>`(count(*) filter (where ${tabOf(tab, managerId, queued)}))::int`;
    const [tabs, stages] = await withoutCustomerData('count the customers of the CRM', () =>
      Promise.all([
        this.db
          .select({
            action: countOf('action'),
            unheld: countOf('unheld'),
            mine: countOf('mine'),
            open: countOf('open'),
            closed: countOf('closed'),
          })
          .from(customers)
          .leftJoin(deals, sql`${deals.id} = ${CURRENT_DEAL}`)
          .leftJoin(
            conversations,
            sql`${conversations.id} = coalesce(${deals.conversationId}, ${LATEST_CONVERSATION})`,
          )
          .where(filters),
        this.db
          .select({ stage: deals.stage, count: sql<number>`count(*)::int` })
          .from(customers)
          .leftJoin(deals, sql`${deals.id} = ${CURRENT_DEAL}`)
          .leftJoin(
            conversations,
            sql`${conversations.id} = coalesce(${deals.conversationId}, ${LATEST_CONVERSATION})`,
          )
          .where(and(tabOf(query.tab, managerId, queued), filtersOf(query, managerId, false)))
          .groupBy(deals.stage),
      ]),
    );
    const byStage = Object.fromEntries(DEAL_ALL_STAGES.map((stage) => [stage, 0])) as Record<
      DealStage,
      number
    >;
    let noDeal = 0;
    for (const row of stages) {
      if (row.stage === null) noDeal = row.count;
      else byStage[row.stage] = row.count;
    }
    const [row] = tabs;
    const zero = Object.fromEntries(CRM_TABS.map((tab) => [tab, 0])) as Record<CrmTab, number>;
    return { tabs: row ?? zero, stages: byStage, noDeal };
  }

  /** The rows as the list shows them: the deal, the last message, the newest lead, the case. */
  async #views(
    rows: readonly CustomerRow[],
    cases: Map<string, Ranked>,
    unheld: readonly UnheldCustomer[],
  ): Promise<CrmRow[]> {
    if (rows.length === 0) return [];
    const dealIds = rows.flatMap((row) => row.dealId ?? []);
    const chatIds = rows.flatMap((row) => row.conversationId ?? []);
    const customerIds = rows.map((row) => row.id);
    const [summaries, latest, newest] = await Promise.all([
      this.dealsReader.byIds(dealIds),
      withoutCustomerData('read the last messages of the CRM', () =>
        chatIds.length === 0
          ? Promise.resolve([])
          : this.db
              .selectDistinctOn([messages.conversationId], {
                conversationId: messages.conversationId,
                author: messages.author,
                type: messages.type,
                text: sql<string | null>`left(${messages.text}, ${PREVIEW_MAX_LENGTH})`,
                at: messages.occurredAt,
              })
              .from(messages)
              .where(inArray(messages.conversationId, chatIds))
              .orderBy(messages.conversationId, desc(messages.occurredAt), desc(messages.id)),
      ),
      withoutCustomerData('read the leads of the CRM', () =>
        this.db
          .selectDistinctOn([leads.customerId], {
            customerId: leads.customerId,
            id: leads.id,
            status: leads.status,
            hotel: LEAD_HOTEL,
            price: LEAD_PRICE,
            currency: leads.currency,
            count: sql<number>`(count(*) over (partition by ${leads.customerId}))::int`,
          })
          .from(leads)
          .leftJoin(offers, eq(offers.id, leads.offerId))
          .where(inArray(leads.customerId, customerIds))
          .orderBy(leads.customerId, desc(leads.createdAt), desc(leads.id)),
      ),
    ]);
    const dealOf = new Map(summaries.map((deal) => [deal.id, deal]));
    const messageOf = new Map(latest.map((message) => [message.conversationId, message]));
    const leadOf = new Map(newest.map((lead) => [lead.customerId, lead]));
    const waitingOf = new Map(unheld.map((item) => [item.customer.id, item]));
    return rows.map((row) => {
      const message = row.conversationId === null ? undefined : messageOf.get(row.conversationId);
      const lead = leadOf.get(row.id);
      const item = cases.get(row.id);
      const waiting = waitingOf.get(row.id);
      return {
        customer: {
          id: row.id,
          name: row.name,
          manualName: row.manualName,
          phone: row.phone,
          contactName: row.contactName,
          whatsappName: row.whatsappName,
          avatarUrl: avatarUrlOf(row.id, row.avatarKey, row.profileCheckedAt),
          erasedAt: row.erasedAt?.toISOString() ?? null,
        },
        instagram: row.instagram,
        source: row.source,
        tags: row.tags,
        holder:
          row.holderId === null || row.holderName === null
            ? null
            : { id: row.holderId, name: row.holderName },
        archivedAt: row.archivedAt?.toISOString() ?? null,
        conversationId: row.conversationId,
        channel: row.channel,
        deal: row.dealId === null ? null : (dealOf.get(row.dealId) ?? null),
        lastMessage:
          message === undefined
            ? null
            : {
                author: message.author,
                type: message.type,
                text: message.text,
                at: message.at.toISOString(),
              },
        lead:
          lead === undefined
            ? null
            : {
                id: lead.id,
                status: lead.status,
                hotel: lead.hotel,
                price: lead.price,
                currency: lead.currency,
                count: lead.count,
              },
        action:
          item === undefined
            ? null
            : {
                kind: item.kind,
                since: item.since.toISOString(),
                attention: item.attention,
                cause: item.cause,
                question: item.question,
                conversationId: item.conversationId,
                also: [...(item.also ?? [])],
                paymentDueOn: item.paymentDueOn,
                reminder:
                  item.reminderOn === null || item.reminderText === null
                    ? null
                    : { on: item.reminderOn, text: item.reminderText },
              },
        unheld:
          waiting === undefined
            ? null
            : { reason: waiting.reason, since: waiting.since, overdue: waiting.overdue },
        lastContactAt: new Date(row.lastContactMs).toISOString(),
      };
    });
  }
}
