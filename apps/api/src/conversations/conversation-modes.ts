import { Inject, Injectable } from '@nestjs/common';
import { and, eq, sql } from 'drizzle-orm';
import type pg from 'pg';
import { type Tx, withTransaction } from '../db/client.js';
import { DATABASE_POOL } from '../db/database.module.js';
import { conversations, messages } from '../db/schema.js';
import { withoutCustomerData } from './data-error.js';

/** What an action did: `missing` — no such conversation. */
export type ModeOutcome = 'changed' | 'unchanged' | 'missing';

/**
 * Cancels the AI's replies of a conversation that are not sent yet: a manager answers now (spec,
 * section 11, «Менеджер и AI отвечают одновременно»). Runs in the caller's transaction, after the
 * conversation's row is locked by its update. Returns how many were cancelled.
 *
 * Part 2: `message.send` sends only a message that is still `queued`, checked in the transaction
 * that claims it, so a reply cancelled here is never sent. Lock order: the conversation's row
 * first, then its messages; `message.send` (part 2) takes them in the same order.
 */
export async function cancelQueuedAiReplies(tx: Tx, conversationId: string): Promise<number> {
  const cancelled = await tx
    .update(messages)
    .set({ status: 'cancelled' })
    .where(
      and(
        eq(messages.conversationId, conversationId),
        eq(messages.author, 'ai'),
        eq(messages.status, 'queued'),
      ),
    )
    .returning({ id: messages.id });
  return cancelled.length;
}

/**
 * Who answers a conversation, and the manager's marks on it (spec, section 9: «взять», «вернуть
 * AI», закрыть): each change is one short transaction that locks the conversation's row with its
 * update, so two managers acting at once are applied one after the other, and repeating an action
 * changes nothing.
 */
@Injectable()
export class ConversationModes {
  constructor(@Inject(DATABASE_POOL) private readonly pool: pg.Pool) {}

  /**
   * A manager takes the conversation: it goes to `human`, assigned to them, and the AI's replies
   * not sent yet are cancelled. Taking a conversation another manager holds reassigns it.
   */
  async takeOver(
    conversationId: string,
    managerId: string,
  ): Promise<{ outcome: ModeOutcome; cancelled: number }> {
    return withoutCustomerData('change a conversation', () =>
      withTransaction(this.pool, async (tx) => {
        const outcome = await this.#change(tx, conversationId, {
          mode: 'human',
          assignedManagerId: managerId,
        });
        if (outcome === 'missing') return { outcome, cancelled: 0 };
        return { outcome, cancelled: await cancelQueuedAiReplies(tx, conversationId) };
      }),
    );
  }

  /** The AI answers the conversation again; nobody is assigned. */
  async returnToAi(conversationId: string): Promise<ModeOutcome> {
    return withoutCustomerData('change a conversation', () =>
      withTransaction(this.pool, (tx) =>
        this.#change(tx, conversationId, { mode: 'ai', assignedManagerId: null }),
      ),
    );
  }

  /** The conversation is done: closed and read. The customer's next message opens it again. */
  async close(conversationId: string): Promise<ModeOutcome> {
    return withoutCustomerData('change a conversation', () =>
      withTransaction(this.pool, (tx) =>
        this.#change(tx, conversationId, { status: 'closed', unreadCount: 0 }),
      ),
    );
  }

  /** A manager read the conversation. */
  async markRead(conversationId: string): Promise<ModeOutcome> {
    return withoutCustomerData('change a conversation', () =>
      withTransaction(this.pool, (tx) => this.#change(tx, conversationId, { unreadCount: 0 })),
    );
  }

  /**
   * Sets `values` on the conversation if any of them differs; `unchanged` when all are as given.
   * The update itself locks the row until the commit.
   */
  async #change(
    tx: Tx,
    conversationId: string,
    values: Partial<
      Pick<
        typeof conversations.$inferInsert,
        'mode' | 'status' | 'assignedManagerId' | 'unreadCount'
      >
    >,
  ): Promise<ModeOutcome> {
    const columns = Object.keys(values) as (keyof typeof values)[];
    const differs = sql.join(
      columns.map((column) => sql`${conversations[column]} is distinct from ${values[column]}`),
      sql` or `,
    );
    const updated = await tx
      .update(conversations)
      .set(values)
      .where(and(eq(conversations.id, conversationId), sql`(${differs})`))
      .returning({ id: conversations.id });
    if (updated.length > 0) return 'changed';
    const [exists] = await tx
      .select({ id: conversations.id })
      .from(conversations)
      .where(eq(conversations.id, conversationId))
      .for('update');
    return exists === undefined ? 'missing' : 'unchanged';
  }
}
