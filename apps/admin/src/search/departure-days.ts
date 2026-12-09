import {
  DEPARTURE_SEATS,
  type DepartureSeats,
  type OfferSummary,
  type PanelDeparturePriceCounts,
  type PanelDepartureDay,
  type PanelDeparturePrice,
  type PanelDeparturePricesResponse,
  type SearchPanelRequestInput,
} from '@amin/contracts';
import { formatDecimal } from '../format.js';

/*
 * The days of the calendar of the dates (stage 10, part 81 — the owner, 2026-12-09, Kompas's own
 * calendar beside ours: «почему отличается от компаса? у нас показывается нет а у компаса есть.
 * сделай как у них»): a day is coloured by the seats of its flight for the party of the form, as
 * Kompas colours its calendar (part 75: green with seats, yellow with few, light blue when not
 * told, red with none). The cheapest tour of a day for the conditions of the form — the prices of
 * the days by date (part 77) and the days of the last search (part 79) — is told under the number
 * when known and colours nothing: by date a supplier does not answer a row of every day, so a day
 * without a price is not a day without a tour. Pure functions; departure-dates.tsx draws the days,
 * the form asks the months.
 */

/** A day of the calendar with departures or a tour. */
export interface DepartureDay {
  /** The seats of its flight (part 75); none — no departure told, a tour all the same. */
  seats?: DepartureSeats;
  /** Its cheapest tour, when known. */
  price?: PanelDeparturePrice;
}

/** The prices of a month now: `loading` — not answered yet; `failed` — not got. */
export interface MonthPrices {
  state: 'loading' | 'shown' | 'failed';
  days: readonly PanelDeparturePrice[];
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
 * The days of the calendar: each day with departures by the seats of its flight (`seats`, part
 * 75), with its cheapest tour when known (`months` — the prices asked; `searched` — the days of the
 * last search, part 79; of the two, the cheaper); a day with a tour the days of departure do not
 * tell — its price alone. A price never changes the colour of a day, nor does a month whose prices
 * load, were not got or were not asked (part 81).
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
    days.set(date, price === undefined ? { seats: kind } : { seats: kind, price });
  }
  for (const [date, price] of prices) {
    if (!days.has(date)) days.set(date, { price });
  }
  return days;
}

/** The seats the days have, the best first (DEPARTURE_SEATS): the legend, as in part 75. */
export function dayKindsOf(days: ReadonlyMap<string, DepartureDay>): DepartureSeats[] {
  const present = new Set<DepartureSeats>();
  for (const day of days.values()) {
    if (day.seats !== undefined) present.add(day.seats);
  }
  return DEPARTURE_SEATS.filter((kind) => present.has(kind));
}

/**
 * The prices of a month as its query has them: answered — shown (a placeholder, the data of other
 * conditions, is not: it loads); nobody of the suppliers answered, or the request failed — not got.
 */
export function monthPricesOf(query: MonthPricesQuery): MonthPrices {
  const { data } = query;
  if (data === undefined || query.isPlaceholderData) {
    return { state: query.isError ? 'failed' : 'loading', days: [] };
  }
  const silent = data.suppliers.length > 0 && !data.suppliers.some((one) => one.ok);
  return { state: silent ? 'failed' : 'shown', days: data.days };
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

/** What a supplier read of a month by date: its counts, or none when it did not answer them. */
export interface PriceCountsLine {
  month: string;
  name: string;
  ok: boolean;
  counts?: Pick<PanelDeparturePriceCounts, 'rows' | 'dropped'>;
}

/**
 * What each supplier read by date of each month answered (part 79; part 81 — the rows and those not
 * sold, the counts of the requests of the hotels gone), in the order of the months asked: the
 * administrator sees how many days a supplier answered a price of without the server's log.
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
                  ...(one.counts === undefined
                    ? {}
                    : { counts: { rows: one.counts.rows, dropped: one.counts.dropped } }),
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
 * подсвечен»; part 81 — its price told): the cheapest offer of each day (cheaperPrice), in order,
 * with what it asked; none when it asked what the calendar does not — resorts, hotels, a meal or
 * «BB и лучше», stars, a budget: its days are not those of the calendar's conditions. The suppliers
 * ticked do not matter: a tour found of some of them is a tour of the day.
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
