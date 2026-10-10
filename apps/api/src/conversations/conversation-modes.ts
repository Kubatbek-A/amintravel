import { Inject, Injectable } from '@nestjs/common';
import { and, eq, type SQL, sql } from 'drizzle-orm';
import type pg from 'pg';
import { type Tx, withTransaction } from '../db/client.js';
import { DATABASE_POOL } from '../db/database.module.js';
import { type ConversationMode, conversations, messages } from '../db/schema.js';
import { withoutCustomerData } from './data-error.js';

/** What an action did: `missing` — no such conversation. */
export type ModeOutcome = 'changed' | 'unchanged' | 'missing';

/**
 * `mode_changed_at` for an update that sets the mode to `mode`: now when it changes, as it was when
 * the mode stays.
 */
export function modeChangedAtFor(mode: ConversationMode): SQL {
  return sql`case when ${conversations.mode} is distinct from ${mode} then now() else ${conversations.modeChangedAt} end`;
}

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
    .set({ status: 'cancelled', heldAt: null })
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

/** The values of a conversation a manager's action sets. */
type ModeValues = Partial<
  Pick<
    typeof conversations.$inferInsert,
    'mode' | 'status' | 'assignedManagerId' | 'unreadCount' | 'attention' | 'attentionAt'
  >
>;

/** A manager acted on the conversation: it no longer waits for one (`attention`). */
const ACTED = { attention: null, attentionAt: null } as const;

/**
 * Who answers a conversation, and the manager's marks on it (spec, section 9: «взять», «вернуть
 * AI», закрыть): each change is one short transaction that locks the conversation's row with its
 * update, so two managers acting at once are applied one after the other, and repeating an action
 * changes nothing. A change of the mode records its time (`mode_changed_at`): a message from the
 * phone older than it does not take the conversation back (ConversationsStore). Taking the
 * conversation, giving it back to the AI and closing it are a manager's answer to its mark for a
 * manager (`attention`): the mark goes.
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
          ...ACTED,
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
        this.#change(tx, conversationId, { mode: 'ai', assignedManagerId: null, ...ACTED }),
      ),
    );
  }

  /** The conversation is done: closed and read. The customer's next message opens it again. */
  async close(conversationId: string): Promise<ModeOutcome> {
    return withoutCustomerData('change a conversation', () =>
      withTransaction(this.pool, (tx) =>
        this.#change(tx, conversationId, { status: 'closed', unreadCount: 0, ...ACTED }),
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
   * The update itself locks the row until the commit. A mode that changes records the time.
   */
  async #change(tx: Tx, conversationId: string, values: ModeValues): Promise<ModeOutcome> {
    const columns = Object.keys(values) as (keyof typeof values)[];
    const differs = sql.join(
      columns.map((column) => sql`${conversations[column]} is distinct from ${values[column]}`),
      sql` or `,
    );
    const updated = await tx
      .update(conversations)
      .set({
        ...values,
        ...(values.mode === undefined ? {} : { modeChangedAt: modeChangedAtFor(values.mode) }),
      })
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
