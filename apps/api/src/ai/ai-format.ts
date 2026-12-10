import type { OfferSummary } from '@amin/contracts';
import type { FlightKind } from '../search/flight-kind.js';
import { childBedOf, OWN_BED_FROM_AGE } from '../search/suitable-variant.js';
import { offerLabel } from './conversation-offers.js';
import { withoutSupplierWords } from './supplier-words.js';

/**
 * How the children of a room sleep, for the model and the list (stage 10, part 42 — «у ребёнка доп
 * кровать есть?» was told «уточнит менеджер» three times of `2Adult+1chd(6-11.99)sharing`): `own` —
 * each child of `ownBedFrom` and older has a bed of its own by the placement (childBedOf), `shared`
 * — not (`sharing`, `No EXB`, `NO E-BED`), `unknown` — the placement does not tell; null — no child
 * needs one (none, infants only; one adult and a child — the two places of a room for two).
 */
export function childBedForAi(
  placement: string | null | undefined,
  adults: number,
  childrenAges: readonly number[],
  ownBedFrom: number = OWN_BED_FROM_AGE,
): 'own' | 'shared' | 'unknown' | null {
  if (!childrenAges.some((age) => age >= ownBedFrom) || adults + childrenAges.length <= 2) {
    return null;
  }
  const bed = childBedOf(placement, childrenAges, ownBedFrom);
  return bed === 'yes' ? 'own' : bed === 'no' ? 'shared' : 'unknown';
}

/*
 * How the AI's tools write what the model reads. Prices come written out, ready to be said: the
 * model never counts or converts a price (spec, section 7 «Правила»: the conversion to som is the
 * backend's). Since stage 6, part 5d, a price comes rounded to a whole unit of its currency (the
 * owner, 2026-10-28: «2 231,75 USD» is not for a customer; the exact sum stays in the offer and the
 * lead, and a manager confirms it) — and nothing of a supplier's flags reaches the customer: the
 * availability as a note in words. Since part 5g the supplier's words of a hotel, a room, a
 * placement and a meal stay its own, only its capitals in normal case (supplierCase): the model
 * names them as the customer's list writes them (offer-list.ts).
 */

/** 1234567 → `1 234 567`. */
function groupDigits(whole: number): string {
  return String(whole).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
}

/** A price in its currency, rounded to a whole unit: `1 234 USD` (1 234,50 → `1 235 USD`). */
export function formatMoney(amount: number, currency: string): string {
  return `${groupDigits(Math.round(amount))} ${currency}`;
}

/** The som price for reference, rounded to a som: `≈ 107 975 сом`; null without one. */
export function formatKgs(priceKgs: number | null): string | null {
  return priceKgs === null ? null : `≈ ${groupDigits(Math.round(priceKgs))} сом`;
}

/** The hotel of an offer is on request (stage 10, part 17): what the model and the list say. */
export const HOTEL_ON_REQUEST = 'отель под запрос - менеджер подтвердит';

/** What the model is told of few seats on a flight, after the flight (flightSeatsNote). */
export const SEATS_FEW = 'мест мало - если вариант нравится, стоит бронировать быстрее';

/**
 * The rooms of the hotel of an offer in words for the model (stage 6, part 5d: the supplier's
 * flags are not for a customer; stage 10, part 47 — the dialogue of 01.12.2026: «по этому отелю
 * мест мало» was said of few seats on the flight there, the one line `availability` had the hotel
 * and both flights): `yes` — «есть» (the model says it when asked), few, on request
 * (HOTEL_ON_REQUEST, stage 10, part 17: a part of the stay on request is the whole — hotelAvailabilityOf),
 * none; null — not known.
 */
export function hotelPlacesNote(hotel: OfferSummary['hotelAvailability']): string | null {
  switch (hotel) {
    case 'yes':
      return 'есть';
    case 'few':
      return 'в отеле номеров мало';
    case 'request':
      return HOTEL_ON_REQUEST;
    case 'no':
      return 'в отеле номеров нет - этот вариант не предлагай';
    default:
      return null;
  }
}

/**
 * The seats of the flights of an offer in words for the model (stage 10, part 47), with the flight
 * they are of: none on one — «на рейсе обратно мест нет - …»; few — «на рейсе туда мест мало - …»
 * (both — «на рейсах туда и обратно»); seats on both — «есть»; a flight on request or not known says
 * nothing (a manager checks at the booking), as before.
 */
export function flightSeatsNote(
  there: OfferSummary['flightThere'],
  back: OfferSummary['flightBack'],
): string | null {
  const on = (flag: OfferSummary['flightThere']): string | null => {
    const legs = [there === flag ? 'туда' : null, back === flag ? 'обратно' : null].filter(
      (leg) => leg !== null,
    );
    if (legs.length === 0) return null;
    return legs.length === 2 ? 'на рейсах туда и обратно' : `на рейсе ${legs[0]!}`;
  };
  const none = on('no');
  if (none !== null) return `${none} мест нет - этот вариант не предлагай`;
  const few = on('few');
  if (few !== null) return `${few} ${SEATS_FEW}`;
  return there === 'yes' && back === 'yes' ? 'есть' : null;
}

/**
 * The codes of the suppliers that stay in capitals in a text of capitals (supplierCase): the meals,
 * the placements, the views, the kinds of rooms — «DBL+EXB», «2 ADL + 1 CHD», «STD», «BB».
 */
const KEEP_CAPS: ReadonlySet<string> = new Set([
  'AI',
  'BB',
  'FB',
  'HB',
  'OB',
  'RO',
  'SC',
  'UAI',
  'ADL',
  'CHD',
  'INF',
  'ADT',
  'DBL',
  'SGL',
  'SNGL',
  'TWN',
  'TRPL',
  'TPL',
  'QDPL',
  'QUAD',
  'EXB',
  'STD',
  'ROH',
  'BV',
  'CV',
  'DV',
  'GV',
  'LV',
  'MV',
  'OV',
  'PV',
  'SV',
  'VIP',
  'SPA',
]);

/**
 * A text of a supplier in the case a customer reads (stage 6, part 5g; the owner: «как пишет
 * поставщик, только капс — к обычному регистру»): a text all in capitals gets each word with a
 * capital first — «SUN SEA SAND PATONG PHUKET» → «Sun Sea Sand Patong Phuket», «TWIN ROOM NO VIEW»
 * → «Twin Room No View» — but the codes of KEEP_CAPS and Roman numerals («DBL+EXB», «STD 2+1»,
 * «RESORT II»); a text with lower-case letters stays as it is («Deluxe Twin bed Room»).
 */
export function supplierCase(text: string): string {
  if (!/\p{Lu}/u.test(text) || /\p{Ll}/u.test(text)) return text;
  return text.replace(/\p{L}+/gu, (word) =>
    KEEP_CAPS.has(word) || /^[IVX]+$/u.test(word)
      ? word
      : `${word.charAt(0)}${word.slice(1).toLowerCase()}`,
  );
}

/** The marks of the stars a supplier writes at the end of a name («Hotel*», «Hotel 4*», «Hotel,»). */
const NAME_TAIL = /(?:\s*\d\s*\*+\+?|[\s,.*/]+)+$/u;
/** A former name in brackets: «(ex Marina Spa Hotel Sanya)», «(Ex.Sanya Yuanye Hotel)». */
const FORMER_NAME = /\s*\(\s*(?:ex|бывш\p{L}*)[\s.:-]+([^()]*)\)/giu;

/**
 * The name of a hotel as the customer reads it (stage 6, part 5h; the owner's test of 2026-11-02):
 * the supplier's name without its marks — the former name in brackets, the stars inside or at the
 * end («Roulette 4* Phu Quoc»), «//», a comma before a dash («TH Luxury Phu Quoc, - branch 2» →
 * «TH Luxury Phu Quoc - branch 2»), the article in brackets at the end first («FRUTTA BOUTIQUE
 * HOTEL (THE)» → «The Frutta Boutique Hotel») — in the case of supplierCase, on one line.
 */
export function hotelNameForAi(name: string): string {
  const text = plain(name, 200)
    .replace(FORMER_NAME, ' ')
    .replace(/^(.*?)\s*\(\s*(the)\s*\)$/iu, '$2 $1')
    .replace(/\s\d\s*\*+\+?(?=\s)/gu, ' ')
    .replace(/\s*\/{2,}\s*/gu, ' ')
    .replace(/\s*,\s*-\s*/gu, ' - ')
    .replace(NAME_TAIL, '')
    .replace(/\s{2,}/gu, ' ')
    .trim();
  return supplierCase(plain(text === '' ? name : text));
}

/** The former names of a hotel its supplier writes in brackets («(ex Marina Spa Hotel Sanya)»). */
export function formerHotelNames(name: string): string[] {
  return [...plain(name, 200).matchAll(FORMER_NAME)]
    .map((match) => match[1]!.trim())
    .filter((former) => former !== '');
}

/**
 * A room's name as the model and the customer read it: the supplier's words (supplierCase), on one
 * line, without its service words (stage 10, part 93: «Except Moldova Market», «B Block»).
 */
export function roomForAi(room: string): string {
  return supplierCase(withoutSupplierWords(plain(room)));
}

/** The placement of an offer (`offers.raw.placement`, SAMO `htPlace`: «DBL+EXB»); null without one. */
export function placementForAi(placement: string | null | undefined): string | null {
  if (placement === null || placement === undefined) return null;
  const line = supplierCase(plain(placement, 60));
  return line === '' ? null : line;
}

/** An offer as the model sees it: its place in its list, never its id, supplier or a link. */
export interface OfferView {
  offer: string;
  hotel: string;
  stars: number | null;
  category: string | null;
  resort: string;
  room: string;
  /** The placement, as the supplier writes it (stage 6, part 5g); null — not said. */
  placement: string | null;
  meal: string;
  check_in: string;
  nights: number;
  adults: number;
  children_ages: number[];
  price: string;
  price_kgs: string | null;
  /** The rooms of the hotel, in words (hotelPlacesNote, stage 10, part 47); null — not known. */
  hotel_places: string | null;
  /** The seats of the flights, in words (flightSeatsNote); null — nothing to say. */
  flight_seats: string | null;
  /** The kind of the flight (offerFlightKind, stage 10, part 47); none — not known. */
  flight_kind?: FlightKind;
}

/** A supplier's text on one line, at most `max` characters: what the model reads of a supplier. */
export function plain(text: string, max = 100): string {
  const line = text.replace(/[\s\p{Cc}]+/gu, ' ').trim();
  return line.length > max ? `${line.slice(0, max)}…` : line;
}

/**
 * What of an offer the model reads, under its place `index` in its list (`№3`), with its placement
 * (`offers.raw.placement`). No link (stage 6, part 5g): the customer's list carries the link of
 * each hotel, `get_offer_details` the one link of the hotel asked about.
 */
export function offerView(
  offer: OfferSummary,
  index: number,
  placement: string | null = null,
  flightKind: FlightKind | null = null,
): OfferView {
  return {
    offer: offerLabel(index),
    hotel: hotelNameForAi(offer.hotel),
    stars: offer.stars,
    category: offer.category === null ? null : plain(offer.category, 40),
    resort: supplierCase(plain(offer.resort)),
    room: roomForAi(offer.room),
    placement: placementForAi(placement),
    meal: supplierCase(plain(offer.meal, 40)),
    check_in: offer.checkIn,
    nights: offer.nights,
    adults: offer.adults,
    children_ages: offer.childrenAges,
    price: formatMoney(offer.price, offer.currency),
    price_kgs: formatKgs(offer.priceKgs),
    hotel_places: hotelPlacesNote(offer.hotelAvailability),
    flight_seats: flightSeatsNote(offer.flightThere, offer.flightBack),
    ...(flightKind === null ? {} : { flight_kind: flightKind }),
  };
}

/**
 * One line of an offer for the turn's message: `№3 — Kompas Four 4*, Кемер, вылет …, 7 ноч.,
 * Standard / DBL+EXB, AI, 700 USD`. With the room (stage 6, part 5e) and its placement (part 5g):
 * in a list of the variants of one hotel the rooms and the placements tell the numbers apart.
 */
export function offerLine(
  offer: OfferSummary,
  index: number,
  placement: string | null = null,
): string {
  const stars = offer.stars === null ? '' : ` ${offer.stars}*`;
  const kgs = formatKgs(offer.priceKgs);
  const placed = placementForAi(placement);
  const room = `${plain(roomForAi(offer.room), 30)}${placed === null ? '' : ` / ${plain(placed, 30)}`}`;
  return `${offerLabel(index)} — ${supplierCase(plain(offer.hotel))}${stars}, ${plain(offer.resort)}, вылет ${offer.checkIn}, ${offer.nights} ноч., ${room}, ${plain(offer.meal, 20)}, ${formatMoney(offer.price, offer.currency)}${kgs === null ? '' : ` (${kgs})`}`;
}
