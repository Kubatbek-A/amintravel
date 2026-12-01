import { randomUUID } from 'node:crypto';
import type { INestApplicationContext } from '@nestjs/common';
import { and, eq, inArray, like, sql } from 'drizzle-orm';
import type { ResponseInputItem } from 'openai/resources/responses/responses';
import { afterAll, beforeAll, describe, expect, inject, it, vi } from 'vitest';
import { modelText, ScriptedModelClient } from '../src/ai/scripted-model-client.js';
import { loadConfig } from '../src/config/config.js';
import type { Db } from '../src/db/client.js';
import { DATABASE } from '../src/db/database.module.js';
import {
  aiRuns,
  type ChannelWatchRow,
  channelEvents,
  channelWatch,
  conversations,
  customerIdentities,
  customers,
  messages,
  settings,
  whatsappContacts,
} from '../src/db/schema.js';
import { QueueService } from '../src/queue/queue.module.js';
import { AI_REPLY_QUEUE, webhookProcessQueue } from '../src/queue/queues.js';
import { SettingsService } from '../src/settings/settings.service.js';
import { createWorkerApp } from '../src/worker/create-worker-app.js';
import { createLogCapture } from './support/log-capture.js';
import { TestChannel } from './support/test-channel.js';
import { clearHotelJobs } from './support/worker-test-module.js';

/** A number of this file: tests of other files never list it. */
const PHONE = `9958${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`;
const SOURCE_PREFIX = 'test-ai-pipeline-';
const TEXTS = ['Здравствуйте', 'Нужен тур в Анталью', 'На двоих, в ноябре'];
const REPLY = 'Здравствуйте! Я ассистент турфирмы, помогу подобрать тур. На какие даты смотрим?';
/** The settings of this file: the AI on, three seconds of silence, a second of typing. */
const SETTINGS: Record<string, unknown> = {
  'whatsapp.allowedNumbers': [PHONE],
  'ai.enabled': true,
  'pace.silenceSeconds': 3,
  'pace.seriesSilenceSeconds': 3,
  'whatsapp.typingMinSeconds': 1,
  'whatsapp.typingMaxSeconds': 1,
};

/**
 * The AI's turn in the worker (stage 4, part 4), end to end on the test channel and the scripted
 * model: a series of messages, the silence, the chat read and "typing…", one reply.
 */
describe("the AI's reply in the worker", () => {
  const capture = createLogCapture();
  const channel = new TestChannel();
  const model = new ScriptedModelClient([modelText(REPLY)]);
  let app: INestApplicationContext;
  let db: Db;
  let watch: ChannelWatchRow | undefined;

  beforeAll(async () => {
    await clearHotelJobs();
    const config = loadConfig({
      NODE_ENV: 'test',
      LOG_LEVEL: 'debug',
      DATABASE_URL: inject('databaseUrl'),
    });
    app = await createWorkerApp(config, {
      logDestination: capture.destination,
      queuePollSeconds: 0.5,
      channelGateways: [channel],
      modelClient: model,
    });
    db = app.get<Db>(DATABASE);
    for (const [key, value] of Object.entries(SETTINGS)) {
      await db
        .insert(settings)
        .values({ key, value })
        .onConflictDoUpdate({ target: settings.key, set: { value } });
    }
    await db.insert(whatsappContacts).values({ number: PHONE, preexisting: false });
    // The worker read the settings when it started: it reads them again now.
    app.get(SettingsService).invalidate();
    // What another file left of the watch of the channel (a restriction) must not hold the turn.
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
  });

  it('answers three messages in a row with one turn: read and typing first, then one reply', async () => {
    const queue = app.get(QueueService);
    for (const text of TEXTS) {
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
              text,
              at: new Date().toISOString(),
            },
          },
        })
        .returning({ id: channelEvents.id });
      // As the webhook does it: the event's job, after the event.
      await queue.enqueue(webhookProcessQueue, { eventId: event!.id });
    }

    const reply = await vi.waitFor(
      async () => {
        const [row] = await db
          .select({ id: messages.id, conversationId: messages.conversationId })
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
    const said = (model.requests[0]!.input as ResponseInputItem[])
      .filter((item) => 'role' in item && item.role === 'user')
      .map((item) => (item as { content: string }).content);
    expect(said).toEqual(TEXTS);
    const presences = channel.presences
      .filter((presence) => presence.conversationId === reply.conversationId)
      .map((presence) => presence.state);
    expect(presences.slice(0, 2)).toEqual(['read', 'typing']);
    expect(channel.sent.filter((message) => message.messageId === reply.id)).toEqual([
      expect.objectContaining({ numbers: [PHONE], text: REPLY }),
    ]);
    const runs = await db
      .select({ status: aiRuns.status, replyMessageId: aiRuns.replyMessageId })
      .from(aiRuns)
      .where(eq(aiRuns.conversationId, reply.conversationId));
    expect(runs).toEqual([{ status: 'replied', replyMessageId: reply.id }]);
  }, 30_000);

  it('logs the turn by its ids and codes, never the number or a text', async () => {
    await vi.waitFor(() =>
      expect(capture.entries().some((entry) => entry['msg'] === 'AI reply queued')).toBe(true),
    );
    const jobs = capture
      .entries()
      .filter((entry) => entry['msg'] === 'job completed')
      .map((entry) => entry['queue']);
    expect(jobs).toEqual(expect.arrayContaining(['webhook.process', 'ai.reply', 'message.send']));
    const written = capture.text();
    for (const secret of [PHONE, REPLY, ...TEXTS]) expect(written).not.toContain(secret);
  });
});
