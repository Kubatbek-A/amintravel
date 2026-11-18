import { daysBetween } from '@amin/contracts';
import type { SupplierOffer } from '../suppliers/travel-supplier.js';
import { addDays, type DateWindow } from './search-plan.js';

/*
 * Why the AI's search found nothing, and the nearest departures with seats (stage 10, part 9: the
 * owner's case of 2026-11-18 — Hainan from Bishkek on the 30th of December, the flight full, the
 * next with seats on the 6th of January). Pure functions; SearchService.emptyLook asks.
 */

/** The nearest dates with seats the model is told at most. */
export const NEAREST_DATES_MAX = 3;
/** The days before the customer's dates the nearest are looked for (the owner, 2026-11-18). */
export const NEAREST_DAYS_BEFORE = 7;
/** The days after the customer's dates the nearest are looked for (the owner, 2026-11-18). */
export const NEAREST_DAYS_AFTER = 30;
/**
 * The longest window of the one request of the nearest dates: Kompas answers 30 days and refuses 90
 * (search-plan.ts). Longer (the customer gave a month) — the days after only.
 */
export const NEAREST_WINDOW_MAX_DAYS = 45;
/**
 * The longest range of one request by date (`byDate`): Kompas takes 31 days and refuses 39
 * (live, 2026-11-19; error 101).
 */
export const BY_DATE_MAX_DAYS = 31;
/** How long the requests of an empty search wait at most, all at once. */
export const EMPTY_LOOK_MS = 8_000;

/** A departure with seats near the customer's dates: its cheapest price. */
export interface NearestDate {
  checkIn: string;
  nights: number;
  price: number;
  currency: string;
  priceKgs: number | null;
}

/** What an empty search was looked into: the dates whose flight is full, the nearest with seats. */
export interface EmptyLook {
  noSeats: string[];
  nearest: NearestDate[];
}

/**
 * The window of the nearest dates: a week before the customer's (not before tomorrow) to a month
 * after (not beyond `lastDay`); longer than NEAREST_WINDOW_MAX_DAYS — the month after only; none
 * when nothing is left of it beside the customer's dates.
 */
export function nearestWindow(
  dates: DateWindow,
  today: string,
  lastDay: string,
): DateWindow | undefined {
  const tomorrow = addDays(today, 1);
  const before = addDays(dates.from, -NEAREST_DAYS_BEFORE);
  const from = before > tomorrow ? before : tomorrow;
  const after = addDays(dates.to, NEAREST_DAYS_AFTER);
  const to = after < lastDay ? after : lastDay;
  const start = daysBetween(from, to) + 1 > NEAREST_WINDOW_MAX_DAYS ? addDays(dates.to, 1) : from;
  // Nothing outside the customer's dates: they found nothing already.
  if (start > to || (start >= dates.from && to <= dates.to)) return undefined;
  return { from: start, to };
}

/**
 * The dates of departure of the offers whose flight there or back has no seats, the hotel for sale
 * (no stop-sale, rooms not out): in order, each once.
 */
export function noSeatDates(offers: readonly SupplierOffer[]): string[] {
  const full = offers.filter(
    (offer) =>
      !offer.stopSale &&
      offer.hotelAvailability !== 'no' &&
      (offer.flightThere === 'no' || offer.flightBack === 'no'),
  );
  return [...new Set(full.map((offer) => offer.checkIn))].sort();
}

/**
 * The nearest dates to the customer's of offers that can be sold, `offers` cheapest first: the
 * first (cheapest) of each date outside the customer's, NEAREST_DATES_MAX nearest, in order.
 */
export function nearestDates(offers: readonly NearestDate[], dates: DateWindow): NearestDate[] {
  const best = new Map<string, NearestDate>();
  for (const offer of offers) {
    if (offer.checkIn >= dates.from && offer.checkIn <= dates.to) continue;
    if (!best.has(offer.checkIn)) {
      const { checkIn, nights, price, currency, priceKgs } = offer;
      best.set(checkIn, { checkIn, nights, price, currency, priceKgs });
    }
  }
  const distance = (day: string) =>
    day < dates.from ? daysBetween(day, dates.from) : daysBetween(dates.to, day);
  return [...best.values()]
    .sort(
      (one, other) =>
        distance(one.checkIn) - distance(other.checkIn) || (one.checkIn < other.checkIn ? -1 : 1),
    )
    .slice(0, NEAREST_DATES_MAX)
    .sort((one, other) => (one.checkIn < other.checkIn ? -1 : 1));
}

/**
 * `window` cut into ranges of BY_DATE_MAX_DAYS at most, the latest first — the days after the
 * customer's dates are asked before the week before them, when the requests are not enough for all.
 */
export function windowChunks(window: DateWindow): DateWindow[] {
  const chunks: DateWindow[] = [];
  let to = window.to;
  while (to >= window.from) {
    const from = addDays(to, -(BY_DATE_MAX_DAYS - 1));
    const start = from > window.from ? from : window.from;
    chunks.push({ from: start, to });
    to = addDays(start, -1);
  }
  return chunks;
}
