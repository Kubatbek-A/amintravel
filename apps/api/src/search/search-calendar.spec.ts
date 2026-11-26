import { describe, expect, it } from 'vitest';
import { CALENDAR_FRESH_DAYS, calendarDays, departureWindows, spanOf } from './search-calendar.js';
import { agencyGroups } from './search-plan.js';

const NOW = new Date('2026-11-26T09:00:00Z');
const JANUARY = { from: '2027-01-01', to: '2027-01-31' };
/** Crystal Bay, Bishkek to Vietnam, read on the night of 26.11 (destination_calendar). */
const VIETNAM = ['02', '05', '07', '09', '12', '14', '16', '19', '21', '23', '26', '28', '30'].map(
  (day) => `2027-01-${day}`,
);
const read = (dates: readonly string[], hoursAgo = 8) => ({
  dates,
  checkedAt: new Date(NOW.getTime() - hoursAgo * 3_600_000),
});
const day = (date: string) => ({ from: date, to: date });

describe('the days of departure of the night’s calendar (stage 10, part 33)', () => {
  it('gives the days of departure of the range, in order, once', () => {
    // The days of the tours on a block of seats come with the others: some twice.
    const dates = [...VIETNAM, '2027-03-23', '2026-12-30', '2027-01-05', '2027-01-30'];
    expect(calendarDays(JANUARY, read(dates), NOW)).toEqual(VIETNAM);
  });

  it('gives every day after the last day the calendar knows', () => {
    const march = { from: '2027-03-20', to: '2027-03-26' };
    expect(calendarDays(march, read(['2027-01-02', '2027-03-21', '2027-03-23']), NOW)).toEqual([
      '2027-03-21',
      '2027-03-23',
      '2027-03-24',
      '2027-03-25',
      '2027-03-26',
    ]);
  });

  it('tells nothing without a calendar, of one too old, of one without days or ending before the range', () => {
    expect(CALENDAR_FRESH_DAYS).toBe(3);
    expect(calendarDays(JANUARY, undefined, NOW)).toBeUndefined();
    // The calendar goes on to March: the whole of January is known.
    const known = [...VIETNAM, '2027-03-23'];
    expect(calendarDays(JANUARY, read(known, 3 * 24 + 1), NOW)).toBeUndefined();
    expect(calendarDays(JANUARY, read(known, 3 * 24 - 1), NOW)).toEqual(VIETNAM);
    expect(calendarDays(JANUARY, read([]), NOW)).toBeUndefined();
    expect(calendarDays(JANUARY, read(['2026-12-30']), NOW)).toBeUndefined();
  });

  it('gives no day when the calendar knows the range and has no departure in it', () => {
    expect(calendarDays({ from: '2027-01-03', to: '2027-01-04' }, read(VIETNAM), NOW)).toEqual([]);
  });

  it('spans windows in any order', () => {
    expect(
      spanOf([
        { from: '2027-01-11', to: '2027-01-20' },
        { from: '2027-01-01', to: '2027-01-10' },
      ]),
    ).toEqual({ from: '2027-01-01', to: '2027-01-20' });
  });
});

describe('the windows of the days of departure (stage 10, part 33)', () => {
  it('asks each day of departure alone by days, and the days of a week together by weeks', () => {
    expect(departureWindows([JANUARY], VIETNAM, 1, 32)).toEqual(VIETNAM.map(day));
    expect(departureWindows([JANUARY], VIETNAM, 7, 32)).toEqual([
      { from: '2027-01-02', to: '2027-01-07' },
      { from: '2027-01-09', to: '2027-01-14' },
      { from: '2027-01-16', to: '2027-01-21' },
      { from: '2027-01-23', to: '2027-01-28' },
      { from: '2027-01-30', to: '2027-01-30' },
    ]);
  });

  it('shares the days out evenly when they need more windows than the room', () => {
    expect(departureWindows([JANUARY], VIETNAM, 1, 5)).toEqual([
      { from: '2027-01-02', to: '2027-01-07' },
      { from: '2027-01-09', to: '2027-01-14' },
      { from: '2027-01-16', to: '2027-01-21' },
      { from: '2027-01-23', to: '2027-01-26' },
      { from: '2027-01-28', to: '2027-01-30' },
    ]);
    // The windows of an occasion: each its share by its days of departure.
    const ranges = [
      { from: '2027-01-11', to: '2027-01-20' },
      { from: '2027-01-01', to: '2027-01-10' },
    ];
    expect(departureWindows(ranges, VIETNAM, 1, 4)).toEqual([
      { from: '2027-01-02', to: '2027-01-05' },
      { from: '2027-01-07', to: '2027-01-09' },
      { from: '2027-01-12', to: '2027-01-14' },
      { from: '2027-01-16', to: '2027-01-19' },
    ]);
  });

  it('gives a range without a day of departure no window, and none when no range has one', () => {
    const ranges = [
      { from: '2027-01-03', to: '2027-01-04' },
      { from: '2027-01-05', to: '2027-01-06' },
    ];
    expect(departureWindows(ranges, VIETNAM, 1, 32)).toEqual([day('2027-01-05')]);
    expect(departureWindows([ranges[0]!], VIETNAM, 1, 32)).toEqual([]);
  });
});

describe('agencyGroups over the days without a departure (stage 10, part 33)', () => {
  it('groups the days of departure of a week over the days between them', () => {
    const days = VIETNAM.map(day);
    expect(agencyGroups(days, 7, true)).toEqual([
      days.slice(0, 3),
      days.slice(3, 6),
      days.slice(6, 9),
      days.slice(9, 12),
      days.slice(12),
    ]);
    // Without the calendar a gap starts a group of its own, as before.
    expect(agencyGroups(days.slice(0, 2))).toEqual([[days[0]], [days[1]]]);
  });
});
