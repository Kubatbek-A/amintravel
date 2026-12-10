# Этап 10, часть 84 — все варианты отеля: выбранные отели и подгрузка при раскрытии карточки

> Порядок — `docs/superpowers/PROCESS.md`. Вид части решает координатор; автор предлагает «часть с итоговой проверкой»: меняется список вариантов (цены) поиска страницы и число запросов к поставщикам. Миграций нет, доступ и секреты не меняются, бот не затронут.

**Источник — два снимка владельца 2026-12-10 (после выкладки части 83).**

1. **Kompas**, форма поиска: Алматы → ОАЭ, вылет 13.01.2027–13.01.2027, ночей 5–5, 2 взрослых, выбран один отель «Al Maha Regency Hotel Suites* 2*», фильтры «есть места на рейсы» и «нет остановки продажи», «группировать результаты» выключено. В результатах много строк этого отеля, все зелёные (полоски мест в отеле зелёные): 1 103 USD ROOM ONLY Studio suite (Шарджа, Air Arabia), 1 148 USD ROOM ONLY Studio suite (Дубай, BLOCK: Flydubai), 1 179 BB Studio suite (Air Arabia), 1 224 BB Studio suite (Flydubai), 1 225 ROOM ONLY ONE BEDROOM SUITE (Air Arabia), 1 256 HB Studio suite (Air Arabia), 1 270 ROOM ONLY ONE BEDROOM SUITE (Flydubai), 1 300 HB Studio suite (Flydubai), 1 301 BB ONE BEDROOM SUITE (Air Arabia) и ниже ещё.
2. **Наша админка**, тот же поиск с тем же одним выбранным отелем: «Отелей: 1, вариантов: 1» — один вариант 1 103,27 USD, Studio suite, ROOM ONLY, чартер «AE: Шарджа из Алматы (Air Arabia)», пометки «Отель: есть · Рейс туда: есть · Обратно: есть». Под карточкой — «Найти больше туров».

**Вывод диагностики части 83:** «Kompas: строк пришло 1, показано 1, отброшено 0». Мы ничего не отбрасываем — мы просим у поставщика одну самую дешёвую строку: поиск выбранных отелей и «Найти больше туров» под отелем идут как поиск одного отеля (`options.hotel`) с `PARTITION_PRICE=160` (самая дешёвая цена отеля на каждую дату), обычный поиск — `32` (одна строка на отель). Kompas без группировки показывает каждый вариант (тур/рейс × питание × номер). Слова владельца: «зеленым вроде отображается мгновенное подтверждение. вот на компасе много вариантов а у нас только 1».

**Откуда код.** Текст написан сразу с полным кодом по `main` `36c685b` (последняя часть в `main` — 83); код отдельно не собирался. Применён один раз к рабочей ветке `claude/determined-mendel-z48lat` (перед началом `git merge --ff-only origin/main` — равна `main` `36c685b`), коммит на задачу.

## Что выяснено (код `main` `36c685b`)

- Форма страницы с выбранными отелями (`SearchPanelRequest.hotels`, до 10) → `panelOptionsOf` → `SearchOptions.hotel` с ключом `panel:…`; «Найти больше туров» под отелем (`POST /api/searches/:id/hotel-more`) → тот же `SearchService.search` с `hotel` = ключ карточки. Оба — без `forAi`. Поиск одного отеля бота (`find_hotel_tours`, `compare_departures` по комнатам) — тот же путь с `forAi: true`.
- `searchParams` (`samo-prices.ts`): со списком отелей и без `cheapestOfHotel` — `PARTITION_PRICE=160` = 128 (дата) + 32 (самая дешёвая цена отеля): **одна строка на отель и дату**. Поэтому и «Найти больше туров» на окне в один день давала одну строку — ту же, что уже была.
- Страницы: поиск страницы и поиск одного отеля читают первую страницу (`#more` без полосы `PageTurns` возвращает то, что пришло); «Найти больше туров» внизу (`panel.more`) — следующие страницы окон, до `PANEL_MORE_PAGES` = 24 запросов сверх предела.
- Пределы поиска не бота: `MANAGER_MAX_REQUESTS` = 6 запросов (меньше — если `search.maxRequestsPerSearch` меньше), `MANAGER_CONCURRENCY` = 2 окна на поставщика, окна по 7 дней (`SEARCH_WINDOW_DAYS`); срок — `search.deadlineSeconds` (90 с), следующие страницы не начинаются после 60 % срока (`LATER_PAGES_SHARE`).
- `search.hotelVariants` (12) — предел вариантов отеля **только для бота** (`HotelVariants.#results`, инструмент `get_hotel_variants`, группировка 63 на одну дату). На страницу он не действует: `SearchPanel.panel` читает до `SEARCH_PANEL_MAX_OFFERS` = 3 000 предложений поиска. Предел «Найти больше туров» был не в числе, а в группировке 160.
- Слияние «Найти больше туров» (`withHotelOffers`) **заменяло** варианты отеля вариантами нового поиска.

## Решения автора

1. **Код группировки — 191 = 128 + 63** (`SAMO_ALL_VARIANTS_GROUPING`): 63 — группировка перепроверки (отель 32 + питание 16 + тур 8 + размещение 4 + номер 2 + тип программы 1), проверена на живом Kompas (справочник, раздел 7, вопрос 10: «строка на вариант отеля»); 128 — дата начала тура, проверена в 128 и 160. Сумма кодов группирует по каждому из них (справочник, раздел 3 «Группировка»): строка на каждую комбинацию тура, питания, размещения, номера и типа программы **на каждую дату** — на окне в несколько дней строки не сворачиваются по датам. Ночи (64) не добавлены: этот код живьём не проверялся, а 255 («сумма всех кодов») справочник прямо называет непроверенной; при диапазоне ночей остаётся самая дешёвая строка варианта и даты, как было с 160 (перенос). `byTour` к 191 не прибавляется (тур уже в 63), без списка отелей 191 не спрашивается никогда (вся страна по вариантам — тысячи строк).
2. **Когда** — поиск страницы с выбранными отелями и «Найти больше туров» под отелем: `options.hotel` без `forAi` (`allVariants`). Бот (`forAi`) — как был: 160, первая страница, тот же ключ кэша. Ключ кэша поиска страницы с вариантами — свой (`all_variants`): поиск до выкладки (160) после неё из кэша не берётся.
3. **Страницы** — до `PANEL_HOTEL_PAGES` = 3 страниц по 100 строк на окно, одна за другой (`#hotelPages`): каждая — запрос из запаса поиска, не после 60 % срока, ошибка или пустая страница — окно оставляет прочитанное. Непрочитанные страницы считаются (`pagesOf`) и пишутся в статус поставщика (`SearchSupplierStatus.pagesUnread`, необязательное поле — только у такого поиска и только когда больше нуля); диагностика части 83 уже показывает «Прочитано страниц: X из Y» по тем же `pages` окон. Админка: у поиска выбранных отелей — предупреждение «Варианты выбранных отелей показаны не все (N): у поставщика есть ещё — сузьте даты.»; под карточкой после подгрузки — «Показаны не все варианты (N): у поставщика есть ещё — сузьте даты.».
4. **Запросы, худший случай** (10 отелей, окно в 2 недели, оба поставщика): `HOTELS` — один параметр на все 10 отелей, запрос на окно, а не на отель. Окон на поставщика 2 (7 дней, `MANAGER_CONCURRENCY`), 4 запроса первых страниц; следующие страницы — до 2 на окно (8), запас сверх предела 6 — `min(окна × 2, search.maxRequestsPerSearch − 6)` (по умолчанию 8); повторы узкого диапазона — из остатка предела 6 (2). Итого не больше 14 запросов при пределе настройки 80; одновременно у поставщика — 2 (страницы окна идут одна за другой); строк — не больше 3 × 100 × 4 = 1 200 (предел страницы — 3 000). Настройка `search.maxRequestsPerSearch` меньше 14 урезает страницы первыми: запросов никогда больше настройки. Число отправленных запросов — в статусе поставщика («Сводка», колонка запросов) и в журнале `search done` (`pages: read, unread` — теперь и у такого поиска).
5. **Подгрузка при раскрытии** (обычный поиск): первое раскрытие карточки рукой («Варианты (N)») запускает тот же запрос, что «Найти больше туров», один раз на отель и поиск (состояние — внутри результатов поиска, ключ — отель); при этом не больше `HOTEL_LOADS_AT_ONCE` = 2 одновременно, остальные ждут очереди (показывается «Загружаем все варианты отеля…»). **«Развернуть все» ничего не подгружает** — простое и безопасное для поставщика: 20 карточек — 20 поисков. У раскрытой так карточки — кнопка «Загрузить все варианты». Кнопка «Найти больше туров» под карточкой теперь «Обновить варианты» (повторный запрос; дублирующая кнопка не нужна, но обновить цены и места может быть нужно). Ошибка — тихая строка «Не удалось загрузить варианты отеля. …» (не красный блок) и «Повторить». У поиска выбранных отелей подгрузки нет: в нём уже все варианты; кнопка «Обновить варианты» остаётся.
6. **Слияние** (`withHotelOffers`): варианты поиска остаются, из подгруженных отбрасываются те же предложения (по `id`) и те же варианты (`variantKey`: поставщик, программа тура или рейс, номер, питание, размещение, дата, ночи, состав — без регистра); остальные добавляются; карточка отеля — новая. Сортировка вариантов в карточке — по цене, как была (`hotelCards`). Из двух одинаковых остаётся вариант поиска: его могли отметить «в подборку».
7. Пункт о зелёной подсветке отменён владельцем 2026-12-10 («не надо красить зеленым как в компамс»): вид строк вариантов не меняется, пометки «мгновенное подтверждение» нет.

## Global Constraints

1. После задачи — типы (`pnpm --filter @amin/contracts build`, `pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json`, `pnpm --filter @amin/admin typecheck`), тесты затронутых файлов. В конце части — `pnpm test:unit`, `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm build`; интеграционные затронутых файлов и `e2e-smoke.sh` — на временном PostgreSQL 16.
2. Поиск бота (`forAi`) не меняется: группировка, страницы, ключ кэша. Миграций нет. Живых запросов к поставщикам нет.

Инструменты применения: `T=/tmp/claude-0/s/524875595464/scratchpad/tools`, `P=docs/superpowers/plans/2026-11-17-stage-10/84-all-variants-of-a-hotel.md`, рабочая папка — корень ветки; `STEP=<шаг> node $T/apply-plan.mjs $P <задача> .`.

---

### Task 1: Контракты и адаптер SAMO — группировка всех вариантов, непрочитанные страницы

**Files:**
- Modify: `packages/contracts/src/search.ts`, `apps/api/src/suppliers/travel-supplier.ts`, `apps/api/src/suppliers/samo/samo-prices.ts`
- Tests: `packages/contracts/src/search.spec.ts`, `apps/api/src/suppliers/samo/samo-prices.spec.ts`

- [ ] **Step 1: Тесты**

#### Правка `packages/contracts/src/search.spec.ts`

Было:

```ts
  SearchResponseSchema,
} from './search.js';
```

Стало:

```ts
  SearchResponseSchema,
  SearchSupplierStatusSchema,
} from './search.js';
```

#### Правка `packages/contracts/src/search.spec.ts`

Было:

```ts
  it('pages the offers of a search from the first page, reading the query string', () => {
```

Стало:

```ts
  it('keeps the pages of the hotels named a supplier left unread (stage 10, part 84)', () => {
    const status = {
      supplier: 'kompas',
      name: 'Kompas',
      outcome: 'ok',
      requests: 3,
      offers: 300,
      narrowed: false,
      error: null,
      busy: false,
      skipReason: null,
    };

    expect(SearchSupplierStatusSchema.parse({ ...status, pagesUnread: 2 })).toEqual({
      ...status,
      pagesUnread: 2,
    });
    expect(SearchSupplierStatusSchema.parse(status)).toEqual(status);
    expect(SearchSupplierStatusSchema.safeParse({ ...status, pagesUnread: -1 }).success).toBe(
      false,
    );
  });

  it('pages the offers of a search from the first page, reading the query string', () => {
```

#### Правка `apps/api/src/suppliers/samo/samo-prices.spec.ts`

Было:

```ts
  recheckParams,
  SAMO_HOTEL_DATES_GROUPING,
```

Стало:

```ts
  recheckParams,
  SAMO_ALL_VARIANTS_GROUPING,
  SAMO_HOTEL_DATES_GROUPING,
```

#### Правка `apps/api/src/suppliers/samo/samo-prices.spec.ts`

Было:

```ts
    ).toMatchObject({ HOTELS: '123', PARTITION_PRICE: 40 });
  });
```

Стало:

```ts
    ).toMatchObject({ HOTELS: '123', PARTITION_PRICE: 40 });
  });

  it('asks every variant of each date of the hotels named of the page (stage 10, part 84)', () => {
    expect(SAMO_ALL_VARIANTS_GROUPING).toBe(128 + 63);
    expect(
      searchParams({ ...QUERY, hotelIds: ['16531'], allVariants: true }, 2, '2'),
    ).toMatchObject({ HOTELS: '16531', PARTITION_PRICE: 191, PRICEPAGE: 2 });
    // The tour is one of its groups already: nothing is added for it.
    expect(
      searchParams({ ...QUERY, hotelIds: ['16531'], allVariants: true, byTour: true }, 1, '2'),
    ).toMatchObject({ PARTITION_PRICE: 191 });
    // Never of a whole country: without hotels, the cheapest of each hotel as ever.
    expect(searchParams({ ...QUERY, allVariants: true }, 1, '2')).toMatchObject({
      PARTITION_PRICE: SAMO_SEARCH_GROUPING,
    });
  });
```

- [ ] **Step 2: Тесты падают**

```bash
pnpm exec vitest run packages/contracts/src/search.spec.ts apps/api/src/suppliers/samo/samo-prices.spec.ts
```

- [ ] **Step 3: Код**

#### Правка `packages/contracts/src/search.ts`

Было:

```ts
  busy: z.boolean(),
  skipReason: z.enum(SEARCH_SKIP_REASONS).nullable(),
});
export type SearchSupplierStatus = z.infer<typeof SearchSupplierStatusSchema>;
```

Стало:

```ts
  busy: z.boolean(),
  skipReason: z.enum(SEARCH_SKIP_REASONS).nullable(),
  /**
   * The pages of its answers left unread (stage 10, part 84: the search of the hotels named of the
   * page reads three pages of a window at most): absent — every page read, or not counted.
   */
  pagesUnread: z.int().min(0).optional(),
});
export type SearchSupplierStatus = z.infer<typeof SearchSupplierStatusSchema>;
```

#### Правка `apps/api/src/suppliers/travel-supplier.ts`

Было:

```ts
  byTour?: boolean;
  /** Departure dates, ISO `YYYY-MM-DD`, both ends included. */
```

Стало:

```ts
  byTour?: boolean;
  /**
   * With `hotelIds`: every variant of these hotels on each date — a row a tour, meal, placement,
   * room and type of program (SAMO: `PARTITION_PRICE=191`; stage 10, part 84: the hotels named of
   * the page and «Найти больше туров» of a hotel). Without `hotelIds` — not asked.
   */
  allVariants?: boolean;
  /** Departure dates, ISO `YYYY-MM-DD`, both ends included. */
```

#### Правка `apps/api/src/suppliers/samo/samo-prices.ts`

Было:

```ts
export const SAMO_TOUR_GROUPING = 8;
```

Стало:

```ts
export const SAMO_TOUR_GROUPING = 8;

/**
 * `PARTITION_PRICE` of the search of the hotels named of the page and of «Найти больше туров» of a
 * hotel (stage 10, part 84 — the owner, 2026-12-10: Al Maha Regency, 13.01.2027, 5 nights, Kompas
 * without «группировать результаты» lists nine rows and more, «у нас только 1»): the cheapest price
 * of each date (128) and of each combination of hotel, meal, tour, placement, room and program type
 * (63, the grouping of a recheck, checked live) — a row a variant of each date. The nights (64)
 * are no group of it: not checked live; a range of nights keeps the cheapest of a variant and date,
 * as 160 did.
 */
export const SAMO_ALL_VARIANTS_GROUPING = SAMO_DATES_GROUPING + SAMO_RECHECK_GROUPING;
```

#### Правка `apps/api/src/suppliers/samo/samo-prices.ts`

Было:

```ts
/** The parameters of a search for page `page` of a query, in currency `currencyId`. */
```

Стало:

```ts
/**
 * `PARTITION_PRICE` of a search (the codes above): every variant of the hotels named (191: the tour
 * is one of its groups); else the cheapest of each date, of each hotel and date of the hotels named,
 * or of each hotel — and of each tour too with `byTour`.
 */
function groupingOf(query: SupplierSearchQuery, named: boolean): number {
  if (query.allVariants === true && named) return SAMO_ALL_VARIANTS_GROUPING;
  const base =
    query.byDate === true
      ? SAMO_DATES_GROUPING
      : named && query.cheapestOfHotel !== true
        ? SAMO_HOTEL_DATES_GROUPING
        : SAMO_SEARCH_GROUPING;
  return base + (query.byTour === true ? SAMO_TOUR_GROUPING : 0);
}

/** The parameters of a search for page `page` of a query, in currency `currencyId`. */
```

#### Правка `apps/api/src/suppliers/samo/samo-prices.ts`

Было:

```ts
    PARTITION_PRICE:
      (query.byDate === true
        ? SAMO_DATES_GROUPING
        : hotels.length > 0 && query.cheapestOfHotel !== true
          ? SAMO_HOTEL_DATES_GROUPING
          : SAMO_SEARCH_GROUPING) + (query.byTour === true ? SAMO_TOUR_GROUPING : 0),
```

Стало:

```ts
    PARTITION_PRICE: groupingOf(query, hotels.length > 0),
```

Затем — типы и тесты задачи:

```bash
pnpm --filter @amin/contracts build
pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json
pnpm exec vitest run packages/contracts/src/search.spec.ts apps/api/src/suppliers apps/api/test/samo-adapter-search.spec.ts
```

- [ ] **Step 4: Коммит**

```bash
git add packages/contracts apps/api
git commit -m "feat(suppliers): stage 10, part 84 — every variant of each date of the hotels named (PARTITION_PRICE=191), the pages a supplier left unread"
```

### Task 2: Поиск — все варианты выбранных отелей и «Найти больше туров», до трёх страниц окна

**Files:**
- Modify: `apps/api/src/search/search-catalog.ts`, `apps/api/src/search/search.service.ts`
- Create: `apps/api/test/search-all-variants.int-spec.ts`

- [ ] **Step 1: Тест**

#### Файл `apps/api/test/search-all-variants.int-spec.ts`

```ts
import type { CountrySuppliers, KgsRates, SearchQuery } from '@amin/contracts';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { inArray } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { Db } from '../src/db/client.js';
import { DATABASE } from '../src/db/database.module.js';
import { searches, suppliers } from '../src/db/schema.js';
import { HotelLinks } from '../src/hotels/hotel-links.js';
import { HotelMatches } from '../src/hotels/hotel-matches.js';
import { KompasPages } from '../src/hotels/kompas-pages.js';
import { PriorityHotels } from '../src/priority-hotels/priority-hotels.js';
import { NO_STUDY } from '../src/search/offer-study.js';
import { SearchCatalog } from '../src/search/search-catalog.js';
import { SearchStore } from '../src/search/search-store.js';
import {
  type AiSearchResults,
  type SearchLogger,
  type SearchOptions,
  SearchService,
} from '../src/search/search.service.js';
import { SettingsService } from '../src/settings/settings.service.js';
import { SuppliersService } from '../src/suppliers/suppliers.service.js';
import { createTestApp } from './support/create-test-app.js';
import { type FakeSamoReply, FakeSamoServer } from './support/fake-samo-server.js';
import {
  clearSearchCatalog,
  daysFromToday,
  pricesAnswer,
  type ScriptedPrice,
  type SearchSuppliers,
  seedSearchCatalog,
} from './support/search-catalog.js';

const KOMPAS_TOKEN = 'fake-samo-token-variants-kompas';
const CRYSTAL_TOKEN = 'fake-samo-token-variants-crystal';

/** The settings a search reads, unless a test says otherwise; no cache; the rest — their defaults. */
interface SearchSettings {
  'search.cacheMinutes': number;
  'search.maxRequestsPerSearch': number;
  'search.supplierConcurrency': number;
  'search.priorityPlaces': number;
  'search.studyHotels': number;
  'business.kgsRates': KgsRates;
  'search.countrySuppliers': CountrySuppliers;
}
const DEFAULTS: SearchSettings = {
  'search.cacheMinutes': 0,
  'search.maxRequestsPerSearch': 80,
  'search.supplierConcurrency': 8,
  'search.priorityPlaces': 20,
  'search.studyHotels': 0,
  'business.kgsRates': { USD: 87.5 },
  'search.countrySuppliers': { main: 'Kompas', countries: '' },
};

const AIR_ARABIA = 'AE: Шарджа из Алматы (Air Arabia)';
const FLYDUBAI = 'AE: Дубай из Алматы (BLOCK: Flydubai)';
/**
 * The owner's photo of Kompas of 2026-12-10: Al Maha Regency Hotel Suites* 2*, 13.01.2027, 5
 * nights, 2 adults, «группировать результаты» off — the price, the meal, the room, the tour.
 */
const OWNER_ROWS: [number, string, string, string][] = [
  [1103.27, 'ROOM ONLY', 'Studio suite', AIR_ARABIA],
  [1148, 'ROOM ONLY', 'Studio suite', FLYDUBAI],
  [1179, 'BB', 'Studio suite', AIR_ARABIA],
  [1224, 'BB', 'Studio suite', FLYDUBAI],
  [1225, 'ROOM ONLY', 'ONE BEDROOM SUITE', AIR_ARABIA],
  [1256, 'HB', 'Studio suite', AIR_ARABIA],
  [1270, 'ROOM ONLY', 'ONE BEDROOM SUITE', FLYDUBAI],
  [1300, 'HB', 'Studio suite', FLYDUBAI],
  [1301, 'BB', 'ONE BEDROOM SUITE', AIR_ARABIA],
];
const AL_MAHA: ScriptedPrice[] = OWNER_ROWS.map(([price, meal, room, tour], at) => ({
  hotelKey: '1001',
  hotel: 'Al Maha Regency Hotel Suites*',
  price,
  star: '2*',
  fields: { id: `0xa${at}`, meal, room, tour, tourKey: tour === AIR_ARABIA ? '71' : '72' },
}));

/** Kompas: page PRICEPAGE of `total`, two variants of Al Maha a page, ids of their own. */
const paged = (params: Record<string, string>, total: number): FakeSamoReply => {
  const page = Number(params['PRICEPAGE'] ?? '1');
  const rows = (page <= total ? AL_MAHA.slice(0, 2) : []).map((row, at) => ({
    ...row,
    price: row.price + page * 100,
    fields: { ...row.fields, id: `0x${params['CHECKIN_BEG']}-${page}-${at}` },
  }));
  const { json } = pricesAnswer(params, rows) as {
    json: { SearchTour_PRICES: Record<string, unknown> };
  };
  return {
    json: { SearchTour_PRICES: { ...json.SearchTour_PRICES, pager: { current: page, total } } },
  };
};

/**
 * Every variant of the hotels named of the page (stage 10, part 84 — the owner, 2026-12-10: Kompas
 * lists nine rows of Al Maha Regency and more, «у нас только 1»): the search of the hotels of the
 * form and «Найти больше туров» of a hotel ask `PARTITION_PRICE=191` and read three pages of a
 * window at most, within the limit of requests; the bot's search of one hotel is as it was.
 */
describe('every variant of the hotels named of the page (stage 10, part 84)', () => {
  let kompasFake: FakeSamoServer;
  let crystalFake: FakeSamoServer;
  let app: NestFastifyApplication;
  let db: Db;
  let ids: SearchSuppliers;
  const lines: { fields: Record<string, unknown>; message: string }[] = [];
  const logger: SearchLogger = {
    info: (fields, message) => lines.push({ fields, message }),
    warn: (fields, message) => lines.push({ fields, message }),
    error: (fields, message) => lines.push({ fields, message }),
  };
  const searchIds: string[] = [];

  const serviceWith = (changed: Partial<SearchSettings> = {}) => {
    const values: SearchSettings = { ...DEFAULTS, ...changed };
    const stub = {
      get: (key: keyof SearchSettings) => Promise.resolve(values[key]),
    } as unknown as Pick<SettingsService, 'get'>;
    return new SearchService(
      app.get(SuppliersService),
      app.get(SearchCatalog),
      app.get(SearchStore),
      stub,
      logger,
      5_000,
      app.get(HotelMatches),
      app.get(KompasPages),
      app.get(HotelLinks),
      app.get(PriorityHotels),
      NO_STUDY,
    );
  };
  const queryOn = (from: number, days: number): SearchQuery => ({
    departure: 'Бишкек',
    country: 'Турция',
    resorts: [],
    checkIn: { from: daysFromToday(from), to: daysFromToday(from + days - 1) },
    nights: { from: 5, to: 5 },
    adults: 2,
    childrenAges: [],
    meals: [],
    stars: [],
  });
  /** The hotels named of the form at Kompas: Al Maha (1001), and as many others as `count`. */
  const named = (count = 1): NonNullable<SearchOptions['hotel']> => {
    const external = Array.from({ length: count }, (_, at) => String(1001 + at));
    return {
      key: `panel:${external.map((id) => `${ids.kompas}:${id}`).join(',')}`,
      at: external.map((hotelExternalId) => ({ supplierId: ids.kompas, hotelExternalId })),
    };
  };
  const search = async (
    query: SearchQuery,
    options: SearchOptions,
    changed: Partial<SearchSettings> = {},
  ): Promise<AiSearchResults> => {
    const found = await serviceWith(changed).search(query, options);
    if (found.kind !== 'results') throw new Error(`expected results, got ${found.kind}`);
    searchIds.push(found.searchId);
    return found;
  };
  const priceRequests = () =>
    kompasFake.requests.filter((one) => one.action === 'SearchTour_PRICES');
  const pagesAsked = () =>
    priceRequests()
      .map((one) => one.params['PRICEPAGE'])
      .sort();
  const searchDone = () => lines.find((line) => line.message === 'search done')?.fields ?? {};
  const reset = () => {
    kompasFake.reset();
    crystalFake.reset();
    lines.length = 0;
    kompasFake.reply('SearchTour_PRICES', (params) => pricesAnswer(params, AL_MAHA));
    crystalFake.reply('SearchTour_PRICES', (params) => pricesAnswer(params, []));
  };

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
    reset();
  });

  afterEach(reset);

  afterAll(async () => {
    if (searchIds.length > 0) await db.delete(searches).where(inArray(searches.id, searchIds));
    await clearSearchCatalog(db, ids);
    await app.close();
    await kompasFake.close();
    await crystalFake.close();
  });

  it('asks every variant of each date of the hotels named and keeps each: the nine rows of Al Maha', async () => {
    const found = await search(queryOn(40, 1), { hotel: named() });

    expect(
      priceRequests().map((one) => [
        one.params['HOTELS'],
        one.params['PARTITION_PRICE'],
        one.params['PRICEPAGE'],
      ]),
    ).toEqual([['1001', '191', '1']]);
    expect(found.total).toBe(9);
    const offers = await app.get(SearchStore).page(found.searchId, 1, 100);
    expect(offers.map((offer) => [offer.price, offer.meal, offer.room])).toEqual(
      OWNER_ROWS.map(([price, meal, room]) => [price, meal, room]),
    );
    expect(found.suppliers).toHaveLength(1);
    expect(found.suppliers[0]).not.toHaveProperty('pagesUnread');
  });

  it('reads three pages of a window at most and tells the pages it left unread', async () => {
    kompasFake.reply('SearchTour_PRICES', (params) => paged(params, 5));

    const found = await search(queryOn(40, 1), { hotel: named() });

    // The three pages and the cheapest of each hotel and date once more (the pages left unread).
    expect(pagesAsked()).toEqual(['1', '1', '2', '3']);
    expect(found.total).toBe(6);
    expect(found.partial).toBe(false);
    expect(found.suppliers[0]).toMatchObject({
      supplier: 'kompas',
      outcome: 'ok',
      requests: 4,
      pagesUnread: 2,
    });
    expect(searchDone()).toMatchObject({ pages: [{ supplier: 'kompas', read: 3, unread: 2 }] });
  });

  it('asks the cheapest of each hotel and date when pages are left unread: no hotel is lost', async () => {
    const other: ScriptedPrice = { hotelKey: '1002', hotel: 'Cuu Long*', price: 900, star: '3*' };
    kompasFake.reply('SearchTour_PRICES', (params) =>
      params['PARTITION_PRICE'] === '160' ? pricesAnswer(params, [other]) : paged(params, 5),
    );

    const found = await search(queryOn(40, 1), { hotel: named(2) });

    expect(priceRequests().map((one) => one.params['PARTITION_PRICE'])).toContain('160');
    const offers = await app.get(SearchStore).page(found.searchId, 1, 100);
    expect(offers.map((offer) => offer.hotelName)).toContain('Cuu Long*');
    expect(found.suppliers[0]).toMatchObject({ requests: 4, pagesUnread: 2 });
  });

  it('asks the suppliers anew when told to, whatever the cache holds («Обновить варианты»)', async () => {
    const cached = { 'search.cacheMinutes': 5 };
    const query = queryOn(70, 1);

    await search(query, { hotel: named() }, cached);
    const first = priceRequests().length;
    await search(query, { hotel: named() }, cached);
    expect(priceRequests()).toHaveLength(first);

    await search(query, { hotel: named(), fresh: true }, cached);
    expect(priceRequests()).toHaveLength(first * 2);
  });

  it('stops at the last page the supplier counts', async () => {
    kompasFake.reply('SearchTour_PRICES', (params) => paged(params, 2));

    const found = await search(queryOn(40, 1), { hotel: named() });

    expect(pagesAsked()).toEqual(['1', '2']);
    expect(found.suppliers[0]).not.toHaveProperty('pagesUnread');
  });

  it('keeps within the limit of requests: ten hotels over a fortnight, then a limit of three', async () => {
    kompasFake.reply('SearchTour_PRICES', (params) => paged(params, 9));

    const found = await search(queryOn(40, 14), { hotel: named(10) });

    // Two windows of a week, one request each for the ten hotels, three pages each, and the
    // cheapest of each hotel and date once more (the pages left unread).
    expect(priceRequests().map((one) => one.params['HOTELS'])).toEqual(
      Array.from({ length: 8 }, () => '1001,1002,1003,1004,1005,1006,1007,1008,1009,1010'),
    );
    expect(pagesAsked()).toEqual(['1', '1', '1', '1', '2', '2', '3', '3']);
    expect(found.suppliers[0]).toMatchObject({ requests: 8, pagesUnread: 12 });

    reset();
    kompasFake.reply('SearchTour_PRICES', (params) => paged(params, 9));
    const narrow = await search(
      queryOn(60, 14),
      { hotel: named(10) },
      { 'search.maxRequestsPerSearch': 3 },
    );

    // The one request left goes to the cheapest of each hotel and date, not to a page.
    expect(priceRequests()).toHaveLength(3);
    expect(narrow.suppliers[0]).toMatchObject({ requests: 3, pagesUnread: 16 });
  });

  it('leaves the bot’s search of one hotel as it was: the cheapest of each date, the first page', async () => {
    kompasFake.reply('SearchTour_PRICES', (params) => paged(params, 5));

    const found = await search(queryOn(40, 1), { forAi: true, hotel: named() });

    expect(priceRequests().map((one) => one.params['PARTITION_PRICE'])).toEqual(['160']);
    expect(pagesAsked()).toEqual(['1']);
    expect(found.suppliers[0]).not.toHaveProperty('pagesUnread');
    expect(searchDone()).not.toHaveProperty('pages');
  });
});
```

- [ ] **Step 2: Тест падает** (на временном PostgreSQL 16)

```bash
pnpm exec vitest run --project 'api (integration)' apps/api/test/search-all-variants.int-spec.ts
```

- [ ] **Step 3: Код**

#### Правка `apps/api/src/search/search-catalog.ts`

Было:

```ts
  /** The flight the customer asked for (stage 10, part 34b): an offer not of it is dropped. */
  flight?: FlightAsk;
}
```

Стало:

```ts
  /** The flight the customer asked for (stage 10, part 34b): an offer not of it is dropped. */
  flight?: FlightAsk;
  /**
   * Every variant of the hotels asked (stage 10, part 84: SupplierSearchQuery.allVariants): the
   * hotels named of the page and «Найти больше туров» of a hotel.
   */
  allVariants?: boolean;
}
```

#### Правка `apps/api/src/search/search.service.ts`

Было:

```ts
/** The later pages «Найти больше туров» reads at most, beyond the windows (stage 10, part 45). */
export const PANEL_MORE_PAGES = 24;
```

Стало:

```ts
/** The later pages «Найти больше туров» reads at most, beyond the windows (stage 10, part 45). */
export const PANEL_MORE_PAGES = 24;

/**
 * The pages of a window the search of the hotels named of the page reads at most (stage 10, part
 * 84 — the owner, 2026-12-10: «на компасе много вариантов а у нас только 1»): every variant of the
 * hotels, a hundred rows a page at Kompas; the pages beyond are told (`pagesUnread`), and the page
 * asks to narrow the dates.
 */
export const PANEL_HOTEL_PAGES = 3;
```

#### Правка `apps/api/src/search/search.service.ts`

Было:

```ts
  /** «Найти больше туров» (stage 10, part 45): the later pages within PANEL_MORE_PAGES requests. */
  morePages: boolean;
```

Стало:

```ts
  /** «Найти больше туров» (stage 10, part 45): the later pages within PANEL_MORE_PAGES requests. */
  morePages: boolean;
  /**
   * The requests beyond the limit of the search the later pages of the hotels named may take
   * (stage 10, part 84): what `search.maxRequestsPerSearch` leaves above it; 0 — none beyond it.
   */
  hotelPages: number;
```

#### Правка `apps/api/src/search/search.service.ts`

Было:

```ts
    const agencyAsked = options.forAi === true && options.hotel === undefined;
```

Стало:

```ts
    const agencyAsked = options.forAi === true && options.hotel === undefined;
    // Every variant of the hotels named (stage 10, part 84 — the owner, 2026-12-10: «на компасе
    // много вариантов а у нас только 1»): the page's search of the hotels of the form and «Найти
    // больше туров» of a hotel ask a row a tour, meal, placement, room and type of program of each
    // date, and read PANEL_HOTEL_PAGES of a window; a key of their own in the cache. The bot's
    // search of one hotel — its cheapest of each date, the first page, as before.
    const allVariants = options.hotel !== undefined && options.forAi !== true;
```

#### Правка `apps/api/src/search/search.service.ts`

Было:

```ts
      // What the panel's page asks besides the request (stage 10, part 45).
      panelKey(options.panel),
    );
```

Стало:

```ts
      // What the panel's page asks besides the request (stage 10, part 45); every variant of the
      // hotels named (stage 10, part 84).
      [...panelKey(options.panel), ...(allVariants ? ['all_variants'] : [])],
    );
```

#### Правка `apps/api/src/search/search.service.ts`

Было:

```ts
    const asked = plans.filter((plan) => plan.skipReason === undefined);
```

Стало:

```ts
    const asked = plans.filter((plan) => plan.skipReason === undefined);
    if (allVariants) for (const plan of asked) plan.allVariants = true;
```

#### Правка `apps/api/src/search/search.service.ts`

Было:

```ts
        morePages: options.panel?.more === true && !byDays,
```

Стало:

```ts
        morePages: options.panel?.more === true && !byDays,
        hotelPages: allVariants ? Math.max(0, limitSet - limit) : 0,
```

#### Правка `apps/api/src/search/search.service.ts`

Было:

```ts
    const statuses = [
      ...plans.map((one) =>
        statusOf(
          one,
          outcomes.find((outcome) => outcome.plan === one),
          kept.get(one.supplier.id) ?? 0,
        ),
      ),
```

Стало:

```ts
    const statuses = [
      ...plans.map((one) => {
        const outcome = outcomes.find((found) => found.plan === one);
        const status = statusOf(one, outcome, kept.get(one.supplier.id) ?? 0);
        // The pages of the hotels named left unread (stage 10, part 84): the page says so.
        return allVariants && outcome !== undefined ? withPagesUnread(status, outcome) : status;
      }),
```

#### Правка `apps/api/src/search/search.service.ts`

Было:

```ts
        ...(byDays ? { pages: outcomes.map(pagesOf) } : {}),
```

Стало:

```ts
        // Of the hotels named of the page too (stage 10, part 84).
        ...(byDays || allVariants ? { pages: outcomes.map(pagesOf) } : {}),
```

#### Правка `apps/api/src/search/search.service.ts`

Было:

```ts
    const spare = {
      left:
        Math.max(0, limit - own.reduce((sum, one) => sum + one.windows.length, 0)) +
        (asks.morePages ? PANEL_MORE_PAGES : 0),
    };
```

Стало:

```ts
    const windowsAsked = own.reduce((sum, one) => sum + one.windows.length, 0);
    const spare = {
      left:
        Math.max(0, limit - windowsAsked) +
        (asks.morePages ? PANEL_MORE_PAGES : 0) +
        // The later pages of the hotels named (stage 10, part 84): PANEL_HOTEL_PAGES - 1 of a window
        // and one request of the cheapest of each hotel and date.
        Math.min(asks.hotelPages, windowsAsked * PANEL_HOTEL_PAGES),
    };
```

#### Правка `apps/api/src/search/search.service.ts`

Было:

```ts
          own[at]!.charters,
        );
        // The page shows who has answered while the search runs (stage 10, part 45).
```

Стало:

```ts
          own[at]!.charters,
          one.allVariants === true ? asks.pagesUntil : undefined,
        );
        // The page shows who has answered while the search runs (stage 10, part 45).
```

#### Правка `apps/api/src/search/search.service.ts`

Было:

```ts
   * hotels of the groups not yet decided are kept from them.
   */
  async #askSupplier(
```

Стало:

```ts
   * hotels of the groups not yet decided are kept from them. Stage 10, part 84 (`hotelPagesUntil`):
   * every variant of the hotels named of the page — the later pages of each window (#hotelPages).
   */
  async #askSupplier(
```

#### Правка `apps/api/src/search/search.service.ts`

Было:

```ts
    charters?: { ids: readonly string[]; dates: readonly string[] },
  ): Promise<SupplierOutcome> {
```

Стало:

```ts
    charters?: { ids: readonly string[]; dates: readonly string[] },
    hotelPagesUntil?: number,
  ): Promise<SupplierOutcome> {
```

#### Правка `apps/api/src/search/search.service.ts`

Было:

```ts
            return this.#more(plan, query, answer, ranges[at]!, lanes[at], deadline, hotelIds);
          }),
```

Стало:

```ts
            const read = await this.#more(
              plan,
              query,
              answer,
              ranges[at]!,
              lanes[at],
              deadline,
              hotelIds,
            );
            // Every variant of the hotels named (stage 10, part 84): the next pages of the window.
            return lanes[at] === undefined && hotelPagesUntil !== undefined
              ? this.#hotelPages(
                  plan,
                  query,
                  read,
                  ranges[at]!,
                  spare,
                  deadline,
                  hotelPagesUntil,
                  hotelIds,
                )
              : read;
          }),
```

#### Правка `apps/api/src/search/search.service.ts`

Было:

```ts
    return outcome;
  }

  async #request(
```

Стало:

```ts
    return outcome;
  }

  /**
   * The later pages of a window of the search of the hotels named of the page (stage 10, part 84):
   * page 2 to PANEL_HOTEL_PAGES at most of those the supplier counts, of the range the window was
   * last asked, one after another; each takes a request of the spare (none left — no more) and
   * starts before `until` (LATER_PAGES_SHARE of the deadline). A page failed or empty — the window
   * keeps what it read; the pages beyond are counted unread (pagesOf, `pagesUnread`). Pages left
   * unread — one request more, the cheapest of each hotel and date (a request kept for it).
   */
  async #hotelPages(
    plan: SupplierPlan,
    query: SearchQuery,
    got: RequestOutcome,
    range: RequestRange,
    spare: { left: number },
    deadline: AbortSignal,
    until: number,
    hotelIds?: readonly string[],
  ): Promise<RequestOutcome> {
    const total = got.error === undefined ? (got.pages?.total ?? 1) : 1;
    const asked = got.narrowed ? (narrowRange(range) ?? range) : range;
    let outcome = got;
    // A request kept for the cheapest of each hotel and date (below), before the pages take the
    // spare: a window with pages beyond those read keeps one, or the fix would fail when needed.
    const kept = total > PANEL_HOTEL_PAGES && spare.left > 0;
    if (kept) spare.left -= 1;
    for (let page = 2; page <= Math.min(total, PANEL_HOTEL_PAGES); page += 1) {
      if (spare.left === 0 || deadline.aborted || performance.now() >= until) break;
      spare.left -= 1;
      const next = await this.#request(
        plan,
        query,
        asked,
        deadline,
        hotelIds,
        false,
        false,
        false,
        page,
      );
      outcome = { ...outcome, requests: outcome.requests + 1 };
      if (next.error !== undefined) break;
      outcome = {
        ...outcome,
        offers: [...outcome.offers, ...next.offers],
        pages: { current: page, total },
        // The rows left out and a `searchKey` of both pages (stage 10, part 83).
        ...bothRows(outcome, next),
      };
      if (next.offers.length === 0) break;
    }
    // Pages left unread (stage 10, part 84, review): the cheapest of each hotel and date (160) once
    // more, so no hotel or date of the window is lost behind the cheaper variants of the others.
    const unread = (outcome.pages?.current ?? 1) < total;
    if (unread && !deadline.aborted && (kept || spare.left > 0)) {
      if (!kept) spare.left -= 1;
      const cheapest = await this.#request(
        { ...plan, allVariants: false },
        query,
        asked,
        deadline,
        hotelIds,
      );
      outcome = { ...outcome, requests: outcome.requests + 1 };
      if (cheapest.error === undefined) {
        const at = (offer: SupplierOffer) => `${offer.hotelExternalId}|${offer.checkIn}`;
        const seen = new Set(outcome.offers.map(at));
        outcome = {
          ...outcome,
          offers: [...outcome.offers, ...cheapest.offers.filter((offer) => !seen.has(at(offer)))],
          ...bothRows(outcome, cheapest),
        };
      }
    } else if (kept) {
      spare.left += 1;
    }
    return outcome;
  }

  async #request(
```

#### Правка `apps/api/src/search/search.service.ts`

Было:

```ts
          ...(plan.byTour === true ? { byTour: true } : {}),
        },
        page,
```

Стало:

```ts
          ...(plan.byTour === true ? { byTour: true } : {}),
          // Every variant of the hotels named (stage 10, part 84).
          ...(plan.allVariants === true ? { allVariants: true } : {}),
        },
        page,
```

#### Правка `apps/api/src/search/search.service.ts`

Было:

```ts
  return { supplier: outcome.plan.supplier.code, read, unread };
}
```

Стало:

```ts
  return { supplier: outcome.plan.supplier.code, read, unread };
}

/** A status with the pages of its windows left unread (stage 10, part 84), when there are. */
function withPagesUnread(
  status: SearchSupplierStatus,
  outcome: SupplierOutcome,
): SearchSupplierStatus {
  const { unread } = pagesOf(outcome);
  return unread > 0 ? { ...status, pagesUnread: unread } : status;
}
```

Затем — типы и тесты задачи:

```bash
pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json
pnpm exec vitest run apps/api/src/search apps/api/src/suppliers
pnpm exec vitest run --project 'api (integration)' apps/api/test/search-all-variants.int-spec.ts apps/api/test/search.int-spec.ts apps/api/test/search-panel.int-spec.ts apps/api/test/search-pages.int-spec.ts
```

- [ ] **Step 4: Коммит**

```bash
git add apps/api
git commit -m "feat(search): stage 10, part 84 — every variant of the hotels named and of «Найти больше туров», three pages of a window, the pages left unread told"
```

### Task 3: Админка — подгрузка вариантов при раскрытии, слияние без потерь

**Files:**
- Modify: `apps/admin/src/search/panel-model.ts`, `apps/admin/src/search/hotel-card.tsx`, `apps/admin/src/search/search-results.tsx`, `apps/admin/src/pages/search-page.tsx`, `apps/admin/src/i18n/ru.ts`
- Tests: `apps/admin/src/search/panel-model.spec.ts`, `apps/admin/src/pages/search-page.spec.tsx`
- Create: `apps/admin/src/pages/search-variants.spec.tsx`

- [ ] **Step 1: Тесты**

#### Правка `apps/admin/src/search/panel-model.spec.ts`

Было:

```ts
  chargesToAsk,
  hotelCards,
  NO_FILTERS,
  shownPrice,
  supplierSummary,
  withHotelOffers,
} from './panel-model.js';
```

Стало:

```ts
  chargesToAsk,
  hasUnreadPages,
  hotelCards,
  NO_FILTERS,
  shownPrice,
  supplierSummary,
  variantKey,
  withHotelOffers,
} from './panel-model.js';
```

#### Правка `apps/admin/src/search/panel-model.spec.ts`

Было:

```ts
describe('«Найти больше туров» of one hotel (stage 10, part 45)', () => {
  it('puts every variant of the hotel in place of those of the search', () => {
    const more = {
      hotels: [hotel('k:lotus', { name: 'Ttc Lotus', rating: 8.4 })],
      offers: [offer(7, { price: 1800, priceKgs: 157_500 }), offer(8, { hotelKey: 'other' })],
    };

    const merged = withHotelOffers(PANEL, 'k:lotus', more);

    expect(merged.offers.map((one) => one.id)).toEqual([id(4), id(7)]);
    expect(withHotelOffers(PANEL, 'k:lotus', { hotels: [], offers: [] })).toBe(PANEL);
  });
});
```

Стало:

```ts
describe('every variant of one hotel under its card (stage 10, parts 45 and 84)', () => {
  it('adds the variants loaded to those of the search, the same tour of the search kept once', () => {
    const more = {
      hotels: [hotel('k:lotus', { name: 'Ttc Lotus', rating: 9.1 })],
      offers: [
        // The search's own offer again, and its variant under another id (any letter case).
        offer(1, { price: 1909, priceKgs: 167_038 }),
        offer(7, { price: 1950, room: ' SUPERIOR ', meal: 'bb' }),
        offer(8, { price: 2350, room: 'Family Suite' }),
        offer(9, { price: 1800, hotelKey: 'other' }),
      ],
    };

    const merged = withHotelOffers(PANEL, 'k:lotus', more);

    expect(merged.offers.map((one) => one.id)).toEqual([id(1), id(2), id(3), id(4), id(8)]);
    expect(merged.hotels.find((one) => one.key === 'k:lotus')?.rating).toBe(9.1);
    expect(withHotelOffers(PANEL, 'k:lotus', { hotels: [], offers: [] })).toBe(PANEL);
  });

  it('tells a variant by its supplier, flight, room, meal, placement, date, nights and party', () => {
    const base = offer(1);

    expect(variantKey(offer(2, { room: 'superior ', meal: ' bb' }))).toBe(variantKey(base));
    for (const other of [
      offer(2, { supplier: 'crystalbay' }),
      offer(2, { program: 'VN: Фукуок из Бишкека (GDS)' }),
      offer(2, { room: 'Deluxe' }),
      offer(2, { meal: 'HB' }),
      offer(2, { placement: '2ADL+EXB' }),
      offer(2, { checkIn: '2027-01-20' }),
      offer(2, { nights: 8 }),
      offer(2, { childrenAges: [5] }),
    ]) {
      expect(variantKey(other)).not.toBe(variantKey(base));
    }
  });

  it('tells a supplier that left pages of the hotels named unread', () => {
    expect(hasUnreadPages(PANEL.suppliers)).toBe(false);
    expect(hasUnreadPages([status('kompas', { pagesUnread: 0 })])).toBe(false);
    expect(hasUnreadPages([status('kompas'), status('crystalbay', { pagesUnread: 2 })])).toBe(true);
  });
});
```

#### Правка `apps/admin/src/pages/search-page.spec.tsx`

Было:

```ts
  it('finds every variant of one hotel under its card', async () => {
    const api = signedIn();
    answers(api);
    const extra = panelOffer(offer(9, { price: 1800, priceKgs: 1800 * 87.5, room: 'Bungalow' }));
    api.on('POST', `/searches/${SEARCH_ID}/hotel-more`, {
      status: 200,
      body: { ...PANEL, searchId: MORE_ID, offers: [...PANEL.offers.slice(0, 2), extra] },
    });
    const { user } = renderApp('/search');
    const card = within(await searchVietnam(user));
    await user.click(card.getByRole('button', { name: 'Показать варианты: Ttc Lotus' }));

    await user.click(card.getByRole('button', { name: 'Найти больше туров' }));

    expect(await card.findByText('Bungalow')).toBeInTheDocument();
```

Стало:

```ts
  it('finds every variant of one hotel under its card at its first opening (stage 10, part 84)', async () => {
    const api = signedIn();
    answers(api);
    const extra = panelOffer(offer(9, { price: 1800, priceKgs: 1800 * 87.5, room: 'Bungalow' }));
    api.on('POST', `/searches/${SEARCH_ID}/hotel-more`, {
      status: 200,
      body: { ...PANEL, searchId: MORE_ID, offers: [...PANEL.offers.slice(0, 2), extra] },
    });
    const { user } = renderApp('/search');
    const card = within(await searchVietnam(user));

    await user.click(card.getByRole('button', { name: 'Показать варианты: Ttc Lotus' }));

    expect(await card.findByText('Bungalow')).toBeInTheDocument();
```

#### Правка `apps/admin/src/pages/search-page.spec.tsx`

Было:

```ts
    await user.click(card.getByRole('button', { name: 'Показать варианты: Ttc Lotus' }));

    await user.click(card.getByRole('button', { name: 'Найти больше туров' }));

    await card.findByText('Bungalow');
```

Стало:

```ts
    await user.click(card.getByRole('button', { name: 'Показать варианты: Ttc Lotus' }));

    await card.findByText('Bungalow');
```

#### Правка `apps/admin/src/pages/search-page.spec.tsx`

Было:

```ts
    await user.click(card.getByRole('button', { name: 'Показать варианты: Ttc Lotus' }));

    await user.click(card.getByRole('button', { name: 'Найти больше туров' }));

    await vi.waitFor(() =>
      expect(requests(api, `POST /api/searches/${SEARCH_ID}/hotel-more`)).toHaveLength(1),
    );
```

Стало:

```ts
    await user.click(card.getByRole('button', { name: 'Показать варианты: Ttc Lotus' }));

    await vi.waitFor(() =>
      expect(requests(api, `POST /api/searches/${SEARCH_ID}/hotel-more`)).toHaveLength(1),
    );
```

#### Файл `apps/admin/src/pages/search-variants.spec.tsx`

```tsx
import type {
  OfferSummary,
  PanelHotel,
  PanelOffer,
  SearchPanelResponse,
  SearchResults,
  SearchSupplierStatus,
} from '@amin/contracts';
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { bishkekDate } from '../search/search-form-values.js';
import { type FetchMock, type MockResponse, mockFetch } from '../test/fetch-mock.js';
import { MANAGER, renderApp } from '../test/render-app.js';

/*
 * Every variant of a hotel (stage 10, part 84 — the owner, 2026-12-10: Kompas without grouping
 * lists a row a tour, meal and room of Al Maha Regency, «вот на компасе много вариантов а у нас
 * только 1»): loaded at the first opening of a card by hand, once, two hotels at a time, never by
 * «Развернуть все»; a failure quiet with «Повторить»; a search of the hotels named has them all
 * and says when the supplier has more. The look of a row of the variants is as it was (the owner,
 * 2026-12-10: «не надо красить зеленым как в компамс»).
 */

/** A manager without the admin role: the rows of the answers of part 83 are not asked. */
const STAFF = { ...MANAGER, id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d11', role: 'manager' } as const;
const SEARCH_ID = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f00';
const MORE_ID = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e00';
const CHECK_IN = bishkekDate(30);
const AL_MAHA = 'k:almaha';
const AL_MAHA_NAME = 'Al Maha Regency Hotel Suites*';
const AIR_ARABIA = 'AE: Шарджа из Алматы (Air Arabia)';
const FLYDUBAI = 'AE: Дубай из Алматы (BLOCK: Flydubai)';

const id = (n: number) => `019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f${String(n).padStart(2, '0')}`;

const summary = (n: number): OfferSummary => ({
  id: id(n),
  supplier: 'kompas',
  hotel: AL_MAHA_NAME,
  resort: 'Sharjah',
  stars: 2,
  category: '2*',
  room: 'Studio suite',
  meal: 'ROOM ONLY',
  checkIn: CHECK_IN,
  nights: 5,
  adults: 2,
  childrenAges: [],
  price: 1103.27,
  currency: 'USD',
  priceKgs: null,
  kgsRate: null,
  hotelAvailability: 'yes',
  flightThere: 'yes',
  flightBack: 'yes',
  instantConfirmation: null,
  hotelLink: null,
  tourLink: null,
});

const variant = (n: number, fields: Partial<PanelOffer> = {}): PanelOffer => ({
  ...summary(n),
  hotelKey: AL_MAHA,
  flightKind: 'charter',
  program: AIR_ARABIA,
  flight: null,
  mealClass: 'room_only',
  charges: null,
  placement: null,
  childBed: null,
  ...fields,
});

/** The owner's photo of Kompas of 2026-12-10: nine rows of Al Maha Regency, cheapest first. */
const NINE: PanelOffer[] = [
  variant(11),
  variant(12, { price: 1148, program: FLYDUBAI }),
  variant(13, { price: 1179, meal: 'BB', mealClass: 'breakfast' }),
  variant(14, { price: 1224, meal: 'BB', mealClass: 'breakfast', program: FLYDUBAI }),
  variant(15, { price: 1225, room: 'ONE BEDROOM SUITE' }),
  variant(16, { price: 1256, meal: 'HB', mealClass: 'half_board' }),
  variant(17, { price: 1270, room: 'ONE BEDROOM SUITE', program: FLYDUBAI }),
  variant(18, { price: 1300, meal: 'HB', mealClass: 'half_board', program: FLYDUBAI }),
  variant(19, { price: 1301, room: 'ONE BEDROOM SUITE', meal: 'BB', mealClass: 'breakfast' }),
];

const hotel = (key: string, name: string, fields: Partial<PanelHotel> = {}): PanelHotel => ({
  key,
  name,
  stars: 2,
  category: '2*',
  resort: 'Sharjah',
  rating: null,
  reviews: null,
  photos: [],
  description: null,
  agency: null,
  beachLine: null,
  ...fields,
});

const HOTELS: PanelHotel[] = [
  hotel(AL_MAHA, AL_MAHA_NAME),
  hotel('k:copthorne', 'Copthorne Hotel Sharjah*', { stars: 4, category: '4*' }),
  hotel('k:gss', 'GSS Palace Hotel*', { stars: 3, category: '3*', resort: 'Deira' }),
];

/** The search as the owner's photo of our page: one row a hotel. */
const FIRST: PanelOffer[] = [
  variant(1),
  variant(2, {
    hotelKey: 'k:copthorne',
    hotel: 'Copthorne Hotel Sharjah*',
    price: 1179,
    room: 'SUPERIOR ROOM',
    meal: 'BB',
    mealClass: 'breakfast',
  }),
  variant(3, {
    hotelKey: 'k:gss',
    hotel: 'GSS Palace Hotel*',
    resort: 'Deira',
    price: 1184,
    room: 'STANDARD ROOM',
  }),
];

const STATUS: SearchSupplierStatus = {
  supplier: 'kompas',
  name: 'Kompas',
  outcome: 'ok',
  requests: 1,
  offers: 3,
  narrowed: false,
  busy: false,
  error: null,
  skipReason: null,
};

const RESULTS: SearchResults = {
  kind: 'results',
  searchId: SEARCH_ID,
  partial: false,
  cached: false,
  searchedAt: '2026-12-10T05:00:00.000Z',
  suppliers: [STATUS],
  total: FIRST.length,
  offers: FIRST,
};

const PANEL: SearchPanelResponse = {
  searchId: SEARCH_ID,
  query: {
    departure: 'Бишкек',
    country: 'Вьетнам',
    resorts: [],
    checkIn: { from: CHECK_IN, to: CHECK_IN },
    nights: { from: 5, to: 5 },
    adults: 2,
    childrenAges: [],
    meals: [],
    stars: [],
  },
  partial: false,
  searchedAt: RESULTS.searchedAt,
  suppliers: RESULTS.suppliers,
  hotels: HOTELS,
  offers: FIRST,
  truncated: false,
};

/** The answer of «Варианты» of the hotel `key`: the search of the hotel. */
const morePanel = (key: string, offers: PanelOffer[]): SearchPanelResponse => ({
  ...PANEL,
  searchId: MORE_ID,
  hotels: HOTELS.filter((one) => one.key === key),
  offers,
});

function signedIn(): FetchMock {
  const api = mockFetch();
  api.on('GET', '/auth/me', { status: 200, body: STAFF });
  api.on('GET', '/search/options', (_init, url) => ({
    status: 200,
    body: {
      departures: ['Бишкек'],
      countries: url.searchParams.get('departure') === null ? [] : ['Вьетнам'],
      resorts: [],
      meals: [],
      stars: [],
      suppliers: [{ code: 'kompas', name: 'Kompas' }],
      unavailable: null,
    },
  }));
  api.on('GET', '/search/hotel-list', { status: 200, body: { hotels: [], truncated: false } });
  api.on('GET', '/search/departure-prices', (_init, url) => ({
    status: 200,
    body: { month: url.searchParams.get('month'), days: [], suppliers: [] },
  }));
  api.on('POST', '/search', { status: 200, body: RESULTS });
  api.on('GET', `/searches/${SEARCH_ID}/panel`, { status: 200, body: PANEL });
  api.on('POST', `/searches/${SEARCH_ID}/charges`, { status: 200, body: { charges: {} } });
  api.on('POST', `/searches/${MORE_ID}/charges`, { status: 200, body: { charges: {} } });
  return api;
}

/** The requests of «Варианты» of a hotel made so far. */
const hotelMore = (api: FetchMock) =>
  api.calls().filter((call) => call.route === `POST /api/searches/${SEARCH_ID}/hotel-more`);

async function chooseVietnam(user: ReturnType<typeof renderApp>['user']) {
  await user.click(await screen.findByRole('combobox', { name: /^Город вылета/ }));
  await user.click(await screen.findByRole('option', { name: 'Бишкек' }));
  await user.click(screen.getByRole('combobox', { name: /^Страна/ }));
  await user.click(await screen.findByRole('option', { name: 'Вьетнам' }));
}

/** Searches and gives the card of Al Maha Regency. */
async function search(user: ReturnType<typeof renderApp>['user']) {
  await chooseVietnam(user);
  await user.click(screen.getByRole('button', { name: 'Найти туры' }));
  return within(await screen.findByRole('article', { name: AL_MAHA_NAME }));
}

const open = (name: string) => ({ name: `Показать варианты: ${name}` });

describe('every variant of a hotel under its card (stage 10, part 84)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('loads every variant at the first opening of the card, once: the nine rows of Kompas', async () => {
    const api = signedIn();
    api.on('POST', `/searches/${SEARCH_ID}/hotel-more`, {
      status: 200,
      body: morePanel(AL_MAHA, NINE),
    });
    const { user } = renderApp('/search');
    const card = await search(user);
    expect(card.getByRole('button', open(AL_MAHA_NAME))).toHaveTextContent('Варианты (1)');

    await user.click(card.getByRole('button', open(AL_MAHA_NAME)));

    expect(await card.findByText('Показано вариантов: 9')).toBeInTheDocument();
    const table = within(card.getByRole('table', { name: /Al Maha/ }));
    // The head and nine rows: the search's own row and its twin of the load are one.
    expect(table.getAllByRole('row')).toHaveLength(10);
    expect(
      table
        .getAllByRole('button', { name: /^Открыть тур/ })
        .map((button) => button.textContent?.replace(/\s/gu, '')),
    ).toEqual(['1103,27USD', ...NINE.slice(1).map((one) => `${String(one.price)}USD`)]);
    expect(hotelMore(api)).toHaveLength(1);
    expect(hotelMore(api)[0]?.body).toEqual({ hotelKey: AL_MAHA });
    expect(card.getByRole('button', { name: 'Обновить варианты' })).toBeInTheDocument();

    await user.click(card.getByRole('button', { name: `Скрыть варианты: ${AL_MAHA_NAME}` }));
    await user.click(card.getByRole('button', open(AL_MAHA_NAME)));

    expect(await card.findByText('Показано вариантов: 9')).toBeInTheDocument();
    expect(hotelMore(api)).toHaveLength(1);
  });

  it('loads nothing by «Развернуть все»: a card opened so loads by its button', async () => {
    const api = signedIn();
    api.on('POST', `/searches/${SEARCH_ID}/hotel-more`, {
      status: 200,
      body: morePanel(AL_MAHA, NINE),
    });
    const { user } = renderApp('/search');
    const card = await search(user);

    await user.click(screen.getByRole('button', { name: 'Развернуть все' }));

    expect(await card.findByRole('button', { name: 'Загрузить все варианты' })).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Загрузить все варианты' })).toHaveLength(3);
    expect(hotelMore(api)).toHaveLength(0);

    await user.click(card.getByRole('button', { name: 'Загрузить все варианты' }));

    expect(await card.findByText('Показано вариантов: 9')).toBeInTheDocument();
    expect(hotelMore(api)).toHaveLength(1);
  });

  it('tells a failure quietly, with «Повторить»', async () => {
    const api = signedIn();
    api.on('POST', `/searches/${SEARCH_ID}/hotel-more`, {
      status: 500,
      body: { statusCode: 500, code: 'INTERNAL_ERROR', message: 'Internal server error' },
    });
    const { user } = renderApp('/search');
    const card = await search(user);

    await user.click(card.getByRole('button', open(AL_MAHA_NAME)));

    expect(await card.findByText(/^Не удалось загрузить варианты отеля\./)).toBeInTheDocument();
    expect(card.queryByRole('alert')).toBeNull();
    expect(card.queryByRole('button', { name: 'Обновить варианты' })).toBeNull();

    api.on('POST', `/searches/${SEARCH_ID}/hotel-more`, {
      status: 200,
      body: morePanel(AL_MAHA, NINE),
    });
    await user.click(card.getByRole('button', { name: 'Повторить' }));

    expect(await card.findByText('Показано вариантов: 9')).toBeInTheDocument();
    expect(hotelMore(api)).toHaveLength(2);
  });

  it('loads two hotels at a time, the third when one has answered', async () => {
    const api = signedIn();
    const answers: ((reply: MockResponse) => void)[] = [];
    api.on(
      'POST',
      `/searches/${SEARCH_ID}/hotel-more`,
      () => new Promise<MockResponse>((resolve) => answers.push(resolve)),
    );
    const { user } = renderApp('/search');
    const first = await search(user);
    const second = within(screen.getByRole('article', { name: 'Copthorne Hotel Sharjah*' }));
    const third = within(screen.getByRole('article', { name: 'GSS Palace Hotel*' }));

    await user.click(first.getByRole('button', open(AL_MAHA_NAME)));
    await user.click(second.getByRole('button', open('Copthorne Hotel Sharjah*')));
    await user.click(third.getByRole('button', open('GSS Palace Hotel*')));

    await waitFor(() => expect(hotelMore(api)).toHaveLength(2));
    expect(third.getByText('Загружаем все варианты отеля…')).toBeInTheDocument();

    answers[0]!({ status: 200, body: morePanel(AL_MAHA, NINE) });

    await waitFor(() => expect(hotelMore(api)).toHaveLength(3));
    expect(hotelMore(api).map((call) => (call.body as { hotelKey: string }).hotelKey)).toEqual([
      AL_MAHA,
      'k:copthorne',
      'k:gss',
    ]);
    answers[1]!({ status: 200, body: morePanel('k:copthorne', [FIRST[1]!]) });
    answers[2]!({ status: 200, body: morePanel('k:gss', [FIRST[2]!]) });
    expect(await third.findByText('Показано вариантов: 1')).toBeInTheDocument();
  });

  it('loads nothing more of a search of the hotels named, and tells when the supplier has more', async () => {
    const api = signedIn();
    api.on('GET', '/search/hotel-list', {
      status: 200,
      body: {
        hotels: [
          {
            key: AL_MAHA,
            name: AL_MAHA_NAME,
            stars: '2*',
            resort: 'Sharjah',
            aliases: [],
            agency: null,
            at: [{ supplierId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7a01', hotelExternalId: '1001' }],
          },
        ],
        truncated: false,
      },
    });
    const statuses = [{ ...STATUS, requests: 3, offers: 9, pagesUnread: 2 }];
    api.on('POST', '/search', {
      status: 200,
      body: { ...RESULTS, suppliers: statuses, total: 9, offers: NINE },
    });
    api.on('GET', `/searches/${SEARCH_ID}/panel`, {
      status: 200,
      body: { ...PANEL, suppliers: statuses, hotels: [HOTELS[0]!], offers: NINE },
    });
    const { user } = renderApp('/search');
    await chooseVietnam(user);
    await user.click(await screen.findByRole('checkbox', { name: /^Al Maha/ }));
    await user.click(screen.getByRole('button', { name: 'Найти туры' }));
    const card = within(await screen.findByRole('article', { name: AL_MAHA_NAME }));

    expect(
      screen.getByText(
        'Варианты выбранных отелей показаны не все (9): у поставщика есть ещё — сузьте даты.',
      ),
    ).toBeInTheDocument();
    await user.click(card.getByRole('button', open(AL_MAHA_NAME)));

    expect(within(card.getByRole('table', { name: /Al Maha/ })).getAllByRole('row')).toHaveLength(
      10,
    );
    expect(card.getByRole('button', { name: 'Обновить варианты' })).toBeInTheDocument();
    expect(hotelMore(api)).toHaveLength(0);
    const body = api.calls().find((call) => call.route === 'POST /api/search')?.body as {
      hotels?: { key: string }[];
    };
    expect(body.hotels?.map((one) => one.key)).toEqual([AL_MAHA]);
  });
});
```

- [ ] **Step 2: Тесты падают**

```bash
pnpm exec vitest run apps/admin/src/search/panel-model.spec.ts apps/admin/src/pages/search-page.spec.tsx apps/admin/src/pages/search-variants.spec.tsx
```

- [ ] **Step 3: Код**

#### Правка `apps/admin/src/search/panel-model.ts`

Было:

```ts
/**
 * The offers of «Найти больше туров» of one hotel put into the search's: the variants of the hotel
 * replaced by those of the search of the hotel (every one of them), the hotel's card by the newer.
 */
export function withHotelOffers(
  panel: SearchPanelResponse,
  key: string,
  more: Pick<SearchPanelResponse, 'hotels' | 'offers'>,
): SearchPanelResponse {
  const offers = more.offers.filter((offer) => offer.hotelKey === key);
  if (offers.length === 0) return panel;
  const hotel = more.hotels.find((one) => one.key === key);
  return {
    ...panel,
    hotels: panel.hotels.map((one) => (one.key === key && hotel !== undefined ? hotel : one)),
    offers: [...panel.offers.filter((offer) => offer.hotelKey !== key), ...offers],
  };
}
```

Стало:

```ts
/**
 * A variant of a hotel as the page tells it from another (stage 10, part 84): its supplier, the
 * program of its tour (else its flight), room, meal, placement, date, nights and party, the words
 * without their case — a variant loaded under a card that is so one of the search's is the same.
 */
export function variantKey(offer: PanelOffer): string {
  const word = (text: string | null) => (text ?? '').trim().toLowerCase();
  return [
    offer.supplier,
    word(offer.program ?? offer.flight),
    word(offer.room),
    word(offer.meal),
    word(offer.placement),
    offer.checkIn,
    String(offer.nights),
    String(offer.adults),
    offer.childrenAges.join(','),
  ].join('|');
}

/**
 * The variants of one hotel loaded under its card (stage 10, part 45: «Найти больше туров»; part
 * 84: at its first opening) put into the search's: those of the search stay, a loaded one that is
 * one of them (by its id or variantKey) is left out — a variant of the search may be marked «в
 * подборку» —, the others are added; the hotel's card by the newer. The card orders them by price.
 */
export function withHotelOffers(
  panel: SearchPanelResponse,
  key: string,
  more: Pick<SearchPanelResponse, 'hotels' | 'offers'>,
): SearchPanelResponse {
  const offers = more.offers.filter((offer) => offer.hotelKey === key);
  if (offers.length === 0) return panel;
  const hotel = more.hotels.find((one) => one.key === key);
  const own = panel.offers.filter((offer) => offer.hotelKey === key);
  const ids = new Set(own.map((offer) => offer.id));
  const variants = new Set(own.map(variantKey));
  const added: PanelOffer[] = [];
  for (const offer of offers) {
    const variant = variantKey(offer);
    // Compared with the search's own variants only: two loaded ones that look alike (two tours of
    // one name, two programs) are both kept (stage 10, part 84, review).
    if (ids.has(offer.id) || variants.has(variant)) continue;
    ids.add(offer.id);
    added.push(offer);
  }
  return {
    ...panel,
    hotels: panel.hotels.map((one) => (one.key === key && hotel !== undefined ? hotel : one)),
    offers: [...panel.offers, ...added],
  };
}

/** The loads of every variant of a hotel at a time (stage 10, part 84): the others wait. */
export const HOTEL_LOADS_AT_ONCE = 2;

/**
 * The load of every variant of a hotel under its card (stage 10, part 84): `loading` — asked, or
 * waiting for its turn; `done` (`cut` — a supplier left pages of it unread); `failed` — its text.
 */
export interface HotelLoad {
  status: 'loading' | 'done' | 'failed';
  failed: string | null;
  cut: boolean;
}

/** Whether a supplier of a search left pages of the hotels named unread (stage 10, part 84). */
export const hasUnreadPages = (statuses: readonly SearchSupplierStatus[]): boolean =>
  statuses.some((status) => (status.pagesUnread ?? 0) > 0);
```

#### Правка `apps/admin/src/search/hotel-card.tsx`

Было:

```ts
  ActionIcon,
  Alert,
  Badge,
```

Стало:

```ts
  ActionIcon,
  Badge,
```

#### Правка `apps/admin/src/search/hotel-card.tsx`

Было:

```ts
  Image,
  Modal,
```

Стало:

```ts
  Image,
  Loader,
  Modal,
```

#### Правка `apps/admin/src/search/hotel-card.tsx`

Было:

```ts
import {
  byRoom,
  type ChargesById,
  type HotelCard,
  type PanelCurrency,
  shownPrice,
} from './panel-model.js';
```

Стало:

```ts
import {
  byRoom,
  type ChargesById,
  type HotelCard,
  type HotelLoad,
  type PanelCurrency,
  shownPrice,
} from './panel-model.js';
```

#### Правка `apps/admin/src/search/hotel-card.tsx`

Было:

```ts
 * cheapest variant; the price «от» on the right with what it is for; «Варианты (N)» opens its
 * variants under it, with «Найти больше туров» and «Группировать по номерам».
 */
```

Стало:

```ts
 * cheapest variant; the price «от» on the right with what it is for; «Варианты (N)» opens its
 * variants under it, with «Группировать по номерам». Stage 10, part 84: every variant of the hotel
 * loaded under it (`load`: «Загружаем…», «Показано вариантов: N», a failure quiet with «Повторить»),
 * «Обновить варианты» — or «Загрузить все варианты» of a card opened by «Развернуть все».
 */
```

#### Правка `apps/admin/src/search/hotel-card.tsx`

Было:

```ts
  onMore,
  more,
}: {
```

Стало:

```ts
  onMore,
  load,
  complete,
}: {
```

#### Правка `apps/admin/src/search/hotel-card.tsx`

Было:

```ts
  onMore: () => void;
  more: { pending: boolean; failed: string | null; none: boolean };
}) {
```

Стало:

```ts
  /** Loads every variant of the hotel, the first time or again (stage 10, part 84). */
  onMore: () => void;
  /** The load of every variant of the hotel under the card (stage 10, part 84); none — not asked. */
  load: HotelLoad | undefined;
  /** The search has every variant of the hotel already: the form named its hotels. */
  complete: boolean;
}) {
```

#### Правка `apps/admin/src/search/hotel-card.tsx`

Было:

```ts
            {more.failed !== null && (
              <Alert color="red" role="alert" py={6}>
                {more.failed}
              </Alert>
            )}
            {more.none && (
              <Text size="sm" c="dimmed">
                {t('search.panel.hotelMoreNone')}
              </Text>
            )}
            <Group gap="xs">
              <Button variant="default" size="xs" onClick={onMore} loading={more.pending}>
                {t('search.panel.hotelMore')}
              </Button>
```

Стало:

```ts
            {load?.status === 'loading' && (
              <Group gap="xs" role="status">
                <Loader size="xs" />
                <Text size="sm" c="dimmed">
                  {t('search.panel.hotelLoading')}
                </Text>
              </Group>
            )}
            {load?.status === 'failed' && (
              <Group gap="xs" wrap="wrap">
                <Text size="sm" c="dimmed">
                  {load.failed}
                </Text>
                <Button variant="subtle" size="compact-xs" onClick={onMore}>
                  {t('search.panel.hotelRetry')}
                </Button>
              </Group>
            )}
            {load?.status === 'done' && (
              <Text size="sm" c={load.cut ? SEARCH_LOOK.color.warning : 'dimmed'}>
                {load.cut
                  ? t('search.panel.hotelCut', { count: card.variants.length })
                  : t('search.panel.hotelShown', { count: card.variants.length })}
              </Text>
            )}
            <Group gap="xs">
              {load?.status !== 'loading' && load?.status !== 'failed' && (
                <Button variant="default" size="xs" onClick={onMore}>
                  {load?.status === 'done' || complete
                    ? t('search.panel.hotelMore')
                    : t('search.panel.hotelLoad')}
                </Button>
              )}
```

#### Правка `apps/admin/src/search/search-results.tsx`

Было:

```ts
  type HotelCard,
  hotelCards,
```

Стало:

```ts
  type HotelCard,
  hotelCards,
  HOTEL_LOADS_AT_ONCE,
  hasUnreadPages,
  type HotelLoad,
```

#### Правка `apps/admin/src/search/search-results.tsx`

Было:

```ts
  loosen = [],
  onLoosen,
}: {
```

Стало:

```ts
  loosen = [],
  onLoosen,
  hotelsNamed = false,
}: {
```

#### Правка `apps/admin/src/search/search-results.tsx`

Было:

```ts
  loosen?: readonly LoosenKind[];
  onLoosen?: (kind: LoosenKind) => void;
}) {
```

Стало:

```ts
  loosen?: readonly LoosenKind[];
  onLoosen?: (kind: LoosenKind) => void;
  /** The form named its hotels (stage 10, part 84): the search has every variant of them. */
  hotelsNamed?: boolean;
}) {
```

#### Правка `apps/admin/src/search/search-results.tsx`

Было:

```ts
  const hotelMore = useHotelMore(results.searchId);
  const [moreState, setMoreState] = useState<
    ReadonlyMap<string, { failed: string | null; none: boolean }>
  >(new Map());
```

Стало:

```ts
  const hotelMore = useHotelMore(results.searchId);
  // Every variant of a hotel under its card (stage 10, part 84): loaded at its first opening by
  // hand, HOTEL_LOADS_AT_ONCE at a time, the others waiting their turn; «Развернуть все» loads none.
  const [loads, setLoads] = useState<ReadonlyMap<string, HotelLoad>>(new Map());
  const waiting = useRef<string[]>([]);
  const busy = useRef(new Set<string>());
  const running = useRef(0);
  // The search left (a new one, another page): the loads waiting are not started (stage 10, part 84).
  useEffect(
    () => () => {
      waiting.current = [];
    },
    [],
  );
```

#### Правка `apps/admin/src/search/search-results.tsx`

Было:

```ts
      {results.partial && <Notice kind="warning">{t('search.results.partial')}</Notice>}
```

Стало:

```ts
      {results.partial && <Notice kind="warning">{t('search.results.partial')}</Notice>}
      {/* The hotels named have more variants than the pages read (stage 10, part 84). */}
      {panel !== undefined && hasUnreadPages(results.suppliers) && (
        <Notice kind="warning">{t('search.panel.namedCut', { count: panel.offers.length })}</Notice>
      )}
```

#### Правка `apps/admin/src/search/search-results.tsx`

Было:

```ts
  const askMore = (card: HotelCard) => {
    const key = card.hotel.key;
    hotelMore.mutate(
      { hotelKey: key, form: ask },
      {
        onSuccess: (found) => {
          const own = found.offers.filter((offer) => offer.hotelKey === key);
          setMore((current) => new Map([...current, [key, found]]));
          setMoreState(
            (current) =>
              new Map([
                ...current,
                [key, { failed: null, none: own.length <= card.variants.length }],
              ]),
          );
        },
        onError: (error) =>
          setMoreState(
            (current) =>
              new Map([
                ...current,
                [
                  key,
                  {
                    failed: `${t('search.panel.hotelMoreFailed')} ${resultsErrorMessage(error, t)}`,
                    none: false,
                  },
                ],
              ]),
          ),
      },
    );
  };
```

Стало:

```ts
  const loadHotel = hotelMore.mutateAsync;
  const setLoad = (key: string, load: HotelLoad) =>
    setLoads((current) => new Map([...current, [key, load]]));
  /** Starts the loads waiting while fewer than HOTEL_LOADS_AT_ONCE run (stage 10, part 84). */
  const startLoads = () => {
    while (running.current < HOTEL_LOADS_AT_ONCE && waiting.current.length > 0) {
      const key = waiting.current.shift()!;
      running.current += 1;
      loadHotel({ hotelKey: key, form: ask })
        .then(
          (found) => {
            setMore((current) => new Map([...current, [key, found]]));
            setLoad(key, { status: 'done', failed: null, cut: hasUnreadPages(found.suppliers) });
          },
          (error: unknown) =>
            setLoad(key, {
              status: 'failed',
              failed: `${t('search.panel.hotelMoreFailed')} ${resultsErrorMessage(error, t)}`,
              cut: false,
            }),
        )
        .finally(() => {
          running.current -= 1;
          busy.current.delete(key);
          startLoads();
        });
    }
  };
  /** Every variant of the hotel `key` (stage 10, part 84): asked once while it loads or waits. */
  const loadVariants = (key: string) => {
    if (busy.current.has(key)) return;
    busy.current.add(key);
    waiting.current.push(key);
    setLoad(key, { status: 'loading', failed: null, cut: false });
    startLoads();
  };
```

#### Правка `apps/admin/src/search/search-results.tsx`

Было:

```ts
      onToggle={() => setOpened((current) => toggle(current, card.hotel.key))}
```

Стало:

```ts
      onToggle={() => {
        const key = card.hotel.key;
        // The first opening by hand loads every variant of the hotel, once (stage 10, part 84); a
        // search of the hotels named has them all.
        if (!opened.has(key) && !hotelsNamed && !loads.has(key)) loadVariants(key);
        setOpened((current) => toggle(current, key));
      }}
```

#### Правка `apps/admin/src/search/search-results.tsx`

Было:

```ts
      onMore={() => askMore(card)}
      more={{
        pending: hotelMore.isPending && hotelMore.variables?.hotelKey === card.hotel.key,
        failed: moreState.get(card.hotel.key)?.failed ?? null,
        none: moreState.get(card.hotel.key)?.none ?? false,
      }}
    />
```

Стало:

```ts
      onMore={() => loadVariants(card.hotel.key)}
      load={loads.get(card.hotel.key)}
      complete={hotelsNamed}
    />
```

#### Правка `apps/admin/src/pages/search-page.tsx`

Было:

```ts
            loosen={loosenable(values)}
            onLoosen={(kind) => changeValues(loosened(values, kind))}
```

Стало:

```ts
            loosen={loosenable(values)}
            onLoosen={(kind) => changeValues(loosened(values, kind))}
            hotelsNamed={(asked?.hotels?.length ?? 0) > 0}
```

#### Правка `apps/admin/src/i18n/ru.ts`

Было:

```ts
      hotelMore: 'Найти больше туров',
      hotelMoreFailed: 'Не удалось найти больше туров этого отеля.',
      hotelMoreNone: 'Других вариантов этого отеля нет.',
```

Стало:

```ts
      // Every variant of a hotel under its card (stage 10, part 84).
      hotelMore: 'Обновить варианты',
      hotelLoad: 'Загрузить все варианты',
      hotelLoading: 'Загружаем все варианты отеля…',
      hotelMoreFailed: 'Не удалось загрузить варианты отеля.',
      hotelRetry: 'Повторить',
      hotelShown: 'Показано вариантов: {{count}}',
      hotelCut: 'Показаны не все варианты ({{count}}): у поставщика есть ещё — сузьте даты.',
      namedCut:
        'Варианты выбранных отелей показаны не все ({{count}}): у поставщика есть ещё — сузьте даты.',
```

Затем — типы и тесты задачи:

```bash
pnpm --filter @amin/admin typecheck
pnpm exec vitest run apps/admin/src/search apps/admin/src/pages/search-page.spec.tsx apps/admin/src/pages/search-variants.spec.tsx apps/admin/src/pages/search-rows.spec.tsx apps/admin/src/pages/search-budget.spec.tsx apps/admin/src/pages/offer-card.spec.tsx
```

- [ ] **Step 4: Коммит**

```bash
git add apps/admin
git commit -m "feat(admin): stage 10, part 84 — every variant of a hotel at the first opening of its card, two at a time, merged without losses"
```

### Task 4: Мок снимков и снимки

**Files:**
- Modify: `apps/admin/e2e/search-mock.ts`, `apps/admin/e2e/shots.ts`
- Create: `docs/superpowers/plans/2026-11-17-stage-10/84-shots/*.png`

- [ ] **Step 1: Мок и маршрут снимка**

#### Правка `apps/admin/e2e/search-mock.ts`

Было:

```ts
const SEARCH_ID = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f00';
```

Стало:

```ts
const SEARCH_ID = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f00';
/** The search of one hotel of «Варианты» (stage 10, part 84). */
const MORE_ID = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e00';
```

#### Правка `apps/admin/e2e/search-mock.ts`

Было:

```ts
const RATE = 87.5;
```

Стало:

```ts
const SCAT = 'VN: Фукуок из Алматы (BLOCK: Scat)';
const VIETJET = 'VN: Фукуок из Алматы (Vietjet GDS)';

/**
 * Every variant of Cuu Long (stage 10, part 84): what «Варианты» loads at the first opening of its
 * card — the three of the search again (the page leaves their twins out) and the other rooms, meals
 * and flights, as Kompas lists them without grouping.
 */
const CUU_LONG_MORE: OfferSeed[] = [
  ...OFFERS.filter((seed) => seed.hotel === 'k:cuulong').map((seed) => ({
    ...seed,
    n: seed.n + 40,
  })),
  ...(
    [
      [50, 'TWIN BUILDING ROOM - BLOCK', 'RO', 1190, SCAT, {}],
      [51, 'DELUXE DOUBLE', 'RO', 1310, SCAT, {}],
      [52, 'TWIN BUILDING ROOM - BLOCK', 'BB', 1340, VIETJET, {}],
      [53, 'DELUXE DOUBLE', 'BB', 1455, VIETJET, {}],
      [54, 'DELUXE DOUBLE', 'HB', 1468, SCAT, {}],
      [55, 'FAMILY ROOM', 'BB', 1520, SCAT, { hotelPlaces: 'few' }],
      [56, 'TWIN BUILDING ROOM - BLOCK', 'HB', 1580, VIETJET, {}],
      [57, 'FAMILY ROOM', 'HB', 1690, SCAT, { hotelPlaces: 'request' }],
    ] as const
  ).map(([n, room, meal, price, program, fields]): OfferSeed => ({
    n,
    hotel: 'k:cuulong',
    supplier: 'kompas',
    room,
    meal,
    price,
    offset: 0,
    nights: 9,
    flightKind: program === SCAT ? 'charter' : 'regular',
    program,
    ...fields,
  })),
];

const RATE = 87.5;
```

#### Правка `apps/admin/e2e/search-mock.ts`

Было:

```ts
const suppliers = [
  {
    supplier: 'kompas',
```

Стало:

```ts
/** An offer as the page shows it. */
function panelOffer(seed: OfferSeed) {
  return {
    ...summary(seed),
    hotelKey: seed.hotel,
    flightKind: seed.flightKind,
    program: seed.program,
    flight: null,
    mealClass: MEAL_CLASS[seed.meal] ?? null,
    charges: null,
    placement: placementOf(seed),
    childBed: seed.childBed ?? null,
  };
}

const suppliers = [
  {
    supplier: 'kompas',
```

#### Правка `apps/admin/e2e/search-mock.ts`

Было:

```ts
  offers: OFFERS.map((seed) => ({
    ...summary(seed),
    hotelKey: seed.hotel,
    flightKind: seed.flightKind,
    program: seed.program,
    flight: null,
    mealClass: MEAL_CLASS[seed.meal] ?? null,
    charges: null,
    placement: placementOf(seed),
    childBed: seed.childBed ?? null,
  })),
  truncated: false,
};
```

Стало:

```ts
  offers: OFFERS.map(panelOffer),
  truncated: false,
};

/**
 * «Варианты» of a hotel (stage 10, part 84): the search of the hotel — every variant of Cuu Long,
 * the offers of the search of any other.
 */
function hotelMore(key: string) {
  const seeds = key === 'k:cuulong' ? CUU_LONG_MORE : OFFERS.filter((seed) => seed.hotel === key);
  return {
    ...PANEL,
    searchId: MORE_ID,
    hotels: PANEL.hotels.filter((hotel) => hotel.key === key),
    offers: seeds.map(panelOffer),
  };
}
```

#### Правка `apps/admin/e2e/search-mock.ts`

Было:

```ts
const seedOf = (id: string) => OFFERS.find((seed) => offerId(seed.n) === id);
```

Стало:

```ts
const seedOf = (id: string) => [...OFFERS, ...CUU_LONG_MORE].find((seed) => offerId(seed.n) === id);
```

#### Правка `apps/admin/e2e/search-mock.ts`

Было:

```ts
      if (path === `/searches/${SEARCH_ID}/charges`) {
```

Стало:

```ts
      // Every variant of a hotel under its card (stage 10, part 84).
      if (path === `/searches/${SEARCH_ID}/hotel-more` && method === 'POST') {
        const body = JSON.parse(route.request().postData() ?? '{}') as { hotelKey?: string };
        return json(route, hotelMore(body.hotelKey ?? ''));
      }
      if (path === `/searches/${SEARCH_ID}/charges` || path === `/searches/${MORE_ID}/charges`) {
```

#### Правка `apps/admin/e2e/shots.ts`

Было:

```ts
    {
      name: 'search-window',
      path: '/search',
```

Стало:

```ts
    // Every variant of a hotel loaded at the first opening of its card (stage 10, part 84).
    {
      name: 'search-variants',
      path: '/search',
      steps: [
        ...found,
        { role: 'button', name: 'Показать варианты: Cuu Long' },
        { wait: 1500 },
        { into: 'article[aria-label^="Cuu Long"]' },
      ],
    },
    {
      name: 'search-window',
      path: '/search',
```

- [ ] **Step 2: Снимки**

```bash
pnpm --filter @amin/admin exec vite --port 5273   # в фоне
SHOTS_DIR=docs/superpowers/plans/2026-11-17-stage-10 node apps/admin/e2e/shots.ts 84-shots search-variants --mock --widths=1440
SHOTS_DIR=docs/superpowers/plans/2026-11-17-stage-10 node apps/admin/e2e/shots.ts 84-shots search-variants --mock --widths=390
```

- [ ] **Step 3: Коммит**

```bash
git add apps/admin/e2e docs/superpowers/plans/2026-11-17-stage-10/84-shots
git commit -m "test(admin): stage 10, part 84 — every variant of Cuu Long in the made-up search and the shots of a card"
```

### Task 5: Документы, проверки

**Files:**
- Modify: `docs/superpowers/plans/2026-11-17-stage-10/README.md`
- Create: этот план

- [ ] **Step 1: Документы**

#### Правка `docs/superpowers/plans/2026-11-17-stage-10/README.md`

Было:

```md
У сохранённых вариантов — `details.supplierFlags`. Миграций нет | `claude/determined-mendel-z48lat` |
```

Стало:

```md
У сохранённых вариантов — `details.supplierFlags`. Миграций нет | `claude/determined-mendel-z48lat` |
| 84 | `84-all-variants-of-a-hotel.md` | Владелец 2026-12-10 после части 83: Kompas без группировки по выбранному Al Maha Regency (ОАЭ из Алматы, 13.01.2027, 5 ночей, 2 взрослых) — 1 103 / 1 148 / 1 179 / 1 224 / 1 225 / 1 256 / 1 270 / 1 300 / 1 301 USD и ниже, все зелёные; у нас «Отелей: 1, вариантов: 1»; диагностика 83 — «строк пришло 1, отброшено 0»; «зеленым вроде отображается мгновенное подтверждение. вот на компасе много вариантов а у нас только 1». Поиск выбранных отелей и «Найти больше туров» под отелем (не бот) спрашивают `PARTITION_PRICE=191` (128 дата + 63 группировка перепроверки) и читают до 3 страниц окна (`PANEL_HOTEL_PAGES`), в пределе запросов; непрочитанные — `pagesUnread` статуса, «показаны не все — сузьте даты». Обычный поиск: первое раскрытие карточки рукой подгружает все варианты отеля (один раз, 2 одновременно, «Развернуть все» — нет), кнопка — «Обновить варианты», ошибка — тихая строка и «Повторить»; слияние без потерь (дубли по id и туру-номеру-питанию-дате). Пункт о зелёной подсветке отменён владельцем 2026-12-10: вид строк вариантов не менялся. Миграций нет | `claude/determined-mendel-z48lat` |
```

#### Правка `docs/superpowers/plans/2026-11-17-stage-10/README.md`

Было:

```md
Ничего из этого — строки нет в ответе нашему API при наших флагах (`FILTER=1`, `FREIGHT=1`, `PARTITION_PRICE=32`): следующая часть — проба этого отеля с `FILTER=0` и `PARTITION_PRICE=63`.

## Переносы
```

Стало:

```md
Ничего из этого — строки нет в ответе нашему API при наших флагах (`FILTER=1`, `FREIGHT=1`, `PARTITION_PRICE=32`): следующая часть — проба этого отеля с `FILTER=0` и `PARTITION_PRICE=63`.
- **Итог (2026-12-10, снимки владельца после выкладки):** кандидат 3 — группировка. Поиск с выбранным Al Maha: у Kompas 9+ строк, у нас «строк пришло 1, показано 1, отброшено 0» — мы просили одну самую дешёвую строку отеля на дату (`160`). Исправлено частью 84.

### Часть 84 — все варианты отеля: выбранные отели и подгрузка при раскрытии карточки

- Ветка `claude/determined-mendel-z48lat`, равна `main` `36c685b` перед началом; план `84-all-variants-of-a-hotel.md` применён один раз, коммит на задачу. Миграций нет.
- Владелец 2026-12-10, два снимка: Kompas (Алматы → ОАЭ, 13.01.2027, 5 ночей, 2 взрослых, выбран Al Maha Regency Hotel Suites* 2*, «группировать результаты» выключено) — 1 103 USD ROOM ONLY Studio suite (Air Arabia), 1 148 (Flydubai), 1 179 BB, 1 224, 1 225 ROOM ONLY ONE BEDROOM SUITE, 1 256 HB, 1 270, 1 300, 1 301 и ниже, все зелёные; наша админка — «Отелей: 1, вариантов: 1», 1 103,27 USD. Диагностика 83: «Kompas: строк пришло 1, показано 1, отброшено 0». «зеленым вроде отображается мгновенное подтверждение. вот на компасе много вариантов а у нас только 1».
- Сервер: поиск страницы с выбранными отелями и «Найти больше туров» под отелем (`options.hotel` без `forAi`) — `SupplierSearchQuery.allVariants`, SAMO `PARTITION_PRICE=191` (128 + 63: строка на каждую комбинацию тура, питания, размещения, номера и типа программы на каждую дату; ночи — не группа, 64 живьём не проверен), до 3 страниц окна одна за другой (`#hotelPages`) из запаса поиска (`min(окна × 2, search.maxRequestsPerSearch − 6)`) и не после 60 % срока; непрочитанные страницы — `SearchSupplierStatus.pagesUnread`, журнал `search done` — `pages`. Свой ключ кэша (`all_variants`). Худший случай — 10 отелей, 2 недели, оба поставщика: не больше 14 запросов, 2 одновременно у поставщика, до 1 200 строк. Бот (`find_hotel_tours`) — как был: 160, первая страница.
- `search.hotelVariants` (12) — только бот (`get_hotel_variants`); страница читает до 3 000 вариантов поиска. «Найти больше туров» раньше давала одну строку на дату из-за группировки 160.
- Админка: первое раскрытие карточки рукой подгружает все варианты отеля (тот же `hotel-more`, один раз на отель и поиск, не больше 2 одновременно — остальные «Загружаем все варианты отеля…» в очереди); «Развернуть все» ничего не подгружает (у таких карточек — «Загрузить все варианты»); после загрузки — «Показано вариантов: N» или «Показаны не все варианты (N): у поставщика есть ещё — сузьте даты.», кнопка «Обновить варианты»; ошибка — тихая строка и «Повторить». У поиска выбранных отелей подгрузки нет (в нём все варианты), предупреждение «Варианты выбранных отелей показаны не все…», если страниц больше трёх. Слияние: варианты поиска остаются, из подгруженных отбрасываются те же `id` и те же варианты (поставщик, программа, номер, питание, размещение, дата, ночи, состав); сортировка — по цене. Пункт о зелёной подсветке отменён владельцем 2026-12-10 («не надо красить зеленым как в компамс»): вид строк вариантов не менялся, пометки «мгновенное подтверждение» нет.
- Проверено: см. «Выводы применения» плана; снимки — `84-shots/`.
- **Что проверить после выкладки.** (1) «Поиск туров»: Алматы → ОАЭ, вылет 13.01.2027–13.01.2027, ночей 5–5, 2 взрослых, в «Отели» выбрать Al Maha Regency → «Найти туры»: вариантов столько же, сколько в Kompas без группировки — 1 103 / 1 148 / 1 179 / 1 224 / 1 225 / 1 256 / 1 270 / 1 300 / 1 301 USD …. (2) Обычный поиск ОАЭ без выбранных отелей → раскрыть любой отель «Варианты (1)» → «Загружаем все варианты отеля…» → варианты подгрузились, «Показано вариантов: N». (3) Сколько запросов ушло поставщику — «Сводка по поставщикам» (запросы поставщика; у администратора — «Строки ответов поставщиков», «Прочитано страниц: X из Y» части 83) и журнал `search done` (`pages`).

## Переносы
```

#### Правка `docs/superpowers/plans/2026-11-17-stage-10/README.md`

Было:

```md
| Часть 83 | После выкладки: поиск ОАЭ из Алматы 13.01.2027, 5 ночей, 2 взрослых → «Отброшенные варианты» → «Al Maha», «Queen Elizabeth», «Copthorne», «GSS»; снимки сводки и окна — владелец; по ним выбрать кандидата (README, «Итоги частей», часть 83) и следующую часть | Владелец, затем координатор |
```

Стало:

```md
| Часть 83 | ~~После выкладки: поиск ОАЭ из Алматы 13.01.2027, 5 ночей, 2 взрослых → «Отброшенные варианты» → «Al Maha», «Queen Elizabeth», «Copthorne», «GSS»; снимки сводки и окна — владелец; по ним выбрать кандидата (README, «Итоги частей», часть 83) и следующую часть~~ | Закрыто: снимки владельца 2026-12-10 — кандидат 3 (группировка: «строк пришло 1, отброшено 0» при 9+ строках Kompas); часть 84 |
```

#### Правка `docs/superpowers/plans/2026-11-17-stage-10/README.md`

Было:

```md
| Часть 83 | Строки, которые поставщик не отдаёт при `FILTER=1`/`FREIGHT=1` и `PARTITION_PRICE=32` (не самая дешёвая строка отеля), учёт не видит | Проба с `FILTER=0`, `PARTITION_PRICE=63`, если снимок владельца не укажет кандидата |
| Часть 83 | Поиски, сделанные до выкладки, и поиск из кэша, сделанный ботом, учёта не имеют — блока в сводке нет | Не мешает |
```

Стало:

```md
| Часть 83 | ~~Строки, которые поставщик не отдаёт при `FILTER=1`/`FREIGHT=1` и `PARTITION_PRICE=32` (не самая дешёвая строка отеля), учёт не видит~~ | Закрыто частью 84: поиск выбранных отелей и «Найти больше туров» спрашивают все варианты (`PARTITION_PRICE=191`); обычный поиск остаётся `32` — варианты отеля подгружаются при раскрытии карточки |
| Часть 83 | Поиски, сделанные до выкладки, и поиск из кэша, сделанный ботом, учёта не имеют — блока в сводке нет | Не мешает |
| Часть 84 | Ночи (`PARTITION_PRICE` 64) не входят в группировку всех вариантов: при диапазоне ночей (например 5–7) у варианта на дату остаётся самая дешёвая строка; код 64 и 255 живьём не проверены | Проба на сервере (`supplier-probe`) с 255; если работает — добавить 64 при диапазоне ночей |
| Часть 84 | Kompas может отказать в окне в 7 дней с группировкой 191 и 10 отелями (ошибка 101 «уменьшите интервал»): тогда — повтор узкого диапазона (`narrowed`, «результат неполный»), как у любого окна | Посмотреть в журнале `search done` после выкладки |
| Часть 84 | Больше 3 страниц окна (300 вариантов) не читается: «показаны не все — сузьте даты»; «Найти больше туров» внизу при выбранных отелях читает следующие страницы (до 24 запросов) | Не мешает |
| Часть 84 | «Развернуть все» не подгружает варианты (решение автора: 20 карточек — 20 поисков у поставщика); у таких карточек — «Загрузить все варианты» | Если владелец попросит — подгрузка по прокрутке, не больше 2 одновременно |
| Часть 84 | Повторное раскрытие той же карточки в том же поиске не подгружает снова; новый поиск («Найти туры») — снова один раз | Не мешает |
| Часть 84 | Поиск с вариантами и подгрузка — из кэша поиска (`search.cacheMinutes`, 5 мин): «Обновить варианты» в эти 5 минут отдаёт тот же ответ | Не мешает |
```

- [ ] **Step 2: Проверки**

```bash
pnpm test:unit
pnpm typecheck
pnpm lint
pnpm format:check
pnpm build
pnpm exec vitest run --project 'api (integration)' apps/api/test/search-all-variants.int-spec.ts apps/api/test/search.int-spec.ts apps/api/test/search-panel.int-spec.ts apps/api/test/search-pages.int-spec.ts apps/api/test/search-api.int-spec.ts apps/api/test/search-charters.int-spec.ts apps/api/test/calendar-agrees-with-search.int-spec.ts   # на временном PostgreSQL 16
bash scripts/e2e-smoke.sh   # на временной базе
```

- [ ] **Step 3: Коммит**

```bash
git add docs
git commit -m "docs: stage 10, part 84 — every variant of a hotel: the hotels named and the load at the opening of a card"
```

## Исправление итоговой проверки

Итоговая проверка части 84 (opus) нашла пять мест; исправлено одинаково в коде ветки и в тексте плана выше (места со старым текстом заменены). Новые проверки сначала падали на старом коде.

1. **Страницы не прочитаны — целые отели и даты пропадали.** Группировка 191 читает 300 самых дешёвых строк окна по всем выбранным отелям сразу: несколько дешёвых отелей занимали все строки, названный дорогой отель исчезал. Если у окна остались непрочитанные страницы, `#hotelPages` делает ещё один запрос — самые дешёвые строки отеля и даты (`allVariants: false`, 160) — и добавляет те строки, которых нет по `hotelExternalId|checkIn`. Запрос под него резервируется из запаса **до** чтения страниц (иначе страницы 2–3 могли израсходовать запас целиком) и возвращается в запас, если страницы дочитаны; запас окна — `min(hotelPages, окна × PANEL_HOTEL_PAGES)`. Диагностика части 83 сходится (пришло = показано + отброшено: добавляются только новые строки), `pages`/`pagesUnread` прежние (запрос — не страница). Худший случай части (10 отелей, 2 недели): 8 запросов вместо 6, не больше 16 при пределе 80; при пределе 3 — последний запрос уходит самым дешёвым, не странице (`pagesUnread: 16`).
2. **Доплаты раскрытой карточки.** `chargesToAsk` просила их для всех вариантов (на сервере — запрос к поставщику на каждый; вариантов стало до 300). Теперь `CARD_CHARGES_MAX = 20` самых дешёвых вариантов карточки (`card.variants` идут от самого дешёвого) и, первыми, вариант в открытом окне и отмеченные «в подборку» (`also` — пятый, необязательный параметр). У варианта дальше двадцатого, чьи доплаты не запрошены, строка — «доплаты не уточнены» (`search.panel.extrasUnknown`), цена не выдаётся за итоговую; «доплат нет» только после ответа.
3. **После ухода из поиска очередь подгрузок продолжала слать запросы.** При размонтировании `waiting.current` очищается.
4. **Слияние подгруженных вариантов между собой.** `variants.add(variant)` убран: подгруженный вариант сравнивается только с вариантами самого поиска (id по-прежнему копятся).
5. **«Обновить варианты» отдавала кэш.** `PanelHotelMoreRequest.fresh` (необязательный, true только у кнопки «Обновить варианты» — не у первой подгрузки и не у «Повторить») → `SearchOptions.fresh` → чтение кэша не выполняется, запись остаётся.

#### Правка `packages/contracts/src/search-panel.ts`

Было:

```ts
  suppliers: boundedList(z.string().min(1).max(50), SEARCH_PANEL_SUPPLIERS_MAX).optional(),
});
export type PanelHotelMoreRequest
```

Стало:

```ts
  suppliers: boundedList(z.string().min(1).max(50), SEARCH_PANEL_SUPPLIERS_MAX).optional(),
  /** «Обновить варианты» (stage 10, part 84): the suppliers are asked anew, not the cache. */
  fresh: z.boolean().optional(),
});
export type PanelHotelMoreRequest
```

#### Правка `apps/api/src/search/search.controller.ts`

Было: `hotel: { key: body.hotelKey, at: hotel.at },` перед `panel: {`. Стало: после него строка `...(body.fresh === true ? { fresh: true } : {}),`.

#### Правка `apps/api/src/search/search.service.ts`

В `SearchOptions` после `hotel?: {…};` — `fresh?: boolean;` (с комментарием: поставщиков спрашивают заново, что бы ни хранил `search.cacheMinutes`; ответ всё равно сохраняется). Было `if (cacheMinutes > 0) {` перед `this.store.findReusable(hash, …)`, стало `if (cacheMinutes > 0 && options.fresh !== true) {`.

#### Правка `apps/admin/src/search/panel-model.ts`

Перед `chargesToAsk` — `export const CARD_CHARGES_MAX = 20;` (комментарий: «The variants of an opened card whose extras the page asks (stage 10, part 84): its cheapest.»); `chargesToAsk(cards, opened, asked, max, also: readonly PanelOffer[] = [])`: `also.forEach(add);` первым, затем `for (const card of cards) { if (opened.has(card.hotel.key)) card.variants.slice(0, CARD_CHARGES_MAX).forEach(add); }`, затем лучшие варианты карточек.

#### Правка `apps/admin/src/search/search-results.tsx`

`alsoOffers` — предложения `panel.offers`, у которых `id` равен открытому в окне или входит в `picked`, передаются пятым аргументом `chargesToAsk`; `renewed = useRef(new Set<string>())`, `loadVariants(key, fresh = false)` кладёт ключ в `renewed`, `startLoads` делает `const fresh = renewed.current.delete(key)` и шлёт `form: fresh ? { ...ask, fresh: true } : ask`; `onMore={(fresh) => loadVariants(card.hotel.key, fresh)}`.

#### Правка `apps/admin/src/search/hotel-card.tsx`

`onMore: (fresh: boolean) => void`; «Повторить» — `onMore(false)`, «Обновить варианты» / «Загрузить все варианты» — `onMore(load?.status === 'done' || complete)`; `VariantsTable` получает `unchecked` — `new Set(card.variants.slice(CARD_CHARGES_MAX).map((offer) => offer.id))`, строка доплат — `extrasLine(...) ?? (unchecked.has(offer.id) ? t('search.panel.extrasUnknown') : null)`.

#### Правка `apps/admin/src/api/search.ts`, `apps/admin/src/search/use-search.ts`

Тип `ask`/`form` — `Pick<SearchPanelRequestInput, 'mealFrom' | 'suppliers'> & { fresh?: boolean }`.

#### Выводы (2026-12-10, временный PostgreSQL 16 с `uuidv7()` в `template1`)

- Пункт 1, `search-all-variants.int-spec.ts` на старом коде: `Tests  3 failed | 3 passed (6)` — `expected [ '1', '2', '3' ] to deeply equal [ '1', '1', '2', '3' ]`; `expected [ '191', '191', '191' ] to include '160'`; `expected [ …(6) ] to deeply equal [ …(8) ]`. С кодом: `Tests  7 passed (7)`.
- Пункт 5, тест кэша на старом коде: `expected [ { …(7) } ] to have a length of 2 but got 1`; с кодом проходит.
- Пункт 2, `panel-model.spec.ts` до кода: `expected [ …(30) ] to have a length of undefined but got 30` (нет `CARD_CHARGES_MAX`); с кодом проходит.
- Пункт 4, `panel-model.spec.ts` на старом коде: `expected [ …(5) ] to deeply equal [ …(6) ]`; с кодом проходит.
- Пункт 3, `search-variants.spec.tsx` без очистки очереди: `expected [ { …(4) }, { …(4) }, { …(4) } ] to have a length of 2 but got 3`; с кодом проходит.
- Админка: `apps/admin/src/search`, `search-page.spec.tsx`, `search-variants.spec.tsx` — 3 раза подряд `Test Files  10 passed (10)`, `Tests  141 passed (141)`. API: `apps/api/src/search` и `apps/api/src/ai` — 3 раза `Test Files  158 passed (158)`, `Tests  1558 passed (1558)`. Типы `contracts`/`api`/`admin`, `pnpm lint` — без ошибок. Интеграционные `apps/api/test/search*` — 17 из 18 файлов проходят; `search-retention-race.int-spec.ts` падает (2 теста) на этой базе, где `uuidv7()` заменён случайным UUID (порядок идентификаторов не по времени), к части 84 не относится — полный прогон на PostgreSQL 18 — CI.

## Выводы применения

- Номер части: перед началом и в конце (`git ls-tree origin/main …/2026-11-17-stage-10`, `origin/main` `36c685b`) последняя — 83, 84 свободен.
- Изменение задания во время применения (координатор, решение владельца 2026-12-10, «не надо красить зеленым как в компамс»): пункт о зелёной подсветке отменён владельцем 2026-12-10 — `hasRooms`, `SEARCH_LOOK.placesRow`, пометка «Мгновенное подтверждение» в строках вариантов, их тесты и данные мока убраны из текста плана до применения задач 3 и 4; в ветке их нет.
- Задача 1 применена один раз: `STEP=1` — `Test Files  2 failed (2)`, `Tests  2 failed | 100 passed (102)` (контракт: `expected { supplier: 'kompas', …(8) } to deeply equal { …(9) }`; адаптер: `expected undefined to be 191`). `STEP=3` — типы `contracts` и `api` без ошибок; `search.spec.ts`, `apps/api/src/suppliers`, `samo-adapter-search.spec.ts` — `Test Files  20 passed (20)`, `Tests  427 passed (427)`. Коммит `22815a4`.
- Задача 2 применена один раз: `STEP=1` на временном PostgreSQL 16 — `Tests  4 failed | 1 passed (5)` (`expected [ [ '1001', '160', '1' ] ] to deeply equal [ [ '1001', '191', '1' ] ]`, `expected [ '1' ] to deeply equal [ '1', '2', '3' ]`; тест бота проходит и до кода). `STEP=3` — типы без ошибок; `search-all-variants.int-spec.ts` — `Tests  5 passed (5)`; `apps/api/src/search`, `apps/api/src/suppliers` — `Test Files  53 passed (53)`, `Tests  864 passed (864)`; `search`, `search-panel`, `search-pages` (интеграционные) — `Tests  71 passed (71)`. Коммит `b413222`.
- Задача 3 применена один раз: `STEP=1` — `Test Files  3 failed (3)`, `Tests  11 failed | 68 passed (79)` (новых функций модели нет; подгрузки при раскрытии нет — запроса `hotel-more` не было). `STEP=3` — `pnpm --filter @amin/admin typecheck` без ошибок; `apps/admin/src/search`, `search-page`, `search-variants`, `search-rows`, `search-budget`, `offer-card` — `Test Files  13 passed (13)`, `Tests  170 passed (170)`. Prettier собрал одну строку теста `search-variants.spec.tsx` — поправлено в плане. Коммит `651fa19`.
- Задача 4: мок и маршрут снимков; prettier переложил три места мока — поправлено в плане. Снимки (мок, `vite --port 5273`): `1440 search-variants x=0 y=1 drop=0`, `390 search-variants x=0 y=1 drop=0`; на снимке Cuu Long — 11 вариантов по цене (1 190 RO Scat, 1 275,8 BB, 1 310, 1 340 Vietjet GDS …), вид строк прежний. Коммит `cb592b9`.
- Задача 5: документы. «План = дерево» (`check-plan.mjs`) — 62 блока, 0 расхождений. Проверки на всей ветке:
  - `pnpm test:unit` — `Test Files  450 passed (450)`, `Tests  4675 passed | 1 skipped (4676)`;
  - `pnpm typecheck`, `pnpm lint` — код 0; `pnpm format:check` — «All matched files use Prettier code style!»;
  - `pnpm build` — код 0 (admin: «check-no-eval: 71 chunks load without new Function()»);
  - интеграционные на PostgreSQL 16 во временной папке (`/tmp/pg84`, порт 55432, `uuidv7()` в `template1`; без `NODE_OPTIONS`/`NODE_EXTRA_CA_CERTS`/`SSL_CERT_FILE`/`NODE_PATH`): `search-all-variants`, `search`, `search-panel`, `search-pages`, `search-api`, `search-charters`, `calendar-agrees-with-search` — `Test Files  7 passed (7)`, `Tests  110 passed (110)`;
  - `bash scripts/e2e-smoke.sh` (та же база, собранный сервер): `migrate: "applied":113`, `e2e exit: 0 4 passed`, `web exit: 0`, `error lines: 0`; база остановлена и удалена.
- Полный `pnpm check` не запускался (интеграционные целиком в этой среде — часть 65); полный прогон — CI. Живых запросов к поставщикам нет. `apply-step.mjs` в среде нет — применение `apply-plan.mjs` (как в частях 65, 73–83; вне репозитория).
