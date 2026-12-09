import * as z from 'zod';

/*
 * The photos kept of the hotels of «Отели турфирмы» (stage 10, part 61; part 69 — task 12, items
 * 11–18): the photos of the pages of the hotels at Booking.com read at night (`booking`) — up to
 * the limits of the kinds of the general photos and HOTEL_ROOM_PHOTOS_MAX of each type of room —,
 * and the agency's own (`own`, none uploaded since part 65). Each a JPEG of HOTEL_PHOTO_MAX_BYTES
 * and HOTEL_PHOTO_LONG_SIDE points at most, kept with the files of messages; a manager may change
 * what one shows, its caption, its place and hide it (`hidden`: never sent). The managers do not
 * upload photos (the owner, 2026-12-08, part 65): the API has no route that takes a file. The bot
 * sends the general ones first, then the photos of the page of the hotel at Kompas, then the link
 * of the hotel at Booking.com; the card of a tour shows them first too. The kinds are the API's
 * table's own (a test checks they agree).
 */

/**
 * What a photo shows, in the order the general ones are shown: the hotel (the facade, a view of
 * it), the beach, a pool, the grounds, a restaurant and food, a bar, entertainment, for children, a
 * spa and sports (task 12, item 13) — and a room.
 */
export const HOTEL_PHOTO_KINDS = [
  'hotel',
  'beach',
  'pool',
  'territory',
  'food',
  'bar',
  'fun',
  'kids',
  'spa',
  'room',
] as const;
export type HotelPhotoKind = (typeof HOTEL_PHOTO_KINDS)[number];
/**
 * The categories of a type of room (stage 10, part 71; task 12, items 19–20), counted from what the
 * page said of it, not from a picture: for one, two, three, with children, with an extra bed,
 * connecting. A type may be of several or of none.
 */
export const HOTEL_ROOM_CATEGORIES = [
  'single',
  'double',
  'triple',
  'family',
  'extra_bed',
  'connecting',
] as const;
export type HotelRoomCategory = (typeof HOTEL_ROOM_CATEGORIES)[number];
/** Where a photo came from: the page of the hotel at Booking.com, a tour operator's, the agency's. */
export const HOTEL_PHOTO_SOURCES = ['booking', 'operator', 'own'] as const;
export type HotelPhotoSource = (typeof HOTEL_PHOTO_SOURCES)[number];
/** Photos of a hotel one order names at most: a group — the general ones, or of a type of room. */
export const HOTEL_PHOTOS_MAX = 100;
/** The agency's own photos of a hotel at most (part 61). */
export const HOTEL_OWN_PHOTOS_MAX = 10;
/** The photos of a type of room kept at most: the first of Booking's order (task 12, item 12). */
export const HOTEL_ROOM_PHOTOS_MAX = 3;
export const HOTEL_PHOTO_CAPTION_MAX = 150;
/** The longer side of a kept photo, in points, at most. */
export const HOTEL_PHOTO_LONG_SIDE = 1280;
/** The largest JPEG kept. */
export const HOTEL_PHOTO_MAX_BYTES = 400 * 1024;

/** Where a photo is served (`GET /api/hotel-photos/:id`): for the panel, and — with the domain — the channels. */
export const hotelPhotoPath = (id: string): string => `/api/hotel-photos/${id}`;

const Iso = z.iso.datetime({ offset: true });

/** A photo of a hotel of the list. */
export const HotelPhotoSchema = z.object({
  id: z.uuid(),
  kind: z.enum(HOTEL_PHOTO_KINDS),
  caption: z.string().nullable(),
  /** Its place in its group (the general photos, or those of its type of room): 0 — the first. */
  position: z.int().min(0),
  source: z.enum(HOTEL_PHOTO_SOURCES),
  /** The type of room the photo is of (`priority_hotel_rooms`); null — a general photo. */
  roomId: z.uuid().nullable(),
  /** Hidden by a manager: never sent, never shown to the bot. */
  hidden: z.boolean(),
  /**
   * Changed by a manager (stage 10, part 72): what it shows, its caption, its place, its type of
   * room or hidden — a read of the page again leaves it as the manager set it.
   */
  edited: z.boolean().default(false),
  /** The bytes of the file. */
  size: z.int().min(1),
  /** hotelPhotoPath. */
  url: z.string(),
  createdAt: Iso,
});
export type HotelPhoto = z.infer<typeof HotelPhotoSchema>;

/** Response of `GET /api/priority-hotels/:id/photos`: in their order. */
export const HotelPhotoListResponseSchema = z.object({ photos: z.array(HotelPhotoSchema) });
export type HotelPhotoListResponse = z.infer<typeof HotelPhotoListResponseSchema>;

const Caption = z
  .string()
  .max(HOTEL_PHOTO_CAPTION_MAX)
  .nullable()
  .default(null)
  .transform((text) => {
    const line = text?.replace(/\s+/gu, ' ').trim() ?? '';
    return line === '' ? null : line;
  });

/**
 * Body of `PUT /api/priority-hotels/:id/photos/:photoId`: what it shows, its caption, and — when
 * given — hidden or not, and the type of room it is of (stage 10, part 72: an id of
 * `GET /api/priority-hotels/:id/rooms`; null — a general photo). A photo of a type of room shows a
 * room (`kind: 'room'`).
 */
export const HotelPhotoChangeSchema = z.strictObject({
  kind: z.enum(HOTEL_PHOTO_KINDS),
  caption: Caption,
  hidden: z.boolean().optional(),
  roomId: z.uuid().nullable().optional(),
});
export type HotelPhotoChange = z.input<typeof HotelPhotoChangeSchema>;

/**
 * Body of `PUT /api/priority-hotels/:id/photos/order`: every photo of one group of the hotel — its
 * general photos, or those of one type of room — in the new order.
 */
export const HotelPhotoOrderSchema = z.strictObject({
  ids: z.array(z.uuid()).min(1).max(HOTEL_PHOTOS_MAX),
});
export type HotelPhotoOrder = z.infer<typeof HotelPhotoOrderSchema>;

/** The beds of a type of room as Booking names them (`SINGLE_BED`, `SOFA_BED`, …) and how many. */
export const HotelRoomBedSchema = z.object({ kind: z.string(), count: z.int().min(1) });
export type HotelRoomBed = z.infer<typeof HotelRoomBedSchema>;

/**
 * A type of room of a hotel of the list as its page at Booking.com shows it (stage 10, part 72;
 * task 12, items 11, 19, 25): its name, what it holds at most (adults, children, guests in all;
 * null — the page does not say), its area in square metres, the ways its beds are set, the extra
 * beds and cots, and its categories (counted from these, never from a picture).
 */
export const HotelRoomSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  /** Booking's general type («Двухместный с 1 кроватью»). */
  typeName: z.string().nullable(),
  adults: z.int().min(0).nullable(),
  children: z.int().min(0).nullable(),
  guests: z.int().min(0).nullable(),
  area: z.number().positive().nullable(),
  beds: z.array(z.array(HotelRoomBedSchema)),
  extraBeds: z.int().min(0).nullable(),
  cots: z.int().min(0).nullable(),
  categories: z.array(z.enum(HOTEL_ROOM_CATEGORIES)),
  /** When the page that said it was read. */
  readAt: Iso,
});
export type HotelRoom = z.infer<typeof HotelRoomSchema>;

/** Response of `GET /api/priority-hotels/:id/rooms`: the types of rooms in Booking's order. */
export const HotelRoomListResponseSchema = z.object({ rooms: z.array(HotelRoomSchema) });
export type HotelRoomListResponse = z.infer<typeof HotelRoomListResponseSchema>;

/**
 * Response of `GET /api/hotel-photos/coverage` (task 12, items 5 and 29): the hotels shown to the
 * customers or opened by the managers in `days` days, and how many of them have photos — those kept
 * here (`own`: general and not hidden; of them `ownBooking` with photos of Booking.com, `ownAgency`
 * with the agency's own only — stage 10, part 72), else the page at Kompas (`operator`); of the
 * rest, those with a link at Booking.com (`bookingOnly`) and those with nothing (`none`).
 */
export const HotelPhotoCoverageSchema = z.object({
  days: z.int().min(1),
  shown: z.int().min(0),
  own: z.int().min(0),
  ownBooking: z.int().min(0).default(0),
  ownAgency: z.int().min(0).default(0),
  operator: z.int().min(0),
  bookingOnly: z.int().min(0),
  none: z.int().min(0),
});
export type HotelPhotoCoverage = z.infer<typeof HotelPhotoCoverageSchema>;

/** The nights of the reading shown, at most (`GET /api/hotel-photos/reading`). */
export const HOTEL_PHOTO_READING_NIGHTS = 14;

/**
 * One night of the photos of Booking.com (stage 10, part 70; task 12, items 9 and 28): `good`;
 * `bad` — a check «не робот», or more than half of the pages opened gave nothing; `idle` — nothing
 * to read; `no_browser` — the browser did not answer. `stopped`: why it ended before its last hotel —
 * the check, its time (7 hours), the browser gone. `switchedOff`: it switched the reading off
 * (the third bad night in a row). Numbers only: hotels due, opened, read well, not opened, not read,
 * checks; types of rooms, photos of the rooms, general photos by kind, files fetched, photos shown
 * to the model; the folder after the night.
 */
export const HotelPhotoNightSchema = z.object({
  startedAt: z.iso.datetime({ offset: true }),
  finishedAt: z.iso.datetime({ offset: true }),
  verdict: z.enum(['good', 'bad', 'idle', 'no_browser']),
  stopped: z.enum(['check', 'time', 'browser']).nullable(),
  switchedOff: z.boolean(),
  queued: z.int().min(0),
  opened: z.int().min(0),
  ok: z.int().min(0),
  failed: z.int().min(0),
  unknown: z.int().min(0),
  checks: z.int().min(0),
  rooms: z.int().min(0),
  roomPhotos: z.int().min(0),
  kinds: z.partialRecord(z.enum(HOTEL_PHOTO_KINDS), z.int().min(0)),
  fetched: z.int().min(0),
  asked: z.int().min(0),
  usedBytes: z.int().min(0),
});
export type HotelPhotoNight = z.infer<typeof HotelPhotoNightSchema>;

/**
 * The hotels of «Отели турфирмы» of the countries read and their pages at Booking.com (stage 10,
 * part 76): the switched-on hotels (not chains); with a page the reading goes by; waiting for the
 * search of their page (a row `pending`, or a hotel of the catalogs that matches them by name and has
 * no row yet); searched and nothing found (never again by the code); no hotel of the catalogs matches
 * them by name (nothing to search by: a manager may set a link).
 */
export const HotelPhotoLinksSchema = z.object({
  total: z.int().min(0),
  linked: z.int().min(0),
  waiting: z.int().min(0),
  searched: z.int().min(0),
  unmatched: z.int().min(0),
});
export type HotelPhotoLinks = z.infer<typeof HotelPhotoLinksSchema>;

/**
 * Response of `GET /api/hotel-photos/reading` (administrators; stage 10, part 70 — the numbers of
 * task 12, item 28; the panel shows them in part 72): whether the reading is on; the hotels whose
 * page was read well at least once, and those due now (never read, or due again; the night takes
 * `hotels.bookingPhotoNightly` of them); the folder of the photos and its limit; the last nights,
 * the newest first.
 */
export const HotelPhotoReadingSchema = z.object({
  enabled: z.boolean(),
  /**
   * The job of the reading now (stage 10, part 72): `queued` — waiting for the worker, `running` —
   * reading; null — none.
   */
  job: z.enum(['queued', 'running']).nullable().default(null),
  hotels: z.object({ read: z.int().min(0), waiting: z.int().min(0) }),
  /** The pages at Booking.com of the hotels of the list (stage 10, part 76); null — not said. */
  links: HotelPhotoLinksSchema.nullable().default(null),
  /**
   * The pass reading now (stage 10, part 81 — the owner: «происходит ли дальше загрузка?»): when it
   * started, the pages tried since (`priority_hotel_reads.attempted_at`), and of how many — those
   * tried and those due now, within the limit of a night; null — none reads (or not said).
   */
  progress: z
    .object({ startedAt: Iso, done: z.int().min(0), of: z.int().min(0) })
    .nullable()
    .default(null),
  /** When the reading waiting in the queue starts (stage 10, part 81); null — at once, or none. */
  startsAt: Iso.nullable().default(null),
  /**
   * The searches of the pages of the hotels of the list (stage 10, part 81): the hotels left to
   * search (`links.waiting`) and why the searches stop today — switched off (or the daily limit 0),
   * the daily limit of searches reached, half of the AI's money of the day spent; null — they go
   * on. Null — not said.
   */
  linkSearch: z
    .object({
      left: z.int().min(0),
      stopped: z.enum(['off', 'limit', 'budget']).nullable(),
    })
    .nullable()
    .default(null),
  folder: z.object({ usedBytes: z.int().min(0), limitBytes: z.int().min(0) }),
  nights: z.array(HotelPhotoNightSchema).max(HOTEL_PHOTO_READING_NIGHTS),
});
export type HotelPhotoReading = z.infer<typeof HotelPhotoReadingSchema>;

/**
 * Response of `POST /api/hotel-photos/reading/run` (administrators; stage 10, part 72): `queued` —
 * a reading is put in the queue now; `already` — one waits or runs already (the queue takes one at
 * a time); `off` — the reading is switched off (`hotels.bookingPhotos`). Nothing is added but with
 * `queued`.
 */
export const HotelPhotoReadingRunSchema = z.object({
  status: z.enum(['queued', 'already', 'off']),
});
export type HotelPhotoReadingRun = z.infer<typeof HotelPhotoReadingRunSchema>;

/**
 * Response of `POST /api/hotel-photos/reading/links` (administrators; stage 10, part 76 — «Найти
 * ссылки Booking»): `queued` — the searches of the pages of the hotels of the list waiting for one
 * put in the queue (`queued` of them now: `hotels.bookingDailyLimit` at most, the rest the next
 * passes), `off` — `hotels.bookingLinks` off or the daily limit 0, nothing put; the numbers of the
 * hotels as `links` of the reading; `reading` — the reading of the pages put in the queue an hour
 * later (`queued`), one waits or runs already (`already`), the reading off (`off`), none needed
 * (null: no search put).
 */
export const HotelPhotoLinksRunSchema = HotelPhotoLinksSchema.extend({
  status: z.enum(['queued', 'off']),
  queued: z.int().min(0),
  reading: z.enum(['queued', 'already', 'off']).nullable(),
});
export type HotelPhotoLinksRun = z.infer<typeof HotelPhotoLinksRunSchema>;

/** `code` values of ApiError the routes answer with. The admin panel translates by code. */
export const HotelPhotoErrorCode = {
  /** 404: no such photo of the hotel. */
  notFound: 'HOTEL_PHOTO_NOT_FOUND',
  /** 409: a chain has no photos: a hotel's row only. */
  chain: 'HOTEL_PHOTO_CHAIN',
  /** 503: the server keeps no files (no MEDIA_DIR). */
  noStorage: 'HOTEL_PHOTO_NO_STORAGE',
  /** 400: the order does not name every photo of one group of the hotel once. */
  badOrder: 'HOTEL_PHOTO_BAD_ORDER',
  /** 400: a photo of a type of room shows a room. */
  badKind: 'HOTEL_PHOTO_BAD_KIND',
  /** 400: the hotel has no such type of room (stage 10, part 72). */
  badRoom: 'HOTEL_PHOTO_BAD_ROOM',
} as const;
