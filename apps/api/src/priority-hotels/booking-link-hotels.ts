import { type HotelPhotoLinks, type HotelPhotoLinksRun, namesByCommas } from '@amin/contracts';
import { Inject, Injectable } from '@nestjs/common';
import { and, eq, gte, inArray, or, type SQL, sql } from 'drizzle-orm';
import { InjectPinoLogger } from 'nestjs-pino';
import type { Db } from '../db/client.js';
import { InjectDb } from '../db/database.module.js';
import { hotelLinks, supplierCountries, supplierHotels, suppliers } from '../db/schema.js';
import { bookingOn } from '../hotels/booking-requests.js';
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
import { better, isPage, isSearched, type LinkRow, pageOf, rowOf } from './booking-link-rows.js';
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

/** What a row of the list is matched by: its names, its kind (stage 10, part 78: switched off too). */
type MatchRow = Pick<PriorityRow, 'id' | 'name' | 'kind' | 'aliases'>;

/** The page at Booking.com of a hotel of the list the reading reads (BookingPhotoHotels). */
export interface BookingListPage {
  /** The row of «Отели турфирмы». */
  hotelId: string;
  name: string;
  /** The country of `hotels.bookingPhotoCountries` it is read for. */
  country: string;
  /** Its Russian page (bookingRussianPage). */
  pageUrl: string;
}

/**
 * Where a hotel of the list of the countries read is counted (stage 10, part 82: the mark of its row
 * in «Отели турфирмы» — the same pass as the numbers of the block).
 */
export type BookingLinkState = 'linked' | 'waiting' | 'searched' | 'unmatched';

/** The hotels of the list of the countries read in their numbers, and their pages (part 78). */
export interface BookingLinkSurvey {
  counts: HotelPhotoLinks;
  /** Every hotel counted `linked`, with its page, in the order of the list. */
  pages: BookingListPage[];
  /** Every hotel counted, by its id: where it is counted (stage 10, part 82). */
  states: Map<string, BookingLinkState>;
}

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

/** The links of a row of the list, and the hotels of the catalogs it matches under their pairs. */
interface Own {
  links: KeyedLink[];
  found: (Candidate & { job: HotelLinkJob })[];
}

/** The links by the key of their hotel, «supplier:id». */
const keyed = (links: readonly KeyedLink[]): Map<string, KeyedLink> =>
  new Map(links.map((link) => [`${link.supplierId}:${link.externalId}`, link]));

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
 *
 * Stage 10, part 78: the one source of the pages of the hotels of the list. The reading
 * (BookingPhotoHotels.due, `waiting`) reads exactly the hotels counted `linked` here, each by the
 * surest of its links (a manager's first, then the one checked last) — the links matched by name
 * and those of the hotels of the catalogs it matches, under their pairs, whatever the country and
 * the name of their rows; and the photos of a hotel are kept while a hotel of either kind was shown
 * lately (`shownSince`).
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

  /** A switch of Booking.com, under «Запросы к Booking.com» (stage 10, part 108); `current` — as stored now. */
  #on(key: 'hotels.bookingLinks' | 'hotels.bookingPhotos', current = false): Promise<boolean> {
    return bookingOn((one) => (current ? this.settings.current(one) : this.settings.get(one)), key);
  }

  /** The hotels of the list in their numbers; nothing is written. */
  async counts(): Promise<HotelPhotoLinks> {
    return (await this.#survey()).counts;
  }

  /**
   * The hotels of the list of the countries read in their numbers and the pages of those `linked`
   * (stage 10, part 78: what the reading reads), in one pass of the data; nothing is written.
   */
  async survey(): Promise<BookingLinkSurvey> {
    const { counts, pages, states } = await this.#survey();
    return { counts, pages, states };
  }

  /**
   * Which of `rows` — of any country, switched on or off — a hotel of the suppliers shown to a
   * customer or opened by a manager since `since` stands for (`hotel_links.shown_at`): by the names
   * of its link within the country, or as a hotel of the catalogs the row matches by name under its
   * pair (stage 10, part 78: BookingPhotoHotels.stale — the photos of such a hotel stay).
   */
  async shownSince(
    rows: readonly (MatchRow & { country: string })[],
    since: Date,
  ): Promise<Set<string>> {
    const seen = new Set<string>();
    if (rows.length === 0) return seen;
    const links = await this.#links(gte(hotelLinks.shownAt, since));
    if (links.length === 0) return seen;
    const byKey = keyed(links);
    const byCountry = new Map<string, (MatchRow & { country: string })[]>();
    for (const row of rows) {
      const country = looseName(row.country);
      byCountry.set(country, [...(byCountry.get(country) ?? []), row]);
    }
    for (const group of byCountry.values()) {
      const names = await this.priority.namesOf(group[0]!.country);
      const own = await this.#own(
        names,
        new PriorityMatcher(group),
        new Set(group.map((row) => row.id)),
        links,
        byKey,
      );
      for (const [id, entry] of own) if (entry.links.length > 0) seen.add(id);
    }
    return seen;
  }

  /**
   * The searches put in the queue, `limit` hotels at most (in the order of the list), a row of
   * `hotel_links` made for each hotel to be searched that has none; nothing while
   * `hotels.bookingLinks` is off. The numbers, with those put in the queue now.
   */
  async queueSearches(limit: number): Promise<HotelPhotoLinks & { queued: number }> {
    const survey = await this.#survey();
    const counts = { ...survey.counts };
    if (limit <= 0 || !(await this.#on('hotels.bookingLinks'))) {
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
      this.#on('hotels.bookingLinks', true),
      this.settings.current('hotels.bookingDailyLimit'),
    ]);
    if (!on || limit <= 0) {
      return { status: 'off', ...(await this.counts()), queued: 0, reading: null };
    }
    const done = await this.queueSearches(limit);
    if (done.queued === 0) return { status: 'queued', ...done, reading: null };
    if (!(await this.#on('hotels.bookingPhotos', true))) {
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

  /**
   * Every hotel of the list of the countries read in its numbers, the pages of those linked, and
   * those to be searched.
   */
  async #survey(): Promise<BookingLinkSurvey & { wanted: Wanted[] }> {
    const counts = { ...ZERO };
    const wanted: Wanted[] = [];
    const pages: BookingListPage[] = [];
    const states = new Map<string, BookingLinkState>();
    const countries = namesByCommas(
      (await this.settings.get('hotels.bookingPhotoCountries')).countries,
    );
    if (countries.length === 0) return { counts, pages, states, wanted };
    const [links, kompas] = await Promise.all([this.#links(), this.#kompas()]);
    const byKey = keyed(links);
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
      const own = await this.#own(
        names,
        new PriorityMatcher(rows),
        new Set(hotels.map((row) => row.id)),
        links,
        byKey,
      );
      for (const row of hotels) {
        counts.total += 1;
        const { links: mine, found } = own.get(row.id) ?? { links: [], found: [] };
        // The link of the page: a manager's first, then the one checked last.
        const page = mine
          .filter(isPage)
          .reduce<KeyedLink | undefined>(
            (kept, link) => (kept === undefined || better(link, kept) ? link : kept),
            undefined,
          );
        if (page !== undefined) {
          counts.linked += 1;
          states.set(row.id, 'linked');
          pages.push({ hotelId: row.id, name: row.name, country, pageUrl: pageOf(page)! });
          continue;
        }
        if (mine.some(isSearched)) {
          counts.searched += 1;
          states.set(row.id, 'searched');
          continue;
        }
        const pending = mine
          .filter((link) => link.status === 'pending')
          .map((link) => ({ supplierId: link.supplierId, externalId: link.externalId }))
          .sort(order)[0];
        if (pending !== undefined) {
          counts.waiting += 1;
          states.set(row.id, 'waiting');
          wanted.push({ hotelId: row.id, job: pending });
          continue;
        }
        const best = found.sort(
          (one, other) => one.tier - other.tier || order(one.job, other.job),
        )[0];
        if (best === undefined) {
          counts.unmatched += 1;
          states.set(row.id, 'unmatched');
          continue;
        }
        counts.waiting += 1;
        states.set(row.id, 'waiting');
        wanted.push({
          hotelId: row.id,
          job: best.job,
          insert: { name: best.name, country: best.country },
        });
      }
    }
    return { counts, pages, states, wanted };
  }

  /**
   * The links of each row of `wanted` (of the rows of `matcher`, a country's by `names`), each once:
   * those whose names the matcher reads as the row, within the country (rowOf: the link's country
   * one of `names`), and those of the hotels of the catalogs the row matches by name (#candidates),
   * under the hotel that stands for each (HotelMatches: the twin at Kompas, the representative) —
   * whatever the country and the name of their rows (stage 10, part 78: the reading had only the
   * first); with those hotels of the catalogs.
   */
  async #own(
    names: ReadonlySet<string>,
    matcher: PriorityMatcher<MatchRow>,
    wanted: ReadonlySet<string>,
    links: readonly KeyedLink[],
    byKey: ReadonlyMap<string, KeyedLink>,
  ): Promise<Map<string, Own>> {
    const own = new Map<string, Own>();
    const entry = (id: string): Own => {
      let found = own.get(id);
      if (found === undefined) {
        found = { links: [], found: [] };
        own.set(id, found);
      }
      return found;
    };
    const add = (id: string, link: KeyedLink): void => {
      const mine = entry(id).links;
      if (!mine.includes(link)) mine.push(link);
    };
    for (const link of links) {
      if (link.country === null || !names.has(looseName(link.country))) continue;
      const row = rowOf(matcher, link);
      if (row !== undefined && wanted.has(row.id)) add(row.id, link);
    }
    const candidates = await this.#candidates(names, matcher, wanted);
    const twins = await this.matches.canonicalMany(
      [...candidates.values()].flat().map((one) => ({
        supplierId: one.ref.supplierId,
        hotelExternalId: one.ref.externalId,
      })),
    );
    for (const [id, list] of candidates) {
      for (const one of list) {
        const twin = twins.get(hotelJobKey(one.ref));
        const job =
          twin === undefined
            ? one.ref
            : { supplierId: twin.supplierId, externalId: twin.hotelExternalId };
        entry(id).found.push({ ...one, job });
        const link = byKey.get(hotelJobKey(job));
        if (link !== undefined) add(id, link);
      }
    }
    return own;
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
    matcher: PriorityMatcher<MatchRow>,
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

  /** The rows of `hotel_links` (`where`: those of it; none — every row) with the names of the catalog. */
  #links(where?: SQL): Promise<KeyedLink[]> {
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
      .where(where)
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
