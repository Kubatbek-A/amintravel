import { randomUUID } from 'node:crypto';
import { eq, inArray, sql } from 'drizzle-orm';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, inject, it } from 'vitest';
import { AiRunLog } from '../src/ai/ai-run-log.js';
import { AiTurns, marksForManager, type TakeConditions } from '../src/ai/ai-turns.js';
import { loadConfig } from '../src/config/config.js';
import { ContactPolicy } from '../src/conversations/contact-policy.js';
import { ConversationsStore } from '../src/conversations/conversations-store.js';
import { createDb, createPool, type Db } from '../src/db/client.js';
import { aiTurns, conversations, customers } from '../src/db/schema.js';
import { createBoss } from '../src/queue/pg-boss.js';
import { QueueService } from '../src/queue/queue.module.js';
import { AI_REPLY_QUEUE } from '../src/queue/queues.js';
import { SettingsService } from '../src/settings/settings.service.js';

const CONDITIONS: TakeConditions = {
  enabled: true,
  keyed: true,
  dailyBudgetUsd: 100,
  maxReplyAgeMinutes: 30,
};

/**
 * While Instagram's account is not connected, or must be connected again (stage 10, part 29), the
 * AI does not answer Instagram: the turn does not start and the conversation waits for a manager
 * (`channel_down`), as without a key of the model (`ai_no_key`).
 */
describe('the turn of the AI while Instagram’s account is down (stage 10, part 29)', () => {
  let pool: pg.Pool;
  let db: Db;
  let turns: AiTurns;
  let store: ConversationsStore;
  const created = new Set<string>();

  /** A conversation of Instagram whose customer just wrote, its turn due now. */
  const due = async () => {
    const at = new Date(Date.now() - 1_000);
    const outcome = await store.recordInbound({
      channel: 'instagram',
      identities: [
        { kind: 'instagram', externalId: `zernio:conv-${randomUUID()}` },
        { kind: 'instagram_username', externalId: `client.${randomUUID().slice(0, 8)}` },
      ],
      externalId: `test-ig-down-${randomUUID()}`,
      type: 'text',
      text: 'Нужен тур в Анталью',
      occurredAt: at,
    });
    if (outcome.outcome === 'refused') throw new Error('refused');
    created.add(outcome.customerId);
    await db
      .update(conversations)
      .set({ aiDueAt: new Date(Date.now() - 500), aiSeriesStartedAt: at })
      .where(eq(conversations.id, outcome.conversationId));
    return outcome.conversationId;
  };

  beforeAll(() => {
    const config = loadConfig({
      DATABASE_URL: inject('databaseUrl'),
      ZERNIO_API_KEY: 'sk-test-0123456789abcdef',
      ZERNIO_WEBHOOK_SECRET: 'whsec-0123456789abcdef',
      INSTAGRAM_ALLOWED_USERNAMES: '*',
    });
    pool = createPool(config, 'amin-test', () => undefined);
    db = createDb(pool);
    const policy = new ContactPolicy(
      new SettingsService({ load: () => Promise.resolve([]) }, { warn: () => undefined }),
      config,
    );
    turns = new AiTurns(
      pool,
      policy,
      new QueueService(createBoss({ pool, role: 'web' })),
      new AiRunLog(db),
    );
    store = new ConversationsStore(pool, policy);
  });

  afterEach(async () => {
    if (created.size === 0) return;
    await db.execute(
      sql`DELETE FROM pgboss.job WHERE name = ${AI_REPLY_QUEUE} AND singleton_key IN (SELECT id::text FROM conversations WHERE customer_id IN ${[...created]})`,
    );
    const ids = db
      .select({ id: conversations.id })
      .from(conversations)
      .where(inArray(conversations.customerId, [...created]));
    await db.delete(aiTurns).where(inArray(aiTurns.conversationId, ids));
    await db.delete(conversations).where(inArray(conversations.customerId, [...created]));
    await db.delete(customers).where(inArray(customers.id, [...created]));
    created.clear();
  });

  afterAll(async () => {
    await pool.end();
  });

  it('does not start the turn and leaves the conversation to a manager (`channel_down`)', async () => {
    const conversationId = await due();

    const outcome = await turns.take(conversationId, { ...CONDITIONS, instagramUnavailable: true });

    expect(outcome).toEqual({ kind: 'skipped', reason: 'channel_down' });
    expect(marksForManager('channel_down')).toBe(true);
    const [conversation] = await db
      .select()
      .from(conversations)
      .where(eq(conversations.id, conversationId));
    expect(conversation).toMatchObject({ attention: 'channel_down', aiDueAt: null });
    expect(conversation!.attentionAt).toBeInstanceOf(Date);
  });

  it('answers Instagram as before while its account works', async () => {
    const conversationId = await due();

    const outcome = await turns.take(conversationId, {
      ...CONDITIONS,
      instagramUnavailable: false,
    });

    expect(outcome.kind).toBe('taken');
  });
});
