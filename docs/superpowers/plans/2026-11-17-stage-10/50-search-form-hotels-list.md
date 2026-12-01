# Этап 10, часть 50 — «Отели» формы «Поиск туров»: весь список отелей направления и поиск по названию

> Порядок — `docs/superpowers/PROCESS.md`, «Облегчённый порядок». Часть простая (форма страницы менеджера; список отелей бота, цены и заявки не меняются): план с полным кодом, одно применение, без проверяющих. Миграции нет. Полный `pnpm check`, `pnpm build` и `bash scripts/e2e-smoke.sh` — один раз в конце части (задача 4).

**Источник.** Владелец, 2026-12-02: «https://23-88-122-57.sslip.io/search - фильтр отелей в поиске туров должны быть не просто поиском. а должен быть весь список отелей которые есть по данному направлению и плюс поиск.» Образец — `.claude/tasks/task.md`, «Задача 2» (tourvisor: «три списка рядом: курорты с галочками, отели с поиском по названию и галочками, туроператоры с галочками»); страница перестроена частью 45 (`45-search-page-all-suppliers.md`, решение 9: «отели (поиск по названию от трёх букв, `GET /api/search/hotels` — `HotelFinder.find`)»).

**Откуда код.** Текст написан сразу с полным кодом; код отдельно не собирался. План применён один раз к ветке `stage-10-part-50` от локального `main` `d68d7389` (новые файлы — `apply-step.mjs`, правки — `apply-edits.mjs` по блокам «Было/Стало»), коммит на задачу; настоящие выводы — в конце плана.

## Что выяснено (код `main` `d68d7389`)

1. **Поле «Отели» сейчас** (`search-form.tsx`, `HotelsField`): `MultiSelect`, данные — ответ `GET /api/search/hotels?country=…&q=…` (`HotelFinder.find`, не больше `SEARCH_PANEL_HOTEL_OPTIONS_MAX` = 20), запрос только от трёх букв; до ввода — «Название отеля, от трёх букв», список пуст. Выбранные — `values.hotels: SearchPanelHotelAsk[]` (`key`, `name`, `at` — id отеля у каждого поставщика), до `SEARCH_PANEL_HOTELS_MAX` = 10; смена города или страны очищает их (`set({ …, hotels: [] })`). В запрос они идут как есть (`toPanelRequest`: `hotels`), сервер ищет их как поиск одного отеля (`panelOptionsOf`: `hotel.key = panel:<ключи>`, `at` всех).
2. **Каталог.** `supplier_hotels` (`supplier_id`, `external_id`, `country_external_id`, `resort_external_id`, `name`, `latin_name`, `stars`, `active`), индекс `supplier_hotels_supplier_id_country_idx` по (поставщик, страна) для активных. Связи «отель — город вылета» в каталоге **нет**: `supplier_routes` — только (поставщик, город, страна). Поэтому «дёшево ограничить теми, у кого есть туры из города» можно лишь до поставщиков: отели тех включённых поставщиков, у кого есть активный маршрут из выбранного города в страну, — ровно те, кого спросит поиск (`SearchCatalog.match`, `SearchOptionsService.#countriesFrom`). Какой отель поставщика летает из города, известно только из его цен.
3. **Один отель двух поставщиков.** Карточки страницы группируются по `hotel_key` = ключ представителя (`HotelMatches.canonicalMany`, пары `hotel_matches`); `HotelFinder.#candidates` делает так же. Ключ отеля без пары — `<supplier_id>:<external_id>` (`hotelKeyOf`).
4. **Отметка турфирмы.** Карточка: `hotel.agency.mark` (`first`/`listed`/`last`), бейдж `violet` («Отель турфирмы»; `last` — `gray`), `PriorityHotels.marksFor(country, [{ key, name }])` — по любому из имён ключа (`search-panel.ts`, `#agency`).
5. **Поиск по названию** (`hotel-finder.ts`): слова запроса без пустых слов и звёзд (`queryWords`), каждое слово — начало слова имени или латинского имени, кириллица — в латинских написаниях (`latinSpellings`: «виндхам» — Wyndham, «риксос» — Rixos); никого — похожие по триграммам (`pg_trgm`, `HOTEL_SIMILARITY_MIN`). Само кириллическое слово `latinSpellings` не даёт: имя, записанное кириллицей, кириллицей не находится (каталоги почти все латиницей).
6. **Объём.** В каталоге 11 417 отелей (по заданию), в большой стране — тысячи у двух поставщиков. Ответ сервера сжимает Caddy (`encode zstd gzip`, `deploy/caddy/Caddyfile`).
7. **Права.** `SearchOptionsController` (`@Controller('search')`, `@Roles('manager', 'admin')`) — списки формы; тот же доступ, что у `POST /api/search`.

## Решения

1. **Один лёгкий ответ на направление, поиск — в браузере, строки — порциями.** `GET /api/search/hotel-list?departure=…&country=…[&resorts=…]` отдаёт весь список отелей направления: `key`, `name`, `stars`, `resort`, `aliases` (другие имена — латинское, другого поставщика), `agency`, `at`; не больше `SEARCH_PANEL_HOTEL_LIST_MAX` = 6 000 (больше — `truncated`; это только граница, страна каталога меньше). Обоснование: имя ищется на каждое нажатие клавиши — локально это мгновенно и без запросов (серверная выдача порциями спрашивала бы сервер на каждую паузу в наборе); ответ один на направление и курорты, держится в кэше страницы 10 минут (`staleTime`/`gcTime`) и в кэше процесса web 5 минут (`HOTEL_LIST_CACHE_MS`, 20 направлений); тысячи отелей — около мегабайта JSON, сжатый — в разы меньше. Вместо виртуальной прокрутки — **порции по 100 строк** («Показать ещё (осталось N)»): новой зависимости нет, каждая строка — обычная галочка, с клавиатуры доступна табом, а 100 строк браузер рисует без задержки; поиск по названию сужает список раньше, чем до конца дойдёт прокрутка.
2. **«Отели направления»** — активные отели включённых поставщиков, у которых есть активный маршрут из выбранного города в страну (`SearchOptionsService.countriesSold` — те же пары, что спросит поиск). Отелей «с турами из города» данных нет (выяснено п. 2) — показываются отели страны у поставщиков, продающих её из города; в подсказке формы это не пишется (менеджеру это знание не нужно), записано здесь и в «Переносах». Один отель у двух поставщиков — одна строка по ключу представителя (как карточки); имя, звёзды и курорт — строки ключа, иначе первого поставщика по порядку; `at` — все строки отеля (не больше `SEARCH_PANEL_SUPPLIERS_MAX` = 10, как принимает запрос). Отели турфирмы (`marksFor` по всем именам строки) — первыми (`first`, `listed`, `last`), дальше — по имени (`Intl.Collator('ru')`).
3. **Курорты** сужают список на сервере (из кэша направления, без нового чтения базы): отель остаётся, если хоть один его поставщик ставит его в выбранный курорт (имя или латинское имя курорта, `normalizeName`) — поиск так же спросит каждого поставщика по его курорту. Ключ кэша страницы — с курортами, каждое сочетание запрашивается один раз.
4. **Поиск по названию в браузере — теми же правилами, что `HotelFinder`.** Слова имени и запроса, пустые слова, звёзды, латинские написания кириллицы переезжают из `hotel-finder.ts` в `packages/contracts/src/hotel-names.ts` (`normalizeName`, `hotelNameWords`, `hotelQueryWords`, `latinSpellings`, `hotelQuerySpellings`, `hotelNameHas`); `HotelFinder` и `search-plan.ts` берут их оттуда, поведение бота не меняется. Список формы ищет слово и в нём самом (`hotelQuerySpellings`), поэтому кириллическое имя находится кириллицей — у бота так не сделано (п. 5, перенос). Ни одного совпадения — «похожие» по триграммам от прежнего `GET /api/search/hotels` (страна целиком, от трёх букв, только когда в списке ничего не нашлось).
5. **Выбранные** — над списком метками (`Pill`, у каждой кнопка «Убрать «…»» с клавиатуры), «выбрано N из 10», «Снять все»; в списке их галочки отмечены. Выбор сохраняется при смене слов поиска и курортов, сбрасывается при смене города или страны (форма, как было; поле монтируется заново — уходят и слова поиска). 10 выбрано — остальные галочки выключены, подсказка «Выбрано 10 отелей — это предел поиска…».
6. **Запрос поиска не меняется:** `hotels` — те же `{ key, name, at }` (`name` обрезается до 200 знаков схемы, `at` — до 10); тест страницы сверяет тело `POST /api/search`.
7. **Состояния:** не выбраны город и страна — «Выберите город вылета и страну — здесь появятся отели направления.»; загрузка — «Загружаем отели направления…»; ошибка — «Отели не загрузились.» и «Повторить»; у направления (курортов) отелей нет — своя строка; по словам ничего — «Нет отелей с таким названием.» или похожие; счётчик «Отелей: N» / «Найдено N из M»; `truncated` — подсказка выбрать курорт или искать по названию.
8. **Границы:** меняются только `apps/admin/src/search/` (новые `hotel-list-field.tsx`, `hotel-list-model.ts`), `api/search.ts`, ключи `search.form.*` в `i18n/ru.ts`, `search-page.spec.tsx`; в API — маршрут `SearchOptionsController`, новый `search-hotel-list.ts`, `search-options.ts` (`countriesSold`), `search.module.ts`; перенос слов имени — `hotel-finder.ts`, `search-plan.ts`. `search.service.ts` и `search.controller.ts` (часть 49) не трогаются. Данные поставщика выводятся текстом React (без `dangerouslySetInnerHTML`).

## Global Constraints

1. После каждой задачи — типы (`pnpm --filter <пакет> exec tsc --noEmit -p tsconfig.json`), eslint и prettier по изменённым файлам, затронутые тесты по одному файлу (`pnpm exec vitest run <файл>`); тесты с базой — по одному файлу; перед каждым запуском vitest — нет ли чужого прогона: `ps -Ao command | grep "node .*vitest" | grep -v grep`. Полный `pnpm check`, `pnpm build`, `bash scripts/e2e-smoke.sh` — один раз в задаче 4.
2. Живые поставщики и сервер не используются. Известный нестабильный `samo-prices.spec › a large answer` не чинится.

Инструменты применения: `T="/Users/gulbadam/Desktop/Own/untitled folder/.superpowers/stage3-wip/plan-tools"`, `P=docs/superpowers/plans/2026-11-17-stage-10/50-search-form-hotels-list.md`, рабочая папка — корень ветки.

---

### Task 1: Слова названий отелей — в контрактах (для бота и для формы)

**Files:**
- Create: `packages/contracts/src/hotel-names.ts`, `packages/contracts/src/hotel-names.spec.ts`
- Modify: `packages/contracts/src/index.ts`, `apps/api/src/search/hotel-finder.ts` (слова и написания — из контрактов), `apps/api/src/search/search-plan.ts` (`normalizeName` — из контрактов)

- [ ] **Step 1: Тест**

Создайте `packages/contracts/src/hotel-names.spec.ts`:

```ts
import { describe, expect, it } from 'vitest';
import {
  hotelNameHas,
  hotelNameWords,
  hotelQuerySpellings,
  hotelQueryWords,
  latinSpellings,
  normalizeName,
} from './hotel-names.js';

/** Whether a hotel of these names has every word of the request, as the list of the form reads it. */
const has = (names: string[], request: string) =>
  hotelNameHas(names.map(hotelNameWords), hotelQuerySpellings(request));

describe('the names of hotels', () => {
  it('compares names without case, extra spaces and «ё»', () => {
    expect(normalizeName('  Алёна   Resort ')).toBe('алена resort');
  });

  it('reads the words that tell the hotel: no empty words, no stars', () => {
    expect(hotelNameWords('Rixos Premium Belek Hotel 5*')).toEqual(['rixos', 'premium', 'belek']);
    expect(hotelQueryWords('отель Риксос 5 *')).toEqual(['риксос']);
  });

  it('spells a Cyrillic word in Latin letters, and leaves a Latin one as it is', () => {
    expect(latinSpellings('виндхам')).toContain('wyndham');
    expect(latinSpellings('риксос')).toContain('rixos');
    expect(latinSpellings('lotus')).toEqual(['lotus']);
    expect(hotelQuerySpellings('Лотус')).toEqual([['лотус', 'lotus']]);
  });

  it('finds a hotel by the beginnings of its words, Latin or Cyrillic, in any of its names', () => {
    expect(has(['Wyndham Garden Phu Quoc'], 'виндхам')).toBe(true);
    expect(has(['TTC Lotus'], 'lot')).toBe(true);
    expect(has(['TTC Lotus'], 'LOTUS ttc')).toBe(true);
    expect(has(['TTC Lotus'], 'otus')).toBe(false);
    expect(has(['Sea Star', 'Морская звезда'], 'морская')).toBe(true);
  });

  it('wants every word in one name, and takes a request without words as every hotel', () => {
    expect(has(['Sea Star', 'Lotus'], 'sea lotus')).toBe(false);
    expect(has(['Sea Star'], 'отель 5*')).toBe(true);
    expect(has([], '')).toBe(true);
  });
});
```

Применение: `node "$T/apply-step.mjs" $P 1 1 .`

- [ ] **Step 2: Тест падает**

```bash
pnpm exec vitest run packages/contracts/src/hotel-names.spec.ts 2>&1 | grep -E "Tests |FAIL|Error" | head -4
```

Expected: модуля нет. Настоящий вывод: `FAIL |contracts| src/hotel-names.spec.ts`, `Error: Cannot find module './hotel-names.js'`, `Tests no tests`.

- [ ] **Step 3: Код**

Создайте `packages/contracts/src/hotel-names.ts`:

```ts
/*
 * The names of hotels as people write them (stage 9, part 1; in the contracts since stage 10,
 * part 50): the API's finder of the hotel a customer names (HotelFinder) and the list of hotels of
 * the search form read the words of a name and of a request alike — «виндхам» finds Wyndham.
 */

/**
 * A name as it is compared: Unicode compatibility form, spaces trimmed and collapsed, lower case,
 * `ё` as `е` («Алания» and « алания », «Шарм-эль-Шейх» and «шарм-эль-шейх» are one name).
 */
export function normalizeName(name: string): string {
  return name.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase().replaceAll('ё', 'е');
}

/** Spellings of one Cyrillic word in Latin letters tried at most. */
const SPELLINGS_MAX = 16;

/** Words that say nothing of which hotel it is. */
const EMPTY_WORDS = new Set([
  'hotel',
  'hotels',
  'resort',
  'spa',
  'and',
  'the',
  'by',
  'отель',
  'отели',
  'отеле',
  'гостиница',
  '&',
]);
/** A mark of the stars: `5*`, `*****`, `4`, `5звезд`. */
const STAR_WORD = /^(?:[1-5]\*?|\*{1,5}|[1-5]\s*зв\p{L}*)$/u;

/**
 * Cyrillic letters in Latin ones: one or more spellings each (`в` — v or w, `х` — h or kh, `и` — i
 * or y: «виндхам» is Wyndham; `к` — k or c: «титаник» is Titanic).
 */
const LATIN: Record<string, readonly string[]> = {
  а: ['a'],
  б: ['b'],
  в: ['v', 'w'],
  г: ['g'],
  д: ['d'],
  е: ['e'],
  ж: ['zh', 'j'],
  з: ['z'],
  и: ['i', 'y'],
  й: ['y', 'i'],
  к: ['k', 'c'],
  л: ['l'],
  м: ['m'],
  н: ['n'],
  о: ['o'],
  п: ['p'],
  р: ['r'],
  с: ['s'],
  т: ['t'],
  у: ['u'],
  ф: ['f'],
  х: ['h', 'kh'],
  ц: ['ts', 'c'],
  ч: ['ch'],
  ш: ['sh'],
  щ: ['sch'],
  ъ: [''],
  ы: ['y'],
  ь: [''],
  э: ['e'],
  ю: ['yu'],
  я: ['ya'],
};

/** The words of a name or a request, compared as normalizeName compares names. */
function wordsOf(text: string): string[] {
  return normalizeName(text)
    .split(/[^\p{L}\p{N}*&]+/u)
    .filter((word) => word !== '');
}

/** The words of a hotel's name that tell the hotel: no empty words (hotel, отель …), no stars. */
export function hotelNameWords(name: string): string[] {
  return wordsOf(name).filter((word) => !EMPTY_WORDS.has(word) && !STAR_WORD.test(word));
}

/** The words of a request that tell the hotel: `5 *` is one mark of the stars, left out too. */
export function hotelQueryWords(text: string): string[] {
  return hotelNameWords(text.replace(/(\d)\s*\*/gu, '$1*'));
}

/**
 * The spellings of a word in Latin letters: itself when it has no Cyrillic; else every choice of
 * the letters of LATIN with more than one spelling (the same choice for every place of a letter),
 * `кс` as `x` too («риксос» — Rixos), SPELLINGS_MAX at most.
 */
export function latinSpellings(word: string): string[] {
  if (!/\p{Script=Cyrillic}/u.test(word)) return [word];
  const bases = word.includes('кс') ? [word, word.replaceAll('кс', 'x')] : [word];
  const found = new Set<string>();
  for (const base of bases) {
    const letters = [...new Set([...base].filter((letter) => (LATIN[letter]?.length ?? 0) > 1))];
    let choices: Map<string, string>[] = [new Map<string, string>()];
    for (const letter of letters) {
      choices = choices.flatMap((choice) =>
        LATIN[letter]!.map((spelling) => new Map<string, string>([...choice, [letter, spelling]])),
      );
      if (choices.length >= SPELLINGS_MAX) break;
    }
    for (const choice of choices) {
      found.add(
        [...base].map((letter) => choice.get(letter) ?? LATIN[letter]?.[0] ?? letter).join(''),
      );
    }
  }
  return [...found].slice(0, SPELLINGS_MAX);
}

/**
 * The spellings each word of a request is looked for in (stage 10, part 50: the list of the form):
 * the word itself and its Latin spellings — a Cyrillic word finds a name in either alphabet.
 */
export function hotelQuerySpellings(text: string): string[][] {
  return hotelQueryWords(text).map((word) => [...new Set([word, ...latinSpellings(word)])]);
}

/**
 * Whether a hotel has every word of a request (`spellings` — the spellings of each word): each
 * begins a word of one and the same of its names (`names` — hotelNameWords of each name). A request
 * without words — every hotel.
 */
export function hotelNameHas(
  names: readonly (readonly string[])[],
  spellings: readonly (readonly string[])[],
): boolean {
  if (spellings.length === 0) return true;
  return names.some((words) =>
    spellings.every((variants) =>
      variants.some((variant) => words.some((word) => word.startsWith(variant))),
    ),
  );
}
```

#### Правка `packages/contracts/src/index.ts`

Было:

```ts
export * from './hotels.js';
```

Стало:

```ts
export * from './hotel-names.js';
export * from './hotels.js';
```

#### Правка `apps/api/src/search/search-plan.ts`

Было:

```ts
import { daysBetween, type SearchQuery } from '@amin/contracts';
```

Стало:

```ts
import { daysBetween, normalizeName, type SearchQuery } from '@amin/contracts';
```

#### Правка `apps/api/src/search/search-plan.ts`

Было:

```ts
/**
 * A name as it is compared: Unicode compatibility form, spaces trimmed and collapsed, lower case,
 * `ё` as `е` («Алания» and « алания », «Шарм-эль-Шейх» and «шарм-эль-шейх» are one name).
 */
export function normalizeName(name: string): string {
  return name.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase().replaceAll('ё', 'е');
}
```

Стало:

```ts
/**
 * A name as it is compared (in the contracts since stage 10, part 50: the list of hotels of the
 * search form compares names as the search does).
 */
export { normalizeName };
```

#### Правка `apps/api/src/search/hotel-finder.ts`

Было:

```ts
import { Inject, Injectable } from '@nestjs/common';
import { and, eq, inArray, or, type SQL, sql } from 'drizzle-orm';
```

Стало:

```ts
import { hotelNameWords, hotelQueryWords, latinSpellings } from '@amin/contracts';
import { Inject, Injectable } from '@nestjs/common';
import { and, eq, inArray, or, type SQL, sql } from 'drizzle-orm';
```

#### Правка `apps/api/src/search/hotel-finder.ts`

Было:

```ts
/** Rows read for one request at most, before they are judged word by word. */
const HOTEL_ROWS_MAX = 400;
/** Spellings of one Cyrillic word in Latin letters tried at most. */
const SPELLINGS_MAX = 16;

/** Words that say nothing of which hotel it is. */
const EMPTY_WORDS = new Set([
  'hotel',
  'hotels',
  'resort',
  'spa',
  'and',
  'the',
  'by',
  'отель',
  'отели',
  'отеле',
  'гостиница',
  '&',
]);
/** A mark of the stars: `5*`, `*****`, `4`, `5звезд`. */
const STAR_WORD = /^(?:[1-5]\*?|\*{1,5}|[1-5]\s*зв\p{L}*)$/u;

/**
 * Cyrillic letters in Latin ones: one or more spellings each (`в` — v or w, `х` — h or kh, `и` — i
 * or y: «виндхам» is Wyndham; `к` — k or c: «титаник» is Titanic).
 */
const LATIN: Record<string, readonly string[]> = {
  а: ['a'],
  б: ['b'],
  в: ['v', 'w'],
  г: ['g'],
  д: ['d'],
  е: ['e'],
  ж: ['zh', 'j'],
  з: ['z'],
  и: ['i', 'y'],
  й: ['y', 'i'],
  к: ['k', 'c'],
  л: ['l'],
  м: ['m'],
  н: ['n'],
  о: ['o'],
  п: ['p'],
  р: ['r'],
  с: ['s'],
  т: ['t'],
  у: ['u'],
  ф: ['f'],
  х: ['h', 'kh'],
  ц: ['ts', 'c'],
  ч: ['ch'],
  ш: ['sh'],
  щ: ['sch'],
  ъ: [''],
  ы: ['y'],
  ь: [''],
  э: ['e'],
  ю: ['yu'],
  я: ['ya'],
};

/** The words of a name or a request, compared as normalizeName compares names. */
function wordsOf(text: string): string[] {
  return normalizeName(text)
    .split(/[^\p{L}\p{N}*&]+/u)
    .filter((word) => word !== '');
}

/** The words of a request that tell the hotel: no empty words, no stars. */
function queryWords(text: string): string[] {
  return wordsOf(text.replace(/(\d)\s*\*/gu, '$1*')).filter(
    (word) => !EMPTY_WORDS.has(word) && !STAR_WORD.test(word),
  );
}

/**
 * The spellings of a word in Latin letters: itself when it has no Cyrillic; else every choice of
 * the letters of LATIN with more than one spelling (the same choice for every place of a letter),
 * `кс` as `x` too («риксос» — Rixos), SPELLINGS_MAX at most.
 */
export function latinSpellings(word: string): string[] {
  if (!/\p{Script=Cyrillic}/u.test(word)) return [word];
  const bases = word.includes('кс') ? [word, word.replaceAll('кс', 'x')] : [word];
  const found = new Set<string>();
  for (const base of bases) {
    const letters = [...new Set([...base].filter((letter) => (LATIN[letter]?.length ?? 0) > 1))];
    let choices: Map<string, string>[] = [new Map<string, string>()];
    for (const letter of letters) {
      choices = choices.flatMap((choice) =>
        LATIN[letter]!.map((spelling) => new Map<string, string>([...choice, [letter, spelling]])),
      );
      if (choices.length >= SPELLINGS_MAX) break;
    }
    for (const choice of choices) {
      found.add(
        [...base].map((letter) => choice.get(letter) ?? LATIN[letter]?.[0] ?? letter).join(''),
      );
    }
  }
  return [...found].slice(0, SPELLINGS_MAX);
}
```

Стало:

```ts
/** Rows read for one request at most, before they are judged word by word. */
const HOTEL_ROWS_MAX = 400;
// The words of a name and of a request, their Latin spellings: `hotel-names.ts` of the contracts
// (stage 10, part 50 — the list of hotels of the search form reads names the same way).
```

#### Правка `apps/api/src/search/hotel-finder.ts`

Было:

```ts
    const words = wordsOf(name).filter((word) => !EMPTY_WORDS.has(word) && !STAR_WORD.test(word));
```

Стало:

```ts
    const words = hotelNameWords(name);
```

#### Правка `apps/api/src/search/hotel-finder.ts`

Было:

```ts
    const words = queryWords(name);
```

Стало:

```ts
    const words = hotelQueryWords(name);
```

Применение: `node "$T/apply-step.mjs" $P 1 3 .`, `node "$T/apply-edits.mjs" $P 1 . 3`.

- [ ] **Step 4: Типы, линтер, тесты**

```bash
pnpm --filter @amin/contracts exec tsc --noEmit -p tsconfig.json && pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && echo types-ok
pnpm exec eslint packages/contracts/src/hotel-names.ts packages/contracts/src/hotel-names.spec.ts packages/contracts/src/index.ts apps/api/src/search/hotel-finder.ts apps/api/src/search/search-plan.ts && echo eslint-ok
pnpm exec prettier --check packages/contracts/src/hotel-names.ts packages/contracts/src/hotel-names.spec.ts packages/contracts/src/index.ts apps/api/src/search/hotel-finder.ts apps/api/src/search/search-plan.ts
pnpm exec vitest run packages/contracts/src/hotel-names.spec.ts apps/api/src/search/search-plan.spec.ts apps/api/src/search/search-names.spec.ts 2>&1 | grep -E "Test Files|Tests " 
pnpm exec vitest run apps/api/test/hotel-finder.int-spec.ts 2>&1 | grep -E "Test Files|Tests "
```

Expected: `types-ok`, `eslint-ok`, prettier чисто; тесты проходят (поиск отеля бота — без изменений).

- [ ] **Step 5: Коммит**

```bash
git add packages/contracts/src/hotel-names.ts packages/contracts/src/hotel-names.spec.ts packages/contracts/src/index.ts apps/api/src/search/hotel-finder.ts apps/api/src/search/search-plan.ts
git commit -m "refactor(search): the words of the names of hotels in the contracts - the finder of the bot and the list of the form read them alike

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 2: API — весь список отелей направления (`GET /api/search/hotel-list`)

**Files:**
- Create: `apps/api/src/search/search-hotel-list.ts`, `apps/api/test/search-hotel-list.int-spec.ts`, `packages/contracts/src/search-panel.spec.ts`
- Modify: `packages/contracts/src/search-panel.ts` (`SEARCH_PANEL_HOTEL_LIST_MAX`, `PanelHotelListQuerySchema`, `PanelHotelListItemSchema`, `PanelHotelListResponseSchema`), `apps/api/src/search/search-options.ts` (`countriesSold`, `#departures`, `SupplierCountry` экспортирован), `apps/api/src/search/search-options.controller.ts` (маршрут), `apps/api/src/search/search.module.ts` (`SearchHotelList`)

- [ ] **Step 1: Тесты**

Создайте `packages/contracts/src/search-panel.spec.ts`:

```ts
import { describe, expect, it } from 'vitest';
import {
  PanelHotelListQuerySchema,
  PanelHotelListResponseSchema,
  SEARCH_PANEL_HOTEL_LIST_MAX,
} from './search-panel.js';
import { SEARCH_MAX_RESORTS } from './search.js';

describe('PanelHotelListQuerySchema', () => {
  it('takes the city and the country, and one resort or several from the address', () => {
    expect(PanelHotelListQuerySchema.parse({ departure: ' Бишкек', country: 'Турция' })).toEqual({
      departure: 'Бишкек',
      country: 'Турция',
    });
    expect(
      PanelHotelListQuerySchema.parse({ departure: 'Бишкек', country: 'Турция', resorts: 'Кемер' })
        .resorts,
    ).toEqual(['Кемер']);
    expect(
      PanelHotelListQuerySchema.parse({
        departure: 'Бишкек',
        country: 'Турция',
        resorts: ['Кемер', 'Белек'],
      }).resorts,
    ).toEqual(['Кемер', 'Белек']);
  });

  it.each([
    ['no country', { departure: 'Бишкек' }],
    ['no city', { country: 'Турция' }],
    ['an empty resort', { departure: 'Бишкек', country: 'Турция', resorts: '' }],
    [
      'too many resorts',
      {
        departure: 'Бишкек',
        country: 'Турция',
        resorts: Array.from({ length: SEARCH_MAX_RESORTS + 1 }, (_, index) => `Курорт ${index}`),
      },
    ],
  ])('refuses %s', (_name, query) => {
    expect(PanelHotelListQuerySchema.safeParse(query).success).toBe(false);
  });
});

describe('PanelHotelListResponseSchema', () => {
  const hotel = {
    key: 'k:1',
    name: 'Lotus',
    stars: null,
    resort: 'Фукуок',
    aliases: [],
    agency: null,
    at: [{ supplierId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e01', hotelExternalId: '1' }],
  };
  const hotels = (count: number) => Array.from({ length: count }, () => hotel);

  it(`takes ${SEARCH_PANEL_HOTEL_LIST_MAX} hotels at most`, () => {
    const full = { hotels: hotels(SEARCH_PANEL_HOTEL_LIST_MAX), truncated: true };
    const over = { hotels: hotels(SEARCH_PANEL_HOTEL_LIST_MAX + 1), truncated: true };

    expect(PanelHotelListResponseSchema.safeParse(full).success).toBe(true);
    expect(PanelHotelListResponseSchema.safeParse(over).success).toBe(false);
  });

  it('wants a hotel at one supplier at least, and an agency mark it knows', () => {
    expect(
      PanelHotelListResponseSchema.safeParse({ hotels: [{ ...hotel, at: [] }], truncated: false })
        .success,
    ).toBe(false);
    expect(
      PanelHotelListResponseSchema.safeParse({
        hotels: [{ ...hotel, agency: 'maybe' }],
        truncated: false,
      }).success,
    ).toBe(false);
  });
});
```

Создайте `apps/api/test/search-hotel-list.int-spec.ts`:

```ts
import {
  ApiErrorSchema,
  type PanelHotelListQuery,
  type PanelHotelListResponse,
  PanelHotelListResponseSchema,
} from '@amin/contracts';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { and, eq, inArray } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Db } from '../src/db/client.js';
import { DATABASE } from '../src/db/database.module.js';
import { hotelMatches, priorityHotels, supplierHotels, suppliers } from '../src/db/schema.js';
import { HotelMatches } from '../src/hotels/hotel-matches.js';
import { PriorityHotels } from '../src/priority-hotels/priority-hotels.js';
import { HOTEL_LIST_CACHE_MS, SearchHotelList } from '../src/search/search-hotel-list.js';
import { SearchOptionsService } from '../src/search/search-options.js';
import { SuppliersService } from '../src/suppliers/suppliers.service.js';
import { signIn, type SignedInManager } from './support/auth.js';
import { createTestApp } from './support/create-test-app.js';
import {
  clearSearchCatalog,
  type SearchSuppliers,
  seedSearchCatalog,
} from './support/search-catalog.js';

/** Never called: the list comes from the catalog alone. */
const BASE_URL = 'http://127.0.0.1:9';
/** The agency's hotel of a test (priority_hotels). */
const AGENCY = 'Kompas Four';

const at = (supplierId: string, hotelExternalId: string) => ({ supplierId, hotelExternalId });
const names = (response: PanelHotelListResponse) => response.hotels.map((hotel) => hotel.name);

/**
 * The list of hotels of the search form (stage 10, part 50) over the small catalog of both
 * suppliers (support/search-catalog.ts): Kompas sells Turkey from Bishkek and Osh (Kompas Five in
 * Antalya, Kompas Four in Kemer), Crystal Bay from Bishkek only (Crystal Four in its Antalya) —
 * here Kompas Four at Crystal Bay (`hotel_matches`), as the daily matching would pair them. Each
 * test gets a service of its own, so the cache of one test does not answer the next.
 */
describe('the list of hotels of the search form', () => {
  let app: NestFastifyApplication;
  let db: Db;
  let ids: SearchSuppliers;
  let manager: SignedInManager;
  let service: SearchHotelList;

  const both = () => [ids.kompas, ids.crystalbay];
  const list = (query: Partial<PanelHotelListQuery> = {}, limit?: number) =>
    service.list({ departure: 'Бишкек', country: 'Турция', ...query }, limit);

  beforeAll(async () => {
    app = await createTestApp({
      env: {
        SUPPLIER_1_BASE_URL: BASE_URL,
        SUPPLIER_1_API_TOKEN: 'fake-samo-token-hotel-list-1',
        SUPPLIER_2_BASE_URL: BASE_URL,
        SUPPLIER_2_API_TOKEN: 'fake-samo-token-hotel-list-2',
      },
    });
    db = app.get<Db>(DATABASE);
    const rows = await db.select().from(suppliers);
    ids = {
      kompas: rows.find((row) => row.code === 'kompas')!.id,
      crystalbay: rows.find((row) => row.code === 'crystalbay')!.id,
    };
    manager = await signIn(app, { role: 'manager' });
  });

  beforeEach(async () => {
    await seedSearchCatalog(db, ids);
    await db.delete(hotelMatches).where(inArray(hotelMatches.supplierId, both()));
    await db.insert(hotelMatches).values({
      supplierId: ids.crystalbay,
      externalId: '2001',
      twinSupplierId: ids.kompas,
      twinExternalId: '1002',
      score: 1,
    });
    service = new SearchHotelList(
      db,
      new SearchOptionsService(db, app.get(SuppliersService)),
      app.get(HotelMatches),
      app.get(PriorityHotels),
    );
  });

  afterEach(async () => {
    vi.useRealTimers();
    await db.update(suppliers).set({ enabled: true }).where(inArray(suppliers.id, both()));
    await db.delete(priorityHotels).where(eq(priorityHotels.name, AGENCY));
  });

  afterAll(async () => {
    await db.delete(hotelMatches).where(inArray(hotelMatches.supplierId, both()));
    await clearSearchCatalog(db, ids);
    await app.close();
  });

  describe('GET /api/search/hotel-list', () => {
    const TURKEY = `?departure=${encodeURIComponent('Бишкек')}&country=${encodeURIComponent('Турция')}`;
    const get = (url: string, cookie: string | undefined) =>
      app.inject({
        method: 'GET',
        url: `/api/search/hotel-list${url}`,
        headers: cookie === undefined ? {} : { cookie },
      });

    it('needs a session', async () => {
      const res = await get(TURKEY, undefined);

      expect(res.statusCode).toBe(401);
    });

    it('is open to a manager and to an administrator', async () => {
      const admin = await signIn(app, { role: 'admin' });
      for (const who of [manager, admin]) {
        const res = await get(TURKEY, who.cookie);

        expect(res.statusCode, who.manager.role).toBe(200);
        expect(names(PanelHotelListResponseSchema.parse(res.json()))).toEqual([
          'Kompas Five',
          'Kompas Four',
        ]);
      }
    });

    it('takes one resort or several from the address', async () => {
      const kemer = `&resorts=${encodeURIComponent('Кемер')}`;
      const antalya = `&resorts=${encodeURIComponent('Анталья')}`;

      const one = await get(`${TURKEY}${kemer}`, manager.cookie);
      const two = await get(`${TURKEY}${kemer}${antalya}`, manager.cookie);

      expect(names(PanelHotelListResponseSchema.parse(one.json()))).toEqual(['Kompas Four']);
      expect(names(PanelHotelListResponseSchema.parse(two.json()))).toEqual([
        'Kompas Five',
        'Kompas Four',
      ]);
    });

    it.each([
      ['a request without a country', `?departure=${encodeURIComponent('Бишкек')}`],
      ['an empty resort', `${TURKEY}&resorts=`],
    ])('refuses %s', async (_name, url) => {
      const res = await get(url, manager.cookie);

      expect(res.statusCode).toBe(400);
      expect(ApiErrorSchema.parse(res.json()).code).toBe('VALIDATION_FAILED');
    });
  });

  it('lists every hotel of the direction, a hotel of both suppliers once with its other name', async () => {
    expect(await list()).toEqual({
      hotels: [
        {
          key: `${ids.kompas}:1001`,
          name: 'Kompas Five',
          stars: '5*',
          resort: 'Анталья',
          aliases: [],
          agency: null,
          at: [at(ids.kompas, '1001')],
        },
        {
          key: `${ids.kompas}:1002`,
          name: 'Kompas Four',
          stars: '4*',
          resort: 'Кемер',
          aliases: ['Crystal Four'],
          agency: null,
          at: [at(ids.kompas, '1002'), at(ids.crystalbay, '2001')],
        },
      ],
      truncated: false,
    });
  });

  it("puts the agency's hotels first, with their mark", async () => {
    await db.insert(priorityHotels).values({ country: 'Турция', name: AGENCY, first: true });

    const { hotels } = await list();

    expect(hotels.map((hotel) => [hotel.name, hotel.agency])).toEqual([
      ['Kompas Four', 'first'],
      ['Kompas Five', null],
    ]);
  });

  it('narrows by the resorts chosen: a hotel is in each resort any of its suppliers places it in', async () => {
    expect(names(await list({ resorts: ['кемер'] }))).toEqual(['Kompas Four']);
    // Crystal Bay places Kompas Four (its Crystal Four) in Antalya.
    expect(names(await list({ resorts: ['Анталья'] }))).toEqual(['Kompas Five', 'Kompas Four']);
    expect(await list({ resorts: ['Сиде'] })).toEqual({ hotels: [], truncated: false });
  });

  it('takes the hotels of the suppliers that sell the country from the city only', async () => {
    const fromOsh = await list({ departure: 'Ош' });

    expect(fromOsh.hotels.find((hotel) => hotel.name === 'Kompas Four')).toMatchObject({
      aliases: [],
      at: [at(ids.kompas, '1002')],
    });
    expect(await list({ country: 'ОАЭ' })).toEqual({ hotels: [], truncated: false });
    expect(await list({ country: 'Испания' })).toEqual({ hotels: [], truncated: false });
  });

  it('leaves out a supplier switched off and a hotel no longer sold', async () => {
    await db.update(suppliers).set({ enabled: false }).where(eq(suppliers.id, ids.kompas));

    expect(await list()).toEqual({
      hotels: [
        {
          key: `${ids.kompas}:1002`,
          name: 'Crystal Four',
          stars: '4*',
          resort: 'Анталья',
          aliases: [],
          agency: null,
          at: [at(ids.crystalbay, '2001')],
        },
      ],
      truncated: false,
    });

    await db.update(suppliers).set({ enabled: true }).where(eq(suppliers.id, ids.kompas));
    await db
      .update(supplierHotels)
      .set({ active: false })
      .where(and(eq(supplierHotels.supplierId, ids.kompas), eq(supplierHotels.externalId, '1001')));

    expect(names(await list())).toEqual(['Kompas Four']);
  });

  it('bounds the answer, and says that it did', async () => {
    expect(await list({}, 1)).toEqual({
      hotels: [expect.objectContaining({ name: 'Kompas Five' })],
      truncated: true,
    });
  });

  it('keeps the list of a direction five minutes: a catalog change shows after them', async () => {
    // Only the clock is fake: the database driver keeps its real timers.
    vi.useFakeTimers({ toFake: ['Date'] });
    const first = await list();
    await db
      .update(supplierHotels)
      .set({ name: 'Kompas Five Renamed' })
      .where(and(eq(supplierHotels.supplierId, ids.kompas), eq(supplierHotels.externalId, '1001')));

    vi.setSystemTime(Date.now() + HOTEL_LIST_CACHE_MS - 1);
    expect(await list()).toEqual(first);

    vi.setSystemTime(Date.now() + 1);
    expect(names(await list())).toContain('Kompas Five Renamed');
  });
});
```

Применение: `node "$T/apply-step.mjs" $P 2 1 .`

- [ ] **Step 2: Тесты падают**

```bash
pnpm exec vitest run packages/contracts/src/search-panel.spec.ts 2>&1 | grep -E "Tests |FAIL|Error" | head -4
pnpm exec vitest run apps/api/test/search-hotel-list.int-spec.ts 2>&1 | grep -E "Tests |FAIL|Error" | head -4
```

Expected: схемы нет (`PanelHotelListQuerySchema` — `undefined`, тесты падают), модуля `search-hotel-list.js` нет. Настоящий вывод: `search-panel.spec.ts` — `Failed Tests 7` (все 7, `TypeError: Cannot read properties of undefined (reading 'parse')`); `search-hotel-list.int-spec.ts` — `Error: Cannot find module '../src/search/search-hotel-list.js'`, `Tests no tests`.

- [ ] **Step 3: Код**

#### Правка `packages/contracts/src/search-panel.ts`

Было:

```ts
import {
  boundedList,
  OfferSummarySchema,
  SearchNameSchema,
```

Стало:

```ts
import {
  boundedList,
  OfferSummarySchema,
  SEARCH_MAX_RESORTS,
  SearchNameSchema,
```

#### Правка `packages/contracts/src/search-panel.ts`

Было:

```ts
export type PanelHotelOptionsResponse = z.infer<typeof PanelHotelOptionsResponseSchema>;
```

Стало:

```ts
export type PanelHotelOptionsResponse = z.infer<typeof PanelHotelOptionsResponseSchema>;

/**
 * The hotels of a direction the list of the form gets at most (stage 10, part 50); more are left
 * out and told (`truncated`). Above a country of the catalogs (a few thousand hotels of both
 * suppliers), it only bounds the answer.
 */
export const SEARCH_PANEL_HOTEL_LIST_MAX = 6_000;

/** One resort from the address (`resorts=Кемер`), or several (`resorts=Кемер&resorts=Белек`). */
const ResortsQuerySchema = z.preprocess(
  (value) => (typeof value === 'string' ? [value] : value),
  boundedList(SearchNameSchema, SEARCH_MAX_RESORTS),
);

/** Query of `GET /api/search/hotel-list`: the city and the country of the form, its resorts. */
export const PanelHotelListQuerySchema = z.object({
  departure: SearchNameSchema,
  country: SearchNameSchema,
  /** None — every resort of the country. */
  resorts: ResortsQuerySchema.optional(),
});
export type PanelHotelListQuery = z.infer<typeof PanelHotelListQuerySchema>;

/**
 * A hotel of the list of the form: its key (the `hotelKey` of a card), the name, stars and resort
 * of its first row, its other names (Latin, another supplier's: the search of the list reads them
 * too), the agency's mark (`priority_hotels`), its ids at the suppliers — as a hotel the form names
 * (SearchPanelHotelAskSchema) takes them.
 */
export const PanelHotelListItemSchema = z.object({
  key: z.string().min(1).max(200),
  name: z.string(),
  stars: z.string().nullable(),
  resort: z.string(),
  aliases: z.array(z.string()),
  agency: z.enum(PRIORITY_HOTEL_MARKS).nullable(),
  at: z.array(SupplierHotelRefSchema).min(1).max(SEARCH_PANEL_SUPPLIERS_MAX),
});
export type PanelHotelListItem = z.infer<typeof PanelHotelListItemSchema>;

/** Response of `GET /api/search/hotel-list`: the agency's hotels first, then by name. */
export const PanelHotelListResponseSchema = z.object({
  hotels: z.array(PanelHotelListItemSchema).max(SEARCH_PANEL_HOTEL_LIST_MAX),
  truncated: z.boolean(),
});
export type PanelHotelListResponse = z.infer<typeof PanelHotelListResponseSchema>;
```

#### Правка `apps/api/src/search/search-options.ts`

Было:

```ts
/** A supplier's country: the pair the resorts and hotels of the country are read by. */
interface SupplierCountry {
```

Стало:

```ts
/** A supplier's country: the pair the resorts and hotels of the country are read by. */
export interface SupplierCountry {
```

#### Правка `apps/api/src/search/search-options.ts`

Было:

```ts
    const [departures, meals] = await Promise.all([
      this.db
        .select({
          supplierId: supplierDepartures.supplierId,
          externalId: supplierDepartures.externalId,
          name: supplierDepartures.name,
          latinName: supplierDepartures.latinName,
        })
        .from(supplierDepartures)
        .where(and(inArray(supplierDepartures.supplierId, ids), sql`${supplierDepartures.active}`))
        .limit(SEARCH_OPTIONS_MAX_ROWS),
      this.db
```

Стало:

```ts
    const [departures, meals] = await Promise.all([
      this.#departures(ids),
      this.db
```

#### Правка `apps/api/src/search/search-options.ts`

Было:

```ts
  /** The active countries of active routes from these departure cities. */
```

Стало:

```ts
  /**
   * The suppliers' countries a city and a country of the form name (stage 10, part 50: the list of
   * hotels of the form): of the suppliers the search would ask (`ids`, in their order), those with
   * an active route from the city to the country — the suppliers the search asks for them.
   */
  async countriesSold(
    departure: string,
    country: string,
  ): Promise<{ ids: string[]; sold: SupplierCountry[] }> {
    const ids = (await this.suppliers.searchable()).map(({ supplier }) => supplier.id);
    if (ids.length === 0) return { ids, sold: [] };
    const city = normalizeName(departure);
    const named = normalizeName(country);
    const departures = await this.#departures(ids);
    const routes = await this.#countriesFrom(departures.filter((row) => isNamed(row, city)));
    return {
      ids,
      sold: routes
        .filter((row) => isNamed(row, named))
        .map((row) => ({ supplierId: row.supplierId, countryId: row.externalId })),
    };
  }

  /** The active departure cities of these suppliers. */
  async #departures(ids: string[]): Promise<NamedRow[]> {
    return this.db
      .select({
        supplierId: supplierDepartures.supplierId,
        externalId: supplierDepartures.externalId,
        name: supplierDepartures.name,
        latinName: supplierDepartures.latinName,
      })
      .from(supplierDepartures)
      .where(and(inArray(supplierDepartures.supplierId, ids), sql`${supplierDepartures.active}`))
      .limit(SEARCH_OPTIONS_MAX_ROWS);
  }

  /** The active countries of active routes from these departure cities. */
```

Создайте `apps/api/src/search/search-hotel-list.ts`:

```ts
import {
  normalizeName,
  type PanelHotelListItem,
  type PanelHotelListQuery,
  type PanelHotelListResponse,
  type PriorityHotelMark,
  SEARCH_PANEL_HOTEL_LIST_MAX,
  SEARCH_PANEL_SUPPLIERS_MAX,
} from '@amin/contracts';
import { Inject, Injectable } from '@nestjs/common';
import { and, asc, eq, or, sql } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import { InjectDb } from '../db/database.module.js';
import { supplierHotels, supplierResorts } from '../db/schema.js';
import { HotelMatches, hotelRefKey } from '../hotels/hotel-matches.js';
import { PriorityHotels } from '../priority-hotels/priority-hotels.js';
import type { HotelRef } from './hotel-details.js';
import { SearchOptionsService, type SupplierCountry } from './search-options.js';
import { hotelKeyOf, starsOf } from './search-results.js';

/**
 * How long the list of a direction is reused: the catalog changes once a day, the agency's list by
 * hand now and then; the form asks for it at each choice of a country and of its resorts.
 */
export const HOTEL_LIST_CACHE_MS = 5 * 60_000;
/** Directions kept at most; the oldest goes first. A list of a big country is about a megabyte. */
export const HOTEL_LIST_CACHE_ENTRIES = 20;
/** Catalog rows read for one direction at most: above the whole catalog (11 417 hotels, 2026-12). */
export const HOTEL_LIST_ROWS_MAX = 20_000;
/** Hotels whose twins one query reads at most (HotelMatches.canonicalMany, by their ids). */
const TWINS_CHUNK = 5_000;

/** The agency's hotels go first: advised first, listed, advised last; then every other one. */
const MARK_ORDER: Record<PriorityHotelMark, number> = { first: 0, listed: 1, last: 2 };
const NO_MARK = 3;
/** Names in Russian alphabetical order, the Latin ones among them as the locale sorts them. */
const BY_NAME = new Intl.Collator('ru');

/** Code-unit order: the same on every machine. */
const byCode = (one: string, other: string): number => (one < other ? -1 : one > other ? 1 : 0);

/** A row of the catalog of a hotel of the direction, with the names of its resort. */
interface HotelRow {
  supplierId: string;
  externalId: string;
  name: string;
  latinName: string | null;
  stars: string | null;
  resort: string;
  resortLatin: string | null;
}

/** A hotel of a kept list: its item and the names of its resorts (normalizeName) the filter reads. */
interface ListedHotel {
  item: PanelHotelListItem;
  resorts: ReadonlySet<string>;
}

/** A hotel of the list before the agency's marks are read. */
interface UnmarkedHotel {
  item: Omit<PanelHotelListItem, 'agency'>;
  resorts: ReadonlySet<string>;
}

/**
 * A hotel of the list from its rows at the suppliers: the row of its key first, then the suppliers
 * in their order (`rank`); the first row gives the name, the stars and the resort; every other name
 * (Latin, another supplier's) is an alias; its ids at the suppliers — SEARCH_PANEL_SUPPLIERS_MAX at
 * most, as many as a hotel the form names may have.
 */
function hotelOf(
  key: string,
  rows: readonly HotelRow[],
  rank: (row: HotelRow) => number,
): UnmarkedHotel {
  const isKey = (row: HotelRow) => hotelKeyOf(row.supplierId, row.externalId) === key;
  const ordered = [...rows].sort(
    (one, other) =>
      Number(isKey(other)) - Number(isKey(one)) ||
      rank(one) - rank(other) ||
      byCode(one.externalId, other.externalId),
  );
  const shown = ordered[0]!;
  const names = new Map<string, string>();
  for (const row of ordered) {
    for (const name of [row.name, row.latinName]) {
      const written = name?.trim() ?? '';
      const compared = normalizeName(written);
      if (compared !== '' && !names.has(compared)) names.set(compared, written);
    }
  }
  names.delete(normalizeName(shown.name));
  const stars = starsOf(shown.stars ?? undefined);
  return {
    item: {
      key,
      name: shown.name,
      stars: stars === null ? null : `${stars}*`,
      resort: shown.resort,
      aliases: [...names.values()],
      at: ordered
        .slice(0, SEARCH_PANEL_SUPPLIERS_MAX)
        .map((row) => ({ supplierId: row.supplierId, hotelExternalId: row.externalId })),
    },
    resorts: new Set(
      ordered
        .flatMap((row) => [row.resort, row.resortLatin])
        .filter((name): name is string => name !== null)
        .map(normalizeName),
    ),
  };
}

/**
 * The list of hotels of the search form (stage 10, part 50 — the owner, 2026-12-02: «должен быть
 * весь список отелей которые есть по данному направлению и плюс поиск»): the active hotels of the
 * suppliers the search would ask for the city and the country (SearchOptionsService.countriesSold:
 * a supplier with a route from the city — which of its hotels has tours from the city, the catalog
 * does not know), one row a hotel of several suppliers (its canonical key, HotelMatches — as the
 * cards of the page are grouped by `hotel_key`), the agency's hotels first (PriorityHotels.marksFor),
 * then by name. The list of a direction is kept HOTEL_LIST_CACHE_MS in this process; the resorts
 * chosen narrow the kept list: a hotel stays when any of its suppliers places it in one of them.
 */
@Injectable()
export class SearchHotelList {
  readonly #cache = new Map<string, { expires: number; hotels: Promise<ListedHotel[]> }>();

  constructor(
    @InjectDb() private readonly db: Db,
    @Inject(SearchOptionsService)
    private readonly options: Pick<SearchOptionsService, 'countriesSold'>,
    @Inject(HotelMatches) private readonly matches: Pick<HotelMatches, 'canonicalMany'>,
    @Inject(PriorityHotels) private readonly priority: Pick<PriorityHotels, 'marksFor'>,
  ) {}

  async list(
    query: PanelHotelListQuery,
    limit = SEARCH_PANEL_HOTEL_LIST_MAX,
  ): Promise<PanelHotelListResponse> {
    const { ids, sold } = await this.options.countriesSold(query.departure, query.country);
    const all = sold.length === 0 ? [] : await this.#cached(ids, sold, query.country);
    const resorts = new Set((query.resorts ?? []).map(normalizeName));
    const kept =
      resorts.size === 0
        ? all
        : all.filter((hotel) => [...hotel.resorts].some((name) => resorts.has(name)));
    return {
      hotels: kept.slice(0, limit).map((hotel) => hotel.item),
      truncated: kept.length > limit,
    };
  }

  /** The list of a direction, kept while it is fresh; a failed read is not kept. */
  #cached(
    ids: readonly string[],
    sold: readonly SupplierCountry[],
    country: string,
  ): Promise<ListedHotel[]> {
    const pairs = new Map(sold.map((one) => [`${one.supplierId}:${one.countryId}`, one]));
    const key = JSON.stringify([ids, [...pairs.keys()].sort(), normalizeName(country)]);
    const now = Date.now();
    const cached = this.#cache.get(key);
    if (cached !== undefined && cached.expires > now) return cached.hotels;
    const hotels = this.#read(ids, [...pairs.values()], country);
    this.#cache.delete(key);
    this.#cache.set(key, { expires: now + HOTEL_LIST_CACHE_MS, hotels });
    for (const [oldest] of this.#cache) {
      if (this.#cache.size <= HOTEL_LIST_CACHE_ENTRIES) break;
      this.#cache.delete(oldest);
    }
    hotels.catch(() => {
      if (this.#cache.get(key)?.hotels === hotels) this.#cache.delete(key);
    });
    return hotels;
  }

  /** The hotels of the suppliers' countries `sold`: grouped, marked and in order. */
  async #read(
    ids: readonly string[],
    sold: readonly SupplierCountry[],
    country: string,
  ): Promise<ListedHotel[]> {
    const rows: HotelRow[] = await this.db
      .select({
        supplierId: supplierHotels.supplierId,
        externalId: supplierHotels.externalId,
        name: supplierHotels.name,
        latinName: supplierHotels.latinName,
        stars: supplierHotels.stars,
        resort: supplierResorts.name,
        resortLatin: supplierResorts.latinName,
      })
      .from(supplierHotels)
      .innerJoin(
        supplierResorts,
        and(
          eq(supplierResorts.supplierId, supplierHotels.supplierId),
          eq(supplierResorts.externalId, supplierHotels.resortExternalId),
        ),
      )
      .where(
        and(
          or(
            ...sold.map((one) =>
              and(
                eq(supplierHotels.supplierId, one.supplierId),
                eq(supplierHotels.countryExternalId, one.countryId),
              ),
            ),
          ),
          sql`${supplierHotels.active}`,
        ),
      )
      .orderBy(asc(supplierHotels.supplierId), asc(supplierHotels.externalId))
      .limit(HOTEL_LIST_ROWS_MAX);
    const twins = await this.#twins(rows);
    const groups = new Map<string, HotelRow[]>();
    for (const row of rows) {
      const own: HotelRef = { supplierId: row.supplierId, hotelExternalId: row.externalId };
      const twin = twins.get(hotelRefKey(own)) ?? own;
      const key = hotelKeyOf(twin.supplierId, twin.hotelExternalId);
      const group = groups.get(key);
      if (group === undefined) groups.set(key, [row]);
      else group.push(row);
    }
    const rank = (row: HotelRow): number => {
      const at = ids.indexOf(row.supplierId);
      return at === -1 ? ids.length : at;
    };
    const hotels = [...groups].map(([key, group]) => hotelOf(key, group, rank));
    const marks = await this.priority.marksFor(
      country,
      hotels.flatMap(({ item }) =>
        [item.name, ...item.aliases].map((name) => ({ key: item.key, name })),
      ),
    );
    const orderOf = (hotel: PanelHotelListItem): number =>
      hotel.agency === null ? NO_MARK : MARK_ORDER[hotel.agency];
    return hotels
      .map(({ item, resorts }) => ({
        item: { ...item, agency: marks.get(item.key)?.mark ?? null },
        resorts,
      }))
      .sort(
        (one, other) =>
          orderOf(one.item) - orderOf(other.item) ||
          BY_NAME.compare(one.item.name, other.item.name) ||
          byCode(one.item.key, other.item.key),
      );
  }

  /** The twins of the hotels of the rows (HotelMatches.canonicalMany), TWINS_CHUNK hotels a query. */
  async #twins(rows: readonly HotelRow[]): Promise<Map<string, HotelRef>> {
    const twins = new Map<string, HotelRef>();
    for (let from = 0; from < rows.length; from += TWINS_CHUNK) {
      const found = await this.matches.canonicalMany(
        rows
          .slice(from, from + TWINS_CHUNK)
          .map((row) => ({ supplierId: row.supplierId, hotelExternalId: row.externalId })),
      );
      for (const [ref, twin] of found) twins.set(ref, twin);
    }
    return twins;
  }
}
```

Замените содержимое `apps/api/src/search/search-options.controller.ts`:

```ts
import {
  type BudgetCurrenciesResponse,
  type PanelHotelListQuery,
  PanelHotelListQuerySchema,
  type PanelHotelListResponse,
  type SearchOptionsQuery,
  SearchOptionsQuerySchema,
  type SearchOptionsResponse,
} from '@amin/contracts';
import { Controller, Get, Query } from '@nestjs/common';
import { Roles } from '../auth/auth.decorators.js';
import { ZodValidationPipe } from '../http/zod-validation.pipe.js';
import { SettingsService } from '../settings/settings.service.js';
import { SearchHotelList } from './search-hotel-list.js';
import { SearchOptionsService } from './search-options.js';
import { budgetCurrenciesOf } from './search-results.js';

/** The lists of the «Поиск туров» form: whoever may search (spec, section 9). */
@Controller('search')
@Roles('manager', 'admin')
export class SearchOptionsController {
  constructor(
    private readonly options: SearchOptionsService,
    private readonly settings: SettingsService,
    private readonly hotels: SearchHotelList,
  ) {}

  /** `?departure=…&country=…`: the lists for the city and the country chosen so far. */
  @Get('options')
  list(
    @Query(new ZodValidationPipe(SearchOptionsQuerySchema)) query: SearchOptionsQuery,
  ): Promise<SearchOptionsResponse> {
    return this.options.options(query);
  }

  /**
   * `?departure=…&country=…&resorts=…`: every hotel of the direction for the list of the form
   * (stage 10, part 50) — the agency's first, a hotel of several suppliers once.
   */
  @Get('hotel-list')
  hotelList(
    @Query(new ZodValidationPipe(PanelHotelListQuerySchema)) query: PanelHotelListQuery,
  ): Promise<PanelHotelListResponse> {
    return this.hotels.list(query);
  }

  /**
   * The currencies the budget of the form is applied in now (stage 4, part 7): a budget in another
   * one would not filter, since its som rate is not set. From the settings' cache.
   */
  @Get('budget-currencies')
  async budgetCurrencies(): Promise<BudgetCurrenciesResponse> {
    return { currencies: budgetCurrenciesOf(await this.settings.get('business.kgsRates')) };
  }
}
```

#### Правка `apps/api/src/search/search.module.ts`

Было:

```ts
import { SearchCoreModule } from './search-core.module.js';
```

Стало:

```ts
import { SearchCoreModule } from './search-core.module.js';
import { SearchHotelList } from './search-hotel-list.js';
```

#### Правка `apps/api/src/search/search.module.ts`

Было:

```ts
  // The «Поиск туров» page (stage 10, part 45): its offers, and who has answered while it runs.
  providers: [SearchPanel, { provide: SearchProgress, useFactory: () => new SearchProgress() }],
```

Стало:

```ts
  // The «Поиск туров» page (stage 10, part 45): its offers, and who has answered while it runs;
  // the list of hotels of its form (part 50).
  providers: [
    SearchPanel,
    SearchHotelList,
    { provide: SearchProgress, useFactory: () => new SearchProgress() },
  ],
```

Применение: `node "$T/apply-step.mjs" $P 2 3 .`, `node "$T/apply-edits.mjs" $P 2 . 3`.

- [ ] **Step 4: Типы, линтер, тесты**

```bash
pnpm --filter @amin/contracts exec tsc --noEmit -p tsconfig.json && pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && echo types-ok
F=(packages/contracts/src/search-panel.ts packages/contracts/src/search-panel.spec.ts apps/api/src/search/search-options.ts apps/api/src/search/search-hotel-list.ts apps/api/src/search/search-options.controller.ts apps/api/src/search/search.module.ts apps/api/test/search-hotel-list.int-spec.ts)
pnpm exec eslint "${F[@]}" && echo eslint-ok
pnpm exec prettier --check "${F[@]}"
pnpm exec vitest run packages/contracts/src/search-panel.spec.ts 2>&1 | grep -E "Test Files|Tests "
for f in search-hotel-list search-options search-panel; do echo "== $f"; pnpm exec vitest run apps/api/test/$f.int-spec.ts 2>&1 | grep -E "Test Files|Tests |FAIL" | head -4; done
```

Expected: `types-ok`, `eslint-ok`, prettier чисто; все проходят (`search-options` и `search-panel` — списки формы и прежний поиск отелей по названию не изменились).

- [ ] **Step 5: Коммит**

```bash
git add packages/contracts/src/search-panel.ts packages/contracts/src/search-panel.spec.ts apps/api/src/search/search-options.ts apps/api/src/search/search-hotel-list.ts apps/api/src/search/search-options.controller.ts apps/api/src/search/search.module.ts apps/api/test/search-hotel-list.int-spec.ts
git commit -m "feat(search): every hotel of the direction for the form - GET /api/search/hotel-list, the suppliers that sell the country from the city, a hotel of two suppliers once, the agency's first, the resorts narrow it

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 3: Админка — поле «Отели»: весь список направления, поиск, выбранные

**Files:**
- Create: `apps/admin/src/search/hotel-list-model.ts`, `apps/admin/src/search/hotel-list-model.spec.ts`, `apps/admin/src/search/hotel-list-field.tsx`
- Modify: `apps/admin/src/api/search.ts` (`getPanelHotelList`), `apps/admin/src/search/use-search.ts` (`usePanelHotelList`, `usePanelHotelOptions` с `enabled`), `apps/admin/src/search/search-form.tsx` (`HotelsField` → `HotelListField`), `apps/admin/src/i18n/ru.ts` (`search.form.hotels*`), `apps/admin/src/pages/search-page.spec.tsx`

- [ ] **Step 1: Тесты**

Создайте `apps/admin/src/search/hotel-list-model.spec.ts`:

```ts
import type { PanelHotelListItem } from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import { filterHotels, hotelLine, indexHotels } from './hotel-list-model.js';

const AT = [{ supplierId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e01', hotelExternalId: '1' }];
const hotel = (name: string, fields: Partial<PanelHotelListItem> = {}): PanelHotelListItem => ({
  key: `k:${name}`,
  name,
  stars: '4*',
  resort: 'Фукуок',
  aliases: [],
  agency: null,
  at: AT,
  ...fields,
});

const LIST = indexHotels([
  hotel('Wyndham Grand Phu Quoc', { agency: 'first' }),
  hotel('TTC Lotus'),
  hotel('Sea Star', { aliases: ['Морская звезда'] }),
]);
const names = (text: string) => filterHotels(LIST, text).map((one) => one.name);

describe('the list of hotels of the form', () => {
  it('keeps every hotel in its order for a request without words', () => {
    const all = ['Wyndham Grand Phu Quoc', 'TTC Lotus', 'Sea Star'];

    expect(names('')).toEqual(all);
    expect(names('  отель 5* ')).toEqual(all);
  });

  it('narrows by the beginnings of the words of a name, without regard to case', () => {
    expect(names('lot')).toEqual(['TTC Lotus']);
    expect(names('PHU gra')).toEqual(['Wyndham Grand Phu Quoc']);
    expect(names('otus')).toEqual([]);
  });

  it('reads a Cyrillic word in Latin letters too, and finds another name of a hotel', () => {
    expect(names('виндхам')).toEqual(['Wyndham Grand Phu Quoc']);
    expect(names('лотус')).toEqual(['TTC Lotus']);
    expect(names('морская')).toEqual(['Sea Star']);
  });

  it('writes a hotel as its name, stars and resort, those known', () => {
    expect(hotelLine({ name: 'TTC Lotus', stars: '4*', resort: 'Фукуок' })).toBe(
      'TTC Lotus, 4*, Фукуок',
    );
    expect(hotelLine({ name: 'Sea Star', stars: null, resort: '' })).toBe('Sea Star');
  });
});
```

#### Правка `apps/admin/src/pages/search-page.spec.tsx`

Было:

```ts
import type {
  OfferSummary,
  PanelHotel,
  PanelOffer,
  RecheckResponse,
  SearchOptionsResponse,
  SearchPanelResponse,
  SearchResults,
  SearchSupplierStatus,
} from '@amin/contracts';
```

Стало:

```ts
import {
  type OfferSummary,
  type PanelHotel,
  type PanelHotelListItem,
  type PanelOffer,
  type RecheckResponse,
  SEARCH_PANEL_HOTELS_MAX,
  type SearchOptionsResponse,
  type SearchPanelResponse,
  type SearchResults,
  type SearchSupplierStatus,
} from '@amin/contracts';
```

#### Правка `apps/admin/src/pages/search-page.spec.tsx`

Было:

```ts
import { type FetchMock, mockFetch } from '../test/fetch-mock.js';
```

Стало:

```ts
import { type FetchMock, type MockResponse, mockFetch } from '../test/fetch-mock.js';
```

#### Правка `apps/admin/src/pages/search-page.spec.tsx`

Было:

```ts
  api.on('GET', '/search/options', (_init, url) => ({ status: 200, body: optionsFor(url) }));
```

Стало:

```ts
  api.on('GET', '/search/options', (_init, url) => ({ status: 200, body: optionsFor(url) }));
  api.on('GET', '/search/hotel-list', { status: 200, body: { hotels: [], truncated: false } });
```

#### Правка `apps/admin/src/pages/search-page.spec.tsx`

Было:

```ts
  it('names the hotels of the form found by words of the name', async () => {
    const api = signedIn();
    answers(api);
    const at = [{ supplierId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e01', hotelExternalId: '77' }];
    api.on('GET', '/search/hotels', {
      status: 200,
      body: {
        hotels: [{ key: KOMPAS_LOTUS, name: 'Ttc Lotus', stars: '4*', resort: 'Фукуок', at }],
      },
    });
    const { user } = renderApp('/search');
    await chooseVietnam(user);

    await user.type(screen.getByRole('combobox', { name: 'Отели' }), 'lot');
    await user.click(await screen.findByRole('option', { name: 'Ttc Lotus, 4*, Фукуок' }));
    await user.click(screen.getByRole('button', { name: 'Найти туры' }));

    await screen.findByRole('article', { name: 'Ttc Lotus' });
    expect(requests(api, 'GET /api/search/hotels')[0]?.search).toBe(
      `?country=${encodeURIComponent('Вьетнам')}&q=lot`,
    );
    expect(requests(api, 'POST /api/search')[0]?.body).toMatchObject({
      hotels: [{ key: KOMPAS_LOTUS, name: 'Ttc Lotus', at }],
    });
  });
```

Стало:

```ts
  // «Отели» of the form (stage 10, part 50 — the owner, 2026-12-02: «должен быть весь список
  // отелей которые есть по данному направлению и плюс поиск»).
  describe('«Отели»: every hotel of the direction and a search by the name', () => {
    const KOMPAS = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e01';
    const CRYSTAL = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e02';
    const LOTUS_AT = [
      { supplierId: KOMPAS, hotelExternalId: '77' },
      { supplierId: CRYSTAL, hotelExternalId: '9' },
    ];
    const listed = (
      name: string,
      fields: Partial<PanelHotelListItem> = {},
    ): PanelHotelListItem => ({
      key: `k:${name}`,
      name,
      stars: '4*',
      resort: 'Фукуок',
      aliases: [],
      agency: null,
      at: [{ supplierId: KOMPAS, hotelExternalId: name }],
      ...fields,
    });
    const LIST = [
      listed('Wyndham Grand', { agency: 'first', stars: '5*' }),
      listed('Ttc Lotus', { key: KOMPAS_LOTUS, aliases: ['TTC Lotus Phu Quoc'], at: LOTUS_AT }),
      listed('Sea Star', { stars: '3*', resort: 'Дуонг Донг' }),
    ];
    const LOTUS = 'Ttc Lotus, 4*, Фукуок';
    const STAR = 'Sea Star, 3*, Дуонг Донг';

    /** The list of the direction; the resorts of the address narrow it, as the server does. */
    function withList(api: FetchMock, hotels: PanelHotelListItem[] = LIST) {
      api.on('GET', '/search/hotel-list', (_init, url) => {
        const resorts = url.searchParams.getAll('resorts');
        return {
          status: 200,
          body: {
            hotels:
              resorts.length === 0 ? hotels : hotels.filter((one) => resorts.includes(one.resort)),
            truncated: false,
          },
        };
      });
    }
    const field = () => within(screen.getByRole('group', { name: 'Отели' }));
    const rows = () =>
      field()
        .getAllByRole('checkbox')
        .map((box) => box.getAttribute('aria-label'));
    const searchBox = () => field().getByRole('textbox', { name: 'Поиск отеля по названию' });

    it("shows every hotel of the direction once the city and the country are chosen, the agency's first", async () => {
      const api = signedIn();
      withList(api);
      const { user } = renderApp('/search');

      expect(
        await screen.findByText(
          'Выберите город вылета и страну — здесь появятся отели направления.',
        ),
      ).toBeInTheDocument();
      await chooseVietnam(user);

      await field().findAllByRole('checkbox');
      expect(rows()).toEqual(['Wyndham Grand, 5*, Фукуок, Отель турфирмы', LOTUS, STAR]);
      expect(field().getByText('Отелей: 3')).toBeInTheDocument();
      expect(field().getByText('не выбраны — ищем по всем')).toBeInTheDocument();
      expect(requests(api, 'GET /api/search/hotel-list').map((call) => call.search)).toEqual([
        `?departure=${encodeURIComponent('Бишкек')}&country=${encodeURIComponent('Вьетнам')}`,
      ]);
      expect(requests(api, 'GET /api/search/hotels')).toEqual([]);
    });

    it('narrows the list to the resorts chosen', async () => {
      const api = signedIn();
      withList(api);
      const { user } = renderApp('/search');
      await chooseVietnam(user);
      await field().findByRole('checkbox', { name: STAR });

      await user.click(screen.getByRole('combobox', { name: 'Курорты' }));
      await user.click(await screen.findByRole('option', { name: 'Дуонг Донг' }));

      await waitFor(() => expect(rows()).toEqual([STAR]));
      const last = requests(api, 'GET /api/search/hotel-list').at(-1);
      expect(new URLSearchParams(last?.search).getAll('resorts')).toEqual(['Дуонг Донг']);
    });

    it('narrows by words of the name, Latin or Cyrillic, any of its names, and keeps the hotels chosen', async () => {
      const api = signedIn();
      withList(api);
      const { user } = renderApp('/search');
      await chooseVietnam(user);
      await user.click(await field().findByRole('checkbox', { name: LOTUS }));
      expect(field().getByText('выбрано 1 из 10')).toBeInTheDocument();

      await user.type(searchBox(), 'сеа');

      await waitFor(() => expect(rows()).toEqual([STAR]));
      expect(field().getByText('Найдено 1 из 3')).toBeInTheDocument();
      const chosen = within(field().getByRole('list', { name: 'Выбранные отели' }));
      expect(chosen.getByText('Ttc Lotus')).toBeInTheDocument();

      await user.clear(searchBox());
      await user.type(searchBox(), 'lotus phu');

      await waitFor(() => expect(rows()).toEqual([LOTUS]));
      expect(field().getByRole('checkbox', { name: LOTUS })).toBeChecked();
      expect(requests(api, 'GET /api/search/hotel-list')).toHaveLength(1);
      expect(requests(api, 'GET /api/search/hotels')).toEqual([]);
    });

    it('is worked from the keyboard: the search, then a box with the space', async () => {
      const api = signedIn();
      withList(api);
      const { user } = renderApp('/search');
      await chooseVietnam(user);
      await field().findAllByRole('checkbox');

      searchBox().focus();
      await user.keyboard('lotus');
      await waitFor(() => expect(rows()).toEqual([LOTUS]));
      await user.tab();
      expect(field().getByRole('checkbox', { name: LOTUS })).toHaveFocus();
      await user.keyboard(' ');

      expect(field().getByRole('checkbox', { name: LOTUS })).toBeChecked();
    });

    it('forgets the hotels chosen when the country changes', async () => {
      const api = signedIn();
      withList(api);
      const { user } = renderApp('/search');
      await chooseVietnam(user);
      await user.click(await field().findByRole('checkbox', { name: LOTUS }));

      await user.click(screen.getByRole('combobox', { name: /^Страна/ }));
      await user.click(await screen.findByRole('option', { name: 'Турция' }));

      await field().findAllByRole('checkbox');
      expect(field().queryByRole('list', { name: 'Выбранные отели' })).toBeNull();
      expect(field().getByRole('checkbox', { name: LOTUS })).not.toBeChecked();
      const last = requests(api, 'GET /api/search/hotel-list').at(-1);
      expect(new URLSearchParams(last?.search).get('country')).toBe('Турция');
    });

    it('searches the hotels chosen as before: their keys, names and ids at the suppliers', async () => {
      const api = signedIn();
      answers(api);
      withList(api);
      const { user } = renderApp('/search');
      await chooseVietnam(user);
      await user.click(await field().findByRole('checkbox', { name: LOTUS }));
      await user.click(field().getByRole('checkbox', { name: STAR }));

      await user.click(screen.getByRole('button', { name: 'Найти туры' }));

      await screen.findByRole('article', { name: 'Ttc Lotus' });
      const body = requests(api, 'POST /api/search')[0]?.body as { hotels: unknown };
      expect(body.hotels).toEqual([
        { key: KOMPAS_LOTUS, name: 'Ttc Lotus', at: LOTUS_AT },
        {
          key: 'k:Sea Star',
          name: 'Sea Star',
          at: [{ supplierId: KOMPAS, hotelExternalId: 'Sea Star' }],
        },
      ]);
    });

    it('stops at the limit of the search with a hint; a hotel is taken off, «Снять все» clears', async () => {
      const api = signedIn();
      withList(
        api,
        Array.from({ length: SEARCH_PANEL_HOTELS_MAX + 1 }, (_, index) =>
          listed(`Hotel ${index + 1}`),
        ),
      );
      const { user } = renderApp('/search');
      await chooseVietnam(user);
      const boxes = await field().findAllByRole('checkbox');

      for (const box of boxes.slice(0, SEARCH_PANEL_HOTELS_MAX)) await user.click(box);

      expect(boxes[SEARCH_PANEL_HOTELS_MAX]).toBeDisabled();
      expect(
        field().getByText(
          'Выбрано 10 отелей — это предел поиска. Снимите один, чтобы выбрать другой.',
        ),
      ).toBeInTheDocument();
      await user.click(field().getByRole('button', { name: 'Убрать «Hotel 1»' }));
      expect(boxes[0]).not.toBeChecked();
      expect(boxes[SEARCH_PANEL_HOTELS_MAX]).toBeEnabled();
      await user.click(field().getByRole('button', { name: 'Снять все' }));
      expect(boxes.filter((box) => (box as HTMLInputElement).checked)).toEqual([]);
    });

    it('shows a hundred hotels at a time', async () => {
      const api = signedIn();
      withList(
        api,
        Array.from({ length: 130 }, (_, index) =>
          listed(`Hotel ${String(index + 1).padStart(3, '0')}`),
        ),
      );
      const { user } = renderApp('/search');
      await chooseVietnam(user);

      expect(await field().findAllByRole('checkbox')).toHaveLength(100);
      await user.click(field().getByRole('button', { name: 'Показать ещё (осталось 30)' }));

      expect(field().getAllByRole('checkbox')).toHaveLength(130);
    });

    it('says while the list loads, that it failed with a retry, and that a direction has none', async () => {
      const api = signedIn();
      let answer: (reply: MockResponse) => void = () => undefined;
      api.on(
        'GET',
        '/search/hotel-list',
        () =>
          new Promise<MockResponse>((resolve) => {
            answer = resolve;
          }),
      );
      const { user } = renderApp('/search');
      await chooseVietnam(user);

      expect(await field().findByText('Загружаем отели направления…')).toBeInTheDocument();
      answer({
        status: 500,
        body: { statusCode: 500, code: 'INTERNAL_ERROR', message: 'Internal server error' },
      });
      expect(await field().findByText('Отели не загрузились.')).toBeInTheDocument();

      withList(api, []);
      await user.click(field().getByRole('button', { name: 'Повторить' }));

      expect(
        await field().findByText('В каталогах поставщиков у этого направления нет отелей.'),
      ).toBeInTheDocument();
    });

    it('offers the names alike when no hotel of the list has the words', async () => {
      const api = signedIn();
      withList(api);
      api.on('GET', '/search/hotels', {
        status: 200,
        body: {
          hotels: [
            {
              key: 'k:alike',
              name: 'Lotus Garden',
              stars: null,
              resort: 'Фукуок',
              at: [{ supplierId: KOMPAS, hotelExternalId: '88' }],
            },
          ],
        },
      });
      const { user } = renderApp('/search');
      await chooseVietnam(user);
      await field().findAllByRole('checkbox');

      await user.type(searchBox(), 'lotsu');

      expect(
        await field().findByText('Точно таких названий нет. Похожие в этой стране:'),
      ).toBeInTheDocument();
      await user.click(field().getByRole('checkbox', { name: 'Lotus Garden, Фукуок' }));
      expect(requests(api, 'GET /api/search/hotels').at(-1)?.search).toBe(
        `?country=${encodeURIComponent('Вьетнам')}&q=lotsu`,
      );
      const chosen = within(field().getByRole('list', { name: 'Выбранные отели' }));
      expect(chosen.getByText('Lotus Garden')).toBeInTheDocument();
    });
  });
```

Применение: `node "$T/apply-step.mjs" $P 3 1 .`, `node "$T/apply-edits.mjs" $P 3 . 1`.

- [ ] **Step 2: Тесты падают**

```bash
pnpm exec vitest run apps/admin/src/search/hotel-list-model.spec.ts apps/admin/src/pages/search-page.spec.tsx 2>&1 | grep -E "Test Files|Tests |FAIL" | head -14
```

Expected: `hotel-list-model.spec.ts` — модуля нет; в `search-page.spec.tsx` новые 10 тестов «Отели» падают (поля со списком нет), остальные проходят. Настоящий вывод: `Failed to resolve import "./hotel-list-model.js"`; `search-page.spec.tsx` — `Tests 10 failed | 31 passed (41)` (`Unable to find an accessible element with the role "group" and name "Отели"`, в первом — нет строки «Выберите город вылета и страну…»).

- [ ] **Step 3: Код**

Создайте `apps/admin/src/search/hotel-list-model.ts`:

```ts
import {
  hotelNameHas,
  hotelNameWords,
  hotelQuerySpellings,
  type PanelHotelListItem,
} from '@amin/contracts';

/*
 * The list of hotels of the search form (stage 10, part 50): every hotel of the direction comes at
 * once (`GET /api/search/hotel-list`); the words of the name narrow it here, as the API's finder
 * reads a name (`hotel-names.ts` of the contracts): each word begins a word of one of the hotel's
 * names, in any case, a Cyrillic word in its Latin spellings too.
 */

/** The hotels shown at first, and added by each «Показать ещё». */
export const HOTEL_LIST_STEP = 100;

/** A hotel of the list with the words of its names, read once a list. */
export interface IndexedHotel {
  hotel: PanelHotelListItem;
  words: string[][];
}

/** The words of the names of each hotel. */
export const indexHotels = (hotels: readonly PanelHotelListItem[]): IndexedHotel[] =>
  hotels.map((hotel) => ({ hotel, words: [hotel.name, ...hotel.aliases].map(hotelNameWords) }));

/** The hotels whose names have every word of `text`, in the order of the list; no words — all. */
export function filterHotels(hotels: readonly IndexedHotel[], text: string): PanelHotelListItem[] {
  const spellings = hotelQuerySpellings(text);
  return hotels.filter((one) => hotelNameHas(one.words, spellings)).map((one) => one.hotel);
}

/** A hotel as a line: its name, stars and resort, those known. */
export const hotelLine = (hotel: { name: string; stars: string | null; resort: string }): string =>
  [hotel.name, hotel.stars, hotel.resort].filter((part) => part !== null && part !== '').join(', ');
```

Создайте `apps/admin/src/search/hotel-list-field.tsx`:

```tsx
import {
  type PanelHotelListItem,
  SEARCH_PANEL_HOTEL_LIST_MAX,
  SEARCH_PANEL_HOTELS_MAX,
  SEARCH_PANEL_SUPPLIERS_MAX,
  type SearchPanelHotelAsk,
} from '@amin/contracts';
import {
  Badge,
  Button,
  Checkbox,
  Group,
  Loader,
  Pill,
  ScrollArea,
  Stack,
  Text,
  TextInput,
} from '@mantine/core';
import { useDebouncedValue } from '@mantine/hooks';
import { IconSearch } from '@tabler/icons-react';
import { type ReactNode, useId, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { filterHotels, HOTEL_LIST_STEP, hotelLine, indexHotels } from './hotel-list-model.js';
import { usePanelHotelList, usePanelHotelOptions } from './use-search.js';

/** The longest name of a hotel the form names (SearchPanelHotelAskSchema). */
const ASK_NAME_MAX = 200;
/** How long the words of the search rest before the list is narrowed by them, in ms. */
const WORDS_REST_MS = 250;

/** A hotel a row shows: of the list of the direction, or of the names alike (without a mark). */
type HotelChoice = Pick<PanelHotelListItem, 'key' | 'name' | 'stars' | 'resort' | 'at'> &
  Partial<Pick<PanelHotelListItem, 'agency'>>;

/** A row of the list: a box with the hotel's name, stars and resort, and the agency's mark. */
function HotelRow({
  hotel,
  checked,
  disabled,
  onToggle,
}: {
  hotel: HotelChoice;
  checked: boolean;
  disabled: boolean;
  onToggle: () => void;
}) {
  const { t } = useTranslation();
  const agency = hotel.agency ?? null;
  const place = [hotel.stars, hotel.resort]
    .filter((part) => part !== null && part !== '')
    .join(', ');
  return (
    <Checkbox
      size="xs"
      checked={checked}
      disabled={disabled}
      onChange={onToggle}
      aria-label={
        agency === null ? hotelLine(hotel) : `${hotelLine(hotel)}, ${t('search.panel.agency')}`
      }
      label={
        <>
          <Text span size="sm">
            {hotel.name}
          </Text>
          {place !== '' && (
            <Text span size="xs" c="dimmed" ml={6}>
              {place}
            </Text>
          )}
          {agency !== null && (
            <Badge
              component="span"
              size="xs"
              ml={6}
              radius="sm"
              variant="light"
              color={agency === 'last' ? 'gray' : 'violet'}
              style={{ textTransform: 'none' }}
            >
              {t('search.panel.agency')}
            </Badge>
          )}
        </>
      }
    />
  );
}

/**
 * «Отели» of the form (stage 10, part 50 — the owner, 2026-12-02: «должен быть весь список отелей
 * которые есть по данному направлению и плюс поиск»): once the city and the country are chosen,
 * every hotel of the direction with a box (the resorts chosen narrow it on the server), the
 * agency's first; the words of the search narrow it here, and when no name has them, the names
 * alike of the API's finder (`GET /api/search/hotels`) are offered. The rows come HOTEL_LIST_STEP at
 * a time. The hotels chosen are shown apart, kept while the words and the resorts change,
 * SEARCH_PANEL_HOTELS_MAX at most; the form mounts the field anew for another city or country, the
 * words of its search going with the hotels chosen.
 */
export function HotelListField({
  departure,
  country,
  resorts,
  value,
  onChange,
}: {
  departure: string | null;
  country: string | null;
  resorts: readonly string[];
  value: SearchPanelHotelAsk[];
  onChange: (hotels: SearchPanelHotelAsk[]) => void;
}) {
  const { t } = useTranslation();
  const titleId = useId();
  const [words, setWords] = useState('');
  const [debounced] = useDebouncedValue(words, WORDS_REST_MS);
  const list = usePanelHotelList(departure, country, resorts);
  const indexed = useMemo(() => indexHotels(list.data?.hotels ?? []), [list.data]);
  const found = useMemo(() => filterHotels(indexed, debounced), [indexed, debounced]);
  // The names alike of the API's finder: asked only when no name of the list has the words.
  const alike = usePanelHotelOptions(country, debounced, indexed.length > 0 && found.length === 0);
  const alikeHotels = alike.isPlaceholderData || alike.isError ? [] : (alike.data?.hotels ?? []);
  // «Показать ещё» counts for one list and one search: another starts from the first rows again.
  const shownFor = `${list.dataUpdatedAt}|${debounced}`;
  const [more, setMore] = useState({ for: shownFor, count: HOTEL_LIST_STEP });
  const count = more.for === shownFor ? more.count : HOTEL_LIST_STEP;
  const ready = departure !== null && country !== null;
  const chosen = new Set(value.map((hotel) => hotel.key));
  const full = value.length >= SEARCH_PANEL_HOTELS_MAX;

  const remove = (key: string) => onChange(value.filter((hotel) => hotel.key !== key));
  const toggle = (hotel: HotelChoice) => {
    if (chosen.has(hotel.key)) remove(hotel.key);
    else if (!full) {
      onChange([
        ...value,
        {
          key: hotel.key,
          name: hotel.name.slice(0, ASK_NAME_MAX),
          at: hotel.at.slice(0, SEARCH_PANEL_SUPPLIERS_MAX),
        },
      ]);
    }
  };
  const row = (hotel: HotelChoice) => (
    <HotelRow
      key={hotel.key}
      hotel={hotel}
      checked={chosen.has(hotel.key)}
      disabled={full && !chosen.has(hotel.key)}
      onToggle={() => toggle(hotel)}
    />
  );
  const loading = (text: string) => (
    <Group gap="xs">
      <Loader size="xs" />
      <Text size="sm" c="dimmed">
        {text}
      </Text>
    </Group>
  );

  let rows: ReactNode;
  if (!ready) {
    rows = (
      <Text size="sm" c="dimmed">
        {t('search.form.hotelsPick')}
      </Text>
    );
  } else if (list.isPending) {
    rows = loading(t('search.form.hotelsLoading'));
  } else if (list.isError) {
    rows = (
      <Group gap="xs">
        <Text size="sm" c="red">
          {t('search.form.hotelsFailed')}
        </Text>
        <Button variant="default" size="compact-xs" onClick={() => void list.refetch()}>
          {t('errors.retry')}
        </Button>
      </Group>
    );
  } else if (indexed.length === 0) {
    rows = (
      <Text size="sm" c="dimmed">
        {t(resorts.length === 0 ? 'search.form.hotelsEmpty' : 'search.form.hotelsEmptyResorts')}
      </Text>
    );
  } else if (found.length > 0) {
    rows = (
      <Stack gap={4}>
        {found.slice(0, count).map(row)}
        {found.length > count && (
          <Button
            variant="subtle"
            size="compact-xs"
            onClick={() => setMore({ for: shownFor, count: count + HOTEL_LIST_STEP })}
          >
            {t('search.form.hotelsMore', { left: found.length - count })}
          </Button>
        )}
      </Stack>
    );
  } else if (alike.isFetching) {
    rows = loading(t('app.loading'));
  } else if (alikeHotels.length > 0) {
    rows = (
      <Stack gap={4}>
        <Text size="xs" c="dimmed">
          {t('search.form.hotelsAlike')}
        </Text>
        {alikeHotels.map(row)}
      </Stack>
    );
  } else {
    rows = (
      <Text size="sm" c="dimmed">
        {t('search.form.hotelsNone')}
      </Text>
    );
  }

  return (
    <Stack gap={6} role="group" aria-labelledby={titleId}>
      <Group justify="space-between" gap="xs" wrap="nowrap">
        <Text id={titleId} size="sm" fw={500}>
          {t('search.form.hotels')}
        </Text>
        <Group gap="xs" wrap="nowrap">
          <Text size="xs" c="dimmed">
            {value.length === 0
              ? t('search.form.hotelsAny')
              : t('search.form.hotelsChosen', {
                  chosen: value.length,
                  max: SEARCH_PANEL_HOTELS_MAX,
                })}
          </Text>
          {value.length > 0 && (
            <Button variant="subtle" size="compact-xs" onClick={() => onChange([])}>
              {t('search.form.hotelsClear')}
            </Button>
          )}
        </Group>
      </Group>
      {value.length > 0 && (
        <Group gap={4} wrap="wrap" role="list" aria-label={t('search.form.hotelsChosenList')}>
          {value.map((hotel) => (
            <Pill
              key={hotel.key}
              role="listitem"
              withRemoveButton
              onRemove={() => remove(hotel.key)}
              removeButtonProps={{
                tabIndex: 0,
                'aria-hidden': false,
                'aria-label': t('search.form.hotelsRemove', { name: hotel.name }),
              }}
            >
              {hotel.name}
            </Pill>
          ))}
        </Group>
      )}
      {full && (
        <Text size="xs" c="orange">
          {t('search.form.hotelsLimit', { max: SEARCH_PANEL_HOTELS_MAX })}
        </Text>
      )}
      <TextInput
        size="xs"
        aria-label={t('search.form.hotelsSearch')}
        placeholder={t('search.form.hotelsSearch')}
        leftSection={<IconSearch size={14} aria-hidden />}
        value={words}
        onChange={(event) => setWords(event.currentTarget.value)}
        disabled={!ready}
      />
      {ready && list.isSuccess && indexed.length > 0 && (
        <Text size="xs" c="dimmed">
          {debounced.trim() === ''
            ? t('search.form.hotelsTotal', { total: indexed.length })
            : t('search.form.hotelsFound', { found: found.length, total: indexed.length })}
        </Text>
      )}
      {list.data?.truncated === true && (
        <Text size="xs" c="orange">
          {t('search.form.hotelsTruncated', { max: SEARCH_PANEL_HOTEL_LIST_MAX })}
        </Text>
      )}
      <ScrollArea.Autosize mah={260} type="auto" offsetScrollbars>
        {rows}
      </ScrollArea.Autosize>
    </Stack>
  );
}
```

#### Правка `apps/admin/src/api/search.ts`

Было:

```ts
  type PanelChargesResponse,
  PanelChargesResponseSchema,
```

Стало:

```ts
  type PanelChargesResponse,
  PanelChargesResponseSchema,
  type PanelHotelListQuery,
  type PanelHotelListResponse,
  PanelHotelListResponseSchema,
```

#### Правка `apps/admin/src/api/search.ts`

Было:

```ts
/** The hotels of a country the form may name, by words of the name. */
```

Стало:

```ts
/** Every hotel of the direction for the list of the form (stage 10, part 50). */
export function getPanelHotelList(
  query: PanelHotelListQuery,
  signal?: AbortSignal,
): Promise<PanelHotelListResponse> {
  const params = new URLSearchParams({ departure: query.departure, country: query.country });
  for (const resort of query.resorts ?? []) params.append('resorts', resort);
  return apiRequest(`/search/hotel-list?${params.toString()}`, {
    schema: PanelHotelListResponseSchema,
    signal,
  });
}

/** The hotels of a country the form may name, by words of the name. */
```

#### Правка `apps/admin/src/search/use-search.ts`

Было:

```ts
  getPanelCharges,
  getPanelHotelOptions,
```

Стало:

```ts
  getPanelCharges,
  getPanelHotelList,
  getPanelHotelOptions,
```

#### Правка `apps/admin/src/search/use-search.ts`

Было:

```ts
/** The server keeps the lists a minute; the panel does not ask again sooner. */
const OPTIONS_STALE_MS = 60_000;
```

Стало:

```ts
/** The server keeps the lists a minute; the panel does not ask again sooner. */
const OPTIONS_STALE_MS = 60_000;
/** The list of hotels of a direction is kept ten minutes within the page (the server — five). */
const HOTEL_LIST_STALE_MS = 10 * 60_000;
```

#### Правка `apps/admin/src/search/use-search.ts`

Было:

```ts
/** The hotels of the country the form may name, by three letters of the name at least. */
export function usePanelHotelOptions(country: string | null, words: string) {
  const trimmed = words.trim();
  return useQuery({
    queryKey: ['search', 'hotel-options', country, trimmed.toLowerCase()],
    queryFn: ({ signal }) => getPanelHotelOptions(country!, trimmed, signal),
    enabled: country !== null && trimmed.length >= 3,
```

Стало:

```ts
/**
 * Every hotel of the direction for the list of the form (stage 10, part 50), of the resorts chosen
 * when there are: kept while the form is worked with — the catalog changes once a day.
 */
export function usePanelHotelList(
  departure: string | null,
  country: string | null,
  resorts: readonly string[],
) {
  const chosen = [...resorts].sort();
  return useQuery({
    queryKey: ['search', 'hotel-list', departure, country, chosen],
    queryFn: ({ signal }) =>
      getPanelHotelList(
        {
          departure: departure!,
          country: country!,
          ...(chosen.length === 0 ? {} : { resorts: chosen }),
        },
        signal,
      ),
    enabled: departure !== null && country !== null,
    staleTime: HOTEL_LIST_STALE_MS,
    gcTime: HOTEL_LIST_STALE_MS,
    retry: false,
  });
}

/**
 * The hotels of the country by three letters of the name at least: the names alike the list of the
 * form offers when none of its own has the words (stage 10, part 50); `enabled` — when they are.
 */
export function usePanelHotelOptions(country: string | null, words: string, enabled = true) {
  const trimmed = words.trim();
  return useQuery({
    queryKey: ['search', 'hotel-options', country, trimmed.toLowerCase()],
    queryFn: ({ signal }) => getPanelHotelOptions(country!, trimmed, signal),
    enabled: enabled && country !== null && trimmed.length >= 3,
```

#### Правка `apps/admin/src/search/search-form.tsx`

Было:

```ts
  MEAL_CLASSES,
  type MealClass,
  type PanelHotelOption,
  SEARCH_MAX_ADULTS,
  SEARCH_MAX_CHILD_AGE,
  SEARCH_MAX_CHILDREN,
  SEARCH_MAX_RESORTS,
  SEARCH_PANEL_HOTELS_MAX,
  type SearchPanelHotelAsk,
  type SearchPanelRequestInput,
```

Стало:

```ts
  MEAL_CLASSES,
  type MealClass,
  SEARCH_MAX_ADULTS,
  SEARCH_MAX_CHILD_AGE,
  SEARCH_MAX_CHILDREN,
  SEARCH_MAX_RESORTS,
  type SearchPanelRequestInput,
```

#### Правка `apps/admin/src/search/search-form.tsx`

Было:

```ts
import { useDebouncedValue } from '@mantine/hooks';
import { IconSearch } from '@tabler/icons-react';
import { type FormEvent, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { errorMessage } from '../api/error-message.js';
import type { PanelFilters } from './panel-model.js';
```

Стало:

```ts
import { IconSearch } from '@tabler/icons-react';
import { type FormEvent, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { errorMessage } from '../api/error-message.js';
import { HotelListField } from './hotel-list-field.js';
import type { PanelFilters } from './panel-model.js';
```

#### Правка `apps/admin/src/search/search-form.tsx`

Было:

```ts
import { useBudgetCurrencies, usePanelHotelOptions, useSearchOptions } from './use-search.js';
```

Стало:

```ts
import { useBudgetCurrencies, useSearchOptions } from './use-search.js';
```

#### Правка `apps/admin/src/search/search-form.tsx`

Было:

```ts
/**
 * «Отели» of the form (stage 10, part 45): the hotels of the country by words of their name, a few
 * at a time, chosen several; the server's list is the one shown, as it found it.
 */
function HotelsField({
  country,
  value,
  onChange,
}: {
  country: string | null;
  value: SearchPanelHotelAsk[];
  onChange: (hotels: SearchPanelHotelAsk[]) => void;
}) {
  const { t } = useTranslation();
  const [words, setWords] = useState('');
  const [debounced] = useDebouncedValue(words, 300);
  const found = usePanelHotelOptions(country, debounced);
  const options: PanelHotelOption[] = useMemo(() => found.data?.hotels ?? [], [found.data]);
  const known = useMemo(() => {
    const all = new Map<string, SearchPanelHotelAsk>();
    for (const hotel of value) all.set(hotel.key, hotel);
    for (const hotel of options)
      all.set(hotel.key, { key: hotel.key, name: hotel.name, at: hotel.at });
    return all;
  }, [value, options]);
  const labelOf = (hotel: PanelHotelOption) =>
    [hotel.name, hotel.stars, hotel.resort]
      .filter((part) => part !== null && part !== '')
      .join(', ');
  const data = [
    ...value.map((hotel) => ({ value: hotel.key, label: hotel.name })),
    ...options
      .filter((hotel) => !value.some((chosen) => chosen.key === hotel.key))
      .map((hotel) => ({ value: hotel.key, label: labelOf(hotel) })),
  ];
  const nothing =
    debounced.trim().length < 3
      ? t('search.form.hotelsHint')
      : found.isError
        ? t('search.form.hotelsFailed')
        : found.isFetching
          ? t('app.loading')
          : t('search.form.hotelsNone');
  return (
    <MultiSelect
      label={t('search.form.hotels')}
      placeholder={value.length === 0 ? t('search.form.hotelsAny') : undefined}
      data={data}
      value={value.map((hotel) => hotel.key)}
      onChange={(keys) =>
        onChange(
          keys.flatMap((key) => {
            const hotel = known.get(key);
            return hotel === undefined ? [] : [hotel];
          }),
        )
      }
      searchable
      searchValue={words}
      onSearchChange={setWords}
      // The server has found them by the words: nothing more is filtered here.
      filter={({ options: all }) => all}
      nothingFoundMessage={nothing}
      maxValues={SEARCH_PANEL_HOTELS_MAX}
      disabled={country === null}
      clearable
    />
  );
}

/** `0` to `n` as the options of a native select. */
```

Стало:

```ts
/** `0` to `n` as the options of a native select. */
```

#### Правка `apps/admin/src/search/search-form.tsx`

Было:

```ts
          <HotelsField
            country={values.country}
            value={values.hotels}
            onChange={(hotels) => set({ hotels })}
          />
```

Стало:

```ts
          <HotelListField
            // Another city or country: a new list, the words of its search gone with the hotels.
            key={`${values.departure ?? ''}|${values.country ?? ''}`}
            departure={values.departure}
            country={values.country}
            resorts={values.resorts}
            value={values.hotels}
            onChange={(hotels) => set({ hotels })}
          />
```

#### Правка `apps/admin/src/i18n/ru.ts`

Было:

```ts
      hotels: 'Отели',
      hotelsAny: 'Любой отель',
      hotelsHint: 'Название отеля, от трёх букв',
      hotelsNone: 'Таких отелей в этой стране нет',
      hotelsFailed: 'Отели не загрузились',
```

Стало:

```ts
      hotels: 'Отели',
      // The list of hotels of the direction and its search (stage 10, part 50).
      hotelsAny: 'не выбраны — ищем по всем',
      hotelsChosen: 'выбрано {{chosen}} из {{max}}',
      hotelsChosenList: 'Выбранные отели',
      hotelsClear: 'Снять все',
      hotelsRemove: 'Убрать «{{name}}»',
      hotelsLimit:
        'Выбрано {{max}} отелей — это предел поиска. Снимите один, чтобы выбрать другой.',
      hotelsSearch: 'Поиск отеля по названию',
      hotelsPick: 'Выберите город вылета и страну — здесь появятся отели направления.',
      hotelsLoading: 'Загружаем отели направления…',
      hotelsFailed: 'Отели не загрузились.',
      hotelsEmpty: 'В каталогах поставщиков у этого направления нет отелей.',
      hotelsEmptyResorts: 'У выбранных курортов в каталогах поставщиков нет отелей.',
      hotelsTotal: 'Отелей: {{total}}',
      hotelsFound: 'Найдено {{found}} из {{total}}',
      hotelsNone: 'Нет отелей с таким названием.',
      hotelsAlike: 'Точно таких названий нет. Похожие в этой стране:',
      hotelsMore: 'Показать ещё (осталось {{left}})',
      hotelsTruncated:
        'Показаны первые {{max}} отелей направления: выберите курорт или ищите по названию.',
```

Применение: `node "$T/apply-step.mjs" $P 3 3 .`, `node "$T/apply-edits.mjs" $P 3 . 3`.

- [ ] **Step 4: Типы, линтер, тесты**

```bash
pnpm --filter @amin/admin exec tsc --noEmit -p tsconfig.json && echo types-ok
F=(apps/admin/src/search/hotel-list-model.ts apps/admin/src/search/hotel-list-model.spec.ts apps/admin/src/search/hotel-list-field.tsx apps/admin/src/api/search.ts apps/admin/src/search/use-search.ts apps/admin/src/search/search-form.tsx apps/admin/src/i18n/ru.ts apps/admin/src/pages/search-page.spec.tsx)
pnpm exec eslint "${F[@]}" && echo eslint-ok
pnpm exec prettier --check "${F[@]}"
pnpm exec vitest run apps/admin/src/search apps/admin/src/pages/search-page.spec.tsx apps/admin/src/pages/search-budget.spec.tsx apps/admin/src/pages/offer-card.spec.tsx 2>&1 | grep -E "Test Files|Tests |FAIL" | head -8
```

Expected: `types-ok`, `eslint-ok`, prettier чисто, все тесты проходят.

- [ ] **Step 5: Коммит**

```bash
git add apps/admin/src/search/hotel-list-model.ts apps/admin/src/search/hotel-list-model.spec.ts apps/admin/src/search/hotel-list-field.tsx apps/admin/src/api/search.ts apps/admin/src/search/use-search.ts apps/admin/src/search/search-form.tsx apps/admin/src/i18n/ru.ts apps/admin/src/pages/search-page.spec.tsx
git commit -m "feat(admin): «Отели» of the search form - every hotel of the direction with boxes, the agency's first, a search by the name over it, the chosen apart with «Снять все» and the limit, a hundred rows at a time

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 4: Карта этапа, полный `pnpm check`, `pnpm build`, `e2e-smoke`

**Files:**
- Modify: `docs/superpowers/plans/2026-11-17-stage-10/README.md` (строка части 50, «Итоги частей», «Переносы»)

- [ ] **Step 1: Карта этапа** — строка таблицы «Части» после части 48, абзац «Часть 50» перед «Переносами», строки «Переносов» (текст — в самой карте).

- [ ] **Step 2: Полный прогон**

```bash
pnpm check
pnpm build
bash scripts/e2e-smoke.sh
```

Expected: все проходят (известный нестабильный `samo-prices.spec › a large answer` — как есть).

- [ ] **Step 3: Коммит документов**

```bash
git add docs/superpowers/plans/2026-11-17-stage-10/50-search-form-hotels-list.md docs/superpowers/plans/2026-11-17-stage-10/README.md
git commit -m "docs: the plan of part 50 (every hotel of the direction in the search form and a search over it; the real outputs) and its line in the map of stage 10

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

## Координатору: что проверить на сервере (после выкладки)

1. `https://23-88-122-57.sslip.io/search`: Бишкек — Турция — список отелей появляется без ввода; время ответа `GET /api/search/hotel-list` (вкладка «Сеть» или журнал web, первый запрос и повторный из кэша) и его размер со сжатием; число отелей Турции и Вьетнама («Отелей: N»), нет ли `truncated`.
2. Курорт «Кемер» — только отели Кемера; «Ttc Lotus» у Вьетнама — одной строкой у двух поставщиков (если пара есть в `hotel_matches`); отели турфирмы первыми с меткой.
3. Поиск: «риксос», «rixos», «виндхам»; опечатка («lotsu») — «похожие».
4. Выбрать два отеля и «Найти туры» — в журнале web `search done` с `hotel` как раньше (часть 45), карточки — только этих отелей.

## Выводы применения

Применено один раз к `stage-10-part-50` от `main` `d68d7389`: задача 1 — `2c100776`, задача 2 — `dbd7a81c`, задача 3 — `8348bd98`, задача 4 — коммит документов. После каждой задачи — типы, eslint и prettier изменённых файлов, затронутые тесты по файлам. Совпадение кода с планом: `check-files.mjs` — 9 файлов, 0 расхождений; текст каждого «Стало» (29 правок) найден в файлах ветки.

- Задача 1. Тест падал (модуля нет); после кода — `hotel-names.spec`, `search-plan.spec`, `search-names.spec` — 3 файла, 54 теста; `hotel-finder.int-spec` (поиск отеля бота) — 9 из 9, без изменений.
- Задача 2. Падали 7 из 7 контрактных и весь файл с базой; после кода — `search-panel.spec` (контракты) 7, `search-hotel-list.int-spec` 12, `search-options.int-spec` 12, `search-panel.int-spec` 14 — все проходят с первого прогона. Типы, eslint, prettier чисты сразу.
- Задача 3. До кода: `search-page.spec.tsx` — 10 failed | 31 passed (41), модельного модуля нет. После кода — 7 файлов админки (`src/search/*`, `search-page`, `search-budget`, `offer-card`) — 101 тест. Prettier переносил четыре длинные строки в `search-page.spec.tsx` (`listed`, ожидание тела запроса, два `Array.from`) — код отформатирован, текст плана исправлен так же (запись совпадает с кодом).
- Команды проверки задач 2–3 в плане сначала были через `$F` (zsh не делит строку на слова) — заменены массивом `F=(…)`/`"${F[@]}"` до применения этих задач.
- Полный `pnpm check` (один раз): типы, ESLint, Prettier чисты; `Test Files 634 passed (634)`, `Tests 6454 passed (6454)`; сборка внутри — `check-no-eval: 50 chunks load without new Function()`, код 0. `pnpm build` отдельно — код 0. `bash scripts/e2e-smoke.sh` — `migrate: "applied":90`, `e2e exit: 0 4 passed`.
