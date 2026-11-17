import type { PriorityHotelMark, SearchQuery } from '@amin/contracts';
import { Injectable } from '@nestjs/common';
import { and, asc, eq, sql } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import { InjectDb } from '../db/database.module.js';
import { priorityHotels, searches, supplierCountries, supplierHotels } from '../db/schema.js';
import { looseName } from '../search/search-catalog.js';
import { agencyNote, markOf, PriorityMatcher, type PriorityRow } from './priority-match.js';

/** What the agency's list says of a hotel of a search. */
export interface PriorityHit {
  mark: PriorityHotelMark;
  adultsOnlyFrom: number | null;
  /** For the model (`agency_advice`): agencyNote. */
  note: string;
}

/** No agency's list: the tools of the AI built without it (the tests of before). */
export const NO_PRIORITY_HOTELS: Pick<PriorityHotels, 'noteFor'> = {
  noteFor: () => Promise.resolve(null),
};

/** The columns of a row the matching reads. */
const ROW = {
  id: priorityHotels.id,
  country: priorityHotels.country,
  name: priorityHotels.name,
  kind: priorityHotels.kind,
  aliases: priorityHotels.aliases,
  first: priorityHotels.first,
  last: priorityHotels.last,
  segment: priorityHotels.segment,
  adultsOnlyFrom: priorityHotels.adultsOnlyFrom,
  note: priorityHotels.note,
};

/**
 * The names a country goes by (stage 10, part 1), loosely (looseName: «Тайланд» is «Таиланд»): the
 * name given, and every name and Latin name of the active rows of the suppliers' catalogs that share
 * a name with them («Турция» and «Turkey»). `rows` — the countries of the catalogs.
 */
export function countryNames(
  country: string,
  rows: readonly { name: string; latinName: string | null }[],
): Set<string> {
  const names = new Set([looseName(country)]);
  const own = rows.map((row) =>
    [row.name, row.latinName].filter((name) => name !== null).map(looseName),
  );
  for (let grown = true; grown;) {
    grown = false;
    for (const spellings of own) {
      if (!spellings.some((name) => names.has(name))) continue;
      for (const name of spellings) {
        if (!names.has(name)) {
          names.add(name);
          grown = true;
        }
      }
    }
  }
  return names;
}

/**
 * The agency's list for the search and the tools of the AI (stage 10, part 1): the marks of the
 * hotels of a search, by the key of each hotel (`hotel_key`, or `<supplier_id>:<external_id>`), by
 * any of its names (PriorityMatcher, the switched-on rows of the country in the order of the list:
 * country, resort, name); and the note of the hotel of an offer. Read anew every time: a few
 * hundred rows.
 */
@Injectable()
export class PriorityHotels {
  constructor(@InjectDb() private readonly db: Db) {}

  /** The switched-on rows of a country, by its names in the catalogs. */
  async rowsOf(country: string): Promise<PriorityRow[]> {
    const [catalog, rows] = await Promise.all([
      this.db
        .select({ name: supplierCountries.name, latinName: supplierCountries.latinName })
        .from(supplierCountries)
        .where(sql`${supplierCountries.active}`),
      this.db
        .select(ROW)
        .from(priorityHotels)
        .where(eq(priorityHotels.active, true))
        .orderBy(
          asc(priorityHotels.country),
          sql`${priorityHotels.resort} nulls first`,
          asc(priorityHotels.name),
          asc(priorityHotels.id),
        ),
    ]);
    const names = countryNames(country, catalog);
    return rows.filter((row) => names.has(looseName(row.country)));
  }

  /**
   * The marks of the hotels of a search in `country`, by the surest match of any name of a key; a key
   * absent — not in the list.
   */
  async marksFor(
    country: string,
    hotels: readonly { key: string; name: string }[],
  ): Promise<Map<string, PriorityHit>> {
    const marks = new Map<string, PriorityHit>();
    if (hotels.length === 0) return marks;
    const rows = await this.rowsOf(country);
    if (rows.length === 0) return marks;
    const matcher = new PriorityMatcher(rows);
    // A hotel of two suppliers has two names: the surest match of either wins.
    const best = new Map<string, { row: PriorityRow; tier: number }>();
    for (const hotel of hotels) {
      const found = matcher.find(hotel.name);
      if (found === undefined) continue;
      const kept = best.get(hotel.key);
      if (kept === undefined || found.tier < kept.tier) best.set(hotel.key, found);
    }
    for (const [key, { row }] of best) {
      marks.set(key, {
        mark: markOf(row),
        adultsOnlyFrom: row.adultsOnlyFrom,
        note: agencyNote(row),
      });
    }
    return marks;
  }

  /**
   * What the agency says of the hotel of an offer (`get_offer_details`); null — nothing. By the name
   * of the offer and, given the supplier and the hotel's id, the Latin name of the catalog's row.
   */
  async noteFor(offer: {
    searchId: string;
    hotelName: string;
    supplierId?: string;
    hotelExternalId?: string;
  }): Promise<string | null> {
    const [search] = await this.db
      .select({ query: searches.query })
      .from(searches)
      .where(eq(searches.id, offer.searchId))
      .limit(1);
    if (search === undefined) return null;
    const query: SearchQuery = search.query;
    const names = [{ key: 'offer', name: offer.hotelName }];
    if (offer.supplierId !== undefined && offer.hotelExternalId !== undefined) {
      const [hotel] = await this.db
        .select({ latinName: supplierHotels.latinName })
        .from(supplierHotels)
        .where(
          and(
            eq(supplierHotels.supplierId, offer.supplierId),
            eq(supplierHotels.externalId, offer.hotelExternalId),
          ),
        )
        .limit(1);
      if (hotel?.latinName != null) names.push({ key: 'offer', name: hotel.latinName });
    }
    const marks = await this.marksFor(query.country, names);
    return marks.get('offer')?.note ?? null;
  }
}
