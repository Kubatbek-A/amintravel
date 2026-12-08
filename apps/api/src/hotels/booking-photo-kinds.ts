import type { BookingPagePhoto } from './booking-page.js';

/*
 * What a photo of the gallery of a hotel at Booking.com shows, and which of them are kept (stage
 * 10, part 67; task 12, items 13 and 14 — the owner, 2026-12-08: «только нужные фото … и должно
 * сразу распределяться, что за фото: номер, пляж, фасад, еда, развлечения»). Booking captions each
 * photo in the language of the page — «Бассейн в … или поблизости», «Ресторан / где поесть в …» —
 * and the caption starts with what the photo shows: the kind is read from it, without a model. A
 * caption that tells nothing («Фотография из галереи …») or one not known here is `unknown`: a
 * model looks at such a photo once (the reader, a later part). The photos of rooms are not of the
 * gallery's kinds: they are kept by the type of room.
 */

/** The kinds of the photos of a hotel that are kept, in the order they are shown. */
export const BOOKING_PHOTO_KINDS = [
  'hotel',
  'beach',
  'pool',
  'territory',
  'food',
  'bar',
  'fun',
  'kids',
  'spa',
] as const;
export type BookingPhotoKind = (typeof BOOKING_PHOTO_KINDS)[number];

/** How many photos of a kind are kept of a hotel at most (task 12, item 13). */
export const BOOKING_PHOTO_LIMITS: Readonly<Record<BookingPhotoKind, number>> = {
  hotel: 2,
  beach: 2,
  pool: 1,
  territory: 1,
  food: 2,
  bar: 1,
  fun: 1,
  kids: 1,
  spa: 1,
};

/**
 * How many photos of the gallery, in Booking's order, a model may be asked about (item 14): a
 * caption costs nothing to read, so the whole gallery is read by its captions, and only a photo
 * among the first so many is fetched to be looked at.
 */
export const BOOKING_GALLERY_READ = 30;

/**
 * What a caption says of a photo: a kind that is kept; `room` — a room, kept by its type; `skip` —
 * what is not kept (guests, staff, a lobby, a certificate, a plan); `unknown` — the caption does
 * not tell.
 */
export type BookingCaptionKind = BookingPhotoKind | 'room' | 'skip' | 'unknown';

/** How Booking's captions in Russian start, by what they show. The first that fits is taken. */
const CAPTIONS: readonly (readonly [RegExp, BookingCaptionKind])[] = [
  [/^фотография из галереи/u, 'unknown'],
  [/^(?:детск|игровая площадка|детская игровая)/u, 'kids'],
  [/^(?:пляж|вид на пляж)/u, 'beach'],
  [/^(?:бассейн|вид на бассейн|аквапарк|водная горка)/u, 'pool'],
  [/^(?:здание|фасад|вход в|вид на здание|общий вид)/u, 'hotel'],
  [/^(?:ресторан|еда|завтрак|обед|ужин|шведский стол)/u, 'food'],
  [/^(?:напитки|лаундж|бар\b|алкогольные напитки)/u, 'bar'],
  [
    /^(?:вечерняя программа|развлечени|анимаци|казино|бильярд|комнаты для игр|караоке|ночной клуб|боулинг|дартс|настольный теннис|мероприяти)/u,
    'fun',
  ],
  [
    /^(?:спа|фитнес|тренаж|массаж|сауна|хаммам|гидромассажная ванна|теннис|гольф|занятия|йога|водные виды спорта|снорклинг|дайвинг|спорт)/u,
    'spa',
  ],
  [
    /^(?:сад|природа|территория|барбекю|патио|внутренний двор|зона отдыха на открытом воздухе)/u,
    'territory',
  ],
  [
    /^(?:кровать|гостиная зона|ванная|туалет|телевизор|кухня|балкон|принадлежности для чая|спальня|двухъярусная|обеденная зона|зона отдыха|душ|номер\b)/u,
    'room',
  ],
  [
    /^(?:гости|персонал|сертификат|бизнес-центр|конференц|лобби|стойка регистрации|логотип|план|карта|парковка|свадьб|банкет|животные|домашние животные|магазин|сувенир)/u,
    'skip',
  ],
];

/** What Booking's caption says the photo shows. */
export function kindOfBookingCaption(caption: string | null): BookingCaptionKind {
  const text = (caption ?? '').toLowerCase().replace(/ё/gu, 'е').replace(/\s+/gu, ' ').trim();
  if (text === '') return 'unknown';
  return CAPTIONS.find(([starts]) => starts.test(text))?.[1] ?? 'unknown';
}

export interface PickedBookingPhoto {
  photo: BookingPagePhoto;
  kind: BookingPhotoKind;
}

/**
 * Of the gallery, in Booking's order: the photos kept by their captions, within the limits of the
 * kinds, and — of the first BOOKING_GALLERY_READ — those a model has to look at (`unknown`), only
 * while some kind still has room, so nothing is fetched for a hotel whose kinds are full. A photo
 * Booking marks as of a room is never of the gallery's kinds.
 */
export function pickBookingGallery(
  gallery: readonly BookingPagePhoto[],
  limits: Readonly<Record<BookingPhotoKind, number>> = BOOKING_PHOTO_LIMITS,
): { kept: PickedBookingPhoto[]; unknown: BookingPagePhoto[] } {
  const kept: PickedBookingPhoto[] = [];
  const unknown: BookingPagePhoto[] = [];
  const taken = new Map<BookingPhotoKind, number>();
  for (const [index, photo] of gallery.entries()) {
    if (photo.ofRoom) continue;
    const kind = kindOfBookingCaption(photo.caption);
    if (kind === 'room' || kind === 'skip') continue;
    if (kind === 'unknown') {
      if (index < BOOKING_GALLERY_READ) unknown.push(photo);
      continue;
    }
    const count = taken.get(kind) ?? 0;
    if (count >= limits[kind]) continue;
    taken.set(kind, count + 1);
    kept.push({ photo, kind });
  }
  const full = BOOKING_PHOTO_KINDS.every((kind) => (taken.get(kind) ?? 0) >= limits[kind]);
  kept.sort(
    (one, other) => BOOKING_PHOTO_KINDS.indexOf(one.kind) - BOOKING_PHOTO_KINDS.indexOf(other.kind),
  );
  return { kept, unknown: full ? [] : unknown };
}
