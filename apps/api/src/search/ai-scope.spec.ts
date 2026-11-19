import { describe, expect, it } from 'vitest';
import {
  aiScope,
  asksDirection,
  cheaperBefore,
  directionsOf,
  isPlaceRegion,
  latinKey,
  matchDirection,
  mealRulesOf,
  type MealScope,
  namesAgree,
  namesPlace,
  namesPlaceStrictly,
  type ResortRegion,
  type ScopeFacts,
} from './ai-scope.js';

type Offer = ScopeFacts & { id: string };
let made = 0;
const offer = (facts: Partial<ScopeFacts> & Pick<ScopeFacts, 'hotel' | 'price'>): Offer => {
  made += 1;
  return {
    id: `offer-${made}`,
    resort: '',
    region: null,
    checkIn: '2026-12-28',
    nights: 6,
    ...facts,
  };
};
const facts = (one: Offer): ScopeFacts => one;
const region = (name: string, latinName: string | null = null): ResortRegion => ({
  name,
  latinName,
});

/** Kompas: the regions of Turkey from Bishkek, as its SearchTour_TOWNS gives them. */
const ISTANBUL = region('Стамбул', 'Istanbul');
const ALANYA = region('Алания', 'Alanya');
const KEMER = region('Кемер', 'Kemer');
const SIDE = region('Сиде', 'Side');
const ANTALYA = region('Анталия', 'Antalya');
const BELEK = region('Белек', 'Belek');

/**
 * The owner's dialogue of 2026-11-18, made smaller: Istanbul (cheaper, two districts) and the
 * resorts of the coast at Kompas; a hotel of Alanya at Crystal Bay, whose region is written
 * otherwise.
 */
const istanbulEarly = offer({
  hotel: 'k:1',
  resort: 'Султанахмет',
  region: ISTANBUL,
  checkIn: '2026-12-24',
  price: 1_000,
});
const istanbulOver = offer({
  hotel: 'k:1',
  resort: 'Султанахмет',
  region: ISTANBUL,
  price: 1_520,
});
const fatih = offer({ hotel: 'k:2', resort: 'Фатих', region: ISTANBUL, price: 1_600 });
const alanya = offer({ hotel: 'k:3', resort: 'Алания', region: ALANYA, price: 1_613 });
const alanyaCrystal = offer({
  hotel: 'c:3',
  resort: 'Махмутлар',
  region: region('Аланья'),
  price: 1_650,
});
const kemer = offer({ hotel: 'k:4', resort: 'Бельдиби', region: KEMER, price: 1_690 });
const side = offer({ hotel: 'k:5', resort: 'Сиде', region: SIDE, price: 1_803 });
const antalya = offer({ hotel: 'k:6', resort: 'Кунду', region: ANTALYA, price: 1_843 });
const belekEarly = offer({
  hotel: 'k:7',
  resort: 'Белек',
  region: BELEK,
  checkIn: '2026-12-24',
  price: 1_900,
});
const belek = offer({ hotel: 'k:7', resort: 'Белек', region: BELEK, price: 2_304 });
const belekAgency = offer({ hotel: 'k:8', resort: 'Белек', region: BELEK, price: 2_529 });
const OWNER = [
  istanbulEarly,
  istanbulOver,
  fatih,
  alanya,
  alanyaCrystal,
  kemer,
  side,
  antalya,
  belekEarly,
  belek,
  belekAgency,
];
const OPTIONS = { newYear: false, direction: null, destination: null, resortsNamed: false };
const ids = (offers: readonly Offer[]) => offers.map((one) => one.id);
const names = (directions: readonly { name: string }[]) => directions.map((one) => one.name);

describe('a region of a supplier as a direction (stage 10, part 3: the owner’s decision of 2026-11-18)', () => {
  it.each([
    ['Шарджа', 'Sharjah'],
    ['Дубай', 'Dubai'],
    ['Алания', 'Alanya'],
    ['Анталья', 'Antalya'],
    ['Пхукет', 'Phuket'],
    ['Хайма', 'Khaimah'],
    ['Аджман', 'Ajman'],
  ])('writes %s in Latin as %s is', (russian, latin) => {
    expect(latinKey(russian)).toBe(latinKey(latin));
  });

  it('takes no region of several places for a direction', () => {
    expect(isPlaceRegion('Экскурсионные туры')).toBe(false);
    expect(isPlaceRegion('Комбинированные туры')).toBe(false);
    expect(isPlaceRegion('Excursion tours')).toBe(false);
    expect(isPlaceRegion('')).toBe(false);
    for (const place of ['Турция', 'Стамбул', 'Куала Лумпур', 'Ras Al Khaimah', 'о. Хайнань']) {
      expect([place, isPlaceRegion(place)]).toEqual([place, true]);
    }
  });

  it('makes a direction of each region, the districts of a city the city’s, and one of a region of two suppliers', () => {
    const directions = directionsOf(OWNER, facts);

    expect(
      directions.map((one) => [one.name, one.hotels, one.cheapest.id, one.resorts, one.names]),
    ).toEqual([
      ['Стамбул', 2, istanbulEarly.id, ['Султанахмет', 'Фатих'], ['Стамбул', 'Istanbul']],
      [
        'Алания',
        2,
        alanya.id,
        ['Алания', 'Махмутлар'],
        // One hotel each, by name in code-unit order: the Latin first.
        ['Алания', 'Alanya', 'Аланья'],
      ],
      ['Кемер', 1, kemer.id, ['Бельдиби'], ['Кемер', 'Kemer']],
      ['Сиде', 1, side.id, ['Сиде'], ['Сиде', 'Side']],
      ['Анталия', 1, antalya.id, ['Кунду'], ['Анталия', 'Antalya']],
      ['Белек', 2, belekEarly.id, ['Белек'], ['Белек', 'Belek']],
    ]);
  });

  it('keeps Dubai and Sharjah apart, and makes one of Dubai in Latin at one supplier and in Russian at another', () => {
    const dubai = offer({ hotel: 'k:20', resort: 'Deira', region: region('Dubai'), price: 900 });
    const dubaiCrystal = offer({
      hotel: 'c:21',
      resort: 'Дубай Марина',
      region: region('Дубай', 'Dubai'),
      price: 950,
    });
    const sharjah = offer({
      hotel: 'k:22',
      resort: 'Sharjah',
      region: region('Sharjah'),
      price: 800,
    });
    const directions = directionsOf([dubai, dubaiCrystal, sharjah], facts);

    expect(directions.map((one) => [one.name, one.names, one.hotels])).toEqual([
      ['Sharjah', ['Sharjah'], 1],
      ['Дубай', ['Дубай', 'Dubai'], 2],
    ]);
  });

  it('gives no direction to an offer of a region unknown or of no place', () => {
    const tours = offer({
      hotel: 'k:30',
      resort: 'Куала Лумпур',
      region: region('Экскурсионные туры'),
      price: 700,
    });
    const unknown = offer({ hotel: 'k:31', resort: 'Лангкави', price: 750 });
    const langkawi = offer({
      hotel: 'k:32',
      resort: 'Лангкави',
      region: region('Лангкави'),
      price: 800,
    });

    expect(names(directionsOf([tours, unknown, langkawi], facts))).toEqual(['Лангкави']);
  });

  it('finds the direction the customer or the model names: its name in any spelling, a resort, a district', () => {
    const turkey = directionsOf(OWNER, facts);
    for (const [said, direction] of [
      ['Стамбул', 'Стамбул'],
      ['в Стамбуле', 'Стамбул'],
      ['Istanbul', 'Стамбул'],
      ['Султанахмет', 'Стамбул'],
      ['Аланья', 'Алания'],
      ['Алания', 'Алания'],
      ['в Алании', 'Алания'],
      ['Alanya', 'Алания'],
      ['Белек', 'Белек'],
      ['в Белеке', 'Белек'],
      ['Анталья', 'Анталия'],
      ['Кемер', 'Кемер'],
      ['Бельдиби', 'Кемер'],
    ] as const) {
      expect([said, matchDirection(turkey, said)?.name]).toEqual([said, direction]);
    }
    for (const said of [
      'на море',
      'побережье',
      'Турция',
      'Каппадокия',
      'где теплее',
      'Кемер или Белек',
    ]) {
      expect([said, matchDirection(turkey, said)]).toEqual([said, undefined]);
    }

    const places = directionsOf(
      [
        offer({ hotel: 'u:1', resort: 'Deira', region: region('Dubai'), price: 1 }),
        offer({ hotel: 'u:2', resort: 'Sharjah', region: region('Sharjah'), price: 2 }),
        offer({ hotel: 't:1', resort: 'Карон', region: region('Пхукет', 'Phuket'), price: 3 }),
        offer({ hotel: 't:2', resort: 'Наклуа', region: region('Паттайя'), price: 4 }),
        offer({ hotel: 't:3', resort: 'Као Лак', region: region('Као Лак'), price: 5 }),
        offer({ hotel: 't:4', resort: 'Бангкок', region: region('Бангкок'), price: 6 }),
      ],
      facts,
    );
    for (const [said, direction] of [
      ['Dubai', 'Dubai'],
      ['Дубай', 'Dubai'],
      ['в Дубае', 'Dubai'],
      ['Шарджа', 'Sharjah'],
      ['в Шарджу', 'Sharjah'],
      ['на Пхукет', 'Пхукет'],
      ['Phuket', 'Пхукет'],
      ['Карон', 'Пхукет'],
      ['Паттайя', 'Паттайя'],
      ['Као Лак', 'Као Лак'],
      ['Бангкок', 'Бангкок'],
    ] as const) {
      expect([said, matchDirection(places, said)?.name]).toEqual([said, direction]);
    }

    // A resort of one direction named as another direction: the direction wins.
    const overlapping = directionsOf(
      [
        offer({ hotel: 'k:1', resort: 'Кемер', region: region('Кемер', 'Kemer'), price: 1 }),
        offer({ hotel: 'k:2', resort: 'Кемер', region: region('Анталия', 'Antalya'), price: 2 }),
        offer({ hotel: 't:1', resort: 'Као Лак', region: region('Пханг Нга'), price: 3 }),
        offer({ hotel: 't:2', resort: 'Као Лак', region: region('Као Лак'), price: 4 }),
      ],
      facts,
    );
    for (const [said, direction] of [
      ['Кемер', 'Кемер'],
      ['в Кемере', 'Кемер'],
      ['Као Лак', 'Као Лак'],
      ['Пханг Нга', 'Пханг Нга'],
    ] as const) {
      expect([said, matchDirection(overlapping, said)?.name]).toEqual([said, direction]);
    }
  });

  it('finds no direction when the customer names two, short names and long ones alike', () => {
    const offers = [
      offer({ hotel: 'd', resort: 'Сиде', region: region('Сиде', 'Side'), price: 1400 }),
      offer({ hotel: 'b', resort: 'Аланья', region: region('Алания', 'Alanya'), price: 1200 }),
      offer({ hotel: 'e', resort: 'Кемер', region: region('Кемер', 'Kemer'), price: 1300 }),
      offer({ hotel: 'f', resort: 'Белек', region: region('Белек', 'Belek'), price: 1500 }),
    ];
    const directions = directionsOf(offers, facts);
    for (const said of ['Сиде или Аланья', 'Кемер или Сиде', 'Сиде или Белек']) {
      expect([said, matchDirection(directions, said)]).toEqual([said, undefined]);
    }
    expect(matchDirection(directions, 'Сиде')?.name).toBe('Сиде');
    expect(matchDirection(directions, 'в Аланию')?.name).toBe('Алания');
  });
});

describe('what the AI’s list is made of (stage 10, part 3)', () => {
  it('asks the direction when the customer named only the country — each city and resort, by the trips over the New Year when asked', () => {
    const scope = aiScope(OWNER, facts, { ...OPTIONS, newYear: true });

    expect(scope.kind).toBe('directions');
    if (scope.kind !== 'directions') return;
    // The owner's question: Istanbul — from 1 520, Alanya — from 1 613, … Belek — from 2 304.
    expect(
      scope.directions.map((one) => [one.name, one.cheapest.id, one.hotels, ids(one.offers)]),
    ).toEqual([
      ['Стамбул', istanbulOver.id, 2, ids([istanbulOver, fatih])],
      ['Алания', alanya.id, 2, ids([alanya, alanyaCrystal])],
      ['Кемер', kemer.id, 1, ids([kemer])],
      ['Сиде', side.id, 1, ids([side])],
      ['Анталия', antalya.id, 1, ids([antalya])],
      ['Белек', belek.id, 2, ids([belek, belekAgency])],
    ]);
    expect(scope.newYearMissed).toBe(false);
    expect(scope.directionUnknown).toBe(false);
  });

  it('lists the direction chosen, the trips over the New Year, and gives the departures before the holiday of it', () => {
    for (const asked of [
      { direction: 'Белек' },
      { direction: 'Belek' },
      { direction: 'в Белеке' },
      { destination: 'Белек' },
      { direction: 'Каппадокия', destination: 'Белек' },
    ]) {
      const scope = aiScope(OWNER, facts, { ...OPTIONS, newYear: true, ...asked });
      expect([asked, scope.kind]).toEqual([asked, 'offers']);
      if (scope.kind !== 'offers') continue;
      expect(ids(scope.offers)).toEqual(ids([belek, belekAgency]));
      expect(scope.direction?.name).toBe('Белек');
      expect(ids(scope.beforeNewYear)).toEqual([belekEarly.id]);
    }
    // A district named is its city.
    const district = aiScope(OWNER, facts, { ...OPTIONS, direction: 'Султанахмет' });
    expect(district.kind === 'offers' && district.direction?.name).toBe('Стамбул');
  });

  it('asks again when the direction passed is none of them («на море»), and never when the customer named resorts', () => {
    for (const said of ['на море', 'побережье', 'Каппадокия', 'Кемер, Белек']) {
      const unknown = aiScope(OWNER, facts, { ...OPTIONS, direction: said });
      expect([said, unknown.kind === 'directions' && unknown.directionUnknown]).toEqual([
        said,
        true,
      ]);
    }

    const named = aiScope(OWNER, facts, { ...OPTIONS, resortsNamed: true });
    expect(named.kind).toBe('offers');
    if (named.kind === 'offers') expect(ids(named.offers)).toEqual(ids(OWNER));
  });

  it('asks nothing in a country of one direction: every offer, those of a region unknown too', () => {
    const phuket = [
      offer({ hotel: 't:1', resort: 'Карон', region: region('Пхукет'), price: 1 }),
      offer({ hotel: 't:2', resort: 'Патонг', region: region('Пхукет'), price: 2 }),
      offer({ hotel: 't:3', resort: 'Ката', region: region('Пхукет'), price: 3 }),
      offer({ hotel: 't:4', resort: 'Камала', region: region('Пхукет'), price: 4 }),
      offer({ hotel: 't:5', resort: 'Пхукет', price: 5 }),
    ];
    const scope = aiScope(phuket, facts, OPTIONS);

    expect(scope.kind).toBe('offers');
    if (scope.kind !== 'offers') return;
    expect(ids(scope.offers)).toEqual(ids(phuket));
    expect(scope.direction).toBeUndefined();
    expect(scope.beforeNewYear).toEqual([]);
  });

  it('asks nothing when the regions of more than a fifth of the hotels are unknown (the catalog not synced yet), and lists every offer', () => {
    const unsynced = OWNER.map((one) => ({ ...one, region: null }));
    const none = aiScope(unsynced, facts, { ...OPTIONS, newYear: true, direction: 'Белек' });
    expect(none.kind).toBe('offers');
    if (none.kind === 'offers') {
      expect(ids(none.offers)).toEqual(ids(unsynced.filter((one) => one.checkIn !== '2026-12-24')));
      expect(none.direction).toBeUndefined();
    }

    // Three hotels of nine without a region: a third.
    const third = OWNER.map((one) =>
      ['k:4', 'k:5', 'k:6'].includes(one.hotel) ? { ...one, region: null } : one,
    );
    expect(aiScope(third, facts, OPTIONS).kind).toBe('offers');
    // One hotel of nine: the question, without it.
    const one = OWNER.map((each) => (each.hotel === 'k:6' ? { ...each, region: null } : each));
    const asked = aiScope(one, facts, { ...OPTIONS, newYear: true });
    expect(asked.kind === 'directions' && names(asked.directions)).toEqual([
      'Стамбул',
      'Алания',
      'Кемер',
      'Сиде',
      'Белек',
    ]);
  });

  it('lists the trips back before the holiday when none holds the New Year, and says so', () => {
    const early = [istanbulEarly, belekEarly];
    const scope = aiScope(early, facts, { ...OPTIONS, newYear: true, direction: 'Белек' });

    expect(scope.kind).toBe('offers');
    if (scope.kind !== 'offers') return;
    expect(scope.newYearMissed).toBe(true);
    expect(ids(scope.offers)).toEqual([belekEarly.id]);
    expect(scope.beforeNewYear).toEqual([]);
  });

  it('lists the departures before the holiday of the direction chosen when only another has trips over it, and asks again when the direction is none', () => {
    const early = [istanbulOver, fatih, belekEarly];
    const chosen = aiScope(early, facts, { ...OPTIONS, newYear: true, direction: 'Белек' });

    expect(chosen.kind).toBe('offers');
    if (chosen.kind !== 'offers') return;
    expect(ids(chosen.offers)).toEqual([belekEarly.id]);
    expect(chosen.direction?.name).toBe('Белек');
    expect(chosen.newYearMissed).toBe(true);
    expect(chosen.beforeNewYear).toEqual([]);

    const unknown = aiScope(early, facts, { ...OPTIONS, newYear: true, direction: 'Каппадокия' });
    expect(unknown.kind).toBe('directions');
    if (unknown.kind !== 'directions') return;
    expect(unknown.directionUnknown).toBe(true);
    expect(names(unknown.directions)).toEqual(['Стамбул', 'Белек']);
  });

  it('tells the price before the holiday only when it is a tenth cheaper than the list at least', () => {
    expect(cheaperBefore(900, [1_000, 1_200])).toBe(true);
    expect(cheaperBefore(901, [1_000, 1_200])).toBe(false);
    expect(cheaperBefore(100, [])).toBe(false);
  });
});

describe('the meal of the list and the directions asked (stage 10, part 4)', () => {
  /**
   * Istanbul on breakfasts; Kemer of every meal — a hotel on breakfasts cheapest, the hotel of all
   * inclusive cheaper on breakfasts too, one of ultra all inclusive; Side on half board only;
   * Belek all inclusive, and a hotel whose meal is not understood.
   */
  const istanbulBb = offer({
    hotel: 'm:1',
    resort: 'Султанахмет',
    region: ISTANBUL,
    price: 900,
    mealClass: 'breakfast',
  });
  const kemerBb = offer({
    hotel: 'm:2',
    resort: 'Кемер',
    region: KEMER,
    price: 1_000,
    mealClass: 'breakfast',
  });
  const kemerAiOnBb = offer({
    hotel: 'm:3',
    resort: 'Кемер',
    region: KEMER,
    price: 1_100,
    mealClass: 'breakfast',
  });
  const kemerAi = offer({
    hotel: 'm:3',
    resort: 'Кемер',
    region: KEMER,
    price: 1_300,
    mealClass: 'all_inclusive',
  });
  const kemerUai = offer({
    hotel: 'm:4',
    resort: 'Кемер',
    region: KEMER,
    price: 1_500,
    mealClass: 'ultra_all_inclusive',
  });
  const sideHb = offer({
    hotel: 'm:5',
    resort: 'Сиде',
    region: SIDE,
    price: 950,
    mealClass: 'half_board',
  });
  const belekUnknown = offer({
    hotel: 'm:6',
    resort: 'Белек',
    region: BELEK,
    price: 1_200,
    mealClass: null,
  });
  const belekAi = offer({
    hotel: 'm:7',
    resort: 'Белек',
    region: BELEK,
    price: 1_700,
    mealClass: 'all_inclusive',
  });
  const COAST = [
    istanbulBb,
    kemerBb,
    kemerAiOnBb,
    kemerAi,
    kemerUai,
    sideHb,
    belekUnknown,
    belekAi,
  ];
  /** The default of `search.defaultMeals`, the names as the owner may write them. */
  const RULE: MealScope = {
    places: ['Аланья', 'Анталья', 'Белек', 'Кемер', 'Сиде'],
    meals: ['all_inclusive', 'ultra_all_inclusive'],
  };

  it('asks the directions by the price «от» of the meal of the rule, and of what there is where none has it', () => {
    const ruled = aiScope(COAST, facts, { ...OPTIONS, meals: [RULE] });
    const plain = aiScope(COAST, facts, OPTIONS);

    const prices = (scope: typeof ruled) =>
      scope.kind === 'directions'
        ? scope.directions.map((one) => [one.name, facts(one.cheapest).price])
        : [];
    expect(prices(ruled)).toEqual([
      ['Стамбул', 900],
      ['Сиде', 950],
      ['Кемер', 1_300],
      ['Белек', 1_700],
    ]);
    expect(prices(plain)).toEqual([
      ['Стамбул', 900],
      ['Сиде', 950],
      ['Кемер', 1_000],
      ['Белек', 1_200],
    ]);
  });

  it('lists the direction chosen of the meal of the rule only, and what there is, said so, where none has it; a direction not of the rule as before', () => {
    const at = (direction: string) => {
      const scope = aiScope(COAST, facts, { ...OPTIONS, meals: [RULE], direction });
      if (scope.kind !== 'offers') throw new Error(`expected offers for ${direction}`);
      return [ids(scope.offers), scope.mealWidened, [...scope.mealRuled.keys()].sort()];
    };

    // The hotel of all inclusive is listed by it, not by its cheaper breakfasts.
    expect(at('Кемер')).toEqual([ids([kemerAi, kemerUai]), false, ['m:3', 'm:4']]);
    expect(at('Белек')).toEqual([ids([belekAi]), false, ['m:7']]);
    expect(at('Сиде')).toEqual([ids([sideHb]), true, []]);
    expect(at('Стамбул')).toEqual([ids([istanbulBb]), false, []]);
  });

  it('lists each direction by the rule that names it, a rule of no name taking the directions no other names (stage 10, part 4, review)', () => {
    const istanbulAi = offer({
      hotel: 'm:8',
      resort: 'Султанахмет',
      region: ISTANBUL,
      price: 1_400,
      mealClass: 'all_inclusive',
    });
    const city: MealScope = { places: ['Стамбул'], meals: ['breakfast'] };
    const at = (rules: readonly MealScope[], direction: string) => {
      const scope = aiScope([...COAST, istanbulAi], facts, { ...OPTIONS, meals: rules, direction });
      if (scope.kind !== 'offers') throw new Error(`expected offers for ${direction}`);
      return [ids(scope.offers), scope.mealWidened, [...scope.mealRuled.keys()], scope.mealTold];
    };

    // The beach all inclusive, Istanbul on breakfasts: each by its own rule.
    expect(at([RULE, city], 'Кемер')).toEqual([
      ids([kemerAi, kemerUai]),
      false,
      ['m:3', 'm:4'],
      RULE.meals,
    ]);
    expect(at([RULE, city], 'Стамбул')).toEqual([ids([istanbulBb]), false, ['m:1'], ['breakfast']]);
    // A rule of the whole country holds the directions no other names.
    const rest: MealScope = { places: [], meals: ['half_board', 'full_board'] };
    expect(at([city, rest], 'Сиде')).toEqual([
      ids([sideHb]),
      false,
      ['m:5'],
      ['half_board', 'full_board'],
    ]);
    expect(at([city, rest], 'Кемер')).toEqual([
      ids([kemerBb, kemerAiOnBb, kemerAi, kemerUai]),
      true,
      [],
      ['half_board', 'full_board'],
    ]);
    // No rule for a direction and none for the whole country: it is as it is.
    expect(at([city], 'Кемер')).toEqual([
      ids([kemerBb, kemerAiOnBb, kemerAi, kemerUai]),
      false,
      [],
      [],
    ]);
  });

  it('takes every direction of the country when the rule names none, each on its own', () => {
    const scope = aiScope(COAST, facts, {
      ...OPTIONS,
      meals: [{ places: [], meals: RULE.meals }],
      resortsNamed: true,
    });

    expect(scope.kind === 'offers' && ids(scope.offers)).toEqual(
      ids([istanbulBb, kemerAi, kemerUai, sideHb, belekAi]),
    );
    // Istanbul has none of the meal, the beach has: the list is not «none of it».
    expect(scope.kind === 'offers' && scope.mealWidened).toBe(false);

    // Two directions named, one with the meal (Кемер), one on half board only (Сиде): the same.
    const two = aiScope(COAST, facts, {
      ...OPTIONS,
      meals: [{ places: ['Кемер', 'Сиде'], meals: RULE.meals }],
      resortsNamed: true,
    });
    expect(two.kind === 'offers' && two.mealWidened).toBe(false);
  });

  it('leaves the offers of no region alone, and the list as before without a rule', () => {
    const unplaced = [
      { ...kemerBb, id: 'u:1', region: null },
      { ...kemerAi, id: 'u:2', region: null },
    ];
    const scope = aiScope(unplaced, facts, { ...OPTIONS, meals: [RULE] });
    expect(scope.kind === 'offers' && [ids(scope.offers), scope.mealWidened]).toEqual([
      ['u:1', 'u:2'],
      false,
    ]);
    const plain = aiScope(COAST, facts, { ...OPTIONS, direction: 'Кемер' });
    expect(plain.kind === 'offers' && ids(plain.offers)).toEqual(
      ids([kemerBb, kemerAiOnBb, kemerAi, kemerUai]),
    );
  });

  it('gives the departures before the holiday of the meal of the rule', () => {
    const early = (more: Partial<ScopeFacts> & Pick<ScopeFacts, 'hotel' | 'price'>) =>
      offer({ resort: 'Кемер', region: KEMER, checkIn: '2026-12-24', ...more });
    const aiEarly = early({ hotel: 'm:3', price: 1_050, mealClass: 'all_inclusive' });
    const bbEarly = early({ hotel: 'm:2', price: 800, mealClass: 'breakfast' });

    const scope = aiScope([kemerBb, kemerAi, aiEarly, bbEarly], facts, {
      ...OPTIONS,
      newYear: true,
      direction: 'Кемер',
      meals: [RULE],
    });

    expect(scope.kind === 'offers' && [ids(scope.offers), ids(scope.beforeNewYear)]).toEqual([
      [kemerAi.id],
      [aiEarly.id],
    ]);
  });

  it('asks no direction of more than a question holds, nor of a country asked none; a direction named still narrows the list', () => {
    const many = (count: number) =>
      Array.from({ length: count }, (_, at) =>
        offer({ hotel: `r:${at}`, region: region(`Регион ${at + 1}`), price: 100 + at }),
      );

    expect(aiScope(many(8), facts, OPTIONS).kind).toBe('directions');
    const nine = aiScope(many(9), facts, OPTIONS);
    expect(nine.kind === 'offers' && nine.offers).toHaveLength(9);
    // A direction passed and none of nine: the list of the country, not a question of nine.
    expect(aiScope(many(9), facts, { ...OPTIONS, direction: 'на море' }).kind).toBe('offers');

    const none = aiScope(OWNER, facts, { ...OPTIONS, askDirection: false });
    expect(none.kind === 'offers' && ids(none.offers)).toEqual(ids(OWNER));
    const belekOnly = aiScope(OWNER, facts, {
      ...OPTIONS,
      askDirection: false,
      direction: 'Белек',
    });
    expect(belekOnly.kind === 'offers' && belekOnly.direction?.name).toBe('Белек');
  });

  it('knows a name of a country or a direction in another spelling', () => {
    expect(namesAgree('Шри Ланка', 'Шри-Ланка')).toBe(true);
    expect(namesAgree('сейшельские острова', 'Сейшельские Острова')).toBe(true);
    expect(namesAgree('Аланья', 'Алания')).toBe(true);
    expect(namesAgree('Dubai', 'Дубай')).toBe(true);
    expect(namesAgree('Грузия', 'Турция')).toBe(false);
    expect(namesAgree('', '')).toBe(false);
  });

  it('finds the rule of the meal of a country and the countries asked no direction in the settings, their defaults for a value not of the setting', () => {
    const beach = {
      places: ['Алания', 'Анталия', 'Белек', 'Кемер', 'Сиде'],
      meals: ['all_inclusive', 'ultra_all_inclusive'],
    };
    expect(mealRulesOf(undefined, 'Турция')).toEqual([beach]);
    expect(mealRulesOf(0, 'турция')).toEqual([beach]);
    expect(mealRulesOf(undefined, 'ОАЭ')).toEqual([]);
    expect(mealRulesOf({ rules: 'Египет: AI\nТурция: BB' }, 'Турция')).toEqual([
      { places: [], meals: ['breakfast'] },
    ]);
    expect(mealRulesOf({ rules: '' }, 'Турция')).toEqual([]);
    // Every rule of the country, in the order written (the beach and the city).
    expect(
      mealRulesOf({ rules: 'Турция (Кемер): AI\nЕгипет: BB\nТурция (Стамбул): завтрак' }, 'Турция'),
    ).toEqual([
      { places: ['Кемер'], meals: ['all_inclusive'] },
      { places: ['Стамбул'], meals: ['breakfast'] },
    ]);

    expect(asksDirection(undefined, 'Шри-Ланка')).toBe(false);
    expect(asksDirection(undefined, 'Шри Ланка')).toBe(false);
    expect(asksDirection(undefined, 'Сейшельские острова')).toBe(false);
    expect(asksDirection(undefined, 'Турция')).toBe(true);
    expect(asksDirection({ countries: 'Турция, ОАЭ' }, 'ОАЭ')).toBe(false);
    expect(asksDirection({ countries: '' }, 'Грузия')).toBe(true);
  });
});

describe('a place named as the country (stage 10, part 7)', () => {
  it('finds a town or a region by a word of it in any form, not a word of another place', () => {
    expect(namesPlace('Хайнань', ['о. Хайнань'])).toBe(true);
    expect(namesPlace('на Хайнане', ['Санья', 'о. Хайнань'])).toBe(true);
    expect(namesPlace('Hainan', ['о. Хайнань', 'Hainan Island'])).toBe(true);
    expect(namesPlace('Хайнань', ['Санья', 'Sanya'])).toBe(false);
    expect(namesPlace('на море', ['Кемер', 'Kemer'])).toBe(false);
    expect(namesPlace('Хайнань', [])).toBe(false);
  });

  it('names a place word for word: a country the catalog lacks is not a town of another (final check)', () => {
    expect(namesPlaceStrictly('Хайнань', ['о. Хайнань'])).toBe(true);
    expect(namesPlaceStrictly('Hainan', ['о. Хайнань', 'Hainan Island'])).toBe(true);
    expect(namesPlaceStrictly('Санья', ['Sanya'])).toBe(true);
    expect(namesPlaceStrictly('Sanya', ['Санья'])).toBe(true);
    expect(namesPlaceStrictly('Анталья', ['Antalya'])).toBe(true);
    expect(namesPlaceStrictly('Стамбул', ['Стамбул', 'Istanbul'])).toBe(true);
    expect(namesPlaceStrictly('Дубай', ['Dubai'])).toBe(true);
    expect(namesPlaceStrictly('Куба', ['Kubanskaya'])).toBe(false);
    expect(namesPlaceStrictly('Корея', ['Koreiz'])).toBe(false);
    expect(namesPlaceStrictly('Южная Корея', ['Koreiz'])).toBe(false);
    expect(namesPlaceStrictly('Индия', ['Indian Ocean'])).toBe(false);
    expect(namesPlaceStrictly('Бали', ['Balikesir'])).toBe(false);
    expect(namesPlaceStrictly('Хайнань', [])).toBe(false);
  });
});

describe('the days of an occasion (stage 10, part 16: search_tours.must_include)', () => {
  // 8 March for 7 nights: the departures of the 2nd to the 8th hold it.
  const MARCH = { from: '2027-03-08', to: '2027-03-08' };
  const early = offer({
    hotel: 'k:7',
    region: BELEK,
    checkIn: '2027-02-27',
    nights: 7,
    price: 900,
  });
  const late = offer({ hotel: 'k:8', region: BELEK, checkIn: '2027-03-10', nights: 7, price: 950 });
  const kemerIn = offer({
    hotel: 'k:4',
    region: KEMER,
    checkIn: '2027-03-03',
    nights: 7,
    price: 1_100,
  });
  const sideIn = offer({
    hotel: 'k:5',
    region: SIDE,
    checkIn: '2027-03-05',
    nights: 7,
    price: 1_000,
  });
  const belekIn = offer({
    hotel: 'k:9',
    region: BELEK,
    checkIn: '2027-03-02',
    nights: 7,
    price: 1_200,
  });
  const MARCH_OFFERS = [early, late, kemerIn, sideIn, belekIn];

  it('lists the trips of the direction chosen that hold it, the others beside', () => {
    const scope = aiScope(MARCH_OFFERS, facts, { ...OPTIONS, occasion: MARCH, direction: 'Белек' });
    expect(scope.kind).toBe('offers');
    if (scope.kind !== 'offers') return;
    expect(ids(scope.offers)).toEqual([belekIn.id]);
    expect(ids(scope.beforeNewYear)).toEqual([early.id, late.id]);
    expect(scope.newYearMissed).toBe(false);
    expect(scope.elsewhere).toEqual([]);
  });

  it('missed in the direction chosen: its nearest trips, and the directions where the trips hold it', () => {
    const scope = aiScope(
      MARCH_OFFERS.filter((one) => one !== belekIn),
      facts,
      { ...OPTIONS, occasion: MARCH, direction: 'Белек' },
    );
    expect(scope.kind).toBe('offers');
    if (scope.kind !== 'offers') return;
    expect(scope.newYearMissed).toBe(true);
    expect(ids(scope.offers)).toEqual([early.id, late.id]);
    expect(names(scope.elsewhere)).toEqual(['Сиде', 'Кемер']);
  });
});
