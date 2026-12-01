import { randomUUID } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { INestApplicationContext } from '@nestjs/common';
import { and, eq, inArray, like, sql } from 'drizzle-orm';
import type { ResponseInputItem } from 'openai/resources/responses/responses';
import { afterAll, beforeAll, describe, expect, inject, it, vi } from 'vitest';
import { VOICE_MARKS } from '../src/ai/ai-context.js';
import { modelText, ScriptedModelClient } from '../src/ai/scripted-model-client.js';
import { loadConfig } from '../src/config/config.js';
import type { Db } from '../src/db/client.js';
import { DATABASE } from '../src/db/database.module.js';
import {
  type ChannelWatchRow,
  channelEvents,
  channelWatch,
  conversations,
  customerIdentities,
  customers,
  mediaRuns,
  messages,
  settings,
  whatsappContacts,
} from '../src/db/schema.js';
import { oggOpusSample } from '../src/media/ogg-opus-sample.js';
import { ScriptedSpeechToText, speechText } from '../src/media/scripted-speech-to-text.js';
import { QueueService } from '../src/queue/queue.module.js';
import { AI_REPLY_QUEUE, webhookProcessQueue } from '../src/queue/queues.js';
import { SettingsService } from '../src/settings/settings.service.js';
import { createWorkerApp } from '../src/worker/create-worker-app.js';
import { createLogCapture } from './support/log-capture.js';
import { TestChannel } from './support/test-channel.js';
import { clearHotelJobs } from './support/worker-test-module.js';

/** A number of this file: tests of other files never list it. */
const PHONE = `9965${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`;
const SOURCE_PREFIX = 'test-voice-pipeline-';
const SAID = 'Хочу в Турцию в ноябре, на двоих';
const REPLY = 'Здравствуйте! На какие даты в ноябре смотрим?';
/** The AI on, two seconds of silence: the transcript takes four, so the turn waits for it. */
const SETTINGS: Record<string, unknown> = {
  'whatsapp.allowedNumbers': [PHONE],
  'ai.enabled': true,
  'pace.silenceSeconds': 2,
  'pace.seriesSilenceSeconds': 2,
  'whatsapp.typingMinSeconds': 1,
  'whatsapp.typingMaxSeconds': 1,
};

/**
 * A voice message end to end in the worker (stage 5, part 4): the event, the file, the transcript,
 * the turn that waited for it and reads it — on the test channel, the scripted recognition and the
 * scripted model.
 */
describe('a voice message of the customer in the worker', () => {
  const capture = createLogCapture();
  const channel = new TestChannel();
  const model = new ScriptedModelClient([modelText(REPLY)]);
  const speech = new ScriptedSpeechToText([
    async () => {
      await new Promise((resolve) => setTimeout(resolve, 4_000));
      return speechText(SAID, { languages: ['ru'], seconds: 3 });
    },
  ]);
  let app: INestApplicationContext;
  let db: Db;
  let root: string;
  let watch: ChannelWatchRow | undefined;

  beforeAll(async () => {
    await clearHotelJobs();
    root = await mkdtemp(join(tmpdir(), 'amin-voice-pipeline-'));
    const config = loadConfig({
      NODE_ENV: 'test',
      LOG_LEVEL: 'debug',
      DATABASE_URL: inject('databaseUrl'),
      MEDIA_DIR: root,
    });
    app = await createWorkerApp(config, {
      logDestination: capture.destination,
      queuePollSeconds: 0.5,
      channelGateways: [channel],
      modelClient: model,
      speechToText: speech,
    });
    db = app.get<Db>(DATABASE);
    for (const [key, value] of Object.entries(SETTINGS)) {
      await db
        .insert(settings)
        .values({ key, value })
        .onConflictDoUpdate({ target: settings.key, set: { value } });
    }
    await db.insert(whatsappContacts).values({ number: PHONE, preexisting: false });
    app.get(SettingsService).invalidate();
    [watch] = await db.select().from(channelWatch).where(eq(channelWatch.channel, 'whatsapp'));
    await db.delete(channelWatch).where(eq(channelWatch.channel, 'whatsapp'));
  });

  afterAll(async () => {
    const customerIds = (
      await db
        .select({ id: customerIdentities.customerId })
        .from(customerIdentities)
        .where(eq(customerIdentities.externalId, PHONE))
    ).map((row) => row.id);
    if (customerIds.length > 0) {
      await db.execute(
        sql`DELETE FROM pgboss.job WHERE name = ${AI_REPLY_QUEUE} AND singleton_key IN (SELECT id::text FROM conversations WHERE customer_id IN ${customerIds})`,
      );
      await db.delete(conversations).where(inArray(conversations.customerId, customerIds));
      await db.delete(customers).where(inArray(customers.id, customerIds));
    }
    await db.delete(channelEvents).where(like(channelEvents.sourceId, `${SOURCE_PREFIX}%`));
    await db.delete(whatsappContacts).where(eq(whatsappContacts.number, PHONE));
    await db.delete(settings).where(inArray(settings.key, Object.keys(SETTINGS)));
    if (watch !== undefined) await db.insert(channelWatch).values(watch);
    await app.close();
    await rm(root, { recursive: true, force: true });
  });

  it('fetches the voice message, transcribes it during the silence, and the turn waits for it and reads it', async () => {
    const id = `3EB0${randomUUID().replaceAll('-', '').slice(0, 16).toUpperCase()}`;
    const [event] = await db
      .insert(channelEvents)
      .values({
        channel: 'whatsapp',
        sourceId: `${SOURCE_PREFIX}${randomUUID()}`,
        event: 'test',
        payload: {
          test: {
            kind: 'message',
            from: 'customer',
            phone: PHONE,
            id: `false_${PHONE}@c.us_${id}`,
            text: null,
            at: new Date().toISOString(),
            files: [{ mimeType: 'audio/ogg; codecs=opus' }],
          },
        },
      })
      .returning({ id: channelEvents.id });
    channel.files.set(`${event!.id}:0`, Buffer.from(oggOpusSample({ seconds: 3 }).bytes));
    await app.get(QueueService).enqueue(webhookProcessQueue, { eventId: event!.id });

    const reply = await vi.waitFor(
      async () => {
        const [row] = await db
          .select({ conversationId: messages.conversationId })
          .from(messages)
          .where(
            and(eq(messages.author, 'ai'), eq(messages.status, 'sent'), eq(messages.text, REPLY)),
          );
        expect(row).toBeDefined();
        return row!;
      },
      { timeout: 25_000, interval: 250 },
    );

    expect(model.requests).toHaveLength(1);
    const heard = (model.requests[0]!.input as ResponseInputItem[])
      .filter((item) => 'role' in item && item.role === 'user')
      .map((item) => (item as { content: string }).content);
    expect(heard).toEqual([`${VOICE_MARKS.transcript} ${SAID}`]);
    expect(speech.requests).toHaveLength(1);
    const runs = await db
      .select({ status: mediaRuns.status, audioSeconds: mediaRuns.audioSeconds })
      .from(mediaRuns)
      .where(eq(mediaRuns.conversationId, reply.conversationId));
    expect(runs).toEqual([{ status: 'done', audioSeconds: 3 }]);
    const outcomes = capture
      .entries()
      .filter((entry) => entry['msg'] === 'AI turn put off')
      .map((entry) => entry['reason']);
    expect(outcomes).toContain('media');
  }, 30_000);

  it('logs the voice message by its ids and numbers, never what was said', async () => {
    await vi.waitFor(() =>
      expect(capture.entries().some((entry) => entry['msg'] === 'voice transcribed')).toBe(true),
    );
    const jobs = capture
      .entries()
      .filter((entry) => entry['msg'] === 'job completed')
      .map((entry) => entry['queue']);
    expect(jobs).toEqual(
      expect.arrayContaining(['webhook.process', 'media.fetch', 'media.transcribe', 'ai.reply']),
    );
    const written = capture.text();
    for (const secret of [PHONE, SAID, 'Турцию', REPLY]) expect(written).not.toContain(secret);
  });
});
