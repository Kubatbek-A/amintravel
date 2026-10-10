import { eq, inArray, like, sql } from 'drizzle-orm';
import type { PinoLogger } from 'nestjs-pino';
import type pg from 'pg';
import type { INestApplicationContext } from '@nestjs/common';
import { afterAll, afterEach, beforeAll, describe, expect, inject, it, vi } from 'vitest';
import { ChannelWatch } from '../src/channels/channel-watch.js';
import type { WahaClient } from '../src/channels/whatsapp/waha-client.js';
import { WahaEventReader } from '../src/channels/whatsapp/waha-events.js';
import { WhatsAppContacts } from '../src/channels/whatsapp/whatsapp-contacts.js';
import {
  RECONCILE_MARGIN_MS,
  RECONCILE_SOURCE_PREFIX,
  WhatsAppReconciler,
} from '../src/channels/whatsapp/whatsapp-reconcile.js';
import { loadConfig } from '../src/config/config.js';
import { createDb, createPool, type Db } from '../src/db/client.js';
import {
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
import { createBoss } from '../src/queue/pg-boss.js';
import { QueueService } from '../src/queue/queue.module.js';
import { CHANNEL_JOB_KEY, channelReconcileQueue } from '../src/queue/queues.js';
import { SettingsService } from '../src/settings/settings.service.js';
import { createWorkerApp } from '../src/worker/create-worker-app.js';
import { FakeWahaServer } from './support/fake-waha-server.js';
import { messageIdOf, wamessage } from './support/waha-events.js';

const tail = () => String(Math.floor(Math.random() * 1e8)).padStart(8, '0');
const numberOf = () => `9968${tail()}`;
const lidOf = () => `77${tail()}${tail()}`.slice(0, 15);
const MINUTE = 60_000;
const TEXT = 'Добрый день, есть туры в Турцию?';

/** WAHA as the reconcile sees it: a session's state, and the messages of each chat it knows. */
function fakeWaha(options: {
  /** A state of WAHA's session, or `down`: WAHA does not answer. */
  status?: string;
  chats?: Record<string, unknown[]>;
  failing?: Set<string>;
}) {
  const asked: { chatId: string; since: Date; limit: number }[] = [];
  const client = {
    session: () => {
      const status = options.status ?? 'WORKING';
      if (status === 'down') return Promise.reject(new Error('fetch failed'));
      return Promise.resolve({ status });
    },
    recentMessages: (chatId: string, since: Date, limit: number) => {
      asked.push({ chatId, since, limit });
      if (options.failing?.has(chatId)) return Promise.reject(new Error(`boom ${chatId}`));
      return Promise.resolve(options.chats?.[chatId] ?? []);
    },
  };
  return { client: client as unknown as WahaClient, asked };
}

describe('the reconcile of WhatsApp (channel.reconcile)', () => {
  let pool: pg.Pool;
  let db: Db;
  let queue: QueueService;
  let watch: ChannelWatch;
  let contacts: WhatsAppContacts;
  let listed: string[] = [];
  const numbers: string[] = [];
  const lines: { fields: Record<string, unknown>; message: string }[] = [];
  const logger = {
    info: (fields: Record<string, unknown>, message: string) => lines.push({ fields, message }),
    warn: (fields: Record<string, unknown>, message: string) => lines.push({ fields, message }),
  } as unknown as PinoLogger;

  const reconciler = (client: WahaClient | null) =>
    new WhatsAppReconciler(
      client,
      db,
      watch,
      contacts,
      new SettingsService(
        { load: () => Promise.resolve([{ key: 'whatsapp.allowedNumbers', value: listed }]) },
        { warn: () => undefined },
      ),
      queue,
      logger,
    );
  /** A listed number, with a LID when given one. */
  const number = async (lid: string | null = null) => {
    const created = numberOf();
    numbers.push(created);
    listed.push(created);
    await contacts.save({ number: created, lid, preexisting: false });
    return created;
  };
  const eventsOf = (id: string) =>
    db
      .select()
      .from(channelEvents)
      .where(eq(channelEvents.sourceId, `${RECONCILE_SOURCE_PREFIX}${id}`));
  const jobOf = async (eventId: string) =>
    (
      await db.execute<{ id: string }>(
        sql`SELECT id FROM pgboss.job WHERE name = 'webhook.process' AND data ->> 'eventId' = ${eventId}`,
      )
    ).rows.length;
  const nowSeconds = () => Math.floor(Date.now() / 1000);

  beforeAll(async () => {
    pool = createPool(
      loadConfig({ DATABASE_URL: inject('databaseUrl') }),
      'amin-test',
      () => undefined,
    );
    db = createDb(pool);
    queue = new QueueService(createBoss({ pool, role: 'web' }));
    watch = new ChannelWatch(db, queue);
    contacts = new WhatsAppContacts(db);
    // What a worker of another file recorded (its watchdog runs every minute) is not this file's.
    await db.delete(channelWatch).where(eq(channelWatch.channel, 'whatsapp'));
  });

  afterEach(async () => {
    const events = (
      await db
        .select({ id: channelEvents.id })
        .from(channelEvents)
        .where(like(channelEvents.sourceId, `${RECONCILE_SOURCE_PREFIX}%`))
    ).map((row) => row.id);
    if (events.length > 0) {
      await db.execute(
        sql`DELETE FROM pgboss.job WHERE name = 'webhook.process' AND data ->> 'eventId' IN ${events}`,
      );
      await db.delete(channelEvents).where(inArray(channelEvents.id, events));
    }
    await db.delete(whatsappContacts).where(inArray(whatsappContacts.number, numbers));
    await db.delete(whatsappSession).where(eq(whatsappSession.name, 'default'));
    await db.delete(channelWatch).where(eq(channelWatch.channel, 'whatsapp'));
    numbers.length = 0;
    listed = [];
    lines.length = 0;
  });

  afterAll(async () => {
    await pool.end();
  });

  /** The session works since an hour ago, as the watchdog saw it. */
  const working = async () => {
    await contacts.markConnected(new Date(Date.now() - 60 * MINUTE));
    await watch.record(
      'whatsapp',
      { session: 'WORKING', restriction: null, restrictedUntil: null },
      new Date(),
    );
  };

  it('adds a message the webhook lost as an event of its own, with its job, read as any message', async () => {
    await working();
    const listedNumber = await number();
    const id = messageIdOf();
    const chat = `${listedNumber}@c.us`;
    const waha = fakeWaha({
      chats: { [chat]: [wamessage({ chat, id, body: TEXT, timestamp: nowSeconds() - 120 })] },
    });

    await reconciler(waha.client).run();

    const [event] = await eventsOf(id);
    expect(event).toMatchObject({ channel: 'whatsapp', event: 'message.any', processedAt: null });
    expect(JSON.stringify(event!.payload)).not.toContain('_data');
    expect(await jobOf(event!.id)).toBe(1);
    const updates = await new WahaEventReader(contacts).read({
      id: event!.id,
      event: event!.event,
      payload: event!.payload,
    });
    expect(updates).toMatchObject([
      { kind: 'inbound', message: { externalId: id, text: TEXT, type: 'text' } },
    ]);
    expect(lines.at(-1)).toEqual({
      message: 'whatsapp reconciled',
      fields: { numbers: 1, chats: 1, found: 1, added: 1 },
    });
  });

  it('reads the chats of the listed numbers only, by the number and by the LID, from its window', async () => {
    await working();
    const lid = lidOf();
    const [withLid, withoutLid] = [await number(lid), await number()];
    const ended = new Date(Date.now() - 30 * MINUTE);
    await watch.markReconciled('whatsapp', ended);

    const waha = fakeWaha({});
    await reconciler(waha.client).run();

    expect(waha.asked.map((call) => call.chatId).sort()).toEqual(
      [`${withLid}@c.us`, `${lid}@lid`, `${withoutLid}@c.us`].sort(),
    );
    for (const call of waha.asked) {
      expect(call.since).toEqual(new Date(ended.getTime() - RECONCILE_MARGIN_MS));
      expect(call.limit).toBe(100);
    }
  });

  it('never reads back before the first connection of the number', async () => {
    const connectedAt = new Date(Date.now() - 5 * MINUTE);
    await contacts.markConnected(connectedAt);
    await number();
    const waha = fakeWaha({});

    await reconciler(waha.client).run();

    expect(waha.asked[0]!.since).toEqual(connectedAt);
  });

  it('adds one message once, whichever chat names it, and nothing stored, older or of another chat', async () => {
    await working();
    const lid = lidOf();
    const listedNumber = await number(lid);
    const [twice, old, foreign] = [messageIdOf(), messageIdOf(), messageIdOf()];
    const byNumber = `${listedNumber}@c.us`;
    const byLid = `${lid}@lid`;
    const stored = messageIdOf();
    const [customer] = await db.insert(customers).values({}).returning({ id: customers.id });
    const [conversation] = await db
      .insert(conversations)
      .values({ customerId: customer!.id, channel: 'whatsapp', mode: 'ai' })
      .returning({ id: conversations.id });
    await db.insert(messages).values({
      conversationId: conversation!.id,
      channel: 'whatsapp',
      direction: 'in',
      author: 'customer',
      type: 'text',
      text: 'уже есть',
      externalId: stored,
      status: 'received',
      occurredAt: new Date(),
    });
    const waha = fakeWaha({
      chats: {
        [byNumber]: [
          wamessage({ chat: byNumber, id: twice, timestamp: nowSeconds() - 60 }),
          wamessage({ chat: byNumber, id: stored, timestamp: nowSeconds() - 50 }),
          wamessage({ chat: byNumber, id: old, timestamp: nowSeconds() - 3 * 60 * 60 }),
          wamessage({ chat: '996700999999@c.us', id: foreign, timestamp: nowSeconds() - 40 }),
          { id: 'not a message' },
        ],
        [byLid]: [wamessage({ chat: byLid, id: twice, timestamp: nowSeconds() - 60 })],
      },
    });

    try {
      await reconciler(waha.client).run();

      expect(await eventsOf(twice)).toHaveLength(1);
      for (const id of [stored, old, foreign]) expect(await eventsOf(id)).toEqual([]);
      expect(lines.at(-1)!.fields).toMatchObject({ found: 2, added: 1 });
    } finally {
      await db.delete(conversations).where(eq(conversations.id, conversation!.id));
      await db.delete(customers).where(eq(customers.id, customer!.id));
    }
  });

  it('adds a message from the phone too, and an event it added before only once', async () => {
    await working();
    const listedNumber = await number();
    const chat = `${listedNumber}@c.us`;
    const id = messageIdOf();
    const waha = fakeWaha({
      chats: { [chat]: [wamessage({ chat, id, fromMe: true, body: 'Ответ с телефона' })] },
    });

    await reconciler(waha.client).run();
    await reconciler(waha.client).run();

    const events = await eventsOf(id);
    expect(events).toHaveLength(1);
    expect(
      await new WahaEventReader(contacts).read({
        id: events[0]!.id,
        event: 'message.any',
        payload: events[0]!.payload,
      }),
    ).toMatchObject([{ kind: 'from-phone', message: { externalId: id } }]);
  });

  it('moves its window to the start of a complete run', async () => {
    await working();
    await number();
    const at = new Date();

    await reconciler(fakeWaha({}).client).run(at);

    expect((await watch.read('whatsapp'))?.reconciledAt).toEqual(at);
  });

  it.each([
    ['WAHA is not configured', null, undefined],
    [
      'the session does not work',
      'SCAN_QR_CODE',
      'whatsapp not reconciled: the session does not work',
    ],
    ['WAHA does not answer', 'down', 'whatsapp not reconciled: the session does not work'],
  ] as const)('reads nothing while %s', async (_name, status, message) => {
    await working();
    await number();
    const waha = fakeWaha({ status: status ?? 'WORKING' });

    await reconciler(status === null ? null : waha.client).run();

    expect(waha.asked).toEqual([]);
    expect(lines.at(-1)?.message).toBe(message);
  });

  it('reads nothing before the moment of connection is known', async () => {
    await number();
    const waha = fakeWaha({});

    await reconciler(waha.client).run();

    expect(waha.asked).toEqual([]);
    expect(lines.at(-1)?.message).toBe(
      'whatsapp not reconciled: the moment of connection is not known',
    );
  });

  it('goes on past a number that fails, then fails the run without moving its window', async () => {
    await working();
    const [bad, good] = [await number(), await number()];
    const id = messageIdOf();
    const waha = fakeWaha({
      failing: new Set([`${bad}@c.us`]),
      chats: { [`${good}@c.us`]: [wamessage({ chat: `${good}@c.us`, id })] },
    });

    const failure = await reconciler(waha.client)
      .run()
      .catch((error: unknown) => error);

    expect((failure as Error).message).toBe('whatsapp reconcile: 1 of 2 numbers failed');
    expect(await eventsOf(id)).toHaveLength(1);
    expect((await watch.read('whatsapp'))?.reconciledAt).toBeNull();
    expect(JSON.stringify(lines)).not.toContain(bad);
  });

  it('writes neither a number nor a text to the log', async () => {
    await working();
    const listedNumber = await number();
    const chat = `${listedNumber}@c.us`;

    await reconciler(
      fakeWaha({ chats: { [chat]: [wamessage({ chat, id: messageIdOf(), body: TEXT })] } }).client,
    ).run();

    const written = JSON.stringify(lines);
    expect(written).not.toContain(listedNumber);
    expect(written).not.toContain(TEXT);
  });

  describe('in the worker', () => {
    const waha = new FakeWahaServer();
    let app: INestApplicationContext;
    const phone = numberOf();
    const chat = `${phone}@c.us`;
    const id = messageIdOf();

    beforeAll(async () => {
      const base = await waha.start();
      waha.on('GET /api/sessions/default', { json: { name: 'default', status: 'WORKING' } });
      waha.on(`GET /api/default/chats/${chat}/messages`, {
        json: [wamessage({ chat, id, body: TEXT })],
      });
      app = await createWorkerApp(
        loadConfig({
          NODE_ENV: 'test',
          LOG_LEVEL: 'silent',
          DATABASE_URL: inject('databaseUrl'),
          WAHA_URL: base,
          WAHA_API_KEY: 'test-waha-api-key-0123456789abcdef01234',
        }),
        { queuePollSeconds: 0.5 },
      );
      await db
        .insert(settings)
        .values({ key: 'whatsapp.allowedNumbers', value: [phone] })
        .onConflictDoUpdate({ target: settings.key, set: { value: [phone] } });
    });

    afterAll(async () => {
      await app.close();
      await waha.stop();
      const owners = (
        await db
          .select({ id: customerIdentities.customerId })
          .from(customerIdentities)
          .where(eq(customerIdentities.externalId, phone))
      ).map((row) => row.id);
      if (owners.length > 0) {
        await db.delete(conversations).where(inArray(conversations.customerId, owners));
        await db.delete(customers).where(inArray(customers.id, owners));
      }
      await db.delete(settings).where(eq(settings.key, 'whatsapp.allowedNumbers'));
    });

    it('stores the message the webhook lost, through its job', async () => {
      await contacts.markConnected(new Date(Date.now() - 60 * MINUTE));

      await app
        .get(QueueService)
        .enqueue(channelReconcileQueue, {}, { singletonKey: CHANNEL_JOB_KEY });

      const stored = await vi.waitFor(
        async () => {
          const [row] = await db.select().from(messages).where(eq(messages.externalId, id));
          expect(row).toBeDefined();
          return row!;
        },
        { timeout: 10_000, interval: 200 },
      );
      expect(stored).toMatchObject({ direction: 'in', text: TEXT, status: 'received' });
      expect(waha.requests.map((request) => request.url.split('?')[0])).not.toContain(
        '/api/default/chats',
      );
    });
  });
});
