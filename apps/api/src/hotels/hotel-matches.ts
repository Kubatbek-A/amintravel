import { Inject, Injectable } from '@nestjs/common';
import { and, eq, inArray, sql } from 'drizzle-orm';
import { InjectPinoLogger } from 'nestjs-pino';
import type { Db } from '../db/client.js';
import { InjectDb } from '../db/database.module.js';
import {
  hotelLinks,
  hotelMatches,
  supplierCountries,
  supplierHotels,
  supplierResorts,
} from '../db/schema.js';
import type { HotelRef } from '../search/hotel-details.js';
import { SuppliersService } from '../suppliers/suppliers.service.js';
import {
  type CatalogHotel,
  type CopyGroup,
  groupCopies,
  type HotelPair,
  matchHotels,
  MatchingKnowledge,
} from './hotel-matching.js';

/**
 * The supplier whose site has the pages of the hotels (kompastour.com): the descriptions come
 * from it, the hotels of the other suppliers are matched with its hotels, and a pair stands under
 * its hotel (stage 6, part 5c).
 */
export const HOTEL_PAGES_SUPPLIER = 'kompas';

/** Rows written per statement. */
const MATCH_WRITE_BATCH = 1_000;

/**
 * What makes a copy the representative of its group (part 5f): the page at Kompas (the
 * descriptions and the photos are read from it), a link at Booking.com found or set, the
 * coordinates. Ties go to the smaller id.
 */
export const COPY_WEIGHT_PAGE = 4;
export const COPY_WEIGHT_BOOKING = 2;
export const COPY_WEIGHT_PLACE = 1;

/** The key of a hotel as readings share it: `<supplier_id>:<external_id>`. */
export const hotelRefKey = (hotel: HotelRef): string =>
  `${hotel.supplierId}:${hotel.hotelExternalId}`;

/** Where the service writes its lines. PinoLogger fits it. */
export interface HotelMatchesLogger {
  info(fields: Record<string, unknown>, message: string): void;
  warn(fields: Record<string, unknown>, message: string): void;
}

/** What one run of the matching did, in numbers (the job's output and its log line). */
export interface HotelMatchRun {
  /** Hotels of the other suppliers considered (active, without a pair yet). */
  considered: number;
  matched: number;
  ambiguous: number;
  unmatched: number;
  countriesWithoutTwin: number;
  /** Groups of copies of one hotel at the supplier with the pages, and the copies in them (part 5f). */
  copyGroups: number;
  copies: number;
  /** Pairs of earlier runs moved from a copy to its representative. */
  repointed: number;
  /** What the pairs so far taught: place words over the countries, areas of two resorts or more. */
  placeWords: number;
  areas: number;
}

export const NO_MATCH_RUN: Readonly<HotelMatchRun> = {
  considered: 0,
  matched: 0,
  ambiguous: 0,
  unmatched: 0,
  countriesWithoutTwin: 0,
  copyGroups: 0,
  copies: 0,
  repointed: 0,
  placeWords: 0,
  areas: 0,
};

/**
 * The pairs of hotels across the suppliers (`hotel_matches`): the daily matching over the catalogs
 * (`run`, the job `hotel.sync`), and the canonical hotel of a reading — the twin at the supplier
 * with the pages for a paired hotel, the representative for a copy of a hotel at that supplier,
 * the hotel itself for any other (`canonical`, `canonicalMany`). A pair across the suppliers is
 * written once and never revised by the code; the copies and the twin side of a pair follow the
 * representative of their group every run (part 5f).
 */
@Injectable()
export class HotelMatches {
  constructor(
    @InjectDb() private readonly db: Db,
    @Inject(SuppliersService) private readonly suppliers: Pick<SuppliersService, 'list'>,
    @InjectPinoLogger(HotelMatches.name) private readonly logger: HotelMatchesLogger,
  ) {}

  /** The hotel that stands for `hotel`: its twin or its representative, or itself. */
  async canonical(hotel: HotelRef): Promise<HotelRef> {
    const found = await this.canonicalMany([hotel]);
    return found.get(hotelRefKey(hotel)) ?? hotel;
  }

  /**
   * The twins of those of `hotels` that have one, by `hotelRefKey` — the representative for a
   * copy; a hotel without a pair is not in the map. One query by the unique index (the ids, then
   * the suppliers in memory). No chains: a representative has no row of its own.
   */
  async canonicalMany(hotels: readonly HotelRef[]): Promise<Map<string, HotelRef>> {
    const found = new Map<string, HotelRef>();
    if (hotels.length === 0) return found;
    const externalIds = [...new Set(hotels.map((hotel) => hotel.hotelExternalId))];
    const rows = await this.db
      .select({
        supplierId: hotelMatches.supplierId,
        externalId: hotelMatches.externalId,
        twinSupplierId: hotelMatches.twinSupplierId,
        twinExternalId: hotelMatches.twinExternalId,
      })
      .from(hotelMatches)
      .where(inArray(hotelMatches.externalId, externalIds));
    const wanted = new Set(hotels.map(hotelRefKey));
    for (const row of rows) {
      const key = `${row.supplierId}:${row.externalId}`;
      if (!wanted.has(key)) continue;
      found.set(key, { supplierId: row.twinSupplierId, hotelExternalId: row.twinExternalId });
    }
    return found;
  }

  /**
   * One run: the copies of a hotel at the supplier with the pages collapse to a representative
   * (the rows of the copies written under it, the pairs of earlier runs moved to it); the pairs
   * so far teach the place words and the areas; the active hotels of every other supplier that
   * have no pair yet are matched with the representatives, and the pairs are written. Counts
   * only in the log.
   */
  async run(): Promise<HotelMatchRun> {
    const result: HotelMatchRun = { ...NO_MATCH_RUN };
    const all = await this.suppliers.list();
    const pages = all.find((supplier) => supplier.code === HOTEL_PAGES_SUPPLIER);
    const others = all.filter((supplier) => supplier.code !== HOTEL_PAGES_SUPPLIER);
    if (pages === undefined || others.length === 0) {
      this.logger.warn(
        { suppliers: all.length },
        'hotel matching skipped: no supplier to pair with',
      );
      return result;
    }
    const twins = await this.#hotels([pages.id]);
    const hotels = await this.#hotels(others.map((supplier) => supplier.id));
    // The copies of one hotel at Kompas: one representative stands for them (part 5f).
    const weights = await this.#weights(pages.id);
    const groups = groupCopies(
      twins,
      (twin) =>
        (weights.get(twin.externalId) ?? 0) + (twin.latitude === null ? 0 : COPY_WEIGHT_PLACE),
    );
    const representativeOf = new Map<string, string>();
    for (const group of groups) {
      for (const copy of group.copies) {
        representativeOf.set(copy.externalId, group.representative.externalId);
      }
    }
    result.copyGroups = groups.length;
    result.copies = representativeOf.size;
    await this.#writeCopies(pages.id, groups);
    result.repointed = await this.#repoint(pages.id, groups);
    // The pairs so far: who has one, and what they teach.
    const rows = await this.db
      .select({
        supplierId: hotelMatches.supplierId,
        externalId: hotelMatches.externalId,
        twinSupplierId: hotelMatches.twinSupplierId,
        twinExternalId: hotelMatches.twinExternalId,
      })
      .from(hotelMatches)
      .where(
        inArray(
          hotelMatches.supplierId,
          others.map((supplier) => supplier.id),
        ),
      );
    const hotelByKey = new Map(
      hotels.map((hotel) => [`${hotel.supplierId}:${hotel.externalId}`, hotel]),
    );
    const twinById = new Map(twins.map((twin) => [twin.externalId, twin]));
    const paired = new Set<string>();
    const pairs: HotelPair[] = [];
    for (const row of rows) {
      const key = `${row.supplierId}:${row.externalId}`;
      paired.add(key);
      const hotel = hotelByKey.get(key);
      const twin =
        row.twinSupplierId === pages.id
          ? twinById.get(representativeOf.get(row.twinExternalId) ?? row.twinExternalId)
          : undefined;
      if (hotel !== undefined && twin !== undefined) pairs.push({ hotel, twin });
    }
    const knowledge = MatchingKnowledge.learn(pairs, groups, [...twins, ...hotels]);
    const learnt = knowledge.summary();
    result.placeWords = learnt.placeWords;
    result.areas = learnt.areas;
    const fresh = hotels.filter((hotel) => !paired.has(`${hotel.supplierId}:${hotel.externalId}`));
    result.considered = fresh.length;
    const representatives = twins.filter((twin) => !representativeOf.has(twin.externalId));
    const outcome = matchHotels(fresh, representatives, knowledge);
    for (let start = 0; start < outcome.matched.length; start += MATCH_WRITE_BATCH) {
      const batch = outcome.matched.slice(start, start + MATCH_WRITE_BATCH);
      await this.db
        .insert(hotelMatches)
        .values(
          batch.map(({ hotel, twin, score }) => ({
            supplierId: hotel.supplierId,
            externalId: hotel.externalId,
            twinSupplierId: twin.supplierId,
            twinExternalId: twin.externalId,
            score,
          })),
        )
        .onConflictDoNothing();
    }
    result.matched = outcome.matched.length;
    result.ambiguous = outcome.ambiguous;
    result.unmatched = outcome.unmatched;
    result.countriesWithoutTwin = outcome.countriesWithoutTwin;
    this.logger.info({ ...result, twins: representatives.length }, 'hotels matched');
    return result;
  }

  /** The weight of every hotel of `supplierId` that has links: the page, a link at Booking.com. */
  async #weights(supplierId: string): Promise<Map<string, number>> {
    const rows = await this.db
      .select({
        externalId: hotelLinks.externalId,
        pageUrl: hotelLinks.pageUrl,
        bookingStatus: hotelLinks.bookingStatus,
      })
      .from(hotelLinks)
      .where(eq(hotelLinks.supplierId, supplierId));
    return new Map(
      rows.map((row) => [
        row.externalId,
        (row.pageUrl === null ? 0 : COPY_WEIGHT_PAGE) +
          (row.bookingStatus === 'found' || row.bookingStatus === 'manual'
            ? COPY_WEIGHT_BOOKING
            : 0),
      ]),
    );
  }

  /**
   * Every copy under its representative (a row of the same supplier, score 1), the representative
   * under nothing: the rows of last night follow a representative that changed.
   */
  async #writeCopies(supplierId: string, groups: readonly CopyGroup[]): Promise<void> {
    const representatives = groups.map((group) => group.representative.externalId);
    for (let start = 0; start < representatives.length; start += MATCH_WRITE_BATCH) {
      await this.db
        .delete(hotelMatches)
        .where(
          and(
            eq(hotelMatches.supplierId, supplierId),
            inArray(
              hotelMatches.externalId,
              representatives.slice(start, start + MATCH_WRITE_BATCH),
            ),
          ),
        );
    }
    const rows = groups.flatMap((group) =>
      group.copies.map((copy) => ({
        supplierId,
        externalId: copy.externalId,
        twinSupplierId: supplierId,
        twinExternalId: group.representative.externalId,
        score: 1,
      })),
    );
    for (let start = 0; start < rows.length; start += MATCH_WRITE_BATCH) {
      await this.db
        .insert(hotelMatches)
        .values(rows.slice(start, start + MATCH_WRITE_BATCH))
        .onConflictDoUpdate({
          target: [hotelMatches.supplierId, hotelMatches.externalId],
          set: {
            twinSupplierId: sql`excluded.twin_supplier_id`,
            twinExternalId: sql`excluded.twin_external_id`,
            score: sql`excluded.score`,
          },
          setWhere: sql`${hotelMatches.twinSupplierId} <> excluded.twin_supplier_id or ${hotelMatches.twinExternalId} <> excluded.twin_external_id`,
        });
    }
  }

  /** The pairs of the other suppliers that stand under a copy: moved to its representative. */
  async #repoint(supplierId: string, groups: readonly CopyGroup[]): Promise<number> {
    const moves = groups.flatMap((group) =>
      group.copies.map((copy) => [copy.externalId, group.representative.externalId] as const),
    );
    let moved = 0;
    for (let start = 0; start < moves.length; start += MATCH_WRITE_BATCH) {
      const values = sql.join(
        moves
          .slice(start, start + MATCH_WRITE_BATCH)
          .map(([copy, representative]) => sql`(${copy}::text, ${representative}::text)`),
        sql`, `,
      );
      const result = await this.db.execute(sql`
        update ${hotelMatches} as m
        set twin_external_id = v.representative
        from (values ${values}) as v(copy, representative)
        where m.twin_supplier_id = ${supplierId}
          and m.supplier_id <> ${supplierId}
          and m.twin_external_id = v.copy
      `);
      moved += result.rowCount ?? 0;
    }
    return moved;
  }

  /** The active hotels of `supplierIds` with the names of their countries and resorts. */
  async #hotels(supplierIds: readonly string[]): Promise<CatalogHotel[]> {
    const rows = await this.db
      .select({
        supplierId: supplierHotels.supplierId,
        externalId: supplierHotels.externalId,
        name: supplierHotels.name,
        latinName: supplierHotels.latinName,
        stars: supplierHotels.stars,
        country: supplierCountries.name,
        resort: supplierResorts.name,
        latitude: supplierHotels.latitude,
        longitude: supplierHotels.longitude,
      })
      .from(supplierHotels)
      .innerJoin(
        supplierCountries,
        and(
          eq(supplierCountries.supplierId, supplierHotels.supplierId),
          eq(supplierCountries.externalId, supplierHotels.countryExternalId),
        ),
      )
      .leftJoin(
        supplierResorts,
        and(
          eq(supplierResorts.supplierId, supplierHotels.supplierId),
          eq(supplierResorts.externalId, supplierHotels.resortExternalId),
        ),
      )
      .where(
        and(inArray(supplierHotels.supplierId, [...supplierIds]), sql`${supplierHotels.active}`),
      );
    return rows;
  }
}
