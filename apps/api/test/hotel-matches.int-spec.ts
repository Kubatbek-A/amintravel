import type { TestingModule } from '@nestjs/testing';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { DATABASE } from '../src/db/database.module.js';
import type { Db } from '../src/db/client.js';
import { hotelMatches, offers, searches, supplierHotels, suppliers } from '../src/db/schema.js';
import { HotelMatches } from '../src/hotels/hotel-matches.js';
import { HotelsModule } from '../src/hotels/hotels.module.js';
import { SearchStore } from '../src/search/search-store.js';
import { SearchCoreModule } from '../src/search/search-core.module.js';
import { seedSearchCatalog, type SearchSuppliers } from './support/search-catalog.js';
import { createWorkerTestModule } from './support/worker-test-module.js';

/**
 * The pairs of hotels across the suppliers (stage 6, part 5c): the daily matching over the
 * catalogs, the canonical hotel of a reading, and the page of results with one offer per hotel.
 */
describe('HotelMatches', () => {
  let moduleRef: TestingModule;
  let db: Db;
  let ids: SearchSuppliers;
  let service: HotelMatches;
  let store: SearchStore;

  beforeAll(async () => {
    moduleRef = await createWorkerTestModule({ imports: [HotelsModule, SearchCoreModule] });
    db = moduleRef.get<Db>(DATABASE);
    service = moduleRef.get(HotelMatches);
    store = moduleRef.get(SearchStore);
    const rows = await db.select({ id: suppliers.id, code: suppliers.code }).from(suppliers);
    ids = {
      kompas: rows.find((row) => row.code === 'kompas')!.id,
      crystalbay: rows.find((row) => row.code === 'crystalbay')!.id,
    };
  });

  afterAll(async () => {
    await moduleRef.close();
  });

  beforeEach(async () => {
    await db.delete(hotelMatches);
    await seedSearchCatalog(db, ids);
    // The hotels of the test over the seed: Turkey at both suppliers (`6` at Kompas, `60` at Crystal Bay).
    await db.insert(supplierHotels).values([
      {
        supplierId: ids.kompas,
        externalId: '9001',
        countryExternalId: '6',
        resortExternalId: '50',
        name: 'Sunny Bay Resort',
        latinName: 'Sunny Bay Resort',
        stars: '****',
        starGroupKeys: [],
      },
      {
        supplierId: ids.kompas,
        externalId: '9002',
        countryExternalId: '6',
        resortExternalId: '51',
        name: 'Old Town Inn',
        stars: '***',
        starGroupKeys: [],
        active: false,
      },
      {
        supplierId: ids.crystalbay,
        externalId: '9501',
        countryExternalId: '60',
        resortExternalId: '500',
        name: 'Sunny Bay Hotel & Resort 4*',
        stars: '4*',
        starGroupKeys: [],
      },
      {
        supplierId: ids.crystalbay,
        externalId: '9502',
        countryExternalId: '60',
        resortExternalId: '500',
        name: 'Old Town Inn',
        stars: '3*',
        starGroupKeys: [],
      },
      {
        supplierId: ids.crystalbay,
        externalId: '9503',
        countryExternalId: '61',
        resortExternalId: '500',
        name: 'Desert Rose Hotel',
        stars: '5*',
        starGroupKeys: [],
      },
    ]);
  });

  const crystal = (hotelExternalId: string) => ({ supplierId: ids.crystalbay, hotelExternalId });
  const kompas = (hotelExternalId: string) => ({ supplierId: ids.kompas, hotelExternalId });

  it('matches the hotels of the other suppliers with the hotels of Kompas, once, and counts the rest', async () => {
    const first = await service.run();

    expect(first).toMatchObject({ matched: 1, ambiguous: 0, countriesWithoutTwin: 1 });
    expect(first.unmatched).toBeGreaterThanOrEqual(1);
    const rows = await db
      .select({
        externalId: hotelMatches.externalId,
        twin: hotelMatches.twinExternalId,
        score: hotelMatches.score,
      })
      .from(hotelMatches)
      .where(eq(hotelMatches.supplierId, ids.crystalbay));
    expect(rows).toEqual([{ externalId: '9501', twin: '9001', score: 0.95 }]);

    const second = await service.run();

    expect(second.matched).toBe(0);
    expect(await db.select().from(hotelMatches)).toHaveLength(1);
  });

  it('gives the twin at Kompas as the canonical hotel of a matched hotel, and a hotel itself otherwise', async () => {
    await service.run();

    expect(await service.canonical(crystal('9501'))).toEqual(kompas('9001'));
    expect(await service.canonical(crystal('9502'))).toEqual(crystal('9502'));
    expect(await service.canonical(kompas('9001'))).toEqual(kompas('9001'));
    const many = await service.canonicalMany([crystal('9501'), crystal('9502'), kompas('9001')]);
    expect([...many]).toEqual([[`${ids.crystalbay}:9501`, kompas('9001')]]);
    expect(await service.canonicalMany([])).toEqual(new Map());
  });

  it('pages the offers of a search with one offer per hotel for the AI', async () => {
    const offer = (
      rank: number,
      hotelExternalId: string,
      hotelKey: string | null,
      price: number,
    ) => ({
      supplierId: ids.kompas,
      externalOfferId: `0x${rank}`,
      request: {},
      hotelExternalId,
      hotelName: `Hotel ${hotelExternalId}`,
      resortExternalId: '50',
      resortName: 'Анталья',
      stars: 4,
      category: '****',
      room: 'STD',
      meal: 'AI',
      checkIn: '2026-12-01',
      nights: 7,
      adults: 2,
      childrenAges: [],
      price,
      currency: 'USD',
      priceKgs: null,
      fxRate: null,
      hotelAvailability: 'yes' as const,
      flightThere: 'yes' as const,
      flightBack: 'yes' as const,
      instantConfirmation: null,
      raw: {},
      hotelKey,
    });
    const search = await store.save({
      query: {
        departure: 'Бишкек',
        country: 'Турция',
        resorts: [],
        checkIn: { from: '2026-12-01', to: '2026-12-01' },
        nights: { from: 7, to: 7 },
        adults: 2,
        childrenAges: [],
        meals: [],
        stars: [],
      },
      queryHash: 'distinct-hotels',
      partial: false,
      supplierResults: [],
      durationMs: 1,
      offers: [
        offer(1, '9001', `${ids.kompas}:9001`, 700),
        offer(2, '9001', `${ids.kompas}:9001`, 750),
        offer(3, '9002', null, 800),
        offer(4, '9002', null, 850),
        offer(5, '9003', `${ids.kompas}:9003`, 900),
      ],
    });

    const all = await store.page(search.id, 1, 10);
    const distinct = await store.page(search.id, 1, 10, { distinctHotels: true });
    const second = await store.page(search.id, 2, 2, { distinctHotels: true });

    expect(all.map((row) => row.rank)).toEqual([1, 2, 3, 4, 5]);
    expect(distinct.map((row) => row.rank)).toEqual([1, 3, 5]);
    expect(second.map((row) => row.rank)).toEqual([5]);
    await db.delete(offers).where(eq(offers.searchId, search.id));
    await db.delete(searches).where(eq(searches.id, search.id));
  });
});
