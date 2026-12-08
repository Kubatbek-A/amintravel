import { describe, expect, it } from 'vitest';
import {
  PANEL_DEPARTURE_DATES_MAX,
  PanelDepartureDatesQuerySchema,
  PanelDepartureDatesResponseSchema,
  PanelHotelListQuerySchema,
  PanelHotelListResponseSchema,
  SEARCH_PANEL_HOTEL_LIST_MAX,
} from './search-panel.js';
import { SEARCH_MAX_RESORTS } from './search.js';

describe('PanelHotelListQuerySchema', () => {
  it('takes the city and the country, and one resort or several from the address', () => {
    expect(PanelHotelListQuerySchema.parse({ departure: ' Бишкек', country: 'Турция' })).toEqual({
      departure: 'Бишкек',
      country: 'Турция',
    });
    expect(
      PanelHotelListQuerySchema.parse({ departure: 'Бишкек', country: 'Турция', resorts: 'Кемер' })
        .resorts,
    ).toEqual(['Кемер']);
    expect(
      PanelHotelListQuerySchema.parse({
        departure: 'Бишкек',
        country: 'Турция',
        resorts: ['Кемер', 'Белек'],
      }).resorts,
    ).toEqual(['Кемер', 'Белек']);
  });

  it.each([
    ['no country', { departure: 'Бишкек' }],
    ['no city', { country: 'Турция' }],
    ['an empty resort', { departure: 'Бишкек', country: 'Турция', resorts: '' }],
    [
      'too many resorts',
      {
        departure: 'Бишкек',
        country: 'Турция',
        resorts: Array.from({ length: SEARCH_MAX_RESORTS + 1 }, (_, index) => `Курорт ${index}`),
      },
    ],
  ])('refuses %s', (_name, query) => {
    expect(PanelHotelListQuerySchema.safeParse(query).success).toBe(false);
  });
});

describe('the days with departures of the calendar of the form (stage 10, part 74)', () => {
  it('takes the city and the country, both', () => {
    expect(
      PanelDepartureDatesQuerySchema.parse({ departure: ' Бишкек', country: 'Вьетнам' }),
    ).toEqual({ departure: 'Бишкек', country: 'Вьетнам' });
    expect(PanelDepartureDatesQuerySchema.safeParse({ departure: 'Бишкек' }).success).toBe(false);
    expect(PanelDepartureDatesQuerySchema.safeParse({ country: 'Вьетнам' }).success).toBe(false);
  });

  it('reads the days as dates and whether each supplier answered', () => {
    const answer = {
      dates: ['2027-01-10', '2027-01-12'],
      suppliers: [
        { supplier: 'kompas', name: 'Kompas', ok: true },
        { supplier: 'crystalbay', name: 'Crystal Bay', ok: false },
      ],
    };
    expect(PanelDepartureDatesResponseSchema.parse(answer)).toEqual(answer);
    expect(
      PanelDepartureDatesResponseSchema.safeParse({ ...answer, dates: ['10.01.2027'] }).success,
    ).toBe(false);
    expect(
      PanelDepartureDatesResponseSchema.safeParse({
        ...answer,
        dates: Array.from({ length: PANEL_DEPARTURE_DATES_MAX + 1 }, () => '2027-01-10'),
      }).success,
    ).toBe(false);
  });
});

describe('PanelHotelListResponseSchema', () => {
  const hotel = {
    key: 'k:1',
    name: 'Lotus',
    stars: null,
    resort: 'Фукуок',
    aliases: [],
    agency: null,
    at: [{ supplierId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e01', hotelExternalId: '1' }],
  };
  const hotels = (count: number) => Array.from({ length: count }, () => hotel);

  it(`takes ${SEARCH_PANEL_HOTEL_LIST_MAX} hotels at most`, () => {
    const full = { hotels: hotels(SEARCH_PANEL_HOTEL_LIST_MAX), truncated: true };
    const over = { hotels: hotels(SEARCH_PANEL_HOTEL_LIST_MAX + 1), truncated: true };

    expect(PanelHotelListResponseSchema.safeParse(full).success).toBe(true);
    expect(PanelHotelListResponseSchema.safeParse(over).success).toBe(false);
  });

  it('wants a hotel at one supplier at least, and an agency mark it knows', () => {
    expect(
      PanelHotelListResponseSchema.safeParse({ hotels: [{ ...hotel, at: [] }], truncated: false })
        .success,
    ).toBe(false);
    expect(
      PanelHotelListResponseSchema.safeParse({
        hotels: [{ ...hotel, agency: 'maybe' }],
        truncated: false,
      }).success,
    ).toBe(false);
  });
});
