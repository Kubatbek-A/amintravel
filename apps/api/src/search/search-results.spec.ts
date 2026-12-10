import type { KgsRates } from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import type { SupplierOffer } from '../suppliers/travel-supplier.js';
import {
  compareOffers,
  dropReasonOf,
  keepsOffer,
  kgsRateOf,
  priceInBudgetCurrency,
  starsOf,
  toCents,
  toOfferRecord,
  dropTwinOffers,
  hotelKeyOf,
} from './search-results.js';
import type { OfferRecord } from './search-store.js';

const SUPPLIER_ID = '0199a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b';
const RATES: KgsRates = { USD: 87.45, EUR: 101.2 };

const OFFER: SupplierOffer = {
  externalId: '0x01',
  hotelExternalId: '16531',
  hotelName: 'Adora Golf Resort',
  resortExternalId: '5',
  resortName: 'Antalya',
  category: '*****',
  room: 'STD ROOM',
  meal: 'UAI',
  checkIn: '2026-11-03',
  nights: 7,
  price: 601,
  currency: 'USD',
  hotelAvailability: 'few',
  flightThere: 'yes',
  flightBack: 'request',
  instantConfirmation: true,
  stopSale: false,
  request: { hotelId: '16531' },
  details: { tour: 'Antalya for online' },
};

const record = (offer: Partial<SupplierOffer> = {}, rates: KgsRates = RATES): OfferRecord =>
  toOfferRecord({ ...OFFER, ...offer }, SUPPLIER_ID, { adults: 2, childrenAges: [5] }, rates);

describe('starsOf', () => {
  it.each([
    ['*****', 5],
    ['*', 1],
    ['4*', 4],
    ['4 *', 4],
    ['3+', 3],
    [' 2 ', 2],
    ['HV-1', null],
    ['Apart', null],
    ['******', null],
    ['10', null],
    ['', null],
    [undefined, null],
  ])('reads %j as %j', (category, stars) => {
    expect(starsOf(category)).toBe(stars);
  });
});

describe('the som price', () => {
  it('takes the rate of the currency from the settings, and 1 for som', () => {
    expect(kgsRateOf('USD', RATES)).toBe(87.45);
    expect(kgsRateOf(' eur ', RATES)).toBe(101.2);
    expect(kgsRateOf('KGS', RATES)).toBe(1);
    expect(kgsRateOf('RUB', RATES)).toBeUndefined();
    expect(kgsRateOf('у.е.', RATES)).toBeUndefined();
  });

  it('stores the offer with the party of the request, its stars and its som price to the cent', () => {
    expect(record()).toEqual({
      supplierId: SUPPLIER_ID,
      externalOfferId: '0x01',
      request: { hotelId: '16531' },
      hotelExternalId: '16531',
      hotelName: 'Adora Golf Resort',
      resortExternalId: '5',
      resortName: 'Antalya',
      stars: 5,
      category: '*****',
      room: 'STD ROOM',
      meal: 'UAI',
      checkIn: '2026-11-03',
      nights: 7,
      adults: 2,
      childrenAges: [5],
      price: 601,
      currency: 'USD',
      // 601 × 87.45 = 52 557.45 (the float product is 52557.450000000004).
      priceKgs: 52557.45,
      fxRate: 87.45,
      hotelAvailability: 'few',
      flightThere: 'yes',
      flightBack: 'request',
      instantConfirmation: true,
      raw: { tour: 'Antalya for online' },
    });
  });

  it('keeps an offer in a currency without a rate, without a som price', () => {
    expect(record({ currency: 'RUB', price: 18030.456 })).toMatchObject({
      price: 18030.46,
      currency: 'RUB',
      priceKgs: null,
      fxRate: null,
    });
  });

  it('leaves out what the supplier did not say', () => {
    const bare: SupplierOffer = { ...OFFER };
    delete bare.category;
    delete bare.instantConfirmation;

    expect(toOfferRecord(bare, SUPPLIER_ID, { adults: 1, childrenAges: [] }, {})).toMatchObject({
      stars: null,
      category: null,
      instantConfirmation: null,
      priceKgs: null,
    });
  });
});

describe('som prices to the tyiyn', () => {
  const kgs = (price: number, rate: number, currency = 'USD') =>
    record({ price, currency }, { USD: rate, EUR: rate }).priceKgs;

  it.each([
    [1.15, 87.5, 100.63],
    [2.05, 87.5, 179.38],
    [1.5, 0.95, 1.43],
    [0.01, 0.5, 0.01],
    [0.01, 0.4999, 0],
    [1, 1.005, 1.01],
  ])('rounds %s × %s half up to %s', (price, rate, expected) => {
    expect(kgs(price, rate)).toBe(expected);
  });

  it('rounds the price itself half up to the cent', () => {
    expect(toCents(1.005)).toBe(1.01);
    expect(toCents(1.015)).toBe(1.02);
    expect(toCents(0.125)).toBe(0.13);
    expect(toCents(1e-7)).toBe(0);
    expect(toCents(9_999_999_999)).toBe(9_999_999_999);
    expect(record({ price: 1.005 }).price).toBe(1.01);
  });

  it('converts into the currency of a budget exactly, halves up', () => {
    // 1.15 × 87.5 / 1 = 100.625 → 100.63; 10 × 87.45 / 101.2 = 8.6413… → 8.64.
    expect(
      priceInBudgetCurrency(
        { price: 1.15, currency: 'USD' },
        { max: 1, currency: 'EUR' },
        {
          USD: 87.5,
          EUR: 1,
        },
      ),
    ).toBe(100.63);
    expect(
      priceInBudgetCurrency({ price: 10, currency: 'USD' }, { max: 1, currency: 'EUR' }, RATES),
    ).toBe(8.64);
  });

  it('agrees with exact decimal arithmetic for thousands of prices and rates', () => {
    // A fixed generator, so a failure repeats; a third of the rates have one decimal only, which
    // makes halves of a tyiyn common.
    let seed = 20_261_008;
    const next = (below: number) => {
      seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648;
      return seed % below;
    };
    const misses: string[] = [];
    for (let index = 0; index < 5_000; index += 1) {
      const cents = BigInt(next(10_000_000));
      const rateUnits =
        index % 3 === 0 ? BigInt(next(2_000) + 1) * 1_000n : BigInt(next(2_000_000) + 1);
      const price = Number(`${cents}e-2`);
      const rate = Number(`${rateUnits}e-4`);
      const expected = Number(`${(cents * rateUnits + 5_000n) / 10_000n}e-2`);
      const actual = kgs(price, rate);
      if (actual !== expected) misses.push(`${price} × ${rate}: ${actual}, not ${expected}`);
    }

    expect(misses).toEqual([]);
  });
});

describe('what stays in the results', () => {
  const query = { stars: [] as number[] };

  it.each([
    ['an offer that can be sold', {}, true],
    ['no rooms', { hotelAvailability: 'no' as const }, false],
    ['no seats there', { flightThere: 'no' as const }, false],
    ['no seats back', { flightBack: 'no' as const }, false],
    ['a stop-sale', { stopSale: true }, false],
  ])('keeps %s: %s', (_case, change: Partial<SupplierOffer>, kept) => {
    const offer = { ...OFFER, ...change };

    expect(keepsOffer(offer, record(change), query, RATES)).toBe(kept);
  });

  it('keeps the stars asked for, and not an offer whose stars are not known', () => {
    const fours = { stars: [4, 3] };

    expect(keepsOffer(OFFER, record(), fours, RATES)).toBe(false);
    expect(keepsOffer(OFFER, record({ category: '4*' }), fours, RATES)).toBe(true);
    expect(keepsOffer(OFFER, record({ category: 'HV-1' }), fours, RATES)).toBe(false);
  });

  it('drops an offer over the budget, in any currency with a rate', () => {
    // 601 USD = 52 557.45 som = 519.34 EUR.
    const within = (budget: { max: number; currency: 'KGS' | 'USD' | 'EUR' }) =>
      keepsOffer(OFFER, record(), { stars: [], budget }, RATES);

    expect(within({ max: 601, currency: 'USD' })).toBe(true);
    expect(within({ max: 600, currency: 'USD' })).toBe(false);
    expect(within({ max: 52_557.45, currency: 'KGS' })).toBe(true);
    expect(within({ max: 52_000, currency: 'KGS' })).toBe(false);
    expect(within({ max: 520, currency: 'EUR' })).toBe(true);
    expect(within({ max: 519, currency: 'EUR' })).toBe(false);
    // An offer in roubles has no rate (stage 10, part 59): nobody can tell, it stays.
    const roubles = record({ currency: 'RUB', price: 90_000 });
    expect(
      keepsOffer(OFFER, roubles, { stars: [], budget: { max: 1, currency: 'KGS' } }, RATES),
    ).toBe(true);
  });

  // Stage 10, part 83: why an offer does not stay, for the report of the rows of a search.
  it.each([
    ['nothing: it stays', {}, undefined],
    ['a stop-sale the adapter names no flag of', { stopSale: true }, 'stop_sale'],
    ['a stop of the special offer', { stopSale: true, stopBy: 'stop_spog' as const }, 'stop_spog'],
    [
      'a stop flag of an unexpected form',
      { stopSale: true, stopBy: 'stop_flag' as const },
      'stop_flag',
    ],
    ['no rooms', { hotelAvailability: 'no' as const }, 'hotel_no_rooms'],
    [
      'no seats there',
      { flightThere: 'no' as const, flightBack: 'no' as const },
      'flight_there_no',
    ],
    ['no seats back', { flightBack: 'no' as const }, 'flight_back_no'],
    ['a stop before no rooms', { stopSale: true, hotelAvailability: 'no' as const }, 'stop_sale'],
  ])('tells why: %s', (_case, change: Partial<SupplierOffer>, reason) => {
    const offer = { ...OFFER, ...change };

    expect(dropReasonOf(offer, record(change), query, RATES)).toBe(reason);
    expect(keepsOffer(offer, record(change), query, RATES)).toBe(reason === undefined);
  });

  it('tells the stars and the budget, after the sale', () => {
    expect(dropReasonOf(OFFER, record(), { stars: [4] }, RATES)).toBe('stars');
    expect(
      dropReasonOf(OFFER, record(), { stars: [], budget: { max: 600, currency: 'USD' } }, RATES),
    ).toBe('budget');
    expect(dropReasonOf({ ...OFFER, stopSale: true }, record(), { stars: [4] }, RATES)).toBe(
      'stop_sale',
    );
  });

  it('converts a price into the currency of a budget through som', () => {
    expect(
      priceInBudgetCurrency({ price: 100, currency: 'EUR' }, { max: 1, currency: 'USD' }, RATES),
    ).toBeCloseTo(115.72, 2);
    expect(
      priceInBudgetCurrency({ price: 100, currency: 'usd' }, { max: 1, currency: 'USD' }, {}),
    ).toBe(100);
    expect(
      priceInBudgetCurrency({ price: 100, currency: 'TRY' }, { max: 1, currency: 'USD' }, RATES),
    ).toBeUndefined();
  });
});

describe('the order of the results', () => {
  const sorted = (records: OfferRecord[]) =>
    [...records].sort(compareOffers).map((one) => one.externalOfferId);

  it('puts the cheapest in som first, whatever the currency', () => {
    // In som: 600 USD — 52 470, 600 EUR — 60 720, 700 USD — 61 215.
    expect(
      sorted([
        record({ externalId: 'usd-700', price: 700 }),
        record({ externalId: 'eur-600', price: 600, currency: 'EUR' }),
        record({ externalId: 'usd-600', price: 600 }),
      ]),
    ).toEqual(['usd-600', 'eur-600', 'usd-700']);
  });

  it('puts offers without a som price last, by currency and price', () => {
    expect(
      sorted([
        record({ externalId: 'rub-50000', price: 50_000, currency: 'RUB' }),
        record({ externalId: 'kzt-1', price: 1, currency: 'KZT' }),
        record({ externalId: 'usd-900', price: 900 }),
        record({ externalId: 'rub-40000', price: 40_000, currency: 'RUB' }),
      ]),
    ).toEqual(['usd-900', 'kzt-1', 'rub-40000', 'rub-50000']);
  });

  it('groups a currency written in any case together', () => {
    expect(
      sorted([
        record({ externalId: 'rub-3', price: 3, currency: 'RUB' }),
        record({ externalId: 'kzt-2', price: 2, currency: 'KZT' }),
        record({ externalId: 'rub-1', price: 1, currency: ' rub' }),
      ]),
    ).toEqual(['kzt-2', 'rub-1', 'rub-3']);
  });

  it('orders equal prices by hotel, date and id, so the order does not depend on who answered first', () => {
    const offers = [
      record({ externalId: 'b', hotelName: 'Beta' }),
      record({ externalId: 'a2', hotelName: 'Alpha', checkIn: '2026-11-04' }),
      record({ externalId: 'a1', hotelName: 'Alpha', checkIn: '2026-11-03' }),
    ];

    expect(sorted(offers)).toEqual(['a1', 'a2', 'b']);
    expect(sorted([...offers].reverse())).toEqual(['a1', 'a2', 'b']);
  });
});

describe('the twins of an offer at the other supplier (stage 6, part 5c)', () => {
  const record = (supplierId: string, hotel: string, price: number, changes = {}) =>
    ({
      supplierId,
      externalOfferId: `${supplierId}-${hotel}-${price}`,
      request: {},
      hotelExternalId: hotel,
      hotelName: `Hotel ${hotel}`,
      resortExternalId: '1',
      resortName: 'Анталья',
      stars: 4,
      category: '4*',
      room: 'Standard Room',
      meal: 'AI',
      checkIn: '2026-12-01',
      nights: 7,
      adults: 2,
      childrenAges: [],
      price,
      currency: 'USD',
      priceKgs: null,
      fxRate: null,
      hotelAvailability: 'yes',
      flightThere: 'yes',
      flightBack: 'yes',
      instantConfirmation: null,
      raw: {},
      hotelKey: hotelKeyOf('k', '1'),
      ...changes,
    }) as OfferRecord;

  it('drops the dearer offer of the same hotel, date, nights, room and meal, whatever the spelling', () => {
    const kept = record('k', '1', 700);
    const twin = record('c', '71', 720, { room: 'STANDARD  room', meal: 'ai' });
    const other = record('c', '71', 730, { room: 'Deluxe Room' });
    const later = record('k', '1', 800, { checkIn: '2026-12-02' });

    const outcome = dropTwinOffers([kept, twin, other, later]);

    expect(outcome.kept).toEqual([kept, other, later]);
    expect(outcome.dropped).toBe(1);
  });

  it('keeps an offer whose hotel has no key as its own hotel', () => {
    const one = record('k', '1', 700, { hotelKey: null });
    const two = record('k', '1', 710, { hotelKey: null });
    const three = record('c', '1', 720, { hotelKey: null });

    expect(dropTwinOffers([one, two, three])).toEqual({ kept: [one, three], dropped: 1 });
  });
});
