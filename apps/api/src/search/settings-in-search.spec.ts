import { describe, expect, it } from 'vitest';
import {
  aiScope,
  cheaperBefore,
  customerRegion,
  directionsOf,
  matchDirection,
  type ResortRegion,
  type ScopeFacts,
} from './ai-scope.js';
import { type PickCandidate, pickOffers, putBackOf } from './offer-pick.js';
import { chooseVariant, nightFlight } from './suitable-variant.js';

const candidate = (hotel: string, price: number, extra: Partial<PickCandidate> = {}) => ({
  id: `${hotel}-${price}`,
  hotel,
  room: 'Standard',
  meal: 'BB',
  stars: 4,
  price,
  rated: false,
  block: false,
  ...extra,
});

/** An offer of the scope: its hotel, its region and its price. */
interface Placed {
  hotel: string;
  region: ResortRegion;
  price: number;
}
const placed = (hotel: string, region: string, price: number, latin: string | null = null) => ({
  hotel,
  region: { name: region, latinName: latin },
  price,
});
const factsOf =
  (rename: (region: ResortRegion) => ResortRegion = (region) => region) =>
  (offer: Placed): ScopeFacts => ({
    hotel: offer.hotel,
    resort: offer.region.name,
    region: rename(offer.region),
    checkIn: '2026-12-20',
    nights: 7,
    price: offer.price,
    mealClass: null,
  });
const OPTIONS = { newYear: false, direction: null, destination: null, resortsNamed: false };

describe('the choice of the list by the settings (stage 10, part 11)', () => {
  it('puts room only back while a meal costs at most `search.mealNearPercent` more', () => {
    const offers = [candidate('a', 100, { meal: 'RO' }), candidate('b', 115)];
    const asked = { starsAsked: [], mealAsked: false };
    expect(putBackOf(offers, asked)(offers[0]!)).toBeNull();
    expect(putBackOf(offers, { ...asked, mealNear: 1.2 })(offers[0]!)).toBe('room_only');
  });

  it('keeps the place of a family room from `search.familyPartyFrom` people', () => {
    const offers = [
      candidate('a', 100),
      candidate('b', 110),
      candidate('c', 120),
      candidate('d', 130),
      candidate('e', 140, { room: 'Family Room' }),
    ];
    const options = { limit: 3, party: 3, starsAsked: [], mealAsked: false };
    const whys = (more: object) =>
      pickOffers(offers, { ...options, ...more }).map((one) => [one.offer.hotel, one.why]);
    expect(whys({})).not.toContainEqual(['e', 'family_room']);
    expect(whys({ familyFrom: 3 })).toContainEqual(['e', 'family_room']);
  });

  it('gives a bed of its own from `search.ownBedFromAge`, and the night ends at `search.nightFlightUntil`', () => {
    const variants = [
      { room: 'Standard', meal: 'BB', price: 100, placement: 'DBL+INF' },
      { room: 'Standard', meal: 'BB', price: 120, placement: '2+1(0-1,99) E-BED' },
    ];
    const party = { adults: 2, childrenAges: [1] };
    expect(chooseVariant(variants, party)?.childBed).toBeNull();
    expect(chooseVariant(variants, { ...party, ownBedFrom: 1 })?.childBed).not.toBeNull();
    expect(nightFlight(['05:30'])).toBe(false);
    expect(nightFlight(['05:30'], '06:00')).toBe(true);
  });

  it('asks «куда смотрим?» of at most `search.directionsShown` directions', () => {
    const offers = [
      placed('a', 'Анталия', 100),
      placed('b', 'Кемер', 110),
      placed('c', 'Аланья', 120),
    ];
    expect(aiScope(offers, factsOf(), OPTIONS).kind).toBe('directions');
    expect(aiScope(offers, factsOf(), { ...OPTIONS, directionsShown: 2 }).kind).toBe('offers');
  });

  it('tells the price before the New Year when it is `search.beforeNewYearPercent` cheaper', () => {
    expect(cheaperBefore(95, [100])).toBe(false);
    expect(cheaperBefore(95, [100], 0.95)).toBe(true);
    expect(cheaperBefore(90, [100])).toBe(true);
  });

  it('names the directions as the setting says, and one name of two regions is one direction', () => {
    const names = [
      { supplier: 'Phu Quoc', customer: 'Фукуок' },
      { supplier: 'Dubai', customer: 'ОАЭ' },
      { supplier: 'Sharjah', customer: 'ОАЭ' },
    ];
    const region = { name: 'Phu Quoc', latinName: null };
    expect(customerRegion([], region)).toBe(region);
    expect(customerRegion(names, region)).toEqual({ name: 'Фукуок', latinName: 'Phu Quoc' });
    expect(customerRegion(names, { name: 'Дубай', latinName: 'Dubai' })).toEqual({
      name: 'ОАЭ',
      latinName: 'Dubai',
    });

    const rename = (one: ResortRegion) => customerRegion(names, one);
    const vietnam = [placed('a', 'Phu Quoc', 100), placed('b', 'Нячанг', 90)];
    const asked = aiScope(vietnam, factsOf(rename), OPTIONS);
    expect(asked.kind === 'directions' && asked.directions.map((one) => one.name)).toEqual([
      'Нячанг',
      'Фукуок',
    ]);
    const chosen = aiScope(vietnam, factsOf(rename), { ...OPTIONS, direction: 'Фукуок' });
    expect(chosen.kind === 'offers' && chosen.offers.map((one) => one.hotel)).toEqual(['a']);

    const emirates = [
      placed('a', 'Dubai', 100),
      placed('b', 'Sharjah', 90),
      placed('c', 'Рас-эль-Хайма', 120),
    ];
    const before = directionsOf(emirates, factsOf());
    expect(before.map((one) => one.name)).toEqual(['Sharjah', 'Dubai', 'Рас-эль-Хайма']);
    const after = directionsOf(emirates, factsOf(rename));
    expect(after.map((one) => [one.name, one.hotels, factsOf(rename)(one.cheapest).price])).toEqual(
      [
        ['ОАЭ', 2, 90],
        ['Рас-эль-Хайма', 1, 120],
      ],
    );
    expect(matchDirection(after, 'Дубай')?.name).toBe('ОАЭ');
    expect(matchDirection(after, 'в Шардже')?.name).toBe('ОАЭ');
  });
});
