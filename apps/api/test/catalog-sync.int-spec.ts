import { and, eq, inArray, sql } from 'drizzle-orm';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, inject, it } from 'vitest';
import { CatalogStore } from '../src/catalog/catalog-store.js';
import {
  CATALOG_SYNC_REQUESTS_AT_A_TIME,
  CatalogSync,
  CatalogSyncError,
  type CatalogSyncLogger,
  type CatalogSyncTarget,
} from '../src/catalog/catalog-sync.js';
import { loadConfig } from '../src/config/config.js';
import { Secret } from '../src/config/secret.js';
import { createDb, createPool, type Db } from '../src/db/client.js';
import { supplierHotels, supplierResorts, suppliers } from '../src/db/schema.js';
import { SamoAdapter } from '../src/suppliers/samo/samo-adapter.js';
import { SamoTransport, type SupplierLogger } from '../src/suppliers/samo/samo-transport.js';
import { SupplierError } from '../src/suppliers/supplier-error.js';
import type { TravelSupplier } from '../src/suppliers/travel-supplier.js';
import { type FakeSamoResponder, FakeSamoServer } from './support/fake-samo-server.js';
import {
  countryIdOf,
  hotelIdOf,
  resortIdOf,
  serveSyntheticCatalog,
  type SyntheticCatalogShape,
} from './support/samo-catalog.js';
import { recordStatements, type StatementLog } from './support/statement-counter.js';

const TOKEN = 'fake-samo-token-sync';
const silent: SupplierLogger = { debug: () => undefined, warn: () => undefined };

/** Two departure cities selling the same three countries: every resort and hotel comes twice. */
const SHAPE: SyntheticCatalogShape = {
  departures: 2,
  countries: 3,
  resortsPerCountry: 4,
  hotelsPerCountry: 20,
  meals: 3,
};
const NOTHING_SKIPPED = { resorts: 0, meals: 0, hotels: 0 };
const NOTHING_HELD = {
  all: false,
  countries: [],
  departures: [],
  routes: 0,
  resorts: 0,
  hotels: 0,
};
const CATALOG_TABLES = [
  'supplier_departures',
  'supplier_countries',
  'supplier_routes',
  'supplier_resorts',
  'supplier_meals',
  'supplier_hotels',
];

interface LogLine {
  level: string;
  fields: Record<string, unknown>;
  message: string;
}

describe('CatalogSync', () => {
  const lines: LogLine[] = [];
  const logger: CatalogSyncLogger = {
    debug: (fields, message) => lines.push({ level: 'debug', fields, message }),
    info: (fields, message) => lines.push({ level: 'info', fields, message }),
    warn: (fields, message) => lines.push({ level: 'warn', fields, message }),
  };
  let fake: FakeSamoServer;
  let adapter: SamoAdapter;
  let pool: pg.Pool;
  let db: Db;
  let log: StatementLog;
  let sync: CatalogSync;
  let supplier: CatalogSyncTarget;

  beforeAll(async () => {
    fake = await FakeSamoServer.start(TOKEN);
    adapter = new SamoAdapter(
      new SamoTransport({
        supplierCode: 'test-sync',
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
    sync = new CatalogSync(new CatalogStore(db, pool), logger);
  });

  beforeEach(async () => {
    const [row] = await db
      .insert(suppliers)
      .values({ code: 'test-sync', name: 'Test Sync', adapter: 'samo', envIndex: 9 })
      .returning();
    supplier = { id: row!.id, code: row!.code };
    serveSyntheticCatalog(fake, SHAPE);
    log.reset();
    lines.length = 0;
  });

  afterEach(async () => {
    fake.reset();
    await db.delete(suppliers).where(eq(suppliers.code, 'test-sync'));
  });

  afterAll(async () => {
    await fake.close();
    await pool.end();
  });

  /** Rows per catalog table of the supplier: [all, active]. */
  async function rowCounts(): Promise<Record<string, [number, number]>> {
    const counts: Record<string, [number, number]> = {};
    for (const table of CATALOG_TABLES) {
      const [row] = (
        await db.execute<{ total: string; active: string }>(
          sql`SELECT count(*) AS total, count(*) FILTER (WHERE active) AS active FROM ${sql.identifier(table)} WHERE supplier_id = ${supplier.id}`,
        )
      ).rows;
      counts[table] = [Number(row!.total), Number(row!.active)];
    }
    return counts;
  }

  /** Every catalog row of the supplier with its transaction stamp: a rewritten row changes it. */
  async function versions(): Promise<string[]> {
    const all: string[] = [];
    for (const table of CATALOG_TABLES) {
      const result = await db.execute<{ id: string; xmin: string }>(
        sql`SELECT id, xmin::text AS xmin FROM ${sql.identifier(table)} WHERE supplier_id = ${supplier.id} ORDER BY id`,
      );
      all.push(...result.rows.map((row) => `${table} ${row.id} ${row.xmin}`));
    }
    return all;
  }

  /** Active routes of the supplier whose country is not active: there must never be one. */
  async function routesToInactiveCountries(): Promise<number> {
    const [row] = (
      await db.execute<{ count: string }>(
        sql`SELECT count(*) AS count FROM supplier_routes r JOIN supplier_countries c ON c.supplier_id = r.supplier_id AND c.external_id = r.country_external_id WHERE r.supplier_id = ${supplier.id} AND r.active AND NOT c.active`,
      )
    ).rows;
    return Number(row!.count);
  }

  const supplierRow = async () =>
    (await db.select().from(suppliers).where(eq(suppliers.id, supplier.id)))[0]!;

  /** What a call threw (the test fails if it did not throw). */
  async function rejection(call: Promise<unknown>): Promise<unknown> {
    const reason: unknown = await call.then(
      () => {
        throw new Error('the sync succeeded');
      },
      (error: unknown) => error,
    );
    return reason;
  }

  it('reads the whole catalog and writes each entity once, however many routes list it', async () => {
    const result = await sync.sync(supplier, adapter);

    const counts = { departures: 2, countries: 3, routes: 6, resorts: 12, meals: 3, hotels: 60 };
    expect(result).toEqual({
      counts,
      written: counts,
      deactivated: { departures: 0, countries: 0, routes: 0, resorts: 0, meals: 0, hotels: 0 },
      skipped: NOTHING_SKIPPED,
      held: NOTHING_HELD,
    });
    expect(await rowCounts()).toEqual({
      supplier_departures: [2, 2],
      supplier_countries: [3, 3],
      supplier_routes: [6, 6],
      supplier_resorts: [12, 12],
      supplier_meals: [3, 3],
      supplier_hotels: [60, 60],
    });
    // One departure list, the countries of each city, then three directories per route.
    const actions = fake.requests.map((request) => request.action);
    expect(actions.filter((action) => action === 'SearchTour_TOWNFROMS')).toHaveLength(1);
    expect(actions.filter((action) => action === 'SearchTour_STATES')).toHaveLength(2);
    for (const action of ['SearchTour_TOWNS', 'SearchTour_MEALS', 'SearchTour_HOTELS']) {
      expect(actions.filter((name) => name === action)).toHaveLength(6);
    }
    // Hotels: one INSERT per country, each with the country's 20 hotels, not 40.
    const hotelInserts = log.statements.filter((statement) =>
      statement.startsWith('insert into "supplier_hotels"'),
    );
    expect(hotelInserts).toHaveLength(3);
    expect(await supplierRow()).toMatchObject({
      lastSyncOutcome: 'ok',
      lastSyncError: null,
      lastSyncCounts: { ...counts, skipped: NOTHING_SKIPPED, held: NOTHING_HELD },
    });
  });

  it('keeps the hotel as the supplier described it, under its country and resort', async () => {
    await sync.sync(supplier, adapter);

    const [row] = await db
      .select()
      .from(supplierHotels)
      .where(
        and(
          eq(supplierHotels.supplierId, supplier.id),
          eq(supplierHotels.externalId, hotelIdOf(countryIdOf(1), 5)),
        ),
      );
    expect(row).toMatchObject({
      countryExternalId: '101',
      resortExternalId: '10101',
      name: 'Hotel 101-5',
      stars: '****',
      starKey: '4',
      starGroupKeys: ['4'],
      latitude: 36.005,
      longitude: 30.005,
      active: true,
    });
  });

  it('keeps the region of each resort, and changes it when the supplier does (stage 10, part 3)', async () => {
    const replies = serveSyntheticCatalog(fake, SHAPE);
    /** The first town of each country in the region (SAMO: `region`, `regionAlt`, `regionKey`). */
    const inRegion =
      (region: string, regionAlt: string, regionKey: string): FakeSamoResponder =>
      (params) => {
        const reply = replies['SearchTour_TOWNS']!(params);
        const towns = (reply.json as { SearchTour_TOWNS: Record<string, unknown>[] })
          .SearchTour_TOWNS;
        return {
          json: {
            SearchTour_TOWNS: towns.map((town, index) =>
              index === 0 ? { ...town, region, regionAlt, regionKey } : town,
            ),
          },
        };
      };
    const regions = () =>
      db
        .select({
          externalId: supplierResorts.externalId,
          regionExternalId: supplierResorts.regionExternalId,
          regionName: supplierResorts.regionName,
          regionLatinName: supplierResorts.regionLatinName,
        })
        .from(supplierResorts)
        .where(
          and(
            eq(supplierResorts.supplierId, supplier.id),
            inArray(supplierResorts.externalId, [
              resortIdOf(countryIdOf(0), 0),
              resortIdOf(countryIdOf(0), 1),
            ]),
          ),
        )
        .orderBy(supplierResorts.externalId);
    fake.reply('SearchTour_TOWNS', inRegion('Алания', 'Alanya', '46'));

    await sync.sync(supplier, adapter);

    expect(await regions()).toEqual([
      {
        externalId: '10000',
        regionExternalId: '46',
        regionName: 'Алания',
        regionLatinName: 'Alanya',
      },
      // The synthetic towns have an empty region: none.
      { externalId: '10001', regionExternalId: null, regionName: null, regionLatinName: null },
    ]);

    fake.reply('SearchTour_TOWNS', inRegion('Istanbul', 'Стамбул', '104'));
    const changed = await sync.sync(supplier, adapter);

    // The first town of each of the three countries, and nothing else.
    expect(changed.written.resorts).toBe(3);
    expect((await regions())[0]).toEqual({
      externalId: '10000',
      regionExternalId: '104',
      regionName: 'Стамбул',
      regionLatinName: 'Istanbul',
    });
  });

  it('logs one line per country at debug and the outcome at info', async () => {
    await sync.sync(supplier, adapter);

    const countries = lines.filter((line) => line.message === 'catalog country synced');
    expect(countries.map((line) => line.fields)).toEqual([
      { supplier: 'test-sync', country: '100', departures: 2, resorts: 4, hotels: 20 },
      { supplier: 'test-sync', country: '101', departures: 2, resorts: 4, hotels: 20 },
      { supplier: 'test-sync', country: '102', departures: 2, resorts: 4, hotels: 20 },
    ]);
    const done = lines.filter((line) => line.message === 'catalog synced');
    expect(done).toHaveLength(1);
    expect(done[0]).toMatchObject({ level: 'info', fields: { supplier: 'test-sync' } });
  });

  it('writes nothing when the same catalog comes again, and still records the success', async () => {
    await sync.sync(supplier, adapter);
    const before = await versions();
    const firstSuccess = (await supplierRow()).lastSyncAt!;

    const result = await sync.sync(supplier, adapter);

    expect(result.written).toEqual({
      departures: 0,
      countries: 0,
      routes: 0,
      resorts: 0,
      meals: 0,
      hotels: 0,
    });
    expect(await versions()).toEqual(before);
    expect((await supplierRow()).lastSyncAt!.getTime()).toBeGreaterThan(firstSuccess.getTime());
  });

  it('switches off what the supplier no longer lists, and changes what it renamed', async () => {
    await sync.sync(supplier, adapter);
    serveSyntheticCatalog(fake, {
      ...SHAPE,
      countries: 2,
      hotelsPerCountry: 15,
      hotelName: (countryId, index) =>
        index === 0 ? `Renamed ${countryId}` : `Hotel ${countryId}-${index}`,
    });

    const result = await sync.sync(supplier, adapter);

    expect(result.deactivated).toEqual({
      departures: 0,
      countries: 1,
      routes: 2,
      resorts: 4,
      meals: 0,
      hotels: 30,
    });
    expect(result.written.hotels).toBe(2);
    expect(await rowCounts()).toMatchObject({
      supplier_countries: [3, 2],
      supplier_routes: [6, 4],
      supplier_resorts: [12, 8],
      supplier_hotels: [60, 30],
    });
  });

  it('holds back one sync the loss of a country that is still sold, then takes it', async () => {
    const shape = { ...SHAPE, hotelsPerCountry: 30 };
    serveSyntheticCatalog(fake, shape);
    await sync.sync(supplier, adapter);
    // Country 101 is still sold (STATES lists it), but its hotel directory comes back empty.
    const replies = serveSyntheticCatalog(fake, shape);
    fake.reply('SearchTour_HOTELS', (params) =>
      params['STATEINC'] === '101'
        ? { json: { SearchTour_HOTELS: [] } }
        : replies['SearchTour_HOTELS']!(params),
    );

    const held = await sync.sync(supplier, adapter);

    expect(held.held).toEqual({ ...NOTHING_HELD, countries: ['101'], hotels: 30 });
    expect(held.deactivated.hotels).toBe(0);
    expect(await rowCounts()).toMatchObject({ supplier_hotels: [90, 90] });
    expect(await supplierRow()).toMatchObject({
      lastSyncOutcome: 'ok',
      lastSyncError:
        'kept 30 hotels and 0 resorts of countries 101 active: the supplier listed far fewer than before; the next sync takes it as real if it repeats',
    });
    expect(lines.find((line) => line.message === 'catalog shrink held')).toMatchObject({
      level: 'warn',
      fields: { supplier: 'test-sync', held: held.held },
    });

    const taken = await sync.sync(supplier, adapter);

    expect(taken.held).toEqual(NOTHING_HELD);
    expect(taken.deactivated.hotels).toBe(30);
    expect(await rowCounts()).toMatchObject({ supplier_hotels: [90, 60] });
    expect((await supplierRow()).lastSyncError).toBeNull();
  });

  it('holds back one sync the routes of a departure city that suddenly sells nothing', async () => {
    await sync.sync(supplier, adapter);
    // City 2 is still listed, but its countries answer "nothing found"; city 1 still sells all
    // three countries, so the country count does not fall.
    const replies = serveSyntheticCatalog(fake, SHAPE);
    fake.reply('SearchTour_STATES', (params) =>
      params['TOWNFROMINC'] === '2'
        ? { samoError: 2, message: 'no data' }
        : replies['SearchTour_STATES']!(params),
    );

    const held = await sync.sync(supplier, adapter);

    expect(held.held).toEqual({ ...NOTHING_HELD, departures: ['2'], routes: 3 });
    expect(held.deactivated.routes).toBe(0);
    expect(await rowCounts()).toMatchObject({ supplier_routes: [6, 6] });
    expect((await supplierRow()).lastSyncError).toBe(
      'kept 3 routes of departure cities 2 active: the supplier listed far fewer than before; the next sync takes it as real if it repeats',
    );

    const taken = await sync.sync(supplier, adapter);

    expect(taken.held).toEqual(NOTHING_HELD);
    expect(await rowCounts()).toMatchObject({ supplier_routes: [6, 3] });
  });

  it('keeps the countries only a held departure city sells, with their resorts and hotels', async () => {
    const shape = { ...SHAPE, countries: 4, hotelsPerCountry: 30 };
    const replies = serveSyntheticCatalog(fake, shape);
    // City 1 sells countries 100..102, city 2 sells 100..103: country 103 only from city 2.
    const states = (cityTwo: FakeSamoResponder) =>
      fake.reply('SearchTour_STATES', (params) => {
        const all = replies['SearchTour_STATES']!(params) as {
          json: { SearchTour_STATES: unknown[] };
        };
        return params['TOWNFROMINC'] === '1'
          ? { json: { SearchTour_STATES: all.json.SearchTour_STATES.slice(0, 3) } }
          : cityTwo(params);
      });
    states((params) => replies['SearchTour_STATES']!(params));
    await sync.sync(supplier, adapter);
    expect(await rowCounts()).toMatchObject({
      supplier_countries: [4, 4],
      supplier_routes: [7, 7],
      supplier_resorts: [16, 16],
      supplier_hotels: [120, 120],
    });
    // City 2 is still listed, but its countries answer "nothing found".
    states(() => ({ samoError: 2, message: 'no data' }));

    const held = await sync.sync(supplier, adapter);

    expect(held.held).toEqual({ ...NOTHING_HELD, departures: ['2'], routes: 4 });
    expect(held.deactivated).toMatchObject({ countries: 0, routes: 0, resorts: 0, hotels: 0 });
    expect(await rowCounts()).toMatchObject({
      supplier_countries: [4, 4],
      supplier_routes: [7, 7],
      supplier_resorts: [16, 16],
      supplier_hotels: [120, 120],
    });
    expect(await routesToInactiveCountries()).toBe(0);

    const taken = await sync.sync(supplier, adapter);

    expect(taken.held).toEqual(NOTHING_HELD);
    expect(await rowCounts()).toMatchObject({
      supplier_countries: [4, 3],
      supplier_routes: [7, 3],
      supplier_resorts: [16, 12],
      supplier_hotels: [120, 90],
    });
    expect(await routesToInactiveCountries()).toBe(0);
  });

  it('holds back the whole catalog once when the countries fall by more than half', async () => {
    await sync.sync(supplier, adapter);
    serveSyntheticCatalog(fake, { ...SHAPE, countries: 1 });

    const held = await sync.sync(supplier, adapter);

    expect(held.held.all).toBe(true);
    expect(held.deactivated).toEqual({
      departures: 0,
      countries: 0,
      routes: 0,
      resorts: 0,
      meals: 0,
      hotels: 0,
    });
    expect(await rowCounts()).toMatchObject({
      supplier_countries: [3, 3],
      supplier_hotels: [60, 60],
    });
    expect((await supplierRow()).lastSyncError).toBe(
      'kept the whole catalog active: the supplier listed 2 departure cities and 1 countries, last time 2 and 3; the next sync takes it as real if it repeats',
    );

    const taken = await sync.sync(supplier, adapter);

    // Taken whole, at once: no departure city or country is held a second time.
    expect(taken.held).toEqual(NOTHING_HELD);
    expect(await rowCounts()).toMatchObject({
      supplier_countries: [3, 1],
      supplier_routes: [6, 2],
      supplier_hotels: [60, 20],
    });
    expect((await supplierRow()).lastSyncError).toBeNull();
  });

  it('holds back the whole catalog once when the departure cities fall by more than half', async () => {
    serveSyntheticCatalog(fake, { ...SHAPE, departures: 3 });
    await sync.sync(supplier, adapter);
    serveSyntheticCatalog(fake, { ...SHAPE, departures: 1 });

    const held = await sync.sync(supplier, adapter);

    expect(held.held.all).toBe(true);
    expect(await rowCounts()).toMatchObject({
      supplier_departures: [3, 3],
      supplier_routes: [9, 9],
    });
    expect((await supplierRow()).lastSyncError).toBe(
      'kept the whole catalog active: the supplier listed 1 departure cities and 3 countries, last time 3 and 3; the next sync takes it as real if it repeats',
    );

    const taken = await sync.sync(supplier, adapter);

    expect(taken.held).toEqual(NOTHING_HELD);
    expect(await rowCounts()).toMatchObject({
      supplier_departures: [3, 1],
      supplier_routes: [9, 3],
      supplier_hotels: [60, 60],
    });
  });

  it('holds back again a further collapse right after a held sync', async () => {
    const shape = { ...SHAPE, countries: 8, hotelsPerCountry: 5 };
    serveSyntheticCatalog(fake, shape);
    await sync.sync(supplier, adapter);
    serveSyntheticCatalog(fake, { ...shape, countries: 3 });
    expect((await sync.sync(supplier, adapter)).held.all).toBe(true);
    serveSyntheticCatalog(fake, { ...shape, countries: 1 });

    const again = await sync.sync(supplier, adapter);

    expect(again.held.all).toBe(true);
    expect(await rowCounts()).toMatchObject({ supplier_countries: [8, 8] });

    const taken = await sync.sync(supplier, adapter);

    expect(taken.held).toEqual(NOTHING_HELD);
    expect(await rowCounts()).toMatchObject({
      supplier_countries: [8, 1],
      supplier_hotels: [40, 5],
    });
  });

  it('holds back the whole catalog once when the meal groups vanish', async () => {
    await sync.sync(supplier, adapter);
    serveSyntheticCatalog(fake, SHAPE);
    fake.reply('SearchTour_MEALS', { json: { SearchTour_MEALS: [] } });

    const held = await sync.sync(supplier, adapter);

    expect(held.held.all).toBe(true);
    expect(await rowCounts()).toMatchObject({ supplier_meals: [3, 3] });
    expect((await supplierRow()).lastSyncError).toBe(
      'kept the whole catalog active: the supplier listed no meal groups, last time 3; the next sync takes it as real if it repeats',
    );

    const taken = await sync.sync(supplier, adapter);

    expect(taken.held).toEqual(NOTHING_HELD);
    expect(await rowCounts()).toMatchObject({ supplier_meals: [3, 0], supplier_hotels: [60, 60] });
  });

  it('holds back once a country losing its hotels the sync after a whole-catalog hold', async () => {
    const shape = { ...SHAPE, hotelsPerCountry: 30 };
    serveSyntheticCatalog(fake, shape);
    await sync.sync(supplier, adapter);
    serveSyntheticCatalog(fake, shape);
    fake.reply('SearchTour_MEALS', () => ({ samoError: 2, message: 'no data' }));
    // Nothing but the meals changed: no departure city or country lost anything of its own.
    expect((await sync.sync(supplier, adapter)).held).toEqual({ ...NOTHING_HELD, all: true });
    // The next night country 100's hotel directory comes back "nothing found".
    const replies = serveSyntheticCatalog(fake, shape);
    fake.reply('SearchTour_HOTELS', (params) =>
      params['STATEINC'] === '100'
        ? { samoError: 2, message: 'no data' }
        : replies['SearchTour_HOTELS']!(params),
    );

    const held = await sync.sync(supplier, adapter);

    expect(held.held).toEqual({ ...NOTHING_HELD, countries: ['100'], hotels: 30 });
    expect(await rowCounts()).toMatchObject({ supplier_hotels: [90, 90] });

    const taken = await sync.sync(supplier, adapter);

    expect(taken.held).toEqual(NOTHING_HELD);
    expect(await rowCounts()).toMatchObject({ supplier_hotels: [90, 60] });
  });

  it('records the groups a whole-catalog hold held for their own loss, and takes them next', async () => {
    await sync.sync(supplier, adapter);
    serveSyntheticCatalog(fake, { ...SHAPE, countries: 1 });

    const held = await sync.sync(supplier, adapter);

    // Each city lost two of its three routes: held with the whole catalog, recorded per city.
    expect(held.held).toEqual({ ...NOTHING_HELD, all: true, departures: ['1', '2'], routes: 4 });
    expect(await rowCounts()).toMatchObject({ supplier_routes: [6, 6] });

    const taken = await sync.sync(supplier, adapter);

    expect(taken.held).toEqual(NOTHING_HELD);
    expect(await rowCounts()).toMatchObject({ supplier_routes: [6, 2] });
  });

  it('leaves out an unreadable hotel, counts it and logs where, not what', async () => {
    const replies = serveSyntheticCatalog(fake, SHAPE);
    fake.reply('SearchTour_HOTELS', (params) => {
      const reply = replies['SearchTour_HOTELS']!(params);
      const hotels = (reply.json as { SearchTour_HOTELS: Record<string, unknown>[] })
        .SearchTour_HOTELS;
      if (params['STATEINC'] === '100' && params['TOWNFROMINC'] === '1') {
        hotels[0] = { id: hotels[0]!['id'], name: 'PERSONAL-NAME' };
      }
      return reply;
    });

    const result = await sync.sync(supplier, adapter);

    // The second departure city lists the same hotel whole: it is still written.
    expect(result.skipped).toEqual({ resorts: 0, meals: 0, hotels: 1 });
    expect(result.counts.hotels).toBe(60);
    expect((await supplierRow()).lastSyncCounts?.skipped).toEqual(result.skipped);
    const skippedLines = lines.filter((line) => line.message === 'catalog rows skipped');
    expect(skippedLines).toEqual([
      {
        level: 'warn',
        fields: {
          supplier: 'test-sync',
          kind: 'hotels',
          departure: '1',
          country: '100',
          skipped: 1,
          fields: ['[0].townKey'],
        },
        message: 'catalog rows skipped',
      },
    ]);
    expect(JSON.stringify(lines)).not.toContain('PERSONAL');
  });

  it('writes a hotel listed under two countries once per sync, under the first', async () => {
    const replies = serveSyntheticCatalog(fake, SHAPE);
    // Country 102 also lists the first hotel of country 100.
    fake.reply('SearchTour_HOTELS', (params) => {
      const reply = replies['SearchTour_HOTELS']!(params);
      if (params['STATEINC'] === '102') {
        const first = replies['SearchTour_HOTELS']!({ ...params, STATEINC: '100' });
        (reply.json as { SearchTour_HOTELS: unknown[] }).SearchTour_HOTELS.push(
          (first.json as { SearchTour_HOTELS: unknown[] }).SearchTour_HOTELS[0],
        );
      }
      return reply;
    });
    await sync.sync(supplier, adapter);

    const again = await sync.sync(supplier, adapter);

    expect(again.written.hotels).toBe(0);
    const [row] = await db
      .select()
      .from(supplierHotels)
      .where(
        and(
          eq(supplierHotels.supplierId, supplier.id),
          eq(supplierHotels.externalId, hotelIdOf('100', 0)),
        ),
      );
    expect(row?.countryExternalId).toBe('100');
  });

  it('keeps the previous catalog active when a request fails mid-way, and records why', async () => {
    await sync.sync(supplier, adapter);
    const succeeded = await supplierRow();
    // The next sync would drop a country, but the hotels of the second country cannot be read.
    const replies = serveSyntheticCatalog(fake, { ...SHAPE, countries: 2 });
    fake.reply('SearchTour_HOTELS', (params) =>
      params['STATEINC'] === '101'
        ? { status: 503, raw: 'Service Unavailable' }
        : replies['SearchTour_HOTELS']!(params),
    );

    const error = await rejection(sync.sync(supplier, adapter));

    expect(error).toBeInstanceOf(SupplierError);
    expect(error).toMatchObject({ code: 'unavailable', action: 'SearchTour_HOTELS' });
    expect(await rowCounts()).toMatchObject({
      supplier_countries: [3, 3],
      supplier_routes: [6, 6],
      supplier_hotels: [60, 60],
    });
    const row = await supplierRow();
    expect(row).toMatchObject({
      lastSyncAt: succeeded.lastSyncAt,
      lastSyncCounts: succeeded.lastSyncCounts,
      lastSyncOutcome: 'unavailable',
      lastSyncError:
        'supplier request SearchTour_HOTELS failed: unavailable (HTTP 503; the answer is not JSON)',
    });
    expect(row.lastSyncAttemptAt!.getTime()).toBeGreaterThan(succeeded.lastSyncAt!.getTime());
    const failed = lines.filter((line) => line.message === 'catalog sync failed');
    expect(failed).toHaveLength(1);
    expect(failed[0]).toMatchObject({
      level: 'warn',
      fields: { supplier: 'test-sync', outcome: 'unavailable', retry: true },
    });
  });

  it('records a lasting failure as not worth a retry', async () => {
    fake.reply('SearchTour_STATES', {
      status: 403,
      json: { error: 'apiKey provided, but invalid' },
    });

    const error = await rejection(sync.sync(supplier, adapter));

    expect(error).toMatchObject({ code: 'auth' });
    expect(await supplierRow()).toMatchObject({ lastSyncOutcome: 'auth', lastSyncAt: null });
    expect(lines.find((line) => line.message === 'catalog sync failed')?.fields).toMatchObject({
      outcome: 'auth',
      retry: false,
    });
  });

  it('refuses a catalog without departure cities and keeps the old one', async () => {
    await sync.sync(supplier, adapter);
    fake.reply('SearchTour_TOWNFROMS', { json: { SearchTour_TOWNFROMS: [] } });

    const error = await rejection(sync.sync(supplier, adapter));

    expect(error).toBeInstanceOf(CatalogSyncError);
    // Most likely the operator's maintenance: the queue tries again.
    expect(error).toMatchObject({ retryable: true });
    expect(await rowCounts()).toMatchObject({
      supplier_departures: [2, 2],
      supplier_hotels: [60, 60],
    });
    expect(await supplierRow()).toMatchObject({
      lastSyncOutcome: 'unknown',
      lastSyncError: 'the supplier lists no departure cities; the catalog is kept as it was',
    });
  });

  it('never has more requests under way than the supplier allows', async () => {
    fake.reply('SearchTour_HOTELS', { delayMs: 30, json: { SearchTour_HOTELS: [] } });

    await sync.sync(supplier, adapter);

    expect(fake.maxInFlight).toBeLessThanOrEqual(CATALOG_SYNC_REQUESTS_AT_A_TIME);
    expect(fake.maxInFlight).toBe(CATALOG_SYNC_REQUESTS_AT_A_TIME);
  });

  it('stops when its signal aborts, records the interruption and switches nothing off', async () => {
    await sync.sync(supplier, adapter);
    serveSyntheticCatalog(fake, { ...SHAPE, countries: 1 });
    fake.reply('SearchTour_HOTELS', { delayMs: 2_000 });
    const controller = new AbortController();
    const reason = new Error('job expired');
    setTimeout(() => controller.abort(reason), 100);
    const started = performance.now();

    const error = await rejection(sync.sync(supplier, adapter, controller.signal));

    expect(error).toBe(reason);
    expect(performance.now() - started).toBeLessThan(1_500);
    expect(await rowCounts()).toMatchObject({
      supplier_countries: [3, 3],
      supplier_hotels: [60, 60],
    });
    expect(await supplierRow()).toMatchObject({
      lastSyncOutcome: 'interrupted',
      lastSyncError: 'the sync was stopped before it finished',
    });
  });

  it('records our own failure without its text, and logs it whole', async () => {
    const bug = new TypeError('a bug with PRIVATE details');
    const failing: TravelSupplier = {
      capabilities: adapter.capabilities,
      listDepartures: (options) => adapter.listDepartures(options),
      listCountries: (departure, options) => adapter.listCountries(departure, options),
      listResorts: (departure, country, options) =>
        adapter.listResorts(departure, country, options),
      listMeals: (departure, country, options) => adapter.listMeals(departure, country, options),
      listHotels: () => Promise.reject(bug),
      searchOffers: (query, page, options) => adapter.searchOffers(query, page, options),
      recheckOffer: (snapshot, options) => adapter.recheckOffer(snapshot, options),
    };

    const error = await rejection(sync.sync(supplier, failing));

    expect(error).toBe(bug);
    expect(await supplierRow()).toMatchObject({
      lastSyncOutcome: 'internal',
      lastSyncError: 'internal error; the worker log has the details',
    });
    const failed = lines.find((line) => line.message === 'catalog sync failed');
    // A TypeError is our bug: it fails the same way on every attempt, so it is not retried.
    expect(failed?.fields).toMatchObject({ outcome: 'internal', retry: false, err: error });
  });

  it('rejects with the sync failure when recording it fails too, and logs both', async () => {
    const store = new CatalogStore(db, pool);
    const recordError = new Error('database gone');
    store.recordFailure = () => Promise.reject(recordError);
    fake.reply('SearchTour_STATES', { status: 503, raw: 'Service Unavailable' });

    const error = await rejection(new CatalogSync(store, logger).sync(supplier, adapter));

    expect(error).toMatchObject({ code: 'unavailable' });
    expect(
      lines.find((line) => line.message === 'catalog sync failure not recorded'),
    ).toMatchObject({ level: 'warn', fields: { supplier: 'test-sync', err: recordError } });
  });

  it('leaves the other suppliers alone', async () => {
    const kompas = (
      await db
        .select()
        .from(suppliers)
        .where(inArray(suppliers.code, ['kompas']))
    )[0]!;

    await sync.sync(supplier, adapter);

    expect((await db.select().from(suppliers).where(eq(suppliers.id, kompas.id)))[0]).toEqual(
      kompas,
    );
  });
});
