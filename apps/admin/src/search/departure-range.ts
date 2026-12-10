import { SEARCH_MAX_CHECK_IN_DAYS, SEARCH_MAX_DAYS_AHEAD } from '@amin/contracts';
import { monthOf, nextMonth } from './departure-days.js';
import { plusDays } from './search-form-values.js';

/*
 * The period of departure picked in one calendar (stage 10, part 91 — the owner, 2026-12-10: «Добавь
 * норм контроль датами, календарями в поиске туров а то сейчас неудобно»): a click sets «с», the
 * next one «по», the days between lit; the field opened says which end the first click sets. The
 * limits are those of the request's schema and the server (@amin/contracts): from today, «с» no
 * further than SEARCH_MAX_DAYS_AHEAD, «по» within SEARCH_MAX_CHECK_IN_DAYS of «с».
 */

/** The end of the period a click of the calendar sets. */
export type RangeEnd = 'from' | 'to';

/** The period as the form holds it: ISO dates, empty when none. */
export interface DepartureRange {
  from: string;
  to: string;
}

/** The last day «по» may be with this «с»: both ends counted, SEARCH_MAX_CHECK_IN_DAYS days. */
export function lastDayOf(from: string): string {
  return plusDays(from, SEARCH_MAX_CHECK_IN_DAYS - 1);
}

/**
 * Whether a day can be clicked while `end` is picked: none before today; «с» — no further than
 * the server takes; «по» — within the most days of «с» (a day before «с» starts the period again).
 */
export function dayOpen(day: string, end: RangeEnd, range: DepartureRange, today: string): boolean {
  if (day < today) return false;
  if (end === 'to' && range.from !== '' && day >= range.from) return day <= lastDayOf(range.from);
  return day <= plusDays(today, SEARCH_MAX_DAYS_AHEAD);
}

/**
 * A day clicked: the period after it and the end the next click sets — null, the period is picked
 * and the calendar closes. «с» keeps «по» while it still fits, else «по» is the same day — never
 * empty nor before «с», so the period is whole whenever the calendar closes; «по» before «с» is a
 * new «с».
 */
export function pickDay(
  range: DepartureRange,
  end: RangeEnd,
  day: string,
): { range: DepartureRange; next: RangeEnd | null } {
  if (end === 'to' && range.from !== '' && day >= range.from) {
    return { range: { from: range.from, to: day }, next: null };
  }
  const keeps = end === 'from' && range.to !== '' && range.to >= day && range.to <= lastDayOf(day);
  return { range: { from: day, to: keeps ? range.to : day }, next: 'to' };
}

/** A period of one click (`around` — three days either side of «с», `next` — the next month). */
export type RangePreset =
  | { key: 'around'; day: string; range: DepartureRange }
  | { key: 'week' | 'month'; range: DepartureRange }
  | { key: 'next'; month: string; range: DepartureRange };

/** The days either side of «с» of the first period of one click. */
export const AROUND_DAYS = 3;

/** The last day of the month of a date. */
function monthEnd(day: string): string {
  return plusDays(`${nextMonth(monthOf(day))}-01`, -1);
}

/**
 * The periods of one click, each within the most days of a search: ±3 days of «с» (when there is
 * one; from today at the earliest), this week to Sunday, the rest of this month, the next month.
 */
export function rangePresets(today: string, from: string): RangePreset[] {
  const weekday = new Date(`${today}T00:00:00Z`).getUTCDay();
  const next = nextMonth(monthOf(today));
  const presets: RangePreset[] = [
    { key: 'week', range: { from: today, to: plusDays(today, (7 - weekday) % 7) } },
    { key: 'month', range: { from: today, to: monthEnd(today) } },
    { key: 'next', month: next, range: { from: `${next}-01`, to: monthEnd(`${next}-01`) } },
  ];
  if (from === '' || from < today) return presets;
  const start = plusDays(from, -AROUND_DAYS);
  return [
    {
      key: 'around',
      day: from,
      range: { from: start < today ? today : start, to: plusDays(from, AROUND_DAYS) },
    },
    ...presets,
  ];
}

/**
 * The month the calendar opens on (`YYYY-MM`): with two months side by side that of «с» — the whole
 * period is in sight, «по» being within a month of it; with one, that of the field opened.
 */
export function rangeShown(
  range: DepartureRange,
  end: RangeEnd,
  columns: number,
  today: string,
): string {
  const day = columns > 1 || end === 'from' ? range.from : range.to || range.from;
  return monthOf(day === '' ? today : day);
}
