import { describe, expect, it } from 'vitest';
import { checkInDates } from '../suppliers/samo/samo-adapter.js';
import { type DestinationRow, destinationsInWindow, isBlockTour } from './destination-calendar.js';

const row = (overrides: Partial<DestinationRow>): DestinationRow => ({
  departure: 'Бишкек',
  country: 'Турция',
  blockTours: [],
  otherTours: [],
  blockDates: [],
  dates: [],
  ...overrides,
});

describe('the calendar of the directions (stage 6, part 5k)', () => {
  it('reads the days with tours of SearchTour_CHECKIN, one digit a day from its start', () => {
    expect(checkInDates({ start: '20261230', valid: '1000000120' })).toEqual([
      '2026-12-30',
      '2027-01-06',
      '2027-01-07',
    ]);
    expect(checkInDates({ start: '20261104', valid: '' })).toEqual([]);
  });

  it('knows a tour on a block of seats by its name, whatever SAMO writes around «block»', () => {
    for (const name of [
      'VN: Фукуок из Бишкека (BLOCK)',
      'HN: Санья из Бишкека (BLOCK: SCAT) - раннее заселение',
      'TH: Курорты Андаманского моря из Алматы (прилет Пхукет) а/к Air Astana block',
      'TR: Стамбул из Алматы (Soft Block: AirAstana) - без позднего выселения',
      'TR: Анталия из Алматы (BLOCK WINTER: Air Astana)',
    ]) {
      expect(isBlockTour(name)).toBe(true);
    }
    for (const name of [
      'TR: Анталия из Бишкека (GDS: Pegasus Airlines прямой рейс)',
      'Bishkek Phu Quoc',
      'MDV: Мале из Бишкека (GDS) - прибытие на следующий день',
    ]) {
      expect(isBlockTour(name)).toBe(false);
    }
  });

  it('puts the packages on a block of seats from the customer’s city first, then from another city, then the rest', () => {
    const options = destinationsInWindow(
      [
        row({
          country: 'Турция',
          otherTours: ['TR: Анталия из Бишкека (GDS)'],
          dates: ['2026-12-01', '2026-12-02', '2026-12-03'],
        }),
        row({
          country: 'Египет',
          blockTours: ['EG: Шарм-Эль-Шейх из Бишкека (BLOCK: Red Sea Airlines)'],
          blockDates: ['2026-12-04', '2026-12-11'],
          dates: ['2026-12-04', '2026-12-11'],
        }),
        row({
          departure: 'Алматы',
          country: 'ОАЭ',
          blockTours: ['AE: Дубай из Алматы (BLOCK: Flydubai)'],
          blockDates: ['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04'],
          dates: ['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04'],
        }),
        row({
          departure: 'Алматы',
          country: 'Египет',
          blockTours: ['EG: Шарм-Эль-Шейх из Алматы (BLOCK)'],
          blockDates: ['2026-12-05'],
          dates: ['2026-12-05', '2026-12-06'],
        }),
        // Another supplier's Vietnam: one country with Kompas's, by its name.
        row({ country: 'Вьетнам', dates: ['2026-11-30'] }),
        row({ country: 'вьетнам', dates: ['2027-01-15'], otherTours: ['Bishkek Phu Quoc'] }),
      ],
      { from: '2026-12-01', to: '2026-12-31', departure: 'бишкек' },
    );

    expect(options.map((option) => option.country)).toEqual(['Египет', 'ОАЭ', 'Турция']);
    expect(options[0]!.departures).toEqual([
      {
        departure: 'Бишкек',
        blockDates: ['2026-12-04', '2026-12-11'],
        otherDays: 0,
        otherDates: [],
        blockTours: ['EG: Шарм-Эль-Шейх из Бишкека (BLOCK: Red Sea Airlines)'],
        otherTours: [],
      },
      {
        departure: 'Алматы',
        blockDates: ['2026-12-05'],
        otherDays: 1,
        otherDates: ['2026-12-06'],
        blockTours: ['EG: Шарм-Эль-Шейх из Алматы (BLOCK)'],
        otherTours: [],
      },
    ]);
    expect(options[2]!.departures[0]).toMatchObject({ blockDates: [], otherDays: 3 });
  });
});
