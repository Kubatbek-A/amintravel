import { describe, expect, it } from 'vitest';
import {
  aiScope,
  cheaperBefore,
  directionsOf,
  matchDirection,
  type ScopeFacts,
  tourPlace,
} from './ai-scope.js';

type Offer = ScopeFacts & { id: string };
let made = 0;
const offer = (facts: Partial<ScopeFacts> & Pick<ScopeFacts, 'hotel' | 'price'>): Offer => {
  made += 1;
  return {
    id: `offer-${made}`,
    supplier: 'kompas',
    tour: null,
    resort: '',
    checkIn: '2026-12-28',
    nights: 6,
    ...facts,
  };
};
const facts = (one: Offer): ScopeFacts => one;

const ISTANBUL = 'TR: Стамбул из Бишкека (GDS)';
const ANTALYA = 'TR: Анталия из Бишкека (GDS: Pegasus Airlines прямой рейс)';
const ANTALYA_BLOCK = 'TR: Анталия из Бишкека (BLOCK: Southwind)';

/**
 * The owner's dialogue of 2026-11-18, made smaller: Istanbul (cheaper) and the coast of Antalya at
 * Kompas — two tours of the coast, one of them a block —, and a hotel of the coast at Crystal Bay
 * under a tour of another name (its twin at Kompas has the same key).
 */
const istanbulEarly = offer({
  hotel: 'k:1',
  tour: ISTANBUL,
  resort: 'Султанахмет',
  checkIn: '2026-12-24',
  price: 1_000,
});
const istanbulOver = offer({ hotel: 'k:1', tour: ISTANBUL, resort: 'Султанахмет', price: 1_100 });
const taksim = offer({ hotel: 'k:2', tour: ISTANBUL, resort: 'Таксим', price: 1_200 });
const kemerEarly = offer({
  hotel: 'k:10',
  tour: ANTALYA,
  resort: 'Кемер',
  checkIn: '2026-12-24',
  price: 1_300,
});
const kemerOver = offer({
  hotel: 'k:10',
  tour: ANTALYA,
  resort: 'Кемер',
  checkIn: '2026-12-27',
  nights: 7,
  price: 1_500,
});
const belek = offer({ hotel: 'k:11', tour: ANTALYA, resort: 'Белек', price: 1_700 });
const alanyaBlock = offer({
  hotel: 'k:12',
  tour: ANTALYA_BLOCK,
  resort: 'Аланья',
  checkIn: '2026-12-26',
  nights: 7,
  price: 1_600,
});
const belekCrystal = offer({
  hotel: 'k:11',
  supplier: 'crystalbay',
  tour: 'Antalya for online',
  resort: 'Belek',
  price: 1_650,
});
const OWNER = [
  istanbulEarly,
  istanbulOver,
  taksim,
  kemerEarly,
  kemerOver,
  belek,
  alanyaBlock,
  belekCrystal,
];
const OPTIONS = { newYear: false, direction: null, destination: null, resortsNamed: false };
const ids = (offers: readonly Offer[]) => offers.map((one) => one.id);

describe('the place of a tour, for the customer (stage 10, part 3)', () => {
  it.each([
    [ISTANBUL, 'Стамбул'],
    [ANTALYA, 'Анталия'],
    [ANTALYA_BLOCK, 'Анталия'],
    [
      'TH: Курорты Андаманского моря из Алматы (прилет Пхукет) а/к Sunday Airlines block',
      'Курорты Андаманского моря',
    ],
    ['VN: Фукуок из Бишкека (BLOCK)', 'Фукуок'],
    ['Dynamic Antalya', 'Antalya'],
    ['Dynamic TR: Стамбул из Алматы', 'Стамбул'],
    ['TH: Пхукет, Краби block', 'Пхукет, Краби'],
    ['TH: Пхукет, Краби block +7', 'Пхукет, Краби'],
    ['Antalya for online', 'Antalya for online'],
  ])('%s → %s', (tour, place) => {
    expect(tourPlace(tour)).toBe(place);
  });
});

describe('the directions of a search (stage 10, part 3)', () => {
  it('tells Istanbul from the coast, and makes one direction of the tours of the coast of both suppliers', () => {
    const directions = directionsOf(OWNER, facts);

    expect(
      directions.map((one) => [one.name, one.resorts, one.hotels, one.cheapest.id, one.tours]),
    ).toEqual([
      ['Стамбул', ['Султанахмет', 'Таксим'], 2, istanbulEarly.id, [ISTANBUL]],
      [
        'Анталия',
        // One hotel each, by name in code-unit order: the Latin first.
        ['Belek', 'Аланья', 'Белек', 'Кемер'],
        3,
        kemerEarly.id,
        [ANTALYA, 'Antalya for online', ANTALYA_BLOCK],
      ],
    ]);
  });

  it('names a direction without a tour in Russian by its resort of most hotels', () => {
    const latin = [
      offer({ hotel: 'c:1', tour: 'Bishkek Phu Quoc', resort: 'Фукуок', price: 900 }),
      offer({ hotel: 'c:2', tour: 'Bishkek Phu Quoc', resort: 'Фукуок', price: 950 }),
    ];
    expect(directionsOf(latin, facts).map((one) => one.name)).toEqual(['Фукуок']);
  });

  it('finds the direction the customer chose by its name, a resort or a word of them', () => {
    const directions = directionsOf(OWNER, facts);
    for (const said of [
      'Анталия',
      'Анталья',
      'побережье Антальи',
      'Кемер, Белек, Сиде, Аланья',
      'Алании',
    ]) {
      expect([said, matchDirection(directions, said)?.name]).toEqual([said, 'Анталия']);
    }
    expect(matchDirection(directions, 'в Стамбуле')?.name).toBe('Стамбул');
    expect(matchDirection(directions, 'Турция')).toBeUndefined();
    expect(matchDirection(directions, 'Каппадокия')).toBeUndefined();
  });

  it('finds a direction by the place in the brackets of its tour too (a tour «… (прилет Пхукет)»)', () => {
    const andaman = offer({
      hotel: 't:1',
      tour: 'TH: Курорты Андаманского моря из Алматы (прилет Пхукет) а/к Sunday Airlines block',
      resort: 'Карон',
      price: 1_000,
    });
    const gulf = offer({
      hotel: 't:2',
      tour: 'TH: Курорты Сиамского залива, Бангкок из Алматы (прилет Бангкок)',
      resort: 'Центральная Паттайя',
      price: 1_100,
    });
    const directions = directionsOf([andaman, gulf], facts);

    expect(matchDirection(directions, 'Пхукет')?.name).toBe('Курорты Андаманского моря');
    expect(matchDirection(directions, 'Бангкок')?.name).toBe('Курорты Сиамского залива, Бангкок');
    expect(matchDirection(directions, 'побережье')).toBeUndefined();
  });
});

describe('what the AI’s list is made of (stage 10, part 3)', () => {
  it('asks the direction when the customer named only the country, by the trips over the New Year when asked', () => {
    const scope = aiScope(OWNER, facts, { ...OPTIONS, newYear: true });

    expect(scope.kind).toBe('directions');
    if (scope.kind !== 'directions') return;
    expect(
      scope.directions.map((one) => [one.name, one.cheapest.id, ids(one.offers), one.hotels]),
    ).toEqual([
      ['Стамбул', istanbulOver.id, ids([istanbulOver, taksim]), 2],
      ['Анталия', kemerOver.id, ids([kemerOver, belek, alanyaBlock, belekCrystal]), 3],
    ]);
    expect(scope.newYearMissed).toBe(false);
    expect(scope.directionUnknown).toBe(false);
  });

  it('lists the direction chosen, the trips over the New Year, and gives the departures before the holiday of it', () => {
    for (const asked of [
      { direction: 'Анталия' },
      { direction: 'побережье Антальи (Кемер, Белек)' },
      { destination: 'Анталья' },
      { direction: 'Каппадокия', destination: 'Анталья' },
    ]) {
      const scope = aiScope(OWNER, facts, { ...OPTIONS, newYear: true, ...asked });
      expect([asked, scope.kind]).toEqual([asked, 'offers']);
      if (scope.kind !== 'offers') continue;
      expect(ids(scope.offers)).toEqual(ids([kemerOver, belek, alanyaBlock, belekCrystal]));
      expect(scope.direction?.name).toBe('Анталия');
      expect(ids(scope.beforeNewYear)).toEqual([kemerEarly.id]);
    }
  });

  it('asks again when the direction passed is none of them, and never when the customer named resorts', () => {
    const unknown = aiScope(OWNER, facts, { ...OPTIONS, direction: 'Каппадокия' });
    expect(unknown.kind === 'directions' && unknown.directionUnknown).toBe(true);

    const named = aiScope(OWNER, facts, { ...OPTIONS, resortsNamed: true });
    expect(named.kind).toBe('offers');
    if (named.kind === 'offers') expect(ids(named.offers)).toEqual(ids(OWNER));
  });

  it('asks nothing in a country of one direction: every offer, as before', () => {
    const coast = [kemerEarly, kemerOver, belek, alanyaBlock, belekCrystal];
    const scope = aiScope(coast, facts, OPTIONS);

    expect(scope.kind).toBe('offers');
    if (scope.kind !== 'offers') return;
    expect(ids(scope.offers)).toEqual(ids(coast));
    expect(scope.direction).toBeUndefined();
    expect(scope.beforeNewYear).toEqual([]);
    // Offers without a tour (another kind of supplier): one direction.
    const plain = [
      offer({ hotel: 'x:1', price: 1 }),
      offer({ hotel: 'x:2', price: 2, resort: 'Кемер' }),
    ];
    expect(aiScope(plain, facts, OPTIONS).kind).toBe('offers');
  });

  it('lists the trips back before the holiday when none holds the New Year, and says so', () => {
    const early = [istanbulEarly, kemerEarly];
    const scope = aiScope(early, facts, { ...OPTIONS, newYear: true, direction: 'Кемер' });

    expect(scope.kind).toBe('offers');
    if (scope.kind !== 'offers') return;
    expect(scope.newYearMissed).toBe(true);
    expect(ids(scope.offers)).toEqual([kemerEarly.id]);
    expect(scope.beforeNewYear).toEqual([]);
  });

  it('lists the departures before the holiday of the direction chosen when only another has trips over it, and asks again when the direction is none', () => {
    const early = [istanbulOver, taksim, kemerEarly];
    const chosen = aiScope(early, facts, { ...OPTIONS, newYear: true, direction: 'Анталия' });

    expect(chosen.kind).toBe('offers');
    if (chosen.kind !== 'offers') return;
    expect(ids(chosen.offers)).toEqual([kemerEarly.id]);
    expect(chosen.direction?.name).toBe('Анталия');
    expect(chosen.newYearMissed).toBe(true);
    expect(chosen.beforeNewYear).toEqual([]);

    const unknown = aiScope(early, facts, { ...OPTIONS, newYear: true, direction: 'Каппадокия' });
    expect(unknown.kind).toBe('directions');
    if (unknown.kind !== 'directions') return;
    expect(unknown.directionUnknown).toBe(true);
    expect(unknown.directions.map((one) => one.name)).toEqual(['Стамбул', 'Анталия']);
  });

  it('tells the price before the holiday only when it is a tenth cheaper than the list at least', () => {
    expect(cheaperBefore(900, [1_000, 1_200])).toBe(true);
    expect(cheaperBefore(901, [1_000, 1_200])).toBe(false);
    expect(cheaperBefore(100, [])).toBe(false);
  });
});
