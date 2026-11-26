import {
  type ChildBed,
  type OfferPickReason,
  type PriorityHotelMark,
  SETTINGS,
} from '@amin/contracts';
import type { Direction } from './ai-scope.js';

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
  /**
   * It flies a scheduled flight (stage 10, part 34b: isRegularOffer); none — a charter or not
   * known. The charters are listed first (pickChartersFirst).
   */
  regular?: boolean;
  /** The agency's mark of the hotel (stage 10, part 1); none — not in its list. */
  agency?: PriorityHotelMark | null;
  /** The hotel takes adults only, from this age (the agency's list); none — anyone. */
  adultsFrom?: number | null;
  /**
   * The line of the beach of the hotel (stage 10, part 7: the agency's list): of the agency's hotels
   * of one mark, the closer takes a place first; none or null — not known, after the known ones.
   */
  beachLine?: number | null;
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
  /**
   * A meal costs this share of the cheapest at most and room only goes back
   * (`search.mealNearPercent`: 1.1 of 10 %); none — MEAL_NEAR.
   */
  mealNear?: number;
  /** A party this large gets a family room (`search.familyPartyFrom`); none — FAMILY_PARTY. */
  familyFrom?: number;
  /**
   * The list of three levels of price (stage 10, part 19: the customer named no budget and did not
   * ask for cheaper ones) — pickByLevels; none — the places of stage 9, part 3 and stage 10.
   */
  levels?: boolean;
}

/** A room without a window (also suitable-variant.ts, stage 9, part 6). */
export const NO_WINDOW = /no\s*window|without\s*window|без\s*окна/iu;
/** A room for a party of four or more. */
export const FAMILY_ROOM =
  /family|two[\s-]*bed|2[\s-]*bed|three[\s-]*bed|3[\s-]*bed|connect|suite|villa/iu;
/** Room only: no meal. */
export const ROOM_ONLY = /^\s*RO\b|room\s*only|без\s*питания/iu;
/** A meal costs this much more than the cheapest offer at most: room only is put back then. */
const MEAL_NEAR = (100 + SETTINGS['search.mealNearPercent'].default) / 100;
/** A party this large gets a family room in its list. */
export const FAMILY_PARTY = SETTINGS['search.familyPartyFrom'].default;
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
 * more, the variant where each child has a bed of its own. Stage 10, part 34b: a charter of a list
 * with fewer charters than places (pickCandidatesChartersFirst).
 */
export const REQUIRED_REASONS = [
  'cheapest',
  'agency_pick',
  'family_room',
  'child_bed',
  'charter',
] as const;
export type RequiredReason = (typeof REQUIRED_REASONS)[number];

/**
 * Why the model's choice of the list is not taken (stage 9, part 7): `unknown` — not a candidate;
 * `repeated` — a candidate twice; `count` — not as many as the places; `required` — a required one
 * left out; `put_back` — one put back chosen while one not put back is left out. Stage 10, part
 * 19: `levels` — a level of price of the code's list missing.
 */
export const CHOICE_REFUSALS = [
  'unknown',
  'repeated',
  'count',
  'required',
  'put_back',
  'levels',
] as const;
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
  /** The level of price of a list without a budget (stage 10, part 19); none — no levels. */
  level?: PriceLevel;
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

/** A line of the beach not known comes after every known one (stage 10, part 7). */
const UNKNOWN_LINE = Number.MAX_SAFE_INTEGER;

/**
 * Hotels of the agency of one mark by the line of the beach (stage 10, part 7; the agency's
 * correction 3 — «в первую очередь отели ближе к пляжу»): the closer first, a line not known after
 * the known ones, the order given within a line (by price: the sort is stable). No line known — the
 * order given.
 */
export function byBeachLine<T extends Pick<PickCandidate, 'beachLine'>>(offers: readonly T[]): T[] {
  const rank = (offer: T): number => offer.beachLine ?? UNKNOWN_LINE;
  return [...offers].sort((one, other) => rank(one) - rank(other));
}

/**
 * The levels of price of a list without a budget (stage 10, part 19 — the agency: «в подборке…
 * бюджетные, средний и выше среднего»; the owner, 2026-11-20: «1 бюджетный, 2 средних и 2 выше
 * среднего… если про бюджет не сказано»).
 */
export const PRICE_LEVELS = ['budget', 'middle', 'upper'] as const;
export type PriceLevel = (typeof PRICE_LEVELS)[number];

/**
 * The places of each level in a list of `limit` places (stage 10, part 19): one budget place a five
 * places (one at least), the rest halved between the middle and the upper, the odd one to the middle
 * — 5: 1, 2, 2; 3: 1, 1, 1; 4: 1, 2, 1; 8: 2, 3, 3; 10: 2, 4, 4.
 */
export function levelPlaces(limit: number): Record<PriceLevel, number> {
  if (limit < 1) return { budget: 0, middle: 0, upper: 0 };
  const budget = Math.max(1, Math.round(limit / 5));
  const rest = limit - budget;
  return { budget, middle: Math.ceil(rest / 2), upper: Math.floor(rest / 2) };
}

/**
 * The level of each hotel of `hotels` (one offer a hotel; stage 10, part 19) by thirds of them by
 * price: the cheapest third budget, the next middle, the dearest upper — the hotel at place `at` of
 * `n` is PRICE_LEVELS[⌊3·at / n⌋]; the order given breaks ties. 30 hotels: 10, 10, 10; 6: 2, 2, 2;
 * 8: 3, 3, 2; 4: 2, 1, 1; 2: 1, 1, 0.
 */
export function priceLevelsOf(
  hotels: readonly Pick<PickCandidate, 'hotel' | 'price'>[],
): Map<string, PriceLevel> {
  const sorted = [...hotels].sort((one, other) => one.price - other.price);
  return new Map<string, PriceLevel>(
    sorted.map((one, at) => [one.hotel, PRICE_LEVELS[Math.floor((at * 3) / sorted.length)]!]),
  );
}

/** How many of each level `levels` has (stage 10, part 19); undefined — none has a level. */
export function levelCounts(
  levels: readonly (PriceLevel | undefined)[],
): Partial<Record<PriceLevel, number>> | undefined {
  const counts: Partial<Record<PriceLevel, number>> = {};
  for (const level of levels) if (level !== undefined) counts[level] = (counts[level] ?? 0) + 1;
  return Object.keys(counts).length === 0 ? undefined : counts;
}

/**
 * A list without a budget (stage 10, part 19; the agency's task 3; the owner's decisions of
 * 2026-11-19, point 7, and of 2026-11-20; the final review): the places of each level by
 * levelPlaces, the level of a hotel (`level`, and the level the places count) by priceLevelsOf ONCE
 * over every hotel not put back of the search — of the agency's list and the others alike. In this
 * order:
 *
 * 1. the agency's hotels — every one when they fit in `agencyPlaces` (stage 10, part 2: «если есть
 *    из справочника 5 отелей то давай все 5»), else of each level as levelPlaces(`agencyPlaces`)
 *    gives by thirds AMONG the agency's hotels (only to choose them: their `level` is of the whole
 *    search), a level short — the rest in their order; their order — advised first, then the closer
 *    to the beach (stage 10, part 7), then by price;
 * 2. the family room of a party of four or more (stage 9, part 3), in a place left;
 * 3. of each level, budget, middle, upper, as many as the list lacks of levelPlaces(`limit`) by the
 *    levels of the hotels already in, from the other hotels: of the budget the cheapest, of the
 *    middle and the upper the rated first, then by price; a level the agency's hotels overfill takes
 *    no more, and the places it took go to the levels short in this order;
 * 4. places left — the hotels not put back by price, then those put back.
 *
 * Each listed hotel goes with its level (`level`; a hotel put back has none); the list by price.
 * Why: the agency's — agency_pick, the family room — family_room, a budget place — cheapest, a
 * middle or upper one — top_rated when rated, block when a package on a block, else more.
 */
function pickByLevels<T extends PickCandidate>(
  first: readonly T[],
  last: readonly T[],
  family: T | undefined,
  options: PickOptions,
): { offer: T; why: PickReason; level?: PriceLevel }[] {
  const agencyShare = Math.min(Math.max(0, options.agencyPlaces ?? 0), options.limit);
  const ofAgency = (offer: T): boolean =>
    agencyShare > 0 && (offer.agency === 'first' || offer.agency === 'listed');
  const agency = first.filter(ofAgency);
  const others = first.filter((offer) => !ofAgency(offer));
  // The level of a hotel — of the whole search; the thirds of the agency's own only choose of them.
  const levels = priceLevelsOf(first);
  const agencyLevels = priceLevelsOf(agency);
  // The agency's order: advised first, then the closer to the beach; by price within (stable).
  const mark = (offer: T): number => (offer.agency === 'first' ? 0 : 1);
  const agencyOrder = [...agency].sort(
    (one, other) =>
      mark(one) - mark(other) ||
      (one.beachLine ?? UNKNOWN_LINE) - (other.beachLine ?? UNKNOWN_LINE),
  );
  const picked = new Map<string, { offer: T; why: PickReason; level?: PriceLevel }>();
  const put = (offer: T, why: PickReason): void => {
    const level = levels.get(offer.hotel);
    picked.set(offer.hotel, { offer, why, ...(level === undefined ? {} : { level }) });
  };
  const fill = (from: readonly T[], count: number, why: (offer: T) => PickReason): void => {
    let left = count;
    for (const offer of from) {
      if (left <= 0 || picked.size >= options.limit) return;
      if (picked.has(offer.hotel)) continue;
      put(offer, why(offer));
      left -= 1;
    }
  };
  const ofLevel = (from: readonly T[], level: PriceLevel): T[] =>
    from.filter((offer) => levels.get(offer.hotel) === level);
  // 1. The agency's hotels.
  if (agency.length <= agencyShare) {
    fill(agencyOrder, agencyShare, () => 'agency_pick');
  } else {
    const share = levelPlaces(agencyShare);
    for (const level of PRICE_LEVELS) {
      const inLevel = agencyOrder.filter((offer) => agencyLevels.get(offer.hotel) === level);
      fill(inLevel, share[level], () => 'agency_pick');
    }
    fill(agencyOrder, agencyShare - picked.size, () => 'agency_pick');
  }
  // 2. The family room of a large party.
  if (family !== undefined) fill([family], 1, () => 'family_room');
  // 3. The levels the list lacks, from the other hotels: budget, middle, upper — a level the agency
  // overfills leaves fewer places, the levels short take them in this order.
  const target = levelPlaces(options.limit);
  const has = (level: PriceLevel): number =>
    [...picked.values()].filter((one) => one.level === level).length;
  for (const level of PRICE_LEVELS) {
    const inLevel = ofLevel(others, level);
    const order =
      level === 'budget'
        ? inLevel
        : [...inLevel.filter((offer) => offer.rated), ...inLevel.filter((offer) => !offer.rated)];
    fill(order, target[level] - has(level), (offer) =>
      level === 'budget' ? 'cheapest' : offer.rated ? 'top_rated' : offer.block ? 'block' : 'more',
    );
  }
  // 4. The places left.
  fill([...first, ...last], options.limit, () => 'more');
  return [...picked.values()].sort((one, other) => one.offer.price - other.offer.price);
}

/**
 * Why an offer of a list of `offers` goes to its end (PUT_BACK_REASONS); null — it does not.
 * `offers` — those the list may have: «a meal costs at most 10 % more» is of the cheapest of them.
 */
export function putBackOf<T extends PickCandidate>(
  offers: readonly T[],
  options: Pick<PickOptions, 'starsAsked' | 'mealAsked' | 'mealNear'>,
): (offer: T) => PutBackReason | null {
  const cheapest = Math.min(...offers.map((offer) => offer.price));
  const near = options.mealNear ?? MEAL_NEAR;
  const mealNear =
    !options.mealAsked &&
    offers.some((offer) => !ROOM_ONLY.test(offer.meal) && offer.price <= cheapest * near);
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
 * The offers of a list of `limit` places, by price (stage 9, part 3; stage 10, parts 1 and 2). Left
 * out first: a hotel for adults only (`adultsFrom`) when a child of the search is younger. One offer
 * of a hotel — its cheapest room that is not put back; put back to the end (listed only when the
 * list is short otherwise) — a room without a window, room only when the customer named no meal and
 * a meal costs at most 10 % more than the cheapest offer, stars below those asked, a hotel the
 * agency advises last (putBackOf). The places, in this order:
 *
 * 1. the agency's hotels — those advised first by price, then the others of its list by price, the
 *    closer to the beach first of each (byBeachLine, stage 10, part 7) — in
 *    `agencyPlaces` places at most, every place of the list when there are as many (stage 10, part
 *    2 — the owner: «если есть из справочника 5 отелей то давай все 5»);
 * 2. the cheapest hotels (two of five places and more, else one);
 * 3. the cheapest rated hotels (as many as in step 2);
 * 4. a package on a block of seats;
 * 5. the cheapest family room of a party of four or more;
 * 6. the rest by price.
 *
 * Of the places step 1 leaves, the family room (5) keeps one from steps 2–4, and the package on a
 * block (4) one from steps 2–3 too when the search has hotels of the agency's list for step 1 and
 * the list has BLOCK_KEPT_FROM places at least. Without hotels of the agency's list the places are
 * those of stage 9, part 3. `offers` — in the order of the search (by price); the order breaks ties.
 */
export function pickOffers<T extends PickCandidate>(
  offers: readonly T[],
  options: PickOptions,
): { offer: T; why: PickReason; level?: PriceLevel }[] {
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
    options.party >= (options.familyFrom ?? FAMILY_PARTY)
      ? byPrice.find((offer) => !putBack(offer) && FAMILY_ROOM.test(offer.room))
      : undefined;
  // A list without a budget (stage 10, part 19): three levels of price.
  if (options.levels === true) return pickByLevels(first, last, family, options);
  const agencyShare = Math.min(Math.max(0, options.agencyPlaces ?? 0), options.limit);
  const advised =
    agencyShare === 0
      ? []
      : [
          // Of one mark, the closer to the beach first (stage 10, part 7): no line — by price.
          ...byBeachLine(first.filter((offer) => offer.agency === 'first')),
          ...byBeachLine(first.filter((offer) => offer.agency === 'listed')),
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
  // The agency's hotels first (stage 10, part 2), in as many places as the setting gives them.
  take(advised, agencyShare, 'agency_pick', options.limit);
  // Of the places left, the family room, and the package on a block once the agency's hotels are
  // in, keep one each.
  let left = options.limit - picked.size;
  const familyHeld = family !== undefined && !picked.has(family.hotel) && left > 0;
  if (familyHeld) left -= 1;
  const blockHeld = blockKept !== undefined && !picked.has(blockKept.hotel) && left > 0;
  const before = options.limit - (familyHeld ? 1 : 0) - (blockHeld ? 1 : 0);
  const share = options.limit >= 5 ? 2 : 1;
  take(first, share, 'cheapest', before);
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
  } else if (blockHeld && !picked.has(blockKept.hotel)) {
    picked.set(blockKept.hotel, { offer: blockKept, why: 'block' });
  }
  if (family !== undefined && familyHeld && !picked.has(family.hotel)) {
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
 * `list` picked as cheapest; none in a list of the agency's hotels only, stage 10, part 2), the
 * agency's hotels of `list` (their places of stage 10 as they are), the family room of a party of four or more of `list` (whatever `list` has it for), and for a party with a child the
 * cheapest candidate not put back where each child has a bed of its own, unless a required one has
 * it already.
 */
export function pickCandidates<T extends PickCandidate>(
  offers: readonly T[],
  options: PickOptions,
  size: number,
): {
  list: { offer: T; why: PickReason; level?: PriceLevel }[];
  candidates: PickedCandidate<T>[];
} {
  const list = pickOffers(offers, options);
  if (list.length === 0) return { list, candidates: [] };
  const wide = pickOffers(offers, { ...options, limit: Math.max(size, options.limit) });
  const byHotel = new Map<string, { offer: T; why: PickReason; level?: PriceLevel }>();
  for (const one of wide) byHotel.set(one.offer.hotel, one);
  for (const one of list) byHotel.set(one.offer.hotel, one);
  const reasonOf = putBackOf(allowedOf(offers, options.childrenAges), options);
  const all = [...byHotel.values()].sort((one, other) => one.offer.price - other.offer.price);
  const required = new Map<string, RequiredReason>();
  // The first picked as cheapest; when every hotel is put back, none is — the cheapest of the list
  // that is not the agency's (stage 10, part 2: a list of the agency's hotels only has none). A list
  // of levels (stage 10, part 19, the final review): its budget place — the cheapest hotel of the
  // search not the agency's; the agency's hotels in it — none, not a hotel of another level.
  const cheapest =
    list.find(({ why }) => why === 'cheapest') ??
    list.find(
      ({ why, level }) => why !== 'agency_pick' && (options.levels !== true || level === undefined),
    );
  if (cheapest !== undefined) required.set(cheapest.offer.id, 'cheapest');
  for (const { offer, why } of list) {
    if ((why === 'agency_pick' || why === 'family_room') && !required.has(offer.id)) {
      required.set(offer.id, why);
    }
  }
  // The family room of a party of four or more stays whatever the list has it for (top_rated, block).
  if (
    options.party >= (options.familyFrom ?? FAMILY_PARTY) &&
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
    candidates: all.map(({ offer, why, level }) => ({
      offer,
      why,
      required: required.get(offer.id) ?? null,
      putBack: reasonOf(offer),
      // The level of price of a list without a budget (stage 10, part 19).
      ...(level === undefined ? {} : { level }),
    })),
  };
}

/**
 * The cheapest offer beside a list of the agency's hotels only (stage 10, part 2: they take every
 * place, and the customer hears there are cheaper ones): of a hotel not in the list, one the list
 * could have had (not for adults only when a child is younger, not put back), cheaper than every
 * offer of the list; undefined — the list has a place of another reason, or nothing is cheaper.
 */
export function cheaperBesides<T extends PickCandidate>(
  offers: readonly T[],
  options: Pick<PickOptions, 'starsAsked' | 'mealAsked' | 'childrenAges'>,
  list: readonly { offer: T; why: PickReason }[],
): T | undefined {
  if (list.length === 0 || list.some(({ why }) => why !== 'agency_pick')) return undefined;
  const listed = new Set(list.map(({ offer }) => offer.hotel));
  const least = Math.min(...list.map(({ offer }) => offer.price));
  const allowed = allowedOf(offers, options.childrenAges);
  const reasonOf = putBackOf(allowed, options);
  let cheapest: T | undefined;
  for (const offer of allowed) {
    if (listed.has(offer.hotel) || reasonOf(offer) !== null || offer.price >= least) continue;
    if (cheapest === undefined || offer.price < cheapest.price) cheapest = offer;
  }
  return cheapest;
}

/**
 * The cheapest offer of `offers` a list could have (stage 10, part 3: the price before the holiday
 * of a search over the New Year): not of a hotel for adults only when a child is younger, not put
 * back; undefined — none.
 */
export function cheapestAllowed<T extends PickCandidate>(
  offers: readonly T[],
  options: Pick<PickOptions, 'starsAsked' | 'mealAsked' | 'childrenAges'>,
): T | undefined {
  const allowed = allowedOf(offers, options.childrenAges);
  const reasonOf = putBackOf(allowed, options);
  let cheapest: T | undefined;
  for (const offer of allowed) {
    if (reasonOf(offer) !== null) continue;
    if (cheapest === undefined || offer.price < cheapest.price) cheapest = offer;
  }
  return cheapest;
}

/**
 * The offers a list could have of `offers` (stage 10, part 3: the price «от» and the hotels of a
 * direction the customer is asked to choose): not of a hotel for adults only when a child is
 * younger, not put back — unless nothing else is left (then those put back; none allowed — every
 * offer, so the direction keeps its figures).
 */
export function listableOffers<T extends PickCandidate>(
  offers: readonly T[],
  options: Pick<PickOptions, 'starsAsked' | 'mealAsked' | 'childrenAges'>,
): T[] {
  const allowed = allowedOf(offers, options.childrenAges);
  if (allowed.length === 0) return [...offers];
  const reasonOf = putBackOf(allowed, options);
  const first = allowed.filter((offer) => reasonOf(offer) === null);
  return first.length > 0 ? first : allowed;
}

/**
 * The direction as the customer is asked to choose it (stage 10, part 3): its offers, its hotels
 * and the price «от» of the offers a list could have (listableOffers), not those it never shows.
 */
export function listableDirection<T extends PickCandidate>(
  direction: Direction<T>,
  options: Pick<PickOptions, 'starsAsked' | 'mealAsked' | 'childrenAges'>,
): Direction<T> {
  const offers = listableOffers(direction.offers, options);
  let cheapest = offers[0] ?? direction.cheapest;
  for (const offer of offers) if (offer.price < cheapest.price) cheapest = offer;
  return {
    ...direction,
    offers,
    cheapest,
    hotels: new Set(offers.map((offer) => offer.hotel)).size,
  };
}

/**
 * Why the model's choice — the ids it chose (undefined: a label of no candidate) — cannot be the
 * list of `places` places (CHOICE_REFUSALS); null — it can. Stage 10, part 19: `levels` — a level of
 * price of the code's list (levelCounts) that none of the chosen has, unless the customer's wishes
 * leave the level out (the final review): every candidate of it put back or flying in the deep of
 * the night (`nightFlight`); none — not checked.
 */
export function refuseChoice(
  chosen: readonly (string | undefined)[],
  candidates: readonly {
    offer: { id: string };
    required: unknown;
    putBack: unknown;
    level?: PriceLevel | null;
    /** The flight there is in the deep of the night (`night_flight`, stage 10, part 19). */
    nightFlight?: boolean;
  }[],
  places: number,
  levels?: Readonly<Partial<Record<PriceLevel, number>>>,
): ChoiceRefusal | null {
  const ids = new Set(candidates.map((one) => one.offer.id));
  if (chosen.some((id) => id === undefined || !ids.has(id))) return 'unknown';
  if (new Set(chosen).size !== chosen.length) return 'repeated';
  if (chosen.length !== places) return 'count';
  const taken = new Set(chosen);
  if (candidates.some((one) => one.required !== null && !taken.has(one.offer.id))) {
    return 'required';
  }
  // A list without a budget (stage 10, part 19): each level of the code's list is in the choice —
  // how many of each, the customer's words decide (night flights, the beach).
  if (levels !== undefined) {
    const chosenLevels = new Set(
      candidates.filter((one) => taken.has(one.offer.id)).map((one) => one.level ?? null),
    );
    // A level whose every candidate is put back or of a night flight — the customer's wishes leave it.
    const excused = (level: PriceLevel): boolean =>
      candidates
        .filter((one) => one.level === level)
        .every((one) => one.putBack !== null || one.nightFlight === true);
    const missing = (level: PriceLevel): boolean =>
      (levels[level] ?? 0) > 0 && !chosenLevels.has(level) && !excused(level);
    if (PRICE_LEVELS.some(missing)) return 'levels';
  }
  const leftOut = candidates.some((one) => one.putBack === null && !taken.has(one.offer.id));
  const putBackIn = candidates.some((one) => one.putBack !== null && taken.has(one.offer.id));
  return leftOut && putBackIn ? 'put_back' : null;
}

/**
 * The list with the charters first (stage 10, part 34b — the owner, 2026-11-26: «чартер первым
 * всегда, в том числе когда он дороже регулярного»; «сначала варианты на чартере (среди них отели
 * турфирмы — раньше остальных), регулярные рейсы — только когда чартеров… нет или мест списка
 * больше, чем чартерных вариантов»): pickOffers of the offers not on a scheduled flight (`regular`)
 * in every place — the agency's hotels among them in their places; the places left — pickOffers of
 * the hotels on a scheduled flight, after them. No charter, or no scheduled flight — pickOffers.
 */
export function pickChartersFirst<T extends PickCandidate>(
  offers: readonly T[],
  options: PickOptions,
): { offer: T; why: PickReason; level?: PriceLevel }[] {
  const charters = offers.filter((offer) => offer.regular !== true);
  if (charters.length === 0 || charters.length === offers.length) {
    return pickOffers(offers, options);
  }
  const first = pickOffers(charters, options);
  if (first.length >= options.limit) return first;
  const taken = new Set(first.map(({ offer }) => offer.hotel));
  const rest = pickOffers(
    offers.filter((offer) => offer.regular === true && !taken.has(offer.hotel)),
    { ...options, limit: options.limit - first.length },
  );
  return [...first, ...rest];
}

/**
 * The candidates of the AI's list with the charters first (stage 10, part 34b; pickChartersFirst):
 * as many hotels on a charter as places — the candidates of the charters only; fewer — every one of
 * them stays in the list whatever the model chooses (`charter`, unless required already or put
 * back), the places left are of the hotels on a scheduled flight, their candidates after them. No
 * charter, or no scheduled flight — pickCandidates.
 */
export function pickCandidatesChartersFirst<T extends PickCandidate>(
  offers: readonly T[],
  options: PickOptions,
  size: number,
): {
  list: { offer: T; why: PickReason; level?: PriceLevel }[];
  candidates: PickedCandidate<T>[];
} {
  const charters = offers.filter((offer) => offer.regular !== true);
  if (charters.length === 0 || charters.length === offers.length) {
    return pickCandidates(offers, options, size);
  }
  const first = pickCandidates(charters, options, size);
  if (first.list.length >= options.limit) return first;
  const count = first.list.length;
  const taken = new Set(first.candidates.map(({ offer }) => offer.hotel));
  const rest = pickCandidates(
    offers.filter((offer) => offer.regular === true && !taken.has(offer.hotel)),
    { ...options, limit: options.limit - count },
    Math.max(options.limit, size) - count,
  );
  const charterCandidates = first.candidates.map((one) => ({
    ...one,
    required: one.required ?? (one.putBack === null ? ('charter' as const) : null),
  }));
  // The places the rules of the scheduled flights' share may keep (the final review of part 34): the
  // charters take theirs, a child's bed is kept by a charter already, and no more are required than
  // places are left — else the model's choice is always refused (refuseChoice).
  const bedHeld = charterCandidates.some(
    (one) => one.required !== null && one.offer.childBed === 'yes',
  );
  let places = options.limit - count;
  return {
    list: [...first.list, ...rest.list],
    candidates: [
      ...charterCandidates,
      ...rest.candidates.map((one) => {
        if (one.required === 'child_bed' && bedHeld) return { ...one, required: null };
        if (one.required === null) return one;
        if (places > 0) {
          places -= 1;
          return one;
        }
        return { ...one, required: null };
      }),
    ],
  };
}
