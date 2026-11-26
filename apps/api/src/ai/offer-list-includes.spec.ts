import { describe, expect, it } from 'vitest';
import {
  INSTAGRAM_LIST_QUESTION,
  type ListedOffer,
  offerList,
  offerListText,
  PRICE_LINE,
} from './offer-list.js';

/** An offer of Phuket from Almaty (the dialogue of 25.11), unless changed. */
const offer = (extra: Partial<ListedOffer> = {}): ListedOffer => ({
  id: 'kompas',
  index: 1,
  hotelName: 'Andaman Bay Resort',
  stars: 4,
  resortName: 'Пхукет',
  room: 'Deluxe',
  meal: 'BB',
  checkIn: '2027-01-07',
  nights: 6,
  adults: 2,
  childrenAges: [],
  price: 2_400,
  currency: 'USD',
  raw: {
    tour: 'TH: Курорты Андаманского моря из Алматы (прилет Пхукет) а/к Air Astana GDS',
    checkOut: '2027-01-13',
    departureTimes: ['00:30'],
  },
  ...extra,
});
const CRYSTAL = offer({
  id: 'crystal',
  index: 2,
  hotelName: 'Ramada By Wyndham Phuket Deevana',
  price: 2_242,
  raw: { tour: 'Almaty Phuket Regular', checkOut: '2027-01-13', departureTimes: ['00:30'] },
});
const KOMPAS_WORDS = ['перелёт', 'групповой трансфер', 'страховка', 'экскурсия', 'проживание'];
const base = {
  kind: 'hotels' as const,
  links: new Map<string, string | null>(),
  place: 'Пхукет',
  departure: 'Алматы',
};

describe('what the tour of each variant includes, in the list (stage 10, part 32a)', () => {
  it('writes one line in the head after the airline when every variant includes the same, never the lines of a setting', () => {
    const text = offerListText({
      ...base,
      offers: [offer(), { ...offer(), id: 'other', index: 2 }],
      includes: { kompas: KOMPAS_WORDS, other: KOMPAS_WORDS },
    });

    // Stage 10, part 33: in the head, after the airline and before the prices — not under the list.
    const lines = text.split('\n');
    expect(lines[lines.indexOf('✈️ Air Astana') + 1]).toBe(
      '✅ Во все варианты входит: перелёт, групповой трансфер, страховка, экскурсия, проживание',
    );
    expect(lines.indexOf(PRICE_LINE)).toBeGreaterThan(lines.indexOf('✈️ Air Astana') + 1);
    expect(lines.filter((line) => line.startsWith('✅'))).toHaveLength(1);
    expect(lines.at(-1)).not.toMatch(/^✅/u);
    expect(text).not.toMatch(/В стоимость входит|медицинская страховка|авиаперелёт/u);
    expect(text.split('\n')).toContain('✈️ Air Astana');
  });

  it('writes a line under each variant it is known of when they differ; none under a variant without it', () => {
    const lines = offerListText({
      ...base,
      offers: [offer(), CRYSTAL, { ...offer(), id: 'unknown', index: 3 }],
      includes: { kompas: KOMPAS_WORDS, crystal: ['перелёт', 'проживание'] },
    }).split('\n');

    expect(lines.filter((line) => line.startsWith('✅'))).toEqual([
      '✅ входит: перелёт, групповой трансфер, страховка, экскурсия, проживание',
      '✅ входит: перелёт, проживание',
    ]);
    expect(lines[lines.indexOf('✅ входит: перелёт, проживание') + 1]).toBe('2 242 USD');
    expect(lines.at(-1)).not.toMatch(/^✅/u);
  });

  it('writes no line of what is included when nothing is known, and no time of a scheduled flight', () => {
    const lines = offerListText({ ...base, offers: [offer(), CRYSTAL] }).split('\n');

    expect(lines.some((line) => line.startsWith('✅'))).toBe(false);
    // The tours differ in their airline: each under its offer; the scheduled one is named by the
    // flights read (`airlines`) only — here none.
    expect(lines.filter((line) => line.startsWith('✈️'))).toEqual(['✈️ Air Astana']);
    // Both are scheduled («GDS», «Regular»): the times of their prices are the supplier's stand-ins.
    expect(lines.some((line) => line.startsWith('🕐'))).toBe(false);
  });

  it('takes the airline the code decided for a variant before the one of its tour', () => {
    const lines = offerListText({
      ...base,
      offers: [offer(), CRYSTAL],
      airlines: { crystal: 'Air Astana' },
    }).split('\n');

    expect(lines).toContain('✈️ Air Astana');
    expect(lines.filter((line) => line === '✈️ Air Astana')).toHaveLength(1);
  });

  it('writes the same in the list of the dates of a hotel and of the variants of a hotel', () => {
    const dates = offerListText({
      ...base,
      kind: 'hotel_dates',
      offers: [offer(), { ...offer(), id: 'late', index: 2, checkIn: '2027-01-14' }],
      includes: { kompas: ['перелёт', 'проживание'] },
    }).split('\n');
    expect(dates.slice(-3)).toEqual([
      '№1 07.01 - 6 ночей - 2 400 USD',
      '✅ входит: перелёт, проживание',
      '№2 14.01 - 6 ночей - 2 400 USD',
    ]);

    const variants = offerListText({
      ...base,
      kind: 'variants',
      offers: [offer(), { ...offer(), id: 'suite', index: 2, room: 'Suite' }],
      includes: { kompas: ['перелёт', 'проживание'], suite: ['перелёт', 'проживание'] },
    }).split('\n');
    expect(variants[variants.indexOf('✈️ Air Astana') + 1]).toBe(
      '✅ Во все варианты входит: перелёт, проживание',
    );
    expect(variants.at(-1)).not.toMatch(/^✅/u);

    // The dates of a hotel that all include the same (stage 10, part 33): in the head too.
    const same = offerListText({
      ...base,
      kind: 'hotel_dates',
      offers: [offer(), { ...offer(), id: 'late', index: 2, checkIn: '2027-01-14' }],
      includes: { kompas: ['перелёт', 'проживание'], late: ['перелёт', 'проживание'] },
    }).split('\n');
    expect(same[same.indexOf('✈️ Air Astana') + 1]).toBe(
      '✅ Во все варианты входит: перелёт, проживание',
    );
    expect(same.at(-1)).toBe('№2 14.01 - 6 ночей - 2 400 USD');
  });

  it('writes the airline and what all include in the first block of Instagram, the prices in the last', () => {
    const same = offerList({
      ...base,
      offers: [offer(), { ...offer(), id: 'other', index: 2 }],
      includes: { kompas: KOMPAS_WORDS, other: KOMPAS_WORDS },
      channel: 'instagram',
    })!;
    const blocks = same.text.split('\n\n');
    expect(blocks[0]).toBe(
      'Пхукет из Алматы, 2 взрослых\n✈️ Air Astana\n✅ Во все варианты входит: перелёт, групповой трансфер, страховка, экскурсия, проживание',
    );
    expect(blocks.slice(-2)).toEqual([PRICE_LINE, INSTAGRAM_LIST_QUESTION]);

    const differ = offerList({
      ...base,
      offers: [offer(), CRYSTAL],
      includes: { crystal: ['перелёт', 'проживание'] },
      channel: 'instagram',
    })!;
    expect(differ.text).toContain('✅ входит: перелёт, проживание\n💰 2 242 USD');
    expect(differ.text.split('\n\n').slice(-2)).toEqual([PRICE_LINE, INSTAGRAM_LIST_QUESTION]);
    // No time of the flight of the scheduled one.
    expect(differ.text).toContain('📅 07.01, 6 ночей\n🍽 питание на базе завтрака, номер Deluxe\n');
  });

  it('keeps the head with the first block when the head is long: no part of the head alone', () => {
    const big = offer({
      id: 'big',
      hotelName: 'Ж'.repeat(60),
      room: 'Д'.repeat(60),
      meal: 'Ф'.repeat(60),
    });
    const list = offerList({
      ...base,
      offers: [big, { ...offer(), id: 'other', index: 2 }],
      links: new Map([['big', `https://www.booking.com/hotel/th/${'a'.repeat(190)}.html`]]),
      ratings: new Map([['big', { score: 8.1, reviews: 1200 }]]),
      includes: { big: KOMPAS_WORDS, other: KOMPAS_WORDS },
      channel: 'instagram',
    })!;

    expect(Buffer.byteLength(list.text.split('\n\n')[1]!, 'utf8')).toBeGreaterThan(650);
    expect(list.parts![0]).toMatch(/^Пхукет из Алматы[\s\S]*✅ Во все варианты входит[\s\S]*№1 /u);
    for (const part of list.parts!) {
      expect(Buffer.byteLength(part, 'utf8')).toBeLessThanOrEqual(950);
    }

    // The head and the first block together over a part: the head goes first alone, no part over it.
    const huge = offerList({
      ...base,
      offers: [big, { ...offer(), id: 'other', index: 2 }],
      links: new Map([['big', `https://www.booking.com/hotel/th/${'a'.repeat(400)}.html`]]),
      ratings: new Map([['big', { score: 8.1, reviews: 1200 }]]),
      includes: { big: KOMPAS_WORDS, other: KOMPAS_WORDS },
      channel: 'instagram',
    })!;
    expect(huge.parts![0]).not.toContain('№1 ');
    for (const part of huge.parts!) {
      expect(Buffer.byteLength(part, 'utf8')).toBeLessThanOrEqual(950);
    }
  });

  it('writes what all include in the head of the variants of a hotel in Instagram too', () => {
    const list = offerList({
      ...base,
      kind: 'variants',
      offers: [offer(), { ...offer(), id: 'suite', index: 2, room: 'Suite' }],
      includes: { kompas: ['перелёт', 'проживание'], suite: ['перелёт', 'проживание'] },
      channel: 'instagram',
    })!;
    const head = list.parts![0]!.split('\n\n')[0]!.split('\n');

    expect(head[head.indexOf('✈️ Air Astana') + 1]).toBe(
      '✅ Во все варианты входит: перелёт, проживание',
    );
    expect(list.text.split('\n').at(-1)).not.toMatch(/^✅/u);
  });
});
