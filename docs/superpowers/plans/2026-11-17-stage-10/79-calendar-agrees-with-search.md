# Этап 10, часть 79 — календарь согласен с поиском: добор непродаваемых дней, результаты поиска в календаре, телефон

> Порядок — `docs/superpowers/PROCESS.md`, «Облегчённый порядок». Часть исправляет часть 77: календарь «Поиска туров» ходит к поставщикам новыми запросами цен (добор) и показывает цены из результатов поиска — к какому виду относится, решает координатор; заявки, миграции, доступ, секреты, поиск и его выдача не меняются.

**Источник.** Владелец 2026-12-09, снимки с телефона после выкладки части 77, без текста:

- **А.** Китай из Алматы, 2 взрослых. Календарь, декабрь 2026: все дни с 9 по 31 — серые («вылеты есть, туров под условия нет»), ни одной цены. Поиск страницы на 9–31 декабря нашёл тур: Kompas, «4 города Китая» (Чунцин), ROH / DBL, «по программе», чартер, вылет 23.12.2026, 8 ночей, 2 483,72 USD, «Отель: под запрос · Рейс туда: есть · Обратно: есть», «Отелей: 1, вариантов: 1». День 23.12 должен быть с ценой, а он серый. Февраль 2027 — зелёные дни с ценами (2, 3, 6, 9, 10 февраля, 1 090–1 274 $), остальные серые.
- **Б.** На телефоне (ширина 390) у второго поля («по») всплывающее окно календаря шире экрана: страница получает горизонтальную прокрутку и съезжает вбок. У первого поля («с») окно помещается.

**Откуда код.** Текст написан сразу с полным кодом по `main` `c2c8235` (слита часть 77 с исправлением итоговой проверки); код отдельно не собирался. Применён один раз к рабочей ветке `claude/determined-mendel-z48lat` (задана координатором; перед началом `git fetch origin main && git merge --ff-only origin/main` — «Already up to date»). `apply-step.mjs` в среде нет — применено скриптом того же смысла, что в частях 65, 73–77 (`apply-plan.mjs <план> <задача> .`, `STEP=<шаг>`; вне репозитория): блок «Файл» записывается целиком, правка «Было/Стало» заменяет ровно одно место «Было» (нет или больше одного — ошибка, ничего не пишется). Коммит на задачу; настоящие выводы — в «Выводах применения».

> Часть писалась под номером 78 и перенумерована автором в 79 в конце применения: номер 78 занят в `main` параллельной сессией (`78-booking-reading-by-survey.md`, слита после начала этой части); затем `origin/main` влит в рабочую ветку (конфликт только в README этапа — обе записи оставлены).

## Что выяснено (код `main` `c2c8235`)

Доступа к серверу и журналам нет; причина А установлена по коду, не по журналу.

**Чем запрос календаря отличается от запроса поиска страницы.** Поиск страницы — `POST /api/search` → `SearchService.search` без `forAi` (`byDays = false`, `agencyAsked = false`, `flight = undefined`): `#askPlans` → `planRequests` (не больше `MANAGER_MAX_REQUESTS` = 6 запросов, `MANAGER_CONCURRENCY` = 2, окна по `SEARCH_WINDOW_DAYS` = 7 дней) → `#askSupplier` → `#ask` → `#request`; поздние страницы — только с «Найти больше туров» (`panel.more`, `#more`). Отели турфирмы (`#askAgency`), туры чартера (`#askCharters`, `byTour`/`tourIds`), повторы (`#again`) и календарь ночи (`calendarDays`) — только у бота (`byDays`/`agencyAsked`/`flight`). Календарь — `DeparturePrices.#request` (часть 77).

| Параметр запроса (`searchParams`, SAMO) | Поиск страницы, 9–31.12, 2 поставщика | Календарь, декабрь |
| --- | --- | --- |
| `TOWNFROMINC`, `STATEINC` | `SearchCatalog.match(query, searchable минус снятые галочкой)` | `SearchCatalog.match(directionQuery, searchable)` — без галочек |
| `CHECKIN_BEG`–`CHECKIN_END` | окна: `min(⌈23/7⌉, ⌊6/2⌋, 2)` = 2 окна — 09–20.12 и 21–31.12 (`splitDates`) | один кусок месяца с сегодняшнего дня: 09–31.12 |
| `NIGHTS_FROM`/`NIGHTS_TILL`, `ADULT`, `CHILD`, `AGES`, `CURRENCY` | формы | те же (ночи и возрасты формы) |
| `TOWNS`, `MEALS`, `STARS`, `HOTELS` | курорты/питание/звёзды/отели формы; «BB и лучше» — `MEALS` (`#withMealFrom`) | нет |
| `FREIGHT=1`, `FILTER=1`, прочие флаги | `SAMO_PRICE_FLAGS` | те же |
| `PARTITION_PRICE` | **32** — самая дешёвая строка каждого отеля окна | **128** — одна самая дешёвая строка каждой даты |
| `TOURS`, `+8` (`byTour`) | нет (только у бота) | нет |
| `SORT`, `PRICEPAGE` | `ASC`, 1 (страницы 2… — только «Найти больше туров») | `ASC`, 1 |
| Отбор строк | `keepsOffer`: `isSellable` (стоп-продажа, отель `no`, рейс туда/обратно `no`), звёзды, бюджет, «BB и лучше» | `keepsOffer` без звёзд и бюджета — только `isSellable` |
| Таймаут, предел | срок поиска (`search.deadlineSeconds`), общий `SamoTransport` | 30 с (`DEPARTURE_PRICES_MS`), свой предел 2 на поставщика |

**Гипотезы.**

1. **Самая дешёвая строка дня не продаётся — подтверждается кодом и снимками.** При `PARTITION_PRICE=128` у даты одна строка — самая дешёвая из всех отелей; `FILTER=1` убирает только стоп-продажу, `FREIGHT=1` — рейсы без мест, а места в отеле `N` (`hotelAvailabilityOf` → `no`) остаются; `cheapestOfDays` такую строку отбрасывает (`isSellable`), и день серый. Поиск страницы спрашивает группировкой 32 — у каждого отеля своя самая дешёвая строка окна; «4 города Китая» (2 483,72 USD, отель «под запрос» — продаётся) — дороже непродаваемой строки другого отеля того же дня. Снимок А это и показывает: все дни 9–31.12 серые — значит, на каждую дату у Kompas пришла строка (иначе день был бы обычным или с ценой Crystal Bay), а поиск на 23 дня нашёл «Отелей: 1, вариантов: 1» — то есть почти всё, что у Kompas есть на Китай в декабре, не продаётся (места в отеле `N`), и календарь видел только такие строки. Часть 77 это расхождение записала как «в безопасную сторону» (план 77, «Расхождения», п. 3; тест «leaves a day whose cheapest row cannot be sold without a price»).
2. **Группировка 128 не отдала строку 23.12 — кодом не опровергается и не подтверждается.** Будь так, день 23.12 был бы без строки и без вида (обычный), а не серый — серым его делает только `CHECKIN` («вылеты есть») при ответе цен. Защита от неё — пункт d (результаты поиска) и диапазоны добора (`PARTITION_PRICE=32` по диапазону дат находит и дни, которых нет в ответе по датам, если добор до них дошёл).
3. **Поиск нашёл тур другим путём — опровергается кодом.** У страницы нет путей, которых нет у календаря, кроме группировки (32 вместо 128) и окон: туры чартера, отели турфирмы, повторы, календарь ночи — только у бота; «Найти больше туров» — поздние страницы тех же окон. Отдельного пути для календаря (п. c) не нужно: группировка 32 и есть добор.
4. **(Ещё одна возможная причина)** — Kompas не ответил по ценам (`ok:false`), Crystal Bay ответил без строк: месяц «показан», дни серые, а в строке под датами — «· не ответил: Kompas». По снимку не видно; теперь такие дни — «цена не проверена» (пунктир), п. e.

## Решения автора

1. **Добор (сервер).** После ответа по датам у каждого поставщика — дни, где строки пришли, но ни одна не продаётся (`unsold`). На них — не больше `DEPARTURE_PRICES_TOP_UPS` = 6 запросов на месяц на поставщика тем же запросом, что поиск страницы: `PARTITION_PRICE=32` (без `byDate`), первая страница, `SORT=ASC`. **Решение автора: диапазоны, а не первые 6 дней.** Дни `unsold` по порядку делятся на ≤ 6 групп поровну (`topUpRanges`), запрос — от первого до последнего дня группы. Если таких дней ≤ 6 — каждый день отдельным запросом, результат окончательный (нет продаваемой строки — день серый). Если больше — диапазон в несколько дней: найденная продаваемая строка даёт цену дня; день диапазона без цены — «цена не проверена» (у отеля одна самая дешёвая строка диапазона, другой день того же отеля может продаваться). На снимке А (23 таких дня) первые 6 дней — 9–14.12, до 23.12 добор бы не дошёл; диапазоны — 9–12, 13–16, 17–20, 21–24, 25–28, 29–31: отель «4 города Китая» в 21–24.12 — самая дешёвая строка этого отеля в диапазоне 21–24 та же, что в окне страницы 21–31 (подмножество, где она есть), значит, 23.12 получит цену. Добор — в том же пределе `DEPARTURE_PRICES_CONCURRENCY` и кэше (ключ с видом группировки), 101 — половинами, «ничего не найдено» — пустой ответ; ошибка добора — дни его диапазона «не проверены», поставщик остаётся `ok:true`.
2. **Счётчики (сервер → админка).** У каждого поставщика в ответе `counts: { rows, dropped, topUps, toppedUp, unchecked }`: строк по датам, из них не продаются, диапазонов добора, дней, получивших цену добором, дней «не проверено». В ответе — `unchecked` (дни без цены, чью цену не проверили). В журнал: каждый запрос `the prices of the days of departure asked` — с `grouping` (`date`/`hotel`) и `dropped`; на поставщика за месяц — `the prices of the days of departure read` с теми же счётчиками (видно и при ответе из кэша). Админка показывает счётчики **только администратору** мелкой серой строкой под легендой («Цены дней у поставщиков: 12.2026, Kompas: строк 23, не продаются 23, доборов 6, найдено добором 1, не проверено 17»); менеджеру — нет. `title` не выбран: на телефоне подсказки нет, а владелец смотрит с телефона.
3. **Пункт c** — не нужен (гипотеза 3 опровергнута), см. «Переносы».
4. **Результаты поиска в календаре (админка).** Когда поиск завершён (не идёт; ответ `results`), его оффера (`GET /searches/:id/panel` — тот же запрос, что у списка, второго запроса нет) дают цену «от» по дню — минимальную (по сомам, без курса — в одной валюте по цене; как `compareOffers`). Дополняют календарь, если: в запросе поиска не заданы курорты, отели, питание, «BB и лучше», звёзды, бюджет (`searchedDaysOf` → иначе ничего), и город, страна, взрослые, возрасты детей, ночи поиска совпадают с теми, по которым сейчас спрашивается календарь (`searchedPricesFor`; изменили ночи после поиска — не дополняют). Цена дня — более дешёвая из календаря и поиска; день с ценой календаря, пустой в результатах, остаётся с ценой. Галочки поставщиков на дополнение не влияют (поиск по части поставщиков нашёл тур — день с туром). «Найти больше туров» — тот же `asked`, его ответ дополняет так же.
5. **Вид `unchecked`** («вылеты есть, цена не проверена»): пунктир, как `pending`; день с вылетом, без цены, если сервер назвал его в `unchecked` или кто-то из поставщиков месяца не ответил (`partial`). Серый `empty` — только когда все поставщики месяца ответили и день проверен. «Мест нет» без цены — по-прежнему красный.
6. **Телефон.** Окно календаря было 363 px (7 ячеек по 47 px + поля 2 × 16 + рамка) — на 390 помещалось только сдвигом (`shift` Mantine, отступ 5 px), на 360 — нет (`scrollWidth` 368 — замерено Playwright на `main` до правки); у телефона владельца с другими шрифтами — шире. На узком экране (`(max-width: 419px)`, `useMediaQuery`) ячейка 40 px, поля окна по 8 px: 7 × 41 + 16 + 2 = 305 px; у второго поля окно выравнивается по его правому краю (`popoverProps.position = 'bottom-end'`), у первого — по левому. Цена под числом (до 37 px, «103 тыс. с») в 40 px помещается. Проверка в настоящем Chrome: `shots.ts` печатает у каждого снимка `drop=<сколько окно календаря выходит за правый край>`, маршрут `search-calendar-from` открывает поле «с»; e2e (`sign-in.e2e.ts`, сценарий разделов администратора) на 390 и 360 открывает оба поля и проверяет `scrollWidth ≤ innerWidth`, левый край окна ≥ 0, правый ≤ ширины.

## Global Constraints

1. После задачи — типы (`pnpm --filter @amin/contracts build`, `pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json`, `pnpm --filter @amin/admin typecheck`), eslint и prettier по изменённым файлам, тесты затронутых файлов. В конце (задача 5) — `pnpm test:unit`, `pnpm typecheck`, `pnpm lint`, `pnpm format:check` (по всему репозиторию), `pnpm build`, интеграционные тесты затронутых файлов и `bash scripts/e2e-smoke.sh` на временном PostgreSQL 16 (без `NODE_OPTIONS`, `NODE_EXTRA_CA_CERTS`, `SSL_CERT_FILE`, `NODE_PATH`). Полный `pnpm check` в этой среде падает на интеграционных тестах (PostgreSQL 16 вместо 18, часть 65) — не запускается.
2. Не трогаются: поиск и его счётчики, маршрут `departure-dates`, цены вариантов, заявки, миграции. Живых запросов к поставщикам нет — только поддельный SAMO тестов и мок `search-mock.ts`.

Инструменты применения: `T=/tmp/claude-0/s/524875595464/scratchpad/tools`, `P=docs/superpowers/plans/2026-11-17-stage-10/79-calendar-agrees-with-search.md`, рабочая папка — корень ветки; `STEP=<шаг> node $T/apply-plan.mjs $P <задача> .`.

---

### Task 1: Сервер — добор дней, чья самая дешёвая строка не продаётся; счётчики

**Files:**
- Modify: `packages/contracts/src/search-panel.ts`, `apps/api/src/search/departure-prices.ts`
- Tests: `packages/contracts/src/search-panel.spec.ts`, `apps/api/src/search/departure-prices.spec.ts`, `apps/api/test/departure-prices.int-spec.ts`

- [ ] **Step 1: Тесты**

#### Правка `packages/contracts/src/search-panel.spec.ts`

Было:

```ts
        days: [{ ...answer.days[0], price: -1 }],
      }).success,
    ).toBe(false);
  });
});
```

Стало:

```ts
        days: [{ ...answer.days[0], price: -1 }],
      }).success,
    ).toBe(false);
  });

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
});
```

#### Правка `apps/api/src/search/departure-prices.spec.ts`

Было:

```ts
import { SETTINGS, type SearchQuery } from '@amin/contracts';
```

Стало:

```ts
import { type PanelDeparturePriceCounts, SETTINGS, type SearchQuery } from '@amin/contracts';
```

#### Правка `apps/api/src/search/departure-prices.spec.ts`

Было:

```ts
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
```

Стало:

```ts
  cheapestOfDays,
  DEPARTURE_PRICES_CONCURRENCY,
  DEPARTURE_PRICES_TOP_UPS,
  type DepartureAsk,
  DeparturePrices,
  halvesOf,
  lastDayOfMonth,
  mergeDayOffers,
  monthChunks,
  monthWindow,
  readDays,
  toppedUp,
  topUpRanges,
} from './departure-prices.js';
```

#### Правка `apps/api/src/search/departure-prices.spec.ts`

Было:

```ts
/** A promise and the functions that settle it. */
function deferred<T>() {
```

Стало:

```ts
/** What a supplier read of a month (part 79): its rows, and nothing else unless said. */
const counts = (
  rows: number,
  more: Partial<PanelDeparturePriceCounts> = {},
): PanelDeparturePriceCounts => ({
  rows,
  dropped: 0,
  topUps: 0,
  toppedUp: 0,
  unchecked: 0,
  ...more,
});

/** Not sold: no rooms in the hotel (SAMO `hotelAvailability` `N`; FILTER=1 keeps such a row). */
const NO_ROOMS: Partial<SupplierOffer> = { hotelAvailability: 'no' };

/** A promise and the functions that settle it. */
function deferred<T>() {
```

#### Правка `apps/api/src/search/departure-prices.spec.ts`

Было:

```ts
describe('DeparturePrices', () => {
  beforeEach(() => {
```

Стало:

```ts
// Stage 10, part 79 — the owner, 2026-12-09, of China from Almaty: every day of December grey, the
// search of 9–31.12 found a tour of 23.12 (Kompas, «4 города Китая», 2 483,72 USD). By date a day
// has one row, the cheapest of every hotel; when it cannot be sold, the hotels of the day are asked
// as the search of the page asks them.
describe('the days whose cheapest row cannot be sold (stage 10, part 79)', () => {
  const DECEMBER = { from: '2026-12-09', to: '2026-12-31' };
  const read = (offers: SupplierOffer[], range: { from: string; to: string }) =>
    readDays(offers, 'kompas-id', FAMILY, RATES, range);

  it('are told with the rows of the answer and those not sold', () => {
    const days = read(
      [
        offer('2026-12-10', 700, NO_ROOMS),
        offer('2026-12-11', 650, NO_ROOMS),
        offer('2026-12-11', 900),
        offer('2026-12-12', 400, { stopSale: true }),
        // Not of the range.
        offer('2027-01-02', 300, NO_ROOMS),
      ],
      DECEMBER,
    );

    expect(days.days.map(({ date, record }) => [date, record.price])).toEqual([
      ['2026-12-11', 900],
    ]);
    expect(days).toMatchObject({ rows: 4, dropped: 3, unsold: ['2026-12-10', '2026-12-12'] });
  });

  it(`are asked a day each when they are ${DEPARTURE_PRICES_TOP_UPS} or fewer, in ranges of them in order when more`, () => {
    expect(
      topUpRanges(['2026-12-23', '2026-12-10', '2026-12-23'], DEPARTURE_PRICES_TOP_UPS),
    ).toEqual([
      { from: '2026-12-10', to: '2026-12-10' },
      { from: '2026-12-23', to: '2026-12-23' },
    ]);
    // The owner's December: 23 days from the 9th — the 23rd in the range of 21–24.
    const december = Array.from({ length: 23 }, (_, at) => addDays('2026-12-09', at));
    expect(topUpRanges(december, DEPARTURE_PRICES_TOP_UPS)).toEqual([
      { from: '2026-12-09', to: '2026-12-12' },
      { from: '2026-12-13', to: '2026-12-16' },
      { from: '2026-12-17', to: '2026-12-20' },
      { from: '2026-12-21', to: '2026-12-24' },
      { from: '2026-12-25', to: '2026-12-28' },
      { from: '2026-12-29', to: '2026-12-31' },
    ]);
    expect(topUpRanges([], DEPARTURE_PRICES_TOP_UPS)).toEqual([]);
  });

  it('price a day by a hotel dearer; a day asked alone without one is checked, of a longer range or a failed one not', () => {
    const month = read(
      [
        ...['10', '11', '12', '13', '14', '15'].map((day) =>
          offer(`2026-12-${day}`, 700, NO_ROOMS),
        ),
        offer('2026-12-20', 500),
      ],
      DECEMBER,
    );
    const ranges = [
      { from: '2026-12-10', to: '2026-12-10' },
      { from: '2026-12-11', to: '2026-12-11' },
      { from: '2026-12-12', to: '2026-12-13' },
      { from: '2026-12-14', to: '2026-12-15' },
    ];

    const after = toppedUp(month, ranges, [
      read(
        [offer('2026-12-10', 700, NO_ROOMS), offer('2026-12-10', 980, { hotelExternalId: '1002' })],
        ranges[0]!,
      ),
      read([], ranges[1]!),
      read([offer('2026-12-12', 1100, { hotelExternalId: '1002' })], ranges[2]!),
      undefined,
    ]);

    expect(after.days.map(({ date, record }) => [date, record.price])).toEqual([
      ['2026-12-10', 980],
      ['2026-12-12', 1100],
      ['2026-12-20', 500],
    ]);
    // The 11th asked alone: no room — grey. The 13th: its range priced the 12th only. 14–15 failed.
    expect(after.unchecked).toEqual(['2026-12-13', '2026-12-14', '2026-12-15']);
    expect(after.toppedUp).toBe(2);
  });
});

describe('DeparturePrices', () => {
  beforeEach(() => {
```

#### Правка `apps/api/src/search/departure-prices.spec.ts`

Было:

```ts
      suppliers: [
        { supplier: 'kompas', name: 'Kompas', ok: true },
        { supplier: 'crystalbay', name: 'Crystal Bay', ok: true },
      ],
    });
    expect(kompas.searchOffers).toHaveBeenCalledTimes(1);
```

Стало:

```ts
      suppliers: [
        { supplier: 'kompas', name: 'Kompas', ok: true, counts: counts(2) },
        { supplier: 'crystalbay', name: 'Crystal Bay', ok: true, counts: counts(2) },
      ],
      unchecked: [],
    });
    expect(kompas.searchOffers).toHaveBeenCalledTimes(1);
```

#### Правка `apps/api/src/search/departure-prices.spec.ts`

Было:

```ts
    expect((await again.of(...ALMATY_CHINA, '2027-01', FAMILY)).suppliers).toEqual([
      { supplier: 'kompas', name: 'Kompas', ok: false },
    ]);
```

Стало:

```ts
    expect((await again.of(...ALMATY_CHINA, '2027-01', FAMILY)).suppliers).toEqual([
      { supplier: 'kompas', name: 'Kompas', ok: false, counts: counts(0) },
    ]);
```

#### Правка `apps/api/src/search/departure-prices.spec.ts`

Было:

```ts
    expect(answer.days.map((day) => day.date)).toEqual(['2027-03-01', '2027-03-16']);
    expect(answer.suppliers).toEqual([{ supplier: 'kompas', name: 'Kompas', ok: true }]);
```

Стало:

```ts
    expect(answer.days.map((day) => day.date)).toEqual(['2027-03-01', '2027-03-16']);
    expect(answer.suppliers).toEqual([
      { supplier: 'kompas', name: 'Kompas', ok: true, counts: counts(2) },
    ]);
```

#### Правка `apps/api/src/search/departure-prices.spec.ts`

Было:

```ts
      days: [expect.objectContaining({ date: '2027-01-11', supplier: 'crystalbay' })],
      suppliers: [
        { supplier: 'kompas', name: 'Kompas', ok: false },
        { supplier: 'crystalbay', name: 'Crystal Bay', ok: true },
      ],
    });
```

Стало:

```ts
      days: [expect.objectContaining({ date: '2027-01-11', supplier: 'crystalbay' })],
      suppliers: [
        { supplier: 'kompas', name: 'Kompas', ok: false, counts: counts(0) },
        { supplier: 'crystalbay', name: 'Crystal Bay', ok: true, counts: counts(1) },
      ],
      unchecked: [],
    });
```

#### Правка `apps/api/src/search/departure-prices.spec.ts`

Было:

```ts
    expect((await ours.prices.of(...ALMATY_CHINA, '2027-01', FAMILY)).suppliers).toEqual([
      { supplier: 'kompas', name: 'Kompas', ok: false },
    ]);
```

Стало:

```ts
    expect((await ours.prices.of(...ALMATY_CHINA, '2027-01', FAMILY)).suppliers).toEqual([
      { supplier: 'kompas', name: 'Kompas', ok: false, counts: counts(0) },
    ]);
```

#### Правка `apps/api/src/search/departure-prices.spec.ts`

Было:

```ts
      days: [],
      suppliers: [{ supplier: 'kompas', name: 'Kompas', ok: true }],
    });
  });
});
```

Стало:

```ts
      days: [],
      suppliers: [{ supplier: 'kompas', name: 'Kompas', ok: true, counts: counts(0) }],
      unchecked: [],
    });
  });

  it('asks the hotels of a day whose cheapest row by date cannot be sold, as the search of the page asks, and prices the day by a hotel dearer (part 79)', async () => {
    const kompas = supplier('kompas', 'Kompas', 1, (query) =>
      Promise.resolve(
        query.byDate === true
          ? [offer('2027-01-23', 700, NO_ROOMS), offer('2027-01-25', 1000)]
          : [
              offer('2027-01-23', 700, NO_ROOMS),
              offer('2027-01-23', 2483.72, {
                hotelExternalId: '1002',
                hotelName: '4 города Китая',
              }),
            ],
      ),
    );
    const { prices, info } = service([plan(kompas.searchable, '1', '6')]);

    const answer = await prices.of(...ALMATY_CHINA, '2027-01', FAMILY);

    expect(answer.days.map(({ date, price }) => [date, price])).toEqual([
      ['2027-01-23', 2483.72],
      ['2027-01-25', 1000],
    ]);
    expect(answer.suppliers).toEqual([
      {
        supplier: 'kompas',
        name: 'Kompas',
        ok: true,
        counts: counts(2, { dropped: 1, topUps: 1, toppedUp: 1 }),
      },
    ]);
    expect(answer.unchecked).toEqual([]);
    // The second request: the day alone, the cheapest row of each hotel (no `byDate`), the first
    // page — what the search of the page asks of a window.
    expect(kompas.searchOffers).toHaveBeenCalledTimes(2);
    expect(kompas.searchOffers.mock.calls[1]).toEqual([
      {
        departureId: '1',
        countryId: '6',
        resortIds: [],
        mealIds: [],
        starGroupIds: [],
        checkIn: { from: '2027-01-23', to: '2027-01-23' },
        nights: { from: 7, to: 10 },
        adults: 2,
        childrenAges: [5],
      },
      1,
      { signal: expect.any(AbortSignal) as AbortSignal },
    ]);
    // Told to the log: each request with its grouping and the rows not sold, then the month.
    expect(info).toHaveBeenCalledWith(
      expect.objectContaining({ supplier: 'kompas', grouping: 'date', rows: 2, dropped: 1 }),
      'the prices of the days of departure asked',
    );
    expect(info).toHaveBeenCalledWith(
      expect.objectContaining({
        supplier: 'kompas',
        grouping: 'hotel',
        from: '2027-01-23',
        to: '2027-01-23',
        rows: 2,
        dropped: 1,
      }),
      'the prices of the days of departure asked',
    );
    expect(info).toHaveBeenCalledWith(
      {
        supplier: 'kompas',
        month: '2027-01',
        ok: true,
        ...counts(2, { dropped: 1, topUps: 1, toppedUp: 1 }),
      },
      'the prices of the days of departure read',
    );
    // Kept as the month is: the same conditions ask nothing again.
    await prices.of(...ALMATY_CHINA, '2027-01', FAMILY);
    expect(kompas.searchOffers).toHaveBeenCalledTimes(2);
  });

  it(`asks at most ${DEPARTURE_PRICES_TOP_UPS} ranges of such days a month; a day of a longer range left without a price is unchecked, one asked alone — grey`, async () => {
    // Ten days of January not sold by date: six ranges — four of two days, two of one.
    const unsold = Array.from({ length: 10 }, (_, at) => addDays('2027-01-10', at));
    const kompas = supplier('kompas', 'Kompas', 1, (query) =>
      Promise.resolve(
        query.byDate === true
          ? unsold.map((date) => offer(date, 700, NO_ROOMS))
          : // The hotels of the 10th have a room; of no other day.
            query.checkIn.from <= '2027-01-10' && query.checkIn.to >= '2027-01-10'
            ? [offer('2027-01-10', 900, { hotelExternalId: '1002' })]
            : [],
      ),
    );
    const { prices } = service([plan(kompas.searchable, '1', '6')]);

    const answer = await prices.of(...ALMATY_CHINA, '2027-01', FAMILY);

    expect(kompas.searchOffers).toHaveBeenCalledTimes(1 + DEPARTURE_PRICES_TOP_UPS);
    expect(kompas.searchOffers.mock.calls.slice(1).map(([query]) => query.checkIn)).toEqual([
      { from: '2027-01-10', to: '2027-01-11' },
      { from: '2027-01-12', to: '2027-01-13' },
      { from: '2027-01-14', to: '2027-01-15' },
      { from: '2027-01-16', to: '2027-01-17' },
      { from: '2027-01-18', to: '2027-01-18' },
      { from: '2027-01-19', to: '2027-01-19' },
    ]);
    expect(answer.days.map((day) => [day.date, day.price])).toEqual([['2027-01-10', 900]]);
    // 11–17: of ranges of two days, not checked; the 18th and the 19th, asked alone — grey.
    expect(answer.unchecked).toEqual(unsold.slice(1, 8));
    expect(answer.suppliers[0]!.counts).toEqual(
      counts(10, { dropped: 10, topUps: DEPARTURE_PRICES_TOP_UPS, toppedUp: 1, unchecked: 7 }),
    );
  });

  it('leaves the days of a range of the hotels that failed unchecked, the supplier answered; a day another priced is not unchecked', async () => {
    const kompas = supplier('kompas', 'Kompas', 1, (query) =>
      query.byDate === true
        ? Promise.resolve([offer('2027-01-12', 700, NO_ROOMS), offer('2027-01-14', 700, NO_ROOMS)])
        : Promise.reject(new SupplierError({ code: 'timeout', action: 'SearchTour_PRICES' })),
    );
    const crystal = supplier('crystalbay', 'Crystal Bay', 2, [offer('2027-01-14', 800)]);
    const { prices } = service([
      plan(kompas.searchable, '1', '6'),
      plan(crystal.searchable, '7', '60'),
    ]);

    const answer = await prices.of(...ALMATY_CHINA, '2027-01', FAMILY);

    expect(answer.days).toEqual([
      expect.objectContaining({ date: '2027-01-14', price: 800, supplier: 'crystalbay' }),
    ]);
    expect(answer.unchecked).toEqual(['2027-01-12']);
    expect(answer.suppliers).toEqual([
      {
        supplier: 'kompas',
        name: 'Kompas',
        ok: true,
        counts: counts(2, { dropped: 2, topUps: 2, unchecked: 2 }),
      },
      { supplier: 'crystalbay', name: 'Crystal Bay', ok: true, counts: counts(1) },
    ]);
  });
});
```

#### Правка `apps/api/test/departure-prices.int-spec.ts`

Было:

```ts
      expect(answer.suppliers).toEqual([
        { supplier: 'kompas', name: 'Kompas', ok: true },
        { supplier: 'crystalbay', name: 'Crystal Bay', ok: true },
      ]);
```

Стало:

```ts
      expect(answer.suppliers).toEqual([
        expect.objectContaining({ supplier: 'kompas', name: 'Kompas', ok: true }),
        expect.objectContaining({ supplier: 'crystalbay', name: 'Crystal Bay', ok: true }),
      ]);
```

#### Правка `apps/api/test/departure-prices.int-spec.ts`

Было:

```ts
    expect(answer.suppliers).toEqual([
      { supplier: 'kompas', name: 'Kompas', ok: true },
      { supplier: 'crystalbay', name: 'Crystal Bay', ok: false },
    ]);
```

Стало:

```ts
    expect(answer.suppliers).toEqual([
      expect.objectContaining({ supplier: 'kompas', name: 'Kompas', ok: true }),
      expect.objectContaining({ supplier: 'crystalbay', name: 'Crystal Bay', ok: false }),
    ]);
```

#### Правка `apps/api/test/departure-prices.int-spec.ts`

Было:

```ts
  it('asks nothing of a month that has passed', async () => {
```

Стало:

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

  it('asks nothing of a month that has passed', async () => {
```

- [ ] **Step 2: Тесты падают**

```bash
pnpm exec vitest run packages/contracts/src/search-panel.spec.ts apps/api/src/search/departure-prices.spec.ts
```

Ожидается: схема не знает `counts`/`unchecked` (Zod отбрасывает лишние поля — `toEqual` падает); `DEPARTURE_PRICES_TOP_UPS`, `readDays`, `toppedUp`, `topUpRanges` не экспортированы; ответ без `counts` и `unchecked`. Настоящий вывод — в «Выводах применения».

- [ ] **Step 3: Код**

#### Правка `packages/contracts/src/search-panel.ts`

Было:

```ts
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
```

Стало:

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
export type PanelDeparturePriceCounts = z.infer<typeof PanelDeparturePriceCountsSchema>;

/** A supplier of the prices of a month: whether it answered, and what it read (part 79). */
export const PanelDeparturePricesSupplierSchema = PanelDepartureSupplierSchema.extend({
  counts: PanelDeparturePriceCountsSchema.optional(),
});
export type PanelDeparturePricesSupplier = z.infer<typeof PanelDeparturePricesSupplierSchema>;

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
 *
 * Stage 10, part 79 (the owner, 2026-12-09, of China from Almaty: every day of December grey, the
 * search of 9–31.12 found Kompas's «4 города Китая» of 23.12, 2 483,72 USD): by date a day has one
 * row, the cheapest of every hotel; FILTER=1 leaves out a stop-sale, not a hotel without rooms, so
 * that row may not be sold while a dearer hotel of the day is. Such days are asked again as the
 * search of the page asks them — the cheapest row of each hotel (`PARTITION_PRICE=32`), the first
 * page: DEPARTURE_PRICES_TOP_UPS requests a month a supplier at most, each a range of such days
 * (topUpRanges), a day each when they are that few. A day of a longer range left without a price is
 * not known to have none (`unchecked`): the cheapest row of a hotel over several days is of one of
 * them. What each supplier read is told in the answer (`counts`) and to the log.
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
 * The requests of the hotels of the days whose cheapest row by date cannot be sold, at most, a
 * month a supplier (part 79): with the request by date, seven a month a supplier at most.
 */
export const DEPARTURE_PRICES_TOP_UPS = 6;

/**
 * How long the answer of a month waits for the requests of the hotels, from when they are sent
 * (part 79): the waves of them could hold the month for minutes. A late one leaves its days
 * unchecked and goes on filling the cache.
 */
export const DEPARTURE_PRICES_TOP_UP_MS = 20_000;

/**
 * Requests of the prices of the calendar waiting for a slot per supplier, not counting those that
 * run (part 79): the next one is not queued — the supplier is not answered (by date), or its days
 * are unchecked (the hotels); not kept.
 */
export const DEPARTURE_PRICES_QUEUE = 20;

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

/**
 * How a range is asked: `date` — the cheapest row of each date (`byDate`, 128); `hotel` — of each
 * hotel (32), as the search of the page asks a window (part 79).
 */
export type DepartureGrouping = 'date' | 'hotel';

/** What the answer of a range read (part 79). */
export interface DaysRead {
  /** The cheapest offer of each day the search would keep, in order. */
  days: DayOffer[];
  /** The rows of the range. */
  rows: number;
  /** Those that cannot be sold (isSellable). */
  dropped: number;
  /** The days with a row and no price: none of their rows can be sold; in order. */
  unsold: string[];
  /** The supplier has pages past the first: a day of it without a price is not checked (part 79). */
  more?: boolean;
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
 * supplier answers a row a day by date: when that row is not sold, the day has no price of it.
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
 * (cheapestOfDays), the rows of the window, those not sold, and the days of a row without a price.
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
  const days = cheapestOfDays(within, supplierId, ask, rates, window);
  const priced = new Set(days.map((day) => day.date));
  return {
    days,
    rows: within.length,
    dropped: within.filter((offer) => !isSellable(offer)).length,
    unsold: [...new Set(within.map((offer) => offer.checkIn))]
      .filter((date) => !priced.has(date))
      .sort(),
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
  const days = cheapestDays(reads.map((read) => read.days));
  const priced = new Set(days.map((day) => day.date));
  return {
    days,
    rows: reads.reduce((sum, read) => sum + read.rows, 0),
    dropped: reads.reduce((sum, read) => sum + read.dropped, 0),
    unsold: [...new Set(reads.flatMap((read) => read.unsold))]
      .filter((date) => !priced.has(date))
      .sort(),
  };
}

/**
 * The ranges the hotels of the days `dates` are asked in (part 79), `most` at most, in order: a day
 * each when they are that few; else the days in `most` groups of them in order, as even as can be
 * (the first ones a day longer), each from its first day to its last.
 */
export function topUpRanges(dates: readonly string[], most: number): DateWindow[] {
  const sorted = [...new Set(dates)].sort();
  const count = Math.min(Math.max(0, most), sorted.length);
  const ranges: DateWindow[] = [];
  let at = 0;
  for (let index = 0; index < count; index += 1) {
    const size = Math.floor(sorted.length / count) + (index < sorted.length % count ? 1 : 0);
    ranges.push({ from: sorted[at]!, to: sorted[at + size - 1]! });
    at += size;
  }
  return ranges;
}

/**
 * The days of a supplier once the hotels of its days not sold were asked (part 79): the month's
 * and those of `reads` (of `ranges`, undefined — failed), the cheapest of each day; the days not
 * sold left without a price are unchecked when their range failed or held more than the day (a
 * hotel answers its cheapest row of the range: another day of it may be sold), checked when the
 * day was asked alone. `toppedUp` — the days the ranges priced that the month did not.
 */
export function toppedUp(
  month: DaysRead,
  ranges: readonly DateWindow[],
  reads: readonly (DaysRead | undefined)[],
): { days: DayOffer[]; unchecked: string[]; toppedUp: number } {
  const days = cheapestDays([month.days, ...reads.map((read) => read?.days ?? [])]);
  const before = new Set(month.days.map((day) => day.date));
  const priced = new Set(days.map((day) => day.date));
  const unchecked = month.unsold.filter((date) => {
    if (priced.has(date)) return false;
    const at = ranges.findIndex((range) => date >= range.from && date <= range.to);
    if (at < 0) return true;
    const read = reads[at];
    return read === undefined || read.more === true || ranges[at]!.from !== ranges[at]!.to;
  });
  return { days, unchecked, toppedUp: days.filter((day) => !before.has(day.date)).length };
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
  /** Every range of the month by date answered. */
  ok: boolean;
  days: DayOffer[];
  unchecked: string[];
  counts: PanelDeparturePriceCounts;
}

@Injectable()
export class DeparturePrices {
  /**
   * What a range of a supplier read for the conditions, by its grouping
   * (`<grouping>:<supplier id>:<city id>:<country id>:<adults>:<ages>:<nights from>:<nights
   * to>:<from>:<to>`), when asked.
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
   * of the form) for `ask`, of every supplier switched on that sells the direction, whether each
   * answered and what it read, and the days whose price was not checked; a failure of one never
   * fails the answer. Nobody sells it, or the month has passed — no day, no supplier, nothing asked.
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
        .map((plan) => this.#supplierDays(plan, ask, month, chunks, minutes, rates)),
    );
    const days = mergeDayOffers(
      answers.map(({ plan, days: found }) => ({ supplier: plan.supplier.code, days: found })),
    );
    const priced = new Set(days.map((day) => day.date));
    return {
      month,
      days,
      suppliers: answers.map(({ plan, ok, counts }) => ({
        supplier: plan.supplier.code,
        name: plan.supplier.name,
        ok,
        counts,
      })),
      unchecked: [...new Set(answers.flatMap((answer) => answer.unchecked))]
        .filter((date) => !priced.has(date))
        .sort(),
    };
  }

  /**
   * The days of a month of one supplier: its ranges by date, then the hotels of the days not sold
   * (topUpRanges, DEPARTURE_PRICES_TOP_UPS at most), and what it read — told to the log, from the
   * cache too.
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
      chunks.map((chunk) => this.#read(plan, ask, chunk, 'date', minutes, rates)),
    );
    const read = joinReads(found.filter((one): one is DaysRead => one !== undefined));
    const ranges = topUpRanges(read.unsold, DEPARTURE_PRICES_TOP_UPS);
    let timer: NodeJS.Timeout | undefined;
    const late = new Promise<undefined>((resolve) => {
      timer = setTimeout(resolve, DEPARTURE_PRICES_TOP_UP_MS, undefined).unref();
    });
    // #read never rejects: a request that outlives the wait goes on and fills the cache.
    const reads = await Promise.all(
      ranges.map((range) =>
        Promise.race([this.#read(plan, ask, range, 'hotel', minutes, rates), late]),
      ),
    );
    clearTimeout(timer);
    const after = toppedUp(read, ranges, reads);
    const ok = found.every((one) => one !== undefined);
    const counts: PanelDeparturePriceCounts = {
      rows: read.rows,
      dropped: read.dropped,
      topUps: ranges.length,
      toppedUp: after.toppedUp,
      unchecked: after.unchecked.length,
    };
    this.logger.info(
      { supplier: plan.supplier.code, month, ok, ...counts },
      'the prices of the days of departure read',
    );
    return { plan, ok, days: after.days, unchecked: after.unchecked, counts };
  }

  /** What a range of one supplier read (#cached); undefined — it failed. */
  async #read(
    plan: SupplierPlan,
    ask: DepartureAsk,
    range: DateWindow,
    grouping: DepartureGrouping,
    minutes: number,
    rates: KgsRates,
  ): Promise<DaysRead | undefined> {
    try {
      return await this.#cached(plan, ask, range, grouping, minutes, rates);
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
    grouping: DepartureGrouping,
    minutes: number,
    rates: KgsRates,
  ): Promise<DaysRead> {
    const asked = async (): Promise<DaysRead> => {
      const { items, more } = await this.#offers(plan, ask, range, grouping);
      const read = readDays(items, plan.supplier.id, ask, rates, range);
      return more ? { ...read, more: true } : read;
    };
    if (minutes <= 0) return asked();
    const key = [
      grouping,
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
    grouping: DepartureGrouping,
  ): Promise<{ items: SupplierOffer[]; more: boolean }> {
    try {
      return await this.#request(plan, ask, range, grouping);
    } catch (error) {
      const halves =
        // 101/105: the dates are too many — halves help; 102: the nights are, and halves do not.
        error instanceof SupplierError && error.code === 'narrow_range' && error.samoCode !== 102
          ? halvesOf(range)
          : undefined;
      if (halves === undefined) throw error;
      const found = await Promise.all(
        halves.map((half) => this.#request(plan, ask, half, grouping)),
      );
      return { items: found.flatMap((one) => one.items), more: found.some((one) => one.more) };
    }
  }

  /**
   * One request of the prices of a range within the calendar's limit of the supplier, for
   * DEPARTURE_PRICES_MS at most — by date, or the cheapest row of each hotel as the search of the
   * page asks (part 79); «nothing found» — no offer. Told to the log, for the requests a supplier
   * gets, how long they take and how many of their rows cannot be sold.
   */
  async #request(
    plan: SupplierPlan,
    ask: DepartureAsk,
    range: DateWindow,
    grouping: DepartureGrouping,
  ): Promise<{ items: SupplierOffer[]; more: boolean }> {
    let limit = this.#limits.get(plan.supplier.id);
    if (limit === undefined) {
      limit = new ConcurrencyLimit(DEPARTURE_PRICES_CONCURRENCY);
      this.#limits.set(plan.supplier.id, limit);
    }
    if (limit.waiting >= DEPARTURE_PRICES_QUEUE) {
      this.logger.warn(
        { supplier: plan.supplier.code, grouping, waiting: limit.waiting },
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
            ...(grouping === 'date' ? { byDate: true } : {}),
          },
          1,
          { signal: AbortSignal.timeout(DEPARTURE_PRICES_MS) },
        );
        this.logger.info(
          {
            supplier: plan.supplier.code,
            grouping,
            from: range.from,
            to: range.to,
            rows: listing.items.length,
            dropped: listing.items.filter((offer) => !isSellable(offer)).length,
            ms: Math.round(performance.now() - started),
          },
          'the prices of the days of departure asked',
        );
        return {
          items: listing.items,
          more: (listing.pages?.total ?? 1) > (listing.pages?.current ?? 1),
        };
      } catch (error) {
        if (error instanceof SupplierError && error.code === 'no_results') {
          return { items: [], more: false };
        }
        throw error;
      }
    });
  }
}
```

Проверка задачи:

```bash
pnpm --filter @amin/contracts build
pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json
pnpm exec vitest run packages/contracts/src/search-panel.spec.ts apps/api/src/search/departure-prices.spec.ts apps/api/src/search/departure-dates.spec.ts
pnpm exec vitest run --project 'api (integration)' apps/api/test/departure-prices.int-spec.ts   # на временном PostgreSQL 16
```

- [ ] **Step 4: Коммит**

```bash
git add packages/contracts apps/api
git commit -m "feat(api): the calendar asks the hotels of a day whose cheapest row by date cannot be sold, as the search of the page — and tells what each supplier read"
```

### Task 2: Согласованность — поддельный SAMO отдаёт по дате непродаваемую строку

**Files:**
- Tests: `apps/api/test/calendar-agrees-with-search.int-spec.ts`

Код не меняется: тест части 77 получает случай владельца — самая дешёвая строка дня по дате без мест в отеле (`hotelAvailability` `NNNN`, `FILTER=1` её не убирает), отель подороже продаётся; и день, где непродаваемая строка — единственная. Поиск страницы находит тур на первый день и ничего на второй; календарь должен совпасть. Код задачи 1 применён раньше, поэтому тест проходит сразу; что он ловит расхождение, проверяется временным `DEPARTURE_PRICES_TOP_UPS = 0` (вывод — в «Выводах применения»), правка откатывается.

- [ ] **Step 1: Тест**

#### Правка `apps/api/test/calendar-agrees-with-search.int-spec.ts`

Было:

```ts
 * the cheapest row of each group of `PARTITION_PRICE` (128 a date, 32 a hotel, 160 a hotel and a
 * date), a price for the party.
 */
```

Стало:

```ts
 * the cheapest row of each group of `PARTITION_PRICE` (128 a date, 32 a hotel, 160 a hotel and a
 * date), a price for the party. Part 79 (the owner, 2026-12-09, of China from Almaty: every day of
 * December grey, the search of 9–31.12 found a tour of 23.12): a hotel without rooms is not left
 * out by `FILTER=1` — the cheapest row of a day by date may not be sold while a dearer hotel is.
 */
```

#### Правка `apps/api/test/calendar-agrees-with-search.int-spec.ts`

Было:

```ts
const NO_SEATS_BACK = { freights: { econom: { in: 'Y', out: 'N' } } };
const STOPPED = { stopSale: '1' };
```

Стало:

```ts
const NO_SEATS_BACK = { freights: { econom: { in: 'Y', out: 'N' } } };
const STOPPED = { stopSale: '1' };
/** No rooms in the hotel (part 79): sent with FILTER=1 all the same, never sold. */
const NO_ROOMS = { hotelAvailability: 'NNNN' };
```

#### Правка `apps/api/test/calendar-agrees-with-search.int-spec.ts`

Было:

```ts
  { hotelKey: '1002', hotel: 'Kompas Four', date: day(14), nights: 9, price: 420 },
```

Стало:

```ts
  // Part 79: the cheapest of the day by date has no rooms, a dearer hotel has.
  {
    hotelKey: '1003',
    hotel: 'Kompas Three',
    date: day(12),
    nights: 7,
    price: 200,
    fields: NO_ROOMS,
  },
  { hotelKey: '1002', hotel: 'Kompas Four', date: day(12), nights: 8, price: 460 },
  // Part 79: a day of a hotel without rooms only — no tour.
  {
    hotelKey: '1003',
    hotel: 'Kompas Three',
    date: day(13),
    nights: 7,
    price: 250,
    fields: NO_ROOMS,
  },
  { hotelKey: '1002', hotel: 'Kompas Four', date: day(14), nights: 9, price: 420 },
```

#### Правка `apps/api/test/calendar-agrees-with-search.int-spec.ts`

Было:

```ts
    expect(calendar.statusCode).toBe(200);
    const prices = new Map(
      PanelDeparturePricesResponseSchema.parse(calendar.json()).days.map((one) => [one.date, one]),
    );
```

Стало:

```ts
    expect(calendar.statusCode).toBe(200);
    const answer = PanelDeparturePricesResponseSchema.parse(calendar.json());
    const prices = new Map(answer.days.map((one) => [one.date, one]));
    // The days not sold by date are two: each asked alone, none left unchecked (part 79).
    expect(answer.unchecked).toEqual([]);
    expect(answer.suppliers.find((one) => one.supplier === 'kompas')?.counts).toMatchObject({
      dropped: 2,
      topUps: 2,
      toppedUp: 1,
      unchecked: 0,
    });
```

#### Правка `apps/api/test/calendar-agrees-with-search.int-spec.ts`

Было:

```ts
    // The days of a tour: 2nd, 9th (the dearer, the cheaper stopped), 11th (Crystal Bay), 14th
    // (9 nights), 16th (the cheaper of both suppliers); none on the 4th (12 nights), the 6th
    // (stopped), the 8th (no seats back), the 18th (stopped) or any other.
    expect([...found.keys()]).toEqual([day(2), day(9), day(11), day(14), day(16)]);
```

Стало:

```ts
    // The days of a tour: 2nd, 9th (the dearer, the cheaper stopped), 11th (Crystal Bay), 12th
    // (the dearer, the cheaper without rooms — part 79), 14th (9 nights), 16th (the cheaper of both
    // suppliers); none on the 4th (12 nights), the 6th (stopped), the 8th (no seats back), the 13th
    // (no rooms), the 18th (stopped) or any other.
    expect([...found.keys()]).toEqual([day(2), day(9), day(11), day(12), day(14), day(16)]);
```

- [ ] **Step 2: Тест проходит (на временной базе); проверка, что он ловит расхождение; коммит**

```bash
pnpm exec vitest run --project 'api (integration)' apps/api/test/calendar-agrees-with-search.int-spec.ts
# временно DEPARTURE_PRICES_TOP_UPS = 0 в departure-prices.ts — тест падает; правка откатывается
git add apps/api/test/calendar-agrees-with-search.int-spec.ts
git commit -m "test(api): the calendar and the search of the page agree on a day whose cheapest row by date has no rooms"
```

### Task 3: Админка — «цена не проверена», результаты поиска в календаре, счётчики для администратора

**Files:**
- Modify: `apps/admin/src/search/departure-days.ts`, `apps/admin/src/theme.ts`, `apps/admin/src/i18n/ru.ts`, `apps/admin/src/search/use-search.ts`, `apps/admin/src/search/search-form.tsx`, `apps/admin/src/pages/search-page.tsx`, `apps/admin/e2e/search-mock.ts`
- Tests: `apps/admin/src/search/departure-days.spec.ts`, `apps/admin/src/pages/search-page.spec.tsx`

- [ ] **Step 1: Тесты**

#### Правка `apps/admin/src/search/departure-days.spec.ts`

Было:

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
```

Стало:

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
```

#### Правка `apps/admin/src/search/departure-days.spec.ts`

Было:

```ts
  it('names in the legend the kinds of the days of the months asked, in order', () => {
```

Стало:

```ts
  // Stage 10, part 79 — the owner, 2026-12-09: every day of December grey, the search found a tour
  // of 23.12. Grey only when every supplier of the month answered and the day was checked.
  it('shows a day whose price a supplier did not check, or of a month a supplier did not answer, as not checked — never grey', () => {
    const days = calendarDaysOf(
      [
        { date: '2026-12-10', seats: 'seats' },
        { date: '2026-12-11', seats: 'unknown' },
        { date: '2026-12-12', seats: 'none' },
        { date: '2027-01-10', seats: 'seats' },
      ],
      new Map<string, MonthPrices>([
        ['2026-12', { state: 'shown', days: [], unchecked: ['2026-12-11', '2026-12-12'] }],
        ['2027-01', { state: 'shown', days: [], partial: true }],
      ]),
    );

    expect(Object.fromEntries([...days].map(([date, day]) => [date, day.kind]))).toEqual({
      '2026-12-10': 'empty',
      '2026-12-11': 'unchecked',
      // No seats: red all the same.
      '2026-12-12': 'none',
      '2027-01-10': 'unchecked',
    });
    expect(dayKindsOf(days, ['2026-12', '2027-01'])).toEqual(['empty', 'none', 'unchecked']);
  });

  it('lights the days the last search found a tour on, at the cheaper of the two prices; a day of the calendar the search lacks keeps its price', () => {
    const days = calendarDaysOf(
      [
        { date: '2026-12-23', seats: 'seats' },
        { date: '2026-12-24', seats: 'few' },
        { date: '2026-12-25', seats: 'seats' },
      ],
      new Map([
        [
          '2026-12',
          shown([price('2026-12-24', 1300), { ...price('2026-12-25', 1000), priceKgs: 87_500 }]),
        ],
      ]),
      [
        { ...price('2026-12-23', 2483.72), priceKgs: 217_325.5 },
        price('2026-12-24', 1200),
        { ...price('2026-12-26', 900), supplier: 'crystalbay' },
      ],
    );

    expect(
      Object.fromEntries([...days].map(([date, day]) => [date, [day.kind, day.price?.price]])),
    ).toEqual({
      '2026-12-23': ['priced', 2483.72],
      '2026-12-24': ['few', 1200],
      '2026-12-25': ['priced', 1000],
      '2026-12-26': ['priced', 900],
    });
  });

  it('names in the legend the kinds of the days of the months asked, in order', () => {
```

#### Правка `apps/admin/src/search/departure-days.spec.ts`

Было:

```ts
  it('tell the line under the dates whether they load, were not got, and who did not answer', () => {
```

Стало:

```ts
  it('tell the days not checked, and a month a supplier of which did not answer (part 79)', () => {
    expect(
      monthPricesOf(query({ ...answer([], [true, false]), unchecked: ['2026-12-11'] })),
    ).toEqual({ state: 'shown', days: [], partial: true, unchecked: ['2026-12-11'] });
    expect(monthPricesOf(query(answer([], [false, false]))).partial).toBeUndefined();
  });

  it('tell an administrator what each supplier read, month by month (part 79)', () => {
    const read = { rows: 23, dropped: 23, topUps: 6, toppedUp: 1, unchecked: 17 };
    const december = {
      ...answer([], [true, false]),
      suppliers: [
        { supplier: 'kompas', name: 'Kompas', ok: true, counts: read },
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
      { month: '2026-12', name: 'Kompas', ok: true, counts: read },
      { month: '2026-12', name: 'Crystal Bay', ok: false },
    ]);
  });

  it('tell the line under the dates whether they load, were not got, and who did not answer', () => {
```

#### Правка `apps/admin/src/search/departure-days.spec.ts`

Было:

```ts
    expect(pricesNoteOf([query(undefined, { isError: true }), query(answer([], [false]))])).toEqual(
      { loading: false, failed: true, silent: ['Kompas'] },
    );
  });
});
```

Стало:

```ts
    expect(pricesNoteOf([query(undefined, { isError: true }), query(answer([], [false]))])).toEqual(
      { loading: false, failed: true, silent: ['Kompas'] },
    );
  });
});

// Stage 10, part 79: «поиск нашёл тур на день D → день D подсвечен».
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

  it('light the calendar only while it asks what the search asked: the city, the country, the party, the nights', () => {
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

#### Правка `apps/admin/src/pages/search-page.spec.tsx`

Было:

```ts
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
```

Стало:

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

#### Правка `apps/admin/src/pages/search-page.spec.tsx`

Было:

```ts
    expect(daysOf('вылеты есть, туров под условия нет').map((day) => day.textContent)).toEqual([
      '20',
      '24',
    ]);
```

Стало:

```ts
    expect(daysOf('вылеты есть, цена не проверена').map((day) => day.textContent)).toEqual([
      '20',
      '24',
    ]);
```

#### Правка `apps/admin/src/pages/search-page.spec.tsx`

Было:

```ts
  it('searches with what the form says: the meal level, the suppliers ticked, an id of its progress', async () => {
```

Стало:

```ts
  // Stage 10, part 79 — the owner, 2026-12-09, of China from Almaty: every day of December grey,
  // the search of 9–31.12 found a tour of 23.12. «Поиск нашёл тур на день D → день D подсвечен».
  it('lights the day the search found a tour on though the prices of the days gave none, while the calendar asks what the search asked', async () => {
    const api = signedIn();
    answers(api);
    api.on('GET', '/search/departure-dates', {
      status: 200,
      body: {
        dates: [CHECK_IN],
        days: [{ date: CHECK_IN, seats: 'seats' }],
        suppliers: [{ supplier: 'kompas', name: 'Kompas', ok: true }],
      },
    });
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
    const { user } = renderApp('/search');
    const number = String(Number(CHECK_IN.slice(8, 10)));
    // The day of the search in the calendar of «Вылет по»: turned to its month the first time only
    // — the calendar keeps the month it shows.
    const open = async (turn: boolean) => {
      await user.click(screen.getByRole('textbox', { name: 'Вылет по' }));
      if (turn && CHECK_IN.slice(0, 7) !== bishkekDate(7).slice(0, 7)) {
        await user.click(await screen.findByRole('button', { name: 'Следующий месяц' }));
      }
    };
    const dayOf = () =>
      screen.findByRole('button', { name: new RegExp(`^${number} \\S+ \\d{4}, `) });
    await chooseVietnam(user);
    await open(true);
    await waitFor(async () => expect(await dayOf()).toHaveAttribute('data-day', 'empty'));
    await user.keyboard('{Escape}');

    await user.click(screen.getByRole('button', { name: 'Найти туры' }));
    await screen.findByRole('article', { name: 'Ttc Lotus' });

    // The cheapest of the day of the search: Kompas, 1 909 USD.
    await open(false);
    const lit = await dayOf();
    expect(lit).toHaveAttribute('data-day', 'priced');
    expect(lit).toHaveAttribute('title', `есть места, туры от ${priceText(1909, 'USD')}, Kompas`);
    expect(lit.querySelector('[data-day-price]')?.textContent).toBe(shortPrice(1909, 'USD'));
    expect(requests(api, `GET /api/searches/${SEARCH_ID}/panel`)).toHaveLength(1);
    await user.keyboard('{Escape}');

    // Other nights than those of the search: the calendar asks of them, the search is not theirs.
    await user.clear(screen.getByRole('textbox', { name: 'Ночей до' }));
    await user.type(screen.getByRole('textbox', { name: 'Ночей до' }), '9');
    await open(false);
    await waitFor(async () => expect(await dayOf()).toHaveAttribute('data-day', 'empty'));
  });

  it('does not light the calendar by a search of stars: the calendar asks without them', async () => {
    const api = signedIn();
    answers(api);
    api.on('GET', '/search/departure-dates', {
      status: 200,
      body: {
        dates: [CHECK_IN],
        days: [{ date: CHECK_IN, seats: 'seats' }],
        suppliers: [{ supplier: 'kompas', name: 'Kompas', ok: true }],
      },
    });
    const { user } = renderApp('/search');
    await chooseVietnam(user);
    await user.click(screen.getByRole('checkbox', { name: '4★' }));
    await user.click(screen.getByRole('button', { name: 'Найти туры' }));
    await screen.findByRole('article', { name: 'Ttc Lotus' });

    await user.click(screen.getByRole('textbox', { name: 'Вылет по' }));
    if (CHECK_IN.slice(0, 7) !== bishkekDate(7).slice(0, 7)) {
      await user.click(await screen.findByRole('button', { name: 'Следующий месяц' }));
    }
    const number = String(Number(CHECK_IN.slice(8, 10)));
    const day = await screen.findByRole('button', {
      name: new RegExp(`^${number} \\S+ \\d{4}, `),
    });
    expect(day).toHaveAttribute('data-day', 'empty');
    expect(document.querySelectorAll('[data-day-price]')).toHaveLength(0);
  });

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

  it('searches with what the form says: the meal level, the suppliers ticked, an id of its progress', async () => {
```

- [ ] **Step 2: Тесты падают**

```bash
pnpm exec vitest run apps/admin/src/search/departure-days.spec.ts apps/admin/src/pages/search-page.spec.tsx
```

Ожидается: `cheaperPrice`, `priceCountsOf`, `searchedDaysOf`, `searchedPricesFor` не экспортированы; вида `unchecked` нет; день, найденный поиском, серый; строки счётчиков нет. Настоящий вывод — в «Выводах применения».

- [ ] **Step 3: Код**

#### Файл `apps/admin/src/search/departure-days.ts`

```ts
import type {
  DepartureSeats,
  OfferSummary,
  PanelDeparturePriceCounts,
  PanelDepartureDay,
  PanelDeparturePrice,
  PanelDeparturePricesResponse,
  SearchPanelRequestInput,
} from '@amin/contracts';
import { formatDecimal } from '../format.js';

/*
 * The days of the calendar of the dates (stage 10, part 77 — the owner, 2026-12-08, of China from
 * Almaty: «Почему здесь все отмечается что есть. А по результатам нету… Как сделано в
 * tourvisor??», then «Хорошо делай все»): a day is lit by the cheapest tour found for the
 * conditions of the form, as Tourvisor's calendar shows the lowest price under each number; the
 * seats of the flight (part 75) only tell green from yellow, and the red of no seats. Pure
 * functions; departure-dates.tsx draws the days, the form asks the months.
 *
 * Part 79 (the owner, 2026-12-09, of China from Almaty: every day of December grey, the search of
 * 9–31.12 found a tour of 23.12): a day is grey only when every supplier of its month answered and
 * checked it — else «цена не проверена», dashed; and the days the last search found a tour on are
 * lit by it (searchedDaysOf), when the calendar asks what that search asked.
 */

/**
 * The kinds of a day, in the order of the legend: `priced` — a tour found (green); `few` — found,
 * few seats (yellow); `empty` — departures, no tour for the conditions (grey); `none` — no seats
 * and no tour (red); `unchecked` — departures, no price, and a supplier did not check it (part 79,
 * dashed); `pending` — departures, the prices of the month not known yet or not got.
 */
export const DEPARTURE_DAY_KINDS = [
  'priced',
  'few',
  'empty',
  'none',
  'unchecked',
  'pending',
] as const;
export type DepartureDayKind = (typeof DEPARTURE_DAY_KINDS)[number];

/** A day of the calendar with departures or a tour. */
export interface DepartureDay {
  kind: DepartureDayKind;
  /** The seats of its flight, when the days of departure tell them (part 75). */
  seats?: DepartureSeats;
  /** Its cheapest tour. */
  price?: PanelDeparturePrice;
}

/**
 * The prices of a month now: `loading` — not answered yet; `failed` — not got. Part 79: `partial` —
 * a supplier of the month did not answer (its days are not checked); `unchecked` — the days the
 * server did not check.
 */
export interface MonthPrices {
  state: 'loading' | 'shown' | 'failed';
  days: readonly PanelDeparturePrice[];
  partial?: boolean;
  unchecked?: readonly string[];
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
 * The days of the calendar: each day with departures (`seats`, part 75) or a tour (`months`, the
 * prices asked; `searched` — the days of the last search, part 79), of its kind. A tour found lights
 * its day whatever the seats said — it was found with seats on its flights (`FREIGHT`); of the
 * calendar and the search, the cheaper. A day with departures and no tour is grey once the prices
 * of its month are in and checked, not checked when a supplier of the month did not answer or did
 * not check it, red when its flight has no seats, pending until then.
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
    if (price !== undefined) {
      days.set(date, { kind: kind === 'few' ? 'few' : 'priced', seats: kind, price });
    } else if (kind === 'none') {
      days.set(date, { kind: 'none', seats: kind });
    } else {
      const month = months.get(monthOf(date));
      const checked = month?.partial !== true && month?.unchecked?.includes(date) !== true;
      days.set(date, {
        kind: month?.state !== 'shown' ? 'pending' : checked ? 'empty' : 'unchecked',
        seats: kind,
      });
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
 * Part 79: a supplier did not answer — `partial`; the days the server did not check — `unchecked`.
 */
export function monthPricesOf(query: MonthPricesQuery): MonthPrices {
  const { data } = query;
  if (data === undefined || query.isPlaceholderData) {
    return { state: query.isError ? 'failed' : 'loading', days: [] };
  }
  const silent = data.suppliers.length > 0 && !data.suppliers.some((one) => one.ok);
  const partial = !silent && data.suppliers.some((one) => !one.ok);
  const unchecked = data.unchecked ?? [];
  return {
    state: silent ? 'failed' : 'shown',
    days: data.days,
    ...(partial ? { partial: true } : {}),
    ...(unchecked.length > 0 ? { unchecked } : {}),
  };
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

/** What a supplier read of a month (part 79): its counts, or none when it did not answer them. */
export interface PriceCountsLine {
  month: string;
  name: string;
  ok: boolean;
  counts?: PanelDeparturePriceCounts;
}

/**
 * What each supplier read of each month answered (part 79), in the order of the months asked: the
 * administrator sees why a day is grey without the server's log.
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
                  ...(one.counts === undefined ? {} : { counts: one.counts }),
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
 * подсвечен»): the cheapest offer of each day (cheaperPrice), in order, with what it asked; none
 * when it asked what the calendar does not — resorts, hotels, a meal or «BB и лучше», stars, a
 * budget: its days are not those of the calendar's conditions. The suppliers ticked do not matter:
 * a tour found of some of them is a tour of the day.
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

#### Правка `apps/admin/src/theme.ts`

Было:

```ts
    pending: {
      free: {
        background: 'transparent',
        color: 'var(--mantine-color-gray-7)',
        border: '1px dashed var(--mantine-color-gray-5)',
      },
```

Стало:

```ts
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
```

#### Правка `apps/admin/src/i18n/ru.ts`

Было:

```ts
        none: 'мест нет',
        pending: 'вылеты есть, цена ещё не известна',
      },
```

Стало:

```ts
        none: 'мест нет',
        unchecked: 'вылеты есть, цена не проверена',
        pending: 'вылеты есть, цена ещё не известна',
      },
```

#### Правка `apps/admin/src/i18n/ru.ts`

Было:

```ts
      departurePricesFailed: '· цены не получены',
```

Стало:

```ts
      departurePricesFailed: '· цены не получены',
      // What each supplier read of a month, to an administrator (stage 10, part 79).
      departureCountsTitle: 'Цены дней у поставщиков:',
      departureCounts:
        '{{month}}, {{name}}: строк {{rows}}, не продаются {{dropped}}, доборов {{topUps}}, найдено добором {{toppedUp}}, не проверено {{unchecked}}',
      departureCountsSilent: '{{month}}, {{name}}: не ответил',
```

#### Правка `apps/admin/src/search/use-search.ts`

Было:

```ts
/** Every offer of a search with its hotel (stage 10, part 45); a search never changes. */
export function useSearchPanel(searchId: string) {
  return useQuery({
    queryKey: ['search', 'panel', searchId],
    queryFn: ({ signal }) => getSearchPanel(searchId, signal),
    staleTime: Infinity,
  });
}
```

Стало:

```ts
/**
 * Every offer of a search with its hotel (stage 10, part 45); a search never changes. `enabled` —
 * the page reads the days of a search done for the calendar (stage 10, part 79): the same query as
 * the list's, one request.
 */
export function useSearchPanel(searchId: string, enabled = true) {
  return useQuery({
    queryKey: ['search', 'panel', searchId],
    queryFn: ({ signal }) => getSearchPanel(searchId, signal),
    staleTime: Infinity,
    enabled,
  });
}
```

#### Правка `apps/admin/src/search/search-form.tsx`

Было:

```ts
import { errorMessage } from '../api/error-message.js';
import { SEARCH_LOOK } from '../theme.js';
import { DepartureDateInput, DepartureDatesNote } from './departure-dates.js';
import {
  OPENED_MONTHS_MAX,
  calendarDaysOf,
  dayKindsOf,
  monthPricesOf,
  monthsToAsk,
  pricesNoteOf,
} from './departure-days.js';
```

Стало:

```ts
import { errorMessage } from '../api/error-message.js';
import { useCurrentManager } from '../auth/session.js';
import { SEARCH_LOOK } from '../theme.js';
import { DepartureDateInput, DepartureDatesNote } from './departure-dates.js';
import {
  OPENED_MONTHS_MAX,
  calendarDaysOf,
  dayKindsOf,
  monthPricesOf,
  monthsToAsk,
  priceCountsOf,
  pricesNoteOf,
  type SearchedDays,
  searchedPricesFor,
} from './departure-days.js';
```

#### Правка `apps/admin/src/search/search-form.tsx`

Было:

```ts
 * the same. The values are the page's (`values`, `onChange`): «ослабить условия» of an empty
 * answer changes them.
 */
export function SearchForm({
  pending,
  serverErrors,
  onSearch,
  values,
  onChange,
}: {
  pending: boolean;
  serverErrors: SearchFormErrors;
  onSearch: (body: SearchPanelRequestInput) => void;
  values: SearchFormValues;
  onChange: (change: Partial<SearchFormValues>) => void;
}) {
  const { t } = useTranslation();
```

Стало:

```ts
 * the same. The values are the page's (`values`, `onChange`): «ослабить условия» of an empty
 * answer changes them. `searched` (stage 10, part 79): the days of the last search done, for the
 * calendar of the dates.
 */
export function SearchForm({
  pending,
  serverErrors,
  onSearch,
  values,
  onChange,
  searched,
}: {
  pending: boolean;
  serverErrors: SearchFormErrors;
  onSearch: (body: SearchPanelRequestInput) => void;
  values: SearchFormValues;
  onChange: (change: Partial<SearchFormValues>) => void;
  searched?: SearchedDays | undefined;
}) {
  const { t } = useTranslation();
  const admin = useCurrentManager().data?.role === 'admin';
```

#### Правка `apps/admin/src/search/search-form.tsx`

Было:

```ts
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
```

Стало:

```ts
  const ask = departureAskOf(values);
  const priceQueries = useDeparturePrices(values.departure, values.country, ask, months);
  // The days the last search found a tour on (stage 10, part 79), while the calendar asks what it
  // asked: «поиск нашёл тур на день D → день D подсвечен».
  const departureDays = calendarDaysOf(
    departureDates.data?.days ?? [],
    new Map(months.map((month, at) => [month, monthPricesOf(priceQueries[at]!)] as const)),
    searchedPricesFor(searched, {
      departure: values.departure,
      country: values.country,
      adults: ask.adults,
      ages: ask.ages,
      nightsFrom: ask.nightsFrom,
      nightsTo: ask.nightsTo,
    }),
  );
  // What each supplier read of the months asked: to an administrator only (stage 10, part 79).
  const priceCounts = admin ? priceCountsOf(priceQueries) : [];
```

#### Правка `apps/admin/src/search/search-form.tsx`

Было:

```ts
                    prices={pricesNoteOf(priceQueries)}
                    kinds={dayKindsOf(departureDays, months)}
                  />
```

Стало:

```ts
                    prices={pricesNoteOf(priceQueries)}
                    kinds={dayKindsOf(departureDays, months)}
                  />
                  {priceCounts.length > 0 && (
                    <Text size="xs" c="dimmed" mt={2} data-price-counts>
                      {[
                        t('search.form.departureCountsTitle'),
                        priceCounts
                          .map((line) => {
                            const month = `${line.month.slice(5)}.${line.month.slice(0, 4)}`;
                            return line.counts === undefined
                              ? t('search.form.departureCountsSilent', { month, name: line.name })
                              : t('search.form.departureCounts', {
                                  month,
                                  name: line.name,
                                  ...line.counts,
                                });
                          })
                          .join('; '),
                      ].join(' ')}
                    </Text>
                  )}
```

#### Правка `apps/admin/src/pages/search-page.tsx`

Было:

```ts
import { NO_FILTERS, type PanelFilters } from '../search/panel-model.js';
import { SearchForm } from '../search/search-form.js';
```

Стало:

```ts
import { searchedDaysOf } from '../search/departure-days.js';
import { NO_FILTERS, type PanelFilters } from '../search/panel-model.js';
import { SearchForm } from '../search/search-form.js';
```

#### Правка `apps/admin/src/pages/search-page.tsx`

Было:

```ts
import { useSearchOptions, useSearchProgress, useSearchTours } from '../search/use-search.js';
```

Стало:

```ts
import {
  useSearchOptions,
  useSearchPanel,
  useSearchProgress,
  useSearchTours,
} from '../search/use-search.js';
```

#### Правка `apps/admin/src/pages/search-page.tsx`

Было:

```ts
  // The later pages, once found, stand for the search; until then — its own answer.
  const response = deeper.data?.kind === 'results' && !search.isPending ? deeper.data : search.data;
```

Стало:

```ts
  // The later pages, once found, stand for the search; until then — its own answer.
  const response = deeper.data?.kind === 'results' && !search.isPending ? deeper.data : search.data;
  // The days of the search done light the calendar of the dates (stage 10, part 79): its offers
  // are those of the list — the same query, no second request; not while a search runs.
  const doneId = !search.isPending && response?.kind === 'results' ? response.searchId : undefined;
  const done = useSearchPanel(doneId ?? '', doneId !== undefined);
  const searched =
    asked === undefined || doneId === undefined || done.data === undefined
      ? undefined
      : searchedDaysOf(asked, done.data.offers);
```

#### Правка `apps/admin/src/pages/search-page.tsx`

Было:

```ts
          values={values}
          onChange={changeValues}
        />
```

Стало:

```ts
          values={values}
          onChange={changeValues}
          searched={searched}
        />
```

#### Правка `apps/admin/e2e/search-mock.ts`

Было:

```ts
/**
 * The prices of the days of a month (stage 10, part 77) over the days of departureDates: a tour on
 * the days with seats and with few, on every other day whose seats are not told, and on a day of
 * each week without a day of departure — in som; none on a day without seats; the other days with
 * departures without a tour (grey).
 */
function departurePrices(month: string | null) {
```

Стало:

```ts
/**
 * The prices of the days of a month (stage 10, part 77) over the days of departureDates: a tour on
 * the days with seats and with few, on every other day whose seats are not told, and on a day of
 * each week without a day of departure — in som; none on a day without seats; the other days with
 * departures without a tour (grey), every other of them not checked (part 79: dashed); what Kompas
 * read, as an administrator sees it.
 */
function departurePrices(month: string | null) {
```

#### Правка `apps/admin/e2e/search-mock.ts`

Было:

```ts
  }[] = [];
  for (let offset = 1; offset <= 70; offset += 1) {
    const date = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + offset),
    )
      .toISOString()
      .slice(0, 10);
    if (date.slice(0, 7) !== month) continue;
    const kind = offset % 7;
```

Стало:

```ts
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
```

#### Правка `apps/admin/e2e/search-mock.ts`

Было:

```ts
  return {
    month,
    days,
    suppliers: [
      { supplier: 'kompas', name: 'Kompas', ok: true },
      { supplier: 'crystalbay', name: 'Crystal Bay', ok: true },
    ],
  };
}
```

Стало:

```ts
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

Проверка задачи:

```bash
pnpm --filter @amin/admin typecheck
pnpm exec vitest run apps/admin/src/search apps/admin/src/pages/search-page.spec.tsx
```

- [ ] **Step 4: Коммит**

```bash
git add apps/admin
git commit -m "feat(admin): the calendar shows a day not checked dashed, lights the days of the last search of its conditions, and tells an administrator what the suppliers read"
```

### Task 4: Телефон — окно календаря не шире экрана у обоих полей

**Files:**
- Modify: `apps/admin/src/search/departure-dates.tsx`, `apps/admin/src/search/search-form.tsx`
- Tests: `apps/admin/e2e/shots.ts` (замер окна календаря, поле «с», ширина 360), `apps/admin/e2e/sign-in.e2e.ts` (оба поля на 390 и 360 в настоящем Chrome, `e2e-smoke.sh`)

jsdom не раскладывает страницу — проверка только в настоящем браузере: `shots.ts` с моком (до кода — `drop` больше 0 на 360, после — 0 везде) и e2e-сценарий администратора на собранном сервере (`e2e-smoke.sh`, задача 5).

- [ ] **Step 1: Проверки в браузере**

#### Правка `apps/admin/e2e/shots.ts`

Было:

```ts
 * saves `<SHOTS_DIR>/<stage>/<name>-<width>.png` and prints per page two numbers: how far the page
 * goes past the window to the side (must be 0) and how many elements on screen scroll vertically
 * (must be 1, or what the plan names).
 */
```

Стало:

```ts
 * saves `<SHOTS_DIR>/<stage>/<name>-<width>.png` and prints per page two numbers: how far the page
 * goes past the window to the side (must be 0) and how many elements on screen scroll vertically
 * (must be 1, or what the plan names); and `drop` — how far an open calendar of the dates goes past
 * the window to either side (stage 10, part 79: must be 0).
 */
```

#### Правка `apps/admin/e2e/shots.ts`

Было:

```ts
    {
      name: 'search-calendar',
      path: '/search',
      steps: [...filled, { wait: 800 }, { label: 'Вылет по' }, { wait: 600 }],
    },
```

Стало:

```ts
    {
      name: 'search-calendar',
      path: '/search',
      steps: [...filled, { wait: 800 }, { label: 'Вылет по' }, { wait: 600 }],
    },
    // The calendar of the first field too (stage 10, part 79: on a phone each keeps to the screen).
    {
      name: 'search-calendar-from',
      path: '/search',
      steps: [...filled, { wait: 800 }, { label: 'Вылет с' }, { wait: 600 }],
    },
```

#### Правка `apps/admin/e2e/shots.ts`

Было:

```ts
const SIZES: Record<number, number> = { 1000: 700, 1280: 800, 1440: 900, 390: 844, 768: 1024 };
```

Стало:

```ts
const SIZES: Record<number, number> = {
  1000: 700,
  1280: 800,
  1440: 900,
  390: 844,
  360: 780,
  768: 1024,
};
```

#### Правка `apps/admin/e2e/shots.ts`

Было:

```ts
      scrollers.push(`${element.tagName.toLowerCase()}[${label}]`);
    }
    return { overflowX, scrollers };
  });
}
```

Стало:

```ts
      scrollers.push(`${element.tagName.toLowerCase()}[${label}]`);
    }
    // An open calendar of the dates past the window to either side, px (stage 10, part 79).
    let drop = 0;
    for (const dropdown of Array.from(document.querySelectorAll('[data-dates-dropdown]'))) {
      const box = dropdown.getBoundingClientRect();
      if (box.width === 0) continue;
      drop = Math.max(drop, Math.ceil(box.right - window.innerWidth), Math.ceil(-box.left));
    }
    return { overflowX, scrollers, drop };
  });
}
```

#### Правка `apps/admin/e2e/shots.ts`

Было:

```ts
      const { overflowX, scrollers } = await measure(page);
      await page.screenshot({ path: join(outDir, `${route.name}-${width}.png`) });
      rows.push(
        `${String(width).padEnd(5)} ${route.name.padEnd(22)} x=${overflowX} y=${scrollers.length} ${scrollers.join(' ')}${note}`,
      );
```

Стало:

```ts
      const { overflowX, scrollers, drop } = await measure(page);
      await page.screenshot({ path: join(outDir, `${route.name}-${width}.png`) });
      rows.push(
        `${String(width).padEnd(5)} ${route.name.padEnd(22)} x=${overflowX} y=${scrollers.length} drop=${drop} ${scrollers.join(' ')}${note}`,
      );
```

#### Правка `apps/admin/e2e/sign-in.e2e.ts`

Было:

```ts
test('an administrator opens the sections of stage 4: the leads, the AI and its failures', async ({
  page,
}) => {
```

Стало:

```ts
test('an administrator opens the sections of stage 4: the leads, the AI and its failures; the calendar of the dates fits a phone', async ({
  page,
}) => {
```

#### Правка `apps/admin/e2e/sign-in.e2e.ts`

Было:

```ts
  await page.getByRole('link', { name: 'Ошибки' }).click();
  await page.getByRole('tab', { name: 'AI' }).click();
  await expect(page.getByText('Сбоев AI нет.')).toBeVisible();
  expect(consoleErrors.filter((text) => !text.includes('status of 401'))).toEqual([]);
});
```

Стало:

```ts
  await page.getByRole('link', { name: 'Ошибки' }).click();
  await page.getByRole('tab', { name: 'AI' }).click();
  await expect(page.getByText('Сбоев AI нет.')).toBeVisible();

  // The calendar of the dates of «Поиск туров» on a phone (stage 10, part 79 — the owner's photo of
  // 2026-12-09: on 390 the window of «по» wider than the screen, the page moved aside): the window
  // of either field within the screen, the page no wider than it.
  for (const width of [390, 360]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto('/search');
    for (const field of ['Вылет с', 'Вылет по']) {
      await page.getByRole('textbox', { name: field }).click();
      const dropdown = page.locator('[data-dates-dropdown]');
      await expect(dropdown).toBeVisible();
      await expect
        .poll(
          () =>
            page.evaluate(() => {
              const box = document.querySelector('[data-dates-dropdown]')?.getBoundingClientRect();
              return (
                box !== undefined &&
                document.documentElement.scrollWidth <= window.innerWidth &&
                box.left >= 0 &&
                box.right <= window.innerWidth
              );
            }),
          { message: `${width} px, ${field}` },
        )
        .toBe(true);
      await page.keyboard.press('Escape');
      await expect(dropdown).toBeHidden();
    }
  }
  expect(consoleErrors.filter((text) => !text.includes('status of 401'))).toEqual([]);
});
```

- [ ] **Step 2: До кода окно второго поля выходит за экран**

```bash
SHOTS_DIR=/tmp/claude-0/s/524875595464/scratchpad/shots node apps/admin/e2e/shots.ts 78-before search-calendar --mock --widths=390,360
```

Ожидается: на 360 `x=8 drop=8` у обоих полей (окно 363 px). Настоящий вывод — в «Выводах применения».

- [ ] **Step 3: Код**

#### Правка `apps/admin/src/search/departure-dates.tsx`

Было:

```ts
import { DateInput, DatesProvider, type DatesProviderSettings } from '@mantine/dates';
import { IconCalendar } from '@tabler/icons-react';
```

Стало:

```ts
import { DateInput, DatesProvider, type DatesProviderSettings } from '@mantine/dates';
import { useMediaQuery } from '@mantine/hooks';
import { IconCalendar } from '@tabler/icons-react';
```

#### Правка `apps/admin/src/search/departure-dates.tsx`

Было:

```ts
/**
 * A day of the calendar, px: the number and the price under it (Mantine's `sm` is 36); a week of
 * them is 322 px, within a phone of 390.
 */
export const DEPARTURE_DAY_SIZE = 46;
```

Стало:

```ts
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
```

#### Правка `apps/admin/src/search/departure-dates.tsx`

Было:

```ts
  onMonth,
}: {
```

Стало:

```ts
  onMonth,
  align = 'start',
}: {
```

#### Правка `apps/admin/src/search/departure-dates.tsx`

Было:

```ts
  onMonth: (month: string) => void;
}) {
  const { t } = useTranslation();
```

Стало:

```ts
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
```

#### Правка `apps/admin/src/search/departure-dates.tsx`

Было:

```ts
        styles={{ day: { width: DEPARTURE_DAY_SIZE, height: DEPARTURE_DAY_SIZE } }}
```

Стало:

```ts
        styles={{ day: { width: daySize, height: daySize } }}
        popoverProps={{
          position: align === 'end' ? 'bottom-end' : 'bottom-start',
          ...(narrow ? { styles: { dropdown: { paddingInline: DEPARTURE_NARROW_PADDING } } } : {}),
        }}
```

#### Правка `apps/admin/src/search/search-form.tsx`

Было:

```ts
                    <DepartureDateInput
                      label={t('search.form.checkInTo')}
                      value={values.checkInTo}
                      onChange={(checkInTo) => set({ checkInTo })}
                      error={errorOf('checkIn') !== undefined}
                      days={departureDays}
                      names={supplierNames}
                      onMonth={onMonth}
```

Стало:

```ts
                    <DepartureDateInput
                      label={t('search.form.checkInTo')}
                      value={values.checkInTo}
                      onChange={(checkInTo) => set({ checkInTo })}
                      error={errorOf('checkIn') !== undefined}
                      days={departureDays}
                      names={supplierNames}
                      onMonth={onMonth}
                      align="end"
```

Проверка задачи:

```bash
pnpm --filter @amin/admin typecheck
pnpm exec vitest run apps/admin/src/search apps/admin/src/pages/search-page.spec.tsx
SHOTS_DIR=docs/superpowers/plans/2026-11-17-stage-10 node apps/admin/e2e/shots.ts 79-shots search-calendar --mock --widths=390,360
```

- [ ] **Step 4: Коммит**

```bash
git add apps/admin
git commit -m "fix(admin): the calendar of the dates keeps to a phone's screen — narrower days, the window of «по» from its right edge; checked in Chrome"
```

### Task 5: Документы, проверки, снимки

**Files:**
- Modify: `docs/superpowers/plans/2026-11-17-stage-10/README.md` («Части», «Итоги частей», «Переносы»)
- Create: `docs/superpowers/plans/2026-11-17-stage-10/79-shots/*.png`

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
| 79 | `79-calendar-agrees-with-search.md` | Владелец 2026-12-09 после выкладки части 77, снимки с телефона: Китай из Алматы, декабрь — все дни 9–31 серые, а поиск 9–31.12 нашёл тур Kompas «4 города Китая» на 23.12 (2 483,72 USD); на телефоне (390) окно календаря у поля «по» шире экрана. Причина по коду: при `PARTITION_PRICE=128` у даты одна строка — самая дешёвая всех отелей, без мест в отеле (`FILTER=1` её не убирает), календарь её отбрасывал (`isSellable`), а поиск страницы (группировка 32) находил отель дороже. Сервер: добор — дни с непродаваемой строкой спрашиваются как поиск страницы (группировка 32, первая страница), не больше `DEPARTURE_PRICES_TOP_UPS` = 6 запросов на месяц на поставщика, диапазонами (`topUpRanges`; до 6 таких дней — по одному, окончательно); день диапазона без цены — `unchecked`; в ответе `counts` поставщика (строк, не продаются, доборов, найдено добором, не проверено) и `unchecked`, в журнале — `grouping`/`dropped` у запроса и `the prices of the days of departure read`. Админка: вид «вылеты есть, цена не проверена» (пунктир; и когда поставщик месяца не ответил) — серый только у проверенного дня; результаты завершённого поиска без фильтров (курорты, отели, питание, звёзды, бюджет) дополняют календарь, пока он спрашивает те же город, страну, состав и ночи (цена дня — более дешёвая); счётчики — строкой под легендой только администратору; на узком экране ячейка 40 px и поля окна 8 px (окно 305 px), у поля «по» окно по правому краю; проверка в Chrome — `shots.ts` (`drop`) и e2e на 390/360. Миграций нет | `claude/determined-mendel-z48lat` |

## Итоги частей
```

#### Правка `docs/superpowers/plans/2026-11-17-stage-10/README.md`

Было:

```
- Проверено: см. «Выводы применения» плана; снимки — `77-shots/`.

## Переносы
```

Стало:

```
- Проверено: см. «Выводы применения» плана; снимки — `77-shots/`.

### Часть 79 — календарь согласен с поиском: добор непродаваемых дней, результаты поиска, телефон

- Ветка `claude/determined-mendel-z48lat`, равна `main` `c2c8235` перед началом; план `79-calendar-agrees-with-search.md` применён один раз, коммит на задачу. Миграций нет.
- Владелец 2026-12-09 (снимки с телефона после выкладки части 77): Китай из Алматы, декабрь — все дни 9–31 серые, поиск 9–31.12 нашёл Kompas «4 города Китая» на 23.12, 2 483,72 USD; на 390 окно календаря поля «по» шире экрана.
- Причина (по коду, без журнала): по датам (`PARTITION_PRICE=128`) у дня одна самая дешёвая строка всех отелей; без мест в отеле она приходит и при `FILTER=1` и отбрасывалась `isSellable` — день серый, хотя отель дороже продаётся. Запрос страницы и календаря сравнён по параметрам (таблица в плане): отличаются группировка (32/128), окна (2 окна 09–20 и 21–31 против месяца) и фильтры формы; других путей у страницы нет.
- Сервер (`search/departure-prices.ts`): `readDays` (строки, не продаются, дни `unsold`), `topUpRanges`, `toppedUp` — добор группировкой 32 не больше `DEPARTURE_PRICES_TOP_UPS` = 6 на месяц на поставщика, в том же пределе и кэше; `counts` поставщика и `unchecked` в ответе (`PanelDeparturePricesSupplierSchema`, `PanelDeparturePriceCountsSchema`); журнал — `grouping`, `dropped`, `the prices of the days of departure read`.
- Админка: `unchecked` в `departure-days.ts` (пунктир; «вылеты есть, цена не проверена»), `searchedDaysOf`/`searchedPricesFor`/`cheaperPrice` — дни завершённого поиска без фильтров в календаре тех же условий; `priceCountsOf` — строка счётчиков администратору; `DepartureDateInput` — `align`, узкий экран (`DEPARTURE_NARROW`, 40 px, поля 8 px); `shots.ts` — `drop` и `search-calendar-from`; e2e — оба поля на 390 и 360.
- Проверено: см. «Выводы применения» плана; снимки — `79-shots/`.

## Переносы
```

#### Правка `docs/superpowers/plans/2026-11-17-stage-10/README.md`

Было:

```
| Часть 77 | `byDate` отдаёт одну строку на дату: если самая дешёвая строка дня не продаётся (места в отеле «нет», рейс без мест при `FREIGHT=1`), день без цены, хотя поиск может найти тур дороже — серый день при непустом поиске | Проверить на живых данных; если встречается — второй запрос с группировкой 160 на такие дни |
```

Стало:

```
| Часть 77 | `byDate` отдаёт одну строку на дату: если самая дешёвая строка дня не продаётся (места в отеле «нет», рейс без мест при `FREIGHT=1`), день без цены, хотя поиск может найти тур дороже — серый день при непустом поиске | Встретилось (владелец 2026-12-09, Китай из Алматы, декабрь): исправлено в части 79 — добор группировкой 32 |
```

#### Правка `docs/superpowers/plans/2026-11-17-stage-10/README.md`

Было:

```
| Часть 77 | Кэш цен календаря — 5 минут (`search.cacheMinutes`), у дат вылета — 60; отдельная настройка срока (15–30 минут) уменьшила бы запросы поставщикам при повторных открытиях страницы | На решение владельца |
```

Стало:

```
| Часть 77 | Кэш цен календаря — 5 минут (`search.cacheMinutes`), у дат вылета — 60; отдельная настройка срока (15–30 минут) уменьшила бы запросы поставщикам при повторных открытиях страницы | На решение владельца |
| Часть 79 | После выкладки, живой Kompas, «Поиск туров», Алматы → Китай, декабрь 2026, 2 взрослых, 7–10 ночей: день 23.12 — с ценой (≈ 2 484 $, «4 города Китая») или хотя бы «цена не проверена», не серый; после поиска 9–31.12 — с ценой обязательно. Строка счётчиков под легендой (администратор): сколько у Kompas строк по датам, сколько не продаются, доборов, найдено добором, не проверено — записать числа; по журналу `the prices of the days of departure read` / `…asked` (`grouping: hotel`) — время ответа доборов (мс) и не отказывает ли Kompas диапазону в 4 дня с группировкой 32 | Координатор после выкладки |
| Часть 79 | Если у Kompas почти все строки дат не продаются (как Китай из Алматы в декабре), 6 доборов диапазонами по ~4 дня оставляют дни без цены «не проверенными» (пунктир): цена есть только у дней, где самая дешёвая строка отеля диапазона продаётся. Больше доборов — больше запросов (сейчас в худшем случае 7 на месяц на поставщика, с 101 — до 9 + половины доборов) | По числам счётчиков после выкладки: поднять `DEPARTURE_PRICES_TOP_UPS` или спрашивать группировку 160 (отель и дата) диапазоном |
| Часть 79 | Гипотеза 2 (группировка 128 вообще не отдаёт строку даты) кодом не проверить: день без строки по датам не доберётся, если в его диапазоне нет других непродаваемых дней; закрывается дополнением из результатов поиска страницы | Проверить по счётчикам (`rows` против дней с вылетами) после выкладки |
| Часть 79 | Пункт c задания (свой путь поиска, которого нет у календаря) не нужен: у страницы нет путей, кроме группировки 32 и окон, — туры чартера, отели турфирмы, повторы и календарь ночи только у бота | Не мешает |
| Часть 79 | Результаты поиска дополняют календарь, только пока открыта страница с этим поиском (не хранятся); галочки поставщиков на дополнение не влияют | Не мешает |
| Часть 79 | Узкая ячейка календаря (40 px) — по `useMediaQuery('(max-width: 419px)')`: первый кадр на телефоне рисуется 46 px, затем 40 (окно ещё закрыто — не видно) | Не мешает |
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
SHOTS_DIR=docs/superpowers/plans/2026-11-17-stage-10 node apps/admin/e2e/shots.ts 79-shots search-calendar --mock --widths=390,360
SHOTS_DIR=docs/superpowers/plans/2026-11-17-stage-10 node apps/admin/e2e/shots.ts 79-shots --routes=<файл вне репозитория: маршрут search-legend — город, страна, прокрутка к [data-departure-note]> --mock --widths=390
```

Выводы — в «Выводах применения».

- [ ] **Step 3: Коммит**

```bash
git add docs
git commit -m "docs: stage 10, part 79 — the calendar agrees with the search: the days not sold asked by the hotels, the days of the search, a phone"
```

## Переносы

| Что | Куда |
| --- | --- |
| Живая проверка: Алматы → Китай, декабрь — 23.12 с ценой; числа счётчиков Kompas; телефон | Координатор после выкладки |
| Больше доборов или группировка 160 диапазоном, если у Kompas много «не проверено» | По числам счётчиков |
| Гипотеза 2 (128 без строки даты) | Проверить по счётчикам |
| Пункт c — не нужен | — |

## Выводы применения

- Номер части: перед началом (`git ls-tree origin/main …/2026-11-17-stage-10`, `origin/main` `c2c8235`) последний — 77, 78 свободен. В конце `origin/main` = `7a0b7e5`: 78 занят (`78-booking-reading-by-survey.md`, параллельная сессия) — часть перенумерована в 79 (план, снимки, README, комментарии кода «part 78» → «part 79»; коммит `75e2b3a`), `origin/main` влит (`043129b`, конфликт только в README — строки обеих частей оставлены). 79 свободен.
- Задача 1 применена один раз: `STEP=1` — `Test Files  2 failed (2)`, `Tests  12 failed | 35 passed (47)` (`TypeError: readDays is not a function`, `topUpRanges is not a function`; `expected undefined to deeply equal [ '2027-01-12' ]` — нет `unchecked`; схема контрактов отбрасывала `counts`/`unchecked`). `STEP=3` → `search-panel.spec.ts`, `departure-prices.spec.ts`, `departure-dates.spec.ts` — `Test Files  3 passed (3)`, `Tests  61 passed (61)`; типы `contracts` и `api` — без ошибок; `departure-prices.int-spec.ts` на временном PostgreSQL 16 — `Tests  9 passed (9)`. Prettier перенёс строки в `departure-prices.ts` (`readDays(await this.#offers(…), …)` в одну строку) и пяти тестах — внесено в блоки плана. «План = дерево»: 5 файлов, 0 расхождений. Коммит `2152f3d`.
- Задача 2 применена один раз: тест прошёл сразу — `Tests  1 passed (1)`. Временно `DEPARTURE_PRICES_TOP_UPS = 0` — тест упал: `AssertionError: expected [ '2027-01-12', '2027-01-13' ] to deeply equal []` (дни без добора — «не проверены»; без проверки `unchecked` упал бы список дней — день 12-го без цены); правка откачена. Коммит `b476821`.
- Задача 3 применена один раз: `STEP=1` — `Test Files  2 failed (2)`, `Tests  15 failed | 64 passed (79)` (`cheaperPrice`/`priceCountsOf`/`searchedDaysOf is not a function`; страница: `expect(element).toHaveAttribute("data-day", "priced")` — день поиска серый; строки счётчиков нет). Тест «does not light the calendar by a search of stars» проходит и до кода — он сторожевой. `STEP=3` → исправлено при применении (в коде и в плане): `tsc` — `departure-days.ts: Type 'unknown[]' is not assignable to type 'readonly number[]'` (`childrenAges` входа запроса — `(… ?? []).map(Number)`); тест части 77 «asks the days with departures…» ждал серые дни, а Crystal Bay в нём не ответил по ценам — теперь это «цена не проверена» (решение 5): в план добавлены две правки этого теста в шаге 1 (легенда и дни 20, 24). Prettier — переносы в трёх файлах, внесены. `apps/admin/src/search` и `search-page.spec.tsx` — `Test Files  8 passed (8)`, `Tests  131 passed (131)`; `typecheck` — без ошибок. «План = дерево»: 9 файлов, 0 расхождений. Коммит `ac525c2`.
- Задача 4 применена один раз: `STEP=1`, затем снимки до кода (мок, `vite --port 5273`): `390 search-calendar x=0 drop=0`, `390 search-calendar-from x=0 drop=0`, `360 search-calendar x=8 y=1 drop=8`, `360 search-calendar-from x=8 y=1 drop=8` (окно 363 px: поля 12/16 px, 7 ячеек по 47). `STEP=3` → на 390 и 360 у обоих полей `x=0 drop=0`; замер в Chrome: окно 305 px (поля `12px 8px`, ячейка 41 px, кнопка 40), у «по» на 390 левый край 56 px — по правому краю поля; цены под числом до 37 px («103 тыс. с») помещаются. Escape закрывает окно (проверено отдельно скриптом вне репозитория — нужно e2e). Prettier — одна строка, внесена. Тесты админки — `Tests  131 passed (131)`. «План = дерево» задач 3–4 от `b476821`: 12 файлов, 0 расхождений. Коммит `9c2ef76`.
- Задача 5: документы (`STEP=1`), проверки на всей ветке (до перенумерации и слияния `main`):
  - `pnpm test:unit` — `Test Files  444 passed (444)`, `Tests  4624 passed | 1 skipped (4625)`;
  - `pnpm typecheck` — без ошибок; `pnpm lint` — без замечаний; `pnpm format:check` (весь репозиторий) — «All matched files use Prettier code style!»;
  - `pnpm build` — успешно (admin: «check-no-eval: 71 chunks load without new Function()», `search-page` 103,50 kB);
  - интеграционные на PostgreSQL 16 во временной папке (`/tmp/pg78`, порт 55432, `uuidv7()` в `template1`, как в частях 65, 73–77; без `NODE_OPTIONS`/`NODE_EXTRA_CA_CERTS`/`SSL_CERT_FILE`/`NODE_PATH`): `departure-prices.int-spec.ts`, `calendar-agrees-with-search.int-spec.ts`, `departure-dates.int-spec.ts`, `search-api.int-spec.ts` — `Test Files  4 passed (4)`, `Tests  39 passed (39)`;
  - `bash scripts/e2e-smoke.sh` (та же база, собранный сервер): `migrate: "applied":113`, `e2e exit: 0 4 passed` (сценарий администратора с новой проверкой календаря на 390 и 360 у обоих полей), `web exit: 0`, `error lines: 0`;
  - снимки (мок `search-mock.ts`, Алматы → Вьетнам): `79-shots/search-calendar-390.png`, `-360.png` (поле «по»), `search-calendar-from-390.png`, `-360.png` (поле «с») — везде `x=0 y=1 drop=0`; `search-legend-390.png` — легенда и строка счётчиков администратора («Цены дней у поставщиков: 12.2026, Kompas: строк 13, не продаются 2, доборов 2, найдено добором 0, не проверено 0»).
  - По снимку легенды найдена ошибка задачи 3: поставщик, ответивший без `counts`, назывался «не ответил». Тест (`priceCountsOf` — поставщик `ok: true` без счётчиков) падает: `Tests  1 failed | 20 passed (21)`; `priceCountsOf` пропускает его — проходит, `Tests  131 passed (131)`; в коде и в блоках плана задачи 3. Коммит `406ab27`.
  - После перенумерации и слияния `origin/main` (`043129b`): `pnpm test:unit` — `Test Files  444 passed (444)`, `Tests  4625 passed | 1 skipped (4626)`; `pnpm typecheck` — без ошибок; `pnpm format:check` и `pnpm lint` — без замечаний (см. коммит документов).
- **Запросов к поставщику на месяц** (худший случай): 1 по датам + `DEPARTURE_PRICES_TOP_UPS` = 6 доборов = 7 на поставщика (у Kompas и Crystal Bay вместе 14); при 101 на месяц — ещё 2 половины (9); добор с 101 — ещё по 2 (теоретически до 21 на поставщика). Доборы — только когда у дней есть непродаваемая строка; в том же кэше `search.cacheMinutes` и пределе 2 одновременных. В деле владельца (23 дня без продаваемой строки) — 7 запросов на Kompas, 23.12 в диапазоне 21–24.
- Полный `pnpm check` не запускался: интеграционные тесты в этой среде целиком падают на PostgreSQL 16 (часть 65); полный прогон — CI. Живых запросов к поставщикам нет; `playwright install` не запускался (Chrome предустановлен).
- `apply-step.mjs` в среде нет — применение `apply-plan.mjs` (тот же смысл, что в частях 65, 73–77; вне репозитория).

## Исправление итоговой проверки

Итоговая проверка нашла четыре места; всё внесено в код ветки (тест → падает → код → проходит) и в блоки плана выше (`DaysRead.more`, `toppedUp`, `#supplierDays`, `#cached`, `#offers`, `#request`, мок `search-mock.ts`).

1. **Добор одного дня с заполненной первой страницей не должен делать день серым.** SAMO отдаёт 100 строк на страницу, добор читает первую; если на ней сто отелей без мест, продаваемый может быть на второй. `#request` теперь возвращает `{ items, more }` (`more` — `listing.pages.total > listing.pages.current`), `#offers` для половин — `some`, `#cached` ставит `DaysRead.more`, `toppedUp` считает день ответа с `more` непроверенным даже у диапазона из одного дня. Тесты: `toppedUp` с `more: true` → `unchecked: [D]`; `DeparturePrices` с `pages: {1 из 2}` у добора; интеграционный — поддельный SAMO отвечает добору `pager` 1 из 2 без продаваемых строк (ночи 6–6, чтобы не попасть в кэш соседних тестов). До кода: `expected [] to deeply equal [ '2026-12-10' ]`, `expected [] to deeply equal [ '2027-01-23' ]`, интеграционный `expected [ { date: '2027-01-05' … } ] to deeply equal []`/`unchecked` пуст — `Tests  1 failed | 9 passed (10)`; после — `Tests  25 passed (25)` (модульные) и `Tests  10 passed (10)` (интеграционные).
2. **Общий срок доборов.** `DEPARTURE_PRICES_TOP_UP_MS = 20_000`: ответ месяца ждёт доборы не дольше (`Promise.race` с таймером, таймер снимается и не держит процесс); не успевший добор — его дни `unchecked`, его запрос продолжает заполнять кэш (`#read` не бросает). Тест на фейковых таймерах: добор отвечает позже срока → ответ через 20 с, день в `unchecked`; повторный запрос после ответа добора берёт цену из кэша, запросов к поставщику всего 2. До кода — `Error: Test timed out in 5000ms` (ответ месяца ждал добор); после — проходит.
3. **Очередь календаря.** `DEPARTURE_PRICES_QUEUE = 20` ожидающих запросов на поставщика (не считая двух выполняющихся; `ConcurrencyLimit.waiting` уже есть, класс не менялся). Следующий запрос не ставится в очередь: `SupplierError('unavailable')` без обращения к поставщику, `logger.warn` с поставщиком и числом ожидающих; для запроса по датам поставщик `ok: false`, для добора — дни `unchecked`; отказ не кэшируется (ошибка снимает запись кэша). Тест: 2 выполняются, 20 ждут, 23-й запрос → сразу `ok: false`, `searchOffers` вызван 2 раза, `warn` записан; после разбора очереди тот же запрос спрашивается снова. До кода — `Error: Test timed out in 5000ms`; после — проходит.
4. **Снимок «цена не проверена».** В моке `search-mock.ts` декабрьских дней с `unchecked` не было (условие давало их только в январе, `не проверено 0` на легенде) — условие изменено (`kind === 2 && offset % 4 === 1` или `kind === 4` по чётным), в декабре три дня. Пересняты `search-calendar-390/360`, `search-calendar-from-390/360` (везде `x=0 y=1 drop=0`) и `search-legend-390` («не проверено 3», в календаре пунктирные дни).

Проверки: `apps/api/src/search` — `Tests  491 passed (491)`, `apps/admin/src/search` с `search-page.spec.tsx` — `Tests  131 passed (131)` (три прогона подряд — без миганий); `tsc` `contracts`, `api`, `admin` — без ошибок.
