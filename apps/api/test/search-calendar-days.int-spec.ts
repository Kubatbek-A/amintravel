import type { CountrySuppliers, KgsRates, SearchQuery } from '@amin/contracts';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { eq, inArray } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { Db } from '../src/db/client.js';
import { DATABASE } from '../src/db/database.module.js';
import {
  destinationCalendar,
  priorityHotels,
  searches,
  settings,
  supplierHotels,
  suppliers,
} from '../src/db/schema.js';
import { HotelLinks } from '../src/hotels/hotel-links.js';
import { HotelMatches } from '../src/hotels/hotel-matches.js';
import { KompasPages } from '../src/hotels/kompas-pages.js';
import { PriorityHotels } from '../src/priority-hotels/priority-hotels.js';
import { NO_STUDY } from '../src/search/offer-study.js';
import { SearchCatalog } from '../src/search/search-catalog.js';
import { addDays } from '../src/search/search-plan.js';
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
import {
  type FakeSamoReply,
  type FakeSamoRequest,
  FakeSamoServer,
} from './support/fake-samo-server.js';
import {
  clearSearchCatalog,
  daysFromToday,
  pricesAnswer,
  type ScriptedPrice,
  type SearchSuppliers,
  seedSearchCatalog,
} from './support/search-catalog.js';

const KOMPAS_TOKEN = 'fake-samo-token-calendar-kompas';
const CRYSTAL_TOKEN = 'fake-samo-token-calendar-crystal';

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
  // Kompas the main supplier of Turkey: Crystal Bay only when it has no offer.
  'search.countrySuppliers': { main: 'Kompas', countries: '' },
};

const KOMPAS_HOTELS: ScriptedPrice[] = [
  { hotelKey: '1001', hotel: 'Kompas Five', price: 900, star: '*****' },
  { hotelKey: '1002', hotel: 'Kompas Four', price: 700, star: '****' },
];
const CRYSTAL_HOTELS: ScriptedPrice[] = [
  { hotelKey: '2001', hotel: 'Crystal Four', price: 800, star: '4*' },
];
/** An agency's hotel of Kompas, dearer than its page: asked apart, by id. */
const CALENDAR_PALACE: ScriptedPrice = {
  hotelKey: '1071',
  hotel: 'Kompas Calendar Palace',
  price: 2_500,
  star: '*****',
};

/**
 * The AI's search by the days of departure of the night's calendar (stage 10, part 33): only the
 * days of the calendar of each supplier, the agency's hotels only for the weeks with one; every day
 * without a calendar or with one too old; the dates once as a whole when it has no departure in
 * them; a day asked once more after a timeout or the supplier unavailable.
 */
describe('the AI’s search by the days of the calendar, a day asked again (stage 10, part 33)', () => {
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
    options: SearchOptions = { forAi: true, pageSize: 5 },
  ): Promise<AiSearchResults> => {
    const found = await serviceWith().search(query, options);
    if (found.kind !== 'results') throw new Error(`expected results, got ${found.kind}`);
    searchIds.push(found.searchId);
    return found;
  };
  const priceRequests = (fake: FakeSamoServer): FakeSamoRequest[] =>
    fake.requests.filter((request) => request.action === 'SearchTour_PRICES');
  /** The requests of the windows: without the agency's hotels. */
  const plainOf = (fake: FakeSamoServer) =>
    priceRequests(fake).filter((request) => request.params['HOTELS'] === undefined);
  const datesOf = (requests: FakeSamoRequest[]) =>
    requests.map((request) => [request.params['CHECKIN_BEG'], request.params['CHECKIN_END']]);
  const samo = (day: string) => day.replaceAll('-', '');
  const searchDone = () => lines.find((line) => line.message === 'search done')?.fields ?? {};
  /** Kompas's calendar of Turkey from Bishkek (the seed: departure `1`, country `6`). */
  const calendarOf = async (dates: readonly string[], checkedAt = new Date()) => {
    await db
      .insert(destinationCalendar)
      .values({
        supplierId: ids.kompas,
        departureExternalId: '1',
        countryExternalId: '6',
        dates: [...dates],
        checkedAt,
      })
      .onConflictDoUpdate({
        target: [
          destinationCalendar.supplierId,
          destinationCalendar.departureExternalId,
          destinationCalendar.countryExternalId,
        ],
        set: { dates: [...dates], checkedAt },
      });
  };
  const kompasAnswer = (params: Record<string, string>): FakeSamoReply => {
    const asked = params['HOTELS']?.split(',');
    return pricesAnswer(
      params,
      asked === undefined ? KOMPAS_HOTELS : asked.includes('1071') ? [CALENDAR_PALACE] : [],
    );
  };
  const answerAll = () => {
    kompasFake.reply('SearchTour_PRICES', kompasAnswer);
    crystalFake.reply('SearchTour_PRICES', (params) => pricesAnswer(params, CRYSTAL_HOTELS));
  };
  /** Kompas's answers, its first `fails` requests of the first day of `query` answered by `how`. */
  const failFirstDay = (
    query: SearchQuery,
    fails: number,
    how: (params: Record<string, string>) => FakeSamoReply,
  ) => {
    let failed = 0;
    kompasFake.reply('SearchTour_PRICES', (params) => {
      const first =
        params['HOTELS'] === undefined && params['CHECKIN_BEG'] === samo(query.checkIn.from);
      if (first && failed < fails) {
        failed += 1;
        return how(params);
      }
      return kompasAnswer(params);
    });
  };
  const firstDayOf = (query: SearchQuery) =>
    plainOf(kompasFake).filter(
      (request) => request.params['CHECKIN_BEG'] === samo(query.checkIn.from),
    );
  const reset = async () => {
    kompasFake.reset();
    crystalFake.reset();
    lines.length = 0;
    answerAll();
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
    await db.insert(supplierHotels).values({
      supplierId: ids.kompas,
      externalId: '1071',
      countryExternalId: '6',
      resortExternalId: '50',
      name: 'Kompas Calendar Palace',
      stars: '*****',
      starGroupKeys: ['5'],
    });
    await db.insert(priorityHotels).values({ country: 'Турция', name: 'Kompas Calendar Palace' });
    await reset();
  });

  afterEach(reset);

  afterAll(async () => {
    await db.delete(priorityHotels).where(eq(priorityHotels.name, 'Kompas Calendar Palace'));
    if (searchIds.length > 0) await db.delete(searches).where(inArray(searches.id, searchIds));
    await clearSearchCatalog(db, ids);
    await app.close();
    await kompasFake.close();
    await crystalFake.close();
  });

  it('asks the 13 days of departure of 31, the agency’s hotels only for the weeks with one; the panel as before', async () => {
    const query = queryOn(60, 31);
    const at = (offset: number) => addDays(query.checkIn.from, offset);
    // No departure from the 8th to the 14th day.
    const offsets = [0, 2, 4, 6, 14, 16, 18, 20, 21, 23, 25, 27, 29];
    // The calendar goes on after the dates: the 31st day is known to have no departure.
    await calendarOf([...offsets.map(at), at(40)]);
    const found = await search(query);

    expect(datesOf(plainOf(kompasFake)).sort()).toEqual(
      offsets.map((offset) => [samo(at(offset)), samo(at(offset))]),
    );
    const agency = priceRequests(kompasFake).filter((one) => one.params['HOTELS'] !== undefined);
    expect(datesOf(agency).sort()).toEqual([
      [samo(at(0)), samo(at(6))],
      [samo(at(14)), samo(at(20))],
      [samo(at(21)), samo(at(27))],
      [samo(at(29)), samo(at(29))],
    ]);
    // Crystal Bay, asked at once (stage 10, part 45), has no calendar: every day of the 31.
    expect(plainOf(crystalFake)).toHaveLength(31);
    expect(found.partial).toBe(false);
    expect(found.suppliers[0]).toMatchObject({ supplier: 'kompas', outcome: 'ok', requests: 17 });
    expect(searchDone()).toMatchObject({ calendar: [{ supplier: 'kompas', days: 13 }] });
    expect(searchDone()).not.toHaveProperty('retried');

    kompasFake.reset();
    crystalFake.reset();
    answerAll();
    // The panel's search of the same dates: its two windows, the calendar not read.
    await search(query, { pageSize: 5 });
    expect(priceRequests(kompasFake)).toHaveLength(2);
  });

  it('asks every day without a calendar, with one older than three days, or one ending before the dates', async () => {
    const cases: [string, number, (query: SearchQuery) => Promise<void>][] = [
      ['none', 70, () => Promise.resolve()],
      [
        'old',
        80,
        (query) =>
          calendarOf(
            [addDays(query.checkIn.from, 1)],
            new Date(Date.now() - (3 * 24 + 1) * 3_600_000),
          ),
      ],
      ['ended', 90, (query) => calendarOf([addDays(query.checkIn.from, -1)])],
    ];
    for (const [name, from, seed] of cases) {
      await reset();
      const query = queryOn(from, 5);
      await seed(query);
      await search(query);
      expect([name, plainOf(kompasFake).length]).toEqual([name, 5]);
      expect([name, searchDone()['calendar']]).toEqual([name, undefined]);
    }
  });

  it('asks the days of the calendar up to its last day and every day after it', async () => {
    const query = queryOn(110, 10);
    const at = (offset: number) => addDays(query.checkIn.from, offset);
    await calendarOf([at(1), at(4)]);
    await search(query);

    expect(datesOf(plainOf(kompasFake)).sort()).toEqual(
      [1, 4, 5, 6, 7, 8, 9].map((offset) => [samo(at(offset)), samo(at(offset))]),
    );
    expect(searchDone()).toMatchObject({ calendar: [{ supplier: 'kompas', days: 7 }] });
  });

  it('asks the dates once as a whole when the calendar has none of them; the others when nothing is found', async () => {
    const query = queryOn(130, 10);
    await calendarOf([addDays(query.checkIn.from, -3), addDays(query.checkIn.to, 5)]);
    kompasFake.reply('SearchTour_PRICES', (params) => pricesAnswer(params, []));
    const found = await search(query);

    expect(datesOf(plainOf(kompasFake))).toEqual([
      [samo(query.checkIn.from), samo(query.checkIn.to)],
    ]);
    expect(found.suppliers[0]).toMatchObject({ supplier: 'kompas', outcome: 'ok', requests: 1 });
    expect(searchDone()).toMatchObject({ calendar: [{ supplier: 'kompas', days: 0 }] });
    // Crystal Bay, without a calendar, every day (asked at once, stage 10, part 45).
    expect(plainOf(crystalFake)).toHaveLength(10);
    expect(found.partial).toBe(false);
  });

  it('asks a day once more after a timeout or the supplier unavailable: whole when the repeat answers', async () => {
    // A request of a supplier has 3 s; the first one of the first day takes 3.5 s.
    await db
      .insert(settings)
      .values({ key: 'search.supplierTimeoutSeconds', value: 3 })
      .onConflictDoUpdate({ target: settings.key, set: { value: 3 } });
    app.get(SettingsService).invalidate();
    try {
      const slow = queryOn(150, 3);
      failFirstDay(slow, 1, (params) => ({ ...kompasAnswer(params), delayMs: 3_500 }));
      const found = await search(slow);

      expect(found.partial).toBe(false);
      expect(firstDayOf(slow)).toHaveLength(2);
      // Three days, the repeat, the agency's hotels of the week.
      expect(found.suppliers[0]).toMatchObject({ supplier: 'kompas', outcome: 'ok', requests: 5 });
      expect(searchDone()).toMatchObject({ retried: 1 });
    } finally {
      await db.delete(settings).where(eq(settings.key, 'search.supplierTimeoutSeconds'));
      app.get(SettingsService).invalidate();
    }

    await reset();
    const down = queryOn(155, 3);
    failFirstDay(down, 1, () => ({ status: 503 }));
    const found = await search(down);
    expect(found.partial).toBe(false);
    expect(firstDayOf(down)).toHaveLength(2);
  }, 20_000);

  it('asks the agency’s hotels beside the repeat of a day, not after it: a repeat running to the deadline leaves them time', async () => {
    // A request has 3 s, the search 5 s: the first day takes 3.5 s twice — its repeat (from the
    // third second) would run to the deadline, the agency's hotels of the week go at the third second.
    await db
      .insert(settings)
      .values({ key: 'search.supplierTimeoutSeconds', value: 3 })
      .onConflictDoUpdate({ target: settings.key, set: { value: 3 } });
    app.get(SettingsService).invalidate();
    try {
      const query = queryOn(170, 3);
      failFirstDay(query, 2, (params) => ({ ...kompasAnswer(params), delayMs: 3_500 }));
      const found = await search(query);

      const agency = priceRequests(kompasFake).filter((one) => one.params['HOTELS'] !== undefined);
      expect(agency).toHaveLength(1);
      expect(firstDayOf(query).filter((one) => one.params['HOTELS'] === undefined)).toHaveLength(2);
      expect(found.partial).toBe(true);
      expect(searchDone()).toMatchObject({ retried: 1 });
      expect(JSON.stringify(found)).toContain('Kompas Calendar Palace');
    } finally {
      await db.delete(settings).where(eq(settings.key, 'search.supplierTimeoutSeconds'));
      app.get(SettingsService).invalidate();
    }
  }, 20_000);

  it('leaves the search partial when the repeat fails too, asking no third time; the panel asks none', async () => {
    const query = queryOn(160, 3);
    failFirstDay(query, 5, () => ({ status: 503 }));
    const found = await search(query);

    expect(found.partial).toBe(true);
    expect(firstDayOf(query)).toHaveLength(2);
    expect(found.suppliers[0]).toMatchObject({
      supplier: 'kompas',
      outcome: 'partial',
      error: 'unavailable',
      requests: 5,
    });
    // Crystal Bay is asked all the same (stage 10, part 45): every day, all answered.
    expect(found.suppliers[1]).toMatchObject({ supplier: 'crystalbay', outcome: 'ok' });

    await reset();
    const panel = queryOn(165, 3);
    failFirstDay(panel, 5, () => ({ status: 503 }));
    const shown = await search(panel, { pageSize: 5 });
    expect(shown.partial).toBe(true);
    expect(plainOf(kompasFake)).toHaveLength(1);
  });
});
