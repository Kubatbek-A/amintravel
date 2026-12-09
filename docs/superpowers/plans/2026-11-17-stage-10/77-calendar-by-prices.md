# Этап 10, часть 77 — календарь дат вылета по ценам, как у Tourvisor

> Порядок — `docs/superpowers/PROCESS.md`, «Облегчённый порядок». Часть показывает менеджеру цены туров (календарь «Поиска туров») и ходит к поставщикам новым запросом цен — к какому виду относится (простая или «меняет цены»), решает координатор; заявки, миграции, доступ, секреты не меняются, поиск и его выдача — тоже.

**Источник.** Владелец 2026-12-08 после части 75, снимки: Китай из Алматы, декабрь 2026 — в календаре все дни с 8-го зелёные («есть места») или жёлтые («мало мест»), а поиск на 8–10 декабря, 2 взрослых (ночи по умолчанию 7–10) — «Ничего не найдено». Дословно: «Почему здесь все отмечается что есть. А по результатам нету. Как лучше проверять и от чего отталкиваться? Как сделано в tourvisor?? Зайди и проверь у них». Координатор предложил считать дни по ценам, как Tourvisor; владелец: «Хорошо делай все».

**Что увидено на Tourvisor** (координатор, живая форма поиска tourvisor.ru, Москва → Турция): календарь «Даты вылета» показывает под каждым числом минимальную цену тура на эту дату; дни без цены — серые; данные приходят запросом `getdates.php?country=&departure=&month=&year=&regular=&directflight=` → `{ days: [{ date, price, operator }] }` — по месяцу; есть переключатели «Только чартер» и «Прямой рейс»; ночи и состав в запросе не участвуют.

**Почему у нас по ценам.** Календарь частей 74–75 берёт `SearchTour_CHECKIN` — «на дату начинаются туры, на рейсе туда есть места»; поиск ищет пакет: ночи формы, места обратно и в отеле, без стоп-продажи (`FREIGHT`/`FILTER`). Отсюда зелёный день без результатов. Источник правды для «день подсвечен» — тот же запрос цен, что делает поиск, сгруппированный по датам (`byDate`, часть 9): день подсвечен, только если тур на него реально нашёлся; под числом — цена «от». В отличие от Tourvisor в запросе — ночи и состав формы: зелёный день должен давать результат в поиске с теми же условиями. Статус мест `SearchTour_CHECKIN` (часть 75) остаётся дополнением: жёлтый «мало мест», красный «мест нет», серый «вылеты есть, туров под условия нет».

**Откуда код.** Текст написан сразу с полным кодом по `main` `42c8226` (слиты части 72, 75 и исправление 75); код отдельно не собирался. Применён один раз к рабочей ветке `claude/determined-mendel-z48lat` (задана координатором; перед началом `git merge --ff-only origin/main` — «Already up to date», своих коммитов не было). `apply-step.mjs` в среде нет — применено скриптом того же смысла, что в частях 65, 73–75 (`apply-plan.mjs <план> <задача> .`, `STEP=<шаг>`; вне репозитория): блок «Файл» записывается целиком, правка «Было/Стало» заменяет ровно одно место «Было» (нет или больше одного — ошибка, ничего не пишется). Коммит на задачу; настоящие выводы — в «Выводах применения».

## Что выяснено (код `main` `42c8226`)

1. **Запрос по датам уже есть** (часть 9, пустой поиск бота): `SupplierSearchQuery.byDate` → SAMO `PARTITION_PRICE=128` — самая дешёвая цена каждой даты вылета (`samo-prices.ts`, `SAMO_DATES_GROUPING`). Тот же `searchOffers` адаптера, те же флаги `SAMO_PRICE_FLAGS` (`FREIGHT=1` — без туров, где на рейсах нет мест; `FILTER=1` — без отелей в стоп-продаже), тот же `CURRENCY` направления. Живая проверка Kompas 2026-11-19 (комментарий `SAMO_DATES_GROUPING`, `BY_DATE_MAX_DAYS` в `empty-look.ts`): окно 31 день принимается, 39 дней — ошибка 101 «Уменьшите интервал дат» (`narrow_range` в `samo-errors.ts`). Окна режет `windowChunks` (по 31 день).
2. **Поиск страницы** (`POST /api/search` → `SearchService.search` без `forAi`): поставщики — `SearchCatalog.match` по включённым (`suppliers.searchable()`), минус снятые галочкой (`panel.suppliers`); окна по 7 дней, первая страница каждого (100 отелей, `PARTITION_PRICE=32`); оставляет предложение, если `keepsOffer` — продаётся (`isSellable`: нет стоп-продажи, места в отеле не «нет», рейс туда и обратно не «нет»), звёзды и бюджет формы; «BB и лучше» (`mealFrom`) — `fitsMealFrom`. Отели турфирмы, «без питания», рейсы бота, изучение отелей — только у бота (`forAi`), страницу не касаются. Цена страницы — цена поставщика; обязательные доплаты приходят позже по каждому варианту (`/searches/:id/charges`), календарю их не получить одним запросом.
3. **Пересчёт в сомы** — `toOfferRecord` (`business.kgsRates`), порядок — `compareOffers` (по сомам, затем без курса — по валюте и цене). Тем же и сравниваются цены поставщиков в разных валютах.
4. **Календарь части 75**: `GET /api/search/departure-dates?departure&country&adults&children` → `{ dates, days: [{ date, seats }], suppliers }` за весь горизонт одним `SearchTour_CHECKIN`; админка — `useDepartureDates`, `DepartureDateInput` (Mantine `DateInput`, `getDayProps`), `DepartureDatesNote`. Mantine 9.7 `DateInput` даёт `date`/`onDateChange` (показанный месяц), `renderDay`, `nextLabel`/`previousLabel`, `styles.day`.

## Решения автора

1. **Новый маршрут рядом**: `GET /api/search/departure-prices?departure&country&month=YYYY-MM&adults&ages=5,8&nightsFrom&nightsTo` → `{ month, days: [{ date, price, currency, priceKgs, nights, supplier }], suppliers: [{ supplier, name, ok }] }`. `departure-dates` не меняется — старая вкладка браузера с кодом части 75 работает как прежде. По умолчанию (без параметров) — как свежая форма: 2 взрослых, без детей, 7–10 ночей.
2. **Те же цены, что у поиска**: `DeparturePrices` берёт поставщиков `SearchCatalog.match` по городу и стране (как `DepartureDates`), спрашивает `adapter.searchOffers({ …, byDate: true }, 1)` с составом (`ADULT`, `CHILD`, `AGES`) и ночами формы; строку оставляет по `keepsOffer` (как поиск, без звёзд и бюджета), сомы — `toOfferRecord`; на дату — самая дешёвая по `compareOffers`, у нескольких поставщиков — так же. Цена — без обязательных доплат, в календаре «от» (их нельзя получить дешёвым запросом на месяц).
3. **Куски месяца**: окно месяца с сегодняшнего дня (прошедшие не спрашиваются) до конца месяца, не дальше `SEARCH_MAX_DAYS_AHEAD`; режется `windowChunks` (`BY_DATE_MAX_DAYS` = 31) — **один запрос на месяц на поставщика**. Если поставщик всё же отказал «Уменьшите интервал» (101) — ещё два запроса половинами (до 16 дней; окно в 3 недели проходило — часть 9). Месяц прошлого — ни одного запроса.
4. **Кэш**: в памяти, ключ «поставщик:город:страна:взрослые:возрасты:ночи от:до:кусок»; срок — `search.cacheMinutes` (5 минут), а не `search.departureDatesMinutes` (60): цена старше кэша самого поиска могла бы разойтись с поиском. Общий ожидающий ответ; неудача не хранится; не больше 500 записей.
5. **Нагрузка**: свой предел `DEPARTURE_PRICES_CONCURRENCY` = 2 одновременных запроса цен на поставщика (отдельный от предела `CHECKIN`); счётчики и пределы поиска (`search.maxRequestsPerSearch`) не трогаются — это не поиск. Каждый запрос ограничен 30 с (`DEPARTURE_PRICES_MS`, сверх таймаута транспорта); ошибка или таймаут — `ok:false` у поставщика, другие дни ответа остаются. Каждый запрос пишет в журнал `the prices of the days of departure asked` (поставщик, кусок, строк, мс) — по журналу после выкладки видно, сколько запросов ушло и за сколько.
6. **Какие месяцы**: админка спрашивает текущий месяц по Бишкеку (и следующий, если до конца текущего меньше 10 дней) сразу после выбора города и страны; остальные — когда календарь открыт на них (фокус поля, перелистывание, введённая дата). Месяцы до текущего — не спрашиваются. Новый город или страна — список открытых месяцев начинается заново.
7. **Виды дня** (админка): `priced` — тур найден (зелёный, как «есть места» части 75; и когда статус мест не пришёл, «места неизвестны» или «мест нет, овербукинг» — тур с `FREIGHT=1` нашёлся); `few` — тур найден, мест мало (жёлтый); `empty` — `CHECKIN` говорит «вылеты есть», тура под условия нет (приглушённый серый, «вылеты есть, туров под условия нет»); `none` — статус «мест нет» и тура нет (красный части 75); `pending` — вылеты есть, цены месяца ещё грузятся или не получены (бледная рамка пунктиром). День без вылетов и без цены — обычный. Все дни выбираются. Под числом дня с ценой — мелко цена «от» (`1 250 $`, `98 тыс. с`: сомы, рубли, тенге — тысячами; прочие валюты — кодом); в `title`/`aria-label` — полностью: «есть места, туры от 1 250 USD, Kompas».
8. **Условия запроса из формы**: взрослые (как в части 75), возрасты детей — только выбранные (ребёнок без возраста не учитывается, пока возраст не выбран: тогда календарь не переспрашивает на каждый шаг), ночи формы (если поля не дают 1–30 и «от ≤ до» — 7–10). Смена условий — новый запрос через 400 мс тишины; пока он идёт, дни месяца — с пунктиром (цены прежних условий не показываются: это цены других ночей), под датами — «цены загружаются…». Месяцы, открытые календарём, держатся последние `OPENED_MONTHS_MAX` = 2 (плюс первые): иначе каждая смена условий шлёт запрос на каждый месяц, где побывали. Календарь не переспрашивает сам при возврате во вкладку (`refetchOnWindowFocus: false`) — каждый запрос тяжёлый.
9. **Ячейка**: 46 × 46 px (было 36 у Mantine `sm`), число и под ним цена 8 px (межбуквенный −0,2 px: «103 тыс. с» помещается); неделя — 7 × 46 = 322 px, календарь помещается и на 390.
10. **Строка под датами**: легенда по видам дней открытых месяцев; затем «· цены загружаются…», «· цены не получены» (все открытые месяцы без ответа), «· не ответил: …» (поставщики `CHECKIN` и цен); без дней — «Даты вылетов загружаются…», «…не показывают», «…не получены», как раньше.

## Расхождения календаря и поиска

Путь поиска страницы фильтрует сильнее, чем запрос календаря, в этом (в «Переносах»):

1. **Фильтры формы** не входят в запрос календаря: курорты, отели, питание (и «BB и лучше»), звёзды, бюджет. С ними календарь может подсветить день, где поиск по выбранным фильтрам пуст. Курорты, питание, звёзды — это параметры каталога поставщика (`TOWNS`, `MEALS`, `STARS`), не одна строка; бюджет — одна строка проверки, но тогда и параметр, и ключ кэша. Перенос.
2. **Галочки поставщиков** («Ещё параметры») календарь не учитывает — решение владельца части 75 («1. оставить»); поставщик дня назван в подсказке дня.
3. **Самая дешёвая строка дня не продаётся**: `byDate` отдаёт одну строку на дату; если она с местами в отеле «нет» или рейс всё же без мест (`FREIGHT=1` должен такие убирать), день остаётся без цены, хотя поиск может найти тур дороже — расхождение в безопасную сторону (серый день при непустом поиске). Закреплено тестом задачи 1 («leaves a day whose cheapest row cannot be sold without a price»).
4. **Цена без обязательных доплат** — «от»; страница показывает цену варианта с доплатами.
5. **Кэш**: цена календаря живёт `search.cacheMinutes`, как результат поиска; если поставщик за эти минуты продал последние места, оба покажут старое одинаково.

Тест согласованности (задача 2): на поддельном SAMO, который сам режет по датам, ночам, флагам и группирует строки по `PARTITION_PRICE`, для каждого дня месяца с 1 по 20-е — календарь дал цену ⇔ поиск страницы с теми же условиями на этот день нашёл хотя бы один вариант, и цена календаря — самая дешёвая из найденных.

## Global Constraints

1. После задачи — типы (`pnpm --filter @amin/contracts build`, `pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json`, `pnpm --filter @amin/admin typecheck`), eslint и prettier по изменённым файлам, тесты затронутых файлов. В конце (задача 4) — `pnpm test:unit`, `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm build`, интеграционные тесты затронутых файлов и `bash scripts/e2e-smoke.sh` на временном PostgreSQL 16. Полный `pnpm check` в этой среде падает на интеграционных тестах (PostgreSQL 16 вместо 18, часть 65) — не запускается.
2. Не трогаются: поиск и его счётчики, маршрут `departure-dates` и ночной календарь бота, цены вариантов, заявки, миграции. Живых запросов к поставщикам нет — только поддельный SAMO тестов.

Инструменты применения: `T=/tmp/claude-0/s/524875595464/scratchpad/tools`, `P=docs/superpowers/plans/2026-11-17-stage-10/77-calendar-by-prices.md`, рабочая папка — корень ветки; `STEP=<шаг> node $T/apply-plan.mjs $P <задача> .`.

---

### Task 1: Сервер — цены дней месяца по запросу поиска

**Files:**
- Modify: `packages/contracts/src/search-panel.ts`, `apps/api/src/search/departure-dates.ts` (`directionQuery` — экспорт), `apps/api/src/search/search-options.controller.ts`, `apps/api/src/search/search-core.module.ts`
- Create: `apps/api/src/search/departure-prices.ts`
- Tests: `packages/contracts/src/search-panel.spec.ts`, `apps/api/src/search/departure-prices.spec.ts` (новый), `apps/api/test/departure-prices.int-spec.ts` (новый)

- [ ] **Step 1: Тесты**

#### Правка `packages/contracts/src/search-panel.spec.ts`

Было:

```ts
  PanelDepartureDatesResponseSchema,
  PanelHotelListQuerySchema,
```

Стало:

```ts
  PanelDepartureDatesResponseSchema,
  PANEL_DEPARTURE_PRICES_DAYS_MAX,
  PanelDeparturePricesQuerySchema,
  PanelDeparturePricesResponseSchema,
  PanelHotelListQuerySchema,
```

#### Правка `packages/contracts/src/search-panel.spec.ts`

Было:

```ts
describe('PanelHotelListResponseSchema', () => {
```

Стало:

```ts
describe('the prices of the days of the calendar of the form (stage 10, part 77)', () => {
  const MONTH = { departure: 'Алматы', country: 'Китай', month: '2026-12' };

  it('takes the month and the conditions of the form — those of a fresh form when not said', () => {
    expect(PanelDeparturePricesQuerySchema.parse(MONTH)).toEqual({
      ...MONTH,
      adults: 2,
      ages: [],
      nightsFrom: 7,
      nightsTo: 10,
    });
    expect(
      PanelDeparturePricesQuerySchema.parse({
        ...MONTH,
        adults: '3',
        ages: '5,12',
        nightsFrom: '9',
        nightsTo: '9',
      }),
    ).toEqual({ ...MONTH, adults: 3, ages: [5, 12], nightsFrom: 9, nightsTo: 9 });
    expect(PanelDeparturePricesQuerySchema.parse({ ...MONTH, ages: '' }).ages).toEqual([]);
  });

  it.each([
    ['without the month', { month: undefined }],
    ['of a day for the month', { month: '2026-12-08' }],
    ['of the 13th month', { month: '2026-13' }],
    ['with no adult', { adults: '0' }],
    ['with a child of 18', { ages: '18' }],
    ['with four children', { ages: '1,2,3,4' }],
    ['with an age that is no number', { ages: '5,' }],
    ['with the nights reversed', { nightsFrom: '10', nightsTo: '7' }],
    ['of 31 nights', { nightsTo: '31' }],
  ])('refuses a request %s', (_name, change) => {
    expect(PanelDeparturePricesQuerySchema.safeParse({ ...MONTH, ...change }).success).toBe(false);
  });

  it('reads the cheapest tour of each day and whether each supplier answered', () => {
    const answer = {
      month: '2026-12',
      days: [
        {
          date: '2026-12-10',
          price: 1250.5,
          currency: 'USD',
          priceKgs: 109418.75,
          nights: 7,
          supplier: 'kompas',
        },
        {
          date: '2026-12-12',
          price: 98000,
          currency: 'KGS',
          priceKgs: null,
          nights: 10,
          supplier: 'crystalbay',
        },
      ],
      suppliers: [
        { supplier: 'kompas', name: 'Kompas', ok: true },
        { supplier: 'crystalbay', name: 'Crystal Bay', ok: false },
      ],
    };
    expect(PanelDeparturePricesResponseSchema.parse(answer)).toEqual(answer);
    expect(
      PanelDeparturePricesResponseSchema.safeParse({
        ...answer,
        days: Array.from({ length: PANEL_DEPARTURE_PRICES_DAYS_MAX + 1 }, () => answer.days[0]),
      }).success,
    ).toBe(false);
    expect(
      PanelDeparturePricesResponseSchema.safeParse({
        ...answer,
        days: [{ ...answer.days[0], price: -1 }],
      }).success,
    ).toBe(false);
  });
});

describe('PanelHotelListResponseSchema', () => {
```

#### Файл `apps/api/src/search/departure-prices.spec.ts`

```ts
import { SETTINGS, type SearchQuery } from '@amin/contracts';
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
  type DepartureAsk,
  DeparturePrices,
  halvesOf,
  lastDayOfMonth,
  mergeDayOffers,
  monthChunks,
  monthWindow,
} from './departure-prices.js';
import type { CatalogMatch, SupplierPlan } from './search-catalog.js';
import { addDays } from './search-plan.js';

/*
 * The prices of the days of a month for the calendar of the «Поиск туров» form (stage 10, part 77 —
 * the owner, 2026-12-08: «Почему здесь все отмечается что есть. А по результатам нету… Как сделано
 * в tourvisor??», then «Хорошо делай все»): the request of prices of the search by date (`byDate`)
 * for the party and the nights of the form, a request a month a supplier, the cheapest tour of each
 * day of all the suppliers.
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

/** The service over a catalog that matches the city and the country to `plans` (or answers so). */
function service(
  plans: SupplierPlan[] | CatalogMatch,
  minutes: number = SETTINGS['search.cacheMinutes'].default,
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
          key === 'search.cacheMinutes' ? minutes : key === 'business.kgsRates' ? RATES : undefined,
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
        { supplier: 'kompas', name: 'Kompas', ok: true },
        { supplier: 'crystalbay', name: 'Crystal Bay', ok: true },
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

  it('keeps a month of the same conditions `search.cacheMinutes`; other nights, party, month — asked again', async () => {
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
    vi.setSystemTime(new Date(NOW.getTime() + SETTINGS['search.cacheMinutes'].default * 60_000));
    await prices.of(...ALMATY_CHINA, '2027-01', FAMILY);
    expect(kompas.searchOffers).toHaveBeenCalledTimes(6);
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
      { supplier: 'kompas', name: 'Kompas', ok: false },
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
    expect(answer.suppliers).toEqual([{ supplier: 'kompas', name: 'Kompas', ok: true }]);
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
        { supplier: 'kompas', name: 'Kompas', ok: false },
        { supplier: 'crystalbay', name: 'Crystal Bay', ok: true },
      ],
    });
    // The supplier's own failure is in its error log already (SamoTransport).
    expect(warn).not.toHaveBeenCalled();

    const broken = supplier('kompas', 'Kompas', 1, new Error('a fault of ours'));
    const ours = service([plan(broken.searchable, '1', '6')]);
    expect((await ours.prices.of(...ALMATY_CHINA, '2027-01', FAMILY)).suppliers).toEqual([
      { supplier: 'kompas', name: 'Kompas', ok: false },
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
      suppliers: [{ supplier: 'kompas', name: 'Kompas', ok: true }],
    });
  });
});
```

#### Файл `apps/api/test/departure-prices.int-spec.ts`

```ts
import { ApiErrorSchema, PanelDeparturePricesResponseSchema } from '@amin/contracts';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { Db } from '../src/db/client.js';
import { DATABASE } from '../src/db/database.module.js';
import { suppliers } from '../src/db/schema.js';
import { lastDayOfMonth } from '../src/search/departure-prices.js';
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
 * The prices of the days of a month for the calendar of the «Поиск туров» form (stage 10, part 77):
 * `GET /api/search/departure-prices` over the small catalog of both suppliers
 * (support/search-catalog.ts — Kompas sells Turkey from Bishkek as `1` → `6`, Crystal Bay as `7` →
 * `60`) and a fake SAMO of each answering `SearchTour_PRICES` by date.
 */

const KOMPAS_TOKEN = 'fake-samo-token-departure-prices-kompas';
const CRYSTAL_TOKEN = 'fake-samo-token-departure-prices-crystal';
/** A month all ahead: its first day is at least two weeks from today. */
const MONTH = daysFromToday(45).slice(0, 7);
const day = (n: number) => `${MONTH}-${String(n).padStart(2, '0')}`;
const TURKEY = `?departure=${encodeURIComponent('Бишкек')}&country=${encodeURIComponent('Турция')}`;

/** A tour of a day as a supplier prices it. */
interface DayPrice {
  date: string;
  price: number;
  currency?: string;
  fields?: Record<string, unknown>;
}

/** SAMO's answer by date: a row a day of `days` within the range asked, cheapest first. */
const byDate =
  (hotelKey: string, hotel: string, days: readonly DayPrice[]) =>
  (params: Record<string, string>): FakeSamoReply => {
    const iso = (value = '') => `${value.slice(0, 4)}-${value.slice(4, 6)}-${value.slice(6, 8)}`;
    const from = iso(params['CHECKIN_BEG']);
    const to = iso(params['CHECKIN_END']);
    return pricesAnswer(
      params,
      days
        .filter((one) => one.date >= from && one.date <= to)
        .sort((one, other) => one.price - other.price)
        .map((one) => ({
          hotelKey,
          hotel,
          price: one.price,
          ...(one.currency === undefined ? {} : { currency: one.currency }),
          fields: {
            id: `0x${hotelKey}-${one.date}`,
            checkIn: one.date.replaceAll('-', ''),
            ...one.fields,
          },
        })),
    );
  };

describe('the prices of the days of the calendar (stage 10, part 77)', () => {
  let kompasFake: FakeSamoServer;
  let crystalFake: FakeSamoServer;
  let app: NestFastifyApplication;
  let db: Db;
  let ids: SearchSuppliers;
  let manager: SignedInManager;

  const get = (query: string, cookie: string | null = manager.cookie) =>
    app.inject({
      method: 'GET',
      url: `/api/search/departure-prices${query}`,
      headers: cookie === null ? {} : { cookie },
    });
  const priceRequests = (fake: FakeSamoServer) =>
    fake.requests.filter((request) => request.action === 'SearchTour_PRICES');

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
    const res = await get(`${TURKEY}&month=${MONTH}`, null);

    expect(res.statusCode).toBe(401);
  });

  it('is open to a manager and to an administrator: the cheapest of each day of both suppliers, a request a month each, then kept', async () => {
    kompasFake.reply(
      'SearchTour_PRICES',
      byDate('1002', 'Kompas Four', [
        { date: day(3), price: 700 },
        { date: day(10), price: 1000 },
        { date: day(12), price: 990 },
      ]),
    );
    crystalFake.reply(
      'SearchTour_PRICES',
      byDate('2001', 'Crystal Four', [
        { date: day(10), price: 950 },
        { date: day(12), price: 950 },
      ]),
    );
    const admin = await signIn(app, { role: 'admin' });
    const query = `${TURKEY}&month=${MONTH}&adults=2&ages=5&nightsFrom=7&nightsTo=9`;

    for (const who of [manager, admin]) {
      const res = await get(query, who.cookie);

      expect(res.statusCode, who.manager.role).toBe(200);
      const answer = PanelDeparturePricesResponseSchema.parse(res.json());
      expect(answer.month).toBe(MONTH);
      expect(
        answer.days.map(({ date, price, currency, supplier }) => [date, price, currency, supplier]),
      ).toEqual([
        [day(3), 700, 'USD', 'kompas'],
        [day(10), 950, 'USD', 'crystalbay'],
        [day(12), 950, 'USD', 'crystalbay'],
      ]);
      expect(answer.suppliers).toEqual([
        { supplier: 'kompas', name: 'Kompas', ok: true },
        { supplier: 'crystalbay', name: 'Crystal Bay', ok: true },
      ]);
    }
    // Each asked once — the second answer was kept — by its own ids, by date (128), the whole
    // month, the flags of the search, the party and the nights of the form.
    const asked = {
      CHECKIN_BEG: `${MONTH.replace('-', '')}01`,
      CHECKIN_END: lastDayOfMonth(MONTH).replaceAll('-', ''),
      NIGHTS_FROM: '7',
      NIGHTS_TILL: '9',
      ADULT: '2',
      CHILD: '1',
      AGES: '5',
      PARTITION_PRICE: '128',
      FREIGHT: '1',
      FILTER: '1',
    };
    expect(priceRequests(kompasFake).map((request) => request.params)).toEqual([
      expect.objectContaining({ TOWNFROMINC: '1', STATEINC: '6', ...asked }),
    ]);
    expect(priceRequests(crystalFake).map((request) => request.params)).toEqual([
      expect.objectContaining({ TOWNFROMINC: '7', STATEINC: '60', ...asked }),
    ]);
  });

  it('asks a month refused as too wide again in halves, and says a supplier that failed', async () => {
    kompasFake.reply('SearchTour_PRICES', (params) =>
      params['CHECKIN_BEG']?.endsWith('01') === true &&
      params['CHECKIN_END'] === lastDayOfMonth(MONTH).replaceAll('-', '')
        ? { samoError: 101, message: 'Уменьшите интервал дат' }
        : byDate('1002', 'Kompas Four', [
            { date: day(4), price: 640 },
            { date: day(20), price: 610 },
          ])(params),
    );
    crystalFake.reply('SearchTour_PRICES', { status: 500 });

    const res = await get(`${TURKEY}&month=${MONTH}&nightsFrom=8&nightsTo=8`);

    expect(res.statusCode).toBe(200);
    const answer = PanelDeparturePricesResponseSchema.parse(res.json());
    expect(answer.days.map((one) => [one.date, one.price])).toEqual([
      [day(4), 640],
      [day(20), 610],
    ]);
    expect(answer.suppliers).toEqual([
      { supplier: 'kompas', name: 'Kompas', ok: true },
      { supplier: 'crystalbay', name: 'Crystal Bay', ok: false },
    ]);
    expect(priceRequests(kompasFake).map((request) => request.params['CHECKIN_END'])).toEqual([
      lastDayOfMonth(MONTH).replaceAll('-', ''),
      `${MONTH.replace('-', '')}15`,
      lastDayOfMonth(MONTH).replaceAll('-', ''),
    ]);
  });

  it('asks nothing of a month that has passed', async () => {
    const past = daysFromToday(-40).slice(0, 7);

    const res = await get(`${TURKEY}&month=${past}`);

    expect(res.statusCode).toBe(200);
    expect(PanelDeparturePricesResponseSchema.parse(res.json())).toEqual({
      month: past,
      days: [],
      suppliers: [],
    });
    expect(priceRequests(kompasFake)).toHaveLength(0);
  });

  it.each([
    ['without the month', TURKEY],
    ['of a wrong month', `${TURKEY}&month=2027-13`],
    ['with the nights reversed', `${TURKEY}&month=${MONTH}&nightsFrom=10&nightsTo=7`],
    ['with a child of 18', `${TURKEY}&month=${MONTH}&ages=18`],
  ])('refuses a request %s', async (_name, query) => {
    const res = await get(query);

    expect(res.statusCode).toBe(400);
    expect(ApiErrorSchema.parse(res.json()).code).toBe('VALIDATION_FAILED');
  });
});
```

- [ ] **Step 2: Тесты падают**

```bash
pnpm exec vitest run --project 'contracts' packages/contracts/src/search-panel.spec.ts
pnpm exec vitest run --project 'api (unit)' apps/api/src/search/departure-prices.spec.ts
```

Ожидается: схем `PanelDeparturePrices…` нет, модуля `departure-prices.js` нет. Вывод — в «Выводах применения».

- [ ] **Step 3: Код**

#### Правка `packages/contracts/src/search-panel.ts`

Было:

```ts
  SEARCH_MAX_ADULTS,
  SEARCH_MAX_CHILDREN,
  SEARCH_MAX_RESORTS,
```

Стало:

```ts
  SEARCH_MAX_ADULTS,
  SEARCH_MAX_CHILD_AGE,
  SEARCH_MAX_CHILDREN,
  SEARCH_MAX_NIGHTS,
  SEARCH_MAX_RESORTS,
```

#### Правка `packages/contracts/src/search-panel.ts`

Было:

```ts
export type PanelDepartureDatesResponse = z.infer<typeof PanelDepartureDatesResponseSchema>;
```

Стало:

```ts
export type PanelDepartureDatesResponse = z.infer<typeof PanelDepartureDatesResponseSchema>;

/*
 * The prices of the days of a month for the calendar of the form (stage 10, part 77 — the owner,
 * 2026-12-08: «Почему здесь все отмечается что есть. А по результатам нету… Как сделано в
 * tourvisor??», then «Хорошо делай все»): the cheapest tour of each day for the conditions of the
 * form — the request of prices of the search, by date — as Tourvisor's calendar shows the lowest
 * price under each number.
 */

/** The nights the prices are asked for when a request does not say: those of a fresh form. */
export const DEPARTURE_PRICES_NIGHTS = { from: 7, to: 10 } as const;

/** The days of a month at most. */
export const PANEL_DEPARTURE_PRICES_DAYS_MAX = 31;

/** A month of the calendar, `YYYY-MM`. */
export const CalendarMonthSchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);

/** The ages of the children of the form in the address, `5,12`; empty or absent — none. */
const DepartureAgesSchema = z
  .string()
  .default('')
  .transform((text) => (text.trim() === '' ? [] : text.split(',')))
  .pipe(
    z
      .array(
        z
          .string()
          .trim()
          .regex(/^\d{1,2}$/)
          .transform(Number)
          .pipe(z.int().min(0).max(SEARCH_MAX_CHILD_AGE)),
      )
      .max(SEARCH_MAX_CHILDREN),
  );

/**
 * Query of `GET /api/search/departure-prices`: the city and the country as the form names them, the
 * month of the calendar, and what the price depends on — the adults, the ages of the children, the
 * nights «от – до» — within the bounds of the search form; not said — those of a fresh form.
 */
export const PanelDeparturePricesQuerySchema = z
  .object({
    departure: SearchNameSchema,
    country: SearchNameSchema,
    month: CalendarMonthSchema,
    adults: z.coerce.number().int().min(1).max(SEARCH_MAX_ADULTS).default(DEPARTURE_DATES_ADULTS),
    ages: DepartureAgesSchema,
    nightsFrom: z.coerce
      .number()
      .int()
      .min(1)
      .max(SEARCH_MAX_NIGHTS)
      .default(DEPARTURE_PRICES_NIGHTS.from),
    nightsTo: z.coerce
      .number()
      .int()
      .min(1)
      .max(SEARCH_MAX_NIGHTS)
      .default(DEPARTURE_PRICES_NIGHTS.to),
  })
  .refine((query) => query.nightsTo >= query.nightsFrom, {
    path: ['nightsTo'],
    message: 'The longest stay is shorter than the shortest',
  });
export type PanelDeparturePricesQuery = z.infer<typeof PanelDeparturePricesQuerySchema>;

/**
 * The cheapest tour of a day: the supplier's price in its currency, as the results of the search
 * give it, without the required extras (the calendar says «от»); in som by the rates of the
 * settings (null — no rate); its nights and the code of its supplier.
 */
export const PanelDeparturePriceSchema = z.object({
  date: z.iso.date(),
  price: z.number().nonnegative(),
  currency: z.string(),
  priceKgs: z.number().nonnegative().nullable(),
  nights: z.int().min(1),
  supplier: z.string(),
});
export type PanelDeparturePrice = z.infer<typeof PanelDeparturePriceSchema>;

/**
 * Response of `GET /api/search/departure-prices`: the days of the month with a tour at any
 * supplier, in order, the cheapest of each; the suppliers asked; none — nobody sells the direction
 * or the month has passed.
 */
export const PanelDeparturePricesResponseSchema = z.object({
  month: CalendarMonthSchema,
  days: z.array(PanelDeparturePriceSchema).max(PANEL_DEPARTURE_PRICES_DAYS_MAX),
  suppliers: z.array(PanelDepartureSupplierSchema).max(SEARCH_PANEL_SUPPLIERS_MAX),
});
export type PanelDeparturePricesResponse = z.infer<typeof PanelDeparturePricesResponseSchema>;
```

#### Правка `apps/api/src/search/departure-dates.ts`

Было:

```ts
/**
 * A request of the city and the country alone, for SearchCatalog.match: it reads the names, the
 * resorts, meals and stars of a request — none here; the dates, nights and party it does not read.
 */
function directionQuery(departure: string, country: string): SearchQuery {
```

Стало:

```ts
/**
 * A request of the city and the country alone, for SearchCatalog.match: it reads the names, the
 * resorts, meals and stars of a request — none here; the dates, nights and party it does not read.
 * The prices of the days (stage 10, part 77) match the suppliers so too.
 */
export function directionQuery(departure: string, country: string): SearchQuery {
```

#### Файл `apps/api/src/search/departure-prices.ts`

```ts
import {
  daysBetween,
  type KgsRates,
  type PanelDeparturePrice,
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
import type { SupplierOffer } from '../suppliers/travel-supplier.js';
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
 * «Хорошо делай все»). Tourvisor's calendar shows the lowest price of a tour under each number, a
 * day without one grey. Ours asks what the search asks — the same adapters and flags (`FREIGHT`,
 * `FILTER`: SAMO_PRICE_FLAGS), the suppliers of SearchCatalog.match, the party and the nights of the
 * form — by date (`byDate`, SAMO `PARTITION_PRICE=128`, stage 10, part 9): the cheapest tour of
 * each day that the search would keep (keepsOffer), so a day is lit only when the search of the
 * same conditions finds it. A month is asked in ranges of BY_DATE_MAX_DAYS (Kompas takes 31 days,
 * refuses 39 with error 101) — a request a month a supplier; a range refused all the same is asked
 * again in two halves. The days that have passed are not asked. Not a request of a search: its
 * counters and limits (`search.maxRequestsPerSearch`) do not count it; DEPARTURE_PRICES_CONCURRENCY
 * at a time per supplier, so the searches of the managers and of the bot keep the other slots. The
 * price is the supplier's, without the required extras the page adds to an offer (they are asked
 * per offer): «от».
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
 * stars nor a budget: the calendar has none), cheapest by compareOffers (in som), in order. A
 * supplier answers a row a day by date: when that row is not sold, the day has no price.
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
  return [...best]
    .sort(([one], [other]) => (one < other ? -1 : 1))
    .map(([date, record]) => ({ date, record }));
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

@Injectable()
export class DeparturePrices {
  /**
   * The cheapest offer of each day of a range of a supplier for the conditions
   * (`<supplier id>:<city id>:<country id>:<adults>:<ages>:<nights from>:<nights to>:<from>:<to>`),
   * when asked.
   */
  readonly #cache = new Map<string, { at: number; days: Promise<DayOffer[]> }>();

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
   * of the form) for `ask`, of every supplier switched on that sells the direction, and whether
   * each answered; a failure of one never fails the answer. Nobody sells it, or the month has
   * passed — no day, no supplier, nothing asked.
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
      settingOf(this.settings, 'search.cacheMinutes'),
      settingOf(this.settings, 'business.kgsRates'),
    ]);
    const chunks = monthChunks(window);
    const answers = await Promise.all(
      match.plans
        .filter((plan) => plan.skipReason === undefined)
        .map(async (plan) => ({
          plan,
          found: await Promise.all(
            chunks.map((chunk) => this.#read(plan, ask, chunk, minutes, rates)),
          ),
        })),
    );
    return {
      month,
      days: mergeDayOffers(
        answers.map(({ plan, found }) => ({
          supplier: plan.supplier.code,
          days: found.flatMap((days) => days ?? []),
        })),
      ),
      suppliers: answers.map(({ plan, found }) => ({
        supplier: plan.supplier.code,
        name: plan.supplier.name,
        ok: found.every((days) => days !== undefined),
      })),
    };
  }

  /** The days of a range of one supplier (#cached); undefined — it failed. */
  async #read(
    plan: SupplierPlan,
    ask: DepartureAsk,
    range: DateWindow,
    minutes: number,
    rates: KgsRates,
  ): Promise<DayOffer[] | undefined> {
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
   * The days of a range of a supplier for the conditions, kept `minutes` from when they were asked
   * (0 — asked each time): a second request meanwhile waits for the same answer; a failed one is
   * not kept.
   */
  #cached(
    plan: SupplierPlan,
    ask: DepartureAsk,
    range: DateWindow,
    minutes: number,
    rates: KgsRates,
  ): Promise<DayOffer[]> {
    const read = async (): Promise<DayOffer[]> =>
      cheapestOfDays(await this.#offers(plan, ask, range), plan.supplier.id, ask, rates, range);
    if (minutes <= 0) return read();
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
    if (kept !== undefined && now - kept.at < minutes * 60_000) return kept.days;
    const days = read();
    this.#cache.delete(key);
    this.#cache.set(key, { at: now, days });
    for (const [oldest] of this.#cache) {
      if (this.#cache.size <= DEPARTURE_PRICES_CACHE_ENTRIES) break;
      this.#cache.delete(oldest);
    }
    days.catch(() => {
      if (this.#cache.get(key)?.days === days) this.#cache.delete(key);
    });
    return days;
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
   * supplier gets and how long they take.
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

#### Правка `apps/api/src/search/search-options.controller.ts`

Было:

```ts
  type PanelDepartureDatesResponse,
  type PanelHotelListQuery,
```

Стало:

```ts
  type PanelDepartureDatesResponse,
  type PanelDeparturePricesQuery,
  PanelDeparturePricesQuerySchema,
  type PanelDeparturePricesResponse,
  type PanelHotelListQuery,
```

#### Правка `apps/api/src/search/search-options.controller.ts`

Было:

```ts
import { DepartureDates } from './departure-dates.js';
```

Стало:

```ts
import { DepartureDates } from './departure-dates.js';
import { DeparturePrices } from './departure-prices.js';
```

#### Правка `apps/api/src/search/search-options.controller.ts`

Было:

```ts
    private readonly dates: DepartureDates,
  ) {}
```

Стало:

```ts
    private readonly dates: DepartureDates,
    private readonly prices: DeparturePrices,
  ) {}
```

#### Правка `apps/api/src/search/search-options.controller.ts`

Было:

```ts
  /**
   * The currencies the budget of the form is applied in now (stage 4, part 7): a budget in another
```

Стало:

```ts
  /**
   * `?departure=…&country=…&month=YYYY-MM&adults=…&ages=5,12&nightsFrom=…&nightsTo=…`: the
   * cheapest tour of each day of the month for the conditions of the form, for the calendar (stage
   * 10, part 77), of every supplier that sells the direction — a request a month a supplier, then
   * kept `search.cacheMinutes`.
   */
  @Get('departure-prices')
  departurePrices(
    @Query(new ZodValidationPipe(PanelDeparturePricesQuerySchema)) query: PanelDeparturePricesQuery,
  ): Promise<PanelDeparturePricesResponse> {
    return this.prices.of(query.departure, query.country, query.month, {
      adults: query.adults,
      childrenAges: query.ages,
      nights: { from: query.nightsFrom, to: query.nightsTo },
    });
  }

  /**
   * The currencies the budget of the form is applied in now (stage 4, part 7): a budget in another
```

#### Правка `apps/api/src/search/search-core.module.ts`

Было:

```ts
import { DepartureDates } from './departure-dates.js';
```

Стало:

```ts
import { DepartureDates } from './departure-dates.js';
import { DeparturePrices } from './departure-prices.js';
```

#### Правка `apps/api/src/search/search-core.module.ts`

Было:

```ts
    // The days with departures of the calendar of the «Поиск туров» form (stage 10, part 74).
    DepartureDates,
```

Стало:

```ts
    // The days with departures of the calendar of the «Поиск туров» form (stage 10, part 74).
    DepartureDates,
    // The prices of the days of the calendar (stage 10, part 77).
    DeparturePrices,
```

#### Правка `apps/api/src/search/search-core.module.ts`

Было:

```ts
    PriorityHotels,
    DepartureDates,
  ],
```

Стало:

```ts
    PriorityHotels,
    DepartureDates,
    DeparturePrices,
  ],
```

- [ ] **Step 4: Тесты проходят, коммит**

```bash
pnpm --filter @amin/contracts build
pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json
pnpm exec vitest run --project 'contracts' packages/contracts/src/search-panel.spec.ts
pnpm exec vitest run --project 'api (unit)' apps/api/src/search/departure-prices.spec.ts apps/api/src/search/departure-dates.spec.ts apps/api/src/search/empty-look.spec.ts
pnpm exec vitest run --project 'api (integration)' apps/api/test/departure-prices.int-spec.ts   # на временном PostgreSQL 16
pnpm exec eslint <изменённые файлы> && pnpm exec prettier --check <изменённые файлы>
git add packages/contracts apps/api
git commit -m "feat(search): stage 10, part 77 — the prices of the days of a month for the calendar, by the request of the search"
```

Выводы — в «Выводах применения».

### Task 2: Согласованность календаря и поиска страницы

**Files:**
- Tests: `apps/api/test/calendar-agrees-with-search.int-spec.ts` (новый)

Код не меняется: тест проверяет, что задача 1 и поиск страницы (`POST /api/search`) согласны на поставщике, который ведёт себя как SAMO — режет строки по датам, ночам, флагам `FREIGHT`/`FILTER` и группирует их по `PARTITION_PRICE` (128 — дата, 32 — отель, 160 — отель и дата). Если тест упадёт — расхождение в коде задачи 1 исправляется в этой же задаче (тест → код).

- [ ] **Step 1: Тест**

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
 * The calendar of the dates and the search of the page agree (stage 10, part 77 — the owner,
 * 2026-12-08: «Почему здесь все отмечается что есть. А по результатам нету»): for the conditions
 * of the form, a day has a price in the calendar (`GET /api/search/departure-prices`) when, and only
 * when, the search of the page (`POST /api/search`) of that day finds a tour — and the price is the
 * cheapest it finds. Each supplier is a fake SAMO over its own tours that answers as SAMO does: the
 * days and nights asked, no flight without seats (`FREIGHT=1`), no hotel in stop-sale (`FILTER=1`),
 * the cheapest row of each group of `PARTITION_PRICE` (128 a date, 32 a hotel, 160 a hotel and a
 * date), a price for the party.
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

describe('the calendar of the dates and the search of the page agree (stage 10, part 77)', () => {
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

  it('lights a day when, and only when, the search of the day finds a tour, at its cheapest price', async () => {
    const calendar = await app.inject({
      method: 'GET',
      url: `/api/search/departure-prices?departure=${encodeURIComponent('Бишкек')}&country=${encodeURIComponent('Турция')}&month=${MONTH}&adults=2&ages=5&nightsFrom=7&nightsTo=10`,
      headers: { cookie: manager.cookie },
    });
    expect(calendar.statusCode).toBe(200);
    const prices = new Map(
      PanelDeparturePricesResponseSchema.parse(calendar.json()).days.map((one) => [one.date, one]),
    );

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

    // The days of a tour: 2nd, 9th (the dearer, the cheaper stopped), 11th (Crystal Bay), 14th
    // (9 nights), 16th (the cheaper of both suppliers); none on the 4th (12 nights), the 6th
    // (stopped), the 8th (no seats back), the 18th (stopped) or any other.
    expect([...found.keys()]).toEqual([day(2), day(9), day(11), day(14), day(16)]);
    expect(
      DAYS.filter((date) => prices.has(date)),
      'the days of the calendar',
    ).toEqual([...found.keys()]);
    for (const [date, cheapest] of found) {
      expect(prices.get(date)?.price, date).toBe(cheapest);
    }
    expect(prices.get(day(11))?.supplier).toBe('crystalbay');
    expect(prices.get(day(16))).toMatchObject({ supplier: 'crystalbay', price: 1475 });
  });
});
```

- [ ] **Step 2: Тест проходит (на временной базе), коммит**

```bash
pnpm exec vitest run --project 'api (integration)' apps/api/test/calendar-agrees-with-search.int-spec.ts   # на временном PostgreSQL 16 (задача 4)
pnpm exec eslint apps/api/test/calendar-agrees-with-search.int-spec.ts && pnpm exec prettier --check apps/api/test/calendar-agrees-with-search.int-spec.ts
pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json
git add apps/api/test/calendar-agrees-with-search.int-spec.ts
git commit -m "test(search): stage 10, part 77 — the calendar of the dates agrees with the search of the page"
```

Выводы — в «Выводах применения».

### Task 3: Админка — дни по ценам, цена под числом, месяцы по мере открытия

**Files:**
- Create: `apps/admin/src/search/departure-days.ts`
- Rewrite: `apps/admin/src/search/departure-dates.tsx`
- Modify: `apps/admin/src/api/search.ts`, `apps/admin/src/search/use-search.ts`, `apps/admin/src/search/search-form-values.ts`, `apps/admin/src/search/search-form.tsx`, `apps/admin/src/theme.ts`, `apps/admin/src/i18n/ru.ts`, `apps/admin/e2e/search-mock.ts`, `apps/admin/e2e/shots.ts` (комментарий)
- Tests: `apps/admin/src/search/departure-days.spec.ts` (новый), `apps/admin/src/search/departure-dates.spec.ts` (заново), `apps/admin/src/search/search-form-values.spec.ts`, `apps/admin/src/pages/search-page.spec.tsx`

- [ ] **Step 1: Тесты**

#### Файл `apps/admin/src/search/departure-days.spec.ts`

```ts
import type { PanelDeparturePrice, PanelDeparturePricesResponse } from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import { formatDecimal } from '../format.js';
import {
  calendarDaysOf,
  dayKindsOf,
  firstMonths,
  type MonthPrices,
  monthPricesOf,
  monthsToAsk,
  nextMonth,
  pricesNoteOf,
  shortPrice,
} from './departure-days.js';

/*
 * The days of the calendar of the dates by the prices of the tours (stage 10, part 77 — the owner,
 * 2026-12-08: «Почему здесь все отмечается что есть. А по результатам нету… Как сделано в
 * tourvisor??», then «Хорошо делай все»), with the seats of their flights (part 75).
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

describe('the kinds of the days', () => {
  const shown = (days: PanelDeparturePrice[]): MonthPrices => ({ state: 'shown', days });

  it('lights a day with a tour — green, few seats yellow — and greys one with departures but no tour', () => {
    const days = calendarDaysOf(
      [
        { date: '2026-12-10', seats: 'seats' },
        { date: '2026-12-11', seats: 'few' },
        { date: '2026-12-12', seats: 'unknown' },
        { date: '2026-12-13', seats: 'none' },
        { date: '2026-12-14', seats: 'seats' },
        { date: '2026-12-15', seats: 'none' },
      ],
      new Map([
        [
          '2026-12',
          shown([
            price('2026-12-10', 1250),
            price('2026-12-11', 980),
            price('2026-12-12', 1100),
            price('2026-12-13', 1300),
            // No departure told: a tour all the same.
            price('2026-12-20', 870),
          ]),
        ],
      ]),
    );

    expect(Object.fromEntries([...days].map(([date, day]) => [date, day.kind]))).toEqual({
      '2026-12-10': 'priced',
      '2026-12-11': 'few',
      '2026-12-12': 'priced',
      // A tour found with seats on its flights: lit, whatever the seats of the day said.
      '2026-12-13': 'priced',
      '2026-12-14': 'empty',
      '2026-12-15': 'none',
      '2026-12-20': 'priced',
    });
    expect(days.get('2026-12-10')).toEqual({
      kind: 'priced',
      seats: 'seats',
      price: price('2026-12-10', 1250),
    });
    expect(days.get('2026-12-20')).toEqual({ kind: 'priced', price: price('2026-12-20', 870) });
  });

  it('keeps a day with departures pending while the prices of its month load, are not got, or are not asked', () => {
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

    expect([...days.values()].map((day) => day.kind)).toEqual([
      'pending',
      'pending',
      'pending',
      'none',
    ]);
  });

  it('names in the legend the kinds of the days of the months asked, in order', () => {
    const days = calendarDaysOf(
      [
        { date: '2026-12-13', seats: 'none' },
        { date: '2026-12-14', seats: 'seats' },
        { date: '2027-03-14', seats: 'few' },
      ],
      new Map([['2026-12', shown([price('2026-12-10', 1250)])]]),
    );

    expect(dayKindsOf(days, ['2026-12'])).toEqual(['priced', 'empty', 'none']);
    expect(dayKindsOf(days, ['2026-12', '2027-03'])).toEqual([
      'priced',
      'empty',
      'none',
      'pending',
    ]);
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
    // Nobody sells the direction: answered, no day.
    expect(monthPricesOf(query({ month: '2026-12', days: [], suppliers: [] })).state).toBe('shown');
    expect(monthPricesOf(query(undefined)).state).toBe('loading');
    expect(monthPricesOf(query(undefined, { isError: true })).state).toBe('failed');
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
```

#### Файл `apps/admin/src/search/departure-dates.spec.ts`

```ts
import type { PanelDepartureDatesResponse, PanelDepartureDay } from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import { departureNoteOf } from './departure-dates.js';

/*
 * The line under the dates of the form (stage 10, part 74; part 75 — the legend of the days; part
 * 77 — the kinds of the days by the prices of the tours, the prices loading or not got).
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
  it('names the kinds of the days, then the prices loading or not got, then who did not answer', () => {
    expect(
      departureNoteOf(
        true,
        query(answer([{ date: '2027-01-12', seats: 'none' }], [true, false])),
        { loading: true, failed: false, silent: ['Kompas'] },
        ['priced', 'none', 'pending'],
      ),
    ).toEqual({
      kind: 'shown',
      kinds: ['priced', 'none', 'pending'],
      prices: 'loading',
      silent: ['Crystal Bay', 'Kompas'],
    });
    expect(
      departureNoteOf(true, query(answer([])), { ...PRICES, failed: true }, ['pending']),
    ).toEqual({ kind: 'shown', kinds: ['pending'], prices: 'failed', silent: [] });
    expect(departureNoteOf(true, query(answer([])), PRICES, ['priced'])).toEqual({
      kind: 'shown',
      kinds: ['priced'],
      prices: null,
      silent: [],
    });
  });

  it('says the days load while nothing is there yet', () => {
    expect(departureNoteOf(true, query(undefined, { isPending: true }), PRICES, [])).toEqual({
      kind: 'loading',
      kinds: [],
      prices: null,
      silent: [],
    });
    expect(departureNoteOf(true, query(answer([])), { ...PRICES, loading: true }, [])?.kind).toBe(
      'loading',
    );
  });

  it('says there are none, that none were got, or nothing without the city and the country', () => {
    expect(departureNoteOf(true, query(answer([])), PRICES, [])).toEqual({
      kind: 'none',
      kinds: [],
      prices: null,
      silent: [],
    });
    expect(
      departureNoteOf(true, query(answer([], [false, false])), { ...PRICES, failed: true }, []),
    ).toEqual({ kind: 'failed', kinds: [], prices: null, silent: [] });
    expect(
      departureNoteOf(true, query(undefined, { isError: true }), { ...PRICES, failed: true }, []),
    ).toEqual({ kind: 'failed', kinds: [], prices: null, silent: [] });
    // The days of departure not got, the prices answered without a tour: none, and who is silent.
    expect(departureNoteOf(true, query(answer([], [false])), PRICES, [])).toEqual({
      kind: 'none',
      kinds: [],
      prices: null,
      silent: ['Kompas'],
    });
    expect(departureNoteOf(false, query(undefined, { isPending: true }), PRICES, [])).toBeNull();
  });
});
```

#### Правка `apps/admin/src/search/search-form-values.spec.ts`

Было:

```ts
  bishkekDate,
  departurePartyOf,
```

Стало:

```ts
  bishkekDate,
  departureAskOf,
  departurePartyOf,
```

#### Правка `apps/admin/src/search/search-form-values.spec.ts`

Было:

```ts
describe('toSearchQuery', () => {
```

Стало:

```ts
describe('the conditions of the prices of the calendar (stage 10, part 77)', () => {
  const FORM = { adults: '2', childrenAges: [], nightsFrom: '7', nightsTo: '10' };

  it('are the adults, the ages chosen and the nights of the form', () => {
    expect(departureAskOf(FORM)).toEqual({ adults: 2, ages: [], nightsFrom: 7, nightsTo: 10 });
    expect(
      departureAskOf({ adults: '3', childrenAges: ['5', '12'], nightsFrom: '9', nightsTo: '12' }),
    ).toEqual({ adults: 3, ages: [5, 12], nightsFrom: 9, nightsTo: 12 });
  });

  it('count a child once its age is chosen, and take 7 to 10 nights while the fields hold none the search takes', () => {
    expect(departureAskOf({ ...FORM, childrenAges: ['', '6'] }).ages).toEqual([6]);
    expect(departureAskOf({ ...FORM, childrenAges: ['18'] }).ages).toEqual([]);
    for (const nights of [
      { nightsFrom: '', nightsTo: '10' },
      { nightsFrom: '10', nightsTo: '7' },
      { nightsFrom: '0', nightsTo: '7' },
      { nightsFrom: '7', nightsTo: '31' },
      { nightsFrom: 'семь', nightsTo: '10' },
    ]) {
      expect(departureAskOf({ ...FORM, ...nights }), JSON.stringify(nights)).toMatchObject({
        nightsFrom: 7,
        nightsTo: 10,
      });
    }
    expect(departureAskOf({ ...FORM, adults: '' }).adults).toBe(2);
  });
});

describe('toSearchQuery', () => {
```

#### Правка `apps/admin/src/pages/search-page.spec.tsx`

Было:

```ts
import { bishkekDate, formDayText } from '../search/search-form-values.js';
```

Стало:

```ts
import { OPENED_MONTHS_MAX, firstMonths, nextMonth, shortPrice } from '../search/departure-days.js';
import { bishkekDate, formDayText } from '../search/search-form-values.js';
import { priceText } from '../search/search-text.js';
```

#### Правка `apps/admin/src/pages/search-page.spec.tsx`

Было:

```ts
  api.on('GET', '/search/hotel-list', { status: 200, body: { hotels: [], truncated: false } });
```

Стало:

```ts
  api.on('GET', '/search/hotel-list', { status: 200, body: { hotels: [], truncated: false } });
  // The prices of the days of the calendar (stage 10, part 77): no tour, unless a test says.
  api.on('GET', '/search/departure-prices', (_init, url) => ({
    status: 200,
    body: { month: url.searchParams.get('month'), days: [], suppliers: [] },
  }));
```

#### Правка `apps/admin/src/pages/search-page.spec.tsx`

Было:

```ts
  // The days with departures in the calendar of the dates (stage 10, part 74 — the owner,
  // 2026-12-08: «если на эти даты нету вылетов то обычным цветом а если есть то зеленым»), coloured
  // by the seats for the party of the form (part 75 — the owner: «только дни с местами. там где нет
  // мест но есть вылеты красить красным. а где мало мест желтым»).
  it('asks the days with departures of the city, the country and the party chosen, and colours them by the seats', async () => {
    const api = signedIn();
    // The month the calendar of «Вылет по» opens on: that of its date.
    const month = bishkekDate(7).slice(0, 7);
    const [year, monthNumber] = month.split('-');
    api.on('GET', '/search/departure-dates', {
      status: 200,
      body: {
        dates: [`${month}-10`, `${month}-12`, `${month}-14`, `${month}-20`],
        days: [
          { date: `${month}-10`, seats: 'seats' },
          { date: `${month}-12`, seats: 'few' },
          { date: `${month}-14`, seats: 'none' },
          { date: `${month}-20`, seats: 'unknown' },
        ],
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

    // The legend under the dates: the kinds of the answer, the best first, and who did not answer.
    const legend = await screen.findByRole('group', { name: 'Цвета дней календаря' });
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
    ]);
    const vietnam = `?departure=${encodeURIComponent('Бишкек')}&country=${encodeURIComponent('Вьетнам')}`;
    expect(requests(api, 'GET /api/search/departure-dates').map((call) => call.search)).toEqual([
      `${vietnam}&adults=2&children=0`,
    ]);
    const to = screen.getByRole('textbox', { name: 'Вылет по' });
    expect(to).toHaveValue(formDayText(bishkekDate(7)));
    await user.click(to);
    await screen.findAllByRole('button', { name: /, есть места$/ });
    const daysOf = (words: string) =>
      screen.queryAllByRole('button', { name: new RegExp(`, ${words}$`) });
    expect(daysOf('есть места').map((day) => day.textContent)).toEqual(['10']);
    expect(daysOf('мало мест').map((day) => day.textContent)).toEqual(['12']);
    expect(daysOf('мест нет').map((day) => day.textContent)).toEqual(['14']);
    expect(daysOf('есть вылеты, места неизвестны').map((day) => day.textContent)).toEqual(['20']);
    const ten = daysOf('есть места')[0]!;
    expect(ten).toHaveAttribute('title', 'есть места');
    expect(ten).toHaveAttribute('data-seats', 'seats');
    expect(daysOf('мало мест')[0]).toHaveAttribute('data-seats', 'few');
    expect(daysOf('мест нет')[0]).toHaveAttribute('title', 'мест нет');
    expect(daysOf('мест нет')[0]).toHaveAttribute('data-seats', 'none');
    expect(daysOf('есть вылеты, места неизвестны')[0]).toHaveAttribute('data-seats', 'unknown');
    // A day with seats chosen: it stays a day with seats, now the chosen one.
    await user.click(ten);
    expect(to).toHaveValue(`10.${monthNumber}.${year}`);
    await user.click(to);
    const chosen = (await screen.findAllByRole('button', { name: /, есть места$/ }))[0]!;
    expect(chosen).toHaveAttribute('data-selected');
    expect(chosen).toHaveAttribute('data-seats', 'seats');
    // A day without departures is chosen all the same: a supplier's data may lack a day.
    const plain = await screen.findByRole('button', { name: new RegExp(`^15 \\S+ ${year}$`) });
    expect(plain).not.toHaveAttribute('data-seats');
    await user.click(plain);
    expect(to).toHaveValue(`15.${monthNumber}.${year}`);
    // A date typed.
    await user.clear(to);
    await user.type(to, `11.${monthNumber}.${year}`);
    await user.tab();
    expect(to).toHaveValue(`11.${monthNumber}.${year}`);

    // Another party: the days asked again for it when the counts settle. The step between
    // (children 1, adults still 2) is asked only on a machine slower than DEPARTURE_PARTY_WAIT_MS.
    await user.selectOptions(screen.getByRole('combobox', { name: 'Детей' }), '1');
    await user.selectOptions(screen.getByRole('combobox', { name: 'Взрослых' }), '3');
    await waitFor(() =>
      expect(requests(api, 'GET /api/search/departure-dates').at(-1)?.search).toBe(
        `${vietnam}&adults=3&children=1`,
      ),
    );
    expect(
      requests(api, 'GET /api/search/departure-dates')
        .map((call) => call.search)
        .filter((search) => search !== `${vietnam}&adults=2&children=1`),
    ).toEqual([`${vietnam}&adults=2&children=0`, `${vietnam}&adults=3&children=1`]);
  });
```

Стало:

```ts
  // The days of the calendar of the dates (stage 10, part 74 — the owner, 2026-12-08: «если на эти
  // даты нету вылетов то обычным цветом а если есть то зеленым»; part 75 — by the seats of the
  // flight for the party), now by the prices of the tours for the conditions of the form (part 77 —
  // the owner: «Почему здесь все отмечается что есть. А по результатам нету… Как сделано в
  // tourvisor??», «Хорошо делай все»): a day with a tour lit, its price under the number.
  it('asks the days with departures and the prices of this month for the conditions of the form, and lights the days with a tour, the price under the number', async () => {
    const api = signedIn();
    // The month the calendar of «Вылет по» opens on: that of its date.
    const month = bishkekDate(7).slice(0, 7);
    const [year, monthNumber] = month.split('-');
    api.on('GET', '/search/departure-dates', {
      status: 200,
      body: {
        dates: [`${month}-10`, `${month}-12`, `${month}-14`, `${month}-20`, `${month}-24`],
        days: [
          { date: `${month}-10`, seats: 'seats' },
          { date: `${month}-12`, seats: 'few' },
          { date: `${month}-14`, seats: 'none' },
          { date: `${month}-20`, seats: 'unknown' },
          { date: `${month}-24`, seats: 'seats' },
        ],
        suppliers: [
          { supplier: 'kompas', name: 'Kompas', ok: true },
          { supplier: 'crystalbay', name: 'Crystal Bay', ok: true },
        ],
      },
    });
    api.on('GET', '/search/departure-prices', (_init, url) => ({
      status: 200,
      body:
        url.searchParams.get('month') === month
          ? {
              month,
              days: [
                {
                  date: `${month}-10`,
                  price: 1250,
                  currency: 'USD',
                  priceKgs: 109_375,
                  nights: 7,
                  supplier: 'kompas',
                },
                {
                  date: `${month}-12`,
                  price: 980.5,
                  currency: 'USD',
                  priceKgs: null,
                  nights: 9,
                  supplier: 'crystalbay',
                },
                // A day the seats do not tell: a tour all the same.
                {
                  date: `${month}-22`,
                  price: 98_400,
                  currency: 'KGS',
                  priceKgs: 98_400,
                  nights: 7,
                  supplier: 'kompas',
                },
              ],
              suppliers: [
                { supplier: 'kompas', name: 'Kompas', ok: true },
                { supplier: 'crystalbay', name: 'Crystal Bay', ok: false },
              ],
            }
          : { month: url.searchParams.get('month'), days: [], suppliers: [] },
    }));
    const { user } = renderApp('/search');
    await user.click(await screen.findByRole('combobox', { name: /^Город вылета/ }));
    await user.click(await screen.findByRole('option', { name: 'Бишкек' }));
    // Not before the country is chosen.
    expect(requests(api, 'GET /api/search/departure-dates')).toHaveLength(0);
    expect(requests(api, 'GET /api/search/departure-prices')).toHaveLength(0);
    await user.click(screen.getByRole('combobox', { name: /^Страна/ }));
    await user.click(await screen.findByRole('option', { name: 'Вьетнам' }));

    // The legend under the dates: the kinds of the days, in order, and who did not answer.
    const legend = await screen.findByRole('group', { name: 'Цвета дней календаря' });
    await waitFor(() =>
      expect(
        within(legend)
          .getAllByText(/./)
          .map((line) => line.textContent),
      ).toEqual([
        'есть туры, под числом — цена от',
        'мало мест',
        'вылеты есть, туров под условия нет',
        'мест нет',
        '· не ответил: Crystal Bay',
      ]),
    );
    const vietnam = `?departure=${encodeURIComponent('Бишкек')}&country=${encodeURIComponent('Вьетнам')}`;
    expect(requests(api, 'GET /api/search/departure-dates').map((call) => call.search)).toEqual([
      `${vietnam}&adults=2&children=0`,
    ]);
    // This month, and the next when this one ends in less than ten days — no other until the
    // calendar is opened on it; for two adults and 7 to 10 nights, as the form says.
    const prices = () =>
      requests(api, 'GET /api/search/departure-prices').map((call) => call.search);
    expect(prices()).toEqual(
      firstMonths(bishkekDate(0)).map(
        (one) => `${vietnam}&month=${one}&adults=2&nightsFrom=7&nightsTo=10`,
      ),
    );

    const to = screen.getByRole('textbox', { name: 'Вылет по' });
    expect(to).toHaveValue(formDayText(bishkekDate(7)));
    await user.click(to);
    await screen.findAllByRole('button', { name: /, есть места, туры от / });
    const daysOf = (words: string) =>
      screen.queryAllByRole('button', { name: new RegExp(`, ${words}`) });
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
    expect(daysOf('вылеты есть, туров под условия нет').map((day) => day.textContent)).toEqual([
      '20',
      '24',
    ]);
    // A day with a tour chosen: it stays lit, now the chosen one.
    await user.click(ten);
    expect(to).toHaveValue(`10.${monthNumber}.${year}`);
    await user.click(to);
    const chosen = (await screen.findAllByRole('button', { name: /, есть места, туры от / }))[0]!;
    expect(chosen).toHaveAttribute('data-selected');
    expect(chosen).toHaveAttribute('data-day', 'priced');
    // A day without departures or a tour is chosen all the same: a supplier's data may lack a day.
    const plain = await screen.findByRole('button', { name: new RegExp(`^15 \\S+ ${year}$`) });
    expect(plain).not.toHaveAttribute('data-day');
    await user.click(plain);
    expect(to).toHaveValue(`15.${monthNumber}.${year}`);

    // Two months on: the prices of a month are asked when the calendar is turned to it.
    const later = nextMonth(nextMonth(month));
    await user.click(to);
    await user.click(await screen.findByRole('button', { name: 'Следующий месяц' }));
    await user.click(await screen.findByRole('button', { name: 'Следующий месяц' }));
    await waitFor(() =>
      expect(prices()).toContain(`${vietnam}&month=${later}&adults=2&nightsFrom=7&nightsTo=10`),
    );
    expect(prices().filter((search) => search.includes(`month=${later}&`))).toHaveLength(1);

    // Other nights and a child of six: every month asked is asked again once they settle; the
    // child counts once its age is chosen.
    await user.clear(screen.getByRole('textbox', { name: 'Ночей до' }));
    await user.type(screen.getByRole('textbox', { name: 'Ночей до' }), '9');
    await user.selectOptions(screen.getByRole('combobox', { name: 'Детей' }), '1');
    await user.selectOptions(screen.getByRole('combobox', { name: 'Возраст ребёнка 1' }), '6');
    await waitFor(() =>
      expect(prices().at(-1)).toBe(
        `${vietnam}&month=${later}&adults=2&ages=6&nightsFrom=7&nightsTo=9`,
      ),
    );
    expect(prices()).toContain(`${vietnam}&month=${month}&adults=2&ages=6&nightsFrom=7&nightsTo=9`);
    // The days of the party with the child asked too (part 75).
    expect(requests(api, 'GET /api/search/departure-dates').at(-1)?.search).toBe(
      `${vietnam}&adults=2&children=1`,
    );
  });
```

#### Правка `apps/admin/src/pages/search-page.spec.tsx`

Было:

```ts
  it('says while the days with departures load, when the suppliers show none, and when none answered', async () => {
```

Стало:

```ts
  // Each of these is a heavy request to the suppliers: not again by itself on a return to the tab.
  it('does not ask the days of the calendar again by itself when the tab is focused again', async () => {
    const api = signedIn();
    api.on('GET', '/search/departure-dates', {
      status: 200,
      body: { dates: [], days: [], suppliers: [{ supplier: 'kompas', name: 'Kompas', ok: true }] },
    });
    const { user } = renderApp('/search');
    await chooseVietnam(user);
    await waitFor(() =>
      expect(requests(api, 'GET /api/search/departure-prices').length).toBeGreaterThan(0),
    );
    await waitFor(() =>
      expect(requests(api, 'GET /api/search/departure-dates').length).toBeGreaterThan(0),
    );
    await new Promise((done) => setTimeout(done, 600));
    const before = {
      dates: requests(api, 'GET /api/search/departure-dates').length,
      prices: requests(api, 'GET /api/search/departure-prices').length,
    };

    // 31 minutes on: both are stale (5 and 30 minutes).
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 31 * 60 * 1_000 });
    try {
      focusManager.setFocused(false);
      focusManager.setFocused(true);
      await new Promise((done) => setTimeout(done, 100));
    } finally {
      focusManager.setFocused(undefined);
      vi.useRealTimers();
    }

    expect(requests(api, 'GET /api/search/departure-dates')).toHaveLength(before.dates);
    expect(requests(api, 'GET /api/search/departure-prices')).toHaveLength(before.prices);
  });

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

  it('asks the months again, once the conditions change, only as many as the last two opened and the first ones', async () => {
    const api = signedIn();
    api.on('GET', '/search/departure-dates', {
      status: 200,
      body: { dates: [], days: [], suppliers: [{ supplier: 'kompas', name: 'Kompas', ok: true }] },
    });
    const { user } = renderApp('/search');
    await chooseVietnam(user);
    const to = screen.getByRole('textbox', { name: 'Вылет по' });
    await user.click(to);
    for (let step = 0; step < 4; step += 1) {
      await user.click(await screen.findByRole('button', { name: 'Следующий месяц' }));
    }
    const prices = () => requests(api, 'GET /api/search/departure-prices').length;
    await waitFor(() => expect(prices()).toBeGreaterThanOrEqual(1 + 4));
    const settled = prices();

    await user.clear(screen.getByRole('textbox', { name: 'Ночей до' }));
    await user.type(screen.getByRole('textbox', { name: 'Ночей до' }), '9');
    await waitFor(() => expect(prices()).toBeGreaterThan(settled));
    await new Promise((done) => setTimeout(done, 300));

    // The first months and the last OPENED_MONTHS_MAX opened: none of the four months turned past.
    const again = requests(api, 'GET /api/search/departure-prices')
      .slice(settled)
      .map((call) => call.search);
    expect(again.length).toBeLessThanOrEqual(
      firstMonths(bishkekDate(0)).length + OPENED_MONTHS_MAX,
    );
  });

  it('says while the days with departures load, when the suppliers show none, and when none answered', async () => {
```

#### Правка `apps/admin/src/pages/search-page.spec.tsx`

Было:

```ts
    let answer: (response: MockResponse) => void = () => undefined;
```

Стало:

```ts
    let answer: (response: MockResponse) => void = () => undefined;
    // The prices of the days: no tour of Vietnam; of Turkey nobody answered.
    api.on('GET', '/search/departure-prices', (_init, url) => ({
      status: 200,
      body: {
        month: url.searchParams.get('month'),
        days: [],
        suppliers: [
          { supplier: 'kompas', name: 'Kompas', ok: url.searchParams.get('country') !== 'Турция' },
        ],
      },
    }));
```

#### Правка `apps/admin/src/pages/search-page.spec.tsx`

Было:

```ts
    expect(document.querySelectorAll('[data-seats]')).toHaveLength(0);
```

Стало:

```ts
    expect(document.querySelectorAll('[data-day]')).toHaveLength(0);
```

- [ ] **Step 2: Тесты падают**

```bash
pnpm exec vitest run --project admin apps/admin/src/search/departure-days.spec.ts apps/admin/src/search/departure-dates.spec.ts apps/admin/src/search/search-form-values.spec.ts apps/admin/src/pages/search-page.spec.tsx
```

Ожидается: модуля `departure-days.js` нет, `departureNoteOf` без видов дней, `departureAskOf` нет, в календаре нет цен. Вывод — в «Выводах применения».

- [ ] **Step 3: Код**

#### Файл `apps/admin/src/search/departure-days.ts`

```ts
import type {
  DepartureSeats,
  PanelDepartureDay,
  PanelDeparturePrice,
} from '@amin/contracts';
import { formatDecimal } from '../format.js';

/*
 * The days of the calendar of the dates (stage 10, part 77 — the owner, 2026-12-08, of China from
 * Almaty: «Почему здесь все отмечается что есть. А по результатам нету… Как сделано в
 * tourvisor??», then «Хорошо делай все»): a day is lit by the cheapest tour found for the
 * conditions of the form, as Tourvisor's calendar shows the lowest price under each number; the
 * seats of the flight (part 75) only tell green from yellow, and the red of no seats. Pure
 * functions; departure-dates.tsx draws the days, the form asks the months.
 */

/**
 * The kinds of a day, in the order of the legend: `priced` — a tour found (green); `few` — found,
 * few seats (yellow); `empty` — departures, no tour for the conditions (grey); `none` — no seats
 * and no tour (red); `pending` — departures, the prices of the month not known yet or not got.
 */
export const DEPARTURE_DAY_KINDS = ['priced', 'few', 'empty', 'none', 'pending'] as const;
export type DepartureDayKind = (typeof DEPARTURE_DAY_KINDS)[number];

/** A day of the calendar with departures or a tour. */
export interface DepartureDay {
  kind: DepartureDayKind;
  /** The seats of its flight, when the days of departure tell them (part 75). */
  seats?: DepartureSeats;
  /** Its cheapest tour. */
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
 * The days of the calendar: each day with departures (`seats`, part 75) or a tour (`months`, the
 * prices asked), of its kind. A tour found lights its day whatever the seats said — it was found
 * with seats on its flights (`FREIGHT`); a day with departures and no tour is grey once the prices
 * of its month are in, red when its flight has no seats, pending until then.
 */
export function calendarDaysOf(
  seats: readonly PanelDepartureDay[],
  months: ReadonlyMap<string, MonthPrices>,
): Map<string, DepartureDay> {
  const prices = new Map<string, PanelDeparturePrice>();
  for (const month of months.values()) {
    for (const day of month.days) prices.set(day.date, day);
  }
  const days = new Map<string, DepartureDay>();
  for (const { date, seats: kind } of seats) {
    const price = prices.get(date);
    if (price !== undefined) {
      days.set(date, { kind: kind === 'few' ? 'few' : 'priced', seats: kind, price });
    } else if (kind === 'none') {
      days.set(date, { kind: 'none', seats: kind });
    } else {
      const state = months.get(monthOf(date))?.state;
      days.set(date, { kind: state === 'shown' ? 'empty' : 'pending', seats: kind });
    }
  }
  for (const [date, price] of prices) {
    if (!days.has(date)) days.set(date, { kind: 'priced', price });
  }
  return days;
}

/** The kinds the days of `months` have, in the order of the legend. */
export function dayKindsOf(
  days: ReadonlyMap<string, DepartureDay>,
  months: readonly string[],
): DepartureDayKind[] {
  const present = new Set<DepartureDayKind>();
  for (const [date, day] of days) {
    if (months.includes(monthOf(date))) present.add(day.kind);
  }
  return DEPARTURE_DAY_KINDS.filter((kind) => present.has(kind));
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
  const silent =
    data.suppliers.length > 0 && !data.suppliers.some((one) => one.ok);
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
```

#### Файл `apps/admin/src/search/departure-dates.tsx`

```tsx
import 'dayjs/locale/ru';
import type { PanelDepartureDatesResponse } from '@amin/contracts';
import { Box, Group, Text } from '@mantine/core';
import { DateInput, DatesProvider, type DatesProviderSettings } from '@mantine/dates';
import { IconCalendar } from '@tabler/icons-react';
import dayjs from 'dayjs';
import type { TFunction } from 'i18next';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { SEARCH_LOOK } from '../theme.js';
import { type DepartureDay, type DepartureDayKind, monthOf, shortPrice } from './departure-days.js';
import { bishkekDate, formDayText, parseFormDay } from './search-form-values.js';
import { priceText } from './search-text.js';

/*
 * The dates of departure of the search form (stage 10, part 74 — the owner, 2026-12-08: «когда в
 * поиске туров открываю календарь для выбора дат нужно там уже зеленым показывать даты вылета есть
 * или нет»): a field of a date that is typed (`18.12.2026`) or picked in Mantine's calendar — the
 * browser's own calendar cannot be coloured. Part 75: the seats of the flight of a day for the
 * party. Part 77 (the owner, 2026-12-08: «Почему здесь все отмечается что есть. А по результатам
 * нету… Как сделано в tourvisor??», then «Хорошо делай все»): a day is lit by the cheapest tour
 * found for the conditions of the form — green, yellow with few seats — its price under the number;
 * a day with departures and no tour grey, with no seats red, its prices not known yet in a dashed
 * frame (departure-days.ts). Every day may be chosen: a supplier's data may lack a day. The month
 * the calendar is opened on is told to the form (`onMonth`): its prices are asked then.
 */

/** The calendar in Russian, the week from Monday. */
const CALENDAR: DatesProviderSettings = { locale: 'ru', firstDayOfWeek: 1, weekendDays: [0, 6] };

/**
 * A day of the calendar, px: the number and the price under it (Mantine's `sm` is 36); a week of
 * them is 322 px, within a phone of 390.
 */
export const DEPARTURE_DAY_SIZE = 46;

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
 * The words of a day for its tip and a reader of the screen: with a tour — the seats, the price
 * «от» and the supplier (`есть места, туры от 1 250 USD, Kompas`); without — its kind.
 */
export function departureDayWords(
  day: DepartureDay,
  t: TFunction,
  names: ReadonlyMap<string, string>,
): string {
  if (day.price === undefined) return t(`search.form.departureKind.${day.kind}`);
  const price = t('search.form.departurePrice', {
    price: priceText(day.price.price, day.price.currency),
    supplier: names.get(day.price.supplier) ?? day.price.supplier,
  });
  if (day.kind === 'few') return t('search.form.departureDayFew', { price });
  return day.seats === 'seats'
    ? t('search.form.departureDaySeats', { price })
    : t('search.form.departureDayTours', { price });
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
}) {
  const { t } = useTranslation();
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
        styles={{ day: { width: DEPARTURE_DAY_SIZE, height: DEPARTURE_DAY_SIZE } }}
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
          const look = SEARCH_LOOK.departureDay[day.kind];
          const shownLook = date === value ? look.chosen : look.free;
          const words = departureDayWords(day, t, names);
          return {
            'aria-label': t('search.form.departureDay', {
              day: dayjs(date).locale('ru').format('D MMMM YYYY'),
              seats: words,
            }),
            title: words,
            'data-day': day.kind,
            style: {
              backgroundColor: shownLook.background,
              color: shownLook.color,
              border: shownLook.border,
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
  kinds: readonly DepartureDayKind[],
): {
  kind: 'loading' | 'shown' | 'none' | 'failed';
  /** The kinds the days of the months asked have, in order: the legend. */
  kinds: DepartureDayKind[];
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
  const datesLoading = query.isPlaceholderData === true || (data === undefined && query.isPending);
  if (datesLoading || prices.loading)
    return { kind: 'loading', kinds: [], prices: null, silent: [] };
  const datesFailed =
    query.isError || (data !== undefined && !data.suppliers.some((one) => one.ok));
  if (datesFailed && prices.failed) return { kind: 'failed', kinds: [], prices: null, silent: [] };
  return { kind: 'none', kinds: [], prices: null, silent };
}

/**
 * The line under the dates (stage 10, part 74): the days with departures load, are none, or were
 * not got — grey, never an error of the form; who did not answer, when another did. With days —
 * the legend of their kinds (parts 75 and 77): a square of the look and the words of each, then
 * whether the prices still load or were not got.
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
  kinds: readonly DepartureDayKind[];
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
                  border: look.border === 'none' ? `1px solid ${look.color}` : look.border,
                  borderRadius: 3,
                }}
              />
              <Text size="xs" c="dimmed">
                {t(`search.form.departureKind.${kind}`)}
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
   * A day with departures in the calendar of the dates of the form, by the seats of its flight
   * (stage 10, part 74 — the owner: «если есть то зеленым»; part 75: «только дни с местами. там где
   * нет мест но есть вылеты красить красным. а где мало мест желтым»): seats — green, few — yellow,
   * none — red, departures with the seats not told — light blue. Filled, not the figures alone (the
   * figures of a weekend are red too); deeper when chosen.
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
  },
```

Стало:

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

#### Правка `apps/admin/src/i18n/ru.ts`

Было:

```ts
      // The calendar of the dates with the days of departure coloured by the seats (stage 10,
      // parts 74 and 75).
      datePlaceholder: 'дд.мм.гггг',
      departureDay: '{{day}}, {{seats}}',
      departureSeats: {
        seats: 'есть места',
        few: 'мало мест',
        unknown: 'есть вылеты, места неизвестны',
        none: 'мест нет',
      },
      departureLegend: 'Цвета дней календаря',
```

Стало:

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
        pending: 'вылеты есть, цена ещё не известна',
      },
      departureDaySeats: 'есть места, туры от {{price}}',
      departureDayTours: 'есть туры от {{price}}',
      departureDayFew: 'мало мест, туры от {{price}}',
      departurePrice: '{{price}}, {{supplier}}',
      departurePricesLoading: '· цены загружаются…',
      departurePricesFailed: '· цены не получены',
      nextMonth: 'Следующий месяц',
      previousMonth: 'Предыдущий месяц',
      departureLegend: 'Цвета дней календаря',
```

#### Правка `apps/admin/src/api/search.ts`

Было:

```ts
  type PanelDepartureDatesResponse,
  PanelDepartureDatesResponseSchema,
```

Стало:

```ts
  type PanelDepartureDatesResponse,
  PanelDepartureDatesResponseSchema,
  type PanelDeparturePricesQuery,
  type PanelDeparturePricesResponse,
  PanelDeparturePricesResponseSchema,
```

#### Правка `apps/admin/src/api/search.ts`

Было:

```ts
  return apiRequest(`/search/departure-dates?${params.toString()}`, {
    schema: PanelDepartureDatesResponseSchema,
    signal,
  });
}
```

Стало:

```ts
  return apiRequest(`/search/departure-dates?${params.toString()}`, {
    schema: PanelDepartureDatesResponseSchema,
    signal,
  });
}

/**
 * The cheapest tour of each day of a month for the conditions of the form (stage 10, part 77): the
 * ages as `5,12`, none — not sent.
 */
export function getDeparturePrices(
  query: PanelDeparturePricesQuery,
  signal?: AbortSignal,
): Promise<PanelDeparturePricesResponse> {
  const params = new URLSearchParams({
    departure: query.departure,
    country: query.country,
    month: query.month,
    adults: String(query.adults),
    ...(query.ages.length === 0 ? {} : { ages: query.ages.join(',') }),
    nightsFrom: String(query.nightsFrom),
    nightsTo: String(query.nightsTo),
  });
  return apiRequest(`/search/departure-prices?${params.toString()}`, {
    schema: PanelDeparturePricesResponseSchema,
    signal,
  });
}
```

#### Правка `apps/admin/src/search/use-search.ts`

Было:

```ts
import type { OfferHotelLinks, OfferHotelResponse, SearchPanelRequestInput } from '@amin/contracts';
import { useDebouncedValue } from '@mantine/hooks';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
```

Стало:

```ts
import type {
  OfferHotelLinks,
  OfferHotelResponse,
  PanelDeparturePricesResponse,
  SearchPanelRequestInput,
} from '@amin/contracts';
import { useDebouncedValue } from '@mantine/hooks';
import {
  keepPreviousData,
  useMutation,
  useQueries,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
```

#### Правка `apps/admin/src/search/use-search.ts`

Было:

```ts
  getDepartureDates,
  getOfferContents,
```

Стало:

```ts
  getDepartureDates,
  getDeparturePrices,
  getOfferContents,
```

#### Правка `apps/admin/src/search/use-search.ts`

Было:

```ts
import { useOfferRef, useOfferSource } from './offer-source.js';
```

Стало:

```ts
import { useOfferRef, useOfferSource } from './offer-source.js';
import type { DepartureAsk } from './search-form-values.js';
```

#### Правка `apps/admin/src/search/use-search.ts`

Было:

```ts
/** A new party asks the days of departure once its counts have stood this long (stage 10, part 75). */
const DEPARTURE_PARTY_WAIT_MS = 400;
```

Стало:

```ts
/** A new party asks the days of departure once its counts have stood this long (stage 10, part 75). */
const DEPARTURE_PARTY_WAIT_MS = 400;
/**
 * The prices of the days are kept five minutes within the page, as the server keeps them (stage
 * 10, part 77: `search.cacheMinutes`).
 */
const DEPARTURE_PRICES_STALE_MS = 5 * 60_000;
```

#### Правка `apps/admin/src/search/use-search.ts`

Было:

```ts
    gcTime: DEPARTURE_DATES_STALE_MS,
    retry: false,
```

Стало:

```ts
    gcTime: DEPARTURE_DATES_STALE_MS,
    retry: false,
    // Not again by itself (focus, reconnect): each is a heavy request to the suppliers.
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
```

#### Правка `apps/admin/src/search/use-search.ts`

Было:

```ts
/**
 * The hotels of the country by three letters of the name at least: the names alike the list of the
```

Стало:

```ts
/** The conditions of the prices as one text: the key of their requests, settled before sent. */
const askKey = (ask: DepartureAsk): string =>
  [ask.adults, ask.ages.join('.'), ask.nightsFrom, ask.nightsTo].join('|');

/** The conditions of a key (askKey). */
function askOfKey(key: string): DepartureAsk {
  const [adults = '', ages = '', from = '', to = ''] = key.split('|');
  return {
    adults: Number(adults),
    ages: ages === '' ? [] : ages.split('.').map(Number),
    nightsFrom: Number(from),
    nightsTo: Number(to),
  };
}

/**
 * The prices of the days of `months` of the city and the country chosen, for the conditions of the
 * form (stage 10, part 77): a request a month; new conditions are asked once they have stood
 * DEPARTURE_PARTY_WAIT_MS; until their prices come the days are not got yet (those of the conditions
 * before would show the price of other nights or party).
 */
export function useDeparturePrices(
  departure: string | null,
  country: string | null,
  ask: DepartureAsk,
  months: readonly string[],
) {
  // A text, not the object: a new object at each render would never settle.
  const [settled] = useDebouncedValue(askKey(ask), DEPARTURE_PARTY_WAIT_MS);
  const asked = askOfKey(settled);
  return useQueries({
    queries: months.map((month) => ({
      queryKey: ['search', 'departure-prices', departure, country, settled, month],
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        getDeparturePrices({ departure: departure!, country: country!, month, ...asked }, signal),
      enabled: departure !== null && country !== null,
      staleTime: DEPARTURE_PRICES_STALE_MS,
      gcTime: DEPARTURE_PRICES_STALE_MS,
      retry: false,
      // Not again by itself (focus, reconnect): each is a heavy request to the suppliers.
      refetchOnWindowFocus: false,
      refetchOnReconnect: false,
    })),
  });
}

/**
 * The hotels of the country by three letters of the name at least: the names alike the list of the
```

#### Правка `apps/admin/src/search/search-form-values.ts`

Было:

```ts
  DEPARTURE_DATES_ADULTS,
  type MealClass,
  SEARCH_MAX_ADULTS,
  SEARCH_MAX_CHILDREN,
```

Стало:

```ts
  DEPARTURE_DATES_ADULTS,
  DEPARTURE_PRICES_NIGHTS,
  type MealClass,
  SEARCH_MAX_ADULTS,
  SEARCH_MAX_CHILD_AGE,
  SEARCH_MAX_CHILDREN,
  SEARCH_MAX_NIGHTS,
```

#### Правка `apps/admin/src/search/search-form-values.ts`

Было:

```ts
/** A fresh form: departures from tomorrow for a week, 7 to 10 nights, two adults. */
```

Стало:

```ts
/** What the prices of the days of the calendar are asked for (stage 10, part 77). */
export interface DepartureAsk {
  adults: number;
  ages: number[];
  nightsFrom: number;
  nightsTo: number;
}

/**
 * The conditions the calendar of the dates asks the prices of the days for (stage 10, part 77): the
 * adults as for the seats (departurePartyOf), the ages chosen — a child without one counts once it
 * is chosen, the calendar is not asked again at each step — and the nights of the form, or 7 to 10
 * while the fields hold none the search takes.
 */
export function departureAskOf(
  values: Pick<SearchFormValues, 'adults' | 'childrenAges' | 'nightsFrom' | 'nightsTo'>,
): DepartureAsk {
  const ages = values.childrenAges
    .map(integerOf)
    .filter((age) => age >= 0 && age <= SEARCH_MAX_CHILD_AGE)
    .slice(0, SEARCH_MAX_CHILDREN);
  const from = integerOf(values.nightsFrom);
  const to = integerOf(values.nightsTo);
  const fits = (nights: number) => nights >= 1 && nights <= SEARCH_MAX_NIGHTS;
  const nights = fits(from) && fits(to) && from <= to ? { from, to } : DEPARTURE_PRICES_NIGHTS;
  return {
    adults: departurePartyOf(values).adults,
    ages,
    nightsFrom: nights.from,
    nightsTo: nights.to,
  };
}

/** A fresh form: departures from tomorrow for a week, 7 to 10 nights, two adults. */
```

#### Правка `apps/admin/src/search/search-form.tsx`

Было:

```tsx
import { DepartureDateInput, DepartureDatesNote } from './departure-dates.js';
import { HotelListField } from './hotel-list-field.js';
import {
  departurePartyOf,
```

Стало:

```tsx
import { DepartureDateInput, DepartureDatesNote } from './departure-dates.js';
import {
  OPENED_MONTHS_MAX,
  calendarDaysOf,
  dayKindsOf,
  monthPricesOf,
  monthsToAsk,
  pricesNoteOf,
} from './departure-days.js';
import { HotelListField } from './hotel-list-field.js';
import {
  bishkekDate,
  departureAskOf,
  departurePartyOf,
```

#### Правка `apps/admin/src/search/search-form.tsx`

Было:

```tsx
import { useBudgetCurrencies, useDepartureDates, useSearchOptions } from './use-search.js';
```

Стало:

```tsx
import {
  useBudgetCurrencies,
  useDepartureDates,
  useDeparturePrices,
  useSearchOptions,
} from './use-search.js';
```

#### Правка `apps/admin/src/search/search-form.tsx`

Было:

```tsx
  const departureDays = useMemo(
    () => new Map((departureDates.data?.days ?? []).map((day) => [day.date, day.seats] as const)),
    [departureDates.data],
  );
```

Стало:

```tsx
  // The prices of the days (stage 10, part 77): this month — and the next near its end — at once,
  // another when the calendar is opened on it; another city or country starts again.
  const direction = `${values.departure ?? ''}|${values.country ?? ''}`;
  const [opened, setOpened] = useState<{ direction: string; months: string[] }>({
    direction,
    months: [],
  });
  const today = bishkekDate(0);
  const months = useMemo(
    () => monthsToAsk(today, opened.direction === direction ? opened.months : []),
    [today, opened, direction],
  );
  const onMonth = (month: string) =>
    setOpened((before) => {
      const asked = before.direction === direction ? before.months : [];
      // The last ones only: each month asked is a request to every supplier at each new condition.
      return asked.includes(month)
        ? before
        : { direction, months: [...asked, month].slice(-OPENED_MONTHS_MAX) };
    });
  const priceQueries = useDeparturePrices(
    values.departure,
    values.country,
    departureAskOf(values),
    months,
  );
  const departureDays = calendarDaysOf(
    departureDates.data?.days ?? [],
    new Map(months.map((month, at) => [month, monthPricesOf(priceQueries[at]!)] as const)),
  );
  const supplierNames = new Map(
    [
      ...(departureDates.data?.suppliers ?? []),
      ...priceQueries.flatMap((query) => query.data?.suppliers ?? []),
    ].map((one) => [one.supplier, one.name] as const),
  );
```

#### Правка `apps/admin/src/search/search-form.tsx`

Было:

```tsx
                  <PairField label={t('search.form.checkIn')} error={errorOf('checkIn')}>
                    <DepartureDateInput
                      label={t('search.form.checkInFrom')}
                      value={values.checkInFrom}
                      onChange={(checkInFrom) => set({ checkInFrom })}
                      error={errorOf('checkIn') !== undefined}
                      days={departureDays}
                    />
                    <DepartureDateInput
                      label={t('search.form.checkInTo')}
                      value={values.checkInTo}
                      onChange={(checkInTo) => set({ checkInTo })}
                      error={errorOf('checkIn') !== undefined}
                      days={departureDays}
                    />
                  </PairField>
                  <DepartureDatesNote
                    chosen={values.departure !== null && values.country !== null}
                    query={departureDates}
                  />
```

Стало:

```tsx
                  <PairField label={t('search.form.checkIn')} error={errorOf('checkIn')}>
                    <DepartureDateInput
                      label={t('search.form.checkInFrom')}
                      value={values.checkInFrom}
                      onChange={(checkInFrom) => set({ checkInFrom })}
                      error={errorOf('checkIn') !== undefined}
                      days={departureDays}
                      names={supplierNames}
                      onMonth={onMonth}
                    />
                    <DepartureDateInput
                      label={t('search.form.checkInTo')}
                      value={values.checkInTo}
                      onChange={(checkInTo) => set({ checkInTo })}
                      error={errorOf('checkIn') !== undefined}
                      days={departureDays}
                      names={supplierNames}
                      onMonth={onMonth}
                    />
                  </PairField>
                  <DepartureDatesNote
                    chosen={values.departure !== null && values.country !== null}
                    query={departureDates}
                    prices={pricesNoteOf(priceQueries)}
                    kinds={dayKindsOf(departureDays, months)}
                  />
```

#### Правка `apps/admin/e2e/search-mock.ts`

Было:

```ts
      if (path === '/search/departure-dates') return json(route, departureDates());
```

Стало:

```ts
      if (path === '/search/departure-dates') return json(route, departureDates());
      if (path === '/search/departure-prices') {
        return json(route, departurePrices(url.searchParams.get('month')));
      }
```

#### Правка `apps/admin/e2e/search-mock.ts`

Было:

```ts
const CLIENT_TEXT = [
```

Стало:

```ts
/**
 * The prices of the days of a month (stage 10, part 77) over the days of departureDates: a tour on
 * the days with seats and with few, on every other day whose seats are not told, and on a day of
 * each week without a day of departure — in som; none on a day without seats; the other days with
 * departures without a tour (grey).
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
    const kind = offset % 7;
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
    // With the legend of the colours of the days under the dates (stage 10, part 75).
    { name: 'search-form', path: '/search', steps: [...filled, { wait: 800 }] },
    // The calendar of the dates with the days of departure coloured by the seats (stage 10, parts
    // 74 and 75).
```

Стало:

```ts
    // With the legend of the kinds of the days under the dates (stage 10, parts 75 and 77).
    { name: 'search-form', path: '/search', steps: [...filled, { wait: 800 }] },
    // The calendar of the dates: the days by the prices of the tours, the price under the number,
    // and the seats of their flights (stage 10, parts 74, 75 and 77).
```

- [ ] **Step 4: Тесты проходят, коммит**

```bash
pnpm --filter @amin/admin typecheck
pnpm exec vitest run --project admin apps/admin/src/search apps/admin/src/pages/search-page.spec.tsx
pnpm exec eslint <изменённые файлы> && pnpm exec prettier --check <изменённые файлы>
git add apps/admin
git commit -m "feat(admin): stage 10, part 77 — the days of the calendar by the prices of the tours, the price under the number, the months asked as opened"
```

Выводы — в «Выводах применения».

### Task 4: Документы, проверки, снимки

**Files:**
- Modify: `docs/superpowers/plans/2026-11-17-stage-10/README.md` («Части», «Итоги частей», «Переносы»)
- Create: `docs/superpowers/plans/2026-11-17-stage-10/77-shots/*.png`

- [ ] **Step 1: Документы**

#### Правка `docs/superpowers/plans/2026-11-17-stage-10/README.md`

Было:

```
выбор варианта на выборках не меняется. Миграций нет | `claude/determined-mendel-z48lat` |
```

Стало:

```
выбор варианта на выборках не меняется. Миграций нет | `claude/determined-mendel-z48lat` |
| 77 | `77-calendar-by-prices.md` | Владелец 2026-12-08 после части 75: Китай из Алматы, декабрь — в календаре все дни с 8-го зелёные/жёлтые, а поиск 8–10.12 на 2 взрослых пуст: «Почему здесь все отмечается что есть. А по результатам нету… Как сделано в tourvisor??»; на предложение координатора — «Хорошо делай все». Календарь «Поиска туров» по ценам, как у Tourvisor (под числом — минимальная цена тура): новый маршрут `GET /api/search/departure-prices?departure&country&month&adults&ages&nightsFrom&nightsTo` — тот же запрос цен, что у поиска (`searchOffers`, флаги `FREIGHT`/`FILTER`, поставщики `SearchCatalog.match`, `keepsOffer`, сомы `toOfferRecord`), по датам (`byDate`, `PARTITION_PRICE=128`), один запрос на месяц на поставщика (101 — ещё два половинами), прошедшие дни не спрашиваются; кэш `search.cacheMinutes`, свой предел 2 запроса на поставщика. Админка: день с туром — зелёный (жёлтый при «мало мест»), под числом цена «от» (`1 250 $`, `98 тыс. с`); вылеты без тура — серый; «мест нет» без тура — красный; цены месяца не известны — пунктир; месяцы — текущий (и следующий в последние 10 дней) сразу, остальные при открытии; ночи и возрасты детей формы, 400 мс тишины. Тест согласованности календаря и поиска. `departure-dates` не меняется. Миграций нет | `claude/determined-mendel-z48lat` |
```

#### Правка `docs/superpowers/plans/2026-11-17-stage-10/README.md`

Было:

```
- Проверено: см. «Выводы применения» плана; снимки — `75-shots/`.

## Переносы
```

Стало:

```
- Проверено: см. «Выводы применения» плана; снимки — `75-shots/`.

### Часть 77 — календарь дат вылета по ценам, как у Tourvisor

- Ветка `claude/determined-mendel-z48lat`, равна `main` `42c8226` перед началом; план `77-calendar-by-prices.md` применён один раз, коммит на задачу. Миграций нет.
- Владелец 2026-12-08 (снимки: Китай из Алматы, все дни с 8.12 зелёные, поиск 8–10.12 пуст): «Почему здесь все отмечается что есть. А по результатам нету. Как лучше проверять и от чего отталкиваться? Как сделано в tourvisor??»; «Хорошо делай все». Tourvisor (форма tourvisor.ru, Москва → Турция): под каждым числом — минимальная цена тура, дни без цены серые, `getdates.php` по месяцу, без ночей и состава.
- Сервер: `DeparturePrices.of(город, страна, месяц, { adults, childrenAges, nights })` (`search/departure-prices.ts`) — `searchOffers(…, byDate)` каждого поставщика направления, куски по 31 день (`monthChunks` → один запрос на месяц), 101 — половинами (`halvesOf`), самый дешёвый тур дня по сомам (`cheapestOfDays`, `mergeDayOffers`, `keepsOffer`, `compareOffers`); кэш «поставщик:город:страна:состав:ночи:кусок» на `search.cacheMinutes`, предел `DEPARTURE_PRICES_CONCURRENCY` = 2, 30 с на запрос; журнал `the prices of the days of departure asked`. Маршрут `GET /api/search/departure-prices`; контракт `PanelDeparturePricesQuerySchema`/`…ResponseSchema`.
- Админка: `departure-days.ts` — виды дней (`priced`, `few`, `empty`, `none`, `pending`), короткая цена `shortPrice`, месяцы `firstMonths`/`monthsToAsk`; `DepartureDateInput` — ячейка 46 px, цена 8 px с ценой под числом, `title`/`aria-label` «есть места, туры от 1 250 USD, Kompas», месяц календаря сообщается форме (`onMonth`); `useDeparturePrices` — запрос на месяц, условия через 400 мс, пока грузятся цены новых условий — дни с пунктиром; легенда — по видам, «· цены загружаются…», «· цены не получены», «· не ответил: …».
- Расхождения календаря и поиска (фильтры формы, галочки поставщиков, непродаваемая самая дешёвая строка дня, доплаты) — в плане и в «Переносах».
- Проверено: см. «Выводы применения» плана; снимки — `77-shots/`.

## Переносы
```

#### Правка `docs/superpowers/plans/2026-11-17-stage-10/README.md`

Было:

```
| Часть 75 | Старая вкладка браузера (админка до части 75) получает ответ с `dates` и красит зелёным все дни с вылетами, как в части 74, пока её не перезагрузят | Не мешает |
```

Стало:

```
| Часть 75 | Старая вкладка браузера (админка до части 75) получает ответ с `dates` и красит зелёным все дни с вылетами, как в части 74, пока её не перезагрузят | Не мешает |
| Часть 77 | После выкладки, живые Kompas и Crystal Bay, «Поиск туров», Алматы → Китай, декабрь 2026, 2 взрослых, 7–10 ночей: календарь и поиск согласны — дни 8–10.12 не подсвечены, если поиск на них пуст, и наоборот; подсвеченный день даёт результат поиска с ценой не ниже цены под числом. По журналу (`the prices of the days of departure asked`): сколько запросов уходит поставщику на месяц (ожидается 1, при ошибке 101 — 3), время ответа на месяц (мс) у каждого поставщика; не отказывает ли Kompas/Crystal Bay в 31 дне с ночами 7–10 (101) и доходят ли цены до последних дней месяца (часть 31: окно отелей отдавало только первые дни); если `ms` в `the prices of the days of departure asked` больше 7000 — запрос повторялся рядом (`hedged`, общий `SamoTransport`, `search.supplierHedgeSeconds`); тогда передавать в `searchOffers` запрет повтора (новое поле `SupplierCallOptions`; у `SearchTour_CHECKIN` повтор снят через `minTimeoutMs`) | Координатор после выкладки |
| Часть 77 | Фильтры формы не входят в запрос календаря: курорты, отели, питание и «BB и лучше», звёзды, бюджет — календарь может подсветить день, где поиск с этими фильтрами пуст. Курорты, питание, звёзды — параметры каталога (`TOWNS`, `MEALS`, `STARS`), бюджет — проверка самой дешёвой цены дня | Следующая часть календаря, если владелец попросит |
| Часть 77 | Галочки поставщиков («Ещё параметры») календарь не учитывает (решение владельца части 75 «1. оставить»): цена дня может быть от снятого поставщика — он назван в подсказке дня | Не мешает / на решение владельца |
| Часть 77 | `byDate` отдаёт одну строку на дату: если самая дешёвая строка дня не продаётся (места в отеле «нет», рейс без мест при `FREIGHT=1`), день без цены, хотя поиск может найти тур дороже — серый день при непустом поиске | Проверить на живых данных; если встречается — второй запрос с группировкой 160 на такие дни |
| Часть 77 | Цена под числом — без обязательных доплат (поиск показывает их по варианту); переключателей «Только чартер» и «Прямой рейс», как у Tourvisor, нет | Если попросит владелец |
| Часть 77 | Курс сомов в кэше цен календаря — на момент запроса (до `search.cacheMinutes`) | Не мешает |
| Часть 77 | Кэш цен календаря — 5 минут (`search.cacheMinutes`), у дат вылета — 60; отдельная настройка срока (15–30 минут) уменьшила бы запросы поставщикам при повторных открытиях страницы | На решение владельца |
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
SHOTS_DIR=docs/superpowers/plans/2026-11-17-stage-10 node apps/admin/e2e/shots.ts 77-shots search-calendar --mock --widths=1440,390
SHOTS_DIR=docs/superpowers/plans/2026-11-17-stage-10 node apps/admin/e2e/shots.ts 77-shots search-form --mock --widths=1440,390
```

Выводы — в «Выводах применения».

- [ ] **Step 3: Коммит**

```bash
git add docs
git commit -m "docs: stage 10, part 77 — the calendar of the dates by the prices of the tours"
```

## Переносы

| Что | Куда |
| --- | --- |
| Живая проверка: Алматы → Китай, декабрь — календарь и поиск согласны; запросов на месяц; время ответа | Координатор после выкладки |
| Фильтры формы (курорты, отели, питание, звёзды, бюджет) в запросе календаря | Если попросит владелец |
| Галочки поставщиков в календаре | На решение владельца |
| День, чья самая дешёвая строка не продаётся | Проверить на живых данных |
| Доплаты в цене под числом; «Только чартер», «Прямой рейс» | Если попросит владелец |

## Выводы применения

- Номер части: перед началом и в конце (`git ls-tree origin/main …/2026-11-17-stage-10`, `origin/main` `42c8226`) последний — 75; 76 свободен.
- Задача 1 применена один раз: `STEP=1` — `search-panel.spec.ts`: `Tests  11 failed | 14 passed (25)` (`Cannot read properties of undefined (reading 'parse')` — схем `PanelDeparturePrices…` нет); `departure-prices.spec.ts`: `Error: Cannot find module './departure-prices.js'`, `Test Files  1 failed (1)`. `STEP=3` → `search-panel.spec.ts` 25 из 25; `departure-prices.spec.ts`, `departure-dates.spec.ts`, `empty-look.spec.ts` — `Test Files  3 passed (3)`, `Tests  33 passed (33)`; `departure-prices.int-spec.ts` на временном PostgreSQL 16 — `Tests  8 passed (8)`; типы `contracts` и `api` — без ошибок. Исправлено при применении (в коде и в блоках плана): eslint `no-unsafe-assignment` на `{ signal: expect.any(AbortSignal) }` — `as AbortSignal`; prettier перенёс подпись `#offers` и строки двух тестов. «План = дерево»: 8 файлов, 0 расхождений. Коммит `974ed36`.
- Задача 2 применена один раз: тест согласованности прошёл сразу — `Tests  1 passed (1)` (20 поисков и календарь, 6,4 с). Чтобы убедиться, что тест ловит расхождение, во временной правке календарь спрашивал ночи 1–30 вместо формы: тест упал (`the days of the calendar: expected [ '…-02', '…-04', …(4) ] to deeply equal [ '…-02', '…-09', …(3) ]` — подсвечен день 4-го с туром на 12 ночей); правка откачена. Коммит `b0af388`.
- Задача 3 применена один раз: `STEP=1` — `Test Files  4 failed (4)`, `Tests  5 failed | 19 passed (24)` (модуля `departure-days.js` нет; `departureNoteOf` отвечает `seats`, а не `kinds`; `departureAskOf is not a function`). `STEP=3` → исправлено при применении: `tsc` — `departure-dates.spec.ts(64,7): error TS2531: Object is possibly 'null'` (`?.kind`); тест страницы искал цену `getByText` — Testing Library сводит неразрывный пробел `1 250 $` к обычному, теперь `querySelector('[data-day-price]').textContent`; prettier — переносы в пяти файлах. Затем `apps/admin/src/search` и `search-page.spec.tsx`: `Test Files  8 passed (8)`, `Tests  112 passed (112)`; `typecheck` — без ошибок. По снимкам (задача 4) ячейка 46 px, цена 8 px обрезала «103 тыс. с» — стала 46 px, цена 8 px с межбуквенным −0,2 px (правка вошла в коммит задачи 3, `--amend`; решение 9 плана обновлено). «План = дерево» по всей ветке (рабочая копия от `42c8226`, задачи 1–4): 24 файла, 0 расхождений. Коммит `468a440`.
- Задача 4: документы (`STEP=1`, README — строка 77 в «Частях», «Часть 77» в «Итогах», шесть строк «Переносов»), затем проверки на всей ветке:
  - `pnpm test:unit` — `Test Files  444 passed (444)`, `Tests  4592 passed | 1 skipped (4593)`;
  - `pnpm typecheck` — без ошибок; `pnpm lint` — без замечаний; `pnpm format:check` — «All matched files use Prettier code style!»;
  - `pnpm build` — успешно (admin: «check-no-eval: 71 chunks load without new Function()», `search-page` 101,21 kB; api: Done);
  - интеграционные на PostgreSQL 16 во временной папке (`/tmp/pg76`, порт 55432, `uuidv7()` в `template1`, как в частях 65, 73–75; без `NODE_OPTIONS`/`NODE_EXTRA_CA_CERTS`/`SSL_CERT_FILE`/`NODE_PATH`): `departure-prices.int-spec.ts`, `calendar-agrees-with-search.int-spec.ts`, `departure-dates.int-spec.ts`, `search-api.int-spec.ts` — `Test Files  4 passed (4)`, `Tests  38 passed (38)`;
  - `bash scripts/e2e-smoke.sh` (та же база): `migrate: "applied":113`, `e2e exit: 0 4 passed`, `web exit: 0`, `error lines: 0`; база остановлена и удалена;
  - снимки (админка `vite --port 5273`, API — мок `search-mock.ts`, Алматы → Вьетнам): `search-calendar` и `search-form`, 1440 и 390 — везде `x=0 y=1`. `77-shots/search-calendar-1440.png`, `-390.png`: открыт «Вылет по», декабрь; дни с туром — светло-зелёные с ценой под числом (`964 $`, `1 149 $`, в сомах `99 тыс. с`, `103 тыс. с`), «мало мест» — жёлтые с ценой, «мест нет» — светло-красные без цены, вылеты без тура — серые (17, 31), дни следующего месяца, чьи цены ещё не спрошены, — в пунктирной рамке; на 390 календарь (7 × 46 px) помещается в экран. `77-shots/search-form-1440.png` — легенда под датами: «есть туры, под числом — цена от», «мало мест», «вылеты есть, туров под условия нет», «мест нет»; на 390 легенда ниже первого экрана (`search-form-390.png`).
- **Запросов к поставщику**: один на месяц на поставщика (месяц ≤ 31 день = `BY_DATE_MAX_DAYS`), при ошибке 101 — ещё два (половины). При выборе города и страны — текущий месяц (и следующий, когда до конца текущего меньше 10 дней — в 31-дневном месяце с 22-го): 1–2 запроса на поставщика, у Kompas и Crystal Bay вместе 2–4; каждый новый открытый месяц — ещё по одному; смена ночей или возрастов — заново по одному на каждый открытый месяц (через 400 мс тишины), повтор тех же условий в течение `search.cacheMinutes` — без запроса.
- Полный `pnpm check` не запускался: интеграционные тесты в этой среде целиком падают на PostgreSQL 16 (часть 65); полный прогон — CI. Живых запросов к поставщикам нет; `playwright install` не запускался.
- `apply-step.mjs` в среде нет — применение `apply-plan.mjs` (тот же смысл, что в частях 65, 73–75; вне репозитория).

## Исправление итоговой проверки

Замены внесены в код ветки и в текст плана (блоки use-search, departure-days, search-form, тесты). План заново не применялся.

- **Возврат во вкладку** (`refetchOnWindowFocus: false`, `refetchOnReconnect: false` у `useDeparturePrices` и `useDepartureDates`): тест страницы «does not ask the days of the calendar again by itself…» (время сдвинуто на 31 минуту, `focusManager` выключен и включён) — падает: `expected [ { …(4) }, { …(4) } ] to have a length of 1 but got 2`; после кода проходит.
- **Ответ прежних условий не красит дни** (`monthPricesOf`: `data === undefined || isPlaceholderData` → `loading`; `placeholderData`/`latestPricesOf` убраны из `useDeparturePrices`): `departure-days.spec.ts` — падает: `expected { state: 'shown', days: [ { …(6) } ] } to deeply equal { state: 'loading', days: [] }`; страница, смена «Ночей от» на 12 с задержанным ответом — падает: `expected null not to be null` (нет дня `data-day="pending"`); после кода оба проходят. Защита `isPlaceholderData` в `monthPricesOf` оставлена (случай теперь недостижим из хука).
- **Месяцы** (`OPENED_MONTHS_MAX = 2`, `slice(-OPENED_MONTHS_MAX)`): тест — календарь пролистан на 4 месяца, затем смена ночей; новых запросов не больше `firstMonths + OPENED_MONTHS_MAX` (первые месяцы всегда есть через `monthsToAsk`, показанный месяц — последний добавленный; вернувшись к выпавшему месяцу, менеджер добавляет его снова). Падает: `expected 5 to be less than or equal to 3`; проходит.
- **Ошибка 102** (`error.samoCode !== 102`): `departure-prices.spec.ts` — падает: `expected "vi.fn()" to be called 1 times, but got 3 times`; проходит (один вызов, `ok: false`).
- **Документы**: «ячейка 46 px, цена 8 px»; «пока грузятся цены новых условий — дни с пунктиром».
- **Повтор рядом (hedge)**: в `SupplierCallOptions` нет поля, отключающего повтор (у `SearchTour_CHECKIN` он снят внутренним `minTimeoutMs` адаптера); новое поле в транспорте не добавлялось — запись в «Переносах» (строка части 77) и вопрос владельцу о сроке кэша.


> Часть писалась под номером 76 и перенумерована координатором в 77 перед слиянием: номер 76 заняла параллельная сессия (`76-booking-links-for-list.md`).
