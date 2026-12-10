import { Inject, Injectable } from '@nestjs/common';
import { and, eq, sql } from 'drizzle-orm';
import { InjectPinoLogger } from 'nestjs-pino';
import type { Db } from '../db/client.js';
import { InjectDb } from '../db/database.module.js';
import {
  type HotelDetailsSource,
  type StoredHotelAmenity,
  type StoredHotelPhoto,
  type StoredHotelRoom,
  supplierHotelDetails,
  suppliers,
} from '../db/schema.js';
import { HOTEL_PAGES_SUPPLIER, HotelMatches } from '../hotels/hotel-matches.js';
import { HOTEL_PAGE_TTL_MS, KompasPageError, KompasPages } from '../hotels/kompas-pages.js';
import { SettingsService } from '../settings/settings.service.js';
import { SupplierError } from '../suppliers/supplier-error.js';
import { SuppliersService } from '../suppliers/suppliers.service.js';
import type { SupplierHotelDetails } from '../suppliers/travel-supplier.js';

/*
 * The description of a hotel (stage 5, part 6): what the AI's `get_offer_details` and the card of
 * a tour show of a hotel beyond the offer. Since stage 6, part 5c it is read for the hotel that
 * stands for the offer's (HotelMatches: the twin at Kompas of a hotel of Crystal Bay, else the
 * hotel itself), and it comes first from the page of the hotel at kompastour.com (KompasPages,
 * `source` = 'page', kept HOTEL_PAGE_TTL_MS), then — as before — from the supplier's API (SAMO
 * `Hotels_DETAILS`, kept a week, only where an administrator switched it on). A caller never waits
 * longer than it says; the web role never reads a page itself (mode `queue`).
 */

/** A row of the supplier's API is used this long after its answer (spec, section 6: once a week a hotel). */
export const HOTEL_DETAILS_TTL_MS = 7 * 24 * 60 * 60 * 1_000;
/** After a failed request for a hotel, the next one waits this long (per process). */
export const HOTEL_DETAILS_RETRY_MS = 10 * 60 * 1_000;
/**
 * After the supplier refused the method itself (`auth`, or `bad_request` from the supplier), none
 * of its hotels is asked for this long (per process): the refusal does not repeat on every question.
 */
export const HOTEL_DETAILS_REFUSED_MS = 60 * 60 * 1_000;
/** How long the AI's tool waits for a hotel not in the table yet; the request goes on after it. */
export const HOTEL_DETAILS_AI_WAIT_MS = 4_000;
/** How long the card of a tour waits: less than the supplier's request time by default (15 s). */
export const HOTEL_DETAILS_CARD_WAIT_MS = 12_000;
/** How long the job `hotel.page` waits for a page (a request has 15 s, a turn before it 2 s). */
export const HOTEL_DETAILS_JOB_WAIT_MS = 20_000;
/** Hotels whose last failure is remembered, at most; the oldest is forgotten first. */
const FAILURES_KEPT = 1_000;

/** The hotel of an offer: its supplier and the supplier's id of it. */
export interface HotelRef {
  supplierId: string;
  hotelExternalId: string;
}

/**
 * How a caller may get a description that is not in the table: `read` — read now, waiting at
 * most `waitMs` (the worker: the AI's tool, the job `hotel.page`); `queue` — put the reading in
 * the queue of the worker and answer with what there is (the web role: the card of a tour);
 * `kept` — as `queue`, but the supplier's API is never asked (stage 10, part 90: the descriptions of
 * every hotel of a search looked through at once — what is kept, the pages of Kompas queued).
 */
export type HotelDetailsMode = 'read' | 'queue' | 'kept';

/**
 * What is known of a hotel: `found` — the texts (plain text), the address and features (stage 5,
 * part 6b), the photos (`https://` links), and (stage 6, part 5c) where it came from, the rooms
 * and the notes of the page; `none` — nothing is known of it (the supplier has nothing, the page
 * is gone); `off` — not asked (the supplier or its descriptions switched off, not configured, no
 * page known); `unavailable` — not read now (a failure, a refusal, no answer in time, or the
 * reading is queued): maybe later.
 */
export type HotelInfo =
  | {
      status: 'found';
      description: string | null;
      location: string | null;
      transfer: string | null;
      /** Its address, one line. */
      address: string | null;
      /** What it has, as the supplier lists it: «Бассейн: Открытый бассейн». */
      amenities: StoredHotelAmenity[];
      photos: StoredHotelPhoto[];
      /** When the supplier gave it. */
      fetchedAt: Date;
      source: HotelDetailsSource;
      /** The rooms of the page; none from the supplier's API. */
      rooms: StoredHotelRoom[];
      /** The notes of the page (check-in, check-out, a deposit); null from the API. */
      notes: string | null;
    }
  | { status: 'none' | 'off' | 'unavailable' };

/** The descriptions as nobody has them: what the tools get where there is no service (tests). */
export const NO_HOTEL_DETAILS: Pick<HotelDetails, 'forOffer'> = {
  forOffer: () => Promise.resolve({ status: 'off' }),
};

const OFF: HotelInfo = { status: 'off' };
const NONE: HotelInfo = { status: 'none' };
const UNAVAILABLE: HotelInfo = { status: 'unavailable' };
const LATE = Symbol('late');

/** Where the service writes its line of a failure. PinoLogger fits it. */
export interface HotelDetailsLogger {
  warn(fields: Record<string, unknown>, message: string): void;
}

/** `promise`, or LATE when it takes longer than `ms`; it goes on either way. It never rejects. */
function within<T>(promise: Promise<T>, ms: number): Promise<T | typeof LATE> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(LATE), ms);
    void promise.then((value) => {
      clearTimeout(timer);
      resolve(value);
    });
  });
}

/**
 * What the supplier's answer says: `found` when it has a text, the address, a feature or a photo
 * (Crystal Bay gives the address and the features of hotels it has no description of); `none`
 * otherwise.
 */
function infoOf(details: SupplierHotelDetails | undefined, fetchedAt: Date): HotelInfo {
  if (details === undefined) return NONE;
  const description = details.description ?? null;
  const location = details.location ?? null;
  const transfer = details.transfer ?? null;
  const address = details.address ?? null;
  const amenities = (details.amenities ?? []).map(({ group, name, value }) => ({
    ...(group === undefined ? {} : { group }),
    name,
    ...(value === undefined ? {} : { value }),
  }));
  const photos = details.photos.map(({ url, note }) =>
    note === undefined ? { url } : { url, note },
  );
  const texts = [description, location, transfer, address];
  if (texts.every((text) => text === null) && amenities.length === 0 && photos.length === 0) {
    return NONE;
  }
  return {
    status: 'found',
    description,
    location,
    transfer,
    address,
    amenities,
    photos,
    fetchedAt,
    source: 'supplier',
    rooms: [],
    notes: null,
  };
}

@Injectable()
export class HotelDetails {
  /** Requests under way, by `<supplier>:<hotel>`: callers that come meanwhile share one. */
  readonly #loading = new Map<string, Promise<HotelInfo | undefined>>();
  /** Until when a hotel is not asked again after a failure, by `<supplier>:<hotel>`. */
  readonly #retryAt = new Map<string, number>();
  /** Until when a supplier that refused the method is not asked, by supplier id. */
  readonly #refusedUntil = new Map<string, number>();

  constructor(
    @InjectDb() private readonly db: Db,
    @Inject(SuppliersService)
    private readonly suppliers: Pick<SuppliersService, 'findById' | 'adapterFor'>,
    @InjectPinoLogger(HotelDetails.name) private readonly logger: HotelDetailsLogger,
    @Inject(HotelMatches) private readonly matches: Pick<HotelMatches, 'canonical'>,
    @Inject(KompasPages)
    private readonly pages: Pick<KompasPages, 'pageUrl' | 'read' | 'queueRead'>,
    @Inject(SettingsService) private readonly settings: Pick<SettingsService, 'get'>,
  ) {}

  /**
   * The description of the hotel of an offer, read for the hotel that stands for it: a row from
   * the page younger than 30 days — as it is; the page of the hotel at Kompas, when known and
   * switched on — read now (`read`, waiting at most `waitMs`; then the old row, if any, or
   * `unavailable` while the reading goes on) or queued (`queue`); otherwise the supplier's API as
   * before (a row younger than a week, else a request within `waitMs`), where it is switched on.
   */
  async forOffer(
    hotel: HotelRef,
    waitMs: number,
    mode: HotelDetailsMode = 'queue',
  ): Promise<HotelInfo> {
    const target = await this.matches.canonical(hotel);
    const [row] = await this.db
      .select({
        enabled: suppliers.hotelDetails,
        supplierEnabled: suppliers.enabled,
        supplierCode: suppliers.code,
        status: supplierHotelDetails.status,
        description: supplierHotelDetails.description,
        location: supplierHotelDetails.location,
        transfer: supplierHotelDetails.transfer,
        address: supplierHotelDetails.address,
        amenities: supplierHotelDetails.amenities,
        photos: supplierHotelDetails.photos,
        fetchedAt: supplierHotelDetails.fetchedAt,
        source: supplierHotelDetails.source,
        rooms: supplierHotelDetails.rooms,
        notes: supplierHotelDetails.notes,
      })
      .from(suppliers)
      .leftJoin(
        supplierHotelDetails,
        and(
          eq(supplierHotelDetails.supplierId, suppliers.id),
          eq(supplierHotelDetails.externalId, target.hotelExternalId),
        ),
      )
      .where(eq(suppliers.id, target.supplierId))
      .limit(1);
    if (row === undefined || !row.supplierEnabled) return OFF;
    const kept: HotelInfo | undefined =
      row.status === null || row.fetchedAt === null
        ? undefined
        : row.status === 'none'
          ? NONE
          : {
              status: 'found',
              description: row.description,
              location: row.location,
              transfer: row.transfer,
              address: row.address,
              amenities: row.amenities ?? [],
              photos: row.photos ?? [],
              fetchedAt: row.fetchedAt,
              source: row.source ?? 'supplier',
              rooms: row.rooms ?? [],
              notes: row.notes,
            };
    const now = Date.now();
    const fetchedAt = row.fetchedAt?.getTime() ?? 0;
    const fromPage = row.source === 'page';
    if (kept !== undefined && fromPage && fetchedAt > now - HOTEL_PAGE_TTL_MS) return kept;

    // The page of the hotel at Kompas (stage 6, part 5c), ahead of the supplier's API.
    if (
      row.supplierCode === HOTEL_PAGES_SUPPLIER &&
      (await this.settings.get('hotels.kompasPages'))
    ) {
      const url = await this.pages.pageUrl(target);
      if (url !== null) {
        if (this.#pausing(target, now)) return kept ?? UNAVAILABLE;
        if (mode === 'queue' || mode === 'kept') {
          await this.pages.queueRead(target);
          return kept ?? UNAVAILABLE;
        }
        const loaded = await within(
          this.#load(target, () => this.#readPage(target, url)),
          waitMs,
        );
        return loaded === LATE || loaded === undefined ? (kept ?? UNAVAILABLE) : loaded;
      }
    }

    // The supplier's own description (SAMO `Hotels_DETAILS`, stage 5, part 6), where switched on.
    if (!row.enabled) return kept !== undefined && fromPage ? kept : OFF;
    // What is kept only (stage 10, part 90): no request to the supplier.
    if (mode === 'kept') return kept ?? UNAVAILABLE;
    // A row without features (null) was written before migration 0034 kept them: it is asked
    // again as an old one, and given as it is meanwhile. A row from a page is old here too.
    const fresh = !fromPage && row.amenities !== null && fetchedAt > now - HOTEL_DETAILS_TTL_MS;
    if (kept !== undefined && fresh) return kept;
    if (this.#pausing(target, now)) return kept ?? UNAVAILABLE;
    const loaded = await within(
      this.#load(target, () => this.#ask(target)),
      waitMs,
    );
    if (loaded === LATE || loaded === undefined) return kept ?? UNAVAILABLE;
    return loaded;
  }

  /** The supplier refused the method, or this hotel failed, not long ago. */
  #pausing(hotel: HotelRef, now: number): boolean {
    const refused = this.#refusedUntil.get(hotel.supplierId);
    if (refused !== undefined && refused > now) return true;
    const retry = this.#retryAt.get(keyOf(hotel));
    return retry !== undefined && retry > now;
  }

  /** The request for the hotel, shared with every caller that comes while it is under way. */
  #load(
    hotel: HotelRef,
    work: () => Promise<HotelInfo | undefined>,
  ): Promise<HotelInfo | undefined> {
    const key = keyOf(hotel);
    let loading = this.#loading.get(key);
    if (loading === undefined) {
      loading = work().finally(() => {
        this.#loading.delete(key);
      });
      this.#loading.set(key, loading);
    }
    return loading;
  }

  /** Reads the page of the hotel; undefined on a failure (noted, never thrown). */
  async #readPage(hotel: HotelRef, url: string): Promise<HotelInfo | undefined> {
    try {
      return await this.pages.read(hotel, url);
    } catch (error) {
      this.#failed(hotel, error);
      return undefined;
    }
  }

  /** Asks the supplier and keeps the answer; undefined on a failure (noted, never thrown). */
  async #ask(hotel: HotelRef): Promise<HotelInfo | undefined> {
    let info: HotelInfo;
    try {
      const supplier = await this.suppliers.findById(hotel.supplierId);
      const adapter = supplier === undefined ? undefined : this.suppliers.adapterFor(supplier);
      if (adapter?.getHotelDetails === undefined || !adapter.capabilities.has('hotelDetails')) {
        return OFF;
      }
      const details = await adapter.getHotelDetails(hotel.hotelExternalId);
      info = infoOf(details, new Date());
    } catch (error) {
      this.#failed(hotel, error);
      return undefined;
    }
    try {
      await this.#keep(hotel, info);
    } catch (error) {
      // The answer is still good for this caller; the next one asks again after the pause.
      this.#failed(hotel, error);
    }
    return info;
  }

  /** Writes the answer of the supplier over the hotel's row: `found` with its texts and photos, or `none`. */
  async #keep(hotel: HotelRef, info: HotelInfo): Promise<void> {
    const found = info.status === 'found' ? info : undefined;
    const values = {
      status: found === undefined ? ('none' as const) : ('found' as const),
      description: found?.description ?? null,
      location: found?.location ?? null,
      transfer: found?.transfer ?? null,
      address: found?.address ?? null,
      amenities: found?.amenities ?? [],
      photos: found?.photos ?? [],
      fetchedAt: found?.fetchedAt ?? new Date(),
      source: 'supplier' as const,
      rooms: [],
      notes: null,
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
   * A failure: the supplier's refusal of the method pauses the supplier, anything else this hotel
   * (a page not read too: `page_<code>`); one line of the log with the code, never a text of the
   * answer nor the address of the page.
   */
  #failed(hotel: HotelRef, error: unknown): void {
    const code =
      error instanceof KompasPageError
        ? `page_${error.code}`
        : error instanceof SupplierError
          ? error.code
          : 'internal';
    const now = Date.now();
    // `bad_request` without an HTTP status is our own refusal of the id, before any request.
    const refused =
      error instanceof SupplierError &&
      (code === 'auth' || (code === 'bad_request' && error.httpStatus !== undefined));
    if (refused) {
      this.#refusedUntil.set(hotel.supplierId, now + HOTEL_DETAILS_REFUSED_MS);
    } else {
      const key = keyOf(hotel);
      this.#retryAt.delete(key);
      if (this.#retryAt.size >= FAILURES_KEPT) {
        const [oldest] = this.#retryAt.keys();
        if (oldest !== undefined) this.#retryAt.delete(oldest);
      }
      this.#retryAt.set(key, now + HOTEL_DETAILS_RETRY_MS);
    }
    this.logger.warn(
      { supplierId: hotel.supplierId, hotel: hotel.hotelExternalId, code },
      'hotel details not read',
    );
  }
}

const keyOf = (hotel: HotelRef): string => `${hotel.supplierId}:${hotel.hotelExternalId}`;
