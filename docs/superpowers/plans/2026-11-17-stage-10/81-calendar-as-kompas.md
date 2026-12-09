# Этап 10, часть 81 — календарь дат как у Kompas: цвет дня по местам на рейсах, цена — дополнение

> Порядок — `docs/superpowers/PROCESS.md`. Вид части (простая или с итоговой проверкой) решает координатор: календарь показывает цены, но поиск, заявки и цены вариантов не меняются. Продолжает части 75, 77, 79, 80 (`75-seats-colours-one-exb.md`, `77-calendar-by-prices.md`, `79-calendar-agrees-with-search.md`, `80-calendar-prices-cache.md`) и отменяет «цену как условие» частей 77/79.

## Источник: два снимка владельца 2026-12-09

Слова владельца: «почему отличается от компаса? у нас показывается нет а у компаса есть. сделай как у них».

**Снимок 1 — наша страница «Поиск туров».** Таиланд из Алматы, вылет 13.12–16.12.2026, ночей 4–4, 2 взрослых. Календарь, декабрь: все дни 9–31 серые («вылеты есть, туров под условия нет»), кроме 15-го — жёлтый с ценой `1 551 $`. Под легендой строка счётчиков администратора (частично видна): «…аются 0, …stal Bay: …проверено 0» — у поставщиков «не продаются 0 … не проверено 0». На той же странице ниже — результат поиска: «Таиланд из Алматы, 13 дек. – 16 дек., 2 взрослых. Отелей: 91, вариантов: 96».

**Снимок 2 — форма поиска в кабинете Kompas** (online.kz.kompastour.com/search_tour): те же Алматы — Таиланд, ночей 4–4, 2 взрослых, фильтры «есть места на рейсы» и «нет остановки продажи». В календаре все дни с 9 декабря по 10 января закрашены — зелёным «есть места» или жёлтым «мало мест» (жёлтые: 15, 16, 19, 20, 22, 25, 27, 29, 30 декабря и др.; остальные зелёные). Других видов в легенде Kompas нет.

## Почему цена по датам не годится как условие цвета

- Календарь Kompas — это статусы мест на рейсах по датам (SAMO `SearchTour_CHECKIN`: 2/5 — есть места, 3 — мало мест), ровно то, что у нас было в части 75 до перехода на цены (часть 77).
- Запрос цен «по датам» (`PARTITION_PRICE=128`, `byDate`), на котором построены части 77/79, у Kompas не отдаёт строку на каждую дату: на снимке 1 счётчики «не продаются 0» — строк, отброшенных как непродаваемые, нет, цена нашлась на один день из 23, а поиск страницы на 13–16.12 нашёл 91 отель. Значит, серый «туров под условия нет» по этому запросу ложный. Доборы части 79 идут только за днями с непродаваемой строкой — дню без строки они не помогают (на снимке «не проверено 0»: доборов не было).
- Предположение части 77 и живая проверка 2026-11-19 из комментария `samo-prices.ts` («one row a date») не подтверждаются: строк по датам приходит не на каждую дату. Комментарий поправлен (задача 1).
- Отсюда решение владельца «сделай как у них»: цвет дня — по местам на рейсах (как у Kompas и как в части 75), цена «от» под числом — когда известна, дополнение, а не условие.

**Откуда код.** Текст написан сразу с полным кодом по `main` `6c83f9f` (слита часть 80); код отдельно не собирался. Применён один раз к рабочей ветке `claude/determined-mendel-z48lat` (задана координатором; перед началом `git merge --ff-only origin/main` — равна `main` `6c83f9f`), коммит на задачу.

## Что выяснено (код `main` `6c83f9f`)

- **Сервер.** `GET /api/search/departure-dates` (`apps/api/src/search/departure-dates.ts`, части 74–75) — дни вылетов со статусом мест для взрослых и детей формы (`seats`/`few`/`unknown`/`none`), кэш `search.departureDatesMinutes` = 60 минут; в этой части не меняется. `GET /api/search/departure-prices` (`departure-prices.ts`, части 77, 79, 80) — один запрос по датам на месяц на поставщика (`monthChunks`, при ошибке 101 — половины, `halvesOf`), затем доборы: дни с непродаваемой самой дешёвой строкой (`readDays().unsold`) спрашиваются группировкой 32 (`topUpRanges`, до `DEPARTURE_PRICES_TOP_UPS` = 6 запросов, ожидание до `DEPARTURE_PRICES_TOP_UP_MS` = 20 с, `toppedUp`), дни диапазонов без цены — `unchecked`; в ответе `counts` поставщика (`rows`, `dropped`, `topUps`, `toppedUp`, `unchecked`) и `unchecked` месяца. Предел — 2 одновременных (`DEPARTURE_PRICES_CONCURRENCY`), очередь — 20 (`DEPARTURE_PRICES_QUEUE`), кэш `search.departurePricesMinutes` = 30 минут (часть 80).
- **Админка.** `departure-days.ts`: `calendarDaysOf` даёт виды `priced`/`few`/`empty`/`none`/`unchecked`/`pending` — день с вылетами без цены серый (`empty`), пока цены месяца не пришли — пунктир (`pending`), не проверен — пунктир (`unchecked`); `dayKindsOf(days, months)` — легенда по месяцам, у которых спрошены цены; `priceCountsOf` — строка счётчиков администратору. `departure-dates.tsx`: цвет из `SEARCH_LOOK.departureDay[kind]` (`theme.ts`, с рамкой для пунктира), подсказка `departureDayWords`, легенда и строка под датами (`departureNoteOf`: «загружаются», пока грузятся даты **или цены**; «не получены» — только когда не получены и даты, и цены). `search-form.tsx` собирает дни из `useDepartureDates` и `useDeparturePrices` (запросы и кэш не меняются: даты — по городу, стране, взрослым и детям, `staleTime` 30 минут; цены — месяц на запрос, по мере открытия, `staleTime` 30 минут, без перезапросов по фокусу).
- **Совместимость.** Админка читает ответ цен схемой `PanelDeparturePricesResponseSchema` (`apps/admin/src/api/search.ts`): у выложенной версии `counts` поставщика — необязательный объект, но внутри него `topUps`, `toppedUp`, `unchecked` — обязательные числа; `unchecked` месяца — необязательный. Ответ, где `counts` есть без этих трёх полей, открытая старая вкладка не прочтёт (ошибка разбора → «цены не получены»).
- **Тесты.** `calendar-agrees-with-search.int-spec.ts` утверждает «цена на день ⇔ поиск находит тур» — с доборами 79. Без доборов день 12 (самая дешёвая строка по датам — отель без мест) остаётся без цены, хотя поиск находит отель дороже: это уже не задача календаря.

## Решения автора

1. **Вид дня — статус мест** (`DepartureDay.seats: DepartureSeats` из контрактов, порядок легенды — `DEPARTURE_SEATS`: есть места, мало мест, места неизвестны, мест нет). `DEPARTURE_DAY_KINDS`, `empty`, `pending`, `unchecked` убраны; `SEARCH_LOOK.departureDay` — снова по статусам, как в части 75 (зелёный, жёлтый, светло-синий, красный), без рамок.
2. **Цена — дополнение.** Цена дня — из `departure-prices` (по датам) и из результатов завершённого поиска тех же условий (часть 79, пункт d), из двух — дешевле. День с вылетами без цены закрашен по местам без цены; день с ценой, о котором даты вылетов молчат (поставщик без статусов мест или даты ещё грузятся), — цена под числом без цвета («есть туры от …»). Красный день с ценой (бывает редко: рейс без мест, тур найден) остаётся красным, подсказка «мест нет, туры от …».
3. **Подсказка дня** — «{места}, туры от {цена}, {поставщик}», например «есть места, туры от 1 551 USD, Kompas»; без цены — только места.
4. **Сервер: доборы убраны** (`topUpRanges`, `toppedUp`, `DEPARTURE_PRICES_TOP_UPS`, `DEPARTURE_PRICES_TOP_UP_MS`, `DepartureGrouping`, `unsold`, `more`, `unchecked`). Остались: один запрос по датам на месяц на поставщика (31 день — один диапазон), половины при 101, предел 2, очередь 20, кэш `search.departurePricesMinutes`. Запросов на месяц на поставщика — 1 (при 101 — 3), было до 7 (с 101 — до 9 и больше).
5. **Совместимость со старой вкладкой** — на один выпуск: сервер шлёт в `counts` `topUps: 0, toppedUp: 0, unchecked: 0` (в контракте эти поля теперь необязательные и помечены к удалению), `unchecked` месяца не шлёт (у старой схемы он необязательный — читается как «нет»). Старая вкладка до перезагрузки красит дни без цены серыми, как до этой части, и не падает. Удаление трёх полей — строка «Переносов».
6. **Легенда** — статусы, которые есть у дней ответа дат вылета (как в части 75: по всем дням ответа, не только по месяцам цен), затем мелко «· цены загружаются…» / «· цены не получены» (не блокируют цвета) и «· не ответил: …». «Даты вылетов загружаются…» — только пока грузятся даты; «Даты вылетов не получены» — когда не ответил ни один поставщик дат (цены цвет больше не дают); «Вылетов на ближайшие даты поставщики не показывают» — даты ответили без дней (и когда направление никто не продаёт).
7. **Строка счётчиков администратора** — сокращённо: «Цены дней у поставщиков: 12.2026, Kompas: строк по датам 1, не продаются 0» (и «не ответил»).
8. **`calendar-agrees-with-search.int-spec.ts` переписан**: «цена дня, когда она есть, равна самой дешёвой из найденного поиском на этот день; день без цены может иметь туры» — день 12 без цены при найденном поиском отеле проверяется явно.
9. **Запросы не меняются** (`use-search.ts` не трогается): даты — сразу по выбору города и страны, цвет — по их ответу, цены месяца не ждутся (тест страницы держит ответ цен и проверяет цвет до него).

## Global Constraints

1. После задачи — типы (`pnpm --filter @amin/contracts build`, `pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json`, `pnpm --filter @amin/admin typecheck`), тесты задачи. В конце — `pnpm test:unit`, `pnpm typecheck`, `pnpm lint`, `pnpm format:check` (весь репозиторий), `pnpm build`, интеграционные тесты затронутых файлов и `bash scripts/e2e-smoke.sh` на временном PostgreSQL 16 (без `NODE_OPTIONS`, `NODE_EXTRA_CA_CERTS`, `SSL_CERT_FILE`, `NODE_PATH`). Полный `pnpm check` в этой среде падает на интеграционных тестах (PostgreSQL 16 вместо 18, часть 65) — не запускается.
2. Не трогаются: `departure-dates.ts` сервера, `use-search.ts`, поиск страницы, миграции. Живых запросов к поставщикам нет; `playwright install` не запускается.

Инструменты применения: `T=/tmp/claude-0/s/524875595464/scratchpad/tools`, `P=docs/superpowers/plans/2026-11-17-stage-10/81-calendar-as-kompas.md`, рабочая папка — корень ветки; `STEP=<шаг> node $T/apply-plan.mjs $P <задача> .`.

---
### Task 1: Сервер — цены месяца без доборов: один запрос по датам на месяц на поставщика

**Files:**
- Modify: `packages/contracts/src/search-panel.ts`, `apps/api/src/search/departure-prices.ts` (весь файл), `apps/api/src/suppliers/samo/samo-prices.ts`, `packages/contracts/src/settings.ts`, `apps/admin/src/i18n/ru.ts` (подсказка настройки)
- Tests: `packages/contracts/src/search-panel.spec.ts`, `apps/api/src/search/departure-prices.spec.ts` (весь файл), `apps/api/test/departure-prices.int-spec.ts`, `apps/api/test/calendar-agrees-with-search.int-spec.ts` (весь файл)

- [ ] **Step 1: Тесты**

#### Правка `packages/contracts/src/search-panel.spec.ts`

Было:

```ts
  // Part 79: what each supplier read, and the days whose price was not checked.
  it('reads what each supplier read and the days not checked; an answer without them too', () => {
    const answer = {
      month: '2026-12',
      days: [],
      suppliers: [
        {
          supplier: 'kompas',
          name: 'Kompas',
          ok: true,
          counts: { rows: 23, dropped: 23, topUps: 6, toppedUp: 1, unchecked: 17 },
        },
        { supplier: 'crystalbay', name: 'Crystal Bay', ok: false },
      ],
      unchecked: ['2026-12-09', '2026-12-10'],
    };
    expect(PanelDeparturePricesResponseSchema.parse(answer)).toEqual(answer);
    expect(
      PanelDeparturePricesResponseSchema.parse({ month: '2026-12', days: [], suppliers: [] }),
    ).toEqual({ month: '2026-12', days: [], suppliers: [] });
    expect(
      PanelDeparturePricesResponseSchema.safeParse({
        ...answer,
        suppliers: [{ ...answer.suppliers[0], counts: { rows: -1 } }],
      }).success,
    ).toBe(false);
    expect(
      PanelDeparturePricesResponseSchema.safeParse({ ...answer, unchecked: ['9 декабря'] }).success,
    ).toBe(false);
  });
```

Стало:

```ts
  // Part 79, cut down in part 81 (the owner, 2026-12-09: «почему отличается от компаса? … сделай
  // как у них»): what each supplier read by date — the rows and those not sold. The counts of the
  // requests of the hotels of part 79 are gone: sent as 0 one release more, for a page loaded
  // before (its schema wants them); the days not checked are not sent.
  it('reads what each supplier read by date — the rows and those not sold; the counts of part 79 while a page loaded before wants them', () => {
    const answer = {
      month: '2026-12',
      days: [],
      suppliers: [
        { supplier: 'kompas', name: 'Kompas', ok: true, counts: { rows: 1, dropped: 0 } },
        {
          supplier: 'crystalbay',
          name: 'Crystal Bay',
          ok: true,
          counts: { rows: 23, dropped: 23, topUps: 0, toppedUp: 0, unchecked: 0 },
        },
        { supplier: 'other', name: 'Other', ok: false },
      ],
    };
    expect(PanelDeparturePricesResponseSchema.parse(answer)).toEqual(answer);
    expect(
      PanelDeparturePricesResponseSchema.parse({ month: '2026-12', days: [], suppliers: [] }),
    ).toEqual({ month: '2026-12', days: [], suppliers: [] });
    // The days not checked of part 79 are no more: an answer of a server before reads without them.
    expect(
      PanelDeparturePricesResponseSchema.parse({ ...answer, unchecked: ['2026-12-09'] }),
    ).toEqual(answer);
    expect(
      PanelDeparturePricesResponseSchema.safeParse({
        ...answer,
        suppliers: [{ ...answer.suppliers[0], counts: { rows: -1, dropped: 0 } }],
      }).success,
    ).toBe(false);
    expect(
      PanelDeparturePricesResponseSchema.safeParse({
        ...answer,
        suppliers: [{ ...answer.suppliers[0], counts: { rows: 1 } }],
      }).success,
    ).toBe(false);
  });
```

#### Файл `apps/api/src/search/departure-prices.spec.ts`

```ts
import { type PanelDeparturePriceCounts, SETTINGS, type SearchQuery } from '@amin/contracts';
import type { PinoLogger } from 'nestjs-pino';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SettingsService } from '../settings/settings.service.js';
import { SupplierError } from '../suppliers/supplier-error.js';
import type { SearchableSupplier, SupplierState } from '../suppliers/suppliers.service.js';
import type {
  SupplierListing,
  SupplierOffer,
  SupplierSearchQuery,
  TravelSupplier,
} from '../suppliers/travel-supplier.js';
import {
  cheapestOfDays,
  DEPARTURE_PRICES_CONCURRENCY,
  DEPARTURE_PRICES_QUEUE,
  type DepartureAsk,
  DeparturePrices,
  halvesOf,
  lastDayOfMonth,
  mergeDayOffers,
  monthChunks,
  monthWindow,
  readDays,
} from './departure-prices.js';
import type { CatalogMatch, SupplierPlan } from './search-catalog.js';
import { addDays } from './search-plan.js';

/*
 * The prices of the days of a month for the calendar of the «Поиск туров» form (stage 10, part 77 —
 * the owner, 2026-12-08: «Почему здесь все отмечается что есть. А по результатам нету… Как сделано
 * в tourvisor??», then «Хорошо делай все»): the request of prices of the search by date (`byDate`)
 * for the party and the nights of the form, a request a month a supplier, the cheapest tour of each
 * day of all the suppliers. Part 81 (the owner, 2026-12-09: «почему отличается от компаса? … сделай
 * как у них»): the price of a day is told when known and colours nothing — the requests of the
 * hotels of the days not sold (part 79) are gone.
 */

/** Noon of 5 January 2027 in Bishkek: January is asked from the 5th. */
const NOW = new Date('2027-01-05T06:00:00Z');
const FAMILY: DepartureAsk = { adults: 2, childrenAges: [5], nights: { from: 7, to: 10 } };
const RATES = { USD: 87.5, EUR: 95 };
const ALMATY_CHINA = ['Алматы', 'Китай'] as const;

const offer = (
  checkIn: string,
  price: number,
  more: Partial<SupplierOffer> = {},
): SupplierOffer => ({
  externalId: `0x${checkIn}-${price}`,
  hotelExternalId: '1001',
  hotelName: 'Yalong Pearl Hotel',
  resortExternalId: '113',
  resortName: 'Sanya',
  room: 'Superior',
  meal: 'BB',
  checkIn,
  nights: 7,
  price,
  currency: 'USD',
  hotelAvailability: 'yes',
  flightThere: 'yes',
  flightBack: 'yes',
  stopSale: false,
  request: {},
  details: {},
  ...more,
});

const state = (code: string, name: string, n: number): SupplierState => ({
  id: `0199a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5${n}`,
  code,
  name,
  adapter: 'samo',
  envIndex: n,
  enabled: true,
  configured: true,
});

/** What a supplier answers a request of prices: offers, a failure, or a function of the request. */
type Answer = SupplierOffer[] | Error | ((query: SupplierSearchQuery) => Promise<SupplierOffer[]>);

/** A supplier whose `searchOffers` answers `answer`. */
function supplier(code: string, name: string, n: number, answer: Answer) {
  const searchOffers = vi.fn(
    async (query: SupplierSearchQuery): Promise<SupplierListing<SupplierOffer>> => {
      if (answer instanceof Error) throw answer;
      const items = Array.isArray(answer) ? answer : await answer(query);
      return { items, skipped: 0, problems: [] };
    },
  );
  const adapter = {
    capabilities: new Set(['search']),
    searchOffers,
  } as unknown as TravelSupplier;
  return { searchable: { supplier: state(code, name, n), adapter }, searchOffers };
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

/**
 * The service over a catalog that matches the city and the country to `plans` (or answers so),
 * the prices kept `minutes` (`search.departurePricesMinutes`, part 80); `search.cacheMinutes` —
 * its default, so that a test of the cache tells which of the two is read.
 */
function service(
  plans: SupplierPlan[] | CatalogMatch,
  minutes: number = SETTINGS['search.departurePricesMinutes'].default,
) {
  const match = vi.fn<
    (query: SearchQuery, suppliers: readonly SearchableSupplier[]) => Promise<CatalogMatch>
  >(() =>
    Promise.resolve<CatalogMatch>(
      Array.isArray(plans) ? { kind: 'matched', plans, unsold: [] } : plans,
    ),
  );
  const warn = vi.fn();
  const info = vi.fn();
  const prices = new DeparturePrices(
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
        Promise.resolve(
          key === 'search.departurePricesMinutes'
            ? minutes
            : key === 'search.cacheMinutes'
              ? SETTINGS['search.cacheMinutes'].default
              : key === 'business.kgsRates'
                ? RATES
                : undefined,
        ),
    } as unknown as Pick<SettingsService, 'get'>,
    { warn, info } as unknown as PinoLogger,
  );
  return { prices, match, warn, info };
}

const narrow = (samoCode = 101) =>
  new SupplierError({
    code: 'narrow_range',
    action: 'SearchTour_PRICES',
    samoCode,
    detail: samoCode === 102 ? 'Уменьшите количество ночей' : 'Уменьшите интервал дат',
  });

/**
 * What a supplier read of a month by date (part 79): its rows and those not sold; the counts of the
 * requests of the hotels, gone in part 81, at 0 — a page loaded before wants them one release more.
 */
const counts = (rows: number, dropped = 0): PanelDeparturePriceCounts => ({
  rows,
  dropped,
  topUps: 0,
  toppedUp: 0,
  unchecked: 0,
});

/** Not sold: no rooms in the hotel (SAMO `hotelAvailability` `N`; FILTER=1 keeps such a row). */
const NO_ROOMS: Partial<SupplierOffer> = { hotelAvailability: 'no' };

/** A promise and the functions that settle it. */
function deferred<T>() {
  let resolve: (value: T) => void = () => undefined;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

describe('the month of the calendar', () => {
  it('is asked from today to its last day; a month passed, or beyond the last day of the search, not at all', () => {
    expect(lastDayOfMonth('2026-12')).toBe('2026-12-31');
    expect(lastDayOfMonth('2027-02')).toBe('2027-02-28');
    expect(lastDayOfMonth('2028-02')).toBe('2028-02-29');
    expect(monthWindow('2027-01', '2027-01-05', '2028-07-07')).toEqual({
      from: '2027-01-05',
      to: '2027-01-31',
    });
    expect(monthWindow('2027-02', '2027-01-05', '2028-07-07')).toEqual({
      from: '2027-02-01',
      to: '2027-02-28',
    });
    expect(monthWindow('2026-12', '2027-01-05', '2028-07-07')).toBeUndefined();
    expect(monthWindow('2028-07', '2027-01-05', '2028-07-07')).toEqual({
      from: '2028-07-01',
      to: '2028-07-07',
    });
    expect(monthWindow('2028-08', '2027-01-05', '2028-07-07')).toBeUndefined();
  });

  it('is one request at the limit of Kompas, 31 days; a longer window — ranges in order', () => {
    expect(monthChunks({ from: '2027-01-01', to: '2027-01-31' })).toEqual([
      { from: '2027-01-01', to: '2027-01-31' },
    ]);
    expect(monthChunks({ from: '2027-01-01', to: '2027-02-10' })).toEqual([
      { from: '2027-01-01', to: '2027-01-10' },
      { from: '2027-01-11', to: '2027-02-10' },
    ]);
  });

  it('is asked in two halves when the supplier refuses the range; a day is not halved', () => {
    expect(halvesOf({ from: '2027-01-01', to: '2027-01-31' })).toEqual([
      { from: '2027-01-01', to: '2027-01-15' },
      { from: '2027-01-16', to: '2027-01-31' },
    ]);
    expect(halvesOf({ from: '2027-01-05', to: '2027-01-06' })).toEqual([
      { from: '2027-01-05', to: '2027-01-05' },
      { from: '2027-01-06', to: '2027-01-06' },
    ]);
    expect(halvesOf({ from: '2027-01-05', to: '2027-01-05' })).toBeUndefined();
  });
});

describe('the cheapest tour of each day', () => {
  const JANUARY = { from: '2027-01-05', to: '2027-01-31' };

  it('is the cheapest in som the search would keep: sold, of the window', () => {
    const days = cheapestOfDays(
      [
        offer('2027-01-10', 1000),
        // 900 EUR is 85 500 som, cheaper than 1000 USD (87 500 som).
        offer('2027-01-10', 900, { currency: 'EUR' }),
        offer('2027-01-11', 800, { stopSale: true }),
        offer('2027-01-11', 950, { flightBack: 'no' }),
        offer('2027-01-11', 1200, { nights: 10 }),
        offer('2027-01-12', 700, { hotelAvailability: 'no' }),
        offer('2027-02-01', 600),
      ],
      'kompas-id',
      FAMILY,
      RATES,
      JANUARY,
    );

    expect(
      days.map(({ date, record }) => [date, record.price, record.currency, record.nights]),
    ).toEqual([
      ['2027-01-10', 900, 'EUR', 7],
      ['2027-01-11', 1200, 'USD', 10],
    ]);
    expect(days[0]!.record).toMatchObject({
      supplierId: 'kompas-id',
      priceKgs: 85_500,
      adults: 2,
      childrenAges: [5],
    });
  });

  it('leaves a day whose cheapest row cannot be sold without a price: a row a day (byDate)', () => {
    expect(
      cheapestOfDays(
        [offer('2027-01-10', 700, { hotelAvailability: 'no' })],
        'kompas-id',
        FAMILY,
        RATES,
        JANUARY,
      ),
    ).toEqual([]);
  });

  // Part 79, cut down in part 81: what is told of a range is its rows and those not sold — the days
  // of a row without a price are asked no more.
  it('of a range is told with the rows of the answer and those not sold', () => {
    const read = readDays(
      [
        offer('2026-12-10', 700, NO_ROOMS),
        offer('2026-12-11', 650, NO_ROOMS),
        offer('2026-12-11', 900),
        offer('2026-12-12', 400, { stopSale: true }),
        // Not of the range.
        offer('2027-01-02', 300, NO_ROOMS),
      ],
      'kompas-id',
      FAMILY,
      RATES,
      { from: '2026-12-09', to: '2026-12-31' },
    );

    expect(read).toEqual({
      days: [expect.objectContaining({ date: '2026-12-11' })],
      rows: 4,
      dropped: 3,
    });
    expect(read.days[0]!.record.price).toBe(900);
  });

  it('is the cheapest of all the suppliers, in som; a price without a rate after those with one', () => {
    const of = (supplierId: string, offers: SupplierOffer[]) =>
      cheapestOfDays(offers, supplierId, FAMILY, RATES, JANUARY);

    expect(
      mergeDayOffers([
        {
          supplier: 'kompas',
          days: of('k', [
            offer('2027-01-10', 1000),
            offer('2027-01-12', 500),
            offer('2027-01-13', 400),
          ]),
        },
        {
          supplier: 'crystalbay',
          days: of('c', [
            offer('2027-01-10', 900, { currency: 'EUR', nights: 9 }),
            offer('2027-01-11', 600),
            offer('2027-01-13', 100, { currency: 'CNY' }),
          ]),
        },
      ]),
    ).toEqual([
      {
        date: '2027-01-10',
        price: 900,
        currency: 'EUR',
        priceKgs: 85_500,
        nights: 9,
        supplier: 'crystalbay',
      },
      {
        date: '2027-01-11',
        price: 600,
        currency: 'USD',
        priceKgs: 52_500,
        nights: 7,
        supplier: 'crystalbay',
      },
      {
        date: '2027-01-12',
        price: 500,
        currency: 'USD',
        priceKgs: 43_750,
        nights: 7,
        supplier: 'kompas',
      },
      {
        date: '2027-01-13',
        price: 400,
        currency: 'USD',
        priceKgs: 35_000,
        nights: 7,
        supplier: 'kompas',
      },
    ]);
  });
});

describe('DeparturePrices', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('asks each supplier the prices by date of the month from today for the conditions of the form, a request a month, and answers with the cheapest of each day', async () => {
    const kompas = supplier('kompas', 'Kompas', 1, [
      offer('2027-01-10', 1000),
      offer('2027-01-12', 500),
    ]);
    const crystal = supplier('crystalbay', 'Crystal Bay', 2, [
      offer('2027-01-10', 900, { currency: 'EUR' }),
      offer('2027-01-11', 600),
    ]);
    const { prices, match, info } = service([
      plan(kompas.searchable, '1', '6'),
      plan(crystal.searchable, '7', '60'),
    ]);

    expect(await prices.of(...ALMATY_CHINA, '2027-01', FAMILY)).toEqual({
      month: '2027-01',
      days: [
        expect.objectContaining({ date: '2027-01-10', price: 900, supplier: 'crystalbay' }),
        expect.objectContaining({ date: '2027-01-11', price: 600, supplier: 'crystalbay' }),
        expect.objectContaining({ date: '2027-01-12', price: 500, supplier: 'kompas' }),
      ],
      suppliers: [
        { supplier: 'kompas', name: 'Kompas', ok: true, counts: counts(2) },
        { supplier: 'crystalbay', name: 'Crystal Bay', ok: true, counts: counts(2) },
      ],
    });
    expect(kompas.searchOffers).toHaveBeenCalledTimes(1);
    expect(kompas.searchOffers).toHaveBeenCalledWith(
      {
        departureId: '1',
        countryId: '6',
        resortIds: [],
        mealIds: [],
        starGroupIds: [],
        checkIn: { from: '2027-01-05', to: '2027-01-31' },
        nights: { from: 7, to: 10 },
        adults: 2,
        childrenAges: [5],
        byDate: true,
      },
      1,
      { signal: expect.any(AbortSignal) as AbortSignal },
    );
    expect(crystal.searchOffers.mock.calls[0]![0]).toMatchObject({
      departureId: '7',
      countryId: '60',
    });
    // The catalog is asked as the search asks it: the names, no resort, meal or stars.
    expect(match.mock.calls[0]![0]).toMatchObject({
      departure: 'Алматы',
      country: 'Китай',
      resorts: [],
      meals: [],
      stars: [],
    });
    // Each request to a supplier is told: who, which range, how many rows.
    expect(info).toHaveBeenCalledWith(
      expect.objectContaining({
        supplier: 'kompas',
        from: '2027-01-05',
        to: '2027-01-31',
        rows: 2,
      }),
      'the prices of the days of departure asked',
    );
  });

  // Part 81 — the owner, 2026-12-09: «почему отличается от компаса? у нас показывается нет а у
  // компаса есть. сделай как у них». By date a supplier does not answer a row of every day; the
  // calendar colours the days by the seats of their flights, so a day without a price is not asked
  // again by the hotels (part 79).
  it('leaves a day whose cheapest row by date cannot be sold without a price and asks nothing more: a request a month a supplier', async () => {
    const kompas = supplier('kompas', 'Kompas', 1, [
      offer('2027-01-23', 700, NO_ROOMS),
      offer('2027-01-25', 1000),
    ]);
    const { prices, info } = service([plan(kompas.searchable, '1', '6')]);

    const answer = await prices.of(...ALMATY_CHINA, '2027-01', FAMILY);

    expect(answer).toEqual({
      month: '2027-01',
      days: [expect.objectContaining({ date: '2027-01-25', price: 1000, supplier: 'kompas' })],
      suppliers: [{ supplier: 'kompas', name: 'Kompas', ok: true, counts: counts(2, 1) }],
    });
    expect(kompas.searchOffers).toHaveBeenCalledTimes(1);
    expect(kompas.searchOffers.mock.calls[0]![0].byDate).toBe(true);
    // Told to the log: the request with its rows not sold, then the month.
    expect(info).toHaveBeenCalledWith(
      expect.objectContaining({ supplier: 'kompas', rows: 2, dropped: 1 }),
      'the prices of the days of departure asked',
    );
    expect(info).toHaveBeenCalledWith(
      { supplier: 'kompas', month: '2027-01', ok: true, rows: 2, dropped: 1 },
      'the prices of the days of departure read',
    );
    // Kept: the same conditions ask nothing again.
    await prices.of(...ALMATY_CHINA, '2027-01', FAMILY);
    expect(kompas.searchOffers).toHaveBeenCalledTimes(1);
  });

  it('asks nothing for a month that has passed, nor when nobody sells the country from the city', async () => {
    const kompas = supplier('kompas', 'Kompas', 1, [offer('2027-01-10', 1000)]);
    const { prices, match } = service([plan(kompas.searchable, '1', '6')]);

    expect(await prices.of(...ALMATY_CHINA, '2026-12', FAMILY)).toEqual({
      month: '2026-12',
      days: [],
      suppliers: [],
    });
    expect(match).not.toHaveBeenCalled();
    expect(kompas.searchOffers).not.toHaveBeenCalled();

    const nobody = service({
      kind: 'unknown',
      field: 'country',
      values: ['Атлантида'],
      options: ['Китай'],
    });
    expect(await nobody.prices.of('Алматы', 'Атлантида', '2027-01', FAMILY)).toEqual({
      month: '2027-01',
      days: [],
      suppliers: [],
    });
  });

  it('keeps a month of the same conditions `search.departurePricesMinutes`; other nights, party, month — asked again', async () => {
    const kompas = supplier('kompas', 'Kompas', 1, [offer('2027-01-10', 1000)]);
    const { prices } = service([plan(kompas.searchable, '1', '6')]);

    await prices.of(...ALMATY_CHINA, '2027-01', FAMILY);
    await prices.of(...ALMATY_CHINA, '2027-01', { ...FAMILY, childrenAges: [5] });
    expect(kompas.searchOffers).toHaveBeenCalledTimes(1);
    await prices.of(...ALMATY_CHINA, '2027-01', { ...FAMILY, nights: { from: 9, to: 9 } });
    await prices.of(...ALMATY_CHINA, '2027-01', { ...FAMILY, childrenAges: [5, 12] });
    await prices.of(...ALMATY_CHINA, '2027-01', { ...FAMILY, adults: 3 });
    await prices.of(...ALMATY_CHINA, '2027-02', FAMILY);
    expect(kompas.searchOffers).toHaveBeenCalledTimes(5);
    vi.setSystemTime(
      new Date(NOW.getTime() + SETTINGS['search.departurePricesMinutes'].default * 60_000),
    );
    await prices.of(...ALMATY_CHINA, '2027-01', FAMILY);
    expect(kompas.searchOffers).toHaveBeenCalledTimes(6);
  });

  // Part 80 — the owner, 2026-12-09: «подними кэш до 30 минут».
  it('keeps the days `search.departurePricesMinutes`, 30 by default — not the 5 of `search.cacheMinutes`', async () => {
    const setting = SETTINGS['search.departurePricesMinutes'];
    expect(setting.default).toBe(30);
    expect(setting.schema.safeParse(0).success).toBe(true);
    expect(setting.schema.safeParse(1440).success).toBe(true);
    expect(setting.schema.safeParse(1441).success).toBe(false);
    expect(setting.schema.safeParse(-1).success).toBe(false);
    expect(setting.schema.safeParse(1.5).success).toBe(false);

    const kompas = supplier('kompas', 'Kompas', 1, [offer('2027-01-25', 1000)]);
    const { prices } = service([plan(kompas.searchable, '1', '6')]);
    const after = (minutes: number) => vi.setSystemTime(new Date(NOW.getTime() + minutes * 60_000));
    const priced = async () =>
      (await prices.of(...ALMATY_CHINA, '2027-01', FAMILY)).days.map(({ date, price }) => [
        date,
        price,
      ]);

    expect(await priced()).toEqual([['2027-01-25', 1000]]);
    expect(kompas.searchOffers).toHaveBeenCalledTimes(1);
    after(10);
    expect(await priced()).toEqual([['2027-01-25', 1000]]);
    after(29);
    await priced();
    expect(kompas.searchOffers).toHaveBeenCalledTimes(1);
    // Half an hour has passed: asked again.
    after(31);
    await priced();
    expect(kompas.searchOffers).toHaveBeenCalledTimes(2);
  });

  it('shares a request on its way, keeps no failure, and asks each time with 0 minutes', async () => {
    const answers: ReturnType<typeof deferred<SupplierOffer[]>>[] = [];
    const kompas = supplier('kompas', 'Kompas', 1, () => {
      const answer = deferred<SupplierOffer[]>();
      answers.push(answer);
      return answer.promise;
    });
    const { prices } = service([plan(kompas.searchable, '1', '6')]);

    const one = prices.of(...ALMATY_CHINA, '2027-01', FAMILY);
    const two = prices.of(...ALMATY_CHINA, '2027-01', FAMILY);
    await vi.waitFor(() => expect(answers).toHaveLength(1));
    answers[0]!.resolve([offer('2027-01-10', 1000)]);
    expect((await one).days).toHaveLength(1);
    expect((await two).days).toHaveLength(1);
    expect(kompas.searchOffers).toHaveBeenCalledTimes(1);

    const failing = supplier(
      'kompas',
      'Kompas',
      1,
      new SupplierError({
        code: 'unavailable',
        action: 'SearchTour_PRICES',
      }),
    );
    const { prices: again } = service([plan(failing.searchable, '1', '6')]);
    expect((await again.of(...ALMATY_CHINA, '2027-01', FAMILY)).suppliers).toEqual([
      { supplier: 'kompas', name: 'Kompas', ok: false, counts: counts(0) },
    ]);
    await again.of(...ALMATY_CHINA, '2027-01', FAMILY);
    expect(failing.searchOffers).toHaveBeenCalledTimes(2);

    const each = supplier('kompas', 'Kompas', 1, [offer('2027-01-10', 1000)]);
    const { prices: uncached } = service([plan(each.searchable, '1', '6')], 0);
    await uncached.of(...ALMATY_CHINA, '2027-01', FAMILY);
    await uncached.of(...ALMATY_CHINA, '2027-01', FAMILY);
    expect(each.searchOffers).toHaveBeenCalledTimes(2);
  });

  it(`asks ${DEPARTURE_PRICES_CONCURRENCY} ranges of a supplier at a time, the rest wait`, async () => {
    const answers: ReturnType<typeof deferred<SupplierOffer[]>>[] = [];
    const kompas = supplier('kompas', 'Kompas', 1, () => {
      const answer = deferred<SupplierOffer[]>();
      answers.push(answer);
      return answer.promise;
    });
    const { prices } = service([plan(kompas.searchable, '1', '6')]);

    const months = ['2027-01', '2027-02', '2027-03'].map((month) =>
      prices.of(...ALMATY_CHINA, month, FAMILY),
    );
    await vi.waitFor(() => expect(answers).toHaveLength(DEPARTURE_PRICES_CONCURRENCY));
    await new Promise((done) => setTimeout(done, 20));
    expect(kompas.searchOffers).toHaveBeenCalledTimes(DEPARTURE_PRICES_CONCURRENCY);
    answers[0]!.resolve([]);
    await vi.waitFor(() => expect(answers).toHaveLength(3));
    answers[1]!.resolve([]);
    answers[2]!.resolve([]);
    expect((await Promise.all(months)).map((answer) => answer.suppliers[0]!.ok)).toEqual([
      true,
      true,
      true,
    ]);
  });

  it('asks a range the supplier refuses as too wide (error 101) again in two halves', async () => {
    const kompas = supplier('kompas', 'Kompas', 1, (query) =>
      addDays(query.checkIn.from, 15) < query.checkIn.to
        ? Promise.reject(narrow())
        : Promise.resolve([offer(query.checkIn.from, 700)]),
    );
    const { prices } = service([plan(kompas.searchable, '1', '6')]);

    const answer = await prices.of(...ALMATY_CHINA, '2027-03', FAMILY);

    expect(kompas.searchOffers.mock.calls.map(([query]) => query.checkIn)).toEqual([
      { from: '2027-03-01', to: '2027-03-31' },
      { from: '2027-03-01', to: '2027-03-15' },
      { from: '2027-03-16', to: '2027-03-31' },
    ]);
    expect(answer.days.map((day) => day.date)).toEqual(['2027-03-01', '2027-03-16']);
    expect(answer.suppliers).toEqual([
      { supplier: 'kompas', name: 'Kompas', ok: true, counts: counts(2) },
    ]);
  });

  it('does not halve a range the supplier refuses as too many nights (error 102): halves would not help', async () => {
    const kompas = supplier('kompas', 'Kompas', 1, narrow(102));
    const { prices } = service([plan(kompas.searchable, '1', '6')]);

    const answer = await prices.of(...ALMATY_CHINA, '2027-03', FAMILY);

    expect(kompas.searchOffers).toHaveBeenCalledTimes(1);
    expect(answer.suppliers).toEqual([expect.objectContaining({ supplier: 'kompas', ok: false })]);
  });

  it('says the supplier that failed or timed out, the days of the other kept; a failure of ours is logged', async () => {
    const kompas = supplier(
      'kompas',
      'Kompas',
      1,
      new SupplierError({ code: 'timeout', action: 'SearchTour_PRICES' }),
    );
    const crystal = supplier('crystalbay', 'Crystal Bay', 2, [offer('2027-01-11', 600)]);
    const { prices, warn } = service([
      plan(kompas.searchable, '1', '6'),
      plan(crystal.searchable, '7', '60'),
    ]);

    expect(await prices.of(...ALMATY_CHINA, '2027-01', FAMILY)).toEqual({
      month: '2027-01',
      days: [expect.objectContaining({ date: '2027-01-11', supplier: 'crystalbay' })],
      suppliers: [
        { supplier: 'kompas', name: 'Kompas', ok: false, counts: counts(0) },
        { supplier: 'crystalbay', name: 'Crystal Bay', ok: true, counts: counts(1) },
      ],
    });
    // The supplier's own failure is in its error log already (SamoTransport).
    expect(warn).not.toHaveBeenCalled();

    const broken = supplier('kompas', 'Kompas', 1, new Error('a fault of ours'));
    const ours = service([plan(broken.searchable, '1', '6')]);
    expect((await ours.prices.of(...ALMATY_CHINA, '2027-01', FAMILY)).suppliers).toEqual([
      { supplier: 'kompas', name: 'Kompas', ok: false, counts: counts(0) },
    ]);
    expect(ours.warn).toHaveBeenCalledWith(
      expect.objectContaining({ supplier: 'kompas' }),
      'the prices of the days of departure of a supplier were not read',
    );
  });

  it('takes «nothing found» of a supplier as an answer with no day', async () => {
    const kompas = supplier(
      'kompas',
      'Kompas',
      1,
      new SupplierError({ code: 'no_results', action: 'SearchTour_PRICES', samoCode: 2101 }),
    );
    const { prices } = service([plan(kompas.searchable, '1', '6')]);

    expect(await prices.of(...ALMATY_CHINA, '2027-01', FAMILY)).toEqual({
      month: '2027-01',
      days: [],
      suppliers: [{ supplier: 'kompas', name: 'Kompas', ok: true, counts: counts(0) }],
    });
  });

  it(`puts at most ${DEPARTURE_PRICES_QUEUE} requests of a supplier in the queue: the next fails at once, not asked, not kept`, async () => {
    const answers: ReturnType<typeof deferred<SupplierOffer[]>>[] = [];
    const kompas = supplier('kompas', 'Kompas', 1, () => {
      const answer = deferred<SupplierOffer[]>();
      answers.push(answer);
      return answer.promise;
    });
    const { prices, warn } = service([plan(kompas.searchable, '1', '6')]);
    const asks = (n: number): DepartureAsk => ({ ...FAMILY, nights: { from: n, to: n } });
    const total = DEPARTURE_PRICES_CONCURRENCY + DEPARTURE_PRICES_QUEUE;

    const queued = Array.from({ length: total }, (_, at) =>
      prices.of(...ALMATY_CHINA, '2027-01', asks(at + 1)),
    );
    await vi.waitFor(() => expect(answers).toHaveLength(DEPARTURE_PRICES_CONCURRENCY));

    const refused = await prices.of(...ALMATY_CHINA, '2027-01', asks(total + 1));

    expect(refused.suppliers).toEqual([expect.objectContaining({ supplier: 'kompas', ok: false })]);
    expect(kompas.searchOffers).toHaveBeenCalledTimes(DEPARTURE_PRICES_CONCURRENCY);
    expect(warn).toHaveBeenCalledWith(
      expect.objectContaining({ supplier: 'kompas' }),
      expect.stringContaining('queue'),
    );

    // Not kept: once the queue has drained, the same ask is asked again.
    for (let at = 0; at < total; at += 1) {
      await vi.waitFor(() => expect(answers.length).toBeGreaterThan(at));
      answers[at]!.resolve([]);
    }
    await Promise.all(queued);
    const calls = kompas.searchOffers.mock.calls.length;
    const answered = prices.of(...ALMATY_CHINA, '2027-01', asks(total + 1));
    await vi.waitFor(() => expect(answers.length).toBe(calls + 1));
    answers[calls]!.resolve([]);
    expect((await answered).suppliers[0]!.ok).toBe(true);
  });
});
```

#### Правка `apps/api/test/departure-prices.int-spec.ts`

Было:

```ts
  // Stage 10, part 79 — the owner, 2026-12-09: China from Almaty, every day of December grey, the
  // search found a tour of 23.12. The cheapest row of a day by date had no room in the hotel.
  it('asks the hotels of a day whose cheapest row by date is not sold as the search of the page asks them, and prices the day by a hotel dearer', async () => {
    const compact = (date: string) => date.replaceAll('-', '');
    kompasFake.reply('SearchTour_PRICES', (params) =>
      params['PARTITION_PRICE'] === '128'
        ? byDate('1002', 'Kompas Four', [
            { date: day(5), price: 300, fields: { hotelAvailability: 'NNNN' } },
            { date: day(7), price: 500 },
          ])(params)
        : pricesAnswer(params, [
            {
              hotelKey: '1002',
              hotel: 'Kompas Four',
              price: 300,
              fields: { id: '0x1002-5', checkIn: compact(day(5)), hotelAvailability: 'NNNN' },
            },
            {
              hotelKey: '1003',
              hotel: '4 города Китая',
              price: 2483.72,
              fields: { id: '0x1003-5', checkIn: compact(day(5)), hotelAvailability: '   R' },
            },
          ]),
    );
    crystalFake.reply('SearchTour_PRICES', byDate('2001', 'Crystal Four', []));

    const res = await get(`${TURKEY}&month=${MONTH}&nightsFrom=9&nightsTo=9`);

    expect(res.statusCode).toBe(200);
    const answer = PanelDeparturePricesResponseSchema.parse(res.json());
    expect(answer.days.map((one) => [one.date, one.price, one.supplier])).toEqual([
      [day(5), 2483.72, 'kompas'],
      [day(7), 500, 'kompas'],
    ]);
    expect(answer.unchecked).toEqual([]);
    expect(answer.suppliers[0]).toEqual({
      supplier: 'kompas',
      name: 'Kompas',
      ok: true,
      counts: { rows: 2, dropped: 1, topUps: 1, toppedUp: 1, unchecked: 0 },
    });
    // By date the month, then the day alone a row a hotel — PARTITION_PRICE=32, as the search.
    expect(
      priceRequests(kompasFake).map(({ params }) => [
        params['PARTITION_PRICE'],
        params['CHECKIN_BEG'],
        params['CHECKIN_END'],
        params['PRICEPAGE'],
        params['FREIGHT'],
        params['FILTER'],
      ]),
    ).toEqual([
      ['128', `${MONTH.replace('-', '')}01`, compact(lastDayOfMonth(MONTH)), '1', '1', '1'],
      ['32', compact(day(5)), compact(day(5)), '1', '1', '1'],
    ]);
  });

  it('leaves a day unchecked, not grey, when the hotels of the day have a second page the top-up does not read', async () => {
    kompasFake.reply('SearchTour_PRICES', (params) => {
      if (params['PARTITION_PRICE'] === '128') {
        return byDate('1002', 'Kompas Four', [
          { date: day(5), price: 300, fields: { hotelAvailability: 'NNNN' } },
        ])(params);
      }
      const page = pricesAnswer(params, [
        {
          hotelKey: '1002',
          hotel: 'Kompas Four',
          price: 300,
          fields: { hotelAvailability: 'NNNN' },
        },
      ]);
      const body = page.json as { SearchTour_PRICES: Record<string, unknown> };
      return {
        json: { SearchTour_PRICES: { ...body.SearchTour_PRICES, pager: { current: 1, total: 2 } } },
      };
    });
    crystalFake.reply('SearchTour_PRICES', byDate('2001', 'Crystal Four', []));

    const res = await get(`${TURKEY}&month=${MONTH}&nightsFrom=6&nightsTo=6`);

    expect(res.statusCode).toBe(200);
    const answer = PanelDeparturePricesResponseSchema.parse(res.json());
    expect(answer.days).toEqual([]);
    expect(answer.unchecked).toEqual([day(5)]);
  });
```

Стало:

```ts
  // Stage 10, part 81 — the owner, 2026-12-09: «почему отличается от компаса? … сделай как у них».
  // A day whose cheapest row by date is not sold has no price, and the hotels of the day are not
  // asked (the requests of part 79 are gone): the calendar colours the days by the seats.
  it('leaves a day whose cheapest row by date is not sold without a price, a request a month, the counts of part 79 at 0 for a page loaded before', async () => {
    kompasFake.reply(
      'SearchTour_PRICES',
      byDate('1002', 'Kompas Four', [
        { date: day(5), price: 300, fields: { hotelAvailability: 'NNNN' } },
        { date: day(7), price: 500 },
      ]),
    );
    crystalFake.reply('SearchTour_PRICES', byDate('2001', 'Crystal Four', []));

    const res = await get(`${TURKEY}&month=${MONTH}&nightsFrom=9&nightsTo=9`);

    expect(res.statusCode).toBe(200);
    const body = res.json<Record<string, unknown>>();
    expect(body).not.toHaveProperty('unchecked');
    const answer = PanelDeparturePricesResponseSchema.parse(body);
    expect(answer.days.map((one) => [one.date, one.price, one.supplier])).toEqual([
      [day(7), 500, 'kompas'],
    ]);
    expect(answer.suppliers[0]).toEqual({
      supplier: 'kompas',
      name: 'Kompas',
      ok: true,
      counts: { rows: 2, dropped: 1, topUps: 0, toppedUp: 0, unchecked: 0 },
    });
    expect(priceRequests(kompasFake).map(({ params }) => params['PARTITION_PRICE'])).toEqual([
      '128',
    ]);
  });
```

#### Файл `apps/api/test/calendar-agrees-with-search.int-spec.ts`

```ts
import { PanelDeparturePricesResponseSchema, SearchResponseSchema } from '@amin/contracts';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Db } from '../src/db/client.js';
import { DATABASE } from '../src/db/database.module.js';
import { suppliers } from '../src/db/schema.js';
import { signIn, type SignedInManager } from './support/auth.js';
import { createTestApp } from './support/create-test-app.js';
import { type FakeSamoReply, FakeSamoServer } from './support/fake-samo-server.js';
import {
  clearSearchCatalog,
  daysFromToday,
  pricesAnswer,
  type SearchSuppliers,
  seedSearchCatalog,
} from './support/search-catalog.js';

/*
 * The price of a day of the calendar agrees with the search of the page (stage 10, part 77): for
 * the conditions of the form, the price a day has in the calendar (`GET
 * /api/search/departure-prices`) is the cheapest the search of the page (`POST /api/search`) of
 * that day finds. Each supplier is a fake SAMO over its own tours that answers as SAMO does: the
 * days and nights asked, no flight without seats (`FREIGHT=1`), no hotel in stop-sale (`FILTER=1`),
 * the cheapest row of each group of `PARTITION_PRICE` (128 a date, 32 a hotel, 160 a hotel and a
 * date), a price for the party. A hotel without rooms is not left out by `FILTER=1` (part 79).
 *
 * Part 81 (the owner, 2026-12-09, Thailand from Almaty: December grey but one day, the search of
 * 13–16.12 found 91 hotels, Kompas's own calendar green and yellow — «почему отличается от
 * компаса? … сделай как у них»): the calendar colours the days by the seats of their flights and
 * tells a price when it has one; «a price on a day ⇔ the search finds a tour» is no more its task.
 * A day whose cheapest row by date is not sold has no price though the search finds a dearer hotel
 * (the 12th); a day with a price is still never one the search finds nothing on, nor dearer.
 */

const KOMPAS_TOKEN = 'fake-samo-token-calendar-search-kompas';
const CRYSTAL_TOKEN = 'fake-samo-token-calendar-search-crystal';
/** A month all ahead: its first day is at least two weeks from today. */
const MONTH = daysFromToday(45).slice(0, 7);
const day = (n: number) => `${MONTH}-${String(n).padStart(2, '0')}`;
/** The days compared: the 1st to the 20th of the month. */
const DAYS = Array.from({ length: 20 }, (_, at) => day(at + 1));

/** A tour a supplier sells: a hotel, a date, the nights, the price of an adult. */
interface Tour {
  hotelKey: string;
  hotel: string;
  date: string;
  nights: number;
  price: number;
  /** Any other field of the price (`stopSale`, `freights`). */
  fields?: Record<string, unknown>;
}

const NO_SEATS_BACK = { freights: { econom: { in: 'Y', out: 'N' } } };
const STOPPED = { stopSale: '1' };
/** No rooms in the hotel (part 79): sent with FILTER=1 all the same, never sold. */
const NO_ROOMS = { hotelAvailability: 'NNNN' };

const KOMPAS_TOURS: Tour[] = [
  { hotelKey: '1001', hotel: 'Kompas Five', date: day(2), nights: 7, price: 500 },
  // Only 12 nights: not of the form's 7–10.
  { hotelKey: '1002', hotel: 'Kompas Four', date: day(4), nights: 12, price: 300 },
  // Only stopped, only without seats back.
  { hotelKey: '1002', hotel: 'Kompas Four', date: day(6), nights: 7, price: 300, fields: STOPPED },
  {
    hotelKey: '1001',
    hotel: 'Kompas Five',
    date: day(8),
    nights: 8,
    price: 350,
    fields: NO_SEATS_BACK,
  },
  // The cheaper stopped, the dearer sold.
  { hotelKey: '1001', hotel: 'Kompas Five', date: day(9), nights: 7, price: 300, fields: STOPPED },
  { hotelKey: '1002', hotel: 'Kompas Four', date: day(9), nights: 10, price: 450 },
  // The cheapest of the day by date has no rooms, a dearer hotel has: no price in the calendar
  // (part 81), a tour in the search.
  {
    hotelKey: '1003',
    hotel: 'Kompas Three',
    date: day(12),
    nights: 7,
    price: 200,
    fields: NO_ROOMS,
  },
  { hotelKey: '1002', hotel: 'Kompas Four', date: day(12), nights: 8, price: 460 },
  // A day of a hotel without rooms only — no tour.
  {
    hotelKey: '1003',
    hotel: 'Kompas Three',
    date: day(13),
    nights: 7,
    price: 250,
    fields: NO_ROOMS,
  },
  { hotelKey: '1002', hotel: 'Kompas Four', date: day(14), nights: 9, price: 420 },
  { hotelKey: '1001', hotel: 'Kompas Five', date: day(16), nights: 7, price: 610 },
  { hotelKey: '1002', hotel: 'Kompas Four', date: day(16), nights: 7, price: 640 },
];
const CRYSTAL_TOURS: Tour[] = [
  { hotelKey: '2001', hotel: 'Crystal Four', date: day(11), nights: 7, price: 480 },
  { hotelKey: '2001', hotel: 'Crystal Four', date: day(16), nights: 8, price: 590 },
  {
    hotelKey: '2001',
    hotel: 'Crystal Four',
    date: day(18),
    nights: 7,
    price: 520,
    fields: STOPPED,
  },
];

/** `YYYYMMDD` → `YYYY-MM-DD`. */
const iso = (value = '') => `${value.slice(0, 4)}-${value.slice(4, 6)}-${value.slice(6, 8)}`;

/** Whether the flights of a tour there and back have seats. */
const seated = (tour: Tour): boolean => {
  const freights = tour.fields?.['freights'] as
    { econom?: { in?: string; out?: string } } | undefined;
  return freights?.econom?.in !== 'N' && freights?.econom?.out !== 'N';
};

/** A supplier's `SearchTour_PRICES` over `tours`, as SAMO answers (see above). */
const market =
  (tours: readonly Tour[]) =>
  (params: Record<string, string>): FakeSamoReply => {
    const from = iso(params['CHECKIN_BEG']);
    const to = iso(params['CHECKIN_END']);
    const nightsFrom = Number(params['NIGHTS_FROM']);
    const nightsTill = Number(params['NIGHTS_TILL']);
    const adults = Number(params['ADULT'] ?? '1');
    const children = Number(params['CHILD'] ?? '0');
    const grouping = Number(params['PARTITION_PRICE'] ?? '0') & ~8;
    const groupOf = (tour: Tour): string =>
      grouping === 128
        ? tour.date
        : grouping === 32
          ? tour.hotelKey
          : `${tour.hotelKey}:${tour.date}:${tour.nights}`;
    const rows = tours
      .filter((tour) => tour.date >= from && tour.date <= to)
      .filter((tour) => tour.nights >= nightsFrom && tour.nights <= nightsTill)
      .filter((tour) => params['FREIGHT'] !== '1' || seated(tour))
      .filter((tour) => params['FILTER'] !== '1' || tour.fields?.['stopSale'] === undefined)
      .map((tour) => ({ tour, price: tour.price * adults + (tour.price / 2) * children }))
      .sort((one, other) => one.price - other.price);
    const groups = new Set<string>();
    const kept = rows.filter(({ tour }) => {
      const group = groupOf(tour);
      if (groups.has(group)) return false;
      groups.add(group);
      return true;
    });
    return pricesAnswer(
      params,
      kept.map(({ tour, price }) => ({
        hotelKey: tour.hotelKey,
        hotel: tour.hotel,
        price,
        fields: {
          id: `0x${tour.hotelKey}-${tour.date}-${tour.nights}`,
          checkIn: tour.date.replaceAll('-', ''),
          nights: String(tour.nights),
          ...tour.fields,
        },
      })),
    );
  };

describe('the price of a day of the calendar and the search of the page agree (stage 10, parts 77 and 81)', () => {
  let kompasFake: FakeSamoServer;
  let crystalFake: FakeSamoServer;
  let app: NestFastifyApplication;
  let db: Db;
  let ids: SearchSuppliers;
  let manager: SignedInManager;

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
    kompasFake.reply('SearchTour_PRICES', market(KOMPAS_TOURS));
    crystalFake.reply('SearchTour_PRICES', market(CRYSTAL_TOURS));
  });

  afterAll(async () => {
    await clearSearchCatalog(db, ids);
    await app.close();
    await kompasFake.close();
    await crystalFake.close();
  });

  it('gives a day the cheapest price the search of the day finds, when it gives one; a day without a price may have tours', async () => {
    const calendar = await app.inject({
      method: 'GET',
      url: `/api/search/departure-prices?departure=${encodeURIComponent('Бишкек')}&country=${encodeURIComponent('Турция')}&month=${MONTH}&adults=2&ages=5&nightsFrom=7&nightsTo=10`,
      headers: { cookie: manager.cookie },
    });
    expect(calendar.statusCode).toBe(200);
    const answer = PanelDeparturePricesResponseSchema.parse(calendar.json());
    const prices = new Map(answer.days.map((one) => [one.date, one]));
    // By date the cheapest rows of the 12th and the 13th have no rooms: told, not asked again.
    expect(answer.suppliers.find((one) => one.supplier === 'kompas')?.counts).toMatchObject({
      dropped: 2,
      topUps: 0,
    });
    expect(kompasFake.requests.filter((one) => one.action === 'SearchTour_PRICES')).toHaveLength(1);

    const found = new Map<string, number>();
    for (const date of DAYS) {
      const res = await app.inject({
        method: 'POST',
        url: '/api/search',
        headers: { cookie: manager.cookie },
        payload: {
          departure: 'Бишкек',
          country: 'Турция',
          checkIn: { from: date, to: date },
          nights: { from: 7, to: 10 },
          adults: 2,
          childrenAges: [5],
        },
      });
      expect(res.statusCode, date).toBe(200);
      const body = SearchResponseSchema.parse(res.json());
      if (body.kind === 'results' && body.offers.length > 0) {
        found.set(date, Math.min(...body.offers.map((offer) => offer.price)));
      }
    }

    // The days of a tour: 2nd, 9th (the dearer, the cheaper stopped), 11th (Crystal Bay), 12th
    // (the dearer, the cheaper without rooms), 14th (9 nights), 16th (the cheaper of both
    // suppliers); none on the 4th (12 nights), the 6th (stopped), the 8th (no seats back), the 13th
    // (no rooms), the 18th (stopped) or any other.
    expect([...found.keys()]).toEqual([day(2), day(9), day(11), day(12), day(14), day(16)]);
    // The calendar: each of them but the 12th — its cheapest row by date has no rooms (part 81).
    expect(
      DAYS.filter((date) => prices.has(date)),
      'the days of the calendar',
    ).toEqual([day(2), day(9), day(11), day(14), day(16)]);
    expect(prices.has(day(12))).toBe(false);
    for (const [date, price] of prices) {
      expect(found.get(date), date).toBe(price.price);
    }
    expect(prices.get(day(11))?.supplier).toBe('crystalbay');
    expect(prices.get(day(16))).toMatchObject({ supplier: 'crystalbay', price: 1475 });
  });
});
```

- [ ] **Step 2: Тесты падают**

```bash
pnpm exec vitest run packages/contracts/src/search-panel.spec.ts apps/api/src/search/departure-prices.spec.ts
pnpm exec vitest run --project 'api (integration)' apps/api/test/departure-prices.int-spec.ts apps/api/test/calendar-agrees-with-search.int-spec.ts   # на временном PostgreSQL 16
```

Ожидается: контракт — `counts: { rows: 1, dropped: 0 }` не проходит схему (нужны `topUps`, `toppedUp`, `unchecked`), `unchecked` месяца не отбрасывается; сервис — в ответах лишний `unchecked: []`, `readDays` отдаёт `unsold`, у дня с непродаваемой строкой второй запрос (добор), в журнале месяца — `topUps`/`toppedUp`/`unchecked`; интеграционные — у дня 5 и дня 12 цена добора, `unchecked` в ответе, два запроса `PARTITION_PRICE` (128 и 32).

- [ ] **Step 3: Код**

#### Правка `packages/contracts/src/search-panel.ts`

Было:

```ts
/**
 * What the prices of a month of one supplier read (stage 10, part 79 — the owner, 2026-12-09, of
 * China from Almaty: every day of December grey, the search of 9–31.12 found a tour of 23.12): the
 * rows of its answer by date (`rows`), those that cannot be sold (`dropped`: a day whose cheapest
 * row is such has no price of it), the ranges of such days asked by the hotels (`topUps`), the days
 * they priced (`toppedUp`), and the days left without a price not checked (`unchecked`). Shown to an
 * administrator under the legend of the calendar: why a day is grey is seen without the server.
 */
export const PanelDeparturePriceCountsSchema = z.object({
  rows: z.int().min(0),
  dropped: z.int().min(0),
  topUps: z.int().min(0),
  toppedUp: z.int().min(0),
  unchecked: z.int().min(0),
});
```

Стало:

```ts
/**
 * What the prices of a month of one supplier read by date (stage 10, part 79): the rows of its
 * answer (`rows`) and those that cannot be sold (`dropped`: a day whose cheapest row is such has no
 * price of it). Shown to an administrator under the legend of the calendar. Part 81 (the owner,
 * 2026-12-09: «почему отличается от компаса? … сделай как у них») took the requests of the hotels
 * of such days away: `topUps`, `toppedUp`, `unchecked` are sent as 0 one release more, so that a
 * page loaded before (its schema wants them) still reads the answer; the next release drops them.
 */
export const PanelDeparturePriceCountsSchema = z.object({
  rows: z.int().min(0),
  dropped: z.int().min(0),
  topUps: z.int().min(0).optional(),
  toppedUp: z.int().min(0).optional(),
  unchecked: z.int().min(0).optional(),
});
```

#### Правка `packages/contracts/src/search-panel.ts`

Было:

```ts
/**
 * Response of `GET /api/search/departure-prices`: the days of the month with a tour at any
 * supplier, in order, the cheapest of each; the suppliers asked; none — nobody sells the direction
 * or the month has passed. `unchecked` (part 79): the days without a price whose price a supplier
 * did not check — their cheapest row by date could not be sold and the hotels of the day were not
 * asked one by one; the calendar does not grey them.
 */
export const PanelDeparturePricesResponseSchema = z.object({
  month: CalendarMonthSchema,
  days: z.array(PanelDeparturePriceSchema).max(PANEL_DEPARTURE_PRICES_DAYS_MAX),
  suppliers: z.array(PanelDeparturePricesSupplierSchema).max(SEARCH_PANEL_SUPPLIERS_MAX),
  unchecked: z.array(z.iso.date()).max(PANEL_DEPARTURE_PRICES_DAYS_MAX).optional(),
});
```

Стало:

```ts
/**
 * Response of `GET /api/search/departure-prices`: the days of the month with a tour at any
 * supplier, in order, the cheapest of each; the suppliers asked; none — nobody sells the direction
 * or the month has passed. A day without a price is not a day without a tour (part 81): by date a
 * supplier does not answer a row of every day — the calendar colours the days by the seats of their
 * flights and tells a price when it has one. The `unchecked` days of part 79 are not sent (a page
 * loaded before reads none).
 */
export const PanelDeparturePricesResponseSchema = z.object({
  month: CalendarMonthSchema,
  days: z.array(PanelDeparturePriceSchema).max(PANEL_DEPARTURE_PRICES_DAYS_MAX),
  suppliers: z.array(PanelDeparturePricesSupplierSchema).max(SEARCH_PANEL_SUPPLIERS_MAX),
});
```

#### Файл `apps/api/src/search/departure-prices.ts`

```ts
import {
  daysBetween,
  type KgsRates,
  type PanelDeparturePrice,
  type PanelDeparturePriceCounts,
  type PanelDeparturePricesResponse,
  SEARCH_MAX_DAYS_AHEAD,
} from '@amin/contracts';
import { Inject, Injectable } from '@nestjs/common';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import { settingOf } from '../settings/setting-value.js';
import { SettingsService } from '../settings/settings.service.js';
import { ConcurrencyLimit } from '../suppliers/concurrency-limit.js';
import { SupplierError } from '../suppliers/supplier-error.js';
import { SuppliersService } from '../suppliers/suppliers.service.js';
import { isSellable, type SupplierOffer } from '../suppliers/travel-supplier.js';
import { directionQuery } from './departure-dates.js';
import { windowChunks } from './empty-look.js';
import { SearchCatalog, type SupplierPlan } from './search-catalog.js';
import { addDays, dateIn, type DateWindow, SEARCH_TIME_ZONE } from './search-plan.js';
import { compareOffers, keepsOffer, toOfferRecord } from './search-results.js';
import type { OfferRecord } from './search-store.js';

/*
 * The prices of the days of a month for the calendar of the «Поиск туров» form (stage 10, part 77 —
 * the owner, 2026-12-08, of China from Almaty: «Почему здесь все отмечается что есть. А по
 * результатам нету. Как лучше проверять и от чего отталкиваться? Как сделано в tourvisor??», then
 * «Хорошо делай все»). Ours asks what the search asks — the same adapters and flags (`FREIGHT`,
 * `FILTER`: SAMO_PRICE_FLAGS), the suppliers of SearchCatalog.match, the party and the nights of the
 * form — by date (`byDate`, SAMO `PARTITION_PRICE=128`, stage 10, part 9): the cheapest tour of
 * each day that the search would keep (keepsOffer). A month is asked in ranges of BY_DATE_MAX_DAYS
 * (Kompas takes 31 days, refuses 39 with error 101) — a request a month a supplier; a range refused
 * all the same is asked again in two halves. The days that have passed are not asked. Not a request
 * of a search: its counters and limits (`search.maxRequestsPerSearch`) do not count it;
 * DEPARTURE_PRICES_CONCURRENCY at a time per supplier and DEPARTURE_PRICES_QUEUE waiting, so the
 * searches of the managers and of the bot keep the other slots. The price is the supplier's,
 * without the required extras the page adds to an offer (they are asked per offer): «от». What each
 * supplier read — its rows by date and those not sold — is told in the answer (`counts`, part 79)
 * and to the log.
 *
 * Stage 10, part 81 (the owner, 2026-12-09, Thailand from Almaty, 13–16.12, 4 nights: December grey
 * but the 15th, «не продаются 0», while the search of 13–16.12 found 91 hotels and Kompas's own
 * calendar was green and yellow every day — «почему отличается от компаса? у нас показывается нет а
 * у компаса есть. сделай как у них»): by date a supplier does not answer a row of every day, so a
 * day without a price is not a day without a tour. The calendar colours the days by the seats of
 * their flights (departure-dates.ts) and tells the price of a day when known; the requests of the
 * hotels of the days not sold (part 79) are gone — they changed no colour and loaded the supplier.
 *
 * Stage 10, part 80 (the owner, 2026-12-09: «подними кэш до 30 минут»): what a range read is kept
 * `search.departurePricesMinutes` (30 by default), apart from the `search.cacheMinutes` of the
 * results of a search.
 */

/** The ranges of the suppliers kept at most; the oldest goes first. */
export const DEPARTURE_PRICES_CACHE_ENTRIES = 500;

/**
 * Requests of the prices of the calendar at a time per supplier: heavier than `SearchTour_CHECKIN`,
 * they leave the other slots of `search.supplierConcurrency` to the searches.
 */
export const DEPARTURE_PRICES_CONCURRENCY = 2;

/** How long one request of the prices of a range has, from when it is sent. */
export const DEPARTURE_PRICES_MS = 30_000;

/**
 * Requests of the prices of the calendar waiting for a slot per supplier, not counting those that
 * run (part 79): the next one is not queued — the supplier is not answered; not kept.
 */
export const DEPARTURE_PRICES_QUEUE = 20;

/**
 * The counts of the requests of the hotels of part 79, gone in part 81: 0, sent one release more
 * for a page loaded before (its schema wants them).
 */
const BEFORE_PART_81 = { topUps: 0, toppedUp: 0, unchecked: 0 } as const;

/** What the prices of the days are asked for: the party and the nights of the form. */
export interface DepartureAsk {
  adults: number;
  childrenAges: number[];
  nights: { from: number; to: number };
}

/** The cheapest offer of a day at one supplier, as the search would store it. */
export interface DayOffer {
  date: string;
  record: OfferRecord;
}

/** What the answer of a range read (part 79). */
export interface DaysRead {
  /** The cheapest offer of each day the search would keep, in order. */
  days: DayOffer[];
  /** The rows of the range. */
  rows: number;
  /** Those that cannot be sold (isSellable). */
  dropped: number;
}

/** The last day of a month `YYYY-MM`. */
export function lastDayOfMonth(month: string): string {
  const [year = 0, number = 1] = month.split('-').map(Number);
  return new Date(Date.UTC(year, number, 0)).toISOString().slice(0, 10);
}

/**
 * The days of `month` that are asked: from `today` (the days passed are not) to its last day, not
 * beyond `lastDay` (the last day of departure a search takes); none — nothing of it is left.
 */
export function monthWindow(month: string, today: string, lastDay: string): DateWindow | undefined {
  const first = `${month}-01`;
  const last = lastDayOfMonth(month);
  const from = first > today ? first : today;
  const to = last < lastDay ? last : lastDay;
  return from > to ? undefined : { from, to };
}

/** The ranges of a window a request each, in order: BY_DATE_MAX_DAYS at most (windowChunks). */
export function monthChunks(window: DateWindow): DateWindow[] {
  return windowChunks(window).reverse();
}

/** A range in two halves, the first the shorter; a day — none. */
export function halvesOf(range: DateWindow): DateWindow[] | undefined {
  const days = daysBetween(range.from, range.to) + 1;
  if (days < 2) return undefined;
  const middle = addDays(range.from, Math.floor(days / 2) - 1);
  return [
    { from: range.from, to: middle },
    { from: addDays(middle, 1), to: range.to },
  ];
}

/**
 * The cheapest offer of each day of `window` among `offers` of a supplier that the search would
 * keep (keepsOffer: sold — no stop-sale, the hotel and both flights not out of places; neither
 * stars nor a budget: the calendar has none), cheapest by compareOffers (in som), in order. By date
 * a supplier answers a row a day at most: when that row is not sold, the day has no price of it.
 */
export function cheapestOfDays(
  offers: readonly SupplierOffer[],
  supplierId: string,
  ask: DepartureAsk,
  rates: KgsRates,
  window: DateWindow,
): DayOffer[] {
  const best = new Map<string, OfferRecord>();
  for (const offer of offers) {
    if (offer.checkIn < window.from || offer.checkIn > window.to) continue;
    const record = toOfferRecord(offer, supplierId, ask, rates);
    if (!keepsOffer(offer, record, { stars: [] }, rates)) continue;
    const kept = best.get(record.checkIn);
    if (kept === undefined || compareOffers(record, kept) < 0) best.set(record.checkIn, record);
  }
  return byDate(best);
}

/** The days of a map in order, each with its offer. */
function byDate(best: ReadonlyMap<string, OfferRecord>): DayOffer[] {
  return [...best]
    .sort(([one], [other]) => (one < other ? -1 : 1))
    .map(([date, record]) => ({ date, record }));
}

/**
 * What the answer of `window` of a supplier reads (part 79): the cheapest of each day
 * (cheapestOfDays), the rows of the window and those not sold.
 */
export function readDays(
  offers: readonly SupplierOffer[],
  supplierId: string,
  ask: DepartureAsk,
  rates: KgsRates,
  window: DateWindow,
): DaysRead {
  const within = offers.filter(
    (offer) => offer.checkIn >= window.from && offer.checkIn <= window.to,
  );
  return {
    days: cheapestOfDays(within, supplierId, ask, rates, window),
    rows: within.length,
    dropped: within.filter((offer) => !isSellable(offer)).length,
  };
}

/** The cheapest offer of each day among lists of one supplier (compareOffers), in order. */
export function cheapestDays(lists: readonly (readonly DayOffer[])[]): DayOffer[] {
  const best = new Map<string, OfferRecord>();
  for (const list of lists) {
    for (const { date, record } of list) {
      const kept = best.get(date);
      if (kept === undefined || compareOffers(record, kept) < 0) best.set(date, record);
    }
  }
  return byDate(best);
}

/** The reads of the ranges of a supplier as one: the cheapest of each day, the rows summed. */
export function joinReads(reads: readonly DaysRead[]): DaysRead {
  return {
    days: cheapestDays(reads.map((read) => read.days)),
    rows: reads.reduce((sum, read) => sum + read.rows, 0),
    dropped: reads.reduce((sum, read) => sum + read.dropped, 0),
  };
}

/** The days of several suppliers together: the cheapest of each day (compareOffers), in order. */
export function mergeDayOffers(
  answers: readonly { supplier: string; days: readonly DayOffer[] }[],
): PanelDeparturePrice[] {
  const best = new Map<string, { supplier: string; record: OfferRecord }>();
  for (const { supplier, days } of answers) {
    for (const { date, record } of days) {
      const kept = best.get(date);
      if (kept === undefined || compareOffers(record, kept.record) < 0) {
        best.set(date, { supplier, record });
      }
    }
  }
  return [...best]
    .sort(([one], [other]) => (one < other ? -1 : 1))
    .map(([date, { supplier, record }]) => ({
      date,
      price: record.price,
      currency: record.currency,
      priceKgs: record.priceKgs ?? null,
      nights: record.nights,
      supplier,
    }));
}

/** What one supplier gave a month. */
interface SupplierDays {
  plan: SupplierPlan;
  /** Every range of the month answered. */
  ok: boolean;
  days: DayOffer[];
  counts: PanelDeparturePriceCounts;
}

@Injectable()
export class DeparturePrices {
  /**
   * What a range of a supplier read by date for the conditions (`<supplier id>:<city id>:<country
   * id>:<adults>:<ages>:<nights from>:<nights to>:<from>:<to>`), when asked.
   */
  readonly #cache = new Map<string, { at: number; read: Promise<DaysRead> }>();

  /** The calendar's own limit of the prices of each supplier (by its id). */
  readonly #limits = new Map<string, ConcurrencyLimit>();

  constructor(
    @Inject(SearchCatalog) private readonly catalog: Pick<SearchCatalog, 'match'>,
    @Inject(SuppliersService) private readonly suppliers: Pick<SuppliersService, 'searchable'>,
    @Inject(SettingsService) private readonly settings: Pick<SettingsService, 'get'>,
    @InjectPinoLogger(DeparturePrices.name) private readonly logger: PinoLogger,
  ) {}

  /**
   * The cheapest tour of each day of `month` (from today) from `departure` to `country` (the names
   * of the form) for `ask` that the suppliers answer by date, of every supplier switched on that
   * sells the direction, and whether each answered and what it read; a failure of one never fails
   * the answer. Nobody sells it, or the month has passed — no day, no supplier, nothing asked.
   */
  async of(
    departure: string,
    country: string,
    month: string,
    ask: DepartureAsk,
  ): Promise<PanelDeparturePricesResponse> {
    const none: PanelDeparturePricesResponse = { month, days: [], suppliers: [] };
    const today = dateIn(SEARCH_TIME_ZONE, new Date());
    const window = monthWindow(month, today, addDays(today, SEARCH_MAX_DAYS_AHEAD));
    if (window === undefined) return none;
    const match = await this.catalog.match(
      directionQuery(departure, country),
      await this.suppliers.searchable(),
    );
    if (match.kind !== 'matched') return none;
    const [minutes, rates] = await Promise.all([
      settingOf(this.settings, 'search.departurePricesMinutes'),
      settingOf(this.settings, 'business.kgsRates'),
    ]);
    const chunks = monthChunks(window);
    const answers = await Promise.all(
      match.plans
        .filter((plan) => plan.skipReason === undefined)
        .map((plan) => this.#supplierDays(plan, ask, month, chunks, minutes, rates)),
    );
    return {
      month,
      days: mergeDayOffers(
        answers.map(({ plan, days }) => ({ supplier: plan.supplier.code, days })),
      ),
      suppliers: answers.map(({ plan, ok, counts }) => ({
        supplier: plan.supplier.code,
        name: plan.supplier.name,
        ok,
        counts,
      })),
    };
  }

  /**
   * The days of a month of one supplier — its ranges by date, a request each — and what it read,
   * told to the log, from the cache too.
   */
  async #supplierDays(
    plan: SupplierPlan,
    ask: DepartureAsk,
    month: string,
    chunks: readonly DateWindow[],
    minutes: number,
    rates: KgsRates,
  ): Promise<SupplierDays> {
    const found = await Promise.all(
      chunks.map((chunk) => this.#read(plan, ask, chunk, minutes, rates)),
    );
    const read = joinReads(found.filter((one): one is DaysRead => one !== undefined));
    const ok = found.every((one) => one !== undefined);
    this.logger.info(
      { supplier: plan.supplier.code, month, ok, rows: read.rows, dropped: read.dropped },
      'the prices of the days of departure read',
    );
    return {
      plan,
      ok,
      days: read.days,
      counts: { rows: read.rows, dropped: read.dropped, ...BEFORE_PART_81 },
    };
  }

  /** What a range of one supplier read (#cached); undefined — it failed. */
  async #read(
    plan: SupplierPlan,
    ask: DepartureAsk,
    range: DateWindow,
    minutes: number,
    rates: KgsRates,
  ): Promise<DaysRead | undefined> {
    try {
      return await this.#cached(plan, ask, range, minutes, rates);
    } catch (error) {
      // The supplier's own failure is in its error log already (SamoTransport); ours is told here.
      if (!(error instanceof SupplierError)) {
        this.logger.warn(
          { err: error, supplier: plan.supplier.code },
          'the prices of the days of departure of a supplier were not read',
        );
      }
      return undefined;
    }
  }

  /**
   * What a range of a supplier read for the conditions, kept `minutes` from when it was asked (0 —
   * asked each time): a second request meanwhile waits for the same answer; a failed one is not
   * kept.
   */
  #cached(
    plan: SupplierPlan,
    ask: DepartureAsk,
    range: DateWindow,
    minutes: number,
    rates: KgsRates,
  ): Promise<DaysRead> {
    const asked = async (): Promise<DaysRead> =>
      readDays(await this.#offers(plan, ask, range), plan.supplier.id, ask, rates, range);
    if (minutes <= 0) return asked();
    const key = [
      plan.supplier.id,
      plan.departureId,
      plan.countryId,
      ask.adults,
      ask.childrenAges.join('.'),
      ask.nights.from,
      ask.nights.to,
      range.from,
      range.to,
    ].join(':');
    const now = Date.now();
    const kept = this.#cache.get(key);
    if (kept !== undefined && now - kept.at < minutes * 60_000) return kept.read;
    const read = asked();
    this.#cache.delete(key);
    this.#cache.set(key, { at: now, read });
    for (const [oldest] of this.#cache) {
      if (this.#cache.size <= DEPARTURE_PRICES_CACHE_ENTRIES) break;
      this.#cache.delete(oldest);
    }
    read.catch(() => {
      if (this.#cache.get(key)?.read === read) this.#cache.delete(key);
    });
    return read;
  }

  /** The offers of a range: a request; a range the supplier refuses as too wide — its halves. */
  async #offers(
    plan: SupplierPlan,
    ask: DepartureAsk,
    range: DateWindow,
  ): Promise<SupplierOffer[]> {
    try {
      return await this.#request(plan, ask, range);
    } catch (error) {
      const halves =
        // 101/105: the dates are too many — halves help; 102: the nights are, and halves do not.
        error instanceof SupplierError && error.code === 'narrow_range' && error.samoCode !== 102
          ? halvesOf(range)
          : undefined;
      if (halves === undefined) throw error;
      const found = await Promise.all(halves.map((half) => this.#request(plan, ask, half)));
      return found.flat();
    }
  }

  /**
   * One request of the prices of a range by date within the calendar's limit of the supplier, for
   * DEPARTURE_PRICES_MS at most; «nothing found» — no offer. Told to the log, for the requests a
   * supplier gets, how long they take and how many of their rows cannot be sold.
   */
  async #request(
    plan: SupplierPlan,
    ask: DepartureAsk,
    range: DateWindow,
  ): Promise<SupplierOffer[]> {
    let limit = this.#limits.get(plan.supplier.id);
    if (limit === undefined) {
      limit = new ConcurrencyLimit(DEPARTURE_PRICES_CONCURRENCY);
      this.#limits.set(plan.supplier.id, limit);
    }
    if (limit.waiting >= DEPARTURE_PRICES_QUEUE) {
      this.logger.warn(
        { supplier: plan.supplier.code, waiting: limit.waiting },
        'the queue of the prices of the days of departure of a supplier is full: not asked',
      );
      throw new SupplierError({
        code: 'unavailable',
        action: 'SearchTour_PRICES',
        detail: 'the calendar queue of the supplier is full',
      });
    }
    return limit.run(async () => {
      const started = performance.now();
      try {
        const listing = await plan.adapter.searchOffers(
          {
            departureId: plan.departureId,
            countryId: plan.countryId,
            resortIds: plan.resortIds,
            mealIds: plan.mealIds,
            starGroupIds: plan.starGroupIds,
            checkIn: range,
            nights: ask.nights,
            adults: ask.adults,
            childrenAges: ask.childrenAges,
            byDate: true,
          },
          1,
          { signal: AbortSignal.timeout(DEPARTURE_PRICES_MS) },
        );
        this.logger.info(
          {
            supplier: plan.supplier.code,
            from: range.from,
            to: range.to,
            rows: listing.items.length,
            dropped: listing.items.filter((offer) => !isSellable(offer)).length,
            ms: Math.round(performance.now() - started),
          },
          'the prices of the days of departure asked',
        );
        return listing.items;
      } catch (error) {
        if (error instanceof SupplierError && error.code === 'no_results') return [];
        throw error;
      }
    });
  }
}
```

#### Правка `apps/api/src/suppliers/samo/samo-prices.ts`

Было:

```ts
 * `PARTITION_PRICE` of the nearest dates of an empty search (stage 10, part 9, `byDate`): the
 * cheapest price of each date of departure, not of each hotel — one row a date. Checked live at
 * Kompas on 2026-11-19 (Bishkek to China, 7 nights: the window of 23.12–22.01 gave three rows,
 * 06.01, 13.01 and 20.01); the same window of 39 days it refuses (error 101, «Уменьшите интервал
 * дат»), 31 days it takes.
```

Стало:

```ts
 * `PARTITION_PRICE` of the nearest dates of an empty search (stage 10, part 9, `byDate`): the
 * cheapest price of each date of departure, not of each hotel — a row a date at most, and not a row
 * of every date that has tours: the owner's photo of 2026-12-09 (stage 10, part 81 — Thailand from
 * Almaty, December, 4 nights) had a price of one day of 23, none of the rows dropped as not sold,
 * while the search of 13–16.12 found 91 hotels. Checked live at Kompas on 2026-11-19 (Bishkek to
 * China, 7 nights: the window of 23.12–22.01 gave three rows, 06.01, 13.01 and 20.01); the same
 * window of 39 days it refuses (error 101, «Уменьшите интервал дат»), 31 days it takes.
```

#### Правка `packages/contracts/src/settings.ts`

Было:

```ts
   * How long the prices of the days of a month of a supplier are kept for the calendar of the
   * «Поиск туров» form, the requests of the hotels of the days not sold (part 79) too (stage 10,
   * part 80 — the owner, 2026-12-09: «подними кэш до 30 минут»): fewer requests to the suppliers,
```

Стало:

```ts
   * How long the prices of the days of a month of a supplier are kept for the calendar of the
   * «Поиск туров» form (stage 10, part 80 — the owner, 2026-12-09: «подними кэш до 30 минут»; the
   * requests of the hotels of part 79 gone in part 81): fewer requests to the suppliers,
```

#### Правка `apps/admin/src/i18n/ru.ts`

Было:

```ts
          hint: 'Сколько минут цены дней календаря «Поиска туров» (цена «от» под числом) берутся повторно без запроса к поставщику — отдельно по каждому поставщику, направлению, месяцу, составу и ночам; так же хранятся дозапросы дней, где самый дешёвый тур не продаётся. Дольше — меньше запросов к поставщикам, но цены в календаре менее свежие. Результаты поиска хранятся отдельно, своей настройкой. 0 — не хранить: каждый раз спрашивать заново.',
```

Стало:

```ts
          hint: 'Сколько минут цены дней календаря «Поиска туров» (цена «от» под числом) берутся повторно без запроса к поставщику — отдельно по каждому поставщику, направлению, месяцу, составу и ночам. Дольше — меньше запросов к поставщикам, но цены в календаре менее свежие. Результаты поиска хранятся отдельно, своей настройкой. 0 — не хранить: каждый раз спрашивать заново.',
```

Проверка задачи (админка читает поля, которые убирает задача 2, — её типы проверяются после задачи 2):

```bash
pnpm --filter @amin/contracts build
pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json
pnpm exec vitest run packages/contracts/src/search-panel.spec.ts apps/api/src/search/departure-prices.spec.ts apps/api/src/search/departure-dates.spec.ts apps/api/src/suppliers/samo
pnpm exec vitest run --project 'api (integration)' apps/api/test/departure-prices.int-spec.ts apps/api/test/calendar-agrees-with-search.int-spec.ts apps/api/test/departure-dates.int-spec.ts   # на временном PostgreSQL 16
```

- [ ] **Step 4: Коммит**

```bash
git add packages/contracts apps/api apps/admin/src/i18n/ru.ts
git commit -m "feat(search): stage 10, part 81 — the prices of a month without the requests of the hotels: a request by date a month a supplier"
```

### Task 2: Админка — цвет дня по местам на рейсах, цена под числом — дополнение

**Files:**
- Modify: `apps/admin/src/search/departure-days.ts` (весь файл), `apps/admin/src/search/departure-dates.tsx` (весь файл), `apps/admin/src/theme.ts`, `apps/admin/src/i18n/ru.ts`, `apps/admin/src/search/search-form.tsx`
- Tests: `apps/admin/src/search/departure-days.spec.ts` (весь файл), `apps/admin/src/search/departure-dates.spec.ts` (весь файл), `apps/admin/src/pages/search-page.spec.tsx`

- [ ] **Step 1: Тесты**

#### Файл `apps/admin/src/search/departure-days.spec.ts`

```ts
import type {
  OfferSummary,
  PanelDeparturePrice,
  PanelDeparturePricesResponse,
  SearchPanelRequestInput,
} from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import { formatDecimal } from '../format.js';
import {
  calendarDaysOf,
  cheaperPrice,
  dayKindsOf,
  type DepartureDay,
  firstMonths,
  type MonthPrices,
  monthPricesOf,
  monthsToAsk,
  nextMonth,
  priceCountsOf,
  pricesNoteOf,
  searchedDaysOf,
  searchedPricesFor,
  shortPrice,
} from './departure-days.js';

/*
 * The days of the calendar of the dates, coloured by the seats of their flights as Kompas colours
 * its calendar (stage 10, part 81 — the owner, 2026-12-09: «почему отличается от компаса? у нас
 * показывается нет а у компаса есть. сделай как у них»; the seats of part 75), the cheapest tour of
 * a day under the number when known (parts 77 and 79).
 */

const price = (date: string, amount: number, currency = 'USD'): PanelDeparturePrice => ({
  date,
  price: amount,
  currency,
  priceKgs: null,
  nights: 7,
  supplier: 'kompas',
});

const answer = (
  days: PanelDeparturePrice[],
  answered: boolean[] = [true],
): PanelDeparturePricesResponse => ({
  month: '2026-12',
  days,
  suppliers: answered.map((ok, at) => ({
    supplier: at === 0 ? 'kompas' : 'crystalbay',
    name: at === 0 ? 'Kompas' : 'Crystal Bay',
    ok,
  })),
});

/** The days as `date → [seats, price]`, for a short comparison. */
const shown = (days: ReadonlyMap<string, DepartureDay>) =>
  Object.fromEntries([...days].map(([date, day]) => [date, [day.seats, day.price?.price]]));

describe('the months of the calendar asked', () => {
  it('are this month at once, and the next when this one ends in less than ten days', () => {
    expect(firstMonths('2026-12-08')).toEqual(['2026-12']);
    expect(firstMonths('2026-12-21')).toEqual(['2026-12']);
    expect(firstMonths('2026-12-22')).toEqual(['2026-12', '2027-01']);
    expect(firstMonths('2027-02-19')).toEqual(['2027-02', '2027-03']);
    expect(nextMonth('2026-12')).toBe('2027-01');
    expect(nextMonth('2027-09')).toBe('2027-10');
  });

  it('then those the calendar was opened on, each once, in order; none before this month', () => {
    expect(monthsToAsk('2026-12-08', ['2027-02', '2026-12', '2026-11', '2027-02'])).toEqual([
      '2026-12',
      '2027-02',
    ]);
  });
});

describe('the price under the number of a day', () => {
  it('is short: dollars and euros by a sign, som, roubles and tenge in thousands, another currency by its code', () => {
    const nbsp = formatDecimal(1250, 0).replace(/\d/g, '');
    expect(shortPrice(1250, 'USD')).toBe(`1${nbsp}250 $`);
    expect(shortPrice(980.5, 'usd ')).toBe('981 $');
    expect(shortPrice(870, 'EUR')).toBe('870 €');
    expect(shortPrice(98_400, 'KGS')).toBe('98 тыс. с');
    expect(shortPrice(640, 'KGS')).toBe('640 с');
    expect(shortPrice(185_600, 'RUB')).toBe('186 тыс. ₽');
    expect(shortPrice(412_000, 'KZT')).toBe('412 тыс. ₸');
    expect(shortPrice(5300, 'CNY')).toBe(`5${nbsp}300 CNY`);
  });
});

describe('the days of the calendar', () => {
  const priced = (days: PanelDeparturePrice[]): MonthPrices => ({ state: 'shown', days });

  // Part 81: the owner's December of Thailand from Almaty — grey but the 15th at ours, green and
  // yellow every day at Kompas.
  it('colour a day by the seats of its flight — seats, few, not told, none — with its price under the number when known; no grey, nothing dashed', () => {
    const days = calendarDaysOf(
      [
        { date: '2026-12-13', seats: 'seats' },
        { date: '2026-12-14', seats: 'seats' },
        { date: '2026-12-15', seats: 'few' },
        { date: '2026-12-16', seats: 'few' },
        { date: '2026-12-17', seats: 'unknown' },
        { date: '2026-12-18', seats: 'none' },
        { date: '2026-12-19', seats: 'none' },
      ],
      new Map([
        [
          '2026-12',
          priced([
            price('2026-12-15', 1551),
            price('2026-12-17', 1300),
            // A tour on a day without seats: red all the same, the price told.
            price('2026-12-19', 1200),
            // No departure told: the price alone, no colour.
            price('2026-12-20', 870),
          ]),
        ],
      ]),
    );

    expect(shown(days)).toEqual({
      '2026-12-13': ['seats', undefined],
      '2026-12-14': ['seats', undefined],
      '2026-12-15': ['few', 1551],
      '2026-12-16': ['few', undefined],
      '2026-12-17': ['unknown', 1300],
      '2026-12-18': ['none', undefined],
      '2026-12-19': ['none', 1200],
      '2026-12-20': [undefined, 870],
    });
    expect(days.get('2026-12-13')).toEqual({ seats: 'seats' });
    expect(days.get('2026-12-15')).toEqual({ seats: 'few', price: price('2026-12-15', 1551) });
    expect(days.get('2026-12-20')).toEqual({ price: price('2026-12-20', 870) });
  });

  it('colour the days by the seats at once, while the prices of their month load, are not got, or are not asked', () => {
    const seats = [
      { date: '2026-12-10', seats: 'seats' },
      { date: '2027-01-10', seats: 'few' },
      { date: '2027-02-10', seats: 'unknown' },
      { date: '2027-02-11', seats: 'none' },
    ] as const;
    const days = calendarDaysOf(
      seats,
      new Map<string, MonthPrices>([
        ['2026-12', { state: 'loading', days: [] }],
        ['2027-01', { state: 'failed', days: [] }],
      ]),
    );

    expect([...days.values()]).toEqual(seats.map(({ seats: kind }) => ({ seats: kind })));
  });

  it('tell the price of the days the last search found a tour on, the cheaper of the two; a day of the calendar the search lacks keeps its price', () => {
    const days = calendarDaysOf(
      [
        { date: '2026-12-23', seats: 'seats' },
        { date: '2026-12-24', seats: 'few' },
        { date: '2026-12-25', seats: 'seats' },
      ],
      new Map([
        [
          '2026-12',
          priced([price('2026-12-24', 1300), { ...price('2026-12-25', 1000), priceKgs: 87_500 }]),
        ],
      ]),
      [
        { ...price('2026-12-23', 2483.72), priceKgs: 217_325.5 },
        price('2026-12-24', 1200),
        { ...price('2026-12-26', 900), supplier: 'crystalbay' },
      ],
    );

    expect(shown(days)).toEqual({
      '2026-12-23': ['seats', 2483.72],
      '2026-12-24': ['few', 1200],
      '2026-12-25': ['seats', 1000],
      '2026-12-26': [undefined, 900],
    });
  });

  it('name in the legend the seats the days have, the best first; a day of a price alone adds none', () => {
    const days = calendarDaysOf(
      [
        { date: '2026-12-13', seats: 'none' },
        { date: '2026-12-14', seats: 'seats' },
        { date: '2027-03-14', seats: 'few' },
      ],
      new Map([['2026-12', priced([price('2026-12-10', 1250)])]]),
    );

    expect(dayKindsOf(days)).toEqual(['seats', 'few', 'none']);
    expect(
      dayKindsOf(calendarDaysOf([], new Map([['2026-12', priced([price('2026-12-10', 1)])]]))),
    ).toEqual([]);
  });
});

describe('the prices of a month', () => {
  const query = (
    data: PanelDeparturePricesResponse | undefined,
    more: { isError?: boolean; isPlaceholderData?: boolean } = {},
  ) => ({ data, isError: false, isPlaceholderData: false, ...more });

  it('are shown when answered, not those of the conditions before while the new load, and not got when nobody answered', () => {
    expect(monthPricesOf(query(answer([price('2026-12-10', 1250)])))).toEqual({
      state: 'shown',
      days: [price('2026-12-10', 1250)],
    });
    // The answer of other conditions is no price of these: it loads.
    expect(
      monthPricesOf(query(answer([price('2026-12-10', 1250)]), { isPlaceholderData: true })),
    ).toEqual({ state: 'loading', days: [] });
    expect(monthPricesOf(query(answer([], [false, false])))).toEqual({
      state: 'failed',
      days: [],
    });
    // A supplier of two did not answer: the prices of the other shown.
    expect(monthPricesOf(query(answer([price('2026-12-10', 1250)], [true, false])))).toEqual({
      state: 'shown',
      days: [price('2026-12-10', 1250)],
    });
    // Nobody sells the direction: answered, no day.
    expect(monthPricesOf(query({ month: '2026-12', days: [], suppliers: [] })).state).toBe('shown');
    expect(monthPricesOf(query(undefined)).state).toBe('loading');
    expect(monthPricesOf(query(undefined, { isError: true })).state).toBe('failed');
  });

  // Part 79, cut down in part 81: the owner's photo showed «не продаются 0» where the search found
  // 91 hotels — by date a supplier does not answer a row of every day.
  it('tell an administrator what each supplier read by date, month by month: the rows and those not sold', () => {
    const december = {
      ...answer([], [true, false]),
      suppliers: [
        {
          supplier: 'kompas',
          name: 'Kompas',
          ok: true,
          // As the server of part 81 sends it: the counts of part 79 at 0, not told.
          counts: { rows: 1, dropped: 0, topUps: 0, toppedUp: 0, unchecked: 0 },
        },
        { supplier: 'crystalbay', name: 'Crystal Bay', ok: false },
        // Answered without the counts (a server before part 79): nothing to tell.
        { supplier: 'other', name: 'Other', ok: true },
      ],
    };

    expect(
      priceCountsOf([
        query(december),
        query(undefined),
        query(december, { isPlaceholderData: true }),
      ]),
    ).toEqual([
      { month: '2026-12', name: 'Kompas', ok: true, counts: { rows: 1, dropped: 0 } },
      { month: '2026-12', name: 'Crystal Bay', ok: false },
    ]);
  });

  it('tell the line under the dates whether they load, were not got, and who did not answer', () => {
    expect(
      pricesNoteOf([query(answer([], [true, false])), query(answer([], [false, true]))]),
    ).toEqual({ loading: false, failed: false, silent: ['Crystal Bay', 'Kompas'] });
    expect(pricesNoteOf([query(answer([])), query(undefined)]).loading).toBe(true);
    expect(pricesNoteOf([query(answer([]), { isPlaceholderData: true })])).toEqual({
      loading: true,
      failed: false,
      silent: [],
    });
    expect(pricesNoteOf([query(undefined, { isError: true }), query(answer([], [false]))])).toEqual(
      { loading: false, failed: true, silent: ['Kompas'] },
    );
  });
});

// Stage 10, part 79: «поиск нашёл тур на день D → день D подсвечен» — part 81: its price told.
describe('the days of the last search in the calendar', () => {
  const found = (checkIn: string, amount: number, more: Partial<OfferSummary> = {}) =>
    ({
      checkIn,
      price: amount,
      currency: 'USD',
      priceKgs: amount * 87.5,
      nights: 8,
      supplier: 'kompas',
      ...more,
    }) as OfferSummary;
  const ASKED: SearchPanelRequestInput = {
    departure: 'Алматы',
    country: 'Китай',
    checkIn: { from: '2026-12-09', to: '2026-12-31' },
    nights: { from: 7, to: 10 },
    adults: 2,
    childrenAges: [],
    resorts: [],
    meals: [],
    stars: [],
    suppliers: ['kompas', 'crystalbay'],
  };
  const NOW = {
    departure: 'Алматы',
    country: 'Китай',
    adults: 2,
    ages: [],
    nightsFrom: 7,
    nightsTo: 10,
  };

  it('are the cheapest of each day of its offers, in order', () => {
    const searched = searchedDaysOf(ASKED, [
      found('2026-12-23', 2483.72),
      found('2026-12-23', 2600, { supplier: 'crystalbay' }),
      found('2026-12-11', 1500, { priceKgs: null, currency: 'EUR' }),
    ]);

    expect(searched?.days).toEqual([
      {
        date: '2026-12-11',
        price: 1500,
        currency: 'EUR',
        priceKgs: null,
        nights: 8,
        supplier: 'kompas',
      },
      {
        date: '2026-12-23',
        price: 2483.72,
        currency: 'USD',
        priceKgs: 2483.72 * 87.5,
        nights: 8,
        supplier: 'kompas',
      },
    ]);
    expect(searchedPricesFor(searched, NOW)).toEqual(searched?.days);
  });

  it.each<[string, Partial<SearchPanelRequestInput>]>([
    ['resorts', { resorts: ['Чунцин'] }],
    ['hotels', { hotels: [{ key: 'k:1', name: '4 города Китая', at: [] }] }],
    ['a meal', { meals: ['BB'] }],
    ['a meal and better', { mealFrom: 'breakfast' }],
    ['stars', { stars: [4] }],
    ['a budget', { budget: { max: 2000, currency: 'USD' } }],
  ])('are none when the search asked %s: the calendar asks without them', (_name, filter) => {
    expect(searchedDaysOf({ ...ASKED, ...filter }, [found('2026-12-23', 2483.72)])).toBeUndefined();
  });

  it('tell the calendar only while it asks what the search asked: the city, the country, the party, the nights', () => {
    const searched = searchedDaysOf({ ...ASKED, childrenAges: [5] }, [
      found('2026-12-23', 2483.72),
    ]);

    expect(searchedPricesFor(searched, { ...NOW, ages: [5] })).toHaveLength(1);
    for (const change of [
      { departure: 'Бишкек' },
      { country: 'Вьетнам' },
      { adults: 3 },
      { ages: [] },
      { ages: [6] },
      { nightsFrom: 8 },
      { nightsTo: 9 },
    ]) {
      expect(
        searchedPricesFor(searched, { ...NOW, ages: [5], ...change }),
        JSON.stringify(change),
      ).toEqual([]);
    }
    expect(searchedPricesFor(undefined, NOW)).toEqual([]);
  });

  it('take the cheaper of two prices in som, else of one currency; else the calendar keeps its own', () => {
    const one = { ...price('2026-12-23', 1000), priceKgs: 87_500 };
    expect(cheaperPrice({ ...price('2026-12-23', 900), priceKgs: 78_750 }, one)).toBe(true);
    expect(cheaperPrice({ ...price('2026-12-23', 900), priceKgs: null }, one)).toBe(false);
    expect(cheaperPrice(one, { ...price('2026-12-23', 900), priceKgs: null })).toBe(true);
    expect(cheaperPrice(price('2026-12-23', 900), price('2026-12-23', 1000))).toBe(true);
    expect(cheaperPrice(price('2026-12-23', 900, 'EUR'), price('2026-12-23', 1000))).toBe(false);
  });
});
```

#### Файл `apps/admin/src/search/departure-dates.spec.ts`

```ts
import type { PanelDepartureDatesResponse, PanelDepartureDay } from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import { departureNoteOf } from './departure-dates.js';

/*
 * The line under the dates of the form (stage 10, part 74; part 75 — the legend of the seats of
 * the days; part 77 — the prices loading or not got). Part 81 (the owner, 2026-12-09: «почему
 * отличается от компаса? … сделай как у них»): the colours are the seats alone — the days of
 * departure load, are none or were not got whatever the prices do; the prices only add a word.
 */

const answer = (
  days: PanelDepartureDay[],
  answered: boolean[] = [true],
): PanelDepartureDatesResponse => ({
  dates: days.map((day) => day.date),
  days,
  suppliers: answered.map((ok, at) => ({
    supplier: at === 0 ? 'kompas' : 'crystalbay',
    name: at === 0 ? 'Kompas' : 'Crystal Bay',
    ok,
  })),
});

const query = (
  data: PanelDepartureDatesResponse | undefined,
  more: { isPending?: boolean; isError?: boolean; isPlaceholderData?: boolean } = {},
) => ({ data, isPending: false, isError: false, ...more });

const PRICES = { loading: false, failed: false, silent: [] };

describe('the line under the dates of the form', () => {
  it('names the seats of the days, then the prices loading or not got, then who did not answer', () => {
    expect(
      departureNoteOf(
        true,
        query(answer([{ date: '2027-01-12', seats: 'none' }], [true, false])),
        { loading: true, failed: false, silent: ['Kompas'] },
        ['seats', 'few', 'none'],
      ),
    ).toEqual({
      kind: 'shown',
      kinds: ['seats', 'few', 'none'],
      prices: 'loading',
      silent: ['Crystal Bay', 'Kompas'],
    });
    expect(
      departureNoteOf(true, query(answer([])), { ...PRICES, failed: true }, ['unknown']),
    ).toEqual({ kind: 'shown', kinds: ['unknown'], prices: 'failed', silent: [] });
    expect(departureNoteOf(true, query(answer([])), PRICES, ['seats'])).toEqual({
      kind: 'shown',
      kinds: ['seats'],
      prices: null,
      silent: [],
    });
  });

  it('says the days load while the days of departure load — the prices do not hold it', () => {
    expect(departureNoteOf(true, query(undefined, { isPending: true }), PRICES, [])).toEqual({
      kind: 'loading',
      kinds: [],
      prices: null,
      silent: [],
    });
    expect(
      departureNoteOf(true, query(answer([]), { isPlaceholderData: true }), PRICES, [])?.kind,
    ).toBe('loading');
    // The days of departure answered with none while the prices load: none, at once.
    expect(departureNoteOf(true, query(answer([])), { ...PRICES, loading: true }, [])?.kind).toBe(
      'none',
    );
  });

  it('says there are none, that none were got, or nothing without the city and the country', () => {
    expect(departureNoteOf(true, query(answer([])), PRICES, [])).toEqual({
      kind: 'none',
      kinds: [],
      prices: null,
      silent: [],
    });
    // Nobody sells the direction: none, not «not got».
    expect(
      departureNoteOf(true, query({ dates: [], days: [], suppliers: [] }), PRICES, [])?.kind,
    ).toBe('none');
    expect(departureNoteOf(true, query(answer([], [false, false])), PRICES, [])).toEqual({
      kind: 'failed',
      kinds: [],
      prices: null,
      silent: [],
    });
    // The days of departure not got: not got, whatever the prices answered (they colour nothing).
    expect(departureNoteOf(true, query(undefined, { isError: true }), PRICES, [])).toEqual({
      kind: 'failed',
      kinds: [],
      prices: null,
      silent: [],
    });
    expect(departureNoteOf(true, query(answer([], [false])), PRICES, [])?.kind).toBe('failed');
    // The days answered without a day, the prices not by one: none, and who is silent.
    expect(
      departureNoteOf(true, query(answer([])), { ...PRICES, silent: ['Crystal Bay'] }, []),
    ).toEqual({ kind: 'none', kinds: [], prices: null, silent: ['Crystal Bay'] });
    expect(departureNoteOf(false, query(undefined, { isPending: true }), PRICES, [])).toBeNull();
  });
});
```

#### Правка `apps/admin/src/pages/search-page.spec.tsx`

Было:

```ts
  // The days of the calendar of the dates (stage 10, part 74 — the owner, 2026-12-08: «если на эти
  // даты нету вылетов то обычным цветом а если есть то зеленым»; part 75 — by the seats of the
  // flight for the party), now by the prices of the tours for the conditions of the form (part 77 —
  // the owner: «Почему здесь все отмечается что есть. А по результатам нету… Как сделано в
  // tourvisor??», «Хорошо делай все»): a day with a tour lit, its price under the number.
  it('asks the days with departures and the prices of this month for the conditions of the form, and lights the days with a tour, the price under the number', async () => {
```

Стало:

```ts
  // The days of the calendar of the dates (stage 10, part 74 — the owner, 2026-12-08: «если на эти
  // даты нету вылетов то обычным цветом а если есть то зеленым»; part 75 — by the seats of the
  // flight for the party), the price of the tours for the conditions of the form under the number
  // (part 77), coloured by the seats alone, as Kompas colours its calendar (part 81 — the owner,
  // 2026-12-09: «почему отличается от компаса? … сделай как у них»).
  it('asks the days with departures and the prices of this month for the conditions of the form, colours the days by the seats, the price under the number when known', async () => {
```

#### Правка `apps/admin/src/pages/search-page.spec.tsx`

Было:

```ts
    // The legend under the dates: the kinds of the days, in order, and who did not answer. Crystal
    // Bay did not answer the prices: a day with departures and no tour is not checked, not grey
    // (part 79).
    const legend = await screen.findByRole('group', { name: 'Цвета дней календаря' });
    await waitFor(() =>
      expect(
        within(legend)
          .getAllByText(/./)
          .map((line) => line.textContent),
      ).toEqual([
        'есть туры, под числом — цена от',
        'мало мест',
        'мест нет',
        'вылеты есть, цена не проверена',
        '· не ответил: Crystal Bay',
      ]),
    );
```

Стало:

```ts
    // The legend under the dates: the seats the days have, the best first, and who did not answer
    // (Crystal Bay, the prices).
    const legend = await screen.findByRole('group', { name: 'Цвета дней календаря' });
    await waitFor(() =>
      expect(
        within(legend)
          .getAllByText(/./)
          .map((line) => line.textContent),
      ).toEqual([
        'есть места',
        'мало мест',
        'есть вылеты, места неизвестны',
        'мест нет',
        '· не ответил: Crystal Bay',
      ]),
    );
```

#### Правка `apps/admin/src/pages/search-page.spec.tsx`

Было:

```ts
    const ten = daysOf('есть места, туры от')[0]!;
    expect(ten).toHaveAttribute('data-day', 'priced');
    expect(ten).toHaveAttribute('title', `есть места, туры от ${priceText(1250, 'USD')}, Kompas`);
    expect(ten.querySelector('[data-day-price]')?.textContent).toBe(shortPrice(1250, 'USD'));
    const twelve = daysOf('мало мест, туры от')[0]!;
    expect(twelve).toHaveAttribute('data-day', 'few');
    expect(twelve).toHaveAttribute(
      'title',
      `мало мест, туры от ${priceText(980.5, 'USD')}, Crystal Bay`,
    );
    expect(twelve.querySelector('[data-day-price]')?.textContent).toBe(shortPrice(980.5, 'USD'));
    const twentySecond = daysOf('есть туры от')[0]!;
    expect(twentySecond).toHaveAttribute('data-day', 'priced');
    expect(twentySecond.querySelector('[data-day-price]')?.textContent).toBe(
      shortPrice(98_400, 'KGS'),
    );
    expect(daysOf('мест нет').map((day) => day.getAttribute('data-day'))).toEqual(['none']);
    expect(daysOf('вылеты есть, цена не проверена').map((day) => day.textContent)).toEqual([
      '20',
      '24',
    ]);
```

Стало:

```ts
    const ten = daysOf('есть места, туры от')[0]!;
    expect(ten).toHaveAttribute('data-day', 'seats');
    expect(ten).toHaveAttribute('title', `есть места, туры от ${priceText(1250, 'USD')}, Kompas`);
    expect(ten.querySelector('[data-day-price]')?.textContent).toBe(shortPrice(1250, 'USD'));
    const twelve = daysOf('мало мест, туры от')[0]!;
    expect(twelve).toHaveAttribute('data-day', 'few');
    expect(twelve).toHaveAttribute(
      'title',
      `мало мест, туры от ${priceText(980.5, 'USD')}, Crystal Bay`,
    );
    expect(twelve.querySelector('[data-day-price]')?.textContent).toBe(shortPrice(980.5, 'USD'));
    // A tour of a day the seats do not tell: its price, no colour.
    const twentySecond = daysOf('есть туры от')[0]!;
    expect(twentySecond).not.toHaveAttribute('data-day');
    expect(twentySecond.querySelector('[data-day-price]')?.textContent).toBe(
      shortPrice(98_400, 'KGS'),
    );
    // Without a price a day is coloured by its seats all the same, nothing under the number.
    const unpriced = (words: string) =>
      daysOf(`${words}$`).map((day) => [day.getAttribute('data-day'), day.textContent]);
    expect(unpriced('мест нет')).toEqual([['none', '14']]);
    expect(unpriced('есть вылеты, места неизвестны')).toEqual([['unknown', '20']]);
    expect(unpriced('есть места')).toEqual([['seats', '24']]);
    expect(document.querySelectorAll('[data-day-price]')).toHaveLength(3);
```

#### Правка `apps/admin/src/pages/search-page.spec.tsx`

Было:

```ts
    expect(chosen).toHaveAttribute('data-day', 'priced');
```

Стало:

```ts
    expect(chosen).toHaveAttribute('data-day', 'seats');
```

#### Правка `apps/admin/src/pages/search-page.spec.tsx`

Было:

```ts
  it('shows the days as not got yet, not with the prices of the other conditions, while the prices of new ones load', async () => {
    const api = signedIn();
    const month = bishkekDate(7).slice(0, 7);
    api.on('GET', '/search/departure-dates', {
      status: 200,
      body: {
        dates: [`${month}-10`],
        days: [{ date: `${month}-10`, seats: 'seats' }],
        suppliers: [{ supplier: 'kompas', name: 'Kompas', ok: true }],
      },
    });
    let release: (response: MockResponse) => void = () => undefined;
    api.on('GET', '/search/departure-prices', (_init, url) => {
      const body = {
        month: url.searchParams.get('month'),
        days:
          url.searchParams.get('month') === month
            ? [
                {
                  date: `${month}-10`,
                  price: 1250,
                  currency: 'USD',
                  priceKgs: 109_375,
                  nights: 7,
                  supplier: 'kompas',
                },
              ]
            : [],
        suppliers: [{ supplier: 'kompas', name: 'Kompas', ok: true }],
      };
      // The new nights: held until the test lets them go.
      return url.searchParams.get('nightsFrom') === '12'
        ? new Promise<MockResponse>((resolve) => {
            release = resolve;
          })
        : { status: 200, body };
    });
    const { user } = renderApp('/search');
    await chooseVietnam(user);
    const to = screen.getByRole('textbox', { name: 'Вылет по' });
    await user.click(to);
    const ten = await screen.findByRole('button', { name: /, есть места, туры от / });
    expect(ten).toHaveAttribute('data-day', 'priced');

    await user.clear(screen.getByRole('textbox', { name: 'Ночей от' }));
    await user.type(screen.getByRole('textbox', { name: 'Ночей от' }), '12');
    await user.clear(screen.getByRole('textbox', { name: 'Ночей до' }));
    await user.type(screen.getByRole('textbox', { name: 'Ночей до' }), '14');
    await waitFor(() =>
      expect(
        requests(api, 'GET /api/search/departure-prices').some((call) =>
          call.search.includes('nightsFrom=12'),
        ),
      ).toBe(true),
    );
    await user.click(to);
    await waitFor(() => expect(document.querySelector('[data-day="pending"]')).not.toBeNull());
    const pending = document.querySelector('[data-day="pending"]');
    expect(pending?.textContent).toContain('10');
    expect(pending?.querySelector('[data-day-price]')).toBeNull();
    expect(document.querySelectorAll('[data-day-price]')).toHaveLength(0);
    release({ status: 200, body: { month, days: [], suppliers: [] } });
  });
```

Стало:

```ts
  // Part 81: the colours come with the days of departure, not after the prices of the days.
  it('colours the days by the seats at once, tells the prices once they come, not those of the other conditions while the new load', async () => {
    const api = signedIn();
    const month = bishkekDate(7).slice(0, 7);
    api.on('GET', '/search/departure-dates', {
      status: 200,
      body: {
        dates: [`${month}-10`],
        days: [{ date: `${month}-10`, seats: 'seats' }],
        suppliers: [{ supplier: 'kompas', name: 'Kompas', ok: true }],
      },
    });
    // Every answer of the prices held until the test lets it go.
    const held: { nights: string | null; answer: () => void }[] = [];
    api.on(
      'GET',
      '/search/departure-prices',
      (_init, url) =>
        new Promise<MockResponse>((resolve) => {
          const body = {
            month: url.searchParams.get('month'),
            days:
              url.searchParams.get('month') === month
                ? [
                    {
                      date: `${month}-10`,
                      price: 1250,
                      currency: 'USD',
                      priceKgs: 109_375,
                      nights: 7,
                      supplier: 'kompas',
                    },
                  ]
                : [],
            suppliers: [{ supplier: 'kompas', name: 'Kompas', ok: true }],
          };
          held.push({
            nights: url.searchParams.get('nightsFrom'),
            answer: () => resolve({ status: 200, body }),
          });
        }),
    );
    const { user } = renderApp('/search');
    await chooseVietnam(user);
    const to = screen.getByRole('textbox', { name: 'Вылет по' });
    await user.click(to);
    // No price yet: the day coloured by its seats, nothing under the number, the prices loading.
    const ten = await screen.findByRole('button', { name: /, есть места$/ });
    expect(ten).toHaveAttribute('data-day', 'seats');
    expect(ten.querySelector('[data-day-price]')).toBeNull();
    expect(screen.getByText('· цены загружаются…')).toBeInTheDocument();
    await waitFor(() => expect(held.length).toBeGreaterThan(0));
    for (const one of held.splice(0)) one.answer();
    const priced = await screen.findByRole('button', { name: /, есть места, туры от / });
    expect(priced).toHaveAttribute('data-day', 'seats');
    expect(priced.querySelector('[data-day-price]')?.textContent).toBe(shortPrice(1250, 'USD'));

    // Other nights: the seats alone until their prices come, not the price of the nights before.
    await user.clear(screen.getByRole('textbox', { name: 'Ночей от' }));
    await user.type(screen.getByRole('textbox', { name: 'Ночей от' }), '12');
    await user.clear(screen.getByRole('textbox', { name: 'Ночей до' }));
    await user.type(screen.getByRole('textbox', { name: 'Ночей до' }), '14');
    await waitFor(() => expect(held.some((one) => one.nights === '12')).toBe(true));
    await user.click(to);
    const again = await screen.findByRole('button', { name: /, есть места$/ });
    expect(again).toHaveAttribute('data-day', 'seats');
    expect(document.querySelectorAll('[data-day-price]')).toHaveLength(0);
    for (const one of held.splice(0)) one.answer();
  });
```

#### Правка `apps/admin/src/pages/search-page.spec.tsx`

Было:

```ts
  // Stage 10, part 79 — the owner, 2026-12-09, of China from Almaty: every day of December grey,
  // the search of 9–31.12 found a tour of 23.12. «Поиск нашёл тур на день D → день D подсвечен».
  it('lights the day the search found a tour on though the prices of the days gave none, while the calendar asks what the search asked', async () => {
```

Стало:

```ts
  // Stage 10, part 79 — the owner, 2026-12-09, of China from Almaty: every day of December grey,
  // the search of 9–31.12 found a tour of 23.12. «Поиск нашёл тур на день D → день D подсвечен» —
  // part 81: its price under the number, the colour that of its seats.
  it('tells the price of the day the search found a tour on though the prices of the days gave none, while the calendar asks what the search asked', async () => {
```

#### Правка `apps/admin/src/pages/search-page.spec.tsx`

Было:

```ts
    // The prices of the days: every supplier answered, no tour.
    api.on('GET', '/search/departure-prices', (_init, url) => ({
      status: 200,
      body: {
        month: url.searchParams.get('month'),
        days: [],
        suppliers: [{ supplier: 'kompas', name: 'Kompas', ok: true }],
        unchecked: [],
      },
    }));
```

Стало:

```ts
    // The prices of the days: every supplier answered, no tour.
    api.on('GET', '/search/departure-prices', (_init, url) => ({
      status: 200,
      body: {
        month: url.searchParams.get('month'),
        days: [],
        suppliers: [{ supplier: 'kompas', name: 'Kompas', ok: true }],
      },
    }));
```

#### Правка `apps/admin/src/pages/search-page.spec.tsx`

Было:

```ts
    await waitFor(async () => expect(await dayOf()).toHaveAttribute('data-day', 'empty'));
    await user.keyboard('{Escape}');
```

Стало:

```ts
    await waitFor(async () => expect(await dayOf()).toHaveAttribute('title', 'есть места'));
    expect(await dayOf()).toHaveAttribute('data-day', 'seats');
    await user.keyboard('{Escape}');
```

#### Правка `apps/admin/src/pages/search-page.spec.tsx`

Было:

```ts
    expect(lit).toHaveAttribute('data-day', 'priced');
```

Стало:

```ts
    expect(lit).toHaveAttribute('data-day', 'seats');
```

#### Правка `apps/admin/src/pages/search-page.spec.tsx`

Было:

```ts
    await open(false);
    await waitFor(async () => expect(await dayOf()).toHaveAttribute('data-day', 'empty'));
  });
```

Стало:

```ts
    await open(false);
    await waitFor(async () => expect(await dayOf()).toHaveAttribute('title', 'есть места'));
    expect(document.querySelectorAll('[data-day-price]')).toHaveLength(0);
  });
```

#### Правка `apps/admin/src/pages/search-page.spec.tsx`

Было:

```ts
    expect(day).toHaveAttribute('data-day', 'empty');
    expect(document.querySelectorAll('[data-day-price]')).toHaveLength(0);
```

Стало:

```ts
    expect(day).toHaveAttribute('data-day', 'seats');
    expect(day).toHaveAttribute('title', 'есть места');
    expect(document.querySelectorAll('[data-day-price]')).toHaveLength(0);
```

#### Правка `apps/admin/src/pages/search-page.spec.tsx`

Было:

```ts
  it('shows a day whose price was not checked dashed, and what the suppliers read to an administrator only', async () => {
    const month = bishkekDate(7).slice(0, 7);
    const pricesOf = (url: URL) => ({
      status: 200,
      body: {
        month: url.searchParams.get('month'),
        days: [],
        suppliers: [
          {
            supplier: 'kompas',
            name: 'Kompas',
            ok: true,
            counts: { rows: 23, dropped: 23, topUps: 6, toppedUp: 1, unchecked: 17 },
          },
        ],
        unchecked: url.searchParams.get('month') === month ? [`${month}-20`] : [],
      },
    });
    for (const who of [MANAGER, STAFF]) {
      const api = signedIn(who);
      api.on('GET', '/search/departure-dates', {
        status: 200,
        body: {
          dates: [`${month}-20`, `${month}-21`],
          days: [
            { date: `${month}-20`, seats: 'seats' },
            { date: `${month}-21`, seats: 'seats' },
          ],
          suppliers: [{ supplier: 'kompas', name: 'Kompas', ok: true }],
        },
      });
      api.on('GET', '/search/departure-prices', (_init, url) => pricesOf(url));
      const { user, unmount } = renderApp('/search');
      await chooseVietnam(user);

      const legend = await screen.findByRole('group', { name: 'Цвета дней календаря' });
      await waitFor(() =>
        expect(within(legend).getByText('вылеты есть, цена не проверена')).toBeInTheDocument(),
      );
      await user.click(screen.getByRole('textbox', { name: 'Вылет по' }));
      const unchecked = await screen.findByRole('button', {
        name: /, вылеты есть, цена не проверена$/,
      });
      expect(unchecked).toHaveAttribute('data-day', 'unchecked');
      expect(unchecked.textContent).toBe('20');
      expect(
        screen.getByRole('button', { name: /, вылеты есть, туров под условия нет$/ }).textContent,
      ).toBe('21');
      const counts = document.querySelector('[data-price-counts]');
      if (who.role === 'admin') {
        expect(counts?.textContent).toContain(
          'Kompas: строк 23, не продаются 23, доборов 6, найдено добором 1, не проверено 17',
        );
      } else {
        expect(counts).toBeNull();
      }
      unmount();
      vi.unstubAllGlobals();
    }
  });
```

Стало:

```ts
  // Part 79, cut down in part 81: the owner's photo of 2026-12-09 showed «не продаются 0» where the
  // search found 91 hotels — by date a supplier does not answer a row of every day.
  it('tells an administrator only what each supplier read by date — the rows and those not sold; no day grey or dashed', async () => {
    const month = bishkekDate(7).slice(0, 7);
    // As the server of part 81 answers: the counts of part 79 at 0, no days not checked.
    const pricesOf = (url: URL) => ({
      status: 200,
      body: {
        month: url.searchParams.get('month'),
        days: [],
        suppliers: [
          {
            supplier: 'kompas',
            name: 'Kompas',
            ok: true,
            counts: { rows: 1, dropped: 0, topUps: 0, toppedUp: 0, unchecked: 0 },
          },
        ],
      },
    });
    for (const who of [MANAGER, STAFF]) {
      const api = signedIn(who);
      api.on('GET', '/search/departure-dates', {
        status: 200,
        body: {
          dates: [`${month}-20`, `${month}-21`],
          days: [
            { date: `${month}-20`, seats: 'seats' },
            { date: `${month}-21`, seats: 'few' },
          ],
          suppliers: [{ supplier: 'kompas', name: 'Kompas', ok: true }],
        },
      });
      api.on('GET', '/search/departure-prices', (_init, url) => pricesOf(url));
      const { user, unmount } = renderApp('/search');
      await chooseVietnam(user);

      // Once the prices are in, the legend is the seats alone.
      const legend = await screen.findByRole('group', { name: 'Цвета дней календаря' });
      await waitFor(() =>
        expect(
          within(legend)
            .getAllByText(/./)
            .map((line) => line.textContent),
        ).toEqual(['есть места', 'мало мест']),
      );
      await user.click(screen.getByRole('textbox', { name: 'Вылет по' }));
      expect((await screen.findByRole('button', { name: /, есть места$/ })).textContent).toBe('20');
      expect(screen.getByRole('button', { name: /, мало мест$/ }).textContent).toBe('21');
      // Every coloured day is coloured by its seats (part 81): no kind of parts 77/79 is left.
      for (const day of document.querySelectorAll('[data-day]')) {
        expect(DEPARTURE_SEATS).toContain(day.getAttribute('data-day'));
      }
      const counts = document.querySelector('[data-price-counts]');
      if (who.role === 'admin') {
        expect(counts?.textContent).toBe(
          `Цены дней у поставщиков: ${month.slice(5)}.${month.slice(0, 4)}, Kompas: строк по датам 1, не продаются 0`,
        );
      } else {
        expect(counts).toBeNull();
      }
      unmount();
      vi.unstubAllGlobals();
    }
  });
```

- [ ] **Step 2: Тесты падают**

```bash
pnpm exec vitest run apps/admin/src/search/departure-days.spec.ts apps/admin/src/search/departure-dates.spec.ts apps/admin/src/pages/search-page.spec.tsx
```

Ожидается: дни — с `kind` (`priced`/`empty`/`pending`) вместо статуса мест, `dayKindsOf` ждёт месяцы, счётчики — со старыми полями; строка под датами — «загружаются», пока грузятся цены, «не получены» — только когда не получены и цены; страница — легенда «есть туры, под числом — цена от», `data-day` `priced`/`empty`/`pending`, строка счётчиков со словами доборов.

- [ ] **Step 3: Код**

#### Файл `apps/admin/src/search/departure-days.ts`

```ts
import {
  DEPARTURE_SEATS,
  type DepartureSeats,
  type OfferSummary,
  type PanelDeparturePriceCounts,
  type PanelDepartureDay,
  type PanelDeparturePrice,
  type PanelDeparturePricesResponse,
  type SearchPanelRequestInput,
} from '@amin/contracts';
import { formatDecimal } from '../format.js';

/*
 * The days of the calendar of the dates (stage 10, part 81 — the owner, 2026-12-09, Kompas's own
 * calendar beside ours: «почему отличается от компаса? у нас показывается нет а у компаса есть.
 * сделай как у них»): a day is coloured by the seats of its flight for the party of the form, as
 * Kompas colours its calendar (part 75: green with seats, yellow with few, light blue when not
 * told, red with none). The cheapest tour of a day for the conditions of the form — the prices of
 * the days by date (part 77) and the days of the last search (part 79) — is told under the number
 * when known and colours nothing: by date a supplier does not answer a row of every day, so a day
 * without a price is not a day without a tour. Pure functions; departure-dates.tsx draws the days,
 * the form asks the months.
 */

/** A day of the calendar with departures or a tour. */
export interface DepartureDay {
  /** The seats of its flight (part 75); none — no departure told, a tour all the same. */
  seats?: DepartureSeats;
  /** Its cheapest tour, when known. */
  price?: PanelDeparturePrice;
}

/** The prices of a month now: `loading` — not answered yet; `failed` — not got. */
export interface MonthPrices {
  state: 'loading' | 'shown' | 'failed';
  days: readonly PanelDeparturePrice[];
}

/** What a query of the prices of a month gives. */
export interface MonthPricesQuery {
  data: PanelDeparturePricesResponse | undefined;
  isError: boolean;
  /** The prices of the conditions before, while those of new ones load. */
  isPlaceholderData: boolean;
}

/** Fewer days than this left in this month: the next is asked at once too. */
export const NEXT_MONTH_WITHIN_DAYS = 10;

/** The month of a date, `YYYY-MM`. */
export const monthOf = (date: string): string => date.slice(0, 7);

/** The month after `month`. */
export function nextMonth(month: string): string {
  const [year = 0, number = 1] = month.split('-').map(Number);
  return number === 12 ? `${year + 1}-01` : `${year}-${String(number + 1).padStart(2, '0')}`;
}

/** The days of a month. */
function daysInMonth(month: string): number {
  const [year = 0, number = 1] = month.split('-').map(Number);
  return new Date(Date.UTC(year, number, 0)).getUTCDate();
}

/** The months asked once the direction is chosen: this one, and the next near its end. */
export function firstMonths(today: string): string[] {
  const month = monthOf(today);
  const left = daysInMonth(month) - Number(today.slice(8, 10));
  return left < NEXT_MONTH_WITHIN_DAYS ? [month, nextMonth(month)] : [month];
}

/**
 * How many of the months the calendar was opened on stay asked (the last ones): each of them is a
 * request to every supplier whenever the conditions change, so not every month ever turned to.
 */
export const OPENED_MONTHS_MAX = 2;

/**
 * The months whose prices are asked: the first ones, then those the calendar was opened on, none
 * before this month — each once, in order.
 */
export function monthsToAsk(today: string, opened: readonly string[]): string[] {
  const current = monthOf(today);
  return [
    ...new Set([...firstMonths(today), ...opened.filter((month) => month >= current)]),
  ].sort();
}

/** The signs of the currencies under the number of a day. */
const SIGNS: Readonly<Record<string, string>> = {
  USD: '$',
  EUR: '€',
  KGS: 'с',
  RUB: '₽',
  KZT: '₸',
};
/** The currencies whose prices are written in thousands there. */
const IN_THOUSANDS: ReadonlySet<string> = new Set(['KGS', 'RUB', 'KZT']);

/**
 * The price under the number of a day, short enough for the cell on a phone: `1 250 $`,
 * `98 тыс. с`; a currency without a sign — its code.
 */
export function shortPrice(price: number, currency: string): string {
  const code = currency.trim().toUpperCase();
  const sign = SIGNS[code] ?? code;
  if (IN_THOUSANDS.has(code) && price >= 1_000) {
    return `${formatDecimal(Math.round(price / 1_000), 0)} тыс. ${sign}`;
  }
  return `${formatDecimal(Math.round(price), 0)} ${sign}`;
}

/**
 * Whether `one` is cheaper than `other` as the search orders its offers (part 79): by som when both
 * have it, a price in som before one without; else by the price of one currency; prices of two
 * currencies without som are not compared — `other` stays.
 */
export function cheaperPrice(one: PanelDeparturePrice, other: PanelDeparturePrice): boolean {
  if (one.priceKgs !== null && other.priceKgs !== null) return one.priceKgs < other.priceKgs;
  if (one.priceKgs !== null || other.priceKgs !== null) return one.priceKgs !== null;
  return one.currency === other.currency && one.price < other.price;
}

/**
 * The days of the calendar: each day with departures by the seats of its flight (`seats`, part
 * 75), with its cheapest tour when known (`months` — the prices asked; `searched` — the days of the
 * last search, part 79; of the two, the cheaper); a day with a tour the days of departure do not
 * tell — its price alone. A price never changes the colour of a day, nor does a month whose prices
 * load, were not got or were not asked (part 81).
 */
export function calendarDaysOf(
  seats: readonly PanelDepartureDay[],
  months: ReadonlyMap<string, MonthPrices>,
  searched: readonly PanelDeparturePrice[] = [],
): Map<string, DepartureDay> {
  const prices = new Map<string, PanelDeparturePrice>();
  for (const month of months.values()) {
    for (const day of month.days) prices.set(day.date, day);
  }
  for (const day of searched) {
    const kept = prices.get(day.date);
    if (kept === undefined || cheaperPrice(day, kept)) prices.set(day.date, day);
  }
  const days = new Map<string, DepartureDay>();
  for (const { date, seats: kind } of seats) {
    const price = prices.get(date);
    days.set(date, price === undefined ? { seats: kind } : { seats: kind, price });
  }
  for (const [date, price] of prices) {
    if (!days.has(date)) days.set(date, { price });
  }
  return days;
}

/** The seats the days have, the best first (DEPARTURE_SEATS): the legend, as in part 75. */
export function dayKindsOf(days: ReadonlyMap<string, DepartureDay>): DepartureSeats[] {
  const present = new Set<DepartureSeats>();
  for (const day of days.values()) {
    if (day.seats !== undefined) present.add(day.seats);
  }
  return DEPARTURE_SEATS.filter((kind) => present.has(kind));
}

/**
 * The prices of a month as its query has them: answered — shown (a placeholder, the data of other
 * conditions, is not: it loads); nobody of the suppliers answered, or the request failed — not got.
 */
export function monthPricesOf(query: MonthPricesQuery): MonthPrices {
  const { data } = query;
  if (data === undefined || query.isPlaceholderData) {
    return { state: query.isError ? 'failed' : 'loading', days: [] };
  }
  const silent = data.suppliers.length > 0 && !data.suppliers.some((one) => one.ok);
  return { state: silent ? 'failed' : 'shown', days: data.days };
}

/**
 * What the prices of the months asked tell the line under the dates: some still load (or load
 * anew), none was got, the suppliers that did not answer (each once).
 */
export function pricesNoteOf(queries: readonly MonthPricesQuery[]): {
  loading: boolean;
  failed: boolean;
  silent: string[];
} {
  return {
    loading: queries.some(
      (query) => query.isPlaceholderData || (query.data === undefined && !query.isError),
    ),
    failed: queries.length > 0 && queries.every((query) => monthPricesOf(query).state === 'failed'),
    silent: [
      ...new Set(
        queries.flatMap((query) =>
          query.data === undefined || query.isPlaceholderData
            ? []
            : query.data.suppliers.filter((one) => !one.ok).map((one) => one.name),
        ),
      ),
    ],
  };
}

/** What a supplier read of a month by date: its counts, or none when it did not answer them. */
export interface PriceCountsLine {
  month: string;
  name: string;
  ok: boolean;
  counts?: Pick<PanelDeparturePriceCounts, 'rows' | 'dropped'>;
}

/**
 * What each supplier read by date of each month answered (part 79; part 81 — the rows and those not
 * sold, the counts of the requests of the hotels gone), in the order of the months asked: the
 * administrator sees how many days a supplier answered a price of without the server's log.
 */
export function priceCountsOf(queries: readonly MonthPricesQuery[]): PriceCountsLine[] {
  return queries.flatMap(({ data, isPlaceholderData }) =>
    data === undefined || isPlaceholderData
      ? []
      : data.suppliers.flatMap((one) =>
          // One that answered without its counts has nothing to tell; one that did not — that.
          one.ok && one.counts === undefined
            ? []
            : [
                {
                  month: data.month,
                  name: one.name,
                  ok: one.ok,
                  ...(one.counts === undefined
                    ? {}
                    : { counts: { rows: one.counts.rows, dropped: one.counts.dropped } }),
                },
              ],
        ),
  );
}

/** What the calendar asks its prices for, as the search asks (part 79). */
export interface CalendarAsk {
  departure: string | null;
  country: string | null;
  adults: number;
  ages: readonly number[];
  nightsFrom: number;
  nightsTo: number;
}

/** The days of the last search (part 79): the cheapest of each day of its offers, and its ask. */
export interface SearchedDays extends CalendarAsk {
  days: PanelDeparturePrice[];
}

/**
 * The days of a search done, for the calendar (part 79 — «поиск нашёл тур на день D → день D
 * подсвечен»; part 81 — its price told): the cheapest offer of each day (cheaperPrice), in order,
 * with what it asked; none when it asked what the calendar does not — resorts, hotels, a meal or
 * «BB и лучше», stars, a budget: its days are not those of the calendar's conditions. The suppliers
 * ticked do not matter: a tour found of some of them is a tour of the day.
 */
export function searchedDaysOf(
  asked: SearchPanelRequestInput,
  offers: readonly Pick<
    OfferSummary,
    'checkIn' | 'price' | 'currency' | 'priceKgs' | 'nights' | 'supplier'
  >[],
): SearchedDays | undefined {
  const narrowed =
    (asked.resorts?.length ?? 0) > 0 ||
    (asked.hotels?.length ?? 0) > 0 ||
    (asked.meals?.length ?? 0) > 0 ||
    asked.mealFrom !== undefined ||
    (asked.stars?.length ?? 0) > 0 ||
    asked.budget !== undefined;
  if (narrowed) return undefined;
  const best = new Map<string, PanelDeparturePrice>();
  for (const offer of offers) {
    const day: PanelDeparturePrice = {
      date: offer.checkIn,
      price: offer.price,
      currency: offer.currency,
      priceKgs: offer.priceKgs,
      nights: offer.nights,
      supplier: offer.supplier,
    };
    const kept = best.get(day.date);
    if (kept === undefined || cheaperPrice(day, kept)) best.set(day.date, day);
  }
  return {
    departure: asked.departure,
    country: asked.country,
    adults: asked.adults,
    // The input of the request reads its lists loosely (boundedList): numbers all the same.
    ages: (asked.childrenAges ?? []).map(Number),
    nightsFrom: asked.nights.from,
    nightsTo: asked.nights.to,
    days: [...best.values()].sort((one, other) => (one.date < other.date ? -1 : 1)),
  };
}

/**
 * The days of the last search the calendar shows now (part 79): those of `searched` while the
 * calendar asks what the search asked — the city, the country, the adults, the ages of the
 * children, the nights; else none.
 */
export function searchedPricesFor(
  searched: SearchedDays | undefined,
  now: CalendarAsk,
): readonly PanelDeparturePrice[] {
  if (searched === undefined) return [];
  const same =
    searched.departure === now.departure &&
    searched.country === now.country &&
    searched.adults === now.adults &&
    searched.ages.join(',') === now.ages.join(',') &&
    searched.nightsFrom === now.nightsFrom &&
    searched.nightsTo === now.nightsTo;
  return same ? searched.days : [];
}
```

#### Файл `apps/admin/src/search/departure-dates.tsx`

```tsx
import 'dayjs/locale/ru';
import type { DepartureSeats, PanelDepartureDatesResponse } from '@amin/contracts';
import { Box, Group, Text } from '@mantine/core';
import { DateInput, DatesProvider, type DatesProviderSettings } from '@mantine/dates';
import { useMediaQuery } from '@mantine/hooks';
import { IconCalendar } from '@tabler/icons-react';
import dayjs from 'dayjs';
import type { TFunction } from 'i18next';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { SEARCH_LOOK } from '../theme.js';
import { type DepartureDay, monthOf, shortPrice } from './departure-days.js';
import { bishkekDate, formDayText, parseFormDay } from './search-form-values.js';
import { priceText } from './search-text.js';

/*
 * The dates of departure of the search form (stage 10, part 74 — the owner, 2026-12-08: «когда в
 * поиске туров открываю календарь для выбора дат нужно там уже зеленым показывать даты вылета есть
 * или нет»): a field of a date that is typed (`18.12.2026`) or picked in Mantine's calendar — the
 * browser's own calendar cannot be coloured. Part 81 (the owner, 2026-12-09, Kompas's calendar
 * beside ours: «почему отличается от компаса? … сделай как у них»): a day with departures is
 * coloured by the seats of its flight for the party, as Kompas colours its own (part 75: green with
 * seats, yellow with few, light blue when not told, red with none), at once — the prices do not
 * hold it; the cheapest tour of a day (part 77) is told under the number when known and colours
 * nothing (departure-days.ts). Every day may be chosen: a supplier's data may lack a day. The month
 * the calendar is opened on is told to the form (`onMonth`): its prices are asked then.
 */

/** The calendar in Russian, the week from Monday. */
const CALENDAR: DatesProviderSettings = { locale: 'ru', firstDayOfWeek: 1, weekendDays: [0, 6] };

/**
 * A day of the calendar, px: the number and the price under it (Mantine's `sm` is 36). The window
 * of the calendar is 7 days of a pixel more each, its padding 16 a side and a border: 363 px.
 */
export const DEPARTURE_DAY_SIZE = 46;

/**
 * A phone (stage 10, part 79 — the owner's photo of 2026-12-09: on 390 the window of «по» wider
 * than the screen, the page moved aside): the days narrower and the padding of the window less —
 * 7 × 41 + 2 × 8 + 2 = 305 px, within a screen of 320 and Mantine's 5 px a side; the price of a
 * day («103 тыс. с», 37 px) still fits.
 */
export const DEPARTURE_NARROW = '(max-width: 419px)';
export const DEPARTURE_DAY_SIZE_NARROW = 40;
const DEPARTURE_NARROW_PADDING = 8;

/** What the query of the days with departures gives the line under the dates. */
interface DepartureDatesQuery {
  data: PanelDepartureDatesResponse | undefined;
  isPending: boolean;
  isError: boolean;
  /** The days of the party before, while those of a new one load (part 75). */
  isPlaceholderData?: boolean;
}

/** What the prices of the months asked tell the line (pricesNoteOf). */
interface DeparturePricesNote {
  loading: boolean;
  failed: boolean;
  silent: string[];
}

/**
 * The words of a day for its tip and a reader of the screen: its seats, then the price «от» and the
 * supplier when known (`есть места, туры от 1 551 USD, Kompas`); a tour of a day without the seats
 * told — `есть туры от …`.
 */
export function departureDayWords(
  day: DepartureDay,
  t: TFunction,
  names: ReadonlyMap<string, string>,
): string {
  const seats = day.seats === undefined ? null : t(`search.form.departureSeats.${day.seats}`);
  if (day.price === undefined) return seats ?? '';
  const price = t('search.form.departurePrice', {
    price: priceText(day.price.price, day.price.currency),
    supplier: names.get(day.price.supplier) ?? day.price.supplier,
  });
  return seats === null
    ? t('search.form.departureDayTours', { price })
    : t('search.form.departureDayPriced', { seats, price });
}

/** One field of a date of departure: `value` and `onChange` — `YYYY-MM-DD`, empty when none. */
export function DepartureDateInput({
  label,
  value,
  onChange,
  error,
  days,
  names,
  onMonth,
  align = 'start',
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  error: boolean;
  /** The days with departures or a tour (`YYYY-MM-DD`) and what each is. */
  days: ReadonlyMap<string, DepartureDay>;
  /** The names of the suppliers by their codes, for the tips of the days. */
  names: ReadonlyMap<string, string>;
  /** The calendar is open on a month (`YYYY-MM`): its prices are asked. */
  onMonth: (month: string) => void;
  /**
   * The edge of the field the window of the calendar keeps to (part 79): `end` — its right one,
   * for the second field of a pair, so the window opens over the form, not past the screen.
   */
  align?: 'start' | 'end';
}) {
  const { t } = useTranslation();
  const narrow = useMediaQuery(DEPARTURE_NARROW) === true;
  const daySize = narrow ? DEPARTURE_DAY_SIZE_NARROW : DEPARTURE_DAY_SIZE;
  // The month the calendar shows: that of the date, or this one.
  const [shown, setShown] = useState(() => monthOf(value === '' ? bishkekDate(0) : value));
  // Whether the calendar is open: a month shown while it is closed (another date) is not asked.
  const open = useRef(false);
  const opened = () => {
    open.current = true;
    onMonth(shown);
  };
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
        date={`${shown}-01`}
        onDateChange={(date) => {
          const month = monthOf(date);
          setShown(month);
          if (open.current) onMonth(month);
        }}
        onFocus={opened}
        onClick={opened}
        onBlur={() => {
          open.current = false;
        }}
        nextLabel={t('search.form.nextMonth')}
        previousLabel={t('search.form.previousMonth')}
        styles={{ day: { width: daySize, height: daySize } }}
        popoverProps={{
          position: align === 'end' ? 'bottom-end' : 'bottom-start',
          ...(narrow ? { styles: { dropdown: { paddingInline: DEPARTURE_NARROW_PADDING } } } : {}),
        }}
        renderDay={(date) => {
          const number = Number(date.slice(8, 10));
          const price = days.get(date)?.price;
          if (price === undefined) return number;
          return (
            <span
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                lineHeight: 1.15,
              }}
            >
              <span>{number}</span>
              <span
                data-day-price
                style={{
                  fontSize: 8,
                  fontWeight: 500,
                  letterSpacing: '-0.2px',
                  lineHeight: 1,
                  whiteSpace: 'nowrap',
                }}
              >
                {shortPrice(price.price, price.currency)}
              </span>
            </span>
          );
        }}
        getDayProps={(date) => {
          const day = days.get(date);
          if (day === undefined) return {};
          const words = departureDayWords(day, t, names);
          const said = {
            'aria-label': t('search.form.departureDay', {
              day: dayjs(date).locale('ru').format('D MMMM YYYY'),
              seats: words,
            }),
            title: words,
          };
          // A tour of a day without the seats told: its words and price, no colour.
          if (day.seats === undefined) return said;
          const look = SEARCH_LOOK.departureDay[day.seats];
          const shownLook = date === value ? look.chosen : look.free;
          return {
            ...said,
            'data-day': day.seats,
            style: {
              backgroundColor: shownLook.background,
              color: shownLook.color,
              fontWeight: 700,
            },
          };
        }}
      />
    </DatesProvider>
  );
}

/** What the line under the dates says; null — nothing (the city or the country not chosen). */
export function departureNoteOf(
  chosen: boolean,
  query: DepartureDatesQuery,
  prices: DeparturePricesNote,
  kinds: readonly DepartureSeats[],
): {
  kind: 'loading' | 'shown' | 'none' | 'failed';
  /** The seats the days have, the best first: the legend. */
  kinds: DepartureSeats[];
  /** The prices still load, or none were got. */
  prices: 'loading' | 'failed' | null;
  silent: string[];
} | null {
  if (!chosen) return null;
  const { data } = query;
  const current = data !== undefined && query.isPlaceholderData !== true;
  const silent = [
    ...new Set([
      ...(current ? data.suppliers.filter((one) => !one.ok).map((one) => one.name) : []),
      ...prices.silent,
    ]),
  ];
  if (kinds.length > 0) {
    return {
      kind: 'shown',
      kinds: [...kinds],
      prices: prices.loading ? 'loading' : prices.failed ? 'failed' : null,
      silent,
    };
  }
  // The colours are the seats alone (part 81): the line follows the days of departure.
  if (query.isPlaceholderData === true || (data === undefined && query.isPending)) {
    return { kind: 'loading', kinds: [], prices: null, silent: [] };
  }
  const failed =
    query.isError ||
    (data !== undefined && data.suppliers.length > 0 && !data.suppliers.some((one) => one.ok));
  if (failed) return { kind: 'failed', kinds: [], prices: null, silent: [] };
  return { kind: 'none', kinds: [], prices: null, silent };
}

/**
 * The line under the dates (stage 10, part 74): the days with departures load, are none, or were
 * not got — grey, never an error of the form; who did not answer, when another did. With days —
 * the legend of their seats (part 75): a square of the colour and the words of each, then whether
 * the prices still load or were not got (part 77) — small, the colours do not wait for them.
 */
export function DepartureDatesNote({
  chosen,
  query,
  prices,
  kinds,
}: {
  chosen: boolean;
  query: DepartureDatesQuery;
  prices: DeparturePricesNote;
  kinds: readonly DepartureSeats[];
}) {
  const { t } = useTranslation();
  const note = departureNoteOf(chosen, query, prices, kinds);
  if (note === null) return null;
  const names = note.silent.join(', ');
  if (note.kind === 'shown') {
    return (
      <Group
        gap="xs"
        mt={4}
        role="group"
        aria-label={t('search.form.departureLegend')}
        aria-live="polite"
        data-departure-note
      >
        {note.kinds.map((kind) => {
          const look = SEARCH_LOOK.departureDay[kind].free;
          return (
            <Group key={kind} gap={4} wrap="nowrap">
              <Box
                aria-hidden
                w={12}
                h={12}
                style={{
                  backgroundColor: look.background,
                  border: `1px solid ${look.color}`,
                  borderRadius: 3,
                }}
              />
              <Text size="xs" c="dimmed">
                {t(`search.form.departureSeats.${kind}`)}
              </Text>
            </Group>
          );
        })}
        {note.prices !== null && (
          <Text size="xs" c="dimmed">
            {t(
              note.prices === 'loading'
                ? 'search.form.departurePricesLoading'
                : 'search.form.departurePricesFailed',
            )}
          </Text>
        )}
        {note.silent.length > 0 && (
          <Text size="xs" c="dimmed">
            {t('search.form.departureDatesNotAnswered', { names })}
          </Text>
        )}
      </Group>
    );
  }
  const text = {
    loading: t('search.form.departureDatesLoading'),
    none: t('search.form.departureDatesNone'),
    failed: t('search.form.departureDatesFailed'),
  }[note.kind];
  return (
    <Text size="xs" c="dimmed" mt={4} aria-live="polite" data-departure-note>
      {note.silent.length === 0 ? text : t('search.form.departureDatesSilent', { text, names })}
    </Text>
  );
}
```

#### Правка `apps/admin/src/theme.ts`

Было:

```ts
  /**
   * A day of the calendar of the dates of the form (stage 10, part 74 — the owner: «если есть то
   * зеленым»; part 75: «там где нет мест но есть вылеты красить красным. а где мало мест желтым»;
   * part 77 — by the prices of the tours, as Tourvisor): a tour found — green, with few seats —
   * yellow; departures without a tour for the conditions — grey; no seats and no tour — red; the
   * prices of the month not known yet — a dashed frame. Filled, not the figures alone (the figures
   * of a weekend are red too); deeper when chosen.
   */
  departureDay: {
    priced: {
      free: {
        background: 'var(--mantine-color-green-light)',
        color: 'var(--mantine-color-green-light-color)',
        border: 'none',
      },
      chosen: {
        background: 'var(--mantine-color-green-filled)',
        color: 'var(--mantine-color-white)',
        border: 'none',
      },
    },
    few: {
      free: {
        background: 'var(--mantine-color-yellow-2)',
        color: 'var(--mantine-color-dark-7)',
        border: 'none',
      },
      chosen: {
        background: 'var(--mantine-color-yellow-5)',
        color: 'var(--mantine-color-black)',
        border: 'none',
      },
    },
    empty: {
      free: {
        background: 'var(--mantine-color-gray-1)',
        color: 'var(--mantine-color-gray-6)',
        border: 'none',
      },
      chosen: {
        background: 'var(--mantine-color-gray-6)',
        color: 'var(--mantine-color-white)',
        border: 'none',
      },
    },
    none: {
      free: {
        background: 'var(--mantine-color-red-light)',
        color: 'var(--mantine-color-red-light-color)',
        border: 'none',
      },
      chosen: {
        background: 'var(--mantine-color-red-filled)',
        color: 'var(--mantine-color-white)',
        border: 'none',
      },
    },
    // A day whose price a supplier did not check (stage 10, part 79): as one not known yet.
    unchecked: {
      free: {
        background: 'transparent',
        color: 'var(--mantine-color-gray-7)',
        border: '1px dashed var(--mantine-color-gray-5)',
      },
      chosen: {
        background: 'var(--mantine-color-gray-5)',
        color: 'var(--mantine-color-white)',
        border: 'none',
      },
    },
    pending: {
      free: {
        background: 'transparent',
        color: 'var(--mantine-color-gray-7)',
        border: '1px dashed var(--mantine-color-gray-5)',
      },
      chosen: {
        background: 'var(--mantine-color-gray-5)',
        color: 'var(--mantine-color-white)',
        border: 'none',
      },
    },
  },
```

Стало:

```ts
  /**
   * A day with departures in the calendar of the dates of the form, by the seats of its flight
   * (stage 10, part 74 — the owner: «если есть то зеленым»; part 75: «только дни с местами. там где
   * нет мест но есть вылеты красить красным. а где мало мест желтым»; part 81 — as Kompas colours
   * its calendar, the prices do not colour: «сделай как у них»): seats — green, few — yellow, the
   * seats not told — light blue, none — red. Filled, not the figures alone (the figures of a
   * weekend are red too); deeper when chosen.
   */
  departureDay: {
    seats: {
      free: {
        background: 'var(--mantine-color-green-light)',
        color: 'var(--mantine-color-green-light-color)',
      },
      chosen: {
        background: 'var(--mantine-color-green-filled)',
        color: 'var(--mantine-color-white)',
      },
    },
    few: {
      free: {
        background: 'var(--mantine-color-yellow-2)',
        color: 'var(--mantine-color-dark-7)',
      },
      chosen: {
        background: 'var(--mantine-color-yellow-5)',
        color: 'var(--mantine-color-black)',
      },
    },
    unknown: {
      free: {
        background: 'var(--mantine-color-blue-light)',
        color: 'var(--mantine-color-blue-light-color)',
      },
      chosen: {
        background: 'var(--mantine-color-blue-filled)',
        color: 'var(--mantine-color-white)',
      },
    },
    none: {
      free: {
        background: 'var(--mantine-color-red-light)',
        color: 'var(--mantine-color-red-light-color)',
      },
      chosen: {
        background: 'var(--mantine-color-red-filled)',
        color: 'var(--mantine-color-white)',
      },
    },
  },
```

#### Правка `apps/admin/src/i18n/ru.ts`

Было:

```ts
      // The calendar of the dates: the days by the prices of the tours and the seats of their
      // flights (stage 10, parts 74, 75 and 77).
      datePlaceholder: 'дд.мм.гггг',
      departureDay: '{{day}}, {{seats}}',
      departureKind: {
        priced: 'есть туры, под числом — цена от',
        few: 'мало мест',
        empty: 'вылеты есть, туров под условия нет',
        none: 'мест нет',
        unchecked: 'вылеты есть, цена не проверена',
        pending: 'вылеты есть, цена ещё не известна',
      },
      departureDaySeats: 'есть места, туры от {{price}}',
      departureDayTours: 'есть туры от {{price}}',
      departureDayFew: 'мало мест, туры от {{price}}',
      departurePrice: '{{price}}, {{supplier}}',
      departurePricesLoading: '· цены загружаются…',
      departurePricesFailed: '· цены не получены',
      // What each supplier read of a month, to an administrator (stage 10, part 79).
      departureCountsTitle: 'Цены дней у поставщиков:',
      departureCounts:
        '{{month}}, {{name}}: строк {{rows}}, не продаются {{dropped}}, доборов {{topUps}}, найдено добором {{toppedUp}}, не проверено {{unchecked}}',
      departureCountsSilent: '{{month}}, {{name}}: не ответил',
```

Стало:

```ts
      // The calendar of the dates: the days by the seats of their flights, as Kompas colours its
      // calendar, the price of a tour under the number when known (stage 10, parts 74, 75, 77, 81).
      datePlaceholder: 'дд.мм.гггг',
      departureDay: '{{day}}, {{seats}}',
      departureSeats: {
        seats: 'есть места',
        few: 'мало мест',
        unknown: 'есть вылеты, места неизвестны',
        none: 'мест нет',
      },
      departureDayPriced: '{{seats}}, туры от {{price}}',
      departureDayTours: 'есть туры от {{price}}',
      departurePrice: '{{price}}, {{supplier}}',
      departurePricesLoading: '· цены загружаются…',
      departurePricesFailed: '· цены не получены',
      // What each supplier read of a month by date, to an administrator (stage 10, parts 79, 81).
      departureCountsTitle: 'Цены дней у поставщиков:',
      departureCounts: '{{month}}, {{name}}: строк по датам {{rows}}, не продаются {{dropped}}',
      departureCountsSilent: '{{month}}, {{name}}: не ответил',
```

#### Правка `apps/admin/src/search/search-form.tsx`

Было:

```tsx
  // The days the last search found a tour on (stage 10, part 79), while the calendar asks what it
  // asked: «поиск нашёл тур на день D → день D подсвечен».
```

Стало:

```tsx
  // The days coloured by the seats of their flights at once, the prices under the numbers as they
  // come (stage 10, part 81: «сделай как у них»), those of the last search too (part 79), while the
  // calendar asks what it asked.
```

#### Правка `apps/admin/src/search/search-form.tsx`

Было:

```tsx
                    kinds={dayKindsOf(departureDays, months)}
```

Стало:

```tsx
                    kinds={dayKindsOf(departureDays)}
```

#### Правка `apps/admin/src/search/search-form.tsx`

Было:

```tsx
                              : t('search.form.departureCounts', {
                                  month,
                                  name: line.name,
                                  ...line.counts,
                                });
```

Стало:

```tsx
                              : t('search.form.departureCounts', {
                                  month,
                                  name: line.name,
                                  rows: line.counts.rows,
                                  dropped: line.counts.dropped,
                                });
```

Проверка задачи:

```bash
pnpm --filter @amin/admin typecheck
pnpm exec vitest run apps/admin/src/search apps/admin/src/pages/search-page.spec.tsx apps/admin/src/i18n
```

- [ ] **Step 4: Коммит**

```bash
git add apps/admin
git commit -m "feat(admin): stage 10, part 81 — the days of the calendar coloured by the seats of their flights as at Kompas, the price under the number when known"
```

### Task 3: Мок поиска для снимков — календарь как на снимке Kompas; снимки 1440 и 390

**Files:**
- Modify: `apps/admin/e2e/search-mock.ts`
- Create: `docs/superpowers/plans/2026-11-17-stage-10/81-shots/*.png`

Проверка ширины календаря на телефоне (`apps/admin/e2e/sign-in.e2e.ts`, оба поля на 390 и 360) не меняется и прогоняется в задаче 4 (`e2e-smoke.sh`): ячейки и окно те же, что в части 79.

- [ ] **Step 1: Мок**

#### Правка `apps/admin/e2e/search-mock.ts`

Было:

```ts
/**
 * The days with departures of the calendar (stage 10, part 74): from today on, four days of each
 * week for ten weeks — the date «по» of a fresh form (a week on) among them; each of the four kinds
 * of seats every week (part 75): seats, not told, few, none.
 */
function departureDates() {
  const now = new Date();
  const kinds: Record<number, string> = { 0: 'seats', 2: 'unknown', 3: 'few', 4: 'none' };
  const days: { date: string; seats: string }[] = [];
  for (let offset = 1; offset <= 70; offset += 1) {
    const seats = kinds[offset % 7];
    if (seats === undefined) continue;
    const date = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + offset),
    );
    days.push({ date: date.toISOString().slice(0, 10), seats });
  }
```

Стало:

```ts
/**
 * The days with departures of the calendar (stage 10, part 74): every day from tomorrow for ten
 * weeks — the date «по» of a fresh form (a week on) among them — with seats, few on two days of each
 * week (part 75), as Kompas's own calendar of Thailand from Almaty in December (part 81 — the
 * owner's photo of 2026-12-09: every day green or yellow).
 */
function departureDates() {
  const now = new Date();
  const days: { date: string; seats: string }[] = [];
  for (let offset = 1; offset <= 70; offset += 1) {
    const date = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + offset),
    );
    const seats = offset % 7 === 2 || offset % 7 === 5 ? 'few' : 'seats';
    days.push({ date: date.toISOString().slice(0, 10), seats });
  }
```

#### Правка `apps/admin/e2e/search-mock.ts`

Было:

```ts
/**
 * The prices of the days of a month (stage 10, part 77) over the days of departureDates: a tour on
 * the days with seats and with few, on every other day whose seats are not told, and on a day of
 * each week without a day of departure — in som; none on a day without seats; the other days with
 * departures without a tour (grey), every other of them not checked (part 79: dashed); what Kompas
 * read, as an administrator sees it.
 */
function departurePrices(month: string | null) {
  const now = new Date();
  const days: {
    date: string;
    price: number;
    currency: string;
    priceKgs: number | null;
    nights: number;
    supplier: string;
  }[] = [];
  const unchecked: string[] = [];
  for (let offset = 1; offset <= 70; offset += 1) {
    const date = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + offset),
    )
      .toISOString()
      .slice(0, 10);
    if (date.slice(0, 7) !== month) continue;
    const kind = offset % 7;
    // Not checked (part 79): by a range of a few days the supplier priced none of them.
    if ((kind === 2 && offset % 4 === 1) || (kind === 4 && offset % 2 === 0)) unchecked.push(date);
    if (kind === 0 || kind === 3 || (kind === 2 && offset % 2 === 0)) {
      days.push({
        date,
        price: 890 + ((offset * 37) % 700),
        currency: 'USD',
        priceKgs: null,
        nights: 7,
        supplier: offset % 3 === 0 ? 'crystalbay' : 'kompas',
      });
    } else if (kind === 5) {
      const price = 98_000 + offset * 250;
      days.push({ date, price, currency: 'KGS', priceKgs: price, nights: 9, supplier: 'kompas' });
    }
  }
  return {
    month,
    days,
    suppliers: [
      {
        supplier: 'kompas',
        name: 'Kompas',
        ok: true,
        counts: {
          rows: days.length + unchecked.length + 2,
          dropped: unchecked.length + 2,
          topUps: Math.min(6, unchecked.length + 2),
          toppedUp: 0,
          unchecked: unchecked.length,
        },
      },
      { supplier: 'crystalbay', name: 'Crystal Bay', ok: true },
    ],
    unchecked,
  };
}
```

Стало:

```ts
/**
 * The prices of the days of a month (stage 10, part 77) over the days of departureDates: as by date
 * at Kompas (part 81), not a price of every day — of every third day in dollars, of another day a
 * week in som; what Kompas read, as an administrator sees it (the counts of part 79 at 0, as the
 * server sends them one release more).
 */
function departurePrices(month: string | null) {
  const now = new Date();
  const days: {
    date: string;
    price: number;
    currency: string;
    priceKgs: number | null;
    nights: number;
    supplier: string;
  }[] = [];
  for (let offset = 1; offset <= 70; offset += 1) {
    const date = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + offset),
    )
      .toISOString()
      .slice(0, 10);
    if (date.slice(0, 7) !== month) continue;
    if (offset % 3 === 0) {
      days.push({
        date,
        price: 890 + ((offset * 37) % 700),
        currency: 'USD',
        priceKgs: null,
        nights: 7,
        supplier: offset % 2 === 0 ? 'crystalbay' : 'kompas',
      });
    } else if (offset % 7 === 6) {
      const price = 98_000 + offset * 250;
      days.push({ date, price, currency: 'KGS', priceKgs: price, nights: 9, supplier: 'kompas' });
    }
  }
  return {
    month,
    days,
    suppliers: [
      {
        supplier: 'kompas',
        name: 'Kompas',
        ok: true,
        counts: { rows: days.length + 1, dropped: 1, topUps: 0, toppedUp: 0, unchecked: 0 },
      },
      { supplier: 'crystalbay', name: 'Crystal Bay', ok: true },
    ],
  };
}
```

- [ ] **Step 2: Снимки**

Админка с моком (`pnpm --filter @amin/admin exec vite --port 5273 --strictPort` в фоне), затем:

```bash
SHOTS_DIR=docs/superpowers/plans/2026-11-17-stage-10 node apps/admin/e2e/shots.ts 81-shots search-calendar --mock --widths=1440,390
SHOTS_DIR=docs/superpowers/plans/2026-11-17-stage-10 node apps/admin/e2e/shots.ts 81-shots search-form --mock --widths=1440,390
```

Ожидается: `search-calendar-1440/390` (поле «по») и `search-calendar-from-1440/390` (поле «с») — дни закрашены зелёным и жёлтым, у каждого третьего цена под числом; `drop=0`, `x=0`; `search-form-1440/390` — легенда «есть места», «мало мест» и строка счётчиков администратора «строк по датам N, не продаются 1».

Проверка задачи:

```bash
pnpm --filter @amin/admin typecheck
pnpm exec prettier --check apps/admin/e2e/search-mock.ts
pnpm exec eslint apps/admin/e2e/search-mock.ts
```

- [ ] **Step 3: Коммит**

```bash
git add apps/admin/e2e docs/superpowers/plans/2026-11-17-stage-10/81-shots
git commit -m "test(admin): stage 10, part 81 — the mock calendar as Kompas's: every day green or yellow, a price on some; the shots"
```

### Task 4: Документы, проверки

**Files:**
- Modify: `docs/superpowers/plans/2026-11-17-stage-10/README.md` («Части», «Итоги частей», «Переносы»)
- Create: `docs/superpowers/plans/2026-11-17-stage-10/81-calendar-as-kompas.md`

- [ ] **Step 1: Документы**

#### Правка `docs/superpowers/plans/2026-11-17-stage-10/README.md`

Было:

```
`DEPARTURE_PRICES_STALE_MS`). Миграций нет | `claude/determined-mendel-z48lat` |
```

Стало:

```
`DEPARTURE_PRICES_STALE_MS`). Миграций нет | `claude/determined-mendel-z48lat` |
| 81 | `81-calendar-as-kompas.md` | Владелец 2026-12-09, два снимка: наш календарь (Таиланд из Алматы, 13–16.12, 4 ночи, 2 взрослых) — декабрь серый, кроме 15-го с ценой, счётчики «не продаются 0», а поиск 13–16.12 нашёл 91 отель; календарь Kompas — все дни с 9.12 по 10.01 зелёные или жёлтые: «почему отличается от компаса? у нас показывается нет а у компаса есть. сделай как у них». Причина: запрос цен по датам (`PARTITION_PRICE=128`) отдаёт строку не на каждую дату, серый «туров нет» по нему ложный; доборы части 79 идут только за непродаваемыми строками. Админка: цвет дня — места на рейсах (`departure-dates`, как в части 75: зелёный, жёлтый, светло-синий, красный), сразу по ответу дат; серого и пунктирных видов нет; цена «от» под числом — когда известна (цены по датам и результаты поиска тех же условий), подсказка «есть места, туры от 1 551 USD, Kompas»; легенда — статусы ответа и «цены загружаются…»; строка счётчиков администратора — «строк по датам N, не продаются M». Сервер: доборы убраны (`topUpRanges`, `toppedUp`, `DEPARTURE_PRICES_TOP_UPS`, `DEPARTURE_PRICES_TOP_UP_MS`, `unchecked`) — 1 запрос на месяц на поставщика (при 101 — 3); для открытых старых вкладок `counts.topUps/toppedUp/unchecked` — нули один выпуск. Миграций нет | `claude/determined-mendel-z48lat` |
```

#### Правка `docs/superpowers/plans/2026-11-17-stage-10/README.md`

Было:

```
- Админка: `DEPARTURE_PRICES_STALE_MS` = 30 минут (`staleTime` и `gcTime` `useDeparturePrices`); дни завершённого поиска дополняют календарь сразу, как в части 79.
- Проверено: см. «Выводы применения» плана.
```

Стало:

```
- Админка: `DEPARTURE_PRICES_STALE_MS` = 30 минут (`staleTime` и `gcTime` `useDeparturePrices`); дни завершённого поиска дополняют календарь сразу, как в части 79.
- Проверено: см. «Выводы применения» плана.

### Часть 81 — календарь дат как у Kompas: цвет по местам на рейсах, цена — дополнение

- Ветка `claude/determined-mendel-z48lat`, равна `main` `6c83f9f` перед началом; план `81-calendar-as-kompas.md` применён один раз, коммит на задачу. Миграций нет.
- Владелец 2026-12-09 (два снимка: наш серый декабрь Таиланда из Алматы с одной ценой при 91 отеле в поиске и календарь Kompas, где все дни зелёные или жёлтые): «почему отличается от компаса? у нас показывается нет а у компаса есть. сделай как у них».
- Причина: календарь Kompas — статусы мест на рейсах (`SearchTour_CHECKIN`), наш с части 77 красил по ценам по датам, а `PARTITION_PRICE=128` отдаёт строку не на каждую дату (комментарий `samo-prices.ts` поправлен); доборы части 79 этому не помогали.
- Админка (`departure-days.ts`, `departure-dates.tsx`, `theme.ts`, `ru.ts`): `DepartureDay` — `seats` и необязательная `price`; виды `priced`/`empty`/`pending`/`unchecked` убраны; легенда — `DEPARTURE_SEATS` ответа дат; «Даты вылетов не получены» — по датам, цены не держат ни цвет, ни строку.
- Сервер (`departure-prices.ts`): без доборов — один запрос по датам на месяц на поставщика, половины при 101, предел 2, очередь 20, кэш 30 минут; ответ без `unchecked`, `counts` — `rows`, `dropped` и три нуля для старых вкладок (поля необязательные в контракте).
- Тесты: `calendar-agrees-with-search.int-spec.ts` — «цена дня, когда она есть, равна самой дешёвой из найденного поиском; день без цены может иметь туры» (день 12); тесты доборов удалены.
- Проверено: см. «Выводы применения» плана; снимки — `81-shots/`.
```

#### Правка `docs/superpowers/plans/2026-11-17-stage-10/README.md`

Было:

```
запрет повтора (новое поле `SupplierCallOptions`; у `SearchTour_CHECKIN` повтор снят через `minTimeoutMs`) | Координатор после выкладки |
```

Стало:

```
запрет повтора (новое поле `SupplierCallOptions`; у `SearchTour_CHECKIN` повтор снят через `minTimeoutMs`) | Согласие «день подсвечен ⇔ поиск не пуст» отменено частью 81 (цвет — места, цена — дополнение); число запросов на месяц и время ответа — в проверке после выкладки части 81 |
```

#### Правка `docs/superpowers/plans/2026-11-17-stage-10/README.md`

Было:

```
Встретилось (владелец 2026-12-09, Китай из Алматы, декабрь): исправлено в части 79 — добор группировкой 32 |
```

Стало:

```
Встретилось (владелец 2026-12-09, Китай из Алматы, декабрь): исправлено в части 79 — добор группировкой 32; часть 81 — строки по датам приходят не на каждую дату, доборы убраны, цена больше не условие цвета |
```

#### Правка `docs/superpowers/plans/2026-11-17-stage-10/README.md`

Было:

```
не отказывает ли Kompas диапазону в 4 дня с группировкой 32 | Координатор после выкладки |
```

Стало:

```
не отказывает ли Kompas диапазону в 4 дня с группировкой 32 | Отменено частью 81: доборов нет, дни по местам на рейсах — проверка части 81 |
```

#### Правка `docs/superpowers/plans/2026-11-17-stage-10/README.md`

Было:

```
| По числам счётчиков после выкладки: поднять `DEPARTURE_PRICES_TOP_UPS` или спрашивать группировку 160 (отель и дата) диапазоном |
```

Стало:

```
| Закрыто частью 81: доборы убраны, цена — дополнение, не условие цвета |
```

#### Правка `docs/superpowers/plans/2026-11-17-stage-10/README.md`

Было:

```
| Проверить по счётчикам (`rows` против дней с вылетами) после выкладки |
```

Стало:

```
| Подтвердилось снимком владельца 2026-12-09 (Таиланд из Алматы: цена на 1 день из 23, «не продаются 0», поиск — 91 отель): часть 81 — цвет по местам, цена — дополнение |
```

#### Правка `docs/superpowers/plans/2026-11-17-stage-10/README.md`

Было:

```
| Часть 79 | Повтор рядом (hedge) для запросов календаря не отключён: если `ms` в журнале `the prices of the days of departure asked` больше 7000, запросы удваиваются | На решение владельца |
```

Стало:

```
| Часть 79 | Повтор рядом (hedge) для запросов календаря не отключён: если `ms` в журнале `the prices of the days of departure asked` больше 7000, запросы удваиваются | На решение владельца |
| Часть 81 | После выкладки, живой Kompas (и Crystal Bay), «Поиск туров», Таиланд из Алматы, 2 взрослых, ночей 4–4, декабрь: календарь как на снимке Kompas — дни с 9 декабря закрашены зелёным и жёлтым (жёлтые 15, 16, 19, 20, 22, 25, 27, 29, 30 — сверить с кабинетом Kompas), серых и пунктирных нет, у части дней цена под числом; цвета появляются до цен («· цены загружаются…»); строка счётчиков администратора — «строк по датам N, не продаются M»; в журнале на месяц на поставщика один `the prices of the days of departure asked` (при 101 — три) | Координатор после выкладки |
| Часть 81 | Закрашенный день не обещает результат поиска с ночами и фильтрами формы — владелец это уже видел в части 75 (Китай из Алматы: зелёные дни, поиск 8–10.12 пуст); у Kompas так же | Не мешает (решение владельца «сделай как у них») |
| Часть 81 | `counts.topUps`, `counts.toppedUp`, `counts.unchecked` ответа `departure-prices` шлются нулями один выпуск — для открытых вкладок админки до части 81 (их схема требует эти поля) | Убрать из контракта и сервера в следующей части календаря |
| Часть 81 | Старая вкладка (админка до части 81) до перезагрузки красит дни без цены серыми, как в частях 77–80 | Не мешает |
```

- [ ] **Step 2: Проверки**

```bash
pnpm test:unit
pnpm typecheck
pnpm lint
pnpm format:check
pnpm build
pnpm exec vitest run --project 'api (integration)' apps/api/test/departure-prices.int-spec.ts apps/api/test/calendar-agrees-with-search.int-spec.ts apps/api/test/departure-dates.int-spec.ts apps/api/test/search-api.int-spec.ts   # на временном PostgreSQL 16
bash scripts/e2e-smoke.sh   # на той же базе
```

Выводы — в «Выводах применения».

- [ ] **Step 3: Коммит**

```bash
git add docs
git commit -m "docs: stage 10, part 81 — the calendar as Kompas's: the colour of a day by the seats, the price an addition"
```

## Переносы

| Что | Куда |
| --- | --- |
| После выкладки: Таиланд из Алматы, декабрь — как на снимке Kompas (см. README, строка части 81) | Координатор после выкладки |
| Убрать `topUps`/`toppedUp`/`unchecked` из `PanelDeparturePriceCountsSchema` и `BEFORE_PART_81` сервера | Следующая часть календаря |

## Выводы применения

- Номер части: перед началом и в конце (`git ls-tree origin/main …/2026-11-17-stage-10`, `origin/main` `6c83f9f`) последний — 80, 81 свободен.
- Задача 1 применена один раз: `STEP=1` — модульные `Test Files  2 failed (2)`, `Tests  6 failed | 39 passed (45)` (контракт: `ZodError … "path": ["suppliers", 0, "counts", "topUps"] … expected number, received undefined`; `readDays`: `expected { days: [ { …(2) } ], rows: 4, …(2) } to deeply equal { days: [ ObjectContaining{…} ], …(2) }` — лишний `unsold`; ответы сервиса `expected { month: '2027-01', …(3) } to deeply equal { month: '2027-01', …(2) }` — лишний `unchecked`); интеграционные на временном PostgreSQL 16 — `Tests  2 failed | 8 passed (10)` (`expected { month: '2027-01', …(3) } to not have property "unchecked"`; `expected { Object (rows, dropped, ...) } to match object { dropped: 2, topUps: +0 }` — два добора). `STEP=3` → типы `contracts` и `api` без ошибок; `search-panel.spec.ts`, `departure-prices.spec.ts`, `departure-dates.spec.ts`, `suppliers/samo` — `Test Files  13 passed (13)`, `Tests  327 passed (327)`; интеграционные `departure-prices`, `calendar-agrees-with-search`, `departure-dates` — `Test Files  3 passed (3)`, `Tests  18 passed (18)`. Prettier перенёс одну строку в `calendar-agrees-with-search.int-spec.ts`, eslint (`no-unnecessary-type-assertion`) — `res.json() as Record<…>` → `res.json<Record<…>>()`; оба — в коде и в блоках плана. «План = дерево»: 9 файлов, 0 расхождений. Коммит `8f32b8d`.
- Задача 2 применена один раз: `STEP=1` — `Test Files  3 failed (3)`, `Tests  12 failed | 68 passed (80)` (`expected { kind: 'empty', seats: 'seats' } to deeply equal { seats: 'seats' }`; `expected [ { kind: 'pending', …(1) }, …(3) ]` — дни ждут цен; `dayKindsOf` — `TypeError: Cannot read properties of undefined (reading 'includes')` (нужны месяцы); `monthPricesOf` — лишний `partial`; строка под датами `expected 'loading' to be 'none'` (ждала цены) и `expected { kind: 'none' … } to deeply equal { kind: 'failed' … }`; страница — пять тестов календаря: легенда «есть туры, под числом — цена от», `data-day` `priced`/`empty`, строка счётчиков со словами доборов). `STEP=3` → `pnpm --filter @amin/admin typecheck` без ошибок; `apps/admin/src/search`, `search-page.spec.tsx`, `apps/admin/src/i18n` — `Test Files  9 passed (9)`, `Tests  130 passed (130)` (два прогона подряд). Prettier — по одной строке в `departure-days.spec.ts` и `search-page.spec.tsx`, внесены в план. «План = дерево»: 8 файлов, 0 расхождений. Коммит `0acf9c3`.
- Задача 3 применена один раз: типы админки, prettier и eslint мока — без замечаний. Снимки (мок `search-mock.ts`, `vite --port 5273`, Алматы → Вьетнам — страны мока): `1440 search-calendar x=0 y=1 drop=0`, `1440 search-calendar-from x=0 y=1 drop=0`, `390 search-calendar x=0 y=1 drop=0`, `390 search-calendar-from x=0 y=1 drop=0`, `1440 search-form`, `390 search-form` — `x=0 y=1 drop=0`. На снимках все дни с завтрашнего зелёные или жёлтые, у каждого третьего цена под числом, легенда «есть места», «мало мест», строка счётчиков «Цены дней у поставщиков: 12.2026, Kompas: строк по датам 10, не продаются 1». «План = дерево»: 1 файл, 0 расхождений. Коммит `78e61d7`.
- Задача 4: документы (`STEP=1`), проверки на всей ветке:
  - `pnpm test:unit` — `Test Files  445 passed (445)`, `Tests  4624 passed | 1 skipped (4625)`;
  - `pnpm typecheck`, `pnpm lint` — код 0; `pnpm format:check` (весь репозиторий) — «All matched files use Prettier code style!»;
  - `pnpm build` — код 0 (admin: `search-page` 103,19 kB, «check-no-eval: 71 chunks load without new Function()»);
  - интеграционные на PostgreSQL 16 во временной папке (`/tmp/pg81`, порт 55432, `uuidv7()` в `template1`, как в частях 65, 73–80; без `NODE_OPTIONS`/`NODE_EXTRA_CA_CERTS`/`SSL_CERT_FILE`/`NODE_PATH`): `departure-prices`, `calendar-agrees-with-search`, `departure-dates`, `search-api` — `Test Files  4 passed (4)`, `Tests  39 passed (39)`;
  - `bash scripts/e2e-smoke.sh` (та же база, собранный сервер): `migrate: "applied":113`, `admin served: 1`, `e2e exit: 0 4 passed` (в том числе ширина календаря на 390 и 360 у обоих полей), `web exit: 0`, `error lines: 0`. База остановлена и удалена.
- **Запросов к поставщику на месяц:** 1 по датам на поставщика (31 день — один диапазон); при отказе 101 — ещё 2 половины (3). Было (часть 79) до 7, с 101 — до 9 и больше.
- Полный `pnpm check` не запускался: интеграционные тесты в этой среде целиком падают на PostgreSQL 16 (часть 65); полный прогон — CI. Живых запросов к поставщикам нет; `playwright install` не запускался (Chrome предустановлен).
- `apply-step.mjs` в среде нет — применение `apply-plan.mjs` (тот же смысл, что в частях 65, 73–80; вне репозитория).

## Исправление итоговой проверки

Итоговая проверка (opus, 2026-12-09): замечаний к коду нет; одно замечание к тесту — в `apps/admin/src/pages/search-page.spec.tsx` проверка отсутствия видов дней частей 77/79 ничего не проверяла (таких `data-day` код больше не выставляет). Заменена координатором на «каждый закрашенный день закрашен по местам» (`DEPARTURE_SEATS`), импорт `DEPARTURE_SEATS` добавлен в файл теста (в блоке плана выше правка внесена только в тело теста). Поведение не менялось; `search-page.spec.tsx` — прошёл.
