import { type BeforeApplicationShutdown, Inject, Injectable } from '@nestjs/common';
import { InjectPinoLogger } from 'nestjs-pino';
import {
  CHANNEL_GATEWAYS,
  type ChannelGateway,
  type PresenceState,
} from '../channels/channel-gateway.js';
import { instagramPlain } from '../channels/instagram/instagram-plain.js';
import { OutgoingMessages, type QueueOutcome } from '../channels/outgoing-messages.js';
import { describeError } from '../conversations/data-error.js';
import type { Channel } from '../db/schema.js';
import type { AiHandoff } from '../conversations/system-notes.js';
import { settingOf, valueOr } from '../settings/setting-value.js';
import { SettingsService } from '../settings/settings.service.js';
import { AiRunLog } from './ai-run-log.js';
import { AiTurn, AiTurnError, type AiTurnReply } from './ai-turn.js';
import { AiTurns, marksForManager, type TakenTurn } from './ai-turns.js';
import { MODEL_CLIENT, type ModelClient, NoKeyModelClient } from './model-client.js';
import { REPLY_PROMISE_MARK } from './prompt-additions.js';
import { PromptsStore } from './prompts-store.js';
import { replyPromiseAt } from './work-hours.js';

/**
 * How often a running turn renews its lease and shows "typing…" again: WhatsApp's indicator fades by
 * itself after about 25 s (stage 4 plan, section 9).
 */
export const TYPING_REFRESH_MS = 20_000;
/** The longest one call of the chat's presence may take: a courtesy, the turn does not wait for it. */
const PRESENCE_TIMEOUT_MS = 5_000;
/**
 * The longest a turn may run: within the ten minutes of the job (`expireInSeconds` of ai.reply,
 * AI_TURN_EXPIRE_SECONDS). Stage 10, part 40: a search waits for its suppliers 90 s
 * (`search.deadlineSeconds`), a company in two rooms is two searches one after another (3 minutes),
 * and the model's steps come on top; a longer turn fails.
 */
export const TURN_DEADLINE_MS = 8 * 60_000;
/** A failed turn is tried once more this much later (spec, section 10: «1 повтор»). */
export const AI_RETRY_DELAY_MS = 10_000;
/** A turn the worker's stop interrupted is due again this much later: the worker of the next release. */
export const INTERRUPTED_RETRY_MS = 5_000;
/** OpenAI's 429 without a time to wait (`retry-after`): this long; and within these bounds. */
const RATE_LIMIT_WAIT_MS = 10_000;
const RATE_LIMIT_WAIT_MIN_MS = 1_000;
const RATE_LIMIT_WAIT_MAX_MS = 60_000;
/** What the customer gets when the prompt `service.handoff` cannot be read (the database fails). */
export const HANDOFF_FALLBACK_TEXT =
  'Извините, сейчас я не могу ответить. Ваш вопрос передан менеджеру - он скоро напишет вам здесь.';

/**
 * The text of `service.handoff` the customer gets (stage 10, part 30; the owner, 2026-11-25: the
 * term of the manager's answer by the time now): every REPLY_PROMISE_MARK made `replyPromise`; a
 * text without the mark - as it is. Instagram's (stage 10, part 32b) goes as a reply of the model
 * does: without the marks of Markdown and a point of a list at the start of a line (instagramPlain).
 */
export function handoffText(template: string, replyPromise: string, channel?: Channel): string {
  const text = template.replaceAll(REPLY_PROMISE_MARK, replyPromise);
  return channel === 'instagram' ? instagramPlain(text) : text;
}

/** Where AiReplies writes its lines (ids, codes and numbers only). PinoLogger fits it. */
export interface AiRepliesLogger {
  info(fields: Record<string, unknown>, message: string): void;
  warn(fields: Record<string, unknown>, message: string): void;
}

/** What a job of ai.reply came to: a code, kept as the job's output (no text, no number). */
export interface AiReplyOutcome {
  outcome: string;
}

/**
 * The job `ai.reply` (spec, sections 7, 10 and 11; stage 4, part 4): one turn of the AI in one
 * conversation, from the silence to the reply in the queue.
 *
 * 1. The turn is taken (AiTurns.take: one per conversation, under a lease), or the job puts itself
 *    off — also for a voice message of the series still transcribed, 20 s at most (stage 5,
 *    part 4) — or does nothing, or the turn does not start (the conversation may wait for a
 *    manager).
 * 2. While the pass runs (AiTurn, part 2) the customer sees the chat read and "typing…" (the
 *    channel's presence, not awaited by the turn); every 20 s the lease is renewed and "typing…"
 *    shown again. A lease another job took stops the pass. So do the worker's stop, the job's own
 *    signal and the turn's four minutes.
 * 3. A reply is queued with the end of the turn and of its pass, in one transaction
 *    (OutgoingMessages): only to the customer's latest message, unless the turn started over
 *    `pace.maxRestarts` times already or hands the conversation over; message.send types only what
 *    is left of the typing time. The customer wrote meanwhile: the turn starts over with all the
 *    messages, taken by the job of the new message once the customer is silent.
 * 4. No reply: the worker stops or OpenAI asks to wait — the turn is due again with its job, not a
 *    failure; any other failure counts — the first in a row is tried again in 10 s, the second hands
 *    the conversation to a manager with the text of `service.handoff`. A pass that failed after it
 *    made a lead, or asked for a manager, hands over at once. A hand-over that cannot be written
 *    marks the conversation `ai_failed` for the managers (stage 4, part 6).
 *
 * Every step is idempotent: a repeated job finds nothing due, a turn another job took over ends
 * nowhere twice. The log names ids, codes and numbers, never a text or a number of the customer.
 */
@Injectable()
export class AiReplies implements BeforeApplicationShutdown {
  readonly #gateways: ReadonlyMap<string, ChannelGateway>;
  readonly #stopping = new AbortController();
  readonly #keyed: boolean;

  constructor(
    private readonly turns: AiTurns,
    @Inject(AiTurn) private readonly turn: Pick<AiTurn, 'run'>,
    private readonly outgoing: OutgoingMessages,
    private readonly runs: AiRunLog,
    @Inject(PromptsStore) private readonly prompts: Pick<PromptsStore, 'active'>,
    @Inject(SettingsService) private readonly settings: Pick<SettingsService, 'get'>,
    @Inject(MODEL_CLIENT) model: ModelClient,
    @Inject(CHANNEL_GATEWAYS) gateways: readonly ChannelGateway[],
    @InjectPinoLogger(AiReplies.name) private readonly logger: AiRepliesLogger,
  ) {
    this.#gateways = new Map(gateways.map((gateway) => [gateway.channel, gateway]));
    this.#keyed = !(model instanceof NoKeyModelClient);
  }

  /** The worker stops: every pass under way stops too, before the queue and the pool close. */
  beforeApplicationShutdown(): void {
    this.#stopping.abort();
  }

  async reply(conversationId: string, jobSignal?: AbortSignal): Promise<AiReplyOutcome> {
    const [
      enabled,
      dailyBudgetUsd,
      maxReplyAgeMinutes,
      instagramMaxReplyAgeMinutes,
      maxRestarts,
      voiceEnabled,
      waitSeconds,
      photoEnabled,
    ] = await Promise.all([
      this.settings.get('ai.enabled'),
      this.settings.get('ai.dailyBudgetUsd'),
      this.settings.get('whatsapp.maxReplyAgeMinutes'),
      this.settings.get('instagram.maxReplyAgeMinutes'),
      this.settings.get('pace.maxRestarts'),
      this.settings.get('media.voiceEnabled'),
      this.settings.get('media.waitSeconds'),
      this.settings.get('media.photoEnabled'),
    ]);
    // Instagram's account (stage 10, part 29): one read of its row; the turn asks it for Instagram.
    const instagramUnavailable = (await this.#gateways.get('instagram')?.unavailable?.()) === true;
    const taken = await this.turns.take(conversationId, {
      enabled,
      instagramUnavailable,
      keyed: this.#keyed,
      dailyBudgetUsd,
      maxReplyAgeMinutes,
      instagramMaxReplyAgeMinutes,
      // A transcript is waited for only while voice messages are transcribed (stage 5, part 4), a
      // description only while photos are described (part 5).
      mediaWaitSeconds: voiceEnabled === true || photoEnabled === true ? waitSeconds : 0,
      mediaWaitTypes: [
        ...(voiceEnabled === true ? (['audio'] as const) : []),
        ...(photoEnabled === true ? (['image'] as const) : []),
      ],
    });
    switch (taken.kind) {
      case 'none':
        return { outcome: 'none' };
      case 'later':
        this.logger.info(
          { conversationId, reason: taken.reason, until: taken.at.toISOString() },
          'AI turn put off',
        );
        return { outcome: `later:${taken.reason}` };
      case 'skipped':
        this.logger[marksForManager(taken.reason) ? 'warn' : 'info'](
          { conversationId, reason: taken.reason },
          'AI turn not started',
        );
        return { outcome: `skipped:${taken.reason}` };
      case 'taken':
        return this.#run(taken.turn, maxRestarts, jobSignal);
    }
  }

  async #run(
    turn: TakenTurn,
    maxRestarts: number,
    jobSignal?: AbortSignal,
  ): Promise<AiReplyOutcome> {
    const started = performance.now();
    const gateway = this.#gateways.get(turn.channel);
    const lost = new AbortController();
    const deadline = AbortSignal.timeout(TURN_DEADLINE_MS);
    const signal = AbortSignal.any([
      this.#stopping.signal,
      lost.signal,
      deadline,
      ...(jobSignal === undefined ? [] : [jobSignal]),
    ]);
    this.logger.info(
      {
        conversationId: turn.conversationId,
        turnId: turn.id,
        restarts: turn.restarts,
        resumed: turn.resumed,
      },
      'AI turn taken',
    );
    // The customer sees that someone answers while the model works; the pass does not wait for it.
    let showing = this.#show(gateway, turn, ['read', 'typing']);
    const refresh = setInterval(() => {
      showing = showing.then(() => this.#refresh(gateway, turn, lost));
    }, TYPING_REFRESH_MS);
    const passed = await this.turn.run(turn.conversationId, { turnId: turn.id, signal }).then(
      (reply) => ({ reply }),
      (error: unknown) => ({ error }),
    );
    clearInterval(refresh);
    await showing;
    if ('error' in passed) {
      return this.#noReply(turn, gateway, passed.error, {
        lost: lost.signal,
        deadline,
        jobSignal,
      });
    }
    if (lost.signal.aborted) {
      await this.runs.fail(
        passed.reply.runId,
        'interrupted',
        'turn_lost',
        performance.now() - started,
      );
      this.logger.warn({ conversationId: turn.conversationId, turnId: turn.id }, 'AI turn lost');
      return { outcome: 'lost' };
    }
    return this.#queue(turn, gateway, passed.reply, maxRestarts, started);
  }

  /** Queues the pass's reply with the end of the turn, or starts the turn over. */
  async #queue(
    turn: TakenTurn,
    gateway: ChannelGateway | undefined,
    reply: AiTurnReply,
    maxRestarts: number,
    started: number,
  ): Promise<AiReplyOutcome> {
    const answers =
      reply.handoff === null && turn.restarts < maxRestarts ? reply.triggerMessageId : null;
    // Set inside the transaction: the error of a rolled-back transaction says no more than its name.
    const state = { lost: false };
    let outcome: QueueOutcome;
    try {
      outcome = await this.outgoing.queueReply(
        {
          conversationId: turn.conversationId,
          author: 'ai',
          // Instagram shows Markdown as it is: its reply goes without the marks, and the history
          // keeps what the customer got (stage 9, part 1).
          text: turn.channel === 'instagram' ? instagramPlain(reply.text) : reply.text,
          ...(reply.handoff === null ? {} : { handoff: reply.handoff }),
          ...(reply.photos ? { photos: reply.photos } : {}),
          ...(reply.list ? { list: reply.list } : {}),
          // Stage 10, part 99: the PDF of a program after the reply.
          ...(reply.files ? { files: reply.files } : {}),
        },
        {
          ...(answers === null ? {} : { answers }),
          typingSince: turn.startedAt,
          inTransaction: async (tx, messageId) => {
            const mine =
              (await this.turns.finishIn(tx, turn, reply.language, answers)) &&
              (await this.runs.finish(tx, reply.runId, 'replied', messageId));
            if (!mine) {
              state.lost = true;
              throw new Error('the turn is no longer this job’s');
            }
          },
        },
      );
    } catch (error) {
      if (!state.lost) throw error;
      this.logger.warn({ conversationId: turn.conversationId, turnId: turn.id }, 'AI turn lost');
      return { outcome: 'lost' };
    }
    const fields = { conversationId: turn.conversationId, turnId: turn.id, runId: reply.runId };
    switch (outcome.outcome) {
      case 'queued':
        this.logger.info(
          {
            ...fields,
            messageId: outcome.messageId,
            steps: reply.steps,
            handoff: reply.handoff?.reason ?? null,
            photos: reply.photos?.urls.length ?? 0,
            list: reply.list?.count ?? 0,
            files: (reply.files?.length ?? 0) + (reply.list?.files?.length ?? 0),
            ms: Math.round(performance.now() - started),
          },
          'AI reply queued',
        );
        return { outcome: 'queued' };
      case 'superseded': {
        const restarted = await this.turns.restart(turn, reply.runId);
        this.logger.info({ ...fields, restarts: turn.restarts + 1 }, 'AI turn starts over');
        return { outcome: restarted ? 'superseded' : 'lost' };
      }
      default:
        await this.turns.end(turn, 'done');
        await this.runs.fail(
          reply.runId,
          'interrupted',
          `reply_${outcome.outcome}`,
          performance.now() - started,
        );
        await this.#show(gateway, turn, ['paused']);
        this.logger.info({ ...fields, outcome: outcome.outcome }, 'AI reply not queued');
        return { outcome: `not-queued:${outcome.outcome}` };
    }
  }

  /** The pass gave no reply: the turn is due again, tried once more, or handed to a manager. */
  async #noReply(
    turn: TakenTurn,
    gateway: ChannelGateway | undefined,
    error: unknown,
    signals: { lost: AbortSignal; deadline: AbortSignal; jobSignal: AbortSignal | undefined },
  ): Promise<AiReplyOutcome> {
    const fields = { conversationId: turn.conversationId, turnId: turn.id };
    if (signals.lost.aborted) {
      this.logger.warn(fields, 'AI turn lost');
      return { outcome: 'lost' };
    }
    if (
      !signals.deadline.aborted &&
      (this.#stopping.signal.aborted || signals.jobSignal?.aborted === true)
    ) {
      // The worker stops, or pg-boss took the job back: not the turn's fault.
      const ended = await this.turns.end(
        turn,
        'interrupted',
        new Date(Date.now() + INTERRUPTED_RETRY_MS),
      );
      this.logger.info(fields, 'AI turn interrupted');
      return { outcome: ended ? 'interrupted' : 'lost' };
    }
    if (error instanceof AiTurnError && error.code === 'budget' && error.handoff === null) {
      // The daily limit ran out between two requests: no reply, a manager is called (as at the take).
      const ended = await this.turns.end(turn, 'done');
      await this.turns.markForManager(turn.conversationId, 'ai_budget');
      await this.#show(gateway, turn, ['paused']);
      this.logger.warn(fields, 'AI turn stopped: the daily limit is spent');
      return { outcome: ended ? 'skipped:budget' : 'lost' };
    }
    if (error instanceof AiTurnError && error.code === 'model_rate_limited') {
      const wait = Math.min(
        RATE_LIMIT_WAIT_MAX_MS,
        Math.max(RATE_LIMIT_WAIT_MIN_MS, error.retryAfterMs ?? RATE_LIMIT_WAIT_MS),
      );
      const ended = await this.turns.end(turn, 'interrupted', new Date(Date.now() + wait));
      if (wait > TYPING_REFRESH_MS) await this.#show(gateway, turn, ['paused']);
      this.logger.warn({ ...fields, waitMs: wait }, 'AI turn waits for the model');
      return { outcome: ended ? 'rate-limited' : 'lost' };
    }
    const code = signals.deadline.aborted
      ? 'turn_timeout'
      : error instanceof AiTurnError
        ? error.code
        : 'internal';
    const handoff = error instanceof AiTurnError ? error.handoff : null;
    // The failures in a row before a manager (stage 10, part 11).
    const limit = await settingOf(this.settings, 'ai.failuresBeforeHandoff');
    const failures = await this.turns.fail(
      turn,
      handoff === null ? new Date(Date.now() + AI_RETRY_DELAY_MS) : null,
      limit,
    );
    if (failures === null) {
      this.logger.warn(fields, 'AI turn lost');
      return { outcome: 'lost' };
    }
    this.logger.warn(
      {
        ...fields,
        code,
        failures,
        handoff: handoff?.reason ?? null,
        ...(error instanceof AiTurnError ? {} : { reason: describeError(error) }),
      },
      'AI turn failed',
    );
    if (handoff === null && failures < limit) {
      await this.#show(gateway, turn, ['paused']);
      return { outcome: 'retry' };
    }
    return this.#handOver(turn, gateway, handoff ?? { reason: 'ai_failed' });
  }

  /**
   * The AI's last reply after its failures (spec, section 11 «Сбой OpenAI API»): the text of
   * `service.handoff`, the conversation to a manager with its note, the failures over — one
   * transaction (OutgoingMessages). When that transaction fails, the conversation is marked
   * `ai_failed` and the error goes on to the job.
   */
  async #handOver(
    turn: TakenTurn,
    gateway: ChannelGateway | undefined,
    handoff: AiHandoff,
  ): Promise<AiReplyOutcome> {
    const [prompts, replyPromise] = await Promise.all([
      this.prompts.active().catch(() => undefined),
      this.#replyPromise(),
    ]);
    const text = handoffText(
      prompts?.get('service.handoff')?.content ?? HANDOFF_FALLBACK_TEXT,
      replyPromise,
      turn.channel,
    );
    const fields = {
      conversationId: turn.conversationId,
      turnId: turn.id,
      reason: handoff.reason,
    };
    let outcome: QueueOutcome;
    try {
      outcome = await this.outgoing.queueReply(
        { conversationId: turn.conversationId, author: 'ai', text, handoff },
        {
          typingSince: turn.startedAt,
          inTransaction: (tx) => this.turns.handedOverIn(tx, turn.conversationId),
        },
      );
    } catch (error) {
      // The failures are counted and the turn is over (AiTurns.fail): a repeat of the job finds
      // nothing due, and the conversation would stay with the AI, unseen. The mark keeps it in
      // front of the managers (stage 4, part 6); the job fails with the error as before.
      await this.turns
        .markForManager(turn.conversationId, 'ai_failed')
        .catch((marking: unknown) => {
          this.logger.warn(
            { ...fields, reason: describeError(marking) },
            'AI turn not marked for a manager',
          );
        });
      await this.#show(gateway, turn, ['paused']);
      this.logger.warn({ ...fields, reason: describeError(error) }, 'AI turn not handed over');
      throw error;
    }
    if (outcome.outcome !== 'queued') {
      await this.#show(gateway, turn, ['paused']);
      this.logger.warn({ ...fields, outcome: outcome.outcome }, 'AI turn not handed over');
      return { outcome: `not-handed-over:${outcome.outcome}` };
    }
    this.logger.warn({ ...fields, messageId: outcome.messageId }, 'AI turn handed over');
    return { outcome: 'handed-over' };
  }

  /**
   * The term of the manager's answer now (stage 10, part 30): `business.replyPromise` by
   * `business.workHours`, as a lead tells it; the settings not read - by their defaults.
   */
  async #replyPromise(): Promise<string> {
    const read = <K extends 'business.workHours' | 'business.replyPromise'>(key: K) =>
      settingOf(this.settings, key).catch(() => valueOr(key, undefined));
    const [hours, promise] = await Promise.all([
      read('business.workHours'),
      read('business.replyPromise'),
    ]);
    return replyPromiseAt(hours, promise, new Date());
  }

  /** Renews the lease (a turn lost stops its pass), then shows "typing…" again. */
  async #refresh(
    gateway: ChannelGateway | undefined,
    turn: TakenTurn,
    lost: AbortController,
  ): Promise<void> {
    if (lost.signal.aborted) return;
    try {
      if (!(await this.turns.renew(turn.id))) {
        lost.abort();
        // A manager took the conversation or closed it: the customer is not shown "typing…" any more.
        await this.#show(gateway, turn, ['paused']);
        return;
      }
    } catch (error) {
      // The lease may still hold: the next refresh tries again.
      this.logger.warn(
        { conversationId: turn.conversationId, turnId: turn.id, reason: describeError(error) },
        'AI turn lease not renewed',
      );
    }
    await this.#show(gateway, turn, ['typing']);
  }

  /** Shows the customer the states in turn; a failure is logged and ends the row. */
  async #show(
    gateway: ChannelGateway | undefined,
    turn: TakenTurn,
    states: readonly PresenceState[],
  ): Promise<void> {
    if (gateway?.presence === undefined) return;
    for (const state of states) {
      try {
        await gateway.presence(
          // The session of the conversation's number (stage 10, part 54), not the first one's.
          { conversationId: turn.conversationId, numbers: turn.numbers, account: turn.account },
          state,
          AbortSignal.timeout(PRESENCE_TIMEOUT_MS),
        );
      } catch (error) {
        this.logger.warn(
          { conversationId: turn.conversationId, state, reason: describeError(error) },
          'AI presence not shown',
        );
        return;
      }
    }
  }
}
