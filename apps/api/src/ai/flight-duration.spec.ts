import type { FlightLeg } from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import {
  AIRPORT_ZONES,
  connectionMinutes,
  durationWords,
  flightMinutes,
} from './flight-duration.js';

/** A flight of `date` from `from` at `departs` to `to` at `lands`, `shift` days later. */
const leg = (
  date: string,
  from: string,
  departs: string,
  to: string,
  lands: string,
  shift = 0,
): FlightLeg => ({
  date,
  number: 'XX 1',
  airline: null,
  aircraft: null,
  departure: { town: null, airport: null, code: from, terminal: null, time: departs },
  arrival: { town: null, airport: null, code: to, terminal: null, time: lands },
  arrivalDayShift: shift,
  seats: 'unknown',
  baggageKg: null,
  handBaggageKg: null,
});

describe('how long a flight is in the air (stage 10, part 51)', () => {
  // The reference, section 14 (the live answers of 2026-11-17), and FZ 1690 / FZ 1689 of the probe
  // of 01.12.2026.
  it.each([
    ['BSZ', '02:15', 'PQC', '12:00', 0, 525],
    ['PQC', '13:00', 'BSZ', '21:05', 0, 545],
    ['ALA', '02:00', 'HKT', '11:00', 0, 420],
    ['HKT', '12:20', 'ALA', '18:00', 0, 460],
    ['BSZ', '04:15', 'SHJ', '06:55', 0, 280],
    ['SHJ', '21:25', 'BSZ', '03:25', 1, 240],
    ['BSZ', '05:55', 'DXB', '08:55', 0, 300],
    ['DXB', '22:25', 'BSZ', '04:55', 1, 270],
  ] as const)('%s %s → %s %s (+%i): %i minutes', (from, departs, to, lands, shift, minutes) => {
    expect(flightMinutes(leg('2026-12-14', from, departs, to, lands, shift))).toBe(minutes);
  });

  it('takes the zone of the day of the flight: Egypt keeps a summer time', () => {
    expect(flightMinutes(leg('2026-07-01', 'ALA', '10:00', 'SSH', '13:00'))).toBe(300);
    expect(flightMinutes(leg('2026-12-01', 'ALA', '10:00', 'SSH', '13:00'))).toBe(360);
  });

  it('tells nothing of an airport not known, a time or a date not said, or a length that cannot be', () => {
    expect(flightMinutes(leg('2026-12-14', 'BSZ', '05:55', 'XYZ', '08:55'))).toBeNull();
    expect(
      flightMinutes({ ...leg('2026-12-14', 'BSZ', '05:55', 'DXB', '08:55'), date: null }),
    ).toBeNull();
    const noTime = leg('2026-12-14', 'BSZ', '05:55', 'DXB', '08:55');
    expect(flightMinutes({ ...noTime, arrival: { ...noTime.arrival, time: null } })).toBeNull();
    // The landing of the flight back dated on its day of departure: a length below none.
    expect(flightMinutes(leg('2026-12-20', 'SHJ', '21:25', 'BSZ', '03:25'))).toBeNull();
    // 15 minutes of a made-up schedule, 21 hours of a wrong date.
    expect(flightMinutes(leg('2026-12-20', 'AYT', '21:25', 'FRU', '00:40', 1))).toBeNull();
    expect(flightMinutes(leg('2026-12-20', 'BSZ', '05:55', 'DXB', '08:55', 1))).toBeNull();
  });

  it('writes the length in hours and minutes', () => {
    expect(durationWords(280)).toBe('4 ч 40 мин');
    expect(durationWords(420)).toBe('7 ч');
    expect(durationWords(45)).toBe('45 мин');
  });

  it('counts the wait of a change at one airport, nothing at two', () => {
    const there = leg('2026-12-14', 'BSZ', '05:55', 'DXB', '08:55');
    const next = leg('2026-12-14', 'DXB', '10:40', 'MLE', '15:50');
    expect(connectionMinutes(there, next)).toBe(105);
    expect(connectionMinutes(there, leg('2026-12-14', 'DWC', '10:40', 'MLE', '15:50'))).toBeNull();
    expect(connectionMinutes(next, there)).toBeNull();
  });

  it('knows each airport by three Latin capitals, in a zone the runtime knows', () => {
    expect(Object.keys(AIRPORT_ZONES).length).toBeGreaterThan(40);
    for (const [code, zone] of Object.entries(AIRPORT_ZONES)) {
      expect(code).toMatch(/^[A-Z]{3}$/u);
      expect(() => new Intl.DateTimeFormat('en-US', { timeZone: zone })).not.toThrow();
    }
    // Manas as Kompas writes it, and the cities of the departures.
    expect([AIRPORT_ZONES['BSZ'], AIRPORT_ZONES['FRU'], AIRPORT_ZONES['ALA']]).toEqual([
      'Asia/Bishkek',
      'Asia/Bishkek',
      'Asia/Almaty',
    ]);
  });
});
