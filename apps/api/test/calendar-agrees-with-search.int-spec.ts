import { PanelDeparturePricesResponseSchema, SearchResponseSchema } from '@amin/contracts';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Db } from '../src/db/client.js';
import { DATABASE } from '../src/db/database.module.js';
import { suppliers } from '../src/db/schema.js';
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
 * The price of a day of the calendar agrees with the search of the page (stage 10, part 77): for
 * the conditions of the form, the price a day has in the calendar (`GET
 * /api/search/departure-prices`) is the cheapest the search of the page (`POST /api/search`) of
 * that day finds. Each supplier is a fake SAMO over its own tours that answers as SAMO does: the
 * days and nights asked, no flight without seats (`FREIGHT=1`), no hotel in stop-sale (`FILTER=1`),
 * the cheapest row of each group of `PARTITION_PRICE` (128 a date, 32 a hotel, 160 a hotel and a
 * date), a price for the party. A hotel without rooms is not left out by `FILTER=1` (part 79).
 *
 * Part 81 (the owner, 2026-12-09, Thailand from Almaty: December grey but one day, the search of
 * 13–16.12 found 91 hotels, Kompas's own calendar green and yellow — «почему отличается от
 * компаса? … сделай как у них»): the calendar colours the days by the seats of their flights and
 * tells a price when it has one; «a price on a day ⇔ the search finds a tour» is no more its task.
 * A day whose cheapest row by date is not sold has no price though the search finds a dearer hotel
 * (the 12th); a day with a price is still never one the search finds nothing on, nor dearer.
 */

const KOMPAS_TOKEN = 'fake-samo-token-calendar-search-kompas';
const CRYSTAL_TOKEN = 'fake-samo-token-calendar-search-crystal';
/** A month all ahead: its first day is at least two weeks from today. */
const MONTH = daysFromToday(45).slice(0, 7);
const day = (n: number) => `${MONTH}-${String(n).padStart(2, '0')}`;
/** The days compared: the 1st to the 20th of the month. */
const DAYS = Array.from({ length: 20 }, (_, at) => day(at + 1));

/** A tour a supplier sells: a hotel, a date, the nights, the price of an adult. */
interface Tour {
  hotelKey: string;
  hotel: string;
  date: string;
  nights: number;
  price: number;
  /** Any other field of the price (`stopSale`, `freights`). */
  fields?: Record<string, unknown>;
}

const NO_SEATS_BACK = { freights: { econom: { in: 'Y', out: 'N' } } };
const STOPPED = { stopSale: '1' };
/** No rooms in the hotel (part 79): sent with FILTER=1 all the same, never sold. */
const NO_ROOMS = { hotelAvailability: 'NNNN' };

const KOMPAS_TOURS: Tour[] = [
  { hotelKey: '1001', hotel: 'Kompas Five', date: day(2), nights: 7, price: 500 },
  // Only 12 nights: not of the form's 7–10.
  { hotelKey: '1002', hotel: 'Kompas Four', date: day(4), nights: 12, price: 300 },
  // Only stopped, only without seats back.
  { hotelKey: '1002', hotel: 'Kompas Four', date: day(6), nights: 7, price: 300, fields: STOPPED },
  {
    hotelKey: '1001',
    hotel: 'Kompas Five',
    date: day(8),
    nights: 8,
    price: 350,
    fields: NO_SEATS_BACK,
  },
  // The cheaper stopped, the dearer sold.
  { hotelKey: '1001', hotel: 'Kompas Five', date: day(9), nights: 7, price: 300, fields: STOPPED },
  { hotelKey: '1002', hotel: 'Kompas Four', date: day(9), nights: 10, price: 450 },
  // The cheapest of the day by date has no rooms, a dearer hotel has: no price in the calendar
  // (part 81), a tour in the search.
  {
    hotelKey: '1003',
    hotel: 'Kompas Three',
    date: day(12),
    nights: 7,
    price: 200,
    fields: NO_ROOMS,
  },
  { hotelKey: '1002', hotel: 'Kompas Four', date: day(12), nights: 8, price: 460 },
  // A day of a hotel without rooms only — no tour.
  {
    hotelKey: '1003',
    hotel: 'Kompas Three',
    date: day(13),
    nights: 7,
    price: 250,
    fields: NO_ROOMS,
  },
  { hotelKey: '1002', hotel: 'Kompas Four', date: day(14), nights: 9, price: 420 },
  { hotelKey: '1001', hotel: 'Kompas Five', date: day(16), nights: 7, price: 610 },
  { hotelKey: '1002', hotel: 'Kompas Four', date: day(16), nights: 7, price: 640 },
];
const CRYSTAL_TOURS: Tour[] = [
  { hotelKey: '2001', hotel: 'Crystal Four', date: day(11), nights: 7, price: 480 },
  { hotelKey: '2001', hotel: 'Crystal Four', date: day(16), nights: 8, price: 590 },
  {
    hotelKey: '2001',
    hotel: 'Crystal Four',
    date: day(18),
    nights: 7,
    price: 520,
    fields: STOPPED,
  },
];

/** `YYYYMMDD` → `YYYY-MM-DD`. */
const iso = (value = '') => `${value.slice(0, 4)}-${value.slice(4, 6)}-${value.slice(6, 8)}`;

/** Whether the flights of a tour there and back have seats. */
const seated = (tour: Tour): boolean => {
  const freights = tour.fields?.['freights'] as
    { econom?: { in?: string; out?: string } } | undefined;
  return freights?.econom?.in !== 'N' && freights?.econom?.out !== 'N';
};

/** A supplier's `SearchTour_PRICES` over `tours`, as SAMO answers (see above). */
const market =
  (tours: readonly Tour[]) =>
  (params: Record<string, string>): FakeSamoReply => {
    const from = iso(params['CHECKIN_BEG']);
    const to = iso(params['CHECKIN_END']);
    const nightsFrom = Number(params['NIGHTS_FROM']);
    const nightsTill = Number(params['NIGHTS_TILL']);
    const adults = Number(params['ADULT'] ?? '1');
    const children = Number(params['CHILD'] ?? '0');
    const grouping = Number(params['PARTITION_PRICE'] ?? '0') & ~8;
    const groupOf = (tour: Tour): string =>
      grouping === 128
        ? tour.date
        : grouping === 32
          ? tour.hotelKey
          : `${tour.hotelKey}:${tour.date}:${tour.nights}`;
    const rows = tours
      .filter((tour) => tour.date >= from && tour.date <= to)
      .filter((tour) => tour.nights >= nightsFrom && tour.nights <= nightsTill)
      .filter((tour) => params['FREIGHT'] !== '1' || seated(tour))
      .filter((tour) => params['FILTER'] !== '1' || tour.fields?.['stopSale'] === undefined)
      .map((tour) => ({ tour, price: tour.price * adults + (tour.price / 2) * children }))
      .sort((one, other) => one.price - other.price);
    const groups = new Set<string>();
    const kept = rows.filter(({ tour }) => {
      const group = groupOf(tour);
      if (groups.has(group)) return false;
      groups.add(group);
      return true;
    });
    return pricesAnswer(
      params,
      kept.map(({ tour, price }) => ({
        hotelKey: tour.hotelKey,
        hotel: tour.hotel,
        price,
        fields: {
          id: `0x${tour.hotelKey}-${tour.date}-${tour.nights}`,
          checkIn: tour.date.replaceAll('-', ''),
          nights: String(tour.nights),
          ...tour.fields,
        },
      })),
    );
  };

describe('the price of a day of the calendar and the search of the page agree (stage 10, parts 77 and 81)', () => {
  let kompasFake: FakeSamoServer;
  let crystalFake: FakeSamoServer;
  let app: NestFastifyApplication;
  let db: Db;
  let ids: SearchSuppliers;
  let manager: SignedInManager;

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
    kompasFake.reply('SearchTour_PRICES', market(KOMPAS_TOURS));
    crystalFake.reply('SearchTour_PRICES', market(CRYSTAL_TOURS));
  });

  afterAll(async () => {
    await clearSearchCatalog(db, ids);
    await app.close();
    await kompasFake.close();
    await crystalFake.close();
  });

  it('gives a day the cheapest price the search of the day finds, when it gives one; a day without a price may have tours', async () => {
    const calendar = await app.inject({
      method: 'GET',
      url: `/api/search/departure-prices?departure=${encodeURIComponent('Бишкек')}&country=${encodeURIComponent('Турция')}&month=${MONTH}&adults=2&ages=5&nightsFrom=7&nightsTo=10`,
      headers: { cookie: manager.cookie },
    });
    expect(calendar.statusCode).toBe(200);
    const answer = PanelDeparturePricesResponseSchema.parse(calendar.json());
    const prices = new Map(answer.days.map((one) => [one.date, one]));
    // By date the cheapest rows of the 12th and the 13th have no rooms: told, not asked again.
    expect(answer.suppliers.find((one) => one.supplier === 'kompas')?.counts).toMatchObject({
      dropped: 2,
      topUps: 0,
    });
    expect(kompasFake.requests.filter((one) => one.action === 'SearchTour_PRICES')).toHaveLength(1);

    const found = new Map<string, number>();
    for (const date of DAYS) {
      const res = await app.inject({
        method: 'POST',
        url: '/api/search',
        headers: { cookie: manager.cookie },
        payload: {
          departure: 'Бишкек',
          country: 'Турция',
          checkIn: { from: date, to: date },
          nights: { from: 7, to: 10 },
          adults: 2,
          childrenAges: [5],
        },
      });
      expect(res.statusCode, date).toBe(200);
      const body = SearchResponseSchema.parse(res.json());
      if (body.kind === 'results' && body.offers.length > 0) {
        found.set(date, Math.min(...body.offers.map((offer) => offer.price)));
      }
    }

    // The days of a tour: 2nd, 9th (the dearer, the cheaper stopped), 11th (Crystal Bay), 12th
    // (the dearer, the cheaper without rooms), 14th (9 nights), 16th (the cheaper of both
    // suppliers); none on the 4th (12 nights), the 6th (stopped), the 8th (no seats back), the 13th
    // (no rooms), the 18th (stopped) or any other.
    expect([...found.keys()]).toEqual([day(2), day(9), day(11), day(12), day(14), day(16)]);
    // The calendar: each of them but the 12th — its cheapest row by date has no rooms (part 81).
    expect(
      DAYS.filter((date) => prices.has(date)),
      'the days of the calendar',
    ).toEqual([day(2), day(9), day(11), day(14), day(16)]);
    expect(prices.has(day(12))).toBe(false);
    for (const [date, price] of prices) {
      expect(found.get(date), date).toBe(price.price);
    }
    expect(prices.get(day(11))?.supplier).toBe('crystalbay');
    expect(prices.get(day(16))).toMatchObject({ supplier: 'crystalbay', price: 1475 });
  });
});
