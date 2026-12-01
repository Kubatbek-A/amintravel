import { randomBytes } from 'node:crypto';
import type { SearchQuery } from '@amin/contracts';
import { eq, inArray, like } from 'drizzle-orm';
import type { PinoLogger } from 'nestjs-pino';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, inject, it } from 'vitest';
import {
  removeOldToolCalls,
  TOOL_CALL_RETENTION_BATCH,
  TOOL_CALL_RETENTION_DAYS,
  TOOL_CALL_RETENTION_MAX_BATCHES,
} from '../src/ai/tool-call-retention.js';
import { removeOldToolTraces, TOOL_TRACE_RETENTION_DAYS } from '../src/ai/tool-trace.js';
import { loadConfig } from '../src/config/config.js';
import { createDb, createPool, type Db } from '../src/db/client.js';
import {
  aiRuns,
  aiToolTraces,
  aiTurns,
  conversationOffers,
  conversations,
  customers,
  leads,
  offers,
  searches,
  suppliers,
  toolCalls,
} from '../src/db/schema.js';
import { removeOldSearches, SEARCH_RETENTION_DAYS } from '../src/search/search-retention.js';
import { CleanupService } from '../src/worker/cleanup.service.js';

const DAY_MS = 24 * 60 * 60 * 1000;
const runId = randomBytes(3).toString('hex');
/** The searches of this file: removed after each test, whatever the test left. */
const HASH_PREFIX = `test-ai-retention-${runId}-`;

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

describe('the retention of what the AI did', () => {
  let pool: pg.Pool;
  let db: Db;
  let kompasId: string;
  let counter = 0;
  /** Customers this file created: their leads, then their conversations go after each test. */
  const created: string[] = [];

  beforeAll(async () => {
    pool = createPool(
      loadConfig({ DATABASE_URL: inject('databaseUrl') }),
      'amin-test',
      () => undefined,
    );
    db = createDb(pool);
    const [kompas] = await db.select().from(suppliers).where(eq(suppliers.code, 'kompas'));
    kompasId = kompas!.id;
  });

  afterEach(async () => {
    if (created.length > 0) {
      await db.delete(leads).where(inArray(leads.customerId, created));
      await db.delete(conversations).where(inArray(conversations.customerId, created));
      await db.delete(customers).where(inArray(customers.id, created));
      created.length = 0;
    }
    await db.delete(searches).where(like(searches.queryHash, `${HASH_PREFIX}%`));
  });

  afterAll(async () => {
    await pool.end();
  });

  const newConversation = async () => {
    const [customer] = await db.insert(customers).values({}).returning();
    created.push(customer!.id);
    const [conversation] = await db
      .insert(conversations)
      .values({ customerId: customer!.id, channel: 'whatsapp', mode: 'ai' })
      .returning();
    return conversation!;
  };
  /** A run of a new conversation with one call of a tool made each of `daysAgo` days before `now`. */
  const seedCalls = async (now: Date, daysAgo: number[]) => {
    const conversation = await newConversation();
    const [turn] = await db
      .insert(aiTurns)
      .values({ conversationId: conversation.id, leaseUntil: now })
      .returning();
    const [run] = await db
      .insert(aiRuns)
      .values({
        turnId: turn!.id,
        conversationId: conversation.id,
        model: 'gpt-6-luna',
        effort: 'low',
        createdAt: new Date(now.getTime() - Math.max(...daysAgo) * DAY_MS),
      })
      .returning();
    const calls = await db
      .insert(toolCalls)
      .values(
        daysAgo.map((days, index) => ({
          aiRunId: run!.id,
          step: index + 1,
          name: 'create_lead',
          input: { customer_name: 'Айгуль' },
          output: { status: 'created' },
          status: 'ok' as const,
          durationMs: 10,
          createdAt: new Date(now.getTime() - days * DAY_MS),
        })),
      )
      .returning({ id: toolCalls.id });
    return { runId: run!.id, callIds: calls.map((call) => call.id) };
  };
  const callsLeft = async (ids: string[]) =>
    (await db.select({ id: toolCalls.id }).from(toolCalls).where(inArray(toolCalls.id, ids))).map(
      (row) => row.id,
    );
  /** A search made `daysAgo` days before `now` with `count` offers. */
  const seedSearch = async (now: Date, daysAgo: number, count = 2) => {
    const createdAt = new Date(now.getTime() - daysAgo * DAY_MS);
    const [search] = await db
      .insert(searches)
      .values({
        query: QUERY,
        queryHash: `${HASH_PREFIX}${(counter += 1)}`,
        partial: false,
        resultCount: count,
        supplierResults: [],
        durationMs: 10,
        createdAt,
      })
      .returning({ id: searches.id });
    const rows = await db
      .insert(offers)
      .values(
        Array.from({ length: count }, (_, index) => ({
          searchId: search!.id,
          rank: index + 1,
          supplierId: kompasId,
          externalOfferId: `0x${index}`,
          request: {},
          hotelExternalId: '1',
          hotelName: 'Hotel',
          resortExternalId: '2',
          resortName: 'Resort',
          room: 'STD',
          meal: 'AI',
          checkIn: '2026-11-03',
          nights: 7,
          adults: 2,
          price: 1000,
          currency: 'USD',
          hotelAvailability: 'yes' as const,
          flightThere: 'yes' as const,
          flightBack: 'yes' as const,
          raw: {},
          createdAt,
        })),
      )
      .returning({ id: offers.id });
    return { searchId: search!.id, offerIds: rows.map((row) => row.id) };
  };
  const searchesLeft = async (ids: string[]) =>
    (await db.select({ id: searches.id }).from(searches).where(inArray(searches.id, ids))).map(
      (row) => row.id,
    );

  it('removes the calls of tools made more than 90 days ago, and keeps the run and the rest', async () => {
    const now = new Date();
    const { runId: run, callIds } = await seedCalls(now, [
      TOOL_CALL_RETENTION_DAYS + 2,
      TOOL_CALL_RETENTION_DAYS + 1,
      TOOL_CALL_RETENTION_DAYS - 1,
    ]);

    expect(await removeOldToolCalls(db, now)).toBe(2);

    expect(await callsLeft(callIds)).toEqual([callIds[2]]);
    expect(await db.select({ id: aiRuns.id }).from(aiRuns).where(eq(aiRuns.id, run))).toEqual([
      { id: run },
    ]);
  });

  it('removes the trace of the calls older than 30 days, and keeps the run and the rest (stage 10, part 49)', async () => {
    const now = new Date();
    const { runId: run } = await seedCalls(now, [1]);
    const traces = await db
      .insert(aiToolTraces)
      .values(
        [
          TOOL_TRACE_RETENTION_DAYS + 2,
          TOOL_TRACE_RETENTION_DAYS + 1,
          TOOL_TRACE_RETENTION_DAYS - 1,
        ].map((days, index) => ({
          aiRunId: run,
          step: index + 1,
          name: 'search_tours',
          params: { country: 'Турция' },
          result: { status: 'found' },
          status: 'ok' as const,
          durationMs: 10,
          createdAt: new Date(now.getTime() - days * DAY_MS),
        })),
      )
      .returning({ id: aiToolTraces.id });

    expect(await removeOldToolTraces(db, now)).toBe(2);
    const left = await db
      .select({ id: aiToolTraces.id })
      .from(aiToolTraces)
      .where(
        inArray(
          aiToolTraces.id,
          traces.map((one) => one.id),
        ),
      );
    expect(left).toEqual([traces[2]]);
    expect(await db.select({ id: aiRuns.id }).from(aiRuns).where(eq(aiRuns.id, run))).toEqual([
      { id: run },
    ]);
  });

  it('removes them in batches, oldest first, and no more batches than a run allows', async () => {
    const now = new Date();
    const { callIds } = await seedCalls(now, [100, 99, 98, 97, 96]);

    expect(await removeOldToolCalls(db, now, { batch: 2, maxBatches: 2 })).toBe(4);
    expect(await callsLeft(callIds)).toEqual([callIds[4]]);
    expect(await removeOldToolCalls(db, now, { batch: 2, maxBatches: 2 })).toBe(1);
    expect(await callsLeft(callIds)).toEqual([]);
  });

  it('keeps each run small: a thousand calls a batch, twenty batches a run', () => {
    expect(TOOL_CALL_RETENTION_BATCH).toBe(1000);
    expect(TOOL_CALL_RETENTION_MAX_BATCHES).toBe(20);
  });

  it('keeps an old search whose offer a lead refers to, with all its offers, and removes the others', async () => {
    const now = new Date();
    const conversation = await newConversation();
    const ofLead = await seedSearch(now, SEARCH_RETENTION_DAYS + 5, 3);
    const other = await seedSearch(now, SEARCH_RETENTION_DAYS + 4, 2);
    await db.insert(leads).values({
      conversationId: conversation.id,
      customerId: conversation.customerId,
      offerId: ofLead.offerIds[1]!,
      source: 'ai',
      priceAtSearch: 1000,
      recheckStatus: 'unconfirmed',
      currency: 'USD',
      customerName: 'Айгуль',
    });
    await db
      .insert(conversationOffers)
      .values({ conversationId: conversation.id, number: 1, offerId: other.offerIds[0]! });

    const result = await removeOldSearches(db, now);

    expect(result).toEqual({ searches: 1, offers: 2 });
    expect(await searchesLeft([ofLead.searchId, other.searchId])).toEqual([ofLead.searchId]);
    expect(
      await db.select({ id: offers.id }).from(offers).where(eq(offers.searchId, ofLead.searchId)),
    ).toHaveLength(3);
    // The number the AI gave an offer goes with it.
    expect(
      await db
        .select()
        .from(conversationOffers)
        .where(eq(conversationOffers.conversationId, conversation.id)),
    ).toEqual([]);
    // A later run passes it over again.
    expect(await removeOldSearches(db, now)).toEqual({ searches: 0, offers: 0 });
  });

  it('is part of the cleanup job', async () => {
    const now = new Date();
    const { callIds } = await seedCalls(now, [TOOL_CALL_RETENTION_DAYS + 1]);
    const lines: { fields: unknown; message: string }[] = [];
    const logger = {
      info: (fields: unknown, message: string) => lines.push({ fields, message }),
    } as unknown as PinoLogger;

    const result = await new CleanupService(db, logger).run(now);

    expect(await callsLeft(callIds)).toEqual([]);
    expect(result.toolCalls).toBeGreaterThanOrEqual(1);
    // Stage 10, part 49: the trace of the calls, 30 days.
    expect(result.toolTraces).toBeGreaterThanOrEqual(0);
    expect(lines).toEqual([{ fields: result, message: 'cleanup done' }]);
  });
});
