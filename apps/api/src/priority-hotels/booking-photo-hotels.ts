import { namesByCommas } from '@amin/contracts';
import { Inject, Injectable } from '@nestjs/common';
import { and, eq, gte, inArray, isNotNull, sql } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import { InjectDb } from '../db/database.module.js';
import {
  hotelLinks,
  priorityHotelPhotos,
  priorityHotelReads,
  priorityHotelRooms,
  priorityHotels,
  supplierHotels,
} from '../db/schema.js';
import { bookingRussianPage } from '../hotels/booking-url.js';
import { looseName } from '../search/search-catalog.js';
import { SettingsService } from '../settings/settings.service.js';
import { PriorityMatcher, type PriorityRow } from './priority-match.js';
import { PriorityHotels } from './priority-hotels.js';

/** A hotel whose page at Booking.com is to be read. */
export interface BookingPhotoHotel {
  /** The row of «Отели турфирмы». */
  hotelId: string;
  name: string;
  country: string;
  /** Its Russian page (bookingRussianPage). */
  pageUrl: string;
  /** When its page was last tried; null — never. */
  attemptedAt: Date | null;
}

/** A hotel not shown to a customer for this many days loses the photos of Booking.com (item 18). */
export const BOOKING_PHOTOS_KEEP_DAYS = 90;
const DAY_MS = 24 * 60 * 60 * 1000;

/** The link of a hotel at Booking.com as the matching reads it. */
export interface LinkRow {
  name: string | null;
  catalogName: string | null;
  latinName: string | null;
  country: string | null;
  url: string | null;
  status: string;
  checkedAt: Date | null;
  shownAt: Date | null;
}

/**
 * The surest row of `matcher` for any of the names of a link; a chain's row is no hotel's. Stage 10,
 * part 76: the search of the links of the list (BookingLinkHotels) reads the links the same way.
 */
export function rowOf<T extends Pick<PriorityRow, 'name' | 'kind' | 'aliases'>>(
  matcher: PriorityMatcher<T>,
  link: LinkRow,
): T | undefined {
  return [link.name, link.catalogName, link.latinName]
    .flatMap((name) => {
      const found = name === null ? undefined : matcher.find(name);
      return found === undefined ? [] : [found];
    })
    .sort((one, other) => one.tier - other.tier)[0]?.row;
}

/**
 * Which hotels of «Отели турфирмы» get their photos from their pages at Booking.com (stage 10,
 * part 69; task 12, items 7, 9, 18 — the owner, 2026-12-08): the switched-on hotels (not chains) of
 * the countries of `hotels.bookingPhotoCountries`, each with the link at Booking.com of a hotel of
 * the suppliers it matches by name within its country (PriorityMatcher, as the coverage of part 61
 * — `hotel_links` `found`, or `manual` set by a manager, which goes first), whose page was never
 * read or is due again; and which ones lose them (BookingPhotosIngest.sweep). Nothing is fetched.
 */
@Injectable()
export class BookingPhotoHotels {
  constructor(
    @InjectDb() private readonly db: Db,
    @Inject(PriorityHotels) private readonly priority: Pick<PriorityHotels, 'rowsOf' | 'namesOf'>,
    @Inject(SettingsService) private readonly settings: Pick<SettingsService, 'get'>,
  ) {}

  /**
   * The hotels to read now, `hotels.bookingPhotoNightly` at most: never read first (in the order of
   * the list), then those read longest ago; none while `hotels.bookingPhotos` is off.
   */
  async due(now: Date = new Date()): Promise<BookingPhotoHotel[]> {
    const [on, limit] = await Promise.all([
      this.settings.get('hotels.bookingPhotos'),
      this.settings.get('hotels.bookingPhotoNightly'),
    ]);
    if (!on || limit <= 0) return [];
    return (await this.#due(now)).slice(0, limit);
  }

  /**
   * How many hotels are due now, the reading on or off and whatever the limit of a night (stage
   * 10, part 70: `GET /api/hotel-photos/reading`).
   */
  async waiting(now: Date = new Date()): Promise<number> {
    return (await this.#due(now)).length;
  }

  /** Every hotel due now, in the order the nights take them. */
  async #due(now: Date): Promise<BookingPhotoHotel[]> {
    const countries = await this.settings.get('hotels.bookingPhotoCountries');
    const pages = await this.#pages(namesByCommas(countries.countries));
    if (pages.length === 0) return [];
    const reads = new Map(
      (
        await this.db
          .select({
            hotelId: priorityHotelReads.hotelId,
            attemptedAt: priorityHotelReads.attemptedAt,
            nextAt: priorityHotelReads.nextAt,
          })
          .from(priorityHotelReads)
          .where(
            inArray(
              priorityHotelReads.hotelId,
              pages.map((page) => page.hotelId),
            ),
          )
      ).map((read) => [read.hotelId, read]),
    );
    const due: BookingPhotoHotel[] = [];
    for (const page of pages) {
      const read = reads.get(page.hotelId);
      if (read !== undefined && read.nextAt > now) continue;
      due.push({ ...page, attemptedAt: read?.attemptedAt ?? null });
    }
    // A stable sort: the never read in the order of the list, then the oldest attempt first.
    due.sort(
      (one, other) =>
        (one.attemptedAt?.getTime() ?? -Infinity) - (other.attemptedAt?.getTime() ?? -Infinity),
    );
    return due;
  }

  /**
   * The hotels with photos of Booking.com that lose them (item 18): the row switched off, or its
   * country no more of `hotels.bookingPhotoCountries`, and no hotel of the suppliers it matches shown
   * to a customer or opened by a manager in BOOKING_PHOTOS_KEEP_DAYS days (`hotel_links.shown_at`).
   * A row deleted took its photos with it.
   */
  async stale(now: Date = new Date()): Promise<string[]> {
    const kept = await this.db
      .selectDistinct({
        id: priorityHotels.id,
        country: priorityHotels.country,
        name: priorityHotels.name,
        kind: priorityHotels.kind,
        aliases: priorityHotels.aliases,
        active: priorityHotels.active,
      })
      .from(priorityHotels)
      .where(
        sql`${priorityHotels.id} in (select ${priorityHotelPhotos.hotelId} from ${priorityHotelPhotos} where ${priorityHotelPhotos.source} = 'booking' union select ${priorityHotelRooms.hotelId} from ${priorityHotelRooms})`,
      );
    if (kept.length === 0) return [];
    const countries = namesByCommas(
      (await this.settings.get('hotels.bookingPhotoCountries')).countries,
    );
    const wanted = new Set<string>();
    for (const country of countries) {
      for (const name of await this.priority.namesOf(country)) wanted.add(name);
    }
    const candidates = kept.filter((row) => !row.active || !wanted.has(looseName(row.country)));
    if (candidates.length === 0) return [];
    const since = new Date(now.getTime() - BOOKING_PHOTOS_KEEP_DAYS * DAY_MS);
    const shown = (await this.#links(gte(hotelLinks.shownAt, since))).filter(
      (link) => link.country !== null,
    );
    // The candidates by the names of their countries, each country's matcher once.
    const seen = new Set<string>();
    const byCountry = new Map<string, typeof candidates>();
    for (const row of candidates) {
      const country = looseName(row.country);
      byCountry.set(country, [...(byCountry.get(country) ?? []), row]);
    }
    for (const rows of byCountry.values()) {
      const names = await this.priority.namesOf(rows[0]!.country);
      const matcher = new PriorityMatcher(rows);
      for (const link of shown) {
        if (!names.has(looseName(link.country!))) continue;
        const row = rowOf(matcher, link);
        if (row !== undefined) seen.add(row.id);
      }
    }
    return candidates.filter((row) => !seen.has(row.id)).map((row) => row.id);
  }

  /** The hotels of the countries with a page at Booking.com, in the order of the list. */
  async #pages(countries: readonly string[]): Promise<Omit<BookingPhotoHotel, 'attemptedAt'>[]> {
    if (countries.length === 0) return [];
    const links = await this.#links(
      and(isNotNull(hotelLinks.bookingUrl), inArray(hotelLinks.bookingStatus, ['found', 'manual'])),
    );
    const pages: Omit<BookingPhotoHotel, 'attemptedAt'>[] = [];
    const taken = new Set<string>();
    for (const country of countries) {
      const [names, rows] = await Promise.all([
        this.priority.namesOf(country),
        this.priority.rowsOf(country),
      ]);
      if (rows.length === 0) continue;
      const matcher = new PriorityMatcher(rows);
      // The link of each row: a manager's first, then the one checked last.
      const best = new Map<string, LinkRow>();
      for (const link of links) {
        if (link.country === null || !names.has(looseName(link.country))) continue;
        const row = rowOf(matcher, link);
        if (row === undefined || row.kind !== 'hotel') continue;
        const kept = best.get(row.id);
        if (kept === undefined || better(link, kept)) best.set(row.id, link);
      }
      for (const row of rows) {
        const link = best.get(row.id);
        const pageUrl = link?.url == null ? undefined : bookingRussianPage(link.url);
        if (pageUrl === undefined || taken.has(row.id)) continue;
        taken.add(row.id);
        pages.push({ hotelId: row.id, name: row.name, country, pageUrl });
      }
    }
    return pages;
  }

  /** The links of the hotels of the suppliers, with the names of the catalog. */
  #links(where: ReturnType<typeof and>): Promise<LinkRow[]> {
    return this.db
      .select({
        name: hotelLinks.name,
        catalogName: supplierHotels.name,
        latinName: supplierHotels.latinName,
        country: hotelLinks.country,
        url: hotelLinks.bookingUrl,
        status: hotelLinks.bookingStatus,
        checkedAt: hotelLinks.bookingCheckedAt,
        shownAt: hotelLinks.shownAt,
      })
      .from(hotelLinks)
      .leftJoin(
        supplierHotels,
        and(
          eq(supplierHotels.supplierId, hotelLinks.supplierId),
          eq(supplierHotels.externalId, hotelLinks.externalId),
        ),
      )
      .where(where);
  }
}

/** A manager's link before the worker's, then the one checked last. */
function better(link: LinkRow, kept: LinkRow): boolean {
  const manual = Number(link.status === 'manual') - Number(kept.status === 'manual');
  if (manual !== 0) return manual > 0;
  return (link.checkedAt?.getTime() ?? 0) > (kept.checkedAt?.getTime() ?? 0);
}
