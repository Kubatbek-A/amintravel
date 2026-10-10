import { randomUUID } from 'node:crypto';
import { WHATSAPP_SESSION_STATES } from '@amin/contracts';
import { eq, inArray, sql } from 'drizzle-orm';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, inject, it } from 'vitest';
import { loadConfig } from '../src/config/config.js';
import { createDb, createPool, type Db } from '../src/db/client.js';
import { findPgError } from '../src/db/errors.js';
import {
  CHANNEL_SESSION_STATES,
  channelWatch,
  conversations,
  customers,
  messages,
} from '../src/db/schema.js';

async function violation(work: Promise<unknown>) {
  try {
    await work;
  } catch (error) {
    return findPgError(error)?.constraint;
  }
  throw new Error('the database accepted the statement');
}

/** The tables and columns of the watchdog (stage 3, part 5). */
describe('the watchdog in the database', () => {
  let pool: pg.Pool;
  let db: Db;
  const created: string[] = [];

  beforeAll(() => {
    pool = createPool(
      loadConfig({ DATABASE_URL: inject('databaseUrl') }),
      'amin-test',
      () => undefined,
    );
    db = createDb(pool);
  });

  afterEach(async () => {
    await db.delete(channelWatch).where(eq(channelWatch.channel, 'whatsapp'));
    if (created.length > 0) {
      await db.delete(conversations).where(inArray(conversations.customerId, created));
      await db.delete(customers).where(inArray(customers.id, created));
      created.length = 0;
    }
  });

  afterAll(async () => {
    await pool.end();
  });

  const conversation = async () => {
    const [customer] = await db.insert(customers).values({}).returning({ id: customers.id });
    created.push(customer!.id);
    const [row] = await db
      .insert(conversations)
      .values({ customerId: customer!.id, channel: 'whatsapp', mode: 'ai' })
      .returning({ id: conversations.id });
    return row!.id;
  };

  const watch = (values: Partial<typeof channelWatch.$inferInsert> = {}) =>
    db.insert(channelWatch).values({
      channel: 'whatsapp',
      session: 'WORKING',
      sessionSince: new Date(),
      checkedAt: new Date(),
      ...values,
    });

  it('knows the states of a session the contracts know', () => {
    expect([...CHANNEL_SESSION_STATES]).toEqual([...WHATSAPP_SESSION_STATES]);
  });

  it('keeps one row per channel, with a restriction and its end, and a restart with its reason', async () => {
    await watch({
      restriction: 'timelock',
      restrictedUntil: new Date('2026-10-11T08:00:00Z'),
      restartedAt: new Date('2026-10-10T08:00:00Z'),
      restartReason: 'send_failures',
    });

    expect(await violation(watch())).toBe('channel_watch_pkey');
    const [row] = await db.select().from(channelWatch).where(eq(channelWatch.channel, 'whatsapp'));
    expect(row).toMatchObject({ restriction: 'timelock', restartReason: 'send_failures' });
  });

  it.each([
    ['a state of the session nobody knows', { session: 'SLEEPING' }, 'channel_watch_session_check'],
    ['a restriction nobody knows', { restriction: 'banned' }, 'channel_watch_restriction_check'],
    [
      'an end without a restriction',
      { restrictedUntil: new Date() },
      'channel_watch_restricted_until_check',
    ],
    [
      'a restart without its reason',
      { restartedAt: new Date() },
      'channel_watch_restarted_at_check',
    ],
    [
      'a reason nobody knows',
      { restartedAt: new Date(), restartReason: 'boredom' },
      'channel_watch_restart_reason_check',
    ],
  ] as const)('refuses %s', async (_name, values, constraint) => {
    expect(await violation(watch(values as Partial<typeof channelWatch.$inferInsert>))).toBe(
      constraint,
    );
  });

  it('marks a conversation for a manager only with a known reason and its time', async () => {
    const id = await conversation();

    await db
      .update(conversations)
      .set({ attention: 'late_message', attentionAt: new Date(), modeChangedAt: new Date() })
      .where(eq(conversations.id, id));

    expect(
      await violation(
        db
          .update(conversations)
          .set({ attention: 'bored' as 'late_message' })
          .where(eq(conversations.id, id)),
      ),
    ).toBe('conversations_attention_check');
    expect(
      await violation(
        db.update(conversations).set({ attentionAt: null }).where(eq(conversations.id, id)),
      ),
    ).toBe('conversations_attention_at_check');
  });

  it('keeps a reaction of an emoji, not of a text', async () => {
    const id = await conversation();
    const message = (reaction: string) =>
      db.insert(messages).values({
        conversationId: id,
        channel: 'whatsapp',
        direction: 'out',
        author: 'manager',
        type: 'text',
        text: 'Добрый день',
        externalId: `test-watch-${randomUUID()}`,
        status: 'sent',
        occurredAt: new Date(),
        reaction,
      });

    await message('👍🏽');

    expect(await violation(message('x'.repeat(101)))).toBe('messages_reaction_check');
  });

  it('finds the held messages by an index of their own, empty at most times', async () => {
    const indexes = await db.execute<{ indexdef: string }>(
      sql`SELECT indexdef FROM pg_indexes WHERE indexname = 'messages_held_at_idx'`,
    );

    expect(indexes.rows).toEqual([
      {
        indexdef:
          'CREATE INDEX messages_held_at_idx ON public.messages USING btree (held_at) WHERE (held_at IS NOT NULL)',
      },
    ]);
  });
});
