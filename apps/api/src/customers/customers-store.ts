import type { CustomerUpdate, DealNoteView } from '@amin/contracts';
import { Inject, Injectable } from '@nestjs/common';
import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import type pg from 'pg';
import { handToManagers } from '../conversations/conversation-modes.js';
import { withoutCustomerData } from '../conversations/data-error.js';
import { addModeNote } from '../conversations/system-notes.js';
import { announce } from '../db/change-notifications.js';
import { type Tx, withTransaction } from '../db/client.js';
import { DATABASE_POOL } from '../db/database.module.js';
import { conversations, customerNotes, customers, customerTags } from '../db/schema.js';
import { lockCustomer } from '../deals/deal-links.js';
import type { NoteAuthor } from '../deals/deals-store.js';

export type CustomerChangeOutcome = 'changed' | 'unchanged' | 'missing' | 'customer_erased';

/** What the transaction of a change did: its outcome, and the mark of the AI when it changed. */
interface Saved {
  outcome: CustomerChangeOutcome;
  aiOff: boolean | null;
}

/**
 * What a manager changes in a customer (stage 8, part 8; the spec of the CRM, sections 7 and 11.1).
 * The customer is locked first, as in an erasure: a write waiting for one sees it and is refused.
 */
@Injectable()
export class CustomersStore {
  constructor(@Inject(DATABASE_POOL) private readonly pool: pg.Pool) {}

  /**
   * The tags as a whole, the source and the words about it, «AI не отвечает этому клиенту» (stage
   * 10, part 20). The row of the customer is taken `FOR NO KEY UPDATE`, not `FOR KEY SHARE` as a
   * note takes it: this transaction writes the row and replaces the list of tags, and two managers
   * saving at once must not add up to more than the limit. It locks no conversation and no deal, so
   * a reply of the AI (a conversation and then this row) can only wait for it, never go round a
   * circle with it: the conversations follow a changed mark after it (#afterAiOff). `managerId` —
   * who changed it, named by the notes of the system.
   */
  async update(
    id: string,
    change: CustomerUpdate,
    managerId: string | null = null,
  ): Promise<CustomerChangeOutcome> {
    return withoutCustomerData('change a customer', async () => {
      const saved = await withTransaction(this.pool, async (tx): Promise<Saved> => {
        const [customer] = await tx
          .select({
            erasedAt: customers.erasedAt,
            source: customers.source,
            sourceNote: customers.sourceNote,
            aiOff: customers.aiOff,
          })
          .from(customers)
          .where(eq(customers.id, id))
          .for('no key update');
        if (customer === undefined) return { outcome: 'missing', aiOff: null };
        if (customer.erasedAt !== null) return { outcome: 'customer_erased', aiOff: null };

        const values: Partial<typeof customers.$inferInsert> = {};
        if (change.source !== undefined && change.source !== customer.source) {
          values.source = change.source;
        }
        if (change.sourceNote !== undefined && change.sourceNote !== customer.sourceNote) {
          values.sourceNote = change.sourceNote;
        }
        if (change.aiOff !== undefined && change.aiOff !== customer.aiOff) {
          values.aiOff = change.aiOff;
        }
        const tagsChanged =
          change.tags !== undefined && (await this.#replaceTags(tx, id, change.tags));
        const rowChanged = Object.keys(values).length > 0;
        if (rowChanged) {
          await tx
            .update(customers)
            .set({ ...values, updatedAt: sql`now()` })
            .where(eq(customers.id, id));
          // The triggers of part 1 announce the tags and the notes; nothing announces this row.
          await announce(tx, { type: 'customer.updated', customerId: id });
        }
        return {
          outcome: rowChanged || tagsChanged ? 'changed' : 'unchanged',
          // A mark pressed again repairs a half-done one: the conversations follow it again.
          aiOff: values.aiOff ?? (change.aiOff === true ? true : null),
        };
      });
      if (saved.aiOff !== null) await this.#afterAiOff(id, saved.aiOff, managerId);
      return saved.outcome;
    });
  }

  /**
   * The conversations of a customer whose mark «AI не отвечает этому клиенту» changed (stage 10,
   * part 20), each in a short transaction of its own after the customer's: set — one of the AI goes
   * to the managers, to the one who set it, as when a manager takes it (handToManagers); cleared —
   * the mode stays (a manager gives it back with «Вернуть AI»). Either way a note of the system names
   * who did it and when, and the panels read the conversation again (`updated_at`).
   */
  async #afterAiOff(customerId: string, aiOff: boolean, managerId: string | null): Promise<void> {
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
          .set({ updatedAt: sql`now()` })
          .where(eq(conversations.id, id));
        // Set: the note only when a conversation of the AI was really handed over.
        if (aiOff && !(await handToManagers(tx, id, managerId))) return;
        await addModeNote(tx, id, { reason: aiOff ? 'ai_off' : 'ai_on', managerId });
      });
    }
  }

  /** Makes the list of tags this one; true when anything was added or removed. */
  async #replaceTags(tx: Tx, customerId: string, tags: readonly string[]): Promise<boolean> {
    const before = (
      await tx
        .select({ tag: customerTags.tag })
        .from(customerTags)
        .where(eq(customerTags.customerId, customerId))
    ).map((row) => row.tag);
    const gone = before.filter((tag) => !tags.includes(tag));
    const fresh = tags.filter((tag) => !before.includes(tag));
    if (gone.length > 0) {
      await tx
        .delete(customerTags)
        .where(and(eq(customerTags.customerId, customerId), inArray(customerTags.tag, gone)));
    }
    if (fresh.length > 0) {
      await tx.insert(customerTags).values(fresh.map((tag) => ({ customerId, tag })));
    }
    return gone.length > 0 || fresh.length > 0;
  }

  /** A note of the customer, on no deal. Waits for an erasure and refuses after it. */
  async addNote(
    customerId: string,
    author: NoteAuthor,
    text: string,
  ): Promise<DealNoteView | 'missing' | 'customer_erased'> {
    return withoutCustomerData('write a note', () =>
      withTransaction(this.pool, async (tx) => {
        const customer = await lockCustomer(tx, customerId);
        if (customer === undefined) return 'missing';
        if (customer.erasedAt !== null) return 'customer_erased';
        const [note] = await tx
          .insert(customerNotes)
          .values({ customerId, managerId: author.id, text })
          .returning({ id: customerNotes.id, createdAt: customerNotes.createdAt });
        return {
          id: note!.id,
          dealId: null,
          manager: { id: author.id, name: author.name },
          text,
          createdAt: note!.createdAt.toISOString(),
        };
      }),
    );
  }
}
