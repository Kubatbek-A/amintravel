import { createHash } from 'node:crypto';
import { daysBetween, type SearchQuery } from '@amin/contracts';

/*
 * The plan of a search, before any supplier is asked: names compared as people write them, the key
 * of the cache, the date windows and the narrowing of a range a supplier refused. Pure functions.
 */

/**
 * Departure dates asked of a supplier in one request, when the limit of requests allows: a week.
 * The suppliers' own limits are not published (stage 2 plan, section 2); a narrower window also
 * gives the one page read (the cheapest price of each hotel, a hundred hotels at Kompas) more
 * dates. Measured on Kompas (reference, section 8): a week of one night count answers in 2–3 s
 * with six pages of hotels for the Emirates; 30 days and 3–14 nights still answer (6 s), 90 days
 * and 1–21 nights are refused as too wide (SAMO 101).
 */
export const SEARCH_WINDOW_DAYS = 7;

/** The managers' and the customers' time zone: "today" is today in Bishkek. */
export const SEARCH_TIME_ZONE = 'Asia/Bishkek';

/**
 * A name as it is compared: Unicode compatibility form, spaces trimmed and collapsed, lower case,
 * `ё` as `е` («Алания» and « алания », «Шарм-эль-Шейх» and «шарм-эль-шейх» are one name).
 */
export function normalizeName(name: string): string {
  return name.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase().replaceAll('ё', 'е');
}

/** Without repeats, in code-unit order: the same on every machine, whatever its locale. */
const uniqueNames = (names: readonly string[]): string[] => [...new Set(names)].sort();
const uniqueNumbers = (numbers: readonly number[]): number[] =>
  [...new Set(numbers)].sort((one, other) => one - other);

/**
 * The request in a form that is the same for the same search: names normalized, lists without
 * repeats and in order (the order of resorts, meals, stars and children's ages changes nothing).
 */
export function normalizeQuery(query: SearchQuery): SearchQuery {
  const normalized: SearchQuery = {
    departure: normalizeName(query.departure),
    country: normalizeName(query.country),
    resorts: uniqueNames(query.resorts.map(normalizeName)),
    checkIn: { from: query.checkIn.from, to: query.checkIn.to },
    nights: { from: query.nights.from, to: query.nights.to },
    adults: query.adults,
    childrenAges: [...query.childrenAges].sort((one, other) => one - other),
    meals: uniqueNames(query.meals.map(normalizeName)),
    stars: uniqueNumbers(query.stars),
  };
  if (query.budget) normalized.budget = { max: query.budget.max, currency: query.budget.currency };
  return normalized;
}

/**
 * The key of the cache: SHA-256 (hex) of the normalized request, its keys in a fixed order — and
 * the hotel of a search of one hotel with its windows of dates (stage 9, part 1), and whether the
 * hotels of the agency's list are asked apart (`agency`, stage 10, part 2: the AI's search), and
 * whether the dates are asked in the windows of the New Year (`newYear`, stage 10, part 3:
 * newYearWindows). Two requests have one key exactly when they ask for the same search.
 */
export function queryHash(
  query: SearchQuery,
  hotel?: { key: string; windows?: readonly DateWindow[] },
  agency = false,
  newYear = false,
): string {
  const normalized = normalizeQuery(query);
  const canonical = JSON.stringify([
    // The AI's search that asks for the hotels of the agency's list apart (stage 10, part 2).
    ...(agency ? ['agency'] : []),
    // The AI's search «на Новый год»: its windows are not those of the same request (part 3).
    ...(newYear ? ['new_year'] : []),
    // The search of one hotel (stage 9, part 1) is a search of its own: never the cache of another.
    ...(hotel === undefined
      ? []
      : ['hotel', hotel.key, (hotel.windows ?? []).map((window) => [window.from, window.to])]),
    normalized.departure,
    normalized.country,
    normalized.resorts,
    normalized.checkIn.from,
    normalized.checkIn.to,
    normalized.nights.from,
    normalized.nights.to,
    normalized.adults,
    normalized.childrenAges,
    normalized.meals,
    normalized.stars,
    normalized.budget?.max ?? null,
    normalized.budget?.currency ?? null,
  ]);
  return createHash('sha256').update(canonical).digest('hex');
}

/** The date of `now` in `timeZone`, ISO `YYYY-MM-DD`. */
export function dateIn(timeZone: string, now: Date): string {
  // Built from the parts, so the date does not depend on how a locale writes it.
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  const part = (type: Intl.DateTimeFormatPartTypes): string =>
    parts.find((one) => one.type === type)?.value ?? '';
  return `${part('year')}-${part('month')}-${part('day')}`;
}

/** The ISO date `days` after `date`. */
export function addDays(date: string, days: number): string {
  const at = new Date(`${date}T00:00:00Z`);
  at.setUTCDate(at.getUTCDate() + days);
  return at.toISOString().slice(0, 10);
}

/**
 * Whether a trip that departs on `checkIn` for `nights` nights has the night of the New Year in it
 * (stage 9, part 3: «на Новый год» — the 31st of December falls in [the departure, the return)).
 * A return on the 31st is the New Year at home.
 */
export function spansNewYear(checkIn: string, nights: number): boolean {
  const eve = `${checkIn.slice(0, 4)}-12-31`;
  return checkIn <= eve && eve < addDays(checkIn, nights);
}

/**
 * Whether a trip of `range` can hold the New Year: a departure from the 1st of January less
 * `nights.to` to the 31st of December (stage 10, part 3). Dates in January only never do.
 */
export function canSpanNewYear(range: DateWindow, nights: { to: number }): boolean {
  const eve = `${range.from.slice(0, 4)}-12-31`;
  return range.from <= eve && range.to >= addDays(eve, 1 - nights.to);
}

/**
 * The windows of the dates of the AI's search «на Новый год» (stage 10, part 3; the owner's dialogue
 * of 2026-11-18: 24–31.12 for 6–8 nights listed the cheapest offer of each hotel — the departures of
 * the 24th and the 25th for 6 nights, back before the holiday). A page holds the cheapest offer of
 * each hotel of a window, so the departures whose every stay of the nights asked holds the night of
 * the 31st — from the 1st of January less `nights.from` to the 31st — are a window of their own;
 * the days before them are another when `count` allows two (their cheapest is the price «до
 * праздника»). Departures after the 31st never hold the New Year: not asked. Undefined — the range
 * has no such departure: it is searched as it is.
 */
export function newYearWindows(
  range: DateWindow,
  nights: { from: number },
  count: number,
): DateWindow[] | undefined {
  const eve = `${range.from.slice(0, 4)}-12-31`;
  const first = addDays(eve, 1 - nights.from);
  const from = range.from > first ? range.from : first;
  const to = range.to < eve ? range.to : eve;
  if (from > to) return undefined;
  const inTrip = { from, to };
  return count >= 2 && range.from < from
    ? [{ from: range.from, to: addDays(from, -1) }, inTrip]
    : [inTrip];
}

/** Departure dates, both ends included. */
export interface DateWindow {
  from: string;
  to: string;
}

/**
 * The range in `count` windows that follow each other and differ by a day at most (the first ones
 * are the longer); never more windows than days.
 */
export function splitDates(range: DateWindow, count: number): DateWindow[] {
  const days = daysBetween(range.from, range.to) + 1;
  const windows = Math.max(1, Math.min(count, days));
  const base = Math.floor(days / windows);
  const longer = days % windows;
  const result: DateWindow[] = [];
  let from = range.from;
  for (let index = 0; index < windows; index += 1) {
    const length = base + (index < longer ? 1 : 0);
    result.push({ from, to: addDays(from, length - 1) });
    from = addDays(from, length);
  }
  return result;
}

/** How the requests of a search are shared out. */
export interface RequestPlan {
  /** Date windows each supplier asked gets: one request each. */
  windows: number;
  /** Suppliers asked: the first ones, when the limit is smaller than their number. */
  suppliers: number;
  /** Requests left within the limit, for repeats over a narrower range. */
  spare: number;
}

/**
 * Shares the limit of requests per search (`search.maxRequestsPerSearch`) among the suppliers: as
 * many week-long windows as the dates need, but no more than an equal share allows and no more
 * than a supplier takes at a time (`concurrency`, `search.supplierConcurrency`: a window waiting
 * for a slot spends its own time limit waiting, so it would run out of time behind the others);
 * windows then get longer. Whatever is left over pays for repeats over a narrower range. A limit
 * smaller than the number of suppliers asks the first ones, one request each.
 */
export function planRequests(
  range: DateWindow,
  suppliers: number,
  limit: number,
  concurrency: number,
): RequestPlan {
  if (suppliers === 0) return { windows: 0, suppliers: 0, spare: limit };
  if (limit < suppliers) return { windows: 1, suppliers: limit, spare: 0 };
  const wanted = Math.ceil((daysBetween(range.from, range.to) + 1) / SEARCH_WINDOW_DAYS);
  const windows = Math.max(1, Math.min(wanted, Math.floor(limit / suppliers), concurrency));
  return { windows, suppliers, spare: limit - windows * suppliers };
}

/** What one request asks for besides the place and the party: its dates and nights. */
export interface RequestRange {
  checkIn: DateWindow;
  nights: { from: number; to: number };
}

/**
 * The range of a request a supplier refused as too wide (`narrow_range`), narrowed once: the first
 * half of the dates and the first half of the nights, each rounded up (the error does not say which
 * of them is too wide). Undefined when there is nothing left to narrow: one date and one night.
 */
export function narrowRange(range: RequestRange): RequestRange | undefined {
  const days = daysBetween(range.checkIn.from, range.checkIn.to) + 1;
  const nights = range.nights.to - range.nights.from + 1;
  if (days === 1 && nights === 1) return undefined;
  return {
    checkIn: { from: range.checkIn.from, to: addDays(range.checkIn.from, Math.ceil(days / 2) - 1) },
    nights: { from: range.nights.from, to: range.nights.from + Math.ceil(nights / 2) - 1 },
  };
}
