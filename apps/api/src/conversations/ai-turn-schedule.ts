import { Inject, Injectable } from '@nestjs/common';
import { and, desc, eq, inArray, isNull, ne, notInArray, or, sql } from 'drizzle-orm';
import type pg from 'pg';
import { type Tx, withTransaction } from '../db/client.js';
import { DATABASE_POOL } from '../db/database.module.js';
import {
  aiTurns,
  type Channel,
  type ConversationAttention,
  conversations,
  type MessageAuthor,
  messages,
} from '../db/schema.js';
import { QueueService } from '../queue/queue.module.js';
import { aiReplyQueue } from '../queue/queues.js';
import { SettingsService } from '../settings/settings.service.js';

/** How long the AI waits before its turn: the settings of «Темп ответа». */
export interface TurnPace {
  /** The silence after the customer's latest message. */
  silenceSeconds: number;
  /** The longest wait from the first message of the series. */
  seriesMaxSeconds: number;
  /**
   * The silence after a later message of the series (stage 10, part 49: `pace.seriesSilenceSeconds`);
   * none — that of the first.
   */
  seriesSilenceSeconds?: number;
}

/**
 * The silence after a fragment of the customer (stage 10, part 34c — the dialogue of 26.11: «C», a
 * slip of the keyboard, was answered «Вы имеете в виду №4 или №5?» a second before the next
 * message, 12 s after it): the turn waits this long for the rest, within the limit of the series.
 */
export const FRAGMENT_SILENCE_SECONDS = 20;
/** The letters of a fragment at most: «C», «пр». */
const FRAGMENT_MAX_LETTERS = 2;
/** The short words that are an answer, not a fragment (lower case). */
const SHORT_ANSWERS: ReadonlySet<string> = new Set([
  'да',
  'ок',
  'ok',
  'не',
  'no',
  'ну',
  'ия',
  'hi',
]);

/**
 * Whether a text of the customer is a fragment, not a message (stage 10, part 34c): one or two
 * letters with nothing else but punctuation — «C», «с.», «пр» — and not a short answer («да»,
 * «ок», «no»); a number («2»), an emoji («👍») or a sign («+») is an answer.
 */
export function isFragment(text: string | null | undefined): boolean {
  const said = (text ?? '').trim();
  const letters = said.match(/\p{L}/gu) ?? [];
  if (letters.length === 0 || letters.length > FRAGMENT_MAX_LETTERS) return false;
  if (/[^\p{L}\p{P}\s]/u.test(said)) return false;
  return !SHORT_ANSWERS.has(letters.join('').toLowerCase());
}

/** The silence after a message of `text`: after a fragment, FRAGMENT_SILENCE_SECONDS at least. */
export function silenceAfter(pace: TurnPace, text: string | null | undefined): number {
  return isFragment(text)
    ? Math.max(pace.silenceSeconds, FRAGMENT_SILENCE_SECONDS)
    : pace.silenceSeconds;
}

/**
 * The silence after a message of `text` that comes while the turn of its series waits (stage 10,
 * part 49): the silence of a series, but never less than silenceAfter.
 */
export function silenceInSeries(pace: TurnPace, text: string | null | undefined): number {
  return Math.max(silenceAfter(pace, text), pace.seriesSilenceSeconds ?? 0);
}

/** What a return of a conversation to the AI needs (stage 10, part 14), read before its transaction. */
export interface ReturnConditions {
  pace: TurnPace;
  /** `whatsapp.maxReplyAgeMinutes`. */
  maxReplyAgeMinutes: number;
  /** `instagram.maxReplyAgeMinutes`. */
  instagramMaxReplyAgeMinutes: number;
}

/**
 * The messages of a conversation that count as said in it: no note of the system, nothing deleted,
 * nothing that never went (cancelled or failed).
 */
export const SAID = and(
  ne(messages.author, 'system'),
  isNull(messages.deletedAt),
  notInArray(messages.status, ['cancelled', 'failed']),
);

/**
 * The marks for a manager the customer's next message does not wait out (stage 10, part 85 — the
 * owner, 2026-12-10: the bot went silent after a message that came late, and after the daily
 * limit, until a manager acted): a message that came late (stage 9, part 3), the daily limit
 * spent, no key of the model, Instagram's account down. The customer's new message sets the turn
 * as in a conversation without a mark; the turn lifts the mark once its cause is gone and keeps it
 * where not (AiTurns). Every other mark — a contact from before the connection, the AI failed —
 * waits for a manager. A message that came late sets no turn (ConversationsStore).
 */
export const MARKS_THE_CUSTOMER_LIFTS: readonly ConversationAttention[] = [
  'late_message',
  'ai_budget',
  'ai_no_key',
  'channel_down',
];

/**
 * Whether the AI answers at once when the conversation is given back to it (stage 10, part 14):
 * the AI is on, the last message said in it (SAID) is the customer's and not older than the AI
 * still answers in its channel — as the turn's own check (AiTurns: `late`).
 */
export function answersOnReturn(
  last: { author: MessageAuthor; occurredAt: Date } | undefined,
  channel: Channel,
  conditions: ReturnConditions | null,
  now: Date,
): boolean {
  if (conditions === null || last?.author !== 'customer') return false;
  const maxAge =
    channel === 'instagram'
      ? conditions.instagramMaxReplyAgeMinutes
      : conditions.maxReplyAgeMinutes;
  return now.getTime() <= last.occurredAt.getTime() + maxAge * 60_000;
}

/**
 * When the AI's turn of a conversation is due (spec, section 7, step 1; stage 4, part 4). The
 * customer's new message sets it, in the transaction that stores the message, which holds the
 * conversation's row: `ai_due_at` — the silence after this message (the database's clock: a message
 * the channel delivered late does not shorten it), but no later than the first message of the
 * series (`ai_series_started_at`) plus its limit — and puts the job `ai.reply` in the queue for that
 * moment, keyed by the conversation. A later message of the series moves the time on; the queue
 * keeps one job waiting per conversation (`stately`), which puts itself off when it comes early
 * (AiTurns). Only a conversation of the AI that does not wait for a manager; while the AI is off
 * nothing is set at all.
 *
 * An edit of a message the AI already answered (spec, section 8) sets it the same way, in a short
 * transaction of its own after the edit; an edit before the answer is read by the turn that comes.
 * So does a manager's return of the conversation to the AI with the customer's message unanswered
 * (stage 10, part 14: afterReturn).
 */
@Injectable()
export class AiTurnSchedule {
  constructor(
    @Inject(SettingsService) private readonly settings: Pick<SettingsService, 'get'>,
    private readonly queue: QueueService,
    @Inject(DATABASE_POOL) private readonly pool: pg.Pool,
  ) {}

  /** The pace as the settings give it now (their cache); null while the AI is off. */
  async pace(): Promise<TurnPace | null> {
    const [enabled, silenceSeconds, seriesMaxSeconds, seriesSilenceSeconds] = await Promise.all([
      this.settings.get('ai.enabled'),
      this.settings.get('pace.silenceSeconds'),
      this.settings.get('pace.seriesMaxSeconds'),
      this.settings.get('pace.seriesSilenceSeconds'),
    ]);
    return enabled ? { silenceSeconds, seriesMaxSeconds, seriesSilenceSeconds } : null;
  }

  /** What a return to the AI needs, as the settings give it now; null while the AI is off. */
  async returnConditions(): Promise<ReturnConditions | null> {
    const [pace, maxReplyAgeMinutes, instagramMaxReplyAgeMinutes] = await Promise.all([
      this.pace(),
      this.settings.get('whatsapp.maxReplyAgeMinutes'),
      this.settings.get('instagram.maxReplyAgeMinutes'),
    ]);
    return pace === null ? null : { pace, maxReplyAgeMinutes, instagramMaxReplyAgeMinutes };
  }

  /**
   * A manager gave the conversation back to the AI (stage 10, part 14: returnToAi), in the caller's
   * transaction after its row is locked: the turn is due as for the customer's new message
   * (schedule) when the AI answers at once (answersOnReturn) — unless a turn is due already or
   * runs. The job checks the rest as for any turn (AiTurns: the allow-list, the budget, the key).
   * The due time, or null.
   */
  async afterReturn(
    tx: Tx,
    conversationId: string,
    conditions: ReturnConditions,
    now = new Date(),
  ): Promise<Date | null> {
    const [conversation] = await tx
      .select({ channel: conversations.channel, dueAt: conversations.aiDueAt })
      .from(conversations)
      .where(eq(conversations.id, conversationId));
    if (conversation === undefined || conversation.dueAt !== null) return null;
    const [running] = await tx
      .select({ id: aiTurns.id })
      .from(aiTurns)
      .where(
        and(
          eq(aiTurns.conversationId, conversationId),
          eq(aiTurns.status, 'running'),
          sql`${aiTurns.leaseUntil} > now()`,
        ),
      )
      .limit(1);
    if (running !== undefined) return null;
    const [last] = await tx
      .select({ author: messages.author, occurredAt: messages.occurredAt })
      .from(messages)
      .where(and(eq(messages.conversationId, conversationId), SAID))
      .orderBy(desc(messages.occurredAt), desc(messages.id))
      .limit(1);
    if (!answersOnReturn(last, conversation.channel, conditions, now)) return null;
    return this.schedule(tx, conversationId, conditions.pace);
  }

  /**
   * Sets when the turn is due and queues its job, in the caller's transaction (after the
   * conversation's row is locked). The due time; null when the conversation is not the AI's or
   * waits for a manager (a mark not in MARKS_THE_CUSTOMER_LIFTS, stage 10, part 85) — nothing is
   * written then. `text` — of the customer's new message: after a
   * fragment the silence is longer (silenceAfter, stage 10, part 34c); a message that comes while
   * the turn waits — the series begun — waits the silence of a series (silenceInSeries, part 49).
   */
  async schedule(
    tx: Tx,
    conversationId: string,
    pace: TurnPace,
    text?: string | null,
  ): Promise<Date | null> {
    const silence = silenceAfter(pace, text);
    const later = silenceInSeries(pace, text);
    const [row] = await tx
      .update(conversations)
      .set({
        aiSeriesStartedAt: sql`coalesce(${conversations.aiSeriesStartedAt}, now())`,
        aiDueAt: sql`least(now() + (case when ${conversations.aiSeriesStartedAt} is null then ${silence}::int else ${later}::int end) * interval '1 second', coalesce(${conversations.aiSeriesStartedAt}, now()) + ${pace.seriesMaxSeconds}::int * interval '1 second')`,
      })
      .where(
        and(
          eq(conversations.id, conversationId),
          eq(conversations.mode, 'ai'),
          or(
            isNull(conversations.attention),
            inArray(conversations.attention, [...MARKS_THE_CUSTOMER_LIFTS]),
          ),
        ),
      )
      .returning({ dueAt: conversations.aiDueAt });
    if (row?.dueAt == null) return null;
    // One waiting job per conversation: a second one of the series is not added (null).
    await this.queue.enqueue(
      aiReplyQueue,
      { conversationId },
      { tx, singletonKey: conversationId, startAfter: row.dueAt },
    );
    return row.dueAt;
  }

  /**
   * The customer edited `messageId` of the conversation: a turn is due when the AI already answered
   * it (a reply of the AI, not cancelled or failed, at or after it). The due time, or null.
   */
  async afterEdit(conversationId: string, messageId: string): Promise<Date | null> {
    const pace = await this.pace();
    if (pace === null) return null;
    return withTransaction(this.pool, async (tx) => {
      const [answered] = await tx
        .select({ id: messages.id })
        .from(messages)
        .where(
          and(
            eq(messages.conversationId, conversationId),
            eq(messages.author, 'ai'),
            notInArray(messages.status, ['failed', 'cancelled']),
            sql`${messages.occurredAt} >= (select m.occurred_at from messages m where m.id = ${messageId}::uuid)`,
          ),
        )
        .limit(1);
      if (answered === undefined) return null;
      return this.schedule(tx, conversationId, pace);
    });
  }
}
