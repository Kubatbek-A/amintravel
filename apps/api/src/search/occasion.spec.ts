import { describe, expect, it } from 'vitest';
import {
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

  it('the May holidays (1–9 May) for 7 nights: the trip inside them, from the 1st to the 3rd', () => {
    expect(holdsOccasion('2027-04-30', 7, MAY)).toBe(false);
    expect(holdsOccasion('2027-05-01', 7, MAY)).toBe(true);
    expect(holdsOccasion('2027-05-03', 7, MAY)).toBe(true);
    expect(holdsOccasion('2027-05-04', 7, MAY)).toBe(false);
  });

  it('the May holidays for 10 nights: every day of them in the trip', () => {
    expect(holdsOccasion('2027-04-30', 10, MAY)).toBe(true);
    expect(holdsOccasion('2027-05-01', 10, MAY)).toBe(true);
    expect(holdsOccasion('2027-04-29', 10, MAY)).toBe(false);
    expect(holdsOccasion('2027-05-02', 10, MAY)).toBe(false);
  });

  it('the autumn holidays (28.10–05.11) for 5 nights: the trip inside them', () => {
    expect(holdsOccasion('2027-10-28', 5, AUTUMN)).toBe(true);
    expect(holdsOccasion('2027-11-01', 5, AUTUMN)).toBe(true);
    expect(holdsOccasion('2027-11-02', 5, AUTUMN)).toBe(false);
    expect(holdsOccasion('2027-10-27', 5, AUTUMN)).toBe(false);
  });
});

describe('occasionDepartures and canHoldOccasion (stage 10, part 16)', () => {
  it('the New Year for 6–8 nights: some from the 24th, every one from the 26th', () => {
    expect(occasionDepartures(newYearDays('2026-12-01'), { from: 6, to: 8 })).toEqual({
      any: { from: '2026-12-24', to: '2026-12-31' },
      every: { from: '2026-12-26', to: '2026-12-31' },
    });
  });

  it('the May holidays for 6–8 nights: from the 1st to the 4th, every stay — the 1st and the 2nd', () => {
    expect(occasionDepartures(MAY, { from: 6, to: 8 })).toEqual({
      any: { from: '2027-05-01', to: '2027-05-04' },
      every: { from: '2027-05-01', to: '2027-05-02' },
    });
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
    });
  });

  it('one request: the departures that hold it only', () => {
    expect(
      occasionWindows({ from: '2027-04-24', to: '2027-05-11' }, { from: 6, to: 8 }, MAY, 1),
    ).toEqual({
      windows: [{ from: '2027-05-01', to: '2027-05-02' }],
      inTrip: { from: '2027-05-01', to: '2027-05-02' },
    });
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
    expect(range).toEqual({ from: '2027-05-31', to: '2027-06-29' });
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
