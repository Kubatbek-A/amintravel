import * as z from 'zod';

/*
 * The hotels across the suppliers (stage 6, part 5c; the owner's decisions of 2026-10-27): a hotel
 * of one supplier and the same hotel at the other are one hotel to the customer; its description
 * comes from the page of the hotel at Kompas (kompastour.com); its link for the customer is its
 * page at Booking.com, found once by the worker (a web search of OpenAI, checked by the code) or
 * set by a manager, and otherwise the page at Kompas.
 */

/** Where the description of a hotel came from: the supplier's API, or the page of the hotel at Kompas. */
export const HOTEL_DETAILS_SOURCES = ['supplier', 'page'] as const;
export type HotelDetailsSource = (typeof HOTEL_DETAILS_SOURCES)[number];

/**
 * The link of a hotel at Booking.com: `pending` — not searched yet; `found` — found by the worker
 * and checked; `rejected` — what the search gave did not pass the check; `none` — nothing found,
 * or a manager cleared it; `manual` — set by a manager. The API's table has the same list.
 */
export const BOOKING_LINK_STATUSES = ['pending', 'found', 'rejected', 'none', 'manual'] as const;
export type BookingLinkStatus = (typeof BOOKING_LINK_STATUSES)[number];

/** Where the page of a hotel at Kompas was learnt: an offer of Kompas, or the site map of Kompas. */
export const HOTEL_PAGE_SOURCES = ['offer', 'sitemap'] as const;
export type HotelPageSource = (typeof HOTEL_PAGE_SOURCES)[number];

/** The longest link kept, of a page and of Booking.com. */
export const HOTEL_LINK_URL_MAX = 500;
/** Every link at Booking.com kept starts so (normalized by the code: no language, no query). */
export const BOOKING_HOTEL_URL_PREFIX = 'https://www.booking.com/hotel/';
/**
 * What one call of the built-in web search of OpenAI costs, in US dollars, over the tokens of the
 * model (the pricing page of OpenAI, 2026-10-27: $10.00 per 1 000 calls, all models). Checked
 * again before a release that changes the model of the search.
 */
export const WEB_SEARCH_CALL_USD = 0.01;
/** Rooms of a hotel kept from its page, at most. */
export const OFFER_HOTEL_ROOMS_MAX = 30;
/** Photos of a hotel the AI sends the customer at most (the owner's addition of 2026-10-28). */
export const HOTEL_PHOTOS_TO_SEND = 3;

/** A room of a hotel as its page at Kompas describes it. */
export const OfferHotelRoomSchema = z.object({
  name: z.string(),
  /** The size, the view, the beds, as the page writes them; null when the page says nothing. */
  text: z.string().nullable(),
  /** «В номере»: what the room has; a paid item ends with «(платно)». */
  inRoom: z.array(z.string()),
});
export type OfferHotelRoom = z.infer<typeof OfferHotelRoomSchema>;

const httpsUrl = z.url({ protocol: /^https$/ });

/**
 * The links of the hotel of an offer: `customer` — what the customer gets (Booking.com, else the
 * page at Kompas, else none); `booking` and its status; `page` — the page at Kompas; `tour` — the
 * tour at Kompas with the search filled in (the owner's addition of 2026-10-28); `pageRejected` —
 * the name on a page of the site map of Kompas refused as another hotel's (stage 10, part 23: the
 * card shows «страница не подошла по названию»), null — none.
 */
export const OfferHotelLinksSchema = z.object({
  customer: httpsUrl.nullable(),
  booking: httpsUrl.nullable(),
  bookingStatus: z.enum(BOOKING_LINK_STATUSES).nullable(),
  page: httpsUrl.nullable(),
  tour: httpsUrl.nullable(),
  pageRejected: z.string().nullable(),
});
export type OfferHotelLinks = z.infer<typeof OfferHotelLinksSchema>;

/** No links known of a hotel. */
export const EMPTY_HOTEL_LINKS: OfferHotelLinks = Object.freeze({
  customer: null,
  booking: null,
  bookingStatus: null,
  page: null,
  tour: null,
  pageRejected: null,
});

/** Body of `PUT /api/offers/:id/booking-link`: the manager's link at Booking.com, or none. */
export const BookingLinkChangeSchema = z.object({
  url: z.string().trim().max(HOTEL_LINK_URL_MAX).nullable(),
});
export type BookingLinkChange = z.infer<typeof BookingLinkChangeSchema>;

export const HotelErrorCode = {
  /** The link given is not a page of a hotel at Booking.com (`/hotel/<country>/<name>.html`). */
  badBookingUrl: 'BAD_BOOKING_URL',
} as const;
