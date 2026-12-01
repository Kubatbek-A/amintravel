import {
  normalizeName,
  type PanelHotelListItem,
  type PanelHotelListQuery,
  type PanelHotelListResponse,
  type PriorityHotelMark,
  SEARCH_PANEL_HOTEL_LIST_MAX,
  SEARCH_PANEL_SUPPLIERS_MAX,
} from '@amin/contracts';
import { Inject, Injectable } from '@nestjs/common';
import { and, asc, eq, or, sql } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import { InjectDb } from '../db/database.module.js';
import { supplierHotels, supplierResorts } from '../db/schema.js';
import { HotelMatches, hotelRefKey } from '../hotels/hotel-matches.js';
import { PriorityHotels } from '../priority-hotels/priority-hotels.js';
import type { HotelRef } from './hotel-details.js';
import { SearchOptionsService, type SupplierCountry } from './search-options.js';
import { hotelKeyOf, starsOf } from './search-results.js';

/**
 * How long the list of a direction is reused: the catalog changes once a day, the agency's list by
 * hand now and then; the form asks for it at each choice of a country and of its resorts.
 */
export const HOTEL_LIST_CACHE_MS = 5 * 60_000;
/** Directions kept at most; the oldest goes first. A list of a big country is about a megabyte. */
export const HOTEL_LIST_CACHE_ENTRIES = 20;
/** Catalog rows read for one direction at most: above the whole catalog (11 417 hotels, 2026-12). */
export const HOTEL_LIST_ROWS_MAX = 20_000;
/** Hotels whose twins one query reads at most (HotelMatches.canonicalMany, by their ids). */
const TWINS_CHUNK = 5_000;

/** The agency's hotels go first: advised first, listed, advised last; then every other one. */
const MARK_ORDER: Record<PriorityHotelMark, number> = { first: 0, listed: 1, last: 2 };
const NO_MARK = 3;
/** Names in Russian alphabetical order, the Latin ones among them as the locale sorts them. */
const BY_NAME = new Intl.Collator('ru');

/** Code-unit order: the same on every machine. */
const byCode = (one: string, other: string): number => (one < other ? -1 : one > other ? 1 : 0);

/** A row of the catalog of a hotel of the direction, with the names of its resort. */
interface HotelRow {
  supplierId: string;
  externalId: string;
  name: string;
  latinName: string | null;
  stars: string | null;
  resort: string;
  resortLatin: string | null;
}

/** A hotel of a kept list: its item and the names of its resorts (normalizeName) the filter reads. */
interface ListedHotel {
  item: PanelHotelListItem;
  resorts: ReadonlySet<string>;
}

/** A hotel of the list before the agency's marks are read. */
interface UnmarkedHotel {
  item: Omit<PanelHotelListItem, 'agency'>;
  resorts: ReadonlySet<string>;
}

/**
 * A hotel of the list from its rows at the suppliers: the row of its key first, then the suppliers
 * in their order (`rank`); the first row gives the name, the stars and the resort; every other name
 * (Latin, another supplier's) is an alias; its ids at the suppliers — SEARCH_PANEL_SUPPLIERS_MAX at
 * most, as many as a hotel the form names may have.
 */
function hotelOf(
  key: string,
  rows: readonly HotelRow[],
  rank: (row: HotelRow) => number,
): UnmarkedHotel {
  const isKey = (row: HotelRow) => hotelKeyOf(row.supplierId, row.externalId) === key;
  const ordered = [...rows].sort(
    (one, other) =>
      Number(isKey(other)) - Number(isKey(one)) ||
      rank(one) - rank(other) ||
      byCode(one.externalId, other.externalId),
  );
  const shown = ordered[0]!;
  const names = new Map<string, string>();
  for (const row of ordered) {
    for (const name of [row.name, row.latinName]) {
      const written = name?.trim() ?? '';
      const compared = normalizeName(written);
      if (compared !== '' && !names.has(compared)) names.set(compared, written);
    }
  }
  names.delete(normalizeName(shown.name));
  const stars = starsOf(shown.stars ?? undefined);
  return {
    item: {
      key,
      name: shown.name,
      stars: stars === null ? null : `${stars}*`,
      resort: shown.resort,
      aliases: [...names.values()],
      at: ordered
        .slice(0, SEARCH_PANEL_SUPPLIERS_MAX)
        .map((row) => ({ supplierId: row.supplierId, hotelExternalId: row.externalId })),
    },
    resorts: new Set(
      ordered
        .flatMap((row) => [row.resort, row.resortLatin])
        .filter((name): name is string => name !== null)
        .map(normalizeName),
    ),
  };
}

/**
 * The list of hotels of the search form (stage 10, part 50 — the owner, 2026-12-02: «должен быть
 * весь список отелей которые есть по данному направлению и плюс поиск»): the active hotels of the
 * suppliers the search would ask for the city and the country (SearchOptionsService.countriesSold:
 * a supplier with a route from the city — which of its hotels has tours from the city, the catalog
 * does not know), one row a hotel of several suppliers (its canonical key, HotelMatches — as the
 * cards of the page are grouped by `hotel_key`), the agency's hotels first (PriorityHotels.marksFor),
 * then by name. The list of a direction is kept HOTEL_LIST_CACHE_MS in this process; the resorts
 * chosen narrow the kept list: a hotel stays when any of its suppliers places it in one of them.
 */
@Injectable()
export class SearchHotelList {
  readonly #cache = new Map<string, { expires: number; hotels: Promise<ListedHotel[]> }>();

  constructor(
    @InjectDb() private readonly db: Db,
    @Inject(SearchOptionsService)
    private readonly options: Pick<SearchOptionsService, 'countriesSold'>,
    @Inject(HotelMatches) private readonly matches: Pick<HotelMatches, 'canonicalMany'>,
    @Inject(PriorityHotels) private readonly priority: Pick<PriorityHotels, 'marksFor'>,
  ) {}

  async list(
    query: PanelHotelListQuery,
    limit = SEARCH_PANEL_HOTEL_LIST_MAX,
  ): Promise<PanelHotelListResponse> {
    const { ids, sold } = await this.options.countriesSold(query.departure, query.country);
    const all = sold.length === 0 ? [] : await this.#cached(ids, sold, query.country);
    const resorts = new Set((query.resorts ?? []).map(normalizeName));
    const kept =
      resorts.size === 0
        ? all
        : all.filter((hotel) => [...hotel.resorts].some((name) => resorts.has(name)));
    return {
      hotels: kept.slice(0, limit).map((hotel) => hotel.item),
      truncated: kept.length > limit,
    };
  }

  /** The list of a direction, kept while it is fresh; a failed read is not kept. */
  #cached(
    ids: readonly string[],
    sold: readonly SupplierCountry[],
    country: string,
  ): Promise<ListedHotel[]> {
    const pairs = new Map(sold.map((one) => [`${one.supplierId}:${one.countryId}`, one]));
    const key = JSON.stringify([ids, [...pairs.keys()].sort(), normalizeName(country)]);
    const now = Date.now();
    const cached = this.#cache.get(key);
    if (cached !== undefined && cached.expires > now) return cached.hotels;
    const hotels = this.#read(ids, [...pairs.values()], country);
    this.#cache.delete(key);
    this.#cache.set(key, { expires: now + HOTEL_LIST_CACHE_MS, hotels });
    for (const [oldest] of this.#cache) {
      if (this.#cache.size <= HOTEL_LIST_CACHE_ENTRIES) break;
      this.#cache.delete(oldest);
    }
    hotels.catch(() => {
      if (this.#cache.get(key)?.hotels === hotels) this.#cache.delete(key);
    });
    return hotels;
  }

  /** The hotels of the suppliers' countries `sold`: grouped, marked and in order. */
  async #read(
    ids: readonly string[],
    sold: readonly SupplierCountry[],
    country: string,
  ): Promise<ListedHotel[]> {
    const rows: HotelRow[] = await this.db
      .select({
        supplierId: supplierHotels.supplierId,
        externalId: supplierHotels.externalId,
        name: supplierHotels.name,
        latinName: supplierHotels.latinName,
        stars: supplierHotels.stars,
        resort: supplierResorts.name,
        resortLatin: supplierResorts.latinName,
      })
      .from(supplierHotels)
      .innerJoin(
        supplierResorts,
        and(
          eq(supplierResorts.supplierId, supplierHotels.supplierId),
          eq(supplierResorts.externalId, supplierHotels.resortExternalId),
        ),
      )
      .where(
        and(
          or(
            ...sold.map((one) =>
              and(
                eq(supplierHotels.supplierId, one.supplierId),
                eq(supplierHotels.countryExternalId, one.countryId),
              ),
            ),
          ),
          sql`${supplierHotels.active}`,
        ),
      )
      .orderBy(asc(supplierHotels.supplierId), asc(supplierHotels.externalId))
      .limit(HOTEL_LIST_ROWS_MAX);
    const twins = await this.#twins(rows);
    const groups = new Map<string, HotelRow[]>();
    for (const row of rows) {
      const own: HotelRef = { supplierId: row.supplierId, hotelExternalId: row.externalId };
      const twin = twins.get(hotelRefKey(own)) ?? own;
      const key = hotelKeyOf(twin.supplierId, twin.hotelExternalId);
      const group = groups.get(key);
      if (group === undefined) groups.set(key, [row]);
      else group.push(row);
    }
    const rank = (row: HotelRow): number => {
      const at = ids.indexOf(row.supplierId);
      return at === -1 ? ids.length : at;
    };
    const hotels = [...groups].map(([key, group]) => hotelOf(key, group, rank));
    const marks = await this.priority.marksFor(
      country,
      hotels.flatMap(({ item }) =>
        [item.name, ...item.aliases].map((name) => ({ key: item.key, name })),
      ),
    );
    const orderOf = (hotel: PanelHotelListItem): number =>
      hotel.agency === null ? NO_MARK : MARK_ORDER[hotel.agency];
    return hotels
      .map(({ item, resorts }) => ({
        item: { ...item, agency: marks.get(item.key)?.mark ?? null },
        resorts,
      }))
      .sort(
        (one, other) =>
          orderOf(one.item) - orderOf(other.item) ||
          BY_NAME.compare(one.item.name, other.item.name) ||
          byCode(one.item.key, other.item.key),
      );
  }

  /** The twins of the hotels of the rows (HotelMatches.canonicalMany), TWINS_CHUNK hotels a query. */
  async #twins(rows: readonly HotelRow[]): Promise<Map<string, HotelRef>> {
    const twins = new Map<string, HotelRef>();
    for (let from = 0; from < rows.length; from += TWINS_CHUNK) {
      const found = await this.matches.canonicalMany(
        rows
          .slice(from, from + TWINS_CHUNK)
          .map((row) => ({ supplierId: row.supplierId, hotelExternalId: row.externalId })),
      );
      for (const [ref, twin] of found) twins.set(ref, twin);
    }
    return twins;
  }
}
