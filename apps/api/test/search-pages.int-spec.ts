import type { CountrySuppliers, KgsRates, SearchQuery } from '@amin/contracts';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { eq, inArray } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { Db } from '../src/db/client.js';
import { DATABASE } from '../src/db/database.module.js';
import { destinationCalendar, searches, supplierRoutes, suppliers } from '../src/db/schema.js';
import { HotelLinks } from '../src/hotels/hotel-links.js';
import { HotelMatches } from '../src/hotels/hotel-matches.js';
import { KompasPages } from '../src/hotels/kompas-pages.js';
import { PriorityHotels } from '../src/priority-hotels/priority-hotels.js';
import { NO_STUDY } from '../src/search/offer-study.js';
import { SearchCatalog } from '../src/search/search-catalog.js';
import { offerHotelKey, SearchStore } from '../src/search/search-store.js';
import {
  type AiSearchResults,
  type SearchLogger,
  type SearchOptions,
  SearchService,
} from '../src/search/search.service.js';
import { SettingsService } from '../src/settings/settings.service.js';
import { SuppliersService } from '../src/suppliers/suppliers.service.js';
import { createTestApp } from './support/create-test-app.js';
import { type FakeSamoReply, FakeSamoServer } from './support/fake-samo-server.js';
import {
  clearSearchCatalog,
  daysFromToday,
  pricesAnswer,
  type ScriptedPrice,
  type SearchSuppliers,
  seedSearchCatalog,
} from './support/search-catalog.js';

const KOMPAS_TOKEN = 'fake-samo-token-pages-kompas';
const CRYSTAL_TOKEN = 'fake-samo-token-pages-crystal';

/** The settings a search reads, unless a test says otherwise; no cache; the rest — their defaults. */
interface SearchSettings {
  'search.cacheMinutes': number;
  'search.maxRequestsPerSearch': number;
  'search.supplierConcurrency': number;
  'search.priorityPlaces': number;
  'search.studyHotels': number;
  'business.kgsRates': KgsRates;
  'search.countrySuppliers': CountrySuppliers;
}
const DEFAULTS: SearchSettings = {
  'search.cacheMinutes': 0,
  'search.maxRequestsPerSearch': 80,
  'search.supplierConcurrency': 8,
  'search.priorityPlaces': 20,
  'search.studyHotels': 0,
  'business.kgsRates': { USD: 87.5 },
  'search.countrySuppliers': { main: 'Kompas', countries: '' },
};

/** Two hotels a page, dearer page by page, as SAMO sorts them. */
const pageHotels = (page: number): ScriptedPrice[] => [
  { hotelKey: `6${page}01`, hotel: `Page ${page} Garden`, price: 500 + page * 100, star: '****' },
  { hotelKey: `6${page}02`, hotel: `Page ${page} Palace`, price: 550 + page * 100, star: '*****' },
];
/** Kompas: page PRICEPAGE of `total`, with its pager; a page after the last has no prices. */
const paged = (params: Record<string, string>, total: number): FakeSamoReply => {
  const page = Number(params['PRICEPAGE'] ?? '1');
  const { json } = pricesAnswer(params, page <= total ? pageHotels(page) : []) as {
    json: { SearchTour_PRICES: Record<string, unknown> };
  };
  return {
    json: { SearchTour_PRICES: { ...json.SearchTour_PRICES, pager: { current: page, total } } },
  };
};

/**
 * Every page of a day of the AI's search (stage 10, part 34a: the dialogue of 26.11 — Kompas had
 * 570 offers of Thailand on 07.01 in 6 pages, the search read the first hundred): the later pages
 * of each window, the second of every day before a third, within the limit of requests but the two
 * kept for after the search; a page failed — the day keeps what it read.
 */
describe('the later pages of the AI’s search by days (stage 10, part 34a)', () => {
  let kompasFake: FakeSamoServer;
  let crystalFake: FakeSamoServer;
  let app: NestFastifyApplication;
  let db: Db;
  let ids: SearchSuppliers;
  const lines: { fields: Record<string, unknown>; message: string }[] = [];
  const logger: SearchLogger = {
    info: (fields, message) => lines.push({ fields, message }),
    warn: (fields, message) => lines.push({ fields, message }),
    error: (fields, message) => lines.push({ fields, message }),
  };
  const searchIds: string[] = [];

  const serviceWith = (changed: Partial<SearchSettings> = {}) => {
    const values: SearchSettings = { ...DEFAULTS, ...changed };
    const stub = {
      get: (key: keyof SearchSettings) => Promise.resolve(values[key]),
    } as unknown as Pick<SettingsService, 'get'>;
    return new SearchService(
      app.get(SuppliersService),
      app.get(SearchCatalog),
      app.get(SearchStore),
      stub,
      logger,
      5_000,
      app.get(HotelMatches),
      app.get(KompasPages),
      app.get(HotelLinks),
      app.get(PriorityHotels),
      NO_STUDY,
    );
  };
  const queryOn = (from: number, days: number): SearchQuery => ({
    departure: 'Бишкек',
    country: 'Турция',
    resorts: [],
    checkIn: { from: daysFromToday(from), to: daysFromToday(from + days - 1) },
    nights: { from: 7, to: 7 },
    adults: 2,
    childrenAges: [],
    meals: [],
    stars: [],
  });
  const search = async (
    query: SearchQuery,
    options: SearchOptions = { forAi: true, pageSize: 5 },
    changed: Partial<SearchSettings> = {},
  ): Promise<AiSearchResults> => {
    const found = await serviceWith(changed).search(query, options);
    if (found.kind !== 'results') throw new Error(`expected results, got ${found.kind}`);
    searchIds.push(found.searchId);
    return found;
  };
  /** The pages Kompas was asked by the windows (not the agency's hotels), in order. */
  const pagesAsked = () =>
    kompasFake.requests
      .filter((one) => one.action === 'SearchTour_PRICES' && one.params['HOTELS'] === undefined)
      .map((one) => one.params['PRICEPAGE'])
      .sort();
  const searchDone = () => lines.find((line) => line.message === 'search done')?.fields ?? {};
  const reset = async () => {
    kompasFake.reset();
    crystalFake.reset();
    lines.length = 0;
    kompasFake.reply('SearchTour_PRICES', (params) => paged(params, 3));
    crystalFake.reply('SearchTour_PRICES', (params) => pricesAnswer(params, []));
    await db
      .delete(destinationCalendar)
      .where(inArray(destinationCalendar.supplierId, [ids.kompas, ids.crystalbay]));
  };

  beforeAll(async () => {
    kompasFake = await FakeSamoServer.start(KOMPAS_TOKEN);
    crystalFake = await FakeSamoServer.start(CRYSTAL_TOKEN);
    app = await createTestApp({
      env: {
        SUPPLIER_1_BASE_URL: kompasFake.baseUrl,
        SUPPLIER_1_API_TOKEN: KOMPAS_TOKEN,
        SUPPLIER_2_BASE_URL: crystalFake.baseUrl,
        SUPPLIER_2_API_TOKEN: CRYSTAL_TOKEN,
      },
    });
    db = app.get<Db>(DATABASE);
    const rows = await db.select().from(suppliers);
    ids = {
      kompas: rows.find((row) => row.code === 'kompas')!.id,
      crystalbay: rows.find((row) => row.code === 'crystalbay')!.id,
    };
    await seedSearchCatalog(db, ids);
    // The pages of Kompas alone: Crystal Bay does not sell Turkey here (every supplier is asked at
    // once since stage 10, part 45 — its requests would share the limit these tests count).
    await db
      .update(supplierRoutes)
      .set({ active: false })
      .where(eq(supplierRoutes.supplierId, ids.crystalbay));
    await reset();
  });

  afterEach(reset);

  afterAll(async () => {
    if (searchIds.length > 0) await db.delete(searches).where(inArray(searches.id, searchIds));
    await clearSearchCatalog(db, ids);
    await app.close();
    await kompasFake.close();
    await crystalFake.close();
  });

  it('reads every page of a day, and the panel the first only', async () => {
    const query = queryOn(60, 1);
    const found = await search(query);

    expect(pagesAsked()).toEqual(['1', '2', '3']);
    expect(found.total).toBe(6);
    expect(found.partial).toBe(false);
    expect(found.suppliers[0]).toMatchObject({ supplier: 'kompas', outcome: 'ok', requests: 3 });
    expect(searchDone()).toMatchObject({ pages: [{ supplier: 'kompas', read: 3, unread: 0 }] });

    await reset();
    await search(query, { pageSize: 5 });
    expect(pagesAsked()).toEqual(['1']);
    expect(searchDone()).not.toHaveProperty('pages');
  });

  it('leaves out of the AI’s list the hotels the customer saw, all found the same (stage 10, part 93: more_hotels)', async () => {
    const query = queryOn(65, 1);
    const first = await search(query, { forAi: true, pageSize: 2 });
    const keys = async (found: AiSearchResults) =>
      (await app.get(SearchStore).offersByIds(found.offers.map((offer) => offer.id))).map(
        offerHotelKey,
      );
    const seen = new Set(await keys(first));
    expect(seen.size).toBeGreaterThan(0);
    expect(seen.size).toBeLessThan(first.total);

    await reset();
    const more = await search(query, { forAi: true, pageSize: 2, excludeHotels: seen });
    expect(more.total).toBe(first.total);
    expect(more.offers.length).toBeGreaterThan(0);
    expect((await keys(more)).filter((key) => seen.has(key))).toEqual([]);
  });

  it('reads the second page of every day before a third, and keeps two requests of the limit', async () => {
    const found = await search(
      queryOn(70, 3),
      { forAi: true, pageSize: 5 },
      { 'search.maxRequestsPerSearch': 8 },
    );

    expect(pagesAsked()).toEqual(['1', '1', '1', '2', '2', '2']);
    expect(found.suppliers[0]).toMatchObject({ supplier: 'kompas', outcome: 'ok', requests: 6 });
    expect(searchDone()).toMatchObject({ pages: [{ supplier: 'kompas', read: 6, unread: 3 }] });
  });

  it('keeps what a day read when a later page fails, the search not partial', async () => {
    kompasFake.reply('SearchTour_PRICES', (params) =>
      params['PRICEPAGE'] === '2' ? { status: 503 } : paged(params, 3),
    );
    const found = await search(queryOn(80, 1));

    expect(pagesAsked()).toEqual(['1', '2']);
    expect(found.total).toBe(2);
    expect(found.partial).toBe(false);
    expect(found.suppliers[0]).toMatchObject({ outcome: 'ok', requests: 2 });
    expect(searchDone()).toMatchObject({ pages: [{ supplier: 'kompas', read: 1, unread: 2 }] });
  });

  it('keeps a request for the repeat of a day from the later pages (final review of part 34)', async () => {
    // The last day's first request fails: its repeat must not be starved by the later pages of the
    // others. Limit 13: 8 windows, 5 spare; the pages leave 2, the repeat is kept from them.
    const last = daysFromToday(97).replaceAll('-', '');
    let failed = 0;
    kompasFake.reply('SearchTour_PRICES', (params) => {
      const first = (params['PRICEPAGE'] ?? '1') === '1';
      if (first && failed < 1 && params['CHECKIN_BEG']?.replaceAll('-', '') === last) {
        failed += 1;
        return { delayMs: 1_500, status: 503 };
      }
      return paged(params, 3);
    });
    const found = await search(
      queryOn(90, 8),
      { forAi: true, pageSize: 5 },
      { 'search.maxRequestsPerSearch': 13 },
    );
    expect(failed).toBe(1);
    // 8 days, the last asked twice, two later pages: the 2 requests of the limit stay.
    expect(pagesAsked()).toEqual(['1', '1', '1', '1', '1', '1', '1', '1', '1', '2', '2']);
    expect(found.suppliers[0]).toMatchObject({ outcome: 'ok', requests: 11 });
    expect(found.partial).toBe(false);
  });

  it('reads no later page while another search by days waits for its turn, the search not partial (final review)', async () => {
    const first = queryOn(110, 1);
    const second = queryOn(112, 1);
    const day = (query: SearchQuery) => query.checkIn.from.replaceAll('-', '');
    // The first search's first page takes 400 ms: the second search stands in the queue by then.
    kompasFake.reply('SearchTour_PRICES', (params) =>
      params['CHECKIN_BEG']?.replaceAll('-', '') === day(first) && params['PRICEPAGE'] === '1'
        ? { ...paged(params, 3), delayMs: 400 }
        : paged(params, 3),
    );
    const service = serviceWith();
    const run = (query: SearchQuery) =>
      service.search(query, { forAi: true, pageSize: 5 }).then((found) => {
        if (found.kind !== 'results') throw new Error(`expected results, got ${found.kind}`);
        searchIds.push(found.searchId);
        return found;
      });
    const one = run(first);
    await new Promise((resolve) => setTimeout(resolve, 150));
    const two = run(second);
    const [foundFirst, foundSecond] = await Promise.all([one, two]);

    const pagesOf = (query: SearchQuery) =>
      kompasFake.requests
        .filter(
          (request) =>
            request.action === 'SearchTour_PRICES' &&
            request.params['CHECKIN_BEG']?.replaceAll('-', '') === day(query),
        )
        .map((request) => request.params['PRICEPAGE']);
    expect(pagesOf(first)).toEqual(['1']);
    expect(foundFirst.partial).toBe(false);
    expect(foundFirst.total).toBe(2);
    // Nobody waits for the second: all its pages.
    expect(pagesOf(second)).toEqual(['1', '2', '3']);
    expect(foundSecond.total).toBe(6);
  });
});
