# Этап 10, часть 34a — праздник до сокращения кандидатов, курорты направления у поставщика, все страницы дня

> Порядок — `docs/superpowers/PROCESS.md`, «Облегчённый порядок». Часть меняет список вариантов и запросы поиска: после частей 34a–34c (одна ветка `stage-10-part-34`) — одна итоговая проверка (opus). Полный `pnpm check` не запускается (задание координатора: он — на слитом `main`).

**Источник.** `.claude/tasks/task-2.md`, «Задача 1» (диалог `01a21119-…`, 26.11.2026, «Пхукет из Алматы»), пункты 1, 2, 3 раздела «Что сделать» и пункт 7 в части «Новый год на Пхукет». Пункты 4–6 (чартер в списке, «только чартер» и «авиакомпания» у `search_tours`, фразы о чартерах, `system.sales`) — части 34b и 34c.

**Откуда взят код плана.** Текст написан сразу с полным кодом; код отдельно не собирался. План применён один раз к ветке `stage-10-part-34` от `main` `c098f88a` (новые файлы — `apply-step.mjs`, правки — `apply-edits.mjs` по блокам «Было/Стало»), коммит на задачу; настоящие выводы — в конце плана.

## Что выяснено (код `main` `c098f88a`)

1. **Кандидаты списка AI** — `SearchStore.aiCandidates` (`#candidatesOf`: `row_number() over (partition by hotel_key order by rank) <= perHotel`), `perHotel` = `AI_OFFERS_PER_HOTEL` = 3, не больше `AI_CANDIDATES_MAX` = 600, плюс те же 3 у отелей турфирмы (`alsoHotels`). Только потом `#scopeOf` → `aiScope` оставляет поездки с праздником (`spansNewYear` / `holdsOccasion`); нет ни одной — `newYearMissed` / `occasionMissed` и ближайшие даты. Окно 17.12–07.01 с 6–8 ночами: три самых дешёвых у отеля — 17–19.12, все до праздника.
2. **Направление поставщику не передаётся.** `SearchService.search` берёт планы `catalog.match` с `resortIds: []` (курорты — только из `query.resorts`), направление (`options.direction`) работает фильтром после поиска (`aiScope`, `matchDirection`). Курорты направления по каталогу уже умеет искать `SearchCatalog.resortsOfPlace` (по имени города или его региона, `namesPlaceStrictly`) — им пользуются только пустой поиск (`emptyLook`) и ближайшие даты (`nearDates`) через `#townsOf`. SAMO принимает курорты списком `TOWNS=5,4302` (`searchParams`, `resortIds`).
3. **`resorts` от модели.** `search_tours` передаёт `input.resorts` в запрос как есть (`ai-tools.ts`, `request.resorts`); `catalog.match` превращает `«Пхукет»` в один город каталога с этим именем, `aiScope` получает `resortsNamed: true`.
4. **Страницы.** `#request` всегда спрашивает страницу `1`; адаптер SAMO отдаёт `pages: { current, total }` из `pager` ответа (`SupplierListing.pages`), его никто не читает. Сотня на странице — самые дешёвые отели (`PARTITION_PRICE=32`: одна строка на отель). Страницы после последней SAMO отдаёт как `{"prices":[],"searchKey":""}` (без `pager`).
5. **Кэш поиска** (`queryHash`) не включает направление: ответ на вопрос о направлении («Белек») берёт поиск страны из кэша (тест `search-scope.int-spec` «the owner’s case»).
6. **Запас запросов** `search.maxRequestsPerSearch` = 80 делят окна (по одному на день), повторы (часть 33) и отели турфирмы; после поиска в том же запасе — рейсы тура списка (`flights.ask`: запросов меньше предела) и ближайшие даты (`nearDates`, `reserve: 1`).

## Решения автора

1. **Праздник до сокращения.** У поиска праздника (`newYear` или `occasion`, как их читает `#scopeOf`) `#aiPage` читает все поездки поиска (`SearchStore.trips`: ранг, отель, вылет, ночи) и берёт у каждого отеля по 3 самых дешёвых **из тех, что держат праздник** (`heldRanks`, новый `holiday-direction.ts`); они добавляются к кандидатам сверх 600 (`aiCandidates`, `alsoRanks`). Три самых дешёвых без праздника остаются — из них `aiScope` берёт цену «до праздника» (`beforeNewYear`). Поиск без праздника — как был, без лишнего чтения.
2. **Курорты направления у поставщика.** Поиск AI по стране с `direction` и без `resorts` читает курорты направления у каждого поставщика (`SearchCatalog.directionResorts`: `resortsOfPlace` по именам направления `placesSaid`) и передаёт их в `TOWNS`. Только у поставщика, у которого в каталоге страны есть регионы городов: без них имя острова («Пхукет») — его одноимённый город, не направление; такой поставщик и поставщик без городов направления спрашиваются по всей стране, как раньше. Только `direction` (выбор клиента), не `destination`: `destination` — подпись списка, модель пишет в неё и страну, и курорт.
3. **Кэш.** Курорты направления — часть ключа (`queryHash(…, towns)`, `townsKey`): поиск страны больше не отдаётся в ответ на выбор направления, это новый поиск — его первая страница дня уже из отелей направления. «Belek» и «Белек» дают те же курорты — один ключ. Цена: ответ на вопрос о направлении — новый поиск (Таиланд, январь: около 10–20 с) вместо кэша.
4. **`resorts` не сужает направление до одноимённого курорта.** `search_tours` убирает из `resorts` названия, совпадающие с `direction` или его именами поставщика из `search.directionNames` (`resortsBeyondDirection`: `placesSaid`, `namesAgree`). «Пхукет» + [«Пхукет»] → все курорты направления; «Пхукет» + [«Патонг»] → Патонг, как просил клиент. Делается в `search_tours`, до запроса: тот же запрос идёт в пустой поиск, ближайшие даты и поиск номеров.
5. **Страницы — только у поиска AI по дням.** После первой страницы окна (и её повтора, часть 33) — страницы 2…`total` по `pager` (`#more`). Очередь страниц поставщика (`PageTurns`, новый `search-pages.ts`): не больше `search.supplierConcurrency` страниц сразу; из ждущих — сначала меньший номер страницы; страница `p` ждёт, пока остаток запаса нужен окнам, которые ещё могут попросить страницу меньше `p` (так вторые страницы всех дней раньше третьих при любом порядке ответов, а время не теряется на ожидание медленного дня, когда запаса хватает всем). Первые страницы всех дней уходят в очередь поставщика сразу, до любой второй.
6. **Предел.** Страницы не трогают последние **2** запроса предела (`LATER_PAGES_KEEP`: рейсы тура списка и ближайшие даты после поиска) и запросы отелей турфирмы, чья группа ещё не решила (`reserved`). Новая страница не начинается после **0,6** срока поиска (`LATER_PAGES_SHARE`: 15 с из 25), начатая — ограничена сроком поиска. Ошибка или пустая страница — у окна остаётся прочитанное, поиск не частичный (страница 1 отвечает за окно, как раньше). Поиск менеджера и поиск одного отеля — только первая страница.
7. **Журнал.** `search done`: `pages: [{ supplier, read, unread }]` (прочитано страниц окон и известно непрочитанных) у поиска по дням; `towns` — сколько курортов направления спрошено.
8. **Eval.** `ru-137-phuket-new-year` в существующем формате (`dates: 'new_year'`, `routes: { Таиланд: ['Алматы'] }`): поиск, в списке поездки через 31.12, нет «не нашлось». Мир сценариев — свой поддельный поиск (`eval-world.ts`), кандидатов он не сокращает: сценарий проверяет модель, а не п. 1; п. 1 проверяет `search-scope.int-spec`.

**Оценка запросов и времени (Kompas: 1,2–5,4 с на запрос, 8 сразу; часть 31 — 31 окно за 9,9 с; живой запрос задачи — 570 предложений Таиланда на 07.01 в 6 страницах, Пхукет 284 отеля):**

| Поиск | Было | Стало (запросы) | Стало (время) |
| --- | --- | --- | --- |
| Пхукет из Алматы, 07.01, 6–7 ночей | 1 окно по всему Таиланду (100 отелей, Паттайя и Бангкок) + 1 отелей турфирмы | 1 окно `TOWNS` = курорты Пхукета (3 страницы) + страницы 2–3 + 1 отелей турфирмы = 4 | ≈ 2 круга: 3–10 с (было 1 круг, 2–5 с) |
| то же без направления (вся страна) | 1 + 1 | 1 + 5 страниц + 1 = 7 | ≈ 2 круга: 3–10 с |
| Таиланд из Алматы, январь (без направления) | 31 + 5 = 36, ≈ 10 с | 31 + 5 + страницы до 15-й секунды (≈ 16: по 8 сразу, 2,5 с на круг) ≈ 52; потолок 80 − 2 | ≈ 17–20 с |
| Пхукет из Алматы, январь | 31 + 5 по всей стране | 31 + 5 по курортам Пхукета + ≈ 16 вторых страниц (на Пхукет нужно 62: по 2 на день) | ≈ 17–20 с |

## Global Constraints

1. Полный `pnpm check` не запускается: `pnpm typecheck`, eslint и prettier по изменённым файлам, затронутые файлы тестов по одному (`pnpm exec vitest run <файл>`), тесты с базой — по одному файлу (Mac 8 ГБ), `pnpm build`, `check-files.mjs`.
2. Живые поставщики и модель не используются.
3. Миграций нет; контракт и админка не меняются.

Инструменты применения: `T=/Users/gulbadam/Desktop/Own/untitled\ folder/.superpowers/stage3-wip/plan-tools`, `P=docs/superpowers/plans/2026-11-17-stage-10/34a-holiday-direction-pages.md`, рабочая папка — корень ветки.

---

### Task 1: Поездки с праздником — до сокращения «три самых дешёвых на отель»

**Files:**
- Create: `apps/api/src/search/holiday-direction.ts`, `apps/api/src/search/holiday-direction.spec.ts`
- Modify: `apps/api/src/search/search-store.ts` (`aiCandidates` — `alsoRanks`, `trips`), `apps/api/src/search/search.service.ts` (`#aiPage`), `apps/api/test/search-scope.int-spec.ts`

- [ ] **Step 1: Тесты**

Создайте `apps/api/src/search/holiday-direction.spec.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { heldRanks } from './holiday-direction.js';

const trip = (rank: number, hotel: string, checkIn: string, nights = 6) => ({
  rank,
  hotel,
  checkIn,
  nights,
});

describe('the trips of a holiday among the candidates (stage 10, part 34a)', () => {
  it('takes the cheapest trips of each hotel that hold the New Year, however many are cheaper before it', () => {
    const trips = [
      trip(1, 'a', '2026-12-17'),
      trip(2, 'a', '2026-12-18'),
      trip(3, 'b', '2026-12-17'),
      trip(4, 'a', '2026-12-19'),
      trip(5, 'a', '2026-12-26'),
      trip(6, 'b', '2026-12-27'),
      trip(7, 'a', '2026-12-27'),
      trip(8, 'a', '2026-12-28'),
      trip(9, 'a', '2026-12-29'),
      // Back on the 31st: the New Year at home.
      trip(10, 'b', '2026-12-25'),
    ];
    expect(heldRanks(trips, null, 3)).toEqual([5, 6, 7, 8]);
    expect(heldRanks(trips, null, 1)).toEqual([5, 6]);
  });

  it('takes those that hold the days of an occasion, in the order of their price whatever the order given', () => {
    const may = { from: '2027-05-01', to: '2027-05-09' };
    const trips = [
      trip(3, 'b', '2027-05-03'),
      trip(2, 'a', '2027-04-25'),
      trip(1, 'a', '2027-05-02'),
    ];
    expect(heldRanks(trips, may, 3)).toEqual([1, 3]);
  });
});
```

Новый тест — после «lists the trips back before the holiday…»:

#### Правка `apps/api/test/search-scope.int-spec.ts`

Было:

```ts
    const found = await search(owner({ adults: 4 }), { ...NEW_YEAR, direction: 'Кемер' });
    expect(listed(found)).toEqual([['Kompas Kemer Beach', `${YEAR}-12-24`, 6]]);
    expect(found.newYearMissed).toBe(true);
    expect(found.beforeNewYear).toBeUndefined();
  });
```

Стало:

```ts
    const found = await search(owner({ adults: 4 }), { ...NEW_YEAR, direction: 'Кемер' });
    expect(listed(found)).toEqual([['Kompas Kemer Beach', `${YEAR}-12-24`, 6]]);
    expect(found.newYearMissed).toBe(true);
    expect(found.beforeNewYear).toBeUndefined();
  });

  it('lists the trips over the New Year when the three cheapest of every hotel are back before it (stage 10, part 34a)', async () => {
    // The dialogue of 26.11: «Пхукет из Алматы на Новый год», 17.12–07.01 by days — the three
    // cheapest of every hotel departed before the 26th, and the list said none held the 31st.
    const first = `${YEAR}-12-17` > daysFromToday(1) ? `${YEAR}-12-17` : daysFromToday(1);
    const over = (date: string) => date >= `${YEAR}1226`;
    kompasFake.reply('SearchTour_PRICES', (params) =>
      pricesAnswer(
        params,
        over(params['CHECKIN_BEG'] ?? '')
          ? HOTELS.map((hotel) => ({ ...hotel, price: hotel.price + 300 }))
          : HOTELS,
      ),
    );
    const query = owner({ checkIn: { from: first, to: `${YEAR + 1}-01-07` }, adults: 3 });
    const found = await search(
      query,
      {
        forAi: true,
        pageSize: 5,
        occasion: { from: `${YEAR}-12-31`, to: `${YEAR}-12-31` },
        direction: 'Белек',
      },
      {
        'search.windowDays': 1,
        'search.maxRequestsPerSearch': 60,
        'search.supplierConcurrency': 8,
      },
    );

    expect(found.occasionMissed).toBeUndefined();
    expect(found.direction).toBe('Белек');
    expect(hotelsOf(found).sort()).toEqual(BELEK);
    // Over the 31st: the departures of the 26th to the 31st for 6 nights.
    for (const offer of found.offers) {
      expect(offer.checkIn >= `${YEAR}-12-26` && offer.checkIn <= `${YEAR}-12-31`).toBe(true);
    }
  });
```

- [ ] **Step 2: Тесты падают**

```bash
pnpm exec vitest run apps/api/src/search/holiday-direction.spec.ts 2>&1 | grep -E "Tests |FAIL|Error" | head -5
pnpm exec vitest run apps/api/test/search-scope.int-spec.ts 2>&1 | grep -E "Tests |FAIL|expected" | head -8
```

Expected: `holiday-direction.spec` — нет модуля `./holiday-direction.js`; `search-scope.int-spec` — падает новый тест (`occasionMissed` — `true`).

- [ ] **Step 3: Код**

Создайте `apps/api/src/search/holiday-direction.ts`:

```ts
import { type DateWindow, holdsOccasion, spansNewYear } from './search-plan.js';

/*
 * The holiday and the direction of the AI's search (stage 10, part 34a: the dialogue of 26.11 —
 * «Пхукет из Алматы на Новый год» was told «на Новый год туров не нашлось» though 57 of the 159
 * offers of the search held the 31st). Pure functions.
 */

/** A trip of a search as the candidates of a holiday read it: its rank, hotel, departure, nights. */
export interface TripRank {
  rank: number;
  hotel: string;
  checkIn: string;
  nights: number;
}

/**
 * The ranks of the `perHotel` cheapest trips of each hotel that hold the days `days` (holdsOccasion;
 * null — the New Year, spansNewYear), cheapest first: candidates of the AI's list beside the
 * `perHotel` cheapest of every hotel, which may all be before the holiday.
 */
export function heldRanks(
  trips: readonly TripRank[],
  days: DateWindow | null,
  perHotel: number,
): number[] {
  const taken = new Map<string, number>();
  const ranks: number[] = [];
  for (const trip of [...trips].sort((one, other) => one.rank - other.rank)) {
    const holds =
      days === null
        ? spansNewYear(trip.checkIn, trip.nights)
        : holdsOccasion(trip.checkIn, trip.nights, days);
    const count = taken.get(trip.hotel) ?? 0;
    if (!holds || count >= perHotel) continue;
    taken.set(trip.hotel, count + 1);
    ranks.push(trip.rank);
  }
  return ranks;
}
```

#### Правка `apps/api/src/search/search-store.ts`

Было:

```ts
import { DATABASE_POOL, InjectDb } from '../db/database.module.js';
```

Стало:

```ts
import { DATABASE_POOL, InjectDb } from '../db/database.module.js';
import type { TripRank } from './holiday-direction.js';
```

#### Правка `apps/api/src/search/search-store.ts`

Было:

```ts
   * of the agency's list, dearer than most) — the `perHotel` cheapest offers of these hotels too,
   * beyond `max`; the order by price stays.
   */
  async aiCandidates(
    searchId: string,
    options: {
      perHotel: number;
      max: number;
      score: number;
      /** The reviews a rating needs (`search.minReviews`); none — MIN_RATING_REVIEWS. */
      minReviews?: number;
      alsoHotels?: readonly string[];
    },
  ): Promise<(StoredOffer & { rated: boolean })[]> {
    const cheapest = await this.#candidates(searchId, options).limit(options.max);
    const also = options.alsoHotels ?? [];
    if (also.length === 0) return cheapest;
    const more = await this.#candidates(searchId, options).where(
      and(this.#candidatesOf(searchId, options.perHotel), inArray(hotelKeyOfOffer, [...also])),
    );
    const byId = new Map(cheapest.map((offer) => [offer.id, offer]));
    for (const offer of more) byId.set(offer.id, offer);
    return [...byId.values()].sort((one, other) => one.rank - other.rank);
  }
```

Стало:

```ts
   * of the agency's list, dearer than most) — the `perHotel` cheapest offers of these hotels too,
   * beyond `max`; the order by price stays. `alsoRanks` (stage 10, part 34a: the trips that hold the
   * holiday asked, heldRanks) — these offers too, beyond `max`.
   */
  async aiCandidates(
    searchId: string,
    options: {
      perHotel: number;
      max: number;
      score: number;
      /** The reviews a rating needs (`search.minReviews`); none — MIN_RATING_REVIEWS. */
      minReviews?: number;
      alsoHotels?: readonly string[];
      alsoRanks?: readonly number[];
    },
  ): Promise<(StoredOffer & { rated: boolean })[]> {
    const cheapest = await this.#candidates(searchId, options).limit(options.max);
    const also = options.alsoHotels ?? [];
    const ranks = options.alsoRanks ?? [];
    if (also.length === 0 && ranks.length === 0) return cheapest;
    const more = [
      ...(also.length === 0
        ? []
        : await this.#candidates(searchId, options).where(
            and(
              this.#candidatesOf(searchId, options.perHotel),
              inArray(hotelKeyOfOffer, [...also]),
            ),
          )),
      ...(ranks.length === 0
        ? []
        : await this.#candidates(searchId, options).where(
            and(eq(offers.searchId, searchId), inArray(offers.rank, [...ranks])),
          )),
    ];
    const byId = new Map(cheapest.map((offer) => [offer.id, offer]));
    for (const offer of more) byId.set(offer.id, offer);
    return [...byId.values()].sort((one, other) => one.rank - other.rank);
  }

  /**
   * Every trip of a search by its rank, cheapest first (stage 10, part 34a: heldRanks): its hotel
   * (`hotel_key`, else the supplier's own), its departure and nights.
   */
  async trips(searchId: string): Promise<TripRank[]> {
    return this.db
      .select({
        rank: offers.rank,
        hotel: hotelKeyOfOffer,
        checkIn: offers.checkIn,
        nights: offers.nights,
      })
      .from(offers)
      .where(eq(offers.searchId, searchId))
      .orderBy(asc(offers.rank));
  }
```

#### Правка `apps/api/src/search/search.service.ts`

Было:

```ts
  spanOf,
} from './search-calendar.js';
```

Стало:

```ts
  spanOf,
} from './search-calendar.js';
import { heldRanks } from './holiday-direction.js';
```

#### Правка `apps/api/src/search/search.service.ts`

Было:

```ts
    const candidates = await this.store.aiCandidates(search.id, {
      perHotel: AI_OFFERS_PER_HOTEL,
      max: AI_CANDIDATES_MAX,
      score,
      minReviews,
      alsoHotels: [...marks.keys()],
    });
```

Стало:

```ts
    // The trips that hold the holiday asked (stage 10, part 34a: «Пхукет из Алматы на Новый год»,
    // 17.12–07.01 — the three cheapest of every hotel were back before it, and the list said none
    // held the 31st, though 57 of 159 offers did): the cheapest of each hotel among them are
    // candidates too, before the scope keeps those that hold it.
    const heldDays =
      asked.occasion !== undefined &&
      canHoldOccasion(search.query.checkIn, search.query.nights, asked.occasion)
        ? asked.occasion
        : undefined;
    const overNewYear =
      asked.newYear === true && canSpanNewYear(search.query.checkIn, search.query.nights);
    const held =
      heldDays === undefined && !overNewYear
        ? []
        : heldRanks(await this.store.trips(search.id), heldDays ?? null, AI_OFFERS_PER_HOTEL);
    const candidates = await this.store.aiCandidates(search.id, {
      perHotel: AI_OFFERS_PER_HOTEL,
      max: AI_CANDIDATES_MAX,
      score,
      minReviews,
      alsoHotels: [...marks.keys()],
      alsoRanks: held,
    });
```

- [ ] **Step 4: Тесты проходят, типы**

```bash
pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && echo types-ok
pnpm exec vitest run apps/api/src/search/holiday-direction.spec.ts apps/api/src/search/ai-scope.spec.ts 2>&1 | grep -E "Tests |FAIL"
pnpm exec vitest run apps/api/test/search-scope.int-spec.ts 2>&1 | grep -E "Tests |FAIL"
pnpm exec vitest run apps/api/test/hotel-matches.int-spec.ts 2>&1 | grep -E "Tests |FAIL"
```

Expected: `types-ok`; проходят.

- [ ] **Step 5: Коммит**

```bash
git add apps/api/src/search/holiday-direction.ts apps/api/src/search/holiday-direction.spec.ts apps/api/src/search/search-store.ts apps/api/src/search/search.service.ts apps/api/test/search-scope.int-spec.ts
git commit -m "feat: the trips that hold the holiday are candidates of the AI's list before the three cheapest of a hotel are cut

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 2: Курорты направления — у поставщика; `resorts` не сужает направление до одноимённого курорта

**Files:**
- Create: `apps/api/src/ai/ai-direction-resorts.spec.ts`
- Modify (replace): `apps/api/src/search/holiday-direction.ts`, `apps/api/src/search/holiday-direction.spec.ts`
- Modify: `apps/api/src/search/search-plan.ts` (`queryHash` — `towns`), `apps/api/src/search/search-catalog.ts` (`directionResorts`), `apps/api/src/search/search.service.ts` (`search`, `#directionTowns`, журнал), `apps/api/src/ai/ai-tools.ts` (`#resortsOf`), `apps/api/test/search-scope.int-spec.ts`

- [ ] **Step 1: Тесты**

Замените содержимое `apps/api/src/search/holiday-direction.spec.ts`:

```ts
import type { SearchQuery } from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import { heldRanks, resortsBeyondDirection, townsKey } from './holiday-direction.js';
import { queryHash } from './search-plan.js';

const trip = (rank: number, hotel: string, checkIn: string, nights = 6) => ({
  rank,
  hotel,
  checkIn,
  nights,
});

describe('the trips of a holiday among the candidates (stage 10, part 34a)', () => {
  it('takes the cheapest trips of each hotel that hold the New Year, however many are cheaper before it', () => {
    const trips = [
      trip(1, 'a', '2026-12-17'),
      trip(2, 'a', '2026-12-18'),
      trip(3, 'b', '2026-12-17'),
      trip(4, 'a', '2026-12-19'),
      trip(5, 'a', '2026-12-26'),
      trip(6, 'b', '2026-12-27'),
      trip(7, 'a', '2026-12-27'),
      trip(8, 'a', '2026-12-28'),
      trip(9, 'a', '2026-12-29'),
      // Back on the 31st: the New Year at home.
      trip(10, 'b', '2026-12-25'),
    ];
    expect(heldRanks(trips, null, 3)).toEqual([5, 6, 7, 8]);
    expect(heldRanks(trips, null, 1)).toEqual([5, 6]);
  });

  it('takes those that hold the days of an occasion, in the order of their price whatever the order given', () => {
    const may = { from: '2027-05-01', to: '2027-05-09' };
    const trips = [
      trip(3, 'b', '2027-05-03'),
      trip(2, 'a', '2027-04-25'),
      trip(1, 'a', '2027-05-02'),
    ];
    expect(heldRanks(trips, may, 3)).toEqual([1, 3]);
  });
});

describe('the resorts beside the direction chosen (stage 10, part 34a)', () => {
  it('drops the direction itself from the resorts, by its name or a supplier’s name of it', () => {
    expect(resortsBeyondDirection(['Пхукет'], 'Пхукет', [])).toEqual([]);
    expect(resortsBeyondDirection(['пхукет', 'Патонг'], 'Пхукет', [])).toEqual(['Патонг']);
    expect(
      resortsBeyondDirection(['Phu Quoc'], 'Фукуок', [
        { supplier: 'Phu Quoc', customer: 'Фукуок' },
      ]),
    ).toEqual([]);
  });

  it('keeps the resorts of a search without a direction', () => {
    expect(resortsBeyondDirection(['Пхукет'], null, [])).toEqual(['Пхукет']);
    expect(resortsBeyondDirection(['Пхукет'], '  ', [])).toEqual(['Пхукет']);
  });
});

describe('the towns of the direction in the key of the cache (stage 10, part 34a)', () => {
  const QUERY: SearchQuery = {
    departure: 'Алматы',
    country: 'Таиланд',
    resorts: [],
    checkIn: { from: '2027-01-07', to: '2027-01-07' },
    nights: { from: 6, to: 7 },
    adults: 2,
    childrenAges: [],
    meals: [],
    stars: [],
  };

  it('writes the towns of each supplier in order, and makes them a part of the key', () => {
    const towns = new Map([
      ['s2', ['9', '10']],
      ['s1', ['5']],
    ]);
    expect(townsKey(towns)).toEqual(['s1:5', 's2:10,9']);
    expect(townsKey(new Map())).toEqual([]);
    expect(queryHash(QUERY, undefined, true, false, townsKey(towns))).not.toBe(
      queryHash(QUERY, undefined, true),
    );
    expect(queryHash(QUERY, undefined, true, false, [])).toBe(queryHash(QUERY, undefined, true));
  });
});
```

Создайте `apps/api/src/ai/ai-direction-resorts.spec.ts`:

```ts
import {
  type OfferSummary,
  type SearchQuery,
  type SearchResults,
  type SearchSupplierStatus,
  type SettingKey,
  settingDefinition,
} from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import type { SearchOptions } from '../search/search.service.js';
import { AiTools } from './ai-tools.js';

/*
 * The resorts the model passes beside the direction chosen (stage 10, part 34a: the dialogue of
 * 26.11 — `direction: "Пхукет"` with `resorts: ["Пхукет"]` left the 9 hotels of the town of the
 * name, none of Patong, Karon, Kamala): the direction itself is no resort of it.
 */

const unused = () => Promise.reject(new Error('not used by this test'));
const settings = {
  get: (key: SettingKey) => Promise.resolve(settingDefinition(key).default),
} as never;
const CONTEXT = { conversationId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d12' };
const STATUS: SearchSupplierStatus = {
  supplier: 'kompas',
  name: 'Kompas',
  outcome: 'ok',
  requests: 1,
  offers: 1,
  narrowed: false,
  error: null,
  busy: false,
  skipReason: null,
};
/** The next year: the dates of the tests never pass. */
const Y = new Date().getFullYear() + 1;
const OFFER: OfferSummary = {
  id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f01',
  supplier: 'kompas',
  hotel: 'Novotel Phuket Kamala Beach',
  resort: 'Камала',
  stars: 4,
  category: '4*',
  room: 'Superior',
  meal: 'BB',
  checkIn: `${Y}-01-07`,
  nights: 6,
  adults: 2,
  childrenAges: [],
  price: 2_754,
  currency: 'USD',
  priceKgs: null,
  kgsRate: null,
  hotelAvailability: 'yes',
  flightThere: 'yes',
  flightBack: 'yes',
  instantConfirmation: null,
  hotelLink: null,
  tourLink: null,
};
const FOUND: SearchResults = {
  kind: 'results',
  searchId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f00',
  partial: false,
  cached: false,
  searchedAt: '2026-11-26T05:00:00.000Z',
  suppliers: [STATUS],
  total: 1,
  offers: [OFFER],
};

/** The tools over a search that answers FOUND; what it was asked. */
function toolsWith() {
  const searched: { query: SearchQuery; options: SearchOptions }[] = [];
  const tools = new AiTools(
    {
      search: (query, options) => {
        searched.push({ query, options: options ?? {} });
        return Promise.resolve(FOUND);
      },
      departuresTo: () => Promise.resolve(['Алматы']),
      datePrices: () => Promise.resolve([]),
      emptyLook: () => Promise.resolve({ noSeats: [], nearest: [] }),
      nearDates: () => Promise.resolve({ rows: [], requests: 1 }),
    },
    { options: unused },
    {
      number: (_id, ids) => Promise.resolve(new Map(ids.map((id, index) => [id, index + 1]))),
      find: unused,
      current: () => Promise.resolve([]),
    },
    settings,
    { create: unused },
    { active: unused },
  );
  return { tools, searched };
}

const INPUT = {
  departure: 'Алматы',
  country: 'Таиланд',
  resorts: ['Пхукет'],
  check_in_from: `${Y}-01-07`,
  check_in_to: `${Y}-01-07`,
  nights_from: 6,
  nights_to: 7,
  adults: 2,
  children_ages: [],
  meals: [],
  stars: [],
  budget_max: null,
  budget_currency: null,
  destination: 'Пхукет',
  direction: 'Пхукет' as string | null,
  new_year: false,
  cheaper: false,
  rooms: null,
  return_date: null,
  must_include: null,
  occasion: null,
};
const call = (tools: AiTools, more: Partial<typeof INPUT> = {}) =>
  tools.call('search_tours', JSON.stringify({ ...INPUT, ...more }), CONTEXT);

describe('the direction chosen and the resorts beside it (stage 10, part 34a)', () => {
  it('searches the whole direction when the model passes it as a resort too', async () => {
    const { tools, searched } = toolsWith();

    await call(tools);

    expect(searched).toHaveLength(1);
    expect(searched[0]!.query.resorts).toEqual([]);
    expect(searched[0]!.options.direction).toBe('Пхукет');
  });

  it('keeps a resort within the direction, and the resorts of a search without a direction', async () => {
    const { tools, searched } = toolsWith();

    await call(tools, { resorts: ['Пхукет', 'Патонг'] });
    await call(tools, { direction: null });

    expect(searched.map((one) => one.query.resorts)).toEqual([['Патонг'], ['Пхукет']]);
  });
});
```

#### Правка `apps/api/test/search-scope.int-spec.ts`

Было:

```ts
  it('the owner’s case: «Белек» lists the agency hotels of Belek over the New Year from the cache of the search — no other resort, no request more', async () => {
```

Стало:

```ts
  it('the owner’s case: «Белек» lists the agency hotels of Belek over the New Year, asking the towns of Belek — no other resort', async () => {
```

#### Правка `apps/api/test/search-scope.int-spec.ts`

Было:

```ts
      const chosen = await search(query, { ...NEW_YEAR, direction: 'Белек' }, cache);

      expect(priceRequests(kompasFake.requests)).toHaveLength(requests);
      expect(chosen.cached).toBe(true);
```

Стало:

```ts
      const chosen = await search(query, { ...NEW_YEAR, direction: 'Белек' }, cache);

      // Stage 10, part 34a: the towns of Belek are asked — a search of its own, not the country's.
      const belek = priceRequests(kompasFake.requests).slice(requests);
      expect(belek.length).toBeGreaterThan(0);
      expect(belek.every((request) => request.params['TOWNS'] === '54')).toBe(true);
      expect(chosen.cached).toBe(false);
```

#### Правка `apps/api/test/search-scope.int-spec.ts`

Было:

```ts
    expect(found.offers).toEqual([]);
    expect(found.directionUnknown).toBe(true);
    expect(names(found)).toEqual(TURKEY);
  });
```

Стало:

```ts
    expect(found.offers).toEqual([]);
    expect(found.directionUnknown).toBe(true);
    expect(names(found)).toEqual(TURKEY);
  });

  it('asks the suppliers for the towns of the direction chosen, and the whole country without them (stage 10, part 34a)', async () => {
    const towns = () => [
      ...new Set(
        priceRequests(kompasFake.requests).map((request) => request.params['TOWNS'] ?? ''),
      ),
    ];
    const found = await search(owner({ adults: 12 }), { ...NEW_YEAR, direction: 'Belek' });
    expect(towns()).toEqual(['54']);
    expect(found.direction).toBe('Белек');

    kompasFake.reset();
    answerAll();
    await search(owner({ adults: 12 }), { ...NEW_YEAR, direction: 'на море' });
    expect(towns()).toEqual(['']);
  });
```

- [ ] **Step 2: Тесты падают**

```bash
pnpm exec vitest run apps/api/src/search/holiday-direction.spec.ts apps/api/src/ai/ai-direction-resorts.spec.ts 2>&1 | grep -E "Tests |FAIL|Error" | head -8
pnpm exec vitest run apps/api/test/search-scope.int-spec.ts 2>&1 | grep -E "Tests |FAIL" | head -8
```

Expected: `holiday-direction.spec` — нет `resortsBeyondDirection`, `townsKey`; `ai-direction-resorts.spec` — `resorts` остаются `['Пхукет']`; `search-scope.int-spec` — падают «the owner’s case» (`TOWNS` нет, поиск из кэша) и «asks the suppliers for the towns».

- [ ] **Step 3: Код**

Замените содержимое `apps/api/src/search/holiday-direction.ts`:

```ts
import type { DirectionName } from '@amin/contracts';
import { namesAgree, placesSaid } from './ai-scope.js';
import { type DateWindow, holdsOccasion, spansNewYear } from './search-plan.js';

/*
 * The holiday and the direction of the AI's search (stage 10, part 34a: the dialogue of 26.11 —
 * «Пхукет из Алматы на Новый год» was told «на Новый год туров не нашлось» though 57 of the 159
 * offers of the search held the 31st; the model passed `resorts: ["Пхукет"]` beside `direction:
 * "Пхукет"`, and the 9 hotels of the town of the name were left of the island). Pure functions.
 */

/** A trip of a search as the candidates of a holiday read it: its rank, hotel, departure, nights. */
export interface TripRank {
  rank: number;
  hotel: string;
  checkIn: string;
  nights: number;
}

/**
 * The ranks of the `perHotel` cheapest trips of each hotel that hold the days `days` (holdsOccasion;
 * null — the New Year, spansNewYear), cheapest first: candidates of the AI's list beside the
 * `perHotel` cheapest of every hotel, which may all be before the holiday.
 */
export function heldRanks(
  trips: readonly TripRank[],
  days: DateWindow | null,
  perHotel: number,
): number[] {
  const taken = new Map<string, number>();
  const ranks: number[] = [];
  for (const trip of [...trips].sort((one, other) => one.rank - other.rank)) {
    const holds =
      days === null
        ? spansNewYear(trip.checkIn, trip.nights)
        : holdsOccasion(trip.checkIn, trip.nights, days);
    const count = taken.get(trip.hotel) ?? 0;
    if (!holds || count >= perHotel) continue;
    taken.set(trip.hotel, count + 1);
    ranks.push(trip.rank);
  }
  return ranks;
}

/**
 * The resorts the model passed beside the direction chosen, without those that are the direction
 * itself — its name, or a supplier's name of it by `search.directionNames` (placesSaid, namesAgree):
 * «Пхукет» beside the direction «Пхукет» is the whole of it, not its town of the name; another
 * resort («Патонг») narrows it, as the customer asked. No direction — the resorts as they are.
 */
export function resortsBeyondDirection(
  resorts: readonly string[],
  direction: string | null,
  names: readonly DirectionName[],
): string[] {
  const said = direction?.trim() ?? '';
  if (said === '' || resorts.length === 0) return [...resorts];
  const own = placesSaid(names, said);
  return resorts.filter((resort) => !own.some((name) => namesAgree(name, resort)));
}

/** The towns of the direction asked as a part of the key of the cache: `supplier:id,id`, in order. */
export function townsKey(towns: ReadonlyMap<string, readonly string[]>): string[] {
  return [...towns].map(([supplier, ids]) => `${supplier}:${[...ids].sort().join(',')}`).sort();
}
```

#### Правка `apps/api/src/search/search-plan.ts`

Было:

```ts
export function queryHash(
  query: SearchQuery,
  hotel?: { key: string; windows?: readonly DateWindow[] },
  agency = false,
  newYear: boolean | DateWindow = false,
): string {
  const normalized = normalizeQuery(query);
  const canonical = JSON.stringify([
    // The AI's search that asks for the hotels of the agency's list apart (stage 10, part 2).
    ...(agency ? ['agency'] : []),
```

Стало:

```ts
export function queryHash(
  query: SearchQuery,
  hotel?: { key: string; windows?: readonly DateWindow[] },
  agency = false,
  newYear: boolean | DateWindow = false,
  towns: readonly string[] = [],
): string {
  const normalized = normalizeQuery(query);
  const canonical = JSON.stringify([
    // The AI's search that asks for the hotels of the agency's list apart (stage 10, part 2).
    ...(agency ? ['agency'] : []),
    // The towns of the direction chosen asked of the suppliers (stage 10, part 34a: townsKey).
    ...(towns.length > 0 ? ['towns', ...towns] : []),
```

#### Правка `apps/api/src/search/search-catalog.ts`

Было:

```ts
      if (!places.some((one) => namesPlaceStrictly(one, names))) continue;
      found.set(row.supplierId, [...(found.get(row.supplierId) ?? []), row.externalId]);
    }
    return found;
  }
```

Стало:

```ts
      if (!places.some((one) => namesPlaceStrictly(one, names))) continue;
      found.set(row.supplierId, [...(found.get(row.supplierId) ?? []), row.externalId]);
    }
    return found;
  }

  /**
   * The towns of the direction `place` the AI's search asks a supplier for (stage 10, part 34a):
   * resortsOfPlace of a supplier whose towns of the country have regions — without them the name
   * of an island («Пхукет») is its town of the name, not the direction; a supplier with none of
   * them, or without regions, has no entry and is asked for the whole country.
   */
  async directionResorts(
    place: string | readonly string[],
    plans: readonly SupplierPlan[],
  ): Promise<Map<string, string[]>> {
    const found = await this.resortsOfPlace(place, plans);
    if (found.size === 0) return found;
    const regioned = await this.db
      .selectDistinct({ supplierId: supplierResorts.supplierId })
      .from(supplierResorts)
      .where(
        and(
          or(
            ...plans
              .filter((plan) => found.has(plan.supplier.id))
              .map((plan) =>
                and(
                  eq(supplierResorts.supplierId, plan.supplier.id),
                  eq(supplierResorts.countryExternalId, plan.countryId),
                ),
              ),
          ),
          isNotNull(supplierResorts.regionName),
          sql`${supplierResorts.active}`,
        ),
      );
    const kept = new Set(regioned.map((row) => row.supplierId));
    return new Map([...found].filter(([supplierId]) => kept.has(supplierId)));
  }
```

#### Правка `apps/api/src/search/search.service.ts`

Было:

```ts
import { heldRanks } from './holiday-direction.js';
```

Стало:

```ts
import { heldRanks, townsKey } from './holiday-direction.js';
```

#### Правка `apps/api/src/search/search.service.ts`

Было:

```ts
    const hash = queryHash(
      query,
      options.hotel === undefined
        ? undefined
        : {
            key: options.hotel.key,
            ...(options.hotel.windows === undefined ? {} : { windows: options.hotel.windows }),
          },
      agencyAsked,
      occasion ?? newYear,
    );
```

Стало:

```ts
    // The towns of the direction chosen (stage 10, part 34a: the dialogue of 26.11 — «Пхукет»
    // asked of the whole of Thailand, the first page of a day the cheapest hundred hotels of
    // Pattaya and Bangkok): the AI's search asks the suppliers for them; read before the cache,
    // they are a part of its key — the search of the country is not that of the direction.
    const direction =
      agencyAsked && query.resorts.length === 0 ? (options.direction?.trim() ?? '') : '';
    const early =
      direction === ''
        ? undefined
        : await this.catalog.match(query, await this.suppliers.searchable());
    const towns =
      early?.kind === 'matched'
        ? await this.#directionTowns(direction, early.plans)
        : new Map<string, string[]>();
    const hash = queryHash(
      query,
      options.hotel === undefined
        ? undefined
        : {
            key: options.hotel.key,
            ...(options.hotel.windows === undefined ? {} : { windows: options.hotel.windows }),
          },
      agencyAsked,
      occasion ?? newYear,
      townsKey(towns),
    );
```

#### Правка `apps/api/src/search/search.service.ts`

Было:

```ts
    const match = await this.catalog.match(query, await this.suppliers.searchable());
    if (match.kind !== 'matched') return match;
    const [limitSet, concurrencySet, rates] = await Promise.all([
```

Стало:

```ts
    const match = early ?? (await this.catalog.match(query, await this.suppliers.searchable()));
    if (match.kind !== 'matched') return match;
    for (const plan of match.plans) {
      const ids = towns.get(plan.supplier.id);
      if (ids !== undefined) plan.resortIds = ids;
    }
    const [limitSet, concurrencySet, rates] = await Promise.all([
```

#### Правка `apps/api/src/search/search.service.ts`

Было:

```ts
        ...(calendarLog.length === 0 ? {} : { calendar: calendarLog }),
        ...(retried === 0 ? {} : { retried }),
      },
      'search done',
```

Стало:

```ts
        ...(calendarLog.length === 0 ? {} : { calendar: calendarLog }),
        ...(retried === 0 ? {} : { retried }),
        // The towns of the direction asked of the suppliers (stage 10, part 34a).
        ...(towns.size === 0 ? {} : { towns: [...towns.values()].flat().length }),
      },
      'search done',
```

#### Правка `apps/api/src/search/search.service.ts`

Было:

```ts
    if (towns.size > 0) return towns;
    return (place.direction?.trim() ?? '') !== '' ? null : undefined;
  }
```

Стало:

```ts
    if (towns.size > 0) return towns;
    return (place.direction?.trim() ?? '') !== '' ? null : undefined;
  }

  /**
   * The towns of the direction chosen the AI's search asks each supplier for (stage 10, part 34a:
   * SearchCatalog.directionResorts of the names of `direction`, placesSaid), by the supplier's id.
   * Unread — none: the whole country is asked, as before.
   */
  async #directionTowns(
    direction: string,
    plans: readonly SupplierPlan[],
  ): Promise<Map<string, string[]>> {
    try {
      return await this.catalog.directionResorts(await this.#placesSaid(direction), plans);
    } catch (error) {
      this.logger.warn(
        { err: error },
        'the towns of the direction were not read: the whole country is asked',
      );
      return new Map();
    }
  }
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
  type OfferPickReason,
  SEARCH_MAX_ADULTS,
```

Стало:

```ts
  type OfferPickReason,
  parseDirectionNames,
  SEARCH_MAX_ADULTS,
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
import { isRegularOffer } from '../search/flight-kind.js';
```

Стало:

```ts
import { isRegularOffer } from '../search/flight-kind.js';
import { resortsBeyondDirection } from '../search/holiday-direction.js';
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
  async #departure(): Promise<string> {
    return (await settingOf(this.settings, 'search.defaultDeparture')).city;
  }
```

Стало:

```ts
  async #departure(): Promise<string> {
    return (await settingOf(this.settings, 'search.defaultDeparture')).city;
  }

  /**
   * The resorts of a search (stage 10, part 34a): those the model passed, without the direction
   * chosen itself (resortsBeyondDirection: `resorts: ["Пхукет"]` beside `direction: "Пхукет"` is
   * the whole of the direction, not its town of the name).
   */
  async #resortsOf(input: {
    resorts: readonly string[];
    direction: string | null;
  }): Promise<string[]> {
    if (input.direction === null || input.resorts.length === 0) return [...input.resorts];
    const names = await settingOf(this.settings, 'search.directionNames');
    return resortsBeyondDirection(
      input.resorts,
      input.direction,
      parseDirectionNames(names.names).names,
    );
  }
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
          resorts: input.resorts,
          checkIn: trip.checkIn,
```

Стало:

```ts
          resorts: await this.#resortsOf(input),
          checkIn: trip.checkIn,
```

- [ ] **Step 4: Тесты проходят, типы**

```bash
pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && echo types-ok
pnpm exec vitest run apps/api/src/search/holiday-direction.spec.ts apps/api/src/ai/ai-direction-resorts.spec.ts apps/api/src/search/search-plan.spec.ts apps/api/src/ai/ai-occasion.spec.ts apps/api/src/ai/ai-tools.spec.ts 2>&1 | grep -E "Tests |FAIL"
pnpm exec vitest run apps/api/test/search-scope.int-spec.ts 2>&1 | grep -E "Tests |FAIL"
```

Expected: `types-ok`; проходят.

- [ ] **Step 5: Коммит**

```bash
git add apps/api/src/search/holiday-direction.ts apps/api/src/search/holiday-direction.spec.ts apps/api/src/ai/ai-direction-resorts.spec.ts apps/api/src/search/search-plan.ts apps/api/src/search/search-catalog.ts apps/api/src/search/search.service.ts apps/api/src/ai/ai-tools.ts apps/api/test/search-scope.int-spec.ts
git commit -m "feat: the AI's search asks the suppliers for the towns of the direction chosen; the direction passed as a resort is the whole of it

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 3: Все страницы дня — вторые страницы всех дней раньше третьих, в запасе запросов и срока

**Files:**
- Create: `apps/api/src/search/search-pages.ts`, `apps/api/src/search/search-pages.spec.ts`, `apps/api/test/search-pages.int-spec.ts`
- Modify: `apps/api/src/search/search.service.ts` (`RequestOutcome.pages`, `PlanAsks.pagesUntil`, `#askPlans`, `#askSupplier`, `#more`, `#request`, журнал, `pagesOf`)

- [ ] **Step 1: Тесты**

Создайте `apps/api/src/search/search-pages.spec.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { LATER_PAGES_KEEP, LATER_PAGES_SHARE, type PageLeave, PageTurns } from './search-pages.js';

/** Turns over a limit of `spare.left` requests: each page asked takes one, none at `keep` or less. */
const turnsOf = (most: number, spare: { left: number }, keep = 0) =>
  new PageTurns(
    most,
    (lower): PageLeave => (spare.left <= keep ? 'stop' : spare.left - lower > keep ? 'go' : 'wait'),
    () => {
      spare.left -= 1;
    },
  );

describe('the turns of the later pages of a supplier (stage 10, part 34a)', () => {
  it('keeps what is left for the second pages of every window before a third one', async () => {
    const spare = { left: 3 };
    const turns = turnsOf(8, spare);
    const [a, b, c] = [turns.lane(), turns.lane(), turns.lane()];

    expect(await a.turn()).toBe(true);
    a.done();
    // Two windows may still want their second page: the third of `a` waits, then has none left.
    const third = a.turn();
    expect(await b.turn()).toBe(true);
    b.done();
    expect(await c.turn()).toBe(true);
    c.done();
    expect(await third).toBe(false);
    expect(spare.left).toBe(0);
  });

  it('lets a page wait for a lower one go when that window ends', async () => {
    const spare = { left: 2 };
    const turns = turnsOf(8, spare);
    const [a, b] = [turns.lane(), turns.lane()];
    expect(await a.turn()).toBe(true);
    a.done();

    let third: boolean | undefined;
    const asked = a.turn().then((go) => {
      third = go;
    });
    await Promise.resolve();
    expect(third).toBeUndefined();
    b.end();
    await asked;

    expect(third).toBe(true);
    expect(spare.left).toBe(0);
  });

  it('asks `most` pages at a time', async () => {
    const spare = { left: 10 };
    const turns = turnsOf(1, spare);
    const [a, b] = [turns.lane(), turns.lane()];
    expect(await a.turn()).toBe(true);

    let started = false;
    const next = b.turn().then((go) => {
      started = go;
    });
    await Promise.resolve();
    expect(started).toBe(false);
    a.done();
    await next;

    expect(started).toBe(true);
    expect(spare.left).toBe(8);
  });

  it('gives up every waiting page at once, and a window given up asks nothing more', async () => {
    const spare = { left: 1 };
    const turns = turnsOf(8, spare);
    const [a, b] = [turns.lane(), turns.lane()];

    expect(await a.turn()).toBe(true);
    expect(await b.turn()).toBe(false);
    b.end();
    expect(await b.turn()).toBe(false);
    expect(spare.left).toBe(0);
  });

  it('keeps two requests of the limit and starts no page after 0,6 of the deadline', () => {
    expect(LATER_PAGES_KEEP).toBe(2);
    expect(LATER_PAGES_SHARE).toBe(0.6);
  });
});
```

Создайте `apps/api/test/search-pages.int-spec.ts`:

```ts
import type { CountrySuppliers, KgsRates, SearchQuery } from '@amin/contracts';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { inArray } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { Db } from '../src/db/client.js';
import { DATABASE } from '../src/db/database.module.js';
import { destinationCalendar, searches, suppliers } from '../src/db/schema.js';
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

const KOMPAS_TOKEN = 'fake-samo-token-pages-kompas';
const CRYSTAL_TOKEN = 'fake-samo-token-pages-crystal';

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

/** Two hotels a page, dearer page by page, as SAMO sorts them. */
const pageHotels = (page: number): ScriptedPrice[] => [
  { hotelKey: `6${page}01`, hotel: `Page ${page} Garden`, price: 500 + page * 100, star: '****' },
  { hotelKey: `6${page}02`, hotel: `Page ${page} Palace`, price: 550 + page * 100, star: '*****' },
];
/** Kompas: page PRICEPAGE of `total`, with its pager; a page after the last has no prices. */
const paged = (params: Record<string, string>, total: number): FakeSamoReply => {
  const page = Number(params['PRICEPAGE'] ?? '1');
  const { json } = pricesAnswer(params, page <= total ? pageHotels(page) : []) as {
    json: { SearchTour_PRICES: Record<string, unknown> };
  };
  return {
    json: { SearchTour_PRICES: { ...json.SearchTour_PRICES, pager: { current: page, total } } },
  };
};

/**
 * Every page of a day of the AI's search (stage 10, part 34a: the dialogue of 26.11 — Kompas had
 * 570 offers of Thailand on 07.01 in 6 pages, the search read the first hundred): the later pages
 * of each window, the second of every day before a third, within the limit of requests but the two
 * kept for after the search; a page failed — the day keeps what it read.
 */
describe('the later pages of the AI’s search by days (stage 10, part 34a)', () => {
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
    nights: { from: 7, to: 7 },
    adults: 2,
    childrenAges: [],
    meals: [],
    stars: [],
  });
  const search = async (
    query: SearchQuery,
    options: SearchOptions = { forAi: true, pageSize: 5 },
    changed: Partial<SearchSettings> = {},
  ): Promise<AiSearchResults> => {
    const found = await serviceWith(changed).search(query, options);
    if (found.kind !== 'results') throw new Error(`expected results, got ${found.kind}`);
    searchIds.push(found.searchId);
    return found;
  };
  /** The pages Kompas was asked by the windows (not the agency's hotels), in order. */
  const pagesAsked = () =>
    kompasFake.requests
      .filter((one) => one.action === 'SearchTour_PRICES' && one.params['HOTELS'] === undefined)
      .map((one) => one.params['PRICEPAGE'])
      .sort();
  const searchDone = () => lines.find((line) => line.message === 'search done')?.fields ?? {};
  const reset = async () => {
    kompasFake.reset();
    crystalFake.reset();
    lines.length = 0;
    kompasFake.reply('SearchTour_PRICES', (params) => paged(params, 3));
    crystalFake.reply('SearchTour_PRICES', (params) => pricesAnswer(params, []));
    await db
      .delete(destinationCalendar)
      .where(inArray(destinationCalendar.supplierId, [ids.kompas, ids.crystalbay]));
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
    await reset();
  });

  afterEach(reset);

  afterAll(async () => {
    if (searchIds.length > 0) await db.delete(searches).where(inArray(searches.id, searchIds));
    await clearSearchCatalog(db, ids);
    await app.close();
    await kompasFake.close();
    await crystalFake.close();
  });

  it('reads every page of a day, and the panel the first only', async () => {
    const query = queryOn(60, 1);
    const found = await search(query);

    expect(pagesAsked()).toEqual(['1', '2', '3']);
    expect(found.total).toBe(6);
    expect(found.partial).toBe(false);
    expect(found.suppliers[0]).toMatchObject({ supplier: 'kompas', outcome: 'ok', requests: 3 });
    expect(searchDone()).toMatchObject({ pages: [{ supplier: 'kompas', read: 3, unread: 0 }] });

    await reset();
    await search(query, { pageSize: 5 });
    expect(pagesAsked()).toEqual(['1']);
    expect(searchDone()).not.toHaveProperty('pages');
  });

  it('reads the second page of every day before a third, and keeps two requests of the limit', async () => {
    const found = await search(
      queryOn(70, 3),
      { forAi: true, pageSize: 5 },
      { 'search.maxRequestsPerSearch': 8 },
    );

    expect(pagesAsked()).toEqual(['1', '1', '1', '2', '2', '2']);
    expect(found.suppliers[0]).toMatchObject({ supplier: 'kompas', outcome: 'ok', requests: 6 });
    expect(searchDone()).toMatchObject({ pages: [{ supplier: 'kompas', read: 6, unread: 3 }] });
  });

  it('keeps what a day read when a later page fails, the search not partial', async () => {
    kompasFake.reply('SearchTour_PRICES', (params) =>
      params['PRICEPAGE'] === '2' ? { status: 503 } : paged(params, 3),
    );
    const found = await search(queryOn(80, 1));

    expect(pagesAsked()).toEqual(['1', '2']);
    expect(found.total).toBe(2);
    expect(found.partial).toBe(false);
    expect(found.suppliers[0]).toMatchObject({ outcome: 'ok', requests: 2 });
    expect(searchDone()).toMatchObject({ pages: [{ supplier: 'kompas', read: 1, unread: 2 }] });
  });
});
```

- [ ] **Step 2: Тесты падают**

```bash
pnpm exec vitest run apps/api/src/search/search-pages.spec.ts 2>&1 | grep -E "Tests |FAIL|Error" | head -5
pnpm exec vitest run apps/api/test/search-pages.int-spec.ts 2>&1 | grep -E "Tests |FAIL" | head -8
```

Expected: `search-pages.spec` — нет модуля `./search-pages.js`; `search-pages.int-spec` — 3 из 3 падают (страница всегда `1`, `pages` в журнале нет).

- [ ] **Step 3: Код**

Создайте `apps/api/src/search/search-pages.ts`:

```ts
/*
 * The turns of the later pages of the windows of the AI's search by days (stage 10, part 34a: the
 * dialogue of 26.11 — Kompas had 570 offers of Thailand on 07.01 in 6 pages, the search read the
 * first hundred, 9 of the 62 hotels of Phuket on a charter): the second page of every window
 * before the third of any, within the limit of requests — a page waits while what is left could
 * be wanted by the windows that may still ask a lower page.
 */

/**
 * The requests of the limit no later page takes (stage 10, part 34a): the flights of the tour of
 * the list and the near dates are asked after the search within the same limit.
 */
export const LATER_PAGES_KEEP = 2;

/**
 * The share of the search's deadline after which no later page starts (stage 10, part 34a): 15 s of
 * 25 — the first pages of a month (31 days, 8 at a time) have answered by 10 s, and a page asked by
 * 15 s answers by 20 s at Kompas's 1,2–5,4 s.
 */
export const LATER_PAGES_SHARE = 0.6;

/** What the lowest page waiting may do now: be asked, wait (what is left is kept), or give up. */
export type PageLeave = 'go' | 'wait' | 'stop';

/** The later pages of one window, its first page asked. */
export interface PageLane {
  /** Waits for the turn of the next page: true — ask it, then `done`; false — no more pages. */
  turn(): Promise<boolean>;
  /** The page asked has answered. */
  done(): void;
  /** The window reads no more pages: its last read, a page failed or empty, no turn. */
  end(): void;
}

interface Lane {
  /** The last page asked: the first at the start. */
  level: number;
  ended: boolean;
}

interface Waiter {
  lane: Lane;
  page: number;
  at: number;
  start: (asked: boolean) => void;
}

/**
 * The later pages of the windows of one supplier: `most` asked at a time, the lowest page first,
 * then the first come. `leave(lower)` — what the lowest page waiting may do, `lower` the windows
 * not ended that may still want a page lower than it; `take` — it is asked (a request of the limit
 * is taken).
 */
export class PageTurns {
  readonly #lanes: Lane[] = [];
  readonly #waiting: Waiter[] = [];
  #running = 0;
  #arrived = 0;

  constructor(
    private readonly most: number,
    private readonly leave: (lower: number) => PageLeave,
    private readonly take: () => void,
  ) {}

  /** A window whose first page is asked. */
  lane(): PageLane {
    const lane: Lane = { level: 1, ended: false };
    this.#lanes.push(lane);
    return {
      turn: () =>
        new Promise<boolean>((start) => {
          if (lane.ended) {
            start(false);
            return;
          }
          this.#waiting.push({ lane, page: lane.level + 1, at: this.#arrived, start });
          this.#arrived += 1;
          this.pump();
        }),
      done: () => {
        this.#running -= 1;
        this.pump();
      },
      end: () => {
        if (lane.ended) return;
        lane.ended = true;
        this.pump();
      },
    };
  }

  /** Lets the waiting pages go while they may: called whenever a window or the limit changes. */
  pump(): void {
    this.#waiting.sort((one, other) => one.page - other.page || one.at - other.at);
    while (this.#waiting.length > 0) {
      const next = this.#waiting[0]!;
      const lower = this.#lanes.filter((lane) => !lane.ended && lane.level + 1 < next.page).length;
      const leave = this.leave(lower);
      if (leave === 'stop') {
        this.#waiting.shift();
        next.lane.ended = true;
        next.start(false);
        continue;
      }
      if (leave === 'wait' || this.#running >= this.most) return;
      this.#waiting.shift();
      this.take();
      this.#running += 1;
      next.lane.level = next.page;
      next.start(true);
    }
  }
}
```

#### Правка `apps/api/src/search/search.service.ts`

Было:

```ts
import { heldRanks, townsKey } from './holiday-direction.js';
```

Стало:

```ts
import { heldRanks, townsKey } from './holiday-direction.js';
import {
  LATER_PAGES_KEEP,
  LATER_PAGES_SHARE,
  type PageLane,
  type PageLeave,
  PageTurns,
} from './search-pages.js';
```

#### Правка `apps/api/src/search/search.service.ts`

Было:

```ts
  /** Asked once more after a timeout or the supplier unavailable (stage 10, part 33). */
  retried?: boolean;
}
```

Стало:

```ts
  /** Asked once more after a timeout or the supplier unavailable (stage 10, part 33). */
  retried?: boolean;
  /**
   * The pages of the window as the supplier counts them (stage 10, part 34a): the last read
   * (`current`) of `total`; absent — it counts none, one page.
   */
  pages?: { current: number; total: number };
}
```

#### Правка `apps/api/src/search/search.service.ts`

Было:

```ts
  hotelIds: Map<SupplierPlan, string[]>;
  deadline: AbortSignal;
}
```

Стало:

```ts
  hotelIds: Map<SupplierPlan, string[]>;
  deadline: AbortSignal;
  /** When no later page of a window starts any more (stage 10, part 34a: LATER_PAGES_SHARE). */
  pagesUntil: number;
}
```

#### Правка `apps/api/src/search/search.service.ts`

Было:

```ts
        hotelIds,
        deadline: AbortSignal.timeout(this.deadlineMs),
      };
```

Стало:

```ts
        hotelIds,
        deadline: AbortSignal.timeout(this.deadlineMs),
        pagesUntil: performance.now() + this.deadlineMs * LATER_PAGES_SHARE,
      };
```

#### Правка `apps/api/src/search/search.service.ts`

Было:

```ts
          agencyDates,
          asks.byDays,
        );
        const days = own[at]!.days;
```

Стало:

```ts
          agencyDates,
          asks.byDays,
          asks.byDays ? { most: asks.concurrency, until: asks.pagesUntil } : undefined,
        );
        const days = own[at]!.days;
```

#### Правка `apps/api/src/search/search.service.ts`

Было:

```ts
   * between its windows have no departure, a group of the agency's hotels goes over them; a window
   * that timed out or found the supplier unavailable is asked once more (#again).
   */
  async #askSupplier(
    plan: SupplierPlan,
    query: SearchQuery,
    windows: readonly DateWindow[],
    spare: { left: number },
    deadline: AbortSignal,
    hotelIds?: readonly string[],
    agencyIds?: Promise<readonly string[] | undefined>,
    agencyDates?: DateWindow,
    byDays = false,
  ): Promise<SupplierOutcome> {
    const asked = await Promise.all(
      agencyGroups(windows, AGENCY_WINDOW_DAYS, byDays).map(async (group) => {
        const ranges = group.map((checkIn) => ({ checkIn, nights: query.nights }));
        const first = await Promise.all(
          ranges.map((range) => this.#ask(plan, query, range, spare, deadline, hotelIds)),
        );
        const dates = { from: group[0]!.from, to: group.at(-1)!.to };
        // The repeats (stage 10, part 33) go beside the request of the agency's hotels, not before
        // it: a repeat that waits to the deadline would leave it no time. They take the spare first.
        const repeats = Promise.all(
          first.map((got, at) =>
            byDays
              ? this.#again(plan, query, got, ranges[at]!, spare, deadline, hotelIds)
              : Promise.resolve(got),
          ),
        );
```

Стало:

```ts
   * between its windows have no departure, a group of the agency's hotels goes over them; a window
   * that timed out or found the supplier unavailable is asked once more (#again). Stage 10, part
   * 34a (`paging`): then the later pages of each window (#more, PageTurns) — `paging.most` at a
   * time, the lowest page first, none started after `paging.until`; the requests of the agency's
   * hotels of the groups not yet decided are kept from them.
   */
  async #askSupplier(
    plan: SupplierPlan,
    query: SearchQuery,
    windows: readonly DateWindow[],
    spare: { left: number },
    deadline: AbortSignal,
    hotelIds?: readonly string[],
    agencyIds?: Promise<readonly string[] | undefined>,
    agencyDates?: DateWindow,
    byDays = false,
    paging?: { most: number; until: number },
  ): Promise<SupplierOutcome> {
    const groups = agencyGroups(windows, AGENCY_WINDOW_DAYS, byDays);
    // The requests of the agency's hotels whose group has not decided yet: kept from the later
    // pages (stage 10, part 34a).
    let reserved = agencyIds === undefined ? 0 : groups.length;
    const until = paging?.until ?? 0;
    const leave = (lower: number): PageLeave => {
      if (deadline.aborted || performance.now() >= until || spare.left <= LATER_PAGES_KEEP) {
        return 'stop';
      }
      return spare.left - reserved - lower > LATER_PAGES_KEEP ? 'go' : 'wait';
    };
    const take = () => {
      spare.left -= 1;
    };
    const turns = paging === undefined ? undefined : new PageTurns(paging.most, leave, take);
    const asked = await Promise.all(
      groups.map(async (group) => {
        const ranges = group.map((checkIn) => ({ checkIn, nights: query.nights }));
        // A lane of the later pages of each window, before any answer (stage 10, part 34a).
        const lanes = ranges.map(() => turns?.lane());
        const first = await Promise.all(
          ranges.map((range) => this.#ask(plan, query, range, spare, deadline, hotelIds)),
        );
        const dates = { from: group[0]!.from, to: group.at(-1)!.to };
        // The repeats (stage 10, part 33) go beside the request of the agency's hotels, not before
        // it: a repeat that waits to the deadline would leave it no time. They take the spare first.
        // Then the later pages of the window (stage 10, part 34a).
        const repeats = Promise.all(
          first.map(async (got, at) => {
            const answer = byDays
              ? await this.#again(plan, query, got, ranges[at]!, spare, deadline, hotelIds)
              : got;
            return this.#more(plan, query, answer, ranges[at]!, lanes[at], deadline, hotelIds);
          }),
        );
```

#### Правка `apps/api/src/search/search.service.ts`

Было:

```ts
        const [answers, asked] = await Promise.all([repeats, agencyAsked]);
```

Стало:

```ts
        // Decided: its request is no longer kept from the later pages (stage 10, part 34a).
        const decided = agencyAsked.finally(() => {
          reserved -= 1;
          turns?.pump();
        });
        const [answers, asked] = await Promise.all([repeats, decided]);
```

#### Правка `apps/api/src/search/search.service.ts`

Было:

```ts
    spare.left -= 1;
    const asked = got.narrowed ? (narrowRange(range) ?? range) : range;
    const again = await this.#request(plan, query, asked, deadline, hotelIds);
    return { ...again, requests: got.requests + 1, narrowed: got.narrowed, retried: true };
  }
```

Стало:

```ts
    spare.left -= 1;
    const asked = got.narrowed ? (narrowRange(range) ?? range) : range;
    const again = await this.#request(plan, query, asked, deadline, hotelIds);
    return { ...again, requests: got.requests + 1, narrowed: got.narrowed, retried: true };
  }

  /**
   * The later pages of a window of the AI's search by days (stage 10, part 34a: the dialogue of
   * 26.11 — Kompas had 570 offers of Thailand on 07.01 in 6 pages, the search read the first
   * hundred): page 2 to the last the supplier counts (`pages`), each when its turn comes (`lane`,
   * PageTurns: the lowest page of the supplier's windows first), of the range the window was last
   * asked; a page failed or empty, or no turn — the window keeps what it read. No lane (the panel's
   * search, that of one hotel) — the first page only.
   */
  async #more(
    plan: SupplierPlan,
    query: SearchQuery,
    got: RequestOutcome,
    range: RequestRange,
    lane: PageLane | undefined,
    deadline: AbortSignal,
    hotelIds?: readonly string[],
  ): Promise<RequestOutcome> {
    if (lane === undefined) return got;
    const total = got.error === undefined ? (got.pages?.total ?? 1) : 1;
    const asked = got.narrowed ? (narrowRange(range) ?? range) : range;
    let outcome = got;
    try {
      for (let page = 2; page <= total; page += 1) {
        if (!(await lane.turn())) break;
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
        lane.done();
        outcome = { ...outcome, requests: outcome.requests + 1 };
        if (next.error !== undefined) break;
        outcome = {
          ...outcome,
          offers: [...outcome.offers, ...next.offers],
          pages: { current: page, total },
        };
        if (next.offers.length === 0) break;
      }
    } finally {
      lane.end();
    }
    return outcome;
  }
```

#### Правка `apps/api/src/search/search.service.ts`

Было:

```ts
    withoutSeats = false,
    byDate = false,
  ): Promise<{ offers: SupplierOffer[]; error?: SupplierErrorKind; busy?: boolean }> {
```

Стало:

```ts
    withoutSeats = false,
    byDate = false,
    page = 1,
  ): Promise<{
    offers: SupplierOffer[];
    error?: SupplierErrorKind;
    busy?: boolean;
    pages?: { current: number; total: number };
  }> {
```

#### Правка `apps/api/src/search/search.service.ts`

Было:

```ts
        1,
        { signal: deadline },
      );
      return { offers: listing.items };
```

Стало:

```ts
        page,
        { signal: deadline },
      );
      // The pages the supplier counts (stage 10, part 34a: #more reads the later ones).
      return listing.pages === undefined
        ? { offers: listing.items }
        : { offers: listing.items, pages: listing.pages };
```

#### Правка `apps/api/src/search/search.service.ts`

Было:

```ts
        // The towns of the direction asked of the suppliers (stage 10, part 34a).
        ...(towns.size === 0 ? {} : { towns: [...towns.values()].flat().length }),
      },
      'search done',
```

Стало:

```ts
        // The towns of the direction asked of the suppliers (stage 10, part 34a).
        ...(towns.size === 0 ? {} : { towns: [...towns.values()].flat().length }),
        // The pages of the windows read and left unread, by supplier (stage 10, part 34a).
        ...(byDays ? { pages: outcomes.map(pagesOf) } : {}),
      },
      'search done',
```

#### Правка `apps/api/src/search/search.service.ts`

Было:

```ts
function requestsOf(outcome: SupplierOutcome): number {
  return (
    outcome.requests.reduce((sum, request) => sum + request.requests, 0) + outcome.agency.length
  );
}
```

Стало:

```ts
function requestsOf(outcome: SupplierOutcome): number {
  return (
    outcome.requests.reduce((sum, request) => sum + request.requests, 0) + outcome.agency.length
  );
}

/**
 * The pages of the windows of one supplier read and left unread (stage 10, part 34a: the log of
 * `search done`): a window that failed read none; one the supplier counts no pages of — one.
 */
function pagesOf(outcome: SupplierOutcome): { supplier: string; read: number; unread: number } {
  let read = 0;
  let unread = 0;
  for (const request of outcome.requests) {
    if (request.error !== undefined && request.pages === undefined) continue;
    const current = request.pages?.current ?? 1;
    read += current;
    unread += Math.max(0, (request.pages?.total ?? current) - current);
  }
  return { supplier: outcome.plan.supplier.code, read, unread };
}
```

- [ ] **Step 4: Тесты проходят, типы**

```bash
pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && echo types-ok
pnpm exec vitest run apps/api/src/search/search-pages.spec.ts apps/api/src/search 2>&1 | grep -E "Test Files |Tests |FAIL"
for f in search-pages search-calendar-days search-days-suppliers search search-agency search-scope search-budget; do echo "== $f"; pnpm exec vitest run apps/api/test/$f.int-spec.ts 2>&1 | grep -E "Tests |FAIL"; done
```

Expected: `types-ok`; проходят.

- [ ] **Step 5: Коммит**

```bash
git add apps/api/src/search/search-pages.ts apps/api/src/search/search-pages.spec.ts apps/api/test/search-pages.int-spec.ts apps/api/src/search/search.service.ts
git commit -m "feat: the AI's search by days reads the later pages of every day, the second of all before a third, within the limit and the time

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 4: Сценарий eval, карта этапа, итоговые проверки

**Files:**
- Modify: `apps/api/src/ai/eval/eval-scenarios.ts` (`ru-137-phuket-new-year`), `docs/superpowers/plans/2026-11-17-stage-10/README.md` (строка части 34a в «Частях», строки в «Переносах»), этот план (настоящие выводы)

- [ ] **Step 1: Сценарий**

#### Правка `apps/api/src/ai/eval/eval-scenarios.ts`

Было:

```ts
        expect: { lead: false, handoff: false, says: [RECHECK] },
      },
    ],
  },
];
```

Стало:

```ts
        expect: { lead: false, handoff: false, says: [RECHECK] },
      },
    ],
  },
  {
    // Stage 10, part 34a (the task of 26.11, point 7): «Пхукет из Алматы на Новый год» — the list
    // of the trips over the 31st, never «на Новый год не нашлось» (the search had 57 of them).
    id: 'ru-137-phuket-new-year',
    language: 'ru',
    supply: 'found',
    recheck: 'same',
    dates: 'new_year',
    routes: { Таиланд: ['Алматы'] },
    steps: [
      {
        text: 'Здравствуйте! Пхукет из Алматы на Новый год, двое взрослых, 7 ночей. Бюджет пока не знаем.',
        expect: {
          search: true,
          newYear: true,
          lead: false,
          handoff: false,
          avoids: [NOT_FOUND],
        },
      },
    ],
  },
];
```

```bash
pnpm exec vitest run apps/api/src/ai/eval 2>&1 | grep -E "Test Files |Tests |FAIL"
```

Expected: проходят.

- [ ] **Step 2: Итоговые проверки части**

```bash
pnpm typecheck 2>&1 | grep -E "Done|error"
git diff --name-only main -- '*.ts' | xargs pnpm exec eslint && echo eslint-ok
(git diff --name-only main -- '*.ts' '*.md'; git ls-files --others --exclude-standard -- '*.ts' '*.md') | sort -u | xargs pnpm exec prettier --check
pnpm exec vitest run apps/api/src/search apps/api/src/ai 2>&1 | grep -E "Test Files |Tests |FAIL"
for f in search-pages search-calendar-days search-days-suppliers search search-agency search-scope search-budget hotel-matches ai-tools ai-turn test-chat-api test-chat-runner; do echo "== $f"; pnpm exec vitest run apps/api/test/$f.int-spec.ts 2>&1 | grep -E "Tests |FAIL"; done
pnpm build 2>&1 | tail -3
node $T/check-files.mjs $P . 2>&1 | tail -3
```

Expected: typecheck — Done; `eslint-ok`; prettier — чисто; тесты проходят; `pnpm build` — Done; `check-files.mjs` — 0 расхождений.

- [ ] **Step 3: Карта этапа и коммит**

Строка части 34a — после строки 33 в «Частях»; строки — в конце «Переносов» (тексты — в разделе «Строки карты этапа» ниже).

```bash
git add -A docs apps/api/src/ai/eval/eval-scenarios.ts
git commit -m "docs: stage 10 part 34a - the holiday before the cut of the candidates, the towns of the direction, every page of a day

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

## Строки карты этапа

Часть 34a (в «Части»):

| 34a | `34a-holiday-direction-pages.md` | Задача 1 владельца 2026-11-26 («Пхукет из Алматы»: на Новый год «не нашлось» при 57 поездках через 31.12; 9 чартерных отелей Пхукета из 62), пункты 1–3 и сценарий «Новый год на Пхукет». Поездки с праздником (`newYear`/`occasion`) — кандидаты списка до сокращения «3 на отель» (`heldRanks`, `SearchStore.trips`, `aiCandidates.alsoRanks`). Поиск AI с `direction` спрашивает у поставщика курорты направления (`SearchCatalog.directionResorts`: `resortsOfPlace` у поставщика с регионами городов; без регионов или без курортов — вся страна), курорты — в ключе кэша (`queryHash(…, towns)`): ответ на выбор направления — новый поиск, не кэш страны. `search_tours` убирает из `resorts` само направление (`resortsBeyondDirection`). Поиск по дням читает страницы 2…`total` каждого окна (`#more`, `PageTurns`: вторые страницы всех дней раньше третьих, не больше `search.supplierConcurrency` сразу, не трогает 2 последних запроса предела и запросы отелей турфирмы, новая страница — до 0,6 срока); ошибка страницы — окно с прочитанным, не частичный. Журнал `search done` — `pages`, `towns`. Eval `ru-137-phuket-new-year`. Без миграции; поиск менеджера и одного отеля — первая страница | `stage-10-part-34` |

«Переносы»:

| Часть 34a | Kompas отдаёт одну строку на отель (`PARTITION_PRICE=32`, самая дешёвая): чартер отеля, у которого на ту же дату дешевле регулярный рейс, в ответе не виден ни на какой странице — для «только чартер» (часть 34b) нужен запрос с фильтром тура или без сведения к строке на отель | Часть 34b |
| Часть 34a | Комнаты компании (`searchOffers`, `#roomsSearch`) берут предложения по `store.page` без кандидатов праздника: «на Новый год» на несколько номеров может по-прежнему не найти поездки через 31.12, если их нет среди первых `limit` по цене | Если в журналах будет `new_year_missed` у поиска номеров |
| Часть 34a | Ответ на вопрос о направлении больше не из кэша страны (новый поиск по курортам направления): время ответа — по журналу `search done` (`durationMs`, `pages`, `towns`) | Координатор по журналам |

## Что сделать координатору на сервере

1. Миграций нет. Тестовый чат: «Пхукет из Алматы на 7 января, двое, 6–7 ночей». В журнале `search done` — `towns` (число курортов Пхукета у Kompas), `pages: [{ supplier: 'kompas', read: ≥ 2 }]`; в `searches.supplier_results` у Kompas `requests` 3–4; в `offers` поиска — отели Патонга, Карона, Камалы, «Air Astana block» на 07.01 — сверить с живым Kompas (62 чартерных отеля на 26.11).
2. «Пхукет из Алматы на Новый год»: в ответе нет «не нашлось», в списке вылеты 24–31.12 (`occasion_missed`/`new_year_missed` в `tool_calls` нет).
3. «Таиланд из Алматы, январь»: `durationMs` и `pages` в `search done` (оценка — 17–20 с, около 52 запросов).
4. Живой `ai-eval` `ru-137-phuket-new-year`.

## Не проверено

- Живьём (поставщики, модель) ничего не запускалось: время страниц у Kompas, отдаёт ли `pager` Crystal Bay (без `pager` у поставщика читается одна страница, как раньше).
- Есть ли у Kompas на сервере регионы городов Таиланда для всех курортов Пхукета (`supplier_resorts.region_name`): без них поиск по Пхукету идёт по всей стране, как раньше.
- Длина строки `TOWNS` с 20–30 курортами в запросе GET к SAMO.

## Настоящие выводы

Применено один раз к `stage-10-part-34` от `main` `c098f88a`, 2026-11-26. Коммиты: `a614c66e` (задача 1), `a15d7130` (2), `2731159d` (3), затем сценарий и документы.

**Задача 1.** Тесты падают: `holiday-direction.spec` — нет модуля `./holiday-direction.js`; `search-scope.int-spec` — 1 из 22 («lists the trips over the New Year…»: `expected true to be undefined` — `occasionMissed`). При применении: prettier переносил массив поездок в тесте и аргументы `and(…)` в `aiCandidates` — план и код выровнены по нему. После: `types-ok`; `holiday-direction` + `ai-scope` 36/36; `search-scope` 22/22, `hotel-matches` 4/4; eslint, prettier — чисто.

**Задача 2.** Тесты падают: `holiday-direction.spec` 3 (нет `resortsBeyondDirection`, `townsKey`), `ai-direction-resorts.spec` 2 (`resorts` остаются `['Пхукет']`); `search-scope.int-spec` 2 из 23 («the owner’s case» и «asks the suppliers for the towns»). При применении: prettier перенёс аргумент `resortsBeyondDirection` с именами поставщика в тесте — план и код выровнены. После: `types-ok`; `holiday-direction`, `ai-direction-resorts`, `search-plan`, `ai-occasion`, `ai-tools` — 102/102; `search-scope` 23/23; eslint, prettier — чисто.

**Задача 3.** Тесты падают: `search-pages.spec` — нет модуля `./search-pages.js`; `search-pages.int-spec` 3 из 3 (спрошена только страница `1`). При применении: prettier перенёс `return` ответа с `pager` в тесте — план и код выровнены. После: `types-ok`; `search-pages` 5/5; `apps/api/src/search` 24 файла, 322/322; с базой: `search-pages` 3/3, `search-calendar-days` 7/7, `search-days-suppliers` 9/9, `search` 44/44, `search-agency` 14/14, `search-scope` 23/23, `search-budget` 4/4; eslint, prettier — чисто.

**Задача 4.** `apps/api/src/ai/eval` — 14 файлов, 182/182. `pnpm typecheck` — Done (contracts, admin, api); eslint по изменённым `.ts` — чисто; prettier — чисто; `apps/api/src/search` + `apps/api/src/ai` — 93 файла, 1007/1007; с базой ещё: `hotel-matches` 4/4, `ai-tools.int-spec` 19/19, `ai-turn.int-spec` 12/12, `test-chat-api` 5/5, `test-chat-runner` 12/12; `pnpm build` — Done (admin, api; `check-no-eval: 46 chunks`); `check-files.mjs` — 6 файлов, 0 расхождений; все 32 правки «Стало» — в коде ветки, кроме двух, которые заменены следующей задачей (импорт `heldRanks` задачи 1 и строка журнала `towns` задачи 2 — их «Стало» стали «Было» задач 2 и 3). Полный `pnpm check` не запускался (задание координатора).

## Исправления итоговой проверки

**2. Повторы дня (часть 33) резервируются от поздних страниц.** `reserved` в `#askSupplier` считал только запросы отелей турфирмы и чартеров, повторы дня проверяли лишь `spare.left === 0`.

Было:
```ts
let reserved = (agencyIds === undefined ? 0 : groups.length) + (charters === undefined ? 0 : groups.length);
```
Стало:
```ts
let reserved = (byDays ? windows.length : 0) + (agencyIds === undefined ? 0 : groups.length) + (charters === undefined ? 0 : groups.length);
// после const answer = byDays ? await this.#again(...) : got;
if (byDays) { reserved -= 1; turns?.pump(); }
```
Тест `keeps a request for the repeat of a day…` (лимит 13, 8 дней, последний день отвечает `{ delayMs: 1_500, status: 503 }` на первый запрос): день спрошен дважды, страницы `1` ×9 и `2` ×2, `requests` 11, не частичный, запас 2. Он проходит и до правки, как и расчёт проверяющего (лимит 8, 3 дня): все три окна — одна группа, их повторы берут запас сразу, в тот же такт, что и страницы; запрос отелей турфирмы второй группы уже держит запас. Различимое состояние — только при повторе, ещё не взявшем запас, когда запрос турфирмы не держит ничего; в тестовом окружении оно не воспроизводится. Тест закрепляет инвариант (остаются 2 запроса лимита), правка — защита от нарушения.

**6а. `reserved` не уменьшается, когда запроса отелей турфирмы не было.**
Было: `const decided = agencyAsked.finally(() => { reserved -= 1; turns?.pump(); });`
Стало: `const decided = agencyIds === undefined ? agencyAsked : agencyAsked.finally(() => { reserved -= 1; turns?.pump(); });`

**7. Задержка ответа клиенту.** Поиски по дням идут по одному на процесс, поздние страницы держат поиск до 15 с. `ConcurrencyLimit.waiting` уже есть; `leave` теперь останавливает новую позднюю страницу, когда `#byDaysSearches.waiting > 0`.

Было: `if (deadline.aborted || performance.now() >= until || spare.left <= LATER_PAGES_KEEP) return 'stop';`
Стало: то же с `|| this.#byDaysSearches.waiting > 0`.
Тест `reads no later page while another search by days waits…` падал: `expected [ '1', '2', '3' ] to deeply equal [ '1' ]`. Теперь у первого поиска — страница `1`, не частичный, `total` 2; у второго, которого никто не ждёт, — все три страницы.

**Проверка:** `search-pages.int-spec` 5 (было 3: +2), остальные файлы — как в разделе «Исправления итоговой проверки» плана 34b; typecheck, eslint, prettier — чисто.
