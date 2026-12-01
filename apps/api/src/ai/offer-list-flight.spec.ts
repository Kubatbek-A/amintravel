import { describe, expect, it } from 'vitest';
import { excursionOf } from './excursions.js';
import { airlineOf, type ListedOffer, offerList, offerListText } from './offer-list.js';

/*
 * The kind of the flight, the seats and the rooms, the excursion in the customer's list (stage 10,
 * part 47 — the owner, 01.12.2026: the kind «одним словом в строке перелёта»; the seats of the
 * flight and the rooms of the hotel each a line of its own, few seats of every variant one line
 * of the head; the excursion named shortly).
 */

const BLOCK = 'TH: Курорты Андаманского моря из Алматы (прилет Пхукет) а/к Air Astana block Ст 2';
const GDS = 'TH: Курорты Андаманского моря из Алматы (прилет Пхукет) а/к Air Astana GDS';
const PHUKET = excursionOf(
  'Экскурсии: TH: Group Exc Discovery Tour Phuket: Храм Ват Чалонг+змеиная ферма+королевская аптека+ювелирный и латексный центр (free, 5 ч)',
)!;
const PATTAYA = excursionOf('Экскурсии: TH: TK Group Exc City Tour Pattaya (free, 4 ч)')!;
const WORDS = ['перелёт', 'групповой трансфер', 'страховка', 'экскурсия', 'проживание'];

/** A variant of Phuket from Almaty (the dialogue of 01.12.2026), at `index`, unless changed. */
const offer = (index: number, extra: Partial<ListedOffer> = {}): ListedOffer => ({
  id: `o${index}`,
  index,
  hotelName: ['Andaman Beach Hotel Phuket', 'Courtyard By Marriott Phuket', 'Kata Sea Breeze'][
    index - 1
  ]!,
  stars: 4,
  resortName: 'Пхукет',
  room: 'Deluxe',
  meal: 'BB',
  checkIn: '2026-12-25',
  nights: 7,
  adults: 2,
  childrenAges: [],
  price: 3_000 + index * 100,
  currency: 'USD',
  hotelAvailability: 'yes',
  flightThere: 'yes',
  flightBack: 'yes',
  raw: { tour: BLOCK, checkOut: '2027-01-01' },
  ...extra,
});
const base = {
  kind: 'hotels' as const,
  links: new Map<string, string | null>(),
  place: 'Пхукет',
  departure: 'Алматы',
};
const all = (ids: readonly string[]) => Object.fromEntries(ids.map((id) => [id, WORDS]));
const lines = (text: string) => text.split('\n');

describe('the kind of the flight in the list (stage 10, part 47)', () => {
  it('reads the airline of the tour of the dialogue: the note after the kind of the flight left out', () => {
    // «а/к Air Astana block Ст 2» was «Air Astana block Ст 2»: no airline common to the list.
    expect(airlineOf(BLOCK)).toBe('Air Astana');
    expect(airlineOf(`${GDS} +1 (my seat)`)).toBe('Air Astana');
    expect(airlineOf('UZB: Ташкент из Алматы а/к Air Astana Soft Block Ст 3')).toBe('Air Astana');
    // The kind in the brackets as a tag, the note of the seats without a kind (the review of part 47).
    expect(airlineOf('UZB: Ташкент из Алматы (Soft Block: AirAstana)')).toBe('Air Astana');
    expect(airlineOf('UZB: Ташкент из Алматы (Block: Air Astana)')).toBe('Air Astana');
    expect(airlineOf('UZB: Ташкент из Алматы а/к Air Astana Ст 2')).toBe('Air Astana');
    // Nothing reliable — no airline, never a heap of words.
    expect(airlineOf('UZB: Ташкент из Алматы (Soft Block: Ст 2)')).toBeUndefined();
  });

  it('writes the kind of every variant once, in the line of the flight', () => {
    const offers = [offer(1), offer(2), offer(3)];

    const block = lines(offerListText({ ...base, offers, includes: all(['o1', 'o2', 'o3']) }));
    const bare = lines(offerListText({ ...base, offers }));

    expect(block).toContain('✈️ авиаперелёт Air Astana, чартер');
    expect(bare).toContain('✈️ Air Astana, чартер');
    expect(bare.filter((line) => /чартер|регулярн/u.test(line))).toHaveLength(1);
    // Scheduled flights all — «регулярный рейс» of the head.
    const regular = offers.map((one) => ({ ...one, raw: { ...one.raw, tour: GDS } }));
    expect(lines(offerListText({ ...base, offers: regular }))).toContain(
      '✈️ Air Astana, регулярный рейс',
    );
  });

  it('writes «регулярный рейс» under the scheduled variant of a list of both kinds, nothing in the head', () => {
    const text = offerListText({
      ...base,
      offers: [offer(1), offer(2), offer(3, { raw: { tour: GDS, checkOut: '2027-01-01' } })],
      includes: all(['o1', 'o2', 'o3']),
    });

    expect(lines(text)).toContain('✈️ авиаперелёт Air Astana');
    const third = text.split('\n\n').find((block) => block.startsWith('№3'))!;
    expect(lines(third)).toContain('✈️ регулярный рейс');
    expect(text.match(/регулярный рейс/gu)).toHaveLength(1);
    expect(text).not.toMatch(/чартер/u);
  });

  it('reads the kind of the tour, never of the room, and writes none of a tour nothing is said of', () => {
    const room = offerListText({
      ...base,
      offers: [
        offer(1, { room: 'Guest Room - Block', raw: { tour: GDS, checkOut: '2027-01-01' } }),
      ],
    });
    const unknown = offerListText({
      ...base,
      offers: [offer(1, { raw: { tour: 'Bishkek Phu Quoc', checkOut: '2027-01-01' } })],
    });

    expect(lines(room)).toContain('✈️ Air Astana, регулярный рейс');
    expect(room).not.toMatch(/чартер/u);
    expect(unknown).not.toMatch(/чартер|регулярн/u);
  });
});

describe('the seats of the flight and the rooms of the hotel in the list (stage 10, part 47)', () => {
  it('writes few seats on the flight of every variant once, after the prices, and the rooms of a hotel under it', () => {
    // The dialogue of 01.12.2026: the flight there with few seats for all; one hotel with few rooms.
    const text = offerListText({
      ...base,
      offers: [
        offer(1, { flightThere: 'few', hotelAvailability: 'request' }),
        offer(2, { flightThere: 'few' }),
        offer(3, { flightThere: 'few', hotelAvailability: 'few' }),
      ],
      onRequest: new Set(['o1']),
    });

    expect(text.match(/на рейс туда мест осталось мало/gu)).toHaveLength(1);
    const head = text.split('\n\n')[0]!;
    expect(lines(head).at(-1)).toBe('✈️ на рейс туда мест осталось мало');
    const blocks = text.split('\n\n');
    expect(lines(blocks[1]!)).toContain('🏨 отель под запрос - менеджер подтвердит');
    expect(lines(blocks[3]!)).toContain('🏨 в отеле номеров мало');
    expect(lines(blocks[2]!).some((line) => line.startsWith('🏨'))).toBe(false);
  });

  it('writes the seats under each variant when they differ, with the flight', () => {
    const text = offerListText({
      ...base,
      offers: [
        offer(1, { flightThere: 'few' }),
        offer(2, { flightBack: 'few' }),
        offer(3, { flightThere: 'few', flightBack: 'few' }),
      ],
    });

    const blocks = text.split('\n\n');
    expect(lines(blocks[0]!).some((line) => line.includes('мест осталось мало'))).toBe(false);
    expect(lines(blocks[1]!)).toContain('✈️ на рейс туда мест осталось мало');
    expect(lines(blocks[2]!)).toContain('✈️ на рейс обратно мест осталось мало');
    expect(lines(blocks[3]!)).toContain('✈️ на рейсы туда и обратно мест осталось мало');
  });

  it('writes the seats of a list of one variant under it', () => {
    const text = offerListText({ ...base, offers: [offer(1, { flightThere: 'few' })] });

    const blocks = text.split('\n\n');
    expect(lines(blocks[1]!)).toContain('✈️ на рейс туда мест осталось мало');
  });

  it('does not say «one flight» of variants that fly on different days: the seats under each variant, none in the head', () => {
    // The review of part 47: few seats on each one's own flight — not one flight of the list.
    const offers = [
      offer(1, { flightThere: 'few' }),
      offer(2, { flightThere: 'few', checkIn: '2026-12-27' }),
    ];

    for (const text of [
      offerListText({ ...base, offers }),
      offerList({ ...base, offers, channel: 'instagram' })!.text,
    ]) {
      expect(text.match(/на рейс туда мест осталось мало/gu)).toHaveLength(2);
      expect(text.split('\n\n')[0]).not.toContain('мест осталось мало');
    }
    // The same day and nights, but two airlines: one flight no more.
    const airlines = offerListText({
      ...base,
      offers: [offer(1, { flightThere: 'few' }), offer(2, { flightThere: 'few' })],
      airlines: { o1: 'Air Astana', o2: 'SCAT' },
    });
    expect(airlines.match(/на рейс туда мест осталось мало/gu)).toHaveLength(2);
  });

  it('writes the seats and the rooms under each variant of one hotel, of its dates, and of a list of one variant', () => {
    const same = (one: ListedOffer): ListedOffer => ({ ...one, hotelName: 'Andaman Beach Hotel' });
    const variants = [
      offer(1, { flightThere: 'few', hotelAvailability: 'few' }),
      offer(2, { flightBack: 'few' }),
    ].map(same);
    const text = offerListText({ ...base, kind: 'variants', offers: variants });
    const blocks = text.split('\n\n');
    expect(lines(blocks[1]!)).toContain('✈️ на рейс туда мест осталось мало');
    expect(lines(blocks[1]!)).toContain('🏨 в отеле номеров мало');
    expect(lines(blocks[2]!)).toContain('✈️ на рейс обратно мест осталось мало');

    const one = offerListText({
      ...base,
      kind: 'variants',
      offers: [same(offer(1, { flightThere: 'few', hotelAvailability: 'few' }))],
    });
    expect(lines(one)).toContain('✈️ на рейс туда мест осталось мало');
    expect(lines(one)).toContain('🏨 в отеле номеров мало');

    const dates = offerListText({
      ...base,
      kind: 'hotel_dates',
      offers: [
        offer(1, { flightThere: 'few', hotelAvailability: 'few' }),
        offer(2, { checkIn: '2026-12-26' }),
      ].map(same),
    });
    const at1 = lines(dates).findIndex((line) => line.startsWith('№1'));
    expect(lines(dates).slice(at1, at1 + 3)).toContain('✈️ на рейс туда мест осталось мало');
    expect(lines(dates)).toContain('🏨 в отеле номеров мало');
    expect(
      lines(dates)
        .slice(at1 + 3)
        .join('\n'),
    ).not.toContain('мало');
  });

  it('writes the same in the list of Instagram and in Kyrgyz', () => {
    const offers = [
      offer(1, { flightThere: 'few' }),
      offer(2, { flightThere: 'few', hotelAvailability: 'few' }),
    ];

    const instagram = offerList({ ...base, offers, channel: 'instagram' })!.text;
    const kyrgyz = offerListText({ ...base, offers, language: 'ky' });

    expect(instagram.match(/на рейс туда мест осталось мало/gu)).toHaveLength(1);
    expect(instagram).toContain('🏨 в отеле номеров мало');
    expect(instagram).toContain('✈️ Air Astana, чартер');
    expect(kyrgyz).toContain('✈️ барчу рейсте орун аз калды');
    expect(kyrgyz).toContain('🏨 отелде номер аз калды');
    expect(kyrgyz).toContain('✈️ Air Astana, чартер');
  });
});

describe('the excursion in the list (stage 10, part 47)', () => {
  const ids = ['o1', 'o2', 'o3'];
  const offers = [offer(1), offer(2), offer(3)];

  it('names the one excursion of every variant in the block of the head', () => {
    const text = offerListText({
      ...base,
      offers,
      includes: all(ids),
      excursions: { o1: [PHUKET], o2: [PHUKET], o3: [PHUKET] },
    });

    expect(lines(text)).toContain('🗺️ экскурсия: Discovery Tour Phuket (5 ч)');
    expect(text.match(/Discovery Tour Phuket/gu)).toHaveLength(1);
  });

  it('writes «экскурсия» in the head and the name under each variant when they differ', () => {
    const text = offerListText({
      ...base,
      offers,
      includes: all(ids),
      excursions: { o1: [PHUKET], o2: [PATTAYA], o3: [PHUKET] },
    });

    const blocks = text.split('\n\n');
    expect(lines(blocks[0]!)).toContain('🗺️ экскурсия');
    expect(lines(blocks[1]!)).toContain('🗺️ экскурсия: Discovery Tour Phuket (5 ч)');
    expect(lines(blocks[2]!)).toContain('🗺️ экскурсия: City Tour Pattaya (4 ч)');
  });

  it('names it under the variant whose package has it when the packages differ, and nowhere without one', () => {
    const differ = offerListText({
      ...base,
      offers,
      includes: { o1: WORDS, o2: ['перелёт', 'проживание'] },
      excursions: { o1: [PHUKET] },
    });
    const none = offerListText({ ...base, offers, includes: { o1: ['перелёт', 'проживание'] } });

    const blocks = differ.split('\n\n');
    expect(lines(blocks[1]!)).toContain('🗺️ экскурсия: Discovery Tour Phuket (5 ч)');
    expect(differ.match(/Discovery Tour/gu)).toHaveLength(1);
    expect(none).not.toMatch(/экскурси/u);
  });

  it('names it in Kyrgyz and in the list of Instagram', () => {
    const excursions = { o1: [PHUKET], o2: [PATTAYA] };
    const two = [offer(1), offer(2)];

    const kyrgyz = offerListText({
      ...base,
      offers: two,
      includes: all(['o1', 'o2']),
      excursions,
      language: 'ky',
    });
    const instagram = offerList({
      ...base,
      offers: two,
      includes: all(['o1', 'o2']),
      excursions,
      channel: 'instagram',
    })!.text;

    expect(kyrgyz).toContain('🗺️ экскурсия: Discovery Tour Phuket (5 саат)');
    expect(instagram).toContain('🗺️ экскурсия: City Tour Pattaya (4 ч)');
  });
});

describe('the dates of one hotel (stage 10, part 47)', () => {
  it('writes the kind of a scheduled date in its line, few seats of all once, the excursion of all in the head', () => {
    const dates = [
      offer(1, { flightThere: 'few' }),
      offer(2, {
        flightThere: 'few',
        checkIn: '2026-12-26',
        raw: { tour: GDS, checkOut: '2027-01-02' },
      }),
    ].map((one) => ({ ...one, hotelName: 'Andaman Beach Hotel Phuket' }));

    const text = offerListText({
      ...base,
      kind: 'hotel_dates',
      offers: dates,
      includes: all(['o1', 'o2']),
      excursions: { o1: [PHUKET], o2: [PHUKET] },
    });

    expect(text.match(/на рейс туда мест осталось мало/gu)).toHaveLength(1);
    expect(lines(text).find((line) => line.startsWith('№2'))).toContain('✈️ регулярный рейс');
    expect(lines(text)).toContain('🗺️ экскурсия: Discovery Tour Phuket (5 ч)');
  });
});
