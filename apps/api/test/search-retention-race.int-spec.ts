import { randomBytes } from 'node:crypto';
import type { SearchQuery } from '@amin/contracts';
import { eq, inArray, like, type SQL } from 'drizzle-orm';
import type { PinoLogger } from 'nestjs-pino';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, inject, it } from 'vitest';
import { loadConfig } from '../src/config/config.js';
import { createDb, createPool, type Db } from '../src/db/client.js';
import { conversations, customers, leads, offers, searches, suppliers } from '../src/db/schema.js';
import { removeOldSearches, SEARCH_RETENTION_DAYS } from '../src/search/search-retention.js';
import { CleanupService } from '../src/worker/cleanup.service.js';

const DAY_MS = 24 * 60 * 60 * 1000;
const runId = randomBytes(3).toString('hex');
/** The searches of this file: removed after each test, whatever the test left. */
const HASH_PREFIX = `test-search-retention-race-${runId}-`;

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

/**
 * A lead made on an offer of an old search between the moment the cleanup picks the search and the
 * moment it removes the offers: RESTRICT refuses the removal (23001). The cleanup passes the search
 * over and goes on, instead of failing as a whole (stage 4, part 1 carry; stage 6, part 3).
 */
describe('the retention of searches when a lead comes meanwhile', () => {
  let pool: pg.Pool;
  let db: Db;
  let kompasId: string;
  let counter = 0;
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

  /** A search made `daysAgo` days before `now` with two offers. */
  const seedSearch = async (now: Date, daysAgo: number) => {
    const createdAt = new Date(now.getTime() - daysAgo * DAY_MS);
    const [search] = await db
      .insert(searches)
      .values({
        query: QUERY,
        queryHash: `${HASH_PREFIX}${(counter += 1)}`,
        partial: false,
        resultCount: 2,
        supplierResults: [],
        durationMs: 10,
        createdAt,
      })
      .returning({ id: searches.id });
    const rows = await db
      .insert(offers)
      .values(
        [1, 2].map((rank) => ({
          searchId: search!.id,
          rank,
          supplierId: kompasId,
          externalOfferId: `0x${rank}`,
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
  /** A lead of a new conversation on `offerId`. */
  const makeLead = async (offerId: string) => {
    const [customer] = await db.insert(customers).values({}).returning();
    created.push(customer!.id);
    const [conversation] = await db
      .insert(conversations)
      .values({ customerId: customer!.id, channel: 'whatsapp', mode: 'ai' })
      .returning();
    await db.insert(leads).values({
      conversationId: conversation!.id,
      customerId: customer!.id,
      offerId,
      source: 'ai',
      priceAtSearch: 1000,
      recheckStatus: 'unconfirmed',
      currency: 'USD',
      customerName: 'Айгуль',
    });
  };
  /** `db`, whose first removal of offers makes a lead on `offerId` just before it runs. */
  const racing = (offerId: string): Db => {
    let raced = false;
    return new Proxy(db, {
      get(target, property, receiver) {
        if (property !== 'delete') return Reflect.get(target, property, receiver) as unknown;
        return (table: typeof offers) => {
          const statement = target.delete(table);
          if (table !== offers || raced) return statement;
          raced = true;
          return {
            where: async (condition: SQL | undefined) => {
              await makeLead(offerId);
              return statement.where(condition);
            },
          };
        };
      },
    });
  };
  const searchesLeft = async (ids: string[]) =>
    (await db.select({ id: searches.id }).from(searches).where(inArray(searches.id, ids))).map(
      (row) => row.id,
    );

  it('passes over the search a lead took meanwhile and removes the others of the batch', async () => {
    const now = new Date();
    const ofLead = await seedSearch(now, SEARCH_RETENTION_DAYS + 5);
    const other = await seedSearch(now, SEARCH_RETENTION_DAYS + 4);

    const result = await removeOldSearches(racing(ofLead.offerIds[0]!), now, {
      batch: 2,
      maxBatches: 5,
    });

    expect(result).toEqual({ searches: 1, offers: 2 });
    expect(await searchesLeft([ofLead.searchId, other.searchId])).toEqual([ofLead.searchId]);
    expect(
      await db.select({ id: offers.id }).from(offers).where(eq(offers.searchId, ofLead.searchId)),
    ).toHaveLength(2);
  });

  it('lets the cleanup job finish', async () => {
    const now = new Date();
    const ofLead = await seedSearch(now, SEARCH_RETENTION_DAYS + 5);
    const logger = { info: () => undefined } as unknown as PinoLogger;

    const result = await new CleanupService(racing(ofLead.offerIds[0]!), logger).run(now);

    expect(result.searches).toBeGreaterThanOrEqual(0);
    expect(await searchesLeft([ofLead.searchId])).toEqual([ofLead.searchId]);
  });
});
