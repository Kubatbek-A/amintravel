import { describe, expect, it } from 'vitest';
import {
  HotelPhotoChangeSchema,
  HotelPhotoCoverageSchema,
  HotelPhotoLinksRunSchema,
  HotelPhotoReadingRunSchema,
  HotelPhotoReadingSchema,
  HotelPhotoSchema,
  HotelRoomSchema,
} from './hotel-photos.js';
import {
  OFFER_BOOKING_ROOMS_MAX,
  OfferBookingRoomSchema,
  OfferHotelPhotoSchema,
  OfferTourRoomSchema,
} from './offer-details.js';

const ID = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c8b01';

/** The photos of the hotels in the panel (stage 10, part 72; task 12, items 25 and 29). */
describe('the contracts of the photos of the hotels in the panel', () => {
  it('moves a photo to a type of room or among the general ones; a body of before still reads', () => {
    expect(HotelPhotoChangeSchema.parse({ kind: 'room', caption: ' Вид ', roomId: ID })).toEqual({
      kind: 'room',
      caption: 'Вид',
      roomId: ID,
    });
    expect(
      HotelPhotoChangeSchema.parse({ kind: 'hotel', caption: null, roomId: null }).roomId,
    ).toBe(null);
    expect(HotelPhotoChangeSchema.parse({ kind: 'hotel' })).toEqual({
      kind: 'hotel',
      caption: null,
    });
    expect(HotelPhotoChangeSchema.safeParse({ kind: 'room', roomId: 'nope' }).success).toBe(false);
  });

  it('reads a photo of a server of before as not changed by a manager', () => {
    const photo = HotelPhotoSchema.parse({
      id: ID,
      kind: 'beach',
      caption: null,
      position: 0,
      source: 'booking',
      roomId: null,
      hidden: false,
      size: 10,
      url: `/api/hotel-photos/${ID}`,
      createdAt: '2026-12-08T10:00:00.000Z',
    });
    expect(photo.edited).toBe(false);
  });

  it('names a type of room with what it holds and its categories', () => {
    const room = {
      id: ID,
      name: 'Семейный номер',
      typeName: 'Семейный',
      adults: 2,
      children: 2,
      guests: 4,
      area: 38.5,
      beds: [[{ kind: 'SOFA_BED', count: 1 }]],
      extraBeds: null,
      cots: 1,
      categories: ['double', 'family', 'extra_bed'],
      readAt: '2026-12-08T19:10:00.000Z',
    };
    expect(HotelRoomSchema.parse(room)).toEqual(room);
    expect(HotelRoomSchema.safeParse({ ...room, categories: ['quad'] }).success).toBe(false);
  });

  it('counts the hotels kept here by source; a reading of before has no job; a run is queued or already going', () => {
    expect(
      HotelPhotoCoverageSchema.parse({
        days: 30,
        shown: 4,
        own: 1,
        operator: 1,
        bookingOnly: 1,
        none: 1,
      }),
    ).toMatchObject({ ownBooking: 0, ownAgency: 0 });
    expect(
      HotelPhotoReadingSchema.parse({
        enabled: true,
        hotels: { read: 0, waiting: 0 },
        folder: { usedBytes: 0, limitBytes: 1 },
        nights: [],
      }).job,
    ).toBeNull();
    expect(HotelPhotoReadingRunSchema.parse({ status: 'already' })).toEqual({ status: 'already' });
    expect(HotelPhotoReadingRunSchema.safeParse({ status: 'started' }).success).toBe(false);
  });

  it('counts the pages of the hotels of the list in a reading, none of a server of before; a search of the links gives its numbers (stage 10, part 76)', () => {
    const reading = {
      enabled: true,
      hotels: { read: 3, waiting: 0 },
      folder: { usedBytes: 0, limitBytes: 1 },
      nights: [],
    };
    expect(HotelPhotoReadingSchema.parse(reading).links).toBeNull();
    const links = { total: 377, linked: 3, waiting: 340, searched: 4, unmatched: 30 };
    expect(HotelPhotoReadingSchema.parse({ ...reading, links }).links).toEqual(links);
    const run = { status: 'queued', ...links, queued: 340, reading: 'queued' } as const;
    expect(HotelPhotoLinksRunSchema.parse(run)).toEqual(run);
    expect(
      HotelPhotoLinksRunSchema.parse({ ...run, status: 'off', queued: 0, reading: null }).reading,
    ).toBeNull();
    expect(HotelPhotoLinksRunSchema.safeParse({ ...run, reading: 'started' }).success).toBe(false);
    expect(HotelPhotoLinksRunSchema.safeParse({ ...run, queued: -1 }).success).toBe(false);
  });

  it('marks a photo of the window of a tour with its kind and the room of the tour; the supplier’s has none', () => {
    expect(
      OfferHotelPhotoSchema.parse({ url: `/api/hotel-photos/${ID}`, note: 'Пляж', kind: 'beach' }),
    ).toEqual({ url: `/api/hotel-photos/${ID}`, note: 'Пляж', kind: 'beach' });
    expect(
      OfferHotelPhotoSchema.parse({ url: 'https://kompastour.com/a.jpg', note: null }),
    ).toEqual({ url: 'https://kompastour.com/a.jpg', note: null });
    expect(
      OfferTourRoomSchema.parse({
        name: 'Двухместный номер Делюкс',
        adults: 2,
        children: 1,
        guests: 3,
        categories: ['single', 'double', 'family'],
      }).categories,
    ).toHaveLength(3);
  });

  it('names the type of room of a photo by its place, every type with its facts (stage 10, part 82)', () => {
    const url = `/api/hotel-photos/${ID}`;
    expect(
      OfferHotelPhotoSchema.parse({ url, note: 'Семейный номер', kind: 'room', room: 2 }),
    ).toEqual({ url, note: 'Семейный номер', kind: 'room', room: 2 });
    expect(
      OfferHotelPhotoSchema.safeParse({ url, note: null, room: OFFER_BOOKING_ROOMS_MAX }).success,
    ).toBe(false);
    const room = {
      name: 'Семейный номер',
      adults: 2,
      children: 2,
      guests: 4,
      categories: ['double', 'family'],
      area: 32.5,
      beds: [[{ kind: 'DOUBLE_BED', count: 1 }], [{ kind: 'SINGLE_BED', count: 2 }]],
      extraBeds: null,
      cots: 1,
      tourRoom: false,
      fits: true,
    };
    expect(OfferBookingRoomSchema.parse(room)).toEqual(room);
    expect(OfferBookingRoomSchema.safeParse({ ...room, fits: undefined }).success).toBe(false);
  });
});
