import { randomUUID } from 'node:crypto';
import { Readable } from 'node:stream';
import {
  HOTEL_PHOTO_LONG_SIDE,
  HOTEL_OWN_PHOTOS_MAX,
  HOTEL_PHOTO_MAX_BYTES,
  type HotelPhoto,
  type HotelPhotoCoverage,
  type HotelPhotoKind,
  hotelPhotoPath,
  type HotelRoom,
} from '@amin/contracts';
import { Inject, Injectable } from '@nestjs/common';
import { and, asc, eq, gte, isNull, sql } from 'drizzle-orm';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import type { Db } from '../db/client.js';
import { InjectDb } from '../db/database.module.js';
import {
  hotelLinks,
  type Manager,
  priorityHotelPhotos,
  type PriorityHotelPhotoRow,
  priorityHotelRooms,
  priorityHotels,
  supplierHotelDetails,
  supplierHotels,
} from '../db/schema.js';
import { FILE_STORAGE, type FileStorage } from '../files/file-storage.js';
import { NIGHT_SHOWN_DAYS } from '../hotels/hotel-links.js';
import { roomCategories } from '../hotels/room-categories.js';
import { looseName } from '../search/search-catalog.js';
import { jpegSize } from './jpeg-size.js';
import { PriorityMatcher, type PriorityRow } from './priority-match.js';
import { kindOrder, PriorityHotels } from './priority-hotels.js';

/** No row of the list with this id, or no such photo of it. */
export class HotelPhotoMissingError extends Error {
  override readonly name = 'HotelPhotoMissingError';
}
/** The hotel has HOTEL_OWN_PHOTOS_MAX photos of the agency's own already. */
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
/** The order does not name every photo of one group of the hotel once. */
export class HotelPhotoOrderError extends Error {
  override readonly name = 'HotelPhotoOrderError';
}
/** A photo of a type of room shows a room. */
export class HotelPhotoKindError extends Error {
  override readonly name = 'HotelPhotoKindError';
}
/** The hotel has no such type of room (stage 10, part 72). */
export class HotelPhotoRoomError extends Error {
  override readonly name = 'HotelPhotoRoomError';
}

/** The highest place of a photo in its group (the check of migration 0119). */
const PLACE_MAX = 999;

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
    edited: row.editedAt !== null,
    size: row.size,
    url: hotelPhotoPath(row.id),
    createdAt: row.createdAt.toISOString(),
  };
}

/**
 * The photos kept of the hotels of the agency's list (stage 10, part 61; part 69 — task 12, items
 * 13–16, 25), for the managers and the administrators: those of the pages of the hotels at
 * Booking.com (BookingPhotosIngest keeps them) and the agency's own — up to HOTEL_OWN_PHOTOS_MAX a
 * hotel (not a chain) —, each a JPEG of HOTEL_PHOTO_MAX_BYTES and HOTEL_PHOTO_LONG_SIDE points at
 * most in the storage of the files of messages; what it shows, a caption, its place in its group
 * (the general photos, or those of a type of room), hidden or not. A change is logged by the ids,
 * never a caption. And how many hotels shown in 30 days have photos (item 5).
 */
@Injectable()
export class HotelPhotosStore {
  constructor(
    @InjectDb() private readonly db: Db,
    @Inject(FILE_STORAGE) private readonly storage: FileStorage | null,
    @Inject(PriorityHotels) private readonly priority: Pick<PriorityHotels, 'rowsOf'>,
    @InjectPinoLogger(HotelPhotosStore.name) private readonly logger: PinoLogger,
  ) {}

  /**
   * The photos of the hotel: the general ones in the order of their kinds and places, then those of
   * each type of room in Booking's order of the types; undefined — no such row of the list.
   */
  async list(hotelId: string): Promise<HotelPhoto[] | undefined> {
    const [hotel] = await this.db
      .select({ id: priorityHotels.id })
      .from(priorityHotels)
      .where(eq(priorityHotels.id, hotelId));
    if (hotel === undefined) return undefined;
    const rows = await this.db
      .select({ photo: priorityHotelPhotos })
      .from(priorityHotelPhotos)
      .leftJoin(priorityHotelRooms, eq(priorityHotelRooms.id, priorityHotelPhotos.roomId))
      .where(eq(priorityHotelPhotos.hotelId, hotelId))
      .orderBy(
        sql`${priorityHotelRooms.position} nulls first`,
        asc(priorityHotelPhotos.roomId),
        kindOrder(),
        asc(priorityHotelPhotos.position),
        asc(priorityHotelPhotos.id),
      );
    return rows.map((row) => photoOf(row.photo));
  }

  /**
   * The types of rooms of the hotel in Booking's order, with what they hold and their categories
   * (stage 10, part 72; roomCategories); undefined — no such row of the list.
   */
  async rooms(hotelId: string): Promise<HotelRoom[] | undefined> {
    const [hotel] = await this.db
      .select({ id: priorityHotels.id })
      .from(priorityHotels)
      .where(eq(priorityHotels.id, hotelId));
    if (hotel === undefined) return undefined;
    const rows = await this.db
      .select()
      .from(priorityHotelRooms)
      .where(eq(priorityHotelRooms.hotelId, hotelId))
      .orderBy(asc(priorityHotelRooms.position), asc(priorityHotelRooms.id));
    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      typeName: row.typeName,
      adults: row.adults,
      children: row.children,
      guests: row.guests,
      area: row.area,
      beds: row.beds,
      extraBeds: row.extraBeds,
      cots: row.cots,
      categories: roomCategories(row),
      readAt: row.readAt.toISOString(),
    }));
  }

  /**
   * Keeps the JPEG of `bytes` as the hotel's last general photo of the agency's own (`own`). No
   * route of the API calls it since part 65 (the owner, 2026-12-08: the managers do not upload
   * photos); the photos of Booking.com are BookingPhotosIngest's.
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
        const rows = await this.#rows(tx, hotelId, null);
        if (rows.filter((one) => one.source === 'own').length >= HOTEL_OWN_PHOTOS_MAX) {
          throw new HotelPhotosFullError();
        }
        const [made] = await tx
          .insert(priorityHotelPhotos)
          .values({
            hotelId,
            kind: photo.kind,
            caption: photo.caption,
            position: rows.length === 0 ? 0 : Math.max(...rows.map((one) => one.position)) + 1,
            storageKey,
            size: photo.bytes.length,
            source: 'own',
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

  /**
   * What the photo shows, its caption and — given — hidden or not (a hidden photo is never sent)
   * and the type of room it is of (stage 10, part 72: null — a general photo; it goes last in its
   * new group). A photo of a type of room shows a room (HotelPhotoKindError); the type is the
   * hotel's (HotelPhotoRoomError). The photo is marked changed (`edited_at`): a read of the page
   * again leaves it as it is.
   */
  async change(
    actor: Manager,
    hotelId: string,
    photoId: string,
    change: {
      kind: HotelPhotoKind;
      caption: string | null;
      hidden?: boolean;
      roomId?: string | null;
    },
  ): Promise<HotelPhoto> {
    const row = await this.db.transaction(async (tx) => {
      const where = and(
        eq(priorityHotelPhotos.id, photoId),
        eq(priorityHotelPhotos.hotelId, hotelId),
      );
      const [kept] = await tx
        .select({ roomId: priorityHotelPhotos.roomId })
        .from(priorityHotelPhotos)
        .where(where)
        .for('update');
      if (kept === undefined) throw new HotelPhotoMissingError();
      const roomId = change.roomId === undefined ? kept.roomId : change.roomId;
      if (roomId !== null && change.kind !== 'room') throw new HotelPhotoKindError();
      let position: number | undefined;
      if (roomId !== kept.roomId) {
        if (roomId !== null) {
          const [room] = await tx
            .select({ id: priorityHotelRooms.id })
            .from(priorityHotelRooms)
            .where(and(eq(priorityHotelRooms.id, roomId), eq(priorityHotelRooms.hotelId, hotelId)));
          if (room === undefined) throw new HotelPhotoRoomError();
        }
        const group = await this.#rows(tx, hotelId, roomId);
        position = Math.min(
          PLACE_MAX,
          group.length === 0 ? 0 : Math.max(...group.map((one) => one.position)) + 1,
        );
      }
      const [changed] = await tx
        .update(priorityHotelPhotos)
        .set({
          kind: change.kind,
          caption: change.caption,
          roomId,
          ...(position === undefined ? {} : { position }),
          ...(change.hidden === undefined ? {} : { hidden: change.hidden }),
          editedAt: new Date(),
        })
        .where(where)
        .returning();
      if (changed === undefined) throw new HotelPhotoMissingError();
      return changed;
    });
    this.logger.info(
      { actorId: actor.id, hotelId, photoId, hidden: row.hidden, roomId: row.roomId },
      'agency hotel photo edited',
    );
    return photoOf(row);
  }

  /**
   * The photos of one group of the hotel — its general photos, or those of one type of room — in
   * the order of `ids`: every one of the group, once.
   */
  async order(actor: Manager, hotelId: string, ids: readonly string[]): Promise<HotelPhoto[]> {
    const rows = await this.db.transaction(async (tx) => {
      await this.#hotel(tx, hotelId, true);
      const given = ids.map((id) => id.toLowerCase());
      const [first] = await tx
        .select({ roomId: priorityHotelPhotos.roomId })
        .from(priorityHotelPhotos)
        .where(
          and(eq(priorityHotelPhotos.hotelId, hotelId), eq(priorityHotelPhotos.id, given[0] ?? '')),
        );
      if (first === undefined) throw new HotelPhotoOrderError();
      const rows = await this.#rows(tx, hotelId, first.roomId);
      if (
        new Set(given).size !== given.length ||
        given.length !== rows.length ||
        !rows.every((row) => given.includes(row.id))
      ) {
        throw new HotelPhotoOrderError();
      }
      // Stage 10, part 72: the order is the manager's — a read of the page again keeps it.
      const editedAt = new Date();
      for (const [position, id] of given.entries()) {
        await tx
          .update(priorityHotelPhotos)
          .set({ position, editedAt })
          .where(eq(priorityHotelPhotos.id, id));
      }
      return this.#rows(tx, hotelId, first.roomId);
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

  /**
   * The file of a photo: its storage key; undefined — no such photo, or no storage. A hidden photo
   * is served too (part 69): its address is never given to a channel, and the panel shows it.
   */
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
   * (`hotel_links.shown_at`) have photos, and whose (task 12, items 5 and 29): kept here — the hotel
   * matches a row of the list with photos within its country (PriorityMatcher, the name or the Latin
   * name of the catalog): of Booking.com when a general one is, else the agency's own —, else the
   * supplier's (a description `found` with photos, the page at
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
    // The general photos kept, not hidden (PriorityHotels.keptPhotos: the bot sends them): of
    // Booking.com, or the agency's own only (stage 10, part 72).
    const withPhotos = new Map<string, 'booking' | 'own'>();
    for (const row of await this.db
      .selectDistinct({ hotelId: priorityHotelPhotos.hotelId, source: priorityHotelPhotos.source })
      .from(priorityHotelPhotos)
      .where(and(eq(priorityHotelPhotos.hidden, false), isNull(priorityHotelPhotos.roomId)))) {
      if (row.source === 'booking') withPhotos.set(row.hotelId, 'booking');
      else if (!withPhotos.has(row.hotelId)) withPhotos.set(row.hotelId, 'own');
    }
    // The matchers of the countries of the hotels shown, of the rows with photos only.
    const matchers = new Map<string, PriorityMatcher<PriorityRow> | null>();
    const result = {
      days: NIGHT_SHOWN_DAYS,
      shown: shown.length,
      own: 0,
      ownBooking: 0,
      ownAgency: 0,
      operator: 0,
      bookingOnly: 0,
      none: 0,
    };
    for (const hotel of shown) {
      let own: 'booking' | 'own' | undefined;
      if (withPhotos.size > 0 && hotel.country !== null) {
        const country = looseName(hotel.country);
        if (!matchers.has(country)) {
          const rows = (await this.priority.rowsOf(hotel.country, true)).filter((row) =>
            withPhotos.has(row.id),
          );
          matchers.set(country, rows.length === 0 ? null : new PriorityMatcher(rows));
        }
        const matcher = matchers.get(country);
        if (matcher != null) {
          const sources = [hotel.name, hotel.latinName].flatMap((name) => {
            const found = name === null ? undefined : matcher.find(name);
            return found === undefined ? [] : [withPhotos.get(found.row.id)!];
          });
          own = sources.includes('booking') ? 'booking' : sources[0];
        }
      }
      if (own !== undefined) {
        result.own += 1;
        if (own === 'booking') result.ownBooking += 1;
        else result.ownAgency += 1;
      } else if (hotel.operator) result.operator += 1;
      else if (hotel.booking !== null) result.bookingOnly += 1;
      else result.none += 1;
    }
    return result;
  }

  /** The photos of one group of the hotel (`roomId`; null — the general ones) in their order. */
  #rows(
    db: Pick<Db, 'select'>,
    hotelId: string,
    roomId: string | null,
  ): Promise<PriorityHotelPhotoRow[]> {
    return db
      .select()
      .from(priorityHotelPhotos)
      .where(
        and(
          eq(priorityHotelPhotos.hotelId, hotelId),
          roomId === null
            ? isNull(priorityHotelPhotos.roomId)
            : eq(priorityHotelPhotos.roomId, roomId),
        ),
      )
      .orderBy(kindOrder(), asc(priorityHotelPhotos.position), asc(priorityHotelPhotos.id));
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
