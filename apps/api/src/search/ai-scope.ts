import {
  type DirectionName,
  MEAL_CLASSES,
  type MealClass,
  namesByCommas,
  parseMealRules,
  SETTINGS,
} from '@amin/contracts';
import { type DateWindow, holdsOccasion, normalizeName, spansNewYear } from './search-plan.js';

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
 * is unknown has none; when too many are, no direction is asked at all. Stage 10, part 4: the meal
 * of a rule of the agency (`search.defaultMeals`) in the directions it names when the customer
 * named none; no question of more directions than it holds (DIRECTIONS_SHOWN) or of a country the
 * owner listed (`search.noDirectionCountries`). Pure functions.
 */

/** The region of a resort in its supplier's catalog (`supplier_resorts.region_*`). */
export interface ResortRegion {
  name: string;
  latinName: string | null;
  /**
   * Renamed by `search.directionNames` (stage 10, part 12): the supplier's name of the region, for
   * the comparison only (a rule of `search.defaultMeals` written with it) — never shown.
   */
  supplierName?: string;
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
  /**
   * The class of its meal (stage 10, part 4: mealClassOf — the meal group of the supplier, else its
   * meal); null or none — not understood: no meal of a rule.
   */
  mealClass?: MealClass | null;
}

/**
 * The rule of the meal of the list (stage 10, part 4: a rule of `search.defaultMeals` of the
 * country, the customer having named no meal): the names of its directions — none, every
 * direction of the country — and the classes of meal it takes.
 */
export interface MealScope {
  places: readonly string[];
  meals: readonly MealClass[];
}

/** A direction of a search: its offers and what the customer is told of it. */
export interface Direction<T> {
  /** For the customer: the name of its region in Russian, else in Latin («Dubai»). */
  name: string;
  /** Every name of its region — of each supplier, in Russian and in Latin —, `name` first. */
  names: string[];
  /**
   * The suppliers' names of its regions renamed by `search.directionNames` (stage 10, part 12):
   * what the customer's words and the rules are compared with too; never shown. None — absent.
   */
  sourceNames?: string[];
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
  /**
   * The days the trip must hold (`search_tours.must_include`, stage 10, part 16: holdsOccasion), in
   * place of the New Year's; none — `newYear`.
   */
  occasion?: DateWindow | null;
  /** The direction the customer chose (`search_tours.direction`); null — none. */
  direction: string | null;
  /** The destination the model names the list by: a direction too, when it is one of them. */
  destination: string | null;
  /** The customer named resorts: the search asked only them, no direction is asked. */
  resortsNamed: boolean;
  /**
   * The rules of the meal of the list (stage 10, part 4: mealRulesOf); none — the offers of any
   * meal.
   */
  meals?: readonly MealScope[] | null;
  /** False — the country is one the owner asked no direction of (stage 10, part 4). */
  askDirection?: boolean;
  /** The directions a question names at most (`search.directionsShown`); none — DIRECTIONS_SHOWN. */
  directionsShown?: number;
}

/**
 * The list's offers (`offers`): of the direction chosen (`direction`, none — every direction), the
 * trips over the New Year when asked, and the departures back before the holiday of that direction
 * (`beforeNewYear`: their cheapest may be told; stage 10, part 16 — of any `occasion` as well,
 * and those after it); `newYearMissed` — none holds the New Year (the occasion), the
 * trips before it are listed; stage 10, part 4: `mealWidened` — a direction of the rule of the
 * meal had none of it, its offers of any meal are listed; `mealRuled` — the hotels listed by the
 * meal of the rule (a family's study takes their variants of it only), each with the meals of its
 * rule; `mealTold` — the meals of the rules that were applied, kept or widened. Or no list (`directions`):
 * the directions the AI asks the customer to choose from, cheapest first; `directionUnknown` — the
 * direction passed is none of them.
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
      mealWidened: boolean;
      mealRuled: ReadonlyMap<string, readonly MealClass[]>;
      mealTold: readonly MealClass[];
      /**
       * The occasion missed in the direction chosen (stage 10, part 16): the other directions whose
       * trips hold it, cheapest first.
       */
      elsewhere: Direction<T>[];
    };

/**
 * The directions the customer is asked to choose from at most; more — no question, the list of the
 * country (stage 10, part 4 — the owner's decision (а) of 2026-11-18: Sri Lanka has 37 regions).
 */
export const DIRECTIONS_SHOWN = SETTINGS['search.directionsShown'].default;
/**
 * More of the hotels of a search than this share without a known region (the catalog not synced
 * since the regions came, a supplier without them, a region of no place) — no direction is asked:
 * the list is of every offer, as before.
 */
export const UNKNOWN_REGION_SHARE = 0.2;
/** The price before the New Year is told when it is this share of the cheapest of the list at most. */
export const BEFORE_NEW_YEAR_SHARE = (100 - SETTINGS['search.beforeNewYearPercent'].default) / 100;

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

/**
 * Whether two names are of one place or country (stage 10, part 4: the countries and directions of
 * the settings): the same letters in Russian as compared (loose: «Аланья» — «Алания») or in Latin
 * (latinKey: «Dubai» — «Дубай»), case, spaces and marks aside («Шри Ланка» — «Шри-Ланка»).
 */
export function namesAgree(one: string, other: string): boolean {
  const keys = (name: string) => [squash(loose(name)), squash(latinKey(name))];
  const [a, b] = [keys(one), keys(other)];
  return a.some((key, at) => key !== '' && key === b[at]);
}

/**
 * The name of the place `name` of a supplier for the customer (stage 10, part 11:
 * `search.directionNames`): the customer's of the first pair whose name of the supplier is it
 * (namesAgree: «ALANIA» is «Alania»); undefined — none.
 */
export function customerPlaceName(
  names: readonly DirectionName[],
  name: string,
): string | undefined {
  return names.find((one) => namesAgree(one.supplier, name))?.customer;
}

/**
 * What a place said is compared with (stage 10, part 12: «Phu Quoc = Фукуок» — the model passes
 * «Фукуок», the catalogs know «Phu Quoc»): `said`, then the supplier's name of every pair of
 * `search.directionNames` whose name for the customer it is (namesAgree), each once.
 */
export function placesSaid(names: readonly DirectionName[], said: string): string[] {
  const all = [said];
  for (const one of names) {
    if (namesAgree(one.customer, said) && !all.includes(one.supplier)) all.push(one.supplier);
  }
  return all;
}

/**
 * The region of a town as the customer is told it (stage 10, part 11: `search.directionNames`): the
 * name of the setting, the supplier's kept as the Latin one when the region has none — the
 * direction is found by both, and regions of one name for the customer are one direction
 * (directionKeys). No name of the setting — the region itself.
 */
export function customerRegion(
  names: readonly DirectionName[],
  region: ResortRegion,
): ResortRegion {
  if (names.length === 0) return region;
  const named =
    customerPlaceName(names, region.name) ??
    (region.latinName === null ? undefined : customerPlaceName(names, region.latinName));
  if (named === undefined) return region;
  return {
    name: named,
    latinName: region.latinName ?? (CYRILLIC.test(region.name) ? null : region.name),
    // Stage 10, part 12: a Cyrillic name of no Latin one was lost — a rule of the meal named by it.
    supplierName: region.name,
  };
}

/**
 * The rules of the meal of the AI's list of `country` (stage 10, part 4): every rule of the setting
 * `search.defaultMeals` (its value `value`) whose country is it (namesAgree), in the order written
 * — a country may have a rule for its beach and another for its city (mealFilter takes each
 * direction by the rule that names it). A value not of the setting's form (a stub of a test) is
 * its default.
 */
export function mealRulesOf(value: unknown, country: string): MealScope[] {
  const setting = SETTINGS['search.defaultMeals'];
  const parsed = setting.schema.safeParse(value);
  const { rules } = parseMealRules(parsed.success ? parsed.data.rules : setting.default.rules);
  return rules
    .filter((one) => namesAgree(one.country, country))
    .map((one) => ({ places: one.places, meals: one.meals }));
}

/**
 * Whether the AI asks the direction of `country` (stage 10, part 4): it is none of the countries of
 * `search.noDirectionCountries` (its value `value`; one not of its form — its default).
 */
export function asksDirection(value: unknown, country: string): boolean {
  const setting = SETTINGS['search.noDirectionCountries'];
  const parsed = setting.schema.safeParse(value);
  const text = parsed.success ? parsed.data.countries : setting.default.countries;
  return !namesByCommas(text).some((name) => namesAgree(name, country));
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
    // The suppliers' names of the regions renamed (stage 10, part 12), those not among `names`.
    const shown = new Set(names.map(normalizeName));
    const sourceNames = [
      ...new Set(
        all.flatMap(({ facts }) =>
          facts.region!.supplierName === undefined ? [] : [facts.region!.supplierName],
        ),
      ),
    ].filter((one) => !shown.has(normalizeName(one)));
    let cheapest = all[0]!;
    for (const one of all) if (one.facts.price < cheapest.facts.price) cheapest = one;
    return {
      name,
      names: [name, ...names.filter((one) => one !== name)],
      ...(sourceNames.length === 0 ? {} : { sourceNames }),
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

/** What `said` is compared by: its words, and the whole of it in Russian and in Latin. */
interface Said {
  asked: Word[];
  whole: string[];
}

const saidOf = (said: string): Said => ({
  asked: wordsOf(said),
  whole: [squash(loose(said)), squash(latinKey(said))],
});

/** How many words of `said` the names `spellings` have; 1 of a name of short words found whole. */
function hitsOf(said: Said, spellings: readonly string[]): number {
  const own = spellings.flatMap(wordsOf);
  const found = said.asked.filter((word) => own.some((one) => sameWord(word, one))).length;
  // A name of words shorter than four letters («Као Лак») is found whole, when no word is.
  if (found > 0) return found;
  for (const spelling of spellings) {
    const keys = [squash(loose(spelling)), squash(latinKey(spelling))];
    if (keys.some((key, at) => key.length >= WHOLE_NAME_MIN && said.whole[at]!.includes(key))) {
      return 1;
    }
  }
  return 0;
}

/**
 * Whether `said` names a place of the names `spellings` — a town, its region (stage 10, part 7: the
 * model passes «Хайнань» as the country; Kompas names it «о. Хайнань») — as matchDirection reads
 * the words: any of their forms, Russian or Latin.
 */
export const namesPlace = (said: string, spellings: readonly string[]): boolean =>
  hitsOf(saidOf(said), spellings) > 0;

/**
 * Whether `said` names a place of the names `spellings` word for word (stage 10, part 7, the
 * final check): every word of it, four letters and more, is a word of a name, in Russian or in
 * Latin, whole — not by its start, so «Куба» is not «Kubanskaya», «Корея» is not «Koreiz».
 * The forms of one word the start of which differs only in the ending are not met: «Анталья» is
 * Antalya by the Latin key, «Хайнань» is «о. Хайнань» whole.
 */
export function namesPlaceStrictly(said: string, spellings: readonly string[]): boolean {
  const asked = wordsOf(said);
  if (asked.length === 0) return false;
  const own = spellings.flatMap(wordsOf);
  return asked.every((word) =>
    own.some(
      (one) => (word.russian !== null && word.russian === one.russian) || word.latin === one.latin,
    ),
  );
}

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
  const words = saidOf(said);
  let best: Direction<T> | undefined;
  let most = 0;
  let tied = false;
  const hits = (spellings: readonly string[]): number => hitsOf(words, spellings);
  for (const direction of directions) {
    // A name of the direction outweighs a resort of another («Кемер»: the direction Kemer, not the
    // town Kemer of Antalya at another supplier; «Као Лак»: the region, not the town of Phang Nga).
    const own = [...direction.names, ...(direction.sourceNames ?? [])];
    const found = hits([...own, ...direction.resorts]) + hits(own) * NAME_WEIGHT;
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

/** The offers of a list of the meal of a rule (mealFilter). */
interface MealPick<T> {
  offers: T[];
  /** A direction of a rule had none of its meal: its offers of any meal stay. */
  widened: boolean;
  /** The hotels whose offers of the meal of a rule stay, each with the meals of that rule. */
  ruled: Map<string, readonly MealClass[]>;
  /** The meals of the rules applied, kept or widened, from the least to the most. */
  told: MealClass[];
}

/**
 * The meal of the rules applied to offers of a search (stage 10, part 4): the directions of a rule
 * are those its names find among the directions of every offer of `offers` (matchDirection, as the
 * customer's words: «Аланья» — Alanya, «Лара» — Antalya); a direction is of the first rule that
 * names it, else of the rule of no name (the whole country), else of none. The offers of no
 * direction are of the rule of no name, as one. In each direction of a rule, the offers of its
 * meal stay when it has any; else every offer of it, and `widened`. Another direction — as it is.
 * No rule — every offer.
 */
function mealFilter<T>(
  offers: readonly T[],
  factsOf: (offer: T) => ScopeFacts,
  keyOf: (offer: T) => string | null,
  rules: readonly MealScope[],
): (list: readonly T[]) => MealPick<T> {
  const live = rules.filter((rule) => rule.meals.length > 0);
  if (live.length === 0) {
    return (list) => ({ offers: [...list], widened: false, ruled: new Map(), told: [] });
  }
  const whole = live.find((rule) => rule.places.length === 0);
  // The rule that names a direction, by its key.
  const named = new Map<string, MealScope>();
  if (live.some((rule) => rule.places.length > 0)) {
    const every = directionsOf(offers, factsOf, keyOf);
    for (const rule of live) {
      for (const place of rule.places) {
        const found = matchDirection(every, place);
        const key = found === undefined ? null : keyOf(found.cheapest);
        if (key !== null && !named.has(key)) named.set(key, rule);
      }
    }
  }
  const ruleOf = (offer: T): { group: string; rule: MealScope } | null => {
    const key = keyOf(offer);
    const own = key === null ? undefined : named.get(key);
    if (own !== undefined) return { group: key!, rule: own };
    return whole === undefined ? null : { group: key ?? '', rule: whole };
  };
  const fits = (rule: MealScope, offer: T): boolean => {
    const meal = factsOf(offer).mealClass;
    return meal !== null && meal !== undefined && rule.meals.includes(meal);
  };
  return (list) => {
    const groups = new Map<string, { rule: MealScope; own: T[] }>();
    for (const offer of list) {
      const found = ruleOf(offer);
      if (found === null) continue;
      const group = groups.get(found.group) ?? { rule: found.rule, own: [] };
      group.own.push(offer);
      groups.set(found.group, group);
    }
    const dropped = new Set<T>();
    const ruled = new Map<string, readonly MealClass[]>();
    const told = new Set<MealClass>();
    let widened = false;
    for (const { rule, own } of groups.values()) {
      for (const meal of rule.meals) told.add(meal);
      if (!own.some((offer) => fits(rule, offer))) {
        widened = true;
        continue;
      }
      for (const offer of own) {
        if (fits(rule, offer)) ruled.set(factsOf(offer).hotel, rule.meals);
        else dropped.add(offer);
      }
    }
    return {
      offers: list.filter((offer) => !dropped.has(offer)),
      // Widened only when the list has no offer of the meal of its rule: a direction of the rule
      // that kept it makes the list of it there and of what there is elsewhere (each offer's meal
      // is its own), not «none of it».
      widened: widened && ruled.size === 0,
      ruled,
      told: MEAL_CLASSES.filter((meal) => told.has(meal)),
    };
  };
}

/**
 * What the AI's list of a search is made of (Scope): the direction the customer chose (`direction`,
 * else the destination when it is a direction), found among the directions of every offer; then
 * its trips over the New Year when asked (none — every trip of it, `newYearMissed`); none chosen,
 * no resort named and the offers in two directions or more — no list, the directions. The regions
 * unknown for too many hotels (regionsKnown) — no direction at all: every offer, as before. Stage
 * 10, part 4: the meal of the rule (`meals`, mealFilter) in the list, the directions asked and the
 * departures before the holiday; no question of more than DIRECTIONS_SHOWN directions, nor when
 * `askDirection` is false — the list of every direction.
 */
export function aiScope<T>(
  offers: readonly T[],
  factsOf: (offer: T) => ScopeFacts,
  options: ScopeOptions,
): Scope<T> {
  const days = options.occasion ?? null;
  const occasion = days !== null || options.newYear;
  const spans = (offer: T): boolean => {
    const facts = factsOf(offer);
    return days === null
      ? spansNewYear(facts.checkIn, facts.nights)
      : holdsOccasion(facts.checkIn, facts.nights, days);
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
  const inTrip = occasion ? scoped.filter(spans) : [];
  const newYearMissed = occasion && inTrip.length === 0;
  const pool = occasion && !newYearMissed ? inTrip : scoped;
  // The meal of the rule (stage 10, part 4), in the directions of the rule found among all.
  const byMeal = mealFilter(offers, factsOf, keyOf, options.meals ?? []);
  const meal = byMeal(pool);
  if (chosen === undefined && !options.resortsNamed && known && options.askDirection !== false) {
    const directions = directionsOf(meal.offers, factsOf, keyOf);
    const unknown = options.direction !== null;
    const asked = directions.length >= 2 ? directions : unknown ? every : [];
    // More directions than a question holds: no question, the list (the owner's decision (а)).
    if (asked.length >= 2 && asked.length <= (options.directionsShown ?? DIRECTIONS_SHOWN)) {
      return {
        kind: 'directions',
        directions: asked,
        newYearMissed,
        directionUnknown: unknown,
      };
    }
  }
  return {
    kind: 'offers',
    offers: meal.offers,
    direction: chosen === undefined ? undefined : directionsOf(meal.offers, factsOf, keyOf)[0],
    newYearMissed,
    beforeNewYear:
      occasion && !newYearMissed ? byMeal(scoped.filter((offer) => !spans(offer))).offers : [],
    mealWidened: meal.widened,
    mealRuled: meal.ruled,
    mealTold: meal.told,
    // Stage 10, part 16: the directions where the trips hold the occasion the chosen one misses.
    elsewhere:
      newYearMissed && key !== undefined
        ? directionsOf(
            offers.filter((offer) => keyOf(offer) !== key && spans(offer)),
            factsOf,
            keyOf,
          )
        : [],
  };
}

/**
 * Whether the price before the New Year is a tenth cheaper than the list at least (`share` of it at
 * most: `search.beforeNewYearPercent`).
 */
export function cheaperBefore(
  price: number,
  listed: readonly number[],
  share: number = BEFORE_NEW_YEAR_SHARE,
): boolean {
  return listed.length > 0 && price <= Math.min(...listed) * share;
}
