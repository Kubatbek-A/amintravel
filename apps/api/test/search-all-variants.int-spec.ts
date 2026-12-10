import type { CountrySuppliers, KgsRates, SearchQuery } from '@amin/contracts';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { inArray } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { Db } from '../src/db/client.js';
import { DATABASE } from '../src/db/database.module.js';
import { searches, suppliers } from '../src/db/schema.js';
import { HotelLinks } from '../src/hotels/hotel-links.js';
import { HotelMatches } from '../src/hotels/hotel-matches.js';
import { KompasPages } from '../src/hotels/kompas-pages.js';
import { PriorityHotels } from '../src/priority-hotels/priority-hotels.js';
import { NO_STUDY } from '../src/search/offer-study.js';
import { SearchCatalog } from '../src/search/search-catalog.js';
import { SearchStore } from '../src/search/search-store.js';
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

const KOMPAS_TOKEN = 'fake-samo-token-variants-kompas';
const CRYSTAL_TOKEN = 'fake-samo-token-variants-crystal';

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

const AIR_ARABIA = 'AE: Шарджа из Алматы (Air Arabia)';
const FLYDUBAI = 'AE: Дубай из Алматы (BLOCK: Flydubai)';
/**
 * The owner's photo of Kompas of 2026-12-10: Al Maha Regency Hotel Suites* 2*, 13.01.2027, 5
 * nights, 2 adults, «группировать результаты» off — the price, the meal, the room, the tour.
 */
const OWNER_ROWS: [number, string, string, string][] = [
  [1103.27, 'ROOM ONLY', 'Studio suite', AIR_ARABIA],
  [1148, 'ROOM ONLY', 'Studio suite', FLYDUBAI],
  [1179, 'BB', 'Studio suite', AIR_ARABIA],
  [1224, 'BB', 'Studio suite', FLYDUBAI],
  [1225, 'ROOM ONLY', 'ONE BEDROOM SUITE', AIR_ARABIA],
  [1256, 'HB', 'Studio suite', AIR_ARABIA],
  [1270, 'ROOM ONLY', 'ONE BEDROOM SUITE', FLYDUBAI],
  [1300, 'HB', 'Studio suite', FLYDUBAI],
  [1301, 'BB', 'ONE BEDROOM SUITE', AIR_ARABIA],
];
const AL_MAHA: ScriptedPrice[] = OWNER_ROWS.map(([price, meal, room, tour], at) => ({
  hotelKey: '1001',
  hotel: 'Al Maha Regency Hotel Suites*',
  price,
  star: '2*',
  fields: { id: `0xa${at}`, meal, room, tour, tourKey: tour === AIR_ARABIA ? '71' : '72' },
}));

/** Kompas: page PRICEPAGE of `total`, two variants of Al Maha a page, ids of their own. */
const paged = (params: Record<string, string>, total: number): FakeSamoReply => {
  const page = Number(params['PRICEPAGE'] ?? '1');
  const rows = (page <= total ? AL_MAHA.slice(0, 2) : []).map((row, at) => ({
    ...row,
    price: row.price + page * 100,
    fields: { ...row.fields, id: `0x${params['CHECKIN_BEG']}-${page}-${at}` },
  }));
  const { json } = pricesAnswer(params, rows) as {
    json: { SearchTour_PRICES: Record<string, unknown> };
  };
  return {
    json: { SearchTour_PRICES: { ...json.SearchTour_PRICES, pager: { current: page, total } } },
  };
};

/**
 * Every variant of the hotels named of the page (stage 10, part 84 — the owner, 2026-12-10: Kompas
 * lists nine rows of Al Maha Regency and more, «у нас только 1»): the search of the hotels of the
 * form and «Найти больше туров» of a hotel ask `PARTITION_PRICE=191` and read three pages of a
 * window at most, within the limit of requests; the bot's search of one hotel is as it was.
 */
describe('every variant of the hotels named of the page (stage 10, part 84)', () => {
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
    nights: { from: 5, to: 5 },
    adults: 2,
    childrenAges: [],
    meals: [],
    stars: [],
  });
  /** The hotels named of the form at Kompas: Al Maha (1001), and as many others as `count`. */
  const named = (count = 1): NonNullable<SearchOptions['hotel']> => {
    const external = Array.from({ length: count }, (_, at) => String(1001 + at));
    return {
      key: `panel:${external.map((id) => `${ids.kompas}:${id}`).join(',')}`,
      at: external.map((hotelExternalId) => ({ supplierId: ids.kompas, hotelExternalId })),
    };
  };
  const search = async (
    query: SearchQuery,
    options: SearchOptions,
    changed: Partial<SearchSettings> = {},
  ): Promise<AiSearchResults> => {
    const found = await serviceWith(changed).search(query, options);
    if (found.kind !== 'results') throw new Error(`expected results, got ${found.kind}`);
    searchIds.push(found.searchId);
    return found;
  };
  const priceRequests = () =>
    kompasFake.requests.filter((one) => one.action === 'SearchTour_PRICES');
  const pagesAsked = () =>
    priceRequests()
      .map((one) => one.params['PRICEPAGE'])
      .sort();
  const searchDone = () => lines.find((line) => line.message === 'search done')?.fields ?? {};
  const reset = () => {
    kompasFake.reset();
    crystalFake.reset();
    lines.length = 0;
    kompasFake.reply('SearchTour_PRICES', (params) => pricesAnswer(params, AL_MAHA));
    crystalFake.reply('SearchTour_PRICES', (params) => pricesAnswer(params, []));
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
    reset();
  });

  afterEach(reset);

  afterAll(async () => {
    if (searchIds.length > 0) await db.delete(searches).where(inArray(searches.id, searchIds));
    await clearSearchCatalog(db, ids);
    await app.close();
    await kompasFake.close();
    await crystalFake.close();
  });

  it('asks every variant of each date of the hotels named and keeps each: the nine rows of Al Maha', async () => {
    const found = await search(queryOn(40, 1), { hotel: named() });

    expect(
      priceRequests().map((one) => [
        one.params['HOTELS'],
        one.params['PARTITION_PRICE'],
        one.params['PRICEPAGE'],
      ]),
    ).toEqual([['1001', '191', '1']]);
    expect(found.total).toBe(9);
    const offers = await app.get(SearchStore).page(found.searchId, 1, 100);
    expect(offers.map((offer) => [offer.price, offer.meal, offer.room])).toEqual(
      OWNER_ROWS.map(([price, meal, room]) => [price, meal, room]),
    );
    expect(found.suppliers).toHaveLength(1);
    expect(found.suppliers[0]).not.toHaveProperty('pagesUnread');
  });

  it('reads three pages of a window at most and tells the pages it left unread', async () => {
    kompasFake.reply('SearchTour_PRICES', (params) => paged(params, 5));

    const found = await search(queryOn(40, 1), { hotel: named() });

    // The three pages and the cheapest of each hotel and date once more (the pages left unread).
    expect(pagesAsked()).toEqual(['1', '1', '2', '3']);
    expect(found.total).toBe(6);
    expect(found.partial).toBe(false);
    expect(found.suppliers[0]).toMatchObject({
      supplier: 'kompas',
      outcome: 'ok',
      requests: 4,
      pagesUnread: 2,
    });
    expect(searchDone()).toMatchObject({ pages: [{ supplier: 'kompas', read: 3, unread: 2 }] });
  });

  it('asks the cheapest of each hotel and date when pages are left unread: no hotel is lost', async () => {
    const other: ScriptedPrice = { hotelKey: '1002', hotel: 'Cuu Long*', price: 900, star: '3*' };
    kompasFake.reply('SearchTour_PRICES', (params) =>
      params['PARTITION_PRICE'] === '160' ? pricesAnswer(params, [other]) : paged(params, 5),
    );

    const found = await search(queryOn(40, 1), { hotel: named(2) });

    expect(priceRequests().map((one) => one.params['PARTITION_PRICE'])).toContain('160');
    const offers = await app.get(SearchStore).page(found.searchId, 1, 100);
    expect(offers.map((offer) => offer.hotelName)).toContain('Cuu Long*');
    expect(found.suppliers[0]).toMatchObject({ requests: 4, pagesUnread: 2 });
  });

  it('stops at the last page the supplier counts', async () => {
    kompasFake.reply('SearchTour_PRICES', (params) => paged(params, 2));

    const found = await search(queryOn(40, 1), { hotel: named() });

    expect(pagesAsked()).toEqual(['1', '2']);
    expect(found.suppliers[0]).not.toHaveProperty('pagesUnread');
  });

  it('keeps within the limit of requests: ten hotels over a fortnight, then a limit of three', async () => {
    kompasFake.reply('SearchTour_PRICES', (params) => paged(params, 9));

    const found = await search(queryOn(40, 14), { hotel: named(10) });

    // Two windows of a week, one request each for the ten hotels, three pages each, and the
    // cheapest of each hotel and date once more (the pages left unread).
    expect(priceRequests().map((one) => one.params['HOTELS'])).toEqual(
      Array.from({ length: 8 }, () => '1001,1002,1003,1004,1005,1006,1007,1008,1009,1010'),
    );
    expect(pagesAsked()).toEqual(['1', '1', '1', '1', '2', '2', '3', '3']);
    expect(found.suppliers[0]).toMatchObject({ requests: 8, pagesUnread: 12 });

    reset();
    kompasFake.reply('SearchTour_PRICES', (params) => paged(params, 9));
    const narrow = await search(
      queryOn(60, 14),
      { hotel: named(10) },
      { 'search.maxRequestsPerSearch': 3 },
    );

    // The one request left goes to the cheapest of each hotel and date, not to a page.
    expect(priceRequests()).toHaveLength(3);
    expect(narrow.suppliers[0]).toMatchObject({ requests: 3, pagesUnread: 16 });
  });

  it('asks the suppliers anew when told to, whatever the cache holds («Обновить варианты»)', async () => {
    const cached = { 'search.cacheMinutes': 5 };
    const query = queryOn(70, 1);

    await search(query, { hotel: named() }, cached);
    const first = priceRequests().length;
    await search(query, { hotel: named() }, cached);
    expect(priceRequests()).toHaveLength(first);

    await search(query, { hotel: named(), fresh: true }, cached);
    expect(priceRequests()).toHaveLength(first * 2);
  });

  it('leaves the bot’s search of one hotel as it was: the cheapest of each date, the first page', async () => {
    kompasFake.reply('SearchTour_PRICES', (params) => paged(params, 5));

    const found = await search(queryOn(40, 1), { forAi: true, hotel: named() });

    expect(priceRequests().map((one) => one.params['PARTITION_PRICE'])).toEqual(['160']);
    expect(pagesAsked()).toEqual(['1']);
    expect(found.suppliers[0]).not.toHaveProperty('pagesUnread');
    expect(searchDone()).not.toHaveProperty('pages');
  });
});
