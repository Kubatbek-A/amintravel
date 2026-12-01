import type { Budget, ChildBed, KgsRates, RecheckResponse } from '@amin/contracts';
import * as z from 'zod';
import { readOfferRaw } from '../search/offer-details.js';
import { priceInBudgetCurrency } from '../search/search-results.js';
import type { StoredOffer } from '../search/search-store.js';
import { childBedOf, OWN_BED_FROM_AGE } from '../search/suitable-variant.js';

/*
 * The rooms of a company that lives apart (stage 10, part 13; the agency's correction 5 «уточнять,
 * в одном номере или в разных»): each party of a room is searched as a search of its own, and the
 * code puts the rooms of one hotel together — the same supplier, hotel, date, nights, tour and currency;
 * the same meal in every room when the hotel has one, else the cheapest room of each; the price
 * the sum. A hotel without a room for every party is not shown. Pure functions.
 */

/** A room of the company: its adults and the ages of its children. */
export interface RoomParty {
  adults: number;
  childrenAges: readonly number[];
}

/**
 * The rooms search_tours takes: two to five (the owner, 2026-11-19: «подними до 5 номеров»; more
 * go to a manager). The limits of a party (SEARCH_MAX_ADULTS, SEARCH_MAX_CHILDREN) are of a room:
 * the company has as many as its rooms hold (stage 10, part 18).
 */
export const ROOMS_MIN = 2;
export const ROOMS_MAX = 5;
/** The offers of each room's search read to put the rooms together, by price. */
export const ROOM_OFFERS_MAX = 500;
/** Where an offer of several rooms keeps them, in its `raw` (no supplier writes this key). */
export const ROOMS_RAW_KEY = 'aminRooms';

const RoomPartSchema = z.object({
  /** The offer of the room's search: the recheck asks the supplier of it. */
  offerId: z.string(),
  adults: z.int(),
  childrenAges: z.array(z.int()),
  room: z.string(),
  meal: z.string(),
  price: z.number(),
  currency: z.string(),
  priceKgs: z.number().nullable(),
  /**
   * The placement of the supplier (stage 10, part 42: how the children of the room sleep); none —
   * an offer kept before it, or a placement not written.
   */
  placement: z.string().optional(),
});
/** A room of an offer of several rooms, as the offer keeps it. */
export type RoomPart = z.infer<typeof RoomPartSchema>;
const RoomPartsSchema = z.array(RoomPartSchema).min(ROOMS_MIN);

/** The rooms of an offer of several rooms; undefined — an offer of one room. */
export function roomsOf(raw: unknown): RoomPart[] | undefined {
  if (typeof raw !== 'object' || raw === null) return undefined;
  const parsed = RoomPartsSchema.safeParse((raw as Record<string, unknown>)[ROOMS_RAW_KEY]);
  return parsed.success ? parsed.data : undefined;
}

const sorted = (ages: readonly number[]): number[] => [...ages].sort((a, b) => a - b);

/** The key of a party: rooms of the same party are searched once. */
export const partyKey = (party: RoomParty): string =>
  `${party.adults}|${sorted(party.childrenAges).join(',')}`;

/** Why the rooms cannot be searched (a message for the model); null — they can. */
export function roomsProblem(
  rooms: readonly RoomParty[],
  adults: number,
  childrenAges: readonly number[],
): string | null {
  if (rooms.length < ROOMS_MIN || rooms.length > ROOMS_MAX) {
    return `From ${ROOMS_MIN} to ${ROOMS_MAX} rooms`;
  }
  if (rooms.some((room) => room.adults < 1)) return 'Every room has an adult';
  if (rooms.reduce((sum, room) => sum + room.adults, 0) !== adults) {
    return 'The adults of the rooms are not the adults of the party';
  }
  if (
    sorted(rooms.flatMap((room) => room.childrenAges)).join(',') !== sorted(childrenAges).join(',')
  ) {
    return 'The children of the rooms are not the children of the party';
  }
  return null;
}

/** The parties to search, each once, in the order of the rooms. */
export function distinctParties(rooms: readonly RoomParty[]): RoomParty[] {
  const parties = new Map<string, RoomParty>();
  for (const room of rooms) if (!parties.has(partyKey(room))) parties.set(partyKey(room), room);
  return [...parties.values()];
}

const cents = (amount: number): number => Math.round(amount * 100);
const sumOf = (amounts: readonly number[]): number =>
  amounts.reduce((sum, amount) => sum + cents(amount), 0) / 100;

/** An amount of rooms alike, of one of them, to the cent (stage 10, part 18). */
export const perRoom = (amount: number, count: number): number =>
  Math.round(cents(amount) / count) / 100;

/**
 * The rooms of an offer of several rooms all alike (stage 10, part 18: the agency's task 2 — «одну
 * подборку … цена на двоих взрослых»): the same offer of one party's search in each, as
 * combineRooms puts the rooms of one party together — how many, and the room; undefined — an offer
 * of one room, or of rooms that differ.
 */
export function sameRoomsOf(raw: unknown): { count: number; room: RoomPart } | undefined {
  const parts = roomsOf(raw);
  const first = parts?.[0];
  if (parts === undefined || first === undefined) return undefined;
  return parts.every((part) => part.offerId === first.offerId)
    ? { count: parts.length, room: first }
    : undefined;
}
const hotelOf = (offer: StoredOffer): string =>
  offer.hotelKey ?? `${offer.supplierId}:${offer.hotelExternalId}`;
/** By the som price when both have one, else by the price. */
const priceOrder = (one: StoredOffer, other: StoredOffer): number =>
  one.priceKgs !== null && other.priceKgs !== null
    ? cents(one.priceKgs) - cents(other.priceKgs)
    : cents(one.price) - cents(other.price);
/** By the price (priceOrder), then by the rank of the search. */
const cheaper = (one: StoredOffer, other: StoredOffer): number =>
  priceOrder(one, other) || one.rank - other.rank;
/** At one price, a bed of its own for each child first (stage 10, part 42). */
const BED_RANK: Record<ChildBed, number> = { yes: 0, unknown: 1, no: 2 };

/**
 * The offer of the rooms: the first room's (its id, supplier, tour and request — the details, the
 * variants and the photos of the hotel are of it) with the whole party, the sum of the prices (in
 * som too when every room has one) and the rooms in `raw`.
 */
function combinedOffer(parts: readonly StoredOffer[], party: RoomParty): StoredOffer {
  const first = parts[0]!;
  const kgs = parts.map((part) => part.priceKgs);
  return {
    ...first,
    adults: party.adults,
    childrenAges: [...party.childrenAges],
    price: sumOf(parts.map((part) => part.price)),
    priceKgs: kgs.every((one) => one !== null) ? sumOf(kgs) : null,
    raw: {
      ...first.raw,
      [ROOMS_RAW_KEY]: parts.map((part): RoomPart => {
        const placement = readOfferRaw(part.raw).placement;
        return {
          offerId: part.id,
          adults: part.adults,
          childrenAges: [...part.childrenAges],
          room: part.room,
          meal: part.meal,
          price: part.price,
          currency: part.currency,
          priceKgs: part.priceKgs,
          // How the children of the room sleep (stage 10, part 42).
          ...(placement === undefined || placement === '' ? {} : { placement }),
        };
      }),
    },
  };
}

/**
 * The hotels where every room is found, one variant a hotel — the cheapest — by the sum, cheapest
 * first. `offersOf` — the offers of each party's search by partyKey; `party` — the whole company;
 * the budget applies to the sum. `sameTour` false (stage 10, part 35b: compare_departures — the
 * task of 26.11, Almaty's two rooms of Pullman of two tours): the rooms of any tours of the
 * supplier put together, whether they can be booked together is the manager's. Stage 10, part 42
 * (the owner of 01.12.2026: «когда есть дети или нужны доп места и кровати нужно сразу с ними
 * искать»): the room of a party with a child of `ownBedFrom` and older — of its offers with a bed
 * of its own for each child (childBedOf: not `no`) when any has one, the cheapest, at one price
 * `yes` first; of the meals and of a hotel's groups — the fewest rooms where a child shares, then
 * the cheapest.
 */
export function combineRooms(
  rooms: readonly RoomParty[],
  offersOf: ReadonlyMap<string, readonly StoredOffer[]>,
  party: RoomParty,
  budget: Budget | undefined,
  rates: KgsRates,
  sameTour = true,
  ownBedFrom: number = OWN_BED_FROM_AGE,
): StoredOffer[] {
  const keys = rooms.map(partyKey);
  const agesOf = new Map(rooms.map((room) => [partyKey(room), room.childrenAges]));
  // Whether each child of the party that needs one has a bed of its own; null — none needs one.
  const bedOf = (key: string, offer: StoredOffer): ChildBed | null => {
    const ages = agesOf.get(key) ?? [];
    return ages.some((age) => age >= ownBedFrom)
      ? childBedOf(readOfferRaw(offer.raw).placement, ages, ownBedFrom)
      : null;
  };
  const rankOf = (key: string, offer: StoredOffer): number => {
    const bed = bedOf(key, offer);
    return bed === null ? 0 : BED_RANK[bed];
  };
  // The rooms of `parts` (in the order of `keys`) where a child has no bed of its own.
  const sharedOf = (parts: readonly StoredOffer[]): number =>
    parts.filter((part, at) => bedOf(keys[at]!, part) === 'no').length;
  const groups = new Map<string, Map<string, StoredOffer[]>>();
  for (const [key, offers] of offersOf) {
    for (const offer of offers) {
      const tour = sameTour ? (readOfferRaw(offer.raw).tour ?? '') : '';
      const at = `${offer.supplierId}|${hotelOf(offer)}|${offer.checkIn}|${offer.nights}|${offer.currency}|${tour}`;
      const group = groups.get(at) ?? new Map<string, StoredOffer[]>();
      groups.set(at, group);
      group.set(key, [...(group.get(key) ?? []), offer]);
    }
  }
  const best = new Map<string, { offer: StoredOffer; shared: number }>();
  for (const group of groups.values()) {
    if (keys.some((key) => !group.has(key))) continue;
    const of = (
      key: string,
      meal: string | undefined,
      bedded: boolean,
    ): StoredOffer | undefined => {
      const all = group.get(key)!.filter((offer) => meal === undefined || offer.meal === meal);
      const beds = bedded ? all.filter((offer) => bedOf(key, offer) !== 'no') : [];
      return [...(beds.length > 0 ? beds : all)].sort(
        (one, other) =>
          priceOrder(one, other) || rankOf(key, one) - rankOf(key, other) || one.rank - other.rank,
      )[0];
    };
    const meals = [...new Set(group.get(keys[0]!)!.map((offer) => offer.meal))].filter((meal) =>
      keys.every((key) => group.get(key)!.some((offer) => offer.meal === meal)),
    );
    let parts: StoredOffer[] | undefined;
    let combined: StoredOffer | undefined;
    // Of each meal, the rooms with a bed for each child and the cheapest: the fewest rooms where a
    // child shares within the budget, then the cheapest.
    for (const meal of meals.length > 0 ? meals : [undefined]) {
      for (const bedded of [true, false]) {
        const one = keys.map((key) => of(key, meal, bedded)!);
        const made = combinedOffer(one, party);
        if (budget !== undefined) {
          const price = priceInBudgetCurrency(made, budget, rates);
          if (price !== undefined && price > budget.max) continue;
        }
        if (
          parts === undefined ||
          sharedOf(one) < sharedOf(parts) ||
          (sharedOf(one) === sharedOf(parts) &&
            sumOf(one.map((o) => o.price)) < sumOf(parts.map((o) => o.price)))
        ) {
          parts = one;
          combined = made;
        }
      }
    }
    if (parts === undefined || combined === undefined) continue;
    const shared = sharedOf(parts);
    const before = best.get(hotelOf(combined));
    if (
      before === undefined ||
      shared < before.shared ||
      (shared === before.shared && cheaper(combined, before.offer) < 0)
    ) {
      best.set(hotelOf(combined), { offer: combined, shared });
    }
  }
  return [...best.values()].map((one) => one.offer).sort(cheaper);
}

/**
 * The variants of one hotel of a company in several rooms by its dates (stage 10, part 35b:
 * compare_departures; stage 10, part 40: find_hotel_tours): combineRooms over the offers of each
 * date and nights apart — it keeps one variant a hotel —, in the order the dates first come.
 */
export function combineHotelRooms(
  rooms: readonly RoomParty[],
  offersOf: ReadonlyMap<string, readonly StoredOffer[]>,
  party: RoomParty,
  rates: KgsRates,
  sameTour = true,
  ownBedFrom: number = OWN_BED_FROM_AGE,
): StoredOffer[] {
  const dateOf = (offer: StoredOffer) => `${offer.checkIn}|${offer.nights}`;
  const dates = new Set([...offersOf.values()].flat().map(dateOf));
  return [...dates].flatMap((date) =>
    combineRooms(
      rooms,
      new Map(
        [...offersOf].map(([key, offers]) => [
          key,
          offers.filter((offer) => dateOf(offer) === date),
        ]),
      ),
      party,
      undefined,
      rates,
      sameTour,
      ownBedFrom,
    ),
  );
}

/**
 * The list of the rooms' variants (`places` — `search.offersForAi`): the cheapest, then the
 * agency's hotels in every place left while there are (stage 10, part 40 — the owner: «нужно
 * максимально больше»; `agency` — their hotel keys and marks: advised first first, then by the sum;
 * `agencyPlaces` at most — `search.priorityPlaces`), then the rest by price; sorted by the sum.
 */
export function roomsList(
  combos: readonly StoredOffer[],
  places: number,
  agency: ReadonlyMap<string, 'first' | 'listed'>,
  agencyPlaces: number = places,
): StoredOffer[] {
  const first = combos.slice(0, 1);
  const rank = (one: StoredOffer): number => (agency.get(hotelOf(one)) === 'first' ? 0 : 1);
  const own = combos
    .filter((one) => agency.has(hotelOf(one)) && !first.includes(one))
    .sort((one, other) => rank(one) - rank(other))
    .slice(0, Math.max(0, agencyPlaces));
  const chosen = new Set<StoredOffer>();
  for (const one of [...first, ...own, ...combos]) {
    if (chosen.size >= places) break;
    chosen.add(one);
  }
  return combos.filter((one) => chosen.has(one));
}

/** The hotel key of an offer, as `roomsList` takes the agency's hotels. */
export const roomsHotelOf = hotelOf;

/**
 * The recheck of an offer of several rooms: each room's offer rechecked (`answers`, by its id) as
 * one — a room gone or not answered (undefined): gone; a new price in another currency: changed in
 * it; a new price of a room: changed, the sum with the others' prices; a room not confirmed:
 * unconfirmed; else the same, the sum.
 */
export function roomsRecheck(
  offerId: string,
  parts: readonly RoomPart[],
  answers: ReadonlyMap<string, RecheckResponse | undefined>,
  price: number,
  currency: string,
): RecheckResponse | undefined {
  const got = parts.map((part) => answers.get(part.offerId));
  if (got.some((one) => one === undefined)) return undefined;
  const all = got as RecheckResponse[];
  const base = {
    offerId,
    price,
    currency,
    kgsRate: null,
    error: null,
    checkedAt: all[0]!.checkedAt,
  };
  const none = { newPrice: null, newCurrency: null, newPriceKgs: null };
  if (all.some((one) => one.status === 'unavailable'))
    return { ...base, status: 'unavailable', ...none };
  const other = all.find(
    (one) => one.status === 'changed' && one.newPrice !== null && one.newCurrency !== currency,
  );
  if (other !== undefined) {
    return {
      ...base,
      status: 'changed',
      newPrice: other.newPrice,
      newCurrency: other.newCurrency,
      newPriceKgs: null,
    };
  }
  const known = all.map((one, at) =>
    one.status === 'same'
      ? (one.newPrice ?? parts[at]!.price)
      : one.status === 'changed'
        ? one.newPrice
        : null,
  );
  const kgs = all.map((one, at) =>
    one.status === 'same' ? (one.newPriceKgs ?? parts[at]!.priceKgs) : one.newPriceKgs,
  );
  const changed = all.some((one) => one.status === 'changed' && one.newPrice !== null);
  // A room not confirmed makes the sum unconfirmed, as the price of an ordinary lead (stage 10, part 13).
  if (known.some((one) => one === null)) {
    return { ...base, status: 'unconfirmed', ...none };
  }
  return {
    ...base,
    status: changed ? 'changed' : 'same',
    newPrice: sumOf(known.map((one, at) => one ?? parts[at]!.price)),
    newCurrency: currency,
    newPriceKgs: kgs.every((one) => one !== null) ? sumOf(kgs) : null,
  };
}
