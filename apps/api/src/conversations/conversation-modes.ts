import { Inject, Injectable, Optional } from '@nestjs/common';
import { and, eq, isNotNull, isNull, notInArray, type SQL, sql } from 'drizzle-orm';
import type pg from 'pg';
import { numberAiOff } from '../channels/whatsapp/whatsapp-accounts.js';
import { type Tx, withTransaction } from '../db/client.js';
import { DATABASE_POOL } from '../db/database.module.js';
import { type ConversationMode, conversations, customers, leads, messages } from '../db/schema.js';
import { AiTurnSchedule } from './ai-turn-schedule.js';
import { withoutCustomerData } from './data-error.js';
import { addModeNote } from './system-notes.js';

/**
 * What an action did: `missing` — no such conversation; `ai_off` — refused: the AI does not answer
 * the customer (`customers.ai_off`, stage 10, part 20).
 */
export type ModeOutcome = 'changed' | 'unchanged' | 'missing' | 'ai_off';

/**
 * The mode a conversation had before an update that returns it: PostgreSQL 18 reads `old` in
 * RETURNING. One statement both changes the row and tells whether the mode changed.
 */
export const modeBefore = sql<ConversationMode>`old.mode`;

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

/**
 * Cancels the AI's replies of a conversation the customer's new message made stale (stage 10,
 * part 36 — the dialogue of 26.11: two replies waited half an hour for the limit of messages to a
 * contact in an hour and would have gone out of their time). Only while one of them waits for that
 * limit (`deferred_until`): then every reply of the AI not typed yet is cancelled, marked `stale`
 * for the panel — whole with its photos, and only a reply none of whose messages has begun to go
 * and with no list (its numbers are the current list the next turn reads: it goes later); never
 * the AI's last reply before a manager
 * (`handoff_final`). The turn the new message sets answers once: its history leaves the cancelled
 * out. In the caller's transaction, after the conversation's row is locked (the order of
 * message.send, which sends only a message still `queued`); the number cancelled.
 */
export async function cancelStaleAiReplies(tx: Tx, conversationId: string): Promise<number> {
  const [waiting] = await tx
    .select({ id: messages.id })
    .from(messages)
    .where(
      and(
        eq(messages.conversationId, conversationId),
        eq(messages.author, 'ai'),
        eq(messages.status, 'queued'),
        isNotNull(messages.deferredUntil),
      ),
    )
    .limit(1);
  if (waiting === undefined) return 0;
  const cancelled = await tx
    .update(messages)
    .set({ status: 'cancelled', cancelReason: 'stale', deferredUntil: null, heldAt: null })
    .where(
      and(
        eq(messages.conversationId, conversationId),
        eq(messages.author, 'ai'),
        eq(messages.status, 'queued'),
        eq(messages.handoffFinal, false),
        isNull(messages.typingUntil),
        isNull(messages.sendingUntil),
        sql`not exists (select 1 from messages g where g.conversation_id = messages.conversation_id and coalesce(g.part_of, g.id) = coalesce(messages.part_of, messages.id) and (g.status in ('sent', 'delivered', 'read') or (g.status = 'queued' and g.typing_until is not null)))`,
        // A reply with a list stays (its numbers are the current list the next turn reads).
        sql`not exists (select 1 from messages l where l.conversation_id = messages.conversation_id and l.part_of = coalesce(messages.part_of, messages.id) and l.type = 'text')`,
      ),
    )
    .returning({ id: messages.id });
  return cancelled.length;
}

/**
 * Cancels the AI's last reply before a manager (`handoff_final`, stage 4, part 3) not sent yet: a
 * manager wrote from the phone, though the channel told of it after the handoff. In the caller's
 * transaction, after the conversation's row is locked.
 */
export async function cancelHandoffReplies(tx: Tx, conversationId: string): Promise<void> {
  await tx
    .update(messages)
    .set({ status: 'cancelled', heldAt: null })
    .where(
      and(
        eq(messages.conversationId, conversationId),
        eq(messages.author, 'ai'),
        eq(messages.status, 'queued'),
        eq(messages.handoffFinal, true),
      ),
    );
}

/**
 * The leads of the conversation that nobody holds yet, and are not done, go to the manager who
 * holds the conversation now (the owner's answer 4: every manager sees a new lead, it is nobody's
 * until a manager takes the conversation). In the caller's transaction, after the conversation's
 * row is locked; `leads_conversation_id_offer_id_key` finds them.
 */
export async function assignLeads(
  tx: Tx,
  conversationId: string,
  managerId: string,
): Promise<void> {
  await tx
    .update(leads)
    .set({ assignedManagerId: managerId })
    .where(
      and(
        eq(leads.conversationId, conversationId),
        isNull(leads.assignedManagerId),
        notInArray(leads.status, ['paid', 'cancelled']),
      ),
    );
}

/** The values of a conversation a manager's action sets. */
type ModeValues = Partial<
  Pick<
    typeof conversations.$inferInsert,
    | 'mode'
    | 'status'
    | 'assignedManagerId'
    | 'unreadCount'
    | 'attention'
    | 'attentionAt'
    | 'aiFailures'
  >
>;

/** A manager acted on the conversation: it no longer waits for one (`attention`). */
const ACTED = { attention: null, attentionAt: null } as const;

/**
 * A conversation of the AI of a customer the AI does not answer (`customers.ai_off`, stage 10,
 * part 20) goes to the managers as a manager takes one (ConversationModes.takeOver): `human`, its
 * time of the mode, the AI's replies not sent yet cancelled; a turn due finds it not the AI's and
 * does not start (AiTurns: `not_ai`). `managerId` — the manager who set the mark: the conversation
 * and its leads nobody holds are theirs, and its mark for a manager goes; null (the list of the
 * regular customers, a merge, a turn) — nobody's, its mark stays. In the caller's transaction; the
 * update locks the row. True when it was the AI's.
 */
export async function handToManagers(
  tx: Tx,
  conversationId: string,
  managerId: string | null,
): Promise<boolean> {
  const handed = await tx
    .update(conversations)
    .set({
      mode: 'human',
      modeChangedAt: sql`now()`,
      ...(managerId === null ? {} : { assignedManagerId: managerId, ...ACTED }),
    })
    .where(and(eq(conversations.id, conversationId), eq(conversations.mode, 'ai')))
    .returning({ id: conversations.id });
  if (handed.length === 0) return false;
  if (managerId !== null) await assignLeads(tx, conversationId, managerId);
  await cancelQueuedAiReplies(tx, conversationId);
  return true;
}

/** Whether the AI does not answer the customer of the conversation (`customers.ai_off`). */
async function aiOffOf(tx: Tx, conversationId: string): Promise<boolean> {
  const [row] = await tx
    .select({ aiOff: customers.aiOff })
    .from(conversations)
    .innerJoin(customers, eq(customers.id, conversations.customerId))
    .where(eq(conversations.id, conversationId));
  // Or the AI does not answer on the number of the conversation (stage 10, part 54).
  return row?.aiOff === true || (await numberAiOff(tx, conversationId));
}

/**
 * Who answers a conversation, and the manager's marks on it (spec, section 9: «взять», «вернуть
 * AI», закрыть): each change is one short transaction that locks the conversation's row with its
 * update, so two managers acting at once are applied one after the other, and repeating an action
 * changes nothing. A change of the mode records its time (`mode_changed_at`): a message from the
 * phone older than it does not take the conversation back (ConversationsStore), and writes a note
 * of the system in the conversation, with the manager's name (stage 4, part 3). Taking the
 * conversation, giving it back to the AI and closing it are a manager's answer to its mark for a
 * manager (`attention`): the mark goes.
 */
@Injectable()
export class ConversationModes {
  constructor(
    @Inject(DATABASE_POOL) private readonly pool: pg.Pool,
    /** The AI's turn on a return (stage 10, part 14); none — the mode only. */
    @Optional()
    @Inject(AiTurnSchedule)
    private readonly turns?: Pick<AiTurnSchedule, 'returnConditions' | 'afterReturn'>,
  ) {}

  /**
   * A manager takes the conversation: it goes to `human`, assigned to them, with its leads nobody
   * holds, and the AI's replies not sent yet are cancelled. Taking a conversation another manager
   * holds reassigns it.
   */
  async takeOver(
    conversationId: string,
    managerId: string,
  ): Promise<{ outcome: ModeOutcome; cancelled: number }> {
    return withoutCustomerData('change a conversation', () =>
      withTransaction(this.pool, async (tx) => {
        const { outcome, before } = await this.#change(tx, conversationId, {
          mode: 'human',
          assignedManagerId: managerId,
          ...ACTED,
        });
        if (outcome === 'missing') return { outcome, cancelled: 0 };
        if (before === 'ai') await addModeNote(tx, conversationId, { reason: 'taken', managerId });
        await assignLeads(tx, conversationId, managerId);
        return { outcome, cancelled: await cancelQueuedAiReplies(tx, conversationId) };
      }),
    );
  }

  /**
   * The AI answers the conversation again, its failures in a row forgotten; nobody is assigned.
   * `managerId` — who gave it back. Stage 10, part 14: the customer's message that came meanwhile
   * is answered — the turn is due as for a new one (AiTurnSchedule.afterReturn). Stage 10, part 20:
   * refused (`ai_off`) while the AI does not answer the customer — a manager clears the mark first.
   */
  async returnToAi(conversationId: string, managerId: string | null = null): Promise<ModeOutcome> {
    // The settings before the transaction: not a second connection of the pool while it is held.
    const conditions = (await this.turns?.returnConditions()) ?? null;
    return withoutCustomerData('change a conversation', () =>
      withTransaction(this.pool, async (tx): Promise<ModeOutcome> => {
        if (await aiOffOf(tx, conversationId)) return 'ai_off';
        const { outcome, before } = await this.#change(tx, conversationId, {
          mode: 'ai',
          assignedManagerId: null,
          // The AI starts its failures in a row over: a manager gave it the conversation back.
          aiFailures: 0,
          ...ACTED,
        });
        if (before === 'human') {
          await addModeNote(tx, conversationId, { reason: 'returned', managerId });
        }
        if (outcome === 'changed' && conditions !== null) {
          await this.turns?.afterReturn(tx, conversationId, conditions);
        }
        return outcome;
      }),
    );
  }

  /**
   * The conversation is done: closed and read. The AI's replies not sent yet are cancelled, its last
   * before a manager too: the AI does not answer a closed conversation (stage 4, part 4). The
   * customer's next message opens it again.
   */
  async close(conversationId: string): Promise<ModeOutcome> {
    return withoutCustomerData('change a conversation', () =>
      withTransaction(this.pool, async (tx) => {
        const { outcome } = await this.#change(tx, conversationId, {
          status: 'closed',
          unreadCount: 0,
          ...ACTED,
        });
        if (outcome !== 'missing') await cancelQueuedAiReplies(tx, conversationId);
        return outcome;
      }),
    );
  }

  /** A manager read the conversation. */
  async markRead(conversationId: string): Promise<ModeOutcome> {
    return withoutCustomerData('change a conversation', () =>
      withTransaction(this.pool, async (tx) => {
        const { outcome } = await this.#change(tx, conversationId, { unreadCount: 0 });
        return outcome;
      }),
    );
  }

  /**
   * Sets `values` on the conversation if any of them differs; `unchanged` when all are as given.
   * The update itself locks the row until the commit. A mode that changes records the time.
   * `before` — the mode the row had when it changed; null when nothing changed.
   */
  async #change(
    tx: Tx,
    conversationId: string,
    values: ModeValues,
  ): Promise<{ outcome: ModeOutcome; before: ConversationMode | null }> {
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
      .returning({ before: modeBefore });
    if (updated[0] !== undefined) return { outcome: 'changed', before: updated[0].before };
    const [exists] = await tx
      .select({ id: conversations.id })
      .from(conversations)
      .where(eq(conversations.id, conversationId))
      .for('update');
    return { outcome: exists === undefined ? 'missing' : 'unchanged', before: null };
  }
}
