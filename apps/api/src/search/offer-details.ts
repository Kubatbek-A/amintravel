import {
  EMPTY_HOTEL_LINKS,
  type HotelPhotoKind,
  OFFER_HOTEL_ALL_PHOTOS_MAX,
  OFFER_HOTEL_PHOTOS_MAX,
  type OfferBookingRoom,
  type OfferDetails,
  type OfferHotelLinks,
  type OfferHotelResponse,
  type OfferTourRoom,
} from '@amin/contracts';
import * as z from 'zod';
import type { HotelInfo } from './hotel-details.js';
import { type OfferCardRow, toOfferSummary } from './search-store.js';

/** A field of `offers.raw`: absent, or of another form (an older release, a supplier) — not said. */
const said = <T extends z.ZodType>(schema: T) => schema.optional().catch(undefined);
/** A text of the supplier, as the adapter keeps it. */
const text = said(z.string().trim().min(1).max(1_000));
const day = said(z.iso.date());
/** A page of the supplier: `https://` only, as the adapter keeps it (read again all the same). */
const link = said(z.url({ protocol: /^https$/ }).max(500));

/**
 * What the card of a tour reads of `offers.raw` (the adapter's `details`: samo-prices.ts). Each
 * field on its own: one of another form is not said, the rest stay.
 */
const RawSchema = z.object({
  checkOut: day,
  hotelNights: said(z.int().min(1)),
  tour: text,
  programType: text,
  placement: text,
  specialOffer: text,
  specialOfferUntil: day,
  earlyBooking: said(z.boolean()),
  flight: text,
  /** The class of the flight (stage 6, part 5g: `freights.econom.class`). */
  flightClass: text,
  /** The possible times of the flight there, `HH:MM` (stage 9, part 3: `listTime`). */
  departureTimes: said(
    z
      .array(z.string().regex(/^\d{2}:\d{2}$/))
      .min(1)
      .max(4),
  ),
  /** 1 — the package has no hotel, 2 — no flight; none — the whole package (stage 9, part 3). */
  packetType: said(z.int().min(1).max(2)),
  /** The days in the hotel, when they are not the days of the flights (stage 9, part 5). */
  hotelCheckIn: day,
  hotelCheckOut: day,
  /** The supplier's id of the currency of the price: the extras are asked in it (stage 9, part 5). */
  currencyId: said(z.string().regex(/^\d+$/).max(20)),
  hotelAttributes: said(z.array(z.string().max(100)).max(20)),
  roomNote: text,
  mealNote: text,
  /** The meal group of the supplier (stage 10, part 4: the class of the meal). */
  mealGroup: text,
  specialOfferNote: text,
  note: text,
  cancelBefore: day,
  cancelPenalty: said(z.number().nonnegative()),
  cancelPenaltyCurrency: text,
  receivingParty: text,
  hotelUrl: link,
  tourUrl: link,
  bookable: said(z.boolean()),
  /** The flight is a scheduled one (`freightExternal`, stage 10, part 31: flight-kind.ts). */
  regularFlight: said(z.boolean()),
});

/**
 * The description of a hotel as `GET /api/offers/:id/hotel` answers it (stage 5, part 6), with the
 * links of the hotel (stage 6, part 5c: whatever the status of the description).
 */
/**
 * What the package of a tour is made of, by its kind (stage 9, part 3): the whole package of both
 * suppliers (the owner, 2026-10-27: the flight there and back, the group transfer, the hotel, the
 * medical insurance), or its one part. Words for the customer.
 */
export function packageItems(packetType: number | undefined): string[] {
  if (packetType === 1) return ['авиаперелёт туда и обратно'];
  if (packetType === 2) return ['проживание'];
  return [
    'авиаперелёт туда и обратно',
    'групповой трансфер аэропорт - отель - аэропорт',
    'проживание',
    'медицинская страховка',
  ];
}

export function toOfferHotel(
  info: HotelInfo,
  links: OfferHotelLinks = EMPTY_HOTEL_LINKS,
): OfferHotelResponse {
  if (info.status !== 'found') {
    return {
      status: info.status,
      description: null,
      location: null,
      transfer: null,
      address: null,
      amenities: [],
      photos: [],
      fetchedAt: null,
      source: null,
      rooms: [],
      notes: null,
      links,
    };
  }
  return {
    status: 'found',
    description: info.description,
    location: info.location,
    transfer: info.transfer,
    address: info.address,
    amenities: info.amenities.map(({ group, name, value }) => ({
      group: group ?? null,
      name,
      value: value ?? null,
    })),
    photos: info.photos.map(({ url, note }) => ({ url, note: note ?? null })),
    fetchedAt: info.fetchedAt.toISOString(),
    source: 'supplier',
    rooms: [],
    notes: null,
    links,
  };
}

/**
 * The card's hotel with the agency's own photos first (stage 10, part 61; task 12, item 3: own →
 * the supplier's page → the link at Booking.com), the caption as the photo's note — part 72: with
 * its kind and, of the room of the tour, marked so; and the type of room of the tour apart. A hotel
 * the supplier says nothing of, or whose descriptions are off, is `found` with the photos alone: the
 * card shows photos of a hotel `found` or not, but nothing of one `off`. Stage 10, part 82: the
 * photos of every type of room with its place in `bookingRooms`; each source within its own limit
 * (cardPhotos; the supplier's OFFER_HOTEL_PHOTOS_MAX), none crowds another out.
 */
export function withOwnPhotos(
  hotel: OfferHotelResponse,
  own: readonly {
    url: string;
    caption: string | null;
    kind?: HotelPhotoKind;
    tourRoom?: true;
    room?: number;
  }[],
  tourRoom: OfferTourRoom | null = null,
  rooms: readonly OfferBookingRoom[] = [],
): OfferHotelResponse {
  if (own.length === 0) return hotel;
  const photos = [
    ...own.map(({ url, caption, kind, tourRoom: ofTour, room }) => ({
      url,
      note: caption,
      ...(kind === undefined ? {} : { kind }),
      ...(ofTour === true ? { tourRoom: true } : {}),
      ...(room === undefined ? {} : { room }),
    })),
    ...hotel.photos.slice(0, OFFER_HOTEL_PHOTOS_MAX),
  ].slice(0, OFFER_HOTEL_ALL_PHOTOS_MAX);
  return {
    ...hotel,
    status: hotel.status === 'off' ? 'found' : hotel.status,
    photos,
    ...(tourRoom === null ? {} : { tourRoom }),
    ...(rooms.length === 0 ? {} : { bookingRooms: [...rooms] }),
  };
}

/**
 * What the card of a tour reads of `offers.raw`: each field as RawSchema reads it, absent when it is
 * not said; the whole of it absent when `raw` is not an object. The AI's `get_offer_details` reads
 * some of the same fields (stage 5, part 6).
 */
export function readOfferRaw(raw: unknown): Partial<z.output<typeof RawSchema>> {
  const parsed = RawSchema.safeParse(raw);
  return parsed.success ? parsed.data : {};
}

/**
 * The card of a tour (stage 4, part 7): the short fields of the offer, its supplier, when it was
 * found, and what else the supplier said of it — null for what it did not say.
 */
export function toOfferDetails(offer: OfferCardRow): OfferDetails {
  const raw = readOfferRaw(offer.raw);
  return {
    ...toOfferSummary(offer),
    supplierName: offer.supplierName,
    foundAt: offer.createdAt.toISOString(),
    checkOut: raw.checkOut ?? null,
    hotelNights: raw.hotelNights ?? null,
    tour: raw.tour ?? null,
    programType: raw.programType ?? null,
    placement: raw.placement ?? null,
    specialOffer: raw.specialOffer ?? null,
    specialOfferUntil: raw.specialOfferUntil ?? null,
    earlyBooking: raw.earlyBooking ?? false,
    flight: raw.flight ?? null,
    departureTimes: raw.departureTimes ?? [],
    packageItems: packageItems(raw.packetType),
    hotelCheckIn: raw.hotelCheckIn ?? null,
    hotelCheckOut: raw.hotelCheckOut ?? null,
    hotelAttributes: raw.hotelAttributes ?? [],
    roomNote: raw.roomNote ?? null,
    mealNote: raw.mealNote ?? null,
    specialOfferNote: raw.specialOfferNote ?? null,
    note: raw.note ?? null,
    cancelBefore: raw.cancelBefore ?? null,
    cancelPenalty: raw.cancelPenalty ?? null,
    cancelPenaltyCurrency: raw.cancelPenaltyCurrency ?? null,
    receivingParty: raw.receivingParty ?? null,
    hotelUrl: raw.hotelUrl ?? null,
    tourUrl: raw.tourUrl ?? null,
    bookable: raw.bookable ?? null,
  };
}
