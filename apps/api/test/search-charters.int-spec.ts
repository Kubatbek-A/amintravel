import type { CountrySuppliers, KgsRates, SearchQuery } from '@amin/contracts';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { inArray } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { Db } from '../src/db/client.js';
import { DATABASE } from '../src/db/database.module.js';
import { type CalendarTour, destinationCalendar, searches, suppliers } from '../src/db/schema.js';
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

const KOMPAS_TOKEN = 'fake-samo-token-charters-kompas';
const CRYSTAL_TOKEN = 'fake-samo-token-charters-crystal';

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

const CHARTER_TOUR = 'TR: Анталья из Бишкека (BLOCK: Air Astana)';
const REGULAR_TOUR = 'TR: Анталья из Бишкека (GDS: Pegasus Airlines)';
/** Kompas's tours of Turkey from Bishkek as the night's calendar keeps them. */
const TOURS: CalendarTour[] = [
  { id: '11', name: CHARTER_TOUR },
  { id: '12', name: REGULAR_TOUR },
];
/** The cheapest row of each hotel: the scheduled flights. */
const REGULAR: ScriptedPrice[] = [
  {
    hotelKey: '1001',
    hotel: 'Kompas Five',
    price: 900,
    star: '*****',
    fields: { tour: REGULAR_TOUR },
  },
  {
    hotelKey: '1002',
    hotel: 'Kompas Four',
    price: 700,
    star: '****',
    fields: { tour: REGULAR_TOUR },
  },
];
/** The charter of Kompas Five, dearer than its scheduled flight: no row of a hotel's cheapest. */
const charterOf = (params: Record<string, string>): ScriptedPrice => ({
  hotelKey: '1001',
  hotel: 'Kompas Five',
  price: 1_200,
  star: '*****',
  fields: { tour: CHARTER_TOUR, id: `0xc1001-${params['CHECKIN_BEG'] ?? ''}` },
});
/**
 * Kompas as SAMO answers (stage 10, part 34b): the tours asked (`TOURS`) only; none asked — the
 * cheapest row of each hotel, its charter hidden, unless a row a hotel and tour is asked (40).
 */
const kompasAnswer = (params: Record<string, string>): FakeSamoReply => {
  const asked = params['TOURS']?.split(',');
  const tours = asked ?? ['11', '12'];
  const byTour = params['PARTITION_PRICE'] === '40' || params['PARTITION_PRICE'] === '136';
  return pricesAnswer(params, [
    ...(tours.includes('12') ? REGULAR : []),
    ...(tours.includes('11') && (asked !== undefined || byTour) ? [charterOf(params)] : []),
  ]);
};

/**
 * The charter of the customer (stage 10, part 34b: the dialogue of 26.11 — «на 7 января…
 * чартерным рейсом» was told «чартерных вариантов в подборке нет» while Kompas had 62 hotels of
 * Phuket on «Air Astana block», each dearer than the scheduled flight of its hotel): the tours of a
 * charter asked beside the windows; the tours of the flight asked only; a row a hotel and tour
 * without the tours of the calendar; what the whole search has of the charters.
 */
describe('the charters and the airline of the AI’s search (stage 10, part 34b)', () => {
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
  /** Turkey from Bishkek, `days` of departure from `from` days ahead, 7 nights, two adults. */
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
  const priceRequests = () =>
    kompasFake.requests.filter((one) => one.action === 'SearchTour_PRICES');
  const searchDone = () => lines.find((line) => line.message === 'search done')?.fields ?? {};
  /** Kompas's calendar of Turkey from Bishkek (`1`, `6`): `day` a day of departure. */
  const calendarOf = async (
    day: string,
    more: { tours?: CalendarTour[]; blockDates?: string[] } = {},
  ) => {
    const row = {
      dates: [day],
      blockDates: more.blockDates ?? [day],
      tours: more.tours ?? TOURS,
      checkedAt: new Date(),
    };
    await db
      .insert(destinationCalendar)
      .values({ supplierId: ids.kompas, departureExternalId: '1', countryExternalId: '6', ...row })
      .onConflictDoUpdate({
        target: [
          destinationCalendar.supplierId,
          destinationCalendar.departureExternalId,
          destinationCalendar.countryExternalId,
        ],
        set: row,
      });
  };
  const reset = async () => {
    kompasFake.reset();
    crystalFake.reset();
    lines.length = 0;
    kompasFake.reply('SearchTour_PRICES', kompasAnswer);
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

  it('asks the tours of a charter beside the windows: a charter dearer than the scheduled flight is found', async () => {
    const query = queryOn(60, 1);
    await calendarOf(query.checkIn.from);
    const found = await search(query);

    const charters = priceRequests().filter((one) => one.params['TOURS'] === '11');
    expect(charters).toHaveLength(1);
    expect(charters[0]!.params['PARTITION_PRICE']).toBe('32');
    // Kompas Five by its charter: its scheduled flight goes beside it (stage 10, part 31).
    expect(found.offers.map((offer) => [offer.hotel, offer.price]).sort()).toEqual([
      ['Kompas Five', 1_200],
      ['Kompas Four', 700],
    ]);
    expect(found.flights).toEqual({ charterHotels: 1 });
    expect(searchDone()).toMatchObject({
      charters: [{ supplier: 'kompas', requests: 1, offers: 1, failed: 0 }],
    });
    // The charter first, dearer as it is (stage 10, part 34b — the owner's decision 1).
    expect(found.offers.map((offer) => offer.hotel)).toEqual(['Kompas Five', 'Kompas Four']);
  });

  it('asks no tours of a charter without a day of a charter in the dates, nor of a calendar of one kind', async () => {
    const query = queryOn(62, 1);
    await calendarOf(query.checkIn.from, { blockDates: [daysFromToday(75)] });
    await search(query);
    expect(priceRequests().filter((one) => one.params['TOURS'] !== undefined)).toEqual([]);

    await reset();
    await calendarOf(query.checkIn.from, { tours: [TOURS[1]!] });
    const found = await search(query);
    expect(priceRequests().filter((one) => one.params['TOURS'] !== undefined)).toEqual([]);
    expect(found.flights).toEqual({ charterHotels: 0 });
  });

  it('tells no charter in the whole search, and the days of the charters of the calendar beside the dates', async () => {
    const query = queryOn(64, 1);
    const near = daysFromToday(66);
    await calendarOf(query.checkIn.from, {
      tours: [TOURS[1]!],
      blockDates: [near, daysFromToday(90)],
    });
    const found = await search(query);

    expect(found.flights).toEqual({ charterHotels: 0, charterDates: [near] });
  });

  it('asks only the tours of a charter when the customer asks a charter', async () => {
    const query = queryOn(68, 1);
    await calendarOf(query.checkIn.from);
    const found = await search(query, { forAi: true, pageSize: 5, charterOnly: true });

    const asked = priceRequests();
    expect(asked.length).toBeGreaterThan(0);
    expect(asked.every((one) => one.params['TOURS'] === '11')).toBe(true);
    expect(found.offers.map((offer) => offer.hotel)).toEqual(['Kompas Five']);
    expect(found.flights).toEqual({ charterHotels: 1, asked: { name: 'чартер', hotels: 1 } });
    expect(searchDone()).toMatchObject({ flight: ['charter'] });
  });

  it('asks the tours of the airline named, its scheduled flights too', async () => {
    const query = queryOn(72, 1);
    await calendarOf(query.checkIn.from);
    const found = await search(query, { forAi: true, pageSize: 5, airline: 'пегас' });

    expect(priceRequests().every((one) => one.params['TOURS'] === '12')).toBe(true);
    expect(found.offers.map((offer) => offer.hotel).sort()).toEqual(['Kompas Five', 'Kompas Four']);
    expect(found.flights).toMatchObject({ asked: { name: 'Pegasus Airlines', hotels: 2 } });
  });

  it('keeps the search of a flight asked apart in the cache', async () => {
    const query = queryOn(76, 1);
    await calendarOf(query.checkIn.from);
    const cache = { 'search.cacheMinutes': 30 };
    await search(query, { forAi: true, pageSize: 5 }, cache);
    const charter = await search(query, { forAi: true, pageSize: 5, charterOnly: true }, cache);
    const again = await search(query, { forAi: true, pageSize: 5, charterOnly: true }, cache);

    expect(charter.cached).toBe(false);
    expect(again.cached).toBe(true);
    expect(again.flights).toEqual({ charterHotels: 1, asked: { name: 'чартер', hotels: 1 } });
  });

  it('asks a row a hotel and tour without the tours of the calendar, and keeps the flight asked', async () => {
    const query = queryOn(80, 1);
    const found = await search(query, { forAi: true, pageSize: 5, charterOnly: true });

    const asked = priceRequests();
    expect(asked.length).toBeGreaterThan(0);
    expect(
      asked.every(
        (one) => one.params['TOURS'] === undefined && one.params['PARTITION_PRICE'] === '40',
      ),
    ).toBe(true);
    expect(found.offers.map((offer) => offer.hotel)).toEqual(['Kompas Five']);
  });

  it('asks the dates once, a row a hotel and tour, when the calendar has no tour of the airline', async () => {
    const query = queryOn(84, 1);
    await calendarOf(query.checkIn.from);
    const found = await search(query, { forAi: true, pageSize: 5, airline: 'Qatar Airways' });

    const windows = priceRequests().filter((one) => one.params['HOTELS'] === undefined);
    expect(windows).toHaveLength(1);
    expect(windows[0]!.params['PARTITION_PRICE']).toBe('40');
    expect(windows[0]!.params['TOURS']).toBeUndefined();
    expect(found.total).toBe(0);
    expect(found.flights).toMatchObject({ asked: { name: 'Qatar Airways', hotels: 0 } });
  });

  it('asks the near dates of the tours of the flight asked, each offer checked', async () => {
    const query = queryOn(88, 1);
    await calendarOf(query.checkIn.from);
    const found = await search(query, { forAi: true, pageSize: 5, charterOnly: true });
    kompasFake.reset();
    kompasFake.reply('SearchTour_PRICES', kompasAnswer);

    const near = await serviceWith().nearDates(query, found.suppliers, {
      days: 7,
      nights: query.nights,
      flight: { charter: true, airline: null },
    });

    const asked = priceRequests();
    expect(asked).toHaveLength(1);
    expect(asked[0]!.params).toMatchObject({ TOURS: '11', PARTITION_PRICE: '128' });
    expect(near?.rows.map((row) => row.price)).toEqual([1_200]);
  });

  it('asks one hotel a row a date and tour with the airline asked, and keeps its offer of that airline only (stage 10, part 34c)', async () => {
    // The dialogue of 26.11: «А виндхам гарден есть?» after Air Astana — Kompas gave the hotel's
    // cheapest row of a date only, on another flight.
    const query = queryOn(92, 1);
    kompasFake.reply('SearchTour_PRICES', (params) =>
      pricesAnswer(params, [
        REGULAR[0]!,
        ...(params['PARTITION_PRICE'] === '168' ? [charterOf(params)] : []),
      ]),
    );
    const found = await search(query, {
      forAi: true,
      pageSize: 5,
      hotel: {
        key: `${ids.kompas}:1001`,
        at: [{ supplierId: ids.kompas, hotelExternalId: '1001' }],
      },
      airline: 'эйр астана',
    });

    const asked = priceRequests();
    expect(asked.length).toBeGreaterThan(0);
    expect(
      asked.every(
        (one) => one.params['HOTELS'] === '1001' && one.params['PARTITION_PRICE'] === '168',
      ),
    ).toBe(true);
    expect(found.offers.map((offer) => [offer.hotel, offer.price])).toEqual([
      ['Kompas Five', 1_200],
    ]);
    expect(searchDone()).toMatchObject({ flight: ['airline', 'airastana'] });
  });
});
