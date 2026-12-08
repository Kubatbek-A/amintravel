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
 * given — hidden or not. A photo of a type of room stays a room's.
 */
export const HotelPhotoChangeSchema = z.strictObject({
  kind: z.enum(HOTEL_PHOTO_KINDS),
  caption: Caption,
  hidden: z.boolean().optional(),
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

/**
 * Response of `GET /api/hotel-photos/coverage` (task 12, item 5): the hotels shown to the customers
 * or opened by the managers in `days` days, and how many of them have photos — those kept here
 * (`own`: of Booking.com or the agency's, general and not hidden), else the page at Kompas
 * (`operator`); of the rest, those with a link at Booking.com (`bookingOnly`) and those with
 * nothing (`none`).
 */
export const HotelPhotoCoverageSchema = z.object({
  days: z.int().min(1),
  shown: z.int().min(0),
  own: z.int().min(0),
  operator: z.int().min(0),
  bookingOnly: z.int().min(0),
  none: z.int().min(0),
});
export type HotelPhotoCoverage = z.infer<typeof HotelPhotoCoverageSchema>;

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
} as const;
