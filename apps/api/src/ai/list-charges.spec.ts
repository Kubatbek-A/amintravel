import { describe, expect, it } from 'vitest';
import type { OfferCharges } from '../search/offer-charges.js';
import {
  chargeName,
  chargesForAi,
  chargesForContext,
  chargesNote,
  finalPriceNote,
  requiredSum,
} from './list-charges.js';
import { ROOMS_RAW_KEY } from './room-search.js';

const gala = (rooms: number[]) => ({
  name: 'TR: NEW YEAR GALA DINNER',
  date: '2026-12-31',
  amount: rooms.reduce((sum, one) => sum + one, 0),
  currency: 'EUR',
  rooms,
  dinner: true,
});
/** Innvista, two rooms (the task of 30.11): 3 437,68 EUR and the dinner 200 + 150 EUR. */
const ROOMS: OfferCharges = {
  status: 'found',
  complete: true,
  tour: 3_437.68,
  currency: 'EUR',
  total: 3_787.68,
  required: [gala([200, 150])],
  otherCurrency: [],
  optional: [
    {
      name: 'TR: Ind: a/p AYT - hotel',
      date: '2026-12-28',
      amount: 120,
      currency: 'EUR',
      rooms: [60, 60],
      dinner: false,
    },
  ],
  dinner: 'required',
};
const OFFER = { price: 3_437.68, currency: 'EUR', fxRate: 100, raw: {} };

describe('the charges as the model reads them (stage 10, part 41)', () => {
  it('gives the status unknown, and the context a word, when not every room answered', () => {
    const partial: OfferCharges = {
      ...ROOMS,
      complete: false,
      required: [{ ...gala([200, 0]), rooms: [200, null] }],
    };
    expect(chargesForAi(OFFER, partial)['required_extras_status']).toBe('unknown');
    expect(chargesForContext(partial)).toContain('доплаты уточнит менеджер');
    expect(chargesForContext(ROOMS)).not.toContain('не ответил');
  });

  it('gives the total as the price, the tour apart, the dinner by room, the optional ones with the total with them', () => {
    expect(chargesForAi(OFFER, ROOMS)).toEqual({
      price: '3 788 EUR',
      price_kgs: '≈ 378 768 сом',
      tour_price: '3 438 EUR',
      required_extras_status: 'found',
      required_extras: [
        {
          name: 'New Year Gala Dinner',
          date: '2026-12-31',
          price: '350 EUR',
          by_room: ['200 EUR', '150 EUR'],
          new_year_dinner: true,
        },
      ],
      optional_extras: [
        {
          name: 'Ind: a/p AYT - hotel',
          date: '2026-12-28',
          price: '120 EUR',
          by_room: ['60 EUR', '60 EUR'],
          price_with: '3 908 EUR',
        },
      ],
      new_year_dinner: 'required',
    });
  });

  it('gives the status alone when nothing is required, and nothing without charges', () => {
    expect(
      chargesForAi(OFFER, {
        ...ROOMS,
        status: 'none',
        total: 3_437.68,
        required: [],
        optional: [],
      }),
    ).toEqual({ required_extras_status: 'none', new_year_dinner: 'required' });
    expect(chargesForAi(OFFER, undefined)).toEqual({});
  });

  it('gives the price of one room of rooms alike, the sum of all apart', () => {
    const alike = {
      ...OFFER,
      price: 3_731.32,
      raw: {
        [ROOMS_RAW_KEY]: [1, 2].map(() => ({
          offerId: 'a',
          adults: 2,
          childrenAges: [],
          room: 'STANDARD ROOM',
          meal: 'AI',
          price: 1_865.66,
          currency: 'EUR',
          priceKgs: null,
        })),
      },
    };
    expect(
      chargesForAi(alike, {
        ...ROOMS,
        tour: 3_731.32,
        total: 4_131.32,
        required: [gala([200, 200])],
        optional: [],
      }),
    ).toMatchObject({ price: '2 066 EUR', tour_price: '1 866 EUR', total_all_rooms: '4 131 EUR' });
  });

  it('names an extra without the code of its country and its kind in Russian, keeps «Ind»', () => {
    expect(chargeName('CN: Питание: Buffet dinner (once per stay)')).toBe(
      'Buffet dinner (once per stay)',
    );
    expect(chargeName('TH: Ind: A/P Phuket - Hotel Phuket.')).toBe(
      'Ind: A/P Phuket - Hotel Phuket.',
    );
  });

  it('tells «Сведения хода» the total, the extras and the dinner', () => {
    expect(chargesForContext(ROOMS)).toBe(
      '; с обязательными доплатами 3 788 EUR (новогодний ужин 31.12 - 350 EUR); новогодний ужин: обязательная доплата',
    );
    expect(chargesForContext({ ...ROOMS, status: 'none', required: [], dinner: 'included' })).toBe(
      '; обязательных доплат нет; новогодний ужин: входит в цену',
    );
    expect(
      chargesForContext({ ...ROOMS, status: 'unknown', required: [], dinner: 'unknown' }),
    ).toBe(
      '; об обязательных доплатах туроператор не ответил; новогодний ужин: в данных нет - уточнит менеджер',
    );
    expect(chargesForContext(undefined)).toBe('');
  });

  it('tells the manager the tour, the extras by room and the total, apart', () => {
    expect(chargesNote(ROOMS, 3_437.68, 'EUR')).toBe(
      [
        'Цена тура: 3 438 EUR',
        'Обязательные доплаты: New Year Gala Dinner 31.12 - 350 EUR (номер 1 - 200 EUR, номер 2 - 150 EUR)',
        'Итого с обязательными доплатами: 3 788 EUR',
      ].join('\n'),
    );
    expect(requiredSum(ROOMS)).toBe(350);
    expect(
      chargesNote(
        {
          ...ROOMS,
          status: 'found',
          required: [],
          otherCurrency: [{ ...gala([219]), currency: 'USD' }],
          dinner: 'required',
        },
        1_865.66,
        'EUR',
      ),
    ).toBe(
      [
        'Цена тура: 1 866 EUR',
        'Обязательная доплата в другой валюте, к цене не прибавлена: New Year Gala Dinner 31.12 - 219 USD',
      ].join('\n'),
    );
    expect(
      chargesNote(
        { ...ROOMS, status: 'unknown', complete: false, required: [], dinner: 'unknown' },
        2_000,
        'EUR',
      ),
    ).toBe(
      [
        'Цена тура: 2 000 EUR',
        'Обязательные доплаты: туроператор не ответил - уточнить',
        'Новогодний ужин: в данных туроператора нет - уточнить',
      ].join('\n'),
    );
    // No commission anywhere.
    expect(chargesNote(ROOMS, 3_437.68, 'EUR')).not.toMatch(/комисс/iu);
  });

  it('tells the manager of the draft of the supplier: its price, or why the total is of the search', () => {
    const base = { currency: 'USD', listTotal: 2_402.3 };
    expect(finalPriceNote({ ...base, total: 2_401.87, source: 'calc' })).toBe(
      'Расчёт поставщика: 2 402 USD, итог списка 2 402 USD',
    );
    expect(finalPriceNote({ ...base, total: 2_402.3, source: 'sum', reason: 'failed' })).toBe(
      'Расчёт поставщика не получен: итог по цене поиска и обязательным доплатам',
    );
    expect(finalPriceNote({ ...base, total: 2_402.3, source: 'sum', reason: 'gds' })).toBe(
      'Расчёт поставщика без перелёта (рейс GDS): итог по цене поиска и обязательным доплатам',
    );
    expect(finalPriceNote({ ...base, total: 2_402.3, source: 'sum', reason: 'off' })).toBe(
      'Расчёт поставщика недоступен (бронирование через API у него не включено): итог по цене поиска и обязательным доплатам',
    );
    expect(finalPriceNote({ ...base, total: 2_402.3, source: 'sum', reason: 'disabled' })).toBe(
      undefined,
    );
  });
});
