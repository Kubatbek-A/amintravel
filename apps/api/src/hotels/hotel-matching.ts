import { normalizeName } from '../search/search-plan.js';
import { starsOf } from '../search/search-results.js';

/*
 * The matching of the hotels of two suppliers (stage 6, part 5c; the owner's decision 1): nearly
 * every hotel is sold by both, under names that differ in case, stars, «Hotel»/«Resort», a former
 * name in brackets («ex.»), the order of the words or a town appended. A hotel of a supplier
 * without pages (Crystal Bay) is paired with a hotel of the supplier with the pages (Kompas) of
 * the same country by the keys of their names, then checked by the stars, the resort and the
 * coordinates when the catalogs have them. Part 5f: the copies of one hotel inside a catalog
 * (Kompas lists a hotel two or three times — «Annova Nha Trang Hotel,», «Annova Nha Trang
 * Hotel*») collapse to one representative (groupCopies); the place words of a country and which
 * resorts are one area are learnt from the pairs made so far (MatchingKnowledge), nothing is
 * hard-coded per country. Pure functions over rows of the catalogs; HotelMatches reads the rows
 * and writes the pairs.
 */

/** A hotel of a catalog as the matching reads it. */
export interface CatalogHotel {
  supplierId: string;
  externalId: string;
  name: string;
  latinName: string | null;
  /** The category as the supplier writes it (`*****`, `4*`, `3*+`); null when it has none. */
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
/**
 * The same strict name; the same loose name (enough by itself); the same core name (enough only
 * with the same area). A tier is MATCH_GAP above the next even with the area added.
 */
export const STRICT_SCORE = 1;
export const LOOSE_SCORE = 0.85;
export const CORE_SCORE = 0.8;
/** The same area (or resort) and coordinates within NEAR_KM add this; another area takes AREA_PENALTY. */
export const AREA_BONUS = 0.05;
export const AREA_PENALTY = 0.1;
/** Two hotels this close are the same place; farther than FAR_KM they are not. */
export const NEAR_KM = 1;
export const FAR_KM = 5;
/** A loose key shorter than this tells nothing («rixos»): only the strict key is compared. */
export const LOOSE_KEY_MIN = 6;
/** A core key shorter than this tells nothing («boss»); «daisy», «venue», «lamer» pass — with the area. */
export const CORE_KEY_MIN = 5;
/** A strict key shorter than this is not a name. */
const STRICT_KEY_MIN = 3;
/** A word two paired names differ by, seen in this many pairs of a country, is a place word there. */
export const PLACE_WORD_MIN_PAIRS = 2;
/**
 * A word in PLACE_WORD_SHARE of the names of a resort of PLACE_WORD_RESORT_MIN hotels or more
 * (both catalogs) is a place word of its country: the town a supplier appends («phu», «quoc» on
 * Phu Quoc, «nha», «trang» in Nha Trang — measured on 2026-10-28; a chain, «vinpearl», stays under
 * the share). The pairs alone teach none: a pair is made only when the names agree.
 */
export const PLACE_WORD_RESORT_MIN = 20;
export const PLACE_WORD_SHARE = 0.25;
/** Two resorts seen together (the copies of a hotel, a pair) this many times are one area. */
export const AREA_EDGE_MIN = 2;
/** The copies of a hotel in one catalog may differ in stars by this much («3*» and «4*»). */
export const COPY_STARS_TOLERANCE = 1;

/** «(ex. Hyatt Regency)», «ex Sea View», «бывш. …», «former …», «ранее …»: the former name. */
const FORMER_NAME = /(?:^|[\s([])+(?:ex\.?|бывш\.?|former(?:ly)?|ранее)\s+([^)\]]+)[)\]]?/giu;
/** The stars in a name: «4*», «5 *», «(*****)», «4+*». */
const STARS = /[1-5]\s*\*+\+?|\*+/g;
/** The words every hotel may have in its name; dropped from the loose and core keys. */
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
const NO_WORDS: ReadonlySet<string> = new Set();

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

/** The words of a name that tell hotels apart: lower case, without stars and the filler, in order. */
export function nameWords(text: string): string[] {
  return text
    .normalize('NFKC')
    .toLowerCase()
    .replace(STARS, ' ')
    .split(/[^\p{L}\p{N}]+/u)
    .filter((word) => word !== '' && !FILLER.has(word));
}

/** The strict key without the words everyone has («palmyphuquoc»); undefined when too short. */
export function looseKey(text: string): string | undefined {
  const key = nameWords(text).join('');
  return key.length >= LOOSE_KEY_MIN ? key : undefined;
}

/**
 * The loose key without the place words of the country, its words in one order («lamer» for
 * «La Mer Phu Quoc Resort» and «La Mer Resort»; «champtonnhatrang» for «Champton Hotel Nha Trang»
 * and «Champton Nha Trang Hotel»); undefined when too short.
 */
export function coreKey(
  text: string,
  placeWords: ReadonlySet<string> = NO_WORDS,
): string | undefined {
  const key = nameWords(text)
    .filter((word) => !placeWords.has(word))
    .sort()
    .join('');
  return key.length >= CORE_KEY_MIN ? key : undefined;
}

export interface NameKeys {
  strict: Set<string>;
  loose: Set<string>;
  core: Set<string>;
}

/** Every key of a hotel: of its name, its Latin name and their former names. */
export function hotelNameKeys(
  name: string,
  latinName?: string | null,
  placeWords: ReadonlySet<string> = NO_WORDS,
): NameKeys {
  const keys: NameKeys = { strict: new Set(), loose: new Set(), core: new Set() };
  for (const source of [name, latinName ?? '']) {
    for (const variant of nameVariants(source)) {
      const strict = strictKey(variant);
      if (strict.length >= STRICT_KEY_MIN) keys.strict.add(strict);
      const loose = looseKey(variant);
      if (loose !== undefined) keys.loose.add(loose);
      const core = coreKey(variant, placeWords);
      if (core !== undefined) keys.core.add(core);
    }
  }
  return keys;
}

/**
 * Whether the page of a hotel at Kompas (its heading's name and stars) is of the hotel of the
 * catalog: a key of the names the same; or, when the stars do not differ (unknown on either side
 * agrees), the same words that tell hotels apart in any order — the core key, «hotel», «resort»,
 * «spa» aside («Sanya Harman Resort» for «Harman Hotel Sanya», live on 2026-11-23: stage 10, part
 * 23) — or one loose key the other's beginning — the site adds the town to the name («Milana
 * Beach Resort & Spa Phu Quoc» for «Milana Beach Resort & Spa», live on 2026-10-28). Only a page
 * of the site map is asked: a page a price of Kompas named is the hotel's (KompasPages).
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
  if ([...theirs.core].some((key) => mine.core.has(key))) return true;
  return [...theirs.loose].some((key) =>
    [...mine.loose].some((other) => key.startsWith(other) || other.startsWith(key)),
  );
}

export interface StarsRange {
  from: number;
  to: number;
}

/** The stars a category admits: «4*», «****», «4» — 4 to 4; «3*+», «3+» — 3 to 4; none for «HV-1». */
export function starsRange(category: string | null | undefined): StarsRange | undefined {
  const stars = starsOf(category ?? undefined);
  if (stars === null) return undefined;
  const plus = /^\s*[1-5]\s*\*?\s*\+/u.test(category ?? '');
  return { from: stars, to: plus ? Math.min(5, stars + 1) : stars };
}

/**
 * Whether two categories may be one hotel's: unknown on either side agrees; otherwise the ranges
 * meet, `tolerance` stars apart at most.
 */
export function starsAgree(one: string | null, other: string | null, tolerance = 0): boolean {
  const mine = starsRange(one);
  const theirs = starsRange(other);
  if (mine === undefined || theirs === undefined) return true;
  return mine.from <= theirs.to + tolerance && theirs.from <= mine.to + tolerance;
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

/** The copies of one hotel in one catalog and the one that stands for them. */
export interface CopyGroup {
  representative: CatalogHotel;
  copies: CatalogHotel[];
}

const NUMERIC = /^\d+$/u;
const compareText = (one: string, other: string): number =>
  one < other ? -1 : one > other ? 1 : 0;

/** Ids in order: two numbers by value, otherwise as text; the smaller first. */
export function compareIds(one: string, other: string): number {
  if (NUMERIC.test(one) && NUMERIC.test(other))
    return one.length - other.length || compareText(one, other);
  return compareText(one, other);
}

/**
 * The copies of one hotel inside one catalog: the same country and the same strict key of the
 * current name («Famiana Resort & Spa Phu Quoc», «… Phu Quoc#», «… Phu Quoc,»), the stars within
 * COPY_STARS_TOLERANCE of the representative's (unknown agrees); the resorts may differ (a town
 * and its island, two spellings). The representative is the copy of the greatest `weight` (the
 * page, the links, the coordinates — HotelMatches), then the smaller id: the same every night
 * while nothing changes. Groups in the order of the catalog; a hotel alone is no group.
 */
export function groupCopies(
  hotels: readonly CatalogHotel[],
  weight: (hotel: CatalogHotel) => number,
): CopyGroup[] {
  const buckets = new Map<string, CatalogHotel[]>();
  for (const hotel of hotels) {
    const key = strictKey(nameVariants(hotel.name)[0] ?? '');
    if (key.length < STRICT_KEY_MIN) continue;
    const bucket = `${normalizeName(hotel.country)}\n${key}`;
    const found = buckets.get(bucket);
    if (found === undefined) buckets.set(bucket, [hotel]);
    else found.push(hotel);
  }
  const groups: CopyGroup[] = [];
  for (const bucket of buckets.values()) {
    if (bucket.length < 2) continue;
    const [representative, ...rest] = [...bucket].sort(
      (one, other) => weight(other) - weight(one) || compareIds(one.externalId, other.externalId),
    );
    if (representative === undefined) continue;
    const copies = rest.filter((copy) =>
      starsAgree(representative.stars, copy.stars, COPY_STARS_TOLERANCE),
    );
    if (copies.length > 0) groups.push({ representative, copies });
  }
  return groups;
}

/** A pair made before: what the matching learns from. */
export interface HotelPair {
  hotel: CatalogHotel;
  twin: CatalogHotel;
}

/** The words of the current name of a hotel (its former names aside) and of its Latin name. */
const currentWords = (hotel: CatalogHotel): Set<string> => {
  const words = new Set<string>();
  for (const source of [hotel.name, hotel.latinName ?? '']) {
    const [current] = nameVariants(source);
    if (current === undefined) continue;
    for (const word of nameWords(current)) if (word.length >= 2) words.add(word);
  }
  return words;
};

/** The place words of the countries of `catalog` by their resorts (PLACE_WORD_SHARE), by country. */
function placeWordsOfCatalog(catalog: readonly CatalogHotel[]): Map<string, Set<string>> {
  const resorts = new Map<
    string,
    { country: string; hotels: number; words: Map<string, number> }
  >();
  for (const hotel of catalog) {
    if (hotel.resort === null) continue;
    const country = normalizeName(hotel.country);
    const key = `${country}\n${normalizeName(hotel.resort)}`;
    let resort = resorts.get(key);
    if (resort === undefined) {
      resort = { country, hotels: 0, words: new Map() };
      resorts.set(key, resort);
    }
    resort.hotels += 1;
    for (const word of currentWords(hotel))
      resort.words.set(word, (resort.words.get(word) ?? 0) + 1);
  }
  const found = new Map<string, Set<string>>();
  for (const { country, hotels, words } of resorts.values()) {
    if (hotels < PLACE_WORD_RESORT_MIN) continue;
    for (const [word, count] of words) {
      if (count / hotels < PLACE_WORD_SHARE) continue;
      let known = found.get(country);
      if (known === undefined) {
        known = new Set();
        found.set(country, known);
      }
      known.add(word);
    }
  }
  return found;
}

/**
 * What the pairs made so far and the copies teach the matching, by country. Place words: the
 * words two paired names differ by («Milana Beach Resort & Spa» and «Milana Beach Resort & Spa
 * Phu Quoc» — «phu», «quoc»), seen in PLACE_WORD_MIN_PAIRS pairs; a core key is a name without
 * them. Areas: two resorts seen together AREA_EDGE_MIN times — the resorts of a hotel's copies
 * («Duong To» and «Фукуок»), the resorts of a pair («Куа Дуонг» and «Cua Duong») — are one area;
 * a resort seen with none is an area of its own. Learnt again every night from the rows.
 */
export class MatchingKnowledge {
  /** The place words of a country, by `normalizeName` of the country. */
  readonly #placeWords = new Map<string, Set<string>>();
  /** The parent of a resort (`country\nresort`) in the forest of the areas; a root is its own. */
  readonly #parent = new Map<string, string>();

  static learn(
    pairs: readonly HotelPair[],
    copies: readonly CopyGroup[],
    catalog: readonly CatalogHotel[] = [],
  ): MatchingKnowledge {
    const knowledge = new MatchingKnowledge();
    const wordCounts = new Map<string, Map<string, number>>();
    const edgeCounts = new Map<string, number>();
    const countEdges = (country: string, resorts: readonly (string | null)[]) => {
      const names = [
        ...new Set(resorts.filter((resort) => resort !== null).map(normalizeName)),
      ].sort();
      for (const [index, one] of names.entries()) {
        for (const other of names.slice(index + 1)) {
          const edge = `${country}\n${one}\n${other}`;
          edgeCounts.set(edge, (edgeCounts.get(edge) ?? 0) + 1);
        }
      }
    };
    for (const { hotel, twin } of pairs) {
      const country = normalizeName(twin.country);
      const mine = currentWords(hotel);
      const theirs = currentWords(twin);
      let counts = wordCounts.get(country);
      if (counts === undefined) {
        counts = new Map();
        wordCounts.set(country, counts);
      }
      for (const word of [...mine, ...theirs]) {
        if (mine.has(word) && theirs.has(word)) continue;
        counts.set(word, (counts.get(word) ?? 0) + 1);
      }
      countEdges(country, [hotel.resort, twin.resort]);
    }
    for (const group of copies) {
      countEdges(
        normalizeName(group.representative.country),
        [group.representative, ...group.copies].map((hotel) => hotel.resort),
      );
    }
    for (const [country, counts] of wordCounts) {
      const words = new Set(
        [...counts].filter(([, count]) => count >= PLACE_WORD_MIN_PAIRS).map(([word]) => word),
      );
      if (words.size > 0) knowledge.#placeWords.set(country, words);
    }
    for (const [country, words] of placeWordsOfCatalog(catalog)) {
      const known = knowledge.#placeWords.get(country);
      if (known === undefined) knowledge.#placeWords.set(country, words);
      else for (const word of words) known.add(word);
    }
    for (const [edge, count] of edgeCounts) {
      if (count < AREA_EDGE_MIN) continue;
      const [country, one, other] = edge.split('\n');
      knowledge.#union(`${country}\n${one}`, `${country}\n${other}`);
    }
    return knowledge;
  }

  /** The words a supplier adds to the names of the hotels of a country. */
  placeWords(country: string): ReadonlySet<string> {
    return this.#placeWords.get(normalizeName(country)) ?? NO_WORDS;
  }

  /**
   * Whether two resorts of a country are one area: the same name, or joined by the pairs and the
   * copies; false when neither (a resort seen with none is its own area); undefined when either
   * is unknown.
   */
  sameArea(country: string, one: string | null, other: string | null): boolean | undefined {
    if (one === null || other === null) return undefined;
    const mine = normalizeName(one);
    const theirs = normalizeName(other);
    if (mine === theirs) return true;
    const prefix = normalizeName(country);
    return this.#find(`${prefix}\n${mine}`) === this.#find(`${prefix}\n${theirs}`);
  }

  /** How much was learnt: the place words over the countries, the areas of two resorts or more. */
  summary(): { placeWords: number; areas: number } {
    let placeWords = 0;
    for (const words of this.#placeWords.values()) placeWords += words.size;
    const roots = new Set<string>();
    for (const node of this.#parent.keys()) roots.add(this.#find(node));
    return { placeWords, areas: roots.size };
  }

  #find(node: string): string {
    let root = node;
    for (
      let parent = this.#parent.get(root);
      parent !== undefined && parent !== root;
      parent = this.#parent.get(root)
    ) {
      root = parent;
    }
    return root;
  }

  #union(one: string, other: string): void {
    if (!this.#parent.has(one)) this.#parent.set(one, one);
    if (!this.#parent.has(other)) this.#parent.set(other, other);
    const mine = this.#find(one);
    const theirs = this.#find(other);
    if (mine !== theirs) this.#parent.set(mine, theirs);
  }
}

/** Nothing learnt yet: the strict and the loose keys, the resorts by name. */
export const NO_KNOWLEDGE = MatchingKnowledge.learn([], []);

/**
 * How sure it is that `twin` is `hotel`: STRICT_SCORE for the same strict name, LOOSE_SCORE for
 * the same loose name, CORE_SCORE for the same core name, 0 for another name; 0 when the stars
 * disagree (starsAgree), or both have coordinates and are farther apart than FAR_KM; +AREA_BONUS
 * for coordinates within NEAR_KM; +AREA_BONUS for the same area (or resort), −AREA_PENALTY for
 * another one (MatchingKnowledge.sameArea). Two decimals, at most 1.
 */
export function scoreTwin(
  hotel: CatalogHotel,
  hotelKeys: NameKeys,
  twin: CatalogHotel,
  twinKeys: NameKeys,
  knowledge: MatchingKnowledge = NO_KNOWLEDGE,
): number {
  let score: number;
  if (hasCommon(hotelKeys.strict, twinKeys.strict)) score = STRICT_SCORE;
  else if (hasCommon(hotelKeys.loose, twinKeys.loose)) score = LOOSE_SCORE;
  else if (hasCommon(hotelKeys.core, twinKeys.core)) score = CORE_SCORE;
  else return 0;
  if (!starsAgree(hotel.stars, twin.stars)) return 0;
  const here = placeOf(hotel);
  const there = placeOf(twin);
  if (here !== undefined && there !== undefined) {
    const km = distanceKm(here, there);
    if (km > FAR_KM) return 0;
    if (km <= NEAR_KM) score += AREA_BONUS;
  }
  const area = knowledge.sameArea(twin.country, hotel.resort, twin.resort);
  if (area !== undefined) score += area ? AREA_BONUS : -AREA_PENALTY;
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
  readonly #byCore = new Map<string, IndexedTwin[]>();

  constructor(private readonly placeWords: ReadonlySet<string>) {}

  add(twin: CatalogHotel): void {
    const entry = { twin, keys: hotelNameKeys(twin.name, twin.latinName, this.placeWords) };
    for (const key of entry.keys.strict) this.#put(this.#byStrict, key, entry);
    for (const key of entry.keys.loose) this.#put(this.#byLoose, key, entry);
    for (const key of entry.keys.core) this.#put(this.#byCore, key, entry);
  }

  /** The twins that share a key with `keys`, each once. */
  candidates(keys: NameKeys): IndexedTwin[] {
    const found = new Map<string, IndexedTwin>();
    for (const key of keys.strict)
      for (const entry of this.#byStrict.get(key) ?? []) found.set(entry.twin.externalId, entry);
    for (const key of keys.loose)
      for (const entry of this.#byLoose.get(key) ?? []) found.set(entry.twin.externalId, entry);
    for (const key of keys.core)
      for (const entry of this.#byCore.get(key) ?? []) found.set(entry.twin.externalId, entry);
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
 * the names (with the place words of the country dropped from the core keys), scored by
 * `scoreTwin`; a pair when exactly one candidate reaches MATCH_ACCEPT, or the best is MATCH_GAP
 * above the second. `twins` are the representatives: the copies of a hotel are collapsed before
 * (groupCopies). The order of `hotels` is the order of the pairs.
 */
export function matchHotels(
  hotels: readonly CatalogHotel[],
  twins: readonly CatalogHotel[],
  knowledge: MatchingKnowledge = NO_KNOWLEDGE,
): HotelMatchingOutcome {
  const byCountry = new Map<string, TwinIndex>();
  for (const twin of twins) {
    const country = normalizeName(twin.country);
    let index = byCountry.get(country);
    if (index === undefined) {
      index = new TwinIndex(knowledge.placeWords(country));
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
    const keys = hotelNameKeys(hotel.name, hotel.latinName, knowledge.placeWords(country));
    const scored = index
      .candidates(keys)
      .map((entry) => ({
        twin: entry.twin,
        score: scoreTwin(hotel, keys, entry.twin, entry.keys, knowledge),
      }))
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
