import { Inject, Injectable } from '@nestjs/common';
import { and, eq, inArray, sql } from 'drizzle-orm';
import { InjectPinoLogger } from 'nestjs-pino';
import type { Db } from '../db/client.js';
import { InjectDb } from '../db/database.module.js';
import { hotelMatches, supplierCountries, supplierHotels, supplierResorts } from '../db/schema.js';
import type { HotelRef } from '../search/hotel-details.js';
import { SuppliersService } from '../suppliers/suppliers.service.js';
import { type CatalogHotel, matchHotels } from './hotel-matching.js';

/**
 * The supplier whose site has the pages of the hotels (kompastour.com): the descriptions come
 * from it, the hotels of the other suppliers are matched with its hotels, and a pair stands under
 * its hotel (stage 6, part 5c).
 */
export const HOTEL_PAGES_SUPPLIER = 'kompas';

/** Pairs written per INSERT. */
const MATCH_WRITE_BATCH = 1_000;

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
}

/**
 * The pairs of hotels across the suppliers (`hotel_matches`): the daily matching over the catalogs
 * (`run`, the job `hotel.sync`), and the canonical hotel of a reading — the twin at the supplier
 * with the pages for a paired hotel, the hotel itself for any other (`canonical`,
 * `canonicalMany`). A pair is written once and never revised by the code.
 */
@Injectable()
export class HotelMatches {
  constructor(
    @InjectDb() private readonly db: Db,
    @Inject(SuppliersService) private readonly suppliers: Pick<SuppliersService, 'list'>,
    @InjectPinoLogger(HotelMatches.name) private readonly logger: HotelMatchesLogger,
  ) {}

  /** The hotel that stands for `hotel`: its twin, or itself. */
  async canonical(hotel: HotelRef): Promise<HotelRef> {
    const found = await this.canonicalMany([hotel]);
    return found.get(hotelRefKey(hotel)) ?? hotel;
  }

  /**
   * The twins of those of `hotels` that have one, by `hotelRefKey`; a hotel without a pair is not
   * in the map. One query by the unique index (the ids, then the suppliers in memory).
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
   * Matches the active hotels of every supplier but the one with the pages that have no pair yet
   * with the active hotels of that supplier, and writes the pairs. Counts only in the log.
   */
  async run(): Promise<HotelMatchRun> {
    const result: HotelMatchRun = {
      considered: 0,
      matched: 0,
      ambiguous: 0,
      unmatched: 0,
      countriesWithoutTwin: 0,
    };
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
    const paired = new Set(
      (
        await this.db
          .select({ supplierId: hotelMatches.supplierId, externalId: hotelMatches.externalId })
          .from(hotelMatches)
          .where(
            inArray(
              hotelMatches.supplierId,
              others.map((supplier) => supplier.id),
            ),
          )
      ).map((row) => `${row.supplierId}:${row.externalId}`),
    );
    const fresh = hotels.filter((hotel) => !paired.has(`${hotel.supplierId}:${hotel.externalId}`));
    result.considered = fresh.length;
    const outcome = matchHotels(fresh, twins);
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
    this.logger.info({ ...result, twins: twins.length }, 'hotels matched');
    return result;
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
