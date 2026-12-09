import {
  HOTEL_PHOTO_KINDS,
  hotelPhotoPath,
  type PriorityHotelMark,
  type SearchQuery,
} from '@amin/contracts';
import { Injectable, Optional } from '@nestjs/common';
import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import type { AppConfig } from '../config/config.js';
import { InjectConfig } from '../config/config.module.js';
import type { Db } from '../db/client.js';
import { InjectDb } from '../db/database.module.js';
import {
  priorityHotelPhotos,
  priorityHotelRooms,
  priorityHotels,
  searches,
  supplierCountries,
  supplierHotels,
} from '../db/schema.js';
import { looseName } from '../search/search-catalog.js';
import type { KeptPhotos } from './hotel-photo-pick.js';
import { agencyNote, markOf, PriorityMatcher, type PriorityRow } from './priority-match.js';

/** What the agency's list says of a hotel of a search. */
export interface PriorityHit {
  mark: PriorityHotelMark;
  adultsOnlyFrom: number | null;
  /** The line of the beach (stage 10, part 7); null — not known. */
  beachLine: number | null;
  /** For the model (`agency_advice`): agencyNote. */
  note: string;
}

/** No agency's list: the tools of the AI built without it (the tests of before). */
export const NO_PRIORITY_HOTELS: Pick<PriorityHotels, 'noteFor'> = {
  noteFor: () => Promise.resolve(null),
};

/**
 * The hotels of the agency's list asked of a supplier in one request at most (stage 10, part 2): a
 * page of `SearchTour_PRICES` holds a hundred hotels at Kompas (the cheapest price of each,
 * `PARTITION_PRICE=32`), so they all come on the one page read; a hundred ids of five or six digits
 * make the address of the request about a kilobyte longer — far below the limits of servers (8 KB
 * and more). The owner's case of 2026-11-18: 42 ids answered at once, on one page.
 */
export const AGENCY_HOTELS_PER_REQUEST = 100;

/** A supplier of a search as the hotels of the agency's list are asked of it (stage 10, part 2). */
export interface AgencyPlan {
  supplierId: string;
  /** The supplier's id of the country. */
  countryId: string;
  /** The supplier's ids of the resorts asked; empty — every resort. */
  resortIds: readonly string[];
}

/** The place of the kind of a photo in HOTEL_PHOTO_KINDS: the order the general photos go in. */
export const kindOrder = () =>
  sql`array_position(array[${sql.join(
    HOTEL_PHOTO_KINDS.map((kind) => sql`${kind}`),
    sql`, `,
  )}]::text[], ${priorityHotelPhotos.kind})`;

/** Two texts in code-unit order: the same on every machine, whatever its locale. */
const compareText = (one: string, other: string): number =>
  one < other ? -1 : one > other ? 1 : 0;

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
  beachLine: priorityHotels.beachLine,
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
/** The offer of a list as the agency's list is asked of it. */
export interface OfferOfList {
  searchId: string;
  hotelName: string;
  supplierId?: string;
  hotelExternalId?: string;
}

@Injectable()
export class PriorityHotels {
  constructor(
    @InjectDb() private readonly db: Db,
    // The domain the channels fetch the agency's photos at (stage 10, part 61); none — the tests.
    @Optional() @InjectConfig() private readonly config?: Pick<AppConfig, 'DOMAIN'>,
  ) {}

  /** The names a country goes by in the catalogs (countryNames), loosely. */
  async namesOf(country: string): Promise<Set<string>> {
    const catalog = await this.db
      .select({ name: supplierCountries.name, latinName: supplierCountries.latinName })
      .from(supplierCountries)
      .where(sql`${supplierCountries.active}`);
    return countryNames(country, catalog);
  }

  /** The switched-on rows of a country (`all` — every row), by its names in the catalogs. */
  async rowsOf(country: string, all = false): Promise<PriorityRow[]> {
    const [names, rows] = await Promise.all([
      this.namesOf(country),
      this.db
        .select(ROW)
        .from(priorityHotels)
        .where(all ? undefined : eq(priorityHotels.active, true))
        .orderBy(
          asc(priorityHotels.country),
          sql`${priorityHotels.resort} nulls first`,
          asc(priorityHotels.name),
          asc(priorityHotels.id),
        ),
    ]);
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
        beachLine: row.beachLine,
        note: agencyNote(row),
      });
    }
    return marks;
  }

  /**
   * What the agency says of the hotel of an offer (`get_offer_details`); null — nothing. By the name
   * of the offer and, given the supplier and the hotel's id, the Latin name of the catalog's row.
   */
  async noteFor(offer: OfferOfList): Promise<string | null> {
    const row = await this.#rowFor(offer);
    return row === undefined ? null : agencyNote(row);
  }

  /**
   * The photos kept of the hotel of an offer (stage 10, part 61; part 71 — task 12, items 22–23):
   * the row of the list it matches (as noteFor) — a switched-off row too, the photos are the
   * hotel's —, its general photos not hidden in the order of their kinds (HOTEL_PHOTO_KINDS) and
   * their places, and its types of rooms in Booking's order, each with its photos not hidden;
   * hidden photos never. `channel` — the addresses the channels fetch (`https://<DOMAIN>/…`; null
   * without the domain: the customer would get nothing); else the panel's own (hotelPhotoPath).
   * Null — no row of the list, or nothing for the channels. `facts` — with the area and the cots of
   * each type of room (stage 10, part 82: the window of a tour).
   */
  async keptPhotos(
    offer: OfferOfList,
    options: { channel: boolean; facts?: boolean },
  ): Promise<KeptPhotos | null> {
    const domain = this.config?.DOMAIN;
    if (options.channel && (domain === undefined || domain === 'localhost')) return null;
    const row = await this.#rowFor(offer, true);
    if (row === undefined) return null;
    const [photos, rooms] = await Promise.all([
      this.db
        .select({
          id: priorityHotelPhotos.id,
          caption: priorityHotelPhotos.caption,
          kind: priorityHotelPhotos.kind,
          roomId: priorityHotelPhotos.roomId,
        })
        .from(priorityHotelPhotos)
        .where(and(eq(priorityHotelPhotos.hotelId, row.id), eq(priorityHotelPhotos.hidden, false)))
        .orderBy(kindOrder(), asc(priorityHotelPhotos.position), asc(priorityHotelPhotos.id)),
      this.db
        .select({
          id: priorityHotelRooms.id,
          name: priorityHotelRooms.name,
          typeName: priorityHotelRooms.typeName,
          description: priorityHotelRooms.description,
          adults: priorityHotelRooms.adults,
          children: priorityHotelRooms.children,
          guests: priorityHotelRooms.guests,
          beds: priorityHotelRooms.beds,
          extraBeds: priorityHotelRooms.extraBeds,
          area: priorityHotelRooms.area,
          cots: priorityHotelRooms.cots,
        })
        .from(priorityHotelRooms)
        .where(eq(priorityHotelRooms.hotelId, row.id))
        .orderBy(asc(priorityHotelRooms.position), asc(priorityHotelRooms.id)),
    ]);
    const urlOf = (id: string) =>
      options.channel ? `https://${domain}${hotelPhotoPath(id)}` : hotelPhotoPath(id);
    const keptOf = (photo: (typeof photos)[number]) => ({
      url: urlOf(photo.id),
      caption: photo.caption,
    });
    return {
      general: photos
        .filter((photo) => photo.roomId === null)
        .map((photo) => ({ ...keptOf(photo), kind: photo.kind })),
      rooms: rooms.map(({ id, area, cots, ...room }) => ({
        ...room,
        // The area and the cots for the window of a tour only (stage 10, part 82: `facts`).
        ...(options.facts === true ? { area, cots } : {}),
        photos: photos.filter((photo) => photo.roomId === id).map(keptOf),
      })),
    };
  }

  /**
   * The row of the list of the hotel of an offer, the surest match of its names (marksFor); none.
   * `all` — the switched-off rows too (the photos of a hotel, stage 10, part 61).
   */
  async #rowFor(offer: OfferOfList, all = false): Promise<PriorityRow | undefined> {
    const [search] = await this.db
      .select({ query: searches.query })
      .from(searches)
      .where(eq(searches.id, offer.searchId))
      .limit(1);
    if (search === undefined) return undefined;
    const query: SearchQuery = search.query;
    const names = [offer.hotelName];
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
      if (hotel?.latinName != null) names.push(hotel.latinName);
    }
    const rows = await this.rowsOf(query.country, all);
    if (rows.length === 0) return undefined;
    const matcher = new PriorityMatcher(rows);
    return names
      .flatMap((name) => {
        const found = matcher.find(name);
        return found === undefined ? [] : [found];
      })
      .sort((one, other) => one.tier - other.tier)[0]?.row;
  }

  /**
   * The hotels of the agency's list a search asks each supplier for apart (stage 10, part 2: the
   * page of a search has the cheapest hotels, the agency's are dearer), by the supplier's id: its
   * switched-on hotels of the country of the plan — of the resorts asked, when there are — whose
   * name or Latin name is a row of the list (the surest match, as marksFor), but none advised last
   * and none for adults only from an age above the youngest child's; those advised first first, then
   * the closer to the beach (stage 10, part 7: a line not known after the known ones), then by name;
   * AGENCY_HOTELS_PER_REQUEST at most. A supplier with none is not in the map.
   */
  async hotelIdsFor(
    country: string,
    plans: readonly AgencyPlan[],
    childrenAges: readonly number[] = [],
  ): Promise<Map<string, string[]>> {
    const ids = new Map<string, string[]>();
    if (plans.length === 0) return ids;
    const rows = await this.rowsOf(country);
    if (rows.length === 0) return ids;
    const matcher = new PriorityMatcher(rows);
    const youngest = childrenAges.length === 0 ? null : Math.min(...childrenAges);
    const catalogs = await Promise.all(
      plans.map((plan) =>
        this.db
          .select({
            externalId: supplierHotels.externalId,
            name: supplierHotels.name,
            latinName: supplierHotels.latinName,
          })
          .from(supplierHotels)
          .where(
            and(
              eq(supplierHotels.supplierId, plan.supplierId),
              eq(supplierHotels.countryExternalId, plan.countryId),
              sql`${supplierHotels.active}`,
              plan.resortIds.length === 0
                ? undefined
                : inArray(supplierHotels.resortExternalId, [...plan.resortIds]),
            ),
          ),
      ),
    );
    plans.forEach((plan, at) => {
      const asked: { id: string; name: string; first: boolean; line: number }[] = [];
      for (const hotel of catalogs[at]!) {
        const row = [hotel.name, hotel.latinName]
          .flatMap((name) => {
            const found = name === null ? undefined : matcher.find(name);
            return found === undefined ? [] : [found];
          })
          .sort((one, other) => one.tier - other.tier)[0]?.row;
        if (row === undefined || row.last) continue;
        if (youngest !== null && row.adultsOnlyFrom !== null && youngest < row.adultsOnlyFrom) {
          continue;
        }
        asked.push({
          id: hotel.externalId,
          name: hotel.name,
          first: row.first,
          line: row.beachLine ?? Number.MAX_SAFE_INTEGER,
        });
      }
      asked.sort(
        (one, other) =>
          Number(other.first) - Number(one.first) ||
          one.line - other.line ||
          compareText(one.name, other.name) ||
          compareText(one.id, other.id),
      );
      if (asked.length > 0) {
        ids.set(
          plan.supplierId,
          asked.slice(0, AGENCY_HOTELS_PER_REQUEST).map((one) => one.id),
        );
      }
    });
    return ids;
  }
}
