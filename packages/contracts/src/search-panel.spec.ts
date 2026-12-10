import { describe, expect, it } from 'vitest';
import {
  DEPARTURE_SEATS,
  PANEL_DEPARTURE_DATES_MAX,
  PanelDepartureDatesQuerySchema,
  PanelDepartureDatesResponseSchema,
  PANEL_DEPARTURE_PRICES_DAYS_MAX,
  PanelDeparturePricesQuerySchema,
  PanelDeparturePricesResponseSchema,
  PanelHotelListQuerySchema,
  PanelHotelListResponseSchema,
  SEARCH_PANEL_HOTEL_LIST_MAX,
  SEARCH_ROW_SAMPLES_MAX,
  type SearchRowSample,
  SearchRowsResponseSchema,
  SupplierRowReportSchema,
} from './search-panel.js';
import { SEARCH_MAX_RESORTS } from './search.js';

describe('the rows of the answers of a search (stage 10, part 83)', () => {
  const sample: SearchRowSample = {
    reason: 'stop_spog',
    field: null,
    hotel: 'Al Maha Regency Hotel Suites*',
    category: '2*',
    resort: 'Sharjah',
    room: 'Studio suite',
    meal: 'ROOM ONLY',
    checkIn: '2027-01-13',
    nights: 5,
    price: 1148,
    currency: 'USD',
    tour: 'AE: Дубай из Алматы (BLOCK: Flydubai)',
    raw: { stopSale: '""', stopSpog: '"1"' },
  };
  const report = {
    rows: 2,
    kept: 1,
    reasons: { stop_spog: 1 },
    unreadable: {},
    oddFlags: {},
    dynamic: false,
    pages: { read: 1, total: 1 },
    samples: [sample],
  };

  it('reads the report of a supplier and the answer of the route', () => {
    expect(SupplierRowReportSchema.parse(report)).toEqual(report);
    expect(
      SearchRowsResponseSchema.parse({
        searchId: 's1',
        suppliers: [
          { supplier: 'kompas', name: 'Kompas', report },
          { supplier: 'crystalbay', name: 'Crystal Bay', report: null },
        ],
      }).suppliers[1]!.report,
    ).toBeNull();
  });

  it('takes no reason it does not know and no more rows than its limit', () => {
    expect(
      SupplierRowReportSchema.safeParse({ ...report, samples: [{ ...sample, reason: 'green' }] })
        .success,
    ).toBe(false);
    expect(
      SupplierRowReportSchema.safeParse({
        ...report,
        samples: Array.from({ length: SEARCH_ROW_SAMPLES_MAX + 1 }, () => sample),
      }).success,
    ).toBe(false);
    expect(SupplierRowReportSchema.safeParse({ ...report, rows: -1 }).success).toBe(false);
  });
});

describe('PanelHotelListQuerySchema', () => {
  it('takes the city and the country, and one resort or several from the address', () => {
    expect(PanelHotelListQuerySchema.parse({ departure: ' Бишкек', country: 'Турция' })).toEqual({
      departure: 'Бишкек',
      country: 'Турция',
    });
    expect(
      PanelHotelListQuerySchema.parse({ departure: 'Бишкек', country: 'Турция', resorts: 'Кемер' })
        .resorts,
    ).toEqual(['Кемер']);
    expect(
      PanelHotelListQuerySchema.parse({
        departure: 'Бишкек',
        country: 'Турция',
        resorts: ['Кемер', 'Белек'],
      }).resorts,
    ).toEqual(['Кемер', 'Белек']);
  });

  it.each([
    ['no country', { departure: 'Бишкек' }],
    ['no city', { country: 'Турция' }],
    ['an empty resort', { departure: 'Бишкек', country: 'Турция', resorts: '' }],
    [
      'too many resorts',
      {
        departure: 'Бишкек',
        country: 'Турция',
        resorts: Array.from({ length: SEARCH_MAX_RESORTS + 1 }, (_, index) => `Курорт ${index}`),
      },
    ],
  ])('refuses %s', (_name, query) => {
    expect(PanelHotelListQuerySchema.safeParse(query).success).toBe(false);
  });
});

describe('the days with departures of the calendar of the form (stage 10, parts 74 and 75)', () => {
  it('takes the city and the country, both, and the party — two adults by default', () => {
    expect(
      PanelDepartureDatesQuerySchema.parse({ departure: ' Бишкек', country: 'Вьетнам' }),
    ).toEqual({ departure: 'Бишкек', country: 'Вьетнам', adults: 2, children: 0 });
    expect(
      PanelDepartureDatesQuerySchema.parse({
        departure: 'Бишкек',
        country: 'Вьетнам',
        adults: '3',
        children: '2',
      }),
    ).toEqual({ departure: 'Бишкек', country: 'Вьетнам', adults: 3, children: 2 });
    expect(PanelDepartureDatesQuerySchema.safeParse({ departure: 'Бишкек' }).success).toBe(false);
    expect(PanelDepartureDatesQuerySchema.safeParse({ country: 'Вьетнам' }).success).toBe(false);
  });

  it.each([
    ['no adult', { adults: '0' }],
    ['ten adults', { adults: '10' }],
    ['four children', { children: '4' }],
    ['a fraction', { adults: '1.5' }],
    ['not a number', { children: 'два' }],
  ])('refuses a party of %s, as the search form does', (_name, party) => {
    expect(
      PanelDepartureDatesQuerySchema.safeParse({
        departure: 'Бишкек',
        country: 'Вьетнам',
        ...party,
      }).success,
    ).toBe(false);
  });

  it('reads the seats of each day, every day with departures, and whether each supplier answered', () => {
    const answer = {
      dates: ['2027-01-10', '2027-01-11', '2027-01-12', '2027-01-13'],
      days: [
        { date: '2027-01-10', seats: 'seats' },
        { date: '2027-01-11', seats: 'few' },
        { date: '2027-01-12', seats: 'unknown' },
        { date: '2027-01-13', seats: 'none' },
      ],
      suppliers: [
        { supplier: 'kompas', name: 'Kompas', ok: true },
        { supplier: 'crystalbay', name: 'Crystal Bay', ok: false },
      ],
    };
    expect(PanelDepartureDatesResponseSchema.parse(answer)).toEqual(answer);
    // The best first: the order a day of several suppliers is told by.
    expect(DEPARTURE_SEATS).toEqual(['seats', 'few', 'unknown', 'none']);
    expect(
      PanelDepartureDatesResponseSchema.safeParse({
        ...answer,
        days: [{ date: '2027-01-10', seats: 'overbooking' }],
      }).success,
    ).toBe(false);
    expect(
      PanelDepartureDatesResponseSchema.safeParse({ ...answer, dates: ['10.01.2027'] }).success,
    ).toBe(false);
    expect(
      PanelDepartureDatesResponseSchema.safeParse({
        ...answer,
        days: Array.from({ length: PANEL_DEPARTURE_DATES_MAX + 1 }, () => answer.days[0]),
      }).success,
    ).toBe(false);
  });
});

describe('the prices of the days of the calendar of the form (stage 10, part 77)', () => {
  const MONTH = { departure: 'Алматы', country: 'Китай', month: '2026-12' };

  it('takes the month and the conditions of the form — those of a fresh form when not said', () => {
    expect(PanelDeparturePricesQuerySchema.parse(MONTH)).toEqual({
      ...MONTH,
      adults: 2,
      ages: [],
      nightsFrom: 7,
      nightsTo: 10,
    });
    expect(
      PanelDeparturePricesQuerySchema.parse({
        ...MONTH,
        adults: '3',
        ages: '5,12',
        nightsFrom: '9',
        nightsTo: '9',
      }),
    ).toEqual({ ...MONTH, adults: 3, ages: [5, 12], nightsFrom: 9, nightsTo: 9 });
    expect(PanelDeparturePricesQuerySchema.parse({ ...MONTH, ages: '' }).ages).toEqual([]);
  });

  it.each([
    ['without the month', { month: undefined }],
    ['of a day for the month', { month: '2026-12-08' }],
    ['of the 13th month', { month: '2026-13' }],
    ['with no adult', { adults: '0' }],
    ['with a child of 18', { ages: '18' }],
    ['with four children', { ages: '1,2,3,4' }],
    ['with an age that is no number', { ages: '5,' }],
    ['with the nights reversed', { nightsFrom: '10', nightsTo: '7' }],
    ['of 31 nights', { nightsTo: '31' }],
  ])('refuses a request %s', (_name, change) => {
    expect(PanelDeparturePricesQuerySchema.safeParse({ ...MONTH, ...change }).success).toBe(false);
  });

  it('reads the cheapest tour of each day and whether each supplier answered', () => {
    const answer = {
      month: '2026-12',
      days: [
        {
          date: '2026-12-10',
          price: 1250.5,
          currency: 'USD',
          priceKgs: 109418.75,
          nights: 7,
          supplier: 'kompas',
        },
        {
          date: '2026-12-12',
          price: 98000,
          currency: 'KGS',
          priceKgs: null,
          nights: 10,
          supplier: 'crystalbay',
        },
      ],
      suppliers: [
        { supplier: 'kompas', name: 'Kompas', ok: true },
        { supplier: 'crystalbay', name: 'Crystal Bay', ok: false },
      ],
    };
    expect(PanelDeparturePricesResponseSchema.parse(answer)).toEqual(answer);
    expect(
      PanelDeparturePricesResponseSchema.safeParse({
        ...answer,
        days: Array.from({ length: PANEL_DEPARTURE_PRICES_DAYS_MAX + 1 }, () => answer.days[0]),
      }).success,
    ).toBe(false);
    expect(
      PanelDeparturePricesResponseSchema.safeParse({
        ...answer,
        days: [{ ...answer.days[0], price: -1 }],
      }).success,
    ).toBe(false);
  });

  // Part 79, cut down in part 81 (the owner, 2026-12-09: «почему отличается от компаса? … сделай
  // как у них»): what each supplier read by date — the rows and those not sold. The counts of the
  // requests of the hotels of part 79 are gone: sent as 0 one release more, for a page loaded
  // before (its schema wants them); the days not checked are not sent.
  it('reads what each supplier read by date — the rows and those not sold; the counts of part 79 while a page loaded before wants them', () => {
    const answer = {
      month: '2026-12',
      days: [],
      suppliers: [
        { supplier: 'kompas', name: 'Kompas', ok: true, counts: { rows: 1, dropped: 0 } },
        {
          supplier: 'crystalbay',
          name: 'Crystal Bay',
          ok: true,
          counts: { rows: 23, dropped: 23, topUps: 0, toppedUp: 0, unchecked: 0 },
        },
        { supplier: 'other', name: 'Other', ok: false },
      ],
    };
    expect(PanelDeparturePricesResponseSchema.parse(answer)).toEqual(answer);
    expect(
      PanelDeparturePricesResponseSchema.parse({ month: '2026-12', days: [], suppliers: [] }),
    ).toEqual({ month: '2026-12', days: [], suppliers: [] });
    // The days not checked of part 79 are no more: an answer of a server before reads without them.
    expect(
      PanelDeparturePricesResponseSchema.parse({ ...answer, unchecked: ['2026-12-09'] }),
    ).toEqual(answer);
    expect(
      PanelDeparturePricesResponseSchema.safeParse({
        ...answer,
        suppliers: [{ ...answer.suppliers[0], counts: { rows: -1, dropped: 0 } }],
      }).success,
    ).toBe(false);
    expect(
      PanelDeparturePricesResponseSchema.safeParse({
        ...answer,
        suppliers: [{ ...answer.suppliers[0], counts: { rows: 1 } }],
      }).success,
    ).toBe(false);
  });
});

describe('PanelHotelListResponseSchema', () => {
  const hotel = {
    key: 'k:1',
    name: 'Lotus',
    stars: null,
    resort: 'Фукуок',
    aliases: [],
    agency: null,
    at: [{ supplierId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e01', hotelExternalId: '1' }],
  };
  const hotels = (count: number) => Array.from({ length: count }, () => hotel);

  it(`takes ${SEARCH_PANEL_HOTEL_LIST_MAX} hotels at most`, () => {
    const full = { hotels: hotels(SEARCH_PANEL_HOTEL_LIST_MAX), truncated: true };
    const over = { hotels: hotels(SEARCH_PANEL_HOTEL_LIST_MAX + 1), truncated: true };

    expect(PanelHotelListResponseSchema.safeParse(full).success).toBe(true);
    expect(PanelHotelListResponseSchema.safeParse(over).success).toBe(false);
  });

  it('wants a hotel at one supplier at least, and an agency mark it knows', () => {
    expect(
      PanelHotelListResponseSchema.safeParse({ hotels: [{ ...hotel, at: [] }], truncated: false })
        .success,
    ).toBe(false);
    expect(
      PanelHotelListResponseSchema.safeParse({
        hotels: [{ ...hotel, agency: 'maybe' }],
        truncated: false,
      }).success,
    ).toBe(false);
  });
});
