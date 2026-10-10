import { inArray } from 'drizzle-orm';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, inject, it } from 'vitest';
import { nextSendAt, SEND_PACE, type SendPace, typingTime } from '../src/channels/send-pace.js';
import { loadConfig } from '../src/config/config.js';
import { createDb, createPool, type Db } from '../src/db/client.js';
import { conversations, customers, type MessageStatus, messages } from '../src/db/schema.js';

/**
 * The messages of these tests are dated in 2030: no other test file writes messages that late, so
 * the limits of the whole number count only these.
 */
const NOW = new Date('2030-06-01T12:00:00Z');
const PACE: SendPace = { perMinute: 3, perContactHour: 5, gapMs: 4_000, gapJitterMs: 2_000 };
const ago = (ms: number) => new Date(NOW.getTime() - ms);

describe('the pace of sending', () => {
  let pool: pg.Pool;
  let db: Db;
  const created: string[] = [];

  /** A conversation of a new customer, without messages. */
  const conversation = async () => {
    const [customer] = await db.insert(customers).values({}).returning({ id: customers.id });
    created.push(customer!.id);
    const [row] = await db
      .insert(conversations)
      .values({ customerId: customer!.id, channel: 'whatsapp', mode: 'ai' })
      .returning({ id: conversations.id });
    return row!.id;
  };
  /** Outgoing messages of the conversation, gone out (or not) at the given times. */
  const sentAt = async (conversationId: string, times: Date[], status: MessageStatus = 'sent') => {
    await db.insert(messages).values(
      times.map((occurredAt) => ({
        conversationId,
        channel: 'whatsapp' as const,
        direction: 'out' as const,
        author: 'ai' as const,
        type: 'text' as const,
        text: 'ответ',
        status,
        occurredAt,
      })),
    );
  };
  const next = (conversationId: string, random = () => 0) =>
    nextSendAt(db, conversationId, PACE, NOW, random);

  beforeAll(() => {
    pool = createPool(
      loadConfig({ DATABASE_URL: inject('databaseUrl') }),
      'amin-test',
      () => undefined,
    );
    db = createDb(pool);
  });

  afterEach(async () => {
    if (created.length > 0) {
      await db.delete(conversations).where(inArray(conversations.customerId, created));
      await db.delete(customers).where(inArray(customers.id, created));
      created.length = 0;
    }
  });

  afterAll(async () => {
    await pool.end();
  });

  it('lets the first message of a conversation go at once', async () => {
    expect(await next(await conversation())).toBeNull();
  });

  it('keeps a pause after the last message of the conversation, with its random part', async () => {
    const id = await conversation();
    await sentAt(id, [ago(1_000)]);

    expect(await next(id)).toEqual(new Date(NOW.getTime() - 1_000 + 4_000));
    expect(await next(id, () => 0.5)).toEqual(new Date(NOW.getTime() - 1_000 + 5_000));
  });

  it('lets a message go once the pause is over', async () => {
    const id = await conversation();
    await sentAt(id, [ago(7_000)]);

    expect(await next(id, () => 0.99)).toBeNull();
  });

  it('holds the number to its messages a minute, whichever conversations they went to', async () => {
    const [first, second, third] = [
      await conversation(),
      await conversation(),
      await conversation(),
    ];
    await sentAt(first, [ago(50_000)]);
    await sentAt(second, [ago(40_000)]);
    await sentAt(third, [ago(30_000)]);
    const fourth = await conversation();

    // The third latest went out 50 s ago: the fourth goes when that one is a minute old.
    expect(await next(fourth)).toEqual(new Date(NOW.getTime() + 10_000));
  });

  it('holds a contact to its messages an hour', async () => {
    const id = await conversation();
    await sentAt(id, [ago(59 * 60_000), ago(50 * 60_000), ago(40 * 60_000), ago(30 * 60_000)]);
    await sentAt(id, [ago(20 * 60_000)]);

    // Five within the hour: the next when the oldest of them is an hour old.
    expect(await next(id)).toEqual(new Date(NOW.getTime() + 60_000));
  });

  it('counts only what went out: not the queued, failed or cancelled, nor incoming ones', async () => {
    const id = await conversation();
    await sentAt(id, [ago(1_000), ago(2_000), ago(3_000)], 'queued');
    await sentAt(id, [ago(1_000)], 'failed');
    await sentAt(id, [ago(1_000)], 'cancelled');
    await db.insert(messages).values({
      conversationId: id,
      channel: 'whatsapp',
      direction: 'in',
      author: 'customer',
      type: 'text',
      text: 'вопрос',
      status: 'received',
      occurredAt: ago(500),
    });

    expect(await next(id)).toBeNull();
  });

  it('counts a reply being typed as gone out at the time it will go', async () => {
    const id = await conversation();
    const goesAt = new Date(NOW.getTime() + 3_000);
    await db.insert(messages).values({
      conversationId: id,
      channel: 'whatsapp',
      direction: 'out',
      author: 'ai',
      type: 'text',
      text: 'ответ',
      status: 'queued',
      typingUntil: goesAt,
      occurredAt: goesAt,
    });

    // The next reply of the conversation keeps its pause after the one being typed.
    expect(await next(id)).toEqual(new Date(goesAt.getTime() + 4_000));
  });

  it('types longer for a longer reply, within its bounds and with a random part', () => {
    expect(typingTime('да', PACE)).toBe(0);
    expect(typingTime('да', SEND_PACE, () => 0)).toBe(2_080);
    expect(typingTime('а'.repeat(1_000), SEND_PACE, () => 0)).toBe(8_000);
    expect(typingTime('да', SEND_PACE, () => 0.5)).toBe(2_830);
  });
});
