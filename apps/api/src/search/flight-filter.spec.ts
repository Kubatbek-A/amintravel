import type { SearchQuery } from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import {
  airlineAsked,
  askedTourIds,
  charterDatesNear,
  charterTourIds,
  detailsFit,
  fitsFlight,
  flightAskOf,
  flightKey,
  flightName,
  flightsOfGroups,
  freshBlockDates,
  freshTours,
  hasCharterDay,
  tourFlies,
} from './flight-filter.js';
import { queryHash } from './search-plan.js';

const AIR_ASTANA = { name: 'Air Astana', keys: ['airastana'] };
const CHARTER = { charter: true, airline: null };
const BY_AIRLINE = { charter: false, airline: AIR_ASTANA };

describe('the airline the customer names (stage 10, part 34b)', () => {
  it('reads it in any writing of the customer, SCAT and Sunday Airlines as one', () => {
    for (const said of ['эйр астана', 'Эйр Астаной', 'Air Astana', 'AirAstana', 'air astana kc']) {
      expect([said, airlineAsked(said)]).toEqual([said, AIR_ASTANA]);
    }
    // Stage 10, part 34c: named as its flights are (the list and the model say «Sunday Airlines»).
    const scat = { name: 'Sunday Airlines', keys: ['scat', 'sunday'] };
    for (const said of ['скат', 'Скатом', 'SCAT', 'Sunday Airlines']) {
      expect([said, airlineAsked(said)]).toEqual([said, scat]);
    }
  });

  it('keeps an airline not known as it is named, in Latin letters, and reads no name of two letters', () => {
    expect(airlineAsked('Кореан')).toEqual({ name: 'Кореан', keys: ['korean'] });
    expect(airlineAsked('Jeju Air')).toEqual({ name: 'Jeju Air', keys: ['jejuair'] });
    expect(airlineAsked('kc')).toBeNull();
    expect(airlineAsked('  ')).toBeNull();
    expect(airlineAsked(null)).toBeNull();
  });

  it('finds it in the name of a tour by its words, never inside another word', () => {
    expect(tourFlies('TH: Пхукет из Алматы (Air Astana block)', ['airastana'])).toBe(true);
    expect(tourFlies('VN: Фукуок (Soft Block: AirAstana)', ['airastana'])).toBe(true);
    expect(tourFlies('VN: Фукуок из Алматы (BLOCK: Scat)', ['scat', 'sunday'])).toBe(true);
    expect(tourFlies('TH: Пхукет (Sunday Airlines block)', ['scat', 'sunday'])).toBe(true);
    expect(tourFlies('OM: Muscat из Алматы (GDS)', ['scat', 'sunday'])).toBe(false);
    expect(tourFlies(undefined, ['airastana'])).toBe(false);
  });
});

describe('the flight asked (stage 10, part 34b)', () => {
  it('is a charter, an airline, both or none, and a part of the key of the cache', () => {
    expect(flightAskOf(false, null)).toBeUndefined();
    expect(flightAskOf(false, ' ')).toBeUndefined();
    expect(flightAskOf(true, null)).toEqual(CHARTER);
    expect(flightAskOf(false, 'эйр астана')).toEqual(BY_AIRLINE);
    expect(flightKey(undefined)).toEqual([]);
    expect(flightKey(CHARTER)).toEqual(['charter']);
    expect(flightKey(flightAskOf(true, 'Air Astana'))).toEqual(['charter', 'airline', 'airastana']);
    expect(flightName(CHARTER)).toBe('чартер');
    expect(flightName(BY_AIRLINE)).toBe('Air Astana');
    expect(flightName({ charter: true, airline: AIR_ASTANA })).toBe('чартер Air Astana');

    const query: SearchQuery = {
      departure: 'Алматы',
      country: 'Таиланд',
      resorts: [],
      checkIn: { from: '2027-01-07', to: '2027-01-07' },
      nights: { from: 6, to: 7 },
      adults: 2,
      childrenAges: [],
      meals: [],
      stars: [],
    };
    const plain = queryHash(query, undefined, true);
    expect(queryHash(query, undefined, true, false, [], flightKey(CHARTER))).not.toBe(plain);
    expect(queryHash(query, undefined, true, false, [], [])).toBe(plain);
  });

  it('takes a charter by the name of its tour, an airline with its scheduled flights', () => {
    expect(fitsFlight('TH: Пхукет (Air Astana block)', undefined, CHARTER)).toBe(true);
    expect(fitsFlight('TH: Пхукет (Air Astana GDS)', undefined, CHARTER)).toBe(false);
    expect(fitsFlight('Almaty Phuket', true, CHARTER)).toBe(false);
    expect(fitsFlight('Almaty Phuket', undefined, CHARTER)).toBe(true);
    expect(fitsFlight('TH: Пхукет (Air Astana GDS)', undefined, BY_AIRLINE)).toBe(true);
    expect(fitsFlight('TH: Пхукет (Sunday Airlines block)', undefined, BY_AIRLINE)).toBe(false);
    expect(
      fitsFlight('TH: Пхукет (Air Astana GDS)', undefined, { charter: true, airline: AIR_ASTANA }),
    ).toBe(false);
    expect(
      detailsFit({ tour: 'TH: Пхукет (Air Astana block)', regularFlight: false }, CHARTER),
    ).toBe(true);
    expect(detailsFit({ tour: 42, regularFlight: 'Y' }, BY_AIRLINE)).toBe(false);
  });
});

describe('the tours of the night’s calendar (stage 10, part 34b)', () => {
  const TOURS = [
    { id: '11', name: 'TH: Пхукет из Алматы (Air Astana block)' },
    { id: '12', name: 'TH: Пхукет из Алматы (Air Astana GDS)' },
    { id: '13', name: 'TH: Пхукет из Алматы (Sunday Airlines block)' },
  ];
  const now = new Date('2026-11-26T06:00:00Z');

  it('asks the tours of the flight asked, the charters of a calendar with both kinds', () => {
    expect(askedTourIds(TOURS, CHARTER)).toEqual(['11', '13']);
    expect(askedTourIds(TOURS, BY_AIRLINE)).toEqual(['11', '12']);
    expect(askedTourIds(TOURS, { charter: true, airline: AIR_ASTANA })).toEqual(['11']);
    expect(charterTourIds(TOURS)).toEqual(['11', '13']);
    expect(charterTourIds(TOURS.filter((tour) => tour.id !== '12'))).toBeUndefined();
    expect(charterTourIds(TOURS.filter((tour) => tour.id === '12'))).toBeUndefined();
  });

  it('reads the tours and the days of the charters of a fresh calendar only', () => {
    const calendar = {
      dates: ['2027-01-07'],
      blockDates: ['2027-01-07'],
      tours: TOURS,
      checkedAt: new Date('2026-11-25T19:30:00Z'),
    };
    expect(freshTours(calendar, now)).toEqual(TOURS);
    expect(freshBlockDates(calendar, now)).toEqual(['2027-01-07']);
    const old = { ...calendar, checkedAt: new Date('2026-11-20T19:30:00Z') };
    expect(freshTours(old, now)).toBeUndefined();
    expect(freshBlockDates(old, now)).toEqual([]);
    expect(freshTours({ ...calendar, tours: [] }, now)).toBeUndefined();
    expect(freshTours({ dates: [], checkedAt: calendar.checkedAt }, now)).toBeUndefined();
    expect(freshTours(undefined, now)).toBeUndefined();
  });

  it('asks the charters of a group of dates with a day of a charter, or any when none is known', () => {
    const week = { from: '2027-01-05', to: '2027-01-11' };
    expect(hasCharterDay([], week)).toBe(true);
    expect(hasCharterDay(['2027-01-07'], week)).toBe(true);
    expect(hasCharterDay(['2027-01-03', '2027-01-12'], week)).toBe(false);
  });

  it('names the nearest days of the charters beside the dates, not in them', () => {
    const days = [
      '2026-11-20',
      '2027-01-01',
      '2027-01-02',
      '2027-01-03',
      '2027-01-05',
      '2027-01-07',
      '2027-01-08',
      '2027-01-10',
      '2027-01-20',
    ];
    expect(charterDatesNear(days, { from: '2027-01-05', to: '2027-01-05' }, '2026-11-26')).toEqual([
      '2027-01-01',
      '2027-01-02',
      '2027-01-03',
      '2027-01-07',
      '2027-01-08',
    ]);
    expect(charterDatesNear(days, { from: '2027-01-13', to: '2027-01-14' }, '2026-11-26')).toEqual([
      '2027-01-07',
      '2027-01-08',
      '2027-01-10',
      '2027-01-20',
    ]);
    expect(charterDatesNear([], { from: '2027-01-05', to: '2027-01-05' }, '2026-11-26')).toEqual(
      [],
    );
  });

  it('counts the hotels on a charter and of the flight asked over the whole search', () => {
    const groups = [
      { tour: 'TH: Пхукет (Air Astana block)', regular: null, hotels: ['a', 'b'] },
      { tour: 'TH: Пхукет (Air Astana GDS)', regular: null, hotels: ['b', 'c'] },
      { tour: null, regular: true, hotels: ['d'] },
      { tour: 'Almaty Phuket', regular: false, hotels: ['e'] },
    ];
    expect(flightsOfGroups(groups, undefined)).toEqual({ charterHotels: 3 });
    expect(flightsOfGroups(groups, BY_AIRLINE)).toEqual({ charterHotels: 3, askedHotels: 3 });
    expect(flightsOfGroups(groups, CHARTER)).toEqual({ charterHotels: 3, askedHotels: 3 });
    expect(flightsOfGroups([], CHARTER)).toEqual({ charterHotels: 0, askedHotels: 0 });
  });
});
