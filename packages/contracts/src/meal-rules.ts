/*
 * The meal the AI's list takes when the customer named none (stage 10, part 4; the agency's word of
 * 2026-11-18: «Турция только на всё включено всегда даём цену, остальные направления обычно на базе
 * завтрака»; the owner: «всё включено» — where the holiday is on the beach, not the city hotels of
 * Istanbul). The owner writes the rules in the setting `search.defaultMeals`, a line each:
 * «Турция (Алания, Анталия, Белек, Кемер, Сиде): всё включено и выше». An offer is of a class of
 * meal by the meal group of its supplier (`mealGroup` of a price of SAMO), else by its own meal —
 * never by the words of a hotel's own name of it («GLORIA AI», «DELUXE AI» are all inclusive).
 */

/** The classes of meal, from the least to the most. */
export const MEAL_CLASSES = [
  'room_only',
  'breakfast',
  'half_board',
  'full_board',
  'all_inclusive',
  'ultra_all_inclusive',
] as const;
export type MealClass = (typeof MEAL_CLASSES)[number];

/** A class of meal in words for the model and the owner. */
export const MEAL_CLASS_WORDS: Readonly<Record<MealClass, string>> = {
  room_only: 'без питания',
  breakfast: 'завтраки (BB)',
  half_board: 'полупансион (HB)',
  full_board: 'полный пансион (FB)',
  all_inclusive: 'всё включено (AI)',
  ultra_all_inclusive: 'ультра всё включено (UAI)',
};

/**
 * How a meal of a supplier is classed: the first that matches, the most first — «UAI» before «AI»,
 * «AI» before «BB» (a meal «BB + AI drinks» is none of the agency's words: AI).
 */
const MEAL_PATTERNS: readonly (readonly [MealClass, RegExp])[] = [
  ['ultra_all_inclusive', /\bU\s?AI\b|ULTRA\s*(?:ALL|AI\b)|УЛЬТРА/iu],
  // A hotel's own code of it («HAI», «HCAI», «AEAI», «LAI»): one of the known prefixes before «AI» (not «THAI», «CHAI»).
  ['all_inclusive', /\b(?:H|HC|AE|L|DU|M|P)?AI\b|ALL\s*INCL|ВС[ЕЁ]\s+ВКЛЮЧ/iu],
  ['full_board', /\bFB\b|FULL\s*BOARD|ПОЛН\p{L}*\s+ПАНСИОН|ТР[ЕЁ]ХРАЗОВ/iu],
  ['half_board', /\bHB\b|HALF\s*BOARD|ПОЛУ-?ПАНСИОН|ЗАВТРАК\p{L}*\s*(?:И|\+|,)\s*УЖИН/iu],
  ['breakfast', /\bBB\b|BREAKFAST|ЗАВТРАК/iu],
  [
    'room_only',
    /^\s*RO\b|\bOB\b|ONLY\s*BED|ROOM\s*ONLY|БЕЗ\s+ПИТАНИЯ|НЕТ\s+ПИТАНИЯ|ПИТАНИЕ\s+НЕ\s+ВКЛЮЧ/iu,
  ],
];

/**
 * The class of a meal: of the first of `meals` that is one — the meal group of the supplier first,
 * then the meal of the price; null — none is.
 */
export function mealClassOf(...meals: readonly (string | null | undefined)[]): MealClass | null {
  for (const meal of meals) {
    if (meal === null || meal === undefined || meal.trim() === '') continue;
    const found = MEAL_PATTERNS.find(([, pattern]) => pattern.test(meal));
    if (found !== undefined) return found[0];
  }
  return null;
}

/** A rule of the setting: the country, its directions (none — the whole country), the meals. */
export interface MealRule {
  country: string;
  places: string[];
  meals: MealClass[];
}

/** The words of a meal the owner may write, as compared (`mealKey`). */
const MEAL_NAMES: Readonly<Record<string, MealClass>> = {
  ro: 'room_only',
  'room only': 'room_only',
  'без питания': 'room_only',
  'только проживание': 'room_only',
  bb: 'breakfast',
  завтрак: 'breakfast',
  завтраки: 'breakfast',
  'на базе завтрака': 'breakfast',
  breakfast: 'breakfast',
  hb: 'half_board',
  полупансион: 'half_board',
  'завтрак и ужин': 'half_board',
  'завтрак + ужин': 'half_board',
  'half board': 'half_board',
  fb: 'full_board',
  'полный пансион': 'full_board',
  'трехразовое питание': 'full_board',
  трехразовое: 'full_board',
  'full board': 'full_board',
  ai: 'all_inclusive',
  'all inclusive': 'all_inclusive',
  'все включено': 'all_inclusive',
  uai: 'ultra_all_inclusive',
  'ultra all inclusive': 'ultra_all_inclusive',
  'ультра все включено': 'ultra_all_inclusive',
};

/** A word of meal as compared: lower case, «ё» as «е», no quotes or dots, single spaces. */
const mealKey = (text: string): string =>
  text
    .toLowerCase()
    .replace(/ё/gu, 'е')
    .replace(/[«»"'“”.]/gu, '')
    .replace(/\s+/gu, ' ')
    .trim();

/** A name as compared: letters and digits only, lower case, «ё» as «е». */
const nameKey = (text: string): string =>
  text
    .toLowerCase()
    .replace(/ё/gu, 'е')
    .replace(/[^\p{L}\p{N}]+/gu, '');

/** «… и выше»: the meal and every one of more. */
const AND_MORE = /\s+и\s+выше$/u;

const MEALS_HELP =
  'пишите: без питания, завтрак, полупансион, полный пансион, всё включено, ультра всё включено (или RO, BB, HB, FB, AI, UAI); «и выше» — это питание и всё, что лучше';

/**
 * The rules of the text of `search.defaultMeals` and what is wrong in it, a message a line in
 * Russian (`Строка 2: …`): a line «Страна (направление, направление): питание, питание»; an empty
 * line and a line of `#` are none.
 */
export function parseMealRules(text: string): { rules: MealRule[]; errors: string[] } {
  const rules: MealRule[] = [];
  const errors: string[] = [];
  // What a country has named: the lines of its directions, the line of the whole country.
  const named = new Map<string, { places: Map<string, number>; whole: number | null }>();
  text.split('\n').forEach((raw, at) => {
    const line = raw.trim();
    if (line === '' || line.startsWith('#')) return;
    const fail = (why: string) => errors.push(`Строка ${at + 1}: ${why}`);
    const colon = line.indexOf(':');
    if (colon < 0) {
      fail('нет двоеточия — пишите «Страна (направления): питание»');
      return;
    }
    const head = /^([^():]+?)\s*(?:\(([^()]*)\))?$/u.exec(line.slice(0, colon).trim());
    if (head === null) {
      fail('страну и направления пишите так: «Турция (Алания, Кемер)»');
      return;
    }
    const country = head[1]!.trim();
    const places = (head[2] ?? '')
      .split(',')
      .map((one) => one.trim())
      .filter((one) => one !== '');
    if (head[2] !== undefined && places.length === 0) {
      fail('в скобках не названо ни одного направления');
      return;
    }
    const items = line
      .slice(colon + 1)
      .split(',')
      .map((one) => one.trim())
      .filter((one) => one !== '');
    if (items.length === 0) {
      fail(`не названо питание — ${MEALS_HELP}`);
      return;
    }
    const meals = new Set<MealClass>();
    for (const item of items) {
      const key = mealKey(item);
      const more = AND_MORE.test(key);
      const meal = MEAL_NAMES[key.replace(AND_MORE, '')];
      if (meal === undefined) {
        fail(`питание «${item}» не понято — ${MEALS_HELP}`);
        return;
      }
      const from = MEAL_CLASSES.indexOf(meal);
      for (const one of more ? MEAL_CLASSES.slice(from) : [meal]) meals.add(one);
    }
    // Two rules of a country may name other directions (a beach and a city); one direction, or the
    // whole country, is of one line only.
    const key = nameKey(country);
    const seen = named.get(key) ?? { places: new Map<string, number>(), whole: null };
    named.set(key, seen);
    if (places.length === 0) {
      if (seen.whole !== null) {
        fail(`вся страна «${country}» уже есть в строке ${seen.whole}`);
        return;
      }
      seen.whole = at + 1;
    } else {
      const twice = places.find((place) => seen.places.has(nameKey(place)));
      if (twice !== undefined) {
        fail(`направление «${twice}» уже есть в строке ${seen.places.get(nameKey(twice))}`);
        return;
      }
      for (const place of places) seen.places.set(nameKey(place), at + 1);
    }
    rules.push({
      country,
      places,
      meals: MEAL_CLASSES.filter((one) => meals.has(one)),
    });
  });
  return { rules, errors };
}
