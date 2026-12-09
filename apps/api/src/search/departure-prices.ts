import {
  daysBetween,
  type KgsRates,
  type PanelDeparturePrice,
  type PanelDeparturePriceCounts,
  type PanelDeparturePricesResponse,
  SEARCH_MAX_DAYS_AHEAD,
} from '@amin/contracts';
import { Inject, Injectable } from '@nestjs/common';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import { settingOf } from '../settings/setting-value.js';
import { SettingsService } from '../settings/settings.service.js';
import { ConcurrencyLimit } from '../suppliers/concurrency-limit.js';
import { SupplierError } from '../suppliers/supplier-error.js';
import { SuppliersService } from '../suppliers/suppliers.service.js';
import { isSellable, type SupplierOffer } from '../suppliers/travel-supplier.js';
import { directionQuery } from './departure-dates.js';
import { windowChunks } from './empty-look.js';
import { SearchCatalog, type SupplierPlan } from './search-catalog.js';
import { addDays, dateIn, type DateWindow, SEARCH_TIME_ZONE } from './search-plan.js';
import { compareOffers, keepsOffer, toOfferRecord } from './search-results.js';
import type { OfferRecord } from './search-store.js';

/*
 * The prices of the days of a month for the calendar of the «Поиск туров» form (stage 10, part 77 —
 * the owner, 2026-12-08, of China from Almaty: «Почему здесь все отмечается что есть. А по
 * результатам нету. Как лучше проверять и от чего отталкиваться? Как сделано в tourvisor??», then
 * «Хорошо делай все»). Tourvisor's calendar shows the lowest price of a tour under each number, a
 * day without one grey. Ours asks what the search asks — the same adapters and flags (`FREIGHT`,
 * `FILTER`: SAMO_PRICE_FLAGS), the suppliers of SearchCatalog.match, the party and the nights of the
 * form — by date (`byDate`, SAMO `PARTITION_PRICE=128`, stage 10, part 9): the cheapest tour of
 * each day that the search would keep (keepsOffer), so a day is lit only when the search of the
 * same conditions finds it. A month is asked in ranges of BY_DATE_MAX_DAYS (Kompas takes 31 days,
 * refuses 39 with error 101) — a request a month a supplier; a range refused all the same is asked
 * again in two halves. The days that have passed are not asked. Not a request of a search: its
 * counters and limits (`search.maxRequestsPerSearch`) do not count it; DEPARTURE_PRICES_CONCURRENCY
 * at a time per supplier, so the searches of the managers and of the bot keep the other slots. The
 * price is the supplier's, without the required extras the page adds to an offer (they are asked
 * per offer): «от».
 *
 * Stage 10, part 79 (the owner, 2026-12-09, of China from Almaty: every day of December grey, the
 * search of 9–31.12 found Kompas's «4 города Китая» of 23.12, 2 483,72 USD): by date a day has one
 * row, the cheapest of every hotel; FILTER=1 leaves out a stop-sale, not a hotel without rooms, so
 * that row may not be sold while a dearer hotel of the day is. Such days are asked again as the
 * search of the page asks them — the cheapest row of each hotel (`PARTITION_PRICE=32`), the first
 * page: DEPARTURE_PRICES_TOP_UPS requests a month a supplier at most, each a range of such days
 * (topUpRanges), a day each when they are that few. A day of a longer range left without a price is
 * not known to have none (`unchecked`): the cheapest row of a hotel over several days is of one of
 * them. What each supplier read is told in the answer (`counts`) and to the log.
 *
 * Stage 10, part 80 (the owner, 2026-12-09: «подними кэш до 30 минут»): what a range read, by date
 * or by the hotels, is kept `search.departurePricesMinutes` (30 by default), apart from the
 * `search.cacheMinutes` of the results of a search.
 */

/** The ranges of the suppliers kept at most; the oldest goes first. */
export const DEPARTURE_PRICES_CACHE_ENTRIES = 500;

/**
 * Requests of the prices of the calendar at a time per supplier: heavier than `SearchTour_CHECKIN`,
 * they leave the other slots of `search.supplierConcurrency` to the searches.
 */
export const DEPARTURE_PRICES_CONCURRENCY = 2;

/** How long one request of the prices of a range has, from when it is sent. */
export const DEPARTURE_PRICES_MS = 30_000;

/**
 * The requests of the hotels of the days whose cheapest row by date cannot be sold, at most, a
 * month a supplier (part 79): with the request by date, seven a month a supplier at most.
 */
export const DEPARTURE_PRICES_TOP_UPS = 6;

/**
 * How long the answer of a month waits for the requests of the hotels, from when they are sent
 * (part 79): the waves of them could hold the month for minutes. A late one leaves its days
 * unchecked and goes on filling the cache.
 */
export const DEPARTURE_PRICES_TOP_UP_MS = 20_000;

/**
 * Requests of the prices of the calendar waiting for a slot per supplier, not counting those that
 * run (part 79): the next one is not queued — the supplier is not answered (by date), or its days
 * are unchecked (the hotels); not kept.
 */
export const DEPARTURE_PRICES_QUEUE = 20;

/** What the prices of the days are asked for: the party and the nights of the form. */
export interface DepartureAsk {
  adults: number;
  childrenAges: number[];
  nights: { from: number; to: number };
}

/** The cheapest offer of a day at one supplier, as the search would store it. */
export interface DayOffer {
  date: string;
  record: OfferRecord;
}

/**
 * How a range is asked: `date` — the cheapest row of each date (`byDate`, 128); `hotel` — of each
 * hotel (32), as the search of the page asks a window (part 79).
 */
export type DepartureGrouping = 'date' | 'hotel';

/** What the answer of a range read (part 79). */
export interface DaysRead {
  /** The cheapest offer of each day the search would keep, in order. */
  days: DayOffer[];
  /** The rows of the range. */
  rows: number;
  /** Those that cannot be sold (isSellable). */
  dropped: number;
  /** The days with a row and no price: none of their rows can be sold; in order. */
  unsold: string[];
  /** The supplier has pages past the first: a day of it without a price is not checked (part 79). */
  more?: boolean;
}

/** The last day of a month `YYYY-MM`. */
export function lastDayOfMonth(month: string): string {
  const [year = 0, number = 1] = month.split('-').map(Number);
  return new Date(Date.UTC(year, number, 0)).toISOString().slice(0, 10);
}

/**
 * The days of `month` that are asked: from `today` (the days passed are not) to its last day, not
 * beyond `lastDay` (the last day of departure a search takes); none — nothing of it is left.
 */
export function monthWindow(month: string, today: string, lastDay: string): DateWindow | undefined {
  const first = `${month}-01`;
  const last = lastDayOfMonth(month);
  const from = first > today ? first : today;
  const to = last < lastDay ? last : lastDay;
  return from > to ? undefined : { from, to };
}

/** The ranges of a window a request each, in order: BY_DATE_MAX_DAYS at most (windowChunks). */
export function monthChunks(window: DateWindow): DateWindow[] {
  return windowChunks(window).reverse();
}

/** A range in two halves, the first the shorter; a day — none. */
export function halvesOf(range: DateWindow): DateWindow[] | undefined {
  const days = daysBetween(range.from, range.to) + 1;
  if (days < 2) return undefined;
  const middle = addDays(range.from, Math.floor(days / 2) - 1);
  return [
    { from: range.from, to: middle },
    { from: addDays(middle, 1), to: range.to },
  ];
}

/**
 * The cheapest offer of each day of `window` among `offers` of a supplier that the search would
 * keep (keepsOffer: sold — no stop-sale, the hotel and both flights not out of places; neither
 * stars nor a budget: the calendar has none), cheapest by compareOffers (in som), in order. A
 * supplier answers a row a day by date: when that row is not sold, the day has no price of it.
 */
export function cheapestOfDays(
  offers: readonly SupplierOffer[],
  supplierId: string,
  ask: DepartureAsk,
  rates: KgsRates,
  window: DateWindow,
): DayOffer[] {
  const best = new Map<string, OfferRecord>();
  for (const offer of offers) {
    if (offer.checkIn < window.from || offer.checkIn > window.to) continue;
    const record = toOfferRecord(offer, supplierId, ask, rates);
    if (!keepsOffer(offer, record, { stars: [] }, rates)) continue;
    const kept = best.get(record.checkIn);
    if (kept === undefined || compareOffers(record, kept) < 0) best.set(record.checkIn, record);
  }
  return byDate(best);
}

/** The days of a map in order, each with its offer. */
function byDate(best: ReadonlyMap<string, OfferRecord>): DayOffer[] {
  return [...best]
    .sort(([one], [other]) => (one < other ? -1 : 1))
    .map(([date, record]) => ({ date, record }));
}

/**
 * What the answer of `window` of a supplier reads (part 79): the cheapest of each day
 * (cheapestOfDays), the rows of the window, those not sold, and the days of a row without a price.
 */
export function readDays(
  offers: readonly SupplierOffer[],
  supplierId: string,
  ask: DepartureAsk,
  rates: KgsRates,
  window: DateWindow,
): DaysRead {
  const within = offers.filter(
    (offer) => offer.checkIn >= window.from && offer.checkIn <= window.to,
  );
  const days = cheapestOfDays(within, supplierId, ask, rates, window);
  const priced = new Set(days.map((day) => day.date));
  return {
    days,
    rows: within.length,
    dropped: within.filter((offer) => !isSellable(offer)).length,
    unsold: [...new Set(within.map((offer) => offer.checkIn))]
      .filter((date) => !priced.has(date))
      .sort(),
  };
}

/** The cheapest offer of each day among lists of one supplier (compareOffers), in order. */
export function cheapestDays(lists: readonly (readonly DayOffer[])[]): DayOffer[] {
  const best = new Map<string, OfferRecord>();
  for (const list of lists) {
    for (const { date, record } of list) {
      const kept = best.get(date);
      if (kept === undefined || compareOffers(record, kept) < 0) best.set(date, record);
    }
  }
  return byDate(best);
}

/** The reads of the ranges of a supplier as one: the cheapest of each day, the rows summed. */
export function joinReads(reads: readonly DaysRead[]): DaysRead {
  const days = cheapestDays(reads.map((read) => read.days));
  const priced = new Set(days.map((day) => day.date));
  return {
    days,
    rows: reads.reduce((sum, read) => sum + read.rows, 0),
    dropped: reads.reduce((sum, read) => sum + read.dropped, 0),
    unsold: [...new Set(reads.flatMap((read) => read.unsold))]
      .filter((date) => !priced.has(date))
      .sort(),
  };
}

/**
 * The ranges the hotels of the days `dates` are asked in (part 79), `most` at most, in order: a day
 * each when they are that few; else the days in `most` groups of them in order, as even as can be
 * (the first ones a day longer), each from its first day to its last.
 */
export function topUpRanges(dates: readonly string[], most: number): DateWindow[] {
  const sorted = [...new Set(dates)].sort();
  const count = Math.min(Math.max(0, most), sorted.length);
  const ranges: DateWindow[] = [];
  let at = 0;
  for (let index = 0; index < count; index += 1) {
    const size = Math.floor(sorted.length / count) + (index < sorted.length % count ? 1 : 0);
    ranges.push({ from: sorted[at]!, to: sorted[at + size - 1]! });
    at += size;
  }
  return ranges;
}

/**
 * The days of a supplier once the hotels of its days not sold were asked (part 79): the month's
 * and those of `reads` (of `ranges`, undefined — failed), the cheapest of each day; the days not
 * sold left without a price are unchecked when their range failed or held more than the day (a
 * hotel answers its cheapest row of the range: another day of it may be sold), checked when the
 * day was asked alone. `toppedUp` — the days the ranges priced that the month did not.
 */
export function toppedUp(
  month: DaysRead,
  ranges: readonly DateWindow[],
  reads: readonly (DaysRead | undefined)[],
): { days: DayOffer[]; unchecked: string[]; toppedUp: number } {
  const days = cheapestDays([month.days, ...reads.map((read) => read?.days ?? [])]);
  const before = new Set(month.days.map((day) => day.date));
  const priced = new Set(days.map((day) => day.date));
  const unchecked = month.unsold.filter((date) => {
    if (priced.has(date)) return false;
    const at = ranges.findIndex((range) => date >= range.from && date <= range.to);
    if (at < 0) return true;
    const read = reads[at];
    return read === undefined || read.more === true || ranges[at]!.from !== ranges[at]!.to;
  });
  return { days, unchecked, toppedUp: days.filter((day) => !before.has(day.date)).length };
}

/** The days of several suppliers together: the cheapest of each day (compareOffers), in order. */
export function mergeDayOffers(
  answers: readonly { supplier: string; days: readonly DayOffer[] }[],
): PanelDeparturePrice[] {
  const best = new Map<string, { supplier: string; record: OfferRecord }>();
  for (const { supplier, days } of answers) {
    for (const { date, record } of days) {
      const kept = best.get(date);
      if (kept === undefined || compareOffers(record, kept.record) < 0) {
        best.set(date, { supplier, record });
      }
    }
  }
  return [...best]
    .sort(([one], [other]) => (one < other ? -1 : 1))
    .map(([date, { supplier, record }]) => ({
      date,
      price: record.price,
      currency: record.currency,
      priceKgs: record.priceKgs ?? null,
      nights: record.nights,
      supplier,
    }));
}

/** What one supplier gave a month. */
interface SupplierDays {
  plan: SupplierPlan;
  /** Every range of the month by date answered. */
  ok: boolean;
  days: DayOffer[];
  unchecked: string[];
  counts: PanelDeparturePriceCounts;
}

@Injectable()
export class DeparturePrices {
  /**
   * What a range of a supplier read for the conditions, by its grouping
   * (`<grouping>:<supplier id>:<city id>:<country id>:<adults>:<ages>:<nights from>:<nights
   * to>:<from>:<to>`), when asked.
   */
  readonly #cache = new Map<string, { at: number; read: Promise<DaysRead> }>();

  /** The calendar's own limit of the prices of each supplier (by its id). */
  readonly #limits = new Map<string, ConcurrencyLimit>();

  constructor(
    @Inject(SearchCatalog) private readonly catalog: Pick<SearchCatalog, 'match'>,
    @Inject(SuppliersService) private readonly suppliers: Pick<SuppliersService, 'searchable'>,
    @Inject(SettingsService) private readonly settings: Pick<SettingsService, 'get'>,
    @InjectPinoLogger(DeparturePrices.name) private readonly logger: PinoLogger,
  ) {}

  /**
   * The cheapest tour of each day of `month` (from today) from `departure` to `country` (the names
   * of the form) for `ask`, of every supplier switched on that sells the direction, whether each
   * answered and what it read, and the days whose price was not checked; a failure of one never
   * fails the answer. Nobody sells it, or the month has passed — no day, no supplier, nothing asked.
   */
  async of(
    departure: string,
    country: string,
    month: string,
    ask: DepartureAsk,
  ): Promise<PanelDeparturePricesResponse> {
    const none: PanelDeparturePricesResponse = { month, days: [], suppliers: [] };
    const today = dateIn(SEARCH_TIME_ZONE, new Date());
    const window = monthWindow(month, today, addDays(today, SEARCH_MAX_DAYS_AHEAD));
    if (window === undefined) return none;
    const match = await this.catalog.match(
      directionQuery(departure, country),
      await this.suppliers.searchable(),
    );
    if (match.kind !== 'matched') return none;
    const [minutes, rates] = await Promise.all([
      settingOf(this.settings, 'search.departurePricesMinutes'),
      settingOf(this.settings, 'business.kgsRates'),
    ]);
    const chunks = monthChunks(window);
    const answers = await Promise.all(
      match.plans
        .filter((plan) => plan.skipReason === undefined)
        .map((plan) => this.#supplierDays(plan, ask, month, chunks, minutes, rates)),
    );
    const days = mergeDayOffers(
      answers.map(({ plan, days: found }) => ({ supplier: plan.supplier.code, days: found })),
    );
    const priced = new Set(days.map((day) => day.date));
    return {
      month,
      days,
      suppliers: answers.map(({ plan, ok, counts }) => ({
        supplier: plan.supplier.code,
        name: plan.supplier.name,
        ok,
        counts,
      })),
      unchecked: [...new Set(answers.flatMap((answer) => answer.unchecked))]
        .filter((date) => !priced.has(date))
        .sort(),
    };
  }

  /**
   * The days of a month of one supplier: its ranges by date, then the hotels of the days not sold
   * (topUpRanges, DEPARTURE_PRICES_TOP_UPS at most), and what it read — told to the log, from the
   * cache too.
   */
  async #supplierDays(
    plan: SupplierPlan,
    ask: DepartureAsk,
    month: string,
    chunks: readonly DateWindow[],
    minutes: number,
    rates: KgsRates,
  ): Promise<SupplierDays> {
    const found = await Promise.all(
      chunks.map((chunk) => this.#read(plan, ask, chunk, 'date', minutes, rates)),
    );
    const read = joinReads(found.filter((one): one is DaysRead => one !== undefined));
    const ranges = topUpRanges(read.unsold, DEPARTURE_PRICES_TOP_UPS);
    let timer: NodeJS.Timeout | undefined;
    const late = new Promise<undefined>((resolve) => {
      timer = setTimeout(resolve, DEPARTURE_PRICES_TOP_UP_MS, undefined).unref();
    });
    // #read never rejects: a request that outlives the wait goes on and fills the cache.
    const reads = await Promise.all(
      ranges.map((range) =>
        Promise.race([this.#read(plan, ask, range, 'hotel', minutes, rates), late]),
      ),
    );
    clearTimeout(timer);
    const after = toppedUp(read, ranges, reads);
    const ok = found.every((one) => one !== undefined);
    const counts: PanelDeparturePriceCounts = {
      rows: read.rows,
      dropped: read.dropped,
      topUps: ranges.length,
      toppedUp: after.toppedUp,
      unchecked: after.unchecked.length,
    };
    this.logger.info(
      { supplier: plan.supplier.code, month, ok, ...counts },
      'the prices of the days of departure read',
    );
    return { plan, ok, days: after.days, unchecked: after.unchecked, counts };
  }

  /** What a range of one supplier read (#cached); undefined — it failed. */
  async #read(
    plan: SupplierPlan,
    ask: DepartureAsk,
    range: DateWindow,
    grouping: DepartureGrouping,
    minutes: number,
    rates: KgsRates,
  ): Promise<DaysRead | undefined> {
    try {
      return await this.#cached(plan, ask, range, grouping, minutes, rates);
    } catch (error) {
      // The supplier's own failure is in its error log already (SamoTransport); ours is told here.
      if (!(error instanceof SupplierError)) {
        this.logger.warn(
          { err: error, supplier: plan.supplier.code },
          'the prices of the days of departure of a supplier were not read',
        );
      }
      return undefined;
    }
  }

  /**
   * What a range of a supplier read for the conditions, kept `minutes` from when it was asked (0 —
   * asked each time): a second request meanwhile waits for the same answer; a failed one is not
   * kept.
   */
  #cached(
    plan: SupplierPlan,
    ask: DepartureAsk,
    range: DateWindow,
    grouping: DepartureGrouping,
    minutes: number,
    rates: KgsRates,
  ): Promise<DaysRead> {
    const asked = async (): Promise<DaysRead> => {
      const { items, more } = await this.#offers(plan, ask, range, grouping);
      const read = readDays(items, plan.supplier.id, ask, rates, range);
      return more ? { ...read, more: true } : read;
    };
    if (minutes <= 0) return asked();
    const key = [
      grouping,
      plan.supplier.id,
      plan.departureId,
      plan.countryId,
      ask.adults,
      ask.childrenAges.join('.'),
      ask.nights.from,
      ask.nights.to,
      range.from,
      range.to,
    ].join(':');
    const now = Date.now();
    const kept = this.#cache.get(key);
    if (kept !== undefined && now - kept.at < minutes * 60_000) return kept.read;
    const read = asked();
    this.#cache.delete(key);
    this.#cache.set(key, { at: now, read });
    for (const [oldest] of this.#cache) {
      if (this.#cache.size <= DEPARTURE_PRICES_CACHE_ENTRIES) break;
      this.#cache.delete(oldest);
    }
    read.catch(() => {
      if (this.#cache.get(key)?.read === read) this.#cache.delete(key);
    });
    return read;
  }

  /** The offers of a range: a request; a range the supplier refuses as too wide — its halves. */
  async #offers(
    plan: SupplierPlan,
    ask: DepartureAsk,
    range: DateWindow,
    grouping: DepartureGrouping,
  ): Promise<{ items: SupplierOffer[]; more: boolean }> {
    try {
      return await this.#request(plan, ask, range, grouping);
    } catch (error) {
      const halves =
        // 101/105: the dates are too many — halves help; 102: the nights are, and halves do not.
        error instanceof SupplierError && error.code === 'narrow_range' && error.samoCode !== 102
          ? halvesOf(range)
          : undefined;
      if (halves === undefined) throw error;
      const found = await Promise.all(
        halves.map((half) => this.#request(plan, ask, half, grouping)),
      );
      return { items: found.flatMap((one) => one.items), more: found.some((one) => one.more) };
    }
  }

  /**
   * One request of the prices of a range within the calendar's limit of the supplier, for
   * DEPARTURE_PRICES_MS at most — by date, or the cheapest row of each hotel as the search of the
   * page asks (part 79); «nothing found» — no offer. Told to the log, for the requests a supplier
   * gets, how long they take and how many of their rows cannot be sold.
   */
  async #request(
    plan: SupplierPlan,
    ask: DepartureAsk,
    range: DateWindow,
    grouping: DepartureGrouping,
  ): Promise<{ items: SupplierOffer[]; more: boolean }> {
    let limit = this.#limits.get(plan.supplier.id);
    if (limit === undefined) {
      limit = new ConcurrencyLimit(DEPARTURE_PRICES_CONCURRENCY);
      this.#limits.set(plan.supplier.id, limit);
    }
    if (limit.waiting >= DEPARTURE_PRICES_QUEUE) {
      this.logger.warn(
        { supplier: plan.supplier.code, grouping, waiting: limit.waiting },
        'the queue of the prices of the days of departure of a supplier is full: not asked',
      );
      throw new SupplierError({
        code: 'unavailable',
        action: 'SearchTour_PRICES',
        detail: 'the calendar queue of the supplier is full',
      });
    }
    return limit.run(async () => {
      const started = performance.now();
      try {
        const listing = await plan.adapter.searchOffers(
          {
            departureId: plan.departureId,
            countryId: plan.countryId,
            resortIds: plan.resortIds,
            mealIds: plan.mealIds,
            starGroupIds: plan.starGroupIds,
            checkIn: range,
            nights: ask.nights,
            adults: ask.adults,
            childrenAges: ask.childrenAges,
            ...(grouping === 'date' ? { byDate: true } : {}),
          },
          1,
          { signal: AbortSignal.timeout(DEPARTURE_PRICES_MS) },
        );
        this.logger.info(
          {
            supplier: plan.supplier.code,
            grouping,
            from: range.from,
            to: range.to,
            rows: listing.items.length,
            dropped: listing.items.filter((offer) => !isSellable(offer)).length,
            ms: Math.round(performance.now() - started),
          },
          'the prices of the days of departure asked',
        );
        return {
          items: listing.items,
          more: (listing.pages?.total ?? 1) > (listing.pages?.current ?? 1),
        };
      } catch (error) {
        if (error instanceof SupplierError && error.code === 'no_results') {
          return { items: [], more: false };
        }
        throw error;
      }
    });
  }
}
