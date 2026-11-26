import { describe, expect, it } from 'vitest';
import type { StoredOffer } from '../search/search-store.js';
import {
  cheaperCity,
  cheapestHotels,
  comparePlacements,
  placementKey,
} from './compare-departures.js';
import { ROOMS_RAW_KEY } from './room-search.js';

/** An offer of Pullman: the 10th of February, 7 nights, BB, in USD, unless changed. */
let made = 0;
const offer = (extra: Partial<StoredOffer>): StoredOffer => {
  made += 1;
  return {
    id: `o${made}`,
    searchId: 's',
    rank: made,
    supplierId: 'kompas',
    supplierCode: 'kompas',
    externalOfferId: `0x${made}`,
    request: {},
    hotelExternalId: 'h1',
    hotelName: 'Pullman Ocean View Sanya Bay Resort & Spa',
    resortExternalId: 'r1',
    resortName: 'Санья Бэй',
    stars: 5,
    category: '5*',
    room: 'Garden View Room',
    meal: 'BB',
    checkIn: '2027-02-10',
    nights: 7,
    adults: 2,
    childrenAges: [],
    price: 1000,
    currency: 'USD',
    priceKgs: null,
    fxRate: null,
    hotelAvailability: 'yes',
    flightThere: 'yes',
    flightBack: 'yes',
    instantConfirmation: null,
    raw: { tour: 'T' },
    hotelKey: 'kompas:h1',
    createdAt: new Date('2026-11-26T00:00:00Z'),
    ...extra,
  };
};

describe('the variants of one hotel from two cities compared (stage 10, part 35b)', () => {
  it('reads a placement by the date, the nights, and the party, the room and the meal of each room, loosely', () => {
    expect(placementKey(offer({ room: 'GARDEN VIEW ROOM' }))).toBe(placementKey(offer({})));
    expect(placementKey(offer({ room: 'Ocean View Room' }))).not.toBe(placementKey(offer({})));
    expect(placementKey(offer({ checkIn: '2027-02-11' }))).not.toBe(placementKey(offer({})));
    const rooms = (second: string) =>
      offer({
        raw: {
          tour: 'T',
          [ROOMS_RAW_KEY]: [
            {
              offerId: 'a',
              adults: 2,
              childrenAges: [1],
              room: 'Garden View Room',
              meal: 'BB',
              price: 2502.16,
              currency: 'USD',
              priceKgs: null,
            },
            {
              offerId: 'b',
              adults: 2,
              childrenAges: [10, 8],
              room: second,
              meal: 'BB',
              price: 4003.19,
              currency: 'USD',
              priceKgs: null,
            },
          ],
        },
      });
    expect(placementKey(rooms('Garden View Room'))).toBe(placementKey(rooms('garden view room')));
    expect(placementKey(rooms('Garden View Room'))).not.toBe(placementKey(rooms('Family Room')));
  });

  it('takes the placement every city has, the cheapest of them all together, not the cheapest of each', () => {
    const almaty = [
      offer({ room: 'Ocean View Room', price: 900 }),
      offer({ price: 1000 }),
      offer({ price: 1100 }),
    ];
    const bishkek = [offer({ price: 1200 }), offer({ room: 'Family Room', price: 1150 })];
    const compared = comparePlacements([almaty, bishkek]);
    expect(compared.samePlacement).toBe(true);
    expect(compared.picked.map((one) => [one?.room, one?.price])).toEqual([
      ['Garden View Room', 1000],
      ['Garden View Room', 1200],
    ]);
  });

  it('takes the cheapest of each city, marked, when no placement is in all of them; a city of none is passed by', () => {
    const almaty = [offer({ room: 'Ocean View Room', price: 900 })];
    const bishkek = [offer({ price: 1200 })];
    expect(comparePlacements([almaty, bishkek])).toEqual({
      picked: [almaty[0], bishkek[0]],
      samePlacement: false,
    });
    // One city with variants: nothing to compare, the placement is its own.
    expect(comparePlacements([[], bishkek])).toEqual({
      picked: [undefined, bishkek[0]],
      samePlacement: true,
    });
    // A city of none beside two of the same placement: those two compared.
    expect(
      comparePlacements([almaty, [], [offer({ room: 'Ocean View Room', price: 950 })]]),
    ).toMatchObject({
      samePlacement: true,
    });
  });

  it('chooses the common placement by the som price when the offers are of different currencies', () => {
    // By the price alone (USD 1000 + 900 vs EUR 800 + 950 as numbers) the Family room would win.
    const almaty = [
      offer({ price: 1000, currency: 'USD', priceKgs: 87000 }),
      offer({ room: 'Family Room', price: 900, currency: 'EUR', priceKgs: 90000 }),
    ];
    const bishkek = [
      offer({ price: 1000, currency: 'USD', priceKgs: 87000 }),
      offer({ room: 'Family Room', price: 950, currency: 'EUR', priceKgs: 95000 }),
    ];
    expect(comparePlacements([almaty, bishkek]).picked.map((one) => one?.room)).toEqual([
      'Garden View Room',
      'Garden View Room',
    ]);
  });

  it('tells the city cheaper and by how much, only of one currency and a difference', () => {
    expect(
      cheaperCity([
        { price: 7308.45, currency: 'USD' },
        { price: 6505.35, currency: 'USD' },
      ]),
    ).toEqual({ at: 1, by: 803.1 });
    expect(cheaperCity([undefined, { price: 6505.35, currency: 'USD' }])).toBeUndefined();
    expect(
      cheaperCity([
        { price: 7308.45, currency: 'USD' },
        { price: 6505.35, currency: 'EUR' },
      ]),
    ).toBeUndefined();
    expect(
      cheaperCity([
        { price: 1000, currency: 'USD' },
        { price: 1000, currency: 'USD' },
      ]),
    ).toBeUndefined();
  });

  it('gives the cheapest hotels of a city, a variant each, cheapest first', () => {
    const a = offer({ hotelKey: 'kompas:a', hotelName: 'A', price: 1100 });
    const b = offer({ hotelKey: 'kompas:b', hotelName: 'B', price: 1000 });
    const dearerB = offer({ hotelKey: 'kompas:b', hotelName: 'B', price: 1050 });
    const c = offer({ hotelKey: 'kompas:c', hotelName: 'C', price: 1300 });
    expect(cheapestHotels([a, dearerB, c, b]).map((one) => [one.hotelName, one.price])).toEqual([
      ['B', 1000],
      ['A', 1100],
    ]);
    expect(cheapestHotels([], 2)).toEqual([]);
  });
});
