import type { Charge, OfferCharges } from '../search/offer-charges.js';
import { formatMoney, plain, supplierCase } from './ai-format.js';
import type { ChargeWords, ListWords } from './list-words.js';
import { perRoom } from './room-search.js';

/*
 * The required extras under a price of the customer's list (stage 10, part 41 — the owner,
 * 2026-12-01: the main price the total with the required extras, «из чего он сложен … писать под
 * ним строкой»): «в том числе обязательный новогодний ужин 31.12 - 350 EUR»; a required extra of
 * another currency — «сверх этой цены: …». The words of the line are of its language (ListWords).
 */

/** The codes of a country before the words (`TR: `, `CN: `). */
const COUNTRY_CODES = /^(?:[A-Z]{2}\s*:\s*)+/u;
/** The kind before the words of a service («Питание: »). */
const KIND_PREFIX = /^[^:]{2,40}:\s*/u;

/** The name of an extra as the customer reads it: no code of the country, no kind before it. */
export function chargeName(name: string): string {
  const bare = name.replace(COUNTRY_CODES, '').trim();
  const words = bare.replace(KIND_PREFIX, '').trim();
  return supplierCase(plain(words === '' ? bare : words, 80));
}

/** `2026-12-31` → «31.12»; null — no day. */
export const chargeDay = (date: string | null): string | null =>
  date === null ? null : `${date.slice(8, 10)}.${date.slice(5, 7)}`;

/** An extra as the line writes it; `rooms` — of one of so many rooms alike (their price is of one). */
export function chargeWords(charge: Charge, rooms = 1): ChargeWords {
  return {
    dinner: charge.dinner,
    name: chargeName(charge.name),
    when: chargeDay(charge.date),
    price: formatMoney(rooms > 1 ? perRoom(charge.amount, rooms) : charge.amount, charge.currency),
  };
}

/** The price a list writes: the total with the required extras, else the price of the tour. */
export const chargedTotal = (offer: { price: number }, charges: OfferCharges | undefined): number =>
  charges?.total ?? offer.price;

/** The lines under a price: the required extras in it, those of another currency apart. */
export function chargeLines(
  charges: OfferCharges | undefined,
  words: Pick<ListWords, 'chargesIncluded' | 'chargesApart'>,
  rooms = 1,
): string[] {
  if (charges === undefined) return [];
  const of = (list: readonly Charge[]) => list.map((charge) => chargeWords(charge, rooms));
  return [
    ...(charges.required.length === 0 ? [] : [words.chargesIncluded(of(charges.required))]),
    ...(charges.otherCurrency.length === 0 ? [] : [words.chargesApart(of(charges.otherCurrency))]),
  ];
}
