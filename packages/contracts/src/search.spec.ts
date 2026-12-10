import { describe, expect, it } from 'vitest';
import {
  daysBetween,
  RecheckResponseSchema,
  SEARCH_MAX_CHECK_IN_DAYS,
  SEARCH_MAX_RESORTS,
  SearchOffersQuerySchema,
  type SearchQueryInput,
  SearchQuerySchema,
  SearchResponseSchema,
  SearchSupplierStatusSchema,
} from './search.js';

const QUERY: SearchQueryInput = {
  departure: 'Бишкек',
  country: 'Турция',
  checkIn: { from: '2026-11-01', to: '2026-11-07' },
  nights: { from: 7, to: 10 },
  adults: 2,
};

const issuesOf = (input: unknown) => {
  const result = SearchQuerySchema.safeParse(input);
  expect(result.success).toBe(false);
  return result.error!.issues.map((issue) => ({ path: issue.path, code: issue.code }));
};

describe('SearchQuerySchema', () => {
  it('reads the least a request needs, with the optional lists empty', () => {
    expect(SearchQuerySchema.parse(QUERY)).toEqual({
      ...QUERY,
      resorts: [],
      childrenAges: [],
      meals: [],
      stars: [],
    });
  });

  it('reads a full request, trimming the names', () => {
    const full = {
      ...QUERY,
      departure: '  Бишкек ',
      resorts: ['Анталья', 'Кемер'],
      childrenAges: [3, 12],
      meals: ['AI', 'UAI'],
      stars: [4, 5],
      budget: { max: 2500, currency: 'USD' },
    };

    expect(SearchQuerySchema.parse(full)).toEqual({ ...full, departure: 'Бишкек' });
  });

  it('takes a month of departure dates and a single date', () => {
    const last = new Date(Date.parse('2026-11-01') + (SEARCH_MAX_CHECK_IN_DAYS - 1) * 86_400_000)
      .toISOString()
      .slice(0, 10);

    expect(
      SearchQuerySchema.safeParse({ ...QUERY, checkIn: { from: '2026-11-01', to: last } }),
    ).toMatchObject({ success: true });
    expect(
      SearchQuerySchema.safeParse({ ...QUERY, checkIn: { from: '2026-11-01', to: '2026-11-01' } }),
    ).toMatchObject({ success: true });
  });

  it.each([
    ['an empty departure', { departure: '  ' }, ['departure']],
    [
      'a date that is not in the calendar',
      { checkIn: { from: '2026-02-30', to: '2026-03-02' } },
      ['checkIn', 'from'],
    ],
    [
      'dates in the wrong order',
      { checkIn: { from: '2026-11-07', to: '2026-11-01' } },
      ['checkIn', 'to'],
    ],
    [
      'more than a month of dates',
      { checkIn: { from: '2026-11-01', to: '2026-12-02' } },
      ['checkIn', 'to'],
    ],
    ['nights in the wrong order', { nights: { from: 10, to: 7 } }, ['nights', 'to']],
    ['no nights', { nights: { from: 0, to: 7 } }, ['nights', 'from']],
    ['too many nights', { nights: { from: 7, to: 31 } }, ['nights', 'to']],
    ['no adults', { adults: 0 }, ['adults']],
    ['ten adults', { adults: 10 }, ['adults']],
    ['a fractional number of adults', { adults: 1.5 }, ['adults']],
    ['four children', { childrenAges: [1, 2, 3, 4] }, ['childrenAges']],
    ['a child of 18', { childrenAges: [18] }, ['childrenAges', 0]],
    ['six stars', { stars: [6] }, ['stars', 0]],
    ['a budget of nothing', { budget: { max: 0, currency: 'USD' } }, ['budget', 'max']],
    [
      'a budget in a currency without a rate',
      { budget: { max: 100, currency: 'TRY' } },
      ['budget', 'currency'],
    ],
    // Stage 10, part 59: som, dollars and euros only.
    ['a budget in roubles', { budget: { max: 100, currency: 'RUB' } }, ['budget', 'currency']],
    ['a budget in tenge', { budget: { max: 100, currency: 'KZT' } }, ['budget', 'currency']],
  ])('refuses %s', (_name, change, path) => {
    expect(issuesOf({ ...QUERY, ...change }).map((issue) => issue.path)).toContainEqual(path);
  });

  // Stage 10, part 91: the form of «Поиск туров» tells the two apart by the code of the issue.
  it('tells dates in the wrong order (custom) from too many dates (too_big, the most days)', () => {
    expect(issuesOf({ ...QUERY, checkIn: { from: '2026-11-07', to: '2026-11-01' } })).toEqual([
      { path: ['checkIn', 'to'], code: 'custom' },
    ]);
    const long = SearchQuerySchema.safeParse({
      ...QUERY,
      checkIn: { from: '2026-11-01', to: '2026-12-02' },
    });
    expect(long.error?.issues).toMatchObject([
      {
        path: ['checkIn', 'to'],
        code: 'too_big',
        maximum: SEARCH_MAX_CHECK_IN_DAYS,
        message: `At most ${SEARCH_MAX_CHECK_IN_DAYS} days of departure dates`,
      },
    ]);
  });

  it('says of a date that is not one only that, not the order nor the days between', () => {
    expect(issuesOf({ ...QUERY, checkIn: { from: '', to: '2026-11-07' } })).toEqual([
      { path: ['checkIn', 'from'], code: 'invalid_format' },
    ]);
    expect(issuesOf({ ...QUERY, checkIn: { from: '2026-11-01', to: '' } })).toEqual([
      { path: ['checkIn', 'to'], code: 'invalid_format' },
    ]);
    expect(issuesOf({ ...QUERY, nights: { from: Number.NaN, to: 7 } })).toEqual([
      { path: ['nights', 'from'], code: 'invalid_type' },
    ]);
  });

  it('refuses a list that is too long by its length alone, without checking every element', () => {
    const issues = issuesOf({ ...QUERY, resorts: Array.from({ length: 10_000 }, () => 42) });

    expect(issues).toEqual([{ path: ['resorts'], code: 'too_big' }]);
    expect(SEARCH_MAX_RESORTS).toBe(20);
  });
});

describe('daysBetween', () => {
  it('counts whole days between two dates, across a change of the month and of the year', () => {
    expect(daysBetween('2026-11-01', '2026-11-01')).toBe(0);
    expect(daysBetween('2026-10-31', '2026-11-01')).toBe(1);
    expect(daysBetween('2026-12-25', '2027-01-04')).toBe(10);
  });
});

describe('the search responses', () => {
  const offer = {
    id: '0199a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b',
    supplier: 'kompas',
    hotel: 'Adora Golf Resort',
    resort: 'Antalya',
    stars: 5,
    category: '*****',
    room: 'STD ROOM',
    meal: 'UAI',
    checkIn: '2026-11-03',
    nights: 7,
    adults: 2,
    childrenAges: [],
    price: 1250.5,
    currency: 'USD',
    priceKgs: 109418.75,
    kgsRate: 87.5,
    hotelAvailability: 'few',
    flightThere: 'yes',
    flightBack: 'request',
    instantConfirmation: null,
    hotelLink: null,
    tourLink: null,
  };

  it('tells results, an unknown name and a search that cannot be made by their kind', () => {
    const results = {
      kind: 'results',
      searchId: '0199a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5c',
      partial: true,
      cached: false,
      searchedAt: '2026-10-08T09:30:00.000Z',
      suppliers: [
        {
          supplier: 'kompas',
          name: 'Kompas',
          outcome: 'partial',
          requests: 3,
          offers: 1,
          narrowed: true,
          error: 'timeout',
          busy: false,
          skipReason: null,
        },
      ],
      total: 1,
      offers: [offer],
    };
    const unknown = { kind: 'unknown', field: 'country', values: ['Турци'], options: ['Египет'] };
    const unavailable = { kind: 'unavailable', reason: 'no_catalog' };

    expect(SearchResponseSchema.parse(results)).toEqual(results);
    expect(SearchResponseSchema.parse(unknown)).toEqual(unknown);
    expect(SearchResponseSchema.parse(unavailable)).toEqual(unavailable);
    expect(SearchResponseSchema.safeParse({ kind: 'unavailable', reason: 'down' }).success).toBe(
      false,
    );
    expect(
      SearchResponseSchema.safeParse({ ...results, offers: [{ ...offer, flightBack: 'maybe' }] })
        .success,
    ).toBe(false);
  });

  it('keeps the pages of the hotels named a supplier left unread (stage 10, part 84)', () => {
    const status = {
      supplier: 'kompas',
      name: 'Kompas',
      outcome: 'ok',
      requests: 3,
      offers: 300,
      narrowed: false,
      error: null,
      busy: false,
      skipReason: null,
    };

    expect(SearchSupplierStatusSchema.parse({ ...status, pagesUnread: 2 })).toEqual({
      ...status,
      pagesUnread: 2,
    });
    expect(SearchSupplierStatusSchema.parse(status)).toEqual(status);
    expect(SearchSupplierStatusSchema.safeParse({ ...status, pagesUnread: -1 }).success).toBe(
      false,
    );
  });

  it('pages the offers of a search from the first page, reading the query string', () => {
    expect(SearchOffersQuerySchema.parse({})).toEqual({ page: 1 });
    expect(SearchOffersQuerySchema.parse({ page: '3' })).toEqual({ page: 3 });
    expect(SearchOffersQuerySchema.safeParse({ page: '0' }).success).toBe(false);
    expect(SearchOffersQuerySchema.safeParse({ page: '1001' }).success).toBe(false);
  });

  it('answers a recheck with the old price and the new one', () => {
    const recheck = {
      offerId: offer.id,
      status: 'changed',
      price: 1250.5,
      currency: 'USD',
      newPrice: 1301,
      newCurrency: 'USD',
      newPriceKgs: null,
      kgsRate: null,
      error: null,
      checkedAt: '2026-10-08T09:35:00.000Z',
    };

    expect(RecheckResponseSchema.parse(recheck)).toEqual(recheck);
    expect(RecheckResponseSchema.safeParse({ ...recheck, status: 'gone' }).success).toBe(false);
  });
});
