import { createHash } from 'node:crypto';
import {
  type ChildPlaces,
  type OfferSummary,
  type SearchQuery,
  type SearchSupplierStatus,
  SETTINGS,
  type SupplierErrorKind,
} from '@amin/contracts';
import { Inject, Injectable } from '@nestjs/common';
import { InjectPinoLogger } from 'nestjs-pino';
import type { Search } from '../db/schema.js';
import { HotelLinks } from '../hotels/hotel-links.js';
import { settingOf } from '../settings/setting-value.js';
import { SettingsService } from '../settings/settings.service.js';
import { SupplierError } from '../suppliers/supplier-error.js';
import { SuppliersService } from '../suppliers/suppliers.service.js';
import type { SupplierOffer } from '../suppliers/travel-supplier.js';
import { fittingVariants } from './fitting-list.js';
import { detailsFit, type FlightAsk, flightKey } from './flight-filter.js';
import { normalizeName } from './search-plan.js';
import { dropRoomOnly, onlyRoomOnly } from './room-only.js';
import { compareOffers, hotelKeyOf, keepsOffer, toOfferRecord } from './search-results.js';
import { type OfferRecord, SearchStore, type StoredOffer, toOfferSummary } from './search-store.js';
import { SEARCH_DEADLINE } from './search-deadline.js';

/*
 * The variants of a hotel for the AI (stage 6, part 5e; the owner's case of 2026-10-28: Milana
 * Beach Resort & Spa 4*, Phu Quoc, 17.12.2026, 7 nights, 2 adults and a child — Kompas sells a
 * garden bungalow at 2 296 USD, a sea-view bungalow at 2 355 USD and other placements up to
 * 2 583 USD; the search, `PARTITION_PRICE=32`, keeps the cheapest row of the hotel only, and the
 * AI told the customer the price of the sea view was unknown). When the customer asks of another
 * room, view, placement or meal of a hotel shown, the supplier is asked for every variant of that
 * hotel for the same date, nights and party (the request of a recheck, `PARTITION_PRICE=63`;
 * reference, section 8, questions 10 and 13), the variants are stored as a search of their own —
 * a list of its own to the conversation, numbered №1, №2, … afresh (part 5d: a list is one
 * search) — and reused for `search.cacheMinutes`, like any search. Nothing here is a customer's.
 */

/**
 * The most variants the AI is given of one hotel (the rest stay stored, `total` says how many):
 * with the list of hotels before it (`search.offersForAi`, 8) they fit the turn's message
 * (SHOWN_OFFERS_IN_CONTEXT, 24). At Kompas a hotel has 4–8 rows under `PARTITION_PRICE=63`;
 * with a child, the placements add a few.
 */
export const HOTEL_VARIANTS_FOR_AI = SETTINGS['search.hotelVariants'].default;

export interface HotelVariantsOptions {
  /**
   * The conversation whose AI asks (`searches.conversation_id`, stage 4); none in the test chat.
   * Stored with the search that runs; a search the cache gives back stays the earlier one's.
   */
  conversationId?: string;
  /**
   * The flight the customer asked for (stage 10, part 34c: `get_hotel_variants.airline`): only the
   * rows of its tours (detailsFit), under a key of their own.
   */
  flight?: FlightAsk;
  /**
   * The customer asked for the variants without a meal (stage 10, part 42: `get_hotel_variants`
   * with `room_only`, a search of a family with `RO`): kept; none — left out, unless nothing else.
   */
  roomOnly?: boolean;
  /**
   * How long a search of the variants is reused, instead of `search.cacheMinutes`: the study of a
   * family's list (stage 10, part 49: `search.studyCacheMinutes`). 0 — not reused.
   */
  reuseMinutes?: number;
  /**
   * Only the variants that hold the party of the search, by the places of its children (stage 10,
   * part 92: fittingVariants; the dialogue of 2026-12-10 — «А есть с доп кроватью?» answered with
   * four rooms `No EXB`); none — every variant, as before.
   */
  places?: ChildPlaces;
}

/** The key of the variants of a hotel: one search per supplier, hotel, date, nights and party. */
export interface HotelVariantsKey {
  supplierId: string;
  /** The departure city of the search (stage 9, part 6): one supplier sells a hotel from several. */
  departure: string;
  hotelExternalId: string;
  checkIn: string;
  nights: number;
  adults: number;
  childrenAges: readonly number[];
  /** The flight asked (flightKey; stage 10, part 34c); none — the key as before. */
  flight?: readonly string[];
  /** The variants without a meal kept (stage 10, part 42); none — left out, a key of its own. */
  roomOnly?: boolean;
}

/**
 * What the variants came to: `found` — the search of the variants (new, or the cache's within
 * `search.cacheMinutes`: `cached`), its first HOTEL_VARIANTS_FOR_AI offers cheapest first and how
 * many there are in all (none at all when the supplier answered with nothing sellable);
 * `unknown_offer` — no such offer (gone with its search); `failed` — the supplier was not asked
 * (switched off, not configured, without the capability: `unavailable`) or failed (its error).
 */
export type HotelVariantsResult =
  | {
      kind: 'found';
      searchId: string;
      cached: boolean;
      total: number;
      offers: OfferSummary[];
      /** The city of the departure of the search (stage 6, part 5g: the head of the list). */
      departure?: string;
      /** Every variant is without a meal (stage 10, part 42): the tool tells it first. */
      onlyRoomOnly?: true;
      /** How many variants do not hold the party (`HotelVariantsOptions.places`; stage 10, part 92). */
      notFitting?: number;
    }
  | { kind: 'unknown_offer' }
  | { kind: 'failed'; error: SupplierErrorKind };

/** The search of the variants of a hotel (`storedVariants`), or why there is none. */
export type StoredVariants =
  { kind: 'found'; search: Search; cached: boolean } | { kind: 'failed'; error: SupplierErrorKind };

/** Where HotelVariants writes its lines (ids, codes and numbers). PinoLogger fits it. */
export interface HotelVariantsLogger {
  info(fields: Record<string, unknown>, message: string): void;
}

/** The variants as nobody has them: what the tools get where there is no service (tests). */
export const NO_HOTEL_VARIANTS: Pick<HotelVariants, 'variantsOf'> = {
  variantsOf: () => Promise.resolve({ kind: 'failed', error: 'unavailable' }),
};

/**
 * The `query_hash` of the search of the variants: SHA-256 of the key under a mark of its own, so
 * it never meets the hash of a customer's request (`queryHash`) and the cache of the search finds
 * the variants of the same departure city, hotel, date, nights and party only. The ages in any order.
 */
export function variantsHash(key: HotelVariantsKey): string {
  const canonical = JSON.stringify([
    'hotel_variants',
    key.supplierId,
    normalizeName(key.departure),
    key.hotelExternalId,
    key.checkIn,
    key.nights,
    key.adults,
    [...key.childrenAges].sort((a, b) => a - b),
    // The flight asked (stage 10, part 34c); none — the hash of before.
    ...(key.flight === undefined || key.flight.length === 0 ? [] : [['flight', ...key.flight]]),
    // The variants without a meal left out (stage 10, part 42); kept — the hash of before.
    ...(key.roomOnly === true ? [] : ['no_room_only']),
  ]);
  return createHash('sha256').update(canonical).digest('hex');
}

/**
 * The query stored with the variants (`searches.query`): the departure city and the country of
 * the search the offer came from, the offer's date, nights and party; no resorts, meals, stars or
 * budget — a sea view over the budget is still what the customer asked about.
 */
export function variantsQuery(
  parent: Pick<SearchQuery, 'departure' | 'country'>,
  offer: Pick<StoredOffer, 'checkIn' | 'nights' | 'adults' | 'childrenAges'>,
): SearchQuery {
  return {
    departure: parent.departure,
    country: parent.country,
    resorts: [],
    checkIn: { from: offer.checkIn, to: offer.checkIn },
    nights: { from: offer.nights, to: offer.nights },
    adults: offer.adults,
    childrenAges: [...offer.childrenAges],
    meals: [],
    stars: [],
  };
}

/**
 * The variants without the twins of the same room, meal and placement (`offers.raw.placement`:
 * with and without an extra bed are two placements, so both stay): under `PARTITION_PRICE=63` a
 * SAMO installation may answer a row per tour (another flight) of one room — of those the first
 * stays, the cheapest, as `records` are sorted by price. Compared by `normalizeName`.
 */
export function uniqueVariants(records: readonly OfferRecord[]): OfferRecord[] {
  const seen = new Set<string>();
  const kept: OfferRecord[] = [];
  for (const record of records) {
    const placement = record.raw['placement'];
    const key = [
      normalizeName(record.room),
      normalizeName(record.meal),
      typeof placement === 'string' ? normalizeName(placement) : '',
    ].join('|');
    if (seen.has(key)) continue;
    seen.add(key);
    kept.push(record);
  }
  return kept;
}

@Injectable()
export class HotelVariants {
  constructor(
    private readonly store: SearchStore,
    @Inject(SuppliersService)
    private readonly suppliers: Pick<SuppliersService, 'findById' | 'adapterFor'>,
    @Inject(SettingsService) private readonly settings: Pick<SettingsService, 'get'>,
    @InjectPinoLogger(HotelVariants.name) private readonly logger: HotelVariantsLogger,
    // Null — the setting `search.deadlineSeconds` (stage 10, part 40); a test's number.
    @Inject(SEARCH_DEADLINE) private readonly deadlineMs: number | null,
    @Inject(HotelLinks) private readonly links: Pick<HotelLinks, 'linksFor'>,
  ) {}

  /**
   * The variants of the hotel of the offer `offerId` for its date, nights and party: the search of
   * the cache when one is fresh (`search.cacheMinutes`), otherwise one request to the offer's
   * supplier (within SEARCH_DEADLINE_MS, under the supplier's own limits of time and of requests
   * at a time), its rows of that hotel that can be sold (`keepsOffer`), cheapest first, one per
   * room, meal and placement, keyed by the hotel the offer stands for (`hotel_key`), stored as a
   * search of the conversation. The links of the hotel come with the results as they do for a
   * search of the AI (`ensure`: the search of a missing one is queued).
   */
  async variantsOf(
    offerId: string,
    options: HotelVariantsOptions = {},
  ): Promise<HotelVariantsResult> {
    const offer = await this.store.findOffer(offerId);
    if (offer === undefined) return { kind: 'unknown_offer' };
    const parent = await this.store.findSearch(offer.searchId);
    if (parent === undefined) return { kind: 'unknown_offer' };
    const found = await this.storedVariants(offer, parent, options);
    return found.kind === 'found'
      ? this.#results(found.search, found.cached, options.places)
      : found;
  }

  /**
   * The search of the variants of the hotel of `offer`, an offer of the search `parent`, as
   * `variantsOf` makes or reuses it — the AI's search studies the hotels of a family's list by it
   * (stage 9, part 6: OfferStudy). `signal` — the caller's deadline, besides SEARCH_DEADLINE_MS.
   */
  async storedVariants(
    offer: StoredOffer,
    parent: Pick<Search, 'query'>,
    options: HotelVariantsOptions & { signal?: AbortSignal } = {},
  ): Promise<StoredVariants> {
    const started = performance.now();
    const hash = variantsHash({
      supplierId: offer.supplierId,
      departure: parent.query.departure,
      hotelExternalId: offer.hotelExternalId,
      checkIn: offer.checkIn,
      nights: offer.nights,
      adults: offer.adults,
      childrenAges: offer.childrenAges,
      ...(options.flight === undefined ? {} : { flight: flightKey(options.flight) }),
      ...(options.roomOnly === true ? { roomOnly: true } : {}),
    });
    const cacheMinutes = options.reuseMinutes ?? (await this.settings.get('search.cacheMinutes'));
    if (cacheMinutes > 0) {
      const earlier = await this.store.findReusable(hash, cacheMinutes * 60_000);
      if (earlier) return { kind: 'found', search: earlier, cached: true };
    }
    const supplier = await this.suppliers.findById(offer.supplierId);
    const adapter = supplier?.enabled === true ? this.suppliers.adapterFor(supplier) : undefined;
    if (
      supplier === undefined ||
      adapter?.listHotelVariants === undefined ||
      !adapter.capabilities.has('hotelVariants')
    ) {
      this.logger.info(
        { offerId: offer.id, supplier: offer.supplierCode, error: 'unavailable' },
        'hotel variants not asked',
      );
      return { kind: 'failed', error: 'unavailable' };
    }
    const own = AbortSignal.timeout(
      this.deadlineMs ?? (await this.settings.get('search.deadlineSeconds')) * 1_000,
    );
    const deadline = options.signal === undefined ? own : AbortSignal.any([own, options.signal]);
    let rows: SupplierOffer[];
    try {
      ({ items: rows } = await adapter.listHotelVariants(
        {
          externalId: offer.externalOfferId,
          price: offer.price,
          currency: offer.currency,
          request: offer.request,
        },
        { signal: deadline },
      ));
    } catch (error) {
      // The supplier's failure, or our deadline; anything else is ours and fails the call.
      const code: SupplierErrorKind | undefined =
        error instanceof SupplierError ? error.code : deadline.aborted ? 'timeout' : undefined;
      if (code === undefined) throw error;
      this.logger.info(
        { offerId: offer.id, supplier: supplier.code, error: code },
        'hotel variants failed',
      );
      return { kind: 'failed', error: code };
    }
    const rates = await this.settings.get('business.kgsRates');
    const query = variantsQuery(parent.query, offer);
    const records: OfferRecord[] = [];
    for (const row of rows) {
      if (row.hotelExternalId !== offer.hotelExternalId) continue;
      // The flight asked (stage 10, part 34c): a row of another tour is no variant of it.
      if (options.flight !== undefined && !detailsFit(row.details, options.flight)) continue;
      const record = toOfferRecord(row, offer.supplierId, query, rates);
      if (keepsOffer(row, record, query, rates)) records.push(record);
    }
    records.sort(compareOffers);
    // The hotel the offer stands for (part 5c): the variants are its, twin or not.
    const hotelKey = offer.hotelKey ?? hotelKeyOf(offer.supplierId, offer.hotelExternalId);
    for (const record of records) record.hotelKey = hotelKey;
    // Without a meal (stage 10, part 42): left out unless asked, or kept as all there is.
    const unique = uniqueVariants(records);
    const variants = options.roomOnly === true ? unique : dropRoomOnly(unique).kept;
    const status: SearchSupplierStatus = {
      supplier: supplier.code,
      name: supplier.name,
      outcome: 'ok',
      requests: 1,
      offers: variants.length,
      narrowed: false,
      error: null,
      busy: false,
      skipReason: null,
    };
    const search = await this.store.save({
      ...(options.conversationId === undefined ? {} : { conversationId: options.conversationId }),
      query,
      queryHash: hash,
      partial: false,
      supplierResults: [status],
      durationMs: Math.round(performance.now() - started),
      offers: variants,
    });
    this.logger.info(
      {
        offerId: offer.id,
        searchId: search.id,
        supplier: supplier.code,
        rows: rows.length,
        variants: variants.length,
        durationMs: search.durationMs,
      },
      'hotel variants done',
    );
    return { kind: 'found', search, cached: false };
  }

  /**
   * The first `search.hotelVariants` offers of the search of the variants (HOTEL_VARIANTS_FOR_AI by
   * default), with the links of the hotel.
   */
  async #results(
    search: Search,
    cached: boolean,
    places: ChildPlaces | undefined,
  ): Promise<HotelVariantsResult> {
    const count = await settingOf(this.settings, 'search.hotelVariants');
    // Of the party (stage 10, part 92): every variant read, those that hold it kept.
    const fitting =
      places === undefined
        ? undefined
        : fittingVariants(
            await this.store.page(search.id, 1, Math.max(count, search.resultCount)),
            {
              adults: search.query.adults,
              childrenAges: search.query.childrenAges,
              ownBedFrom: await settingOf(this.settings, 'search.ownBedFromAge'),
              places,
            },
            count,
          );
    const offers = fitting?.offers ?? (await this.store.page(search.id, 1, count));
    const links = await this.links.linksFor(offers, { ensure: true });
    return {
      kind: 'found',
      searchId: search.id,
      cached,
      total: search.resultCount,
      departure: search.query.departure,
      ...(onlyRoomOnly(offers) ? { onlyRoomOnly: true as const } : {}),
      ...(fitting === undefined ? {} : { notFitting: fitting.notFitting }),
      offers: offers.map((offer) =>
        toOfferSummary(
          offer,
          links.get(offer.id)?.hotel ?? null,
          links.get(offer.id)?.tour ?? null,
        ),
      ),
    };
  }
}
