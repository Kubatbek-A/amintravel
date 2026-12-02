import { describe, expect, it } from 'vitest';
import { type HotelFacts, NO_FACTS } from '../hotels/hotel-facts.js';
import type { HotelInfo } from '../search/hotel-details.js';
import {
  beachesOf,
  factsForAi,
  saidByBooking,
  withBookingBeach,
  withoutBooking,
} from './hotel-facts-for-ai.js';

/** The facts of Andaman Beach Hotel (Phuket) as the probe of 01.12 read them (stage 10, part 52). */
const ANDAMAN: HotelFacts = {
  beachfront: false,
  beach: '355 ft',
  center: null,
  airport: '22 mi',
  nearby: [
    { place: 'Patong Boxing Stadium', distance: '1.7 mi' },
    { place: 'Bangla Road', distance: null },
  ],
  amenities: ['Outdoor swimming pool', 'Free WiFi'],
  rooms: [{ name: 'Deluxe King Room with Balcony and Sea View', size: '32 m²', view: 'Sea View' }],
  built: null,
};
/** What Kompas says of the same hotel (the task: «2-я береговая линия», «пляж 300 м», «аэропорт 35 км»). */
const KOMPAS: Extract<HotelInfo, { status: 'found' }> = {
  status: 'found',
  description:
    'Отель расположен на 2-й береговой линии, в центре Патонга. До пляжа 300 м. Рядом магазины и рестораны.',
  location: 'Расстояние до моря: 2-я береговая линия, 300 м; Пляж: Песчаный',
  transfer: 'До аэропорта 35 км, около 50 минут. До центра 1,5 км.',
  address: 'Patong, Phuket',
  amenities: [
    { group: 'Расстояние до моря', name: '2-я береговая линия' },
    { group: 'Расстояние до моря', name: '300 м' },
    { group: 'Пляж', name: 'Песчаный пляж' },
    { group: 'Бассейн', name: 'Открытый бассейн' },
  ],
  photos: [],
  fetchedAt: new Date('2026-11-01T00:00:00Z'),
  source: 'page',
  rooms: [],
  notes: null,
};

describe('the facts of a hotel at Booking.com for the model (stage 10, part 52)', () => {
  it('gives what the page says in the words of the customer, and nothing for what it does not', () => {
    expect(factsForAi(ANDAMAN)).toEqual({
      beachfront: false,
      beach_distance: 'около 110 м',
      airport_distance: 'около 35 км',
      nearby: [
        { place: 'Patong Boxing Stadium', distance: 'около 2,7 км' },
        { place: 'Bangla Road', distance: null },
      ],
      booking_facts: {
        amenities: ['Outdoor swimming pool', 'Free WiFi'],
        rooms: [
          { name: 'Deluxe King Room with Balcony and Sea View', size: '32 m²', view: 'Sea View' },
        ],
      },
    });
    expect(
      factsForAi({ ...NO_FACTS, beachfront: true, center: '15 min walk', built: '2015' }),
    ).toEqual({
      beachfront: true,
      center_distance: '15 минут пешком',
      booking_facts: { built: '2015' },
    });
    expect(factsForAi(NO_FACTS)).toEqual({});
    expect(factsForAi(undefined)).toEqual({});
  });

  it('leaves out of the supplier’s text what Booking.com says of the same: the line and the distance of the beach, the airport', () => {
    const view = withoutBooking(KOMPAS, ANDAMAN);
    expect(view.description).toBe('Рядом магазины и рестораны.');
    expect(view.location).toBe('Пляж: Песчаный');
    // The airport goes; the centre stays — Booking.com says nothing of it.
    expect(view.transfer).toBe('До центра 1,5 км.');
    expect(view.amenities).toEqual([
      { group: 'Пляж', name: 'Песчаный пляж' },
      { group: 'Бассейн', name: 'Открытый бассейн' },
    ]);
    expect(view.address).toBe('Patong, Phuket');
    // Nothing of Booking.com of the beach: the supplier's line stays.
    expect(withoutBooking(KOMPAS, { ...ANDAMAN, beach: null, airport: null })).toEqual(KOMPAS);
    expect(withoutBooking(KOMPAS, undefined)).toEqual(KOMPAS);
    expect(saidByBooking('2-я береговая линия', ANDAMAN)).toBe(true);
    expect(saidByBooking('Family', ANDAMAN)).toBe(false);
    expect(saidByBooking('2-я береговая линия', undefined)).toBe(false);
    // A number with a comma is no end of a part.
    expect(withoutBooking({ ...KOMPAS, location: 'До моря 1,5 км.' }, ANDAMAN).location).toBeNull();
  });

  it('knows a distance of the supplier written in full words, and not a size of a room (stage 10, part 52, the final review)', () => {
    expect(
      withoutBooking(
        {
          ...KOMPAS,
          description: 'Отель в 300 метров от пляжа. Номера площадью 25 м² с видом на море.',
        },
        { ...NO_FACTS, beach: '355 ft' },
      ).description,
    ).toBe('Номера площадью 25 м² с видом на море.');
    expect(
      withoutBooking(
        { ...KOMPAS, description: 'До моря 5 минут пешком. Рядом кафе.' },
        { ...NO_FACTS, beach: '355 ft' },
      ).description,
    ).toBe('Рядом кафе.');
  });

  it('puts the beach of Booking.com over the agency’s line of a list: on the beach — the first line, else none', () => {
    const facts = new Map<string, HotelFacts>([
      ['a', { ...NO_FACTS, beachfront: true }],
      ['b', ANDAMAN],
      ['c', NO_FACTS],
    ]);
    const beaches = beachesOf(['a', 'b', 'c', 'd'], facts);
    expect([...beaches]).toEqual([
      ['a', { beachfront: true, distance: null }],
      ['b', { beachfront: false, distance: 'около 110 м' }],
    ]);
    expect(withBookingBeach({ b: 1, c: 2, d: 3 }, beaches)).toEqual({ a: 1, c: 2, d: 3 });
  });
});
