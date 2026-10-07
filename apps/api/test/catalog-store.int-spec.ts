import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, inject, it } from 'vitest';
import {
  CATALOG_SHRINK_MIN_ROWS,
  CATALOG_WRITE_BATCH,
  type CatalogSeen,
  CatalogStore,
} from '../src/catalog/catalog-store.js';
import { loadConfig } from '../src/config/config.js';
import { createDb, createPool, type Db } from '../src/db/client.js';
import {
  supplierCountries,
  supplierDepartures,
  supplierHotels,
  supplierMeals,
  supplierResorts,
  supplierRoutes,
  suppliers,
} from '../src/db/schema.js';
import type { SupplierHotel } from '../src/suppliers/travel-supplier.js';
import { recordStatements, type StatementLog } from './support/statement-counter.js';

const TEST_CODES = ['test-store'];

const hotel = (id: string, overrides: Partial<SupplierHotel> = {}): SupplierHotel => ({
  externalId: id,
  countryExternalId: '6',
  resortExternalId: '5',
  name: `Отель ${id}`,
  latinName: `Hotel ${id}`,
  stars: '****',
  starKey: '4',
  starGroupKeys: ['4'],
  latitude: 36.5,
  longitude: 30.5,
  ...overrides,
});

const NOTHING_SKIPPED = { resorts: 0, meals: 0, hotels: 0 };
const NOTHING_HELD_BEFORE = { countries: [], departures: [] };

/** Inserts are what the batching is about; everything else (BEGIN, the sync state) is not. */
const inserts = (log: StatementLog) =>
  log.statements.filter((statement) => statement.startsWith('insert into'));

describe('CatalogStore', () => {
  let pool: pg.Pool;
  let db: Db;
  let log: StatementLog;
  let store: CatalogStore;
  let supplierId: string;

  beforeAll(() => {
    const config = loadConfig({ DATABASE_URL: inject('databaseUrl') });
    pool = createPool(config, 'amin-test', () => undefined);
    log = recordStatements(pool);
    db = createDb(pool);
    store = new CatalogStore(db, pool);
  });

  beforeEach(async () => {
    const [row] = await db
      .insert(suppliers)
      .values({ code: 'test-store', name: 'Test Store', adapter: 'samo', envIndex: 9 })
      .returning();
    supplierId = row!.id;
    log.reset();
  });

  afterEach(async () => {
    await db.delete(suppliers).where(inArray(suppliers.code, TEST_CODES));
  });

  afterAll(async () => {
    await pool.end();
  });

  /** Each hotel row's id and transaction stamp: a rewritten row gets a new `xmin`. */
  const hotelVersions = async () =>
    (
      await db.execute<{ external_id: string; xmin: string }>(
        sql`SELECT external_id, xmin::text AS xmin FROM supplier_hotels WHERE supplier_id = ${supplierId} ORDER BY external_id`,
      )
    ).rows;

  it('writes the hotels of a large country in batches, never a statement per row', async () => {
    const rows = Array.from({ length: 2_500 }, (_, index) => hotel(String(index + 1)));

    const written = await store.writeHotels(supplierId, rows);

    expect(written).toBe(2_500);
    expect(inserts(log)).toHaveLength(Math.ceil(2_500 / CATALOG_WRITE_BATCH));
    const [count] = (
      await db.execute<{ count: string }>(
        sql`SELECT count(*) FROM supplier_hotels WHERE supplier_id = ${supplierId}`,
      )
    ).rows;
    expect(count?.count).toBe('2500');
  });

  it('keeps every field of a hotel, absent ones as null', async () => {
    await store.writeHotels(supplierId, [
      hotel('1'),
      {
        externalId: '2',
        countryExternalId: '6',
        resortExternalId: '7',
        name: 'Вилла',
        starGroupKeys: [],
      },
    ]);

    const rows = await db
      .select()
      .from(supplierHotels)
      .where(eq(supplierHotels.supplierId, supplierId))
      .orderBy(asc(supplierHotels.externalId));
    expect(rows).toMatchObject([
      {
        externalId: '1',
        countryExternalId: '6',
        resortExternalId: '5',
        name: 'Отель 1',
        latinName: 'Hotel 1',
        stars: '****',
        starKey: '4',
        starGroupKeys: ['4'],
        latitude: 36.5,
        longitude: 30.5,
        active: true,
      },
      {
        externalId: '2',
        resortExternalId: '7',
        name: 'Вилла',
        latinName: null,
        stars: null,
        starKey: null,
        starGroupKeys: [],
        latitude: null,
        longitude: null,
        active: true,
      },
    ]);
  });

  it('rewrites nothing when the same catalog comes again', async () => {
    const rows = Array.from({ length: 1_200 }, (_, index) => hotel(String(index + 1)));
    await store.writeHotels(supplierId, rows);
    const before = await hotelVersions();

    const written = await store.writeHotels(supplierId, rows);

    expect(written).toBe(0);
    expect(await hotelVersions()).toEqual(before);
  });

  it('rewrites only the rows that changed, and moves their updated_at', async () => {
    // Written a minute ago (the trigger would set any later update of updated_at to now()).
    const earlier = new Date(Date.now() - 60_000);
    await db.insert(supplierHotels).values(
      ['1', '2', '3'].map((id) => ({
        ...hotel(id),
        supplierId,
        createdAt: earlier,
        updatedAt: earlier,
      })),
    );

    const written = await store.writeHotels(supplierId, [
      hotel('1'),
      hotel('2', { stars: '*****', starGroupKeys: ['5', '484'] }),
      hotel('3', { latitude: undefined, longitude: undefined }),
    ]);

    expect(written).toBe(2);
    const rows = await db
      .select()
      .from(supplierHotels)
      .where(eq(supplierHotels.supplierId, supplierId))
      .orderBy(asc(supplierHotels.externalId));
    expect(rows.map((row) => row.updatedAt.getTime() > earlier.getTime() + 30_000)).toEqual([
      false,
      true,
      true,
    ]);
    expect(rows[1]).toMatchObject({ stars: '*****', starGroupKeys: ['5', '484'] });
    expect(rows[2]).toMatchObject({ latitude: null, longitude: null });
  });

  it('writes departures, countries, routes, resorts and meals with the same rule', async () => {
    expect(
      await store.writeDepartures(supplierId, [
        { externalId: '2', name: 'Москва', latinName: 'Moscow' },
      ]),
    ).toBe(1);
    expect(await store.writeCountries(supplierId, [{ externalId: '6', name: 'Турция' }])).toBe(1);
    expect(
      await store.writeRoutes(supplierId, [{ departureExternalId: '2', countryExternalId: '6' }]),
    ).toBe(1);
    expect(
      await store.writeResorts(supplierId, [
        { externalId: '5', countryExternalId: '6', name: 'Анталия', latinName: 'Antalya' },
      ]),
    ).toBe(1);
    expect(
      await store.writeMeals(supplierId, [{ externalId: '2', name: 'BB', latinName: 'BB' }]),
    ).toBe(1);

    // The same again: nothing to write.
    expect(
      await store.writeDepartures(supplierId, [
        { externalId: '2', name: 'Москва', latinName: 'Moscow' },
      ]),
    ).toBe(0);
    expect(
      await store.writeRoutes(supplierId, [{ departureExternalId: '2', countryExternalId: '6' }]),
    ).toBe(0);
    // A changed name: written.
    expect(
      await store.writeCountries(supplierId, [{ externalId: '6', name: 'Турция (Анталья)' }]),
    ).toBe(1);

    const [departure] = await db
      .select()
      .from(supplierDepartures)
      .where(eq(supplierDepartures.supplierId, supplierId));
    expect(departure).toMatchObject({
      externalId: '2',
      name: 'Москва',
      latinName: 'Moscow',
      active: true,
    });
    const [resort] = await db
      .select()
      .from(supplierResorts)
      .where(eq(supplierResorts.supplierId, supplierId));
    expect(resort).toMatchObject({ externalId: '5', countryExternalId: '6', name: 'Анталия' });
  });

  it('writes nothing for an empty list', async () => {
    expect(await store.writeHotels(supplierId, [])).toBe(0);
    expect(inserts(log)).toEqual([]);
  });

  describe('the end of a complete sync', () => {
    const seen: CatalogSeen = {
      departures: ['2'],
      countries: ['6'],
      routes: [{ departureExternalId: '2', countryExternalId: '6' }],
      resorts: ['5'],
      meals: ['2'],
      hotels: ['1'],
    };
    const counts = { departures: 1, countries: 1, routes: 1, resorts: 1, meals: 1, hotels: 1 };
    const input = { counts, skipped: NOTHING_SKIPPED, heldBefore: NOTHING_HELD_BEFORE };

    beforeEach(async () => {
      await store.writeDepartures(supplierId, [
        { externalId: '2', name: 'Москва' },
        { externalId: '16', name: 'Санкт-Петербург' },
      ]);
      await store.writeCountries(supplierId, [
        { externalId: '6', name: 'Турция' },
        { externalId: '1867', name: 'Таиланд' },
      ]);
      await store.writeRoutes(supplierId, [
        { departureExternalId: '2', countryExternalId: '6' },
        { departureExternalId: '2', countryExternalId: '1867' },
        { departureExternalId: '16', countryExternalId: '6' },
      ]);
      await store.writeResorts(supplierId, [
        { externalId: '5', countryExternalId: '6', name: 'Анталия' },
        { externalId: '6', countryExternalId: '6', name: 'Кемер' },
      ]);
      await store.writeMeals(supplierId, [
        { externalId: '2', name: 'BB' },
        { externalId: '126', name: 'AI' },
      ]);
      await store.writeHotels(supplierId, [hotel('1'), hotel('2')]);
    });

    const activeIds = async (table: typeof supplierHotels | typeof supplierMeals) =>
      (
        await db
          .select({ externalId: table.externalId })
          .from(table)
          .where(and(eq(table.supplierId, supplierId), eq(table.active, true)))
          .orderBy(asc(table.externalId))
      ).map((row) => row.externalId);

    it('switches off every row it did not see, in every table, and deletes none', async () => {
      const { deactivated } = await store.finish(supplierId, seen, input);

      expect(deactivated).toEqual({
        departures: 1,
        countries: 1,
        routes: 2,
        resorts: 1,
        meals: 1,
        hotels: 1,
      });
      expect(await activeIds(supplierHotels)).toEqual(['1']);
      expect(await activeIds(supplierMeals)).toEqual(['2']);
      const routes = await db
        .select()
        .from(supplierRoutes)
        .where(eq(supplierRoutes.supplierId, supplierId))
        .orderBy(asc(supplierRoutes.departureExternalId), asc(supplierRoutes.countryExternalId));
      expect(
        routes.map((route) => [route.departureExternalId, route.countryExternalId, route.active]),
      ).toEqual([
        ['16', '6', false],
        ['2', '1867', false],
        ['2', '6', true],
      ]);
      const [allHotels] = (
        await db.execute<{ count: string }>(
          sql`SELECT count(*) FROM supplier_hotels WHERE supplier_id = ${supplierId}`,
        )
      ).rows;
      expect(allHotels?.count).toBe('2');
      const [country] = await db
        .select()
        .from(supplierCountries)
        .where(
          and(
            eq(supplierCountries.supplierId, supplierId),
            eq(supplierCountries.externalId, '1867'),
          ),
        );
      expect(country?.active).toBe(false);
    });

    it('records the success with its counts on the supplier', async () => {
      const before = new Date(Date.now() - 1_000);

      await store.finish(supplierId, seen, input);

      const [row] = await db.select().from(suppliers).where(eq(suppliers.id, supplierId));
      expect(row).toMatchObject({
        lastSyncOutcome: 'ok',
        lastSyncError: null,
        lastSyncCounts: {
          ...counts,
          skipped: NOTHING_SKIPPED,
          held: {
            all: false,
            countries: [],
            departures: [],
            routes: 0,
            resorts: 0,
            hotels: 0,
          },
        },
      });
      expect(await store.previousSummary(supplierId)).toEqual(row!.lastSyncCounts);
      expect(row!.lastSyncAt!.getTime()).toBeGreaterThan(before.getTime());
    });

    it('switches a row back on when a later sync sees it again', async () => {
      await store.finish(supplierId, seen, input);

      const written = await store.writeHotels(supplierId, [hotel('2')]);

      expect(written).toBe(1);
      expect(await activeIds(supplierHotels)).toEqual(['1', '2']);
    });

    it('leaves the rows of other suppliers alone', async () => {
      const [other] = await db
        .insert(suppliers)
        .values({ code: 'test-store-other', name: 'Other', adapter: 'samo', envIndex: 8 })
        .returning();
      try {
        await store.writeHotels(other!.id, [hotel('2')]);

        await store.finish(supplierId, seen, input);

        const [row] = await db
          .select()
          .from(supplierHotels)
          .where(eq(supplierHotels.supplierId, other!.id));
        expect(row?.active).toBe(true);
      } finally {
        await db.delete(suppliers).where(eq(suppliers.id, other!.id));
      }
    });
  });

  describe('a shrink too sharp to trust', () => {
    /** Country 6 (still sold) and country 7 (no longer sold), 40 hotels each, in one resort. */
    const forty = (country: string) =>
      Array.from({ length: 40 }, (_, index) =>
        hotel(`${country}${index}`, {
          countryExternalId: country,
          resortExternalId: `${country}0`,
        }),
      );
    const counts = { departures: 1, countries: 1, routes: 1, resorts: 0, meals: 0, hotels: 0 };
    const seenWith = (hotels: string[]): CatalogSeen => ({
      departures: [],
      countries: ['6'],
      routes: [],
      resorts: [],
      meals: [],
      hotels,
    });

    beforeEach(async () => {
      await store.writeHotels(supplierId, [...forty('6'), ...forty('7')]);
    });

    const activeOf = async (country: string) =>
      (
        await db
          .select({ externalId: supplierHotels.externalId })
          .from(supplierHotels)
          .where(
            and(
              eq(supplierHotels.supplierId, supplierId),
              eq(supplierHotels.countryExternalId, country),
              eq(supplierHotels.active, true),
            ),
          )
      ).length;

    it('keeps a still-sold country whose hotels all vanished, and records it', async () => {
      const { deactivated, summary } = await store.finish(supplierId, seenWith([]), {
        counts,
        skipped: NOTHING_SKIPPED,
        heldBefore: NOTHING_HELD_BEFORE,
      });

      expect(await activeOf('6')).toBe(40);
      // Country 7 is no longer sold at all: a whole country going is believable.
      expect(await activeOf('7')).toBe(0);
      expect(deactivated.hotels).toBe(40);
      expect(summary.held).toEqual({
        all: false,
        countries: ['6'],
        departures: [],
        routes: 0,
        resorts: 0,
        hotels: 40,
      });
      const [row] = await db.select().from(suppliers).where(eq(suppliers.id, supplierId));
      expect(row).toMatchObject({
        lastSyncOutcome: 'ok',
        lastSyncError:
          'kept 40 hotels and 0 resorts of countries 6 active: the supplier listed far fewer than before; the next sync takes it as real if it repeats',
      });
    });

    it('records a country held before again when the whole catalog is held', async () => {
      const { summary } = await store.finish(supplierId, seenWith([]), {
        counts,
        skipped: NOTHING_SKIPPED,
        heldBefore: { countries: ['6'], departures: [] },
        holdAll: 'kept the whole catalog active: test',
      });

      expect(await activeOf('6')).toBe(40);
      expect(summary.held.countries).toEqual(['6']);
    });

    it('takes the shrink as real when the previous sync held the same country', async () => {
      await store.finish(supplierId, seenWith([]), {
        counts,
        skipped: NOTHING_SKIPPED,
        heldBefore: { countries: ['6'], departures: [] },
      });

      expect(await activeOf('6')).toBe(0);
    });

    it('switches off a loss below the threshold at once', async () => {
      const kept = forty('6')
        .slice(CATALOG_SHRINK_MIN_ROWS)
        .map((row) => row.externalId);

      const { summary } = await store.finish(supplierId, seenWith(kept), {
        counts,
        skipped: NOTHING_SKIPPED,
        heldBefore: NOTHING_HELD_BEFORE,
      });

      expect(await activeOf('6')).toBe(40 - CATALOG_SHRINK_MIN_ROWS);
      expect(summary.held.countries).toEqual([]);
    });

    it('keeps the whole catalog when told to, with the reason', async () => {
      const { deactivated, summary } = await store.finish(supplierId, seenWith([]), {
        counts,
        skipped: NOTHING_SKIPPED,
        heldBefore: NOTHING_HELD_BEFORE,
        holdAll: 'kept the whole catalog active: test',
      });

      expect(await activeOf('6')).toBe(40);
      expect(await activeOf('7')).toBe(40);
      expect(Object.values(deactivated)).toEqual([0, 0, 0, 0, 0, 0]);
      // Country 6 lost too much of its own: recorded, so the next sync takes it.
      expect(summary.held).toEqual({
        all: true,
        countries: ['6'],
        departures: [],
        routes: 0,
        resorts: 0,
        hotels: 40,
      });
      const [row] = await db.select().from(suppliers).where(eq(suppliers.id, supplierId));
      expect(row?.lastSyncError).toBe('kept the whole catalog active: test');
    });
  });

  describe('the routes of a departure city still listed', () => {
    const counts = { departures: 2, countries: 3, routes: 3, resorts: 0, meals: 0, hotels: 0 };
    const routes = (departure: string) =>
      ['100', '101', '102'].map((country) => ({
        departureExternalId: departure,
        countryExternalId: country,
      }));
    /** City 2 is still listed but sold nothing this time; city 1 sold all three countries. */
    const seen: CatalogSeen = {
      departures: ['1', '2'],
      countries: ['100', '101', '102'],
      routes: routes('1'),
      resorts: [],
      meals: [],
      hotels: [],
    };

    beforeEach(async () => {
      await store.writeRoutes(supplierId, [...routes('1'), ...routes('2')]);
    });

    const activeRoutes = async (departure: string) =>
      (
        await db
          .select({ id: supplierRoutes.id })
          .from(supplierRoutes)
          .where(
            and(
              eq(supplierRoutes.supplierId, supplierId),
              eq(supplierRoutes.departureExternalId, departure),
              eq(supplierRoutes.active, true),
            ),
          )
      ).length;

    it('keeps them when the city lost more than half of them at once, and records it', async () => {
      const { deactivated, summary } = await store.finish(supplierId, seen, {
        counts,
        skipped: NOTHING_SKIPPED,
        heldBefore: NOTHING_HELD_BEFORE,
      });

      expect(await activeRoutes('2')).toBe(3);
      expect(deactivated.routes).toBe(0);
      expect(summary.held).toMatchObject({ departures: ['2'], routes: 3, countries: [] });
      const [row] = await db.select().from(suppliers).where(eq(suppliers.id, supplierId));
      expect(row?.lastSyncError).toBe(
        'kept 3 routes of departure cities 2 active: the supplier listed far fewer than before; the next sync takes it as real if it repeats',
      );
    });

    it('takes the loss as real when the previous sync held the same city', async () => {
      await store.finish(supplierId, seen, {
        counts,
        skipped: NOTHING_SKIPPED,
        heldBefore: { countries: [], departures: ['2'] },
      });

      expect(await activeRoutes('2')).toBe(0);
    });

    it('switches off a loss of half or less at once', async () => {
      await store.finish(
        supplierId,
        { ...seen, routes: [...routes('1'), ...routes('2').slice(0, 2)] },
        { counts, skipped: NOTHING_SKIPPED, heldBefore: NOTHING_HELD_BEFORE },
      );

      expect(await activeRoutes('2')).toBe(2);
    });
  });

  it('records the start of an attempt and a failure without touching the last success', async () => {
    const counts = { departures: 1, countries: 1, routes: 1, resorts: 1, meals: 1, hotels: 1 };
    await store.finish(
      supplierId,
      { departures: [], countries: [], routes: [], resorts: [], meals: [], hotels: [] },
      { counts, skipped: NOTHING_SKIPPED, heldBefore: NOTHING_HELD_BEFORE },
    );
    const [succeeded] = await db.select().from(suppliers).where(eq(suppliers.id, supplierId));

    await store.startAttempt(supplierId);
    await store.recordFailure(
      supplierId,
      'unavailable',
      'supplier request SearchTour_HOTELS failed: unavailable',
    );

    const [row] = await db.select().from(suppliers).where(eq(suppliers.id, supplierId));
    expect(row).toMatchObject({
      lastSyncAt: succeeded!.lastSyncAt,
      lastSyncCounts: succeeded!.lastSyncCounts,
      lastSyncOutcome: 'unavailable',
      lastSyncError: 'supplier request SearchTour_HOTELS failed: unavailable',
    });
    expect(row!.lastSyncAttemptAt!.getTime()).toBeGreaterThanOrEqual(
      succeeded!.lastSyncAt!.getTime(),
    );
  });
});
