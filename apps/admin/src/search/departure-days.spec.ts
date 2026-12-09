import type {
  OfferSummary,
  PanelDeparturePrice,
  PanelDeparturePricesResponse,
  SearchPanelRequestInput,
} from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import { formatDecimal } from '../format.js';
import {
  calendarDaysOf,
  cheaperPrice,
  dayKindsOf,
  type DepartureDay,
  firstMonths,
  type MonthPrices,
  monthPricesOf,
  monthsToAsk,
  nextMonth,
  priceCountsOf,
  pricesNoteOf,
  searchedDaysOf,
  searchedPricesFor,
  shortPrice,
} from './departure-days.js';

/*
 * The days of the calendar of the dates, coloured by the seats of their flights as Kompas colours
 * its calendar (stage 10, part 81 — the owner, 2026-12-09: «почему отличается от компаса? у нас
 * показывается нет а у компаса есть. сделай как у них»; the seats of part 75), the cheapest tour of
 * a day under the number when known (parts 77 and 79).
 */

const price = (date: string, amount: number, currency = 'USD'): PanelDeparturePrice => ({
  date,
  price: amount,
  currency,
  priceKgs: null,
  nights: 7,
  supplier: 'kompas',
});

const answer = (
  days: PanelDeparturePrice[],
  answered: boolean[] = [true],
): PanelDeparturePricesResponse => ({
  month: '2026-12',
  days,
  suppliers: answered.map((ok, at) => ({
    supplier: at === 0 ? 'kompas' : 'crystalbay',
    name: at === 0 ? 'Kompas' : 'Crystal Bay',
    ok,
  })),
});

/** The days as `date → [seats, price]`, for a short comparison. */
const shown = (days: ReadonlyMap<string, DepartureDay>) =>
  Object.fromEntries([...days].map(([date, day]) => [date, [day.seats, day.price?.price]]));

describe('the months of the calendar asked', () => {
  it('are this month at once, and the next when this one ends in less than ten days', () => {
    expect(firstMonths('2026-12-08')).toEqual(['2026-12']);
    expect(firstMonths('2026-12-21')).toEqual(['2026-12']);
    expect(firstMonths('2026-12-22')).toEqual(['2026-12', '2027-01']);
    expect(firstMonths('2027-02-19')).toEqual(['2027-02', '2027-03']);
    expect(nextMonth('2026-12')).toBe('2027-01');
    expect(nextMonth('2027-09')).toBe('2027-10');
  });

  it('then those the calendar was opened on, each once, in order; none before this month', () => {
    expect(monthsToAsk('2026-12-08', ['2027-02', '2026-12', '2026-11', '2027-02'])).toEqual([
      '2026-12',
      '2027-02',
    ]);
  });
});

describe('the price under the number of a day', () => {
  it('is short: dollars and euros by a sign, som, roubles and tenge in thousands, another currency by its code', () => {
    const nbsp = formatDecimal(1250, 0).replace(/\d/g, '');
    expect(shortPrice(1250, 'USD')).toBe(`1${nbsp}250 $`);
    expect(shortPrice(980.5, 'usd ')).toBe('981 $');
    expect(shortPrice(870, 'EUR')).toBe('870 €');
    expect(shortPrice(98_400, 'KGS')).toBe('98 тыс. с');
    expect(shortPrice(640, 'KGS')).toBe('640 с');
    expect(shortPrice(185_600, 'RUB')).toBe('186 тыс. ₽');
    expect(shortPrice(412_000, 'KZT')).toBe('412 тыс. ₸');
    expect(shortPrice(5300, 'CNY')).toBe(`5${nbsp}300 CNY`);
  });
});

describe('the days of the calendar', () => {
  const priced = (days: PanelDeparturePrice[]): MonthPrices => ({ state: 'shown', days });

  // Part 81: the owner's December of Thailand from Almaty — grey but the 15th at ours, green and
  // yellow every day at Kompas.
  it('colour a day by the seats of its flight — seats, few, not told, none — with its price under the number when known; no grey, nothing dashed', () => {
    const days = calendarDaysOf(
      [
        { date: '2026-12-13', seats: 'seats' },
        { date: '2026-12-14', seats: 'seats' },
        { date: '2026-12-15', seats: 'few' },
        { date: '2026-12-16', seats: 'few' },
        { date: '2026-12-17', seats: 'unknown' },
        { date: '2026-12-18', seats: 'none' },
        { date: '2026-12-19', seats: 'none' },
      ],
      new Map([
        [
          '2026-12',
          priced([
            price('2026-12-15', 1551),
            price('2026-12-17', 1300),
            // A tour on a day without seats: red all the same, the price told.
            price('2026-12-19', 1200),
            // No departure told: the price alone, no colour.
            price('2026-12-20', 870),
          ]),
        ],
      ]),
    );

    expect(shown(days)).toEqual({
      '2026-12-13': ['seats', undefined],
      '2026-12-14': ['seats', undefined],
      '2026-12-15': ['few', 1551],
      '2026-12-16': ['few', undefined],
      '2026-12-17': ['unknown', 1300],
      '2026-12-18': ['none', undefined],
      '2026-12-19': ['none', 1200],
      '2026-12-20': [undefined, 870],
    });
    expect(days.get('2026-12-13')).toEqual({ seats: 'seats' });
    expect(days.get('2026-12-15')).toEqual({ seats: 'few', price: price('2026-12-15', 1551) });
    expect(days.get('2026-12-20')).toEqual({ price: price('2026-12-20', 870) });
  });

  it('colour the days by the seats at once, while the prices of their month load, are not got, or are not asked', () => {
    const seats = [
      { date: '2026-12-10', seats: 'seats' },
      { date: '2027-01-10', seats: 'few' },
      { date: '2027-02-10', seats: 'unknown' },
      { date: '2027-02-11', seats: 'none' },
    ] as const;
    const days = calendarDaysOf(
      seats,
      new Map<string, MonthPrices>([
        ['2026-12', { state: 'loading', days: [] }],
        ['2027-01', { state: 'failed', days: [] }],
      ]),
    );

    expect([...days.values()]).toEqual(seats.map(({ seats: kind }) => ({ seats: kind })));
  });

  it('tell the price of the days the last search found a tour on, the cheaper of the two; a day of the calendar the search lacks keeps its price', () => {
    const days = calendarDaysOf(
      [
        { date: '2026-12-23', seats: 'seats' },
        { date: '2026-12-24', seats: 'few' },
        { date: '2026-12-25', seats: 'seats' },
      ],
      new Map([
        [
          '2026-12',
          priced([price('2026-12-24', 1300), { ...price('2026-12-25', 1000), priceKgs: 87_500 }]),
        ],
      ]),
      [
        { ...price('2026-12-23', 2483.72), priceKgs: 217_325.5 },
        price('2026-12-24', 1200),
        { ...price('2026-12-26', 900), supplier: 'crystalbay' },
      ],
    );

    expect(shown(days)).toEqual({
      '2026-12-23': ['seats', 2483.72],
      '2026-12-24': ['few', 1200],
      '2026-12-25': ['seats', 1000],
      '2026-12-26': [undefined, 900],
    });
  });

  it('name in the legend the seats the days have, the best first; a day of a price alone adds none', () => {
    const days = calendarDaysOf(
      [
        { date: '2026-12-13', seats: 'none' },
        { date: '2026-12-14', seats: 'seats' },
        { date: '2027-03-14', seats: 'few' },
      ],
      new Map([['2026-12', priced([price('2026-12-10', 1250)])]]),
    );

    expect(dayKindsOf(days)).toEqual(['seats', 'few', 'none']);
    expect(
      dayKindsOf(calendarDaysOf([], new Map([['2026-12', priced([price('2026-12-10', 1)])]]))),
    ).toEqual([]);
  });
});

describe('the prices of a month', () => {
  const query = (
    data: PanelDeparturePricesResponse | undefined,
    more: { isError?: boolean; isPlaceholderData?: boolean } = {},
  ) => ({ data, isError: false, isPlaceholderData: false, ...more });

  it('are shown when answered, not those of the conditions before while the new load, and not got when nobody answered', () => {
    expect(monthPricesOf(query(answer([price('2026-12-10', 1250)])))).toEqual({
      state: 'shown',
      days: [price('2026-12-10', 1250)],
    });
    // The answer of other conditions is no price of these: it loads.
    expect(
      monthPricesOf(query(answer([price('2026-12-10', 1250)]), { isPlaceholderData: true })),
    ).toEqual({ state: 'loading', days: [] });
    expect(monthPricesOf(query(answer([], [false, false])))).toEqual({
      state: 'failed',
      days: [],
    });
    // A supplier of two did not answer: the prices of the other shown.
    expect(monthPricesOf(query(answer([price('2026-12-10', 1250)], [true, false])))).toEqual({
      state: 'shown',
      days: [price('2026-12-10', 1250)],
    });
    // Nobody sells the direction: answered, no day.
    expect(monthPricesOf(query({ month: '2026-12', days: [], suppliers: [] })).state).toBe('shown');
    expect(monthPricesOf(query(undefined)).state).toBe('loading');
    expect(monthPricesOf(query(undefined, { isError: true })).state).toBe('failed');
  });

  // Part 79, cut down in part 81: the owner's photo showed «не продаются 0» where the search found
  // 91 hotels — by date a supplier does not answer a row of every day.
  it('tell an administrator what each supplier read by date, month by month: the rows and those not sold', () => {
    const december = {
      ...answer([], [true, false]),
      suppliers: [
        {
          supplier: 'kompas',
          name: 'Kompas',
          ok: true,
          // As the server of part 81 sends it: the counts of part 79 at 0, not told.
          counts: { rows: 1, dropped: 0, topUps: 0, toppedUp: 0, unchecked: 0 },
        },
        { supplier: 'crystalbay', name: 'Crystal Bay', ok: false },
        // Answered without the counts (a server before part 79): nothing to tell.
        { supplier: 'other', name: 'Other', ok: true },
      ],
    };

    expect(
      priceCountsOf([
        query(december),
        query(undefined),
        query(december, { isPlaceholderData: true }),
      ]),
    ).toEqual([
      { month: '2026-12', name: 'Kompas', ok: true, counts: { rows: 1, dropped: 0 } },
      { month: '2026-12', name: 'Crystal Bay', ok: false },
    ]);
  });

  it('tell the line under the dates whether they load, were not got, and who did not answer', () => {
    expect(
      pricesNoteOf([query(answer([], [true, false])), query(answer([], [false, true]))]),
    ).toEqual({ loading: false, failed: false, silent: ['Crystal Bay', 'Kompas'] });
    expect(pricesNoteOf([query(answer([])), query(undefined)]).loading).toBe(true);
    expect(pricesNoteOf([query(answer([]), { isPlaceholderData: true })])).toEqual({
      loading: true,
      failed: false,
      silent: [],
    });
    expect(pricesNoteOf([query(undefined, { isError: true }), query(answer([], [false]))])).toEqual(
      { loading: false, failed: true, silent: ['Kompas'] },
    );
  });
});

// Stage 10, part 79: «поиск нашёл тур на день D → день D подсвечен» — part 81: its price told.
describe('the days of the last search in the calendar', () => {
  const found = (checkIn: string, amount: number, more: Partial<OfferSummary> = {}) =>
    ({
      checkIn,
      price: amount,
      currency: 'USD',
      priceKgs: amount * 87.5,
      nights: 8,
      supplier: 'kompas',
      ...more,
    }) as OfferSummary;
  const ASKED: SearchPanelRequestInput = {
    departure: 'Алматы',
    country: 'Китай',
    checkIn: { from: '2026-12-09', to: '2026-12-31' },
    nights: { from: 7, to: 10 },
    adults: 2,
    childrenAges: [],
    resorts: [],
    meals: [],
    stars: [],
    suppliers: ['kompas', 'crystalbay'],
  };
  const NOW = {
    departure: 'Алматы',
    country: 'Китай',
    adults: 2,
    ages: [],
    nightsFrom: 7,
    nightsTo: 10,
  };

  it('are the cheapest of each day of its offers, in order', () => {
    const searched = searchedDaysOf(ASKED, [
      found('2026-12-23', 2483.72),
      found('2026-12-23', 2600, { supplier: 'crystalbay' }),
      found('2026-12-11', 1500, { priceKgs: null, currency: 'EUR' }),
    ]);

    expect(searched?.days).toEqual([
      {
        date: '2026-12-11',
        price: 1500,
        currency: 'EUR',
        priceKgs: null,
        nights: 8,
        supplier: 'kompas',
      },
      {
        date: '2026-12-23',
        price: 2483.72,
        currency: 'USD',
        priceKgs: 2483.72 * 87.5,
        nights: 8,
        supplier: 'kompas',
      },
    ]);
    expect(searchedPricesFor(searched, NOW)).toEqual(searched?.days);
  });

  it.each<[string, Partial<SearchPanelRequestInput>]>([
    ['resorts', { resorts: ['Чунцин'] }],
    ['hotels', { hotels: [{ key: 'k:1', name: '4 города Китая', at: [] }] }],
    ['a meal', { meals: ['BB'] }],
    ['a meal and better', { mealFrom: 'breakfast' }],
    ['stars', { stars: [4] }],
    ['a budget', { budget: { max: 2000, currency: 'USD' } }],
  ])('are none when the search asked %s: the calendar asks without them', (_name, filter) => {
    expect(searchedDaysOf({ ...ASKED, ...filter }, [found('2026-12-23', 2483.72)])).toBeUndefined();
  });

  it('tell the calendar only while it asks what the search asked: the city, the country, the party, the nights', () => {
    const searched = searchedDaysOf({ ...ASKED, childrenAges: [5] }, [
      found('2026-12-23', 2483.72),
    ]);

    expect(searchedPricesFor(searched, { ...NOW, ages: [5] })).toHaveLength(1);
    for (const change of [
      { departure: 'Бишкек' },
      { country: 'Вьетнам' },
      { adults: 3 },
      { ages: [] },
      { ages: [6] },
      { nightsFrom: 8 },
      { nightsTo: 9 },
    ]) {
      expect(
        searchedPricesFor(searched, { ...NOW, ages: [5], ...change }),
        JSON.stringify(change),
      ).toEqual([]);
    }
    expect(searchedPricesFor(undefined, NOW)).toEqual([]);
  });

  it('take the cheaper of two prices in som, else of one currency; else the calendar keeps its own', () => {
    const one = { ...price('2026-12-23', 1000), priceKgs: 87_500 };
    expect(cheaperPrice({ ...price('2026-12-23', 900), priceKgs: 78_750 }, one)).toBe(true);
    expect(cheaperPrice({ ...price('2026-12-23', 900), priceKgs: null }, one)).toBe(false);
    expect(cheaperPrice(one, { ...price('2026-12-23', 900), priceKgs: null })).toBe(true);
    expect(cheaperPrice(price('2026-12-23', 900), price('2026-12-23', 1000))).toBe(true);
    expect(cheaperPrice(price('2026-12-23', 900, 'EUR'), price('2026-12-23', 1000))).toBe(false);
  });
});
