import {
  type MealClass,
  mealClassOf,
  type SearchQuery,
  type SearchSkipReason,
  type SearchUnavailable,
  type SearchUnknown,
} from '@amin/contracts';
import { Injectable } from '@nestjs/common';
import { and, eq, inArray, isNotNull, or, sql } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import { InjectDb } from '../db/database.module.js';
import {
  destinationCalendar,
  supplierCountries,
  supplierDepartures,
  supplierHotels,
  supplierMeals,
  supplierResorts,
  supplierRoutes,
} from '../db/schema.js';
import type { SearchableSupplier } from '../suppliers/suppliers.service.js';
import { latinKey, namesPlaceStrictly, type ResortRegion } from './ai-scope.js';
import type { FlightAsk } from './flight-filter.js';
import type { DepartureCalendar } from './search-calendar.js';
import { distinctNames } from './search-names.js';
import { normalizeName } from './search-plan.js';
import { starsOf } from './search-results.js';

/** What one supplier is asked: the names of the request as its ids. */
export interface SupplierPlan extends SearchableSupplier {
  departureId: string;
  countryId: string;
  resortIds: string[];
  mealIds: string[];
  /** Category groups of the stars asked for (`STARS`); empty: the stars are checked on the offers. */
  starGroupIds: string[];
  /** Set when this supplier has none of the resorts or meal groups asked for: it is not asked. */
  skipReason?: Extract<SearchSkipReason, 'resorts' | 'meals'>;
  /** The tours asked (SAMO `TOURS`; stage 10, part 34b): those of the flight asked. */
  tourIds?: string[];
  /** A row a hotel and tour (stage 10, part 34b): the flight asked, its tours not known. */
  byTour?: boolean;
  /** The flight the customer asked for (stage 10, part 34b): an offer not of it is dropped. */
  flight?: FlightAsk;
  /**
   * Every variant of the hotels asked (stage 10, part 84: SupplierSearchQuery.allVariants): the
   * hotels named of the page and «Найти больше туров» of a hotel.
   */
  allVariants?: boolean;
}

/** The request matched: a plan per supplier that sells the country from the departure city. */
export interface CatalogMatched {
  kind: 'matched';
  plans: SupplierPlan[];
  /**
   * The searchable suppliers that do not sell the country from the departure city (stage 10,
   * part 45): nobody asks them; the panel shows them as «туров нет».
   */
  unsold?: SearchableSupplier[];
}

export type CatalogMatch = CatalogMatched | SearchUnknown | SearchUnavailable;

/** A catalog row with its names. */
interface NamedRow {
  supplierId: string;
  externalId: string;
  name: string;
  latinName: string | null;
}

const isNamed = (row: NamedRow, name: string): boolean =>
  normalizeName(row.name) === name ||
  (row.latinName !== null && normalizeName(row.latinName) === name);

/**
 * A name as spelled loosely (stage 9, part 3: the customer's «Тайланд» is the catalog's «Таиланд»):
 * normalized, «й» read as «и». Only when no row has the name as written.
 */
export const looseName = (name: string): string => normalizeName(name).replaceAll('й', 'и');
/** The key of a resort of a supplier in the map of `SearchCatalog.resortRegions`. */
export const resortKey = (supplierId: string, externalId: string): string =>
  `${supplierId}\n${externalId}`;

/**
 * The key of a name of a place in Latin (stage 10, part 42 — «Дубай Марина» three times
 * `unknown_name` and a round of `get_search_options`): latinKey without spaces and marks, «Дубай
 * Марина» and «Dubai Marina» — `dubaimarina`; shorter than 4 letters — none.
 */
const placeKey = (name: string): string | null => {
  const key = latinKey(name).replace(/[^\p{L}\p{N}]+/gu, '');
  return key.length >= 4 ? key : null;
};
/** The keys of a row's names in Latin (placeKey). */
const rowKeys = (row: NamedRow): string[] =>
  [row.name, row.latinName]
    .map((name) => (name === null ? null : placeKey(name)))
    .filter((key): key is string => key !== null);

const isLooselyNamed = (row: NamedRow, name: string): boolean =>
  looseName(row.name) === name || (row.latinName !== null && looseName(row.latinName) === name);

/**
 * The answer to an unknown name: the names that would work there, as the search form lists them
 * (distinctNames: each once, written as the first supplier in `order` writes it).
 */
const unknown = (
  field: SearchUnknown['field'],
  values: string[],
  rows: readonly NamedRow[],
  order: readonly string[],
): SearchUnknown => ({ kind: 'unknown', field, values, options: distinctNames(rows, order) });

/**
 * The request against the suppliers' catalogs (spec, section 6, steps 1–2): which suppliers sell
 * the country from the departure city (`supplier_routes`), and the request's names as each one's
 * ids. A name no searchable supplier knows — the departure city, then the country (among the
 * countries sold from that city), then a resort (of that country), then a meal group — is the
 * answer, with the names that would work there, and nobody is asked. Names are compared normalized
 * (`normalizeName`), Russian and Latin alike. Only active rows count, by the condition `active` as
 * the partial indexes of the catalog state it (stage 2 plan, section 9, part 2). With no supplier
 * to search, or no departure city in their catalogs at all, no name can be judged: the answer is
 * `unavailable` (a technical state, not "no such city").
 */
@Injectable()
export class SearchCatalog {
  constructor(@InjectDb() private readonly db: Db) {}

  async match(query: SearchQuery, suppliers: readonly SearchableSupplier[]): Promise<CatalogMatch> {
    const ids = suppliers.map(({ supplier }) => supplier.id);
    if (ids.length === 0) return { kind: 'unavailable', reason: 'no_suppliers' };

    const departures = await this.db
      .select({
        supplierId: supplierDepartures.supplierId,
        externalId: supplierDepartures.externalId,
        name: supplierDepartures.name,
        latinName: supplierDepartures.latinName,
      })
      .from(supplierDepartures)
      .where(and(inArray(supplierDepartures.supplierId, ids), sql`${supplierDepartures.active}`));
    if (departures.length === 0) return { kind: 'unavailable', reason: 'no_catalog' };
    const departure = normalizeName(query.departure);
    const fromHere = departures.filter((row) => isNamed(row, departure));
    if (fromHere.length === 0) return unknown('departure', [query.departure], departures, ids);

    // The countries sold from the departure city: active routes to active countries.
    const routes = await this.db
      .select({
        supplierId: supplierRoutes.supplierId,
        departureId: supplierRoutes.departureExternalId,
        externalId: supplierCountries.externalId,
        name: supplierCountries.name,
        latinName: supplierCountries.latinName,
      })
      .from(supplierRoutes)
      .innerJoin(
        supplierCountries,
        and(
          eq(supplierCountries.supplierId, supplierRoutes.supplierId),
          eq(supplierCountries.externalId, supplierRoutes.countryExternalId),
          sql`${supplierCountries.active}`,
        ),
      )
      .where(
        and(
          inArray(supplierRoutes.supplierId, [...new Set(fromHere.map((row) => row.supplierId))]),
          inArray(supplierRoutes.departureExternalId, [
            ...new Set(fromHere.map((row) => row.externalId)),
          ]),
          sql`${supplierRoutes.active}`,
        ),
      );
    const sold = routes.filter((route) =>
      fromHere.some(
        (row) => row.supplierId === route.supplierId && row.externalId === route.departureId,
      ),
    );
    const country = normalizeName(query.country);
    // The name as written; else as spelled loosely (only the suppliers switched on are here).
    const named = sold.some((row) => isNamed(row, country))
      ? (row: NamedRow) => isNamed(row, country)
      : (row: NamedRow) => isLooselyNamed(row, looseName(query.country));
    const plans: SupplierPlan[] = [];
    const unsold: SearchableSupplier[] = [];
    for (const searchable of suppliers) {
      const [route] = sold
        .filter((row) => row.supplierId === searchable.supplier.id && named(row))
        .sort(
          (one, other) =>
            compareIds(one.departureId, other.departureId) ||
            compareIds(one.externalId, other.externalId),
        );
      if (route === undefined) {
        unsold.push(searchable);
        continue;
      }
      plans.push({
        ...searchable,
        departureId: route.departureId,
        countryId: route.externalId,
        resortIds: [],
        mealIds: [],
        starGroupIds: [],
      });
    }
    if (plans.length === 0) return unknown('country', [query.country], sold, ids);

    const resorts = await this.#resorts(query, plans);
    if (resorts) return resorts;
    const meals = await this.#meals(query, plans);
    if (meals) return meals;
    await this.#starGroups(query, plans);
    return { kind: 'matched', plans, unsold };
  }

  /**
   * The departure cities a supplier switched on sells `country` from (stage 9, part 3: the AI
   * searches from another city when the customer's does not sell it): active cities, routes and
   * countries; the name as written or spelled loosely; each city once, as distinctNames writes it.
   */
  async departuresTo(country: string, suppliers: readonly SearchableSupplier[]): Promise<string[]> {
    const ids = suppliers.map(({ supplier }) => supplier.id);
    if (ids.length === 0) return [];
    const rows = await this.db
      .select({
        supplierId: supplierDepartures.supplierId,
        externalId: supplierDepartures.externalId,
        name: supplierDepartures.name,
        latinName: supplierDepartures.latinName,
        countryName: supplierCountries.name,
        countryLatinName: supplierCountries.latinName,
      })
      .from(supplierRoutes)
      .innerJoin(
        supplierDepartures,
        and(
          eq(supplierDepartures.supplierId, supplierRoutes.supplierId),
          eq(supplierDepartures.externalId, supplierRoutes.departureExternalId),
          sql`${supplierDepartures.active}`,
        ),
      )
      .innerJoin(
        supplierCountries,
        and(
          eq(supplierCountries.supplierId, supplierRoutes.supplierId),
          eq(supplierCountries.externalId, supplierRoutes.countryExternalId),
          sql`${supplierCountries.active}`,
        ),
      )
      .where(and(inArray(supplierRoutes.supplierId, ids), sql`${supplierRoutes.active}`));
    const wanted = looseName(country);
    const selling = rows.filter((row) =>
      isLooselyNamed(
        {
          supplierId: row.supplierId,
          externalId: row.externalId,
          name: row.countryName,
          latinName: row.countryLatinName,
        },
        wanted,
      ),
    );
    return distinctNames(selling, ids);
  }

  /**
   * The countries a place is in (stage 10, part 7: the AI's model passes «Хайнань» as the country):
   * none when `place` is the name of a switched-on country of the catalogs, as written or spelled
   * loosely; else the countries whose switched-on towns, or the regions of them, it names
   * (namesPlaceStrictly, word for word: «Хайнань» is Kompas's region «о. Хайнань»). Each country once, as distinctNames
   * writes it. Several names (stage 10, part 12: the place said and the suppliers' names of it,
   * placesSaid) — any of them.
   */
  async countriesOfPlace(
    place: string | readonly string[],
    suppliers: readonly SearchableSupplier[],
  ): Promise<string[]> {
    const ids = suppliers.map(({ supplier }) => supplier.id);
    const places = (typeof place === 'string' ? [place] : place).filter((one) => one.trim() !== '');
    if (ids.length === 0 || places.length === 0) return [];
    const [countries, towns] = await Promise.all([
      this.db
        .select({
          supplierId: supplierCountries.supplierId,
          externalId: supplierCountries.externalId,
          name: supplierCountries.name,
          latinName: supplierCountries.latinName,
        })
        .from(supplierCountries)
        .where(and(inArray(supplierCountries.supplierId, ids), sql`${supplierCountries.active}`)),
      this.db
        .select({
          supplierId: supplierResorts.supplierId,
          countryId: supplierResorts.countryExternalId,
          name: supplierResorts.name,
          latinName: supplierResorts.latinName,
          regionName: supplierResorts.regionName,
          regionLatinName: supplierResorts.regionLatinName,
        })
        .from(supplierResorts)
        .where(and(inArray(supplierResorts.supplierId, ids), sql`${supplierResorts.active}`)),
    ]);
    const wanted = places.map(looseName);
    if (countries.some((row) => wanted.some((one) => isLooselyNamed(row, one)))) return [];
    const placed = new Set(
      towns
        .filter((town) => {
          const names = [town.name, town.latinName, town.regionName, town.regionLatinName].filter(
            (name) => name !== null,
          );
          return places.some((one) => namesPlaceStrictly(one, names));
        })
        .map((town) => resortKey(town.supplierId, town.countryId)),
    );
    return distinctNames(
      countries.filter((row) => placed.has(resortKey(row.supplierId, row.externalId))),
      ids,
    );
  }

  /**
   * The resorts of `plans`' countries that `place` names (stage 10, part 9: the direction of an
   * empty search; namesPlaceStrictly of a town or its region), as each supplier's ids; a supplier
   * with none has no entry. Several names (stage 10, part 12: placesSaid) — any of them.
   */
  async resortsOfPlace(
    place: string | readonly string[],
    plans: readonly SupplierPlan[],
  ): Promise<Map<string, string[]>> {
    const found = new Map<string, string[]>();
    const places = (typeof place === 'string' ? [place] : place).filter((one) => one.trim() !== '');
    if (plans.length === 0 || places.length === 0) return found;
    const rows = await this.db
      .select({
        supplierId: supplierResorts.supplierId,
        countryId: supplierResorts.countryExternalId,
        externalId: supplierResorts.externalId,
        name: supplierResorts.name,
        latinName: supplierResorts.latinName,
        regionName: supplierResorts.regionName,
        regionLatinName: supplierResorts.regionLatinName,
      })
      .from(supplierResorts)
      .where(
        and(
          or(
            ...plans.map((plan) =>
              and(
                eq(supplierResorts.supplierId, plan.supplier.id),
                eq(supplierResorts.countryExternalId, plan.countryId),
              ),
            ),
          ),
          sql`${supplierResorts.active}`,
        ),
      );
    const countries = new Map(plans.map((plan) => [plan.supplier.id, plan.countryId]));
    for (const row of rows) {
      if (countries.get(row.supplierId) !== row.countryId) continue;
      const names = [row.name, row.latinName, row.regionName, row.regionLatinName].filter(
        (name) => name !== null,
      );
      if (!places.some((one) => namesPlaceStrictly(one, names))) continue;
      found.set(row.supplierId, [...(found.get(row.supplierId) ?? []), row.externalId]);
    }
    return found;
  }

  /**
   * The towns of the direction `place` the AI's search asks a supplier for (stage 10, part 34a):
   * resortsOfPlace of a supplier whose towns of the country have regions — without them the name
   * of an island («Пхукет») is its town of the name, not the direction; a supplier with none of
   * them, or without regions, has no entry and is asked for the whole country.
   */
  async directionResorts(
    place: string | readonly string[],
    plans: readonly SupplierPlan[],
  ): Promise<Map<string, string[]>> {
    const found = await this.resortsOfPlace(place, plans);
    if (found.size === 0) return found;
    const regioned = await this.db
      .selectDistinct({ supplierId: supplierResorts.supplierId })
      .from(supplierResorts)
      .where(
        and(
          or(
            ...plans
              .filter((plan) => found.has(plan.supplier.id))
              .map((plan) =>
                and(
                  eq(supplierResorts.supplierId, plan.supplier.id),
                  eq(supplierResorts.countryExternalId, plan.countryId),
                ),
              ),
          ),
          isNotNull(supplierResorts.regionName),
          sql`${supplierResorts.active}`,
        ),
      );
    const kept = new Set(regioned.map((row) => row.supplierId));
    return new Map([...found].filter(([supplierId]) => kept.has(supplierId)));
  }

  /**
   * The regions of resorts in their suppliers' catalogs (stage 10, part 3: the directions of the
   * AI's search), by resortKey; a resort without one — the supplier gives none, or the catalog has
   * not been synced since migration 0054 — is not in the map.
   */
  async resortRegions(
    resorts: readonly { supplierId: string; externalId: string }[],
  ): Promise<Map<string, ResortRegion>> {
    const regions = new Map<string, ResortRegion>();
    if (resorts.length === 0) return regions;
    const rows = await this.db
      .select({
        supplierId: supplierResorts.supplierId,
        externalId: supplierResorts.externalId,
        name: supplierResorts.regionName,
        latinName: supplierResorts.regionLatinName,
      })
      .from(supplierResorts)
      .where(
        and(
          inArray(supplierResorts.supplierId, [...new Set(resorts.map((one) => one.supplierId))]),
          inArray(supplierResorts.externalId, [...new Set(resorts.map((one) => one.externalId))]),
          isNotNull(supplierResorts.regionName),
        ),
      );
    for (const row of rows) {
      if (row.name === null) continue;
      regions.set(resortKey(row.supplierId, row.externalId), {
        name: row.name,
        latinName: row.latinName,
      });
    }
    return regions;
  }

  /**
   * The night's calendar of the departures of the direction of each of `plans` (stage 10, part 33:
   * `destination_calendar` by the supplier, the departure city and the country of the plan), by the
   * supplier's id: the days of departure of any tour with those on a block of seats, and when it
   * was read. A direction never read is not in the map.
   */
  async departureCalendars(
    plans: readonly Pick<SupplierPlan, 'supplier' | 'departureId' | 'countryId'>[],
  ): Promise<Map<string, DepartureCalendar>> {
    const calendars = new Map<string, DepartureCalendar>();
    if (plans.length === 0) return calendars;
    const rows = await this.db
      .select({
        supplierId: destinationCalendar.supplierId,
        dates: destinationCalendar.dates,
        blockDates: destinationCalendar.blockDates,
        tours: destinationCalendar.tours,
        checkedAt: destinationCalendar.checkedAt,
      })
      .from(destinationCalendar)
      .where(
        or(
          ...plans.map((plan) =>
            and(
              eq(destinationCalendar.supplierId, plan.supplier.id),
              eq(destinationCalendar.departureExternalId, plan.departureId),
              eq(destinationCalendar.countryExternalId, plan.countryId),
            ),
          ),
        ),
      );
    for (const row of rows) {
      calendars.set(row.supplierId, {
        dates: [...row.dates, ...row.blockDates],
        checkedAt: row.checkedAt,
        // The days of the charters and the tours (stage 10, part 34b).
        blockDates: row.blockDates,
        tours: row.tours,
      });
    }
    return calendars;
  }

  /** The resorts asked for as each supplier's ids; an unknown one is the answer. */
  async #resorts(query: SearchQuery, plans: SupplierPlan[]): Promise<SearchUnknown | undefined> {
    if (query.resorts.length === 0) return undefined;
    const rows = await this.db
      .select({
        supplierId: supplierResorts.supplierId,
        externalId: supplierResorts.externalId,
        name: supplierResorts.name,
        latinName: supplierResorts.latinName,
      })
      .from(supplierResorts)
      .where(
        and(
          or(
            ...plans.map((plan) =>
              and(
                eq(supplierResorts.supplierId, plan.supplier.id),
                eq(supplierResorts.countryExternalId, plan.countryId),
              ),
            ),
          ),
          sql`${supplierResorts.active}`,
        ),
      );
    return this.#assign(query.resorts, rows, plans, 'resorts', (plan, ids) => {
      plan.resortIds = ids;
    });
  }

  /**
   * The meal groups of each supplier of `plans` whose class is one of `classes` (stage 10, part 15:
   * the near dates of a list of the agency's meal rule), by the supplier's id; a supplier with none
   * of them is not in it.
   */
  async mealIdsOfClasses(
    classes: readonly MealClass[],
    plans: readonly SupplierPlan[],
  ): Promise<Map<string, string[]>> {
    const ids = new Map<string, string[]>();
    if (plans.length === 0 || classes.length === 0) return ids;
    const rows = await this.db
      .select({
        supplierId: supplierMeals.supplierId,
        externalId: supplierMeals.externalId,
        name: supplierMeals.name,
        latinName: supplierMeals.latinName,
      })
      .from(supplierMeals)
      .where(
        and(
          inArray(
            supplierMeals.supplierId,
            plans.map((plan) => plan.supplier.id),
          ),
          sql`${supplierMeals.active}`,
        ),
      );
    for (const row of rows) {
      const kind = mealClassOf(row.name, row.latinName);
      if (kind === null || !classes.includes(kind)) continue;
      ids.set(row.supplierId, [...(ids.get(row.supplierId) ?? []), row.externalId]);
    }
    for (const [supplier, list] of ids) ids.set(supplier, [...new Set(list)].sort(compareIds));
    return ids;
  }

  /**
   * The meal groups of each supplier of `plans` that are not without a meal (stage 10, part 42:
   * mealClassOf not `room_only`; a group of no class — «по программе» — kept), by the supplier's
   * id; a supplier without a group of no meal is not in it (nothing to leave out).
   */
  async mealIdsWithMeal(plans: readonly SupplierPlan[]): Promise<Map<string, string[]>> {
    const ids = new Map<string, string[]>();
    if (plans.length === 0) return ids;
    const rows = await this.db
      .select({
        supplierId: supplierMeals.supplierId,
        externalId: supplierMeals.externalId,
        name: supplierMeals.name,
        latinName: supplierMeals.latinName,
      })
      .from(supplierMeals)
      .where(
        and(
          inArray(
            supplierMeals.supplierId,
            plans.map((plan) => plan.supplier.id),
          ),
          sql`${supplierMeals.active}`,
        ),
      );
    const withRoomOnly = new Set<string>();
    for (const row of rows) {
      if (mealClassOf(row.name, row.latinName) === 'room_only') {
        withRoomOnly.add(row.supplierId);
        continue;
      }
      ids.set(row.supplierId, [...(ids.get(row.supplierId) ?? []), row.externalId]);
    }
    for (const supplier of [...ids.keys()]) if (!withRoomOnly.has(supplier)) ids.delete(supplier);
    for (const [supplier, list] of ids) ids.set(supplier, [...new Set(list)].sort(compareIds));
    return ids;
  }

  /** The meal groups asked for as each supplier's ids; an unknown one is the answer. */
  async #meals(query: SearchQuery, plans: SupplierPlan[]): Promise<SearchUnknown | undefined> {
    if (query.meals.length === 0) return undefined;
    const rows = await this.db
      .select({
        supplierId: supplierMeals.supplierId,
        externalId: supplierMeals.externalId,
        name: supplierMeals.name,
        latinName: supplierMeals.latinName,
      })
      .from(supplierMeals)
      .where(
        and(
          inArray(
            supplierMeals.supplierId,
            plans.map((plan) => plan.supplier.id),
          ),
          sql`${supplierMeals.active}`,
        ),
      );
    return this.#assign(query.meals, rows, plans, 'meals', (plan, ids) => {
      plan.mealIds = ids;
    });
  }

  /**
   * Gives each plan the ids of the names it knows; a plan that knows none of them is not asked
   * (`skipReason`). A name no plan knows is the answer, listing every name of the rows.
   */
  #assign(
    names: readonly string[],
    rows: readonly NamedRow[],
    plans: SupplierPlan[],
    field: 'resorts' | 'meals',
    set: (plan: SupplierPlan, ids: string[]) => void,
  ): SearchUnknown | undefined {
    const wanted = names.map(normalizeName);
    // A resort no row names so, by its key in Latin (stage 10, part 42: placeKey): the rows of it.
    const keys = names.map((name, at) =>
      field === 'resorts' && !rows.some((row) => isNamed(row, wanted[at]!)) ? placeKey(name) : null,
    );
    const fits = (row: NamedRow, at: number): boolean => {
      const key = keys[at];
      return (
        isNamed(row, wanted[at]!) ||
        (key !== null && key !== undefined && rowKeys(row).includes(key))
      );
    };
    const missing = names.filter((_, index) => !rows.some((row) => fits(row, index)));
    if (missing.length > 0) {
      return unknown(
        field,
        missing,
        rows,
        plans.map((plan) => plan.supplier.id),
      );
    }
    for (const plan of plans) {
      const ids = rows
        .filter(
          (row) => row.supplierId === plan.supplier.id && names.some((_, at) => fits(row, at)),
        )
        .map((row) => row.externalId);
      const unique = [...new Set(ids)].sort(compareIds);
      set(plan, unique);
      if (unique.length === 0) plan.skipReason ??= field;
    }
    return undefined;
  }

  /**
   * The category groups (`STARS`) of the stars asked for, per supplier: the groups of the active
   * hotels of the country whose category has those stars. A group can hold other categories too
   * (`4*+5*`), so the offers are checked by their stars after the answer anyway.
   */
  async #starGroups(query: SearchQuery, plans: SupplierPlan[]): Promise<void> {
    if (query.stars.length === 0) return;
    for (const plan of plans) {
      if (plan.skipReason !== undefined) continue;
      const rows = await this.db
        .selectDistinct({
          groupKey: sql<string>`unnest(${supplierHotels.starGroupKeys})`,
          stars: supplierHotels.stars,
        })
        .from(supplierHotels)
        .where(
          and(
            eq(supplierHotels.supplierId, plan.supplier.id),
            eq(supplierHotels.countryExternalId, plan.countryId),
            sql`${supplierHotels.active}`,
          ),
        );
      const groups = rows
        .filter((row) => {
          const stars = starsOf(row.stars ?? undefined);
          return stars !== null && query.stars.includes(stars);
        })
        .map((row) => row.groupKey);
      plan.starGroupIds = [...new Set(groups)].sort(compareIds);
    }
  }
}

/** SAMO ids are numbers written as text: `7` before `16`; other ids by their text. */
function compareIds(one: string, other: string): number {
  if (/^\d+$/.test(one) && /^\d+$/.test(other) && one.length !== other.length) {
    return one.length - other.length;
  }
  return one < other ? -1 : one > other ? 1 : 0;
}
