import {
  type ChildBed,
  type ChildPlaces,
  type OfferChoiceMinus,
  type OfferChoiceReason,
  type PartyFit,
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

/*
 * Whether a variant holds the party (stage 10, part 92 — the owner, 2026-12-10: «зачем вообще
 * показывать номера без доп кроватей или те которые не подходят кол-ву гостей … говорить клиенту
 * только подходящие варианты»; his rule: «если двое взрослых и детей тоже двое, то можно
 * рассмотреть просто family room … Либо один ребёнок с родителями будет спать, а второй как-то
 * кровать»). The same reading of a placement as childBedOf, counted: an infant (younger than
 * `search.ownBedFromAge`) needs no place; each adult a place of an adult; of the other children one
 * at most sleeps with the parents, each of the rest has a place of its own (a place of an adult, an
 * extra bed, a bed of a place of a child). A family room, a room of several bedrooms, connecting
 * rooms (by the name) hold the party unless the supplier wrote fewer places — then not known. What
 * the supplier does not tell is `unknown`, never a guess.
 */

/** A room for a family by its name: «Family», «семейный», 2–9 bedrooms, connecting rooms. */
const FAMILY_ROOM =
  /famil|семейн|\b(?:[2-9]|two|three|four|five)[\s-]*(?:bed)?rooms?\b|\b[2-9]\s*-?\s*(?:bdr|br)\b|connect|adjoin|смежн/iu;
/** The most guests of a room as the supplier writes it: `max 3 pax`, `max. 4 persons`. */
const MOST_GUESTS = /max(?:imum)?\.?\s*(\d+)\s*(?:pax|pers|persons?|guests?|people|чел)/iu;
/** The places of a room by its code, a part of a placement between `+` (`DBL`, `TRPL`, `4 PAX`). */
const CODE_PLACES: readonly (readonly [RegExp, number])[] = [
  [/^(?:sgl|sngl|sng|single)$/iu, 1],
  [/^(?:dbl|double|twn|twin)$/iu, 2],
  [/^(?:trpl|tpl|trp|triple)$/iu, 3],
  [/^(?:qdpl|quad|qdr|quadruple)$/iu, 4],
];
/** A part of a placement of places counted: `4 PAX`, `ADL(E-BED)`, `2ADL(BUNK-BED)`, `EX.BED`. */
const COUNTED_PLACES =
  /^(\d+)?\s*(?:pax|adl|adults?|chd|child)\b|^(\d+)?\s*(?:ex\.?\s*bed|e-?bed|exb|extra\s*bed)/iu;

/** A part of a placement that is an extra bed only: `EX.BED`, `1 EXB`. */
const EXTRA_PART = /^\d*\s*(?:ex\.?\s*bed|e-?bed|exb|extra\s*bed)/iu;

/**
 * The places of a placement of codes (`DBL+EX.BED`); null — a part of it is not known, or the room
 * is not named (`EXB`, `1 EXB`: an extra bed of what).
 */
function codePlaces(text: string): number | null {
  let all = 0;
  let room = false;
  for (const part of text.split('+').map((one) => one.trim())) {
    const coded = CODE_PLACES.find(([code]) => code.test(part));
    if (coded !== undefined) {
      all += coded[1];
      room = true;
      continue;
    }
    const counted = COUNTED_PLACES.exec(part);
    if (counted === null) return null;
    // Places of people (`4 PAX`, `ADL(E-BED)`) name the room; an extra bed alone does not.
    if (!EXTRA_PART.test(part)) room = true;
    all += Number(counted[1] ?? counted[2] ?? 1);
  }
  return room ? all : null;
}

/**
 * What a placement says of the places of a party: `adultPlaces` — the places of adults (of the
 * whole room for a placement of codes); `without` — how many children that need a place have none,
 * at least and at most. Null — nothing said.
 */
interface PlacesSaid {
  adultPlaces: number | null;
  without: { min: number; max: number };
}

function placesSaid(
  placement: string | null | undefined,
  adults: number,
  childrenAges: readonly number[],
  ownBedFrom: number,
): PlacesSaid | null {
  const text = placement?.trim() ?? '';
  if (text === '') return null;
  const kids = childrenAges.filter((age) => age >= ownBedFrom).length;
  const infants = childrenAges.length - kids;
  const places = PLACES.exec(text);
  if (places === null) {
    // Everyone on a place of the room (`TRPL`, `DBL+EX.BED`): the children on the places left.
    const all = codePlaces(text);
    if (all === null) return { adultPlaces: null, without: { min: 0, max: kids } };
    const shared = kids - Math.min(kids, Math.max(0, all - adults));
    return { adultPlaces: all, without: { min: shared, max: shared } };
  }
  const adultPlaces = Number(places[1]);
  // Two in the room (`1+1(2-5,99) No EXB`): the child has the second place, as childBedOf reads it.
  if (adultPlaces >= adults && adultPlaces + Number(places[2]) <= 2) {
    return { adultPlaces, without: { min: 0, max: 0 } };
  }
  // The children on the places of adults left, the rest on the places of children.
  const left = kids - Math.min(kids, Math.max(0, adultPlaces - adults));
  const exact = (count: number): PlacesSaid => ({
    adultPlaces,
    without: { min: count, max: count },
  });
  if (left === 0) return exact(0);
  if (ROOM_WITHOUT_EXTRA_BED.test(text) || SHARING.test(text)) return exact(left);
  const extraBeds = ROOM_EXTRA_BEDS.exec(text) ?? CHILD_EXTRA_BEDS.exec(text);
  if (extraBeds !== null) {
    // An infant takes none; how the others sleep is not told (stage 10, part 75).
    const short = Math.max(0, left - extraBedsOf(extraBeds));
    return { adultPlaces, without: { min: 0, max: short } };
  }
  // Kompas: the mark of each place; an infant on a place without a bed first, then on one not marked.
  const children = [...text.matchAll(CHILD_PLACE)];
  const marks = children.map((child) => child[3] ?? '');
  let withoutBed = marks.filter((mark) => PLACE_WITHOUT_BED.test(mark)).length;
  let withBed = marks.filter(
    (mark) => !PLACE_WITHOUT_BED.test(mark) && PLACE_WITH_BED.test(mark),
  ).length;
  let unmarked = childPlacesOf(text, children.length) - withoutBed - withBed;
  let cots = infants;
  for (const take of ['without', 'unmarked', 'with'] as const) {
    const taken =
      take === 'without'
        ? Math.min(cots, withoutBed)
        : take === 'unmarked'
          ? Math.min(cots, unmarked)
          : Math.min(cots, withBed);
    if (take === 'without') withoutBed -= taken;
    else if (take === 'unmarked') unmarked -= taken;
    else withBed -= taken;
    cots -= taken;
  }
  return {
    adultPlaces,
    without: {
      min: Math.max(0, Math.min(left - withBed - unmarked, withoutBed)),
      max: Math.max(0, left - withBed),
    },
  };
}

/**
 * How the party sleeps in a variant, for the words of the list (stage 10, part 92): `adults` — no
 * child needs a place; `own` — each child has one; `one_shared` — one child sleeps with the
 * parents; `maybe_shared` — one may (the supplier does not tell); `shared` — the children without
 * places of their own (asked for); `family` — a family room; `unknown`, `not`.
 */
export type PlacesKind =
  'adults' | 'own' | 'one_shared' | 'maybe_shared' | 'shared' | 'family' | 'unknown' | 'not';

/** Whether a variant holds a party, why (in words for a manager), and the children without a place. */
export interface PartyPlaces {
  fit: PartyFit;
  kind: PlacesKind;
  /** The children that need a place and have none (with the parents): at most, or at least of `not`. */
  shared: number;
  /** A family room, several bedrooms or connecting rooms by the name. */
  family: boolean;
  /** Why, in words for a manager. */
  reason: string;
}

/** How many children may sleep without a place of their own, by what the customer asked. */
const SHARED_ALLOWED: Record<ChildPlaces, number> = {
  default: 1,
  each_own: 0,
  without_ok: Number.POSITIVE_INFINITY,
};

/** «2 детей», «3 детей»: the children counted. */
const childrenWord = (count: number): string => `${count} ${count === 1 ? 'ребёнок' : 'детей'}`;

/**
 * Why a party fits, in words for a manager: `shared` children without a place of their own at most;
 * `exact` — the placement tells it, else it may be fewer.
 */
function fitsReason(
  kids: number,
  shared: number,
  adults: number,
  exact = true,
): [PlacesKind, string] {
  if (kids === 0) return ['adults', `на ${adults} взр.`];
  if (shared === 0) {
    return ['own', kids > 1 ? 'у каждого ребёнка своё место' : 'у ребёнка своё место'];
  }
  if (shared === 1 && !exact) {
    return [
      'maybe_shared',
      kids > 1 ? 'без своего места не больше одного ребёнка' : 'ребёнок может спать с родителями',
    ];
  }
  if (shared === 1) {
    return [
      'one_shared',
      kids > 1
        ? 'один ребёнок спит с родителями, у остальных свои места'
        : 'ребёнок спит с родителями',
    ];
  }
  return ['shared', 'дети без отдельной кровати'];
}

/**
 * Whether `variant` holds `party` (stage 10, part 92): what its placement and the name of its room
 * say, by what the customer asked of the places of the children (`party.places`, the owner's rule
 * by default).
 */
export function partyPlaces(
  variant: Pick<Variant, 'placement' | 'room'>,
  party: VariantParty,
): PartyPlaces {
  const ownBedFrom = party.ownBedFrom ?? OWN_BED_FROM_AGE;
  const allowed = SHARED_ALLOWED[party.places ?? 'default'];
  const { adults } = party;
  const kids = party.childrenAges.filter((age) => age >= ownBedFrom).length;
  const guests = adults + kids;
  const family = FAMILY_ROOM.test(variant.room);
  const most = MOST_GUESTS.exec(`${variant.room} ${variant.placement ?? ''}`);
  const said = placesSaid(variant.placement, adults, party.childrenAges, ownBedFrom);
  const outcome = (
    fit: PartyFit,
    shared: number,
    [kind, reason]: readonly [PlacesKind, string],
  ): PartyPlaces => ({ fit, kind, shared, family, reason });
  // As a room of no family reads.
  const plain = ((): PartyPlaces => {
    if (most !== null && Number(most[1]) < guests) {
      return outcome('not', 0, ['not', `вместимость ${most[1]}, а гостей ${guests}`]);
    }
    if (said?.adultPlaces != null && said.adultPlaces < adults) {
      return outcome('not', 0, [
        'not',
        `мест для взрослых ${said.adultPlaces}, а взрослых ${adults}`,
      ]);
    }
    if (said === null) {
      return kids <= allowed && adults <= 2
        ? outcome(
            'fits',
            kids,
            kids === 0
              ? fitsReason(0, 0, adults)
              : ['maybe_shared', 'размещение не указано: ребёнок может спать с родителями'],
          )
        : outcome('unknown', kids, [
            'unknown',
            kids > 0 ? 'размещение детей не указано' : 'размещение не указано',
          ]);
    }
    const { min, max } = said.without;
    if (max <= allowed) return outcome('fits', max, fitsReason(kids, max, adults, min === max));
    if (min > allowed) {
      return outcome('not', min, [
        'not',
        allowed === 0
          ? `без своего места остаются ${childrenWord(min)}`
          : `без своего места остаются ${childrenWord(min)}: можно только одному`,
      ]);
    }
    return outcome('unknown', max, ['unknown', 'размещение детей не указано']);
  })();
  if (!family || plain.fit === 'fits') return plain;
  // A family room: its places hold the party, unless the supplier wrote fewer places — not known.
  const fewer =
    (most !== null && Number(most[1]) < guests) ||
    (said?.adultPlaces != null && said.adultPlaces < adults) ||
    (said !== null &&
      PLACES.exec(variant.placement ?? '') === null &&
      said.without.min > allowed) ||
    placesOf(variant.placement) < guests;
  return fewer
    ? outcome('unknown', plain.shared, [
        'unknown',
        `семейный номер, но мест меньше, чем гостей ${guests}`,
      ])
    : outcome('fits', 0, ['family', 'семейный номер или несколько спален']);
}

/** The places of a placement `N+M` in all; none — as many as anyone. */
function placesOf(placement: string | null | undefined): number {
  const places = PLACES.exec(placement ?? '');
  return places === null
    ? Number.POSITIVE_INFINITY
    : Number(places[1]) + childPlacesOf(placement ?? '', 0);
}

/** The party of a search: how many adults, and the ages of the children. */
export interface VariantParty {
  adults: number;
  childrenAges: readonly number[];
  /** What the places of the children must be (stage 10, part 92); none — the owner's rule. */
  places?: ChildPlaces;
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
  /**
   * The cheapest variant with a window that may be offered (stage 10, part 92: one that holds the
   * party, or is not known to — never one that does not): the cheaper choice when it is not the
   * chosen.
   */
  cheapest: T;
  /**
   * Whether the chosen holds the party (stage 10, part 92): `not` — no variant of the hotel does,
   * the caller lists none of it.
   */
  places: PartyPlaces;
}

/** The party needs more than the cheapest room: a child (a party without children — as before). */
export function needsStudy(party: VariantParty): boolean {
  return party.childrenAges.length > 0;
}

/** At one price: a variant that holds the party first, then one not known to, then one that does not. */
const FIT_RANK: Record<PartyFit, number> = { fits: 0, unknown: 1, not: 2 };

/**
 * The variant of a hotel that suits `party` best — the cheapest of those that hold it (stage 10,
 * part 92 — the owner, 2026-12-10: «говорить клиенту только подходящие варианты»; partyPlaces, by
 * what the customer asked of the places of the children, `party.places`): of the variants with a
 * window, cheapest first, keep those that hold the party when any does, else those not known to;
 * with any child, a meal (not room only). The cheapest of what is left. None holds the party and
 * none is not known to — the cheapest, `places.fit` `not`: the caller lists nothing of the hotel.
 * At one price a variant that holds the party comes first, then a bed of its own for each child.
 * The owner's choice of 2026-12-08 (stage 10, part 65: «надо выбирать самый дешевый из подходящих
 * номеров») stays; «подходящий» is partyPlaces now — a child of two adults may sleep with them
 * (`2+1(2-5,99) No EXB` holds 2 + a child of 5), two children may not both. A party without
 * children gets the cheapest with a window that holds it, as before; none — no variants.
 */
export function chooseVariant<T extends Variant>(
  variants: readonly T[],
  party: VariantParty,
): VariantChoice<T> | undefined {
  const ownBedFrom = party.ownBedFrom ?? OWN_BED_FROM_AGE;
  const bedNeeded = party.childrenAges.some((age) => age >= ownBedFrom);
  const bedOf = (variant: T): ChildBed =>
    childBedOf(variant.placement, party.childrenAges, ownBedFrom);
  const placed = new Map(variants.map((variant) => [variant, partyPlaces(variant, party)]));
  const fitOf = (variant: T): PartyFit => placed.get(variant)!.fit;
  // Asked for a place of its own for each child: what the owner's rule allows may be told as cheaper.
  const offerable = (variant: T): boolean =>
    fitOf(variant) !== 'not' ||
    (party.places === 'each_own' &&
      partyPlaces(variant, { ...party, places: 'default' }).fit === 'fits');
  // At one price, a bed of its own first: `yes`, then `unknown`, then `no`.
  const bedRank = (variant: T): number => (bedNeeded ? CHILD_BED_RANK[bedOf(variant)] : 0);
  const byPrice = variants
    .map((variant, at) => ({ variant, at }))
    .sort(
      (one, other) =>
        one.variant.price - other.variant.price ||
        FIT_RANK[fitOf(one.variant)] - FIT_RANK[fitOf(other.variant)] ||
        bedRank(one.variant) - bedRank(other.variant) ||
        one.at - other.at,
    )
    .map(({ variant }) => variant);
  const withWindow = byPrice.filter((variant) => !NO_WINDOW.test(variant.room));
  let left = withWindow.length > 0 ? withWindow : byPrice;
  const first = left[0];
  if (first === undefined) return undefined;
  const cheapest = left.find(offerable) ?? first;
  const keep = (fits: (variant: T) => boolean): void => {
    const fitting = left.filter(fits);
    if (fitting.length > 0) left = fitting;
  };
  const children = party.childrenAges.length > 0;
  keep((variant) => fitOf(variant) === 'fits');
  keep((variant) => fitOf(variant) !== 'not');
  if (children) keep((variant) => !ROOM_ONLY.test(variant.meal));
  const chosen = left[0]!;
  const places = placed.get(chosen)!;
  // What the cheapest lacks that the chosen has: the AI tells the cheaper by it (CHEAPER_LACKS).
  const why: OfferChoiceReason[] = [];
  if (chosen !== cheapest) {
    if (
      FIT_RANK[fitOf(cheapest)] > FIT_RANK[places.fit] ||
      (bedOf(cheapest) === 'no' && bedOf(chosen) !== 'no' && bedNeeded)
    ) {
      why.push('child_bed');
    }
    if (children && ROOM_ONLY.test(cheapest.meal) && !ROOM_ONLY.test(chosen.meal)) why.push('meal');
  }
  const childBed = bedNeeded ? bedOf(chosen) : null;
  const minuses: OfferChoiceMinus[] = [];
  if (places.fit !== 'fits' && bedNeeded) minuses.push('child_bed_unknown');
  else if (childBed === 'no') minuses.push('no_child_bed');
  if (children && ROOM_ONLY.test(chosen.meal)) minuses.push('room_only');
  return { chosen, why, childBed, minuses, cheapest, places };
}

/** The flight there is in the deep of the night: every time of it (`listTime`) before 05:00. */
export function nightFlight(
  times: readonly string[] | undefined,
  until: string = NIGHT_FLIGHT_UNTIL,
): boolean {
  return times !== undefined && times.length > 0 && times.every((time) => time < until);
}
