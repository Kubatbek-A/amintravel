import { describe, expect, it } from 'vitest';
import { offerCharges } from '../search/offer-charges.js';
import {
  type ListedOffer,
  type OfferListInput,
  ON_REQUEST_LINE,
  offerListText,
} from './offer-list.js';
import { ROOMS_RAW_KEY } from './room-search.js';

/*
 * «Скопировать только отель» of the «Поиск туров» page (stage 10, part 73 — the owner, 2026-12-08:
 * «рядом нужна также кнопка для копирования только именно инфо про отель без шаблонного текста
 * сверху», the photo of the manager's message in WhatsApp): the blocks of the hotels of the list of
 * the bot alone — no head, no «№»; what the list writes under a hotel by the data of the variant
 * stays. Stage 10, part 101 (the owner, 2026-12-14: «когда мы копируем только отель надо след
 * строкой добавлять ссылку на отель(букинг желательно)»): the link of the hotel is the next line
 * under its block, as in the list — once a hotel, under the last block of its variants.
 */

/** The sample of the owner: Wyndham Grand Phu Quoc, BB, SUPERIOR ROOM, 2+2(4-11,99)one exb. */
const WYNDHAM: ListedOffer = {
  id: 'wyndham',
  index: 1,
  hotelName: 'Wyndham Grand Phu Quoc Resort',
  stars: 5,
  resortName: 'Ganh Dau',
  room: 'SUPERIOR ROOM',
  meal: 'BB',
  checkIn: '2027-01-10',
  nights: 7,
  adults: 2,
  childrenAges: [5, 8],
  price: 7_696,
  currency: 'USD',
  raw: { placement: '2+2(4-11,99)one exb', tour: 'VN: Фукуок из Алматы (BLOCK: Scat)' },
};

const SEA: ListedOffer = {
  ...WYNDHAM,
  id: 'sea',
  index: 2,
  hotelName: 'Sea Star Resort',
  stars: 4,
  resortName: 'Duong Dong',
  room: 'Deluxe',
  meal: 'HB',
  price: 5_100,
  raw: { placement: 'DBL+EXB', tour: 'VN: Фукуок из Алматы (BLOCK: Scat)' },
};

const TITLE = 'Wyndham Grand Phu Quoc Resort 5* (Ganh Dau)';
const ROOM = 'BB    Superior Room / один ребёнок может спать с родителями';
const WYNDHAM_LINK = 'https://www.booking.com/hotel/vn/wyndham-grand.html';
const SEA_LINK = 'https://www.booking.com/hotel/vn/sea-star.html';
/** The page of the hotel at Kompas: the link when Booking.com has none (HotelLinks). */
const KOMPAS_PAGE = 'https://kompastour.com/kg/rus/country/vietnam/phu-quoc/wyndham-grand/';

const input = (
  offers: readonly ListedOffer[],
  extra: Partial<OfferListInput> = {},
): OfferListInput => ({
  kind: 'hotels',
  offers,
  links: new Map([
    ['wyndham', WYNDHAM_LINK],
    ['sea', SEA_LINK],
  ]),
  place: 'Фукуок',
  departure: 'Алматы',
  hotelsOnly: true,
  ...extra,
});

/** The list of the bot below its head: its blocks without «№N». */
const belowHead = (full: string): string =>
  full
    .split('\n\n')
    .slice(1)
    .map((block) => block.replace(/^№\d+ /u, ''))
    .join('\n\n');

describe('the blocks of the hotels alone (stage 10, part 73)', () => {
  it('is the three lines of the sample of the owner without a link: the hotel, the meal with the room, the price', () => {
    expect(offerListText(input([WYNDHAM], { links: new Map() }))).toBe(
      [TITLE, ROOM, '7 696 USD'].join('\n'),
    );
  });

  it('keeps the line of the required extra under the price, the link after it', () => {
    const charges = offerCharges({
      price: 7_396,
      currency: 'USD',
      rooms: [[{ name: 'Гала-ужин', price: 300, currency: 'USD', required: true }]],
      items: null,
      overNewYear: false,
    });
    const text = offerListText(
      input([{ ...WYNDHAM, price: 7_396 }], { charges: { wyndham: charges } }),
    );

    expect(text.split('\n')).toEqual([
      TITLE,
      ROOM,
      '7 696 USD',
      'в том числе обязательный новогодний ужин - 300 USD',
      WYNDHAM_LINK,
    ]);
  });

  it('writes two blocks with a blank line between: no «№», nothing of the head, the link of each under it', () => {
    const text = offerListText(input([WYNDHAM, SEA]));

    expect(text).toBe(
      [
        TITLE,
        ROOM,
        '7 696 USD',
        WYNDHAM_LINK,
        '',
        'Sea Star Resort 4* (Duong Dong)',
        'HB    Deluxe / один ребёнок с родителями, у остальных свои места',
        '5 100 USD',
        SEA_LINK,
      ].join('\n'),
    );
    expect(text).not.toMatch(/№|💰|👫|📆|Алматы|Scat/u);
    // The very blocks of the list of the bot.
    expect(text).toBe(belowHead(offerListText(input([WYNDHAM, SEA], { hotelsOnly: false }))));
  });

  it('writes under each what the list writes there when the variants differ: the dates, the airline', () => {
    const later: ListedOffer = {
      ...SEA,
      checkIn: '2027-01-12',
      raw: { placement: 'DBL+EXB', tour: 'VN: Фукуок из Алматы (REGULAR: Vietjet Air)' },
    };
    const text = offerListText(input([WYNDHAM, later]));

    expect(text).toBe(belowHead(offerListText(input([WYNDHAM, later], { hotelsOnly: false }))));
    expect(text.split('\n\n')[0]).toBe(
      [
        TITLE,
        ROOM,
        '📅 10.01.2027-17.01.2027, 8 дней / 7 ночей',
        '✈️ SCAT',
        '7 696 USD',
        WYNDHAM_LINK,
      ].join('\n'),
    );
    expect(text.split('\n\n')[1]).toContain('✈️ VietJet Air, регулярный рейс');
  });

  it('writes the hotel on request and few seats under each, though the head would say them of all', () => {
    const scarce = (offer: ListedOffer): ListedOffer => ({ ...offer, flightThere: 'few' });
    const text = offerListText(
      input([scarce(WYNDHAM), scarce(SEA)], { onRequest: new Set(['wyndham', 'sea']) }),
    );

    expect(text.split('\n\n')[0]).toBe(
      [
        TITLE,
        ROOM,
        ON_REQUEST_LINE,
        '✈️ на рейс туда мест осталось мало',
        '7 696 USD',
        WYNDHAM_LINK,
      ].join('\n'),
    );
    expect(text.split('\n\n')[1]).toContain(
      `${ON_REQUEST_LINE}\n✈️ на рейс туда мест осталось мало\n5 100 USD\n${SEA_LINK}`,
    );
  });

  it('writes a variant of rooms alike by its rooms and their sum: no head says the price of one room', () => {
    const rooms = (offer: ListedOffer, price: number): ListedOffer => ({
      ...offer,
      adults: 4,
      childrenAges: [],
      price,
      raw: {
        ...offer.raw,
        // The same room twice: rooms alike (stage 10, part 18).
        [ROOMS_RAW_KEY]: [1, 2].map(() => ({
          offerId: `${offer.id}-room`,
          adults: 2,
          childrenAges: [],
          room: offer.room,
          meal: offer.meal,
          price: price / 2,
          currency: 'USD',
          priceKgs: null,
        })),
      },
    });
    const full = offerListText(
      input([rooms(WYNDHAM, 8_000), rooms(SEA, 6_000)], { hotelsOnly: false }),
    );
    const text = offerListText(input([rooms(WYNDHAM, 8_000), rooms(SEA, 6_000)]));

    expect(full).toContain('Номеров нужно: 2');
    expect(text.split('\n\n')[0]).toBe(
      [
        TITLE,
        '🛏 2 взрослых: Superior Room, BB - 4 000 USD',
        '🛏 2 взрослых: Superior Room, BB - 4 000 USD',
        'Всего за 2 номера: 8 000 USD',
        WYNDHAM_LINK,
      ].join('\n'),
    );
  });

  it('is the whole list of a list that is not of hotels', () => {
    const variants = input([WYNDHAM, { ...WYNDHAM, id: 'w2', index: 2, room: 'Deluxe' }], {
      kind: 'variants',
    });

    expect(offerListText(variants)).toBe(offerListText({ ...variants, hotelsOnly: false }));
  });
});

describe('the link of the hotel under its block (stage 10, part 101)', () => {
  it('is the next line under the block of the sample of the owner: the link of Booking.com', () => {
    expect(offerListText(input([WYNDHAM]))).toBe(
      [TITLE, ROOM, '7 696 USD', WYNDHAM_LINK].join('\n'),
    );
  });

  it('is the page at Kompas when the hotel has no link of Booking.com', () => {
    const text = offerListText(input([WYNDHAM], { links: new Map([['wyndham', KOMPAS_PAGE]]) }));

    expect(text).toBe([TITLE, ROOM, '7 696 USD', KOMPAS_PAGE].join('\n'));
  });

  it('is written as the customer gets it: no query and no fragment of a shared link', () => {
    const shared = `${WYNDHAM_LINK}?aid=304142&label=gen173nr#availability`;

    expect(
      offerListText(input([WYNDHAM], { links: new Map([['wyndham', shared]]) })).split('\n')[3],
    ).toBe(WYNDHAM_LINK);
  });

  it('is no line at all when the hotel has no link: not under one of two hotels', () => {
    const text = offerListText(input([WYNDHAM, SEA], { links: new Map([['sea', SEA_LINK]]) }));

    expect(text).toBe(
      [
        TITLE,
        ROOM,
        '7 696 USD',
        '',
        'Sea Star Resort 4* (Duong Dong)',
        'HB    Deluxe / один ребёнок с родителями, у остальных свои места',
        '5 100 USD',
        SEA_LINK,
      ].join('\n'),
    );
  });

  it('is once under two variants of one hotel: under the last of them', () => {
    const deluxe: ListedOffer = { ...WYNDHAM, id: 'wyndham-deluxe', index: 2, room: 'Deluxe' };
    const links = new Map([
      ['wyndham', WYNDHAM_LINK],
      ['wyndham-deluxe', WYNDHAM_LINK],
    ]);
    const text = offerListText(input([WYNDHAM, { ...deluxe, price: 8_100 }], { links }));

    expect(text).toBe(
      [
        TITLE,
        ROOM,
        '7 696 USD',
        '',
        TITLE,
        'BB    Deluxe / один ребёнок может спать с родителями',
        '8 100 USD',
        WYNDHAM_LINK,
      ].join('\n'),
    );
    expect(text.split(WYNDHAM_LINK)).toHaveLength(2);
    // The list of the bot is as it was: the link under each of them.
    const full = offerListText(
      input([WYNDHAM, { ...deluxe, price: 8_100 }], { links, hotelsOnly: false }),
    );
    expect(full.split(WYNDHAM_LINK)).toHaveLength(3);
  });

  it('is once a hotel when its variants are apart by their prices: under its last block', () => {
    const dear: ListedOffer = { ...WYNDHAM, id: 'wyndham-dear', index: 3, price: 9_000 };
    const links = new Map([
      ['wyndham', WYNDHAM_LINK],
      ['sea', SEA_LINK],
      ['wyndham-dear', WYNDHAM_LINK],
    ]);
    const blocks = offerListText(input([WYNDHAM, SEA, dear], { links })).split('\n\n');

    expect(blocks.map((block) => block.split('\n').at(-1))).toEqual([
      '7 696 USD',
      SEA_LINK,
      WYNDHAM_LINK,
    ]);
  });
});
