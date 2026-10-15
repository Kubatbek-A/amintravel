import { type BeforeApplicationShutdown, Inject, Injectable } from '@nestjs/common';
import { and, eq, sql } from 'drizzle-orm';
import { InjectPinoLogger } from 'nestjs-pino';
import type pg from 'pg';
import { bishkekDayStart, usageOf } from '../ai/ai-run-log.js';
import { lockDailyBudget, spentSince } from '../ai/daily-spend.js';
import {
  MODEL_CLIENT,
  type ModelClient,
  ModelError,
  type ModelResponse,
  NoKeyModelClient,
} from '../ai/model-client.js';
import { ContactAllowList } from '../conversations/contact-allow-list.js';
import { describeError, withoutCustomerData } from '../conversations/data-error.js';
import { type Db, type Tx, withTransaction } from '../db/client.js';
import { DATABASE_POOL, InjectDb } from '../db/database.module.js';
import {
  attachments,
  type Channel,
  conversations,
  customerIdentities,
  EXTRACT_ERROR_MAX,
  mediaRuns,
  messages,
} from '../db/schema.js';
import { FILE_STORAGE, type FileStorage, FileTooLargeError } from '../files/file-storage.js';
import { SettingsService } from '../settings/settings.service.js';
import {
  DESCRIBE_MODEL,
  describeCostUsd,
  describeRequest,
  describeReserveUsd,
  PHOTO_MAX_BYTES,
  photoFormat,
  readDescription,
} from './photo-description.js';
import { readStoredFile } from './stored-file.js';

/** Failures of the request a later attempt may mend: the queue retries them. */
const PASSING: ReadonlySet<string> = new Set([
  'unavailable',
  'timeout',
  'rate_limited',
  'cancelled',
]);
/** Failures after which OpenAI may have billed the request: its reserved cost stays. */
const MAYBE_BILLED: ReadonlySet<string> = new Set(['timeout', 'cancelled']);

/** Where the describer writes its lines (ids, codes and numbers only). PinoLogger fits it. */
export interface PhotoLogger {
  info(fields: Record<string, unknown>, message: string): void;
  warn(fields: Record<string, unknown>, message: string): void;
}

/** What a job of media.describe came to: a code, kept as the job's output. */
export interface DescribeOutcome {
  outcome: string;
}

/**
 * The described photos of the conversation's series — its customer's messages since the latest
 * reply to them (of the AI or a manager) — but `attachmentId`: those with a request reserved or
 * done. Read under the lock of the daily limit, so two photos of one album never both find the last
 * place free. By `media_runs_conversation_id_idx`.
 */
async function describedInSeries(
  tx: Tx,
  conversationId: string,
  attachmentId: string,
): Promise<number> {
  const result = await tx.execute<{ described: string }>(
    sql`SELECT count(*) AS described FROM ${mediaRuns} r JOIN ${attachments} a ON a.id = r.attachment_id JOIN ${messages} m ON m.id = a.message_id WHERE r.conversation_id = ${conversationId} AND r.kind = 'describe' AND r.status IN ('running', 'done') AND r.attachment_id <> ${attachmentId} AND m.occurred_at > coalesce((SELECT max(o.occurred_at) FROM ${messages} o WHERE o.conversation_id = ${conversationId} AND o.direction = 'out' AND o.author IN ('ai', 'manager') AND o.status NOT IN ('failed', 'cancelled')), '-infinity'::timestamptz)`,
  );
  return Number(result.rows[0]?.described ?? 0);
}

/**
 * The job `media.describe` (spec, section 10; stage 5, part 5): the description of one photo of the
 * customer, kept with its file (`attachments.extract_*`). Nothing goes to OpenAI until every check
 * passed, cheapest first: a photo of the customer, the switch (`media.photoEnabled`), the key, the
 * allow-list, the size, the format read from the file (a sticker or an animation is not described),
 * then — in one short transaction under the lock of the turns' takes — the photos of the series
 * (`media.photosPerSeries`) and the daily limit, its cost reserved in `media_runs` before the
 * request. The request runs outside any transaction, with no tools; its answer is kept in one, only
 * while the description is still `pending`. A description ended — done, failed or skipped — is never
 * asked again: a repeated job changes nothing and pays nothing.
 *
 * The log names ids, codes and numbers: never the description, the name of the file or a number.
 */
@Injectable()
export class PhotoDescriber implements BeforeApplicationShutdown {
  readonly #stopping = new AbortController();
  readonly #keyed: boolean;

  constructor(
    @InjectDb() private readonly db: Db,
    @Inject(DATABASE_POOL) private readonly pool: pg.Pool,
    @Inject(MODEL_CLIENT) private readonly model: ModelClient,
    @Inject(FILE_STORAGE) private readonly storage: FileStorage | null,
    private readonly allowList: ContactAllowList,
    @Inject(SettingsService) private readonly settings: Pick<SettingsService, 'get'>,
    @InjectPinoLogger(PhotoDescriber.name) private readonly logger: PhotoLogger,
  ) {
    this.#keyed = !(model instanceof NoKeyModelClient);
  }

  /** The worker stops: a request under way stops too, and its job is retried after the start. */
  beforeApplicationShutdown(): void {
    this.#stopping.abort();
  }

  /** `lastAttempt`: no retry follows a failure of this one. */
  async describe(
    attachmentId: string,
    lastAttempt: boolean,
    jobSignal?: AbortSignal,
  ): Promise<DescribeOutcome> {
    const [file] = await this.db
      .select({
        extractStatus: attachments.extractStatus,
        status: attachments.status,
        storageKey: attachments.storageKey,
        size: attachments.size,
        type: messages.type,
        direction: messages.direction,
        channel: messages.channel,
        conversationId: messages.conversationId,
        customerId: conversations.customerId,
      })
      .from(attachments)
      .innerJoin(messages, eq(messages.id, attachments.messageId))
      .innerJoin(conversations, eq(conversations.id, messages.conversationId))
      .where(eq(attachments.id, attachmentId));
    if (file === undefined) {
      this.logger.warn({ attachmentId }, 'photo skipped: no such attachment');
      return { outcome: 'missing' };
    }
    if (file.extractStatus !== 'pending') return { outcome: 'none' };
    if (
      file.type !== 'image' ||
      file.direction !== 'in' ||
      file.status !== 'stored' ||
      file.storageKey === null
    ) {
      return this.#end(attachmentId, 'skipped', 'not_photo');
    }
    const [enabled, perSeries, dailyBudgetUsd] = await Promise.all([
      this.settings.get('media.photoEnabled'),
      this.settings.get('media.photosPerSeries'),
      this.settings.get('ai.dailyBudgetUsd'),
    ]);
    if (!enabled) return this.#end(attachmentId, 'skipped', 'disabled');
    if (!this.#keyed) return this.#end(attachmentId, 'skipped', 'no_key');
    if (!(await this.#listed(file.channel, file.customerId))) {
      return this.#end(attachmentId, 'skipped', 'not_listed');
    }
    if (this.storage === null) return this.#end(attachmentId, 'failed', 'no_storage');
    if (file.size !== null && file.size > PHOTO_MAX_BYTES) {
      return this.#end(attachmentId, 'skipped', 'too_large');
    }
    let bytes: Uint8Array;
    try {
      bytes = await readStoredFile(this.storage, file.storageKey, PHOTO_MAX_BYTES);
    } catch (error) {
      if (error instanceof FileTooLargeError) {
        return this.#end(attachmentId, 'skipped', 'too_large');
      }
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
        return this.#end(attachmentId, 'failed', 'file_missing');
      }
      if (lastAttempt) return this.#end(attachmentId, 'failed', 'file_unreadable');
      throw error;
    }
    const checked = photoFormat(bytes);
    if ('refused' in checked) return this.#end(attachmentId, 'skipped', checked.refused);

    const reserved = await this.#reserve(
      { attachmentId, conversationId: file.conversationId },
      perSeries,
      dailyBudgetUsd,
    );
    if (reserved.refused !== undefined) {
      return this.#end(attachmentId, 'skipped', reserved.refused);
    }
    const runId = reserved.runId;

    const started = performance.now();
    const signal = AbortSignal.any([
      this.#stopping.signal,
      ...(jobSignal === undefined ? [] : [jobSignal]),
    ]);
    let response: ModelResponse;
    try {
      response = await this.model.respond(describeRequest(bytes, checked.format), signal);
    } catch (error) {
      return this.#failed(attachmentId, runId, error, lastAttempt, performance.now() - started);
    }
    const ms = Math.round(performance.now() - started);
    const usage = usageOf(response.usage);
    const costUsd = describeCostUsd(usage);
    const read = readDescription(response);
    const kept = await withoutCustomerData('keep a description', () =>
      withTransaction(this.pool, async (tx) => {
        await tx
          .update(mediaRuns)
          .set({
            status: 'text' in read ? 'done' : 'failed',
            error: 'text' in read ? null : `describe_${read.failed}`,
            inputTokens: usage.inputTokens,
            outputTokens: usage.outputTokens,
            costUsd,
            durationMs: ms,
            finishedAt: new Date(),
          })
          .where(and(eq(mediaRuns.id, runId), eq(mediaRuns.status, 'running')));
        const rows = await tx
          .update(attachments)
          .set(
            'text' in read
              ? {
                  extractStatus: 'done',
                  extractedText: read.text,
                  extractError: null,
                  extractedAt: sql`now()`,
                }
              : {
                  extractStatus: 'failed',
                  extractError: `describe_${read.failed}`,
                  extractedAt: sql`now()`,
                },
          )
          .where(and(eq(attachments.id, attachmentId), eq(attachments.extractStatus, 'pending')))
          .returning({ id: attachments.id });
        return rows.length > 0;
      }),
    );
    const fields = {
      attachmentId,
      runId,
      inputTokens: usage.inputTokens,
      outputTokens: usage.outputTokens,
      costUsd,
      ms,
      kept,
    };
    if (!('text' in read)) {
      this.logger.warn({ ...fields, reason: `describe_${read.failed}` }, 'photo not described');
      return { outcome: kept ? `failed:describe_${read.failed}` : 'dropped' };
    }
    this.logger.info({ ...fields, chars: read.text.length }, 'photo described');
    return { outcome: kept ? 'done' : 'dropped' };
  }

  /** Whether the customer's contact is on the allow-list (media.fetch's own rule). */
  async #listed(channel: Channel, customerId: string): Promise<boolean> {
    const identities = await this.db
      .select({ kind: customerIdentities.kind, externalId: customerIdentities.externalId })
      .from(customerIdentities)
      .where(
        and(eq(customerIdentities.customerId, customerId), eq(customerIdentities.channel, channel)),
      );
    return this.allowList.admits(channel, identities);
  }

  /**
   * The place of the photo in its series and the cost of the request, reserved against the daily
   * limit, in one short transaction under the lock of the takes of the turns: the run's id, or why
   * nothing is sent — `series_limit` (`perSeries` photos of the series are described already) or
   * `budget`. A run an earlier attempt left `running` (its worker killed) ends here, its reserved
   * cost kept.
   */
  async #reserve(
    run: { attachmentId: string; conversationId: string },
    perSeries: number,
    dailyBudgetUsd: number,
  ): Promise<{ runId: string; refused?: undefined } | { refused: 'series_limit' | 'budget' }> {
    return withoutCustomerData('reserve a description', () =>
      withTransaction(this.pool, async (tx) => {
        await lockDailyBudget(tx);
        if ((await describedInSeries(tx, run.conversationId, run.attachmentId)) >= perSeries) {
          return { refused: 'series_limit' as const };
        }
        if ((await spentSince(tx, bishkekDayStart(new Date()))) >= dailyBudgetUsd) {
          return { refused: 'budget' as const };
        }
        await tx
          .update(mediaRuns)
          .set({ status: 'failed', error: 'interrupted', finishedAt: new Date() })
          .where(
            and(eq(mediaRuns.attachmentId, run.attachmentId), eq(mediaRuns.status, 'running')),
          );
        const [row] = await tx
          .insert(mediaRuns)
          .values({
            ...run,
            kind: 'describe',
            model: DESCRIBE_MODEL,
            costUsd: describeReserveUsd(),
          })
          .returning({ id: mediaRuns.id });
        return { runId: row!.id };
      }),
    );
  }

  /**
   * The request failed: its run ends with the code (the reserved cost kept only when OpenAI may have
   * billed it); a passing failure is left to the queue's retry, any other — or the last — fails the
   * description.
   */
  async #failed(
    attachmentId: string,
    runId: string,
    error: unknown,
    lastAttempt: boolean,
    ms: number,
  ): Promise<DescribeOutcome> {
    const code = error instanceof ModelError ? error.code : 'internal';
    await this.db
      .update(mediaRuns)
      .set({
        status: 'failed',
        error: `describe_${code}`,
        durationMs: Math.round(ms),
        finishedAt: new Date(),
        ...(MAYBE_BILLED.has(code) ? {} : { costUsd: 0 }),
      })
      .where(and(eq(mediaRuns.id, runId), eq(mediaRuns.status, 'running')));
    this.logger.warn(
      {
        attachmentId,
        runId,
        code,
        status: error instanceof ModelError ? (error.status ?? null) : null,
        ...(error instanceof ModelError ? {} : { reason: describeError(error) }),
      },
      'photo request failed',
    );
    const retry = !lastAttempt && (error instanceof ModelError ? PASSING.has(code) : true);
    if (retry) {
      // Its message is the code and the status: pg-boss keeps it, «Ошибки» shows it.
      throw error instanceof ModelError
        ? error
        : new Error(`the description failed: ${describeError(error)}`);
    }
    return this.#end(attachmentId, 'failed', `describe_${code}`);
  }

  /** The description ends without a text, with its reason: once, while it is still pending. */
  async #end(
    attachmentId: string,
    status: 'failed' | 'skipped',
    reason: string,
  ): Promise<DescribeOutcome> {
    await this.db
      .update(attachments)
      .set({
        extractStatus: status,
        extractError: reason.slice(0, EXTRACT_ERROR_MAX),
        extractedAt: sql`now()`,
      })
      .where(and(eq(attachments.id, attachmentId), eq(attachments.extractStatus, 'pending')));
    this.logger[status === 'failed' ? 'warn' : 'info'](
      { attachmentId, status, reason },
      'photo not described',
    );
    return { outcome: `${status}:${reason}` };
  }
}
