import { describe, expect, it } from 'vitest';
import {
  byBeachLine,
  cheaperBesides,
  cheapestAllowed,
  listableOffers,
  type PickCandidate,
  pickCandidates,
  pickOffers,
} from './offer-pick.js';

let made = 0;
/** An offer of hotel `hotel` at `price`: a standard room, all inclusive, 5★, no rating. */
const offer = (hotel: string, price: number, extra: Partial<PickCandidate> = {}): PickCandidate => {
  made += 1;
  return {
    id: `offer-${made}`,
    hotel,
    room: 'Standard Room',
    meal: 'AI',
    stars: 5,
    price,
    rated: false,
    block: false,
    ...extra,
  };
};
const OPTIONS = { limit: 5, starsAsked: [4, 5], mealAsked: false };
/**
 * A party of four as the options gave it before stage 10, part 65 (`party`): the size of the party
 * is no longer read — no place of a family room (the owner, 2026-12-08).
 */
const FOUR = { party: 4 };
const hotelsOf = (picked: ReturnType<typeof pickOffers>) => picked.map((one) => one.offer.hotel);

describe('the offers the AI lists (stage 9, part 3)', () => {
  it('lists the two cheapest hotels when they have no rating, among 20 hotels', () => {
    const offers = Array.from({ length: 20 }, (_, at) =>
      offer(`H${at + 1}`, 1_000 + at * 50, { rated: at >= 10 }),
    );

    const picked = pickOffers(offers, OPTIONS);

    expect(picked).toHaveLength(5);
    expect(picked.slice(0, 2).map((one) => [one.offer.hotel, one.why])).toEqual([
      ['H1', 'cheapest'],
      ['H2', 'cheapest'],
    ]);
    expect(picked.filter((one) => one.why === 'top_rated').map((one) => one.offer.hotel)).toEqual([
      'H11',
      'H12',
    ]);
    // The customer gets the list by price.
    const prices = picked.map((one) => one.offer.price);
    expect(prices).toEqual([...prices].sort((a, b) => a - b));
  });

  it('gives one offer of a hotel: its cheapest room that is not put back', () => {
    const picked = pickOffers(
      [
        offer('A', 900, { room: 'Standard NO WINDOW' }),
        offer('A', 950, { room: 'Standard Room' }),
        offer('A', 1_200, { room: 'Deluxe' }),
        offer('B', 1_000),
      ],
      OPTIONS,
    );

    expect(picked.map((one) => [one.offer.hotel, one.offer.room])).toEqual([
      ['A', 'Standard Room'],
      ['B', 'Standard Room'],
    ]);
  });

  it('lists no family room of a party of four over the cheaper hotels (stage 10, part 65)', () => {
    const offers = [
      ...Array.from({ length: 8 }, (_, at) => offer(`H${at + 1}`, 1_000 + at * 10)),
      offer('Mangrove', 1_300, { room: 'Three Bed Family Room' }),
    ];
    const four = { ...OPTIONS, ...FOUR };

    const picked = pickOffers(offers, four);

    // The owner, 2026-12-08: «надо выбирать самый дешевый из подходящих номеров» — the rule of a
    // family room of 2026-11-17 is cancelled.
    expect(picked).toHaveLength(5);
    expect(hotelsOf(picked)).toEqual(['H1', 'H2', 'H3', 'H4', 'H5']);
    expect(hotelsOf(picked)).not.toContain('Mangrove');
  });

  it('puts a room without a window last: not listed when six others are, listed when three are and five places', () => {
    const window = offer('Frutta', 500, { room: 'ROOM NO WINDOW' });
    const six = Array.from({ length: 6 }, (_, at) => offer(`H${at + 1}`, 1_000 + at * 10));

    expect(hotelsOf(pickOffers([window, ...six], OPTIONS))).not.toContain('Frutta');
    const picked = pickOffers([window, ...six.slice(0, 3)], OPTIONS);
    expect(hotelsOf(picked)).toEqual(['Frutta', 'H1', 'H2', 'H3']);
    expect(picked[0]!.why).toBe('more');
  });

  it('puts room only last when a meal costs at most 10 % more, and stars below those asked', () => {
    const offers = [
      offer('RoomOnly', 1_000, { meal: 'RO' }),
      offer('Three', 1_010, { stars: 3 }),
      offer('Meal', 1_080, { meal: 'BB' }),
      offer('Other', 1_500),
    ];

    expect(hotelsOf(pickOffers(offers, { ...OPTIONS, limit: 2 }))).toEqual(['Meal', 'Other']);
    // The customer named the meal: room only is what was asked.
    expect(hotelsOf(pickOffers(offers, { ...OPTIONS, limit: 2, mealAsked: true }))).toEqual([
      'RoomOnly',
      'Meal',
    ]);
    // No stars asked: none is below them.
    expect(hotelsOf(pickOffers(offers, { ...OPTIONS, limit: 2, starsAsked: [] }))).toEqual([
      'Three',
      'Meal',
    ]);
  });

  it('lists by price when no hotel has a rating', () => {
    const offers = [offer('C', 1_300), offer('A', 1_100), offer('B', 1_200), offer('D', 1_400)];

    const picked = pickOffers(offers, { ...OPTIONS, limit: 3 });

    expect(picked.map((one) => [one.offer.hotel, one.why])).toEqual([
      ['A', 'cheapest'],
      ['B', 'more'],
      ['C', 'more'],
    ]);
  });

  it('with three places lists one cheapest, one rated and one package on a block', () => {
    const offers = [
      offer('Cheap', 900),
      offer('Cheap2', 950),
      offer('Rated', 1_400, { rated: true }),
      offer('Rated2', 1_450, { rated: true }),
      offer('Block', 1_600, { block: true }),
    ];

    const picked = pickOffers(offers, { ...OPTIONS, limit: 3 });

    expect(picked.map((one) => [one.offer.hotel, one.why])).toEqual([
      ['Cheap', 'cheapest'],
      ['Rated', 'top_rated'],
      ['Block', 'block'],
    ]);
  });

  it('lists nothing of nothing, and every hotel when there are fewer than places', () => {
    expect(pickOffers([], OPTIONS)).toEqual([]);
    expect(hotelsOf(pickOffers([offer('A', 1), offer('B', 2)], OPTIONS))).toEqual(['A', 'B']);
  });
});

describe('the places of the agency hotels (stage 10, part 1)', () => {
  const whys = (picked: ReturnType<typeof pickOffers>) =>
    picked.map((one) => [one.offer.hotel, one.why]);
  /** Two cheap hotels, one more, three rated, two advised first, three in the list. */
  const ELEVEN = () => [
    offer('C1', 1_000),
    offer('C2', 1_010),
    offer('M1', 1_050),
    offer('R1', 1_100, { rated: true }),
    offer('R2', 1_110, { rated: true }),
    offer('R3', 1_120, { rated: true }),
    offer('L2', 1_200, { agency: 'listed' }),
    offer('L1', 1_300, { agency: 'listed' }),
    offer('F2', 1_400, { agency: 'first' }),
    offer('F1', 1_500, { agency: 'first' }),
    offer('L3', 1_600, { agency: 'listed' }),
  ];
  const EIGHT = { ...OPTIONS, limit: 8, agencyPlaces: 4 };

  it('gives them 4 of 8 places after the two cheapest: those advised first, then the others, by price', () => {
    expect(whys(pickOffers(ELEVEN(), EIGHT))).toEqual([
      ['C1', 'cheapest'],
      ['C2', 'cheapest'],
      ['R1', 'top_rated'],
      ['R2', 'top_rated'],
      ['L2', 'agency_pick'],
      ['L1', 'agency_pick'],
      ['F2', 'agency_pick'],
      ['F1', 'agency_pick'],
    ]);
  });

  it('gives a hotel of the agency among the cheapest an agency place, the two cheapest of the rest keep theirs (stage 10, part 2)', () => {
    const offers = [
      offer('A', 900, { agency: 'first' }),
      offer('B', 1_000),
      offer('C', 1_100),
      offer('F', 2_000, { agency: 'first' }),
      offer('G', 2_100, { agency: 'first' }),
      offer('H', 2_200, { agency: 'listed' }),
      offer('I', 2_300, { agency: 'listed' }),
      offer('J', 2_400),
    ];

    expect(whys(pickOffers(offers, EIGHT))).toEqual([
      ['A', 'agency_pick'],
      ['B', 'cheapest'],
      ['C', 'cheapest'],
      ['F', 'agency_pick'],
      ['G', 'agency_pick'],
      ['H', 'agency_pick'],
      ['I', 'more'],
      ['J', 'more'],
    ]);
  });

  it('gives them as many places as the setting, of a short list too: no half of it (stage 10, part 2)', () => {
    expect(whys(pickOffers(ELEVEN(), { ...EIGHT, limit: 5 }))).toEqual([
      ['C1', 'cheapest'],
      ['L2', 'agency_pick'],
      ['L1', 'agency_pick'],
      ['F2', 'agency_pick'],
      ['F1', 'agency_pick'],
    ]);
    expect(whys(pickOffers(ELEVEN(), { ...EIGHT, limit: 3 }))).toEqual([
      ['L2', 'agency_pick'],
      ['F2', 'agency_pick'],
      ['F1', 'agency_pick'],
    ]);
    expect(whys(pickOffers(ELEVEN(), { ...EIGHT, limit: 1 }))).toEqual([['F2', 'agency_pick']]);
    // The setting is the most they get: two of five places.
    expect(whys(pickOffers(ELEVEN(), { ...EIGHT, limit: 5, agencyPlaces: 2 }))).toEqual([
      ['C1', 'cheapest'],
      ['C2', 'cheapest'],
      ['R1', 'top_rated'],
      ['F2', 'agency_pick'],
      ['F1', 'agency_pick'],
    ]);
  });

  it('gives them nothing when the setting is 0: the list of before', () => {
    const plain = ELEVEN().map((one) => ({ ...one, agency: null }));

    expect(whys(pickOffers(ELEVEN(), { ...EIGHT, agencyPlaces: 0 }))).toEqual(
      whys(pickOffers(plain, { ...OPTIONS, limit: 8 })),
    );
    expect(whys(pickOffers(ELEVEN(), { ...OPTIONS, limit: 8 }))).toEqual(
      whys(pickOffers(plain, { ...OPTIONS, limit: 8 })),
    );
  });

  it('keeps the place of a package on a block once the agency hotels take theirs, none of a family room (stage 10, part 65)', () => {
    const offers = [
      offer('C1', 1_000),
      offer('C2', 1_010),
      offer('M', 1_050),
      offer('R1', 1_100, { rated: true }),
      offer('R2', 1_110, { rated: true }),
      offer('F1', 1_500, { agency: 'first' }),
      offer('F2', 1_510, { agency: 'first' }),
      offer('F3', 1_520, { agency: 'first' }),
      offer('F4', 1_530, { agency: 'first' }),
      offer('BL', 1_700, { block: true }),
    ];

    expect(whys(pickOffers(offers, EIGHT))).toEqual([
      ['C1', 'cheapest'],
      ['C2', 'cheapest'],
      ['R1', 'top_rated'],
      ['F1', 'agency_pick'],
      ['F2', 'agency_pick'],
      ['F3', 'agency_pick'],
      ['F4', 'agency_pick'],
      ['BL', 'block'],
    ]);
    const family = [...offers, offer('FAM', 1_800, { room: 'Family Room' })];
    const four = { ...EIGHT, ...FOUR };
    expect(whys(pickOffers(family, four))).toEqual([
      ['C1', 'cheapest'],
      ['C2', 'cheapest'],
      ['R1', 'top_rated'],
      ['F1', 'agency_pick'],
      ['F2', 'agency_pick'],
      ['F3', 'agency_pick'],
      ['F4', 'agency_pick'],
      ['BL', 'block'],
    ]);
  });

  it('puts a hotel advised last at the end: listed only when the list is short otherwise', () => {
    const offers = [
      offer('Old', 800, { agency: 'last' }),
      offer('B', 1_000),
      offer('C', 1_100),
      offer('D', 1_200),
    ];

    expect(whys(pickOffers(offers, { ...EIGHT, limit: 3 }))).toEqual([
      ['B', 'cheapest'],
      ['C', 'more'],
      ['D', 'more'],
    ]);
    expect(whys(pickOffers(offers, { ...EIGHT, limit: 5 }))).toEqual([
      ['Old', 'more'],
      ['B', 'cheapest'],
      ['C', 'cheapest'],
      ['D', 'more'],
    ]);
  });

  it('leaves out a hotel for adults only when a child of the party is younger, whatever the setting', () => {
    const offers = [offer('Adults', 900, { agency: 'first', adultsFrom: 18 }), offer('B', 1_000)];

    expect(hotelsOf(pickOffers(offers, { ...EIGHT, childrenAges: [5, 12] }))).toEqual(['B']);
    expect(hotelsOf(pickOffers(offers, { ...EIGHT, agencyPlaces: 0, childrenAges: [17] }))).toEqual(
      ['B'],
    );
    expect(hotelsOf(pickOffers(offers, { ...EIGHT, childrenAges: [] }))).toEqual(['Adults', 'B']);
    const sixteen = [offer('Sunprime', 900, { adultsFrom: 16 }), offer('B', 1_000)];
    expect(hotelsOf(pickOffers(sixteen, { ...EIGHT, childrenAges: [16] }))).toEqual([
      'Sunprime',
      'B',
    ]);
    expect(pickOffers([offers[0]!], { ...EIGHT, childrenAges: [3] })).toEqual([]);
  });

  it('gives them every place when there are as many: five of five, those advised first, by price (stage 10, part 2)', () => {
    const offers = [
      offer('C1', 1_000),
      offer('C2', 1_010),
      offer('L1', 2_000, { agency: 'listed' }),
      offer('F1', 2_529, { agency: 'first' }),
      offer('F2', 2_866, { agency: 'first' }),
      offer('F3', 2_925, { agency: 'first' }),
      offer('F4', 2_970, { agency: 'first' }),
      offer('F5', 3_198, { agency: 'first' }),
      offer('F6', 3_255, { agency: 'first' }),
    ];

    expect(whys(pickOffers(offers, { ...OPTIONS, agencyPlaces: 20 }))).toEqual([
      ['F1', 'agency_pick'],
      ['F2', 'agency_pick'],
      ['F3', 'agency_pick'],
      ['F4', 'agency_pick'],
      ['F5', 'agency_pick'],
    ]);
    // Fewer of them than places: the cheapest take the places left, then the rest by the rules.
    expect(whys(pickOffers(offers.slice(0, 4), { ...OPTIONS, agencyPlaces: 20 }))).toEqual([
      ['C1', 'cheapest'],
      ['C2', 'cheapest'],
      ['L1', 'agency_pick'],
      ['F1', 'agency_pick'],
    ]);
  });

  it('keeps the place of the package on a block among the places they leave, none when they take every place, and none of a family room (stage 10, part 65)', () => {
    const offers = [
      offer('C1', 1_000),
      offer('BL', 1_100, { block: true }),
      offer('FAM', 1_200, { room: 'Family Room' }),
      offer('F1', 2_000, { agency: 'first' }),
      offer('F2', 2_100, { agency: 'first' }),
      offer('F3', 2_200, { agency: 'first' }),
    ];
    const family = { ...OPTIONS, ...FOUR, agencyPlaces: 20 };

    expect(whys(pickOffers(offers, { ...family, limit: 3 }))).toEqual([
      ['F1', 'agency_pick'],
      ['F2', 'agency_pick'],
      ['F3', 'agency_pick'],
    ]);
    expect(whys(pickOffers(offers, family))).toEqual([
      ['C1', 'cheapest'],
      ['BL', 'block'],
      ['F1', 'agency_pick'],
      ['F2', 'agency_pick'],
      ['F3', 'agency_pick'],
    ]);
  });
});

describe('the cheapest offer a list could have (stage 10, part 3: the price before the New Year)', () => {
  it('leaves out a hotel for adults only for a younger child and an offer put back', () => {
    const offers = [
      offer('Window', 700, { room: 'Standard NO WINDOW' }),
      offer('Adults', 750, { adultsFrom: 18 }),
      offer('Plain', 800),
      offer('Dear', 900),
    ];
    expect(cheapestAllowed(offers, { ...OPTIONS, childrenAges: [6] })?.hotel).toBe('Plain');
    expect(cheapestAllowed(offers, OPTIONS)?.hotel).toBe('Adults');
    expect(cheapestAllowed([], OPTIONS)).toBeUndefined();
  });
});

describe('the offers a list could have, for the price «от» of a direction (stage 10, part 3)', () => {
  const OWN = { ...OPTIONS, childrenAges: [6] };
  it('leaves out a hotel for adults only for a younger child and the offers put back, while others are left', () => {
    const offers = [
      offer('Window', 700, { room: 'Standard NO WINDOW' }),
      offer('Adults', 750, { adultsFrom: 18 }),
      offer('Plain', 800),
      offer('Dear', 900),
    ];
    expect(listableOffers(offers, OWN).map((one) => one.hotel)).toEqual(['Plain', 'Dear']);
    expect(listableOffers(offers, OPTIONS).map((one) => one.hotel)).toEqual([
      'Adults',
      'Plain',
      'Dear',
    ]);
  });

  it('gives the offers put back when no other is left, and every offer when none is allowed', () => {
    const back = [
      offer('Window', 700, { room: 'Standard NO WINDOW' }),
      offer('Last', 750, { agency: 'last' }),
    ];
    expect(listableOffers(back, OWN)).toEqual(back);
    const adults = [offer('Adults', 750, { adultsFrom: 18 })];
    expect(listableOffers(adults, OWN)).toEqual(adults);
    expect(listableOffers([], OWN)).toEqual([]);
  });
});

describe('the cheapest offer beside a list of the agency hotels only (stage 10, part 2)', () => {
  const AGENCY = [offer('F1', 2_529, { agency: 'first' }), offer('F2', 2_866, { agency: 'first' })];
  const ALL = { ...OPTIONS, limit: 2, agencyPlaces: 20 };

  it('gives the cheapest offer the list could have had, of a hotel not in it', () => {
    const offers = [
      offer('Window', 900, { room: 'Standard NO WINDOW' }),
      offer('Adults', 950, { adultsFrom: 18 }),
      offer('Cheap', 1_435),
      offer('Other', 1_619),
      ...AGENCY,
    ];
    const options = { ...ALL, childrenAges: [6] };
    const list = pickOffers(offers, options);

    expect(hotelsOf(list)).toEqual(['F1', 'F2']);
    expect(cheaperBesides(offers, options, list)?.hotel).toBe('Cheap');
  });

  it('gives none when the list has a place of another reason, or nothing is cheaper', () => {
    const offers = [offer('Cheap', 1_435), ...AGENCY];
    const three = pickOffers(offers, { ...ALL, limit: 3 });
    expect(three.map((one) => one.why)).toContain('cheapest');
    expect(cheaperBesides(offers, ALL, three)).toBeUndefined();
    const dear = [offer('Dear', 3_000), ...AGENCY];
    expect(cheaperBesides(dear, ALL, pickOffers(dear, ALL))).toBeUndefined();
    expect(cheaperBesides([], ALL, [])).toBeUndefined();
  });
});

describe('the line of the beach of the agency hotels (stage 10, part 7)', () => {
  const whys = (picked: ReturnType<typeof pickOffers>) =>
    picked.map((one) => [one.offer.hotel, one.why]);
  /** As ELEVEN of stage 10, part 1: five hotels of the agency for four places of eight. */
  const ELEVEN = (lines: Readonly<Record<string, number | null>> = {}) =>
    [
      offer('C1', 1_000),
      offer('C2', 1_010),
      offer('M1', 1_050),
      offer('R1', 1_100, { rated: true }),
      offer('R2', 1_110, { rated: true }),
      offer('R3', 1_120, { rated: true }),
      offer('L2', 1_200, { agency: 'listed' }),
      offer('L1', 1_300, { agency: 'listed' }),
      offer('F2', 1_400, { agency: 'first' }),
      offer('F1', 1_500, { agency: 'first' }),
      offer('L3', 1_600, { agency: 'listed' }),
    ].map((one) => (one.hotel in lines ? { ...one, beachLine: lines[one.hotel] } : one));
  const EIGHT = { ...OPTIONS, limit: 8, agencyPlaces: 4 };

  it('gives the place to the hotel closer to the beach, the unknown after the known; the list by price as ever', () => {
    expect(whys(pickOffers(ELEVEN({ L3: 1, L1: 3 }), EIGHT))).toEqual([
      ['C1', 'cheapest'],
      ['C2', 'cheapest'],
      ['R1', 'top_rated'],
      ['R2', 'top_rated'],
      ['L1', 'agency_pick'],
      ['F2', 'agency_pick'],
      ['F1', 'agency_pick'],
      ['L3', 'agency_pick'],
    ]);
  });

  it('keeps the mark first: a hotel advised first before one of the first line without it', () => {
    const picked = hotelsOf(pickOffers(ELEVEN({ L3: 1 }), { ...EIGHT, agencyPlaces: 2 }));

    expect(picked).toEqual(expect.arrayContaining(['F1', 'F2']));
    expect(picked).not.toContain('L3');
  });

  it('changes nothing while no line is known, nor where every hotel of the agency has a place', () => {
    const none = { C1: null, L2: null, L1: null, F2: null, F1: null, L3: null };
    expect(whys(pickOffers(ELEVEN(none), EIGHT))).toEqual(whys(pickOffers(ELEVEN(), EIGHT)));
    const lines = { L3: 1, L1: 3, F1: 2 };
    for (const options of [
      { ...EIGHT, agencyPlaces: 8 },
      { ...EIGHT, agencyPlaces: 0 },
    ]) {
      expect(whys(pickOffers(ELEVEN(lines), options))).toEqual(whys(pickOffers(ELEVEN(), options)));
    }
    const candidates = (lines: Readonly<Record<string, number | null>>) =>
      pickCandidates(ELEVEN(lines), EIGHT, 10).candidates.map((one) => [
        one.offer.hotel,
        one.why,
        one.required,
        one.putBack,
      ]);
    expect(candidates(none)).toEqual(candidates({}));
  });

  it('sorts by the line, the unknown last, the order given within a line', () => {
    const lined = (hotel: string, beachLine?: number | null) =>
      beachLine === undefined ? { hotel } : { hotel, beachLine };
    expect(
      byBeachLine([lined('a'), lined('b', 2), lined('c', null), lined('d', 1), lined('e', 2)]).map(
        (one) => one.hotel,
      ),
    ).toEqual(['d', 'b', 'e', 'a', 'c']);
  });
});
