import { randomUUID } from 'node:crypto';
import { eq, inArray, sql } from 'drizzle-orm';
import type { PinoLogger } from 'nestjs-pino';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, inject, it } from 'vitest';
import { ChannelEventProcessor } from '../src/channels/channel-event-processor.js';
import { ChannelWatch } from '../src/channels/channel-watch.js';
import type { WahaClient } from '../src/channels/whatsapp/waha-client.js';
import { WahaEventReader } from '../src/channels/whatsapp/waha-events.js';
import { WahaGateway } from '../src/channels/whatsapp/waha-gateway.js';
import { canonicalMessageId } from '../src/channels/whatsapp/waha-ids.js';
import { WhatsAppContacts } from '../src/channels/whatsapp/whatsapp-contacts.js';
import { WhatsAppProfiles } from '../src/channels/whatsapp/whatsapp-profiles.js';
import {
  RECONCILE_NUMBER_JOB_DELAY_SECONDS,
  RECONCILE_NUMBER_WINDOW_MS,
  RECONCILE_SOURCE_PREFIX,
  WhatsAppReconciler,
} from '../src/channels/whatsapp/whatsapp-reconcile.js';
import { loadConfig } from '../src/config/config.js';
import { ContactAllowList } from '../src/conversations/contact-allow-list.js';
import { ConversationsStore } from '../src/conversations/conversations-store.js';
import { MessageChanges } from '../src/conversations/message-changes.js';
import { createDb, createPool, type Db } from '../src/db/client.js';
import {
  channelEvents,
  channelWatch,
  conversations,
  customerIdentities,
  customers,
  messages,
  whatsappContacts,
  whatsappSession,
} from '../src/db/schema.js';
import { createBoss } from '../src/queue/pg-boss.js';
import { QueueService } from '../src/queue/queue.module.js';
import { SettingsService } from '../src/settings/settings.service.js';
import { messageIdOf, wamessage } from './support/waha-events.js';

/** Numbers of this file: tests of other files never list them. */
const tail = () => String(Math.floor(Math.random() * 1e8)).padStart(8, '0');
const numberOf = () => `9963${tail()}`;
const lidOf = () => `44${tail()}${tail()}`.slice(0, 15);
const MINUTE = 60_000;

/** WAHA as the reconcile and the profiles see it. */
function fakeWaha(options: { status?: string; chats?: Record<string, unknown[]> } = {}) {
  const asked: { chatId: string; since: Date }[] = [];
  const client = {
    session: () => Promise.resolve({ status: options.status ?? 'WORKING' }),
    recentMessages: (chatId: string, since: Date) => {
      asked.push({ chatId, since });
      return Promise.resolve(options.chats?.[chatId] ?? []);
    },
    contact: () => Promise.resolve({ name: 'Айгуль (Анталья)', pushName: 'Aigul' }),
    profilePictureUrl: () => Promise.resolve(null),
  };
  return { client: client as unknown as WahaClient, asked };
}

/**
 * What «Обновить» of the «Диалоги» section is made of (stage 3, part 4c): an event read once more,
 * the reconcile of one number over the last day, a profile asked about before its day is out.
 */
describe('reading again what a chat brought', () => {
  let pool: pg.Pool;
  let db: Db;
  let queue: QueueService;
  let contacts: WhatsAppContacts;
  let settings: SettingsService;
  let processor: ChannelEventProcessor;
  let listed: string[] = [];
  const numbers: string[] = [];
  const events: string[] = [];
  const logger = { info: () => undefined, warn: () => undefined } as unknown as PinoLogger;

  /** A listed number WAHA resolved, with its LID. */
  const number = async () => {
    const created = numberOf();
    const lid = lidOf();
    numbers.push(created);
    listed.push(created);
    await contacts.save({ number: created, lid, preexisting: false });
    return { number: created, lid };
  };
  /** A `message.any` the webhook stored and processed, with no message coming of it. */
  const processedEvent = async (
    message: Record<string, unknown> & { id: string },
    reconcile = false,
  ) => {
    const [row] = await db
      .insert(channelEvents)
      .values({
        channel: 'whatsapp',
        sourceId: reconcile
          ? `${RECONCILE_SOURCE_PREFIX}${canonicalMessageId(message.id)!}`
          : `evt_${randomUUID()}`,
        event: 'message.any',
        payload: { timestamp: Date.now(), payload: message },
        processedAt: new Date(),
      })
      .returning({ id: channelEvents.id });
    events.push(row!.id);
    return row!.id;
  };
  const messagesOf = (externalId: string) =>
    db.select().from(messages).where(eq(messages.externalId, externalId));
  const reconciler = (client: WahaClient | null) =>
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
        load: () => Promise.resolve([{ key: 'whatsapp.allowedNumbers', value: listed }]),
      },
      { warn: () => undefined },
    );
    const allowList = new ContactAllowList(settings);
    const reader = new WahaEventReader(contacts);
    processor = new ChannelEventProcessor(
      db,
      [new WahaGateway(fakeWaha().client, reader, contacts, queue)],
      new ConversationsStore(pool, allowList),
      new MessageChanges(db, pool, allowList),
      queue,
      settings,
      logger,
    );
    await db.delete(channelWatch).where(eq(channelWatch.channel, 'whatsapp'));
  });

  afterEach(async () => {
    if (events.length > 0) {
      await db.execute(
        sql`DELETE FROM pgboss.job WHERE name IN ('webhook.process', 'media.fetch') AND data ->> 'eventId' IN ${events}`,
      );
      await db.delete(channelEvents).where(inArray(channelEvents.id, events));
    }
    if (numbers.length > 0) {
      const owners = (
        await db
          .select({ id: customerIdentities.customerId })
          .from(customerIdentities)
          .where(inArray(customerIdentities.externalId, numbers))
      ).map((row) => row.id);
      if (owners.length > 0) {
        await db.delete(conversations).where(inArray(conversations.customerId, owners));
        await db.delete(customers).where(inArray(customers.id, owners));
      }
      await db.delete(whatsappContacts).where(inArray(whatsappContacts.number, numbers));
    }
    await db.delete(whatsappSession).where(eq(whatsappSession.name, 'default'));
    await db.delete(channelWatch).where(eq(channelWatch.channel, 'whatsapp'));
    events.length = 0;
    numbers.length = 0;
    listed = [];
  });

  afterAll(async () => {
    await pool.end();
  });

  it('stores the message an event processed before did not bring, once (the own chat of 2026-10-12)', async () => {
    await contacts.markConnected(new Date(Date.now() - 60 * MINUTE));
    const { lid } = await number();
    const id = messageIdOf();
    // Ours from the phone, as GOWS gives it: `from` the chat by LID, `to` null.
    const message = {
      ...wamessage({ chat: `${lid}@lid`, id, fromMe: true, body: 'Да' }),
      to: null,
    };
    const webhook = await processedEvent(message);
    const reconciled = await processedEvent(message, true);

    // `process` leaves an event that was processed alone.
    await processor.process(webhook);
    expect(await messagesOf(id)).toEqual([]);

    expect(await processor.replay(webhook)).toBe(true);
    expect(await processor.replay(reconciled)).toBe(false);
    expect(await processor.replay(webhook)).toBe(false);
    const stored = await messagesOf(id);
    expect(stored).toHaveLength(1);
    expect(stored[0]).toMatchObject({ direction: 'out', author: 'manager', text: 'Да' });
  });

  it('reads the allow-list again: a number taken off the list gets nothing', async () => {
    await contacts.markConnected(new Date(Date.now() - 60 * MINUTE));
    const { number: listedNumber } = await number();
    const id = messageIdOf();
    const event = await processedEvent(wamessage({ chat: `${listedNumber}@c.us`, id }));
    listed = [];

    expect(await processor.replay(event)).toBe(false);
    expect(await messagesOf(id)).toEqual([]);
  });

  it('reconciles one number over the last day, leaving the window of the reconcile as it was', async () => {
    const connectedAt = new Date(Date.now() - 3 * 24 * 60 * MINUTE);
    await contacts.markConnected(connectedAt);
    const { number: listedNumber, lid } = await number();
    const id = messageIdOf();
    const waha = fakeWaha({
      chats: {
        [`${lid}@lid`]: [
          wamessage({ chat: `${lid}@lid`, id, timestamp: Math.floor(Date.now() / 1000) - 60 }),
        ],
      },
    });
    const now = new Date();

    const added = await reconciler(waha.client).reconcileNumber(listedNumber, now);
    events.push(...added);

    expect(added).toHaveLength(1);
    expect(waha.asked).toEqual([
      {
        chatId: `${listedNumber}@c.us`,
        since: new Date(now.getTime() - RECONCILE_NUMBER_WINDOW_MS),
      },
      { chatId: `${lid}@lid`, since: new Date(now.getTime() - RECONCILE_NUMBER_WINDOW_MS) },
    ]);
    const { rows } = await db.execute<{ delay: number }>(
      sql`SELECT extract(epoch FROM start_after - created_on)::int AS delay FROM pgboss.job
        WHERE name = 'webhook.process' AND data ->> 'eventId' = ${added[0]!}`,
    );
    expect(rows).toEqual([{ delay: RECONCILE_NUMBER_JOB_DELAY_SECONDS }]);
    expect(await db.select().from(channelWatch)).toEqual([]);
    // The event is there to be read at once.
    expect(await processor.replay(added[0]!)).toBe(true);
    expect(await messagesOf(id)).toHaveLength(1);
  });

  it('reconciles nothing of a number off the list, nor while the session does not work', async () => {
    await contacts.markConnected(new Date(Date.now() - 60 * MINUTE));
    const { number: listedNumber } = await number();
    const stopped = fakeWaha({ status: 'STOPPED' });
    const working = fakeWaha();

    expect(await reconciler(stopped.client).reconcileNumber(listedNumber)).toEqual([]);
    expect(await reconciler(working.client).reconcileNumber(numberOf())).toEqual([]);
    expect(await reconciler(null).reconcileNumber(listedNumber)).toEqual([]);
    expect([...stopped.asked, ...working.asked]).toEqual([]);
  });

  it('asks about a profile before its day is out only when told to', async () => {
    const { number: listedNumber } = await number();
    const [customer] = await db
      .insert(customers)
      .values({ phone: listedNumber, profileCheckedAt: new Date(Date.now() - 60 * 60_000) })
      .returning();
    await db.insert(customerIdentities).values({
      customerId: customer!.id,
      channel: 'whatsapp',
      kind: 'phone',
      externalId: listedNumber,
    });
    const profiles = new WhatsAppProfiles(db, fakeWaha().client, null, logger);

    expect(await profiles.refresh([listedNumber])).toEqual({ checked: 0, failed: 0 });
    expect(await profiles.refresh([listedNumber], new Date(), true)).toEqual({
      checked: 1,
      failed: 0,
    });
    const [row] = await db.select().from(customers).where(eq(customers.id, customer!.id));
    expect(row).toMatchObject({ contactName: 'Айгуль (Анталья)', whatsappName: 'Aigul' });
    // Not again within ten minutes, however often it is pressed.
    expect(await profiles.refresh([listedNumber], new Date(), true)).toEqual({
      checked: 0,
      failed: 0,
    });
  });
});
