import type { INestApplicationContext } from '@nestjs/common';
import { and, eq, inArray } from 'drizzle-orm';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it, vi } from 'vitest';
import { holdOf } from '../src/channels/channel-watch.js';
import { OutgoingMessages } from '../src/channels/outgoing-messages.js';
import { loadConfig } from '../src/config/config.js';
import { ContactPolicy } from '../src/conversations/contact-policy.js';
import type { Db } from '../src/db/client.js';
import { DATABASE, DATABASE_POOL } from '../src/db/database.module.js';
import { runMigrations } from '../src/db/migrate.js';
import {
  type AccountId,
  channelEvents,
  channelWatch,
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
import { createDatabase, dropDatabase } from './support/db-admin.js';
import { FakeWahaServer } from './support/fake-waha-server.js';
import { createLogCapture } from './support/log-capture.js';
import { migrationsUpTo } from './support/migrations.js';
import { messageAny, messageIdOf, sessionStatus } from './support/waha-events.js';
import { settingsStub } from './support/worker-test-module.js';

const API_KEY = 'test-waha-api-key-0123456789abcdef01234';
const PHONE = `9967${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`;
const CHAT = `${PHONE}@c.us`;
const SESSIONS: Record<AccountId, string> = { 1: 'default', 2: 'second' };

/**
 * Two numbers of WhatsApp (stage 10, part 54) in the worker, through one fake WAHA with two
 * sessions: a message to the second number makes the second number's conversation and its reply
 * goes through the second session; one customer on both numbers is one card and two conversations;
 * a session that does not work holds the outgoing messages of its own number only.
 */
describe('two numbers of WhatsApp in the worker', () => {
  const capture = createLogCapture();
  const waha = new FakeWahaServer();
  let app: INestApplicationContext;
  let db: Db;
  const sourceIds: string[] = [];

  /** Stores an event of a number's session as the webhook does, with its job. */
  const deliver = async (
    envelope: ReturnType<typeof messageAny> | ReturnType<typeof sessionStatus>,
    account: AccountId,
  ) => {
    const kept: Record<string, unknown> = { ...envelope, session: SESSIONS[account] };
    delete kept['me'];
    delete kept['environment'];
    sourceIds.push(envelope.id);
    const [event] = await db
      .insert(channelEvents)
      .values({
        channel: 'whatsapp',
        account,
        sourceId: envelope.id,
        event: envelope.event,
        payload: kept,
      })
      .returning({ id: channelEvents.id });
    await app.get(QueueService).enqueue(webhookProcessQueue, { eventId: event!.id });
  };

  const conversationOf = async (account: AccountId) =>
    vi.waitFor(
      async () => {
        const [row] = await db
          .select({ id: conversations.id, customerId: conversations.customerId })
          .from(conversations)
          .innerJoin(
            customerIdentities,
            eq(customerIdentities.customerId, conversations.customerId),
          )
          .where(and(eq(customerIdentities.externalId, PHONE), eq(conversations.account, account)));
        expect(row).toBeDefined();
        return row!;
      },
      { timeout: 10_000, interval: 200 },
    );

  beforeAll(async () => {
    const base = await waha.start();
    app = await createWorkerApp(
      loadConfig({
        NODE_ENV: 'test',
        LOG_LEVEL: 'debug',
        DATABASE_URL: inject('databaseUrl'),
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
    for (const session of Object.values(SESSIONS)) {
      waha.on(`GET /api/sessions/${session}`, { json: { name: session, status: 'WORKING' } });
      waha.on(`GET /api/${session}/lids/pn/${CHAT}`, { status: 404, json: {} });
      waha.on(`GET /api/${session}/chats/${CHAT}/messages`, { json: [] });
      waha.on(`GET /api/${session}/new-message-id`, { json: { id: messageIdOf() } });
      waha.on(`POST /api/${session}/presence`, { status: 201, json: {} });
    }
    for (const route of ['sendSeen', 'startTyping', 'stopTyping']) {
      waha.on(`POST /api/${route}`, { status: 201, json: {} });
    }
    waha.on('POST /api/sendText', { status: 201, json: {} });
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
    await db.delete(whatsappContacts).where(eq(whatsappContacts.number, PHONE));
    await db.delete(whatsappSession).where(inArray(whatsappSession.name, Object.values(SESSIONS)));
    await db.delete(channelWatch).where(eq(channelWatch.channel, 'whatsapp'));
    await app.close();
    await waha.stop();
  });

  it('stores a message to the second number in the second number’s conversation', async () => {
    await deliver(sessionStatus('WORKING'), 2);
    await vi.waitFor(
      async () => {
        const rows = await db
          .select()
          .from(whatsappSession)
          .where(eq(whatsappSession.name, 'second'));
        expect(rows).toHaveLength(1);
      },
      { timeout: 10_000, interval: 200 },
    );
    const id = messageIdOf();
    await deliver(messageAny({ chat: CHAT, id, body: 'Здравствуйте, второй номер' }), 2);

    const conversation = await conversationOf(2);
    const [message] = await db.select().from(messages).where(eq(messages.externalId, id));
    expect(message).toMatchObject({ conversationId: conversation.id, account: 2 });
  });

  it('keeps one customer with two conversations when the customer writes to both numbers', async () => {
    await deliver(sessionStatus('WORKING'), 1);
    await vi.waitFor(
      async () => {
        const rows = await db
          .select()
          .from(whatsappSession)
          .where(eq(whatsappSession.name, 'default'));
        expect(rows).toHaveLength(1);
      },
      { timeout: 10_000, interval: 200 },
    );
    await deliver(messageAny({ chat: CHAT, id: messageIdOf(), body: 'А это первый номер' }), 1);

    const first = await conversationOf(1);
    const second = await conversationOf(2);
    expect(first.id).not.toBe(second.id);
    expect(first.customerId).toBe(second.customerId);
  });

  it('sends the reply of the second number’s conversation through the second session', async () => {
    const conversation = await conversationOf(2);
    const before = waha.requests.length;

    const outcome = await new OutgoingMessages(
      app.get(DATABASE_POOL),
      app.get(ContactPolicy),
      app.get(QueueService),
      settingsStub({ 'ai.enabled': true }),
    ).queueReply({ conversationId: conversation.id, author: 'ai', text: 'Ответ со второго' });
    const messageId = (outcome as { messageId: string }).messageId;

    await vi.waitFor(
      async () => {
        const [row] = await db
          .select({ status: messages.status, account: messages.account })
          .from(messages)
          .where(eq(messages.id, messageId));
        expect(row).toEqual({ status: 'sent', account: 2 });
      },
      { timeout: 14_000, interval: 200 },
    );
    const calls = waha.requests.slice(before);
    expect(calls.some((call) => call.url === '/api/second/new-message-id')).toBe(true);
    expect(calls.some((call) => call.url === '/api/default/new-message-id')).toBe(false);
    const sent = calls.find((call) => call.url === '/api/sendText');
    expect(sent?.body).toMatchObject({ session: 'second', chatId: CHAT });
  }, 20_000);

  it('holds the outgoing messages of a number whose session does not work, not the other’s', async () => {
    const first = await conversationOf(1);
    const second = await conversationOf(2);
    const now = new Date();
    for (const [account, session] of [
      [1, 'WORKING'],
      [2, 'STOPPED'],
    ] as const) {
      await db
        .insert(channelWatch)
        .values({ channel: 'whatsapp', account, session, sessionSince: now, checkedAt: now })
        .onConflictDoUpdate({
          target: [channelWatch.channel, channelWatch.account],
          set: { session, sessionSince: now, checkedAt: now },
        });
    }

    const holds = await db.transaction(async (tx) => ({
      first: await holdOf(tx, 'whatsapp', first.id, now),
      second: await holdOf(tx, 'whatsapp', second.id, now),
    }));

    expect(holds).toEqual({ first: null, second: 'session' });
  });

  it('writes neither the number nor the key to the log', () => {
    const written = capture.text();
    for (const secret of [PHONE, API_KEY]) expect(written).not.toContain(secret);
  });
});

/**
 * Migration 0100 over a database that stands as before it: every row of WhatsApp is the first
 * number's, the session `default` keeps its moment of connection, and the second number is there,
 * not added.
 */
describe('migration 0100: two numbers of WhatsApp', () => {
  let name: string;
  let client: pg.Client;

  beforeAll(async () => {
    const database = await createDatabase(inject('adminUrl'), 'amin_migrate');
    name = database.name;
    const before = await migrationsUpTo('0096_sales_no_other_dates');
    try {
      await runMigrations(database.url, { migrationsFolder: before.folder });
    } finally {
      await before.remove();
    }
    client = new pg.Client({ connectionString: database.url });
    await client.connect();
    const customer = (
      await client.query<{ id: string }>(`INSERT INTO customers (phone) VALUES ('996700111222')
        RETURNING id`)
    ).rows[0]!.id;
    const conversation = (
      await client.query<{ id: string }>(
        `INSERT INTO conversations (customer_id, channel, mode) VALUES ($1, 'whatsapp', 'ai')
          RETURNING id`,
        [customer],
      )
    ).rows[0]!.id;
    await client.query(
      `INSERT INTO messages (conversation_id, channel, direction, author, type, text, external_id,
        status, occurred_at) VALUES ($1, 'whatsapp', 'in', 'customer', 'text', 'Привет', 'ABC1',
        'received', now())`,
      [conversation],
    );
    await client.query(`INSERT INTO channel_events (channel, source_id, event, payload)
      VALUES ('whatsapp', 'evt_old', 'message.any', '{}')`);
    await client.query(`INSERT INTO channel_watch (channel, session, session_since, checked_at)
      VALUES ('whatsapp', 'WORKING', now(), now())`);
    await client.query(`INSERT INTO whatsapp_contacts (number, lid, preexisting)
      VALUES ('996700111222', '123456789012345', false)`);
    await client.query(`INSERT INTO whatsapp_session (name, connected_at)
      VALUES ('default', '2026-10-12T10:00:00Z')`);

    expect(await runMigrations(database.url)).toMatchObject({ applied: expect.any(Number) });
  });

  afterAll(async () => {
    await client.end();
    await dropDatabase(inject('adminUrl'), name);
  });

  it('gives every row there was to the first number', async () => {
    for (const table of [
      'conversations',
      'messages',
      'channel_events',
      'channel_watch',
      'whatsapp_contacts',
    ]) {
      const { rows } = await client.query<{ account: number }>(
        `SELECT DISTINCT account FROM ${table}`,
      );
      expect(rows, table).toEqual([{ account: 1 }]);
    }
    const { rows: sessions } = await client.query(`SELECT name FROM whatsapp_session`);
    expect(sessions).toEqual([{ name: 'default' }]);
  });

  it('writes the two numbers, the first with the session `default`, the second not added', async () => {
    const { rows } = await client.query(
      `SELECT id, session, name, ai_enabled, added_at IS NOT NULL AS added
        FROM whatsapp_accounts ORDER BY id`,
    );
    expect(rows).toEqual([
      { id: 1, session: 'default', name: 'Основной', ai_enabled: true, added: true },
      { id: 2, session: 'second', name: 'Второй', ai_enabled: true, added: false },
    ]);
  });

  it('lets one id of a message be in both numbers, once in each, the number taken from the conversation', async () => {
    const customer = (await client.query<{ id: string }>(`SELECT id FROM customers LIMIT 1`))
      .rows[0]!.id;
    const second = (
      await client.query<{ id: string }>(
        `INSERT INTO conversations (customer_id, channel, account, mode)
          VALUES ($1, 'whatsapp', 2, 'ai') RETURNING id`,
        [customer],
      )
    ).rows[0]!.id;
    const insert = () =>
      client.query<{ account: number }>(
        `INSERT INTO messages (conversation_id, channel, direction, author, type, text,
          external_id, status, occurred_at) VALUES ($1, 'whatsapp', 'in', 'customer', 'text',
          'Привет', 'ABC1', 'received', now()) RETURNING account`,
        [second],
      );
    expect((await insert()).rows).toEqual([{ account: 2 }]);
    await expect(insert()).rejects.toThrow(/messages_channel_account_external_id_key/);
  });
});
