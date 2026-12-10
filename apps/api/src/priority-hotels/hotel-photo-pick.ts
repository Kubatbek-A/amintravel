/*
 * Which photos kept of a hotel (Booking.com, part 69) the bot sends, by what the customer asks
 * (stage 10, part 71; task 12, items 22–23): the hotel — the facade, the room of the tour, the
 * beach or the pool; the room of the tour — the photos of the type of room it matches (room-match,
 * strict: a room of another is never sent for it); a kind — its photos only; a category of rooms
 * («как разместят с ребёнком», «где доп. кровать», «номер на троих») — the photos of one type of
 * room of it, the room of the tour when it is of it, else an example named as one. Nothing of what
 * is asked — none: no photo of another kind goes in its place. Three photos at most. The hidden
 * photos are never here (PriorityHotels.keptPhotos leaves them out).
 */
import {
  type HotelPhotoKind,
  type HotelRoomCategory,
  OFFER_BOOKING_ROOMS_MAX,
  OFFER_HOTEL_KEPT_PHOTOS_MAX,
  OFFER_HOTEL_ROOM_PHOTOS_MAX,
  type OfferBookingRoom,
  type OfferTourRoom,
} from '@amin/contracts';
import {
  categoryOfParty,
  type RoomFacts,
  roomCategories,
  roomFitsParty,
} from '../hotels/room-categories.js';
import { bookingRoomMatchName, matchRoom } from '../hotels/room-match.js';
import { BOOKING_KIND_CAPTIONS } from './booking-photos-ingest.js';

/** The word before the name of the room under its photo (stage 10, part 93). */
export const ROOM_LABEL = 'Номер';

/** The photos sent at most (HOTEL_PHOTOS_TO_SEND of the channels). */
const PHOTOS_MAX = 3;

/** The general kinds the customer may ask for (`show` of send_hotel_photos). */
export const PHOTO_SHOW_KINDS = [
  'beach',
  'pool',
  'territory',
  'food',
  'bar',
  'fun',
  'kids',
  'spa',
] as const satisfies readonly HotelPhotoKind[];
/** The categories of rooms the customer may ask for, as `show` names them. */
export const PHOTO_SHOW_CATEGORIES = {
  room_1: 'single',
  room_2: 'double',
  room_3: 'triple',
  room_kids: 'family',
  room_extra_bed: 'extra_bed',
  room_connecting: 'connecting',
} as const satisfies Readonly<Record<string, HotelRoomCategory>>;
/** What the customer asks to see (`show` of send_hotel_photos). */
export const PHOTO_SHOWS = [
  'hotel',
  'room',
  ...PHOTO_SHOW_KINDS,
  ...(Object.keys(PHOTO_SHOW_CATEGORIES) as (keyof typeof PHOTO_SHOW_CATEGORIES)[]),
] as const;
export type PhotoShow = (typeof PHOTO_SHOWS)[number];

/** The caption of an example of a category, before the name of its type of room. */
export const CATEGORY_EXAMPLES: Readonly<Record<HotelRoomCategory, string>> = {
  single: 'пример номера на одного',
  double: 'пример номера на двоих',
  triple: 'пример номера на троих',
  family: 'пример номера для семьи с детьми',
  extra_bed: 'пример номера с доп. кроватью',
  connecting: 'пример смежных номеров',
};

/** A photo kept, at the address the channel (or the panel) fetches it. */
export interface KeptPhoto {
  url: string;
  caption: string | null;
}
/** A type of room of the hotel, with its photos not hidden in their order. */
export interface KeptRoom extends RoomFacts {
  photos: KeptPhoto[];
  /** Its area in square metres and its cots (stage 10, part 82: the window of a tour). */
  area?: number | null;
  cots?: number | null;
}
/** The photos kept of a hotel of the list: the general ones in the order of their kinds, the rooms. */
export interface KeptPhotos {
  general: (KeptPhoto & { kind: HotelPhotoKind })[];
  rooms: KeptRoom[];
}

/** The tour the photos are asked of: its room (the supplier's words; null — none) and its party. */
export interface PhotoTour {
  room: string | null;
  adults: number;
  children: number;
}

/**
 * `photos` — what to send: `note` the caption after the hotel's name, `room` the type of room shown,
 * `tourRoom` whether it is the room of the tour, `example` the category it is an example of.
 * `none` — nothing of what is asked. `no_room` — the room of the tour matches no type of room with
 * photos; `example` — the category of the party of the tour some type of room with photos is of
 * (offered instead), null — none.
 */
export type PhotoPick =
  | {
      status: 'photos';
      urls: string[];
      note: string | null;
      /**
       * What each photo shows when they differ (stage 10, part 93; the owner's dialogue of
       * 2026-12-10 — a photo of the room went under «Фото отеля»): by the place of its url, null —
       * the hotel itself (the caption of the hotel); none — all of `note`.
       */
      labels?: (string | null)[];
      room?: string;
      tourRoom?: boolean;
      example?: HotelRoomCategory;
    }
  | { status: 'none' }
  | { status: 'no_room'; example: HotelRoomCategory | null };

/** The category of rooms `show` asks for; null — no category. */
export function categoryOfShow(show: PhotoShow): HotelRoomCategory | null {
  return show in PHOTO_SHOW_CATEGORIES
    ? PHOTO_SHOW_CATEGORIES[show as keyof typeof PHOTO_SHOW_CATEGORIES]
    : null;
}

/** The `show` that asks for a category of rooms. */
export function showOfCategory(category: HotelRoomCategory): PhotoShow {
  return (Object.keys(PHOTO_SHOW_CATEGORIES) as (keyof typeof PHOTO_SHOW_CATEGORIES)[]).find(
    (show) => PHOTO_SHOW_CATEGORIES[show] === category,
  )!;
}

/** The type of room with photos the room of the tour is (strict); none. */
export function tourRoomOf(rooms: readonly KeptRoom[], room: string | null): KeptRoom | undefined {
  const wanted = room?.trim() ?? '';
  if (wanted === '') return undefined;
  const found = matchRoom(rooms, wanted, bookingRoomMatchName);
  return found !== undefined && found.photos.length > 0 ? found : undefined;
}

/** The most adults of a type of room, for the order of the examples: the smaller first. */
const sizeOf = (room: KeptRoom): number => room.adults ?? room.guests ?? Number.MAX_SAFE_INTEGER;

/**
 * The types of rooms with photos of a category, the smaller first (then in Booking's order); of the
 * family's, those that hold the party of the tour when it has children.
 */
function roomsOf(kept: KeptPhotos, category: HotelRoomCategory, tour: PhotoTour): KeptRoom[] {
  return kept.rooms
    .map((room, at) => ({ room, at }))
    .filter(
      ({ room }) =>
        room.photos.length > 0 &&
        roomCategories(room).includes(category) &&
        (category !== 'family' ||
          tour.children === 0 ||
          roomFitsParty(room, tour.adults, tour.children)),
    )
    .sort((one, other) => sizeOf(one.room) - sizeOf(other.room) || one.at - other.at)
    .map(({ room }) => room);
}

/** The photos kept of a hotel to send for what the customer asks (see the top of the file). */
export function pickKeptPhotos(kept: KeptPhotos, show: PhotoShow, tour: PhotoTour): PhotoPick {
  const tourRoom = tourRoomOf(kept.rooms, tour.room);
  if (show === 'hotel') {
    const first = (kind: HotelPhotoKind) => kept.general.find((photo) => photo.kind === kind);
    const chosen = [first('hotel'), tourRoom?.photos[0], first('beach') ?? first('pool')].filter(
      (photo) => photo !== undefined,
    );
    for (const photo of kept.general) {
      if (chosen.length >= PHOTOS_MAX) break;
      if (!chosen.includes(photo)) chosen.push(photo);
    }
    if (chosen.length === 0) return { status: 'none' };
    const sent = chosen.slice(0, PHOTOS_MAX);
    // The room of the tour under its name, a beach or a pool by its kind: not «the hotel».
    const labels = sent.map((photo) =>
      tourRoom !== undefined && tourRoom.photos.includes(photo)
        ? `${ROOM_LABEL}: ${tourRoom.name}`
        : 'kind' in photo && photo.kind !== 'hotel'
          ? photo.caption?.trim() ||
            BOOKING_KIND_CAPTIONS[photo.kind as keyof typeof BOOKING_KIND_CAPTIONS]
          : null,
    );
    return {
      status: 'photos',
      urls: sent.map((photo) => photo.url),
      note: null,
      ...(labels.some((label) => label !== null) ? { labels } : {}),
    };
  }
  if (show === 'room') {
    if (tourRoom !== undefined) {
      return {
        status: 'photos',
        urls: tourRoom.photos.slice(0, PHOTOS_MAX).map((photo) => photo.url),
        note: tourRoom.name,
        room: tourRoom.name,
        tourRoom: true,
      };
    }
    const category = categoryOfParty(tour.adults, tour.children);
    return {
      status: 'no_room',
      example: category !== null && roomsOf(kept, category, tour).length > 0 ? category : null,
    };
  }
  const category = categoryOfShow(show);
  if (category === null) {
    const photos = kept.general.filter((photo) => photo.kind === show).slice(0, PHOTOS_MAX);
    if (photos.length === 0) return { status: 'none' };
    return {
      status: 'photos',
      urls: photos.map((photo) => photo.url),
      note: BOOKING_KIND_CAPTIONS[show as keyof typeof BOOKING_KIND_CAPTIONS],
    };
  }
  const rooms = roomsOf(kept, category, tour);
  const room = rooms.find((one) => one === tourRoom) ?? rooms[0];
  if (room === undefined) return { status: 'none' };
  const own = room === tourRoom;
  return {
    status: 'photos',
    urls: room.photos.slice(0, PHOTOS_MAX).map((photo) => photo.url),
    note: own ? room.name : `${CATEGORY_EXAMPLES[category]}: ${room.name}`,
    room: room.name,
    tourRoom: own,
    example: category,
  };
}

/** A photo kept of a hotel in the window of a tour: its kind; of the room of the tour or not. */
export interface CardPhoto extends KeptPhoto {
  kind: HotelPhotoKind;
  tourRoom?: true;
  /** The place of its type of room in `rooms` (stage 10, part 82). */
  room?: number;
}

/** The party of the tour the window of the tour is of (stage 10, part 82). */
export interface CardParty {
  adults: number;
  children: number;
}

/**
 * The photos kept of a hotel for the window of a tour (stage 10, part 71; task 12, item 22): the
 * general ones in their order, then those of the type of room the room of the tour matches (their
 * caption — its name); the supplier's go after them (withOwnPhotos). Part 72: each with its kind,
 * those of the room of the tour marked, and the type of room of the tour apart — what it holds and
 * its categories; null — none matched.
 *
 * Stage 10, part 82 (the owner, 2026-12-09: «не вижу фотки номеров вообще»): for the managers every
 * type of room with photos, each photo captioned by its type: the room of the tour first; none
 * matched — those of the category of the party of the tour that hold it first (`fits`), then the
 * rest in Booking's order. The general ones OFFER_HOTEL_KEPT_PHOTOS_MAX at most, those of the rooms
 * OFFER_HOTEL_ROOM_PHOTOS_MAX: neither crowds the other out. The bot stays strict (pickKeptPhotos):
 * a room of another is never sent as the room of the tour.
 */
export function cardPhotos(
  kept: KeptPhotos | null,
  room: string | null,
  party: CardParty | null = null,
): { photos: CardPhoto[]; tourRoom: OfferTourRoom | null; rooms: OfferBookingRoom[] } {
  if (kept === null) return { photos: [], tourRoom: null, rooms: [] };
  const tourRoom = tourRoomOf(kept.rooms, room);
  const category = party === null ? null : categoryOfParty(party.adults, party.children);
  const fitsParty = (one: KeptRoom): boolean =>
    tourRoom === undefined &&
    party !== null &&
    (category === null || roomCategories(one).includes(category)) &&
    roomFitsParty(one, party.adults, party.children);
  const ordered = kept.rooms
    .filter((one) => one.photos.length > 0)
    .map((one, at) => ({ one, at, fits: fitsParty(one) }))
    .sort(
      (a, b) =>
        Number(b.one === tourRoom) - Number(a.one === tourRoom) ||
        Number(b.fits) - Number(a.fits) ||
        a.at - b.at,
    )
    .slice(0, OFFER_BOOKING_ROOMS_MAX);
  const roomPhotos: CardPhoto[] = ordered
    .flatMap(({ one }, at) =>
      one.photos.map(({ url }) => ({
        url,
        caption: one.name,
        kind: 'room' as const,
        ...(one === tourRoom ? { tourRoom: true as const } : {}),
        room: at,
      })),
    )
    .slice(0, OFFER_HOTEL_ROOM_PHOTOS_MAX);
  return {
    photos: [
      ...kept.general
        .slice(0, OFFER_HOTEL_KEPT_PHOTOS_MAX)
        .map(({ url, caption, kind }) => ({ url, caption, kind })),
      ...roomPhotos,
    ],
    tourRoom: tourRoom === undefined ? null : tourRoomFacts(tourRoom),
    rooms: ordered.map(({ one, fits }) => ({
      ...tourRoomFacts(one),
      area: one.area ?? null,
      beds: one.beds.map((way) => way.map((bed) => ({ kind: bed.kind, count: bed.count }))),
      extraBeds: one.extraBeds,
      cots: one.cots ?? null,
      tourRoom: one === tourRoom,
      fits,
    })),
  };
}

/** What a type of room holds and its categories, as the window of a tour names them. */
function tourRoomFacts(one: KeptRoom): OfferTourRoom {
  return {
    name: one.name,
    adults: one.adults,
    children: one.children,
    guests: one.guests,
    categories: roomCategories(one),
  };
}
