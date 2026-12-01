import type { SearchOptionsQuery, SearchOptionsResponse } from '@amin/contracts';
import { Injectable } from '@nestjs/common';
import { and, eq, inArray, or, sql } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import { InjectDb } from '../db/database.module.js';
import {
  supplierCountries,
  supplierDepartures,
  supplierHotels,
  supplierMeals,
  supplierResorts,
  supplierRoutes,
} from '../db/schema.js';
import { SuppliersService } from '../suppliers/suppliers.service.js';
import { distinctNames } from './search-names.js';
import { normalizeName } from './search-plan.js';
import { starsOf } from './search-results.js';

/**
 * How long the lists of one form state are reused: the catalog changes once a day, and a form
 * asks for them at every choice of a city or a country. A supplier switched on or off changes the
 * key (the searchable suppliers are part of it), so it shows at once.
 */
export const SEARCH_OPTIONS_CACHE_MS = 60_000;
/** Form states kept at most; the oldest goes first. Cities × countries: a few hundred at most. */
export const SEARCH_OPTIONS_CACHE_ENTRIES = 500;
/**
 * Catalog rows read for one list at most. Far above any real list (departure cities and meal
 * groups are dozens, the resorts of a country hundreds), it only bounds a broken catalog.
 */
export const SEARCH_OPTIONS_MAX_ROWS = 5_000;

/** Empty lists, new at each call: a response is cached and must share no array with another. */
const nothing = (): Omit<SearchOptionsResponse, 'unavailable'> => ({
  departures: [],
  countries: [],
  resorts: [],
  meals: [],
  stars: [],
  suppliers: [],
});

/** A catalog row with its names and the supplier it belongs to. */
interface NamedRow {
  supplierId: string;
  externalId: string;
  name: string;
  latinName: string | null;
}

const isNamed = (row: NamedRow, name: string): boolean =>
  normalizeName(row.name) === name ||
  (row.latinName !== null && normalizeName(row.latinName) === name);

/** A supplier's country: the pair the resorts and hotels of the country are read by. */
export interface SupplierCountry {
  supplierId: string;
  countryId: string;
}

/**
 * The lists of the search form (`GET /api/search/options`), from the catalogs of the suppliers the
 * search would ask (SuppliersService.searchable): departure cities; the countries sold from the
 * chosen city (active routes to active countries); the resorts and the stars of the active hotels
 * of the chosen country; the meal groups. Names are matched as the search matches them
 * (normalizeName, Russian or Latin) and merged across suppliers by distinctNames, so a name of the
 * lists is one the search understands. Every read is by an index of the catalog, of active rows by
 * the condition `active` written out, and bounded (SEARCH_OPTIONS_MAX_ROWS); the lists of a form
 * state are kept SEARCH_OPTIONS_CACHE_MS in this process.
 */
@Injectable()
export class SearchOptionsService {
  readonly #cache = new Map<string, { expires: number; options: Promise<SearchOptionsResponse> }>();

  constructor(
    @InjectDb() private readonly db: Db,
    private readonly suppliers: SuppliersService,
  ) {}

  async options(query: SearchOptionsQuery): Promise<SearchOptionsResponse> {
    const searchable = (await this.suppliers.searchable()).map(({ supplier }) => supplier);
    const ids = searchable.map((supplier) => supplier.id);
    const departure = query.departure === undefined ? '' : normalizeName(query.departure);
    const country = query.country === undefined ? '' : normalizeName(query.country);
    const key = JSON.stringify([ids, departure, country]);
    const now = Date.now();
    const cached = this.#cache.get(key);
    if (cached !== undefined && cached.expires > now) return cached.options;

    const options = this.#read(ids, departure, country).then((read) =>
      read.unavailable !== null
        ? read
        : { ...read, suppliers: searchable.map(({ code, name }) => ({ code, name })) },
    );
    this.#cache.delete(key);
    this.#cache.set(key, { expires: now + SEARCH_OPTIONS_CACHE_MS, options });
    for (const [oldest] of this.#cache) {
      if (this.#cache.size <= SEARCH_OPTIONS_CACHE_ENTRIES) break;
      this.#cache.delete(oldest);
    }
    // A failed read is not kept: the next request reads again.
    options.catch(() => {
      if (this.#cache.get(key)?.options === options) this.#cache.delete(key);
    });
    return options;
  }

  /** The lists for normalized names (empty: not chosen), from the catalogs of `ids`. */
  async #read(ids: string[], departure: string, country: string): Promise<SearchOptionsResponse> {
    if (ids.length === 0) return { ...nothing(), unavailable: 'no_suppliers' };
    const [departures, meals] = await Promise.all([
      this.#departures(ids),
      this.db
        .select({ supplierId: supplierMeals.supplierId, name: supplierMeals.name })
        .from(supplierMeals)
        .where(and(inArray(supplierMeals.supplierId, ids), sql`${supplierMeals.active}`))
        .limit(SEARCH_OPTIONS_MAX_ROWS),
    ]);
    if (departures.length === 0) return { ...nothing(), unavailable: 'no_catalog' };
    const options: SearchOptionsResponse = {
      ...nothing(),
      departures: distinctNames(departures, ids),
      meals: distinctNames(meals, ids),
      unavailable: null,
    };
    if (departure === '') return options;

    const sold = await this.#countriesFrom(departures.filter((row) => isNamed(row, departure)));
    options.countries = distinctNames(sold, ids);
    if (country === '') return options;

    const chosen: SupplierCountry[] = sold
      .filter((row) => isNamed(row, country))
      .map((row) => ({ supplierId: row.supplierId, countryId: row.externalId }));
    if (chosen.length === 0) return options;
    const [resorts, stars] = await Promise.all([this.#resorts(chosen), this.#stars(chosen)]);
    options.resorts = distinctNames(resorts, ids);
    options.stars = stars;
    return options;
  }

  /**
   * The suppliers' countries a city and a country of the form name (stage 10, part 50: the list of
   * hotels of the form): of the suppliers the search would ask (`ids`, in their order), those with
   * an active route from the city to the country — the suppliers the search asks for them.
   */
  async countriesSold(
    departure: string,
    country: string,
  ): Promise<{ ids: string[]; sold: SupplierCountry[] }> {
    const ids = (await this.suppliers.searchable()).map(({ supplier }) => supplier.id);
    if (ids.length === 0) return { ids, sold: [] };
    const city = normalizeName(departure);
    const named = normalizeName(country);
    const departures = await this.#departures(ids);
    const routes = await this.#countriesFrom(departures.filter((row) => isNamed(row, city)));
    return {
      ids,
      sold: routes
        .filter((row) => isNamed(row, named))
        .map((row) => ({ supplierId: row.supplierId, countryId: row.externalId })),
    };
  }

  /** The active departure cities of these suppliers. */
  async #departures(ids: string[]): Promise<NamedRow[]> {
    return this.db
      .select({
        supplierId: supplierDepartures.supplierId,
        externalId: supplierDepartures.externalId,
        name: supplierDepartures.name,
        latinName: supplierDepartures.latinName,
      })
      .from(supplierDepartures)
      .where(and(inArray(supplierDepartures.supplierId, ids), sql`${supplierDepartures.active}`))
      .limit(SEARCH_OPTIONS_MAX_ROWS);
  }

  /** The active countries of active routes from these departure cities. */
  async #countriesFrom(fromHere: readonly NamedRow[]): Promise<NamedRow[]> {
    if (fromHere.length === 0) return [];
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
      )
      .limit(SEARCH_OPTIONS_MAX_ROWS);
    // The query matches city ids across suppliers; a route counts only with its own supplier's city.
    return routes.filter((route) =>
      fromHere.some(
        (row) => row.supplierId === route.supplierId && row.externalId === route.departureId,
      ),
    );
  }

  async #resorts(chosen: readonly SupplierCountry[]) {
    return this.db
      .select({ supplierId: supplierResorts.supplierId, name: supplierResorts.name })
      .from(supplierResorts)
      .where(
        and(
          or(
            ...chosen.map((one) =>
              and(
                eq(supplierResorts.supplierId, one.supplierId),
                eq(supplierResorts.countryExternalId, one.countryId),
              ),
            ),
          ),
          sql`${supplierResorts.active}`,
        ),
      )
      .limit(SEARCH_OPTIONS_MAX_ROWS);
  }

  /** The stars (1 to 5) of the categories of the active hotels; a category without a number counts not. */
  async #stars(chosen: readonly SupplierCountry[]): Promise<number[]> {
    const rows = await this.db
      .selectDistinct({ stars: supplierHotels.stars })
      .from(supplierHotels)
      .where(
        and(
          or(
            ...chosen.map((one) =>
              and(
                eq(supplierHotels.supplierId, one.supplierId),
                eq(supplierHotels.countryExternalId, one.countryId),
              ),
            ),
          ),
          sql`${supplierHotels.active}`,
        ),
      )
      .limit(SEARCH_OPTIONS_MAX_ROWS);
    const stars = new Set<number>();
    for (const row of rows) {
      const value = starsOf(row.stars ?? undefined);
      if (value !== null) stars.add(value);
    }
    return [...stars].sort((one, other) => one - other);
  }
}
