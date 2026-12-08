import * as z from 'zod';

/*
 * The agency's own photos of its hotels (stage 10, part 61; task 12, item 3 — the owner,
 * 2026-12-07: Booking.com gives no photos to the server): a manager or an administrator uploads up
 * to HOTEL_PHOTOS_MAX photos to a hotel of «Отели турфирмы» — the hotel, a room, the beach, the
 * grounds — with a caption and in an order. The panel makes each a JPEG of HOTEL_PHOTO_LONG_SIDE
 * points on its longer side at most before it goes; the API takes a JPEG of HOTEL_PHOTO_MAX_BYTES at
 * most and keeps it with the files of messages. The bot sends them first, then the photos of the
 * page of the hotel at Kompas, then the link of the hotel at Booking.com; the card of a tour shows
 * them first too. The kinds and the limits are the API's table's own (a test checks they agree).
 */

export const HOTEL_PHOTO_KINDS = ['hotel', 'room', 'beach', 'territory'] as const;
export type HotelPhotoKind = (typeof HOTEL_PHOTO_KINDS)[number];
/** Photos of a hotel at most. */
export const HOTEL_PHOTOS_MAX = 10;
export const HOTEL_PHOTO_CAPTION_MAX = 150;
/** The longer side of a photo as the panel sends it, in points. */
export const HOTEL_PHOTO_LONG_SIDE = 1280;
/** What the panel aims a photo at: it lowers the quality until the JPEG is this small. */
export const HOTEL_PHOTO_TARGET_BYTES = 300 * 1024;
/** The largest JPEG the API takes. */
export const HOTEL_PHOTO_MAX_BYTES = 400 * 1024;
/** The largest file the panel compresses (a photo of a phone). */
export const HOTEL_PHOTO_SOURCE_MAX_BYTES = 25 * 1024 * 1024;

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

/**
 * Body of `POST /api/priority-hotels/:id/photos`: the JPEG as base64 (HOTEL_PHOTO_MAX_BYTES at
 * most), what it shows, a caption. It goes last.
 */
export const HotelPhotoUploadSchema = z.strictObject({
  kind: z.enum(HOTEL_PHOTO_KINDS),
  caption: Caption,
  data: z
    .string()
    .max(Math.ceil(HOTEL_PHOTO_MAX_BYTES / 3) * 4)
    .regex(/^[A-Za-z0-9+/]+={0,2}$/u),
});
export type HotelPhotoUpload = z.input<typeof HotelPhotoUploadSchema>;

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
  /** 409: the hotel has HOTEL_PHOTOS_MAX photos already. */
  tooMany: 'HOTEL_PHOTOS_TOO_MANY',
  /** 400: not a JPEG, or larger than HOTEL_PHOTO_MAX_BYTES or HOTEL_PHOTO_LONG_SIDE. */
  badFile: 'HOTEL_PHOTO_BAD_FILE',
  /** 409: a chain has no photos: a hotel's row only. */
  chain: 'HOTEL_PHOTO_CHAIN',
  /** 503: the server keeps no files (no MEDIA_DIR). */
  noStorage: 'HOTEL_PHOTO_NO_STORAGE',
  /** 400: the order does not name every photo of the hotel once. */
  badOrder: 'HOTEL_PHOTO_BAD_ORDER',
} as const;
