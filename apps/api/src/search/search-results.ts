import {
  type Budget,
  KGS_RATE_CURRENCIES,
  type KgsRateCurrency,
  type KgsRates,
  type SearchQuery,
} from '@amin/contracts';
import { isSellable, type SupplierOffer } from '../suppliers/travel-supplier.js';
import type { OfferRecord } from './search-store.js';

/*
 * The offers of a search after the suppliers answered (spec, section 6, steps 6–7): in the common
 * model with the som price, without what cannot be sold or does not fit the request, cheapest
 * first. Pure functions.
 */

/*
 * Money is counted in whole cents (tyiyn) with integers, never with floating arithmetic: a number
 * is read from its shortest decimal form (`String`) as digits and a power of ten, products and
 * quotients are exact BigInt values, and the result is rounded to the cent half up — as Postgres
 * `round(numeric, 2)` does — so 1.15 USD at 87.5 is 100.63 som, not the 100.62 of a float.
 */

/** A finite number exactly as its shortest decimal form writes it: `units / 10^scale`. */
function decimalOf(value: number): { units: bigint; scale: number } {
  if (!Number.isFinite(value)) throw new RangeError(`not a finite number: ${value}`);
  const [mantissa = '0', exponent = '0'] = String(value).toLowerCase().split('e');
  const negative = mantissa.startsWith('-');
  const [whole = '0', fraction = ''] = mantissa.replace('-', '').split('.');
  let units = BigInt(whole + fraction);
  let scale = fraction.length - Number(exponent);
  if (scale < 0) {
    units *= 10n ** BigInt(-scale);
    scale = 0;
  }
  return { units: negative ? -units : units, scale };
}

/** `numerator / denominator` (denominator above zero) to a whole number, halves away from zero. */
function divideHalfUp(numerator: bigint, denominator: bigint): bigint {
  const magnitude = numerator < 0n ? -numerator : numerator;
  const quotient = (2n * magnitude + denominator) / (2n * denominator);
  return numerator < 0n ? -quotient : quotient;
}

/** A number in whole cents, rounded half up. */
function centsOf(value: number): bigint {
  const { units, scale } = decimalOf(value);
  return divideHalfUp(units * 100n, 10n ** BigInt(scale));
}

/** Whole cents as a number of two decimals at most (parsing the decimal text rounds correctly). */
const fromCents = (cents: bigint): number => Number(`${cents}e-2`);

/** A price to the cent, the precision the offers table keeps; halves of a cent round up. */
export const toCents = (value: number): number => fromCents(centsOf(value));

/** `price × rate` to the cent, exactly, halves up. */
function multiplyToCents(price: number, rate: number): number {
  const { units, scale } = decimalOf(rate);
  return fromCents(divideHalfUp(centsOf(price) * units, 10n ** BigInt(scale)));
}

/** `price × rate ÷ divisor` to the cent, exactly, halves up; `divisor` is above zero. */
function convertToCents(price: number, rate: number, divisor: number): number {
  const by = decimalOf(rate);
  const over = decimalOf(divisor);
  return fromCents(
    divideHalfUp(
      centsOf(price) * by.units * 10n ** BigInt(over.scale),
      over.units * 10n ** BigInt(by.scale),
    ),
  );
}

/**
 * Stars of a category as a supplier writes it: `*****` — 5, `4*`, `4 *`, `4+`, `4` — 4; anything
 * else (`HV-1`, `Apart`, more than five) — none.
 */
export function starsOf(category: string | undefined): number | null {
  const text = category?.trim() ?? '';
  if (/^\*{1,5}$/.test(text)) return text.length;
  const digit = /^([1-5])(?:\s*[*+]|\s*$)/.exec(text)?.[1];
  return digit === undefined ? null : Number(digit);
}

/** The code of a currency as a supplier may write it: without spaces around, upper case. */
const currencyCode = (currency: string): string => currency.trim().toUpperCase();

const isKgsRateCurrency = (code: string): code is KgsRateCurrency =>
  (KGS_RATE_CURRENCIES as readonly string[]).includes(code);

/**
 * Som per unit of a currency: 1 for som itself, the rate of the settings for a currency that has
 * one; undefined otherwise. The supplier's name of the currency is compared without case.
 */
export function kgsRateOf(currency: string, rates: KgsRates): number | undefined {
  const code = currencyCode(currency);
  if (code === 'KGS') return 1;
  return isKgsRateCurrency(code) ? rates[code] : undefined;
}

/**
 * An offer in the form it is stored (spec, section 4, `offers`): the supplier's offer, the party of
 * the request, the stars read from the category, the price to the cent and the som price by the
 * rates of the settings (both empty without a rate for its currency).
 */
export function toOfferRecord(
  offer: SupplierOffer,
  supplierId: string,
  query: Pick<SearchQuery, 'adults' | 'childrenAges'>,
  rates: KgsRates,
): OfferRecord {
  const price = toCents(offer.price);
  const rate = kgsRateOf(offer.currency, rates);
  return {
    supplierId,
    externalOfferId: offer.externalId,
    request: offer.request,
    hotelExternalId: offer.hotelExternalId,
    hotelName: offer.hotelName,
    resortExternalId: offer.resortExternalId,
    resortName: offer.resortName,
    stars: starsOf(offer.category),
    category: offer.category ?? null,
    room: offer.room,
    meal: offer.meal,
    checkIn: offer.checkIn,
    nights: offer.nights,
    adults: query.adults,
    childrenAges: [...query.childrenAges],
    price,
    currency: offer.currency,
    // Fits `numeric(16, 2)` only while prices and rates are bounded: SAMO_MAX_PRICE (samo-prices.ts)
    // times KGS_RATE_MAX (settings) stays under 10^14. A supplier without such a cap needs its own.
    priceKgs: rate === undefined ? null : multiplyToCents(price, rate),
    fxRate: rate ?? null,
    hotelAvailability: offer.hotelAvailability,
    flightThere: offer.flightThere,
    flightBack: offer.flightBack,
    instantConfirmation: offer.instantConfirmation ?? null,
    raw: { ...offer.details },
  };
}

/**
 * The price of an offer in the currency of a budget: as it is when the currencies are the same,
 * through som otherwise, to the cent; undefined when a rate is missing — such an offer is kept, as nobody can
 * tell that it is over the budget.
 */
export function priceInBudgetCurrency(
  offer: Pick<OfferRecord, 'price' | 'currency'>,
  budget: Budget,
  rates: KgsRates,
): number | undefined {
  if (currencyCode(offer.currency) === budget.currency) return offer.price;
  const offerRate = kgsRateOf(offer.currency, rates);
  const budgetRate = kgsRateOf(budget.currency, rates);
  if (offerRate === undefined || budgetRate === undefined || !(budgetRate > 0)) return undefined;
  return convertToCents(offer.price, offerRate, budgetRate);
}

/**
 * Whether an offer stays in the results: it can be sold (places, no stop-sale: `isSellable`), it
 * has the stars asked for (an offer whose stars are not known has not), and it is not over the
 * budget.
 */
export function keepsOffer(
  offer: SupplierOffer,
  record: OfferRecord,
  query: Pick<SearchQuery, 'stars' | 'budget'>,
  rates: KgsRates,
): boolean {
  if (!isSellable(offer)) return false;
  const stars = record.stars ?? null;
  if (query.stars.length > 0 && (stars === null || !query.stars.includes(stars))) return false;
  if (query.budget) {
    const price = priceInBudgetCurrency(record, query.budget, rates);
    if (price !== undefined && price > query.budget.max) return false;
  }
  return true;
}

/**
 * The order of the results: by the som price, cheapest first; offers without one after all that
 * have one, by currency and price; then by hotel, date, supplier and the supplier's id, so the
 * order of equal prices does not depend on which supplier answered first.
 */
export function compareOffers(one: OfferRecord, other: OfferRecord): number {
  const oneKgs = one.priceKgs ?? null;
  const otherKgs = other.priceKgs ?? null;
  if (oneKgs !== null && otherKgs !== null && oneKgs !== otherKgs) return oneKgs - otherKgs;
  if ((oneKgs === null) !== (otherKgs === null)) return oneKgs === null ? 1 : -1;
  if (oneKgs === null) {
    const byCurrency = compareText(currencyCode(one.currency), currencyCode(other.currency));
    if (byCurrency !== 0) return byCurrency;
  }
  if (oneKgs === null && one.price !== other.price) return one.price - other.price;
  return (
    compareText(one.hotelName, other.hotelName) ||
    compareText(one.checkIn, other.checkIn) ||
    compareText(one.supplierId, other.supplierId) ||
    compareText(one.externalOfferId, other.externalOfferId)
  );
}

const compareText = (one: string, other: string): number =>
  one < other ? -1 : one > other ? 1 : 0;
