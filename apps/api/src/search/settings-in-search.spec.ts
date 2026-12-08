import { parseDirectionNames, SETTINGS } from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import {
  aiScope,
  cheaperBefore,
  customerRegion,
  directionsOf,
  matchDirection,
  namesPlaceStrictly,
  placesSaid,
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

  it('keeps no place of a family room: no setting `search.familyPartyFrom` (stage 10, part 65)', () => {
    const offers = [
      candidate('a', 100),
      candidate('b', 110),
      candidate('c', 120),
      candidate('d', 130),
      candidate('e', 140, { room: 'Family Room' }),
    ];
    // The options of a party of three with the setting at 3, as they were before: not read now.
    const before = { limit: 3, party: 3, familyFrom: 3, starsAsked: [], mealAsked: false };
    expect(pickOffers(offers, before).map((one) => [one.offer.hotel, one.why])).toEqual([
      ['a', 'cheapest'],
      ['b', 'more'],
      ['c', 'more'],
    ]);
    expect(Object.keys(SETTINGS)).not.toContain('search.familyPartyFrom');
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
    expect(customerRegion(names, region)).toEqual({
      name: 'Фукуок',
      latinName: 'Phu Quoc',
      supplierName: 'Phu Quoc',
    });
    expect(customerRegion(names, { name: 'Дубай', latinName: 'Dubai' })).toEqual({
      name: 'ОАЭ',
      latinName: 'Dubai',
      supplierName: 'Дубай',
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

describe('the agency’s names of the directions where a place is compared (stage 10, part 12)', () => {
  it('compares a place said with the suppliers’ names of it too', () => {
    const names = parseDirectionNames('Phu Quoc = Фукуок\nPhú Quốc = Фукуок\nDubai = Дубай').names;
    expect(placesSaid(names, 'Фукуок')).toEqual(['Фукуок', 'Phu Quoc', 'Phú Quốc']);
    expect(placesSaid(names, 'Нячанг')).toEqual(['Нячанг']);
    expect(placesSaid([], 'Фукуок')).toEqual(['Фукуок']);
    // «Фукуок» names no town of the catalogs; «Phu Quoc» does.
    expect(namesPlaceStrictly('Фукуок', ['Duong Dong', 'Phu Quoc'])).toBe(false);
    expect(
      placesSaid(names, 'Фукуок').some((one) =>
        namesPlaceStrictly(one, ['Duong Dong', 'Phu Quoc']),
      ),
    ).toBe(true);
  });

  it('keeps a Cyrillic name of a region renamed for the rules, not for the customer', () => {
    const names = parseDirectionNames('Нячанг = Нья Чанг').names;
    const region: ResortRegion = { name: 'Нячанг', latinName: null };
    expect(customerRegion(names, region)).toEqual({
      name: 'Нья Чанг',
      latinName: null,
      supplierName: 'Нячанг',
    });
    const rename = (one: ResortRegion) => customerRegion(names, one);
    const vietnam = [placed('a', 'Нячанг', 100), placed('b', 'Phu Quoc', 90)];
    const directions = directionsOf(vietnam, factsOf(rename));
    const nhaTrang = directions.find((one) => one.name === 'Нья Чанг')!;
    expect(nhaTrang.names).toEqual(['Нья Чанг']);
    expect(nhaTrang.sourceNames).toEqual(['Нячанг']);
    // A rule of the meal written with the supplier's name, and with the customer's.
    expect(matchDirection(directions, 'Нячанг')?.name).toBe('Нья Чанг');
    expect(matchDirection(directions, 'Нья Чанг')?.name).toBe('Нья Чанг');
    // A region not renamed has none.
    expect(directions.find((one) => one.name === 'Phu Quoc')).not.toHaveProperty('sourceNames');
  });
});
