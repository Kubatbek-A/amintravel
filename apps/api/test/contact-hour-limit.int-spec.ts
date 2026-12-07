import { randomUUID } from 'node:crypto';
import { MESSAGE_CANCEL_REASONS } from '@amin/contracts';
import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import type { PinoLogger } from 'nestjs-pino';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, inject, it } from 'vitest';
import { MessageSender } from '../src/channels/message-sender.js';
import { OutgoingMessages } from '../src/channels/outgoing-messages.js';
import type { SendPace } from '../src/channels/send-pace.js';
import { loadConfig } from '../src/config/config.js';
import { AiTurnSchedule, SAID } from '../src/conversations/ai-turn-schedule.js';
import { ContactPolicy } from '../src/conversations/contact-policy.js';
import { ConversationsReader } from '../src/conversations/conversations-reader.js';
import { ConversationsStore } from '../src/conversations/conversations-store.js';
import { createDb, createPool, type Db } from '../src/db/client.js';
import * as schema from '../src/db/schema.js';
import { channelWatch, conversations, customers, messages } from '../src/db/schema.js';
import { createBoss } from '../src/queue/pg-boss.js';
import { QueueService } from '../src/queue/queue.module.js';
import { SettingsService } from '../src/settings/settings.service.js';
import { TestChannel } from './support/test-channel.js';
import { settingsStub } from './support/worker-test-module.js';

/** A number of this file: tests of other files never list it. */
const numberOf = () => `9957${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`;
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
/** No limit but the contact's hour, no pause, no typing. */
const paceOf = (perContactHour: number): SendPace => ({
  perMinute: 1_000,
  perContactHour,
  gapMs: 0,
  gapJitterMs: 0,
});
const LIST = {
  kind: 'hotels' as const,
  text: '№1 Rixos 5★\n\n№2 Titanic 5★',
  count: 2,
  parts: ['№1 Rixos 5★', '№2 Titanic 5★'],
};

/**
 * The limit of messages to a contact in an hour (stage 10, part 36 — the dialogue of 26.11: two
 * replies of the AI waited half an hour, 15 of the 30 places taken by a manager): only the AI's
 * replies count, a reply with its list and photos is one, a manager waits for none of it, the
 * panel sees until when a message waits, and the customer's new message cancels the stale ones.
 */
describe('the limit of messages to a contact in an hour (stage 10, part 36)', () => {
  let pool: pg.Pool;
  let db: Db;
  let queue: QueueService;
  let channel: TestChannel;
  const created = new Set<string>();
  const lines: { fields: Record<string, unknown>; message: string }[] = [];
  const logger = {
    info: (fields: Record<string, unknown>, message: string) => lines.push({ fields, message }),
    warn: (fields: Record<string, unknown>, message: string) => lines.push({ fields, message }),
  } as unknown as PinoLogger;

  const settingsOf = (values: Record<string, unknown>) =>
    new SettingsService(
      {
        load: () => Promise.resolve(Object.entries(values).map(([key, value]) => ({ key, value }))),
      },
      { warn: () => undefined },
    );
  const allowListOf = (numbers: string[]) =>
    new ContactPolicy(settingsOf({ 'whatsapp.allowedNumbers': numbers }));
  const outgoing = (numbers: string[]) =>
    new OutgoingMessages(pool, allowListOf(numbers), queue, settingsStub({ 'ai.enabled': true }));
  const sender = (numbers: string[], pace: SendPace) =>
    new MessageSender(db, pool, [channel], allowListOf(numbers), queue, pace, logger);
  const reader = (numbers: string[]) => new ConversationsReader(db, allowListOf(numbers));
  const store = (numbers: string[]) =>
    new ConversationsStore(
      pool,
      allowListOf(numbers),
      new AiTurnSchedule(settingsStub({ 'ai.enabled': true }), queue, pool),
    );

  const conversationWith = async (phone: string) => {
    const outcome = await new ConversationsStore(pool, allowListOf([phone])).recordInbound({
      channel: 'whatsapp',
      identities: [{ kind: 'phone', externalId: phone }],
      externalId: `test-hour-${randomUUID()}`,
      type: 'text',
      text: 'Здравствуйте',
      occurredAt: new Date(Date.now() - 2 * HOUR),
    });
    if (outcome.outcome === 'refused') throw new Error('refused');
    created.add(outcome.customerId);
    return outcome.conversationId;
  };
  /**
   * `count` outgoing messages gone out to the conversation, a minute apart from two minutes ago
   * back — none within the minute of the number, whose limit tests of other files keep. Their
   * times, latest first.
   */
  const goneOut = async (conversationId: string, count: number, author: 'ai' | 'manager') => {
    const times = Array.from(
      { length: count },
      (_, at) => new Date(Date.now() - (2 + at) * MINUTE),
    );
    await db.insert(messages).values(
      times.map((occurredAt) => ({
        conversationId,
        channel: 'whatsapp' as const,
        direction: 'out' as const,
        author,
        type: 'text' as const,
        text: 'Ответ',
        status: 'sent' as const,
        occurredAt,
      })),
    );
    return times;
  };
  const reply = async (phone: string, conversationId: string, text = 'Есть тур в Анталью') => {
    const outcome = await outgoing([phone]).queueReply({ conversationId, author: 'ai', text });
    if (outcome.outcome !== 'queued') throw new Error(outcome.outcome);
    return outcome.messageId;
  };
  /** The AI's reply with a list of two parts (and a photo): its messages, in order — the list first. */
  const replyWithList = async (phone: string, conversationId: string, photo = false) => {
    const outcome = await outgoing([phone]).queueReply({
      conversationId,
      author: 'ai',
      text: 'Нашла два варианта:',
      list: LIST,
      ...(photo ? { photos: { caption: 'Rixos', urls: ['https://example.test/rixos.jpg'] } } : {}),
    });
    if (outcome.outcome !== 'queued') throw new Error(outcome.outcome);
    const rows = await db
      .select({ id: messages.id, partOf: messages.partOf })
      .from(messages)
      .where(and(eq(messages.conversationId, conversationId), eq(messages.status, 'queued')))
      .orderBy(asc(messages.createdAt), asc(messages.id));
    return rows;
  };
  const messageOf = async (id: string) =>
    (await db.select().from(messages).where(eq(messages.id, id)))[0]!;
  /** When the jobs of the message start, earliest first. */
  const startsOf = async (messageId: string) =>
    (
      await db.execute<{ start_after: string }>(
        sql`SELECT start_after FROM pgboss.job WHERE name = 'message.send' AND data ->> 'messageId' = ${messageId} ORDER BY start_after`,
      )
    ).rows.map((row) => new Date(row.start_after).getTime());
  const sentIds = () => channel.sent.map((message) => message.messageId);

  beforeAll(async () => {
    pool = createPool(
      loadConfig({ DATABASE_URL: inject('databaseUrl') }),
      'amin-test',
      () => undefined,
    );
    db = createDb(pool);
    queue = new QueueService(createBoss({ pool, role: 'web' }));
    // What a watchdog of another file recorded would hold the messages of this one.
    await db.delete(channelWatch).where(eq(channelWatch.channel, 'whatsapp'));
  });

  beforeEach(() => {
    channel = new TestChannel();
    lines.length = 0;
  });

  afterEach(async () => {
    if (created.size > 0) {
      const owned = await db
        .select({ id: messages.id, conversationId: messages.conversationId })
        .from(messages)
        .innerJoin(conversations, eq(conversations.id, messages.conversationId))
        .where(inArray(conversations.customerId, [...created]));
      if (owned.length > 0) {
        const ids = owned.map((row) => row.id);
        const conversationIds = [...new Set(owned.map((row) => row.conversationId))];
        await db.execute(
          sql`DELETE FROM pgboss.job WHERE (name = 'message.send' AND data ->> 'messageId' IN ${ids}) OR (name = 'ai.reply' AND data ->> 'conversationId' IN ${conversationIds})`,
        );
      }
      await db.delete(conversations).where(inArray(conversations.customerId, [...created]));
      await db.delete(customers).where(inArray(customers.id, [...created]));
      created.clear();
    }
  });

  afterAll(async () => {
    await pool.end();
  });

  it('has the reasons of a cancel of the contract', () => {
    expect([...MESSAGE_CANCEL_REASONS]).toEqual([...schema.MESSAGE_CANCEL_REASONS]);
  });

  it('lets the 30th message of an hour go, and defers the 31st until the oldest of the 30 is an hour old — the panel sees until when', async () => {
    const phone = numberOf();
    const roomy = await conversationWith(phone);
    await goneOut(roomy, 29, 'ai');
    const thirtieth = await reply(phone, roomy);
    await sender([phone], paceOf(30)).send(thirtieth, false);
    expect(sentIds()).toEqual([thirtieth]);

    // Another customer: one conversation of a contact in a channel.
    const other = numberOf();
    const full = await conversationWith(other);
    const times = await goneOut(full, 30, 'ai');
    const messageId = await reply(other, full);

    await sender([other], paceOf(30)).send(messageId, false);

    const until = new Date(times.at(-1)!.getTime() + HOUR);
    expect(sentIds()).toEqual([thirtieth]);
    expect((await messageOf(messageId)).deferredUntil).toEqual(until);
    expect(lines.at(-1)).toEqual({
      message: 'message deferred',
      fields: { messageId, until: until.toISOString(), limit: 'contact_hour' },
    });
    expect((await startsOf(messageId)).at(-1)).toBe(until.getTime());
    const page = await reader([other]).messages(full);
    expect(page!.messages.find((message) => message.id === messageId)).toMatchObject({
      status: 'queued',
      deferredUntil: until.toISOString(),
      cancelReason: null,
    });
  });

  it('counts no message of a manager: thirty of them in the hour hold no reply of the AI back', async () => {
    const phone = numberOf();
    const conversationId = await conversationWith(phone);
    await goneOut(conversationId, 30, 'manager');
    const messageId = await reply(phone, conversationId);

    await sender([phone], paceOf(30)).send(messageId, false);

    expect(sentIds()).toEqual([messageId]);
    expect((await messageOf(messageId)).deferredUntil).toBeNull();
  });

  it('holds no message of a manager back by the hour, thirty replies of the AI in it', async () => {
    const phone = numberOf();
    const conversationId = await conversationWith(phone);
    await goneOut(conversationId, 30, 'ai');
    const [manager] = await db
      .insert(schema.managers)
      .values({
        username: `hour-${randomUUID().slice(0, 13)}`,
        name: 'Менеджер',
        passwordHash: 'scrypt$placeholder',
        role: 'manager',
      })
      .returning({ id: schema.managers.id });
    try {
      const outcome = await outgoing([phone]).queueReply({
        conversationId,
        author: 'manager',
        managerId: manager!.id,
        text: 'Сейчас уточню',
      });
      if (outcome.outcome !== 'queued') throw new Error(outcome.outcome);

      await sender([phone], paceOf(30)).send(outcome.messageId, false);

      expect(sentIds()).toEqual([outcome.messageId]);
    } finally {
      await db.delete(conversations).where(eq(conversations.id, conversationId));
      await db.delete(schema.managers).where(eq(schema.managers.id, manager!.id));
    }
  });

  it('counts a reply with the parts of its list and its photo as one message of the hour', async () => {
    const phone = numberOf();
    const conversationId = await conversationWith(phone);
    await goneOut(conversationId, 1, 'ai');
    const rows = await replyWithList(phone, conversationId, true);
    expect(rows).toHaveLength(4);
    // Stage 10, part 55: the list first, then the reply (rows[2]), then the photo — all of the reply.
    const head = rows[2]!;
    expect(rows.map((row) => row.partOf)).toEqual([head.id, head.id, null, head.id]);
    const pace = paceOf(2);

    for (const row of rows) await sender([phone], pace).send(row.id, false);

    expect(sentIds()).toEqual(rows.map((row) => row.id));
    // Two places of two: the one gone before and the reply with its list and photo.
    const next = await reply(phone, conversationId, 'Что-нибудь ещё?');
    await sender([phone], pace).send(next, false);
    expect(sentIds()).not.toContain(next);
    expect((await messageOf(next)).deferredUntil).not.toBeNull();
  });

  it('cancels the replies without a list held back by the hour once the customer writes again, and leaves the reply with a list: the turn that comes answers once', async () => {
    const phone = numberOf();
    const conversationId = await conversationWith(phone);
    await goneOut(conversationId, 1, 'ai');
    const plain = await reply(phone, conversationId);
    const rows = await replyWithList(phone, conversationId);
    const listed = rows.filter((row) => row.id !== plain).map((row) => row.id);
    expect(listed).toHaveLength(3);
    const pace = paceOf(1);
    await sender([phone], pace).send(plain, false);
    await sender([phone], pace).send(listed[0]!, false);
    await sender([phone], pace).send(listed[1]!, false);
    await sender([phone], pace).send(listed[2]!, false, false, undefined, 0, true);
    expect((await messageOf(plain)).deferredUntil).not.toBeNull();
    // The parts behind the reply wait for the same hour, and the panel sees it too.
    expect((await messageOf(listed[2]!)).deferredUntil).toEqual(
      (await messageOf(listed[0]!)).deferredUntil,
    );

    await store([phone]).recordInbound({
      channel: 'whatsapp',
      identities: [{ kind: 'phone', externalId: phone }],
      externalId: `test-hour-${randomUUID()}`,
      type: 'text',
      text: 'А на март есть?',
      occurredAt: new Date(),
    });

    // The reply with its list stays: its numbers are the current list the next turn reads.
    for (const id of listed) {
      expect(await messageOf(id)).toMatchObject({ status: 'queued', cancelReason: null });
    }
    expect(await messageOf(plain)).toMatchObject({
      status: 'cancelled',
      cancelReason: 'stale',
      deferredUntil: null,
    });
    const [row] = await db
      .select({ dueAt: conversations.aiDueAt })
      .from(conversations)
      .where(eq(conversations.id, conversationId));
    expect(row!.dueAt).not.toBeNull();
    // The turn reads the cancelled one as never said.
    const said = await db
      .select({ id: messages.id })
      .from(messages)
      .where(and(eq(messages.conversationId, conversationId), SAID));
    expect(said.map((message) => message.id)).not.toEqual(expect.arrayContaining([plain]));
    const page = await reader([phone]).messages(conversationId);
    expect(page!.messages.find((message) => message.id === plain)).toMatchObject({
      status: 'cancelled',
      cancelReason: 'stale',
      deferredUntil: null,
    });
    // Its job comes at its time: nothing goes.
    await sender([phone], pace).send(plain, false);
    expect(channel.sent.map((message) => message.messageId)).not.toContain(plain);
  });

  it('cancels nothing when no reply waits for the hour', async () => {
    const phone = numberOf();
    const conversationId = await conversationWith(phone);
    const messageId = await reply(phone, conversationId);

    await store([phone]).recordInbound({
      channel: 'whatsapp',
      identities: [{ kind: 'phone', externalId: phone }],
      externalId: `test-hour-${randomUUID()}`,
      type: 'text',
      text: 'И ещё вопрос',
      occurredAt: new Date(),
    });

    expect(await messageOf(messageId)).toMatchObject({ status: 'queued', cancelReason: null });
  });
});
