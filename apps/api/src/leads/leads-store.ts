import {
  DEAL_STAGES,
  LEAD_EVENTS_MAX,
  type LeadCreate,
  LEADS_PAGE_SIZE,
  type LeadDetails,
  type LeadHolderFilter,
  type LeadEventView,
  type LeadStatus,
  type LeadSummary,
  type LeadsResponse,
  type LeadUpdate,
} from '@amin/contracts';
import { Inject, Injectable } from '@nestjs/common';
import { and, desc, eq, getTableColumns, ilike, isNull, or, type SQL, sql } from 'drizzle-orm';
import type pg from 'pg';
import { withoutCustomerData } from '../conversations/data-error.js';
import {
  claimCustomer,
  holderOf,
  isActiveHolder,
  setHolder,
} from '../customers/customer-holder.js';
import { type Db, type Tx, withTransaction } from '../db/client.js';
import { DATABASE_POOL, InjectDb } from '../db/database.module.js';
import {
  conversations,
  customers,
  DEAL_IS_OPEN,
  type DealRow,
  dealEvents,
  deals,
  leadEvents,
  leads,
  managers,
  offers,
  suppliers,
} from '../db/schema.js';
import { microsOf, olderThan, readTimeCursor, writeTimeCursor } from '../db/time-cursor.js';
import {
  followLeadStatus,
  isClosedStage,
  type LeadStatusPlan,
  leadsOfDeal,
  lockCustomer,
  lockDeal,
  planOfLeadStatus,
} from '../deals/deal-links.js';
import { toOfferSummary } from '../search/search-store.js';
import { fieldChangesText } from './lead-changes.js';
import { LEAD_CHECK_IN, LEAD_HOTEL, LEAD_NIGHTS, LEAD_RESORT } from './lead-fields.js';

/**
 * What a change did: `missing` — no such lead; `lost_reason_required` — it was the last lead of an
 * open deal and no reason was given (the deal would close); `customer_erased` — a text was given
 * for a deal of an erased customer. Nothing is written in the last two.
 */
export type LeadUpdateOutcome =
  | 'changed'
  | 'unchanged'
  | 'missing'
  | 'lost_reason_required'
  | 'customer_erased'
  | 'manager_unknown'
  | 'currency_fixed';

/** What `POST /leads` did (stage 10, part 46). */
export type LeadCreateOutcome =
  | { id: string; dealId: string }
  | 'owner_missing'
  | 'customer_erased'
  | 'closed'
  | 'manager_unknown'
  // «Не клиент» (stage 10, part 106): no lead, no deal by hand.
  | 'not_customer';

/** The columns a manager writes over the offer, those of the change that differ from the lead. */
function tripValuesOf(
  lead: {
    hotelName: string | null;
    resortName: string | null;
    checkIn: string | null;
    nights: number | null;
    adults: number | null;
    childrenAges: number[] | null;
    amount: number | null;
    currency: string;
    paymentDueOn: string | null;
    tour: string | null;
  },
  change: LeadUpdate,
): Partial<typeof leads.$inferInsert> {
  const values: Partial<typeof leads.$inferInsert> = {};
  const pairs = [
    ['hotelName', change.hotel],
    ['resortName', change.resort],
    ['checkIn', change.checkIn],
    ['nights', change.nights],
    ['adults', change.adults],
    ['amount', change.amount],
    ['paymentDueOn', change.paymentDueOn],
    ['tour', change.tour],
  ] as const;
  for (const [key, next] of pairs) {
    if (next !== undefined && next !== lead[key]) Object.assign(values, { [key]: next });
  }
  if (
    change.childrenAges !== undefined &&
    JSON.stringify(change.childrenAges) !== JSON.stringify(lead.childrenAges)
  ) {
    values.childrenAges = change.childrenAges;
  }
  if (change.currency !== undefined && change.currency !== lead.currency) {
    values.currency = change.currency;
  }
  return values;
}

/** How many times a change starts over when the job linked the lead to a deal meanwhile. */
const LEAD_UPDATE_TRIES = 3;

/** The columns of a lead the queue shows, with its offer's hotel and the manager who holds it. */
const SUMMARY = {
  id: leads.id,
  conversationId: leads.conversationId,
  offerId: leads.offerId,
  customerId: leads.customerId,
  source: leads.source,
  status: leads.status,
  customerName: leads.customerName,
  phone: leads.phone,
  hotel: LEAD_HOTEL,
  resort: LEAD_RESORT,
  checkIn: LEAD_CHECK_IN,
  nights: LEAD_NIGHTS,
  adults: leads.adults,
  childrenAges: leads.childrenAges,
  amount: leads.amount,
  paymentDueOn: leads.paymentDueOn,
  tour: leads.tour,
  priceAtSearch: leads.priceAtSearch,
  priceAtRecheck: leads.priceAtRecheck,
  recheckStatus: leads.recheckStatus,
  currency: leads.currency,
  assignedId: managers.id,
  assignedName: managers.name,
  createdAt: leads.createdAt,
  updatedAt: leads.updatedAt,
  cursorMicros: microsOf(leads.createdAt),
};

/** Leads with their offer and the holder of their customer (stage 10, part 57), newest first. */
function summariesOf(db: Db, where: SQL | undefined, limit: number) {
  return db
    .select(SUMMARY)
    .from(leads)
    .leftJoin(offers, eq(offers.id, leads.offerId))
    .innerJoin(customers, eq(customers.id, leads.customerId))
    .leftJoin(managers, eq(managers.id, customers.managerId))
    .where(where)
    .orderBy(desc(leads.createdAt), desc(leads.id))
    .limit(limit);
}
type SummaryRow = Awaited<ReturnType<typeof summariesOf>>[number];

function summaryOf(row: SummaryRow): LeadSummary {
  return {
    id: row.id,
    conversationId: row.conversationId,
    offerId: row.offerId,
    customerId: row.customerId,
    source: row.source,
    status: row.status,
    customerName: row.customerName,
    phone: row.phone,
    hotel: row.hotel,
    resort: row.resort,
    checkIn: row.checkIn,
    nights: row.nights,
    adults: row.adults,
    childrenAges: row.childrenAges,
    amount: row.amount,
    paymentDueOn: row.paymentDueOn,
    tour: row.tour,
    priceAtSearch: row.priceAtSearch,
    priceAtRecheck: row.priceAtRecheck,
    recheckStatus: row.recheckStatus,
    currency: row.currency,
    assignedManager:
      row.assignedId === null || row.assignedName === null
        ? null
        : { id: row.assignedId, name: row.assignedName },
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

/**
 * The «Заявки» section (spec, section 9: `GET /leads`, `GET /leads/:id`, `PATCH /leads/:id`; stage
 * 4, part 3): the queue of leads newest first, page by page by a cursor of the time and the id
 * (`leads_created_at_idx`, `leads_status_created_at_idx`: no OFFSET), the card of one with its offer
 * and history, and a manager's change of one. A change is one short transaction that locks the
 * lead's row: its status and its comment go into the history (`lead_events`) with the manager, so
 * does what it did to the commission, the booking number and the note (stage 4, part 5: money
 * leaves a trace), and the lead becomes theirs if nobody held it. The open panels learn of it from the database
 * (`lead.updated`, migration 0024). Errors carry no customer's data (withoutCustomerData).
 * A lead of a deal also moves the deal (stage 8, part 4; the spec of the CRM, section 5.6): the
 * customer and the deal are locked first, as everywhere (`deals/deal-links.ts`), the lead after.
 */
@Injectable()
export class LeadsStore {
  constructor(
    @InjectDb() private readonly db: Db,
    @Inject(DATABASE_POOL) private readonly pool: pg.Pool,
  ) {}

  /**
   * A page of the queue: all leads, or those of one status; `q` — those whose customer's name or
   * hotel holds it (stage 9, part 2).
   */
  async list(
    status?: LeadStatus,
    before?: string,
    q?: string,
    holder?: LeadHolderFilter,
    managerId?: string,
  ): Promise<LeadsResponse> {
    const pattern = q === undefined ? undefined : `%${q.replace(/[\\%_]/g, '\\$&')}%`;
    const rows = await withoutCustomerData('read the leads', () =>
      summariesOf(
        this.db,
        and(
          status === undefined ? undefined : eq(leads.status, status),
          holder === 'none' ? isNull(customers.managerId) : undefined,
          holder === 'mine' && managerId !== undefined
            ? eq(customers.managerId, managerId)
            : undefined,
          pattern === undefined
            ? undefined
            : or(ilike(leads.customerName, pattern), sql`${LEAD_HOTEL} ilike ${pattern}`),
          before === undefined
            ? undefined
            : olderThan(leads.createdAt, leads.id, readTimeCursor(before)),
        ),
        // One more than a page: whether an older page exists, without counting.
        LEADS_PAGE_SIZE + 1,
      ),
    );
    const page = rows.slice(0, LEADS_PAGE_SIZE);
    const last = page.at(-1);
    return {
      leads: page.map(summaryOf),
      nextBefore:
        rows.length > LEADS_PAGE_SIZE && last !== undefined
          ? writeTimeCursor({ micros: last.cursorMicros, id: last.id })
          : null,
    };
  }

  /** The card of a lead; undefined when there is none. Three queries at once, by primary keys. */
  async get(id: string): Promise<LeadDetails | undefined> {
    return withoutCustomerData('read a lead', async () => {
      const [[row], [card], [offer], events] = await Promise.all([
        summariesOf(this.db, eq(leads.id, id), 1),
        this.db
          .select({
            supplierBookingRef: leads.supplierBookingRef,
            commissionAmount: leads.commissionAmount,
            note: leads.note,
          })
          .from(leads)
          .where(eq(leads.id, id)),
        // The offer as it was found; none for a lead by hand (stage 10, part 46).
        this.db
          .select({ ...getTableColumns(offers), supplierCode: suppliers.code })
          .from(leads)
          .innerJoin(offers, eq(offers.id, leads.offerId))
          .innerJoin(suppliers, eq(suppliers.id, offers.supplierId))
          .where(eq(leads.id, id)),
        this.db
          .select({
            id: leadEvents.id,
            managerId: managers.id,
            managerName: managers.name,
            fromStatus: leadEvents.fromStatus,
            toStatus: leadEvents.toStatus,
            comment: leadEvents.comment,
            createdAt: leadEvents.createdAt,
          })
          .from(leadEvents)
          .leftJoin(managers, eq(managers.id, leadEvents.managerId))
          .where(eq(leadEvents.leadId, id))
          .orderBy(desc(leadEvents.createdAt), desc(leadEvents.id))
          .limit(LEAD_EVENTS_MAX),
      ]);
      if (row === undefined || card === undefined) return undefined;
      return {
        ...summaryOf(row),
        offer: offer === undefined ? null : toOfferSummary(offer),
        supplierBookingRef: card.supplierBookingRef,
        commissionAmount: card.commissionAmount,
        note: card.note,
        events: events.reverse().map((event): LeadEventView => ({
          id: event.id,
          manager:
            event.managerId === null || event.managerName === null
              ? null
              : { id: event.managerId, name: event.managerName },
          fromStatus: event.fromStatus,
          toStatus: event.toStatus,
          comment: event.comment,
          createdAt: event.createdAt.toISOString(),
        })),
      };
    });
  }

  /**
   * A manager's change of the lead: what differs is written, a new status and a comment go into
   * its history, a changed commission, booking number or note as one more entry after them (the
   * status as it is then on both sides), and the lead is the manager's if nobody held it.
   * `unchanged` — everything was as given and there is no comment. The lead's `deal_id` is read
   * without a lock so the deal can be locked first; if it changed by the time the lead is locked
   * (the job linked it), nothing was written and the change starts over with the new deal.
   */
  async update(id: string, managerId: string, change: LeadUpdate): Promise<LeadUpdateOutcome> {
    return withoutCustomerData('change a lead', async () => {
      for (let attempt = 0; attempt < LEAD_UPDATE_TRIES; attempt += 1) {
        const outcome = await withTransaction(this.pool, (tx) =>
          this.#change(tx, id, managerId, change),
        );
        if (outcome !== 'retry') return outcome;
      }
      throw new Error('the deal of a lead kept changing');
    });
  }

  async #change(
    tx: Tx,
    id: string,
    managerId: string,
    change: LeadUpdate,
  ): Promise<LeadUpdateOutcome | 'retry'> {
    const [seen] = await tx.select({ dealId: leads.dealId }).from(leads).where(eq(leads.id, id));
    if (seen === undefined) return 'missing';
    const locked = seen.dealId === null ? undefined : await lockDeal(tx, seen.dealId);
    const [lead] = await tx
      .select({
        status: leads.status,
        supplierBookingRef: leads.supplierBookingRef,
        commissionAmount: leads.commissionAmount,
        note: leads.note,
        customerId: leads.customerId,
        dealId: leads.dealId,
        offerId: leads.offerId,
        hotelName: leads.hotelName,
        resortName: leads.resortName,
        checkIn: leads.checkIn,
        nights: leads.nights,
        adults: leads.adults,
        childrenAges: leads.childrenAges,
        amount: leads.amount,
        currency: leads.currency,
        paymentDueOn: leads.paymentDueOn,
        tour: leads.tour,
      })
      .from(leads)
      .where(eq(leads.id, id))
      .for('update');
    if (lead === undefined) return 'missing';
    if (lead.dealId !== seen.dealId) return 'retry';

    const values: Partial<typeof leads.$inferInsert> = {};
    if (change.status !== undefined && change.status !== lead.status) {
      values.status = change.status;
    }
    if (
      change.supplierBookingRef !== undefined &&
      change.supplierBookingRef !== lead.supplierBookingRef
    ) {
      values.supplierBookingRef = change.supplierBookingRef;
    }
    if (
      change.commissionAmount !== undefined &&
      change.commissionAmount !== lead.commissionAmount
    ) {
      values.commissionAmount = change.commissionAmount;
    }
    if (change.note !== undefined && change.note !== lead.note) values.note = change.note;
    // A lead with an offer keeps the currency of its prices (the search, the recheck, the
    // commission): a manager's sum is written in it, so clearing the sum gives the offer's back.
    if (
      lead.offerId !== null &&
      change.currency !== undefined &&
      change.currency !== lead.currency
    ) {
      return 'currency_fixed';
    }
    // What a manager writes over the offer (stage 10, part 46).
    const trip = tripValuesOf(lead, change);
    Object.assign(values, trip);
    if (
      change.assignedManagerId !== undefined &&
      change.assignedManagerId !== null &&
      !(await isActiveHolder(tx, change.assignedManagerId))
    ) {
      return 'manager_unknown';
    }
    const onlyHolder = Object.keys(values).length === 0 && change.comment === undefined;
    if (onlyHolder && change.assignedManagerId === undefined) return 'unchanged';

    // The deal's side is decided before anything is written: a refusal leaves no trace.
    let effect: { plan: LeadStatusPlan; rows: Awaited<ReturnType<typeof leadsOfDeal>> } | undefined;
    if (values.status !== undefined && locked !== undefined && !isClosedStage(locked.deal.stage)) {
      const rows = await leadsOfDeal(tx, locked.deal.id);
      const plan = planOfLeadStatus(rows, id, values.status, locked.deal.stage);
      if (plan.kind === 'lost') {
        if (change.lostReason === undefined) return 'lost_reason_required';
        if (change.lostComment !== undefined && locked.erased) return 'customer_erased';
      }
      effect = { plan, rows };
    }

    // The holder is the customer's (stage 10, part 57): a change here changes it everywhere, and
    // the history of the customer has it. After the refusals: a refusal leaves no trace.
    let holderNames: { before: string | null; after: string | null } | undefined;
    if (change.assignedManagerId !== undefined) {
      const was = await holderOf(tx, lead.customerId);
      const holder = await setHolder(tx, lead.customerId, change.assignedManagerId, managerId);
      if (holder.outcome === 'changed') {
        holderNames = { before: was?.name ?? null, after: holder.holder?.name ?? null };
      } else if (onlyHolder) {
        return 'unchanged';
      }
    }

    // A comment alone changes no column: only its history.
    if (Object.keys(values).length > 0) {
      await tx.update(leads).set(values).where(eq(leads.id, id));
    }
    const status = values.status ?? lead.status;
    if (values.status !== undefined || change.comment !== undefined) {
      await tx.insert(leadEvents).values({
        leadId: id,
        managerId,
        fromStatus: lead.status,
        toStatus: status,
        comment: change.comment ?? null,
      });
    }
    // The line «Менеджер» stays in the history of the lead too.
    const fields = fieldChangesText(
      { ...lead, assignedManager: holderNames?.before ?? null },
      { ...values, ...(holderNames === undefined ? {} : { assignedManager: holderNames.after }) },
    );
    if (fields !== null) {
      await tx.insert(leadEvents).values({
        leadId: id,
        managerId,
        fromStatus: status,
        toStatus: status,
        comment: fields,
      });
    }
    if (locked !== undefined && !isClosedStage(locked.deal.stage)) {
      if (effect !== undefined) {
        await followLeadStatus(
          tx,
          locked.deal,
          effect.plan,
          effect.rows.map((row) => (row.id === id ? { ...row, status } : row)),
          managerId,
          change.lostReason === undefined
            ? undefined
            : { reason: change.lostReason, comment: change.lostComment ?? null },
        );
      } else if (Object.keys(trip).length > 0) {
        // The place, the dates or the sum of a lead moved: the deal says them again, unless a
        // manager wrote them in the deal (section 5.3).
        await followLeadStatus(
          tx,
          locked.deal,
          { kind: 'none' },
          await leadsOfDeal(tx, locked.deal.id),
          managerId,
          undefined,
        );
      }
    }
    return 'changed';
  }

  /**
   * A lead by hand (stage 10, part 46; task 3, item 6), from the card of a deal (`dealId`: an open
   * one) or of a customer (`customerId`: their open deal, or a new one at «Заявка» when they have
   * none). No conversation and no offer: what the manager wrote is the lead. Its status is `new`,
   * the manager asking (or the one named) holds it; the history has its creation and the note. The
   * deal follows it as it follows any lead (section 5.6): a deal before «Заявка» comes to it, the
   * place, the dates and the sum come from the main lead unless a manager wrote them in the deal.
   * The customer is locked first, the deal after (the order of `deal-links.ts`); the lead is
   * announced as any other (`lead.created`).
   */
  async create(input: LeadCreate, managerId: string): Promise<LeadCreateOutcome> {
    return withoutCustomerData('add a lead', () =>
      withTransaction(this.pool, async (tx): Promise<LeadCreateOutcome> => {
        let deal: DealRow | undefined;
        let customerId: string;
        if (input.dealId !== undefined) {
          const locked = await lockDeal(tx, input.dealId);
          if (locked === undefined) return 'owner_missing';
          if (locked.erased) return 'customer_erased';
          if (isClosedStage(locked.deal.stage)) return 'closed';
          deal = locked.deal;
          customerId = locked.deal.customerId;
        } else {
          customerId = input.customerId!;
          const customer = await lockCustomer(tx, customerId);
          if (customer === undefined) return 'owner_missing';
          if (customer.erasedAt !== null) return 'customer_erased';
          if (customer.notCustomer !== null) return 'not_customer';
          [deal] = await tx
            .select()
            .from(deals)
            .where(and(eq(deals.customerId, customerId), DEAL_IS_OPEN))
            .for('update');
        }
        // The holder of the customer (stage 10, part 57): the one named becomes it; none named —
        // the manager asking, if nobody held the customer; null — as it is.
        if (input.assignedManagerId !== undefined && input.assignedManagerId !== null) {
          const set = await setHolder(tx, customerId, input.assignedManagerId, managerId);
          if (set.outcome === 'manager_unknown') return 'manager_unknown';
        } else if (input.assignedManagerId === undefined) {
          await claimCustomer(tx, customerId, managerId);
        }
        const [customer] = await tx
          .select({
            manualName: customers.manualName,
            contactName: customers.contactName,
            name: customers.name,
            whatsappName: customers.whatsappName,
            phone: customers.phone,
          })
          .from(customers)
          .where(eq(customers.id, customerId));
        const at = new Date();
        if (deal === undefined) {
          const [previous] = await tx
            .select({ id: deals.id })
            .from(deals)
            .where(eq(deals.customerId, customerId))
            .orderBy(sql`${deals.closedAt} desc nulls last`)
            .limit(1);
          const [conversation] = await tx
            .select({ id: conversations.id })
            .from(conversations)
            .where(eq(conversations.customerId, customerId))
            .orderBy(sql`${conversations.lastCustomerMessageAt} desc nulls last`, conversations.id)
            .limit(1);
          const [made] = await tx
            .insert(deals)
            .values({
              customerId,
              conversationId: conversation?.id ?? null,
              previousDealId: previous?.id ?? null,
              stage: 'lead',
              stageSource: 'manager',
              stageChangedAt: at,
              factsSince: at,
              touchedAt: at,
              createdAt: at,
            })
            .onConflictDoNothing()
            .returning();
          if (made === undefined) {
            // The job or another manager opened the customer's deal meanwhile: the lead joins it.
            [deal] = await tx
              .select()
              .from(deals)
              .where(and(eq(deals.customerId, customerId), DEAL_IS_OPEN))
              .for('update');
            if (deal === undefined) throw new Error('the open deal of a customer is gone');
          } else {
            deal = made;
            await tx.insert(dealEvents).values({
              dealId: made.id,
              at,
              kind: 'created',
              actor: 'manager',
              managerId,
              toStage: 'lead',
              fact: 'lead_created',
            });
          }
        }
        const owner = deal;
        const [created] = await tx
          .insert(leads)
          .values({
            conversationId: null,
            customerId,
            offerId: null,
            source: 'manager',
            status: 'new',
            // A placeholder of the price of an offer there is none of: the sum is `amount`.
            priceAtSearch: input.amount ?? 0,
            recheckStatus: 'unconfirmed',
            currency: input.currency ?? owner.currency ?? 'USD',
            customerName: (
              customer?.manualName ??
              customer?.contactName ??
              customer?.name ??
              customer?.whatsappName ??
              (customer?.phone === null || customer?.phone === undefined
                ? 'Клиент'
                : `+${customer.phone}`)
            ).slice(0, 200),
            phone: customer?.phone ?? null,
            note: input.note ?? null,
            dealId: owner.id,
            hotelName: input.hotel ?? null,
            resortName: input.resort ?? null,
            checkIn: input.checkIn ?? null,
            nights: input.nights ?? null,
            adults: input.adults ?? null,
            childrenAges: input.childrenAges ?? null,
            amount: input.amount ?? null,
            paymentDueOn: input.paymentDueOn ?? null,
            tour: input.tour ?? null,
            createdAt: at,
            updatedAt: at,
          })
          .returning({ id: leads.id });
        await tx.insert(leadEvents).values({
          leadId: created!.id,
          managerId,
          fromStatus: null,
          toStatus: 'new',
          comment: null,
        });
        const rows = await leadsOfDeal(tx, owner.id);
        const before = DEAL_STAGES.indexOf(owner.stage as (typeof DEAL_STAGES)[number]);
        await followLeadStatus(
          tx,
          owner,
          before < DEAL_STAGES.indexOf('lead')
            ? { kind: 'stage', stage: 'lead' }
            : { kind: 'none' },
          rows,
          managerId,
          undefined,
        );
        return { id: created!.id, dealId: owner.id };
      }),
    );
  }
}
