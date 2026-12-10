import { describe, expect, it } from 'vitest';
import {
  askedTripOf,
  askOf,
  carriedOver,
  differsOf,
  memoryLastSearches,
  placeChanged,
} from './last-searches.js';

/*
 * The request before this one (stage 10, part 93 — the owner, 2026-12-10: «Фильтры старого запроса
 * перенеслись на новый»): what of the new request is the old one's, the place changed; what the
 * customer asked of the trip when the search before found nothing.
 */

const DUBAI = {
  country: 'ОАЭ',
  resorts: [],
  direction: 'Дубай',
  destination: 'Дубай',
  check_in_from: '2026-12-27',
  check_in_to: '2026-12-31',
  nights_from: 7,
  nights_to: 7,
  airline: 'FlyDubai',
  charter_only: null,
  meals: ['BB'],
  stars: [5],
  budget_max: 3000,
  budget_currency: 'USD',
  return_date: null,
};

describe('the request before (stage 10, part 93)', () => {
  it('tells the conditions of another place that came with the new request', () => {
    const before = askOf(DUBAI)!;
    const turkey = askOf({ ...DUBAI, country: 'Турция', direction: null, destination: null })!;
    expect(placeChanged(before, turkey)).toBe(true);
    expect(carriedOver(before, turkey)).toEqual(['airline', 'meals', 'stars', 'budget', 'nights']);
    // The customer named the airline for Turkey anew: only what is the same is told.
    expect(
      carriedOver(before, askOf({ ...DUBAI, country: 'Турция', airline: null, meals: [] })!),
    ).toEqual(['stars', 'budget', 'nights']);
  });

  it('tells nothing of the same place, nor of a resort named after none', () => {
    const before = askOf(DUBAI)!;
    expect(carriedOver(before, askOf({ ...DUBAI, stars: [4] })!)).toEqual([]);
    expect(carriedOver(null, askOf(DUBAI)!)).toEqual([]);
    const turkey = askOf({ ...DUBAI, country: 'Турция', direction: null, destination: null })!;
    const kemer = askOf({
      ...DUBAI,
      country: 'Турция',
      resorts: ['Кемер'],
      direction: null,
      destination: null,
    })!;
    expect(placeChanged(turkey, kemer)).toBe(false);
    // Another direction of the same country is another place (Dubai → Abu Dhabi).
    const abuDhabi = askOf({ ...DUBAI, direction: 'Абу-Даби', destination: 'Абу-Даби' })!;
    expect(carriedOver(before, abuDhabi)).toContain('airline');
  });

  it('takes the ask of the search before of the same place that found nothing', () => {
    const week = askOf(DUBAI, true)!;
    const six = askOf({ ...DUBAI, nights_from: 6, nights_to: 6 })!;
    expect(askedTripOf(week, six)).toEqual({
      from: '2026-12-27',
      to: '2026-12-31',
      nightsFrom: 7,
      nightsTo: 7,
    });
    // It found something: the ask is the new one.
    expect(askedTripOf(askOf(DUBAI), six).nightsFrom).toBe(6);
    expect(differsOf({ checkIn: '2026-12-29', nights: 6 }, askedTripOf(week, six))).toEqual([
      '6 ноч., а просили 7 ноч.',
    ]);
    expect(
      differsOf(
        { checkIn: '2027-01-03', nights: 7 },
        { from: '2026-12-01', to: '2026-12-31', nightsFrom: 6, nightsTo: 8 },
      ),
    ).toEqual(['вылет 03.01, а просили 01.12–31.12']);
  });

  it('reads the nights of a trip by its return date', () => {
    const trip = askOf({ ...DUBAI, return_date: '2027-01-03' })!;
    expect([trip.nightsFrom, trip.nightsTo, trip.checkInTo]).toEqual([7, 7, '2026-12-27']);
    expect(askOf({ country: 'ОАЭ' })).toBeNull();
  });

  it('keeps the last request of each conversation in memory', async () => {
    const store = memoryLastSearches();
    await store.keep('c1', askOf(DUBAI)!);
    expect((await store.of('c1'))?.airline).toBe('FlyDubai');
    expect(await store.of('c2')).toBeNull();
  });
});
