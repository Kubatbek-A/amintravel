import {
  type DirectionName,
  type OfferChoice,
  parseDirectionNames,
  parseMealWords,
  SETTINGS,
} from '@amin/contracts';
import type { ReplyList } from '../conversations/reply-list.js';
import type { Channel } from '../db/schema.js';
import { customerPlaceName } from '../search/ai-scope.js';
import { type FlightKind, isRegularOffer, offerFlightKind } from '../search/flight-kind.js';
import { readOfferRaw } from '../search/offer-details.js';
import { addDays } from '../search/search-plan.js';
import { OWN_BED_FROM_AGE } from '../search/suitable-variant.js';
import {
  childBedForAi,
  formatMoney,
  HOTEL_ON_REQUEST,
  hotelNameForAi,
  placementForAi,
  plain,
  roomForAi,
  supplierCase,
} from './ai-format.js';
import { knownAirline } from './airlines.js';
import { offerLabel, type ShownOffer } from './conversation-offers.js';
import { type Excursion, excursionTitle } from './excursions.js';
import type { OfferCharges } from '../search/offer-charges.js';
import { chargedTotal, chargeLines } from './list-charges.js';
import {
  commonIncludes,
  INCLUDED_HEAD,
  type IncludedMore,
  includedPoints,
  includesLine,
} from './list-includes.js';
import {
  chargeText,
  type ChoiceWords,
  type FamilyRoom,
  KY_LIST_WORDS,
  type ListLanguage,
  type ListWords,
  type SeatLegs,
} from './list-words.js';
import { partyKey, perRoom, type RoomPart, roomsOf, sameRoomsOf } from './room-search.js';
import { INSTAGRAM_TEXT_MAX_BYTES } from '../channels/instagram/instagram-text.js';

/*
 * The list of the offers a customer gets (stage 6, part 5g; the owner's corrections of 2026-10-28):
 * written by the code in the agency's own style — the dates, where to and from where, what the
 * price includes, the days and nights, the party, the line of the prices — then each offer: «№1
 * Name 4* (resort)», the meal, the room and the placement as the supplier writes them (its
 * capitals in normal case), the price, one short link of the hotel. The numbers are the places of
 * the offers in the conversation's current list — the very ones the tools and «Сведения хода»
 * read — so the customer's «№2» is the model's. A field the offers differ in (the dates, the
 * nights, the meal) moves from the head of the list to the lines of the offers. Pure functions.
 */

/** What of an offer shown the list reads. */
export type ListedOffer = Pick<
  ShownOffer,
  | 'id'
  | 'index'
  | 'hotelName'
  | 'stars'
  | 'resortName'
  | 'room'
  | 'meal'
  | 'checkIn'
  | 'nights'
  | 'adults'
  | 'childrenAges'
  | 'price'
  | 'currency'
  | 'raw'
> &
  // The places the supplier says (stage 10, part 47): the lines of few seats and few rooms.
  Partial<Pick<ShownOffer, 'hotelAvailability' | 'flightThere' | 'flightBack'>>;

export interface OfferListInput {
  /**
   * The hotels of `search_tours`, the variants of one hotel of `get_hotel_variants`, or the dates
   * of one hotel of `find_hotel_tours` (stage 9, part 1).
   */
  kind: ReplyList['kind'];
  /** The offers of the current list of the conversation. */
  offers: readonly ListedOffer[];
  /**
   * The link of the hotel of each offer, by its id: Booking.com, else the page at Kompas. No rating
   * of the guests is written (stage 10, part 35a — the owner, 2026-11-26: «не надо указывать и
   * говорить про рейтинг на букинге»; the line «⭐ 9,3/10 на Booking.com» of part 5i is gone).
   */
  links: ReadonlyMap<string, string | null>;
  /** Where to, in the head of the list (`Хайнань из Бишкека`); null — not said. */
  place: string | null;
  /** What the list is of (`ReplyList.key`) when not its kind and place: the destination searched. */
  key?: string;
  /** The city of the departure; null — not said. */
  departure: string | null;
  /**
   * The channel the list goes to (stage 9, part 3): Instagram gets the short list in parts
   * (instagramList); none — WhatsApp's.
   */
  channel?: Channel;
  /**
   * The variant of each hotel chosen for a family (stage 9, part 6b), by the id of the offer, as
   * `SearchResults.choices`: the list says under its room why it suits and the cheaper variant
   * of the hotel (choiceLine); none — no line.
   */
  choices?: Readonly<Record<string, OfferChoice>>;
  /**
   * The line of the beach of the hotel of each offer (stage 10, part 7: the agency's list), by the
   * id of the offer: «🏖 1-я линия» or «🏖 2-я линия» under its room (beachLineText); none — none.
   */
  beachLines?: Readonly<Record<string, number>>;
  /**
   * Where the tour of each offer lands, away from the city of its hotel (stage 10, part 17:
   * arrival.ts), by the id of the offer: «прилёт в Шарджу», a line under its room
   * (arrivalLineText); none — none. The head never changes for it.
   */
  arrivals?: Readonly<Record<string, string>>;
  /**
   * The ids of the offers whose hotel is on request (stage 10, part 17): ON_REQUEST_LINE under
   * them; when all of a list of several are, ON_REQUEST_ALL_LINE once after the prices.
   */
  onRequest?: ReadonlySet<string>;
  /**
   * The airline of an offer whose tour names none, by the flights of the list read (stage 10, part
   * 24: flightsAirline), by the id of the offer; none — the tours' only.
   */
  airlines?: Readonly<Record<string, string>>;
  /**
   * What the tour of each offer includes, by its id (stage 10, part 32a: includesWords of the
   * supplier's package read before the list): the same for all — a line of the head, after the
   * airline (stage 10, part 33); else a line under each offer it is known of; none — no line.
   */
  includes?: Readonly<Record<string, readonly string[]>>;
  /**
   * The required extras and the total of each offer, by its id (stage 10, part 41: OfferCharges):
   * the price written is the total, the extras in it a line under it; none — the price of the tour.
   */
  charges?: Readonly<Record<string, OfferCharges>>;
  /**
   * The excursions of the package of each offer, by its id (stage 10, part 47: excursionsOf): the
   * same of every offer — by its name in the block of the head, else a line under each; none —
   * the word «экскурсия» alone, as before.
   */
  excursions?: Readonly<Record<string, readonly Excursion[]>>;
  /** What of the list the settings say (stage 10, part 11); none — their defaults. */
  texts?: ListTexts;
  /**
   * The language of the turn (stage 10, part 37b: ToolContext.language): Kyrgyz — the words of the
   * list in Kyrgyz (KY_LIST_WORDS); none or another — in Russian, as before.
   */
  language?: ListLanguage | null;
}

/** What of the list the settings say (stage 10, part 11). */
export interface ListTexts {
  /** `ai.listPriceLine`: the line of the prices. */
  priceLine: string;
  /** `ai.mealWords`: the words of the meal codes, by the code. */
  meals: ReadonlyMap<string, string>;
  /** `search.ownBedFromAge`: a child this old or older needs a bed of its own. */
  ownBedFrom: number;
  /** `search.directionNames`: the names of the places for the customer. */
  placeNames: readonly DirectionName[];
}

/** The texts of the list from the values of the settings. */
export function listTextsOf(values: {
  priceLine: { line: string };
  mealWords: { words: string };
  ownBedFromAge: number;
  directionNames: { names: string };
}): ListTexts {
  return {
    priceLine: values.priceLine.line,
    meals: new Map(
      parseMealWords(values.mealWords.words).words.map((one) => [one.code, one.words]),
    ),
    ownBedFrom: values.ownBedFromAge,
    placeNames: parseDirectionNames(values.directionNames.names).names,
  };
}

/** The texts of the list by the defaults of the settings: the list of before stage 10, part 11. */
export const DEFAULT_LIST_TEXTS: ListTexts = listTextsOf({
  priceLine: SETTINGS['ai.listPriceLine'].default,
  mealWords: SETTINGS['ai.mealWords'].default,
  ownBedFromAge: SETTINGS['search.ownBedFromAge'].default,
  directionNames: SETTINGS['search.directionNames'].default,
});

/** The most bytes of UTF-8 a part of a list of Instagram has: the channel's 1000, 50 to spare. */
export const INSTAGRAM_LIST_PART_MAX_BYTES = INSTAGRAM_TEXT_MAX_BYTES - 50;
/** The most parts a list of hotels of Instagram goes in: more ran into its limit (code 4). */
export const INSTAGRAM_LIST_MAX_PARTS = 3;
/**
 * The question a list of hotels of Instagram ends with, a line of its own (stage 10, part 32b: the
 * draft of the task of 25.11): the model asks no question of the choice of its own (LIST_ASKS).
 */
export const INSTAGRAM_LIST_QUESTION = 'Какой вариант рассказать подробнее?';
/** The marks of the lines of a block of a hotel of Instagram (stage 10, part 32b: the draft). */
const PLACE_MARK = '📍';
const DATE_MARK = '📅';
const MEAL_MARK = '🍽';
const PRICE_MARK = '💰';
const LINK_MARK = '🔗';

/** The line of the prices of every list, in the owner's words: the AI does not repeat it. */
export const PRICE_LINE = DEFAULT_LIST_TEXTS.priceLine;
/** Between the meal and the room on the line of an offer, as the agency writes it. */
const ROOM_GAP = '    ';
/** The meal of the head of a list whose offers have different meals. */
const MEALS_DIFFER = '🍽️ питание - у каждого варианта своё, указано в его строке';

/** The form of a word for `n`: 1 ночь, 2 ночи, 5 ночей (11–14 — the third). */
export function plural(n: number, one: string, few: string, many: string): string {
  const tens = n % 100;
  const units = n % 10;
  if (tens >= 11 && tens <= 14) return many;
  if (units === 1) return one;
  if (units >= 2 && units <= 4) return few;
  return many;
}

/** `2026-12-28` → `28.12.2026`. */
export function dayOf(iso: string): string {
  const [year, month, day] = iso.split('-');
  return `${day}.${month}.${year}`;
}

const capitalize = (text: string): string =>
  `${text.charAt(0).toLocaleUpperCase('ru')}${text.slice(1)}`;

/**
 * A link of a hotel as the customer gets it: `https://` only, without the query and the fragment
 * (the trackers of a shared link of Booking.com, an anchor of a page); null for anything else.
 */
export function customerLink(url: string | null | undefined): string | null {
  if (url === null || url === undefined || !URL.canParse(url)) return null;
  const parsed = new URL(url);
  return parsed.protocol === 'https:' ? `${parsed.origin}${parsed.pathname}` : null;
}

/**
 * The airline of a tour of SAMO (`price.tour`, kept as `offers.raw.tour`): the name in its last
 * brackets after a tag of capitals — «HN: Санья из Алматы (BLOCK: Air Astana)», «AE: Дубай из
 * Бишкека (GDS: Flydubai)», «HN: Санья из Бишкека (BLOCK: SCAT) - раннее заселение» (a note after
 * the brackets: part 5h); stage 10, part 24 (the agency's task 8): the name in its last brackets
 * without a tag when it is a known airline (knownAirline) — «AE: Шарджа из Бишкека (Air Arabia)»;
 * undefined for any other (a resort or a note in brackets is not an airline).
 */
export function airlineOf(tour: string | null | undefined): string | undefined {
  if (tour === null || tour === undefined) return undefined;
  const text = plain(tour, 200);
  // «… а/к Air Astana GDS» (stage 10, part 32a): before the brackets — a note may end the name.
  if (AIRLINE_MARK.test(text)) return airlineAfterMark(text);
  const tagged = new RegExp(
    `\\(\\s*${TAG}\\s*:\\s*([^()]{2,40}?)\\s*\\)(?:\\s*[-–,].*)?$`,
    'u',
  ).exec(text);
  const name = tagged?.[2];
  if (name === undefined) {
    const bare = /\(\s*([^():]{2,40}?)\s*\)(?:\s*[-–,].*)?$/u.exec(text)?.[1];
    return bare === undefined ? undefined : knownAirline(bare);
  }
  if (!/[A-Za-z]/.test(name)) return undefined;
  // «Soft Block: AirAstana» (stage 10, part 47): the tag is the kind, the known name is the airline.
  if (/^(?:[Ss]oft\s+[Bb]lock|[Bb]lock|[Cc]harter|[Rr]egular)$/u.test(tagged![1]!)) {
    const known = knownAirline(name);
    if (known !== undefined) return known;
  }
  // A short name of capitals is the airline's own («SCAT»), not the supplier's capitals.
  return /^[A-Z]{2,5}$/u.test(name) ? name : supplierCase(name);
}

/** The tag before the name in brackets: capitals of the supplier, or the kind of the flight. */
const TAG = '([A-Z]{2,12}|[Ss]oft\\s+[Bb]lock|[Bb]lock|[Cc]harter|[Rr]egular)';
/** «а/к» (авиакомпания) in the name of a tour of Kompas (stage 10, part 32a). */
const AIRLINE_MARK = /(?:^|[\s(])а\s*\/\s*к\s/iu;
/** «а/к X», a note in brackets after it left out. */
const AFTER_MARK = /(?:^|[\s(])а\s*\/\s*к\s+([^(),]+?)\s*(?:[(,].*|\s[-–—]\s.*)?$/iu;
/** The kind of a flight at the end of the name of an airline: «GDS», «block», «Charter», «+1». */
const FLIGHT_KIND_TAIL = /(?:^|\s+)(?:gds|block|regular|charter|soft\s+block|fix|\+\s*\d+)\s*$/iu;
/** The kind of a flight inside the name and what follows it: « block Ст 2», « GDS +1». */
const KIND_AND_NOTE = /\s+(?:gds|block|regular|charter|soft\s+block)(?:\s.*)?$/iu;
/** The note of the seats after the name, without a kind: «Ст 2», «St 3». */
const SEATS_NOTE = /\s+(?:ст|st)\.?\s*\d+.*$/iu;

/**
 * The airline a tour names after «а/к» (stage 10, part 32a: «а/к Air Astana GDS», «а/к Sunday
 * Airlines block», «а/к Air Astana Charter (my seat, business class)»): the name without the kind
 * of the flight at its end and the note in brackets; the known name it is, else as written (a
 * short name of capitals is its own); undefined — no Latin letter in it.
 */
function airlineAfterMark(text: string): string | undefined {
  // A note after the kind of the flight cut with it (stage 10, part 47: «а/к Air Astana block Ст
  // 2» of the dialogue of 01.12.2026 was «Air Astana block Ст 2»).
  let name = (AFTER_MARK.exec(text)?.[1] ?? '')
    .replace(KIND_AND_NOTE, '')
    .replace(SEATS_NOTE, '')
    .trim();
  for (let before = ''; before !== name;) {
    before = name;
    name = name.replace(FLIGHT_KIND_TAIL, '').trim();
  }
  if (name.length < 2 || !/[A-Za-z]/u.test(name)) return undefined;
  return knownAirline(name) ?? (/^[A-Z]{2,5}$/u.test(name) ? name : supplierCase(name));
}

/**
 * The airline of an offer of a list (stage 10, part 24): the one the code decided for it
 * (`OfferListInput.airlines`: the model's, checked, else the flights' — stage 10, part 32a), else
 * of its tour (airlineOf).
 */
function airlineOfOffer(
  input: Pick<OfferListInput, 'airlines'>,
  offer: Pick<ListedOffer, 'id'>,
  tour: string | undefined,
): string | undefined {
  return input.airlines?.[offer.id] ?? airlineOf(tour);
}

/** The class of a flight of SAMO (`freights.econom.class`) in words; undefined for another. */
export function flightClassWords(flightClass: string | null | undefined): string | undefined {
  const code = (flightClass ?? '').trim().toUpperCase();
  if (code.startsWith('ECONOM')) return 'эконом';
  if (code.startsWith('BUSINES')) return 'бизнес';
  if (code.startsWith('COMFORT')) return 'комфорт';
  if (code.startsWith('PREMIUM')) return 'премиум';
  return undefined;
}

/**
 * A meal of the supplier in words (`ai.mealWords`, by its code: `BB` — «питание на базе
 * завтрака»); an unknown one as the supplier writes it.
 */
export function mealWords(
  meal: string,
  meals: ReadonlyMap<string, string> = DEFAULT_LIST_TEXTS.meals,
): string {
  const said = plain(meal, 40);
  const code = said.toUpperCase().replace(/\+/g, '').trim();
  return meals.get(code) ?? `питание ${supplierCase(said)}`;
}

/** A resort of the supplier as the customer reads it: its own name of the setting, else in normal case. */
const resortWords = (resort: string, texts: ListTexts): string =>
  customerPlaceName(texts.placeNames, resort) ?? supplierCase(resort);

/** The party: «2 взрослых, 1 ребёнок (7 лет)», «1 взрослый, 2 ребёнка (до 1 и 4 года)». */
export function partyWords(adults: number, childrenAges: readonly number[]): string {
  const grown = `${adults} ${adults === 1 ? 'взрослый' : 'взрослых'}`;
  if (childrenAges.length === 0) return grown;
  const count = childrenAges.length;
  const ages = childrenAges.map((age) => (age === 0 ? 'до 1' : String(age)));
  const last = childrenAges.at(-1)!;
  const said = ages.length === 1 ? ages[0]! : `${ages.slice(0, -1).join(', ')} и ${ages.at(-1)!}`;
  const unit = last === 0 ? 'года' : plural(last, 'год', 'года', 'лет');
  return `${grown}, ${count} ${plural(count, 'ребёнок', 'ребёнка', 'детей')} (${said} ${unit})`;
}

/**
 * The days and the nights of a tour: «9 дней / 8 ночей»; with fewer nights in the hotel —
 * «(в отеле 7 ночей — перелёт ночной)» (stage 6, part 5d: a night flight, not a mistake).
 */
export function nightsWords(nights: number, hotelNights?: number): string {
  const days = nights + 1;
  const tour = `${days} ${plural(days, 'день', 'дня', 'дней')} / ${nights} ${plural(nights, 'ночь', 'ночи', 'ночей')}`;
  return hotelNights === undefined || hotelNights >= nights
    ? tour
    : `${tour} (в отеле ${hotelNights} ${plural(hotelNights, 'ночь', 'ночи', 'ночей')} - перелёт ночной)`;
}

/** «из Бишкека», «из Алматы», «из Астаны»: the city of the departure after «из». */
export function fromCity(city: string): string {
  const name = capitalize(plain(city, 60));
  if (/[бвгджзклмнпрстфхцчшщ]$/u.test(name)) return `из ${name}а`;
  if (/[гкхжчшщ]а$/u.test(name)) return `из ${name.slice(0, -1)}и`;
  if (/а$/u.test(name)) return `из ${name.slice(0, -1)}ы`;
  return `из ${name}`;
}

/** «Tianze Beach Resort 4* (Санья бэй)»: the name in normal case, the stars, the resort. */
function hotelTitle(offer: ListedOffer, texts: ListTexts): string {
  const stars = offer.stars === null ? '' : ` ${offer.stars}*`;
  const resort = plain(offer.resortName);
  return `${hotelNameForAi(offer.hotelName)}${stars}${resort === '' ? '' : ` (${resortWords(resort, texts)})`}`;
}

/** «BB    Deluxe Twin bed Room / DBL+EXB»: the meal, the room and the placement of the supplier. */
function roomLine(
  offer: Pick<ListedOffer, 'meal' | 'room'>,
  placement: string | undefined,
): string {
  const meal = supplierCase(plain(offer.meal, 40));
  const stay = [roomForAi(offer.room), placementForAi(placement)]
    .filter((part) => part !== null && part !== '')
    .join(' / ');
  return [meal, stay].filter((part) => part !== '').join(ROOM_GAP);
}

/** The mark of a room of a variant of several rooms (stage 10, part 13). */
const ROOM_MARK = '🛏';

/**
 * How the children of a room sleep, in the words of the list (stage 10, part 42: childBedForAi):
 * «у ребёнка своё спальное место», «ребёнок без отдельной кровати»; null — not known, or no child
 * needs a bed.
 */
function bedWords(
  placement: string | null | undefined,
  party: { adults: number; childrenAges: readonly number[] },
  ownBedFrom: number,
  words: ChoiceWords,
): string | null {
  const bed = childBedForAi(placement, party.adults, party.childrenAges, ownBedFrom);
  if (bed === null || bed === 'unknown') return null;
  const each = party.childrenAges.filter((age) => age >= ownBedFrom).length > 1;
  return bed === 'own' ? words.bed(each) : words.shared(each);
}

/**
 * «ребёнок без отдельной кровати» of a variant of one room whose placement the list writes (stage
 * 10, part 42: the owner — «с явной пометкой»; a bed of its own the placement and the line of the
 * choice tell); null — the child has one, or it is not known.
 */
function sharedWords(
  placement: string | null | undefined,
  party: { adults: number; childrenAges: readonly number[] },
  ownBedFrom: number,
  words: ChoiceWords,
): string | null {
  if (childBedForAi(placement, party.adults, party.childrenAges, ownBedFrom) !== 'shared') {
    return null;
  }
  return words.shared(party.childrenAges.filter((age) => age >= ownBedFrom).length > 1);
}

/**
 * «👪 ребёнок без отдельной кровати» under a variant of one room (stage 10, part 42: sharedWords),
 * of rooms alike — of one of them; null — nothing to say.
 */
function bedLine(
  offer: ListedOffer,
  placement: string | undefined,
  alike: AlikeRooms | undefined,
  texts: ListTexts,
  words: ListWords,
): string | null {
  const said = sharedWords(placement, alike?.room ?? offer, texts.ownBedFrom, words.choice);
  return said === null ? null : `${CHOICE_MARK} ${said}`;
}

/**
 * «🛏 2 взрослых: Standard Room, BB — 1 000 USD»: a room of a variant of several rooms; with how
 * the children of the room sleep when the placement tells (stage 10, part 42).
 */
function roomPartLine(part: RoomPart, words: ListWords, ownBedFrom: number): string {
  const stay = [
    roomForAi(part.room),
    supplierCase(plain(part.meal, 40)),
    bedWords(part.placement, part, ownBedFrom, words.choice) ?? '',
  ]
    .filter((one) => one !== '')
    .join(', ');
  return `${ROOM_MARK} ${words.party(part.adults, part.childrenAges)}: ${stay} - ${formatMoney(part.price, part.currency)}`;
}

/** «Всего за 2 номера: 2 100 USD»: the price of a variant of several rooms, the code's sum. */
function roomsTotal(
  count: number,
  offer: Pick<ListedOffer, 'price' | 'currency'>,
  words: ListWords,
): string {
  return words.roomsTotal(count, formatMoney(offer.price, offer.currency));
}

/** «2 взрослых и ребёнка 7 лет»: whom the price of one room of a list of rooms alike is for. */
export function roomForWords(adults: number, childrenAges: readonly number[]): string {
  const grown = `${adults} ${adults === 1 ? 'взрослого' : 'взрослых'}`;
  if (childrenAges.length === 0) return grown;
  const ages = childrenAges.map((age) => (age === 0 ? 'до 1' : String(age)));
  const last = childrenAges.at(-1)!;
  const said = ages.length === 1 ? ages[0]! : `${ages.slice(0, -1).join(', ')} и ${ages.at(-1)!}`;
  const unit = last === 0 ? 'года' : plural(last, 'года', 'лет', 'лет');
  const kids =
    childrenAges.length === 1
      ? `ребёнка ${said} ${unit}`
      : `${childrenAges.length} детей (${said} ${unit})`;
  return `${grown} и ${kids}`;
}

/** The rooms alike of every offer of a list: how many, and the room of the first. */
interface AlikeRooms {
  count: number;
  room: RoomPart;
}

/**
 * A list of rooms alike (stage 10, part 18: the agency's task 2): every offer of the same rooms
 * alike, so the list is of one room — the head says whom its price is for and how many rooms, each
 * offer has the price of a room; undefined — any other list (it is as before).
 */
function alikeRooms(offers: readonly ListedOffer[]): AlikeRooms | undefined {
  const all = offers.map((offer) => sameRoomsOf(offer.raw));
  const first = all[0];
  if (first === undefined) return undefined;
  return all.every(
    (one) =>
      one !== undefined && one.count === first.count && partyKey(one.room) === partyKey(first.room),
  )
    ? first
    : undefined;
}

/** «цена за один номер на 2 взрослых»: the head of a list of rooms alike. */
const alikeWords = (alike: AlikeRooms, words: ListWords): string =>
  words.roomPrice(alike.room.adults, alike.room.childrenAges);

/** «Номеров нужно: 3»: the rooms of a list of rooms alike. */
const roomsNeeded = (alike: AlikeRooms, words: ListWords): string => words.roomsNeeded(alike.count);

/**
 * The price under an offer: of one room in a list of rooms alike, else the offer's — `total`, with
 * its required extras (stage 10, part 41: chargedTotal).
 */
function listPrice(offer: ListedOffer, alike: AlikeRooms | undefined, total: number): string {
  const same = alike === undefined ? undefined : sameRoomsOf(offer.raw);
  return same === undefined
    ? formatMoney(total, offer.currency)
    : formatMoney(perRoom(total, same.count), same.room.currency);
}

/** The dates and nights of an offer: the departure, the return, the nights of the tour and the hotel. */
interface Stay {
  from: string;
  to: string;
  nights: number;
  hotelNights: number | undefined;
}

const stayKey = (stay: Stay): string =>
  `${stay.from}|${stay.to}|${stay.nights}|${stay.hotelNights ?? ''}`;
const datesOf = (stay: Stay): string => `${dayOf(stay.from)}-${dayOf(stay.to)}`;

/**
 * The lines of the head of what every offer includes (stage 10, part 39: the agency's manager,
 * 30.11): «В стоимость входит:» and a point a line (includedPoints: the flight with `flight` — the
 * airline and the class —, the stay, the transfer, the insurance), then `meal` (null — none: the
 * list of Instagram has the meal of each hotel); what all include not known — the airline alone and
 * the meal, as before.
 */
function includedLines(
  allInclude: readonly string[] | undefined,
  flight: string,
  meal: string | null,
  words: ListWords,
  more: IncludedMore = {},
): string[] {
  const meals = meal === null ? [] : [meal];
  if (allInclude === undefined) {
    // The kind of the flight of every variant after the airline (stage 10, part 47).
    const line = [flight, more.kind ?? ''].filter((part) => part !== '').join(', ');
    return [...(line === '' ? [] : [`✈️ ${line}`]), ...meals];
  }
  return [
    words.includedHead,
    ...includedPoints(allInclude, flight, words.included, more),
    ...meals,
  ];
}

/** The same value of every item, or undefined when they differ or one has none. */
function common<T>(values: readonly (T | undefined)[]): T | undefined {
  const [first] = values;
  return first !== undefined && values.every((value) => value === first) ? first : undefined;
}

/**
 * What a list says of the flights of its offers (stage 10, part 47 — the owner, 01.12.2026: the
 * kind «одним словом в строке перелёта»; few seats on the flight of every variant — one line of the
 * head, else under the variant): the kind of each (offerFlightKind), the one of all, both among
 * them (`mixed`: «регулярный рейс» under each scheduled one), the flights with few seats of every
 * offer of a list of several (`fewAll`).
 */
interface FlightsSaid {
  kinds: (FlightKind | undefined)[];
  kind: FlightKind | undefined;
  mixed: boolean;
  fewAll: SeatLegs | undefined;
}

function flightsSaid(offers: readonly ListedOffer[], oneFlight: boolean): FlightsSaid {
  const kinds = offers.map((offer) => offerFlightKind(offer.raw) ?? undefined);
  return {
    kinds,
    kind: common(kinds),
    mixed: new Set(kinds.filter((kind) => kind !== undefined)).size > 1,
    fewAll: offers.length > 1 && oneFlight ? common(offers.map(fewSeatsOf)) : undefined,
  };
}

/**
 * The offers fly one flight (stage 10, part 47, the review): the same day and nights and one
 * airline (`airlines` — of each offer; none named at all is one too).
 */
function oneFlightOf(
  offers: readonly ListedOffer[],
  airlines: readonly (string | undefined)[],
): boolean {
  return (
    new Set(airlines).size <= 1 &&
    new Set(offers.map((offer) => `${offer.checkIn}|${offer.nights}`)).size <= 1
  );
}

/** The flights of an offer with few seats (stage 10, part 47); undefined — none. */
function fewSeatsOf(offer: Pick<ListedOffer, 'flightThere' | 'flightBack'>): SeatLegs | undefined {
  const there = offer.flightThere === 'few';
  const back = offer.flightBack === 'few';
  if (there && back) return 'both';
  return there ? 'there' : back ? 'back' : undefined;
}

/** What the head says of the flight and the excursion of every offer (includedPoints). */
function moreOf(said: FlightsSaid, excursions: ExcursionsSaid, words: ListWords): IncludedMore {
  return {
    ...(said.kind === undefined ? {} : { kind: words.flightKind[said.kind] }),
    ...(excursions.all === undefined ? {} : { excursion: words.excursion(excursions.all) }),
  };
}

/**
 * The flight of an offer of its own line (stage 10, part 47): its airline when the offers differ
 * in it, «регулярный рейс» of a scheduled one in a list of both kinds; '' — neither.
 */
function ownFlight(
  airline: string | undefined,
  said: FlightsSaid,
  at: number,
  words: ListWords,
): string {
  const kind = said.mixed && said.kinds[at] === 'regular' ? words.flightKind.regular : undefined;
  return [airline, kind].filter((part) => part !== undefined).join(', ');
}

/**
 * The lines of the places under an offer of a list of hotels (stage 10, part 47): few seats on
 * its flights, unless the head says it of all, and few rooms in its hotel.
 */
function placesLines(offer: ListedOffer, said: FlightsSaid, words: ListWords): string[] {
  const few = said.fewAll === undefined ? fewSeatsOf(offer) : undefined;
  return [
    ...(few === undefined ? [] : [words.seatsFew(few)]),
    ...(offer.hotelAvailability === 'few' ? [words.hotelFew] : []),
  ];
}

/**
 * The excursions of the offers of a list (stage 10, part 47): the titles of each offer, and the
 * ones of every offer, the same, when the block of the head has the excursion (`all`).
 */
interface ExcursionsSaid {
  of: string[][];
  all: string[] | undefined;
}

function excursionsSaid(
  input: Pick<OfferListInput, 'excursions'>,
  offers: readonly ListedOffer[],
  allInclude: readonly string[] | undefined,
  words: ListWords,
): ExcursionsSaid {
  const of = offers.map((offer) =>
    (input.excursions?.[offer.id] ?? []).map((one) => excursionTitle(one, words.hours)),
  );
  const key = common(of.map((titles) => titles.join('|')));
  const named = allInclude?.includes('экскурсия') === true && key !== undefined && key !== '';
  return { of, all: named ? of[0] : undefined };
}

/** The mark of the line of an excursion (stage 10, part 47), as its point of the block. */
const EXCURSION_MARK = '🗺️';

/** «🗺️ экскурсия: City Tour Pattaya (4 ч)» under an offer whose excursion the head does not name. */
function excursionLines(said: ExcursionsSaid, at: number, words: ListWords): string[] {
  const titles = said.of[at] ?? [];
  return said.all !== undefined || titles.length === 0
    ? []
    : [`${EXCURSION_MARK} ${words.excursion(titles)}`];
}

/**
 * The text of the list: the head, then each offer under its place in the current list (`index`),
 * in the order of the places, a blank line before each. Empty for no offers.
 */
export function offerListText(input: OfferListInput): string {
  const offers = [...input.offers].sort((a, b) => a.index - b.index);
  const first = offers[0];
  if (first === undefined) return '';
  const texts = input.texts ?? DEFAULT_LIST_TEXTS;
  // The words of the list in the language of the turn (stage 10, part 37b).
  const words = listWordsOf(input.language);
  const raws = offers.map((offer) => readOfferRaw(offer.raw));
  if (input.kind === 'hotel_dates') return hotelDatesText(input, offers, raws);
  const stays = offers.map((offer, at): Stay => {
    const checkOut = raws[at]!.checkOut;
    return {
      from: offer.checkIn,
      to:
        checkOut !== undefined && checkOut > offer.checkIn
          ? checkOut
          : addDays(offer.checkIn, offer.nights),
      nights: offer.nights,
      hotelNights: raws[at]!.hotelNights,
    };
  });
  const oneStay = new Set(stays.map(stayKey)).size === 1;
  // The meals of the rooms of a variant of several rooms too (stage 10, part 13).
  const oneMeal =
    new Set(
      offers
        .flatMap((offer) => roomsOf(offer.raw)?.map((part) => part.meal) ?? [offer.meal])
        .map((meal) => supplierCase(plain(meal, 40))),
    ).size === 1;
  const departure = input.departure?.trim() ? words.departure(input.departure) : null;
  // Rooms alike (stage 10, part 18): the list of one room.
  const alike = input.kind === 'hotels' ? alikeRooms(offers) : undefined;

  const lines: string[] = [];
  if (oneStay) {
    lines.push(datesOf(stays[0]!));
  } else {
    const days = stays.map((stay) => stay.from).sort();
    // One date of departure, the nights or the return differing (stage 10, part 39: «Вылет с
    // 09.02.2027 по 09.02.2027»): the date alone.
    lines.push(
      days[0] === days.at(-1)
        ? words.departureOn(dayOf(days[0]!))
        : words.departuresBetween(dayOf(days[0]!), dayOf(days.at(-1)!)),
    );
  }
  if (input.kind === 'variants') {
    lines.push(words.hotelFrom(hotelTitle(first, texts), departure));
    // One hotel: its link once, under its name.
    const link = offers
      .map((offer) => customerLink(input.links.get(offer.id)))
      .find((found) => found !== null);
    if (link !== undefined && link !== null) lines.push(link);
  } else if (input.place?.trim()) {
    lines.push(words.placeFrom(capitalize(plain(input.place, 60)), departure));
  } else if (departure !== null) {
    lines.push(words.fromAlone(departure));
  }
  const airlines = offers.map((offer, at) => airlineOfOffer(input, offer, raws[at]!.tour));
  const airline = common(airlines);
  const flightClass = common(raws.map((raw) => flightClassWords(raw.flightClass)));
  const flight = [airline, flightClass].filter((part) => part !== undefined).join(', ');
  // What every offer includes, the same (stage 10, part 32a): one line of the head, after the
  // airline (stage 10, part 33 — it was under the list); else a line under each offer.
  const allInclude = commonIncludes(
    offers.map((offer) => offer.id),
    input.includes,
  );
  // The kind of the flights, their seats and the excursions of the offers (stage 10, part 47).
  const said = flightsSaid(offers, oneFlightOf(offers, airlines));
  const excursions = excursionsSaid(input, offers, allInclude, words);
  // The airline (and the class) of every offer (stage 10, part 32a): what is included is the
  // supplier's package of each offer, in the head or under its offers — never a setting's text.
  lines.push(
    ...includedLines(
      allInclude,
      flight,
      oneMeal ? `🍽️ ${words.meal(first.meal, texts.meals)}` : words.mealsDiffer,
      words,
      moreOf(said, excursions, words),
    ),
  );
  if (oneStay) lines.push(`📆 ${words.tourNights(stays[0]!.nights, stays[0]!.hotelNights)}`);
  lines.push(
    ...(alike === undefined
      ? [`👫 ${words.party(first.adults, first.childrenAges)}`]
      : [`👫 ${alikeWords(alike, words)}`, roomsNeeded(alike, words)]),
    words.priceLine(texts.priceLine),
  );
  // Every hotel of the list on request (stage 10, part 17): one line here, none under the offers.
  const allOnRequest = allHotelsOnRequest(input, offers);
  if (allOnRequest) lines.push(words.onRequestAll);
  // Few seats on the flight of every offer (stage 10, part 47): one line here, none under them.
  if (said.fewAll !== undefined) lines.push(words.seatsFew(said.fewAll));

  for (const [at, offer] of offers.entries()) {
    const room = roomLine(offer, raws[at]!.placement);
    // The rooms of a variant of several rooms (stage 10, part 13): a line each, and their sum;
    // rooms alike — the room of one, as a list of one room (part 18).
    const parts = input.kind === 'hotels' && alike === undefined ? roomsOf(offer.raw) : undefined;
    lines.push('');
    if (input.kind === 'variants') {
      lines.push(`${offerLabel(offer.index)} ${room}`);
      // The child without a bed of its own in this placement (stage 10, part 42).
      const bed = bedLine(offer, raws[at]!.placement, alike, texts, words);
      if (bed !== null) lines.push(bed);
      // Few seats on its flights and few rooms in its hotel (stage 10, part 47).
      lines.push(...placesLines(offer, said, words));
    } else {
      lines.push(
        `${offerLabel(offer.index)} ${hotelTitle(offer, texts)}`,
        ...(parts === undefined
          ? [room]
          : parts.map((part) => roomPartLine(part, words, texts.ownBedFrom))),
      );
      // Why the variant suits a family, and the cheaper one of the hotel (stage 9, part 6b).
      const choice = input.choices?.[offer.id];
      const told =
        choice === undefined ? null : choiceLine(offer, choice, texts.ownBedFrom, words.choice);
      if (told !== null) lines.push(told);
      // The child without a bed of its own, when no line of the choice says it (stage 10, part 42).
      const bed =
        told === null && parts === undefined
          ? bedLine(offer, raws[at]!.placement, alike, texts, words)
          : null;
      if (bed !== null) lines.push(bed);
      // The first or the second line of the beach (stage 10, part 7).
      const beach = words.beach(input.beachLines?.[offer.id]);
      if (beach !== null) lines.push(beach);
      // Where the tour lands, away from the city of the hotel, and the hotel on request (part 17).
      const arrival = input.arrivals?.[offer.id];
      if (arrival !== undefined) lines.push(arrivalLineText(arrival));
      if (!allOnRequest && input.onRequest?.has(offer.id) === true) lines.push(words.onRequest);
      // Few seats on its flights and few rooms in its hotel (stage 10, part 47).
      lines.push(...placesLines(offer, said, words));
    }
    if (!oneStay) {
      const stay = stays[at]!;
      lines.push(`📅 ${datesOf(stay)}, ${words.tourNights(stay.nights, stay.hotelNights)}`);
    }
    // The time of the flight there, when the data of the tour has it (stage 9, part 3).
    // Not of a scheduled flight (stage 10, part 32a): the supplier's flight is a stand-in.
    const time = isRegularOffer(offer.raw) ? undefined : raws[at]!.departureTimes?.[0];
    if (time !== undefined) lines.push(`🕐 ${words.flightAt(shortDayOf(offer.checkIn), time)}`);
    // The airline of each tour when they differ (part 5i — the owner: «сразу указывал перелёты»).
    const ownAirline = airline === undefined ? airlines[at] : undefined;
    // «регулярный рейс» of a scheduled one in a list of both kinds (stage 10, part 47).
    const flightOf = ownFlight(ownAirline, said, at, words);
    if (flightOf !== '') lines.push(`✈️ ${flightOf}`);
    // What its tour includes, when the offers differ in it (stage 10, part 32a).
    const own = allInclude === undefined ? input.includes?.[offer.id] : undefined;
    if (own !== undefined) lines.push(words.includes(own));
    // Its excursion by name, when the head does not name it (stage 10, part 47).
    lines.push(...excursionLines(excursions, at, words));
    // The price with the required extras, and what they are under it (stage 10, part 41).
    const charges = input.charges?.[offer.id];
    const total = chargedTotal(offer, charges);
    lines.push(
      parts === undefined
        ? listPrice(offer, alike, total)
        : roomsTotal(parts.length, { price: total, currency: offer.currency }, words),
      ...chargeLines(charges, words, alike?.count ?? 1),
    );
    if (input.kind === 'hotels') {
      const link = customerLink(input.links.get(offer.id));
      if (link !== null) lines.push(link);
    }
  }
  return lines.join('\n');
}

/** `2026-01-12` → `12.01`: a date of a list of one hotel, its year in the head. */
const shortDayOf = (iso: string): string => dayOf(iso).slice(0, 5);
/** «вылет 01:40» of an offer whose tour gives the time of the flight there (stage 9, part 3). */
const timeWords = (offer: ListedOffer, words: ListWords): string[] => {
  // Not of a scheduled flight (stage 10, part 32a): the supplier's flight is a stand-in.
  const time = isRegularOffer(offer.raw) ? undefined : readOfferRaw(offer.raw).departureTimes?.[0];
  return time === undefined ? [] : [words.flightTime(time)];
};

/**
 * The list of the dates of one hotel (stage 9, part 1: `find_hotel_tours`): the head — the hotel
 * with its stars and resort, from where, its one link, what the price includes (the meal and the
 * room too, when every offer has the same), the party and the line of the prices — then one line
 * an offer: «№1 12.01 — 7 ночей, AI, Standard — 1 234 USD», the meal and the room left out when the
 * head has them.
 */
function hotelDatesText(
  input: OfferListInput,
  offers: readonly ListedOffer[],
  raws: readonly ReturnType<typeof readOfferRaw>[],
): string {
  const first = offers[0]!;
  const texts = input.texts ?? DEFAULT_LIST_TEXTS;
  const words = listWordsOf(input.language);
  const departure = input.departure?.trim() ? words.departure(input.departure) : null;
  // The rooms of a variant of several rooms (stage 10, part 40: find_hotel_tours with rooms): a
  // line each under its date, their meals among the meals of the list; no room of the head.
  const parts = offers.map((offer) => roomsOf(offer.raw));
  const meals = offers.map((offer) => supplierCase(plain(offer.meal, 40)));
  const rooms = offers.map((offer, at) =>
    parts[at] === undefined ? roomLine({ ...offer, meal: '' }, raws[at]!.placement) : '',
  );
  const oneMeal =
    new Set(
      offers.flatMap(
        (_offer, at) =>
          parts[at]?.map((part) => supplierCase(plain(part.meal, 40))) ?? [meals[at]!],
      ),
    ).size === 1;
  const oneRoom = new Set(rooms).size === 1 && rooms[0] !== '';
  const airlines = offers.map((offer, at) => airlineOfOffer(input, offer, raws[at]!.tour));
  const airline = common(airlines);
  const flightClass = common(raws.map((raw) => flightClassWords(raw.flightClass)));
  const flight = [airline, flightClass].filter((part) => part !== undefined).join(', ');
  const lines: string[] = [words.hotelFrom(hotelTitle(first, texts), departure)];
  const link = offers
    .map((offer) => customerLink(input.links.get(offer.id)))
    .find((found) => found !== null);
  if (link !== undefined && link !== null) lines.push(link);
  // What every date includes, the same: in the head after the airline (stage 10, part 33).
  const allInclude = commonIncludes(
    offers.map((offer) => offer.id),
    input.includes,
  );
  // The kind of the flights, their seats and the excursions of the dates (stage 10, part 47).
  // Every date is a flight of its own: few seats of all of them are said of each date.
  const said = flightsSaid(offers, true);
  const excursions = excursionsSaid(input, offers, allInclude, words);
  // The airline of every date (stage 10, part 32a); what is included — by the supplier's package.
  lines.push(
    ...includedLines(
      allInclude,
      flight,
      oneMeal ? `🍽️ ${words.meal(first.meal, texts.meals)}` : words.mealsDiffer,
      words,
      moreOf(said, excursions, words),
    ),
  );
  if (oneRoom) lines.push(`🛏️ ${rooms[0]!}`);
  lines.push(
    `👫 ${words.party(first.adults, first.childrenAges)}`,
    words.priceLine(texts.priceLine),
    // Few seats on the flight of every date (stage 10, part 47).
    ...(said.fewAll === undefined ? [] : [words.seatsFew(said.fewAll)]),
    '',
  );
  for (const [at, offer] of offers.entries()) {
    // The child without a bed of its own on this date (stage 10, part 42); of rooms — each room.
    const bed =
      parts[at] === undefined
        ? sharedWords(raws[at]!.placement, offer, texts.ownBedFrom, words.choice)
        : null;
    const stay = [
      words.nights(offer.nights),
      ...(oneMeal || parts[at] !== undefined ? [] : [meals[at]!]),
      ...(oneRoom || rooms[at] === '' ? [] : [rooms[at]!]),
      ...(bed === null ? [] : [bed]),
    ].join(', ');
    // The airline of each date when they differ (stage 10, part 24: the agency's task 8).
    const own = airline === undefined ? airlines[at] : undefined;
    // «регулярный рейс» of a scheduled date of both kinds (stage 10, part 47).
    const flightOf = ownFlight(own, said, at, words);
    const when = [
      shortDayOf(offer.checkIn),
      ...timeWords(offer, words),
      ...(flightOf === '' ? [] : [`✈️ ${flightOf}`]),
    ];
    const ofRooms = parts[at];
    // With the required extras, and what they are under it (stage 10, part 41).
    const charges = input.charges?.[offer.id];
    const total = chargedTotal(offer, charges);
    const price =
      ofRooms === undefined
        ? formatMoney(total, offer.currency)
        : roomsTotal(ofRooms.length, { price: total, currency: offer.currency }, words);
    lines.push(`${offerLabel(offer.index)} ${when.join(', ')} - ${stay} - ${price}`);
    lines.push(...chargeLines(charges, words));
    for (const part of ofRooms ?? []) lines.push(roomPartLine(part, words, texts.ownBedFrom));
    // Few seats on its flight and few rooms in the hotel on this date (stage 10, part 47).
    lines.push(...placesLines(offer, said, words));
    // What its tour includes, when the dates differ in it (stage 10, part 32a).
    const included = allInclude === undefined ? input.includes?.[offer.id] : undefined;
    if (included !== undefined) lines.push(words.includes(included));
    // Its excursion by name, when the head does not name it (stage 10, part 47).
    lines.push(...excursionLines(excursions, at, words));
  }
  return lines.join('\n');
}

const bytesOf = (text: string): number => Buffer.byteLength(text, 'utf8');

/** A piece of a list of Instagram a part is cut before (stage 10, part 32b). */
interface ListUnit {
  text: string;
  /** What goes between it and the piece before it in one part: a blank line or a line break. */
  gap: '\n\n' | '\n';
}

/**
 * The pieces in parts of at most INSTAGRAM_LIST_PART_MAX_BYTES each, in order: a part is cut
 * between two pieces only, never inside one (stage 10, part 32b); a piece longer than that goes
 * alone (the gateway cuts it then, as any text).
 */
function packUnits(units: readonly ListUnit[]): string[] {
  const parts: string[] = [];
  let current = '';
  for (const unit of units) {
    const joined = current === '' ? unit.text : `${current}${unit.gap}${unit.text}`;
    if (current === '' || bytesOf(joined) <= INSTAGRAM_LIST_PART_MAX_BYTES) {
      current = joined;
    } else {
      parts.push(current);
      current = unit.text;
    }
  }
  if (current !== '') parts.push(current);
  return parts;
}

/**
 * The blocks in parts (packUnits), a blank line between two blocks of a part, the head with the
 * first block, the tail with the last; null when they take more than INSTAGRAM_LIST_MAX_PARTS parts.
 */
function packParts(blocks: readonly string[]): string[] | null {
  const parts = packUnits(blocks.map((text): ListUnit => ({ text, gap: '\n\n' })));
  return parts.length <= INSTAGRAM_LIST_MAX_PARTS ? parts : null;
}

/**
 * The pieces of a list of the variants or the dates of one hotel (stage 10, part 32b: `splitText`
 * cut it at a line, inside a variant): the head, then each variant from its line «№…» — or a block
 * after a blank line — to the next; the lines under a variant («✅ входит: …», its price) stay
 * with it.
 */
function listUnits(text: string): ListUnit[] {
  const units: ListUnit[] = [];
  let gap: ListUnit['gap'] = '\n';
  for (const line of text.split('\n')) {
    if (line === '') {
      gap = '\n\n';
      continue;
    }
    const last = units.at(-1);
    if (last !== undefined && gap === '\n' && !line.startsWith('№')) {
      last.text = `${last.text}\n${line}`;
    } else {
      units.push({ text: line, gap });
    }
    gap = '\n';
  }
  return units;
}

/**
 * The list of hotels of Instagram (stage 9, part 3; the audit of 2026-11-13: a list of 2 600
 * characters went in six parts, and the channel's limit stopped it at the third): the head — where
 * to, from where, the party, the airline of all and what all include (stage 10, part 33); each
 * hotel a block, a fact a line with its mark
 * (stage 10, part 32b: the draft of the task of 25.11 — «№1 Name 4★», «📍 resort», «📅 date, the
 * time of the flight, nights», «🍽 meal, room», its own airline, the landing, the beach, a family's
 * choice, what it includes, on request, «💰 price», «🔗 link»; no rating since stage 10, part 35a);
 * the last block — the
 * line of the prices and the question alone (INSTAGRAM_LIST_QUESTION). The parts
 * cut between the blocks only; when three parts cannot hold them all, the last places go — the
 * dearest, the list being by price — and `count` says how many are listed. An offer chosen for a
 * family has the line of its choice (choiceLine; stage 9, part 6b): the first hotels keep theirs
 * while three parts hold every hotel they hold without the lines.
 */
function instagramHotels(input: OfferListInput, offers: readonly ListedOffer[]): ReplyList {
  const first = offers[0]!;
  const texts = input.texts ?? DEFAULT_LIST_TEXTS;
  const raws = offers.map((offer) => readOfferRaw(offer.raw));
  const words = listWordsOf(input.language);
  const departure = input.departure?.trim() ? words.departure(input.departure) : null;
  const where = words.placeFrom(
    input.place?.trim() ? capitalize(plain(input.place, 60)) : null,
    departure,
  );
  // Rooms alike (stage 10, part 18): the list of one room.
  const alike = alikeRooms(offers);
  const party =
    alike === undefined
      ? words.party(first.adults, first.childrenAges)
      : `${alikeWords(alike, words)}, ${roomsNeeded(alike, words).toLowerCase()}`;
  const top = [where, party].filter((part) => part !== '').join(', ');
  const airlines = new Map(
    offers.map((offer, at) => [offer.id, airlineOfOffer(input, offer, raws[at]!.tour)]),
  );
  const airline = common([...airlines.values()]);
  const flightClass = common(raws.map((raw) => flightClassWords(raw.flightClass)));
  const flight = [airline, flightClass].filter((part) => part !== undefined).join(', ');
  // What every hotel includes, the same (stage 10, part 32a): in the first block, after the
  // airline (stage 10, part 33 — it was in the last one).
  const allInclude = commonIncludes(
    offers.map((offer) => offer.id),
    input.includes,
  );
  // The airline of every hotel under the head (stage 10, part 32a), then what all include.
  // Stage 10, part 39: the block «В стоимость входит:»; the meal is in the block of each hotel.
  // The kind of the flights, their seats and the excursions of the hotels (stage 10, part 47).
  const said = flightsSaid(offers, oneFlightOf(offers, [...airlines.values()]));
  const excursions = excursionsSaid(input, offers, allInclude, words);
  const head = [
    top,
    ...includedLines(allInclude, flight, null, words, moreOf(said, excursions, words)),
  ].join('\n');
  // Every hotel of the list on request (stage 10, part 17): one line after the prices.
  const allOnRequest = allHotelsOnRequest(input, offers);
  // The last block (stage 10, part 32b): the prices, all on request, few seats on the flight of
  // all (stage 10, part 47) — and the question alone after a blank line.
  const tail = [
    [
      words.priceLine(texts.priceLine),
      ...(allOnRequest ? [words.onRequestAll] : []),
      ...(said.fewAll === undefined ? [] : [words.seatsFew(said.fewAll)]),
    ].join('\n'),
    words.question,
  ].join('\n\n');
  const blockOf = (offer: ListedOffer, withChoice: boolean): string => {
    const stars = offer.stars === null ? '' : ` ${offer.stars}★`;
    const resort = plain(offer.resortName);
    const room = roomForAi(offer.room);
    const link = customerLink(input.links.get(offer.id));
    const choice = withChoice ? input.choices?.[offer.id] : undefined;
    const told =
      choice === undefined ? null : choiceLine(offer, choice, texts.ownBedFrom, words.choice);
    const beach = words.beach(input.beachLines?.[offer.id]);
    const arrival = input.arrivals?.[offer.id];
    // The airline of each hotel when they differ (stage 10, part 24: the agency's task 8).
    const ownAirline = airline === undefined ? airlines.get(offer.id) : undefined;
    // «регулярный рейс» of a scheduled one in a list of both kinds (stage 10, part 47).
    const at = offers.indexOf(offer);
    const flightOf = ownFlight(ownAirline, said, at, words);
    // A variant of several rooms (stage 10, part 13): a short line a room, the meal in it when
    // the rooms differ in it, and the sum.
    const parts = alike === undefined ? roomsOf(offer.raw) : undefined;
    const oneMeal = parts === undefined || new Set(parts.map((part) => part.meal)).size === 1;
    const partLine = (part: RoomPart): string => {
      const stay = [
        ...(oneMeal ? [] : [words.meal(part.meal, texts.meals)]),
        roomForAi(part.room),
      ].filter((one) => one !== '');
      return `${ROOM_MARK} ${words.partyShort(part.adults, part.childrenAges.length)}: ${stay.join(', ')} - ${formatMoney(part.price, part.currency)}`;
    };
    // The meal and the room of the variant (stage 10, part 32b); of several rooms — a line a room.
    const stay = [
      ...(oneMeal ? [words.meal(offer.meal, texts.meals)] : []),
      ...(room === '' || parts !== undefined ? [] : [words.room(room)]),
    ];
    // What its tour includes, when the hotels differ in it (stage 10, part 32a).
    const included = allInclude === undefined ? input.includes?.[offer.id] : undefined;
    // The price with the required extras (stage 10, part 41).
    const charges = input.charges?.[offer.id];
    const total = chargedTotal(offer, charges);
    return [
      `${offerLabel(offer.index)} ${hotelNameForAi(offer.hotelName)}${stars}`,
      ...(resort === '' ? [] : [`${PLACE_MARK} ${resortWords(resort, texts)}`]),
      `${DATE_MARK} ${[
        shortDayOf(offer.checkIn),
        ...timeWords(offer, words),
        words.nights(offer.nights),
      ].join(', ')}`,
      ...(stay.length === 0 ? [] : [`${MEAL_MARK} ${stay.join(', ')}`]),
      ...(parts === undefined ? [] : parts.map(partLine)),
      ...(flightOf === '' ? [] : [`✈️ ${flightOf}`]),
      // Where the tour lands (stage 10, part 17), the beach, a family's choice (stage 9, part 6b).
      ...(arrival === undefined ? [] : [arrivalLineText(arrival)]),
      ...(beach === null ? [] : [beach]),
      ...(told === null ? [] : [told]),
      ...(included === undefined ? [] : [words.includes(included)]),
      // Its excursion by name, when the head does not name it (stage 10, part 47).
      ...excursionLines(excursions, at, words),
      // The hotel on request (stage 10, part 17).
      ...(!allOnRequest && input.onRequest?.has(offer.id) === true ? [words.onRequest] : []),
      // Few seats on its flights and few rooms in its hotel (stage 10, part 47).
      ...placesLines(offer, said, words),
      `${PRICE_MARK} ${parts === undefined ? listPrice(offer, alike, total) : roomsTotal(parts.length, { price: total, currency: offer.currency }, words)}`,
      // What the required extras in the price are (stage 10, part 41).
      ...chargeLines(charges, words, alike?.count ?? 1),
      ...(link === null ? [] : [`${LINK_MARK} ${link}`]),
    ].join('\n');
  };
  const listed = fitHotels(
    head,
    offers.map((offer) => blockOf(offer, false)),
    tail,
  );
  if (input.choices === undefined) return { kind: input.kind, ...listed };
  // The lines of a family's choice where three parts hold them (stage 9, part 6b): the first hotels
  // keep theirs, the last lose them first, and no hotel listed without them goes for them.
  for (let kept = offers.length; kept >= 1; kept -= 1) {
    const fitted = fitHotels(
      head,
      offers.map((offer, at) => blockOf(offer, at < kept)),
      tail,
    );
    if (fitted.count >= listed.count) return { kind: input.kind, ...fitted };
  }
  return { kind: input.kind, ...listed };
}

/**
 * The most of `blocks` (the hotels, by price) three parts of Instagram hold with the head and the
 * tail, in its parts; the first hotel alone in one message when not even it fits.
 */
function fitHotels(
  head: string,
  blocks: readonly string[],
  tail: string,
): { text: string; parts: string[]; count: number } {
  for (let count = blocks.length; count >= 1; count -= 1) {
    const parts = packParts([head, ...blocks.slice(0, count), tail]);
    if (parts !== null || count === 1) {
      const sent = parts ?? [[head, blocks[0]!, tail].join('\n\n')];
      return { text: sent.join('\n\n'), parts: sent, count };
    }
  }
  /* c8 ignore next */
  throw new Error('unreachable');
}

/** The mark of the line of the beach under an offer (stage 10, part 7). */
const BEACH_MARK = '🏖';

/**
 * The line under an offer of a hotel of the first or the second line of the beach (stage 10, part
 * 7: the agency's list; the code writes it, not the model): «🏖 1-я линия»; null — the third and
 * farther, or not known.
 */
export function beachLineText(line: number | undefined): string | null {
  return line === 1 || line === 2 ? `${BEACH_MARK} ${line}-я линия` : null;
}

/** The mark of the line of the city a tour lands in, away from its hotel (stage 10, part 17). */
const ARRIVAL_MARK = '✈️';
/** The line under an offer whose hotel is on request (stage 10, part 17): the code writes it. */
export const ON_REQUEST_LINE = `🏨 ${HOTEL_ON_REQUEST}`;
/** The line of the list whose hotels are all on request (stage 10, part 17). */
export const ON_REQUEST_ALL_LINE = '🏨 отели под запрос - наличие подтвердит менеджер';

/** «✈️ прилёт в Шарджу» (arrivalWords) under an offer (part 17). */
export const arrivalLineText = (words: string): string => `${ARRIVAL_MARK} ${words}`;

/** Every offer of a list of several is on request (stage 10, part 17): one line for the list. */
const allHotelsOnRequest = (
  input: Pick<OfferListInput, 'onRequest'>,
  offers: readonly ListedOffer[],
): boolean => offers.length > 1 && offers.every((offer) => input.onRequest?.has(offer.id) === true);

/** The mark of the line under an offer chosen for a family (stage 9, part 6b). */
const CHOICE_MARK = '👪';
/** What the cheapest variant of the hotel lacks, as the customer reads it after «дешевле». */
const CHEAPER_WORDS: Record<OfferChoice['why'][number], string> = {
  child_bed: 'без отдельной кровати ребёнку',
  family_room: 'в обычном номере',
  meal: 'без питания',
};

/**
 * What a room chosen for a family is, by its supplier's name (stage 9, part 6b): «семейный номер»
 * only of a room named so (the final review of part 6), a villa, a suite (not a junior one),
 * connecting rooms; null — a room of two or three bedrooms or beds, a junior suite: its name in the
 * line tells.
 */
function familyRoomKind(room: string): FamilyRoom | null {
  if (/family|семейн/iu.test(room)) return 'family';
  if (/villa|вилла/iu.test(room)) return 'villa';
  // A junior suite is a half-suite: «люкс» would promise more than the supplier writes.
  if (/junior|полулюкс/iu.test(room)) return null;
  if (/suite|люкс/iu.test(room)) return 'suite';
  if (/connect/iu.test(room)) return 'connecting';
  return null;
}

/** The words of the line of a family's choice in Russian: the line of before stage 10, part 37b. */
const RU_CHOICE_WORDS: ChoiceWords = {
  rooms: { family: 'семейный номер', villa: 'вилла', suite: 'люкс', connecting: 'смежные номера' },
  bed: (each) => `у ${each ? 'каждого ребёнка' : 'ребёнка'} своё спальное место`,
  shared: (each) => (each ? 'дети без отдельной кровати' : 'ребёнок без отдельной кровати'),
  lacks: CHEAPER_WORDS,
  other: 'другой вариант этого отеля',
  cheaper: (what, price) => `дешевле ${what} - ${price}`,
};

/**
 * One adult and a child have the two places of a room for two — perhaps one double bed (`DBL`,
 * `DELUXE (DOUBLE BED)`): a bed of the child's own is not written, to the customer or the model
 * (the review of part 6b).
 */
export const twoInRoom = (party: Pick<ListedOffer, 'adults' | 'childrenAges'>): boolean =>
  party.adults + party.childrenAges.length <= 2;

/**
 * The line under the room of an offer chosen for a family (stage 9, part 6b: told to the model by
 * a rule in part 6, it was said about every other time): «👪 у ребёнка своё спальное место ·
 * дешевле без отдельной кровати ребёнку — 1 163 USD». What suits — a bed of each child's own when
 * the supplier writes one (not for one adult and a child: the two places of a room for two;
 * `unknown` is neither promised nor said to be missing: the model tells the manager checks it), a
 * family room by its name; then the cheapest variant of the hotel, with its price as the line's
 * and what it lacks (a bed only when the chosen has one), when it is cheaper in the same currency.
 * Nothing is written when only the kind of the room would be: the room is named in the line
 * above. What does not suit (`minuses`) is the model's to tell when asked. Null — nothing to say.
 */
export function choiceLine(
  offer: Pick<ListedOffer, 'room' | 'price' | 'currency' | 'adults' | 'childrenAges'>,
  choice: OfferChoice,
  ownBedFrom = OWN_BED_FROM_AGE,
  words: ChoiceWords = RU_CHOICE_WORDS,
): string | null {
  const suits: string[] = [];
  const kind = choice.familyRoom === true ? familyRoomKind(offer.room) : null;
  const room = kind === null ? null : words.rooms[kind];
  if (room !== null) suits.push(room);
  if (choice.childBed === 'yes' && !twoInRoom(offer)) {
    const beds = offer.childrenAges.filter((age) => age >= ownBedFrom).length;
    suits.push(words.bed(beds > 1));
  }
  const said = suits.length === 0 ? [] : [suits.join(', ')];
  const cheaper = choice.cheaper;
  if (cheaper !== null && cheaper.currency === offer.currency && cheaper.price < offer.price) {
    const lacks = choice.why
      .filter((reason) => reason !== 'child_bed' || choice.childBed === 'yes')
      .map((reason) => words.lacks[reason]);
    const what = lacks.length === 0 ? words.other : lacks.join(', ');
    said.push(words.cheaper(what, formatMoney(cheaper.price, cheaper.currency)));
  }
  // The kind of the room alone, with nothing cheaper, repeats the room named in the line above.
  const onlyRoom = room !== null && suits.length === 1 && said.length === 1;
  return said.length === 0 || onlyRoom ? null : `${CHOICE_MARK} ${said.join(' · ')}`;
}

/**
 * The line of `choice` under `offer` when the list the customer got has it (stage 9, part 6b):
 * Instagram's may leave it out. Null — not there, or nothing to say.
 */
export function listedChoiceLine(
  list: Pick<ReplyList, 'text'>,
  offer: Pick<ListedOffer, 'index' | 'room' | 'price' | 'currency' | 'adults' | 'childrenAges'>,
  choice: OfferChoice,
  texts: ListTexts = DEFAULT_LIST_TEXTS,
  language?: ListLanguage | null,
): string | null {
  const line = choiceLine(offer, choice, texts.ownBedFrom, listWordsOf(language).choice);
  if (line === null) return null;
  const label = `${offerLabel(offer.index)} `;
  const block = list.text.split('\n\n').find((one) => one.startsWith(label));
  return block?.split('\n').includes(line) === true ? line : null;
}

/** The New Year dinner of the line of the required extras (stage 10, part 41). */
const RU_DINNER = 'новогодний ужин';

/**
 * The words of the list in Russian (stage 10, part 37b): the very lines of before, each written
 * where it was; KY_LIST_WORDS (list-words.ts) — the same in Kyrgyz.
 */
const RU_LIST_WORDS: ListWords = {
  departure: fromCity,
  hotelFrom: (title, departure) => `${title}${departure === null ? '' : `, вылет ${departure}`}`,
  placeFrom: (place, departure) => [place, departure].filter((part) => part !== null).join(' '),
  fromAlone: (departure) => `Вылет ${departure}`,
  departuresBetween: (first, last) => `Вылет с ${first} по ${last}`,
  departureOn: (day) => `Вылет ${day}`,
  meal: mealWords,
  mealsDiffer: MEALS_DIFFER,
  tourNights: nightsWords,
  nights: (nights) => `${nights} ${plural(nights, 'ночь', 'ночи', 'ночей')}`,
  party: partyWords,
  roomPrice: (adults, childrenAges) =>
    `цена за один номер на ${roomForWords(adults, childrenAges)}`,
  roomsNeeded: (count) => `Номеров нужно: ${count}`,
  roomsTotal: (count, price) =>
    `Всего за ${count} ${plural(count, 'номер', 'номера', 'номеров')}: ${price}`,
  priceLine: (setting) => setting,
  onRequest: ON_REQUEST_LINE,
  onRequestAll: ON_REQUEST_ALL_LINE,
  beach: beachLineText,
  flightAt: (day, time) => `вылет ${day} в ${time}`,
  flightTime: (time) => `вылет ${time}`,
  includes: includesLine,
  includedHead: INCLUDED_HEAD,
  included: (word) => (word === 'перелёт' ? 'авиаперелёт' : word),
  partyShort: (adults, children) => `${adults} взр.${children === 0 ? '' : ` + ${children} реб.`}`,
  room: (room) => `номер ${room}`,
  question: INSTAGRAM_LIST_QUESTION,
  choice: RU_CHOICE_WORDS,
  chargesIncluded: (parts) => {
    const [one] = parts;
    if (parts.length === 1 && one !== undefined) {
      return one.dinner
        ? `в том числе обязательный ${chargeText(one, RU_DINNER)}`
        : `в том числе обязательная доплата ${chargeText(one, RU_DINNER)}`;
    }
    return `в том числе обязательные доплаты: ${parts.map((part) => chargeText(part, RU_DINNER)).join('; ')}`;
  },
  chargesApart: (parts) =>
    `сверх этой цены: ${parts.map((part) => chargeText(part, RU_DINNER)).join('; ')}; сумму в валюте тура уточнит менеджер`,
  chargesUnknown: 'обязательные доплаты уточнит менеджер',
  // Stage 10, part 47.
  flightKind: { charter: 'чартер', regular: 'регулярный рейс' },
  seatsFew: (legs) =>
    legs === 'both'
      ? '✈️ на рейсы туда и обратно мест осталось мало'
      : `✈️ на рейс ${legs === 'there' ? 'туда' : 'обратно'} мест осталось мало`,
  hotelFew: '🏨 в отеле номеров мало',
  excursion: (titles) =>
    titles.length === 1 ? `экскурсия: ${titles[0]!}` : `экскурсии: ${titles.join(', ')}`,
  hours: 'ч',
};

/** The words of a list in `language`: Kyrgyz, else Russian (none, or a language not known). */
export function listWordsOf(language: ListLanguage | null | undefined): ListWords {
  return language === 'ky' ? KY_LIST_WORDS : RU_LIST_WORDS;
}

/** The list a reply comes with (ReplyList); null for no offers. */
export function offerList(input: OfferListInput): ReplyList | null {
  const place = input.place?.trim().toLowerCase();
  const key = input.key ?? (place ? `${input.kind}:${place}` : undefined);
  const keyed = key === undefined ? {} : { key };
  if (input.channel === 'instagram' && input.offers.length > 0) {
    const offers = [...input.offers].sort((a, b) => a.index - b.index);
    if (input.kind === 'hotels') return { ...instagramHotels(input, offers), ...keyed };
    // The variants and the dates of one hotel (stage 10, part 32b): cut between them only.
    const parts = packUnits(listUnits(offerListText(input)));
    return { kind: input.kind, ...keyed, text: parts.join('\n\n'), parts, count: offers.length };
  }
  const text = offerListText(input);
  if (text === '') return null;
  return {
    kind: input.kind,
    ...keyed,
    text,
    count: input.offers.length,
  };
}
