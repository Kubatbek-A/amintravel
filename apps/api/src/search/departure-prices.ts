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
 * «Хорошо делай все»). Ours asks what the search asks — the same adapters and flags (`FREIGHT`,
 * `FILTER`: SAMO_PRICE_FLAGS), the suppliers of SearchCatalog.match, the party and the nights of the
 * form — by date (`byDate`, SAMO `PARTITION_PRICE=128`, stage 10, part 9): the cheapest tour of
 * each day that the search would keep (keepsOffer). A month is asked in ranges of BY_DATE_MAX_DAYS
 * (Kompas takes 31 days, refuses 39 with error 101) — a request a month a supplier; a range refused
 * all the same is asked again in two halves. The days that have passed are not asked. Not a request
 * of a search: its counters and limits (`search.maxRequestsPerSearch`) do not count it;
 * DEPARTURE_PRICES_CONCURRENCY at a time per supplier and DEPARTURE_PRICES_QUEUE waiting, so the
 * searches of the managers and of the bot keep the other slots. The price is the supplier's,
 * without the required extras the page adds to an offer (they are asked per offer): «от». What each
 * supplier read — its rows by date and those not sold — is told in the answer (`counts`, part 79)
 * and to the log.
 *
 * Stage 10, part 81 (the owner, 2026-12-09, Thailand from Almaty, 13–16.12, 4 nights: December grey
 * but the 15th, «не продаются 0», while the search of 13–16.12 found 91 hotels and Kompas's own
 * calendar was green and yellow every day — «почему отличается от компаса? у нас показывается нет а
 * у компаса есть. сделай как у них»): by date a supplier does not answer a row of every day, so a
 * day without a price is not a day without a tour. The calendar colours the days by the seats of
 * their flights (departure-dates.ts) and tells the price of a day when known; the requests of the
 * hotels of the days not sold (part 79) are gone — they changed no colour and loaded the supplier.
 *
 * Stage 10, part 80 (the owner, 2026-12-09: «подними кэш до 30 минут»): what a range read is kept
 * `search.departurePricesMinutes` (30 by default), apart from the `search.cacheMinutes` of the
 * results of a search.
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
 * Requests of the prices of the calendar waiting for a slot per supplier, not counting those that
 * run (part 79): the next one is not queued — the supplier is not answered; not kept.
 */
export const DEPARTURE_PRICES_QUEUE = 20;

/**
 * The counts of the requests of the hotels of part 79, gone in part 81: 0, sent one release more
 * for a page loaded before (its schema wants them).
 */
const BEFORE_PART_81 = { topUps: 0, toppedUp: 0, unchecked: 0 } as const;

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

/** What the answer of a range read (part 79). */
export interface DaysRead {
  /** The cheapest offer of each day the search would keep, in order. */
  days: DayOffer[];
  /** The rows of the range. */
  rows: number;
  /** Those that cannot be sold (isSellable). */
  dropped: number;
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
 * stars nor a budget: the calendar has none), cheapest by compareOffers (in som), in order. By date
 * a supplier answers a row a day at most: when that row is not sold, the day has no price of it.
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
 * (cheapestOfDays), the rows of the window and those not sold.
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
  return {
    days: cheapestOfDays(within, supplierId, ask, rates, window),
    rows: within.length,
    dropped: within.filter((offer) => !isSellable(offer)).length,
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
  return {
    days: cheapestDays(reads.map((read) => read.days)),
    rows: reads.reduce((sum, read) => sum + read.rows, 0),
    dropped: reads.reduce((sum, read) => sum + read.dropped, 0),
  };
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
  /** Every range of the month answered. */
  ok: boolean;
  days: DayOffer[];
  counts: PanelDeparturePriceCounts;
}

@Injectable()
export class DeparturePrices {
  /**
   * What a range of a supplier read by date for the conditions (`<supplier id>:<city id>:<country
   * id>:<adults>:<ages>:<nights from>:<nights to>:<from>:<to>`), when asked.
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
   * of the form) for `ask` that the suppliers answer by date, of every supplier switched on that
   * sells the direction, and whether each answered and what it read; a failure of one never fails
   * the answer. Nobody sells it, or the month has passed — no day, no supplier, nothing asked.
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
    return {
      month,
      days: mergeDayOffers(
        answers.map(({ plan, days }) => ({ supplier: plan.supplier.code, days })),
      ),
      suppliers: answers.map(({ plan, ok, counts }) => ({
        supplier: plan.supplier.code,
        name: plan.supplier.name,
        ok,
        counts,
      })),
    };
  }

  /**
   * The days of a month of one supplier — its ranges by date, a request each — and what it read,
   * told to the log, from the cache too.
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
      chunks.map((chunk) => this.#read(plan, ask, chunk, minutes, rates)),
    );
    const read = joinReads(found.filter((one): one is DaysRead => one !== undefined));
    const ok = found.every((one) => one !== undefined);
    this.logger.info(
      { supplier: plan.supplier.code, month, ok, rows: read.rows, dropped: read.dropped },
      'the prices of the days of departure read',
    );
    return {
      plan,
      ok,
      days: read.days,
      counts: { rows: read.rows, dropped: read.dropped, ...BEFORE_PART_81 },
    };
  }

  /** What a range of one supplier read (#cached); undefined — it failed. */
  async #read(
    plan: SupplierPlan,
    ask: DepartureAsk,
    range: DateWindow,
    minutes: number,
    rates: KgsRates,
  ): Promise<DaysRead | undefined> {
    try {
      return await this.#cached(plan, ask, range, minutes, rates);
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
    minutes: number,
    rates: KgsRates,
  ): Promise<DaysRead> {
    const asked = async (): Promise<DaysRead> =>
      readDays(await this.#offers(plan, ask, range), plan.supplier.id, ask, rates, range);
    if (minutes <= 0) return asked();
    const key = [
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
  ): Promise<SupplierOffer[]> {
    try {
      return await this.#request(plan, ask, range);
    } catch (error) {
      const halves =
        // 101/105: the dates are too many — halves help; 102: the nights are, and halves do not.
        error instanceof SupplierError && error.code === 'narrow_range' && error.samoCode !== 102
          ? halvesOf(range)
          : undefined;
      if (halves === undefined) throw error;
      const found = await Promise.all(halves.map((half) => this.#request(plan, ask, half)));
      return found.flat();
    }
  }

  /**
   * One request of the prices of a range by date within the calendar's limit of the supplier, for
   * DEPARTURE_PRICES_MS at most; «nothing found» — no offer. Told to the log, for the requests a
   * supplier gets, how long they take and how many of their rows cannot be sold.
   */
  async #request(
    plan: SupplierPlan,
    ask: DepartureAsk,
    range: DateWindow,
  ): Promise<SupplierOffer[]> {
    let limit = this.#limits.get(plan.supplier.id);
    if (limit === undefined) {
      limit = new ConcurrencyLimit(DEPARTURE_PRICES_CONCURRENCY);
      this.#limits.set(plan.supplier.id, limit);
    }
    if (limit.waiting >= DEPARTURE_PRICES_QUEUE) {
      this.logger.warn(
        { supplier: plan.supplier.code, waiting: limit.waiting },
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
            byDate: true,
          },
          1,
          { signal: AbortSignal.timeout(DEPARTURE_PRICES_MS) },
        );
        this.logger.info(
          {
            supplier: plan.supplier.code,
            from: range.from,
            to: range.to,
            rows: listing.items.length,
            dropped: listing.items.filter((offer) => !isSellable(offer)).length,
            ms: Math.round(performance.now() - started),
          },
          'the prices of the days of departure asked',
        );
        return listing.items;
      } catch (error) {
        if (error instanceof SupplierError && error.code === 'no_results') return [];
        throw error;
      }
    });
  }
}
