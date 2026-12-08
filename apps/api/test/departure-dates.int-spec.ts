import { ApiErrorSchema, PanelDepartureDatesResponseSchema } from '@amin/contracts';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import type { PinoLogger } from 'nestjs-pino';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { Db } from '../src/db/client.js';
import { DATABASE } from '../src/db/database.module.js';
import { suppliers } from '../src/db/schema.js';
import { DepartureDates } from '../src/search/departure-dates.js';
import { SearchCatalog } from '../src/search/search-catalog.js';
import { SettingsService } from '../src/settings/settings.service.js';
import { SuppliersService } from '../src/suppliers/suppliers.service.js';
import { signIn, type SignedInManager } from './support/auth.js';
import { createTestApp } from './support/create-test-app.js';
import { FakeSamoServer } from './support/fake-samo-server.js';
import {
  clearSearchCatalog,
  type SearchSuppliers,
  seedSearchCatalog,
} from './support/search-catalog.js';

/*
 * The days with departures of a direction for the calendar of the «Поиск туров» form (stage 10,
 * part 74; part 75 — the seats of each day for the party of the form): `GET
 * /api/search/departure-dates` over the small catalog of both suppliers (support/search-catalog.ts
 * — Kompas sells Turkey from Bishkek as `1` → `6`, Crystal Bay as `7` → `60`) and a fake SAMO of
 * each answering `SearchTour_CHECKIN`.
 */

const KOMPAS_TOKEN = 'fake-samo-token-departure-dates-kompas';
const CRYSTAL_TOKEN = 'fake-samo-token-departure-dates-crystal';
const TURKEY = `?departure=${encodeURIComponent('Бишкек')}&country=${encodeURIComponent('Турция')}`;

/** SAMO's answer of `SearchTour_CHECKIN`: the days from `start`, a digit a day (0 — no tour). */
const checkIns = (start: string, valid: string) => ({
  json: { SearchTour_CHECKIN: { start, valid } },
});

describe('the days with departures of the search form (stage 10, parts 74 and 75)', () => {
  let kompasFake: FakeSamoServer;
  let crystalFake: FakeSamoServer;
  let app: NestFastifyApplication;
  let db: Db;
  let ids: SearchSuppliers;
  let manager: SignedInManager;

  const get = (query: string, cookie: string | null = manager.cookie) =>
    app.inject({
      method: 'GET',
      url: `/api/search/departure-dates${query}`,
      headers: cookie === null ? {} : { cookie },
    });
  const checkInRequests = (fake: FakeSamoServer) =>
    fake.requests.filter((request) => request.action === 'SearchTour_CHECKIN');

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
  });

  afterEach(() => {
    kompasFake.reset();
    crystalFake.reset();
  });

  afterAll(async () => {
    await clearSearchCatalog(db, ids);
    await app.close();
    await kompasFake.close();
    await crystalFake.close();
  });

  it('needs a session', async () => {
    const res = await get(TURKEY, null);

    expect(res.statusCode).toBe(401);
  });

  it('is open to a manager and to an administrator: the seats of each day for the party, the best of both suppliers, then kept', async () => {
    // Kompas from 10.01: 11 — not known, 12 — few, 13 — none left, 15 — a digit not explained.
    kompasFake.reply('SearchTour_CHECKIN', checkIns('20270110', '013706'));
    // Crystal Bay from 11.01: 11 — seats on the charter, 12 — on a scheduled flight.
    crystalFake.reply('SearchTour_CHECKIN', checkIns('20270111', '25'));
    const admin = await signIn(app, { role: 'admin' });

    for (const who of [manager, admin]) {
      const res = await get(`${TURKEY}&adults=2&children=1`, who.cookie);

      expect(res.statusCode, who.manager.role).toBe(200);
      expect(PanelDepartureDatesResponseSchema.parse(res.json())).toEqual({
        dates: ['2027-01-11', '2027-01-12', '2027-01-13', '2027-01-15'],
        days: [
          { date: '2027-01-11', seats: 'seats' },
          { date: '2027-01-12', seats: 'seats' },
          { date: '2027-01-13', seats: 'none' },
          { date: '2027-01-15', seats: 'unknown' },
        ],
        suppliers: [
          { supplier: 'kompas', name: 'Kompas', ok: true },
          { supplier: 'crystalbay', name: 'Crystal Bay', ok: true },
        ],
      });
    }
    // Each asked once, by its own ids of Bishkek and Turkey and the party: the second answer was kept.
    expect(checkInRequests(kompasFake).map((request) => request.params)).toEqual([
      expect.objectContaining({ TOWNFROMINC: '1', STATEINC: '6', ADULT: '2', CHILD: '1' }),
    ]);
    expect(checkInRequests(crystalFake).map((request) => request.params)).toEqual([
      expect.objectContaining({ TOWNFROMINC: '7', STATEINC: '60', ADULT: '2', CHILD: '1' }),
    ]);
  });

  it('asks again for another party, and for two adults when the request does not say (an older page)', async () => {
    kompasFake.reply('SearchTour_CHECKIN', checkIns('20270110', '01'));
    crystalFake.reply('SearchTour_CHECKIN', checkIns('20270110', '03'));

    const res = await get(TURKEY);

    expect(res.statusCode).toBe(200);
    expect(PanelDepartureDatesResponseSchema.parse(res.json())).toMatchObject({
      dates: ['2027-01-11'],
      days: [{ date: '2027-01-11', seats: 'few' }],
    });
    expect(checkInRequests(kompasFake).map((request) => request.params)).toEqual([
      expect.objectContaining({ ADULT: '2', CHILD: '0' }),
    ]);
    expect((await get(`${TURKEY}&adults=3&children=0`)).statusCode).toBe(200);
    expect(checkInRequests(kompasFake).map((request) => request.params['ADULT'])).toEqual([
      '2',
      '3',
    ]);
  });

  it('answers with the days of one supplier when the other fails, and says which', async () => {
    kompasFake.reply('SearchTour_CHECKIN', checkIns('20270110', '02'));
    crystalFake.reply('SearchTour_CHECKIN', { status: 500 });
    // A service of its own: the routes' one keeps the answers of the tests before.
    const dates = new DepartureDates(
      app.get(SearchCatalog, { strict: false }),
      app.get(SuppliersService, { strict: false }),
      app.get(SettingsService, { strict: false }),
      { warn: () => undefined } as unknown as PinoLogger,
    );

    expect(await dates.of('Бишкек', 'Турция', { adults: 2, children: 0 })).toEqual({
      dates: ['2027-01-11'],
      days: [{ date: '2027-01-11', seats: 'seats' }],
      suppliers: [
        { supplier: 'kompas', name: 'Kompas', ok: true },
        { supplier: 'crystalbay', name: 'Crystal Bay', ok: false },
      ],
    });
  });

  it('answers with no day and no supplier for a country nobody sells from the city', async () => {
    const res = await get(
      `?departure=${encodeURIComponent('Бишкек')}&country=${encodeURIComponent('Атлантида')}`,
    );

    expect(res.statusCode).toBe(200);
    expect(PanelDepartureDatesResponseSchema.parse(res.json())).toEqual({
      dates: [],
      days: [],
      suppliers: [],
    });
    expect(checkInRequests(kompasFake)).toHaveLength(0);
  });

  it.each([
    ['without the country', `?departure=${encodeURIComponent('Бишкек')}`],
    ['with no adult', `${TURKEY}&adults=0`],
    ['with four children', `${TURKEY}&children=4`],
  ])('refuses a request %s', async (_name, query) => {
    const res = await get(query);

    expect(res.statusCode).toBe(400);
    expect(ApiErrorSchema.parse(res.json()).code).toBe('VALIDATION_FAILED');
  });
});
