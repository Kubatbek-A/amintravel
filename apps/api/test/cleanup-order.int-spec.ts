import { randomBytes } from 'node:crypto';
import type { SearchQuery } from '@amin/contracts';
import { eq, inArray, like } from 'drizzle-orm';
import type { PinoLogger } from 'nestjs-pino';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, inject, it } from 'vitest';
import { loadConfig } from '../src/config/config.js';
import { createDb, createPool, type Db } from '../src/db/client.js';
import {
  aiRuns,
  aiTurns,
  conversations,
  customers,
  offers,
  searches,
  toolCalls,
} from '../src/db/schema.js';
import { CleanupService } from '../src/worker/cleanup.service.js';

const DAY_MS = 24 * 60 * 60 * 1000;
const runId = randomBytes(3).toString('hex');
const HASH_PREFIX = `test-cleanup-order-${runId}-`;

const QUERY: SearchQuery = {
  departure: 'Бишкек',
  country: 'Турция',
  resorts: [],
  checkIn: { from: '2026-11-01', to: '2026-11-07' },
  nights: { from: 7, to: 10 },
  adults: 2,
  childrenAges: [],
  meals: [],
  stars: [],
};

/** The order of the cleanup: what has the customer's data goes before any step that may fail. */
describe('the order of the cleanup', () => {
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
    await db.delete(searches).where(like(searches.queryHash, `${HASH_PREFIX}%`));
    if (created.length === 0) return;
    await db.delete(conversations).where(inArray(conversations.customerId, created));
    await db.delete(customers).where(inArray(customers.id, created));
    created.length = 0;
  });

  afterAll(async () => {
    await pool.end();
  });

  it('removes the old calls of tools even when the removal of old searches fails after them', async () => {
    const now = new Date();
    const [customer] = await db.insert(customers).values({}).returning();
    created.push(customer!.id);
    const [conversation] = await db
      .insert(conversations)
      .values({ customerId: customer!.id, channel: 'whatsapp', mode: 'ai' })
      .returning();
    const [turn] = await db
      .insert(aiTurns)
      .values({ conversationId: conversation!.id, leaseUntil: now })
      .returning();
    const [run] = await db
      .insert(aiRuns)
      .values({
        turnId: turn!.id,
        conversationId: conversation!.id,
        model: 'gpt-6-luna',
        effort: 'low',
      })
      .returning();
    const [old] = await db
      .insert(toolCalls)
      .values({
        aiRunId: run!.id,
        step: 1,
        name: 'search_tours',
        input: { customer_name: 'Айгуль' },
        status: 'ok',
        durationMs: 1,
        createdAt: new Date(now.getTime() - 100 * DAY_MS),
      })
      .returning();
    await db.insert(searches).values({
      query: QUERY,
      queryHash: `${HASH_PREFIX}1`,
      partial: false,
      resultCount: 0,
      supplierResults: [],
      durationMs: 1,
      createdAt: new Date(now.getTime() - 40 * DAY_MS),
    });
    // The removal of offers fails, as RESTRICT would for a lead made at that moment.
    const failing = new Proxy(db, {
      get(target, property, receiver) {
        if (property !== 'delete') return Reflect.get(target, property, receiver) as unknown;
        return (table: unknown) =>
          table === offers
            ? { where: () => Promise.reject(new Error('restrict_violation')) }
            : target.delete(table as typeof offers);
      },
    });
    const logger = { info: () => undefined } as unknown as PinoLogger;

    await expect(new CleanupService(failing, logger).run(now)).rejects.toThrow(
      'restrict_violation',
    );

    expect(await db.select().from(toolCalls).where(eq(toolCalls.id, old!.id))).toEqual([]);
  });
});
