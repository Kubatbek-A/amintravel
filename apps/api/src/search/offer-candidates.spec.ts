import { describe, expect, it } from 'vitest';
import {
  type PickCandidate,
  pickCandidates,
  type PickOptions,
  pickOffers,
  putBackOf,
  refuseChoice,
} from './offer-pick.js';

/** The one offer of a hotel of the tests, by its name and price. */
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

const OPTIONS: PickOptions = { limit: 4, party: 2, starsAsked: [], mealAsked: false };

/** Twelve hotels, by price: A 100, B 110, … L 210. */
const HOTELS = 'ABCDEFGHIJKL'.split('').map((name, at) => offer(name, 100 + at * 10));

const hotelsOf = (picked: readonly { offer: PickCandidate }[]): string[] =>
  picked.map((one) => one.offer.hotel);
const requiredOf = (picked: readonly { offer: PickCandidate; required: string | null }[]) =>
  Object.fromEntries(
    picked.flatMap((one) => (one.required === null ? [] : [[one.offer.hotel, one.required]])),
  );

describe('the candidates of the AI’s list the model chooses from (stage 9, part 7)', () => {
  it('gives the code’s list as it was and the hotels of `size` places by price, the cheapest required', () => {
    const { list, candidates } = pickCandidates(HOTELS, OPTIONS, 6);

    expect(list).toEqual(pickOffers(HOTELS, OPTIONS));
    expect(hotelsOf(list)).toEqual(['A', 'B', 'C', 'D']);
    expect(hotelsOf(candidates)).toEqual(['A', 'B', 'C', 'D', 'E', 'F']);
    expect(requiredOf(candidates)).toEqual({ A: 'cheapest' });
    expect(candidates.map((one) => one.putBack)).toEqual([null, null, null, null, null, null]);
    // As many places as the list: nothing more to choose from.
    expect(hotelsOf(pickCandidates(HOTELS, OPTIONS, 2).candidates)).toEqual(['A', 'B', 'C', 'D']);
  });

  it('keeps the family room of a party of four required when the list has it as top rated or a block', () => {
    for (const more of [{ rated: true }, { block: true }]) {
      const offers = [...HOTELS, offer('Roomy', 400, { room: 'Family Room', ...more })];

      const { list, candidates } = pickCandidates(offers, { ...OPTIONS, limit: 5, party: 4 }, 8);

      expect(list.find((one) => one.offer.hotel === 'Roomy')?.why).not.toBe('family_room');
      expect(requiredOf(candidates)).toEqual({ A: 'cheapest', Roomy: 'family_room' });
    }
  });

  it('keeps the cheapest hotel required when every hotel is put back', () => {
    const fewer = HOTELS.map((one) => ({ ...one, stars: 3 }));

    const { candidates } = pickCandidates(fewer, { ...OPTIONS, starsAsked: [4, 5] }, 8);

    expect(requiredOf(candidates)).toEqual({ A: 'cheapest' });
  });

  it('keeps the agency’s hotels of the code’s list and the family room of a party of four required', () => {
    const offers = [
      ...HOTELS,
      offer('Agency', 300, { agency: 'first' }),
      offer('Roomy', 400, { room: 'Family Room' }),
    ];

    const { list, candidates } = pickCandidates(
      offers,
      { ...OPTIONS, limit: 5, party: 4, agencyPlaces: 2 },
      8,
    );

    expect(hotelsOf(list)).toEqual(['A', 'B', 'C', 'Agency', 'Roomy']);
    expect(requiredOf(candidates)).toEqual({
      A: 'cheapest',
      Agency: 'agency_pick',
      Roomy: 'family_room',
    });
    expect(candidates).toHaveLength(8);
  });

  it('requires the agency’s hotels of a list they fill, none as the cheapest: nothing to choose (stage 10, part 2)', () => {
    const offers = [
      ...HOTELS,
      offer('Agency1', 300, { agency: 'first' }),
      offer('Agency2', 310, { agency: 'first' }),
      offer('Agency3', 320, { agency: 'listed' }),
    ];

    const { list, candidates } = pickCandidates(
      offers,
      { ...OPTIONS, limit: 3, agencyPlaces: 20 },
      6,
    );

    expect(hotelsOf(list)).toEqual(['Agency1', 'Agency2', 'Agency3']);
    expect(requiredOf(candidates)).toEqual({
      Agency1: 'agency_pick',
      Agency2: 'agency_pick',
      Agency3: 'agency_pick',
    });
    expect(
      refuseChoice(
        list.map(({ offer }) => offer.id),
        candidates,
        3,
      ),
    ).toBeNull();
  });

  it('keeps the cheapest variant where each child has a bed of its own, unless a required one has it', () => {
    const offers = HOTELS.map((one) => ({
      ...one,
      childBed: one.hotel === 'E' || one.hotel === 'G' ? ('yes' as const) : ('no' as const),
    }));
    const family = { ...OPTIONS, party: 3, childrenAges: [5] };

    expect(requiredOf(pickCandidates(offers, family, 8).candidates)).toEqual({
      A: 'cheapest',
      E: 'child_bed',
    });
    const cheapBed = offers.map((one) =>
      one.hotel === 'A' ? { ...one, childBed: 'yes' as const } : one,
    );
    expect(requiredOf(pickCandidates(cheapBed, family, 8).candidates)).toEqual({ A: 'cheapest' });
    // A couple needs no such place.
    expect(requiredOf(pickCandidates(offers, OPTIONS, 8).candidates)).toEqual({ A: 'cheapest' });
  });

  it('tells why an offer goes to the end, and requires none of those', () => {
    const offers = [
      offer('Dark', 90, { room: 'Standard no window' }),
      offer('Bare', 95, { meal: 'RO' }),
      offer('Three', 98, { stars: 3 }),
      ...HOTELS,
      offer('Last', 105, { agency: 'last' }),
    ];
    const options = { ...OPTIONS, starsAsked: [4, 5] };

    const reasonOf = putBackOf(offers, options);
    expect(Object.fromEntries(offers.slice(0, 4).map((one) => [one.hotel, reasonOf(one)]))).toEqual(
      { Dark: 'no_window', Bare: 'room_only', Three: 'fewer_stars', A: null },
    );
    expect(reasonOf(offers.at(-1)!)).toBe('agency_last');
    const { candidates } = pickCandidates(offers, options, 16);
    expect(requiredOf(candidates)).toEqual({ A: 'cheapest' });
    expect(hotelsOf(candidates.filter((one) => one.putBack !== null)).sort()).toEqual([
      'Bare',
      'Dark',
      'Last',
      'Three',
    ]);
  });
});

describe('the model’s choice of the list (stage 9, part 7)', () => {
  const { candidates } = pickCandidates(
    [...HOTELS, offer('Dark', 500, { room: 'no window' })],
    OPTIONS,
    13,
  );
  const id = (hotel: string) => `id-${hotel}`;

  it('takes exactly the places, every required one in', () => {
    expect(refuseChoice([id('A'), id('C'), id('E'), id('G')], candidates, 4)).toBeNull();
  });

  it.each([
    ['unknown', [id('A'), id('C'), 'id-X', id('G')]],
    ['unknown', [id('A'), id('C'), undefined, id('G')]],
    ['repeated', [id('A'), id('C'), id('C'), id('G')]],
    ['count', [id('A'), id('C'), id('E')]],
    ['count', [id('A'), id('C'), id('E'), id('G'), id('H')]],
    ['required', [id('B'), id('C'), id('E'), id('G')]],
    ['put_back', [id('A'), id('C'), id('E'), id('Dark')]],
  ])('refuses %s', (reason, chosen) => {
    expect(refuseChoice(chosen, candidates, 4)).toBe(reason);
  });

  it('takes one put back when nothing else is left out', () => {
    const few = pickCandidates(
      [
        offer('A', 100),
        offer('B', 110),
        offer('Dark', 120, { room: 'no window' }),
        offer('Bare', 130, { meal: 'RO' }),
      ],
      { ...OPTIONS, limit: 3 },
      4,
    ).candidates;

    expect(refuseChoice([id('A'), id('B'), id('Bare')], few, 3)).toBeNull();
    expect(refuseChoice([id('A'), id('Dark'), id('Bare')], few, 3)).toBe('put_back');
  });
});
