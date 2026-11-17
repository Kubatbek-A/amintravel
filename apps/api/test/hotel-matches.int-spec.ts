import type { TestingModule } from '@nestjs/testing';
import { and, eq, inArray, sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { DATABASE } from '../src/db/database.module.js';
import type { Db } from '../src/db/client.js';
import {
  hotelLinks,
  hotelMatches,
  offers,
  searches,
  supplierHotels,
  suppliers,
} from '../src/db/schema.js';
import { HotelMatches } from '../src/hotels/hotel-matches.js';
import { HotelsModule } from '../src/hotels/hotels.module.js';
import { SearchStore } from '../src/search/search-store.js';
import { SearchCoreModule } from '../src/search/search-core.module.js';
import { seedSearchCatalog, type SearchSuppliers } from './support/search-catalog.js';
import { createWorkerTestModule } from './support/worker-test-module.js';

/**
 * The pairs of hotels across the suppliers (stage 6, parts 5c and 5f): the daily matching over
 * the catalogs with the copies of a hotel at Kompas under one representative, the canonical hotel
 * of a reading, and the page of results with one offer per hotel.
 */
describe('HotelMatches', () => {
  let moduleRef: TestingModule;
  let db: Db;
  let ids: SearchSuppliers;
  let service: HotelMatches;
  let store: SearchStore;

  const PAGE = 'https://kompastour.com/kg/rus/country/turkey/antalya/sunny_bay_resort/';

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
    await db.delete(hotelMatches);
    await db
      .delete(hotelLinks)
      .where(and(eq(hotelLinks.supplierId, ids.kompas), eq(hotelLinks.externalId, '9003')));
    await moduleRef.close();
  });

  beforeEach(async () => {
    await db.delete(hotelMatches);
    await db
      .delete(hotelLinks)
      .where(and(eq(hotelLinks.supplierId, ids.kompas), eq(hotelLinks.externalId, '9003')));
    await seedSearchCatalog(db, ids);
    // The hotels of the test over the seed: Turkey at both suppliers (`6` at Kompas, `60` at
    // Crystal Bay). Kompas lists Sunny Bay twice (part 5f); the copy with the page stands for both.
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
        externalId: '9003',
        countryExternalId: '6',
        resortExternalId: '50',
        name: 'Sunny Bay Resort,',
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
    await db.insert(hotelLinks).values({
      supplierId: ids.kompas,
      externalId: '9003',
      pageUrl: PAGE,
      pageSource: 'sitemap',
    });
  });

  const crystal = (hotelExternalId: string) => ({ supplierId: ids.crystalbay, hotelExternalId });
  const kompas = (hotelExternalId: string) => ({ supplierId: ids.kompas, hotelExternalId });
  const pairs = () =>
    db
      .select({
        supplierId: hotelMatches.supplierId,
        externalId: hotelMatches.externalId,
        twinSupplierId: hotelMatches.twinSupplierId,
        twin: hotelMatches.twinExternalId,
        score: hotelMatches.score,
      })
      .from(hotelMatches)
      .orderBy(hotelMatches.externalId);

  it('matches the hotels of the other suppliers with the representative of the copies at Kompas, writes the copies under it, once', async () => {
    const first = await service.run();

    expect(first).toMatchObject({
      matched: 1,
      ambiguous: 0,
      countriesWithoutTwin: 1,
      copyGroups: 1,
      copies: 1,
      repointed: 0,
    });
    expect(first.unmatched).toBeGreaterThanOrEqual(1);
    expect(await pairs()).toEqual([
      {
        supplierId: ids.kompas,
        externalId: '9001',
        twinSupplierId: ids.kompas,
        twin: '9003',
        score: 1,
      },
      {
        supplierId: ids.crystalbay,
        externalId: '9501',
        twinSupplierId: ids.kompas,
        twin: '9003',
        score: 0.9,
      },
    ]);

    const second = await service.run();

    expect(second).toMatchObject({ matched: 0, copyGroups: 1, copies: 1, repointed: 0 });
    expect(await pairs()).toHaveLength(2);
  });

  it('moves a pair of an earlier night from a copy to the representative', async () => {
    await db.insert(hotelMatches).values({
      supplierId: ids.crystalbay,
      externalId: '9501',
      twinSupplierId: ids.kompas,
      twinExternalId: '9001',
      score: 0.95,
    });

    const run = await service.run();

    expect(run).toMatchObject({ matched: 0, repointed: 1, copies: 1 });
    expect((await pairs()).map((row) => [row.externalId, row.twin, row.score])).toEqual([
      ['9001', '9003', 1],
      ['9501', '9003', 0.95],
    ]);
  });

  it('gives the representative at Kompas as the canonical hotel of a matched hotel and of a copy, and a hotel itself otherwise', async () => {
    await service.run();

    expect(await service.canonical(crystal('9501'))).toEqual(kompas('9003'));
    expect(await service.canonical(kompas('9001'))).toEqual(kompas('9003'));
    expect(await service.canonical(kompas('9003'))).toEqual(kompas('9003'));
    expect(await service.canonical(crystal('9502'))).toEqual(crystal('9502'));
    const many = await service.canonicalMany([
      crystal('9501'),
      crystal('9502'),
      kompas('9001'),
      kompas('9003'),
    ]);
    expect(many).toEqual(
      new Map([
        [`${ids.kompas}:9001`, kompas('9003')],
        [`${ids.crystalbay}:9501`, kompas('9003')],
      ]),
    );
    expect(await service.canonicalMany([])).toEqual(new Map());
  });

  it('gives the AI the cheapest offers of each hotel to pick its list from, with the rating of the hotel (stage 9, part 3)', async () => {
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

    const options = { perHotel: 1, max: 10, score: 80 };
    const all = await store.page(search.id, 1, 10);
    const one = await store.aiCandidates(search.id, options);
    const two = await store.aiCandidates(search.id, { ...options, perHotel: 2 });
    const few = await store.aiCandidates(search.id, { ...options, perHotel: 2, max: 3 });

    expect(all.map((row) => row.rank)).toEqual([1, 2, 3, 4, 5]);
    expect(one.map((row) => row.rank)).toEqual([1, 3, 5]);
    expect(two.map((row) => row.rank)).toEqual([1, 2, 3, 4, 5]);
    expect(few.map((row) => row.rank)).toEqual([1, 2, 3]);
    expect(one.map((row) => row.rated)).toEqual([false, false, false]);

    // Rated 8 at least (part 5i), by the key of the hotel or its own.
    await db
      .insert(hotelLinks)
      .values([
        { supplierId: ids.kompas, externalId: '9003', reviewScore: 91, reviewCount: 500 },
        { supplierId: ids.kompas, externalId: '9002', reviewScore: 79, reviewCount: 40 },
      ])
      .onConflictDoUpdate({
        target: [hotelLinks.supplierId, hotelLinks.externalId],
        set: { reviewScore: sql`excluded.review_score`, reviewCount: sql`excluded.review_count` },
      });
    const rated = await store.aiCandidates(search.id, options);
    expect(rated.map((row) => [row.rank, row.rated])).toEqual([
      [1, false],
      [3, false],
      [5, true],
    ]);
    await db.update(hotelLinks).set({ reviewScore: 85 }).where(eq(hotelLinks.externalId, '9002'));
    expect((await store.aiCandidates(search.id, options)).map((row) => row.rated)).toEqual([
      false,
      true,
      true,
    ]);
    // A rating of fewer than 20 guests does not count (the owner, 2026-11-02).
    await db.update(hotelLinks).set({ reviewCount: 2 }).where(eq(hotelLinks.externalId, '9002'));
    expect((await store.aiCandidates(search.id, options)).map((row) => row.rated)).toEqual([
      false,
      false,
      true,
    ]);
    // The hotels of the agency's list beyond `max`, and the names of the hotels (stage 10, part 1).
    expect(
      (
        await store.aiCandidates(search.id, {
          ...options,
          max: 1,
          alsoHotels: [`${ids.kompas}:9003`, `${ids.kompas}:9002`],
        })
      ).map((row) => row.rank),
    ).toEqual([1, 3, 5]);
    expect(
      (await store.aiCandidates(search.id, { ...options, max: 1, alsoHotels: [] })).map(
        (row) => row.rank,
      ),
    ).toEqual([1]);
    // The Latin name of the catalog's row too (a supplier may name a hotel in Russian).
    expect(await store.hotelNames(search.id)).toEqual([
      { key: `${ids.kompas}:9001`, name: 'Hotel 9001' },
      { key: `${ids.kompas}:9001`, name: 'Sunny Bay Resort' },
      { key: `${ids.kompas}:9002`, name: 'Hotel 9002' },
      { key: `${ids.kompas}:9003`, name: 'Hotel 9003' },
    ]);
    await db.delete(hotelLinks).where(inArray(hotelLinks.externalId, ['9002', '9003']));
    await db.delete(offers).where(eq(offers.searchId, search.id));
    await db.delete(searches).where(eq(searches.id, search.id));
  });
});
