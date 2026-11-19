import { daysBetween } from '@amin/contracts';
import { BY_DATE_MAX_DAYS, type NearestDate } from './empty-look.js';
import { addDays, type DateWindow } from './search-plan.js';

/*
 * The dates of the trip and the near dates of the AI's search (stage 10, part 15: the agency's
 * tasks 6 and 7 of 2026-11-19). «05.01–12.01» is a departure and a return, not a window; a date
 * named exactly gets the cheapest of the days around it; an empty search the other lengths of the
 * trip on its dates. The supplier is asked by date (SAMO `PARTITION_PRICE=128`: the cheapest row
 * of each date of departure, with its nights — live at Kompas, 2026-11-19). Pure functions;
 * SearchService.nearDates asks.
 */

/** The days between the two dates of a trip the owner agreed to (2026-11-19). */
export const TRIP_DAYS_MIN = 3;
export const TRIP_DAYS_MAX = 21;
/** The nights the other lengths of a trip are looked for in (the owner, 2026-11-19). */
export const OTHER_NIGHTS = { from: 3, to: 14 } as const;
/** The other lengths the model is told at most. */
export const OTHER_LENGTHS_MAX = 3;
/** How long the request of the near dates waits at most, every supplier at once. */
export const NEAR_DATES_MS = 6_000;

/** The last day of its month. */
const isMonthEnd = (day: string): boolean => addDays(day, 1).endsWith('-01');

/**
 * The dates of a trip read from a window of the departure (the guard of the agency's task 7): as
 * many days between its dates as the nights asked (one number, 3–21) — the window is a departure on
 * its first date and the return on its last; undefined — a window as asked.
 */
export function tripOf(
  dates: DateWindow,
  nights: { from: number; to: number },
): DateWindow | undefined {
  const days = daysBetween(dates.from, dates.to);
  if (nights.from !== nights.to || nights.from !== days) return undefined;
  if (days < TRIP_DAYS_MIN || days > TRIP_DAYS_MAX) return undefined;
  // The part of a month of the tool's description is a window: «в начале января» starts on the 1st,
  // «в конце» ends on the last day of the month.
  if (dates.from.endsWith('-01') || isMonthEnd(dates.to)) return undefined;
  return { from: dates.from, to: dates.from };
}

/**
 * The window of the near dates: the customer's dates `days` before and after, not before tomorrow
 * and not beyond `lastDay`; longer than a supplier takes by date (BY_DATE_MAX_DAYS) — the
 * customer's own dates, BY_DATE_MAX_DAYS at most from the first.
 */
export function nearWindow(
  dates: DateWindow,
  days: number,
  today: string,
  lastDay: string,
): DateWindow {
  const tomorrow = addDays(today, 1);
  const clip = (window: DateWindow): DateWindow => ({
    from: window.from > tomorrow ? window.from : tomorrow,
    to: window.to < lastDay ? window.to : lastDay,
  });
  const wide = clip({ from: addDays(dates.from, -days), to: addDays(dates.to, days) });
  if (daysBetween(wide.from, wide.to) + 1 <= BY_DATE_MAX_DAYS) return wide;
  const own = clip(dates);
  const last = addDays(own.from, BY_DATE_MAX_DAYS - 1);
  return { from: own.from, to: own.to < last ? own.to : last };
}

/**
 * A date near the customer's `day` that is cheaper (the agency's task 6: «лучше 15-е — на
 * столько-то долларов дешевле»): of `rows` (a row a date), the cheapest other date in the currency
 * of the customer's at least `percent` cheaper than it, the nearest of equal prices; `by` — the
 * difference, counted by the code. None without a price of the customer's date.
 */
export function cheaperDate(
  rows: readonly NearestDate[],
  day: string,
  percent: number,
): { date: NearestDate; by: number } | undefined {
  const own = rows.find((one) => one.checkIn === day);
  if (own === undefined) return undefined;
  const cheaper = rows
    .filter(
      (one) =>
        one.checkIn !== day &&
        one.currency === own.currency &&
        one.price <= own.price * (1 - percent / 100),
    )
    .sort(
      (one, other) =>
        one.price - other.price ||
        Math.abs(daysBetween(day, one.checkIn)) - Math.abs(daysBetween(day, other.checkIn)),
    )[0];
  return cheaper === undefined
    ? undefined
    : { date: cheaper, by: Math.round((own.price - cheaper.price) * 100) / 100 };
}

/**
 * The other lengths of a trip whose search found nothing (the agency's task 7, point 4): of `rows`
 * (a row a date, its cheapest length), the departures on the customer's dates first, then the
 * nearest to them; OTHER_LENGTHS_MAX at most.
 */
export function otherLengths(rows: readonly NearestDate[], dates: DateWindow): NearestDate[] {
  const distance = (day: string) =>
    day < dates.from
      ? daysBetween(day, dates.from)
      : day > dates.to
        ? daysBetween(dates.to, day)
        : 0;
  return [...rows]
    .sort(
      (one, other) =>
        distance(one.checkIn) - distance(other.checkIn) || (one.checkIn < other.checkIn ? -1 : 1),
    )
    .slice(0, OTHER_LENGTHS_MAX);
}
