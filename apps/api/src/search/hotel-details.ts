import { Inject, Injectable } from '@nestjs/common';
import { and, eq, sql } from 'drizzle-orm';
import { InjectPinoLogger } from 'nestjs-pino';
import type { Db } from '../db/client.js';
import { InjectDb } from '../db/database.module.js';
import {
  type StoredHotelAmenity,
  type StoredHotelPhoto,
  supplierHotelDetails,
  suppliers,
} from '../db/schema.js';
import { SupplierError } from '../suppliers/supplier-error.js';
import { SuppliersService } from '../suppliers/suppliers.service.js';
import type { SupplierHotelDetails } from '../suppliers/travel-supplier.js';

/*
 * The description of a hotel (stage 5, part 6): what the AI's `get_offer_details` and the card of
 * a tour show of a hotel beyond the offer. It is the supplier's (SAMO `Hotels_DETAILS`), asked only
 * when someone wants it, kept in `supplier_hotel_details` for a week, and asked again after that;
 * a caller never waits for the supplier longer than it says.
 */

/** A row is used this long after the supplier's answer (spec, section 6: once a week a hotel). */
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
/** Hotels whose last failure is remembered, at most; the oldest is forgotten first. */
const FAILURES_KEPT = 1_000;

/** The hotel of an offer: its supplier and the supplier's id of it. */
export interface HotelRef {
  supplierId: string;
  hotelExternalId: string;
}

/**
 * What is known of a hotel: `found` — the supplier's texts (plain text), its address and features
 * (stage 5, part 6b) and photos (`https://` links); `none` — the supplier has nothing; `off` — not asked of this supplier (it or its descriptions switched off, not
 * configured, or its adapter has no descriptions); `unavailable` — not read now (the supplier
 * failed, refused, or did not answer in time): maybe later.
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
  ) {}

  /**
   * The description of the hotel of an offer: from the table while it is younger than a week;
   * otherwise asked of the supplier (when allowed), waiting at most `waitMs` — then the old row, if
   * there is one, or `unavailable`, while the request goes on and fills the table.
   */
  async forOffer(hotel: HotelRef, waitMs: number): Promise<HotelInfo> {
    const [row] = await this.db
      .select({
        enabled: suppliers.hotelDetails,
        supplierEnabled: suppliers.enabled,
        status: supplierHotelDetails.status,
        description: supplierHotelDetails.description,
        location: supplierHotelDetails.location,
        transfer: supplierHotelDetails.transfer,
        address: supplierHotelDetails.address,
        amenities: supplierHotelDetails.amenities,
        photos: supplierHotelDetails.photos,
        fetchedAt: supplierHotelDetails.fetchedAt,
      })
      .from(suppliers)
      .leftJoin(
        supplierHotelDetails,
        and(
          eq(supplierHotelDetails.supplierId, suppliers.id),
          eq(supplierHotelDetails.externalId, hotel.hotelExternalId),
        ),
      )
      .where(eq(suppliers.id, hotel.supplierId))
      .limit(1);
    if (row === undefined || !row.enabled || !row.supplierEnabled) return OFF;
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
            };
    const now = Date.now();
    // A row without features (null) was written before migration 0034 kept them: it is asked
    // again as an old one, and given as it is meanwhile.
    const fresh =
      row.fetchedAt !== null &&
      row.amenities !== null &&
      row.fetchedAt.getTime() > now - HOTEL_DETAILS_TTL_MS;
    if (kept !== undefined && fresh) return kept;
    if (this.#pausing(hotel, now)) return kept ?? UNAVAILABLE;
    const loaded = await within(this.#load(hotel), waitMs);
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
  #load(hotel: HotelRef): Promise<HotelInfo | undefined> {
    const key = keyOf(hotel);
    let loading = this.#loading.get(key);
    if (loading === undefined) {
      loading = this.#ask(hotel).finally(() => {
        this.#loading.delete(key);
      });
      this.#loading.set(key, loading);
    }
    return loading;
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

  /** Writes the answer over the hotel's row: `found` with its texts and photos, or `none`. */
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
        },
      });
  }

  /**
   * A failure: the supplier's refusal of the method pauses the supplier, anything else this hotel;
   * one line of the log with the code, never a text of the answer.
   */
  #failed(hotel: HotelRef, error: unknown): void {
    const code = error instanceof SupplierError ? error.code : 'internal';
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
