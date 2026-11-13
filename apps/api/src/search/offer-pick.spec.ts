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
