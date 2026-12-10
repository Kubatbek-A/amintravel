import type { FlightLeg } from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import { flightDaysOf } from './flight-days.js';
import { flightNoteLines, flightNotes, homeCityNamed } from './flight-lines.js';

/** A leg from `from` to `to` (codes or towns), departing and landing at the times. */
const leg = (
  from: { code?: string; town?: string },
  to: { code?: string; town?: string },
  departs = '10:00',
  lands = '14:00',
  date = '2026-12-29',
): FlightLeg => ({
  date,
  number: 'KC 101',
  airline: 'Air Astana',
  aircraft: null,
  departure: {
    town: from.town ?? null,
    airport: null,
    code: from.code ?? null,
    terminal: null,
    time: departs,
  },
  arrival: {
    town: to.town ?? null,
    airport: null,
    code: to.code ?? null,
    terminal: null,
    time: lands,
  },
  arrivalDayShift: 0,
  seats: 'yes',
  baggageKg: null,
  handBaggageKg: null,
});

const words = (facts: Parameters<typeof flightNotes>[0]) =>
  flightNotes(facts).map((note) => note.words);

describe('the lines of the flights of a variant (stage 10, part 93)', () => {
  it('says the landing back in another city than the departure: Bishkek there, Almaty back', () => {
    expect(
      words({
        there: [leg({ code: 'FRU' }, { code: 'DXB' })],
        back: [leg({ code: 'DXB' }, { code: 'ALA' }, '10:00', '15:00', '2027-01-05')],
        departure: 'Бишкек',
        days: null,
      }),
    ).toEqual(['обратно прилёт в Алматы']);
  });

  it('says the departure from another city than the customer’s, by the code or the town', () => {
    expect(
      words({
        there: [leg({ town: 'Almaty' }, { code: 'AYT' })],
        back: [leg({ code: 'AYT' }, { code: 'ALA' })],
        departure: 'Бишкек',
        days: null,
      }),
    ).toEqual(['вылет из Алматы']);
    // Both: from Almaty, back to Bishkek.
    expect(
      words({
        there: [leg({ code: 'ALA' }, { code: 'AYT' })],
        back: [leg({ code: 'AYT' }, { code: 'FRU' })],
        departure: 'Бишкек',
        days: null,
      }),
    ).toEqual(['вылет из Алматы', 'обратно прилёт в Бишкек']);
  });

  it('says nothing of the same city, of a city out of the list, of flights not read', () => {
    expect(
      words({
        there: [leg({ code: 'FRU' }, { code: 'IST' }), leg({ code: 'IST' }, { code: 'AYT' })],
        back: [leg({ code: 'AYT' }, { code: 'IST' }), leg({ code: 'IST' }, { town: 'Bishkek' })],
        departure: 'Бишкек',
        days: null,
      }),
    ).toEqual([]);
    expect(
      words({
        there: [leg({ code: 'FRU' }, { code: 'DXB' })],
        back: [leg({ code: 'DXB' }, { code: 'IST' })],
        departure: 'Бишкек',
        days: null,
      }),
    ).toEqual([]);
    expect(words({ there: null, back: null, departure: 'Бишкек', days: null })).toEqual([]);
    expect(homeCityNamed('Нур-Султан')?.from).toBe('из Астаны');
  });

  it('says the days lost to a late landing, a night flight and an early flight back', () => {
    const late = {
      there: [leg({ code: 'FRU' }, { code: 'HAK' }, '17:35', '23:55')],
      back: [leg({ code: 'HAK' }, { code: 'FRU' }, '05:40', '11:00', '2027-01-05')],
    };
    expect(
      words({
        ...late,
        departure: 'Бишкек',
        days: flightDaysOf(late, { checkIn: '2026-12-29', checkOut: '2027-01-05' }),
      }),
    ).toEqual([
      'прилёт в 23:55 - первый день уходит на дорогу',
      'обратный вылет в 05:40 - последний день уходит на дорогу',
    ]);
    const night = {
      there: [{ ...leg({ code: 'FRU' }, { code: 'DXB' }, '23:30', '03:10'), arrivalDayShift: 1 }],
      back: [leg({ code: 'DXB' }, { code: 'FRU' }, '12:00', '18:00', '2027-01-05')],
    };
    const notes = flightNotes({
      ...night,
      departure: 'Бишкек',
      days: flightDaysOf(night, { checkIn: '2026-12-29', checkOut: '2027-01-05' }),
    });
    expect(notes.map((note) => note.words)).toEqual(['ночной перелёт - прилёт на следующий день']);
    expect(flightNoteLines(notes, null)).toEqual(['⏰ ночной перелёт - прилёт на следующий день']);
    expect(flightNoteLines(notes, 'ky')).toEqual(['⏰ түнкү учуу - эртеси күнү конуу']);
  });
});
