import { Inject, Injectable, Optional } from '@nestjs/common';
import { and, eq, isNotNull, isNull, type SQL, sql } from 'drizzle-orm';
import type pg from 'pg';
import { type Tx, withTransaction } from '../db/client.js';
import { DATABASE_POOL } from '../db/database.module.js';
import { claimCustomerOfConversation } from '../customers/customer-holder.js';
import { announce } from '../db/change-notifications.js';
import {
  type ConversationMode,
  conversations,
  customers,
  managers,
  messages,
} from '../db/schema.js';
import { openNotesOf } from './ai-questions.js';
import { AiTurnSchedule } from './ai-turn-schedule.js';
import { type ChannelAiOff, channelAiOff } from './channel-ai.js';
import { withoutCustomerData } from './data-error.js';
import { addModeNote, addNote, questionsDismissedText } from './system-notes.js';

/**
 * What an action did: `missing` — no such conversation; `ai_off` — refused: the AI does not answer
 * the customer (`customers.ai_off`, stage 10, part 20); `not_customer` — refused: the contact is
 * marked «Не клиент» (stage 10, part 106).
 */
export type ModeOutcome = 'changed' | 'unchanged' | 'missing' | 'ai_off' | 'not_customer';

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
 * Why the AI's replies not sent yet stop (stage 10, part 85): `ai_disabled` — «AI отвечает
 * клиентам» off; the channel of the conversation switched off (ChannelAiOff).
 */
export type AiStop = 'ai_disabled' | ChannelAiOff;

/**
 * The AI was switched off after it queued its replies (stage 10, part 85 — the owner, 2026-12-10:
 * the emergency stop must stop what waits in the queue too): message.send, claiming one of them,
 * stops them all, in its transaction, after the conversation's row is locked. The channel
 * switched off («AI отвечает на этом номере», «AI отвечает в Instagram») — the conversation goes
 * to the managers with its note, as at the customer's next message (ConversationsStore), and its
 * replies are cancelled with it. «AI отвечает клиентам» off — the conversation stays the AI's (one
 * switch for all: on again, the AI answers the next message), its replies not sent yet are
 * cancelled — never the AI's last reply before a manager (`handoff_final`), which goes as
 * queueReply lets it — and a note tells the managers; «Сегодня» shows the customer waiting («Ждёт
 * менеджера: AI выключен», AiIdleSource: the cancelled reply never moved `last_message_at`).
 */
export async function stopAiReplies(tx: Tx, conversationId: string, stop: AiStop): Promise<void> {
  if (stop !== 'ai_disabled') {
    if (await handToManagers(tx, conversationId, null)) {
      await addModeNote(tx, conversationId, { reason: stop });
    }
    return;
  }
  const cancelled = await tx
    .update(messages)
    .set({ status: 'cancelled', heldAt: null, deferredUntil: null })
    .where(
      and(
        eq(messages.conversationId, conversationId),
        eq(messages.author, 'ai'),
        eq(messages.status, 'queued'),
        eq(messages.handoffFinal, false),
      ),
    )
    .returning({ id: messages.id });
  if (cancelled.length > 0) {
    await addModeNote(tx, conversationId, { reason: 'ai_disabled_reply' });
  }
}

/** The values of a conversation a manager's action sets. */
type ModeValues = Partial<
  Pick<
    typeof conversations.$inferInsert,
    'mode' | 'status' | 'unreadCount' | 'attention' | 'attentionAt' | 'aiFailures'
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
 * regular customers, a merge, a turn) — nobody's, its mark stays. Stage 10, part 57: the customer
 * is the manager's if nobody held them. In the caller's transaction; the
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
      ...(managerId === null ? {} : ACTED),
    })
    .where(and(eq(conversations.id, conversationId), eq(conversations.mode, 'ai')))
    .returning({ id: conversations.id });
  if (handed.length === 0) return false;
  if (managerId !== null) await claimCustomerOfConversation(tx, conversationId, managerId);
  await cancelQueuedAiReplies(tx, conversationId);
  return true;
}

/**
 * Why the conversation is not given back to the AI: the contact is marked «Не клиент» (stage 10,
 * part 106), the AI does not answer the customer (`customers.ai_off`); null — it may be.
 */
async function aiRefusalOf(
  tx: Tx,
  conversationId: string,
): Promise<'not_customer' | 'ai_off' | null> {
  const [row] = await tx
    .select({ aiOff: customers.aiOff, notCustomer: customers.notCustomer })
    .from(conversations)
    .innerJoin(customers, eq(customers.id, conversations.customerId))
    .where(eq(conversations.id, conversationId));
  if (row !== undefined && row.notCustomer !== null) return 'not_customer';
  // Or the AI does not answer on the number of the conversation (stage 10, part 54), or in
  // Instagram (part 85).
  return row?.aiOff === true || (await channelAiOff(tx, conversationId)) !== null ? 'ai_off' : null;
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
   * A manager takes the conversation: it goes to `human` and the AI's replies not sent yet are
   * cancelled. Stage 10, part 57: the customer becomes theirs if nobody held them (the conversation
   * first, then the customer: the order of a reply); a customer another
   * manager holds stays theirs — only «Взять себе» changes the holder.
   */
  async takeOver(
    conversationId: string,
    managerId: string,
  ): Promise<{ outcome: ModeOutcome; cancelled: number }> {
    return withoutCustomerData('change a conversation', () =>
      withTransaction(this.pool, async (tx) => {
        // The conversation first, then the customer: the order of a reply to the customer
        // (`queueReply`), so the two never wait for each other.
        // A note of the AI for the manager waits: the customer waits still (stage 10, part 103).
        const counted = await tx.execute<{ open: number }>(
          sql`select ${openNotesOf(conversationId)} as open`,
        );
        const questions = Number(counted.rows[0]?.open ?? 0) > 0;
        const changed = await this.#change(tx, conversationId, { mode: 'human', ...ACTED });
        const claimed =
          changed.outcome === 'missing'
            ? false
            : await claimCustomerOfConversation(tx, conversationId, managerId);
        const { before } = changed;
        if (changed.outcome === 'missing') return { outcome: changed.outcome, cancelled: 0 };
        const outcome = claimed ? 'changed' : changed.outcome;
        if (before === 'ai') {
          await addModeNote(tx, conversationId, {
            reason: 'taken',
            managerId,
            ...(questions ? { questions: true } : {}),
          });
        }
        return { outcome, cancelled: await cancelQueuedAiReplies(tx, conversationId) };
      }),
    );
  }

  /**
   * The AI answers the conversation again, its failures in a row forgotten. Stage 10, part 57: the
   * customer keeps their holder — who answers and who holds the customer are apart (task 10, item 6).
   * `managerId` — who gave it back. Stage 10, part 14: the customer's message that came meanwhile
   * is answered — the turn is due as for a new one (AiTurnSchedule.afterReturn). Stage 10, part 20:
   * refused (`ai_off`) while the AI does not answer the customer — a manager clears the mark first.
   */
  async returnToAi(conversationId: string, managerId: string | null = null): Promise<ModeOutcome> {
    // The settings before the transaction: not a second connection of the pool while it is held.
    const conditions = (await this.turns?.returnConditions()) ?? null;
    return withoutCustomerData('change a conversation', () =>
      withTransaction(this.pool, async (tx): Promise<ModeOutcome> => {
        const refused = await aiRefusalOf(tx, conversationId);
        if (refused !== null) return refused;
        const { outcome, before } = await this.#change(tx, conversationId, {
          mode: 'ai',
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
  async close(conversationId: string, managerId: string | null = null): Promise<ModeOutcome> {
    return withoutCustomerData('change a conversation', () =>
      withTransaction(this.pool, async (tx) => {
        const { outcome } = await this.#change(tx, conversationId, {
          status: 'closed',
          unreadCount: 0,
          ...ACTED,
        });
        if (outcome === 'missing') return outcome;
        await cancelQueuedAiReplies(tx, conversationId);
        // «Ответ не нужен» answers the AI's notes too (stage 10, part 103): the customer's next
        // message opens the conversation without them.
        const counted = await tx.execute<{ open: number }>(
          sql`select ${openNotesOf(conversationId)} as open`,
        );
        if (Number(counted.rows[0]?.open ?? 0) > 0) {
          const [manager] =
            managerId === null
              ? []
              : await tx
                  .select({ name: managers.name })
                  .from(managers)
                  .where(eq(managers.id, managerId));
          await addNote(tx, conversationId, questionsDismissedText(manager?.name ?? null));
        }
        return outcome;
      }),
    );
  }

  /**
   * «Снять вопрос» (stage 10, part 103): a manager says the AI's notes waiting in the conversation
   * need no answer — a note of the system with their name closes them (openNote); nothing goes to
   * the customer and the mode stays. `unchanged` when none waits. The row of the conversation is
   * locked first (the order of a reply), and the panels learn of it (`conversation.updated`).
   */
  async dismissQuestions(conversationId: string, managerId: string): Promise<ModeOutcome> {
    return withoutCustomerData('change a conversation', () =>
      withTransaction(this.pool, async (tx): Promise<ModeOutcome> => {
        const [row] = await tx
          .select({ id: conversations.id })
          .from(conversations)
          .where(eq(conversations.id, conversationId))
          .for('update');
        if (row === undefined) return 'missing';
        const counted = await tx.execute<{ open: number }>(
          sql`select ${openNotesOf(conversationId)} as open`,
        );
        if (Number(counted.rows[0]?.open ?? 0) === 0) return 'unchanged';
        const [manager] = await tx
          .select({ name: managers.name })
          .from(managers)
          .where(eq(managers.id, managerId));
        await addNote(tx, conversationId, questionsDismissedText(manager?.name ?? null));
        await announce(tx, { type: 'conversation.updated', conversationId });
        return 'changed';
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
