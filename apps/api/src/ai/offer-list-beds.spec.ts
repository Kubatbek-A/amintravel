import { describe, expect, it } from 'vitest';
import { childBedForAi, formatMoney } from './ai-format.js';
import { type ListedOffer, offerListText } from './offer-list.js';
import { ROOMS_RAW_KEY } from './room-search.js';

/*
 * How a child sleeps, by the placement of the supplier (stage 10, part 42 — the dialogue of
 * 01.12.2026: «у ребёнка доп кровать есть?» told «уточнит менеджер» three times of
 * `2Adult+1chd(6-11.99)sharing`): the field of the model and the words of the list.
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

  it('writes «ребёнок без отдельной кровати» under a room of one where the child shares', () => {
    const text = offerListText({
      kind: 'hotels',
      offers: [offer()],
      links: new Map(),
      place: 'Дубай',
      departure: 'Бишкек',
    });

    expect(text).toContain(
      'BB    Superior / 2Adult+1chd(6-11.99)sharing\n👪 ребёнок без отдельной кровати\n',
    );
  });

  it('writes the bed of each room of a variant of several rooms, nothing of a room without a child', () => {
    const text = offerListText({
      kind: 'hotels',
      offers: [
        offer({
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
        }),
      ],
      links: new Map(),
      place: 'Дубай',
      departure: 'Бишкек',
    });

    expect(text).toContain(
      `🛏 2 взрослых, 1 ребёнок (9 лет): Superior, BB, у ребёнка своё спальное место - ${formatMoney(2_161, 'USD')}`,
    );
    expect(text).toContain(`🛏 2 взрослых: Superior, BB - ${formatMoney(1_643, 'USD')}`);
    expect(text).not.toContain('👪');
  });

  it('writes the bed in the line of a date of one hotel, and in Kyrgyz', () => {
    const dates = offerListText({
      kind: 'hotel_dates',
      offers: [offer(), offer({ id: 'b', index: 2, checkIn: '2026-12-21', room: 'Deluxe' })],
      links: new Map(),
      place: null,
      departure: 'Бишкек',
    });
    const kyrgyz = offerListText({
      kind: 'hotels',
      offers: [offer()],
      links: new Map(),
      place: 'Дубай',
      departure: 'Бишкек',
      language: 'ky',
    });

    expect(dates).toContain('ребёнок без отдельной кровати');
    expect(kyrgyz).toContain('👪 балага өзүнчө керебет жок');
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
