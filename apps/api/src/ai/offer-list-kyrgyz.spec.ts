import type { OfferChoice } from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import { KY_LIST_QUESTION, KY_PRICE_LINE } from './list-words.js';
import {
  choiceLine,
  type ListedOffer,
  listedChoiceLine,
  listWordsOf,
  offerList,
  offerListText,
} from './offer-list.js';
import { ROOMS_RAW_KEY } from './room-search.js';

/*
 * The list the code writes in the language of the turn (stage 10, part 37b: the task of 26.11,
 * task 6, point 5 — a customer writing in Kyrgyz got the list in Russian): the words of the list in
 * Kyrgyz, the names of the hotels, the rooms, the airlines and the places as they are.
 */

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
/** The Russian words a Kyrgyz list must not have. */
const RUSSIAN_WORDS =
  /взросл|ребён|детей|ноч|дней|питани|вылет|входит|цены|Всего|Номеров|под запрос/u;

describe('the list in Kyrgyz (stage 10, part 37b)', () => {
  it('writes the head and the hotels in Kyrgyz, the names and the codes of the supplier as they are', () => {
    const input = {
      kind: 'hotels' as const,
      offers: [offer(), TIANZE],
      links: LINKS,
      place: 'хайнань',
      departure: 'Алматы',
    };

    const text = offerListText({ ...input, language: 'ky' });

    expect(text).toBe(
      [
        '28.12.2026-05.01.2027',
        'Хайнань, Алматыдан учуу',
        '✈️ Air Astana, эконом, чартер',
        '🍽️ эртең мененки тамак',
        '📆 9 күн / 8 түн',
        '👫 2 чоң киши, 1 бала (7 жаш)',
        KY_PRICE_LINE,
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
    expect(KY_PRICE_LINE).toBe('💰 баалар эсептелген учурга карата актуалдуу');
    expect(text).not.toMatch(RUSSIAN_WORDS);
    // Russian — the list of before, whatever the language not Kyrgyz.
    expect(offerListText({ ...input, language: 'ru' })).toBe(offerListText(input));
    expect(offerListText({ ...input, language: null })).toBe(offerListText(input));
    expect(offerListText(input)).toContain('\nХайнань из Алматы\n');
  });

  it('moves the dates and the nights to the lines of the offers, the meals differ — in Kyrgyz', () => {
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
      language: 'ky',
    });

    const lines = text.split('\n');
    expect(lines.slice(0, 2)).toEqual([
      'Учуу күндөрү: 15.11.2026 - 20.11.2026',
      'Турция, Бишкектен учуу',
    ]);
    expect(lines).toContain('🍽️ тамак - ар бир варианттын өз сабында');
    expect(lines).toContain('📅 15.11.2026-21.11.2026, 7 күн / 6 түн (отелде 5 түн - түнкү рейс)');
    expect(lines).toContain('📅 20.11.2026-27.11.2026, 8 күн / 7 түн');
    expect(lines).toContain('AI    Deluxe Twin bed Room');
    expect(text).not.toMatch(RUSSIAN_WORDS);
  });

  it('names a city of the departure in its Kyrgyz form only when it is known, else after «учуу:»', () => {
    const head = (departure: string, place: string | null) =>
      offerListText({
        kind: 'hotels',
        offers: [offer()],
        links: new Map(),
        place,
        departure,
        language: 'ky',
      }).split('\n')[1];

    expect(head('Бишкек', null)).toBe('Бишкектен учуу');
    expect(head('ош', null)).toBe('Оштон учуу');
    expect(head('Астана', 'Дубай')).toBe('Дубай, Астанадан учуу');
    expect(head('Новосибирск', null)).toBe('Учуу: Новосибирск');
    expect(head('Новосибирск', 'Дубай')).toBe('Дубай, учуу: Новосибирск');
  });

  it('writes the variants of one hotel in Kyrgyz', () => {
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
      language: 'ky',
    });

    expect(list).toEqual({
      kind: 'variants',
      count: 2,
      text: [
        '17.12.2026-24.12.2026',
        'Milana Beach Resort & Spa 4* (Фукуок), Бишкектен учуу',
        link,
        '✈️ Vietjet Air, чартер',
        '🍽️ тамак - ар бир варианттын өз сабында',
        '📆 8 күн / 7 түн',
        '👫 2 чоң киши, 1 бала (4 жаш)',
        KY_PRICE_LINE,
        '',
        '№1 BB    Garden Bungalow / 2 ADL + 1 CHD',
        '2 296 USD',
        '',
        '№2 HB    Sea View Bungalow / 2 ADL + 1 CHD EXB',
        '2 355 USD',
      ].join('\n'),
    });
  });

  it('writes the dates of one hotel in Kyrgyz, and in Instagram cuts them between the dates only', () => {
    const wyndham = (
      index: number,
      checkIn: string,
      price: number,
      extra: Partial<ListedOffer> = {},
    ) =>
      offer({
        id: `wyndham-${index}`,
        index,
        hotelName: 'WYNDHAM DUBAI MARINA',
        resortName: 'Дубай',
        room: 'Standard Room',
        checkIn,
        nights: 7,
        childrenAges: [],
        price,
        raw: {
          tour: 'AE: Дубай из Бишкека (BLOCK: Flydubai)',
          placement: 'DBL',
          departureTimes: ['01:40'],
        },
        ...extra,
      });
    const input = {
      kind: 'hotel_dates' as const,
      offers: [wyndham(1, '2027-01-12', 1_250), wyndham(2, '2027-01-14', 1_190, { nights: 1 })],
      links: new Map([
        ['wyndham-1', 'https://www.booking.com/hotel/ae/wyndham-dubai-marina.html?aid=1'],
      ]),
      place: null,
      departure: 'Бишкек',
      includes: { 'wyndham-1': ['перелёт', 'групповой трансфер'], 'wyndham-2': ['перелёт'] },
      language: 'ky' as const,
    };

    const text = offerListText(input);

    expect(text).toBe(
      [
        'Wyndham Dubai Marina 4* (Дубай), Бишкектен учуу',
        'https://www.booking.com/hotel/ae/wyndham-dubai-marina.html',
        '✈️ Flydubai, чартер',
        '🍽️ эртең мененки тамак',
        '🛏️ Standard Room / DBL',
        '👫 2 чоң киши',
        KY_PRICE_LINE,
        '',
        '№1 12.01, учуу 01:40 - 7 түн - 1 250 USD',
        '✅ баасына кирет: авиабилет, топтук трансфер',
        '№2 14.01, учуу 01:40 - 1 түн - 1 190 USD',
        '✅ баасына кирет: авиабилет',
      ].join('\n'),
    );
    const instagram = offerList({ ...input, channel: 'instagram' })!;
    expect(instagram.parts).toEqual([text]);
    expect(instagram.count).toBe(2);
  });

  it('writes the lines under an offer in Kyrgyz: the choice, the beach, on request, the time, the landing, what it includes', () => {
    const list = offerList({
      kind: 'hotels',
      offers: [offer({ raw: { ...(offer().raw as object), departureTimes: ['01:40'] } }), TIANZE],
      links: new Map(),
      place: 'хайнань',
      departure: 'Алматы',
      choices: { ssaw: BED },
      beachLines: { ssaw: 1, tianze: 2 },
      onRequest: new Set(['ssaw']),
      arrivals: { tianze: 'конуу: Шарджа' },
      includes: {
        ssaw: ['перелёт', 'индивидуальный трансфер', 'страховка', 'экскурсия', 'проживание'],
      },
      language: 'ky',
    })!;

    const blocks = list.text.split('\n\n');
    expect(blocks[1]).toBe(
      [
        '№1 SSAW Boutique Hotel 4* (Дадунхай)',
        'BB    Deluxe Twin bed Room / DBL+EXB',
        '👪 балага өзүнчө уктоочу орун · арзаныраак: балага өзүнчө керебетсиз - 4 051 USD',
        '🏖 1-линия',
        '🏨 отель запрос боюнча - менеджер тактап берет',
        '🕐 учуу 28.12, саат 01:40',
        '✅ баасына кирет: авиабилет, жеке трансфер, камсыздандыруу, экскурсия, отелде жашоо',
        '4 212 USD',
      ].join('\n'),
    );
    expect(blocks[2]).toBe(
      [
        '№2 Tianze Beach Resort 4* (Санья бэй)',
        'BB    Pool View Garden Room / DBL+EXB',
        '🏖 2-линия',
        '✈️ конуу: Шарджа',
        '4 209 USD',
      ].join('\n'),
    );
    expect(list.text).not.toMatch(RUSSIAN_WORDS);
    // The line of the choice is found in the Kyrgyz list in Kyrgyz, not in Russian.
    const line = '👪 балага өзүнчө уктоочу орун · арзаныраак: балага өзүнчө керебетсиз - 4 051 USD';
    expect(listedChoiceLine(list, offer(), BED, undefined, 'ky')).toBe(line);
    expect(listedChoiceLine(list, offer(), BED)).toBeNull();

    const all = offerListText({
      kind: 'hotels',
      offers: [offer(), TIANZE],
      links: new Map(),
      place: null,
      departure: null,
      onRequest: new Set(['ssaw', 'tianze']),
      includes: { ssaw: ['перелёт'], tianze: ['перелёт'] },
      language: 'ky',
    });
    expect(all).toContain(
      `${KY_PRICE_LINE}\n🏨 отелдер запрос боюнча - орун барын менеджер тактап берет\n`,
    );
    // Stage 10, part 39: the block «Баасына кирет:», a point a line.
    expect(all).toContain('\nБаасына кирет:\n✈️ авиабилет');
    expect(all).not.toContain('Бардык варианттардын');
  });

  it('writes the line of a family’s choice in Kyrgyz: the room, a bed of each child, the cheaper variant', () => {
    const ky = (listed: ListedOffer, choice: OfferChoice) =>
      choiceLine(listed, choice, undefined, listWordsOf('ky').choice);

    expect(
      ky(offer({ room: 'Family Room', childrenAges: [4, 9] }), {
        ...BED,
        why: ['child_bed', 'family_room'],
        familyRoom: true,
      }),
    ).toBe(
      '👪 үй-бүлөлүк номер, ар бир балага өзүнчө уктоочу орун · арзаныраак: балага өзүнчө керебетсиз, жөнөкөй номерде - 4 051 USD',
    );
    expect(
      ky(offer({ room: 'Pool Villa', childrenAges: [4, 9] }), {
        ...BED,
        why: ['family_room'],
        childBed: 'unknown',
        familyRoom: true,
      }),
    ).toBe('👪 вилла · арзаныраак: жөнөкөй номерде - 4 051 USD');
    expect(
      ky(offer(), {
        ...BED,
        why: ['meal'],
        childBed: 'unknown',
        cheaper: { ...BED.cheaper!, meal: 'RO' },
      }),
    ).toBe('👪 арзаныраак: тамаксыз - 4 051 USD');
    expect(ky(offer(), { ...BED, childBed: 'unknown' })).toBe(
      '👪 арзаныраак: ушул отелдин башка варианты - 4 051 USD',
    );
  });

  it('writes the rooms of a variant of several rooms and a list of rooms alike in Kyrgyz', () => {
    const part = (
      offerId: string,
      adults: number,
      room: string,
      price: number,
      childrenAges: number[] = [],
    ) => ({
      offerId,
      adults,
      childrenAges,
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
        ...(offer().raw as object),
        [ROOMS_RAW_KEY]: [
          part('a', 2, 'Standard Room', 1_000),
          part('b', 2, 'Superior Room', 1_100),
        ],
      },
    });
    const input = {
      kind: 'hotels' as const,
      offers: [rooms],
      links: LINKS,
      place: 'хайнань',
      departure: 'Алматы',
      language: 'ky' as const,
    };

    const text = offerListText(input);
    expect(text).toContain('👫 4 чоң киши\n');
    expect(text).toContain(
      [
        '№1 SSAW Boutique Hotel 4* (Дадунхай)',
        '🛏 2 чоң киши: Standard Room, BB - 1 000 USD',
        '🛏 2 чоң киши: Superior Room, BB - 1 100 USD',
        'Жалпы 2 номер үчүн: 2 100 USD',
      ].join('\n'),
    );
    const instagram = offerList({ ...input, channel: 'instagram' })!.text;
    expect(instagram).toContain('Хайнань, Алматыдан учуу, 4 чоң киши');
    expect(instagram).toContain(
      [
        '🛏 2 чоң киши: Standard Room - 1 000 USD',
        '🛏 2 чоң киши: Superior Room - 1 100 USD',
        '💰 Жалпы 2 номер үчүн: 2 100 USD',
      ].join('\n'),
    );

    const alike = offer({
      adults: 6,
      childrenAges: [0, 4, 9],
      price: 3_000,
      raw: {
        ...(offer().raw as object),
        [ROOMS_RAW_KEY]: [
          part('a', 2, 'Standard Room', 1_000, [0, 4, 9]),
          part('a', 2, 'Standard Room', 1_000, [0, 4, 9]),
          part('a', 2, 'Standard Room', 1_000, [0, 4, 9]),
        ],
      },
    });
    const one = offerListText({ ...input, offers: [alike] });
    expect(one).toContain(
      '\n👫 бир номердин баасы: 2 чоң киши, 3 бала (1 жашка чейин, 4 жаш жана 9 жаш)\nНомер саны: 3\n',
    );
    expect(offerList({ ...input, offers: [alike], channel: 'instagram' })!.text).toContain(
      'Хайнань, Алматыдан учуу, бир номердин баасы: 2 чоң киши, 3 бала (1 жашка чейин, 4 жаш жана 9 жаш), номер саны: 3',
    );
  });

  it('writes the list of Instagram in Kyrgyz blocks, the prices and the question in Kyrgyz last', () => {
    const ramada = offer({
      id: 'ramada',
      hotelName: 'Ramada Phuket Deevana',
      resortName: 'Пхукет',
      room: 'Deluxe',
      checkIn: '2027-01-26',
      nights: 7,
      childrenAges: [3, 5, 11],
      price: 2_242,
      raw: {
        tour: 'TH: Курорты Андаманского моря из Алматы (прилет Пхукет) а/к Air Astana block',
        checkOut: '2027-02-02',
        departureTimes: ['00:30'],
        flightClass: 'ECONOM',
      },
    });
    const list = offerList({
      kind: 'hotels',
      offers: [
        ramada,
        {
          ...ramada,
          id: 'patong',
          index: 2,
          hotelName: 'Patong Palm Hotel',
          meal: 'SOFT ALL',
          price: 2_461,
        },
      ],
      links: new Map([
        ['ramada', 'https://www.booking.com/hotel/th/ramada-phuket-deevana.html?aid=1'],
      ]),
      place: 'Пхукет',
      departure: 'Алматы',
      channel: 'instagram',
      includes: {
        ramada: ['перелёт', 'групповой трансфер'],
        patong: ['перелёт', 'групповой трансфер'],
      },
      language: 'ky',
    })!;

    expect(list.text).toBe(
      [
        'Пхукет, Алматыдан учуу, 2 чоң киши, 3 бала (3, 5 жана 11 жаш)\nБаасына кирет:\n✈️ авиабилет Air Astana, эконом, чартер\n🚗 топтук трансфер',
        [
          '№1 Ramada Phuket Deevana 4★',
          '📍 Пхукет',
          '📅 26.01, учуу 00:30, 7 түн',
          '🍽 эртең мененки тамак, номер Deluxe',
          '💰 2 242 USD',
          '🔗 https://www.booking.com/hotel/th/ramada-phuket-deevana.html',
        ].join('\n'),
        [
          '№2 Patong Palm Hotel 4★',
          '📍 Пхукет',
          '📅 26.01, учуу 00:30, 7 түн',
          '🍽 тамак: Soft All, номер Deluxe',
          '💰 2 461 USD',
        ].join('\n'),
        KY_PRICE_LINE,
        KY_LIST_QUESTION,
      ].join('\n\n'),
    );
    expect(KY_LIST_QUESTION).toBe('Кайсы вариантты кененирээк айтып берейин?');
    expect(list.parts).toEqual([list.text]);
    expect(list.text).not.toMatch(RUSSIAN_WORDS);
  });
});
