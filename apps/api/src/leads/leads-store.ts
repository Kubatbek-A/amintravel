import {
  LEAD_EVENTS_MAX,
  LEADS_PAGE_SIZE,
  type LeadDetails,
  type LeadEventView,
  type LeadStatus,
  type LeadSummary,
  type LeadsResponse,
  type LeadUpdate,
} from '@amin/contracts';
import { Inject, Injectable } from '@nestjs/common';
import { and, desc, eq, getTableColumns, type SQL } from 'drizzle-orm';
import type pg from 'pg';
import { withoutCustomerData } from '../conversations/data-error.js';
import { type Db, withTransaction } from '../db/client.js';
import { DATABASE_POOL, InjectDb } from '../db/database.module.js';
import { leadEvents, leads, managers, offers, suppliers } from '../db/schema.js';
import { microsOf, olderThan, readTimeCursor, writeTimeCursor } from '../db/time-cursor.js';
import { toOfferSummary } from '../search/search-store.js';
import { fieldChangesText } from './lead-changes.js';

/** What a change did: `missing` — no such lead. */
export type LeadUpdateOutcome = 'changed' | 'unchanged' | 'missing';

/** The columns of a lead the queue shows, with its offer's hotel and the manager who holds it. */
const SUMMARY = {
  id: leads.id,
  conversationId: leads.conversationId,
  customerId: leads.customerId,
  source: leads.source,
  status: leads.status,
  customerName: leads.customerName,
  phone: leads.phone,
  hotel: offers.hotelName,
  resort: offers.resortName,
  checkIn: offers.checkIn,
  nights: offers.nights,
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

/** Leads with their offer and the manager who holds them, newest first. */
function summariesOf(db: Db, where: SQL | undefined, limit: number) {
  return db
    .select(SUMMARY)
    .from(leads)
    .innerJoin(offers, eq(offers.id, leads.offerId))
    .leftJoin(managers, eq(managers.id, leads.assignedManagerId))
    .where(where)
    .orderBy(desc(leads.createdAt), desc(leads.id))
    .limit(limit);
}
type SummaryRow = Awaited<ReturnType<typeof summariesOf>>[number];

function summaryOf(row: SummaryRow): LeadSummary {
  return {
    id: row.id,
    conversationId: row.conversationId,
    customerId: row.customerId,
    source: row.source,
    status: row.status,
    customerName: row.customerName,
    phone: row.phone,
    hotel: row.hotel,
    resort: row.resort,
    checkIn: row.checkIn,
    nights: row.nights,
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
 */
@Injectable()
export class LeadsStore {
  constructor(
    @InjectDb() private readonly db: Db,
    @Inject(DATABASE_POOL) private readonly pool: pg.Pool,
  ) {}

  /** A page of the queue: all leads, or those of one status. */
  async list(status?: LeadStatus, before?: string): Promise<LeadsResponse> {
    const rows = await withoutCustomerData('read the leads', () =>
      summariesOf(
        this.db,
        and(
          status === undefined ? undefined : eq(leads.status, status),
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
      const [[row], [card], events] = await Promise.all([
        summariesOf(this.db, eq(leads.id, id), 1),
        this.db
          .select({
            offer: { ...getTableColumns(offers), supplierCode: suppliers.code },
            supplierBookingRef: leads.supplierBookingRef,
            commissionAmount: leads.commissionAmount,
            note: leads.note,
          })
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
        offer: toOfferSummary(card.offer),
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
   * `unchanged` — everything was as given and there is no comment.
   */
  async update(id: string, managerId: string, change: LeadUpdate): Promise<LeadUpdateOutcome> {
    return withoutCustomerData('change a lead', () =>
      withTransaction(this.pool, async (tx) => {
        const [lead] = await tx
          .select({
            status: leads.status,
            supplierBookingRef: leads.supplierBookingRef,
            commissionAmount: leads.commissionAmount,
            note: leads.note,
            assignedManagerId: leads.assignedManagerId,
          })
          .from(leads)
          .where(eq(leads.id, id))
          .for('update');
        if (lead === undefined) return 'missing';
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
        if (Object.keys(values).length === 0 && change.comment === undefined) return 'unchanged';
        if (lead.assignedManagerId === null) values.assignedManagerId = managerId;
        // A comment alone on a lead somebody holds changes no column: only its history.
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
        const fields = fieldChangesText(lead, values);
        if (fields !== null) {
          await tx.insert(leadEvents).values({
            leadId: id,
            managerId,
            fromStatus: status,
            toStatus: status,
            comment: fields,
          });
        }
        return 'changed';
      }),
    );
  }
}
