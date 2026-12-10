import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { INestApplicationContext } from '@nestjs/common';
import { eq, inArray } from 'drizzle-orm';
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
  whatsappContacts,
  whatsappSession,
} from '../src/db/schema.js';
import { QueueService } from '../src/queue/queue.module.js';
import { webhookProcessQueue } from '../src/queue/queues.js';
import { createWorkerApp } from '../src/worker/create-worker-app.js';
import { FakeWahaServer } from './support/fake-waha-server.js';
import { createLogCapture } from './support/log-capture.js';
import { messageAny, messageIdOf, sessionStatus } from './support/waha-events.js';
import { settingsStub } from './support/worker-test-module.js';

const API_KEY = 'test-waha-api-key-0123456789abcdef01234';
const PHONE = `9968${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`;
const CHAT = `${PHONE}@c.us`;
const LID = `33${String(Math.floor(Math.random() * 1e13)).padStart(13, '0')}`;
const TEXT = 'Вот фото паспорта';
const REPLY = 'Спасибо, получили';
const PHOTO = Buffer.from('the photo of a passport page');
const SENT_ID = messageIdOf();

/** The worker with WhatsApp through a fake WAHA: an event in, its file stored, a reply out. */
describe('WhatsApp through WAHA in the worker', () => {
  const capture = createLogCapture();
  const waha = new FakeWahaServer();
  let app: INestApplicationContext;
  let db: Db;
  let mediaDir: string;
  let base: string;
  const sourceIds: string[] = [];

  /** Stores an event as the webhook does, with its job. */
  const deliver = async (envelope: ReturnType<typeof messageAny>) => {
    const kept: Record<string, unknown> = { ...envelope };
    delete kept['me'];
    delete kept['environment'];
    sourceIds.push(envelope.id);
    const [event] = await db
      .insert(channelEvents)
      .values({ channel: 'whatsapp', sourceId: envelope.id, event: envelope.event, payload: kept })
      .returning({ id: channelEvents.id });
    await app.get(QueueService).enqueue(webhookProcessQueue, { eventId: event!.id });
    return event!.id;
  };

  beforeAll(async () => {
    base = await waha.start();
    mediaDir = await mkdtemp(join(tmpdir(), 'amin-waha-'));
    app = await createWorkerApp(
      loadConfig({
        NODE_ENV: 'test',
        LOG_LEVEL: 'debug',
        DATABASE_URL: inject('databaseUrl'),
        MEDIA_DIR: mediaDir,
        WAHA_URL: base,
        WAHA_API_KEY: API_KEY,
      }),
      { logDestination: capture.destination, queuePollSeconds: 0.5 },
    );
    db = app.get<Db>(DATABASE);
    await db
      .insert(settings)
      .values({ key: 'whatsapp.allowedNumbers', value: [PHONE] })
      .onConflictDoUpdate({ target: settings.key, set: { value: [PHONE] } });
    waha.on('GET /api/sessions/default', { json: { name: 'default', status: 'WORKING' } });
    waha.on(`GET /api/default/lids/pn/${CHAT}`, { json: { lid: `${LID}@lid`, pn: CHAT } });
    waha.on(`GET /api/default/chats/${CHAT}/messages`, { json: [] });
    waha.on(`GET /api/default/chats/${LID}@lid/messages`, { json: [] });
    waha.on('GET /api/default/new-message-id', { json: { id: SENT_ID } });
    for (const route of ['sendSeen', 'startTyping', 'stopTyping']) {
      waha.on(`POST /api/${route}`, { status: 201, json: {} });
    }
    waha.on('POST /api/sendText', { status: 201, json: { id: `true_${CHAT}_${SENT_ID}` } });
    waha.on('POST /api/default/presence', { status: 201, json: {} });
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
    await db.delete(channelEvents).where(inArray(channelEvents.sourceId, sourceIds));
    await db.delete(settings).where(eq(settings.key, 'whatsapp.allowedNumbers'));
    await db.delete(settings).where(eq(settings.key, 'ai.enabled'));
    await db.delete(whatsappContacts).where(eq(whatsappContacts.number, PHONE));
    await db.delete(whatsappSession).where(eq(whatsappSession.name, 'default'));
    await app.close();
    await waha.stop();
    await rm(mediaDir, { recursive: true, force: true });
  });

  it('keeps the moment the session works and learns the LID of the listed number', async () => {
    await deliver(sessionStatus('WORKING'));

    await vi.waitFor(
      async () => {
        const [row] = await db
          .select()
          .from(whatsappContacts)
          .where(eq(whatsappContacts.number, PHONE));
        expect(row).toMatchObject({ lid: LID, preexisting: false });
      },
      { timeout: 10_000, interval: 200 },
    );
    const [session] = await db.select().from(whatsappSession);
    expect(session!.connectedAt).toBeInstanceOf(Date);
  });

  it('stores a message with its file, asked of WAHA by the chat and the id', async () => {
    const id = messageIdOf();
    const serialized = `false_${CHAT}_${id}`;
    waha.on(`GET /api/default/chats/${CHAT}/messages/${serialized}`, {
      json: {
        id: serialized,
        hasMedia: true,
        media: { url: `${base}/api/files/default/${id}.jpeg`, mimetype: 'image/jpeg' },
      },
    });
    waha.on(`GET /api/files/default/${id}.jpeg`, { raw: PHOTO, contentType: 'image/jpeg' });

    await deliver(messageAny({ chat: CHAT, id, body: TEXT, media: { mimetype: 'image/jpeg' } }));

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
    const [message] = await db.select().from(messages).where(eq(messages.externalId, id));
    expect(message).toMatchObject({ type: 'image', text: TEXT });
  });

  it('answers in the order of a person: read, typing, the pause, the reply, offline', async () => {
    const [conversation] = await db
      .select({ id: conversations.id })
      .from(conversations)
      .innerJoin(customerIdentities, eq(customerIdentities.customerId, conversations.customerId))
      .where(eq(customerIdentities.externalId, PHONE));
    const before = waha.requests.length;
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

    const messageId = (outcome as { messageId: string }).messageId;
    await vi.waitFor(
      async () => {
        const [row] = await db
          .select({ status: messages.status })
          .from(messages)
          .where(eq(messages.id, messageId));
        expect(row?.status).toBe('sent');
      },
      { timeout: 14_000, interval: 200 },
    );
    // The scheduled whatsapp.contacts job may ask WAHA about the session, the LIDs and the profile
    // meanwhile: only the calls of the reply are compared here.
    const calls = waha.requests
      .slice(before)
      .filter(
        (call) => !/^\/api\/(sessions\/|default\/lids\/|default\/chats\/|contacts)/.test(call.url),
      );
    expect(calls.map((call) => `${call.method} ${call.url}`)).toEqual([
      'GET /api/default/new-message-id',
      'POST /api/sendSeen',
      'POST /api/startTyping',
      'POST /api/stopTyping',
      'POST /api/sendText',
      'POST /api/default/presence',
    ]);
    expect(calls.find((call) => call.url === '/api/sendText')!.body).toEqual({
      session: 'default',
      chatId: CHAT,
      text: REPLY,
      id: SENT_ID,
    });
    expect(calls.every((call) => call.apiKey === API_KEY)).toBe(true);
    const [sent] = await db.select().from(messages).where(eq(messages.id, messageId));
    expect(sent!.externalId).toBe(SENT_ID);
  }, 20_000);

  it('writes neither the number, nor a text, nor the key to the log', () => {
    const written = capture.text();
    for (const secret of [PHONE, LID, TEXT, REPLY, API_KEY]) {
      expect(written).not.toContain(secret);
    }
  });
});
