import {
  ApiErrorSchema,
  type SearchOptionsQuery,
  SearchOptionsResponseSchema,
} from '@amin/contracts';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { and, eq, inArray } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Db } from '../src/db/client.js';
import { DATABASE } from '../src/db/database.module.js';
import { supplierDepartures, supplierMeals, suppliers } from '../src/db/schema.js';
import {
  SEARCH_OPTIONS_CACHE_ENTRIES,
  SEARCH_OPTIONS_CACHE_MS,
  SearchOptionsService,
} from '../src/search/search-options.js';
import { SuppliersService } from '../src/suppliers/suppliers.service.js';
import { signIn, type SignedInManager } from './support/auth.js';
import { createTestApp } from './support/create-test-app.js';
import {
  clearSearchCatalog,
  type SearchSuppliers,
  seedSearchCatalog,
} from './support/search-catalog.js';

/** Never called: the lists come from the catalog alone. */
const BASE_URL = 'http://127.0.0.1:9';

/**
 * The lists of the search form over the small catalog of both suppliers (support/search-catalog.ts).
 * Each test gets a service of its own, so the cache of one test does not answer the next; the
 * route is checked through the application's own service.
 */
describe('the lists of the search form', () => {
  let app: NestFastifyApplication;
  let db: Db;
  let ids: SearchSuppliers;
  let manager: SignedInManager;
  let service: SearchOptionsService;

  const options = (query: SearchOptionsQuery = {}) => service.options(query);
  const switchOff = (...supplierIds: string[]) =>
    db.update(suppliers).set({ enabled: false }).where(inArray(suppliers.id, supplierIds));

  beforeAll(async () => {
    app = await createTestApp({
      env: {
        SUPPLIER_1_BASE_URL: BASE_URL,
        SUPPLIER_1_API_TOKEN: 'fake-samo-token-search-options-1',
        SUPPLIER_2_BASE_URL: BASE_URL,
        SUPPLIER_2_API_TOKEN: 'fake-samo-token-search-options-2',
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
    service = new SearchOptionsService(db, app.get(SuppliersService));
  });

  afterEach(async () => {
    await db
      .update(suppliers)
      .set({ enabled: true })
      .where(inArray(suppliers.id, [ids.kompas, ids.crystalbay]));
  });

  afterAll(async () => {
    await clearSearchCatalog(db, ids);
    await app.close();
  });

  describe('GET /api/search/options', () => {
    const get = (url: string, cookie: string | undefined) =>
      app.inject({
        method: 'GET',
        url: `/api/search/options${url}`,
        headers: cookie === undefined ? {} : { cookie },
      });

    it('needs a session', async () => {
      const res = await get('', undefined);

      expect(res.statusCode).toBe(401);
    });

    it('is open to a manager and to an administrator', async () => {
      const admin = await signIn(app, { role: 'admin' });
      for (const who of [manager, admin]) {
        const res = await get('?departure=Бишкек&country=Турция', who.cookie);

        expect(res.statusCode, who.manager.role).toBe(200);
        expect(SearchOptionsResponseSchema.parse(res.json())).toEqual({
          departures: ['Бишкек', 'Ош'],
          countries: ['Египет', 'ОАЭ', 'Турция'],
          resorts: ['Анталья', 'Кемер'],
          meals: ['AI', 'UAI'],
          stars: [4, 5],
          suppliers: [
            { code: 'kompas', name: 'Kompas' },
            { code: 'crystalbay', name: 'Crystal Bay' },
          ],
          unavailable: null,
        });
      }
    });

    it.each([
      ['a country without a departure city', '?country=Турция', [['country']]],
      ['an empty name', '?departure=', [['departure']]],
      ['a name over the limit', `?departure=${'x'.repeat(101)}`, [['departure']]],
    ])('refuses %s with the issues of the request', async (_name, url, paths) => {
      const res = await get(url, manager.cookie);

      expect(res.statusCode).toBe(400);
      const error = ApiErrorSchema.parse(res.json());
      expect(error.code).toBe('VALIDATION_FAILED');
      expect(error.issues?.map((issue) => issue.path)).toEqual(paths);
    });
  });

  it('lists the active departure cities and meal groups of both suppliers, each name once', async () => {
    expect(await options()).toEqual({
      departures: ['Бишкек', 'Ош'],
      countries: [],
      resorts: [],
      meals: ['AI', 'UAI'],
      stars: [],
      suppliers: [
        { code: 'kompas', name: 'Kompas' },
        { code: 'crystalbay', name: 'Crystal Bay' },
      ],
      unavailable: null,
    });
  });

  it('lists the countries sold from a city, whatever the case or the alphabet of its name', async () => {
    expect((await options({ departure: ' бишкек ' })).countries).toEqual([
      'Египет',
      'ОАЭ',
      'Турция',
    ]);
    // Kompas's route from Osh to Egypt is inactive.
    expect((await options({ departure: 'Osh' })).countries).toEqual(['Турция']);
    expect((await options({ departure: 'Алматы' })).countries).toEqual([]);
  });

  it('lists the active resorts and the stars of the hotels of a country sold from the city', async () => {
    const turkey = await options({ departure: 'Бишкек', country: 'turkey' });
    const emirates = await options({ departure: 'Бишкек', country: 'ОАЭ' });
    const fromOsh = await options({ departure: 'Ош', country: 'Египет' });

    // Kompas's Side is inactive; Antalya of both suppliers is one name.
    expect(turkey).toMatchObject({ resorts: ['Анталья', 'Кемер'], stars: [4, 5] });
    expect(emirates).toMatchObject({ resorts: [], stars: [] });
    expect(fromOsh).toMatchObject({ countries: ['Турция'], resorts: [], stars: [] });
  });

  it('leaves out a supplier that is switched off, at once', async () => {
    await options({ departure: 'Бишкек', country: 'Турция' });
    await switchOff(ids.kompas);

    expect(await options({ departure: 'Бишкек', country: 'Турция' })).toEqual({
      departures: ['Бишкек'],
      countries: ['ОАЭ', 'Турция'],
      resorts: ['Анталья'],
      meals: ['AI'],
      stars: [4],
      suppliers: [{ code: 'crystalbay', name: 'Crystal Bay' }],
      unavailable: null,
    });
  });

  it('says that no supplier can be searched, or that their catalogs are empty', async () => {
    await switchOff(ids.kompas);
    await db.delete(supplierDepartures).where(eq(supplierDepartures.supplierId, ids.crystalbay));

    expect(await options({ departure: 'Бишкек' })).toEqual({
      departures: [],
      countries: [],
      resorts: [],
      meals: [],
      stars: [],
      suppliers: [],
      unavailable: 'no_catalog',
    });

    await switchOff(ids.crystalbay);

    expect((await options()).unavailable).toBe('no_suppliers');
  });

  describe('the cache', () => {
    const dropUai = () =>
      db
        .update(supplierMeals)
        .set({ active: false })
        .where(and(eq(supplierMeals.supplierId, ids.kompas), eq(supplierMeals.name, 'UAI')));

    afterEach(() => {
      vi.useRealTimers();
    });

    it('keeps the lists of a form state for a minute: a catalog change shows after it', async () => {
      // Only the clock is fake: the database driver keeps its real timers.
      vi.useFakeTimers({ toFake: ['Date'] });
      const first = await options();
      await dropUai();

      vi.setSystemTime(Date.now() + SEARCH_OPTIONS_CACHE_MS - 1);
      expect(await options()).toEqual(first);

      vi.setSystemTime(Date.now() + 1);
      expect((await options()).meals).toEqual(['AI']);
    });

    it(`keeps ${SEARCH_OPTIONS_CACHE_ENTRIES} form states, the oldest going first`, async () => {
      const departures = Array.from(
        { length: SEARCH_OPTIONS_CACHE_ENTRIES + 1 },
        (_, index) => `Город ${index}`,
      );
      const before = (await options({ departure: departures[0] })).meals;
      for (const departure of departures.slice(1)) await options({ departure });
      await dropUai();

      // The first state was pushed out by the last one; the second is still kept.
      expect((await options({ departure: departures[0] })).meals).toEqual(['AI']);
      expect((await options({ departure: departures[2] })).meals).toEqual(before);
    });
  });
});
