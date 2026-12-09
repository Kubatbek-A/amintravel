import { ApiErrorSchema, PanelDeparturePricesResponseSchema } from '@amin/contracts';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { Db } from '../src/db/client.js';
import { DATABASE } from '../src/db/database.module.js';
import { suppliers } from '../src/db/schema.js';
import { lastDayOfMonth } from '../src/search/departure-prices.js';
import { signIn, type SignedInManager } from './support/auth.js';
import { createTestApp } from './support/create-test-app.js';
import { type FakeSamoReply, FakeSamoServer } from './support/fake-samo-server.js';
import {
  clearSearchCatalog,
  daysFromToday,
  pricesAnswer,
  type SearchSuppliers,
  seedSearchCatalog,
} from './support/search-catalog.js';

/*
 * The prices of the days of a month for the calendar of the «Поиск туров» form (stage 10, part 77):
 * `GET /api/search/departure-prices` over the small catalog of both suppliers
 * (support/search-catalog.ts — Kompas sells Turkey from Bishkek as `1` → `6`, Crystal Bay as `7` →
 * `60`) and a fake SAMO of each answering `SearchTour_PRICES` by date.
 */

const KOMPAS_TOKEN = 'fake-samo-token-departure-prices-kompas';
const CRYSTAL_TOKEN = 'fake-samo-token-departure-prices-crystal';
/** A month all ahead: its first day is at least two weeks from today. */
const MONTH = daysFromToday(45).slice(0, 7);
const day = (n: number) => `${MONTH}-${String(n).padStart(2, '0')}`;
const TURKEY = `?departure=${encodeURIComponent('Бишкек')}&country=${encodeURIComponent('Турция')}`;

/** A tour of a day as a supplier prices it. */
interface DayPrice {
  date: string;
  price: number;
  currency?: string;
  fields?: Record<string, unknown>;
}

/** SAMO's answer by date: a row a day of `days` within the range asked, cheapest first. */
const byDate =
  (hotelKey: string, hotel: string, days: readonly DayPrice[]) =>
  (params: Record<string, string>): FakeSamoReply => {
    const iso = (value = '') => `${value.slice(0, 4)}-${value.slice(4, 6)}-${value.slice(6, 8)}`;
    const from = iso(params['CHECKIN_BEG']);
    const to = iso(params['CHECKIN_END']);
    return pricesAnswer(
      params,
      days
        .filter((one) => one.date >= from && one.date <= to)
        .sort((one, other) => one.price - other.price)
        .map((one) => ({
          hotelKey,
          hotel,
          price: one.price,
          ...(one.currency === undefined ? {} : { currency: one.currency }),
          fields: {
            id: `0x${hotelKey}-${one.date}`,
            checkIn: one.date.replaceAll('-', ''),
            ...one.fields,
          },
        })),
    );
  };

describe('the prices of the days of the calendar (stage 10, part 77)', () => {
  let kompasFake: FakeSamoServer;
  let crystalFake: FakeSamoServer;
  let app: NestFastifyApplication;
  let db: Db;
  let ids: SearchSuppliers;
  let manager: SignedInManager;

  const get = (query: string, cookie: string | null = manager.cookie) =>
    app.inject({
      method: 'GET',
      url: `/api/search/departure-prices${query}`,
      headers: cookie === null ? {} : { cookie },
    });
  const priceRequests = (fake: FakeSamoServer) =>
    fake.requests.filter((request) => request.action === 'SearchTour_PRICES');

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
    const res = await get(`${TURKEY}&month=${MONTH}`, null);

    expect(res.statusCode).toBe(401);
  });

  it('is open to a manager and to an administrator: the cheapest of each day of both suppliers, a request a month each, then kept', async () => {
    kompasFake.reply(
      'SearchTour_PRICES',
      byDate('1002', 'Kompas Four', [
        { date: day(3), price: 700 },
        { date: day(10), price: 1000 },
        { date: day(12), price: 990 },
      ]),
    );
    crystalFake.reply(
      'SearchTour_PRICES',
      byDate('2001', 'Crystal Four', [
        { date: day(10), price: 950 },
        { date: day(12), price: 950 },
      ]),
    );
    const admin = await signIn(app, { role: 'admin' });
    const query = `${TURKEY}&month=${MONTH}&adults=2&ages=5&nightsFrom=7&nightsTo=9`;

    for (const who of [manager, admin]) {
      const res = await get(query, who.cookie);

      expect(res.statusCode, who.manager.role).toBe(200);
      const answer = PanelDeparturePricesResponseSchema.parse(res.json());
      expect(answer.month).toBe(MONTH);
      expect(
        answer.days.map(({ date, price, currency, supplier }) => [date, price, currency, supplier]),
      ).toEqual([
        [day(3), 700, 'USD', 'kompas'],
        [day(10), 950, 'USD', 'crystalbay'],
        [day(12), 950, 'USD', 'crystalbay'],
      ]);
      expect(answer.suppliers).toEqual([
        expect.objectContaining({ supplier: 'kompas', name: 'Kompas', ok: true }),
        expect.objectContaining({ supplier: 'crystalbay', name: 'Crystal Bay', ok: true }),
      ]);
    }
    // Each asked once — the second answer was kept — by its own ids, by date (128), the whole
    // month, the flags of the search, the party and the nights of the form.
    const asked = {
      CHECKIN_BEG: `${MONTH.replace('-', '')}01`,
      CHECKIN_END: lastDayOfMonth(MONTH).replaceAll('-', ''),
      NIGHTS_FROM: '7',
      NIGHTS_TILL: '9',
      ADULT: '2',
      CHILD: '1',
      AGES: '5',
      PARTITION_PRICE: '128',
      FREIGHT: '1',
      FILTER: '1',
    };
    expect(priceRequests(kompasFake).map((request) => request.params)).toEqual([
      expect.objectContaining({ TOWNFROMINC: '1', STATEINC: '6', ...asked }),
    ]);
    expect(priceRequests(crystalFake).map((request) => request.params)).toEqual([
      expect.objectContaining({ TOWNFROMINC: '7', STATEINC: '60', ...asked }),
    ]);
  });

  it('asks a month refused as too wide again in halves, and says a supplier that failed', async () => {
    kompasFake.reply('SearchTour_PRICES', (params) =>
      params['CHECKIN_BEG']?.endsWith('01') === true &&
      params['CHECKIN_END'] === lastDayOfMonth(MONTH).replaceAll('-', '')
        ? { samoError: 101, message: 'Уменьшите интервал дат' }
        : byDate('1002', 'Kompas Four', [
            { date: day(4), price: 640 },
            { date: day(20), price: 610 },
          ])(params),
    );
    crystalFake.reply('SearchTour_PRICES', { status: 500 });

    // Other nights than the tests before: their answers are kept.
    const res = await get(`${TURKEY}&month=${MONTH}&nightsFrom=8&nightsTo=8`);

    expect(res.statusCode).toBe(200);
    const answer = PanelDeparturePricesResponseSchema.parse(res.json());
    expect(answer.days.map((one) => [one.date, one.price])).toEqual([
      [day(4), 640],
      [day(20), 610],
    ]);
    expect(answer.suppliers).toEqual([
      expect.objectContaining({ supplier: 'kompas', name: 'Kompas', ok: true }),
      expect.objectContaining({ supplier: 'crystalbay', name: 'Crystal Bay', ok: false }),
    ]);
    expect(priceRequests(kompasFake).map((request) => request.params['CHECKIN_END'])).toEqual([
      lastDayOfMonth(MONTH).replaceAll('-', ''),
      `${MONTH.replace('-', '')}15`,
      lastDayOfMonth(MONTH).replaceAll('-', ''),
    ]);
  });

  // Stage 10, part 79 — the owner, 2026-12-09: China from Almaty, every day of December grey, the
  // search found a tour of 23.12. The cheapest row of a day by date had no room in the hotel.
  it('asks the hotels of a day whose cheapest row by date is not sold as the search of the page asks them, and prices the day by a hotel dearer', async () => {
    const compact = (date: string) => date.replaceAll('-', '');
    kompasFake.reply('SearchTour_PRICES', (params) =>
      params['PARTITION_PRICE'] === '128'
        ? byDate('1002', 'Kompas Four', [
            { date: day(5), price: 300, fields: { hotelAvailability: 'NNNN' } },
            { date: day(7), price: 500 },
          ])(params)
        : pricesAnswer(params, [
            {
              hotelKey: '1002',
              hotel: 'Kompas Four',
              price: 300,
              fields: { id: '0x1002-5', checkIn: compact(day(5)), hotelAvailability: 'NNNN' },
            },
            {
              hotelKey: '1003',
              hotel: '4 города Китая',
              price: 2483.72,
              fields: { id: '0x1003-5', checkIn: compact(day(5)), hotelAvailability: '   R' },
            },
          ]),
    );
    crystalFake.reply('SearchTour_PRICES', byDate('2001', 'Crystal Four', []));

    const res = await get(`${TURKEY}&month=${MONTH}&nightsFrom=9&nightsTo=9`);

    expect(res.statusCode).toBe(200);
    const answer = PanelDeparturePricesResponseSchema.parse(res.json());
    expect(answer.days.map((one) => [one.date, one.price, one.supplier])).toEqual([
      [day(5), 2483.72, 'kompas'],
      [day(7), 500, 'kompas'],
    ]);
    expect(answer.unchecked).toEqual([]);
    expect(answer.suppliers[0]).toEqual({
      supplier: 'kompas',
      name: 'Kompas',
      ok: true,
      counts: { rows: 2, dropped: 1, topUps: 1, toppedUp: 1, unchecked: 0 },
    });
    // By date the month, then the day alone a row a hotel — PARTITION_PRICE=32, as the search.
    expect(
      priceRequests(kompasFake).map(({ params }) => [
        params['PARTITION_PRICE'],
        params['CHECKIN_BEG'],
        params['CHECKIN_END'],
        params['PRICEPAGE'],
        params['FREIGHT'],
        params['FILTER'],
      ]),
    ).toEqual([
      ['128', `${MONTH.replace('-', '')}01`, compact(lastDayOfMonth(MONTH)), '1', '1', '1'],
      ['32', compact(day(5)), compact(day(5)), '1', '1', '1'],
    ]);
  });

  it('leaves a day unchecked, not grey, when the hotels of the day have a second page the top-up does not read', async () => {
    kompasFake.reply('SearchTour_PRICES', (params) => {
      if (params['PARTITION_PRICE'] === '128') {
        return byDate('1002', 'Kompas Four', [
          { date: day(5), price: 300, fields: { hotelAvailability: 'NNNN' } },
        ])(params);
      }
      const page = pricesAnswer(params, [
        {
          hotelKey: '1002',
          hotel: 'Kompas Four',
          price: 300,
          fields: { hotelAvailability: 'NNNN' },
        },
      ]);
      const body = page.json as { SearchTour_PRICES: Record<string, unknown> };
      return {
        json: { SearchTour_PRICES: { ...body.SearchTour_PRICES, pager: { current: 1, total: 2 } } },
      };
    });
    crystalFake.reply('SearchTour_PRICES', byDate('2001', 'Crystal Four', []));

    const res = await get(`${TURKEY}&month=${MONTH}&nightsFrom=6&nightsTo=6`);

    expect(res.statusCode).toBe(200);
    const answer = PanelDeparturePricesResponseSchema.parse(res.json());
    expect(answer.days).toEqual([]);
    expect(answer.unchecked).toEqual([day(5)]);
  });

  it('asks nothing of a month that has passed', async () => {
    const past = daysFromToday(-40).slice(0, 7);

    const res = await get(`${TURKEY}&month=${past}`);

    expect(res.statusCode).toBe(200);
    expect(PanelDeparturePricesResponseSchema.parse(res.json())).toEqual({
      month: past,
      days: [],
      suppliers: [],
    });
    expect(priceRequests(kompasFake)).toHaveLength(0);
  });

  it.each([
    ['without the month', TURKEY],
    ['of a wrong month', `${TURKEY}&month=2027-13`],
    ['with the nights reversed', `${TURKEY}&month=${MONTH}&nightsFrom=10&nightsTo=7`],
    ['with a child of 18', `${TURKEY}&month=${MONTH}&ages=18`],
  ])('refuses a request %s', async (_name, query) => {
    const res = await get(query);

    expect(res.statusCode).toBe(400);
    expect(ApiErrorSchema.parse(res.json()).code).toBe('VALIDATION_FAILED');
  });
});
