import { randomUUID } from 'node:crypto';
import { eq, inArray, like, sql } from 'drizzle-orm';
import type { PinoLogger } from 'nestjs-pino';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, inject, it } from 'vitest';
import { ChannelEventShapeError } from '../src/channels/channel-gateway.js';
import { ChannelWatch } from '../src/channels/channel-watch.js';
import type { WahaClient } from '../src/channels/whatsapp/waha-client.js';
import { WahaEventReader } from '../src/channels/whatsapp/waha-events.js';
import { WhatsAppContacts } from '../src/channels/whatsapp/whatsapp-contacts.js';
import {
  RECONCILE_SOURCE_PREFIX,
  WhatsAppReconciler,
} from '../src/channels/whatsapp/whatsapp-reconcile.js';
import { loadConfig } from '../src/config/config.js';
import { ContactPolicy } from '../src/conversations/contact-policy.js';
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
import {
  ME,
  messageAck,
  messageAny,
  messageEdited,
  messageIdOf,
  messageReaction,
  messageRevoked,
  wamessage,
} from './support/waha-events.js';

/** Numbers of this file: tests of other files never list them. */
const tail = () => String(Math.floor(Math.random() * 1e8)).padStart(8, '0');
const numberOf = () => `9963${tail()}`;
const lidOf = () => `66${tail()}${tail()}`.slice(0, 15);

/** An event as the webhook stored it: the envelope without `me` and `environment`. */
function stored(envelope: Record<string, unknown> & { event: string }) {
  const kept: Record<string, unknown> = { ...envelope };
  delete kept['me'];
  delete kept['environment'];
  return { id: randomUUID(), event: envelope.event, payload: kept };
}

/**
 * The documented event as GOWS gave it on the live number (2026-10-11): `to` is null either way —
 * the chat of our own message is only in its id; `from` is the chat either way (2026-10-12: our
 * own message from the phone is `from` the customer's chat, by LID or by number, not the account).
 */
function gows<T extends { payload: Record<string, unknown> }>(envelope: T): T {
  return { ...envelope, payload: { ...envelope.payload, to: null } };
}

/** A deletion as GOWS gives it: the message that replaced the deleted one has no `to`. */
function gowsRevoked<T extends { payload: Record<string, unknown> }>(envelope: T): T {
  const after = envelope.payload['after'] as Record<string, unknown>;
  return { ...envelope, payload: { ...envelope.payload, after: { ...after, to: null } } };
}

describe('the events of WAHA in the forms GOWS gives (seen on the live number, 2026-10-11)', () => {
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
    const lid = lidOf();
    numbers.push(number);
    await contacts.save({ number, lid, preexisting: false });
    return { number, lid };
  };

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

  it("reads the customer's message by the LID of a listed number, with no `to`: the message the webhook dropped live", async () => {
    const { number, lid } = await listed();
    const id = messageIdOf();

    const updates = await reader.read(
      stored(gows(messageAny({ chat: `${lid}@lid`, id, body: 'Здравствуйте' }))),
    );

    expect(updates).toMatchObject([
      {
        kind: 'inbound',
        message: {
          identities: [
            { kind: 'phone', externalId: number },
            { kind: 'lid', externalId: lid },
          ],
          externalId: id,
          text: 'Здравствуйте',
        },
      },
    ]);
  });

  it("reads a message from the phone as the listed customer's, by the chat its id names, never the account's", async () => {
    const { number, lid } = await listed();

    for (const chat of [`${number}@c.us`, `${lid}@lid`]) {
      const id = messageIdOf();
      const [update] = await reader.read(
        stored(gows(messageAny({ chat, id, fromMe: true, body: 'Ответ с телефона' }))),
      );
      expect(update).toMatchObject({
        kind: 'from-phone',
        message: {
          externalId: id,
          identities: [
            { kind: 'phone', externalId: number },
            { kind: 'lid', externalId: lid },
          ],
        },
      });
      expect(JSON.stringify(update)).not.toContain(ME.id.split('@')[0]);
    }
  });

  it('reads the receipt, the edit, the deletion and the reaction with no `to`', async () => {
    const { number, lid } = await listed();
    const chat = `${number}@c.us`;
    const id = messageIdOf();
    const ref = { channel: 'whatsapp', account: 1, externalId: id };

    expect(await reader.read(stored(gows(messageAck(chat, id, 3))))).toEqual([
      { kind: 'status', ref, status: 'read' },
    ]);
    expect(
      await reader.read(
        stored(
          gows(
            messageEdited({
              chat: `${lid}@lid`,
              editedId: id,
              body: 'Нужен тур на двоих',
              timestamp: 1_791_619_260,
            }),
          ),
        ),
      ),
    ).toEqual([
      { kind: 'edit', ref, text: 'Нужен тур на двоих', editedAt: new Date(1_791_619_260_000) },
    ]);
    expect(
      await reader.read(
        stored(gowsRevoked(messageRevoked({ chat, revokedId: id, timestamp: 1_791_619_300 }))),
      ),
    ).toEqual([{ kind: 'revoke', ref, revokedAt: new Date(1_791_619_300_000) }]);
    expect(
      await reader.read(
        stored(
          gows(
            messageReaction({
              chat: `${lid}@lid`,
              emoji: '👍',
              reactedTo: `true_${chat}_${id}`,
              timestamp: 1_791_619_400,
            }),
          ),
        ),
      ),
    ).toEqual([{ kind: 'reaction', ref, emoji: '👍', reactedAt: new Date(1_791_619_400_000) }]);
  });

  it('refuses a message from the phone whose id names no chat, naming only our id of the event', async () => {
    const { number } = await listed();
    const event = stored(gows(messageAny({ chat: `${number}@c.us`, fromMe: true })));
    (event.payload['payload'] as { id: string }).id = messageIdOf();

    const failure = await reader.read(event).catch((error: unknown) => error);

    expect(failure).toBeInstanceOf(ChannelEventShapeError);
    expect((failure as Error).message).toBe(
      `the channel event ${event.id} has a form its gateway does not read`,
    );
  });

  // A number not on the list is the data layer's to refuse (ContactPolicy), as in part 3.
  it('drops, saying why, a message of a group, the statuses or a channel, either way', async () => {
    for (const chat of [
      '120363000000000000@g.us',
      'status@broadcast',
      '120363000000000001@newsletter',
    ]) {
      for (const fromMe of [false, true]) {
        expect(
          await reader.read(stored(gows(messageAny({ chat, fromMe, body: 'текст' })))),
        ).toEqual([{ kind: 'dropped', reason: 'unknown-chat' }]);
      }
    }
  });

  it("adds a message from the phone that WAHA lists with no `to`, read as the customer's", async () => {
    const { number, lid } = await listed();
    const chat = `${number}@c.us`;
    const id = messageIdOf();
    const message = {
      ...wamessage({ chat, id, fromMe: true, body: 'Ответ с телефона' }),
      to: null,
    };
    const client = {
      session: () => Promise.resolve({ status: 'WORKING' }),
      recentMessages: (chatId: string) => Promise.resolve(chatId === chat ? [message] : []),
    } as unknown as WahaClient;
    const logger = { info: () => undefined, warn: () => undefined } as unknown as PinoLogger;
    const settings = new SettingsService(
      { load: () => Promise.resolve([{ key: 'whatsapp.allowedNumbers', value: [number] }]) },
      { warn: () => undefined },
    );

    await new WhatsAppReconciler(client, db, watch, contacts, settings, queue, logger).run();

    const [event] = await db
      .select()
      .from(channelEvents)
      .where(eq(channelEvents.sourceId, `${RECONCILE_SOURCE_PREFIX}${id}`));
    expect(event).toBeDefined();
    expect(
      await reader.read({ id: event!.id, event: event!.event, payload: event!.payload }),
    ).toMatchObject([
      {
        kind: 'from-phone',
        message: {
          externalId: id,
          identities: [
            { kind: 'phone', externalId: number },
            { kind: 'lid', externalId: lid },
          ],
        },
      },
    ]);
  });

  it('reads an empty side as none, as the webhook does: the chat its id names', async () => {
    const { number } = await listed();
    const chat = `${number}@c.us`;
    const id = messageIdOf();
    const message = stored(messageAny({ chat, id, fromMe: true, body: 'Ответ с телефона' }));
    (message.payload['payload'] as Record<string, unknown>)['to'] = '';
    const receipt = stored(messageAck(chat, id, 3));
    Object.assign(receipt.payload['payload'] as Record<string, unknown>, { from: '', to: '' });

    expect(await reader.read(message)).toMatchObject([
      { kind: 'from-phone', message: { externalId: id } },
    ]);
    expect(await reader.read(receipt)).toEqual([
      { kind: 'status', ref: { channel: 'whatsapp', account: 1, externalId: id }, status: 'read' },
    ]);
  });

  it("stores a message from the phone whose `from` is the chat itself (seen live, 2026-10-12) as the manager's", async () => {
    const { number, lid } = await listed();
    const store = new ConversationsStore(
      pool,
      new ContactPolicy(
        new SettingsService(
          { load: () => Promise.resolve([{ key: 'whatsapp.allowedNumbers', value: [number] }]) },
          { warn: () => undefined },
        ),
      ),
    );

    for (const chat of [`${lid}@lid`, `${number}@c.us`]) {
      const id = messageIdOf();
      const event = stored(gows(messageAny({ chat, id, fromMe: true, body: 'Ответ с телефона' })));
      expect((event.payload['payload'] as Record<string, unknown>)['from']).toBe(chat);

      const [update] = await reader.read(event);
      if (update?.kind !== 'from-phone') throw new Error(`read as ${update?.kind}`);
      const outcome = await store.recordFromPhone(update.message);
      if (outcome.outcome === 'refused') throw new Error('refused');
      customers.add(outcome.customerId);

      const [row] = await db.select().from(messages).where(eq(messages.id, outcome.messageId));
      expect(row).toMatchObject({ direction: 'out', author: 'manager', externalId: id });
    }
  });
});
