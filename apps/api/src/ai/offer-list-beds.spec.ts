import { describe, expect, it } from 'vitest';
import { childBedForAi, formatMoney } from './ai-format.js';
import { type ListedOffer, offerList, offerListText } from './offer-list.js';
import { ROOMS_RAW_KEY } from './room-search.js';

/*
 * How a child sleeps, by the placement of the supplier (stage 10, part 42 — the dialogue of
 * 01.12.2026: «у ребёнка доп кровать есть?» told «уточнит менеджер» three times of
 * `2Adult+1chd(6-11.99)sharing`): the field of the model and the words of the list. Stage 10, part
 * 67 (the owner, 2026-12-08: «убери строку про кровать»): no word of a bed under a hotel of a list
 * of hotels, WhatsApp and Instagram alike; the lists of one hotel (its variants, its dates) keep
 * them — there they tell the variants apart.
 */

const offer = (extra: Partial<ListedOffer> = {}): ListedOffer => ({
  id: 'mpm',
  index: 1,
  hotelName: 'Millennium Place Marina',
  stars: 4,
  resortName: 'Dubai Marina',
  room: 'Superior',
  meal: 'BB',
  checkIn: '2026-12-14',
  nights: 6,
  adults: 2,
  childrenAges: [9],
  price: 2_161,
  currency: 'USD',
  raw: { placement: '2Adult+1chd(6-11.99)sharing' },
  ...extra,
});

/** A variant of two rooms: the child's with a bed of its own, the other without a child. */
const ROOMS = offer({
  adults: 4,
  price: 3_804,
  raw: {
    placement: '2Adult+1chd(6-11.99)sharing',
    [ROOMS_RAW_KEY]: [
      {
        offerId: 'a',
        adults: 2,
        childrenAges: [9],
        room: 'Superior',
        meal: 'BB',
        price: 2_161,
        currency: 'USD',
        priceKgs: null,
        placement: '2ADL+1 CHD EXB (2-11.99)',
      },
      {
        offerId: 'b',
        adults: 2,
        childrenAges: [],
        room: 'Superior',
        meal: 'BB',
        price: 1_643,
        currency: 'USD',
        priceKgs: null,
      },
    ],
  },
});

/** A variant of one hotel where the child has a bed of its own. */
const OWN = offer({
  id: 'own',
  index: 2,
  room: 'Deluxe',
  price: 2_400,
  raw: { placement: '2ADL+1 CHD EXB (2-11.99)' },
});

const BED_WORDS = /👪|кроват|спальное место|керебет|уктоочу/u;

describe('how a child sleeps (stage 10, part 42)', () => {
  it('tells the model own, shared or unknown — nothing when no child needs a bed', () => {
    expect(childBedForAi('2Adult+1chd(6-11.99)sharing', 2, [9])).toBe('shared');
    expect(childBedForAi('2ADL+1 CHD EXB (2-11.99)', 2, [9])).toBe('own');
    expect(childBedForAi('2AD+1CHD(6-11.99)', 2, [9])).toBe('unknown');
    expect(childBedForAi(null, 2, [9])).toBe('unknown');
    expect(childBedForAi('2Adult+1chd(6-11.99)sharing', 2, [1])).toBeNull();
    expect(childBedForAi('DBL', 2, [])).toBeNull();
    // One adult and a child: the two places of a room for two.
    expect(childBedForAi('1Adult+1chd(2-11.99)sharing', 1, [5])).toBeNull();
    expect(childBedForAi('2+1(2-5,99) No EXB', 2, [4], 5)).toBeNull();
  });

  it('writes no word of a bed under a hotel of a list of hotels where the child shares — WhatsApp and Instagram (stage 10, part 67)', () => {
    const input = {
      kind: 'hotels' as const,
      offers: [offer()],
      links: new Map<string, string | null>(),
      place: 'Дубай',
      departure: 'Бишкек',
    };
    const text = offerListText(input);

    expect(text).toContain(
      `BB    Superior / 2Adult+1chd(6-11.99)sharing\n${formatMoney(2_161, 'USD')}`,
    );
    expect(text).not.toMatch(BED_WORDS);
    expect(offerList({ ...input, channel: 'instagram' })!.text).not.toMatch(BED_WORDS);
  });

  it('writes no word of a bed in the rooms of a variant of several rooms of a list of hotels (stage 10, part 67)', () => {
    const input = {
      kind: 'hotels' as const,
      offers: [ROOMS],
      links: new Map<string, string | null>(),
      place: 'Дубай',
      departure: 'Бишкек',
    };
    const text = offerListText(input);

    expect(text).toContain(
      `🛏 2 взрослых, 1 ребёнок (9 лет): Superior, BB - ${formatMoney(2_161, 'USD')}`,
    );
    expect(text).toContain(`🛏 2 взрослых: Superior, BB - ${formatMoney(1_643, 'USD')}`);
    expect(text).not.toMatch(BED_WORDS);
    expect(offerList({ ...input, channel: 'instagram' })!.text).not.toMatch(BED_WORDS);
  });

  it('writes «ребёнок без отдельной кровати» under a variant of one hotel where the child shares, nothing under one with a bed', () => {
    const text = offerListText({
      kind: 'variants',
      offers: [offer(), OWN],
      links: new Map(),
      place: null,
      departure: 'Бишкек',
    });

    expect(text).toContain(
      '№1 BB    Superior / 2Adult+1chd(6-11.99)sharing\n👪 ребёнок без отдельной кровати\n',
    );
    expect(text.match(/👪/gu)).toHaveLength(1);
  });

  it('writes the bed in the line of a date of one hotel and of its rooms, and in Kyrgyz under a variant of one hotel', () => {
    const dates = offerListText({
      kind: 'hotel_dates',
      offers: [offer(), offer({ id: 'b', index: 2, checkIn: '2026-12-21', room: 'Deluxe' })],
      links: new Map(),
      place: null,
      departure: 'Бишкек',
    });
    const roomDates = offerListText({
      kind: 'hotel_dates',
      offers: [ROOMS, { ...ROOMS, id: 'c', index: 2, checkIn: '2026-12-21' }],
      links: new Map(),
      place: null,
      departure: 'Бишкек',
    });
    const kyrgyz = offerListText({
      kind: 'variants',
      offers: [offer(), OWN],
      links: new Map(),
      place: null,
      departure: 'Бишкек',
      language: 'ky',
    });
    const kyrgyzHotels = offerListText({
      kind: 'hotels',
      offers: [offer()],
      links: new Map(),
      place: 'Дубай',
      departure: 'Бишкек',
      language: 'ky',
    });

    expect(dates).toContain('ребёнок без отдельной кровати');
    expect(roomDates).toContain(
      `🛏 2 взрослых, 1 ребёнок (9 лет): Superior, BB, у ребёнка своё спальное место - ${formatMoney(2_161, 'USD')}`,
    );
    expect(kyrgyz).toContain('👪 балага өзүнчө керебет жок');
    expect(kyrgyzHotels).not.toMatch(BED_WORDS);
  });

  it('writes no line of a bed of its own under a room of one: its placement is in the line', () => {
    const text = offerListText({
      kind: 'hotels',
      offers: [offer({ raw: { placement: '2ADL+1 CHD EXB (2-11.99)' } })],
      links: new Map(),
      place: 'Дубай',
      departure: 'Бишкек',
    });

    expect(text).not.toContain('👪');
  });
});
