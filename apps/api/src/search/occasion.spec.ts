import { describe, expect, it } from 'vitest';
import {
  addDays,
  canHoldOccasion,
  holdsOccasion,
  newYearDays,
  occasionDepartures,
  occasionRange,
  occasionWindows,
  queryHash,
  spansNewYear,
} from './search-plan.js';
import type { SearchQuery } from '@amin/contracts';

const MAY = { from: '2027-05-01', to: '2027-05-09' };
const MARCH_8 = { from: '2027-03-08', to: '2027-03-08' };
const AUTUMN = { from: '2027-10-28', to: '2027-11-05' };

describe('holdsOccasion (stage 10, part 16)', () => {
  it('is spansNewYear for the 31st of December', () => {
    for (const [checkIn, nights] of [
      ['2026-12-24', 7],
      ['2026-12-24', 8],
      ['2026-12-25', 6],
      ['2026-12-31', 7],
      ['2027-01-01', 7],
      ['2026-12-20', 7],
    ] as const) {
      expect(holdsOccasion(checkIn, nights, newYearDays(checkIn))).toBe(
        spansNewYear(checkIn, nights),
      );
    }
  });

  it('8 March for 7 nights: departures from the 2nd to the 8th', () => {
    expect(holdsOccasion('2027-03-01', 7, MARCH_8)).toBe(false);
    expect(holdsOccasion('2027-03-02', 7, MARCH_8)).toBe(true);
    expect(holdsOccasion('2027-03-08', 7, MARCH_8)).toBe(true);
    expect(holdsOccasion('2027-03-09', 7, MARCH_8)).toBe(false);
  });

  // The coordinator's decision of 2026-11-20 (the owner may change it): an occasion of 5 days or
  // more — the days of the trip from the departure to the return inclusive, `min(nights + 1, its
  // length) - 1` of them are the occasion's.
  const departures = (days: { from: string; to: string }, nights: number): string[] => {
    const found: string[] = [];
    for (let at = addDays(days.from, -nights - 3); at <= addDays(days.to, 3); at = addDays(at, 1)) {
      if (holdsOccasion(at, nights, days)) found.push(at);
    }
    return found;
  };
  const edges = (list: string[]): string[] => [list[0]!, list.at(-1)!];

  it('the May holidays (1–9 May) for 7 nights: from 30.04 to 03.05', () => {
    expect(edges(departures(MAY, 7))).toEqual(['2027-04-30', '2027-05-03']);
  });

  it('the May holidays for 10 nights: from 28.04 to 02.05', () => {
    expect(edges(departures(MAY, 10))).toEqual(['2027-04-28', '2027-05-02']);
  });

  it('the autumn holidays (3–9 November) for 7 nights: from 01.11 to 04.11', () => {
    const days = { from: '2027-11-03', to: '2027-11-09' };
    expect(edges(departures(days, 7))).toEqual(['2027-11-01', '2027-11-04']);
    expect(holdsOccasion('2027-11-02', 7, days)).toBe(true);
  });

  it('the winter holidays (29.12–08.01) for 7 nights: from 28.12 to 02.01', () => {
    const days = { from: '2026-12-29', to: '2027-01-08' };
    expect(edges(departures(days, 7))).toEqual(['2026-12-28', '2027-01-02']);
  });

  it('the autumn holidays (28.10–05.11) for 5 nights', () => {
    expect(holdsOccasion('2027-10-28', 5, AUTUMN)).toBe(true);
    expect(holdsOccasion('2027-10-27', 5, AUTUMN)).toBe(true);
    expect(holdsOccasion('2027-10-26', 5, AUTUMN)).toBe(false);
  });

  it('the occasions shorter than 5 days and the New Year are as before', () => {
    const days = { from: '2027-03-08', to: '2027-03-11' };
    expect(holdsOccasion('2027-03-04', 7, days)).toBe(false);
    expect(holdsOccasion('2027-03-05', 7, days)).toBe(true);
    expect(holdsOccasion('2027-03-08', 7, days)).toBe(true);
    expect(holdsOccasion('2027-03-09', 7, days)).toBe(false);
  });
});

describe('occasionDepartures and canHoldOccasion (stage 10, part 16)', () => {
  it('the New Year for 6–8 nights: some from the 24th, every one from the 26th', () => {
    expect(occasionDepartures(newYearDays('2026-12-01'), { from: 6, to: 8 })).toEqual({
      any: { from: '2026-12-24', to: '2026-12-31' },
      every: { from: '2026-12-26', to: '2026-12-31' },
    });
  });

  it('the May holidays for 6–8 nights: from 30.04 to the 4th, every stay — 30.04 to the 2nd', () => {
    expect(occasionDepartures(MAY, { from: 6, to: 8 })).toEqual({
      any: { from: '2027-04-30', to: '2027-05-04' },
      every: { from: '2027-04-30', to: '2027-05-02' },
    });
  });

  it('the departures of any and every are exactly those that hold the occasion', () => {
    const nights = { from: 6, to: 8 };
    const { any, every } = occasionDepartures(MAY, nights);
    for (let at = '2027-04-15'; at <= '2027-05-15'; at = addDays(at, 1)) {
      const some = [6, 7, 8].some((count) => holdsOccasion(at, count, MAY));
      const all = [6, 7, 8].every((count) => holdsOccasion(at, count, MAY));
      expect(some).toBe(at >= any.from && at <= any.to);
      expect(all).toBe(at >= every.from && at <= every.to);
    }
  });

  it('a range out of the occasion cannot hold it', () => {
    expect(canHoldOccasion({ from: '2027-04-01', to: '2027-04-20' }, { from: 7, to: 7 }, MAY)).toBe(
      false,
    );
    expect(canHoldOccasion({ from: '2027-04-25', to: '2027-05-01' }, { from: 7, to: 7 }, MAY)).toBe(
      true,
    );
  });
});

describe('occasionWindows (stage 10, part 16)', () => {
  it('8 March for 7 nights within 23.02–15.03: before, the departures that hold it, after', () => {
    expect(
      occasionWindows({ from: '2027-02-23', to: '2027-03-15' }, { from: 7, to: 7 }, MARCH_8, 3),
    ).toEqual({
      windows: [
        { from: '2027-02-23', to: '2027-03-01' },
        { from: '2027-03-02', to: '2027-03-08' },
        { from: '2027-03-09', to: '2027-03-15' },
      ],
      inTrip: { from: '2027-03-02', to: '2027-03-08' },
      held: { from: '2027-03-02', to: '2027-03-08' },
    });
  });

  it('one request: the departures that hold it for every number of nights only', () => {
    expect(
      occasionWindows({ from: '2027-04-24', to: '2027-05-11' }, { from: 6, to: 8 }, MAY, 1),
    ).toEqual({
      windows: [{ from: '2027-04-30', to: '2027-05-02' }],
      inTrip: { from: '2027-04-30', to: '2027-05-02' },
      held: { from: '2027-04-30', to: '2027-05-04' },
    });
  });

  it('two requests by default: every, then the rest of those that hold it for some nights', () => {
    const result = occasionWindows(
      { from: '2027-04-24', to: '2027-05-11' },
      { from: 6, to: 8 },
      MAY,
      2,
    )!;
    expect(result.windows).toEqual([
      { from: '2027-04-30', to: '2027-05-02' },
      { from: '2027-05-03', to: '2027-05-04' },
    ]);
    const covered = (at: string): boolean =>
      result.windows.some((one) => at >= one.from && at <= one.to);
    for (let at = '2027-04-24'; at <= '2027-05-11'; at = addDays(at, 1)) {
      if ([6, 7, 8].some((count) => holdsOccasion(at, count, MAY))) expect(covered(at)).toBe(true);
    }
  });

  it('three requests: the days before come after the rest of those that hold it', () => {
    expect(
      occasionWindows({ from: '2027-04-24', to: '2027-05-11' }, { from: 6, to: 8 }, MAY, 3)
        ?.windows,
    ).toEqual(
      [
        { from: '2027-04-30', to: '2027-05-02' },
        { from: '2027-05-03', to: '2027-05-04' },
        { from: '2027-04-24', to: '2027-04-29' },
      ].sort((one, other) => (one.from < other.from ? -1 : 1)),
    );
  });

  it('the New Year, no days before in the range: one window, never the days after in two', () => {
    expect(
      occasionWindows(
        { from: '2026-12-22', to: '2027-01-04' },
        { from: 11, to: 11 },
        newYearDays('2026-12-22'),
        2,
      )?.windows,
    ).toEqual([{ from: '2026-12-22', to: '2026-12-31' }]);
  });

  it('the New Year: the windows are as before (before, those that hold it, after)', () => {
    const range = { from: '2026-12-15', to: '2027-01-05' };
    const days = newYearDays('2026-12-15');
    expect(occasionWindows(range, { from: 7, to: 7 }, days, 3)?.windows).toEqual([
      { from: '2026-12-15', to: '2026-12-24' },
      { from: '2026-12-25', to: '2026-12-31' },
      { from: '2027-01-01', to: '2027-01-05' },
    ]);
    expect(occasionWindows(range, { from: 7, to: 7 }, days, 2)?.windows).toEqual([
      { from: '2026-12-15', to: '2026-12-24' },
      { from: '2026-12-25', to: '2026-12-31' },
    ]);
  });

  it('no departure of the range holds it: undefined', () => {
    expect(
      occasionWindows({ from: '2027-04-01', to: '2027-04-20' }, { from: 7, to: 7 }, MAY, 2),
    ).toBeUndefined();
  });
});

describe('occasionRange (stage 10, part 16)', () => {
  it('the departures that hold it and a week before and after', () => {
    expect(occasionRange(MARCH_8, { from: 7, to: 7 }, '2026-11-20')).toEqual({
      from: '2027-02-23',
      to: '2027-03-15',
    });
  });

  it('never before today', () => {
    expect(occasionRange(newYearDays('2026-12-01'), { from: 6, to: 8 }, '2026-12-22')).toEqual({
      from: '2026-12-22',
      to: '2027-01-07',
    });
    expect(occasionRange(newYearDays('2026-12-01'), { from: 6, to: 8 }, '2026-12-26')).toEqual({
      from: '2026-12-26',
      to: '2027-01-07',
    });
  });

  it('within 30 days', () => {
    const days = { from: '2027-06-01', to: '2027-06-30' };
    const range = occasionRange(days, { from: 3, to: 3 }, '2026-11-20')!;
    expect(range).toEqual({ from: '2027-05-30', to: '2027-06-29' });
  });

  it('all its departures past: undefined', () => {
    expect(occasionRange(MARCH_8, { from: 7, to: 7 }, '2027-03-09')).toBeUndefined();
  });
});

describe('queryHash of an occasion (stage 10, part 16)', () => {
  const QUERY: SearchQuery = {
    departure: 'Бишкек',
    country: 'Турция',
    resorts: [],
    checkIn: { from: '2027-04-24', to: '2027-05-11' },
    nights: { from: 7, to: 7 },
    adults: 2,
    childrenAges: [],
    meals: [],
    stars: [],
  };

  it('a key of its own for each occasion', () => {
    expect(queryHash(QUERY, undefined, true, MAY)).not.toBe(queryHash(QUERY, undefined, true));
    expect(queryHash(QUERY, undefined, true, MAY)).not.toBe(
      queryHash(QUERY, undefined, true, true),
    );
    expect(queryHash(QUERY, undefined, true, MAY)).not.toBe(
      queryHash(QUERY, undefined, true, MARCH_8),
    );
    expect(queryHash(QUERY, undefined, true, { ...MAY })).toBe(
      queryHash(QUERY, undefined, true, MAY),
    );
  });
});
