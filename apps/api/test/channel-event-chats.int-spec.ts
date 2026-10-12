import { randomUUID } from 'node:crypto';
import { inArray, sql } from 'drizzle-orm';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, inject, it } from 'vitest';
import { chatsOf, LOST_SETTLE_MS, LostMessages } from '../src/channels/whatsapp/lost-messages.js';
import { canonicalMessageId, chatIdOf, chatOf } from '../src/channels/whatsapp/waha-ids.js';
import { WhatsAppContacts } from '../src/channels/whatsapp/whatsapp-contacts.js';
import { RECONCILE_SOURCE_PREFIX } from '../src/channels/whatsapp/whatsapp-reconcile.js';
import { loadConfig } from '../src/config/config.js';
import { createDb, createPool, type Db } from '../src/db/client.js';
import {
  channelEvents,
  conversations,
  customers,
  messages,
  whatsappContacts,
} from '../src/db/schema.js';
import { SettingsService } from '../src/settings/settings.service.js';
import { messageIdOf, wamessage } from './support/waha-events.js';

/** Numbers of this file: tests of other files never list them. */
const tail = () => String(Math.floor(Math.random() * 1e8)).padStart(8, '0');
const numberOf = () => `9967${tail()}`;
const lidOf = () => `55${tail()}${tail()}`.slice(0, 15);
const MINUTE = 60_000;

/** The chat of a payload as WahaEventReader reads it, in the one form the SQL function gives. */
function chatAsRead(payload: Parameters<typeof chatIdOf>[0]): string | null {
  const chatId = chatIdOf(payload);
  if (chatId === undefined) return null;
  const chat = chatOf(chatId);
  if (chat.kind === 'phone') return `${chat.number}@c.us`;
  if (chat.kind === 'lid') return `${chat.lid}@lid`;
  return null;
}

/** The stored message events of WhatsApp by their chat (stage 3, part 4c; migration 0021). */
describe('the lost messages of a chat', () => {
  let pool: pg.Pool;
  let db: Db;
  let contacts: WhatsAppContacts;
  let listed: string[] = [];
  let lost: LostMessages;
  const events: string[] = [];
  const created: string[] = [];
  const numbers: string[] = [];

  /** Stores a `message.any` as the webhook (or, with `reconcile`, the reconcile) did. */
  const event = async (
    message: Record<string, unknown> & { id: string },
    options: { processed?: boolean; receivedAt?: Date; reconcile?: boolean } = {},
  ) => {
    const receivedAt = options.receivedAt ?? new Date();
    const [row] = await db
      .insert(channelEvents)
      .values({
        channel: 'whatsapp',
        sourceId: options.reconcile
          ? `${RECONCILE_SOURCE_PREFIX}${canonicalMessageId(message.id)!}`
          : `evt_${randomUUID()}`,
        event: 'message.any',
        payload: { timestamp: receivedAt.getTime(), payload: message },
        receivedAt,
        processedAt: options.processed === false ? null : receivedAt,
      })
      .returning({ id: channelEvents.id });
    events.push(row!.id);
    return row!.id;
  };

  /** A message of `chat` stored in the conversations, by its WhatsApp id. */
  const storedMessage = async (externalId: string) => {
    const [customer] = await db.insert(customers).values({}).returning();
    created.push(customer!.id);
    const [conversation] = await db
      .insert(conversations)
      .values({ customerId: customer!.id, channel: 'whatsapp', mode: 'ai' })
      .returning();
    await db.insert(messages).values({
      conversationId: conversation!.id,
      channel: 'whatsapp',
      direction: 'in',
      author: 'customer',
      type: 'text',
      text: 'Здравствуйте',
      externalId,
      status: 'received',
      occurredAt: new Date(),
    });
  };

  beforeAll(() => {
    pool = createPool(
      loadConfig({ DATABASE_URL: inject('databaseUrl') }),
      'amin-test',
      () => undefined,
    );
    db = createDb(pool);
    contacts = new WhatsAppContacts(db);
    lost = new LostMessages(
      db,
      new SettingsService(
        { load: () => Promise.resolve([{ key: 'whatsapp.allowedNumbers', value: listed }]) },
        { warn: () => undefined },
      ),
      contacts,
    );
  });

  afterEach(async () => {
    if (events.length > 0) await db.delete(channelEvents).where(inArray(channelEvents.id, events));
    if (created.length > 0) {
      await db.delete(conversations).where(inArray(conversations.customerId, created));
      await db.delete(customers).where(inArray(customers.id, created));
    }
    if (numbers.length > 0) {
      await db.delete(whatsappContacts).where(inArray(whatsappContacts.number, numbers));
    }
    await db.execute(sql`DELETE FROM whatsapp_session WHERE name = 'default'`);
    events.length = 0;
    created.length = 0;
    numbers.length = 0;
    listed = [];
  });

  afterAll(async () => {
    await pool.end();
  });

  it('reads the chat and the id of a message event as the reader of WAHA does', async () => {
    const number = numberOf();
    const lid = lidOf();
    const id = messageIdOf();
    const forms = [
      // The customer, by number and by LID (with a device), as the OpenAPI and GOWS give them.
      wamessage({ chat: `${number}@c.us`, id }),
      { ...wamessage({ chat: `${lid}@lid`, id }), from: `${lid}:7@lid` },
      { ...wamessage({ chat: `${number}@c.us`, id }), from: `${number}:12@s.whatsapp.net` },
      // Ours from the phone in GOWS: `from` is the chat itself, `to` null.
      { ...wamessage({ chat: `${lid}@lid`, id, fromMe: true }), to: null },
      // Ours with both sides empty: only the id names the chat.
      { ...wamessage({ chat: `${number}@c.us`, id, fromMe: true }), from: '', to: '' },
      // A bare id, and chats that are never a person's.
      { ...wamessage({ chat: `${number}@c.us` }), id },
      wamessage({ chat: '120363012345678901@g.us', id }),
      wamessage({ chat: 'status@broadcast', id }),
      { ...wamessage({ chat: `${number}@c.us`, id }), id: 'not an id' },
    ];

    for (const message of forms) {
      const { rows } = await db.execute<{ chat: string | null; id: string | null }>(
        sql`SELECT waha_event_chat(${JSON.stringify({ payload: message })}::jsonb) AS chat,
          waha_event_message_id(${JSON.stringify({ payload: message })}::jsonb) AS id`,
      );
      expect(rows[0]).toEqual({
        chat: chatAsRead(message),
        id: canonicalMessageId(message.id) ?? null,
      });
    }
  });

  it('finds the events of a chat whose message is not stored, once per message, oldest first', async () => {
    const number = numberOf();
    const lid = lidOf();
    const now = new Date();
    const ago = (minutes: number) => new Date(now.getTime() - minutes * MINUTE);
    const [lostOne, lostTwo, kept, fresh, other] = [1, 2, 3, 4, 5].map(() => messageIdOf());
    // Lost: the webhook's event and the reconcile's of one message, by number.
    const webhook = await event(wamessage({ chat: `${number}@c.us`, id: lostOne! }), {
      receivedAt: ago(50),
    });
    await event(wamessage({ chat: `${number}@c.us`, id: lostOne! }), {
      receivedAt: ago(40),
      reconcile: true,
    });
    // Lost: ours from the phone, by LID, its job long gone (never processed).
    const fromPhone = await event(
      { ...wamessage({ chat: `${lid}@lid`, id: lostTwo!, fromMe: true }), to: null },
      { processed: false, receivedAt: new Date(now.getTime() - LOST_SETTLE_MS - MINUTE) },
    );
    // Stored; on its way; another chat.
    await event(wamessage({ chat: `${number}@c.us`, id: kept! }), { receivedAt: ago(30) });
    await storedMessage(kept!);
    await event(wamessage({ chat: `${number}@c.us`, id: fresh! }), {
      processed: false,
      receivedAt: ago(1),
    });
    await event(wamessage({ chat: `${numberOf()}@c.us`, id: other! }), { receivedAt: ago(20) });

    expect(await lost.events(chatsOf([number], [lid]), now)).toEqual([webhook, fromPhone]);
    expect(await lost.events(chatsOf([number], []), now)).toEqual([webhook]);
    expect(await lost.events([], now)).toEqual([]);
  });

  it("finds the event of a stored message, the webhook's before the reconcile's", async () => {
    const number = numberOf();
    const id = messageIdOf();
    await event(wamessage({ chat: `${number}@c.us`, id }), { reconcile: true });
    const webhook = await event(wamessage({ chat: `${number}@c.us`, id }), {
      receivedAt: new Date(Date.now() + 1_000),
    });

    expect(await lost.eventOf(chatsOf([number], []), id)).toBe(webhook);
    expect(await lost.eventOf(chatsOf([numberOf()], []), id)).toBeUndefined();
  });

  it('counts the messages of the listed chats lost within the last day, written since the connection', async () => {
    const number = numberOf();
    const lid = lidOf();
    numbers.push(number);
    listed = [number];
    await contacts.save({ number, lid, preexisting: false });
    const connectedAt = new Date(Date.now() - 3 * 24 * 60 * MINUTE);
    await contacts.markConnected(connectedAt);
    const seconds = Math.floor(Date.now() / 1000);
    const one = messageIdOf();
    // Counted once: the webhook's and the reconcile's event of one message, and one by LID.
    await event(wamessage({ chat: `${number}@c.us`, id: one, timestamp: seconds }));
    await event(wamessage({ chat: `${number}@c.us`, id: one, timestamp: seconds }), {
      reconcile: true,
    });
    await event({
      ...wamessage({ chat: `${lid}@lid`, fromMe: true, timestamp: seconds }),
      to: null,
    });
    // Not counted: older than a day; history from before the connection; not processed; stored.
    await event(wamessage({ chat: `${number}@c.us` }), {
      receivedAt: new Date(Date.now() - 25 * 60 * MINUTE),
    });
    await event(
      wamessage({
        chat: `${number}@c.us`,
        timestamp: Math.floor(connectedAt.getTime() / 1000) - 60,
      }),
    );
    await event(wamessage({ chat: `${number}@c.us` }), { processed: false });
    const kept = messageIdOf();
    await event(wamessage({ chat: `${number}@c.us`, id: kept }));
    await storedMessage(kept);

    expect(await lost.countListed()).toBe(2);
    listed = [];
    expect(await lost.countListed()).toBe(0);
  });

  it('looks the events of a chat up through their index', async () => {
    const plan = await db.transaction(async (tx) => {
      await tx.execute(sql`SET LOCAL enable_seqscan = off`);
      return tx.execute<{ 'QUERY PLAN': string }>(
        sql`EXPLAIN SELECT id FROM channel_events
          WHERE channel = 'whatsapp' AND event = 'message.any'
            AND waha_event_chat(payload) IN ('996700000001@c.us', '55000000000001@lid')`,
      );
    });

    expect(plan.rows.map((row) => row['QUERY PLAN']).join('\n')).toContain(
      'channel_events_message_chat_idx',
    );
  });
});
