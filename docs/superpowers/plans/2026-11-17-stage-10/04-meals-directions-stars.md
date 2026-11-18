# Этап 10, часть 4. Питание по умолчанию, когда вопрос о направлении не задаётся, «подешевле» и «показать дешевле» — Implementation Plan

> **For agentic workers:** порядок работы — только `docs/superpowers/PROCESS.md`. План применяется автором один раз к рабочей ветке; эта ветка и сливается. Повторно план не применять.

**Основа.** `main` `0b42040`. Рабочая ветка `stage-10-part-4` (рабочее дерево `.worktrees/s10p4`). Миграций нет (настройки — в таблице настроек).

**Goal:** четыре изменения поиска AI (`search_tours`). (1) Питание по умолчанию — корректировка турфирмы 2026-11-18 («Турция только на всё включено всегда даём цену… при желании клиента HB или FB»; владелец: «всё включено» — пляжный отдых, не Стамбул): настройка `search.defaultMeals` — правила «страна (направления): питание»; клиент питание не назвал — в направлении правила подборка только из предложений этого питания (по группе питания поставщика: «GLORIA AI», «DELUXE AI» — это «всё включено»); нет таких — показывается, что есть, и `meal_widened`. (2) Вопрос «куда смотрим?» не задаётся, если направлений с предложениями больше восьми (решение владельца (а)), и никогда — для стран настройки `search.noDirectionCountries` (решение (б); умолчание — Казахстан, Маврикий, Сейшельские Острова, Грузия, Черногория, Греция, Шри-Ланка, Азербайджан). (3) Поиск с названными звёздами ничего не нашёл — повтор без звёзд и `stars_widened` со `stars_not_found` (живая проверка 2026-11-18: «подешевле» → `stars: [3]` → «туров не нашлось»). (4) «Показать дешевле» после списка из одних отелей турфирмы — `search_tours.cheaper: true`: места отелей турфирмы не раздаются, тот же поиск из кэша, бюджет клиента не трогается (перенос В3 части 2).

**Architecture:** `@amin/contracts` `meal-rules.ts` — классы питания (`MEAL_CLASSES`, `mealClassOf` по группе питания поставщика, затем по названию питания цены), разбор правил `parseMealRules` (ошибка — строка и причина по-русски); две настройки группы «Поиск» (вид `texts`), окно настройки показывает ошибку разбора. Адаптер SAMO сохраняет `mealGroup` строки цены в `offers.raw`. `ai-scope.ts`: `ScopeFacts.mealClass`, `ScopeOptions.meals` (правило: направления правила — `matchDirection` по каждому имени из скобок; без скобок — вся страна) — внутри каждого направления правила остаются предложения его питания, если они есть (иначе все и `mealWidened`), — к списку, к вопросу о направлении (цены «от») и к ценам «до праздника»; `ScopeOptions.askDirection` и предел `DIRECTIONS_SHOWN` (больше — вопроса нет). `SearchService.#aiPage` читает настройки, находит правило страны (`namesAgree`), передаёт его `aiScope`, изучение семьи берёт варианты отелей правила только с его питанием, `told` — `mealWidened`, `defaultMeal`; `SearchOptions.cheaper` — `agencyPlaces` 0. `AiTools.search_tours`: поле `cheaper` (последним), повтор без звёзд при любых названных звёздах, `stars_not_found`, `meal_widened`, `default_meal`; `more_directions` удалено. Мир `ai-eval` делает то же; шесть сценариев.

**Tech Stack:** TypeScript 6, NestJS, Drizzle ORM 0.45, PostgreSQL 18, Vitest 5, zod 4, React 19 / Mantine. Новых зависимостей, переменных окружения и миграций нет.

**Откуда взят код плана.** Текст написан сразу с полным кодом; код отдельно не собирался. План применён один раз (`apply-step.mjs` и команды плана через `step-script.mjs`), коммит на задачу; выводы и числа ниже — из этого прогона. Отступления при применении внесены в текст плана и перечислены в конце.

## Решения части

| Что | Значение | Почему |
| --- | --- | --- |
| Формат правил питания | Настройка `search.defaultMeals`, поле `rules`, до 1 000 знаков: строка на правило «Страна (направление, направление): питание»; без скобок — вся страна; питание — через запятую, «и выше» — это питание и всё, что лучше (без питания < завтрак < полупансион < полный пансион < всё включено < ультра); слова — русские и коды (RO, BB, HB, FB, AI, UAI), регистр, «ё»/«е», кавычки и лишние пробелы не важны; пустые строки и строки с `#` пропускаются | Самый простой текст, который владелец пишет сам; список слов питания закрыт — опечатка в нём видна сразу ошибкой |
| Умолчание | `Турция (Алания, Анталия, Белек, Кемер, Сиде): всё включено и выше` | Задание (направления Турции — регионы каталога Kompas) |
| Неверная строка | Настройка не сохраняется; окно настройки показывает «Строка N: …» с причиной и списком слов питания | Задание: «понятная ошибка» |
| Страна и направления правила | Страна — `namesAgree` (без регистра, «ё»/«е», «ь», «ия»/«я», знаков; или одинаковая латинская запись); направления из скобок — `matchDirection` части 3 по каждому имени (Аланья → Алания, Лара → Анталия, Antalya → Анталия) | Задание: «теми же функциями, что у направлений» |
| Что такое «всё включено» | Класс питания предложения: группа питания поставщика (`mealGroup` строки цены: AI, UAI, ULTRA ALL INCLUSIVE, «Всё включено»), а если её нет или она не понята — название питания цены (`\bAI\b`, `ALL INCL…`, «всё включено»: «GLORIA AI», «DELUXE AI», «HIGH CLASS AI», «Soft AI» — AI; «UAI», «ULTRA ALL INCLUSIVE» — UAI) | Задание: по группе, а не по тексту отеля; у обоих поставщиков группа в каждой строке цены (фикстуры `details/*.price.json`) |
| Где правило действует | На предложения направления правила (регион каталога части 3); предложение без региона — нет. Внутри каждого направления: есть предложения питания правила — остаются только они; нет — все, и `meal_widened` у списка | Задание; «показать, что есть» |
| На что действует | Список, вопрос о направлении (цена «от» — по «всё включено»), цена «до праздника», отели турфирмы, `cheapest_other`, кандидаты выбора модели; изучение семьи — варианты отеля правила только его питания | Задание |
| Клиент назвал питание | Правило не действует | Задание: «его слово сильнее» |
| «С детьми — не ниже завтрака», «без питания — в конец» | Правило сильнее: в направлении правила других вариантов не остаётся; без правила — как раньше | Задание |
| Вопрос о направлении | Только если направлений с предложениями на условия клиента от 2 до `DIRECTIONS_SHOWN` (8) и страна не в `search.noDirectionCountries`; иначе — общий список по стране, как до части 3; выбранное направление и `destination` по-прежнему сужают список | Решения владельца (а) и (б) |
| `more_directions` | Удалено (вопрос больше чем из восьми не задаётся) | Мёртвый код и текст промпта |
| Страны без вопроса | Настройка `search.noDirectionCountries`, поле `countries`, до 300 знаков, через запятую; сравнение — `namesAgree` | Решение владельца (б) |
| Предел 8 и Таиланд | Оставлен 8 | Задание; вопрос владельцу В-ч1 |
| Звёзды | Поиск с непустыми звёздами (названными моделью или 4–5★ по умолчанию) ничего не нашёл и не все поставщики упали — повтор тем же условием без звёзд; `stars_widened: true` и `stars_not_found` — звёзды первого поиска | Задание п. 3. Повтор — отдельный поиск со своими запросами и сроком, как повтор 4–5★ этапа 6 (часть 5i) |
| «Показать дешевле» | `search_tours.cheaper` (последнее поле схемы): `SearchOptions.cheaper` → `agencyPlaces` 0 в `#aiPage`; ключ кэша не зависит от признака — тот же поиск из кэша (`search.cacheMinutes`); `cheapest_other` не даётся (в списке не одни отели турфирмы); отметки «в последнюю очередь» и «только для взрослых» действуют | Задание п. 4 |
| Число запросов поиска | Без изменений (кроме повтора звёзд — как существующий повтор) | — |

## Global Constraints

1. Цены, места и отбор — только в коде; модель получает признаки (`meal_widened`, `default_meal`, `stars_widened`, `stars_not_found`) и говорит по ним.
2. Не меняются: Новый год и направления части 3 (кроме вопроса о направлении), отели турфирмы частей 1–2 (кроме `cheaper`), вариант для семьи и строка 👪, выбор модели и запасной путь, номера «№N», заглушки GDS, «под запрос».
3. Новых зависимостей и миграций нет; живых запросов к поставщикам и модели нет.

## Review Focus

1. **Классы питания** (задача 1): `mealClassOf` — что попадёт в «всё включено», а что нет; разбор правил и тексты ошибок.
2. **Правило в `aiScope`** (задача 3): какие предложения правило трогает, «показать, что есть», порядок с Новым годом и выбранным направлением.
3. **Изучение семьи** (задача 4): варианты отеля правила — только его питание.
4. **Повтор звёзд** (задача 5): клиент, просивший 5★, получает список других звёзд только с `stars_widened` и правилом сказать первой строкой.
5. **Слова модели** (задача 5): описание `search_tours` и `AI_RULES` (числа знаков — в задаче 5).

---
### Task 1: Классы питания, правила питания и две настройки «Поиска»

**Files:**
- Create: `packages/contracts/src/meal-rules.ts`, `packages/contracts/src/meal-rules.spec.ts`
- Modify: `packages/contracts/src/index.ts`, `packages/contracts/src/settings.ts`, `packages/contracts/src/settings.spec.ts`, `apps/admin/src/i18n/ru.ts`, `apps/admin/src/settings/edit-setting-dialog.tsx`, `apps/admin/src/settings/edit-setting-dialog.spec.tsx`

- [ ] **Step 1: Убедиться, что основа — та, на которой написан план**

```bash
git log --oneline -1 | cut -c1-7; ls apps/api/drizzle/*.sql | tail -1
```

Expected: `0b42040`, `apps/api/drizzle/0054_resort_regions.sql`. Настоящий вывод: `0b42040`, `apps/api/drizzle/0054_resort_regions.sql`.

- [ ] **Step 2: Написать падающие тесты классов и правил питания**

Создайте `packages/contracts/src/meal-rules.spec.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { MEAL_CLASSES, mealClassOf, parseMealRules } from './meal-rules.js';
import { SETTINGS } from './settings.js';

describe('the classes of meal (stage 10, part 4)', () => {
  it('classes a meal by the meal group of the supplier first, then by the meal of the price', () => {
    // The live groups of Kompas and Crystal Bay (SearchTour_MEALS, `mealGroup` of a price).
    expect(['AI', 'UAI', 'BB', 'HB', 'FB', 'ROOM ONLY'].map((group) => mealClassOf(group))).toEqual(
      [
        'all_inclusive',
        'ultra_all_inclusive',
        'breakfast',
        'half_board',
        'full_board',
        'room_only',
      ],
    );
    // A hotel's own name of its all inclusive is all inclusive by its group, and by itself too.
    for (const meal of ['GLORIA AI', 'DELUXE AI', 'HIGH CLASS AI', 'Soft AI', 'AI+']) {
      expect([meal, mealClassOf('AI', meal), mealClassOf(null, meal)]).toEqual([
        meal,
        'all_inclusive',
        'all_inclusive',
      ]);
    }
    expect(mealClassOf(undefined, 'ULTRA ALL INCLUSIVE')).toBe('ultra_all_inclusive');
    expect(mealClassOf('', 'Всё включено')).toBe('all_inclusive');
    expect(mealClassOf('ROOM ONLY', 'RO')).toBe('room_only');
    expect(mealClassOf(null, 'Завтрак шведский стол')).toBe('breakfast');
    // A group not understood leaves it to the meal; none understood — no class.
    expect(mealClassOf('XX', 'HB')).toBe('half_board');
    expect(mealClassOf('XX', 'MAIN', 'RAIL')).toBeNull();
    expect(MEAL_CLASSES).toHaveLength(6);
  });
});

describe('the rules of the meal of a list (stage 10, part 4)', () => {
  it('reads the default: the beach of Turkey all inclusive and more', () => {
    expect(parseMealRules(SETTINGS['search.defaultMeals'].default.rules)).toEqual({
      rules: [
        {
          country: 'Турция',
          places: ['Алания', 'Анталия', 'Белек', 'Кемер', 'Сиде'],
          meals: ['all_inclusive', 'ultra_all_inclusive'],
        },
      ],
      errors: [],
    });
  });

  it('reads the words of the owner in any case, with «ё» or «е», codes, a whole country, and skips the empty lines and the notes', () => {
    expect(
      parseMealRules(
        '# Турфирма, 2026-11-18\n\nЕгипет: ВСЕ ВКЛЮЧЕНО\n  ОАЭ (Дубай) :  завтрак, «полупансион» \nТаиланд: BB и выше',
      ),
    ).toEqual({
      rules: [
        { country: 'Египет', places: [], meals: ['all_inclusive'] },
        { country: 'ОАЭ', places: ['Дубай'], meals: ['breakfast', 'half_board'] },
        {
          country: 'Таиланд',
          places: [],
          meals: ['breakfast', 'half_board', 'full_board', 'all_inclusive', 'ultra_all_inclusive'],
        },
      ],
      errors: [],
    });
  });

  it('refuses a line it cannot read, with its number and why', () => {
    const { errors } = parseMealRules(
      'Турция всё включено\nТурция (Кемер: AI\nТурция (): AI\nТурция:\nТурция (Кемер): обед',
    );
    expect(errors).toEqual([
      'Строка 1: нет двоеточия — пишите «Страна (направления): питание»',
      'Строка 2: страну и направления пишите так: «Турция (Алания, Кемер)»',
      'Строка 3: в скобках не названо ни одного направления',
      expect.stringMatching(/^Строка 4: не названо питание — пишите: без питания, завтрак/u),
      expect.stringMatching(/^Строка 5: питание «обед» не понято — пишите: без питания/u),
    ]);
  });
});
```

Run: `pnpm vitest run packages/contracts/src/meal-rules.spec.ts 2>&1 | grep -E "Tests |FAIL|Error" | head -5`

Expected: FAIL — модуля `meal-rules.js` нет. Настоящий вывод: `Cannot find module './meal-rules.js'`, `Tests  no tests`.

- [ ] **Step 3: Классы питания и разбор правил**

Создайте `packages/contracts/src/meal-rules.ts`:

```ts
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
  ['ultra_all_inclusive', /\bU\s?AI\b|ULTRA\s*ALL|УЛЬТРА/iu],
  ['all_inclusive', /\bAI\b|ALL\s*INCL|ВС[ЕЁ]\s+ВКЛЮЧ/iu],
  ['full_board', /\bFB\b|FULL\s*BOARD|ПОЛН\p{L}*\s+ПАНСИОН|ТР[ЕЁ]ХРАЗОВ/iu],
  ['half_board', /\bHB\b|HALF\s*BOARD|ПОЛУПАНСИОН/iu],
  ['breakfast', /\bBB\b|BREAKFAST|ЗАВТРАК/iu],
  ['room_only', /^\s*RO\b|\bOB\b|ROOM\s*ONLY|БЕЗ\s+ПИТАНИЯ/iu],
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
    rules.push({
      country,
      places,
      meals: MEAL_CLASSES.filter((one) => meals.has(one)),
    });
  });
  return { rules, errors };
}
```

- [ ] **Step 4: Две настройки «Поиска» и их тесты**

`search.defaultMeals` — правила питания (поле `rules`, до 1 000 знаков; неверная строка — ошибка схемы с `params.shown`, её текст показывает окно настройки); `search.noDirectionCountries` — страны без вопроса о направлении (поле `countries`, до 300 знаков, через запятую — `namesByCommas`, общий разбор с `fallbackCities`).

```bash
python3 - <<'PY'
from pathlib import Path

def edit(path, pairs):
    file = Path(path)
    text = file.read_text()
    for old, new in pairs:
        if text.count(old) != 1:
            raise SystemExit(f'{path}: no single place for: {old[:60]}')
        text = text.replace(old, new)
    file.write_text(text)

edit('packages/contracts/src/index.ts', [
    ("export * from './managers.js';\n", "export * from './managers.js';\nexport * from './meal-rules.js';\n"),
])

edit('packages/contracts/src/settings.ts', [
    ("import { AI_EFFORTS, AI_MODEL_IDS, DEFAULT_AI_MODEL } from './ai-models.js';\n",
     "import { AI_EFFORTS, AI_MODEL_IDS, DEFAULT_AI_MODEL } from './ai-models.js';\nimport { parseMealRules } from './meal-rules.js';\n"),
    (r'''/** The cities of the text of `search.fallbackDepartures`: by commas, trimmed, each once. */
export function fallbackCities(text: string): string[] {
  const cities: string[] = [];
  for (const city of text.split(',').map((one) => one.trim())) {
    if (city !== '' && !cities.some((known) => known.toLowerCase() === city.toLowerCase())) {
      cities.push(city);
    }
  }
  return cities;
}
''', r'''/** The cities of the text of `search.fallbackDepartures`: by commas, trimmed, each once. */
export function fallbackCities(text: string): string[] {
  return namesByCommas(text);
}

/**
 * The names of a text by commas, trimmed, each once (without regard to case): the cities of
 * `search.fallbackDepartures`, the countries of `search.noDirectionCountries`.
 */
export function namesByCommas(text: string): string[] {
  const names: string[] = [];
  for (const name of text.split(',').map((one) => one.trim())) {
    if (name !== '' && !names.some((known) => known.toLowerCase() === name.toLowerCase())) {
      names.push(name);
    }
  }
  return names;
}

/**
 * The meal of the AI's list when the customer named none (stage 10, part 4: meal-rules.ts): one
 * field, `rules`, a rule a line — «Страна (направления): питание». A line that cannot be read is
 * refused with its number and why, a message the panel shows as it is (`params.shown`).
 */
export const DEFAULT_MEALS_FIELDS = ['rules'] as const;
export type DefaultMeals = Readonly<Record<(typeof DEFAULT_MEALS_FIELDS)[number], string>>;
/** The longest text of the rules. */
export const DEFAULT_MEALS_MAX = 1_000;

function defaultMealsSetting(group: SettingGroup): SettingDefinition<DefaultMeals> {
  return {
    group,
    schema: z.object({
      rules: z
        .string()
        .trim()
        .max(DEFAULT_MEALS_MAX)
        .superRefine((text, context) => {
          for (const message of parseMealRules(text).errors) {
            context.addIssue({ code: 'custom', message, params: { shown: true } });
          }
        }),
    }),
    // The agency's word of 2026-11-18 and the owner's: the beach of Turkey, all inclusive.
    default: Object.freeze({
      rules: 'Турция (Алания, Анталия, Белек, Кемер, Сиде): всё включено и выше',
    }),
    input: { kind: 'texts', fields: [...DEFAULT_MEALS_FIELDS], maxLength: DEFAULT_MEALS_MAX },
  };
}

/**
 * The countries the AI never asks the direction of (stage 10, part 4 — the owner's decision (б) of
 * 2026-11-18: the regions of the catalog of Sri Lanka are its villages, of Kazakhstan its
 * provinces): one field, `countries`, the names by commas (namesByCommas).
 */
export const NO_DIRECTION_FIELDS = ['countries'] as const;
export type NoDirectionCountries = Readonly<Record<(typeof NO_DIRECTION_FIELDS)[number], string>>;
/** The longest text of the countries. */
export const NO_DIRECTION_TEXT_MAX = 300;

function noDirectionCountriesSetting(group: SettingGroup): SettingDefinition<NoDirectionCountries> {
  return {
    group,
    schema: z.object({ countries: z.string().trim().max(NO_DIRECTION_TEXT_MAX) }),
    default: Object.freeze({
      countries:
        'Казахстан, Маврикий, Сейшельские Острова, Грузия, Черногория, Греция, Шри-Ланка, Азербайджан',
    }),
    input: { kind: 'texts', fields: [...NO_DIRECTION_FIELDS], maxLength: NO_DIRECTION_TEXT_MAX },
  };
}
'''),
    (r'''  'search.fallbackDepartures': fallbackDeparturesSetting('search'),
''', r'''  'search.fallbackDepartures': fallbackDeparturesSetting('search'),
  /**
   * The meal of the AI's list when the customer named none (stage 10, part 4): by default the beach
   * of Turkey is all inclusive and more; none of it — what there is, and the AI says so.
   */
  'search.defaultMeals': defaultMealsSetting('search'),
  /** The countries the AI never asks «куда смотрим?» of (stage 10, part 4): the list of the country. */
  'search.noDirectionCountries': noDirectionCountriesSetting('search'),
'''),
])

edit('packages/contracts/src/settings.spec.ts', [
    ("  fallbackCities,\n  settingDefinition,\n", "  fallbackCities,\n  namesByCommas,\n  settingDefinition,\n"),
    ("      'search.fallbackDepartures': { cities: 'Алматы' },\n",
     "      'search.fallbackDepartures': { cities: 'Алматы' },\n"
     "      'search.defaultMeals': {\n"
     "        rules: 'Турция (Алания, Анталия, Белек, Кемер, Сиде): всё включено и выше',\n"
     "      },\n"
     "      'search.noDirectionCountries': {\n"
     "        countries:\n"
     "          'Казахстан, Маврикий, Сейшельские Острова, Грузия, Черногория, Греция, Шри-Ланка, Азербайджан',\n"
     "      },\n"),
    ("      'search.fallbackDepartures': { kind: 'texts', fields: ['cities'], maxLength: 200 },\n",
     "      'search.fallbackDepartures': { kind: 'texts', fields: ['cities'], maxLength: 200 },\n"
     "      'search.defaultMeals': { kind: 'texts', fields: ['rules'], maxLength: 1000 },\n"
     "      'search.noDirectionCountries': { kind: 'texts', fields: ['countries'], maxLength: 300 },\n"),
    (r'''    expect(schema.safeParse({ cities: 'А, Б, В, Г, Д, Е' }).success).toBe(false);
  });
});
''', r'''    expect(schema.safeParse({ cities: 'А, Б, В, Г, Д, Е' }).success).toBe(false);
  });
});

describe('the meal of a list and the countries asked no direction (stage 10, part 4)', () => {
  it('takes the rules of the meal it can read, an empty text too, and refuses a wrong line with a message the panel shows', () => {
    const schema = settingDefinition('search.defaultMeals').schema;
    expect(schema.safeParse({ rules: '' }).success).toBe(true);
    expect(schema.safeParse({ rules: ' Египет: AI \n' })).toEqual({
      success: true,
      data: { rules: 'Египет: AI' },
    });
    const refused = schema.safeParse({ rules: 'Египет: AI\nТурция (Кемер): обед' });
    expect(refused.success).toBe(false);
    expect(refused.error?.issues).toMatchObject([
      {
        code: 'custom',
        path: ['rules'],
        params: { shown: true },
        message: expect.stringMatching(/^Строка 2: питание «обед» не понято/u),
      },
    ]);
    expect(schema.safeParse({ rules: 'x'.repeat(1_001) }).success).toBe(false);
  });

  it('reads the countries by commas, each once', () => {
    expect(namesByCommas(' Грузия, Шри-Ланка ,, грузия ')).toEqual(['Грузия', 'Шри-Ланка']);
    const schema = settingDefinition('search.noDirectionCountries').schema;
    expect(schema.safeParse({ countries: '' }).success).toBe(true);
    expect(schema.safeParse({ countries: 'x'.repeat(301) }).success).toBe(false);
  });
});
'''),
])
print('edited')
PY
```

Expected: `edited`. Настоящий вывод: `edited`.

- [ ] **Step 5: Подписи настроек и ошибка строки в окне настройки**

Подписи не повторяют названий других настроек (тест страницы настроек ищет строку по названию). Окно настройки показывает текст ошибки схемы с `params.shown` (строка правил и причина) вместо общего «От 1 до N символов».

```bash
python3 - <<'PY'
from pathlib import Path

def edit(path, pairs):
    file = Path(path)
    text = file.read_text()
    for old, new in pairs:
        if text.count(old) != 1:
            raise SystemExit(f'{path}: no single place for: {old[:60]}')
        text = text.replace(old, new)
    file.write_text(text)

edit('apps/admin/src/i18n/ru.ts', [
    (r'''          hint: 'Города вылета, из которых искать, когда из города клиента направление не продаётся. AI ищет из первого города списка, откуда направление продаётся, и прямо говорит клиенту, что вылет оттуда. До 5 городов через запятую.',
        },
''', r'''          hint: 'Города вылета, из которых искать, когда из города клиента направление не продаётся. AI ищет из первого города списка, откуда направление продаётся, и прямо говорит клиенту, что вылет оттуда. До 5 городов через запятую.',
        },
        defaultMeals: {
          label: 'Питание по умолчанию',
          hint: 'Какое питание AI берёт в подборку, если клиент питание не назвал. Строка на правило: «Страна (направления через запятую): питание», например «Турция (Алания, Анталия, Белек, Кемер, Сиде): всё включено и выше»; без скобок — вся страна. Питание: без питания, завтрак, полупансион, полный пансион, всё включено, ультра всё включено (или RO, BB, HB, FB, AI, UAI); «и выше» — это питание и всё, что лучше. «Всё включено» отеля под своим названием (GLORIA AI, DELUXE AI) считается всё включено. Если такого питания на условия клиента нет, AI показывает, что есть, и говорит об этом. Назвал клиент питание сам — правило не действует. Остальные страны и направления — как раньше: от самых дешёвых.',
        },
        noDirectionCountries: {
          label: 'Страны без вопроса о направлении',
          hint: 'Для этих стран AI не спрашивает «куда смотрим?» по городам и курортам, а сразу присылает общий список по стране. Вопрос не задаётся и там, где направлений с вариантами на условия клиента больше восьми. Страны через запятую, как в каталоге поставщиков.',
        },
'''),
    (r'''        cities: 'Города через запятую, в порядке предпочтения',
      },
''', r'''        cities: 'Города через запятую, в порядке предпочтения',
      },
      defaultMeals: {
        rules: 'Правила питания, по одному в строке: «Страна (направления): питание»',
      },
      noDirectionCountries: {
        countries: 'Страны через запятую',
      },
'''),
])

edit('apps/admin/src/settings/edit-setting-dialog.tsx', [
    (r'''  /** Fields whose text the schema refused: `value`, a currency, a part of the hours, a text. */
  const [refused, setRefused] = useState<ReadonlySet<string>>(new Set());
''', r'''  /**
   * Fields whose text the schema refused: `value`, a currency, a part of the hours, a text — each
   * with the message of the schema the panel shows as it is (stage 10, part 4: `params.shown`, a
   * line of the rules of the meal and why), or none: the field's own message.
   */
  const [refused, setRefused] = useState<ReadonlyMap<string, string | undefined>>(new Map());
'''),
    (r'''  const errorOf = (field: string) => (refused.has(field) ? fieldError(input, field, t) : undefined);
''', r'''  const errorOf = (field: string) =>
    refused.has(field) ? (refused.get(field) ?? fieldError(input, field, t)) : undefined;
'''),
    (r'''      setRefused(new Set(parsed.error.issues.map((issue) => refusedField(input, issue.path))));
      return;
    }
    setRefused(new Set());
''', r'''      const refusals = new Map<string, string | undefined>();
      for (const issue of parsed.error.issues) {
        const field = refusedField(input, issue.path);
        const shown =
          issue.code === 'custom' && issue.params?.['shown'] === true ? issue.message : undefined;
        const before = refusals.get(field);
        refusals.set(field, before === undefined ? shown : shown === undefined ? before : `${before} ${shown}`);
      }
      setRefused(refusals);
      return;
    }
    setRefused(new Map());
'''),
    (r'''      const next = new Set(current);
      next.delete(field);
''', r'''      const next = new Map(current);
      next.delete(field);
'''),
    (r'''                : settingKey === 'search.fallbackDepartures' && field === 'cities'
                  ? t('settings.edit.fallbackDepartures.cities')
                  : field
''', r'''                : settingKey === 'search.fallbackDepartures' && field === 'cities'
                  ? t('settings.edit.fallbackDepartures.cities')
                  : settingKey === 'search.defaultMeals' && field === 'rules'
                    ? t('settings.edit.defaultMeals.rules')
                    : settingKey === 'search.noDirectionCountries' && field === 'countries'
                      ? t('settings.edit.noDirectionCountries.countries')
                      : field
'''),
    ("      rows={settingKey === 'ai.seasonNotes' ? 9 : 3}\n",
     "      rows={settingKey === 'ai.seasonNotes' ? 9 : settingKey === 'search.defaultMeals' ? 5 : 3}\n"),
])

edit('apps/admin/src/settings/edit-setting-dialog.spec.tsx', [
    (r'''describe('the dialog of a setting', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });
''', r'''describe('the dialog of a setting', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('says which line of the rules of the meal is wrong and why, until the text changes (stage 10, part 4)', async () => {
    const { user, dialog } = await openDialog('Поиск', 'Питание по умолчанию');
    const field = within(dialog).getByRole('textbox', { name: /Правила питания/ });

    await user.clear(field);
    await user.type(field, 'Турция (Кемер): обед');
    await user.click(within(dialog).getByRole('button', { name: 'Сохранить' }));
    expect(within(dialog).getByText(/Строка 1: питание «обед» не понято/)).toBeInTheDocument();

    await user.type(field, 'X');

    expect(within(dialog).queryByText(/Строка 1/)).not.toBeInTheDocument();
  });
'''),
])
print('edited')
PY
pnpm exec prettier --write apps/admin/src/settings/edit-setting-dialog.tsx apps/admin/src/settings/edit-setting-dialog.spec.tsx apps/admin/src/i18n/ru.ts packages/contracts/src/settings.ts packages/contracts/src/settings.spec.ts > /dev/null && echo formatted
```

Expected: `edited`, `formatted`. Настоящий вывод: `edited`, `formatted`.

- [ ] **Step 6: Проверить**

Run: `pnpm vitest run packages/contracts apps/admin 2>&1 | grep -E "Test Files |Tests |FAIL" | head -8; pnpm --filter @amin/contracts exec tsc --noEmit -p tsconfig.json && pnpm --filter @amin/admin exec tsc --noEmit -p tsconfig.json && echo types-ok`

Expected: PASS, `types-ok`. Настоящий вывод: `Test Files  119 passed (119)`, `Tests  1030 passed (1030)`; `types-ok`. Созданные файлы — Prettier и ESLint чисты.

- [ ] **Step 7: Коммит**

```bash
git add packages/contracts apps/admin docs/superpowers/plans/2026-11-17-stage-10/04-meals-directions-stars.md
git commit -q -m "feat(settings): the meal of the AI's list by default and the countries asked no direction

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
git log --oneline -1 | cut -c1-7
```

Настоящий вывод: `170be5a`.

---
### Task 2: Группа питания строки цены сохраняется в предложении

**Files:**
- Modify: `apps/api/src/suppliers/samo/samo-prices.ts`, `apps/api/src/suppliers/samo/samo-prices.spec.ts`, `apps/api/src/search/offer-details.ts`

Строка цены SAMO у обоих поставщиков несёт группу питания (`mealGroup`, как в `SearchTour_MEALS`: «AI», «UAI», «BB», «ROOM ONLY»), а `meal` — питание отеля под его названием («GLORIA AI»). Адаптер кладёт группу в `details.mealGroup` (`offers.raw`), `readOfferRaw` её читает; варианты отеля (изучение семьи) читаются тем же `readPrices` — у них она тоже есть.

- [ ] **Step 1: Написать падающий тест**

```bash
python3 - <<'PY'
from pathlib import Path

def edit(path, pairs):
    file = Path(path)
    text = file.read_text()
    for old, new in pairs:
        if text.count(old) != 1:
            raise SystemExit(f'{path}: no single place for: {old[:60]}')
        text = text.replace(old, new)
    file.write_text(text)

edit('apps/api/src/suppliers/samo/samo-prices.spec.ts', [
    (r'''        receivingParty: 'TOUROPERATOR KOMPAS TOO',
        currencyId: '2',
      },
    });
  });
''', r'''        receivingParty: 'TOUROPERATOR KOMPAS TOO',
        currencyId: '2',
        // The meal group of the price (stage 10, part 4).
        mealGroup: 'ROOM ONLY',
      },
    });
  });

  it('keeps the meal group of the price: the class of its meal, whatever the hotel calls it (stage 10, part 4)', () => {
    expect(one({ meal: 'GLORIA AI', mealGroup: 'AI' }).details).toMatchObject({
      mealGroup: 'AI',
    });
    expect(one({ mealGroup: ' ' }).details).not.toHaveProperty('mealGroup');
    expect(one().details).not.toHaveProperty('mealGroup');
    // Crystal Bay gives it in every price too (its live price of Phu Quoc).
    const crystal = JSON.parse(
      readFileSync(path.join(FIXTURES_DIR, 'details', 'crystalbay.bishkek-phuquoc.price.json'), 'utf8'),
    ) as { price: Record<string, unknown> };
    expect(one(crystal.price).details).toMatchObject({ mealGroup: 'BB' });
  });
'''),
])
print('edited')
PY
pnpm exec prettier --write apps/api/src/suppliers/samo/samo-prices.spec.ts > /dev/null
pnpm vitest run apps/api/src/suppliers/samo/samo-prices.spec.ts 2>&1 | grep -E "Tests |FAIL" | head -5
```

Expected: FAIL — `mealGroup` не сохраняется. Настоящий вывод: `edited`; `Tests  2 failed | 62 passed (64)` — «reads a live price of Kompas» (нет `mealGroup: 'ROOM ONLY'`) и новый тест группы питания.

- [ ] **Step 2: Сохранить группу питания**

```bash
python3 - <<'PY'
from pathlib import Path

def edit(path, pairs):
    file = Path(path)
    text = file.read_text()
    for old, new in pairs:
        if text.count(old) != 1:
            raise SystemExit(f'{path}: no single place for: {old[:60]}')
        text = text.replace(old, new)
    file.write_text(text)

edit('apps/api/src/suppliers/samo/samo-prices.ts', [
    ("  mealKey: extra(samoId),\n",
     "  mealKey: extra(samoId),\n"
     "  /**\n"
     "   * The meal group of the price (`SearchTour_MEALS`: AI, UAI, BB, ROOM ONLY), whatever the hotel\n"
     "   * calls its meal («GLORIA AI»): the class of the meal of the AI's list (stage 10, part 4).\n"
     "   */\n"
     "  mealGroup: extra(z.string().trim()),\n"),
    ("  if (price.mealNote) details['mealNote'] = price.mealNote;\n",
     "  if (price.mealNote) details['mealNote'] = price.mealNote;\n"
     "  if (price.mealGroup) details['mealGroup'] = price.mealGroup;\n"),
])

edit('apps/api/src/search/offer-details.ts', [
    ("  mealNote: text,\n",
     "  mealNote: text,\n"
     "  /** The meal group of the supplier (stage 10, part 4: the class of the meal). */\n"
     "  mealGroup: text,\n"),
])
print('edited')
PY
```

Expected: `edited`. Настоящий вывод: `edited`.

- [ ] **Step 3: Проверить**

Run: `pnpm vitest run apps/api/src/suppliers/samo apps/api/src/search 2>&1 | grep -E "Test Files |Tests |FAIL" | head -5; pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && echo types-ok`

Expected: PASS, `types-ok`. Настоящий вывод: `Test Files  19 passed (19)`, `Tests  450 passed (450)`; `types-ok`.

- [ ] **Step 4: Коммит**

```bash
git add apps/api/src docs/superpowers/plans/2026-11-17-stage-10/04-meals-directions-stars.md
git commit -q -m "feat(suppliers): the meal group of a price of SAMO is kept with the offer

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
git log --oneline -1 | cut -c1-7
```

Настоящий вывод: `2b29555`.

---
### Task 3: `aiScope`: питание правила по направлениям, предел вопроса и страны без вопроса

**Files:**
- Modify: `apps/api/src/search/ai-scope.ts`, `apps/api/src/search/ai-scope.spec.ts`

Правило (`ScopeOptions.meals`: имена направлений и классы питания) действует на предложения направлений, найденных `matchDirection` по каждому имени правила среди направлений всех предложений поиска; без имён — на все направления страны (и на предложения без направления — одной группой). Внутри каждого такого направления: есть предложения классов правила — остаются только они (отели — в `mealRuled`, их варианты изучение берёт тоже только этих классов); нет — все, `mealWidened`. Применяется к предложениям списка после выбора направления и фильтра Нового года, к вопросу о направлении (цены «от») и к вылетам «до праздника». Вопрос о направлении — только при 2…`DIRECTIONS_SHOWN` направлениях и `askDirection !== false`.

- [ ] **Step 1: Написать падающие тесты**

```bash
python3 - <<'PY'
from pathlib import Path

def edit(path, pairs):
    file = Path(path)
    text = file.read_text()
    for old, new in pairs:
        if text.count(old) != 1:
            raise SystemExit(f'{path}: no single place for: {old[:60]}')
        text = text.replace(old, new)
    file.write_text(text)

edit('apps/api/src/search/ai-scope.spec.ts', [
    ("  matchDirection,\n  type ResortRegion,\n",
     "  matchDirection,\n  type MealScope,\n  namesAgree,\n  type ResortRegion,\n"),
    (r'''  it('tells the price before the holiday only when it is a tenth cheaper than the list at least', () => {
    expect(cheaperBefore(900, [1_000, 1_200])).toBe(true);
    expect(cheaperBefore(901, [1_000, 1_200])).toBe(false);
    expect(cheaperBefore(100, [])).toBe(false);
  });
});
''', r'''  it('tells the price before the holiday only when it is a tenth cheaper than the list at least', () => {
    expect(cheaperBefore(900, [1_000, 1_200])).toBe(true);
    expect(cheaperBefore(901, [1_000, 1_200])).toBe(false);
    expect(cheaperBefore(100, [])).toBe(false);
  });
});

describe('the meal of the list and the directions asked (stage 10, part 4)', () => {
  /**
   * Istanbul on breakfasts; Kemer of every meal — a hotel on breakfasts cheapest, the hotel of all
   * inclusive cheaper on breakfasts too, one of ultra all inclusive; Side on half board only;
   * Belek all inclusive, and a hotel whose meal is not understood.
   */
  const istanbulBb = offer({
    hotel: 'm:1',
    resort: 'Султанахмет',
    region: ISTANBUL,
    price: 900,
    mealClass: 'breakfast',
  });
  const kemerBb = offer({
    hotel: 'm:2',
    resort: 'Кемер',
    region: KEMER,
    price: 1_000,
    mealClass: 'breakfast',
  });
  const kemerAiOnBb = offer({
    hotel: 'm:3',
    resort: 'Кемер',
    region: KEMER,
    price: 1_100,
    mealClass: 'breakfast',
  });
  const kemerAi = offer({
    hotel: 'm:3',
    resort: 'Кемер',
    region: KEMER,
    price: 1_300,
    mealClass: 'all_inclusive',
  });
  const kemerUai = offer({
    hotel: 'm:4',
    resort: 'Кемер',
    region: KEMER,
    price: 1_500,
    mealClass: 'ultra_all_inclusive',
  });
  const sideHb = offer({
    hotel: 'm:5',
    resort: 'Сиде',
    region: SIDE,
    price: 950,
    mealClass: 'half_board',
  });
  const belekUnknown = offer({
    hotel: 'm:6',
    resort: 'Белек',
    region: BELEK,
    price: 1_200,
    mealClass: null,
  });
  const belekAi = offer({
    hotel: 'm:7',
    resort: 'Белек',
    region: BELEK,
    price: 1_700,
    mealClass: 'all_inclusive',
  });
  const COAST = [istanbulBb, kemerBb, kemerAiOnBb, kemerAi, kemerUai, sideHb, belekUnknown, belekAi];
  /** The default of `search.defaultMeals`, the names as the owner may write them. */
  const RULE: MealScope = {
    places: ['Аланья', 'Анталья', 'Белек', 'Кемер', 'Сиде'],
    meals: ['all_inclusive', 'ultra_all_inclusive'],
  };

  it('asks the directions by the price «от» of the meal of the rule, and of what there is where none has it', () => {
    const ruled = aiScope(COAST, facts, { ...OPTIONS, meals: RULE });
    const plain = aiScope(COAST, facts, OPTIONS);

    const prices = (scope: typeof ruled) =>
      scope.kind === 'directions'
        ? scope.directions.map((one) => [one.name, facts(one.cheapest).price])
        : [];
    expect(prices(ruled)).toEqual([
      ['Стамбул', 900],
      ['Сиде', 950],
      ['Кемер', 1_300],
      ['Белек', 1_700],
    ]);
    expect(prices(plain)).toEqual([
      ['Стамбул', 900],
      ['Сиде', 950],
      ['Кемер', 1_000],
      ['Белек', 1_200],
    ]);
  });

  it('lists the direction chosen of the meal of the rule only, and what there is, said so, where none has it; a direction not of the rule as before', () => {
    const at = (direction: string) => {
      const scope = aiScope(COAST, facts, { ...OPTIONS, meals: RULE, direction });
      if (scope.kind !== 'offers') throw new Error(`expected offers for ${direction}`);
      return [ids(scope.offers), scope.mealWidened, [...scope.mealRuled].sort()];
    };

    // The hotel of all inclusive is listed by it, not by its cheaper breakfasts.
    expect(at('Кемер')).toEqual([ids([kemerAi, kemerUai]), false, ['m:3', 'm:4']]);
    expect(at('Белек')).toEqual([ids([belekAi]), false, ['m:7']]);
    expect(at('Сиде')).toEqual([ids([sideHb]), true, []]);
    expect(at('Стамбул')).toEqual([ids([istanbulBb]), false, []]);
  });

  it('takes every direction of the country when the rule names none, each on its own', () => {
    const scope = aiScope(COAST, facts, {
      ...OPTIONS,
      meals: { places: [], meals: RULE.meals },
      resortsNamed: true,
    });

    expect(scope.kind === 'offers' && ids(scope.offers)).toEqual(
      ids([istanbulBb, kemerAi, kemerUai, sideHb, belekAi]),
    );
    expect(scope.kind === 'offers' && scope.mealWidened).toBe(true);
  });

  it('leaves the offers of no region alone, and the list as before without a rule', () => {
    const unplaced = [
      { ...kemerBb, id: 'u:1', region: null },
      { ...kemerAi, id: 'u:2', region: null },
    ];
    const scope = aiScope(unplaced, facts, { ...OPTIONS, meals: RULE });
    expect(scope.kind === 'offers' && [ids(scope.offers), scope.mealWidened]).toEqual([
      ['u:1', 'u:2'],
      false,
    ]);
    const plain = aiScope(COAST, facts, { ...OPTIONS, direction: 'Кемер' });
    expect(plain.kind === 'offers' && ids(plain.offers)).toEqual(
      ids([kemerBb, kemerAiOnBb, kemerAi, kemerUai]),
    );
  });

  it('gives the departures before the holiday of the meal of the rule', () => {
    const early = (more: Partial<ScopeFacts> & Pick<ScopeFacts, 'hotel' | 'price'>) =>
      offer({ resort: 'Кемер', region: KEMER, checkIn: '2026-12-24', ...more });
    const aiEarly = early({ hotel: 'm:3', price: 1_050, mealClass: 'all_inclusive' });
    const bbEarly = early({ hotel: 'm:2', price: 800, mealClass: 'breakfast' });

    const scope = aiScope([kemerBb, kemerAi, aiEarly, bbEarly], facts, {
      ...OPTIONS,
      newYear: true,
      direction: 'Кемер',
      meals: RULE,
    });

    expect(scope.kind === 'offers' && [ids(scope.offers), ids(scope.beforeNewYear)]).toEqual([
      [kemerAi.id],
      [aiEarly.id],
    ]);
  });

  it('asks no direction of more than a question holds, nor of a country asked none; a direction named still narrows the list', () => {
    const many = (count: number) =>
      Array.from({ length: count }, (_, at) =>
        offer({ hotel: `r:${at}`, region: region(`Регион ${at + 1}`), price: 100 + at }),
      );

    expect(aiScope(many(8), facts, OPTIONS).kind).toBe('directions');
    const nine = aiScope(many(9), facts, OPTIONS);
    expect(nine.kind === 'offers' && nine.offers).toHaveLength(9);
    // A direction passed and none of nine: the list of the country, not a question of nine.
    expect(aiScope(many(9), facts, { ...OPTIONS, direction: 'на море' }).kind).toBe('offers');

    const none = aiScope(OWNER, facts, { ...OPTIONS, askDirection: false });
    expect(none.kind === 'offers' && ids(none.offers)).toEqual(ids(OWNER));
    const belekOnly = aiScope(OWNER, facts, { ...OPTIONS, askDirection: false, direction: 'Белек' });
    expect(belekOnly.kind === 'offers' && belekOnly.direction?.name).toBe('Белек');
  });

  it('knows a name of a country or a direction in another spelling', () => {
    expect(namesAgree('Шри Ланка', 'Шри-Ланка')).toBe(true);
    expect(namesAgree('сейшельские острова', 'Сейшельские Острова')).toBe(true);
    expect(namesAgree('Аланья', 'Алания')).toBe(true);
    expect(namesAgree('Dubai', 'Дубай')).toBe(true);
    expect(namesAgree('Грузия', 'Турция')).toBe(false);
    expect(namesAgree('', '')).toBe(false);
  });
});
'''),
])
print('edited')
PY
pnpm exec prettier --write apps/api/src/search/ai-scope.spec.ts > /dev/null
pnpm vitest run apps/api/src/search/ai-scope.spec.ts 2>&1 | grep -E "Tests |FAIL|Error" | head -12
```

Expected: FAIL — `namesAgree` нет, `mealClass`, `meals`, `askDirection` не читаются. Настоящий вывод: `Failed Tests 7` — все семь новых (`namesAgree is not a function`, `scope.mealRuled is not iterable`, цены «от» и списки без правила).

- [ ] **Step 2: Правило питания, предел вопроса и страны без вопроса**

```bash
python3 - <<'PY'
from pathlib import Path

def edit(path, pairs):
    file = Path(path)
    text = file.read_text()
    for old, new in pairs:
        if text.count(old) != 1:
            raise SystemExit(f'{path}: no single place for: {old[:60]}')
        text = text.replace(old, new)
    file.write_text(text)

edit('apps/api/src/search/ai-scope.ts', [
    ("import { normalizeName, spansNewYear } from './search-plan.js';\n",
     "import type { MealClass } from '@amin/contracts';\nimport { normalizeName, spansNewYear } from './search-plan.js';\n"),
    (r''' * is unknown has none; when too many are, no direction is asked at all. Pure functions.
 */
''', r''' * is unknown has none; when too many are, no direction is asked at all. Stage 10, part 4: the meal
 * of a rule of the agency (`search.defaultMeals`) in the directions it names when the customer
 * named none; no question of more directions than it holds (DIRECTIONS_SHOWN) or of a country the
 * owner listed (`search.noDirectionCountries`). Pure functions.
 */
'''),
    (r'''  /** Comparable between the offers of one search (PickCandidate's price). */
  price: number;
}
''', r'''  /** Comparable between the offers of one search (PickCandidate's price). */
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
'''),
    (r'''  /** The customer named resorts: the search asked only them, no direction is asked. */
  resortsNamed: boolean;
}
''', r'''  /** The customer named resorts: the search asked only them, no direction is asked. */
  resortsNamed: boolean;
  /** The rule of the meal of the list (stage 10, part 4); none — the offers of any meal. */
  meals?: MealScope | null;
  /** False — the country is one the owner asked no direction of (stage 10, part 4). */
  askDirection?: boolean;
}
'''),
    (r''' * trips over the New Year when asked, and the departures back before the holiday of that direction
 * (`beforeNewYear`: their cheapest may be told); `newYearMissed` — none holds the New Year, the
 * trips before it are listed. Or no list (`directions`): the directions the AI asks the customer
 * to choose from, cheapest first; `directionUnknown` — the direction passed is none of them.
 */
''', r''' * trips over the New Year when asked, and the departures back before the holiday of that direction
 * (`beforeNewYear`: their cheapest may be told); `newYearMissed` — none holds the New Year, the
 * trips before it are listed; stage 10, part 4: `mealWidened` — a direction of the rule of the
 * meal had none of it, its offers of any meal are listed; `mealRuled` — the hotels listed by the
 * meal of the rule (a family's study takes their variants of it only). Or no list (`directions`):
 * the directions the AI asks the customer to choose from, cheapest first; `directionUnknown` — the
 * direction passed is none of them.
 */
'''),
    (r'''      newYearMissed: boolean;
      beforeNewYear: T[];
    };
''', r'''      newYearMissed: boolean;
      beforeNewYear: T[];
      mealWidened: boolean;
      mealRuled: ReadonlySet<string>;
    };
'''),
    (r'''/** The directions the customer is asked to choose from at most; the dearer — one line, a number. */
export const DIRECTIONS_SHOWN = 8;
''', r'''/**
 * The directions the customer is asked to choose from at most; more — no question, the list of the
 * country (stage 10, part 4 — the owner's decision (а) of 2026-11-18: Sri Lanka has 37 regions).
 */
export const DIRECTIONS_SHOWN = 8;
'''),
    (r'''/** The names of a region: its own and the Latin one. */
''', r'''/**
 * Whether two names are of one place or country (stage 10, part 4: the countries and directions of
 * the settings): the same letters in Russian as compared (loose: «Аланья» — «Алания») or in Latin
 * (latinKey: «Dubai» — «Дубай»), case, spaces and marks aside («Шри Ланка» — «Шри-Ланка»).
 */
export function namesAgree(one: string, other: string): boolean {
  const keys = (name: string) => [squash(loose(name)), squash(latinKey(name))];
  const [a, b] = [keys(one), keys(other)];
  return a.some((key, at) => key !== '' && key === b[at]);
}

/** The names of a region: its own and the Latin one. */
'''),
    (r'''/**
 * What the AI's list of a search is made of (Scope): the direction the customer chose (`direction`,
''', r'''/** The offers of a list of the meal of a rule (mealFilter). */
interface MealPick<T> {
  offers: T[];
  /** A direction of the rule had none of its meal: its offers of any meal stay. */
  widened: boolean;
  /** The hotels whose offers of the meal of the rule stay. */
  ruled: Set<string>;
}

/**
 * The meal of a rule applied to offers of a search (stage 10, part 4): the directions of the rule
 * are those its names find among the directions of every offer of `offers` (matchDirection, as the
 * customer's words: «Аланья» — Alanya, «Лара» — Antalya); a rule of no name takes every direction
 * of the country, and the offers of no direction as one. In each direction of the rule, the offers
 * of its meal stay when it has any; else every offer of it, and `widened`. Another direction — as
 * it is. No rule — every offer.
 */
function mealFilter<T>(
  offers: readonly T[],
  factsOf: (offer: T) => ScopeFacts,
  keyOf: (offer: T) => string | null,
  rule: MealScope | null,
): (list: readonly T[]) => MealPick<T> {
  if (rule === null || rule.meals.length === 0) {
    return (list) => ({ offers: [...list], widened: false, ruled: new Set() });
  }
  let groupOf: (offer: T) => string | null = (offer) => keyOf(offer) ?? '';
  if (rule.places.length > 0) {
    const every = directionsOf(offers, factsOf, keyOf);
    const keys = new Set<string>();
    for (const place of rule.places) {
      const found = matchDirection(every, place);
      const key = found === undefined ? null : keyOf(found.cheapest);
      if (key !== null) keys.add(key);
    }
    groupOf = (offer) => {
      const key = keyOf(offer);
      return key !== null && keys.has(key) ? key : null;
    };
  }
  const meals = new Set(rule.meals);
  const fits = (offer: T): boolean => {
    const meal = factsOf(offer).mealClass;
    return meal !== null && meal !== undefined && meals.has(meal);
  };
  return (list) => {
    const groups = new Map<string, T[]>();
    for (const offer of list) {
      const group = groupOf(offer);
      if (group === null) continue;
      const own = groups.get(group) ?? [];
      own.push(offer);
      groups.set(group, own);
    }
    const dropped = new Set<T>();
    const ruled = new Set<string>();
    let widened = false;
    for (const own of groups.values()) {
      if (!own.some(fits)) {
        widened = true;
        continue;
      }
      for (const offer of own) {
        if (fits(offer)) ruled.add(factsOf(offer).hotel);
        else dropped.add(offer);
      }
    }
    return { offers: list.filter((offer) => !dropped.has(offer)), widened, ruled };
  };
}

/**
 * What the AI's list of a search is made of (Scope): the direction the customer chose (`direction`,
'''),
    (r''' * no resort named and the offers in two directions or more — no list, the directions. The regions
 * unknown for too many hotels (regionsKnown) — no direction at all: every offer, as before.
 */
''', r''' * no resort named and the offers in two directions or more — no list, the directions. The regions
 * unknown for too many hotels (regionsKnown) — no direction at all: every offer, as before. Stage
 * 10, part 4: the meal of the rule (`meals`, mealFilter) in the list, the directions asked and the
 * departures before the holiday; no question of more than DIRECTIONS_SHOWN directions, nor when
 * `askDirection` is false — the list of every direction.
 */
'''),
    (r'''  const pool = options.newYear && !newYearMissed ? inTrip : scoped;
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
''', r'''  const pool = options.newYear && !newYearMissed ? inTrip : scoped;
  // The meal of the rule (stage 10, part 4), in the directions of the rule found among all.
  const byMeal = mealFilter(offers, factsOf, keyOf, options.meals ?? null);
  const meal = byMeal(pool);
  if (chosen === undefined && !options.resortsNamed && known && options.askDirection !== false) {
    const directions = directionsOf(meal.offers, factsOf, keyOf);
    const unknown = options.direction !== null;
    const asked = directions.length >= 2 ? directions : unknown ? every : [];
    // More directions than a question holds: no question, the list (the owner's decision (а)).
    if (asked.length >= 2 && asked.length <= DIRECTIONS_SHOWN) {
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
      options.newYear && !newYearMissed
        ? byMeal(scoped.filter((offer) => !spans(offer))).offers
        : [],
    mealWidened: meal.widened,
    mealRuled: meal.ruled,
  };
}
'''),
])
print('edited')
PY
pnpm exec prettier --write apps/api/src/search/ai-scope.ts > /dev/null && echo formatted
```

Expected: `edited`, `formatted`. Настоящий вывод: `edited`, `formatted`.

- [ ] **Step 3: Проверить**

Run: `pnpm vitest run apps/api/src/search/ai-scope.spec.ts 2>&1 | grep -E "Tests |FAIL" | head -5; pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && echo types-ok`

Expected: PASS, `types-ok`. Настоящий вывод: `Tests  28 passed (28)`; `types-ok`.

- [ ] **Step 4: Коммит**

```bash
git add apps/api/src/search docs/superpowers/plans/2026-11-17-stage-10/04-meals-directions-stars.md
git commit -q -m "feat(search): the meal of a rule in the directions of the AI's list, and no question of too many directions

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
git log --oneline -1 | cut -c1-7
```

Настоящий вывод: `630dbc0`.

---
### Task 4: Поиск AI: правило питания страны, страны без вопроса, «показать дешевле»

**Files:**
- Modify: `apps/api/src/search/ai-scope.ts`, `apps/api/src/search/ai-scope.spec.ts`, `apps/api/src/search/search.service.ts`, `apps/api/test/search-scope.int-spec.ts`

`mealRuleOf(значение настройки, страна)` — первое правило `search.defaultMeals` этой страны (`namesAgree`), `asksDirection(значение, страна)` — страна не из `search.noDirectionCountries`; значение не той формы (заглушки настроек в тестах) — умолчание настройки. `#aiPage`: класс питания предложения — `mealClassOf(raw.mealGroup, meal)` (один раз на предложение); правило — только если клиент не назвал питание; `told` — `mealWidened`, `defaultMeal` (классы правила, если список составлен по нему); изучение семьи — варианты отелей `mealRuled` только классов правила; `SearchOptions.cheaper` — мест отелям турфирмы 0.

- [ ] **Step 1: Написать падающие тесты**

```bash
python3 - <<'PY'
from pathlib import Path

def edit(path, pairs):
    file = Path(path)
    text = file.read_text()
    for old, new in pairs:
        if text.count(old) != 1:
            raise SystemExit(f'{path}: no single place for: {old[:60]}')
        text = text.replace(old, new)
    file.write_text(text)

edit('apps/api/src/search/ai-scope.spec.ts', [
    ("import {\n  aiScope,\n", "import {\n  aiScope,\n  asksDirection,\n"),
    ("  matchDirection,\n  type MealScope,\n", "  matchDirection,\n  mealRuleOf,\n  type MealScope,\n"),
    (r'''    expect(namesAgree('Грузия', 'Турция')).toBe(false);
    expect(namesAgree('', '')).toBe(false);
  });
});
''', r'''    expect(namesAgree('Грузия', 'Турция')).toBe(false);
    expect(namesAgree('', '')).toBe(false);
  });

  it('finds the rule of the meal of a country and the countries asked no direction in the settings, their defaults for a value not of the setting', () => {
    const beach = {
      places: ['Алания', 'Анталия', 'Белек', 'Кемер', 'Сиде'],
      meals: ['all_inclusive', 'ultra_all_inclusive'],
    };
    expect(mealRuleOf(undefined, 'Турция')).toEqual(beach);
    expect(mealRuleOf(0, 'турция')).toEqual(beach);
    expect(mealRuleOf(undefined, 'ОАЭ')).toBeNull();
    expect(mealRuleOf({ rules: 'Египет: AI\nТурция: BB' }, 'Турция')).toEqual({
      places: [],
      meals: ['breakfast'],
    });
    expect(mealRuleOf({ rules: '' }, 'Турция')).toBeNull();

    expect(asksDirection(undefined, 'Шри-Ланка')).toBe(false);
    expect(asksDirection(undefined, 'Шри Ланка')).toBe(false);
    expect(asksDirection(undefined, 'Сейшельские острова')).toBe(false);
    expect(asksDirection(undefined, 'Турция')).toBe(true);
    expect(asksDirection({ countries: 'Турция, ОАЭ' }, 'ОАЭ')).toBe(false);
    expect(asksDirection({ countries: '' }, 'Грузия')).toBe(true);
  });
});
'''),
])

edit('apps/api/test/search-scope.int-spec.ts', [
    ("import type { KgsRates, SearchQuery } from '@amin/contracts';\n",
     "import { randomUUID } from 'node:crypto';\nimport type { KgsRates, SearchQuery, SettingValue } from '@amin/contracts';\n"),
    ("import type { OfferStudy } from '../src/search/offer-study.js';\n",
     "import type { OfferStudy } from '../src/search/offer-study.js';\nimport type { StoredOffer } from '../src/search/search-store.js';\n"),
    (r'''  'search.studyHotels': number;
  'business.kgsRates': KgsRates;
}
const DEFAULTS: SearchSettings = {
  'search.cacheMinutes': 0,
  'search.maxRequestsPerSearch': 6,
  'search.supplierConcurrency': 2,
  'search.priorityPlaces': 20,
  'search.studyHotels': 12,
  'business.kgsRates': { EUR: 100 },
};
''', r'''  'search.studyHotels': number;
  'search.defaultMeals': SettingValue<'search.defaultMeals'>;
  'search.noDirectionCountries': SettingValue<'search.noDirectionCountries'>;
  'business.kgsRates': KgsRates;
}
const DEFAULTS: SearchSettings = {
  'search.cacheMinutes': 0,
  'search.maxRequestsPerSearch': 6,
  'search.supplierConcurrency': 2,
  'search.priorityPlaces': 20,
  'search.studyHotels': 12,
  'search.defaultMeals': {
    rules: 'Турция (Алания, Анталия, Белек, Кемер, Сиде): всё включено и выше',
  },
  'search.noDirectionCountries': { countries: 'Грузия, Шри-Ланка' },
  'business.kgsRates': { EUR: 100 },
};
'''),
    (r'''  const studied: string[][] = [];
  const study: Pick<OfferStudy, 'study'> = {
    study: (offers) => {
      studied.push(offers.map((offer) => offer.hotelName));
      return Promise.resolve(new Map());
    },
  };
''', r'''  const studied: string[][] = [];
  /** The variants the study finds of the hotels studied (stage 10, part 4); none by default. */
  let variantsOf: (offers: readonly StoredOffer[]) => Map<string, StoredOffer[]> = () => new Map();
  const study: Pick<OfferStudy, 'study'> = {
    study: (offers) => {
      studied.push(offers.map((offer) => offer.hotelName));
      return Promise.resolve(variantsOf(offers));
    },
  };
'''),
    ("    studied.length = 0;\n", "    studied.length = 0;\n    variantsOf = () => new Map();\n"),
    (r'''  it('asks the agency hotels in the window of the holiday only, and makes one direction of a region of both suppliers', async () => {
''', r'''  describe('the meal of the beach, the countries asked no direction, «показать дешевле» (stage 10, part 4)', () => {
    /** Kemer Beach on breakfasts (the group of its meal BB), Kemer Gloria all inclusive by its own name. */
    const gloria = {
      ...kompasHotel('3013', 'Kompas Kemer Gloria', 1_700, 'Кемер', '51'),
      fields: { tour: COAST, town: 'Кемер', townKey: '51', meal: 'GLORIA AI', mealGroup: 'AI' },
    };
    const onBreakfast = HOTELS.map((hotel) =>
      hotel.hotel === 'Kompas Kemer Beach'
        ? { ...hotel, fields: { ...hotel.fields, meal: 'BB', mealGroup: 'BB' } }
        : hotel,
    );
    const answer = (hotels: readonly ScriptedPrice[]) =>
      kompasFake.reply('SearchTour_PRICES', (params) => kompasPrices(params, hotels, hotels));
    const plain: SearchOptions = { forAi: true, pageSize: 5 };

    it('lists the beach of the rule all inclusive by the meal group, asks its price «от» by it, and says the meal of the list', async () => {
      answer([...onBreakfast, gloria]);

      const asked = await search(owner({ adults: 15 }), plain);
      expect(asked.directions?.map((one) => [one.name, one.price])).toEqual([
        ['Стамбул', 1_220],
        ['Алания', 1_313],
        ['Сиде', 1_503],
        ['Анталия', 1_543],
        ['Кемер', 1_700],
        ['Белек', 2_004],
      ]);

      const kemer = await search(owner({ adults: 15 }), { ...plain, direction: 'Кемер' });
      expect(hotelsOf(kemer)).toEqual(['Kompas Kemer Gloria']);
      expect(kemer.offers[0]!.meal).toBe('GLORIA AI');
      expect(kemer.defaultMeal).toEqual(['all_inclusive', 'ultra_all_inclusive']);
      expect(kemer.mealWidened).toBeUndefined();

      // Istanbul is no beach of the rule: as before.
      const istanbul = await search(owner({ adults: 15 }), { ...plain, direction: 'Стамбул' });
      expect(hotelsOf(istanbul)).toEqual(['Kompas Old City', 'Kompas Bosphorus']);
      expect(istanbul.defaultMeal).toBeUndefined();
    });

    it('takes the meal the customer named over the rule, and leaves the list as before without a rule', async () => {
      answer([...onBreakfast, gloria]);
      const both = ['Kompas Kemer Beach', 'Kompas Kemer Gloria'];

      const named = await search(owner({ adults: 16, meals: ['UAI'] }), {
        ...plain,
        direction: 'Кемер',
      });
      expect(hotelsOf(named)).toEqual(both);
      expect(named.defaultMeal).toBeUndefined();

      const none = await search(
        owner({ adults: 16 }),
        { ...plain, direction: 'Кемер' },
        { 'search.defaultMeals': { rules: '' } },
      );
      expect(hotelsOf(none)).toEqual(both);
    });

    it('lists what there is when the beach has none of the meal of the rule, and says so', async () => {
      answer(onBreakfast);

      const kemer = await search(owner({ adults: 17 }), { ...plain, direction: 'Кемер' });

      expect(hotelsOf(kemer)).toEqual(['Kompas Kemer Beach']);
      expect(kemer.mealWidened).toBe(true);
      expect(kemer.defaultMeal).toBeUndefined();
    });

    it('lists a family the variant of the meal of the rule of a hotel studied, not its cheaper breakfasts', async () => {
      answer([...onBreakfast, gloria]);
      // The study finds each hotel on breakfasts 200 cheaper, besides its offer.
      variantsOf = (offers) =>
        new Map(
          offers.map((offer): [string, StoredOffer[]] => [
            offer.id,
            [
              {
                ...offer,
                id: randomUUID(),
                meal: 'BB',
                price: offer.price - 200,
                priceKgs: offer.priceKgs === null ? null : offer.priceKgs - 20_000,
                raw: { ...(offer.raw as object), mealGroup: 'BB' },
              },
              offer,
            ],
          ]),
        );
      const family = owner({ adults: 18, childrenAges: [6] });

      const ruled = await search(family, { ...plain, direction: 'Кемер' });
      expect(studied).toEqual([['Kompas Kemer Gloria']]);
      expect(ruled.offers.map((offer) => [offer.hotel, offer.meal])).toEqual([
        ['Kompas Kemer Gloria', 'GLORIA AI'],
      ]);

      const none = await search(
        family,
        { ...plain, direction: 'Кемер' },
        { 'search.defaultMeals': { rules: '' } },
      );
      expect(none.offers.map((offer) => [offer.hotel, offer.meal])).toEqual([
        ['Kompas Kemer Beach', 'BB'],
        ['Kompas Kemer Gloria', 'BB'],
      ]);
    });

    it('asks no direction of a country the owner listed, and lists every city and resort', async () => {
      const found = await search(owner({ adults: 19 }), plain, {
        'search.noDirectionCountries': { countries: 'Грузия, Турция' },
      });

      expect(found.directions).toBeUndefined();
      expect(hotelsOf(found)).toHaveLength(5);
      expect(hotelsOf(found)).toContain('Kompas Old City');
      expect(hotelsOf(found)).toContain('Kompas Alanya Sun');
    });

    it('«показать дешевле»: the list of the cheapest from the cache of the search, the agency hotels in no place of their own', async () => {
      await agencyHotels([{ country: 'Турция', name: 'Kompas Belek Royal', first: true }]);
      try {
        const query = owner({ adults: 20 });
        const options = { ...plain, direction: 'Белек', pageSize: 1 };
        const cache = { 'search.cacheMinutes': 30 };
        const agency = await search(query, options, cache);
        expect(hotelsOf(agency)).toEqual(['Kompas Belek Royal']);
        expect(agency.cheapestOther).toMatchObject({ price: 2_004 });
        const requests = priceRequests(kompasFake.requests).length;

        const cheaper = await search(query, { ...options, cheaper: true }, cache);

        expect(cheaper.cached).toBe(true);
        expect(priceRequests(kompasFake.requests)).toHaveLength(requests);
        expect(hotelsOf(cheaper)).toEqual(['Kompas Belek Palace']);
        expect(Object.values(cheaper.picks ?? {})).toEqual(['cheapest']);
        expect(cheaper.cheapestOther).toBeUndefined();
        expect(cheaper.offers[0]!.price).toBe(2_004);
      } finally {
        await dropAgencyHotels(['Kompas Belek Royal']);
      }
    });
  });

  it('asks the agency hotels in the window of the holiday only, and makes one direction of a region of both suppliers', async () => {
'''),
])
print('edited')
PY
pnpm exec prettier --write apps/api/src/search/ai-scope.spec.ts apps/api/test/search-scope.int-spec.ts > /dev/null
pnpm vitest run apps/api/src/search/ai-scope.spec.ts apps/api/test/search-scope.int-spec.ts 2>&1 | grep -E "Tests |FAIL|Error:" | head -14
```

Expected: FAIL — `mealRuleOf`, `asksDirection` нет; правило, страны без вопроса и `cheaper` не действуют в поиске. Настоящий вывод: `Tests  6 failed | 44 passed (50)` — `mealRuleOf is not a function`; в поиске: цены «от» Кемера без правила (1 390), `mealWidened` нет, семье — завтраки, вопрос у Турции из списка стран, «дешевле» — снова отель турфирмы.

- [ ] **Step 2: Правило страны и `cheaper` в поиске AI**

```bash
python3 - <<'PY'
from pathlib import Path

def edit(path, pairs):
    file = Path(path)
    text = file.read_text()
    for old, new in pairs:
        if text.count(old) != 1:
            raise SystemExit(f'{path}: no single place for: {old[:60]}')
        text = text.replace(old, new)
    file.write_text(text)

edit('apps/api/src/search/ai-scope.ts', [
    ("import type { MealClass } from '@amin/contracts';\n",
     "import { type MealClass, namesByCommas, parseMealRules, SETTINGS } from '@amin/contracts';\n"),
    (r'''/** The names of a region: its own and the Latin one. */
''', r'''/**
 * The rule of the meal of the AI's list of `country` (stage 10, part 4): the first rule of the
 * setting `search.defaultMeals` (its value `value`) whose country is it (namesAgree); none — null.
 * A value not of the setting's form (a stub of a test) is its default.
 */
export function mealRuleOf(value: unknown, country: string): MealScope | null {
  const setting = SETTINGS['search.defaultMeals'];
  const parsed = setting.schema.safeParse(value);
  const { rules } = parseMealRules(parsed.success ? parsed.data.rules : setting.default.rules);
  const rule = rules.find((one) => namesAgree(one.country, country));
  return rule === undefined ? null : { places: rule.places, meals: rule.meals };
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
'''),
])

edit('apps/api/src/search/search.service.ts', [
    ("  type ApiErrorIssue,\n", "  type ApiErrorIssue,\n  type MealClass,\n  mealClassOf,\n"),
    ("import {\n  aiScope,\n  cheaperBefore,\n", "import {\n  aiScope,\n  asksDirection,\n  cheaperBefore,\n"),
    ("  type Direction,\n  type ResortRegion,\n", "  type Direction,\n  type MealScope,\n  mealRuleOf,\n  type ResortRegion,\n"),
    (r'''  /** The destination the AI names the list by (`search_tours.destination`): a direction too. */
  destination?: string | null;
}
''', r'''  /** The destination the AI names the list by (`search_tours.destination`): a direction too. */
  destination?: string | null;
  /**
   * «Показать дешевле» (stage 10, part 4: `search_tours.cheaper`): the AI's list gives the agency's
   * hotels no places of their own — the list by the rules of stage 9, from the cheapest.
   */
  cheaper?: boolean;
}
'''),
    (r'''  newYearMissed?: true;
  beforeNewYear?: BeforeNewYear;
}
''', r'''  newYearMissed?: true;
  beforeNewYear?: BeforeNewYear;
  /** A direction of the rule of the meal had none of it: its offers of any meal (stage 10, part 4). */
  mealWidened?: true;
  /** The classes of meal of the rule the list is made by (stage 10, part 4). */
  defaultMeal?: MealClass[];
}
'''),
    (r''' * cheapest trip back before it, a tenth cheaper than the list at least.
 */
export type AiSearchResults = SearchResults &
''', r''' * cheapest trip back before it, a tenth cheaper than the list at least. Stage 10, part 4:
 * `defaultMeal` — the list is of the meal of the agency's rule (the customer named none);
 * `mealWidened` — a direction of the rule has none of it, its offers of any meal are listed.
 */
export type AiSearchResults = SearchResults &
'''),
    (r'''    const [marks, agencyPlaces, studyHotels] = await Promise.all([
''', r'''    const [marks, priorityPlaces, studyHotels, defaultMeals, noDirection] = await Promise.all([
'''),
    (r'''      this.settings.get('search.priorityPlaces'),
      this.settings.get('search.studyHotels'),
    ]);
    const candidates = await this.store.aiCandidates(search.id, {
''', r'''      this.settings.get('search.priorityPlaces'),
      this.settings.get('search.studyHotels'),
      this.settings.get('search.defaultMeals'),
      this.settings.get('search.noDirectionCountries'),
    ]);
    // «Показать дешевле» (stage 10, part 4): the agency's hotels get no places of their own.
    const agencyPlaces = asked.cheaper === true ? 0 : priorityPlaces;
    // The meal of the agency's rule of the country when the customer named none (stage 10, part 4).
    const mealRule =
      search.query.meals.length > 0 ? null : mealRuleOf(defaultMeals, search.query.country);
    const candidates = await this.store.aiCandidates(search.id, {
'''),
    (r'''    // What the scope of the list reads of a candidate (stage 10, part 3).
    const factsOf = (one: AiCandidate): ScopeFacts => ({
      hotel: one.hotel,
      resort: one.stored.resortName,
      region: regions.get(resortKey(one.stored.supplierId, one.stored.resortExternalId)) ?? null,
      checkIn: one.stored.checkIn,
      nights: one.stored.nights,
      price: one.price,
    });
''', r'''    // The class of the meal of each offer (stage 10, part 4): its meal group, else its meal; once.
    const mealClasses = new Map<string, MealClass | null>();
    const mealOf = (offer: StoredOffer): MealClass | null => {
      if (!mealClasses.has(offer.id)) {
        mealClasses.set(offer.id, mealClassOf(readOfferRaw(offer.raw).mealGroup, offer.meal));
      }
      return mealClasses.get(offer.id) ?? null;
    };
    // What the scope of the list reads of a candidate (stage 10, part 3).
    const factsOf = (one: AiCandidate): ScopeFacts => ({
      hotel: one.hotel,
      resort: one.stored.resortName,
      region: regions.get(resortKey(one.stored.supplierId, one.stored.resortExternalId)) ?? null,
      checkIn: one.stored.checkIn,
      nights: one.stored.nights,
      price: one.price,
      mealClass: mealOf(one.stored),
    });
'''),
    (r'''      destination: asked.destination ?? null,
      resortsNamed: search.query.resorts.length > 0,
    });
''', r'''      destination: asked.destination ?? null,
      resortsNamed: search.query.resorts.length > 0,
      // Stage 10, part 4: the meal of the agency's rule; the countries the owner asked no direction of.
      meals: mealRule,
      askDirection: asksDirection(noDirection, search.query.country),
    });
'''),
    (r'''        ...(before !== undefined && over !== undefined && cheaperBefore(before.price, [over.price])
          ? { beforeNewYear: beforeNewYearOf(before.stored) }
          : {}),
      };
    };
''', r'''        ...(before !== undefined && over !== undefined && cheaperBefore(before.price, [over.price])
          ? { beforeNewYear: beforeNewYearOf(before.stored) }
          : {}),
        // The meal of the agency's rule (stage 10, part 4): the list is of it, or a direction lacks it.
        ...(scope.mealWidened ? { mealWidened: true as const } : {}),
        ...(mealRule !== null && scope.mealRuled.size > 0
          ? { defaultMeal: [...mealRule.meals] }
          : {}),
      };
    };
'''),
    (r'''            { ...options, limit: Math.max(limit, studyHotels) },
            candidateOf,
            conversationId,
          )
        : all;
''', r'''            { ...options, limit: Math.max(limit, studyHotels) },
            candidateOf,
            conversationId,
            // The hotels listed by the meal of the rule are studied by it (stage 10, part 4).
            mealRule === null ? undefined : { hotels: scope.mealRuled, meals: mealRule.meals },
          )
        : all;
'''),
    (r'''   * beyond the shortlist are not listed: a family gets hotels whose rooms are known.
   */
''', r'''   * beyond the shortlist are not listed: a family gets hotels whose rooms are known. Stage 10,
   * part 4: a hotel listed by the meal of the agency's rule (`ruled`) — by its variants of it only.
   */
'''),
    (r'''    candidateOf: (offer: StoredOffer, rated: boolean) => AiCandidate,
    conversationId: string | undefined,
  ): Promise<AiCandidate[]> {
''', r'''    candidateOf: (offer: StoredOffer, rated: boolean) => AiCandidate,
    conversationId: string | undefined,
    ruled?: { hotels: ReadonlySet<string>; meals: MealScope['meals'] },
  ): Promise<AiCandidate[]> {
'''),
    (r'''      const variants = (studied.get(offer.id) ?? [])
        .filter((variant) => fitsSearch(variant, search.query, meals, rates))
        .map(studiedVariant);
''', r'''      const ofRule = (variant: StoredOffer): boolean => {
        if (ruled === undefined || !ruled.hotels.has(offer.hotel)) return true;
        const meal = mealClassOf(readOfferRaw(variant.raw).mealGroup, variant.meal);
        return meal !== null && ruled.meals.includes(meal);
      };
      const variants = (studied.get(offer.id) ?? [])
        .filter((variant) => fitsSearch(variant, search.query, meals, rates) && ofRule(variant))
        .map(studiedVariant);
'''),
])
print('edited')
PY
pnpm exec prettier --write apps/api/src/search/ai-scope.ts apps/api/src/search/search.service.ts > /dev/null && echo formatted
```

Expected: `edited`, `formatted`. Настоящий вывод: `edited`, `formatted` (первый запуск остановился на якоре комментария `#studied` — отступ в три пробела; `search.service.ts` не тронут, `ai-scope.ts` возвращён `git checkout`, якорь в плане исправлен, шаг запущен заново — см. «Отступления»).

- [ ] **Step 3: Проверить**

Run: `pnpm vitest run apps/api/src/search apps/api/test/search-scope.int-spec.ts apps/api/test/search.int-spec.ts apps/api/test/search-agency.int-spec.ts 2>&1 | grep -E "Test Files |Tests |FAIL" | head -8; pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && echo types-ok`

Expected: PASS, `types-ok`. Настоящий вывод: `Test Files  15 passed (15)`, `Tests  281 passed (281)`; `types-ok`.

- [ ] **Step 4: Коммит**

```bash
git add apps/api docs/superpowers/plans/2026-11-17-stage-10/04-meals-directions-stars.md
git commit -q -m "feat(search): the meal of the agency's rule, the countries asked no direction and «cheaper» in the AI's search

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
git log --oneline -1 | cut -c1-7
```

Настоящий вывод: OUT_T4S4.

---
