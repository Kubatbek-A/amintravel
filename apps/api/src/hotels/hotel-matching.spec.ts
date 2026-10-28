import { describe, expect, it } from 'vitest';
import {
  type CatalogHotel,
  distanceKm,
  hotelNameKeys,
  looseKey,
  matchHotels,
  nameVariants,
  pageIsOfHotel,
  strictKey,
} from './hotel-matching.js';

const KOMPAS = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e01';
const CRYSTAL = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e02';

const twin = (
  externalId: string,
  name: string,
  changes: Partial<CatalogHotel> = {},
): CatalogHotel => ({
  supplierId: KOMPAS,
  externalId,
  name,
  latinName: null,
  stars: '****',
  country: 'Китай',
  resort: 'Хайнань',
  latitude: null,
  longitude: null,
  ...changes,
});
const hotel = (
  externalId: string,
  name: string,
  changes: Partial<CatalogHotel> = {},
): CatalogHotel => twin(externalId, name, { supplierId: CRYSTAL, stars: '4*', ...changes });

describe('the keys of the name of a hotel (stage 6, part 5c)', () => {
  it('splits a former name off and keeps both', () => {
    expect(nameVariants('Park Regency (ex. Hyatt Regency) 5*')).toEqual([
      'Park Regency 5*',
      'Hyatt Regency',
    ]);
    expect(nameVariants('Sunny Bay ex Sea View Hotel')).toEqual(['Sunny Bay', 'Sea View Hotel']);
    expect(nameVariants('Tianze Beach Resort')).toEqual(['Tianze Beach Resort']);
  });

  it('compares names without case, stars, punctuation and the words everyone has', () => {
    expect(strictKey('The Palmy Phu Quoc Resort & Spa 4*')).toBe('thepalmyphuquocresortspa');
    expect(strictKey('TIANZE BEACH RESORT (*****)')).toBe('tianzebeachresort');
    expect(looseKey('The Palmy Phu Quoc Resort & Spa')).toBe('palmyphuquoc');
    expect(looseKey('Sunny Bay Hotel')).toBe('sunnybay');
    // Too short to tell hotels apart: no loose key.
    expect(looseKey('Rixos Hotel')).toBeUndefined();
    const keys = hotelNameKeys('Park Regency (ex. Hyatt Regency) 5*', 'Park Regency Sharjah');
    expect([...keys.strict]).toEqual(['parkregency', 'hyattregency', 'parkregencysharjah']);
    expect([...keys.loose]).toEqual(['parkregency', 'hyattregency', 'parkregencysharjah']);
  });

  it('measures the distance between two hotels in kilometres', () => {
    expect(
      distanceKm(
        { latitude: 18.2532, longitude: 109.5002 },
        { latitude: 18.2532, longitude: 109.5002 },
      ),
    ).toBe(0);
    expect(
      Math.round(
        distanceKm(
          { latitude: 18.2532, longitude: 109.5002 },
          { latitude: 18.26, longitude: 109.52 },
        ),
      ),
    ).toBe(2);
  });
});

describe('the matching of the hotels of two suppliers', () => {
  it('pairs the same name in the same country, and a former name', () => {
    const outcome = matchHotels(
      [hotel('71', 'Tianze Beach Resort 4*'), hotel('72', 'Hyatt Regency Sharjah')],
      [twin('1', 'Tianze Beach Resort'), twin('2', 'Park Regency (ex. Hyatt Regency Sharjah)')],
    );

    expect(outcome.matched.map((m) => [m.hotel.externalId, m.twin.externalId, m.score])).toEqual([
      ['71', '1', 1],
      ['72', '2', 1],
    ]);
    expect(outcome).toMatchObject({ ambiguous: 0, unmatched: 0, countriesWithoutTwin: 0 });
  });

  it('pairs by the loose name when the resort agrees, not when the stars differ or the hotels are far apart', () => {
    const outcome = matchHotels(
      [
        hotel('71', 'Sunny Bay Hotel & Resort'),
        hotel('72', 'Blue Lagoon Resort', { stars: '5*' }),
        hotel('73', 'Green Hill Hotel', { latitude: 18.25, longitude: 109.5 }),
      ],
      [
        twin('1', 'Sunny Bay Resort'),
        twin('2', 'Blue Lagoon Hotel', { stars: '****' }),
        twin('3', 'Green Hill Resort', { latitude: 18.35, longitude: 109.6 }),
      ],
    );

    expect(outcome.matched.map((m) => [m.hotel.externalId, m.twin.externalId, m.score])).toEqual([
      ['71', '1', 0.95],
    ]);
    expect(outcome).toMatchObject({ ambiguous: 0, unmatched: 2 });
  });

  it('leaves two candidates alike unmatched, and takes the one the resort or the place tells apart', () => {
    const alike = matchHotels(
      [hotel('71', 'Sunrise Resort', { resort: null })],
      [
        twin('1', 'Sunrise Hotel', { resort: null }),
        twin('2', 'Sunrise Resort Hotel', { resort: null }),
      ],
    );
    expect(alike).toMatchObject({ matched: [], ambiguous: 1, unmatched: 0 });

    const told = matchHotels(
      [hotel('71', 'Sunrise Resort', { resort: 'Санья' })],
      [
        twin('1', 'Sunrise Hotel', { resort: 'Хайкоу' }),
        twin('2', 'Sunrise Resort Hotel', { resort: 'Санья' }),
      ],
    );
    expect(told.matched.map((m) => [m.twin.externalId, m.score])).toEqual([['2', 0.95]]);

    const near = matchHotels(
      [hotel('71', 'Sunrise Resort', { resort: null, latitude: 18.25, longitude: 109.5 })],
      [
        twin('1', 'Sunrise Hotel', { resort: null, latitude: 18.2501, longitude: 109.5001 }),
        twin('2', 'Sunrise Resort Hotel', { resort: null, latitude: 18.31, longitude: 109.5 }),
      ],
    );
    expect(near.matched.map((m) => [m.twin.externalId, m.score])).toEqual([['1', 0.95]]);
  });

  it('never pairs across countries, and counts the countries the other supplier does not sell', () => {
    const outcome = matchHotels(
      [
        hotel('71', 'Tianze Beach Resort'),
        hotel('72', 'Tianze Beach Resort', { country: 'Вьетнам' }),
      ],
      [twin('1', 'Tianze Beach Resort', { country: 'китай' })],
    );

    expect(outcome.matched.map((m) => [m.hotel.externalId, m.twin.externalId])).toEqual([
      ['71', '1'],
    ]);
    expect(outcome).toMatchObject({ unmatched: 1, countriesWithoutTwin: 1 });
  });
});

describe('pageIsOfHotel', () => {
  const ours = { name: 'Milana Beach Resort & Spa,', latinName: null, stars: '4*' };

  it('takes the page whose heading adds the town to the name, with the same stars', () => {
    expect(pageIsOfHotel(ours, { name: 'Milana Beach Resort & Spa Phu Quoc', stars: 4 })).toBe(
      true,
    );
    expect(pageIsOfHotel(ours, { name: 'Milana Beach Resort & Spa Phu Quoc', stars: null })).toBe(
      true,
    );
    expect(pageIsOfHotel(ours, { name: 'Milana Beach Resort & Spa', stars: 5 })).toBe(true);
  });

  it('refuses another hotel, and a longer name with other stars', () => {
    expect(pageIsOfHotel(ours, { name: 'Sunny Bay Resort', stars: 4 })).toBe(false);
    expect(pageIsOfHotel(ours, { name: 'Milana Beach Resort & Spa Phu Quoc', stars: 5 })).toBe(
      false,
    );
    expect(
      pageIsOfHotel(
        { name: 'Rixos', latinName: null, stars: '5*' },
        { name: 'Rixos Premium Belek', stars: 5 },
      ),
    ).toBe(false);
  });
});
