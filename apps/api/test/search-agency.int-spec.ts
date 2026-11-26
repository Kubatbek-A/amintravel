import type { KgsRates, SearchQuery } from '@amin/contracts';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { inArray } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { Db } from '../src/db/client.js';
import { DATABASE } from '../src/db/database.module.js';
import { priorityHotels, searches, supplierHotels, suppliers } from '../src/db/schema.js';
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
import type { SettingsService } from '../src/settings/settings.service.js';
import { SuppliersService } from '../src/suppliers/suppliers.service.js';
import { createTestApp } from './support/create-test-app.js';
import { FakeSamoServer, type FakeSamoRequest } from './support/fake-samo-server.js';
import {
  clearSearchCatalog,
  daysFromToday,
  pricesAnswer,
  type ScriptedPrice,
  type SearchSuppliers,
  seedSearchCatalog,
} from './support/search-catalog.js';

const KOMPAS_TOKEN = 'fake-samo-token-agency-kompas';
const CRYSTAL_TOKEN = 'fake-samo-token-agency-crystal';

/** The settings a search reads, unless a test says otherwise; no cache. */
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
}
const DEFAULTS: SearchSettings = {
  'search.cacheMinutes': 0,
  'search.maxRequestsPerSearch': 6,
  'search.supplierConcurrency': 2,
  'search.priorityPlaces': 20,
  'search.studyHotels': 0,
  'search.windowDays': 7,
  'search.countrySuppliers': { main: '', countries: '' },
  'business.kgsRates': { USD: 87.5 },
};

/** The page of Kompas a window reads: the cheapest hotels, none of the agency's. */
const PAGE: ScriptedPrice[] = [
  { hotelKey: '1009', hotel: 'Kompas Cheap', price: 300 },
  { hotelKey: '1002', hotel: 'Kompas Four', price: 500 },
  { hotelKey: '1001', hotel: 'Kompas Five', price: 900 },
];
/** The agency's hotels at Kompas, dearer than its page; and a hotel nobody asked for. */
const DEAR: ScriptedPrice[] = [
  { hotelKey: '1050', hotel: 'Kompas Dear Palace', price: 2_500, star: '*****' },
  { hotelKey: '1051', hotel: 'Kompas Dear Kemer', price: 2_900, star: '*****' },
];
const STRAY: ScriptedPrice = { hotelKey: '1060', hotel: 'Kompas Stray', price: 100 };

/** Kompas: its page for a window; asked for hotels by id — those it has, and one not asked. */
const kompasPrices = (params: Record<string, string>) => {
  const asked = params['HOTELS']?.split(',');
  return pricesAnswer(
    params,
    asked === undefined ? PAGE : [...DEAR.filter((hotel) => asked.includes(hotel.hotelKey)), STRAY],
  );
};

/**
 * The hotels of the agency's list asked of a supplier apart (stage 10, part 2): the page a window
 * reads has the cheapest hotels, the agency's are dearer — the AI's search asks for them by id once
 * the window answered, and its list gives them their places.
 */
describe('the agency hotels asked apart', () => {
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

  const serviceWith = (settings: Partial<SearchSettings> = {}, deadlineMs = 5_000) => {
    const values: SearchSettings = { ...DEFAULTS, ...settings };
    const stub = {
      get: (key: keyof SearchSettings) => Promise.resolve(values[key]),
    } as unknown as Pick<SettingsService, 'get'>;
    return new SearchService(
      app.get(SuppliersService),
      app.get(SearchCatalog),
      app.get(SearchStore),
      stub,
      logger,
      deadlineMs,
      app.get(HotelMatches),
      app.get(KompasPages),
      app.get(HotelLinks),
      app.get(PriorityHotels),
      NO_STUDY,
    );
  };
  /** A request of its own dates for each test: the cache of one never answers another. */
  const queryOn = (days: number, more: Partial<SearchQuery> = {}): SearchQuery => ({
    departure: 'Бишкек',
    country: 'Турция',
    resorts: [],
    checkIn: { from: daysFromToday(days), to: daysFromToday(days + 6) },
    nights: { from: 7, to: 10 },
    adults: 2,
    childrenAges: [],
    meals: [],
    stars: [],
    ...more,
  });
  const samoOf = (day: string) => day.replaceAll('-', '');
  const search = async (
    query: SearchQuery,
    options: SearchOptions = { forAi: true, pageSize: 5 },
    settings: Partial<SearchSettings> = {},
  ): Promise<AiSearchResults> => {
    const found = await serviceWith(settings).search(query, options);
    if (found.kind !== 'results') throw new Error(`expected results, got ${found.kind}`);
    searchIds.push(found.searchId);
    return found;
  };
  const priceRequests = (fake: FakeSamoServer): FakeSamoRequest[] =>
    fake.requests.filter((request) => request.action === 'SearchTour_PRICES');
  const hotelsAsked = (fake: FakeSamoServer) =>
    priceRequests(fake).map((request) => request.params['HOTELS']);
  const listed = (found: AiSearchResults) =>
    found.offers.map((offer) => [offer.hotel, found.picks?.[offer.id]]);
  const answerAll = () => {
    kompasFake.reply('SearchTour_PRICES', kompasPrices);
    crystalFake.reply('SearchTour_PRICES', (params) => pricesAnswer(params, []));
  };
  const agencyLog = () => lines.find((line) => line.message === 'search done')?.fields['agency'];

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
    await db.insert(supplierHotels).values([
      {
        supplierId: ids.kompas,
        externalId: '1050',
        countryExternalId: '6',
        resortExternalId: '50',
        name: 'Kompas Dear Palace',
        stars: '*****',
        starGroupKeys: ['5'],
      },
      {
        supplierId: ids.kompas,
        externalId: '1051',
        countryExternalId: '6',
        resortExternalId: '51',
        name: 'Kompas Dear Kemer',
        stars: '*****',
        starGroupKeys: ['5'],
      },
    ]);
    await db.insert(priorityHotels).values([
      { country: 'Турция', name: 'Kompas Dear Palace', first: true, segment: 'premium' },
      { country: 'Турция', name: 'Kompas Dear Kemer' },
    ]);
    answerAll();
  });

  afterEach(() => {
    kompasFake.reset();
    crystalFake.reset();
    lines.length = 0;
    answerAll();
  });

  afterAll(async () => {
    await db
      .delete(priorityHotels)
      .where(inArray(priorityHotels.name, ['Kompas Dear Palace', 'Kompas Dear Kemer']));
    if (searchIds.length > 0) await db.delete(searches).where(inArray(searches.id, searchIds));
    await clearSearchCatalog(db, ids);
    await app.close();
    await kompasFake.close();
    await crystalFake.close();
  });

  it('asks the supplier for them by id once its window answered, and lists them in their places', async () => {
    const found = await search(queryOn(30));

    const requests = priceRequests(kompasFake).map((request) => request.params);
    expect(requests).toHaveLength(2);
    expect(requests[0]).not.toHaveProperty('HOTELS');
    // Those advised first first; the cheapest price of each hotel; the window's dates and party.
    expect(requests[1]).toMatchObject({
      HOTELS: '1050,1051',
      PARTITION_PRICE: '32',
      CHECKIN_BEG: requests[0]!['CHECKIN_BEG'],
      CHECKIN_END: requests[0]!['CHECKIN_END'],
      ADULT: '2',
    });
    // Crystal Bay has none of them: its window only.
    expect(hotelsAsked(crystalFake)).toEqual([undefined]);
    // The hotel not asked for is not kept.
    expect(found.total).toBe(5);
    expect(listed(found)).toEqual([
      ['Kompas Cheap', 'cheapest'],
      ['Kompas Four', 'cheapest'],
      ['Kompas Five', 'more'],
      ['Kompas Dear Palace', 'agency_pick'],
      ['Kompas Dear Kemer', 'agency_pick'],
    ]);
    expect(found.partial).toBe(false);
    expect(found.suppliers.find((one) => one.supplier === 'kompas')).toMatchObject({
      outcome: 'ok',
      requests: 2,
      offers: 5,
    });
    expect(found.cheapestOther).toBeUndefined();
    expect(agencyLog()).toEqual([{ supplier: 'kompas', requests: 1, offers: 2, failed: 0 }]);
  });

  it('gives them every place when there are as many, and tells the cheapest offer beside them', async () => {
    const two = await search(queryOn(38), { forAi: true, pageSize: 2 });

    expect(listed(two)).toEqual([
      ['Kompas Dear Palace', 'agency_pick'],
      ['Kompas Dear Kemer', 'agency_pick'],
    ]);
    expect(two.cheapestOther).toEqual({
      price: 300,
      currency: 'USD',
      priceKgs: 26_250,
      resort: 'Antalya',
    });
    // A list with a place of another reason has nothing to tell.
    const three = await search(queryOn(38), { forAi: true, pageSize: 3 });
    expect(listed(three)[0]).toEqual(['Kompas Cheap', 'cheapest']);
    expect(three.cheapestOther).toBeUndefined();
  });

  it('keeps the budget, the stars and the resorts asked: the agency hotels only within them', async () => {
    const budget = await search(queryOn(46, { budget: { max: 1_000, currency: 'USD' } }));
    expect(listed(budget).map(([hotel]) => hotel)).toEqual([
      'Kompas Cheap',
      'Kompas Four',
      'Kompas Five',
    ]);

    const stars = await search(queryOn(46, { stars: [4] }));
    expect(listed(stars).map(([hotel]) => hotel)).not.toContain('Kompas Dear Palace');

    kompasFake.reset();
    answerAll();
    await search(queryOn(46, { resorts: ['Кемер'] }));
    expect(hotelsAsked(kompasFake)).toEqual([undefined, '1051']);
  });

  it('lists as before when the request of the agency hotels fails, and the search is not partial', async () => {
    kompasFake.reply('SearchTour_PRICES', (params) =>
      params['HOTELS'] === undefined
        ? pricesAnswer(params, PAGE)
        : { status: 503, raw: 'Service Unavailable' },
    );

    const found = await search(queryOn(54));

    expect(priceRequests(kompasFake)).toHaveLength(2);
    expect(listed(found).map(([hotel]) => hotel)).toEqual([
      'Kompas Cheap',
      'Kompas Four',
      'Kompas Five',
    ]);
    expect(found.partial).toBe(false);
    expect(found.suppliers.find((one) => one.supplier === 'kompas')).toMatchObject({
      outcome: 'ok',
      error: null,
      requests: 2,
    });
    expect(agencyLog()).toEqual([{ supplier: 'kompas', requests: 1, offers: 0, failed: 1 }]);
  });

  it('asks nothing more when the limit of requests has no room left, or the window failed', async () => {
    await search(queryOn(62), { forAi: true, pageSize: 5 }, { 'search.maxRequestsPerSearch': 2 });
    expect(hotelsAsked(kompasFake)).toEqual([undefined]);

    kompasFake.reset();
    kompasFake.reply('SearchTour_PRICES', { status: 503, raw: 'Service Unavailable' });
    await search(queryOn(62));
    // The window is asked once more (stage 10, part 33), the agency's hotels never.
    expect(hotelsAsked(kompasFake)).toEqual([undefined, undefined]);
  });

  it('gives the agency hotels again from the cache, and keeps the cache of the panel’s search apart', async () => {
    const query = queryOn(70);
    const cache = { 'search.cacheMinutes': 30 };
    const first = await search(query, { forAi: true, pageSize: 5 }, cache);
    kompasFake.reset();
    answerAll();

    const again = await search(query, { forAi: true, pageSize: 5 }, cache);

    expect(again.cached).toBe(true);
    expect(again.searchId).toBe(first.searchId);
    expect(priceRequests(kompasFake)).toEqual([]);
    expect(listed(again)).toContainEqual(['Kompas Dear Palace', 'agency_pick']);
    const panel = await search(query, {}, cache);
    expect(panel.cached).toBe(false);
    expect(panel.offers.map((offer) => offer.hotel)).not.toContain('Kompas Dear Palace');
    expect(hotelsAsked(kompasFake)).toEqual([undefined]);
  });

  it('does not hold the list for a slow request of the agency hotels: a failure of its own, the search not partial', async () => {
    kompasFake.reply('SearchTour_PRICES', (params) =>
      params['HOTELS'] === undefined
        ? pricesAnswer(params, PAGE)
        : { ...pricesAnswer(params, DEAR), delayMs: 1_500 },
    );
    const started = performance.now();
    const found = await serviceWith({}, 2_000).search(queryOn(78), { forAi: true, pageSize: 5 });
    if (found.kind !== 'results') throw new Error('no results');
    searchIds.push(found.searchId);

    expect(performance.now() - started).toBeLessThan(1_500);
    expect(found.partial).toBe(false);
    expect(found.offers.map((offer) => offer.hotel)).not.toContain('Kompas Dear Palace');
    expect(agencyLog()).toEqual([{ supplier: 'kompas', requests: 1, offers: 0, failed: 1 }]);
  });

  it('looks into an empty search: the dates whose flight is full, the nearest with seats (stage 10, part 9)', async () => {
    const query = queryOn(120);
    const from = daysFromToday(113);
    // SAMO's dates: `YYYYMMDD`.
    const samo = (day: string) => day.replaceAll('-', '');
    kompasFake.reply('SearchTour_PRICES', (params) =>
      params['FREIGHT'] === '0'
        ? pricesAnswer(params, [
            {
              ...PAGE[0]!,
              fields: { freights: { econom: { in: 'N', out: 'N' } } },
            },
          ])
        : params['CHECKIN_BEG'] === samo(from) && params['PARTITION_PRICE'] === '128'
          ? pricesAnswer(params, PAGE)
          : pricesAnswer(params, []),
    );
    const found = await search(query);
    expect(found.total).toBe(0);
    const before = priceRequests(kompasFake).length;

    const look = await serviceWith().emptyLook(query, found.suppliers);

    expect(look.noSeats).toEqual([query.checkIn.from]);
    expect(look.nearest).toEqual([
      { checkIn: from, nights: 7, price: 300, currency: 'USD', priceKgs: 26_250 },
    ]);
    const asked = priceRequests(kompasFake)
      .slice(before)
      .map((request) => request.params);
    // One request with the full flights, the nearest window by date (the cheapest of each date,
    // `PARTITION_PRICE=128`) in ranges of 31 days at most — a week before to a month after: two.
    expect(asked).toHaveLength(3);
    expect(asked.find((params) => params['FREIGHT'] === '0')).toMatchObject({
      CHECKIN_BEG: samo(query.checkIn.from),
      CHECKIN_END: samo(query.checkIn.to),
      FILTER: '1',
    });
    const windows = asked.filter((params) => params['FREIGHT'] === '1');
    expect(windows.map((params) => [params['CHECKIN_BEG'], params['CHECKIN_END']])).toEqual([
      [samo(daysFromToday(126)), samo(daysFromToday(156))],
      [samo(from), samo(daysFromToday(125))],
    ]);
    expect(windows.every((params) => params['PARTITION_PRICE'] === '128')).toBe(true);
  });

  it('looks into the towns of the direction chosen only, and into nothing for a direction unknown (stage 10, part 9)', async () => {
    kompasFake.reply('SearchTour_PRICES', (params) => pricesAnswer(params, []));
    crystalFake.reply('SearchTour_PRICES', (params) => pricesAnswer(params, []));
    const query = queryOn(140);
    const found = await search(query);
    const before = priceRequests(kompasFake).length + priceRequests(crystalFake).length;

    await serviceWith().emptyLook(query, found.suppliers, { direction: 'Кемер' });
    const kemer = priceRequests(kompasFake)
      .slice(-3)
      .map((request) => request.params);
    const crystal = priceRequests(crystalFake).length;
    const none = await serviceWith().emptyLook(queryOn(150), found.suppliers, {
      direction: 'Мальдивы',
    });

    // Kompas only (Crystal Bay has no Kemer), all its requests of the town 51.
    expect(kemer.every((params) => params['TOWNS'] === '51')).toBe(true);
    expect(crystal).toBe(priceRequests(crystalFake).length);
    expect(priceRequests(kompasFake).length + crystal - before).toBe(3);
    expect(none).toEqual({ noSeats: [], nearest: [] });
  });

  it('asks nothing for an empty search beyond its limit of requests, and keeps what it found for the cache', async () => {
    const query = queryOn(130);
    kompasFake.reply('SearchTour_PRICES', (params) => pricesAnswer(params, []));
    const found = await search(query);
    const before = priceRequests(kompasFake).length + priceRequests(crystalFake).length;
    const asked = () =>
      priceRequests(kompasFake).length + priceRequests(crystalFake).length - before;

    // The search spent both of its requests: nothing is left.
    expect(
      await serviceWith({ 'search.maxRequestsPerSearch': 2 }).emptyLook(query, found.suppliers),
    ).toEqual({ noSeats: [], nearest: [] });
    expect(asked()).toBe(0);

    const cached = serviceWith({ 'search.cacheMinutes': 5 });
    await cached.emptyLook(query, found.suppliers);
    const first = asked();
    await cached.emptyLook(query, found.suppliers);
    expect(first).toBe(4);
    expect(asked()).toBe(first);
  });

  it('asks the near dates by date once per supplier: the window, the nights, the cheapest of each date with seats (stage 10, part 15)', async () => {
    const query = queryOn(160, {
      checkIn: { from: daysFromToday(160), to: daysFromToday(160) },
      nights: { from: 7, to: 7 },
    });
    const samo = (day: string) => day.replaceAll('-', '');
    const at = (days: number, price: number, more: Record<string, unknown> = {}) => ({
      hotelKey: '1009',
      hotel: 'Kompas Cheap',
      price,
      fields: { checkIn: samo(daysFromToday(days)), nights: '7', ...more },
    });
    kompasFake.reply('SearchTour_PRICES', (params) =>
      params['PARTITION_PRICE'] === '128'
        ? pricesAnswer(params, [
            at(157, 900),
            at(160, 1_200),
            at(161, 700, { freights: { econom: { in: 'N', out: 'N' } } }),
            at(162, 1_100),
          ])
        : pricesAnswer(params, PAGE),
    );
    const found = await search(query);
    const before = priceRequests(kompasFake).length + priceRequests(crystalFake).length;

    const rows = await serviceWith().nearDates(query, found.suppliers, {
      days: 3,
      nights: { from: 7, to: 7 },
    });

    // The flight of the 161st day has no seats: not a date to be told.
    expect(rows?.rows.map((one) => [one.checkIn, one.nights, one.price])).toEqual([
      [daysFromToday(157), 7, 900],
      [daysFromToday(160), 7, 1_200],
      [daysFromToday(162), 7, 1_100],
    ]);
    // One request of each supplier that answered.
    expect(priceRequests(kompasFake).length + priceRequests(crystalFake).length - before).toBe(2);
    const kompas = priceRequests(kompasFake).at(-1)!.params;
    expect(kompas).toMatchObject({
      CHECKIN_BEG: samo(daysFromToday(157)),
      CHECKIN_END: samo(daysFromToday(163)),
      NIGHTS_FROM: '7',
      NIGHTS_TILL: '7',
      PARTITION_PRICE: '128',
      FREIGHT: '1',
    });
  });

  it('asks the near dates of the meal of the agency’s rule, within the limit of requests, once for the cache (stage 10, part 15)', async () => {
    const query = queryOn(170);
    kompasFake.reply('SearchTour_PRICES', (params) => pricesAnswer(params, PAGE));
    const found = await search(query);
    const count = () => priceRequests(kompasFake).length + priceRequests(crystalFake).length;
    const before = count();

    const rows = await serviceWith().nearDates(query, found.suppliers, {
      days: 0,
      nights: query.nights,
      meals: ['all_inclusive'],
    });
    const asked = [priceRequests(kompasFake).at(-1)!, priceRequests(crystalFake).at(-1)!];

    expect(rows?.rows[0]).toMatchObject({ checkIn: query.checkIn.from, price: 300 });
    expect(count() - before).toBe(2);
    // AI only: not UAI of Kompas, the AI of Crystal Bay.
    expect(asked.map((request) => request.params['MEALS']).sort()).toEqual(['1', '126']);
    expect(
      asked.every((request) => request.params['CHECKIN_END'] === samoOf(query.checkIn.to)),
    ).toBe(true);

    // The search spent its requests but the one of the flights of its list: nothing is asked.
    expect(
      await serviceWith({ 'search.maxRequestsPerSearch': 3 }).nearDates(query, found.suppliers, {
        days: 0,
        nights: query.nights,
        reserve: 1,
      }),
    ).toBeUndefined();
    expect(count() - before).toBe(2);

    const cached = serviceWith({ 'search.cacheMinutes': 5 });
    await cached.nearDates(query, found.suppliers, { days: 0, nights: query.nights });
    const once = count();
    await cached.nearDates(query, found.suppliers, { days: 0, nights: query.nights });
    expect(count()).toBe(once);
  });

  it('tells no near dates when every request fails (stage 10, part 15)', async () => {
    const query = queryOn(180);
    const found = await search(query);
    kompasFake.reply('SearchTour_PRICES', { status: 503, raw: 'Service Unavailable' });
    crystalFake.reply('SearchTour_PRICES', { status: 503, raw: 'Service Unavailable' });

    expect(
      await serviceWith().nearDates(query, found.suppliers, { days: 0, nights: query.nights }),
    ).toBeUndefined();
  });

  it('asks nothing apart when the page of the window has every agency hotel already', async () => {
    kompasFake.reply('SearchTour_PRICES', (params) => pricesAnswer(params, [...PAGE, ...DEAR]));
    await search(queryOn(86));
    expect(hotelsAsked(kompasFake)).toEqual([undefined]);
  });
});
