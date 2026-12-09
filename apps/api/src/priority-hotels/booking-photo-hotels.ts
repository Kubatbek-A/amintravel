import {
  type HotelPhotoLinks,
  namesByCommas,
  type PriorityHotelReading,
  type PriorityHotelReadingState,
} from '@amin/contracts';
import { Inject, Injectable } from '@nestjs/common';
import { and, count, eq, inArray, sql } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import { InjectDb } from '../db/database.module.js';
import {
  type BookingReadOutcome,
  priorityHotelPhotos,
  priorityHotelReads,
  priorityHotelRooms,
  priorityHotels,
} from '../db/schema.js';
import { looseName } from '../search/search-catalog.js';
import { SettingsService } from '../settings/settings.service.js';
import {
  type BookingLinkState,
  type BookingListPage,
  BookingLinkHotels,
} from './booking-link-hotels.js';
import { PriorityHotels } from './priority-hotels.js';

/** A hotel whose page at Booking.com is to be read. */
export interface BookingPhotoHotel extends BookingListPage {
  /** When its page was last tried; null — never. */
  attemptedAt: Date | null;
}

/** A hotel not shown to a customer for this many days loses the photos of Booking.com (item 18). */
export const BOOKING_PHOTOS_KEEP_DAYS = 90;
const DAY_MS = 24 * 60 * 60 * 1000;

/** The last reading of the page of a hotel (`priority_hotel_reads`). */
interface HotelRead {
  hotelId: string;
  outcome: BookingReadOutcome;
  attemptedAt: Date;
  readAt: Date | null;
  nextAt: Date;
}

/** The states of the hotels not linked, as the rows of the list name them (stage 10, part 81). */
const LINK_STATES = {
  waiting: 'searching',
  searched: 'not_found',
  unmatched: 'unmatched',
} as const satisfies Record<Exclude<BookingLinkState, 'linked'>, PriorityHotelReadingState>;

/** The hotels of `pages` due now — never read, or their next reading come —, as the nights take them. */
function dueOf(
  now: Date,
  pages: readonly BookingListPage[],
  reads: ReadonlyMap<string, HotelRead>,
): BookingPhotoHotel[] {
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
 * Which hotels of «Отели турфирмы» get their photos from their pages at Booking.com (stage 10,
 * part 69; task 12, items 7, 9, 18 — the owner, 2026-12-08): the switched-on hotels (not chains) of
 * the countries of `hotels.bookingPhotoCountries`, each with the link at Booking.com of a hotel of
 * the suppliers it matches by name within its country (PriorityMatcher, as the coverage of part 61
 * — `hotel_links` `found`, or `manual` set by a manager, which goes first), whose page was never
 * read or is due again; and which ones lose them (BookingPhotosIngest.sweep). Nothing is fetched.
 *
 * Stage 10, part 78: the hotels and their pages are those BookingLinkHotels counts `linked` in the
 * block of the reading (`survey`) — the links matched by name and those of the hotels of the
 * catalogs the row matches, under their pairs: the numbers and the reading are of one pass and do
 * not part again.
 */
@Injectable()
export class BookingPhotoHotels {
  constructor(
    @InjectDb() private readonly db: Db,
    @Inject(PriorityHotels) private readonly priority: Pick<PriorityHotels, 'namesOf'>,
    @Inject(BookingLinkHotels)
    private readonly links: Pick<BookingLinkHotels, 'survey' | 'shownSince'>,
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
    return (await this.overview(now)).waiting;
  }

  /**
   * How many hotels are due now and the hotels of the list in their numbers, of one pass (stage 10,
   * part 78: `GET /api/hotel-photos/reading`). `links.linked` = `waiting` + the hotels linked whose
   * next reading is later (read, or tried lately).
   */
  async overview(now: Date = new Date()): Promise<{ waiting: number; links: HotelPhotoLinks }> {
    const { due, survey } = await this.#pass(now);
    return { waiting: due.length, links: survey.counts };
  }

  /**
   * The numbers of `overview` and, of one pass with them, the state of the reading of each hotel of
   * the list counted there (stage 10, part 81: the marks of the rows of «Отели турфирмы»), with its
   * photos not hidden and its types of rooms. The hotels counted `linked` are `waiting` when due
   * now (as many as `waiting`), else `read` when the last reading of their page succeeded, `failed`
   * when not; the others `searching`, `not_found`, `unmatched` — as many as `links.waiting`,
   * `links.searched`, `links.unmatched`.
   */
  async states(now: Date = new Date()): Promise<{
    waiting: number;
    links: HotelPhotoLinks;
    hotels: Map<string, PriorityHotelReading>;
  }> {
    const { due, survey, reads } = await this.#pass(now);
    const ids = [...survey.states.keys()];
    const [photos, rooms] =
      ids.length === 0
        ? [[], []]
        : await Promise.all([
            this.db
              .select({ hotelId: priorityHotelPhotos.hotelId, count: count() })
              .from(priorityHotelPhotos)
              .where(
                and(
                  inArray(priorityHotelPhotos.hotelId, ids),
                  eq(priorityHotelPhotos.hidden, false),
                ),
              )
              .groupBy(priorityHotelPhotos.hotelId),
            this.db
              .select({ hotelId: priorityHotelRooms.hotelId, count: count() })
              .from(priorityHotelRooms)
              .where(inArray(priorityHotelRooms.hotelId, ids))
              .groupBy(priorityHotelRooms.hotelId),
          ]);
    const photosOf = new Map(photos.map((one) => [one.hotelId, one.count]));
    const roomsOf = new Map(rooms.map((one) => [one.hotelId, one.count]));
    const dueNow = new Set(due.map((one) => one.hotelId));
    const hotels = new Map<string, PriorityHotelReading>();
    for (const [id, link] of survey.states) {
      const read = reads.get(id);
      hotels.set(id, {
        state:
          link === 'linked'
            ? dueNow.has(id)
              ? 'waiting'
              : read?.outcome === 'ok'
                ? 'read'
                : 'failed'
            : LINK_STATES[link],
        photos: photosOf.get(id) ?? 0,
        rooms: roomsOf.get(id) ?? 0,
        readAt: read?.readAt?.toISOString() ?? null,
        attemptedAt: read?.attemptedAt.toISOString() ?? null,
      });
    }
    return { waiting: due.length, links: survey.counts, hotels };
  }

  /** The survey of the list, the readings of the hotels linked, those due now: one pass. */
  async #pass(now: Date) {
    const survey = await this.links.survey();
    const reads = await this.#reads(survey.pages);
    return { survey, reads, due: dueOf(now, survey.pages, reads) };
  }

  /** The last reading of each page of `pages` read or tried. */
  async #reads(pages: readonly BookingListPage[]): Promise<Map<string, HotelRead>> {
    if (pages.length === 0) return new Map();
    return new Map(
      (
        await this.db
          .select({
            hotelId: priorityHotelReads.hotelId,
            outcome: priorityHotelReads.outcome,
            attemptedAt: priorityHotelReads.attemptedAt,
            readAt: priorityHotelReads.readAt,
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
  }

  /** Every hotel due now, in the order the nights take them. */
  async #due(now: Date): Promise<BookingPhotoHotel[]> {
    return (await this.#pass(now)).due;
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
    // Part 78: shown by the link matched by name or by a hotel of the catalogs and its pair.
    const seen = await this.links.shownSince(candidates, since);
    return candidates.filter((row) => !seen.has(row.id)).map((row) => row.id);
  }
}
