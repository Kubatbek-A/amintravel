import { type HotelPhotoLinks, type HotelPhotoLinksRun, namesByCommas } from '@amin/contracts';
import { Inject, Injectable } from '@nestjs/common';
import { and, eq, inArray, or, sql } from 'drizzle-orm';
import { InjectPinoLogger } from 'nestjs-pino';
import type { Db } from '../db/client.js';
import { InjectDb } from '../db/database.module.js';
import { hotelLinks, supplierCountries, supplierHotels, suppliers } from '../db/schema.js';
import { bookingRussianPage } from '../hotels/booking-url.js';
import { HOTEL_PAGES_SUPPLIER, HotelMatches } from '../hotels/hotel-matches.js';
import { QueueService } from '../queue/queue.module.js';
import {
  BOOKING_PHOTOS_KEY,
  bookingPhotosQueue,
  hotelJobKey,
  type HotelLinkJob,
  hotelLinkQueue,
} from '../queue/queues.js';
import { looseName } from '../search/search-catalog.js';
import { SettingsService } from '../settings/settings.service.js';
import { type LinkRow, rowOf } from './booking-photo-hotels.js';
import { PriorityMatcher, type PriorityRow } from './priority-match.js';
import { PriorityHotels } from './priority-hotels.js';

/**
 * How long after the searches of the links are put in the queue the reading of the pages follows
 * (stage 10, part 76 — the owner, 2026-12-08: «Сделай все сразу»): five searches at once, about half
 * a minute each — 400 in about 40 minutes; what is not found by then the night reads.
 */
export const BOOKING_LINKS_READ_DELAY_SECONDS = 60 * 60;

/**
 * The priority of the jobs of the searches of the list in the queue `hotel.link` (pg-boss: the higher
 * first, 0 by default): the hotels shown to a customer or opened by a manager go before them — a
 * pass of the list puts hundreds of jobs at once.
 */
export const BOOKING_LINKS_PRIORITY = -1;

/** Rows of `hotel_links` written per statement. */
const INSERT_BATCH = 500;

/** Where the service writes its lines. PinoLogger fits it. */
export interface BookingLinkHotelsLogger {
  info(fields: Record<string, unknown>, message: string): void;
}

/** A link with the hotel it is of (`hotel_links` is one row a hotel, the one of the pair). */
type KeyedLink = LinkRow & { supplierId: string; externalId: string };

/** A hotel of the suppliers' catalogs a row of the list matches by name, within its country. */
interface Candidate {
  /** The hotel of the catalog itself. */
  ref: HotelLinkJob;
  /** Its name the row matched: the name its row of `hotel_links` gets. */
  name: string;
  /** The name of its country in the catalog: as the reading matches the links by country. */
  country: string;
  tier: number;
}

/** A hotel of the list to be searched: by a row of `hotel_links` there is, or one to make. */
interface Wanted {
  hotelId: string;
  job: HotelLinkJob;
  /** The row to make first (none — it is there, `pending`). */
  insert?: { name: string; country: string };
}

const ZERO: HotelPhotoLinks = { total: 0, linked: 0, waiting: 0, searched: 0, unmatched: 0 };

/** A page the reading of Booking.com goes by: found or set, at Booking.com (BookingPhotoHotels). */
const isPage = (link: Pick<LinkRow, 'status' | 'url'>): boolean =>
  (link.status === 'found' || link.status === 'manual') &&
  link.url !== null &&
  bookingRussianPage(link.url) !== undefined;
/** Searched and nothing found: never searched again by the code (a manager may set a link). */
const isSearched = (link: Pick<LinkRow, 'status'>): boolean =>
  link.status === 'rejected' || link.status === 'none';

/**
 * The search of the pages at Booking.com of the hotels of «Отели турфирмы» (stage 10, part 76 — the
 * owner, 2026-12-08: «Да, подними до 400. Сделай все сразу»). The reading of the photos
 * (BookingPhotoHotels) reads the page of a row of the list only when a row of `hotel_links` it
 * matches by name has one, and the job `hotel.link` searched only the hotels shown to a customer
 * (stage 10, part 49). Here every switched-on hotel (not a chain) of the countries of
 * `hotels.bookingPhotoCountries` without a page gets one search:
 *
 * - its links are those the reading would match to it (rowOf, by the names of the link and of its
 *   hotel of the catalog, the country by its names), and those of the hotels of the catalogs it
 *   matches by name (PriorityMatcher, the other way round: the hotels of the catalogs of its country)
 *   under the hotel that stands for each (HotelMatches: the twin at Kompas, the representative);
 * - a page among them — `linked`; else a search that found nothing (`rejected`, `none`) — `searched`,
 *   never again; else a row `pending` — searched again (the first in the order of the suppliers,
 *   Kompas first); else the surest hotel of the catalogs it matches — the best tier, then the one
 *   standing under Kompas (its row serves the offers of both suppliers of a pair), then by its key —
 *   gets a row of `hotel_links` (its name the one the row matched, the country of the catalog) and a
 *   search; no hotel of the catalogs — `unmatched` (a manager may set a link in the card of a tour).
 *
 * One job of `hotel.link` a hotel (the key of the hotel: one waits at a time), the limits of the
 * search its own (HotelLinkSearch: `hotels.bookingLinks`, `hotels.bookingDailyLimit`, the daily
 * money of the AI). A search stopped by a limit leaves its row `pending`: the next pass — the night
 * (HotelJobs.sync), the button, the start of the worker — puts it in the queue again, whether the
 * hotel was shown or not, until it is searched.
 */
@Injectable()
export class BookingLinkHotels {
  constructor(
    @InjectDb() private readonly db: Db,
    @Inject(PriorityHotels) private readonly priority: Pick<PriorityHotels, 'rowsOf' | 'namesOf'>,
    @Inject(HotelMatches) private readonly matches: Pick<HotelMatches, 'canonicalMany'>,
    @Inject(QueueService) private readonly queue: Pick<QueueService, 'enqueue'>,
    @Inject(SettingsService) private readonly settings: Pick<SettingsService, 'get' | 'current'>,
    @InjectPinoLogger(BookingLinkHotels.name) private readonly logger: BookingLinkHotelsLogger,
  ) {}

  /** The hotels of the list in their numbers; nothing is written. */
  async counts(): Promise<HotelPhotoLinks> {
    return (await this.#survey()).counts;
  }

  /**
   * The searches put in the queue, `limit` hotels at most (in the order of the list), a row of
   * `hotel_links` made for each hotel to be searched that has none; nothing while
   * `hotels.bookingLinks` is off. The numbers, with those put in the queue now.
   */
  async queueSearches(limit: number): Promise<HotelPhotoLinks & { queued: number }> {
    const survey = await this.#survey();
    const counts = { ...survey.counts };
    if (limit <= 0 || !(await this.settings.get('hotels.bookingLinks'))) {
      return { ...counts, queued: 0 };
    }
    const pending = await this.#make(survey.wanted, counts);
    const jobs = new Map<string, HotelLinkJob>();
    for (const job of pending) {
      if (jobs.size >= limit) break;
      jobs.set(hotelJobKey(job), job);
    }
    for (const [key, job] of jobs) {
      await this.queue.enqueue(
        hotelLinkQueue,
        { ...job, list: true },
        {
          singletonKey: key,
          priority: BOOKING_LINKS_PRIORITY,
        },
      );
    }
    this.logger.info({ ...counts, queued: jobs.size }, 'booking link searches of the list queued');
    return { ...counts, queued: jobs.size };
  }

  /**
   * «Найти ссылки Booking» and the start of the worker: the searches, `hotels.bookingDailyLimit` of
   * them at most, then — when some were put in the queue and the reading is on — the reading of the
   * pages BOOKING_LINKS_READ_DELAY_SECONDS later, with the key of the night (one waits at a time:
   * `already` when one waits or runs). `off` — `hotels.bookingLinks` off or the daily limit 0.
   */
  async run(): Promise<HotelPhotoLinksRun> {
    // The switches as stored now: an administrator's change counts at once (BookingPhotoReading).
    const [on, limit] = await Promise.all([
      this.settings.current('hotels.bookingLinks'),
      this.settings.current('hotels.bookingDailyLimit'),
    ]);
    if (!on || limit <= 0) {
      return { status: 'off', ...(await this.counts()), queued: 0, reading: null };
    }
    const done = await this.queueSearches(limit);
    if (done.queued === 0) return { status: 'queued', ...done, reading: null };
    if (!(await this.settings.current('hotels.bookingPhotos'))) {
      return { status: 'queued', ...done, reading: 'off' };
    }
    const id = await this.queue.enqueue(
      bookingPhotosQueue,
      {},
      { singletonKey: BOOKING_PHOTOS_KEY, startAfter: BOOKING_LINKS_READ_DELAY_SECONDS },
    );
    if (id !== null) {
      this.logger.info(
        { jobId: id, inSeconds: BOOKING_LINKS_READ_DELAY_SECONDS },
        'booking reading after the searches of the links queued',
      );
    }
    return { status: 'queued', ...done, reading: id === null ? 'already' : 'queued' };
  }

  /** Every hotel of the list of the countries read in its numbers, and those to be searched. */
  async #survey(): Promise<{ counts: HotelPhotoLinks; wanted: Wanted[] }> {
    const counts = { ...ZERO };
    const wanted: Wanted[] = [];
    const countries = namesByCommas(
      (await this.settings.get('hotels.bookingPhotoCountries')).countries,
    );
    if (countries.length === 0) return { counts, wanted };
    const [links, kompas] = await Promise.all([this.#links(), this.#kompas()]);
    const byKey = new Map<string, KeyedLink>();
    for (const link of links) byKey.set(`${link.supplierId}:${link.externalId}`, link);
    // The supplier of the pages first, then by the key: the same choice every pass.
    const order = (one: HotelLinkJob, other: HotelLinkJob): number =>
      Number(other.supplierId === kompas) - Number(one.supplierId === kompas) ||
      hotelJobKey(one).localeCompare(hotelJobKey(other));
    const taken = new Set<string>();
    for (const country of countries) {
      const [names, rows] = await Promise.all([
        this.priority.namesOf(country),
        this.priority.rowsOf(country),
      ]);
      const hotels = rows.filter((row) => row.kind === 'hotel' && !taken.has(row.id));
      if (hotels.length === 0) continue;
      for (const row of hotels) taken.add(row.id);
      const matcher = new PriorityMatcher(rows);
      const mapped = new Map<string, KeyedLink[]>();
      for (const link of links) {
        if (link.country === null || !names.has(looseName(link.country))) continue;
        const row = rowOf(matcher, link);
        if (row === undefined || row.kind !== 'hotel') continue;
        mapped.set(row.id, [...(mapped.get(row.id) ?? []), link]);
      }
      const open = hotels.filter(
        (row) => !(mapped.get(row.id) ?? []).some((link) => isPage(link) || isSearched(link)),
      );
      const candidates = await this.#candidates(names, matcher, new Set(open.map((row) => row.id)));
      const twins = await this.matches.canonicalMany(
        [...candidates.values()].flat().map((one) => ({
          supplierId: one.ref.supplierId,
          hotelExternalId: one.ref.externalId,
        })),
      );
      const standing = (ref: HotelLinkJob): HotelLinkJob => {
        const twin = twins.get(`${ref.supplierId}:${ref.externalId}`);
        return twin === undefined
          ? ref
          : { supplierId: twin.supplierId, externalId: twin.hotelExternalId };
      };
      for (const row of hotels) {
        counts.total += 1;
        const found = (candidates.get(row.id) ?? []).map((one) => ({
          ...one,
          job: standing(one.ref),
        }));
        const own = [
          ...(mapped.get(row.id) ?? []),
          ...found.flatMap((one) => {
            const link = byKey.get(hotelJobKey(one.job));
            return link === undefined ? [] : [link];
          }),
        ];
        if (own.some(isPage)) {
          counts.linked += 1;
          continue;
        }
        if (own.some(isSearched)) {
          counts.searched += 1;
          continue;
        }
        const pending = own
          .filter((link) => link.status === 'pending')
          .map((link) => ({ supplierId: link.supplierId, externalId: link.externalId }))
          .sort(order)[0];
        if (pending !== undefined) {
          counts.waiting += 1;
          wanted.push({ hotelId: row.id, job: pending });
          continue;
        }
        const best = found.sort(
          (one, other) => one.tier - other.tier || order(one.job, other.job),
        )[0];
        if (best === undefined) {
          counts.unmatched += 1;
          continue;
        }
        counts.waiting += 1;
        wanted.push({
          hotelId: row.id,
          job: best.job,
          insert: { name: best.name, country: best.country },
        });
      }
    }
    return { counts, wanted };
  }

  /**
   * The rows of `hotel_links` of the hotels to be searched made (none twice: a row made meanwhile is
   * read as it is), and the jobs of those `pending`, in the order of the list. `counts` follows a row
   * found settled meanwhile.
   */
  async #make(wanted: readonly Wanted[], counts: HotelPhotoLinks): Promise<HotelLinkJob[]> {
    const fresh = new Map<string, Wanted>();
    for (const one of wanted) {
      if (one.insert !== undefined && !fresh.has(hotelJobKey(one.job)))
        fresh.set(hotelJobKey(one.job), one);
    }
    const values = [...fresh.values()].map((one) => ({
      supplierId: one.job.supplierId,
      externalId: one.job.externalId,
      name: one.insert!.name.slice(0, 200),
      country: one.insert!.country.slice(0, 100),
    }));
    for (let at = 0; at < values.length; at += INSERT_BATCH) {
      await this.db
        .insert(hotelLinks)
        .values(values.slice(at, at + INSERT_BATCH))
        .onConflictDoNothing();
    }
    const statuses = new Map<string, string>();
    if (fresh.size > 0) {
      const rows = await this.db
        .select({
          supplierId: hotelLinks.supplierId,
          externalId: hotelLinks.externalId,
          status: hotelLinks.bookingStatus,
          url: hotelLinks.bookingUrl,
        })
        .from(hotelLinks)
        .where(
          inArray(hotelLinks.externalId, [
            ...new Set([...fresh.values()].map((one) => one.job.externalId)),
          ]),
        );
      for (const row of rows) {
        const key = `${row.supplierId}:${row.externalId}`;
        if (!fresh.has(key)) continue;
        statuses.set(key, isPage(row) ? 'page' : isSearched(row) ? 'searched' : row.status);
      }
    }
    const jobs: HotelLinkJob[] = [];
    for (const one of wanted) {
      const status = one.insert === undefined ? 'pending' : statuses.get(hotelJobKey(one.job));
      if (status === 'pending') {
        jobs.push(one.job);
        continue;
      }
      // Settled between the reading and the writing: counted as it is now.
      counts.waiting -= 1;
      if (status === 'page') counts.linked += 1;
      else if (status === 'searched') counts.searched += 1;
    }
    return jobs;
  }

  /**
   * The hotels of the catalogs of a country each row of `wanted` matches (the surest of the name and
   * the Latin name; another row or a chain the surer — not this row's), switched-on ones only.
   */
  async #candidates(
    names: ReadonlySet<string>,
    matcher: PriorityMatcher<PriorityRow>,
    wanted: ReadonlySet<string>,
  ): Promise<Map<string, Candidate[]>> {
    const found = new Map<string, Candidate[]>();
    if (wanted.size === 0) return found;
    const countries = (
      await this.db
        .select({
          supplierId: supplierCountries.supplierId,
          externalId: supplierCountries.externalId,
          name: supplierCountries.name,
          latinName: supplierCountries.latinName,
        })
        .from(supplierCountries)
        .where(sql`${supplierCountries.active}`)
    ).filter(
      (country) =>
        names.has(looseName(country.name)) ||
        (country.latinName !== null && names.has(looseName(country.latinName))),
    );
    if (countries.length === 0) return found;
    const countryOf = new Map(
      countries.map((country) => [`${country.supplierId}:${country.externalId}`, country.name]),
    );
    const hotels = await this.db
      .select({
        supplierId: supplierHotels.supplierId,
        externalId: supplierHotels.externalId,
        countryExternalId: supplierHotels.countryExternalId,
        name: supplierHotels.name,
        latinName: supplierHotels.latinName,
      })
      .from(supplierHotels)
      .where(
        and(
          sql`${supplierHotels.active}`,
          or(
            ...countries.map((country) =>
              and(
                eq(supplierHotels.supplierId, country.supplierId),
                eq(supplierHotels.countryExternalId, country.externalId),
              ),
            ),
          ),
        ),
      );
    for (const hotel of hotels) {
      const best = [hotel.name, hotel.latinName]
        .flatMap((name) => {
          const match = name === null ? undefined : matcher.find(name);
          return match === undefined || name === null ? [] : [{ ...match, name }];
        })
        .sort((one, other) => one.tier - other.tier)[0];
      if (best === undefined || !wanted.has(best.row.id)) continue;
      const candidate: Candidate = {
        ref: { supplierId: hotel.supplierId, externalId: hotel.externalId },
        name: best.name,
        country: countryOf.get(`${hotel.supplierId}:${hotel.countryExternalId}`) ?? '',
        tier: best.tier,
      };
      found.set(best.row.id, [...(found.get(best.row.id) ?? []), candidate]);
    }
    return found;
  }

  /** Every row of `hotel_links` with the names of its hotel in the catalog. */
  #links(): Promise<KeyedLink[]> {
    return this.db
      .select({
        supplierId: hotelLinks.supplierId,
        externalId: hotelLinks.externalId,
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
      .orderBy(hotelLinks.supplierId, hotelLinks.externalId);
  }

  /** The id of the supplier of the pages (Kompas); undefined without it. */
  async #kompas(): Promise<string | undefined> {
    const [row] = await this.db
      .select({ id: suppliers.id })
      .from(suppliers)
      .where(eq(suppliers.code, HOTEL_PAGES_SUPPLIER))
      .limit(1);
    return row?.id;
  }
}
