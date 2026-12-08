import {
  type ChildBed,
  type OfferChoiceMinus,
  type OfferChoiceReason,
  SETTINGS,
} from '@amin/contracts';
import { NO_WINDOW, ROOM_ONLY } from './offer-pick.js';

/*
 * The variant of a hotel that suits the party (stage 9, part 6; the owner, 2026-11-17: «на шаге 2
 * нужно брать самый подходящий: если есть 1 ребёнок, если есть 2 ребёнка и т. д. — получать именно
 * подходящие варианты, а не просто самый дешёвый»). The placements are read as the live answers of
 * Kompas and Crystal Bay of 2026-11-17 write them (`test/fixtures/samo/variants`: 50 hotels, 8
 * parties, 794 variants; the table — the reference of SAMO, section 11). Kompas marks the place of
 * each child (`2+2(2-11,99)E-BED(2-11,99)NO E-BED`), Crystal Bay the extra beds of the whole room at
 * the end (`2+1(2-5,99) No EXB`, `… 1 EXB`); a placement without places of children (`TRPL`,
 * `3 PAX`, `DOUBLE+ADL(E-BED)`) puts everyone on a place of an adult. Stage 10, part 42 (the
 * dialogue of 01.12.2026, the Emirates): `2Adult+1chd(6-11.99)sharing`, `2AD+1CHD(6-11.99)Sharing`
 * — the adults with letters, the age with a dot, the child sharing a bed; `4ADL+1 CHD EXB
 * (5-15.99)` — an extra bed of the child before its place. The `childNoBed` flag of a
 * price is not read: the live answers set it for a bunk bed and an extra bed too (`BUNK-BED`,
 * `4+1(2-11,99)E-BED`), and for `ABF` at one hotel of two. What a placement does not tell is
 * `unknown`, never a guess. Stage 10, part 75 (the owner, 2026-12-08, of `2+2(4-11,99)one exb`:
 * «найди в интернете что означает» — EXB is an extra bed, nothing more is written of it): the
 * extra beds of the room may be written in words (`one exb`), and they are counted against as many
 * children as `N+M` names when the ages are written fewer times — one extra bed for two children
 * does not tell how the second sleeps; an infant takes no extra bed (the owner, 2026-12-08).
 */

/**
 * A child this old or older needs a bed of its own. A younger one sleeps in a cot or with its
 * parents: the live answers do not count it (`DBL` for two adults and a child of 1).
 */
export const OWN_BED_FROM_AGE = SETTINGS['search.ownBedFromAge'].default;
/** A flight there before this time is a flight in the deep of the night: hard with children. */
export const NIGHT_FLIGHT_UNTIL = SETTINGS['search.nightFlightUntil'].default.time;

/** At one price: a bed of its own for each child first. */
const CHILD_BED_RANK: Record<ChildBed, number> = { yes: 0, unknown: 1, no: 2 };

/**
 * The adults and the children on places of children at the start of a placement (`2+1`; stage 10,
 * part 42 — `2Adult+1chd`, `4ADL+1 CHD`, `2AD+1CHD`).
 */
const PLACES = /^\s*(\d+)\s*(?:adults?|adl|ad)?\s*\+\s*(\d+)/iu;
/** A place of a child (`(2-11,99)`, `(6-11.99)`) and its mark, up to the next place. */
const CHILD_PLACE = /\((\d+)-(\d+)[,.]\d+\)([^(]*)/gu;
/** The Emirates (stage 10, part 42): the child shares a bed — `(6-11.99)sharing`. */
const SHARING = /\bshar(?:e|ed|ing)\b/iu;
/** The Emirates (stage 10, part 42): the extra beds of the children — `1 CHD EXB`. */
const CHILD_EXTRA_BEDS = /(\d+)\s*chd\s*exb\b/iu;
/** Crystal Bay: no extra bed in the room (`No EXB`). */
const ROOM_WITHOUT_EXTRA_BED = /\bno\s*exb\b/iu;
/**
 * Crystal Bay: the extra beds of the room (`1 EXB`); also in words (stage 10, part 75: `one exb`,
 * `one extra bed`).
 */
const ROOM_EXTRA_BEDS = /(?:(\d+)|\b(one|two|three|four))\s*(?:exb|extra\s*beds?)\b/iu;
/** The numbers of extra beds written in words. */
const BED_NUMBERS: Readonly<Record<string, number>> = { one: 1, two: 2, three: 3, four: 4 };
/**
 * Kompas: a place of a child without a bed of its own — `NO E-BED`, and `ABF` (a breakfast, no bed:
 * in all 19 rooms of the samples that have both, `ABF` is cheaper than `E-BED` of the same room,
 * meal and flight).
 */
const PLACE_WITHOUT_BED = /no\s*e-?bed|\babf\b/iu;
/**
 * A place of a child with a bed — an extra bed, a bunk bed, a sofa bed; the extra bed also as the
 * Emirates and Crystal Bay write it after the place, without a number (`…(6-11.99)exb`: the test
 * chat of 2026-12-02 — «отдельная кровать не указана», though the placement named it).
 */
const PLACE_WITH_BED = /e-?bed|exb|extra\s*bed|bunk|sofa/iu;

/** The extra beds of a match of ROOM_EXTRA_BEDS or CHILD_EXTRA_BEDS: a number, or one in words. */
function extraBedsOf(match: RegExpExecArray): number {
  const word = match[2]?.toLowerCase();
  return word === undefined ? Number(match[1]) : (BED_NUMBERS[word] ?? 0);
}

/**
 * The children on places of children of a placement (stage 10, part 75): a place of each age
 * written (`written`), or as many as `N+M` at its start names when more — `2+2(4-11,99)one exb`:
 * two children, their ages written once for both.
 */
function childPlacesOf(text: string, written: number): number {
  const places = PLACES.exec(text);
  return Math.max(written, places === null ? 0 : Number(places[2]));
}

/**
 * Whether each child of `childrenAges` that needs one has a bed of its own in `placement`: `yes`,
 * `no`, or `unknown` when the placement does not tell. No child needs one — `yes`.
 */
export function childBedOf(
  placement: string | null | undefined,
  childrenAges: readonly number[],
  ownBedFrom = OWN_BED_FROM_AGE,
): ChildBed {
  const infants = childrenAges.filter((age) => age < ownBedFrom).length;
  if (infants === childrenAges.length) return 'yes';
  const text = placement?.trim() ?? '';
  if (text === '') return 'unknown';
  // Two in the room (`1+1(2-5,99) No EXB`): the child has the second place, as in `DBL`.
  const places = PLACES.exec(text);
  if (places !== null && Number(places[1]) + Number(places[2]) <= 2) return 'yes';
  const children = [...text.matchAll(CHILD_PLACE)];
  if (children.length === 0 && SHARING.test(text)) return 'no';
  if (children.length === 0) return 'yes';
  // The extra beds of the whole room are counted against every child on a place of a child, but an
  // infant takes none (the owner, 2026-12-08: it sleeps in a cot).
  const childPlaces = childPlacesOf(text, children.length);
  if (ROOM_WITHOUT_EXTRA_BED.test(text) || SHARING.test(text)) {
    return childPlaces > infants ? 'no' : 'unknown';
  }
  const extraBeds = ROOM_EXTRA_BEDS.exec(text) ?? CHILD_EXTRA_BEDS.exec(text);
  if (extraBeds !== null) {
    return extraBedsOf(extraBeds) >= childPlaces - infants ? 'yes' : 'unknown';
  }
  const marks = children.map((child) => child[3] ?? '');
  const without = marks.filter((mark) => PLACE_WITHOUT_BED.test(mark)).length;
  // A place without a bed may be an infant's: only more of them than infants say no.
  if (without > infants) return 'no';
  if (without === 0 && marks.every((mark) => PLACE_WITH_BED.test(mark))) return 'yes';
  return 'unknown';
}

/**
 * How many children of `childrenAges` that need a bed have none of their own in `placement` (stage
 * 10, part 65, the final review: `3+1(2-8,99)no exb` of children 5 and 8 — one on the third place
 * of an adult, one without a bed): 0 — each has one, or the placement does not tell.
 */
export function childrenWithoutBed(
  placement: string | null | undefined,
  childrenAges: readonly number[],
  ownBedFrom = OWN_BED_FROM_AGE,
): number {
  if (childBedOf(placement, childrenAges, ownBedFrom) !== 'no') return 0;
  const text = placement?.trim() ?? '';
  const needing = childrenAges.filter((age) => age >= ownBedFrom).length;
  const infants = childrenAges.length - needing;
  const children = [...text.matchAll(CHILD_PLACE)];
  // The room without an extra bed, or sharing: each child on a place of a child; Kompas — the
  // places marked without a bed.
  const without =
    children.length === 0
      ? needing
      : ROOM_WITHOUT_EXTRA_BED.test(text) || SHARING.test(text)
        ? childPlacesOf(text, children.length)
        : children.filter((child) => PLACE_WITHOUT_BED.test(child[3] ?? '')).length;
  // An infant takes a place without a bed first.
  return Math.min(needing, Math.max(1, without - infants));
}

/** The party of a search: how many adults, and the ages of the children. */
export interface VariantParty {
  adults: number;
  childrenAges: readonly number[];
  /** A child this old or older needs a bed of its own (`search.ownBedFromAge`); none — OWN_BED_FROM_AGE. */
  ownBedFrom?: number;
  /** A flight there before this time is of the night (`search.nightFlightUntil`); none — NIGHT_FLIGHT_UNTIL. */
  nightUntil?: string;
}

/** A variant as the choice reads it: its room, meal, price (comparable within its hotel) and placement. */
export interface Variant {
  room: string;
  meal: string;
  price: number;
  placement: string | null;
}

/** The variant chosen, why, and the cheapest the choice started from. */
export interface VariantChoice<T extends Variant> {
  chosen: T;
  /** What the cheapest lacks that the chosen has, in the order of the rules; empty — the chosen is the cheapest. */
  why: OfferChoiceReason[];
  /** Whether each child has a bed of its own in the chosen; null — no child needs one. */
  childBed: ChildBed | null;
  /** What of the chosen does not suit the party (its flight is the caller's to tell). */
  minuses: OfferChoiceMinus[];
  /** The cheapest variant with a window: the cheaper choice when it is not the chosen. */
  cheapest: T;
}

/** The party needs more than the cheapest room: a child (a party without children — as before). */
export function needsStudy(party: VariantParty): boolean {
  return party.childrenAges.length > 0;
}

/**
 * The variant of a hotel that suits `party` best — the cheapest of those that suit (the owner,
 * 2026-12-08: «надо выбирать самый дешевый из подходящих номеров»): of the variants with a window,
 * cheapest first, keep — when any of them does — those where each child of 2 and older has a bed of
 * its own (not `no`: `unknown` is not paid more for); with any child, a meal (not room only). The
 * cheapest of what is left. The rule «семейный номер от 2 детей» of 2026-11-17 (a family room,
 * suite or villa kept for two children and more) is cancelled by the owner on 2026-12-08 (stage 10,
 * part 65): a family room the customer asks for — get_hotel_variants. A party without children gets
 * the cheapest with a window, as before; none — no variants. At one price a variant with a bed of
 * its own for each child comes first, then one that does not tell, then one without.
 */
export function chooseVariant<T extends Variant>(
  variants: readonly T[],
  party: VariantParty,
): VariantChoice<T> | undefined {
  const ownBedFrom = party.ownBedFrom ?? OWN_BED_FROM_AGE;
  const bedNeeded = party.childrenAges.some((age) => age >= ownBedFrom);
  const bedOf = (variant: T): ChildBed =>
    childBedOf(variant.placement, party.childrenAges, ownBedFrom);
  // At one price, a bed of its own first: `yes`, then `unknown`, then `no`.
  const bedRank = (variant: T): number => (bedNeeded ? CHILD_BED_RANK[bedOf(variant)] : 0);
  const byPrice = variants
    .map((variant, at) => ({ variant, at }))
    .sort(
      (one, other) =>
        one.variant.price - other.variant.price ||
        bedRank(one.variant) - bedRank(other.variant) ||
        one.at - other.at,
    )
    .map(({ variant }) => variant);
  const withWindow = byPrice.filter((variant) => !NO_WINDOW.test(variant.room));
  let left = withWindow.length > 0 ? withWindow : byPrice;
  const cheapest = left[0];
  if (cheapest === undefined) return undefined;
  const keep = (fits: (variant: T) => boolean): void => {
    const fitting = left.filter(fits);
    if (fitting.length > 0) left = fitting;
  };
  const children = party.childrenAges.length > 0;
  if (bedNeeded) keep((variant) => bedOf(variant) !== 'no');
  if (children) keep((variant) => !ROOM_ONLY.test(variant.meal));
  const chosen = left[0]!;
  // What the cheapest lacks that the chosen has: the AI tells the cheaper by it (CHEAPER_LACKS).
  const why: OfferChoiceReason[] = [];
  if (chosen !== cheapest) {
    if (bedNeeded && bedOf(cheapest) === 'no' && bedOf(chosen) !== 'no') why.push('child_bed');
    if (children && ROOM_ONLY.test(cheapest.meal) && !ROOM_ONLY.test(chosen.meal)) why.push('meal');
  }
  const childBed = bedNeeded ? bedOf(chosen) : null;
  const minuses: OfferChoiceMinus[] = [];
  if (childBed === 'no') minuses.push('no_child_bed');
  if (childBed === 'unknown') minuses.push('child_bed_unknown');
  if (children && ROOM_ONLY.test(chosen.meal)) minuses.push('room_only');
  return { chosen, why, childBed, minuses, cheapest };
}

/** The flight there is in the deep of the night: every time of it (`listTime`) before 05:00. */
export function nightFlight(
  times: readonly string[] | undefined,
  until: string = NIGHT_FLIGHT_UNTIL,
): boolean {
  return times !== undefined && times.length > 0 && times.every((time) => time < until);
}
