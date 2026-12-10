import {
  ApiErrorSchema,
  PanelChargesResponseSchema,
  PanelHotelOptionsResponseSchema,
  SearchErrorCode,
  SearchRowsResponseSchema,
  type SearchPanelRequestInput,
  type SearchPanelResponse,
  SearchPanelResponseSchema,
  SearchProgressResponseSchema,
  SearchResponseSchema,
} from '@amin/contracts';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { eq } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { Db } from '../src/db/client.js';
import { DATABASE } from '../src/db/database.module.js';
import { hotelMatches, searches, suppliers } from '../src/db/schema.js';
import { signIn, type SignedInManager } from './support/auth.js';
import { createTestApp } from './support/create-test-app.js';
import { type FakeSamoReply, FakeSamoServer } from './support/fake-samo-server.js';
import {
  clearSearchCatalog,
  daysFromToday,
  pricesAnswer,
  type ScriptedPrice,
  seedSearchCatalog,
  type SearchSuppliers,
} from './support/search-catalog.js';

/*
 * The «Поиск туров» page (stage 10, part 45 — the owner, 2026-12-01: «как поиск на tourvisor.ru»):
 * every supplier at once, one card of a hotel of two suppliers, the suppliers that have no tours or
 * did not answer, the meal of a class and above, the suppliers ticked, who has answered while the
 * search runs, the required extras of the variants shown, every variant of one hotel, the later
 * pages, the hotels of the form by name.
 */

const KOMPAS_TOKEN = 'fake-samo-token-search-panel-kompas';
const CRYSTAL_TOKEN = 'fake-samo-token-search-panel-crystal';
const KOMPAS_HOTELS: ScriptedPrice[] = [
  { hotelKey: '1001', hotel: 'Kompas Five', price: 900, star: '*****' },
  { hotelKey: '1002', hotel: 'Kompas Four', price: 700, star: '****' },
];
/** Kompas Four at Crystal Bay, under its own name, cheaper. */
const CRYSTAL_HOTELS: ScriptedPrice[] = [
  { hotelKey: '2001', hotel: 'Crystal Four', price: 650, star: '4*' },
];

describe('the «Поиск туров» page (stage 10, part 45)', () => {
  let kompasFake: FakeSamoServer;
  let crystalFake: FakeSamoServer;
  let app: NestFastifyApplication;
  let db: Db;
  let ids: SearchSuppliers;
  let manager: SignedInManager;
  let admin: SignedInManager;
  /** Each test its own dates: no search is another's from the cache. */
  let from = 40;

  const queryOf = (fields: Partial<SearchPanelRequestInput> = {}): SearchPanelRequestInput => {
    from += 3;
    return {
      departure: 'Бишкек',
      country: 'Турция',
      checkIn: { from: daysFromToday(from), to: daysFromToday(from + 1) },
      nights: { from: 7, to: 7 },
      adults: 2,
      ...fields,
    };
  };
  const call = (
    method: 'GET' | 'POST',
    url: string,
    payload?: object,
    cookie: string | null = manager.cookie,
  ) =>
    app.inject({
      method,
      url: `/api${url}`,
      headers: cookie === null ? {} : { cookie },
      ...(payload === undefined ? {} : { payload }),
    });
  const search = async (body: SearchPanelRequestInput, cookie: string = manager.cookie) => {
    const res = await call('POST', '/search', body, cookie);
    expect(res.statusCode).toBe(200);
    const found = SearchResponseSchema.parse(res.json());
    if (found.kind !== 'results') throw new Error(`expected results, got ${found.kind}`);
    return found;
  };
  const panelOf = async (searchId: string): Promise<SearchPanelResponse> => {
    const res = await call('GET', `/searches/${searchId}/panel`);
    expect(res.statusCode).toBe(200);
    return SearchPanelResponseSchema.parse(res.json());
  };
  const prices = (fake: FakeSamoServer) =>
    fake.requests.filter((request) => request.action === 'SearchTour_PRICES');
  const answerAll = () => {
    kompasFake.reply('SearchTour_PRICES', (params) => pricesAnswer(params, KOMPAS_HOTELS));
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
    // Crystal Four is Kompas Four (the night's matching of the hotels).
    await db.insert(hotelMatches).values({
      supplierId: ids.crystalbay,
      externalId: '2001',
      twinSupplierId: ids.kompas,
      twinExternalId: '1002',
      score: 1,
    });
    manager = await signIn(app, { role: 'manager' });
    admin = await signIn(app, { role: 'admin' });
    answerAll();
  });

  afterEach(() => {
    kompasFake.reset();
    crystalFake.reset();
    answerAll();
  });

  afterAll(async () => {
    await db.delete(hotelMatches).where(eq(hotelMatches.supplierId, ids.crystalbay));
    await clearSearchCatalog(db, ids);
    await app.close();
    await kompasFake.close();
    await crystalFake.close();
  });

  it('needs a session for each of its routes', async () => {
    const id = '0199a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b';
    for (const [method, url, payload] of [
      ['GET', `/searches/${id}/panel`, undefined],
      ['POST', `/searches/${id}/charges`, { offerIds: [id] }],
      ['POST', `/searches/${id}/hotel-more`, { hotelKey: 'x' }],
      ['GET', `/search/progress/${id}`, undefined],
      ['GET', '/search/hotels?country=Турция&q=Kompas', undefined],
      ['GET', `/searches/${id}/rows`, undefined],
    ] as const) {
      const res = await call(method, url, payload, null);
      expect(res.statusCode, `${method} ${url}`).toBe(401);
    }
  });

  it('shows a hotel of both suppliers as one card with the variants of both, by its cheapest', async () => {
    const found = await search(queryOf());
    const panel = await panelOf(found.searchId);

    const key = `${ids.kompas}:1002`;
    expect(panel.hotels.map((hotel) => [hotel.key, hotel.name])).toEqual([
      [key, 'Kompas Four'],
      [`${ids.kompas}:1001`, 'Kompas Five'],
    ]);
    const four = panel.offers.filter((offer) => offer.hotelKey === key);
    expect(four.map((offer) => [offer.supplier, offer.price])).toEqual([
      ['crystalbay', 650],
      ['kompas', 700],
    ]);
    expect(panel.suppliers.map((status) => [status.supplier, status.outcome])).toEqual([
      ['kompas', 'ok'],
      ['crystalbay', 'ok'],
    ]);
    expect(panel.offers[0]).toMatchObject({ flightKind: 'charter', charges: null });
    expect(panel.truncated).toBe(false);
    expect(panel.query.country).toBe('Турция');
  });

  it('tells a supplier that failed apart, the offers of the other shown', async () => {
    crystalFake.reply('SearchTour_PRICES', { status: 500 });
    const panel = await panelOf((await search(queryOf())).searchId);

    expect(panel.partial).toBe(true);
    expect(panel.suppliers[1]).toMatchObject({ supplier: 'crystalbay', outcome: 'failed' });
    expect(new Set(panel.offers.map((offer) => offer.supplier))).toEqual(new Set(['kompas']));
  });

  it('tells a supplier without the country from the city as «no_route»', async () => {
    const panel = await panelOf((await search(queryOf({ country: 'Египет' }))).searchId);

    expect(panel.suppliers.map((status) => [status.supplier, status.skipReason])).toEqual([
      ['kompas', null],
      ['crystalbay', 'no_route'],
    ]);
    expect(crystalFake.requests).toEqual([]);
  });

  it('asks the meal groups of «AI и лучше» and drops a lower meal; «BB и лучше» lets no RO through', async () => {
    const meals = (meal: string) =>
      kompasFake.reply('SearchTour_PRICES', (params) =>
        pricesAnswer(params, [
          { ...KOMPAS_HOTELS[0]!, fields: { meal: 'RO', mealKey: '1' } },
          { ...KOMPAS_HOTELS[1]!, fields: { meal, mealKey: '126' } },
        ]),
      );
    meals('AI');
    const panel = await panelOf(
      (await search(queryOf({ mealFrom: 'breakfast', suppliers: ['kompas'] }))).searchId,
    );

    expect(prices(kompasFake)[0]!.params['MEALS']).toBe('126,127');
    expect(panel.offers.map((offer) => [offer.hotel, offer.meal])).toEqual([['Kompas Four', 'AI']]);
    // A supplier with no meal group of the class is not asked.
    const crystal = await search(queryOf({ mealFrom: 'ultra_all_inclusive' }));
    expect(crystal.suppliers[1]).toMatchObject({ outcome: 'not_searched', skipReason: 'meals' });
  });

  it('asks only the suppliers ticked, and tells nothing of the others', async () => {
    const found = await search(queryOf({ suppliers: ['crystalbay'] }));

    expect(prices(kompasFake)).toEqual([]);
    expect(found.suppliers.map((status) => status.supplier)).toEqual(['crystalbay']);
  });

  it('tells who has answered under the id the page named, while the search runs', async () => {
    const progressId = '0199a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a77';
    kompasFake.reply('SearchTour_PRICES', (params): FakeSamoReply => ({
      ...pricesAnswer(params, KOMPAS_HOTELS),
      delayMs: 700,
    }));
    const running = call('POST', '/search', queryOf({ progressId }));
    // Crystal Bay answers at once, Kompas in 0,7 s.
    await new Promise((resolve) => setTimeout(resolve, 400));
    const during = SearchProgressResponseSchema.parse(
      (await call('GET', `/search/progress/${progressId}`)).json(),
    );
    await running;
    const after = SearchProgressResponseSchema.parse(
      (await call('GET', `/search/progress/${progressId}`)).json(),
    );

    expect(during.suppliers.map((status) => status.supplier)).toEqual(['crystalbay']);
    expect(after.suppliers.map((status) => [status.supplier, status.outcome])).toEqual([
      ['crystalbay', 'ok'],
      ['kompas', 'ok'],
    ]);
  });

  it('gives the total with a required extra of the variants asked, kept for the panel after', async () => {
    kompasFake.reply('SearchTour_ADDITIONAL_SERVICES', {
      json: {
        SearchTour_ADDITIONAL_SERVICES: [
          {
            id: 5,
            name: 'Другое',
            services: [
              {
                id: 90211,
                name: 'TR: NEW YEAR GALA DINNER',
                title: 'TR: NEW YEAR GALA DINNER',
                dateBeg: '20261231',
                dateEnd: '20261231',
                Required: 1,
                Packet: 0,
                price: '200',
                currency: 'USD',
                currencyKey: 2,
              },
            ],
          },
        ],
      },
    });
    const found = await search(queryOf({ suppliers: ['kompas'] }));
    const four = found.offers.find((offer) => offer.hotel === 'Kompas Four')!;

    const res = await call('POST', `/searches/${found.searchId}/charges`, { offerIds: [four.id] });

    expect(res.statusCode).toBe(200);
    expect(PanelChargesResponseSchema.parse(res.json()).charges[four.id]).toMatchObject({
      status: 'found',
      total: 900,
      currency: 'USD',
      required: [{ name: 'TR: NEW YEAR GALA DINNER', amount: 200, currency: 'USD' }],
    });
    const panel = await panelOf(found.searchId);
    expect(panel.offers.find((offer) => offer.id === four.id)?.charges).toMatchObject({
      total: 900,
    });
  });

  it('asks no extras of an offer of another search', async () => {
    const one = await search(queryOf({ suppliers: ['kompas'] }));
    const other = await search(queryOf({ suppliers: ['kompas'] }));

    const res = await call('POST', `/searches/${other.searchId}/charges`, {
      offerIds: [one.offers[0]!.id],
    });

    expect(PanelChargesResponseSchema.parse(res.json()).charges).toEqual({});
    expect(
      kompasFake.requests.filter((request) => request.action === 'SearchTour_ADDITIONAL_SERVICES'),
    ).toEqual([]);
  });

  it('finds every variant of one hotel at each supplier that has it', async () => {
    const found = await search(queryOf());
    kompasFake.reset();
    crystalFake.reset();
    answerAll();

    const res = await call('POST', `/searches/${found.searchId}/hotel-more`, {
      hotelKey: `${ids.kompas}:1002`,
    });

    expect(res.statusCode).toBe(200);
    const panel = SearchPanelResponseSchema.parse(res.json());
    expect(prices(kompasFake).every((request) => request.params['HOTELS'] === '1002')).toBe(true);
    expect(prices(crystalFake).every((request) => request.params['HOTELS'] === '2001')).toBe(true);
    expect(new Set(panel.offers.map((offer) => offer.hotelKey))).toEqual(
      new Set([`${ids.kompas}:1002`]),
    );
    expect(new Set(panel.offers.map((offer) => offer.supplier))).toEqual(
      new Set(['kompas', 'crystalbay']),
    );

    const missing = await call('POST', `/searches/${found.searchId}/hotel-more`, {
      hotelKey: `${ids.kompas}:9999`,
    });
    expect(missing.statusCode).toBe(404);
    expect(ApiErrorSchema.parse(missing.json()).code).toBe(SearchErrorCode.hotelNotInSearch);
  });

  it('keeps the meal and the suppliers of the form under a hotel: no RO, no supplier unticked', async () => {
    const found = await search(queryOf());
    kompasFake.reset();
    crystalFake.reset();
    kompasFake.reply('SearchTour_PRICES', (params) =>
      pricesAnswer(params, [
        { ...KOMPAS_HOTELS[1]!, fields: { meal: 'RO', mealKey: '1' } },
        { ...KOMPAS_HOTELS[1]!, fields: { meal: 'BB', mealKey: '125' } },
      ]),
    );
    crystalFake.reply('SearchTour_PRICES', (params) => pricesAnswer(params, CRYSTAL_HOTELS));

    const res = await call('POST', `/searches/${found.searchId}/hotel-more`, {
      hotelKey: `${ids.kompas}:1002`,
      mealFrom: 'breakfast',
      suppliers: ['kompas'],
    });

    expect(res.statusCode).toBe(200);
    const panel = SearchPanelResponseSchema.parse(res.json());
    expect(crystalFake.requests).toEqual([]);
    expect(panel.offers.some((offer) => offer.meal === 'RO')).toBe(false);
    expect(panel.offers.some((offer) => offer.supplier === 'crystalbay')).toBe(false);
  });

  it('searches the hotels the form names only, at each supplier by its own of them', async () => {
    const options = await call(
      'GET',
      `/search/hotels?country=${encodeURIComponent('Турция')}&q=Four`,
    );
    const hotels = PanelHotelOptionsResponseSchema.parse(options.json()).hotels;
    const four = hotels.find((hotel) => hotel.key === `${ids.kompas}:1002`)!;
    expect(four.at).toEqual(
      expect.arrayContaining([
        { supplierId: ids.kompas, hotelExternalId: '1002' },
        { supplierId: ids.crystalbay, hotelExternalId: '2001' },
      ]),
    );

    const found = await search(queryOf({ hotels: [four] }));

    expect(prices(kompasFake).every((request) => request.params['HOTELS'] === '1002')).toBe(true);
    // The answer's first page of a search of hotels is a date each; the page reads them all.
    const panel = await panelOf(found.searchId);
    expect(new Set(panel.offers.map((offer) => offer.hotel))).toEqual(
      new Set(['Crystal Four', 'Kompas Four']),
    );
  });

  it('reads the later pages of each window for «Найти больше туров», the first only otherwise', async () => {
    // Kompas: three pages of each window, a hotel of its own on each later page.
    const paged = () =>
      kompasFake.reply('SearchTour_PRICES', (params) => {
        const page = Number(params['PRICEPAGE'] ?? '1');
        const hotels =
          page === 1
            ? KOMPAS_HOTELS
            : [{ hotelKey: `10${page}0`, hotel: `Kompas Page ${page}`, price: 1_000 + page }];
        const { json } = pricesAnswer(params, hotels) as {
          json: { SearchTour_PRICES: Record<string, unknown> };
        };
        return {
          json: {
            SearchTour_PRICES: { ...json.SearchTour_PRICES, pager: { current: page, total: 3 } },
          },
        };
      });
    paged();
    const query = queryOf({ suppliers: ['kompas'] });
    await search(query);
    const firstOnly = prices(kompasFake).map((request) => request.params['PRICEPAGE'] ?? '1');
    kompasFake.reset();
    paged();
    const more = await search({ ...query, more: true });

    expect(new Set(firstOnly)).toEqual(new Set(['1']));
    expect(prices(kompasFake).map((request) => request.params['PRICEPAGE'] ?? '1')).toContain('2');
    expect(more.cached).toBe(false);
    const panel = await panelOf(more.searchId);
    expect(panel.offers.map((offer) => offer.hotel)).toEqual(
      expect.arrayContaining(['Kompas Page 2', 'Kompas Page 3']),
    );
  });

  // Stage 10, part 83 (the owner, 2026-12-10: the green rows of Kompas not in «Поиск туров»).
  it("counts the rows of each supplier's answers and keeps the dropped for the administrator alone", async () => {
    const row = (
      hotelKey: string,
      hotel: string,
      price: number,
      fields: Record<string, unknown> = {},
    ): ScriptedPrice => ({ hotelKey, hotel, price, star: '4*', fields });
    kompasFake.reply('SearchTour_PRICES', (params) => {
      const answer = pricesAnswer(params, [
        row('1001', 'Kompas Five', 900),
        row('1101', 'Al Maha Regency Hotel Suites*', 1148, { stopSpog: '1' }),
        row('1102', 'Copthorne Hotel Sharjah*', 1179, { stopSale: 'Y' }),
        row('1103', 'GSS Palace Hotel*', 1184, { hotelAvailability: 'NNNN' }),
        row('1104', 'Queen Elizabeth 2 Hotel*', 1199, {
          freights: { econom: { in: 'N', out: 'Y' } },
        }),
        row('1105', 'Al Seef Hotel*', 1200, { townKey: '' }),
      ]);
      const page = (answer.json as { SearchTour_PRICES: Record<string, unknown> })
        .SearchTour_PRICES;
      return {
        json: {
          SearchTour_PRICES: {
            ...page,
            searchKey: 'CAT_1$42#dynamic_7',
            pager: { current: 1, total: 3 },
          },
        },
      };
    });
    const found = await search(queryOf({ suppliers: ['kompas'] }), admin.cookie);
    const url = `/searches/${found.searchId}/rows`;

    // The answers of the search and of its page say nothing of the rows.
    expect(found.suppliers[0]).not.toHaveProperty('rows');
    const panel = await call('GET', `/searches/${found.searchId}/panel`);
    expect(panel.json<{ suppliers: object[] }>().suppliers[0]).not.toHaveProperty('rows');
    // A manager may not read them.
    const refused = await call('GET', url);
    expect(refused.statusCode).toBe(403);
    expect(ApiErrorSchema.parse(refused.json()).code).toBe('FORBIDDEN');

    const res = await call('GET', url, undefined, admin.cookie);
    expect(res.statusCode).toBe(200);
    const rows = SearchRowsResponseSchema.parse(res.json());
    expect(rows.searchId).toBe(found.searchId);
    const kompas = rows.suppliers.find((one) => one.supplier === 'kompas')!;
    expect(kompas.report).toMatchObject({
      rows: 6,
      kept: 1,
      reasons: {
        unreadable: 1,
        stop_spog: 1,
        stop_flag: 1,
        hotel_no_rooms: 1,
        flight_there_no: 1,
      },
      unreadable: { townKey: 1 },
      oddFlags: { 'stopSale="Y" stopSpog=""': 1 },
      dynamic: true,
      pages: { read: 1, total: 3 },
    });
    expect(kompas.report!.samples.map((sample) => [sample.hotel, sample.reason])).toEqual([
      ['Al Seef Hotel*', 'unreadable'],
      ['Al Maha Regency Hotel Suites*', 'stop_spog'],
      ['Copthorne Hotel Sharjah*', 'stop_flag'],
      ['GSS Palace Hotel*', 'hotel_no_rooms'],
      ['Queen Elizabeth 2 Hotel*', 'flight_there_no'],
    ]);
    expect(kompas.report!.samples[1]).toMatchObject({
      field: null,
      price: 1148,
      currency: 'USD',
      raw: { stopSale: '""', stopSpog: '"1"', hotelAvailability: '"YYYY"' },
    });
    // The variant kept is shown.
    const shown = await panelOf(found.searchId);
    expect(shown.offers.map((offer) => offer.hotel)).toEqual(['Kompas Five']);
    // No search of that id: 404.
    const missing = await call(
      'GET',
      '/searches/0199a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b/rows',
      undefined,
      admin.cookie,
    );
    expect(missing.statusCode).toBe(404);
  });

  it("keeps the rows of an administrator's search only, and asks the suppliers again for him", async () => {
    const body = queryOf({ suppliers: ['kompas'] });
    const stored = async (searchId: string) => {
      const [row] = await db.select().from(searches).where(eq(searches.id, searchId));
      return row!.supplierResults;
    };
    // A manager's search keeps no rows in `supplier_results`.
    const byManager = await search(body);
    expect((await stored(byManager.searchId)).some((status) => 'rows' in status)).toBe(false);
    const asked = prices(kompasFake).length;
    // The administrator who meets that search in the cache is not given it: the suppliers are asked.
    const byAdmin = await search(body, admin.cookie);
    expect(byAdmin.searchId).not.toBe(byManager.searchId);
    expect(prices(kompasFake).length).toBeGreaterThan(asked);
    expect((await stored(byAdmin.searchId)).some((status) => 'rows' in status)).toBe(true);
    // The search he made is the cache of the next one, a manager's too.
    const again = await search(body, admin.cookie);
    expect(again.searchId).toBe(byAdmin.searchId);
    expect((await search(body)).searchId).toBe(byAdmin.searchId);
  });

  it('answers 404 for the panel of a search that does not exist', async () => {
    const res = await call('GET', '/searches/0199a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b/panel');

    expect(res.statusCode).toBe(404);
    expect(ApiErrorSchema.parse(res.json()).code).toBe(SearchErrorCode.searchNotFound);
  });
});
