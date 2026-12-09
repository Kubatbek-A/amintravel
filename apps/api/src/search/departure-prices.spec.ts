import { type PanelDeparturePriceCounts, SETTINGS, type SearchQuery } from '@amin/contracts';
import type { PinoLogger } from 'nestjs-pino';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SettingsService } from '../settings/settings.service.js';
import { SupplierError } from '../suppliers/supplier-error.js';
import type { SearchableSupplier, SupplierState } from '../suppliers/suppliers.service.js';
import type {
  SupplierListing,
  SupplierOffer,
  SupplierSearchQuery,
  TravelSupplier,
} from '../suppliers/travel-supplier.js';
import {
  cheapestOfDays,
  DEPARTURE_PRICES_CONCURRENCY,
  DEPARTURE_PRICES_QUEUE,
  type DepartureAsk,
  DeparturePrices,
  halvesOf,
  lastDayOfMonth,
  mergeDayOffers,
  monthChunks,
  monthWindow,
  readDays,
} from './departure-prices.js';
import type { CatalogMatch, SupplierPlan } from './search-catalog.js';
import { addDays } from './search-plan.js';

/*
 * The prices of the days of a month for the calendar of the «Поиск туров» form (stage 10, part 77 —
 * the owner, 2026-12-08: «Почему здесь все отмечается что есть. А по результатам нету… Как сделано
 * в tourvisor??», then «Хорошо делай все»): the request of prices of the search by date (`byDate`)
 * for the party and the nights of the form, a request a month a supplier, the cheapest tour of each
 * day of all the suppliers. Part 81 (the owner, 2026-12-09: «почему отличается от компаса? … сделай
 * как у них»): the price of a day is told when known and colours nothing — the requests of the
 * hotels of the days not sold (part 79) are gone.
 */

/** Noon of 5 January 2027 in Bishkek: January is asked from the 5th. */
const NOW = new Date('2027-01-05T06:00:00Z');
const FAMILY: DepartureAsk = { adults: 2, childrenAges: [5], nights: { from: 7, to: 10 } };
const RATES = { USD: 87.5, EUR: 95 };
const ALMATY_CHINA = ['Алматы', 'Китай'] as const;

const offer = (
  checkIn: string,
  price: number,
  more: Partial<SupplierOffer> = {},
): SupplierOffer => ({
  externalId: `0x${checkIn}-${price}`,
  hotelExternalId: '1001',
  hotelName: 'Yalong Pearl Hotel',
  resortExternalId: '113',
  resortName: 'Sanya',
  room: 'Superior',
  meal: 'BB',
  checkIn,
  nights: 7,
  price,
  currency: 'USD',
  hotelAvailability: 'yes',
  flightThere: 'yes',
  flightBack: 'yes',
  stopSale: false,
  request: {},
  details: {},
  ...more,
});

const state = (code: string, name: string, n: number): SupplierState => ({
  id: `0199a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5${n}`,
  code,
  name,
  adapter: 'samo',
  envIndex: n,
  enabled: true,
  configured: true,
});

/** What a supplier answers a request of prices: offers, a failure, or a function of the request. */
type Answer = SupplierOffer[] | Error | ((query: SupplierSearchQuery) => Promise<SupplierOffer[]>);

/** A supplier whose `searchOffers` answers `answer`. */
function supplier(code: string, name: string, n: number, answer: Answer) {
  const searchOffers = vi.fn(
    async (query: SupplierSearchQuery): Promise<SupplierListing<SupplierOffer>> => {
      if (answer instanceof Error) throw answer;
      const items = Array.isArray(answer) ? answer : await answer(query);
      return { items, skipped: 0, problems: [] };
    },
  );
  const adapter = {
    capabilities: new Set(['search']),
    searchOffers,
  } as unknown as TravelSupplier;
  return { searchable: { supplier: state(code, name, n), adapter }, searchOffers };
}

/** The plan of a supplier for the city and the country: its own ids of them. */
const plan = (
  { supplier: one, adapter }: SearchableSupplier,
  departureId: string,
  countryId: string,
): SupplierPlan => ({
  supplier: one,
  adapter,
  departureId,
  countryId,
  resortIds: [],
  mealIds: [],
  starGroupIds: [],
});

/**
 * The service over a catalog that matches the city and the country to `plans` (or answers so),
 * the prices kept `minutes` (`search.departurePricesMinutes`, part 80); `search.cacheMinutes` —
 * its default, so that a test of the cache tells which of the two is read.
 */
function service(
  plans: SupplierPlan[] | CatalogMatch,
  minutes: number = SETTINGS['search.departurePricesMinutes'].default,
) {
  const match = vi.fn<
    (query: SearchQuery, suppliers: readonly SearchableSupplier[]) => Promise<CatalogMatch>
  >(() =>
    Promise.resolve<CatalogMatch>(
      Array.isArray(plans) ? { kind: 'matched', plans, unsold: [] } : plans,
    ),
  );
  const warn = vi.fn();
  const info = vi.fn();
  const prices = new DeparturePrices(
    { match },
    {
      searchable: () =>
        Promise.resolve(
          Array.isArray(plans)
            ? plans.map(({ supplier: one, adapter }) => ({ supplier: one, adapter }))
            : [],
        ),
    },
    {
      get: (key: string) =>
        Promise.resolve(
          key === 'search.departurePricesMinutes'
            ? minutes
            : key === 'search.cacheMinutes'
              ? SETTINGS['search.cacheMinutes'].default
              : key === 'business.kgsRates'
                ? RATES
                : undefined,
        ),
    } as unknown as Pick<SettingsService, 'get'>,
    { warn, info } as unknown as PinoLogger,
  );
  return { prices, match, warn, info };
}

const narrow = (samoCode = 101) =>
  new SupplierError({
    code: 'narrow_range',
    action: 'SearchTour_PRICES',
    samoCode,
    detail: samoCode === 102 ? 'Уменьшите количество ночей' : 'Уменьшите интервал дат',
  });

/**
 * What a supplier read of a month by date (part 79): its rows and those not sold; the counts of the
 * requests of the hotels, gone in part 81, at 0 — a page loaded before wants them one release more.
 */
const counts = (rows: number, dropped = 0): PanelDeparturePriceCounts => ({
  rows,
  dropped,
  topUps: 0,
  toppedUp: 0,
  unchecked: 0,
});

/** Not sold: no rooms in the hotel (SAMO `hotelAvailability` `N`; FILTER=1 keeps such a row). */
const NO_ROOMS: Partial<SupplierOffer> = { hotelAvailability: 'no' };

/** A promise and the functions that settle it. */
function deferred<T>() {
  let resolve: (value: T) => void = () => undefined;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

describe('the month of the calendar', () => {
  it('is asked from today to its last day; a month passed, or beyond the last day of the search, not at all', () => {
    expect(lastDayOfMonth('2026-12')).toBe('2026-12-31');
    expect(lastDayOfMonth('2027-02')).toBe('2027-02-28');
    expect(lastDayOfMonth('2028-02')).toBe('2028-02-29');
    expect(monthWindow('2027-01', '2027-01-05', '2028-07-07')).toEqual({
      from: '2027-01-05',
      to: '2027-01-31',
    });
    expect(monthWindow('2027-02', '2027-01-05', '2028-07-07')).toEqual({
      from: '2027-02-01',
      to: '2027-02-28',
    });
    expect(monthWindow('2026-12', '2027-01-05', '2028-07-07')).toBeUndefined();
    expect(monthWindow('2028-07', '2027-01-05', '2028-07-07')).toEqual({
      from: '2028-07-01',
      to: '2028-07-07',
    });
    expect(monthWindow('2028-08', '2027-01-05', '2028-07-07')).toBeUndefined();
  });

  it('is one request at the limit of Kompas, 31 days; a longer window — ranges in order', () => {
    expect(monthChunks({ from: '2027-01-01', to: '2027-01-31' })).toEqual([
      { from: '2027-01-01', to: '2027-01-31' },
    ]);
    expect(monthChunks({ from: '2027-01-01', to: '2027-02-10' })).toEqual([
      { from: '2027-01-01', to: '2027-01-10' },
      { from: '2027-01-11', to: '2027-02-10' },
    ]);
  });

  it('is asked in two halves when the supplier refuses the range; a day is not halved', () => {
    expect(halvesOf({ from: '2027-01-01', to: '2027-01-31' })).toEqual([
      { from: '2027-01-01', to: '2027-01-15' },
      { from: '2027-01-16', to: '2027-01-31' },
    ]);
    expect(halvesOf({ from: '2027-01-05', to: '2027-01-06' })).toEqual([
      { from: '2027-01-05', to: '2027-01-05' },
      { from: '2027-01-06', to: '2027-01-06' },
    ]);
    expect(halvesOf({ from: '2027-01-05', to: '2027-01-05' })).toBeUndefined();
  });
});

describe('the cheapest tour of each day', () => {
  const JANUARY = { from: '2027-01-05', to: '2027-01-31' };

  it('is the cheapest in som the search would keep: sold, of the window', () => {
    const days = cheapestOfDays(
      [
        offer('2027-01-10', 1000),
        // 900 EUR is 85 500 som, cheaper than 1000 USD (87 500 som).
        offer('2027-01-10', 900, { currency: 'EUR' }),
        offer('2027-01-11', 800, { stopSale: true }),
        offer('2027-01-11', 950, { flightBack: 'no' }),
        offer('2027-01-11', 1200, { nights: 10 }),
        offer('2027-01-12', 700, { hotelAvailability: 'no' }),
        offer('2027-02-01', 600),
      ],
      'kompas-id',
      FAMILY,
      RATES,
      JANUARY,
    );

    expect(
      days.map(({ date, record }) => [date, record.price, record.currency, record.nights]),
    ).toEqual([
      ['2027-01-10', 900, 'EUR', 7],
      ['2027-01-11', 1200, 'USD', 10],
    ]);
    expect(days[0]!.record).toMatchObject({
      supplierId: 'kompas-id',
      priceKgs: 85_500,
      adults: 2,
      childrenAges: [5],
    });
  });

  it('leaves a day whose cheapest row cannot be sold without a price: a row a day (byDate)', () => {
    expect(
      cheapestOfDays(
        [offer('2027-01-10', 700, { hotelAvailability: 'no' })],
        'kompas-id',
        FAMILY,
        RATES,
        JANUARY,
      ),
    ).toEqual([]);
  });

  // Part 79, cut down in part 81: what is told of a range is its rows and those not sold — the days
  // of a row without a price are asked no more.
  it('of a range is told with the rows of the answer and those not sold', () => {
    const read = readDays(
      [
        offer('2026-12-10', 700, NO_ROOMS),
        offer('2026-12-11', 650, NO_ROOMS),
        offer('2026-12-11', 900),
        offer('2026-12-12', 400, { stopSale: true }),
        // Not of the range.
        offer('2027-01-02', 300, NO_ROOMS),
      ],
      'kompas-id',
      FAMILY,
      RATES,
      { from: '2026-12-09', to: '2026-12-31' },
    );

    expect(read).toEqual({
      days: [expect.objectContaining({ date: '2026-12-11' })],
      rows: 4,
      dropped: 3,
    });
    expect(read.days[0]!.record.price).toBe(900);
  });

  it('is the cheapest of all the suppliers, in som; a price without a rate after those with one', () => {
    const of = (supplierId: string, offers: SupplierOffer[]) =>
      cheapestOfDays(offers, supplierId, FAMILY, RATES, JANUARY);

    expect(
      mergeDayOffers([
        {
          supplier: 'kompas',
          days: of('k', [
            offer('2027-01-10', 1000),
            offer('2027-01-12', 500),
            offer('2027-01-13', 400),
          ]),
        },
        {
          supplier: 'crystalbay',
          days: of('c', [
            offer('2027-01-10', 900, { currency: 'EUR', nights: 9 }),
            offer('2027-01-11', 600),
            offer('2027-01-13', 100, { currency: 'CNY' }),
          ]),
        },
      ]),
    ).toEqual([
      {
        date: '2027-01-10',
        price: 900,
        currency: 'EUR',
        priceKgs: 85_500,
        nights: 9,
        supplier: 'crystalbay',
      },
      {
        date: '2027-01-11',
        price: 600,
        currency: 'USD',
        priceKgs: 52_500,
        nights: 7,
        supplier: 'crystalbay',
      },
      {
        date: '2027-01-12',
        price: 500,
        currency: 'USD',
        priceKgs: 43_750,
        nights: 7,
        supplier: 'kompas',
      },
      {
        date: '2027-01-13',
        price: 400,
        currency: 'USD',
        priceKgs: 35_000,
        nights: 7,
        supplier: 'kompas',
      },
    ]);
  });
});

describe('DeparturePrices', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('asks each supplier the prices by date of the month from today for the conditions of the form, a request a month, and answers with the cheapest of each day', async () => {
    const kompas = supplier('kompas', 'Kompas', 1, [
      offer('2027-01-10', 1000),
      offer('2027-01-12', 500),
    ]);
    const crystal = supplier('crystalbay', 'Crystal Bay', 2, [
      offer('2027-01-10', 900, { currency: 'EUR' }),
      offer('2027-01-11', 600),
    ]);
    const { prices, match, info } = service([
      plan(kompas.searchable, '1', '6'),
      plan(crystal.searchable, '7', '60'),
    ]);

    expect(await prices.of(...ALMATY_CHINA, '2027-01', FAMILY)).toEqual({
      month: '2027-01',
      days: [
        expect.objectContaining({ date: '2027-01-10', price: 900, supplier: 'crystalbay' }),
        expect.objectContaining({ date: '2027-01-11', price: 600, supplier: 'crystalbay' }),
        expect.objectContaining({ date: '2027-01-12', price: 500, supplier: 'kompas' }),
      ],
      suppliers: [
        { supplier: 'kompas', name: 'Kompas', ok: true, counts: counts(2) },
        { supplier: 'crystalbay', name: 'Crystal Bay', ok: true, counts: counts(2) },
      ],
    });
    expect(kompas.searchOffers).toHaveBeenCalledTimes(1);
    expect(kompas.searchOffers).toHaveBeenCalledWith(
      {
        departureId: '1',
        countryId: '6',
        resortIds: [],
        mealIds: [],
        starGroupIds: [],
        checkIn: { from: '2027-01-05', to: '2027-01-31' },
        nights: { from: 7, to: 10 },
        adults: 2,
        childrenAges: [5],
        byDate: true,
      },
      1,
      { signal: expect.any(AbortSignal) as AbortSignal },
    );
    expect(crystal.searchOffers.mock.calls[0]![0]).toMatchObject({
      departureId: '7',
      countryId: '60',
    });
    // The catalog is asked as the search asks it: the names, no resort, meal or stars.
    expect(match.mock.calls[0]![0]).toMatchObject({
      departure: 'Алматы',
      country: 'Китай',
      resorts: [],
      meals: [],
      stars: [],
    });
    // Each request to a supplier is told: who, which range, how many rows.
    expect(info).toHaveBeenCalledWith(
      expect.objectContaining({
        supplier: 'kompas',
        from: '2027-01-05',
        to: '2027-01-31',
        rows: 2,
      }),
      'the prices of the days of departure asked',
    );
  });

  // Part 81 — the owner, 2026-12-09: «почему отличается от компаса? у нас показывается нет а у
  // компаса есть. сделай как у них». By date a supplier does not answer a row of every day; the
  // calendar colours the days by the seats of their flights, so a day without a price is not asked
  // again by the hotels (part 79).
  it('leaves a day whose cheapest row by date cannot be sold without a price and asks nothing more: a request a month a supplier', async () => {
    const kompas = supplier('kompas', 'Kompas', 1, [
      offer('2027-01-23', 700, NO_ROOMS),
      offer('2027-01-25', 1000),
    ]);
    const { prices, info } = service([plan(kompas.searchable, '1', '6')]);

    const answer = await prices.of(...ALMATY_CHINA, '2027-01', FAMILY);

    expect(answer).toEqual({
      month: '2027-01',
      days: [expect.objectContaining({ date: '2027-01-25', price: 1000, supplier: 'kompas' })],
      suppliers: [{ supplier: 'kompas', name: 'Kompas', ok: true, counts: counts(2, 1) }],
    });
    expect(kompas.searchOffers).toHaveBeenCalledTimes(1);
    expect(kompas.searchOffers.mock.calls[0]![0].byDate).toBe(true);
    // Told to the log: the request with its rows not sold, then the month.
    expect(info).toHaveBeenCalledWith(
      expect.objectContaining({ supplier: 'kompas', rows: 2, dropped: 1 }),
      'the prices of the days of departure asked',
    );
    expect(info).toHaveBeenCalledWith(
      { supplier: 'kompas', month: '2027-01', ok: true, rows: 2, dropped: 1 },
      'the prices of the days of departure read',
    );
    // Kept: the same conditions ask nothing again.
    await prices.of(...ALMATY_CHINA, '2027-01', FAMILY);
    expect(kompas.searchOffers).toHaveBeenCalledTimes(1);
  });

  it('asks nothing for a month that has passed, nor when nobody sells the country from the city', async () => {
    const kompas = supplier('kompas', 'Kompas', 1, [offer('2027-01-10', 1000)]);
    const { prices, match } = service([plan(kompas.searchable, '1', '6')]);

    expect(await prices.of(...ALMATY_CHINA, '2026-12', FAMILY)).toEqual({
      month: '2026-12',
      days: [],
      suppliers: [],
    });
    expect(match).not.toHaveBeenCalled();
    expect(kompas.searchOffers).not.toHaveBeenCalled();

    const nobody = service({
      kind: 'unknown',
      field: 'country',
      values: ['Атлантида'],
      options: ['Китай'],
    });
    expect(await nobody.prices.of('Алматы', 'Атлантида', '2027-01', FAMILY)).toEqual({
      month: '2027-01',
      days: [],
      suppliers: [],
    });
  });

  it('keeps a month of the same conditions `search.departurePricesMinutes`; other nights, party, month — asked again', async () => {
    const kompas = supplier('kompas', 'Kompas', 1, [offer('2027-01-10', 1000)]);
    const { prices } = service([plan(kompas.searchable, '1', '6')]);

    await prices.of(...ALMATY_CHINA, '2027-01', FAMILY);
    await prices.of(...ALMATY_CHINA, '2027-01', { ...FAMILY, childrenAges: [5] });
    expect(kompas.searchOffers).toHaveBeenCalledTimes(1);
    await prices.of(...ALMATY_CHINA, '2027-01', { ...FAMILY, nights: { from: 9, to: 9 } });
    await prices.of(...ALMATY_CHINA, '2027-01', { ...FAMILY, childrenAges: [5, 12] });
    await prices.of(...ALMATY_CHINA, '2027-01', { ...FAMILY, adults: 3 });
    await prices.of(...ALMATY_CHINA, '2027-02', FAMILY);
    expect(kompas.searchOffers).toHaveBeenCalledTimes(5);
    vi.setSystemTime(
      new Date(NOW.getTime() + SETTINGS['search.departurePricesMinutes'].default * 60_000),
    );
    await prices.of(...ALMATY_CHINA, '2027-01', FAMILY);
    expect(kompas.searchOffers).toHaveBeenCalledTimes(6);
  });

  // Part 80 — the owner, 2026-12-09: «подними кэш до 30 минут».
  it('keeps the days `search.departurePricesMinutes`, 30 by default — not the 5 of `search.cacheMinutes`', async () => {
    const setting = SETTINGS['search.departurePricesMinutes'];
    expect(setting.default).toBe(30);
    expect(setting.schema.safeParse(0).success).toBe(true);
    expect(setting.schema.safeParse(1440).success).toBe(true);
    expect(setting.schema.safeParse(1441).success).toBe(false);
    expect(setting.schema.safeParse(-1).success).toBe(false);
    expect(setting.schema.safeParse(1.5).success).toBe(false);

    const kompas = supplier('kompas', 'Kompas', 1, [offer('2027-01-25', 1000)]);
    const { prices } = service([plan(kompas.searchable, '1', '6')]);
    const after = (minutes: number) => vi.setSystemTime(new Date(NOW.getTime() + minutes * 60_000));
    const priced = async () =>
      (await prices.of(...ALMATY_CHINA, '2027-01', FAMILY)).days.map(({ date, price }) => [
        date,
        price,
      ]);

    expect(await priced()).toEqual([['2027-01-25', 1000]]);
    expect(kompas.searchOffers).toHaveBeenCalledTimes(1);
    after(10);
    expect(await priced()).toEqual([['2027-01-25', 1000]]);
    after(29);
    await priced();
    expect(kompas.searchOffers).toHaveBeenCalledTimes(1);
    // Half an hour has passed: asked again.
    after(31);
    await priced();
    expect(kompas.searchOffers).toHaveBeenCalledTimes(2);
  });

  it('shares a request on its way, keeps no failure, and asks each time with 0 minutes', async () => {
    const answers: ReturnType<typeof deferred<SupplierOffer[]>>[] = [];
    const kompas = supplier('kompas', 'Kompas', 1, () => {
      const answer = deferred<SupplierOffer[]>();
      answers.push(answer);
      return answer.promise;
    });
    const { prices } = service([plan(kompas.searchable, '1', '6')]);

    const one = prices.of(...ALMATY_CHINA, '2027-01', FAMILY);
    const two = prices.of(...ALMATY_CHINA, '2027-01', FAMILY);
    await vi.waitFor(() => expect(answers).toHaveLength(1));
    answers[0]!.resolve([offer('2027-01-10', 1000)]);
    expect((await one).days).toHaveLength(1);
    expect((await two).days).toHaveLength(1);
    expect(kompas.searchOffers).toHaveBeenCalledTimes(1);

    const failing = supplier(
      'kompas',
      'Kompas',
      1,
      new SupplierError({
        code: 'unavailable',
        action: 'SearchTour_PRICES',
      }),
    );
    const { prices: again } = service([plan(failing.searchable, '1', '6')]);
    expect((await again.of(...ALMATY_CHINA, '2027-01', FAMILY)).suppliers).toEqual([
      { supplier: 'kompas', name: 'Kompas', ok: false, counts: counts(0) },
    ]);
    await again.of(...ALMATY_CHINA, '2027-01', FAMILY);
    expect(failing.searchOffers).toHaveBeenCalledTimes(2);

    const each = supplier('kompas', 'Kompas', 1, [offer('2027-01-10', 1000)]);
    const { prices: uncached } = service([plan(each.searchable, '1', '6')], 0);
    await uncached.of(...ALMATY_CHINA, '2027-01', FAMILY);
    await uncached.of(...ALMATY_CHINA, '2027-01', FAMILY);
    expect(each.searchOffers).toHaveBeenCalledTimes(2);
  });

  it(`asks ${DEPARTURE_PRICES_CONCURRENCY} ranges of a supplier at a time, the rest wait`, async () => {
    const answers: ReturnType<typeof deferred<SupplierOffer[]>>[] = [];
    const kompas = supplier('kompas', 'Kompas', 1, () => {
      const answer = deferred<SupplierOffer[]>();
      answers.push(answer);
      return answer.promise;
    });
    const { prices } = service([plan(kompas.searchable, '1', '6')]);

    const months = ['2027-01', '2027-02', '2027-03'].map((month) =>
      prices.of(...ALMATY_CHINA, month, FAMILY),
    );
    await vi.waitFor(() => expect(answers).toHaveLength(DEPARTURE_PRICES_CONCURRENCY));
    await new Promise((done) => setTimeout(done, 20));
    expect(kompas.searchOffers).toHaveBeenCalledTimes(DEPARTURE_PRICES_CONCURRENCY);
    answers[0]!.resolve([]);
    await vi.waitFor(() => expect(answers).toHaveLength(3));
    answers[1]!.resolve([]);
    answers[2]!.resolve([]);
    expect((await Promise.all(months)).map((answer) => answer.suppliers[0]!.ok)).toEqual([
      true,
      true,
      true,
    ]);
  });

  it('asks a range the supplier refuses as too wide (error 101) again in two halves', async () => {
    const kompas = supplier('kompas', 'Kompas', 1, (query) =>
      addDays(query.checkIn.from, 15) < query.checkIn.to
        ? Promise.reject(narrow())
        : Promise.resolve([offer(query.checkIn.from, 700)]),
    );
    const { prices } = service([plan(kompas.searchable, '1', '6')]);

    const answer = await prices.of(...ALMATY_CHINA, '2027-03', FAMILY);

    expect(kompas.searchOffers.mock.calls.map(([query]) => query.checkIn)).toEqual([
      { from: '2027-03-01', to: '2027-03-31' },
      { from: '2027-03-01', to: '2027-03-15' },
      { from: '2027-03-16', to: '2027-03-31' },
    ]);
    expect(answer.days.map((day) => day.date)).toEqual(['2027-03-01', '2027-03-16']);
    expect(answer.suppliers).toEqual([
      { supplier: 'kompas', name: 'Kompas', ok: true, counts: counts(2) },
    ]);
  });

  it('does not halve a range the supplier refuses as too many nights (error 102): halves would not help', async () => {
    const kompas = supplier('kompas', 'Kompas', 1, narrow(102));
    const { prices } = service([plan(kompas.searchable, '1', '6')]);

    const answer = await prices.of(...ALMATY_CHINA, '2027-03', FAMILY);

    expect(kompas.searchOffers).toHaveBeenCalledTimes(1);
    expect(answer.suppliers).toEqual([expect.objectContaining({ supplier: 'kompas', ok: false })]);
  });

  it('says the supplier that failed or timed out, the days of the other kept; a failure of ours is logged', async () => {
    const kompas = supplier(
      'kompas',
      'Kompas',
      1,
      new SupplierError({ code: 'timeout', action: 'SearchTour_PRICES' }),
    );
    const crystal = supplier('crystalbay', 'Crystal Bay', 2, [offer('2027-01-11', 600)]);
    const { prices, warn } = service([
      plan(kompas.searchable, '1', '6'),
      plan(crystal.searchable, '7', '60'),
    ]);

    expect(await prices.of(...ALMATY_CHINA, '2027-01', FAMILY)).toEqual({
      month: '2027-01',
      days: [expect.objectContaining({ date: '2027-01-11', supplier: 'crystalbay' })],
      suppliers: [
        { supplier: 'kompas', name: 'Kompas', ok: false, counts: counts(0) },
        { supplier: 'crystalbay', name: 'Crystal Bay', ok: true, counts: counts(1) },
      ],
    });
    // The supplier's own failure is in its error log already (SamoTransport).
    expect(warn).not.toHaveBeenCalled();

    const broken = supplier('kompas', 'Kompas', 1, new Error('a fault of ours'));
    const ours = service([plan(broken.searchable, '1', '6')]);
    expect((await ours.prices.of(...ALMATY_CHINA, '2027-01', FAMILY)).suppliers).toEqual([
      { supplier: 'kompas', name: 'Kompas', ok: false, counts: counts(0) },
    ]);
    expect(ours.warn).toHaveBeenCalledWith(
      expect.objectContaining({ supplier: 'kompas' }),
      'the prices of the days of departure of a supplier were not read',
    );
  });

  it('takes «nothing found» of a supplier as an answer with no day', async () => {
    const kompas = supplier(
      'kompas',
      'Kompas',
      1,
      new SupplierError({ code: 'no_results', action: 'SearchTour_PRICES', samoCode: 2101 }),
    );
    const { prices } = service([plan(kompas.searchable, '1', '6')]);

    expect(await prices.of(...ALMATY_CHINA, '2027-01', FAMILY)).toEqual({
      month: '2027-01',
      days: [],
      suppliers: [{ supplier: 'kompas', name: 'Kompas', ok: true, counts: counts(0) }],
    });
  });

  it(`puts at most ${DEPARTURE_PRICES_QUEUE} requests of a supplier in the queue: the next fails at once, not asked, not kept`, async () => {
    const answers: ReturnType<typeof deferred<SupplierOffer[]>>[] = [];
    const kompas = supplier('kompas', 'Kompas', 1, () => {
      const answer = deferred<SupplierOffer[]>();
      answers.push(answer);
      return answer.promise;
    });
    const { prices, warn } = service([plan(kompas.searchable, '1', '6')]);
    const asks = (n: number): DepartureAsk => ({ ...FAMILY, nights: { from: n, to: n } });
    const total = DEPARTURE_PRICES_CONCURRENCY + DEPARTURE_PRICES_QUEUE;

    const queued = Array.from({ length: total }, (_, at) =>
      prices.of(...ALMATY_CHINA, '2027-01', asks(at + 1)),
    );
    await vi.waitFor(() => expect(answers).toHaveLength(DEPARTURE_PRICES_CONCURRENCY));

    const refused = await prices.of(...ALMATY_CHINA, '2027-01', asks(total + 1));

    expect(refused.suppliers).toEqual([expect.objectContaining({ supplier: 'kompas', ok: false })]);
    expect(kompas.searchOffers).toHaveBeenCalledTimes(DEPARTURE_PRICES_CONCURRENCY);
    expect(warn).toHaveBeenCalledWith(
      expect.objectContaining({ supplier: 'kompas' }),
      expect.stringContaining('queue'),
    );

    // Not kept: once the queue has drained, the same ask is asked again.
    for (let at = 0; at < total; at += 1) {
      await vi.waitFor(() => expect(answers.length).toBeGreaterThan(at));
      answers[at]!.resolve([]);
    }
    await Promise.all(queued);
    const calls = kompas.searchOffers.mock.calls.length;
    const answered = prices.of(...ALMATY_CHINA, '2027-01', asks(total + 1));
    await vi.waitFor(() => expect(answers.length).toBe(calls + 1));
    answers[calls]!.resolve([]);
    expect((await answered).suppliers[0]!.ok).toBe(true);
  });
});
