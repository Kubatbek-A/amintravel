import { Inject, Injectable } from '@nestjs/common';
import { and, eq, inArray, notInArray, sql } from 'drizzle-orm';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import type { Db } from '../db/client.js';
import { InjectDb } from '../db/database.module.js';
import {
  destinationCalendar,
  suppliers,
  supplierCountries,
  supplierDepartures,
  supplierRoutes,
} from '../db/schema.js';
import { CALENDAR_FRESH_DAYS } from '../search/search-calendar.js';
import { normalizeName } from '../search/search-plan.js';
import { SupplierError } from '../suppliers/supplier-error.js';
import { SuppliersService } from '../suppliers/suppliers.service.js';

/*
 * What the directions sell and when (stage 6, part 5k; the travel agent of the owner, 2026-11-04:
 * «чтобы бот сначала мог посмотреть какие страны в общем доступны… на какой месяц… рекомендовал на
 * основе тех стран которые есть в системах… ориентировался… на готовые турпакеты с блочными
 * местами»). Every night the worker reads, for each direction of each supplier from the agency's
 * departure cities, SAMO's tours and the days they depart on (`destination_calendar`); the AI's
 * tool `suggest_destinations` reads the countries with departures within a window of dates from
 * there — the database only, no request to a supplier during a turn.
 */

/** The departure cities whose directions are read: the agency's own, and Almaty, the usual other. */
export const DESTINATION_DEPARTURES = ['Бишкек', 'Алматы'] as const;

/**
 * A tour on a block of seats of the operator: SAMO's name of the tour says so — «(BLOCK: SCAT)»,
 * «а/к Air Astana block», «(Soft Block: AirAstana)», «(BLOCK WINTER: Air Astana)».
 */
const BLOCK_TOUR = /\bblock\b/iu;

export function isBlockTour(name: string): boolean {
  return BLOCK_TOUR.test(name);
}

export interface DestinationSyncResult {
  /** Directions read and written. */
  directions: number;
  /** Directions a request failed for: their rows of the night before stay. */
  failed: number;
  /** Rows of directions no longer sold, removed. */
  removed: number;
}

/** One direction as stored, with the names of its departure city and country. */
export interface DestinationRow {
  departure: string;
  country: string;
  blockTours: readonly string[];
  otherTours: readonly string[];
  blockDates: readonly string[];
  dates: readonly string[];
}

/** What a departure city sells to a country within a window. */
export interface DestinationDeparture {
  departure: string;
  /** The days of departure of the tours on a block of seats within the window, in order. */
  blockDates: string[];
  /** The days within the window with tours of other flights only. */
  otherDays: number;
  /** Those days, in order (stage 9, part 1: the days of each month). */
  otherDates: string[];
  /** The names of the tours on a block of seats, without repeats. */
  blockTours: string[];
  /** The names of the other tours, without repeats. */
  otherTours: string[];
}

/** A country with departures within a window, its departure cities in the caller's order. */
export interface DestinationOption {
  country: string;
  departures: DestinationDeparture[];
}

/** Without repeats, in the first order seen. */
const unique = (values: readonly string[]): string[] => [...new Set(values)];

/**
 * The countries with departures from `from` to `to` (`YYYY-MM-DD`, both included): the rows of one
 * country — of every supplier — together, by its name; its departure cities with `departure` first.
 * In order: the countries with tours on a block of seats from `departure`, by their number of such
 * days; then those with such tours from another city only; then the rest, by their days of
 * departure. A country without a day of departure within the window is not there.
 */
export function destinationsInWindow(
  rows: readonly DestinationRow[],
  window: { from: string; to: string; departure: string },
): DestinationOption[] {
  const within = (date: string) => date >= window.from && date <= window.to;
  const countries = new Map<
    string,
    { country: string; byDeparture: Map<string, DestinationRow[]> }
  >();
  for (const row of rows) {
    const key = normalizeName(row.country);
    const country = countries.get(key) ?? {
      country: row.country,
      byDeparture: new Map<string, DestinationRow[]>(),
    };
    const departure = normalizeName(row.departure);
    country.byDeparture.set(departure, [...(country.byDeparture.get(departure) ?? []), row]);
    countries.set(key, country);
  }
  const home = normalizeName(window.departure);
  const options: DestinationOption[] = [];
  for (const { country, byDeparture } of countries.values()) {
    const departures: DestinationDeparture[] = [];
    for (const directions of byDeparture.values()) {
      const blockDates = unique(directions.flatMap((row) => row.blockDates.filter(within))).sort();
      const block = new Set(blockDates);
      const otherDates = unique(
        directions.flatMap((row) => row.dates.filter((date) => within(date) && !block.has(date))),
      ).sort();
      const otherDays = otherDates.length;
      if (blockDates.length === 0 && otherDays === 0) continue;
      departures.push({
        departure: directions[0]!.departure,
        blockDates,
        otherDays,
        otherDates,
        blockTours: unique(directions.flatMap((row) => row.blockTours)),
        otherTours: unique(directions.flatMap((row) => row.otherTours)),
      });
    }
    if (departures.length === 0) continue;
    departures.sort(
      (one, other) =>
        Number(normalizeName(other.departure) === home) -
          Number(normalizeName(one.departure) === home) ||
        other.blockDates.length - one.blockDates.length,
    );
    options.push({ country, departures });
  }
  const homeBlock = (option: DestinationOption) =>
    option.departures.find((one) => normalizeName(one.departure) === home)?.blockDates.length ?? 0;
  const anyBlock = (option: DestinationOption) =>
    Math.max(...option.departures.map((one) => one.blockDates.length));
  const days = (option: DestinationOption) =>
    Math.max(...option.departures.map((one) => one.blockDates.length + one.otherDays));
  const rank = (option: DestinationOption) =>
    homeBlock(option) > 0 ? 0 : anyBlock(option) > 0 ? 1 : 2;
  return options.sort(
    (one, other) =>
      rank(one) - rank(other) ||
      homeBlock(other) - homeBlock(one) ||
      anyBlock(other) - anyBlock(one) ||
      days(other) - days(one) ||
      one.country.localeCompare(other.country, 'ru'),
  );
}

/**
 * The cities of departure of each country the AI is told of (stage 10, part 6; the agency's
 * correction 1: «показывать доступные направления из обоих городов, отдельно указывая город
 * вылета»): the customer's `home`, and a city of `others` (`search.fallbackDepartures`) only where
 * the customer's has no departure to the country, or none on a block of seats while that city has —
 * a country sold alike from both is told from the customer's city only, the list does not grow. A
 * city of the customer the calendar does not read (Osh: DESTINATION_DEPARTURES) keeps every city,
 * as before. A country left without a city goes; the order stays.
 */
export function departuresShown(
  options: readonly DestinationOption[],
  home: string,
  others: readonly string[],
): DestinationOption[] {
  const own = normalizeName(home);
  const wanted = new Set(others.map(normalizeName));
  const read = options.some((option) =>
    option.departures.some((one) => normalizeName(one.departure) === own),
  );
  if (!read) return [...options];
  return options.flatMap((option) => {
    const ours = option.departures.find((one) => normalizeName(one.departure) === own);
    const departures = option.departures.filter((one) => {
      const city = normalizeName(one.departure);
      if (city === own) return true;
      if (!wanted.has(city)) return false;
      return ours === undefined || (ours.blockDates.length === 0 && one.blockDates.length > 0);
    });
    return departures.length === 0 ? [] : [{ ...option, departures }];
  });
}

/**
 * The countries of each city of departure (stage 10, part 6b: the live check of part 6 — the other
 * city, one row deep in `departures` of the fourth country, went unsaid): the customer's `home`
 * first, the others in the order they come; the countries in the order of `options`.
 */
export function countriesByDeparture(
  options: readonly DestinationOption[],
  home: string,
): { departure: string; countries: string[] }[] {
  const own = normalizeName(home);
  const cities = new Map<string, { departure: string; countries: string[] }>();
  for (const option of options) {
    for (const one of option.departures) {
      const key = normalizeName(one.departure);
      const city = cities.get(key) ?? { departure: one.departure, countries: [] };
      if (!city.countries.includes(option.country)) city.countries.push(option.country);
      cities.set(key, city);
    }
  }
  return [...cities.entries()]
    .sort(([one], [other]) => Number(other === own) - Number(one === own))
    .map(([, city]) => city);
}

/**
 * How long a row of the night's read is trusted (stage 10, part 95): the read runs every night and
 * a failed direction keeps the row of before; older — the calendar is not told of, the search goes
 * as before.
 */
export const CALENDAR_FRESH_MS = CALENDAR_FRESH_DAYS * 86_400_000;
/** The days of departure `later_departures` names at most (stage 10, part 95). */
export const LATER_DATES_MAX = 3;

/** A route of a switched-on supplier from a city to a country and its row of the calendar. */
export interface CalendarRoute {
  departure: string;
  country: string;
  /** The days of departure of its row; null — the route has none (not read, or no calendar). */
  dates: readonly string[] | null;
  checkedAt: Date | null;
}

/** A country nothing departs to from the customer's city, and the city that has departures. */
export interface AwayDirection {
  country: string;
  from: string;
}

/** The route has a row of the night's read no older than CALENDAR_FRESH_MS. */
const isFresh = (route: CalendarRoute, now: Date): boolean =>
  route.dates !== null &&
  route.checkedAt !== null &&
  now.getTime() - route.checkedAt.getTime() <= CALENDAR_FRESH_MS;

/**
 * The countries nothing departs to from `home` by the night's calendar while a city of `others` has
 * departures (stage 10, part 95: the owner's dialogue of 2026-12-11 — Turkey from Bishkek): `home`
 * has a route to the country, every route of it a fresh row and none a day from `today` on; the
 * first city of `others`, in their order, with a fresh row that has one. A route of `home` without
 * a row (a supplier without the calendar, a direction not read yet) or with an old one — the
 * country is not there; nor where `home` sells nothing to it (the search tells that itself).
 */
export function awayDirections(
  routes: readonly CalendarRoute[],
  at: { home: string; others: readonly string[]; today: string; now: Date },
): AwayDirection[] {
  const home = normalizeName(at.home);
  const ahead = (route: CalendarRoute) =>
    isFresh(route, at.now) && (route.dates ?? []).some((date) => date >= at.today);
  // Final review of part 95: no route of the city has a day ahead — the night's read of it gave
  // nothing (a supplier's «no results» is an empty row, not a failure): not believed.
  if (!routes.some((route) => normalizeName(route.departure) === home && ahead(route))) return [];
  const countries = new Map<string, CalendarRoute[]>();
  for (const route of routes) {
    const key = normalizeName(route.country);
    countries.set(key, [...(countries.get(key) ?? []), route]);
  }
  const away: AwayDirection[] = [];
  for (const rows of countries.values()) {
    const ours = rows.filter((route) => normalizeName(route.departure) === home);
    if (ours.length === 0 || ours.some((route) => !isFresh(route, at.now) || ahead(route))) {
      continue;
    }
    for (const city of at.others) {
      const there = rows.find(
        (route) => normalizeName(route.departure) === normalizeName(city) && ahead(route),
      );
      if (there !== undefined && normalizeName(city) !== home) {
        away.push({ country: there.country, from: there.departure });
        break;
      }
    }
  }
  return away;
}

/**
 * The first days of departure from `city` to `country` after `after` by the night's calendar
 * (stage 10, part 95: `later_departures` of an empty search): fresh rows only, in order, each once,
 * LATER_DATES_MAX at most.
 */
export function laterDates(
  routes: readonly CalendarRoute[],
  at: { country: string; city: string; after: string; now: Date },
): string[] {
  const dates = routes
    .filter(
      (route) =>
        normalizeName(route.country) === normalizeName(at.country) &&
        normalizeName(route.departure) === normalizeName(at.city) &&
        isFresh(route, at.now),
    )
    .flatMap((route) => (route.dates ?? []).filter((date) => date > at.after));
  return unique(dates).sort().slice(0, LATER_DATES_MAX);
}

@Injectable()
export class DestinationCalendar {
  constructor(
    @InjectDb() private readonly db: Db,
    @Inject(SuppliersService)
    private readonly suppliers: Pick<SuppliersService, 'list' | 'adapterFor'>,
    @InjectPinoLogger(DestinationCalendar.name) private readonly logger: PinoLogger,
  ) {}

  /**
   * The night's read (`destination.sync`): for each switched-on supplier with the calendar, each
   * direction from DESTINATION_DEPARTURES of its catalog — its tours, the days of departure of any
   * of them and of those on a block of seats — one request at a time, so the searches of the
   * customers keep the other slot. A failed direction keeps its row; the rows of directions the
   * catalog no longer has go.
   */
  async sync(signal?: AbortSignal): Promise<DestinationSyncResult> {
    const result: DestinationSyncResult = { directions: 0, failed: 0, removed: 0 };
    for (const supplier of await this.suppliers.list()) {
      if (!supplier.enabled) continue;
      const adapter = this.suppliers.adapterFor(supplier);
      if (
        adapter === undefined ||
        !adapter.capabilities.has('calendar') ||
        adapter.listTours === undefined ||
        adapter.listCheckIns === undefined
      ) {
        continue;
      }
      const directions = await this.db
        .select({
          departure: supplierRoutes.departureExternalId,
          country: supplierRoutes.countryExternalId,
        })
        .from(supplierRoutes)
        .innerJoin(
          supplierDepartures,
          and(
            eq(supplierDepartures.supplierId, supplierRoutes.supplierId),
            eq(supplierDepartures.externalId, supplierRoutes.departureExternalId),
          ),
        )
        .where(
          and(
            eq(supplierRoutes.supplierId, supplier.id),
            eq(supplierRoutes.active, true),
            eq(supplierDepartures.active, true),
            inArray(supplierDepartures.name, [...DESTINATION_DEPARTURES]),
          ),
        )
        .orderBy(supplierRoutes.departureExternalId, supplierRoutes.countryExternalId);
      for (const direction of directions) {
        signal?.throwIfAborted();
        try {
          const options = signal === undefined ? {} : { signal };
          const { items: tours } = await adapter.listTours(
            direction.departure,
            direction.country,
            options,
          );
          const block = tours.filter((tour) => isBlockTour(tour.name));
          const dates =
            tours.length === 0
              ? []
              : await adapter.listCheckIns(direction.departure, direction.country, [], options);
          const blockDates =
            block.length === 0
              ? []
              : await adapter.listCheckIns(
                  direction.departure,
                  direction.country,
                  block.map((tour) => tour.externalId),
                  options,
                );
          const row = {
            // The tours with their ids (stage 10, part 34b): the AI's search asks them by `TOURS`.
            tours: tours.map((tour) => ({ id: tour.externalId, name: tour.name })),
            blockTours: unique(block.map((tour) => tour.name)),
            otherTours: unique(
              tours.filter((tour) => !isBlockTour(tour.name)).map((tour) => tour.name),
            ),
            blockDates,
            dates,
            checkedAt: new Date(),
          };
          await this.db
            .insert(destinationCalendar)
            .values({
              supplierId: supplier.id,
              departureExternalId: direction.departure,
              countryExternalId: direction.country,
              ...row,
            })
            .onConflictDoUpdate({
              target: [
                destinationCalendar.supplierId,
                destinationCalendar.departureExternalId,
                destinationCalendar.countryExternalId,
              ],
              set: row,
            });
          result.directions += 1;
        } catch (error) {
          if (signal?.aborted === true) throw error;
          result.failed += 1;
          this.logger.warn(
            {
              supplierId: supplier.id,
              departure: direction.departure,
              country: direction.country,
              code: error instanceof SupplierError ? error.code : 'error',
            },
            'destination calendar of a direction not read',
          );
        }
      }
      const kept = directions.map((direction) => `${direction.departure}:${direction.country}`);
      const removed = await this.db
        .delete(destinationCalendar)
        .where(
          and(
            eq(destinationCalendar.supplierId, supplier.id),
            notInArray(
              sql`${destinationCalendar.departureExternalId} || ':' || ${destinationCalendar.countryExternalId}`,
              kept,
            ),
          ),
        )
        .returning({ id: destinationCalendar.id });
      result.removed += removed.length;
    }
    this.logger.info({ ...result }, 'destination calendar read');
    return result;
  }

  /**
   * The routes of the switched-on suppliers from `cities` (the names of the catalog, active) to
   * every country, each with its row of the night's read if it has one (stage 10, part 95: the
   * calendar is told only where it knows every route — awayDirections). One query.
   */
  async routesFrom(cities: readonly string[]): Promise<CalendarRoute[]> {
    if (cities.length === 0) return [];
    return this.db
      .select({
        departure: supplierDepartures.name,
        country: supplierCountries.name,
        dates: destinationCalendar.dates,
        checkedAt: destinationCalendar.checkedAt,
      })
      .from(supplierRoutes)
      .innerJoin(
        suppliers,
        and(eq(suppliers.id, supplierRoutes.supplierId), eq(suppliers.enabled, true)),
      )
      .innerJoin(
        supplierDepartures,
        and(
          eq(supplierDepartures.supplierId, supplierRoutes.supplierId),
          eq(supplierDepartures.externalId, supplierRoutes.departureExternalId),
          eq(supplierDepartures.active, true),
          inArray(supplierDepartures.name, [...cities]),
        ),
      )
      .innerJoin(
        supplierCountries,
        and(
          eq(supplierCountries.supplierId, supplierRoutes.supplierId),
          eq(supplierCountries.externalId, supplierRoutes.countryExternalId),
        ),
      )
      .leftJoin(
        destinationCalendar,
        and(
          eq(destinationCalendar.supplierId, supplierRoutes.supplierId),
          eq(destinationCalendar.departureExternalId, supplierRoutes.departureExternalId),
          eq(destinationCalendar.countryExternalId, supplierRoutes.countryExternalId),
        ),
      )
      .where(eq(supplierRoutes.active, true))
      .orderBy(supplierCountries.name, supplierDepartures.name);
  }

  /** The countries with departures within a window (destinationsInWindow), of the switched-on suppliers. */
  async forWindow(window: {
    from: string;
    to: string;
    departure: string;
  }): Promise<DestinationOption[]> {
    const rows = await this.db
      .select({
        departure: supplierDepartures.name,
        country: supplierCountries.name,
        blockTours: destinationCalendar.blockTours,
        otherTours: destinationCalendar.otherTours,
        blockDates: destinationCalendar.blockDates,
        dates: destinationCalendar.dates,
      })
      .from(destinationCalendar)
      .innerJoin(
        suppliers,
        and(eq(suppliers.id, destinationCalendar.supplierId), eq(suppliers.enabled, true)),
      )
      .innerJoin(
        supplierDepartures,
        and(
          eq(supplierDepartures.supplierId, destinationCalendar.supplierId),
          eq(supplierDepartures.externalId, destinationCalendar.departureExternalId),
        ),
      )
      .innerJoin(
        supplierCountries,
        and(
          eq(supplierCountries.supplierId, destinationCalendar.supplierId),
          eq(supplierCountries.externalId, destinationCalendar.countryExternalId),
        ),
      );
    return destinationsInWindow(rows, window);
  }
}

/** For the tests and tools without the calendar: no direction known. */
export const NO_DESTINATIONS: Pick<DestinationCalendar, 'forWindow'> = {
  forWindow: () => Promise.resolve([]),
};
