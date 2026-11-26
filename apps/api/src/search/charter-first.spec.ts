import { describe, expect, it } from 'vitest';
import {
  type PickCandidate,
  pickCandidates,
  pickCandidatesChartersFirst,
  pickChartersFirst,
  pickOffers,
} from './offer-pick.js';

/** An offer of hotel `hotel` at `price`: a standard room, all inclusive, 5★, on a charter. */
const offer = (
  hotel: string,
  price: number,
  extra: Partial<PickCandidate> = {},
): PickCandidate => ({
  id: `offer-${hotel}`,
  hotel,
  room: 'Standard Room',
  meal: 'AI',
  stars: 5,
  price,
  rated: false,
  block: false,
  ...extra,
});
const OPTIONS = { limit: 3, party: 2, starsAsked: [4, 5], mealAsked: false, agencyPlaces: 20 };
/** The dialogue of 26.11: the agency's hotels on a scheduled flight, cheaper than the charters. */
const OFFERS = [
  offer('agency', 500, { regular: true, agency: 'first' }),
  offer('regular', 600, { regular: true }),
  offer('charter', 900),
  offer('dearer charter', 1_000),
];
const hotelsOf = (picked: readonly { offer: PickCandidate }[]) =>
  picked.map((one) => one.offer.hotel);

describe('the charters first in the AI’s list (stage 10, part 34b)', () => {
  it('lists every charter before a scheduled flight, dearer as it is, the agency’s hotels first of the rest', () => {
    expect(hotelsOf(pickChartersFirst(OFFERS, OPTIONS))).toEqual([
      'charter',
      'dearer charter',
      'agency',
    ]);
    expect(hotelsOf(pickChartersFirst(OFFERS, { ...OPTIONS, limit: 2 }))).toEqual([
      'charter',
      'dearer charter',
    ]);
    // Before: the agency's hotel on a scheduled flight first, by price.
    expect(hotelsOf(pickOffers(OFFERS, OPTIONS))).toEqual(['agency', 'regular', 'charter']);
  });

  it('lists the agency’s hotels on a charter before the other charters', () => {
    const offers = [
      ...OFFERS,
      offer('agency charter', 1_500, { agency: 'listed' }),
      offer('third charter', 1_100),
    ];
    const picked = pickChartersFirst(offers, OPTIONS);

    expect(hotelsOf(picked)).toContain('agency charter');
    expect(picked.find((one) => one.offer.hotel === 'agency charter')!.why).toBe('agency_pick');
    expect(picked.every((one) => one.offer.regular !== true)).toBe(true);
  });

  it('lists as before without a charter, or without a scheduled flight', () => {
    const regular = OFFERS.filter((one) => one.regular === true);
    expect(pickChartersFirst(regular, OPTIONS)).toEqual(pickOffers(regular, OPTIONS));
    const charters = OFFERS.filter((one) => one.regular !== true);
    expect(pickChartersFirst(charters, OPTIONS)).toEqual(pickOffers(charters, OPTIONS));
  });

  it('gives the model the charters only when they fill the places', () => {
    const offers = [...OFFERS, offer('third charter', 1_100)];
    const { list, candidates } = pickCandidatesChartersFirst(offers, OPTIONS, 6);

    expect(hotelsOf(list)).toEqual(['charter', 'dearer charter', 'third charter']);
    expect(candidates.every((one) => one.offer.regular !== true)).toBe(true);
  });

  it('keeps every charter in the list whatever the model chooses when fewer than the places', () => {
    const { list, candidates } = pickCandidatesChartersFirst(
      [...OFFERS, offer('charter no window', 950, { room: 'Standard No Window' })],
      { ...OPTIONS, limit: 4 },
      6,
    );

    expect(hotelsOf(list)).toEqual(['charter', 'charter no window', 'dearer charter', 'agency']);
    const required = Object.fromEntries(candidates.map((one) => [one.offer.hotel, one.required]));
    expect(required).toMatchObject({ charter: 'cheapest', 'dearer charter': 'charter' });
    // A charter put back is not kept: the model may leave it for another.
    expect(required['charter no window']).toBeNull();

    const fewer = pickCandidatesChartersFirst(OFFERS, OPTIONS, 6);
    expect(hotelsOf(fewer.list)).toEqual(['charter', 'dearer charter', 'agency']);
    expect(fewer.candidates.map((one) => [one.offer.hotel, one.required])).toEqual([
      ['charter', 'cheapest'],
      ['dearer charter', 'charter'],
      ['agency', 'agency_pick'],
      ['regular', null],
    ]);
    expect(pickCandidatesChartersFirst(OFFERS.slice(0, 2), OPTIONS, 6)).toEqual(
      pickCandidates(OFFERS.slice(0, 2), OPTIONS, 6),
    );
  });

  it('never requires more candidates than the places: no second bed of a child, the required cut to the places (final review)', () => {
    const family = { ...OPTIONS, limit: 3, party: 3, childrenAges: [5] };
    const requiredOf = (offers: readonly PickCandidate[]) =>
      pickCandidatesChartersFirst(offers, family, 6)
        .candidates.filter((one) => one.required !== null)
        .map((one) => [one.offer.hotel, one.required]);
    const regulars = [
      offer('agency', 500, { regular: true, agency: 'first' }),
      offer('bed', 600, { regular: true, childBed: 'yes' }),
    ];

    // A charter with the bed of a child already: the scheduled flight's bed is not required.
    expect(
      requiredOf([
        offer('charter', 900, { childBed: 'yes' }),
        offer('dearer charter', 1_000),
        ...regulars,
      ]),
    ).toEqual([
      ['charter', 'cheapest'],
      ['dearer charter', 'charter'],
      ['agency', 'agency_pick'],
    ]);
    // No bed among the charters: the places left are fewer than the rules ask — the cheaper first.
    expect(
      requiredOf([offer('charter', 900), offer('dearer charter', 1_000), ...regulars]),
    ).toHaveLength(3);
  });
});
