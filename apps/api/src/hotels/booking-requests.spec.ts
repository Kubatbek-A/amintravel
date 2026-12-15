import { SETTINGS } from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import { type BookingSetting, bookingOn } from './booking-requests.js';

/** The settings of a test: these values. */
const readOf =
  (values: Record<BookingSetting, boolean>) =>
  (key: BookingSetting): Promise<boolean> =>
    Promise.resolve(values[key]);

/*
 * «Запросы к Booking.com» (stage 10, part 108 — the owner, 2026-12-15: «К букингу тоже все
 * выключи»): the switch over every request of the server that reaches Booking.com.
 */
describe('the requests to Booking.com', () => {
  it('are off by default, the switches under them on as before', () => {
    expect(SETTINGS['hotels.bookingRequests'].default).toBe(false);
    expect(SETTINGS['hotels.bookingLinks'].default).toBe(true);
    expect(SETTINGS['hotels.bookingPhotos'].default).toBe(true);
  });

  it('let a switch of Booking.com work only while both are on', async () => {
    const all = { 'hotels.bookingLinks': true, 'hotels.bookingPhotos': true };
    expect(
      await bookingOn(readOf({ ...all, 'hotels.bookingRequests': true }), 'hotels.bookingLinks'),
    ).toBe(true);
    expect(
      await bookingOn(readOf({ ...all, 'hotels.bookingRequests': false }), 'hotels.bookingLinks'),
    ).toBe(false);
    expect(
      await bookingOn(readOf({ ...all, 'hotels.bookingRequests': false }), 'hotels.bookingPhotos'),
    ).toBe(false);
    expect(
      await bookingOn(
        readOf({ ...all, 'hotels.bookingPhotos': false, 'hotels.bookingRequests': true }),
        'hotels.bookingPhotos',
      ),
    ).toBe(false);
  });
});
