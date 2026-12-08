/*
 * What the page of a hotel at Booking.com says of its rooms and photos (stage 10, part 68; task 12,
 * items 10–12 — the owner, 2026-12-07: «брать то, что там и так есть — типы номеров»): the page is
 * opened by a plain browser, in Russian, without dates and without a click, and everything is in
 * the data the page carries for itself — the state of its Apollo store, a JSON in a
 * `<script data-capla-store-data="apollo">`. Read here, from the HTML alone:
 *
 *  - the types of rooms (`RoomData`, `RTRoomCard`, `RoomDetails`): the name, the most guests, the
 *    beds, the area, the extra beds and cots, the photos of the type in Booking's order;
 *  - the gallery of the hotel in Booking's order (`propertyGallery.mainGalleryPhotos`), each photo
 *    with the caption Booking gives it («Бассейн в …», «Фотография из галереи …»);
 *  - the score of the guests and the number of reviews.
 *
 * Nothing is fetched and nothing is guessed: a field the page does not carry is null. A page that
 * is no page of a hotel is told apart as a check («не робот») or as unknown — the reader stops on
 * the first and logs the second (item 9, 10).
 */

/** A photo as the page names it. */
export interface BookingPagePhoto {
  /** Booking's id of the photo: the same photo has it in the gallery and in a room. */
  id: number;
  /** The address of the largest size the page carries (`max1024x768`). */
  url: string;
  /** Booking's caption, in the language of the page; null — none. */
  caption: string | null;
  /** Booking marks the photos of rooms. */
  ofRoom: boolean;
}

/** A bed of a room: Booking's kind (`SINGLE_BED`, `SOFA_BED`, …) and how many. */
export interface BookingPageBed {
  kind: string;
  count: number;
}

/** A type of room of the hotel. */
export interface BookingPageRoom {
  /** Booking's id of the room of this hotel. */
  id: number;
  /** The name without the advertising tail in brackets. */
  name: string;
  /** The name as the page has it. */
  fullName: string;
  /** Booking's general type («Двухместный с 1 кроватью», «Семейный», «Вилла»); null — none. */
  typeName: string | null;
  description: string | null;
  /** The most adults, children and guests in all; null — the page does not say. */
  adults: number | null;
  children: number | null;
  guests: number | null;
  /** Square metres. */
  area: number | null;
  /** The ways the beds are set, each a list of beds; empty — the page does not say. */
  beds: BookingPageBed[][];
  /** Extra beds and cots that can be put in; null — the page does not say. */
  extraBeds: number | null;
  cots: number | null;
  /** In Booking's order. */
  photos: BookingPagePhoto[];
}

export interface BookingHotelPage {
  state: 'hotel';
  /** `<html lang>`. */
  language: string | null;
  /** Booking's id of the hotel. */
  hotelId: number | null;
  name: string | null;
  rooms: BookingPageRoom[];
  /** The gallery of the hotel in Booking's order; the photos of rooms are among them. */
  gallery: BookingPagePhoto[];
  /** The score of the guests out of 10 and the number of reviews. */
  score: number | null;
  reviews: number | null;
}

/**
 * `check` — the page asks to prove one is no robot: reading stops (no way around it is taken, the
 * owner, 2026-12-07). `unknown` — no data of a hotel and no check: the page changed, or is another.
 */
export type BookingPage = BookingHotelPage | { state: 'check' } | { state: 'unknown' };

const PHOTO_HOST = 'https://cf.bstatic.com';
const PHOTO_SIZE = 'max1024x768';
const STORE = /<script\b[^>]*\bdata-capla-store-data="apollo"[^>]*>([\s\S]*?)<\/script>/gu;
const CHECK =
  /captcha|not a robot|не робот|verify (?:that )?you are (?:a )?human|are you a robot|unusual traffic/iu;

type Json = Record<string, unknown>;

const isObject = (value: unknown): value is Json =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const objectOf = (value: unknown): Json => (isObject(value) ? value : {});
const listOf = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
const numberOf = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) ? value : null;
const countOf = (value: unknown): number | null => {
  const number = numberOf(value);
  return number !== null && Number.isInteger(number) && number >= 0 ? number : null;
};
const textOf = (value: unknown): string | null => {
  if (typeof value !== 'string') return null;
  const text = value.replace(/\s+/gu, ' ').trim();
  return text === '' ? null : text;
};

/** The name of a type of room without the tail Booking's hotels advertise in: «… (скидка 20% …)». */
export function roomNameWithoutTail(name: string): string {
  let short = name.replace(/\s+/gu, ' ').trim();
  for (;;) {
    const cut = short.replace(/\s*\([^()]*\)$/u, '').trim();
    if (cut === short || cut === '') return short;
    short = cut;
  }
}

/** The address of a photo of Booking's own storage, or undefined: no other address is taken. */
function photoUrl(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const address = value.startsWith('/') ? `${PHOTO_HOST}${value}` : value;
  if (!URL.canParse(address)) return undefined;
  const url = new URL(address);
  if (url.origin !== PHOTO_HOST || !url.pathname.startsWith('/xdata/images/hotel/')) {
    return undefined;
  }
  return url.href;
}

/** The state of the page's store: the objects of every store of the page by their keys. */
function storeOf(html: string): Map<string, Json> | undefined {
  const store = new Map<string, Json>();
  for (const [, body] of html.matchAll(STORE)) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(body ?? '');
    } catch {
      continue;
    }
    for (const [key, value] of Object.entries(objectOf(parsed))) {
      if (isObject(value)) store.set(key, { ...store.get(key), ...value });
    }
  }
  return store.size === 0 ? undefined : store;
}

class Store {
  constructor(private readonly objects: Map<string, Json>) {}

  /** The object a value is, or the one it refers to (`{ "__ref": key }`). */
  at(value: unknown): Json {
    const object = objectOf(value);
    return typeof object.__ref === 'string' ? (this.objects.get(object.__ref) ?? {}) : object;
  }

  ofType(type: string): Json[] {
    return [...this.objects.values()].filter((object) => object.__typename === type);
  }

  /** The field of an object whose key starts so: fields with arguments carry them in the key. */
  field(object: Json, name: string): unknown {
    if (name in object) return object[name];
    const key = Object.keys(object).find((one) => one.startsWith(`${name}(`));
    return key === undefined ? undefined : object[key];
  }

  /** The photo of the gallery with this id, with its caption. */
  photo(id: number, fallbackUrl?: unknown): BookingPagePhoto | undefined {
    const photo = this.objects.get(`AccommodationPhoto:${id}`) ?? {};
    const resource = objectOf(photo[`resource({"size":"${PHOTO_SIZE}"})`]);
    const url = photoUrl(resource.absoluteUrl) ?? photoUrl(fallbackUrl);
    if (url === undefined) return undefined;
    return { id, url, caption: textOf(photo.altText), ofRoom: photo.photoType === 'ROOM' };
  }
}

function bedsOf(store: Store, configurations: unknown, kindOf: (bed: Json) => string | null) {
  const ways: BookingPageBed[][] = [];
  for (const configuration of listOf(configurations)) {
    const beds: BookingPageBed[] = [];
    for (const one of listOf(store.at(configuration).beds)) {
      const bed = store.at(one);
      const kind = kindOf(bed);
      const count = countOf(bed.count);
      if (kind !== null && count !== null && count > 0) beds.push({ kind, count });
    }
    if (beds.length > 0) ways.push(beds);
  }
  return ways;
}

/** Booking's numbers of the kinds of beds of the table of rooms, as its details name them. */
const BED_KINDS: Readonly<Record<number, string>> = {
  1: 'SINGLE_BED',
  3: 'EXTRA_LARGE_DOUBLE_BED',
  5: 'SOFA_BED',
  6: 'LARGE_DOUBLE_BED',
};

function roomsOf(store: Store): BookingPageRoom[] {
  const cards = new Map<number, Json>();
  for (const card of store.ofType('RTRoomCard')) {
    const id = countOf(card.roomId);
    if (id !== null) cards.set(id, card);
  }
  const details = new Map<number, Json>();
  for (const detail of store.ofType('RoomDetails')) {
    const id = countOf(detail.id);
    if (id !== null) details.set(id, detail);
  }
  const rooms: BookingPageRoom[] = [];
  for (const data of store.ofType('RoomData')) {
    const id = countOf(data.id);
    if (id === null) continue;
    const card = cards.get(id) ?? {};
    const detail = details.get(id) ?? {};
    const fullName =
      textOf(objectOf(data.translations).name) ??
      textOf(card.name) ??
      textOf(objectOf(detail.translations).name);
    if (fullName === null) continue;
    const occupancy = { ...objectOf(detail.occupancy), ...objectOf(card.occupancy) };
    const options = objectOf(detail.childAndBedOptions);
    const named = bedsOf(store, detail.bedConfigurations, (bed) => textOf(bed.bedType));
    const photos: BookingPagePhoto[] = [];
    const seen = new Set<number>();
    for (const ref of listOf(data.roomPhotos)) {
      const roomPhoto = store.at(ref);
      const photoId = countOf(roomPhoto.id);
      if (photoId === null || seen.has(photoId)) continue;
      const photo = store.photo(photoId, roomPhoto.photoUri);
      if (photo === undefined) continue;
      seen.add(photoId);
      photos.push({ ...photo, ofRoom: true });
    }
    rooms.push({
      id,
      name: roomNameWithoutTail(fullName),
      fullName,
      typeName: textOf(objectOf(data.roomTypeTranslation).name),
      description:
        textOf(card.description) ?? textOf(objectOf(detail.translations).description) ?? null,
      adults: countOf(occupancy.maxPersons),
      children: countOf(occupancy.maxChildren),
      guests: countOf(occupancy.maxGuests),
      area: numberOf(card.roomSize) ?? numberOf(detail.roomSizeM2),
      beds:
        named.length > 0
          ? named
          : bedsOf(store, card.bedConfigurations, (bed) => {
              const number = countOf(bed.bedTypeId);
              return number === null ? null : (BED_KINDS[number] ?? null);
            }),
      extraBeds: countOf(options.numExtraBeds),
      cots: countOf(options.numCribs),
      photos,
    });
  }
  return rooms;
}

function galleryOf(store: Store, property: Json): BookingPagePhoto[] {
  const gallery = objectOf(store.field(property, 'propertyGallery'));
  const photos: BookingPagePhoto[] = [];
  const seen = new Set<number>();
  for (const ref of [gallery.mainPhoto, ...listOf(gallery.mainGalleryPhotos)]) {
    const id = countOf(store.at(ref).id);
    if (id === null || seen.has(id)) continue;
    const photo = store.photo(id);
    if (photo === undefined) continue;
    seen.add(id);
    photos.push(photo);
  }
  return photos;
}

/** The score and the number of reviews, wherever the page's data carries its `totalScore`. */
function scoreOf(html: string): { score: number | null; reviews: number | null } {
  const found =
    /"totalScore":\{"__typename":"ReviewScoreSummary","score":([\d.]+),"reviewsCount":(\d+)/u.exec(
      html,
    );
  if (found === null) return { score: null, reviews: null };
  const score = Number(found[1]);
  return {
    score: score > 0 && score <= 10 ? score : null,
    reviews: Number(found[2]),
  };
}

/** What the HTML of a page of Booking.com says: a hotel's rooms and photos, a check, or neither. */
export function readBookingPage(html: string): BookingPage {
  const objects = storeOf(html);
  const store = objects === undefined ? undefined : new Store(objects);
  const property = store?.ofType('Property')[0];
  if (store === undefined || property === undefined) {
    return { state: CHECK.test(html) ? 'check' : 'unknown' };
  }
  const rooms = roomsOf(store);
  const gallery = galleryOf(store, property);
  if (rooms.length === 0 && gallery.length === 0) {
    return { state: CHECK.test(html) ? 'check' : 'unknown' };
  }
  return {
    state: 'hotel',
    language: /<html\b[^>]*\blang="([^"]+)"/u.exec(html)?.[1]?.toLowerCase() ?? null,
    hotelId: countOf(property.id),
    name: textOf(property.name),
    rooms,
    gallery,
    ...scoreOf(html),
  };
}
