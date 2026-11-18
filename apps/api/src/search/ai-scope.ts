import { normalizeName, spansNewYear } from './search-plan.js';

/*
 * What of a search the AI's list is made of (stage 10, part 3; the owner's dialogue of 2026-11-18:
 * «Турция на Новый год» listed five hotels of Istanbul back before the holiday). When the customer
 * asked for the New Year — the trips that hold its night; when the offers fall into several
 * directions of the country and the customer named none — none: the AI asks which, with the price
 * «от» of each, and no list goes. A direction is a tour of a supplier with every tour it shares a
 * hotel (`hotel_key`: a twin at another supplier is the same hotel), a resort or a place with — so
 * the tours of one coast of two suppliers are one, and Istanbul and the coast of Antalya are two.
 * Pure functions.
 */

/** What the scope reads of an offer. */
export interface ScopeFacts {
  /** The hotel: its `hotel_key` (a twin at another supplier has the same). */
  hotel: string;
  /** The supplier: a tour is its own. */
  supplier: string;
  /** SAMO's name of the tour (`offers.raw.tour`); null — none. */
  tour: string | null;
  resort: string;
  checkIn: string;
  nights: number;
  /** Comparable between the offers of one search (PickCandidate's price). */
  price: number;
}

/** A direction of a search: its offers and what the customer is told of it. */
export interface Direction<T> {
  /**
   * For the customer: the place of its tour of most hotels written in Russian («TR: Стамбул из
   * Бишкека (GDS)» → «Стамбул»), else its resort of most hotels.
   */
  name: string;
  /** Its resorts, those of most hotels first. */
  resorts: string[];
  /** The names of its tours, those of most hotels first. */
  tours: string[];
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

/** The resorts of a direction the AI is told at most. */
export const DIRECTION_RESORTS = 6;
/** The price before the New Year is told when it is this share of the cheapest of the list at most. */
export const BEFORE_NEW_YEAR_SHARE = 0.9;

const CYRILLIC = /\p{Script=Cyrillic}/u;

/** A name of a place as compared: lower case, `ё` as `е`, no `ь`/`ъ`, «ия» as «я» (Анталия, Анталья). */
const loose = (name: string): string =>
  normalizeName(name).replace(/[ьъ]/gu, '').replace(/ия/gu, 'я');

/**
 * The place of a tour of SAMO, for the customer: without its country code, «Dynamic», the city of
 * the departure and what follows it, the brackets and the airline («TR: Анталия из Бишкека (GDS:
 * Pegasus Airlines прямой рейс)» → «Анталия»; «TH: Курорты Андаманского моря из Алматы (прилет
 * Пхукет) а/к Air Astana block» → «Курорты Андаманского моря»).
 */
export function tourPlace(tour: string): string {
  const named = tour
    .normalize('NFKC')
    .replace(/^\s*Dynamic\s+/iu, '')
    .replace(/^\s*[A-Z]{2,4}\s*:\s*/u, '')
    .replace(/^Dynamic\s+/iu, '')
    .replace(/\s+(?:block|gds)(?:\s+\+\d+)?\s*$/iu, '');
  return (named.split(/\s+из\s+|\s*\(|\s+[аa]\/[кk]\s+/iu)[0] ?? '').replace(/\s+/gu, ' ').trim();
}

const tourKey = (facts: ScopeFacts): string => `tour:${facts.supplier}\n${facts.tour ?? ''}`;

/**
 * The direction of each offer of `offers`, as a key: its tour joined with every tour it shares a
 * hotel, a resort or a place written in Russian with.
 */
export function directionKeys<T>(
  offers: readonly T[],
  factsOf: (offer: T) => ScopeFacts,
): (offer: T) => string {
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
  for (const offer of offers) {
    const facts = factsOf(offer);
    const tour = tourKey(facts);
    join(tour, `hotel:${facts.hotel}`);
    const resort = loose(facts.resort);
    if (resort !== '') join(tour, `resort:${resort}`);
    const place = facts.tour === null ? '' : tourPlace(facts.tour);
    if (CYRILLIC.test(place)) join(tour, `place:${loose(place)}`);
  }
  return (offer) => find(tourKey(factsOf(offer)));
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
 * unless the keys of more offers are given).
 */
export function directionsOf<T>(
  offers: readonly T[],
  factsOf: (offer: T) => ScopeFacts,
  keyOf: (offer: T) => string = directionKeys(offers, factsOf),
): Direction<T>[] {
  const groups = new Map<string, T[]>();
  for (const offer of offers) {
    const key = keyOf(offer);
    groups.set(key, [...(groups.get(key) ?? []), offer]);
  }
  const directions = [...groups.values()].map((own): Direction<T> => {
    const all = own.map((offer) => ({ offer, facts: factsOf(offer) }));
    const resorts = byHotels(
      all.map(({ facts }) => ({ name: facts.resort, hotel: facts.hotel })),
      loose,
    );
    const tours = byHotels(
      all.map(({ facts }) => ({ name: facts.tour ?? '', hotel: facts.hotel })),
      (name) => name,
    );
    const place = tours.map(tourPlace).find((one) => CYRILLIC.test(one));
    let cheapest = all[0]!;
    for (const one of all) if (one.facts.price < cheapest.facts.price) cheapest = one;
    return {
      name: place ?? resorts[0] ?? tours[0] ?? '',
      resorts,
      tours,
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

/** The words of a name as compared: four letters and more. */
const wordsOf = (text: string): string[] =>
  loose(text)
    .split(/[^\p{L}\p{N}]+/u)
    .filter((word) => word.length >= 4);

/** Two words of one place: their start in common, endings aside («Антальи» — «Анталия»). */
function sameWord(one: string, other: string): boolean {
  const shorter = Math.min(one.length, other.length);
  let common = 0;
  while (common < shorter && one[common] === other[common]) common += 1;
  return common >= Math.max(4, shorter - 2);
}

/**
 * The direction the customer means by `said` (its name, a resort, the place of a tour, in any of
 * their forms): the one with most words of `said`; undefined — none has any.
 */
export function matchDirection<T>(
  directions: readonly Direction<T>[],
  said: string,
): Direction<T> | undefined {
  const asked = wordsOf(said);
  let best: Direction<T> | undefined;
  let most = 0;
  for (const direction of directions) {
    const own = [
      direction.name,
      ...direction.resorts,
      ...direction.tours.map(tourPlace),
      // «(прилет Пхукет)»: the place the customer knows the direction by.
      ...direction.tours.flatMap((tour) =>
        [...tour.matchAll(/\(([^)]*)\)/gu)].map((one) => one[1]!),
      ),
    ].flatMap(wordsOf);
    const found = asked.filter((word) => own.some((one) => sameWord(word, one))).length;
    if (found > most) {
      best = direction;
      most = found;
    }
  }
  return best;
}

/**
 * What the AI's list of a search is made of (Scope): the direction the customer chose (`direction`,
 * else the destination when it is a direction), found among the directions of every offer; then
 * its trips over the New Year when asked (none — every trip of it, `newYearMissed`); none chosen,
 * no resort named and the offers in two directions or more — no list, the directions.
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
  // The direction asked is matched among the directions of every offer: one without a trip over
  // the New Year is still the customer's — its trips back before the holiday are listed.
  const every = directionsOf(offers, factsOf, keyOf);
  const chosen =
    (options.direction === null ? undefined : matchDirection(every, options.direction)) ??
    (options.destination === null ? undefined : matchDirection(every, options.destination));
  const key = chosen === undefined ? undefined : keyOf(chosen.cheapest);
  const scoped = offers.filter((offer) => key === undefined || keyOf(offer) === key);
  const inTrip = options.newYear ? scoped.filter(spans) : [];
  const newYearMissed = options.newYear && inTrip.length === 0;
  const pool = options.newYear && !newYearMissed ? inTrip : scoped;
  if (chosen === undefined && !options.resortsNamed) {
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
