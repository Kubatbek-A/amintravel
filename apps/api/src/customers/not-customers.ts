import type { NotCustomerMark } from '@amin/contracts';
import { Inject, Injectable } from '@nestjs/common';
import { and, asc, eq, inArray, isNull, sql } from 'drizzle-orm';
import type pg from 'pg';
import { handToManagers } from '../conversations/conversation-modes.js';
import { withoutCustomerData } from '../conversations/data-error.js';
import { addModeNote, type ModeChange } from '../conversations/system-notes.js';
import { announce } from '../db/change-notifications.js';
import { type Tx, withTransaction } from '../db/client.js';
import { DATABASE_POOL } from '../db/database.module.js';
import {
  conversations,
  customers,
  DEAL_IS_OPEN,
  dealEvents,
  deals,
  leadEvents,
  leads,
} from '../db/schema.js';
import {
  cancelLivingLeads,
  leadsOfDeal,
  lostValues,
  type SettableStage,
} from '../deals/deal-links.js';
import { changeOf, recordChanges } from './customer-changes.js';

/** What a mark did; `booked` — refused: the contact has a booking or money. */
export type NotCustomerOutcome = 'changed' | 'unchanged' | 'missing' | 'customer_erased' | 'booked';

/** The stages of an open deal with a booking or money on it: the mark is refused. */
const BOOKED_STAGES: readonly string[] = ['booked', 'paid', 'in_trip'];

/**
 * «Не клиент» (stage 10, part 106; the owner: «Делай отметку»): a manager marks a contact who is not
 * a customer, and takes the mark away («Это клиент»). The mark is one transaction that locks the
 * customer `FOR UPDATE`, as an erasure does: a deal by hand, a lead by hand and `deal.sweep` take the
 * customer `FOR KEY SHARE` (deal-links.ts), wait for it and see the mark after. The open deal is lost
 * by the reason of the system `not_customer` and its living leads are cancelled, as a manager
 * closing it would (DealsStore.lose); a booking or money refuses the mark (`booked`) — a manager
 * decides them, not the mark. The conversations follow after, each in a short transaction of its
 * own (as «AI не отвечает этому клиенту», CustomersStore): one of the AI goes to the managers — to
 * nobody: such a contact is no manager's customer — its mark for a manager goes, and a note of the
 * system tells who did it. Taking the mark away reopens nothing: the customer's next message opens
 * a deal as usual.
 */
@Injectable()
export class NotCustomers {
  constructor(@Inject(DATABASE_POOL) private readonly pool: pg.Pool) {}

  async mark(
    customerId: string,
    mark: NotCustomerMark,
    managerId: string,
  ): Promise<NotCustomerOutcome> {
    return withoutCustomerData('mark a contact not a customer', async () => {
      const done = await withTransaction(this.pool, (tx) =>
        this.#mark(tx, customerId, mark, managerId),
      );
      // Pressed again: nothing is written, the conversations are made to follow it once more.
      if (done.outcome === 'changed' || done.outcome === 'unchanged') {
        await this.#follow(
          customerId,
          true,
          done.noted ? { reason: 'not_customer', managerId, kind: mark.kind } : null,
        );
      }
      return done.outcome;
    });
  }

  async unmark(
    customerId: string,
    managerId: string,
  ): Promise<Exclude<NotCustomerOutcome, 'booked'>> {
    return withoutCustomerData('take the mark «Не клиент» away', async () => {
      const outcome = await withTransaction(this.pool, async (tx) => {
        const customer = await this.#lock(tx, customerId);
        if (customer === undefined) return 'missing' as const;
        if (customer.erasedAt !== null) return 'customer_erased' as const;
        if (customer.notCustomer === null) return 'unchanged' as const;
        await tx
          .update(customers)
          .set({
            notCustomer: null,
            notCustomerNote: null,
            notCustomerAt: null,
            notCustomerBy: null,
            updatedAt: sql`now()`,
          })
          .where(eq(customers.id, customerId));
        await recordChanges(
          tx,
          customerId,
          managerId,
          changeOf('notCustomer', customer.notCustomer, null),
        );
        await announce(tx, { type: 'customer.updated', customerId });
        return 'changed' as const;
      });
      if (outcome === 'changed') {
        await this.#follow(customerId, false, { reason: 'customer_again', managerId });
      }
      return outcome;
    });
  }

  /** The customer `FOR UPDATE`: a deal, a lead, `deal.sweep` of them wait for it. */
  async #lock(tx: Tx, customerId: string) {
    const [customer] = await tx
      .select({
        erasedAt: customers.erasedAt,
        notCustomer: customers.notCustomer,
        notCustomerNote: customers.notCustomerNote,
      })
      .from(customers)
      .where(eq(customers.id, customerId))
      .for('update');
    return customer;
  }

  /** The mark in one transaction; `noted` — the kind changed: the conversations get a note. */
  async #mark(
    tx: Tx,
    customerId: string,
    mark: NotCustomerMark,
    managerId: string,
  ): Promise<{ outcome: NotCustomerOutcome; noted: boolean }> {
    const customer = await this.#lock(tx, customerId);
    if (customer === undefined) return { outcome: 'missing', noted: false };
    if (customer.erasedAt !== null) return { outcome: 'customer_erased', noted: false };
    const note = mark.note ?? null;
    if (customer.notCustomer === mark.kind && customer.notCustomerNote === note) {
      return { outcome: 'unchanged', noted: false };
    }
    // In the order of `deal-links.ts`: the customer, the deal, its leads.
    const [open] = await tx
      .select()
      .from(deals)
      .where(and(eq(deals.customerId, customerId), DEAL_IS_OPEN))
      .for('update');
    const [booked] = await tx
      .select({ id: leads.id })
      .from(leads)
      .where(and(eq(leads.customerId, customerId), eq(leads.status, 'booked')))
      .limit(1);
    if (booked !== undefined || (open !== undefined && BOOKED_STAGES.includes(open.stage))) {
      return { outcome: 'booked', noted: false };
    }
    const at = new Date();
    if (open !== undefined) {
      const rows = await leadsOfDeal(tx, open.id);
      if (rows.some((lead) => lead.status === 'paid')) return { outcome: 'booked', noted: false };
      await cancelLivingLeads(tx, rows, managerId);
      await tx
        .update(deals)
        .set({
          ...lostValues(open.stage as SettableStage, 'not_customer', null, at),
          touchedAt: at,
        })
        .where(eq(deals.id, open.id));
      await tx.insert(dealEvents).values({
        dealId: open.id,
        at,
        kind: 'lost',
        actor: 'manager',
        managerId,
        fromStage: open.stage,
        toStage: 'lost',
      });
    }
    // The living leads no deal holds yet (deal.sweep links them later): cancelled as well — the
    // window says «Заявки «Новая» и «В работе» отменятся»; after «Это клиент» none opens a deal.
    const unlinked = await tx
      .select({ id: leads.id, status: leads.status })
      .from(leads)
      .where(
        and(
          eq(leads.customerId, customerId),
          isNull(leads.dealId),
          inArray(leads.status, ['new', 'in_progress']),
        ),
      )
      .for('update');
    for (const lead of unlinked) {
      await tx.update(leads).set({ status: 'cancelled' }).where(eq(leads.id, lead.id));
      await tx.insert(leadEvents).values({
        leadId: lead.id,
        managerId,
        fromStatus: lead.status,
        toStatus: 'cancelled',
        comment: null,
      });
    }
    await tx
      .update(customers)
      .set({
        notCustomer: mark.kind,
        notCustomerNote: note,
        notCustomerAt: at,
        notCustomerBy: managerId,
        updatedAt: sql`now()`,
      })
      .where(eq(customers.id, customerId));
    await recordChanges(
      tx,
      customerId,
      managerId,
      changeOf('notCustomer', customer.notCustomer, mark.kind),
    );
    await announce(tx, { type: 'customer.updated', customerId });
    return { outcome: 'changed', noted: customer.notCustomer !== mark.kind };
  }

  /**
   * The conversations of the customer after the mark changed, each in a short transaction of its
   * own: the panels read them again (`updated_at`); `marked` — one of the AI goes to the managers,
   * to nobody, and its mark for a manager goes; `note` — the note of the system to write in each.
   */
  async #follow(customerId: string, marked: boolean, note: ModeChange | null): Promise<void> {
    const rows = await withTransaction(this.pool, (tx) =>
      tx
        .select({ id: conversations.id })
        .from(conversations)
        .where(eq(conversations.customerId, customerId))
        .orderBy(asc(conversations.id)),
    );
    for (const { id } of rows) {
      await withTransaction(this.pool, async (tx) => {
        await tx
          .update(conversations)
          .set({
            updatedAt: sql`now()`,
            ...(marked ? { attention: null, attentionAt: null } : {}),
          })
          .where(eq(conversations.id, id));
        if (marked) await handToManagers(tx, id, null);
        if (note !== null) await addModeNote(tx, id, note);
      });
    }
  }
}
