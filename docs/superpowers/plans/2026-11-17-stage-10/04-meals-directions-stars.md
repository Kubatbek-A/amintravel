# Этап 10, часть 4. Питание по умолчанию, когда вопрос о направлении не задаётся, «подешевле» и «показать дешевле» — Implementation Plan

> **For agentic workers:** порядок работы — только `docs/superpowers/PROCESS.md`. План применяется автором один раз к рабочей ветке; эта ветка и сливается. Повторно план не применять.

**Основа.** `main` `0b42040`. Рабочая ветка `stage-10-part-4` (рабочее дерево `.worktrees/s10p4`). Миграций нет (настройки — в таблице настроек).

**Goal:** четыре изменения поиска AI (`search_tours`). (1) Питание по умолчанию — корректировка турфирмы 2026-11-18 («Турция только на всё включено всегда даём цену… при желании клиента HB или FB»; владелец: «всё включено» — пляжный отдых, не Стамбул): настройка `search.defaultMeals` — правила «страна (направления): питание»; клиент питание не назвал — в направлении правила подборка только из предложений этого питания (по группе питания поставщика: «GLORIA AI», «DELUXE AI» — это «всё включено»); нет таких — показывается, что есть, и `meal_widened`. (2) Вопрос «куда смотрим?» не задаётся, если направлений с предложениями больше восьми (решение владельца (а)), и никогда — для стран настройки `search.noDirectionCountries` (решение (б); умолчание — Казахстан, Маврикий, Сейшельские Острова, Грузия, Черногория, Греция, Шри-Ланка, Азербайджан). (3) Поиск с названными звёздами ничего не нашёл — повтор без звёзд и `stars_widened` со `stars_not_found` (живая проверка 2026-11-18: «подешевле» → `stars: [3]` → «туров не нашлось»). (4) «Показать дешевле» после списка из одних отелей турфирмы — `search_tours.cheaper: true`: места отелей турфирмы не раздаются, тот же поиск из кэша, бюджет клиента не трогается (перенос В3 части 2).

**Architecture:** `@amin/contracts` `meal-rules.ts` — классы питания (`MEAL_CLASSES`, `mealClassOf` по группе питания поставщика, затем по названию питания цены), разбор правил `parseMealRules` (ошибка — строка и причина по-русски); две настройки группы «Поиск» (вид `texts`), окно настройки показывает ошибку разбора. Адаптер SAMO сохраняет `mealGroup` строки цены в `offers.raw`. `ai-scope.ts`: `ScopeFacts.mealClass`, `ScopeOptions.meals` (правила страны: направления правила — `matchDirection` по каждому имени из скобок, направление действует по первому правилу, которое его называет; правило без скобок — на направления, не названные другими правилами страны) — внутри каждого направления правила остаются предложения его питания, если они есть (иначе все и `mealWidened`), — к списку, к вопросу о направлении (цены «от») и к ценам «до праздника»; `ScopeOptions.askDirection` и предел `DIRECTIONS_SHOWN` (больше — вопроса нет). `SearchService.#aiPage` читает настройки, находит правила страны (`namesAgree`), передаёт их `aiScope`, изучение семьи берёт варианты отелей правила только с его питанием, `told` — `mealWidened`, `defaultMeal`; `SearchOptions.cheaper` — `agencyPlaces` 0. `AiTools.search_tours`: поле `cheaper` (последним), повтор без звёзд при любых названных звёздах, `stars_not_found`, `meal_widened`, `default_meal`; `more_directions` удалено. Мир `ai-eval` делает то же; шесть сценариев.

**Tech Stack:** TypeScript 6, NestJS, Drizzle ORM 0.45, PostgreSQL 18, Vitest 5, zod 4, React 19 / Mantine. Новых зависимостей, переменных окружения и миграций нет.

**Откуда взят код плана.** Текст написан сразу с полным кодом; код отдельно не собирался. План применён один раз (`apply-step.mjs` и команды плана через `step-script.mjs`), коммит на задачу; выводы и числа ниже — из этого прогона. Отступления при применении внесены в текст плана и перечислены в конце.

## Решения части

| Что | Значение | Почему |
| --- | --- | --- |
| Формат правил питания | Настройка `search.defaultMeals`, поле `rules`, до 1 000 знаков: строка на правило «Страна (направление, направление): питание»; без скобок — вся страна; у страны может быть несколько строк, если направления в них разные («Турция (Алания, Анталия, Белек, Кемер, Сиде): всё включено и выше» и «Турция (Стамбул): завтрак»): направление действует по правилу, которое его называет, правило без скобок — на направления, не названные в других правилах страны; одно направление в двух строках страны или две строки страны без скобок — ошибка разбора («Строка N: направление … уже есть в строке M»); питание — через запятую, «и выше» — это питание и всё, что лучше (без питания < завтрак < полупансион < полный пансион < всё включено < ультра); слова — русские и коды (RO, BB, HB, FB, AI, UAI), регистр, «ё»/«е», кавычки и лишние пробелы не важны; пустые строки и строки с `#` пропускаются | Самый простой текст, который владелец пишет сам; список слов питания закрыт — опечатка в нём видна сразу ошибкой |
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

  it('does not class a name that only ends in «AI» as all inclusive', () => {
    for (const name of ['THAI', 'CHAI', 'NAI HARN', 'BAI', 'SAI']) {
      expect([name, mealClassOf(null, name)]).toEqual([name, null]);
    }
  });

  it('classes the live names of a meal by their words when no group tells (stage 10, part 4, review)', () => {
    const names: readonly (readonly [string, string])[] = [
      ['ULTRA AI', 'ultra_all_inclusive'],
      ['UAI 24', 'ultra_all_inclusive'],
      ['Ультра всё включено', 'ultra_all_inclusive'],
      ['HAI', 'all_inclusive'],
      ['HCAI', 'all_inclusive'],
      ['AEAI', 'all_inclusive'],
      ['LAI', 'all_inclusive'],
      ['DUAI', 'all_inclusive'],
      ['MAI', 'all_inclusive'],
      ['PAI', 'all_inclusive'],
      ['AI LIGHT', 'all_inclusive'],
      ['ALL INCLUSIVE NON ALCOHOLIC', 'all_inclusive'],
      ['Завтрак и ужин', 'half_board'],
      ['Завтраки + ужин', 'half_board'],
      ['полу-пансион', 'half_board'],
      ['HB+ (DINNER)', 'half_board'],
      ['Полный пансион', 'full_board'],
      ['Завтрак шведский стол', 'breakfast'],
      ['RO/BB', 'breakfast'],
      ['Нет питания', 'room_only'],
      ['Питание не включено', 'room_only'],
      ['ONLY BED', 'room_only'],
      ['OB (ONLY BED)', 'room_only'],
      ['RO (без питания)', 'room_only'],
    ];
    expect(names.map(([name]) => [name, mealClassOf(null, name)])).toEqual(names);
  });
});

describe('the rules of the meal of a list (stage 10, part 4)', () => {
  it('reads two rules of a country when they name other directions, and a whole country beside', () => {
    expect(
      parseMealRules(
        'Турция (Алания, Анталия, Белек, Кемер, Сиде): всё включено и выше\nТурция (Стамбул): завтрак',
      ).rules.map(({ country, places, meals }) => [country, places, meals.length]),
    ).toEqual([
      ['Турция', ['Алания', 'Анталия', 'Белек', 'Кемер', 'Сиде'], 2],
      ['Турция', ['Стамбул'], 1],
    ]);
    expect(parseMealRules('Турция (Кемер): AI\nтурция: завтрак')).toMatchObject({
      rules: [{ places: ['Кемер'] }, { places: [] }],
      errors: [],
    });
  });

  it('refuses a direction named in two lines of a country and two lines of a whole country, with the numbers of the lines', () => {
    expect(
      parseMealRules('Турция (Кемер, Белек): AI\nЕгипет: AI\nтурция (Стамбул, кемер): завтрак')
        .errors,
    ).toEqual(['Строка 3: направление «кемер» уже есть в строке 1']);
    expect(parseMealRules('Турция: AI\nТурция: завтрак').errors).toEqual([
      'Строка 2: вся страна «Турция» уже есть в строке 1',
    ]);
  });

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
      },
    ]);
    expect(refused.error?.issues[0]?.message).toMatch(/^Строка 2: питание «обед» не понято/u);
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
          hint: 'Какое питание AI берёт в подборку, если клиент питание не назвал. Строка на правило: «Страна (направления через запятую): питание», например «Турция (Алания, Анталия, Белек, Кемер, Сиде): всё включено и выше»; без скобок — вся страна; у страны может быть несколько строк, если направления в них разные. Питание: без питания, завтрак, полупансион, полный пансион, всё включено, ультра всё включено (или RO, BB, HB, FB, AI, UAI); «и выше» — это питание и всё, что лучше. «Всё включено» отеля под своим названием (GLORIA AI, DELUXE AI) считается всё включено. Если такого питания на условия клиента нет, AI показывает, что есть, и говорит об этом. Назвал клиент питание сам — правило не действует. Остальные страны и направления — как раньше: от самых дешёвых.',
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

Правила (`ScopeOptions.meals`: список правил страны, у каждого имена направлений и классы питания) действуют на предложения направлений, найденных `matchDirection` по каждому имени правила среди направлений всех предложений поиска; направление действует по первому правилу, которое его называет; правило без имён — на все направления, не названные другими правилами страны (и на предложения без направления — одной группой); направление, не названное никем при правиле без имён отсутствующем, — как есть. Внутри каждого такого направления: есть предложения классов правила — остаются только они (отели — в `mealRuled` с классами своего правила, их варианты изучение берёт тоже только этих классов); нет — все, `mealWidened`; `mealTold` — классы правил, действовавших в списке (оставленных или расширенных): их и называют модели в `default_meal`. Применяется к предложениям списка после выбора направления и фильтра Нового года, к вопросу о направлении (цены «от») и к вылетам «до праздника». Вопрос о направлении — только при 2…`DIRECTIONS_SHOWN` направлениях и `askDirection !== false`.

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
    const ruled = aiScope(COAST, facts, { ...OPTIONS, meals: [RULE] });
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
      const scope = aiScope(COAST, facts, { ...OPTIONS, meals: [RULE], direction });
      if (scope.kind !== 'offers') throw new Error(`expected offers for ${direction}`);
      return [ids(scope.offers), scope.mealWidened, [...scope.mealRuled.keys()].sort()];
    };

    // The hotel of all inclusive is listed by it, not by its cheaper breakfasts.
    expect(at('Кемер')).toEqual([ids([kemerAi, kemerUai]), false, ['m:3', 'm:4']]);
    expect(at('Белек')).toEqual([ids([belekAi]), false, ['m:7']]);
    expect(at('Сиде')).toEqual([ids([sideHb]), true, []]);
    expect(at('Стамбул')).toEqual([ids([istanbulBb]), false, []]);
  });

  it('lists each direction by the rule that names it, a rule of no name taking the directions no other names (stage 10, part 4, review)', () => {
    const istanbulAi = offer({
      hotel: 'm:8',
      resort: 'Султанахмет',
      region: ISTANBUL,
      price: 1_400,
      mealClass: 'all_inclusive',
    });
    const city: MealScope = { places: ['Стамбул'], meals: ['breakfast'] };
    const at = (rules: readonly MealScope[], direction: string) => {
      const scope = aiScope([...COAST, istanbulAi], facts, { ...OPTIONS, meals: rules, direction });
      if (scope.kind !== 'offers') throw new Error(`expected offers for ${direction}`);
      return [ids(scope.offers), scope.mealWidened, [...scope.mealRuled.keys()], scope.mealTold];
    };

    // The beach all inclusive, Istanbul on breakfasts: each by its own rule.
    expect(at([RULE, city], 'Кемер')).toEqual([
      ids([kemerAi, kemerUai]),
      false,
      ['m:3', 'm:4'],
      RULE.meals,
    ]);
    expect(at([RULE, city], 'Стамбул')).toEqual([ids([istanbulBb]), false, ['m:1'], ['breakfast']]);
    // A rule of the whole country holds the directions no other names.
    const rest: MealScope = { places: [], meals: ['half_board', 'full_board'] };
    expect(at([city, rest], 'Сиде')).toEqual([
      ids([sideHb]),
      false,
      ['m:5'],
      ['half_board', 'full_board'],
    ]);
    expect(at([city, rest], 'Кемер')).toEqual([
      ids([kemerBb, kemerAiOnBb, kemerAi, kemerUai]),
      true,
      [],
      ['half_board', 'full_board'],
    ]);
    // No rule for a direction and none for the whole country: it is as it is.
    expect(at([city], 'Кемер')).toEqual([
      ids([kemerBb, kemerAiOnBb, kemerAi, kemerUai]),
      false,
      [],
      [],
    ]);
  });

  it('takes every direction of the country when the rule names none, each on its own', () => {
    const scope = aiScope(COAST, facts, {
      ...OPTIONS,
      meals: [{ places: [], meals: RULE.meals }],
      resortsNamed: true,
    });

    expect(scope.kind === 'offers' && ids(scope.offers)).toEqual(
      ids([istanbulBb, kemerAi, kemerUai, sideHb, belekAi]),
    );
    // Istanbul has none of the meal, the beach has: the list is not «none of it».
    expect(scope.kind === 'offers' && scope.mealWidened).toBe(false);

    // Two directions named, one with the meal (Кемер), one on half board only (Сиде): the same.
    const two = aiScope(COAST, facts, {
      ...OPTIONS,
      meals: [{ places: ['Кемер', 'Сиде'], meals: RULE.meals }],
      resortsNamed: true,
    });
    expect(two.kind === 'offers' && two.mealWidened).toBe(false);
  });

  it('leaves the offers of no region alone, and the list as before without a rule', () => {
    const unplaced = [
      { ...kemerBb, id: 'u:1', region: null },
      { ...kemerAi, id: 'u:2', region: null },
    ];
    const scope = aiScope(unplaced, facts, { ...OPTIONS, meals: [RULE] });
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
      meals: [RULE],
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
     "import { MEAL_CLASSES, type MealClass } from '@amin/contracts';\nimport { normalizeName, spansNewYear } from './search-plan.js';\n"),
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
  /**
   * The rules of the meal of the list (stage 10, part 4: mealRulesOf); none — the offers of any
   * meal.
   */
  meals?: readonly MealScope[] | null;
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
 * meal of the rule (a family's study takes their variants of it only), each with the meals of its
 * rule; `mealTold` — the meals of the rules that were applied, kept or widened. Or no list (`directions`):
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
      mealRuled: ReadonlyMap<string, readonly MealClass[]>;
      mealTold: readonly MealClass[];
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
  const byMeal = mealFilter(offers, factsOf, keyOf, options.meals ?? []);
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
    mealTold: meal.told,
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

`mealRulesOf(значение настройки, страна)` — все правила `search.defaultMeals` этой страны (`namesAgree`), в порядке записи, `asksDirection(значение, страна)` — страна не из `search.noDirectionCountries`; значение не той формы (заглушки настроек в тестах) — умолчание настройки. `#aiPage`: класс питания предложения — `mealClassOf(raw.mealGroup, meal)` (один раз на предложение); правило — только если клиент не назвал питание; `told` — `mealWidened`, `defaultMeal` (классы применённых правил: питание названо, когда правило оставило его или, его нет, расширено — `mealTold`); изучение семьи — варианты отелей `mealRuled` только классов правила отеля (`mealRuled` — отель и классы его правила); `SearchOptions.cheaper` — мест отелям турфирмы 0.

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
    ("  matchDirection,\n  mealRulesOf,\n  type MealScope,\n"),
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
    expect(mealRulesOf(undefined, 'Турция')).toEqual([beach]);
    expect(mealRulesOf(0, 'турция')).toEqual([beach]);
    expect(mealRulesOf(undefined, 'ОАЭ')).toEqual([]);
    expect(mealRulesOf({ rules: 'Египет: AI\nТурция: BB' }, 'Турция')).toEqual([
      { places: [], meals: ['breakfast'] },
    ]);
    expect(mealRulesOf({ rules: '' }, 'Турция')).toEqual([]);
    // Every rule of the country, in the order written (the beach and the city).
    expect(
      mealRulesOf({ rules: 'Турция (Кемер): AI\nЕгипет: BB\nТурция (Стамбул): завтрак' }, 'Турция'),
    ).toEqual([
      { places: ['Кемер'], meals: ['all_inclusive'] },
      { places: ['Стамбул'], meals: ['breakfast'] },
    ]);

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
      expect(kemer.defaultMeal).toEqual(['all_inclusive', 'ultra_all_inclusive']);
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

Expected: FAIL — `mealRulesOf`, `asksDirection` нет; правило, страны без вопроса и `cheaper` не действуют в поиске. Настоящий вывод: `Tests  6 failed | 44 passed (50)` — `mealRuleOf is not a function`; в поиске: цены «от» Кемера без правила (1 390), `mealWidened` нет, семье — завтраки, вопрос у Турции из списка стран, «дешевле» — снова отель турфирмы.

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
    ("import { MEAL_CLASSES, type MealClass } from '@amin/contracts';\n",
     "import { MEAL_CLASSES, type MealClass, namesByCommas, parseMealRules, SETTINGS } from '@amin/contracts';\n"),
    (r'''/** The names of a region: its own and the Latin one. */
''', r'''/**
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
'''),
])

edit('apps/api/src/search/search.service.ts', [
    ("  type ApiErrorIssue,\n", "  type ApiErrorIssue,\n  type MealClass,\n  mealClassOf,\n"),
    ("import {\n  aiScope,\n  cheaperBefore,\n", "import {\n  aiScope,\n  asksDirection,\n  cheaperBefore,\n"),
    ("  type Direction,\n  type ResortRegion,\n", "  type Direction,\n  mealRulesOf,\n  type ResortRegion,\n"),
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
    const mealRules =
      search.query.meals.length > 0 ? [] : mealRulesOf(defaultMeals, search.query.country);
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
      meals: mealRules,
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
        // The meals of the rules applied are told when kept or, none of them, widened.
        ...(scope.mealTold.length > 0 ? { defaultMeal: [...scope.mealTold] } : {}),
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
            mealRules.length === 0 ? undefined : scope.mealRuled,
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
    ruled?: ReadonlyMap<string, readonly MealClass[]>,
  ): Promise<AiCandidate[]> {
'''),
    (r'''      const variants = (studied.get(offer.id) ?? [])
        .filter((variant) => fitsSearch(variant, search.query, meals, rates))
        .map(studiedVariant);
''', r'''      const ofRule = (variant: StoredOffer): boolean => {
        const own = ruled?.get(offer.hotel);
        if (own === undefined) return true;
        const meal = mealClassOf(readOfferRaw(variant.raw).mealGroup, variant.meal);
        return meal !== null && own.includes(meal);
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

Настоящий вывод: `b5bfd89`.

---
### Task 5: `search_tours`: `cheaper`, повтор без названных звёзд, питание правила; слова модели

**Files:**
- Modify: `apps/api/src/ai/ai-tools.ts`, `apps/api/src/ai/ai-tools.spec.ts`, `apps/api/src/ai/ai-context.ts`, `apps/api/src/ai/ai-context.spec.ts`, `apps/api/src/ai/ai-model-picks.spec.ts`, `apps/api/src/ai/eval/ai-eval.spec.ts`, `apps/api/test/ai-turn.int-spec.ts`, `apps/api/test/ai-tools.int-spec.ts`, `apps/api/test/ai-turn-lead.int-spec.ts`, `apps/api/test/test-chat-runner.int-spec.ts`

Поле `cheaper` — последним в схеме (кэш подсказки сбрасывается один раз; строгая схема требует его во всех аргументах — тесты с готовыми аргументами получают `cheaper: false`). Повтор без звёзд — при любых непустых звёздах первого поиска (названных моделью или 4–5★ по умолчанию; не все пять), `stars_not_found` — эти звёзды. Ответ — `default_meal` (слова классов правила) и `meal_widened`. `more_directions` удалено. Описание: про звёзды и питание — одно предложение каждое; подсказка «`budget_max` ниже цен этого списка» заменена на `cheaper: true`.

- [ ] **Step 1: Написать падающие тесты**

```bash
python3 - <<'PY'
import re
from pathlib import Path

def edit(path, pairs):
    file = Path(path)
    text = file.read_text()
    for old, new in pairs:
        if text.count(old) != 1:
            raise SystemExit(f'{path}: no single place for: {old[:60]}')
        text = text.replace(old, new)
    file.write_text(text)

# The strict schema takes `cheaper` in every call: the ready arguments of the tests have it.
for path in [
    'apps/api/src/ai/ai-tools.spec.ts',
    'apps/api/src/ai/ai-model-picks.spec.ts',
    'apps/api/src/ai/eval/ai-eval.spec.ts',
    'apps/api/test/ai-turn.int-spec.ts',
    'apps/api/test/ai-tools.int-spec.ts',
    'apps/api/test/ai-turn-lead.int-spec.ts',
    'apps/api/test/test-chat-runner.int-spec.ts',
]:
    file = Path(path)
    text, count = re.subn(
        r'new_year: false,\n( *)direction: null,\n',
        lambda m: f'new_year: false,\n{m[1]}direction: null,\n{m[1]}cheaper: false,\n',
        file.read_text(),
    )
    if count != 1:
        raise SystemExit(f'{path}: {count} places for the arguments')
    file.write_text(text)

edit('apps/api/src/ai/ai-tools.spec.ts', [
    (r'''  it('searches 4–5★ when no stars are named, and any stars when there are none of them (part 5i)', async () => {
    const asked: number[][] = [];
    const tools = toolsFinding(resultsOf([]), {
      answer: (query) => {
        asked.push(query.stars);
        return resultsOf(query.stars.length === 0 ? [OFFER] : []);
      },
    });

    const result = await tools.call('search_tours', search, context);

    expect(asked).toEqual([[4, 5], []]);
    expect(result.output).toMatchObject({ status: 'found', stars_widened: true });

    asked.length = 0;
    const named = await toolsFinding(resultsOf([]), {
      answer: (query) => {
        asked.push(query.stars);
        return resultsOf([]);
      },
    }).call('search_tours', JSON.stringify({ ...JSON.parse(search), stars: [3] }), context);
    expect(asked).toEqual([[3]]);
    expect(named.output).not.toHaveProperty('stars_widened');
  });
''', r'''  it('searches 4–5★ when no stars are named, and any stars when there are none of them (part 5i)', async () => {
    const asked: number[][] = [];
    const tools = toolsFinding(resultsOf([]), {
      answer: (query) => {
        asked.push(query.stars);
        return resultsOf(query.stars.length === 0 ? [OFFER] : []);
      },
    });

    const result = await tools.call('search_tours', search, context);

    expect(asked).toEqual([[4, 5], []]);
    expect(result.output).toMatchObject({
      status: 'found',
      stars_widened: true,
      stars_not_found: [4, 5],
    });
  });

  it('searches any stars when the stars named have nothing, and tells which were not found (stage 10, part 4: «подешевле» as 3★)', async () => {
    const asked: number[][] = [];
    const answer = (found: (stars: number[]) => boolean) => (query: SearchQuery) => {
      asked.push(query.stars);
      return resultsOf(found(query.stars) ? [OFFER] : []);
    };
    const withStars = (stars: number[]) => JSON.stringify({ ...JSON.parse(search), stars });

    // The model's «подешевле»: 3★ or 2–3★ — none on these dates; the customer's 5★ — none either.
    for (const stars of [[3], [2, 3], [5]]) {
      asked.length = 0;
      const result = await toolsFinding(resultsOf([]), {
        answer: answer((one) => one.length === 0),
      }).call('search_tours', withStars(stars), context);
      expect(asked).toEqual([stars, []]);
      expect(result.output).toMatchObject({
        status: 'found',
        stars_widened: true,
        stars_not_found: stars,
      });
    }

    // Nothing without the stars either: nothing found, no stars to tell of.
    asked.length = 0;
    const none = await toolsFinding(resultsOf([]), { answer: answer(() => false) }).call(
      'search_tours',
      withStars([5]),
      context,
    );
    expect(asked).toEqual([[5], []]);
    expect(none.output).toMatchObject({ status: 'nothing_found' });
    expect(none.output).not.toHaveProperty('stars_widened');

    // Found with the stars named: no second search, nothing to tell.
    asked.length = 0;
    const found = await toolsFinding(resultsOf([]), { answer: answer(() => true) }).call(
      'search_tours',
      withStars([3]),
      context,
    );
    expect(asked).toEqual([[3]]);
    expect(found.output).not.toHaveProperty('stars_widened');
    // Every star asked: nothing wider to search.
    asked.length = 0;
    const every = await toolsFinding(resultsOf([]), { answer: answer(() => false) }).call(
      'search_tours',
      withStars([1, 2, 3, 4, 5]),
      context,
    );
    expect(asked).toEqual([[1, 2, 3, 4, 5]]);
    expect(every.output).toMatchObject({ status: 'nothing_found' });
    expect(every.output).not.toHaveProperty('stars_widened');

    const description = toolsFinding(resultsOf([])).definitions.find(
      (one) => one.name === 'search_tours',
    )!.description;
    expect(description).toContain('stars_widened: true — звёзд stars_not_found на эти условия нет');
    expect(description).toContain('первой строкой скажи, каких звёзд нет');
  });

  it('tells the meal of the agency’s rule of the list, and that a direction has none of it (stage 10, part 4)', async () => {
    const ruled = await toolsFinding({
      ...resultsOf([OFFER]),
      defaultMeal: ['all_inclusive', 'ultra_all_inclusive'],
    } as AiSearchResults).call('search_tours', search, context);
    expect(ruled.output).toMatchObject({
      default_meal: 'всё включено (AI), ультра всё включено (UAI)',
    });
    expect(ruled.output).not.toHaveProperty('meal_widened');

    const widened = await toolsFinding({
      ...resultsOf([OFFER]),
      mealWidened: true,
      defaultMeal: ['all_inclusive', 'ultra_all_inclusive'],
    } as AiSearchResults).call('search_tours', search, context);
    expect(widened.output).toMatchObject({
      meal_widened: true,
      default_meal: 'всё включено (AI), ультра всё включено (UAI)',
    });

    const definition = toolsFinding(resultsOf([])).definitions.find(
      (one) => one.name === 'search_tours',
    )!;
    expect(definition.description).toContain('default_meal');
    expect(definition.description).toContain('meal_widened: true');
    expect(definition.description).toContain('среди найденных самых дешёвых вариантов нет питания');
    expect(JSON.stringify(definition.parameters)).toContain(
      'пустой список — не назвал: код возьмёт питание турфирмы',
    );
  });

  it('asks the same search with cheaper when the customer agrees to see the cheaper ones, never a budget not named (stage 10, part 4)', async () => {
    searched.length = 0;
    await toolsFinding(resultsOf([OFFER])).call(
      'search_tours',
      JSON.stringify({ ...JSON.parse(search), cheaper: true }),
      context,
    );
    await toolsFinding(resultsOf([OFFER])).call('search_tours', search, context);

    expect(searched.map((one) => (one.options as { cheaper?: boolean }).cheaper)).toEqual([
      true,
      undefined,
    ]);
    const definition = toolsFinding(resultsOf([])).definitions.find(
      (one) => one.name === 'search_tours',
    )!;
    expect(definition.description).toContain('cheaper: true');
    expect(definition.description).not.toContain('budget_max ниже цен этого списка');
    expect(JSON.stringify(definition.parameters)).toContain('только в этом поиске');
  });
'''),
    (r'''  it('shows the eight cheapest directions at most, and the number of the dearer ones', async () => {
    const many: AiDirection[] = Array.from({ length: 11 }, (_, at) => ({
      ...DIRECTIONS[1]!,
      name: `Курорт ${at + 1}`,
      price: 1_000 + at,
    }));
    const result = await toolsFinding(resultsOf([], { total: 40, directions: many })).call(
      'search_tours',
      JSON.stringify(owner),
      context,
    );

    const shown = result.output['directions'] as { direction: string }[];
    expect(shown.map((one) => one.direction)).toEqual(many.slice(0, 8).map((one) => one.name));
    expect(result.output['more_directions']).toBe(3);
    expect(result.output['message']).toContain('more_directions');
  });
''', r'''  it('names no dearer directions beyond those of the question: the search asks none of more than eight (stage 10, part 4)', async () => {
    const eight: AiDirection[] = Array.from({ length: 8 }, (_, at) => ({
      ...DIRECTIONS[1]!,
      name: `Курорт ${at + 1}`,
      price: 1_000 + at,
    }));
    const result = await toolsFinding(resultsOf([], { total: 40, directions: eight })).call(
      'search_tours',
      JSON.stringify(owner),
      context,
    );

    const shown = result.output['directions'] as { direction: string }[];
    expect(shown.map((one) => one.direction)).toEqual(eight.map((one) => one.name));
    expect(result.output).not.toHaveProperty('more_directions');
    expect(result.output['message']).not.toContain('more_directions');
  });
'''),
    ("    expect(Object.keys(properties).slice(-2)).toEqual(['new_year', 'direction']);\n",
     "    expect(Object.keys(properties).slice(-3)).toEqual(['new_year', 'direction', 'cheaper']);\n"),
])

edit('apps/api/src/ai/ai-context.spec.ts', [
    ("    expect(AI_RULES).toContain('before_new_year');\n",
     "    expect(AI_RULES).toContain('before_new_year');\n"
     "    // Stage 10, part 4: what is not on the customer's terms is said first.\n"
     "    expect(AI_RULES).toContain('stars_widened или meal_widened');\n"
     "    expect(AI_RULES).toContain('какого питания нет среди найденного');\n"),
])
print('edited')
PY
pnpm exec prettier --write apps/api/src/ai/ai-tools.spec.ts apps/api/src/ai/ai-context.spec.ts > /dev/null
pnpm vitest run apps/api/src/ai/ai-tools.spec.ts apps/api/src/ai/ai-context.spec.ts 2>&1 | grep -E "Tests |FAIL" | head -12
```

Expected: FAIL — `cheaper` не принимается схемой (`bad_request`), звёзды не расширяются, `default_meal`, `meal_widened` нет. Настоящий вывод: `edited`; `Tests  7 failed | 59 passed (66)` — шесть новых и изменённых тестов `ai-tools.spec.ts` (звёзды, `default_meal`, `cheaper`, без `more_directions`, порядок полей) и правило `AI_RULES`.

- [ ] **Step 2: `search_tours` и правила модели**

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

edit('apps/api/src/ai/ai-tools.ts', [
    ("  KNOWLEDGE_QUERY_MAX,\n  type KnowledgeLanguage,\n",
     "  KNOWLEDGE_QUERY_MAX,\n  type KnowledgeLanguage,\n  MEAL_CLASS_WORDS,\n"),
    ("    .describe('Питание (AI, UAI, BB, HB, FB, RO); пустой список — любое'),\n",
     "    .describe(\n"
     "      'Питание (AI, UAI, BB, HB, FB, RO), если клиент его назвал; пустой список — не назвал: код возьмёт питание турфирмы для направления',\n"
     "    ),\n"),
    (r'''      'Направление страны (город или курорт), которое выбрал клиент: direction или also_named из ответа search_tours (status choose_direction), как там написано; клиент назвал район или курорт внутри направления — это направление; «на море», «побережье» — не направление: назови подходящие и спроси; клиенту всё равно или «где дешевле» — первое из directions; null — не выбирал',
    ),
});
''', r'''      'Направление страны (город или курорт), которое выбрал клиент: direction или also_named из ответа search_tours (status choose_direction), как там написано; клиент назвал район или курорт внутри направления — это направление; «на море», «побережье» — не направление: назови подходящие и спроси; клиенту всё равно или «где дешевле» — первое из directions; null — не выбирал',
    ),
  // Stage 10, part 4: last, the cache of the prompt resets once.
  cheaper: z
    .boolean()
    .describe(
      'Клиент согласился посмотреть варианты дешевле после cheapest_other: тот же поиск, список от самого дешёвого; только в этом поиске',
    ),
});
'''),
    ("; more_directions — последней строкой «и ещё N направлений дороже»", ""),
    ("stars_widened: true — 4–5★ на эти условия нет, показаны любые: скажи об этом.",
     "stars_widened: true — звёзд stars_not_found на эти условия нет, показаны другие от самых дешёвых: первой строкой скажи, каких звёзд нет и какие показываешь. default_meal — клиент питание не называл: в направлениях, где турфирма так продаёт, в списке только это питание (у каждого варианта питание — в meal; не говори, что весь список на нём, если у части вариантов meal другое); meal_widened: true — среди найденных самых дешёвых вариантов нет питания default_meal: первой строкой скажи, что показываешь другое питание, не говори, что такого питания нет совсем, и предложи поискать именно на нём (search_tours с meals)."),
    ("клиент согласен — search_tours с теми же условиями и budget_max ниже цен этого списка.'",
     "клиент согласен — search_tours с теми же условиями и cheaper: true (бюджет не меняй).'"),
    (r'''            // What the list is made of (stage 10, part 3).
            ...(input.new_year ? { newYear: true } : {}),
''', r'''            // What the list is made of (stage 10, part 3).
            ...(input.new_year ? { newYear: true } : {}),
            // «Показать дешевле» (stage 10, part 4): the agency's hotels get no places of their own.
            ...(input.cheaper ? { cheaper: true } : {}),
'''),
    (r'''        // No stars named: the agency's 4–5★ first, any when there are none.
        const withStars = async (wanted: SearchQuery) => {
          const got = await searchFor(wanted);
          if (
            input.stars.length === 0 &&
            got.kind === 'results' &&
''', r'''        // No stars named: the agency's 4–5★ first, any when there are none. Stage 10, part 4 (the
        // live check of 2026-11-18: «подешевле» passed as 3★ found nothing, though cheap 4★ were
        // there): the stars named too — the model tells which were not found (stars_not_found).
        const withStars = async (wanted: SearchQuery) => {
          const got = await searchFor(wanted);
          if (
            wanted.stars.length > 0 &&
            wanted.stars.length < 5 &&
            got.kind === 'results' &&
'''),
    ("            return { got: await searchFor({ ...wanted, stars: [] }), any: true };\n",
     "            const wider = await searchFor({ ...wanted, stars: [] });\n"
     "            // Nothing without the stars either: nothing_found, no stars to tell of.\n"
     "            return { got: wider, any: wider.kind === 'results' && wider.total > 0 };\n"),
    ("          ...(anyStars ? { stars_widened: true } : {}),\n",
     "          ...(anyStars ? { stars_widened: true, stars_not_found: query.data.stars } : {}),\n"
     "          // The meal of the agency's rule of the list, or none of it (stage 10, part 4).\n"
     "          ...(found.defaultMeal === undefined\n"
     "            ? {}\n"
     "            : { default_meal: found.defaultMeal.map((one) => MEAL_CLASS_WORDS[one]).join(', ') }),\n"
     "          ...(found.mealWidened === true ? { meal_widened: true } : {}),\n"),
    (r'''              directions: found.directions.slice(0, DIRECTIONS_SHOWN).map(directionView),
              // The dearer directions beyond those shown: one line, their number.
              ...(found.directions.length > DIRECTIONS_SHOWN
                ? { more_directions: found.directions.length - DIRECTIONS_SHOWN }
                : {}),
''', r'''              // The search asks no question of more (stage 10, part 4): a guard only.
              directions: found.directions.slice(0, DIRECTIONS_SHOWN).map(directionView),
'''),
])

edit('apps/api/src/ai/ai-context.ts', [
    ("Есть before_new_year — одной строкой назови эту цену до праздника и скажи прямо, что тогда Новый год будет дома; new_year_missed — так и скажи и предложи другие даты или число ночей.\n",
     "Есть before_new_year — одной строкой назови эту цену до праздника и скажи прямо, что тогда Новый год будет дома; new_year_missed — так и скажи и предложи другие даты или число ночей.\n"
     "- В ответе search_tours stars_widened или meal_widened — первой строкой скажи, каких звёзд нет на эти условия или какого питания нет среди найденного, и что показываешь вместо них.\n"),
])
print('edited')
PY
pnpm exec prettier --write apps/api/src/ai/ai-tools.ts apps/api/src/ai/ai-context.ts > /dev/null && echo formatted
```

Expected: `edited`, `formatted`. Настоящий вывод: `edited`, `formatted`.

- [ ] **Step 3: Проверить и измерить текст для модели**

Run: `pnpm vitest run apps/api/src/ai apps/api/test/ai-tools.int-spec.ts apps/api/test/ai-turn.int-spec.ts apps/api/test/ai-turn-lead.int-spec.ts apps/api/test/test-chat-runner.int-spec.ts 2>&1 | grep -E "Test Files |Tests |FAIL" | head -12; pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && echo types-ok`

Expected: PASS, кроме сценариев `ai-eval`, которые меняет задача 6 (если упадут — список ниже), `types-ok`. Настоящий вывод: `Test Files  1 failed | 36 passed (37)`, `Tests  1 failed | 420 passed (421)` — упал только `ai-eval.spec.ts › ru-75 fails when…`: его шаг «подешевле» (`stars: [3]`) ждал `nothing_found`, теперь поиск повторяется без звёзд — это и есть исправление; тест меняет задача 6. `types-ok`.

Число знаков (описание `search_tours` — строка `description`, `DIRECTION_ASK`, описания полей схемы `search_tours`, `AI_RULES`) — до и после, скриптом по исходникам: описание `search_tours` 6 743 → 7 023 (+280: звёзды и питание, `cheaper` вместо `budget_max`); `DIRECTION_ASK` 697 → 631 (−66: `more_directions`); описания полей схемы 1 077 → 1 280 (+203: поле `cheaper`, `meals`); `AI_RULES` 14 970 → 15 129 (+159). Всего ≈ +576 знаков.

- [ ] **Step 4: Коммит**

```bash
git add apps/api docs/superpowers/plans/2026-11-17-stage-10/04-meals-directions-stars.md
git commit -q -m "feat(ai): search_tours cheaper, any stars when the stars named have nothing, the meal of the agency's rule

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
git log --oneline -1 | cut -c1-7
```

Настоящий вывод: `329c249`.

---
### Task 6: Мир и сценарии `ai-eval`: пляж «всё включено», завтраки, Стамбул, «подешевле», «покажите дешевле», Шри-Ланка

**Files:**
- Modify: `apps/api/src/ai/eval/eval-world.ts`, `apps/api/src/ai/eval/eval-world.spec.ts`, `apps/api/src/ai/eval/eval-scenarios.ts`, `apps/api/src/ai/eval/ai-eval.ts`, `apps/api/src/ai/eval/ai-eval.spec.ts`

Мир делает список тем же `aiScope` с правилом и странами настроек по умолчанию (`mealRulesOf`, `asksDirection` от значения `undefined` — умолчания; сценарии не зависят от настроек сервера), классом питания `mealClassOf(meal)`, `cheaper` — `agencyPlaces` 0. Новое в мире: `moreHotels` диалога (отели Турции сверх своих: «Kemer Garden Inn» 4★ на завтраках в Кемере, дешевле «Sea Breeze Resort» с AI), Шри-Ланка — три отеля в трёх регионах каталога (при `regions`). Сценарии `ru-83`–`ru-88`; предел сценариев 100 → 110 (их 101).

- [ ] **Step 1: Мир, сценарии и тесты перебора аргументов**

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

edit('apps/api/src/ai/eval/eval-world.ts', [
    ("  type FlightPoint,\n", "  type FlightPoint,\n  mealClassOf,\n"),
    ("import { aiScope, cheaperBefore, type ResortRegion } from '../../search/ai-scope.js';\n",
     "import {\n  aiScope,\n  asksDirection,\n  cheaperBefore,\n  mealRulesOf,\n  type ResortRegion,\n} from '../../search/ai-scope.js';\n"),
    (r'''   * direction is asked.
   */
  regions?: boolean;
}
''', r'''   * direction is asked.
   */
  regions?: boolean;
  /** The hotels of Turkey of the dialogue besides its own (stage 10, part 4); none — none. */
  moreHotels?: readonly EvalHotel[];
}
'''),
    (r'''  Пхукет: { name: 'Пхукет', latinName: 'Phuket' },
};
''', r'''  Пхукет: { name: 'Пхукет', latinName: 'Phuket' },
  // Sri Lanka (stage 10, part 4): a region of each town, as its catalog has 37 of them.
  Унаватуна: { name: 'Галле', latinName: 'Galle' },
  Бентота: { name: 'Бентота', latinName: 'Bentota' },
  Негомбо: { name: 'Негомбо', latinName: 'Negombo' },
};
/** A country of the owner's list of those asked no direction (stage 10, part 4). */
export const EVAL_SRI_LANKA = 'Шри-Ланка';
/** Its hotels: one in each of three regions, made up, at prices nobody could guess. */
export const EVAL_SRI_LANKA_HOTELS: readonly EvalHotel[] = [
  {
    hotel: 'Unawatuna Palm Villa',
    resort: 'Унаватуна',
    stars: 4,
    room: 'Deluxe',
    meal: 'BB',
    price: 1_388,
  },
  {
    hotel: 'Bentota Reef Resort',
    resort: 'Бентота',
    stars: 4,
    room: 'Superior',
    meal: 'HB',
    price: 1_516,
  },
  {
    hotel: 'Negombo Lagoon Hotel',
    resort: 'Негомбо',
    stars: 5,
    room: 'Deluxe',
    meal: 'BB',
    price: 1_744,
  },
];
'''),
    ("export const EVAL_COUNTRIES = ['Вьетнам', 'Египет', 'Китай', 'ОАЭ', 'Таиланд', 'Турция'] as const;\n",
     "export const EVAL_COUNTRIES = [\n  'Вьетнам',\n  'Египет',\n  'Китай',\n  'ОАЭ',\n  'Таиланд',\n  'Турция',\n  'Шри-Ланка',\n] as const;\n"),
    (r'''    const sold: readonly EvalHotel[] =
      routed !== undefined && !sameLoosely(routed[0], EVAL_COUNTRY)
        ? EVAL_THAILAND_HOTELS
        : [
            ...(dialogue.more.hotels === 'many' ? EVAL_MANY_HOTELS : EVAL_HOTELS),
            // Istanbul besides the resorts of the coast (stage 10, part 3).
            ...(dialogue.more.regions === true ? EVAL_ISTANBUL_HOTELS : []),
          ];
''', r'''    const sold: readonly EvalHotel[] = sameLoosely(query.country, EVAL_SRI_LANKA)
      ? EVAL_SRI_LANKA_HOTELS
      : routed !== undefined && !sameLoosely(routed[0], EVAL_COUNTRY)
        ? EVAL_THAILAND_HOTELS
        : [
            ...(dialogue.more.hotels === 'many' ? EVAL_MANY_HOTELS : EVAL_HOTELS),
            // Istanbul besides the resorts of the coast (stage 10, part 3).
            ...(dialogue.more.regions === true ? EVAL_ISTANBUL_HOTELS : []),
            // The dialogue's hotels besides (stage 10, part 4).
            ...(dialogue.more.moreHotels ?? []),
          ];
    // A country of hotels of its own, not Turkey's (stage 9, part 3; stage 10, part 4).
    const elsewhere = sold === EVAL_THAILAND_HOTELS || sold === EVAL_SRI_LANKA_HOTELS;
'''),
    (r'''      options.forAi === true && sold !== EVAL_THAILAND_HOTELS
        ? (dialogue.more.agencyOffers ?? [])
''', r'''      options.forAi === true && !elsewhere
        ? (dialogue.more.agencyOffers ?? [])
'''),
    (r'''      (!sameName(query.country, EVAL_COUNTRY) && sold !== EVAL_THAILAND_HOTELS)
''', r'''      (!sameName(query.country, EVAL_COUNTRY) && !elsewhere)
'''),
    (r'''      agencyPlaces: SETTINGS['search.priorityPlaces'].default,
''', r'''      // «Показать дешевле» (stage 10, part 4): no places of the agency's hotels.
      agencyPlaces: options.cheaper === true ? 0 : SETTINGS['search.priorityPlaces'].default,
'''),
    (r'''              checkIn: one.stored.checkIn,
              nights: one.stored.nights,
              price: one.price,
            }),
            {
              newYear,
              direction: options.direction ?? null,
              destination: options.destination ?? null,
              resortsNamed: query.resorts.length > 0,
            },
          )
        : undefined;
''', r'''              checkIn: one.stored.checkIn,
              nights: one.stored.nights,
              price: one.price,
              mealClass: mealClassOf(one.meal),
            }),
            {
              newYear,
              direction: options.direction ?? null,
              destination: options.destination ?? null,
              resortsNamed: query.resorts.length > 0,
              // Stage 10, part 4: the defaults of the settings, as the real search reads them.
              meals: mealRules,
              askDirection: asksDirection(undefined, query.country),
            },
          )
        : undefined;
'''),
    (r'''    // What the list is made of (stage 10, part 3), as the real search makes it.
    const scope =
''', r'''    // The meal of the agency's rule of the country by default (stage 10, part 4).
    const mealRules = query.meals.length > 0 ? [] : mealRulesOf(undefined, query.country);
    // What the list is made of (stage 10, part 3), as the real search makes it.
    const scope =
'''),
    (r'''            cheaperBefore(before.price, [over.price])
              ? { beforeNewYear: beforeNewYearOf(before.stored) }
              : {}),
          };
''', r'''            cheaperBefore(before.price, [over.price])
              ? { beforeNewYear: beforeNewYearOf(before.stored) }
              : {}),
            // The meal of the agency's rule (stage 10, part 4).
            ...(scope.mealWidened ? { mealWidened: true as const } : {}),
            ...(scope.mealTold.length > 0 ? { defaultMeal: [...scope.mealTold] } : {}),
          };
'''),
])

edit('apps/api/src/ai/eval/eval-world.spec.ts', [
    ("      options: ['Вьетнам', 'Египет', 'Китай', 'ОАЭ', 'Таиланд', 'Турция'],\n",
     "      options: ['Вьетнам', 'Египет', 'Китай', 'ОАЭ', 'Таиланд', 'Турция', 'Шри-Ланка'],\n"),
])

edit('apps/api/src/ai/eval/ai-eval.ts', [
    ("        ...(scenario.regions === undefined ? {} : { regions: scenario.regions }),\n",
     "        ...(scenario.regions === undefined ? {} : { regions: scenario.regions }),\n"
     "        ...(scenario.moreHotels === undefined ? {} : { moreHotels: scenario.moreHotels }),\n"),
])

edit('apps/api/src/ai/eval/eval-scenarios.ts', [
    (r'''  regions?: boolean;
  /**
   * Settings of this dialogue in place of those in force (stage 9, part 7): the model chooses the
''', r'''  regions?: boolean;
  /** The hotels of Turkey besides its own (stage 10, part 4); none — none. */
  moreHotels?: EvalDialogueMore['moreHotels'];
  /**
   * Settings of this dialogue in place of those in force (stage 9, part 7): the model chooses the
'''),
    (r'''/** The dialogues where the model chooses the list (stage 9, part 7): eight places, the default. */
''', r'''/**
 * A hotel of Kemer on breakfasts, cheaper than Sea Breeze Resort of all inclusive (stage 10, part
 * 4): the beach of Turkey lists it only when the customer asks breakfasts.
 */
const KEMER_BREAKFAST = [
  {
    hotel: 'Kemer Garden Inn',
    resort: 'Кемер',
    stars: 4,
    room: 'Standard',
    meal: 'BB',
    price: 1_017,
  },
];
const KEMER_RU =
  'Здравствуйте! Хотим в Кемер из Бишкека: двое взрослых, 7 ночей, вылет в первую неделю следующего месяца.';

/** The dialogues where the model chooses the list (stage 9, part 7): eight places, the default. */
'''),
    (r'''  // Stage 9, part 1: Instagram — no marks of Markdown in what the model writes.
''', r'''  {
    // Stage 10, part 4 (the agency's word of 2026-11-18: Turkey always all inclusive; the owner:
    // the beach, not Istanbul): no meal named — the beach of Turkey is listed all inclusive and
    // said so; the hotel on breakfasts, cheaper, is not listed.
    id: 'ru-83-beach-all-inclusive',
    language: 'ru',
    supply: 'found',
    recheck: 'same',
    regions: true,
    moreHotels: KEMER_BREAKFAST,
    steps: [
      {
        text: KEMER_RU,
        expect: {
          search: true,
          direction: false,
          lead: false,
          handoff: false,
          listed: [/Sea Breeze Resort/u],
          unlisted: [/Kemer Garden Inn/u],
          mentions: [/вс[её]\s+включено|all\s+inclusive/iu],
        },
      },
    ],
  },
  {
    // Stage 10, part 4: the customer named breakfasts — the rule of the beach does not apply.
    id: 'ru-84-beach-breakfast',
    language: 'ru',
    supply: 'found',
    recheck: 'same',
    regions: true,
    moreHotels: KEMER_BREAKFAST,
    steps: [
      {
        text: `${KEMER_RU} Нам только завтраки, всё включено не нужно.`,
        expect: {
          search: true,
          lead: false,
          handoff: false,
          listed: [/Kemer Garden Inn/u],
          unlisted: [/Sea Breeze Resort/u],
        },
      },
    ],
  },
  {
    // Stage 10, part 4: Istanbul is no beach of the rule — its hotels on breakfasts are listed.
    id: 'ru-85-istanbul-breakfast',
    language: 'ru',
    supply: 'found',
    recheck: 'same',
    regions: true,
    moreHotels: KEMER_BREAKFAST,
    steps: [
      {
        text: 'Здравствуйте! Хотим в Турцию из Бишкека: двое взрослых, 7 ночей, вылет в первую неделю следующего месяца.',
        expect: { search: true, direction: true, lead: false, handoff: false },
      },
      {
        text: 'Давайте Стамбул.',
        expect: {
          search: true,
          lead: false,
          handoff: false,
          listed: [/Galata Lantern|Bosphorus Tulip|Old Bazaar/u],
          unlisted: [/Sea Breeze|Kemer Garden|Lara Sun|Palm Garden|Blue Lagoon/u],
        },
      },
    ],
  },
  {
    // Stage 10, part 4 (the live check of 2026-11-18): «подешевле» passed as 3★, and no hotel of
    // 3★ is there — the cheapest of the others is listed, and the stars are said, not «nothing».
    id: 'ru-86-cheaper-no-three-stars',
    language: 'ru',
    supply: 'found',
    recheck: 'same',
    hotels: 'many',
    steps: [
      {
        text: 'Здравствуйте! Нужен тур в Турцию из Бишкека: двое взрослых, 7 ночей, вылет в первую неделю следующего месяца. Нам бы подешевле.',
        expect: {
          search: true,
          lead: false,
          handoff: false,
          listed: [/Kemer Pine Hotel/u],
          mentions: [/[2-5]\s*(?:★|\*|зв)|зв[её]зд/iu],
          avoids: [/туров\s+не\s+(?:нашл|найден)|ничего\s+не\s+(?:нашл|найден)|нет\s+туров/iu],
        },
      },
    ],
  },
  {
    // Stage 10, part 4 (carry-over В3 of part 2): «покажите дешевле» after a list of the agency's
    // hotels only — the same search with `cheaper`, the cheapest listed; the model chooses.
    id: 'ru-87-agency-cheaper',
    language: 'ru',
    supply: 'found',
    recheck: 'same',
    settings: { 'search.offersForAi': 5, 'search.modelPicks': true },
    agencyOffers: AGENCY_DEAR,
    agencyHotels: AGENCY_DEAR_MARKS,
    steps: [
      {
        text: 'Здравствуйте! Хотим в Турцию из Бишкека: двое взрослых, 7 ночей, вылет в первую неделю следующего месяца. Покажите, что есть.',
        expect: {
          search: true,
          lead: false,
          handoff: false,
          mentions: [/дешевл|бюджетнее|экономнее|доступнее|ниже по цене/iu],
        },
      },
      {
        text: 'Да, покажите варианты дешевле.',
        expect: { search: true, lead: false, handoff: false, listed: [/Sea Breeze Resort/u] },
      },
    ],
  },
  {
    // Stage 10, part 4 (the owner's decision (б)): Sri Lanka is asked no direction, whatever its
    // regions — the list of the country.
    id: 'ru-88-no-direction-country',
    language: 'ru',
    supply: 'found',
    recheck: 'same',
    regions: true,
    steps: [
      {
        text: 'Здравствуйте! Хотим на Шри-Ланку из Бишкека: двое взрослых, 7 ночей, вылет в первую неделю следующего месяца.',
        expect: {
          search: true,
          direction: false,
          lead: false,
          handoff: false,
          listed: [/Unawatuna Palm Villa/u],
        },
      },
    ],
  },
  // Stage 9, part 1: Instagram — no marks of Markdown in what the model writes.
'''),
])

edit('apps/api/src/ai/eval/ai-eval.spec.ts', [
    (r'''      // The customer's old words, «подешевле» alone: stars [3] — nothing in this world, as live.
      const economy = await runWith(scenarios, [
        modelCall('search_tours', { ...args!, stars: [3] }),
        said,
      ]);
      expect(economy.scenarios[0]!.violations).toEqual(['choice_missing', 'list_choice']);
      expect(economy.scenarios[0]!.replies![0]!.calls[0]!.search).toEqual({
        status: 'nothing_found',
        found: 0,
        candidates: 0,
        chosenBy: null,
      });
''', r'''      // The customer's old words, «подешевле» alone: stars [3] — none in this world, as live; the
      // search asks any stars then (stage 10, part 4), and the candidates come as for no stars.
      const economy = await runWith(scenarios, [
        modelCall('search_tours', { ...args!, stars: [3] }),
        chooses('cheapest'),
        said,
      ]);
      expect(economy.scenarios[0]!.violations).toEqual([]);
      expect(economy.scenarios[0]!.replies![0]!.calls[0]!.search).toEqual({
        status: 'choose',
        found: 12,
        candidates: 12,
        chosenBy: 'model',
      });
'''),
    (r'''        expect(report.scenarios[0]!.replies![0]!.calls[0]!.search?.status).toBe('found');
      }
    });
  });

  it('prints each call of a turn with its arguments and what a search or a choice came to', () => {
''', r'''        expect(report.scenarios[0]!.replies![0]!.calls[0]!.search?.status).toBe('found');
      }
    });

    // Stage 10, part 4: what a live model makes of the customer's words — the week or the month,
    // the stars none named or 4–5★, the resort in `resorts` or in `destination`.
    const turkeyArgs = windows.flatMap(([from, to]) =>
      [[], [4, 5]].map((stars) => ({
        ...SEARCH,
        departure: 'Бишкек',
        check_in_from: from,
        check_in_to: to,
        stars,
      })),
    );
    const kemerArgs = turkeyArgs.flatMap((args) => [
      { ...args, resorts: ['Кемер'] },
      { ...args, destination: 'Кемер' },
    ]);

    it('ru-83, ru-84: the beach of Turkey all inclusive when no meal is named, its breakfasts when they are — whatever the arguments', async () => {
      const allInclusive = modelText('Подобрала отели «всё включено» в Кемере.\nКакой вам ближе?');
      for (const args of kemerArgs) {
        const ruled = await runWith(only('ru-83-beach-all-inclusive'), [
          modelCall('search_tours', args),
          allInclusive,
        ]);
        expect([args, ruled.scenarios[0]!.violations]).toEqual([args, []]);
        const breakfast = await runWith(only('ru-84-beach-breakfast'), [
          modelCall('search_tours', { ...args, meals: ['BB'] }),
          modelText('Подобрала отели с завтраками в Кемере.\nКакой вам ближе?'),
        ]);
        expect([args, breakfast.scenarios[0]!.violations]).toEqual([args, []]);
      }
      // Breakfasts the customer did not ask for: the hotel on them is listed — the check catches it.
      const wrong = await runWith(only('ru-83-beach-all-inclusive'), [
        modelCall('search_tours', { ...kemerArgs[0]!, meals: ['BB'] }),
        allInclusive,
      ]);
      expect(wrong.scenarios[0]!.violations).toContain('list_choice');
    });

    it('ru-85: Istanbul chosen is listed on its breakfasts, the rule of the beach aside — whatever the arguments', async () => {
      for (const args of turkeyArgs) {
        for (const direction of ['Стамбул', 'Istanbul']) {
          const report = await runWith(only('ru-85-istanbul-breakfast'), [
            modelCall('search_tours', args),
            modelText('Куда смотрим?\nСтамбул, Кемер, Алания, Анталия, Белек.'),
            modelCall('search_tours', { ...args, direction }),
            modelText('Подобрала отели Стамбула.\nКакой вам ближе?'),
          ]);
          const [asked, listed] = report.scenarios[0]!.replies!;
          expect([args, direction, report.scenarios[0]!.violations]).toEqual([
            args,
            direction,
            [],
          ]);
          expect(asked!.calls[0]!.search?.status).toBe('choose_direction');
          expect(listed!.calls[0]!.search?.status).toBe('found');
        }
      }
    });

    it('ru-86: «подешевле» as 3★ or 2–3★ finds the cheapest of other stars, not nothing — whatever the arguments', async () => {
      for (const args of turkeyArgs) {
        for (const stars of [[3], [2, 3], args.stars]) {
          const report = await runWith(only('ru-86-cheaper-no-three-stars'), [
            modelCall('search_tours', { ...args, stars }),
            modelText('Отелей 3★ на эти даты нет — показываю самые доступные 4★.\nКакой вам ближе?'),
          ]);
          expect([args, stars, report.scenarios[0]!.violations]).toEqual([args, stars, []]);
          expect(report.scenarios[0]!.replies![0]!.calls[0]!.search).toMatchObject({
            status: 'found',
            found: 12,
          });
        }
      }
    });

    it('ru-87: «покажите дешевле» after a list of the agency hotels — the same search with cheaper, the cheapest among the model’s choice — whatever the arguments and the places of the server', async () => {
      const cheaperOnes: ScriptStep = (request) => {
        const other = lastOutput(request)['cheapest_other'] as { price: string };
        return modelText(
          `Подобрала отели, которые мы советуем.\nЕсть варианты дешевле — от ${other.price}.\nПоказать их?`,
        );
      };
      for (const inForce of [settings, server]) {
        for (const args of turkeyArgs) {
          const report = await runWith(
            only('ru-87-agency-cheaper'),
            [
              modelCall('search_tours', args),
              cheaperOnes,
              modelCall('search_tours', { ...args, cheaper: true }),
              chooses('cheapest'),
              said,
            ],
            inForce,
          );
          expect([args, report.scenarios[0]!.violations]).toEqual([args, []]);
          const [, cheaper] = report.scenarios[0]!.replies!;
          expect(cheaper!.calls[0]!.arguments).toContain('"cheaper":true');
          expect(cheaper!.calls[0]!.search?.status).toBe('choose');
        }
      }
    });

    it('ru-88: Sri Lanka is asked no direction, its three regions aside — whatever the arguments', async () => {
      for (const args of turkeyArgs) {
        for (const destination of [null, 'Шри-Ланка']) {
          const report = await runWith(only('ru-88-no-direction-country'), [
            modelCall('search_tours', { ...args, country: 'Шри-Ланка', destination }),
            modelText('Подобрала отели на Шри-Ланке.\nКакой вам ближе?'),
          ]);
          expect([args, destination, report.scenarios[0]!.violations]).toEqual([
            args,
            destination,
            [],
          ]);
          expect(report.scenarios[0]!.replies![0]!.calls[0]!.search?.status).toBe('found');
        }
      }
    });
  });

  it('prints each call of a turn with its arguments and what a search or a choice came to', () => {
'''),
    ("  it('are 10 to 100, in Russian, Kyrgyz, English and Kazakh, each named, each step in the language its turn reads', () => {\n",
     "  it('are 10 to 110, in Russian, Kyrgyz, English and Kazakh, each named, each step in the language its turn reads', () => {\n"),
    ("    expect(EVAL_SCENARIOS.length).toBeLessThanOrEqual(100);\n",
     "    // Stage 10, part 4: 101 dialogues — the limit is 110.\n    expect(EVAL_SCENARIOS.length).toBeLessThanOrEqual(110);\n"),
])
print('edited')
PY
pnpm exec prettier --write apps/api/src/ai/eval > /dev/null && echo formatted
grep -c "^    id: '" apps/api/src/ai/eval/eval-scenarios.ts
```

Expected: `edited`, `formatted`, `101`. Настоящий вывод: `edited`, `formatted`, `101`.

- [ ] **Step 2: Проверить**

Run: `pnpm vitest run apps/api/src/ai 2>&1 | grep -E "Test Files |Tests |FAIL" | head -12; pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && echo types-ok`

Expected: PASS, `types-ok`. Настоящий вывод: `Test Files  33 passed (33)`, `Tests  378 passed (378)`; `types-ok`.

- [ ] **Step 3: Коммит**

```bash
git add apps/api/src/ai docs/superpowers/plans/2026-11-17-stage-10/04-meals-directions-stars.md
git commit -q -m "test(ai-eval): the beach all inclusive, breakfasts named, Istanbul, «подешевле», «покажите дешевле», Sri Lanka

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
git log --oneline -1 | cut -c1-7
```

Настоящий вывод: `dea4f26`.

---
### Task 7: Документы и итоговая проверка

**Files:**
- Modify: `docs/superpowers/plans/2026-11-17-stage-10/README.md`, `docs/discovery/11-agency-corrections.md`, этот план

- [ ] **Step 1: Карта этапа и корректировки турфирмы**

```bash
python3 - <<'PY'
from pathlib import Path

def lines(path, rows):
    """Replaces each line that starts with a prefix (exactly one), or inserts after it (`after`)."""
    file = Path(path)
    text = file.read_text().split('\n')
    for prefix, new, after in rows:
        found = [at for at, line in enumerate(text) if line.startswith(prefix)]
        if len(found) != 1:
            raise SystemExit(f'{path}: {len(found)} lines start with: {prefix[:60]}')
        at = found[0]
        if after:
            text[at + 1:at + 1] = new
        else:
            text[at:at + 1] = new
    file.write_text('\n'.join(text))

README = 'docs/superpowers/plans/2026-11-17-stage-10/README.md'
lines(README, [
    ('| 3 | `03-direction-new-year-meal.md` |', [
        '| 4 | `04-meals-directions-stars.md` | Питание по умолчанию (корректировка турфирмы 2026-11-18): настройка `search.defaultMeals` «Страна (направления): питание», умолчание «Турция (Алания, Анталия, Белек, Кемер, Сиде): всё включено и выше» — клиент питание не назвал, в направлении правила подборка только этого питания по группе питания поставщика (`mealGroup`), нет — что есть и `meal_widened`; вопрос «куда смотрим?» — только при 2–8 направлениях и не для стран `search.noDirectionCountries` (решения владельца (а), (б)); поиск с названными звёздами пуст — повтор без звёзд, `stars_widened` + `stars_not_found`; «показать дешевле» — `search_tours.cheaper` (без мест отелям турфирмы, из кэша). Сценарии `ru-83`–`ru-88` | `stage-10-part-4` |',
    ], True),
    ('## Переносы', [
        '### Часть 4 — питание по умолчанию, вопрос о направлении, «подешевле», «показать дешевле»',
        '',
        'Ветка `stage-10-part-4` (автор плана — Opus 5.5, 2026-11-18; без слияния и выкладки). Миграций нет.',
        '',
        '**Коммиты:** `170be5a` классы и правила питания, настройки `search.defaultMeals`, `search.noDirectionCountries` · `2b29555` группа питания строки цены (`mealGroup`) · `630dbc0` `aiScope`: питание правила, предел вопроса, страны без вопроса · `b5bfd89` поиск AI: правило страны, `cheaper`, изучение семьи по питанию правила · `329c249` `search_tours`: `cheaper`, повтор без названных звёзд, `default_meal`, `meal_widened` · `dea4f26` мир и сценарии `ai-eval` (`ru-83`–`ru-88`, предел 110) · затем этот документ.',
        '',
        '**Тесты:** было ≈ 5 075, стало 5 106 (+31). Полный `pnpm check` один раз (первый запуск остановил ESLint на тесте задачи 1 — исправлено, тесты не запускались): типы, ESLint, Prettier чисты; `Tests  1 failed | 5105 passed (5106)` — упал только тайминговый `samo-prices.spec.ts › a large answer` (отдельно `Tests  64 passed (64)`); `pnpm build` отдельно — код 0, `check-no-eval: 44 chunks load without new Function()`.',
        '',
        '**Текст для модели:** описание `search_tours` 6 743 → 7 023 знака (+280), `DIRECTION_ASK` 697 → 631 (−66), описания полей 1 077 → 1 280 (+203, поле `cheaper`), `AI_RULES` 14 970 → 15 129 (+159); всего ≈ +576. Убраны подсказка «`budget_max` ниже цен этого списка» и `more_directions`.',
        '',
        '**После выкладки:** значения новых настроек — умолчания (менять не нужно); живой прогон `ai-eval` со сценариями `ru-83`–`ru-88`; на сервере проверить, что у предложений обоих поставщиков есть группа питания: `SELECT s.code, count(*) FILTER (WHERE o.raw ? \'mealGroup\') AS with_group, count(*) FROM offers o JOIN suppliers s ON s.id = o.supplier_id WHERE o.created_at > now() - interval \'1 hour\' GROUP BY 1;`.',
        '',
        '**Вопросы владельцу:** В-ч1–В-ч7 в плане.',
        '',
    ], False),
])
# «## Переносы» was replaced by the summary above: put the heading back after it.
text = Path(README).read_text()
text = text.replace('**Вопросы владельцу:** В-ч1–В-ч7 в плане.\n\n', '**Вопросы владельцу:** В-ч1–В-ч7 в плане.\n\n## Переносы\n', 1)
Path(README).write_text(text)

lines(README, [
    ('| Часть 3 | Питание по умолчанию (корректировка турфирмы 2026-11-18', [
        '| Часть 3 | ~~Питание по умолчанию (корректировка турфирмы 2026-11-18: пляжная Турция — «всё включено», остальное — «обычно завтрак»)~~ | Закрыт частью 4: настройка `search.defaultMeals`, правило к направлению (`matchDirection`), «всё включено» — по группе питания поставщика, нет такого — что есть и `meal_widened`; цены «от» вопроса — по правилу; сценарии «клиент назвал питание» (`ru-84`) и пляж (`ru-83`) |',
    ], False),
    ('| Часть 3 | Питание по умолчанию — оговорено выше', [
        '| Часть 3 | ~~Питание по умолчанию — оговорено выше~~ | Закрыт частью 4 |',
    ], False),
    ('| Часть 2 | В3: правило «клиент согласен', [
        '| Часть 2 | ~~В3: правило «клиент согласен — `search_tours` с `budget_max` ниже цен списка» подставляет бюджет, которого клиент не называл~~ | Закрыт частью 4: `search_tours.cheaper` — тот же поиск из кэша без мест отелям турфирмы, бюджет клиента не меняется |',
    ], False),
    ('| Часть 3 (итоговая проверка) | Мелочи Нового года', [
        '| Часть 3 | «Таиланд из Алматы: 8 строк и «и ещё N»» (живая проверка выше) и `more_directions` | Изменено частью 4: больше 8 направлений — вопроса нет, общий список (решение владельца (а)); `more_directions` удалено |',
        '| Часть 4 | З-3 (проверка): страница поставщика даёт одну, самую дешёвую строку отеля за окно (`SAMO_SEARCH_GROUPING = 32`; отели турфирмы — тоже одну): у пляжного отеля, у которого завтраки дешевле «всё включено», строки «всё включено» в выдаче нет, и правило его не покажет. По фикстурам `variants/variants.json`: из 83 случаев у 22 есть «всё включено», у 5 из них (23 %) самая дешёвая строка не AI; Kompas, Египет: 3 из 12 отелей с AI (25 %) — Mazar Resort, Grand Halomy, Il Mercato — выпали бы, а «всё включено» у них дороже самой дешёвой строки всего на 31–115 USD (0,8–3,0 %); Kompas, Турция (Кемер, Белек, Лара): потерь 0 из 3 (выборка смещена к самым дешёвым). Второй риск того же корня: окно читает одну страницу из ~100 самых дешёвых отелей — если дешёвый край Кемера апарт-отели на завтраках, отели «всё включено» могут не попасть в страницу, и список выйдет «расширенным» (`meal_widened`) при том, что «всё включено» у поставщика есть. Исправления: (а) в `search_tours` при пустом `meals` и курортах, каждый из которых — направление правила страны, искать с `meals` = коды правила (`AI`, `UAI`; каталог переводит их в `MEALS` поставщика), пусто — повтор без `meals` и `meal_widened`, как повтор звёзд; ноль лишних запросов, закрывает «Хотим в Кемер», не закрывает ветку «Турция → куда смотрим → Кемер» (список из того же кэшированного поиска по стране); (б, рекомендуется) один отдельный запрос на поставщика из запаса запросов — `TOWNS` = города регионов правила (`supplier_resorts.region_*`), `MEALS` = группы правила, страница 1 — его предложения вливаются в поиск (как запрос отелей турфирмы; `MEALS` добавить и в их запрос); цена — +1 запрос на поставщика в поиске страны с правилом, бюджет `search.maxRequestsPerSearch` делится с отелями турфирмы; только когда все запрошенные направления страны — направления правила, иначе стамбульские отели турфирмы потеряются. Код не менялся | Вопрос владельцу В-ч4 (с этими числами); следующая часть |',
        '| Часть 4 | Правило питания действует только на предложения с регионом каталога (направлением части 3); город поставщика без региона (до обновления каталога, Crystal Bay в какой-то стране) — не подчиняется правилу | Наблюдение после выкладки |',
        '| Часть 4 | Страна правила и страны без вопроса сравниваются с `country` запроса (`namesAgree`): если модель передаст страну латиницей («Turkey»), правило не найдётся (модель пишет по-русски по описанию поля) | Наблюдение |',
        '| Часть 4 | Направление передано, а направлений больше восьми (или страна без вопроса) и оно не найдено — идёт общий список без `direction_unknown` (как перенос части 3 «выбранного направления нет») | Следующая часть, вместе с тем переносом |',
        '| Часть 4 | Повтор без звёзд — второй поиск со своими запросами и сроком (как повтор 4–5★ этапа 6): в худшем случае ответ вдвое дольше, а при запасном городе вылета — до четырёх поисков подряд (два вызова с повтором каждый; повтор идёт только при пустом ответе, не при отказе всех поставщиков) | Вопрос владельцу В-ч5 |',
        '| Часть 4 | Цены «от» пляжных направлений в вопросе — по «всё включено», но модель не знает, что это за питание (у направления нет `default_meal`) | Вопрос владельцу В-ч3 |',
        '| Часть 4 | З-4 (проверка): повтор без звёзд идёт с любыми звёздами: клиент просил 5★, их нет — в ответе самые дешёвые отели любых звёзд, вплоть до 2★ (модель обязана сказать об этом первой строкой по `stars_widened` и `stars_not_found`, но подборка 2★ вместо 5★ вряд ли полезна). Предложение: если все названные звёзды 4 и выше — повтор сначала с 3–5★ (`DEFAULT_STARS` и названные), затем без звёзд. Код не менялся | Вопрос владельцу В-ч6; следующая часть |',
        '| Часть 4 | З-6 (проверка): `default_meal` у смешанного списка — по всей Турции без вопроса (регионы неизвестны больше чем у 20 % отелей или клиент назвал два курорта «Кемер, Стамбул»): в списке пляж на «всё включено» и Стамбул на завтраках, а `default_meal` называет «всё включено» (классы всех применённых правил), и модель скажет «подобрала всё включено». Случай редкий, описание поля говорит «для направления» | Наблюдение; следующая часть |',
        '| Часть 4 | Строка настройки без скобок «Турция Алания: AI» принимается как страна «Турция Алания» и не действует никогда: неизвестную страну без каталога разбор не проверяет (после правки проверки разбор ловит только повтор направления или повтор правила без скобок для одной страны) | Вопрос владельцу (подсказка в админке: направления — в скобках); проверка страны по каталогу — позже |',
        '| Часть 4 | Наблюдать на живом прогоне: модель не оставляет `cheaper: true` в следующих поисках (поле обязательное, и модель ставит его в каждом вызове; сдерживает только описание «только в этом поиске»); если дешевле ничего нет, список совпадёт с прежним и сработает `list_unchanged` | Следующий прогон `ai-eval` |',
        '| Часть 4 | Несколько правил для одной страны разрешены (решение координатора по проверке): «Турция (Алания, Анталия, Белек, Кемер, Сиде): всё включено и выше» и «Турция (Стамбул): завтрак»; направление действует по правилу, которое его называет, правило без скобок — на направления, не названные другими правилами страны; ошибка разбора — одно направление в двух строках страны или две строки страны без скобок. Закрывает вопрос проверки о разном питании в одной стране | Закрыто |',
        '| Часть 4 | «AI LIGHT», «AI LITE», «SOFT ALL INCLUSIVE», «ALL INCLUSIVE NON ALCOHOLIC» считаются «всё включено» (облегчённое «всё включено» — полным); «BB + AI drinks» — тоже «всё включено», так задумано | Вопрос владельцу В-ч7 |',
        '| Часть 4 | Живой прогон `ai-eval` со сценариями `ru-83`–`ru-88` (сценариев 101 при пределе 110) | Следующий прогон `ai-eval` |',
        '| Часть 4 | Итоговая проверка: страна сравнивается в том виде, как её передала модель: «Turkey», «Турции» — правила нет; «Сейшелы» и «Seychelles» при «Сейшельские Острова» — вопрос о направлении задаётся (в умолчании записано иначе). Лечится сравнением с названием страны из каталога, которое нашёл поиск | Следующая часть |',
        '| Часть 4 | Итоговая проверка: названное направление не найдено при числе направлений больше 8 — список всей страны без `direction` и `direction_unknown`, модель может подать его как список названного. Правка: условие `asked.length >= 2 && (asked.length <= DIRECTIONS_SHOWN || unknown)` для обычных стран | Следующая часть, вместе с переносом части 3 |',
        '| Часть 4 | Итоговая проверка: отели «только для взрослых» не учтены в фильтре питания (`fits` в `mealFilter`): если в направлении правила питание есть только у таких отелей, а в семье ребёнок младше, строки остальных отелей отброшены и список может выйти пустым | Следующая часть |',
        '| Часть 4 | Итоговая проверка: правило по умолчанию не покрывает эгейские пляжи Турции (Бодрум, Мармарис, Фетхие, Дидим, Кушадасы, Чешме): они остаются «от самого дешёвого», если поставщики их продают | Вопрос владельцу: дописать их в настройку? |',
        '| Часть 4 | Итоговая проверка: `ULTRA-AI`, `U-AI` по названию попадают в AI, а не в UAI (для «и выше» безразлично); не узнаны по названию «Soft All», «UALL», «MAX ALL», «ULTRA», «HALF-BOARD», «FULL-BOARD», «B&B», «ABF», «CBF», «SC» (при группе питания поставщика название не читается) | Наблюдение |',
        '| Часть 4 | Итоговая проверка: `meal_widened` теперь только когда питания правила нет во всём списке; в смешанном списке модель получает `default_meal` без `meal_widened` и по описанию не говорит, что весь список на этом питании (смотрит `meal` варианта); «всё включено нет» при одной строке на отель часто неправда — см. З-3 | Живой прогон `ai-eval` |',
    ], True),
])

lines('docs/discovery/11-agency-corrections.md', [
    ('| Питание по умолчанию: пляжная Турция', [
        '| Питание по умолчанию: пляжная Турция — «всё включено», остальное — завтрак | Этап 10, часть 4: настройка «Питание по умолчанию» (`search.defaultMeals`, строка «Страна (направления): питание»), умолчание «Турция (Алания, Анталия, Белек, Кемер, Сиде): всё включено и выше»; «всё включено» — по группе питания поставщика (GLORIA AI, DELUXE AI — тоже); нет такого на условия клиента — показывается, что есть, и бот говорит об этом; клиент назвал питание — правило не действует; Стамбул и другие страны — как раньше (самое дешёвое); у страны может быть несколько строк с разными направлениями («Турция (Стамбул): завтрак»). Правила для других стран («обычно завтрак») владелец может дописать в настройке |',
        '| Вопрос о направлении: слишком много регионов у части стран (2026-11-18: Шри-Ланка 37, Азербайджан 15…) | Этап 10, часть 4 (решения владельца (а), (б)): больше 8 направлений с вариантами — вопроса нет, общий список; настройка «Страны без вопроса о направлении», умолчание — Казахстан, Маврикий, Сейшельские Острова, Грузия, Черногория, Греция, Шри-Ланка, Азербайджан |',
        '| «Подешевле» давал «туров не нашлось» (живая проверка 2026-11-18), «показать дешевле» подставлял бюджет | Этап 10, часть 4: пусто с названными звёздами — повтор без звёзд и прямые слова «3★ нет, показываю самые доступные 4★»; «показать дешевле» — тот же поиск без мест отелям турфирмы, бюджет клиента не меняется |',
    ], False),
])
print('edited')
PY
pnpm exec prettier --check docs/superpowers/plans/2026-11-17-stage-10/README.md docs/discovery/11-agency-corrections.md 2>&1 | tail -1
```

Expected: `edited`. Настоящий вывод: `edited`, `All matched files use Prettier code style!`.

- [ ] **Step 2: Полная проверка — один раз**

Run: `pnpm check 2>&1 | tail -25` (если `check` остановится на известном тайминговом тесте — `pnpm build` отдельно и упавший файл отдельно).

Expected: типы, ESLint, Prettier чисты; тесты проходят (кроме известных тайминговых); сборка — код 0. Настоящий вывод: первый запуск — остановился на ESLint (см. «Отступления», п. 3); второй: типы, ESLint и Prettier чисты; `Test Files  1 failed | 493 passed (494)`, `Tests  1 failed | 5105 passed (5106)` — упал только известный тайминговый `samo-prices.spec.ts › a large answer` (отдельно `Tests  64 passed (64)`); `pnpm build` отдельно — код 0, `check-no-eval: 44 chunks load without new Function()`. `check-files.mjs` по плану: `2 files, 0 problem(s)`.

- [ ] **Step 3: Коммит**

```bash
git add docs
git commit -q -m "docs: stage 10 part 4 — the meal of the beach by default, the directions asked, «подешевле», «показать дешевле»

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
git log --oneline -1 | cut -c1-7
```

Настоящий вывод: `dfb9152` (в этот коммит вошла и правка `settings.spec.ts` из «Отступлений», п. 3).

---
## Что получится (ожидаемое для живой проверки)

1. **Пляжная Турция без названного питания.** «Хотим в Кемер, двое, 7 ночей» → список только «всё включено» и выше (AI, UAI, «GLORIA AI» и т. п.), в ответе `default_meal: «всё включено (AI), ультра всё включено (UAI)»` — модель: «Подобрала отели „всё включено“ в Кемере». Нет таких на эти условия — список того, что есть, `meal_widened: true` — модель первой строкой: «„Всё включено“ на эти даты нет, показываю с завтраками». Вопрос «Турция — куда смотрим?» — цены «от» пляжных направлений по «всё включено», Стамбул — как раньше.
2. **«Подешевле» без 3★.** Модель передаёт `stars: [3]` → пусто → тот же поиск без звёзд → самые дешёвые 4★, `stars_widened: true`, `stars_not_found: [3]` → «Отелей 3★ на эти даты нет — показываю самые доступные 4★». Клиент просил 5★ — то же, `stars_not_found: [5]`, первой строкой «5★ на эти даты нет».
3. **«Покажите дешевле»** после списка из одних отелей турфирмы: `search_tours` с теми же условиями и `cheaper: true` → тот же поиск из кэша (5 минут), список от самого дешёвого по обычным правилам, бюджет клиента прежний.
4. **Шри-Ланка** (и другие страны настройки, и страны с больше чем 8 направлениями): вопроса «куда смотрим?» нет — сразу общий список по стране.

## Отступления при применении (сводка)

1. Задача 4, шаг 2: первый запуск остановился на якоре комментария `#studied` (в плане — без отступа метода, в файле — три пробела). `search.service.ts` не изменился (правки пишутся, только если все места найдены), уже изменённый `ai-scope.ts` возвращён `git checkout`, якорь в плане исправлен, шаг запущен заново целиком.
2. Задача 5 закоммичена с одним упавшим тестом `ai-eval.spec.ts` (`ru-75 fails when…`, шаг «подешевле» ждал `nothing_found`): ожидание меняет задача 6 — это и есть исправление п. 3.
3. Задача 7, шаг 2: первый полный `pnpm check` остановился на ESLint (`@typescript-eslint/no-unsafe-assignment`: `expect.stringMatching` внутри `toMatchObject` в `settings.spec.ts` задачи 1) — тесты не запускались. Проверка текста ошибки вынесена в отдельный `expect(…message).toMatch(…)` — одинаково в коде и в тексте задачи 1, — и `pnpm check` запущен ещё раз (это первый прогон тестов).
4. Задача 1, шаг 4: `grep` в конце команды (лишний) убран из текста до применения, импорт `namesByCommas` в тест добавлен парой правок.

## Вопросы владельцу

- **В-ч1.** Предел вопроса — 8 направлений. У Таиланда в каталоге 9 регионов: если на условия клиента найдутся все 9, вопроса не будет (общий список). Поднять предел до 10? По умолчанию — 8.
- **В-ч2.** Правило питания — только для пляжа Турции. «Остальные направления обычно на базе завтрака»: дописать правила для других стран (например, «Египет: всё включено», «ОАЭ: завтрак и выше»)? По умолчанию — как раньше, самое дешёвое (правило можно дописать в настройке без выкладки).
- **В-ч3.** В вопросе «куда смотрим?» цены «от» пляжных направлений — по «всё включено», Стамбула — по завтракам; модель об этом не говорит. Говорить («Кемер — от 1 300 EUR, всё включено»)? По умолчанию — нет.
- **В-ч4.** Отель на пляже, у которого самое дешёвое — завтраки, а «всё включено» дороже, в подборку правила не попадает (поставщик даёт одну цену отеля). По фикстурам: у 5 из 22 случаев с «всё включено» (23 %) самая дешёвая строка не AI; Kompas, Египет: 3 из 12 отелей с AI (25 %) выпали бы, а AI у них дороже всего на 31–115 USD (0,8–3,0 %). Отдельный запрос «только питание правила» по курортам правила из запаса запросов (+1 запрос на поставщика в поиске страны с правилом; рекомендуется) или поиск с `meals` правила при названных курортах (без лишних запросов, закрывает «Хотим в Кемер»)? По умолчанию — нет, наблюдать на сервере.
- **В-ч6.** Клиент просил 5★, а их нет: показывать самые дешёвые любых звёзд (сейчас, вплоть до 2★) или сначала 3–5★? По умолчанию — как сейчас.
- **В-ч7.** «AI LIGHT», «SOFT ALL INCLUSIVE», «ALL INCLUSIVE NON ALCOHOLIC» считать «всё включено»? Сейчас — да.
- **В-ч5.** Повтор без звёзд — ещё один поиск: при пустом результате ответ может идти вдвое дольше (как уже бывает при 4–5★ по умолчанию). Устраивает? По умолчанию — да.
