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
 * part 74): `GET /api/search/departure-dates` over the small catalog of both suppliers
 * (support/search-catalog.ts — Kompas sells Turkey from Bishkek as `1` → `6`, Crystal Bay as `7` →
 * `60`) and a fake SAMO of each answering `SearchTour_CHECKIN`.
 */

const KOMPAS_TOKEN = 'fake-samo-token-departure-dates-kompas';
const CRYSTAL_TOKEN = 'fake-samo-token-departure-dates-crystal';
const TURKEY = `?departure=${encodeURIComponent('Бишкек')}&country=${encodeURIComponent('Турция')}`;

/** SAMO's answer of `SearchTour_CHECKIN`: the days from `start`, a digit a day (0 — no tour). */
const checkIns = (start: string, valid: string) => ({
  json: { SearchTour_CHECKIN: { start, valid } },
});

describe('the days with departures of the search form (stage 10, part 74)', () => {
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

  it('is open to a manager and to an administrator: the days of both suppliers, then kept', async () => {
    kompasFake.reply('SearchTour_CHECKIN', checkIns('20270110', '0110'));
    crystalFake.reply('SearchTour_CHECKIN', checkIns('20270111', '101'));
    const admin = await signIn(app, { role: 'admin' });

    for (const who of [manager, admin]) {
      const res = await get(TURKEY, who.cookie);

      expect(res.statusCode, who.manager.role).toBe(200);
      expect(PanelDepartureDatesResponseSchema.parse(res.json())).toEqual({
        dates: ['2027-01-11', '2027-01-12', '2027-01-13'],
        suppliers: [
          { supplier: 'kompas', name: 'Kompas', ok: true },
          { supplier: 'crystalbay', name: 'Crystal Bay', ok: true },
        ],
      });
    }
    // Each asked once, by its own ids of Bishkek and Turkey: the second answer was kept.
    expect(checkInRequests(kompasFake).map((request) => request.params)).toEqual([
      expect.objectContaining({ TOWNFROMINC: '1', STATEINC: '6' }),
    ]);
    expect(checkInRequests(crystalFake).map((request) => request.params)).toEqual([
      expect.objectContaining({ TOWNFROMINC: '7', STATEINC: '60' }),
    ]);
  });

  it('answers with the days of one supplier when the other fails, and says which', async () => {
    kompasFake.reply('SearchTour_CHECKIN', checkIns('20270110', '01'));
    crystalFake.reply('SearchTour_CHECKIN', { status: 500 });
    // A service of its own: the routes' one keeps the answers of the test before.
    const dates = new DepartureDates(
      app.get(SearchCatalog, { strict: false }),
      app.get(SuppliersService, { strict: false }),
      app.get(SettingsService, { strict: false }),
      { warn: () => undefined } as unknown as PinoLogger,
    );

    expect(await dates.of('Бишкек', 'Турция')).toEqual({
      dates: ['2027-01-11'],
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
      suppliers: [],
    });
    expect(checkInRequests(kompasFake)).toHaveLength(0);
  });

  it('refuses a request without the country', async () => {
    const res = await get(`?departure=${encodeURIComponent('Бишкек')}`);

    expect(res.statusCode).toBe(400);
    expect(ApiErrorSchema.parse(res.json()).code).toBe('VALIDATION_FAILED');
  });
});
