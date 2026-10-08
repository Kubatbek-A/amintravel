import { eq, inArray, sql } from 'drizzle-orm';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, inject, it } from 'vitest';
import { loadConfig } from '../src/config/config.js';
import { createDb, createPool, type Db } from '../src/db/client.js';
import { findPgError, isUniqueViolation, PgErrorCode } from '../src/db/errors.js';
import {
  CATALOG_SYNC_OUTCOMES,
  supplierCountries,
  supplierDepartures,
  supplierHotels,
  supplierMeals,
  supplierResorts,
  supplierRoutes,
  suppliers,
} from '../src/db/schema.js';
import { SUPPLIER_ERROR_CODES } from '../src/suppliers/supplier-error.js';

/** Codes of the suppliers this file adds; the seeded rows are never changed here. */
const TEST_CODES = ['test-catalog'];

/** Rejections are the subject here: returns what an insert threw. */
async function rejection(work: Promise<unknown>): Promise<unknown> {
  try {
    await work;
  } catch (error) {
    return error;
  }
  throw new Error('the database accepted the statement');
}

describe('catalog tables', () => {
  let pool: pg.Pool;
  let db: Db;
  let supplierId: string;

  beforeAll(() => {
    const config = loadConfig({ DATABASE_URL: inject('databaseUrl') });
    pool = createPool(config, 'amin-test', () => undefined);
    db = createDb(pool);
  });

  beforeEach(async () => {
    const [row] = await db
      .insert(suppliers)
      .values({ code: 'test-catalog', name: 'Test Catalog', adapter: 'samo', envIndex: 9 })
      .returning();
    supplierId = row!.id;
  });

  afterEach(async () => {
    // The catalog rows go with the supplier (ON DELETE CASCADE).
    await db.delete(suppliers).where(inArray(suppliers.code, TEST_CODES));
  });

  afterAll(async () => {
    await pool.end();
  });

  const hotel = (overrides: Partial<typeof supplierHotels.$inferInsert> = {}) => ({
    supplierId,
    externalId: '16531',
    countryExternalId: '6',
    resortExternalId: '4302',
    name: 'Adora Golf Resort',
    ...overrides,
  });

  it('allows every outcome of a sync the code can record, and nothing else', async () => {
    expect(CATALOG_SYNC_OUTCOMES).toEqual([
      'ok',
      ...SUPPLIER_ERROR_CODES,
      'internal',
      'interrupted',
    ]);

    for (const outcome of CATALOG_SYNC_OUTCOMES) {
      await db
        .update(suppliers)
        .set({ lastSyncOutcome: outcome })
        .where(eq(suppliers.id, supplierId));
    }
    const error = await rejection(
      db
        .update(suppliers)
        .set({ lastSyncOutcome: 'broken' as 'ok' })
        .where(eq(suppliers.id, supplierId)),
    );

    expect(findPgError(error)).toMatchObject({
      code: PgErrorCode.checkViolation,
      constraint: 'suppliers_last_sync_outcome_check',
    });
  });

  it('starts a supplier with an empty sync state and keeps the counts as JSON', async () => {
    const [fresh] = await db.select().from(suppliers).where(eq(suppliers.id, supplierId));
    expect(fresh).toMatchObject({
      lastSyncAt: null,
      lastSyncAttemptAt: null,
      lastSyncOutcome: null,
      lastSyncError: null,
      lastSyncCounts: null,
    });

    const counts = {
      departures: 2,
      countries: 3,
      routes: 4,
      resorts: 5,
      meals: 6,
      hotels: 7,
      skipped: { resorts: 0, meals: 0, hotels: 1 },
      held: { all: false, countries: ['6'], departures: [], routes: 0, resorts: 0, hotels: 12 },
    };
    const [updated] = await db
      .update(suppliers)
      .set({ lastSyncCounts: counts })
      .where(eq(suppliers.id, supplierId))
      .returning();

    expect(updated?.lastSyncCounts).toEqual(counts);
  });

  it("keeps a supplier's updated_at for its own changes, not for the state of its sync", async () => {
    const earlier = new Date(Date.now() - 60_000);
    await db.execute(sql`UPDATE suppliers SET updated_at = ${earlier} WHERE id = ${supplierId}`);
    // The trigger is narrowed to the supplier's own columns, so the line above sticks.
    const [stamped] = await db.select().from(suppliers).where(eq(suppliers.id, supplierId));
    expect(stamped?.updatedAt).toEqual(earlier);

    const [synced] = await db
      .update(suppliers)
      .set({
        lastSyncAttemptAt: new Date(),
        lastSyncAt: new Date(),
        lastSyncOutcome: 'ok',
        lastSyncError: 'kept',
      })
      .where(eq(suppliers.id, supplierId))
      .returning();
    const [renamed] = await db
      .update(suppliers)
      .set({ name: 'Renamed' })
      .where(eq(suppliers.id, supplierId))
      .returning();

    expect(synced?.updatedAt).toEqual(earlier);
    expect(renamed!.updatedAt.getTime()).toBeGreaterThan(earlier.getTime() + 30_000);
  });

  it('fills in the id, the active flag and the timestamps of a catalog row', async () => {
    const [row] = await db.insert(supplierHotels).values(hotel()).returning();

    expect(row).toMatchObject({
      active: true,
      latinName: null,
      stars: null,
      starKey: null,
      starGroupKeys: [],
      latitude: null,
      longitude: null,
    });
    expect(row?.updatedAt).toEqual(row?.createdAt);
  });

  it('keeps one row per supplier and external id in every table', async () => {
    const tables = [
      [
        supplierDepartures,
        'supplier_departures_supplier_id_external_id_key',
        { externalId: '2', name: 'Москва' },
      ],
      [
        supplierCountries,
        'supplier_countries_supplier_id_external_id_key',
        { externalId: '6', name: 'Турция' },
      ],
      [
        supplierMeals,
        'supplier_meals_supplier_id_external_id_key',
        { externalId: '2', name: 'BB' },
      ],
      [
        supplierResorts,
        'supplier_resorts_supplier_id_external_id_key',
        { externalId: '5', countryExternalId: '6', name: 'Анталия' },
      ],
      [
        supplierRoutes,
        'supplier_routes_supplier_id_departure_country_key',
        { departureExternalId: '2', countryExternalId: '6' },
      ],
      [supplierHotels, 'supplier_hotels_supplier_id_external_id_key', hotel()],
    ] as const;

    for (const [table, constraint, values] of tables) {
      const row = { supplierId, ...values };
      // The tables differ in their columns; each gets the values of its own shape.
      await db.insert(table).values(row as never);
      const error = await rejection(db.insert(table).values(row as never));
      expect(isUniqueViolation(error, constraint)).toBe(true);
    }
  });

  it('keeps the same external id apart for two suppliers', async () => {
    const [other] = await db
      .insert(suppliers)
      .values({ code: 'test-catalog-2', name: 'Other', adapter: 'samo', envIndex: 8 })
      .returning();
    try {
      await db.insert(supplierHotels).values(hotel());
      await db.insert(supplierHotels).values(hotel({ supplierId: other!.id }));

      const rows = await db
        .select({ supplierId: supplierHotels.supplierId })
        .from(supplierHotels)
        .where(eq(supplierHotels.externalId, '16531'));
      expect(rows).toHaveLength(2);
    } finally {
      await db.delete(suppliers).where(eq(suppliers.id, other!.id));
    }
  });

  it.each([
    [{ latitude: 91, longitude: 30 }, 'supplier_hotels_latitude_check'],
    [{ latitude: 36, longitude: -181 }, 'supplier_hotels_longitude_check'],
    [{ latitude: 36.5, longitude: null }, 'supplier_hotels_coordinates_check'],
  ])('rejects the coordinates %o', async (coordinates, constraint) => {
    const error = await rejection(db.insert(supplierHotels).values(hotel(coordinates)));

    expect(findPgError(error)).toMatchObject({ code: PgErrorCode.checkViolation, constraint });
  });

  it('keeps the category groups as a list', async () => {
    const [row] = await db
      .insert(supplierHotels)
      .values(hotel({ stars: '*****', starKey: '5', starGroupKeys: ['484', '14'] }))
      .returning();

    expect(row).toMatchObject({ stars: '*****', starKey: '5', starGroupKeys: ['484', '14'] });
  });

  it('moves updated_at on a change and leaves it alone on a no-op update', async () => {
    const earlier = new Date(Date.now() - 60_000);
    const [created] = await db
      .insert(supplierHotels)
      .values(hotel({ createdAt: earlier, updatedAt: earlier }))
      .returning();

    const [unchanged] = await db
      .update(supplierHotels)
      .set({ name: 'Adora Golf Resort' })
      .where(eq(supplierHotels.id, created!.id))
      .returning();
    const [changed] = await db
      .update(supplierHotels)
      .set({ active: false })
      .where(eq(supplierHotels.id, created!.id))
      .returning();

    expect(unchanged?.updatedAt).toEqual(earlier);
    expect(changed!.updatedAt.getTime()).toBeGreaterThan(earlier.getTime() + 30_000);
  });

  it('gives every catalog table its updated_at trigger', async () => {
    const triggers = await db.execute<{ tgname: string }>(
      sql`SELECT tgname FROM pg_trigger WHERE tgname ~ '^supplier_[a-z]+_set_updated_at$' ORDER BY tgname`,
    );

    expect(triggers.rows.map((row) => row.tgname)).toEqual([
      'supplier_countries_set_updated_at',
      'supplier_departures_set_updated_at',
      'supplier_hotels_set_updated_at',
      'supplier_meals_set_updated_at',
      'supplier_resorts_set_updated_at',
      'supplier_routes_set_updated_at',
    ]);
  });

  it('indexes the reads of later parts: by supplier and parent, active rows only', async () => {
    const indexes = await db.execute<{ indexname: string; indexdef: string }>(
      // The catalog tables only: `supplier_errors` (the «Ошибки» section) has its own test.
      sql`SELECT indexname, indexdef FROM pg_indexes WHERE schemaname = 'public' AND indexname ~ '^supplier_[a-z]+_.*_idx$' AND tablename <> 'supplier_errors' ORDER BY indexname`,
    );

    expect(
      indexes.rows.map((row) => `${row.indexname}: ${row.indexdef.replace(/^.* USING /, '')}`),
    ).toEqual([
      'supplier_hotels_supplier_id_country_idx: btree (supplier_id, country_external_id) WHERE active',
      'supplier_hotels_supplier_id_resort_idx: btree (supplier_id, resort_external_id) WHERE active',
      'supplier_resorts_supplier_id_country_idx: btree (supplier_id, country_external_id) WHERE active',
      'supplier_routes_supplier_id_country_idx: btree (supplier_id, country_external_id) WHERE active',
    ]);
  });
});
