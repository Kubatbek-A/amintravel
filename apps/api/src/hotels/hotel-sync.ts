import { Inject, Injectable } from '@nestjs/common';
import { and, eq, isNull, sql } from 'drizzle-orm';
import { InjectPinoLogger } from 'nestjs-pino';
import type { Db } from '../db/client.js';
import { InjectDb } from '../db/database.module.js';
import { hotelLinks, supplierHotels } from '../db/schema.js';
import { SuppliersService } from '../suppliers/suppliers.service.js';
import {
  HOTEL_PAGES_SUPPLIER,
  type HotelMatchRun,
  HotelMatches,
  NO_MATCH_RUN,
} from './hotel-matches.js';
import { hotelNameKeys, strictKey } from './hotel-matching.js';
import { type SitemapHotelPage } from './kompas-page.js';
import { KompasPageError, KompasPages } from './kompas-pages.js';

/** What one run did, in numbers (the job's output and its log line). */
export interface HotelSyncResult {
  /** Pages of hotels in the site map; 0 when it was not read. */
  sitemapPages: number;
  sitemapFailed: boolean;
  /** Not asked: the nightly syncs at the suppliers are off (stage 10, part 108). */
  sitemapSkipped: boolean;
  /** Hotels of Kompas without a page before the run. */
  hotelsWithoutPage: number;
  /** Hotels that got their page: the one page whose name is the hotel's. */
  pagesSet: number;
  /** Hotels with two or more pages of that name (another country, a namesake): left without. */
  pagesAmbiguous: number;
  matching: HotelMatchRun;
}

/** Pages written per statement. */
const PAGES_WRITE_BATCH = 1_000;

/** Where the service writes its lines. PinoLogger fits it. */
export interface HotelSyncLogger {
  info(fields: Record<string, unknown>, message: string): void;
  warn(fields: Record<string, unknown>, message: string): void;
}

/**
 * The daily job `hotel.sync` (stage 6, part 5c): the site map of Kompas gives the pages of the
 * hotels of its catalog that have none yet (the key of the slug equal to a key of the hotel's
 * names, and only one such page in the whole map — the map does not say the country in the
 * hotel's words; a page of another hotel is caught when it is read: KompasPages), then the hotels
 * of the other suppliers are matched with the hotels of Kompas (HotelMatches). A site map that
 * cannot be read is noted; the matching runs all the same.
 */
@Injectable()
export class HotelSync {
  constructor(
    @InjectDb() private readonly db: Db,
    @Inject(HotelMatches) private readonly matches: Pick<HotelMatches, 'run'>,
    @Inject(KompasPages) private readonly pages: Pick<KompasPages, 'sitemap' | 'setPages'>,
    @Inject(SuppliersService) private readonly suppliers: Pick<SuppliersService, 'findByCode'>,
    @InjectPinoLogger(HotelSync.name) private readonly logger: HotelSyncLogger,
  ) {}

  /**
   * `sitemap`: false — the site map of Kompas is not asked (stage 10, part 108: the nightly syncs at
   * the suppliers are off); the matching, of our own tables, runs all the same.
   */
  async run(signal?: AbortSignal, sitemap = true): Promise<HotelSyncResult> {
    const result: HotelSyncResult = {
      sitemapPages: 0,
      sitemapFailed: false,
      sitemapSkipped: !sitemap,
      hotelsWithoutPage: 0,
      pagesSet: 0,
      pagesAmbiguous: 0,
      matching: { ...NO_MATCH_RUN },
    };
    const kompas = sitemap ? await this.suppliers.findByCode(HOTEL_PAGES_SUPPLIER) : undefined;
    if (kompas !== undefined) {
      try {
        const map = await this.pages.sitemap(signal);
        result.sitemapPages = map.length;
        await this.#setPages(kompas.id, map, result);
      } catch (error) {
        if (signal?.aborted) throw error;
        result.sitemapFailed = true;
        this.logger.warn(
          { code: error instanceof KompasPageError ? error.code : 'internal' },
          'hotel site map not read',
        );
      }
    }
    result.matching = await this.matches.run();
    this.logger.info({ ...result }, 'hotel sync done');
    return result;
  }

  /** The pages of the map for the active hotels of Kompas without one. */
  async #setPages(
    supplierId: string,
    map: readonly SitemapHotelPage[],
    result: HotelSyncResult,
  ): Promise<void> {
    const bySlug = new Map<string, SitemapHotelPage[]>();
    for (const page of map) {
      const key = strictKey(page.slug.replaceAll('_', ' '));
      const pages = bySlug.get(key);
      if (pages === undefined) bySlug.set(key, [page]);
      else pages.push(page);
    }
    const hotels = await this.db
      .select({
        externalId: supplierHotels.externalId,
        name: supplierHotels.name,
        latinName: supplierHotels.latinName,
      })
      .from(supplierHotels)
      .leftJoin(
        hotelLinks,
        and(
          eq(hotelLinks.supplierId, supplierHotels.supplierId),
          eq(hotelLinks.externalId, supplierHotels.externalId),
        ),
      )
      .where(
        and(
          eq(supplierHotels.supplierId, supplierId),
          sql`${supplierHotels.active}`,
          isNull(hotelLinks.pageUrl),
        ),
      );
    result.hotelsWithoutPage = hotels.length;
    const found: { hotel: { supplierId: string; hotelExternalId: string }; url: string }[] = [];
    for (const hotel of hotels) {
      const candidates = new Map<string, SitemapHotelPage>();
      for (const key of hotelNameKeys(hotel.name, hotel.latinName).strict) {
        for (const page of bySlug.get(key) ?? []) candidates.set(page.url, page);
      }
      if (candidates.size === 1) {
        const [page] = candidates.values();
        found.push({ hotel: { supplierId, hotelExternalId: hotel.externalId }, url: page!.url });
      } else if (candidates.size > 1) {
        result.pagesAmbiguous += 1;
      }
    }
    for (let start = 0; start < found.length; start += PAGES_WRITE_BATCH) {
      result.pagesSet += await this.pages.setPages(found.slice(start, start + PAGES_WRITE_BATCH));
    }
  }
}
