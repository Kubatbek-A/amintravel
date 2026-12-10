import {
  type OfferSummary,
  type SearchQuery,
  SETTINGS,
  type StoredSupplierStatus,
} from '@amin/contracts';
import { Inject, Injectable } from '@nestjs/common';
import { and, asc, between, desc, eq, getTableColumns, gt, inArray, sql } from 'drizzle-orm';
import type pg from 'pg';
import { type Db, withTransaction } from '../db/client.js';
import { DATABASE_POOL, InjectDb } from '../db/database.module.js';
import type { TourGroup } from './flight-filter.js';
import { CHARGES_RAW_KEY, type OfferCharges } from './offer-charges.js';
import type { TripRank } from './holiday-direction.js';
import {
  type NewOffer,
  type Offer,
  offers,
  type Search,
  searches,
  supplierHotels,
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
  /** With what each supplier's answers held, of the page's search (stage 10, part 83). */
  supplierResults: StoredSupplierStatus[];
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
 * A stored offer as a record to store again (stage 9, part 6: the AI's list of a family, of the
 * variants of the hotels studied, stored as a search of its own).
 */
export function offerRecordOf(offer: StoredOffer): OfferRecord {
  return {
    supplierId: offer.supplierId,
    externalOfferId: offer.externalOfferId,
    request: offer.request,
    hotelExternalId: offer.hotelExternalId,
    hotelName: offer.hotelName,
    resortExternalId: offer.resortExternalId,
    resortName: offer.resortName,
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
    fxRate: offer.fxRate,
    hotelAvailability: offer.hotelAvailability,
    flightThere: offer.flightThere,
    flightBack: offer.flightBack,
    instantConfirmation: offer.instantConfirmation,
    raw: offer.raw,
    hotelKey: offer.hotelKey,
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
export const MIN_RATING_REVIEWS = SETTINGS['search.minReviews'].default;

/**
 * The key of the hotel of an offer in code, as hotelKeyOfOffer in SQL (stage 10, part 93: the
 * hotels the customer saw, left out of «а ещё какие есть?»).
 */
export const offerHotelKey = (
  offer: Pick<StoredOffer, 'hotelKey' | 'supplierId' | 'hotelExternalId'>,
): string => offer.hotelKey ?? `${offer.supplierId}:${offer.hotelExternalId}`;

const hotelKeyOfOffer = sql<string>`coalesce(${offers.hotelKey}, ${offers.supplierId}::text || ':' || ${offers.hotelExternalId})`;

/**
 * Whether the hotel of an offer is rated `score` tenths at least on its page with reviews, by
 * `minReviews` guests at least (`search.minReviews`) (the owner, part 5i: «отели с рейтингом от 8»): the row
 * of `hotel_links` of its key (`<supplier_id>:<external_id>`, the hotel's or its twin's).
 */
const ratedAtLeast = (score: number, minReviews: number) => sql`coalesce((
  select l.review_score >= ${score} and coalesce(l.review_count, 0) >= ${minReviews} from hotel_links l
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
   * The offers the AI's list is picked from (stage 9, part 3: pickOffers): the `perHotel` cheapest
   * offers of each hotel, by `hotel_key` (an offer without one is its own hotel), `max` at most,
   * cheapest first; `rated` — the guests rate the hotel `score` tenths at least, by enough of them
   * (the rating the list of stage 6, part 5i put first). `alsoHotels` (stage 10, part 1: the hotels
   * of the agency's list, dearer than most) — the `perHotel` cheapest offers of these hotels too,
   * beyond `max`; the order by price stays. `alsoRanks` (stage 10, part 34a: the trips that hold the
   * holiday asked, heldRanks) — these offers too, beyond `max`.
   */
  async aiCandidates(
    searchId: string,
    options: {
      perHotel: number;
      max: number;
      score: number;
      /** The reviews a rating needs (`search.minReviews`); none — MIN_RATING_REVIEWS. */
      minReviews?: number;
      alsoHotels?: readonly string[];
      alsoRanks?: readonly number[];
    },
  ): Promise<(StoredOffer & { rated: boolean })[]> {
    const cheapest = await this.#candidates(searchId, options).limit(options.max);
    const also = options.alsoHotels ?? [];
    const ranks = options.alsoRanks ?? [];
    if (also.length === 0 && ranks.length === 0) return cheapest;
    const more = [
      ...(also.length === 0
        ? []
        : await this.#candidates(searchId, options).where(
            and(
              this.#candidatesOf(searchId, options.perHotel),
              inArray(hotelKeyOfOffer, [...also]),
            ),
          )),
      ...(ranks.length === 0
        ? []
        : await this.#candidates(searchId, options).where(
            and(eq(offers.searchId, searchId), inArray(offers.rank, [...ranks])),
          )),
    ];
    const byId = new Map(cheapest.map((offer) => [offer.id, offer]));
    for (const offer of more) byId.set(offer.id, offer);
    return [...byId.values()].sort((one, other) => one.rank - other.rank);
  }

  /**
   * Every trip of a search by its rank, cheapest first (stage 10, part 34a: heldRanks): its hotel
   * (`hotel_key`, else the supplier's own), its departure and nights.
   */
  async trips(searchId: string): Promise<TripRank[]> {
    return this.db
      .select({
        rank: offers.rank,
        hotel: hotelKeyOfOffer,
        checkIn: offers.checkIn,
        nights: offers.nights,
      })
      .from(offers)
      .where(eq(offers.searchId, searchId))
      .orderBy(asc(offers.rank));
  }

  /**
   * The tours of a search's offers (stage 10, part 34b: flightsOfGroups — the charters of the whole
   * search, not of its list): each name of a tour with the mark of a scheduled flight (`raw`), and
   * the hotels of its offers.
   */
  async tourGroups(searchId: string): Promise<TourGroup[]> {
    const tour = sql<string | null>`${offers.raw}->>'tour'`;
    const regular = sql<boolean | null>`(${offers.raw}->>'regularFlight')::boolean`;
    return this.db
      .select({ tour, regular, hotels: sql<string[]>`array_agg(distinct ${hotelKeyOfOffer})` })
      .from(offers)
      .where(eq(offers.searchId, searchId))
      .groupBy(tour, regular);
  }

  /**
   * The hotels of a search by their names (stage 10, part 1: matched with the agency's list): each
   * key of a hotel with each name its offers give it and the Latin name of its catalog's row (a
   * supplier may name it in Russian), in the order of the keys and the names.
   */
  async hotelNames(searchId: string): Promise<{ key: string; name: string }[]> {
    const rows = await this.db
      .selectDistinct({
        key: hotelKeyOfOffer,
        name: offers.hotelName,
        latinName: supplierHotels.latinName,
      })
      .from(offers)
      .leftJoin(
        supplierHotels,
        and(
          eq(supplierHotels.supplierId, offers.supplierId),
          eq(supplierHotels.externalId, offers.hotelExternalId),
        ),
      )
      .where(eq(offers.searchId, searchId))
      .orderBy(hotelKeyOfOffer, offers.hotelName);
    return rows.flatMap(({ key, name, latinName }) =>
      latinName === null || latinName === name
        ? [{ key, name }]
        : [
            { key, name },
            { key, name: latinName },
          ],
    );
  }

  /** The offers among the `perHotel` cheapest of their hotel, cheapest first, with `rated`. */
  #candidates(searchId: string, options: { perHotel: number; score: number; minReviews?: number }) {
    return this.db
      .select({
        ...getTableColumns(offers),
        supplierCode: suppliers.code,
        rated: sql<boolean>`${ratedAtLeast(options.score, options.minReviews ?? MIN_RATING_REVIEWS)}`,
      })
      .from(offers)
      .innerJoin(suppliers, eq(suppliers.id, offers.supplierId))
      .where(this.#candidatesOf(searchId, options.perHotel))
      .orderBy(asc(offers.rank))
      .$dynamic();
  }

  #candidatesOf(searchId: string, perHotel: number) {
    return and(
      eq(offers.searchId, searchId),
      sql`${offers.rank} in (select ranked.rank from (select o.rank, row_number() over (partition by coalesce(o.hotel_key, o.supplier_id::text || ':' || o.hotel_external_id) order by o.rank) as place from offers o where o.search_id = ${searchId}) ranked where ranked.place <= ${perHotel})`,
    );
  }

  /**
   * Page `page` (from 1) of a search's offers, `size` to a page, cheapest first. With
   * `distinctDates` (stage 9, part 1: the search of one hotel) — the best offer of each date of the
   * departure, the dates in their order.
   */
  async page(
    searchId: string,
    page: number,
    size: number,
    options: { distinctDates?: boolean } = {},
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

  /**
   * The required extras and the total of offers (stage 10, part 41: OfferContents.chargesFor), kept
   * in each one's `raw` under CHARGES_RAW_KEY, the rest of it as it is: the turns after read the
   * total of a variant from its offer. An offer gone with its search — nothing.
   */
  async keepCharges(charges: ReadonlyMap<string, OfferCharges>): Promise<void> {
    for (const [id, one] of charges) {
      await this.db
        .update(offers)
        .set({ raw: sql`${offers.raw} || ${JSON.stringify({ [CHARGES_RAW_KEY]: one })}::jsonb` })
        .where(
          and(
            eq(offers.id, id),
            // A worse answer (not every room) never replaces a complete one kept before.
            one.complete
              ? sql`true`
              : sql`coalesce((${offers.raw}->${CHARGES_RAW_KEY}->>'complete')::boolean, false) = false`,
          ),
        );
    }
  }

  /**
   * The offers of `ids`, in no order (stage 10, part 42: the variants the search of a room studied);
   * an id gone — not there.
   */
  async offersByIds(ids: readonly string[]): Promise<StoredOffer[]> {
    if (ids.length === 0) return [];
    return this.db
      .select({ ...getTableColumns(offers), supplierCode: suppliers.code })
      .from(offers)
      .innerJoin(suppliers, eq(suppliers.id, offers.supplierId))
      .where(inArray(offers.id, [...ids]));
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
