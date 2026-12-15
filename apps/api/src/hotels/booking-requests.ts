/*
 * «Запросы к Booking.com» (stage 10, part 108 — the owner, 2026-12-15: «К букингу тоже все
 * выключи»): `hotels.bookingRequests` is the switch over every request of the server that reaches
 * Booking.com — the web searches of OpenAI limited to the site (the page of a hotel, the facts of its
 * page: HotelLinkSearch, the jobs `hotel.link` put by HotelLinks and BookingLinkHotels), the browser
 * of the night and the photos it fetches from Booking's storage (BookingNight, BookingPhotoStart,
 * «Прочитать сейчас»). A switch of its own (`hotels.bookingLinks`, `hotels.bookingPhotos`) works only
 * under it. What is kept — the links, the ratings, the facts, the photos — is read as before; the
 * links in the texts for the customer are no request.
 */

/** The switches of Booking.com that work under «Запросы к Booking.com». */
export type BookingSwitch = 'hotels.bookingLinks' | 'hotels.bookingPhotos';
export type BookingSetting = BookingSwitch | 'hotels.bookingRequests';

/**
 * Whether `key` is on and the requests to Booking.com are. `read` — `get` or `current` of the
 * settings, as the caller reads its own switch.
 */
export async function bookingOn(
  read: (key: BookingSetting) => Promise<boolean>,
  key: BookingSwitch,
): Promise<boolean> {
  const [own, requests] = await Promise.all([read(key), read('hotels.bookingRequests')]);
  return own && requests;
}
