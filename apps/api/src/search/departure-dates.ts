import {
  DEPARTURE_DATES_ADULTS,
  DEPARTURE_SEATS,
  type DepartureSeats,
  PANEL_DEPARTURE_DATES_MAX,
  type PanelDepartureDatesResponse,
  type PanelDepartureDay,
  type SearchQuery,
} from '@amin/contracts';
import { Inject, Injectable } from '@nestjs/common';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import { settingOf } from '../settings/setting-value.js';
import { SettingsService } from '../settings/settings.service.js';
import { ConcurrencyLimit } from '../suppliers/concurrency-limit.js';
import { SupplierError } from '../suppliers/supplier-error.js';
import { SuppliersService } from '../suppliers/suppliers.service.js';
import type { SupplierCheckInDay } from '../suppliers/travel-supplier.js';
import { SearchCatalog, type SupplierPlan } from './search-catalog.js';

/*
 * The days with departures of a direction for the calendar of the «Поиск туров» form (stage 10,
 * part 74 — the owner, 2026-12-08: «когда в поиске туров открываю календарь для выбора дат нужно
 * там уже зеленым показывать даты вылета есть или нет… посмотри по документации api как это можно
 * легко получить»): SAMO's `SearchTour_CHECKIN` of the city and the country through the transport
 * of the adapter (its slots, time limit and error log), of every supplier the search asks for them
 * (SearchCatalog.match), together. Not a request of a search: `search.maxRequestsPerSearch` does
 * not count it. 5–15 s a supplier at Kompas: each answer is kept `search.departureDatesMinutes` in
 * this process. Part 75 (the owner, 2026-12-08: «только дни с местами. там где нет мест но есть
 * вылеты красить красным. а где мало мест желтым»; «1. оставить» — the suppliers ticked off in the
 * form are asked all the same): the seats of each day for the party of the form (`ADULT`,
 * `CHILD`), a day of several suppliers told by the best of them.
 */

/** The directions and parties of the suppliers kept at most; the oldest goes first. */
export const DEPARTURE_DATES_CACHE_ENTRIES = 200;

/**
 * `SearchTour_CHECKIN` of the calendar at a time per supplier (5–15 s each at Kompas): the other
 * slots of `search.supplierConcurrency` stay the searches' while a manager runs through countries.
 */
export const DEPARTURE_DATES_CONCURRENCY = 2;

/** The party the seats of the days are asked for (SAMO's `ADULT` and `CHILD`). */
export interface DepartureParty {
  adults: number;
  children: number;
}

/** The party of a request that does not say it (a page of before part 75): two adults. */
export const DEPARTURE_DATES_PARTY: DepartureParty = {
  adults: DEPARTURE_DATES_ADULTS,
  children: 0,
};

/**
 * A request of the city and the country alone, for SearchCatalog.match: it reads the names, the
 * resorts, meals and stars of a request — none here; the dates, nights and party it does not read.
 * The prices of the days (stage 10, part 76) match the suppliers so too.
 */
export function directionQuery(departure: string, country: string): SearchQuery {
  return {
    departure,
    country,
    resorts: [],
    checkIn: { from: '2000-01-01', to: '2000-01-01' },
    nights: { from: 1, to: 1 },
    adults: 1,
    childrenAges: [],
    meals: [],
    stars: [],
  };
}

/**
 * The days of several suppliers together: each once, in order, PANEL_DEPARTURE_DATES_MAX at most;
 * a day told by the best seats any of them has — seats, then few, then not known, then none.
 */
export function mergeDepartureDays(
  lists: readonly (readonly SupplierCheckInDay[])[],
): PanelDepartureDay[] {
  const best = new Map<string, DepartureSeats>();
  for (const day of lists.flat()) {
    const kept = best.get(day.date);
    if (kept === undefined || DEPARTURE_SEATS.indexOf(day.seats) < DEPARTURE_SEATS.indexOf(kept)) {
      best.set(day.date, day.seats);
    }
  }
  return [...best]
    .sort(([one], [other]) => (one < other ? -1 : 1))
    .slice(0, PANEL_DEPARTURE_DATES_MAX)
    .map(([date, seats]) => ({ date, seats }));
}

@Injectable()
export class DepartureDates {
  /**
   * The days of a direction of a supplier for a party (`<supplier id>:<city id>:<country id>:<adults>:<children>`),
   * when asked.
   */
  readonly #cache = new Map<string, { at: number; days: Promise<SupplierCheckInDay[]> }>();

  /** The calendar's own limit of each supplier (by its id). */
  readonly #limits = new Map<string, ConcurrencyLimit>();

  constructor(
    @Inject(SearchCatalog) private readonly catalog: Pick<SearchCatalog, 'match'>,
    @Inject(SuppliersService) private readonly suppliers: Pick<SuppliersService, 'searchable'>,
    @Inject(SettingsService) private readonly settings: Pick<SettingsService, 'get'>,
    @InjectPinoLogger(DepartureDates.name) private readonly logger: PinoLogger,
  ) {}

  /**
   * The days with departures from `departure` to `country` (the names of the form) with the seats
   * of each for `party`, of every supplier switched on that sells the direction and has the seats
   * of the days, and whether each answered; a failure of one never fails the answer. Nobody sells
   * it — no day, no supplier.
   */
  async of(
    departure: string,
    country: string,
    party: DepartureParty = DEPARTURE_DATES_PARTY,
  ): Promise<PanelDepartureDatesResponse> {
    const match = await this.catalog.match(
      directionQuery(departure, country),
      await this.suppliers.searchable(),
    );
    if (match.kind !== 'matched') return { dates: [], days: [], suppliers: [] };
    const minutes = await settingOf(this.settings, 'search.departureDatesMinutes');
    const answers = await Promise.all(
      match.plans
        .filter((plan) => plan.adapter.listCheckInSeats !== undefined)
        .map(async (plan) => ({ plan, found: await this.#read(plan, party, minutes) })),
    );
    const days = mergeDepartureDays(answers.map(({ found }) => found ?? []));
    return {
      dates: days.map((day) => day.date),
      days,
      suppliers: answers.map(({ plan, found }) => ({
        supplier: plan.supplier.code,
        name: plan.supplier.name,
        ok: found !== undefined,
      })),
    };
  }

  /** The days of one supplier (#cached); undefined — it failed. */
  async #read(
    plan: SupplierPlan,
    party: DepartureParty,
    minutes: number,
  ): Promise<SupplierCheckInDay[] | undefined> {
    try {
      return await this.#cached(plan, party, minutes);
    } catch (error) {
      // The supplier's own failure is in its error log already (SamoTransport); ours is told here.
      if (!(error instanceof SupplierError)) {
        this.logger.warn(
          { err: error, supplier: plan.supplier.code },
          'the days of departure of a supplier were not read',
        );
      }
      return undefined;
    }
  }

  /**
   * The days of a direction of a supplier for a party, kept `minutes` from when they were asked (0
   * — asked each time): a second request meanwhile waits for the same answer; a failed one is not
   * kept.
   */
  #cached(
    plan: SupplierPlan,
    party: DepartureParty,
    minutes: number,
  ): Promise<SupplierCheckInDay[]> {
    const ask = (): Promise<SupplierCheckInDay[]> => {
      let limit = this.#limits.get(plan.supplier.id);
      if (limit === undefined) {
        limit = new ConcurrencyLimit(DEPARTURE_DATES_CONCURRENCY);
        this.#limits.set(plan.supplier.id, limit);
      }
      return limit.run(
        async () =>
          (await plan.adapter.listCheckInSeats?.(plan.departureId, plan.countryId, {
            adults: party.adults,
            children: party.children,
          })) ?? [],
      );
    };
    if (minutes <= 0) return ask();
    const key = [
      plan.supplier.id,
      plan.departureId,
      plan.countryId,
      party.adults,
      party.children,
    ].join(':');
    const now = Date.now();
    const kept = this.#cache.get(key);
    if (kept !== undefined && now - kept.at < minutes * 60_000) return kept.days;
    const days = ask();
    this.#cache.delete(key);
    this.#cache.set(key, { at: now, days });
    for (const [oldest] of this.#cache) {
      if (this.#cache.size <= DEPARTURE_DATES_CACHE_ENTRIES) break;
      this.#cache.delete(oldest);
    }
    days.catch(() => {
      if (this.#cache.get(key)?.days === days) this.#cache.delete(key);
    });
    return days;
  }
}
