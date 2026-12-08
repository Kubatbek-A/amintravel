import { randomUUID } from 'node:crypto';
import { Readable } from 'node:stream';
import {
  HOTEL_PHOTO_LONG_SIDE,
  HOTEL_PHOTO_MAX_BYTES,
  HOTEL_PHOTOS_MAX,
  type HotelPhoto,
  type HotelPhotoCoverage,
  type HotelPhotoKind,
  hotelPhotoPath,
} from '@amin/contracts';
import { Inject, Injectable } from '@nestjs/common';
import { and, asc, eq, gte, sql } from 'drizzle-orm';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import type { Db } from '../db/client.js';
import { InjectDb } from '../db/database.module.js';
import {
  hotelLinks,
  type Manager,
  priorityHotelPhotos,
  type PriorityHotelPhotoRow,
  priorityHotels,
  supplierHotelDetails,
  supplierHotels,
} from '../db/schema.js';
import { FILE_STORAGE, type FileStorage } from '../files/file-storage.js';
import { NIGHT_SHOWN_DAYS } from '../hotels/hotel-links.js';
import { looseName } from '../search/search-catalog.js';
import { jpegSize } from './jpeg-size.js';
import { PriorityMatcher, type PriorityRow } from './priority-match.js';
import { PriorityHotels } from './priority-hotels.js';

/** No row of the list with this id, or no such photo of it. */
export class HotelPhotoMissingError extends Error {
  override readonly name = 'HotelPhotoMissingError';
}
/** The hotel has HOTEL_PHOTOS_MAX photos already. */
export class HotelPhotosFullError extends Error {
  override readonly name = 'HotelPhotosFullError';
}
/** Not a JPEG, or larger than the limits. */
export class HotelPhotoFileError extends Error {
  override readonly name = 'HotelPhotoFileError';
}
/** A chain's row: photos are a hotel's. */
export class HotelPhotoChainError extends Error {
  override readonly name = 'HotelPhotoChainError';
}
/** The server keeps no files (no MEDIA_DIR). */
export class HotelPhotoNoStorageError extends Error {
  override readonly name = 'HotelPhotoNoStorageError';
}
/** The order does not name every photo of the hotel once. */
export class HotelPhotoOrderError extends Error {
  override readonly name = 'HotelPhotoOrderError';
}

/** The key of a photo's file: `hotels/<hotel id>/<random id>` — nothing of the hotel's name. */
const keyOf = (hotelId: string): string => `hotels/${hotelId}/${randomUUID()}`;

function photoOf(row: PriorityHotelPhotoRow): HotelPhoto {
  return {
    id: row.id,
    kind: row.kind,
    caption: row.caption,
    position: row.position,
    source: row.source,
    roomId: row.roomId,
    hidden: row.hidden,
    size: row.size,
    url: hotelPhotoPath(row.id),
    createdAt: row.createdAt.toISOString(),
  };
}

/**
 * The agency's own photos of the hotels of its list (stage 10, part 61; task 12, item 3), for the
 * managers and the administrators: up to HOTEL_PHOTOS_MAX a hotel (not a chain), each a JPEG of
 * HOTEL_PHOTO_MAX_BYTES and HOTEL_PHOTO_LONG_SIDE points at most (the panel compresses it before it
 * goes) in the storage of the files of messages; what it shows, a caption, its place. A change is
 * logged by the ids, never a caption. And how many hotels shown in 30 days have photos (item 5).
 */
@Injectable()
export class HotelPhotosStore {
  constructor(
    @InjectDb() private readonly db: Db,
    @Inject(FILE_STORAGE) private readonly storage: FileStorage | null,
    @Inject(PriorityHotels) private readonly priority: Pick<PriorityHotels, 'rowsOf'>,
    @InjectPinoLogger(HotelPhotosStore.name) private readonly logger: PinoLogger,
  ) {}

  /** The photos of the hotel in their order; undefined — no such row of the list. */
  async list(hotelId: string): Promise<HotelPhoto[] | undefined> {
    const [hotel] = await this.db
      .select({ id: priorityHotels.id })
      .from(priorityHotels)
      .where(eq(priorityHotels.id, hotelId));
    if (hotel === undefined) return undefined;
    return (await this.#rows(this.db, hotelId)).map(photoOf);
  }

  /**
   * Keeps the JPEG of `bytes` as the hotel's last photo. No route of the API calls it since part 65
   * (the owner, 2026-12-08: the managers do not upload photos); it stays for the reader of task 12.
   */
  async add(
    actor: Manager,
    hotelId: string,
    photo: { kind: HotelPhotoKind; caption: string | null; bytes: Uint8Array },
  ): Promise<HotelPhoto> {
    if (this.storage === null) throw new HotelPhotoNoStorageError();
    const size = jpegSize(photo.bytes);
    if (
      size === undefined ||
      photo.bytes.length > HOTEL_PHOTO_MAX_BYTES ||
      Math.max(size.width, size.height) > HOTEL_PHOTO_LONG_SIDE
    ) {
      throw new HotelPhotoFileError();
    }
    await this.#hotel(this.db, hotelId);
    const storageKey = keyOf(hotelId);
    await this.storage.put(storageKey, Readable.from([Buffer.from(photo.bytes)]), {
      maxBytes: HOTEL_PHOTO_MAX_BYTES,
      signal: AbortSignal.timeout(30_000),
    });
    try {
      const row = await this.db.transaction(async (tx) => {
        await this.#hotel(tx, hotelId, true);
        const rows = await this.#rows(tx, hotelId);
        if (rows.length >= HOTEL_PHOTOS_MAX) throw new HotelPhotosFullError();
        const [made] = await tx
          .insert(priorityHotelPhotos)
          .values({
            hotelId,
            kind: photo.kind,
            caption: photo.caption,
            position: rows.length === 0 ? 0 : Math.max(...rows.map((one) => one.position)) + 1,
            storageKey,
            size: photo.bytes.length,
          })
          .returning();
        return made!;
      });
      this.logger.info(
        { actorId: actor.id, hotelId, photoId: row.id, bytes: row.size },
        'agency hotel photo added',
      );
      return photoOf(row);
    } catch (error) {
      await this.storage.remove(storageKey);
      throw error;
    }
  }

  /** What the photo shows and its caption. */
  async change(
    actor: Manager,
    hotelId: string,
    photoId: string,
    change: { kind: HotelPhotoKind; caption: string | null },
  ): Promise<HotelPhoto> {
    const [row] = await this.db
      .update(priorityHotelPhotos)
      .set({ kind: change.kind, caption: change.caption })
      .where(and(eq(priorityHotelPhotos.id, photoId), eq(priorityHotelPhotos.hotelId, hotelId)))
      .returning();
    if (row === undefined) throw new HotelPhotoMissingError();
    this.logger.info({ actorId: actor.id, hotelId, photoId }, 'agency hotel photo edited');
    return photoOf(row);
  }

  /** The photos of the hotel in the order of `ids`: every one of them, once. */
  async order(actor: Manager, hotelId: string, ids: readonly string[]): Promise<HotelPhoto[]> {
    const rows = await this.db.transaction(async (tx) => {
      await this.#hotel(tx, hotelId, true);
      const rows = await this.#rows(tx, hotelId);
      const given = ids.map((id) => id.toLowerCase());
      if (
        new Set(given).size !== given.length ||
        given.length !== rows.length ||
        !rows.every((row) => given.includes(row.id))
      ) {
        throw new HotelPhotoOrderError();
      }
      for (const [position, id] of given.entries()) {
        await tx
          .update(priorityHotelPhotos)
          .set({ position })
          .where(eq(priorityHotelPhotos.id, id));
      }
      return this.#rows(tx, hotelId);
    });
    this.logger.info({ actorId: actor.id, hotelId }, 'agency hotel photos ordered');
    return rows.map(photoOf);
  }

  /** Deletes the photo and its file. */
  async remove(actor: Manager, hotelId: string, photoId: string): Promise<void> {
    const [gone] = await this.db
      .delete(priorityHotelPhotos)
      .where(and(eq(priorityHotelPhotos.id, photoId), eq(priorityHotelPhotos.hotelId, hotelId)))
      .returning({ storageKey: priorityHotelPhotos.storageKey });
    if (gone === undefined) throw new HotelPhotoMissingError();
    await this.storage?.remove(gone.storageKey);
    this.logger.info({ actorId: actor.id, hotelId, photoId }, 'agency hotel photo deleted');
  }

  /** The keys of the files of the hotel's photos: read before the row of the list is deleted. */
  async keysOf(hotelId: string): Promise<string[]> {
    const rows = await this.db
      .select({ storageKey: priorityHotelPhotos.storageKey })
      .from(priorityHotelPhotos)
      .where(eq(priorityHotelPhotos.hotelId, hotelId));
    return rows.map((row) => row.storageKey);
  }

  /** Removes the files of `keys` (the row of the list deleted took the rows of its photos). */
  async removeFiles(keys: readonly string[]): Promise<void> {
    for (const key of keys) await this.storage?.remove(key);
  }

  /** The file of a photo: its storage key; undefined — no such photo, or no storage. */
  async fileOf(photoId: string): Promise<string | undefined> {
    if (this.storage === null) return undefined;
    const [row] = await this.db
      .select({ storageKey: priorityHotelPhotos.storageKey })
      .from(priorityHotelPhotos)
      .where(eq(priorityHotelPhotos.id, photoId));
    return row?.storageKey;
  }

  /**
   * How many hotels shown to the customers or opened by the managers in NIGHT_SHOWN_DAYS days
   * (`hotel_links.shown_at`) have photos, and whose (task 12, item 5): the agency's own — the hotel
   * matches a row of the list with photos within its country (PriorityMatcher, the name or the Latin
   * name of the catalog) —, else the supplier's (a description `found` with photos, the page at
   * Kompas or the API); of the rest, those with a link at Booking.com.
   */
  async coverage(now: Date = new Date()): Promise<HotelPhotoCoverage> {
    const since = new Date(now.getTime() - NIGHT_SHOWN_DAYS * 24 * 60 * 60 * 1000);
    const shown = await this.db
      .select({
        name: sql<string | null>`coalesce(${hotelLinks.name}, ${supplierHotels.name})`,
        latinName: supplierHotels.latinName,
        country: hotelLinks.country,
        booking: hotelLinks.bookingUrl,
        operator: sql<boolean>`coalesce(${supplierHotelDetails.status} = 'found' and jsonb_array_length(${supplierHotelDetails.photos}) > 0, false)`,
      })
      .from(hotelLinks)
      .leftJoin(
        supplierHotels,
        and(
          eq(supplierHotels.supplierId, hotelLinks.supplierId),
          eq(supplierHotels.externalId, hotelLinks.externalId),
        ),
      )
      .leftJoin(
        supplierHotelDetails,
        and(
          eq(supplierHotelDetails.supplierId, hotelLinks.supplierId),
          eq(supplierHotelDetails.externalId, hotelLinks.externalId),
        ),
      )
      .where(gte(hotelLinks.shownAt, since));
    const withPhotos = new Set(
      (
        await this.db
          .selectDistinct({ hotelId: priorityHotelPhotos.hotelId })
          .from(priorityHotelPhotos)
      ).map((row) => row.hotelId),
    );
    // The matchers of the countries of the hotels shown, of the rows with photos only.
    const matchers = new Map<string, PriorityMatcher<PriorityRow> | null>();
    const result = {
      days: NIGHT_SHOWN_DAYS,
      shown: shown.length,
      own: 0,
      operator: 0,
      bookingOnly: 0,
      none: 0,
    };
    for (const hotel of shown) {
      let own = false;
      if (withPhotos.size > 0 && hotel.country !== null) {
        const country = looseName(hotel.country);
        if (!matchers.has(country)) {
          const rows = (await this.priority.rowsOf(hotel.country, true)).filter((row) =>
            withPhotos.has(row.id),
          );
          matchers.set(country, rows.length === 0 ? null : new PriorityMatcher(rows));
        }
        const matcher = matchers.get(country);
        own =
          matcher != null &&
          [hotel.name, hotel.latinName].some(
            (name) => name !== null && matcher.find(name) !== undefined,
          );
      }
      if (own) result.own += 1;
      else if (hotel.operator) result.operator += 1;
      else if (hotel.booking !== null) result.bookingOnly += 1;
      else result.none += 1;
    }
    return result;
  }

  /** The photos of the hotel in their order. */
  #rows(db: Pick<Db, 'select'>, hotelId: string): Promise<PriorityHotelPhotoRow[]> {
    return db
      .select()
      .from(priorityHotelPhotos)
      .where(eq(priorityHotelPhotos.hotelId, hotelId))
      .orderBy(asc(priorityHotelPhotos.position), asc(priorityHotelPhotos.id));
  }

  /** The row of the list, a hotel's (HotelPhotoMissingError, HotelPhotoChainError); `lock` — for update. */
  async #hotel(db: Pick<Db, 'select'>, hotelId: string, lock = false): Promise<void> {
    const query = db
      .select({ kind: priorityHotels.kind })
      .from(priorityHotels)
      .where(eq(priorityHotels.id, hotelId));
    const [hotel] = lock ? await query.for('update') : await query;
    if (hotel === undefined) throw new HotelPhotoMissingError();
    if (hotel.kind !== 'hotel') throw new HotelPhotoChainError();
  }
}
