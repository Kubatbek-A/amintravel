import { daysBetween } from '@amin/contracts';
import type { CalendarTour } from '../db/schema.js';
import { flightKindOf, REGULAR_TOUR } from './flight-kind.js';
import { CALENDAR_FRESH_DAYS, type DepartureCalendar } from './search-calendar.js';
import { addDays, type DateWindow } from './search-plan.js';

/*
 * The flight the customer asks for (stage 10, part 34b — the dialogues of 26.11: «на 7 января…
 * чартерным рейсом» was told «чартерных вариантов в подборке нет» while Kompas had 62 hotels of
 * Phuket on «Air Astana block»; «С вылетом эйр астана есть варианты?» was answered by the two of
 * the five shown). Kompas gives the cheapest row of a hotel only (`PARTITION_PRICE=32`): the
 * supplier is asked for the tours of the flight (`TOURS`, of the night's calendar), else for a row
 * a hotel and tour. Pure functions.
 */

/** An airline the customer named: its name for the model, and the keys a tour's name is read by. */
export interface AirlineAsked {
  name: string;
  /** Its names in Latin letters, lower case, without spaces («airastana»). */
  keys: string[];
}

/** The flight asked: on a charter, of an airline, or both. */
export interface FlightAsk {
  charter: boolean;
  airline: AirlineAsked | null;
}

/**
 * The airlines of the agency's directions as the tours name them (`keys`) and as the customer says
 * them (`stems`: the beginnings of its words, lower case, without spaces — «эйр астаной» is
 * «эйрастаной»). SCAT flies its charters as Sunday Airlines (the dialogue of 26.11: the tour «BLOCK:
 * Scat», the flights VSV of Sunday Airlines): one carrier for the customer, named as its flights are
 * (stage 10, part 34c: the list and the model say «Sunday Airlines»).
 */
const AIRLINES: readonly { name: string; keys: readonly string[]; stems: readonly string[] }[] = [
  {
    name: 'Air Astana',
    keys: ['airastana'],
    stems: ['эйрастан', 'айрастан', 'аирастан', 'эирастан'],
  },
  {
    name: 'Sunday Airlines',
    keys: ['scat', 'sunday'],
    stems: ['скат', 'санди', 'сандей', 'сандэй'],
  },
  { name: 'FlyArystan', keys: ['flyarystan'], stems: ['флайарыстан', 'арыстан'] },
  { name: 'Flydubai', keys: ['flydubai'], stems: ['флайдубай', 'флайдубаи'] },
  { name: 'Air Arabia', keys: ['airarabia'], stems: ['эйрараби', 'айрараби'] },
  { name: 'Qazaq Air', keys: ['qazaqair'], stems: ['казакэйр', 'казахэйр'] },
  { name: 'Air Manas', keys: ['airmanas'], stems: ['эйрманас', 'айрманас'] },
  { name: 'Aero Nomad', keys: ['aeronomad'], stems: ['аэрономад'] },
  { name: 'TezJet', keys: ['tezjet'], stems: ['тезджет', 'тезжет'] },
  { name: 'Turkish Airlines', keys: ['turkishairlines'], stems: ['туркиш', 'турецкиеавиалинии'] },
  { name: 'Pegasus Airlines', keys: ['pegasus'], stems: ['пегас'] },
  {
    name: 'Uzbekistan Airways',
    keys: ['uzbekistanairways'],
    stems: ['узбекистанэйрвейз', 'узбекскиеавиалинии', 'узбекистанскиеавиалинии'],
  },
  { name: 'China Southern Airlines', keys: ['chinasouthern'], stems: ['чайнасаутерн'] },
  { name: 'Hainan Airlines', keys: ['hainanairlines'], stems: ['хайнаньэйрлайнс'] },
  { name: 'VietJet Air', keys: ['vietjet'], stems: ['вьетджет', 'вьетжет'] },
  { name: 'Vietnam Airlines', keys: ['vietnamairlines'], stems: ['вьетнамэйрлайнс'] },
  { name: 'Thai Airways', keys: ['thaiairways'], stems: ['тайэйрвейз'] },
  { name: 'AirAsia', keys: ['airasia'], stems: ['эйрэйша', 'эйрэйжа', 'эйразия', 'айразия'] },
  { name: 'Emirates', keys: ['emirates'], stems: ['эмирейтс'] },
  { name: 'Qatar Airways', keys: ['qatarairways'], stems: ['катарэйрвейз'] },
];

/** A name of an airline shorter than this (its letters) is no name («kc», «ок»). */
const AIRLINE_MIN_LETTERS = 3;
/** The longest name of an airline not known kept for the model. */
const AIRLINE_NAME_MAX = 40;

/** The Cyrillic letters in Latin ones: the name of an airline not known, as a tour would write it. */
const LATIN: Readonly<Record<string, string>> = {
  а: 'a',
  б: 'b',
  в: 'v',
  г: 'g',
  д: 'd',
  е: 'e',
  ж: 'zh',
  з: 'z',
  и: 'i',
  й: 'y',
  к: 'k',
  л: 'l',
  м: 'm',
  н: 'n',
  о: 'o',
  п: 'p',
  р: 'r',
  с: 's',
  т: 't',
  у: 'u',
  ф: 'f',
  х: 'kh',
  ц: 'ts',
  ч: 'ch',
  ш: 'sh',
  щ: 'sch',
  ъ: '',
  ы: 'y',
  ь: '',
  э: 'e',
  ю: 'yu',
  я: 'ya',
  ң: 'n',
  ө: 'o',
  ү: 'u',
};

/** The words of a text, lower case, «ё» as «е»: «(Soft Block: AirAstana)» — soft, block, airastana. */
const wordsOf = (text: string): string[] =>
  text
    .toLowerCase()
    .replace(/ё/gu, 'е')
    .match(/[\p{L}\p{N}]+/gu) ?? [];

/**
 * The airline the customer named (`search_tours.airline`): a known one of AIRLINES by its Latin
 * name or the beginning of a Russian one; else the name as it is, its letters in Latin; null — no
 * name (fewer than AIRLINE_MIN_LETTERS letters).
 */
export function airlineAsked(said: string | null | undefined): AirlineAsked | null {
  const own = wordsOf(said ?? '').join('');
  if (own.length < AIRLINE_MIN_LETTERS) return null;
  const known = AIRLINES.find(
    (one) =>
      one.keys.some((key) => own.startsWith(key)) || one.stems.some((stem) => own.startsWith(stem)),
  );
  if (known !== undefined) return { name: known.name, keys: [...known.keys] };
  const latin = [...own].map((letter) => LATIN[letter] ?? letter).join('');
  return { name: (said ?? '').trim().slice(0, AIRLINE_NAME_MAX), keys: [latin] };
}

/**
 * Whether the name of a tour names an airline: a run of its words is one of `keys` («Air Astana
 * block» — air + astana; «Muscat» is not «scat»).
 */
export function tourFlies(tour: string | null | undefined, keys: readonly string[]): boolean {
  const words = wordsOf(tour ?? '');
  const longest = Math.max(0, ...keys.map((key) => key.length));
  for (let at = 0; at < words.length; at += 1) {
    let joined = '';
    for (let next = at; next < words.length && joined.length < longest; next += 1) {
      joined += words[next];
      if (keys.includes(joined)) return true;
    }
  }
  return false;
}

/** The flight asked of `search_tours`; undefined — none (no charter asked, no airline named). */
export function flightAskOf(
  charterOnly: boolean,
  airline: string | null | undefined,
): FlightAsk | undefined {
  const named = airlineAsked(airline);
  if (!charterOnly && named === null) return undefined;
  return { charter: charterOnly, airline: named };
}

/** The flight asked as a part of the key of the cache (queryHash); none — nothing. */
export function flightKey(ask: FlightAsk | undefined): string[] {
  if (ask === undefined) return [];
  return [
    ...(ask.charter ? ['charter'] : []),
    ...(ask.airline === null ? [] : ['airline', ...ask.airline.keys]),
  ];
}

/** The flight asked as the model is told it (`flight_asked`): «чартер», «Air Astana». */
export function flightName(ask: FlightAsk): string {
  if (ask.airline === null) return 'чартер';
  return ask.charter ? `чартер ${ask.airline.name}` : ask.airline.name;
}

/**
 * Whether an offer is of the flight asked: a charter by the kind of its tour (flightKindOf), an
 * airline by the name of its tour (tourFlies) — its scheduled flights too.
 */
export function fitsFlight(
  tour: string | undefined,
  regularFlight: boolean | undefined,
  ask: FlightAsk,
): boolean {
  if (ask.charter && flightKindOf(tour, regularFlight) !== 'charter') return false;
  return ask.airline === null || tourFlies(tour, ask.airline.keys);
}

/** fitsFlight of an offer of a supplier by its `details` (`tour`, `regularFlight`). */
export function detailsFit(details: Readonly<Record<string, unknown>>, ask: FlightAsk): boolean {
  const tour = details['tour'];
  const regular = details['regularFlight'];
  return fitsFlight(
    typeof tour === 'string' ? tour : undefined,
    typeof regular === 'boolean' ? regular : undefined,
    ask,
  );
}

const DAY_MS = 86_400_000;

/** A calendar the search still trusts (CALENDAR_FRESH_DAYS, as calendarDays). */
const isFresh = (
  calendar: DepartureCalendar | undefined,
  now: Date,
): calendar is DepartureCalendar =>
  calendar !== undefined &&
  now.getTime() - calendar.checkedAt.getTime() <= CALENDAR_FRESH_DAYS * DAY_MS;

/** The tours of a fresh calendar; undefined — not known (no calendar, an old one, no tour). */
export function freshTours(
  calendar: DepartureCalendar | undefined,
  now: Date,
): readonly CalendarTour[] | undefined {
  if (!isFresh(calendar, now) || calendar.tours === undefined || calendar.tours.length === 0) {
    return undefined;
  }
  return calendar.tours;
}

/** The days of the charters of a fresh calendar; none known — an empty list. */
export function freshBlockDates(
  calendar: DepartureCalendar | undefined,
  now: Date,
): readonly string[] {
  return isFresh(calendar, now) ? (calendar.blockDates ?? []) : [];
}

/**
 * The tours of the flight asked a supplier is asked for (`TOURS`): a charter — every tour not named
 * a scheduled flight (REGULAR_TOUR: one of another kind asked too costs nothing, each offer is
 * checked by fitsFlight); an airline — those whose name names it.
 */
export function askedTourIds(tours: readonly CalendarTour[], ask: FlightAsk): string[] {
  return tours
    .filter(
      (tour) =>
        (!ask.charter || !REGULAR_TOUR.test(tour.name)) &&
        (ask.airline === null || tourFlies(tour.name, ask.airline.keys)),
    )
    .map((tour) => tour.id);
}

/**
 * The tours of a charter asked beside the windows of the AI's search (stage 10, part 34b: a hotel's
 * charter dearer than its scheduled flight is no row of a window); undefined — none of them, or
 * every tour is one (the windows have them).
 */
export function charterTourIds(tours: readonly CalendarTour[]): string[] | undefined {
  const ids = tours.filter((tour) => !REGULAR_TOUR.test(tour.name)).map((tour) => tour.id);
  return ids.length === 0 || ids.length === tours.length ? undefined : ids;
}

/** Whether a group of dates has a day of a charter of the calendar; none known — it may. */
export function hasCharterDay(blockDates: readonly string[], dates: DateWindow): boolean {
  return blockDates.length === 0 || blockDates.some((day) => day >= dates.from && day <= dates.to);
}

/** The days around the customer's dates the days of the charters are told from. */
export const CHARTER_NEAR_DAYS = 7;
/** The days of the charters told at most. */
export const CHARTER_DATES_FOR_AI = 5;

/**
 * The days of the charters of the calendar beside the customer's dates (`charter_dates`, a search
 * without a charter): within `days` of them, not in them (a day of the calendar the search found no
 * charter on has no seats or no price), after today; the `most` nearest, in order.
 */
export function charterDatesNear(
  blockDates: readonly string[],
  window: DateWindow,
  today: string,
  days = CHARTER_NEAR_DAYS,
  most = CHARTER_DATES_FOR_AI,
): string[] {
  const from = addDays(window.from, -days);
  const to = addDays(window.to, days);
  const distance = (day: string): number =>
    day < window.from ? daysBetween(day, window.from) : daysBetween(window.to, day);
  return [...new Set(blockDates)]
    .filter(
      (day) => day > today && day >= from && day <= to && (day < window.from || day > window.to),
    )
    .sort((one, other) => distance(one) - distance(other) || (one < other ? -1 : 1))
    .slice(0, most)
    .sort();
}

/** A tour of the offers of a search (SearchStore.tourGroups): its name, its mark, its hotels. */
export interface TourGroup {
  tour: string | null;
  regular: boolean | null;
  hotels: readonly string[];
}

/**
 * The hotels of the whole search on a charter, and of the flight asked (stage 10, part 34b: the
 * model says «чартерных нет» only when the search has none, not its list of five).
 */
export function flightsOfGroups(
  groups: readonly TourGroup[],
  ask: FlightAsk | undefined,
): { charterHotels: number; askedHotels?: number } {
  const charter = new Set<string>();
  const asked = new Set<string>();
  for (const group of groups) {
    const tour = group.tour ?? undefined;
    const regular = group.regular ?? undefined;
    if (flightKindOf(tour, regular) === 'charter') {
      for (const hotel of group.hotels) charter.add(hotel);
    }
    if (ask !== undefined && fitsFlight(tour, regular, ask)) {
      for (const hotel of group.hotels) asked.add(hotel);
    }
  }
  return { charterHotels: charter.size, ...(ask === undefined ? {} : { askedHotels: asked.size }) };
}
