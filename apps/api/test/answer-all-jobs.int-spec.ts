import { randomUUID } from 'node:crypto';
import { and, eq, gte, inArray, sql } from 'drizzle-orm';
import type { PinoLogger } from 'nestjs-pino';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, inject, it } from 'vitest';
import { ChannelWatch } from '../src/channels/channel-watch.js';
import { ConversationRefresher } from '../src/channels/whatsapp/conversation-refresh.js';
import { LostMessages } from '../src/channels/whatsapp/lost-messages.js';
import type { WahaClient } from '../src/channels/whatsapp/waha-client.js';
import { WhatsAppContacts } from '../src/channels/whatsapp/whatsapp-contacts.js';
import { WhatsAppContactsSync } from '../src/channels/whatsapp/whatsapp-contacts-sync.js';
import { WhatsAppProfiles } from '../src/channels/whatsapp/whatsapp-profiles.js';
import {
  RECONCILE_SOURCE_PREFIX,
  WhatsAppReconciler,
} from '../src/channels/whatsapp/whatsapp-reconcile.js';
import { loadConfig } from '../src/config/config.js';
import { type ContactIdentity, ContactPolicy } from '../src/conversations/contact-policy.js';
import { ConversationsStore } from '../src/conversations/conversations-store.js';
import { createDb, createPool, type Db } from '../src/db/client.js';
import {
  type ChannelWatchRow,
  channelEvents,
  channelWatch,
  conversations,
  customerIdentities,
  customers,
  whatsappContacts,
  whatsappSession,
} from '../src/db/schema.js';
import { createBoss } from '../src/queue/pg-boss.js';
import { QueueService } from '../src/queue/queue.module.js';
import { CONVERSATION_REFRESH_QUEUE } from '../src/queue/queues.js';
import { SettingsService } from '../src/settings/settings.service.js';
import { messageIdOf, wamessage } from './support/waha-events.js';

/** Numbers and LIDs of this file: tests of other files never use them. */
const tail = () => String(Math.floor(Math.random() * 1e8)).padStart(8, '0');
const numberOf = () => `9964${tail()}`;
const lidOf = () => `55${tail()}${tail()}`.slice(0, 15);
const DAY = 24 * 60 * 60_000;

/**
 * The jobs of the worker while «Отвечать всем» is on (stage 6, part 5): the LIDs of the exceptions,
 * the profiles of recent customers, the reconcile of the conversations of the last day, the lost
 * messages of every chat, «Обновить все» as a job per conversation.
 */
describe('the jobs of WhatsApp answering all', () => {
  let pool: pg.Pool;
  let db: Db;
  let queue: QueueService;
  let contacts: WhatsAppContacts;
  let settings: SettingsService;
  let store: ConversationsStore;
  let answerAll = true;
  let excluded: string[] = [];
  let watch: ChannelWatchRow | undefined;
  let startedAt: Date;
  /** The numbers and the LIDs a test used: their customers and contacts go after it. */
  const used: string[] = [];
  const lines: { fields: Record<string, unknown>; message: string }[] = [];
  const logger = {
    info: (fields: Record<string, unknown>, message: string) => lines.push({ fields, message }),
    warn: (fields: Record<string, unknown>, message: string) => lines.push({ fields, message }),
  } as unknown as PinoLogger;

  const number = () => {
    const created = numberOf();
    used.push(created);
    return created;
  };
  const lid = () => {
    const created = lidOf();
    used.push(created);
    return created;
  };
  /** A customer named so who wrote `daysAgo` ago: its conversation. */
  const customer = async (identities: ContactIdentity[], daysAgo = 0) => {
    const outcome = await store.recordInbound({
      channel: 'whatsapp',
      identities,
      externalId: messageIdOf(),
      type: 'text',
      text: 'Здравствуйте',
      occurredAt: new Date(Date.now() - daysAgo * DAY),
    });
    if (outcome.outcome === 'refused') throw new Error('refused');
    if (daysAgo > 0) {
      const at = new Date(Date.now() - daysAgo * DAY);
      await db
        .update(conversations)
        .set({ lastMessageAt: at, lastCustomerMessageAt: at })
        .where(eq(conversations.id, outcome.conversationId));
    }
    return outcome.conversationId;
  };
  /** WAHA as the jobs ask it: a working session, the LIDs of numbers, the messages of chats. */
  const fakeWaha = (options: { lids?: Map<string, string>; chats?: Record<string, unknown[]> }) => {
    const asked: string[] = [];
    const client = {
      session: () => Promise.resolve({ status: 'WORKING' }),
      lidOf: (phone: string) => {
        asked.push(`lid ${phone}`);
        return Promise.resolve(options.lids?.get(phone) ?? null);
      },
      hasMessageBefore: (chatId: string) => {
        asked.push(`history ${chatId}`);
        return Promise.resolve(false);
      },
      recentMessages: (chatId: string) => {
        asked.push(`messages ${chatId}`);
        return Promise.resolve(options.chats?.[chatId] ?? []);
      },
    };
    return { client: client as unknown as WahaClient, asked };
  };
  const reconciler = (client: WahaClient) =>
    new WhatsAppReconciler(
      client,
      db,
      new ChannelWatch(db, queue),
      contacts,
      settings,
      queue,
      logger,
    );

  beforeAll(async () => {
    pool = createPool(
      loadConfig({ DATABASE_URL: inject('databaseUrl') }),
      'amin-test',
      () => undefined,
    );
    db = createDb(pool);
    queue = new QueueService(createBoss({ pool, role: 'web' }));
    contacts = new WhatsAppContacts(db);
    settings = new SettingsService(
      {
        load: () =>
          Promise.resolve([
            { key: 'whatsapp.answerAll', value: answerAll },
            { key: 'whatsapp.excludedNumbers', value: excluded },
            { key: 'whatsapp.allowedNumbers', value: [] },
          ]),
      },
      { warn: () => undefined },
    );
    store = new ConversationsStore(pool, new ContactPolicy(settings));
    // The window of the reconcile is this file's: what another file recorded is put back after.
    [watch] = await db.select().from(channelWatch).where(eq(channelWatch.channel, 'whatsapp'));
  });

  beforeEach(async () => {
    startedAt = new Date();
    await db.delete(channelWatch).where(eq(channelWatch.channel, 'whatsapp'));
    await contacts.markConnected(new Date('2020-01-01T00:00:00Z'));
  });

  afterEach(async () => {
    await db.execute(
      sql`DELETE FROM pgboss.job WHERE name IN (${CONVERSATION_REFRESH_QUEUE}, 'webhook.process') AND created_on >= ${startedAt}`,
    );
    await db
      .delete(channelEvents)
      .where(
        and(
          sql`${channelEvents.sourceId} like ${`${RECONCILE_SOURCE_PREFIX}%`}`,
          gte(channelEvents.receivedAt, startedAt),
        ),
      );
    if (used.length > 0) {
      const owners = (
        await db
          .select({ id: customerIdentities.customerId })
          .from(customerIdentities)
          .where(inArray(customerIdentities.externalId, used))
      ).map((row) => row.id);
      if (owners.length > 0) {
        await db.delete(conversations).where(inArray(conversations.customerId, owners));
        await db.delete(customers).where(inArray(customers.id, owners));
      }
      await db.delete(whatsappContacts).where(inArray(whatsappContacts.number, used));
      used.length = 0;
    }
    await db.delete(whatsappSession).where(eq(whatsappSession.name, 'default'));
    await db.delete(channelWatch).where(eq(channelWatch.channel, 'whatsapp'));
    answerAll = true;
    excluded = [];
    lines.length = 0;
  });

  afterAll(async () => {
    if (watch !== undefined) await db.insert(channelWatch).values(watch);
    await pool.end();
  });

  it('keeps the exceptions and their LIDs in whatsapp_contacts, asks nothing of their history, and refreshes the recent profiles', async () => {
    const [allowed, first, second] = [number(), number(), number()];
    const firstLid = lid();
    await contacts.save({ number: allowed, lid: null, preexisting: false });
    excluded = [first, second];
    const waha = fakeWaha({ lids: new Map([[first, firstLid]]) });
    const recent: (readonly string[])[] = [];
    const profiles = {
      refresh: () => Promise.reject(new Error('the allow-list is not read')),
      refreshRecent: (numbers: readonly string[]) => {
        recent.push(numbers);
        return Promise.resolve({ checked: 0, failed: 0 });
      },
    } as unknown as WhatsAppProfiles;

    await new WhatsAppContactsSync(waha.client, contacts, settings, logger, profiles).run();

    expect(await contacts.contactOf(first)).toEqual({ lid: firstLid, preexisting: false });
    expect(await contacts.contactOf(second)).toEqual({ lid: undefined, preexisting: false });
    expect(
      (await db.select().from(whatsappContacts).where(inArray(whatsappContacts.number, used))).map(
        (row) => [row.number, row.preexisting],
      ),
    ).toEqual(
      expect.arrayContaining([
        [first, null],
        [second, null],
      ]),
    );
    expect(await contacts.contactOf(allowed)).toBeUndefined();
    expect(waha.asked.filter((call) => call.startsWith('history'))).toEqual([]);
    expect(recent).toEqual([[first, second]]);
  });

  it('asks about the profiles of the customers who wrote within a week, by number, never of an exception', async () => {
    const [fresh, old, out] = [number(), number(), number()];
    const hidden = lid();
    await customer([{ kind: 'phone', externalId: fresh }], 1);
    await customer([{ kind: 'phone', externalId: old }], 10);
    await customer([{ kind: 'phone', externalId: out }]);
    await customer([{ kind: 'lid', externalId: hidden }]);
    const profiles = new WhatsAppProfiles(db, fakeWaha({}).client, null, logger);
    const asked: (readonly string[])[] = [];
    profiles.refresh = (numbers: readonly string[]) => {
      asked.push(numbers);
      return Promise.resolve({ checked: 0, failed: 0 });
    };

    await profiles.refreshRecent([out]);

    expect(asked).toHaveLength(1);
    expect(asked[0]).toContain(fresh);
    expect(asked[0]).not.toContain(old);
    expect(asked[0]).not.toContain(out);
    expect(asked[0]).not.toContain(hidden);
  });

  it('reconciles the chats of the conversations of the last day — by number and LID, a LID alone too — but no exception', async () => {
    const [both, stale, out] = [number(), number(), number()];
    const [bothLid, alone] = [lid(), lid()];
    await customer([
      { kind: 'phone', externalId: both },
      { kind: 'lid', externalId: bothLid },
    ]);
    await customer([{ kind: 'lid', externalId: alone }]);
    await customer([{ kind: 'phone', externalId: stale }], 2);
    await customer([{ kind: 'phone', externalId: out }]);
    excluded = [out];
    const lost = messageIdOf();
    const waha = fakeWaha({
      chats: {
        [`${alone}@lid`]: [
          {
            ...wamessage({
              chat: `${alone}@lid`,
              id: lost,
              body: 'Потерянное',
              timestamp: Math.floor(Date.now() / 1000) - 300,
            }),
            to: null,
          },
        ],
      },
    });

    await reconciler(waha.client).run();

    expect(waha.asked).toEqual(
      expect.arrayContaining([
        `messages ${both}@c.us`,
        `messages ${bothLid}@lid`,
        `messages ${alone}@lid`,
      ]),
    );
    expect(waha.asked).not.toContain(`messages ${stale}@c.us`);
    expect(waha.asked).not.toContain(`messages ${out}@c.us`);
    expect(
      await db
        .select({ id: channelEvents.id })
        .from(channelEvents)
        .where(eq(channelEvents.sourceId, `${RECONCILE_SOURCE_PREFIX}${lost}`)),
    ).toHaveLength(1);
  });

  it('stops reading when the time of its run is spent, without failing, and the window stays', async () => {
    await customer([{ kind: 'phone', externalId: number() }]);
    await customer([{ kind: 'phone', externalId: number() }]);
    const asked: string[] = [];
    const slow = {
      session: () => Promise.resolve({ status: 'WORKING' }),
      recentMessages: (chatId: string, _from: Date, _limit: number, signal: AbortSignal) => {
        asked.push(chatId);
        return new Promise((_resolve, reject) => {
          signal.addEventListener('abort', () => reject(new Error('aborted')), { once: true });
        });
      },
    } as unknown as WahaClient;

    await expect(reconciler(slow).run(new Date(), 300)).resolves.toBeUndefined();

    expect(asked).toHaveLength(1);
    const [row] = await db.select().from(channelWatch).where(eq(channelWatch.channel, 'whatsapp'));
    expect(row?.reconciledAt ?? null).toBeNull();
    expect(lines.map((line) => line.message)).toContain('whatsapp reconcile ran out of time');
  });

  it('reconciles one contact known by its LID alone for «Обновить», and never an exception', async () => {
    const out = number();
    const alone = lid();
    excluded = [out];
    const waha = fakeWaha({});

    expect(await reconciler(waha.client).reconcileContact({ number: null, lid: alone })).toEqual(
      [],
    );
    expect(await reconciler(waha.client).reconcileContact({ number: out, lid: null })).toEqual([]);

    expect(waha.asked).toEqual([`messages ${alone}@lid`]);
  });

  it('queues «Обновить все» as a job per conversation of the last day, keyed by the conversation', async () => {
    const recent = await customer([{ kind: 'phone', externalId: number() }]);
    const alone = await customer([{ kind: 'lid', externalId: lid() }]);
    const stale = await customer([{ kind: 'phone', externalId: number() }], 2);
    const refresher = new ConversationRefresher(
      db,
      new ContactPolicy(settings),
      settings,
      contacts,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      logger,
      queue,
    );

    const counts = await refresher.refresh({});

    const keys = (
      await db.execute<{ key: string }>(
        sql`SELECT singleton_key AS key FROM pgboss.job WHERE name = ${CONVERSATION_REFRESH_QUEUE} AND created_on >= ${startedAt}`,
      )
    ).rows.map((row) => row.key);
    expect(keys).toEqual(expect.arrayContaining([recent, alone]));
    expect(keys).not.toContain(stale);
    expect(counts).toMatchObject({ events: 0, messages: 0, files: 0, failed: 0 });
    expect(counts.conversations).toBe(keys.length);
    expect(lines).toContainEqual({
      message: 'conversation refreshes queued',
      fields: { queued: keys.length, all: true },
    });
  });

  it('counts the lost messages of every chat, and of none by an empty allow-list', async () => {
    const lost = new LostMessages(db, settings, contacts);
    const before = await lost.countListed();
    const [row] = await db
      .insert(channelEvents)
      .values({
        channel: 'whatsapp',
        sourceId: `${RECONCILE_SOURCE_PREFIX}${randomUUID()}`,
        event: 'message.any',
        payload: {
          timestamp: Date.now(),
          payload: wamessage({ chat: `${number()}@c.us`, body: 'Не сохранено' }),
        },
        processedAt: new Date(),
      })
      .returning({ id: channelEvents.id });

    expect(await lost.countListed()).toBe(before + 1);
    answerAll = false;
    expect(await lost.countListed()).toBe(0);
    await db.delete(channelEvents).where(eq(channelEvents.id, row!.id));
  });
});
