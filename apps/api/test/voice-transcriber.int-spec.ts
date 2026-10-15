import { randomUUID } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { speechCostUsd, speechModel, SPEECH_MODEL } from '@amin/contracts';
import { eq, inArray, like, sql } from 'drizzle-orm';
import type { PinoLogger } from 'nestjs-pino';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, inject, it } from 'vitest';
import { bishkekDayStart } from '../src/ai/ai-run-log.js';
import { spentSince } from '../src/ai/daily-spend.js';
import { ModelError } from '../src/ai/model-client.js';
import { MediaFetcher } from '../src/channels/media-fetcher.js';
import { loadConfig } from '../src/config/config.js';
import { ContactAllowList } from '../src/conversations/contact-allow-list.js';
import { ConversationsStore } from '../src/conversations/conversations-store.js';
import { createDb, createPool, type Db } from '../src/db/client.js';
import {
  attachments,
  channelEvents,
  conversations,
  customers,
  mediaRuns,
} from '../src/db/schema.js';
import { LocalFileStorage } from '../src/files/local-file-storage.js';
import { oggOpusSample } from '../src/media/ogg-opus-sample.js';
import { ScriptedSpeechToText, speechText } from '../src/media/scripted-speech-to-text.js';
import { NoKeySpeechToText, type SpeechToText, STT_PROMPT } from '../src/media/speech-to-text.js';
import { queueTranscription } from '../src/media/voice-queue.js';
import { VoiceTranscriber } from '../src/media/voice-transcriber.js';
import { createBoss } from '../src/queue/pg-boss.js';
import { QueueService } from '../src/queue/queue.module.js';
import { MEDIA_TRANSCRIBE_QUEUE } from '../src/queue/queues.js';
import { SettingsService } from '../src/settings/settings.service.js';
import { settingsStub, type TestSettings } from './support/worker-test-module.js';
import { TestChannel } from './support/test-channel.js';

/** A number of this file: tests of other files never list it. */
const numberOf = () => `9963${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`;
const SOURCE_PREFIX = 'test-voice-';
const SAID = 'Хочу в Турцию в ноябре, мой номер 996555123456';
/** A limit no spending of other files reaches: the tests of the limit set their own. */
const SETTINGS: TestSettings = { 'ai.dailyBudgetUsd': 100 };

/**
 * The transcription of the customers' voice messages (stage 5, part 4): queued once the file is
 * stored, sent once, paid once, within the daily limit, and nothing of what was said in the log.
 */
describe('the transcription of voice messages (media.transcribe)', () => {
  let pool: pg.Pool;
  let db: Db;
  let root: string;
  let storage: LocalFileStorage;
  let queue: QueueService;
  const created = new Set<string>();
  const listed: string[] = [];
  const lines: { level: string; fields: Record<string, unknown>; message: string }[] = [];
  const logger = {
    info: (fields: Record<string, unknown>, message: string) =>
      lines.push({ level: 'info', fields, message }),
    warn: (fields: Record<string, unknown>, message: string) =>
      lines.push({ level: 'warn', fields, message }),
  };

  const allowList = () =>
    new ContactAllowList(
      new SettingsService(
        { load: () => Promise.resolve([{ key: 'whatsapp.allowedNumbers', value: listed }]) },
        { warn: () => undefined },
      ),
    );
  const transcriber = (speech: SpeechToText, settings: TestSettings = {}) =>
    new VoiceTranscriber(
      db,
      pool,
      speech,
      storage,
      allowList(),
      settingsStub({ ...SETTINGS, ...settings }),
      logger,
    );

  /**
   * A voice message of a listed customer, as webhook.process stores it; with `bytes`, its file is
   * stored as media.fetch stores it, and its transcription queued.
   */
  const voice = async (
    options: {
      bytes?: Uint8Array;
      mimeType?: string;
      type?: 'audio' | 'image';
      listed?: boolean;
    } = {},
  ) => {
    const phone = numberOf();
    if (options.listed !== false) listed.push(phone);
    const store = new ConversationsStore(
      pool,
      new ContactAllowList(
        new SettingsService(
          { load: () => Promise.resolve([{ key: 'whatsapp.allowedNumbers', value: [phone] }]) },
          { warn: () => undefined },
        ),
      ),
    );
    const outcome = await store.recordInbound({
      channel: 'whatsapp',
      identities: [{ kind: 'phone', externalId: phone }],
      externalId: `${SOURCE_PREFIX}${randomUUID()}`,
      type: options.type ?? 'audio',
      text: null,
      occurredAt: new Date(),
      attachments: [{ mimeType: options.mimeType ?? 'audio/ogg; codecs=opus' }],
    });
    if (outcome.outcome === 'refused') throw new Error('refused');
    created.add(outcome.customerId);
    const [file] = await db
      .select({ id: attachments.id })
      .from(attachments)
      .where(eq(attachments.messageId, outcome.messageId));
    const id = file!.id;
    if (options.bytes !== undefined) {
      const key = `whatsapp/2026/10/${id}`;
      await storage.put(key, Readable.from([Buffer.from(options.bytes)]), {
        maxBytes: 30_000_000,
        signal: AbortSignal.timeout(5_000),
      });
      await db
        .update(attachments)
        .set({ status: 'stored', storageKey: key, size: options.bytes.length })
        .where(eq(attachments.id, id));
      await queueTranscription(db, queue, id);
    }
    return { attachmentId: id, conversationId: outcome.conversationId, phone };
  };
  const attachmentOf = async (id: string) =>
    (await db.select().from(attachments).where(eq(attachments.id, id)))[0]!;
  const runsOf = (attachmentId: string) =>
    db.select().from(mediaRuns).where(eq(mediaRuns.attachmentId, attachmentId));
  const jobsOf = async (attachmentId: string) =>
    (
      await pool.query<{ state: string }>(
        'SELECT state FROM pgboss.job WHERE name = $1 AND singleton_key = $2',
        [MEDIA_TRANSCRIBE_QUEUE, attachmentId],
      )
    ).rows;
  const model = speechModel(SPEECH_MODEL)!;

  beforeAll(async () => {
    pool = createPool(
      loadConfig({ DATABASE_URL: inject('databaseUrl') }),
      'amin-test',
      () => undefined,
    );
    db = createDb(pool);
    root = await mkdtemp(join(tmpdir(), 'amin-voice-'));
    storage = new LocalFileStorage(root);
    queue = new QueueService(createBoss({ pool, role: 'web' }));
  });

  afterEach(async () => {
    lines.length = 0;
    listed.length = 0;
    if (created.size === 0) return;
    await db.execute(
      sql`DELETE FROM pgboss.job WHERE name = ${MEDIA_TRANSCRIBE_QUEUE} AND singleton_key IN (SELECT a.id::text FROM attachments a JOIN messages m ON m.id = a.message_id JOIN conversations c ON c.id = m.conversation_id WHERE c.customer_id IN ${[...created]})`,
    );
    await db.delete(conversations).where(inArray(conversations.customerId, [...created]));
    await db.delete(customers).where(inArray(customers.id, [...created]));
    created.clear();
    await db.delete(channelEvents).where(like(channelEvents.sourceId, `${SOURCE_PREFIX}%`));
  });

  afterAll(async () => {
    await rm(root, { recursive: true, force: true });
    await pool.end();
  });

  it('queues the transcription of a stored voice message of the customer once, and of nothing else', async () => {
    const stored = await voice({ bytes: oggOpusSample({ seconds: 2 }).bytes });

    expect(await attachmentOf(stored.attachmentId)).toMatchObject({ extractStatus: 'pending' });
    expect(await jobsOf(stored.attachmentId)).toEqual([{ state: 'created' }]);
    expect(await queueTranscription(db, queue, stored.attachmentId)).toBe(true);
    expect(await jobsOf(stored.attachmentId)).toHaveLength(1);

    const fetching = await voice();
    const photo = await voice({ type: 'image', mimeType: 'image/jpeg', bytes: Uint8Array.of(1) });
    expect(await queueTranscription(db, queue, fetching.attachmentId)).toBe(false);
    expect(await attachmentOf(photo.attachmentId)).toMatchObject({ extractStatus: null });
    expect(await jobsOf(photo.attachmentId)).toEqual([]);
    await db
      .update(attachments)
      .set({ extractStatus: 'done', extractedText: 'Привет', extractedAt: new Date() })
      .where(eq(attachments.id, stored.attachmentId));
    expect(await queueTranscription(db, queue, stored.attachmentId)).toBe(false);
  });

  it('transcribes a voice message: the text with its file, the run with its seconds and cost, nothing of it in the log', async () => {
    const sample = oggOpusSample({ seconds: 4 });
    const { attachmentId, phone } = await voice({ bytes: sample.bytes });
    const speech = new ScriptedSpeechToText([
      async () => {
        // The cost is reserved before the request: the seconds read from the file.
        const [running] = await runsOf(attachmentId);
        expect(running).toMatchObject({
          status: 'running',
          audioSeconds: 4,
          costUsd: speechCostUsd(model, 4),
        });
        return speechText(` ${SAID}\u0000\u200B `, { languages: ['ru', 'ky'], seconds: 4.2 });
      },
    ]);

    const outcome = await transcriber(speech).transcribe(attachmentId, false);

    expect(outcome).toEqual({ outcome: 'done' });
    expect(await attachmentOf(attachmentId)).toMatchObject({
      extractStatus: 'done',
      extractedText: SAID,
      extractLanguage: 'ru,ky',
      extractError: null,
      extractedAt: expect.any(Date) as Date,
    });
    const runs = await runsOf(attachmentId);
    expect(runs).toEqual([
      expect.objectContaining({
        kind: 'transcribe',
        model: 'gpt-transcribe',
        status: 'done',
        audioSeconds: 4.2,
        costUsd: 0.000315,
        error: null,
        finishedAt: expect.any(Date) as Date,
      }),
    ]);
    expect(speech.requests).toEqual([
      {
        fileName: 'voice.ogg',
        mimeType: 'audio/ogg',
        model: 'gpt-transcribe',
        languages: ['ru', 'ky'],
        prompt: STT_PROMPT,
        bytes: sample.bytes.length,
      },
    ]);
    expect(lines).toEqual([
      {
        level: 'info',
        message: 'voice transcribed',
        fields: {
          attachmentId,
          runId: runs[0]!.id,
          seconds: 4.2,
          chars: SAID.length,
          costUsd: 0.000315,
          ms: expect.any(Number) as number,
          kept: true,
        },
      },
    ]);
    const logged = JSON.stringify(lines);
    for (const secret of ['Турцию', '996555123456', phone, 'voice.ogg']) {
      expect(logged).not.toContain(secret);
    }
  });

  it('does nothing and pays nothing when the job runs again', async () => {
    const { attachmentId } = await voice({ bytes: oggOpusSample({ seconds: 2 }).bytes });
    const speech = new ScriptedSpeechToText([speechText('Привет', { seconds: 2 })]);
    await transcriber(speech).transcribe(attachmentId, false);

    const again = await transcriber(speech).transcribe(attachmentId, false);

    expect(again).toEqual({ outcome: 'none' });
    expect(speech.requests).toHaveLength(1);
    expect(await runsOf(attachmentId)).toHaveLength(1);
  });

  it('sends nothing for a voice message over the limit, nor when switched off, without a key, or off the list', async () => {
    const long = await voice({ bytes: oggOpusSample({ seconds: 301 }).bytes });
    const off = await voice({ bytes: oggOpusSample({ seconds: 2 }).bytes });
    const keyless = await voice({ bytes: oggOpusSample({ seconds: 2 }).bytes });
    const unlisted = await voice({ bytes: oggOpusSample({ seconds: 2 }).bytes, listed: false });
    const speech = new ScriptedSpeechToText();

    expect(await transcriber(speech).transcribe(long.attachmentId, false)).toEqual({
      outcome: 'skipped:too_long',
    });
    expect(
      await transcriber(speech, { 'media.voiceEnabled': false }).transcribe(
        off.attachmentId,
        false,
      ),
    ).toEqual({ outcome: 'skipped:disabled' });
    expect(
      await transcriber(new NoKeySpeechToText()).transcribe(keyless.attachmentId, false),
    ).toEqual({ outcome: 'skipped:no_key' });
    expect(await transcriber(speech).transcribe(unlisted.attachmentId, false)).toEqual({
      outcome: 'skipped:not_listed',
    });

    expect(speech.requests).toEqual([]);
    for (const [file, reason] of [
      [long, 'too_long'],
      [off, 'disabled'],
      [keyless, 'no_key'],
      [unlisted, 'not_listed'],
    ] as const) {
      expect(await attachmentOf(file.attachmentId)).toMatchObject({
        extractStatus: 'skipped',
        extractError: reason,
        extractedText: null,
        extractedAt: expect.any(Date) as Date,
      });
      expect(await runsOf(file.attachmentId)).toEqual([]);
    }
    expect(
      await transcriber(speech, { 'media.maxVoiceSeconds': 600 }).transcribe(
        long.attachmentId,
        false,
      ),
    ).toEqual({ outcome: 'none' });
  });

  it('stops at the daily limit of the AI: the spending of the turns and of the transcriptions together', async () => {
    const spent = await voice({ bytes: oggOpusSample({ seconds: 2 }).bytes });
    const { attachmentId } = await voice({ bytes: oggOpusSample({ seconds: 2 }).bytes });
    const before = await spentSince(db, bishkekDayStart(new Date()));
    await db.insert(mediaRuns).values({
      attachmentId: spent.attachmentId,
      conversationId: spent.conversationId,
      kind: 'transcribe',
      model: 'gpt-transcribe',
      status: 'done',
      costUsd: 1_000,
      finishedAt: new Date(),
    });
    const speech = new ScriptedSpeechToText();

    expect(await spentSince(db, bishkekDayStart(new Date()))).toBeCloseTo(before + 1_000, 6);
    expect(await transcriber(speech).transcribe(attachmentId, false)).toEqual({
      outcome: 'skipped:budget',
    });
    expect(speech.requests).toEqual([]);
    expect(await runsOf(attachmentId)).toEqual([]);
  });

  it('leaves a passing failure to the retry and fails the voice after the last; a refusal fails it at once', async () => {
    const passing = await voice({ bytes: oggOpusSample({ seconds: 2 }).bytes });
    const refused = await voice({ bytes: oggOpusSample({ seconds: 2 }).bytes });
    const speech = new ScriptedSpeechToText([
      new ModelError('unavailable', { status: 503 }),
      new ModelError('timeout'),
      new ModelError('rejected', { status: 400 }),
    ]);

    await expect(transcriber(speech).transcribe(passing.attachmentId, false)).rejects.toMatchObject(
      { code: 'unavailable' },
    );
    expect(await attachmentOf(passing.attachmentId)).toMatchObject({ extractStatus: 'pending' });
    expect(await transcriber(speech).transcribe(passing.attachmentId, true)).toEqual({
      outcome: 'failed:stt_timeout',
    });
    expect(await transcriber(speech).transcribe(refused.attachmentId, false)).toEqual({
      outcome: 'failed:stt_rejected',
    });

    expect(await attachmentOf(passing.attachmentId)).toMatchObject({
      extractStatus: 'failed',
      extractError: 'stt_timeout',
    });
    const runs = (await runsOf(passing.attachmentId)).sort(
      (one, other) => one.createdAt.getTime() - other.createdAt.getTime(),
    );
    // A server error is not billed; a request that ran out of time may have been.
    expect(runs.map((run) => [run.status, run.error, run.costUsd])).toEqual([
      ['failed', 'stt_unavailable', 0],
      ['failed', 'stt_timeout', speechCostUsd(model, 2)],
    ]);
    expect((await runsOf(refused.attachmentId)).map((run) => [run.error, run.costUsd])).toEqual([
      ['stt_rejected', 0],
    ]);
    const logged = JSON.stringify(lines);
    expect(logged).not.toContain('996555123456');
  });

  it('fails a voice whose file is gone, and skips one OpenAI does not take', async () => {
    const gone = await voice({ bytes: oggOpusSample({ seconds: 2 }).bytes });
    await storage.remove((await attachmentOf(gone.attachmentId)).storageKey!);
    const amr = await voice({
      bytes: Uint8Array.of(0x23, 0x21, 0x41, 0x4d, 0x52),
      mimeType: 'audio/amr',
    });
    const speech = new ScriptedSpeechToText();

    expect(await transcriber(speech).transcribe(gone.attachmentId, false)).toEqual({
      outcome: 'failed:file_missing',
    });
    expect(await transcriber(speech).transcribe(amr.attachmentId, false)).toEqual({
      outcome: 'skipped:format',
    });
    expect(speech.requests).toEqual([]);
  });

  it('is queued by media.fetch once the file of the voice message is stored', async () => {
    const { attachmentId } = await voice();
    const [event] = await db
      .insert(channelEvents)
      .values({
        channel: 'whatsapp',
        sourceId: `${SOURCE_PREFIX}${randomUUID()}`,
        event: 'test',
        payload: { test: { kind: 'nothing' } },
      })
      .returning({ id: channelEvents.id });
    const channel = new TestChannel();
    channel.files.set(`${event!.id}:0`, Buffer.from(oggOpusSample({ seconds: 2 }).bytes));
    const fetcher = new MediaFetcher(
      db,
      [channel],
      storage,
      allowList(),
      logger as unknown as PinoLogger,
      queue,
    );

    await fetcher.fetch({ attachmentId, eventId: event!.id }, false);

    expect(await attachmentOf(attachmentId)).toMatchObject({
      status: 'stored',
      extractStatus: 'pending',
    });
    expect(await jobsOf(attachmentId)).toEqual([{ state: 'created' }]);
  });
});
