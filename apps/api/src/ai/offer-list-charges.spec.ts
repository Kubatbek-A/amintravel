import { describe, expect, it } from 'vitest';
import type { OfferCharges } from '../search/offer-charges.js';
import { includesWords } from './list-includes.js';
import { type ListedOffer, offerList, offerListText } from './offer-list.js';
import { ROOMS_RAW_KEY } from './room-search.js';

/*
 * The price of the list with the required extras (stage 10, part 41 — the owner, 2026-12-01: the
 * main price the total, under it what it is made of): Innvista Hotels Belek, 28.12, 6 nights, two
 * rooms — 3 437,68 EUR of the tour and the gala dinner of 350 EUR.
 */
const offer = (extra: Partial<ListedOffer> = {}): ListedOffer => ({
  id: 'innvista',
  index: 1,
  hotelName: 'INNVISTA HOTELS BELEK',
  stars: 5,
  resortName: 'Белек',
  room: 'STANDARD ROOM',
  meal: 'AI',
  checkIn: '2026-12-28',
  nights: 6,
  adults: 2,
  childrenAges: [],
  price: 1_865.66,
  currency: 'EUR',
  raw: {
    tour: 'TR: Анталия из Бишкека (GDS: Pegasus Airlines прямой рейс)',
    checkOut: '2027-01-03',
  },
  ...extra,
});
const gala = (rooms: number[], currency = 'EUR') => ({
  name: 'TR: NEW YEAR GALA DINNER',
  date: '2026-12-31',
  amount: rooms.reduce((sum, one) => sum + one, 0),
  currency,
  rooms,
  dinner: true,
});
const charges = (tour: number, extra: Partial<OfferCharges> = {}): OfferCharges => ({
  status: 'found',
  complete: true,
  tour,
  currency: 'EUR',
  total: tour + 200,
  required: [gala([200])],
  otherCurrency: [],
  optional: [],
  dinner: 'required',
  ...extra,
});
const base = {
  kind: 'hotels' as const,
  links: new Map<string, string | null>(),
  place: 'Белек',
  departure: 'Бишкек',
};
const part = (adults: number, childrenAges: number[], price: number, offerId: string) => ({
  offerId,
  adults,
  childrenAges,
  room: 'STANDARD ROOM',
  meal: 'AI',
  price,
  currency: 'EUR',
  priceKgs: null,
});
const ROOMS = offer({
  price: 3_437.68,
  adults: 3,
  childrenAges: [9],
  raw: {
    ...offer().raw,
    [ROOMS_RAW_KEY]: [part(2, [], 1_865.66, 'a'), part(1, [9], 1_572.02, 'b')],
  },
});
const ROOMS_CHARGES = charges(3_437.68, { total: 3_787.68, required: [gala([200, 150])] });

describe('the price of the list with the required extras (stage 10, part 41)', () => {
  it('writes the total as the price, and under it the dinner it holds', () => {
    const lines = offerListText({
      ...base,
      offers: [offer()],
      charges: { innvista: charges(1_865.66) },
    }).split('\n');

    const at = lines.indexOf('2 066 EUR');
    expect(at).toBeGreaterThan(0);
    expect(lines[at + 1]).toBe('в том числе обязательный новогодний ужин 31.12 - 200 EUR');
    expect(lines).not.toContain('1 866 EUR');
  });

  it('writes the total of the rooms and the dinner of all of them: 3 788 EUR, 350 EUR (the task of 30.11)', () => {
    const lines = offerListText({
      ...base,
      offers: [ROOMS],
      charges: { innvista: ROOMS_CHARGES },
    }).split('\n');

    expect(lines).toContain('🛏 2 взрослых: Standard Room, AI - 1 866 EUR');
    const at = lines.indexOf('Всего за 2 номера: 3 788 EUR');
    expect(at).toBeGreaterThan(0);
    expect(lines[at + 1]).toBe('в том числе обязательный новогодний ужин 31.12 - 350 EUR');
  });

  it('names a second required extra by its name, the two in one line', () => {
    const buffet = {
      name: 'CN: Питание: Buffet dinner (once per stay)',
      date: null,
      amount: 135,
      currency: 'EUR',
      rooms: [135],
      dinner: false,
    };
    const text = offerListText({
      ...base,
      offers: [offer()],
      charges: {
        innvista: charges(1_865.66, { total: 2_200.66, required: [gala([200]), buffet] }),
      },
    });
    expect(text).toContain(
      '2 201 EUR\nв том числе обязательные доплаты: новогодний ужин 31.12 - 200 EUR; Buffet dinner (once per stay) - 135 EUR',
    );
    const alone = offerListText({
      ...base,
      offers: [offer()],
      charges: {
        innvista: charges(1_865.66, { total: 2_000.66, required: [buffet], dinner: null }),
      },
    });
    expect(alone).toContain(
      'в том числе обязательная доплата Buffet dinner (once per stay) - 135 EUR',
    );
  });

  it('tells a required extra of another currency apart, the price without it', () => {
    const text = offerListText({
      ...base,
      offers: [offer()],
      charges: {
        innvista: charges(1_865.66, {
          total: 1_865.66,
          required: [],
          otherCurrency: [gala([219], 'USD')],
        }),
      },
    });
    expect(text).toContain(
      '1 866 EUR\nсверх этой цены: новогодний ужин 31.12 - 219 USD; сумму в валюте тура уточнит менеджер',
    );
  });

  it('writes the price as before without charges, or with none required', () => {
    const before = offerListText({ ...base, offers: [offer()] });
    expect(
      offerListText({
        ...base,
        offers: [offer()],
        charges: { innvista: charges(1_865.66, { status: 'none', total: 1_865.66, required: [] }) },
      }),
    ).toBe(before);
    expect(before).toContain('1 866 EUR');
  });

  it('writes the total of a list of the dates of one hotel, and of Instagram', () => {
    const dates = offerListText({
      ...base,
      kind: 'hotel_dates',
      offers: [offer()],
      charges: { innvista: charges(1_865.66) },
    });
    expect(dates).toMatch(
      /№1 28\.12.* - 2 066 EUR\nв том числе обязательный новогодний ужин 31\.12 - 200 EUR/u,
    );

    const instagram = offerList({
      ...base,
      channel: 'instagram',
      offers: [offer()],
      charges: { innvista: charges(1_865.66) },
    });
    expect(instagram?.text).toContain(
      '💰 2 066 EUR\nв том числе обязательный новогодний ужин 31.12 - 200 EUR',
    );
  });

  it('writes the line in Kyrgyz in a Kyrgyz list', () => {
    const text = offerListText({
      ...base,
      offers: [ROOMS],
      charges: { innvista: ROOMS_CHARGES },
      language: 'ky',
    });
    expect(text).toContain(
      'Жалпы 2 номер үчүн: 3 788 EUR\nанын ичинде милдеттүү жаңы жылдык кечки тамак 31.12 - 350 EUR',
    );
  });
});

describe('what a tour includes: the dinner and the flight inside the country (stage 10, part 41)', () => {
  it('tells the gala dinner of Crystal Bay and the flight inside the country of Kompas, not the tour code', () => {
    expect(
      includesWords([
        { kind: 'flight', name: 'Алматы -> Фукуок, Эконом' },
        { kind: 'hotel', name: 'Ngoc Chau Hotel Phu Quoc 3*' },
        { kind: 'service', name: 'Gala Dinner: New Year Gala Dinner' },
        { kind: 'service', name: 'Внутренний перелёт: Бангкок - Пхукет' },
        { kind: 'fee', name: 'Tourcode: TOUR CODE KZ' },
      ]),
    ).toEqual(['перелёт', 'проживание', 'новогодний ужин', 'внутренний перелёт']);
  });

  it('puts them in the block after the points of the sample, «➕», in Kyrgyz too', () => {
    const words = ['перелёт', 'проживание', 'новогодний ужин'];
    const ru = offerListText({ ...base, offers: [offer()], includes: { innvista: words } });
    expect(ru).toContain('🏨 проживание\n➕ новогодний ужин');
    const ky = offerListText({
      ...base,
      offers: [offer()],
      includes: { innvista: words },
      language: 'ky',
    });
    expect(ky).toContain('➕ жаңы жылдык кечки тамак');
  });

  describe('not every room answered', () => {
    const partial = (extra: Partial<OfferCharges>) =>
      charges(1_865.66, { complete: false, ...extra });
    const text = (found: OfferCharges) =>
      offerListText({ ...base, offers: [offer()], charges: { innvista: found } });

    it('says the manager asks the rest when an extra is found', () => {
      expect(text(partial({}))).toContain('обязательные доплаты уточнит менеджер');
    });

    it('says it of a trip over the New Year with nothing found', () => {
      const found = partial({
        status: 'unknown',
        total: 1_865.66,
        required: [],
        dinner: 'unknown',
      });
      expect(text(found)).toContain('обязательные доплаты уточнит менеджер');
    });

    it('says nothing of an ordinary tour whose supplier was late', () => {
      const late = partial({ status: 'unknown', total: 1_865.66, required: [], dinner: null });
      expect(text(late)).not.toContain('уточнит менеджер');
    });

    it('says nothing when every room answered', () => {
      expect(text(charges(1_865.66))).not.toContain('уточнит менеджер');
    });
  });
});
