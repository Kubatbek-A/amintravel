import { describe, expect, it } from 'vitest';
import { dropTwinOffers } from './search-results.js';
import {
  dropRegularBesideCharter,
  flightKindOf,
  isRegularOffer,
  offerFlightKind,
} from './flight-kind.js';

describe('the kind of the flight of a tour (stage 10, part 31)', () => {
  it('reads the live names of the tours: block and charter are charters, GDS and Regular scheduled', () => {
    const charters = [
      'HN: Санья из Бишкека (BLOCK: SCAT) - раннее заселение',
      'VN: Фукуок из Бишкека (BLOCK)',
      'TH: Курорты Андаманского моря из Алматы (прилет Пхукет) а/к Air Astana block',
      'TH: Курорты Андаманского моря из Алматы (прилет Пхукет) а/к Sunday Airlines block',
      'TH: Курорты Сиамского залива, Бангкок из Алматы (прилет в Бангкок Донмуанг) а/к Thai AirAsia X Block',
      'TH: Курорты Андаманского моря из Алматы (Пхукет) а/к Air Astana Charter (my seat, business class)',
      'UZB: Ташкент из Алматы (Soft Block: AirAstana)',
      'IND: Dynamic Индия из Алматы (Soft block AirAstana)',
      'TR: Анталия из Алматы (BLOCK WINTER: Air Astana)',
      'MY: Лангкави из Алматы (прямой рейс а/к Air Astana BLOCK)',
    ];
    for (const tour of charters)
      expect([tour, flightKindOf(tour, true)]).toEqual([tour, 'charter']);
    const regular = [
      'AE: Дубай из Бишкека (GDS: Flydubai)',
      'TH: Курорты Сиамского залива, Бангкок из Алматы (прилет в Бангкок) а/к Air Astana GDS +1',
      'TH: Курорты Андаманского моря из Алматы (прилет Пхукет) а/к Air Astana GDS',
      'TR: Стамбул из Бишкека (GDS)',
      'MY: Куала-Лумпур из Алматы (GDS:AirAsia)',
      'KZ: Актау из Алматы (GDS + KidsGoFree)',
      'Almaty Phuket Regular',
    ];
    for (const tour of regular)
      expect([tour, flightKindOf(tour, false)]).toEqual([tour, 'regular']);
  });

  it('takes the mark of the supplier when the name says neither', () => {
    expect(flightKindOf('AE: Шарджа из Бишкека (Air Arabia)', true)).toBe('regular');
    expect(flightKindOf('AE: Шарджа из Бишкека (Air Arabia)', false)).toBe('charter');
    expect(flightKindOf('Bishkek Phu Quoc', undefined)).toBe('charter');
    expect(flightKindOf(undefined, true)).toBe('regular');
    expect(flightKindOf(undefined, undefined)).toBe('charter');
    // A word inside another is no mark: «Blockbuster», «Irregular».
    expect(flightKindOf('Blockbuster tour', true)).toBe('regular');
    expect(flightKindOf('Irregular tour', false)).toBe('charter');
  });

  it('reads the offer as stored', () => {
    expect(isRegularOffer({ tour: 'Almaty Phuket Regular' })).toBe(true);
    expect(isRegularOffer({ tour: 'Bishkek Phu Quoc', regularFlight: false })).toBe(false);
    expect(isRegularOffer({ regularFlight: true })).toBe(true);
    expect(isRegularOffer(null)).toBe(false);
  });
});

describe('the kind of the flight told of an offer (stage 10, part 47)', () => {
  it('tells the kind by the name of the tour, then by the mark of the supplier', () => {
    // The tour of the dialogue of 01.12.2026, and the soft block the owner confirmed a charter.
    expect(
      offerFlightKind({
        tour: 'TH: Курорты Андаманского моря из Алматы (прилет Пхукет) а/к Air Astana block Ст 2',
        regularFlight: true,
      }),
    ).toBe('charter');
    expect(offerFlightKind({ tour: 'UZB: Ташкент из Алматы (Soft Block: AirAstana)' })).toBe(
      'charter',
    );
    expect(offerFlightKind({ tour: 'AE: Дубай из Бишкека (GDS: Flydubai)' })).toBe('regular');
    // Crystal Bay's names say neither: its mark tells.
    expect(offerFlightKind({ tour: 'Bishkek Phu Quoc', regularFlight: false })).toBe('charter');
    expect(offerFlightKind({ tour: 'Almaty Phu Quoc Scat Airline', regularFlight: true })).toBe(
      'regular',
    );
  });

  it('tells none of a package without a flight, or of a tour nothing is said of', () => {
    expect(offerFlightKind({ tour: 'TH: Пхукет (BLOCK)', packetType: 2 })).toBeNull();
    expect(offerFlightKind({ tour: 'Bishkek Phu Quoc' })).toBeNull();
    expect(offerFlightKind({})).toBeNull();
    expect(offerFlightKind(null)).toBeNull();
  });

  it('reads the tour only: «Block» in the name of a room is no kind of a flight', () => {
    // «Guest Room - Block» of Courtyard by Marriott in the list of the dialogue: the room is not in
    // `raw`, and a room named so in it is not read either.
    expect(offerFlightKind({ room: 'Guest Room - Block', regularFlight: true })).toBe('regular');
    expect(
      offerFlightKind({
        room: 'Guest Room - Block',
        tour: 'TH: Курорты Андаманского моря из Алматы (прилет Пхукет) а/к Air Astana GDS',
      }),
    ).toBe('regular');
  });
});

describe('the scheduled flights of a hotel that has a charter (stage 10, part 31)', () => {
  const offer = (hotel: string, checkIn: string, tour: string, regularFlight?: boolean) => ({
    hotelKey: hotel,
    supplierId: 's',
    hotelExternalId: hotel,
    checkIn,
    raw: regularFlight === undefined ? { tour } : { tour, regularFlight },
  });

  it('go when the hotel has a charter in the window; a hotel of scheduled flights only keeps them', () => {
    const offers = [
      offer('ramada', '2027-01-26', 'Almaty Phuket Regular'),
      offer('ramada', '2027-01-07', 'TH: … а/к Air Astana GDS', true),
      offer('ramada', '2027-01-26', 'TH: … а/к Sunday Airlines block', false),
      offer('kata', '2027-01-26', 'Almaty Phuket Regular'),
    ];
    const { kept, dropped } = dropRegularBesideCharter(offers);
    expect(kept).toEqual([offers[2], offers[3]]);
    expect(dropped).toBe(2);
  });

  it('go only on the date of a charter for the dates of one hotel', () => {
    const offers = [
      offer('ramada', '2027-01-26', 'Almaty Phuket Regular'),
      offer('ramada', '2027-01-07', 'TH: … а/к Air Astana GDS', true),
      offer('ramada', '2027-01-26', 'TH: … а/к Sunday Airlines block', false),
    ];
    expect(dropRegularBesideCharter(offers, true).kept).toEqual([offers[1], offers[2]]);
  });

  it('tell a hotel without a key by its supplier', () => {
    const one = { ...offer('x', '2027-01-26', 'Regular'), hotelKey: null };
    const other = { ...offer('x', '2027-01-26', 'block'), hotelKey: null, supplierId: 'other' };
    expect(dropRegularBesideCharter([one, other]).kept).toEqual([one, other]);
  });

  it('leave the charter of a date when the scheduled flight of it was cheaper: the scheduled go first, then the twins', () => {
    const same = { room: 'Standard', meal: 'BB', nights: 7 };
    const offers = [
      { ...offer('ramada', '2027-01-26', 'Almaty Phuket GDS', true), ...same, price: 2241 },
      { ...offer('ramada', '2027-01-26', 'Sunday Airlines block', false), ...same, price: 2318 },
      { ...offer('ramada', '2027-01-05', 'Sunday Airlines block', false), ...same, price: 2400 },
    ];
    const chartered = dropRegularBesideCharter(offers);
    const { kept } = dropTwinOffers(
      chartered.kept as unknown as Parameters<typeof dropTwinOffers>[0],
    );
    expect(kept).toEqual([offers[1], offers[2]]);
  });
});
