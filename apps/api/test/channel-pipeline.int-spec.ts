import { randomUUID } from 'node:crypto';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { INestApplicationContext } from '@nestjs/common';
import { eq, inArray, like } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, inject, it, vi } from 'vitest';
import { OutgoingMessages } from '../src/channels/outgoing-messages.js';
import { loadConfig } from '../src/config/config.js';
import { ContactPolicy } from '../src/conversations/contact-policy.js';
import type { Db } from '../src/db/client.js';
import { DATABASE, DATABASE_POOL } from '../src/db/database.module.js';
import {
  attachments,
  channelEvents,
  conversations,
  customerIdentities,
  customers,
  messages,
  settings,
} from '../src/db/schema.js';
import { QueueService } from '../src/queue/queue.module.js';
import { webhookProcessQueue } from '../src/queue/queues.js';
import { createWorkerApp } from '../src/worker/create-worker-app.js';
import { createLogCapture } from './support/log-capture.js';
import { TestChannel } from './support/test-channel.js';
import { settingsStub } from './support/worker-test-module.js';

/** A number of this file: tests of other files never list it. */
const PHONE = `9967${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`;
const TEXT = 'Пришлю фото паспорта';
const REPLY = 'Спасибо, получили';
const SOURCE_PREFIX = 'test-pipeline-';
const PHOTO = Buffer.from('the photo of a passport page');

/** The worker with the test channel: events in, files stored, replies out, through the queue. */
describe('the channel pipeline in the worker', () => {
  const capture = createLogCapture();
  const channel = new TestChannel();
  let app: INestApplicationContext;
  let db: Db;
  let mediaDir: string;

  beforeAll(async () => {
    mediaDir = await mkdtemp(join(tmpdir(), 'amin-pipeline-'));
    const config = loadConfig({
      NODE_ENV: 'test',
      LOG_LEVEL: 'debug',
      DATABASE_URL: inject('databaseUrl'),
      MEDIA_DIR: mediaDir,
    });
    app = await createWorkerApp(config, {
      logDestination: capture.destination,
      queuePollSeconds: 0.5,
      channelGateways: [channel],
    });
    db = app.get<Db>(DATABASE);
    await db
      .insert(settings)
      .values({ key: 'whatsapp.allowedNumbers', value: [PHONE] })
      .onConflictDoUpdate({ target: settings.key, set: { value: [PHONE] } });
  });

  afterAll(async () => {
    const customerIds = (
      await db
        .select({ id: customerIdentities.customerId })
        .from(customerIdentities)
        .where(eq(customerIdentities.externalId, PHONE))
    ).map((row) => row.id);
    if (customerIds.length > 0) {
      await db.delete(conversations).where(inArray(conversations.customerId, customerIds));
      await db.delete(customers).where(inArray(customers.id, customerIds));
    }
    await db.delete(channelEvents).where(like(channelEvents.sourceId, `${SOURCE_PREFIX}%`));
    await db.delete(settings).where(eq(settings.key, 'whatsapp.allowedNumbers'));
    await db.delete(settings).where(eq(settings.key, 'ai.enabled'));
    await app.close();
    await rm(mediaDir, { recursive: true, force: true });
  });

  it('reads an event into a message and stores its file', async () => {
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
            text: TEXT,
            at: new Date().toISOString(),
            files: [{ mimeType: 'image/jpeg' }],
          },
        },
      })
      .returning({ id: channelEvents.id });
    channel.files.set(`${event!.id}:0`, PHOTO);

    // As the webhook does it: the event's job, after the event.
    await app.get(QueueService).enqueue(webhookProcessQueue, { eventId: event!.id });

    const file = await vi.waitFor(
      async () => {
        const [row] = await db
          .select({ status: attachments.status, storageKey: attachments.storageKey })
          .from(attachments)
          .innerJoin(messages, eq(messages.id, attachments.messageId))
          .where(eq(messages.externalId, id));
        expect(row?.status).toBe('stored');
        return row!;
      },
      { timeout: 10_000, interval: 200 },
    );
    expect(await readFile(join(mediaDir, file.storageKey!))).toEqual(PHOTO);
    const [stored] = await db
      .select({ processedAt: channelEvents.processedAt })
      .from(channelEvents)
      .where(eq(channelEvents.id, event!.id));
    expect(stored!.processedAt).toBeInstanceOf(Date);
  });

  it('sends a reply put in the queue, once, after showing typing', async () => {
    const [conversation] = await db
      .select({ id: conversations.id })
      .from(conversations)
      .innerJoin(customerIdentities, eq(customerIdentities.customerId, conversations.customerId))
      .where(eq(customerIdentities.externalId, PHONE));

    // message.send reads «AI отвечает клиентам» as stored (stage 10, part 85): the AI is on.
    await db
      .insert(settings)
      .values({ key: 'ai.enabled', value: true })
      .onConflictDoUpdate({ target: settings.key, set: { value: true } });
    const outcome = await new OutgoingMessages(
      app.get(DATABASE_POOL),
      app.get(ContactPolicy),
      app.get(QueueService),
      settingsStub({ 'ai.enabled': true }),
    ).queueReply({ conversationId: conversation!.id, author: 'ai', text: REPLY });

    expect(outcome.outcome).toBe('queued');
    const messageId = (outcome as { messageId: string }).messageId;
    await vi.waitFor(
      async () => {
        const [row] = await db
          .select({ status: messages.status })
          .from(messages)
          .where(eq(messages.id, messageId));
        expect(row?.status).toBe('sent');
      },
      { timeout: 10_000, interval: 200 },
    );
    expect(channel.sent.filter((message) => message.messageId === messageId)).toHaveLength(1);
    // Typing first, then the reply after the pause of typing, by a job of its own.
    expect(channel.prepared.filter((message) => message.messageId === messageId)).toHaveLength(1);
  });

  it('logs ids and outcomes, never the number or a text', async () => {
    await vi.waitFor(() =>
      expect(capture.entries().some((entry) => entry['msg'] === 'message sent')).toBe(true),
    );
    const jobs = capture
      .entries()
      .filter((entry) => entry['msg'] === 'job completed')
      .map((entry) => entry['queue']);
    expect(jobs).toEqual(
      expect.arrayContaining(['webhook.process', 'media.fetch', 'message.send']),
    );
    const written = capture.text();
    for (const secret of [PHONE, TEXT, REPLY]) expect(written).not.toContain(secret);
  });
});
