import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { FlightLeg } from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import { toOfferContents } from '../search/offer-contents.js';
import { readFlights } from '../suppliers/samo/samo-offer-contents.js';
import {
  EARLY_DEPARTURE_BEFORE,
  flightDaysOf,
  LATE_ARRIVAL_FROM,
  lostDaysForAi,
  type OfferFlightsOf,
} from './flight-days.js';

const DIR = path.resolve(import.meta.dirname, '../../test/fixtures/samo/details');

/** The flights of a live answer of the monitor of the flights, as OfferContents gives them. */
function liveFlights(tour: string, times: readonly string[]): OfferFlightsOf {
  const answer = JSON.parse(
    readFileSync(path.join(DIR, `${tour}.FreightMonitor_FREIGHTSBYPACKET.json`), 'utf8'),
  ) as Record<string, unknown>;
  const flights = readFlights(answer['FreightMonitor_FREIGHTSBYPACKET'], times);
  return toOfferContents(
    { items: null, extras: null, failed: 0, ...flights },
    {
      currency: 'USD',
      fxRate: null,
    },
  );
}

/** A flight of the tests: the form of the live ones, the times given. */
function leg(
  date: string,
  from: string,
  to: string,
  departs: string,
  lands: string,
  shift = 0,
): FlightLeg {
  return {
    date,
    number: 'EV 3301',
    airline: 'Eval Air',
    aircraft: null,
    departure: { town: from, airport: null, code: null, terminal: null, time: departs },
    arrival: { town: to, airport: null, code: null, terminal: null, time: lands },
    arrivalDayShift: shift,
    seats: 'yes',
    baggageKg: 20,
    handBaggageKg: null,
  };
}

/** Hainan from Bishkek as the agency tells it: a landing at 23:55, the flight back at 08:00. */
const HAINAN: OfferFlightsOf = {
  there: [leg('2026-12-31', 'Бишкек', 'Санья', '17:35', '23:55')],
  back: [leg('2027-01-07', 'Санья', 'Бишкек', '08:00', '13:10')],
};
const TRIP = { checkIn: '2026-12-31', checkOut: '2027-01-07' };

describe('the days of rest the times of the flights take (stage 10, part 6)', () => {
  it('loses the first and the last day of Hainan from Bishkek, and counts the days of rest left', () => {
    expect(flightDaysOf(HAINAN, TRIP)).toEqual({
      firstLost: true,
      firstOnTheWay: false,
      lastLost: true,
      arrivals: ['23:55'],
      departures: ['08:00'],
      restDays: 6,
      tripDays: 8,
    });
    expect(lostDaysForAi(HAINAN, TRIP)).toBe(
      'Прилёт туда в 23:55 — первый день отдыха теряется. Вылет обратно в 08:00 — последний тоже. Дней отдыха на месте: 6 из 8 дней поездки.',
    );
  });

  it('loses no day of rest to a night flight that lands the next morning: Almaty 23:20 — Phu Quoc 08:30+1', () => {
    const flights = liveFlights('kompas.almaty-phuquoc.1', ['23:20']);

    expect(flights.there?.map((one) => one.number)).toEqual(['VSV 5314']);
    expect(flightDaysOf(flights, { checkIn: '2026-12-22', checkOut: '2026-12-29' })).toEqual({
      firstLost: true,
      firstOnTheWay: true,
      lastLost: false,
      arrivals: ['08:30 следующего дня'],
      departures: [],
      restDays: 7,
      tripDays: 8,
    });
    expect(lostDaysForAi(flights, { checkIn: '2026-12-22', checkOut: '2026-12-29' })).toBe(
      'Прилёт туда в 08:30 следующего дня — день вылета уходит на дорогу, отдых на месте — с дня прилёта. Дней отдыха на месте: 7 из 8 дней поездки.',
    );
  });

  it('still loses the first day when the flight lands the next day late, at 20:00 or later', () => {
    const flights: OfferFlightsOf = {
      there: [leg('2026-12-22', 'Алматы', 'Фукуок', '12:00', '21:30', 1)],
      back: [leg('2026-12-29', 'Фукуок', 'Алматы', '12:00', '16:00')],
    };

    expect(flightDaysOf(flights, { checkIn: '2026-12-22', checkOut: '2026-12-29' })).toMatchObject({
      firstLost: true,
      firstOnTheWay: false,
    });
    expect(lostDaysForAi(flights, { checkIn: '2026-12-22', checkOut: '2026-12-29' })).toContain(
      'первый день отдыха теряется',
    );
  });

  it('loses the last day of a flight back in the night: Sharm el-Sheikh 00:40 — Almaty', () => {
    const flights = liveFlights('kompas.almaty-sharm.1', ['10:15']);

    expect(lostDaysForAi(flights, { checkIn: '2026-12-23', checkOut: '2026-12-30' })).toBe(
      'Вылет обратно в 00:40 — последний день отдыха теряется. Дней отдыха на месте: 7 из 8 дней поездки.',
    );
  });

  it('tells nothing of flights by day, nor of a scheduled flight without its times', () => {
    const trip = { checkIn: '2026-12-20', checkOut: '2026-12-27' };
    for (const tour of [
      'kompas.regular-bishkek-sharjah',
      'kompas.block-almaty-phuket',
      'crystalbay.bishkek-phuquoc',
      'kompas.gds-bishkek-antalya',
      'kompas.gds-bishkek-istanbul',
      // The stand-in there, a real flight back at 10:05: nothing lost.
      'kompas.gds-almaty-bangkok',
    ]) {
      expect([tour, lostDaysForAi(liveFlights(tour, []), trip)]).toEqual([tour, null]);
    }
    expect(lostDaysForAi({ there: null, back: null }, trip)).toBeNull();
  });

  it('tells a day lost only when every flight of the day it may take loses it', () => {
    // Sharm el-Sheikh: two flights there by day; back SM881 at 00:40 or VSV 5292 at 15:50.
    const sharm = liveFlights('kompas.almaty-sharm.3', []);
    expect(sharm.thereOptions).toHaveLength(2);
    expect(sharm.backOptions).toHaveLength(2);
    expect(lostDaysForAi(sharm, { checkIn: '2026-12-23', checkOut: '2026-12-30' })).toBeNull();
    // Phu Quoc: there at 00:05 (lands 09:05) or 23:20 (lands 08:30+1).
    const phuQuoc = liveFlights('kompas.almaty-phuquoc.6', ['00:05', '23:20']);
    expect(phuQuoc.thereOptions).toHaveLength(2);
    expect(lostDaysForAi(phuQuoc, { checkIn: '2026-12-22', checkOut: '2026-12-29' })).toBeNull();

    // Both late: the first day lost by either, one number of days.
    const late: OfferFlightsOf = {
      there: null,
      thereOptions: [
        leg('2026-12-31', 'Бишкек', 'Санья', '17:35', '23:55'),
        leg('2026-12-31', 'Бишкек', 'Санья', '15:10', '21:30'),
      ],
      back: HAINAN.back,
    };
    expect(flightDaysOf(late, TRIP)).toMatchObject({
      firstLost: true,
      lastLost: true,
      arrivals: ['23:55', '21:30'],
      restDays: 6,
      tripDays: 8,
    });
    // Both late, but one lands a day later: the days are not one number.
    const apart: OfferFlightsOf = {
      ...late,
      thereOptions: [
        leg('2026-12-31', 'Бишкек', 'Санья', '17:35', '23:55'),
        leg('2026-12-31', 'Бишкек', 'Санья', '15:10', '21:30', 1),
      ],
    };
    expect(flightDaysOf(apart, TRIP)).toMatchObject({
      firstLost: true,
      arrivals: ['23:55', '21:30 следующего дня'],
      restDays: null,
      tripDays: null,
    });
    expect(lostDaysForAi(apart, TRIP)).toBe(
      'Прилёт туда в 23:55 или 21:30 следующего дня — первый день отдыха теряется. Вылет обратно в 08:00 — последний тоже.',
    );
  });

  it('has its thresholds: a landing at 20:00 is late, at 19:59 is not; a flight back at 09:59 is early, at 10:00 is not', () => {
    expect([LATE_ARRIVAL_FROM, EARLY_DEPARTURE_BEFORE]).toEqual(['20:00', '10:00']);
    const at = (lands: string, leaves: string): OfferFlightsOf => ({
      there: [leg('2026-12-31', 'Бишкек', 'Санья', '13:00', lands)],
      back: [leg('2027-01-07', 'Санья', 'Бишкек', leaves, '15:00')],
    });

    expect(flightDaysOf(at('20:00', '10:00'), TRIP)).toMatchObject({
      firstLost: true,
      lastLost: false,
      restDays: 7,
    });
    expect(flightDaysOf(at('19:59', '09:59'), TRIP)).toMatchObject({
      firstLost: false,
      lastLost: true,
      restDays: 7,
    });
    expect(flightDaysOf(at('19:59', '10:00'), TRIP)).toBeNull();
  });

  it('counts by the dates of the trip when a flight has none, and gives no number without them', () => {
    const undated: OfferFlightsOf = {
      there: [{ ...HAINAN.there![0]!, date: null }],
      back: [{ ...HAINAN.back![0]!, date: null }],
    };

    expect(flightDaysOf(undated, TRIP)).toMatchObject({ restDays: 6, tripDays: 8 });
    expect(flightDaysOf(undated, { checkIn: '2026-12-31', checkOut: null })).toMatchObject({
      firstLost: true,
      lastLost: true,
      restDays: null,
      tripDays: null,
    });
    // A landing without its time: the first day is not known lost.
    const blind: OfferFlightsOf = {
      ...HAINAN,
      there: [{ ...HAINAN.there![0]!, arrival: { ...HAINAN.there![0]!.arrival, time: null } }],
    };
    expect(flightDaysOf(blind, TRIP)).toMatchObject({ firstLost: false, lastLost: true });
  });
});
