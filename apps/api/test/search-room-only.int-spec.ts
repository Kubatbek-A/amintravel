import type { KgsRates, SearchQuery } from '@amin/contracts';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { inArray } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { Db } from '../src/db/client.js';
import { DATABASE } from '../src/db/database.module.js';
import { searches, supplierMeals, suppliers } from '../src/db/schema.js';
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
import { FakeSamoServer } from './support/fake-samo-server.js';
import {
  clearSearchCatalog,
  daysFromToday,
  pricesAnswer,
  type ScriptedPrice,
  type SearchSuppliers,
  seedSearchCatalog,
} from './support/search-catalog.js';

const KOMPAS_TOKEN = 'fake-samo-token-room-only-kompas';
const CRYSTAL_TOKEN = 'fake-samo-token-room-only-crystal';

/** The settings a search reads; no cache; the rest — their defaults. */
const SETTINGS_OF: Record<string, unknown> = {
  'search.cacheMinutes': 0,
  'search.maxRequestsPerSearch': 80,
  'search.supplierConcurrency': 8,
  'search.priorityPlaces': 20,
  'search.studyHotels': 0,
  'business.kgsRates': { USD: 87.5 } satisfies KgsRates,
  'search.countrySuppliers': { main: 'Kompas', countries: '' },
};

/** Kompas Five without a meal and with all inclusive; Kompas Four without a meal only. */
const BOTH: ScriptedPrice[] = [
  {
    hotelKey: '1001',
    hotel: 'Kompas Five',
    price: 500,
    star: '*****',
    fields: { id: '0xro-1001', meal: 'RO', mealGroup: 'ROOM ONLY' },
  },
  {
    hotelKey: '1001',
    hotel: 'Kompas Five',
    price: 800,
    star: '*****',
    fields: { id: '0xai-1001' },
  },
  {
    hotelKey: '1002',
    hotel: 'Kompas Four',
    price: 600,
    fields: { id: '0xro-1002', meal: 'Room Only' },
  },
];
const ROOM_ONLY = BOTH.filter((price) => price.fields?.['meal'] !== undefined);

/**
 * The AI's search without the offers of no meal (stage 10, part 42 — the owner of 01.12.2026: «room
 * only никогда не добавляем в подборку. только когда клиент просит»): left out unless asked, kept
 * when there is nothing else, the panel's search as before, the near dates without them.
 */
describe('the AI’s search without the offers of no meal (stage 10, part 42)', () => {
  let kompasFake: FakeSamoServer;
  let crystalFake: FakeSamoServer;
  let app: NestFastifyApplication;
  let db: Db;
  let ids: SearchSuppliers;
  let prices: ScriptedPrice[] = BOTH;
  const lines: { fields: Record<string, unknown>; message: string }[] = [];
  const logger: SearchLogger = {
    info: (fields, message) => lines.push({ fields, message }),
    warn: (fields, message) => lines.push({ fields, message }),
    error: (fields, message) => lines.push({ fields, message }),
  };
  const searchIds: string[] = [];

  const service = () =>
    new SearchService(
      app.get(SuppliersService),
      app.get(SearchCatalog),
      app.get(SearchStore),
      {
        get: (key: string) =>
          Promise.resolve(SETTINGS_OF[key] ?? app.get(SettingsService).get(key as never)),
      },
      logger,
      5_000,
      app.get(HotelMatches),
      app.get(KompasPages),
      app.get(HotelLinks),
      app.get(PriorityHotels),
      NO_STUDY,
    );
  const query = (meals: string[] = []): SearchQuery => ({
    departure: 'Бишкек',
    country: 'Турция',
    resorts: [],
    checkIn: { from: daysFromToday(70), to: daysFromToday(70) },
    nights: { from: 7, to: 7 },
    adults: 2,
    childrenAges: [],
    meals,
    stars: [],
  });
  const search = async (
    options: SearchOptions = { forAi: true, pageSize: 5 },
    meals: string[] = [],
  ): Promise<AiSearchResults> => {
    const found = await service().search(query(meals), options);
    if (found.kind !== 'results') throw new Error(`expected results, got ${found.kind}`);
    searchIds.push(found.searchId);
    return found;
  };
  const offersOf = (found: AiSearchResults) =>
    found.offers.map((offer) => [offer.hotel, offer.meal, offer.price]).sort();
  const searchDone = () => lines.find((line) => line.message === 'search done')?.fields ?? {};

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
    // Kompas's meal group without a meal (stage 10, part 42: the meals asked of the supplier).
    await db
      .insert(supplierMeals)
      .values({ supplierId: ids.kompas, externalId: '125', name: 'Room Only' });
  });

  afterEach(() => {
    kompasFake.reset();
    crystalFake.reset();
    lines.length = 0;
    prices = BOTH;
  });

  afterAll(async () => {
    if (searchIds.length > 0) await db.delete(searches).where(inArray(searches.id, searchIds));
    await clearSearchCatalog(db, ids);
    await app.close();
    await kompasFake.close();
    await crystalFake.close();
  });

  const replies = () => {
    kompasFake.reply('SearchTour_PRICES', (params) => pricesAnswer(params, prices));
    crystalFake.reply('SearchTour_PRICES', (params) => pricesAnswer(params, []));
  };

  it('leaves them out of the AI’s search: a hotel without a meal only is gone, the other by its meal', async () => {
    replies();
    const found = await search();

    expect(offersOf(found)).toEqual([['Kompas Five', 'UAI', 800]]);
    expect(found.total).toBe(1);
    expect(found.onlyRoomOnly).toBeUndefined();
    expect(searchDone()).toMatchObject({ roomOnly: 2 });
  });

  it('keeps every one when the customer asked for them', async () => {
    replies();
    const found = await search({ forAi: true, pageSize: 5, withRoomOnly: true });

    expect(found.total).toBe(3);
    expect(found.onlyRoomOnly).toBeUndefined();
    expect(searchDone()['roomOnly']).toBeUndefined();
  });

  it('keeps every one when there is nothing else, and says so', async () => {
    prices = ROOM_ONLY;
    replies();
    const found = await search();

    expect(offersOf(found)).toEqual([
      ['Kompas Five', 'RO', 500],
      ['Kompas Four', 'Room Only', 600],
    ]);
    expect(found.onlyRoomOnly).toBe(true);
    expect(searchDone()).toMatchObject({ onlyRoomOnly: true });
  });

  it('leaves the panel’s search as it was', async () => {
    replies();
    const found = await search({ pageSize: 5 });

    expect(found.total).toBe(3);
    expect(found.onlyRoomOnly).toBeUndefined();
  });

  it('gives the near dates without them', async () => {
    replies();
    const found = await search();
    const near = await service().nearDates(query(), found.suppliers, {
      days: 0,
      nights: { from: 7, to: 7 },
    });

    expect(near?.rows.map((row) => row.price)).toEqual([800]);
  });

  it('asks the supplier only the meals with a meal, so that a cheaper row without one does not hide the breakfast', async () => {
    // As SAMO: the cheapest row of a hotel of the meals asked — Kompas Four's breakfast is the
    // second row of the hotel, behind a cheaper one without a meal.
    const cheapRoomOnly = (row: ScriptedPrice) => row.fields?.['id'] === '0xro-1002';
    const four: ScriptedPrice[] = [
      ...BOTH.slice(0, 2),
      { ...BOTH[2]!, fields: { id: '0xro-1002', meal: 'Room Only' } },
      {
        hotelKey: '1002',
        hotel: 'Kompas Four',
        price: 900,
        fields: { id: '0xbb-1002', meal: 'BB' },
      },
    ];
    kompasFake.reply('SearchTour_PRICES', (params) =>
      pricesAnswer(
        params,
        four.filter((row) => params['MEALS'] === undefined || !cheapRoomOnly(row)),
      ),
    );
    crystalFake.reply('SearchTour_PRICES', (params) => pricesAnswer(params, []));
    const found = await search();

    const asked = kompasFake.requests.find((one) => one.params['MEALS'] !== undefined);
    expect(asked?.params['MEALS']).toBe('126,127');
    expect(offersOf(found)).toEqual([
      ['Kompas Five', 'UAI', 800],
      ['Kompas Four', 'BB', 900],
    ]);
    // Asked for them, the supplier is asked no meals.
    kompasFake.requests.length = 0;
    await search({ forAi: true, pageSize: 5, withRoomOnly: true }, ['Room Only']);
    expect(kompasFake.requests.every((one) => one.params['MEALS'] !== '126,127')).toBe(true);
  });
});
