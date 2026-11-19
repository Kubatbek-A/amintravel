import { describe, expect, it } from 'vitest';
import type { NearestDate } from './empty-look.js';
import {
  cheaperDate,
  nearWindow,
  OTHER_LENGTHS_MAX,
  otherLengths,
  tripOf,
  TRIP_DAYS_MAX,
  TRIP_DAYS_MIN,
} from './near-dates.js';

const row = (checkIn: string, price: number, nights = 7, currency = 'USD'): NearestDate => ({
  checkIn,
  nights,
  price,
  currency,
  priceKgs: null,
});

describe('the dates of a trip (stage 10, part 15: the agency’s task 7)', () => {
  it('reads a window as long as its nights as the dates of a trip: the departure on the first', () => {
    // «05.01–12.01» passed as a window of the departure with 7 nights.
    expect(tripOf({ from: '2027-01-05', to: '2027-01-12' }, { from: 7, to: 7 })).toEqual({
      from: '2027-01-05',
      to: '2027-01-05',
    });
    // Two dates and nights that do not agree: a window («с 5 по 20 января на 7 ночей»).
    expect(tripOf({ from: '2027-01-05', to: '2027-01-20' }, { from: 7, to: 7 })).toBeUndefined();
    // Nights of a range, one date, or outside 3–21 days: as asked.
    expect(tripOf({ from: '2027-01-05', to: '2027-01-12' }, { from: 6, to: 8 })).toBeUndefined();
    expect(tripOf({ from: '2027-01-05', to: '2027-01-05' }, { from: 0, to: 0 })).toBeUndefined();
    expect(tripOf({ from: '2027-01-05', to: '2027-01-07' }, { from: 2, to: 2 })).toBeUndefined();
    // «В начале января на 9 ночей» (1–10) and «в конце января на 7 ночей» (24–31): a part of a
    // month is a window, not a trip.
    expect(tripOf({ from: '2027-01-01', to: '2027-01-10' }, { from: 9, to: 9 })).toBeUndefined();
    expect(tripOf({ from: '2027-01-24', to: '2027-01-31' }, { from: 7, to: 7 })).toBeUndefined();
    expect(tripOf({ from: '2027-02-21', to: '2027-02-28' }, { from: 7, to: 7 })).toBeUndefined();
    expect(TRIP_DAYS_MIN).toBe(3);
    expect(TRIP_DAYS_MAX).toBe(21);
  });
});

describe('the window of the near dates', () => {
  it('widens the customer’s dates by the days, not before tomorrow, 31 days at most', () => {
    const today = '2027-01-01';
    expect(nearWindow({ from: '2027-01-05', to: '2027-01-05' }, 3, today, '2028-06-01')).toEqual({
      from: '2027-01-02',
      to: '2027-01-08',
    });
    expect(nearWindow({ from: '2027-01-02', to: '2027-01-02' }, 3, today, '2028-06-01')).toEqual({
      from: '2027-01-02',
      to: '2027-01-05',
    });
    // A month: the window itself, 31 days at most from its first date.
    expect(nearWindow({ from: '2027-03-01', to: '2027-03-31' }, 3, today, '2028-06-01')).toEqual({
      from: '2027-03-01',
      to: '2027-03-31',
    });
    expect(nearWindow({ from: '2027-01-05', to: '2027-01-12' }, 0, today, '2028-06-01')).toEqual({
      from: '2027-01-05',
      to: '2027-01-12',
    });
    // Not beyond the last day a search may ask.
    expect(nearWindow({ from: '2027-01-05', to: '2027-01-05' }, 3, today, '2027-01-06')).toEqual({
      from: '2027-01-02',
      to: '2027-01-06',
    });
  });
});

describe('a near date cheaper (the agency’s task 6)', () => {
  it('is the cheapest other date at least the percent cheaper than the customer’s, the difference by the code', () => {
    const rows = [
      row('2027-01-03', 1_000),
      row('2027-01-05', 1_200),
      row('2027-01-07', 900),
      row('2027-01-08', 900),
    ];
    expect(cheaperDate(rows, '2027-01-05', 5)).toEqual({ date: row('2027-01-07', 900), by: 300 });
  });

  it('is none when no date is cheaper enough, the customer’s date has no price or the currency differs', () => {
    expect(cheaperDate([row('2027-01-05', 1_000), row('2027-01-06', 960)], '2027-01-05', 5)).toBe(
      undefined,
    );
    expect(cheaperDate([row('2027-01-06', 500)], '2027-01-05', 5)).toBeUndefined();
    expect(
      cheaperDate([row('2027-01-05', 1_000), row('2027-01-06', 500, 7, 'EUR')], '2027-01-05', 5),
    ).toBeUndefined();
  });
});

describe('the other lengths of a trip (the agency’s task 7, point 4)', () => {
  it('gives the customer’s dates first, then the nearest, each with its nights and the return', () => {
    const rows = [
      row('2027-01-09', 1_100),
      row('2027-01-05', 3_089),
      row('2027-01-07', 2_540),
      row('2027-01-02', 2_000, 10),
      row('2027-01-12', 900),
    ];
    const found = otherLengths(rows, { from: '2027-01-05', to: '2027-01-05' });
    expect(found.map((one) => one.checkIn)).toEqual(['2027-01-05', '2027-01-07', '2027-01-02']);
    expect(found).toHaveLength(OTHER_LENGTHS_MAX);
    expect(otherLengths([], { from: '2027-01-05', to: '2027-01-05' })).toEqual([]);
  });
});
