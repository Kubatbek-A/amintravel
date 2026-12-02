import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { readDraftFlights } from './samo-offer-contents.js';

/** The answers of `Booking_GetFreights` of the probe of 01.12.2026 (stage 10, part 51). */
const CHARGES = path.resolve(import.meta.dirname, '../../../test/fixtures/samo/charges');
const answer = (file: string): unknown =>
  (JSON.parse(readFileSync(path.join(CHARGES, file), 'utf8')) as Record<string, unknown>)[
    'Booking_GetFreights'
  ];

/** A row of `Booking_GetFreights` as the probe got it, with what a test changes. */
const row = (fields: Record<string, unknown>) => ({
  name: 'FZ 1690',
  datebeg: '2026-12-14',
  src_time: '05:55',
  src_town_name: 'BSZ',
  src_port_name: 'BSZ',
  src_port_alias: 'BSZ',
  class_name: 'ECONOMY',
  dateend: '2026-12-14',
  trg_time: '08:55',
  trg_town_name: 'DXB',
  trg_port_name: 'DXB',
  trg_port_alias: 'DXB',
  route_index: 0,
  ...fields,
});

describe('the flights of a draft of a tour on a scheduled flight (stage 10, part 51)', () => {
  it('reads the flights of a GDS tour: two offers of the same flights are one way each', () => {
    expect(readDraftFlights(answer('kompas.gds-dubai.Booking_GetFreights.json'))).toEqual({
      there: [
        {
          date: '2026-12-14',
          number: 'FZ 1690',
          departure: { code: 'BSZ', time: '05:55' },
          arrival: { code: 'DXB', time: '08:55' },
          arrivalDayShift: 0,
          seats: 'unknown',
        },
      ],
      back: [
        {
          date: '2026-12-20',
          number: 'FZ 1689',
          departure: { code: 'DXB', time: '22:25' },
          arrival: { code: 'BSZ', time: '04:55' },
          // `dateend` 21.12: it lands the next day.
          arrivalDayShift: 1,
          seats: 'unknown',
        },
      ],
    });
  });

  it('reads the answer of a block tour too: a key a flight, the towns where they are not codes', () => {
    const flights = readDraftFlights(answer('kompas.block-sharjah.Booking_GetFreights.json'));

    expect(flights?.there).toEqual([
      {
        date: '2026-12-14',
        number: 'G9313*',
        departure: { code: 'BSZ', town: 'Бишкек', time: '04:15' },
        arrival: { code: 'SHJ', town: 'Sharjah', time: '06:55' },
        arrivalDayShift: 0,
        seats: 'unknown',
      },
    ]);
    // The booking dates the landing of the flight back on its day of departure (the monitor:
    // `03:25+1`): as said — the AI's list never reads a block tour's flights from here.
    expect(flights?.back?.[0]).toMatchObject({ number: 'G9312*', arrivalDayShift: 0 });
  });

  it('tells the flights of a way in the order they fly: a connection', () => {
    const flights = readDraftFlights({
      one: [
        row({
          name: 'FZ 1559',
          src_time: '10:40',
          src_port_alias: 'DXB',
          src_port_name: 'DXB',
          src_town_name: 'DXB',
          trg_time: '15:50',
          trg_port_alias: 'MLE',
          trg_port_name: 'MLE',
          trg_town_name: 'MLE',
        }),
        row({}),
      ],
    });

    expect(
      flights?.there?.map((leg) => [leg.number, leg.departure.code, leg.arrival.code]),
    ).toEqual([
      ['FZ 1690', 'BSZ', 'DXB'],
      ['FZ 1559', 'DXB', 'MLE'],
    ]);
    expect(flights?.back).toBeNull();
  });

  it('gives the flights of one day of different offers as options; of different connections — nothing', () => {
    const options = readDraftFlights({
      one: [row({})],
      two: [row({ name: 'FZ 1692', src_time: '16:10', trg_time: '19:10' })],
    });
    expect(options).toMatchObject({ there: null, back: null });
    expect(options?.thereOptions?.map((leg) => leg.number)).toEqual(['FZ 1690', 'FZ 1692']);

    const connections = readDraftFlights({
      one: [
        row({}),
        row({
          name: 'FZ 1559',
          src_time: '10:40',
          src_port_alias: 'DXB',
          src_port_name: 'DXB',
          trg_port_alias: 'MLE',
          trg_port_name: 'MLE',
        }),
      ],
      two: [
        row({}),
        row({
          name: 'FZ 1561',
          src_time: '14:40',
          src_port_alias: 'DXB',
          src_port_name: 'DXB',
          trg_port_alias: 'MLE',
          trg_port_name: 'MLE',
        }),
      ],
    });
    expect(connections).toBeNull();
  });

  it('leaves out an offer with a flight it cannot read, and tells nothing of an answer of another form', () => {
    expect(
      readDraftFlights({
        one: [row({}), row({ src_time: '' })],
        two: [
          row({ route_index: 1, name: 'FZ 1689', datebeg: '2026-12-20', dateend: '2026-12-21' }),
        ],
      }),
    ).toMatchObject({ there: null, back: [{ number: 'FZ 1689', arrivalDayShift: 1 }] });
    expect(readDraftFlights({ one: [row({ route_index: 2 })] })).toBeNull();
    expect(readDraftFlights({ one: [row({ route_index: null })] })).toBeNull();
    expect(readDraftFlights({ one: [row({ name: 'Регулярный' })] })).toBeNull();
    expect(readDraftFlights({ one: [row({ dateend: '2026-12-25' })] })?.there?.[0]).toMatchObject({
      arrivalDayShift: 0,
    });
    expect(readDraftFlights([])).toBeNull();
    expect(readDraftFlights('')).toBeNull();
    expect(readDraftFlights({})).toBeNull();
  });
});
