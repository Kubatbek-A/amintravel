import * as z from 'zod';
import { HOTEL_PHOTO_KINDS, HOTEL_ROOM_CATEGORIES, HotelRoomBedSchema } from './hotel-photos.js';
import {
  HOTEL_DETAILS_SOURCES,
  OFFER_HOTEL_ROOMS_MAX,
  OfferHotelLinksSchema,
  OfferHotelRoomSchema,
} from './hotels.js';
import { OFFER_AVAILABILITY, OfferSummarySchema } from './search.js';

/*
 * The card of a tour (stage 4, part 7, the owner's remark 5): everything stored of an offer — the
 * short fields of the results, and what else the supplier said of it when it was found
 * (`offers.raw`). Nothing is asked of the supplier for it; what the supplier did not say is null.
 * The description and the photos of the hotel come apart (`GET /api/offers/:id/hotel`, stage 5,
 * part 6): they may have to be asked of the supplier, and the card does not wait for them.
 */

/** Response of `GET /api/offers/:id`. */
export const OfferDetailsSchema = OfferSummarySchema.extend({
  /** The supplier's name (`Kompas`). */
  supplierName: z.string(),
  /** When the search found it, the price as it was then. ISO 8601 with time zone. */
  foundAt: z.iso.datetime({ offset: true }),
  /** The day the tour ends: the flight back. */
  checkOut: z.iso.date().nullable(),
  /** Nights in the hotel, when the supplier says: they may differ from `nights` (a night flight). */
  hotelNights: z.int().nullable(),
  /** The tour as the supplier names it; at Kompas it names the airline (`GDS: Flydubai`). */
  tour: z.string().nullable(),
  /** The type of the program (`Стандарт`). */
  programType: z.string().nullable(),
  /** The placement in the room (`2ADL`: two adults). */
  placement: z.string().nullable(),
  /** The special offer (СПО) the price comes from, and the last day it is sold. */
  specialOffer: z.string().nullable(),
  specialOfferUntil: z.iso.date().nullable(),
  /** The price is one of early booking. */
  earlyBooking: z.boolean(),
  /** The flights, when the supplier writes them. */
  flight: z.string().nullable(),
  /** The possible times of the flight there, `HH:MM`, when the supplier gives them (stage 9, part 3). */
  departureTimes: z.array(z.string()).optional(),
  /** What the package is made of, in words (stage 9, part 3: «Состав тура»). */
  packageItems: z.array(z.string()).optional(),
  /** The days in the hotel when they are not the days of the flights (stage 9, part 5). */
  hotelCheckIn: z.iso.date().nullable().optional(),
  hotelCheckOut: z.iso.date().nullable().optional(),
  /** The features of the hotel («Family», «2-я береговая линия»). */
  hotelAttributes: z.array(z.string()),
  /** The supplier's notes: of the room, the meal, the special offer, the tour. */
  roomNote: z.string().nullable(),
  mealNote: z.string().nullable(),
  specialOfferNote: z.string().nullable(),
  note: z.string().nullable(),
  /** The terms of cancellation, when the supplier gives them. */
  cancelBefore: z.iso.date().nullable(),
  cancelPenalty: z.number().nullable(),
  cancelPenaltyCurrency: z.string().nullable(),
  /** The operator's partner at the destination. */
  receivingParty: z.string().nullable(),
  /** The pages of the hotel and of the tour at the supplier: `https://` only. */
  hotelUrl: z.url({ protocol: /^https$/ }).nullable(),
  tourUrl: z.url({ protocol: /^https$/ }).nullable(),
  /** The supplier said it can be booked; null when it did not say. */
  bookable: z.boolean().nullable(),
});
export type OfferDetails = z.infer<typeof OfferDetailsSchema>;

/**
 * What is known of the hotel of an offer (stage 5, part 6): `found` — the supplier's description;
 * `none` — the supplier has none; `off` — the descriptions of this supplier are switched off;
 * `unavailable` — not read now (the supplier did not answer in time, failed or refused).
 */
export const OFFER_HOTEL_STATUSES = ['found', 'none', 'off', 'unavailable'] as const;
export type OfferHotelStatus = (typeof OFFER_HOTEL_STATUSES)[number];

/** Photos of a hotel at most, as the supplier's adapter keeps them. */
export const OFFER_HOTEL_PHOTOS_MAX = 30;
/**
 * The general photos kept of a hotel (Booking.com, the agency's) in the window of a tour at most
 * (stage 10, part 82): Booking's limits of the kinds are 12 in all, the rest is a manager's.
 */
export const OFFER_HOTEL_KEPT_PHOTOS_MAX = 30;
/**
 * The types of rooms of Booking.com in the window of a tour at most, and their photos (stage 10,
 * part 82): as many as a read of a page keeps — 40 types of 3 photos.
 */
export const OFFER_BOOKING_ROOMS_MAX = 40;
export const OFFER_HOTEL_ROOM_PHOTOS_MAX = 120;
/**
 * Every photo of the window of a tour at most (stage 10, part 82): the general ones kept, those of
 * the types of rooms and the supplier's, each within its own limit — none crowds another out.
 */
export const OFFER_HOTEL_ALL_PHOTOS_MAX =
  OFFER_HOTEL_KEPT_PHOTOS_MAX + OFFER_HOTEL_ROOM_PHOTOS_MAX + OFFER_HOTEL_PHOTOS_MAX;

/**
 * A photo of a hotel: a link to the supplier's site, `https://` only — or the agency's own photo of
 * the hotel (stage 10, part 61: hotelPhotoPath, served by the panel's own server; they come first)
 * — and what it shows.
 */
export const OfferHotelPhotoSchema = z.object({
  url: z.union([
    z.url({ protocol: /^https$/ }),
    z.string().regex(/^\/api\/hotel-photos\/[0-9a-f-]{36}$/u),
  ]),
  note: z.string().nullable(),
  /**
   * What a photo kept of the hotel shows (stage 10, part 72); absent — the supplier's photo, of no
   * kind.
   */
  kind: z.enum(HOTEL_PHOTO_KINDS).optional(),
  /** A photo of the type of room at Booking.com the room of the tour matches (stage 10, part 72). */
  tourRoom: z.boolean().optional(),
  /**
   * The type of room of Booking.com the photo is of: its place in `bookingRooms` (stage 10, part
   * 81); absent — not of a type of room.
   */
  room: z
    .int()
    .min(0)
    .max(OFFER_BOOKING_ROOMS_MAX - 1)
    .optional(),
});
export type OfferHotelPhoto = z.infer<typeof OfferHotelPhotoSchema>;

/**
 * The type of room at Booking.com the room of a tour matches (stage 10, part 72): its name, what it
 * holds at most (null — the page does not say) and its categories.
 */
export const OfferTourRoomSchema = z.object({
  name: z.string(),
  adults: z.int().min(0).nullable(),
  children: z.int().min(0).nullable(),
  guests: z.int().min(0).nullable(),
  categories: z.array(z.enum(HOTEL_ROOM_CATEGORIES)),
});
export type OfferTourRoom = z.infer<typeof OfferTourRoomSchema>;

/**
 * A type of room of the hotel at Booking.com with photos, in the window of a tour (stage 10, part
 * 81 — the owner: «не вижу фотки номеров вообще»): what it holds, its area, its beds and its
 * categories as the card of the hotel shows them (part 72); `tourRoom` — the room of the tour
 * matches it (room-match, strict); `fits` — the room of the tour matches none, and this one is of
 * the category of the party of the tour and holds it.
 */
export const OfferBookingRoomSchema = OfferTourRoomSchema.extend({
  area: z.number().positive().nullable(),
  beds: z.array(z.array(HotelRoomBedSchema)),
  extraBeds: z.int().min(0).nullable(),
  cots: z.int().min(0).nullable(),
  tourRoom: z.boolean(),
  fits: z.boolean(),
});
export type OfferBookingRoom = z.infer<typeof OfferBookingRoomSchema>;

/** Features of a hotel at most, as the supplier's adapter keeps them (stage 5, part 6b). */
export const OFFER_HOTEL_AMENITIES_MAX = 60;

/**
 * A feature of a hotel as the supplier lists it (stage 5, part 6b): its group («Бассейн»), its name
 * («Открытый бассейн») and what it says beyond "there is" — a number or a short text — or null.
 */
export const OfferHotelAmenitySchema = z.object({
  group: z.string().nullable(),
  name: z.string(),
  value: z.string().nullable(),
});
export type OfferHotelAmenity = z.infer<typeof OfferHotelAmenitySchema>;

/**
 * Response of `GET /api/offers/:id/hotel`: the description of the hotel as plain text (no markup),
 * the photos as links; texts null and no photos unless `found`.
 */
export const OfferHotelResponseSchema = z.object({
  status: z.enum(OFFER_HOTEL_STATUSES),
  description: z.string().nullable(),
  /** Where it is: the beach, the airport, the centre. */
  location: z.string().nullable(),
  transfer: z.string().nullable(),
  /** Its address, one line (stage 5, part 6b). */
  address: z.string().nullable(),
  /** What it has, as the supplier lists it; none unless `found`. */
  amenities: z.array(OfferHotelAmenitySchema).max(OFFER_HOTEL_AMENITIES_MAX),
  photos: z.array(OfferHotelPhotoSchema).max(OFFER_HOTEL_ALL_PHOTOS_MAX),
  /** When the supplier gave the description. ISO 8601 with time zone; null unless `found`. */
  fetchedAt: z.iso.datetime({ offset: true }).nullable(),
  /**
   * Where the description came from (stage 6, part 5c): the supplier's API, or the page of the
   * hotel at Kompas — also for a hotel of another supplier matched to it; null unless `found`.
   */
  source: z.enum(HOTEL_DETAILS_SOURCES).nullable(),
  /** The rooms as the page describes them; none unless from a page. */
  rooms: z.array(OfferHotelRoomSchema).max(OFFER_HOTEL_ROOMS_MAX),
  /** What the page notes apart (check-in, check-out, a deposit); null unless from a page. */
  notes: z.string().nullable(),
  /** The links of the hotel, whatever the status of the description. */
  links: OfferHotelLinksSchema,
  /**
   * The type of room at Booking.com the room of the tour matches, with photos (stage 10, part 72;
   * room-match, strict); absent or null — none matched.
   */
  tourRoom: OfferTourRoomSchema.nullable().optional(),
  /**
   * Every type of room of the hotel at Booking.com with photos not hidden (stage 10, part 82): the
   * room of the tour first, else those that fit the party of the tour first, then in Booking's
   * order; absent — none (or a server of before).
   */
  bookingRooms: z.array(OfferBookingRoomSchema).max(OFFER_BOOKING_ROOMS_MAX).optional(),
});
export type OfferHotelResponse = z.infer<typeof OfferHotelResponseSchema>;

/*
 * What the package of an offer is made of, its flights there and back and its paid extras (stage
 * 9, part 5): asked of the supplier by the id of the offer (SAMO: `SearchTour_PACKET`,
 * `FreightMonitor_FREIGHTSBYPACKET`, `SearchTour_ADDITIONAL_SERVICES`), not stored with it.
 */

/**
 * What a line of the package is: a flight, a transfer, the hotel, an insurance, an excursion, a fee
 * (the tour code of Kazakhstan), anything else.
 */
export const PACKAGE_ITEM_KINDS = [
  'flight',
  'transfer',
  'hotel',
  'insurance',
  'excursion',
  'fee',
  'service',
] as const;
export type PackageItemKind = (typeof PACKAGE_ITEM_KINDS)[number];

/** A line of the package as the supplier writes it, with its days and its page when said. */
export const PackageItemSchema = z.object({
  kind: z.enum(PACKAGE_ITEM_KINDS),
  name: z.string(),
  dateFrom: z.iso.date().nullable(),
  dateTo: z.iso.date().nullable(),
  url: z.url({ protocol: /^https$/ }).nullable(),
  /** The supplier marks it stopped (stop-sale). */
  stopped: z.boolean(),
});
export type PackageItem = z.infer<typeof PackageItemSchema>;

/** An end of a flight: the town, the airport and its code, the terminal, the time `HH:MM`. */
export const FlightPointSchema = z.object({
  town: z.string().nullable(),
  airport: z.string().nullable(),
  code: z.string().nullable(),
  terminal: z.string().nullable(),
  time: z.string().nullable(),
});
export type FlightPoint = z.infer<typeof FlightPointSchema>;

/**
 * A flight of the offer, with its number and the time it departs: a scheduled flight the supplier
 * gives without them is not one (the booking tells them).
 */
export const FlightLegSchema = z.object({
  date: z.iso.date().nullable(),
  number: z.string(),
  airline: z.string().nullable(),
  aircraft: z.string().nullable(),
  departure: FlightPointSchema,
  arrival: FlightPointSchema,
  /** Days after the departure it lands: `03:25+1` → 1. */
  arrivalDayShift: z.int().min(0),
  /** Seats in the economy class, the class of the price. */
  seats: z.enum(OFFER_AVAILABILITY),
  /** Kilograms of the baggage and of the hand baggage, when said. */
  baggageKg: z.number().nullable(),
  handBaggageKg: z.number().nullable(),
});
export type FlightLeg = z.infer<typeof FlightLegSchema>;

/**
 * A paid extra, not in the price of the tour: in the currency of the price or in dollars, as the
 * supplier priced it (the som price only for the first), for the whole party.
 */
export const PaidExtraSchema = z.object({
  group: z.string(),
  name: z.string(),
  /** The name with the hotel and the route, as the supplier writes it. */
  title: z.string(),
  price: z.number(),
  currency: z.string(),
  /** By the som rate of the offer; null without one. */
  priceKgs: z.number().nullable(),
  /** The supplier makes it required. */
  required: z.boolean(),
  dateFrom: z.iso.date().nullable(),
  dateTo: z.iso.date().nullable(),
  url: z.url({ protocol: /^https$/ }).nullable(),
});
export type PaidExtra = z.infer<typeof PaidExtraSchema>;

/**
 * `found` — the supplier was asked: each part is null when it said nothing of it; `off` — not asked
 * (the supplier is switched off or cannot tell); `unavailable` — no answer in time, or a failure.
 */
export const OFFER_CONTENTS_STATUSES = ['found', 'off', 'unavailable'] as const;
export type OfferContentsStatus = (typeof OFFER_CONTENTS_STATUSES)[number];

/** Response of `GET /api/offers/:id/contents`. */
export const OfferContentsResponseSchema = z.object({
  status: z.enum(OFFER_CONTENTS_STATUSES),
  items: z.array(PackageItemSchema).nullable(),
  there: z.array(FlightLegSchema).nullable(),
  back: z.array(FlightLegSchema).nullable(),
  /**
   * The flights of the day there or back may be, when the supplier tells no one flight (stage 9,
   * part 5b): the booking takes one of them; absent — none.
   */
  thereOptions: z.array(FlightLegSchema).optional(),
  backOptions: z.array(FlightLegSchema).optional(),
  extras: z.array(PaidExtraSchema).nullable(),
});
export type OfferContentsResponse = z.infer<typeof OfferContentsResponseSchema>;

/** The offers the AI showed a conversation one list holds: the latest by number. */
export const SHOWN_OFFERS_MAX = 50;

/** An offer the AI showed a conversation, under the number the customer knows it by (`№3`; an earlier list — `№3 (подборка 1)`). */
export const ShownOfferSchema = z.object({
  label: z.string(),
  offer: OfferSummarySchema,
});
export type ShownOffer = z.infer<typeof ShownOfferSchema>;

/** Response of `GET /api/conversations/:id/offers`: by number, at most SHOWN_OFFERS_MAX. */
export const ShownOffersResponseSchema = z.object({
  offers: z.array(ShownOfferSchema),
});
export type ShownOffersResponse = z.infer<typeof ShownOffersResponseSchema>;
