import { randomBytes } from 'node:crypto';
import { and, eq, inArray } from 'drizzle-orm';
import type pg from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { loadConfig } from '../src/config/config.js';
import { createDb, createPool, type Db } from '../src/db/client.js';
import {
  hotelMatches,
  priorityHotels,
  supplierCountries,
  supplierHotelDetails,
  supplierHotels,
  suppliers,
} from '../src/db/schema.js';
import { listHotelsAtKompas } from '../src/hotels/hotel-pages-probe.js';

const runId = randomBytes(3).toString('hex');
const COUNTRY = `Пробландия ${runId}`;
const COUNTRY_ID = `p23-${runId}`;
const id = (n: number) => `p23-${runId}-${n}`;
const READ_AT = new Date('2026-11-20T10:00:00Z');

/** The hotels of the agency's list at Kompas for the probe of their pages (stage 10, part 23). */
describe('the hotels of the agency’s list at Kompas', () => {
  let pool: pg.Pool;
  let db: Db;
  let kompas: string;

  beforeAll(async () => {
    const config = loadConfig({ DATABASE_URL: inject('databaseUrl') });
    pool = createPool(config, 'amin-test', () => undefined);
    db = createDb(pool);
    const [row] = await db
      .select({ id: suppliers.id })
      .from(suppliers)
      .where(eq(suppliers.code, 'kompas'));
    kompas = row!.id;
    await db
      .insert(supplierCountries)
      .values({ supplierId: kompas, externalId: COUNTRY_ID, name: COUNTRY });
    await db.insert(priorityHotels).values([
      { country: COUNTRY, name: 'Harman Hotel Sanya' },
      { country: COUNTRY, name: 'Nowhere Palace' },
      { country: COUNTRY, name: 'Coral', kind: 'chain' },
    ]);
    const hotel = (n: number, name: string) => ({
      supplierId: kompas,
      externalId: id(n),
      countryExternalId: COUNTRY_ID,
      resortExternalId: '50',
      name,
      starGroupKeys: [],
    });
    await db
      .insert(supplierHotels)
      .values([
        hotel(1, 'Harman Hotel Sanya 4*'),
        hotel(2, 'HARMAN HOTEL SANYA'),
        hotel(3, 'Sunny Bay Resort'),
        hotel(4, 'Coral Garden Hotel'),
      ]);
    // The second is a copy of the first: the page is read under the representative.
    await db.insert(hotelMatches).values({
      supplierId: kompas,
      externalId: id(2),
      twinSupplierId: kompas,
      twinExternalId: id(1),
      score: 1,
    });
    await db.insert(supplierHotelDetails).values({
      supplierId: kompas,
      externalId: id(1),
      status: 'found',
      source: 'page',
      fetchedAt: READ_AT,
    });
  });

  afterAll(async () => {
    const ids = [1, 2, 3, 4].map(id);
    await db
      .delete(supplierHotelDetails)
      .where(
        and(
          eq(supplierHotelDetails.supplierId, kompas),
          inArray(supplierHotelDetails.externalId, ids),
        ),
      );
    await db
      .delete(hotelMatches)
      .where(and(eq(hotelMatches.supplierId, kompas), inArray(hotelMatches.externalId, ids)));
    await db
      .delete(supplierHotels)
      .where(and(eq(supplierHotels.supplierId, kompas), inArray(supplierHotels.externalId, ids)));
    await db.delete(priorityHotels).where(eq(priorityHotels.country, COUNTRY));
    await db
      .delete(supplierCountries)
      .where(
        and(eq(supplierCountries.supplierId, kompas), eq(supplierCountries.externalId, COUNTRY_ID)),
      );
    await pool.end();
  });

  it('gives each hotel of the list once, under its representative, with when its page was read; not the chains', async () => {
    const { hotels, rowsWithoutHotel } = await listHotelsAtKompas(db);
    const ours = hotels.filter((entry) => entry.hotel.hotelExternalId.startsWith(`p23-${runId}`));

    expect(ours).toHaveLength(1);
    expect(ours[0]).toMatchObject({
      hotel: { supplierId: kompas, hotelExternalId: id(1) },
      readAt: READ_AT,
    });
    expect(['Harman Hotel Sanya 4*', 'HARMAN HOTEL SANYA']).toContain(ours[0]!.name);
    // «Nowhere Palace» at least: no hotel of Kompas is it.
    expect(rowsWithoutHotel).toBeGreaterThanOrEqual(1);
  });
});
