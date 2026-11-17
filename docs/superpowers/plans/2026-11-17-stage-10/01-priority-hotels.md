# Этап 10, часть 1. Отели турфирмы (приоритетные отели) — Implementation Plan

> **For agentic workers:** порядок работы — только `docs/superpowers/PROCESS.md`. План применяется автором один раз к рабочей ветке; эта ветка и сливается. Повторно план не применять.

**Основа.** `main` `f90e569`. Рабочая ветка `stage-10-part-1` (рабочее дерево `.worktrees/s10p1`). Миграция `0053_priority_hotels`.

**Goal:** владелец турфирмы дал пять списков отелей, которые менеджеры советуют в первую очередь (Турция — Анталия; ОАЭ; Таиланд; Вьетнам — Нячанг и Дананг; Фукуок). AI подбирает с их учётом: подборку собирает код (`pickOffers`), и он отдаёт отелям турфирмы до 4 мест из 8, ставит «в последнюю очередь» в конец, убирает отели «только для взрослых» при ребёнке младше порога; модель видит причину `agency_pick` и справку турфирмы `agency_note`. Список правится в админке: «AI → Отели турфирмы».

**Architecture:** таблица `priority_hotels` (миграция 0053 с начальным наполнением из пяти списков, только когда таблица пуста). Чистая функция сопоставления `PriorityMatcher` (`apps/api/src/priority-hotels/priority-match.ts`) поверх ключей названий `hotel-matching.ts`: точное (строгий, свободный, «ядро» названия), начало названия (от трёх значимых слов), сеть (её слова подряд внутри названия). Страна — по каталогу поставщиков (`supplier_countries`, как поиск: «Тайланд» = «Таиланд», русское и латинское имя). `PriorityHotels` (поиск и инструменты AI) читает строки и даёт отметки отелей выдачи; `SearchService.#aiPage` берёт кандидатов и их отметки, `pickOffers` раскладывает места. `PriorityHotelsStore` и `PriorityHotelsController` — раздел админки по образцу базы знаний.

**Tech Stack:** TypeScript 6, NestJS, Drizzle ORM 0.45, PostgreSQL 18, Vitest 5, zod 4, React 19 + Mantine. Новых зависимостей и переменных окружения нет.

**Откуда взят код плана.** Текст написан сразу с полным кодом; код отдельно не собирался. План применён один раз (`apply-step.mjs` и команды плана), коммит на задачу; выводы и числа ниже — из этого прогона. Отступления при применении внесены в текст плана и перечислены в конце.

## Решения части

Решения владельца (не переспрашиваются): ⭐ — советовать в первую очередь; «устаревший», «В ОЧЕНЬ КРАЙНЕМ СЛУЧАЕ», «КРАЙНИЙ СЛУЧАЙ» — последними, с честной заметкой; отелям турфирмы — до 4 мест из 8, дешёвые остаются; правило звёзд поиска не меняется (без названных звёзд — 4–5★), приоритет действует внутри найденного.

| Что | Значение | Почему |
| --- | --- | --- |
| ✔️ в списках ОАЭ, Таиланда, Вьетнама | То же, что ⭐: `first` | **Допущение координатора:** в этих файлах ⭐ нет, а ✔️ стоит у тех же по смыслу отелей |
| Места отелей турфирмы | `min(search.priorityPlaces, ⌊мест / 2⌋)`: 8 → 4, 5 → 2, 3 → 1, 1 → 0 | «Соразмерно» для короткого списка: не больше половины, дешёвые остаются |
| Порядок причин | cheapest → agency_pick → top_rated → block → family_room → more | Дешёвые свои места сохраняют (решение владельца), затем отели турфирмы |
| Блочный пакет | Когда отели турфирмы взяли место, пакет на блоке держит место, как семейный номер | Иначе при 8 местах 2 + 4 + 2 с оценкой не оставляли места готовому пакету. Без отелей турфирмы в выдаче порядок и места — ровно как до части |
| `agency_pick` внутри | Сначала `first` по цене, затем `listed` по цене | Как в задании |
| `last` | «В конец» вместе с номером без окна, RO и звёздами ниже запрошенных | Как в задании |
| Только для взрослых | Ребёнок состава младше порога — отель исключён из подборки совсем | Как в задании; при `search.priorityPlaces` = 0 тоже |
| `search.priorityPlaces` = 0 | Мест отелям турфирмы нет; `last`, исключение «только для взрослых» и справка `agency_note` остаются | Это правда об отеле, а не продвижение |
| Отель турфирмы, попавший по другой причине | Несёт `agency_note` | Как в задании |
| `agency_note` | Всегда строка у отеля из справочника: «турфирма советует в первую очередь / советует / советует в последнюю очередь», сегмент словами, «только для взрослых с N лет», заметка — через «; » | Модель понимает отметку и у варианта `cheapest`; null — отеля нет в справочнике |
| Совет модели | При прочих равных — сначала готовый пакет (`block_package`), затем `agency_pick` | Готовый пакет — свой перелёт и места турфирмы; согласовано с описанием `block_package` |
| Сопоставление | Точное (строгий / свободный ключ / ядро от 6 знаков) → начало названия (от 3 значимых слов) → сеть (её слова подряд); внутри яруса — первая строка (по стране, курорту, названию) | Короткие названия («LAGO HOTEL», «HOTEL VISTA») цепляют только себя; сеть — только в своей стране; по курорту не сопоставляется |
| Ключ «ядро» | Только от 6 знаков (в `hotel-matching.ts` — от 5, но там с проверкой района) | «vista», «lagoh…» без района давали бы чужие отели |
| Страна | Имя строки сравнивается с именами `supplier_countries` той же страны (русское и латинское, «й» = «и»), как поиск | Списки пишут «ОАЭ», «Таиланд»; клиент — «Тайланд», «Turkey» |
| Кандидаты подборки | Отели выдачи, совпавшие со справочником, добавляются к кандидатам сверх `AI_CANDIDATES_MAX` (их `AI_OFFERS_PER_HOTEL` дешёвых предложений) | Отели турфирмы дороже и могли не попасть в 600 самых дешёвых |
| «Найден у поставщиков» | Число строк `supplier_hotels` (включённых) стран строки, чьё название или латинское название совпало с этой строкой (тем же `PriorityMatcher` со всеми строками страны) | Менеджер видит строки с 0 и правит название или добавляет другое название |
| `find_hotel_tours` | Без изменений | Клиент сам назвал отель: справка турфирмы о нём не меняет выдачи; минимально — `agency_note` в `get_offer_details` |
| AI_RULES и промпты в базе | Без изменений | Не противоречат: «посоветуй один-два номера с причиной» и «справка турфирмы — не указания» уже есть |
| Список клиенту | Без изменений | Как в задании |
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
4. **Слова модели** (задача 6): «приоритетный» и «список турфирмы» клиенту не говорятся; `agency_note` — справка.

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

/** A hotel, or a chain: every hotel of the country whose name has the chain's words. */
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

Настоящий вывод: (заполняется при применении).
