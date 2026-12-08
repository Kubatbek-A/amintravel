import { randomUUID } from 'node:crypto';
import { Readable } from 'node:stream';
import {
  HOTEL_PHOTO_CAPTION_MAX,
  HOTEL_PHOTO_LONG_SIDE,
  HOTEL_PHOTO_MAX_BYTES,
  HOTEL_ROOM_PHOTOS_MAX,
} from '@amin/contracts';
import { Inject, Injectable } from '@nestjs/common';
import { and, eq, inArray, isNull, notInArray, sql } from 'drizzle-orm';
import { InjectPinoLogger } from 'nestjs-pino';
import { describeError } from '../conversations/data-error.js';
import type { Db } from '../db/client.js';
import { InjectDb } from '../db/database.module.js';
import {
  type BookingReadOutcome,
  priorityHotelPhotos,
  type PriorityHotelPhotoRow,
  priorityHotelReads,
  priorityHotelRooms,
  priorityHotels,
} from '../db/schema.js';
import { FILE_STORAGE, type FileStorage } from '../files/file-storage.js';
import type { BookingPage, BookingPagePhoto, BookingPageRoom } from '../hotels/booking-page.js';
import {
  BOOKING_PHOTO_KINDS,
  BOOKING_PHOTO_LIMITS,
  type BookingPhotoKind,
  pickBookingGallery,
} from '../hotels/booking-photo-kinds.js';
import { SettingsService } from '../settings/settings.service.js';
import { BookingPhotoHotels } from './booking-photo-hotels.js';
import { HOTEL_PHOTO_LABELER, type HotelPhotoLabeler } from './hotel-photo-labeler.js';
import { jpegSize } from './jpeg-size.js';

/** A page read well is read again after this many days; a failure is tried again after 7 (item 9). */
export const BOOKING_READ_AGAIN_DAYS = 90;
export const BOOKING_RETRY_DAYS = 7;
/** The types of rooms of a hotel kept at most, in Booking's order (the probe: 7 to 15). */
export const HOTEL_ROOMS_MAX = 40;
/** The highest place of a photo or a type of room (the checks of migration 0119). */
const PLACE_MAX = 999;
const DAY_MS = 24 * 60 * 60 * 1000;
const MIB = 1024 * 1024;

/** The caption of a general photo for the customer: what it shows, not Booking's words. */
export const BOOKING_KIND_CAPTIONS: Readonly<Record<BookingPhotoKind, string>> = {
  hotel: 'Отель',
  beach: 'Пляж',
  pool: 'Бассейн',
  territory: 'Территория',
  food: 'Ресторан',
  bar: 'Бар',
  fun: 'Развлечения',
  kids: 'Для детей',
  spa: 'Спа и спорт',
};

/** Fetches the bytes at the address of a photo of Booking.com (part 70: a plain request). */
export type FetchPhoto = (url: string) => Promise<Uint8Array>;

/** Why a photo was not kept. */
export type BookingPhotoSkip =
  'fetch' | 'not_jpeg' | 'too_large' | 'folder' | 'not_kept_kind' | 'address';

/** What a read of a page came to: the report of the night (part 70) counts these. */
export interface BookingPhotosResult {
  /**
   * `ok` — the page was taken in; `check`, `unknown` — no page of a hotel (nothing kept before is
   * touched); `no_hotel` — no such row of the list, or a chain's; `no_storage` — no MEDIA_DIR.
   */
  outcome: BookingReadOutcome | 'no_hotel' | 'no_storage';
  /** The types of rooms kept, and those gone from the page (deleted with their photos). */
  rooms: number;
  roomsGone: number;
  /** The photos of Booking.com kept now, not hidden: of the types of rooms, and general by kind. */
  roomPhotos: number;
  kinds: Partial<Record<BookingPhotoKind, number>>;
  /** Files fetched; photos kept from before (not fetched again); photos deleted. */
  fetched: number;
  reused: number;
  removed: number;
  /** Photos a model was asked about. */
  asked: number;
  /** Photos not kept, by why. */
  skipped: Partial<Record<BookingPhotoSkip, number>>;
  /** The folder of the photos of the hotels reached its limit: no new file was kept. */
  folderFull: boolean;
}

/** How full the folder of the photos of the hotels is (item 17). */
export interface HotelPhotoFolder {
  usedBytes: number;
  limitBytes: number;
  /** `hotels.bookingPhotoAlertPercent` of the limit is taken. */
  alert: boolean;
}

/** The bytes of every photo of the hotels kept (the sum of `size`). */
async function usedPhotoBytes(db: Db): Promise<number> {
  const [row] = await db
    .select({ used: sql<string>`coalesce(sum(${priorityHotelPhotos.size}), 0)` })
    .from(priorityHotelPhotos);
  return Number(row?.used ?? 0);
}

/**
 * How full the folder of the photos of the hotels is (item 17): the night watches it, and
 * `GET /api/hotel-photos/reading` shows it (stage 10, part 70).
 */
export async function hotelPhotoFolder(
  db: Db,
  settings: Pick<SettingsService, 'get'>,
): Promise<HotelPhotoFolder> {
  const [limitMb, percent, usedBytes] = await Promise.all([
    settings.get('hotels.bookingPhotoFolderMb'),
    settings.get('hotels.bookingPhotoAlertPercent'),
    usedPhotoBytes(db),
  ]);
  const limitBytes = limitMb * MIB;
  return { usedBytes, limitBytes, alert: usedBytes * 100 >= limitBytes * percent };
}

/** Where the reader writes its lines (ids, codes and numbers only). PinoLogger fits it. */
export interface IngestLogger {
  info(fields: Record<string, unknown>, message: string): void;
  warn(fields: Record<string, unknown>, message: string): void;
}

/** A photo chosen to be kept. */
interface Chosen {
  photo: BookingPagePhoto;
  /** Its place in Booking's order of its group. */
  place: number;
  kind: BookingPhotoKind | 'room';
  caption: string;
  /** Booking's caption, or the model's of a photo without one. */
  sourceCaption: string | null;
  /** The bytes, when the model was shown them. */
  bytes?: Uint8Array;
}

/** Only Booking's own storage of the photos of hotels (readBookingPage takes no other address). */
const isBookingPhotoUrl = (value: string): boolean => {
  try {
    const url = new URL(value);
    return (
      url.origin === 'https://cf.bstatic.com' && url.pathname.startsWith('/xdata/images/hotel/')
    );
  } catch {
    return false;
  }
};
const placeOf = (index: number) => Math.min(index, PLACE_MAX);
/** A photo a manager hid or changed (stage 10, part 72): a read again leaves it as it is. */
const managerSet = (row: PriorityHotelPhotoRow): boolean => row.hidden || row.editedAt !== null;
const cut = (text: string | null, max: number): string | null =>
  text === null ? null : [...text].slice(0, max).join('');

/**
 * What a read page of a hotel at Booking.com leaves with us (stage 10, part 69; task 12, items
 * 11–17): the types of rooms — every one the page has, a type gone deleted with its photos —, the
 * first HOTEL_ROOM_PHOTOS_MAX photos of each type in Booking's order, and the general photos by
 * kind within BOOKING_PHOTO_LIMITS (pickBookingGallery: by Booking's captions, then — while a kind
 * has room — a model's look at those without one). A file is kept only as it came: a JPEG of
 * HOTEL_PHOTO_LONG_SIDE points and HOTEL_PHOTO_MAX_BYTES at most (no library of images on the
 * server), under `hotels/<hotel id>/<random id>`, while the folder has room
 * (`hotels.bookingPhotoFolderMb`). Read again: a photo kept is not fetched again; one of Booking.com
 * no more chosen is deleted with its file, but one a manager hid or changed (stage 10, part 72:
 * its kind, caption, place or type of room) stays as the manager left it, is never made anew and
 * takes a place of its kind or type; the agency's own photos are not touched. A page that is no page of a hotel touches nothing kept (item
 * 10). Nothing is fetched of Booking.com's pages here: the page and `fetchPhoto` are the caller's.
 */
@Injectable()
export class BookingPhotosIngest {
  constructor(
    @InjectDb() private readonly db: Db,
    @Inject(FILE_STORAGE) private readonly storage: FileStorage | null,
    @Inject(HOTEL_PHOTO_LABELER) private readonly labeler: HotelPhotoLabeler,
    @Inject(BookingPhotoHotels) private readonly hotels: Pick<BookingPhotoHotels, 'stale'>,
    @Inject(SettingsService) private readonly settings: Pick<SettingsService, 'get'>,
    @InjectPinoLogger(BookingPhotosIngest.name) private readonly logger: IngestLogger,
  ) {}

  /** Takes in the page `page` of the hotel `hotelId`, read at `pageUrl`. */
  async ingest(
    hotelId: string,
    pageUrl: string,
    page: BookingPage,
    fetchPhoto: FetchPhoto,
    options: { now?: Date; signal?: AbortSignal } = {},
  ): Promise<BookingPhotosResult> {
    const now = options.now ?? new Date();
    const result: BookingPhotosResult = {
      outcome: 'ok',
      rooms: 0,
      roomsGone: 0,
      roomPhotos: 0,
      kinds: {},
      fetched: 0,
      reused: 0,
      removed: 0,
      asked: 0,
      skipped: {},
      folderFull: false,
    };
    const storage = this.storage;
    if (storage === null) return { ...result, outcome: 'no_storage' };
    const [hotel] = await this.db
      .select({ kind: priorityHotels.kind, name: priorityHotels.name })
      .from(priorityHotels)
      .where(eq(priorityHotels.id, hotelId));
    if (hotel === undefined || hotel.kind !== 'hotel') return { ...result, outcome: 'no_hotel' };
    if (page.state !== 'hotel' || (page.rooms.length === 0 && page.gallery.length === 0)) {
      const outcome = page.state === 'check' ? 'check' : 'unknown';
      await this.failed(hotelId, pageUrl, outcome, now);
      // The name of a hotel of the list is no one's data: the log of errors names it (item 10).
      this.logger.warn({ hotelId, hotel: hotel.name, outcome }, 'booking page not read');
      return { ...result, outcome };
    }

    const limitBytes = (await this.settings.get('hotels.bookingPhotoFolderMb')) * MIB;
    let used = await this.#usedBytes();
    const fetchedBytes = new Map<number, Uint8Array | BookingPhotoSkip>();
    const skip = (reason: BookingPhotoSkip) => {
      result.skipped[reason] = (result.skipped[reason] ?? 0) + 1;
    };
    /** The bytes of a photo, fetched once a read; or why there are none. */
    const bytesOf = async (photo: BookingPagePhoto): Promise<Uint8Array | BookingPhotoSkip> => {
      const known = fetchedBytes.get(photo.id);
      if (known !== undefined) return known;
      let got: Uint8Array | BookingPhotoSkip;
      try {
        // Only Booking's own storage is ever fetched (readBookingPage takes no other address).
        if (!isBookingPhotoUrl(photo.url)) {
          this.logger.warn({ hotelId, photoId: photo.id }, 'booking photo address not fetched');
          fetchedBytes.set(photo.id, 'address');
          return 'address';
        }
        const bytes = await fetchPhoto(new URL(photo.url).href);
        result.fetched += 1;
        const size = jpegSize(bytes);
        got =
          size === undefined
            ? 'not_jpeg'
            : bytes.length > HOTEL_PHOTO_MAX_BYTES ||
                Math.max(size.width, size.height) > HOTEL_PHOTO_LONG_SIDE
              ? 'too_large'
              : bytes;
        if (typeof got === 'string') {
          this.logger.warn(
            { hotelId, photoId: photo.id, reason: got, bytes: bytes.length, ...size },
            'booking photo not kept',
          );
        }
      } catch (error) {
        // Stopped (the night's time is up): the read ends here, nothing is recorded as read.
        options.signal?.throwIfAborted();
        got = 'fetch';
        this.logger.warn(
          { hotelId, photoId: photo.id, reason: describeError(error) },
          'booking photo not fetched',
        );
      }
      fetchedBytes.set(photo.id, got);
      return got;
    };
    /** Keeps a chosen photo of the group `roomId`: its file, then its row. */
    const keep = async (chosen: Chosen, roomId: string | null): Promise<boolean> => {
      options.signal?.throwIfAborted();
      if (used >= limitBytes) {
        result.folderFull = true;
        skip('folder');
        return false;
      }
      const bytes = chosen.bytes ?? (await bytesOf(chosen.photo));
      if (typeof bytes === 'string') {
        skip(bytes);
        return false;
      }
      if (used + bytes.length > limitBytes) {
        result.folderFull = true;
        skip('folder');
        return false;
      }
      const storageKey = `hotels/${hotelId}/${randomUUID()}`;
      await storage.put(storageKey, Readable.from([Buffer.from(bytes)]), {
        maxBytes: HOTEL_PHOTO_MAX_BYTES,
        signal: options.signal ?? AbortSignal.timeout(30_000),
      });
      try {
        await this.db.insert(priorityHotelPhotos).values({
          hotelId,
          kind: chosen.kind,
          caption: cut(chosen.caption, HOTEL_PHOTO_CAPTION_MAX),
          position: chosen.place,
          storageKey,
          size: bytes.length,
          source: 'booking',
          roomId,
          bookingPhotoId: chosen.photo.id,
          sourceUrl: cut(chosen.photo.url, 1000),
          sourceCaption: cut(chosen.sourceCaption, 300),
          fetchedAt: now,
        });
      } catch (error) {
        await storage.remove(storageKey);
        throw error;
      }
      used += bytes.length;
      return true;
    };

    // The types of rooms: every one of the page, in its order; the others go with their photos.
    const rooms = page.rooms.slice(0, HOTEL_ROOMS_MAX);
    const roomIds = new Map<number, string>();
    for (const [index, room] of rooms.entries()) {
      roomIds.set(room.id, await this.#saveRoom(hotelId, room, placeOf(index), now));
    }
    result.rooms = rooms.length;
    // No type read (the blocks of the rooms changed, item 10): the types kept stay.
    const gone =
      rooms.length === 0
        ? []
        : await this.db
            .select({ id: priorityHotelRooms.id })
            .from(priorityHotelRooms)
            .where(
              and(
                eq(priorityHotelRooms.hotelId, hotelId),
                notInArray(
                  priorityHotelRooms.bookingId,
                  rooms.map((room) => room.id),
                ),
              ),
            );
    if (gone.length > 0) {
      const ids = gone.map((room) => room.id);
      const keys = await this.db
        .select({ storageKey: priorityHotelPhotos.storageKey })
        .from(priorityHotelPhotos)
        .where(inArray(priorityHotelPhotos.roomId, ids));
      await this.db.delete(priorityHotelRooms).where(inArray(priorityHotelRooms.id, ids));
      for (const { storageKey } of keys) await storage.remove(storageKey);
      result.roomsGone = gone.length;
      result.removed += keys.length;
    }

    // The photos a manager hid or changed (stage 10, part 72), wherever they are now: each stays
    // as the manager left it and is never made anew in any group; a copy of it the manager did not
    // touch (a photo Booking gives two types of rooms) stays where it is.
    const managers = new Set(
      (await this.#bookingPhotos(hotelId)).filter(managerSet).map((row) => row.bookingPhotoId),
    );

    // The photos of each type: the first of Booking's order but the manager's.
    for (const room of rooms) {
      const roomId = roomIds.get(room.id)!;
      const existing = await this.#bookingPhotos(hotelId, roomId);
      const present = new Set(
        existing.filter((row) => !managerSet(row)).map((row) => row.bookingPhotoId),
      );
      const wanted: Chosen[] = room.photos
        .map((photo, index) => ({ photo, index }))
        .filter(({ photo }) => !managers.has(photo.id) || present.has(photo.id))
        // The manager's photos shown in the type take their places (stage 10, part 72).
        .slice(
          0,
          Math.max(
            0,
            HOTEL_ROOM_PHOTOS_MAX - existing.filter((row) => managerSet(row) && !row.hidden).length,
          ),
        )
        .map(({ photo, index }) => ({
          photo,
          place: placeOf(index),
          kind: 'room' as const,
          caption: room.name,
          sourceCaption: photo.caption,
        }));
      result.removed += await this.#removeUnchosen(storage, existing, wanted);
      for (const chosen of wanted) {
        if (present.has(chosen.photo.id)) {
          result.reused += 1;
          result.roomPhotos += 1;
        } else if (await keep(chosen, roomId)) {
          result.roomPhotos += 1;
        }
      }
    }

    // The general photos: by Booking's captions, then a model's look while a kind has room.
    const existing = await this.#bookingPhotos(hotelId, null);
    const kept = new Map(
      existing.filter((row) => !managerSet(row)).map((row) => [row.bookingPhotoId, row]),
    );
    const places = new Map(page.gallery.map((photo, index) => [photo.id, placeOf(index)]));
    // The manager's general photos shown take the places of their kinds (stage 10, part 72).
    const taken = new Map<BookingPhotoKind, number>();
    for (const row of existing) {
      if (!managerSet(row) || row.hidden || row.kind === 'room') continue;
      taken.set(row.kind, (taken.get(row.kind) ?? 0) + 1);
    }
    const picked = pickBookingGallery(
      page.gallery.filter((photo) => !managers.has(photo.id) || kept.has(photo.id)),
      Object.fromEntries(
        BOOKING_PHOTO_KINDS.map((kind) => [
          kind,
          Math.max(0, BOOKING_PHOTO_LIMITS[kind] - (taken.get(kind) ?? 0)),
        ]),
      ) as Record<BookingPhotoKind, number>,
    );
    const hasRoom = (kind: BookingPhotoKind) => (taken.get(kind) ?? 0) < BOOKING_PHOTO_LIMITS[kind];
    const take = (kind: BookingPhotoKind) => taken.set(kind, (taken.get(kind) ?? 0) + 1);
    const chosen: Chosen[] = picked.kept.map(({ photo, kind }) => {
      take(kind);
      return {
        photo,
        place: places.get(photo.id) ?? PLACE_MAX,
        kind,
        caption: BOOKING_KIND_CAPTIONS[kind],
        sourceCaption: photo.caption,
      };
    });
    let labeler = true;
    for (const photo of picked.unknown) {
      if (!BOOKING_PHOTO_KINDS.some(hasRoom)) break;
      const before = kept.get(photo.id);
      if (before !== undefined) {
        // Looked at by a read before: its kind stands, no model is asked again.
        if (before.kind !== 'room' && hasRoom(before.kind)) {
          take(before.kind);
          chosen.push({
            photo,
            place: places.get(photo.id) ?? PLACE_MAX,
            kind: before.kind,
            caption: before.caption ?? BOOKING_KIND_CAPTIONS[before.kind],
            sourceCaption: before.sourceCaption,
          });
        }
        continue;
      }
      if (!labeler || used >= limitBytes) continue;
      const bytes = await bytesOf(photo);
      if (typeof bytes === 'string') {
        skip(bytes);
        continue;
      }
      const label = await this.labeler.label(bytes, options.signal);
      if (label === 'unavailable') {
        options.signal?.throwIfAborted();
        labeler = false;
        continue;
      }
      result.asked += 1;
      if (label === 'failed') continue;
      if (label.kind === 'other' || !hasRoom(label.kind)) {
        skip('not_kept_kind');
        continue;
      }
      take(label.kind);
      chosen.push({
        photo,
        place: places.get(photo.id) ?? PLACE_MAX,
        kind: label.kind,
        caption: BOOKING_KIND_CAPTIONS[label.kind],
        sourceCaption: label.caption === '' ? photo.caption : label.caption,
        bytes,
      });
    }
    // No gallery read (item 10): the general photos kept stay.
    if (page.gallery.length > 0) {
      result.removed += await this.#removeUnchosen(storage, existing, chosen);
    }
    for (const one of chosen) {
      const kind = one.kind as BookingPhotoKind;
      if (kept.has(one.photo.id)) result.reused += 1;
      else if (!(await keep(one, null))) continue;
      result.kinds[kind] = (result.kinds[kind] ?? 0) + 1;
    }

    options.signal?.throwIfAborted();
    // A photo that did not come is fetched at the next try, in BOOKING_RETRY_DAYS days, not 90.
    await this.#recordRead(hotelId, pageUrl, 'ok', now, (result.skipped.fetch ?? 0) > 0);
    this.logger.info(
      {
        hotelId,
        rooms: result.rooms,
        roomsGone: result.roomsGone,
        roomPhotos: result.roomPhotos,
        kinds: result.kinds,
        fetched: result.fetched,
        reused: result.reused,
        removed: result.removed,
        asked: result.asked,
        skipped: result.skipped,
        folderFull: result.folderFull,
      },
      'booking page taken in',
    );
    return result;
  }

  /**
   * The page of the hotel did not open (`failed`), asked to prove one is no robot (`check`) or was
   * no page of a hotel (`unknown`): tried again in BOOKING_RETRY_DAYS days; nothing kept is touched.
   */
  async failed(
    hotelId: string,
    pageUrl: string,
    outcome: Exclude<BookingReadOutcome, 'ok'>,
    now: Date = new Date(),
  ): Promise<void> {
    await this.#recordRead(hotelId, pageUrl, outcome, now);
  }

  /** How full the folder of the photos of the hotels is (item 17). */
  folder(): Promise<HotelPhotoFolder> {
    return hotelPhotoFolder(this.db, this.settings);
  }

  /**
   * Deletes the photos of Booking.com — hidden ones too — and the types of rooms of the hotels that
   * lose them (BookingPhotoHotels.stale, item 18), with their files and the record of their reads;
   * the agency's own photos stay. How many hotels and photos.
   */
  async sweep(now: Date = new Date()): Promise<{ hotels: number; photos: number }> {
    const hotelIds = await this.hotels.stale(now);
    let photos = 0;
    for (const hotelId of hotelIds) {
      const gone = await this.db.transaction(async (tx) => {
        const rows = await tx
          .delete(priorityHotelPhotos)
          .where(
            and(
              eq(priorityHotelPhotos.hotelId, hotelId),
              eq(priorityHotelPhotos.source, 'booking'),
            ),
          )
          .returning({ storageKey: priorityHotelPhotos.storageKey });
        await tx.delete(priorityHotelRooms).where(eq(priorityHotelRooms.hotelId, hotelId));
        await tx.delete(priorityHotelReads).where(eq(priorityHotelReads.hotelId, hotelId));
        return rows;
      });
      for (const { storageKey } of gone) await this.storage?.remove(storageKey);
      photos += gone.length;
    }
    if (hotelIds.length > 0) {
      this.logger.info({ hotels: hotelIds.length, photos }, 'booking photos swept');
    }
    return { hotels: hotelIds.length, photos };
  }

  /** The bytes of every photo kept (the sum of `size`). */
  #usedBytes(): Promise<number> {
    return usedPhotoBytes(this.db);
  }

  /** The row of a type of room, made or brought up to the page; its id. */
  async #saveRoom(
    hotelId: string,
    room: BookingPageRoom,
    position: number,
    now: Date,
  ): Promise<string> {
    const small = (value: number | null) =>
      value === null || value > 32_767 ? null : Math.max(0, value);
    const values = {
      name: cut(room.name, 300)!,
      fullName: cut(room.fullName, 500)!,
      typeName: cut(room.typeName, 200),
      description: cut(room.description, 5000),
      adults: small(room.adults),
      children: small(room.children),
      guests: small(room.guests),
      area: room.area !== null && room.area > 0 ? room.area : null,
      beds: room.beds,
      extraBeds: small(room.extraBeds),
      cots: small(room.cots),
      position,
      readAt: now,
    };
    const [row] = await this.db
      .insert(priorityHotelRooms)
      .values({ hotelId, bookingId: room.id, ...values })
      .onConflictDoUpdate({
        target: [priorityHotelRooms.hotelId, priorityHotelRooms.bookingId],
        set: values,
      })
      .returning({ id: priorityHotelRooms.id });
    return row!.id;
  }

  /**
   * The photos of Booking.com of one group of the hotel (`roomId`; null — the general ones;
   * undefined — of every group).
   */
  #bookingPhotos(hotelId: string, roomId?: string | null): Promise<PriorityHotelPhotoRow[]> {
    return this.db
      .select()
      .from(priorityHotelPhotos)
      .where(
        and(
          eq(priorityHotelPhotos.hotelId, hotelId),
          eq(priorityHotelPhotos.source, 'booking'),
          roomId === undefined
            ? undefined
            : roomId === null
              ? isNull(priorityHotelPhotos.roomId)
              : eq(priorityHotelPhotos.roomId, roomId),
        ),
      );
  }

  /** Deletes the photos of `existing` not the manager's and not chosen, with their files; how many. */
  async #removeUnchosen(
    storage: FileStorage,
    existing: readonly PriorityHotelPhotoRow[],
    chosen: readonly Chosen[],
  ): Promise<number> {
    const ids = new Set(chosen.map((one) => one.photo.id));
    const gone = existing.filter(
      (row) => !managerSet(row) && (row.bookingPhotoId === null || !ids.has(row.bookingPhotoId)),
    );
    if (gone.length === 0) return 0;
    // A manager may have hidden or changed one since it was read (stage 10, part 72): it stays.
    const deleted = await this.db
      .delete(priorityHotelPhotos)
      .where(
        and(
          inArray(
            priorityHotelPhotos.id,
            gone.map((row) => row.id),
          ),
          eq(priorityHotelPhotos.hidden, false),
          isNull(priorityHotelPhotos.editedAt),
        ),
      )
      .returning({ storageKey: priorityHotelPhotos.storageKey });
    for (const row of deleted) await storage.remove(row.storageKey);
    return deleted.length;
  }

  /** The record of a read: its outcome, and when the page is read again. */
  async #recordRead(
    hotelId: string,
    pageUrl: string,
    outcome: BookingReadOutcome,
    now: Date,
    soon = false,
  ): Promise<void> {
    const ok = outcome === 'ok';
    const nextAt = new Date(
      now.getTime() + (ok && !soon ? BOOKING_READ_AGAIN_DAYS : BOOKING_RETRY_DAYS) * DAY_MS,
    );
    const values = {
      pageUrl,
      outcome,
      attemptedAt: now,
      nextAt,
      ...(ok ? { readAt: now } : {}),
    };
    await this.db
      .insert(priorityHotelReads)
      .values({ hotelId, ...values })
      .onConflictDoUpdate({ target: priorityHotelReads.hotelId, set: values });
  }
}
