import {
  ApiErrorSchema,
  type PanelHotelListQuery,
  type PanelHotelListResponse,
  PanelHotelListResponseSchema,
} from '@amin/contracts';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { and, eq, inArray } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Db } from '../src/db/client.js';
import { DATABASE } from '../src/db/database.module.js';
import { hotelMatches, priorityHotels, supplierHotels, suppliers } from '../src/db/schema.js';
import { HotelMatches } from '../src/hotels/hotel-matches.js';
import { PriorityHotels } from '../src/priority-hotels/priority-hotels.js';
import { HOTEL_LIST_CACHE_MS, SearchHotelList } from '../src/search/search-hotel-list.js';
import { SearchOptionsService } from '../src/search/search-options.js';
import { SuppliersService } from '../src/suppliers/suppliers.service.js';
import { signIn, type SignedInManager } from './support/auth.js';
import { createTestApp } from './support/create-test-app.js';
import {
  clearSearchCatalog,
  type SearchSuppliers,
  seedSearchCatalog,
} from './support/search-catalog.js';

/** Never called: the list comes from the catalog alone. */
const BASE_URL = 'http://127.0.0.1:9';
/** The agency's hotel of a test (priority_hotels). */
const AGENCY = 'Kompas Four';

const at = (supplierId: string, hotelExternalId: string) => ({ supplierId, hotelExternalId });
const names = (response: PanelHotelListResponse) => response.hotels.map((hotel) => hotel.name);

/**
 * The list of hotels of the search form (stage 10, part 50) over the small catalog of both
 * suppliers (support/search-catalog.ts): Kompas sells Turkey from Bishkek and Osh (Kompas Five in
 * Antalya, Kompas Four in Kemer), Crystal Bay from Bishkek only (Crystal Four in its Antalya) —
 * here Kompas Four at Crystal Bay (`hotel_matches`), as the daily matching would pair them. Each
 * test gets a service of its own, so the cache of one test does not answer the next.
 */
describe('the list of hotels of the search form', () => {
  let app: NestFastifyApplication;
  let db: Db;
  let ids: SearchSuppliers;
  let manager: SignedInManager;
  let service: SearchHotelList;

  const both = () => [ids.kompas, ids.crystalbay];
  const list = (query: Partial<PanelHotelListQuery> = {}, limit?: number) =>
    service.list({ departure: 'Бишкек', country: 'Турция', ...query }, limit);

  beforeAll(async () => {
    app = await createTestApp({
      env: {
        SUPPLIER_1_BASE_URL: BASE_URL,
        SUPPLIER_1_API_TOKEN: 'fake-samo-token-hotel-list-1',
        SUPPLIER_2_BASE_URL: BASE_URL,
        SUPPLIER_2_API_TOKEN: 'fake-samo-token-hotel-list-2',
      },
    });
    db = app.get<Db>(DATABASE);
    const rows = await db.select().from(suppliers);
    ids = {
      kompas: rows.find((row) => row.code === 'kompas')!.id,
      crystalbay: rows.find((row) => row.code === 'crystalbay')!.id,
    };
    manager = await signIn(app, { role: 'manager' });
  });

  beforeEach(async () => {
    await seedSearchCatalog(db, ids);
    await db.delete(hotelMatches).where(inArray(hotelMatches.supplierId, both()));
    await db.insert(hotelMatches).values({
      supplierId: ids.crystalbay,
      externalId: '2001',
      twinSupplierId: ids.kompas,
      twinExternalId: '1002',
      score: 1,
    });
    service = new SearchHotelList(
      db,
      new SearchOptionsService(db, app.get(SuppliersService)),
      app.get(HotelMatches),
      app.get(PriorityHotels),
    );
  });

  afterEach(async () => {
    vi.useRealTimers();
    await db.update(suppliers).set({ enabled: true }).where(inArray(suppliers.id, both()));
    await db.delete(priorityHotels).where(eq(priorityHotels.name, AGENCY));
  });

  afterAll(async () => {
    await db.delete(hotelMatches).where(inArray(hotelMatches.supplierId, both()));
    await clearSearchCatalog(db, ids);
    await app.close();
  });

  describe('GET /api/search/hotel-list', () => {
    const TURKEY = `?departure=${encodeURIComponent('Бишкек')}&country=${encodeURIComponent('Турция')}`;
    const get = (url: string, cookie: string | undefined) =>
      app.inject({
        method: 'GET',
        url: `/api/search/hotel-list${url}`,
        headers: cookie === undefined ? {} : { cookie },
      });

    it('needs a session', async () => {
      const res = await get(TURKEY, undefined);

      expect(res.statusCode).toBe(401);
    });

    it('is open to a manager and to an administrator', async () => {
      const admin = await signIn(app, { role: 'admin' });
      for (const who of [manager, admin]) {
        const res = await get(TURKEY, who.cookie);

        expect(res.statusCode, who.manager.role).toBe(200);
        expect(names(PanelHotelListResponseSchema.parse(res.json()))).toEqual([
          'Kompas Five',
          'Kompas Four',
        ]);
      }
    });

    it('takes one resort or several from the address', async () => {
      const kemer = `&resorts=${encodeURIComponent('Кемер')}`;
      const antalya = `&resorts=${encodeURIComponent('Анталья')}`;

      const one = await get(`${TURKEY}${kemer}`, manager.cookie);
      const two = await get(`${TURKEY}${kemer}${antalya}`, manager.cookie);

      expect(names(PanelHotelListResponseSchema.parse(one.json()))).toEqual(['Kompas Four']);
      expect(names(PanelHotelListResponseSchema.parse(two.json()))).toEqual([
        'Kompas Five',
        'Kompas Four',
      ]);
    });

    it.each([
      ['a request without a country', `?departure=${encodeURIComponent('Бишкек')}`],
      ['an empty resort', `${TURKEY}&resorts=`],
    ])('refuses %s', async (_name, url) => {
      const res = await get(url, manager.cookie);

      expect(res.statusCode).toBe(400);
      expect(ApiErrorSchema.parse(res.json()).code).toBe('VALIDATION_FAILED');
    });
  });

  it('lists every hotel of the direction, a hotel of both suppliers once with its other name', async () => {
    expect(await list()).toEqual({
      hotels: [
        {
          key: `${ids.kompas}:1001`,
          name: 'Kompas Five',
          stars: '5*',
          resort: 'Анталья',
          aliases: [],
          agency: null,
          at: [at(ids.kompas, '1001')],
        },
        {
          key: `${ids.kompas}:1002`,
          name: 'Kompas Four',
          stars: '4*',
          resort: 'Кемер',
          aliases: ['Crystal Four'],
          agency: null,
          at: [at(ids.kompas, '1002'), at(ids.crystalbay, '2001')],
        },
      ],
      truncated: false,
    });
  });

  it("puts the agency's hotels first, with their mark", async () => {
    await db.insert(priorityHotels).values({ country: 'Турция', name: AGENCY, first: true });

    const { hotels } = await list();

    expect(hotels.map((hotel) => [hotel.name, hotel.agency])).toEqual([
      ['Kompas Four', 'first'],
      ['Kompas Five', null],
    ]);
  });

  it('narrows by the resorts chosen: a hotel is in each resort any of its suppliers places it in', async () => {
    expect(names(await list({ resorts: ['кемер'] }))).toEqual(['Kompas Four']);
    // Crystal Bay places Kompas Four (its Crystal Four) in Antalya.
    expect(names(await list({ resorts: ['Анталья'] }))).toEqual(['Kompas Five', 'Kompas Four']);
    expect(await list({ resorts: ['Сиде'] })).toEqual({ hotels: [], truncated: false });
  });

  it('takes the hotels of the suppliers that sell the country from the city only', async () => {
    const fromOsh = await list({ departure: 'Ош' });

    expect(fromOsh.hotels.find((hotel) => hotel.name === 'Kompas Four')).toMatchObject({
      aliases: [],
      at: [at(ids.kompas, '1002')],
    });
    expect(await list({ country: 'ОАЭ' })).toEqual({ hotels: [], truncated: false });
    expect(await list({ country: 'Испания' })).toEqual({ hotels: [], truncated: false });
  });

  it('leaves out a supplier switched off and a hotel no longer sold', async () => {
    await db.update(suppliers).set({ enabled: false }).where(eq(suppliers.id, ids.kompas));

    expect(await list()).toEqual({
      hotels: [
        {
          key: `${ids.kompas}:1002`,
          name: 'Crystal Four',
          stars: '4*',
          resort: 'Анталья',
          aliases: [],
          agency: null,
          at: [at(ids.crystalbay, '2001')],
        },
      ],
      truncated: false,
    });

    await db.update(suppliers).set({ enabled: true }).where(eq(suppliers.id, ids.kompas));
    await db
      .update(supplierHotels)
      .set({ active: false })
      .where(and(eq(supplierHotels.supplierId, ids.kompas), eq(supplierHotels.externalId, '1001')));

    expect(names(await list())).toEqual(['Kompas Four']);
  });

  it('bounds the answer, and says that it did', async () => {
    expect(await list({}, 1)).toEqual({
      hotels: [expect.objectContaining({ name: 'Kompas Five' })],
      truncated: true,
    });
  });

  it('keeps the list of a direction five minutes: a catalog change shows after them', async () => {
    // Only the clock is fake: the database driver keeps its real timers.
    vi.useFakeTimers({ toFake: ['Date'] });
    const first = await list();
    await db
      .update(supplierHotels)
      .set({ name: 'Kompas Five Renamed' })
      .where(and(eq(supplierHotels.supplierId, ids.kompas), eq(supplierHotels.externalId, '1001')));

    vi.setSystemTime(Date.now() + HOTEL_LIST_CACHE_MS - 1);
    expect(await list()).toEqual(first);

    vi.setSystemTime(Date.now() + 1);
    expect(names(await list())).toContain('Kompas Five Renamed');
  });
});
