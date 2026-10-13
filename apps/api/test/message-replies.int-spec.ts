import { randomUUID } from 'node:crypto';
import { eq, inArray, sql } from 'drizzle-orm';
import type { PinoLogger } from 'nestjs-pino';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, inject, it } from 'vitest';
import { MessageSender } from '../src/channels/message-sender.js';
import { OutgoingMessages } from '../src/channels/outgoing-messages.js';
import type { SendPace } from '../src/channels/send-pace.js';
import { WahaEventReader } from '../src/channels/whatsapp/waha-events.js';
import { WhatsAppContacts } from '../src/channels/whatsapp/whatsapp-contacts.js';
import { loadConfig } from '../src/config/config.js';
import { ContactAllowList } from '../src/conversations/contact-allow-list.js';
import { ConversationsStore } from '../src/conversations/conversations-store.js';
import { createDb, createPool, type Db } from '../src/db/client.js';
import {
  conversations,
  customers,
  managers,
  messages,
  whatsappContacts,
  whatsappSession,
} from '../src/db/schema.js';
import { createBoss } from '../src/queue/pg-boss.js';
import { QueueService } from '../src/queue/queue.module.js';
import { SettingsService } from '../src/settings/settings.service.js';
import { TestChannel } from './support/test-channel.js';
import { messageAny, messageIdOf } from './support/waha-events.js';
import { settingsStub } from './support/worker-test-module.js';

/** A number of this file: tests of other files never list it. */
const numberOf = () => `9967${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`;
const UNLIMITED: SendPace = { perMinute: 1_000, perContactHour: 1_000, gapMs: 0, gapJitterMs: 0 };

/** A reply to a particular message, quoted (stage 3, live fixes). */
describe('replies to a message', () => {
  let pool: pg.Pool;
  let db: Db;
  let queue: QueueService;
  let channel: TestChannel;
  let managerId: string;
  const created = new Set<string>();
  const numbers: string[] = [];
  const logger = { info: () => undefined, warn: () => undefined } as unknown as PinoLogger;

  const allowListOf = (listed: string[]) =>
    new ContactAllowList(
      new SettingsService(
        { load: () => Promise.resolve([{ key: 'whatsapp.allowedNumbers', value: listed }]) },
        { warn: () => undefined },
      ),
    );
  const store = (phone: string) => new ConversationsStore(pool, allowListOf([phone]));
  const outgoing = (phone: string) =>
    new OutgoingMessages(pool, allowListOf([phone]), queue, settingsStub({ 'ai.enabled': true }));

  /** A message of the customer, stored as the webhook would. */
  const inbound = async (phone: string, values: { replyTo?: string } = {}) => {
    const externalId = messageIdOf();
    const outcome = await store(phone).recordInbound({
      channel: 'whatsapp',
      identities: [{ kind: 'phone', externalId: phone }],
      externalId,
      type: 'text',
      text: 'Хочу в Анталью',
      occurredAt: new Date(),
      ...values,
    });
    if (outcome.outcome === 'refused') throw new Error('refused');
    created.add(outcome.customerId);
    return { ...outcome, externalId };
  };
  const messageOf = async (id: string) =>
    (await db.select().from(messages).where(eq(messages.id, id)))[0]!;

  beforeAll(async () => {
    pool = createPool(
      loadConfig({ DATABASE_URL: inject('databaseUrl') }),
      'amin-test',
      () => undefined,
    );
    db = createDb(pool);
    queue = new QueueService(createBoss({ pool, role: 'web' }));
    const [manager] = await db
      .insert(managers)
      .values({
        email: `replies-${randomUUID()}@example.test`,
        name: 'Менеджер',
        passwordHash: 'scrypt$placeholder',
        role: 'manager',
      })
      .returning({ id: managers.id });
    managerId = manager!.id;
  });

  beforeEach(() => {
    channel = new TestChannel();
  });

  afterEach(async () => {
    if (created.size > 0) {
      const ids = (
        await db
          .select({ id: messages.id })
          .from(messages)
          .innerJoin(conversations, eq(conversations.id, messages.conversationId))
          .where(inArray(conversations.customerId, [...created]))
      ).map((row) => row.id);
      if (ids.length > 0) {
        await db.execute(
          sql`DELETE FROM pgboss.job WHERE name = 'message.send' AND data ->> 'messageId' IN ${ids}`,
        );
      }
      await db.delete(conversations).where(inArray(conversations.customerId, [...created]));
      await db.delete(customers).where(inArray(customers.id, [...created]));
      created.clear();
    }
    if (numbers.length > 0) {
      await db.delete(whatsappContacts).where(inArray(whatsappContacts.number, numbers));
      numbers.length = 0;
    }
    await db.delete(whatsappSession).where(eq(whatsappSession.name, 'default'));
  });

  afterAll(async () => {
    await db.delete(managers).where(eq(managers.id, managerId));
    await pool.end();
  });

  it('reads the message a WhatsApp message quotes, and a quote of another form as none', async () => {
    const contacts = new WhatsAppContacts(db);
    await contacts.markConnected(new Date('2020-01-01T00:00:00Z'));
    const number = numberOf();
    numbers.push(number);
    await contacts.save({ number, lid: null, preexisting: false });
    const chat = `${number}@c.us`;
    const quotedId = messageIdOf();
    const withQuote = (replyTo: unknown) => {
      const event = messageAny({ chat, body: 'Да, на неделю' });
      return {
        id: randomUUID(),
        event: 'message.any',
        payload: { timestamp: event.timestamp, payload: { ...event.payload, replyTo } },
      };
    };
    const reader = new WahaEventReader(contacts);

    const [serialized] = await reader.read(
      withQuote({ id: `false_${chat}_${quotedId}`, participant: chat, body: 'Хочу в Анталью' }),
    );
    const [bare] = await reader.read(withQuote({ id: quotedId }));
    const [other] = await reader.read(withQuote({ id: 7 }));

    expect(serialized).toMatchObject({ kind: 'inbound', message: { replyTo: quotedId } });
    expect(bare).toMatchObject({ kind: 'inbound', message: { replyTo: quotedId } });
    expect(other).toMatchObject({ kind: 'inbound' });
    expect(other).not.toHaveProperty('message.replyTo');
  });

  it('links a message to the one it quotes when that one is stored in the same conversation', async () => {
    const phone = numberOf();
    const first = await inbound(phone);

    const answer = await inbound(phone, { replyTo: first.externalId });
    const unknown = await inbound(phone, { replyTo: messageIdOf() });
    const elsewhere = await inbound(numberOf(), { replyTo: first.externalId });

    expect((await messageOf(answer.messageId)).replyToId).toBe(first.messageId);
    expect((await messageOf(unknown.messageId)).replyToId).toBeNull();
    expect((await messageOf(elsewhere.messageId)).replyToId).toBeNull();
  });

  it("queues a manager's reply that quotes a message WhatsApp has, and no other", async () => {
    const phone = numberOf();
    const first = await inbound(phone);
    const quoted = await outgoing(phone).queueReply({
      conversationId: first.conversationId,
      author: 'manager',
      managerId,
      text: 'Есть тур',
      replyToId: first.messageId,
    });
    if (quoted.outcome !== 'queued') throw new Error(quoted.outcome);

    // The reply above has no id of WhatsApp yet; a message of another conversation is none.
    const notSent = await outgoing(phone).queueReply({
      conversationId: first.conversationId,
      author: 'manager',
      managerId,
      text: 'Уточню',
      replyToId: quoted.messageId,
    });
    const other = await inbound(numberOf());
    const elsewhere = await outgoing(phone).queueReply({
      conversationId: first.conversationId,
      author: 'manager',
      managerId,
      text: 'Уточню',
      replyToId: other.messageId,
    });

    expect((await messageOf(quoted.messageId)).replyToId).toBe(first.messageId);
    expect(notSent).toEqual({ outcome: 'no-target' });
    expect(elsewhere).toEqual({ outcome: 'no-target' });
  });

  it('hands the channel the id of the quoted message and whose it is', async () => {
    const phone = numberOf();
    const first = await inbound(phone);
    const reply = await outgoing(phone).queueReply({
      conversationId: first.conversationId,
      author: 'manager',
      managerId,
      text: 'Есть тур',
      replyToId: first.messageId,
    });
    if (reply.outcome !== 'queued') throw new Error(reply.outcome);
    const sender = new MessageSender(
      db,
      pool,
      [channel],
      allowListOf([phone]),
      queue,
      UNLIMITED,
      logger,
    );

    await sender.send(reply.messageId, false);

    expect(channel.sent).toEqual([
      expect.objectContaining({
        messageId: reply.messageId,
        replyTo: { externalId: first.externalId, fromMe: false },
      }),
    ]);
  });
});
