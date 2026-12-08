import { describe, expect, it } from 'vitest';
import { type ListedOffer, offerList, offerListText, PRICE_LINE } from './offer-list.js';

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
/** The block of what every variant includes, in the order of the managers' sample (part 39). */
const KOMPAS_BLOCK = [
  'В стоимость входит:',
  // Stage 10, part 47: «а/к Air Astana GDS» — a scheduled flight.
  '✈️ авиаперелёт Air Astana, регулярный рейс',
  '🏨 проживание',
  '🚗 групповой трансфер',
  '➕ страховка',
  '🗺️ экскурсия',
];

describe('what the tour of each variant includes, in the list (stage 10, part 32a)', () => {
  it('writes the block «В стоимость входит:» in the head when every variant includes the same: a point a line, the meal, then the nights, the party, the prices (stage 10, part 39)', () => {
    const text = offerListText({
      ...base,
      offers: [offer(), { ...offer(), id: 'other', index: 2 }],
      includes: { kompas: KOMPAS_WORDS, other: KOMPAS_WORDS },
    });

    const lines = text.split('\n');
    const head = lines.indexOf('В стоимость входит:');
    expect(lines[head - 1]).toBe('Пхукет из Алматы');
    expect(lines.slice(head, head + 7)).toEqual([...KOMPAS_BLOCK, '🍽️ питание на базе завтрака']);
    expect(lines[head + 7]).toMatch(/^📆 /u);
    expect(lines[head + 8]).toMatch(/^👫 2 взрослых/u);
    expect(lines.indexOf(PRICE_LINE)).toBe(head + 9);
    // The airline is a point of the block: no line of its own, no «✅» line at all.
    expect(lines).not.toContain('✈️ Air Astana');
    expect(text).not.toMatch(/Во все варианты|✅/u);
  });

  it('writes a line under each variant of a hotel it is known of when they differ; none under a variant without it, none under a hotel (stage 10, part 65)', () => {
    const input = {
      ...base,
      offers: [offer(), CRYSTAL, { ...offer(), id: 'unknown', index: 3 }],
      includes: { kompas: KOMPAS_WORDS, crystal: ['перелёт', 'проживание'] },
    };
    // The list of the hotels: the manager struck «✅ входит» under a hotel (stage 10, part 65).
    const hotels = offerListText(input).split('\n');
    expect(hotels.some((line) => line.startsWith('✅'))).toBe(false);
    expect(hotels).not.toContain('В стоимость входит:');

    const lines = offerListText({ ...input, kind: 'variants' }).split('\n');
    expect(lines.filter((line) => line.startsWith('✅'))).toEqual([
      '✅ входит: перелёт, групповой трансфер, страховка, экскурсия, проживание',
      '✅ входит: перелёт, проживание',
    ]);
    expect(lines[lines.indexOf('✅ входит: перелёт, проживание') + 1]).toBe('2 242 USD');
    expect(lines.at(-1)).not.toMatch(/^✅/u);
    expect(lines).not.toContain('В стоимость входит:');
  });

  it('writes no line of what is included when nothing is known, and no time of a scheduled flight', () => {
    const lines = offerListText({ ...base, offers: [offer(), CRYSTAL] }).split('\n');

    expect(lines.some((line) => line.startsWith('✅'))).toBe(false);
    expect(lines).not.toContain('В стоимость входит:');
    // The tours differ in their airline: each under its offer; the scheduled one is named by the
    // flights read (`airlines`) only — here none. Stage 10, part 47: both scheduled — in the head.
    expect(lines.filter((line) => line.startsWith('✈️'))).toEqual([
      '✈️ регулярный рейс',
      '✈️ Air Astana',
    ]);
    // Both are scheduled («GDS», «Regular»): the times of their prices are the supplier's stand-ins.
    expect(lines.some((line) => line.startsWith('🕐'))).toBe(false);
  });

  it('takes the airline the code decided for a variant before the one of its tour', () => {
    const lines = offerListText({
      ...base,
      offers: [offer(), CRYSTAL],
      airlines: { crystal: 'Air Astana' },
    }).split('\n');

    expect(lines).toContain('✈️ Air Astana, регулярный рейс');
    expect(lines.filter((line) => line === '✈️ Air Astana, регулярный рейс')).toHaveLength(1);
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
    const block = variants.indexOf('В стоимость входит:');
    expect(variants.slice(block, block + 4)).toEqual([
      'В стоимость входит:',
      '✈️ авиаперелёт Air Astana, регулярный рейс',
      '🏨 проживание',
      '🍽️ питание на базе завтрака',
    ]);
    expect(variants.at(-1)).not.toMatch(/^✅/u);

    // The dates of a hotel that all include the same (stage 10, part 33): in the head too.
    const same = offerListText({
      ...base,
      kind: 'hotel_dates',
      offers: [offer(), { ...offer(), id: 'late', index: 2, checkIn: '2027-01-14' }],
      includes: { kompas: ['перелёт', 'проживание'], late: ['перелёт', 'проживание'] },
    }).split('\n');
    const head = same.indexOf('В стоимость входит:');
    expect(same.slice(head, head + 3)).toEqual([
      'В стоимость входит:',
      '✈️ авиаперелёт Air Astana, регулярный рейс',
      '🏨 проживание',
    ]);
    expect(same.at(-1)).toBe('№2 14.01 - 6 ночей - 2 400 USD');
  });

  it('writes the block in the first block of Instagram, without the meal (it is in each hotel), the prices in the last', () => {
    const same = offerList({
      ...base,
      offers: [offer(), { ...offer(), id: 'other', index: 2 }],
      includes: { kompas: KOMPAS_WORDS, other: KOMPAS_WORDS },
      channel: 'instagram',
    })!;
    const blocks = same.text.split('\n\n');
    expect(blocks[0]).toBe(['Пхукет из Алматы, 2 взрослых', ...KOMPAS_BLOCK].join('\n'));
    expect(blocks.at(-1)).toBe(PRICE_LINE);

    const differ = offerList({
      ...base,
      offers: [offer(), CRYSTAL],
      includes: { crystal: ['перелёт', 'проживание'] },
      channel: 'instagram',
    })!;
    // Stage 10, part 65: no «✅ входит» under a hotel.
    expect(differ.text).not.toContain('✅');
    expect(differ.text).not.toContain('В стоимость входит:');
    expect(differ.text.split('\n\n').at(-1)).toBe(PRICE_LINE);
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
      includes: { big: KOMPAS_WORDS, other: KOMPAS_WORDS },
      channel: 'instagram',
    })!;

    expect(Buffer.byteLength(list.text.split('\n\n')[1]!, 'utf8')).toBeGreaterThan(650);
    expect(list.parts![0]).toMatch(/^Пхукет из Алматы[\s\S]*В стоимость входит:[\s\S]*№1 /u);
    for (const part of list.parts!) {
      expect(Buffer.byteLength(part, 'utf8')).toBeLessThanOrEqual(950);
    }

    // The head and the first block together over a part: the head goes first alone, no part over it.
    const huge = offerList({
      ...base,
      offers: [big, { ...offer(), id: 'other', index: 2 }],
      links: new Map([['big', `https://www.booking.com/hotel/th/${'a'.repeat(400)}.html`]]),
      includes: { big: KOMPAS_WORDS, other: KOMPAS_WORDS },
      channel: 'instagram',
    })!;
    expect(huge.parts![0]).not.toContain('№1 ');
    for (const part of huge.parts!) {
      expect(Buffer.byteLength(part, 'utf8')).toBeLessThanOrEqual(950);
    }
  });

  it('writes the block in the head of the variants of a hotel in Instagram too', () => {
    const list = offerList({
      ...base,
      kind: 'variants',
      offers: [offer(), { ...offer(), id: 'suite', index: 2, room: 'Suite' }],
      includes: { kompas: ['перелёт', 'проживание'], suite: ['перелёт', 'проживание'] },
      channel: 'instagram',
    })!;
    const head = list.parts![0]!.split('\n\n')[0]!.split('\n');
    const block = head.indexOf('В стоимость входит:');

    expect(head.slice(block, block + 3)).toEqual([
      'В стоимость входит:',
      '✈️ авиаперелёт Air Astana, регулярный рейс',
      '🏨 проживание',
    ]);
    expect(list.text.split('\n').at(-1)).not.toMatch(/^✅/u);
  });

  it('writes the block in Kyrgyz with the Kyrgyz words of the points (stage 10, part 39)', () => {
    const lines = offerListText({
      ...base,
      offers: [offer(), { ...offer(), id: 'other', index: 2 }],
      includes: { kompas: KOMPAS_WORDS, other: KOMPAS_WORDS },
      language: 'ky',
    }).split('\n');
    const head = lines.indexOf('Баасына кирет:');

    expect(lines.slice(head, head + 6)).toEqual([
      'Баасына кирет:',
      '✈️ авиабилет Air Astana, регулярдуу рейс',
      '🏨 отелде жашоо',
      '🚗 топтук трансфер',
      '➕ камсыздандыруу',
      '🗺️ экскурсия',
    ]);
  });

  it('heads a list of one date of departure with that date, not «с … по …» of the same date (stage 10, part 39)', () => {
    // One departure, the nights differ: the head of the dates of a list of offers that differ.
    const longer = offer({
      id: 'longer',
      index: 2,
      nights: 7,
      raw: { ...offer().raw, checkOut: '2027-01-14' },
    });
    const one = offerListText({ ...base, offers: [offer(), longer] }).split('\n');
    expect(one[0]).toBe('Вылет 07.01.2027');
    expect(one.join('\n')).not.toContain('Вылет с 07.01.2027 по 07.01.2027');

    const ky = offerListText({ ...base, offers: [offer(), longer], language: 'ky' }).split('\n');
    expect(ky[0]).toBe('Учуу күнү: 07.01.2027');

    // Two dates: the span, as before.
    const two = offerListText({
      ...base,
      offers: [offer(), { ...longer, checkIn: '2027-01-08' }],
    }).split('\n');
    expect(two[0]).toBe('Вылет с 07.01.2027 по 08.01.2027');
  });
});
