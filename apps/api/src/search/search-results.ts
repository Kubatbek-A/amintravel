import {
  BUDGET_CURRENCIES,
  type Budget,
  type BudgetCurrency,
  KGS_RATE_CURRENCIES,
  type KgsRateCurrency,
  type KgsRates,
  type SearchQuery,
  type SearchRowReason,
} from '@amin/contracts';
import { convertToCents, multiplyToCents, toCents } from '../money/money.js';
import { isSellable, type SupplierOffer } from '../suppliers/travel-supplier.js';
import { normalizeName } from './search-plan.js';
import type { OfferRecord } from './search-store.js';

/*
 * The offers of a search after the suppliers answered (spec, section 6, steps 6–7): in the common
 * model with the som price, without what cannot be sold or does not fit the request, cheapest
 * first. Pure functions.
 */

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

export { toCents };

/** The som price of `price` at `rate` som per unit, to the tyiyn, half up: one rule for the search and the recheck. */
export const kgsPriceOf = (price: number, rate: number): number => multiplyToCents(price, rate);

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
    priceKgs: rate === undefined ? null : kgsPriceOf(price, rate),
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
 * The currency the suppliers price most tours in (SAMO: `SAMO_SEARCH_CURRENCY`, a test checks): a
 * budget in it applies to those tours without a rate.
 */
export const SUPPLIER_PRICE_CURRENCY = 'USD';

/**
 * The currencies a budget is applied in now (stage 4, part 7): som, SUPPLIER_PRICE_CURRENCY and
 * every currency with a som rate, in the order of BUDGET_CURRENCIES.
 */
export function budgetCurrenciesOf(rates: KgsRates): BudgetCurrency[] {
  return BUDGET_CURRENCIES.filter(
    (currency) =>
      currency === 'KGS' || currency === SUPPLIER_PRICE_CURRENCY || rates[currency] !== undefined,
  );
}

/**
 * The currencies whose missing som rate kept a budget from applying to some offers (stage 4, part
 * 7), by the currencies of the offers kept (`rated`: its offers had a rate when they were found):
 * an offer's currency other than the budget's that had none, and the budget's own when it has none
 * now (it is needed for any other currency). Codes, sorted; empty when the budget applied to all.
 */
export function missingBudgetRates(
  budget: Budget,
  currencies: readonly { currency: string; rated: boolean }[],
  rates: KgsRates,
): string[] {
  const missing = new Set<string>();
  for (const { currency, rated } of currencies) {
    const code = currencyCode(currency);
    if (code === budget.currency) continue;
    if (!rated) missing.add(code);
    if (kgsRateOf(budget.currency, rates) === undefined) missing.add(budget.currency);
  }
  return [...missing].sort();
}

/**
 * Why an offer does not stay in the results (stage 10, part 83: the report of the rows of a search),
 * in the order keepsOffer decides it: it cannot be sold (`isSellable`) — stopped (the flag the
 * adapter names; a stop-sale when it names none), no rooms, no seats there, no seats back; not the
 * stars asked for (an offer whose stars are not known has not); over the budget. Undefined — it
 * stays.
 */
export function dropReasonOf(
  offer: SupplierOffer,
  record: OfferRecord,
  query: Pick<SearchQuery, 'stars' | 'budget'>,
  rates: KgsRates,
): SearchRowReason | undefined {
  if (!isSellable(offer)) {
    if (offer.stopSale) return offer.stopBy ?? 'stop_sale';
    if (offer.hotelAvailability === 'no') return 'hotel_no_rooms';
    return offer.flightThere === 'no' ? 'flight_there_no' : 'flight_back_no';
  }
  const stars = record.stars ?? null;
  if (query.stars.length > 0 && (stars === null || !query.stars.includes(stars))) return 'stars';
  if (query.budget) {
    const price = priceInBudgetCurrency(record, query.budget, rates);
    if (price !== undefined && price > query.budget.max) return 'budget';
  }
  return undefined;
}

/**
 * Whether an offer stays in the results: it can be sold (places, no stop-sale: `isSellable`), it
 * has the stars asked for (an offer whose stars are not known has not), and it is not over the
 * budget — dropReasonOf names nothing.
 */
export function keepsOffer(
  offer: SupplierOffer,
  record: OfferRecord,
  query: Pick<SearchQuery, 'stars' | 'budget'>,
  rates: KgsRates,
): boolean {
  return dropReasonOf(offer, record, query, rates) === undefined;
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

/** The key of the hotel an offer stands for (`offers.hotel_key`, stage 6, part 5c). */
export const hotelKeyOf = (supplierId: string, hotelExternalId: string): string =>
  `${supplierId}:${hotelExternalId}`;

/**
 * The offers without the twins of the same tour (stage 6, part 5c; the owner's decision 1): of
 * two offers of the same hotel (`hotelKey`; an offer without one is its own hotel), departure,
 * nights, room and meal (compared by `normalizeName`) the first stays — the cheapest, as `records`
 * are sorted by price. How many went is counted for the log.
 */
export function dropTwinOffers(records: readonly OfferRecord[]): {
  kept: OfferRecord[];
  dropped: number;
} {
  const seen = new Set<string>();
  const kept: OfferRecord[] = [];
  let dropped = 0;
  for (const record of records) {
    const hotel = record.hotelKey ?? hotelKeyOf(record.supplierId, record.hotelExternalId);
    const key = [
      hotel,
      record.checkIn,
      record.nights,
      normalizeName(record.room),
      normalizeName(record.meal),
    ].join('|');
    if (seen.has(key)) {
      dropped += 1;
      continue;
    }
    seen.add(key);
    kept.push(record);
  }
  return { kept, dropped };
}
