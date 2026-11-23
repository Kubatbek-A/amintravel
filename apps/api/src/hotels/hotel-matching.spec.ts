import { describe, expect, it } from 'vitest';
import {
  type CatalogHotel,
  coreKey,
  distanceKm,
  groupCopies,
  hotelNameKeys,
  looseKey,
  matchHotels,
  MatchingKnowledge,
  nameVariants,
  pageIsOfHotel,
  starsAgree,
  starsRange,
  strictKey,
} from './hotel-matching.js';

const KOMPAS = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e01';
const CRYSTAL = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e02';

const twin = (
  externalId: string,
  name: string,
  changes: Partial<CatalogHotel> = {},
): CatalogHotel => ({
  supplierId: KOMPAS,
  externalId,
  name,
  latinName: null,
  stars: '****',
  country: 'Китай',
  resort: 'Хайнань',
  latitude: null,
  longitude: null,
  ...changes,
});
const hotel = (
  externalId: string,
  name: string,
  changes: Partial<CatalogHotel> = {},
): CatalogHotel => twin(externalId, name, { supplierId: CRYSTAL, stars: '4*', ...changes });

/** A hotel of Kompas in Vietnam as the listing of 2026-10-28 shows it (`$S/match-diag.out`). */
const vn = (externalId: string, name: string, stars: string, resort: string): CatalogHotel =>
  twin(externalId, name, { country: 'Вьетнам', stars, resort });
/** A hotel of Crystal Bay in Vietnam. */
const cb = (externalId: string, name: string, stars: string, resort: string): CatalogHotel =>
  hotel(externalId, name, { country: 'Вьетнам', stars, resort });

/**
 * What the pairs of the first nights teach about Vietnam: «phu», «quoc», «nha», «trang» are
 * place words (two pairs each), «Куа Дуонг» and «Cua Duong» are one area (two pairs).
 */
const vietnam = MatchingKnowledge.learn(
  [
    {
      hotel: cb('901', 'Milana Beach Resort & Spa', '4*', 'Фукуок'),
      twin: vn('1', 'Milana Beach Resort & Spa Phu Quoc', '4*', 'Фукуок'),
    },
    {
      hotel: cb('902', 'Lahana Resort', '4*', 'Фукуок'),
      twin: vn('2', 'Lahana Resort & Spa Phu Quoc', '4*', 'Фукуок'),
    },
    {
      hotel: cb('903', 'Nalicas Hotel', '3*', 'Нячанг'),
      twin: vn('3', 'Nalicas Hotel Nha Trang,', '3*', 'Нячанг'),
    },
    {
      hotel: cb('904', 'Lemore Hotel', '4*', 'Нячанг'),
      twin: vn('4', 'LeMore Hotel Nha Trang,', '4*', 'Нячанг'),
    },
    {
      hotel: cb('905', 'Sea Sense Resort & Spa', '4*', 'Куа Дуонг'),
      twin: vn('5', 'Sea Sense Resort & Spa', '4*', 'Cua Duong'),
    },
    {
      hotel: cb('906', 'Vela Phu Quoc Resort', '3*', 'Куа Дуонг'),
      twin: vn('6', 'Vela Phu Quoc Resort', '3*', 'Cua Duong'),
    },
  ],
  [],
);

describe('the keys of the name of a hotel (stage 6, parts 5c and 5f)', () => {
  it('splits a former name off and keeps both', () => {
    expect(nameVariants('Park Regency (ex. Hyatt Regency) 5*')).toEqual([
      'Park Regency 5*',
      'Hyatt Regency',
    ]);
    expect(nameVariants('Sunny Bay ex Sea View Hotel')).toEqual(['Sunny Bay', 'Sea View Hotel']);
    expect(nameVariants('Tianze Beach Resort')).toEqual(['Tianze Beach Resort']);
  });

  it('compares names without case, stars, punctuation and the words everyone has', () => {
    expect(strictKey('The Palmy Phu Quoc Resort & Spa 4*')).toBe('thepalmyphuquocresortspa');
    expect(strictKey('TIANZE BEACH RESORT (*****)')).toBe('tianzebeachresort');
    expect(strictKey('Annova Nha Trang Hotel*')).toBe('annovanhatranghotel');
    expect(looseKey('The Palmy Phu Quoc Resort & Spa')).toBe('palmyphuquoc');
    expect(looseKey('Sunny Bay Hotel')).toBe('sunnybay');
    // Too short to tell hotels apart: no loose key.
    expect(looseKey('Rixos Hotel')).toBeUndefined();
    const keys = hotelNameKeys('Park Regency (ex. Hyatt Regency) 5*', 'Park Regency Sharjah');
    expect([...keys.strict]).toEqual(['parkregency', 'hyattregency', 'parkregencysharjah']);
    expect([...keys.loose]).toEqual(['parkregency', 'hyattregency', 'parkregencysharjah']);
    expect([...keys.core]).toEqual(['parkregency', 'hyattregency', 'parkregencysharjah']);
  });

  it('builds the core key without the place words of the country, the words in one order', () => {
    const phuQuoc = new Set(['phu', 'quoc']);
    expect(coreKey('Champton Hotel Nha Trang')).toBe('champtonnhatrang');
    expect(coreKey('Champton Nha Trang Hotel')).toBe('champtonnhatrang');
    expect(coreKey('La Mer Phu Quoc Resort', phuQuoc)).toBe('lamer');
    expect(coreKey('La Mer Resort', phuQuoc)).toBe('lamer');
    expect(coreKey('CASEPIA Hotel Phu Quoc', phuQuoc)).toBe('casepia');
    // Four letters tell nothing: no core key.
    expect(coreKey('Boss Hotel Phu Quoc', phuQuoc)).toBeUndefined();
    const nhaTrang = new Set(['nha', 'trang']);
    expect(coreKey('Villa Le Corail - A Gran Melia Nha Trang', nhaTrang)).toBe(
      'acorailgranlemeliavilla',
    );
    expect(coreKey('Villa Le Corail, a Gran Melia Hotel', nhaTrang)).toBe(
      'acorailgranlemeliavilla',
    );
    expect([...hotelNameKeys('Daisy Resort Phu Quoc', null, phuQuoc).core]).toEqual(['daisy']);
  });

  it('reads «N*+» as N to N+1 and lets two categories agree when their ranges meet', () => {
    expect(starsRange('3*+')).toEqual({ from: 3, to: 4 });
    expect(starsRange('4+')).toEqual({ from: 4, to: 5 });
    expect(starsRange('5*+')).toEqual({ from: 5, to: 5 });
    expect(starsRange('****')).toEqual({ from: 4, to: 4 });
    expect(starsRange('4*')).toEqual({ from: 4, to: 4 });
    expect(starsRange('HV-1')).toBeUndefined();
    expect(starsRange(null)).toBeUndefined();
    expect(starsAgree('3*+', '4*')).toBe(true);
    expect(starsAgree('3*+', '3*')).toBe(true);
    expect(starsAgree('3*+', '5*')).toBe(false);
    expect(starsAgree('4*', '5*')).toBe(false);
    expect(starsAgree('4*', '5*', 1)).toBe(true);
    expect(starsAgree('3*', '5*', 1)).toBe(false);
    expect(starsAgree('4*', null)).toBe(true);
    expect(starsAgree(null, 'HV-1')).toBe(true);
  });

  it('measures the distance between two hotels in kilometres', () => {
    expect(
      distanceKm(
        { latitude: 18.2532, longitude: 109.5002 },
        { latitude: 18.2532, longitude: 109.5002 },
      ),
    ).toBe(0);
    expect(
      Math.round(
        distanceKm(
          { latitude: 18.2532, longitude: 109.5002 },
          { latitude: 18.26, longitude: 109.52 },
        ),
      ),
    ).toBe(2);
  });
});

describe('the copies of a hotel inside one catalog (part 5f)', () => {
  it('groups the hotels of a country with one name but for the punctuation; the weightiest copy stands for them, then the smaller id', () => {
    const groups = groupCopies(
      [
        vn('12', 'Annova Nha Trang Hotel,', '*****', 'Нячанг'),
        vn('7', 'Annova Nha Trang Hotel*', '*****', 'Нячанг'),
        vn('30', 'Famiana Resort & Spa Phu Quoc', '****', 'Duong To'),
        vn('31', 'Famiana Resort & Spa Phu Quoc#', '****', 'Duong To'),
        vn('29', 'Famiana Resort & Spa Phu Quoc,', '****', 'Фукуок'),
        vn('40', 'Herbal Resort', '3*+', 'Cua Duong'),
        vn('41', 'Herbal Resort,', '4*', 'Фукуок'),
        // Two stars apart: not a copy.
        vn('50', 'Paralia Phu Quoc Hotel', '***', 'An Thoi'),
        vn('51', 'Paralia Phu Quoc Hotel#', '*****', 'An Thoi'),
        // Another country: not a copy.
        vn('60', 'Tahiti Resort', '****', 'Duong Dong'),
        twin('61', 'Tahiti Resort', { country: 'Таиланд', resort: 'Пхукет' }),
        vn('70', 'Lone Hotel', '***', 'Нячанг'),
      ],
      (found) => (found.externalId === '31' ? 4 : 0),
    );

    expect(
      groups.map((group) => [
        group.representative.externalId,
        group.copies.map((copy) => copy.externalId),
      ]),
    ).toEqual([
      ['7', ['12']],
      ['31', ['29', '30']],
      ['40', ['41']],
    ]);
    expect(groupCopies([], () => 0)).toEqual([]);
  });
});

describe('what the pairs and the copies teach (MatchingKnowledge, part 5f)', () => {
  it('learns the place words of a country: the words paired names differ by, seen in two pairs', () => {
    const knowledge = MatchingKnowledge.learn(
      [
        {
          hotel: cb('1', 'Milana Beach Resort & Spa', '4*', 'Фукуок'),
          twin: vn('2', 'Milana Beach Resort & Spa Phu Quoc', '4*', 'Фукуок'),
        },
        {
          hotel: cb('3', 'Lahana Resort', '4*', 'Фукуок'),
          twin: vn('4', 'Lahana Resort & Spa Phu Quoc', '4*', 'Фукуок'),
        },
        // Seen once: not a place word.
        {
          hotel: cb('5', 'Novotel Nha Trang', '4*', 'Нячанг'),
          twin: vn('6', 'Novotel Nha Trang Hotel', '4*', 'Нячанг'),
        },
        {
          hotel: cb('7', 'Amerys Boutique Hotel Phu Quoc', '4*+', 'Фукуок'),
          twin: vn('8', 'AMERYS Hotel Phu Quoc,', '4*', 'Фукуок'),
        },
      ],
      [],
    );

    expect([...knowledge.placeWords('вьетнам')]).toEqual(['phu', 'quoc']);
    expect([...knowledge.placeWords('Вьетнам')]).toEqual(['phu', 'quoc']);
    expect(knowledge.placeWords('Китай').size).toBe(0);
    expect(knowledge.summary()).toEqual({ placeWords: 2, areas: 0 });
    expect([...vietnam.placeWords('Вьетнам')]).toEqual(['phu', 'quoc', 'nha', 'trang']);
  });

  it('learns the place words of a country from its catalog: the words of a quarter of the names of a resort of 20 hotels or more', () => {
    const phuQuoc = [
      ...Array.from({ length: 6 }, (_, index) =>
        vn(`p${index}`, `Hotel ${'abcdef'[index]}lpha Phu Quoc`, '4*', 'Фукуок'),
      ),
      ...Array.from({ length: 4 }, (_, index) =>
        vn(`v${index}`, `Vinpearl ${'abcd'[index]}mber`, '5*', 'Фукуок'),
      ),
      ...Array.from({ length: 10 }, (_, index) =>
        vn(`o${index}`, `${'abcdefghij'[index]}tar`, '3*', 'Фукуок'),
      ),
    ];
    // A resort of fewer than 20 hotels teaches nothing, however often a word comes.
    const muiNe = Array.from({ length: 10 }, (_, index) =>
      vn(`m${index}`, `Mui Ne ${'abcdefghij'[index]}ay`, '3*', 'Муйне'),
    );
    const knowledge = MatchingKnowledge.learn([], [], [...phuQuoc, ...muiNe]);

    expect([...knowledge.placeWords('Вьетнам')].sort()).toEqual(['phu', 'quoc']);
    expect(knowledge.summary()).toEqual({ placeWords: 2, areas: 0 });
    expect(
      matchHotels(
        [cb('1', 'Casepia Hotel', '3*', 'Фукуок')],
        [vn('2', 'CASEPIA Hotel Phu Quoc', '3*', 'Фукуок')],
        knowledge,
      ).matched.map((found) => found.twin.externalId),
    ).toEqual(['2']);
  });

  it('joins the resorts seen together twice into one area — the copies of a hotel, the pairs — and keeps the rest apart', () => {
    const knowledge = MatchingKnowledge.learn(
      [
        {
          hotel: cb('1', 'Sea Sense Resort & Spa', '4*', 'Куа Дуонг'),
          twin: vn('2', 'Sea Sense Resort & Spa', '4*', 'Cua Duong'),
        },
        {
          hotel: cb('3', 'Vela Phu Quoc Resort', '3*', 'Куа Дуонг'),
          twin: vn('4', 'Vela Phu Quoc Resort', '3*', 'Cua Duong'),
        },
        // One pair alone (and a wrong one): not an area.
        {
          hotel: cb('5', 'Boss Hotel', '3*', 'Нячанг'),
          twin: vn('6', 'Boss Hotel Phu Quoc', '3*+', 'Ganh Dau'),
        },
      ],
      [
        {
          representative: vn('10', 'Famiana Resort & Spa Phu Quoc', '4*', 'Duong To'),
          copies: [vn('11', 'Famiana Resort & Spa Phu Quoc,', '4*', 'Фукуок')],
        },
        {
          representative: vn('12', 'Qualia Resort Phu Quoc', '3*', 'Duong To'),
          copies: [vn('13', 'Qualia Resort Phu Quoc,', '3*', 'Фукуок')],
        },
        {
          representative: vn('14', 'Wyndham Grand Phu Quoc Resort', '5*', 'Ganh Dau'),
          copies: [vn('15', 'Wyndham Grand Phu Quoc Resort,', '5*', 'Фукуок')],
        },
        {
          representative: vn('16', 'Vinpearl Wonderworld Phu Quoc', '5*', 'Ganh Dau'),
          copies: [vn('17', 'Vinpearl Wonderworld Phu Quoc,', '5*', 'Фукуок')],
        },
      ],
    );

    expect(knowledge.sameArea('Вьетнам', 'Куа Дуонг', 'Cua Duong')).toBe(true);
    expect(knowledge.sameArea('Вьетнам', 'Duong To', 'Ganh Dau')).toBe(true);
    expect(knowledge.sameArea('Вьетнам', 'Фукуок', 'ФУКУОК ')).toBe(true);
    expect(knowledge.sameArea('Вьетнам', 'Нячанг', 'Ganh Dau')).toBe(false);
    expect(knowledge.sameArea('Вьетнам', 'Куа Дуонг', 'Фукуок')).toBe(false);
    expect(knowledge.sameArea('Вьетнам', 'Да Нанг', 'Нячанг')).toBe(false);
    expect(knowledge.sameArea('Вьетнам', null, 'Фукуок')).toBeUndefined();
    expect(knowledge.sameArea('Вьетнам', 'Фукуок', null)).toBeUndefined();
    expect(knowledge.sameArea('Таиланд', 'Куа Дуонг', 'Cua Duong')).toBe(false);
    expect(knowledge.summary()).toEqual({ placeWords: 0, areas: 2 });
  });
});

describe('the matching of the hotels of two suppliers', () => {
  it('pairs the same name in the same country, and a former name', () => {
    const outcome = matchHotels(
      [hotel('71', 'Tianze Beach Resort 4*'), hotel('72', 'Hyatt Regency Sharjah')],
      [twin('1', 'Tianze Beach Resort'), twin('2', 'Park Regency (ex. Hyatt Regency Sharjah)')],
    );

    expect(outcome.matched.map((m) => [m.hotel.externalId, m.twin.externalId, m.score])).toEqual([
      ['71', '1', 1],
      ['72', '2', 1],
    ]);
    expect(outcome).toMatchObject({ ambiguous: 0, unmatched: 0, countriesWithoutTwin: 0 });
  });

  it('pairs by the loose name when the resort agrees, not when the stars differ or the hotels are far apart', () => {
    const outcome = matchHotels(
      [
        hotel('71', 'Sunny Bay Hotel & Resort'),
        hotel('72', 'Blue Lagoon Resort', { stars: '5*' }),
        hotel('73', 'Green Hill Hotel', { latitude: 18.25, longitude: 109.5 }),
      ],
      [
        twin('1', 'Sunny Bay Resort'),
        twin('2', 'Blue Lagoon Hotel', { stars: '****' }),
        twin('3', 'Green Hill Resort', { latitude: 18.35, longitude: 109.6 }),
      ],
    );

    expect(outcome.matched.map((m) => [m.hotel.externalId, m.twin.externalId, m.score])).toEqual([
      ['71', '1', 0.9],
    ]);
    expect(outcome).toMatchObject({ ambiguous: 0, unmatched: 2 });
  });

  it('leaves two candidates alike unmatched, and takes the one the resort or the place tells apart', () => {
    const alike = matchHotels(
      [hotel('71', 'Sunrise Resort', { resort: null })],
      [
        twin('1', 'Sunrise Hotel', { resort: null }),
        twin('2', 'Sunrise Resort Hotel', { resort: null }),
      ],
    );
    expect(alike).toMatchObject({ matched: [], ambiguous: 1, unmatched: 0 });

    const told = matchHotels(
      [hotel('71', 'Sunrise Resort', { resort: 'Санья' })],
      [
        twin('1', 'Sunrise Hotel', { resort: 'Хайкоу' }),
        twin('2', 'Sunrise Resort Hotel', { resort: 'Санья' }),
      ],
    );
    expect(told.matched.map((m) => [m.twin.externalId, m.score])).toEqual([['2', 0.9]]);

    const near = matchHotels(
      [hotel('71', 'Sunrise Resort', { resort: null, latitude: 18.25, longitude: 109.5 })],
      [
        twin('1', 'Sunrise Hotel', { resort: null, latitude: 18.2501, longitude: 109.5001 }),
        twin('2', 'Sunrise Resort Hotel', { resort: null, latitude: 18.31, longitude: 109.5 }),
      ],
    );
    expect(near.matched.map((m) => [m.twin.externalId, m.score])).toEqual([['1', 0.9]]);
  });

  it('never pairs across countries, and counts the countries the other supplier does not sell', () => {
    const outcome = matchHotels(
      [
        hotel('71', 'Tianze Beach Resort'),
        hotel('72', 'Tianze Beach Resort', { country: 'Вьетнам' }),
      ],
      [twin('1', 'Tianze Beach Resort', { country: 'китай' })],
    );

    expect(outcome.matched.map((m) => [m.hotel.externalId, m.twin.externalId])).toEqual([
      ['71', '1'],
    ]);
    expect(outcome).toMatchObject({ unmatched: 1, countriesWithoutTwin: 1 });
  });

  it('pairs the listing of 2026-10-28: the copies collapsed, a town added, the words in another order, «3*+», an area learnt', () => {
    const all = [
      vn('1', 'Annova Nha Trang Hotel,', '*****', 'Нячанг'),
      vn('2', 'Annova Nha Trang Hotel*', '*****', 'Нячанг'),
      vn('3', 'CASEPIA Hotel Phu Quoc', '***', 'Фукуок'),
      vn('4', 'La Mer Phu Quoc Resort', '***', 'Фукуок'),
      vn('5', 'Villa Le Corail, a Gran Melia Hotel,', '*****', 'Нячанг'),
      vn('6', 'Elite Hotel Nha Trang,', '****', 'Нячанг'),
      vn('7', 'Grand Ocean Bay Phu Quoc Resort and Spa', '*****', 'Cua Duong'),
      vn('8', 'Ocean Bay Resort & Spa Phu Quoc', '*****', 'Cua Duong'),
      vn('9', 'Champton Nha Trang Hotel,', '*****', 'Нячанг'),
      vn('10', 'Venue Hotel Nha Trang,', '***', 'Нячанг'),
    ];
    const groups = groupCopies(all, () => 0);
    const copies = new Set(groups.flatMap((group) => group.copies.map((c) => c.externalId)));
    const representatives = all.filter((found) => !copies.has(found.externalId));

    const outcome = matchHotels(
      [
        cb('71', 'Annova Nha Trang Hotel', '5*', 'Нячанг'),
        cb('72', 'Casepia Hotel', '3*', 'Фукуок'),
        cb('73', 'La Mer Resort', '3*', 'Фукуок'),
        cb('74', 'Villa Le Corail - A Gran Melia Nha Trang', '5*', 'Нячанг'),
        cb('75', 'Elite Hotel Nha Trang', '3*+', 'Нячанг'),
        cb('76', 'Grand Ocean Bay Resort Phu Quoc', '5*', 'Куа Дуонг'),
        cb('77', 'Ocean Bay Resort Phu Quoc', '5*', 'Куа Дуонг'),
        // One star apart without a «+»: left alone.
        cb('78', 'Champton Hotel Nha Trang', '4*', 'Нячанг'),
        cb('79', 'Venue Hotel', '3*', 'Нячанг'),
      ],
      representatives,
      vietnam,
    );

    expect(representatives.map((found) => found.externalId)).toEqual([
      '1',
      '3',
      '4',
      '5',
      '6',
      '7',
      '8',
      '9',
      '10',
    ]);
    expect(outcome.matched.map((m) => [m.hotel.externalId, m.twin.externalId, m.score])).toEqual([
      ['71', '1', 1],
      ['72', '3', 0.85],
      ['73', '4', 0.85],
      ['74', '5', 0.85],
      ['75', '6', 1],
      ['76', '7', 0.9],
      ['77', '8', 0.9],
      ['79', '10', 0.85],
    ]);
    expect(outcome).toMatchObject({ ambiguous: 0, unmatched: 1, countriesWithoutTwin: 0 });
  });

  it('never pairs the danger cases of the listing: a namesake in another area, a town in the name, one star apart, a roulette', () => {
    const outcome = matchHotels(
      [
        cb('71', 'Boss Hotel', '3*', 'Нячанг'),
        cb('72', 'Grand Tourane', '5*', 'Да Нанг'),
        cb('73', 'Monaco Danang Hotel', '3*', 'Да Нанг'),
        cb('74', 'Muong Thanh Luxury Khanh Hoa Hotel', '5*', 'Нячанг'),
        cb('75', 'Hermes Hotel', '3*', 'Нячанг'),
        cb('76', 'Ocean Bay Resort Phu Quoc', '5*', 'Куа Дуонг'),
        cb('77', 'ROULETTE 3* PHU QUOC', '3*', 'Фукуок'),
        cb('78', 'Venue Hotel', '3*', 'Нячанг'),
      ],
      [
        vn('1', 'Boss Hotel Phu Quoc', '3*+', 'Ganh Dau'),
        vn('2', 'Grand Tourane Nha Trang Hotel,', '4*+', 'Нячанг'),
        vn('3', 'Monaco Hotel', '***', 'Фукуок'),
        vn('4', 'Muong Thanh Luxury Phu Quoc Hotel', '****', 'Duong To'),
        vn('5', 'Muong Thanh Luxury Nha Trang Hotel,', '*****', 'Нячанг'),
        vn('6', 'Hermes Hotel Nha Trang,', '****', 'Нячанг'),
        vn('7', 'Grand Ocean Bay Phu Quoc Resort and Spa', '*****', 'Cua Duong'),
        // The same core («venue») in another area: not the hotel.
        vn('8', 'Venue Hotel Phu Quoc', '***', 'Duong Dong'),
      ],
      vietnam,
    );

    expect(outcome.matched).toEqual([]);
    expect(outcome).toMatchObject({ ambiguous: 0, unmatched: 8, countriesWithoutTwin: 0 });
  });
});

describe('pageIsOfHotel', () => {
  const ours = { name: 'Milana Beach Resort & Spa,', latinName: null, stars: '4*' };

  it('takes the page whose heading adds the town to the name, with the same stars', () => {
    expect(pageIsOfHotel(ours, { name: 'Milana Beach Resort & Spa Phu Quoc', stars: 4 })).toBe(
      true,
    );
    expect(pageIsOfHotel(ours, { name: 'Milana Beach Resort & Spa Phu Quoc', stars: null })).toBe(
      true,
    );
    expect(pageIsOfHotel(ours, { name: 'Milana Beach Resort & Spa', stars: 5 })).toBe(true);
  });

  it('refuses another hotel, and a longer name with other stars', () => {
    expect(pageIsOfHotel(ours, { name: 'Sunny Bay Resort', stars: 4 })).toBe(false);
    expect(pageIsOfHotel(ours, { name: 'Milana Beach Resort & Spa Phu Quoc', stars: 5 })).toBe(
      false,
    );
    expect(
      pageIsOfHotel(
        { name: 'Rixos', latinName: null, stars: '5*' },
        { name: 'Rixos Premium Belek', stars: 5 },
      ),
    ).toBe(false);
  });

  it('takes the same words in another order, «Hotel» and «Resort» aside, when the stars agree (stage 10, part 23)', () => {
    const harman = { name: 'Harman Hotel Sanya', latinName: null, stars: '4*' };

    expect(pageIsOfHotel(harman, { name: 'Sanya Harman Resort', stars: 4 })).toBe(true);
    expect(pageIsOfHotel(harman, { name: 'Sanya Harman Resort & Spa', stars: null })).toBe(true);
    expect(
      pageIsOfHotel(
        { name: 'Отель Harman Sanya', latinName: null, stars: null },
        { name: 'Sanya Harman Resort', stars: 4 },
      ),
    ).toBe(true);
    // Other stars, another word, a word fewer: not the hotel.
    expect(pageIsOfHotel(harman, { name: 'Sanya Harman Resort', stars: 5 })).toBe(false);
    expect(pageIsOfHotel(harman, { name: 'Sanya Harman Bay Resort', stars: 4 })).toBe(false);
    expect(pageIsOfHotel(harman, { name: 'Sanya Resort', stars: 4 })).toBe(false);
    expect(pageIsOfHotel(harman, { name: 'Sunny Bay Resort', stars: 4 })).toBe(false);
  });
});
