import { randomUUID } from 'node:crypto';
import { eq, inArray, or } from 'drizzle-orm';
import type { PinoLogger } from 'nestjs-pino';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, inject, it } from 'vitest';
import { ChannelEventProcessor } from '../src/channels/channel-event-processor.js';
import type { WahaClient } from '../src/channels/whatsapp/waha-client.js';
import { WahaEventReader } from '../src/channels/whatsapp/waha-events.js';
import { WahaGateway } from '../src/channels/whatsapp/waha-gateway.js';
import { WhatsAppContacts } from '../src/channels/whatsapp/whatsapp-contacts.js';
import { WhatsAppNewContacts } from '../src/channels/whatsapp/whatsapp-new-contacts.js';
import { loadConfig } from '../src/config/config.js';
import { ContactPolicy } from '../src/conversations/contact-policy.js';
import { ConversationsStore } from '../src/conversations/conversations-store.js';
import { MessageChanges } from '../src/conversations/message-changes.js';
import { createDb, createPool, type Db } from '../src/db/client.js';
import {
  channelEvents,
  conversations,
  customerIdentities,
  customers,
  whatsappContacts,
  whatsappSession,
} from '../src/db/schema.js';
import { createBoss } from '../src/queue/pg-boss.js';
import { QueueService } from '../src/queue/queue.module.js';
import { SettingsService } from '../src/settings/settings.service.js';
import { envelope, messageAck, messageIdOf, wamessage } from './support/waha-events.js';

/** Numbers and LIDs of this file: tests of other files never use them. */
const tail = () => String(Math.floor(Math.random() * 1e8)).padStart(8, '0');
const numberOf = () => `9963${tail()}`;
const lidOf = () => `66${tail()}${tail()}`.slice(0, 15);

/** An event as the webhook stored it: the envelope without `me` and `environment`. */
function stored(event: Record<string, unknown> & { event: string }) {
  const kept: Record<string, unknown> = { ...event };
  delete kept['me'];
  delete kept['environment'];
  return { id: randomUUID(), event: event.event, payload: kept };
}

/** WAHA as a new contact makes the worker ask it: the number of a LID, and the history of a chat. */
function fakeWaha(
  options: {
    numbers?: Map<string, string>;
    history?: Set<string>;
    down?: boolean;
    lidDown?: boolean;
  } = {},
) {
  const asked: string[] = [];
  const client = {
    numberOfLid: (lid: string) => {
      asked.push(`number ${lid}`);
      if (options.down === true || options.lidDown === true) {
        return Promise.reject(new Error(`fetch failed ${lid}`));
      }
      return Promise.resolve(options.numbers?.get(lid) ?? null);
    },
    hasMessageBefore: (chatId: string) => {
      asked.push(`history ${chatId}`);
      if (options.down === true) return Promise.reject(new Error(`fetch failed ${chatId}`));
      return Promise.resolve(options.history?.has(chatId) ?? false);
    },
  };
  return { client: client as unknown as WahaClient, asked };
}

/**
 * The worker's reading of the events while «Отвечать всем» is on (stage 6, part 5): whom a chat
 * belongs to, whether a new contact is preexisting, and the chat of an exception kept nowhere.
 */
describe('reading the events of WhatsApp answering all', () => {
  let pool: pg.Pool;
  let db: Db;
  let contacts: WhatsAppContacts;
  let queue: QueueService;
  let settings: SettingsService;
  let store: ConversationsStore;
  let answerAll = true;
  let excluded: string[] = [];
  /** The numbers and the LIDs a test used: their customers go after it. */
  const used: string[] = [];
  const events: string[] = [];
  const lines: { fields: Record<string, unknown>; message: string }[] = [];
  const logger = {
    info: (fields: Record<string, unknown>, message: string) => lines.push({ fields, message }),
    warn: (fields: Record<string, unknown>, message: string) => lines.push({ fields, message }),
  } as unknown as PinoLogger;

  const readerOf = (client: WahaClient) =>
    new WahaEventReader(contacts, new WhatsAppNewContacts(db, client, contacts, settings, logger));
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
  /** The one update of a message the customer wrote in `chat` now. */
  const readMessage = async (reader: WahaEventReader, chat: string) => {
    const updates = await reader.read(
      stored(envelope('message.any', wamessage({ chat, body: 'Здравствуйте' }))),
    );
    expect(updates).toHaveLength(1);
    return updates[0]!;
  };

  beforeAll(() => {
    pool = createPool(
      loadConfig({ DATABASE_URL: inject('databaseUrl') }),
      'amin-test',
      () => undefined,
    );
    db = createDb(pool);
    contacts = new WhatsAppContacts(db);
    queue = new QueueService(createBoss({ pool, role: 'web' }));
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
  });

  // The account was connected long ago.
  beforeEach(async () => {
    await contacts.markConnected(new Date('2020-01-01T00:00:00Z'));
  });

  afterEach(async () => {
    if (events.length > 0) {
      await db.delete(channelEvents).where(inArray(channelEvents.id, events));
      events.length = 0;
    }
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
      used.length = 0;
    }
    await db.delete(whatsappSession).where(eq(whatsappSession.name, 'default'));
    answerAll = true;
    excluded = [];
    lines.length = 0;
  });

  afterAll(async () => {
    await pool.end();
  });

  it('asks once whether a new contact wrote before the connection, and keeps nothing of it in whatsapp_contacts', async () => {
    const phone = number();
    const waha = fakeWaha();

    const update = await readMessage(readerOf(waha.client), `${phone}@c.us`);

    expect(update).toMatchObject({
      kind: 'inbound',
      message: { identities: [{ kind: 'phone', externalId: phone }] },
    });
    expect(update.kind === 'inbound' && update.message.preexisting).toBeFalsy();
    expect(waha.asked).toEqual([`history ${phone}@c.us`]);
    expect(lines).toContainEqual({
      message: 'whatsapp new contact checked',
      fields: { eventId: expect.any(String) as unknown, preexisting: false },
    });
    expect(
      await db.select().from(whatsappContacts).where(eq(whatsappContacts.number, phone)),
    ).toEqual([]);
  });

  it('gives a contact that wrote before the connection to a manager', async () => {
    const phone = number();
    const waha = fakeWaha({ history: new Set([`${phone}@c.us`]) });

    const update = await readMessage(readerOf(waha.client), `${phone}@c.us`);
    if (update.kind !== 'inbound') throw new Error(`read as ${update.kind}`);
    expect(update.message.preexisting).toBe(true);
    const outcome = await store.recordInbound(update.message);
    if (outcome.outcome === 'refused') throw new Error('refused');

    expect(
      await db
        .select({ mode: conversations.mode, preexisting: conversations.preexisting })
        .from(conversations)
        .where(eq(conversations.id, outcome.conversationId)),
    ).toEqual([{ mode: 'human', preexisting: true }]);
  });

  it('asks about the first message of a customer a manager added by hand: the account may have written to the number before the connection', async () => {
    const phone = number();
    const [added] = await db.insert(customers).values({ manualName: 'Айгуль', phone }).returning();
    await db.insert(customerIdentities).values({
      customerId: added!.id,
      channel: 'whatsapp',
      kind: 'phone',
      externalId: phone,
      manual: true,
    });
    const waha = fakeWaha({ history: new Set([`${phone}@c.us`]) });

    const update = await readMessage(readerOf(waha.client), `${phone}@c.us`);
    if (update.kind !== 'inbound') throw new Error(`read as ${update.kind}`);

    expect(waha.asked).toEqual([`history ${phone}@c.us`]);
    expect(update.message.preexisting).toBe(true);
    const outcome = await store.recordInbound(update.message);
    if (outcome.outcome === 'refused') throw new Error('refused');
    const [conversation] = await db
      .select({
        mode: conversations.mode,
        preexisting: conversations.preexisting,
        customerId: conversations.customerId,
      })
      .from(conversations)
      .where(eq(conversations.id, outcome.conversationId));
    expect(conversation).toEqual({ mode: 'human', preexisting: true, customerId: added!.id });
  });

  it('gives a new contact to a manager when WAHA does not answer, and logs no number', async () => {
    const phone = number();
    const waha = fakeWaha({ down: true });

    const update = await readMessage(readerOf(waha.client), `${phone}@c.us`);

    expect(update).toMatchObject({ kind: 'inbound', message: { preexisting: true } });
    expect(lines).toContainEqual({
      message: 'whatsapp new contact not checked: WAHA did not answer',
      fields: { eventId: expect.any(String) as unknown },
    });
    expect(JSON.stringify(lines)).not.toContain(phone);
  });

  it('asks nothing about a customer it knows', async () => {
    const phone = number();
    await store.recordInbound({
      channel: 'whatsapp',
      identities: [{ kind: 'phone', externalId: phone }],
      externalId: messageIdOf(),
      type: 'text',
      text: 'Первое',
      occurredAt: new Date(),
    });
    const waha = fakeWaha();

    const update = await readMessage(readerOf(waha.client), `${phone}@c.us`);

    expect(update).toMatchObject({ kind: 'inbound' });
    expect(update.kind === 'inbound' && update.message.preexisting).toBeFalsy();
    expect(waha.asked).toEqual([]);
  });

  it('asks WAHA for the number of a LID nobody resolved, and names the customer by both', async () => {
    const [phone, hidden] = [number(), lid()];
    const waha = fakeWaha({ numbers: new Map([[hidden, phone]]) });

    const update = await readMessage(readerOf(waha.client), `${hidden}@lid`);

    expect(update).toMatchObject({
      kind: 'inbound',
      message: {
        identities: [
          { kind: 'phone', externalId: phone },
          { kind: 'lid', externalId: hidden },
        ],
      },
    });
    expect(waha.asked).toEqual([
      `number ${hidden}`,
      `history ${phone}@c.us`,
      `history ${hidden}@lid`,
    ]);
  });

  it('keeps a customer WAHA has no number for by its LID alone, and its message is stored', async () => {
    const hidden = lid();
    const waha = fakeWaha();

    const update = await readMessage(readerOf(waha.client), `${hidden}@lid`);
    if (update.kind !== 'inbound') throw new Error(`read as ${update.kind}`);
    expect(update.message.identities).toEqual([{ kind: 'lid', externalId: hidden }]);
    const outcome = await store.recordInbound(update.message);

    expect(outcome.outcome).toBe('created');
    if (outcome.outcome !== 'created') return;
    expect(
      await db
        .select({ phone: customers.phone })
        .from(customers)
        .where(eq(customers.id, outcome.customerId)),
    ).toEqual([{ phone: null }]);
  });

  it('gives a new contact to a manager when WAHA does not tell the number of its LID: it may be an exception', async () => {
    const hidden = lid();
    const waha = fakeWaha({ lidDown: true });

    const update = await readMessage(readerOf(waha.client), `${hidden}@lid`);

    expect(update).toMatchObject({
      kind: 'inbound',
      message: { identities: [{ kind: 'lid', externalId: hidden }], preexisting: true },
    });
    expect(waha.asked).toEqual([`number ${hidden}`]);
    expect(lines).toContainEqual({
      message: 'whatsapp lid not resolved: WAHA did not answer',
      fields: {},
    });
    expect(JSON.stringify(lines)).not.toContain(hidden);
  });

  it('keeps nothing of an exception the webhook could not tell by its LID: the event goes too', async () => {
    const [phone, hidden] = [number(), lid()];
    excluded = [phone];
    const waha = fakeWaha({ numbers: new Map([[hidden, phone]]) });
    const reader = readerOf(waha.client);
    const processor = new ChannelEventProcessor(
      db,
      [new WahaGateway(waha.client, reader, contacts, queue)],
      store,
      new MessageChanges(db, pool, new ContactPolicy(settings)),
      queue,
      settings,
      logger,
    );
    const { payload } = stored(
      envelope('message.any', wamessage({ chat: `${hidden}@lid`, body: 'Привет' })),
    );
    const [row] = await db
      .insert(channelEvents)
      .values({
        channel: 'whatsapp',
        sourceId: `evt_${randomUUID()}`,
        event: 'message.any',
        payload,
      })
      .returning({ id: channelEvents.id });
    events.push(row!.id);

    await processor.process(row!.id);

    expect(await db.select().from(channelEvents).where(eq(channelEvents.id, row!.id))).toEqual([]);
    expect(
      await db
        .select()
        .from(customerIdentities)
        .where(
          or(eq(customerIdentities.externalId, phone), eq(customerIdentities.externalId, hidden)),
        ),
    ).toEqual([]);
    expect(lines).toContainEqual({
      message: 'channel event applied',
      fields: { eventId: row!.id, update: 'dropped', outcome: 'excluded' },
    });
    expect(waha.asked).toEqual([`number ${hidden}`]);
  });

  it('drops a receipt of an exception too, without asking WAHA', async () => {
    const phone = number();
    excluded = [phone];
    const waha = fakeWaha();

    const updates = await readerOf(waha.client).read(
      stored(messageAck(`${phone}@c.us`, messageIdOf(), 3)),
    );

    expect(updates).toEqual([{ kind: 'dropped', reason: 'excluded' }]);
    expect(waha.asked).toEqual([]);
  });

  it('drops history the account had before the connection before WAHA is asked', async () => {
    await db.delete(whatsappSession).where(eq(whatsappSession.name, 'default'));
    await contacts.markConnected(new Date());
    const phone = number();
    const waha = fakeWaha();
    const old = Math.floor(Date.now() / 1000) - 24 * 60 * 60;

    const updates = await readerOf(waha.client).read(
      stored(envelope('message.any', wamessage({ chat: `${phone}@c.us`, timestamp: old }))),
    );

    expect(updates).toEqual([{ kind: 'dropped', reason: 'before-connection' }]);
    expect(waha.asked).toEqual([]);
  });

  it('reads by the allow-list while «Отвечать всем» is off: no WAHA, a LID nobody resolved is no customer', async () => {
    answerAll = false;
    const [phone, hidden] = [number(), lid()];
    const waha = fakeWaha({ numbers: new Map([[hidden, phone]]) });
    const reader = readerOf(waha.client);

    expect(await readMessage(reader, `${hidden}@lid`)).toEqual({
      kind: 'dropped',
      reason: 'unknown-chat',
    });
    expect(await readMessage(reader, `${phone}@c.us`)).toMatchObject({
      kind: 'inbound',
      message: { identities: [{ kind: 'phone', externalId: phone }] },
    });
    expect(waha.asked).toEqual([]);
  });
});
