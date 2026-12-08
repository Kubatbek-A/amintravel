import { describe, expect, it } from 'vitest';
import {
  levelCounts,
  levelPlaces,
  type PickCandidate,
  pickCandidates,
  type PickOptions,
  pickOffers,
  priceLevelsOf,
  refuseChoice,
} from './offer-pick.js';

/*
 * The list without a budget (stage 10, part 19; the agency's task 3; the owner, 2026-11-20: «1
 * бюджетный, 2 средних и 2 выше среднего… если про бюджет не сказано»).
 */

/** The one offer of a hotel of the tests, by its name and price: 4★, all inclusive. */
const offer = (hotel: string, price: number, more: Partial<PickCandidate> = {}): PickCandidate => ({
  id: `id-${hotel}`,
  hotel,
  room: 'Standard',
  meal: 'AI',
  stars: 4,
  price,
  rated: false,
  block: false,
  ...more,
});
const LEVELS: PickOptions = { limit: 5, starsAsked: [], mealAsked: false, levels: true };
/** The hotel, its level and why, by price. */
const listOf = (picked: readonly { offer: PickCandidate; why: string; level?: string }[]) =>
  picked.map((one) => [one.offer.hotel, one.level, one.why]);

describe('the levels of price of a list without a budget (stage 10, part 19)', () => {
  it('gives each level its places: one budget a five, the rest halved, the odd one to the middle', () => {
    expect([1, 2, 3, 4, 5, 6, 8, 10].map((limit) => levelPlaces(limit))).toEqual([
      { budget: 1, middle: 0, upper: 0 },
      { budget: 1, middle: 1, upper: 0 },
      { budget: 1, middle: 1, upper: 1 },
      { budget: 1, middle: 2, upper: 1 },
      { budget: 1, middle: 2, upper: 2 },
      { budget: 1, middle: 3, upper: 2 },
      { budget: 2, middle: 3, upper: 3 },
      { budget: 2, middle: 4, upper: 4 },
    ]);
    expect(levelPlaces(0)).toEqual({ budget: 0, middle: 0, upper: 0 });
  });

  it('splits the hotels by thirds of their prices', () => {
    const tally = (count: number) =>
      levelCounts([
        ...priceLevelsOf(
          Array.from({ length: count }, (_, at) => offer(`H${at + 1}`, 100 + at)),
        ).values(),
      ]);

    expect(tally(30)).toEqual({ budget: 10, middle: 10, upper: 10 });
    expect(tally(6)).toEqual({ budget: 2, middle: 2, upper: 2 });
    expect(tally(8)).toEqual({ budget: 3, middle: 3, upper: 2 });
    expect(tally(4)).toEqual({ budget: 2, middle: 1, upper: 1 });
    expect(tally(2)).toEqual({ budget: 1, middle: 1 });
    // By price, whatever the order given.
    expect([...priceLevelsOf([offer('C', 300), offer('A', 100), offer('B', 200)])]).toEqual([
      ['A', 'budget'],
      ['B', 'middle'],
      ['C', 'upper'],
    ]);
    expect(levelCounts([undefined])).toBeUndefined();
  });

  it('lists of 30 hotels the cheapest, two of the middle third and two of the upper, the rated first', () => {
    const hotels = Array.from({ length: 30 }, (_, at) =>
      offer(`H${at + 1}`, 1_000 + at * 50, { rated: [15, 25, 26].includes(at + 1) }),
    );

    expect(listOf(pickOffers(hotels, LEVELS))).toEqual([
      ['H1', 'budget', 'cheapest'],
      ['H11', 'middle', 'more'],
      ['H15', 'middle', 'top_rated'],
      ['H25', 'upper', 'top_rated'],
      ['H26', 'upper', 'top_rated'],
    ]);
    // Without the levels — the list of before: the two cheapest first, no level.
    expect(listOf(pickOffers(hotels, { ...LEVELS, levels: false })).slice(0, 2)).toEqual([
      ['H1', undefined, 'cheapest'],
      ['H2', undefined, 'cheapest'],
    ]);
  });

  it('lists of 6 hotels one of each pair but the second cheapest, of 3 hotels each once', () => {
    const hotels = 'ABCDEF'.split('').map((name, at) => offer(name, 100 + at * 10));

    expect(listOf(pickOffers(hotels, LEVELS))).toEqual([
      ['A', 'budget', 'cheapest'],
      ['C', 'middle', 'more'],
      ['D', 'middle', 'more'],
      ['E', 'upper', 'more'],
      ['F', 'upper', 'more'],
    ]);
    expect(listOf(pickOffers(hotels.slice(0, 3), LEVELS))).toEqual([
      ['A', 'budget', 'cheapest'],
      ['B', 'middle', 'more'],
      ['C', 'upper', 'more'],
    ]);
  });

  it('takes every hotel of the agency that fits, the levels they lack from the others, each level of the whole search (the owner, 2026-11-19, point 7; the final review)', () => {
    const hotels = [
      ...Array.from({ length: 9 }, (_, at) => offer(`O${at + 1}`, 1_000 + at * 100)),
      offer('X1', 1_500, { agency: 'listed' }),
      offer('X2', 1_800, { agency: 'first' }),
      offer('X3', 2_600, { agency: 'listed' }),
    ];

    // Twelve hotels by thirds: O1–O4 budget; O5, O6, X1, O7 middle; O8, O9, X2, X3 upper.
    expect(listOf(pickOffers(hotels, { ...LEVELS, agencyPlaces: 20 }))).toEqual([
      ['O1', 'budget', 'cheapest'],
      ['O5', 'middle', 'more'],
      ['X1', 'middle', 'agency_pick'],
      ['X2', 'upper', 'agency_pick'],
      ['X3', 'upper', 'agency_pick'],
    ]);
  });

  it('keeps the cheapest of the search when two dear hotels of the agency fit: their level of the whole search, not among themselves (the final review)', () => {
    const hotels = [
      ...Array.from({ length: 30 }, (_, at) => offer(`o${at}`, 1_000 + at * 100)),
      offer('A1', 3_500, { agency: 'listed' }),
      offer('A2', 4_200, { agency: 'listed' }),
    ];

    // 32 hotels: o0–o10 budget, o11–o21 middle, the rest (A1, A2 too) upper.
    expect(listOf(pickOffers(hotels, { ...LEVELS, agencyPlaces: 20 }))).toEqual([
      ['o0', 'budget', 'cheapest'],
      ['o11', 'middle', 'more'],
      ['o12', 'middle', 'more'],
      ['A1', 'upper', 'agency_pick'],
      ['A2', 'upper', 'agency_pick'],
    ]);
  });

  it('takes five cheap hotels of the agency every one, each budget of the whole search (the owner: «давай все 5»)', () => {
    const hotels = [
      ...Array.from({ length: 10 }, (_, at) => offer(`O${at + 1}`, 1_000 + at * 100)),
      ...Array.from({ length: 5 }, (_, at) =>
        offer(`A${at + 1}`, 500 + at * 10, { agency: 'listed' }),
      ),
    ];

    expect(listOf(pickOffers(hotels, { ...LEVELS, agencyPlaces: 20 }))).toEqual([
      ['A1', 'budget', 'agency_pick'],
      ['A2', 'budget', 'agency_pick'],
      ['A3', 'budget', 'agency_pick'],
      ['A4', 'budget', 'agency_pick'],
      ['A5', 'budget', 'agency_pick'],
    ]);
  });

  it('gives the free places of a level the agency overfills to the levels short, the budget first', () => {
    const hotels = [
      ...Array.from({ length: 9 }, (_, at) => offer(`O${at + 1}`, 1_000 + at * 100)),
      ...Array.from({ length: 3 }, (_, at) =>
        offer(`A${at + 1}`, 5_000 + at * 100, { agency: 'listed' }),
      ),
    ];

    // Three upper hotels of the agency in two upper places: one budget, one middle.
    expect(listOf(pickOffers(hotels, { ...LEVELS, agencyPlaces: 20 }))).toEqual([
      ['O1', 'budget', 'cheapest'],
      ['O5', 'middle', 'more'],
      ['A1', 'upper', 'agency_pick'],
      ['A2', 'upper', 'agency_pick'],
      ['A3', 'upper', 'agency_pick'],
    ]);
  });

  it('requires as cheapest the cheapest of the search, never a middle hotel (the final review)', () => {
    const dear = [
      ...Array.from({ length: 30 }, (_, at) => offer(`o${at}`, 1_000 + at * 100)),
      offer('A1', 3_500, { agency: 'listed' }),
      offer('A2', 4_200, { agency: 'listed' }),
    ];
    const required = (offers: PickCandidate[]) =>
      Object.fromEntries(
        pickCandidates(offers, { ...LEVELS, agencyPlaces: 20 }, 8)
          .candidates.filter((one) => one.required !== null)
          .map((one) => [one.offer.hotel, [one.required, one.level]]),
      );

    expect(required(dear)).toEqual({
      o0: ['cheapest', 'budget'],
      A1: ['agency_pick', 'upper'],
      A2: ['agency_pick', 'upper'],
    });
    // The budget place is the agency's: no hotel of another level is required as the cheapest.
    const cheapAgency = dear.map((one) => (one.hotel === 'A1' ? { ...one, price: 1_050 } : one));
    expect(required(cheapAgency)).toEqual({
      A1: ['agency_pick', 'budget'],
      A2: ['agency_pick', 'upper'],
    });
  });

  it('keeps no place of a family room of a party of four: the list of the levels as of any party (stage 10, part 65)', () => {
    const hotels = [
      ...'ABCDEF'.split('').map((name, at) => offer(name, 100 + at * 10)),
      { ...offer('E', 160, { room: 'Family Room' }), id: 'id-E-family' },
    ];
    // A party of four as the options gave it before stage 10, part 65 (`party`): not read now.
    const four = { ...LEVELS, party: 4 };

    const picked = pickOffers(hotels, four);

    // The owner, 2026-12-08: «надо выбирать самый дешевый из подходящих номеров».
    expect(listOf(picked)).toEqual(listOf(pickOffers(hotels, LEVELS)));
    expect(picked.map((one) => one.offer.id)).not.toContain('id-E-family');
  });

  it('gives the model candidates of every level, each with its level, and refuses a choice without a level of the code’s list', () => {
    const hotels = 'ABCDEFGHIJKL'.split('').map((name, at) => offer(name, 100 + at * 10));

    const { list, candidates } = pickCandidates(hotels, LEVELS, 8);

    expect(listOf(list)).toEqual([
      ['A', 'budget', 'cheapest'],
      ['E', 'middle', 'more'],
      ['F', 'middle', 'more'],
      ['I', 'upper', 'more'],
      ['J', 'upper', 'more'],
    ]);
    expect(candidates.map((one) => [one.offer.hotel, one.level])).toEqual([
      ['A', 'budget'],
      ['B', 'budget'],
      ['E', 'middle'],
      ['F', 'middle'],
      ['G', 'middle'],
      ['I', 'upper'],
      ['J', 'upper'],
      ['K', 'upper'],
    ]);
    const needed = levelCounts(list.map((one) => one.level));
    expect(needed).toEqual({ budget: 1, middle: 2, upper: 2 });
    const ids = (names: string) => names.split('').map((name) => `id-${name}`);
    expect(refuseChoice(ids('ABEFG'), candidates, 5, needed)).toBe('levels');
    // How many of each, the customer's words decide: each level once is enough.
    expect(refuseChoice(ids('ABEIJ'), candidates, 5, needed)).toBeNull();
    expect(refuseChoice(ids('AEGIK'), candidates, 5, needed)).toBeNull();
    // Without the levels of the list — not checked.
    expect(refuseChoice(ids('ABEFG'), candidates, 5)).toBeNull();
    // A level the customer's words leave out (the final review): every candidate of it put back or
    // flying in the deep of the night — the choice is taken.
    const excused = candidates.map((one) =>
      one.level === 'upper'
        ? {
            ...one,
            ...(one.offer.hotel === 'I' ? { putBack: 'no_window' as const } : {}),
            nightFlight: one.offer.hotel !== 'I',
          }
        : one,
    );
    expect(refuseChoice(ids('ABEFG'), excused, 5, needed)).toBeNull();
    const oneDay = excused.map((one) =>
      one.offer.hotel === 'K' ? { ...one, nightFlight: false } : one,
    );
    expect(refuseChoice(ids('ABEFG'), oneDay, 5, needed)).toBe('levels');
  });
});
