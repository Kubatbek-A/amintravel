import { randomUUID } from 'node:crypto';
import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import type { PinoLogger } from 'nestjs-pino';
import pg from 'pg';
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  inject,
  it,
  vi,
} from 'vitest';
import { MessageSender } from '../src/channels/message-sender.js';
import { OutgoingMessages } from '../src/channels/outgoing-messages.js';
import type { SendPace } from '../src/channels/send-pace.js';
import { loadConfig } from '../src/config/config.js';
import { ContactAllowList } from '../src/conversations/contact-allow-list.js';
import { ConversationModes } from '../src/conversations/conversation-modes.js';
import { ConversationsStore } from '../src/conversations/conversations-store.js';
import { CHANGES_CHANNEL } from '../src/db/change-notifications.js';
import { createDb, createPool, type Db } from '../src/db/client.js';
import { conversations, customers, managers, messages } from '../src/db/schema.js';
import { createBoss } from '../src/queue/pg-boss.js';
import { QueueService } from '../src/queue/queue.module.js';
import { SettingsService } from '../src/settings/settings.service.js';
import { TestChannel } from './support/test-channel.js';
import { settingsStub } from './support/worker-test-module.js';

/** A number of this file: tests of other files never list it. */
const numberOf = () => `9969${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`;
const LAST = 'Заявка оформлена. Менеджер свяжется с вами в течение часа.';
const UNLIMITED: SendPace = { perMinute: 1_000, perContactHour: 1_000, gapMs: 0, gapJitterMs: 0 };

/**
 * The AI's last reply before a manager (stage 4, part 3; the carry-over of stage 3 «передача после
 * заявки пропускает ответ ИИ»): queued with the change of the mode in one transaction, and sent in
 * `human`, unless a manager answers first.
 */
describe("the AI's last reply before a manager", () => {
  let pool: pg.Pool;
  let db: Db;
  let queue: QueueService;
  let listener: pg.Client;
  let channel: TestChannel;
  let managerId: string;
  const created = new Set<string>();
  const received: Record<string, unknown>[] = [];
  const logger = { info: () => undefined, warn: () => undefined } as unknown as PinoLogger;

  const allowListOf = (numbers: string[]) =>
    new ContactAllowList(
      new SettingsService(
        { load: () => Promise.resolve([{ key: 'whatsapp.allowedNumbers', value: numbers }]) },
        { warn: () => undefined },
      ),
    );
  const outgoing = (phone: string) =>
    new OutgoingMessages(pool, allowListOf([phone]), queue, settingsStub({ 'ai.enabled': true }));
  const sender = (phone: string) =>
    new MessageSender(db, pool, [channel], allowListOf([phone]), queue, UNLIMITED, logger);
  /** A conversation the customer started, in `ai` mode. */
  const conversationWith = async (phone: string) => {
    const outcome = await new ConversationsStore(pool, allowListOf([phone])).recordInbound({
      channel: 'whatsapp',
      identities: [{ kind: 'phone', externalId: phone }],
      externalId: `test-handoff-${randomUUID()}`,
      type: 'text',
      text: 'Беру первый вариант, Айгуль',
      occurredAt: new Date('2026-01-13T08:00:00Z'),
    });
    if (outcome.outcome === 'refused') throw new Error('refused');
    created.add(outcome.customerId);
    return outcome.conversationId;
  };
  const lastReply = async (phone: string, conversationId: string) => {
    const outcome = await outgoing(phone).queueReply({
      conversationId,
      author: 'ai',
      text: LAST,
      handoff: { reason: 'lead', leadId: randomUUID() },
    });
    if (outcome.outcome !== 'queued') throw new Error(outcome.outcome);
    return outcome.messageId;
  };
  /** A manager's message from the phone, written at `occurredAt`. */
  const fromPhone = (phone: string, occurredAt: Date) =>
    new ConversationsStore(pool, allowListOf([phone])).recordFromPhone({
      channel: 'whatsapp',
      identities: [{ kind: 'phone', externalId: phone }],
      externalId: `test-handoff-${randomUUID()}`,
      type: 'text',
      text: 'Добрый день, это менеджер',
      occurredAt,
    });
  const messageOf = async (id: string) =>
    (await db.select().from(messages).where(eq(messages.id, id)))[0]!;
  const conversationOf = async (id: string) =>
    (await db.select().from(conversations).where(eq(conversations.id, id)))[0]!;
  const notesOf = async (conversationId: string) =>
    (
      await db
        .select({ text: messages.text })
        .from(messages)
        .where(and(eq(messages.conversationId, conversationId), eq(messages.author, 'system')))
        .orderBy(asc(messages.occurredAt), asc(messages.id))
    ).map((row) => row.text);
  /** What was announced of the conversation so far; a marker sent after it comes after it. */
  const announcedOf = async (conversationId: string) => {
    const marker = randomUUID();
    await pool.query('SELECT pg_notify($1, $2)', [CHANGES_CHANNEL, JSON.stringify({ marker })]);
    await vi.waitFor(() => expect(received).toContainEqual({ marker }));
    return received
      .splice(0)
      .filter(
        (entry) => entry.conversationId === conversationId && entry.type === 'conversation.handoff',
      );
  };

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
        email: `handoff-${randomUUID()}@example.test`,
        name: 'Айпери',
        passwordHash: 'scrypt$placeholder',
        role: 'manager',
      })
      .returning({ id: managers.id });
    managerId = manager!.id;
    listener = new pg.Client({ connectionString: inject('databaseUrl') });
    await listener.connect();
    listener.on('notification', (notification) => {
      if (notification.channel !== CHANGES_CHANNEL) return;
      received.push(JSON.parse(notification.payload ?? 'null') as Record<string, unknown>);
    });
    await listener.query(`LISTEN ${CHANGES_CHANNEL}`);
  });

  beforeEach(() => {
    channel = new TestChannel();
  });

  afterEach(async () => {
    if (created.size > 0) {
      await db.execute(
        sql`DELETE FROM pgboss.job WHERE name = 'message.send' AND data ->> 'messageId' IN (SELECT m.id::text FROM messages m JOIN conversations c ON c.id = m.conversation_id WHERE c.customer_id IN ${[...created]})`,
      );
      await db.delete(conversations).where(inArray(conversations.customerId, [...created]));
      await db.delete(customers).where(inArray(customers.id, [...created]));
      created.clear();
    }
    received.length = 0;
  });

  afterAll(async () => {
    await listener.end();
    await db.delete(managers).where(eq(managers.id, managerId));
    await pool.end();
  });

  it('queues it, hands the conversation to every manager and notes it, all at once', async () => {
    const phone = numberOf();
    const conversationId = await conversationWith(phone);

    const messageId = await lastReply(phone, conversationId);

    expect(await messageOf(messageId)).toMatchObject({
      author: 'ai',
      status: 'queued',
      text: LAST,
      handoffFinal: true,
    });
    expect(await conversationOf(conversationId)).toMatchObject({
      mode: 'human',
      assignedManagerId: null,
      modeChangedAt: expect.any(Date) as Date,
    });
    expect(await notesOf(conversationId)).toEqual(['Создана заявка — диалог передан менеджеру.']);
    expect(await announcedOf(conversationId)).toEqual([
      { type: 'conversation.handoff', conversationId, reason: 'lead' },
    ]);
  });

  it("commits the caller's work with it, and nothing at all when that work fails", async () => {
    const phone = numberOf();
    const conversationId = await conversationWith(phone);
    let seen: string | undefined;

    await expect(
      outgoing(phone).queueReply(
        { conversationId, author: 'ai', text: LAST, handoff: { reason: 'ai_failed' } },
        {
          inTransaction: (_tx, messageId) => {
            seen = messageId;
            return Promise.reject(new Error('the pass could not be finished'));
          },
        },
      ),
    ).rejects.toThrow();

    expect(seen).toBeDefined();
    expect(
      await db.select().from(messages).where(eq(messages.conversationId, conversationId)),
    ).toHaveLength(1);
    expect((await conversationOf(conversationId)).mode).toBe('ai');
    expect(await announcedOf(conversationId)).toEqual([]);
  });

  it("is sent although the conversation is a manager's now", async () => {
    const phone = numberOf();
    const conversationId = await conversationWith(phone);
    const messageId = await lastReply(phone, conversationId);
    expect((await conversationOf(conversationId)).mode).toBe('human');

    await sender(phone).send(messageId, false);

    expect((await messageOf(messageId)).status).toBe('sent');
    expect(channel.sent.map((message) => message.text)).toEqual([LAST]);
  });

  it("is cancelled by a manager's reply or «взять» that come before it goes", async () => {
    const phone = numberOf();
    const replied = await conversationWith(phone);
    const beforeReply = await lastReply(phone, replied);
    const other = numberOf();
    const taken = await conversationWith(other);
    const beforeTake = await lastReply(other, taken);

    await outgoing(phone).queueReply({
      conversationId: replied,
      author: 'manager',
      managerId,
      text: 'Здравствуйте, я менеджер',
    });
    await new ConversationModes(pool).takeOver(taken, managerId);
    await sender(phone).send(beforeReply, false);
    await sender(other).send(beforeTake, false);

    expect((await messageOf(beforeReply)).status).toBe('cancelled');
    expect((await messageOf(beforeTake)).status).toBe('cancelled');
    expect(channel.attempts).toEqual([]);
    // The conversations were the managers' already: no second note.
    expect(await notesOf(replied)).toEqual(['Создана заявка — диалог передан менеджеру.']);
    expect(await notesOf(taken)).toEqual(['Создана заявка — диалог передан менеджеру.']);
  });

  it('is cancelled by a message from the phone, even one the channel told of after the handoff', async () => {
    const phone = numberOf();
    const conversationId = await conversationWith(phone);
    const messageId = await lastReply(phone, conversationId);
    expect((await conversationOf(conversationId)).mode).toBe('human');

    // Written on the phone while the AI made the lead; the channel told of it later.
    await fromPhone(phone, new Date(Date.now() - 5_000));
    await sender(phone).send(messageId, false);

    expect((await messageOf(messageId)).status).toBe('cancelled');
    expect(channel.attempts).toEqual([]);
  });

  it('is refused, with nothing written, when a manager took the conversation first', async () => {
    const phone = numberOf();
    const conversationId = await conversationWith(phone);
    await new ConversationModes(pool).takeOver(conversationId, managerId);

    const outcome = await outgoing(phone).queueReply({
      conversationId,
      author: 'ai',
      text: LAST,
      handoff: {
        reason: 'asked',
        topic: 'customer_asked',
        summary: 'Хочет поговорить с человеком',
      },
    });

    expect(outcome).toEqual({ outcome: 'not-ai' });
    expect(await notesOf(conversationId)).toEqual(['Менеджер Айпери взял диалог.']);
  });
});
