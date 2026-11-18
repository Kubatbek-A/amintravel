import { normalizeName, spansNewYear } from './search-plan.js';

/*
 * What of a search the AI's list is made of (stage 10, part 3; the owner's dialogue of 2026-11-18:
 * «Турция на Новый год» listed five hotels of Istanbul back before the holiday). When the customer
 * asked for the New Year — the trips that hold its night; when the offers fall into several
 * directions of the country and the customer named none — none: the AI asks which, with the price
 * «от» of each, and no list goes. A direction is a region of the suppliers' catalogs (SAMO gives
 * the region of each town of `SearchTour_TOWNS`; the owner's decision of 2026-11-18: «каждый должен
 * идти отдельно» — by cities and resorts, the districts of a city are the city): Istanbul, Alanya,
 * Kemer, Side, Antalya, Belek; Dubai, Sharjah. One region at two suppliers is one direction: they
 * share a name (in Russian, in Latin, or the Russian one written in Latin). An offer whose region
 * is unknown has none; when too many are, no direction is asked at all. Pure functions.
 */

/** The region of a resort in its supplier's catalog (`supplier_resorts.region_*`). */
export interface ResortRegion {
  name: string;
  latinName: string | null;
}

/** What the scope reads of an offer. */
export interface ScopeFacts {
  /** The hotel: its `hotel_key` (a twin at another supplier has the same). */
  hotel: string;
  resort: string;
  /** The region of its resort in the supplier's catalog; null — unknown. */
  region: ResortRegion | null;
  checkIn: string;
  nights: number;
  /** Comparable between the offers of one search (PickCandidate's price). */
  price: number;
}

/** A direction of a search: its offers and what the customer is told of it. */
export interface Direction<T> {
  /** For the customer: the name of its region in Russian, else in Latin («Dubai»). */
  name: string;
  /** Every name of its region — of each supplier, in Russian and in Latin —, `name` first. */
  names: string[];
  /** The resorts of its offers, those of most hotels first. */
  resorts: string[];
  /** How many hotels it has. */
  hotels: number;
  /** Its cheapest offer. */
  cheapest: T;
  /** Its offers, in their order. */
  offers: T[];
}

/** Options of the scope: what the customer asked for. */
export interface ScopeOptions {
  /** «На Новый год» (`search_tours.new_year`). */
  newYear: boolean;
  /** The direction the customer chose (`search_tours.direction`); null — none. */
  direction: string | null;
  /** The destination the model names the list by: a direction too, when it is one of them. */
  destination: string | null;
  /** The customer named resorts: the search asked only them, no direction is asked. */
  resortsNamed: boolean;
}

/**
 * The list's offers (`offers`): of the direction chosen (`direction`, none — every direction), the
 * trips over the New Year when asked, and the departures back before the holiday of that direction
 * (`beforeNewYear`: their cheapest may be told); `newYearMissed` — none holds the New Year, the
 * trips before it are listed. Or no list (`directions`): the directions the AI asks the customer
 * to choose from, cheapest first; `directionUnknown` — the direction passed is none of them.
 */
export type Scope<T> =
  | {
      kind: 'directions';
      directions: Direction<T>[];
      newYearMissed: boolean;
      directionUnknown: boolean;
    }
  | {
      kind: 'offers';
      offers: T[];
      direction: Direction<T> | undefined;
      newYearMissed: boolean;
      beforeNewYear: T[];
    };

/** The directions the customer is asked to choose from at most; the dearer — one line, a number. */
export const DIRECTIONS_SHOWN = 8;
/**
 * More of the hotels of a search than this share without a known region (the catalog not synced
 * since the regions came, a supplier without them, a region of no place) — no direction is asked:
 * the list is of every offer, as before.
 */
export const UNKNOWN_REGION_SHARE = 0.2;
/** The price before the New Year is told when it is this share of the cheapest of the list at most. */
export const BEFORE_NEW_YEAR_SHARE = 0.9;

const CYRILLIC = /\p{Script=Cyrillic}/u;

/**
 * A region that is no place («Экскурсионные туры» of Kompas in Malaysia: the tours of several
 * cities): not a direction — its offers have none.
 */
const NO_PLACE =
  /(?<![\p{L}\p{N}])(?:тур|туры|туров|турне|экскурс\p{L}*|круиз\p{L}*|комбинир\p{L}*|программ\p{L}*|tours?|excursions?|cruises?|combined|combo|programm?e?s?)(?![\p{L}\p{N}])/iu;

/** Whether the region of a town is a place the customer can be offered (NO_PLACE). */
export function isPlaceRegion(name: string): boolean {
  return name.trim() !== '' && !NO_PLACE.test(name);
}

/** A name in Russian as compared: lower case, `ё` as `е`, no `ь`/`ъ`, «ия» as «я» (Алания, Аланья). */
const loose = (name: string): string =>
  normalizeName(name).replace(/[ьъ]/gu, '').replace(/ия/gu, 'я');

/** Russian letters as Latin ones (one way of many: latinKey evens out the rest). */
const LATIN_OF: Readonly<Record<string, string>> = {
  а: 'a',
  б: 'b',
  в: 'v',
  г: 'g',
  д: 'd',
  е: 'e',
  ж: 'j',
  з: 'z',
  и: 'i',
  й: 'i',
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
  х: 'h',
  ц: 'ts',
  ч: 'ch',
  ш: 'sh',
  щ: 'sh',
  ъ: '',
  ы: 'i',
  ь: '',
  э: 'e',
  ю: 'yu',
  я: 'ya',
};

/**
 * A name in Latin as compared, a Russian one written in Latin first: no marks, «kh» and «h» left
 * out, «dj» as «j», «y» as «i», «q» as «k», no doubled letters — «Шарджа» and «Sharjah» are both
 * «sarja», «Дубай» and «Dubai» «dubai», «Алания» and «Alanya» «alania».
 */
export function latinKey(name: string): string {
  return [...normalizeName(name)]
    .map((letter) => LATIN_OF[letter] ?? letter)
    .join('')
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .replace(/kh/gu, 'h')
    .replace(/dj/gu, 'j')
    .replace(/y/gu, 'i')
    .replace(/q/gu, 'k')
    .replace(/h/gu, '')
    .replace(/(\p{L})\1+/gu, '$1');
}

/** Letters and digits only. */
const squash = (text: string): string => text.replace(/[^\p{L}\p{N}]+/gu, '');

/**
 * The keys a name of a region is known by: in Russian (loose) and in Latin (latinKey, of the
 * Russian one too) — two regions with a key in common are one direction.
 */
function nameKeys(name: string): string[] {
  const keys = [`la:${squash(latinKey(name))}`];
  if (CYRILLIC.test(name)) keys.push(`ru:${squash(loose(name))}`);
  return keys.filter((key) => key.length > 5);
}

/** The names of a region: its own and the Latin one. */
const namesOf = (region: ResortRegion): string[] =>
  [region.name, region.latinName ?? ''].map((name) => name.trim()).filter((name) => name !== '');

/**
 * The direction of each offer of `offers`, as a key: its region joined with every region of these
 * offers it shares a name with; null — its region is unknown or no place (isPlaceRegion).
 */
export function directionKeys<T>(
  offers: readonly T[],
  factsOf: (offer: T) => ScopeFacts,
): (offer: T) => string | null {
  const parent = new Map<string, string>();
  const find = (key: string): string => {
    if (!parent.has(key)) parent.set(key, key);
    let at = key;
    while (parent.get(at) !== at) {
      const up = parent.get(parent.get(at)!)!;
      parent.set(at, up);
      at = up;
    }
    return at;
  };
  const join = (one: string, other: string): void => {
    const a = find(one);
    const b = find(other);
    if (a !== b) parent.set(b, a);
  };
  const firstKey = (offer: T): string | null => {
    const { region } = factsOf(offer);
    if (region === null || !isPlaceRegion(region.name)) return null;
    return namesOf(region).flatMap(nameKeys)[0] ?? null;
  };
  for (const offer of offers) {
    const first = firstKey(offer);
    if (first === null) continue;
    for (const key of namesOf(factsOf(offer).region!).flatMap(nameKeys)) join(first, key);
  }
  return (offer) => {
    const first = firstKey(offer);
    return first === null ? null : find(first);
  };
}

/** The names of `entries`, each once (by `key`), those of most hotels first, then by name. */
function byHotels(
  entries: readonly { name: string; hotel: string }[],
  key: (name: string) => string,
): string[] {
  const groups = new Map<string, { name: string; hotels: Set<string> }>();
  for (const entry of entries) {
    const name = entry.name.trim();
    if (name === '') continue;
    const group = groups.get(key(name)) ?? { name, hotels: new Set<string>() };
    group.hotels.add(entry.hotel);
    groups.set(key(name), group);
  }
  return [...groups.values()]
    .sort(
      (one, other) =>
        other.hotels.size - one.hotels.size ||
        (one.name < other.name ? -1 : one.name > other.name ? 1 : 0),
    )
    .map((group) => group.name);
}

/**
 * The directions of `offers`, cheapest first (by the direction of each, `keyOf`: of these offers,
 * unless the keys of more offers are given); an offer of no direction is in none.
 */
export function directionsOf<T>(
  offers: readonly T[],
  factsOf: (offer: T) => ScopeFacts,
  keyOf: (offer: T) => string | null = directionKeys(offers, factsOf),
): Direction<T>[] {
  const groups = new Map<string, T[]>();
  for (const offer of offers) {
    const key = keyOf(offer);
    if (key !== null) groups.set(key, [...(groups.get(key) ?? []), offer]);
  }
  const directions = [...groups.values()].map((own): Direction<T> => {
    const all = own.map((offer) => ({ offer, facts: factsOf(offer) }));
    const spellings = all.flatMap(({ facts }) =>
      namesOf(facts.region!).map((name) => ({ name, hotel: facts.hotel })),
    );
    const names = byHotels(spellings, normalizeName);
    const russian = names.find((name) => CYRILLIC.test(name));
    const name = russian ?? names[0]!;
    let cheapest = all[0]!;
    for (const one of all) if (one.facts.price < cheapest.facts.price) cheapest = one;
    return {
      name,
      names: [name, ...names.filter((one) => one !== name)],
      resorts: byHotels(
        all.map(({ facts }) => ({ name: facts.resort, hotel: facts.hotel })),
        loose,
      ),
      hotels: new Set(all.map(({ facts }) => facts.hotel)).size,
      cheapest: cheapest.offer,
      offers: own,
    };
  });
  return directions.sort(
    (one, other) =>
      factsOf(one.cheapest).price - factsOf(other.cheapest).price ||
      (one.name < other.name ? -1 : one.name > other.name ? 1 : 0),
  );
}

/** A word as compared: in Russian (when it is) and in Latin. */
interface Word {
  russian: string | null;
  latin: string;
}

/** The words of a text as compared: four letters and more. */
const wordsOf = (text: string): Word[] =>
  normalizeName(text)
    .split(/[^\p{L}\p{N}]+/u)
    .filter((word) => [...word].length >= 4)
    .map((word) => ({
      russian: CYRILLIC.test(word) ? loose(word) : null,
      latin: latinKey(word),
    }));

/** Two forms of one word: their start in common, endings aside («Антальи» — «Анталия»). */
function sameStart(one: string, other: string): boolean {
  const shorter = Math.min(one.length, other.length);
  let common = 0;
  while (common < shorter && one[common] === other[common]) common += 1;
  return common >= Math.max(4, shorter - 2);
}

const sameWord = (one: Word, other: Word): boolean =>
  (one.russian !== null && other.russian !== null && sameStart(one.russian, other.russian)) ||
  sameStart(one.latin, other.latin);

/** A name of words shorter than four letters («Као Лак», «Хуа Хин») is found whole in the text. */
const WHOLE_NAME_MIN = 5;
/** A match of the name of a direction counts this many times more than one of a resort. */
const NAME_WEIGHT = 100;

/**
 * The direction the customer means by `said` — its name in any spelling (Russian, Latin, the other
 * supplier's) or a resort of it, a district of a city being the city's («Султанахмет» —
 * Istanbul), in any of their forms («на Пхукет», «в Дубае», «Dubai»): the one with most words of
 * `said`; undefined — none has any («на море», «побережье»), or two have as many («Кемер или
 * Белек»: the customer has not chosen).
 */
export function matchDirection<T>(
  directions: readonly Direction<T>[],
  said: string,
): Direction<T> | undefined {
  const asked = wordsOf(said);
  const whole = [squash(loose(said)), squash(latinKey(said))];
  let best: Direction<T> | undefined;
  let most = 0;
  let tied = false;
  const hits = (spellings: readonly string[]): number => {
    const own = spellings.flatMap(wordsOf);
    const found = asked.filter((word) => own.some((one) => sameWord(word, one))).length;
    // A name of words shorter than four letters («Као Лак») is found whole, when no word is.
    if (found > 0) return found;
    for (const spelling of spellings) {
      const keys = [squash(loose(spelling)), squash(latinKey(spelling))];
      if (keys.some((key, at) => key.length >= WHOLE_NAME_MIN && whole[at]!.includes(key)))
        return 1;
    }
    return 0;
  };
  for (const direction of directions) {
    // A name of the direction outweighs a resort of another («Кемер»: the direction Kemer, not the
    // town Kemer of Antalya at another supplier; «Као Лак»: the region, not the town of Phang Nga).
    const found =
      hits([...direction.names, ...direction.resorts]) + hits(direction.names) * NAME_WEIGHT;
    if (found > most) {
      best = direction;
      most = found;
      tied = false;
    } else if (found > 0 && found === most) {
      tied = true;
    }
  }
  return tied ? undefined : best;
}

/**
 * Whether the regions of `offers` are known enough to ask the direction: at most
 * UNKNOWN_REGION_SHARE of their hotels have no direction.
 */
function regionsKnown<T>(
  offers: readonly T[],
  factsOf: (offer: T) => ScopeFacts,
  keyOf: (offer: T) => string | null,
): boolean {
  const hotels = new Set<string>();
  const placed = new Set<string>();
  for (const offer of offers) {
    const { hotel } = factsOf(offer);
    hotels.add(hotel);
    if (keyOf(offer) !== null) placed.add(hotel);
  }
  return placed.size > 0 && hotels.size - placed.size <= hotels.size * UNKNOWN_REGION_SHARE;
}

/**
 * What the AI's list of a search is made of (Scope): the direction the customer chose (`direction`,
 * else the destination when it is a direction), found among the directions of every offer; then
 * its trips over the New Year when asked (none — every trip of it, `newYearMissed`); none chosen,
 * no resort named and the offers in two directions or more — no list, the directions. The regions
 * unknown for too many hotels (regionsKnown) — no direction at all: every offer, as before.
 */
export function aiScope<T>(
  offers: readonly T[],
  factsOf: (offer: T) => ScopeFacts,
  options: ScopeOptions,
): Scope<T> {
  const spans = (offer: T): boolean => {
    const facts = factsOf(offer);
    return spansNewYear(facts.checkIn, facts.nights);
  };
  const keyOf = directionKeys(offers, factsOf);
  const known = regionsKnown(offers, factsOf, keyOf);
  // The direction asked is matched among the directions of every offer: one without a trip over
  // the New Year is still the customer's — its trips back before the holiday are listed.
  const every = known ? directionsOf(offers, factsOf, keyOf) : [];
  const chosen =
    (options.direction === null ? undefined : matchDirection(every, options.direction)) ??
    (options.destination === null ? undefined : matchDirection(every, options.destination));
  const key = chosen === undefined ? undefined : keyOf(chosen.cheapest);
  const scoped = offers.filter((offer) => key === undefined || keyOf(offer) === key);
  const inTrip = options.newYear ? scoped.filter(spans) : [];
  const newYearMissed = options.newYear && inTrip.length === 0;
  const pool = options.newYear && !newYearMissed ? inTrip : scoped;
  if (chosen === undefined && !options.resortsNamed && known) {
    const directions = directionsOf(pool, factsOf, keyOf);
    const unknown = options.direction !== null;
    if (directions.length >= 2 || (unknown && every.length >= 2)) {
      return {
        kind: 'directions',
        directions: directions.length >= 2 ? directions : every,
        newYearMissed,
        directionUnknown: unknown,
      };
    }
  }
  return {
    kind: 'offers',
    offers: pool,
    direction: chosen === undefined ? undefined : directionsOf(pool, factsOf, keyOf)[0],
    newYearMissed,
    beforeNewYear: options.newYear && !newYearMissed ? scoped.filter((offer) => !spans(offer)) : [],
  };
}

/** Whether the price before the New Year is a tenth cheaper than the list at least. */
export function cheaperBefore(price: number, listed: readonly number[]): boolean {
  return listed.length > 0 && price <= Math.min(...listed) * BEFORE_NEW_YEAR_SHARE;
}
