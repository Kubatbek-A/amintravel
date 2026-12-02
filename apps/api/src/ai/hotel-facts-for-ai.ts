import {
  type BookingBeach,
  bookingBeachOf,
  distanceWords,
  type HotelFacts,
} from '../hotels/hotel-facts.js';
import type { HotelInfo } from '../search/hotel-details.js';

/*
 * The facts of a hotel at Booking.com as the model reads them (stage 10, part 52; the owner's
 * decision of 2026-12-01: «Туроператор и Booking говорят разное - бот даёт одно: сведения
 * Booking»): the distances in the words of the customer (distanceWords), only the fields the page
 * says; where Booking.com says a subject — the beach, the airport, the centre — the supplier's
 * words of it are left out of the same answer, so the model has one of them to give.
 */

type FoundHotel = Extract<HotelInfo, { status: 'found' }>;
type Subject = 'beach' | 'airport' | 'center';

/** The fields of the facts for the model; none for what the page does not say. */
export function factsForAi(facts: HotelFacts | undefined): Record<string, unknown> {
  if (facts === undefined) return {};
  const words = (raw: string | null): string | null => (raw === null ? null : distanceWords(raw));
  const center = words(facts.center);
  const airport = words(facts.airport);
  const nearby = facts.nearby.map((one) => ({ place: one.place, distance: words(one.distance) }));
  const booking = {
    ...(facts.amenities.length === 0 ? {} : { amenities: facts.amenities }),
    ...(facts.rooms.length === 0
      ? {}
      : {
          rooms: facts.rooms.map((room) => ({
            name: room.name,
            ...(room.size === null ? {} : { size: room.size }),
            ...(room.view === null ? {} : { view: room.view }),
          })),
        }),
    ...(facts.built === null ? {} : { built: facts.built }),
  };
  return {
    ...beachForAi(bookingBeachOf(facts)),
    ...(center === null ? {} : { center_distance: center }),
    ...(airport === null ? {} : { airport_distance: airport }),
    ...(nearby.length === 0 ? {} : { nearby }),
    ...(Object.keys(booking).length === 0 ? {} : { booking_facts: booking }),
  };
}

/** The beach of Booking.com for the model: on the beach or not, how far. */
export function beachForAi(beach: BookingBeach | undefined): {
  beachfront?: boolean;
  beach_distance?: string;
} {
  if (beach === undefined) return {};
  return {
    beachfront: beach.beachfront,
    ...(beach.distance === null ? {} : { beach_distance: beach.distance }),
  };
}

/** The beach of Booking.com of each offer of `ids` that has one. */
export function beachesOf(
  ids: readonly string[],
  facts: ReadonlyMap<string, HotelFacts>,
): Map<string, BookingBeach> {
  const beaches = new Map<string, BookingBeach>();
  for (const id of ids) {
    const beach = bookingBeachOf(facts.get(id));
    if (beach !== undefined) beaches.set(id, beach);
  }
  return beaches;
}

/**
 * The lines of the beach a list writes (offer-list: «🏖 1-я линия»), Booking.com's first: on the
 * beach — the first line; not on it — no line (the word is not said of it); none — the agency's.
 */
export function withBookingBeach(
  lines: Readonly<Record<string, number>>,
  beaches: ReadonlyMap<string, BookingBeach>,
): Record<string, number> {
  const result: Record<string, number> = {};
  for (const [id, line] of Object.entries(lines)) if (!beaches.has(id)) result[id] = line;
  for (const [id, beach] of beaches) if (beach.beachfront) result[id] = 1;
  return result;
}

/** A distance in the supplier's Russian: «300 м», «1,5 км», «50 минут». */
const DISTANCE = /\d+(?:[.,]\d+)?\s*(?:км|метр\p{L}*|мин\p{L}*|м|km|m)(?![\p{L}\p{N}²³])/iu;
const LINE = /лини[яиюей]/iu;
/** Whether a piece of the supplier's text says a subject: the beach by its line or its distance. */
const SAYS: Readonly<Record<Subject, (part: string) => boolean>> = {
  beach: (part) =>
    LINE.test(part) || (/мор[еяю]|пляж|beach|sea/iu.test(part) && DISTANCE.test(part)),
  airport: (part) => /аэропорт|airport/iu.test(part) && DISTANCE.test(part),
  center: (part) => /центр|cent(?:er|re)/iu.test(part) && DISTANCE.test(part),
};

/** The subjects Booking.com says of the hotel. */
function subjectsOf(facts: HotelFacts | undefined): Subject[] {
  if (facts === undefined) return [];
  return [
    ...(bookingBeachOf(facts) === undefined ? [] : (['beach'] as const)),
    ...(facts.airport === null ? [] : (['airport'] as const)),
    ...(facts.center === null ? [] : (['center'] as const)),
  ];
}

/** Whether a piece of the supplier's words says what Booking.com says of the hotel. */
export function saidByBooking(part: string, facts: HotelFacts | undefined): boolean {
  return subjectsOf(facts).some((subject) => SAYS[subject](part));
}

/**
 * A text of the supplier without its sentences and parts (by «.» not between digits, «;», «!», «?»,
 * a line) that say what Booking.com says; null — nothing left.
 */
function withoutSaid(text: string | null, facts: HotelFacts | undefined): string | null {
  if (text === null) return null;
  const kept = text
    .split(/(?<=[;!?\n]|\.(?!\d))/u)
    .filter((part) => !saidByBooking(part, facts))
    .join('')
    .replace(/^[\s,;.]+/u, '')
    .trim();
  return kept === '' ? null : kept;
}

/**
 * The supplier's description of a hotel without what Booking.com says of it (the owner: «при
 * расхождении — Booking»): of the beach — its line («2-я береговая линия») and its distance; of the
 * airport and the centre — their distances; in the description, the location, the transfer and the
 * features. The rest as it is; nothing said by Booking.com — the description as it is.
 */
export function withoutBooking(info: FoundHotel, facts: HotelFacts | undefined): FoundHotel {
  if (subjectsOf(facts).length === 0) return info;
  return {
    ...info,
    description: withoutSaid(info.description, facts),
    location: withoutSaid(info.location, facts),
    transfer: withoutSaid(info.transfer, facts),
    amenities: info.amenities.filter(
      (amenity) => !saidByBooking(`${amenity.group ?? ''}: ${amenity.name}`, facts),
    ),
  };
}
