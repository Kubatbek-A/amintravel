import {
  ApiErrorSchema,
  RecheckResponseSchema,
  SearchErrorCode,
  SearchOffersResponseSchema,
  type SearchQueryInput,
  SearchResponseSchema,
  type SearchResults,
} from '@amin/contracts';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { eq, inArray } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { Db } from '../src/db/client.js';
import { DATABASE } from '../src/db/database.module.js';
import { searches, suppliers } from '../src/db/schema.js';
import { signIn, type SignedInManager } from './support/auth.js';
import { createTestApp } from './support/create-test-app.js';
import { FakeSamoServer } from './support/fake-samo-server.js';
import {
  clearSearchCatalog,
  daysFromToday,
  pricesAnswer,
  type ScriptedPrice,
  seedSearchCatalog,
  type SearchSuppliers,
} from './support/search-catalog.js';

const KOMPAS_TOKEN = 'fake-samo-token-search-api-kompas';
const CRYSTAL_TOKEN = 'fake-samo-token-search-api-crystal';
const KOMPAS_HOTELS: ScriptedPrice[] = [
  { hotelKey: '1001', hotel: 'Kompas Five', price: 900, star: '*****' },
  { hotelKey: '1002', hotel: 'Kompas Four', price: 700, star: '****' },
];
const CRYSTAL_HOTELS: ScriptedPrice[] = [{ hotelKey: '2001', hotel: 'Crystal Four', price: 800 }];

type Method = 'GET' | 'POST';

describe('the search routes', () => {
  let kompasFake: FakeSamoServer;
  let crystalFake: FakeSamoServer;
  let app: NestFastifyApplication;
  let db: Db;
  let ids: SearchSuppliers;
  let manager: SignedInManager;
  /** The search every recheck test starts from: made once, in beforeAll. */
  let found: SearchResults;

  const QUERY: SearchQueryInput = {
    departure: 'Бишкек',
    country: 'Турция',
    checkIn: { from: daysFromToday(30), to: daysFromToday(36) },
    nights: { from: 7, to: 10 },
    adults: 2,
  };

  const call = (method: Method, url: string, cookie: string | undefined, payload?: object) =>
    app.inject({
      method,
      url: `/api${url}`,
      headers: cookie === undefined ? {} : { cookie },
      ...(payload === undefined ? {} : { payload }),
    });
  const errorOf = (res: { json: () => unknown }) => ApiErrorSchema.parse(res.json());
  const answer = (fake: FakeSamoServer, hotels: ScriptedPrice[]) =>
    fake.reply('SearchTour_PRICES', (params) => pricesAnswer(params, hotels));
  const recheck = async (offerId: string) => {
    const res = await call('POST', `/offers/${offerId}/recheck`, manager.cookie);
    expect(res.statusCode).toBe(200);
    return RecheckResponseSchema.parse(res.json());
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
    manager = await signIn(app, { role: 'manager' });
    answer(kompasFake, KOMPAS_HOTELS);
    answer(crystalFake, CRYSTAL_HOTELS);
    const res = await call('POST', '/search', manager.cookie, QUERY);
    const body = SearchResponseSchema.parse(res.json());
    if (body.kind !== 'results') throw new Error('the first search found no results');
    found = body;
  });

  afterEach(async () => {
    kompasFake.reset();
    crystalFake.reset();
    answer(kompasFake, KOMPAS_HOTELS);
    answer(crystalFake, CRYSTAL_HOTELS);
    await db
      .update(suppliers)
      .set({ enabled: true })
      .where(inArray(suppliers.id, [ids.kompas, ids.crystalbay]));
  });

  afterAll(async () => {
    await clearSearchCatalog(db, ids);
    await app.close();
    await kompasFake.close();
    await crystalFake.close();
  });

  describe('access', () => {
    const routes = (): [Method, string, object?][] => [
      ['POST', '/search', QUERY],
      ['GET', `/searches/${found.searchId}/offers`],
      ['POST', `/offers/${found.offers[0]!.id}/recheck`],
    ];

    it('needs a session for each route', async () => {
      for (const [method, url, payload] of routes()) {
        const res = await call(method, url, undefined, payload);

        expect(res.statusCode, `${method} ${url}`).toBe(401);
      }
    });

    it('is open to a manager and to an administrator', async () => {
      const admin = await signIn(app, { role: 'admin' });
      for (const who of [manager, admin]) {
        for (const [method, url, payload] of routes()) {
          const res = await call(method, url, who.cookie, payload);

          expect(res.statusCode, `${who.manager.role} ${method} ${url}`).toBe(200);
        }
      }
    });

    it('is refused to a manager who has not replaced an issued password yet', async () => {
      const fresh = await signIn(app, { role: 'manager', mustChangePassword: true });

      const res = await call('POST', '/search', fresh.cookie, QUERY);

      expect(res.statusCode).toBe(403);
      expect(errorOf(res).code).toBe('PASSWORD_CHANGE_REQUIRED');
    });

    it('refuses a search sent from another site, asking nobody', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/api/search',
        headers: { cookie: manager.cookie, origin: 'https://evil.example' },
        payload: QUERY,
      });

      expect(res.statusCode).toBe(403);
      expect(errorOf(res).code).toBe('CROSS_SITE_REQUEST');
      expect(kompasFake.requests).toEqual([]);
    });
  });

  describe('POST /api/search', () => {
    it('answers with the first page of the offers and the state of each supplier, and records who searched', async () => {
      expect(found).toMatchObject({ kind: 'results', partial: false, cached: false, total: 3 });
      // No som rates in the settings of this run: by price, all in dollars.
      expect(found.offers.map((offer) => [offer.hotel, offer.price])).toEqual([
        ['Kompas Four', 700],
        ['Crystal Four', 800],
        ['Kompas Five', 900],
      ]);
      expect(found.suppliers.map((status) => [status.supplier, status.outcome])).toEqual([
        ['kompas', 'ok'],
        ['crystalbay', 'ok'],
      ]);
      const [stored] = await db.select().from(searches).where(eq(searches.id, found.searchId));
      expect(stored?.managerId).toBe(manager.manager.id);
    });

    it('answers a repeated request from the cache', async () => {
      const res = await call('POST', '/search', manager.cookie, { ...QUERY, country: 'турция' });

      const again = SearchResponseSchema.parse(res.json());
      // The earlier test's administrator asked the suppliers again (his search keeps the rows,
      // a manager's does not): the cache gives the latest search of the request, that of either.
      const [first] = await db.select().from(searches).where(eq(searches.id, found.searchId));
      const same = await db
        .select({ id: searches.id })
        .from(searches)
        .where(eq(searches.queryHash, first!.queryHash));
      expect(again).toMatchObject({ cached: true });
      expect(same.map((one) => one.id)).toContain((again as SearchResults).searchId);
      expect(kompasFake.requests).toEqual([]);
    });

    it('answers a name no supplier knows with the names that would work', async () => {
      const res = await call('POST', '/search', manager.cookie, { ...QUERY, country: 'Турци' });

      expect(res.statusCode).toBe(200);
      expect(SearchResponseSchema.parse(res.json())).toEqual({
        kind: 'unknown',
        field: 'country',
        values: ['Турци'],
        options: ['Египет', 'ОАЭ', 'Турция'],
      });
    });

    it.each([
      ['no adults', { adults: 0 }, ['adults']],
      [
        'dates in the wrong order',
        { checkIn: { from: daysFromToday(9), to: daysFromToday(3) } },
        ['checkIn', 'to'],
      ],
      [
        'a date that has passed',
        { checkIn: { from: daysFromToday(-2), to: daysFromToday(3) } },
        ['checkIn', 'from'],
      ],
      [
        'too many resorts',
        { resorts: Array.from({ length: 1_000 }, () => 'Анталья') },
        ['resorts'],
      ],
    ])('refuses %s with the issues of the request', async (_case, change, path) => {
      const res = await call('POST', '/search', manager.cookie, { ...QUERY, ...change });

      expect(res.statusCode).toBe(400);
      const error = errorOf(res);
      expect(error.code).toBe('VALIDATION_FAILED');
      expect(error.issues?.map((issue) => issue.path)).toContainEqual(path);
      expect(kompasFake.requests).toEqual([]);
    });
  });

  describe('GET /api/searches/:id/offers', () => {
    it('gives a page of the offers of a search', async () => {
      const res = await call('GET', `/searches/${found.searchId}/offers?page=1`, manager.cookie);

      expect(res.statusCode).toBe(200);
      expect(SearchOffersResponseSchema.parse(res.json())).toEqual({
        searchId: found.searchId,
        page: 1,
        pageSize: 50,
        total: 3,
        offers: found.offers,
      });
    });

    it('answers 404 for a search that does not exist', async () => {
      const res = await call(
        'GET',
        '/searches/0199a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b/offers',
        manager.cookie,
      );

      expect(res.statusCode).toBe(404);
      expect(errorOf(res).code).toBe(SearchErrorCode.searchNotFound);
    });

    it.each([
      ['an id that is not a UUID', '/searches/42/offers'],
      ['page 0', `/searches/{id}/offers?page=0`],
    ])('answers 400 for %s', async (_case, url) => {
      const res = await call('GET', url.replace('{id}', found.searchId), manager.cookie);

      expect(res.statusCode).toBe(400);
      expect(errorOf(res).code).toBe('VALIDATION_FAILED');
    });
  });

  describe('POST /api/offers/:id/recheck', () => {
    const offerOf = (supplier: string) =>
      found.offers.find((offer) => offer.supplier === supplier)!;

    it('finds the offer at the same price, asking the supplier again', async () => {
      const offer = offerOf('kompas');

      const result = await recheck(offer.id);

      expect(result).toMatchObject({
        offerId: offer.id,
        status: 'same',
        price: offer.price,
        currency: 'USD',
        newPrice: offer.price,
        newCurrency: 'USD',
        error: null,
      });
      expect(kompasFake.requests.map((request) => request.params)).toEqual([
        expect.objectContaining({
          action: 'SearchTour_PRICES',
          HOTELS: '1002',
          CHECKIN_BEG: offer.checkIn.replaceAll('-', ''),
          CHECKIN_END: offer.checkIn.replaceAll('-', ''),
          NIGHTS_FROM: '7',
          NIGHTS_TILL: '7',
        }),
      ]);
    });

    it('reports a new price, and stores nothing', async () => {
      const offer = offerOf('kompas');
      answer(kompasFake, [{ hotelKey: '1002', hotel: 'Kompas Four', price: 745.5, star: '****' }]);

      const result = await recheck(offer.id);

      expect(result).toMatchObject({ status: 'changed', price: 700, newPrice: 745.5 });
      // No som rates in the settings of this run.
      expect(result).toMatchObject({ newPriceKgs: null, kgsRate: null });
      const page = await call('GET', `/searches/${found.searchId}/offers`, manager.cookie);
      expect(SearchOffersResponseSchema.parse(page.json()).offers).toEqual(found.offers);
    });

    it('reports an offer that is gone', async () => {
      kompasFake.reply('SearchTour_PRICES', { samoError: 2, message: 'цен не найдено' });

      expect(await recheck(offerOf('kompas').id)).toMatchObject({
        status: 'unavailable',
        newPrice: null,
        error: null,
      });
    });

    it('cannot confirm the price when the supplier fails', async () => {
      crystalFake.reply('SearchTour_PRICES', { status: 503, raw: 'Service Unavailable' });

      expect(await recheck(offerOf('crystalbay').id)).toMatchObject({
        status: 'unconfirmed',
        error: 'unavailable',
        newPrice: null,
      });
    });

    it('cannot confirm the price of a supplier switched off, and does not ask it', async () => {
      await db.update(suppliers).set({ enabled: false }).where(eq(suppliers.id, ids.kompas));

      expect(await recheck(offerOf('kompas').id)).toMatchObject({
        status: 'unconfirmed',
        error: null,
      });
      expect(kompasFake.requests).toEqual([]);
    });

    it('answers 404 for an offer that does not exist', async () => {
      const res = await call(
        'POST',
        '/offers/0199a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b/recheck',
        manager.cookie,
      );

      expect(res.statusCode).toBe(404);
      expect(errorOf(res).code).toBe(SearchErrorCode.offerNotFound);
    });
  });
});
