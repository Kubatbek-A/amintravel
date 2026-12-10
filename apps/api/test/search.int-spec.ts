import { randomUUID } from 'node:crypto';
import type { KgsRates, SearchQuery, SearchResponse, SearchResults } from '@amin/contracts';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { eq, inArray } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { Secret } from '../src/config/secret.js';
import type { Db } from '../src/db/client.js';
import { DATABASE } from '../src/db/database.module.js';
import {
  hotelFacts,
  hotelLinks,
  offers,
  priorityHotels,
  searches,
  supplierCountries,
  supplierDepartures,
  supplierResorts,
  supplierRoutes,
  suppliers,
} from '../src/db/schema.js';
import { HotelLinks } from '../src/hotels/hotel-links.js';
import { HotelMatches } from '../src/hotels/hotel-matches.js';
import { KompasPages } from '../src/hotels/kompas-pages.js';
import { PriorityHotels } from '../src/priority-hotels/priority-hotels.js';
import { NO_STUDY, type OfferStudy } from '../src/search/offer-study.js';
import { SearchCatalog } from '../src/search/search-catalog.js';
import { addDays } from '../src/search/search-plan.js';
import { SearchStore } from '../src/search/search-store.js';
import {
  type SearchLogger,
  SearchQueryError,
  SearchService,
} from '../src/search/search.service.js';
import type { SettingsService } from '../src/settings/settings.service.js';
import { SamoAdapter } from '../src/suppliers/samo/samo-adapter.js';
import { SAMO_TRANSPORT_DEFAULTS, SamoTransport } from '../src/suppliers/samo/samo-transport.js';
import { type SupplierState, SuppliersService } from '../src/suppliers/suppliers.service.js';
import { createTestApp } from './support/create-test-app.js';
import { FakeSamoServer, type FakeSamoRequest } from './support/fake-samo-server.js';
import {
  clearSearchCatalog,
  daysFromToday,
  pricesAnswer,
  type ScriptedPrice,
  seedSearchCatalog,
  type SearchSuppliers,
} from './support/search-catalog.js';

const KOMPAS_TOKEN = 'fake-samo-token-search-kompas';
const CRYSTAL_TOKEN = 'fake-samo-token-search-crystal';

/**
 * The values of the «Поиск» and «Бизнес» settings a search reads, unless a test says otherwise.
 * No cache: the tests of the cache turn it on, so no other test gets an earlier test's results.
 */
interface SearchSettings {
  'search.cacheMinutes': number;
  'search.maxRequestsPerSearch': number;
  'search.supplierConcurrency': number;
  'search.priorityPlaces': number;
  'search.studyHotels': number;
  /** Stage 10, part 31: these tests were written for windows of a week and every supplier. */
  'search.windowDays': number;
  'search.countrySuppliers': { main: string; countries: string };
  'business.kgsRates': KgsRates;
  /** Stage 10, part 12: the agency's names of the directions; none — absent (its default). */
  'search.directionNames'?: { names: string };
  /** Stage 10, part 40: read only when the service is built without a deadline of its own. */
  'search.deadlineSeconds'?: number;
  /** Stage 10, part 49: how long the variants of the study are kept; none — absent. */
  'search.studyCacheMinutes'?: number;
}
const DEFAULTS: SearchSettings = {
  'search.cacheMinutes': 0,
  'search.maxRequestsPerSearch': 6,
  'search.supplierConcurrency': 2,
  'search.priorityPlaces': 4,
  'search.studyHotels': 0,
  'search.windowDays': 7,
  'search.countrySuppliers': { main: '', countries: '' },
  'business.kgsRates': { USD: 87.5 },
};

const KOMPAS_HOTELS: ScriptedPrice[] = [
  { hotelKey: '1001', hotel: 'Kompas Five', price: 900, star: '*****' },
  { hotelKey: '1002', hotel: 'Kompas Four', price: 700, star: '****' },
];
const CRYSTAL_HOTELS: ScriptedPrice[] = [
  { hotelKey: '2001', hotel: 'Crystal Four', price: 800, star: '4*' },
  { hotelKey: '2002', hotel: 'Crystal Roubles', price: 60_000, currency: 'RUB', star: '4*' },
];

/**
 * The search with both suppliers on fake SAMO servers and their catalogs in the database. The
 * service is built here with settings of the test's choosing and a short deadline; the one the
 * application made is checked once, at the end.
 */
describe('SearchService', () => {
  let kompasFake: FakeSamoServer;
  let crystalFake: FakeSamoServer;
  let app: NestFastifyApplication;
  let db: Db;
  let ids: SearchSuppliers;
  const lines: { level: string; fields: Record<string, unknown>; message: string }[] = [];
  const logger: SearchLogger = {
    info: (fields, message) => lines.push({ level: 'info', fields, message }),
    warn: (fields, message) => lines.push({ level: 'warn', fields, message }),
    error: (fields, message) => lines.push({ level: 'error', fields, message }),
  };
  const searchIds: string[] = [];

  /** A service reading `settings` and waiting `deadlineMs` for the suppliers (null — the setting). */
  const serviceWith = (
    settings: Partial<SearchSettings> = {},
    deadlineMs: number | null = 5_000,
    supplierService: SuppliersService = app.get(SuppliersService),
    priority: Pick<PriorityHotels, 'marksFor'> = app.get(PriorityHotels),
    study: Pick<OfferStudy, 'study'> = NO_STUDY,
  ) => {
    const values: SearchSettings = { ...DEFAULTS, ...settings };
    const stub = {
      get: (key: keyof SearchSettings) => Promise.resolve(values[key]),
    } as unknown as Pick<SettingsService, 'get'>;
    return new SearchService(
      supplierService,
      app.get(SearchCatalog),
      app.get(SearchStore),
      stub,
      logger,
      deadlineMs,
      app.get(HotelMatches),
      app.get(KompasPages),
      app.get(HotelLinks),
      priority,
      study,
    );
  };

  const QUERY: SearchQuery = {
    departure: 'Бишкек',
    country: 'Турция',
    resorts: [],
    checkIn: { from: daysFromToday(30), to: daysFromToday(36) },
    nights: { from: 7, to: 10 },
    adults: 2,
    childrenAges: [5],
    meals: [],
    stars: [],
  };

  const search = async (
    query: Partial<SearchQuery> = {},
    settings: Partial<SearchSettings> = {},
    deadlineMs?: number,
  ): Promise<SearchResponse> => {
    const response = await serviceWith(settings, deadlineMs).search({ ...QUERY, ...query });
    if (response.kind === 'results') searchIds.push(response.searchId);
    return response;
  };
  const results = async (...args: Parameters<typeof search>): Promise<SearchResults> => {
    const response = await search(...args);
    if (response.kind !== 'results') throw new Error(`expected results, got ${response.kind}`);
    return response;
  };
  const priceRequests = (fake: FakeSamoServer): FakeSamoRequest[] =>
    fake.requests.filter((request) => request.action === 'SearchTour_PRICES');
  const answer = (fake: FakeSamoServer, hotels: ScriptedPrice[]) =>
    fake.reply('SearchTour_PRICES', (params) => pricesAnswer(params, hotels));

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
  });

  afterEach(() => {
    kompasFake.reset();
    crystalFake.reset();
    lines.length = 0;
    answer(kompasFake, KOMPAS_HOTELS);
    answer(crystalFake, CRYSTAL_HOTELS);
  });

  afterAll(async () => {
    if (searchIds.length > 0) await db.delete(searches).where(inArray(searches.id, searchIds));
    await clearSearchCatalog(db, ids);
    await app.close();
    await kompasFake.close();
    await crystalFake.close();
  });

  // The scripted answers of the first test; afterEach sets them for every later one.
  beforeAll(() => {
    answer(kompasFake, KOMPAS_HOTELS);
    answer(crystalFake, CRYSTAL_HOTELS);
  });

  it('asks both suppliers and gives their offers together, cheapest in som first', async () => {
    const found = await results();

    expect(found).toMatchObject({ kind: 'results', partial: false, cached: false, total: 4 });
    expect(found.offers.map((offer) => [offer.supplier, offer.hotel, offer.priceKgs])).toEqual([
      ['kompas', 'Kompas Four', 61_250],
      ['crystalbay', 'Crystal Four', 70_000],
      ['kompas', 'Kompas Five', 78_750],
      // No som rate for roubles: kept, after every offer that has a som price.
      ['crystalbay', 'Crystal Roubles', null],
    ]);
    expect(found.offers[0]).toMatchObject({
      price: 700,
      currency: 'USD',
      kgsRate: 87.5,
      checkIn: QUERY.checkIn.from,
      nights: 7,
      adults: 2,
      childrenAges: [5],
      stars: 4,
      hotelAvailability: 'yes',
      flightThere: 'yes',
      flightBack: 'yes',
    });
    expect(found.suppliers).toEqual([
      {
        supplier: 'kompas',
        name: 'Kompas',
        outcome: 'ok',
        requests: 1,
        offers: 2,
        narrowed: false,
        error: null,
        busy: false,
        skipReason: null,
      },
      {
        supplier: 'crystalbay',
        name: 'Crystal Bay',
        outcome: 'ok',
        requests: 1,
        offers: 2,
        narrowed: false,
        error: null,
        busy: false,
        skipReason: null,
      },
    ]);
    // Each supplier is asked with its own ids for the city and the country.
    expect(priceRequests(kompasFake).map((request) => request.params)).toEqual([
      expect.objectContaining({
        TOWNFROMINC: '1',
        STATEINC: '6',
        CHECKIN_BEG: QUERY.checkIn.from.replaceAll('-', ''),
        CHECKIN_END: QUERY.checkIn.to.replaceAll('-', ''),
        NIGHTS_FROM: '7',
        NIGHTS_TILL: '10',
        ADULT: '2',
        CHILD: '1',
        AGES: '5',
      }),
    ]);
    expect(priceRequests(crystalFake).map((request) => request.params)).toEqual([
      expect.objectContaining({ TOWNFROMINC: '7', STATEINC: '60' }),
    ]);
    expect(lines).toContainEqual({
      level: 'warn',
      fields: { currencies: ['RUB'] },
      message: 'no som rate for a currency of the offers: they are kept without a som price',
    });
  });

  it('stores the search with every offer, in the order of the results', async () => {
    const found = await results({ checkIn: { from: daysFromToday(31), to: daysFromToday(37) } });

    const [stored] = await db.select().from(searches).where(eq(searches.id, found.searchId));
    expect(stored).toMatchObject({
      partial: false,
      resultCount: 4,
      supplierResults: found.suppliers,
    });
    const rows = await db
      .select({ rank: offers.rank, hotel: offers.hotelName, raw: offers.raw })
      .from(offers)
      .where(eq(offers.searchId, found.searchId))
      .orderBy(offers.rank);
    expect(rows.map((row) => [row.rank, row.hotel])).toEqual([
      [1, 'Kompas Four'],
      [2, 'Crystal Four'],
      [3, 'Kompas Five'],
      [4, 'Crystal Roubles'],
    ]);
    // Stage 10, part 92: the fake writes the placement of the party (placementOf).
    expect(rows[0]!.raw).toMatchObject({ tour: 'Antalya for online', placement: '2+1(0-11,99)' });
    expect(lines.find((line) => line.message === 'search done')?.fields).toMatchObject({
      searchId: found.searchId,
      partial: false,
      offers: 4,
    });
  });

  it('gives the results of the same request again from the cache, without asking anybody', async () => {
    const query = { checkIn: { from: daysFromToday(32), to: daysFromToday(38) } };
    const cache = { 'search.cacheMinutes': 5 };
    const first = await results(query, cache);
    kompasFake.reset();
    crystalFake.reset();

    const again = await results(
      { ...query, departure: ' бишкек ', country: 'ТУРЦИЯ', childrenAges: [5] },
      cache,
    );

    expect(again).toEqual({ ...first, cached: true });
    expect(kompasFake.requests).toEqual([]);
    expect(crystalFake.requests).toEqual([]);
  });

  it('searches again when the cache is off', async () => {
    const query = { checkIn: { from: daysFromToday(33), to: daysFromToday(39) } };
    const first = await results(query, { 'search.cacheMinutes': 5 });

    const again = await results(query, { 'search.cacheMinutes': 0 });

    expect(again.searchId).not.toBe(first.searchId);
    expect(again.cached).toBe(false);
    expect(priceRequests(kompasFake)).toHaveLength(2);
  });

  describe('a name no supplier knows', () => {
    it('answers with the departure cities, asking nobody', async () => {
      expect(await search({ departure: 'Алматы' })).toEqual({
        kind: 'unknown',
        field: 'departure',
        values: ['Алматы'],
        // Each city once; Almaty of Kompas is inactive.
        options: ['Бишкек', 'Ош'],
      });
      expect(kompasFake.requests).toEqual([]);
      expect(crystalFake.requests).toEqual([]);
    });

    it('answers with the countries sold from the departure city', async () => {
      expect(await search({ departure: 'Osh', country: 'Египет' })).toEqual({
        kind: 'unknown',
        field: 'country',
        values: ['Египет'],
        // From Osh, Kompas sells Turkey only: its route to Egypt is inactive.
        options: ['Турция'],
      });
    });

    it('answers with the resorts of the country', async () => {
      expect(await search({ resorts: ['Кемер', 'Сиде'] })).toEqual({
        kind: 'unknown',
        field: 'resorts',
        values: ['Сиде'],
        options: ['Анталья', 'Кемер'],
      });
    });

    it('answers with the meal groups', async () => {
      expect(await search({ meals: ['BB'] })).toEqual({
        kind: 'unknown',
        field: 'meals',
        values: ['BB'],
        options: ['AI', 'UAI'],
      });
      expect(kompasFake.requests).toEqual([]);
    });
  });

  it('asks only the suppliers that sell the country from the city; the others told «no_route»', async () => {
    const found = await results({ country: 'Egypt' });

    // Stage 10, part 45: Crystal Bay is told, not asked — «туров нет» of the panel.
    expect(found.suppliers.map((status) => [status.supplier, status.skipReason])).toEqual([
      ['kompas', null],
      ['crystalbay', 'no_route'],
    ]);
    expect(found.partial).toBe(false);
    expect(priceRequests(kompasFake)[0]!.params).toMatchObject({ TOWNFROMINC: '1', STATEINC: '5' });
    expect(crystalFake.requests).toEqual([]);
  });

  it('takes a resort written in other letters by its key in Latin (stage 10, part 42: «Дубай Марина»)', async () => {
    // «Анталия»: the catalogs know «Анталья» and «Antalya» — no row has it as written.
    await results({ resorts: ['Анталия'] });

    expect(priceRequests(kompasFake)[0]!.params).toMatchObject({ TOWNS: '50' });
    expect(priceRequests(crystalFake)[0]!.params).toMatchObject({ TOWNS: '500' });
  });

  it('answers a resort of no key in Latin of the catalog as unknown, as before', async () => {
    expect(await search({ resorts: ['Белек'] })).toMatchObject({
      kind: 'unknown',
      field: 'resorts',
      values: ['Белек'],
    });
  });

  it('leaves out a supplier that has none of the resorts asked for', async () => {
    const found = await results({ resorts: ['Kemer'] });

    expect(found.partial).toBe(false);
    expect(found.suppliers[1]).toMatchObject({
      supplier: 'crystalbay',
      outcome: 'not_searched',
      requests: 0,
      skipReason: 'resorts',
    });
    expect(priceRequests(kompasFake)[0]!.params).toMatchObject({ TOWNS: '51' });
    expect(crystalFake.requests).toEqual([]);
  });

  it('asks for the meal groups by each supplier’s ids', async () => {
    await results({ meals: ['ai'] });

    expect(priceRequests(kompasFake)[0]!.params).toMatchObject({ MEALS: '126' });
    expect(priceRequests(crystalFake)[0]!.params).toMatchObject({ MEALS: '1' });
  });

  it('asks for the stars by the category groups of the catalog and keeps only those stars', async () => {
    const found = await results({ stars: [5] });

    expect(priceRequests(kompasFake)[0]!.params).toMatchObject({ STARS: '5' });
    // Crystal Bay has no five-star hotel in its catalog: asked without STARS, its answer checked.
    expect(priceRequests(crystalFake)[0]!.params).not.toHaveProperty('STARS');
    expect(found.offers.map((offer) => offer.hotel)).toEqual(['Kompas Five']);
  });

  it('drops the offers that cannot be sold and those over the budget', async () => {
    answer(kompasFake, [
      { hotelKey: '1', hotel: 'Stopped', price: 100, fields: { stopSale: '1' } },
      { hotelKey: '2', hotel: 'No rooms', price: 110, fields: { hotelAvailability: 'YNYY' } },
      {
        hotelKey: '3',
        hotel: 'No seats back',
        price: 120,
        fields: { freights: { econom: { in: 'Y', out: 'N' } } },
      },
      { hotelKey: '4', hotel: 'On request', price: 130, fields: { hotelAvailability: 'RRRR' } },
      { hotelKey: '5', hotel: 'Too dear', price: 2_000 },
    ]);

    // 70 000 som: Crystal Four (800 USD) is one som over it.
    const found = await results({ budget: { max: 69_999, currency: 'KGS' } });

    expect(found.offers.map((offer) => offer.hotel)).toEqual(['On request', 'Crystal Roubles']);
    expect(found.offers[0]!.hotelAvailability).toBe('request');
    expect(found.suppliers.map((status) => status.offers)).toEqual([1, 1]);
  });

  it('splits the dates into windows, as many as the limit of requests allows, two at a time at most', async () => {
    const from = daysFromToday(40);

    // The manager's search keeps its old bounds (stage 10, part 31): a larger setting of the slots
    // is for the AI's search by days.
    await results(
      { checkIn: { from, to: addDays(from, 14) } },
      { 'search.supplierConcurrency': 3 },
    );

    const windows = priceRequests(kompasFake).map((request) => [
      request.params['CHECKIN_BEG'],
      request.params['CHECKIN_END'],
    ]);
    const plain = (days: number) => addDays(from, days).replaceAll('-', '');
    expect(windows.sort()).toEqual([
      [plain(0), plain(7)],
      [plain(8), plain(14)],
    ]);
    expect(priceRequests(crystalFake)).toHaveLength(2);
  });

  it('gives a supplier no more windows than it takes requests at a time', async () => {
    const from = daysFromToday(60);

    await results({ checkIn: { from, to: addDays(from, 14) } });

    const windows = priceRequests(kompasFake).map((request) => [
      request.params['CHECKIN_BEG'],
      request.params['CHECKIN_END'],
    ]);
    const plain = (days: number) => addDays(from, days).replaceAll('-', '');
    // Two at a time: two windows of eight and seven days, none of them waiting for a slot.
    expect(windows.sort()).toEqual([
      [plain(0), plain(7)],
      [plain(8), plain(14)],
    ]);
  });

  it('marks the results partial when a supplier does not answer in time, and keeps the others', async () => {
    crystalFake.reply('SearchTour_PRICES', { delayMs: 1_500 });

    const found = await results({}, {}, 500);

    expect(found.partial).toBe(true);
    expect(found.suppliers[1]).toMatchObject({ outcome: 'failed', error: 'timeout', offers: 0 });
    expect(found.offers.map((offer) => offer.supplier)).toEqual(['kompas', 'kompas']);
  });

  it('tells a request that ran out of time in the queue for our own slots from a supplier that did not answer', async () => {
    // Kompas only, one request at a time, 1 s per request; each answer takes 600 ms. Two searches
    // at once: one is answered in time; the other waits 600 ms for the slot, so the supplier gets
    // only 400 ms of its second: the time ran out on our side, not the supplier's.
    const real = app.get(SuppliersService);
    const kompas = new SamoAdapter(
      new SamoTransport({
        supplierCode: 'kompas',
        credentials: { baseUrl: kompasFake.baseUrl, token: new Secret(KOMPAS_TOKEN) },
        logger: { debug: () => undefined, warn: () => undefined },
        limits: () => ({ ...SAMO_TRANSPORT_DEFAULTS, timeoutMs: 1_000, maxConcurrency: 1 }),
      }),
    );
    const onlyKompas = {
      searchable: async () =>
        (await real.list())
          .filter((supplier: SupplierState) => supplier.code === 'kompas')
          .map((supplier: SupplierState) => ({ supplier, adapter: kompas })),
    } as unknown as SuppliersService;
    kompasFake.reply('SearchTour_PRICES', (params) => ({
      ...pricesAnswer(params, KOMPAS_HOTELS),
      delayMs: 600,
    }));
    const settings = { 'search.supplierConcurrency': 1, 'search.maxRequestsPerSearch': 1 };
    const both = await Promise.all(
      [0, 1].map(() => serviceWith(settings, 5_000, onlyKompas).search(QUERY)),
    );
    for (const one of both) if (one.kind === 'results') searchIds.push(one.searchId);

    const statuses = both.map((one) => (one.kind === 'results' ? one.suppliers : []));
    expect(statuses).toContainEqual([
      expect.objectContaining({ supplier: 'kompas', outcome: 'ok', error: null, busy: false }),
    ]);
    expect(statuses).toContainEqual([
      expect.objectContaining({
        supplier: 'kompas',
        outcome: 'failed',
        error: 'timeout',
        busy: true,
      }),
    ]);
  });

  it('waits for the suppliers as long as the setting says when it has no deadline of its own (stage 10, part 40)', async () => {
    crystalFake.reply('SearchTour_PRICES', { delayMs: 1_500 });

    const response = await serviceWith({ 'search.deadlineSeconds': 1 }, null).search(QUERY);
    if (response.kind === 'results') searchIds.push(response.searchId);

    expect(response).toMatchObject({ kind: 'results', partial: true });
    expect(response.kind === 'results' ? response.suppliers[1] : undefined).toMatchObject({
      outcome: 'failed',
      error: 'timeout',
    });
  });

  it('tells in `search done` how many of its requests were sent once more, and answered so (stage 10, part 40)', async () => {
    const real = app.get(SuppliersService);
    const kompas = new SamoAdapter(
      new SamoTransport({
        supplierCode: 'kompas',
        credentials: { baseUrl: kompasFake.baseUrl, token: new Secret(KOMPAS_TOKEN) },
        logger: { debug: () => undefined, warn: () => undefined },
        limits: () => ({ ...SAMO_TRANSPORT_DEFAULTS, hedgeMs: 200 }),
      }),
    );
    const onlyKompas = {
      searchable: async () =>
        (await real.list())
          .filter((supplier: SupplierState) => supplier.code === 'kompas')
          .map((supplier: SupplierState) => ({ supplier, adapter: kompas })),
    } as unknown as SuppliersService;
    // The first request of prices stays silent (Crystal Bay, 2026-12-01); the same again answers.
    let asked = 0;
    kompasFake.reply('SearchTour_PRICES', (params) => ({
      ...pricesAnswer(params, KOMPAS_HOTELS),
      ...(asked++ === 0 ? { delayMs: 3_000 } : {}),
    }));

    const response = await serviceWith(
      { 'search.maxRequestsPerSearch': 1 },
      5_000,
      onlyKompas,
    ).search(QUERY);
    if (response.kind === 'results') searchIds.push(response.searchId);

    expect(response).toMatchObject({ kind: 'results', partial: false });
    expect(lines.find((line) => line.message === 'search done')?.fields).toMatchObject({
      hedges: 1,
      hedgesAnswered: 1,
    });
  });

  it('tells in `search done` the answers cut after their headers, apart from the repeats, and the new and kept connections (stage 10, part 44)', async () => {
    const real = app.get(SuppliersService);
    const kompas = new SamoAdapter(
      new SamoTransport({
        supplierCode: 'kompas',
        credentials: { baseUrl: kompasFake.baseUrl, token: new Secret(KOMPAS_TOKEN) },
        logger: { debug: () => undefined, warn: () => undefined },
        limits: () => ({ ...SAMO_TRANSPORT_DEFAULTS, stallMs: 200 }),
      }),
    );
    const onlyKompas = {
      searchable: async () =>
        (await real.list())
          .filter((supplier: SupplierState) => supplier.code === 'kompas')
          .map((supplier: SupplierState) => ({ supplier, adapter: kompas })),
    } as unknown as SuppliersService;
    // The first answer of prices stops after its headers (Crystal Bay, 2026-12-01); the same again
    // answers.
    let asked = 0;
    kompasFake.reply('SearchTour_PRICES', (params) => {
      const answer = pricesAnswer(params, KOMPAS_HOTELS);
      return asked++ === 0 ? { raw: JSON.stringify(answer.json), stallAfterBytes: 10 } : answer;
    });

    const response = await serviceWith(
      { 'search.maxRequestsPerSearch': 1 },
      5_000,
      onlyKompas,
    ).search(QUERY);
    if (response.kind === 'results') searchIds.push(response.searchId);

    expect(response).toMatchObject({ kind: 'results', partial: false });
    const done = lines.find((line) => line.message === 'search done')?.fields;
    expect(done).toMatchObject({ stalls: 1 });
    expect(done).not.toHaveProperty('hedges');
    const connections = done?.['connections'] as { new: number; reused: number };
    expect(connections.new).toBeGreaterThanOrEqual(2);
    expect(connections.new + connections.reused).toBe(kompasFake.requests.length);
  });

  it('never reuses partial results', async () => {
    const query = { checkIn: { from: daysFromToday(34), to: daysFromToday(40) } };
    const cache = { 'search.cacheMinutes': 5 };
    crystalFake.reply('SearchTour_PRICES', { status: 503, raw: 'Service Unavailable' });
    const first = await results(query, cache);

    const again = await results(query, cache);

    expect(first.partial).toBe(true);
    expect(again.searchId).not.toBe(first.searchId);
    expect(priceRequests(kompasFake)).toHaveLength(2);
  });

  it('leaves out a supplier that refuses our token', async () => {
    crystalFake.reply('SearchTour_PRICES', {
      status: 403,
      json: { error: 'apiKey provided, but invalid, blacklisted address (192.0.2.7)' },
    });

    const found = await results();

    expect(found.partial).toBe(true);
    expect(found.suppliers[1]).toMatchObject({ outcome: 'failed', error: 'auth' });
    expect(found.total).toBe(2);
  });

  it('takes a supplier with no prices as an answer, not a failure', async () => {
    crystalFake.reply('SearchTour_PRICES', { samoError: 2, message: 'цен не найдено' });

    const found = await results();

    expect(found.partial).toBe(false);
    expect(found.suppliers[1]).toMatchObject({ outcome: 'ok', offers: 0, error: null });
  });

  describe('a range a supplier refuses as too wide', () => {
    /** Kompas refuses more than `days` departure dates with SAMO error 101. */
    const refuseWiderThan = (days: number) =>
      kompasFake.reply('SearchTour_PRICES', (params) => {
        const from = params['CHECKIN_BEG']!;
        const to = params['CHECKIN_END']!;
        const span = (Date.parse(iso(to)) - Date.parse(iso(from))) / 86_400_000 + 1;
        return span > days
          ? { samoError: 101, message: 'уменьшите интервал дат' }
          : pricesAnswer(params, KOMPAS_HOTELS);
      });
    const iso = (plain: string) => `${plain.slice(0, 4)}-${plain.slice(4, 6)}-${plain.slice(6, 8)}`;

    it('is asked once more, narrower', async () => {
      refuseWiderThan(4);

      const found = await results();

      // Part of the dates and nights was not searched: partial, and so never reused by the cache.
      expect(found.partial).toBe(true);
      expect(found.suppliers[0]).toMatchObject({
        outcome: 'partial',
        requests: 2,
        narrowed: true,
        offers: 2,
        error: null,
      });
      expect(priceRequests(kompasFake).map((request) => request.params)).toEqual([
        expect.objectContaining({
          CHECKIN_END: QUERY.checkIn.to.replaceAll('-', ''),
          NIGHTS_TILL: '10',
        }),
        expect.objectContaining({
          CHECKIN_BEG: QUERY.checkIn.from.replaceAll('-', ''),
          CHECKIN_END: addDays(QUERY.checkIn.from, 3).replaceAll('-', ''),
          NIGHTS_FROM: '7',
          NIGHTS_TILL: '8',
        }),
      ]);
    });

    it('fails the supplier when the narrower range is refused too', async () => {
      refuseWiderThan(2);

      const found = await results();

      expect(found.partial).toBe(true);
      expect(found.suppliers[0]).toMatchObject({
        outcome: 'failed',
        requests: 2,
        error: 'narrow_range',
      });
      expect(priceRequests(kompasFake)).toHaveLength(2);
    });

    it('is not asked again when the limit of requests has no room left', async () => {
      refuseWiderThan(4);

      const found = await results({}, { 'search.maxRequestsPerSearch': 2 });

      expect(found.suppliers[0]).toMatchObject({ outcome: 'failed', requests: 1, narrowed: false });
      expect(priceRequests(kompasFake)).toHaveLength(1);
    });
  });

  it('asks only as many suppliers as the limit of requests allows', async () => {
    const found = await results({}, { 'search.maxRequestsPerSearch': 1 });

    expect(found.partial).toBe(true);
    expect(found.suppliers[1]).toMatchObject({
      supplier: 'crystalbay',
      outcome: 'not_searched',
      skipReason: 'request_cap',
    });
    expect(crystalFake.requests).toEqual([]);
  });

  it('refuses dates that have passed, asking nobody', async () => {
    const error = await serviceWith()
      .search({ ...QUERY, checkIn: { from: daysFromToday(-1), to: daysFromToday(3) } })
      .then(
        () => undefined,
        (reason: unknown) => reason,
      );

    expect(error).toBeInstanceOf(SearchQueryError);
    expect((error as SearchQueryError).issues).toEqual([
      { path: ['checkIn', 'from'], code: 'too_small', message: 'The first date has passed' },
    ]);
    expect(kompasFake.requests).toEqual([]);
  });

  it('refuses a first date more than 18 months ahead', async () => {
    const error = await serviceWith()
      .search({ ...QUERY, checkIn: { from: daysFromToday(549), to: daysFromToday(550) } })
      .then(
        () => undefined,
        (reason: unknown) => reason,
      );

    expect((error as SearchQueryError).issues).toEqual([
      {
        path: ['checkIn', 'from'],
        code: 'too_big',
        message: 'The first date is more than 18 months ahead',
      },
    ]);
    expect(kompasFake.requests).toEqual([]);
  });

  describe('when nobody can be searched', () => {
    const both = () => [ids.kompas, ids.crystalbay];

    it('says so when no supplier is switched on, instead of calling the city unknown', async () => {
      await db.update(suppliers).set({ enabled: false }).where(inArray(suppliers.id, both()));
      try {
        expect(await search()).toEqual({ kind: 'unavailable', reason: 'no_suppliers' });
      } finally {
        await db.update(suppliers).set({ enabled: true }).where(inArray(suppliers.id, both()));
      }
      expect(kompasFake.requests).toEqual([]);
    });

    it('says so when the catalogs have no departure city yet', async () => {
      await db
        .update(supplierDepartures)
        .set({ active: false })
        .where(inArray(supplierDepartures.supplierId, both()));
      try {
        expect(await search()).toEqual({ kind: 'unavailable', reason: 'no_catalog' });
      } finally {
        await seedSearchCatalog(db, ids);
      }
    });
  });

  it('pages the stored offers, and finds no page of an unknown search', async () => {
    const found = await results({ checkIn: { from: daysFromToday(35), to: daysFromToday(41) } });
    const service = serviceWith();

    expect(await service.offersPage(found.searchId, 1)).toEqual({
      searchId: found.searchId,
      page: 1,
      pageSize: 50,
      total: 4,
      offers: found.offers,
    });
    expect((await service.offersPage(found.searchId, 2))?.offers).toEqual([]);
    expect(await service.offersPage('0199a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b', 1)).toBeUndefined();
  });

  it('gives the AI one offer of a hotel — its cheapest room with a window — by price, with why each is in its list (stage 9, part 3)', async () => {
    answer(kompasFake, [
      { hotelKey: '1001', hotel: 'Kompas Five', price: 900, fields: { id: '0x5a' } },
      {
        hotelKey: '1001',
        hotel: 'Kompas Five',
        price: 650,
        fields: { id: '0x5b', room: 'Standard NO WINDOW' },
      },
      { hotelKey: '1002', hotel: 'Kompas Four', price: 500, fields: { id: '0x4a' } },
    ]);

    const found = await serviceWith().search(
      { ...QUERY, checkIn: { from: daysFromToday(44), to: daysFromToday(50) } },
      { forAi: true, pageSize: 5 },
    );

    if (found.kind !== 'results') throw new Error(`expected results, got ${found.kind}`);
    searchIds.push(found.searchId);
    expect(found.offers.map((offer) => [offer.hotel, offer.price])).toEqual([
      ['Kompas Four', 500],
      ['Crystal Four', 800],
      ['Kompas Five', 900],
      // No som rate: after every offer that has a som price, as in the search.
      ['Crystal Roubles', 60_000],
    ]);
    expect(found.picks).toEqual(
      Object.fromEntries(found.offers.map((offer, at) => [offer.id, at < 2 ? 'cheapest' : 'more'])),
    );
    // The panel's search has every offer, and no picks.
    const panel = await results({ checkIn: { from: daysFromToday(44), to: daysFromToday(50) } });
    expect(panel.picks).toBeUndefined();
  });

  it('gives the agency hotels their places, and leaves out one for adults only with a child (stage 10, part 1)', async () => {
    await db.insert(priorityHotels).values([
      { country: 'Турция', name: 'Kompas Five', first: true, segment: 'premium', note: 'тест' },
      { country: 'Турция', name: 'Kompas Four', adultsOnlyFrom: 18 },
    ]);
    try {
      answer(kompasFake, [
        { hotelKey: '1009', hotel: 'Kompas Cheap', price: 300, fields: { id: '0x9a' } },
        { hotelKey: '1001', hotel: 'Kompas Five', price: 900, fields: { id: '0x5a' } },
        { hotelKey: '1002', hotel: 'Kompas Four', price: 500, fields: { id: '0x4a' } },
      ]);

      const found = await serviceWith().search(
        { ...QUERY, checkIn: { from: daysFromToday(45), to: daysFromToday(51) } },
        { forAi: true, pageSize: 5 },
      );

      if (found.kind !== 'results') throw new Error(`expected results, got ${found.kind}`);
      searchIds.push(found.searchId);
      // The party has a child of 5: Kompas Four takes adults from 18.
      expect(found.offers.map((offer) => [offer.hotel, found.picks?.[offer.id]])).toEqual([
        ['Kompas Cheap', 'cheapest'],
        ['Crystal Four', 'cheapest'],
        ['Kompas Five', 'agency_pick'],
        ['Crystal Roubles', 'more'],
      ]);
      const five = found.offers.find((offer) => offer.hotel === 'Kompas Five')!;
      expect(found.agencyNotes).toEqual({
        [five.id]: 'турфирма советует в первую очередь; премиум; тест',
      });
      // The panel's search has no notes.
      const panel = await results({ checkIn: { from: daysFromToday(45), to: daysFromToday(51) } });
      expect(panel.agencyNotes).toBeUndefined();
      // Every hotel of the search the agency's list knows (stage 10, part 40: the rooms of a
      // company): advised first, and for adults only — not with a child of 5, with no child.
      const marks = async (youngest: number | null) =>
        [...(await serviceWith().agencyHotels(found.searchId, youngest)).values()]
          .map((hit) => [hit.mark, hit.pick])
          .sort();
      expect(await marks(5)).toEqual([
        ['first', true],
        ['listed', false],
      ]);
      expect(await marks(null)).toEqual([
        ['first', true],
        ['listed', true],
      ]);
    } finally {
      await db
        .delete(priorityHotels)
        .where(inArray(priorityHotels.name, ['Kompas Five', 'Kompas Four']));
    }
  });

  it('lists as before when the agency hotels cannot be read (stage 10, part 1)', async () => {
    answer(kompasFake, [
      { hotelKey: '1001', hotel: 'Kompas Five', price: 900, fields: { id: '0x5a' } },
      { hotelKey: '1002', hotel: 'Kompas Four', price: 500, fields: { id: '0x4a' } },
    ]);
    const broken = { marksFor: () => Promise.reject(new Error('the database is down')) };

    const found = await serviceWith({}, 5_000, app.get(SuppliersService), broken).search(
      { ...QUERY, checkIn: { from: daysFromToday(47), to: daysFromToday(53) } },
      { forAi: true, pageSize: 5 },
    );

    if (found.kind !== 'results') throw new Error(`expected results, got ${found.kind}`);
    searchIds.push(found.searchId);
    expect(found.offers.map((offer) => [offer.hotel, found.picks?.[offer.id]])).toEqual([
      ['Kompas Four', 'cheapest'],
      ['Crystal Four', 'cheapest'],
      ['Kompas Five', 'more'],
      ['Crystal Roubles', 'more'],
    ]);
    expect(found.agencyNotes).toBeUndefined();
  });

  it('gives the agency place to the hotel closer to the beach, the list by price as ever; none known — as before (stage 10, part 7)', async () => {
    await db.insert(priorityHotels).values([
      { country: 'Турция', name: 'Kompas Five' },
      { country: 'Турция', name: 'Kompas Four' },
    ]);
    const searchFrom = async (day: number) => {
      const found = await serviceWith({ 'search.priorityPlaces': 1 }).search(
        { ...QUERY, checkIn: { from: daysFromToday(day), to: daysFromToday(day + 6) } },
        { forAi: true, pageSize: 2 },
      );
      if (found.kind !== 'results') throw new Error(`expected results, got ${found.kind}`);
      searchIds.push(found.searchId);
      return found;
    };
    try {
      answer(kompasFake, [
        { hotelKey: '1009', hotel: 'Kompas Cheap', price: 300, fields: { id: '0x9a' } },
        { hotelKey: '1001', hotel: 'Kompas Five', price: 900, fields: { id: '0x5a' } },
        { hotelKey: '1002', hotel: 'Kompas Four', price: 500, fields: { id: '0x4a' } },
      ]);

      // No line known: the cheaper hotel of the agency takes its one place, as before.
      const unknown = await searchFrom(55);
      expect(unknown.offers.map((offer) => [offer.hotel, unknown.picks?.[offer.id]])).toEqual([
        ['Kompas Cheap', 'cheapest'],
        ['Kompas Four', 'agency_pick'],
      ]);
      expect(unknown).not.toHaveProperty('beachLines');

      await db
        .update(priorityHotels)
        .set({ beachLine: 1 })
        .where(eq(priorityHotels.name, 'Kompas Five'));
      const known = await searchFrom(58);
      expect(known.offers.map((offer) => [offer.hotel, known.picks?.[offer.id]])).toEqual([
        ['Kompas Cheap', 'cheapest'],
        ['Kompas Five', 'agency_pick'],
      ]);
      const five = known.offers.find((offer) => offer.hotel === 'Kompas Five')!;
      expect(known.beachLines).toEqual({ [five.id]: 1 });

      // Stage 10, part 52: Booking.com says Kompas Four is on the beach and Kompas Five is not —
      // its word goes before the agency's line: Kompas Four takes the place.
      const hotels = await db
        .selectDistinct({
          supplierId: offers.supplierId,
          externalId: offers.hotelExternalId,
          name: offers.hotelName,
        })
        .from(offers)
        .where(inArray(offers.hotelName, ['Kompas Five', 'Kompas Four']));
      const rows: string[] = [];
      for (const hotel of hotels) {
        const page = `https://www.booking.com/hotel/tr/${hotel.name.toLowerCase().replace(' ', '-')}.html`;
        const [row] = await db
          .insert(hotelLinks)
          .values({
            supplierId: hotel.supplierId,
            externalId: hotel.externalId,
            bookingStatus: 'found',
            bookingUrl: page,
          })
          .onConflictDoUpdate({
            target: [hotelLinks.supplierId, hotelLinks.externalId],
            set: { bookingStatus: 'found', bookingUrl: page },
          })
          .returning({ id: hotelLinks.id });
        rows.push(row!.id);
        await db.insert(hotelFacts).values({
          hotelLinkId: row!.id,
          source: 'booking',
          status: 'found',
          pageUrl: page,
          facts: {
            beachfront: hotel.name === 'Kompas Four',
            beach: hotel.name === 'Kompas Four' ? null : '450 m',
            center: null,
            airport: null,
            nearby: [],
            amenities: [],
            rooms: [],
            built: null,
          },
          seen: { results: [], evidence: [] },
          readAt: new Date(),
        });
      }
      const booked = await searchFrom(61);
      expect(booked.offers.map((offer) => [offer.hotel, booked.picks?.[offer.id]])).toEqual([
        ['Kompas Cheap', 'cheapest'],
        ['Kompas Four', 'agency_pick'],
      ]);
      // The rows and their facts go: the later tests know nothing of Booking.com.
      await db.delete(hotelLinks).where(inArray(hotelLinks.id, rows));
    } finally {
      await db
        .delete(priorityHotels)
        .where(inArray(priorityHotels.name, ['Kompas Five', 'Kompas Four']));
    }
  });

  it('gives the candidates of the list the model chooses, those required and the code’s list among them; a choice is a list of its own (stage 9, part 7)', async () => {
    answer(kompasFake, [
      { hotelKey: '1009', hotel: 'Kompas Cheap', price: 300, fields: { id: '0x9a' } },
      { hotelKey: '1001', hotel: 'Kompas Five', price: 900, fields: { id: '0x5a' } },
      { hotelKey: '1002', hotel: 'Kompas Four', price: 500, fields: { id: '0x4a' } },
    ]);
    const service = serviceWith({ 'search.studyHotels': 12 });
    const query = {
      ...QUERY,
      childrenAges: [],
      checkIn: { from: daysFromToday(67), to: daysFromToday(73) },
    };

    const found = await service.search(query, { forAi: true, pageSize: 3, candidates: true });

    if (found.kind !== 'results') throw new Error(`expected results, got ${found.kind}`);
    searchIds.push(found.searchId);
    const pool = found.candidates!;
    expect(pool.offers.map((offer) => [offer.hotelName, offer.price])).toEqual([
      ['Kompas Cheap', 300],
      ['Kompas Four', 500],
      ['Crystal Four', 800],
      ['Kompas Five', 900],
      ['Crystal Roubles', 60_000],
    ]);
    // The code's list is that of before, among the candidates; the cheapest stays whatever is chosen.
    expect(found.offers.map((offer) => offer.hotel)).toEqual([
      'Kompas Cheap',
      'Kompas Four',
      'Crystal Four',
    ]);
    expect(pool.list).toEqual(found.offers.map((offer) => offer.id));
    expect(pool.required).toEqual({ [pool.offers[0]!.id]: 'cheapest' });
    expect(pool.putBack).toEqual({});
    expect(Object.keys(found.picks ?? {}).sort()).toEqual(
      pool.offers.map((offer) => offer.id).sort(),
    );
    expect(
      pool.offers.every(
        (offer) => offer.hotelLink === null || offer.hotelLink.startsWith('https://'),
      ),
    ).toBe(true);

    // The code's list of the search is its own offers, as they are.
    const byId = (id: string) => pool.offers.find((offer) => offer.id === id)!;
    const code = await service.aiList(found.searchId, pool.list.map(byId), { own: false });
    expect(code.map((offer) => offer.id)).toEqual(pool.list);
    // The model's choice: the same tours under new ids, in a search of their own, in this order.
    const chosen = [pool.offers[0]!, pool.offers[3]!, pool.offers[4]!];
    const own = await service.aiList(found.searchId, chosen, { own: true });
    searchIds.push(own[0]!.searchId);
    expect(own.map((offer) => [offer.hotelName, offer.price])).toEqual(
      chosen.map((offer) => [offer.hotelName, offer.price]),
    );
    expect(new Set(own.map((offer) => offer.searchId)).size).toBe(1);
    expect(own[0]!.searchId).not.toBe(found.searchId);
    expect(own.some((offer) => chosen.some((one) => one.id === offer.id))).toBe(false);

    // Without the option the AI's search is that of before.
    const plain = await service.search(query, { forAi: true, pageSize: 3 });
    if (plain.kind !== 'results') throw new Error(`expected results, got ${plain.kind}`);
    searchIds.push(plain.searchId);
    expect(plain.candidates).toBeUndefined();
    expect(plain.offers.map((offer) => offer.hotel)).toEqual(
      found.offers.map((offer) => offer.hotel),
    );
  });

  describe('the hotels of a family’s list, studied whole (stage 9, part 6)', () => {
    /** The hotels each study was asked for, and the conversation. */
    const asked: string[][] = [];
    /** How long each study was told to keep the variants (stage 10, part 49). */
    const kept: (number | undefined)[] = [];
    /** The study: Kompas Four has a family room 60 USD dearer than its offer; no other answers. */
    const study: Pick<OfferStudy, 'study'> = {
      study: (offers, _parent, options = {}) => {
        asked.push(offers.map((offer) => offer.hotelName).sort());
        kept.push(options.reuseMinutes);
        const four = offers.find((offer) => offer.hotelName === 'Kompas Four');
        if (four === undefined) return Promise.resolve(new Map());
        const family = {
          ...four,
          id: randomUUID(),
          searchId: randomUUID(),
          room: 'FAMILY ROOM',
          price: 560,
          priceKgs: four.fxRate === null ? null : 560 * four.fxRate,
          raw: { ...four.raw, placement: 'TRPL' },
        };
        return Promise.resolve(new Map([[four.id, [four, family]]]));
      },
    };
    const familyHotels: ScriptedPrice[] = [
      { hotelKey: '1001', hotel: 'Kompas Five', price: 900, fields: { id: '0x5a' } },
      {
        hotelKey: '1002',
        hotel: 'Kompas Four',
        price: 500,
        fields: { id: '0x4a', htPlace: '2+1(0-9,99)NO E-BED' },
      },
    ];
    /** The searches the offers of a list belong to. */
    const searchesOf = async (found: SearchResults): Promise<Set<string>> => {
      const stored = await Promise.all(
        found.offers.map((offer) => app.get(SearchStore).findOffer(offer.id)),
      );
      return new Set(stored.map((offer) => offer!.searchId));
    };

    it('lists the variant that gives the child a bed when the customer asks it, with why and the cheaper one, as one list of its own', async () => {
      answer(kompasFake, familyHotels);

      // Stage 10, part 92: «чтобы у ребёнка была своя кровать» — `each_own`; without it a child of
      // two adults may sleep with them, and the cheaper room is listed (the next test).
      const found = await serviceWith(
        { 'search.studyHotels': 12, 'search.studyCacheMinutes': 30 },
        5_000,
        app.get(SuppliersService),
        app.get(PriorityHotels),
        study,
      ).search(
        { ...QUERY, checkIn: { from: daysFromToday(57), to: daysFromToday(63) } },
        { forAi: true, pageSize: 5, childPlaces: 'each_own' },
      );

      if (found.kind !== 'results') throw new Error(`expected results, got ${found.kind}`);
      searchIds.push(found.searchId);
      const lists = await searchesOf(found);
      searchIds.push(...lists);
      expect(asked.at(-1)).toEqual([
        'Crystal Four',
        'Crystal Roubles',
        'Kompas Five',
        'Kompas Four',
      ]);
      // Stage 10, part 49: the variants kept 30 minutes; the hotels of the shortlist studied and listed.
      expect(kept.at(-1)).toBe(30);
      expect(lines).toContainEqual({
        level: 'info',
        fields: {
          searchId: found.searchId,
          shortlist: 4,
          studied: 1,
          listed: 4,
          listedStudied: 1,
          deepest: 4,
        },
        message: 'ai list studied',
      });
      expect(found.offers.map((offer) => [offer.hotel, offer.room, offer.price])).toEqual([
        ['Kompas Four', 'FAMILY ROOM', 560],
        ['Crystal Four', 'STD ROOM', 800],
        ['Kompas Five', 'STD ROOM', 900],
        ['Crystal Roubles', 'STD ROOM', 60_000],
      ]);
      // One list: the offers of one search of their own, not of the search that found them.
      expect(lists.size).toBe(1);
      expect(lists.has(found.searchId)).toBe(false);
      expect(found.offers.map((offer) => found.picks?.[offer.id])).toEqual([
        'cheapest',
        'more',
        'more',
        'more',
      ]);
      expect(found.choices).toEqual({
        [found.offers[0]!.id]: {
          why: ['child_bed'],
          childBed: 'yes',
          minuses: [],
          cheaper: {
            room: 'STD ROOM',
            placement: '2+1(0-9,99)NO E-BED',
            meal: 'UAI',
            price: 500,
            currency: 'USD',
            priceKgs: 43_750,
          },
          variants: 2,
        },
      });
    });

    it('lists the cheapest variant that holds two adults and a child: the child with the parents (stage 10, part 92)', async () => {
      answer(kompasFake, familyHotels);

      const found = await serviceWith(
        { 'search.studyHotels': 12 },
        5_000,
        app.get(SuppliersService),
        app.get(PriorityHotels),
        study,
      ).search(
        { ...QUERY, checkIn: { from: daysFromToday(58), to: daysFromToday(64) } },
        { forAi: true, pageSize: 5 },
      );

      if (found.kind !== 'results') throw new Error(`expected results, got ${found.kind}`);
      searchIds.push(found.searchId);
      searchIds.push(...(await searchesOf(found)));
      expect(found.offers.map((offer) => [offer.hotel, offer.room, offer.price])).toEqual([
        ['Kompas Four', 'STD ROOM', 500],
        ['Crystal Four', 'STD ROOM', 800],
        ['Kompas Five', 'STD ROOM', 900],
        ['Crystal Roubles', 'STD ROOM', 60_000],
      ]);
      expect(found.choices?.[found.offers[0]!.id]).toMatchObject({
        why: [],
        childBed: 'no',
        minuses: ['no_child_bed'],
        cheaper: null,
      });
      expect(found.noFitting).toBeUndefined();
    });

    it('lists no room of two children without a place, nor a hotel that has none other; none at all is told (stage 10, part 92)', async () => {
      // The dialogue of 2026-12-10 (Phu Quoc, 2 + children of 2 and 5): `2+2(0-3,99)(4-11,99) No EXB`.
      const noExb = '2+2(0-3,99)(4-11,99) No EXB';
      answer(kompasFake, [
        { hotelKey: '1001', hotel: 'Kompas Five', price: 900, fields: { htPlace: noExb } },
        { hotelKey: '1002', hotel: 'Kompas Four', price: 500, fields: { htPlace: noExb } },
      ]);
      answer(crystalFake, [
        { hotelKey: '2001', hotel: 'Crystal Four', price: 800, fields: { htPlace: noExb } },
      ]);
      // Kompas Four has a room of one extra bed, dearer.
      const exb: Pick<OfferStudy, 'study'> = {
        study: (offers) => {
          const four = offers.find((offer) => offer.hotelName === 'Kompas Four');
          if (four === undefined) return Promise.resolve(new Map());
          const bed = {
            ...four,
            id: randomUUID(),
            searchId: randomUUID(),
            room: 'SUPERIOR ROOM',
            price: 650,
            priceKgs: four.fxRate === null ? null : 650 * four.fxRate,
            raw: { ...four.raw, placement: '2+2(0-3,99)(4-11,99) 1 EXB' },
          };
          return Promise.resolve(new Map([[four.id, [four, bed]]]));
        },
      };
      const service = serviceWith(
        { 'search.studyHotels': 12 },
        5_000,
        app.get(SuppliersService),
        app.get(PriorityHotels),
        exb,
      );
      const family = {
        ...QUERY,
        childrenAges: [2, 5],
        checkIn: { from: daysFromToday(59), to: daysFromToday(65) },
      };

      const found = await service.search(family, { forAi: true, pageSize: 5 });

      if (found.kind !== 'results') throw new Error(`expected results, got ${found.kind}`);
      searchIds.push(found.searchId);
      searchIds.push(...(await searchesOf(found)));
      expect(found.offers.map((offer) => [offer.hotel, offer.room, offer.price])).toEqual([
        ['Kompas Four', 'SUPERIOR ROOM', 650],
      ]);
      expect(found.noFitting).toBeUndefined();

      // Without the room of the extra bed: no hotel holds the party — told, nothing listed.
      const none = await serviceWith(
        { 'search.studyHotels': 12 },
        5_000,
        app.get(SuppliersService),
        app.get(PriorityHotels),
        { study: () => Promise.resolve(new Map()) },
      ).search(
        { ...family, checkIn: { from: daysFromToday(69), to: daysFromToday(75) } },
        { forAi: true, pageSize: 5 },
      );
      if (none.kind !== 'results') throw new Error(`expected results, got ${none.kind}`);
      searchIds.push(none.searchId);
      expect(none.offers).toEqual([]);
      expect(none.noFitting).toEqual({ hotels: 3 });
      // The study reads each hotel's variants, all `No EXB` (the live case): told too.
      const studiedNone = await serviceWith(
        { 'search.studyHotels': 12 },
        5_000,
        app.get(SuppliersService),
        app.get(PriorityHotels),
        {
          study: (offers) => Promise.resolve(new Map(offers.map((offer) => [offer.id, [offer]]))),
        },
      ).search(
        { ...family, checkIn: { from: daysFromToday(69), to: daysFromToday(75) } },
        { forAi: true, pageSize: 5 },
      );
      if (studiedNone.kind !== 'results') {
        throw new Error(`expected results, got ${studiedNone.kind}`);
      }
      searchIds.push(studiedNone.searchId);
      expect(studiedNone.offers).toEqual([]);
      expect(studiedNone.noFitting).toEqual({ hotels: 3 });
      // The customer asked for cheaper without extra beds: the rooms the supplier sells are listed.
      const without = await service.search(
        { ...family, checkIn: { from: daysFromToday(69), to: daysFromToday(75) } },
        { forAi: true, pageSize: 5, childPlaces: 'without_ok' },
      );
      if (without.kind !== 'results') throw new Error(`expected results, got ${without.kind}`);
      searchIds.push(...(await searchesOf(without)));
      expect(without.offers.map((offer) => [offer.hotel, offer.price])).toEqual([
        ['Kompas Four', 500],
        ['Crystal Four', 800],
        ['Kompas Five', 900],
      ]);
    });

    it('lists the cheapest variant that suits a party of four with one child: no family room as a second candidate (stage 10, part 65)', async () => {
      answer(kompasFake, familyHotels);
      const roomy: Pick<OfferStudy, 'study'> = {
        study: (offers) => {
          const five = offers.find((offer) => offer.hotelName === 'Kompas Five');
          if (five === undefined) return Promise.resolve(new Map());
          const family = {
            ...five,
            id: randomUUID(),
            searchId: randomUUID(),
            room: 'FAMILY ROOM',
            price: 950,
            priceKgs: five.fxRate === null ? null : 950 * five.fxRate,
          };
          return Promise.resolve(new Map([[five.id, [five, family]]]));
        },
      };

      const found = await serviceWith(
        { 'search.studyHotels': 12 },
        5_000,
        app.get(SuppliersService),
        app.get(PriorityHotels),
        roomy,
      ).search(
        {
          ...QUERY,
          adults: 3,
          childrenAges: [7],
          checkIn: { from: daysFromToday(60), to: daysFromToday(66) },
        },
        { forAi: true, pageSize: 3 },
      );

      if (found.kind !== 'results') throw new Error(`expected results, got ${found.kind}`);
      searchIds.push(found.searchId);
      searchIds.push(...(await searchesOf(found)));
      expect(
        found.offers.map((offer) => [offer.hotel, offer.room, found.picks?.[offer.id]]),
      ).toEqual([
        // Stage 10, part 92: Kompas Four's `2+1(0-9,99)NO E-BED` has two places of adults — no
        // room for three adults; the hotel, not studied, is not listed.
        ['Crystal Four', 'STD ROOM', 'cheapest'],
        // The owner, 2026-12-08: «надо выбирать самый дешевый из подходящих номеров» — the family
        // room of 950 is not listed over the room of 900 that suits.
        ['Kompas Five', 'STD ROOM', 'more'],
        ['Crystal Roubles', 'STD ROOM', 'more'],
      ]);
    });

    it('studies nothing and picks no list for a caller that reads the offers itself (stage 10, part 49: compare_departures)', async () => {
      answer(kompasFake, familyHotels);
      const before = asked.length;

      const found = await serviceWith(
        { 'search.studyHotels': 12 },
        5_000,
        app.get(SuppliersService),
        app.get(PriorityHotels),
        study,
      ).search(
        { ...QUERY, checkIn: { from: daysFromToday(66), to: daysFromToday(72) } },
        { forAi: true, listless: true, pageSize: 5 },
      );

      if (found.kind !== 'results') throw new Error(`expected results, got ${found.kind}`);
      searchIds.push(found.searchId);
      expect(asked).toHaveLength(before);
      expect(found.total).toBeGreaterThan(0);
      expect(found.picks).toBeUndefined();
      expect(found.choices).toBeUndefined();
      expect(found).not.toHaveProperty('flights');
    });

    it('lists as the search found it when the study fails, and studies nothing for a couple', async () => {
      answer(kompasFake, familyHotels);
      const broken = { study: () => Promise.reject(new Error('the database is down')) };

      const failed = await serviceWith(
        { 'search.studyHotels': 12 },
        5_000,
        app.get(SuppliersService),
        app.get(PriorityHotels),
        broken,
      ).search(
        { ...QUERY, checkIn: { from: daysFromToday(58), to: daysFromToday(64) } },
        { forAi: true, pageSize: 5 },
      );

      if (failed.kind !== 'results') throw new Error(`expected results, got ${failed.kind}`);
      searchIds.push(failed.searchId);
      expect(failed.offers.map((offer) => [offer.hotel, offer.price])).toEqual([
        ['Kompas Four', 500],
        ['Crystal Four', 800],
        ['Kompas Five', 900],
        ['Crystal Roubles', 60_000],
      ]);
      expect(failed.choices).toBeUndefined();
      expect(await searchesOf(failed)).toEqual(new Set([failed.searchId]));
      expect(lines).toContainEqual({
        level: 'warn',
        fields: { err: expect.any(Error) as unknown },
        message: 'the hotels of the list were not studied: the list goes as found',
      });

      const before = asked.length;
      const couple = await serviceWith(
        { 'search.studyHotels': 12 },
        5_000,
        app.get(SuppliersService),
        app.get(PriorityHotels),
        study,
      ).search(
        { ...QUERY, childrenAges: [], checkIn: { from: daysFromToday(59), to: daysFromToday(65) } },
        { forAi: true, pageSize: 5 },
      );

      if (couple.kind !== 'results') throw new Error(`expected results, got ${couple.kind}`);
      searchIds.push(couple.searchId);
      expect(asked).toHaveLength(before);
      expect(couple.choices).toBeUndefined();
      expect(couple.offers.map((offer) => [offer.hotel, offer.price])).toEqual([
        ['Kompas Four', 500],
        ['Crystal Four', 800],
        ['Kompas Five', 900],
        ['Crystal Roubles', 60_000],
      ]);
    });

    it('gives the candidates of a family studied, its list stored when it is shown (stage 9, part 7)', async () => {
      answer(kompasFake, familyHotels);
      const service = serviceWith(
        { 'search.studyHotels': 12 },
        5_000,
        app.get(SuppliersService),
        app.get(PriorityHotels),
        study,
      );

      const found = await service.search(
        { ...QUERY, checkIn: { from: daysFromToday(68), to: daysFromToday(74) } },
        // A bed of its own asked (stage 10, part 92): the family room is the variant that holds it.
        { forAi: true, pageSize: 2, candidates: true, childPlaces: 'each_own' },
      );

      if (found.kind !== 'results') throw new Error(`expected results, got ${found.kind}`);
      searchIds.push(found.searchId);
      const pool = found.candidates!;
      expect(pool.offers.map((offer) => [offer.hotelName, offer.room])).toEqual([
        ['Kompas Four', 'FAMILY ROOM'],
        ['Crystal Four', 'STD ROOM'],
        ['Kompas Five', 'STD ROOM'],
        ['Crystal Roubles', 'STD ROOM'],
      ]);
      expect(pool.required).toEqual({ [pool.offers[0]!.id]: 'cheapest' });
      expect(found.choices?.[pool.offers[0]!.id]?.childBed).toBe('yes');
      // The variant studied is an offer of a search of its own: the list is stored when shown.
      const byId = (id: string) => pool.offers.find((offer) => offer.id === id)!;
      const shown = await service.aiList(found.searchId, pool.list.map(byId), { own: false });
      searchIds.push(shown[0]!.searchId);
      expect(shown.map((offer) => offer.room)).toEqual(['FAMILY ROOM', 'STD ROOM']);
      expect(new Set(shown.map((offer) => offer.searchId)).size).toBe(1);
      expect(shown[0]!.searchId).not.toBe(found.searchId);
    });
  });

  describe('a country spelled another way, of a supplier switched off (stage 9, part 3)', () => {
    // Kompas sells «Таиланд» from Osh; Crystal Bay — «Тайланд», as the customer writes it, from
    // Bishkek, but Crystal Bay is switched off (the case of Voyager on the server, 2026-11-13).
    beforeAll(async () => {
      await db.insert(supplierCountries).values([
        { supplierId: ids.kompas, externalId: '70', name: 'Таиланд', latinName: 'Thailand' },
        { supplierId: ids.crystalbay, externalId: '71', name: 'Тайланд' },
      ]);
      await db.insert(supplierRoutes).values([
        { supplierId: ids.kompas, departureExternalId: '2', countryExternalId: '70' },
        { supplierId: ids.crystalbay, departureExternalId: '7', countryExternalId: '71' },
      ]);
      await db.update(suppliers).set({ enabled: false }).where(eq(suppliers.id, ids.crystalbay));
    });
    afterAll(async () => {
      await db.update(suppliers).set({ enabled: true }).where(eq(suppliers.id, ids.crystalbay));
      await db
        .delete(supplierRoutes)
        .where(inArray(supplierRoutes.countryExternalId, ['70', '71']));
      await db.delete(supplierCountries).where(inArray(supplierCountries.externalId, ['70', '71']));
    });

    it('finds the country of a supplier switched on by its other spelling, never the one switched off', async () => {
      const service = serviceWith();

      expect(await service.departuresTo('Тайланд')).toEqual(['Ош']);
      expect(await service.departuresTo('таиланд')).toEqual(['Ош']);
      expect(await service.departuresTo('Марс')).toEqual([]);
      // From Bishkek only the supplier switched off sells it: not sold.
      expect(await search({ country: 'Тайланд' })).toMatchObject({
        kind: 'unknown',
        field: 'country',
      });
      expect(priceRequests(crystalFake)).toEqual([]);
      const fromOsh = await results({
        departure: 'Ош',
        country: 'Тайланд',
        checkIn: { from: daysFromToday(46), to: daysFromToday(52) },
      });
      expect(fromOsh.suppliers.map((one) => one.supplier)).toEqual(['kompas']);
      expect(priceRequests(kompasFake).map((request) => request.params)).toEqual([
        expect.objectContaining({ TOWNFROMINC: '2', STATEINC: '70' }),
      ]);
    });
  });

  describe('a direction passed as the country (stage 10, part 7)', () => {
    // Kompas names Hainan «о. Хайнань» — the region of Sanya; Crystal Bay has a Sanya of Malaysia.
    beforeAll(async () => {
      await db.insert(supplierCountries).values([
        { supplierId: ids.kompas, externalId: '80', name: 'Китай', latinName: 'China' },
        { supplierId: ids.crystalbay, externalId: '81', name: 'Малайзия' },
      ]);
      await db.insert(supplierResorts).values([
        {
          supplierId: ids.kompas,
          externalId: '8001',
          countryExternalId: '80',
          name: 'Санья',
          latinName: 'Sanya',
          regionName: 'о. Хайнань',
          regionLatinName: 'Hainan',
        },
        {
          supplierId: ids.crystalbay,
          externalId: '8101',
          countryExternalId: '81',
          name: 'Санья Бич',
        },
        // Towns whose names start as a country nobody sells (the final check): not that country.
        ...['Kubanskaya', 'Koreiz', 'Indian Ocean', 'Balikesir'].map((name, at) => ({
          supplierId: ids.kompas,
          externalId: `800${at + 2}`,
          countryExternalId: '80',
          name,
          latinName: name,
        })),
      ]);
    });
    afterAll(async () => {
      await db
        .delete(supplierResorts)
        .where(
          inArray(supplierResorts.externalId, ['8001', '8002', '8003', '8004', '8005', '8101']),
        );
      await db.delete(supplierCountries).where(inArray(supplierCountries.externalId, ['80', '81']));
    });

    it('finds the countries of a town or a region named so, none of a country’s own name', async () => {
      const service = serviceWith();

      expect(await service.countriesOfPlace('Хайнань')).toEqual(['Китай']);
      expect(await service.countriesOfPlace('Hainan')).toEqual(['Китай']);
      expect(await service.countriesOfPlace('Санья')).toEqual(['Китай', 'Малайзия']);
      expect(await service.countriesOfPlace('Анталья')).toEqual(['Турция']);
      expect(await service.countriesOfPlace('Китай')).toEqual([]);
      expect(await service.countriesOfPlace('турция')).toEqual([]);
      expect(await service.countriesOfPlace('Марс')).toEqual([]);
      for (const place of ['Куба', 'Корея', 'Южная Корея', 'Индия', 'Бали']) {
        expect(await service.countriesOfPlace(place)).toEqual([]);
      }
    });

    it('finds a place by the agency’s name of it too (stage 10, part 12: search.directionNames)', async () => {
      expect(await serviceWith().countriesOfPlace('Хайнаньдао')).toEqual([]);
      const named = serviceWith({ 'search.directionNames': { names: 'Hainan = Хайнаньдао' } });
      expect(await named.countriesOfPlace('Хайнаньдао')).toEqual(['Китай']);
      // A country of its own name stays none.
      expect(await named.countriesOfPlace('Китай')).toEqual([]);
    });
  });

  describe('a search of one hotel (stage 9, part 1)', () => {
    const samoDate = (date: string) => date.replaceAll('-', '');
    /** Kompas Five on three dates — the second date twice, dearer once — and Kompas Four once. */
    const datesOfFive = (params: Record<string, string>) => {
      const first = `${params['CHECKIN_BEG']!.slice(0, 4)}-${params['CHECKIN_BEG']!.slice(4, 6)}-${params['CHECKIN_BEG']!.slice(6, 8)}`;
      const on = (days: number) => samoDate(addDays(first, days));
      return pricesAnswer(params, [
        { hotelKey: '1001', hotel: 'Kompas Five', price: 900, fields: { id: '0x5a' } },
        {
          hotelKey: '1001',
          hotel: 'Kompas Five',
          price: 650,
          fields: { id: '0x5b', checkIn: on(2) },
        },
        {
          hotelKey: '1001',
          hotel: 'Kompas Five',
          price: 980,
          fields: { id: '0x5c', checkIn: on(2), room: 'Suite' },
        },
        {
          hotelKey: '1001',
          hotel: 'Kompas Five',
          price: 720,
          fields: { id: '0x5d', checkIn: on(4) },
        },
        { hotelKey: '1002', hotel: 'Kompas Four', price: 500, fields: { id: '0x4a' } },
      ]);
    };
    const hotelSearch = async (
      windows?: { from: string; to: string }[],
      checkIn = { from: daysFromToday(50), to: daysFromToday(56) },
    ) => {
      const response = await serviceWith().search(
        { ...QUERY, checkIn },
        {
          forAi: true,
          hotel: {
            key: `${ids.kompas}:1001`,
            at: [{ supplierId: ids.kompas, hotelExternalId: '1001' }],
            ...(windows === undefined ? {} : { windows }),
          },
        },
      );
      if (response.kind !== 'results') throw new Error(`expected results, got ${response.kind}`);
      searchIds.push(response.searchId);
      return response;
    };

    it('asks only the supplier that has the hotel, for it alone, and gives its cheapest offer of each date, by date', async () => {
      kompasFake.reply('SearchTour_PRICES', datesOfFive);

      const found = await hotelSearch();

      expect(priceRequests(crystalFake)).toEqual([]);
      expect(priceRequests(kompasFake).map((request) => request.params)).toEqual([
        expect.objectContaining({ HOTELS: '1001', PARTITION_PRICE: '160' }),
      ]);
      expect(found.suppliers.map((supplier) => supplier.supplier)).toEqual(['kompas']);
      expect(found.partial).toBe(false);
      // Kompas Four is another hotel: dropped. The second date's dearer offer is not on the page.
      expect(found.total).toBe(4);
      expect(found.offers.map((offer) => [offer.hotel, offer.checkIn, offer.price])).toEqual([
        ['Kompas Five', daysFromToday(50), 900],
        ['Kompas Five', daysFromToday(52), 650],
        ['Kompas Five', daysFromToday(54), 720],
      ]);
    });

    it('asks each window of dates it is given in one request, and keeps the cache of the plain search apart', async () => {
      kompasFake.reply('SearchTour_PRICES', datesOfFive);
      const after = { from: daysFromToday(60), to: daysFromToday(90) };
      const before = { from: daysFromToday(20), to: daysFromToday(28) };

      const found = await hotelSearch([after, before], { from: before.from, to: after.to });

      expect(
        priceRequests(kompasFake).map((request) => [
          request.params['CHECKIN_BEG'],
          request.params['CHECKIN_END'],
        ]),
      ).toEqual(
        expect.arrayContaining([
          [samoDate(after.from), samoDate(after.to)],
          [samoDate(before.from), samoDate(before.to)],
        ]),
      );
      expect(priceRequests(kompasFake)).toHaveLength(2);
      expect(found.offers.map((offer) => offer.checkIn)).toEqual([
        before.from,
        addDays(before.from, 2),
        addDays(before.from, 4),
        after.from,
        addDays(after.from, 2),
        addDays(after.from, 4),
      ]);

      // The cache on: the plain search of the same request is not the hotel's.
      kompasFake.reset();
      answer(kompasFake, KOMPAS_HOTELS);
      const plain = await serviceWith({ 'search.cacheMinutes': 30 }).search({
        ...QUERY,
        checkIn: { from: daysFromToday(50), to: daysFromToday(56) },
      });
      expect(plain.kind === 'results' && plain.cached).toBe(false);
      if (plain.kind === 'results') searchIds.push(plain.searchId);
    });
  });

  it('is what the application searches with, reading the settings', async () => {
    const response = await app
      .get(SearchService)
      .search({ ...QUERY, checkIn: { from: daysFromToday(42), to: daysFromToday(48) } });

    expect(response.kind).toBe('results');
    if (response.kind !== 'results') return;
    searchIds.push(response.searchId);
    // No som rates in the settings of this run: no som prices.
    expect(response.offers.map((offer) => offer.priceKgs)).toEqual([null, null, null, null]);
    expect(response.total).toBe(4);
  });
});
