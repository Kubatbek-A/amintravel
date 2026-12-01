import type { RecheckResponse } from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import type { StoredOffer } from '../search/search-store.js';
import {
  combineRooms,
  distinctParties,
  combineHotelRooms,
  partyKey,
  ROOMS_RAW_KEY,
  roomsList,
  roomsOf,
  perRoom,
  roomsProblem,
  roomsRecheck,
  sameRoomsOf,
} from './room-search.js';

/** An offer of a room's search: Kemer, the 5th, 7 nights, AI, in USD, unless changed. */
const stored = (extra: Partial<StoredOffer>): StoredOffer => ({
  id: 'x',
  searchId: 's',
  rank: 1,
  supplierId: 'sup',
  supplierCode: 'samo',
  externalOfferId: '0x1',
  request: {},
  hotelExternalId: 'h1',
  hotelName: 'Sea Hotel',
  resortExternalId: 'r1',
  resortName: 'Kemer',
  stars: 5,
  category: '*****',
  room: 'Standard',
  meal: 'AI',
  checkIn: '2026-12-05',
  nights: 7,
  adults: 2,
  childrenAges: [],
  price: 1000,
  currency: 'USD',
  priceKgs: 87_450,
  fxRate: 87.45,
  hotelAvailability: 'yes',
  flightThere: 'yes',
  flightBack: 'yes',
  instantConfirmation: null,
  raw: { tour: 'T' },
  hotelKey: 'sup:h1',
  createdAt: new Date('2026-11-19T00:00:00Z'),
  ...extra,
});

const TWO = { adults: 2, childrenAges: [] };
const ONE = { adults: 1, childrenAges: [] };
const THREE = { adults: 3, childrenAges: [] };

describe('a group in up to five rooms, rooms alike (stage 10, part 18)', () => {
  const room = (offerId: string) => ({
    offerId,
    adults: 2,
    childrenAges: [],
    room: 'Standard',
    meal: 'AI',
    price: 1000,
    currency: 'USD',
    priceKgs: 87_450,
  });

  it('takes five rooms, not six, the limits of a party of each room — not of the company', () => {
    expect(roomsProblem([TWO, TWO, TWO, TWO, TWO], 10, [])).toBeNull();
    expect(roomsProblem([TWO, TWO, TWO, TWO, TWO, TWO], 12, [])).toBe('From 2 to 5 rooms');
    const family = (ages: number[]) => ({ adults: 2, childrenAges: ages });
    expect(roomsProblem([family([3, 5]), family([4, 6])], 4, [3, 4, 5, 6])).toBeNull();
  });

  it('reads rooms alike — the same offer in each — and none of rooms that differ or of one room', () => {
    expect(sameRoomsOf({ [ROOMS_RAW_KEY]: [room('a'), room('a'), room('a')] })).toEqual({
      count: 3,
      room: room('a'),
    });
    expect(sameRoomsOf({ [ROOMS_RAW_KEY]: [room('a'), room('b')] })).toBeUndefined();
    expect(sameRoomsOf({ tour: 'T' })).toBeUndefined();
  });

  it('gives the amount of one room of rooms alike, to the cent', () => {
    expect(perRoom(3000, 3)).toBe(1000);
    expect(perRoom(3300.03, 3)).toBe(1100.01);
  });

  it('puts three rooms of one party together of its one offer, the sum of three', () => {
    const offers = new Map([[partyKey(TWO), [stored({ id: 'a', price: 1000 })]]]);
    const [combo] = combineRooms(
      [TWO, TWO, TWO],
      offers,
      { adults: 6, childrenAges: [] },
      undefined,
      {},
    );
    expect(combo?.price).toBe(3000);
    expect(combo?.adults).toBe(6);
    expect(sameRoomsOf(combo?.raw)?.count).toBe(3);
  });
});

describe('the rooms of a company (stage 10, part 13)', () => {
  it('takes 2 or 3 rooms that hold the party, an adult in each', () => {
    expect(roomsProblem([TWO, TWO], 4, [])).toBeNull();
    expect(roomsProblem([{ adults: 1, childrenAges: [5] }, TWO], 3, [5])).toBeNull();
    expect(roomsProblem([TWO], 2, [])).toMatch(/rooms/);
    expect(roomsProblem([TWO, TWO, TWO, TWO, TWO, TWO], 12, [])).toMatch(/rooms/);
    expect(roomsProblem([TWO, { adults: 0, childrenAges: [5] }], 2, [5])).toMatch(/adult/);
    expect(roomsProblem([TWO, ONE], 4, [])).toMatch(/adults/);
    expect(roomsProblem([TWO, ONE], 3, [5])).toMatch(/children/);
  });

  it('does not put the rooms of different tours of one day together', () => {
    const offers = new Map([
      [partyKey(TWO), [stored({ id: 'a', raw: { tour: 'T1' }, price: 1000 })]],
      [partyKey(ONE), [stored({ id: 'c', adults: 1, raw: { tour: 'T2' }, price: 600 })]],
    ]);
    expect(combineRooms([TWO, ONE], offers, THREE, undefined, {})).toEqual([]);
    offers.set(partyKey(ONE), [stored({ id: 'c', adults: 1, raw: { tour: 'T1' }, price: 600 })]);
    expect(combineRooms([TWO, ONE], offers, THREE, undefined, {})).toHaveLength(1);
  });

  it('searches each party once', () => {
    expect(partyKey({ adults: 2, childrenAges: [9, 3] })).toBe('2|3,9');
    expect(distinctParties([TWO, TWO])).toEqual([TWO]);
    expect(distinctParties([TWO, ONE, TWO])).toEqual([TWO, ONE]);
  });

  it('puts the rooms of one hotel, date and nights together: the same meal, the cheapest room of each, the sum', () => {
    const offers = new Map([
      [
        partyKey(TWO),
        [
          stored({ id: 'a-bb', meal: 'BB', price: 700, priceKgs: 61_215 }),
          stored({ id: 'a-ai', price: 1000 }),
          stored({
            id: 'b',
            hotelKey: 'sup:h2',
            hotelExternalId: 'h2',
            hotelName: 'B',
            price: 900,
          }),
        ],
      ],
      [
        partyKey(ONE),
        [
          stored({ id: 'c-ai', adults: 1, room: 'Single', price: 600, priceKgs: 52_470 }),
          stored({ id: 'c-ro', adults: 1, meal: 'RO', price: 300 }),
        ],
      ],
    ]);
    const [combo, ...rest] = combineRooms([TWO, ONE], offers, THREE, undefined, {});
    // Hotel B has no room for one: not shown.
    expect(rest).toEqual([]);
    expect(combo).toMatchObject({
      id: 'a-ai',
      adults: 3,
      childrenAges: [],
      meal: 'AI',
      price: 1600,
      priceKgs: 139_920,
    });
    expect(roomsOf(combo!.raw)).toEqual([
      {
        offerId: 'a-ai',
        adults: 2,
        childrenAges: [],
        room: 'Standard',
        meal: 'AI',
        price: 1000,
        currency: 'USD',
        priceKgs: 87_450,
      },
      {
        offerId: 'c-ai',
        adults: 1,
        childrenAges: [],
        room: 'Single',
        meal: 'AI',
        price: 600,
        currency: 'USD',
        priceKgs: 52_470,
      },
    ]);
    expect(combo!.raw['tour']).toBe('T');
  });

  it('takes the cheapest room of each party when no meal is common, never two currencies, and keeps the sum within the budget', () => {
    const offers = new Map([
      [partyKey(TWO), [stored({ id: 'a', meal: 'BB', price: 700 })]],
      [
        partyKey(ONE),
        [
          stored({ id: 'c', adults: 1, meal: 'RO', price: 300, priceKgs: null }),
          stored({ id: 'eur', adults: 1, currency: 'EUR', price: 1 }),
        ],
      ],
    ]);
    const [combo] = combineRooms([TWO, ONE], offers, THREE, undefined, {});
    expect(combo).toMatchObject({ id: 'a', meal: 'BB', price: 1000, priceKgs: null });
    expect(roomsOf(combo!.raw)?.map((part) => part.meal)).toEqual(['BB', 'RO']);
    expect(combineRooms([TWO, ONE], offers, THREE, { max: 999, currency: 'USD' }, {})).toEqual([]);
    expect(
      combineRooms([TWO, ONE], offers, THREE, { max: 1000, currency: 'USD' }, {}),
    ).toHaveLength(1);
  });

  it('takes the same offer for two rooms of one party, and one variant a hotel, the cheapest', () => {
    const offers = new Map([
      [
        partyKey(TWO),
        [
          stored({ id: 'late', checkIn: '2026-12-07', price: 800 }),
          stored({ id: 'early', price: 900 }),
        ],
      ],
    ]);
    const combos = combineRooms([TWO, TWO], offers, { adults: 4, childrenAges: [] }, undefined, {});
    expect(combos.map((one) => [one.id, one.price])).toEqual([['late', 1600]]);
    expect(roomsOf(combos[0]!.raw)?.map((part) => part.offerId)).toEqual(['late', 'late']);
  });

  it('puts the rooms of one hotel together by each date and nights (stage 10, part 40: combineHotelRooms)', () => {
    const offers = new Map([
      [
        partyKey(TWO),
        [
          stored({ id: 'a5', checkIn: '2026-12-05', price: 1000 }),
          stored({ id: 'a8', checkIn: '2026-12-08', price: 900 }),
        ],
      ],
      [
        partyKey(ONE),
        [
          stored({ id: 'b5', checkIn: '2026-12-05', price: 500, adults: 1 }),
          stored({ id: 'b8', checkIn: '2026-12-08', price: 450, adults: 1 }),
          stored({ id: 'b9', checkIn: '2026-12-09', price: 400, adults: 1 }),
        ],
      ],
    ]);
    const combos = combineHotelRooms([TWO, ONE], offers, { adults: 3, childrenAges: [] }, {});
    expect(combos.map((one) => [one.checkIn, one.price])).toEqual([
      ['2026-12-05', 1500],
      ['2026-12-08', 1350],
    ]);
  });

  it('lists the cheapest first, then the agency’s hotels, then by price — sorted by the sum', () => {
    const combos = [
      stored({ id: '1', hotelKey: 'k1', price: 100 }),
      stored({ id: '2', hotelKey: 'k2', price: 200 }),
      stored({ id: '3', hotelKey: 'k3', price: 300 }),
    ];
    expect(roomsList(combos, 2, new Map([['k3', 'listed']])).map((one) => one.id)).toEqual([
      '1',
      '3',
    ]);
    expect(roomsList(combos, 2, new Map()).map((one) => one.id)).toEqual(['1', '2']);
  });

  it('gives the agency’s hotels every place after the cheapest while there are, advised first first, within their places (stage 10, part 40)', () => {
    const combos = [1, 2, 3, 4, 5, 6].map((at) =>
      stored({ id: String(at), hotelKey: `k${at}`, price: at * 100 }),
    );
    const agency = new Map<string, 'first' | 'listed'>([
      ['k4', 'listed'],
      ['k5', 'listed'],
      ['k6', 'first'],
    ]);
    // Four places: the cheapest, then the agency's three — by the sum in the list.
    expect(roomsList(combos, 4, agency).map((one) => one.id)).toEqual(['1', '4', '5', '6']);
    // Three places: the one advised first before the others.
    expect(roomsList(combos, 3, agency).map((one) => one.id)).toEqual(['1', '4', '6']);
    // One place of the agency (`search.priorityPlaces`): the one advised first, then by price.
    expect(roomsList(combos, 4, agency, 1).map((one) => one.id)).toEqual(['1', '2', '3', '6']);
    // The cheapest of the agency's is the cheapest of all: one place.
    expect(roomsList(combos, 2, new Map([['k1', 'listed']])).map((one) => one.id)).toEqual([
      '1',
      '2',
    ]);
  });

  it('reads no rooms of an offer of one room', () => {
    expect(roomsOf({ tour: 'T' })).toBeUndefined();
    expect(roomsOf({ [ROOMS_RAW_KEY]: [{ offerId: 'x' }] })).toBeUndefined();
    expect(roomsOf(null)).toBeUndefined();
  });

  it('rechecks each room: the sum, a change, nothing known, a room gone', () => {
    const parts = [
      {
        offerId: 'a',
        adults: 2,
        childrenAges: [],
        room: 'S',
        meal: 'AI',
        price: 1000,
        currency: 'USD',
        priceKgs: 87_450,
      },
      {
        offerId: 'a',
        adults: 2,
        childrenAges: [],
        room: 'S',
        meal: 'AI',
        price: 1000,
        currency: 'USD',
        priceKgs: 87_450,
      },
      {
        offerId: 'b',
        adults: 1,
        childrenAges: [],
        room: 'S',
        meal: 'AI',
        price: 500,
        currency: 'USD',
        priceKgs: null,
      },
    ];
    const answer = (offerId: string, extra: Partial<RecheckResponse>): RecheckResponse => ({
      offerId,
      status: 'same',
      price: 1000,
      currency: 'USD',
      newPrice: null,
      newCurrency: null,
      newPriceKgs: null,
      kgsRate: null,
      error: null,
      checkedAt: '2026-11-19T10:00:00.000+00:00',
      ...extra,
    });
    const recheck = (a: Partial<RecheckResponse> | undefined, b: Partial<RecheckResponse>) =>
      roomsRecheck(
        'combo',
        parts,
        new Map([
          ['a', a === undefined ? undefined : answer('a', a)],
          ['b', answer('b', b)],
        ]),
        2500,
        'USD',
      );
    expect(recheck({}, {})).toMatchObject({
      offerId: 'combo',
      status: 'same',
      price: 2500,
      newPrice: 2500,
    });
    expect(recheck({ status: 'changed', newPrice: 1100, newCurrency: 'USD' }, {})).toMatchObject({
      status: 'changed',
      newPrice: 2700,
      newCurrency: 'USD',
    });
    expect(recheck({ status: 'changed', newPrice: 900, newCurrency: 'EUR' }, {})).toMatchObject({
      status: 'changed',
      newCurrency: 'EUR',
    });
    expect(recheck({}, { status: 'unconfirmed' })).toMatchObject({
      status: 'unconfirmed',
      newPrice: null,
    });
    // A room changed, another not confirmed: the sum is not confirmed (as an ordinary lead's price).
    expect(
      recheck({ status: 'changed', newPrice: 1100, newCurrency: 'USD' }, { status: 'unconfirmed' }),
    ).toMatchObject({ status: 'unconfirmed', newPrice: null });
    expect(recheck({}, { status: 'unavailable' })).toMatchObject({ status: 'unavailable' });
    expect(recheck(undefined, {})).toBeUndefined();
  });
});

describe('the rooms of a family with a bed for each child (stage 10, part 42)', () => {
  const FAMILY = { adults: 2, childrenAges: [9] };
  const COMPANY = { adults: 4, childrenAges: [9] };
  const SHARING = { tour: 'T', placement: '2AD+1CHD(6-11.99)Sharing' };
  const EXTRA_BED = { tour: 'T', placement: '2ADL+1 CHD EXB (2-11.99)' };
  const H2 = { hotelKey: 'sup:h2', hotelExternalId: 'h2', hotelName: 'B' };

  it('takes the placement with a bed of the child’s own over a cheaper one where it shares, and keeps it of the room', () => {
    const offers = new Map([
      [
        partyKey(FAMILY),
        [
          stored({ id: 'share', childrenAges: [9], price: 1937, priceKgs: null, raw: SHARING }),
          stored({ id: 'exb', childrenAges: [9], price: 2161, priceKgs: null, raw: EXTRA_BED }),
        ],
      ],
      [partyKey(TWO), [stored({ id: 'two', price: 1504, priceKgs: null })]],
    ]);
    const [combo] = combineRooms([FAMILY, TWO], offers, COMPANY, undefined, {});

    expect(roomsOf(combo!.raw)?.map((part) => [part.offerId, part.placement])).toEqual([
      ['exb', '2ADL+1 CHD EXB (2-11.99)'],
      ['two', undefined],
    ]);
    expect(combo!.price).toBe(3665);
  });

  it('takes the one where the child shares only when the hotel has nothing else, and a date with a bed over a cheaper one without', () => {
    const offers = new Map([
      [
        partyKey(FAMILY),
        [
          stored({ id: 'a-share', childrenAges: [9], price: 1900, priceKgs: null, raw: SHARING }),
          stored({
            id: 'b-share',
            ...H2,
            childrenAges: [9],
            price: 1800,
            priceKgs: null,
            raw: SHARING,
          }),
          stored({
            id: 'b-exb',
            ...H2,
            checkIn: '2026-12-12',
            childrenAges: [9],
            price: 2000,
            priceKgs: null,
            raw: EXTRA_BED,
          }),
        ],
      ],
      [
        partyKey(TWO),
        [
          stored({ id: 'a-two', price: 1500, priceKgs: null }),
          stored({ id: 'b-two', ...H2, price: 1500, priceKgs: null }),
          stored({ id: 'b-two-12', ...H2, checkIn: '2026-12-12', price: 1500, priceKgs: null }),
        ],
      ],
    ]);
    const combos = combineRooms([FAMILY, TWO], offers, COMPANY, undefined, {});

    expect(combos.map((one) => roomsOf(one.raw)?.[0]?.offerId)).toEqual(['a-share', 'b-exb']);
  });

  it('takes the variant where the child shares when only it is within the budget, not nothing', () => {
    const offers = new Map([
      [
        partyKey(FAMILY),
        [
          stored({ id: 'share', childrenAges: [9], price: 900, priceKgs: null, raw: SHARING }),
          stored({ id: 'exb', childrenAges: [9], price: 1300, priceKgs: null, raw: EXTRA_BED }),
        ],
      ],
      [partyKey(TWO), [stored({ id: 'two', price: 800, priceKgs: null })]],
    ]);
    const combos = combineRooms([FAMILY, TWO], offers, COMPANY, { max: 2000, currency: 'USD' }, {});

    expect(combos.map((one) => one.price)).toEqual([1700]);
    expect(roomsOf(combos[0]!.raw)?.[0]?.offerId).toBe('share');
    expect(
      combineRooms([FAMILY, TWO], offers, COMPANY, { max: 2200, currency: 'USD' }, {}).map(
        (one) => roomsOf(one.raw)?.[0]?.offerId,
      ),
    ).toEqual(['exb']);
  });

  it('reads no bed of a child of an age that needs none', () => {
    const offers = new Map([
      [
        partyKey({ adults: 2, childrenAges: [1] }),
        [
          stored({ id: 'share', childrenAges: [1], price: 1000, priceKgs: null, raw: SHARING }),
          stored({ id: 'exb', childrenAges: [1], price: 1100, priceKgs: null, raw: EXTRA_BED }),
        ],
      ],
      [partyKey(TWO), [stored({ id: 'two', price: 1500, priceKgs: null })]],
    ]);
    const [combo] = combineRooms(
      [{ adults: 2, childrenAges: [1] }, TWO],
      offers,
      { adults: 4, childrenAges: [1] },
      undefined,
      {},
    );

    expect(roomsOf(combo!.raw)?.[0]?.offerId).toBe('share');
  });
});

describe('the rooms of two tours put together on request (stage 10, part 35b)', () => {
  it('puts no rooms of two tours together, unless asked: then the sum of the cheapest', () => {
    const offersOf = new Map([
      [
        partyKey(TWO),
        [
          stored({
            id: 'a',
            raw: { tour: 'Санья из Алматы (BLOCK)' },
            price: 2502.16,
            priceKgs: null,
          }),
        ],
      ],
      [
        partyKey(ONE),
        [
          stored({
            id: 'b',
            raw: { tour: 'Санья из Алматы + Лечение (BLOCK)' },
            adults: 1,
            price: 4003.19,
            priceKgs: null,
          }),
        ],
      ],
    ]);
    const party = { adults: 3, childrenAges: [] };
    expect(combineRooms([TWO, ONE], offersOf, party, undefined, {})).toEqual([]);
    const [apart] = combineRooms([TWO, ONE], offersOf, party, undefined, {}, false);
    expect(apart).toMatchObject({ id: 'a', price: 6505.35, adults: 3 });
    expect(roomsOf(apart!.raw)!.map((room) => room.offerId)).toEqual(['a', 'b']);
  });
});
