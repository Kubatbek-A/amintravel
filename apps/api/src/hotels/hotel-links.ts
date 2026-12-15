import type { BookingLinkStatus, OfferHotelLinks, SearchQuery } from '@amin/contracts';
import { Inject, Injectable } from '@nestjs/common';
import { and, desc, eq, gte, inArray, isNotNull, isNull, sql } from 'drizzle-orm';
import { InjectPinoLogger } from 'nestjs-pino';
import * as z from 'zod';
import type { Db } from '../db/client.js';
import { InjectDb } from '../db/database.module.js';
import {
  hotelFacts,
  type HotelFactsRow,
  hotelLinks,
  searches,
  supplierCountries,
  supplierDepartures,
  supplierHotelDetails,
} from '../db/schema.js';
import { QueueService } from '../queue/queue.module.js';
import {
  hotelJobKey,
  type HotelLinkJob,
  hotelLinkQueue,
  type HotelPageJob,
  hotelPageQueue,
} from '../queue/queues.js';
import type { HotelRef } from '../search/hotel-details.js';
import { readOfferRaw } from '../search/offer-details.js';
import { normalizeName } from '../search/search-plan.js';
import type { StoredOffer } from '../search/search-store.js';
import { settingOf } from '../settings/setting-value.js';
import { SettingsService } from '../settings/settings.service.js';
import { SuppliersService } from '../suppliers/suppliers.service.js';
import { bookingOn } from './booking-requests.js';
import { BadBookingUrlError, normalizeBookingUrl } from './booking-url.js';
import { factsFresh, type HotelFacts, readStoredFacts } from './hotel-facts.js';
import { HOTEL_PAGES_SUPPLIER, HotelMatches, hotelRefKey } from './hotel-matches.js';
import { KOMPAS_SITE, kompasPageUrlOf } from './kompas-page.js';
import { HOTEL_PAGE_TTL_MS } from './kompas-pages.js';
import { kompasPageSlugs, kompasTourUrl } from './tour-link.js';

/*
 * The links of a hotel for the customer (stage 6, part 5c): the page at Booking.com found by the
 * worker or set by a manager, else the page of the hotel at Kompas; and the link to the tour at
 * Kompas with the search filled in (the owner's addition of 2026-10-28). By the hotel that stands
 * for the offer's (HotelMatches): a pair shares one row of `hotel_links` and one search. Nothing
 * here is a customer's.
 */

/** The rating of the guests of a hotel on its page with reviews (part 5i). */
export interface HotelRating {
  /** Out of 10, to a tenth. */
  score: number;
  reviews: number | null;
}

/**
 * The night searches the links of the hotels shown or opened this many days back at most (stage 10,
 * part 49; the owner, 2026-12-01).
 */
export const NIGHT_SHOWN_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;
/**
 * The pages at Kompas of the hotels shown in NIGHT_SHOWN_DAYS and not read, queued at night at most
 * (stage 10, part 61; task 12, item 2): one page in 2 s (KOMPAS_PAGES_DEFAULTS) — under 10 minutes.
 */
export const NIGHT_PAGES_LIMIT = 200;

/** The links of one offer, as the results carry them (`OfferSummary.hotelLink`, `.tourLink`). */
export interface OfferLinks {
  hotel: string | null;
  tour: string | null;
}

export interface LinksOptions {
  /**
   * The hotels are shown to a customer: a hotel without a row gets one, and a hotel not searched
   * yet gets a job `hotel.link` (while `hotels.bookingLinks` is on). The panel's search gives
   * nothing of this: fifty hotels a page would cost a search each.
   */
  ensure?: boolean;
}

/** The links as nobody has them: what the tools get where there is no service (tests). */
export const NO_HOTEL_LINKS: Pick<
  HotelLinks,
  'linkFor' | 'linksFor' | 'pendingSearches' | 'ratingsFor' | 'factsFor' | 'factsToRead'
> = {
  linkFor: () => Promise.resolve({ hotel: null, tour: null }),
  linksFor: () => Promise.resolve(new Map()),
  pendingSearches: () => Promise.resolve([]),
  ratingsFor: () => Promise.resolve(new Map()),
  factsFor: () => Promise.resolve(new Map()),
  factsToRead: () => Promise.resolve([]),
};

/** Where the service writes its lines. PinoLogger fits it. */
export interface HotelLinksLogger {
  info(fields: Record<string, unknown>, message: string): void;
  warn(fields: Record<string, unknown>, message: string): void;
}

/** The ids of SAMO an offer of Kompas keeps (samo-prices.ts, `SamoOfferRequest`), read leniently. */
const KompasRequestSchema = z.object({
  departureId: z.string().regex(/^\d+$/),
  countryId: z.string().regex(/^\d+$/),
  hotelId: z.string().regex(/^\d+$/),
  currencyId: z.string().regex(/^\d+$/).optional().catch(undefined),
});

type HotelLinkRow = typeof hotelLinks.$inferSelect;
/** The links of an offer with the page and the row they came from. */
type ResolvedLinks = OfferLinks & { page: string | null; row: HotelLinkRow | undefined };

const refOf = (offer: StoredOffer): HotelRef => ({
  supplierId: offer.supplierId,
  hotelExternalId: offer.hotelExternalId,
});

@Injectable()
export class HotelLinks {
  constructor(
    @InjectDb() private readonly db: Db,
    @Inject(HotelMatches) private readonly matches: Pick<HotelMatches, 'canonicalMany'>,
    @Inject(QueueService) private readonly queue: Pick<QueueService, 'enqueue'>,
    @Inject(SettingsService) private readonly settings: Pick<SettingsService, 'get'>,
    @Inject(SuppliersService) private readonly suppliers: Pick<SuppliersService, 'findByCode'>,
    @InjectPinoLogger(HotelLinks.name) private readonly logger: HotelLinksLogger,
  ) {}

  /** `hotels.bookingLinks`, under «Запросы к Booking.com» (stage 10, part 108). */
  #linksOn(): Promise<boolean> {
    return bookingOn((key) => this.settings.get(key), 'hotels.bookingLinks');
  }

  /** The links of one offer. */
  async linkFor(offer: StoredOffer, options: LinksOptions = {}): Promise<OfferLinks> {
    const found = await this.linksFor([offer], options);
    return found.get(offer.id) ?? { hotel: null, tour: null };
  }

  /**
   * The links of the offers, by the id of the offer: the hotel's (Booking.com, else the page at
   * Kompas — from the row, or straight from the offer of Kompas) and the tour's (for an offer of
   * Kompas from its own ids; for another supplier's offer with a twin, the twin's page with the
   * ids of Kompas for the same city and country, without the currency and the tour — the city and
   * the country as the search named them: `searches.query` of the offer). Four queries at most for
   * a page of results.
   */
  async linksFor(
    offers: readonly StoredOffer[],
    options: LinksOptions = {},
  ): Promise<Map<string, OfferLinks>> {
    const result = new Map<string, OfferLinks>();
    for (const [id, links] of await this.#resolve(offers, options)) {
      result.set(id, { hotel: links.hotel, tour: links.tour });
    }
    return result;
  }

  /**
   * The hotels of the offers whose search of a page with reviews is still to come (stage 6, part
   * 5h): one job of `hotel.link` each, the hotel that stands for the pair; none while
   * `hotels.bookingLinks` is off.
   */
  async pendingSearches(offers: readonly StoredOffer[]): Promise<HotelLinkJob[]> {
    if (offers.length === 0 || !(await this.#linksOn())) return [];
    const jobs = new Map<string, HotelLinkJob>();
    for (const links of (await this.#resolve(offers, {})).values()) {
      const row = links.row;
      if (row?.bookingStatus !== 'pending') continue;
      const job = { supplierId: row.supplierId, externalId: row.externalId };
      jobs.set(hotelJobKey(job), job);
    }
    return [...jobs.values()];
  }

  /**
   * The night's searches (stage 6, part 5h; stage 10, part 49 — the owner, 2026-12-01: only the
   * hotels really shown): a job of `hotel.link` for each hotel still to be searched that a customer
   * was shown or a manager opened in the last NIGHT_SHOWN_DAYS days (`shown_at`), the most shown
   * first (`shown_count`), then the latest; `limit` at most. The daily limit of the searches stops
   * them as it stops any (HotelLinkSearch). Returns how many were queued.
   */
  async queueBackfill(limit: number, now: Date = new Date()): Promise<number> {
    if (limit <= 0 || !(await this.#linksOn())) return 0;
    const since = new Date(now.getTime() - NIGHT_SHOWN_DAYS * DAY_MS);
    const rows = await this.db
      .select({ supplierId: hotelLinks.supplierId, externalId: hotelLinks.externalId })
      .from(hotelLinks)
      .where(and(eq(hotelLinks.bookingStatus, 'pending'), gte(hotelLinks.shownAt, since)))
      .orderBy(desc(hotelLinks.shownCount), desc(hotelLinks.shownAt), hotelLinks.externalId)
      .limit(limit);
    for (const job of rows) {
      await this.queue.enqueue(hotelLinkQueue, job, { singletonKey: hotelJobKey(job) });
    }
    this.logger.info({ hotels: rows.length }, 'hotel link searches of the night queued');
    return rows.length;
  }

  /**
   * The night's readings of the pages at Kompas (stage 10, part 61; task 12, item 2): a job of
   * `hotel.page` for each hotel shown or opened in NIGHT_SHOWN_DAYS days whose page is known and not
   * read in HOTEL_PAGE_TTL_MS, the most shown first; `limit` at most, none while `hotels.kompasPages`
   * is off. The pace of the requests is KompasPages' own. Returns how many were queued.
   */
  async queuePageBackfill(limit: number, now: Date = new Date()): Promise<number> {
    if (limit <= 0 || !(await this.settings.get('hotels.kompasPages'))) return 0;
    const since = new Date(now.getTime() - NIGHT_SHOWN_DAYS * DAY_MS);
    const readSince = new Date(now.getTime() - HOTEL_PAGE_TTL_MS);
    const rows = await this.db
      .select({ supplierId: hotelLinks.supplierId, externalId: hotelLinks.externalId })
      .from(hotelLinks)
      .leftJoin(
        supplierHotelDetails,
        and(
          eq(supplierHotelDetails.supplierId, hotelLinks.supplierId),
          eq(supplierHotelDetails.externalId, hotelLinks.externalId),
          eq(supplierHotelDetails.source, 'page'),
          gte(supplierHotelDetails.fetchedAt, readSince),
        ),
      )
      .where(
        and(
          isNotNull(hotelLinks.pageUrl),
          gte(hotelLinks.shownAt, since),
          isNull(supplierHotelDetails.externalId),
        ),
      )
      .orderBy(desc(hotelLinks.shownCount), desc(hotelLinks.shownAt), hotelLinks.externalId)
      .limit(limit);
    for (const job of rows) {
      await this.queue.enqueue(hotelPageQueue, job, { singletonKey: hotelJobKey(job) });
    }
    this.logger.info({ hotels: rows.length }, 'hotel page readings of the night queued');
    return rows.length;
  }

  /**
   * The rating of the guests of the hotel of each offer on its page with reviews (stage 6, part
   * 5i) at Booking.com, by the id of the offer: out of 10 and the number of the reviews; none for a
   * hotel without one or with fewer reviews than `search.minReviews` (stage 10, part 11).
   */
  async ratingsFor(offers: readonly StoredOffer[]): Promise<Map<string, HotelRating>> {
    const ratings = new Map<string, HotelRating>();
    if (offers.length === 0) return ratings;
    const minReviews = await settingOf(this.settings, 'search.minReviews');
    for (const [id, links] of await this.#resolve(offers, {})) {
      const row = links.row;
      if (
        row?.reviewScore === null ||
        row?.reviewScore === undefined ||
        row.bookingUrl === null ||
        (row.reviewCount ?? 0) < minReviews
      ) {
        continue;
      }
      ratings.set(id, {
        score: row.reviewScore / 10,
        reviews: row.reviewCount,
      });
    }
    return ratings;
  }

  /**
   * The facts of the hotel of each offer read at Booking.com (stage 10, part 52), by the id of the
   * offer: of the page the hotel has now, whatever their age (old ones until new ones are read);
   * none — not read, nothing found, no page or another page now.
   */
  async factsFor(offers: readonly StoredOffer[]): Promise<Map<string, HotelFacts>> {
    const found = new Map<string, HotelFacts>();
    for (const [id, { row, facts }] of await this.#factsOf(offers)) {
      if (row?.bookingUrl == null || facts?.status !== 'found') continue;
      if (facts.pageUrl !== row.bookingUrl) continue;
      const read = readStoredFacts(facts.facts);
      if (read !== undefined) found.set(id, read);
    }
    return found;
  }

  /**
   * The hotels of the offers whose facts at Booking.com are to be read now (stage 10, part 52):
   * a page found or set, and no facts of it or facts too old (factsFresh), or the page still to be
   * searched (the search goes first); one job a hotel, the hotel that stands for the pair; none
   * while `hotels.bookingLinks` is off.
   */
  async factsToRead(
    offers: readonly StoredOffer[],
    now: Date = new Date(),
  ): Promise<HotelLinkJob[]> {
    if (offers.length === 0 || !(await this.#linksOn())) return [];
    const jobs = new Map<string, HotelLinkJob>();
    for (const { row, facts } of (await this.#factsOf(offers)).values()) {
      if (row === undefined) continue;
      const page =
        row.bookingUrl !== null &&
        (row.bookingStatus === 'found' || row.bookingStatus === 'manual');
      const stale =
        facts === undefined || facts.pageUrl !== row.bookingUrl || !factsFresh(facts, now);
      if (row.bookingStatus !== 'pending' && !(page && stale)) continue;
      const job = { supplierId: row.supplierId, externalId: row.externalId };
      jobs.set(hotelJobKey(job), job);
    }
    return [...jobs.values()];
  }

  /** The row of the hotel of each offer (the one of the pair) and its facts at Booking.com, by the id of the offer. */
  async #factsOf(
    offers: readonly StoredOffer[],
  ): Promise<Map<string, { row: HotelLinkRow | undefined; facts: HotelFactsRow | undefined }>> {
    const result = new Map<
      string,
      { row: HotelLinkRow | undefined; facts: HotelFactsRow | undefined }
    >();
    if (offers.length === 0) return result;
    const twins = await this.matches.canonicalMany(offers.map(refOf));
    const keyOf = (offer: StoredOffer): string =>
      hotelRefKey(twins.get(hotelRefKey(refOf(offer))) ?? refOf(offer));
    const rows = await this.#rows([...new Set(offers.map(keyOf))].map(keyToRef));
    const ids = [...rows.values()].map((row) => row.id);
    const facts =
      ids.length === 0
        ? []
        : await this.db
            .select()
            .from(hotelFacts)
            .where(and(inArray(hotelFacts.hotelLinkId, ids), eq(hotelFacts.source, 'booking')));
    const byRow = new Map(facts.map((one) => [one.hotelLinkId, one]));
    for (const offer of offers) {
      const row = rows.get(keyOf(offer));
      result.set(offer.id, { row, facts: row === undefined ? undefined : byRow.get(row.id) });
    }
    return result;
  }

  /** The links of the hotel of an offer as the card of a tour shows them. */
  async linksOf(offer: StoredOffer): Promise<OfferHotelLinks> {
    const resolved = await this.#resolve([offer], { ensure: true });
    const links = resolved.get(offer.id);
    return {
      customer: links?.hotel ?? null,
      booking: links?.row?.bookingUrl ?? null,
      bookingStatus: links?.row?.bookingStatus ?? null,
      page: links?.page ?? null,
      tour: links?.tour ?? null,
      pageRejected: links?.row?.pageRejectedName ?? null,
    };
  }

  /**
   * A manager's link at Booking.com for the hotel of the offer (`manual`), or none (`none`: the
   * worker searches no more). A link that is not a page of a hotel at Booking.com is refused
   * (BadBookingUrlError). Returns the links as the card shows them.
   */
  async setBookingUrl(
    offer: StoredOffer,
    url: string | null,
    managerId: string | null,
  ): Promise<OfferHotelLinks> {
    const normalized = url === null ? undefined : normalizeBookingUrl(url);
    if (url !== null && normalized === undefined) throw new BadBookingUrlError();
    const twins = await this.matches.canonicalMany([refOf(offer)]);
    const canonical = twins.get(hotelRefKey(refOf(offer))) ?? refOf(offer);
    const status: BookingLinkStatus = normalized === undefined ? 'none' : 'manual';
    await this.db
      .insert(hotelLinks)
      .values({
        supplierId: canonical.supplierId,
        externalId: canonical.hotelExternalId,
        name: offer.hotelName.slice(0, 200),
        resort: offer.resortName.slice(0, 100),
        stars: offer.stars,
        bookingStatus: status,
        bookingUrl: normalized?.url ?? null,
        bookingCheckedAt: new Date(),
        bookingSetBy: managerId,
        reviewScore: null,
        reviewCount: null,
      })
      .onConflictDoUpdate({
        target: [hotelLinks.supplierId, hotelLinks.externalId],
        set: {
          bookingStatus: status,
          bookingUrl: normalized?.url ?? null,
          bookingCheckedAt: new Date(),
          bookingSetBy: managerId,
          reviewScore: null,
          reviewCount: null,
        },
      });
    this.logger.info(
      { supplierId: canonical.supplierId, hotel: canonical.hotelExternalId, status, managerId },
      'hotel booking link set by a manager',
    );
    return this.linksOf(offer);
  }

  /** The links of every offer with the page and the row behind them. */
  async #resolve(
    offers: readonly StoredOffer[],
    options: LinksOptions,
  ): Promise<Map<string, ResolvedLinks>> {
    const result = new Map<string, ResolvedLinks>();
    if (offers.length === 0) return result;
    const pages = await this.suppliers.findByCode(HOTEL_PAGES_SUPPLIER);
    const twins = await this.matches.canonicalMany(offers.map(refOf));
    const canonicalOf = (offer: StoredOffer): HotelRef =>
      twins.get(hotelRefKey(refOf(offer))) ?? refOf(offer);
    const ownPage = (offer: StoredOffer): string | undefined =>
      offer.supplierId === pages?.id
        ? kompasPageUrlOf(readOfferRaw(offer.raw).hotelUrl)
        : undefined;
    const rows = await this.#rows(
      [...new Set(offers.map((offer) => canonicalOf(offer)).map(hotelRefKey))].map(keyToRef),
    );
    const queries = await this.#queries(offers);
    if (options.ensure === true) {
      await this.#ensure(offers, canonicalOf, ownPage, rows, queries);
    }
    const kompasIds = new Map<string, { departureId: string; countryId: string } | undefined>();
    for (const offer of offers) {
      const canonical = canonicalOf(offer);
      const row = rows.get(hotelRefKey(canonical));
      const query = queries.get(offer.searchId);
      const page = row?.pageUrl ?? ownPage(offer) ?? null;
      const hotel = row?.bookingUrl ?? page;
      let tour: string | null = null;
      const slugs = page === null ? undefined : kompasPageSlugs(page);
      if (slugs !== undefined && pages !== undefined && canonical.supplierId === pages.id) {
        if (offer.supplierId === pages.id) {
          const request = KompasRequestSchema.safeParse(offer.request);
          if (request.success) {
            tour = kompasTourUrl({
              site: KOMPAS_SITE,
              countrySlug: slugs.countrySlug,
              hotelSlug: slugs.hotelSlug,
              departureId: request.data.departureId,
              countryId: request.data.countryId,
              hotelId: request.data.hotelId,
              ...(request.data.currencyId === undefined
                ? {}
                : { currencyId: request.data.currencyId }),
              tourId: offer.externalOfferId,
              checkIn: offer.checkIn,
              nights: offer.nights,
              adults: offer.adults,
              childrenAges: offer.childrenAges,
              departureName: query?.departure ?? '',
            });
          }
        } else if (query !== undefined) {
          const key = `${query.departure}|${query.country}`;
          if (!kompasIds.has(key)) kompasIds.set(key, await this.#kompasIds(pages.id, query));
          const ids = kompasIds.get(key);
          if (ids !== undefined) {
            tour = kompasTourUrl({
              site: KOMPAS_SITE,
              countrySlug: slugs.countrySlug,
              hotelSlug: slugs.hotelSlug,
              departureId: ids.departureId,
              countryId: ids.countryId,
              hotelId: canonical.hotelExternalId,
              checkIn: offer.checkIn,
              nights: offer.nights,
              adults: offer.adults,
              childrenAges: offer.childrenAges,
              departureName: query.departure,
            });
          }
        }
      }
      result.set(offer.id, { hotel, tour, page, row });
    }
    return result;
  }

  /** The rows of the hotels, by `hotelRefKey`. */
  async #rows(refs: readonly HotelRef[]): Promise<Map<string, HotelLinkRow>> {
    const found = new Map<string, HotelLinkRow>();
    if (refs.length === 0) return found;
    const rows = await this.db
      .select()
      .from(hotelLinks)
      .where(inArray(hotelLinks.externalId, [...new Set(refs.map((ref) => ref.hotelExternalId))]));
    const wanted = new Set(refs.map(hotelRefKey));
    for (const row of rows) {
      const key = `${row.supplierId}:${row.externalId}`;
      if (wanted.has(key)) found.set(key, row);
    }
    return found;
  }

  /**
   * Rows for the hotels shown without one — with the page of the hotel when an offer of Kompas
   * among them has it —, every hotel marked shown once more (stage 10, part 49: `shown_at`,
   * `shown_count` — the night's searches), and a job for each hotel whose search is still to come.
   */
  async #ensure(
    offers: readonly StoredOffer[],
    canonicalOf: (offer: StoredOffer) => HotelRef,
    ownPage: (offer: StoredOffer) => string | undefined,
    rows: Map<string, HotelLinkRow>,
    queries: Map<string, SearchQuery>,
  ): Promise<void> {
    const missing = new Map<string, { offer: StoredOffer; page: string | undefined }>();
    for (const offer of offers) {
      const key = hotelRefKey(canonicalOf(offer));
      if (rows.has(key)) continue;
      const page = ownPage(offer);
      const known = missing.get(key);
      if (known === undefined || (known.page === undefined && page !== undefined)) {
        missing.set(key, { offer, page });
      }
    }
    if (missing.size > 0) {
      const inserted = await this.db
        .insert(hotelLinks)
        .values(
          [...missing].map(([key, { offer, page }]) => {
            const ref = keyToRef(key);
            const country = queries.get(offer.searchId)?.country;
            return {
              supplierId: ref.supplierId,
              externalId: ref.hotelExternalId,
              name: offer.hotelName.slice(0, 200),
              country: country === undefined ? null : country.slice(0, 100),
              resort: offer.resortName.slice(0, 100),
              stars: offer.stars,
              pageUrl: page ?? null,
              pageSource: page === undefined ? null : ('offer' as const),
            };
          }),
        )
        .onConflictDoNothing()
        .returning();
      for (const row of inserted) rows.set(`${row.supplierId}:${row.externalId}`, row);
      // A row written by another search meanwhile: read it as it is.
      const still = [...missing.keys()].filter((key) => !rows.has(key)).map(keyToRef);
      for (const [key, row] of await this.#rows(still)) rows.set(key, row);
    }
    // Shown to a customer, or opened by a manager: one statement for the hotels of the call.
    const shown = [...rows.values()].map((row) => row.id);
    if (shown.length > 0) {
      await this.db
        .update(hotelLinks)
        .set({ shownAt: sql`now()`, shownCount: sql`${hotelLinks.shownCount} + 1` })
        .where(inArray(hotelLinks.id, shown));
    }
    await this.#queuePages([...rows.values()]);
    if (!(await this.#linksOn())) return;
    const pending = [...rows.values()].filter((row) => row.bookingStatus === 'pending');
    for (const row of pending) {
      const job = { supplierId: row.supplierId, externalId: row.externalId };
      await this.queue.enqueue(hotelLinkQueue, job, { singletonKey: hotelJobKey(job) });
    }
    if (pending.length > 0)
      this.logger.info({ hotels: pending.length }, 'hotel link searches queued');
  }

  /**
   * The hotels shown with a page at Kompas not read in HOTEL_PAGE_TTL_MS (stage 10, part 61; task
   * 12, item 2 — the photos for the customer): a job of `hotel.page` each, read in the background
   * at the pace of every reading of a page; none while `hotels.kompasPages` is off.
   */
  async #queuePages(rows: readonly HotelLinkRow[]): Promise<void> {
    const withPage = rows.filter((row) => row.pageUrl !== null);
    if (withPage.length === 0 || !(await this.settings.get('hotels.kompasPages'))) return;
    const read = await this.db
      .select({
        supplierId: supplierHotelDetails.supplierId,
        externalId: supplierHotelDetails.externalId,
      })
      .from(supplierHotelDetails)
      .where(
        and(
          inArray(supplierHotelDetails.externalId, [
            ...new Set(withPage.map((row) => row.externalId)),
          ]),
          eq(supplierHotelDetails.source, 'page'),
          gte(supplierHotelDetails.fetchedAt, new Date(Date.now() - HOTEL_PAGE_TTL_MS)),
        ),
      );
    const fresh = new Set(read.map((row) => `${row.supplierId}:${row.externalId}`));
    const jobs: HotelPageJob[] = withPage
      .filter((row) => !fresh.has(`${row.supplierId}:${row.externalId}`))
      .map((row) => ({ supplierId: row.supplierId, externalId: row.externalId }));
    for (const job of jobs) {
      await this.queue.enqueue(hotelPageQueue, job, { singletonKey: hotelJobKey(job) });
    }
    if (jobs.length > 0) this.logger.info({ hotels: jobs.length }, 'hotel page readings queued');
  }

  /** The searches the offers came from, by id: the names of the city and the country. */
  async #queries(offers: readonly StoredOffer[]): Promise<Map<string, SearchQuery>> {
    const ids = [...new Set(offers.map((offer) => offer.searchId))];
    const rows = await this.db
      .select({ id: searches.id, query: searches.query })
      .from(searches)
      .where(inArray(searches.id, ids));
    return new Map(rows.map((row) => [row.id, row.query]));
  }

  /** The ids of Kompas for the city and the country of a search, by their names; undefined when it does not sell them. */
  async #kompasIds(
    supplierId: string,
    query: Pick<SearchQuery, 'departure' | 'country'>,
  ): Promise<{ departureId: string; countryId: string } | undefined> {
    const departures = await this.db
      .select({
        externalId: supplierDepartures.externalId,
        name: supplierDepartures.name,
        latinName: supplierDepartures.latinName,
      })
      .from(supplierDepartures)
      .where(and(eq(supplierDepartures.supplierId, supplierId), sql`${supplierDepartures.active}`));
    const countries = await this.db
      .select({
        externalId: supplierCountries.externalId,
        name: supplierCountries.name,
        latinName: supplierCountries.latinName,
      })
      .from(supplierCountries)
      .where(and(eq(supplierCountries.supplierId, supplierId), sql`${supplierCountries.active}`));
    const named = (
      rows: { externalId: string; name: string; latinName: string | null }[],
      wanted: string,
    ) => {
      const key = normalizeName(wanted);
      return rows
        .filter(
          (row) =>
            normalizeName(row.name) === key ||
            (row.latinName !== null && normalizeName(row.latinName) === key),
        )
        .sort((one, other) => Number(one.externalId) - Number(other.externalId))[0]?.externalId;
    };
    const departureId = named(departures, query.departure);
    const countryId = named(countries, query.country);
    return departureId === undefined || countryId === undefined
      ? undefined
      : { departureId, countryId };
  }
}

const keyToRef = (key: string): HotelRef => {
  const at = key.indexOf(':');
  return { supplierId: key.slice(0, at), hotelExternalId: key.slice(at + 1) };
};
