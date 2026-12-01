import type { DealCreate, DealLose, DealNoteView, DealStage, DealUpdate } from '@amin/contracts';
import { Inject, Injectable } from '@nestjs/common';
import { and, asc, eq, ne, sql } from 'drizzle-orm';
import type pg from 'pg';
import { ConversationsDataError, withoutCustomerData } from '../conversations/data-error.js';
import { type Db, type Tx, withTransaction } from '../db/client.js';
import { DATABASE_POOL, InjectDb } from '../db/database.module.js';
import { PgErrorCode } from '../db/errors.js';
import {
  conversations,
  customerNotes,
  DEAL_IS_OPEN,
  dealEvents,
  deals,
  leads,
  managers,
  type NewDeal,
} from '../db/schema.js';
import { recordChanges } from '../customers/customer-changes.js';
import {
  cancelLivingLeads,
  isClosedStage,
  type LeadOfDeal,
  leadsOfDeal,
  lockCustomer,
  lockCustomerOfConversation,
  lockDeal,
  lostValues,
  mainOf,
  moveMainLead,
  type NewDealEvent,
  noteInstagramSource,
  recomputedDetails,
  stageValues,
} from './deal-links.js';

export type DealCreateOutcome =
  | { id: string }
  | 'conversation_missing'
  | 'customer_missing'
  | 'customer_erased'
  | 'open_exists'
  | 'manager_unknown';

/** What a deal for a customer is opened with (`POST /deals` with `customerId`). */
export type DealForCustomer = Extract<DealCreate, { customerId: string }>;

export type DealChangeOutcome =
  | 'changed'
  | 'unchanged'
  | 'missing'
  | 'closed'
  | 'customer_erased'
  | 'manager_unknown'
  | 'dates_inverted';

export type DealLoseOutcome =
  'lost' | 'missing' | 'closed' | 'customer_erased' | 'paid_confirm_required';

export type DealReopenOutcome =
  'reopened' | 'missing' | 'not_closed' | 'customer_erased' | 'open_exists' | 'merged';

export type NoteRemoveOutcome = 'removed' | 'missing' | 'forbidden';

/** Who writes: the note's author is told in the answer without reading the row back. */
export interface NoteAuthor {
  id: string;
  name: string;
}

/** Who wrote the stage: a manager. */
const openedStage = 'new_contact' as const;

/**
 * What a manager changes in a deal (stage 8, part 4; the spec of the CRM, sections 5.4–5.6, 7): a
 * new deal by hand, a change, a loss with its reason, a return to work, the notes. Each is one
 * transaction with the locks in the order of `deal-links.ts`; a refusal is decided before anything
 * is written. A change leaves the job the stage only by the way of a new `facts_since` (5.4).
 */
@Injectable()
export class DealsStore {
  constructor(
    @InjectDb() private readonly db: Db,
    @Inject(DATABASE_POOL) private readonly pool: pg.Pool,
  ) {}

  /** A deal by hand (`POST /deals`): the job raises its stage from the facts after this moment. */
  async create(conversationId: string, managerId: string): Promise<DealCreateOutcome> {
    const made = await withoutCustomerData('open a deal', () =>
      withTransaction(this.pool, async (tx) => {
        const conversation = await lockCustomerOfConversation(tx, conversationId);
        if (conversation === undefined) return 'conversation_missing' as const;
        if (conversation.erasedAt !== null) return 'customer_erased' as const;
        const at = new Date();
        const [previous] = await tx
          .select({ id: deals.id })
          .from(deals)
          .where(eq(deals.customerId, conversation.customerId))
          .orderBy(sql`${deals.closedAt} desc nulls last`)
          .limit(1);
        const [created] = await tx
          .insert(deals)
          .values({
            customerId: conversation.customerId,
            conversationId,
            previousDealId: previous?.id ?? null,
            stage: openedStage,
            stageSource: 'auto',
            stageChangedAt: at,
            factsSince: at,
            assignedManagerId: managerId,
            touchedAt: at,
            createdAt: at,
          })
          .onConflictDoNothing()
          .returning({ id: deals.id });
        if (created === undefined) return 'open_exists' as const;
        await tx.insert(dealEvents).values({
          dealId: created.id,
          at,
          kind: 'created',
          actor: 'manager',
          managerId,
          toStage: openedStage,
        });
        return {
          id: created.id,
          customerId: conversation.customerId,
          channel: conversation.channel,
        };
      }),
    );
    if (typeof made === 'string') return made;
    if (made.channel === 'instagram') await noteInstagramSource(this.db, made.customerId);
    return { id: made.id };
  }

  /**
   * A deal by hand for a customer (stage 10, part 46; task 3, item 5): one who phoned or came in,
   * written or not. On the conversation the customer wrote to last, or on none — `deal.sweep` gives
   * it the conversation when the customer writes. The manager given (the one asking otherwise)
   * holds it; a stage given is the manager's (the job leaves it alone), `new_contact` stays the
   * job's to raise from the facts after this moment. The place, the dates and the sum given are the
   * manager's too (`details_by_manager`). The customer is locked `FOR KEY SHARE`, as everywhere: an
   * erasure is waited for and refused after; the unique index of the open deals makes a rival one
   * `open_exists`.
   */
  async createForCustomer(input: DealForCustomer, managerId: string): Promise<DealCreateOutcome> {
    const made = await withoutCustomerData('open a deal', () =>
      withTransaction(this.pool, async (tx) => {
        const customer = await lockCustomer(tx, input.customerId);
        if (customer === undefined) return 'customer_missing' as const;
        if (customer.erasedAt !== null) return 'customer_erased' as const;
        const holder = input.assignedManagerId === undefined ? managerId : input.assignedManagerId;
        if (holder !== null && !(await this.#isActive(tx, holder))) {
          return 'manager_unknown' as const;
        }
        const [conversation] = await tx
          .select({ id: conversations.id, channel: conversations.channel })
          .from(conversations)
          .where(eq(conversations.customerId, input.customerId))
          .orderBy(
            sql`${conversations.lastCustomerMessageAt} desc nulls last`,
            asc(conversations.id),
          )
          .limit(1);
        const [previous] = await tx
          .select({ id: deals.id })
          .from(deals)
          .where(eq(deals.customerId, input.customerId))
          .orderBy(sql`${deals.closedAt} desc nulls last`)
          .limit(1);
        const at = new Date();
        const stage = input.stage ?? openedStage;
        const details =
          input.destination !== undefined ||
          input.tripFrom !== undefined ||
          input.tripTo !== undefined ||
          input.amount !== undefined;
        const [created] = await tx
          .insert(deals)
          .values({
            customerId: input.customerId,
            conversationId: conversation?.id ?? null,
            previousDealId: previous?.id ?? null,
            stage,
            stageSource: stage === openedStage ? 'auto' : 'manager',
            stageChangedAt: at,
            factsSince: at,
            assignedManagerId: holder,
            destination: input.destination ?? null,
            tripFrom: input.tripFrom ?? null,
            tripTo: input.tripTo ?? null,
            adults: input.adults ?? null,
            childrenAges: input.childrenAges ?? null,
            amount: input.amount ?? null,
            currency: input.currency ?? null,
            paymentDueOn: input.paymentDueOn ?? null,
            detailsByManager: details,
            touchedAt: at,
            createdAt: at,
          })
          .onConflictDoNothing()
          .returning({ id: deals.id });
        if (created === undefined) return 'open_exists' as const;
        await tx.insert(dealEvents).values([
          {
            dealId: created.id,
            at,
            kind: 'created',
            actor: 'manager',
            managerId,
            toStage: stage,
            comment: input.comment ?? null,
          },
          ...(holder !== null && holder !== managerId
            ? [
                {
                  dealId: created.id,
                  at,
                  kind: 'assigned' as const,
                  actor: 'manager' as const,
                  managerId: holder,
                },
              ]
            : []),
        ]);
        return { id: created.id, channel: conversation?.channel ?? null };
      }),
    );
    if (typeof made === 'string') return made;
    if (made.channel === 'instagram') await noteInstagramSource(this.db, input.customerId);
    return { id: made.id };
  }

  /** A change (`PATCH /deals/:id`): what differs is written, in one row of history per kind. */
  async update(id: string, managerId: string, change: DealUpdate): Promise<DealChangeOutcome> {
    return withoutCustomerData('change a deal', () =>
      withTransaction(this.pool, async (tx) => {
        const locked = await lockDeal(tx, id);
        if (locked === undefined) return 'missing';
        const { deal, erased } = locked;
        if (change.comment !== undefined && erased) return 'customer_erased';
        const stage =
          change.stage !== undefined && change.stage !== deal.stage ? change.stage : undefined;
        if (stage !== undefined && isClosedStage(deal.stage)) return 'closed';
        const tripFrom = change.tripFrom === undefined ? deal.tripFrom : change.tripFrom;
        const tripTo = change.tripTo === undefined ? deal.tripTo : change.tripTo;
        if (tripFrom !== null && tripTo !== null && tripFrom > tripTo) return 'dates_inverted';

        const at = new Date();
        const values: Partial<NewDeal> = {};
        const events: NewDealEvent[] = [];
        const event = (
          rest: Omit<NewDealEvent, 'dealId' | 'at' | 'actor' | 'managerId'> & {
            managerId?: string | null;
          },
        ): NewDealEvent => ({
          dealId: id,
          at,
          actor: 'manager',
          managerId,
          ...rest,
        });

        if (stage !== undefined) {
          Object.assign(values, stageValues(stage, at));
          events.push(
            event({
              kind: 'stage',
              fromStage: deal.stage,
              toStage: stage,
              comment: change.comment ?? null,
            }),
          );
        } else if (change.comment !== undefined) {
          events.push(event({ kind: 'comment', comment: change.comment }));
        }

        const assignee = change.assignedManagerId;
        if (assignee !== undefined && assignee !== deal.assignedManagerId) {
          if (assignee !== null && !(await this.#isActive(tx, assignee))) return 'manager_unknown';
          values.assignedManagerId = assignee;
          // The holder, as the job names them: `actor` tells who did it.
          events.push(event({ kind: 'assigned', managerId: assignee }));
        } else if (
          assignee === undefined &&
          stage !== undefined &&
          deal.assignedManagerId === null
        ) {
          values.assignedManagerId = managerId;
          events.push(event({ kind: 'assigned' }));
        }

        const details = this.#detailsOf(deal, change);
        if (Object.keys(details).length > 0)
          Object.assign(values, details, { detailsByManager: true });
        const paymentDue =
          change.paymentDueOn !== undefined && change.paymentDueOn !== deal.paymentDueOn;
        if (change.paymentDueOn !== undefined && paymentDue)
          values.paymentDueOn = change.paymentDueOn;
        // Who travels (stage 10, part 46): the manager's alone, the job never writes it.
        const sameAges = (a: readonly number[] | null, b: readonly number[] | null) =>
          (a ?? []).join(',') === (b ?? []).join(',') && (a === null) === (b === null);
        const adults = change.adults !== undefined && change.adults !== deal.adults;
        const ages =
          change.childrenAges !== undefined && !sameAges(change.childrenAges, deal.childrenAges);
        if (adults) values.adults = change.adults;
        if (ages) values.childrenAges = change.childrenAges;
        // A reminder (stage 10, part 46): the day and the text together; null clears it.
        const reminder =
          change.reminder !== undefined && (change.reminder?.on ?? null) !== deal.reminderOn
            ? true
            : change.reminder !== undefined &&
              (change.reminder?.text ?? null) !== deal.reminderText;
        if (reminder) {
          values.reminderOn = change.reminder?.on ?? null;
          values.reminderText = change.reminder?.text ?? null;
        }
        if (Object.keys(details).length > 0 || paymentDue || adults || ages || reminder) {
          events.push(event({ kind: 'details' }));
        }

        const holder = values.assignedManagerId;
        if (stage !== undefined || typeof holder === 'string') {
          const before = await leadsOfDeal(tx, id);
          const after =
            stage === undefined
              ? before
              : await moveMainLead(
                  tx,
                  before,
                  stage,
                  managerId,
                  typeof holder === 'string' ? holder : managerId,
                );
          if (typeof holder === 'string') await this.#holdMainLead(tx, after, holder);
          if (after !== before && values.detailsByManager !== true) {
            Object.assign(values, recomputedDetails(deal, after));
          }
        }

        if (Object.keys(values).length === 0 && events.length === 0) return 'unchanged';
        await tx
          .update(deals)
          .set({ ...values, touchedAt: at })
          .where(eq(deals.id, id));
        if (events.length > 0) await tx.insert(dealEvents).values(events);
        return 'changed';
      }),
    );
  }

  /** Closes the deal as lost (`POST /deals/:id/lose`): the first table of 5.6, its `lost` row. */
  async lose(id: string, managerId: string, body: DealLose): Promise<DealLoseOutcome> {
    return withoutCustomerData('lose a deal', () =>
      withTransaction(this.pool, async (tx) => {
        const locked = await lockDeal(tx, id);
        if (locked === undefined) return 'missing';
        const { deal, erased } = locked;
        if (deal.stage === 'lost' || deal.stage === 'returned') return 'closed';
        if (body.comment !== undefined && erased) return 'customer_erased';
        const rows = await leadsOfDeal(tx, id);
        const paid =
          rows.some((lead) => lead.status === 'paid') ||
          deal.stage === 'paid' ||
          deal.stage === 'in_trip';
        if (paid && body.confirmPaid !== true) return 'paid_confirm_required';

        await cancelLivingLeads(tx, rows, managerId);
        const at = new Date();
        const comment = body.comment ?? null;
        const values = lostValues(deal.stage, body.reason, comment, at);
        const events: NewDealEvent[] = [
          {
            dealId: id,
            at,
            kind: 'lost',
            actor: 'manager',
            managerId,
            fromStage: deal.stage,
            toStage: 'lost',
            comment,
          },
        ];
        if (deal.assignedManagerId === null) {
          values.assignedManagerId = managerId;
          events.push({ dealId: id, at, kind: 'assigned', actor: 'manager', managerId });
        }
        await tx
          .update(deals)
          .set({ ...values, touchedAt: at })
          .where(eq(deals.id, id));
        await tx.insert(dealEvents).values(events);
        return 'lost';
      }),
    );
  }

  /** Back to work (`POST /deals/:id/reopen`): an open stage; the main lead follows it by the first table of 5.6 unless it is paid. */
  async reopen(
    id: string,
    managerId: string,
    stage: Exclude<DealStage, 'lost' | 'returned'>,
  ): Promise<DealReopenOutcome> {
    try {
      return await withoutCustomerData('reopen a deal', () =>
        withTransaction(this.pool, async (tx) => {
          const locked = await lockDeal(tx, id);
          if (locked === undefined) return 'missing';
          const { deal, erased } = locked;
          if (!isClosedStage(deal.stage)) return 'not_closed';
          // Its leads went to the deal that stayed; back in work it would split one customer again.
          if (deal.lostReason === 'merged') return 'merged';
          if (erased) return 'customer_erased';
          const [open] = await tx
            .select({ id: deals.id })
            .from(deals)
            .where(and(eq(deals.customerId, deal.customerId), DEAL_IS_OPEN, ne(deals.id, id)))
            .limit(1);
          if (open !== undefined) return 'open_exists';

          const at = new Date();
          const values: Partial<NewDeal> = {
            ...stageValues(stage, at),
            lostReason: null,
            lostComment: null,
            lostFromStage: null,
            touchedAt: at,
          };
          const events: NewDealEvent[] = [
            {
              dealId: id,
              at,
              kind: 'reopened',
              actor: 'manager',
              managerId,
              fromStage: deal.stage,
              toStage: stage,
            },
          ];
          if (deal.assignedManagerId === null) {
            values.assignedManagerId = managerId;
            events.push({ dealId: id, at, kind: 'assigned', actor: 'manager', managerId });
          }
          const before = await leadsOfDeal(tx, id);
          // Back in work is not a refund: a paid lead stays paid until a manager changes it.
          const after =
            mainOf(before)?.status === 'paid'
              ? before
              : await moveMainLead(tx, before, stage, managerId);
          Object.assign(values, recomputedDetails(deal, after));
          await tx.update(deals).set(values).where(eq(deals.id, id));
          await tx.insert(dealEvents).values(events);
          return 'reopened';
        }),
      );
    } catch (error) {
      if (
        error instanceof ConversationsDataError &&
        error.code === PgErrorCode.uniqueViolation &&
        error.constraint === 'deals_open_customer_key'
      ) {
        return 'open_exists';
      }
      throw error;
    }
  }

  /** A note of the customer, written on this deal. Waits for an erasure and refuses after it. */
  async addNote(
    dealId: string,
    author: NoteAuthor,
    text: string,
  ): Promise<DealNoteView | 'missing' | 'customer_erased'> {
    return withoutCustomerData('write a note', () =>
      withTransaction(this.pool, async (tx) => {
        const locked = await lockDeal(tx, dealId);
        if (locked === undefined) return 'missing';
        if (locked.erased) return 'customer_erased';
        const [note] = await tx
          .insert(customerNotes)
          .values({ customerId: locked.deal.customerId, dealId, managerId: author.id, text })
          .returning({ id: customerNotes.id, createdAt: customerNotes.createdAt });
        await tx.update(deals).set({ touchedAt: new Date() }).where(eq(deals.id, dealId));
        await recordChanges(tx, locked.deal.customerId, author.id, [
          { field: 'note', before: null, after: text },
        ]);
        return {
          id: note!.id,
          dealId,
          manager: { id: author.id, name: author.name },
          text,
          createdAt: note!.createdAt.toISOString(),
        };
      }),
    );
  }

  /**
   * Deletes a note: its author or an administrator. The history of the customer keeps what it said
   * (stage 10, part 46), until an erasure.
   */
  async removeNote(
    noteId: string,
    manager: { id: string; role: string },
  ): Promise<NoteRemoveOutcome> {
    return withoutCustomerData('delete a note', () =>
      withTransaction(this.pool, async (tx) => {
        const note = await this.#lockNote(tx, noteId);
        if (note === undefined) return 'missing';
        if (manager.role !== 'admin' && note.managerId !== manager.id) return 'forbidden';
        await tx.delete(customerNotes).where(eq(customerNotes.id, noteId));
        await recordChanges(tx, note.customerId, manager.id, [
          { field: 'note', before: note.text, after: null },
        ]);
        return 'removed';
      }),
    );
  }

  /**
   * A new text of a note (stage 10, part 46): its author or an administrator, as a deletion. The
   * history of the customer keeps the text before and after. Answers with the note.
   */
  async editNote(
    noteId: string,
    manager: { id: string; role: string },
    text: string,
  ): Promise<DealNoteView | 'missing' | 'forbidden' | 'customer_erased'> {
    return withoutCustomerData('change a note', () =>
      withTransaction(this.pool, async (tx) => {
        const note = await this.#lockNote(tx, noteId);
        if (note === undefined) return 'missing';
        if (manager.role !== 'admin' && note.managerId !== manager.id) return 'forbidden';
        if (note.erased) return 'customer_erased';
        if (note.text !== text) {
          await tx.update(customerNotes).set({ text }).where(eq(customerNotes.id, noteId));
          await recordChanges(tx, note.customerId, manager.id, [
            { field: 'note', before: note.text, after: text },
          ]);
        }
        const [author] =
          note.managerId === null
            ? []
            : await tx
                .select({ id: managers.id, name: managers.name })
                .from(managers)
                .where(eq(managers.id, note.managerId));
        return {
          id: noteId,
          dealId: note.dealId,
          manager: author ?? null,
          text,
          createdAt: note.createdAt.toISOString(),
        };
      }),
    );
  }

  /**
   * A note and its customer: the customer `FOR KEY SHARE` first (waits for an erasure and sees it,
   * the order of `deal-links.ts`), the note `FOR UPDATE` after. Undefined when either is gone.
   */
  async #lockNote(tx: Tx, noteId: string) {
    const [seen] = await tx
      .select({ customerId: customerNotes.customerId })
      .from(customerNotes)
      .where(eq(customerNotes.id, noteId));
    if (seen === undefined) return undefined;
    const customer = await lockCustomer(tx, seen.customerId);
    if (customer === undefined) return undefined;
    const [note] = await tx
      .select()
      .from(customerNotes)
      .where(eq(customerNotes.id, noteId))
      .for('update');
    return note === undefined || note.customerId !== seen.customerId
      ? undefined
      : { ...note, erased: customer.erasedAt !== null };
  }

  async #isActive(tx: Tx, managerId: string): Promise<boolean> {
    const [manager] = await tx
      .select({ id: managers.id })
      .from(managers)
      .where(and(eq(managers.id, managerId), eq(managers.active, true)))
      .for('key share');
    return manager !== undefined;
  }

  /** The place, the dates and the sum as they change; `detailsByManager` goes with any of them. */
  #detailsOf(deal: typeof deals.$inferSelect, change: DealUpdate): Partial<NewDeal> {
    const details: Partial<NewDeal> = {};
    if (change.destination !== undefined && change.destination !== deal.destination) {
      details.destination = change.destination;
    }
    if (change.tripFrom !== undefined && change.tripFrom !== deal.tripFrom)
      details.tripFrom = change.tripFrom;
    if (change.tripTo !== undefined && change.tripTo !== deal.tripTo)
      details.tripTo = change.tripTo;
    if (
      change.amount !== undefined &&
      (change.amount !== deal.amount || change.currency !== deal.currency)
    ) {
      details.amount = change.amount;
      details.currency = change.currency ?? null;
    }
    return details;
  }

  /** The holder of the card holds the main lead too, if nobody did (section 5.5). */
  async #holdMainLead(tx: Tx, rows: readonly LeadOfDeal[], holder: string): Promise<void> {
    const main = mainOf(rows);
    if (main === undefined || main.assignedManagerId !== null) return;
    await tx.update(leads).set({ assignedManagerId: holder }).where(eq(leads.id, main.id));
  }
}
