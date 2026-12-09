import type {
  DepartureSeats,
  OfferSummary,
  PanelDeparturePriceCounts,
  PanelDepartureDay,
  PanelDeparturePrice,
  PanelDeparturePricesResponse,
  SearchPanelRequestInput,
} from '@amin/contracts';
import { formatDecimal } from '../format.js';

/*
 * The days of the calendar of the dates (stage 10, part 77 — the owner, 2026-12-08, of China from
 * Almaty: «Почему здесь все отмечается что есть. А по результатам нету… Как сделано в
 * tourvisor??», then «Хорошо делай все»): a day is lit by the cheapest tour found for the
 * conditions of the form, as Tourvisor's calendar shows the lowest price under each number; the
 * seats of the flight (part 75) only tell green from yellow, and the red of no seats. Pure
 * functions; departure-dates.tsx draws the days, the form asks the months.
 *
 * Part 79 (the owner, 2026-12-09, of China from Almaty: every day of December grey, the search of
 * 9–31.12 found a tour of 23.12): a day is grey only when every supplier of its month answered and
 * checked it — else «цена не проверена», dashed; and the days the last search found a tour on are
 * lit by it (searchedDaysOf), when the calendar asks what that search asked.
 */

/**
 * The kinds of a day, in the order of the legend: `priced` — a tour found (green); `few` — found,
 * few seats (yellow); `empty` — departures, no tour for the conditions (grey); `none` — no seats
 * and no tour (red); `unchecked` — departures, no price, and a supplier did not check it (part 79,
 * dashed); `pending` — departures, the prices of the month not known yet or not got.
 */
export const DEPARTURE_DAY_KINDS = [
  'priced',
  'few',
  'empty',
  'none',
  'unchecked',
  'pending',
] as const;
export type DepartureDayKind = (typeof DEPARTURE_DAY_KINDS)[number];

/** A day of the calendar with departures or a tour. */
export interface DepartureDay {
  kind: DepartureDayKind;
  /** The seats of its flight, when the days of departure tell them (part 75). */
  seats?: DepartureSeats;
  /** Its cheapest tour. */
  price?: PanelDeparturePrice;
}

/**
 * The prices of a month now: `loading` — not answered yet; `failed` — not got. Part 79: `partial` —
 * a supplier of the month did not answer (its days are not checked); `unchecked` — the days the
 * server did not check.
 */
export interface MonthPrices {
  state: 'loading' | 'shown' | 'failed';
  days: readonly PanelDeparturePrice[];
  partial?: boolean;
  unchecked?: readonly string[];
}

/** What a query of the prices of a month gives. */
export interface MonthPricesQuery {
  data: PanelDeparturePricesResponse | undefined;
  isError: boolean;
  /** The prices of the conditions before, while those of new ones load. */
  isPlaceholderData: boolean;
}

/** Fewer days than this left in this month: the next is asked at once too. */
export const NEXT_MONTH_WITHIN_DAYS = 10;

/** The month of a date, `YYYY-MM`. */
export const monthOf = (date: string): string => date.slice(0, 7);

/** The month after `month`. */
export function nextMonth(month: string): string {
  const [year = 0, number = 1] = month.split('-').map(Number);
  return number === 12 ? `${year + 1}-01` : `${year}-${String(number + 1).padStart(2, '0')}`;
}

/** The days of a month. */
function daysInMonth(month: string): number {
  const [year = 0, number = 1] = month.split('-').map(Number);
  return new Date(Date.UTC(year, number, 0)).getUTCDate();
}

/** The months asked once the direction is chosen: this one, and the next near its end. */
export function firstMonths(today: string): string[] {
  const month = monthOf(today);
  const left = daysInMonth(month) - Number(today.slice(8, 10));
  return left < NEXT_MONTH_WITHIN_DAYS ? [month, nextMonth(month)] : [month];
}

/**
 * How many of the months the calendar was opened on stay asked (the last ones): each of them is a
 * request to every supplier whenever the conditions change, so not every month ever turned to.
 */
export const OPENED_MONTHS_MAX = 2;

/**
 * The months whose prices are asked: the first ones, then those the calendar was opened on, none
 * before this month — each once, in order.
 */
export function monthsToAsk(today: string, opened: readonly string[]): string[] {
  const current = monthOf(today);
  return [
    ...new Set([...firstMonths(today), ...opened.filter((month) => month >= current)]),
  ].sort();
}

/** The signs of the currencies under the number of a day. */
const SIGNS: Readonly<Record<string, string>> = {
  USD: '$',
  EUR: '€',
  KGS: 'с',
  RUB: '₽',
  KZT: '₸',
};
/** The currencies whose prices are written in thousands there. */
const IN_THOUSANDS: ReadonlySet<string> = new Set(['KGS', 'RUB', 'KZT']);

/**
 * The price under the number of a day, short enough for the cell on a phone: `1 250 $`,
 * `98 тыс. с`; a currency without a sign — its code.
 */
export function shortPrice(price: number, currency: string): string {
  const code = currency.trim().toUpperCase();
  const sign = SIGNS[code] ?? code;
  if (IN_THOUSANDS.has(code) && price >= 1_000) {
    return `${formatDecimal(Math.round(price / 1_000), 0)} тыс. ${sign}`;
  }
  return `${formatDecimal(Math.round(price), 0)} ${sign}`;
}

/**
 * Whether `one` is cheaper than `other` as the search orders its offers (part 79): by som when both
 * have it, a price in som before one without; else by the price of one currency; prices of two
 * currencies without som are not compared — `other` stays.
 */
export function cheaperPrice(one: PanelDeparturePrice, other: PanelDeparturePrice): boolean {
  if (one.priceKgs !== null && other.priceKgs !== null) return one.priceKgs < other.priceKgs;
  if (one.priceKgs !== null || other.priceKgs !== null) return one.priceKgs !== null;
  return one.currency === other.currency && one.price < other.price;
}

/**
 * The days of the calendar: each day with departures (`seats`, part 75) or a tour (`months`, the
 * prices asked; `searched` — the days of the last search, part 79), of its kind. A tour found lights
 * its day whatever the seats said — it was found with seats on its flights (`FREIGHT`); of the
 * calendar and the search, the cheaper. A day with departures and no tour is grey once the prices
 * of its month are in and checked, not checked when a supplier of the month did not answer or did
 * not check it, red when its flight has no seats, pending until then.
 */
export function calendarDaysOf(
  seats: readonly PanelDepartureDay[],
  months: ReadonlyMap<string, MonthPrices>,
  searched: readonly PanelDeparturePrice[] = [],
): Map<string, DepartureDay> {
  const prices = new Map<string, PanelDeparturePrice>();
  for (const month of months.values()) {
    for (const day of month.days) prices.set(day.date, day);
  }
  for (const day of searched) {
    const kept = prices.get(day.date);
    if (kept === undefined || cheaperPrice(day, kept)) prices.set(day.date, day);
  }
  const days = new Map<string, DepartureDay>();
  for (const { date, seats: kind } of seats) {
    const price = prices.get(date);
    if (price !== undefined) {
      days.set(date, { kind: kind === 'few' ? 'few' : 'priced', seats: kind, price });
    } else if (kind === 'none') {
      days.set(date, { kind: 'none', seats: kind });
    } else {
      const month = months.get(monthOf(date));
      const checked = month?.partial !== true && month?.unchecked?.includes(date) !== true;
      days.set(date, {
        kind: month?.state !== 'shown' ? 'pending' : checked ? 'empty' : 'unchecked',
        seats: kind,
      });
    }
  }
  for (const [date, price] of prices) {
    if (!days.has(date)) days.set(date, { kind: 'priced', price });
  }
  return days;
}

/** The kinds the days of `months` have, in the order of the legend. */
export function dayKindsOf(
  days: ReadonlyMap<string, DepartureDay>,
  months: readonly string[],
): DepartureDayKind[] {
  const present = new Set<DepartureDayKind>();
  for (const [date, day] of days) {
    if (months.includes(monthOf(date))) present.add(day.kind);
  }
  return DEPARTURE_DAY_KINDS.filter((kind) => present.has(kind));
}

/**
 * The prices of a month as its query has them: answered — shown (a placeholder, the data of other
 * conditions, is not: it loads); nobody of the suppliers answered, or the request failed — not got.
 * Part 79: a supplier did not answer — `partial`; the days the server did not check — `unchecked`.
 */
export function monthPricesOf(query: MonthPricesQuery): MonthPrices {
  const { data } = query;
  if (data === undefined || query.isPlaceholderData) {
    return { state: query.isError ? 'failed' : 'loading', days: [] };
  }
  const silent = data.suppliers.length > 0 && !data.suppliers.some((one) => one.ok);
  const partial = !silent && data.suppliers.some((one) => !one.ok);
  const unchecked = data.unchecked ?? [];
  return {
    state: silent ? 'failed' : 'shown',
    days: data.days,
    ...(partial ? { partial: true } : {}),
    ...(unchecked.length > 0 ? { unchecked } : {}),
  };
}

/**
 * What the prices of the months asked tell the line under the dates: some still load (or load
 * anew), none was got, the suppliers that did not answer (each once).
 */
export function pricesNoteOf(queries: readonly MonthPricesQuery[]): {
  loading: boolean;
  failed: boolean;
  silent: string[];
} {
  return {
    loading: queries.some(
      (query) => query.isPlaceholderData || (query.data === undefined && !query.isError),
    ),
    failed: queries.length > 0 && queries.every((query) => monthPricesOf(query).state === 'failed'),
    silent: [
      ...new Set(
        queries.flatMap((query) =>
          query.data === undefined || query.isPlaceholderData
            ? []
            : query.data.suppliers.filter((one) => !one.ok).map((one) => one.name),
        ),
      ),
    ],
  };
}

/** What a supplier read of a month (part 79): its counts, or none when it did not answer them. */
export interface PriceCountsLine {
  month: string;
  name: string;
  ok: boolean;
  counts?: PanelDeparturePriceCounts;
}

/**
 * What each supplier read of each month answered (part 79), in the order of the months asked: the
 * administrator sees why a day is grey without the server's log.
 */
export function priceCountsOf(queries: readonly MonthPricesQuery[]): PriceCountsLine[] {
  return queries.flatMap(({ data, isPlaceholderData }) =>
    data === undefined || isPlaceholderData
      ? []
      : data.suppliers.flatMap((one) =>
          // One that answered without its counts has nothing to tell; one that did not — that.
          one.ok && one.counts === undefined
            ? []
            : [
                {
                  month: data.month,
                  name: one.name,
                  ok: one.ok,
                  ...(one.counts === undefined ? {} : { counts: one.counts }),
                },
              ],
        ),
  );
}

/** What the calendar asks its prices for, as the search asks (part 79). */
export interface CalendarAsk {
  departure: string | null;
  country: string | null;
  adults: number;
  ages: readonly number[];
  nightsFrom: number;
  nightsTo: number;
}

/** The days of the last search (part 79): the cheapest of each day of its offers, and its ask. */
export interface SearchedDays extends CalendarAsk {
  days: PanelDeparturePrice[];
}

/**
 * The days of a search done, for the calendar (part 79 — «поиск нашёл тур на день D → день D
 * подсвечен»): the cheapest offer of each day (cheaperPrice), in order, with what it asked; none
 * when it asked what the calendar does not — resorts, hotels, a meal or «BB и лучше», stars, a
 * budget: its days are not those of the calendar's conditions. The suppliers ticked do not matter:
 * a tour found of some of them is a tour of the day.
 */
export function searchedDaysOf(
  asked: SearchPanelRequestInput,
  offers: readonly Pick<
    OfferSummary,
    'checkIn' | 'price' | 'currency' | 'priceKgs' | 'nights' | 'supplier'
  >[],
): SearchedDays | undefined {
  const narrowed =
    (asked.resorts?.length ?? 0) > 0 ||
    (asked.hotels?.length ?? 0) > 0 ||
    (asked.meals?.length ?? 0) > 0 ||
    asked.mealFrom !== undefined ||
    (asked.stars?.length ?? 0) > 0 ||
    asked.budget !== undefined;
  if (narrowed) return undefined;
  const best = new Map<string, PanelDeparturePrice>();
  for (const offer of offers) {
    const day: PanelDeparturePrice = {
      date: offer.checkIn,
      price: offer.price,
      currency: offer.currency,
      priceKgs: offer.priceKgs,
      nights: offer.nights,
      supplier: offer.supplier,
    };
    const kept = best.get(day.date);
    if (kept === undefined || cheaperPrice(day, kept)) best.set(day.date, day);
  }
  return {
    departure: asked.departure,
    country: asked.country,
    adults: asked.adults,
    // The input of the request reads its lists loosely (boundedList): numbers all the same.
    ages: (asked.childrenAges ?? []).map(Number),
    nightsFrom: asked.nights.from,
    nightsTo: asked.nights.to,
    days: [...best.values()].sort((one, other) => (one.date < other.date ? -1 : 1)),
  };
}

/**
 * The days of the last search the calendar shows now (part 79): those of `searched` while the
 * calendar asks what the search asked — the city, the country, the adults, the ages of the
 * children, the nights; else none.
 */
export function searchedPricesFor(
  searched: SearchedDays | undefined,
  now: CalendarAsk,
): readonly PanelDeparturePrice[] {
  if (searched === undefined) return [];
  const same =
    searched.departure === now.departure &&
    searched.country === now.country &&
    searched.adults === now.adults &&
    searched.ages.join(',') === now.ages.join(',') &&
    searched.nightsFrom === now.nightsFrom &&
    searched.nightsTo === now.nightsTo;
  return same ? searched.days : [];
}
