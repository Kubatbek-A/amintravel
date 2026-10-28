import { normalizeName } from '../search/search-plan.js';
import { starsOf } from '../search/search-results.js';

/*
 * The matching of the hotels of two suppliers (stage 6, part 5c; the owner's decision 1): nearly
 * every hotel is sold by both, under names that differ in case, stars, «Hotel»/«Resort», a former
 * name in brackets («ex.») or a town appended. A hotel of a supplier without pages (Crystal Bay) is
 * paired with a hotel of the supplier with the pages (Kompas) of the same country by the keys of
 * their names, then checked by the stars, the resort and the coordinates when the catalogs have
 * them. Pure functions over rows of the catalogs; HotelMatches reads the rows and writes the pairs.
 */

/** A hotel of a catalog as the matching reads it. */
export interface CatalogHotel {
  supplierId: string;
  externalId: string;
  name: string;
  latinName: string | null;
  /** The category as the supplier writes it (`*****`, `4*`); null when it has none. */
  stars: string | null;
  /** The name of the country in the catalog; compared by `normalizeName`. */
  country: string;
  /** The name of the resort; null when the catalog has none. */
  resort: string | null;
  latitude: number | null;
  longitude: number | null;
}

export interface HotelMatchFound {
  hotel: CatalogHotel;
  twin: CatalogHotel;
  /** 0 to 1, two decimals. */
  score: number;
}

export interface HotelMatchingOutcome {
  matched: HotelMatchFound[];
  /** Hotels with two candidates alike: left for a later day (or forever). */
  ambiguous: number;
  /** Hotels with no candidate good enough. */
  unmatched: number;
  /** Countries of the hotels the other supplier has no hotel in. */
  countriesWithoutTwin: number;
}

/** A pair is written from this score; a second candidate this far below the first is ignored. */
export const MATCH_ACCEPT = 0.85;
export const MATCH_GAP = 0.1;
/** Two hotels this close are the same place; farther than FAR_KM they are not. */
export const NEAR_KM = 1;
export const FAR_KM = 5;
/** A loose key shorter than this tells nothing («rixos»): only the strict key is compared. */
export const LOOSE_KEY_MIN = 6;
/** A strict key shorter than this is not a name. */
const STRICT_KEY_MIN = 3;

/** «(ex. Hyatt Regency)», «ex Sea View», «бывш. …», «former …», «ранее …»: the former name. */
const FORMER_NAME = /(?:^|[\s([])+(?:ex\.?|бывш\.?|former(?:ly)?|ранее)\s+([^)\]]+)[)\]]?/giu;
/** The stars in a name: «4*», «5 *», «(*****)», «4+*». */
const STARS = /[1-5]\s*\*+\+?|\*+/g;
/** The words every hotel may have in its name; dropped from the loose key. */
const FILLER = new Set([
  'hotel',
  'hotels',
  'resort',
  'resorts',
  'spa',
  'the',
  'and',
  'amp',
  'отель',
]);

/** The name without its former name, then the former names: each a name of its own. */
export function nameVariants(name: string): string[] {
  const former: string[] = [];
  const current = name.replace(FORMER_NAME, (_whole: string, alias: string) => {
    former.push(alias);
    return ' ';
  });
  return [current, ...former]
    .map((text) => text.replace(/\s+/g, ' ').trim())
    .filter((text) => text !== '');
}

/** The name as letters and digits only, lower case, without stars: «thepalmyphuquocresortspa». */
export function strictKey(text: string): string {
  return text
    .normalize('NFKC')
    .toLowerCase()
    .replace(STARS, ' ')
    .replace(/[^\p{L}\p{N}]+/gu, '');
}

/** The strict key without the words everyone has («palmyphuquoc»); undefined when too short. */
export function looseKey(text: string): string | undefined {
  const key = text
    .normalize('NFKC')
    .toLowerCase()
    .replace(STARS, ' ')
    .split(/[^\p{L}\p{N}]+/u)
    .filter((word) => word !== '' && !FILLER.has(word))
    .join('');
  return key.length >= LOOSE_KEY_MIN ? key : undefined;
}

export interface NameKeys {
  strict: Set<string>;
  loose: Set<string>;
}

/** Every key of a hotel: of its name, its Latin name and their former names. */
export function hotelNameKeys(name: string, latinName?: string | null): NameKeys {
  const keys: NameKeys = { strict: new Set(), loose: new Set() };
  for (const source of [name, latinName ?? '']) {
    for (const variant of nameVariants(source)) {
      const strict = strictKey(variant);
      if (strict.length >= STRICT_KEY_MIN) keys.strict.add(strict);
      const loose = looseKey(variant);
      if (loose !== undefined) keys.loose.add(loose);
    }
  }
  return keys;
}

/**
 * Whether the page of a hotel at Kompas (its heading's name and stars) is of the hotel of the
 * catalog: a key of the names the same, or one loose key the other's beginning — the site adds
 * the town to the name («Milana Beach Resort & Spa Phu Quoc» for «Milana Beach Resort & Spa»,
 * live on 2026-10-28) — when the stars do not differ (unknown on either side agrees).
 */
export function pageIsOfHotel(
  ours: { name: string; latinName: string | null; stars: string | null },
  page: { name: string; stars: number | null },
): boolean {
  const mine = hotelNameKeys(ours.name, ours.latinName);
  const theirs = hotelNameKeys(page.name);
  if ([...theirs.strict].some((key) => mine.strict.has(key))) return true;
  if ([...theirs.loose].some((key) => mine.loose.has(key))) return true;
  const ourStars = /[1-5]/.exec(ours.stars ?? '')?.[0];
  if (ourStars !== undefined && page.stars !== null && Number(ourStars) !== page.stars)
    return false;
  return [...theirs.loose].some((key) =>
    [...mine.loose].some((other) => key.startsWith(other) || other.startsWith(key)),
  );
}

interface Place {
  latitude: number;
  longitude: number;
}

/** The distance between two places on the globe, in kilometres (the haversine formula). */
export function distanceKm(one: Place, other: Place): number {
  const toRadians = (degrees: number) => (degrees * Math.PI) / 180;
  const dLat = toRadians(other.latitude - one.latitude);
  const dLon = toRadians(other.longitude - one.longitude);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRadians(one.latitude)) *
      Math.cos(toRadians(other.latitude)) *
      Math.sin(dLon / 2) ** 2;
  return 2 * 6_371 * Math.asin(Math.min(1, Math.sqrt(a)));
}

const placeOf = (hotel: CatalogHotel): Place | undefined =>
  hotel.latitude === null || hotel.longitude === null
    ? undefined
    : { latitude: hotel.latitude, longitude: hotel.longitude };

const hasCommon = (one: Set<string>, other: Set<string>): boolean =>
  [...one].some((key) => other.has(key));

/**
 * How sure it is that `twin` is `hotel`: 1 for the same strict name, 0.9 for the same loose name,
 * 0 for another name; 0 when the stars of both are known and differ, or both have coordinates and
 * are farther apart than FAR_KM; +0.05 for coordinates within NEAR_KM; +0.05 for the same resort,
 * −0.1 for a different one. Two decimals, at most 1.
 */
export function scoreTwin(
  hotel: CatalogHotel,
  hotelKeys: NameKeys,
  twin: CatalogHotel,
  twinKeys: NameKeys,
): number {
  let score: number;
  if (hasCommon(hotelKeys.strict, twinKeys.strict)) score = 1;
  else if (hasCommon(hotelKeys.loose, twinKeys.loose)) score = 0.9;
  else return 0;
  const hotelStars = starsOf(hotel.stars ?? undefined);
  const twinStars = starsOf(twin.stars ?? undefined);
  if (hotelStars !== null && twinStars !== null && hotelStars !== twinStars) return 0;
  const here = placeOf(hotel);
  const there = placeOf(twin);
  if (here !== undefined && there !== undefined) {
    const km = distanceKm(here, there);
    if (km > FAR_KM) return 0;
    if (km <= NEAR_KM) score += 0.05;
  }
  if (hotel.resort !== null && twin.resort !== null) {
    score += normalizeName(hotel.resort) === normalizeName(twin.resort) ? 0.05 : -0.1;
  }
  return Math.min(1, Math.round(score * 100) / 100);
}

interface IndexedTwin {
  twin: CatalogHotel;
  keys: NameKeys;
}

/** The twins of a country by the keys of their names: the candidates of a hotel in one lookup. */
class TwinIndex {
  readonly #byStrict = new Map<string, IndexedTwin[]>();
  readonly #byLoose = new Map<string, IndexedTwin[]>();

  add(twin: CatalogHotel): void {
    const entry = { twin, keys: hotelNameKeys(twin.name, twin.latinName) };
    for (const key of entry.keys.strict) this.#put(this.#byStrict, key, entry);
    for (const key of entry.keys.loose) this.#put(this.#byLoose, key, entry);
  }

  /** The twins that share a key with `keys`, each once. */
  candidates(keys: NameKeys): IndexedTwin[] {
    const found = new Map<string, IndexedTwin>();
    for (const key of keys.strict)
      for (const entry of this.#byStrict.get(key) ?? []) found.set(entry.twin.externalId, entry);
    for (const key of keys.loose)
      for (const entry of this.#byLoose.get(key) ?? []) found.set(entry.twin.externalId, entry);
    return [...found.values()];
  }

  #put(index: Map<string, IndexedTwin[]>, key: string, entry: IndexedTwin): void {
    const entries = index.get(key);
    if (entries === undefined) index.set(key, [entry]);
    else entries.push(entry);
  }
}

/**
 * Pairs each of `hotels` with one of `twins` of the same country: the candidates by the keys of
 * the names, scored by `scoreTwin`; a pair when exactly one candidate reaches MATCH_ACCEPT, or the
 * best is MATCH_GAP above the second. The order of `hotels` is the order of the pairs.
 */
export function matchHotels(
  hotels: readonly CatalogHotel[],
  twins: readonly CatalogHotel[],
): HotelMatchingOutcome {
  const byCountry = new Map<string, TwinIndex>();
  for (const twin of twins) {
    const country = normalizeName(twin.country);
    let index = byCountry.get(country);
    if (index === undefined) {
      index = new TwinIndex();
      byCountry.set(country, index);
    }
    index.add(twin);
  }
  const outcome: HotelMatchingOutcome = {
    matched: [],
    ambiguous: 0,
    unmatched: 0,
    countriesWithoutTwin: 0,
  };
  const missingCountries = new Set<string>();
  for (const hotel of hotels) {
    const country = normalizeName(hotel.country);
    const index = byCountry.get(country);
    if (index === undefined) {
      missingCountries.add(country);
      outcome.unmatched += 1;
      continue;
    }
    const keys = hotelNameKeys(hotel.name, hotel.latinName);
    const scored = index
      .candidates(keys)
      .map((entry) => ({ twin: entry.twin, score: scoreTwin(hotel, keys, entry.twin, entry.keys) }))
      .filter((candidate) => candidate.score >= MATCH_ACCEPT)
      .sort((one, other) => other.score - one.score);
    const [best, second] = scored;
    if (best === undefined) {
      outcome.unmatched += 1;
    } else if (second !== undefined && best.score - second.score < MATCH_GAP) {
      outcome.ambiguous += 1;
    } else {
      outcome.matched.push({ hotel, twin: best.twin, score: best.score });
    }
  }
  outcome.countriesWithoutTwin = missingCountries.size;
  return outcome;
}
