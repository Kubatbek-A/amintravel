import { describe, expect, it } from 'vitest';
import {
  BOOKING_LINK_STATUSES,
  BookingLinkChangeSchema,
  EMPTY_HOTEL_LINKS,
  HOTEL_DETAILS_SOURCES,
  HOTEL_LINK_URL_MAX,
  HOTEL_PHOTOS_TO_SEND,
  OfferHotelLinksSchema,
  WEB_SEARCH_CALL_USD,
} from './hotels.js';
import { ATTACHMENT_STATUSES } from './conversations.js';
import { OfferHotelResponseSchema } from './offer-details.js';
import { OfferSummarySchema } from './search.js';
import { AI_RUN_SOURCES } from './ai-usage.js';
import { SETTING_GROUPS, SETTINGS } from './settings.js';

/** The hotels across the suppliers (stage 6, part 5c): what the panel reads and sends. */
describe('the contracts of the hotels', () => {
  it('names the sources of a description, the statuses of a link at Booking.com and the price of a web search', () => {
    expect(HOTEL_DETAILS_SOURCES).toEqual(['supplier', 'page']);
    expect(BOOKING_LINK_STATUSES).toEqual(['pending', 'found', 'rejected', 'none', 'manual']);
    // The pricing page of OpenAI, 2026-10-27: «Web search (all models) $10.00 / 1k calls».
    expect(WEB_SEARCH_CALL_USD).toBe(0.01);
    // Stage 10, part 52: the facts of a hotel at Booking.com, a pass of their own.
    // Part 69: a model's look at a photo of a hotel kept from Booking.com; part 90: a question of a
    // customer about a hotel asked of the web.
    expect(AI_RUN_SOURCES).toEqual([
      'chat',
      'test_chat',
      'hotel_link',
      'hotel_facts',
      'hotel_photo',
      'hotel_question',
    ]);
    expect(SETTING_GROUPS).toContain('hotels');
    expect(SETTINGS['hotels.kompasPages'].default).toBe(true);
    expect(SETTINGS['hotels.bookingLinks'].default).toBe(true);
    // Stage 9, part 3: 100 a day (the links were 98 % of the spending); stage 10, part 76 (the
    // owner, 2026-12-08: «Да, подними до 400»): 400 — the hotels of the agency's list searched too.
    expect(SETTINGS['hotels.bookingDailyLimit'].default).toBe(400);
    // Stage 10, part 49: the night's own number, as many as the night took before (half of 100).
    expect(SETTINGS['hotels.bookingNightly'].default).toBe(50);
    expect(SETTINGS['hotels.sendPhotos'].default).toBe(true);
    // Stage 10, part 69 (task 12, the owner, 2026-12-08): on, the six countries, 40 a night, 6 GB.
    expect(SETTINGS['hotels.bookingPhotos'].default).toBe(true);
    expect(SETTINGS['hotels.bookingPhotoCountries'].default).toEqual({
      countries: 'Вьетнам, Таиланд, ОАЭ, Турция, Китай, Малайзия',
    });
    expect(SETTINGS['hotels.bookingPhotoNightly'].default).toBe(400);
    expect(SETTINGS['hotels.bookingPhotoFolderMb'].default).toBe(6000);
    expect(SETTINGS['hotels.bookingPhotoAlertPercent'].default).toBe(80);
    expect(HOTEL_PHOTOS_TO_SEND).toBe(3);
    expect(ATTACHMENT_STATUSES).toContain('linked');
  });

  it('reads the links of a hotel, https only, and an offer with the link for the customer', () => {
    expect(OfferHotelLinksSchema.parse(EMPTY_HOTEL_LINKS)).toEqual({
      customer: null,
      booking: null,
      bookingStatus: null,
      page: null,
      tour: null,
      pageRejected: null,
    });
    const links = {
      customer: 'https://www.booking.com/hotel/cn/sunny-bay-resort.html',
      booking: 'https://www.booking.com/hotel/cn/sunny-bay-resort.html',
      bookingStatus: 'found',
      page: 'https://kompastour.com/kg/rus/country/china/hainan/sunny_bay_resort/',
      tour: 'https://kompastour.com/kg/rus/tours/china/sunny_bay_resort/?tours_from_id=1',
      // The name on a page of the site map refused (stage 10, part 23).
      pageRejected: 'Sunny Bay Hotel & Villas',
    };
    expect(OfferHotelLinksSchema.parse(links)).toEqual(links);
    expect(OfferHotelLinksSchema.safeParse({ ...links, pageRejected: undefined }).success).toBe(
      false,
    );
    expect(OfferHotelLinksSchema.safeParse({ ...links, page: 'http://x.example/' }).success).toBe(
      false,
    );
    const hotel = OfferHotelResponseSchema.parse({
      status: 'found',
      description: 'У моря.',
      location: null,
      transfer: null,
      address: null,
      amenities: [],
      photos: [],
      fetchedAt: '2026-10-27T05:00:00.000Z',
      source: 'page',
      rooms: [{ name: 'Standard', text: '30 м²', inRoom: ['Кондиционер'] }],
      notes: 'check in: 14:00',
      links,
    });
    expect(hotel.rooms).toHaveLength(1);
    expect(OfferSummarySchema.shape.hotelLink.safeParse(null).success).toBe(true);
    expect(OfferSummarySchema.shape.hotelLink.safeParse('http://x.example/').success).toBe(false);
    expect(OfferSummarySchema.shape.tourLink.safeParse(null).success).toBe(true);
  });

  it('takes a manager’s link of at most HOTEL_LINK_URL_MAX characters, or none', () => {
    expect(BookingLinkChangeSchema.parse({ url: null })).toEqual({ url: null });
    expect(
      BookingLinkChangeSchema.parse({ url: ' https://www.booking.com/hotel/cn/x.html ' }),
    ).toEqual({ url: 'https://www.booking.com/hotel/cn/x.html' });
    expect(
      BookingLinkChangeSchema.safeParse({ url: `https://${'a'.repeat(HOTEL_LINK_URL_MAX)}` })
        .success,
    ).toBe(false);
  });
});
