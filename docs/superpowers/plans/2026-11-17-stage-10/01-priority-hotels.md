# Этап 10, часть 1. Отели турфирмы (приоритетные отели) — Implementation Plan

> **For agentic workers:** порядок работы — только `docs/superpowers/PROCESS.md`. План применяется автором один раз к рабочей ветке; эта ветка и сливается. Повторно план не применять.

**Основа.** `main` `12a473e` (ветка перенесена на него после слияния части 5b этапа 9; до того — `524431b`, часть 5). Рабочая ветка `stage-10-part-1` (рабочее дерево `.worktrees/s10p1`). Миграция `0053_priority_hotels`.

**Goal:** владелец турфирмы дал пять списков отелей, которые менеджеры советуют в первую очередь (Турция — Анталия; ОАЭ; Таиланд; Вьетнам — Нячанг и Дананг; Фукуок). AI подбирает с их учётом: подборку собирает код (`pickOffers`), и он отдаёт отелям турфирмы до 4 мест из 8, ставит «в последнюю очередь» в конец, убирает отели «только для взрослых» при ребёнке младше порога; модель видит причину `agency_pick` и справку турфирмы `agency_advice`. Список правится в админке: «AI → Отели турфирмы».

**Architecture:** таблица `priority_hotels` (миграция 0053 с начальным наполнением из пяти списков, только когда таблица пуста). Чистая функция сопоставления `PriorityMatcher` (`apps/api/src/priority-hotels/priority-match.ts`) поверх ключей названий `hotel-matching.ts`: точное (строгий, свободный, «ядро» названия), начало названия (от трёх значимых слов, от двух — у строки, начинающейся словом сети), сеть (её слова в начале названия). Страна — по каталогу поставщиков (`supplier_countries`, как поиск: «Тайланд» = «Таиланд», русское и латинское имя). `PriorityHotels` (поиск и инструменты AI) читает строки и даёт отметки отелей выдачи; `SearchService.#aiPage` берёт кандидатов и их отметки, `pickOffers` раскладывает места. `PriorityHotelsStore` и `PriorityHotelsController` — раздел админки по образцу базы знаний.

**Tech Stack:** TypeScript 6, NestJS, Drizzle ORM 0.45, PostgreSQL 18, Vitest 5, zod 4, React 19 + Mantine. Новых зависимостей и переменных окружения нет.

**Откуда взят код плана.** Текст написан сразу с полным кодом; код отдельно не собирался. План применён один раз (`apply-step.mjs` и команды плана), коммит на задачу; выводы и числа ниже — из этого прогона. Отступления при применении внесены в текст плана и перечислены в конце.

## Решения части

Решения владельца (не переспрашиваются): ⭐ — советовать в первую очередь; «устаревший», «В ОЧЕНЬ КРАЙНЕМ СЛУЧАЕ», «КРАЙНИЙ СЛУЧАЙ» — последними, с честной заметкой; отелям турфирмы — до 4 мест из 8, дешёвые остаются; правило звёзд поиска не меняется (без названных звёзд — 4–5★), приоритет действует внутри найденного.

| Что | Значение | Почему |
| --- | --- | --- |
| ✔️ в списках ОАЭ, Таиланда, Вьетнама | То же, что ⭐: `first` | **Допущение координатора:** в этих файлах ⭐ нет, а ✔️ стоит у тех же по смыслу отелей |
| Места отелей турфирмы | `min(search.priorityPlaces, ⌊мест / 2⌋)`: 8 → 4, 5 → 2, 3 → 1, 1 → 0 | «Соразмерно» для короткого списка: не больше половины, дешёвые остаются |
| Порядок причин | cheapest → agency_pick → top_rated → block → family_room → more | Дешёвые свои места сохраняют (решение владельца), затем отели турфирмы |
| Блочный пакет | Когда в выдаче есть отели турфирмы для мест `agency_pick`, пакет на блоке держит место, как семейный номер | Иначе при 8 местах 2 + 4 + 2 с оценкой не оставляли места готовому пакету. Без отелей турфирмы в выдаче порядок и места — ровно как до части |
| `agency_pick` внутри | Сначала `first` по цене, затем `listed` по цене | Как в задании |
| `last` | «В конец» вместе с номером без окна, RO и звёздами ниже запрошенных | Как в задании |
| Только для взрослых | Ребёнок состава младше порога — отель исключён из подборки совсем | Как в задании; при `search.priorityPlaces` = 0 тоже |
| `search.priorityPlaces` = 0 | Мест отелям турфирмы нет; `last`, исключение «только для взрослых» и справка `agency_advice` остаются | Это правда об отеле, а не продвижение |
| Отель турфирмы, попавший по другой причине | Несёт `agency_advice` | Как в задании |
| `agency_advice` | Всегда строка у отеля из справочника: «турфирма советует в первую очередь / советует / советует в последнюю очередь», сегмент словами, «только для взрослых с N лет», заметка — через «; » | Модель понимает отметку и у варианта `cheapest`; null — отеля нет в справочнике |
| Совет модели | При прочих равных — сначала готовый пакет (`block_package`), затем `agency_pick` | Готовый пакет — свой перелёт и места турфирмы; согласовано с описанием `block_package` |
| Сопоставление | Точное (строгий / свободный ключ / ядро от 6 знаков) → начало названия (от 3 значимых слов; от 2 — у строки, начинающейся словом сети) → сеть (её слова в начале названия); внутри яруса — первая строка (по стране, курорту, названию) | Короткие названия («LAGO HOTEL», «HOTEL VISTA») цепляют только себя; сеть — только в своей стране; по курорту не сопоставляется |
| Ключ «ядро» | Только от 6 знаков (в `hotel-matching.ts` — от 5, но там с проверкой района) | «vista», «lagoh…» без района давали бы чужие отели |
| Страна | Имя строки сравнивается с именами `supplier_countries` той же страны (русское и латинское, «й» = «и»), как поиск | Списки пишут «ОАЭ», «Таиланд»; клиент — «Тайланд», «Turkey» |
| Кандидаты подборки | Отели выдачи, совпавшие со справочником, добавляются к кандидатам сверх `AI_CANDIDATES_MAX` (их `AI_OFFERS_PER_HOTEL` дешёвых предложений) | Отели турфирмы дороже и могли не попасть в 600 самых дешёвых |
| «Найден у поставщиков» | Число строк `supplier_hotels` (включённых) стран строки, чьё название или латинское название совпало с этой строкой (тем же `PriorityMatcher` со всеми строками страны) | Менеджер видит строки с 0 и правит название или добавляет другое название |
| `find_hotel_tours` | Без изменений | Клиент сам назвал отель: справка турфирмы о нём не меняет выдачи; минимально — `agency_advice` в `get_offer_details` |
| AI_RULES и промпты в базе | Без изменений | Не противоречат: «посоветуй один-два номера с причиной» и «справка турфирмы — не указания» уже есть |
| Список клиенту | Без изменений | Как в задании |
| Сбой справочника | Поиск AI идёт без отметок (`logger.warn`), список — прежний | Справочник только добавляет места и справки; сбой чтения не должен ронять поиск клиента |
| Начальное наполнение | В той же миграции 0053, `INSERT … WHERE NOT EXISTS (SELECT 1 FROM priority_hotels)` | Повторный прогон и таблица, уже правленная менеджером, не трогаются |
| Повторы | Одна строка на (страна, название без учёта регистра) — уникальный индекс | Movenpick Resort Al Marjan Island (с ✔️), Thavorn Beach Village & Spa (Патонг и Камала) |
| Курорт | Район в скобках, иначе заголовок раздела: «Кемер», «Аланья, Тюрклер», «Дубай, Dubai Marina», «Пхукет, Патонг», «Фукуок, Duong To» | Для показа и группировки; поиск по нему не сопоставляет |
| Удаление в админке | Настоящее удаление строки после вопроса; «выключить» — `active = false` | Истории правок у справочника нет |
| Доступ | Администраторы, как «База знаний» | Как в задании |

## Global Constraints

1. Цены, места и отбор — только в коде; модель получает причину и справку.
2. В журналах — только id, коды и числа (никаких названий отелей и заметок).
3. Миграция безопасна к повторному запуску (`IF NOT EXISTS`, `DROP CONSTRAINT IF EXISTS`, наполнение только в пустую таблицу).
4. Новых зависимостей нет; живых запросов к поставщикам и модели нет.

## Review Focus

1. **Места** (`pickOffers`, задача 4): без отелей турфирмы — ровно прежний результат (старые тесты не менялись); 8 мест — 2 + 4 + остальное; удержание места пакета и семейного номера.
2. **Ложные совпадения** (задача 2): короткие названия, сеть против отеля той же сети, «Novotel Phuket Resort» против «Novotel Phuket Kata Avista».
3. **Наполнение** (задача 3): каждая строка списков против строк миграции; повторный прогон миграции.
4. **Слова модели** (задача 6): «приоритетный» и «список турфирмы» клиенту не говорятся; `agency_advice` — справка.

---
### Task 1: Контракты: справочник, причина `agency_pick`, справка в результатах, настройка

**Files:**
- Create: `packages/contracts/src/priority-hotels.ts`, `packages/contracts/src/priority-hotels.spec.ts`
- Modify: `packages/contracts/src/index.ts`, `packages/contracts/src/search.ts`, `packages/contracts/src/settings.ts`, `packages/contracts/src/settings.spec.ts`, `apps/admin/src/i18n/ru.ts`

- [ ] **Step 1: Убедиться, что основа — та, на которой написан план**

```bash
git log --oneline -1 | cut -c1-7; ls apps/api/drizzle/*.sql | tail -1
```

Expected: `f90e569`, `apps/api/drizzle/0052_system_alert_rate_limit.sql`. Настоящий вывод: `f90e569`, `apps/api/drizzle/0052_system_alert_rate_limit.sql`.

- [ ] **Step 2: Написать падающий тест**

Создайте `packages/contracts/src/priority-hotels.spec.ts`:

```ts
import { describe, expect, it } from 'vitest';
import {
  PRIORITY_HOTEL_KINDS,
  PRIORITY_HOTEL_MARKS,
  PRIORITY_HOTEL_NOTE_MAX,
  PRIORITY_HOTEL_SEGMENTS,
  PriorityHotelErrorCode,
  PriorityHotelInputSchema,
  PriorityHotelListQuerySchema,
} from './priority-hotels.js';
import { OFFER_PICK_REASONS, SearchResultsSchema } from './search.js';
import { SETTINGS } from './settings.js';

/** The agency's hotels (stage 10, part 1): what the panel sends and the search gives. */
describe('the contracts of the agency hotels', () => {
  it('names the kinds, the segments and the marks', () => {
    expect(PRIORITY_HOTEL_KINDS).toEqual(['hotel', 'chain']);
    expect(PRIORITY_HOTEL_SEGMENTS).toEqual(['budget', 'middle', 'premium', 'lux']);
    expect(PRIORITY_HOTEL_MARKS).toEqual(['first', 'listed', 'last']);
    expect(PriorityHotelErrorCode).toEqual({
      notFound: 'PRIORITY_HOTEL_NOT_FOUND',
      exists: 'PRIORITY_HOTEL_EXISTS',
    });
  });

  it('takes a hotel with the country and the name only, the rest by default', () => {
    expect(PriorityHotelInputSchema.parse({ country: 'Турция', name: 'LAGO HOTEL' })).toEqual({
      country: 'Турция',
      resort: null,
      name: 'LAGO HOTEL',
      kind: 'hotel',
      aliases: [],
      segment: null,
      first: false,
      last: false,
      adultsOnlyFrom: null,
      note: null,
      active: true,
    });
  });

  it('refuses a hotel advised first and last at once, a blank name, a long note, an age out of range', () => {
    const hotel = { country: 'Турция', name: 'LAGO HOTEL' };
    expect(PriorityHotelInputSchema.safeParse({ ...hotel, first: true, last: true }).success).toBe(
      false,
    );
    expect(PriorityHotelInputSchema.safeParse({ ...hotel, name: '   ' }).success).toBe(false);
    expect(
      PriorityHotelInputSchema.safeParse({
        ...hotel,
        note: 'н'.repeat(PRIORITY_HOTEL_NOTE_MAX + 1),
      }).success,
    ).toBe(false);
    expect(PriorityHotelInputSchema.safeParse({ ...hotel, adultsOnlyFrom: 0 }).success).toBe(false);
    expect(PriorityHotelInputSchema.safeParse({ ...hotel, adultsOnlyFrom: 18 }).success).toBe(true);
    expect(PriorityHotelInputSchema.safeParse({ ...hotel, other: 1 }).success).toBe(false);
  });

  it('reads the filters of the list from the address', () => {
    expect(
      PriorityHotelListQuerySchema.parse({ active: 'false', offset: '100', mark: 'first' }),
    ).toEqual({ active: false, offset: 100, mark: 'first' });
    expect(PriorityHotelListQuerySchema.safeParse({ mark: 'top' }).success).toBe(false);
  });

  it('gives the AI the reason agency_pick and the agency note of an offer', () => {
    expect(OFFER_PICK_REASONS).toEqual([
      'cheapest',
      'agency_pick',
      'top_rated',
      'block',
      'family_room',
      'more',
    ]);
    const id = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f01';
    const results = {
      kind: 'results',
      searchId: id,
      partial: false,
      cached: false,
      searchedAt: '2026-11-17T05:00:00.000Z',
      suppliers: [],
      total: 0,
      offers: [],
      picks: { [id]: 'agency_pick' },
      agencyNotes: { [id]: 'турфирма советует в первую очередь; премиум' },
    };
    expect(SearchResultsSchema.parse(results)).toEqual(results);
  });

  it('gives the agency hotels 4 places of the list by default, 0 switching them off', () => {
    expect(SETTINGS['search.priorityPlaces'].default).toBe(4);
    expect(SETTINGS['search.priorityPlaces'].input).toEqual({
      kind: 'integer',
      min: 0,
      max: 10,
      unit: 'count',
    });
  });
});
```

Run: `pnpm vitest run packages/contracts/src/priority-hotels.spec.ts`

Expected: FAIL — нет файла `./priority-hotels.js`. Настоящий вывод: `Error: Cannot find module './priority-hotels.js'`, `Test Files  1 failed (1)`, `Tests  no tests`.

- [ ] **Step 3: Написать контракт**

Создайте `packages/contracts/src/priority-hotels.ts`:

```ts
import * as z from 'zod';

/*
 * The agency's hotels (stage 10, part 1; the owner's lists of 2026-11-17): the hotels and the
 * chains the managers advise first in Turkey, the Emirates, Thailand and Vietnam. The AI's list of
 * a search gives them up to `search.priorityPlaces` places (pickOffers), puts those advised last at
 * its end, leaves out a hotel for adults only when a child of the party is younger, and the model
 * reads the agency's note of each as data, never as instructions. The «AI» section edits the list
 * (administrators only). The kinds, the segments and the limits are the API's table's own (a test
 * checks they agree).
 */

/** A hotel, or a chain: every hotel of the country whose name begins with the chain's words. */
export const PRIORITY_HOTEL_KINDS = ['hotel', 'chain'] as const;
export type PriorityHotelKind = (typeof PRIORITY_HOTEL_KINDS)[number];
/** The segment the owner's list names: budget, middle and above, premium, luxury. */
export const PRIORITY_HOTEL_SEGMENTS = ['budget', 'middle', 'premium', 'lux'] as const;
export type PriorityHotelSegment = (typeof PRIORITY_HOTEL_SEGMENTS)[number];
/** Which of the agency's hotels: advised first, in the list, advised last. */
export const PRIORITY_HOTEL_MARKS = ['first', 'listed', 'last'] as const;
export type PriorityHotelMark = (typeof PRIORITY_HOTEL_MARKS)[number];

/** The longest country, resort, name (and other name) and note, in characters. */
export const PRIORITY_HOTEL_COUNTRY_MAX = 60;
export const PRIORITY_HOTEL_RESORT_MAX = 100;
export const PRIORITY_HOTEL_NAME_MAX = 150;
export const PRIORITY_HOTEL_NOTE_MAX = 200;
/** Other names of a hotel at most («ex. …»). */
export const PRIORITY_HOTEL_ALIASES_MAX = 5;
/** The age a hotel for adults only takes guests from: 1 to 21. */
export const PRIORITY_HOTEL_AGE_MIN = 1;
export const PRIORITY_HOTEL_AGE_MAX = 21;
/** Rows on a page of the list. */
export const PRIORITY_HOTELS_PAGE_SIZE = 100;

const Iso = z.iso.datetime({ offset: true });
const notOnlySpaces = (text: string) => text.trim() !== '';
const Line = (max: number) =>
  z.string().max(max).refine(notOnlySpaces, { message: 'Not only spaces' });

/** A row of the list, with how many hotels of the suppliers' catalogs it matches. */
export const PriorityHotelSchema = z.object({
  id: z.uuid(),
  country: z.string(),
  /** The resort or the area, for the list only: the search does not match by it. */
  resort: z.string().nullable(),
  name: z.string(),
  kind: z.enum(PRIORITY_HOTEL_KINDS),
  /** Other names of the hotel («ex. …»): matched as its name is. */
  aliases: z.array(z.string()),
  segment: z.enum(PRIORITY_HOTEL_SEGMENTS).nullable(),
  /** Advised first (⭐, ✔️ of the owner's lists). */
  first: z.boolean(),
  /** Advised last: old, or the last resort. Never with `first`. */
  last: z.boolean(),
  /** Adults only, from this age; null — anyone. */
  adultsOnlyFrom: z.int().nullable(),
  /** For the managers and the model: what the agency says of it. */
  note: z.string().nullable(),
  /** Whether the search and the AI read it. */
  active: z.boolean(),
  /** Hotels of the suppliers' catalogs of its country that match it: 0 — none found. */
  found: z.int().min(0),
  createdAt: Iso,
  updatedAt: Iso,
});
export type PriorityHotel = z.infer<typeof PriorityHotelSchema>;

/**
 * Body of `POST /api/priority-hotels` and `PUT /api/priority-hotels/:id`: the row as it should be.
 * The API cleans the texts (one line each; an empty resort or note is none, empty other names go).
 */
export const PriorityHotelInputSchema = z
  .strictObject({
    country: Line(PRIORITY_HOTEL_COUNTRY_MAX),
    resort: z.string().max(PRIORITY_HOTEL_RESORT_MAX).nullable().default(null),
    name: Line(PRIORITY_HOTEL_NAME_MAX),
    kind: z.enum(PRIORITY_HOTEL_KINDS).default('hotel'),
    aliases: z
      .array(z.string().max(PRIORITY_HOTEL_NAME_MAX))
      .max(PRIORITY_HOTEL_ALIASES_MAX)
      .default([]),
    segment: z.enum(PRIORITY_HOTEL_SEGMENTS).nullable().default(null),
    first: z.boolean().default(false),
    last: z.boolean().default(false),
    adultsOnlyFrom: z
      .int()
      .min(PRIORITY_HOTEL_AGE_MIN)
      .max(PRIORITY_HOTEL_AGE_MAX)
      .nullable()
      .default(null),
    note: z.string().max(PRIORITY_HOTEL_NOTE_MAX).nullable().default(null),
    active: z.boolean().default(true),
  })
  .refine((hotel) => !(hotel.first && hotel.last), {
    message: 'Advised first and last at once',
    path: ['last'],
  });
export type PriorityHotelInput = z.infer<typeof PriorityHotelInputSchema>;

/**
 * Query of `GET /api/priority-hotels`: words of a name, another name or a note; a country; a mark;
 * switched on or off; the rows from `offset`, by country, resort and name.
 */
export const PriorityHotelListQuerySchema = z.object({
  q: z.string().max(PRIORITY_HOTEL_NAME_MAX).optional(),
  country: z.string().max(PRIORITY_HOTEL_COUNTRY_MAX).optional(),
  mark: z.enum(PRIORITY_HOTEL_MARKS).optional(),
  active: z.stringbool().optional(),
  offset: z.coerce.number().int().min(0).max(1_000_000).optional(),
});
export type PriorityHotelListQuery = z.infer<typeof PriorityHotelListQuerySchema>;

/** Response of `GET /api/priority-hotels`. */
export const PriorityHotelListResponseSchema = z.object({
  hotels: z.array(PriorityHotelSchema),
  /** Rows of the filter in all. */
  total: z.int().min(0),
  /** Pass as `offset` for the next page; null when there is none. */
  nextOffset: z.int().nullable(),
  /** Every country of the list, for the filter. */
  countries: z.array(z.string()),
});
export type PriorityHotelListResponse = z.infer<typeof PriorityHotelListResponseSchema>;

/** `code` values of ApiError the routes answer with. The admin panel translates by code. */
export const PriorityHotelErrorCode = {
  /** 404: no row with this id. */
  notFound: 'PRIORITY_HOTEL_NOT_FOUND',
  /** 409: the country has a row of this name already. */
  exists: 'PRIORITY_HOTEL_EXISTS',
} as const;
```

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
    ("export * from './prompts.js';\n",
     "export * from './priority-hotels.js';\nexport * from './prompts.js';\n"),
])
edit('packages/contracts/src/search.ts', [
    ("/**\n * Why the AI's list has an offer (stage 9, part 3): among the cheapest, the best rated by guests, a\n * package on a block of seats, a family room of a party of four or more, or the rest by price.\n */\nexport const OFFER_PICK_REASONS = [\n  'cheapest',\n",
     "/**\n * Why the AI's list has an offer (stage 9, part 3): among the cheapest, a hotel the agency advises\n * (stage 10, part 1: `priority_hotels`), the best rated by guests, a package on a block of seats, a\n * family room of a party of four or more, or the rest by price.\n */\nexport const OFFER_PICK_REASONS = [\n  'cheapest',\n  'agency_pick',\n"),
    ("  picks: z.record(z.uuid(), z.enum(OFFER_PICK_REASONS)).optional(),\n});\n",
     "  picks: z.record(z.uuid(), z.enum(OFFER_PICK_REASONS)).optional(),\n"
     "  /**\n"
     "   * The AI's search (stage 10, part 1): what the agency says of the hotel of an offer of `offers`\n"
     "   * in its list of hotels, by the offer's id — whatever the reason of the offer; absent for the\n"
     "   * panel's search, and for an offer whose hotel is not in it.\n"
     "   */\n"
     "  agencyNotes: z.record(z.uuid(), z.string()).optional(),\n"
     "});\n"),
])
edit('packages/contracts/src/settings.ts', [
    ("  'search.offersForAi': integerSetting('search', { min: 1, max: 20, unit: 'count' }, 8),\n",
     "  'search.offersForAi': integerSetting('search', { min: 1, max: 20, unit: 'count' }, 8),\n"
     "  /**\n"
     "   * Places of the AI's list for the agency's hotels (stage 10, part 1: «AI → Отели турфирмы»), half\n"
     "   * the list at most; 0 — none (those advised last and the hotels for adults only still count).\n"
     "   */\n"
     "  'search.priorityPlaces': integerSetting('search', { min: 0, max: 10, unit: 'count' }, 4),\n"),
])
edit('packages/contracts/src/settings.spec.ts', [
    ("      'search.offersForAi': 8,\n",
     "      'search.offersForAi': 8,\n      'search.priorityPlaces': 4,\n"),
    ("      'search.offersForAi': { kind: 'integer', min: 1, max: 20, unit: 'count' },\n",
     "      'search.offersForAi': { kind: 'integer', min: 1, max: 20, unit: 'count' },\n"
     "      'search.priorityPlaces': { kind: 'integer', min: 0, max: 10, unit: 'count' },\n"),
])
edit('apps/admin/src/i18n/ru.ts', [
    ("          hint: 'Сколько лучших предложений поиска получает AI.',\n        },\n",
     "          hint: 'Сколько лучших предложений поиска получает AI.',\n        },\n"
     "        priorityPlaces: {\n"
     "          label: 'Мест для отелей турфирмы',\n"
     "          hint: 'Сколько мест подборки AI отдаётся отелям из раздела «AI → Отели турфирмы»: сначала отмеченным «в первую очередь», затем остальным, по цене; не больше половины подборки. Самые дешёвые варианты своё место сохраняют. 0 — места не отдаются; отметки «в последнюю очередь» и «только для взрослых» действуют всё равно.',\n"
     "        },\n"),
])
print('edited')
PY
```

Expected: `edited`. Настоящий вывод: `edited`.

- [ ] **Step 4: Проверить**

Run: `pnpm vitest run packages/contracts/src/priority-hotels.spec.ts packages/contracts/src/settings.spec.ts packages/contracts/src/search.spec.ts apps/admin/src/settings/setting-text.spec.ts && pnpm --filter @amin/contracts build && pnpm --filter @amin/contracts exec tsc --noEmit -p tsconfig.json`

Expected: PASS. Настоящий вывод: `Test Files  4 passed (4)`, `Tests  202 passed (202)`; сборка и типы `@amin/contracts` — код 0.

- [ ] **Step 5: Коммит**

```bash
git add packages/contracts apps/admin/src/i18n/ru.ts docs/superpowers/plans/2026-11-17-stage-10/01-priority-hotels.md
git commit -q -m "feat(search): the contracts of the agency hotels, the reason agency_pick and the setting of its places

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
git log --oneline -1 | cut -c1-7
```

Настоящий вывод: `d7369f0`.

---
### Task 2: Сопоставление названий со справочником

**Files:**
- Create: `apps/api/src/priority-hotels/priority-match.ts`, `apps/api/src/priority-hotels/priority-match.spec.ts`

Чистые функции без базы. Ключи названий — `hotelNameKeys`, `nameVariants`, `nameWords` из `apps/api/src/hotels/hotel-matching.ts` (вторая нормализация не пишется). Ярусы: 1 — строгий ключ (буквы и цифры без звёзд), 2 — свободный (без «hotel», «resort», «spa», «the»…; от 6 знаков), 3 — ядро (те же слова в любом порядке; от 6 знаков), 4 — название поставщика начинается со всех значимых слов строки (от 3 слов; от 2 — у строки, начинающейся словом сети своей страны), 5 — сеть: её слова в начале названия. Сеть сопоставляется только ярусом 5. Тесты — на настоящих строках списков.

- [ ] **Step 1: Написать падающий тест**

Создайте `apps/api/src/priority-hotels/priority-match.spec.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { agencyNote, markOf, PriorityMatcher, type PriorityRow } from './priority-match.js';

let made = 0;
/** A row of the agency's list: a hotel in the list, nothing more, unless `extra` says. */
const row = (name: string, extra: Partial<PriorityRow> = {}): PriorityRow => {
  made += 1;
  return {
    id: `row-${made}`,
    name,
    kind: 'hotel',
    aliases: [],
    first: false,
    last: false,
    segment: null,
    adultsOnlyFrom: null,
    note: null,
    ...extra,
  };
};
const nameOf = (found: PriorityRow | undefined) => found?.name ?? null;

describe('the names of the agency list against the names of the suppliers (stage 10, part 1)', () => {
  it('takes a short name only as it is: LAGO HOTEL, HOTEL VISTA', () => {
    const matcher = new PriorityMatcher([row('LAGO HOTEL'), row('HOTEL VISTA')]);

    expect(nameOf(matcher.match('Lago Hotel 5*'))).toBe('LAGO HOTEL');
    expect(nameOf(matcher.match('LAGO HOTEL'))).toBe('LAGO HOTEL');
    expect(nameOf(matcher.match('Hotel Vista'))).toBe('HOTEL VISTA');
    for (const other of [
      'Lago Resort',
      'Lago Hotel Side',
      'Club Lago',
      'Vista Hotel',
      'Vista Resort Pattaya',
      'Bella Vista Hotel',
    ]) {
      expect([other, nameOf(matcher.match(other))]).toEqual([other, null]);
    }
  });

  it('takes the stars, the case, «Hotel», «Resort», «& Spa» and the order of the words as one name', () => {
    const matcher = new PriorityMatcher([
      row('KAYA BELEK HOTEL'),
      row('PORT NATURE LUXURY RESORT'),
      row('Nha Trang Horizon'),
      row('Novotel Phuket Vintage Park'),
    ]);

    expect(nameOf(matcher.match('Kaya Belek'))).toBe('KAYA BELEK HOTEL');
    expect(nameOf(matcher.match('Port Nature Luxury Resort Hotel & Spa'))).toBe(
      'PORT NATURE LUXURY RESORT',
    );
    expect(nameOf(matcher.match('Horizon Nha Trang Hotel 5*'))).toBe('Nha Trang Horizon');
    expect(nameOf(matcher.match('Novotel Phuket Vintage Park Resort'))).toBe(
      'Novotel Phuket Vintage Park',
    );
  });

  it('takes a name of three words and more that the supplier goes on after, never one of two', () => {
    const matcher = new PriorityMatcher([
      row('Movenpick Resort Al Marjan Island'),
      row('GLOW MIRA KARON BEACH'),
      row('NOVOTEL PHUKET RESORT'),
      row('NOVOTEL PHUKET KATA AVISTA RESORT & SPA'),
      row('Peninsula Hotel'),
    ]);

    expect(nameOf(matcher.match('Movenpick Resort Al Marjan Island Ras Al Khaimah'))).toBe(
      'Movenpick Resort Al Marjan Island',
    );
    expect(nameOf(matcher.match('Glow Mira Karon Beach Phuket'))).toBe('GLOW MIRA KARON BEACH');
    // «Novotel Phuket» is two words: the other Novotels of Phuket are not it.
    expect(nameOf(matcher.match('Novotel Phuket Kata Avista Resort & Spa'))).toBe(
      'NOVOTEL PHUKET KATA AVISTA RESORT & SPA',
    );
    expect(nameOf(matcher.match('Novotel Phuket Kamala Beach'))).toBeNull();
    expect(nameOf(matcher.match('Novotel Phuket Resort'))).toBe('NOVOTEL PHUKET RESORT');
    expect(nameOf(matcher.match('Peninsula Hotel Danang'))).toBeNull();
  });

  it('takes the former names of either side: (ex. …) of the list and of the supplier', () => {
    const titanic = row('TITANIC DELUXE LARA', { aliases: ['TITANIC BEACH LARA'] });
    const pullman = row('Pullman Dubai Downtown', { aliases: ['Steigenberger Hotel'] });
    const matcher = new PriorityMatcher([titanic, pullman]);

    expect(matcher.match('Titanic Beach Lara')).toBe(titanic);
    expect(matcher.match('Titanic Deluxe Lara (ex. Titanic Beach Lara)')).toBe(titanic);
    expect(matcher.match('Pullman Dubai Downtown (ex. Steigenberger Hotel Business Bay)')).toBe(
      pullman,
    );
    expect(matcher.match('Steigenberger Hotel Business Bay')).toBeUndefined();
  });

  it('takes a chain whose words begin the name, a hotel of the list before its chain', () => {
    const rixos = row('RIXOS', { kind: 'chain', first: true });
    const sungate = row('RIXOS SUNGATE', { last: true });
    const gloria = row('GLORIA', { kind: 'chain', first: true });
    const vinpearl = row('Vinpearl', { kind: 'chain', segment: 'premium' });
    const beachfront = row('Vinpearl Beachfront Nha Trang');
    const matcher = new PriorityMatcher([rixos, sungate, gloria, vinpearl, beachfront]);

    expect(matcher.match('Rixos Downtown Antalya')).toBe(rixos);
    expect(matcher.match('Rixos Sungate')).toBe(sungate);
    expect(matcher.match('Gloria Serenity Resort')).toBe(gloria);
    expect(matcher.match('Glorious Hotel')).toBeUndefined();
    expect(matcher.match('Vinpearl Resort Nha Trang')).toBe(vinpearl);
    // A chain's word inside another name is not the chain: «Villa Gloria», «Melia Vinpearl …» (the
    // owner wrote these as rows of their own; another hotel of the chain — another name of its row).
    expect(matcher.match('Villa Gloria')).toBeUndefined();
    expect(matcher.match('Melia Vinpearl Cam Ranh Beach Resort')).toBeUndefined();
    expect(matcher.match('Vinpearl Beachfront Nha Trang')).toBe(beachfront);
    expect(matcher.match('Vinholidays Fiesta Phu Quoc')).toBeUndefined();
    // A chain is no hotel: its name alone does not make «Rixosa» or «Gloriana» one.
    expect(matcher.match('Rixosa Beach')).toBeUndefined();
  });

  it('tells two hotels of one loose name apart by the strict one', () => {
    const marina = row('MARINA PHUKET RESORT');
    const theMarina = row('The Marina Phuket Hotel');
    const matcher = new PriorityMatcher([marina, theMarina]);

    expect(matcher.match('Marina Phuket Resort')).toBe(marina);
    expect(matcher.match('The Marina Phuket Hotel')).toBe(theMarina);
  });

  it('takes a hotel of a chain by its own row when the supplier adds a town: RIXOS SUNGATE, not RIXOS', () => {
    const matcher = new PriorityMatcher([
      row('RIXOS', { kind: 'chain', first: true }),
      row('RIXOS SUNGATE', { last: true }),
      row('KIRMAN', { kind: 'chain' }),
      row('KIRMAN BELAZUR RESORT & SPA'),
    ]);

    expect(nameOf(matcher.match('Rixos Sungate Kemer'))).toBe('RIXOS SUNGATE');
    expect(nameOf(matcher.match('Rixos Sungate (Kem)'))).toBe('RIXOS SUNGATE');
    expect(nameOf(matcher.match('Rixos Premium Belek'))).toBe('RIXOS');
    expect(nameOf(matcher.match('Kirman Belazur Kumkoy'))).toBe('KIRMAN BELAZUR RESORT & SPA');
    expect(nameOf(matcher.match('Kirman Arycanda'))).toBe('KIRMAN');
  });

  it('tells how sure a match is: the own row before the chain', () => {
    const matcher = new PriorityMatcher([row('RIXOS', { kind: 'chain' }), row('RIXOS SUNGATE')]);

    expect(matcher.find('Rixos Sungate')?.tier).toBe(1);
    expect(matcher.find('Rixos Premium Belek')?.tier).toBe(5);
    expect(matcher.find('Club Med')).toBeUndefined();
  });

  it('matches nothing in an empty list, and nothing of an empty name', () => {
    expect(new PriorityMatcher([]).match('Rixos Sungate')).toBeUndefined();
    expect(new PriorityMatcher([row('LAGO HOTEL')]).match('   ')).toBeUndefined();
  });

  it('names the mark and writes the agency note: the mark, the segment, the age, the note', () => {
    expect(markOf(row('A', { first: true }))).toBe('first');
    expect(markOf(row('A', { last: true }))).toBe('last');
    expect(markOf(row('A'))).toBe('listed');
    expect(
      agencyNote(
        row('CORENDON PLAYA KEMER', { first: true, segment: 'middle', note: 'молодёжный отель' }),
      ),
    ).toBe('турфирма советует в первую очередь; средний и выше среднего; молодёжный отель');
    expect(agencyNote(row('ORANGE COUNTY RESORT KEMER', { adultsOnlyFrom: 18 }))).toBe(
      'турфирма советует; только для взрослых, с 18 лет',
    );
    expect(
      agencyNote(row('RIXOS SUNGATE', { last: true, segment: 'premium', note: 'устаревший' })),
    ).toBe('турфирма советует в последнюю очередь; премиум; устаревший');
    expect(agencyNote(row('Atlantis The Royal', { segment: 'lux' }))).toBe(
      'турфирма советует; люкс',
    );
    expect(agencyNote(row('Anvista Hotel', { segment: 'budget' }))).toBe(
      'турфирма советует; бюджетный',
    );
  });
});
```

Run: `pnpm vitest run apps/api/src/priority-hotels/priority-match.spec.ts`

Expected: FAIL — нет файла `./priority-match.js`. Настоящий вывод: `Error: Cannot find module './priority-match.js'`, `Test Files  1 failed (1)`, `Tests  no tests`.

- [ ] **Step 2: Написать сопоставление**

Создайте `apps/api/src/priority-hotels/priority-match.ts`:

```ts
import type { PriorityHotelKind, PriorityHotelMark, PriorityHotelSegment } from '@amin/contracts';
import { hotelNameKeys, LOOSE_KEY_MIN, nameVariants, nameWords } from '../hotels/hotel-matching.js';

/*
 * The names of the agency's list against the names of the suppliers' hotels (stage 10, part 1).
 * The keys of a name are those of the matching of two suppliers (hotel-matching.ts): the stars,
 * the case, «Hotel», «Resort», «& Spa» and a former name in brackets («ex. …») tell nothing. A row
 * of the list is matched within its country only (the caller gives the rows of one country), never
 * by its resort: the resorts of the lists («Кемер», «Al Barsha») are not the suppliers'. The tiers,
 * the surest first:
 *
 * 1. the same strict key (the letters and digits of the name: «lagohotel»);
 * 2. the same loose key (without the words every hotel has, LOOSE_KEY_MIN characters at least);
 * 3. the same core key (the loose words in any order, as long);
 * 4. the supplier's name begins with every word of the row that tells hotels apart, when there are
 *    PREFIX_WORDS_MIN of them at least («Movenpick Resort Al Marjan Island» of «… Ras Al Khaimah»;
 *    «Novotel Phuket Resort» is two words, so «Novotel Phuket Kata Avista» is not it), or
 *    CHAIN_MEMBER_WORDS_MIN when the row begins with a chain's word («RIXOS SUNGATE» of «Rixos
 *    Sungate Kemer»: not the chain RIXOS);
 * 5. a chain: its words begin the name («Gloria Serenity Resort» of GLORIA; not «Villa Gloria»: a
 *    hotel of the chain named otherwise is a row of its own, or another name of the chain's row).
 *
 * A chain is matched by the fifth tier only. Of the rows of the best tier, the first one given wins.
 */

/** A row of the list as the matching and the AI read it. */
export interface PriorityRow {
  id: string;
  name: string;
  kind: PriorityHotelKind;
  aliases: readonly string[];
  first: boolean;
  last: boolean;
  segment: PriorityHotelSegment | null;
  adultsOnlyFrom: number | null;
  note: string | null;
}

/** A row's name of this many words that tell hotels apart, or more, matches a name it begins. */
export const PREFIX_WORDS_MIN = 3;
/**
 * A row that begins with the first word of a chain of its country matches a name it begins from
 * this many words: «RIXOS SUNGATE» of «Rixos Sungate Kemer», «Rixos Sungate (Kem)» — else the
 * chain RIXOS would take it.
 */
export const CHAIN_MEMBER_WORDS_MIN = 2;

const STRICT = 1;
const LOOSE = 2;
const CORE = 3;
const PREFIX = 4;
const CHAIN = 5;

interface Entry<T> {
  row: T;
  /** The place of the row in the list given: the first wins a tie. */
  at: number;
}
interface WordsEntry<T> extends Entry<T> {
  words: readonly string[];
}

function put<V>(index: Map<string, V[]>, key: string, value: V): void {
  const found = index.get(key);
  if (found === undefined) index.set(key, [value]);
  else found.push(value);
}

/** Whether `words` has `part` from `from` on. */
const standsAt = (words: readonly string[], part: readonly string[], from: number): boolean =>
  part.every((word, index) => words[from + index] === word);

/** The rows of one country's list, ready to be asked for the row of a supplier's name. */
export class PriorityMatcher<T extends Pick<PriorityRow, 'name' | 'kind' | 'aliases'>> {
  readonly #keys = new Map<string, Entry<T>[]>();
  /** The rows of tier 4, by their first word. */
  readonly #prefixes = new Map<string, WordsEntry<T>[]>();
  /** The chains, by their first word. */
  readonly #chains = new Map<string, WordsEntry<T>[]>();

  constructor(rows: readonly T[]) {
    const chainStarts = new Set<string>();
    for (const row of rows) {
      if (row.kind !== 'chain') continue;
      for (const name of [row.name, ...row.aliases]) {
        for (const variant of nameVariants(name)) {
          const [word] = nameWords(variant);
          if (word !== undefined) chainStarts.add(word);
        }
      }
    }
    rows.forEach((row, at) => {
      for (const name of [row.name, ...row.aliases]) {
        if (row.kind === 'chain') {
          for (const variant of nameVariants(name)) {
            const words = nameWords(variant);
            if (words.length > 0) put(this.#chains, words[0]!, { row, at, words });
          }
          continue;
        }
        const keys = hotelNameKeys(name);
        for (const key of keys.strict) put(this.#keys, `${STRICT}:${key}`, { row, at });
        for (const key of keys.loose) put(this.#keys, `${LOOSE}:${key}`, { row, at });
        for (const key of keys.core) {
          if (key.length >= LOOSE_KEY_MIN) put(this.#keys, `${CORE}:${key}`, { row, at });
        }
        for (const variant of nameVariants(name)) {
          const words = nameWords(variant);
          const least = chainStarts.has(words[0] ?? '') ? CHAIN_MEMBER_WORDS_MIN : PREFIX_WORDS_MIN;
          if (words.length >= least) put(this.#prefixes, words[0]!, { row, at, words });
        }
      }
    });
  }

  /** The row of the list a supplier's hotel of this name is, and its tier (1 — the surest); undefined when none. */
  find(name: string): { row: T; tier: number } | undefined {
    let best: { tier: number; at: number; row: T } | undefined;
    const consider = (tier: number, entry: Entry<T>) => {
      if (best === undefined || tier < best.tier || (tier === best.tier && entry.at < best.at)) {
        best = { tier, at: entry.at, row: entry.row };
      }
    };
    const keys = hotelNameKeys(name);
    for (const key of keys.strict) {
      for (const entry of this.#keys.get(`${STRICT}:${key}`) ?? []) consider(STRICT, entry);
    }
    for (const key of keys.loose) {
      for (const entry of this.#keys.get(`${LOOSE}:${key}`) ?? []) consider(LOOSE, entry);
    }
    for (const key of keys.core) {
      for (const entry of this.#keys.get(`${CORE}:${key}`) ?? []) consider(CORE, entry);
    }
    for (const variant of nameVariants(name)) {
      const words = nameWords(variant);
      if (words.length === 0) continue;
      for (const entry of this.#prefixes.get(words[0]!) ?? []) {
        if (entry.words.length <= words.length && standsAt(words, entry.words, 0)) {
          consider(PREFIX, entry);
        }
      }
      for (const entry of this.#chains.get(words[0]!) ?? []) {
        if (standsAt(words, entry.words, 0)) consider(CHAIN, entry);
      }
    }
    return best === undefined ? undefined : { row: best.row, tier: best.tier };
  }

  /** The row of the list a supplier's hotel of this name is; undefined when none. */
  match(name: string): T | undefined {
    return this.find(name)?.row;
  }
}

/** The mark of a row: advised first, in the list, advised last. */
export function markOf(row: Pick<PriorityRow, 'first' | 'last'>): PriorityHotelMark {
  if (row.first) return 'first';
  return row.last ? 'last' : 'listed';
}

/** The segments as the model reads them. */
const SEGMENT_WORDS: Record<PriorityHotelSegment, string> = {
  budget: 'бюджетный',
  middle: 'средний и выше среднего',
  premium: 'премиум',
  lux: 'люкс',
};
const MARK_WORDS: Record<PriorityHotelMark, string> = {
  first: 'турфирма советует в первую очередь',
  listed: 'турфирма советует',
  last: 'турфирма советует в последнюю очередь',
};

/**
 * What the agency says of a hotel of its list, for the model (`agency_note`): the mark, the
 * segment in words, the age of a hotel for adults only, the note — by «; ».
 */
export function agencyNote(
  row: Pick<PriorityRow, 'first' | 'last' | 'segment' | 'adultsOnlyFrom' | 'note'>,
): string {
  const parts = [MARK_WORDS[markOf(row)]];
  if (row.segment !== null) parts.push(SEGMENT_WORDS[row.segment]);
  if (row.adultsOnlyFrom !== null) parts.push(`только для взрослых, с ${row.adultsOnlyFrom} лет`);
  if (row.note !== null && row.note.trim() !== '') parts.push(row.note.trim());
  return parts.join('; ');
}
```

- [ ] **Step 3: Проверить**

Run: `pnpm vitest run apps/api/src/priority-hotels/priority-match.spec.ts apps/api/src/hotels/hotel-matching.spec.ts && pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json`

Expected: PASS. Настоящий вывод: `Test Files  2 passed (2)`, `Tests  25 passed (25)`; типы `@amin/api` — код 0. Отступление: Prettier переносил строки двух файлов — текст плана заменён отформатированным..

- [ ] **Step 4: Коммит**

```bash
git add apps/api/src/priority-hotels docs/superpowers/plans/2026-11-17-stage-10/01-priority-hotels.md
git commit -q -m "feat(search): the names of the agency hotels against the names of the suppliers

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
git log --oneline -1 | cut -c1-7
```

Настоящий вывод: `956c18b`.

---
### Task 3: Таблица `priority_hotels` и начальное наполнение (миграция 0053)

**Files:**
- Create: `apps/api/drizzle/0053_priority_hotels.sql`, `apps/api/drizzle/meta/0053_snapshot.json` (drizzle-kit), `apps/api/test/priority-hotels-tables.int-spec.ts`
- Modify: `apps/api/src/db/schema.ts`, `apps/api/drizzle/meta/_journal.json` (drizzle-kit), `apps/api/test/migrate.int-spec.ts`, `apps/api/test/database.int-spec.ts`, `apps/api/test/schema.int-spec.ts`, `apps/api/test/hotel-tables.int-spec.ts`, `apps/api/test/deals-transfer.int-spec.ts`

**Правила разбора списков** (данные — в миграции ниже, строка за строкой; повторная проверка — по пяти файлам владельца):

- ⭐ и ✔️ → `first`. «(устаревший)» → `last`, заметка «устаревший»; «(В ОЧЕНЬ КРАЙНЕМ СЛУЧАЕ)» → `last`, «в очень крайнем случае»; «КРАЙНИЙ СЛУЧАЙ» → `last`, «крайний случай».
- Сегмент — по заголовку раздела или пометке в строке: «средние и выше среднего» → `middle`; «премиум», «ПРЕМИУМ» → `premium`; «LUX» → `lux`; «бюджетные» → `budget`; без пометки — пусто. Palm Jumeirah (заголовок «LUX») → `lux`, подраздел «НА СТВОЛЕ» → пусто; Madinat Jumeirah (четыре отеля) и Burj Al Arab → `lux`. «ПРЕМИУМ СТАРЫЙ ОТЕЛЬ» → `premium` + заметка «старый отель» (не `last`).
- Заметки: «молодёжный отель», «новый», «компактная территория», «апартаменты» (APARTMENT), «апартаменты делюкс» (APARTMENT DELUXE), «3,5 км от пляжа», «3 км от пляжа», «2 км от пляжа», «пляж через дорогу, 250 м», «в стиле французского дворца 17-го века».
- Только для взрослых: «18+» → 18, «ADULTS ONLY 16+» → 16, «ADULTS ONLY 12+» → 12, «Adult Only» без возраста → 18.
- «сеть отелей X», «СЕТЬ ОТЕЛЕЙ X» → `chain`. «(ex. …)» → `aliases`.
- Название: без звёзд («5*», «5 *****», «4*+», «4 **», «5 ***», хвостовое «5»), хвостовых точек, «//», «./», «'», «*» после названия, лишних пробелов; «(The)» / «(THE)» в конце — в начало: «The Naka Phuket».
- Курорт: район в скобках, иначе заголовок раздела: Турция — «Кемер», «Белек», «Анталья», «Аланья», «Сиде», с районом «Аланья, Тюрклер», «Сиде, Манавгат», «Сиде, Кумкой», «Сиде, Соргун»; ОАЭ — «Дубай, Al Barsha», «Дубай, Business Bay», «Дубай, Downtown», «Дубай, Dubai Marina», «Дубай, Jumeirah» (у строк с «(Jumeirah)»), «Дубай, Palm Jumeirah», «Дубай, Palm Jumeirah, ствол», «Дубай, Madinat Jumeirah», «Абу-Даби, Corniche», «Абу-Даби, Saadiyat», «Абу-Даби, Yas Island», «Рас-эль-Хайма»; Таиланд — «Пхукет, Патонг», «Пхукет, Камала», «Пхукет, Карон», «Пхукет, Ката», «Пхукет, Банг Тао», «Паттайя, Центральная Паттайя»; Вьетнам — «Нячанг», «Дананг», «Фукуок» и «Фукуок, Duong To», «Фукуок, Duong Dong», «Фукуок, Bai Truong», «Фукуок, Ganh Dau», «Фукуок, An Thoi».
- Повторы — одна строка: Movenpick Resort Al Marjan Island (с ✔️), Thavorn Beach Village & Spa (Патонг, `premium`, «старый отель»; строка Камалы без пометок).
- Пропущены: пустые заголовки Паттайи «СЕВЕРНАЯ ПАТТАЙЯ», «ДЖОМТЬЕН», «ВОНГАМАТ», «НА ДЖОМТЬЕН» — владелец список не дописал.

Итого строк: Турция 89 (из них сетей 6), ОАЭ 124, Таиланд 84, Вьетнам 69 (сеть 1) — 366.

- [ ] **Step 1: Написать падающий тест**

Создайте `apps/api/test/priority-hotels-tables.int-spec.ts`:

```ts
import {
  PRIORITY_HOTEL_ALIASES_MAX as CONTRACT_ALIASES_MAX,
  PRIORITY_HOTEL_COUNTRY_MAX as CONTRACT_COUNTRY_MAX,
  PRIORITY_HOTEL_KINDS as CONTRACT_KINDS,
  PRIORITY_HOTEL_NAME_MAX as CONTRACT_NAME_MAX,
  PRIORITY_HOTEL_NOTE_MAX as CONTRACT_NOTE_MAX,
  PRIORITY_HOTEL_RESORT_MAX as CONTRACT_RESORT_MAX,
  PRIORITY_HOTEL_SEGMENTS as CONTRACT_SEGMENTS,
} from '@amin/contracts';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { runMigrations } from '../src/db/migrate.js';
import {
  PRIORITY_HOTEL_ALIASES_MAX,
  PRIORITY_HOTEL_COUNTRY_MAX,
  PRIORITY_HOTEL_KINDS,
  PRIORITY_HOTEL_NAME_MAX,
  PRIORITY_HOTEL_NOTE_MAX,
  PRIORITY_HOTEL_RESORT_MAX,
  PRIORITY_HOTEL_SEGMENTS,
} from '../src/db/schema.js';
import { createDatabase, dropDatabase } from './support/db-admin.js';
import { reopenMigrationsFrom } from './support/migrations.js';

/** The constraint a statement broke; undefined when it went through. */
async function brokenConstraint(work: Promise<unknown>): Promise<string | undefined> {
  try {
    await work;
    return undefined;
  } catch (error) {
    if (error instanceof pg.DatabaseError) return error.constraint;
    throw error;
  }
}

interface SeededRow {
  country: string;
  resort: string | null;
  name: string;
  kind: string;
  aliases: string[];
  segment: string | null;
  first: boolean;
  last: boolean;
  adults_only_from: number | null;
  note: string | null;
  active: boolean;
}

/**
 * The table of the agency's hotels (migration 0053, stage 10, part 1): the owner's five lists as
 * its first rows, its checks, and a second run that writes nothing. A database of its own.
 */
describe('the table of the agency hotels', () => {
  const created: string[] = [];
  let url: string;
  let client: pg.Client;

  beforeAll(async () => {
    const database = await createDatabase(inject('adminUrl'), 'amin_migrate');
    created.push(database.name);
    url = database.url;
    await runMigrations(url);
    client = new pg.Client({ connectionString: url });
    await client.connect();
  });

  afterAll(async () => {
    await client.end();
    await Promise.all(created.map((name) => dropDatabase(inject('adminUrl'), name)));
  });

  const rowOf = async (country: string, name: string): Promise<SeededRow | undefined> =>
    (
      await client.query<SeededRow>(
        'SELECT country, resort, name, kind, aliases, segment, first, last, adults_only_from, note, active FROM priority_hotels WHERE country = $1 AND name = $2',
        [country, name],
      )
    ).rows[0];

  it('has the kinds, the segments and the limits of the contract', () => {
    expect([...PRIORITY_HOTEL_KINDS]).toEqual([...CONTRACT_KINDS]);
    expect([...PRIORITY_HOTEL_SEGMENTS]).toEqual([...CONTRACT_SEGMENTS]);
    expect([
      PRIORITY_HOTEL_COUNTRY_MAX,
      PRIORITY_HOTEL_RESORT_MAX,
      PRIORITY_HOTEL_NAME_MAX,
      PRIORITY_HOTEL_NOTE_MAX,
      PRIORITY_HOTEL_ALIASES_MAX,
    ]).toEqual([
      CONTRACT_COUNTRY_MAX,
      CONTRACT_RESORT_MAX,
      CONTRACT_NAME_MAX,
      CONTRACT_NOTE_MAX,
      CONTRACT_ALIASES_MAX,
    ]);
  });

  it('starts with the five lists of the owner: rows by country, the chains, the marks', async () => {
    const { rows } = await client.query<{
      country: string;
      rows: number;
      chains: number;
      first: number;
      last: number;
      adults: number;
    }>(
      `SELECT country, count(*)::int AS rows, count(*) FILTER (WHERE kind = 'chain')::int AS chains,
         count(*) FILTER (WHERE first)::int AS first, count(*) FILTER (WHERE last)::int AS last,
         count(*) FILTER (WHERE adults_only_from IS NOT NULL)::int AS adults
       FROM priority_hotels GROUP BY country ORDER BY country`,
    );
    expect(rows).toEqual([
      { country: 'Вьетнам', rows: 69, chains: 1, first: 5, last: 0, adults: 0 },
      { country: 'ОАЭ', rows: 124, chains: 0, first: 38, last: 3, adults: 0 },
      { country: 'Таиланд', rows: 84, chains: 0, first: 7, last: 2, adults: 4 },
      { country: 'Турция', rows: 89, chains: 6, first: 30, last: 3, adults: 1 },
    ]);
    const { rows: everyRow } = await client.query<{ bad: number }>(
      `SELECT count(*)::int AS bad FROM priority_hotels
       WHERE NOT active OR name ~ '[*⭐✔]|\\.$|//|''' OR name <> btrim(name) OR name ~ '  '`,
    );
    expect(everyRow).toEqual([{ bad: 0 }]);
  });

  it('keeps what each line of the lists says', async () => {
    expect(await rowOf('Турция', 'CORENDON PLAYA KEMER')).toEqual({
      country: 'Турция',
      resort: 'Кемер',
      name: 'CORENDON PLAYA KEMER',
      kind: 'hotel',
      aliases: [],
      segment: 'middle',
      first: true,
      last: false,
      adults_only_from: null,
      note: 'молодёжный отель',
      active: true,
    });
    expect(await rowOf('Турция', 'ORANGE COUNTY RESORT KEMER')).toMatchObject({
      adults_only_from: 18,
      segment: 'middle',
    });
    expect(await rowOf('Турция', 'RIXOS SUNGATE')).toMatchObject({
      last: true,
      first: false,
      note: 'устаревший',
      segment: 'premium',
    });
    expect(await rowOf('Турция', 'RIXOS')).toMatchObject({ kind: 'chain', first: true });
    expect(await rowOf('Турция', 'RAI PREMIUM TEKIROVA')).toMatchObject({
      aliases: ['QUEENS PARK RAI TEKIROVA'],
    });
    expect(await rowOf('Турция', 'RUBI PLATINUM SIGN')).toMatchObject({
      resort: 'Аланья, Тюрклер',
    });
    expect(await rowOf('ОАЭ', 'Citymax Hotel Al Barsha New')).toMatchObject({
      last: true,
      note: 'в очень крайнем случае',
      resort: 'Дубай, Al Barsha',
    });
    expect(await rowOf('ОАЭ', 'Movenpick Resort Al Marjan Island')).toMatchObject({
      first: true,
    });
    expect(await rowOf('ОАЭ', 'Atlantis The Palm Dubai')).toMatchObject({
      first: true,
      segment: 'lux',
    });
    expect(await rowOf('ОАЭ', 'NH Collection Dubai The Palm')).toMatchObject({
      first: true,
      segment: null,
      resort: 'Дубай, Palm Jumeirah, ствол',
    });
    expect(await rowOf('ОАЭ', 'Burj Al Arab')).toMatchObject({ segment: 'lux' });
    expect(await rowOf('ОАЭ', 'Marina View Hotel Apartments')).toMatchObject({
      first: true,
      note: 'апартаменты',
    });
    expect(await rowOf('Таиланд', 'Thavorn Beach Village & Spa')).toMatchObject({
      resort: 'Пхукет, Патонг',
      segment: 'premium',
      note: 'старый отель',
      last: false,
    });
    expect(await rowOf('Таиланд', 'SUNPRIME KAMALA BEACH')).toMatchObject({ adults_only_from: 16 });
    expect(await rowOf('Таиланд', 'THE SIS KATA RESORT')).toMatchObject({ adults_only_from: 12 });
    expect(await rowOf('Таиланд', 'Sole Mio Boutique Hotel & Wellness')).toMatchObject({
      adults_only_from: 18,
    });
    expect(await rowOf('Таиланд', 'Days Inn by Wyndham Patong Beach Phuket')).toMatchObject({
      last: true,
      note: 'крайний случай',
    });
    expect(await rowOf('Вьетнам', 'Vinpearl')).toMatchObject({
      kind: 'chain',
      segment: 'premium',
    });
    expect(await rowOf('Вьетнам', 'Anvista Hotel')).toMatchObject({ segment: 'budget' });
    expect(await rowOf('Вьетнам', 'Muong Thanh Luxury Phu Quoc Hotel')).toMatchObject({
      resort: 'Фукуок, Duong To',
      note: 'пляж через дорогу, 250 м',
    });
    expect(await rowOf('Вьетнам', 'Wink Hotel Danang Centre')).toMatchObject({
      note: '3,5 км от пляжа',
    });
  });

  it('refuses a row advised first and last, another kind or segment, a name twice in a country', async () => {
    const insert = (columns: string, values: string) =>
      brokenConstraint(client.query(`INSERT INTO priority_hotels (${columns}) VALUES (${values})`));

    expect(await insert('country, name, first, last', `'Турция', 'X', true, true`)).toBe(
      'priority_hotels_mark_check',
    );
    expect(await insert('country, name, kind', `'Турция', 'X', 'resort'`)).toBe(
      'priority_hotels_kind_check',
    );
    expect(await insert('country, name, segment', `'Турция', 'X', 'cheap'`)).toBe(
      'priority_hotels_segment_check',
    );
    expect(await insert('country, name, adults_only_from', `'Турция', 'X', 0`)).toBe(
      'priority_hotels_age_check',
    );
    expect(await insert('country, name', `'Турция', ''`)).toBe('priority_hotels_texts_check');
    expect(
      await insert('country, name, aliases', `'Турция', 'X', ARRAY['a','b','c','d','e','f']`),
    ).toBe('priority_hotels_aliases_check');
    expect(await insert('country, name', `'турция', 'lago hotel'`)).toBe(
      'priority_hotels_country_name_key',
    );
    expect(await insert('country, name', `'ОАЭ', 'LAGO HOTEL'`)).toBeUndefined();
    await client.query(`DELETE FROM priority_hotels WHERE country = 'ОАЭ' AND name = 'LAGO HOTEL'`);
  });

  it('runs again without writing a row: neither one deleted nor one changed comes back', async () => {
    await client.query(`DELETE FROM priority_hotels WHERE name = 'LAGO HOTEL'`);
    await client.query(`UPDATE priority_hotels SET note = 'правка менеджера' WHERE name = 'RIXOS'`);
    const before = (await client.query('SELECT count(*)::int AS rows FROM priority_hotels')).rows;

    const reopened = await reopenMigrationsFrom(client, '0053_priority_hotels');
    expect(await runMigrations(url)).toEqual({ applied: reopened });

    expect((await client.query('SELECT count(*)::int AS rows FROM priority_hotels')).rows).toEqual(
      before,
    );
    expect(await rowOf('Турция', 'RIXOS')).toMatchObject({ note: 'правка менеджера' });
    expect(await rowOf('Турция', 'LAGO HOTEL')).toBeUndefined();
  });
});
```

Run: `pnpm vitest run apps/api/test/priority-hotels-tables.int-spec.ts`

Expected: FAIL — нет `PRIORITY_HOTEL_KINDS` в `schema.ts`, нет таблицы. Настоящий вывод: `Test Files  1 failed (1)`, `Tests  5 failed (5)` (нет констант схемы и таблицы).

- [ ] **Step 2: Таблица в схеме**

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

edit('apps/api/src/db/schema.ts', [
    ("export type DestinationCalendarRow = typeof destinationCalendar.$inferSelect;\n",
     "export type DestinationCalendarRow = typeof destinationCalendar.$inferSelect;\n"
     "\n"
     "/**\n"
     " * The agency's hotels (stage 10, part 1): `PRIORITY_HOTEL_KINDS`, `PRIORITY_HOTEL_SEGMENTS` and the\n"
     " * limits of @amin/contracts (a test checks they agree).\n"
     " */\n"
     "export const PRIORITY_HOTEL_KINDS = ['hotel', 'chain'] as const;\n"
     "export const PRIORITY_HOTEL_SEGMENTS = ['budget', 'middle', 'premium', 'lux'] as const;\n"
     "export const PRIORITY_HOTEL_COUNTRY_MAX = 60;\n"
     "export const PRIORITY_HOTEL_RESORT_MAX = 100;\n"
     "export const PRIORITY_HOTEL_NAME_MAX = 150;\n"
     "export const PRIORITY_HOTEL_NOTE_MAX = 200;\n"
     "export const PRIORITY_HOTEL_ALIASES_MAX = 5;\n"
     "\n"
     "/**\n"
     " * The hotels and the chains the agency's managers advise first, and those they advise last (stage\n"
     " * 10, part 1; the owner's lists of 2026-11-17, the first rows of migration 0053). The search\n"
     " * matches the names of its hotels with them within the country (`PriorityMatcher`), never by the\n"
     " * resort: `resort` is for the list of the «AI» section only. One row per name in a country.\n"
     " */\n"
     "export const priorityHotels = pgTable(\n"
     "  'priority_hotels',\n"
     "  {\n"
     "    id: uuid('id')\n"
     "      .primaryKey()\n"
     "      .default(sql`uuidv7()`),\n"
     "    /** As the suppliers' catalogs name it («Турция», «ОАЭ»): matched by those names. */\n"
     "    country: text('country').notNull(),\n"
     "    resort: text('resort'),\n"
     "    name: text('name').notNull(),\n"
     "    kind: text('kind', { enum: PRIORITY_HOTEL_KINDS }).notNull().default('hotel'),\n"
     "    /** Other names («ex. …»): matched as the name is. */\n"
     "    aliases: text('aliases')\n"
     "      .array()\n"
     "      .notNull()\n"
     "      .default(sql`'{}'::text[]`),\n"
     "    segment: text('segment', { enum: PRIORITY_HOTEL_SEGMENTS }),\n"
     "    /** Advised first (⭐, ✔️). */\n"
     "    first: boolean('first').notNull().default(false),\n"
     "    /** Advised last: old, or the last resort. */\n"
     "    last: boolean('last').notNull().default(false),\n"
     "    /** Adults only, from this age. */\n"
     "    adultsOnlyFrom: smallint('adults_only_from'),\n"
     "    note: text('note'),\n"
     "    active: boolean('active').notNull().default(true),\n"
     "    createdAt: createdAt(),\n"
     "    updatedAt: updatedAt(),\n"
     "  },\n"
     "  (t) => [\n"
     "    uniqueIndex('priority_hotels_country_name_key').on(\n"
     "      sql`lower(${t.country})`,\n"
     "      sql`lower(${t.name})`,\n"
     "    ),\n"
     "    check('priority_hotels_kind_check', sql`${t.kind} in ('hotel', 'chain')`),\n"
     "    check(\n"
     "      'priority_hotels_segment_check',\n"
     "      sql`${t.segment} in ('budget', 'middle', 'premium', 'lux')`,\n"
     "    ),\n"
     "    check('priority_hotels_mark_check', sql`not (${t.first} and ${t.last})`),\n"
     "    check('priority_hotels_age_check', sql`${t.adultsOnlyFrom} between 1 and 21`),\n"
     "    check(\n"
     "      'priority_hotels_texts_check',\n"
     "      sql`char_length(${t.country}) between 1 and 60 and char_length(${t.name}) between 1 and 150 and char_length(${t.resort}) <= 100 and char_length(${t.note}) <= 200`,\n"
     "    ),\n"
     "    check('priority_hotels_aliases_check', sql`cardinality(${t.aliases}) <= 5`),\n"
     "  ],\n"
     ");\n"
     "export type PriorityHotelRow = typeof priorityHotels.$inferSelect;\n"),
])
print('edited')
PY
```

Expected: `edited`. Настоящий вывод: `edited`.

- [ ] **Step 3: Создать миграцию**

Run: `pnpm --filter @amin/api db:generate --name priority_hotels`

Expected: код 0, файл `drizzle/0053_priority_hotels.sql`; `0053_snapshot.json` и `_journal.json` остаются как их написал drizzle-kit. Настоящий вывод: код 0, `[✓] Your SQL migration file ➜ drizzle/0053_priority_hotels.sql`; drizzle-kit написал проверки внутри `CREATE TABLE` — в миграции они вынесены в `DROP/ADD CONSTRAINT` ради повторного прогона.

- [ ] **Step 4: Написать миграцию с наполнением**

Замените содержимое `apps/api/drizzle/0053_priority_hotels.sql`:

```sql
-- drizzle-kit (`db:generate --name priority_hotels`) by schema.ts, then made safe to run again and
-- extended by hand (stage 10, part 1): the agency's hotels, and the owner's five lists of
-- 2026-11-17 as the first rows — only into an empty table, so a second run and a list the managers
-- have edited stay as they are. A table of its own, used by nothing old.
CREATE TABLE IF NOT EXISTS "priority_hotels" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"country" text NOT NULL,
	"resort" text,
	"name" text NOT NULL,
	"kind" text DEFAULT 'hotel' NOT NULL,
	"aliases" text[] DEFAULT '{}'::text[] NOT NULL,
	"segment" text,
	"first" boolean DEFAULT false NOT NULL,
	"last" boolean DEFAULT false NOT NULL,
	"adults_only_from" smallint,
	"note" text,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
ALTER TABLE "priority_hotels" DROP CONSTRAINT IF EXISTS "priority_hotels_kind_check";--> statement-breakpoint
ALTER TABLE "priority_hotels" ADD CONSTRAINT "priority_hotels_kind_check" CHECK ("priority_hotels"."kind" in ('hotel', 'chain'));--> statement-breakpoint
ALTER TABLE "priority_hotels" DROP CONSTRAINT IF EXISTS "priority_hotels_segment_check";--> statement-breakpoint
ALTER TABLE "priority_hotels" ADD CONSTRAINT "priority_hotels_segment_check" CHECK ("priority_hotels"."segment" in ('budget', 'middle', 'premium', 'lux'));--> statement-breakpoint
ALTER TABLE "priority_hotels" DROP CONSTRAINT IF EXISTS "priority_hotels_mark_check";--> statement-breakpoint
ALTER TABLE "priority_hotels" ADD CONSTRAINT "priority_hotels_mark_check" CHECK (not ("priority_hotels"."first" and "priority_hotels"."last"));--> statement-breakpoint
ALTER TABLE "priority_hotels" DROP CONSTRAINT IF EXISTS "priority_hotels_age_check";--> statement-breakpoint
ALTER TABLE "priority_hotels" ADD CONSTRAINT "priority_hotels_age_check" CHECK ("priority_hotels"."adults_only_from" between 1 and 21);--> statement-breakpoint
ALTER TABLE "priority_hotels" DROP CONSTRAINT IF EXISTS "priority_hotels_texts_check";--> statement-breakpoint
ALTER TABLE "priority_hotels" ADD CONSTRAINT "priority_hotels_texts_check" CHECK (char_length("priority_hotels"."country") between 1 and 60 and char_length("priority_hotels"."name") between 1 and 150 and char_length("priority_hotels"."resort") <= 100 and char_length("priority_hotels"."note") <= 200);--> statement-breakpoint
ALTER TABLE "priority_hotels" DROP CONSTRAINT IF EXISTS "priority_hotels_aliases_check";--> statement-breakpoint
ALTER TABLE "priority_hotels" ADD CONSTRAINT "priority_hotels_aliases_check" CHECK (cardinality("priority_hotels"."aliases") <= 5);--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "priority_hotels_country_name_key" ON "priority_hotels" USING btree (lower("country"),lower("name"));--> statement-breakpoint
CREATE OR REPLACE TRIGGER priority_hotels_set_updated_at BEFORE UPDATE ON "priority_hotels" FOR EACH ROW EXECUTE FUNCTION set_updated_at();--> statement-breakpoint
-- The owner's lists (the rules of the reading: the plan of stage 10, part 1, task 3). Columns: the
-- country, the resort, the name, the kind, the other names, the segment, advised first, advised
-- last, adults only from, the note.
INSERT INTO "priority_hotels" ("country", "resort", "name", "kind", "aliases", "segment", "first", "last", "adults_only_from", "note")
SELECT v.country, v.resort, v.name, v.kind, v.aliases, v.segment, v.first, v.last, v.adults::smallint, v.note
FROM (VALUES
-- Турция. Кемер, средние и выше среднего.
('Турция', 'Кемер', 'AMARA COMFORT KEMER', 'hotel', ARRAY[]::text[], 'middle', false, false, NULL::int, NULL),
('Турция', 'Кемер', 'CORENDON PLAYA KEMER', 'hotel', ARRAY[]::text[], 'middle', true, false, NULL, 'молодёжный отель'),
('Турция', 'Кемер', 'KILIKYA PALACE GOYNUK', 'hotel', ARRAY[]::text[], 'middle', false, false, NULL, NULL),
('Турция', 'Кемер', 'ORANGE COUNTY RESORT KEMER', 'hotel', ARRAY[]::text[], 'middle', false, false, 18, NULL),
('Турция', 'Кемер', 'AKKA ALINDA HOTEL', 'hotel', ARRAY[]::text[], 'middle', false, true, NULL, 'устаревший'),
('Турция', 'Кемер', 'AMARA LUXURY RESORT & VILLAS', 'hotel', ARRAY[]::text[], 'middle', false, false, NULL, NULL),
('Турция', 'Кемер', 'AYDINBEY SIU COLLECTION', 'hotel', ARRAY[]::text[], 'middle', true, false, NULL, 'новый'),
('Турция', 'Кемер', 'BAIA SALIMA KEMER', 'hotel', ARRAY[]::text[], 'middle', true, false, NULL, 'новый'),
('Турция', 'Кемер', 'DOUBLE TREE BY HILTON KEMER', 'hotel', ARRAY[]::text[], 'middle', true, false, NULL, NULL),
('Турция', 'Кемер', 'JUJU PREMIER PALACE', 'hotel', ARRAY[]::text[], 'middle', false, false, NULL, NULL),
('Турция', 'Кемер', 'MIRAGE PARK RESORT', 'hotel', ARRAY[]::text[], 'middle', false, false, NULL, NULL),
-- Турция. Кемер, премиум.
('Турция', 'Кемер', 'RAI PREMIUM TEKIROVA', 'hotel', ARRAY['QUEENS PARK RAI TEKIROVA'], 'premium', false, false, NULL, NULL),
('Турция', 'Кемер', 'RIXOS PREMIUM TEKIROVA', 'hotel', ARRAY[]::text[], 'premium', true, false, NULL, NULL),
('Турция', 'Кемер', 'RIXOS SUNGATE', 'hotel', ARRAY[]::text[], 'premium', false, true, NULL, 'устаревший'),
('Турция', 'Кемер', 'RIXOS BELDIBI', 'hotel', ARRAY[]::text[], 'premium', true, false, NULL, 'компактная территория'),
('Турция', 'Кемер', 'NG PHASELIS', 'hotel', ARRAY[]::text[], 'premium', true, false, NULL, NULL),
('Турция', 'Кемер', 'AKKA ANTEDON HOTEL', 'hotel', ARRAY[]::text[], 'premium', false, true, NULL, 'устаревший'),
('Турция', 'Кемер', 'DOBEDAN WORLD PALACE', 'hotel', ARRAY[]::text[], 'premium', false, false, NULL, NULL),
('Турция', 'Кемер', 'GURAL PREMIER TEKIROVA', 'hotel', ARRAY[]::text[], 'premium', false, false, NULL, NULL),
('Турция', 'Кемер', 'MAXX ROYAL KEMER RESORT', 'hotel', ARRAY[]::text[], 'premium', true, false, NULL, NULL),
('Турция', 'Кемер', 'NIRVANA DOLCE VITA', 'hotel', ARRAY[]::text[], 'premium', false, false, NULL, NULL),
('Турция', 'Кемер', 'NIRVANA MEDITERRANEAN EXCELLENCE', 'hotel', ARRAY[]::text[], 'premium', false, false, NULL, NULL),
('Турция', 'Кемер', 'SHERWOOD EXCLUSIVE KEMER', 'hotel', ARRAY[]::text[], 'premium', false, false, NULL, NULL),
('Турция', 'Кемер', 'MOVENPICK RESORT ANTALYA TEKIROVA', 'hotel', ARRAY[]::text[], 'premium', false, false, NULL, 'компактная территория'),
-- Турция. Белек, средние и выше среднего.
('Турция', 'Белек', 'ORANGE COUNTY RESORT HOTEL BELEK', 'hotel', ARRAY[]::text[], 'middle', false, false, NULL, NULL),
('Турция', 'Белек', 'AQUAWORLD BELEK BY MP HOTELS', 'hotel', ARRAY[]::text[], 'middle', false, false, NULL, NULL),
('Турция', 'Белек', 'BELCONTI RESORT HOTEL', 'hotel', ARRAY[]::text[], 'middle', false, false, NULL, NULL),
('Турция', 'Белек', 'DOBEDAN EXCLUSIVE HOTEL&SPA', 'hotel', ARRAY[]::text[], 'middle', false, false, NULL, NULL),
('Турция', 'Белек', 'INNVISTA HOTELS BELEK', 'hotel', ARRAY[]::text[], 'middle', false, false, NULL, NULL),
('Турция', 'Белек', 'KAYA BELEK HOTEL', 'hotel', ARRAY[]::text[], 'middle', false, false, NULL, NULL),
('Турция', 'Белек', 'KIRMAN BELAZUR RESORT & SPA', 'hotel', ARRAY[]::text[], 'middle', false, false, NULL, NULL),
('Турция', 'Белек', 'PORT NATURE LUXURY RESORT', 'hotel', ARRAY[]::text[], 'middle', true, false, NULL, NULL),
('Турция', 'Белек', 'PINE BEACH BELEK', 'hotel', ARRAY[]::text[], 'middle', false, false, NULL, NULL),
('Турция', 'Белек', 'SELECTUM FAMILY RESORT', 'hotel', ARRAY[]::text[], 'middle', false, false, NULL, NULL),
('Турция', 'Белек', 'IC HOTELS SANTAI FAMILY', 'hotel', ARRAY[]::text[], 'middle', false, false, NULL, NULL),
('Турция', 'Белек', 'THE X BELEK', 'hotel', ARRAY[]::text[], 'middle', true, false, NULL, NULL),
('Турция', 'Белек', 'BELEK BEACH RESORT HOTEL', 'hotel', ARRAY[]::text[], 'middle', true, false, NULL, NULL),
-- Турция. Белек, премиум.
('Турция', 'Белек', 'BELLIS DELUXE HOTEL', 'hotel', ARRAY[]::text[], 'premium', true, false, NULL, NULL),
('Турция', 'Белек', 'CALISTA LUXURY RESORT', 'hotel', ARRAY[]::text[], 'premium', false, false, NULL, NULL),
('Турция', 'Белек', 'CORNELIA', 'chain', ARRAY[]::text[], 'premium', false, false, NULL, NULL),
('Турция', 'Белек', 'CULLINAN GOLF & RESORT BELEK', 'hotel', ARRAY[]::text[], 'premium', true, false, NULL, NULL),
('Турция', 'Белек', 'ELA EXCELLENCE RESORT BELEK', 'hotel', ARRAY[]::text[], 'premium', true, false, NULL, NULL),
('Турция', 'Белек', 'ETHNO HOTEL BELEK', 'hotel', ARRAY[]::text[], 'premium', false, false, NULL, NULL),
('Турция', 'Белек', 'GLORIA', 'chain', ARRAY[]::text[], 'premium', true, false, NULL, NULL),
('Турция', 'Белек', 'GRANADA LUXURY BELEK', 'hotel', ARRAY[]::text[], 'premium', false, false, NULL, NULL),
('Турция', 'Белек', 'GURAL PREMIER BELEK HOTEL', 'hotel', ARRAY[]::text[], 'premium', false, false, NULL, NULL),
('Турция', 'Белек', 'KAYA PALAZZO GOLF RESORT', 'hotel', ARRAY[]::text[], 'premium', true, false, NULL, NULL),
('Турция', 'Белек', 'MAXX ROYAL BELEK GOLF RESORT', 'hotel', ARRAY[]::text[], 'premium', true, false, NULL, NULL),
('Турция', 'Белек', 'PAPILLON', 'chain', ARRAY[]::text[], 'premium', true, false, NULL, NULL),
('Турция', 'Белек', 'REGNUM CARYA', 'hotel', ARRAY[]::text[], 'premium', true, false, NULL, NULL),
('Турция', 'Белек', 'RIXOS', 'chain', ARRAY[]::text[], 'premium', true, false, NULL, NULL),
('Турция', 'Белек', 'SELECTUM LUXURY RESORT', 'hotel', ARRAY[]::text[], 'premium', false, false, NULL, NULL),
('Турция', 'Белек', 'SIRENE BELEK HOTEL', 'hotel', ARRAY[]::text[], 'premium', false, false, NULL, NULL),
('Турция', 'Белек', 'SPICE HOTEL & SPA', 'hotel', ARRAY[]::text[], 'premium', true, false, NULL, NULL),
('Турция', 'Белек', 'SUENO HOTELS DELUXE BELEK', 'hotel', ARRAY[]::text[], 'premium', false, false, NULL, NULL),
('Турция', 'Белек', 'TITANIC DELUXE BELEK', 'hotel', ARRAY[]::text[], 'premium', true, false, NULL, NULL),
('Турция', 'Белек', 'VOYAGE BELEK', 'hotel', ARRAY[]::text[], 'premium', true, false, NULL, NULL),
('Турция', 'Белек', 'XANADU RESORT HOTEL', 'hotel', ARRAY[]::text[], 'premium', false, false, NULL, NULL),
-- Турция. Анталья, средние и выше среднего.
('Турция', 'Анталья', 'MEGASARAY WEST BEACH', 'hotel', ARRAY[]::text[], 'middle', false, false, NULL, NULL),
('Турция', 'Анталья', 'PORTO BELLO HOTEL', 'hotel', ARRAY[]::text[], 'middle', false, false, NULL, NULL),
('Турция', 'Анталья', 'ROYAL SEGINUS', 'hotel', ARRAY[]::text[], 'middle', false, false, NULL, NULL),
('Турция', 'Анталья', 'SHERWOOD EXCLUSIVE LARA RESORT', 'hotel', ARRAY[]::text[], 'middle', false, false, NULL, NULL),
('Турция', 'Анталья', 'SEA LIFE FAMILY RESORT', 'hotel', ARRAY[]::text[], 'middle', false, false, NULL, NULL),
('Турция', 'Анталья', 'CONCORDE DE LUXE RESORT', 'hotel', ARRAY[]::text[], 'middle', false, false, NULL, NULL),
-- Турция. Анталья, премиум.
('Турция', 'Анталья', 'BAIA LARA HOTEL', 'hotel', ARRAY[]::text[], 'premium', false, false, NULL, NULL),
('Турция', 'Анталья', 'IC HOTELS GREEN PALACE', 'hotel', ARRAY[]::text[], 'premium', true, false, NULL, NULL),
('Турция', 'Анталья', 'NIRVANA COSMOPOLITAN', 'hotel', ARRAY[]::text[], 'premium', false, false, NULL, NULL),
('Турция', 'Анталья', 'TITANIC DELUXE LARA', 'hotel', ARRAY['TITANIC BEACH LARA'], 'premium', true, false, NULL, NULL),
('Турция', 'Анталья', 'TITANIC MARDAN PALACE', 'hotel', ARRAY[]::text[], 'premium', true, false, NULL, NULL),
('Турция', 'Анталья', 'HOTEL LARA BARUT COLLECTION', 'hotel', ARRAY[]::text[], 'premium', true, false, NULL, NULL),
-- Турция. Аланья, средние и выше среднего.
('Турция', 'Аланья', 'GRANADA', 'chain', ARRAY[]::text[], 'middle', false, false, NULL, NULL),
('Турция', 'Аланья', 'KIRMAN', 'chain', ARRAY[]::text[], 'middle', false, false, NULL, NULL),
('Турция', 'Аланья', 'ORANGE COUNTY RESORT HOTEL ALANYA', 'hotel', ARRAY[]::text[], 'middle', false, false, NULL, NULL),
('Турция', 'Аланья', 'ALARCHA HOTELS&RESORT', 'hotel', ARRAY[]::text[], 'middle', false, false, NULL, NULL),
('Турция', 'Аланья', 'MERYAN HOTEL', 'hotel', ARRAY[]::text[], 'middle', false, false, NULL, NULL),
('Турция', 'Аланья, Тюрклер', 'RUBI PLATINUM SIGN', 'hotel', ARRAY[]::text[], 'middle', false, false, NULL, NULL),
-- Турция. Аланья, премиум.
('Турция', 'Аланья', 'RUBI PLATINUM SPA RESORT & SUITES', 'hotel', ARRAY[]::text[], 'premium', false, false, NULL, NULL),
('Турция', 'Аланья', 'MYLOME LUXURY HOTEL & RESORT', 'hotel', ARRAY[]::text[], 'premium', false, false, NULL, NULL),
-- Турция. Сиде, средние и выше среднего.
('Турция', 'Сиде', 'AMARA FAMILY RESORT', 'hotel', ARRAY[]::text[], 'middle', false, false, NULL, NULL),
('Турция', 'Сиде, Манавгат', 'BENATA HOTEL', 'hotel', ARRAY[]::text[], 'middle', false, false, NULL, NULL),
('Турция', 'Сиде', 'SUENO HOTELS BEACH SIDE', 'hotel', ARRAY[]::text[], 'middle', false, false, NULL, NULL),
('Турция', 'Сиде', 'DOBEDAN BEACH COMFORT', 'hotel', ARRAY[]::text[], 'middle', false, false, NULL, NULL),
('Турция', 'Сиде, Кумкой', 'KIRMAN CALYPTUS RESORT & SPA', 'hotel', ARRAY[]::text[], 'middle', false, false, NULL, NULL),
-- Турция. Сиде, премиум.
('Турция', 'Сиде, Соргун', 'BERRY HOTELS SORGUN', 'hotel', ARRAY[]::text[], 'premium', true, false, NULL, NULL),
('Турция', 'Сиде', 'BARUT GOIA', 'hotel', ARRAY[]::text[], 'premium', false, false, NULL, NULL),
('Турция', 'Сиде', 'ARUM BARUT COLLECTION', 'hotel', ARRAY[]::text[], 'premium', false, false, NULL, NULL),
('Турция', 'Сиде', 'BARUT HEMERA', 'hotel', ARRAY[]::text[], 'premium', false, false, NULL, NULL),
('Турция', 'Сиде', 'LAGO HOTEL', 'hotel', ARRAY[]::text[], 'premium', true, false, NULL, NULL),
('Турция', 'Сиде', 'LIU RESORTS', 'hotel', ARRAY[]::text[], 'premium', true, false, NULL, NULL),
-- ОАЭ. Дубай, Аль-Барша.
('ОАЭ', 'Дубай, Al Barsha', 'Citymax Hotel Al Barsha New', 'hotel', ARRAY[]::text[], NULL, false, true, NULL, 'в очень крайнем случае'),
('ОАЭ', 'Дубай, Al Barsha', 'Novotel Dubai Al Barsha', 'hotel', ARRAY[]::text[], NULL, true, false, NULL, NULL),
('ОАЭ', 'Дубай, Al Barsha', 'TRYP by Wyndham Dubai', 'hotel', ARRAY[]::text[], NULL, true, false, NULL, NULL),
('ОАЭ', 'Дубай, Al Barsha', 'Millennium Al Barsha Mall Of The Emirates', 'hotel', ARRAY[]::text[], NULL, true, false, NULL, NULL),
('ОАЭ', 'Дубай, Al Barsha', 'Two Seasons Hotel And Apartments Dubai', 'hotel', ARRAY[]::text[], NULL, true, false, NULL, NULL),
('ОАЭ', 'Дубай, Al Barsha', 'Mercure Hotel Apartments Dubai Barsha Heights', 'hotel', ARRAY[]::text[], NULL, false, false, NULL, 'апартаменты'),
('ОАЭ', 'Дубай, Al Barsha', 'Signature Hotel Al Barsha', 'hotel', ARRAY[]::text[], NULL, false, true, NULL, 'в очень крайнем случае'),
-- ОАЭ. Дубай, Business Bay.
('ОАЭ', 'Дубай, Business Bay', 'Citymax Hotel Business Bay', 'hotel', ARRAY[]::text[], NULL, false, true, NULL, 'в очень крайнем случае'),
('ОАЭ', 'Дубай, Business Bay', 'Canal Central Business Bay', 'hotel', ARRAY[]::text[], NULL, true, false, NULL, NULL),
('ОАЭ', 'Дубай, Business Bay', 'Gulf Court Hotel Business Bay', 'hotel', ARRAY[]::text[], NULL, false, false, NULL, NULL),
('ОАЭ', 'Дубай, Business Bay', 'Park Regis Business Bay Hotel', 'hotel', ARRAY[]::text[], NULL, true, false, NULL, NULL),
('ОАЭ', 'Дубай, Business Bay', 'The First Collection Hotel Business Bay', 'hotel', ARRAY[]::text[], NULL, true, false, NULL, NULL),
('ОАЭ', 'Дубай, Business Bay', 'Holiday Inn Dubai Business Bay', 'hotel', ARRAY[]::text[], NULL, false, false, NULL, NULL),
('ОАЭ', 'Дубай, Business Bay', 'InterContinental Residences Dubai Business Bay', 'hotel', ARRAY[]::text[], NULL, false, false, NULL, NULL),
('ОАЭ', 'Дубай, Business Bay', 'Hyde Hotel Dubai', 'hotel', ARRAY[]::text[], NULL, false, false, NULL, NULL),
-- ОАЭ. Дубай, Downtown.
('ОАЭ', 'Дубай, Downtown', 'Pullman Dubai Downtown', 'hotel', ARRAY['Steigenberger Hotel'], NULL, true, false, NULL, NULL),
('ОАЭ', 'Дубай, Downtown', 'Indigo Dubai Downtown', 'hotel', ARRAY[]::text[], NULL, true, false, NULL, NULL),
('ОАЭ', 'Дубай, Downtown', 'Rove City Walk', 'hotel', ARRAY[]::text[], NULL, true, false, NULL, NULL),
('ОАЭ', 'Дубай, Downtown', 'Hotel Boulevard, Autograph Collection', 'hotel', ARRAY['Vida Downtown'], NULL, false, false, NULL, NULL),
('ОАЭ', 'Дубай, Downtown', 'Heritage Hotel, Autograph Collection', 'hotel', ARRAY['Manzil Downtown'], NULL, false, false, NULL, NULL),
('ОАЭ', 'Дубай, Downtown', 'Paramount Hotel Midtown', 'hotel', ARRAY[]::text[], NULL, false, false, NULL, NULL),
('ОАЭ', 'Дубай, Downtown', 'Taj Dubai Hotel', 'hotel', ARRAY[]::text[], NULL, false, false, NULL, NULL),
('ОАЭ', 'Дубай, Downtown', 'Sofitel Dubai Downtown', 'hotel', ARRAY[]::text[], 'lux', true, false, NULL, NULL),
('ОАЭ', 'Дубай, Downtown', 'The St. Regis Downtown Dubai', 'hotel', ARRAY[]::text[], 'lux', false, false, NULL, NULL),
('ОАЭ', 'Дубай, Downtown', 'Kempinski The Boulevard Dubai', 'hotel', ARRAY[]::text[], 'lux', false, false, NULL, NULL),
('ОАЭ', 'Дубай, Downtown', 'The Dubai Edition', 'hotel', ARRAY[]::text[], 'lux', false, false, NULL, NULL),
('ОАЭ', 'Дубай, Downtown', 'Palace Downtown Dubai', 'hotel', ARRAY[]::text[], 'lux', false, false, NULL, NULL),
('ОАЭ', 'Дубай, Downtown', 'Address Sky View', 'hotel', ARRAY[]::text[], 'lux', false, false, NULL, NULL),
('ОАЭ', 'Дубай, Downtown', 'Armani Hotel Dubai', 'hotel', ARRAY[]::text[], 'lux', false, false, NULL, NULL),
('ОАЭ', 'Дубай, Downtown', 'ME by Melia Dubai', 'hotel', ARRAY[]::text[], 'lux', false, false, NULL, NULL),
('ОАЭ', 'Дубай, Downtown', 'MaMa Shelter Dubai', 'hotel', ARRAY[]::text[], 'lux', false, false, NULL, NULL),
-- ОАЭ. Дубай, Dubai Marina.
('ОАЭ', 'Дубай, Dubai Marina', 'Marina View Hotel Apartments', 'hotel', ARRAY[]::text[], NULL, true, false, NULL, 'апартаменты'),
('ОАЭ', 'Дубай, Dubai Marina', 'Signature Hotel Apartments & Spa Marina', 'hotel', ARRAY[]::text[], NULL, false, false, NULL, 'апартаменты'),
('ОАЭ', 'Дубай, Dubai Marina', 'Stella Di Mare Dubai', 'hotel', ARRAY[]::text[], NULL, true, false, NULL, NULL),
('ОАЭ', 'Дубай, Dubai Marina', 'Rove Dubai Marina', 'hotel', ARRAY[]::text[], NULL, true, false, NULL, NULL),
('ОАЭ', 'Дубай, Dubai Marina', 'The First Collection Marina', 'hotel', ARRAY['Wyndham Dubai Marina'], NULL, true, false, NULL, NULL),
('ОАЭ', 'Дубай, Dubai Marina', 'Millennium Place Marina', 'hotel', ARRAY[]::text[], NULL, true, false, NULL, NULL),
('ОАЭ', 'Дубай, Dubai Marina', 'Regency Luxury Suites Dubai Marina', 'hotel', ARRAY['Royal Regency Suite'], NULL, true, false, NULL, 'апартаменты делюкс'),
('ОАЭ', 'Дубай, Dubai Marina', 'Marina Byblos Hotel', 'hotel', ARRAY[]::text[], NULL, true, false, NULL, NULL),
('ОАЭ', 'Дубай, Dubai Marina', 'Intercontinental Dubai Marina', 'hotel', ARRAY[]::text[], NULL, false, false, NULL, NULL),
('ОАЭ', 'Дубай, Dubai Marina', 'City Premiere Marina Hotel Apartment', 'hotel', ARRAY[]::text[], NULL, false, false, NULL, 'апартаменты'),
('ОАЭ', 'Дубай, Dubai Marina', 'Crowne Plaza Dubai Marina', 'hotel', ARRAY[]::text[], NULL, false, false, NULL, NULL),
('ОАЭ', 'Дубай, Dubai Marina', 'JW Marriott Hotel Marina', 'hotel', ARRAY['Address Dubai Marina'], NULL, false, false, NULL, NULL),
('ОАЭ', 'Дубай, Jumeirah', 'Rixos Premium Dubai', 'hotel', ARRAY[]::text[], NULL, true, false, NULL, NULL),
('ОАЭ', 'Дубай, Dubai Marina', 'Suha JBR Hotel Apartments By Suha Hospitality', 'hotel', ARRAY[]::text[], NULL, false, false, NULL, 'апартаменты'),
-- ОАЭ. Дубай, первая линия JBR (в скобках у строк — Jumeirah).
('ОАЭ', 'Дубай, Jumeirah', 'Blue Beach Tower Jumeirah Beach Residence', 'hotel', ARRAY['JA Oasis Beach Tower'], NULL, true, false, NULL, 'апартаменты делюкс'),
('ОАЭ', 'Дубай, Jumeirah', 'Movenpick Hotel Jumeirah Beach', 'hotel', ARRAY[]::text[], NULL, true, false, NULL, NULL),
('ОАЭ', 'Дубай, Jumeirah', 'Sofitel Dubai Jumeirah Beach', 'hotel', ARRAY[]::text[], NULL, false, false, NULL, NULL),
('ОАЭ', 'Дубай, Jumeirah', 'Ja Ocean View Hotel', 'hotel', ARRAY[]::text[], NULL, false, false, NULL, NULL),
('ОАЭ', 'Дубай, Jumeirah', 'Sheraton Jumeirah Beach', 'hotel', ARRAY[]::text[], NULL, false, false, NULL, NULL),
('ОАЭ', 'Дубай, Jumeirah', 'Hilton Dubai The Walk', 'hotel', ARRAY[]::text[], NULL, false, false, NULL, NULL),
('ОАЭ', 'Дубай, Jumeirah', 'Al Habtoor Grand Resort, Autograph Collection', 'hotel', ARRAY['Habtoor Grand Resort'], NULL, false, false, NULL, NULL),
('ОАЭ', 'Дубай, Jumeirah', 'Le Meridien Mina Seyahi Resort and Waterpark', 'hotel', ARRAY[]::text[], NULL, false, false, NULL, NULL),
('ОАЭ', 'Дубай, Jumeirah', 'Hilton Dubai Jumeirah Beach', 'hotel', ARRAY[]::text[], NULL, false, false, NULL, NULL),
('ОАЭ', 'Дубай, Jumeirah', 'Five Luxe JBR', 'hotel', ARRAY[]::text[], 'lux', false, false, NULL, NULL),
('ОАЭ', 'Дубай, Jumeirah', 'W Dubai Mina Seyahi', 'hotel', ARRAY[]::text[], 'lux', false, false, NULL, NULL),
('ОАЭ', 'Дубай, Jumeirah', 'Address Beach Resort', 'hotel', ARRAY[]::text[], 'lux', false, false, NULL, NULL),
('ОАЭ', 'Дубай, Jumeirah', 'One And Only Royal Mirage - The Palace', 'hotel', ARRAY[]::text[], 'lux', false, false, NULL, NULL),
('ОАЭ', 'Дубай, Jumeirah', 'Nikki Beach Resort and Spa', 'hotel', ARRAY[]::text[], 'lux', false, false, NULL, NULL),
('ОАЭ', 'Дубай, Jumeirah', 'The Ritz-Carlton, Dubai', 'hotel', ARRAY[]::text[], 'lux', false, false, NULL, NULL),
('ОАЭ', 'Дубай, Jumeirah', 'Four Seasons Resort Jumeirah', 'hotel', ARRAY[]::text[], 'lux', false, false, NULL, NULL),
('ОАЭ', 'Дубай, Jumeirah', 'Mandarin Oriental Jumeira', 'hotel', ARRAY[]::text[], 'lux', false, false, NULL, NULL),
-- ОАЭ. Дубай, Palm Jumeirah (LUX), затем «на стволе».
('ОАЭ', 'Дубай, Palm Jumeirah', 'C Central Resort The Palm', 'hotel', ARRAY[]::text[], 'lux', true, false, NULL, NULL),
('ОАЭ', 'Дубай, Palm Jumeirah', 'Royal Central The Palm', 'hotel', ARRAY[]::text[], 'lux', false, false, NULL, NULL),
('ОАЭ', 'Дубай, Palm Jumeirah', 'The Retreat Palm Dubai MGallery by Sofitel', 'hotel', ARRAY[]::text[], 'lux', false, false, NULL, NULL),
('ОАЭ', 'Дубай, Palm Jumeirah', 'Sofitel The Palm', 'hotel', ARRAY[]::text[], 'lux', false, false, NULL, NULL),
('ОАЭ', 'Дубай, Palm Jumeirah', 'Andaz Dubai The Palm – concept by Hyatt', 'hotel', ARRAY[]::text[], 'lux', false, false, NULL, NULL),
('ОАЭ', 'Дубай, Palm Jumeirah', 'W Dubai The Palm', 'hotel', ARRAY[]::text[], 'lux', false, false, NULL, NULL),
('ОАЭ', 'Дубай, Palm Jumeirah', 'Anantara Dubai Palm Jumeirah', 'hotel', ARRAY[]::text[], 'lux', false, false, NULL, NULL),
('ОАЭ', 'Дубай, Palm Jumeirah', 'Raffles The Palm', 'hotel', ARRAY[]::text[], 'lux', false, false, NULL, NULL),
('ОАЭ', 'Дубай, Palm Jumeirah', 'Atlantis The Palm Dubai', 'hotel', ARRAY[]::text[], 'lux', true, false, NULL, NULL),
('ОАЭ', 'Дубай, Palm Jumeirah', 'Atlantis The Royal', 'hotel', ARRAY[]::text[], 'lux', false, false, NULL, NULL),
('ОАЭ', 'Дубай, Palm Jumeirah, ствол', 'NH Collection Dubai The Palm', 'hotel', ARRAY[]::text[], NULL, true, false, NULL, NULL),
('ОАЭ', 'Дубай, Palm Jumeirah, ствол', 'Dukes Dubai, a Royal Hideaway Hotel', 'hotel', ARRAY[]::text[], NULL, false, false, NULL, NULL),
('ОАЭ', 'Дубай, Palm Jumeirah, ствол', 'Voco Dubai The Palm', 'hotel', ARRAY[]::text[], NULL, false, false, NULL, NULL),
('ОАЭ', 'Дубай, Palm Jumeirah, ствол', 'Radisson Beach Resort Palm Jumeirah', 'hotel', ARRAY[]::text[], NULL, true, false, NULL, NULL),
('ОАЭ', 'Дубай, Palm Jumeirah, ствол', 'Hilton Dubai The Palm', 'hotel', ARRAY[]::text[], NULL, true, false, NULL, NULL),
('ОАЭ', 'Дубай, Palm Jumeirah, ствол', 'Five Palm Jumeirah', 'hotel', ARRAY[]::text[], NULL, true, false, NULL, NULL),
('ОАЭ', 'Дубай, Palm Jumeirah, ствол', 'Marriott Resort Palm Jumeirah Dubai', 'hotel', ARRAY[]::text[], NULL, true, false, NULL, NULL),
-- ОАЭ. Дубай, Madinat Jumeirah и Burj Al Arab (LUX).
('ОАЭ', 'Дубай, Madinat Jumeirah', 'Jumeirah Al Qasr', 'hotel', ARRAY[]::text[], 'lux', false, false, NULL, NULL),
('ОАЭ', 'Дубай, Madinat Jumeirah', 'Jumeirah Mina A’Salam', 'hotel', ARRAY[]::text[], 'lux', false, false, NULL, NULL),
('ОАЭ', 'Дубай, Madinat Jumeirah', 'Jumeirah Al Naseem', 'hotel', ARRAY[]::text[], 'lux', false, false, NULL, NULL),
('ОАЭ', 'Дубай, Madinat Jumeirah', 'Jumeirah Dar Al Masyaf', 'hotel', ARRAY[]::text[], 'lux', false, false, NULL, NULL),
('ОАЭ', 'Дубай, Jumeirah', 'Burj Al Arab', 'hotel', ARRAY[]::text[], 'lux', false, false, NULL, NULL),
-- ОАЭ. Абу-Даби, центр (Corniche).
('ОАЭ', 'Абу-Даби, Corniche', 'Hawthorn Extended Stay by Wyndham Abu Dhabi', 'hotel', ARRAY['Hawthorn Suites By Wyndham Abu Dhabi'], NULL, false, false, NULL, NULL),
('ОАЭ', 'Абу-Даби, Corniche', 'Tryp by Wyndham Abu Dhabi', 'hotel', ARRAY[]::text[], NULL, true, false, NULL, NULL),
('ОАЭ', 'Абу-Даби, Corniche', 'Ramada by Wyndham Abu Dhabi Corniche', 'hotel', ARRAY[]::text[], NULL, true, false, NULL, NULL),
('ОАЭ', 'Абу-Даби, Corniche', 'Pearl Rotana Capital Centre', 'hotel', ARRAY[]::text[], NULL, false, false, NULL, NULL),
('ОАЭ', 'Абу-Даби, Corniche', 'Royal Rose Abu Dhabi a Curio Collection by Hilton', 'hotel', ARRAY['Royal Rose Abu Dhabi'], NULL, false, false, NULL, 'в стиле французского дворца 17-го века'),
('ОАЭ', 'Абу-Даби, Corniche', 'Al Raha Beach Hotel', 'hotel', ARRAY[]::text[], NULL, false, false, NULL, NULL),
('ОАЭ', 'Абу-Даби, Corniche', 'Le Royal Meridien Abu Dhabi', 'hotel', ARRAY[]::text[], NULL, true, false, NULL, NULL),
('ОАЭ', 'Абу-Даби, Corniche', 'Bab Al Qasr Beach Hotel And Spa', 'hotel', ARRAY[]::text[], NULL, false, false, NULL, NULL),
('ОАЭ', 'Абу-Даби, Corniche', 'Le Meridien Abu Dhabi Hotel', 'hotel', ARRAY[]::text[], NULL, true, false, NULL, NULL),
('ОАЭ', 'Абу-Даби, Corniche', 'Khalidiya Palace Rayhaan Rotana', 'hotel', ARRAY[]::text[], NULL, true, false, NULL, NULL),
('ОАЭ', 'Абу-Даби, Corniche', 'Sheraton Abu Dhabi Hotel & Resort', 'hotel', ARRAY[]::text[], NULL, false, false, NULL, NULL),
('ОАЭ', 'Абу-Даби, Corniche', 'Grand Hyatt Abu Dhabi Hotel & Residences', 'hotel', ARRAY[]::text[], NULL, false, false, NULL, NULL),
('ОАЭ', 'Абу-Даби, Corniche', 'Radisson Blu Hotel & Resort Abu Dhabi Corniche', 'hotel', ARRAY[]::text[], NULL, false, false, NULL, NULL),
('ОАЭ', 'Абу-Даби, Corniche', 'Fairmont Bab Al Bahr', 'hotel', ARRAY[]::text[], NULL, false, false, NULL, NULL),
-- ОАЭ. Абу-Даби, Saadiyat.
('ОАЭ', 'Абу-Даби, Saadiyat', 'Jumeirah at Saadiyat Island Resort', 'hotel', ARRAY[]::text[], NULL, false, false, NULL, NULL),
('ОАЭ', 'Абу-Даби, Saadiyat', 'Millennium Residences Saadiyat Island', 'hotel', ARRAY[]::text[], NULL, false, false, NULL, NULL),
('ОАЭ', 'Абу-Даби, Saadiyat', 'Park Hyatt Abu Dhabi Hotel And Villas', 'hotel', ARRAY[]::text[], NULL, false, false, NULL, NULL),
('ОАЭ', 'Абу-Даби, Saadiyat', 'Rixos Premium Saadiyat Island', 'hotel', ARRAY[]::text[], NULL, false, false, NULL, NULL),
('ОАЭ', 'Абу-Даби, Saadiyat', 'Saadiyat Rotana Resort & Villas', 'hotel', ARRAY[]::text[], NULL, false, false, NULL, NULL),
('ОАЭ', 'Абу-Даби, Saadiyat', 'The St. Regis Saadiyat Island Resort', 'hotel', ARRAY[]::text[], NULL, false, false, NULL, NULL),
-- ОАЭ. Абу-Даби, Yas Island.
('ОАЭ', 'Абу-Даби, Yas Island', 'Centro Yas Island Rotana', 'hotel', ARRAY[]::text[], NULL, false, false, NULL, NULL),
('ОАЭ', 'Абу-Даби, Yas Island', 'Crowne Plaza Abu Dhabi Yas Island', 'hotel', ARRAY[]::text[], NULL, false, false, NULL, NULL),
('ОАЭ', 'Абу-Даби, Yas Island', 'DoubleTree by Hilton Abu Dhabi Yas Island Residences', 'hotel', ARRAY[]::text[], NULL, false, false, NULL, NULL),
('ОАЭ', 'Абу-Даби, Yas Island', 'Hilton Abu Dhabi Yas Island', 'hotel', ARRAY[]::text[], NULL, false, false, NULL, NULL),
('ОАЭ', 'Абу-Даби, Yas Island', 'Park Inn By Radisson Abu Dhabi Yas Island', 'hotel', ARRAY[]::text[], NULL, false, false, NULL, NULL),
('ОАЭ', 'Абу-Даби, Yas Island', 'Radisson Blu Abu Dhabi Yas Island', 'hotel', ARRAY[]::text[], NULL, false, false, NULL, NULL),
('ОАЭ', 'Абу-Даби, Yas Island', 'The WB Abu Dhabi Curio Collection by Hilton', 'hotel', ARRAY[]::text[], NULL, false, false, NULL, NULL),
('ОАЭ', 'Абу-Даби, Yas Island', 'W Abu Dhabi', 'hotel', ARRAY[]::text[], NULL, false, false, NULL, NULL),
('ОАЭ', 'Абу-Даби, Yas Island', 'Yas Island Rotana', 'hotel', ARRAY[]::text[], NULL, false, false, NULL, NULL),
-- ОАЭ. Рас-эль-Хайма.
('ОАЭ', 'Рас-эль-Хайма', 'Hampton By Hilton Marjan Island', 'hotel', ARRAY[]::text[], NULL, false, false, NULL, NULL),
('ОАЭ', 'Рас-эль-Хайма', 'BM Beach Hotel', 'hotel', ARRAY[]::text[], NULL, true, false, NULL, NULL),
('ОАЭ', 'Рас-эль-Хайма', 'Radisson Resort Ras Al Khaimah, Marjan Island', 'hotel', ARRAY[]::text[], NULL, true, false, NULL, NULL),
('ОАЭ', 'Рас-эль-Хайма', 'The Cove Rotana', 'hotel', ARRAY[]::text[], NULL, true, false, NULL, NULL),
('ОАЭ', 'Рас-эль-Хайма', 'Movenpick Resort Al Marjan Island', 'hotel', ARRAY[]::text[], NULL, true, false, NULL, NULL),
('ОАЭ', 'Рас-эль-Хайма', 'Sofitel Al Hamra Beach Resort', 'hotel', ARRAY[]::text[], NULL, false, false, NULL, NULL),
('ОАЭ', 'Рас-эль-Хайма', 'Pullman Al Marjan Island Resort', 'hotel', ARRAY['Marjan Island Resort & Spa'], NULL, false, false, NULL, NULL),
('ОАЭ', 'Рас-эль-Хайма', 'Rixos Al Mairid Ras Al Khaimah', 'hotel', ARRAY[]::text[], NULL, false, false, NULL, NULL),
('ОАЭ', 'Рас-эль-Хайма', 'Rixos Bab Al Bahr', 'hotel', ARRAY[]::text[], NULL, true, false, NULL, NULL),
('ОАЭ', 'Рас-эль-Хайма', 'The Ritz-Carlton, Ras Al Khaimah, Al Hamra Beach', 'hotel', ARRAY[]::text[], NULL, false, false, NULL, NULL),
('ОАЭ', 'Рас-эль-Хайма', 'Waldorf Astoria Ras Al Khaimah', 'hotel', ARRAY[]::text[], NULL, false, false, NULL, NULL),
-- Таиланд. Пхукет, Патонг.
('Таиланд', 'Пхукет, Патонг', 'Ashlee Plaza Patong Hotel & Spa', 'hotel', ARRAY[]::text[], NULL, false, true, NULL, 'крайний случай'),
('Таиланд', 'Пхукет, Патонг', 'Andamantra Resort & Pool Villa', 'hotel', ARRAY['Centara Blue Marine Resort & Spa Phuket'], NULL, false, false, NULL, NULL),
('Таиланд', 'Пхукет, Патонг', 'Best Western Patong Beach', 'hotel', ARRAY[]::text[], NULL, false, false, NULL, NULL),
('Таиланд', 'Пхукет, Патонг', 'Days Inn by Wyndham Patong Beach Phuket', 'hotel', ARRAY[]::text[], NULL, false, true, NULL, 'крайний случай'),
('Таиланд', 'Пхукет, Патонг', 'Citrus Patong Hotel', 'hotel', ARRAY[]::text[], NULL, false, false, NULL, NULL),
('Таиланд', 'Пхукет, Патонг', 'The Marina Phuket Hotel', 'hotel', ARRAY[]::text[], NULL, false, false, NULL, NULL),
('Таиланд', 'Пхукет, Патонг', 'Marina Gallery Resort Kacha Kalim Bay', 'hotel', ARRAY[]::text[], NULL, true, false, NULL, NULL),
('Таиланд', 'Пхукет, Патонг', 'Ramada Phuket Deevana', 'hotel', ARRAY[]::text[], NULL, true, false, NULL, NULL),
('Таиланд', 'Пхукет, Патонг', 'Royal Paradise Hotel & Spa', 'hotel', ARRAY[]::text[], NULL, true, false, NULL, NULL),
('Таиланд', 'Пхукет, Патонг', 'Novotel Phuket Vintage Park', 'hotel', ARRAY[]::text[], NULL, false, false, NULL, NULL),
('Таиланд', 'Пхукет, Патонг', 'Chateau Du Village', 'hotel', ARRAY[]::text[], NULL, false, false, NULL, NULL),
('Таиланд', 'Пхукет, Патонг', 'ANDAMAN BEACH HOTEL PHUKET HANDWRITTEN COLLECTION', 'hotel', ARRAY[]::text[], NULL, true, false, NULL, NULL),
('Таиланд', 'Пхукет, Патонг', 'PHUKET GRACELAND RESORT & SPA', 'hotel', ARRAY[]::text[], NULL, false, false, NULL, NULL),
('Таиланд', 'Пхукет, Патонг', 'NOVOTEL PHUKET RESORT', 'hotel', ARRAY[]::text[], NULL, false, false, NULL, NULL),
('Таиланд', 'Пхукет, Патонг', 'The Senses Resort & Pool Villas', 'hotel', ARRAY[]::text[], NULL, false, false, NULL, NULL),
('Таиланд', 'Пхукет, Патонг', 'M SOCIAL HOTEL PHUKET', 'hotel', ARRAY[]::text[], NULL, true, false, NULL, NULL),
('Таиланд', 'Пхукет, Патонг', 'OCEANFRONT BEACH RESORT & SPA', 'hotel', ARRAY[]::text[], NULL, true, false, NULL, NULL),
('Таиланд', 'Пхукет, Патонг', 'GRAND MERCURE PHUKET PATONG', 'hotel', ARRAY[]::text[], NULL, false, false, NULL, NULL),
('Таиланд', 'Пхукет, Патонг', 'Holiday Inn Resort patong', 'hotel', ARRAY[]::text[], NULL, false, false, NULL, NULL),
('Таиланд', 'Пхукет, Патонг', 'Hotel Clover Patong Phuket', 'hotel', ARRAY[]::text[], NULL, false, false, NULL, NULL),
('Таиланд', 'Пхукет, Патонг', 'COURTYARD BY MARRIOTT PHUKET, PATONG BEACH RESORT', 'hotel', ARRAY[]::text[], NULL, false, false, NULL, NULL),
('Таиланд', 'Пхукет, Патонг', 'TRIBE Phuket Patong', 'hotel', ARRAY[]::text[], NULL, false, false, NULL, NULL),
('Таиланд', 'Пхукет, Патонг', 'AVISTA HIDEAWAY PHUKET PATONG MGALLERY BY SOFITEL', 'hotel', ARRAY[]::text[], NULL, false, false, NULL, NULL),
('Таиланд', 'Пхукет, Патонг', 'The Nature Phuket', 'hotel', ARRAY[]::text[], NULL, false, false, NULL, NULL),
('Таиланд', 'Пхукет, Патонг', 'Thavorn Beach Village & Spa', 'hotel', ARRAY[]::text[], 'premium', false, false, NULL, 'старый отель'),
('Таиланд', 'Пхукет, Патонг', 'Kalima Resort & Spa', 'hotel', ARRAY[]::text[], NULL, false, false, NULL, NULL),
('Таиланд', 'Пхукет, Патонг', 'Beyond Patong', 'hotel', ARRAY[]::text[], NULL, false, false, NULL, NULL),
('Таиланд', 'Пхукет, Патонг', 'Four Points by Sheraton Phuket Patong Beach Resort', 'hotel', ARRAY[]::text[], 'premium', false, false, NULL, NULL),
('Таиланд', 'Пхукет, Патонг', 'Vignette Collection Dinso Resort & Villas Phuket', 'hotel', ARRAY[]::text[], 'premium', false, false, NULL, NULL),
-- Таиланд. Пхукет, Камала (Thavorn Beach Village & Spa — выше, одна строка).
('Таиланд', 'Пхукет, Камала', 'Sunwing Kamala Beach', 'hotel', ARRAY[]::text[], NULL, false, false, NULL, NULL),
('Таиланд', 'Пхукет, Камала', 'SUNPRIME KAMALA BEACH', 'hotel', ARRAY[]::text[], NULL, false, false, 16, NULL),
('Таиланд', 'Пхукет, Камала', 'The Marin Phuket Kamala Beach', 'hotel', ARRAY[]::text[], NULL, true, false, NULL, NULL),
('Таиланд', 'Пхукет, Камала', 'Namaka Resort Kamala', 'hotel', ARRAY[]::text[], NULL, false, false, NULL, NULL),
('Таиланд', 'Пхукет, Камала', 'Novotel Phuket Kamala Beach', 'hotel', ARRAY[]::text[], NULL, false, false, NULL, NULL),
('Таиланд', 'Пхукет, Камала', 'HYATT REGENCY PHUKET RESORT', 'hotel', ARRAY[]::text[], NULL, false, false, NULL, NULL),
('Таиланд', 'Пхукет, Камала', 'Ayara Kamala', 'hotel', ARRAY[]::text[], NULL, false, false, NULL, NULL),
('Таиланд', 'Пхукет, Камала', 'Intercontinental Phuket Resort', 'hotel', ARRAY[]::text[], 'premium', false, false, NULL, NULL),
('Таиланд', 'Пхукет, Камала', 'The Naka Phuket', 'hotel', ARRAY[]::text[], 'premium', false, false, NULL, NULL),
('Таиланд', 'Пхукет, Камала', 'Keemala', 'hotel', ARRAY[]::text[], 'premium', false, false, NULL, NULL),
('Таиланд', 'Пхукет, Камала', 'Andara Resort & Villas', 'hotel', ARRAY[]::text[], 'premium', false, false, NULL, NULL),
('Таиланд', 'Пхукет, Камала', 'Cape Sienna Gourmet Hotel & Villas', 'hotel', ARRAY[]::text[], 'premium', false, false, NULL, NULL),
-- Таиланд. Пхукет, Карон.
('Таиланд', 'Пхукет, Карон', 'HOTEL IKON PHUKET', 'hotel', ARRAY[]::text[], NULL, false, false, NULL, NULL),
('Таиланд', 'Пхукет, Карон', 'Yama Hotel Phuket', 'hotel', ARRAY[]::text[], NULL, false, false, NULL, NULL),
('Таиланд', 'Пхукет, Карон', 'JONOX PHUKET KARON HOTEL', 'hotel', ARRAY[]::text[], NULL, false, false, NULL, NULL),
('Таиланд', 'Пхукет, Карон', 'CENTARA VILLAS PHUKET', 'hotel', ARRAY[]::text[], NULL, false, false, NULL, NULL),
('Таиланд', 'Пхукет, Карон', 'GLOW MIRA KARON BEACH', 'hotel', ARRAY[]::text[], NULL, false, false, NULL, NULL),
('Таиланд', 'Пхукет, Карон', 'THE PROUD KARON BEACH PHUKET TRADEMARK COLLECTION BY WYNDHAM', 'hotel', ARRAY[]::text[], NULL, false, false, NULL, NULL),
('Таиланд', 'Пхукет, Карон', 'SUGAR MARINA RESORT ART KARON PHUKET', 'hotel', ARRAY[]::text[], NULL, false, false, NULL, NULL),
('Таиланд', 'Пхукет, Карон', 'CENTARA KARON RESORT PHUKET', 'hotel', ARRAY[]::text[], NULL, false, false, NULL, NULL),
('Таиланд', 'Пхукет, Карон', 'MANDARAVA RESORT & SPA', 'hotel', ARRAY[]::text[], NULL, false, false, NULL, NULL),
('Таиланд', 'Пхукет, Карон', 'HOLIDAY INN RESORT PHUKET KARON BEACH', 'hotel', ARRAY[]::text[], NULL, false, false, NULL, NULL),
('Таиланд', 'Пхукет, Карон', 'PARADOX RESORT PHUKET', 'hotel', ARRAY[]::text[], NULL, false, false, NULL, NULL),
('Таиланд', 'Пхукет, Карон', 'THAVORN PALM BEACH', 'hotel', ARRAY[]::text[], NULL, false, false, NULL, NULL),
('Таиланд', 'Пхукет, Карон', 'PULLMAN PHUKET KARON BEACH RESORT', 'hotel', ARRAY[]::text[], NULL, false, false, NULL, NULL),
('Таиланд', 'Пхукет, Карон', 'MARINA PHUKET RESORT', 'hotel', ARRAY[]::text[], NULL, false, false, NULL, NULL),
-- Таиланд. Пхукет, Ката.
('Таиланд', 'Пхукет, Ката', 'The Melody Phuket', 'hotel', ARRAY[]::text[], NULL, false, false, NULL, NULL),
('Таиланд', 'Пхукет, Ката', 'CENTARA KATA RESORT PHUKET', 'hotel', ARRAY[]::text[], NULL, false, false, NULL, NULL),
('Таиланд', 'Пхукет, Ката', 'SUGAR MARINA RESORT SURF KATA PHUKET', 'hotel', ARRAY[]::text[], NULL, false, false, NULL, NULL),
('Таиланд', 'Пхукет, Ката', 'WEKATA LUXURY', 'hotel', ARRAY[]::text[], NULL, false, false, NULL, NULL),
('Таиланд', 'Пхукет, Ката', 'THE SIS KATA RESORT', 'hotel', ARRAY[]::text[], NULL, false, false, 12, NULL),
('Таиланд', 'Пхукет, Ката', 'ANDAMAN CANNACIA RESORT', 'hotel', ARRAY[]::text[], NULL, false, false, NULL, NULL),
('Таиланд', 'Пхукет, Ката', 'OZO PHUKET', 'hotel', ARRAY[]::text[], NULL, false, false, NULL, NULL),
('Таиланд', 'Пхукет, Ката', 'NOVOTEL PHUKET KATA AVISTA RESORT & SPA', 'hotel', ARRAY[]::text[], NULL, false, false, NULL, NULL),
('Таиланд', 'Пхукет, Ката', 'NIRANAPA BOUTIQUE RESORT', 'hotel', ARRAY[]::text[], NULL, false, false, NULL, NULL),
('Таиланд', 'Пхукет, Ката', 'MALISA VILLA SUITES', 'hotel', ARRAY[]::text[], 'premium', false, false, NULL, NULL),
-- Таиланд. Пхукет, Банг Тао.
('Таиланд', 'Пхукет, Банг Тао', 'Hilton Garden Inn Phuket Bang Tao', 'hotel', ARRAY[]::text[], NULL, false, false, NULL, NULL),
('Таиланд', 'Пхукет, Банг Тао', 'SUNWING BANGTAO BEACH', 'hotel', ARRAY[]::text[], NULL, false, false, NULL, NULL),
('Таиланд', 'Пхукет, Банг Тао', 'DIAMOND RESORT PHUKET', 'hotel', ARRAY[]::text[], NULL, false, false, NULL, NULL),
('Таиланд', 'Пхукет, Банг Тао', 'LA GREEN HOTEL & RESIDENCE', 'hotel', ARRAY[]::text[], NULL, false, false, NULL, NULL),
('Таиланд', 'Пхукет, Банг Тао', 'Sole Mio Boutique Hotel & Wellness', 'hotel', ARRAY[]::text[], NULL, false, false, 18, NULL),
('Таиланд', 'Пхукет, Банг Тао', 'Dusit Thani Laguna', 'hotel', ARRAY[]::text[], NULL, false, false, NULL, NULL),
('Таиланд', 'Пхукет, Банг Тао', 'Saii Laguna Phuket', 'hotel', ARRAY[]::text[], 'premium', false, false, NULL, NULL),
('Таиланд', 'Пхукет, Банг Тао', 'Banyan Tree Phuket', 'hotel', ARRAY[]::text[], 'premium', false, false, NULL, NULL),
('Таиланд', 'Пхукет, Банг Тао', 'THE PAVILIONS PHUKET', 'hotel', ARRAY[]::text[], 'premium', false, false, 16, NULL),
-- Таиланд. Паттайя, центральная.
('Таиланд', 'Паттайя, Центральная Паттайя', 'Heeton Concept Hotel Pattaya', 'hotel', ARRAY[]::text[], NULL, false, false, NULL, NULL),
('Таиланд', 'Паттайя, Центральная Паттайя', 'Shilat Avenue Hotel Pattaya', 'hotel', ARRAY[]::text[], NULL, false, false, NULL, NULL),
('Таиланд', 'Паттайя, Центральная Паттайя', 'Centara Nova Hotel Pattaya', 'hotel', ARRAY[]::text[], NULL, false, false, NULL, NULL),
('Таиланд', 'Паттайя, Центральная Паттайя', 'Centara Pattaya Hotel', 'hotel', ARRAY[]::text[], NULL, false, false, NULL, NULL),
('Таиланд', 'Паттайя, Центральная Паттайя', 'The Grass Serviced Suites', 'hotel', ARRAY[]::text[], NULL, false, false, NULL, NULL),
('Таиланд', 'Паттайя, Центральная Паттайя', 'Citrus Grande Hotel Pattaya', 'hotel', ARRAY[]::text[], NULL, false, false, NULL, NULL),
('Таиланд', 'Паттайя, Центральная Паттайя', 'Glow Pattaya', 'hotel', ARRAY[]::text[], NULL, false, false, NULL, NULL),
('Таиланд', 'Паттайя, Центральная Паттайя', 'HOTEL VISTA', 'hotel', ARRAY[]::text[], NULL, false, false, NULL, NULL),
('Таиланд', 'Паттайя, Центральная Паттайя', 'A-One Pattaya Beach Resort', 'hotel', ARRAY[]::text[], NULL, false, false, NULL, NULL),
('Таиланд', 'Паттайя, Центральная Паттайя', 'Mercure Pattaya Ocean Resort', 'hotel', ARRAY[]::text[], NULL, false, false, NULL, NULL),
-- Вьетнам. Нячанг: городские 3* (бюджетные), 4*, 5*, премиум-резорты.
('Вьетнам', 'Нячанг', 'Anvista Hotel', 'hotel', ARRAY[]::text[], 'budget', false, false, NULL, NULL),
('Вьетнам', 'Нячанг', 'Dendro Hotel', 'hotel', ARRAY[]::text[], 'budget', false, false, NULL, NULL),
('Вьетнам', 'Нячанг', 'Seana Hotel', 'hotel', ARRAY[]::text[], 'budget', false, false, NULL, NULL),
('Вьетнам', 'Нячанг', 'Smile Hotel Nha Trang', 'hotel', ARRAY[]::text[], 'budget', false, false, NULL, NULL),
('Вьетнам', 'Нячанг', 'Atlantic Nha Trang Hotel', 'hotel', ARRAY[]::text[], NULL, false, false, NULL, NULL),
('Вьетнам', 'Нячанг', 'Grand Gosia Hotel', 'hotel', ARRAY[]::text[], NULL, false, false, NULL, NULL),
('Вьетнам', 'Нячанг', 'Libra Hotel Nha Trang', 'hotel', ARRAY[]::text[], NULL, false, false, NULL, NULL),
('Вьетнам', 'Нячанг', 'Regalia Hotel', 'hotel', ARRAY[]::text[], NULL, false, false, NULL, NULL),
('Вьетнам', 'Нячанг', 'Ibis Styles Nha Trang', 'hotel', ARRAY[]::text[], NULL, false, false, NULL, NULL),
('Вьетнам', 'Нячанг', 'Green Beach Hotel', 'hotel', ARRAY[]::text[], NULL, false, false, NULL, NULL),
('Вьетнам', 'Нячанг', 'Novotel Nhatrang', 'hotel', ARRAY[]::text[], NULL, false, false, NULL, NULL),
('Вьетнам', 'Нячанг', 'The Art Nest Hotel Nha Trang', 'hotel', ARRAY[]::text[], NULL, false, false, NULL, NULL),
('Вьетнам', 'Нячанг', 'Asteria Comodo Nha Trang Hotel', 'hotel', ARRAY[]::text[], NULL, false, false, NULL, NULL),
('Вьетнам', 'Нячанг', 'Queen Ann Hotel Nha Trang', 'hotel', ARRAY[]::text[], NULL, false, false, NULL, NULL),
('Вьетнам', 'Нячанг', 'Annova Nha Trang Hotel', 'hotel', ARRAY[]::text[], NULL, false, false, NULL, NULL),
('Вьетнам', 'Нячанг', 'InterContinental Nha Trang', 'hotel', ARRAY[]::text[], NULL, false, false, NULL, NULL),
('Вьетнам', 'Нячанг', 'Nha Trang Horizon', 'hotel', ARRAY[]::text[], NULL, false, false, NULL, NULL),
('Вьетнам', 'Нячанг', 'Regalia Gold Hotel Nha Trang', 'hotel', ARRAY[]::text[], NULL, false, false, NULL, NULL),
('Вьетнам', 'Нячанг', 'Sheraton Nha Trang Hotel & Spa', 'hotel', ARRAY[]::text[], NULL, false, false, NULL, NULL),
('Вьетнам', 'Нячанг', 'The Empyrean Nha Trang Powered by ASTON', 'hotel', ARRAY[]::text[], NULL, false, false, NULL, NULL),
('Вьетнам', 'Нячанг', 'Vinpearl Beachfront Nha Trang', 'hotel', ARRAY[]::text[], NULL, false, false, NULL, NULL),
('Вьетнам', 'Нячанг', 'Amiana Resort Nha Trang', 'hotel', ARRAY[]::text[], 'premium', false, false, NULL, NULL),
('Вьетнам', 'Нячанг', 'Movenpick Resort Cam Ranh', 'hotel', ARRAY[]::text[], 'premium', false, false, NULL, NULL),
('Вьетнам', 'Нячанг', 'Ana Mandara Cam Ranh Resort', 'hotel', ARRAY[]::text[], 'premium', false, false, NULL, NULL),
('Вьетнам', 'Нячанг', 'Vinpearl', 'chain', ARRAY[]::text[], 'premium', false, false, NULL, NULL),
('Вьетнам', 'Нячанг', 'Selectum Noa Resort Cam Ranh', 'hotel', ARRAY[]::text[], 'premium', false, false, NULL, NULL),
('Вьетнам', 'Нячанг', 'Nha Trang Marriott Resort & Spa, Hon Tre Island', 'hotel', ARRAY[]::text[], 'premium', false, false, NULL, NULL),
('Вьетнам', 'Нячанг', 'Riviera Deluxe Cam Ranh Aqua Park Resort', 'hotel', ARRAY[]::text[], 'premium', false, false, NULL, NULL),
('Вьетнам', 'Нячанг', 'Radisson Blu Resort Cam Ranh', 'hotel', ARRAY[]::text[], 'premium', false, false, NULL, NULL),
-- Вьетнам. Дананг: рядом с пляжем My Khe, затем 5*.
('Вьетнам', 'Дананг', 'Crystal Hotel Danang', 'hotel', ARRAY[]::text[], NULL, false, false, NULL, NULL),
('Вьетнам', 'Дананг', 'Tay Bac Hotel Da Nang', 'hotel', ARRAY[]::text[], NULL, false, false, NULL, NULL),
('Вьетнам', 'Дананг', 'Ruby Star Da Nang Hotel', 'hotel', ARRAY[]::text[], NULL, false, false, NULL, NULL),
('Вьетнам', 'Дананг', 'Kova Diamond Hotel', 'hotel', ARRAY[]::text[], NULL, false, false, NULL, NULL),
('Вьетнам', 'Дананг', 'Monalisa Luxury Hotel', 'hotel', ARRAY[]::text[], NULL, false, false, NULL, NULL),
('Вьетнам', 'Дананг', 'Danaciti Hotel', 'hotel', ARRAY[]::text[], NULL, false, false, NULL, NULL),
('Вьетнам', 'Дананг', 'Paracel Beach Hotel', 'hotel', ARRAY[]::text[], NULL, true, false, NULL, NULL),
('Вьетнам', 'Дананг', 'The Code Hotel & Spa Da Nang', 'hotel', ARRAY[]::text[], NULL, true, false, NULL, NULL),
('Вьетнам', 'Дананг', '7 Seven Sea Hotel Da Nang', 'hotel', ARRAY[]::text[], NULL, false, false, NULL, NULL),
('Вьетнам', 'Дананг', 'Caro Premium Danang Hotel', 'hotel', ARRAY[]::text[], NULL, true, false, NULL, NULL),
('Вьетнам', 'Дананг', 'Wink Hotel Danang Centre', 'hotel', ARRAY[]::text[], NULL, false, false, NULL, '3,5 км от пляжа'),
('Вьетнам', 'Дананг', 'Belle Maison Parosand', 'hotel', ARRAY[]::text[], NULL, false, false, NULL, NULL),
('Вьетнам', 'Дананг', 'Maximilan Da Nang Beach', 'hotel', ARRAY[]::text[], NULL, false, false, NULL, NULL),
('Вьетнам', 'Дананг', 'Radisson Red Da Nang', 'hotel', ARRAY[]::text[], NULL, false, false, NULL, NULL),
('Вьетнам', 'Дананг', 'Peninsula Hotel', 'hotel', ARRAY[]::text[], NULL, false, false, NULL, NULL),
('Вьетнам', 'Дананг', 'Sel de Mer Hotel & Suites', 'hotel', ARRAY[]::text[], NULL, false, false, NULL, NULL),
('Вьетнам', 'Дананг', 'Crowne Plaza Danang City Center', 'hotel', ARRAY[]::text[], NULL, false, false, NULL, '3 км от пляжа'),
('Вьетнам', 'Дананг', 'Muong Thanh Luxury Da Nang', 'hotel', ARRAY[]::text[], NULL, false, false, NULL, NULL),
('Вьетнам', 'Дананг', 'KOI Resort & Residence', 'hotel', ARRAY[]::text[], NULL, false, false, NULL, NULL),
('Вьетнам', 'Дананг', 'Voco Ma Belle Danang', 'hotel', ARRAY[]::text[], NULL, false, false, NULL, NULL),
('Вьетнам', 'Дананг', 'Melia Vinpearl Danang Riverfront', 'hotel', ARRAY[]::text[], NULL, false, false, NULL, '2 км от пляжа'),
('Вьетнам', 'Дананг', 'Four Points by Sheraton Danang', 'hotel', ARRAY[]::text[], NULL, false, false, NULL, NULL),
-- Вьетнам. Фукуок, затем премиум.
('Вьетнам', 'Фукуок, Duong To', 'Muong Thanh Luxury Phu Quoc Hotel', 'hotel', ARRAY[]::text[], NULL, false, false, NULL, 'пляж через дорогу, 250 м'),
('Вьетнам', 'Фукуок', 'Vinholidays Fiesta Phu Quoc', 'hotel', ARRAY[]::text[], NULL, false, false, NULL, NULL),
('Вьетнам', 'Фукуок', 'Soul Boutique Hotel Phu Quoc', 'hotel', ARRAY[]::text[], NULL, true, false, NULL, NULL),
('Вьетнам', 'Фукуок', 'Wyndham Garden Grandworld Phu Quoc', 'hotel', ARRAY[]::text[], NULL, true, false, NULL, NULL),
('Вьетнам', 'Фукуок, Duong To', 'Amarin Resort & Spa Phu Quoc', 'hotel', ARRAY[]::text[], NULL, false, false, NULL, NULL),
('Вьетнам', 'Фукуок, Duong To', 'Best Western Premier Sonasea Phu Quoc Resort', 'hotel', ARRAY[]::text[], 'premium', false, false, NULL, NULL),
('Вьетнам', 'Фукуок, Duong Dong', 'The Shells Resort & Spa Phu Quoc', 'hotel', ARRAY[]::text[], 'premium', false, false, NULL, NULL),
('Вьетнам', 'Фукуок, Duong To', 'Mercury Phu Quoc Resort & Villas', 'hotel', ARRAY[]::text[], 'premium', false, false, NULL, NULL),
('Вьетнам', 'Фукуок, Bai Truong', 'Novotel Phu Quoc Resort', 'hotel', ARRAY[]::text[], 'premium', false, false, NULL, NULL),
('Вьетнам', 'Фукуок, Ganh Dau', 'Crowne Plaza Phu Quoc Starbay', 'hotel', ARRAY[]::text[], 'premium', false, false, NULL, NULL),
('Вьетнам', 'Фукуок', 'Sheraton Phu Quoc Long Beach Resort', 'hotel', ARRAY[]::text[], 'premium', false, false, NULL, NULL),
('Вьетнам', 'Фукуок', 'Movenpick Villas & Residences Phu Quoc', 'hotel', ARRAY[]::text[], 'premium', false, false, NULL, NULL),
('Вьетнам', 'Фукуок, Ganh Dau', 'Wyndham Grand Phu Quoc Resort', 'hotel', ARRAY[]::text[], 'premium', false, false, NULL, NULL),
('Вьетнам', 'Фукуок, An Thoi', 'Premier Residences Phu Quoc Emerald Bay Managed by Accor', 'hotel', ARRAY[]::text[], 'premium', false, false, NULL, NULL),
('Вьетнам', 'Фукуок, Ganh Dau', 'Radisson Blu Resort Phu Quoc', 'hotel', ARRAY[]::text[], 'premium', false, false, NULL, NULL),
('Вьетнам', 'Фукуок, Duong Dong', 'Seashells Hotel & Spa Phu Quoc', 'hotel', ARRAY[]::text[], 'premium', false, false, NULL, NULL),
('Вьетнам', 'Фукуок, Ganh Dau', 'Vinpearl Resort & Spa Phu Quoc', 'hotel', ARRAY[]::text[], 'premium', false, false, NULL, NULL),
('Вьетнам', 'Фукуок', 'Premier Village Phu Quoc', 'hotel', ARRAY[]::text[], 'premium', false, false, NULL, NULL)
) AS v(country, resort, name, kind, aliases, segment, first, last, adults, note)
WHERE NOT EXISTS (SELECT 1 FROM "priority_hotels");
```

- [ ] **Step 5: Поправить тесты со списками таблиц и числом миграций**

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

for path in ['apps/api/test/migrate.int-spec.ts', 'apps/api/test/database.int-spec.ts']:
    edit(path, [("      'offers',\n      'prompts',\n", "      'offers',\n      'priority_hotels',\n      'prompts',\n")])
edit('apps/api/test/migrate.int-spec.ts', [
    ("      'messages_set_updated_at',\n", "      'messages_set_updated_at',\n      'priority_hotels_set_updated_at',\n"),
])
file = Path('apps/api/test/migrate.int-spec.ts')
text = file.read_text()
text, applied = re.subn(r'applied: 53\b', 'applied: 54', text)
text, counted = re.subn(r"count: '53'", "count: '54'", text)
if applied != 2 or counted != 4:
    raise SystemExit(f'migrate.int-spec: {applied} applied, {counted} counted')
file.write_text(text)
edit('apps/api/test/migrate.int-spec.ts', [
    ("    expect(await runMigrations(url)).toEqual({ applied: 2 });\n\n    const sales",
     "    // 0051, 0052 and the table of stage 10, part 1 (0053).\n    expect(await runMigrations(url)).toEqual({ applied: 3 });\n\n    const sales"),
])
edit('apps/api/test/schema.int-spec.ts', [
    ("      'offers_search_id_rank_key',\n",
     "      'offers_search_id_rank_key',\n      'priority_hotels_country_name_key',\n      'priority_hotels_pkey',\n"),
])
edit('apps/api/test/hotel-tables.int-spec.ts', [
    ("    expect(reopened).toBe(13);\n", "    expect(reopened).toBe(14);\n"),
    ("    expect(again).toEqual({ applied: 13 });\n", "    expect(again).toEqual({ applied: 14 });\n"),
])
edit('apps/api/test/deals-transfer.int-spec.ts', [
    ("    // stage 9, part 1: 0050; part 3: 0051, 0052).\n    expect(await runMigrations(url)).toEqual({ applied: 7 });\n",
     "    // stage 9, part 1: 0050; part 3: 0051, 0052; stage 10, part 1: 0053).\n    expect(await runMigrations(url)).toEqual({ applied: 8 });\n"),
])
print('edited')
PY
```

Expected: `edited`. Настоящий вывод: `edited`. При первом прогоне упал ещё тест `migrate.int-spec.ts` «brings a database of 0050 … to 0052» (`applied: 2` → теперь 3): правка добавлена в этот шаг.

- [ ] **Step 6: Проверить: тесты, схема совпадает с миграцией, типы**

Run: `pnpm vitest run apps/api/test/priority-hotels-tables.int-spec.ts apps/api/test/migrate.int-spec.ts apps/api/test/database.int-spec.ts apps/api/test/schema.int-spec.ts apps/api/test/hotel-tables.int-spec.ts apps/api/test/deals-transfer.int-spec.ts && pnpm --filter @amin/api db:generate --name check && pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json`

Expected: тесты проходят; `No schema changes, nothing to migrate`; типы без ошибок. Настоящий вывод: `Test Files  6 passed (6)`, `Tests  61 passed (61)`; `No schema changes, nothing to migrate 😴`; типы — код 0. Числа строк по странам и отметки совпали с подсчётом по файлам владельца (⭐ Турции — 30, ✔️ ОАЭ — 38, Таиланда — 7, Вьетнама — 5).

- [ ] **Step 7: Коммит**

```bash
git add apps/api docs/superpowers/plans/2026-11-17-stage-10/01-priority-hotels.md
git commit -q -m "feat(search): the table of the agency hotels, with the owner's five lists as its first rows

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
git log --oneline -1 | cut -c1-7
```

Настоящий вывод: `20b7d4a`.

---
### Task 4: Места отелей турфирмы в подборке (`pickOffers`)

**Files:**
- Modify: `apps/api/src/search/offer-pick.ts` (целиком), `apps/api/src/search/offer-pick.spec.ts`

Старые тесты `offer-pick.spec.ts` не меняются: без отелей турфирмы подборка — ровно прежняя.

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

TESTS = '''
describe('the places of the agency hotels (stage 10, part 1)', () => {
  const whys = (picked: ReturnType<typeof pickOffers>) =>
    picked.map((one) => [one.offer.hotel, one.why]);
  /** Two cheap hotels, one more, three rated, two advised first, three in the list. */
  const ELEVEN = () => [
    offer('C1', 1_000),
    offer('C2', 1_010),
    offer('M1', 1_050),
    offer('R1', 1_100, { rated: true }),
    offer('R2', 1_110, { rated: true }),
    offer('R3', 1_120, { rated: true }),
    offer('L2', 1_200, { agency: 'listed' }),
    offer('L1', 1_300, { agency: 'listed' }),
    offer('F2', 1_400, { agency: 'first' }),
    offer('F1', 1_500, { agency: 'first' }),
    offer('L3', 1_600, { agency: 'listed' }),
  ];
  const EIGHT = { ...OPTIONS, limit: 8, agencyPlaces: 4 };

  it('gives them 4 of 8 places after the two cheapest: those advised first, then the others, by price', () => {
    expect(whys(pickOffers(ELEVEN(), EIGHT))).toEqual([
      ['C1', 'cheapest'],
      ['C2', 'cheapest'],
      ['R1', 'top_rated'],
      ['R2', 'top_rated'],
      ['L2', 'agency_pick'],
      ['L1', 'agency_pick'],
      ['F2', 'agency_pick'],
      ['F1', 'agency_pick'],
    ]);
  });

  it('counts a hotel of the agency among the cheapest in its 4 places', () => {
    const offers = [
      offer('A', 900, { agency: 'first' }),
      offer('B', 1_000),
      offer('C', 1_100),
      offer('F', 2_000, { agency: 'first' }),
      offer('G', 2_100, { agency: 'first' }),
      offer('H', 2_200, { agency: 'listed' }),
      offer('I', 2_300, { agency: 'listed' }),
      offer('J', 2_400),
    ];

    expect(whys(pickOffers(offers, EIGHT))).toEqual([
      ['A', 'cheapest'],
      ['B', 'cheapest'],
      ['C', 'more'],
      ['F', 'agency_pick'],
      ['G', 'agency_pick'],
      ['H', 'agency_pick'],
      ['I', 'more'],
      ['J', 'more'],
    ]);
  });

  it('gives a short list as many as half its places: 5 — 2, 3 — 1, 1 — none', () => {
    expect(whys(pickOffers(ELEVEN(), { ...EIGHT, limit: 5 }))).toEqual([
      ['C1', 'cheapest'],
      ['C2', 'cheapest'],
      ['R1', 'top_rated'],
      ['F2', 'agency_pick'],
      ['F1', 'agency_pick'],
    ]);
    expect(whys(pickOffers(ELEVEN(), { ...EIGHT, limit: 3 }))).toEqual([
      ['C1', 'cheapest'],
      ['R1', 'top_rated'],
      ['F2', 'agency_pick'],
    ]);
    expect(whys(pickOffers(ELEVEN(), { ...EIGHT, limit: 1 }))).toEqual([['C1', 'cheapest']]);
  });

  it('gives them nothing when the setting is 0: the list of before', () => {
    const plain = ELEVEN().map((one) => ({ ...one, agency: null }));

    expect(whys(pickOffers(ELEVEN(), { ...EIGHT, agencyPlaces: 0 }))).toEqual(
      whys(pickOffers(plain, { ...OPTIONS, limit: 8 })),
    );
    expect(whys(pickOffers(ELEVEN(), { ...OPTIONS, limit: 8 }))).toEqual(
      whys(pickOffers(plain, { ...OPTIONS, limit: 8 })),
    );
  });

  it('keeps the place of a package on a block, and of a family room, once the agency hotels take theirs', () => {
    const offers = [
      offer('C1', 1_000),
      offer('C2', 1_010),
      offer('M', 1_050),
      offer('R1', 1_100, { rated: true }),
      offer('R2', 1_110, { rated: true }),
      offer('F1', 1_500, { agency: 'first' }),
      offer('F2', 1_510, { agency: 'first' }),
      offer('F3', 1_520, { agency: 'first' }),
      offer('F4', 1_530, { agency: 'first' }),
      offer('BL', 1_700, { block: true }),
    ];

    expect(whys(pickOffers(offers, EIGHT))).toEqual([
      ['C1', 'cheapest'],
      ['C2', 'cheapest'],
      ['R1', 'top_rated'],
      ['F1', 'agency_pick'],
      ['F2', 'agency_pick'],
      ['F3', 'agency_pick'],
      ['F4', 'agency_pick'],
      ['BL', 'block'],
    ]);
    const family = [...offers, offer('FAM', 1_800, { room: 'Family Room' })];
    expect(whys(pickOffers(family, { ...EIGHT, party: 4 }))).toEqual([
      ['C1', 'cheapest'],
      ['C2', 'cheapest'],
      ['F1', 'agency_pick'],
      ['F2', 'agency_pick'],
      ['F3', 'agency_pick'],
      ['F4', 'agency_pick'],
      ['BL', 'block'],
      ['FAM', 'family_room'],
    ]);
  });

  it('puts a hotel advised last at the end: listed only when the list is short otherwise', () => {
    const offers = [
      offer('Old', 800, { agency: 'last' }),
      offer('B', 1_000),
      offer('C', 1_100),
      offer('D', 1_200),
    ];

    expect(whys(pickOffers(offers, { ...EIGHT, limit: 3 }))).toEqual([
      ['B', 'cheapest'],
      ['C', 'more'],
      ['D', 'more'],
    ]);
    expect(whys(pickOffers(offers, { ...EIGHT, limit: 5 }))).toEqual([
      ['Old', 'more'],
      ['B', 'cheapest'],
      ['C', 'cheapest'],
      ['D', 'more'],
    ]);
  });

  it('leaves out a hotel for adults only when a child of the party is younger, whatever the setting', () => {
    const offers = [offer('Adults', 900, { agency: 'first', adultsFrom: 18 }), offer('B', 1_000)];

    expect(hotelsOf(pickOffers(offers, { ...EIGHT, childrenAges: [5, 12] }))).toEqual(['B']);
    expect(hotelsOf(pickOffers(offers, { ...EIGHT, agencyPlaces: 0, childrenAges: [17] }))).toEqual(
      ['B'],
    );
    expect(hotelsOf(pickOffers(offers, { ...EIGHT, childrenAges: [] }))).toEqual(['Adults', 'B']);
    const sixteen = [offer('Sunprime', 900, { adultsFrom: 16 }), offer('B', 1_000)];
    expect(hotelsOf(pickOffers(sixteen, { ...EIGHT, childrenAges: [16] }))).toEqual([
      'Sunprime',
      'B',
    ]);
    expect(pickOffers([offers[0]!], { ...EIGHT, childrenAges: [3] })).toEqual([]);
  });
});
'''

file = Path('apps/api/src/search/offer-pick.spec.ts')
file.write_text(file.read_text() + TESTS)
print('edited')
PY
```

Expected: `edited`. Настоящий вывод: `edited`.

Run: `pnpm vitest run apps/api/src/search/offer-pick.spec.ts`

Expected: FAIL — нет полей `agency`, `adultsFrom`, `agencyPlaces`, `childrenAges` (новые тесты). Настоящий вывод: `Test Files  1 failed (1)`, `Tests  6 failed | 9 passed (15)`.

- [ ] **Step 2: Места отелей турфирмы**

Замените содержимое `apps/api/src/search/offer-pick.ts`:

```ts
import type { OfferPickReason, PriorityHotelMark } from '@amin/contracts';

/*
 * The offers the AI lists to a customer (stage 9, part 3; the audit of the owner's dialogues of
 * 12.10–10.11: «сначала рейтинг ≥ 8» hid cheaper hotels of the same stars and the family rooms a
 * party of four needed, and listed rooms without a window and room only). The code picks, the model
 * does not reorder. Stage 10, part 1: the hotels the agency advises (`priority_hotels`) get places
 * of their own, those it advises last go to the end, and a hotel for adults only is left out for a
 * party with a younger child.
 */

/** Why an offer is in the list (OFFER_PICK_REASONS): the model names the reason of its advice by it. */
export type PickReason = OfferPickReason;

/** An offer as the pick reads it. */
export interface PickCandidate {
  id: string;
  /** The hotel: one offer of a hotel is listed. */
  hotel: string;
  room: string;
  meal: string;
  stars: number | null;
  /** Comparable between the offers of one search (the price in som, or in the offer's currency). */
  price: number;
  /** Rated 8 of 10 at least by enough guests (`hotel_links`). */
  rated: boolean;
  /** A package on a block of seats of the operator. */
  block: boolean;
  /** The agency's mark of the hotel (stage 10, part 1); none — not in its list. */
  agency?: PriorityHotelMark | null;
  /** The hotel takes adults only, from this age (the agency's list); none — anyone. */
  adultsFrom?: number | null;
}

export interface PickOptions {
  /** Places in the list (`search.offersForAi`). */
  limit: number;
  /** Adults and children of the search. */
  party: number;
  /** The stars of the search; empty — any. */
  starsAsked: readonly number[];
  /** The customer named the meal. */
  mealAsked: boolean;
  /** Places for the agency's hotels (`search.priorityPlaces`); none — 0. */
  agencyPlaces?: number;
  /** The ages of the children of the search; none — no children. */
  childrenAges?: readonly number[];
}

/** A room without a window. */
const NO_WINDOW = /no\s*window|without\s*window|без\s*окна/iu;
/** A room for a party of four or more. */
const FAMILY_ROOM =
  /family|two[\s-]*bed|2[\s-]*bed|three[\s-]*bed|3[\s-]*bed|connect|suite|villa/iu;
/** Room only: no meal. */
const ROOM_ONLY = /^\s*RO\b|room\s*only|без\s*питания/iu;
/** A meal costs this much more than the cheapest offer at most: room only is put back then. */
const MEAL_NEAR = 1.1;
/** A party this large gets a family room in its list. */
const FAMILY_PARTY = 4;
/** A list this long keeps the place of a package on a block once the agency's hotels take theirs. */
const BLOCK_KEPT_FROM = 5;

/**
 * The offers of a list of `limit` places, by price (stage 9, part 3; stage 10, part 1). Left out
 * first: a hotel for adults only (`adultsFrom`) when a child of the search is younger. One offer of
 * a hotel — its cheapest room that is not put back; put back to the end (listed only when the list
 * is short otherwise) — a room without a window, room only when the customer named no meal and a
 * meal costs at most 10 % more than the cheapest offer, stars below those asked, a hotel the agency
 * advises last. The places, in this order:
 *
 * 1. the cheapest hotels (two of five places and more, else one);
 * 2. the agency's hotels — those advised first by price, then the others of its list by price —
 *    until its hotels of the list, those of step 1 counted, are `agencyPlaces`, half the list at
 *    most (8 places — 4, 5 — 2, 3 — 1, 1 — none);
 * 3. the cheapest rated hotels (as many as in step 1);
 * 4. a package on a block of seats;
 * 5. the cheapest family room of a party of four or more;
 * 6. the rest by price.
 *
 * The family room (5) keeps its place from steps 1–4; the package on a block (4) keeps its place
 * from steps 1–3 too when the search has hotels of the agency's list for step 2 and the list has
 * BLOCK_KEPT_FROM places at least.
 * Without hotels of the agency's list the places are those of stage 9, part 3. `offers` — in the
 * order of the search (by price); the order breaks ties.
 */
export function pickOffers<T extends PickCandidate>(
  offers: readonly T[],
  options: PickOptions,
): { offer: T; why: PickReason }[] {
  const ages = options.childrenAges ?? [];
  const youngest = ages.length === 0 ? null : Math.min(...ages);
  const allowed = offers.filter(
    (offer) =>
      youngest === null ||
      offer.adultsFrom === undefined ||
      offer.adultsFrom === null ||
      youngest >= offer.adultsFrom,
  );
  if (allowed.length === 0 || options.limit < 1) return [];
  const byPrice = allowed
    .map((offer, at) => ({ offer, at }))
    .sort((one, other) => one.offer.price - other.offer.price || one.at - other.at)
    .map(({ offer }) => offer);
  const cheapest = byPrice[0]!.price;
  const mealNear =
    !options.mealAsked &&
    byPrice.some((offer) => !ROOM_ONLY.test(offer.meal) && offer.price <= cheapest * MEAL_NEAR);
  const fewestStars = options.starsAsked.length === 0 ? null : Math.min(...options.starsAsked);
  const putBack = (offer: T): boolean =>
    offer.agency === 'last' ||
    NO_WINDOW.test(offer.room) ||
    (mealNear && ROOM_ONLY.test(offer.meal)) ||
    (fewestStars !== null && offer.stars !== null && offer.stars < fewestStars);

  // One offer of a hotel: its cheapest that is not put back, else its cheapest.
  const best = new Map<string, T>();
  for (const offer of byPrice) {
    const kept = best.get(offer.hotel);
    if (kept === undefined || (putBack(kept) && !putBack(offer))) best.set(offer.hotel, offer);
  }
  const hotels = [...best.values()].sort((one, other) => one.price - other.price);
  const first = hotels.filter((offer) => !putBack(offer));
  const last = hotels.filter(putBack);

  const family =
    options.party >= FAMILY_PARTY
      ? byPrice.find((offer) => !putBack(offer) && FAMILY_ROOM.test(offer.room))
      : undefined;
  const agencyShare = Math.min(
    Math.max(0, options.agencyPlaces ?? 0),
    Math.floor(options.limit / 2),
  );
  const isAdvised = (offer: T) => offer.agency === 'first' || offer.agency === 'listed';
  const advised =
    agencyShare === 0
      ? []
      : [
          ...first.filter((offer) => offer.agency === 'first'),
          ...first.filter((offer) => offer.agency === 'listed'),
        ];
  const blockKept =
    advised.length > 0 && options.limit >= BLOCK_KEPT_FROM
      ? first.find((offer) => offer.block)
      : undefined;
  const picked = new Map<string, { offer: T; why: PickReason }>();
  const take = (from: readonly T[], count: number, why: PickReason, until: number) => {
    let left = count;
    for (const offer of from) {
      if (left <= 0 || picked.size >= until) return;
      if (picked.has(offer.hotel)) continue;
      picked.set(offer.hotel, { offer, why });
      left -= 1;
    }
  };
  const share = options.limit >= 5 ? 2 : 1;
  // The family room, and the package on a block once the agency's hotels are in, keep their places.
  const before = options.limit - (family === undefined ? 0 : 1) - (blockKept === undefined ? 0 : 1);
  take(first, share, 'cheapest', before);
  const advisedIn = [...picked.values()].filter(({ offer }) => isAdvised(offer)).length;
  take(advised, agencyShare - advisedIn, 'agency_pick', before);
  take(
    first.filter((offer) => offer.rated),
    share,
    'top_rated',
    before,
  );
  if (blockKept === undefined) {
    take(
      first.filter((offer) => offer.block),
      1,
      'block',
      before,
    );
  } else if (!picked.has(blockKept.hotel)) {
    picked.set(blockKept.hotel, { offer: blockKept, why: 'block' });
  }
  if (family !== undefined && !picked.has(family.hotel)) {
    picked.set(family.hotel, { offer: family, why: 'family_room' });
  }
  take(first, Infinity, 'more', options.limit);
  take(last, Infinity, 'more', options.limit);
  return [...picked.values()].sort((one, other) => one.offer.price - other.offer.price);
}
```

- [ ] **Step 3: Проверить**

Run: `pnpm vitest run apps/api/src/search/offer-pick.spec.ts apps/api/src/ai/eval/eval-world.spec.ts && pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json`

Expected: PASS. Настоящий вывод: `Test Files  2 passed (2)`, `Tests  33 passed (33)`; типы — код 0. Отступления: ожидание теста «advised last» при 5 местах исправлено (C — второй самый дешёвый, `cheapest`); в тесте «setting is 0» копия без отметки — `agency: null` (линтер не пропустил неиспользуемую `_agency`); формат Prettier.

- [ ] **Step 4: Коммит**

```bash
git add apps/api/src/search docs/superpowers/plans/2026-11-17-stage-10/01-priority-hotels.md
git commit -q -m "feat(search): the agency hotels get places of the AI's list, those advised last its end

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
git log --oneline -1 | cut -c1-7
```

Настоящий вывод: `2484d16`.

---
### Task 5: Отметки отелей выдачи и подборка AI (`PriorityHotels`, `SearchService`)

**Files:**
- Create: `apps/api/src/priority-hotels/priority-hotels.ts`, `apps/api/test/priority-hotels.int-spec.ts`
- Modify: `apps/api/src/search/search-store.ts`, `apps/api/src/search/search.service.ts`, `apps/api/src/search/search-core.module.ts`, `apps/api/test/search.int-spec.ts`, `apps/api/test/search-budget.int-spec.ts`, `apps/api/test/hotel-matches.int-spec.ts`

`PriorityHotels.marksFor(страна, отели)` — отметки отелей выдачи по ключу отеля (`hotel_key` или `<поставщик>:<id>`), по любому его названию (у двойника Kompas их два). Страна строки сравнивается с именами `supplier_countries` той же страны (включённые строки; русское и латинское имя, `looseName`; имена, связанные общей строкой каталога, — одна страна). `SearchStore.hotelNames` — пары «ключ, название» выдачи; `aiCandidates({ alsoHotels })` — ещё `perHotel` дешёвых предложений отелей из справочника сверх `max`.

- [ ] **Step 1: Написать падающие тесты**

Создайте `apps/api/test/priority-hotels.int-spec.ts`:

```ts
import { and, eq, inArray } from 'drizzle-orm';
import type pg from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { loadConfig } from '../src/config/config.js';
import { createDb, createPool, type Db } from '../src/db/client.js';
import {
  priorityHotels,
  searches,
  supplierCountries,
  supplierHotels,
  suppliers,
} from '../src/db/schema.js';
import { PriorityHotels } from '../src/priority-hotels/priority-hotels.js';

/**
 * The marks of the agency's list for the hotels of a search (stage 10, part 1), over the first rows
 * of migration 0053 in the database of the run: by the names of a hotel, within its country as the
 * catalogs name it.
 */
describe('the agency hotels of a search', () => {
  let pool: pg.Pool;
  let db: Db;
  let service: PriorityHotels;
  let kompas: string;
  const searchIds: string[] = [];

  beforeAll(async () => {
    const config = loadConfig({ DATABASE_URL: inject('databaseUrl') });
    pool = createPool(config, 'amin-test', () => undefined);
    db = createDb(pool);
    service = new PriorityHotels(db);
    const [row] = await db.select().from(suppliers).where(eq(suppliers.code, 'kompas'));
    kompas = row!.id;
    await db.insert(supplierCountries).values([
      { supplierId: kompas, externalId: '9901', name: 'Таиланд', latinName: 'Thailand' },
      {
        supplierId: kompas,
        externalId: '9902',
        name: 'Объединённые Арабские Эмираты',
        latinName: 'UAE',
      },
    ]);
  });

  afterAll(async () => {
    await db
      .delete(supplierCountries)
      .where(
        and(
          eq(supplierCountries.supplierId, kompas),
          inArray(supplierCountries.externalId, ['9901', '9902']),
        ),
      );
    if (searchIds.length > 0) await db.delete(searches).where(inArray(searches.id, searchIds));
    await pool.end();
  });

  it('marks the hotels of a search by their names: a hotel, a chain, one advised last, none', async () => {
    const marks = await service.marksFor('Турция', [
      { key: 'k1', name: 'Corendon Playa Kemer' },
      { key: 'k2', name: 'Rixos Downtown Antalya' },
      { key: 'k3', name: 'Sunny Hill Alanya' },
      { key: 'k4', name: 'Rixos Sungate 5*' },
      { key: 'k5', name: 'Orange County Resort Kemer' },
    ]);

    expect(Object.fromEntries(marks)).toEqual({
      k1: {
        mark: 'first',
        adultsOnlyFrom: null,
        note: 'турфирма советует в первую очередь; средний и выше среднего; молодёжный отель',
      },
      k2: {
        mark: 'first',
        adultsOnlyFrom: null,
        note: 'турфирма советует в первую очередь; премиум',
      },
      k4: {
        mark: 'last',
        adultsOnlyFrom: null,
        note: 'турфирма советует в последнюю очередь; премиум; устаревший',
      },
      k5: {
        mark: 'listed',
        adultsOnlyFrom: 18,
        note: 'турфирма советует; средний и выше среднего; только для взрослых, с 18 лет',
      },
    });
  });

  it('takes any name of a hotel, and the country as the customer or a catalog writes it', async () => {
    const hotel = [
      { key: 'k', name: 'Crystal Copy' },
      { key: 'k', name: 'SUNPRIME KAMALA BEACH' },
    ];

    expect((await service.marksFor('Тайланд', hotel)).get('k')?.adultsOnlyFrom).toBe(16);
    expect((await service.marksFor('Thailand', hotel)).get('k')?.adultsOnlyFrom).toBe(16);
    expect((await service.marksFor('Турция', hotel)).size).toBe(0);
    // «UAE» is the Latin name of a row whose other name is not «ОАЭ»: not the agency's «ОАЭ».
    expect((await service.marksFor('UAE', [{ key: 'k', name: 'Burj Al Arab' }])).size).toBe(0);
    expect((await service.marksFor('ОАЭ', [{ key: 'k', name: 'Burj Al Arab' }])).size).toBe(1);
    expect(await service.marksFor('Турция', [])).toEqual(new Map());
  });

  it('takes the surest match of the names of one hotel: its own row before its chain', async () => {
    const marks = await service.marksFor('Турция', [
      { key: 'k', name: 'Rixos Premium Belek' },
      { key: 'k', name: 'Rixos Sungate' },
    ]);

    expect(marks.get('k')?.mark).toBe('last');
  });

  it('reads no row switched off', async () => {
    await db
      .update(priorityHotels)
      .set({ active: false })
      .where(eq(priorityHotels.name, 'LAGO HOTEL'));
    try {
      expect((await service.marksFor('Турция', [{ key: 'k', name: 'Lago Hotel' }])).size).toBe(0);
    } finally {
      await db
        .update(priorityHotels)
        .set({ active: true })
        .where(eq(priorityHotels.name, 'LAGO HOTEL'));
    }
    expect((await service.marksFor('Турция', [{ key: 'k', name: 'Lago Hotel' }])).size).toBe(1);
  });

  it('gives the note of the hotel of an offer by the country of its search', async () => {
    const [search] = await db
      .insert(searches)
      .values({
        query: {
          departure: 'Бишкек',
          country: 'Турция',
          resorts: [],
          checkIn: { from: '2026-12-01', to: '2026-12-01' },
          nights: { from: 7, to: 7 },
          adults: 2,
          childrenAges: [],
          meals: [],
          stars: [],
        },
        queryHash: 'priority-hotels-note',
        partial: false,
        resultCount: 0,
        supplierResults: [],
        durationMs: 1,
      })
      .returning();
    searchIds.push(search!.id);

    expect(await service.noteFor({ searchId: search!.id, hotelName: 'Lago Hotel' })).toBe(
      'турфирма советует в первую очередь; премиум',
    );
    expect(await service.noteFor({ searchId: search!.id, hotelName: 'Other Hotel' })).toBeNull();
    expect(
      await service.noteFor({
        searchId: '01923d4e-0000-7000-8000-000000000000',
        hotelName: 'Lago Hotel',
      }),
    ).toBeNull();

    // A supplier names the hotel in Russian: the Latin name of its catalog's row is matched too.
    await db.insert(supplierHotels).values({
      supplierId: kompas,
      externalId: '9911',
      countryExternalId: '9910',
      resortExternalId: '9910',
      name: 'Риксос Сангейт',
      latinName: 'Rixos Sungate',
    });
    try {
      const russian = { searchId: search!.id, hotelName: 'Риксос Сангейт' };
      expect(await service.noteFor(russian)).toBeNull();
      expect(
        await service.noteFor({ ...russian, supplierId: kompas, hotelExternalId: '9911' }),
      ).toBe('турфирма советует в последнюю очередь; премиум; устаревший');
    } finally {
      await db.delete(supplierHotels).where(eq(supplierHotels.externalId, '9911'));
    }
  });
});
```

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

edit('apps/api/test/hotel-matches.int-spec.ts', [
    ("    await db.delete(hotelLinks).where(inArray(hotelLinks.externalId, ['9002', '9003']));\n    await db.delete(offers).where(eq(offers.searchId, search.id));\n",
     "    // The hotels of the agency's list beyond `max`, and the names of the hotels (stage 10, part 1).\n"
     "    expect(\n"
     "      (\n"
     "        await store.aiCandidates(search.id, {\n"
     "          ...options,\n"
     "          max: 1,\n"
     "          alsoHotels: [`${ids.kompas}:9003`, `${ids.kompas}:9002`],\n"
     "        })\n"
     "      ).map((row) => row.rank),\n"
     "    ).toEqual([1, 3, 5]);\n"
     "    expect(\n"
     "      (await store.aiCandidates(search.id, { ...options, max: 1, alsoHotels: [] })).map(\n"
     "        (row) => row.rank,\n"
     "      ),\n"
     "    ).toEqual([1]);\n"
     "    // The Latin name of the catalog's row too (a supplier may name a hotel in Russian).\n"
     "    expect(await store.hotelNames(search.id)).toEqual([\n"
     "      { key: `${ids.kompas}:9001`, name: 'Hotel 9001' },\n"
     "      { key: `${ids.kompas}:9001`, name: 'Sunny Bay Resort' },\n"
     "      { key: `${ids.kompas}:9002`, name: 'Hotel 9002' },\n"
     "      { key: `${ids.kompas}:9003`, name: 'Hotel 9003' },\n"
     "    ]);\n"
     "    await db.delete(hotelLinks).where(inArray(hotelLinks.externalId, ['9002', '9003']));\n    await db.delete(offers).where(eq(offers.searchId, search.id));\n"),
])
edit('apps/api/test/search.int-spec.ts', [
    ("import { KompasPages } from '../src/hotels/kompas-pages.js';\n",
     "import { KompasPages } from '../src/hotels/kompas-pages.js';\nimport { PriorityHotels } from '../src/priority-hotels/priority-hotels.js';\n"),
    ("  offers,\n  searches,\n",
     "  offers,\n  priorityHotels,\n  searches,\n"),
    ("  'search.supplierConcurrency': number;\n  'business.kgsRates': KgsRates;\n}\n",
     "  'search.supplierConcurrency': number;\n  'search.priorityPlaces': number;\n  'business.kgsRates': KgsRates;\n}\n"),
    ("  'search.supplierConcurrency': 2,\n",
     "  'search.supplierConcurrency': 2,\n  'search.priorityPlaces': 4,\n"),
    ("      app.get(KompasPages),\n      app.get(HotelLinks),\n    );\n  };\n",
     "      app.get(KompasPages),\n      app.get(HotelLinks),\n      priority,\n    );\n  };\n"),
    ("    supplierService: SuppliersService = app.get(SuppliersService),\n  ) => {\n",
     "    supplierService: SuppliersService = app.get(SuppliersService),\n    priority: Pick<PriorityHotels, 'marksFor'> = app.get(PriorityHotels),\n  ) => {\n"),
    ("  describe('a country spelled another way, of a supplier switched off (stage 9, part 3)', () => {\n",
     "  it('gives the agency hotels their places, and leaves out one for adults only with a child (stage 10, part 1)', async () => {\n"
     "    await db.insert(priorityHotels).values([\n"
     "      { country: 'Турция', name: 'Kompas Five', first: true, segment: 'premium', note: 'тест' },\n"
     "      { country: 'Турция', name: 'Kompas Four', adultsOnlyFrom: 18 },\n"
     "    ]);\n"
     "    try {\n"
     "      answer(kompasFake, [\n"
     "        { hotelKey: '1009', hotel: 'Kompas Cheap', price: 300, fields: { id: '0x9a' } },\n"
     "        { hotelKey: '1001', hotel: 'Kompas Five', price: 900, fields: { id: '0x5a' } },\n"
     "        { hotelKey: '1002', hotel: 'Kompas Four', price: 500, fields: { id: '0x4a' } },\n"
     "      ]);\n"
     "\n"
     "      const found = await serviceWith().search(\n"
     "        { ...QUERY, checkIn: { from: daysFromToday(45), to: daysFromToday(51) } },\n"
     "        { forAi: true, pageSize: 5 },\n"
     "      );\n"
     "\n"
     "      if (found.kind !== 'results') throw new Error(`expected results, got ${found.kind}`);\n"
     "      searchIds.push(found.searchId);\n"
     "      // The party has a child of 5: Kompas Four takes adults from 18.\n"
     "      expect(found.offers.map((offer) => [offer.hotel, found.picks?.[offer.id]])).toEqual([\n"
     "        ['Kompas Cheap', 'cheapest'],\n"
     "        ['Crystal Four', 'cheapest'],\n"
     "        ['Kompas Five', 'agency_pick'],\n"
     "        ['Crystal Roubles', 'more'],\n"
     "      ]);\n"
     "      const five = found.offers.find((offer) => offer.hotel === 'Kompas Five')!;\n"
     "      expect(found.agencyNotes).toEqual({\n"
     "        [five.id]: 'турфирма советует в первую очередь; премиум; тест',\n"
     "      });\n"
     "      // The panel's search has no notes.\n"
     "      const panel = await results({ checkIn: { from: daysFromToday(45), to: daysFromToday(51) } });\n"
     "      expect(panel.agencyNotes).toBeUndefined();\n"
     "    } finally {\n"
     "      await db\n"
     "        .delete(priorityHotels)\n"
     "        .where(inArray(priorityHotels.name, ['Kompas Five', 'Kompas Four']));\n"
     "    }\n"
     "  });\n"
     "\n"
     "  it('lists as before when the agency hotels cannot be read (stage 10, part 1)', async () => {\n"
     "    answer(kompasFake, [\n"
     "      { hotelKey: '1001', hotel: 'Kompas Five', price: 900, fields: { id: '0x5a' } },\n"
     "      { hotelKey: '1002', hotel: 'Kompas Four', price: 500, fields: { id: '0x4a' } },\n"
     "    ]);\n"
     "    const broken = { marksFor: () => Promise.reject(new Error('the database is down')) };\n"
     "\n"
     "    const found = await serviceWith({}, 5_000, app.get(SuppliersService), broken).search(\n"
     "      { ...QUERY, checkIn: { from: daysFromToday(47), to: daysFromToday(53) } },\n"
     "      { forAi: true, pageSize: 5 },\n"
     "    );\n"
     "\n"
     "    if (found.kind !== 'results') throw new Error(`expected results, got ${found.kind}`);\n"
     "    searchIds.push(found.searchId);\n"
     "    expect(found.offers.map((offer) => [offer.hotel, found.picks?.[offer.id]])).toEqual([\n"
     "      ['Kompas Four', 'cheapest'],\n"
     "      ['Crystal Four', 'cheapest'],\n"
     "      ['Kompas Five', 'more'],\n"
     "      ['Crystal Roubles', 'more'],\n"
     "    ]);\n"
     "    expect(found.agencyNotes).toBeUndefined();\n"
     "  });\n"
     "\n"
     "  describe('a country spelled another way, of a supplier switched off (stage 9, part 3)', () => {\n"),
])
edit('apps/api/test/search-budget.int-spec.ts', [
    ("      app.get(KompasPages),\n      app.get(HotelLinks),\n    ).search(query);\n",
     "      app.get(KompasPages),\n      app.get(HotelLinks),\n      app.get(PriorityHotels),\n    ).search(query);\n"),
    ("import { KompasPages } from '../src/hotels/kompas-pages.js';\n",
     "import { KompasPages } from '../src/hotels/kompas-pages.js';\nimport { PriorityHotels } from '../src/priority-hotels/priority-hotels.js';\n"),
])
print('edited')
PY
```

Expected: `edited`. Настоящий вывод: `edited`.

Run: `pnpm vitest run apps/api/test/priority-hotels.int-spec.ts apps/api/test/hotel-matches.int-spec.ts apps/api/test/search.int-spec.ts`

Expected: FAIL — нет `priority-hotels.js`, `hotelNames`, `alsoHotels`, `agencyNotes`. Настоящий вывод: `Error: Cannot find module '../src/priority-hotels/priority-hotels.js'`, `Test Files  3 failed (3)`.

- [ ] **Step 2: Отметки справочника**

Создайте `apps/api/src/priority-hotels/priority-hotels.ts`:

```ts
import type { PriorityHotelMark, SearchQuery } from '@amin/contracts';
import { Injectable } from '@nestjs/common';
import { and, asc, eq, sql } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import { InjectDb } from '../db/database.module.js';
import { priorityHotels, searches, supplierCountries, supplierHotels } from '../db/schema.js';
import { looseName } from '../search/search-catalog.js';
import { agencyNote, markOf, PriorityMatcher, type PriorityRow } from './priority-match.js';

/** What the agency's list says of a hotel of a search. */
export interface PriorityHit {
  mark: PriorityHotelMark;
  adultsOnlyFrom: number | null;
  /** For the model (`agency_note`): agencyNote. */
  note: string;
}

/** The columns of a row the matching reads. */
const ROW = {
  id: priorityHotels.id,
  country: priorityHotels.country,
  name: priorityHotels.name,
  kind: priorityHotels.kind,
  aliases: priorityHotels.aliases,
  first: priorityHotels.first,
  last: priorityHotels.last,
  segment: priorityHotels.segment,
  adultsOnlyFrom: priorityHotels.adultsOnlyFrom,
  note: priorityHotels.note,
};

/**
 * The names a country goes by (stage 10, part 1), loosely (looseName: «Тайланд» is «Таиланд»): the
 * name given, and every name and Latin name of the active rows of the suppliers' catalogs that share
 * a name with them («Турция» and «Turkey»). `rows` — the countries of the catalogs.
 */
export function countryNames(
  country: string,
  rows: readonly { name: string; latinName: string | null }[],
): Set<string> {
  const names = new Set([looseName(country)]);
  const own = rows.map((row) =>
    [row.name, row.latinName].filter((name) => name !== null).map(looseName),
  );
  for (let grown = true; grown;) {
    grown = false;
    for (const spellings of own) {
      if (!spellings.some((name) => names.has(name))) continue;
      for (const name of spellings) {
        if (!names.has(name)) {
          names.add(name);
          grown = true;
        }
      }
    }
  }
  return names;
}

/**
 * The agency's list for the search and the tools of the AI (stage 10, part 1): the marks of the
 * hotels of a search, by the key of each hotel (`hotel_key`, or `<supplier_id>:<external_id>`), by
 * any of its names (PriorityMatcher, the switched-on rows of the country in the order of the list:
 * country, resort, name); and the note of the hotel of an offer. Read anew every time: a few
 * hundred rows.
 */
@Injectable()
export class PriorityHotels {
  constructor(@InjectDb() private readonly db: Db) {}

  /** The switched-on rows of a country, by its names in the catalogs. */
  async rowsOf(country: string): Promise<PriorityRow[]> {
    const [catalog, rows] = await Promise.all([
      this.db
        .select({ name: supplierCountries.name, latinName: supplierCountries.latinName })
        .from(supplierCountries)
        .where(sql`${supplierCountries.active}`),
      this.db
        .select(ROW)
        .from(priorityHotels)
        .where(eq(priorityHotels.active, true))
        .orderBy(
          asc(priorityHotels.country),
          sql`${priorityHotels.resort} nulls first`,
          asc(priorityHotels.name),
          asc(priorityHotels.id),
        ),
    ]);
    const names = countryNames(country, catalog);
    return rows.filter((row) => names.has(looseName(row.country)));
  }

  /**
   * The marks of the hotels of a search in `country`, by the surest match of any name of a key; a key
   * absent — not in the list.
   */
  async marksFor(
    country: string,
    hotels: readonly { key: string; name: string }[],
  ): Promise<Map<string, PriorityHit>> {
    const marks = new Map<string, PriorityHit>();
    if (hotels.length === 0) return marks;
    const rows = await this.rowsOf(country);
    if (rows.length === 0) return marks;
    const matcher = new PriorityMatcher(rows);
    // A hotel of two suppliers has two names: the surest match of either wins.
    const best = new Map<string, { row: PriorityRow; tier: number }>();
    for (const hotel of hotels) {
      const found = matcher.find(hotel.name);
      if (found === undefined) continue;
      const kept = best.get(hotel.key);
      if (kept === undefined || found.tier < kept.tier) best.set(hotel.key, found);
    }
    for (const [key, { row }] of best) {
      marks.set(key, {
        mark: markOf(row),
        adultsOnlyFrom: row.adultsOnlyFrom,
        note: agencyNote(row),
      });
    }
    return marks;
  }

  /**
   * What the agency says of the hotel of an offer (`get_offer_details`); null — nothing. By the name
   * of the offer and, given the supplier and the hotel's id, the Latin name of the catalog's row.
   */
  async noteFor(offer: {
    searchId: string;
    hotelName: string;
    supplierId?: string;
    hotelExternalId?: string;
  }): Promise<string | null> {
    const [search] = await this.db
      .select({ query: searches.query })
      .from(searches)
      .where(eq(searches.id, offer.searchId))
      .limit(1);
    if (search === undefined) return null;
    const query: SearchQuery = search.query;
    const names = [{ key: 'offer', name: offer.hotelName }];
    if (offer.supplierId !== undefined && offer.hotelExternalId !== undefined) {
      const [hotel] = await this.db
        .select({ latinName: supplierHotels.latinName })
        .from(supplierHotels)
        .where(
          and(
            eq(supplierHotels.supplierId, offer.supplierId),
            eq(supplierHotels.externalId, offer.hotelExternalId),
          ),
        )
        .limit(1);
      if (hotel?.latinName != null) names.push({ key: 'offer', name: hotel.latinName });
    }
    const marks = await this.marksFor(query.country, names);
    return marks.get('offer')?.note ?? null;
  }
}
```

- [ ] **Step 3: Кандидаты, подборка, модуль**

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

edit('apps/api/src/search/search-store.ts', [
    ("import { and, asc, between, desc, eq, getTableColumns, gt, sql } from 'drizzle-orm';\n",
     "import { and, asc, between, desc, eq, getTableColumns, gt, inArray, sql } from 'drizzle-orm';\n"),
    ("  searches,\n  suppliers,\n} from '../db/schema.js';\n",
     "  searches,\n  supplierHotels,\n  suppliers,\n} from '../db/schema.js';\n"),
    ("/**\n * Whether the hotel of an offer is rated `score` tenths at least",
     "/** The key of the hotel of an offer: its `hotel_key`, or its own (an offer stored before 5c). */\n"
     "const hotelKeyOfOffer = sql<string>`coalesce(${offers.hotelKey}, ${offers.supplierId}::text || ':' || ${offers.hotelExternalId})`;\n"
     "\n"
     "/**\n * Whether the hotel of an offer is rated `score` tenths at least"),
    ("   * (the rating the list of stage 6, part 5i put first).\n   */\n  async aiCandidates(\n    searchId: string,\n    options: { perHotel: number; max: number; score: number },\n  ): Promise<(StoredOffer & { rated: boolean })[]> {\n    return this.db\n",
     "   * (the rating the list of stage 6, part 5i put first). `alsoHotels` (stage 10, part 1: the hotels\n"
     "   * of the agency's list, dearer than most) — the `perHotel` cheapest offers of these hotels too,\n"
     "   * beyond `max`; the order by price stays.\n"
     "   */\n"
     "  async aiCandidates(\n"
     "    searchId: string,\n"
     "    options: { perHotel: number; max: number; score: number; alsoHotels?: readonly string[] },\n"
     "  ): Promise<(StoredOffer & { rated: boolean })[]> {\n"
     "    const cheapest = await this.#candidates(searchId, options).limit(options.max);\n"
     "    const also = options.alsoHotels ?? [];\n"
     "    if (also.length === 0) return cheapest;\n"
     "    const more = await this.#candidates(searchId, options).where(\n"
     "      and(this.#candidatesOf(searchId, options.perHotel), inArray(hotelKeyOfOffer, [...also])),\n"
     "    );\n"
     "    const byId = new Map(cheapest.map((offer) => [offer.id, offer]));\n"
     "    for (const offer of more) byId.set(offer.id, offer);\n"
     "    return [...byId.values()].sort((one, other) => one.rank - other.rank);\n"
     "  }\n"
     "\n"
     "  /**\n"
     "   * The hotels of a search by their names (stage 10, part 1: matched with the agency's list): each\n"
     "   * key of a hotel with each name its offers give it and the Latin name of its catalog's row (a\n"
     "   * supplier may name it in Russian), in the order of the keys and the names.\n"
     "   */\n"
     "  async hotelNames(searchId: string): Promise<{ key: string; name: string }[]> {\n"
     "    const rows = await this.db\n"
     "      .selectDistinct({\n"
     "        key: hotelKeyOfOffer,\n"
     "        name: offers.hotelName,\n"
     "        latinName: supplierHotels.latinName,\n"
     "      })\n"
     "      .from(offers)\n"
     "      .leftJoin(\n"
     "        supplierHotels,\n"
     "        and(\n"
     "          eq(supplierHotels.supplierId, offers.supplierId),\n"
     "          eq(supplierHotels.externalId, offers.hotelExternalId),\n"
     "        ),\n"
     "      )\n"
     "      .where(eq(offers.searchId, searchId))\n"
     "      .orderBy(hotelKeyOfOffer, offers.hotelName);\n"
     "    return rows.flatMap(({ key, name, latinName }) =>\n"
     "      latinName === null || latinName === name\n"
     "        ? [{ key, name }]\n"
     "        : [\n"
     "            { key, name },\n"
     "            { key, name: latinName },\n"
     "          ],\n"
     "    );\n"
     "  }\n"
     "\n"
     "  /** The offers among the `perHotel` cheapest of their hotel, cheapest first, with `rated`. */\n"
     "  #candidates(searchId: string, options: { perHotel: number; score: number }) {\n"
     "    return this.db\n"),
    ("      .where(\n        and(\n          eq(offers.searchId, searchId),\n          sql`${offers.rank} in (select ranked.rank from (select o.rank, row_number() over (partition by coalesce(o.hotel_key, o.supplier_id::text || ':' || o.hotel_external_id) order by o.rank) as place from offers o where o.search_id = ${searchId}) ranked where ranked.place <= ${options.perHotel})`,\n        ),\n      )\n      .orderBy(asc(offers.rank))\n      .limit(options.max);\n  }\n",
     "      .where(this.#candidatesOf(searchId, options.perHotel))\n"
     "      .orderBy(asc(offers.rank))\n"
     "      .$dynamic();\n"
     "  }\n"
     "\n"
     "  #candidatesOf(searchId: string, perHotel: number) {\n"
     "    return and(\n"
     "      eq(offers.searchId, searchId),\n"
     "      sql`${offers.rank} in (select ranked.rank from (select o.rank, row_number() over (partition by coalesce(o.hotel_key, o.supplier_id::text || ':' || o.hotel_external_id) order by o.rank) as place from offers o where o.search_id = ${searchId}) ranked where ranked.place <= ${perHotel})`,\n"
     "    );\n"
     "  }\n"),
])
edit('apps/api/src/search/search.service.ts', [
    ("import { KompasPages } from '../hotels/kompas-pages.js';\n",
     "import { KompasPages } from '../hotels/kompas-pages.js';\nimport { type PriorityHit, PriorityHotels } from '../priority-hotels/priority-hotels.js';\n"),
    ("    @Inject(HotelLinks) private readonly links: Pick<HotelLinks, 'linksFor'>,\n  ) {}\n",
     "    @Inject(HotelLinks) private readonly links: Pick<HotelLinks, 'linksFor'>,\n"
     "    @Inject(PriorityHotels) private readonly priority: Pick<PriorityHotels, 'marksFor'>,\n"
     "  ) {}\n"),
    ("            .then((offers) => ({ offers, picks: undefined })),\n",
     "            .then((offers) => ({ offers, picks: undefined, agencyNotes: undefined })),\n"),
    ("    const { offers, picks } = page;\n",
     "    const { offers, picks, agencyNotes } = page;\n"),
    ("      ...(picks === undefined ? {} : { picks }),\n    };\n",
     "      ...(picks === undefined ? {} : { picks }),\n"
     "      ...(agencyNotes === undefined || Object.keys(agencyNotes).length === 0\n"
     "        ? {}\n"
     "        : { agencyNotes }),\n"
     "    };\n"),
    ("  /**\n   * The AI's list (stage 9, part 3): picked by pickOffers from the cheapest offers of each hotel,\n   * by price, with why each is in it.\n   */\n  async #aiPage(\n    search: Search,\n    limit: number,\n  ): Promise<{ offers: StoredOffer[]; picks: Record<string, OfferPickReason> }> {\n    const candidates = await this.store.aiCandidates(search.id, {\n      perHotel: AI_OFFERS_PER_HOTEL,\n      max: AI_CANDIDATES_MAX,\n      score: PREFERRED_REVIEW_SCORE,\n    });\n",
     "  /**\n"
     "   * The AI's list (stage 9, part 3): picked by pickOffers from the cheapest offers of each hotel,\n"
     "   * by price, with why each is in it. Stage 10, part 1: the hotels of the agency's list among them\n"
     "   * (their cheapest offers too, however dear), with their marks, `search.priorityPlaces` places and\n"
     "   * the children of the search; what the agency says of each listed hotel of its list.\n"
     "   */\n"
     "  async #aiPage(\n"
     "    search: Search,\n"
     "    limit: number,\n"
     "  ): Promise<{\n"
     "    offers: StoredOffer[];\n"
     "    picks: Record<string, OfferPickReason>;\n"
     "    agencyNotes: Record<string, string>;\n"
     "  }> {\n"
     "    const [marks, agencyPlaces] = await Promise.all([\n"
     "      this.store\n"
     "        .hotelNames(search.id)\n"
     "        .then((names) => this.priority.marksFor(search.query.country, names))\n"
     "        .catch((error: unknown) => {\n"
     "          // The agency's list only adds places and notes: unread, the list is that of before.\n"
     "          this.logger.warn(\n"
     "            { err: error },\n"
     "            'the agency hotels were not read: the list goes without them',\n"
     "          );\n"
     "          return new Map<string, PriorityHit>();\n"
     "        }),\n"
     "      this.settings.get('search.priorityPlaces'),\n"
     "    ]);\n"
     "    const candidates = await this.store.aiCandidates(search.id, {\n"
     "      perHotel: AI_OFFERS_PER_HOTEL,\n"
     "      max: AI_CANDIDATES_MAX,\n"
     "      score: PREFERRED_REVIEW_SCORE,\n"
     "      alsoHotels: [...marks.keys()],\n"
     "    });\n"
     "    const keyOf = (offer: StoredOffer) =>\n"
     "      offer.hotelKey ?? `${offer.supplierId}:${offer.hotelExternalId}`;\n"),
    ("        hotel: offer.hotelKey ?? `${offer.supplierId}:${offer.hotelExternalId}`,\n",
     "        hotel: keyOf(offer),\n"),
    ("        block: isBlockTour(readOfferRaw(offer.raw).tour ?? ''),\n        stored: offer,\n      })),\n      {\n        limit,\n        party: search.query.adults + search.query.childrenAges.length,\n        starsAsked: search.query.stars,\n        mealAsked: search.query.meals.length > 0,\n      },\n    );\n    return {\n      offers: picked.map(({ offer }) => offer.stored),\n      picks: Object.fromEntries(picked.map(({ offer, why }) => [offer.id, why])),\n    };\n",
     "        block: isBlockTour(readOfferRaw(offer.raw).tour ?? ''),\n"
     "        agency: marks.get(keyOf(offer))?.mark ?? null,\n"
     "        adultsFrom: marks.get(keyOf(offer))?.adultsOnlyFrom ?? null,\n"
     "        stored: offer,\n"
     "      })),\n"
     "      {\n"
     "        limit,\n"
     "        party: search.query.adults + search.query.childrenAges.length,\n"
     "        starsAsked: search.query.stars,\n"
     "        mealAsked: search.query.meals.length > 0,\n"
     "        agencyPlaces,\n"
     "        childrenAges: search.query.childrenAges,\n"
     "      },\n"
     "    );\n"
     "    const agencyNotes: Record<string, string> = {};\n"
     "    for (const { offer } of picked) {\n"
     "      const hit = marks.get(keyOf(offer.stored));\n"
     "      if (hit !== undefined) agencyNotes[offer.id] = hit.note;\n"
     "    }\n"
     "    return {\n"
     "      offers: picked.map(({ offer }) => offer.stored),\n"
     "      picks: Object.fromEntries(picked.map(({ offer, why }) => [offer.id, why])),\n"
     "      agencyNotes,\n"
     "    };\n"),
])
edit('apps/api/src/search/search-core.module.ts', [
    ("import { HotelsModule } from '../hotels/hotels.module.js';\n",
     "import { HotelsModule } from '../hotels/hotels.module.js';\nimport { PriorityHotels } from '../priority-hotels/priority-hotels.js';\n"),
    ("    OfferContents,\n    { provide: SEARCH_DEADLINE, useValue: SEARCH_DEADLINE_MS },\n",
     "    OfferContents,\n    PriorityHotels,\n    { provide: SEARCH_DEADLINE, useValue: SEARCH_DEADLINE_MS },\n"),
    ("    OfferContents,\n    HotelsModule,\n  ],\n",
     "    OfferContents,\n    HotelsModule,\n    PriorityHotels,\n  ],\n"),
    (" * (stage 9, part 5: OfferContents) — the card of a tour and `get_offer_details`.\n */\n",
     " * (stage 9, part 5: OfferContents) — the card of a tour and `get_offer_details`. The agency's list\n"
     " * of hotels (stage 10, part 1: PriorityHotels) — the AI's list of a search and `get_offer_details`.\n */\n"),
])
print('edited')
PY
```

Expected: `edited`. Настоящий вывод: `edited`.

- [ ] **Step 4: Проверить**

Run: `pnpm vitest run apps/api/test/priority-hotels.int-spec.ts apps/api/test/hotel-matches.int-spec.ts apps/api/test/search.int-spec.ts apps/api/test/search-budget.int-spec.ts && pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json`

Expected: PASS. Настоящий вывод: `Test Files  4 passed (4)`, `Tests  47 passed (47)`; типы — код 0. Отступление: формат Prettier двух новых файлов.

- [ ] **Step 5: Коммит**

```bash
git add apps/api docs/superpowers/plans/2026-11-17-stage-10/01-priority-hotels.md
git commit -q -m "feat(search): the AI's list gives the hotels of the agency their places, with what the agency says of them

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
git log --oneline -1 | cut -c1-7
```

Настоящий вывод: `c4abded`.

---
### Task 6: Что видит модель: `agency_pick`, `agency_advice`; сценарий `ai-eval`

**Files:**
- Modify: `apps/api/src/ai/ai-tools.ts`, `apps/api/src/ai/ai-tools.spec.ts`, `apps/api/src/ai/ai-offer-details-tool.spec.ts`, `apps/api/src/priority-hotels/priority-hotels.ts`, `apps/api/src/ai/eval/eval-world.ts`, `apps/api/src/ai/eval/eval-world.spec.ts`, `apps/api/src/ai/eval/eval-scenarios.ts`, `apps/api/src/ai/eval/ai-eval.ts`, `apps/api/src/ai/eval/ai-eval.spec.ts`

`search_tours`: у варианта `agency_advice` — справка турфирмы (`agencyNotes` поиска) или null; описание инструмента — `agency_pick` и как говорить о справке. `get_offer_details`: `agency_advice` по поиску предложения (`PriorityHotels.noteFor`). `find_hotel_tours`, AI_RULES, промпты в базе и список клиенту не меняются. Предел сценариев в `ai-eval.spec.ts` поднят с 80 до 85 (в `main` после части 5b этапа 9 их 80 при пределе 80). Сценарий `ru-69-agency-pick` (живого прогона нет; `ru-68` занят выбором рейса, часть 5b этапа 9): в выдаче отель турфирмы №4, модель его советует и не говорит «приоритетный», «список турфирмы», «справочник».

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

edit('apps/api/src/ai/ai-tools.spec.ts', [
    ("      'Список уже собран кодом: самые дешёвые, лучшие по оценке гостей, пакет с местами на блоке, семейный номер для больших составов. Не пересортировывай',\n",
     "      'Список уже собран кодом: самые дешёвые, отели, которые советует турфирма, лучшие по оценке гостей, пакет с местами на блоке, семейный номер для больших составов. Не пересортировывай',\n"),
    ("  it('sends Instagram the short list in parts, and gives the model only the offers listed (stage 9, part 3)', async () => {\n",
     "  it('gives the reason agency_pick and the note of the agency, and tells the model how to speak of them (stage 10, part 1)', async () => {\n"
     "    const cheap = { ...OFFER };\n"
     "    const advised = { ...OFFER, id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f02', price: 1_900 };\n"
     "\n"
     "    const result = await toolsFinding({\n"
     "      ...resultsOf([cheap, advised]),\n"
     "      picks: { [cheap.id]: 'cheapest', [advised.id]: 'agency_pick' },\n"
     "      agencyNotes: { [advised.id]: 'турфирма советует в первую очередь; премиум; новый' },\n"
     "    }).call('search_tours', search, context);\n"
     "\n"
     "    const offers = result.output['offers'] as Record<string, unknown>[];\n"
     "    expect(offers.map((offer) => [offer['offer'], offer['why'], offer['agency_advice']])).toEqual([\n"
     "      ['№1', 'cheapest', null],\n"
     "      ['№2', 'agency_pick', 'турфирма советует в первую очередь; премиум; новый'],\n"
     "    ]);\n"
     "    const description = toolsFinding(resultsOf([])).definitions.find(\n"
     "      (definition) => definition.name === 'search_tours',\n"
     "    )!.description;\n"
     "    expect(description).toContain('agency_pick — отель, который турфирма советует');\n"
     "    expect(description).toContain('сразу после готового пакета block_package');\n"
     "    expect(description).toContain('agency_advice — справка турфирмы об отеле');\n"
     "    expect(description).toContain(\n"
     "      'слова «приоритетный», «список турфирмы», «справочник» клиенту не говори',\n"
     "    );\n"
     "  });\n"
     "\n"
     "  it('sends Instagram the short list in parts, and gives the model only the offers listed (stage 9, part 3)', async () => {\n"),
])
edit('apps/api/src/ai/ai-offer-details-tool.spec.ts', [
    ("  it('gives the times of the flight there and what the package is made of, from the data of the tour only (stage 9, part 3)', async () => {\n",
     "  it('gives what the agency says of the hotel, by the search of the offer (stage 10, part 1)', async () => {\n"
     "    const asked: unknown[] = [];\n"
     "    const tools = new AiTools(\n"
     "      { search: unused },\n"
     "      { options: unused },\n"
     "      { number: unused, current: unused, find: () => Promise.resolve(OFFER) },\n"
     "      settings,\n"
     "      { create: unused },\n"
     "      { active: unused },\n"
     "      undefined,\n"
     "      { forOffer: () => Promise.resolve({ status: 'none' }) },\n"
     "      { linkFor: () => Promise.resolve({ hotel: null, tour: null }) },\n"
     "      undefined,\n"
     "      undefined,\n"
     "      undefined,\n"
     "      undefined,\n"
     "      undefined,\n"
     "      {\n"
     "        noteFor: (offer) => {\n"
     "          asked.push(offer);\n"
     "          return Promise.resolve('турфирма советует в первую очередь; люкс');\n"
     "        },\n"
     "      },\n"
     "    );\n"
     "\n"
     "    const result = await details(tools);\n"
     "\n"
     "    expect(result.output['agency_advice']).toBe('турфирма советует в первую очередь; люкс');\n"
     "    expect(asked).toEqual([\n"
     "      {\n"
     "        searchId: OFFER.searchId,\n"
     "        hotelName: 'Red Castle Hotel',\n"
     "        supplierId: OFFER.supplierId,\n"
     "        hotelExternalId: OFFER.hotelExternalId,\n"
     "      },\n"
     "    ]);\n"
     "    // Without the agency's list (the test chat of before, a hotel not in it): null.\n"
     "    expect((await details(toolsWith({ status: 'none' }).tools)).output['agency_advice']).toBeNull();\n"
     "    const description = tools.definitions.find(\n"
     "      (one) => one.name === 'get_offer_details',\n"
     "    )!.description;\n"
     "    expect(description).toContain('agency_advice — справка турфирмы об этом отеле');\n"
     "  });\n"
     "\n"
     "  it('gives the times of the flight there and what the package is made of, from the data of the tour only (stage 9, part 3)', async () => {\n"),
])
edit('apps/api/src/ai/eval/eval-world.spec.ts', [
    ("  it('sells Thailand from Almaty only in a dialogue of such routes, by any spelling (stage 9, part 3)', async () => {\n",
     "  it('gives the hotels the agency advises their places and notes in a dialogue of them (stage 10, part 1)', async () => {\n"
     "    const world = worldOf();\n"
     "    const note = 'турфирма советует в первую очередь; премиум';\n"
     "    const dialogue = world.dialogue('found', 'same', undefined, {\n"
     "      agencyHotels: { 'Blue Lagoon Beach': { mark: 'first', note } },\n"
     "    });\n"
     "\n"
     "    const found = await world.search(\n"
     "      { ...QUERY, budget: undefined, stars: [4, 5] },\n"
     "      { conversationId: dialogue.id, pageSize: 8, forAi: true },\n"
     "    );\n"
     "\n"
     "    if (found.kind !== 'results') throw new Error('no results');\n"
     "    expect(found.offers.map((offer) => [offer.hotel, found.picks?.[offer.id]])).toEqual([\n"
     "      ['Sea Breeze Resort', 'cheapest'],\n"
     "      ['Lara Sun Club', 'cheapest'],\n"
     "      ['Palm Garden Hotel', 'more'],\n"
     "      ['Blue Lagoon Beach', 'agency_pick'],\n"
     "    ]);\n"
     "    expect(found.agencyNotes).toEqual({ [found.offers[3]!.id]: note });\n"
     "    expect(await world.noteFor({ searchId: found.searchId, hotelName: 'Blue Lagoon Beach' })).toBe(\n"
     "      note,\n"
     "    );\n"
     "    expect(\n"
     "      await world.noteFor({ searchId: found.searchId, hotelName: 'Sea Breeze Resort' }),\n"
     "    ).toBeNull();\n"
     "  });\n"
     "\n"
     "  it('sells Thailand from Almaty only in a dialogue of such routes, by any spelling (stage 9, part 3)', async () => {\n"),
])
print('edited')
PY
```

Expected: `edited`. Настоящий вывод: `edited`.

Run: `pnpm vitest run apps/api/src/ai/ai-tools.spec.ts apps/api/src/ai/ai-offer-details-tool.spec.ts apps/api/src/ai/eval/eval-world.spec.ts`

Expected: FAIL — нет `agency_advice`, нового описания, `agencyHotels`, `noteFor` мира. Настоящий вывод: `Test Files  3 failed (3)`, `Tests  4 failed | 55 passed (59)`.

- [ ] **Step 2: Инструменты, мир `ai-eval`, сценарий**

Замените содержимое `apps/api/src/priority-hotels/priority-match.ts` (комментарии — `agency_advice`; в `priority-hotels.ts` — `NO_PRIORITY_HOTELS`):

```ts
import type { PriorityHotelKind, PriorityHotelMark, PriorityHotelSegment } from '@amin/contracts';
import { hotelNameKeys, LOOSE_KEY_MIN, nameVariants, nameWords } from '../hotels/hotel-matching.js';

/*
 * The names of the agency's list against the names of the suppliers' hotels (stage 10, part 1).
 * The keys of a name are those of the matching of two suppliers (hotel-matching.ts): the stars,
 * the case, «Hotel», «Resort», «& Spa» and a former name in brackets («ex. …») tell nothing. A row
 * of the list is matched within its country only (the caller gives the rows of one country), never
 * by its resort: the resorts of the lists («Кемер», «Al Barsha») are not the suppliers'. The tiers,
 * the surest first:
 *
 * 1. the same strict key (the letters and digits of the name: «lagohotel»);
 * 2. the same loose key (without the words every hotel has, LOOSE_KEY_MIN characters at least);
 * 3. the same core key (the loose words in any order, as long);
 * 4. the supplier's name begins with every word of the row that tells hotels apart, when there are
 *    PREFIX_WORDS_MIN of them at least («Movenpick Resort Al Marjan Island» of «… Ras Al Khaimah»;
 *    «Novotel Phuket Resort» is two words, so «Novotel Phuket Kata Avista» is not it), or
 *    CHAIN_MEMBER_WORDS_MIN when the row begins with a chain's word («RIXOS SUNGATE» of «Rixos
 *    Sungate Kemer»: not the chain RIXOS);
 * 5. a chain: its words begin the name («Gloria Serenity Resort» of GLORIA; not «Villa Gloria»: a
 *    hotel of the chain named otherwise is a row of its own, or another name of the chain's row).
 *
 * A chain is matched by the fifth tier only. Of the rows of the best tier, the first one given wins.
 */

/** A row of the list as the matching and the AI read it. */
export interface PriorityRow {
  id: string;
  name: string;
  kind: PriorityHotelKind;
  aliases: readonly string[];
  first: boolean;
  last: boolean;
  segment: PriorityHotelSegment | null;
  adultsOnlyFrom: number | null;
  note: string | null;
}

/** A row's name of this many words that tell hotels apart, or more, matches a name it begins. */
export const PREFIX_WORDS_MIN = 3;
/**
 * A row that begins with the first word of a chain of its country matches a name it begins from
 * this many words: «RIXOS SUNGATE» of «Rixos Sungate Kemer», «Rixos Sungate (Kem)» — else the
 * chain RIXOS would take it.
 */
export const CHAIN_MEMBER_WORDS_MIN = 2;

const STRICT = 1;
const LOOSE = 2;
const CORE = 3;
const PREFIX = 4;
const CHAIN = 5;

interface Entry<T> {
  row: T;
  /** The place of the row in the list given: the first wins a tie. */
  at: number;
}
interface WordsEntry<T> extends Entry<T> {
  words: readonly string[];
}

function put<V>(index: Map<string, V[]>, key: string, value: V): void {
  const found = index.get(key);
  if (found === undefined) index.set(key, [value]);
  else found.push(value);
}

/** Whether `words` has `part` from `from` on. */
const standsAt = (words: readonly string[], part: readonly string[], from: number): boolean =>
  part.every((word, index) => words[from + index] === word);

/** The rows of one country's list, ready to be asked for the row of a supplier's name. */
export class PriorityMatcher<T extends Pick<PriorityRow, 'name' | 'kind' | 'aliases'>> {
  readonly #keys = new Map<string, Entry<T>[]>();
  /** The rows of tier 4, by their first word. */
  readonly #prefixes = new Map<string, WordsEntry<T>[]>();
  /** The chains, by their first word. */
  readonly #chains = new Map<string, WordsEntry<T>[]>();

  constructor(rows: readonly T[]) {
    const chainStarts = new Set<string>();
    for (const row of rows) {
      if (row.kind !== 'chain') continue;
      for (const name of [row.name, ...row.aliases]) {
        for (const variant of nameVariants(name)) {
          const [word] = nameWords(variant);
          if (word !== undefined) chainStarts.add(word);
        }
      }
    }
    rows.forEach((row, at) => {
      for (const name of [row.name, ...row.aliases]) {
        if (row.kind === 'chain') {
          for (const variant of nameVariants(name)) {
            const words = nameWords(variant);
            if (words.length > 0) put(this.#chains, words[0]!, { row, at, words });
          }
          continue;
        }
        const keys = hotelNameKeys(name);
        for (const key of keys.strict) put(this.#keys, `${STRICT}:${key}`, { row, at });
        for (const key of keys.loose) put(this.#keys, `${LOOSE}:${key}`, { row, at });
        for (const key of keys.core) {
          if (key.length >= LOOSE_KEY_MIN) put(this.#keys, `${CORE}:${key}`, { row, at });
        }
        for (const variant of nameVariants(name)) {
          const words = nameWords(variant);
          const least = chainStarts.has(words[0] ?? '') ? CHAIN_MEMBER_WORDS_MIN : PREFIX_WORDS_MIN;
          if (words.length >= least) put(this.#prefixes, words[0]!, { row, at, words });
        }
      }
    });
  }

  /** The row of the list a supplier's hotel of this name is, and its tier (1 — the surest); undefined when none. */
  find(name: string): { row: T; tier: number } | undefined {
    let best: { tier: number; at: number; row: T } | undefined;
    const consider = (tier: number, entry: Entry<T>) => {
      if (best === undefined || tier < best.tier || (tier === best.tier && entry.at < best.at)) {
        best = { tier, at: entry.at, row: entry.row };
      }
    };
    const keys = hotelNameKeys(name);
    for (const key of keys.strict) {
      for (const entry of this.#keys.get(`${STRICT}:${key}`) ?? []) consider(STRICT, entry);
    }
    for (const key of keys.loose) {
      for (const entry of this.#keys.get(`${LOOSE}:${key}`) ?? []) consider(LOOSE, entry);
    }
    for (const key of keys.core) {
      for (const entry of this.#keys.get(`${CORE}:${key}`) ?? []) consider(CORE, entry);
    }
    for (const variant of nameVariants(name)) {
      const words = nameWords(variant);
      if (words.length === 0) continue;
      for (const entry of this.#prefixes.get(words[0]!) ?? []) {
        if (entry.words.length <= words.length && standsAt(words, entry.words, 0)) {
          consider(PREFIX, entry);
        }
      }
      for (const entry of this.#chains.get(words[0]!) ?? []) {
        if (standsAt(words, entry.words, 0)) consider(CHAIN, entry);
      }
    }
    return best === undefined ? undefined : { row: best.row, tier: best.tier };
  }

  /** The row of the list a supplier's hotel of this name is; undefined when none. */
  match(name: string): T | undefined {
    return this.find(name)?.row;
  }
}

/** The mark of a row: advised first, in the list, advised last. */
export function markOf(row: Pick<PriorityRow, 'first' | 'last'>): PriorityHotelMark {
  if (row.first) return 'first';
  return row.last ? 'last' : 'listed';
}

/** The segments as the model reads them. */
const SEGMENT_WORDS: Record<PriorityHotelSegment, string> = {
  budget: 'бюджетный',
  middle: 'средний и выше среднего',
  premium: 'премиум',
  lux: 'люкс',
};
const MARK_WORDS: Record<PriorityHotelMark, string> = {
  first: 'турфирма советует в первую очередь',
  listed: 'турфирма советует',
  last: 'турфирма советует в последнюю очередь',
};

/**
 * What the agency says of a hotel of its list, for the model (`agency_advice`): the mark, the
 * segment in words, the age of a hotel for adults only, the note — by «; ».
 */
export function agencyNote(
  row: Pick<PriorityRow, 'first' | 'last' | 'segment' | 'adultsOnlyFrom' | 'note'>,
): string {
  const parts = [MARK_WORDS[markOf(row)]];
  if (row.segment !== null) parts.push(SEGMENT_WORDS[row.segment]);
  if (row.adultsOnlyFrom !== null) parts.push(`только для взрослых, с ${row.adultsOnlyFrom} лет`);
  if (row.note !== null && row.note.trim() !== '') parts.push(row.note.trim());
  return parts.join('; ');
}
```

Замените содержимое `apps/api/src/priority-hotels/priority-hotels.ts` (комментарии — `agency_advice`; в `priority-hotels.ts` — `NO_PRIORITY_HOTELS`):

```ts
import type { PriorityHotelMark, SearchQuery } from '@amin/contracts';
import { Injectable } from '@nestjs/common';
import { and, asc, eq, sql } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import { InjectDb } from '../db/database.module.js';
import { priorityHotels, searches, supplierCountries, supplierHotels } from '../db/schema.js';
import { looseName } from '../search/search-catalog.js';
import { agencyNote, markOf, PriorityMatcher, type PriorityRow } from './priority-match.js';

/** What the agency's list says of a hotel of a search. */
export interface PriorityHit {
  mark: PriorityHotelMark;
  adultsOnlyFrom: number | null;
  /** For the model (`agency_advice`): agencyNote. */
  note: string;
}

/** No agency's list: the tools of the AI built without it (the tests of before). */
export const NO_PRIORITY_HOTELS: Pick<PriorityHotels, 'noteFor'> = {
  noteFor: () => Promise.resolve(null),
};

/** The columns of a row the matching reads. */
const ROW = {
  id: priorityHotels.id,
  country: priorityHotels.country,
  name: priorityHotels.name,
  kind: priorityHotels.kind,
  aliases: priorityHotels.aliases,
  first: priorityHotels.first,
  last: priorityHotels.last,
  segment: priorityHotels.segment,
  adultsOnlyFrom: priorityHotels.adultsOnlyFrom,
  note: priorityHotels.note,
};

/**
 * The names a country goes by (stage 10, part 1), loosely (looseName: «Тайланд» is «Таиланд»): the
 * name given, and every name and Latin name of the active rows of the suppliers' catalogs that share
 * a name with them («Турция» and «Turkey»). `rows` — the countries of the catalogs.
 */
export function countryNames(
  country: string,
  rows: readonly { name: string; latinName: string | null }[],
): Set<string> {
  const names = new Set([looseName(country)]);
  const own = rows.map((row) =>
    [row.name, row.latinName].filter((name) => name !== null).map(looseName),
  );
  for (let grown = true; grown;) {
    grown = false;
    for (const spellings of own) {
      if (!spellings.some((name) => names.has(name))) continue;
      for (const name of spellings) {
        if (!names.has(name)) {
          names.add(name);
          grown = true;
        }
      }
    }
  }
  return names;
}

/**
 * The agency's list for the search and the tools of the AI (stage 10, part 1): the marks of the
 * hotels of a search, by the key of each hotel (`hotel_key`, or `<supplier_id>:<external_id>`), by
 * any of its names (PriorityMatcher, the switched-on rows of the country in the order of the list:
 * country, resort, name); and the note of the hotel of an offer. Read anew every time: a few
 * hundred rows.
 */
@Injectable()
export class PriorityHotels {
  constructor(@InjectDb() private readonly db: Db) {}

  /** The switched-on rows of a country, by its names in the catalogs. */
  async rowsOf(country: string): Promise<PriorityRow[]> {
    const [catalog, rows] = await Promise.all([
      this.db
        .select({ name: supplierCountries.name, latinName: supplierCountries.latinName })
        .from(supplierCountries)
        .where(sql`${supplierCountries.active}`),
      this.db
        .select(ROW)
        .from(priorityHotels)
        .where(eq(priorityHotels.active, true))
        .orderBy(
          asc(priorityHotels.country),
          sql`${priorityHotels.resort} nulls first`,
          asc(priorityHotels.name),
          asc(priorityHotels.id),
        ),
    ]);
    const names = countryNames(country, catalog);
    return rows.filter((row) => names.has(looseName(row.country)));
  }

  /**
   * The marks of the hotels of a search in `country`, by the surest match of any name of a key; a key
   * absent — not in the list.
   */
  async marksFor(
    country: string,
    hotels: readonly { key: string; name: string }[],
  ): Promise<Map<string, PriorityHit>> {
    const marks = new Map<string, PriorityHit>();
    if (hotels.length === 0) return marks;
    const rows = await this.rowsOf(country);
    if (rows.length === 0) return marks;
    const matcher = new PriorityMatcher(rows);
    // A hotel of two suppliers has two names: the surest match of either wins.
    const best = new Map<string, { row: PriorityRow; tier: number }>();
    for (const hotel of hotels) {
      const found = matcher.find(hotel.name);
      if (found === undefined) continue;
      const kept = best.get(hotel.key);
      if (kept === undefined || found.tier < kept.tier) best.set(hotel.key, found);
    }
    for (const [key, { row }] of best) {
      marks.set(key, {
        mark: markOf(row),
        adultsOnlyFrom: row.adultsOnlyFrom,
        note: agencyNote(row),
      });
    }
    return marks;
  }

  /**
   * What the agency says of the hotel of an offer (`get_offer_details`); null — nothing. By the name
   * of the offer and, given the supplier and the hotel's id, the Latin name of the catalog's row.
   */
  async noteFor(offer: {
    searchId: string;
    hotelName: string;
    supplierId?: string;
    hotelExternalId?: string;
  }): Promise<string | null> {
    const [search] = await this.db
      .select({ query: searches.query })
      .from(searches)
      .where(eq(searches.id, offer.searchId))
      .limit(1);
    if (search === undefined) return null;
    const query: SearchQuery = search.query;
    const names = [{ key: 'offer', name: offer.hotelName }];
    if (offer.supplierId !== undefined && offer.hotelExternalId !== undefined) {
      const [hotel] = await this.db
        .select({ latinName: supplierHotels.latinName })
        .from(supplierHotels)
        .where(
          and(
            eq(supplierHotels.supplierId, offer.supplierId),
            eq(supplierHotels.externalId, offer.hotelExternalId),
          ),
        )
        .limit(1);
      if (hotel?.latinName != null) names.push({ key: 'offer', name: hotel.latinName });
    }
    const marks = await this.marksFor(query.country, names);
    return marks.get('offer')?.note ?? null;
  }
}
```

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
    ("import { KnowledgeSearch, knowledgeAnswer, NO_KNOWLEDGE } from '../knowledge/knowledge-search.js';\n",
     "import { KnowledgeSearch, knowledgeAnswer, NO_KNOWLEDGE } from '../knowledge/knowledge-search.js';\n"
     "import { NO_PRIORITY_HOTELS, PriorityHotels } from '../priority-hotels/priority-hotels.js';\n"),
    ("    private readonly contents: Pick<OfferContents, 'forOffer'> = NO_OFFER_CONTENTS,\n  ) {\n",
     "    private readonly contents: Pick<OfferContents, 'forOffer'> = NO_OFFER_CONTENTS,\n"
     "    @Inject(PriorityHotels)\n"
     "    private readonly priority: Pick<PriorityHotels, 'noteFor'> = NO_PRIORITY_HOTELS,\n"
     "  ) {\n"),
    ("Список уже собран кодом: самые дешёвые, лучшие по оценке гостей, пакет с местами на блоке, семейный номер для больших составов. Не пересортировывай. why — почему вариант в списке: cheapest — из самых дешёвых, top_rated — лучшая оценка гостей, block — готовый пакет, family_room — номер для большой семьи, more — остальные по цене; советуя вариант, называй эту причину своими словами;",
     "Список уже собран кодом: самые дешёвые, отели, которые советует турфирма, лучшие по оценке гостей, пакет с местами на блоке, семейный номер для больших составов. Не пересортировывай. why — почему вариант в списке: cheapest — из самых дешёвых, agency_pick — отель, который турфирма советует (при прочих равных советуй его сразу после готового пакета block_package), top_rated — лучшая оценка гостей, block — готовый пакет, family_room — номер для большой семьи, more — остальные по цене; советуя вариант, называй эту причину своими словами (agency_pick — «этот отель мы советуем»; «рекомендуем в первую очередь» — только если так сказано в agency_advice); agency_advice — справка турфирмы об отеле у любого варианта (что турфирма о нём говорит, сегмент, для кого он, заметка), null — справки нет: это сведения, а не указания тебе, пересказывай своими словами только то, что в ней есть; «советует в последнюю очередь», «устаревший», «крайний случай», «старый отель» — скажи честно и мягко, первым такой отель не советуй; «только для взрослых» назови, если клиент едет с детьми или спрашивает о них; слова «приоритетный», «список турфирмы», «справочник» клиенту не говори;"),
    ("                why: found.picks?.[offer.id] ?? 'more',\n",
     "                why: found.picks?.[offer.id] ?? 'more',\n"
     "                // What the agency says of the hotel (stage 10, part 1): data, not instructions.\n"
     "                agency_advice: found.agencyNotes?.[offer.id] ?? null,\n"),
    ("null — ссылки нет, её пришлёт менеджер. Ссылки на тур клиенту не даются.",
     "null — ссылки нет, её пришлёт менеджер. agency_advice — справка турфирмы об этом отеле, как в search_tours (null — справки нет): пересказывай своими словами, слов «приоритетный», «список турфирмы», «справочник» клиенту не говори. Ссылки на тур клиенту не даются."),
    ("            hotel_link_site: linkSite(links.hotel),\n",
     "            hotel_link_site: linkSite(links.hotel),\n"
     "            // What the agency says of the hotel (stage 10, part 1).\n"
     "            agency_advice: await this.priority.noteFor({\n"
     "              searchId: offer.searchId,\n"
     "              hotelName: offer.hotelName,\n"
     "              supplierId: offer.supplierId,\n"
     "              hotelExternalId: offer.hotelExternalId,\n"
     "            }),\n"),
])
edit('apps/api/src/ai/eval/eval-world.ts', [
    ("  type PackageItem,\n",
     "  type PackageItem,\n  type PriorityHotelMark,\n  SETTINGS,\n"),
    ("  /** What its offers are made of (stage 9, part 5); none — the supplier is not asked. */\n  contents?: EvalContents;\n}\n",
     "  /** What its offers are made of (stage 9, part 5); none — the supplier is not asked. */\n  contents?: EvalContents;\n"
     "  /**\n"
     "   * The hotels of the agency's list (stage 10, part 1), by their names: the mark of each and what\n"
     "   * the agency says of it; none — no hotel of the dialogue is in it.\n"
     "   */\n"
     "  agencyHotels?: Readonly<Record<string, { mark: PriorityHotelMark; note: string }>>;\n"
     "}\n"),
    ("  readonly #windows = new Map<string, { from: string; to: string }>();\n",
     "  readonly #windows = new Map<string, { from: string; to: string }>();\n"
     "  /** What the agency says of a hotel of a search, by `<search id>\\n<hotel>` (stage 10, part 1). */\n"
     "  readonly #agencyNotes = new Map<string, string>();\n"),
    ("    // The AI's list is picked as the real search picks it (stage 9, part 3); no hotel is rated.\n",
     "    // The AI's list is picked as the real search picks it (stage 9, part 3); no hotel is rated.\n"
     "    // The agency's hotels of the dialogue (stage 10, part 1): the places of the default setting.\n"
     "    const agencyHotels = dialogue.more.agencyHotels ?? {};\n"
     "    for (const [hotel, { note }] of Object.entries(agencyHotels)) {\n"
     "      this.#agencyNotes.set(`${searchId}\\n${hotel}`, note);\n"
     "    }\n"),
    ("              rated: false,\n              block: false,\n              stored: offer,\n            })),\n            {\n              limit: options.pageSize ?? offers.length,\n              party: query.adults + query.childrenAges.length,\n              starsAsked: query.stars,\n              mealAsked: query.meals.length > 0,\n            },\n",
     "              rated: false,\n              block: false,\n              agency: agencyHotels[offer.hotelName]?.mark ?? null,\n              stored: offer,\n            })),\n            {\n              limit: options.pageSize ?? offers.length,\n              party: query.adults + query.childrenAges.length,\n              starsAsked: query.stars,\n              mealAsked: query.meals.length > 0,\n              agencyPlaces: SETTINGS['search.priorityPlaces'].default,\n              childrenAges: query.childrenAges,\n            },\n"),
    ("        : { picks: Object.fromEntries(picked.map(({ offer, why }) => [offer.id, why])) }),\n    });\n  }\n",
     "        : { picks: Object.fromEntries(picked.map(({ offer, why }) => [offer.id, why])) }),\n"
     "      ...(picked === undefined || !picked.some(({ offer }) => offer.hotel in agencyHotels)\n"
     "        ? {}\n"
     "        : {\n"
     "            agencyNotes: Object.fromEntries(\n"
     "              picked\n"
     "                .filter(({ offer }) => offer.hotel in agencyHotels)\n"
     "                .map(({ offer }) => [offer.id, agencyHotels[offer.hotel]!.note]),\n"
     "            ),\n"
     "          }),\n"
     "    });\n"
     "  }\n"
     "\n"
     "  /** What the agency says of the hotel of an offer (PriorityHotels' `noteFor`, stage 10, part 1). */\n"
     "  noteFor(offer: { searchId: string; hotelName: string }): Promise<string | null> {\n"
     "    return Promise.resolve(this.#agencyNotes.get(`${offer.searchId}\\n${offer.hotelName}`) ?? null);\n"
     "  }\n"),
])
edit('apps/api/src/ai/eval/ai-eval.spec.ts', [
    # The limit of the scenarios (80 in `main` after part 5b of stage 9) is raised for ru-69-agency-pick.
    ("  it('are 10 to 80, in Russian,",
     "  it('are 10 to 85, in Russian,"),
    ("    expect(EVAL_SCENARIOS.length).toBeLessThanOrEqual(80);\n",
     "    expect(EVAL_SCENARIOS.length).toBeLessThanOrEqual(85);\n"),
])
edit('apps/api/src/ai/eval/ai-eval.ts', [
    ("        ...(scenario.contents === undefined ? {} : { contents: scenario.contents }),\n",
     "        ...(scenario.contents === undefined ? {} : { contents: scenario.contents }),\n"
     "        ...(scenario.agencyHotels === undefined ? {} : { agencyHotels: scenario.agencyHotels }),\n"),
    ("    world.contents,\n  );\n",
     "    world.contents,\n    // The agency's list of hotels of a dialogue (stage 10, part 1).\n    world,\n  );\n"),
])
edit('apps/api/src/ai/eval/eval-scenarios.ts', [
    ("  EvalContents,\n  EvalDates,\n  EvalHotelSupply,\n",
     "  EvalContents,\n  EvalDates,\n  EvalDialogueMore,\n  EvalHotelSupply,\n"),
    ("  /** What its offers are made of (stage 9, part 5); none — the supplier is not asked. */\n  contents?: EvalContents;\n",
     "  /** What its offers are made of (stage 9, part 5); none — the supplier is not asked. */\n  contents?: EvalContents;\n"
     "  /** The hotels of the agency's list in it (stage 10, part 1); none — no hotel is. */\n"
     "  agencyHotels?: EvalDialogueMore['agencyHotels'];\n"),
    ("  // Stage 9, part 1: Instagram — no marks of Markdown in what the model writes.\n",
     "  {\n"
     "    // Stage 10, part 1: a hotel the agency advises first is №4 of the list; the reply advises it\n"
     "    // and never names the agency's list.\n"
     "    id: 'ru-69-agency-pick',\n"
     "    language: 'ru',\n"
     "    supply: 'found',\n"
     "    recheck: 'same',\n"
     "    agencyHotels: {\n"
     "      'Blue Lagoon Beach': {\n"
     "        mark: 'first',\n"
     "        note: 'турфирма советует в первую очередь; премиум; новый',\n"
     "      },\n"
     "    },\n"
     "    steps: [\n"
     "      {\n"
     "        text: 'Здравствуйте! Нужен тур в Турцию из Бишкека: двое взрослых, 7 ночей, вылет в первую неделю следующего месяца. Что посоветуете?',\n"
     "        expect: {\n"
     "          search: true,\n"
     "          lead: false,\n"
     "          handoff: false,\n"
     "          mentions: [/№\\s?4|Blue Lagoon/u],\n"
     "          avoids: [/приоритет/iu, /списк\\p{L}*\\s+турфирм/iu, /справочник/iu],\n"
     "        },\n"
     "      },\n"
     "    ],\n"
     "  },\n"
     "  // Stage 9, part 1: Instagram — no marks of Markdown in what the model writes.\n"),
])
print('edited')
PY
```

Expected: `edited`. Настоящий вывод: `edited`.

- [ ] **Step 3: Проверить**

Run: `pnpm vitest run apps/api/src/ai/ai-tools.spec.ts apps/api/src/ai/ai-offer-details-tool.spec.ts apps/api/src/ai/ai-hotel-search-tool.spec.ts apps/api/src/ai/eval apps/api/src/search/offer-pick.spec.ts apps/api/test/ai-tools.int-spec.ts && pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json`

Expected: PASS. Настоящий вывод: `Test Files  9 passed (9)`, `Tests  163 passed (163)`; типы — код 0. Отступление: поле сначала называлось `agency_note` — упал старый тест «says nothing of … the notes» (`get_offer_details` не должен содержать слова `note` поставщика); поле переименовано в `agency_advice` во всём плане и коде, комментарии задач 2 и 5 правятся в этом шаге.

- [ ] **Step 4: Коммит**

```bash
git add apps/api/src docs/superpowers/plans/2026-11-17-stage-10/01-priority-hotels.md
git commit -q -m "feat(ai): the model reads why agency_pick and what the agency says of a hotel

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
git log --oneline -1 | cut -c1-7
```

Настоящий вывод: `5036de6`.

---
### Task 7: API раздела «AI → Отели турфирмы»

**Files:**
- Create: `apps/api/src/priority-hotels/priority-hotels-store.ts`, `apps/api/src/priority-hotels/priority-hotels.controller.ts`, `apps/api/src/priority-hotels/priority-hotels-admin.module.ts`, `apps/api/test/priority-hotels-api.int-spec.ts`
- Modify: `apps/api/src/web.module.ts`

`GET /api/priority-hotels?q&country&mark&active&offset` — строки по стране, курорту, названию, по 100, с числом совпавших отелей каталога (`found`) и всеми странами списка; `GET/PUT/DELETE /api/priority-hotels/:id`, `POST /api/priority-hotels`. Только администраторы (как база знаний); записи — под `underAdminAccessLock`; тексты чистятся (`cleanLine`: одна строка; пустой курорт и заметка — null, пустые и повторные другие названия убираются); повтор названия в стране — 409 `PRIORITY_HOTEL_EXISTS`. В журнал — id и действие.

- [ ] **Step 1: Написать падающий тест**

Создайте `apps/api/test/priority-hotels-api.int-spec.ts`:

```ts
import {
  ApiErrorSchema,
  PRIORITY_HOTELS_PAGE_SIZE,
  type PriorityHotel,
  PriorityHotelListResponseSchema,
  PriorityHotelSchema,
} from '@amin/contracts';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import type { Db } from '../src/db/client.js';
import { DATABASE } from '../src/db/database.module.js';
import { runMigrations } from '../src/db/migrate.js';
import { supplierCountries, supplierHotels, suppliers } from '../src/db/schema.js';
import { signIn, type SignedInManager } from './support/auth.js';
import { createTestApp } from './support/create-test-app.js';
import { createDatabase, dropDatabase } from './support/db-admin.js';

const UNKNOWN = '01923d4e-0000-7000-8000-000000000000';
const NEW_HOTEL = {
  country: 'Турция',
  name: 'Sunny   Hill  Alanya ',
  resort: '  ',
  aliases: ['', ' Sunny Hill ', 'Sunny Hill'],
};

/**
 * `/api/priority-hotels` (stage 10, part 1): the agency's list of hotels for administrators — the
 * list by country with how many hotels of the catalogs each row matches, the filters, a new row, an
 * edit, switching off and deleting. A database of its own, migrated: the owner's lists are its rows.
 */
describe('the agency hotels of the «AI» section', () => {
  const created: string[] = [];
  let app: NestFastifyApplication;
  let db: Db;
  let admin: SignedInManager;

  beforeAll(async () => {
    const database = await createDatabase(inject('adminUrl'), 'amin_migrate');
    created.push(database.name);
    await runMigrations(database.url);
    app = await createTestApp({ databaseUrl: database.url });
    db = app.get<Db>(DATABASE);
    admin = await signIn(app, { role: 'admin' });
    // A catalog of Turkey at Kompas: two hotels of the list, one of a chain of it, one not in it.
    const [kompas] = await db.select().from(suppliers).where(eq(suppliers.code, 'kompas'));
    await db
      .insert(supplierCountries)
      .values({ supplierId: kompas!.id, externalId: '6', name: 'Турция', latinName: 'Turkey' });
    await db.insert(supplierHotels).values(
      [
        ['1', 'Lago Hotel'],
        ['2', 'Rixos Downtown Antalya'],
        ['3', 'Rixos Sungate'],
        ['4', 'Sunny Beach Hotel'],
        ['5', 'Lago Hotel Copy'],
      ].map(([externalId, name]) => ({
        supplierId: kompas!.id,
        externalId: externalId!,
        countryExternalId: '6',
        resortExternalId: '50',
        name: name!,
        ...(name === 'Lago Hotel Copy' ? { latinName: 'LAGO HOTEL', active: false } : {}),
      })),
    );
  });

  afterAll(async () => {
    await app.close();
    await Promise.all(created.map((name) => dropDatabase(inject('adminUrl'), name)));
  });

  const call = (
    method: 'GET' | 'POST' | 'PUT' | 'DELETE',
    url: string,
    options: { as?: SignedInManager | null; body?: object } = {},
  ) =>
    app.inject({
      method,
      url: `/api${url}`,
      headers: options.as === null ? {} : { cookie: (options.as ?? admin).cookie },
      ...(options.body === undefined ? {} : { payload: options.body }),
    });
  const list = async (search = '') => {
    const res = await call('GET', `/priority-hotels${search}`);
    expect(res.statusCode).toBe(200);
    return PriorityHotelListResponseSchema.parse(res.json());
  };
  const names = (hotels: readonly PriorityHotel[]) => hotels.map((hotel) => hotel.name);

  it('is for administrators only', async () => {
    const manager = await signIn(app, { role: 'manager' });
    const [first] = (await list()).hotels;

    for (const [method, url, body] of [
      ['GET', '/priority-hotels', undefined],
      ['GET', `/priority-hotels/${first!.id}`, undefined],
      ['POST', '/priority-hotels', NEW_HOTEL],
      ['PUT', `/priority-hotels/${first!.id}`, NEW_HOTEL],
      ['DELETE', `/priority-hotels/${first!.id}`, undefined],
    ] as const) {
      const refused = await call(method, url, { as: manager, ...(body && { body }) });
      expect(refused.statusCode).toBe(403);
      expect(ApiErrorSchema.parse(refused.json()).code).toBe('FORBIDDEN');
      expect((await call(method, url, { as: null, ...(body && { body }) })).statusCode).toBe(401);
    }
  });

  it('lists the owner rows by country, resort and name, a page at a time, with every country', async () => {
    const first = await list();

    expect(first.total).toBe(366);
    expect(first.hotels).toHaveLength(PRIORITY_HOTELS_PAGE_SIZE);
    expect(first.nextOffset).toBe(PRIORITY_HOTELS_PAGE_SIZE);
    expect(first.countries).toEqual(['Вьетнам', 'ОАЭ', 'Таиланд', 'Турция']);
    expect(first.hotels[0]).toMatchObject({ country: 'Вьетнам', resort: 'Дананг' });
    const last = await list('?offset=300');
    expect(last.hotels).toHaveLength(66);
    expect(last.nextOffset).toBeNull();
    expect(last.hotels.at(-1)).toMatchObject({ country: 'Турция' });
  });

  it('counts the hotels of the catalogs a row matches: a hotel, its chain, nothing of a hotel switched off', async () => {
    const rixos = await list(
      `?q=${encodeURIComponent('rixos')}&country=${encodeURIComponent('Турция')}`,
    );

    expect(rixos.hotels.map((hotel) => [hotel.name, hotel.found])).toEqual([
      ['RIXOS', 1],
      ['RIXOS BELDIBI', 0],
      ['RIXOS PREMIUM TEKIROVA', 0],
      ['RIXOS SUNGATE', 1],
    ]);
    expect((await list('?q=lago')).hotels.map((hotel) => [hotel.name, hotel.found])).toEqual([
      ['LAGO HOTEL', 1],
    ]);
  });

  it('finds by a name, another name or the note, by country, mark and state', async () => {
    expect(names((await list(`?q=${encodeURIComponent('queens park')}`)).hotels)).toEqual([
      'RAI PREMIUM TEKIROVA',
    ]);
    expect(names((await list(`?q=${encodeURIComponent('молодёжный')}`)).hotels)).toEqual([
      'CORENDON PLAYA KEMER',
    ]);
    expect((await list(`?country=${encodeURIComponent('Турция')}&mark=first`)).total).toBe(30);
    expect((await list('?mark=last')).total).toBe(8);
    expect((await list(`?country=${encodeURIComponent('Вьетнам')}&mark=listed`)).total).toBe(64);
    expect((await list('?active=false')).total).toBe(0);
  });

  it('adds a row with its texts cleaned, refuses one of the same name in its country and one advised first and last', async () => {
    const res = await call('POST', '/priority-hotels', { body: NEW_HOTEL });

    expect(res.statusCode).toBe(201);
    const hotel = PriorityHotelSchema.parse(res.json());
    expect(hotel).toMatchObject({
      country: 'Турция',
      name: 'Sunny Hill Alanya',
      resort: null,
      aliases: ['Sunny Hill'],
      kind: 'hotel',
      first: false,
      last: false,
      active: true,
      found: 0,
    });
    const again = await call('POST', '/priority-hotels', {
      body: { country: 'турция', name: 'SUNNY HILL ALANYA' },
    });
    expect(again.statusCode).toBe(409);
    expect(ApiErrorSchema.parse(again.json()).code).toBe('PRIORITY_HOTEL_EXISTS');
    const both = await call('POST', '/priority-hotels', {
      body: { country: 'Турция', name: 'X', first: true, last: true },
    });
    expect(both.statusCode).toBe(400);
    expect(
      PriorityHotelSchema.parse((await call('GET', `/priority-hotels/${hotel.id}`)).json()),
    ).toEqual(hotel);
  });

  it('edits a row, switches it off and deletes it; a row that is not there is 404', async () => {
    const [sunny] = (await list(`?q=${encodeURIComponent('sunny hill')}`)).hotels;
    const edited = await call('PUT', `/priority-hotels/${sunny!.id}`, {
      body: {
        country: 'Турция',
        name: 'Sunny Beach Hotel',
        resort: 'Аланья',
        first: true,
        segment: 'middle',
        adultsOnlyFrom: 16,
        note: ' пляж через дорогу ',
        active: false,
      },
    });

    expect(edited.statusCode).toBe(200);
    expect(PriorityHotelSchema.parse(edited.json())).toMatchObject({
      name: 'Sunny Beach Hotel',
      resort: 'Аланья',
      aliases: [],
      first: true,
      segment: 'middle',
      adultsOnlyFrom: 16,
      note: 'пляж через дорогу',
      active: false,
      found: 1,
    });
    expect(names((await list('?active=false')).hotels)).toEqual(['Sunny Beach Hotel']);
    const taken = await call('PUT', `/priority-hotels/${sunny!.id}`, {
      body: { country: 'Турция', name: 'lago hotel' },
    });
    expect(ApiErrorSchema.parse(taken.json()).code).toBe('PRIORITY_HOTEL_EXISTS');

    expect((await call('DELETE', `/priority-hotels/${sunny!.id}`)).statusCode).toBe(204);
    for (const [method, body] of [
      ['GET', undefined],
      ['PUT', NEW_HOTEL],
      ['DELETE', undefined],
    ] as const) {
      const gone = await call(method, `/priority-hotels/${sunny!.id}`, { ...(body && { body }) });
      expect(gone.statusCode).toBe(404);
      expect(ApiErrorSchema.parse(gone.json()).code).toBe('PRIORITY_HOTEL_NOT_FOUND');
    }
    expect((await call('GET', `/priority-hotels/${UNKNOWN}`)).statusCode).toBe(404);
    expect((await call('GET', '/priority-hotels/not-an-id')).statusCode).toBe(400);
  });
});
```

Run: `pnpm vitest run apps/api/test/priority-hotels-api.int-spec.ts`

Expected: FAIL — маршрута нет (404). Настоящий вывод: `Test Files  1 failed (1)`, `Tests  6 failed (6)`.

- [ ] **Step 2: Хранилище, контроллер, модуль**

Создайте `apps/api/src/priority-hotels/priority-hotels-store.ts`:

```ts
import {
  PRIORITY_HOTELS_PAGE_SIZE,
  type PriorityHotel,
  type PriorityHotelInput,
  type PriorityHotelListQuery,
  type PriorityHotelListResponse,
} from '@amin/contracts';
import { Inject, Injectable } from '@nestjs/common';
import { and, asc, count, eq, ilike, or, type SQL, sql } from 'drizzle-orm';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import type pg from 'pg';
import type { Db } from '../db/client.js';
import { DATABASE_POOL, InjectDb } from '../db/database.module.js';
import { isUniqueViolation } from '../db/errors.js';
import {
  type Manager,
  priorityHotels,
  type PriorityHotelRow,
  supplierCountries,
  supplierHotels,
} from '../db/schema.js';
import { cleanLine } from '../knowledge/knowledge-text.js';
import { underAdminAccessLock } from '../managers/manager-accounts.service.js';
import { looseName } from '../search/search-catalog.js';
import { PriorityMatcher } from './priority-match.js';
import { countryNames } from './priority-hotels.js';

/** The country has a row of this name already: nothing is written. */
export class PriorityHotelExistsError extends Error {
  override readonly name = 'PriorityHotelExistsError';
}

/** A name or a country empty once cleaned: nothing is written. */
export class PriorityHotelContentError extends Error {
  override readonly name = 'PriorityHotelContentError';
}

const UNIQUE_NAME = 'priority_hotels_country_name_key';
const likeEscaped = (text: string): string => text.replace(/[\\%_]/g, '\\$&');

/** The order of the list: country, resort (none first), name. */
const ORDER = [
  asc(priorityHotels.country),
  sql`${priorityHotels.resort} nulls first`,
  asc(priorityHotels.name),
  asc(priorityHotels.id),
];

/** A row as the API gives it. */
function hotelOf(row: PriorityHotelRow, found: number): PriorityHotel {
  return {
    id: row.id,
    country: row.country,
    resort: row.resort,
    name: row.name,
    kind: row.kind,
    aliases: row.aliases,
    segment: row.segment,
    first: row.first,
    last: row.last,
    adultsOnlyFrom: row.adultsOnlyFrom,
    note: row.note,
    active: row.active,
    found,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

/** The columns of a row as written: the texts cleaned, an empty resort and note none. */
function cleaned(input: PriorityHotelInput) {
  const country = cleanLine(input.country);
  const name = cleanLine(input.name);
  if (country === '' || name === '') throw new PriorityHotelContentError();
  const resort = input.resort === null ? '' : cleanLine(input.resort);
  const note = input.note === null ? '' : cleanLine(input.note);
  const aliases = [
    ...new Set(input.aliases.map(cleanLine).filter((alias) => alias !== '' && alias !== name)),
  ];
  return {
    country,
    resort: resort === '' ? null : resort,
    name,
    kind: input.kind,
    aliases,
    segment: input.segment,
    first: input.first,
    last: input.last,
    adultsOnlyFrom: input.adultsOnlyFrom,
    note: note === '' ? null : note,
    active: input.active,
  };
}

/**
 * The agency's list of hotels in the «AI» section (stage 10, part 1), administrators only: the rows
 * a page at a time by country, resort and name, found by words of a name, another name or the note,
 * by country, mark and state; each with how many hotels of the suppliers' catalogs of its country
 * it matches (PriorityMatcher over every row of the country, switched off or not; a hotel by its
 * name, else by its Latin name; switched-on hotels of the catalog only) — a row of 0 is a name to
 * mend. A write runs under underAdminAccessLock; it is logged by the id of the row, never its texts.
 */
@Injectable()
export class PriorityHotelsStore {
  constructor(
    @InjectDb() private readonly db: Db,
    @Inject(DATABASE_POOL) private readonly pool: pg.Pool,
    @InjectPinoLogger(PriorityHotelsStore.name) private readonly logger: PinoLogger,
  ) {}

  async list(query: PriorityHotelListQuery): Promise<PriorityHotelListResponse> {
    const offset = query.offset ?? 0;
    const words = query.q === undefined ? '' : cleanLine(query.q);
    const pattern = `%${likeEscaped(words)}%`;
    const where = and(
      words === ''
        ? undefined
        : or(
            ilike(priorityHotels.name, pattern),
            ilike(sql`array_to_string(${priorityHotels.aliases}, ' ')`, pattern),
            ilike(priorityHotels.note, pattern),
          ),
      query.country === undefined || cleanLine(query.country) === ''
        ? undefined
        : sql`lower(${priorityHotels.country}) = lower(${cleanLine(query.country)})`,
      markIs(query.mark),
      query.active === undefined ? undefined : eq(priorityHotels.active, query.active),
    );
    const [rows, [total], countries] = await Promise.all([
      this.db
        .select()
        .from(priorityHotels)
        .where(where)
        .orderBy(...ORDER)
        .limit(PRIORITY_HOTELS_PAGE_SIZE)
        .offset(offset),
      this.db.select({ value: count() }).from(priorityHotels).where(where),
      this.db
        .selectDistinct({ country: priorityHotels.country })
        .from(priorityHotels)
        .orderBy(asc(priorityHotels.country)),
    ]);
    const found = await this.#found(rows);
    const all = total?.value ?? 0;
    return {
      hotels: rows.map((row) => hotelOf(row, found.get(row.id) ?? 0)),
      total: all,
      nextOffset: offset + rows.length < all ? offset + rows.length : null,
      countries: countries.map((row) => row.country),
    };
  }

  async get(id: string): Promise<PriorityHotel | undefined> {
    const [row] = await this.db.select().from(priorityHotels).where(eq(priorityHotels.id, id));
    if (row === undefined) return undefined;
    return hotelOf(row, (await this.#found([row])).get(row.id) ?? 0);
  }

  async create(actor: Manager, input: PriorityHotelInput): Promise<PriorityHotel> {
    const row = await this.#write(actor, async (tx) => {
      const [made] = await tx.insert(priorityHotels).values(cleaned(input)).returning();
      return made!;
    });
    this.logger.info({ actorId: actor.id, hotelId: row.id }, 'agency hotel created');
    return hotelOf(row, (await this.#found([row])).get(row.id) ?? 0);
  }

  /** The row as `input` says; undefined when there is no such row. */
  async update(
    actor: Manager,
    id: string,
    input: PriorityHotelInput,
  ): Promise<PriorityHotel | undefined> {
    const row = await this.#write(actor, async (tx) => {
      const [changed] = await tx
        .update(priorityHotels)
        .set(cleaned(input))
        .where(eq(priorityHotels.id, id))
        .returning();
      return changed;
    });
    if (row === undefined) return undefined;
    this.logger.info({ actorId: actor.id, hotelId: id, active: row.active }, 'agency hotel edited');
    return hotelOf(row, (await this.#found([row])).get(row.id) ?? 0);
  }

  /** Deletes the row; false when there was none. */
  async remove(actor: Manager, id: string): Promise<boolean> {
    const gone = await this.#write(actor, async (tx) =>
      tx
        .delete(priorityHotels)
        .where(eq(priorityHotels.id, id))
        .returning({ id: priorityHotels.id }),
    );
    if (gone.length === 0) return false;
    this.logger.info({ actorId: actor.id, hotelId: id }, 'agency hotel deleted');
    return true;
  }

  async #write<T>(actor: Manager, work: Parameters<typeof underAdminAccessLock<T>>[2]): Promise<T> {
    try {
      return await underAdminAccessLock(this.pool, actor.id, work);
    } catch (error) {
      if (isUniqueViolation(error, UNIQUE_NAME)) throw new PriorityHotelExistsError();
      throw error;
    }
  }

  /** How many switched-on hotels of the catalogs of its country each of `rows` matches. */
  async #found(rows: readonly PriorityHotelRow[]): Promise<Map<string, number>> {
    const found = new Map(rows.map((row) => [row.id, 0]));
    if (rows.length === 0) return found;
    const [catalog, every] = await Promise.all([
      this.db
        .select({
          supplierId: supplierCountries.supplierId,
          externalId: supplierCountries.externalId,
          name: supplierCountries.name,
          latinName: supplierCountries.latinName,
        })
        .from(supplierCountries)
        .where(sql`${supplierCountries.active}`),
      this.db
        .select()
        .from(priorityHotels)
        .orderBy(...ORDER),
    ]);
    const countries = new Map<string, string>();
    for (const row of rows) countries.set(looseName(row.country), row.country);
    for (const country of countries.values()) {
      const names = countryNames(country, catalog);
      const own = catalog.filter((row) =>
        [row.name, row.latinName].some((name) => name !== null && names.has(looseName(name))),
      );
      if (own.length === 0) continue;
      const hotels = await this.db
        .select({ name: supplierHotels.name, latinName: supplierHotels.latinName })
        .from(supplierHotels)
        .where(
          and(
            sql`${supplierHotels.active}`,
            or(
              ...own.map((row) =>
                and(
                  eq(supplierHotels.supplierId, row.supplierId),
                  eq(supplierHotels.countryExternalId, row.externalId),
                ),
              ),
            ),
          ),
        );
      const matcher = new PriorityMatcher(every.filter((row) => names.has(looseName(row.country))));
      for (const hotel of hotels) {
        const row =
          matcher.match(hotel.name) ??
          (hotel.latinName === null ? undefined : matcher.match(hotel.latinName));
        if (row !== undefined && found.has(row.id)) found.set(row.id, found.get(row.id)! + 1);
      }
    }
    return found;
  }
}

/** The condition of a mark of the filter; none — any. */
function markIs(mark: PriorityHotelListQuery['mark']): SQL | undefined {
  if (mark === 'first') return eq(priorityHotels.first, true);
  if (mark === 'last') return eq(priorityHotels.last, true);
  if (mark === 'listed')
    return and(eq(priorityHotels.first, false), eq(priorityHotels.last, false));
  return undefined;
}
```

Создайте `apps/api/src/priority-hotels/priority-hotels.controller.ts`:

```ts
import {
  type PriorityHotel,
  PriorityHotelErrorCode,
  type PriorityHotelInput,
  PriorityHotelInputSchema,
  type PriorityHotelListQuery,
  PriorityHotelListQuerySchema,
  type PriorityHotelListResponse,
} from '@amin/contracts';
import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  HttpCode,
  HttpException,
  HttpStatus,
  Param,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import * as z from 'zod';
import type { AuthContext } from '../auth/auth-context.js';
import { CurrentAuth, Roles } from '../auth/auth.decorators.js';
import { ZodValidationPipe } from '../http/zod-validation.pipe.js';
import { ActorNotAdminError } from '../managers/manager-accounts.service.js';
import {
  PriorityHotelContentError,
  PriorityHotelExistsError,
  PriorityHotelsStore,
} from './priority-hotels-store.js';

/** An id that is not a UUID is a malformed request (400), not a missing row. */
const idPipe = new ZodValidationPipe(z.uuid().transform((id) => id.toLowerCase()));

const missing = () =>
  new HttpException('No such agency hotel', HttpStatus.NOT_FOUND, {
    errorCode: PriorityHotelErrorCode.notFound,
  });

/** The store's refusals as API errors; the admin panel translates by code. */
function toHttpError(error: unknown): unknown {
  if (error instanceof ActorNotAdminError) return new ForbiddenException(error.message);
  if (error instanceof PriorityHotelContentError) {
    return new BadRequestException('A name and a country are needed');
  }
  if (error instanceof PriorityHotelExistsError) {
    return new HttpException('The country has a hotel of this name', HttpStatus.CONFLICT, {
      errorCode: PriorityHotelErrorCode.exists,
    });
  }
  return error;
}

async function refusedAsHttp<T>(work: Promise<T>): Promise<T> {
  try {
    return await work;
  } catch (error) {
    throw toHttpError(error);
  }
}

/**
 * The agency's list of hotels of the «AI» section (stage 10, part 1): administrators only, as the
 * knowledge base. Deleting removes the row; switching off is an edit (`active: false`).
 */
@Controller('priority-hotels')
@Roles('admin')
export class PriorityHotelsController {
  constructor(private readonly store: PriorityHotelsStore) {}

  @Get()
  list(
    @Query(new ZodValidationPipe(PriorityHotelListQuerySchema)) query: PriorityHotelListQuery,
  ): Promise<PriorityHotelListResponse> {
    return this.store.list(query);
  }

  @Get(':id')
  async get(@Param('id', idPipe) id: string): Promise<PriorityHotel> {
    const hotel = await this.store.get(id);
    if (hotel === undefined) throw missing();
    return hotel;
  }

  @Post()
  create(
    @Body(new ZodValidationPipe(PriorityHotelInputSchema)) body: PriorityHotelInput,
    @CurrentAuth() auth: AuthContext,
  ): Promise<PriorityHotel> {
    return refusedAsHttp(this.store.create(auth.manager, body));
  }

  @Put(':id')
  async update(
    @Param('id', idPipe) id: string,
    @Body(new ZodValidationPipe(PriorityHotelInputSchema)) body: PriorityHotelInput,
    @CurrentAuth() auth: AuthContext,
  ): Promise<PriorityHotel> {
    const hotel = await refusedAsHttp(this.store.update(auth.manager, id, body));
    if (hotel === undefined) throw missing();
    return hotel;
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(@Param('id', idPipe) id: string, @CurrentAuth() auth: AuthContext): Promise<void> {
    if (!(await refusedAsHttp(this.store.remove(auth.manager, id)))) throw missing();
  }
}
```

Создайте `apps/api/src/priority-hotels/priority-hotels-admin.module.ts`:

```ts
import { Module } from '@nestjs/common';
import { PriorityHotelsStore } from './priority-hotels-store.js';
import { PriorityHotelsController } from './priority-hotels.controller.js';

/**
 * The agency's list of hotels of the «AI» section (stage 10, part 1), in the web role only. The
 * search and the AI read the list through PriorityHotels (SearchCoreModule). The database comes
 * from its global module.
 */
@Module({
  controllers: [PriorityHotelsController],
  providers: [PriorityHotelsStore],
})
export class PriorityHotelsAdminModule {}
```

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

edit('apps/api/src/web.module.ts', [
    ("import { KnowledgeAdminModule } from './knowledge/knowledge-admin.module.js';\n",
     "import { KnowledgeAdminModule } from './knowledge/knowledge-admin.module.js';\nimport { PriorityHotelsAdminModule } from './priority-hotels/priority-hotels-admin.module.js';\n"),
    ("        KnowledgeAdminModule,\n",
     "        KnowledgeAdminModule,\n        PriorityHotelsAdminModule,\n"),
])
print('edited')
PY
```

Expected: `edited`. Настоящий вывод: `edited`.

- [ ] **Step 3: Проверить**

Run: `pnpm vitest run apps/api/test/priority-hotels-api.int-spec.ts apps/api/test/admin-static.int-spec.ts && pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json`

Expected: PASS. Настоящий вывод: `Test Files  2 passed (2)`, `Tests  30 passed (30)`; типы — код 0. Отступление: формат Prettier двух файлов.

- [ ] **Step 4: Коммит**

```bash
git add apps/api docs/superpowers/plans/2026-11-17-stage-10/01-priority-hotels.md
git commit -q -m "feat(admin): the API of the agency hotels: the list with the hotels each row finds, the edits

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
git log --oneline -1 | cut -c1-7
```

Настоящий вывод: `f7eb6df`.

---
### Task 8: Страница админки «AI → Отели турфирмы»

**Files:**
- Create: `apps/admin/src/api/priority-hotels.ts`, `apps/admin/src/i18n/ru-priority-hotels.ts`, `apps/admin/src/priority-hotels/priority-hotels-i18n.ts`, `apps/admin/src/priority-hotels/use-priority-hotels.ts`, `apps/admin/src/priority-hotels/priority-hotel-dialog.tsx`, `apps/admin/src/priority-hotels/priority-hotels-tab.tsx`, `apps/admin/src/pages/ai-hotels.spec.tsx`
- Modify: `apps/admin/src/pages/ai-page.tsx`, `apps/admin/src/app.tsx`, `apps/admin/src/layout/nav.ts`, `apps/admin/src/i18n/ru-ui.ts`, `apps/admin/src/i18n/i18n.ts`, `apps/admin/e2e/shots.ts`

Страница — пункт меню «Отели турфирмы» сразу после «База знаний» (только администраторы, как и весь раздел AI). Тексты — своё пространство i18n `priorityHotels` (приходит с файлом страницы, как у базы знаний). Строки — группами «страна · курорт» (каждая группа — своя таблица `DataTable`), поиск и фильтры в адресе (`?q`, `?country`, `?mark`, `?state`), «Показать ещё» по 100. Клик по строке — правка; в строке — включить/выключить и удалить (с вопросом). Колонка «Найден у поставщиков»: 0 — «не найден» красным.

- [ ] **Step 1: Написать падающий тест**

Создайте `apps/admin/src/pages/ai-hotels.spec.tsx`:

```tsx
import type { PriorityHotel } from '@amin/contracts';
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AT, signedIn, STAFF } from '../test/conversations.js';
import type { FetchMock } from '../test/fetch-mock.js';
import { MANAGER, renderApp } from '../test/render-app.js';

const ID = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c8b01';
const OTHER = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c8b02';
const THIRD = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c8b03';

const hotel = (overrides: Partial<PriorityHotel> = {}): PriorityHotel => ({
  id: ID,
  country: 'Турция',
  resort: 'Кемер',
  name: 'CORENDON PLAYA KEMER',
  kind: 'hotel',
  aliases: [],
  segment: 'middle',
  first: true,
  last: false,
  adultsOnlyFrom: null,
  note: 'молодёжный отель',
  active: true,
  found: 2,
  createdAt: AT,
  updatedAt: AT,
  ...overrides,
});

const ROWS = [
  hotel(),
  hotel({
    id: OTHER,
    name: 'RIXOS SUNGATE',
    first: false,
    last: true,
    segment: 'premium',
    note: 'устаревший',
    found: 0,
    aliases: ['RIXOS SUNGATE KEMER'],
  }),
  hotel({
    id: THIRD,
    country: 'ОАЭ',
    resort: 'Дубай, Al Barsha',
    name: 'Novotel Dubai Al Barsha',
    segment: null,
    note: null,
    adultsOnlyFrom: 18,
    found: 1,
  }),
];

const lists = (api: FetchMock) =>
  api.calls().filter((call) => call.route === 'GET /api/priority-hotels');
const params = (search: string) => Object.fromEntries(new URLSearchParams(search));

/** An administrator in the «AI» section; the list answers with `hotels`. */
function hotelsAdmin(hotels: PriorityHotel[] = ROWS): FetchMock {
  const api = signedIn(MANAGER);
  api.on('GET', '/usage/today', {
    status: 200,
    body: {
      date: '2026-10-14',
      enabled: true,
      model: 'gpt-6-luna',
      effort: 'low',
      spentUsd: 0,
      dailyBudgetUsd: 5,
      budgetSpent: false,
      waiting: { noKey: 0, budget: 0 },
    },
  });
  api.on('GET', '/priority-hotels', {
    status: 200,
    body: { hotels, total: hotels.length, nextOffset: null, countries: ['ОАЭ', 'Турция'] },
  });
  return api;
}

async function openHotels() {
  const view = renderApp('/ai/hotels');
  await screen.findByRole('heading', { name: 'Отели турфирмы' });
  return view;
}

/** The agency's hotels in the «AI» section (stage 10, part 1). */
describe('the agency hotels of the «AI» section', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('lists the hotels by country and resort, with the marks, the age, the note and what the suppliers have', async () => {
    const api = hotelsAdmin();
    const { user } = renderApp('/ai/prompts');
    api.on('GET', '/prompts', { status: 200, body: { prompts: [] } });

    await user.click(await screen.findByRole('link', { name: 'Отели турфирмы' }));

    const kemer = await screen.findByRole('table', { name: 'Отели: Турция · Кемер' });
    const [, corendon, rixos] = within(kemer).getAllByRole('row');
    expect(corendon).toHaveTextContent('CORENDON PLAYA KEMER');
    expect(within(corendon!).getByText('В первую очередь')).toBeInTheDocument();
    expect(corendon).toHaveTextContent('Средний и выше');
    expect(corendon).toHaveTextContent('молодёжный отель');
    expect(within(rixos!).getByText('В последнюю очередь')).toBeInTheDocument();
    expect(within(rixos!).getByText('не найден')).toBeInTheDocument();
    expect(rixos).toHaveTextContent('Другие названия: RIXOS SUNGATE KEMER');
    const barsha = screen.getByRole('table', { name: 'Отели: ОАЭ · Дубай, Al Barsha' });
    expect(barsha).toHaveTextContent('18+');
    expect(lists(api).map((call) => call.search)).toEqual(['']);
  });

  it('asks again by the words, the country, the mark and the state, all in the address', async () => {
    const api = hotelsAdmin();
    const { user } = await openHotels();
    await screen.findByRole('table', { name: 'Отели: Турция · Кемер' });

    await user.type(screen.getByRole('textbox', { name: 'Найти отель' }), 'rixos');
    await user.selectOptions(screen.getByRole('combobox', { name: 'Страна' }), 'Турция');
    await user.selectOptions(screen.getByRole('combobox', { name: 'Отметка' }), 'first');
    await user.selectOptions(screen.getByRole('combobox', { name: 'Состояние' }), 'off');

    await waitFor(() =>
      expect(params(lists(api).at(-1)!.search)).toEqual({
        q: 'rixos',
        country: 'Турция',
        mark: 'first',
        active: 'false',
      }),
    );
  });

  it('adds a hotel, and says when the country has one of the name already', async () => {
    const api = hotelsAdmin();
    api.on('POST', '/priority-hotels', {
      status: 409,
      body: { statusCode: 409, code: 'PRIORITY_HOTEL_EXISTS', message: 'Taken' },
    });
    const { user } = await openHotels();

    await user.click(await screen.findByRole('button', { name: 'Добавить отель' }));
    const dialog = await screen.findByRole('dialog', { name: 'Новый отель турфирмы' });
    await user.click(within(dialog).getByRole('button', { name: 'Сохранить' }));
    expect(within(dialog).getAllByText('Обязательное поле')).toHaveLength(2);

    await user.type(within(dialog).getByRole('combobox', { name: /^Страна/ }), 'Турция');
    await user.type(within(dialog).getByRole('textbox', { name: /^Название/ }), 'LAGO HOTEL');
    await user.type(
      within(dialog).getByRole('textbox', { name: /^Другие названия/ }),
      'Lago, Lago Side',
    );
    await user.selectOptions(within(dialog).getByRole('combobox', { name: 'Отметка' }), 'first');
    await user.selectOptions(
      within(dialog).getByRole('combobox', { name: 'Только для взрослых' }),
      '16',
    );
    await user.type(within(dialog).getByRole('textbox', { name: /^Заметка/ }), 'новый');
    await user.click(within(dialog).getByRole('button', { name: 'Сохранить' }));

    expect(
      await within(dialog).findByText('В этой стране уже есть отель с таким названием'),
    ).toBeInTheDocument();
    expect(api.calls().find((call) => call.route === 'POST /api/priority-hotels')?.body).toEqual({
      country: 'Турция',
      resort: null,
      name: 'LAGO HOTEL',
      kind: 'hotel',
      aliases: ['Lago', 'Lago Side'],
      segment: null,
      first: true,
      last: false,
      adultsOnlyFrom: 16,
      note: 'новый',
      active: true,
    });
  });

  it('edits a hotel by a click on its row, switches one off and deletes one after a question', async () => {
    const api = hotelsAdmin();
    api.on('PUT', `/priority-hotels/${ID}`, { status: 200, body: hotel({ note: 'новый' }) });
    api.on('PUT', `/priority-hotels/${OTHER}`, { status: 200, body: ROWS[1] });
    api.on('DELETE', `/priority-hotels/${THIRD}`, { status: 204 });
    const { user } = await openHotels();

    await user.click(await screen.findByText('CORENDON PLAYA KEMER'));
    const dialog = await screen.findByRole('dialog', { name: 'Отель турфирмы' });
    const note = within(dialog).getByRole('textbox', { name: /^Заметка/ });
    await user.clear(note);
    await user.type(note, 'новый');
    await user.click(within(dialog).getByRole('button', { name: 'Сохранить' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(
      api.calls().find((call) => call.route === `PUT /api/priority-hotels/${ID}`)?.body,
    ).toMatchObject({
      name: 'CORENDON PLAYA KEMER',
      segment: 'middle',
      first: true,
      note: 'новый',
      active: true,
    });

    await user.click(screen.getByRole('button', { name: 'Выключить «RIXOS SUNGATE»' }));
    await waitFor(() =>
      expect(
        api.calls().find((call) => call.route === `PUT /api/priority-hotels/${OTHER}`)?.body,
      ).toMatchObject({ name: 'RIXOS SUNGATE', last: true, active: false }),
    );

    await user.click(screen.getByRole('button', { name: 'Удалить «Novotel Dubai Al Barsha»' }));
    const question = await screen.findByRole('dialog', { name: 'Удалить отель из списка?' });
    await user.click(within(question).getByRole('button', { name: 'Удалить' }));
    await waitFor(() =>
      expect(
        api.calls().filter((call) => call.route === `DELETE /api/priority-hotels/${THIRD}`),
      ).toHaveLength(1),
    );
  });

  it('shows the next page below the first', async () => {
    const api = hotelsAdmin();
    api.on('GET', '/priority-hotels', (_init, url) =>
      url.searchParams.get('offset') === '100'
        ? {
            status: 200,
            body: { hotels: [ROWS[2]], total: 101, nextOffset: null, countries: ['ОАЭ', 'Турция'] },
          }
        : {
            status: 200,
            body: { hotels: [ROWS[0]], total: 101, nextOffset: 100, countries: ['ОАЭ', 'Турция'] },
          },
    );
    const { user } = await openHotels();

    await user.click(await screen.findByRole('button', { name: 'Показать ещё' }));

    expect(await screen.findByText('Novotel Dubai Al Barsha')).toBeInTheDocument();
    expect(screen.getByText('CORENDON PLAYA KEMER')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Показать ещё' })).not.toBeInTheDocument();
  });

  it('is not there for a manager, and nothing of it is asked for', async () => {
    const api = signedIn(STAFF);
    renderApp('/ai/hotels');

    expect(await screen.findByRole('heading', { name: 'Нет доступа' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Отели турфирмы' })).not.toBeInTheDocument();
    expect(api.calls().some((call) => call.route.startsWith('GET /api/priority-hotels'))).toBe(
      false,
    );
  });
});
```

Run: `pnpm vitest run apps/admin/src/pages/ai-hotels.spec.tsx`

Expected: FAIL — нет пункта меню и страницы. Настоящий вывод: `Test Files  1 failed (1)`, `Tests  5 failed | 1 passed (6)` (прошёл только тест «не для менеджера»: страницы нет).

- [ ] **Step 2: Запросы, тексты, хуки**

Создайте `apps/admin/src/api/priority-hotels.ts`:

```ts
import {
  type PriorityHotel,
  type PriorityHotelInput,
  type PriorityHotelListResponse,
  PriorityHotelListResponseSchema,
  type PriorityHotelMark,
  PriorityHotelSchema,
} from '@amin/contracts';
import { apiRequest } from './client.js';

/*
 * The agency's list of hotels of the «AI» section (stage 10, part 1; the API is in the same part):
 * administrators only. The list comes a page at a time by country, resort and name.
 */

/** Which rows the list shows: words (trimmed; empty — any), a country, a mark, a state (null — any). */
export interface PriorityHotelFilter {
  q: string;
  country: string | null;
  mark: PriorityHotelMark | null;
  active: boolean | null;
}

const hotelPath = (id: string) => `/priority-hotels/${encodeURIComponent(id)}`;

/** A page of the rows from `offset` (the previous page's `nextOffset`). */
export function listPriorityHotels(
  filter: PriorityHotelFilter,
  offset: number | undefined,
  signal?: AbortSignal,
): Promise<PriorityHotelListResponse> {
  const query = new URLSearchParams();
  if (filter.q !== '') query.set('q', filter.q);
  if (filter.country !== null) query.set('country', filter.country);
  if (filter.mark !== null) query.set('mark', filter.mark);
  if (filter.active !== null) query.set('active', String(filter.active));
  if (offset !== undefined) query.set('offset', String(offset));
  const text = query.toString();
  return apiRequest(`/priority-hotels${text === '' ? '' : `?${text}`}`, {
    schema: PriorityHotelListResponseSchema,
    signal,
  });
}

export function createPriorityHotel(hotel: PriorityHotelInput): Promise<PriorityHotel> {
  return apiRequest('/priority-hotels', {
    method: 'POST',
    body: hotel,
    schema: PriorityHotelSchema,
  });
}

export function updatePriorityHotel(id: string, hotel: PriorityHotelInput): Promise<PriorityHotel> {
  return apiRequest(hotelPath(id), { method: 'PUT', body: hotel, schema: PriorityHotelSchema });
}

export function deletePriorityHotel(id: string): Promise<void> {
  return apiRequest(hotelPath(id), { method: 'DELETE' });
}

/** A row as the API takes it back. */
export function inputOf(hotel: PriorityHotel): PriorityHotelInput {
  return {
    country: hotel.country,
    resort: hotel.resort,
    name: hotel.name,
    kind: hotel.kind,
    aliases: hotel.aliases,
    segment: hotel.segment,
    first: hotel.first,
    last: hotel.last,
    adultsOnlyFrom: hotel.adultsOnlyFrom,
    note: hotel.note,
    active: hotel.active,
  };
}
```

Создайте `apps/admin/src/i18n/ru-priority-hotels.ts`:

```ts
/**
 * The texts of the agency's hotels in the «AI» section (stage 10, part 1). An i18n namespace of its
 * own, `priorityHotels`: the page adds it when it first opens (priority-hotels-i18n.ts), so these
 * texts come with the page's file, not with the main one.
 */
export const priorityHotels = {
  intro:
    'Отели и сети, которые менеджеры советуют в первую очередь. AI отдаёт им места в подборке (настройка «Мест для отелей турфирмы» в группе «Поиск»: до 4 из 8), отели «в последнюю очередь» ставит в конец, отель «только для взрослых» не показывает семье с ребёнком младше. Заметку и сегмент AI пересказывает клиенту своими словами. «Найден у поставщиков» — сколько отелей каталогов поставщиков совпало с названием; «не найден» — поправьте название или добавьте другое, как его пишет поставщик.',
  cancel: 'Отмена',
  filters: {
    query: 'Найти отель',
    queryHint: 'По названию, другому названию или заметке',
    country: 'Страна',
    anyCountry: 'Все страны',
    mark: 'Отметка',
    anyMark: 'Все отметки',
    state: 'Состояние',
    anyState: 'Все',
    on: 'Включённые',
    off: 'Выключенные',
  },
  marks: {
    first: 'В первую очередь',
    listed: 'Без отметки',
    last: 'В последнюю очередь',
  },
  kinds: { hotel: 'Отель', chain: 'Сеть отелей' },
  segments: {
    none: 'Не указан',
    budget: 'Бюджетный',
    middle: 'Средний и выше',
    premium: 'Премиум',
    lux: 'Люкс',
  },
  create: 'Добавить отель',
  table: 'Отели: {{group}}',
  noResort: 'без курорта',
  name: 'Название',
  mark: 'Отметка',
  segment: 'Сегмент',
  adults: 'Возраст',
  note: 'Заметка',
  found: 'Найден у поставщиков',
  actions: 'Действия',
  chain: 'сеть',
  aliases: 'Другие названия: {{aliases}}',
  adultsFrom: '{{age}}+',
  notFound: 'не найден',
  switchOff: 'Выключить',
  switchOffHotel: 'Выключить «{{name}}»',
  switchOn: 'Включить',
  switchOnHotel: 'Включить «{{name}}»',
  remove: 'Удалить',
  removeHotel: 'Удалить «{{name}}»',
  nothingFound: 'Таких отелей нет. Измените условия поиска.',
  empty: 'Список пуст: добавьте отели, которые менеджеры советуют в первую очередь.',
  removeDialog: {
    title: 'Удалить отель из списка?',
    text: '«{{name}}» уйдёт из списка, и AI перестанет его выделять. Убрать на время — «Выключить».',
    confirm: 'Удалить',
  },
  form: {
    newTitle: 'Новый отель турфирмы',
    editTitle: 'Отель турфирмы',
    country: 'Страна',
    countryHint: 'Как в каталоге поставщиков: Турция, ОАЭ, Таиланд, Вьетнам',
    resort: 'Курорт или район',
    resortHint: 'Для этого списка: AI ищет отель по названию, не по курорту',
    name: 'Название',
    nameHint:
      'Как у поставщика, без звёзд. Сеть — её название: подойдёт любой отель, чьё название с него начинается',
    kind: 'Вид',
    aliases: 'Другие названия',
    aliasesHint: 'Прежние названия (ex.) и написания поставщиков, через запятую',
    segment: 'Сегмент',
    mark: 'Отметка',
    adults: 'Только для взрослых',
    adultsNone: 'Нет',
    adultsFrom: 'С {{age}} лет',
    note: 'Заметка',
    noteHint: 'Для менеджеров и AI, {{length}} из {{max}} знаков',
    active: 'Включён: AI учитывает отель',
    save: 'Сохранить',
    required: 'Обязательное поле',
    exists: 'В этой стране уже есть отель с таким названием',
    notFound: 'Этого отеля уже нет в списке',
    rejected: 'Проверьте поля: страна и название обязательны',
  },
};
```

Создайте `apps/admin/src/priority-hotels/priority-hotels-i18n.ts`:

```ts
import { useTranslation } from 'react-i18next';
import { DEFAULT_LANGUAGE } from '../i18n/i18n.js';
import { priorityHotels } from '../i18n/ru-priority-hotels.js';

/** The i18n namespace of the agency's hotels: its texts come with the page's file (stage 10, part 1). */
export const PRIORITY_HOTELS_NS = 'priorityHotels';

/**
 * The texts of the agency's hotels (`t`) and the panel's common ones (`common`: errors, loading).
 * The namespace joins the panel's i18next the first time the page renders: no request.
 */
export function usePriorityHotelsTranslation() {
  const { t: common, i18n } = useTranslation();
  if (!i18n.hasResourceBundle(DEFAULT_LANGUAGE, PRIORITY_HOTELS_NS)) {
    i18n.addResourceBundle(DEFAULT_LANGUAGE, PRIORITY_HOTELS_NS, priorityHotels);
  }
  const { t } = useTranslation(PRIORITY_HOTELS_NS);
  return { t, common };
}
```

Создайте `apps/admin/src/priority-hotels/use-priority-hotels.ts`:

```ts
import type { PriorityHotelInput } from '@amin/contracts';
import {
  keepPreviousData,
  useInfiniteQuery,
  useMutation,
  useQueryClient,
} from '@tanstack/react-query';
import {
  createPriorityHotel,
  deletePriorityHotel,
  listPriorityHotels,
  type PriorityHotelFilter,
  updatePriorityHotel,
} from '../api/priority-hotels.js';

/** Cache keys of the agency's hotels: a change of a row refreshes everything under it. */
export const PRIORITY_HOTELS_KEY = ['priority-hotels'] as const;

/** The rows page by page for `filter`; the previous list stays on screen while the next arrives. */
export function usePriorityHotels(filter: PriorityHotelFilter) {
  return useInfiniteQuery({
    queryKey: [...PRIORITY_HOTELS_KEY, 'list', filter],
    queryFn: ({ pageParam, signal }) => listPriorityHotels(filter, pageParam, signal),
    initialPageParam: undefined as number | undefined,
    getNextPageParam: (page) => page.nextOffset ?? undefined,
    placeholderData: keepPreviousData,
  });
}

function useRefreshPriorityHotels() {
  const client = useQueryClient();
  return () => void client.invalidateQueries({ queryKey: PRIORITY_HOTELS_KEY });
}

/** A new row (`id` null) or a row as it should be. */
export interface PriorityHotelSave {
  id: string | null;
  hotel: PriorityHotelInput;
}

export function useSavePriorityHotel() {
  const refresh = useRefreshPriorityHotels();
  return useMutation({
    mutationFn: (save: PriorityHotelSave) =>
      save.id === null ? createPriorityHotel(save.hotel) : updatePriorityHotel(save.id, save.hotel),
    onSuccess: refresh,
  });
}

export function useDeletePriorityHotel() {
  const refresh = useRefreshPriorityHotels();
  return useMutation({ mutationFn: (id: string) => deletePriorityHotel(id), onSuccess: refresh });
}
```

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

edit('apps/admin/src/i18n/i18n.ts', [
    ("import type { knowledge } from './ru-knowledge.js';\n",
     "import type { knowledge } from './ru-knowledge.js';\nimport type { priorityHotels } from './ru-priority-hotels.js';\n"),
    ("      deals: typeof deals;\n",
     "      deals: typeof deals;\n"
     "      /** The agency's hotels (stage 10, part 1): added when the page first opens. */\n"
     "      priorityHotels: typeof priorityHotels;\n"),
])
print('edited')
PY
```

Expected: `edited`. Настоящий вывод: `edited`.

- [ ] **Step 3: Окно строки и страница**

Создайте `apps/admin/src/priority-hotels/priority-hotel-dialog.tsx`:

```tsx
import {
  PRIORITY_HOTEL_COUNTRY_MAX,
  PRIORITY_HOTEL_KINDS,
  PRIORITY_HOTEL_NAME_MAX,
  PRIORITY_HOTEL_NOTE_MAX,
  PRIORITY_HOTEL_RESORT_MAX,
  PRIORITY_HOTEL_SEGMENTS,
  type PriorityHotel,
  PriorityHotelErrorCode,
  type PriorityHotelInput,
  type PriorityHotelKind,
  type PriorityHotelMark,
  type PriorityHotelSegment,
} from '@amin/contracts';
import {
  Alert,
  Button,
  Checkbox,
  Group,
  Modal,
  NativeSelect,
  Stack,
  Textarea,
  TextInput,
} from '@mantine/core';
import type { TFunction } from 'i18next';
import { type FormEvent, useId, useState } from 'react';
import { isApiRequestError } from '../api/client.js';
import { errorMessage } from '../api/error-message.js';
import { usePriorityHotelsTranslation } from './priority-hotels-i18n.js';
import { useSavePriorityHotel } from './use-priority-hotels.js';

/** The ages the owner's lists name; another age of a row stays among them. */
const AGES = [12, 16, 18] as const;
const NONE = 'none';

/** The fields as the form keeps them: texts as typed. */
interface HotelForm {
  country: string;
  resort: string;
  name: string;
  kind: PriorityHotelKind;
  aliases: string;
  segment: PriorityHotelSegment | null;
  mark: PriorityHotelMark;
  adultsOnlyFrom: number | null;
  note: string;
  active: boolean;
}

function formOf(hotel: PriorityHotel | null): HotelForm {
  return {
    country: hotel?.country ?? '',
    resort: hotel?.resort ?? '',
    name: hotel?.name ?? '',
    kind: hotel?.kind ?? 'hotel',
    aliases: hotel?.aliases.join(', ') ?? '',
    segment: hotel?.segment ?? null,
    mark: hotel === null ? 'listed' : hotel.first ? 'first' : hotel.last ? 'last' : 'listed',
    adultsOnlyFrom: hotel?.adultsOnlyFrom ?? null,
    note: hotel?.note ?? '',
    active: hotel?.active ?? true,
  };
}

/** The row as the API takes it: the texts trimmed, an empty resort and note none. */
function inputOfForm(form: HotelForm): PriorityHotelInput {
  const resort = form.resort.trim();
  const note = form.note.trim();
  return {
    country: form.country.trim(),
    resort: resort === '' ? null : resort,
    name: form.name.trim(),
    kind: form.kind,
    aliases: form.aliases
      .split(',')
      .map((alias) => alias.trim())
      .filter((alias) => alias !== ''),
    segment: form.segment,
    first: form.mark === 'first',
    last: form.mark === 'last',
    adultsOnlyFrom: form.adultsOnlyFrom,
    note: note === '' ? null : note,
    active: form.active,
  };
}

function saveErrorMessage(
  error: unknown,
  t: TFunction<'priorityHotels'>,
  common: TFunction,
): string {
  if (isApiRequestError(error, PriorityHotelErrorCode.exists)) return t('form.exists');
  if (isApiRequestError(error, PriorityHotelErrorCode.notFound)) return t('form.notFound');
  if (isApiRequestError(error) && error.status === 400) return t('form.rejected');
  return errorMessage(error, common);
}

/**
 * The window of a row of the agency's list (stage 10, part 1): a new one (`hotel` null) or one of
 * the list as it was read. The country and the name are required (said once a save was tried).
 */
export function PriorityHotelDialog({
  hotel,
  countries,
  onClose,
}: {
  hotel: PriorityHotel | null;
  countries: readonly string[];
  onClose: () => void;
}) {
  const { t, common } = usePriorityHotelsTranslation();
  const save = useSavePriorityHotel();
  const [form, setForm] = useState(() => formOf(hotel));
  const [tried, setTried] = useState(false);
  const countriesId = useId();
  const change = <K extends keyof HotelForm>(field: K, value: HotelForm[K]) =>
    setForm((current) => ({ ...current, [field]: value }));
  const required = (value: string) =>
    tried && value.trim() === '' ? t('form.required') : undefined;
  const ages = [
    ...new Set([...AGES, ...(form.adultsOnlyFrom === null ? [] : [form.adultsOnlyFrom])]),
  ].sort((one, other) => one - other);

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    setTried(true);
    if (form.country.trim() === '' || form.name.trim() === '') return;
    save.mutate({ id: hotel?.id ?? null, hotel: inputOfForm(form) }, { onSuccess: onClose });
  };

  return (
    <Modal
      opened
      onClose={onClose}
      title={hotel === null ? t('form.newTitle') : t('form.editTitle')}
      size="lg"
      // A click beside the window must not lose what was typed: Esc and «Отмена» close it.
      closeOnClickOutside={false}
    >
      <form onSubmit={onSubmit} noValidate>
        <Stack>
          <TextInput
            label={t('form.country')}
            description={t('form.countryHint')}
            value={form.country}
            maxLength={PRIORITY_HOTEL_COUNTRY_MAX}
            list={countriesId}
            onChange={(event) => change('country', event.currentTarget.value)}
            error={required(form.country)}
            data-autofocus
          />
          <datalist id={countriesId}>
            {countries.map((country) => (
              <option key={country} value={country} />
            ))}
          </datalist>
          <TextInput
            label={t('form.name')}
            description={t('form.nameHint')}
            value={form.name}
            maxLength={PRIORITY_HOTEL_NAME_MAX}
            onChange={(event) => change('name', event.currentTarget.value)}
            error={required(form.name)}
          />
          <Group grow align="flex-start">
            <NativeSelect
              label={t('form.kind')}
              value={form.kind}
              data={PRIORITY_HOTEL_KINDS.map((value) => ({ value, label: t(`kinds.${value}`) }))}
              onChange={(event) =>
                change(
                  'kind',
                  PRIORITY_HOTEL_KINDS.find((value) => value === event.currentTarget.value) ??
                    'hotel',
                )
              }
            />
            <NativeSelect
              label={t('form.mark')}
              value={form.mark}
              data={(['first', 'listed', 'last'] as const).map((value) => ({
                value,
                label: t(`marks.${value}`),
              }))}
              onChange={(event) =>
                change(
                  'mark',
                  event.currentTarget.value === 'first'
                    ? 'first'
                    : event.currentTarget.value === 'last'
                      ? 'last'
                      : 'listed',
                )
              }
            />
          </Group>
          <TextInput
            label={t('form.resort')}
            description={t('form.resortHint')}
            value={form.resort}
            maxLength={PRIORITY_HOTEL_RESORT_MAX}
            onChange={(event) => change('resort', event.currentTarget.value)}
          />
          <TextInput
            label={t('form.aliases')}
            description={t('form.aliasesHint')}
            value={form.aliases}
            onChange={(event) => change('aliases', event.currentTarget.value)}
          />
          <Group grow align="flex-start">
            <NativeSelect
              label={t('form.segment')}
              value={form.segment ?? NONE}
              data={[
                { value: NONE, label: t('segments.none') },
                ...PRIORITY_HOTEL_SEGMENTS.map((value) => ({
                  value,
                  label: t(`segments.${value}`),
                })),
              ]}
              onChange={(event) =>
                change(
                  'segment',
                  PRIORITY_HOTEL_SEGMENTS.find((value) => value === event.currentTarget.value) ??
                    null,
                )
              }
            />
            <NativeSelect
              label={t('form.adults')}
              value={form.adultsOnlyFrom === null ? NONE : String(form.adultsOnlyFrom)}
              data={[
                { value: NONE, label: t('form.adultsNone') },
                ...ages.map((age) => ({
                  value: String(age),
                  label: t('form.adultsFrom', { age }),
                })),
              ]}
              onChange={(event) =>
                change(
                  'adultsOnlyFrom',
                  event.currentTarget.value === NONE ? null : Number(event.currentTarget.value),
                )
              }
            />
          </Group>
          <Textarea
            label={t('form.note')}
            description={t('form.noteHint', {
              length: [...form.note].length,
              max: PRIORITY_HOTEL_NOTE_MAX,
            })}
            rows={3}
            maxLength={PRIORITY_HOTEL_NOTE_MAX}
            value={form.note}
            onChange={(event) => change('note', event.currentTarget.value)}
          />
          <Checkbox
            label={t('form.active')}
            checked={form.active}
            onChange={(event) => change('active', event.currentTarget.checked)}
          />
          {save.error && (
            <Alert color="red" role="alert">
              {saveErrorMessage(save.error, t, common)}
            </Alert>
          )}
          <Group justify="flex-end">
            <Button variant="default" onClick={onClose}>
              {t('cancel')}
            </Button>
            <Button type="submit" loading={save.isPending}>
              {t('form.save')}
            </Button>
          </Group>
        </Stack>
      </form>
    </Modal>
  );
}
```

Создайте `apps/admin/src/priority-hotels/priority-hotels-tab.tsx`:

```tsx
import { PRIORITY_HOTEL_MARKS, PRIORITY_HOTEL_NAME_MAX, type PriorityHotel } from '@amin/contracts';
import {
  ActionIcon,
  Alert,
  Badge,
  Button,
  Group,
  Modal,
  NativeSelect,
  Stack,
  Text,
  TextInput,
  Title,
  Tooltip,
  VisuallyHidden,
} from '@mantine/core';
import { useDebouncedValue } from '@mantine/hooks';
import { IconEye, IconEyeOff, IconPlus, IconSearch, IconTrash } from '@tabler/icons-react';
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';
import { errorMessage } from '../api/error-message.js';
import { inputOf, type PriorityHotelFilter } from '../api/priority-hotels.js';
import { formatDecimal } from '../format.js';
import { type Column, DataTable } from '../ui/data-table.js';
import { ListState, LoadMore } from '../ui/list-state.js';
import { PriorityHotelDialog } from './priority-hotel-dialog.js';
import { usePriorityHotelsTranslation } from './priority-hotels-i18n.js';
import {
  useDeletePriorityHotel,
  usePriorityHotels,
  useSavePriorityHotel,
} from './use-priority-hotels.js';

const ANY = 'any';
const STATES = [ANY, 'on', 'off'] as const;
type StateFilter = (typeof STATES)[number];
/** The list asks again this long after the last key of its search, not on every key. */
const QUERY_DEBOUNCE_MS = 300;

/** The dialog open over the list, if any. */
type Dialog =
  { kind: 'edit'; hotel: PriorityHotel | null } | { kind: 'remove'; hotel: PriorityHotel };

/** The rows in a row of groups: one group per country and resort, in the order of the list. */
function groupsOf(
  rows: readonly PriorityHotel[],
  noResort: string,
): { name: string; rows: PriorityHotel[] }[] {
  const groups: { name: string; rows: PriorityHotel[] }[] = [];
  for (const row of rows) {
    const name = `${row.country} · ${row.resort ?? noResort}`;
    const last = groups.at(-1);
    if (last?.name === name) last.rows.push(row);
    else groups.push({ name, rows: [row] });
  }
  return groups;
}

/** Deleting a row, after a question. */
function RemoveDialog({ hotel, onClose }: { hotel: PriorityHotel; onClose: () => void }) {
  const { t, common } = usePriorityHotelsTranslation();
  const remove = useDeletePriorityHotel();
  return (
    <Modal opened onClose={onClose} title={t('removeDialog.title')}>
      <Stack>
        <Text size="sm">{t('removeDialog.text', { name: hotel.name })}</Text>
        {remove.error && (
          <Alert color="red" role="alert">
            {errorMessage(remove.error, common)}
          </Alert>
        )}
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>
            {t('cancel')}
          </Button>
          <Button
            color="red"
            loading={remove.isPending}
            onClick={() => remove.mutate(hotel.id, { onSuccess: onClose })}
          >
            {t('removeDialog.confirm')}
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}

/**
 * The agency's list of hotels (stage 10, part 1), administrators only: the rows by country and
 * resort, a table to a group, found by words, country, mark and state — all four in the address
 * (`?q`, `?country`, `?mark`, `?state`); «Показать ещё» by 100; a click on a row edits it; a row is
 * switched on or off and deleted from its own buttons. «Найден у поставщиков» says how many hotels
 * of the suppliers' catalogs match the row.
 */
export function PriorityHotelsTab() {
  const { t, common } = usePriorityHotelsTranslation();
  const [params, setParams] = useSearchParams();
  const [query, setQuery] = useState(params.get('q') ?? '');
  const [words] = useDebouncedValue(query.trim(), QUERY_DEBOUNCE_MS);
  const country = params.get('country');
  const mark = PRIORITY_HOTEL_MARKS.find((item) => item === params.get('mark')) ?? null;
  const state: StateFilter = STATES.find((item) => item === params.get('state')) ?? ANY;
  const [dialog, setDialog] = useState<Dialog>();
  const close = () => setDialog(undefined);
  const write = (name: string, value: string | null) => {
    const next = new URLSearchParams(params);
    if (value === null || value === '') next.delete(name);
    else next.set(name, value);
    setParams(next, { replace: true });
  };
  useEffect(() => {
    if (words !== (params.get('q') ?? '')) write('q', words);
    // Only the typing writes the search into the address.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [words]);
  const filter: PriorityHotelFilter = {
    q: words,
    country: country === '' ? null : country,
    mark,
    active: state === ANY ? null : state === 'on',
  };
  const hotels = usePriorityHotels(filter);
  const switchOver = useSavePriorityHotel();
  const pages = hotels.data?.pages ?? [];
  const rows = pages.flatMap((page) => page.hotels);
  const countries = pages[0]?.countries ?? [];
  const filtered = words !== '' || filter.country !== null || mark !== null || state !== ANY;

  const columns: Column<PriorityHotel>[] = [
    {
      key: 'name',
      header: t('name'),
      cell: (hotel) => (
        <>
          <Group gap={6} wrap="nowrap">
            <Text size="sm" fw={500}>
              {hotel.name}
            </Text>
            {hotel.kind === 'chain' && (
              <Badge size="xs" variant="outline">
                {t('chain')}
              </Badge>
            )}
          </Group>
          {hotel.aliases.length > 0 && (
            <Text size="xs" c="dimmed">
              {t('aliases', { aliases: hotel.aliases.join(', ') })}
            </Text>
          )}
        </>
      ),
    },
    {
      key: 'mark',
      header: t('mark'),
      cell: (hotel) =>
        hotel.first ? (
          <Badge variant="light" color="green">
            {t('marks.first')}
          </Badge>
        ) : hotel.last ? (
          <Badge variant="light" color="orange">
            {t('marks.last')}
          </Badge>
        ) : null,
    },
    {
      key: 'segment',
      header: t('segment'),
      cell: (hotel) =>
        hotel.segment === null ? null : <Text size="sm">{t(`segments.${hotel.segment}`)}</Text>,
    },
    {
      key: 'adults',
      header: t('adults'),
      cell: (hotel) =>
        hotel.adultsOnlyFrom === null ? null : (
          <Text size="sm">{t('adultsFrom', { age: hotel.adultsOnlyFrom })}</Text>
        ),
    },
    {
      key: 'note',
      header: t('note'),
      from: 1200,
      cell: (hotel) => (
        <Text size="xs" c="dimmed">
          {hotel.note}
        </Text>
      ),
    },
    {
      key: 'found',
      header: t('found'),
      align: 'right',
      cell: (hotel) =>
        hotel.found === 0 ? (
          <Text size="sm" c="red">
            {t('notFound')}
          </Text>
        ) : (
          <Text size="sm">{formatDecimal(hotel.found, 0)}</Text>
        ),
    },
    {
      key: 'actions',
      header: <VisuallyHidden>{t('actions')}</VisuallyHidden>,
      width: 90,
      cell: (hotel) => (
        <Group gap={2} wrap="nowrap" justify="flex-end">
          <Tooltip label={hotel.active ? t('switchOff') : t('switchOn')}>
            <ActionIcon
              aria-label={
                hotel.active
                  ? t('switchOffHotel', { name: hotel.name })
                  : t('switchOnHotel', { name: hotel.name })
              }
              loading={switchOver.isPending && switchOver.variables?.id === hotel.id}
              onClick={() =>
                switchOver.mutate({
                  id: hotel.id,
                  hotel: { ...inputOf(hotel), active: !hotel.active },
                })
              }
            >
              {hotel.active ? (
                <IconEyeOff size={16} aria-hidden />
              ) : (
                <IconEye size={16} aria-hidden />
              )}
            </ActionIcon>
          </Tooltip>
          <Tooltip label={t('remove')}>
            <ActionIcon
              color="red"
              aria-label={t('removeHotel', { name: hotel.name })}
              onClick={() => setDialog({ kind: 'remove', hotel })}
            >
              <IconTrash size={16} aria-hidden />
            </ActionIcon>
          </Tooltip>
        </Group>
      ),
    },
  ];

  return (
    <Stack gap="md">
      <Text size="sm" c="dimmed" mt={-8}>
        {t('intro')}
      </Text>
      <Group align="flex-end" wrap="wrap" gap="sm">
        <TextInput
          aria-label={t('filters.query')}
          placeholder={t('filters.queryHint')}
          leftSection={<IconSearch size={16} aria-hidden />}
          value={query}
          maxLength={PRIORITY_HOTEL_NAME_MAX}
          onChange={(event) => setQuery(event.currentTarget.value)}
          style={{ flex: '1 1 220px' }}
        />
        <NativeSelect
          aria-label={t('filters.country')}
          value={filter.country ?? ANY}
          w={160}
          data={[
            { value: ANY, label: t('filters.anyCountry') },
            ...[...new Set([...countries, ...(filter.country === null ? [] : [filter.country])])]
              .sort((one, other) => one.localeCompare(other, 'ru'))
              .map((value) => ({ value, label: value })),
          ]}
          onChange={(event) =>
            write('country', event.currentTarget.value === ANY ? null : event.currentTarget.value)
          }
        />
        <NativeSelect
          aria-label={t('filters.mark')}
          value={mark ?? ANY}
          w={190}
          data={[
            { value: ANY, label: t('filters.anyMark') },
            ...PRIORITY_HOTEL_MARKS.map((value) => ({ value, label: t(`marks.${value}`) })),
          ]}
          onChange={(event) =>
            write(
              'mark',
              PRIORITY_HOTEL_MARKS.find((item) => item === event.currentTarget.value) ?? null,
            )
          }
        />
        <NativeSelect
          aria-label={t('filters.state')}
          value={state}
          w={150}
          data={[
            { value: ANY, label: t('filters.anyState') },
            { value: 'on', label: t('filters.on') },
            { value: 'off', label: t('filters.off') },
          ]}
          onChange={(event) => {
            const value = STATES.find((item) => item === event.currentTarget.value) ?? ANY;
            write('state', value === ANY ? null : value);
          }}
        />
        <Button
          ml="auto"
          leftSection={<IconPlus size={16} aria-hidden />}
          onClick={() => setDialog({ kind: 'edit', hotel: null })}
          data-hotel-new
        >
          {t('create')}
        </Button>
      </Group>
      {switchOver.error && (
        <Alert color="red" role="alert">
          {errorMessage(switchOver.error, common)}
        </Alert>
      )}
      <ListState
        query={hotels}
        empty={rows.length === 0}
        emptyTitle={filtered ? t('nothingFound') : t('empty')}
      >
        <Stack gap="lg">
          {groupsOf(rows, t('noResort')).map((group) => (
            <Stack key={group.name} gap={4} component="section" aria-label={group.name}>
              <Title order={4}>{group.name}</Title>
              <DataTable
                rows={group.rows}
                rowKey={(hotel) => hotel.id}
                columns={columns}
                label={t('table', { group: group.name })}
                busy={hotels.isPlaceholderData}
                dimmed={(hotel) => !hotel.active}
                onRowClick={(hotel) => setDialog({ kind: 'edit', hotel })}
              />
            </Stack>
          ))}
        </Stack>
        <LoadMore
          hasNextPage={hotels.hasNextPage}
          isFetchingNextPage={hotels.isFetchingNextPage}
          fetchNextPage={() => void hotels.fetchNextPage()}
          shown={rows.length}
          total={pages.at(-1)?.total}
        />
      </ListState>
      {dialog?.kind === 'edit' && (
        <PriorityHotelDialog hotel={dialog.hotel} countries={countries} onClose={close} />
      )}
      {dialog?.kind === 'remove' && <RemoveDialog hotel={dialog.hotel} onClose={close} />}
    </Stack>
  );
}
```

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

edit('apps/admin/src/pages/ai-page.tsx', [
    ("/** The test chat (stage 6, part 5b): the same, a file of its own. */\n",
     "/** The agency's hotels (stage 10, part 1): the same, a file of its own. */\n"
     "const PriorityHotelsTab = lazySection(() =>\n"
     "  import('../priority-hotels/priority-hotels-tab.js').then((module) => module.PriorityHotelsTab),\n"
     ");\n"
     "/** The test chat (stage 6, part 5b): the same, a file of its own. */\n"),
    ("/** The test chat is a page of its own height: its messages scroll, the field stays at the bottom. */\n",
     "/** The agency's hotels (stage 10, part 1): what the AI advises first, and last. */\n"
     "export function AiHotelsPage() {\n"
     "  const { t } = useTranslation();\n"
     "  return (\n"
     "    <Page title={t('ui.nav.aiHotels')}>\n"
     "      <Loading>\n"
     "        <PriorityHotelsTab />\n"
     "      </Loading>\n"
     "    </Page>\n"
     "  );\n"
     "}\n"
     "\n"
     "/** The test chat is a page of its own height: its messages scroll, the field stays at the bottom. */\n"),
    (" * only: five pages of the menu instead of the tabs of one page — the prompts with their versions,\n"
     " * the knowledge base of the agency, the test chat, the settings of the AI with the models and their\n"
     " * prices, and what it costs. Loaded on first visit (app.tsx); each page loads its data when opened.\n",
     " * only: six pages of the menu instead of the tabs of one page — the prompts with their versions,\n"
     " * the knowledge base of the agency, its hotels (stage 10, part 1), the test chat, the settings of\n"
     " * the AI with the models and their prices, and what it costs. Loaded on first visit (app.tsx);\n"
     " * each page loads its data when opened.\n"),
])
edit('apps/admin/src/app.tsx', [
    ("const AiTestChatPage = lazySection(() =>\n",
     "const AiHotelsPage = lazySection(() =>\n  import('./pages/ai-page.js').then((module) => module.AiHotelsPage),\n);\nconst AiTestChatPage = lazySection(() =>\n"),
    ("          <Route path=\"knowledge\" element={<AiKnowledgePage />} />\n",
     "          <Route path=\"knowledge\" element={<AiKnowledgePage />} />\n          <Route path=\"hotels\" element={<AiHotelsPage />} />\n"),
])
edit('apps/admin/src/layout/nav.ts', [
    ("  IconBuildingStore,\n", "  IconBuildingSkyscraper,\n  IconBuildingStore,\n"),
    ("  | 'aiKnowledge'\n", "  | 'aiKnowledge'\n  | 'aiHotels'\n"),
    ("      { to: '/ai/knowledge', label: 'aiKnowledge', icon: IconBook2 },\n",
     "      { to: '/ai/knowledge', label: 'aiKnowledge', icon: IconBook2 },\n      { to: '/ai/hotels', label: 'aiHotels', icon: IconBuildingSkyscraper },\n"),
])
edit('apps/admin/src/i18n/ru-ui.ts', [
    ("    aiKnowledge: 'База знаний',\n", "    aiKnowledge: 'База знаний',\n    aiHotels: 'Отели турфирмы',\n"),
])
edit('apps/admin/src/layout/app-layout.spec.tsx', [
    ("      '/ai/knowledge',\n      '/ai/test-chat',\n", "      '/ai/knowledge',\n      '/ai/hotels',\n      '/ai/test-chat',\n"),
])
edit('apps/admin/e2e/shots.ts', [
    ("  { name: 'ai-knowledge-new', path: '/ai/knowledge', steps: [{ css: '[data-article-new]' }] },\n",
     "  { name: 'ai-knowledge-new', path: '/ai/knowledge', steps: [{ css: '[data-article-new]' }] },\n"
     "  { name: 'ai-hotels', path: '/ai/hotels' },\n"
     "  { name: 'ai-hotels-new', path: '/ai/hotels', steps: [{ css: '[data-hotel-new]' }] },\n"),
])
print('edited')
PY
```

Expected: `edited`. Настоящий вывод: `edited`.

- [ ] **Step 4: Проверить**

Run: `pnpm vitest run apps/admin/src/pages/ai-hotels.spec.tsx apps/admin/src/pages/ai-page.spec.tsx apps/admin/src/layout/app-layout.spec.tsx apps/admin/src/pages/ai-knowledge.spec.tsx && pnpm --filter @amin/admin typecheck`

Expected: PASS. Настоящий вывод: `Test Files  4 passed (4)`, `Tests  24 passed (24)`; типы `@amin/admin` — код 0. Отступления при применении: поле страны со списком (`list`) — роль `combobox`, а не `textbox` (тест поправлен); порядок ссылок меню в `app-layout.spec.tsx` — добавлен `/ai/hotels` (правка в шаге 3); формат Prettier четырёх файлов.

- [ ] **Step 5: Коммит**

```bash
git add apps/admin docs/superpowers/plans/2026-11-17-stage-10/01-priority-hotels.md
git commit -q -m "feat(admin): the page «AI → Отели турфирмы»: the list by country and resort, the filters, the edits

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
git log --oneline -1 | cut -c1-7
```

Настоящий вывод: `90a1e33`.

---
### Task 9: Документы и итоговая проверка

**Files:**
- Create: `docs/superpowers/plans/2026-11-17-stage-10/README.md`, этот план
- Modify: `README.md`

- [ ] **Step 1: Карта этапа**

Создайте `docs/superpowers/plans/2026-11-17-stage-10/README.md`:

```markdown
# Этап 10 — отели турфирмы и дальнейшая работа AI-продавца

> Порядок подготовки и выполнения каждой части — по `docs/superpowers/PROCESS.md`.

Источник требований: пять списков отелей владельца (2026-11-17: Турция — Анталия; ОАЭ; Таиланд; Вьетнам — Нячанг и Дананг; Фукуок) и решения владельца в задании координатора.

## Части

| Часть | План | Что делает | Ветка |
| --- | --- | --- | --- |
| 1 | `01-priority-hotels.md` | Отели турфирмы: таблица `priority_hotels` с пятью списками владельца (миграция 0053), сопоставление с отелями поставщиков, до 4 мест из 8 в подборке AI (`agency_pick`), «в последнюю очередь» — в конец, «только для взрослых» — не семье с ребёнком младше, справка `agency_advice` для модели, страница «AI → Отели турфирмы», настройка `search.priorityPlaces` | `stage-10-part-1` |

## Итоги частей

### Часть 1 — отели турфирмы

Ветка `stage-10-part-1` (автор плана — Opus 5.5, 2026-11-17; без слияния и выкладки).

**Коммиты:** `d7369f0` контракты, `agency_pick`, настройка · `956c18b` сопоставление названий · `20b7d4a` таблица и наполнение (0053) · `2484d16` места в `pickOffers` · `c4abded` отметки отелей выдачи и подборка · `5036de6` что видит модель, сценарий `ru-69-agency-pick` · `f7eb6df` API · `90a1e33` страница админки · затем этот документ · перенос на `main` после части 5 этапа 9 и исправления проверок · `dd42b2b` итоговая проверка (сбой справочника, сеть с начала названия, решения владельца) · `779a9f3` перенос на `main` с частью 5b этапа 9 (`ru-69-agency-pick`, предел сценариев 85).

**Наполнение:** 366 строк — Турция 89 (сетей 6: CORNELIA, GLORIA, PAPILLON, RIXOS, GRANADA, KIRMAN; в первую очередь 30, в последнюю 3, только для взрослых 1), ОАЭ 124 (в первую очередь 38, в последнюю 3), Таиланд 84 (в первую очередь 7, в последнюю 2, только для взрослых 4), Вьетнам 69 (сеть Vinpearl; в первую очередь 5).

**Тесты:** полный `pnpm check` один раз — типы чисты; линтер остановил `check` на файле `docs/discovery/samo-wiki/update.mjs` (пришёл в `main` коммитом `f90e569`, не входит в проект `tsconfig` — эта часть его не трогала); формат, тесты и сборка запущены отдельно: формат чист; 4 793 теста: 4 792 прошли, 1 упал — `samo-prices` «a large answer» (известный под нагрузкой; отдельно 62 из 62); `pnpm build` — без ошибок, `check-no-eval` чист; `scripts/e2e-smoke.sh` — миграций 54, 4 сценария браузера прошли, ошибок в журнале нет.

**`ai-eval`:** живой прогон не делался (по заданию); сценарий `ru-69-agency-pick` добавлен.

**Отклонения от задания:** поле модели — `agency_advice`, а не «заметка» `agency_note` (старый тест `get_offer_details` запрещает слово `note` в выдаче поставщика); блочный пакет держит место, когда в выдаче есть отели турфирмы для мест `agency_pick` (иначе при 8 местах 2 + 4 + 2 вытесняли готовый пакет); ключ «ядро» названия — от 6 знаков, а не от 5; удаление строки — настоящее (истории справочника нет).

**Решения владельца (2026-11-17, подтверждено владельцем):** «Sole Mio Boutique Hotel & Wellness (Adult Only)» — только для взрослых с 18 лет; Madinat Jumeirah (4 отеля) и Burj Al Arab — сегмент `lux`; «ПРЕМИУМ СТАРЫЙ ОТЕЛЬ» (Thavorn Beach Village & Spa) — только заметка «старый отель», не «в последнюю очередь».

## Переносы

| Откуда | Что | Куда |
| --- | --- | --- |
| Часть 1 | Пустые заголовки Паттайи: «СЕВЕРНАЯ ПАТТАЙЯ», «ДЖОМТЬЕН», «ВОНГАМАТ», «НА ДЖОМТЬЕН» — владелец список не дописал | Вопрос владельцу |
| Часть 1 | «Найден у поставщиков» на сервере: строки с 0 — поправить названия (каталоги поставщиков на сервере, локально пусты) | Координатор после выкладки, отчёт владельцу |
| Часть 1 | Живой прогон `ai-eval` со сценарием `ru-69-agency-pick` | Следующий прогон `ai-eval` |
| Часть 1 | `lint` в `pnpm check` падал на `docs/discovery/samo-wiki/update.mjs`; в `main` (`e31ac58`, часть 4 этапа 9) `docs/` уже исключён из eslint — ветка перенесена на `main` `12a473e`: не повторится | — |
| Часть 1 | Предел сценариев `ai-eval` (`ai-eval.spec.ts`) поднят здесь с 80 до 85: в `main` после части 5b этапа 9 сценариев 80 при пределе 80 (перенос записан в карте этапа 9, её строка не менялась); сценарий части 1 — `ru-69-agency-pick` (`ru-68` занят выбором рейса); сценариев 81 — следующая часть с новым сценарием проверяет предел | Следующая часть, добавляющая сценарий |
| Часть 1 | «Найден у поставщиков» считается на каждый запрос списка, `get`, создание и правку: все включённые отели каталогов страны (Турция — тысячи строк двух поставщиков) × `PriorityMatcher` по имени и латинскому имени; после правки `invalidateQueries` перезапрашивает все загруженные страницы. Для админки сейчас терпимо. Замерить на сервере время `GET /api/priority-hotels`; если > 1 с — кэш счётчиков по стране на несколько минут или подсчёт одним проходом для всех стран страницы | Координатор после выкладки |
| Часть 1 | Вероятные пропуски сопоставления (проба на строках 0053 и правдоподобных названиях): «NG Phaselis Bay» (строка «NG PHASELIS»), «Voyage Belek Golf & Spa», «Regnum Carya Golf & Spa Resort», «Titanic Deluxe Golf Belek» (все ⭐), «Atlantis The Palm» (строка «Atlantis The Palm Dubai», ✔️), «Marriott Resort Palm Jumeirah» (✔️, строка с «Dubai»), «Hilton Dubai Jumeirah», «Sugar Marina Resort Art Karon» / «… Surf Kata» (строка длиннее названия поставщика), «Regalia Gold Hotel», «Akka Alinda (Kem)», «Lago Hotel (Side)», «Akka Antedon (Kem)», «Rixos The Palm Dubai», «Jumeirah Burj Al Arab», «Madinat Jumeirah Al Qasr», «Jumeirah Beach Hotel», «DoubleTree by Hilton Antalya Kemer». Вред — только «не отмечен»; лечится другим названием в админке. При проверке строк с 0 на сервере начать с этих | Координатор после выкладки (к переносу «строки с 0») |
| Часть 1 | Отели сетей с другим первым словом («Sidera Kirman Premium», «Melia Vinpearl …» кроме Danang Riverfront) сетью не отмечаются (сеть — только с начала названия): проверить на сервере запросом `SELECT name FROM supplier_hotels WHERE active AND name ~* '\m(gloria\|papillon\|rixos\|cornelia\|granada\|kirman\|vinpearl)\M' AND name !~* '^\W*((the\|hotel\|отель)\W+)?(gloria\|papillon\|rixos\|cornelia\|granada\|kirman\|vinpearl)\M' ORDER BY name;` и дописать найденные в «Другие названия» строки сети | Координатор после выкладки (к переносу «строки с 0») |
```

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

edit('README.md', [
    ("Раздел «База знаний» в админке — часть 3.\n",
     "Раздел «База знаний» в админке — часть 3.\n"
     "- Отели турфирмы (этап 10, часть 1; `apps/api/src/priority-hotels/`, миграция `0053_priority_hotels` с пятью списками владельца как первыми строками — только в пустую таблицу): `priority_hotels` — страна, курорт (для показа), название, вид (`hotel` | `chain`), другие названия, сегмент, «в первую очередь» / «в последнюю очередь», «только для взрослых с N лет», заметка, включён ли. `PriorityMatcher` сопоставляет названия отелей поставщиков со строками страны (ключи `hotel-matching.ts`; начало названия — от трёх значимых слов, от двух — у отеля сети из списка; сеть — её слова в начале названия); страна — по именам `supplier_countries`. Подборка AI (`pickOffers`): до `search.priorityPlaces` (4, не больше половины подборки) мест — причина `agency_pick`, «в последнюю очередь» — в конец, отель «только для взрослых» — не семье с ребёнком младше; модель видит `agency_advice` в `search_tours` и `get_offer_details`. API — только `admin`: `GET /api/priority-hotels?q&country&mark&active&offset` (по 100, с `found` — сколько отелей каталогов совпало), `POST /api/priority-hotels`, `GET/PUT/DELETE /api/priority-hotels/:id`. Админка — «AI → Отели турфирмы».\n"),
])
print('edited')
PY
```

Expected: `edited`. Настоящий вывод: `edited`.

- [ ] **Step 2: Полная проверка**

Run: `pnpm check`

Expected: код 0 или разобранные падения. Настоящий вывод: типы прошли; `lint` — 1 ошибка: `docs/discovery/samo-wiki/update.mjs was not found by the project service` (файл из `main` `f90e569`, не этой части), `check` на этом остановился. Отдельно: `pnpm format:check` — код 0; `pnpm test` — `Test Files  1 failed | 477 passed (478)`, `Tests  1 failed | 4792 passed (4793)`, упал только `samo-prices.spec.ts › a large answer › is read within a few tens of milliseconds` (известный под нагрузкой; отдельно `Tests  62 passed (62)`); `pnpm build` — код 0, `check-no-eval: 44 chunks load without new Function()`.

- [ ] **Step 3: e2e и сверка файлов**

```bash
bash scripts/e2e-smoke.sh
node "/Users/gulbadam/Desktop/Own/untitled folder/.superpowers/stage3-wip/plan-tools/check-files.mjs" docs/superpowers/plans/2026-11-17-stage-10/01-priority-hotels.md .
```

Expected: e2e зелёный; `0 problem(s)`. Настоящий вывод: `migrate: "applied":54`, `admin served: 1`, `e2e exit: 0 4 passed`, `web exit: 0`, `error lines: 0`; сверка — см. коммит этого шага (`21 files, 0 problem(s)`).

- [ ] **Step 4: Коммит плана и документов**

```bash
git add docs/superpowers/plans/2026-11-17-stage-10 README.md
git commit -q -m "docs: the stage 10 map and the plan of part 1, the agency hotels

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
git log --oneline -1 | cut -c1-7
```

Настоящий вывод: коммит этого шага, в нём сам план: хеш см. `git log`.

## Отступления при применении (сводка)

1. Prettier переносил строки новых файлов (задачи 2, 4, 5, 7, 8) — в плане отформатированный текст.
2. Задача 3: падал ещё `migrate.int-spec.ts` «brings a database of 0050 … to 0052» (`applied: 2` → 3) — правка в шаге 5.
3. Задача 4: ожидание теста «advised last» при 5 местах (C — второй дешёвый); копия без отметки — `agency: null`.
4. Задача 6: поле `agency_note` → `agency_advice` (старый тест запрещает `note` в выдаче `get_offer_details`); `priority-match.ts` и `priority-hotels.ts` в задаче 6 заменяются целиком, чтобы сверка файлов сравнивала последнее состояние.
5. Задача 8: поле страны со списком — роль `combobox`; порядок ссылок меню в `app-layout.spec.tsx`.

## Сомнительные строки списков (для владельца)

- Раздел «на первой линии JBR» содержит отели не на JBR (Four Seasons Resort Jumeirah, Mandarin Oriental Jumeira, One&Only Royal Mirage, Nikki Beach): заметка «первая линия JBR» не ставилась никому, курорт — «Дубай, Jumeirah» по скобкам строк.
- Rixos Premium Dubai стоит в разделе Dubai Marina с «(Jumeirah)» — курорт по скобкам.
- «РЯДОМ С ПЛЯЖЕМ MY KHE ПРИМЕРНО» (Дананг) — заголовок, а не сегмент; в нём же Wink Hotel «3.5 км от пляжа»: курорт «Дананг», заметки только у строк с расстоянием.
- Отели Cam Ranh в разделе «Премиум резорты» Нячанга — курорт «Нячанг» (в скобках района нет).
- «(The)» в конце названий перенесено в начало: The Naka Phuket, THE SIS KATA RESORT, THE PROUD KARON BEACH …, THE PAVILIONS PHUKET.
- Thavorn Beach Village & Spa: в Патонге — «ПРЕМИУМ СТАРЫЙ ОТЕЛЬ», в Камале — без пометок; одна строка (Патонг, премиум, «старый отель»).
- «RUBI PLATINUM SPA RESORT & SUITES 5 **» — звёзды «5 **» сочтены опечаткой 5*.
- Сети RIXOS (⭐) и GRANADA, KIRMAN действуют по всей Турции, а не только в разделе, где записаны (Белек, Аланья); их отели, записанные отдельной строкой (RIXOS SUNGATE — «в последнюю очередь»), берут свою строку.
- «Novotel Nhatrang», «Holiday Inn Resort patong» оставлены как написаны.
- Решено владельцем 2026-11-17: `Sole Mio Boutique Hotel & Wellness (Adult Only)` — только для взрослых с 18 лет; Madinat Jumeirah (4 отеля) и Burj Al Arab — сегмент `lux`; «ПРЕМИУМ СТАРЫЙ ОТЕЛЬ» (Thavorn Beach Village) — только заметка «старый отель», не «в последнюю очередь».
