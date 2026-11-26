import { randomUUID } from 'node:crypto';
import type { KgsRates, SearchQuery, SettingValue } from '@amin/contracts';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { eq, inArray } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { Db } from '../src/db/client.js';
import { DATABASE } from '../src/db/database.module.js';
import {
  priorityHotels,
  searches,
  supplierHotels,
  supplierResorts,
  suppliers,
} from '../src/db/schema.js';
import { HotelLinks } from '../src/hotels/hotel-links.js';
import { HotelMatches } from '../src/hotels/hotel-matches.js';
import { KompasPages } from '../src/hotels/kompas-pages.js';
import { PriorityHotels } from '../src/priority-hotels/priority-hotels.js';
import type { OfferStudy } from '../src/search/offer-study.js';
import type { StoredOffer } from '../src/search/search-store.js';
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

const KOMPAS_TOKEN = 'fake-samo-token-scope-kompas';
const CRYSTAL_TOKEN = 'fake-samo-token-scope-crystal';

interface SearchSettings {
  'search.cacheMinutes': number;
  'search.maxRequestsPerSearch': number;
  'search.supplierConcurrency': number;
  'search.priorityPlaces': number;
  'search.studyHotels': number;
  /** Stage 10, part 31: these tests were written for windows of a week and every supplier. */
  'search.windowDays': number;
  'search.countrySuppliers': { main: string; countries: string };
  'search.defaultMeals': SettingValue<'search.defaultMeals'>;
  'search.noDirectionCountries': SettingValue<'search.noDirectionCountries'>;
  'business.kgsRates': KgsRates;
}
const DEFAULTS: SearchSettings = {
  'search.cacheMinutes': 0,
  'search.maxRequestsPerSearch': 6,
  'search.supplierConcurrency': 2,
  'search.priorityPlaces': 20,
  'search.studyHotels': 12,
  'search.windowDays': 7,
  'search.countrySuppliers': { main: '', countries: '' },
  'search.defaultMeals': {
    rules: 'Турция (Алания, Анталия, Белек, Кемер, Сиде): всё включено и выше',
  },
  'search.noDirectionCountries': { countries: 'Грузия, Шри-Ланка' },
  'business.kgsRates': { EUR: 100 },
};

const ISTANBUL = 'TR: Стамбул из Бишкека (GDS)';
const COAST = 'TR: Анталия из Бишкека (GDS: Pegasus Airlines прямой рейс)';
/** A hotel of Kompas in Turkey, in euros: the tour, the town and its id of the price. */
const kompasHotel = (
  hotelKey: string,
  hotel: string,
  price: number,
  town: string,
  townKey: string,
): ScriptedPrice => ({
  hotelKey,
  hotel,
  price,
  currency: 'EUR',
  fields: { tour: townKey === '53' || townKey === '57' ? ISTANBUL : COAST, town, townKey },
});
/**
 * The owner's dialogue of 2026-11-18, made smaller: a hotel or two in each city and resort, before
 * the New Year 300 cheaper than over it — over it Istanbul from 1 520 EUR, Alanya from 1 613, Kemer
 * from 1 690, Side from 1 803, Antalya from 1 843, Belek from 2 304, as the owner's question.
 */
const HOTELS: ScriptedPrice[] = [
  kompasHotel('3001', 'Kompas Old City', 1_220, 'Султанахмет', '53'),
  kompasHotel('3002', 'Kompas Bosphorus', 1_300, 'Фатих', '57'),
  kompasHotel('3003', 'Kompas Alanya Sun', 1_313, 'Алания', '55'),
  kompasHotel('3010', 'Kompas Kemer Beach', 1_390, 'Кемер', '51'),
  kompasHotel('3004', 'Kompas Side Star', 1_503, 'Сиде', '56'),
  kompasHotel('3005', 'Kompas Lara Park', 1_543, 'Анталья', '50'),
  kompasHotel('3011', 'Kompas Belek Palace', 2_004, 'Белек', '54'),
  kompasHotel('3012', 'Kompas Belek Royal', 2_229, 'Белек', '54'),
];
const BELEK = ['Kompas Belek Palace', 'Kompas Belek Royal'];
/** The directions of the owner's question, cheapest first. */
const TURKEY = ['Стамбул', 'Алания', 'Кемер', 'Сиде', 'Анталия', 'Белек'];

/**
 * The towns of the catalogs with their regions, as the sync leaves them (stage 10, part 3): Kompas
 * names a region in Russian and in Latin, Crystal Bay in one of them; two districts of Istanbul.
 * [supplier, town id, country id, town, region id, region, region in Latin].
 */
const townsOf = (ids: SearchSuppliers) =>
  [
    [ids.kompas, '50', '6', 'Анталья', '33', 'Анталия', 'Antalya'],
    [ids.kompas, '51', '6', 'Кемер', '47', 'Кемер', 'Kemer'],
    [ids.kompas, '53', '6', 'Султанахмет', '104', 'Стамбул', 'Istanbul'],
    [ids.kompas, '57', '6', 'Фатих', '104', 'Стамбул', 'Istanbul'],
    [ids.kompas, '54', '6', 'Белек', '44', 'Белек', 'Belek'],
    [ids.kompas, '55', '6', 'Алания', '46', 'Алания', 'Alanya'],
    [ids.kompas, '56', '6', 'Сиде', '45', 'Сиде', 'Side'],
    [ids.crystalbay, '53', '60', 'Istanbul', '2001', 'Istanbul', null],
    [ids.crystalbay, '54', '60', 'Belek', '2002', 'Белек', null],
    [ids.crystalbay, '610', '61', 'Deira', '66', 'Dubai', null],
    [ids.crystalbay, '612', '61', 'Dubai Marina', '66', 'Dubai', null],
    [ids.crystalbay, '611', '61', 'Al Nahda', '65', 'Sharjah', null],
  ] as const;

/** The Emirates at Crystal Bay: two hotels of Dubai, one of Sharjah. */
const EMIRATES: ScriptedPrice[] = [
  { hotelKey: '6101', hotel: 'Deira Pearl', price: 900, fields: { town: 'Deira', townKey: '610' } },
  {
    hotelKey: '6102',
    hotel: 'Marina View',
    price: 1_000,
    fields: { town: 'Dubai Marina', townKey: '612' },
  },
  {
    hotelKey: '6103',
    hotel: 'Sharjah Lagoon',
    price: 800,
    fields: { town: 'Al Nahda', townKey: '611' },
  },
];

/** The year of the next New Year whose 24th of December has not come. */
const YEAR = (() => {
  const today = daysFromToday(0);
  const year = Number(today.slice(0, 4));
  return today < `${year}-12-24` ? year : year + 1;
})();
const BEFORE = `${YEAR}1224`;
const OVER = `${YEAR}1226`;

/**
 * Kompas: a window departing before the holiday answers at the prices of `hotels`, the window of
 * the New Year dearer by 300 (`over`: none of it, when it has nothing).
 */
const kompasPrices = (
  params: Record<string, string>,
  over: readonly ScriptedPrice[] = HOTELS,
  hotels: readonly ScriptedPrice[] = HOTELS,
) =>
  pricesAnswer(
    params,
    params['CHECKIN_BEG'] === OVER
      ? over.map((hotel) => ({ ...hotel, price: hotel.price + 300 }))
      : hotels,
  );

/**
 * What the AI's list of a search is made of (stage 10, part 3: the owner's dialogue of 2026-11-18
 * — «Турция на Новый год» listed five hotels of Istanbul back before the holiday; the owner's
 * decision of the same day — every city and resort a direction of its own): the windows of the
 * New Year, the trips that hold it, and the direction of the country — the region of the town in
 * the catalog — asked before the study of the hotels and the candidates of the model's choice.
 */
describe('the AI’s search over the New Year and the directions of a country', () => {
  let kompasFake: FakeSamoServer;
  let crystalFake: FakeSamoServer;
  let app: NestFastifyApplication;
  let db: Db;
  let ids: SearchSuppliers;
  const studied: string[][] = [];
  /** The variants the study finds of the hotels studied (stage 10, part 4); none by default. */
  let variantsOf: (offers: readonly StoredOffer[]) => Map<string, StoredOffer[]> = () => new Map();
  const study: Pick<OfferStudy, 'study'> = {
    study: (offers) => {
      studied.push(offers.map((offer) => offer.hotelName));
      return Promise.resolve(variantsOf(offers));
    },
  };
  const logger: SearchLogger = { info: () => {}, warn: () => {}, error: () => {} };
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
      study,
    );
  };
  /** The owner's request: 24–31.12, 6–8 nights; `adults` keeps the cache of one test from another. */
  const owner = (more: Partial<SearchQuery> = {}): SearchQuery => ({
    departure: 'Бишкек',
    country: 'Турция',
    resorts: [],
    checkIn: { from: `${YEAR}-12-24`, to: `${YEAR}-12-31` },
    nights: { from: 6, to: 8 },
    adults: 2,
    childrenAges: [],
    meals: [],
    stars: [],
    ...more,
  });
  const NEW_YEAR: SearchOptions = { forAi: true, pageSize: 5, newYear: true };
  const search = async (
    query: SearchQuery,
    options: SearchOptions = NEW_YEAR,
    settings: Partial<SearchSettings> = {},
  ): Promise<AiSearchResults> => {
    const found = await serviceWith(settings).search(query, options);
    if (found.kind !== 'results') throw new Error(`expected results, got ${found.kind}`);
    searchIds.push(found.searchId);
    return found;
  };
  const priceRequests = (fake: FakeSamoRequest[]) =>
    fake.filter((request) => request.action === 'SearchTour_PRICES');
  /** The dates of the windows asked of Kompas, in order (they are asked at once). */
  const windowsAsked = () =>
    priceRequests(kompasFake.requests)
      .map((request) => [request.params['CHECKIN_BEG'], request.params['CHECKIN_END']])
      .sort((one, other) => (one[0]! < other[0]! ? -1 : 1));
  const listed = (found: AiSearchResults) =>
    found.offers.map((offer) => [offer.hotel, offer.checkIn, offer.nights]);
  const hotelsOf = (found: AiSearchResults) => found.offers.map((offer) => offer.hotel);
  const names = (found: AiSearchResults) => found.directions?.map((one) => one.name);
  const answerAll = () => {
    kompasFake.reply('SearchTour_PRICES', (params) => kompasPrices(params));
    crystalFake.reply('SearchTour_PRICES', (params) => pricesAnswer(params, []));
  };
  /** The regions of the towns, as a sync of the catalog writes them. */
  const seedRegions = async () => {
    for (const [supplierId, externalId, country, name, regionId, region, latin] of townsOf(ids)) {
      const regionOf = {
        regionExternalId: regionId,
        regionName: region,
        regionLatinName: latin,
      };
      await db
        .insert(supplierResorts)
        .values({ supplierId, externalId, countryExternalId: country, name, ...regionOf })
        .onConflictDoUpdate({
          target: [supplierResorts.supplierId, supplierResorts.externalId],
          set: regionOf,
        });
    }
  };
  const agencyHotels = async (rows: (typeof priorityHotels.$inferInsert)[]) => {
    await db.insert(priorityHotels).values(rows).onConflictDoNothing();
  };
  const dropAgencyHotels = async (names: string[]) => {
    await db.delete(priorityHotels).where(inArray(priorityHotels.name, names));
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
    await seedRegions();
    answerAll();
  });

  afterEach(() => {
    kompasFake.reset();
    crystalFake.reset();
    studied.length = 0;
    variantsOf = () => new Map();
    answerAll();
  });

  afterAll(async () => {
    if (searchIds.length > 0) await db.delete(searches).where(inArray(searches.id, searchIds));
    await clearSearchCatalog(db, ids);
    await app.close();
    await kompasFake.close();
    await crystalFake.close();
  });

  it('asks the departures over the New Year in a window of their own, and every city and resort with its price «от» instead of a mixed list', async () => {
    const found = await search(owner({ childrenAges: [6] }));

    expect(windowsAsked()).toEqual([
      [BEFORE, `${YEAR}1225`],
      [OVER, `${YEAR}1231`],
    ]);
    expect(found.total).toBe(16);
    expect(found.offers).toEqual([]);
    expect(found.picks).toEqual({});
    // The trips over the New Year only: dearer by 300 — the owner's question.
    expect(
      found.directions?.map((one) => [one.name, one.otherNames, one.hotels, one.price]),
    ).toEqual([
      ['Стамбул', ['Istanbul'], 2, 1_520],
      ['Алания', ['Alanya'], 1, 1_613],
      ['Кемер', ['Kemer'], 1, 1_690],
      ['Сиде', ['Side'], 1, 1_803],
      ['Анталия', ['Antalya'], 1, 1_843],
      ['Белек', ['Belek'], 2, 2_304],
    ]);
    expect(found.directions?.[0]).toEqual({
      name: 'Стамбул',
      otherNames: ['Istanbul'],
      hotels: 2,
      price: 1_520,
      currency: 'EUR',
      priceKgs: 152_000,
      tours: [ISTANBUL],
      departureTimes: ['18:00', '22:30'],
    });
    // The family's hotels are not studied for a direction nobody chose.
    expect(studied).toEqual([]);
  });

  it('the owner’s case: «Белек» lists the agency hotels of Belek over the New Year, asking the towns of Belek — no other resort', async () => {
    await agencyHotels([
      { country: 'Турция', name: 'Kompas Belek Palace', first: true },
      { country: 'Турция', name: 'Kompas Belek Royal', first: true },
      { country: 'Турция', name: 'Kompas Kemer Beach', first: true },
    ]);
    try {
      const query = owner({ adults: 3, childrenAges: [6] });
      const cache = { 'search.cacheMinutes': 30 };
      const asked = await search(query, NEW_YEAR, cache);
      expect(names(asked)).toEqual(TURKEY);
      const requests = priceRequests(kompasFake.requests).length;

      const chosen = await search(query, { ...NEW_YEAR, direction: 'Белек' }, cache);

      // Stage 10, part 34a: the towns of Belek are asked — a search of its own, not the country's.
      const belek = priceRequests(kompasFake.requests).slice(requests);
      expect(belek.length).toBeGreaterThan(0);
      expect(belek.every((request) => request.params['TOWNS'] === '54')).toBe(true);
      expect(chosen.cached).toBe(false);
      expect(chosen.directions).toBeUndefined();
      expect(chosen.direction).toBe('Белек');
      expect(listed(chosen)).toEqual([
        ['Kompas Belek Palace', `${YEAR}-12-26`, 6],
        ['Kompas Belek Royal', `${YEAR}-12-26`, 6],
      ]);
      expect(Object.values(chosen.picks ?? {})).toEqual(['agency_pick', 'agency_pick']);
      // The family's hotels of Belek only are studied; nothing cheaper of Belek beside the list.
      expect(studied).toEqual([BELEK]);
      expect(chosen.cheapestOther).toBeUndefined();
      // 2 004 back on the 30th: a tenth cheaper than 2 304 at least.
      expect(chosen.beforeNewYear).toEqual({
        price: 2_004,
        currency: 'EUR',
        priceKgs: 200_400,
        checkIn: `${YEAR}-12-24`,
        nights: 6,
      });
      expect(chosen.newYearMissed).toBeUndefined();
      // Its name in Latin, a district, the destination alone name a direction too: no question.
      expect((await search(query, { ...NEW_YEAR, direction: 'Belek' }, cache)).direction).toBe(
        'Белек',
      );
      expect(
        (await search(query, { ...NEW_YEAR, direction: 'Султанахмет' }, cache)).direction,
      ).toBe('Стамбул');
      expect((await search(query, { ...NEW_YEAR, destination: 'Кемер' }, cache)).direction).toBe(
        'Кемер',
      );
    } finally {
      await dropAgencyHotels([...BELEK, 'Kompas Kemer Beach']);
    }
  });

  it('asks again when the customer’s answer is no direction («на море»)', async () => {
    const found = await search(owner({ adults: 14 }), { ...NEW_YEAR, direction: 'на море' });

    expect(found.offers).toEqual([]);
    expect(found.directionUnknown).toBe(true);
    expect(names(found)).toEqual(TURKEY);
  });

  it('asks the suppliers for the towns of the direction chosen, and the whole country without them (stage 10, part 34a)', async () => {
    const towns = () => [
      ...new Set(
        priceRequests(kompasFake.requests).map((request) => request.params['TOWNS'] ?? ''),
      ),
    ];
    const found = await search(owner({ adults: 12 }), { ...NEW_YEAR, direction: 'Belek' });
    expect(towns()).toEqual(['54']);
    expect(found.direction).toBe('Белек');

    kompasFake.reset();
    answerAll();
    await search(owner({ adults: 12 }), { ...NEW_YEAR, direction: 'на море' });
    expect(towns()).toEqual(['']);
  });

  it('lists the trips back before the holiday when none holds the New Year, and says so', async () => {
    kompasFake.reply('SearchTour_PRICES', (params) => kompasPrices(params, []));

    const asked = await search(owner({ adults: 4 }));
    expect(names(asked)).toEqual(TURKEY);
    expect(asked.newYearMissed).toBe(true);

    const found = await search(owner({ adults: 4 }), { ...NEW_YEAR, direction: 'Кемер' });
    expect(listed(found)).toEqual([['Kompas Kemer Beach', `${YEAR}-12-24`, 6]]);
    expect(found.newYearMissed).toBe(true);
    expect(found.beforeNewYear).toBeUndefined();
  });

  it('lists the trips over the New Year when the three cheapest of every hotel are back before it (stage 10, part 34a)', async () => {
    // The dialogue of 26.11: «Пхукет из Алматы на Новый год», 17.12–07.01 by days — the three
    // cheapest of every hotel departed before the 26th, and the list said none held the 31st.
    const first = `${YEAR}-12-17` > daysFromToday(1) ? `${YEAR}-12-17` : daysFromToday(1);
    const over = (date: string) => date >= `${YEAR}1226`;
    kompasFake.reply('SearchTour_PRICES', (params) =>
      pricesAnswer(
        params,
        over(params['CHECKIN_BEG'] ?? '')
          ? HOTELS.map((hotel) => ({ ...hotel, price: hotel.price + 300 }))
          : HOTELS,
      ),
    );
    const query = owner({ checkIn: { from: first, to: `${YEAR + 1}-01-07` }, adults: 3 });
    const found = await search(
      query,
      {
        forAi: true,
        pageSize: 5,
        occasion: { from: `${YEAR}-12-31`, to: `${YEAR}-12-31` },
        direction: 'Белек',
      },
      {
        'search.windowDays': 1,
        'search.maxRequestsPerSearch': 60,
        'search.supplierConcurrency': 8,
      },
    );

    expect(found.occasionMissed).toBeUndefined();
    expect(found.direction).toBe('Белек');
    expect(hotelsOf(found).sort()).toEqual(BELEK);
    // Over the 31st: the departures of the 26th to the 31st for 6 nights.
    for (const offer of found.offers) {
      expect(offer.checkIn >= `${YEAR}-12-26` && offer.checkIn <= `${YEAR}-12-31`).toBe(true);
    }
  });

  it('studies the family’s hotels of the direction chosen only, and gives the model the candidates of it', async () => {
    const query = owner({ childrenAges: [6], adults: 1 });
    const question = await search(query, { ...NEW_YEAR, candidates: true });
    expect(question.candidates).toBeUndefined();
    expect(studied).toEqual([]);

    const found = await search(query, {
      ...NEW_YEAR,
      candidates: true,
      direction: 'Белек',
      pageSize: 1,
    });
    expect(studied).toEqual([BELEK]);
    expect(found.candidates?.offers.map((offer) => offer.hotelName)).toEqual(BELEK);
  });

  it('asks nothing when the customer named a resort, and searches a request without the New Year as before', async () => {
    const kemer = await search(owner({ resorts: ['Кемер'] }));
    expect(kemer.directions).toBeUndefined();
    expect(kemer.offers.length).toBeGreaterThan(0);

    kompasFake.reset();
    answerAll();
    const plain = await search(owner({ adults: 5 }), { forAi: true, pageSize: 5 });
    expect(windowsAsked()).toEqual([
      [BEFORE, `${YEAR}1227`],
      [`${YEAR}1228`, `${YEAR}1231`],
    ]);
    expect(plain.directions?.map((one) => one.price)).toEqual([
      1_220, 1_313, 1_390, 1_503, 1_543, 2_004,
    ]);
  });

  it('asks nothing in a country of one direction: the list, as before', async () => {
    const belek = HOTELS.filter((hotel) => BELEK.includes(hotel.hotel));
    kompasFake.reply('SearchTour_PRICES', (params) => kompasPrices(params, belek, belek));

    const found = await search(owner({ adults: 13 }));

    expect(found.directions).toBeUndefined();
    expect(found.direction).toBeUndefined();
    expect(hotelsOf(found)).toEqual(BELEK);
  });

  it('asks nothing before the catalog has the regions (not synced since they came): the mixed list, as before the question', async () => {
    await db
      .update(supplierResorts)
      .set({ regionExternalId: null, regionName: null, regionLatinName: null })
      .where(eq(supplierResorts.supplierId, ids.kompas));
    try {
      const found = await search(owner({ adults: 12 }), { ...NEW_YEAR, direction: 'Белек' });

      expect(found.directions).toBeUndefined();
      expect(found.direction).toBeUndefined();
      // Istanbul and the coast in one list.
      const hotels = hotelsOf(found);
      expect(hotels).toHaveLength(5);
      expect(hotels).toContain('Kompas Old City');
      expect(hotels).toContain('Kompas Alanya Sun');
    } finally {
      await seedRegions();
    }
  });

  it('keeps Dubai and Sharjah apart in the Emirates, and lists Dubai asked in Russian', async () => {
    crystalFake.reply('SearchTour_PRICES', (params) => pricesAnswer(params, EMIRATES));
    const emirates = owner({ country: 'ОАЭ', adults: 2 });
    const plain = { forAi: true, pageSize: 5 } satisfies SearchOptions;

    const asked = await search(emirates, plain);
    expect(asked.directions?.map((one) => [one.name, one.hotels, one.price])).toEqual([
      ['Sharjah', 1, 800],
      ['Dubai', 2, 900],
    ]);

    const dubai = await search(emirates, { ...plain, direction: 'Дубай' });
    expect(dubai.direction).toBe('Dubai');
    expect(hotelsOf(dubai)).toEqual(['Deira Pearl', 'Marina View']);
  });

  it('tells the cheapest offer beside a list of the agency hotels of the direction chosen, not of another', async () => {
    await agencyHotels([{ country: 'Турция', name: 'Kompas Belek Royal', first: true }]);
    try {
      const found = await search(owner({ adults: 6 }), {
        ...NEW_YEAR,
        direction: 'Белек',
        pageSize: 1,
      });

      expect(hotelsOf(found)).toEqual(['Kompas Belek Royal']);
      // Istanbul over the New Year is 1 520: Belek's own 2 304 is told.
      expect(found.cheapestOther).toMatchObject({ price: 2_304, resort: 'Белек' });
    } finally {
      await dropAgencyHotels(['Kompas Belek Royal']);
    }
  });

  it('does not apply the New Year to dates in January: no holiday in the trip asked, none missed', async () => {
    const january = owner({
      adults: 8,
      checkIn: { from: `${YEAR + 1}-01-01`, to: `${YEAR + 1}-01-10` },
    });
    const found = await search(january);

    expect(found.newYearMissed).toBeUndefined();
    expect(names(found)).toEqual(TURKEY);
    expect(windowsAsked()).toEqual([
      [`${YEAR + 1}0101`, `${YEAR + 1}0105`],
      [`${YEAR + 1}0106`, `${YEAR + 1}0110`],
    ]);
  });

  it('tells the price «от» and the hotels of a direction without the hotels for adults only, when a younger child travels', async () => {
    await agencyHotels([{ country: 'Турция', name: 'Kompas Old City', adultsOnlyFrom: 18 }]);
    try {
      const found = await search(owner({ adults: 9, childrenAges: [6] }));

      // Old City (1 520 over the New Year) is for adults: Istanbul starts at Bosphorus, 1 600.
      expect(found.directions?.slice(0, 2).map((one) => [one.name, one.hotels, one.price])).toEqual(
        [
          ['Стамбул', 1, 1_600],
          ['Алания', 1, 1_613],
        ],
      );
    } finally {
      await dropAgencyHotels(['Kompas Old City']);
    }
  });

  it('orders the directions by the price «от» of the hotels a list could have, and cuts the eight by it', async () => {
    await agencyHotels([{ country: 'Турция', name: 'Kompas Old City', adultsOnlyFrom: 18 }]);
    try {
      // The cheapest of Istanbul is Old City, for adults: without it Istanbul starts at 1 800,
      // dearer than Alanya (1 613) and Kemer (1 690): it comes third.
      const hotels = HOTELS.map((hotel) =>
        hotel.hotel === 'Kompas Bosphorus' ? { ...hotel, price: 1_500 } : hotel,
      );
      kompasFake.reply('SearchTour_PRICES', (params) => kompasPrices(params, hotels, hotels));
      crystalFake.reply('SearchTour_PRICES', (params) => pricesAnswer(params, []));
      const found = await search(owner({ adults: 9, childrenAges: [6] }));

      expect(found.directions?.slice(0, 3).map((one) => [one.name, one.price])).toEqual([
        ['Алания', 1_613],
        ['Кемер', 1_690],
        ['Стамбул', 1_800],
      ]);
    } finally {
      await dropAgencyHotels(['Kompas Old City']);
    }
  });

  it('tells the price before the holiday against the cheapest trip over it of the direction, not against the list of the agency hotels', async () => {
    await agencyHotels([{ country: 'Турция', name: 'Kompas Belek Royal', first: true }]);
    try {
      // Over the New Year: Belek Palace 2 304, Belek Royal (the agency's, the list) 2 529. Before
      // it: Belek Palace at `before`.
      const withBefore = (before: number) => {
        kompasFake.reply('SearchTour_PRICES', (params) =>
          pricesAnswer(
            params,
            HOTELS.map((hotel) =>
              params['CHECKIN_BEG'] === OVER
                ? { ...hotel, price: hotel.price + 300 }
                : { ...hotel, price: hotel.hotelKey === '3011' ? before : hotel.price },
            ),
          ),
        );
      };
      const ask = (adults: number) =>
        search(owner({ adults }), { ...NEW_YEAR, direction: 'Белек', pageSize: 1 });

      // 2 100 is not a tenth below 2 304, the cheapest of the direction — though it is below 2 529.
      withBefore(2_100);
      const dear = await ask(10);
      expect(hotelsOf(dear)).toEqual(['Kompas Belek Royal']);
      expect(dear.beforeNewYear).toBeUndefined();
      withBefore(2_000);
      expect((await ask(11)).beforeNewYear).toMatchObject({ price: 2_000 });
    } finally {
      await dropAgencyHotels(['Kompas Belek Royal']);
    }
  });

  describe('the meal of the beach, the countries asked no direction, «показать дешевле» (stage 10, part 4)', () => {
    /** Kemer Beach on breakfasts (the group of its meal BB), Kemer Gloria all inclusive by its own name. */
    const gloria = {
      ...kompasHotel('3013', 'Kompas Kemer Gloria', 1_700, 'Кемер', '51'),
      fields: { tour: COAST, town: 'Кемер', townKey: '51', meal: 'GLORIA AI', mealGroup: 'AI' },
    };
    const onBreakfast = HOTELS.map((hotel) =>
      hotel.hotel === 'Kompas Kemer Beach'
        ? { ...hotel, fields: { ...hotel.fields, meal: 'BB', mealGroup: 'BB' } }
        : hotel,
    );
    const answer = (hotels: readonly ScriptedPrice[]) =>
      kompasFake.reply('SearchTour_PRICES', (params) => kompasPrices(params, hotels, hotels));
    const plain: SearchOptions = { forAi: true, pageSize: 5 };

    it('lists the beach of the rule all inclusive by the meal group, asks its price «от» by it, and says the meal of the list', async () => {
      answer([...onBreakfast, gloria]);

      const asked = await search(owner({ adults: 15 }), plain);
      expect(asked.directions?.map((one) => [one.name, one.price])).toEqual([
        ['Стамбул', 1_220],
        ['Алания', 1_313],
        ['Сиде', 1_503],
        ['Анталия', 1_543],
        ['Кемер', 1_700],
        ['Белек', 2_004],
      ]);

      const kemer = await search(owner({ adults: 15 }), { ...plain, direction: 'Кемер' });
      expect(hotelsOf(kemer)).toEqual(['Kompas Kemer Gloria']);
      expect(kemer.offers[0]!.meal).toBe('GLORIA AI');
      expect(kemer.defaultMeal).toEqual(['all_inclusive', 'ultra_all_inclusive']);
      expect(kemer.mealWidened).toBeUndefined();

      // Istanbul is no beach of the rule: as before.
      const istanbul = await search(owner({ adults: 15 }), { ...plain, direction: 'Стамбул' });
      expect(hotelsOf(istanbul)).toEqual(['Kompas Old City', 'Kompas Bosphorus']);
      expect(istanbul.defaultMeal).toBeUndefined();
    });

    it('takes the meal the customer named over the rule, and leaves the list as before without a rule', async () => {
      answer([...onBreakfast, gloria]);
      const both = ['Kompas Kemer Beach', 'Kompas Kemer Gloria'];

      const named = await search(owner({ adults: 16, meals: ['UAI'] }), {
        ...plain,
        direction: 'Кемер',
      });
      expect(hotelsOf(named)).toEqual(both);
      expect(named.defaultMeal).toBeUndefined();

      const none = await search(
        owner({ adults: 16 }),
        { ...plain, direction: 'Кемер' },
        { 'search.defaultMeals': { rules: '' } },
      );
      expect(hotelsOf(none)).toEqual(both);
    });

    it('lists what there is when the beach has none of the meal of the rule, and says so', async () => {
      answer(onBreakfast);

      const kemer = await search(owner({ adults: 17 }), { ...plain, direction: 'Кемер' });

      expect(hotelsOf(kemer)).toEqual(['Kompas Kemer Beach']);
      expect(kemer.mealWidened).toBe(true);
      expect(kemer.defaultMeal).toEqual(['all_inclusive', 'ultra_all_inclusive']);
    });

    it('lists a family the variant of the meal of the rule of a hotel studied, not its cheaper breakfasts', async () => {
      answer([...onBreakfast, gloria]);
      // The study finds each hotel on breakfasts 200 cheaper, besides its offer.
      variantsOf = (offers) =>
        new Map(
          offers.map((offer): [string, StoredOffer[]] => [
            offer.id,
            [
              {
                ...offer,
                id: randomUUID(),
                meal: 'BB',
                price: offer.price - 200,
                priceKgs: offer.priceKgs === null ? null : offer.priceKgs - 20_000,
                raw: { ...(offer.raw as object), mealGroup: 'BB' },
              },
              offer,
            ],
          ]),
        );
      const family = owner({ adults: 18, childrenAges: [6] });

      const ruled = await search(family, { ...plain, direction: 'Кемер' });
      expect(studied).toEqual([['Kompas Kemer Gloria']]);
      expect(ruled.offers.map((offer) => [offer.hotel, offer.meal])).toEqual([
        ['Kompas Kemer Gloria', 'GLORIA AI'],
      ]);

      const none = await search(
        family,
        { ...plain, direction: 'Кемер' },
        { 'search.defaultMeals': { rules: '' } },
      );
      expect(none.offers.map((offer) => [offer.hotel, offer.meal])).toEqual([
        ['Kompas Kemer Beach', 'BB'],
        ['Kompas Kemer Gloria', 'BB'],
      ]);
    });

    it('asks no direction of a country the owner listed, and lists every city and resort', async () => {
      const found = await search(owner({ adults: 19 }), plain, {
        'search.noDirectionCountries': { countries: 'Грузия, Турция' },
      });

      expect(found.directions).toBeUndefined();
      expect(hotelsOf(found)).toHaveLength(5);
      expect(hotelsOf(found)).toContain('Kompas Old City');
      expect(hotelsOf(found)).toContain('Kompas Alanya Sun');
    });

    it('«показать дешевле»: the list of the cheapest from the cache of the search, the agency hotels in no place of their own', async () => {
      await agencyHotels([{ country: 'Турция', name: 'Kompas Belek Royal', first: true }]);
      try {
        const query = owner({ adults: 20 });
        const options = { ...plain, direction: 'Белек', pageSize: 1 };
        const cache = { 'search.cacheMinutes': 30 };
        const agency = await search(query, options, cache);
        expect(hotelsOf(agency)).toEqual(['Kompas Belek Royal']);
        expect(agency.cheapestOther).toMatchObject({ price: 2_004 });
        const requests = priceRequests(kompasFake.requests).length;

        const cheaper = await search(query, { ...options, cheaper: true }, cache);

        expect(cheaper.cached).toBe(true);
        expect(priceRequests(kompasFake.requests)).toHaveLength(requests);
        expect(hotelsOf(cheaper)).toEqual(['Kompas Belek Palace']);
        expect(Object.values(cheaper.picks ?? {})).toEqual(['cheapest']);
        expect(cheaper.cheapestOther).toBeUndefined();
        expect(cheaper.offers[0]!.price).toBe(2_004);
      } finally {
        await dropAgencyHotels(['Kompas Belek Royal']);
      }
    });
  });

  it('asks the agency hotels in the window of the holiday only, and makes one direction of a region of both suppliers', async () => {
    await db.insert(supplierHotels).values([
      {
        supplierId: ids.kompas,
        externalId: '1050',
        countryExternalId: '6',
        resortExternalId: '54',
        name: 'Coast Palace',
        stars: '*****',
        starGroupKeys: ['5'],
      },
      {
        supplierId: ids.crystalbay,
        externalId: '2050',
        countryExternalId: '60',
        resortExternalId: '54',
        name: 'Coast Palace',
        stars: '*****',
        starGroupKeys: ['5'],
      },
    ]);
    await agencyHotels([{ country: 'Турция', name: 'Coast Palace', first: true }]);
    const page = (prefix: string): ScriptedPrice[] => [
      {
        hotelKey: `${prefix}01`,
        hotel: `Ist A ${prefix}`,
        price: 900,
        fields: { tour: ISTANBUL, town: 'Султанахмет', townKey: '53' },
      },
    ];
    const dear = (prefix: string): ScriptedPrice[] => [
      {
        hotelKey: `${prefix}50`,
        hotel: 'Coast Palace',
        price: 2_500,
        star: '*****',
        fields: { tour: COAST, town: 'Белек', townKey: '54' },
      },
    ];
    // The window before the holiday answers first, that of the holiday 300 ms later.
    const responder = (prefix: string) => (params: Record<string, string>) => {
      const asked = params['HOTELS']?.split(',');
      const reply = pricesAnswer(
        params,
        asked === undefined
          ? page(prefix)
          : dear(prefix).filter((one) => asked.includes(one.hotelKey)),
      );
      return {
        ...reply,
        delayMs: asked !== undefined || params['CHECKIN_BEG'] === BEFORE ? 10 : 300,
      };
    };
    kompasFake.reply('SearchTour_PRICES', responder('10'));
    crystalFake.reply('SearchTour_PRICES', responder('20'));
    try {
      // Two windows of two suppliers, six requests: two are spare.
      const found = await search(owner({ adults: 7, childrenAges: [6] }));

      const agencyAsked = (fake: FakeSamoRequest[]) =>
        priceRequests(fake)
          .filter((request) => request.params['HOTELS'] !== undefined)
          .map((request) => request.params['CHECKIN_BEG']);
      expect(agencyAsked(kompasFake.requests)).toEqual([OVER]);
      expect(agencyAsked(crystalFake.requests)).toEqual([OVER]);
      // Istanbul of both (Kompas «Стамбул»/«Istanbul», Crystal Bay «Istanbul») is one direction,
      // and Belek (Kompas «Белек»/«Belek», Crystal Bay «Белек») another — with the Coast Palace of
      // each supplier (no matching of the hotels ran here: two keys).
      expect(found.directions?.map((one) => [one.name, one.otherNames, one.hotels])).toEqual([
        ['Стамбул', ['Istanbul'], 2],
        ['Белек', ['Belek'], 2],
      ]);
    } finally {
      await dropAgencyHotels(['Coast Palace']);
      await db.delete(supplierHotels).where(inArray(supplierHotels.name, ['Coast Palace']));
    }
  });
});
