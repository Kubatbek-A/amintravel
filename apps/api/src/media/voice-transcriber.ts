import { SPEECH_MODEL, speechCostUsd, speechModel } from '@amin/contracts';
import { type BeforeApplicationShutdown, Inject, Injectable } from '@nestjs/common';
import { and, eq, sql } from 'drizzle-orm';
import { InjectPinoLogger } from 'nestjs-pino';
import type pg from 'pg';
import { bishkekDayStart } from '../ai/ai-run-log.js';
import { lockDailyBudget, spentSince } from '../ai/daily-spend.js';
import { ModelError } from '../ai/model-client.js';
import { ContactAllowList } from '../conversations/contact-allow-list.js';
import { describeError, withoutCustomerData } from '../conversations/data-error.js';
import { type Db, withTransaction } from '../db/client.js';
import { DATABASE_POOL, InjectDb } from '../db/database.module.js';
import {
  attachments,
  type Channel,
  conversations,
  customerIdentities,
  EXTRACT_ERROR_MAX,
  EXTRACT_TEXT_MAX,
  mediaRuns,
  messages,
} from '../db/schema.js';
import { FILE_STORAGE, type FileStorage, FileTooLargeError } from '../files/file-storage.js';
import { cleanContent } from '../knowledge/knowledge-text.js';
import { SettingsService } from '../settings/settings.service.js';
import {
  NoKeySpeechToText,
  SPEECH_TO_TEXT,
  type SpeechResult,
  type SpeechToText,
  STT_LANGUAGES,
  STT_MAX_BYTES,
  STT_PROMPT,
  speechUpload,
} from './speech-to-text.js';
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
/** The longest list of the languages heard kept (`attachments.extract_language`). */
const LANGUAGE_MAX = 50;

/** Where the transcriber writes its lines (ids, codes and numbers only). PinoLogger fits it. */
export interface VoiceLogger {
  info(fields: Record<string, unknown>, message: string): void;
  warn(fields: Record<string, unknown>, message: string): void;
}

/** What a job of media.transcribe came to: a code, kept as the job's output. */
export interface TranscribeOutcome {
  outcome: string;
}

const round3 = (value: number): number => Math.round(value * 1_000) / 1_000;

/** At most `max` characters (code points: an emoji is never cut in two). */
function cut(text: string, max: number): string {
  const chars = [...text];
  return chars.length > max ? chars.slice(0, max).join('') : text;
}

/**
 * The job `media.transcribe` (spec, sections 8 and 10; stage 5, part 4): the transcript of one voice
 * message of the customer, kept with its file (`attachments.extract_*`). Nothing goes to OpenAI
 * until every check passed, cheapest first: a voice message of the customer, the switch
 * (`media.voiceEnabled`), the key, the allow-list, the size, the duration read from the file
 * (`media.maxVoiceSeconds`), then the daily limit — its cost reserved in `media_runs` before the
 * request, under the lock of the turns' takes. The request runs outside any transaction; its answer
 * is kept in one, only while the transcription is still `pending`. A transcription ended — done,
 * failed or skipped — is never sent again: a repeated job changes nothing and pays nothing.
 *
 * The log names ids, codes and numbers: never the transcript, the name of the file or a number.
 */
@Injectable()
export class VoiceTranscriber implements BeforeApplicationShutdown {
  readonly #stopping = new AbortController();
  readonly #keyed: boolean;

  constructor(
    @InjectDb() private readonly db: Db,
    @Inject(DATABASE_POOL) private readonly pool: pg.Pool,
    @Inject(SPEECH_TO_TEXT) private readonly speech: SpeechToText,
    @Inject(FILE_STORAGE) private readonly storage: FileStorage | null,
    private readonly allowList: ContactAllowList,
    @Inject(SettingsService) private readonly settings: Pick<SettingsService, 'get'>,
    @InjectPinoLogger(VoiceTranscriber.name) private readonly logger: VoiceLogger,
  ) {
    this.#keyed = !(speech instanceof NoKeySpeechToText);
  }

  /** The worker stops: a request under way stops too, and its job is retried after the start. */
  beforeApplicationShutdown(): void {
    this.#stopping.abort();
  }

  /** `lastAttempt`: no retry follows a failure of this one. */
  async transcribe(
    attachmentId: string,
    lastAttempt: boolean,
    jobSignal?: AbortSignal,
  ): Promise<TranscribeOutcome> {
    const [file] = await this.db
      .select({
        extractStatus: attachments.extractStatus,
        status: attachments.status,
        storageKey: attachments.storageKey,
        mimeType: attachments.mimeType,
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
      this.logger.warn({ attachmentId }, 'voice skipped: no such attachment');
      return { outcome: 'missing' };
    }
    if (file.extractStatus !== 'pending') return { outcome: 'none' };
    if (
      file.type !== 'audio' ||
      file.direction !== 'in' ||
      file.status !== 'stored' ||
      file.storageKey === null
    ) {
      return this.#end(attachmentId, 'skipped', 'not_voice');
    }
    const [enabled, maxSeconds, dailyBudgetUsd] = await Promise.all([
      this.settings.get('media.voiceEnabled'),
      this.settings.get('media.maxVoiceSeconds'),
      this.settings.get('ai.dailyBudgetUsd'),
    ]);
    if (!enabled) return this.#end(attachmentId, 'skipped', 'disabled');
    if (!this.#keyed) return this.#end(attachmentId, 'skipped', 'no_key');
    if (!(await this.#listed(file.channel, file.customerId))) {
      return this.#end(attachmentId, 'skipped', 'not_listed');
    }
    if (this.storage === null) return this.#end(attachmentId, 'failed', 'no_storage');
    if (file.size !== null && file.size > STT_MAX_BYTES) {
      return this.#end(attachmentId, 'skipped', 'too_large');
    }
    let bytes: Uint8Array;
    try {
      bytes = await readStoredFile(this.storage, file.storageKey, STT_MAX_BYTES);
    } catch (error) {
      if (error instanceof FileTooLargeError)
        return this.#end(attachmentId, 'skipped', 'too_large');
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
        return this.#end(attachmentId, 'failed', 'file_missing');
      }
      if (lastAttempt) return this.#end(attachmentId, 'failed', 'file_unreadable');
      throw error;
    }
    const upload = speechUpload(bytes, file.mimeType);
    if ('refused' in upload) return this.#end(attachmentId, 'skipped', upload.refused);
    if (upload.seconds > maxSeconds) return this.#end(attachmentId, 'skipped', 'too_long');

    const model = speechModel(SPEECH_MODEL)!;
    const runId = await this.#reserve(
      { attachmentId, conversationId: file.conversationId, model: model.id },
      upload.seconds,
      speechCostUsd(model, upload.seconds),
      dailyBudgetUsd,
    );
    if (runId === null) return this.#end(attachmentId, 'skipped', 'budget');

    const started = performance.now();
    const signal = AbortSignal.any([
      this.#stopping.signal,
      ...(jobSignal === undefined ? [] : [jobSignal]),
    ]);
    let heard: SpeechResult;
    try {
      heard = await this.speech.transcribe(
        {
          audio: upload.audio,
          fileName: upload.fileName,
          mimeType: upload.mimeType,
          model: model.id,
          languages: STT_LANGUAGES,
          prompt: STT_PROMPT,
        },
        signal,
      );
    } catch (error) {
      return this.#failed(attachmentId, runId, error, lastAttempt, performance.now() - started);
    }
    const ms = Math.round(performance.now() - started);
    const seconds = round3(heard.seconds ?? upload.seconds);
    const costUsd = speechCostUsd(model, seconds);
    const text = cut(cleanContent(heard.text), EXTRACT_TEXT_MAX);
    const heardLanguages = heard.languages.filter((code) => /^[a-z]{2,3}$/.test(code)).join(',');
    const kept = await withoutCustomerData('keep a transcript', () =>
      withTransaction(this.pool, async (tx) => {
        await tx
          .update(mediaRuns)
          .set({
            status: 'done',
            audioSeconds: seconds,
            costUsd,
            durationMs: ms,
            finishedAt: new Date(),
          })
          .where(and(eq(mediaRuns.id, runId), eq(mediaRuns.status, 'running')));
        const rows = await tx
          .update(attachments)
          .set({
            extractStatus: 'done',
            extractedText: text,
            extractLanguage: heardLanguages === '' ? null : heardLanguages.slice(0, LANGUAGE_MAX),
            extractError: null,
            extractedAt: sql`now()`,
          })
          .where(and(eq(attachments.id, attachmentId), eq(attachments.extractStatus, 'pending')))
          .returning({ id: attachments.id });
        return rows.length > 0;
      }),
    );
    this.logger.info(
      { attachmentId, runId, seconds, chars: text.length, costUsd, ms, kept },
      'voice transcribed',
    );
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
   * The cost of the request reserved against the daily limit, in one short transaction under the
   * lock of the takes of the turns: the run's id, or null when the day's spending reached the limit.
   * A run an earlier attempt left `running` (its worker killed) ends here, its reserved cost kept.
   */
  async #reserve(
    run: { attachmentId: string; conversationId: string; model: string },
    seconds: number,
    costUsd: number,
    dailyBudgetUsd: number,
  ): Promise<string | null> {
    return withoutCustomerData('reserve a transcription', () =>
      withTransaction(this.pool, async (tx) => {
        await lockDailyBudget(tx);
        if ((await spentSince(tx, bishkekDayStart(new Date()))) >= dailyBudgetUsd) return null;
        await tx
          .update(mediaRuns)
          .set({ status: 'failed', error: 'interrupted', finishedAt: new Date() })
          .where(
            and(eq(mediaRuns.attachmentId, run.attachmentId), eq(mediaRuns.status, 'running')),
          );
        const [row] = await tx
          .insert(mediaRuns)
          .values({ ...run, kind: 'transcribe', audioSeconds: round3(seconds), costUsd })
          .returning({ id: mediaRuns.id });
        return row!.id;
      }),
    );
  }

  /**
   * The request failed: its run ends with the code (the reserved cost kept only when OpenAI may have
   * billed it); a passing failure is left to the queue's retry, any other — or the last — fails the
   * transcription.
   */
  async #failed(
    attachmentId: string,
    runId: string,
    error: unknown,
    lastAttempt: boolean,
    ms: number,
  ): Promise<TranscribeOutcome> {
    const code = error instanceof ModelError ? error.code : 'internal';
    await this.db
      .update(mediaRuns)
      .set({
        status: 'failed',
        error: `stt_${code}`,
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
      'voice request failed',
    );
    const retry = !lastAttempt && (error instanceof ModelError ? PASSING.has(code) : true);
    if (retry) {
      // Its message is the code and the status: pg-boss keeps it, «Ошибки» shows it.
      throw error instanceof ModelError
        ? error
        : new Error(`the transcription failed: ${describeError(error)}`);
    }
    return this.#end(attachmentId, 'failed', `stt_${code}`);
  }

  /** The transcription ends without a text, with its reason: once, while it is still pending. */
  async #end(
    attachmentId: string,
    status: 'failed' | 'skipped',
    reason: string,
  ): Promise<TranscribeOutcome> {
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
      'voice not transcribed',
    );
    return { outcome: `${status}:${reason}` };
  }
}
