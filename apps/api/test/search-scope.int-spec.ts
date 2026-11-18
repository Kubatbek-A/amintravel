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
import type { OfferStudy } from '../src/search/offer-study.js';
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
  'business.kgsRates': KgsRates;
}
const DEFAULTS: SearchSettings = {
  'search.cacheMinutes': 0,
  'search.maxRequestsPerSearch': 6,
  'search.supplierConcurrency': 2,
  'search.priorityPlaces': 20,
  'search.studyHotels': 12,
  'business.kgsRates': { USD: 87.5 },
};

const ISTANBUL = 'TR: Стамбул из Бишкека (GDS)';
const COAST = 'TR: Анталия из Бишкека (GDS: Pegasus Airlines прямой рейс)';
/** The owner's dialogue of 2026-11-18, made smaller: Istanbul cheaper than the coast. */
const HOTELS: ScriptedPrice[] = [
  {
    hotelKey: '3001',
    hotel: 'Kompas Old City',
    price: 900,
    fields: { tour: ISTANBUL, town: 'Султанахмет', townKey: '53' },
  },
  {
    hotelKey: '3002',
    hotel: 'Kompas Bosphorus',
    price: 950,
    fields: { tour: ISTANBUL, town: 'Султанахмет', townKey: '53' },
  },
  {
    hotelKey: '3010',
    hotel: 'Kompas Kemer Beach',
    price: 1_200,
    fields: { tour: COAST, town: 'Кемер', townKey: '51' },
  },
  {
    hotelKey: '3011',
    hotel: 'Kompas Belek Palace',
    price: 1_400,
    fields: { tour: COAST, town: 'Белек', townKey: '54' },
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
 * Kompas: a window departing before the holiday answers at the prices of HOTELS, the window of
 * the New Year dearer by 300 (`over`: none of it, when it has nothing).
 */
const kompasPrices = (params: Record<string, string>, over: readonly ScriptedPrice[] = HOTELS) =>
  pricesAnswer(
    params,
    params['CHECKIN_BEG'] === OVER
      ? over.map((hotel) => ({ ...hotel, price: hotel.price + 300 }))
      : HOTELS,
  );

/**
 * What the AI's list of a search is made of (stage 10, part 3: the owner's dialogue of 2026-11-18
 * — «Турция на Новый год» listed five hotels of Istanbul back before the holiday): the windows of
 * the New Year, the trips that hold it, and the direction of the country asked before the study
 * of the hotels and the candidates of the model's choice.
 */
describe('the AI’s search over the New Year and the directions of a country', () => {
  let kompasFake: FakeSamoServer;
  let crystalFake: FakeSamoServer;
  let app: NestFastifyApplication;
  let db: Db;
  let ids: SearchSuppliers;
  const studied: string[][] = [];
  const study: Pick<OfferStudy, 'study'> = {
    study: (offers) => {
      studied.push(offers.map((offer) => offer.hotelName));
      return Promise.resolve(new Map());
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
  const answerAll = () => {
    kompasFake.reply('SearchTour_PRICES', (params) => kompasPrices(params));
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
    answerAll();
  });

  afterEach(() => {
    kompasFake.reset();
    crystalFake.reset();
    studied.length = 0;
    answerAll();
  });

  afterAll(async () => {
    await db.delete(priorityHotels).where(inArray(priorityHotels.name, ['Kompas Belek Palace']));
    if (searchIds.length > 0) await db.delete(searches).where(inArray(searches.id, searchIds));
    await clearSearchCatalog(db, ids);
    await app.close();
    await kompasFake.close();
    await crystalFake.close();
  });

  it('asks the departures over the New Year in a window of their own, and the direction with the prices «от» instead of a mixed list', async () => {
    const found = await search(owner({ childrenAges: [6] }));

    expect(windowsAsked()).toEqual([
      [BEFORE, `${YEAR}1225`],
      [OVER, `${YEAR}1231`],
    ]);
    expect(found.total).toBe(8);
    expect(found.offers).toEqual([]);
    expect(found.picks).toEqual({});
    // The trips over the New Year only: dearer by 300.
    expect(found.directions).toEqual([
      {
        name: 'Стамбул',
        resorts: ['Султанахмет'],
        hotels: 2,
        price: 1_200,
        currency: 'USD',
        priceKgs: 105_000,
        tours: [ISTANBUL],
        departureTimes: ['18:00', '22:30'],
      },
      {
        name: 'Анталия',
        resorts: ['Белек', 'Кемер'],
        hotels: 2,
        price: 1_500,
        currency: 'USD',
        priceKgs: 131_250,
        tours: [COAST],
        departureTimes: ['18:00', '22:30'],
      },
    ]);
    // The family's hotels are not studied for a direction nobody chose.
    expect(studied).toEqual([]);
  });

  it('lists the direction chosen from the cache of the search — no request more —, the trips over the New Year, and the price before the holiday', async () => {
    const query = owner({ adults: 3 });
    const cache = { 'search.cacheMinutes': 30 };
    await search(query, NEW_YEAR, cache);
    const asked = priceRequests(kompasFake.requests).length;

    const chosen = await search(
      query,
      { ...NEW_YEAR, direction: 'побережье Антальи', destination: 'Турция' },
      cache,
    );

    expect(priceRequests(kompasFake.requests)).toHaveLength(asked);
    expect(chosen.cached).toBe(true);
    expect(chosen.directions).toBeUndefined();
    expect(chosen.direction).toBe('Анталия');
    expect(listed(chosen)).toEqual([
      ['Kompas Kemer Beach', `${YEAR}-12-26`, 6],
      ['Kompas Belek Palace', `${YEAR}-12-26`, 6],
    ]);
    // 1 200 back on the 30th: a tenth cheaper than 1 500 at least.
    expect(chosen.beforeNewYear).toEqual({
      price: 1_200,
      currency: 'USD',
      priceKgs: 105_000,
      checkIn: `${YEAR}-12-24`,
      nights: 6,
    });
    expect(chosen.newYearMissed).toBeUndefined();
    // The destination alone names a direction too: no question.
    const named = await search(query, { ...NEW_YEAR, destination: 'Кемер' }, cache);
    expect(named.direction).toBe('Анталия');
  });

  it('lists the trips back before the holiday when none holds the New Year, and says so', async () => {
    kompasFake.reply('SearchTour_PRICES', (params) => kompasPrices(params, []));

    const asked = await search(owner({ adults: 4 }));
    expect(asked.directions?.map((one) => one.name)).toEqual(['Стамбул', 'Анталия']);
    expect(asked.newYearMissed).toBe(true);

    const found = await search(owner({ adults: 4 }), { ...NEW_YEAR, direction: 'Анталия' });
    expect(listed(found)).toEqual([
      ['Kompas Kemer Beach', `${YEAR}-12-24`, 6],
      ['Kompas Belek Palace', `${YEAR}-12-24`, 6],
    ]);
    expect(found.newYearMissed).toBe(true);
    expect(found.beforeNewYear).toBeUndefined();
  });

  it('studies the family’s hotels of the direction chosen only, and gives the model the candidates of it', async () => {
    const query = owner({ childrenAges: [6], adults: 1 });
    const question = await search(query, { ...NEW_YEAR, candidates: true });
    expect(question.candidates).toBeUndefined();
    expect(studied).toEqual([]);

    const found = await search(query, {
      ...NEW_YEAR,
      candidates: true,
      direction: 'Анталия',
      pageSize: 1,
    });
    expect(studied).toEqual([['Kompas Kemer Beach', 'Kompas Belek Palace']]);
    expect(found.candidates?.offers.map((offer) => offer.hotelName)).toEqual([
      'Kompas Kemer Beach',
      'Kompas Belek Palace',
    ]);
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
    expect(plain.directions?.map((one) => one.price)).toEqual([900, 1_200]);
  });

  it('tells the cheapest offer beside a list of the agency hotels of the direction chosen, not of another', async () => {
    await db
      .insert(priorityHotels)
      .values([{ country: 'Турция', name: 'Kompas Belek Palace', first: true }]);

    const found = await search(owner({ adults: 6 }), {
      ...NEW_YEAR,
      direction: 'Анталия',
      pageSize: 1,
    });

    expect(listed(found).map(([hotel]) => hotel)).toEqual(['Kompas Belek Palace']);
    // Istanbul over the New Year is 1 200: the coast's 1 500 is told.
    expect(found.cheapestOther).toMatchObject({ price: 1_500, resort: 'Кемер' });
  });

  it('does not apply the New Year to dates in January: no holiday in the trip asked, none missed', async () => {
    const january = owner({
      adults: 8,
      checkIn: { from: `${YEAR + 1}-01-01`, to: `${YEAR + 1}-01-10` },
    });
    const found = await search(january);

    expect(found.newYearMissed).toBeUndefined();
    expect(found.directions?.map((one) => one.name)).toEqual(['Стамбул', 'Анталия']);
    expect(windowsAsked()).toEqual([
      [`${YEAR + 1}0101`, `${YEAR + 1}0105`],
      [`${YEAR + 1}0106`, `${YEAR + 1}0110`],
    ]);
  });

  it('tells the price «от» and the hotels of a direction without the hotels for adults only, when a younger child travels', async () => {
    await db
      .insert(priorityHotels)
      .values([{ country: 'Турция', name: 'Kompas Old City', adultsOnlyFrom: 18 }]);
    try {
      const found = await search(owner({ adults: 9, childrenAges: [6] }));

      // Old City (1 200 over the New Year) is for adults: Istanbul starts at Bosphorus, 1 250.
      expect(found.directions?.map((one) => [one.name, one.hotels, one.price])).toEqual([
        ['Стамбул', 1, 1_250],
        ['Анталия', 2, 1_500],
      ]);
    } finally {
      await db.delete(priorityHotels).where(inArray(priorityHotels.name, ['Kompas Old City']));
    }
  });

  it('tells the price before the holiday against the cheapest trip over it of the direction, not against the list of the agency hotels', async () => {
    await db
      .insert(priorityHotels)
      .values([{ country: 'Турция', name: 'Kompas Belek Palace', first: true }])
      .onConflictDoNothing();
    try {
      // Over the New Year: Kemer 1 500, Belek (the agency's, the list) 1 700. Before it: Kemer at
      // `before`.
      const withBefore = (before: number) => {
        kompasFake.reply('SearchTour_PRICES', (params) =>
          pricesAnswer(
            params,
            HOTELS.map((hotel) =>
              params['CHECKIN_BEG'] === OVER
                ? { ...hotel, price: hotel.price + 300 }
                : { ...hotel, price: hotel.hotelKey === '3010' ? before : hotel.price },
            ),
          ),
        );
      };
      const ask = (adults: number) =>
        search(owner({ adults }), { ...NEW_YEAR, direction: 'Анталия', pageSize: 1 });

      // 1 400 is not a tenth below 1 500, the cheapest of the direction — though it is below 1 700.
      withBefore(1_400);
      const dear = await ask(10);
      expect(listed(dear).map(([hotel]) => hotel)).toEqual(['Kompas Belek Palace']);
      expect(dear.beforeNewYear).toBeUndefined();
      withBefore(1_300);
      expect((await ask(11)).beforeNewYear).toMatchObject({ price: 1_300 });
    } finally {
      await db.delete(priorityHotels).where(inArray(priorityHotels.name, ['Kompas Belek Palace']));
    }
  });

  it('asks the agency hotels in the window of the holiday only, so the coast comes to the question, however early the window before it answers', async () => {
    await db.insert(supplierHotels).values([
      {
        supplierId: ids.kompas,
        externalId: '1050',
        countryExternalId: '6',
        resortExternalId: '50',
        name: 'Coast Palace',
        stars: '*****',
        starGroupKeys: ['5'],
      },
      {
        supplierId: ids.crystalbay,
        externalId: '2050',
        countryExternalId: '60',
        resortExternalId: '500',
        name: 'Coast Palace',
        stars: '*****',
        starGroupKeys: ['5'],
      },
    ]);
    await db
      .insert(priorityHotels)
      .values([{ country: 'Турция', name: 'Coast Palace', first: true }]);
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
      expect(found.directions?.map((one) => one.name)).toEqual(['Стамбул', 'Анталия']);
    } finally {
      await db.delete(priorityHotels).where(inArray(priorityHotels.name, ['Coast Palace']));
      await db.delete(supplierHotels).where(inArray(supplierHotels.name, ['Coast Palace']));
    }
  });
});
