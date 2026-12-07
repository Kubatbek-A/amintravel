import { randomUUID } from 'node:crypto';
import type { INestApplicationContext } from '@nestjs/common';
import { and, eq, inArray, like, sql } from 'drizzle-orm';
import type { ResponseInputItem } from 'openai/resources/responses/responses';
import { afterAll, beforeAll, describe, expect, inject, it, vi } from 'vitest';
import { ZernioGateway } from '../src/channels/instagram/zernio-gateway.js';
import type { ModelRequest } from '../src/ai/model-client.js';
import { modelText, ScriptedModelClient } from '../src/ai/scripted-model-client.js';
import { loadConfig } from '../src/config/config.js';
import { ConversationModes } from '../src/conversations/conversation-modes.js';
import type { Db } from '../src/db/client.js';
import { DATABASE } from '../src/db/database.module.js';
import {
  type ChannelWatchRow,
  channelEvents,
  channelWatch,
  conversations,
  customerIdentities,
  customers,
  managers,
  messages,
  settings,
} from '../src/db/schema.js';
import { QueueService } from '../src/queue/queue.module.js';
import { AI_REPLY_QUEUE, MESSAGE_SEND_QUEUE, webhookProcessQueue } from '../src/queue/queues.js';
import { SettingsService } from '../src/settings/settings.service.js';
import { createWorkerApp } from '../src/worker/create-worker-app.js';
import { createLogCapture } from './support/log-capture.js';
import { TestChannel } from './support/test-channel.js';
import { clearHotelJobs } from './support/worker-test-module.js';

const SOURCE_PREFIX = 'test-load-';
const DIALOGUES = 30;
const SERIES = 3;
/** The dialogues of WhatsApp a manager takes in the middle of the series (stage 9, part 3). */
const TAKEN = 5;
/**
 * The most messages sent in a minute, of both channels together: above the 30 the setting
 * `whatsapp.sendsPerMinute` takes (the test reads it through a spy), so that the 56 replies go
 * within a minute instead of waiting a second one out — the file took 94 s, and a slow runner
 * would be near its limits. The pace is still read and kept for every message (no window of 60 s
 * holds more), and the tests of the pace (send-pace, message-sender-pace) hold its 30.
 */
const PER_MINUTE = 60;
const SETTINGS: Record<string, unknown> = {
  'whatsapp.answerAll': true,
  'ai.enabled': true,
  // Every series is written within it, on a slow runner too: a dialogue is answered once, to its
  // last message (3 s let a busy machine answer the first message before the second was written).
  'pace.silenceSeconds': 10,
  'pace.seriesSilenceSeconds': 10,
  'whatsapp.typingMaxSeconds': 0,
  'whatsapp.pauseSeconds': 0,
  'whatsapp.pauseJitterSeconds': 0,
  'whatsapp.sendsPerMinute': 30,
  'whatsapp.sendsPerContactHour': 120,
};

/** The text of the customer's message `n` of dialogue `who`: it names both. */
const said = (who: string, n: number) => `${who} сообщение ${n}`;
/** The scripted model answers the customer's latest words: «Ответ на <who> сообщение <n>». */
const answer = (input: ResponseInputItem[]): string => {
  const last = input.filter(
    (item): item is ResponseInputItem & { role: 'user'; content: string } =>
      'role' in item && item.role === 'user' && typeof item.content === 'string',
  );
  return `Ответ на ${last.at(-1)?.content ?? '—'}`;
};

/**
 * The load of the channels (stage 9, part 3): 30 dialogues of WhatsApp and 30 of Instagram, three
 * messages each, all within seconds, on the fake gateways and the scripted model. Each dialogue is
 * answered once, to its own latest message, in its own chat; the pace holds; nothing is left in
 * the queue or failed. A manager takes 5 of them in the middle of the series: the AI says nothing
 * there, and answers the next message once the manager gives it back.
 */
describe('the load of the channels', () => {
  const capture = createLogCapture();
  const channel = new TestChannel();
  const instagram: { conversationId: string; text: string; at: number }[] = [];
  const model = new ScriptedModelClient(
    Array.from(
      { length: 400 },
      () => (request: ModelRequest) => modelText(answer(request.input as ResponseInputItem[])),
    ),
  );
  let app: INestApplicationContext;
  let db: Db;
  let managerId: string;
  let watch: ChannelWatchRow | undefined;
  const phones = Array.from(
    { length: DIALOGUES },
    () => `9970${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`,
  );
  const igs = Array.from({ length: DIALOGUES }, () => `conv-load-${randomUUID()}`);
  const whatsappOf = (index: number) => `W${String(index).padStart(2, '0')}`;
  const instagramOf = (index: number) => `I${String(index).padStart(2, '0')}`;

  /** A message of a customer as the webhook stores it, and its job. */
  const write = async (channelName: 'whatsapp' | 'instagram', index: number, n: number) => {
    const who = channelName === 'whatsapp' ? whatsappOf(index) : instagramOf(index);
    const payload =
      channelName === 'whatsapp'
        ? {
            test: {
              kind: 'message',
              from: 'customer',
              phone: phones[index],
              id: `false_${phones[index]}@c.us_3EB0${randomUUID().replaceAll('-', '').slice(0, 16).toUpperCase()}`,
              text: said(who, n),
              at: new Date().toISOString(),
            },
          }
        : {
            address: `zernio:${igs[index]}`,
            platformMessageId: `mid-${randomUUID()}`,
            text: said(who, n),
            sentAt: Date.now(),
            username: `load.${index}`,
          };
    const [event] = await db
      .insert(channelEvents)
      .values({
        channel: channelName,
        sourceId: `${SOURCE_PREFIX}${randomUUID()}`,
        event: channelName === 'whatsapp' ? 'test' : 'message.received',
        payload,
      })
      .returning({ id: channelEvents.id });
    await app.get(QueueService).enqueue(webhookProcessQueue, { eventId: event!.id });
  };
  const conversationOfPhone = async (phone: string) => {
    const [row] = await db
      .select({ id: conversations.id })
      .from(conversations)
      .innerJoin(customerIdentities, eq(customerIdentities.customerId, conversations.customerId))
      .where(eq(customerIdentities.externalId, phone));
    return row?.id;
  };

  beforeAll(async () => {
    await clearHotelJobs();
    const config = loadConfig({
      NODE_ENV: 'test',
      LOG_LEVEL: 'info',
      DATABASE_URL: inject('databaseUrl'),
      ZERNIO_API_KEY: 'sk-test-0123456789abcdef',
      ZERNIO_WEBHOOK_SECRET: 'whsec-0123456789abcdef',
      ZERNIO_ACCOUNT_ID: '66b2e19d8c3f5a7e9d0b1c2d',
      INSTAGRAM_ALLOWED_USERNAMES: '*',
    });
    const zernio = new ZernioGateway({
      sendText: (conversationId, text) => {
        instagram.push({ conversationId, text, at: Date.now() });
        return Promise.resolve();
      },
      sendImage: () => Promise.resolve(),
    });
    app = await createWorkerApp(config, {
      logDestination: capture.destination,
      queuePollSeconds: 0.5,
      channelGateways: [channel, zernio],
      modelClient: model,
    });
    db = app.get<Db>(DATABASE);
    for (const [key, value] of Object.entries(SETTINGS)) {
      await db
        .insert(settings)
        .values({ key, value })
        .onConflictDoUpdate({ target: settings.key, set: { value } });
    }
    const service = app.get(SettingsService);
    service.invalidate();
    const read = service.get.bind(service);
    vi.spyOn(service, 'get').mockImplementation((key: Parameters<typeof read>[0]) =>
      key === 'whatsapp.sendsPerMinute' ? Promise.resolve(PER_MINUTE) : read(key),
    );
    [watch] = await db.select().from(channelWatch).where(eq(channelWatch.channel, 'whatsapp'));
    await db.delete(channelWatch).where(eq(channelWatch.channel, 'whatsapp'));
    const [manager] = await db
      .insert(managers)
      .values({
        username: `load-${randomUUID().slice(0, 13)}`,
        name: 'Менеджер',
        passwordHash: 'scrypt$placeholder',
        role: 'manager',
      })
      .returning({ id: managers.id });
    managerId = manager!.id;
  });

  afterAll(async () => {
    const customerIds = (
      await db
        .select({ id: customerIdentities.customerId })
        .from(customerIdentities)
        .where(
          inArray(customerIdentities.externalId, [...phones, ...igs.map((id) => `zernio:${id}`)]),
        )
    ).map((row) => row.id);
    if (customerIds.length > 0) {
      await db.execute(
        sql`DELETE FROM pgboss.job WHERE name = ${AI_REPLY_QUEUE} AND singleton_key IN (SELECT id::text FROM conversations WHERE customer_id IN ${customerIds})`,
      );
      // The guard of each lease waits a minute past it: left behind, the guards of these 56 replies
      // come due in the files that run next, and message.send takes one job a poll there — the
      // reply of waha-pipeline waited 15 s behind them and failed.
      await db.execute(
        sql`DELETE FROM pgboss.job WHERE name = ${MESSAGE_SEND_QUEUE} AND state IN ('created', 'retry')
              AND data->>'messageId' IN (SELECT m.id::text FROM messages m
                JOIN conversations c ON c.id = m.conversation_id WHERE c.customer_id IN ${customerIds})`,
      );
      await db.delete(conversations).where(inArray(conversations.customerId, customerIds));
      await db.delete(customers).where(inArray(customers.id, customerIds));
    }
    await db.delete(channelEvents).where(like(channelEvents.sourceId, `${SOURCE_PREFIX}%`));
    await db.delete(settings).where(inArray(settings.key, Object.keys(SETTINGS)));
    await db.delete(managers).where(eq(managers.id, managerId));
    if (watch !== undefined) await db.insert(channelWatch).values(watch);
    vi.restoreAllMocks();
    await app.close();
  });

  it('answers 60 dialogues each once, to its own words, within the pace, the manager’s ones not', async () => {
    const started = Date.now();
    // The first message of every dialogue, then the manager takes five of WhatsApp.
    // Each round of the dialogues at once: a round takes a moment, not a write after a write.
    const round = (n: number) =>
      Promise.all(
        Array.from({ length: DIALOGUES }, (_, index) =>
          Promise.all([write('whatsapp', index, n), write('instagram', index, n)]),
        ),
      );
    await round(1);
    const taken = await vi.waitFor(
      async () => {
        const ids = await Promise.all(
          phones.slice(0, TAKEN).map((phone) => conversationOfPhone(phone)),
        );
        expect(ids.every((id) => id !== undefined)).toBe(true);
        return ids as string[];
      },
      { timeout: 30_000, interval: 200 },
    );
    for (const id of taken) await app.get(ConversationModes).takeOver(id, managerId);
    // The rest of the series, mixed.
    for (let n = 2; n <= SERIES; n += 1) {
      await round(n);
    }
    const expected = 2 * DIALOGUES - TAKEN;
    const sentWhatsApp = () =>
      channel.sent.filter((message) => message.text.startsWith('Ответ на '));
    await vi.waitFor(() => expect(sentWhatsApp().length + instagram.length).toBe(expected), {
      timeout: 240_000,
      interval: 1_000,
    });
    const allSent = Date.now() - started;

    // Each dialogue: one reply, in its own chat, to its own latest message.
    for (let index = 0; index < DIALOGUES; index += 1) {
      const whatsapp = sentWhatsApp().filter((message) => message.numbers[0] === phones[index]);
      expect([whatsappOf(index), whatsapp.map((message) => message.text)]).toEqual([
        whatsappOf(index),
        index < TAKEN ? [] : [`Ответ на ${said(whatsappOf(index), SERIES)}`],
      ]);
      const direct = instagram.filter((message) => message.conversationId === igs[index]);
      expect([instagramOf(index), direct.map((message) => message.text)]).toEqual([
        instagramOf(index),
        [`Ответ на ${said(instagramOf(index), SERIES)}`],
      ]);
    }
    // The pace: no 60 s with more than PER_MINUTE sent, of both channels together.
    const times = [
      ...(await db
        .select({ at: messages.occurredAt })
        .from(messages)
        .where(and(eq(messages.author, 'ai'), eq(messages.status, 'sent')))),
    ]
      .map((row) => row.at.getTime())
      .filter((at) => at >= started)
      .sort((a, b) => a - b);
    for (const [at, time] of times.entries()) {
      const within = times.filter((other) => other >= time && other < time + 60_000).length;
      expect([at, within <= PER_MINUTE]).toEqual([at, true]);
    }

    // The manager gives one back: the AI answers its next message, once. One message: a short
    // silence does.
    await db.update(settings).set({ value: 2 }).where(eq(settings.key, 'pace.silenceSeconds'));
    app.get(SettingsService).invalidate();
    await app.get(ConversationModes).returnToAi(taken[0]!, managerId);
    await write('whatsapp', 0, SERIES + 1);
    await vi.waitFor(
      () =>
        expect(
          sentWhatsApp()
            .filter((message) => message.numbers[0] === phones[0])
            .map((message) => message.text),
        ).toEqual([`Ответ на ${said(whatsappOf(0), SERIES + 1)}`]),
      { timeout: 120_000, interval: 1_000 },
    );

    // Nothing left in the queue, nothing failed, no dead letter.
    await vi.waitFor(
      async () => {
        const { rows } = await db.execute<{ name: string; state: string; n: string }>(
          sql`SELECT name, state, count(*)::text AS n FROM pgboss.job
                WHERE name IN ('webhook.process', 'ai.reply', 'message.send', 'dead-letter')
                  AND created_on >= ${new Date(started).toISOString()}::timestamptz
                  AND state IN ('created', 'retry', 'active', 'failed')
                GROUP BY name, state`,
        );
        // A guard job of a lease waits for its time: it never sends.
        expect(
          rows.filter((row) => !(row.name === 'message.send' && row.state === 'created')),
        ).toEqual([]);
      },
      { timeout: 60_000, interval: 1_000 },
    );
    const failed = await db
      .select({ id: messages.id })
      .from(messages)
      .where(and(eq(messages.author, 'ai'), eq(messages.status, 'failed')));
    expect(failed).toEqual([]);
    process.stdout.write(
      `load: ${2 * DIALOGUES} dialogues, ${2 * DIALOGUES * SERIES + 1} messages in, ${expected + 1} replies, all sent in ${Math.round(allSent / 1000)} s, max ${Math.max(...times.map((time) => times.filter((other) => other >= time && other < time + 60_000).length))} a minute\n`,
    );
  }, 400_000);
});
