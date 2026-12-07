import type { Budget, KgsRates } from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import { SAMO_SEARCH_CURRENCY } from '../suppliers/samo/samo-adapter.js';
import type { SupplierOffer } from '../suppliers/travel-supplier.js';
import {
  budgetCurrenciesOf,
  keepsOffer,
  missingBudgetRates,
  priceInBudgetCurrency,
  SUPPLIER_PRICE_CURRENCY,
  toOfferRecord,
} from './search-results.js';

/** Som per unit as the National Bank publishes them, four decimals at most (October 2026). */
const RATES: KgsRates = { USD: 87.45, EUR: 101.2 };

const KGS = (max: number): Budget => ({ max, currency: 'KGS' });
const USD = (max: number): Budget => ({ max, currency: 'USD' });
const EUR = (max: number): Budget => ({ max, currency: 'EUR' });

/** A live price of Kompas (`kompas/SearchTour_PRICES.json`): 1 524,20 USD for two. */
const OFFER: SupplierOffer = {
  externalId: '0x430A',
  hotelExternalId: '33820',
  hotelName: 'Red Castle Hotel*',
  resortExternalId: '121',
  resortName: 'Sharjah',
  category: '4*',
  room: 'DELUXE SUITE',
  meal: 'ROOM ONLY',
  checkIn: '2026-10-16',
  nights: 7,
  price: 1524.2,
  currency: 'USD',
  hotelAvailability: 'request',
  flightThere: 'yes',
  flightBack: 'yes',
  stopSale: false,
  request: {},
  details: {},
};

const kept = (budget: Budget, offer: Partial<SupplierOffer> = {}, rates = RATES) => {
  const one = { ...OFFER, ...offer };
  const record = toOfferRecord(one, 'kompas', { adults: 2, childrenAges: [] }, rates);
  return keepsOffer(one, record, { stars: [], budget }, rates);
};

describe('a budget in another currency, in real numbers (stage 4, part 7)', () => {
  it('converts the price by the rate of its currency over the rate of the budget, to the tyiyn', () => {
    // 1 524,20 × 87,45 = 133 291,29 сом; ÷ 101,2 = 1 317,1076… → 1 317,11 EUR.
    expect(priceInBudgetCurrency({ price: 1524.2, currency: 'USD' }, KGS(1), RATES)).toBe(
      133_291.29,
    );
    expect(priceInBudgetCurrency({ price: 1524.2, currency: 'USD' }, EUR(1), RATES)).toBe(1_317.11);
    // 1 000 EUR × 101,2 = 101 200 сом; ÷ 87,45 = 1 157,2327… → 1 157,23 USD.
    expect(priceInBudgetCurrency({ price: 1_000, currency: 'EUR' }, USD(1), RATES)).toBe(1_157.23);
    // Stage 10, part 59: tenge and roubles have no rate — the budget cannot tell.
    expect(priceInBudgetCurrency({ price: 450_000, currency: 'KZT' }, USD(1), RATES)).toBe(
      undefined,
    );
    expect(priceInBudgetCurrency({ price: 87_450, currency: 'KGS' }, USD(1), RATES)).toBe(1_000);
  });

  it('keeps a tour within the budget and drops one over it, in som, euros and dollars', () => {
    expect(kept(KGS(133_291.29))).toBe(true);
    expect(kept(KGS(133_291.28))).toBe(false);
    expect(kept(KGS(130_000))).toBe(false);
    expect(kept(EUR(1_317.11))).toBe(true);
    expect(kept(EUR(1_317.1))).toBe(false);
    expect(kept(USD(1_157.23), { price: 1_000, currency: 'EUR' })).toBe(true);
    expect(kept(USD(1_157.22), { price: 1_000, currency: 'EUR' })).toBe(false);
    // A tour in tenge is kept whatever the budget: shown in its own currency (stage 10, part 59).
    expect(kept(USD(1), { price: 450_000, currency: 'KZT' })).toBe(true);
  });

  it('keeps every tour when a rate is missing — what the results then say', () => {
    expect(kept(KGS(1), {}, {})).toBe(true);
    expect(kept(EUR(1), {}, { USD: 87.45 })).toBe(true);
  });
});

describe('the rates a budget missed', () => {
  const usd = { currency: 'USD', rated: false };

  it('names the currency of the offers that had no rate, never the currency of the budget itself', () => {
    expect(missingBudgetRates(KGS(100_000), [usd], {})).toEqual(['USD']);
    expect(
      missingBudgetRates(
        KGS(100_000),
        [usd, { currency: 'eur', rated: false }, { currency: 'KZT', rated: true }],
        {},
      ),
    ).toEqual(['EUR', 'USD']);
    expect(missingBudgetRates(USD(1_000), [usd], {})).toEqual([]);
    expect(missingBudgetRates(USD(1_000), [{ currency: ' usd ', rated: false }], {})).toEqual([]);
  });

  it('names the currency of the budget when it has no rate and the offers are in another', () => {
    expect(missingBudgetRates(EUR(1_000), [{ currency: 'USD', rated: true }], RATES)).toEqual([]);
    expect(
      missingBudgetRates(EUR(1_000), [{ currency: 'USD', rated: true }], { USD: 87.45 }),
    ).toEqual(['EUR']);
    expect(
      missingBudgetRates(EUR(1_000), [{ currency: 'KGS', rated: true }], { USD: 87.45 }),
    ).toEqual(['EUR']);
    expect(missingBudgetRates(EUR(1_000), [{ currency: 'USD', rated: false }], {})).toEqual([
      'EUR',
      'USD',
    ]);
  });

  it('names nothing when the budget applied to all', () => {
    expect(missingBudgetRates(KGS(100_000), [{ currency: 'USD', rated: true }], RATES)).toEqual([]);
    expect(missingBudgetRates(KGS(100_000), [], {})).toEqual([]);
  });
});

describe('the currencies a budget applies in', () => {
  it('offers som, the dollar of the suppliers and the currencies with a rate, in their order', () => {
    expect(budgetCurrenciesOf({})).toEqual(['KGS', 'USD']);
    expect(budgetCurrenciesOf({ EUR: 101.2 })).toEqual(['KGS', 'USD', 'EUR']);
    expect(budgetCurrenciesOf(RATES)).toEqual(['KGS', 'USD', 'EUR']);
  });

  it('takes the dollar for the currency SAMO searches in', () => {
    expect(SUPPLIER_PRICE_CURRENCY).toBe(SAMO_SEARCH_CURRENCY);
  });
});
