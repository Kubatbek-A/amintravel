import { SETTINGS, type SearchQuery } from '@amin/contracts';
import type { PinoLogger } from 'nestjs-pino';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SettingsService } from '../settings/settings.service.js';
import { SupplierError } from '../suppliers/supplier-error.js';
import type { SearchableSupplier, SupplierState } from '../suppliers/suppliers.service.js';
import type { SupplierCheckInDay, TravelSupplier } from '../suppliers/travel-supplier.js';
import {
  DEPARTURE_DATES_CONCURRENCY,
  DepartureDates,
  type DepartureParty,
  mergeDepartureDays,
} from './departure-dates.js';
import type { CatalogMatch, SupplierPlan } from './search-catalog.js';

/*
 * The days with departures for the calendar of the «Поиск туров» form (stage 10, part 74 — the
 * owner, 2026-12-08: «если на эти даты нету вылетов то обычным цветом а если есть то зеленым»):
 * SAMO's `SearchTour_CHECKIN` of each supplier that sells the direction, together; one that fails
 * is said, one without the method is not asked; each answer kept `search.departureDatesMinutes`.
 * Part 75 (the owner: «только дни с местами. там где нет мест но есть вылеты красить красным. а где
 * мало мест желтым»): the seats of each day for the party of the form, the best of the suppliers.
 */

const BISHKEK_TURKEY = ['Бишкек', 'Турция'] as const;
const FAMILY: DepartureParty = { adults: 2, children: 1 };

const state = (code: string, name: string, n: number): SupplierState => ({
  id: `0199a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5${n}`,
  code,
  name,
  adapter: 'samo',
  envIndex: n,
  enabled: true,
  configured: true,
});

/** The days `dates`, each with `seats`. */
const days = (seats: SupplierCheckInDay['seats'], ...dates: string[]): SupplierCheckInDay[] =>
  dates.map((date) => ({ date, seats }));

/**
 * A supplier whose `SearchTour_CHECKIN` answers `answer` (days or a failure); null — no seats of
 * the days, the night calendar's `listCheckIns` alone.
 */
function supplier(
  code: string,
  name: string,
  n: number,
  answer: SupplierCheckInDay[] | Error | null,
) {
  const listCheckInSeats = vi.fn<
    (departureId: string, countryId: string, party: DepartureParty) => Promise<SupplierCheckInDay[]>
  >(() => (answer instanceof Error ? Promise.reject(answer) : Promise.resolve(answer ?? [])));
  const listCheckIns = vi.fn(() => Promise.resolve(['2027-01-10']));
  const adapter = {
    capabilities: new Set(['search', 'calendar']),
    listCheckIns,
    ...(answer === null ? {} : { listCheckInSeats }),
  } as unknown as TravelSupplier;
  return {
    searchable: { supplier: state(code, name, n), adapter },
    listCheckInSeats,
    listCheckIns,
  };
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

/** The service over a catalog that matches the city and the country to `plans` (or answers so). */
function service(
  plans: SupplierPlan[] | CatalogMatch,
  minutes: number = SETTINGS['search.departureDatesMinutes'].default,
) {
  const match = vi.fn<
    (query: SearchQuery, suppliers: readonly SearchableSupplier[]) => Promise<CatalogMatch>
  >(() =>
    Promise.resolve<CatalogMatch>(
      Array.isArray(plans) ? { kind: 'matched', plans, unsold: [] } : plans,
    ),
  );
  const warn = vi.fn();
  const dates = new DepartureDates(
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
        Promise.resolve(key === 'search.departureDatesMinutes' ? minutes : undefined),
    } as unknown as Pick<SettingsService, 'get'>,
    { warn } as unknown as PinoLogger,
  );
  return { dates, match, warn };
}

const KOMPAS_OK = { supplier: 'kompas', name: 'Kompas', ok: true };

describe('DepartureDates', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('keeps the days an hour by default, 0 to a day', () => {
    expect(SETTINGS['search.departureDatesMinutes'].default).toBe(60);
    expect(SETTINGS['search.departureDatesMinutes'].schema.safeParse(0).success).toBe(true);
    expect(SETTINGS['search.departureDatesMinutes'].schema.safeParse(1441).success).toBe(false);
  });

  it('puts the days of the suppliers together: each once, in order, with the best seats of a day', () => {
    expect(
      mergeDepartureDays([
        [
          ...days('none', '2027-01-12'),
          ...days('few', '2027-01-10'),
          ...days('unknown', '2027-01-13'),
        ],
        [
          ...days('unknown', '2027-01-12'),
          ...days('seats', '2027-01-10'),
          ...days('none', '2027-01-11'),
          ...days('few', '2027-01-13'),
        ],
        [],
      ]),
    ).toEqual([
      { date: '2027-01-10', seats: 'seats' },
      { date: '2027-01-11', seats: 'none' },
      { date: '2027-01-12', seats: 'unknown' },
      { date: '2027-01-13', seats: 'few' },
    ]);
  });

  it('takes seats over few, few over unknown, unknown over none, whichever supplier says it', () => {
    const order = ['seats', 'few', 'unknown', 'none'] as const;
    for (const [at, better] of order.entries()) {
      for (const worse of order.slice(at + 1)) {
        const best = [{ date: '2027-01-10', seats: better }];
        expect(mergeDepartureDays([days(worse, '2027-01-10'), days(better, '2027-01-10')])).toEqual(
          best,
        );
        expect(mergeDepartureDays([days(better, '2027-01-10'), days(worse, '2027-01-10')])).toEqual(
          best,
        );
      }
    }
  });

  it('asks each supplier by its own ids of the city and the country for the party, and answers with the days of both', async () => {
    const kompas = supplier('kompas', 'Kompas', 1, [
      ...days('seats', '2027-01-10'),
      ...days('few', '2027-01-12'),
    ]);
    const crystal = supplier('crystalbay', 'Crystal Bay', 2, [
      ...days('none', '2027-01-11'),
      ...days('unknown', '2027-01-12'),
    ]);
    const { dates, match } = service([
      plan(kompas.searchable, '1', '6'),
      plan(crystal.searchable, '7', '60'),
    ]);

    expect(await dates.of(...BISHKEK_TURKEY, FAMILY)).toEqual({
      dates: ['2027-01-10', '2027-01-11', '2027-01-12'],
      days: [
        { date: '2027-01-10', seats: 'seats' },
        { date: '2027-01-11', seats: 'none' },
        { date: '2027-01-12', seats: 'few' },
      ],
      suppliers: [KOMPAS_OK, { supplier: 'crystalbay', name: 'Crystal Bay', ok: true }],
    });
    expect(kompas.listCheckInSeats).toHaveBeenCalledWith('1', '6', FAMILY);
    expect(crystal.listCheckInSeats).toHaveBeenCalledWith('7', '60', FAMILY);
    // The catalog is asked as the search asks it: the names, no resort, meal or stars.
    expect(match.mock.calls[0]![0]).toMatchObject({
      departure: 'Бишкек',
      country: 'Турция',
      resorts: [],
      meals: [],
      stars: [],
    });
  });

  it('asks for two adults without children when the party is not said', async () => {
    const kompas = supplier('kompas', 'Kompas', 1, days('seats', '2027-01-10'));
    const { dates } = service([plan(kompas.searchable, '1', '6')]);

    await dates.of(...BISHKEK_TURKEY);

    expect(kompas.listCheckInSeats).toHaveBeenCalledWith('1', '6', { adults: 2, children: 0 });
  });

  it('answers with the days of one supplier when the other fails, and says which did not answer', async () => {
    const kompas = supplier('kompas', 'Kompas', 1, days('few', '2027-01-10'));
    const crystal = supplier(
      'crystalbay',
      'Crystal Bay',
      2,
      new SupplierError({ code: 'timeout', action: 'SearchTour_CHECKIN' }),
    );
    const { dates, warn } = service([
      plan(kompas.searchable, '1', '6'),
      plan(crystal.searchable, '7', '60'),
    ]);

    expect(await dates.of(...BISHKEK_TURKEY, FAMILY)).toEqual({
      dates: ['2027-01-10'],
      days: [{ date: '2027-01-10', seats: 'few' }],
      suppliers: [KOMPAS_OK, { supplier: 'crystalbay', name: 'Crystal Bay', ok: false }],
    });
    // The supplier's failure is in its error log already (SamoTransport): not logged twice.
    expect(warn).not.toHaveBeenCalled();
  });

  it('logs a failure of our own, and answers all the same', async () => {
    const kompas = supplier('kompas', 'Kompas', 1, new TypeError('not a supplier failure'));
    const { dates, warn } = service([plan(kompas.searchable, '1', '6')]);

    expect(await dates.of(...BISHKEK_TURKEY, FAMILY)).toEqual({
      dates: [],
      days: [],
      suppliers: [{ ...KOMPAS_OK, ok: false }],
    });
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it('does not ask a supplier without the seats of the days, nor names it', async () => {
    const kompas = supplier('kompas', 'Kompas', 1, days('seats', '2027-01-10'));
    const other = supplier('other', 'Other', 3, null);
    const { dates } = service([
      plan(kompas.searchable, '1', '6'),
      plan(other.searchable, '9', '9'),
    ]);

    expect(await dates.of(...BISHKEK_TURKEY, FAMILY)).toEqual({
      dates: ['2027-01-10'],
      days: [{ date: '2027-01-10', seats: 'seats' }],
      suppliers: [KOMPAS_OK],
    });
    // Its days without the seats (the night calendar's) are not mixed in.
    expect(other.listCheckIns).not.toHaveBeenCalled();
  });

  it('answers with no day and no supplier when nobody sells the country from the city', async () => {
    const { dates } = service({
      kind: 'unknown',
      field: 'country',
      values: ['Атлантида'],
      options: ['Турция'],
    });

    expect(await dates.of('Бишкек', 'Атлантида', FAMILY)).toEqual({
      dates: [],
      days: [],
      suppliers: [],
    });
  });

  it('keeps the days of a supplier `search.departureDatesMinutes`, then asks again', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-08T06:00:00Z'));
    const kompas = supplier('kompas', 'Kompas', 1, days('seats', '2027-01-10'));
    const { dates } = service([plan(kompas.searchable, '1', '6')], 60);

    await dates.of(...BISHKEK_TURKEY, FAMILY);
    await dates.of(...BISHKEK_TURKEY, FAMILY);
    expect(kompas.listCheckInSeats).toHaveBeenCalledTimes(1);
    vi.setSystemTime(new Date('2026-12-08T06:59:00Z'));
    expect((await dates.of(...BISHKEK_TURKEY, FAMILY)).dates).toEqual(['2027-01-10']);
    expect(kompas.listCheckInSeats).toHaveBeenCalledTimes(1);
    vi.setSystemTime(new Date('2026-12-08T07:00:01Z'));
    await dates.of(...BISHKEK_TURKEY, FAMILY);
    expect(kompas.listCheckInSeats).toHaveBeenCalledTimes(2);
  });

  it('keeps the days of each party apart: the seats are for that many', async () => {
    const kompas = supplier('kompas', 'Kompas', 1, days('seats', '2027-01-10'));
    const { dates } = service([plan(kompas.searchable, '1', '6')]);

    await dates.of(...BISHKEK_TURKEY, FAMILY);
    await dates.of(...BISHKEK_TURKEY, { adults: 2, children: 1 });
    expect(kompas.listCheckInSeats).toHaveBeenCalledTimes(1);
    await dates.of(...BISHKEK_TURKEY, { adults: 2, children: 0 });
    await dates.of(...BISHKEK_TURKEY, { adults: 3, children: 1 });
    expect(kompas.listCheckInSeats.mock.calls.map((call) => call[2])).toEqual([
      FAMILY,
      { adults: 2, children: 0 },
      { adults: 3, children: 1 },
    ]);
  });

  it('keeps nothing with the setting at 0, nor an answer that failed', async () => {
    const kompas = supplier('kompas', 'Kompas', 1, days('seats', '2027-01-10'));
    const { dates } = service([plan(kompas.searchable, '1', '6')], 0);
    await dates.of(...BISHKEK_TURKEY, FAMILY);
    await dates.of(...BISHKEK_TURKEY, FAMILY);
    expect(kompas.listCheckInSeats).toHaveBeenCalledTimes(2);

    const crystal = supplier(
      'crystalbay',
      'Crystal Bay',
      2,
      new SupplierError({ code: 'unavailable', action: 'SearchTour_CHECKIN' }),
    );
    const failing = service([plan(crystal.searchable, '7', '60')], 60);
    await failing.dates.of(...BISHKEK_TURKEY, FAMILY);
    await failing.dates.of(...BISHKEK_TURKEY, FAMILY);
    expect(crystal.listCheckInSeats).toHaveBeenCalledTimes(2);
  });

  it('asks at most DEPARTURE_DATES_CONCURRENCY directions of a supplier at a time', async () => {
    const kompas = supplier('kompas', 'Kompas', 1, []);
    const answers: (() => void)[] = [];
    kompas.listCheckInSeats.mockImplementation(
      () => new Promise((resolve) => answers.push(() => resolve(days('seats', '2027-01-10')))),
    );
    const { dates, match } = service([plan(kompas.searchable, '1', '6')]);
    for (const country of ['6', '7', '8']) {
      match.mockResolvedValueOnce({
        kind: 'matched',
        plans: [plan(kompas.searchable, '1', country)],
        unsold: [],
      });
    }
    const asked = [
      dates.of('Бишкек', 'Турция', FAMILY),
      dates.of('Бишкек', 'Египет', FAMILY),
      dates.of('Бишкек', 'ОАЭ', FAMILY),
    ];
    await vi.waitFor(() => expect(kompas.listCheckInSeats).toHaveBeenCalledTimes(2));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(kompas.listCheckInSeats).toHaveBeenCalledTimes(DEPARTURE_DATES_CONCURRENCY);
    answers.shift()!();
    await vi.waitFor(() => expect(kompas.listCheckInSeats).toHaveBeenCalledTimes(3));
    answers.forEach((answer) => answer());
    expect((await Promise.all(asked)).map((one) => one.dates)).toEqual([
      ['2027-01-10'],
      ['2027-01-10'],
      ['2027-01-10'],
    ]);
  });

  it('a second request while the first is asked waits for the same answer', async () => {
    const kompas = supplier('kompas', 'Kompas', 1, days('seats', '2027-01-10'));
    const { dates } = service([plan(kompas.searchable, '1', '6')]);
    const [one, two] = await Promise.all([
      dates.of(...BISHKEK_TURKEY, FAMILY),
      dates.of(...BISHKEK_TURKEY, FAMILY),
    ]);
    expect(one).toEqual(two);
    expect(kompas.listCheckInSeats).toHaveBeenCalledTimes(1);
  });
});
