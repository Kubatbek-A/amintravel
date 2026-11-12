import type { OfferSummary, SearchQuery, SearchSupplierStatus } from '@amin/contracts';
import { Inject, Injectable } from '@nestjs/common';
import { and, asc, between, desc, eq, getTableColumns, gt, sql } from 'drizzle-orm';
import type pg from 'pg';
import { type Db, withTransaction } from '../db/client.js';
import { DATABASE_POOL, InjectDb } from '../db/database.module.js';
import {
  type NewOffer,
  type Offer,
  offers,
  type Search,
  searches,
  suppliers,
} from '../db/schema.js';

/**
 * Offers per INSERT. An offer is 26 parameters, so a batch stays far below PostgreSQL's 65 535
 * parameters per statement; a search of a few thousand offers is a handful of statements.
 */
export const SEARCH_WRITE_BATCH = 1_000;

/** An offer to store: everything but the ids and the order, which the store gives it. */
export type OfferRecord = Omit<NewOffer, 'id' | 'searchId' | 'rank' | 'createdAt'>;

/** A search to store with its offers, in the order of the results. */
export interface SearchRecord {
  managerId?: string;
  /** The conversation whose AI searched (stage 4). */
  conversationId?: string;
  query: SearchQuery;
  queryHash: string;
  partial: boolean;
  supplierResults: SearchSupplierStatus[];
  durationMs: number;
  offers: readonly OfferRecord[];
}

/** An offer as read back, with its supplier's code. */
export type StoredOffer = Offer & { supplierCode: string };
/** An offer with its supplier's name too: the card of the tour (stage 4, part 7). */
export type OfferCardRow = StoredOffer & { supplierName: string };

/**
 * The short fields of an offer for a list of results; `hotelLink` and `tourLink` — the links of the
 * hotel and the tour for the customer (stage 6, part 5c: HotelLinks gives them to the results of a
 * search), none unless given.
 */
export function toOfferSummary(
  offer: StoredOffer,
  hotelLink: string | null = null,
  tourLink: string | null = null,
): OfferSummary {
  return {
    id: offer.id,
    supplier: offer.supplierCode,
    hotel: offer.hotelName,
    resort: offer.resortName,
    stars: offer.stars,
    category: offer.category,
    room: offer.room,
    meal: offer.meal,
    checkIn: offer.checkIn,
    nights: offer.nights,
    adults: offer.adults,
    childrenAges: offer.childrenAges,
    price: offer.price,
    currency: offer.currency,
    priceKgs: offer.priceKgs,
    kgsRate: offer.fxRate,
    hotelAvailability: offer.hotelAvailability,
    flightThere: offer.flightThere,
    flightBack: offer.flightBack,
    instantConfirmation: offer.instantConfirmation,
    hotelLink,
    tourLink,
  };
}

/**
 * Searches and their offers in the database. A search is written once, with all its offers, in one
 * short transaction after every supplier has answered (no supplier is waited for inside it), and
 * never changed; reads are by the indexes of the tables.
 */
/**
 * The reviews a rating needs to count (the owner, 2026-11-02): 9.0 of two guests says nothing; a
 * hotel with fewer is neither shown with its rating nor put first.
 */
export const MIN_RATING_REVIEWS = 20;

/**
 * Whether the hotel of an offer is rated `score` tenths at least on its page with reviews, by
 * MIN_RATING_REVIEWS guests at least: the row
 * of `hotel_links` of its key (`<supplier_id>:<external_id>`, the hotel's or its twin's).
 */
const preferredFirst = (score: number) => sql`coalesce((
  select l.review_score >= ${score} and coalesce(l.review_count, 0) >= ${MIN_RATING_REVIEWS} from hotel_links l
  where l.supplier_id::text = split_part(coalesce(${offers.hotelKey}, ${offers.supplierId}::text || ':' || ${offers.hotelExternalId}), ':', 1)
    and l.external_id = split_part(coalesce(${offers.hotelKey}, ${offers.supplierId}::text || ':' || ${offers.hotelExternalId}), ':', 2)
), false)`;

@Injectable()
export class SearchStore {
  constructor(
    @InjectDb() private readonly db: Db,
    @Inject(DATABASE_POOL) private readonly pool: pg.Pool,
  ) {}

  /** Stores the search and its offers (`rank` 1, 2, … in the given order). */
  async save(record: SearchRecord): Promise<Search> {
    return withTransaction(this.pool, async (tx) => {
      const [search] = await tx
        .insert(searches)
        .values({
          managerId: record.managerId ?? null,
          conversationId: record.conversationId ?? null,
          query: record.query,
          queryHash: record.queryHash,
          partial: record.partial,
          resultCount: record.offers.length,
          supplierResults: record.supplierResults,
          durationMs: record.durationMs,
        })
        .returning();
      for (let start = 0; start < record.offers.length; start += SEARCH_WRITE_BATCH) {
        const batch = record.offers.slice(start, start + SEARCH_WRITE_BATCH);
        await tx.insert(offers).values(
          batch.map((offer, index) => ({
            ...offer,
            searchId: search!.id,
            rank: start + index + 1,
          })),
        );
      }
      return search!;
    });
  }

  /**
   * The latest complete search of the request (by `queryHash`) made within `maxAgeMs`, counted by
   * the database's clock; undefined when there is none. A partial one is never reused.
   */
  async findReusable(queryHash: string, maxAgeMs: number): Promise<Search | undefined> {
    const [search] = await this.db
      .select()
      .from(searches)
      .where(
        and(
          eq(searches.queryHash, queryHash),
          eq(searches.partial, false),
          gt(searches.createdAt, sql`now() - make_interval(secs => ${maxAgeMs / 1_000})`),
        ),
      )
      .orderBy(desc(searches.createdAt))
      .limit(1);
    return search;
  }

  async findSearch(id: string): Promise<Search | undefined> {
    const [search] = await this.db.select().from(searches).where(eq(searches.id, id)).limit(1);
    return search;
  }

  /**
   * The currencies of a search's offers, each with whether its offers had a som rate when they were
   * found (stage 4, part 7): one read by the index of the offers of a search.
   */
  async currencies(searchId: string): Promise<{ currency: string; rated: boolean }[]> {
    return this.db
      .select({
        currency: offers.currency,
        rated: sql<boolean>`bool_and(${offers.fxRate} is not null)`,
      })
      .from(offers)
      .where(eq(offers.searchId, searchId))
      .groupBy(offers.currency);
  }

  /**
   * Page `page` (from 1) of a search's offers, `size` to a page, cheapest first. With
   * `distinctHotels` (stage 6, part 5c: the AI's page) — the best offer of each hotel only, by
   * `hotel_key` (an offer without one is its own hotel): the ranks of the best offers come from one
   * grouped read of the search's offers (by the index of the search), then the page of them.
   * `preferScore` (part 5i — the owner: «в первую очередь предлагал отели с рейтингом от 8») — the
   * hotels whose guests rate them that high at least (`hotel_links.review_score`, tenths) first,
   * each group by its rank. `distinctDates` (stage 9, part 1: the search of one hotel) — the best
   * offer of each date of the departure, the dates in their order.
   */
  async page(
    searchId: string,
    page: number,
    size: number,
    options: { distinctHotels?: boolean; preferScore?: number; distinctDates?: boolean } = {},
  ): Promise<StoredOffer[]> {
    if (!(page >= 1 && size >= 1)) {
      throw new RangeError(`a page and its size start at 1 (page ${page}, size ${size})`);
    }
    const first = (page - 1) * size + 1;
    if (options.distinctDates === true) {
      return this.db
        .select({ ...getTableColumns(offers), supplierCode: suppliers.code })
        .from(offers)
        .innerJoin(suppliers, eq(suppliers.id, offers.supplierId))
        .where(
          and(
            eq(offers.searchId, searchId),
            sql`${offers.rank} in (select min(o.rank) from offers o where o.search_id = ${searchId} group by o.check_in)`,
          ),
        )
        .orderBy(asc(offers.checkIn), asc(offers.rank))
        .limit(size)
        .offset(first - 1);
    }
    if (options.distinctHotels === true) {
      return this.db
        .select({ ...getTableColumns(offers), supplierCode: suppliers.code })
        .from(offers)
        .innerJoin(suppliers, eq(suppliers.id, offers.supplierId))
        .where(
          and(
            eq(offers.searchId, searchId),
            sql`${offers.rank} in (select min(o.rank) from offers o where o.search_id = ${searchId} group by coalesce(o.hotel_key, o.supplier_id::text || ':' || o.hotel_external_id))`,
          ),
        )
        .orderBy(
          ...(options.preferScore === undefined
            ? []
            : [sql`${preferredFirst(options.preferScore)} desc`]),
          asc(offers.rank),
        )
        .limit(size)
        .offset(first - 1);
    }
    return this.db
      .select({ ...getTableColumns(offers), supplierCode: suppliers.code })
      .from(offers)
      .innerJoin(suppliers, eq(suppliers.id, offers.supplierId))
      .where(and(eq(offers.searchId, searchId), between(offers.rank, first, first + size - 1)))
      .orderBy(asc(offers.rank));
  }

  /** The offer with its supplier's code and name, by its id: the card of the tour. */
  async findOfferCard(id: string): Promise<OfferCardRow | undefined> {
    const [offer] = await this.db
      .select({
        ...getTableColumns(offers),
        supplierCode: suppliers.code,
        supplierName: suppliers.name,
      })
      .from(offers)
      .innerJoin(suppliers, eq(suppliers.id, offers.supplierId))
      .where(eq(offers.id, id))
      .limit(1);
    return offer;
  }

  /**
   * The lowest price of each date of the departure among the offers of a search (stage 6, part 5i:
   * the AI finds the best dates of a month), by the date and the currency, in the order of the
   * dates.
   */
  async datePrices(
    searchId: string,
  ): Promise<{ checkIn: string; price: number; currency: string }[]> {
    return this.db
      .select({
        checkIn: offers.checkIn,
        price: sql<number>`min(${offers.price})`.mapWith(Number),
        currency: offers.currency,
      })
      .from(offers)
      .where(eq(offers.searchId, searchId))
      .groupBy(offers.checkIn, offers.currency)
      .orderBy(asc(offers.checkIn), asc(offers.currency));
  }

  async findOffer(id: string): Promise<StoredOffer | undefined> {
    const [offer] = await this.db
      .select({ ...getTableColumns(offers), supplierCode: suppliers.code })
      .from(offers)
      .innerJoin(suppliers, eq(suppliers.id, offers.supplierId))
      .where(eq(offers.id, id))
      .limit(1);
    return offer;
  }
}
