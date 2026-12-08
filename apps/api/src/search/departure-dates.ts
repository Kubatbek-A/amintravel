import {
  PANEL_DEPARTURE_DATES_MAX,
  type PanelDepartureDatesResponse,
  type SearchQuery,
} from '@amin/contracts';
import { Inject, Injectable } from '@nestjs/common';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import { settingOf } from '../settings/setting-value.js';
import { SettingsService } from '../settings/settings.service.js';
import { ConcurrencyLimit } from '../suppliers/concurrency-limit.js';
import { SupplierError } from '../suppliers/supplier-error.js';
import { SuppliersService } from '../suppliers/suppliers.service.js';
import { SearchCatalog, type SupplierPlan } from './search-catalog.js';

/*
 * The days with departures of a direction for the calendar of the «Поиск туров» form (stage 10,
 * part 74 — the owner, 2026-12-08: «когда в поиске туров открываю календарь для выбора дат нужно
 * там уже зеленым показывать даты вылета есть или нет… посмотри по документации api как это можно
 * легко получить»): SAMO's `SearchTour_CHECKIN` of the city and the country (the adapter's
 * `listCheckIns` — the call of the night's calendar of the bot, DestinationCalendar.sync — through
 * the same transport: its slots, time limit and error log), of every supplier the search asks for
 * them (SearchCatalog.match), together. Not a request of a search: `search.maxRequestsPerSearch`
 * does not count it. 5–15 s a supplier at Kompas: each answer is kept
 * `search.departureDatesMinutes` in this process.
 */

/** The directions of the suppliers kept at most; the oldest goes first. */
export const DEPARTURE_DATES_CACHE_ENTRIES = 200;

/**
 * `SearchTour_CHECKIN` of the calendar at a time per supplier (5–15 s each at Kompas): the other
 * slots of `search.supplierConcurrency` stay the searches' while a manager runs through countries.
 */
export const DEPARTURE_DATES_CONCURRENCY = 2;

/**
 * A request of the city and the country alone, for SearchCatalog.match: it reads the names, the
 * resorts, meals and stars of a request — none here; the dates, nights and party it does not read.
 */
function directionQuery(departure: string, country: string): SearchQuery {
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

/** The days of several suppliers together: each once, in order, PANEL_DEPARTURE_DATES_MAX at most. */
export function mergeDepartureDates(lists: readonly (readonly string[])[]): string[] {
  return [...new Set(lists.flat())].sort().slice(0, PANEL_DEPARTURE_DATES_MAX);
}

@Injectable()
export class DepartureDates {
  /** The days of a direction of a supplier (`<supplier id>:<city id>:<country id>`), when asked. */
  readonly #cache = new Map<string, { at: number; dates: Promise<string[]> }>();

  /** The calendar's own limit of each supplier (by its id). */
  readonly #limits = new Map<string, ConcurrencyLimit>();

  constructor(
    @Inject(SearchCatalog) private readonly catalog: Pick<SearchCatalog, 'match'>,
    @Inject(SuppliersService) private readonly suppliers: Pick<SuppliersService, 'searchable'>,
    @Inject(SettingsService) private readonly settings: Pick<SettingsService, 'get'>,
    @InjectPinoLogger(DepartureDates.name) private readonly logger: PinoLogger,
  ) {}

  /**
   * The days with departures from `departure` to `country` (the names of the form) of every
   * supplier switched on that sells the direction and has the days of departure, and whether each
   * answered; a failure of one never fails the answer. Nobody sells it — no day, no supplier.
   */
  async of(departure: string, country: string): Promise<PanelDepartureDatesResponse> {
    const match = await this.catalog.match(
      directionQuery(departure, country),
      await this.suppliers.searchable(),
    );
    if (match.kind !== 'matched') return { dates: [], suppliers: [] };
    const minutes = await settingOf(this.settings, 'search.departureDatesMinutes');
    const answers = await Promise.all(
      match.plans
        .filter((plan) => plan.adapter.listCheckIns !== undefined)
        .map(async (plan) => ({ plan, dates: await this.#read(plan, minutes) })),
    );
    return {
      dates: mergeDepartureDates(answers.map(({ dates }) => dates ?? [])),
      suppliers: answers.map(({ plan, dates }) => ({
        supplier: plan.supplier.code,
        name: plan.supplier.name,
        ok: dates !== undefined,
      })),
    };
  }

  /** The days of one supplier (#cached); undefined — it failed. */
  async #read(plan: SupplierPlan, minutes: number): Promise<string[] | undefined> {
    try {
      return await this.#cached(plan, minutes);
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
   * The days of a direction of a supplier, kept `minutes` from when they were asked (0 — asked each
   * time): a second request meanwhile waits for the same answer; a failed one is not kept.
   */
  #cached(plan: SupplierPlan, minutes: number): Promise<string[]> {
    const ask = (): Promise<string[]> => {
      let limit = this.#limits.get(plan.supplier.id);
      if (limit === undefined) {
        limit = new ConcurrencyLimit(DEPARTURE_DATES_CONCURRENCY);
        this.#limits.set(plan.supplier.id, limit);
      }
      return limit.run(
        async () => (await plan.adapter.listCheckIns?.(plan.departureId, plan.countryId)) ?? [],
      );
    };
    if (minutes <= 0) return ask();
    const key = `${plan.supplier.id}:${plan.departureId}:${plan.countryId}`;
    const now = Date.now();
    const kept = this.#cache.get(key);
    if (kept !== undefined && now - kept.at < minutes * 60_000) return kept.dates;
    const dates = ask();
    this.#cache.delete(key);
    this.#cache.set(key, { at: now, dates });
    for (const [oldest] of this.#cache) {
      if (this.#cache.size <= DEPARTURE_DATES_CACHE_ENTRIES) break;
      this.#cache.delete(oldest);
    }
    dates.catch(() => {
      if (this.#cache.get(key)?.dates === dates) this.#cache.delete(key);
    });
    return dates;
  }
}
