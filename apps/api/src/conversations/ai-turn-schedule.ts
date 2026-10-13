import { Inject, Injectable } from '@nestjs/common';
import { and, eq, isNull, notInArray, sql } from 'drizzle-orm';
import type pg from 'pg';
import { type Tx, withTransaction } from '../db/client.js';
import { DATABASE_POOL } from '../db/database.module.js';
import { conversations, messages } from '../db/schema.js';
import { QueueService } from '../queue/queue.module.js';
import { aiReplyQueue } from '../queue/queues.js';
import { SettingsService } from '../settings/settings.service.js';

/** How long the AI waits before its turn: the settings of «Темп ответа». */
export interface TurnPace {
  /** The silence after the customer's latest message. */
  silenceSeconds: number;
  /** The longest wait from the first message of the series. */
  seriesMaxSeconds: number;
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
    const [enabled, silenceSeconds, seriesMaxSeconds] = await Promise.all([
      this.settings.get('ai.enabled'),
      this.settings.get('pace.silenceSeconds'),
      this.settings.get('pace.seriesMaxSeconds'),
    ]);
    return enabled ? { silenceSeconds, seriesMaxSeconds } : null;
  }

  /**
   * Sets when the turn is due and queues its job, in the caller's transaction (after the
   * conversation's row is locked). The due time; null when the conversation is not the AI's or
   * waits for a manager — nothing is written then.
   */
  async schedule(tx: Tx, conversationId: string, pace: TurnPace): Promise<Date | null> {
    const [row] = await tx
      .update(conversations)
      .set({
        aiSeriesStartedAt: sql`coalesce(${conversations.aiSeriesStartedAt}, now())`,
        aiDueAt: sql`least(now() + ${pace.silenceSeconds}::int * interval '1 second', coalesce(${conversations.aiSeriesStartedAt}, now()) + ${pace.seriesMaxSeconds}::int * interval '1 second')`,
      })
      .where(
        and(
          eq(conversations.id, conversationId),
          eq(conversations.mode, 'ai'),
          isNull(conversations.attention),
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
