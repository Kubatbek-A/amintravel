import * as z from 'zod';

/*
 * The photos kept of the hotels of «Отели турфирмы» (stage 10, part 61): up to HOTEL_PHOTOS_MAX of
 * a hotel — the hotel, a room, the beach, the grounds — with a caption and in an order, each a JPEG
 * of HOTEL_PHOTO_MAX_BYTES and HOTEL_PHOTO_LONG_SIDE points at most, kept with the files of
 * messages. The managers do not upload photos (the owner, 2026-12-08, part 65): the API has no
 * route that takes a file; a manager captions, orders and deletes the photos that are kept. The bot
 * sends them first, then the photos of the
 * page of the hotel at Kompas, then the link of the hotel at Booking.com; the card of a tour shows
 * them first too. The kinds and the limits are the API's table's own (a test checks they agree).
 */

export const HOTEL_PHOTO_KINDS = ['hotel', 'room', 'beach', 'territory'] as const;
export type HotelPhotoKind = (typeof HOTEL_PHOTO_KINDS)[number];
/** Photos of a hotel at most. */
export const HOTEL_PHOTOS_MAX = 10;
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
  /** Its place: 0 — the first. */
  position: z.int().min(0),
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

/** Body of `PUT /api/priority-hotels/:id/photos/:photoId`: what it shows and its caption. */
export const HotelPhotoChangeSchema = z.strictObject({
  kind: z.enum(HOTEL_PHOTO_KINDS),
  caption: Caption,
});
export type HotelPhotoChange = z.input<typeof HotelPhotoChangeSchema>;

/** Body of `PUT /api/priority-hotels/:id/photos/order`: every photo of the hotel, in the new order. */
export const HotelPhotoOrderSchema = z.strictObject({
  ids: z.array(z.uuid()).min(1).max(HOTEL_PHOTOS_MAX),
});
export type HotelPhotoOrder = z.infer<typeof HotelPhotoOrderSchema>;

/**
 * Response of `GET /api/hotel-photos/coverage` (task 12, item 5): the hotels shown to the customers
 * or opened by the managers in `days` days, and how many of them have photos — the agency's own
 * (`own`), else the page at Kompas (`operator`); of the rest, those with a link at Booking.com
 * (`bookingOnly`) and those with nothing (`none`).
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
  /** 400: the order does not name every photo of the hotel once. */
  badOrder: 'HOTEL_PHOTO_BAD_ORDER',
} as const;
