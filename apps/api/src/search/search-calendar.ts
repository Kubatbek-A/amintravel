import type { CalendarTour } from '../db/schema.js';
import { addDays, type DateWindow } from './search-plan.js';

/*
 * The days of departure the AI's search asks a supplier (stage 10, part 33: the search of 26.11 —
 * Vietnam from Bishkek, January, Crystal Bay — sent 18 of its 31 requests on days without a flight,
 * and lost 5 of the 13 days with one to the time limit): those of the night's calendar of the
 * direction (`destination_calendar`, DestinationCalendar.sync). Pure functions.
 */

/**
 * The age of the calendar of a direction the search still trusts, in days (stage 10, part 33): it is
 * read every night, and a night whose read failed (the supplier down, a deploy at its hour) keeps
 * the row of the night before — a row of a day or two is usual; older than three, three reads in a
 * row have failed, and the direction is asked every day, as before the calendar.
 */
export const CALENDAR_FRESH_DAYS = 3;

const DAY_MS = 86_400_000;

/** The night's calendar of one direction of a supplier: its days of departure and when it was read. */
export interface DepartureCalendar {
  /** The days of departure of any tour and of those on a block of seats, `YYYY-MM-DD`. */
  dates: readonly string[];
  checkedAt: Date;
  /** The days of departure of the tours on a block of seats (stage 10, part 34b); none — not read. */
  blockDates?: readonly string[];
  /** The tours of the direction (stage 10, part 34b); none or empty — not known. */
  tours?: readonly CalendarTour[];
}

/** The dates from the first of `windows` to the last, whatever their order. */
export function spanOf(windows: readonly DateWindow[]): DateWindow {
  return {
    from: windows.reduce((first, one) => (one.from < first ? one.from : first), windows[0]!.from),
    to: windows.reduce((last, one) => (one.to > last ? one.to : last), windows[0]!.to),
  };
}

/**
 * The days of departure of `range` to ask a supplier by its calendar, in order: those it has within
 * the range and, after its last day (the end of what it knows), every day of the range. Undefined —
 * the calendar tells nothing: there is none, it is older than CALENDAR_FRESH_DAYS, it has no day at
 * all, or its last is before the range — every day is asked, as before; empty — it knows the range
 * and there is no departure in it.
 */
export function calendarDays(
  range: DateWindow,
  calendar: DepartureCalendar | undefined,
  now: Date,
): string[] | undefined {
  if (calendar === undefined) return undefined;
  if (now.getTime() - calendar.checkedAt.getTime() > CALENDAR_FRESH_DAYS * DAY_MS) return undefined;
  const known = [...new Set(calendar.dates)].sort();
  const last = known.at(-1);
  if (last === undefined || last < range.from) return undefined;
  const days = known.filter((day) => day >= range.from && day <= range.to);
  for (let day = addDays(last, 1); day <= range.to; day = addDays(day, 1)) days.push(day);
  return days;
}

/** The days in windows of `windowDays` days at most, each from a day of departure to one. */
function byWindowDays(days: readonly string[], windowDays: number): DateWindow[] {
  const windows: DateWindow[] = [];
  for (const day of days) {
    const last = windows.at(-1);
    if (last !== undefined && day <= addDays(last.from, Math.max(1, windowDays) - 1)) {
      last.to = day;
    } else {
      windows.push({ from: day, to: day });
    }
  }
  return windows;
}

/** The days in `count` windows of days that follow, the first ones having one day more. */
function evenly(days: readonly string[], count: number): DateWindow[] {
  const base = Math.floor(days.length / count);
  const longer = days.length % count;
  const windows: DateWindow[] = [];
  let at = 0;
  for (let index = 0; index < count; index += 1) {
    const length = base + (index < longer ? 1 : 0);
    windows.push({ from: days[at]!, to: days[at + length - 1]! });
    at += length;
  }
  return windows;
}

/**
 * The windows of the AI's search of a supplier whose calendar knows the days (calendarDays): the
 * days of departure of each of `ranges` (the dates of the request, or the windows of an occasion) in
 * windows of `windowDays` days at most, each from a day of departure to one; `max` windows at most —
 * when they need more, each range gets a share of `max` by its days of departure (one at least) and
 * its days go evenly into them. A range without a day of departure gets none; empty — no range has
 * one. In date order.
 */
export function departureWindows(
  ranges: readonly DateWindow[],
  days: readonly string[],
  windowDays: number,
  max: number,
): DateWindow[] {
  const within = ranges.map((range) => days.filter((day) => day >= range.from && day <= range.to));
  const wanted = within.map((list) => byWindowDays(list, windowDays));
  const total = within.reduce((sum, list) => sum + list.length, 0);
  const room = Math.max(max, within.filter((list) => list.length > 0).length);
  const fits = wanted.reduce((sum, windows) => sum + windows.length, 0) <= room;
  return within
    .flatMap((list, at) => {
      if (list.length === 0) return [];
      if (fits) return wanted[at]!;
      const share = Math.floor((room * list.length) / total);
      return evenly(list, Math.max(1, Math.min(wanted[at]!.length, share)));
    })
    .sort((one, other) => (one.from < other.from ? -1 : one.from > other.from ? 1 : 0));
}
