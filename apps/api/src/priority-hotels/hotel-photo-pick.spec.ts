import { describe, expect, it } from 'vitest';
import { OFFER_HOTEL_KEPT_PHOTOS_MAX, OFFER_HOTEL_ROOM_PHOTOS_MAX } from '@amin/contracts';
import {
  cardPhotos,
  categoryOfShow,
  type KeptPhotos,
  type KeptRoom,
  pickKeptPhotos,
  tourRoomOf,
} from './hotel-photo-pick.js';

const photo = (kind: KeptPhotos['general'][number]['kind'], n: number) => ({
  url: `https://admin.example.com/api/hotel-photos/${kind}-${n}`,
  caption: null,
  kind,
});
const room = (name: string, facts: Partial<KeptRoom>, photos = 3): KeptRoom => ({
  name,
  typeName: null,
  description: null,
  adults: 2,
  children: 0,
  guests: 2,
  beds: [],
  extraBeds: 0,
  photos: Array.from({ length: photos }, (_, n) => ({
    url: `https://admin.example.com/api/hotel-photos/${name}-${n}`,
    caption: name,
  })),
  ...facts,
});

/** Stella Di Mare Dubai Marina, as the page of the probe names its rooms. */
const KEPT: KeptPhotos = {
  general: [
    photo('hotel', 1),
    photo('hotel', 2),
    photo('pool', 1),
    photo('territory', 1),
    photo('food', 1),
    photo('food', 2),
    photo('bar', 1),
  ],
  rooms: [
    room('Номер «Делюкс» с кроватью размера «king-size»', {
      typeName: 'Двухместный с 1 кроватью',
      children: 2,
      guests: 3,
      extraBeds: 1,
    }),
    room('Двухместный номер Делюкс', {
      typeName: 'Двухместный с 2 отдельными кроватями',
      children: 2,
      guests: 3,
      extraBeds: 1,
    }),
    room('Суперлюкс с кроватью размера «king-size»', { adults: 3, children: 2, guests: 4 }),
    room('Семейный номер «Делюкс»', { typeName: 'Семейный', adults: 4, children: 3, guests: 4 }),
    // A type of room whose photos are all hidden: as without photos.
    room('Большой двухместный номер с 1 кроватью', { adults: 3, guests: 3 }, 0),
  ],
};
const TOUR = { room: 'DELUXE KING', adults: 2, children: 0 };
const urls = (pick: ReturnType<typeof pickKeptPhotos>) =>
  pick.status === 'photos' ? pick.urls.map((url) => url.replace(/^.*\//u, '')) : pick.status;

describe('the photos of Booking.com the bot sends, by what the customer asks (stage 10, part 71)', () => {
  it('shows the hotel: the facade, the room of the tour, the beach or the pool', () => {
    expect(urls(pickKeptPhotos(KEPT, 'hotel', TOUR))).toEqual([
      'hotel-1',
      'Номер «Делюкс» с кроватью размера «king-size»-0',
      'pool-1',
    ]);
    // A beach before the pool.
    const beach = { ...KEPT, general: [...KEPT.general, photo('beach', 1)] };
    expect(urls(pickKeptPhotos(beach, 'hotel', TOUR))).toEqual([
      'hotel-1',
      'Номер «Делюкс» с кроватью размера «king-size»-0',
      'beach-1',
    ]);
    // The room of the tour not matched: no room of another, the general photos instead.
    expect(urls(pickKeptPhotos(KEPT, 'hotel', { ...TOUR, room: 'DELUXE ROOM' }))).toEqual([
      'hotel-1',
      'pool-1',
      'hotel-2',
    ]);
    expect(pickKeptPhotos({ general: [], rooms: [] }, 'hotel', TOUR)).toEqual({ status: 'none' });
    expect(pickKeptPhotos(KEPT, 'hotel', TOUR)).toMatchObject({ note: null });
  });

  it('shows the room of the tour by the strict match, never another room', () => {
    expect(pickKeptPhotos(KEPT, 'room', TOUR)).toEqual({
      status: 'photos',
      urls: KEPT.rooms[0]!.photos.map((one) => one.url),
      note: 'Номер «Делюкс» с кроватью размера «king-size»',
      room: 'Номер «Делюкс» с кроватью размера «king-size»',
      tourRoom: true,
    });
    expect(urls(pickKeptPhotos(KEPT, 'room', { ...TOUR, room: 'DLX TWIN' }))).toEqual(
      [0, 1, 2].map((n) => `Двухместный номер Делюкс-${n}`),
    );
    // Two deluxe rooms fit: none; an example of the category of the party is offered instead.
    expect(pickKeptPhotos(KEPT, 'room', { ...TOUR, room: 'DELUXE ROOM' })).toEqual({
      status: 'no_room',
      example: 'double',
    });
    // A party of four: no category of it.
    expect(pickKeptPhotos(KEPT, 'room', { room: 'DELUXE ROOM', adults: 4, children: 0 })).toEqual({
      status: 'no_room',
      example: null,
    });
    // A room matched whose photos are all hidden: as not matched.
    expect(
      pickKeptPhotos(KEPT, 'room', { room: 'Large Double Room', adults: 2, children: 1 }),
    ).toEqual({ status: 'no_room', example: 'family' });
    // No room of the hotel with photos: no example.
    expect(
      pickKeptPhotos({ general: KEPT.general, rooms: [] }, 'room', { ...TOUR, room: 'DELUXE' }),
    ).toEqual({ status: 'no_room', example: null });
  });

  it('shows the photos of a kind, three at most, and none of another kind in their place', () => {
    expect(urls(pickKeptPhotos(KEPT, 'food', TOUR))).toEqual(['food-1', 'food-2']);
    expect(pickKeptPhotos(KEPT, 'food', TOUR)).toMatchObject({ note: 'Ресторан' });
    expect(pickKeptPhotos(KEPT, 'beach', TOUR)).toEqual({ status: 'none' });
    expect(pickKeptPhotos(KEPT, 'kids', TOUR)).toEqual({ status: 'none' });
    const many = { ...KEPT, general: [1, 2, 3, 4].map((n) => photo('spa', n)) };
    expect(urls(pickKeptPhotos(many, 'spa', TOUR))).toEqual(['spa-1', 'spa-2', 'spa-3']);
  });

  it('shows an example of a room of a category, named as an example, the room of the tour first', () => {
    // The room of the tour is of the category: its photos, the room of the tour.
    expect(pickKeptPhotos(KEPT, 'room_extra_bed', TOUR)).toMatchObject({
      status: 'photos',
      room: 'Номер «Делюкс» с кроватью размера «king-size»',
      tourRoom: true,
      example: 'extra_bed',
    });
    // Not of it: the smallest room of the category, an example.
    expect(pickKeptPhotos(KEPT, 'room_3', TOUR)).toMatchObject({
      status: 'photos',
      room: 'Суперлюкс с кроватью размера «king-size»',
      tourRoom: false,
      example: 'triple',
      note: 'пример номера на троих: Суперлюкс с кроватью размера «king-size»',
    });
    // With children: a room that holds the party of the tour.
    expect(
      pickKeptPhotos(KEPT, 'room_kids', { room: 'FAMILY ROOM', adults: 2, children: 2 }),
    ).toMatchObject({ room: 'Суперлюкс с кроватью размера «king-size»', tourRoom: false });
    expect(
      pickKeptPhotos(KEPT, 'room_kids', { room: 'FAMILY ROOM', adults: 4, children: 0 }),
    ).toMatchObject({ room: 'Номер «Делюкс» с кроватью размера «king-size»' });
    // No room holds three adults and two children: none, not a smaller room.
    expect(
      pickKeptPhotos(KEPT, 'room_kids', { room: 'FAMILY ROOM', adults: 3, children: 2 }),
    ).toEqual({ status: 'none' });
    // No room of the category with photos: none.
    expect(pickKeptPhotos(KEPT, 'room_connecting', TOUR)).toEqual({ status: 'none' });
    expect(pickKeptPhotos(KEPT, 'room_1', { ...TOUR, room: null })).toMatchObject({
      room: 'Номер «Делюкс» с кроватью размера «king-size»',
      tourRoom: false,
    });
  });

  it('names the categories of the shows and the room of the tour', () => {
    expect(categoryOfShow('room_1')).toBe('single');
    expect(categoryOfShow('room_kids')).toBe('family');
    expect(categoryOfShow('room_extra_bed')).toBe('extra_bed');
    expect(categoryOfShow('beach')).toBeNull();
    expect(tourRoomOf(KEPT.rooms, 'Deluxe King Room')?.name).toBe(KEPT.rooms[0]!.name);
    expect(tourRoomOf(KEPT.rooms, null)).toBeUndefined();
  });
});

/** The window of a tour shows the managers every type of room (stage 10, part 82). */
describe('the photos of every type of room in the window of a tour (stage 10, part 82)', () => {
  const names = (rooms: { name: string }[]) => rooms.map((one) => one.name);

  it('puts the room of the tour first, marked, then every other type with photos in Booking’s order', () => {
    const card = cardPhotos(KEPT, 'DELUXE KING', { adults: 2, children: 0 });
    expect(names(card.rooms)).toEqual([
      'Номер «Делюкс» с кроватью размера «king-size»',
      'Двухместный номер Делюкс',
      'Суперлюкс с кроватью размера «king-size»',
      'Семейный номер «Делюкс»',
    ]);
    expect(card.rooms.map((one) => [one.tourRoom, one.fits])).toEqual([
      [true, false],
      [false, false],
      [false, false],
      [false, false],
    ]);
    expect(card.tourRoom?.name).toBe('Номер «Делюкс» с кроватью размера «king-size»');
    // The general ones, then the photos of each type in that order, captioned by its type.
    expect(card.photos).toHaveLength(KEPT.general.length + 12);
    expect(card.photos[KEPT.general.length]).toEqual({
      url: KEPT.rooms[0]!.photos[0]!.url,
      caption: 'Номер «Делюкс» с кроватью размера «king-size»',
      kind: 'room',
      tourRoom: true,
      room: 0,
    });
    expect(card.photos.at(-1)).toEqual({
      url: KEPT.rooms[3]!.photos[2]!.url,
      caption: 'Семейный номер «Делюкс»',
      kind: 'room',
      room: 3,
    });
    expect(card.rooms[2]).toMatchObject({
      adults: 3,
      children: 2,
      guests: 4,
      area: null,
      cots: null,
      beds: [],
      categories: ['double', 'triple', 'family'],
    });
  });

  it('shows every type when the room of the tour matches none, those of the party first', () => {
    const card = cardPhotos(KEPT, 'Deluxe Mountain View Children Themed Room', {
      adults: 3,
      children: 1,
    });
    expect(card.tourRoom).toBeNull();
    // Three adults and a child: the family rooms that hold four, then the rest as Booking has them.
    expect(card.rooms.map((one) => [one.name, one.fits])).toEqual([
      ['Суперлюкс с кроватью размера «king-size»', true],
      ['Семейный номер «Делюкс»', true],
      ['Номер «Делюкс» с кроватью размера «king-size»', false],
      ['Двухместный номер Делюкс', false],
    ]);
    expect(card.photos.filter((one) => one.tourRoom === true)).toEqual([]);
    expect(card.photos[KEPT.general.length]).toMatchObject({
      caption: 'Суперлюкс с кроватью размера «king-size»',
      room: 0,
    });
    // Two adults: the rooms for two (two or three adults at most) first; the family one for four not.
    expect(
      cardPhotos(KEPT, 'Nothing Like It', { adults: 2, children: 0 }).rooms.map((one) => one.fits),
    ).toEqual([true, true, true, false]);
    expect(cardPhotos(null, 'DELUXE KING', null)).toEqual({
      photos: [],
      tourRoom: null,
      rooms: [],
    });
  });

  it('keeps the general photos and those of the rooms within their own limits', () => {
    const many: KeptPhotos = {
      general: Array.from({ length: OFFER_HOTEL_KEPT_PHOTOS_MAX + 5 }, (_, n) => photo('hotel', n)),
      rooms: Array.from({ length: 45 }, (_, n) => room(`Room ${n}`, {}, 3)),
    };
    const card = cardPhotos(many, null, null);
    expect(card.rooms).toHaveLength(40);
    expect(card.photos.filter((one) => one.room === undefined)).toHaveLength(
      OFFER_HOTEL_KEPT_PHOTOS_MAX,
    );
    expect(card.photos.filter((one) => one.room !== undefined)).toHaveLength(
      OFFER_HOTEL_ROOM_PHOTOS_MAX,
    );
  });
});
