/*
 * The categories of a type of room of a page of Booking.com (stage 10, part 71; task 12, items
 * 19–20 — the owner: «номера должны быть по категориям: для 1 чел., 2 чел., с детьми, доп.
 * кровать, 3 чел.»): counted from what the page said of the type, never from a picture. A type may
 * be of several categories, or of none:
 *
 *  - `single`, `double`, `triple` — for one, two, three: the most adults (the guests in all when the
 *    adults are not said) is N or N + 1 — a room for one is a double one too, but a villa for nine
 *    is a room for none of them;
 *  - `family` — with children: the page allows children (`children` > 0), or more guests than
 *    adults (Belek's pages say no children at all, four guests for two adults), or the type or the
 *    name is a family's («Семейный», «Family»); never a room for adults only («12+», «Adults Only»);
 *  - `extra_bed` — with an extra bed: only where a bed is named — a sofa bed among the beds
 *    (`SOFA_BED`), an extra bed the page allows (`extraBeds` > 0), or the words of the name or the
 *    description; the most guests alone is no extra bed (item 20: «2 взрослых, 2 детей» on
 *    Booking is the most, not an extra bed);
 *  - `connecting` — by the words of the name only.
 */
import type { HotelRoomCategory } from '@amin/contracts';

/** What the categories read of a type of room (BookingPageRoom, the row of priority_hotel_rooms). */
export interface RoomFacts {
  name: string;
  typeName: string | null;
  description: string | null;
  adults: number | null;
  children: number | null;
  guests: number | null;
  beds: readonly (readonly { kind: string; count: number }[])[];
  extraBeds: number | null;
}

/** A room for adults only: no category of children, whatever its guests. */
const ADULTS_ONLY = /(?:^|[^\p{N}])(?:12|14|16|18)\s*\+|только для взрослых|adults?[\s-]+only/iu;
const FAMILY = /семейн|family/iu;
const EXTRA_BED =
  /диван[\s-]*кроват|дополнительн\p{L}*\s+кроват|доп\.?\s*кроват|раскладн\p{L}*\s+кроват|extra[\s-]+bed|sofa[\s-]*bed|rollaway/iu;
const CONNECTING = /смежн|сообщающ|connecting|interconnect|adjoining/iu;

/** The most adults of a type of room: the adults, else the guests in all; null — not said. */
const adultsOf = (room: Pick<RoomFacts, 'adults' | 'guests'>): number | null =>
  room.adults ?? room.guests;

/** The categories of a type of room, in the order of HOTEL_ROOM_CATEGORIES. */
export function roomCategories(room: RoomFacts): HotelRoomCategory[] {
  const categories: HotelRoomCategory[] = [];
  const adults = adultsOf(room);
  if (adults !== null) {
    if (adults === 1 || adults === 2) categories.push('single');
    if (adults === 2 || adults === 3) categories.push('double');
    if (adults === 3 || adults === 4) categories.push('triple');
  }
  const words = [room.name, room.typeName ?? ''].join('\n');
  const children =
    (room.children ?? 0) > 0 ||
    (room.guests !== null && room.adults !== null && room.guests > room.adults) ||
    FAMILY.test(words);
  if (children && !ADULTS_ONLY.test(room.name)) categories.push('family');
  const sofa = room.beds.some((set) => set.some((bed) => bed.kind === 'SOFA_BED' && bed.count > 0));
  if (
    sofa ||
    (room.extraBeds ?? 0) > 0 ||
    EXTRA_BED.test(`${room.name}\n${room.description ?? ''}`)
  ) {
    categories.push('extra_bed');
  }
  if (CONNECTING.test(room.name)) categories.push('connecting');
  return categories;
}

/**
 * Whether a type of room holds a party: its most adults are as many as the adults of the party or
 * more, and its guests in all (the adults and the children when the guests are not said) as many as
 * the whole party or more. Nothing said — it does not.
 */
export function roomFitsParty(
  room: Pick<RoomFacts, 'adults' | 'children' | 'guests'>,
  adults: number,
  children: number,
): boolean {
  const most = adultsOf(room);
  if (most === null || most < adults) return false;
  const guests = room.guests ?? (room.adults ?? 0) + (room.children ?? 0);
  return guests >= adults + children;
}

/** The category of the rooms of a party: with children, else by its adults; null — none (four and more). */
export function categoryOfParty(adults: number, children: number): HotelRoomCategory | null {
  if (children > 0) return 'family';
  if (adults === 1) return 'single';
  if (adults === 2) return 'double';
  if (adults === 3) return 'triple';
  return null;
}
