import { eq, sql } from 'drizzle-orm';
import type pg from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { CATALOG_WRITE_BATCH, CatalogStore } from '../src/catalog/catalog-store.js';
import { CatalogSync, type CatalogSyncTarget } from '../src/catalog/catalog-sync.js';
import { loadConfig } from '../src/config/config.js';
import { Secret } from '../src/config/secret.js';
import { createDb, createPool, type Db } from '../src/db/client.js';
import { suppliers } from '../src/db/schema.js';
import { SamoAdapter } from '../src/suppliers/samo/samo-adapter.js';
import { SamoTransport, type SupplierLogger } from '../src/suppliers/samo/samo-transport.js';
import type { SupplierHotel } from '../src/suppliers/travel-supplier.js';
import { FakeSamoServer } from './support/fake-samo-server.js';
import { serveSyntheticCatalog } from './support/samo-catalog.js';
import { recordStatements, type StatementLog } from './support/statement-counter.js';

const TOKEN = 'fake-samo-token-volume';
const silent: SupplierLogger = { debug: () => undefined, warn: () => undefined };
const quiet = { debug: () => undefined, info: () => undefined, warn: () => undefined };

/** A large supplier: 3 departure cities × 10 countries × 2 000 hotels (60 000 hotel rows read). */
const SHAPE = {
  departures: 3,
  countries: 10,
  resortsPerCountry: 40,
  hotelsPerCountry: 2_000,
  meals: 8,
};
const HOTELS = SHAPE.countries * SHAPE.hotelsPerCountry;

/** Generous bounds for a laptop or a CI runner; the plan records the measured values. */
const FIRST_SYNC_LIMIT_MS = 60_000;
const SECOND_SYNC_LIMIT_MS = 30_000;
const HEAP_GROWTH_LIMIT_BYTES = 256 * 1024 * 1024;

/** The catalog store, noting for each hotel write how many hotel lists had been asked for. */
class WatchedStore extends CatalogStore {
  readonly hotelWrites: { rows: number; hotelRequests: number }[] = [];

  constructor(
    db: Db,
    pool: pg.Pool,
    private readonly fake: FakeSamoServer,
  ) {
    super(db, pool);
  }

  override writeHotels(supplierId: string, rows: readonly SupplierHotel[]): Promise<number> {
    this.hotelWrites.push({
      rows: rows.length,
      hotelRequests: this.fake.requests.filter((request) => request.action === 'SearchTour_HOTELS')
        .length,
    });
    return super.writeHotels(supplierId, rows);
  }
}

describe('catalog sync of a large supplier', () => {
  let fake: FakeSamoServer;
  let pool: pg.Pool;
  let db: Db;
  let log: StatementLog;
  let store: WatchedStore;
  let sync: CatalogSync;
  let adapter: SamoAdapter;
  let supplier: CatalogSyncTarget;

  beforeAll(async () => {
    fake = await FakeSamoServer.start(TOKEN);
    serveSyntheticCatalog(fake, SHAPE);
    adapter = new SamoAdapter(
      new SamoTransport({
        supplierCode: 'test-volume',
        credentials: { baseUrl: fake.baseUrl, token: new Secret(TOKEN) },
        logger: silent,
      }),
    );
    pool = createPool(
      loadConfig({ DATABASE_URL: inject('databaseUrl') }),
      'amin-test',
      () => undefined,
    );
    log = recordStatements(pool);
    db = createDb(pool);
    store = new WatchedStore(db, pool, fake);
    sync = new CatalogSync(store, quiet);
    const [row] = await db
      .insert(suppliers)
      .values({ code: 'test-volume', name: 'Test Volume', adapter: 'samo', envIndex: 9 })
      .returning();
    supplier = { id: row!.id, code: row!.code };
  });

  afterAll(async () => {
    await db.delete(suppliers).where(eq(suppliers.code, 'test-volume'));
    await fake.close();
    await pool.end();
  });

  const hotelVersions = async () =>
    (
      await db.execute<{ xmin: string }>(
        sql`SELECT xmin::text AS xmin FROM supplier_hotels WHERE supplier_id = ${supplier.id} ORDER BY id`,
      )
    ).rows.map((row) => row.xmin);

  it('reads it country by country, in batches, within the time and memory bounds', async () => {
    const heapBefore = process.memoryUsage().heapUsed;
    let heapPeak = heapBefore;
    const sampler = setInterval(() => {
      heapPeak = Math.max(heapPeak, process.memoryUsage().heapUsed);
    }, 10);
    const started = performance.now();
    let result;
    try {
      result = await sync.sync(supplier, adapter);
    } finally {
      clearInterval(sampler);
    }
    const ms = performance.now() - started;

    expect(result.counts).toEqual({
      departures: 3,
      countries: 10,
      routes: 30,
      resorts: 400,
      meals: 8,
      hotels: HOTELS,
    });
    expect(result.written.hotels).toBe(HOTELS);
    // Country by country: the hotels of a country are written before the next country is asked
    // for, so at most one country's answers (3 × 2 000 hotels) are held at a time.
    expect(store.hotelWrites).toEqual(
      Array.from({ length: SHAPE.countries }, (_, index) => ({
        rows: SHAPE.hotelsPerCountry,
        hotelRequests: SHAPE.departures * (index + 1),
      })),
    );
    // Batches: 2 000 hotels of a country are two INSERTs, never one per row.
    const hotelInserts = log.statements.filter((statement) =>
      statement.startsWith('insert into "supplier_hotels"'),
    );
    expect(hotelInserts).toHaveLength(
      SHAPE.countries * Math.ceil(SHAPE.hotelsPerCountry / CATALOG_WRITE_BATCH),
    );
    expect(log.statements.length).toBeLessThan(150);
    expect(ms).toBeLessThan(FIRST_SYNC_LIMIT_MS);
    expect(heapPeak - heapBefore).toBeLessThan(HEAP_GROWTH_LIMIT_BYTES);
    console.info(
      `catalog volume, first sync: ${Math.round(ms)} ms, ${log.statements.length} statements, heap +${Math.round((heapPeak - heapBefore) / 1024 / 1024)} MiB`,
    );
  }, 120_000);

  it('rewrites nothing on a second sync of the same catalog', async () => {
    const before = await hotelVersions();
    log.reset();
    const started = performance.now();

    const result = await sync.sync(supplier, adapter);

    const ms = performance.now() - started;
    expect(result.written).toEqual({
      departures: 0,
      countries: 0,
      routes: 0,
      resorts: 0,
      meals: 0,
      hotels: 0,
    });
    expect(result.deactivated.hotels).toBe(0);
    expect(await hotelVersions()).toEqual(before);
    expect(ms).toBeLessThan(SECOND_SYNC_LIMIT_MS);
    console.info(
      `catalog volume, second sync: ${Math.round(ms)} ms, ${log.statements.length} statements`,
    );
  }, 120_000);
});
