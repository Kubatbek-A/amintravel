import type { OfferChoice } from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import { instagramPlain } from '../channels/instagram/instagram-plain.js';
import {
  airlineOf,
  beachLineText,
  choiceLine,
  customerLink,
  flightClassWords,
  fromCity,
  INSTAGRAM_LIST_QUESTION,
  type ListedOffer,
  listedChoiceLine,
  mealWords,
  nightsWords,
  offerList,
  offerListText,
  partyWords,
  ratingLine,
  PRICE_LINE,
  roomForWords,
} from './offer-list.js';
import { ROOMS_RAW_KEY } from './room-search.js';

/** An offer of a list: the owner's case of 2026-10-28 (Хайнань from Алматы) unless changed. */
const offer = (extra: Partial<ListedOffer> = {}): ListedOffer => ({
  id: 'ssaw',
  index: 1,
  hotelName: 'SSAW Boutique Hotel',
  stars: 4,
  resortName: 'Дадунхай',
  room: 'Deluxe Twin bed Room',
  meal: 'BB',
  checkIn: '2026-12-28',
  nights: 8,
  adults: 2,
  childrenAges: [7],
  price: 4_212,
  currency: 'USD',
  raw: {
    tour: 'HN: Санья из Алматы (BLOCK: Air Astana)',
    placement: 'DBL+EXB',
    checkOut: '2027-01-05',
    hotelNights: 8,
    flightClass: 'ECONOM',
  },
  ...extra,
});
const TIANZE = offer({
  id: 'tianze',
  index: 2,
  hotelName: 'TIANZE BEACH RESORT*',
  resortName: 'Санья бэй',
  room: 'POOL VIEW GARDEN ROOM',
  price: 4_209.4,
});
const LINKS = new Map([
  ['ssaw', 'https://www.booking.com/hotel/cn/ssaw-boutique-sanya.html?aid=304142&label=share'],
  ['tianze', 'https://kompastour.com/kg/rus/country/china/hainan/tianze_beach_resort/#photos'],
]);

describe('the list of the offers a customer gets (stage 6, part 5g)', () => {
  it('writes the hotels in the agency’s style: the head, then «№n», the supplier’s words, the price and one short link', () => {
    const text = offerListText({
      kind: 'hotels',
      offers: [offer(), TIANZE],
      links: LINKS,
      place: 'хайнань',
      departure: 'Алматы',
    });

    expect(text).toBe(
      [
        '28.12.2026-05.01.2027',
        'Хайнань из Алматы',
        // Stage 10, part 32a: the airline and its class; what is included — by the supplier's package.
        '✈️ Air Astana, эконом',
        '🍽️ питание на базе завтрака',
        '📆 9 дней / 8 ночей',
        '👫 2 взрослых, 1 ребёнок (7 лет)',
        PRICE_LINE,
        '',
        '№1 SSAW Boutique Hotel 4* (Дадунхай)',
        'BB    Deluxe Twin bed Room / DBL+EXB',
        '4 212 USD',
        'https://www.booking.com/hotel/cn/ssaw-boutique-sanya.html',
        '',
        '№2 Tianze Beach Resort 4* (Санья бэй)',
        'BB    Pool View Garden Room / DBL+EXB',
        '4 209 USD',
        'https://kompastour.com/kg/rus/country/china/hainan/tianze_beach_resort/',
      ].join('\n'),
    );
    expect(PRICE_LINE).toBe('💰 цены актуальны на момент просчёта');
  });

  it('numbers the offers by their places in the current list, in order, whatever order they come in', () => {
    const list = offerList({
      kind: 'hotels',
      offers: [TIANZE, offer()],
      links: new Map(),
      place: 'Китай',
      departure: null,
    });

    expect(list).toMatchObject({ kind: 'hotels', count: 2 });
    const numbers = [...list!.text.matchAll(/^№(\d+) /gmu)].map((match) => Number(match[1]));
    expect(numbers).toEqual([1, 2]);
    expect(list!.text).toContain('\nКитай\n');
    // No link of a hotel — no line of a link; never a link of a tour.
    expect(list!.text).not.toContain('http');
    expect(
      offerList({ kind: 'hotels', offers: [], links: new Map(), place: null, departure: null }),
    ).toBeNull();
  });

  it('moves the dates and the nights to the lines of the offers when they differ, and says the meals differ', () => {
    const text = offerListText({
      kind: 'hotels',
      offers: [
        offer({
          checkIn: '2026-11-15',
          nights: 6,
          meal: 'AI',
          raw: { tour: 'TR: Анталья из Бишкека', hotelNights: 5 },
        }),
        offer({ id: 'b', index: 2, checkIn: '2026-11-20', nights: 7, meal: 'HB', raw: {} }),
      ],
      links: new Map(),
      place: 'Турция',
      departure: 'Бишкек',
    });

    const lines = text.split('\n');
    expect(lines.slice(0, 2)).toEqual(['Вылет с 15.11.2026 по 20.11.2026', 'Турция из Бишкека']);
    // Stage 10, part 32a: no airline — no line of the flight.
    expect(lines.some((line) => line.startsWith('✈️'))).toBe(false);
    expect(lines).toContain('🍽️ питание - у каждого варианта своё, указано в его строке');
    expect(text).not.toContain('📆');
    expect(lines).toContain(
      '📅 15.11.2026-21.11.2026, 7 дней / 6 ночей (в отеле 5 ночей - перелёт ночной)',
    );
    expect(lines).toContain('📅 20.11.2026-27.11.2026, 8 дней / 7 ночей');
    expect(lines).toContain('AI    Deluxe Twin bed Room');
    expect(lines).toContain('HB    Deluxe Twin bed Room');
  });

  it('writes the variants of one hotel with the hotel and its link once, and each variant by its room', () => {
    const milana = (id: string, index: number, room: string, meal: string, placement: string) =>
      offer({
        id,
        index,
        hotelName: 'Milana Beach Resort & Spa',
        resortName: 'Фукуок',
        room,
        meal,
        checkIn: '2026-12-17',
        nights: 7,
        childrenAges: [4],
        price: index === 1 ? 2_296 : 2_355,
        raw: { tour: 'VN: Фукуок из Бишкека (BLOCK: Vietjet Air)', placement },
      });
    const link = 'https://www.booking.com/hotel/vn/milana.html';

    const list = offerList({
      kind: 'variants',
      offers: [
        milana('v1', 1, 'GARDEN BUNGALOW', 'BB', '2 ADL + 1 CHD'),
        milana('v2', 2, 'SEA VIEW BUNGALOW', 'HB', '2 ADL + 1 CHD EXB'),
      ],
      links: new Map([
        ['v1', link],
        ['v2', link],
      ]),
      place: null,
      departure: 'Бишкек',
    });

    expect(list).toEqual({
      kind: 'variants',
      count: 2,
      text: [
        '17.12.2026-24.12.2026',
        'Milana Beach Resort & Spa 4* (Фукуок), вылет из Бишкека',
        link,
        '✈️ Vietjet Air',
        '🍽️ питание - у каждого варианта своё, указано в его строке',
        '📆 8 дней / 7 ночей',
        '👫 2 взрослых, 1 ребёнок (4 года)',
        PRICE_LINE,
        '',
        '№1 BB    Garden Bungalow / 2 ADL + 1 CHD',
        '2 296 USD',
        '',
        '№2 HB    Sea View Bungalow / 2 ADL + 1 CHD EXB',
        '2 355 USD',
      ].join('\n'),
    });
  });

  it('gives a link short: https only, without the query and the fragment', () => {
    expect(customerLink('https://www.booking.com/hotel/tr/a.html?aid=1&label=x#map')).toBe(
      'https://www.booking.com/hotel/tr/a.html',
    );
    expect(customerLink('http://kompastour.com/kg/rus/country/a/b/c/')).toBeNull();
    expect(customerLink('kompastour.com')).toBeNull();
    expect(customerLink(null)).toBeNull();
  });

  it('reads the airline of a tour only from its tagged brackets, and the class of the flight', () => {
    expect(airlineOf('HN: Санья из Алматы (BLOCK: Air Astana)')).toBe('Air Astana');
    expect(airlineOf('AE: Дубай из Бишкека (GDS: Flydubai)')).toBe('Flydubai');
    expect(airlineOf('TR: Анталья из Бишкека (BLOCK: AIR MANAS)')).toBe('Air Manas');
    expect(airlineOf('CN: Хайнань (Санья) из Алматы')).toBeUndefined();
    expect(airlineOf('TR: Анталья из Бишкека')).toBeUndefined();
    // A note after the brackets, a short name of capitals (stage 6, part 5h: the owner's test).
    expect(airlineOf('HN: Санья из Бишкека (BLOCK: SCAT) - раннее заселение')).toBe('SCAT');
    expect(airlineOf('VN: Фукуок из Бишкека (BLOCK)')).toBeUndefined();
    expect(airlineOf(undefined)).toBeUndefined();
    expect(flightClassWords('ECONOM')).toBe('эконом');
    expect(flightClassWords('')).toBeUndefined();
  });

  it('writes the meal, the party, the nights and the city of the departure in words', () => {
    expect(mealWords('BB')).toBe('питание на базе завтрака');
    expect(mealWords('ROOM ONLY')).toBe('без питания');
    expect(mealWords('UAI')).toBe('ультра всё включено');
    expect(mealWords('HB+')).toBe('полупансион (завтрак и ужин)');
    expect(mealWords('SOFT ALL')).toBe('питание Soft All');
    expect(partyWords(2, [])).toBe('2 взрослых');
    expect(partyWords(1, [0, 4])).toBe('1 взрослый, 2 ребёнка (до 1 и 4 года)');
    expect(partyWords(2, [3, 5, 11])).toBe('2 взрослых, 3 ребёнка (3, 5 и 11 лет)');
    expect(nightsWords(1)).toBe('2 дня / 1 ночь');
    expect(nightsWords(21, 20)).toBe('22 дня / 21 ночь (в отеле 20 ночей - перелёт ночной)');
    expect(fromCity('Бишкек')).toBe('из Бишкека');
    expect(fromCity('ош')).toBe('из Оша');
    expect(fromCity('Алматы')).toBe('из Алматы');
    expect(fromCity('Астана')).toBe('из Астаны');
  });
});

describe('the rating of the guests and the airline of each hotel (stage 6, part 5i)', () => {
  it('writes the rating at Booking.com under the price, and the airline of a tour when the airlines differ', () => {
    const scat = offer({
      id: 'scat',
      index: 2,
      hotelName: 'Hyton Hotel Sanya',
      raw: { tour: 'HN: Санья из Бишкека (BLOCK: SCAT) - раннее заселение' },
    });
    const text = offerListText({
      kind: 'hotels',
      offers: [offer(), scat],
      links: LINKS,
      place: 'Хайнань',
      departure: 'Бишкек',
      ratings: new Map([['ssaw', { score: 9.3, reviews: 1321 }]]),
    });
    const lines = text.split('\n');

    expect(lines).not.toContain('✈️ авиаперелёт');
    expect(lines).toContain('✈️ Air Astana');
    expect(lines).toContain('✈️ SCAT');
    expect(lines).toContain('⭐ 9,3/10 на Booking.com (1 321 отзыв)');
    expect(text.match(/⭐/gu)).toHaveLength(1);
  });

  it('says the number of the reviews in words', () => {
    expect(ratingLine({ score: 8, reviews: 2 })).toBe('⭐ 8,0/10 на Booking.com (2 отзыва)');
    expect(ratingLine({ score: 8.6, reviews: 12 })).toBe('⭐ 8,6/10 на Booking.com (12 отзывов)');
    expect(ratingLine({ score: 7.1, reviews: null })).toBe('⭐ 7,1/10 на Booking.com');
  });
});

describe('the list of the offers in Instagram (stage 9, part 1)', () => {
  it('has no Markdown marks: it goes to Instagram as the code writes it', () => {
    for (const kind of ['hotels', 'variants'] as const) {
      const text = offerListText({
        kind,
        offers: [offer(), TIANZE],
        links: LINKS,
        place: 'хайнань',
        departure: 'Алматы',
      });

      expect(instagramPlain(text)).toBe(text);
    }
  });
});

describe('the list of the dates of one hotel (stage 9, part 1)', () => {
  const WYNDHAM = (
    index: number,
    checkIn: string,
    price: number,
    extra: Partial<ListedOffer> = {},
  ) =>
    offer({
      id: `wyndham-${index}`,
      index,
      hotelName: 'WYNDHAM DUBAI MARINA',
      stars: 4,
      resortName: 'Дубай',
      room: 'Standard Room',
      meal: 'BB',
      checkIn,
      nights: 7,
      adults: 2,
      childrenAges: [],
      price,
      raw: { tour: 'AE: Дубай из Бишкека (BLOCK: Flydubai)', placement: 'DBL' },
      ...extra,
    });

  it('writes the hotel once in the head with its one link, then a line a date', () => {
    const offers = [
      WYNDHAM(1, '2027-01-12', 1_250),
      WYNDHAM(2, '2027-01-14', 1_190),
      WYNDHAM(3, '2027-01-19', 1_320),
    ];
    const text = offerListText({
      kind: 'hotel_dates',
      offers,
      links: new Map(
        offers.map((one) => [
          one.id,
          'https://www.booking.com/hotel/ae/wyndham-dubai-marina.html?aid=1',
        ]),
      ),
      place: null,
      departure: 'Бишкек',
    });

    expect(text).toBe(
      [
        'Wyndham Dubai Marina 4* (Дубай), вылет из Бишкека',
        'https://www.booking.com/hotel/ae/wyndham-dubai-marina.html',
        '✈️ Flydubai',
        '🍽️ питание на базе завтрака',
        '🛏️ Standard Room / DBL',
        '👫 2 взрослых',
        PRICE_LINE,
        '',
        '№1 12.01 - 7 ночей - 1 250 USD',
        '№2 14.01 - 7 ночей - 1 190 USD',
        '№3 19.01 - 7 ночей - 1 320 USD',
      ].join('\n'),
    );
    expect(text.match(/https:\/\//g)).toHaveLength(1);
  });

  it('writes the meal and the room in the line of each date when they differ', () => {
    const text = offerListText({
      kind: 'hotel_dates',
      offers: [
        WYNDHAM(1, '2027-01-12', 1_250),
        WYNDHAM(2, '2027-01-14', 1_390, { meal: 'HB', room: 'Deluxe Room' }),
      ],
      links: new Map(),
      place: null,
      departure: null,
    });

    expect(text.split('\n').slice(-2)).toEqual([
      '№1 12.01 - 7 ночей, BB, Standard Room / DBL - 1 250 USD',
      '№2 14.01 - 7 ночей, HB, Deluxe Room / DBL - 1 390 USD',
    ]);
    expect(text).toContain('🍽️ питание - у каждого варианта своё');
    expect(text).not.toContain('🛏️');
  });

  it('writes the airline in the line of each date when the tours differ (stage 10, part 24)', () => {
    const text = offerListText({
      kind: 'hotel_dates',
      offers: [
        WYNDHAM(1, '2027-01-12', 950),
        WYNDHAM(2, '2027-01-14', 990, {
          raw: { tour: 'AE: Шарджа из Бишкека (Air Arabia)', placement: 'DBL' },
        }),
      ],
      links: new Map(),
      place: null,
      departure: 'Бишкек',
    });

    expect(text.split('\n').some((line) => line.startsWith('✈️ авиаперелёт'))).toBe(false);
    expect(text.split('\n').slice(-2)).toEqual([
      '№1 12.01, ✈️ Flydubai - 7 ночей - 950 USD',
      '№2 14.01, ✈️ Air Arabia - 7 ночей - 990 USD',
    ]);
  });
});

describe('the list of the offers in Instagram, whole (stage 9, part 3)', () => {
  /** Eight hotels, each named with 60 letters of Cyrillic (two bytes a letter), by price. */
  const eight = Array.from({ length: 8 }, (_, at) =>
    offer({
      id: `h${at + 1}`,
      index: at + 1,
      hotelName: `${'Ж'.repeat(57)} ${at + 1}`.slice(0, 60),
      resortName: 'Санья бэй',
      price: 4_000 + at * 100,
    }),
  );
  const links = new Map(
    eight.map((one) => [one.id, `https://www.booking.com/hotel/cn/hotel-${one.id}.html`]),
  );
  const listOf = (offers: ListedOffer[]) =>
    offerList({
      kind: 'hotels',
      offers,
      links,
      place: 'Хайнань',
      departure: 'Алматы',
      channel: 'instagram',
    })!;

  it('writes each hotel a block, a fact a line, the prices and the question at the end (stage 10, part 32b)', () => {
    const list = listOf(eight.slice(0, 2));

    expect(list.text.split('\n\n')).toEqual([
      'Хайнань из Алматы, 2 взрослых, 1 ребёнок (7 лет)\n✈️ Air Astana, эконом',
      [
        `№1 Ж${'ж'.repeat(56)} 1 4★`,
        '📍 Санья бэй',
        '📅 28.12, 8 ночей',
        '🍽 питание на базе завтрака, номер Deluxe Twin bed Room',
        '💰 4 000 USD',
        '🔗 https://www.booking.com/hotel/cn/hotel-h1.html',
      ].join('\n'),
      [
        `№2 Ж${'ж'.repeat(56)} 2 4★`,
        '📍 Санья бэй',
        '📅 28.12, 8 ночей',
        '🍽 питание на базе завтрака, номер Deluxe Twin bed Room',
        '💰 4 100 USD',
        '🔗 https://www.booking.com/hotel/cn/hotel-h2.html',
      ].join('\n'),
      PRICE_LINE,
      INSTAGRAM_LIST_QUESTION,
    ]);
    expect(list.parts).toEqual([list.text]);
    expect(list.count).toBe(2);
  });

  it('cuts eight hotels into three parts at most, each within 950 bytes, at the hotels only, numbers in a row', () => {
    const list = listOf(eight);

    expect(list.parts!.length).toBeGreaterThan(1);
    expect(list.parts!.length).toBeLessThanOrEqual(3);
    for (const part of list.parts!)
      expect(Buffer.byteLength(part, 'utf8')).toBeLessThanOrEqual(950);
    const numbers = list.parts!.flatMap((part) =>
      [...part.matchAll(/^№(\d+) /gmu)].map((match) => Number(match[1])),
    );
    expect(numbers).toEqual(Array.from({ length: list.count }, (_, at) => at + 1));
    // No hotel is cut: each part's every «№» has its lines down to its link (stage 10, part 32b).
    for (const part of list.parts!) {
      for (const block of part.split('\n\n').filter((one) => one.startsWith('№'))) {
        expect(block.split('\n')).toHaveLength(6);
      }
    }
    expect(list.parts!.join('\n\n')).toBe(list.text);
  });

  it('lists fewer hotels — the dearest go — when three parts cannot hold them all, and says how many', () => {
    const long = eight.map((one) => ({
      ...one,
      resortName: 'Ж'.repeat(100),
      room: 'Ж'.repeat(100),
    }));
    const list = listOf([
      ...long,
      ...long.map((one) => ({ ...one, id: `${one.id}b`, index: one.index + 8 })),
    ]);

    expect(list.parts!.length).toBeLessThanOrEqual(3);
    expect(list.count).toBeLessThan(16);
    expect(list.text).toContain(`№${list.count} `);
    expect(list.text).not.toContain(`№${list.count + 1} `);
  });

  it('leaves the list of WhatsApp as it was: one message, no parts', () => {
    const whatsapp = offerList({
      kind: 'hotels',
      offers: [offer(), TIANZE],
      links: LINKS,
      place: 'хайнань',
      departure: 'Алматы',
    })!;

    expect(whatsapp.parts).toBeUndefined();
    expect(whatsapp.text.split('\n')[0]).toBe('28.12.2026-05.01.2027');
  });
});

describe('the time of the flight there in the list (stage 9, part 3)', () => {
  const timed = (extra: Partial<ListedOffer>, times?: string[]) =>
    offer({
      ...extra,
      raw: { ...(offer().raw as object), ...(times ? { departureTimes: times } : {}) },
    });

  it('writes the time of the flight under each hotel of WhatsApp when the data has it', () => {
    const text = offerListText({
      kind: 'hotels',
      offers: [timed({}, ['01:40']), timed({ id: 't2', index: 2 })],
      links: new Map(),
      place: 'Хайнань',
      departure: 'Алматы',
    });

    expect(text.split('\n')).toContain('🕐 вылет 28.12 в 01:40');
    expect(text.match(/🕐/gu)).toHaveLength(1);
  });

  it('writes it in the line of the dates of Instagram and of the dates of one hotel', () => {
    const instagram = offerList({
      kind: 'hotels',
      offers: [timed({}, ['01:40'])],
      links: new Map(),
      place: 'Хайнань',
      departure: 'Алматы',
      channel: 'instagram',
    })!;
    expect(instagram.text).toContain('28.12, вылет 01:40, 8 ночей');
    const dates = offerListText({
      kind: 'hotel_dates',
      offers: [timed({}, ['01:40'])],
      links: new Map(),
      place: null,
      departure: 'Алматы',
    });
    expect(dates).toContain('№1 28.12, вылет 01:40 - 8 ночей');
  });
});

describe('why a variant suits a family, under its room (stage 9, part 6b)', () => {
  /** The choice of a family's hotel: a bed of the child's own; the cheapest variant — without one. */
  const BED: OfferChoice = {
    why: ['child_bed'],
    childBed: 'yes',
    familyRoom: null,
    minuses: [],
    cheaper: {
      room: 'Deluxe Twin bed Room',
      placement: '2+1(0-9,99)NO E-BED',
      meal: 'BB',
      price: 4_051.4,
      currency: 'USD',
      priceKgs: 354_497,
    },
    variants: 9,
  };
  const TWO_CHILDREN = offer({ room: 'Family Room', childrenAges: [4, 9] });

  it('writes under the room what suits and the cheaper variant with its price, in the currency of the line', () => {
    const text = offerListText({
      kind: 'hotels',
      offers: [offer(), TIANZE],
      links: LINKS,
      place: 'хайнань',
      departure: 'Алматы',
      choices: { ssaw: BED },
    });

    // Stage 10, part 32a: the head is three lines shorter.
    expect(text.split('\n').slice(8, 13)).toEqual([
      '№1 SSAW Boutique Hotel 4* (Дадунхай)',
      'BB    Deluxe Twin bed Room / DBL+EXB',
      '👪 у ребёнка своё спальное место · дешевле без отдельной кровати ребёнку - 4 051 USD',
      '4 212 USD',
      'https://www.booking.com/hotel/cn/ssaw-boutique-sanya.html',
    ]);
    // A hotel not studied has no such line.
    expect(text.match(/👪/gu)).toHaveLength(1);
  });

  it.each<[string, ListedOffer, OfferChoice, string]>([
    [
      'two children with a bed each in a family room, the cheapest a standard room without beds',
      TWO_CHILDREN,
      { ...BED, why: ['child_bed', 'family_room'], familyRoom: true },
      '👪 семейный номер, у каждого ребёнка своё спальное место · дешевле без отдельной кровати ребёнку, в обычном номере - 4 051 USD',
    ],
    [
      'a family room whose beds the supplier does not tell: a bed neither promised nor said to be missing',
      TWO_CHILDREN,
      {
        ...BED,
        why: ['family_room'],
        childBed: 'unknown',
        familyRoom: true,
        minuses: ['child_bed_unknown'],
      },
      '👪 семейный номер · дешевле в обычном номере - 4 051 USD',
    ],
    [
      'the cheapest without a bed while the bed of the chosen is not told: no bed named',
      offer(),
      { ...BED, childBed: 'unknown', minuses: ['child_bed_unknown'] },
      '👪 дешевле другой вариант этого отеля - 4 051 USD',
    ],
    [
      'a suite for two children: «люкс», not a family room',
      offer({ room: 'Deluxe Suite', childrenAges: [4, 9] }),
      {
        ...BED,
        why: ['family_room'],
        childBed: 'unknown',
        familyRoom: true,
        minuses: ['child_bed_unknown'],
      },
      '👪 люкс · дешевле в обычном номере - 4 051 USD',
    ],
    [
      'a junior suite is not called «люкс»: only the cheaper variant is written',
      offer({ room: 'Junior Suite', childrenAges: [4, 9] }),
      {
        ...BED,
        why: ['family_room'],
        childBed: 'unknown',
        familyRoom: true,
        minuses: ['child_bed_unknown'],
      },
      '👪 дешевле в обычном номере - 4 051 USD',
    ],
    [
      'a villa with a cheaper variant of the hotel',
      offer({ room: 'Pool Villa', childrenAges: [4, 9] }),
      {
        ...BED,
        why: ['family_room'],
        childBed: 'unknown',
        familyRoom: true,
        minuses: ['child_bed_unknown'],
      },
      '👪 вилла · дешевле в обычном номере - 4 051 USD',
    ],
    [
      'one adult and a child in a room for two: no bed of its own is written, the meal is',
      offer({ adults: 1, childrenAges: [4], room: 'DELUXE (DOUBLE BED)' }),
      { ...BED, why: ['meal'], cheaper: { ...BED.cheaper!, meal: 'RO' } },
      '👪 дешевле без питания - 4 051 USD',
    ],
    [
      'two bedrooms: the name of the room in the line tells it, nothing more is said',
      offer({ room: 'Two Bedroom Apartment', childrenAges: [4, 9] }),
      {
        ...BED,
        why: ['family_room'],
        childBed: 'unknown',
        familyRoom: true,
        minuses: ['child_bed_unknown'],
      },
      '👪 дешевле в обычном номере - 4 051 USD',
    ],
    [
      'a meal the cheapest has not',
      offer(),
      {
        ...BED,
        why: ['meal'],
        childBed: 'unknown',
        minuses: ['child_bed_unknown'],
        cheaper: { ...BED.cheaper!, meal: 'RO' },
      },
      '👪 дешевле без питания - 4 051 USD',
    ],
    [
      'the chosen is the cheapest, and its child has a bed',
      offer(),
      { ...BED, why: [], cheaper: null },
      '👪 у ребёнка своё спальное место',
    ],
  ])('%s', (_case, listed, choice, line) => {
    expect(choiceLine(listed, choice)).toBe(line);
  });

  it.each<[string, ListedOffer, OfferChoice]>([
    [
      'nothing suits and nothing is cheaper',
      offer(),
      {
        ...BED,
        why: [],
        childBed: 'no',
        familyRoom: false,
        minuses: ['no_child_bed', 'no_family_room'],
        cheaper: null,
      },
    ],
    [
      'only the kind of the room, nothing cheaper: the room is named in the line above',
      TWO_CHILDREN,
      { ...BED, why: [], childBed: 'unknown', familyRoom: true, minuses: [], cheaper: null },
    ],
    [
      'one adult and a child in a room for two, nothing cheaper: no bed of its own is written',
      offer({ adults: 1, childrenAges: [4], room: 'DELUXE (DOUBLE BED)' }),
      { ...BED, why: [], cheaper: null },
    ],
    [
      'only the bed is not told',
      offer(),
      { ...BED, why: [], childBed: 'unknown', minuses: ['child_bed_unknown'], cheaper: null },
    ],
  ])('writes no line when %s', (_case, listed, choice) => {
    expect(choiceLine(listed, choice)).toBeNull();
  });

  it('does not call cheaper a variant that is not', () => {
    expect(choiceLine(offer(), { ...BED, cheaper: { ...BED.cheaper!, price: 4_212 } })).toBe(
      '👪 у ребёнка своё спальное место',
    );
  });

  /** Eight families' hotels for Instagram, each named with 60 letters of Cyrillic, by price. */
  const eight = Array.from({ length: 8 }, (_, at) =>
    offer({
      id: `f${at + 1}`,
      index: at + 1,
      hotelName: `${'Ж'.repeat(57)} ${at + 1}`.slice(0, 60),
      resortName: 'Санья бэй',
      price: 4_000 + at * 100,
    }),
  );
  const links = new Map(
    eight.map((one) => [one.id, `https://www.booking.com/hotel/cn/hotel-${one.id}.html`]),
  );
  const chosen: Record<string, OfferChoice> = Object.fromEntries(
    eight.map((one) => [one.id, { ...BED, cheaper: { ...BED.cheaper!, price: one.price - 150 } }]),
  );
  const instagram = (offers: ListedOffer[], choices?: Record<string, OfferChoice>) =>
    offerList({
      kind: 'hotels',
      offers,
      links,
      place: 'Хайнань',
      departure: 'Алматы',
      channel: 'instagram',
      ...(choices === undefined ? {} : { choices }),
    })!;

  it('gives Instagram the line too, after the line of the date and the room', () => {
    const list = instagram(eight.slice(0, 2), chosen);

    expect(list.text.split('\n\n')[1]).toBe(
      [
        `№1 Ж${'ж'.repeat(56)} 1 4★`,
        '📍 Санья бэй',
        '📅 28.12, 8 ночей',
        '🍽 питание на базе завтрака, номер Deluxe Twin bed Room',
        '👪 у ребёнка своё спальное место · дешевле без отдельной кровати ребёнку - 3 850 USD',
        '💰 4 000 USD',
        '🔗 https://www.booking.com/hotel/cn/hotel-f1.html',
      ].join('\n'),
    );
    expect(list.count).toBe(2);
  });

  it('keeps in Instagram every hotel it holds without the lines: the lines go from the last hotels first', () => {
    const without = instagram(eight);
    const list = instagram(eight, chosen);

    expect(list.count).toBe(without.count);
    expect(list.parts!.length).toBeLessThanOrEqual(3);
    for (const part of list.parts!) {
      expect(Buffer.byteLength(part, 'utf8')).toBeLessThanOrEqual(950);
    }
    const marked = list.text
      .split('\n\n')
      .filter((block) => block.startsWith('№'))
      .map((block) => block.includes('\n👪 '));
    expect(marked).toHaveLength(list.count);
    // The first hotels keep their lines, the last lose them: no line after a hotel without one.
    expect(marked[0]).toBe(true);
    expect(marked.at(-1)).toBe(false);
    expect(marked).toEqual([...marked].sort((one, other) => Number(other) - Number(one)));
    // What the model is told the customer has: the line where the list has it, else null.
    const told = eight
      .slice(0, list.count)
      .map((one) => listedChoiceLine(list, one, chosen[one.id]!));
    expect(told.map((line) => line !== null)).toEqual(marked);
    expect(told[0]).toBe(
      '👪 у ребёнка своё спальное место · дешевле без отдельной кровати ребёнку - 3 850 USD',
    );
  });
});

describe('the line of the beach under a hotel of the agency (stage 10, part 7)', () => {
  it('writes «🏖 1-я линия» and «🏖 2-я линия» under the room, nothing of the third or not known', () => {
    expect([1, 2, 3, undefined].map(beachLineText)).toEqual([
      '🏖 1-я линия',
      '🏖 2-я линия',
      null,
      null,
    ]);
    const text = offerListText({
      kind: 'hotels',
      offers: [offer(), TIANZE],
      links: LINKS,
      place: 'хайнань',
      departure: 'Алматы',
      beachLines: { ssaw: 1, tianze: 3 },
    });

    // Stage 10, part 32a: the head is three lines shorter.
    expect(text.split('\n').slice(8, 11)).toEqual([
      '№1 SSAW Boutique Hotel 4* (Дадунхай)',
      'BB    Deluxe Twin bed Room / DBL+EXB',
      '🏖 1-я линия',
    ]);
    expect(text.match(/🏖/gu)).toHaveLength(1);
    // None known: the list of before.
    const before = {
      kind: 'hotels' as const,
      offers: [offer(), TIANZE],
      links: LINKS,
      place: 'хайнань',
      departure: 'Алматы',
    };
    expect(offerListText({ ...before, beachLines: {} })).toBe(offerListText(before));
  });

  it('writes it in the list of Instagram too', () => {
    const list = offerList({
      kind: 'hotels',
      offers: [offer(), TIANZE],
      links: LINKS,
      place: 'хайнань',
      departure: 'Алматы',
      channel: 'instagram',
      beachLines: { tianze: 2 },
    });

    expect(list!.text).toContain('🏖 2-я линия');
    expect(list!.text.match(/🏖/gu)).toHaveLength(1);
  });
});

describe('the city of the arrival and the hotel on request under an offer (stage 10, part 17)', () => {
  const ARRIVAL = 'прилёт в Шарджу';
  const ALL = '🏨 отели под запрос - наличие подтвердит менеджер';
  const before = {
    kind: 'hotels' as const,
    offers: [offer(), TIANZE],
    links: LINKS,
    place: 'хайнань',
    departure: 'Алматы',
  };

  it('writes «✈️ прилёт в …» and «🏨 отель под запрос …» under the room, the transfer of the head kept while a tour lands in its city', () => {
    const text = offerListText({
      ...before,
      beachLines: { ssaw: 1 },
      arrivals: { ssaw: ARRIVAL },
      onRequest: new Set(['ssaw']),
    });

    // Stage 10, part 32a: the head is three lines shorter.
    expect(text.split('\n').slice(8, 13)).toEqual([
      '№1 SSAW Boutique Hotel 4* (Дадунхай)',
      'BB    Deluxe Twin bed Room / DBL+EXB',
      '🏖 1-я линия',
      '✈️ прилёт в Шарджу',
      '🏨 отель под запрос - менеджер подтвердит',
    ]);
    expect(text.match(/✈️ прилёт/gu)).toHaveLength(1);
    expect(text.match(/🏨/gu)).toHaveLength(1);
    // Stage 10, part 32a: no transfer told without the supplier's package.
    expect(text).not.toMatch(/трансфер/u);
  });

  it('never changes the head for an arrival, even when every tour lands away from its hotel', () => {
    const text = offerListText({ ...before, arrivals: { ssaw: ARRIVAL, tianze: ARRIVAL } });

    expect(text).not.toMatch(/трансфер/u);
    expect(text.match(/✈️ прилёт в Шарджу$/gmu)).toHaveLength(2);
    expect(text).not.toContain('трансфер уточнит');
  });

  it('writes one line of the list when every hotel is on request, and none under the offers', () => {
    const text = offerListText({ ...before, onRequest: new Set(['ssaw', 'tianze']) });

    const lines = text.split('\n');
    expect(lines.filter((line) => line === ALL)).toHaveLength(1);
    expect(lines[lines.indexOf(ALL) - 1]).toBe(PRICE_LINE);
    expect(text).not.toContain('менеджер подтвердит');
  });

  it('writes the line under the offers on request when only a part is, or the list is of one', () => {
    const part = offerListText({ ...before, onRequest: new Set(['tianze']) });
    expect(part).not.toContain(ALL);
    expect(part.match(/🏨 отель под запрос - менеджер подтвердит/gu)).toHaveLength(1);

    const one = offerListText({ ...before, offers: [offer()], onRequest: new Set(['ssaw']) });
    expect(one).not.toContain(ALL);
    expect(one.match(/🏨 отель под запрос - менеджер подтвердит/gu)).toHaveLength(1);
  });

  it('keeps the list of before, byte for byte, when no offer has them', () => {
    expect(offerListText({ ...before, arrivals: {}, onRequest: new Set() })).toBe(
      offerListText(before),
    );
    const instagram = { ...before, channel: 'instagram' as const };
    expect(offerList({ ...instagram, arrivals: {}, onRequest: new Set() })).toEqual(
      offerList(instagram),
    );
  });

  it('writes them in the list of Instagram, its tail never changed by an arrival', () => {
    const list = offerList({
      ...before,
      channel: 'instagram',
      arrivals: { ssaw: ARRIVAL, tianze: ARRIVAL },
      onRequest: new Set(['tianze']),
    });

    expect(list!.text.match(/✈️ прилёт в Шарджу/gu)).toHaveLength(2);
    expect(list!.text.match(/🏨 отель под запрос - менеджер подтвердит/gu)).toHaveLength(1);
    expect(list!.text).toContain('\n✈️ Air Astana, эконом\n');
    expect(list!.text.split('\n\n').slice(-2)).toEqual([PRICE_LINE, INSTAGRAM_LIST_QUESTION]);
    expect(list!.count).toBe(2);
  });

  it('writes one line after the prices in the list of Instagram when every hotel is on request', () => {
    const instagram = { ...before, channel: 'instagram' as const };
    const all = offerList({ ...instagram, onRequest: new Set(['ssaw', 'tianze']) });
    expect(all!.text.match(/🏨 отели под запрос - наличие подтвердит менеджер/gu)).toHaveLength(1);
    expect(all!.text).toContain(`${PRICE_LINE}\n${ALL}`);
    expect(all!.text).not.toContain('менеджер подтвердит');

    const part = offerList({ ...instagram, onRequest: new Set(['tianze']) });
    expect(part!.text).not.toContain(ALL);
    expect(part!.text.match(/🏨 отель под запрос - менеджер подтвердит/gu)).toHaveLength(1);
  });
});

describe('the list of rooms alike (stage 10, part 18)', () => {
  const room = (offerId: string, price: number, childrenAges: number[] = []) => ({
    offerId,
    adults: 2,
    childrenAges,
    room: 'Standard Room',
    meal: 'BB',
    price,
    currency: 'USD',
    priceKgs: null,
  });
  const alike = (extra: Partial<ListedOffer>, parts: ReturnType<typeof room>[]): ListedOffer =>
    offer({
      adults: parts.reduce((sum, part) => sum + part.adults, 0),
      childrenAges: parts.flatMap((part) => part.childrenAges),
      room: 'Standard Room',
      price: parts.reduce((sum, part) => sum + part.price, 0),
      raw: { ...offer().raw, [ROOMS_RAW_KEY]: parts },
      ...extra,
    });
  const three = [
    alike({}, [room('a', 1_000), room('a', 1_000), room('a', 1_000)]),
    alike({ id: 'tianze', index: 2, hotelName: 'TIANZE BEACH RESORT*', resortName: 'Санья бэй' }, [
      room('b', 1_200),
      room('b', 1_200),
      room('b', 1_200),
    ]),
  ];

  it('says whom the price of one room is for', () => {
    expect(roomForWords(2, [])).toBe('2 взрослых');
    expect(roomForWords(1, [])).toBe('1 взрослого');
    expect(roomForWords(2, [7])).toBe('2 взрослых и ребёнка 7 лет');
    expect(roomForWords(2, [0])).toBe('2 взрослых и ребёнка до 1 года');
    expect(roomForWords(1, [1])).toBe('1 взрослого и ребёнка 1 года');
    expect(roomForWords(2, [5, 7])).toBe('2 взрослых и 2 детей (5 и 7 лет)');
  });

  it('writes the list of one room: whom its price is for and how many rooms in the head, the price of a room under each', () => {
    const text = offerListText({
      kind: 'hotels',
      offers: three,
      links: new Map(),
      place: 'хайнань',
      departure: 'Алматы',
    });
    expect(text).toBe(
      [
        '28.12.2026-05.01.2027',
        'Хайнань из Алматы',
        '✈️ Air Astana, эконом',
        '🍽️ питание на базе завтрака',
        '📆 9 дней / 8 ночей',
        '👫 цена за один номер на 2 взрослых',
        'Номеров нужно: 3',
        PRICE_LINE,
        '',
        '№1 SSAW Boutique Hotel 4* (Дадунхай)',
        'BB    Standard Room / DBL+EXB',
        '1 000 USD',
        '',
        '№2 Tianze Beach Resort 4* (Санья бэй)',
        'BB    Standard Room / DBL+EXB',
        '1 200 USD',
      ].join('\n'),
    );
  });

  it('says the child of the room in the head', () => {
    const text = offerListText({
      kind: 'hotels',
      offers: [alike({}, [room('c', 1_500, [7]), room('c', 1_500, [7])])],
      links: new Map(),
      place: 'хайнань',
      departure: 'Алматы',
    });
    expect(text).toContain(
      '👫 цена за один номер на 2 взрослых и ребёнка 7 лет\nНомеров нужно: 2\n',
    );
    expect(text).toContain('\n1 500 USD');
    expect(text).not.toContain('🛏');
    expect(text).not.toContain('Всего за');
  });

  it('writes it in Instagram: the head of one room, the price of a room in each block', () => {
    const list = offerList({
      kind: 'hotels',
      offers: three,
      links: new Map(),
      place: 'хайнань',
      departure: 'Алматы',
      channel: 'instagram',
    });
    expect(list?.text).toContain(
      'Хайнань из Алматы, цена за один номер на 2 взрослых, номеров нужно: 3',
    );
    expect(list?.text).toContain(
      '№1 SSAW Boutique Hotel 4★\n📍 Дадунхай\n📅 28.12, 8 ночей\n🍽 питание на базе завтрака, номер Standard Room\n💰 1 000 USD',
    );
    expect(list?.text).not.toContain('🛏');
    expect(list?.text).not.toContain('Всего за');
  });
});

describe('the list of the variants of several rooms (stage 10, part 13)', () => {
  const part = (adults: number, room: string, price: number) => ({
    offerId: `o-${adults}-${price}`,
    adults,
    childrenAges: [],
    room,
    meal: 'BB',
    price,
    currency: 'USD',
    priceKgs: null,
  });
  const rooms = offer({
    adults: 4,
    childrenAges: [],
    price: 2_100,
    raw: {
      ...offer().raw,
      [ROOMS_RAW_KEY]: [part(2, 'Standard Room', 1_000), part(2, 'Superior Room', 1_100)],
    },
  });

  it('writes a line a room — the party, the room, the meal, the price — and the sum of the rooms; the head has the whole party', () => {
    const text = offerListText({
      kind: 'hotels',
      offers: [rooms],
      links: new Map(),
      place: 'хайнань',
      departure: 'Алматы',
    });
    expect(text).toContain('👫 4 взрослых\n');
    expect(text).toContain(
      [
        '№1 SSAW Boutique Hotel 4* (Дадунхай)',
        '🛏 2 взрослых: Standard Room, BB - 1 000 USD',
        '🛏 2 взрослых: Superior Room, BB - 1 100 USD',
        'Всего за 2 номера: 2 100 USD',
      ].join('\n'),
    );
    expect(text).not.toContain('Deluxe Twin bed Room');
  });

  it('writes them short in Instagram, the sum before the rating and the link', () => {
    const list = offerList({
      kind: 'hotels',
      offers: [rooms],
      links: LINKS,
      ratings: new Map([['ssaw', { score: 9.1, reviews: 10 }]]),
      place: 'хайнань',
      departure: 'Алматы',
      channel: 'instagram',
    });
    expect(list?.text).toContain(
      [
        '№1 SSAW Boutique Hotel 4★',
        '📍 Дадунхай',
        '📅 28.12, 8 ночей',
        '🍽 питание на базе завтрака',
        '🛏 2 взр.: Standard Room - 1 000 USD',
        '🛏 2 взр.: Superior Room - 1 100 USD',
        '💰 Всего за 2 номера: 2 100 USD',
        '⭐ 9,1/10 на Booking',
        `🔗 ${customerLink(LINKS.get('ssaw'))!}`,
      ].join('\n'),
    );
    expect(list?.text).toContain('Хайнань из Алматы, 4 взрослых');
  });
});

describe('the airline of the list (stage 10, part 24: the agency’s task 8)', () => {
  const sharjah = { tour: 'AE: Шарджа из Бишкека (Air Arabia)' };
  const block = { tour: 'CN: Хайнань из Бишкека (BLOCK)' };

  it('heads the list with the airline a tour names in brackets without a tag', () => {
    const text = offerListText({
      kind: 'hotels',
      offers: [offer({ raw: sharjah }), { ...TIANZE, raw: sharjah }],
      links: new Map(),
      place: 'Дубай',
      departure: 'Бишкек',
    });

    expect(text.split('\n')).toContain('✈️ Air Arabia');
    expect(text.match(/^✈️ Air Arabia$/gmu)).toHaveLength(1);
    expect(text).not.toMatch(/авиаперелёт/u);
  });

  it('takes the airline of the flights read for a tour that names none: in the head for all, else under the offer', () => {
    const offers = [offer({ raw: block }), { ...TIANZE, raw: block }];
    const all = offerListText({
      kind: 'hotels',
      offers,
      links: new Map(),
      place: 'Хайнань',
      departure: 'Бишкек',
      airlines: { ssaw: 'Hainan Airlines', tianze: 'Hainan Airlines' },
    });
    const one = offerListText({
      kind: 'hotels',
      offers,
      links: new Map(),
      place: 'Хайнань',
      departure: 'Бишкек',
      airlines: { ssaw: 'Hainan Airlines' },
    });

    expect(all.match(/^✈️ Hainan Airlines$/gmu)).toHaveLength(1);
    expect(all.split('\n').indexOf('✈️ Hainan Airlines')).toBe(2);
    expect(one.match(/^✈️ Hainan Airlines$/gmu)).toHaveLength(1);
    expect(one.split('\n').indexOf('✈️ Hainan Airlines')).toBeGreaterThan(5);
  });

  it('writes the airline of each hotel in Instagram when the tours differ', () => {
    const list = offerList({
      kind: 'hotels',
      offers: [offer(), { ...TIANZE, raw: { tour: 'HN: Санья из Бишкека (BLOCK: SCAT)' } }],
      links: LINKS,
      place: 'Хайнань',
      departure: 'Алматы',
      channel: 'instagram',
    })!;

    expect(list.text).toContain(
      '🍽 питание на базе завтрака, номер Deluxe Twin bed Room\n✈️ Air Astana\n',
    );
    expect(list.text).toContain('\n✈️ SCAT\n');
    expect(list.text.split('\n\n')[0]).toBe('Хайнань из Алматы, 2 взрослых, 1 ребёнок (7 лет)');
  });
});
