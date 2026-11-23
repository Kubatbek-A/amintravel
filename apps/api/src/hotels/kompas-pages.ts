import type { ReadableStreamReadResult } from 'node:stream/web';
import { setTimeout as sleep } from 'node:timers/promises';
import { Inject, Injectable } from '@nestjs/common';
import { and, eq, isNotNull, sql } from 'drizzle-orm';
import { InjectPinoLogger } from 'nestjs-pino';
import type { Db } from '../db/client.js';
import { InjectDb } from '../db/database.module.js';
import { hotelLinks, supplierHotelDetails, supplierHotels } from '../db/schema.js';
import { QueueService } from '../queue/queue.module.js';
import { hotelJobKey, hotelPageQueue } from '../queue/queues.js';
import type { HotelInfo, HotelRef } from '../search/hotel-details.js';
import { readOfferRaw } from '../search/offer-details.js';
import type { OfferRecord } from '../search/search-store.js';
import { pageIsOfHotel } from './hotel-matching.js';
import {
  KOMPAS_SITE,
  KOMPAS_SITEMAP_PATH,
  type KompasHotelPage,
  kompasPageUrlOf,
  kompasSitemapHotels,
  PAGE_SOURCE_MAX,
  parseKompasHotelPage,
  type SitemapHotelPage,
} from './kompas-page.js';

/*
 * The pages of the hotels at kompastour.com (stage 6, part 5c): where the page of a hotel is
 * (`hotel_links.page_url`: from the link of a price of Kompas, or from the site map), and its
 * reading — rarely (a row lives HOTEL_PAGE_TTL_MS), politely (one request at a time per process,
 * KOMPAS_PAGES_DEFAULTS.minIntervalMs between two, a user agent that names us, no token and no
 * query), bounded (timeoutMs, maxBytes) — into `supplier_hotel_details` with `source` = 'page'.
 * Only the worker reads (HotelDetails, mode `read`; the job `hotel.page`): the web role puts the
 * reading in the queue.
 */

export interface KompasPagesOptions {
  /** The site: `https://kompastour.com`; a test's own server. */
  site: string;
  minIntervalMs: number;
  timeoutMs: number;
  maxBytes: number;
}

export const KOMPAS_PAGES_OPTIONS = Symbol('KOMPAS_PAGES_OPTIONS');
export const KOMPAS_PAGES_DEFAULTS: KompasPagesOptions = {
  site: KOMPAS_SITE,
  minIntervalMs: 2_000,
  timeoutMs: 15_000,
  maxBytes: PAGE_SOURCE_MAX,
};
/** Who we are to the site: a name, no address of ours and no secret. */
export const KOMPAS_USER_AGENT =
  'AminTravelBot/1.0 (a travel agency assistant; reads a page of a hotel rarely)';
/** A description read from a page is used this long; then the page is read again. */
export const HOTEL_PAGE_TTL_MS = 30 * 24 * 60 * 60 * 1_000;
/** The site map is a few megabytes; read within half a minute. */
export const SITEMAP_MAX_BYTES = 8 * 1024 * 1024;
export const SITEMAP_TIMEOUT_MS = 30_000;

/**
 * Why a page was not read: `timeout`, `unavailable` (no answer, a server error), `not_html`,
 * `too_large`, `mismatch` (a page of the site map is another hotel's: its address is refused,
 * stage 10, part 23).
 */
export type KompasPageErrorCode = 'timeout' | 'unavailable' | 'not_html' | 'too_large' | 'mismatch';

export class KompasPageError extends Error {
  override readonly name = 'KompasPageError';
  constructor(
    readonly code: KompasPageErrorCode,
    readonly httpStatus?: number,
  ) {
    super(
      `the page was not read: ${code}${httpStatus === undefined ? '' : ` (HTTP ${httpStatus})`}`,
    );
  }
}

/** Where the service writes its lines. PinoLogger fits it. */
export interface KompasPagesLogger {
  info(fields: Record<string, unknown>, message: string): void;
  warn(fields: Record<string, unknown>, message: string): void;
}

const NONE: HotelInfo = { status: 'none' };

/** What a page said, as the readers get it; `none` when it said nothing worth keeping. */
function infoOfPage(page: KompasHotelPage, fetchedAt: Date): HotelInfo {
  const nothing =
    page.description === undefined &&
    page.address === undefined &&
    page.amenities.length === 0 &&
    page.photos.length === 0 &&
    page.rooms.length === 0 &&
    page.notes === undefined;
  if (nothing) return NONE;
  return {
    status: 'found',
    description: page.description ?? null,
    location: page.location ?? null,
    transfer: null,
    address: page.address ?? null,
    amenities: page.amenities.map(({ group, name }) => ({ group, name })),
    photos: page.photos.map((url) => ({ url })),
    fetchedAt,
    source: 'page',
    rooms: page.rooms,
    notes: page.notes ?? null,
  };
}

@Injectable()
export class KompasPages {
  /** The requests to the site, one after another. */
  #turn: Promise<unknown> = Promise.resolve();
  /** When the previous request to the site ended. */
  #lastAt = 0;

  constructor(
    @InjectDb() private readonly db: Db,
    @Inject(QueueService) private readonly queue: Pick<QueueService, 'enqueue'>,
    @Inject(KOMPAS_PAGES_OPTIONS) private readonly options: KompasPagesOptions,
    @InjectPinoLogger(KompasPages.name) private readonly logger: KompasPagesLogger,
  ) {}

  /** The page of the hotel, as known; null when none is. */
  async pageUrl(hotel: HotelRef): Promise<string | null> {
    const [row] = await this.db
      .select({ pageUrl: hotelLinks.pageUrl })
      .from(hotelLinks)
      .where(
        and(
          eq(hotelLinks.supplierId, hotel.supplierId),
          eq(hotelLinks.externalId, hotel.hotelExternalId),
        ),
      )
      .limit(1);
    return row?.pageUrl ?? null;
  }

  /**
   * Remembers the pages of the hotels of the offers of the supplier with the pages (`hotelUrl` of a
   * price of Kompas), where none is known yet, with the hotel as the offer names it. One statement;
   * how many hotels had a link.
   */
  async rememberPages(records: readonly OfferRecord[], supplierId: string): Promise<number> {
    const pages = new Map<string, { url: string; record: OfferRecord }>();
    for (const record of records) {
      if (record.supplierId !== supplierId || pages.has(record.hotelExternalId)) continue;
      const url = kompasPageUrlOf(readOfferRaw(record.raw).hotelUrl, this.options.site);
      if (url !== undefined) pages.set(record.hotelExternalId, { url, record });
    }
    if (pages.size === 0) return 0;
    await this.#upsertPages(
      [...pages].map(([externalId, { url, record }]) => ({
        supplierId,
        externalId,
        name: record.hotelName.slice(0, 200),
        resort: record.resortName.slice(0, 100),
        stars: record.stars ?? null,
        pageUrl: url,
        pageSource: 'offer' as const,
      })),
    );
    return pages.size;
  }

  /** Remembers the pages learnt from the site map, where none is known yet; how many were given. */
  async setPages(pages: readonly { hotel: HotelRef; url: string }[]): Promise<number> {
    if (pages.length === 0) return 0;
    await this.#upsertPages(
      pages.map(({ hotel, url }) => ({
        supplierId: hotel.supplierId,
        externalId: hotel.hotelExternalId,
        pageUrl: url,
        pageSource: 'sitemap' as const,
      })),
    );
    return pages.length;
  }

  /**
   * The page of the site map refused for the hotel (stage 10, part 23): its address, the name its
   * heading gave, when; null — none stands.
   */
  async rejectedPage(hotel: HotelRef): Promise<{ url: string; name: string; at: Date } | null> {
    const [row] = await this.db
      .select({
        url: hotelLinks.pageRejectedUrl,
        name: hotelLinks.pageRejectedName,
        at: hotelLinks.pageRejectedAt,
      })
      .from(hotelLinks)
      .where(
        and(
          eq(hotelLinks.supplierId, hotel.supplierId),
          eq(hotelLinks.externalId, hotel.hotelExternalId),
        ),
      )
      .limit(1);
    if (row === undefined || row.url === null || row.name === null || row.at === null) return null;
    return { url: row.url, name: row.name, at: row.at };
  }

  /** Puts the reading of the page of the hotel in the queue of the worker (`hotel.page`). */
  async queueRead(hotel: HotelRef): Promise<void> {
    const job = { supplierId: hotel.supplierId, externalId: hotel.hotelExternalId };
    await this.queue.enqueue(hotelPageQueue, job, { singletonKey: hotelJobKey(job) });
  }

  /**
   * Reads the page of the hotel at `url` and keeps what it says (`source` = 'page'): `found`, or
   * `none` when the site has no such page (a redirect, 404, not a page of a hotel). A page of the
   * site map whose heading names another hotel (#pageCheck) is refused — its address forgotten and
   * kept as refused with the page's name, a line of the log with both names (KompasPageError
   * `mismatch`, stage 10, part 23); a failure of the site throws a KompasPageError too, keeping
   * nothing. A page read well clears a refusal.
   */
  async read(hotel: HotelRef, url: string, signal?: AbortSignal): Promise<HotelInfo> {
    const answer = await this.fetchText(url, this.options.maxBytes, this.options.timeoutMs, signal);
    const gone = (answer.status >= 300 && answer.status < 400) || answer.status === 404;
    if (!gone && (answer.status < 200 || answer.status >= 300)) {
      throw new KompasPageError('unavailable', answer.status);
    }
    if (!gone && !answer.html) throw new KompasPageError('not_html', answer.status);
    const page = gone ? undefined : parseKompasHotelPage(answer.text);
    if (page === undefined) {
      await this.#keep(hotel, NONE);
      this.logger.info(
        { supplierId: hotel.supplierId, hotel: hotel.hotelExternalId, status: answer.status },
        'hotel page gone',
      );
      return NONE;
    }
    const check = await this.#pageCheck(hotel, url, page);
    if (!check.same) {
      await this.#reject(hotel, url, page.name);
      // Both names (stage 10, part 23): the owner sees which hotel's page did not fit; never the
      // address of the page nor a text of it.
      this.logger.warn(
        {
          supplierId: hotel.supplierId,
          hotel: hotel.hotelExternalId,
          hotelName: check.name,
          pageName: page.name,
        },
        'hotel page of another name',
      );
      throw new KompasPageError('mismatch', answer.status);
    }
    const info = infoOfPage(page, new Date());
    await this.#keep(hotel, info);
    await this.#clearRejection(hotel);
    this.logger.info(
      {
        supplierId: hotel.supplierId,
        hotel: hotel.hotelExternalId,
        bytes: answer.text.length,
        rooms: page.rooms.length,
        amenities: page.amenities.length,
        photos: page.photos.length,
      },
      'hotel page read',
    );
    return info;
  }

  /** The pages of the hotels of the site map of Kompas. */
  async sitemap(signal?: AbortSignal): Promise<SitemapHotelPage[]> {
    const answer = await this.fetchText(
      `${this.options.site}${KOMPAS_SITEMAP_PATH}`,
      SITEMAP_MAX_BYTES,
      SITEMAP_TIMEOUT_MS,
      signal,
    );
    if (answer.status < 200 || answer.status >= 300)
      throw new KompasPageError('unavailable', answer.status);
    return kompasSitemapHotels(answer.text, this.options.site);
  }

  /**
   * One GET of the site, in turn and not sooner than `minIntervalMs` after the previous ended:
   * the status, the body as text (at most `maxBytes`) and whether it is HTML. Redirects are not
   * followed (a gone hotel redirects to the page of the country). A failure to connect or an
   * answer late is a KompasPageError; a cancelled call rejects with the signal's reason.
   */
  fetchText(
    url: string,
    maxBytes: number,
    timeoutMs: number,
    signal?: AbortSignal,
  ): Promise<{ status: number; text: string; html: boolean }> {
    const work = async () => {
      const wait = this.#lastAt + this.options.minIntervalMs - Date.now();
      if (wait > 0) await sleep(wait, undefined, signal ? { signal } : {});
      const deadline = AbortSignal.timeout(timeoutMs);
      const both = signal ? AbortSignal.any([signal, deadline]) : deadline;
      try {
        let response: Response;
        try {
          response = await fetch(url, {
            headers: { 'user-agent': KOMPAS_USER_AGENT, accept: 'text/html,application/xml;q=0.9' },
            redirect: 'manual',
            signal: both,
          });
        } catch {
          if (signal?.aborted) throw signal.reason;
          throw new KompasPageError(deadline.aborted ? 'timeout' : 'unavailable');
        }
        const type = (response.headers.get('content-type') ?? '').toLowerCase();
        const text = await readBounded(response, maxBytes);
        return { status: response.status, text, html: type.includes('text/html') };
      } finally {
        this.#lastAt = Date.now();
      }
    };
    const result = this.#turn.then(work, work);
    this.#turn = result.then(
      () => undefined,
      () => undefined,
    );
    return result;
  }

  /**
   * Whether the page read at `url` is the hotel's, and the hotel's name in the catalog (for the
   * log). A page a price of Kompas named (`page_source` = 'offer') is, without a look at its
   * heading: the supplier named it the hotel's page (stage 10, part 23: «Sanya Harman Resort» of
   * «Harman Hotel Sanya» was refused); a page of the site map is when the names agree
   * (pageIsOfHotel); a hotel the catalog has no row of — always.
   */
  async #pageCheck(
    hotel: HotelRef,
    url: string,
    page: KompasHotelPage,
  ): Promise<{ same: boolean; name: string | null }> {
    const [link] = await this.db
      .select({ source: hotelLinks.pageSource })
      .from(hotelLinks)
      .where(
        and(
          eq(hotelLinks.supplierId, hotel.supplierId),
          eq(hotelLinks.externalId, hotel.hotelExternalId),
          eq(hotelLinks.pageUrl, url),
        ),
      )
      .limit(1);
    if (link?.source === 'offer') return { same: true, name: null };
    const [row] = await this.db
      .select({
        name: supplierHotels.name,
        latinName: supplierHotels.latinName,
        stars: supplierHotels.stars,
      })
      .from(supplierHotels)
      .where(
        and(
          eq(supplierHotels.supplierId, hotel.supplierId),
          eq(supplierHotels.externalId, hotel.hotelExternalId),
        ),
      )
      .limit(1);
    if (row === undefined) return { same: true, name: null };
    return { same: pageIsOfHotel(row, page), name: row.name };
  }

  /**
   * The page is another hotel's (stage 10, part 23): its address is forgotten and kept as refused
   * with the name of its heading — the site map does not give it again (#upsertPages), the card of
   * a tour shows «страница не подошла по названию».
   */
  async #reject(hotel: HotelRef, url: string, pageName: string): Promise<void> {
    await this.db
      .update(hotelLinks)
      .set({
        pageUrl: null,
        pageSource: null,
        pageRejectedUrl: url,
        pageRejectedName: pageName.slice(0, 200),
        pageRejectedAt: new Date(),
      })
      .where(
        and(
          eq(hotelLinks.supplierId, hotel.supplierId),
          eq(hotelLinks.externalId, hotel.hotelExternalId),
        ),
      );
  }

  /** A page of the hotel read well: no refusal stands (stage 10, part 23). */
  async #clearRejection(hotel: HotelRef): Promise<void> {
    await this.db
      .update(hotelLinks)
      .set({ pageRejectedUrl: null, pageRejectedName: null, pageRejectedAt: null })
      .where(
        and(
          eq(hotelLinks.supplierId, hotel.supplierId),
          eq(hotelLinks.externalId, hotel.hotelExternalId),
          isNotNull(hotelLinks.pageRejectedUrl),
        ),
      );
  }

  /** Writes what the page said over the hotel's row of descriptions. */
  async #keep(hotel: HotelRef, info: HotelInfo): Promise<void> {
    const found = info.status === 'found' ? info : undefined;
    const values = {
      status: found === undefined ? ('none' as const) : ('found' as const),
      description: found?.description ?? null,
      location: found?.location ?? null,
      transfer: null,
      address: found?.address ?? null,
      amenities: found?.amenities ?? [],
      photos: found?.photos ?? [],
      fetchedAt: found?.fetchedAt ?? new Date(),
      source: 'page' as const,
      rooms: found?.rooms ?? [],
      notes: found?.notes ?? null,
    };
    await this.db
      .insert(supplierHotelDetails)
      .values({ supplierId: hotel.supplierId, externalId: hotel.hotelExternalId, ...values })
      .onConflictDoUpdate({
        target: [supplierHotelDetails.supplierId, supplierHotelDetails.externalId],
        set: {
          status: sql`excluded.status`,
          description: sql`excluded.description`,
          location: sql`excluded.location`,
          transfer: sql`excluded.transfer`,
          address: sql`excluded.address`,
          amenities: sql`excluded.amenities`,
          photos: sql`excluded.photos`,
          fetchedAt: sql`excluded.fetched_at`,
          source: sql`excluded.source`,
          rooms: sql`excluded.rooms`,
          notes: sql`excluded.notes`,
        },
      });
  }

  /**
   * Rows of `hotel_links` with a page: the first known page and the first known facts stay; the
   * page of the site map refused before is not taken again, a page of a price is (stage 10, part
   * 23: it is not checked by the name).
   */
  async #upsertPages(
    rows: {
      supplierId: string;
      externalId: string;
      name?: string;
      resort?: string;
      stars?: number | null;
      pageUrl: string;
      pageSource: 'offer' | 'sitemap';
    }[],
  ): Promise<void> {
    await this.db
      .insert(hotelLinks)
      .values(rows)
      .onConflictDoUpdate({
        target: [hotelLinks.supplierId, hotelLinks.externalId],
        set: {
          pageUrl: sql`coalesce(${hotelLinks.pageUrl}, case when excluded.page_source = 'offer' or excluded.page_url is distinct from ${hotelLinks.pageRejectedUrl} then excluded.page_url end)`,
          pageSource: sql`case when ${hotelLinks.pageUrl} is not null then ${hotelLinks.pageSource} when excluded.page_source = 'offer' or excluded.page_url is distinct from ${hotelLinks.pageRejectedUrl} then excluded.page_source end`,
          name: sql`coalesce(${hotelLinks.name}, excluded.name)`,
          resort: sql`coalesce(${hotelLinks.resort}, excluded.resort)`,
          stars: sql`coalesce(${hotelLinks.stars}, excluded.stars)`,
        },
      });
  }
}

/**
 * The body as UTF-8 text, at most `maxBytes` (a longer one is abandoned: KompasPageError
 * `too_large`); decoded as it arrives.
 */
async function readBounded(response: Response, maxBytes: number): Promise<string> {
  const declared = Number(response.headers.get('content-length'));
  if (Number.isFinite(declared) && declared > maxBytes) {
    await response.body?.cancel();
    throw new KompasPageError('too_large', response.status);
  }
  if (!response.body) return '';
  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8');
  const parts: string[] = [];
  let received = 0;
  for (;;) {
    const { done, value } = (await reader.read()) as ReadableStreamReadResult<Uint8Array>;
    if (done) break;
    received += value.byteLength;
    if (received > maxBytes) {
      await reader.cancel();
      throw new KompasPageError('too_large', response.status);
    }
    parts.push(decoder.decode(value, { stream: true }));
  }
  parts.push(decoder.decode());
  return parts.join('');
}
