import type { KgsRates } from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import type { SupplierOffer } from '../suppliers/travel-supplier.js';
import {
  compareOffers,
  keepsOffer,
  kgsRateOf,
  priceInBudgetCurrency,
  starsOf,
  toOfferRecord,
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

describe('what stays in the results', () => {
  const query = { stars: [] as number[] };

  it.each([
    ['an offer that can be sold', {}, true],
    ['no rooms', { hotelAvailability: 'no' as const }, false],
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
    const within = (budget: { max: number; currency: 'KGS' | 'USD' | 'EUR' | 'RUB' }) =>
      keepsOffer(OFFER, record(), { stars: [], budget }, RATES);

    expect(within({ max: 601, currency: 'USD' })).toBe(true);
    expect(within({ max: 600, currency: 'USD' })).toBe(false);
    expect(within({ max: 52_557.45, currency: 'KGS' })).toBe(true);
    expect(within({ max: 52_000, currency: 'KGS' })).toBe(false);
    expect(within({ max: 520, currency: 'EUR' })).toBe(true);
    expect(within({ max: 519, currency: 'EUR' })).toBe(false);
    // No rate for roubles: nobody can tell, the offer stays.
    expect(within({ max: 1, currency: 'RUB' })).toBe(true);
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
