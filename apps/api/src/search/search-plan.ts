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

/**
 * The windows of the AI's search a slot of a supplier serves one after another at most (stage 10,
 * part 31): a request waiting for a slot spends its own time limit (`search.supplierTimeoutSeconds`,
 * 15 s) waiting. Measured at Kompas on 2026-11-25: 31 requests of one day, 8 at a time, in 9.9 s,
 * each 1.2–5.4 s — four a slot end within the limit.
 */
export const WINDOWS_PER_SLOT = 4;

/**
 * The days of departure of one request of the agency's hotels of the AI's search at most (stage 10,
 * part 31: agencyGroups): 77 hotels of Thailand at Kompas over a month answered for 9 days (a
 * supplier answers with the first days of a window only), so a week of them fits.
 */
export const AGENCY_WINDOW_DAYS = 7;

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
  newYear: boolean | DateWindow = false,
  towns: readonly string[] = [],
  flights: readonly string[] = [],
  noRoomOnly = false,
  panel: readonly string[] = [],
): string {
  const normalized = normalizeQuery(query);
  const canonical = JSON.stringify([
    // What the panel's page asks besides the request (stage 10, part 45: panelKey).
    ...(panel.length > 0 ? ['panel', ...panel] : []),
    // The AI's search without the offers of no meal (stage 10, part 42: dropsRoomOnly).
    ...(noRoomOnly ? ['no_room_only'] : []),
    // The AI's search that asks for the hotels of the agency's list apart (stage 10, part 2).
    ...(agency ? ['agency'] : []),
    // The towns of the direction chosen asked of the suppliers (stage 10, part 34a: townsKey).
    ...(towns.length > 0 ? ['towns', ...towns] : []),
    // The flight the customer asked for (stage 10, part 34b: flightKey).
    ...(flights.length > 0 ? ['flight', ...flights] : []),
    // The AI's search «на Новый год»: its windows are not those of the same request (part 3).
    // Stage 10, part 16: the days of an occasion (`search_tours.must_include`).
    ...(newYear === true ? ['new_year'] : []),
    ...(typeof newYear === 'object' ? ['occasion', newYear.from, newYear.to] : []),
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

/**
 * The key of the cache of what the panel's page asks besides the request (stage 10, part 45:
 * PanelAsk of the search): the meal of a class and above, the suppliers ticked (in any order), the
 * later pages; none of them — nothing.
 */
export function panelKey(
  panel: { mealFrom?: string; suppliers?: readonly string[]; more?: boolean } | undefined,
): string[] {
  if (panel === undefined) return [];
  return [
    ...(panel.mealFrom === undefined ? [] : ['meal_from', panel.mealFrom]),
    ...(panel.suppliers === undefined || panel.suppliers.length === 0
      ? []
      : ['suppliers', ...[...panel.suppliers].sort()]),
    ...(panel.more === true ? ['more'] : []),
  ];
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

/** The days a trip «на Новый год» holds (`search_tours.new_year`): the 31st of December of `from`'s year. */
export function newYearDays(from: string): DateWindow {
  const eve = `${from.slice(0, 4)}-12-31`;
  return { from: eve, to: eve };
}

/** The occasions of this many days or more are holidays (the May ones, the autumn ones): a trip need not hold every day. */
export const LONG_OCCASION_DAYS = 5;

/**
 * Whether a trip that departs on `checkIn` for `nights` nights holds the days of an occasion
 * (`search_tours.must_include`, stage 10, part 16). An occasion shorter than LONG_OCCASION_DAYS: as
 * many of its days are nights of the trip as a trip of these nights can hold — every one, when the
 * occasion is no longer than the trip; when it is longer, every night of the trip is one of its
 * days. A day is in the trip when its night is (the New Year: the 31st falls in [the departure, the
 * return); a return on the day is the day at home), so `newYearDays` gives spansNewYear. A longer
 * one (the coordinator's decision of 2026-11-20; the owner may change it): the days of the trip are
 * counted from the departure to the return inclusive, and the trip holds it when as many of them
 * are the occasion's as `min(nights + 1, its length) - 1`.
 */
export function holdsOccasion(checkIn: string, nights: number, days: DateWindow): boolean {
  const length = daysBetween(days.from, days.to) + 1;
  if (length >= LONG_OCCASION_DAYS) {
    const last = addDays(checkIn, nights);
    const from = checkIn > days.from ? checkIn : days.from;
    const to = last < days.to ? last : days.to;
    const held = from > to ? 0 : daysBetween(from, to) + 1;
    return held >= Math.min(nights + 1, length) - 1;
  }
  const last = addDays(checkIn, nights - 1);
  const from = checkIn > days.from ? checkIn : days.from;
  const to = last < days.to ? last : days.to;
  const held = from > to ? 0 : daysBetween(from, to) + 1;
  return held === Math.min(nights, length);
}

/**
 * The departures that hold `days` (holdsOccasion) for some of `nights` (`any`) and for each of them
 * (`every`: never empty — the first day of the occasion at least).
 */
export function occasionDepartures(
  days: DateWindow,
  nights: { from: number; to: number },
): { any: DateWindow; every: DateWindow } {
  const length = daysBetween(days.from, days.to) + 1;
  if (length >= LONG_OCCASION_DAYS) {
    // Of `n` nights: from the last day less 1 less `n` (a trip no shorter than the occasion less a
    // day) or the day before the first, to the day after the first or the last day plus 1 less `n`.
    const first = (count: number): string =>
      count + 1 >= length ? addDays(days.to, -1 - count) : addDays(days.from, -1);
    const last = (count: number): string =>
      count + 1 >= length ? addDays(days.from, 1) : addDays(days.to, 1 - count);
    return {
      any: { from: first(nights.to), to: last(nights.from) },
      every: { from: first(nights.from), to: last(nights.to) },
    };
  }
  // A trip no shorter than the occasion departs from its last day less the nights to its first day;
  // a shorter one — from its first day to its last day less the nights.
  const lastFor = (count: number): string => addDays(days.to, 1 - count);
  return {
    any: {
      from: nights.to >= length ? lastFor(nights.to) : days.from,
      to: nights.from < length ? lastFor(nights.from) : days.from,
    },
    every: {
      from: nights.from >= length ? lastFor(nights.from) : days.from,
      to: nights.to < length ? lastFor(nights.to) : days.from,
    },
  };
}

/** Whether a departure of `range` for some of `nights` holds `days` (stage 10, part 16). */
export function canHoldOccasion(
  range: DateWindow,
  nights: { from: number; to: number },
  days: DateWindow,
): boolean {
  const { any } = occasionDepartures(days, nights);
  return range.from <= any.to && range.to >= any.from;
}

/**
 * The windows of the dates of the AI's search of an occasion (stage 10, part 3 — the New Year; part
 * 16 — any days, `search_tours.must_include`), in date order. A page holds the cheapest offer of each
 * hotel of a window (the owner's dialogue of 2026-11-18: 24–31.12 for 6–8 nights listed the
 * departures of the 24th and the 25th for 6 nights, back before the holiday), so the departures that
 * hold the occasion for every number of nights asked are a window of their own (`inTrip`; none of
 * them in the range — those that hold it for some); the days before them are another when `count`
 * allows two, the days after them — when it allows three (their cheapest is the price «без
 * события»). Undefined — the range has no departure that holds it: it is searched as it is.
 */
export function occasionWindows(
  range: DateWindow,
  nights: { from: number; to: number },
  days: DateWindow,
  count: number,
): { windows: DateWindow[]; inTrip: DateWindow; held: DateWindow } | undefined {
  const clip = (window: DateWindow): DateWindow | undefined => {
    const from = range.from > window.from ? range.from : window.from;
    const to = range.to < window.to ? range.to : window.to;
    return from > to ? undefined : { from, to };
  };
  const departures = occasionDepartures(days, nights);
  const every = clip(departures.every);
  const held = clip(departures.any);
  const inTrip = every ?? held;
  if (inTrip === undefined || held === undefined) return undefined;
  // By the order of importance: those that hold it for every number of nights, the rest of those
  // that hold it for some (after them, before them), the days before them, the days after them.
  const candidates: (DateWindow | undefined)[] = [
    inTrip,
    every === undefined
      ? undefined
      : clip({ from: addDays(departures.every.to, 1), to: departures.any.to }),
    every === undefined
      ? undefined
      : clip({ from: departures.any.from, to: addDays(departures.every.from, -1) }),
    range.from < held.from ? { from: range.from, to: addDays(held.from, -1) } : undefined,
    // The days after are the third window at the earliest, as in the New Year's (part 3).
    count >= 3 && range.to > held.to ? { from: addDays(held.to, 1), to: range.to } : undefined,
  ];
  const windows = candidates
    .filter((window): window is DateWindow => window !== undefined)
    .slice(0, Math.max(1, count))
    .sort((one, other) => (one.from < other.from ? -1 : one.from > other.from ? 1 : 0));
  return { windows, inTrip, held };
}

/**
 * The windows of the dates of the AI's search «на Новый год» (stage 10, part 3): occasionWindows of
 * the 31st of December, every stay of `nights.from` nights or more, before it at most.
 */
export function newYearWindows(
  range: DateWindow,
  nights: { from: number },
  count: number,
): DateWindow[] | undefined {
  const at = { from: nights.from, to: nights.from };
  return occasionWindows(range, at, newYearDays(range.from), Math.min(count, 2))?.windows;
}

/**
 * The departure dates searched for an occasion when the customer named no dates of the trip (stage
 * 10, part 16): those that hold it (occasionDepartures `any`) and up to MARGIN_DAYS before and after
 * them — the nearest departures without it, when none holds it — within SEARCH_RANGE_DAYS, never
 * before `today`. Undefined — no departure that holds it is after `today`.
 */
export function occasionRange(
  days: DateWindow,
  nights: { from: number; to: number },
  today: string,
): DateWindow | undefined {
  const { any } = occasionDepartures(days, nights);
  const from = any.from > today ? any.from : today;
  if (from > any.to) return undefined;
  const margin = Math.max(
    0,
    Math.min(
      OCCASION_MARGIN_DAYS,
      Math.floor((OCCASION_RANGE_DAYS - daysBetween(from, any.to)) / 2),
    ),
  );
  const before = addDays(from, -margin);
  return { from: before > today ? before : today, to: addDays(any.to, margin) };
}

/** The days before and after the departures of an occasion its search looks at (occasionRange). */
export const OCCASION_MARGIN_DAYS = 7;
/** The days between the first and the last departure of a search (`check_in_to` — 30 at most). */
export const OCCASION_RANGE_DAYS = 30;
/** The days an occasion of `search_tours.must_include` has at most. */
export const OCCASION_MAX_DAYS = 31;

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
 * many windows of `windowDays` days (a week; the AI's search — `search.windowDays`, stage 10, part
 * 31) as the dates need, but no more than an equal share allows and no more than a supplier serves
 * in time (`concurrency`, `search.supplierConcurrency`, times `perSlot`: a window waiting for a slot
 * spends its own time limit waiting, so it would run out of time behind the others — the panel's
 * search waits for none, the AI's for WINDOWS_PER_SLOT a slot); windows then get longer. Whatever is
 * left over pays for repeats over a narrower range. A limit smaller than the number of suppliers
 * asks the first ones, one request each.
 */
export function planRequests(
  range: DateWindow,
  suppliers: number,
  limit: number,
  concurrency: number,
  windowDays = SEARCH_WINDOW_DAYS,
  perSlot = 1,
): RequestPlan {
  if (suppliers === 0) return { windows: 0, suppliers: 0, spare: limit };
  if (limit < suppliers) return { windows: 1, suppliers: limit, spare: 0 };
  const wanted = Math.ceil((daysBetween(range.from, range.to) + 1) / Math.max(1, windowDays));
  const windows = Math.max(
    1,
    Math.min(wanted, Math.floor(limit / suppliers), concurrency * Math.max(1, perSlot)),
  );
  return { windows, suppliers, spare: limit - windows * suppliers };
}

/**
 * The windows of an occasion (occasionWindows) of the AI's search split into windows of
 * `windowDays` days (stage 10, part 31: a supplier answers a wide window with its first days only),
 * `max` windows at most: when they need more, each window gets a share of `max` by its days (one at
 * least), split evenly (splitDates). In date order, as the windows given.
 */
export function splitWindows(
  windows: readonly DateWindow[],
  windowDays: number,
  max: number,
): DateWindow[] {
  const lengths = windows.map((window) => daysBetween(window.from, window.to) + 1);
  const wanted = lengths.map((days) => Math.ceil(days / Math.max(1, windowDays)));
  const total = lengths.reduce((sum, days) => sum + days, 0);
  const room = Math.max(max, windows.length);
  const pieces =
    wanted.reduce((sum, count) => sum + count, 0) <= room
      ? wanted
      : lengths.map((days, at) =>
          Math.max(1, Math.min(wanted[at]!, Math.floor((room * days) / total))),
        );
  return windows.flatMap((window, at) => splitDates(window, pieces[at]!));
}

/**
 * The windows of the dates in groups of the request of the agency's hotels (stage 10, part 31):
 * windows that follow each other, from the first day of a group to the last no longer than `days`
 * (AGENCY_WINDOW_DAYS); a window as long or longer, or after a gap, starts a group of its own. In
 * the order given. `gaps` — the days between the windows have no departure (the AI's search by the
 * days of the calendar, stage 10, part 33): a window after a gap joins the group too.
 */
export function agencyGroups(
  windows: readonly DateWindow[],
  days = AGENCY_WINDOW_DAYS,
  gaps = false,
): DateWindow[][] {
  const groups: DateWindow[][] = [];
  for (const window of windows) {
    const group = groups.at(-1);
    const last = group?.at(-1);
    if (
      group !== undefined &&
      last !== undefined &&
      (gaps ? window.from > last.to : addDays(last.to, 1) === window.from) &&
      daysBetween(group[0]!.from, window.to) + 1 <= days
    ) {
      group.push(window);
    } else {
      groups.push([window]);
    }
  }
  return groups;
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
