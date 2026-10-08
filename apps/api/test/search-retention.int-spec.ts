import { randomBytes } from 'node:crypto';
import type { SearchQuery } from '@amin/contracts';
import { eq, inArray, like } from 'drizzle-orm';
import type { PinoLogger } from 'nestjs-pino';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, inject, it } from 'vitest';
import { loadConfig } from '../src/config/config.js';
import { createDb, createPool, type Db } from '../src/db/client.js';
import { offers, searches, suppliers } from '../src/db/schema.js';
import {
  removeOldSearches,
  SEARCH_RETENTION_BATCH,
  SEARCH_RETENTION_DAYS,
  SEARCH_RETENTION_MAX_BATCHES,
} from '../src/search/search-retention.js';
import { CleanupService } from '../src/worker/cleanup.service.js';

const DAY_MS = 24 * 60 * 60 * 1000;
const runId = randomBytes(3).toString('hex');
/** The searches of this file: removed after each test, whatever the test left. */
const HASH_PREFIX = `test-search-retention-${runId}-`;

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

describe('the retention of searches', () => {
  let pool: pg.Pool;
  let db: Db;
  let kompasId: string;
  let counter = 0;

  /** A search made `daysAgo` days before `now`, with `offerCount` offers. */
  const seed = async (now: Date, daysAgo: number, offerCount = 2): Promise<string> => {
    const createdAt = new Date(now.getTime() - daysAgo * DAY_MS);
    const [search] = await db
      .insert(searches)
      .values({
        query: QUERY,
        queryHash: `${HASH_PREFIX}${(counter += 1)}`,
        partial: false,
        resultCount: offerCount,
        supplierResults: [],
        durationMs: 10,
        createdAt,
      })
      .returning({ id: searches.id });
    if (offerCount > 0) {
      await db.insert(offers).values(
        Array.from({ length: offerCount }, (_, index) => ({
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
          price: 100,
          currency: 'USD',
          hotelAvailability: 'yes' as const,
          flightThere: 'yes' as const,
          flightBack: 'yes' as const,
          raw: {},
          createdAt,
        })),
      );
    }
    return search!.id;
  };
  const left = async (ids: string[]) =>
    (await db.select({ id: searches.id }).from(searches).where(inArray(searches.id, ids))).map(
      (row) => row.id,
    );
  const offersOf = async (ids: string[]) =>
    (await db.select({ id: offers.id }).from(offers).where(inArray(offers.searchId, ids))).length;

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
    await db.delete(searches).where(like(searches.queryHash, `${HASH_PREFIX}%`));
  });

  afterAll(async () => {
    await pool.end();
  });

  it('removes the searches older than 30 days with their offers, and keeps the rest', async () => {
    const now = new Date();
    const old = await seed(now, SEARCH_RETENTION_DAYS + 1, 3);
    const empty = await seed(now, SEARCH_RETENTION_DAYS + 2, 0);
    const kept = await seed(now, SEARCH_RETENTION_DAYS - 1);
    const fresh = await seed(now, 0);

    const result = await removeOldSearches(db, now);

    expect(result).toEqual({ searches: 2, offers: 3 });
    expect((await left([old, empty, kept, fresh])).sort()).toEqual([kept, fresh].sort());
    expect(await offersOf([old])).toBe(0);
    expect(await offersOf([kept, fresh])).toBe(4);
  });

  it('removes them in batches, oldest first, and no more batches than a run allows', async () => {
    const now = new Date();
    const ids: string[] = [];
    for (let day = 0; day < 5; day += 1)
      ids.push(await seed(now, SEARCH_RETENTION_DAYS + 10 - day));

    const first = await removeOldSearches(db, now, { batch: 2, maxBatches: 2 });

    expect(first).toEqual({ searches: 4, offers: 8 });
    // The newest of the five is the one left for the next run.
    expect(await left(ids)).toEqual([ids[4]]);
    expect(await removeOldSearches(db, now, { batch: 2, maxBatches: 2 })).toEqual({
      searches: 1,
      offers: 2,
    });
    expect(await left(ids)).toEqual([]);
  });

  it('keeps each run small: twenty searches a batch, fifty batches a run', () => {
    expect(SEARCH_RETENTION_BATCH).toBe(20);
    expect(SEARCH_RETENTION_MAX_BATCHES).toBe(50);
  });

  it('is part of the cleanup job', async () => {
    const now = new Date();
    const old = await seed(now, SEARCH_RETENTION_DAYS + 1);
    const lines: { fields: unknown; message: string }[] = [];
    const logger = {
      info: (fields: unknown, message: string) => lines.push({ fields, message }),
    } as unknown as PinoLogger;

    const result = await new CleanupService(db, logger).run(now);

    expect(await left([old])).toEqual([]);
    expect(result.searches).toBeGreaterThanOrEqual(1);
    expect(result.offers).toBeGreaterThanOrEqual(2);
    expect(lines).toEqual([{ fields: result, message: 'cleanup done' }]);
  });
});
