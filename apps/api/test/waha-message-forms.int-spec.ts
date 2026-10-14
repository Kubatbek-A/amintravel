import { randomUUID } from 'node:crypto';
import { eq, inArray, like, sql } from 'drizzle-orm';
import type { PinoLogger } from 'nestjs-pino';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, inject, it } from 'vitest';
import { ChannelWatch } from '../src/channels/channel-watch.js';
import type { WahaClient } from '../src/channels/whatsapp/waha-client.js';
import { WahaEventReader } from '../src/channels/whatsapp/waha-events.js';
import { WhatsAppContacts } from '../src/channels/whatsapp/whatsapp-contacts.js';
import {
  RECONCILE_SOURCE_PREFIX,
  WhatsAppReconciler,
} from '../src/channels/whatsapp/whatsapp-reconcile.js';
import { loadConfig } from '../src/config/config.js';
import { ContactAllowList } from '../src/conversations/contact-allow-list.js';
import { ConversationsStore } from '../src/conversations/conversations-store.js';
import { createDb, createPool, type Db } from '../src/db/client.js';
import {
  channelEvents,
  channelWatch,
  conversations,
  customers as customersTable,
  messages,
  whatsappContacts,
  whatsappSession,
} from '../src/db/schema.js';
import { createBoss } from '../src/queue/pg-boss.js';
import { QueueService } from '../src/queue/queue.module.js';
import { SettingsService } from '../src/settings/settings.service.js';
import { envelope, type MessageOptions, messageIdOf, wamessage } from './support/waha-events.js';

/** Numbers of this file: tests of other files never list them. */
const tail = () => String(Math.floor(Math.random() * 1e8)).padStart(8, '0');
const numberOf = () => `9958${tail()}`;
const lidOf = () => `88${tail()}${tail()}`.slice(0, 15);

/** An event as the webhook stored it: the envelope without `me` and `environment`. */
function stored(event: Record<string, unknown> & { event: string }) {
  const kept: Record<string, unknown> = { ...event };
  delete kept['me'];
  delete kept['environment'];
  return { id: randomUUID(), event: event.event, payload: kept };
}

/**
 * `WAMessage` as GOWS gives it on the live number (2026-10-14): `to` null, and in `_data` the
 * engine's kind of it — `Info.MediaType` and the one key of `Message` (`kind`). `extra`: the
 * documented fields of such a message (`location`, `vCards`).
 */
function gowsMessage(
  options: MessageOptions & {
    mediaType: string;
    kind: string;
    content?: Record<string, unknown>;
    extra?: Record<string, unknown>;
  },
) {
  const message = wamessage(options);
  return {
    ...message,
    to: null,
    ...options.extra,
    _data: {
      Info: { ...message._data.Info, MediaType: options.mediaType },
      Message: { [options.kind]: options.content ?? {}, messageContextInfo: {} },
    },
  };
}

/** The head of an album of three photos: no text, no file of its own. */
const albumHead = (options: MessageOptions) =>
  gowsMessage({
    ...options,
    mediaType: 'collection',
    kind: 'albumMessage',
    content: { expectedImageCount: 3, expectedVideoCount: 0 },
  });

describe('the forms of a WhatsApp message without text or file, and the status of one from the phone', () => {
  let pool: pg.Pool;
  let db: Db;
  let contacts: WhatsAppContacts;
  let reader: WahaEventReader;
  let queue: QueueService;
  let watch: ChannelWatch;
  const numbers: string[] = [];
  /** The customers a test stored. */
  const customers = new Set<string>();

  /** A listed number WAHA resolved, with its LID. */
  const listed = async () => {
    const number = numberOf();
    numbers.push(number);
    await contacts.save({ number, lid: lidOf(), preexisting: false });
    return number;
  };
  const settingsOf = (number: string) =>
    new SettingsService(
      { load: () => Promise.resolve([{ key: 'whatsapp.allowedNumbers', value: [number] }]) },
      { warn: () => undefined },
    );

  beforeAll(async () => {
    pool = createPool(
      loadConfig({ DATABASE_URL: inject('databaseUrl') }),
      'amin-test',
      () => undefined,
    );
    db = createDb(pool);
    contacts = new WhatsAppContacts(db);
    reader = new WahaEventReader(contacts);
    queue = new QueueService(createBoss({ pool, role: 'web' }));
    watch = new ChannelWatch(db, queue);
    // What a worker of another file recorded (its watchdog runs every minute) is not this file's.
    await db.delete(channelWatch).where(eq(channelWatch.channel, 'whatsapp'));
  });

  // The account was connected long ago.
  beforeEach(async () => {
    await contacts.markConnected(new Date('2020-01-01T00:00:00Z'));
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
    if (numbers.length > 0) {
      await db.delete(whatsappContacts).where(inArray(whatsappContacts.number, numbers));
      numbers.length = 0;
    }
    if (customers.size > 0) {
      await db.delete(conversations).where(inArray(conversations.customerId, [...customers]));
      await db.delete(customersTable).where(inArray(customersTable.id, [...customers]));
      customers.clear();
    }
    await db.delete(whatsappSession).where(eq(whatsappSession.name, 'default'));
    await db.delete(channelWatch).where(eq(channelWatch.channel, 'whatsapp'));
  });

  afterAll(async () => {
    await pool.end();
  });

  it('keeps no message for the head of an album, from the customer or from the phone, and reads its photos', async () => {
    const chat = `${await listed()}@c.us`;

    for (const fromMe of [false, true]) {
      expect(
        await reader.read(stored(envelope('message.any', albumHead({ chat, fromMe })))),
      ).toEqual([]);
    }
    const [photo] = await reader.read(
      stored(envelope('message.any', wamessage({ chat, media: { mimetype: 'image/jpeg' } }))),
    );
    expect(photo).toMatchObject({ kind: 'inbound', message: { type: 'image', text: null } });
  });

  it('knows the head of an album by its MediaType alone, or by `albumMessage` alone', async () => {
    const chat = `${await listed()}@c.us`;
    const head = albumHead({ chat });
    const byMediaType = { ...head, _data: { Info: { MediaType: 'collection' } } };
    const byMessage = { ...head, _data: { Message: { albumMessage: { expectedImageCount: 2 } } } };

    for (const message of [byMediaType, byMessage]) {
      expect(await reader.read(stored(envelope('message.any', message)))).toEqual([]);
    }
  });

  it.each([
    [
      'a location',
      'location',
      'locationMessage',
      { location: { latitude: 42.87, longitude: 74.59 } },
    ],
    ['a contact', 'vcard', 'contactMessage', { vCards: ['BEGIN:VCARD\nFN:Тест\nEND:VCARD'] }],
    ['a poll', 'poll', 'pollCreationMessageV3', {}],
    ['an event', 'event', 'eventMessage', {}],
  ])(
    'reads %s as `other` without text, never as an empty text',
    async (_name, mediaType, kind, extra) => {
      const chat = `${await listed()}@c.us`;

      const updates = await reader.read(
        stored(envelope('message.any', gowsMessage({ chat, mediaType, kind, extra }))),
      );

      expect(updates).toMatchObject([
        { kind: 'inbound', message: { type: 'other', text: null, attachments: [] } },
      ]);
    },
  );

  it('reads a message without text or file of a form nobody knows as `other`, and a text as a text', async () => {
    const chat = `${await listed()}@c.us`;

    const [unknown] = await reader.read(stored(envelope('message.any', wamessage({ chat }))));
    const [text] = await reader.read(
      stored(envelope('message.any', wamessage({ chat, body: 'Здравствуйте' }))),
    );

    expect(unknown).toMatchObject({ kind: 'inbound', message: { type: 'other', text: null } });
    expect(text).toMatchObject({
      kind: 'inbound',
      message: { type: 'text', text: 'Здравствуйте' },
    });
  });

  it('reads how far WhatsApp had brought a message from the phone: delivered or read, nothing less', async () => {
    const chat = `${await listed()}@c.us`;
    const read = async (ack: unknown) => {
      const message = { ...wamessage({ chat, fromMe: true, body: 'Ответ с телефона' }), ack };
      const [update] = await reader.read(stored(envelope('message.any', message)));
      if (update?.kind !== 'from-phone') throw new Error(`read as ${update?.kind}`);
      return update.message;
    };

    expect((await read(2)).status).toBe('delivered');
    expect((await read(3)).status).toBe('read');
    expect((await read(4)).status).toBe('read');
    for (const ack of [-1, 0, 1, null, 'DEVICE', 2.5]) {
      expect(await read(ack)).not.toHaveProperty('status');
    }
  });

  it('stores a message from the phone with the status WhatsApp gave it, and `sent` without one', async () => {
    const number = await listed();
    const chat = `${number}@c.us`;
    const store = new ConversationsStore(pool, new ContactAllowList(settingsOf(number)));

    const statuses = [];
    for (const ack of [2, 1]) {
      const message = { ...wamessage({ chat, fromMe: true, body: 'Ответ с телефона' }), ack };
      const [update] = await reader.read(stored(envelope('message.any', message)));
      if (update?.kind !== 'from-phone') throw new Error(`read as ${update?.kind}`);
      const outcome = await store.recordFromPhone(update.message);
      if (outcome.outcome === 'refused') throw new Error('refused');
      customers.add(outcome.customerId);
      const [row] = await db
        .select({ status: messages.status })
        .from(messages)
        .where(eq(messages.id, outcome.messageId));
      statuses.push(row?.status);
    }

    expect(statuses).toEqual(['delivered', 'sent']);
  });

  it('adds no event for the head of an album, and keeps the status of a message from the phone', async () => {
    const number = await listed();
    const chat = `${number}@c.us`;
    const [headId, phoneId] = [messageIdOf(), messageIdOf()];
    const seconds = Math.floor(Date.now() / 1000) - 60;
    const items = [
      albumHead({ chat, id: headId, timestamp: seconds }),
      {
        ...wamessage({ chat, id: phoneId, fromMe: true, body: 'Ответ', timestamp: seconds }),
        to: null,
        ack: 2,
      },
    ];
    const client = {
      session: () => Promise.resolve({ status: 'WORKING' }),
      recentMessages: (chatId: string) => Promise.resolve(chatId === chat ? items : []),
    } as unknown as WahaClient;
    const logger = { info: () => undefined, warn: () => undefined } as unknown as PinoLogger;

    await new WhatsAppReconciler(
      client,
      db,
      watch,
      contacts,
      settingsOf(number),
      queue,
      logger,
    ).run();

    const eventOf = (id: string) =>
      db
        .select()
        .from(channelEvents)
        .where(eq(channelEvents.sourceId, `${RECONCILE_SOURCE_PREFIX}${id}`));
    expect(await eventOf(headId)).toEqual([]);
    const [event] = await eventOf(phoneId);
    expect(
      await reader.read({ id: event!.id, event: event!.event, payload: event!.payload }),
    ).toMatchObject([
      { kind: 'from-phone', message: { externalId: phoneId, status: 'delivered' } },
    ]);
  });
});
