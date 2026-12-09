# Этап 10, часть 80 — срок кэша цен календаря: своя настройка, 30 минут

> Порядок — `docs/superpowers/PROCESS.md`, «Облегчённый порядок»: простая часть (настройка) — только шаг 1 (автор: план с полным кодом, одно применение, полные проверки) → слияние координатором. Продолжает части 77 и 79 (`77-calendar-by-prices.md`, `79-calendar-agrees-with-search.md`).

**Источник.** Решение владельца 2026-12-09 на вопрос «кэш цен календаря сейчас 5 минут. Поднять до 15–30 минут? Запросов к поставщикам станет меньше, цены в календаре будут чуть менее свежими» — «подними кэш до 30 минут».

**Откуда код.** Текст написан сразу с полным кодом по `main` `8d63289` (слита часть 79); код отдельно не собирался. Применён один раз к рабочей ветке `claude/determined-mendel-z48lat` (задана координатором; перед началом `git merge --ff-only origin/main` — равна `main` `8d63289`), коммит на задачу.

## Что выяснено (код `main` `8d63289`)

- Цены дней календаря (`apps/api/src/search/departure-prices.ts`, `DeparturePrices.of`) читают срок кэша один раз на запрос месяца — `settingOf(this.settings, 'search.cacheMinutes')` (5 минут, общая с результатами поиска) — и передают его в `#supplierDays` → `#read` → `#cached` и для запроса по датам (`'date'`), и для доборов дней, чья самая дешёвая строка не продаётся (`'hotel'`, часть 79). Значит, замена одного чтения меняет срок обоих.
- Соседняя настройка `search.departureDatesMinutes` (часть 74) заведена так: `integerSetting('search', { min: 0, max: 1440, unit: 'minutes' }, 60)` в `packages/contracts/src/settings.ts`, значение по умолчанию и описание ввода в `settings.spec.ts`, подпись и подсказка в `apps/admin/src/i18n/ru.ts` (`settings.items.search.…`; `setting-text.spec.ts` проверяет, что они есть у каждой настройки). Миграции нет: настройки — строки таблицы `settings` по ключу, неизвестная строка не нужна, по умолчанию берётся значение кода. `setting-lines.spec.ts` и тесты страницы настроек списков с хешами не держат — страница строится по `SETTING_KEYS`.
- Админка: `useDeparturePrices` (`apps/admin/src/search/use-search.ts`) — `staleTime` и `gcTime` = `DEPARTURE_PRICES_STALE_MS` = 5 минут. Цены из результатов завершённого поиска (часть 79: `searchedDaysOf`/`searchedPricesFor` в `search-page.tsx`) берутся из `useSearchPanel` (`staleTime: Infinity`) и с кэшем цен не связаны — дополняют календарь сразу (тест страницы «lights the day the search found a tour on though the prices of the days gave none…»).

## Решения автора

1. **Настройка** `search.departurePricesMinutes` — целое, минуты, 0–1440 (как у дат вылета), по умолчанию 30 (решение владельца), 0 — без кэша. Читается вместо `search.cacheMinutes` в `DeparturePrices.of`, срок один на запрос по датам и доборы. `search.cacheMinutes` и кэш поиска не трогаются.
2. **Админка** — `DEPARTURE_PRICES_STALE_MS` = 30 минут константой (настройку с сервера не читаем); `gcTime` равен ей. Тест сверяет константу со значением настройки по умолчанию: если его поменяют в контрактах, тест напомнит про админку.
3. **Курс сомов** в кэше цен остаётся на момент запроса — теперь до 30 минут; строка «Переносов» части 77 поправлена.

## Global Constraints

1. После задачи — типы (`pnpm --filter @amin/contracts build`, `pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json`, `pnpm --filter @amin/admin typecheck`), тесты затронутых файлов. В конце части — `pnpm test:unit`, `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm build`.
2. Не трогаются: `search.cacheMinutes`, кэш результатов поиска, `departure-dates`, миграции. Живых запросов к поставщикам нет.

Инструменты применения: `T=/tmp/claude-0/s/524875595464/scratchpad/tools`, `P=docs/superpowers/plans/2026-11-17-stage-10/80-calendar-prices-cache.md`, рабочая папка — корень ветки; `STEP=<шаг> node $T/apply-plan.mjs $P <задача> .`.

---

### Task 1: Сервер — настройка `search.departurePricesMinutes`, цены календаря читают её

**Files:**
- Modify: `packages/contracts/src/settings.ts`, `apps/admin/src/i18n/ru.ts`, `apps/api/src/search/departure-prices.ts`, `apps/api/src/search/search-options.controller.ts`
- Tests: `packages/contracts/src/settings.spec.ts`, `apps/api/src/search/departure-prices.spec.ts`

- [ ] **Step 1: Тесты**

#### Правка `packages/contracts/src/settings.spec.ts`

Было:

```ts
      'search.departureDatesMinutes': 60,
      'search.offersForAi': 8,
```

Стало:

```ts
      'search.departureDatesMinutes': 60,
      // Stage 10, part 80 (the owner, 2026-12-09: «подними кэш до 30 минут»): the prices of the
      // days of the calendar, half an hour.
      'search.departurePricesMinutes': 30,
      'search.offersForAi': 8,
```

#### Правка `packages/contracts/src/settings.spec.ts`

Было:

```ts
      'search.departureDatesMinutes': { kind: 'integer', min: 0, max: 1440, unit: 'minutes' },
```

Стало:

```ts
      'search.departureDatesMinutes': { kind: 'integer', min: 0, max: 1440, unit: 'minutes' },
      'search.departurePricesMinutes': { kind: 'integer', min: 0, max: 1440, unit: 'minutes' },
```

#### Правка `apps/api/src/search/departure-prices.spec.ts`

Было:

```ts
/** The service over a catalog that matches the city and the country to `plans` (or answers so). */
function service(
  plans: SupplierPlan[] | CatalogMatch,
  minutes: number = SETTINGS['search.cacheMinutes'].default,
) {
```

Стало:

```ts
/**
 * The service over a catalog that matches the city and the country to `plans` (or answers so),
 * the prices kept `minutes` (`search.departurePricesMinutes`, part 80); `search.cacheMinutes` —
 * its default, so that a test of the cache tells which of the two is read.
 */
function service(
  plans: SupplierPlan[] | CatalogMatch,
  minutes: number = SETTINGS['search.departurePricesMinutes'].default,
) {
```

#### Правка `apps/api/src/search/departure-prices.spec.ts`

Было:

```ts
          key === 'search.cacheMinutes' ? minutes : key === 'business.kgsRates' ? RATES : undefined,
```

Стало:

```ts
          key === 'search.departurePricesMinutes'
            ? minutes
            : key === 'search.cacheMinutes'
              ? SETTINGS['search.cacheMinutes'].default
              : key === 'business.kgsRates'
                ? RATES
                : undefined,
```

#### Правка `apps/api/src/search/departure-prices.spec.ts`

Было:

```ts
  it('keeps a month of the same conditions `search.cacheMinutes`; other nights, party, month — asked again', async () => {
```

Стало:

```ts
  it('keeps a month of the same conditions `search.departurePricesMinutes`; other nights, party, month — asked again', async () => {
```

#### Правка `apps/api/src/search/departure-prices.spec.ts`

Было:

```ts
    vi.setSystemTime(new Date(NOW.getTime() + SETTINGS['search.cacheMinutes'].default * 60_000));
    await prices.of(...ALMATY_CHINA, '2027-01', FAMILY);
    expect(kompas.searchOffers).toHaveBeenCalledTimes(6);
  });
```

Стало:

```ts
    vi.setSystemTime(
      new Date(NOW.getTime() + SETTINGS['search.departurePricesMinutes'].default * 60_000),
    );
    await prices.of(...ALMATY_CHINA, '2027-01', FAMILY);
    expect(kompas.searchOffers).toHaveBeenCalledTimes(6);
  });

  // Part 80 — the owner, 2026-12-09: «подними кэш до 30 минут».
  it('keeps the days and the hotels of the days `search.departurePricesMinutes`, 30 by default — not the 5 of `search.cacheMinutes`', async () => {
    const setting = SETTINGS['search.departurePricesMinutes'];
    expect(setting.default).toBe(30);
    expect(setting.schema.safeParse(0).success).toBe(true);
    expect(setting.schema.safeParse(1440).success).toBe(true);
    expect(setting.schema.safeParse(1441).success).toBe(false);
    expect(setting.schema.safeParse(-1).success).toBe(false);
    expect(setting.schema.safeParse(1.5).success).toBe(false);

    // By date the 23rd cannot be sold: its hotels are asked too (part 79).
    const kompas = supplier('kompas', 'Kompas', 1, (query) =>
      Promise.resolve(
        query.byDate === true
          ? [offer('2027-01-23', 700, NO_ROOMS), offer('2027-01-25', 1000)]
          : [offer('2027-01-23', 900, { hotelExternalId: '1002' })],
      ),
    );
    const { prices } = service([plan(kompas.searchable, '1', '6')]);
    const after = (minutes: number) => vi.setSystemTime(new Date(NOW.getTime() + minutes * 60_000));
    const priced = async () =>
      (await prices.of(...ALMATY_CHINA, '2027-01', FAMILY)).days.map(({ date, price }) => [
        date,
        price,
      ]);

    expect(await priced()).toEqual([
      ['2027-01-23', 900],
      ['2027-01-25', 1000],
    ]);
    expect(kompas.searchOffers).toHaveBeenCalledTimes(2);
    after(10);
    expect(await priced()).toEqual([
      ['2027-01-23', 900],
      ['2027-01-25', 1000],
    ]);
    expect(kompas.searchOffers).toHaveBeenCalledTimes(2);
    after(29);
    await priced();
    expect(kompas.searchOffers).toHaveBeenCalledTimes(2);
    // Half an hour has passed: by date and the hotels of the 23rd, asked again.
    after(31);
    await priced();
    expect(kompas.searchOffers).toHaveBeenCalledTimes(4);
  });
```

- [ ] **Step 2: Тесты падают**

```bash
pnpm exec vitest run packages/contracts/src/settings.spec.ts apps/api/src/search/departure-prices.spec.ts
```

Ожидается: `settings.spec.ts` — нет значения и описания `search.departurePricesMinutes`; `departure-prices.spec.ts` — `TypeError` (настройки нет), тест кэша месяца и тест «with 0 minutes» спрашивают поставщика по `search.cacheMinutes`.

- [ ] **Step 3: Код**

#### Правка `packages/contracts/src/settings.ts`

Было:

```ts
  'search.departureDatesMinutes': integerSetting(
    'search',
    { min: 0, max: 1440, unit: 'minutes' },
    60,
  ),
```

Стало:

```ts
  'search.departureDatesMinutes': integerSetting(
    'search',
    { min: 0, max: 1440, unit: 'minutes' },
    60,
  ),
  /**
   * How long the prices of the days of a month of a supplier are kept for the calendar of the
   * «Поиск туров» form, the requests of the hotels of the days not sold (part 79) too (stage 10,
   * part 80 — the owner, 2026-12-09: «подними кэш до 30 минут»): fewer requests to the suppliers,
   * the prices a little less fresh. Apart from `search.cacheMinutes` of the results of a search;
   * 0 — asked each time.
   */
  'search.departurePricesMinutes': integerSetting(
    'search',
    { min: 0, max: 1440, unit: 'minutes' },
    30,
  ),
```

#### Правка `apps/admin/src/i18n/ru.ts`

Было:

```ts
        departureDatesMinutes: {
          label: 'Срок хранения дат вылетов',
          hint: 'Сколько минут даты вылетов для календаря «Поиска туров» (зелёные дни) берутся повторно без запроса к поставщику — отдельно по каждому поставщику, городу вылета и стране. Запрос идёт 5–15 секунд, а даты меняются редко. 0 — не хранить: каждый раз спрашивать заново.',
        },
```

Стало:

```ts
        departureDatesMinutes: {
          label: 'Срок хранения дат вылетов',
          hint: 'Сколько минут даты вылетов для календаря «Поиска туров» (зелёные дни) берутся повторно без запроса к поставщику — отдельно по каждому поставщику, городу вылета и стране. Запрос идёт 5–15 секунд, а даты меняются редко. 0 — не хранить: каждый раз спрашивать заново.',
        },
        departurePricesMinutes: {
          label: 'Срок хранения цен календаря',
          hint: 'Сколько минут цены дней календаря «Поиска туров» (цена «от» под числом) берутся повторно без запроса к поставщику — отдельно по каждому поставщику, направлению, месяцу, составу и ночам; так же хранятся дозапросы дней, где самый дешёвый тур не продаётся. Дольше — меньше запросов к поставщикам, но цены в календаре менее свежие. Результаты поиска хранятся отдельно, своей настройкой. 0 — не хранить: каждый раз спрашивать заново.',
        },
```

#### Правка `apps/api/src/search/departure-prices.ts`

Было:

```ts
 * them. What each supplier read is told in the answer (`counts`) and to the log.
 */
```

Стало:

```ts
 * them. What each supplier read is told in the answer (`counts`) and to the log.
 *
 * Stage 10, part 80 (the owner, 2026-12-09: «подними кэш до 30 минут»): what a range read, by date
 * or by the hotels, is kept `search.departurePricesMinutes` (30 by default), apart from the
 * `search.cacheMinutes` of the results of a search.
 */
```

#### Правка `apps/api/src/search/departure-prices.ts`

Было:

```ts
      settingOf(this.settings, 'search.cacheMinutes'),
```

Стало:

```ts
      settingOf(this.settings, 'search.departurePricesMinutes'),
```

#### Правка `apps/api/src/search/search-options.controller.ts`

Было:

```ts
   * 10, part 77), of every supplier that sells the direction — a request a month a supplier, then
   * kept `search.cacheMinutes`.
```

Стало:

```ts
   * 10, part 77), of every supplier that sells the direction — a request a month a supplier, then
   * kept `search.departurePricesMinutes` (part 80).
```

Проверка задачи:

```bash
pnpm --filter @amin/contracts build
pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json
pnpm --filter @amin/admin typecheck
pnpm exec vitest run packages/contracts/src/settings.spec.ts packages/contracts/src/setting-lines.spec.ts apps/api/src/search/departure-prices.spec.ts apps/admin/src/settings apps/admin/src/pages/settings-page.spec.tsx
```

- [ ] **Step 4: Коммит**

```bash
git add packages/contracts apps/api apps/admin
git commit -m "feat(search): stage 10, part 80 — the prices of the days of the calendar kept search.departurePricesMinutes, 30 by default"
```

### Task 2: Админка — страница держит цены дней полчаса, как сервер

**Files:**
- Modify: `apps/admin/src/search/use-search.ts`
- Create: `apps/admin/src/search/use-search.spec.ts`

- [ ] **Step 1: Тест**

#### Файл `apps/admin/src/search/use-search.spec.ts`

```ts
import { SETTINGS } from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import { DEPARTURE_PRICES_STALE_MS } from './use-search.js';

describe('the queries of the «Поиск туров» page', () => {
  // Stage 10, part 80: the page does not ask the prices of the days again before the server would
  // ask the suppliers; the days of a search done add to them at once all the same (part 79).
  it('keeps the prices of the days as long as the server keeps them by default', () => {
    expect(DEPARTURE_PRICES_STALE_MS).toBe(
      SETTINGS['search.departurePricesMinutes'].default * 60_000,
    );
  });
});
```

- [ ] **Step 2: Тест падает**

```bash
pnpm exec vitest run apps/admin/src/search/use-search.spec.ts
```

Ожидается: `expected undefined to be 1800000` — константа не вынесена.

- [ ] **Step 3: Код**

#### Правка `apps/admin/src/search/use-search.ts`

Было:

```ts
/**
 * The prices of the days are kept five minutes within the page, as the server keeps them (stage
 * 10, part 77: `search.cacheMinutes`).
 */
const DEPARTURE_PRICES_STALE_MS = 5 * 60_000;
```

Стало:

```ts
/**
 * The prices of the days are kept half an hour within the page, as the server keeps them by default
 * (stage 10, part 80: `search.departurePricesMinutes`, not read from the server): the page does not
 * ask again before the server would ask the suppliers. The days of a search done add to them at
 * once all the same (part 79).
 */
export const DEPARTURE_PRICES_STALE_MS = 30 * 60_000;
```

Проверка задачи:

```bash
pnpm --filter @amin/admin typecheck
pnpm exec vitest run apps/admin/src/search apps/admin/src/pages/search-page.spec.tsx
```

- [ ] **Step 4: Коммит**

```bash
git add apps/admin
git commit -m "feat(admin): stage 10, part 80 — the page keeps the prices of the days half an hour, as the server"
```

### Task 3: Документы, проверки

**Files:**
- Modify: `docs/superpowers/plans/2026-11-17-stage-10/README.md` («Части», «Итоги частей», «Переносы»)
- Create: `docs/superpowers/plans/2026-11-17-stage-10/80-calendar-prices-cache.md`

- [ ] **Step 1: Документы**

#### Правка `docs/superpowers/plans/2026-11-17-stage-10/README.md`

Было:

```
нет | `claude/determined-mendel-z48lat` |

## Итоги частей
```

Стало:

```
нет | `claude/determined-mendel-z48lat` |
| 80 | `80-calendar-prices-cache.md` | Решение владельца 2026-12-09 на вопрос «кэш цен календаря сейчас 5 минут. Поднять до 15–30 минут?» — «подними кэш до 30 минут». Своя настройка `search.departurePricesMinutes` (минуты, 0–1440, по умолчанию 30, 0 — без кэша; «Срок хранения цен календаря» в «Настройках») вместо `search.cacheMinutes` в `DeparturePrices.of` — для запроса по датам и доборов; `search.cacheMinutes` и кэш поиска не меняются. Админка: `staleTime`/`gcTime` цен дней — 30 минут (`DEPARTURE_PRICES_STALE_MS`). Миграций нет | `claude/determined-mendel-z48lat` |

## Итоги частей
```

#### Правка `docs/superpowers/plans/2026-11-17-stage-10/README.md`

Было:

```
- Проверено: см. «Выводы применения» плана; снимки — `79-shots/`.

## Переносы
```

Стало:

```
- Проверено: см. «Выводы применения» плана; снимки — `79-shots/`.

### Часть 80 — срок кэша цен календаря: своя настройка, 30 минут

- Ветка `claude/determined-mendel-z48lat`, равна `main` `8d63289` перед началом; план `80-calendar-prices-cache.md` применён один раз, коммит на задачу. Миграций нет.
- Владелец 2026-12-09: «подними кэш до 30 минут».
- Сервер: настройка `search.departurePricesMinutes` (`integerSetting('search', { min: 0, max: 1440, unit: 'minutes' }, 30)`) читается в `DeparturePrices.of` вместо `search.cacheMinutes`, один срок для запроса по датам и доборов части 79. Подпись и подсказка — `ru.ts`.
- Админка: `DEPARTURE_PRICES_STALE_MS` = 30 минут (`staleTime` и `gcTime` `useDeparturePrices`); дни завершённого поиска дополняют календарь сразу, как в части 79.
- Проверено: см. «Выводы применения» плана.

## Переносы
```

#### Правка `docs/superpowers/plans/2026-11-17-stage-10/README.md`

Было:

```
| Часть 77 | Курс сомов в кэше цен календаря — на момент запроса (до `search.cacheMinutes`) | Не мешает |
| Часть 77 | Кэш цен календаря — 5 минут (`search.cacheMinutes`), у дат вылета — 60; отдельная настройка срока (15–30 минут) уменьшила бы запросы поставщикам при повторных открытиях страницы | На решение владельца |
```

Стало:

```
| Часть 77 | Курс сомов в кэше цен календаря — на момент запроса (до `search.departurePricesMinutes`, 30 минут с части 80) | Не мешает |
| Часть 77 | ~~Кэш цен календаря — 5 минут (`search.cacheMinutes`), у дат вылета — 60; отдельная настройка срока (15–30 минут) уменьшила бы запросы поставщикам при повторных открытиях страницы~~ | Закрыто решением владельца 2026-12-09: «подними кэш до 30 минут» — настройка `search.departurePricesMinutes`, 30 минут (часть 80) |
```

#### Правка `docs/superpowers/plans/2026-11-17-stage-10/README.md`

Было:

```
| Часть 79 | Кэш цен календаря — 5 минут (`search.cacheMinutes`): при 15–30 минутах запросов к поставщикам меньше | На решение владельца |
```

Стало:

```
| Часть 79 | ~~Кэш цен календаря — 5 минут (`search.cacheMinutes`): при 15–30 минутах запросов к поставщикам меньше~~ | Закрыто решением владельца 2026-12-09: «подними кэш до 30 минут» — настройка `search.departurePricesMinutes`, 30 минут (часть 80) |
```

- [ ] **Step 2: Проверки**

```bash
pnpm test:unit
pnpm typecheck
pnpm lint
pnpm format:check
pnpm build
pnpm exec vitest run --project 'api (integration)' apps/api/test/departure-prices.int-spec.ts apps/api/test/calendar-agrees-with-search.int-spec.ts apps/api/test/settings-api.int-spec.ts apps/api/test/settings-service.int-spec.ts apps/api/test/settings-store.int-spec.ts apps/api/test/settings-in-transaction.int-spec.ts   # на временном PostgreSQL 16
```

Выводы — в «Выводах применения».

- [ ] **Step 3: Коммит**

```bash
git add docs
git commit -m "docs: stage 10, part 80 — the prices of the calendar kept half an hour, a setting of their own"
```

## Переносы

| Что | Куда |
| --- | --- |
| После выкладки: «Настройки» → «Срок хранения цен календаря» = 30; повторное открытие месяца в «Поиске туров» в течение 30 минут — без новых строк `the prices of the days of departure asked` в журнале | Координатор после выкладки |

## Выводы применения

- Номер части: перед началом и в конце (`git ls-tree origin/main …/2026-11-17-stage-10`, `origin/main` `8d63289`) последний — 79, 80 свободен.
- Задача 1 применена один раз: `STEP=1` — `Test Files  2 failed (2)`, `Tests  18 failed | 164 passed (182)` (`settings.spec.ts`: `expected { …(95) } to deeply equal { …(96) }` — нет значения и описания ввода; `departure-prices.spec.ts`: `TypeError: Cannot read properties of undefined (reading 'default')` во всех тестах сервиса — настройки нет). Проверка поведения: код `STEP=3` с временно оставленным `search.cacheMinutes` в `DeparturePrices.of` — `Tests  2 failed | 24 passed (26)`: новый тест `expected "vi.fn()" to be called 2 times, but got 4 times` (через 10 минут спросил снова), «with 0 minutes» — `… 2 times, but got 1 times`; временная правка откачена. `STEP=3` — типы `contracts`, `api`, `admin` без ошибок; `settings.spec.ts`, `setting-lines.spec.ts`, `departure-prices.spec.ts`, `apps/admin/src/settings`, `settings-page.spec.tsx` — сначала `Tests  1 failed | 322 passed (323)`: «is in the menu of an administrator…» — `Found multiple elements with the role "row" and name /Срок кеша поиска/` (в подсказке новой настройки было «(«Срок кеша поиска»)»); подсказка исправлена в коде и в плане («Результаты поиска хранятся отдельно, своей настройкой.») — `Test Files  9 passed (9)`, `Tests  323 passed (323)`. Prettier перенёс `const after = …` в одну строку — исправлено в плане. Коммит `c3d585f`.
- Задача 2 применена один раз: `STEP=1` — `AssertionError: expected undefined to be 1800000`, `Tests  1 failed (1)`. `STEP=3` — `pnpm --filter @amin/admin typecheck` без ошибок; `apps/admin/src/search` и `search-page.spec.tsx` — `Test Files  9 passed (9)`, `Tests  132 passed (132)` (в том числе тест части 79 «lights the day the search found a tour on though the prices of the days gave none…» — дни поиска дополняют календарь сразу). Коммит `36b52ea`.
- Задача 3: документы (`STEP=1`), проверки на всей ветке:
  - `pnpm test:unit` — `Test Files  445 passed (445)`, `Tests  4633 passed | 1 skipped (4634)`;
  - `pnpm typecheck`, `pnpm lint` — код 0; `pnpm format:check` (весь репозиторий) — «All matched files use Prettier code style!»;
  - `pnpm build` — код 0 (admin: «check-no-eval: 71 chunks load without new Function()»);
  - интеграционные на PostgreSQL 16 во временной папке (`/tmp/pg80`, порт 55432, `uuidv7()` в `template1`, как в частях 65, 73–79; без `NODE_OPTIONS`/`NODE_EXTRA_CA_CERTS`/`SSL_CERT_FILE`/`NODE_PATH`): `departure-prices`, `calendar-agrees-with-search`, `settings-api`, `settings-service`, `settings-store`, `settings-in-transaction` — `Tests  2 failed | 63 passed (65)`; два теста `settings-in-transaction` падают на `42P01` (нет таблицы — та же причина PostgreSQL 16, что в частях 69 и 74; настройка этой части их не касается); база остановлена и удалена.
- Полный `pnpm check` не запускался: интеграционные тесты в этой среде целиком падают на PostgreSQL 16 (часть 65); полный прогон — CI. Живых запросов к поставщикам нет.
- `apply-step.mjs` в среде нет — применение `apply-plan.mjs` (тот же смысл, что в частях 65, 73–79; вне репозитория).
