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
 * the bot alone — no head, no «№», no link; what the list writes under a hotel by the data of the
 * variant stays.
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

const input = (
  offers: readonly ListedOffer[],
  extra: Partial<OfferListInput> = {},
): OfferListInput => ({
  kind: 'hotels',
  offers,
  links: new Map([
    ['wyndham', 'https://www.booking.com/hotel/vn/wyndham-grand.html'],
    ['sea', 'https://www.booking.com/hotel/vn/sea-star.html'],
  ]),
  place: 'Фукуок',
  departure: 'Алматы',
  hotelsOnly: true,
  ...extra,
});

/** The list of the bot below its head: its blocks without «№N» and the links. */
const belowHead = (full: string): string =>
  full
    .split('\n\n')
    .slice(1)
    .map((block) =>
      block
        .split('\n')
        .filter((line) => !line.startsWith('https://'))
        .join('\n')
        .replace(/^№\d+ /u, ''),
    )
    .join('\n\n');

describe('the blocks of the hotels alone (stage 10, part 73)', () => {
  it('is the three lines of the sample of the owner: the hotel, the meal with the room, the price', () => {
    expect(offerListText(input([WYNDHAM]))).toBe([TITLE, ROOM, '7 696 USD'].join('\n'));
  });

  it('keeps the line of the required extra under the price: four lines', () => {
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
    ]);
  });

  it('writes two blocks with a blank line between: no «№», no link, nothing of the head', () => {
    const text = offerListText(input([WYNDHAM, SEA]));

    expect(text).toBe(
      [
        TITLE,
        ROOM,
        '7 696 USD',
        '',
        'Sea Star Resort 4* (Duong Dong)',
        'HB    Deluxe / один ребёнок с родителями, у остальных свои места',
        '5 100 USD',
      ].join('\n'),
    );
    expect(text).not.toMatch(/№|https:|💰|👫|📆|Алматы|Scat/u);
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
      [TITLE, ROOM, '📅 10.01.2027-17.01.2027, 8 дней / 7 ночей', '✈️ Scat', '7 696 USD'].join(
        '\n',
      ),
    );
    expect(text.split('\n\n')[1]).toContain('✈️ Vietjet Air, регулярный рейс');
  });

  it('writes the hotel on request and few seats under each, though the head would say them of all', () => {
    const scarce = (offer: ListedOffer): ListedOffer => ({ ...offer, flightThere: 'few' });
    const text = offerListText(
      input([scarce(WYNDHAM), scarce(SEA)], { onRequest: new Set(['wyndham', 'sea']) }),
    );

    expect(text.split('\n\n')[0]).toBe(
      [TITLE, ROOM, ON_REQUEST_LINE, '✈️ на рейс туда мест осталось мало', '7 696 USD'].join('\n'),
    );
    expect(text.split('\n\n')[1]).toContain(
      `${ON_REQUEST_LINE}\n✈️ на рейс туда мест осталось мало\n5 100 USD`,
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
