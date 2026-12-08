# Этап 10, часть 74 — даты вылетов зелёным в календаре «Поиска туров»

> Порядок — `docs/superpowers/PROCESS.md`, «Облегчённый порядок»: простая часть (интерфейс админки, новый маршрут чтения, одна настройка; цены, подбор, заявки, миграции, доступ не меняются) — только шаг 1 (автор: план с полным кодом, одно применение, проверки в конце) → слияние координатором.

**Источник.** Решение владельца 2026-12-08: «когда в поиске туров открываю календарь для выбора дат нужно там уже зеленым показывать даты вылета есть или нет. если на эти даты нету вылетов то обычным цветом а если есть то зеленым. посмотри по документации api как это можно легко получить».

**Откуда код.** Текст написан сразу с полным кодом по `main` `0deffc1`; код отдельно не собирался. План применён один раз к рабочей ветке `claude/determined-mendel-z48lat` (задана координатором; была равна `main` `c9e1bd9`, перед началом перемотана вперёд на текущий `main` `0deffc1` — слита часть 69 владельца, `git merge --ff-only`, своих коммитов в ветке не было). `apply-step.mjs` в среде нет — применено скриптом того же смысла, что в частях 65, 67 и 73 (`apply-plan.mjs <план> <задача> .`, `STEP=<шаг>`; написан заново по описанию части 73, в репозиторий не кладётся): блок «Файл» записывается целиком, правка «Было/Стало» заменяет ровно одно место «Было» (нет или больше одного — ошибка, ничего не пишется). Коммит на задачу; настоящие выводы — в шагах и в конце плана. Пакеты `@mantine/dates` и `dayjs` до написания плана поставлены во временное дерево только чтобы прочитать их типы (`DateInput`, `getDayProps`, `DatesProvider`); `package.json` и lockfile возвращены, в план они входят правкой задачи 2.

## Что выяснено (код `main` `0deffc1`, справочник SAMO)

1. **Как получить даты.** SAMO `SearchTour_CHECKIN` (`docs/discovery/samo-wiki/summary/searchtour.md`, обязательны `TOWNFROMINC` и `STATEINC`): ответ `start` и строка `valid` — цифра на день с `start`, `0` — предложений нет, любая другая (1, 2, 3, 5, 7; в примере встречается и не описанная 4) — есть. Уже реализован: `SamoAdapter.listCheckIns(departureId, countryId, tourIds, options)` (`apps/api/src/suppliers/samo/samo-adapter.ts`) → `checkInDates` (всё, что не `0`, — день с турами), `no_results` — пустой список, тайм-аут не меньше `SAMO_CALENDAR_TIMEOUT_MS` (60 с; у Kompas ответ 5–15 с). `TravelSupplier.listCheckIns?` — необязательный метод; адаптер в проекте один — SAMO, у всех подключённых поставщиков (Kompas, Crystal Bay) он есть. Свои чартеры и отели турфирмы (`#askCharters`, `#askAgency`) — не поставщики, своих дат вылета не имеют.
2. **Кто уже вызывает.** Только ночное чтение календаря направлений бота: `DestinationCalendar.sync` (`destinations/destination-calendar.ts`) — для городов `DESTINATION_DEPARTURES` (Бишкек, Алматы) пишет в таблицу `destination_calendar` даты всех туров и туров на блоке мест; поиск бота читает её (`SearchCatalog.departureCalendars`, `search-calendar.ts`, доверяет строке до `CALENDAR_FRESH_DAYS` = 3 дня). Живого вызова с кэшем в памяти, который можно было бы переиспользовать, нет; `nearest_dates`/`nearDates` спрашивают цены (`SearchTour_PRICES`), не `CHECKIN`.
3. **Ограничители.** Одновременность, тайм-ауты, повторы и журнал ошибок поставщика — в `SamoTransport` под адаптером (`ConcurrencyLimit`, `supplierLimits(settings)`, `onFailure` → журнал ошибок поставщика; прокси `SuppliersService.#logged` пишет и ошибки адаптера). Счётчик `search.maxRequestsPerSearch` считает только запросы одного поиска в `SearchService` — вызов адаптера мимо `SearchService` его не трогает.
4. **Форма.** `apps/admin/src/search/search-form.tsx`: город и страна — названия из `GET /api/search/options` (`Select`), `POST /api/search` передаёт их названиями; сервер переводит в id поставщика `SearchCatalog.match(query, searchable)` (активные города, маршруты и страны, название как написано или «Тайланд/Таиланд»), план на поставщика `{ supplier, adapter, departureId, countryId }`. Поиск страницы спрашивает всех включённых поставщиков сразу (часть 45; `search.countrySuppliers` больше не выбирает поставщиков, только отмеченные в форме). Даты «с / по» — два родных `<TextInput type="date">` (`checkInFrom`/`checkInTo`, `YYYY-MM-DD`, подписи «Вылет с», «Вылет по» в `PairField` «Вылет с – по», ошибка `checkIn`). Форма одна — на странице поиска; «Избранное» (часть 63) открывает поиск, подставляя значения формы (`favourite-words.ts`).
5. **Маршруты страницы** — `SearchController` и `SearchOptionsController` (`@Roles('manager', 'admin')`); списки формы (`options`, `hotel-list`) — в `SearchOptionsController`, кэш в памяти процесса с ограничением числа записей (`SearchHotelList`, `SearchOptionsService`).
6. **Mantine 9.7.1 `@mantine/dates`**: `DateInput` — поле с вводом с клавиатуры (`dateParser`, `valueFormat` — строка или функция) и календарём; значения — строки `YYYY-MM-DD`; `getDayProps(date)` день за днём (свойства кнопки дня: `aria-label`, `title`, `style`, `data-*`), `DateInput` сам ставит `selected` и `onClick`; `DatesProvider` — локаль и первый день недели; нужен `dayjs` (peer `>=1.0.0`). `DatePickerInput` — кнопка без ввода текста.

## Решения автора

1. **Живой `listCheckIns` с кэшем в памяти, не ночная таблица.** Ночной календарь есть только для Бишкека и Алматы и бывает до трёх дней старым; владелец просил даты «по документации api». Вызов — тот же метод адаптера, что у ночного чтения, через тот же транспорт (одновременность, тайм-аут 60 с, журнал ошибок). Кэш — один, в памяти веб-процесса (`DepartureDates`), ключ «поставщик:город:страна» (id поставщика), срок — новая настройка `search.departureDatesMinutes` (по умолчанию 60, 0–1440, 0 — без кэша); неудачный ответ не хранится; не больше 200 записей, старая уходит первой. Ожидающий запрос хранится как обещание — второй менеджер ждёт тот же ответ, а не спрашивает ещё раз. Одновременно у одного поставщика — не больше `DEPARTURE_DATES_CONCURRENCY` = 2 вызовов календаря (`ConcurrencyLimit` на поставщика): остальные места `search.supplierConcurrency` остаются поиску, когда менеджер быстро перебирает страны.
2. **Поставщики — как у поиска страницы:** `SearchCatalog.match` по названиям города и страны среди `SuppliersService.searchable()` (все включённые); у кого маршрута нет — не спрашивается; у кого нет `listCheckIns` — не спрашивается и в списке ответа его нет. Фильтров `TOURS`, состава, ночей нет — все туры направления.
3. **Маршрут** `GET /api/search/departure-dates?departure=…&country=…` в `SearchOptionsController` (те же права, что у поиска). Ответ `{ dates: string[], suppliers: [{ supplier, name, ok }] }`: даты всех ответивших вместе, по порядку, без повторов; ошибка или тайм-аут одного — `ok: false`, ответ не падает; город или страна, которых никто не продаёт, — `{ dates: [], suppliers: [] }`. Сервер не ждёт меньше транспорта: первый ответ может идти до 15 с (у Kompas), страница просит даты заранее. Запрос не отменяется, если менеджер сменил страну, — ответ ляжет в кэш.
4. **Поле даты — два `DateInput`, не `DatePickerInput`.** Менеджер часто знает дату и печатает её (`18.12.2026`, также `8.1.2027`, `18/12/2026`, `2026-12-18`), а `DatePickerInput` ввода с клавиатуры не даёт; два поля сохраняют подписи, значения, проверку ошибок и всё, что меняет даты (кнопка «Даты шире», «Избранное»). Формат показа `ДД.ММ.ГГГГ`; неполная или несуществующая дата не меняет значение, при уходе из поля — прежняя дата. Значок календаря справа. Русская локаль, неделя с понедельника (`DatesProvider`), сегодня обведено. Прошедшие дни, как и раньше в родном поле, не закрыты.
5. **Зелёный день:** светло-зелёная заливка и зелёные цифры (`--mantine-color-green-light`/`-light-color`), выбранный — сплошной зелёный с белыми цифрами (`green-filled`), полужирный — цвета в `SEARCH_LOOK.departureDay` (`theme.ts`); `aria-label` «18 декабря 2026, есть вылеты», `title` «есть вылеты», `data-departure`. Остальные дни — как в Mantine, выбираемые.
6. **Строка под полями дат** (серая, `xs`, `aria-live`): выбраны город и страна, ждём — «Даты вылетов загружаются…»; есть даты — «Зелёным отмечены даты, на которые есть вылеты», если кто-то не ответил — « · не ответил: Crystal Bay»; дат нет, но кто-то ответил — «Вылетов на ближайшие даты поставщики не показывают»; не ответил никто, никто не продаёт или ошибка запроса — «Даты вылетов не получены». Города или страны нет — строки нет. Красных ошибок нет.
7. **Запрос в админке** — react-query `['search', 'departure-dates', город, страна]`, только при выбранных обоих, `staleTime`/`gcTime` 30 минут, без повторов; при смене города или страны — новый ключ, подсветка прежней страны не показывается.

## Global Constraints

1. После задачи — типы (`pnpm --filter @amin/contracts build`, `pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json`, `pnpm --filter @amin/admin typecheck`), eslint и prettier по изменённым файлам, тесты затронутых файлов. В конце (задача 3) — `pnpm test:unit`, `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm build`, `bash scripts/e2e-smoke.sh` и интеграционные тесты затронутых файлов на временном PostgreSQL 16. Полный `pnpm check` в этой среде падает на интеграционных тестах (PostgreSQL 16 вместо 18, часть 65) — не запускается.
2. Не трогаются: поиск и его счётчики, ночной календарь бота, цены, подбор, миграции. Живых запросов к поставщикам нет (ключей нет) — только поддельный SAMO тестов.

Инструменты применения: `T=/tmp/claude-0/s/524875595464/scratchpad/tools`, `P=docs/superpowers/plans/2026-11-17-stage-10/74-departure-dates-in-calendar.md`, рабочая папка — корень ветки; `STEP=<шаг> node $T/apply-plan.mjs $P <задача> .`.

---

### Task 1: Сервер — даты вылетов направления, настройка срока хранения

**Files:**
- Create: `apps/api/src/search/departure-dates.ts`
- Modify: `packages/contracts/src/settings.ts`, `packages/contracts/src/search-panel.ts`, `apps/api/src/search/search-core.module.ts`, `apps/api/src/search/search-options.controller.ts`, `apps/admin/src/i18n/ru.ts` (подпись и подсказка настройки)
- Tests: `apps/api/src/search/departure-dates.spec.ts` (новый), `apps/api/test/departure-dates.int-spec.ts` (новый), `packages/contracts/src/settings.spec.ts`, `packages/contracts/src/search-panel.spec.ts`

- [ ] **Step 1: Тесты**

#### Правка `packages/contracts/src/settings.spec.ts`

Было:

```ts
      'search.cacheMinutes': 5,
```

Стало:

```ts
      'search.cacheMinutes': 5,
      // Stage 10, part 74: the days with departures of the calendar of the form, an hour.
      'search.departureDatesMinutes': 60,
```

#### Правка `packages/contracts/src/settings.spec.ts`

Было:

```ts
      'search.cacheMinutes': { kind: 'integer', min: 0, max: 60, unit: 'minutes' },
```

Стало:

```ts
      'search.cacheMinutes': { kind: 'integer', min: 0, max: 60, unit: 'minutes' },
      'search.departureDatesMinutes': { kind: 'integer', min: 0, max: 1440, unit: 'minutes' },
```

#### Правка `packages/contracts/src/search-panel.spec.ts`

Было:

```ts
import {
  PanelHotelListQuerySchema,
  PanelHotelListResponseSchema,
  SEARCH_PANEL_HOTEL_LIST_MAX,
} from './search-panel.js';
```

Стало:

```ts
import {
  PANEL_DEPARTURE_DATES_MAX,
  PanelDepartureDatesQuerySchema,
  PanelDepartureDatesResponseSchema,
  PanelHotelListQuerySchema,
  PanelHotelListResponseSchema,
  SEARCH_PANEL_HOTEL_LIST_MAX,
} from './search-panel.js';
```

#### Правка `packages/contracts/src/search-panel.spec.ts`

Было:

```ts
describe('PanelHotelListResponseSchema', () => {
```

Стало:

```ts
describe('the days with departures of the calendar of the form (stage 10, part 74)', () => {
  it('takes the city and the country, both', () => {
    expect(
      PanelDepartureDatesQuerySchema.parse({ departure: ' Бишкек', country: 'Вьетнам' }),
    ).toEqual({ departure: 'Бишкек', country: 'Вьетнам' });
    expect(PanelDepartureDatesQuerySchema.safeParse({ departure: 'Бишкек' }).success).toBe(false);
    expect(PanelDepartureDatesQuerySchema.safeParse({ country: 'Вьетнам' }).success).toBe(false);
  });

  it('reads the days as dates and whether each supplier answered', () => {
    const answer = {
      dates: ['2027-01-10', '2027-01-12'],
      suppliers: [
        { supplier: 'kompas', name: 'Kompas', ok: true },
        { supplier: 'crystalbay', name: 'Crystal Bay', ok: false },
      ],
    };
    expect(PanelDepartureDatesResponseSchema.parse(answer)).toEqual(answer);
    expect(
      PanelDepartureDatesResponseSchema.safeParse({ ...answer, dates: ['10.01.2027'] }).success,
    ).toBe(false);
    expect(
      PanelDepartureDatesResponseSchema.safeParse({
        ...answer,
        dates: Array.from({ length: PANEL_DEPARTURE_DATES_MAX + 1 }, () => '2027-01-10'),
      }).success,
    ).toBe(false);
  });
});

describe('PanelHotelListResponseSchema', () => {
```

#### Файл `apps/api/src/search/departure-dates.spec.ts`

```ts
import { SETTINGS, type SearchQuery } from '@amin/contracts';
import type { PinoLogger } from 'nestjs-pino';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SettingsService } from '../settings/settings.service.js';
import { SupplierError } from '../suppliers/supplier-error.js';
import type { SearchableSupplier, SupplierState } from '../suppliers/suppliers.service.js';
import type { TravelSupplier } from '../suppliers/travel-supplier.js';
import {
  DEPARTURE_DATES_CONCURRENCY,
  DepartureDates,
  mergeDepartureDates,
} from './departure-dates.js';
import type { CatalogMatch, SupplierPlan } from './search-catalog.js';

/*
 * The days with departures for the calendar of the «Поиск туров» form (stage 10, part 74 — the
 * owner, 2026-12-08: «если на эти даты нету вылетов то обычным цветом а если есть то зеленым»):
 * SAMO's `SearchTour_CHECKIN` of each supplier that sells the direction, together; one that fails
 * is said, one without the method is not asked; each answer kept `search.departureDatesMinutes`.
 */

const BISHKEK_TURKEY = ['Бишкек', 'Турция'] as const;

const state = (code: string, name: string, n: number): SupplierState => ({
  id: `0199a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5${n}`,
  code,
  name,
  adapter: 'samo',
  envIndex: n,
  enabled: true,
  configured: true,
});

/** A supplier whose `SearchTour_CHECKIN` answers `answer` (days or a failure); null — no method. */
function supplier(code: string, name: string, n: number, answer: string[] | Error | null) {
  const listCheckIns = vi.fn<(departureId: string, countryId: string) => Promise<string[]>>(() =>
    answer instanceof Error ? Promise.reject(answer) : Promise.resolve(answer ?? []),
  );
  const adapter = {
    capabilities: new Set(['search', 'calendar']),
    ...(answer === null ? {} : { listCheckIns }),
  } as unknown as TravelSupplier;
  return { searchable: { supplier: state(code, name, n), adapter }, listCheckIns };
}

/** The plan of a supplier for the city and the country: its own ids of them. */
const plan = (
  { supplier: one, adapter }: SearchableSupplier,
  departureId: string,
  countryId: string,
): SupplierPlan => ({
  supplier: one,
  adapter,
  departureId,
  countryId,
  resortIds: [],
  mealIds: [],
  starGroupIds: [],
});

/** The service over a catalog that matches the city and the country to `plans` (or answers so). */
function service(
  plans: SupplierPlan[] | CatalogMatch,
  minutes: number = SETTINGS['search.departureDatesMinutes'].default,
) {
  const match = vi.fn<
    (query: SearchQuery, suppliers: readonly SearchableSupplier[]) => Promise<CatalogMatch>
  >(() =>
    Promise.resolve<CatalogMatch>(
      Array.isArray(plans) ? { kind: 'matched', plans, unsold: [] } : plans,
    ),
  );
  const warn = vi.fn();
  const dates = new DepartureDates(
    { match },
    {
      searchable: () =>
        Promise.resolve(
          Array.isArray(plans)
            ? plans.map(({ supplier: one, adapter }) => ({ supplier: one, adapter }))
            : [],
        ),
    },
    {
      get: (key: string) =>
        Promise.resolve(key === 'search.departureDatesMinutes' ? minutes : undefined),
    } as unknown as Pick<SettingsService, 'get'>,
    { warn } as unknown as PinoLogger,
  );
  return { dates, match, warn };
}

const KOMPAS_OK = { supplier: 'kompas', name: 'Kompas', ok: true };

describe('DepartureDates', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('keeps the days an hour by default, 0 to a day', () => {
    expect(SETTINGS['search.departureDatesMinutes'].default).toBe(60);
    expect(SETTINGS['search.departureDatesMinutes'].schema.safeParse(0).success).toBe(true);
    expect(SETTINGS['search.departureDatesMinutes'].schema.safeParse(1441).success).toBe(false);
  });

  it('puts the days of the suppliers together, each once and in order', () => {
    expect(
      mergeDepartureDates([['2027-01-12', '2027-01-10'], ['2027-01-10', '2027-01-11'], []]),
    ).toEqual(['2027-01-10', '2027-01-11', '2027-01-12']);
  });

  it('asks each supplier by its own ids of the city and the country, and answers with the days of both', async () => {
    const kompas = supplier('kompas', 'Kompas', 1, ['2027-01-10', '2027-01-12']);
    const crystal = supplier('crystalbay', 'Crystal Bay', 2, ['2027-01-11', '2027-01-12']);
    const { dates, match } = service([
      plan(kompas.searchable, '1', '6'),
      plan(crystal.searchable, '7', '60'),
    ]);

    expect(await dates.of(...BISHKEK_TURKEY)).toEqual({
      dates: ['2027-01-10', '2027-01-11', '2027-01-12'],
      suppliers: [KOMPAS_OK, { supplier: 'crystalbay', name: 'Crystal Bay', ok: true }],
    });
    expect(kompas.listCheckIns).toHaveBeenCalledWith('1', '6');
    expect(crystal.listCheckIns).toHaveBeenCalledWith('7', '60');
    // The catalog is asked as the search asks it: the names, no resort, meal or stars.
    expect(match.mock.calls[0]![0]).toMatchObject({
      departure: 'Бишкек',
      country: 'Турция',
      resorts: [],
      meals: [],
      stars: [],
    });
  });

  it('answers with the days of one supplier when the other fails, and says which did not answer', async () => {
    const kompas = supplier('kompas', 'Kompas', 1, ['2027-01-10']);
    const crystal = supplier(
      'crystalbay',
      'Crystal Bay',
      2,
      new SupplierError({ code: 'timeout', action: 'SearchTour_CHECKIN' }),
    );
    const { dates, warn } = service([
      plan(kompas.searchable, '1', '6'),
      plan(crystal.searchable, '7', '60'),
    ]);

    expect(await dates.of(...BISHKEK_TURKEY)).toEqual({
      dates: ['2027-01-10'],
      suppliers: [KOMPAS_OK, { supplier: 'crystalbay', name: 'Crystal Bay', ok: false }],
    });
    // The supplier's failure is in its error log already (SamoTransport): not logged twice.
    expect(warn).not.toHaveBeenCalled();
  });

  it('logs a failure of our own, and answers all the same', async () => {
    const kompas = supplier('kompas', 'Kompas', 1, new TypeError('not a supplier failure'));
    const { dates, warn } = service([plan(kompas.searchable, '1', '6')]);

    expect(await dates.of(...BISHKEK_TURKEY)).toEqual({
      dates: [],
      suppliers: [{ ...KOMPAS_OK, ok: false }],
    });
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it('does not ask a supplier without the days of departure, nor names it', async () => {
    const kompas = supplier('kompas', 'Kompas', 1, ['2027-01-10']);
    const other = supplier('other', 'Other', 3, null);
    const { dates } = service([
      plan(kompas.searchable, '1', '6'),
      plan(other.searchable, '9', '9'),
    ]);

    expect(await dates.of(...BISHKEK_TURKEY)).toEqual({
      dates: ['2027-01-10'],
      suppliers: [KOMPAS_OK],
    });
  });

  it('answers with no day and no supplier when nobody sells the country from the city', async () => {
    const { dates } = service({
      kind: 'unknown',
      field: 'country',
      values: ['Атлантида'],
      options: ['Турция'],
    });

    expect(await dates.of('Бишкек', 'Атлантида')).toEqual({ dates: [], suppliers: [] });
  });

  it('keeps the days of a supplier `search.departureDatesMinutes`, then asks again', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-08T06:00:00Z'));
    const kompas = supplier('kompas', 'Kompas', 1, ['2027-01-10']);
    const { dates } = service([plan(kompas.searchable, '1', '6')], 60);

    await dates.of(...BISHKEK_TURKEY);
    await dates.of(...BISHKEK_TURKEY);
    expect(kompas.listCheckIns).toHaveBeenCalledTimes(1);
    vi.setSystemTime(new Date('2026-12-08T06:59:00Z'));
    expect((await dates.of(...BISHKEK_TURKEY)).dates).toEqual(['2027-01-10']);
    expect(kompas.listCheckIns).toHaveBeenCalledTimes(1);
    vi.setSystemTime(new Date('2026-12-08T07:00:01Z'));
    await dates.of(...BISHKEK_TURKEY);
    expect(kompas.listCheckIns).toHaveBeenCalledTimes(2);
  });

  it('keeps nothing with the setting at 0, nor an answer that failed', async () => {
    const kompas = supplier('kompas', 'Kompas', 1, ['2027-01-10']);
    const { dates } = service([plan(kompas.searchable, '1', '6')], 0);
    await dates.of(...BISHKEK_TURKEY);
    await dates.of(...BISHKEK_TURKEY);
    expect(kompas.listCheckIns).toHaveBeenCalledTimes(2);

    const crystal = supplier(
      'crystalbay',
      'Crystal Bay',
      2,
      new SupplierError({ code: 'unavailable', action: 'SearchTour_CHECKIN' }),
    );
    const failing = service([plan(crystal.searchable, '7', '60')], 60);
    await failing.dates.of(...BISHKEK_TURKEY);
    await failing.dates.of(...BISHKEK_TURKEY);
    expect(crystal.listCheckIns).toHaveBeenCalledTimes(2);
  });

  it('asks at most DEPARTURE_DATES_CONCURRENCY directions of a supplier at a time', async () => {
    const kompas = supplier('kompas', 'Kompas', 1, []);
    const answers: (() => void)[] = [];
    kompas.listCheckIns.mockImplementation(
      () => new Promise((resolve) => answers.push(() => resolve(['2027-01-10']))),
    );
    const { dates, match } = service([plan(kompas.searchable, '1', '6')]);
    for (const country of ['6', '7', '8']) {
      match.mockResolvedValueOnce({
        kind: 'matched',
        plans: [plan(kompas.searchable, '1', country)],
        unsold: [],
      });
    }
    const asked = [
      dates.of('Бишкек', 'Турция'),
      dates.of('Бишкек', 'Египет'),
      dates.of('Бишкек', 'ОАЭ'),
    ];
    await vi.waitFor(() => expect(kompas.listCheckIns).toHaveBeenCalledTimes(2));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(kompas.listCheckIns).toHaveBeenCalledTimes(DEPARTURE_DATES_CONCURRENCY);
    answers.shift()!();
    await vi.waitFor(() => expect(kompas.listCheckIns).toHaveBeenCalledTimes(3));
    answers.forEach((answer) => answer());
    expect((await Promise.all(asked)).map((one) => one.dates)).toEqual([
      ['2027-01-10'],
      ['2027-01-10'],
      ['2027-01-10'],
    ]);
  });

  it('a second request while the first is asked waits for the same answer', async () => {
    const kompas = supplier('kompas', 'Kompas', 1, ['2027-01-10']);
    const { dates } = service([plan(kompas.searchable, '1', '6')]);
    const [one, two] = await Promise.all([
      dates.of(...BISHKEK_TURKEY),
      dates.of(...BISHKEK_TURKEY),
    ]);
    expect(one).toEqual(two);
    expect(kompas.listCheckIns).toHaveBeenCalledTimes(1);
  });
});
```

#### Файл `apps/api/test/departure-dates.int-spec.ts`

```ts
import { ApiErrorSchema, PanelDepartureDatesResponseSchema } from '@amin/contracts';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import type { PinoLogger } from 'nestjs-pino';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { Db } from '../src/db/client.js';
import { DATABASE } from '../src/db/database.module.js';
import { suppliers } from '../src/db/schema.js';
import { DepartureDates } from '../src/search/departure-dates.js';
import { SearchCatalog } from '../src/search/search-catalog.js';
import { SettingsService } from '../src/settings/settings.service.js';
import { SuppliersService } from '../src/suppliers/suppliers.service.js';
import { signIn, type SignedInManager } from './support/auth.js';
import { createTestApp } from './support/create-test-app.js';
import { FakeSamoServer } from './support/fake-samo-server.js';
import {
  clearSearchCatalog,
  type SearchSuppliers,
  seedSearchCatalog,
} from './support/search-catalog.js';

/*
 * The days with departures of a direction for the calendar of the «Поиск туров» form (stage 10,
 * part 74): `GET /api/search/departure-dates` over the small catalog of both suppliers
 * (support/search-catalog.ts — Kompas sells Turkey from Bishkek as `1` → `6`, Crystal Bay as `7` →
 * `60`) and a fake SAMO of each answering `SearchTour_CHECKIN`.
 */

const KOMPAS_TOKEN = 'fake-samo-token-departure-dates-kompas';
const CRYSTAL_TOKEN = 'fake-samo-token-departure-dates-crystal';
const TURKEY = `?departure=${encodeURIComponent('Бишкек')}&country=${encodeURIComponent('Турция')}`;

/** SAMO's answer of `SearchTour_CHECKIN`: the days from `start`, a digit a day (0 — no tour). */
const checkIns = (start: string, valid: string) => ({
  json: { SearchTour_CHECKIN: { start, valid } },
});

describe('the days with departures of the search form (stage 10, part 74)', () => {
  let kompasFake: FakeSamoServer;
  let crystalFake: FakeSamoServer;
  let app: NestFastifyApplication;
  let db: Db;
  let ids: SearchSuppliers;
  let manager: SignedInManager;

  const get = (query: string, cookie: string | null = manager.cookie) =>
    app.inject({
      method: 'GET',
      url: `/api/search/departure-dates${query}`,
      headers: cookie === null ? {} : { cookie },
    });
  const checkInRequests = (fake: FakeSamoServer) =>
    fake.requests.filter((request) => request.action === 'SearchTour_CHECKIN');

  beforeAll(async () => {
    kompasFake = await FakeSamoServer.start(KOMPAS_TOKEN);
    crystalFake = await FakeSamoServer.start(CRYSTAL_TOKEN);
    app = await createTestApp({
      env: {
        SUPPLIER_1_BASE_URL: kompasFake.baseUrl,
        SUPPLIER_1_API_TOKEN: KOMPAS_TOKEN,
        SUPPLIER_2_BASE_URL: crystalFake.baseUrl,
        SUPPLIER_2_API_TOKEN: CRYSTAL_TOKEN,
      },
    });
    db = app.get<Db>(DATABASE);
    const rows = await db.select().from(suppliers);
    ids = {
      kompas: rows.find((row) => row.code === 'kompas')!.id,
      crystalbay: rows.find((row) => row.code === 'crystalbay')!.id,
    };
    await seedSearchCatalog(db, ids);
    manager = await signIn(app, { role: 'manager' });
  });

  afterEach(() => {
    kompasFake.reset();
    crystalFake.reset();
  });

  afterAll(async () => {
    await clearSearchCatalog(db, ids);
    await app.close();
    await kompasFake.close();
    await crystalFake.close();
  });

  it('needs a session', async () => {
    const res = await get(TURKEY, null);

    expect(res.statusCode).toBe(401);
  });

  it('is open to a manager and to an administrator: the days of both suppliers, then kept', async () => {
    kompasFake.reply('SearchTour_CHECKIN', checkIns('20270110', '0110'));
    crystalFake.reply('SearchTour_CHECKIN', checkIns('20270111', '101'));
    const admin = await signIn(app, { role: 'admin' });

    for (const who of [manager, admin]) {
      const res = await get(TURKEY, who.cookie);

      expect(res.statusCode, who.manager.role).toBe(200);
      expect(PanelDepartureDatesResponseSchema.parse(res.json())).toEqual({
        dates: ['2027-01-11', '2027-01-12', '2027-01-13'],
        suppliers: [
          { supplier: 'kompas', name: 'Kompas', ok: true },
          { supplier: 'crystalbay', name: 'Crystal Bay', ok: true },
        ],
      });
    }
    // Each asked once, by its own ids of Bishkek and Turkey: the second answer was kept.
    expect(checkInRequests(kompasFake).map((request) => request.params)).toEqual([
      expect.objectContaining({ TOWNFROMINC: '1', STATEINC: '6' }),
    ]);
    expect(checkInRequests(crystalFake).map((request) => request.params)).toEqual([
      expect.objectContaining({ TOWNFROMINC: '7', STATEINC: '60' }),
    ]);
  });

  it('answers with the days of one supplier when the other fails, and says which', async () => {
    kompasFake.reply('SearchTour_CHECKIN', checkIns('20270110', '01'));
    crystalFake.reply('SearchTour_CHECKIN', { status: 500 });
    // A service of its own: the routes' one keeps the answers of the test before.
    const dates = new DepartureDates(
      app.get(SearchCatalog, { strict: false }),
      app.get(SuppliersService, { strict: false }),
      app.get(SettingsService, { strict: false }),
      { warn: () => undefined } as unknown as PinoLogger,
    );

    expect(await dates.of('Бишкек', 'Турция')).toEqual({
      dates: ['2027-01-11'],
      suppliers: [
        { supplier: 'kompas', name: 'Kompas', ok: true },
        { supplier: 'crystalbay', name: 'Crystal Bay', ok: false },
      ],
    });
  });

  it('answers with no day and no supplier for a country nobody sells from the city', async () => {
    const res = await get(
      `?departure=${encodeURIComponent('Бишкек')}&country=${encodeURIComponent('Атлантида')}`,
    );

    expect(res.statusCode).toBe(200);
    expect(PanelDepartureDatesResponseSchema.parse(res.json())).toEqual({
      dates: [],
      suppliers: [],
    });
    expect(checkInRequests(kompasFake)).toHaveLength(0);
  });

  it('refuses a request without the country', async () => {
    const res = await get(`?departure=${encodeURIComponent('Бишкек')}`);

    expect(res.statusCode).toBe(400);
    expect(ApiErrorSchema.parse(res.json()).code).toBe('VALIDATION_FAILED');
  });
});
```

- [ ] **Step 2: Тесты падают**

```bash
pnpm exec vitest run packages/contracts/src/settings.spec.ts packages/contracts/src/search-panel.spec.ts apps/api/src/search/departure-dates.spec.ts
```

Вывод (до кода):

```
     × starts from the values of the stage plan
     × pins the input of every setting, and its schema takes exactly that range
     × takes the city and the country, both
     × reads the days as dates and whether each supplier answered
 FAIL  |api (unit)| src/search/departure-dates.spec.ts
Error: Cannot find module './departure-dates.js' imported from …/apps/api/src/search/departure-dates.spec.ts
 FAIL  |contracts| src/search-panel.spec.ts > … > takes the city and the country, both
TypeError: Cannot read properties of undefined (reading 'parse')
 FAIL  |contracts| src/settings.spec.ts > the settings registry > starts from the values of the stage plan
AssertionError: expected { …(94) } to deeply equal { 'ai.enabled': false, …(94) }
 Test Files  3 failed (3)
      Tests  4 failed | 160 passed (164)
```

Интеграционный `departure-dates.int-spec.ts` до кода не запускался (нужна база; без `departure-dates.ts` он не импортируется) — запущен после кода, Step 4.

- [ ] **Step 3: Код**

#### Правка `packages/contracts/src/settings.ts`

Было:

```ts
  'search.cacheMinutes': integerSetting('search', { min: 0, max: 60, unit: 'minutes' }, 5),
```

Стало:

```ts
  'search.cacheMinutes': integerSetting('search', { min: 0, max: 60, unit: 'minutes' }, 5),
  /**
   * How long the days with departures of a direction of a supplier are kept for the calendar of
   * the «Поиск туров» form (stage 10, part 74): SAMO's `SearchTour_CHECKIN` takes 5–15 s at Kompas,
   * and the days change rarely; 0 — asked each time.
   */
  'search.departureDatesMinutes': integerSetting(
    'search',
    { min: 0, max: 1440, unit: 'minutes' },
    60,
  ),
```

#### Правка `packages/contracts/src/search-panel.ts`

Было:

```ts
export type PanelHotelListResponse = z.infer<typeof PanelHotelListResponseSchema>;
```

Стало:

```ts
export type PanelHotelListResponse = z.infer<typeof PanelHotelListResponseSchema>;

/*
 * The days with departures of a direction for the calendar of the form (stage 10, part 74 — the
 * owner, 2026-12-08: «когда в поиске туров открываю календарь для выбора дат нужно там уже зеленым
 * показывать даты вылета есть или нет»): SAMO's `SearchTour_CHECKIN` of every supplier that sells
 * the country from the city.
 */

/** The days of one answer at most: SAMO counts some 18 months ahead (SEARCH_MAX_DAYS_AHEAD). */
export const PANEL_DEPARTURE_DATES_MAX = 1_000;

/** Query of `GET /api/search/departure-dates`: the city and the country as the form names them. */
export const PanelDepartureDatesQuerySchema = z.object({
  departure: SearchNameSchema,
  country: SearchNameSchema,
});
export type PanelDepartureDatesQuery = z.infer<typeof PanelDepartureDatesQuerySchema>;

/** A supplier asked for the days: `ok` — it answered, with days or without. */
export const PanelDepartureSupplierSchema = z.object({
  supplier: z.string(),
  name: z.string(),
  ok: z.boolean(),
});
export type PanelDepartureSupplier = z.infer<typeof PanelDepartureSupplierSchema>;

/**
 * Response of `GET /api/search/departure-dates`: the days with tours at any supplier, in order; the
 * suppliers asked (one without the days of departure is not); none — nobody sells the direction.
 */
export const PanelDepartureDatesResponseSchema = z.object({
  dates: z.array(z.iso.date()).max(PANEL_DEPARTURE_DATES_MAX),
  suppliers: z.array(PanelDepartureSupplierSchema).max(SEARCH_PANEL_SUPPLIERS_MAX),
});
export type PanelDepartureDatesResponse = z.infer<typeof PanelDepartureDatesResponseSchema>;
```

#### Файл `apps/api/src/search/departure-dates.ts`

```ts
import {
  PANEL_DEPARTURE_DATES_MAX,
  type PanelDepartureDatesResponse,
  type SearchQuery,
} from '@amin/contracts';
import { Inject, Injectable } from '@nestjs/common';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import { settingOf } from '../settings/setting-value.js';
import { SettingsService } from '../settings/settings.service.js';
import { ConcurrencyLimit } from '../suppliers/concurrency-limit.js';
import { SupplierError } from '../suppliers/supplier-error.js';
import { SuppliersService } from '../suppliers/suppliers.service.js';
import { SearchCatalog, type SupplierPlan } from './search-catalog.js';

/*
 * The days with departures of a direction for the calendar of the «Поиск туров» form (stage 10,
 * part 74 — the owner, 2026-12-08: «когда в поиске туров открываю календарь для выбора дат нужно
 * там уже зеленым показывать даты вылета есть или нет… посмотри по документации api как это можно
 * легко получить»): SAMO's `SearchTour_CHECKIN` of the city and the country (the adapter's
 * `listCheckIns` — the call of the night's calendar of the bot, DestinationCalendar.sync — through
 * the same transport: its slots, time limit and error log), of every supplier the search asks for
 * them (SearchCatalog.match), together. Not a request of a search: `search.maxRequestsPerSearch`
 * does not count it. 5–15 s a supplier at Kompas: each answer is kept
 * `search.departureDatesMinutes` in this process.
 */

/** The directions of the suppliers kept at most; the oldest goes first. */
export const DEPARTURE_DATES_CACHE_ENTRIES = 200;

/**
 * `SearchTour_CHECKIN` of the calendar at a time per supplier (5–15 s each at Kompas): the other
 * slots of `search.supplierConcurrency` stay the searches' while a manager runs through countries.
 */
export const DEPARTURE_DATES_CONCURRENCY = 2;

/**
 * A request of the city and the country alone, for SearchCatalog.match: it reads the names, the
 * resorts, meals and stars of a request — none here; the dates, nights and party it does not read.
 */
function directionQuery(departure: string, country: string): SearchQuery {
  return {
    departure,
    country,
    resorts: [],
    checkIn: { from: '2000-01-01', to: '2000-01-01' },
    nights: { from: 1, to: 1 },
    adults: 1,
    childrenAges: [],
    meals: [],
    stars: [],
  };
}

/** The days of several suppliers together: each once, in order, PANEL_DEPARTURE_DATES_MAX at most. */
export function mergeDepartureDates(lists: readonly (readonly string[])[]): string[] {
  return [...new Set(lists.flat())].sort().slice(0, PANEL_DEPARTURE_DATES_MAX);
}

@Injectable()
export class DepartureDates {
  /** The days of a direction of a supplier (`<supplier id>:<city id>:<country id>`), when asked. */
  readonly #cache = new Map<string, { at: number; dates: Promise<string[]> }>();

  /** The calendar's own limit of each supplier (by its id). */
  readonly #limits = new Map<string, ConcurrencyLimit>();

  constructor(
    @Inject(SearchCatalog) private readonly catalog: Pick<SearchCatalog, 'match'>,
    @Inject(SuppliersService) private readonly suppliers: Pick<SuppliersService, 'searchable'>,
    @Inject(SettingsService) private readonly settings: Pick<SettingsService, 'get'>,
    @InjectPinoLogger(DepartureDates.name) private readonly logger: PinoLogger,
  ) {}

  /**
   * The days with departures from `departure` to `country` (the names of the form) of every
   * supplier switched on that sells the direction and has the days of departure, and whether each
   * answered; a failure of one never fails the answer. Nobody sells it — no day, no supplier.
   */
  async of(departure: string, country: string): Promise<PanelDepartureDatesResponse> {
    const match = await this.catalog.match(
      directionQuery(departure, country),
      await this.suppliers.searchable(),
    );
    if (match.kind !== 'matched') return { dates: [], suppliers: [] };
    const minutes = await settingOf(this.settings, 'search.departureDatesMinutes');
    const answers = await Promise.all(
      match.plans
        .filter((plan) => plan.adapter.listCheckIns !== undefined)
        .map(async (plan) => ({ plan, dates: await this.#read(plan, minutes) })),
    );
    return {
      dates: mergeDepartureDates(answers.map(({ dates }) => dates ?? [])),
      suppliers: answers.map(({ plan, dates }) => ({
        supplier: plan.supplier.code,
        name: plan.supplier.name,
        ok: dates !== undefined,
      })),
    };
  }

  /** The days of one supplier (#cached); undefined — it failed. */
  async #read(plan: SupplierPlan, minutes: number): Promise<string[] | undefined> {
    try {
      return await this.#cached(plan, minutes);
    } catch (error) {
      // The supplier's own failure is in its error log already (SamoTransport); ours is told here.
      if (!(error instanceof SupplierError)) {
        this.logger.warn(
          { err: error, supplier: plan.supplier.code },
          'the days of departure of a supplier were not read',
        );
      }
      return undefined;
    }
  }

  /**
   * The days of a direction of a supplier, kept `minutes` from when they were asked (0 — asked each
   * time): a second request meanwhile waits for the same answer; a failed one is not kept.
   */
  #cached(plan: SupplierPlan, minutes: number): Promise<string[]> {
    const ask = (): Promise<string[]> => {
      let limit = this.#limits.get(plan.supplier.id);
      if (limit === undefined) {
        limit = new ConcurrencyLimit(DEPARTURE_DATES_CONCURRENCY);
        this.#limits.set(plan.supplier.id, limit);
      }
      return limit.run(
        async () => (await plan.adapter.listCheckIns?.(plan.departureId, plan.countryId)) ?? [],
      );
    };
    if (minutes <= 0) return ask();
    const key = `${plan.supplier.id}:${plan.departureId}:${plan.countryId}`;
    const now = Date.now();
    const kept = this.#cache.get(key);
    if (kept !== undefined && now - kept.at < minutes * 60_000) return kept.dates;
    const dates = ask();
    this.#cache.delete(key);
    this.#cache.set(key, { at: now, dates });
    for (const [oldest] of this.#cache) {
      if (this.#cache.size <= DEPARTURE_DATES_CACHE_ENTRIES) break;
      this.#cache.delete(oldest);
    }
    dates.catch(() => {
      if (this.#cache.get(key)?.dates === dates) this.#cache.delete(key);
    });
    return dates;
  }
}
```

#### Правка `apps/api/src/search/search-core.module.ts`

Было:

```ts
import { SuppliersModule } from '../suppliers/suppliers.module.js';
```

Стало:

```ts
import { SuppliersModule } from '../suppliers/suppliers.module.js';
import { DepartureDates } from './departure-dates.js';
```

#### Правка `apps/api/src/search/search-core.module.ts`

Было:

```ts
    PriorityHotels,
    OfferStudy,
    // The setting `search.deadlineSeconds` at each search (stage 10, part 40).
```

Стало:

```ts
    PriorityHotels,
    OfferStudy,
    // The days with departures of the calendar of the «Поиск туров» form (stage 10, part 74).
    DepartureDates,
    // The setting `search.deadlineSeconds` at each search (stage 10, part 40).
```

#### Правка `apps/api/src/search/search-core.module.ts`

Было:

```ts
    HotelsModule,
    PriorityHotels,
  ],
})
export class SearchCoreModule {}
```

Стало:

```ts
    HotelsModule,
    PriorityHotels,
    DepartureDates,
  ],
})
export class SearchCoreModule {}
```

#### Правка `apps/api/src/search/search-options.controller.ts`

Было:

```ts
import {
  type BudgetCurrenciesResponse,
  type PanelHotelListQuery,
```

Стало:

```ts
import {
  type BudgetCurrenciesResponse,
  type PanelDepartureDatesQuery,
  PanelDepartureDatesQuerySchema,
  type PanelDepartureDatesResponse,
  type PanelHotelListQuery,
```

#### Правка `apps/api/src/search/search-options.controller.ts`

Было:

```ts
import { SettingsService } from '../settings/settings.service.js';
import { SearchHotelList } from './search-hotel-list.js';
```

Стало:

```ts
import { SettingsService } from '../settings/settings.service.js';
import { DepartureDates } from './departure-dates.js';
import { SearchHotelList } from './search-hotel-list.js';
```

#### Правка `apps/api/src/search/search-options.controller.ts`

Было:

```ts
    private readonly hotels: SearchHotelList,
  ) {}
```

Стало:

```ts
    private readonly hotels: SearchHotelList,
    private readonly dates: DepartureDates,
  ) {}
```

#### Правка `apps/api/src/search/search-options.controller.ts`

Было:

```ts
    return this.hotels.list(query);
  }
```

Стало:

```ts
    return this.hotels.list(query);
  }

  /**
   * `?departure=…&country=…`: the days with departures of the direction for the calendar of the
   * form (stage 10, part 74), of every supplier that sells it — up to some 15 s the first time,
   * then kept `search.departureDatesMinutes`.
   */
  @Get('departure-dates')
  departureDates(
    @Query(new ZodValidationPipe(PanelDepartureDatesQuerySchema)) query: PanelDepartureDatesQuery,
  ): Promise<PanelDepartureDatesResponse> {
    return this.dates.of(query.departure, query.country);
  }
```

#### Правка `apps/admin/src/i18n/ru.ts`

Было:

```ts
        cacheMinutes: {
          label: 'Срок кеша поиска',
          hint: 'Сколько повтор того же поиска получает готовый результат без запросов к поставщикам. 0 — кеш не используется.',
        },
```

Стало:

```ts
        cacheMinutes: {
          label: 'Срок кеша поиска',
          hint: 'Сколько повтор того же поиска получает готовый результат без запросов к поставщикам. 0 — кеш не используется.',
        },
        departureDatesMinutes: {
          label: 'Срок хранения дат вылетов',
          hint: 'Сколько минут даты вылетов для календаря «Поиска туров» (зелёные дни) берутся повторно без запроса к поставщику — отдельно по каждому поставщику, городу вылета и стране. Запрос идёт 5–15 секунд, а даты меняются редко. 0 — не хранить: каждый раз спрашивать заново.',
        },
```

- [ ] **Step 4: Тесты проходят, коммит**

```bash
pnpm --filter @amin/contracts build
pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json
pnpm --filter @amin/admin typecheck
pnpm exec vitest run packages/contracts/src/settings.spec.ts packages/contracts/src/search-panel.spec.ts apps/api/src/search/departure-dates.spec.ts apps/admin/src/settings apps/admin/src/pages/settings-page.spec.tsx
git add apps packages pnpm-lock.yaml && git commit -m "feat(search): stage 10, part 74 — the days with departures of a direction for the calendar of the form, kept search.departureDatesMinutes"
```

Вывод: типы — без ошибок; `Test Files  9 passed (9)`, `Tests  308 passed (308)`; `departure-dates.spec.ts` — 9 тестов. Интеграционный на временном PostgreSQL 16: `apps/api/test/departure-dates.int-spec.ts` — `Test Files  1 passed (1)`, `Tests  5 passed (5)`. eslint по `departure-dates.spec.ts` нашёл неиспользуемые параметры подделок (`_departureId`, `_query`…) и два лишних приведения типов, prettier — одну длинную строку: исправлено одинаково в коде и в тексте плана (типизированные `vi.fn<…>()`, без `as unknown as` у каталога и поставщиков). Проверка «план = дерево» (HEAD + шаги 1 и 3 во временной папке) — 10 файлов совпали.

---

### Task 2: Админка — календарь дат с зелёными днями вылета

**Files:**
- Create: `apps/admin/src/search/departure-dates.tsx`
- Modify: `apps/admin/package.json` (+ `pnpm-lock.yaml` командой `pnpm install`), `apps/admin/src/app.tsx`, `apps/admin/src/theme.ts`, `apps/admin/src/api/search.ts`, `apps/admin/src/search/use-search.ts`, `apps/admin/src/search/search-form-values.ts`, `apps/admin/src/search/search-form.tsx`, `apps/admin/src/i18n/ru.ts`, `apps/admin/e2e/search-mock.ts`, `apps/admin/e2e/shots.ts`
- Tests: `apps/admin/src/search/search-form-values.spec.ts`, `apps/admin/src/pages/search-page.spec.tsx`

- [ ] **Step 1: Тесты**

#### Правка `apps/admin/src/search/search-form-values.spec.ts`

Было:

```ts
import {
  bishkekDate,
  formErrorsOf,
  initialSearchForm,
  type SearchFormValues,
  toPanelRequest,
  toSearchQuery,
} from './search-form-values.js';
```

Стало:

```ts
import {
  bishkekDate,
  formDayText,
  formErrorsOf,
  initialSearchForm,
  parseFormDay,
  type SearchFormValues,
  toPanelRequest,
  toSearchQuery,
} from './search-form-values.js';
```

#### Правка `apps/admin/src/search/search-form-values.spec.ts`

Было:

```ts
describe('toSearchQuery', () => {
```

Стало:

```ts
describe('the dates of the date fields (stage 10, part 74)', () => {
  it('writes a date as the field shows it', () => {
    expect(formDayText('2026-12-18')).toBe('18.12.2026');
    expect(formDayText('2027-01-08')).toBe('08.01.2027');
  });

  it('reads a date typed into the field: whole dates of the calendar only', () => {
    expect(parseFormDay('18.12.2026')).toBe('2026-12-18');
    expect(parseFormDay(' 8.1.2027 ')).toBe('2027-01-08');
    expect(parseFormDay('18/12/2026')).toBe('2026-12-18');
    expect(parseFormDay('18-12-2026')).toBe('2026-12-18');
    expect(parseFormDay('2026-12-18')).toBe('2026-12-18');
    expect(parseFormDay('29.02.2028')).toBe('2028-02-29');
    // Typed so far, or not a day of the calendar: the value stays.
    expect(parseFormDay('18.12.202')).toBeNull();
    expect(parseFormDay('31.02.2027')).toBeNull();
    expect(parseFormDay('29.02.2027')).toBeNull();
    expect(parseFormDay('18.13.2026')).toBeNull();
    expect(parseFormDay('')).toBeNull();
    expect(parseFormDay('завтра')).toBeNull();
  });
});

describe('toSearchQuery', () => {
```

#### Правка `apps/admin/src/pages/search-page.spec.tsx`

Было:

```ts
import { bishkekDate } from '../search/search-form-values.js';
```

Стало:

```ts
import { bishkekDate, formDayText } from '../search/search-form-values.js';
```

#### Правка `apps/admin/src/pages/search-page.spec.tsx`

Было:

```ts
    expect(screen.getByLabelText('Вылет по')).toHaveValue(bishkekDate(10));
```

Стало:

```ts
    expect(screen.getByLabelText('Вылет по')).toHaveValue(formDayText(bishkekDate(10)));
```

#### Правка `apps/admin/src/pages/search-page.spec.tsx`

Было:

```ts
  it('searches with what the form says: the meal level, the suppliers ticked, an id of its progress', async () => {
```

Стало:

```ts
  // The days with departures in the calendar of the dates (stage 10, part 74 — the owner,
  // 2026-12-08: «если на эти даты нету вылетов то обычным цветом а если есть то зеленым»).
  it('asks the days with departures of the city and the country chosen, and marks them green in the calendar', async () => {
    const api = signedIn();
    // The month the calendar of «Вылет по» opens on: that of its date.
    const month = bishkekDate(7).slice(0, 7);
    const [year, monthNumber] = month.split('-');
    api.on('GET', '/search/departure-dates', {
      status: 200,
      body: {
        dates: [`${month}-10`, `${month}-20`],
        suppliers: [
          { supplier: 'kompas', name: 'Kompas', ok: true },
          { supplier: 'crystalbay', name: 'Crystal Bay', ok: false },
        ],
      },
    });
    const { user } = renderApp('/search');
    await user.click(await screen.findByRole('combobox', { name: /^Город вылета/ }));
    await user.click(await screen.findByRole('option', { name: 'Бишкек' }));
    // Not before the country is chosen.
    expect(requests(api, 'GET /api/search/departure-dates')).toHaveLength(0);
    await user.click(screen.getByRole('combobox', { name: /^Страна/ }));
    await user.click(await screen.findByRole('option', { name: 'Вьетнам' }));

    expect(
      await screen.findByText(
        'Зелёным отмечены даты, на которые есть вылеты · не ответил: Crystal Bay',
      ),
    ).toBeInTheDocument();
    expect(requests(api, 'GET /api/search/departure-dates').map((call) => call.search)).toEqual([
      `?departure=${encodeURIComponent('Бишкек')}&country=${encodeURIComponent('Вьетнам')}`,
    ]);
    const to = screen.getByRole('textbox', { name: 'Вылет по' });
    expect(to).toHaveValue(formDayText(bishkekDate(7)));
    await user.click(to);
    const green = await screen.findAllByRole('button', { name: /, есть вылеты$/ });
    expect(green.map((day) => day.textContent)).toEqual(['10', '20']);
    expect(green[0]).toHaveAttribute('title', 'есть вылеты');
    expect(green[0]).toHaveAttribute('data-departure');
    // A green day chosen.
    await user.click(green[1]!);
    expect(to).toHaveValue(`20.${monthNumber}.${year}`);
    // A day without departures is chosen all the same: a supplier's data may lack a day.
    await user.click(to);
    const plain = await screen.findByRole('button', { name: new RegExp(`^15 \\S+ ${year}$`) });
    expect(plain).not.toHaveAttribute('data-departure');
    await user.click(plain);
    expect(to).toHaveValue(`15.${monthNumber}.${year}`);
    // A date typed.
    await user.clear(to);
    await user.type(to, `11.${monthNumber}.${year}`);
    await user.tab();
    expect(to).toHaveValue(`11.${monthNumber}.${year}`);
  });

  it('says while the days with departures load, when the suppliers show none, and when none answered', async () => {
    const api = signedIn();
    let answer: (response: MockResponse) => void = () => undefined;
    api.on(
      'GET',
      '/search/departure-dates',
      () =>
        new Promise<MockResponse>((resolve) => {
          answer = resolve;
        }),
    );
    const { user } = renderApp('/search');
    await chooseVietnam(user);

    expect(await screen.findByText('Даты вылетов загружаются…')).toBeInTheDocument();
    answer({
      status: 200,
      body: { dates: [], suppliers: [{ supplier: 'kompas', name: 'Kompas', ok: true }] },
    });
    expect(
      await screen.findByText('Вылетов на ближайшие даты поставщики не показывают'),
    ).toBeInTheDocument();

    api.on('GET', '/search/departure-dates', {
      status: 200,
      body: {
        dates: [],
        suppliers: [
          { supplier: 'kompas', name: 'Kompas', ok: false },
          { supplier: 'crystalbay', name: 'Crystal Bay', ok: false },
        ],
      },
    });
    await user.click(screen.getByRole('combobox', { name: /^Страна/ }));
    await user.click(await screen.findByRole('option', { name: 'Турция' }));

    expect(await screen.findByText('Даты вылетов не получены')).toBeInTheDocument();
    await user.click(screen.getByRole('textbox', { name: 'Вылет с' }));
    expect(screen.queryAllByRole('button', { name: /, есть вылеты$/ })).toHaveLength(0);
  });

  it('searches with what the form says: the meal level, the suppliers ticked, an id of its progress', async () => {
```

- [ ] **Step 2: Тесты падают**

```bash
pnpm exec vitest run apps/admin/src/search/search-form-values.spec.ts apps/admin/src/pages/search-page.spec.tsx
```

Вывод (до кода):

```
     × writes a date as the field shows it
     × reads a date typed into the field: whole dates of the calendar only
     × asks the days with departures of the city and the country chosen, and marks them green in the calendar
     × says while the days with departures load, when the suppliers show none, and when none answered
     × says when nothing was found
 FAIL  |admin| src/search/search-form-values.spec.ts > … > writes a date as the field shows it
TypeError: formDayText is not a function
 FAIL  |admin| src/pages/search-page.spec.tsx > … > asks the days with departures …
TestingLibraryElementError: Unable to find an element with the text: Зелёным отмечены даты, на которые есть вылеты · не ответил: Crystal Bay. …
 FAIL  |admin| src/pages/search-page.spec.tsx > … > says while the days with departures load, …
TestingLibraryElementError: Unable to find an element with the text: Даты вылетов загружаются….
 FAIL  |admin| src/pages/search-page.spec.tsx > … > says when nothing was found
TypeError: formDayText is not a function
 Test Files  2 failed (2)
      Tests  5 failed | 65 passed (70)
```

- [ ] **Step 3: Код**

#### Правка `apps/admin/package.json`

Было:

```json
    "@mantine/core": "9.7.1",
    "@mantine/hooks": "9.7.1",
    "@mantine/notifications": "9.7.1",
    "@tabler/icons-react": "3.51.0",
    "@tanstack/react-query": "5.104.1",
    "i18next": "26.4.2",
```

Стало:

```json
    "@mantine/core": "9.7.1",
    "@mantine/dates": "9.7.1",
    "@mantine/hooks": "9.7.1",
    "@mantine/notifications": "9.7.1",
    "@tabler/icons-react": "3.51.0",
    "@tanstack/react-query": "5.104.1",
    "dayjs": "1.11.23",
    "i18next": "26.4.2",
```

Затем `pnpm install` — `pnpm-lock.yaml` в коммит задачи.

#### Правка `apps/admin/src/app.tsx`

Было:

```tsx
import '@mantine/core/styles.css';
```

Стало:

```tsx
import '@mantine/core/styles.css';
// The calendar of the dates of «Поиск туров» (stage 10, part 74).
import '@mantine/dates/styles.css';
```

#### Правка `apps/admin/src/theme.ts`

Было:

```ts
    good: 'teal',
  },
```

Стало:

```ts
    good: 'teal',
  },
  /**
   * A day with departures in the calendar of the dates of the form (stage 10, part 74 — the owner:
   * «если есть то зеленым»): light green with green figures; filled green when chosen.
   */
  departureDay: {
    free: {
      background: 'var(--mantine-color-green-light)',
      color: 'var(--mantine-color-green-light-color)',
    },
    chosen: {
      background: 'var(--mantine-color-green-filled)',
      color: 'var(--mantine-color-white)',
    },
  },
```

#### Правка `apps/admin/src/api/search.ts`

Было:

```ts
  PanelChargesResponseSchema,
  type PanelHotelListQuery,
```

Стало:

```ts
  PanelChargesResponseSchema,
  type PanelDepartureDatesQuery,
  type PanelDepartureDatesResponse,
  PanelDepartureDatesResponseSchema,
  type PanelHotelListQuery,
```

#### Правка `apps/admin/src/api/search.ts`

Было:

```ts
/** The hotels of a country the form may name, by words of the name. */
```

Стало:

```ts
/**
 * The days with departures of the city and the country for the calendar of the form (stage 10,
 * part 74): up to some 15 s the first time — the suppliers are asked — then kept by the server.
 */
export function getDepartureDates(
  query: PanelDepartureDatesQuery,
  signal?: AbortSignal,
): Promise<PanelDepartureDatesResponse> {
  const params = new URLSearchParams({ departure: query.departure, country: query.country });
  return apiRequest(`/search/departure-dates?${params.toString()}`, {
    schema: PanelDepartureDatesResponseSchema,
    signal,
  });
}

/** The hotels of a country the form may name, by words of the name. */
```

#### Правка `apps/admin/src/search/use-search.ts`

Было:

```ts
  getClientText,
  getOfferContents,
```

Стало:

```ts
  getClientText,
  getDepartureDates,
  getOfferContents,
```

#### Правка `apps/admin/src/search/use-search.ts`

Было:

```ts
const HOTEL_LIST_STALE_MS = 10 * 60_000;
```

Стало:

```ts
const HOTEL_LIST_STALE_MS = 10 * 60_000;
/** The days with departures are kept half an hour within the page (the server — an hour). */
const DEPARTURE_DATES_STALE_MS = 30 * 60_000;
```

#### Правка `apps/admin/src/search/use-search.ts`

Было:

```ts
    enabled: departure !== null && country !== null,
    staleTime: HOTEL_LIST_STALE_MS,
    gcTime: HOTEL_LIST_STALE_MS,
    retry: false,
  });
}
```

Стало:

```ts
    enabled: departure !== null && country !== null,
    staleTime: HOTEL_LIST_STALE_MS,
    gcTime: HOTEL_LIST_STALE_MS,
    retry: false,
  });
}

/**
 * The days with departures of the city and the country chosen (stage 10, part 74), for the
 * calendar of the dates: asked as soon as both are chosen — before the calendar is opened — and
 * kept while the form is worked with.
 */
export function useDepartureDates(departure: string | null, country: string | null) {
  return useQuery({
    queryKey: ['search', 'departure-dates', departure, country],
    queryFn: ({ signal }) =>
      getDepartureDates({ departure: departure!, country: country! }, signal),
    enabled: departure !== null && country !== null,
    staleTime: DEPARTURE_DATES_STALE_MS,
    gcTime: DEPARTURE_DATES_STALE_MS,
    retry: false,
  });
}
```

#### Правка `apps/admin/src/search/search-form-values.ts`

Было:

```ts
/** A fresh form: departures from tomorrow for a week, 7 to 10 nights, two adults. */
```

Стало:

```ts
/** An ISO date as the date fields of the form write it: `18.12.2026` (stage 10, part 74). */
export function formDayText(iso: string): string {
  const [year, month, day] = iso.split('-');
  return year === undefined || month === undefined || day === undefined
    ? iso
    : `${day}.${month}.${year}`;
}

/**
 * A date typed into a date field of the form (stage 10, part 74): `18.12.2026`, `8.1.2027`,
 * `18/12/2026`, `18-12-2026` or `2026-12-18`, as `YYYY-MM-DD`; null — not yet a whole date, or no
 * such day of the calendar.
 */
export function parseFormDay(text: string): string | null {
  const typed = text.trim();
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(typed);
  const russian = /^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/.exec(typed);
  const parts =
    iso !== null
      ? [iso[1], iso[2], iso[3]]
      : russian !== null
        ? [russian[3], russian[2], russian[1]]
        : null;
  if (parts === null) return null;
  const [year, month, day] = parts.map(Number) as [number, number, number];
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }
  return date.toISOString().slice(0, 10);
}

/** A fresh form: departures from tomorrow for a week, 7 to 10 nights, two adults. */
```

#### Файл `apps/admin/src/search/departure-dates.tsx`

```tsx
import 'dayjs/locale/ru';
import type { PanelDepartureDatesResponse } from '@amin/contracts';
import { Text } from '@mantine/core';
import { DateInput, DatesProvider, type DatesProviderSettings } from '@mantine/dates';
import { IconCalendar } from '@tabler/icons-react';
import dayjs from 'dayjs';
import { useTranslation } from 'react-i18next';
import { SEARCH_LOOK } from '../theme.js';
import { formDayText, parseFormDay } from './search-form-values.js';

/*
 * The dates of departure of the search form (stage 10, part 74 — the owner, 2026-12-08: «когда в
 * поиске туров открываю календарь для выбора дат нужно там уже зеленым показывать даты вылета есть
 * или нет»): a field of a date that is typed (`18.12.2026`) or picked in Mantine's calendar — the
 * browser's own calendar cannot be coloured. The days with departures of the city and the country
 * chosen are green in it — filled when chosen — and say so to a reader of the screen; every other
 * day is as before and may be chosen: a supplier's data may lack a day.
 */

/** The calendar in Russian, the week from Monday. */
const CALENDAR: DatesProviderSettings = { locale: 'ru', firstDayOfWeek: 1, weekendDays: [0, 6] };

/** One field of a date of departure: `value` and `onChange` — `YYYY-MM-DD`, empty when none. */
export function DepartureDateInput({
  label,
  value,
  onChange,
  error,
  departures,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  error: boolean;
  /** The days with departures (`YYYY-MM-DD`): green. */
  departures: ReadonlySet<string>;
}) {
  const { t } = useTranslation();
  return (
    <DatesProvider settings={CALENDAR}>
      <DateInput
        aria-label={label}
        value={value === '' ? null : value}
        onChange={(day) => onChange(day ?? '')}
        valueFormat={formDayText}
        dateParser={parseFormDay}
        placeholder={t('search.form.datePlaceholder')}
        error={error}
        rightSection={<IconCalendar size={16} aria-hidden />}
        rightSectionPointerEvents="none"
        highlightToday
        getDayProps={(date) => {
          if (!departures.has(date)) return {};
          const look =
            date === value ? SEARCH_LOOK.departureDay.chosen : SEARCH_LOOK.departureDay.free;
          return {
            'aria-label': t('search.form.departureDay', {
              day: dayjs(date).locale('ru').format('D MMMM YYYY'),
            }),
            title: t('search.form.departureDayTitle'),
            'data-departure': true,
            style: { backgroundColor: look.background, color: look.color, fontWeight: 700 },
          };
        }}
      />
    </DatesProvider>
  );
}

/** What the line under the dates says; null — nothing (the city or the country not chosen). */
export function departureNoteOf(
  chosen: boolean,
  query: { data: PanelDepartureDatesResponse | undefined; isPending: boolean; isError: boolean },
): { kind: 'loading' | 'shown' | 'none' | 'failed'; silent: string[] } | null {
  if (!chosen) return null;
  if (query.isError) return { kind: 'failed', silent: [] };
  if (query.data === undefined) return query.isPending ? { kind: 'loading', silent: [] } : null;
  if (!query.data.suppliers.some((one) => one.ok)) return { kind: 'failed', silent: [] };
  return {
    kind: query.data.dates.length === 0 ? 'none' : 'shown',
    silent: query.data.suppliers.filter((one) => !one.ok).map((one) => one.name),
  };
}

/**
 * The line under the dates (stage 10, part 74): the days with departures load, are green, are none,
 * or were not got — grey, never an error of the form; who did not answer, when another did.
 */
export function DepartureDatesNote({
  chosen,
  query,
}: {
  chosen: boolean;
  query: { data: PanelDepartureDatesResponse | undefined; isPending: boolean; isError: boolean };
}) {
  const { t } = useTranslation();
  const note = departureNoteOf(chosen, query);
  if (note === null) return null;
  const text = {
    loading: t('search.form.departureDatesLoading'),
    shown: t('search.form.departureDatesShown'),
    none: t('search.form.departureDatesNone'),
    failed: t('search.form.departureDatesFailed'),
  }[note.kind];
  return (
    <Text size="xs" c="dimmed" mt={4} aria-live="polite" data-departure-note>
      {note.silent.length === 0
        ? text
        : t('search.form.departureDatesSilent', { text, names: note.silent.join(', ') })}
    </Text>
  );
}
```

#### Правка `apps/admin/src/search/search-form.tsx`

Было:

```tsx
import { type FormEvent, type ReactNode, useState } from 'react';
```

Стало:

```tsx
import { type FormEvent, type ReactNode, useMemo, useState } from 'react';
```

#### Правка `apps/admin/src/search/search-form.tsx`

Было:

```tsx
import { HotelListField } from './hotel-list-field.js';
```

Стало:

```tsx
import { DepartureDateInput, DepartureDatesNote } from './departure-dates.js';
import { HotelListField } from './hotel-list-field.js';
```

#### Правка `apps/admin/src/search/search-form.tsx`

Было:

```tsx
import { useBudgetCurrencies, useSearchOptions } from './use-search.js';
```

Стало:

```tsx
import { useBudgetCurrencies, useDepartureDates, useSearchOptions } from './use-search.js';
```

#### Правка `apps/admin/src/search/search-form.tsx`

Было:

```tsx
  const options = useSearchOptions(values.departure, values.country);
  const lists = options.data;
```

Стало:

```tsx
  const options = useSearchOptions(values.departure, values.country);
  const lists = options.data;
  // The days with departures of the city and the country chosen (stage 10, part 74): asked as soon
  // as both are, so they are there when the calendar opens.
  const departureDates = useDepartureDates(values.departure, values.country);
  const departures = useMemo(
    () => new Set(departureDates.data?.dates ?? []),
    [departureDates.data],
  );
```

#### Правка `apps/admin/src/search/search-form.tsx`

Было:

```tsx
                  <PairField label={t('search.form.checkIn')} error={errorOf('checkIn')}>
                    <TextInput
                      type="date"
                      aria-label={t('search.form.checkInFrom')}
                      value={values.checkInFrom}
                      onChange={(event) => set({ checkInFrom: event.currentTarget.value })}
                      error={errorOf('checkIn') !== undefined}
                    />
                    <TextInput
                      type="date"
                      aria-label={t('search.form.checkInTo')}
                      value={values.checkInTo}
                      onChange={(event) => set({ checkInTo: event.currentTarget.value })}
                      error={errorOf('checkIn') !== undefined}
                    />
                  </PairField>
```

Стало:

```tsx
                  <PairField label={t('search.form.checkIn')} error={errorOf('checkIn')}>
                    <DepartureDateInput
                      label={t('search.form.checkInFrom')}
                      value={values.checkInFrom}
                      onChange={(checkInFrom) => set({ checkInFrom })}
                      error={errorOf('checkIn') !== undefined}
                      departures={departures}
                    />
                    <DepartureDateInput
                      label={t('search.form.checkInTo')}
                      value={values.checkInTo}
                      onChange={(checkInTo) => set({ checkInTo })}
                      error={errorOf('checkIn') !== undefined}
                      departures={departures}
                    />
                  </PairField>
                  <DepartureDatesNote
                    chosen={values.departure !== null && values.country !== null}
                    query={departureDates}
                  />
```

#### Правка `apps/admin/src/i18n/ru.ts`

Было:

```ts
      checkInFrom: 'Вылет с',
      checkInTo: 'Вылет по',
```

Стало:

```ts
      checkInFrom: 'Вылет с',
      checkInTo: 'Вылет по',
      // The calendar of the dates with the days of departure in green (stage 10, part 74).
      datePlaceholder: 'дд.мм.гггг',
      departureDay: '{{day}}, есть вылеты',
      departureDayTitle: 'есть вылеты',
      departureDatesLoading: 'Даты вылетов загружаются…',
      departureDatesShown: 'Зелёным отмечены даты, на которые есть вылеты',
      departureDatesNone: 'Вылетов на ближайшие даты поставщики не показывают',
      departureDatesFailed: 'Даты вылетов не получены',
      departureDatesSilent: '{{text}} · не ответил: {{names}}',
```

#### Правка `apps/admin/e2e/search-mock.ts`

Было:

```ts
      if (path === '/search/budget-currencies')
```

Стало:

```ts
      if (path === '/search/departure-dates') return json(route, departureDates());
      if (path === '/search/budget-currencies')
```

#### Правка `apps/admin/e2e/search-mock.ts`

Было:

```ts
const CLIENT_TEXT = [
```

Стало:

```ts
/**
 * The days with departures of the calendar (stage 10, part 74): from today on, three days of each
 * week for ten weeks — the date «по» of a fresh form (a week on) among them.
 */
function departureDates() {
  const now = new Date();
  const dates: string[] = [];
  for (let offset = 1; offset <= 70; offset += 1) {
    if (![0, 3, 4].includes(offset % 7)) continue;
    const date = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + offset),
    );
    dates.push(date.toISOString().slice(0, 10));
  }
  return {
    dates,
    suppliers: [
      { supplier: 'kompas', name: 'Kompas', ok: true },
      { supplier: 'crystalbay', name: 'Crystal Bay', ok: true },
    ],
  };
}

const CLIENT_TEXT = [
```

#### Правка `apps/admin/e2e/shots.ts`

Было:

```ts
    { name: 'search-form', path: '/search', steps: filled },
```

Стало:

```ts
    { name: 'search-form', path: '/search', steps: filled },
    // The calendar of the dates with the days of departure in green (stage 10, part 74).
    {
      name: 'search-calendar',
      path: '/search',
      steps: [...filled, { wait: 800 }, { label: 'Вылет по' }, { wait: 600 }],
    },
```

- [ ] **Step 4: Тесты проходят, коммит**

```bash
pnpm install
pnpm --filter @amin/admin typecheck
pnpm exec vitest run apps/admin/src/search apps/admin/src/pages/search-page.spec.tsx apps/admin/src/pages/search-budget.spec.tsx apps/admin/src/pages/offer-card.spec.tsx apps/admin/src/favourites
git add apps packages pnpm-lock.yaml && git commit -m "feat(admin): stage 10, part 74 — the calendar of the dates of «Поиск туров» with the days of departure in green"
```

Вывод: `pnpm install` — `@mantine/dates` 9.7.1 и `dayjs` 1.11.23 в `pnpm-lock.yaml` (+29 строк); типы админки — без ошибок; два файла шага 2 — `Tests  70 passed (70)`; весь набор выше — `Test Files  9 passed (9)`, `Tests  130 passed (130)`. eslint — без замечаний; prettier переносил `SEARCH_LOOK.departureDay.chosen` на строки — исправлено одинаково в коде и в тексте плана. Пробный снимок (`shots.ts … search-calendar --mock`, 1440 и 390): календарь по-русски с понедельника, зелёные дни, выбранный — сплошной зелёный, без прокрутки вбок (`x=0`). Проверка «план = дерево» — 13 файлов совпали (lockfile делает `pnpm install`, в тексте плана его нет).

---

### Task 3: Документы, проверки, снимки

**Files:**
- Modify: `docs/superpowers/plans/2026-11-17-stage-10/README.md` (строка 74 в «Части», «Часть 74» в «Итоги частей», строки части 74 в «Переносы»)
- Create: `docs/superpowers/plans/2026-11-17-stage-10/74-shots/*.png`

- [ ] **Step 1: Документы**

#### Правка `docs/superpowers/plans/2026-11-17-stage-10/README.md`

Было:

```
«ребёнок (дети) без отдельной кровати» по разбору бота (`PanelOffer.placement`, `childBed`). Цены, подбор и список бота не меняются. Миграций нет | `claude/determined-mendel-z48lat` |
```

Стало:

```
«ребёнок (дети) без отдельной кровати» по разбору бота (`PanelOffer.placement`, `childBed`). Цены, подбор и список бота не меняются. Миграций нет | `claude/determined-mendel-z48lat` |
| 74 | `74-departure-dates-in-calendar.md` | Решение владельца 2026-12-08: «когда в поиске туров открываю календарь для выбора дат нужно там уже зеленым показывать даты вылета есть или нет». Даты «Вылет с / по» — поля `DateInput` (`@mantine/dates` 9.7.1, `dayjs`; ввод `18.12.2026` или выбор в календаре, русская неделя с понедельника); дни с вылетами выбранных города и страны — зелёные (`aria-label` «…, есть вылеты»), остальные — обычные и выбираемые; строка под полями — «загружаются…», «Зелёным отмечены…», «не показывают», «не получены». Сервер: `GET /api/search/departure-dates` — `SearchTour_CHECKIN` (`listCheckIns`) всех поставщиков направления (`SearchCatalog.match`), вместе; не ответивший — `ok: false`; кэш в памяти `search.departureDatesMinutes` (60, 0 — без кэша). Поиск, цены, ночной календарь бота не меняются. Миграций нет | `claude/determined-mendel-z48lat` |
```

#### Правка `docs/superpowers/plans/2026-11-17-stage-10/README.md`

Было:

```
- Проверено: см. «Выводы применения» плана; снимки — `73-shots/`.

## Переносы
```

Стало:

```
- Проверено: см. «Выводы применения» плана; снимки — `73-shots/`.

### Часть 74 — даты вылетов зелёным в календаре «Поиска туров»

- Ветка `claude/determined-mendel-z48lat`, перемотана на `main` `0deffc1` (часть 69 владельца) перед началом; простая часть — только шаг 1; план `74-departure-dates-in-calendar.md` применён один раз, коммит на задачу. Миграций нет.
- Сервер: `DepartureDates.of(город, страна)` (`search/departure-dates.ts`, в `SearchCoreModule`) — `SearchCatalog.match` по названиям, `adapter.listCheckIns(departureId, countryId)` каждого поставщика с методом (у всех — SAMO), даты вместе (`mergeDepartureDates`), `ok` на поставщика; кэш ключом «поставщик:город:страна», срок `search.departureDatesMinutes` (60, 0–1440), неудачный не хранится, 200 записей. Маршрут `GET /api/search/departure-dates` (`SearchOptionsController`, менеджер и администратор); контракт `PanelDepartureDatesQuerySchema`/`ResponseSchema`.
- Админка: `DepartureDateInput` (`search/departure-dates.tsx`, `DateInput` + `DatesProvider`, `formDayText`/`parseFormDay`), `DepartureDatesNote`, `useDepartureDates` (react-query, 30 минут); цвета `SEARCH_LOOK.departureDay`; стили `@mantine/dates/styles.css` в `app.tsx`.
- Проверено: см. «Выводы применения» плана; снимки — `74-shots/`.

## Переносы
```

#### Правка `docs/superpowers/plans/2026-11-17-stage-10/README.md`

Было:

```
| Часть 73 | В окне варианта пометки о кровати детей нет (размещение там уже есть в строке «Номер»; в `OfferDetails` поля нет) | Если попросит владелец |
```

Стало:

```
| Часть 73 | В окне варианта пометки о кровати детей нет (размещение там уже есть в строке «Номер»; в `OfferDetails` поля нет) | Если попросит владелец |
| Часть 74 | После выкладки, «Поиск туров», Бишкек → Вьетнам и Алматы → Турция: строка «Даты вылетов загружаются…» сразу после выбора страны; время первого ответа (`SearchTour_CHECKIN` у Kompas 5–15 с, у Crystal Bay не мерилось) и второго (из кэша — мгновенно); совпадают ли зелёные дни с датами вылета в кабинете Kompas и Crystal Bay на те же город и страну; в журнале ошибок поставщиков нет новых строк `SearchTour_CHECKIN` | Координатор после выкладки |
| Часть 74 | Зелёные — все дни с любыми турами направления (цифра `valid` не `0`), без учёта мест, типа рейса и состава; цифры статусов (2 — места на чартер, 3 — мало мест, 5 — регулярные, 7 — овербукинг) не различаются | Если попросит владелец (например, отдельный цвет «мало мест») |
```

- [ ] **Step 2: Проверки**

```bash
pnpm test:unit
pnpm typecheck
pnpm lint
pnpm format:check
pnpm build
pnpm exec vitest run --project 'api (integration)' apps/api/test/departure-dates.int-spec.ts apps/api/test/search-hotel-list.int-spec.ts apps/api/test/search-panel.int-spec.ts   # на временном PostgreSQL 16
bash scripts/e2e-smoke.sh   # на той же базе
SHOTS_DIR=docs/superpowers/plans/2026-11-17-stage-10 node apps/admin/e2e/shots.ts 74-shots search-calendar --mock --widths=1440,390
```

Выводы — в «Выводах применения».

- [ ] **Step 3: Коммит**

```bash
git add docs
git commit -m "docs: stage 10, part 74 — the days of departure in green in the calendar of «Поиск туров»"
```

## Переносы

| Что | Куда |
| --- | --- |
| Живая проверка после выкладки (время первого ответа, совпадение зелёных дней с кабинетами поставщиков) | Координатор |
| Различать статусы дней (мало мест, только регулярные) | Если попросит владелец |

## Выводы применения

- Задача 1 применена один раз: `STEP=1` (4 новых теста падают, `departure-dates.spec.ts` не импортируется — вывод в Step 2), `STEP=3` (код). eslint и prettier по спецификации сервиса — исправлены в коде и в тексте плана (Step 4). Проверка «план = дерево»: `HEAD` до задачи + шаги 1 и 3 плана во временной папке совпали с деревом побайтно (10 файлов). Коммит `237842c`.
- Задача 2 применена один раз: `STEP=1` (5 падают), `STEP=3`, `pnpm install`. prettier — одна правка `theme.ts`, исправлена в коде и в тексте плана. «План = дерево» — 13 файлов совпали. Коммит `e701aa1`.
- Задача 3: документы (`STEP=1`), затем проверки на всей ветке:
  - `pnpm test:unit` — `Test Files  431 passed (431)`, `Tests  4440 passed | 1 skipped (4441)`;
  - `pnpm typecheck` — без ошибок; `pnpm lint` — без замечаний; `pnpm format:check` — «All matched files use Prettier code style!»;
  - `pnpm build` — успешно (admin: «check-no-eval: 67 chunks load without new Function()», `search-page` 96,85 kB; api: Done);
  - интеграционные на PostgreSQL 16 во временной папке (`/tmp/pg74`, порт 55432, `uuidv7()` в `template1`, как в частях 65 и 73): `departure-dates.int-spec.ts`, `search-hotel-list.int-spec.ts`, `search-panel.int-spec.ts` — `Test Files  3 passed (3)`, `Tests  31 passed (31)`; настройки (`settings-api`, `-service`, `-store`, `-in-transaction`) — 52 из 54, два теста `settings-in-transaction` падают на `42P01` (нет таблицы — та же причина PostgreSQL 16, что описана в части 69 для `main`; настройки этой части их не касаются); база остановлена и удалена;
  - `bash scripts/e2e-smoke.sh` (на той же базе, без `NODE_OPTIONS`/`NODE_EXTRA_CA_CERTS`/`SSL_CERT_FILE`/`NODE_PATH`): `migrate: "applied":110`, `e2e exit: 0 4 passed`, `web exit: 0`, `error lines: 0`;
  - снимки — `node apps/admin/e2e/shots.ts 74-shots search-calendar --mock --widths=1440,390` (админка `vite --port 5273`, API — мок `search-mock.ts`; Алматы → Вьетнам, открыт календарь «Вылет по»): `x=0` (нет прокрутки вбок), `y=1`. Файлы — `74-shots/search-calendar-1440.png`, `74-shots/search-calendar-390.png`: русский календарь с понедельника, сегодня обведено, дни с вылетами светло-зелёные, выбранный — сплошной зелёный; строка «Зелёным отмечены даты, на которые есть вылеты».
- Полный `pnpm check` не запускался: интеграционные тесты в этой среде целиком падают на PostgreSQL 16 (часть 65); полный прогон — CI. Живых запросов к поставщикам нет.
- `apply-step.mjs` в среде нет — применение `apply-plan.mjs` (тот же смысл, что в частях 65, 67 и 73).

## Исправление итоговой проверки

Замечание 1: вызовы `SearchTour_CHECKIN` календаря занимали места `search.supplierConcurrency` (8) того же транспорта, что поиск. Теперь не больше `DEPARTURE_DATES_CONCURRENCY` = 2 одновременных вызова на поставщика (`ConcurrencyLimit`, код выше).

- Тест `asks at most DEPARTURE_DATES_CONCURRENCY directions of a supplier at a time` до правки кода: падает — `expected "vi.fn()" to be called 2 times, but got 3 times`; после: проходит.
- Замечание 2: тест `a second request while the first is asked waits for the same answer` закрепляет прежнее поведение — проходит сразу.
- `vitest run src/search/departure-dates.spec.ts` — 11 тестов проходят; `vitest run src/search` — 33 файла, 448 тестов.
