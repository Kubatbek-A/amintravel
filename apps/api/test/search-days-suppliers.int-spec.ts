import type { CountrySuppliers, KgsRates, SearchQuery } from '@amin/contracts';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { asc, eq, inArray } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { Db } from '../src/db/client.js';
import { DATABASE } from '../src/db/database.module.js';
import {
  hotelMatches,
  offers,
  priorityHotels,
  searches,
  settings,
  supplierHotels,
  supplierResorts,
  suppliers,
} from '../src/db/schema.js';
import { HotelLinks } from '../src/hotels/hotel-links.js';
import { HotelMatches } from '../src/hotels/hotel-matches.js';
import { KompasPages } from '../src/hotels/kompas-pages.js';
import { PriorityHotels } from '../src/priority-hotels/priority-hotels.js';
import { NO_STUDY } from '../src/search/offer-study.js';
import { addDays } from '../src/search/search-plan.js';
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
import { FakeSamoServer, type FakeSamoRequest } from './support/fake-samo-server.js';
import {
  clearSearchCatalog,
  daysFromToday,
  pricesAnswer,
  type ScriptedPrice,
  type SearchSuppliers,
  seedSearchCatalog,
} from './support/search-catalog.js';

const KOMPAS_TOKEN = 'fake-samo-token-days-kompas';
const CRYSTAL_TOKEN = 'fake-samo-token-days-crystal';

/** The settings a search reads, unless a test says otherwise; no cache; the rest — their defaults. */
interface SearchSettings {
  'search.cacheMinutes': number;
  'search.maxRequestsPerSearch': number;
  'search.supplierConcurrency': number;
  'search.priorityPlaces': number;
  'search.studyHotels': number;
  'business.kgsRates': KgsRates;
  'search.countrySuppliers'?: CountrySuppliers;
  'search.windowDays'?: number;
}
const DEFAULTS: SearchSettings = {
  'search.cacheMinutes': 0,
  'search.maxRequestsPerSearch': 80,
  'search.supplierConcurrency': 8,
  'search.priorityPlaces': 20,
  'search.studyHotels': 0,
  'business.kgsRates': { USD: 87.5 },
};

const KOMPAS_HOTELS: ScriptedPrice[] = [
  { hotelKey: '1001', hotel: 'Kompas Five', price: 900, star: '*****' },
  { hotelKey: '1002', hotel: 'Kompas Four', price: 700, star: '****' },
];
const CRYSTAL_HOTELS: ScriptedPrice[] = [
  { hotelKey: '2001', hotel: 'Crystal Four', price: 800, star: '4*' },
];
/** An agency's hotel of Kompas, dearer than its page: asked apart, by id. */
const WEEK_PALACE: ScriptedPrice = {
  hotelKey: '1070',
  hotel: 'Kompas Week Palace',
  price: 2_500,
  star: '*****',
};

/**
 * The AI's search of stage 10, part 31: a request a day of departure (`search.windowDays`), the
 * agency's hotels once a week, a charter before a scheduled flight; every supplier asked at once
 * (stage 10, part 45: the main supplier of a country is gone).
 */
describe('the AI’s search by days, every supplier, charters first (stage 10, parts 31 and 45)', () => {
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

  const serviceWith = (settings: Partial<SearchSettings> = {}) => {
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
      5_000,
      app.get(HotelMatches),
      app.get(KompasPages),
      app.get(HotelLinks),
      app.get(PriorityHotels),
      NO_STUDY,
    );
  };
  /** A request of its own dates for each test: `days` of departure from `from` days ahead. */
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
    settings: Partial<SearchSettings> = {},
    options: SearchOptions = { forAi: true, pageSize: 5 },
  ): Promise<AiSearchResults> => {
    const found = await serviceWith(settings).search(query, options);
    if (found.kind !== 'results') throw new Error(`expected results, got ${found.kind}`);
    searchIds.push(found.searchId);
    return found;
  };
  const priceRequests = (fake: FakeSamoServer): FakeSamoRequest[] =>
    fake.requests.filter((request) => request.action === 'SearchTour_PRICES');
  const datesOf = (requests: FakeSamoRequest[]) =>
    requests.map((request) => [request.params['CHECKIN_BEG'], request.params['CHECKIN_END']]);
  const samo = (day: string) => day.replaceAll('-', '');
  /** The offers a search stored: supplier, hotel, date, by rank. */
  const stored = async (searchId: string) =>
    (
      await db
        .select({ supplierId: offers.supplierId, hotel: offers.hotelName, checkIn: offers.checkIn })
        .from(offers)
        .where(eq(offers.searchId, searchId))
        .orderBy(asc(offers.rank))
    ).map((row) => ({
      supplier: row.supplierId === ids.kompas ? 'kompas' : 'crystalbay',
      hotel: row.hotel,
      checkIn: row.checkIn,
    }));
  const answerAll = () => {
    kompasFake.reply('SearchTour_PRICES', (params) => {
      const asked = params['HOTELS']?.split(',');
      return pricesAnswer(
        params,
        asked === undefined ? KOMPAS_HOTELS : asked.includes('1070') ? [WEEK_PALACE] : [],
      );
    });
    crystalFake.reply('SearchTour_PRICES', (params) => pricesAnswer(params, CRYSTAL_HOTELS));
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
    await db.insert(supplierHotels).values({
      supplierId: ids.kompas,
      externalId: '1070',
      countryExternalId: '6',
      resortExternalId: '50',
      name: 'Kompas Week Palace',
      stars: '*****',
      starGroupKeys: ['5'],
    });
    await db.insert(priorityHotels).values({ country: 'Турция', name: 'Kompas Week Palace' });
    answerAll();
  });

  afterEach(() => {
    kompasFake.reset();
    crystalFake.reset();
    lines.length = 0;
    answerAll();
  });

  afterAll(async () => {
    await db.delete(priorityHotels).where(eq(priorityHotels.name, 'Kompas Week Palace'));
    if (searchIds.length > 0) await db.delete(searches).where(inArray(searches.id, searchIds));
    await clearSearchCatalog(db, ids);
    await app.close();
    await kompasFake.close();
    await crystalFake.close();
  });

  it('asks a request a day of the window, the agency’s hotels once a week; the panel a week a request', async () => {
    const query = queryOn(60, 10);
    const found = await search(query);

    const days = Array.from({ length: 10 }, (_, at) => samo(addDays(query.checkIn.from, at)));
    const kompas = priceRequests(kompasFake);
    const plain = kompas.filter((request) => request.params['HOTELS'] === undefined);
    expect(datesOf(plain).sort()).toEqual(days.map((day) => [day, day]));
    // The agency's hotels: the first seven days, then the last three — once their days answered.
    const agency = kompas.filter((request) => request.params['HOTELS'] !== undefined);
    expect(datesOf(agency).sort()).toEqual([
      [days[0], days[6]],
      [days[7], days[9]],
    ]);
    // Every date of the window is in the search, the agency's hotel among the offers.
    const offersStored = await stored(found.searchId);
    expect(new Set(offersStored.map((offer) => offer.checkIn)).size).toBe(10);
    expect(offersStored.map((offer) => offer.hotel)).toContain('Kompas Week Palace');
    expect(found.suppliers[0]).toMatchObject({ supplier: 'kompas', outcome: 'ok', requests: 12 });
    // Crystal Bay is asked by days too (stage 10, part 45): a request a day, no agency's hotel.
    expect(datesOf(priceRequests(crystalFake)).sort()).toEqual(days.map((day) => [day, day]));

    kompasFake.reset();
    crystalFake.reset();
    answerAll();
    await search(queryOn(80, 10), {}, { pageSize: 5 });
    // The panel's search: two windows of a week or so at each supplier, as before.
    expect(priceRequests(kompasFake)).toHaveLength(2);
    expect(priceRequests(crystalFake)).toHaveLength(2);
  });

  it('keeps the old bounds of the manager’s search of a month: two windows at each supplier', async () => {
    await search(queryOn(200, 30), {}, { pageSize: 5 });

    expect(priceRequests(kompasFake)).toHaveLength(2);
    expect(priceRequests(crystalFake)).toHaveLength(2);
  });

  it('asks every supplier at once, whatever the old main supplier of the country (stage 10, part 45)', async () => {
    // The rule of part 31 named Crystal Bay for Turkey: Kompas is asked all the same.
    const found = await search(queryOn(100, 2), {
      'search.countrySuppliers': { main: 'Kompas', countries: 'Турция: Crystal Bay' },
    });

    expect(priceRequests(kompasFake).length).toBeGreaterThan(0);
    expect(priceRequests(crystalFake)).toHaveLength(2);
    expect(found.partial).toBe(false);
    expect(found.suppliers).toEqual([
      expect.objectContaining({ supplier: 'kompas', outcome: 'ok', skipReason: null }),
      expect.objectContaining({ supplier: 'crystalbay', outcome: 'ok', skipReason: null }),
    ]);
    expect(new Set((await stored(found.searchId)).map((offer) => offer.supplier))).toEqual(
      new Set(['kompas', 'crystalbay']),
    );
  });

  it('shows a hotel of both suppliers once in the AI’s list, by the cheaper of the two', async () => {
    // Crystal Four is Kompas Four at Kompas (hotel_matches); Crystal Bay sells it cheaper.
    await db.insert(hotelMatches).values({
      supplierId: ids.crystalbay,
      externalId: '2001',
      twinSupplierId: ids.kompas,
      twinExternalId: '1002',
      score: 1,
    });
    try {
      crystalFake.reply('SearchTour_PRICES', (params) =>
        pricesAnswer(params, [{ ...CRYSTAL_HOTELS[0]!, price: 650 }]),
      );
      const found = await search(queryOn(105, 1));

      expect(priceRequests(crystalFake)).toHaveLength(1);
      const fours = found.offers.filter((offer) => /Four/u.test(offer.hotel));
      expect(fours).toHaveLength(1);
      expect(fours[0]).toMatchObject({ supplier: 'crystalbay', hotel: 'Crystal Four', price: 650 });
      expect(found.offers.map((offer) => offer.hotel)).toContain('Kompas Five');
    } finally {
      await db.delete(hotelMatches).where(eq(hotelMatches.supplierId, ids.crystalbay));
    }
  });

  it('keeps the offers of the others when a supplier fails; it is «failed», the search partial', async () => {
    kompasFake.reply('SearchTour_PRICES', { status: 500 });
    const failed = await search(queryOn(113, 2));

    expect(priceRequests(crystalFake)).toHaveLength(2);
    expect(failed.partial).toBe(true);
    expect(failed.suppliers[0]).toMatchObject({ supplier: 'kompas', outcome: 'failed' });
    expect(failed.suppliers[1]).toMatchObject({ supplier: 'crystalbay', outcome: 'ok' });
    expect(new Set((await stored(failed.searchId)).map((offer) => offer.supplier))).toEqual(
      new Set(['crystalbay']),
    );
  });

  it('tells a supplier without the country from the city as not asked, «no_route»', async () => {
    // Egypt: Kompas sells it from Bishkek, Crystal Bay does not.
    const found = await search({ ...queryOn(116, 1), country: 'Египет' }, {}, { pageSize: 5 });

    expect(priceRequests(crystalFake)).toEqual([]);
    expect(found.partial).toBe(false);
    expect(found.suppliers).toEqual([
      expect.objectContaining({ supplier: 'kompas', outcome: 'ok' }),
      expect.objectContaining({
        supplier: 'crystalbay',
        outcome: 'not_searched',
        requests: 0,
        offers: 0,
        error: null,
        skipReason: 'no_route',
      }),
    ]);
  });

  it('asks both suppliers when one has offers only outside the direction asked', async () => {
    // Kompas answers in Antalya (`50`); the customer chose Kemer (`51`, Kompas's own).
    await search(queryOn(120, 1), {}, { forAi: true, pageSize: 5, direction: 'Кемер' });

    const plain = priceRequests(kompasFake).filter((one) => one.params['HOTELS'] === undefined);
    expect(plain).toHaveLength(1);
    expect(priceRequests(crystalFake)).toHaveLength(1);
  });

  it('asks both suppliers when one has no town of the direction asked at all', async () => {
    // A town of Crystal Bay's catalog only: Kompas has no offer of it, whatever it answers.
    await db.insert(supplierResorts).values({
      supplierId: ids.crystalbay,
      externalId: '501',
      countryExternalId: '60',
      name: 'Белек',
    });
    const found = await search(
      queryOn(125, 1),
      {},
      { forAi: true, pageSize: 5, direction: 'Белек' },
    );

    expect(priceRequests(crystalFake)).toHaveLength(1);
    expect(new Set((await stored(found.searchId)).map((offer) => offer.supplier))).toContain(
      'crystalbay',
    );
  });

  it('keeps the queue of a supplier for one search by days at a time: the wait is no part of the limit', async () => {
    // A request of a supplier has 3 s, the wait for a free slot (8 of them in the process) included;
    // each answer takes 1.2 s: two months asked at once would eat each other's time.
    await db
      .insert(settings)
      .values({ key: 'search.supplierTimeoutSeconds', value: 3 })
      .onConflictDoUpdate({ target: settings.key, set: { value: 3 } });
    app.get(SettingsService).invalidate();
    try {
      kompasFake.reply('SearchTour_PRICES', (params) => {
        const asked = params['HOTELS']?.split(',');
        return {
          ...pricesAnswer(
            params,
            asked === undefined ? KOMPAS_HOTELS : asked.includes('1070') ? [WEEK_PALACE] : [],
          ),
          delayMs: 1_200,
        };
      });
      const service = serviceWith();
      const run = async (from: number) => {
        const found = await service.search(queryOn(from, 14), { forAi: true, pageSize: 5 });
        if (found.kind !== 'results') throw new Error(`expected results, got ${found.kind}`);
        searchIds.push(found.searchId);
        return found;
      };
      const [one, other] = await Promise.all([run(150), run(170)]);

      expect([one.partial, other.partial]).toEqual([false, false]);
      for (const found of [one, other]) {
        expect(new Set((await stored(found.searchId)).map((offer) => offer.checkIn)).size).toBe(14);
      }
    } finally {
      await db.delete(settings).where(eq(settings.key, 'search.supplierTimeoutSeconds'));
      app.get(SettingsService).invalidate();
    }
  }, 30_000);

  it('keeps no scheduled flight of a hotel that has a charter; the panel keeps every one', async () => {
    crystalFake.reply('SearchTour_PRICES', (params) => pricesAnswer(params, []));
    kompasFake.reply('SearchTour_PRICES', (params) =>
      pricesAnswer(params, [
        {
          hotelKey: '1001',
          hotel: 'Kompas Five',
          price: 700,
          fields: {
            id: '0xgds',
            room: 'Standard',
            tour: 'TR: Анталия (GDS)',
            freightExternal: 'Y',
          },
        },
        {
          hotelKey: '1001',
          hotel: 'Kompas Five',
          price: 900,
          fields: {
            id: '0xblock',
            room: 'Standard',
            tour: 'TR: Анталия (BLOCK)',
            freightExternal: 'N',
          },
        },
        {
          hotelKey: '1002',
          hotel: 'Kompas Four',
          price: 800,
          fields: { id: '0xregular', tour: 'Antalya Regular', freightExternal: 'Y' },
        },
      ]),
    );
    const found = await search(queryOn(140, 1), { 'search.windowDays': 7 });

    // Kompas Five by its block (900), not its scheduled flight (700); Kompas Four keeps its own.
    expect((await stored(found.searchId)).map((offer) => offer.hotel)).toEqual([
      'Kompas Four',
      'Kompas Five',
    ]);
    // The same room and meal: the scheduled flight, cheaper, is no twin that drops the charter.
    const prices = await db
      .select({ hotel: offers.hotelName, price: offers.price })
      .from(offers)
      .where(eq(offers.searchId, found.searchId))
      .orderBy(asc(offers.rank));
    expect(prices.map((row) => [row.hotel, row.price])).toEqual([
      ['Kompas Four', 800],
      ['Kompas Five', 900],
    ]);
    expect(lines.find((line) => line.message === 'search done')?.fields).toMatchObject({
      regular: 1,
    });

    crystalFake.reply('SearchTour_PRICES', (params) => pricesAnswer(params, CRYSTAL_HOTELS));
    const panel = await search(queryOn(143, 1), {}, { pageSize: 5 });
    // Every variant, the twins of the other supplier too (stage 10, part 45: the page shows both).
    expect((await stored(panel.searchId)).map((offer) => offer.hotel)).toEqual([
      'Kompas Five',
      'Crystal Four',
      'Kompas Four',
      'Kompas Five',
    ]);
  });
});
