import type { INestApplicationContext } from '@nestjs/common';
import { and, eq } from 'drizzle-orm';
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
  messages,
  settings,
  whatsappSession,
} from '../src/db/schema.js';
import { ensureQueuesAt } from '../src/queue/pg-boss.js';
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
 * a session that does not work holds the outgoing messages of its own number only. A database of
 * its own, with every migration (the keys of 0118 too).
 */
describe('two numbers of WhatsApp in the worker', () => {
  const capture = createLogCapture();
  const waha = new FakeWahaServer();
  let app: INestApplicationContext;
  let db: Db;
  let databaseName: string;

  /** Stores an event of a number's session as the webhook does, with its job. */
  const deliver = async (envelope: ReturnType<typeof messageAny>, account: AccountId) => {
    const kept: Record<string, unknown> = { ...envelope, session: SESSIONS[account] };
    delete kept['me'];
    delete kept['environment'];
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
    const database = await createDatabase(inject('adminUrl'), 'amin_migrate');
    databaseName = database.name;
    await runMigrations(database.url);
    await ensureQueuesAt(database.url);
    const base = await waha.start();
    app = await createWorkerApp(
      loadConfig({
        NODE_ENV: 'test',
        LOG_LEVEL: 'debug',
        DATABASE_URL: database.url,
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
    await app.close();
    await waha.stop();
    await dropDatabase(inject('adminUrl'), databaseName);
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
  let url: string;
  let client: pg.Client;

  beforeAll(async () => {
    const database = await createDatabase(inject('adminUrl'), 'amin_migrate');
    name = database.name;
    url = database.url;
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

    // To the schema of that release: every migration before the keys of 0118.
    const release = await migrationsUpTo('0117_priority_hotel_photos');
    try {
      const done = await runMigrations(database.url, { migrationsFolder: release.folder });
      expect(done.applied).toBeGreaterThan(0);
    } finally {
      await release.remove();
    }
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

  it('keeps the keys the release before writes by, and adds the keys with the number beside them', async () => {
    const { rows } = await client.query<{ name: string }>(
      `SELECT indexname AS name FROM pg_indexes WHERE schemaname = 'public' AND tablename IN
        ('channel_events', 'channel_watch', 'conversations', 'messages', 'whatsapp_contacts')`,
    );
    expect(rows.map((row) => row.name)).toEqual(
      expect.arrayContaining([
        'channel_events_channel_source_id_key',
        'conversations_customer_id_channel_key',
        'messages_channel_external_id_key',
        'whatsapp_contacts_lid_key',
        'channel_events_channel_account_source_id_key',
        'conversations_customer_id_channel_account_key',
        'messages_channel_account_external_id_key',
        'channel_watch_channel_account_key',
        'whatsapp_contacts_account_number_key',
        'whatsapp_contacts_account_lid_key',
      ]),
    );
    const { rows: keys } = await client.query<{ table: string; columns: string[] }>(
      `SELECT c.conrelid::regclass::text AS table,
          array_agg(a.attname::text ORDER BY array_position(c.conkey, a.attnum)) AS columns
        FROM pg_constraint c JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY (c.conkey)
        WHERE c.contype = 'p' AND c.conrelid::regclass::text IN ('channel_watch', 'whatsapp_contacts')
        GROUP BY 1 ORDER BY 1`,
    );
    expect(keys).toEqual([
      { table: 'channel_watch', columns: ['channel'] },
      { table: 'whatsapp_contacts', columns: ['number'] },
    ]);
  });

  /**
   * Every ON CONFLICT of the release before (main before part 54) in the tables migration 0100
   * changed, as its code writes it: channel-event-store.ts and whatsapp-reconcile.ts (events),
   * conversations-store.ts (a message, a conversation), channel-watch.ts (a restriction, the
   * watchdog), whatsapp-contacts.ts (a contact). It runs during the deploy, and stays if the new
   * release is refused.
   */
  it('lets the release before write on the new schema, each row the first number’s', async () => {
    const customer = (await client.query<{ id: string }>(`SELECT id FROM customers LIMIT 1`))
      .rows[0]!.id;
    const conversation = (await client.query<{ id: string }>(`SELECT id FROM conversations`))
      .rows[0]!.id;

    const event = (sourceId: string) =>
      client.query(
        `INSERT INTO channel_events (channel, source_id, event, payload)
          VALUES ('whatsapp', $1, 'message.any', '{}')
          ON CONFLICT (channel, source_id) DO NOTHING RETURNING id`,
        [sourceId],
      );
    expect((await event('evt_old')).rowCount).toBe(0);
    expect((await event('evt_new')).rowCount).toBe(1);
    expect((await event('reconcile:ABC2')).rowCount).toBe(1);

    const message = (externalId: string) =>
      client.query<{ account: number }>(
        `INSERT INTO messages (conversation_id, channel, direction, author, type, text,
          external_id, status, occurred_at, reply_to_id) VALUES ($1, 'whatsapp', 'in', 'customer',
          'text', 'Ещё', $2, 'received', now(), NULL)
          ON CONFLICT (channel, external_id) DO NOTHING RETURNING account`,
        [conversation, externalId],
      );
    expect((await message('ABC1')).rowCount).toBe(0);
    expect((await message('ABC2')).rows).toEqual([{ account: 1 }]);

    const newConversation = (customerId: string) =>
      client.query(
        `INSERT INTO conversations (customer_id, channel, mode, preexisting)
          VALUES ($1, 'whatsapp', 'ai', false)
          ON CONFLICT (customer_id, channel) DO NOTHING RETURNING id`,
        [customerId],
      );
    expect((await newConversation(customer)).rowCount).toBe(0);
    const other = (
      await client.query<{ id: string }>(
        `INSERT INTO customers (phone) VALUES ('996700111333') RETURNING id`,
      )
    ).rows[0]!.id;
    expect((await newConversation(other)).rowCount).toBe(1);

    await client.query(
      `INSERT INTO channel_watch (channel, session, session_since, restriction, restricted_until,
          checked_at)
        VALUES ('whatsapp', 'WORKING', now(), 'timelock', now() + interval '1 hour', now())
        ON CONFLICT (channel) DO UPDATE SET restriction = 'timelock',
          restricted_until = greatest(case when channel_watch.restricted_until > now()
            then channel_watch.restricted_until end, now() + interval '1 hour')`,
    );
    await client.query(
      `INSERT INTO channel_watch (channel, session, session_since, restriction, restricted_until,
          restarted_at, restart_reason, restarts_in_row, checked_at)
        VALUES ('whatsapp', 'STOPPED', now(), NULL, NULL, now(), 'session', 1, now())
        ON CONFLICT (channel) DO UPDATE SET session = 'STOPPED', session_since = now(),
          restriction = NULL, restricted_until = NULL, restarted_at = now(),
          restart_reason = 'session', restarts_in_row = 1, checked_at = now()`,
    );
    expect(
      (await client.query(`SELECT channel, account, session, restart_reason FROM channel_watch`))
        .rows,
    ).toEqual([{ channel: 'whatsapp', account: 1, session: 'STOPPED', restart_reason: 'session' }]);

    await client.query(
      `INSERT INTO whatsapp_contacts (number, lid, preexisting, checked_at)
        VALUES ('996700111222', '123456789012346', true, now())
        ON CONFLICT (number) DO UPDATE SET lid = '123456789012346', preexisting = true,
          checked_at = now()`,
    );
    expect(
      (await client.query(`SELECT account, number, lid, preexisting FROM whatsapp_contacts`)).rows,
    ).toEqual([{ account: 1, number: '996700111222', lid: '123456789012346', preexisting: true }]);
  });

  it('lets the new code write by the keys with the number on the same schema', async () => {
    const conversation = (
      await client.query<{ id: string }>(`SELECT id FROM conversations LIMIT 1`)
    ).rows[0]!.id;
    for (const sql of [
      `INSERT INTO channel_events (channel, account, source_id, event, payload)
        VALUES ('whatsapp', 1, 'evt_old', 'message.any', '{}')
        ON CONFLICT (channel, account, source_id) DO NOTHING`,
      `INSERT INTO channel_watch (channel, account, session, session_since, checked_at)
        VALUES ('whatsapp', 1, 'WORKING', now(), now())
        ON CONFLICT (channel, account) DO UPDATE SET session = 'WORKING'`,
      `INSERT INTO whatsapp_contacts (account, number, lid, preexisting)
        VALUES (1, '996700111222', '123456789012346', false)
        ON CONFLICT (account, number) DO UPDATE SET preexisting = false`,
      `INSERT INTO conversations (customer_id, channel, account, mode)
        SELECT customer_id, 'whatsapp', 1, 'ai' FROM conversations LIMIT 1
        ON CONFLICT (customer_id, channel, account) DO NOTHING`,
    ]) {
      await client.query(sql);
    }
    const { rowCount } = await client.query(
      `INSERT INTO messages (conversation_id, channel, account, direction, author, type, text,
        external_id, status, occurred_at) VALUES ($1, 'whatsapp', 1, 'in', 'customer', 'text',
        'Привет', 'ABC1', 'received', now())
        ON CONFLICT (channel, account, external_id) DO NOTHING`,
      [conversation],
    );
    expect(rowCount).toBe(0);
    expect((await client.query(`SELECT session FROM channel_watch`)).rows).toEqual([
      { session: 'WORKING' },
    ]);
  });

  it('after migration 0118: the old keys gone, one id of a message in both numbers, once in each', async () => {
    // 0118 and the migrations after it (0119, stage 10 part 69; 0120, part 70; 0121, part 71; 0122, part 72; 0123, part 90; 0124, part 92; 0125, part 93; 0126, part 95; 0127, part 97; 0128, part 98; 0129, 0130, part 99; 0131, part 104; 0132, part 106; 0133, part 107; 0134, part 110).
    expect(await runMigrations(url)).toEqual({ applied: 17 });
    const { rows: old } = await client.query(
      `SELECT indexname FROM pg_indexes WHERE indexname IN ('channel_events_channel_source_id_key',
        'conversations_customer_id_channel_key', 'messages_channel_external_id_key',
        'whatsapp_contacts_lid_key', 'channel_watch_channel_account_key',
        'whatsapp_contacts_account_number_key')`,
    );
    expect(old).toEqual([]);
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
    await client.query(`INSERT INTO channel_watch (channel, account, session, session_since,
      checked_at) VALUES ('whatsapp', 2, 'WORKING', now(), now())`);
    await client.query(`INSERT INTO whatsapp_contacts (account, number, lid, preexisting)
      VALUES (2, '996700111222', '123456789012346', false)`);
  });
});
