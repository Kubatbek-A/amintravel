import type { ChildBed, OfferPickReason, PriorityHotelMark } from '@amin/contracts';

/*
 * The offers the AI lists to a customer (stage 9, part 3; the audit of the owner's dialogues of
 * 12.10–10.11: «сначала рейтинг ≥ 8» hid cheaper hotels of the same stars and the family rooms a
 * party of four needed, and listed rooms without a window and room only). The code picks, the model
 * does not reorder. Stage 10, part 1: the hotels the agency advises (`priority_hotels`) get places
 * of their own, those it advises last go to the end, and a hotel for adults only is left out for a
 * party with a younger child. Stage 9, part 7 (the owner: «код отсеивает, модель выбирает»): the
 * code gives the model more candidates than places with the places the rules keep (pickCandidates),
 * the model chooses the rest, and a choice that breaks the rules is not taken (refuseChoice).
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
  /** The agency's mark of the hotel (stage 10, part 1); none — not in its list. */
  agency?: PriorityHotelMark | null;
  /** The hotel takes adults only, from this age (the agency's list); none — anyone. */
  adultsFrom?: number | null;
  /**
   * Whether each child of the party has a bed of its own in the variant studied for a family (stage
   * 9, part 6: `OfferChoice.childBed`); none — not studied.
   */
  childBed?: ChildBed | null;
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
  /** Places for the agency's hotels (`search.priorityPlaces`); none — 0. */
  agencyPlaces?: number;
  /** The ages of the children of the search; none — no children. */
  childrenAges?: readonly number[];
}

/** A room without a window (also suitable-variant.ts, stage 9, part 6). */
export const NO_WINDOW = /no\s*window|without\s*window|без\s*окна/iu;
/** A room for a party of four or more. */
export const FAMILY_ROOM =
  /family|two[\s-]*bed|2[\s-]*bed|three[\s-]*bed|3[\s-]*bed|connect|suite|villa/iu;
/** Room only: no meal. */
export const ROOM_ONLY = /^\s*RO\b|room\s*only|без\s*питания/iu;
/** A meal costs this much more than the cheapest offer at most: room only is put back then. */
const MEAL_NEAR = 1.1;
/** A party this large gets a family room in its list. */
export const FAMILY_PARTY = 4;
/** A list this long keeps the place of a package on a block once the agency's hotels take theirs. */
const BLOCK_KEPT_FROM = 5;

/**
 * Why an offer goes to the end of the AI's list (stage 9, part 3; stage 10, part 1): the agency
 * advises its hotel last, a room without a window, room only while a meal costs at most 10 % more
 * than the cheapest offer and the customer named none, stars below those asked.
 */
export const PUT_BACK_REASONS = ['agency_last', 'no_window', 'room_only', 'fewer_stars'] as const;
export type PutBackReason = (typeof PUT_BACK_REASONS)[number];

/**
 * Why a candidate of the AI's list is in it whatever the model chooses (stage 9, part 7): the
 * cheapest hotel, a hotel the agency advises in its places, the family room of a party of four or
 * more, the variant where each child has a bed of its own.
 */
export const REQUIRED_REASONS = ['cheapest', 'agency_pick', 'family_room', 'child_bed'] as const;
export type RequiredReason = (typeof REQUIRED_REASONS)[number];

/**
 * Why the model's choice of the list is not taken (stage 9, part 7): `unknown` — not a candidate;
 * `repeated` — a candidate twice; `count` — not as many as the places; `required` — a required one
 * left out; `put_back` — one put back chosen while one not put back is left out.
 */
export const CHOICE_REFUSALS = ['unknown', 'repeated', 'count', 'required', 'put_back'] as const;
export type ChoiceRefusal = (typeof CHOICE_REFUSALS)[number];

/** A candidate of the AI's list the model may choose (stage 9, part 7). */
export interface PickedCandidate<T> {
  offer: T;
  /** Why pickOffers lists it: in the code's list, or in the places of the candidates. */
  why: PickReason;
  /** Why it is in any list; null — the model may leave it out. */
  required: RequiredReason | null;
  /** Why it goes to the end: taken only when nothing else is left; null — it does not. */
  putBack: PutBackReason | null;
}

/** The offers a list may have: none of a hotel for adults only when a child of the party is younger. */
function allowedOf<T extends PickCandidate>(
  offers: readonly T[],
  childrenAges: readonly number[] = [],
): T[] {
  const youngest = childrenAges.length === 0 ? null : Math.min(...childrenAges);
  return offers.filter(
    (offer) =>
      youngest === null ||
      offer.adultsFrom === undefined ||
      offer.adultsFrom === null ||
      youngest >= offer.adultsFrom,
  );
}

/**
 * Why an offer of a list of `offers` goes to its end (PUT_BACK_REASONS); null — it does not.
 * `offers` — those the list may have: «a meal costs at most 10 % more» is of the cheapest of them.
 */
export function putBackOf<T extends PickCandidate>(
  offers: readonly T[],
  options: Pick<PickOptions, 'starsAsked' | 'mealAsked'>,
): (offer: T) => PutBackReason | null {
  const cheapest = Math.min(...offers.map((offer) => offer.price));
  const mealNear =
    !options.mealAsked &&
    offers.some((offer) => !ROOM_ONLY.test(offer.meal) && offer.price <= cheapest * MEAL_NEAR);
  const fewestStars = options.starsAsked.length === 0 ? null : Math.min(...options.starsAsked);
  return (offer) => {
    if (offer.agency === 'last') return 'agency_last';
    if (NO_WINDOW.test(offer.room)) return 'no_window';
    if (mealNear && ROOM_ONLY.test(offer.meal)) return 'room_only';
    if (fewestStars !== null && offer.stars !== null && offer.stars < fewestStars) {
      return 'fewer_stars';
    }
    return null;
  };
}

/**
 * The offers of a list of `limit` places, by price (stage 9, part 3; stage 10, part 1). Left out
 * first: a hotel for adults only (`adultsFrom`) when a child of the search is younger. One offer of
 * a hotel — its cheapest room that is not put back; put back to the end (listed only when the list
 * is short otherwise) — a room without a window, room only when the customer named no meal and a
 * meal costs at most 10 % more than the cheapest offer, stars below those asked, a hotel the agency
 * advises last (putBackOf). The places, in this order:
 *
 * 1. the cheapest hotels (two of five places and more, else one);
 * 2. the agency's hotels — those advised first by price, then the others of its list by price —
 *    until its hotels of the list, those of step 1 counted, are `agencyPlaces`, half the list at
 *    most (8 places — 4, 5 — 2, 3 — 1, 1 — none);
 * 3. the cheapest rated hotels (as many as in step 1);
 * 4. a package on a block of seats;
 * 5. the cheapest family room of a party of four or more;
 * 6. the rest by price.
 *
 * The family room (5) keeps its place from steps 1–4; the package on a block (4) keeps its place
 * from steps 1–3 too when the search has hotels of the agency's list for step 2 and the list has
 * BLOCK_KEPT_FROM places at least.
 * Without hotels of the agency's list the places are those of stage 9, part 3. `offers` — in the
 * order of the search (by price); the order breaks ties.
 */
export function pickOffers<T extends PickCandidate>(
  offers: readonly T[],
  options: PickOptions,
): { offer: T; why: PickReason }[] {
  const allowed = allowedOf(offers, options.childrenAges);
  if (allowed.length === 0 || options.limit < 1) return [];
  const byPrice = allowed
    .map((offer, at) => ({ offer, at }))
    .sort((one, other) => one.offer.price - other.offer.price || one.at - other.at)
    .map(({ offer }) => offer);
  const reasonOf = putBackOf(byPrice, options);
  const putBack = (offer: T): boolean => reasonOf(offer) !== null;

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
  const agencyShare = Math.min(
    Math.max(0, options.agencyPlaces ?? 0),
    Math.floor(options.limit / 2),
  );
  const isAdvised = (offer: T) => offer.agency === 'first' || offer.agency === 'listed';
  const advised =
    agencyShare === 0
      ? []
      : [
          ...first.filter((offer) => offer.agency === 'first'),
          ...first.filter((offer) => offer.agency === 'listed'),
        ];
  const blockKept =
    advised.length > 0 && options.limit >= BLOCK_KEPT_FROM
      ? first.find((offer) => offer.block)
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
  // The family room, and the package on a block once the agency's hotels are in, keep their places.
  const before = options.limit - (family === undefined ? 0 : 1) - (blockKept === undefined ? 0 : 1);
  take(first, share, 'cheapest', before);
  const advisedIn = [...picked.values()].filter(({ offer }) => isAdvised(offer)).length;
  take(advised, agencyShare - advisedIn, 'agency_pick', before);
  take(
    first.filter((offer) => offer.rated),
    share,
    'top_rated',
    before,
  );
  if (blockKept === undefined) {
    take(
      first.filter((offer) => offer.block),
      1,
      'block',
      before,
    );
  } else if (!picked.has(blockKept.hotel)) {
    picked.set(blockKept.hotel, { offer: blockKept, why: 'block' });
  }
  if (family !== undefined && !picked.has(family.hotel)) {
    picked.set(family.hotel, { offer: family, why: 'family_room' });
  }
  take(first, Infinity, 'more', options.limit);
  take(last, Infinity, 'more', options.limit);
  return [...picked.values()].sort((one, other) => one.offer.price - other.offer.price);
}

/**
 * The candidates of the AI's list (stage 9, part 7 — the owner: «код отсеивает, модель выбирает»):
 * `list` — the code's list of `options.limit` places (pickOffers), the list when the model does not
 * choose; `candidates` — the hotels pickOffers lists in `size` places together with those of
 * `list`, one offer of a hotel (that of `list` for its hotels), by price.
 * Required — the places the rules keep whatever the model chooses: the cheapest hotel (the first of
 * `list` picked as cheapest), the agency's hotels of `list` (their places of stage 10, part 1 as
 * they are), the family room of a party of four or more of `list` (whatever `list` has it for), and for a party with a child the
 * cheapest candidate not put back where each child has a bed of its own, unless a required one has
 * it already.
 */
export function pickCandidates<T extends PickCandidate>(
  offers: readonly T[],
  options: PickOptions,
  size: number,
): { list: { offer: T; why: PickReason }[]; candidates: PickedCandidate<T>[] } {
  const list = pickOffers(offers, options);
  if (list.length === 0) return { list, candidates: [] };
  const wide = pickOffers(offers, { ...options, limit: Math.max(size, options.limit) });
  const byHotel = new Map<string, { offer: T; why: PickReason }>();
  for (const one of wide) byHotel.set(one.offer.hotel, one);
  for (const one of list) byHotel.set(one.offer.hotel, one);
  const reasonOf = putBackOf(allowedOf(offers, options.childrenAges), options);
  const all = [...byHotel.values()].sort((one, other) => one.offer.price - other.offer.price);
  const required = new Map<string, RequiredReason>();
  // The first picked as cheapest; when every hotel is put back, none is — the cheapest of the list.
  const cheapest = list.find(({ why }) => why === 'cheapest') ?? list[0];
  if (cheapest !== undefined) required.set(cheapest.offer.id, 'cheapest');
  for (const { offer, why } of list) {
    if ((why === 'agency_pick' || why === 'family_room') && !required.has(offer.id)) {
      required.set(offer.id, why);
    }
  }
  // The family room of a party of four or more stays whatever the list has it for (top_rated, block).
  if (
    options.party >= FAMILY_PARTY &&
    !list.some(({ offer }) => required.has(offer.id) && FAMILY_ROOM.test(offer.room))
  ) {
    const roomy = list.find(
      ({ offer }) => FAMILY_ROOM.test(offer.room) && reasonOf(offer) === null,
    );
    if (roomy !== undefined) required.set(roomy.offer.id, 'family_room');
  }
  const children = (options.childrenAges ?? []).length > 0;
  const bedKept = all.some(({ offer }) => required.has(offer.id) && offer.childBed === 'yes');
  if (children && !bedKept) {
    const bed = all.find(({ offer }) => offer.childBed === 'yes' && reasonOf(offer) === null);
    if (bed !== undefined) required.set(bed.offer.id, 'child_bed');
  }
  return {
    list,
    candidates: all.map(({ offer, why }) => ({
      offer,
      why,
      required: required.get(offer.id) ?? null,
      putBack: reasonOf(offer),
    })),
  };
}

/**
 * Why the model's choice — the ids it chose (undefined: a label of no candidate) — cannot be the
 * list of `places` places (CHOICE_REFUSALS); null — it can.
 */
export function refuseChoice(
  chosen: readonly (string | undefined)[],
  candidates: readonly { offer: { id: string }; required: unknown; putBack: unknown }[],
  places: number,
): ChoiceRefusal | null {
  const ids = new Set(candidates.map((one) => one.offer.id));
  if (chosen.some((id) => id === undefined || !ids.has(id))) return 'unknown';
  if (new Set(chosen).size !== chosen.length) return 'repeated';
  if (chosen.length !== places) return 'count';
  const taken = new Set(chosen);
  if (candidates.some((one) => one.required !== null && !taken.has(one.offer.id))) {
    return 'required';
  }
  const leftOut = candidates.some((one) => one.putBack === null && !taken.has(one.offer.id));
  const putBackIn = candidates.some((one) => one.putBack !== null && taken.has(one.offer.id));
  return leftOut && putBackIn ? 'put_back' : null;
}
