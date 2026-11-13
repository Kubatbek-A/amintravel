import type { OfferPickReason } from '@amin/contracts';

/*
 * The offers the AI lists to a customer (stage 9, part 3; the audit of the owner's dialogues of
 * 12.10–10.11: «сначала рейтинг ≥ 8» hid cheaper hotels of the same stars and the family rooms a
 * party of four needed, and listed rooms without a window and room only). The code picks, the model
 * does not reorder.
 */

/** Why an offer is in the list (OFFER_PICK_REASONS): the model names the reason of its advice by it. */
export type PickReason = OfferPickReason;

/** An offer as the pick reads it. */
export interface PickCandidate {
  id: string;
  /** The hotel: one offer of a hotel is listed. */
  hotel: string;
  room: string;
  meal: string;
  stars: number | null;
  /** Comparable between the offers of one search (the price in som, or in the offer's currency). */
  price: number;
  /** Rated 8 of 10 at least by enough guests (`hotel_links`). */
  rated: boolean;
  /** A package on a block of seats of the operator. */
  block: boolean;
}

export interface PickOptions {
  /** Places in the list (`search.offersForAi`). */
  limit: number;
  /** Adults and children of the search. */
  party: number;
  /** The stars of the search; empty — any. */
  starsAsked: readonly number[];
  /** The customer named the meal. */
  mealAsked: boolean;
}

/** A room without a window. */
const NO_WINDOW = /no\s*window|without\s*window|без\s*окна/iu;
/** A room for a party of four or more. */
const FAMILY_ROOM =
  /family|two[\s-]*bed|2[\s-]*bed|three[\s-]*bed|3[\s-]*bed|connect|suite|villa/iu;
/** Room only: no meal. */
const ROOM_ONLY = /^\s*RO\b|room\s*only|без\s*питания/iu;
/** A meal costs this much more than the cheapest offer at most: room only is put back then. */
const MEAL_NEAR = 1.1;
/** A party this large gets a family room in its list. */
const FAMILY_PARTY = 4;

/**
 * The offers of a list of `limit` places, by price (stage 9, part 3): one offer of a hotel — its
 * cheapest room that is not put back; put back to the end (listed only when the list is short
 * otherwise) — a room without a window, room only when the customer named no meal and a meal costs
 * at most 10 % more than the cheapest offer, stars below those asked. The places: the cheapest
 * hotels (two of five places and more, else one), the cheapest rated ones (as many), a package on a
 * block of seats, the cheapest family room of a party of four or more (its place kept), the rest by
 * price. `offers` — in the order of the search (by price); the order breaks ties.
 */
export function pickOffers<T extends PickCandidate>(
  offers: readonly T[],
  options: PickOptions,
): { offer: T; why: PickReason }[] {
  if (offers.length === 0 || options.limit < 1) return [];
  const byPrice = offers
    .map((offer, at) => ({ offer, at }))
    .sort((one, other) => one.offer.price - other.offer.price || one.at - other.at)
    .map(({ offer }) => offer);
  const cheapest = byPrice[0]!.price;
  const mealNear =
    !options.mealAsked &&
    byPrice.some((offer) => !ROOM_ONLY.test(offer.meal) && offer.price <= cheapest * MEAL_NEAR);
  const fewestStars = options.starsAsked.length === 0 ? null : Math.min(...options.starsAsked);
  const putBack = (offer: T): boolean =>
    NO_WINDOW.test(offer.room) ||
    (mealNear && ROOM_ONLY.test(offer.meal)) ||
    (fewestStars !== null && offer.stars !== null && offer.stars < fewestStars);

  // One offer of a hotel: its cheapest that is not put back, else its cheapest.
  const best = new Map<string, T>();
  for (const offer of byPrice) {
    const kept = best.get(offer.hotel);
    if (kept === undefined || (putBack(kept) && !putBack(offer))) best.set(offer.hotel, offer);
  }
  const hotels = [...best.values()].sort((one, other) => one.price - other.price);
  const first = hotels.filter((offer) => !putBack(offer));
  const last = hotels.filter(putBack);

  const family =
    options.party >= FAMILY_PARTY
      ? byPrice.find((offer) => !putBack(offer) && FAMILY_ROOM.test(offer.room))
      : undefined;
  const picked = new Map<string, { offer: T; why: PickReason }>();
  const take = (from: readonly T[], count: number, why: PickReason, until: number) => {
    let left = count;
    for (const offer of from) {
      if (left <= 0 || picked.size >= until) return;
      if (picked.has(offer.hotel)) continue;
      picked.set(offer.hotel, { offer, why });
      left -= 1;
    }
  };
  const share = options.limit >= 5 ? 2 : 1;
  // The family room keeps its place from the others.
  const before = options.limit - (family === undefined ? 0 : 1);
  take(first, share, 'cheapest', before);
  take(
    first.filter((offer) => offer.rated),
    share,
    'top_rated',
    before,
  );
  take(
    first.filter((offer) => offer.block),
    1,
    'block',
    before,
  );
  if (family !== undefined && !picked.has(family.hotel)) {
    picked.set(family.hotel, { offer: family, why: 'family_room' });
  }
  take(first, Infinity, 'more', options.limit);
  take(last, Infinity, 'more', options.limit);
  return [...picked.values()].sort((one, other) => one.offer.price - other.offer.price);
}
