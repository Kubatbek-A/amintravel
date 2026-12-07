import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { readCurrencyRates } from '../suppliers/samo/samo-adapter.js';
import { kgsRateFinding } from '../system/system-rules.js';
import { bishkekDate, rateRefusal, supplierKgsRate, supplierKgsRates } from './kgs-rate-math.js';

/** The answer of Kompas kept (the Emirates from Bishkek): KZT, USD, KGS; USD → KGS 87.5. */
const FIXTURE = path.resolve(
  import.meta.dirname,
  '../../test/fixtures/samo/kompas/SearchTour_CURRENCIES.json',
);
const answer = (JSON.parse(readFileSync(FIXTURE, 'utf8')) as { SearchTour_CURRENCIES: unknown[] })
  .SearchTour_CURRENCIES;

/** The live rows of EUR of 2026-12-07 (the coordinator's probe): EUR → KGS 95.8, a small one in exponent form. */
const EURO = {
  id: 3,
  name: 'EUR',
  currencyISO: 'EUR',
  alias: 'EUR',
  rates: [
    { id: 7, nominal: 1, value: '95.8', currencyISO: 'KGS', alias: 'KGS' },
    { id: 2, nominal: '1', value: '1.0949', currencyISO: 'USD', alias: 'USD' },
    { id: 10, nominal: 1, value: 'бред', currencyISO: 'UZS', alias: 'UZS' },
  ],
};

describe('the rates of SearchTour_CURRENCIES (stage 10, part 59)', () => {
  it('reads every rate of the kept answer, one unit of the currency in the other', () => {
    expect(readCurrencyRates(answer)).toEqual([
      { from: 'KZT', to: 'USD', rate: 0.00220264 },
      { from: 'USD', to: 'KZT', rate: 454 },
      { from: 'USD', to: 'KGS', rate: 87.5 },
      { from: 'KGS', to: 'USD', rate: 0.01142857 },
    ]);
  });

  it('reads a value in exponent form, a nominal as a string, and leaves out a value that is not a number', () => {
    const rows = readCurrencyRates([
      EURO,
      { currencyISO: 'KZT', rates: [{ value: '8.19E-5', currencyISO: 'EUR' }] },
      { alias: 'usd', rates: [{ value: 454, nominal: 10, alias: 'kzt' }] },
    ]);
    expect(rows).toEqual([
      { from: 'EUR', to: 'KGS', rate: 95.8 },
      { from: 'EUR', to: 'USD', rate: 1.0949 },
      { from: 'KZT', to: 'EUR', rate: 8.19e-5 },
      { from: 'USD', to: 'KZT', rate: 45.4 },
    ]);
  });

  it('takes the direct rate to som of dollars and euros', () => {
    expect(supplierKgsRates(readCurrencyRates([...answer, EURO]))).toEqual({
      USD: { rate: 87.5, derived: false },
      EUR: { rate: 95.8, derived: false },
    });
  });

  it('computes the rate of euros through another currency of Kompas when no direct one is there', () => {
    const rates = readCurrencyRates([
      ...answer,
      { ...EURO, rates: [{ nominal: 1, value: '1.0949', currencyISO: 'USD' }] },
    ]);
    // 1.0949 × 87.5 = 95.80375 → 95.8038.
    expect(supplierKgsRate(rates, 'EUR')).toEqual({ rate: 95.8038, derived: true });
    expect(supplierKgsRate([], 'EUR')).toBeUndefined();
  });

  it('takes the reverse rate of som when only that one is there', () => {
    expect(supplierKgsRate([{ from: 'KGS', to: 'USD', rate: 0.0125 }], 'USD')).toEqual({
      rate: 80,
      derived: false,
    });
  });
});

describe('whether a new rate is taken', () => {
  it('takes a valid rate within a tenth of the rate in force, or any valid one without one', () => {
    expect(rateRefusal(95.8, 100)).toBeUndefined();
    expect(rateRefusal(90.01, 100)).toBeUndefined();
    expect(rateRefusal(87.5, undefined)).toBeUndefined();
  });

  it('refuses a jump of more than 10 % and a value that is not a number above zero', () => {
    expect(rateRefusal(111, 100)).toBe('jump');
    expect(rateRefusal(89, 100)).toBe('jump');
    expect(rateRefusal(0, 100)).toBe('invalid');
    expect(rateRefusal(-87.5, undefined)).toBe('invalid');
    expect(rateRefusal(Number.NaN, 100)).toBe('invalid');
    expect(rateRefusal(Number.POSITIVE_INFINITY, undefined)).toBe('invalid');
  });

  it('counts the day in Bishkek', () => {
    expect(bishkekDate(new Date('2026-12-07T17:59:00Z'))).toBe('2026-12-07');
    expect(bishkekDate(new Date('2026-12-07T18:00:00Z'))).toBe('2026-12-08');
  });
});

describe('the alert kgs_rate', () => {
  const now = new Date('2026-12-10T12:00:00Z');
  const fresh = { fetchedAt: new Date('2026-12-10T00:05:00Z'), refused: null };

  it('says nothing while the rates are fresh, or set by hand', () => {
    expect(kgsRateFinding([fresh, fresh], now)).toBeNull();
    expect(kgsRateFinding(null, now)).toBeNull();
  });

  it('opens after two days without a rate of Kompas, with the days', () => {
    const old = { fetchedAt: new Date('2026-12-08T11:00:00Z'), refused: null };
    expect(kgsRateFinding([fresh, old], now)).toEqual({ code: 'stale', value: 2 });
  });

  it('opens for a value refused after the last one taken, with the change in percent', () => {
    const refused = {
      fetchedAt: new Date('2026-12-09T00:05:00Z'),
      refused: { rate: 112, kept: 100, at: new Date('2026-12-10T00:05:00Z') },
    };
    expect(kgsRateFinding([fresh, refused], now)).toEqual({ code: 'refused', value: 12 });
    const taken = { ...refused, fetchedAt: new Date('2026-12-10T01:05:00Z') };
    expect(kgsRateFinding([fresh, taken], now)).toBeNull();
  });
});
