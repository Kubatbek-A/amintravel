import { normalizeName } from '../search/search-plan.js';
import type { StoredOffer } from '../search/search-store.js';
import { roomsHotelOf, roomsOf } from './room-search.js';

/*
 * The prices of one hotel, or of the cheapest hotels, from two or three cities of departure (stage
 * 10, part 35b — the task of 26.11: «Откуда дешевле будет, Алматы или Бишкек» about Pullman Ocean
 * View; the bot searched the other hotels of Almaty and said «Pullman в подборке нет»): the variant
 * of the same placement in every city — the date, the nights, and the party, the room and the meal
 * of each room — when they have one, else the cheapest of each, marked. Pure functions.
 */

/** The cities one comparison searches at most. */
export const COMPARE_DEPARTURES_MAX = 3;
/** The hotels of a city told when no hotel is compared. */
export const COMPARE_HOTELS_FOR_AI = 2;

const cents = (amount: number): number => Math.round(amount * 100);

/** By the som price when both have one, else by the price; then by the rank of the search. */
const cheaper = (one: StoredOffer, other: StoredOffer): number =>
  (one.priceKgs !== null && other.priceKgs !== null
    ? cents(one.priceKgs) - cents(other.priceKgs)
    : cents(one.price) - cents(other.price)) || one.rank - other.rank;

const agesKey = (ages: readonly number[]): string =>
  [...ages].sort((one, other) => one - other).join(',');

/** A room of a variant as a placement reads it. */
interface PlacedRoom {
  adults: number;
  childrenAges: readonly number[];
  room: string;
  meal: string;
}

/**
 * What makes the variants of two cities one placement: the date, the nights, and the party, the
 * room and the meal of each room (the supplier's words, compared loosely).
 */
export function placementKey(offer: StoredOffer): string {
  const rooms: readonly PlacedRoom[] = roomsOf(offer.raw) ?? [offer];
  const parts = rooms.map(
    (room) =>
      `${room.adults}|${agesKey(room.childrenAges)}|${normalizeName(room.room)}|${normalizeName(room.meal)}`,
  );
  return `${offer.checkIn}|${offer.nights}|${parts.join(';')}`;
}

/** The cheapest variant of each placement of a city, the cheapest placement first. */
function byPlacement(offers: readonly StoredOffer[]): Map<string, StoredOffer> {
  const placed = new Map<string, StoredOffer>();
  for (const offer of [...offers].sort(cheaper)) {
    const key = placementKey(offer);
    if (!placed.has(key)) placed.set(key, offer);
  }
  return placed;
}

/** The variant of each city one hotel is compared by, and whether they are of one placement. */
export interface ComparedPlacements {
  /** By the cities in their order; undefined — a city without a variant. */
  picked: (StoredOffer | undefined)[];
  samePlacement: boolean;
}

/**
 * The variants of one hotel compared (`cities` — the variants of each city, none for a city without
 * them): the placement every city with variants has — of several, the cheapest in all of them
 * together (by the price: a supplier's currency) — and each city's cheapest of it; none in common —
 * the cheapest variant of each, `samePlacement` false. Fewer than two cities with variants: the
 * cheapest of each, nothing to compare.
 */
export function comparePlacements(cities: readonly (readonly StoredOffer[])[]): ComparedPlacements {
  const placed = cities.map(byPlacement);
  const cheapestOf = (map: ReadonlyMap<string, StoredOffer>) => [...map.values()][0];
  const withAny = placed.filter((map) => map.size > 0);
  if (withAny.length < 2) return { picked: placed.map(cheapestOf), samePlacement: true };
  const common = [...withAny[0]!.keys()].filter((key) => withAny.every((map) => map.has(key)));
  if (common.length === 0) return { picked: placed.map(cheapestOf), samePlacement: false };
  const total = (key: string) =>
    withAny.reduce((sum, map) => {
      const one = map.get(key)!;
      return sum + cents(one.priceKgs ?? one.price);
    }, 0);
  const best = common.reduce((one, other) => (total(other) < total(one) ? other : one));
  return { picked: placed.map((map) => map.get(best)), samePlacement: true };
}

/** The cheapest hotels of a city, a variant each (its cheapest), cheapest first. */
export function cheapestHotels(
  offers: readonly StoredOffer[],
  count: number = COMPARE_HOTELS_FOR_AI,
): StoredOffer[] {
  const best = new Map<string, StoredOffer>();
  for (const offer of [...offers].sort(cheaper)) {
    const hotel = roomsHotelOf(offer);
    if (!best.has(hotel)) best.set(hotel, offer);
  }
  return [...best.values()].slice(0, count);
}

/**
 * The city cheaper than the next one, and by how much (`variants` — by the cities, none for a city
 * without one); undefined — fewer than two, prices in other currencies, or the two alike.
 */
export function cheaperCity(
  variants: readonly ({ price: number; currency: string } | undefined)[],
): { at: number; by: number } | undefined {
  const found = variants.flatMap((one, at) =>
    one === undefined ? [] : [{ price: one.price, currency: one.currency, at }],
  );
  const [first, second] = [...found].sort((one, other) => cents(one.price) - cents(other.price));
  if (first === undefined || second === undefined) return undefined;
  if (found.some((one) => one.currency !== first.currency)) return undefined;
  const by = (cents(second.price) - cents(first.price)) / 100;
  return by > 0 ? { at: first.at, by } : undefined;
}
