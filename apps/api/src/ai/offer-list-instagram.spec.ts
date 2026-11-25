import { describe, expect, it } from 'vitest';
import {
  INSTAGRAM_LIST_QUESTION,
  type ListedOffer,
  offerList,
  ON_REQUEST_LINE,
  PRICE_LINE,
} from './offer-list.js';

/*
 * The list of Instagram in blocks (stage 10, part 32b; the task of 25.11, В, and the draft of its
 * appendix): a hotel a block, each of its facts a line of its own with its mark, a blank line
 * between the blocks; the prices and the question in the last block; the parts cut between the
 * blocks only — of the hotels, the variants of a hotel and its dates.
 */

/** An offer of Phuket from Almaty, a charter of Kompas (the dialogue of 25.11), unless changed. */
const offer = (extra: Partial<ListedOffer> = {}): ListedOffer => ({
  id: 'ramada',
  index: 1,
  hotelName: 'Ramada Phuket Deevana',
  stars: 4,
  resortName: 'Пхукет',
  room: 'Deluxe',
  meal: 'BB',
  checkIn: '2027-01-26',
  nights: 7,
  adults: 2,
  childrenAges: [],
  price: 2_242,
  currency: 'USD',
  raw: {
    tour: 'TH: Курорты Андаманского моря из Алматы (прилет Пхукет) а/к Air Astana block',
    checkOut: '2027-02-02',
    departureTimes: ['00:30'],
    flightClass: 'ECONOM',
  },
  ...extra,
});
const PATONG = offer({
  id: 'patong',
  index: 2,
  hotelName: 'Patong Palm Hotel',
  stars: 5,
  room: 'Superior',
  price: 2_461,
});
/** A scheduled flight of Crystal Bay: no time of its flight, no airline in its tour. */
const CRYSTAL = offer({
  id: 'crystal',
  index: 2,
  hotelName: 'Andaman Bay Resort',
  price: 2_390,
  raw: { tour: 'Almaty Phuket Regular', checkOut: '2027-02-02', departureTimes: ['11:00'] },
});
const LINKS = new Map<string, string | null>([
  ['ramada', 'https://www.booking.com/hotel/th/ramada-phuket-deevana.html?aid=1&label=share'],
  ['patong', 'https://www.booking.com/hotel/th/patong-palm.html'],
]);
const base = {
  kind: 'hotels' as const,
  links: LINKS,
  place: 'Пхукет',
  departure: 'Алматы',
  channel: 'instagram' as const,
};
/** The lines no list of Instagram may begin with: Instagram makes a list of its own of them. */
const POINT_LINE = /^[-–—•*]\s/mu;

describe('the list of the hotels of Instagram in blocks (stage 10, part 32b)', () => {
  it('writes a hotel a block, a fact a line, the prices and the question last', () => {
    const list = offerList({
      ...base,
      offers: [offer(), PATONG],
      ratings: new Map([['ramada', { score: 7.6, reviews: 1_200 }]]),
      includes: {
        ramada: ['перелёт', 'групповой трансфер', 'страховка'],
        patong: ['перелёт', 'групповой трансфер', 'страховка'],
      },
    })!;

    expect(list.text).toBe(
      [
        'Пхукет из Алматы, 2 взрослых\n✈️ Air Astana, эконом',
        [
          '№1 Ramada Phuket Deevana 4★',
          '📍 Пхукет',
          '📅 26.01, вылет 00:30, 7 ночей',
          '🍽 питание на базе завтрака, номер Deluxe',
          '💰 2 242 USD',
          '⭐ 7,6/10 на Booking',
          '🔗 https://www.booking.com/hotel/th/ramada-phuket-deevana.html',
        ].join('\n'),
        [
          '№2 Patong Palm Hotel 5★',
          '📍 Пхукет',
          '📅 26.01, вылет 00:30, 7 ночей',
          '🍽 питание на базе завтрака, номер Superior',
          '💰 2 461 USD',
          '🔗 https://www.booking.com/hotel/th/patong-palm.html',
        ].join('\n'),
        `✅ Во все варианты входит: перелёт, групповой трансфер, страховка\n${PRICE_LINE}`,
        INSTAGRAM_LIST_QUESTION,
      ].join('\n\n'),
    );
    expect(list.parts).toEqual([list.text]);
    expect(list.count).toBe(2);
    expect(INSTAGRAM_LIST_QUESTION).toBe('Какой вариант рассказать подробнее?');
  });

  it('writes what a hotel includes, its being on request and its own airline in its block', () => {
    const list = offerList({
      ...base,
      offers: [offer({ raw: { ...(offer().raw as object), flightClass: undefined } }), CRYSTAL],
      includes: { crystal: ['перелёт', 'проживание'] },
      onRequest: new Set(['crystal']),
    })!;
    const blocks = list.text.split('\n\n');

    // The tours differ in their airline: each in its block; the scheduled one has none and no time.
    expect(blocks[0]).toBe('Пхукет из Алматы, 2 взрослых');
    expect(blocks[1]!.split('\n')).toContain('✈️ Air Astana');
    expect(blocks[2]).toBe(
      [
        '№2 Andaman Bay Resort 4★',
        '📍 Пхукет',
        '📅 26.01, 7 ночей',
        '🍽 питание на базе завтрака, номер Deluxe',
        '✅ входит: перелёт, проживание',
        ON_REQUEST_LINE,
        '💰 2 390 USD',
      ].join('\n'),
    );
    expect(blocks.slice(-2)).toEqual([PRICE_LINE, INSTAGRAM_LIST_QUESTION]);
  });

  it('cuts the parts between the blocks only, the prices and the question in the last part', () => {
    const eight = Array.from({ length: 8 }, (_, at) =>
      offer({
        id: `h${at + 1}`,
        index: at + 1,
        hotelName: `${'Ж'.repeat(57)} ${at + 1}`.slice(0, 60),
        price: 2_000 + at * 100,
      }),
    );
    const list = offerList({
      ...base,
      offers: eight,
      links: new Map(
        eight.map((one) => [one.id, `https://www.booking.com/hotel/th/${one.id}.html`]),
      ),
      ratings: new Map(eight.map((one) => [one.id, { score: 8.1, reviews: null }])),
    })!;

    expect(list.parts!.length).toBeGreaterThan(1);
    expect(list.parts!.length).toBeLessThanOrEqual(3);
    for (const part of list.parts!) {
      expect(Buffer.byteLength(part, 'utf8')).toBeLessThanOrEqual(950);
      // Each block whole in its part: from «№» to its link.
      for (const block of part.split('\n\n').filter((one) => one.startsWith('№'))) {
        expect(block.split('\n').at(-1)).toMatch(/^🔗 https:\/\//u);
        expect(block.split('\n')).toContainEqual(expect.stringMatching(/^💰 \d/u));
      }
    }
    expect(list.parts!.at(-1)!.endsWith(`${PRICE_LINE}\n\n${INSTAGRAM_LIST_QUESTION}`)).toBe(true);
    expect(list.parts!.join('\n\n')).toBe(list.text);
    const numbers = [...list.text.matchAll(/^№(\d+) /gmu)].map((match) => Number(match[1]));
    expect(numbers).toEqual(Array.from({ length: list.count }, (_, at) => at + 1));
    expect(list.text).not.toMatch(POINT_LINE);
  });
});

describe('the variants and the dates of one hotel in Instagram, cut between them (stage 10, part 32b)', () => {
  it('never cuts a variant: each part starts at a variant, each variant has its price in its part', () => {
    const variants = Array.from({ length: 14 }, (_, at) =>
      offer({
        id: `v${at + 1}`,
        index: at + 1,
        room: `${'Ж'.repeat(70)} ${at + 1}`,
        price: 2_000 + at * 10,
      }),
    );
    const list = offerList({ ...base, kind: 'variants', offers: variants })!;

    expect(list.parts!.length).toBeGreaterThan(2);
    for (const [at, part] of list.parts!.entries()) {
      expect(Buffer.byteLength(part, 'utf8')).toBeLessThanOrEqual(950);
      if (at > 0) expect(part).toMatch(/^№\d+ /u);
      for (const block of part.split('\n\n').filter((one) => one.startsWith('№'))) {
        expect(block.split('\n').at(-1)).toMatch(/ USD$/u);
      }
    }
    expect(list.count).toBe(14);
    expect(list.text).not.toMatch(POINT_LINE);
  });

  it('keeps the line of what a date includes with its date', () => {
    const dates = Array.from({ length: 40 }, (_, at) =>
      offer({
        id: `d${at + 1}`,
        index: at + 1,
        checkIn: `2027-01-${String((at % 28) + 1).padStart(2, '0')}`,
        price: 2_000 + at,
      }),
    );
    const list = offerList({
      ...base,
      kind: 'hotel_dates',
      offers: dates,
      includes: Object.fromEntries(
        dates.filter((_, at) => at % 2 === 0).map((one) => [one.id, ['перелёт', 'проживание']]),
      ),
    })!;

    expect(list.parts!.length).toBeGreaterThan(1);
    for (const [at, part] of list.parts!.entries()) {
      expect(Buffer.byteLength(part, 'utf8')).toBeLessThanOrEqual(950);
      if (at > 0) expect(part).toMatch(/^№\d+ /u);
      // A line of what a date includes right under its date, in the same part.
      const lines = part.split('\n');
      lines.forEach((line, index) => {
        if (line.startsWith('✅')) expect(lines[index - 1]).toMatch(/^№\d+ /u);
      });
    }
    expect(list.text.match(/^✅ входит: перелёт, проживание$/gmu)).toHaveLength(20);
    expect(list.text).not.toMatch(POINT_LINE);
  });
});
