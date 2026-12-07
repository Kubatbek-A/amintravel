import { randomUUID } from 'node:crypto';
import { eq, inArray, sql } from 'drizzle-orm';
import type { PinoLogger } from 'nestjs-pino';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, inject, it } from 'vitest';
import { MessageSender, ORDER_WAIT_MS, type PaceSource } from '../src/channels/message-sender.js';
import { OutgoingMessages } from '../src/channels/outgoing-messages.js';
import {
  LIST_PART_GAP_MS,
  paceOfSettings,
  SEND_PACE,
  type SendPace,
} from '../src/channels/send-pace.js';
import { loadConfig } from '../src/config/config.js';
import { ContactPolicy } from '../src/conversations/contact-policy.js';
import { ConversationModes } from '../src/conversations/conversation-modes.js';
import { ConversationsStore } from '../src/conversations/conversations-store.js';
import { createDb, createPool, type Db } from '../src/db/client.js';
import { channelWatch, conversations, customers, managers, messages } from '../src/db/schema.js';
import { createBoss } from '../src/queue/pg-boss.js';
import { QueueService } from '../src/queue/queue.module.js';
import { SettingsService } from '../src/settings/settings.service.js';
import { TestChannel } from './support/test-channel.js';
import { settingsStub } from './support/worker-test-module.js';

/** A number of this file: tests of other files never list it. */
const numberOf = () => `9967${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`;
const REPLY = 'Есть тур в Анталью на 7 ночей, 1 450 $';
/** No limits and no typing: each test says what it holds back. */
const UNLIMITED: SendPace = { perMinute: 1_000, perContactHour: 1_000, gapMs: 0, gapJitterMs: 0 };
/** Typing of three seconds, whatever the length of the reply. */
const TYPING: SendPace = {
  ...UNLIMITED,
  typing: { minMs: 3_000, perCharMs: 0, maxMs: 3_000, jitterMs: 0 },
};

/**
 * The pace of the settings, the order of the replies of a conversation, the typing of a reply a
 * manager took, the pace of several workers (stage 3, part 6; «Переносы из частей 2, 3 и 5»).
 */
describe('the pace and the order of sending (message.send)', () => {
  let pool: pg.Pool;
  let db: Db;
  let queue: QueueService;
  let channel: TestChannel;
  let managerId: string;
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
  const sender = (numbers: string[], pace: PaceSource) =>
    new MessageSender(db, pool, [channel], allowListOf(numbers), queue, pace, logger);

  const conversationWith = async (phone: string) => {
    const outcome = await new ConversationsStore(pool, allowListOf([phone])).recordInbound({
      channel: 'whatsapp',
      identities: [{ kind: 'phone', externalId: phone }],
      externalId: `test-pace-${randomUUID()}`,
      type: 'text',
      text: 'Здравствуйте',
      occurredAt: new Date('2026-10-10T08:00:00Z'),
    });
    if (outcome.outcome === 'refused') throw new Error('refused');
    created.add(outcome.customerId);
    return outcome.conversationId;
  };
  const reply = async (
    phone: string,
    conversationId: string,
    author: 'ai' | 'manager' = 'ai',
    text = REPLY,
  ) => {
    const outcome = await outgoing([phone]).queueReply(
      author === 'ai'
        ? { conversationId, author, text }
        : { conversationId, author, managerId, text },
    );
    if (outcome.outcome !== 'queued') throw new Error(outcome.outcome);
    return outcome.messageId;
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
  /** The typing of the message is over: its next job has come. */
  const typingOver = (messageId: string) =>
    db
      .update(messages)
      .set({ typingUntil: new Date(Date.now() - 100) })
      .where(eq(messages.id, messageId));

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
        username: `pace-${randomUUID().slice(0, 13)}`,
        name: 'Менеджер',
        passwordHash: 'scrypt$placeholder',
        role: 'manager',
      })
      .returning({ id: managers.id });
    managerId = manager!.id;
    // What a watchdog of another file recorded would hold the messages of this one.
    await db.delete(channelWatch).where(eq(channelWatch.channel, 'whatsapp'));
  });

  beforeEach(() => {
    channel = new TestChannel();
    lines.length = 0;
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
  });

  afterAll(async () => {
    await db.delete(managers).where(eq(managers.id, managerId));
    await pool.end();
  });

  it('reads the pace from the settings of WhatsApp, whose defaults are the starting values', async () => {
    expect(await paceOfSettings(settingsOf({}))()).toEqual(SEND_PACE);
    expect(
      await paceOfSettings(
        settingsOf({
          'whatsapp.sendsPerMinute': 3,
          'whatsapp.sendsPerContactHour': 10,
          'whatsapp.pauseSeconds': 30,
          'whatsapp.pauseJitterSeconds': 0,
          'whatsapp.typingMinSeconds': 4,
          'whatsapp.typingMaxSeconds': 2,
        }),
      )(),
    ).toEqual({
      perMinute: 3,
      perContactHour: 10,
      gapMs: 30_000,
      gapJitterMs: 0,
      typing: { minMs: 4_000, perCharMs: 40, maxMs: 4_000, jitterMs: 1_500 },
    });
    expect(
      (await paceOfSettings(settingsOf({ 'whatsapp.typingMaxSeconds': 0 }))()).typing,
    ).toBeUndefined();
  });

  it('holds the next reply of a conversation back by the pause the settings give', async () => {
    const phone = numberOf();
    const conversationId = await conversationWith(phone);
    const pace = paceOfSettings(
      settingsOf({
        'whatsapp.pauseSeconds': 60,
        'whatsapp.pauseJitterSeconds': 0,
        'whatsapp.typingMaxSeconds': 0,
      }),
    );
    const first = await reply(phone, conversationId);
    await sender([phone], pace).send(first, false);
    const second = await reply(phone, conversationId);

    await sender([phone], pace).send(second, false);

    expect(channel.sent.map((message) => message.messageId)).toEqual([first]);
    expect((await startsOf(second)).at(-1)).toBe(
      (await messageOf(first)).occurredAt.getTime() + 60_000,
    );
  });

  it('sends a part of a list after the short pause of a list, without typing, and keeps it a part when it waits (stage 10, part 32b)', async () => {
    const phone = numberOf();
    const conversationId = await conversationWith(phone);
    // A pause of a minute and typing of three seconds for any other message.
    const pace: SendPace = { ...TYPING, gapMs: 60_000 };
    const first = await reply(phone, conversationId);
    await sender([phone], pace).send(first, false);
    await typingOver(first);
    await sender([phone], pace).send(first, false);
    expect(channel.sent.map((message) => message.messageId)).toEqual([first]);
    // The first went out a moment after now: the part waits 1.5 s after it, not a minute.
    const goneAt = new Date(Date.now() + 10_000);
    await db.update(messages).set({ occurredAt: goneAt }).where(eq(messages.id, first));
    const part = await reply(phone, conversationId, 'ai', '№2 Blue Sea Hotel 3★\n💰 1 450 USD');

    await sender([phone], pace).send(part, false, false, undefined, 0, true);

    expect(channel.sent.map((message) => message.messageId)).toEqual([first]);
    expect((await startsOf(part)).at(-1)).toBe(goneAt.getTime() + LIST_PART_GAP_MS);
    const marks = await db.execute<{ part: string | null }>(
      sql`SELECT data ->> 'listPart' AS part FROM pgboss.job WHERE name = 'message.send' AND data ->> 'messageId' = ${part} ORDER BY start_after`,
    );
    expect(marks.rows.map((row) => row.part)).toEqual([null, 'true']);

    // Its time come: it goes at once, never typed.
    await db
      .update(messages)
      .set({ occurredAt: new Date(Date.now() - 2_000) })
      .where(eq(messages.id, first));
    await sender([phone], pace).send(part, false, false, undefined, 0, true);
    expect(channel.sent.map((message) => message.messageId)).toEqual([first, part]);
    expect(channel.prepared.map((message) => message.messageId)).toEqual([first]);
  });

  it('shows typing for as long as the settings say', async () => {
    const phone = numberOf();
    const messageId = await reply(phone, await conversationWith(phone));
    const pace = paceOfSettings(
      settingsOf({ 'whatsapp.typingMinSeconds': 5, 'whatsapp.typingMaxSeconds': 5 }),
    );
    const before = Date.now();

    await sender([phone], pace).send(messageId, false);

    expect(channel.prepared.map((message) => message.messageId)).toEqual([messageId]);
    const typing = (await messageOf(messageId)).typingUntil!.getTime() - before;
    expect(typing).toBeGreaterThanOrEqual(5_000);
    expect(typing).toBeLessThan(5_000 + 1_500 + 1_000);
  });

  it('types once and sends once when two first attempts run at once', async () => {
    const phone = numberOf();
    const messageId = await reply(phone, await conversationWith(phone));

    await Promise.all([
      sender([phone], TYPING).send(messageId, false),
      sender([phone], TYPING).send(messageId, false),
    ]);
    expect(channel.prepared).toHaveLength(1);
    expect(channel.attempts).toEqual([]);

    await typingOver(messageId);
    await Promise.all([
      sender([phone], TYPING).send(messageId, false),
      sender([phone], TYPING).send(messageId, false),
    ]);

    expect(channel.prepared).toHaveLength(1);
    expect(channel.sent.map((message) => message.messageId)).toEqual([messageId]);
    expect(channel.attempts).toHaveLength(1);
  });

  it('sends the replies of a conversation in the order they were written', async () => {
    const phone = numberOf();
    const conversationId = await conversationWith(phone);
    const first = await reply(phone, conversationId, 'manager', 'Добрый день!');
    const second = await reply(phone, conversationId, 'manager', 'Подберу тур.');
    const before = Date.now();

    await sender([phone], UNLIMITED).send(second, false);

    expect(channel.attempts).toEqual([]);
    expect((await messageOf(second)).typingUntil).toBeNull();
    expect((await startsOf(second)).at(-1)).toBeGreaterThanOrEqual(before + ORDER_WAIT_MS);

    await sender([phone], UNLIMITED).send(first, false);
    await sender([phone], UNLIMITED).send(second, false);

    expect(channel.sent.map((message) => message.messageId)).toEqual([first, second]);
  });

  it('stops the typing of a reply a manager took while the customer saw it', async () => {
    const phone = numberOf();
    const conversationId = await conversationWith(phone);
    const messageId = await reply(phone, conversationId);
    await sender([phone], TYPING).send(messageId, false);
    expect(channel.prepared).toHaveLength(1);

    await new ConversationModes(pool).takeOver(conversationId, managerId);
    await typingOver(messageId);
    await sender([phone], TYPING).send(messageId, false);

    expect(channel.abandoned).toEqual([{ account: 1, messageId, numbers: [phone] }]);
    expect(channel.attempts).toEqual([]);
    expect(lines.at(-1)).toEqual({ message: 'message typing stopped', fields: { messageId } });
  });

  it('stops nothing for a reply taken before it was typed', async () => {
    const phone = numberOf();
    const conversationId = await conversationWith(phone);
    const messageId = await reply(phone, conversationId);
    await new ConversationModes(pool).takeOver(conversationId, managerId);

    await sender([phone], TYPING).send(messageId, false);

    expect(channel.prepared).toEqual([]);
    expect(channel.abandoned).toEqual([]);
  });

  it('reads and takes the pace of the number under one lock, so that workers count each other', async () => {
    const phone = numberOf();
    const messageId = await reply(phone, await conversationWith(phone));
    const holder = await pool.connect();
    try {
      await holder.query('BEGIN');
      await holder.query(
        "SELECT pg_advisory_xact_lock(hashtextextended('amin:send-pace:whatsapp', 0))",
      );

      const sending = sender([phone], UNLIMITED).send(messageId, false);
      await waitForPaceWaiter(holder);
      expect(channel.attempts).toEqual([]);
      await holder.query('ROLLBACK');
      await sending;
    } finally {
      // A connection given back inside its transaction would keep the lock, and every later query
      // of the pool would run uncommitted in it.
      await holder.query('ROLLBACK').catch(() => undefined);
      holder.release();
    }

    expect(channel.sent.map((message) => message.messageId)).toEqual([messageId]);
  });
});

/**
 * Resolves once another connection of this database waits for the lock of the pace of WhatsApp. It
 * counts any waiter of the global key `amin:send-pace:whatsapp`: a claim of another test file
 * running in parallel satisfies it too. If a flake shows, run the file with `--no-file-parallelism`.
 */
async function waitForPaceWaiter(client: pg.PoolClient): Promise<void> {
  const key = "hashtextextended('amin:send-pace:whatsapp', 0)";
  for (let attempt = 0; attempt < 200; attempt += 1) {
    const { rows } = await client.query<{ waiting: number }>(
      `SELECT count(*)::int AS waiting FROM pg_locks
        WHERE locktype = 'advisory' AND NOT granted
          AND database = (SELECT oid FROM pg_database WHERE datname = current_database())
          AND objsubid = 1
          AND classid::text::bigint = (${key} >> 32) & 4294967295
          AND objid::text::bigint = ${key} & 4294967295`,
    );
    if (rows[0]!.waiting > 0) return;
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  throw new Error('No claim waited for the lock of the pace');
}
