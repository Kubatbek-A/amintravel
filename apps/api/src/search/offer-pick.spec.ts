import { describe, expect, it } from 'vitest';
import { type PickCandidate, pickOffers } from './offer-pick.js';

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
const OPTIONS = { limit: 5, party: 2, starsAsked: [4, 5], mealAsked: false };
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

  it('lists the family room of a party of four', () => {
    const offers = [
      ...Array.from({ length: 8 }, (_, at) => offer(`H${at + 1}`, 1_000 + at * 10)),
      offer('Mangrove', 1_300, { room: 'Three Bed Family Room' }),
    ];

    const picked = pickOffers(offers, { ...OPTIONS, party: 4 });

    expect(picked).toHaveLength(5);
    expect(picked.find((one) => one.why === 'family_room')?.offer.room).toBe(
      'Three Bed Family Room',
    );
    // A party of two gets no family room for it.
    expect(hotelsOf(pickOffers(offers, OPTIONS))).not.toContain('Mangrove');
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

  it('counts a hotel of the agency among the cheapest in its 4 places', () => {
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
      ['A', 'cheapest'],
      ['B', 'cheapest'],
      ['C', 'more'],
      ['F', 'agency_pick'],
      ['G', 'agency_pick'],
      ['H', 'agency_pick'],
      ['I', 'more'],
      ['J', 'more'],
    ]);
  });

  it('gives a short list as many as half its places: 5 — 2, 3 — 1, 1 — none', () => {
    expect(whys(pickOffers(ELEVEN(), { ...EIGHT, limit: 5 }))).toEqual([
      ['C1', 'cheapest'],
      ['C2', 'cheapest'],
      ['R1', 'top_rated'],
      ['F2', 'agency_pick'],
      ['F1', 'agency_pick'],
    ]);
    expect(whys(pickOffers(ELEVEN(), { ...EIGHT, limit: 3 }))).toEqual([
      ['C1', 'cheapest'],
      ['R1', 'top_rated'],
      ['F2', 'agency_pick'],
    ]);
    expect(whys(pickOffers(ELEVEN(), { ...EIGHT, limit: 1 }))).toEqual([['C1', 'cheapest']]);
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

  it('keeps the place of a package on a block, and of a family room, once the agency hotels take theirs', () => {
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
    expect(whys(pickOffers(family, { ...EIGHT, party: 4 }))).toEqual([
      ['C1', 'cheapest'],
      ['C2', 'cheapest'],
      ['F1', 'agency_pick'],
      ['F2', 'agency_pick'],
      ['F3', 'agency_pick'],
      ['F4', 'agency_pick'],
      ['BL', 'block'],
      ['FAM', 'family_room'],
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
});
