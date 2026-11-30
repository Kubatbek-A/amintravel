import { CONVERSATION_ATTENTIONS as CONTRACT_ATTENTIONS } from '@amin/contracts';
import { eq, inArray } from 'drizzle-orm';
import type pg from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { loadConfig } from '../src/config/config.js';
import { createDb, createPool, type Db } from '../src/db/client.js';
import { CONVERSATION_ATTENTIONS, conversations, customers } from '../src/db/schema.js';
import { AI_REPLY_QUEUE, DEAD_LETTER_QUEUE } from '../src/queue/queues.js';

/** The data of the start of a turn (stage 4, part 4): the marks for a manager and the queue. */
describe('the data of the start of a turn', () => {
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

  afterAll(async () => {
    if (created.length > 0) {
      await db.delete(conversations).where(inArray(conversations.customerId, created));
      await db.delete(customers).where(inArray(customers.id, created));
    }
    await pool.end();
  });

  it('marks a conversation for a manager for each reason the AI does not answer, and for no other', async () => {
    expect([...CONVERSATION_ATTENTIONS]).toEqual([
      'late_message',
      'ai_no_key',
      'ai_budget',
      'preexisting',
      'ai_failed',
      'channel_down',
    ]);
    expect([...CONTRACT_ATTENTIONS]).toEqual([...CONVERSATION_ATTENTIONS]);
    const [customer] = await db
      .insert(customers)
      .values({ name: null })
      .returning({ id: customers.id });
    created.push(customer!.id);
    const [conversation] = await db
      .insert(conversations)
      .values({ customerId: customer!.id, channel: 'whatsapp', mode: 'ai' })
      .returning({ id: conversations.id });

    for (const attention of CONVERSATION_ATTENTIONS) {
      await db
        .update(conversations)
        .set({ attention, attentionAt: new Date() })
        .where(eq(conversations.id, conversation!.id));
    }

    await expect(
      pool.query(
        `UPDATE conversations SET attention = 'other', attention_at = now() WHERE id = $1`,
        [conversation!.id],
      ),
    ).rejects.toMatchObject({ code: '23514', constraint: 'conversations_attention_check' });
  });

  it('has the queue of the turns: one job waiting and one running per conversation', async () => {
    const { rows } = await pool.query<{
      policy: string;
      retry_limit: number;
      expire_seconds: number;
      dead_letter: string;
    }>(
      'SELECT policy, retry_limit, expire_seconds, dead_letter FROM pgboss.queue WHERE name = $1',
      [AI_REPLY_QUEUE],
    );

    expect(rows).toEqual([
      // Stage 10, part 40: ten minutes (AI_TURN_EXPIRE_SECONDS).
      { policy: 'stately', retry_limit: 3, expire_seconds: 600, dead_letter: DEAD_LETTER_QUEUE },
    ]);
  });
});
