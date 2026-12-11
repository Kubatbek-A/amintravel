import { describe, expect, it } from 'vitest';
import {
  awayDirections,
  CALENDAR_FRESH_MS,
  type CalendarRoute,
  laterDates,
} from './destination-calendar.js';

/*
 * What the night's calendar says of the customer's city (stage 10, part 95: the owner's dialogue
 * of 2026-12-11 — Turkey from Bishkek, no departure in the calendar, three empty searches): the
 * countries nothing departs to from it while a city of the setting has departures, and the days
 * of departure after the dates of a search.
 */

const NOW = new Date('2026-12-11T06:00:00Z');
const TODAY = '2026-12-11';
const OLD = new Date(NOW.getTime() - CALENDAR_FRESH_MS - 60_000);
const route = (
  departure: string,
  country: string,
  dates: string[] | null,
  checkedAt: Date | null = NOW,
): CalendarRoute => ({ departure, country, dates, checkedAt });
const AT = { home: 'Бишкек', others: ['Алматы'], today: TODAY, now: NOW };

describe('awayDirections (stage 10, part 95)', () => {
  it('names a country nothing departs to from the customer’s city, with the first city of the setting that has departures', () => {
    expect(
      awayDirections(
        [
          route('Бишкек', 'Турция', []),
          // A day gone by is no departure.
          route('Бишкек', 'Турция', ['2026-12-01']),
          route('Алматы', 'Турция', ['2027-01-10']),
          route('Бишкек', 'Египет', ['2027-01-05']),
          route('Алматы', 'Египет', ['2027-01-06']),
        ],
        AT,
      ),
    ).toEqual([{ country: 'Турция', from: 'Алматы' }]);
    expect(
      awayDirections(
        [
          route('Бишкек', 'ОАЭ', []),
          route('Алматы', 'ОАЭ', []),
          route('Ош', 'ОАЭ', ['2027-01-10']),
          route('Бишкек', 'Египет', ['2027-01-05']),
        ],
        { ...AT, others: ['Алматы', 'Ош'] },
      ),
    ).toEqual([{ country: 'ОАЭ', from: 'Ош' }]);
  });

  it('tells nothing where the calendar does not know every route of the city, is old, the city sells nothing there, or no city of the setting has a day ahead', () => {
    const almaty = route('Алматы', 'Турция', ['2027-01-10']);
    for (const routes of [
      [route('Бишкек', 'Турция', null, null), route('Бишкек', 'Турция', []), almaty],
      [route('Бишкек', 'Турция', [], OLD), almaty],
      [route('Бишкек', 'Турция', []), route('Алматы', 'Турция', ['2027-01-10'], OLD)],
      [route('Бишкек', 'Турция', []), route('Алматы', 'Турция', ['2026-12-10'])],
      [almaty],
      [],
      // The night's read of the city gave nothing at all (a supplier's «no results»): not believed.
      [
        route('Бишкек', 'Турция', []),
        route('Бишкек', 'Египет', []),
        route('Алматы', 'Египет', ['2027-01-06']),
        almaty,
      ],
    ]) {
      expect(awayDirections(routes, AT)).toEqual([]);
    }
  });
});

describe('laterDates (stage 10, part 95)', () => {
  it('gives the first days after the dates of the city to the country, of fresh rows, three at most', () => {
    const routes = [
      route('Алматы', 'Турция', ['2027-06-10', '2027-05-20', '2027-06-01', '2027-06-05']),
      route('Алматы', 'Турция', ['2027-05-20', '2027-05-25']),
      route('Алматы', 'Турция', ['2027-05-21'], OLD),
      route('Бишкек', 'Турция', ['2027-05-22']),
      route('Алматы', 'Египет', ['2027-05-23']),
    ];

    expect(
      laterDates(routes, { country: 'турция', city: 'Алматы', after: '2027-05-20', now: NOW }),
    ).toEqual(['2027-05-25', '2027-06-01', '2027-06-05']);
    expect(
      laterDates(routes, { country: 'Турция', city: 'Ош', after: '2027-05-20', now: NOW }),
    ).toEqual([]);
  });
});
