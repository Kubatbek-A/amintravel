import { BOOKING_HOTEL_URL_PREFIX } from '@amin/contracts';
import * as z from 'zod';
import { pickReviewPage, type ReviewHotel, type SearchResultPage } from './review-page.js';

/*
 * The facts of a hotel at Booking.com (stage 10, part 52 — the owner, 2026-12-01: «на такие
 * вопросы пусть ищет инфо из букинга… Главное - дать достоверную инфо»): the web search of OpenAI
 * reads the page of the hotel kept in `hotel_links` (BookingLinkFinder.facts) and answers in a
 * fixed JSON form; the code keeps of it only what the texts of that very page say word for word
 * (checkFacts): the page of the hotel (any language, any host of booking.com), a number with its
 * unit near the word of its subject, a name of a place, a facility, a room. Our server never opens
 * a page of Booking.com. Pure functions.
 */

/** The facts found are read again after this many days (the owner's term). */
export const HOTEL_FACTS_MAX_AGE_DAYS = 90;
/** A read that found nothing of the page is tried again after this many days. */
export const HOTEL_FACTS_RETRY_DAYS = 14;
const DAY_MS = 24 * 60 * 60 * 1000;
/** What is kept at most: the places of «What's nearby», the facilities, the rooms. */
export const HOTEL_FACTS_MAX = { nearby: 8, amenities: 15, rooms: 12 } as const;
/** How far from the word of its subject (or the name of its place) a distance may stand. */
const NEAR = 120;
/** How far back the words that name a distance may begin (labelOf). */
const LABEL = 60;
/** What ends the words that name a distance: a full stop, a heading, a mark of a list. */
const LABEL_END = /[.!?|#•·\n]/u;
/** The words after a distance that name its place: «150 metres from Patong Beach». */
const LABEL_AFTER =
  /^'?\s*(?:walk|drive|on foot|by car|пешком|езды)?\s*(?:away\s+)?(?:from|to|от|до)\s+(?:the\s+)?/u;

/** A room as the page names it, with its size and view when written. */
export interface HotelFactRoom {
  name: string;
  size: string | null;
  view: string | null;
}

/**
 * The facts of a hotel taken from its page. A distance is the number and the unit of the page —
 * `355 ft`, `22 mi`, `150 m`, `2.3 km`, `15 min walk`, `45 min drive` (distanceWords tells it to
 * the customer); null — the page says none.
 */
export interface HotelFacts {
  /** The page marks the hotel as on the beach. */
  beachfront: boolean;
  beach: string | null;
  center: string | null;
  airport: string | null;
  nearby: { place: string; distance: string | null }[];
  amenities: string[];
  rooms: HotelFactRoom[];
  /** The year it was built or renovated, as written. */
  built: string | null;
}

export const NO_FACTS: HotelFacts = {
  beachfront: false,
  beach: null,
  center: null,
  airport: null,
  nearby: [],
  amenities: [],
  rooms: [],
  built: null,
};

const line = (max: number) => z.string().max(max);
/** What the model answers (BookingLinkFinder's form), read leniently: a field not right is none. */
export const FactsAnswerSchema = z.object({
  beachfront: z.boolean().nullable().catch(null),
  beach_distance: line(300).nullable().catch(null),
  center_distance: line(300).nullable().catch(null),
  airport_distance: line(300).nullable().catch(null),
  nearby: z
    .array(z.object({ place: line(200), distance: line(200).nullable() }))
    .max(50)
    .catch([]),
  amenities: z.array(line(200)).max(80).catch([]),
  rooms: z
    .array(z.object({ name: line(200), size: line(100).nullable(), view: line(200).nullable() }))
    .max(50)
    .catch([]),
  built: line(200).nullable().catch(null),
});
export type FactsAnswer = z.infer<typeof FactsAnswerSchema>;

const StoredFactsSchema = z.object({
  beachfront: z.boolean(),
  beach: z.string().nullable(),
  center: z.string().nullable(),
  airport: z.string().nullable(),
  nearby: z.array(z.object({ place: z.string(), distance: z.string().nullable() })),
  amenities: z.array(z.string()),
  rooms: z.array(
    z.object({ name: z.string(), size: z.string().nullable(), view: z.string().nullable() }),
  ),
  built: z.string().nullable(),
});

/** The facts as `hotel_facts.facts` keeps them; undefined for anything else. */
export function readStoredFacts(value: unknown): HotelFacts | undefined {
  const parsed = StoredFactsSchema.safeParse(value);
  return parsed.success ? parsed.data : undefined;
}

/** Any host of booking.com: `www`, `bookitbutton`, `w1`… */
const BOOKING_ANY_HOST = /^(?:[a-z0-9-]+\.)*booking\.com$/u;
/** `/hotel/th/cape-dara-resort.en-gb.html`: the country, the name, the language (dropped). */
const BOOKING_PAGE_PATH =
  /^\/hotel\/([a-z]{2})\/([a-z0-9-]+?)(?:\.[a-z]{2}(?:-[a-z]{2})?)?\.html$/u;

/**
 * The page of a hotel a result of the search is, in the canonical form of `hotel_links`
 * (`https://www.booking.com/hotel/<country>/<name>.html`): any host of booking.com, any language,
 * any query; undefined for anything else.
 */
export function bookingPageOf(input: string): string | undefined {
  if (!URL.canParse(input)) return undefined;
  const url = new URL(input);
  if (url.protocol !== 'https:' || !BOOKING_ANY_HOST.test(url.hostname)) return undefined;
  const match = BOOKING_PAGE_PATH.exec(url.pathname);
  return match === null ? undefined : `${BOOKING_HOTEL_URL_PREFIX}${match[1]}/${match[2]}.html`;
}

/** A text compared word for word: one case, one kind of space, of quote and of dash. */
function plainText(text: string): string {
  return text
    .normalize('NFC')
    .toLowerCase()
    .replace(/[’‘`´]/gu, "'")
    .replace(/[‐‑‒–—]/gu, '-')
    .replace(/\s+/gu, ' ')
    .trim();
}

type Unit = 'm' | 'km' | 'ft' | 'yd' | 'mi' | 'min';
const UNIT_WORDS: Readonly<Record<Unit, readonly string[]>> = {
  m: ['metres', 'meters', 'metre', 'meter', 'm', 'метров', 'метра', 'метр', 'м'],
  km: [
    'kilometres',
    'kilometers',
    'kilometre',
    'kilometer',
    'km',
    'километров',
    'километра',
    'километр',
    'км',
  ],
  ft: ['feet', 'foot', 'ft'],
  yd: ['yards', 'yard', 'yd'],
  mi: ['miles', 'mile', 'mi'],
  min: ['minutes', 'minute', 'mins', 'min', 'минут', 'минуты', 'минута', 'мин'],
};
const UNIT_OF = new Map<string, Unit>(
  (Object.entries(UNIT_WORDS) as [Unit, readonly string[]][]).flatMap(([unit, words]) =>
    words.map((word) => [word, unit] as const),
  ),
);
/** A number with its unit in a plain text: «355 feet», «1.7 mi», «2,350 ft», «15-minute», «150 м». */
const DISTANCE = new RegExp(
  `(?<![\\p{L}\\p{N}.,])(?<!\\d\\s?[-–]\\s?)(?<!\\d )(\\d+(?:[.,]\\d+)*)\\s?-?\\s?(${[
    ...UNIT_OF.keys(),
  ]
    .sort((one, other) => other.length - one.length)
    .join('|')})(?![\\p{L}\\p{N}])`,
  'gu',
);
const WALK = /^'?\s*(?:walk|on foot|пешком)/u;
const DRIVE = /^'?\s*(?:drive|by car|на машине|на автомобиле|езды)/u;

interface Distance {
  value: number;
  unit: Unit;
  mode: 'walk' | 'drive' | null;
  at: number;
  end: number;
}

/** «2,350» — thousands; «1,5» and «1.5» — a fraction; anything else — none. */
function numberOf(text: string): number | undefined {
  if (/^\d{1,3}(?:,\d{3})+$/u.test(text)) return Number(text.replaceAll(',', ''));
  if (/^\d+(?:[.,]\d+)?$/u.test(text)) return Number(text.replace(',', '.'));
  return undefined;
}

/** The distances of a plain text, in their order. */
function distancesIn(text: string): Distance[] {
  const found: Distance[] = [];
  for (const match of text.matchAll(DISTANCE)) {
    const value = numberOf(match[1]!);
    const unit = UNIT_OF.get(match[2]!);
    if (value === undefined || unit === undefined) continue;
    const end = match.index + match[0].length;
    const after = text.slice(end, end + 16);
    const mode =
      unit !== 'min' ? null : WALK.test(after) ? 'walk' : DRIVE.test(after) ? 'drive' : null;
    found.push({ value, unit, mode, at: match.index, end });
  }
  return found;
}

/** A distance as `hotel_facts` keeps it: `355 ft`, `15 min walk`. */
const keptDistance = (one: Distance): string =>
  `${one.value} ${one.unit}${one.mode === null ? '' : ` ${one.mode}`}`;

const METRES: Readonly<Record<'ft' | 'yd' | 'mi', number>> = {
  ft: 0.3048,
  yd: 0.9144,
  mi: 1609.344,
};
const decimal = (value: number): string => String(value).replace('.', ',');
const plural = (n: number, one: string, few: string, many: string): string => {
  const ten = n % 10;
  const hundred = n % 100;
  if (ten === 1 && hundred !== 11) return one;
  if (ten >= 2 && ten <= 4 && (hundred < 12 || hundred > 14)) return few;
  return many;
};

/**
 * A distance for the customer, in Russian: metres and kilometres as the page writes them («150 м»,
 * «2,3 км»); feet, yards and miles about, in metres to tens below 995 m («около 110 м»), in
 * kilometres to tenths below 10 km («около 2,7 км»), whole beyond («около 35 км»); minutes stay
 * time («15 минут пешком», «45 минут на машине»). Null — no distance in the text.
 */
export function distanceWords(raw: string): string | null {
  const [one] = distancesIn(plainText(raw));
  if (one === undefined) return null;
  if (one.unit === 'min') {
    const n = Math.round(one.value);
    const minutes = `${n} ${plural(n, 'минута', 'минуты', 'минут')}`;
    if (one.mode === 'walk') return `${minutes} пешком`;
    return one.mode === 'drive' ? `${minutes} на машине` : minutes;
  }
  if (one.unit === 'm') return `${decimal(one.value)} м`;
  if (one.unit === 'km') return `${decimal(one.value)} км`;
  const metres = one.value * METRES[one.unit];
  if (metres < 995) return `около ${Math.max(10, Math.round(metres / 10) * 10)} м`;
  const km = metres / 1000;
  return `около ${km < 10 ? decimal(Math.round(km * 10) / 10) : String(Math.round(km))} км`;
}

/** The words of the subjects of the distances, in the languages the pages come in. */
const BEACH_WORDS = /beach|\bsea\b|ocean|пляж|мор[еяю]|plage|strand|playa|spiaggia|praia/u;
const AIRPORT_WORDS = /airport|аэропорт|a[eé]roport|aeropuerto|flughafen|havaliman/u;
const CENTER_WORDS =
  /(?:city|town) cent(?:er|re)|cent(?:er|re) of (?:the )?(?:city|town)|центр[а-я]* города|downtown|centro/u;
const BEACHFRONT =
  /(?<![\p{L}\p{N}])(?<!(?:not|no|non|isn't|aren't|nor)[\s-])beachfront(?!\p{L})(?!\s+(?:suite|villa|room|bungalow|pool|restaurant|bar|cafe|apartment)s?(?!\p{L}))|(?<!не\s)на берегу/u;
const YEAR = /(?<!\d)(?:1[89]|20)\d{2}(?!\d)/u;

/** The text of the pages of the hotel: plain, and the same with its names blanked (same length). */
interface PageText {
  plain: string;
  topic: string;
  distances: Distance[];
}

/**
 * What a guest wrote is not the page's own word: a quoted fragment («…», “…”, "…", up to 800
 * characters) and what follows «Guest review:» up to the full stop are blanked (same length), so
 * a review never gives a distance, «beachfront» or a facility. Reviews not set off by quotes or by
 * the label are told apart by nothing in the samples and stay (a limit, see the plan).
 */
export function withoutReviews(text: string): string {
  return text
    .replace(/[“«"][^”»"]{0,800}[”»"]/gu, (one) => ' '.repeat(one.length))
    .replace(/guest reviews?\s*:[^.\n]*\.?/giu, (one) => ' '.repeat(one.length));
}

const blanked = (text: string, names: readonly string[]): string =>
  names
    .map(plainText)
    .filter((name) => name.length >= 3)
    .reduce((was, name) => was.replaceAll(name, ' '.repeat(name.length)), text);

/** A fact taken and the piece of the page it was taken by. */
export interface FactEvidence {
  fact: string;
  text: string;
}

export type FactsCheck =
  | { status: 'rejected'; reason: 'no_page' | 'other_hotel' }
  | { status: 'found' | 'empty'; facts: HotelFacts; evidence: FactEvidence[]; pages: string[] };

/**
 * What the code keeps of the model's answer (stage 10, part 52), by the results of the search:
 * the pages of the hotel are the results whose address is `pageUrl` (bookingPageOf: any host,
 * any language), none with a text — `no_page`; the hotel is the one asked about — pickReviewPage
 * over all the results gives that page (a page a manager set is not checked again), else
 * `other_hotel`. Of the texts of those pages only: a distance — the same number with the same
 * unit (and the same walk or drive) within NEAR characters of a word of its subject, the names of
 * the hotel blanked, or of the name of its place; a place, a facility, a room, its size and view,
 * the year — written there word for word; on the beach — said by the model and written there out
 * of the names of the hotel and of its rooms. Nothing taken — `empty`.
 */
export function checkFacts(input: {
  answer: FactsAnswer;
  results: readonly SearchResultPage[];
  /** The page of the hotel kept (`hotel_links.booking_url`). */
  pageUrl: string;
  hotel: ReviewHotel;
  /** A manager set the page (`manual`). */
  manual: boolean;
}): FactsCheck {
  const page = bookingPageOf(input.pageUrl);
  const own = input.results.filter(
    (result) => bookingPageOf(result.url) === page && (result.snippet ?? '').trim() !== '',
  );
  if (page === undefined || own.length === 0) return { status: 'rejected', reason: 'no_page' };
  if (!input.manual) {
    const pick = pickReviewPage({
      site: 'booking',
      results: input.results.map((result) => ({
        ...result,
        url: bookingPageOf(result.url) ?? result.url,
      })),
      picked: page,
      hotel: input.hotel,
    });
    if (!pick.ok || pick.url !== page) return { status: 'rejected', reason: 'other_hotel' };
  }
  const plain = withoutReviews(plainText(own.map((result) => result.snippet!).join('\n')));
  const text: PageText = {
    plain,
    topic: blanked(plain, input.hotel.names),
    distances: distancesIn(plain),
  };
  const evidence: FactEvidence[] = [];
  const witness = (fact: string, at: number, end: number) =>
    evidence.push({ fact, text: plain.slice(Math.max(0, at - 100), end + 100).slice(0, 300) });
  /** Where `wanted` is written as words: no letter or digit just before, no letter just after. */
  const spotsOf = (wanted: string, within = plain): number[] => {
    const spots: number[] = [];
    for (let at = within.indexOf(wanted); at !== -1; at = within.indexOf(wanted, at + 1)) {
      const before = within[at - 1] ?? ' ';
      const after = within[at + wanted.length] ?? ' ';
      if (!/[\p{L}\p{N}]/u.test(before) && !/\p{L}/u.test(after)) spots.push(at);
    }
    return spots;
  };
  const written = (value: string | null, min = 3, max = 100, within = plain): string | null => {
    const trimmed = value?.trim() ?? '';
    const wanted = plainText(trimmed);
    return wanted.length >= min && wanted.length <= max && spotsOf(wanted, within).length > 0
      ? trimmed
      : null;
  };
  /**
   * The words that name a distance of `source` (plain or topic): just before it — back to the
   * distance before it or LABEL_END, LABEL characters at most («Kalim Beach 355 feet», «Phuket
   * International Airport is a 45-minute drive»); after it — only when they begin with «from»,
   * «to», «от», «до» (LABEL_AFTER), up to the next distance or LABEL_END («150 metres from Patong
   * Beach»).
   */
  const labelOf = (one: Distance, source: string): { before: string; after: string } => {
    const index = text.distances.indexOf(one);
    const before = source
      .slice(Math.max(text.distances[index - 1]?.end ?? 0, one.at - LABEL), one.at)
      .split(LABEL_END)
      .at(-1)!;
    const tail = source
      .slice(one.end, Math.min(text.distances[index + 1]?.at ?? source.length, one.end + NEAR))
      .split(LABEL_END)[0]!;
    return { before, after: LABEL_AFTER.test(tail) ? tail.replace(LABEL_AFTER, '') : '' };
  };
  /** The distance said, when the page has it near what `near` finds. */
  const distance = (
    said: string | null,
    near: (one: Distance) => boolean,
    fact: string,
  ): string | null => {
    const [wanted] = said === null ? [] : distancesIn(plainText(said));
    if (wanted === undefined) return null;
    const found = text.distances.find(
      (one) =>
        one.value === wanted.value &&
        one.unit === wanted.unit &&
        (wanted.mode === null || one.mode === wanted.mode) &&
        near(one),
    );
    if (found === undefined) return null;
    witness(fact, found.at, found.end);
    return keptDistance(found);
  };
  const about =
    (words: RegExp) =>
    (one: Distance): boolean => {
      const { before, after } = labelOf(one, text.topic);
      return words.test(before) || words.test(after);
    };
  const answer = input.answer;
  const beach = distance(answer.beach_distance, about(BEACH_WORDS), 'beach');
  const center = distance(answer.center_distance, about(CENTER_WORDS), 'center');
  const airport = distance(answer.airport_distance, about(AIRPORT_WORDS), 'airport');

  const hotelNames = new Set(input.hotel.names.map(plainText));
  const nearby: HotelFacts['nearby'] = [];
  const places = new Set<string>();
  for (const item of answer.nearby) {
    if (nearby.length >= HOTEL_FACTS_MAX.nearby) break;
    const place = written(item.place, 3, 80);
    const key = place === null ? '' : plainText(place);
    if (place === null || places.has(key) || hotelNames.has(key)) continue;
    places.add(key);
    const spots = spotsOf(key);
    witness('nearby', spots[0]!, spots[0]! + key.length);
    nearby.push({
      place,
      distance: distance(
        item.distance,
        (one) => {
          const { before, after } = labelOf(one, plain);
          return before.replace(/[\s:,–-]+$/u, '').endsWith(key) || after.startsWith(key);
        },
        'nearby',
      ),
    });
  }
  const amenities: string[] = [];
  const facilities = new Set<string>();
  for (const item of answer.amenities) {
    if (amenities.length >= HOTEL_FACTS_MAX.amenities) break;
    const facility = written(item, 3, 80);
    if (facility === null || facilities.has(plainText(facility))) continue;
    facilities.add(plainText(facility));
    amenities.push(facility);
  }
  const rooms: HotelFactRoom[] = [];
  const roomNames = new Set<string>();
  for (const item of answer.rooms) {
    if (rooms.length >= HOTEL_FACTS_MAX.rooms) break;
    const name = written(item.name, 4, 100);
    if (name === null || roomNames.has(plainText(name))) continue;
    roomNames.add(plainText(name));
    // The size and the view of this room: written within 200 characters after its name.
    const key = plainText(name);
    const pieces = spotsOf(key).map((at) => plain.slice(at, at + key.length + 200));
    const ofRoom = (value: string | null, min: number, max: number): string | null =>
      pieces.map((piece) => written(value, min, max, piece)).find((one) => one !== null) ?? null;
    rooms.push({ name, size: ofRoom(item.size, 2, 40), view: ofRoom(item.view, 3, 60) });
  }
  const year = written(answer.built, 4, 60);
  const built = year !== null && YEAR.test(year) ? year : null;
  const beachfront =
    answer.beachfront === true &&
    BEACHFRONT.test(
      blanked(
        text.topic,
        answer.rooms.map((room) => room.name),
      ),
    );

  const facts: HotelFacts = {
    beachfront,
    beach,
    center,
    airport,
    nearby,
    amenities,
    rooms,
    built,
  };
  const pages = [
    ...new Set(
      input.results.map((result) => result.url).filter((url) => bookingPageOf(url) === page),
    ),
  ].slice(0, 10);
  const anything =
    beachfront ||
    beach !== null ||
    center !== null ||
    airport !== null ||
    nearby.length > 0 ||
    amenities.length > 0 ||
    rooms.length > 0 ||
    built !== null;
  return anything
    ? { status: 'found', facts, evidence: evidence.slice(0, 40), pages }
    : { status: 'empty', facts: NO_FACTS, evidence: [], pages };
}

/** The beach of a hotel by its facts at Booking.com: on the beach, or how far; undefined — not said. */
export interface BookingBeach {
  beachfront: boolean;
  /** For the customer (distanceWords); null — not said. */
  distance: string | null;
}

export function bookingBeachOf(facts: HotelFacts | undefined): BookingBeach | undefined {
  if (facts === undefined || (!facts.beachfront && facts.beach === null)) return undefined;
  return {
    beachfront: facts.beachfront,
    distance: facts.beach === null ? null : distanceWords(facts.beach),
  };
}

/**
 * The line of the beach of a hotel by one order of the sources (stage 10, part 52 — the owner:
 * «Линия пляжа - тоже с Booking»): Booking.com says it is on the beach — the first line; says it is
 * not — not the first (the agency's first becomes the second, any other line stays the agency's);
 * says nothing — the agency's line; neither — null.
 */
export function beachLineOf(
  beach: BookingBeach | undefined,
  agencyLine: number | null | undefined,
): number | null {
  if (beach?.beachfront === true) return 1;
  // Not on the beach by Booking.com: not the first line; any other line is the agency's (none — not known).
  if (beach !== undefined && agencyLine === 1) return 2;
  return agencyLine ?? null;
}

/** Whether a read is still good: what found facts 90 days, what found none 14. */
export function factsFresh(read: { status: string; readAt: Date }, now: Date): boolean {
  const days = read.status === 'found' ? HOTEL_FACTS_MAX_AGE_DAYS : HOTEL_FACTS_RETRY_DAYS;
  return now.getTime() - read.readAt.getTime() < days * DAY_MS;
}
