# Этап 10, часть 75 — дни календаря по местам; размещение `… one exb`

> Порядок — `docs/superpowers/PROCESS.md`, «Облегчённый порядок»: простая часть (интерфейс админки, маршрут чтения, разбор размещения для пометки «кровать ребёнка»; цены, заявки, миграции, доступ не меняются) — шаг 1 (автор: план с полным кодом, одно применение, проверки в конце) → решение координатора. Задача Б меняет разбор бота (`childBedOf`), которым пользуется подбор варианта (`chooseVariant`); на записанных выборках выбор не меняется (задача 3, Step 2) — координатор решает, нужна ли итоговая проверка.

**Источник.** Решения владельца 2026-12-08 на три вопроса после части 74 (дословно): «1. оставить. 2. только дни с местами. там где нет мест но есть вылеты красить красным. а где мало мест желтым. 3. найди в интернете что означает». Вопросы были: 1) даты снятого галочкой поставщика всё равно зелёные — оставить или учитывать галочки? 2) дни «мест нет, разрешён овербукинг» тоже зелёные — оставить или красить только дни с местами? 3) размещение `2+2(4-11,99)one exb` бот и таблица читают как «у детей свои места» — верно ли?

**Откуда код.** Текст написан сразу с полным кодом по `main` `3cf95c2` (слита часть 74); код отдельно не собирался. Применён один раз к рабочей ветке `claude/determined-mendel-z48lat` (задана координатором; перед началом перемотана на `main` `3cf95c2`, `git merge --ff-only`, своих коммитов не было). `apply-step.mjs` в среде нет — применено скриптом того же смысла, что в частях 65, 73 и 74 (`apply-plan.mjs <план> <задача> .`, `STEP=<шаг>`; вне репозитория): блок «Файл» записывается целиком, правка «Было/Стало» заменяет ровно одно место «Было» (нет или больше одного — ошибка, ничего не пишется). Коммит на задачу; настоящие выводы — в шагах и в «Выводах применения». До написания текста одна выборка была снята со старого кода — `childBedOf`, `childrenWithoutBed` и выбор `chooseVariant` по всем 794 вариантам записанных ответов (дамп во временной папке) — чтобы после применения сравнить с новым (задача 3, Step 2).

## Что выяснено (код `main` `3cf95c2`, справочник SAMO, записанные ответы)

1. **Статусы `valid` у `SearchTour_CHECKIN`** (`docs/discovery/samo-wiki/summary/searchtour.md`, раздел метода; `06-samo-api-reference.md`, раздел 2): 0 — нет предложений; 1 — есть, статус мест на прямой рейс неизвестен; 2 — места на прямой чартер (для указанного числа пассажиров); 3 — мало мест (но достаточно); 5 — места на регулярных рейсах (GDS); 7 — места закончились, разрешён овербукинг; 4 и 6 — в примере, не объяснены (замечание справочника). Параметры `ADULT` и `CHILD` — необязательные.
2. **«Kompas answers `1` for every one of them».** Записанного ответа `SearchTour_CHECKIN` в `apps/api/test/fixtures` нет (в `fixtures/samo/kompas` — только справочники и цены). Наблюдений два, оба **без `ADULT`/`CHILD`**:
   - 2026-10-08, живая проверка Kompas с сервера (`06-samo-api-reference.md`, раздел 8, ответ на вопрос 20): «В `valid` — только 0 и 1 (ОАЭ, Азербайджан); `place_date` нет» — пробный запрос `supplier-probe` того времени, только `TOWNFROMINC`/`STATEINC`;
   - 2026-11-04, ночной календарь (`plans/2026-10-16-stage-6/05k-destinations.md`, «Измерения»): «у Kompas — только `1` (“есть туры”), места на чартере не отдаются» — вызов `listCheckIns` (`TOWNFROMINC`, `STATEINC`, для блочных — ещё `TOURS`).
   
   С числом пассажиров Kompas не спрашивался ни разу; Crystal Bay — не спрашивался `CHECKIN` вовсе. Отсюда — четвёртый вид дня «места неизвестны» и пункт проверки после выкладки.
3. **Код календаря части 74.** `SamoAdapter.listCheckIns(departureId, countryId, tourIds, options)` → `checkInDates` (всё, что не `0`) — им пользуются ночной `DestinationCalendar.sync` (бот) и `DepartureDates.of` (страница). `DepartureDates` — кэш в памяти ключом «поставщик:город:страна» на `search.departureDatesMinutes`, ожидающий запрос общий, не больше `DEPARTURE_DATES_CONCURRENCY` = 2 вызовов на поставщика, ответ `{ dates, suppliers }`. Админка: `useDepartureDates(город, страна)` (react-query, 30 минут), `DepartureDateInput` с `getDayProps` (зелёный — `SEARCH_LOOK.departureDay`), строка `DepartureDatesNote`.
4. **Размещение `2+2(4-11,99)one exb`.** Поиск в интернете точной записи не дал: словари туроператоров говорят только, что EXB — extra bed, дополнительная кровать (https://tonkosti.ru/Классификация_типов_размещения, https://www.kupibilet.ru/blog/kategorii-nomerov-v-oteliah). В записанных ответах (`apps/api/test/fixtures/samo/variants`, 794 варианта) слов-чисел перед `exb` нет; запись известна по сообщению менеджера (Wyndham Grand Phu Quoc Resort 5*, SUPERIOR ROOM, 2 взрослых и 2 ребёнка). Читается как у Crystal Bay (`2+1(2-5,99) No EXB`, `… 1 EXB` — доп. кровати всего номера в конце): `one exb` — одна доп. кровать на номер, детей на детских местах двое (`2+2`), возрастная группа записана один раз на обоих. Сейчас `childBedOf` видит одну группу `(4-11,99)` с пометкой `one exb` (совпадает с `exb` в `PLACE_WITH_BED`) и отвечает `yes` — «у каждого ребёнка своё место»; `ROOM_EXTRA_BEDS` (`(\d+)\s*exb`) слово `one` не читает.
5. **Где `N+M` больше числа групп в выборках.** Только у Kompas без пометок: `3+2(0-11,99)`, `2+3(0-11,99)`, `2+2(0-11,99)` (5 вариантов) — у них ответ `unknown` и так (ветка пометок мест). Доп. кровати номера (`No EXB`, `1 EXB`) записаны у Crystal Bay всегда с группой на каждого ребёнка. Значит, счёт детей по `N+M` в ветках «доп. кровати номера» не меняет ни одного варианта выборок; ветка пометок мест Kompas (`E-BED`, `NO E-BED`, `ABF`) не трогается — там пометка у каждого места.

## Решения автора

1. **Новый метод адаптера, а не новый смысл `listCheckIns`.** `TravelSupplier.listCheckInSeats?(departureId, countryId, { adults, children }, options)` → `[{ date, seats }]`; `listCheckIns` и `checkInDates` — как были (ночной календарь бота, `tourIds`), оба читают ответ через общий `checkInDays`. В запросе SAMO — `ADULT` и `CHILD` (числа формы).
2. **Цифры → вид дня** (`checkInSeatsOf`): 2, 5 — `seats`; 3 — `few`; 7 — `none`; 0 — дня нет; 1, 4, 6 и любая другая — `unknown`. Виды по порядку лучшего — `DEPARTURE_SEATS = ['seats', 'few', 'unknown', 'none']` (контракт); на день у нескольких поставщиков — лучший (`mergeDepartureDays`).
3. **Ответ маршрута** `{ dates, days: [{ date, seats }], suppliers }`: `dates` оставлен — все дни с вылетами, как в части 74: старая вкладка браузера с прежней админкой проверяет ответ своей схемой (`dates`, `suppliers`; лишнее поле `days` zod отбрасывает) и продолжает красить зелёным все дни с вылетами, пока её не перезагрузят. Запрос: `adults` (1–9, по умолчанию 2), `children` (0–3, по умолчанию 0) — границы `SEARCH_MAX_ADULTS`/`SEARCH_MAX_CHILDREN` формы поиска; без них (старая вкладка) — 2 взрослых.
4. **Кэш** — ключ «поставщик:город:страна:взрослых:детей», срок и всё остальное как в части 74 (200 записей, неудачный не хранится, общий ожидающий запрос, `DEPARTURE_DATES_CONCURRENCY` = 2). Галочки поставщиков не учитываются (решение владельца 1).
5. **Цвета дней — заливка, не только цифры**: `seats` — светло-зелёная (`green-light`), выбранный — сплошной зелёный; `few` — светло-жёлтая (`yellow-2`, цифры `dark-7`), выбранный — `yellow-5`; `none` — светло-красная (`red-light`), выбранный — сплошной красный; `unknown` — светло-синяя (`blue-light`), выбранный — сплошной синий. Выходные Mantine — красные цифры без заливки, поэтому с «мест нет» не путаются. `aria-label` «18 декабря 2026, мало мест», `title` — слова вида, `data-seats`. Все дни выбираются.
6. **Строка под датами:** при ответе с днями — легенда из видов, что есть в ответе (квадратик заливки + слово: «есть места», «мало мест», «есть вылеты, места неизвестны», «мест нет»; группа «Цвета дней календаря»), затем «· не ответил: …»; «загружаются…», «не показывают», «не получены» — как были.
7. **Состав в запросе админки:** взрослые формы (если в поле не число 1–9 — 2) и число детей. Смена состава отправляет новый запрос через 400 мс тишины (`useDebouncedValue` строки «взрослых:детей» — без цикла перерисовок от нового объекта); пока новый состав грузится, остаются цвета прежнего состава того же направления (`placeholderData`), строка — «загружаются…». Смена города или страны — как в части 74, прежняя подсветка не показывается.
8. **`one exb`.** В `childBedOf` и `childrenWithoutBed`: число доп. кроватей номера словом (`one`–`four`, перед `exb` или `extra bed`) читается как цифра; число детей на детских местах в ветках «доп. кровати номера» (`No EXB`, `N EXB`, `sharing`, `N CHD EXB`) — `N+M` в начале размещения, когда оно больше числа групп. Ветка пометок мест Kompas — как была. Тогда `2+2(4-11,99)one exb` для детей 5 и 8 → `unknown` (одна кровать на двоих; бот — «уточнит менеджер», в таблице админки пометки нет), `… two exb` → `yes`, `2+1(4-11,99)one exb` → `yes`; `2+2(2-11,99) No EXB` для детей 5 и 8 — без своего места оба (было — один).

## Global Constraints

1. После задачи — типы (`pnpm --filter @amin/contracts build`, `pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json`, `pnpm --filter @amin/admin typecheck`), eslint и prettier по изменённым файлам, тесты затронутых файлов. В конце (задача 4) — `pnpm test:unit`, `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm build`, интеграционные тесты затронутых файлов и `bash scripts/e2e-smoke.sh` на временном PostgreSQL 16. Полный `pnpm check` в этой среде падает на интеграционных тестах (PostgreSQL 16 вместо 18, часть 65) — не запускается.
2. Не трогаются: поиск и его счётчики, ночной календарь бота (`listCheckIns` отвечает как прежде), цены, миграции. Живых запросов к поставщикам нет — только поддельный SAMO тестов.

Инструменты применения: `T=/tmp/claude-0/s/524875595464/scratchpad/tools`, `P=docs/superpowers/plans/2026-11-17-stage-10/75-seats-colours-one-exb.md`, рабочая папка — корень ветки; `STEP=<шаг> node $T/apply-plan.mjs $P <задача> .`.

---

### Task 1: Сервер — места каждого дня для состава формы

**Files:**
- Modify: `packages/contracts/src/search-panel.ts`, `apps/api/src/suppliers/travel-supplier.ts`, `apps/api/src/suppliers/samo/samo-adapter.ts`, `apps/api/src/search/search-options.controller.ts`
- Rewrite: `apps/api/src/search/departure-dates.ts`
- Tests: `packages/contracts/src/search-panel.spec.ts`, `apps/api/test/samo-check-in-seats.spec.ts` (новый), `apps/api/src/search/departure-dates.spec.ts` (заново), `apps/api/test/departure-dates.int-spec.ts` (заново)

- [ ] **Step 1: Тесты**

#### Правка `packages/contracts/src/search-panel.spec.ts`

Было:

```ts
import {
  PANEL_DEPARTURE_DATES_MAX,
  PanelDepartureDatesQuerySchema,
```

Стало:

```ts
import {
  DEPARTURE_SEATS,
  PANEL_DEPARTURE_DATES_MAX,
  PanelDepartureDatesQuerySchema,
```

#### Правка `packages/contracts/src/search-panel.spec.ts`

Было:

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
```

Стало:

```ts
describe('the days with departures of the calendar of the form (stage 10, parts 74 and 75)', () => {
  it('takes the city and the country, both, and the party — two adults by default', () => {
    expect(
      PanelDepartureDatesQuerySchema.parse({ departure: ' Бишкек', country: 'Вьетнам' }),
    ).toEqual({ departure: 'Бишкек', country: 'Вьетнам', adults: 2, children: 0 });
    expect(
      PanelDepartureDatesQuerySchema.parse({
        departure: 'Бишкек',
        country: 'Вьетнам',
        adults: '3',
        children: '2',
      }),
    ).toEqual({ departure: 'Бишкек', country: 'Вьетнам', adults: 3, children: 2 });
    expect(PanelDepartureDatesQuerySchema.safeParse({ departure: 'Бишкек' }).success).toBe(false);
    expect(PanelDepartureDatesQuerySchema.safeParse({ country: 'Вьетнам' }).success).toBe(false);
  });

  it.each([
    ['no adult', { adults: '0' }],
    ['ten adults', { adults: '10' }],
    ['four children', { children: '4' }],
    ['a fraction', { adults: '1.5' }],
    ['not a number', { children: 'два' }],
  ])('refuses a party of %s, as the search form does', (_name, party) => {
    expect(
      PanelDepartureDatesQuerySchema.safeParse({
        departure: 'Бишкек',
        country: 'Вьетнам',
        ...party,
      }).success,
    ).toBe(false);
  });

  it('reads the seats of each day, every day with departures, and whether each supplier answered', () => {
    const answer = {
      dates: ['2027-01-10', '2027-01-11', '2027-01-12', '2027-01-13'],
      days: [
        { date: '2027-01-10', seats: 'seats' },
        { date: '2027-01-11', seats: 'few' },
        { date: '2027-01-12', seats: 'unknown' },
        { date: '2027-01-13', seats: 'none' },
      ],
      suppliers: [
        { supplier: 'kompas', name: 'Kompas', ok: true },
        { supplier: 'crystalbay', name: 'Crystal Bay', ok: false },
      ],
    };
    expect(PanelDepartureDatesResponseSchema.parse(answer)).toEqual(answer);
    // The best first: the order a day of several suppliers is told by.
    expect(DEPARTURE_SEATS).toEqual(['seats', 'few', 'unknown', 'none']);
    expect(
      PanelDepartureDatesResponseSchema.safeParse({
        ...answer,
        days: [{ date: '2027-01-10', seats: 'overbooking' }],
      }).success,
    ).toBe(false);
    expect(
      PanelDepartureDatesResponseSchema.safeParse({ ...answer, dates: ['10.01.2027'] }).success,
    ).toBe(false);
    expect(
      PanelDepartureDatesResponseSchema.safeParse({
        ...answer,
        days: Array.from({ length: PANEL_DEPARTURE_DATES_MAX + 1 }, () => answer.days[0]),
      }).success,
    ).toBe(false);
  });
});
```

#### Файл `apps/api/test/samo-check-in-seats.spec.ts`

```ts
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { Secret } from '../src/config/secret.js';
import {
  checkInDates,
  checkInDays,
  checkInSeatsOf,
  SamoAdapter,
} from '../src/suppliers/samo/samo-adapter.js';
import { SamoTransport, type SupplierLogger } from '../src/suppliers/samo/samo-transport.js';
import { FakeSamoServer } from './support/fake-samo-server.js';

/*
 * The seats of each day of departure (stage 10, part 75 — the owner, 2026-12-08: «только дни с
 * местами. там где нет мест но есть вылеты красить красным. а где мало мест желтым»): the digits of
 * `valid` of SAMO's `SearchTour_CHECKIN` (the reference: 0 no offers; 1 offers, the seats on the
 * direct flight not known; 2 seats on the direct charter for the party; 3 few; 5 seats on
 * scheduled flights; 7 none left, overbooking allowed; 4 and 6 not explained), asked for the party.
 */

const TOKEN = 'fake-samo-token-check-in-seats';
const silent: SupplierLogger = { debug: () => undefined, warn: () => undefined };

describe('the seats of a day of SearchTour_CHECKIN', () => {
  it.each([
    ['0', null],
    ['1', 'unknown'],
    ['2', 'seats'],
    ['3', 'few'],
    ['4', 'unknown'],
    ['5', 'seats'],
    ['6', 'unknown'],
    ['7', 'none'],
    ['8', 'unknown'],
    ['9', 'unknown'],
  ] as const)('reads %s as %s', (digit, seats) => {
    expect(checkInSeatsOf(digit)).toBe(seats);
  });

  it('reads the days from `start` with their seats, a day without tours left out; the dates as before', () => {
    const answer = { start: '20261230', valid: '1023057' };

    expect(checkInDays(answer)).toEqual([
      { date: '2026-12-30', seats: 'unknown' },
      { date: '2027-01-01', seats: 'seats' },
      { date: '2027-01-02', seats: 'few' },
      { date: '2027-01-04', seats: 'seats' },
      { date: '2027-01-05', seats: 'none' },
    ]);
    expect(checkInDates(answer)).toEqual([
      '2026-12-30',
      '2027-01-01',
      '2027-01-02',
      '2027-01-04',
      '2027-01-05',
    ]);
  });
});

describe('SamoAdapter: the seats of the days of departure for a party', () => {
  let fake: FakeSamoServer;
  let adapter: SamoAdapter;

  beforeAll(async () => {
    fake = await FakeSamoServer.start(TOKEN);
    adapter = new SamoAdapter(
      new SamoTransport({
        supplierCode: 'kompas',
        credentials: { baseUrl: fake.baseUrl, token: new Secret(TOKEN) },
        logger: silent,
      }),
    );
  });

  afterEach(() => {
    fake.reset();
  });

  afterAll(async () => {
    await fake.close();
  });

  it('asks with the adults and the children of the party, and reads the seats of each day', async () => {
    fake.reply('SearchTour_CHECKIN', {
      json: { SearchTour_CHECKIN: { start: '20270110', valid: '02371' } },
    });

    expect(await adapter.listCheckInSeats('912', '6', { adults: 2, children: 1 })).toEqual([
      { date: '2027-01-11', seats: 'seats' },
      { date: '2027-01-12', seats: 'few' },
      { date: '2027-01-13', seats: 'none' },
      { date: '2027-01-14', seats: 'unknown' },
    ]);
    expect(fake.requests.map((request) => request.params)).toEqual([
      expect.objectContaining({
        action: 'SearchTour_CHECKIN',
        TOWNFROMINC: '912',
        STATEINC: '6',
        ADULT: '2',
        CHILD: '1',
      }),
    ]);
  });

  it('answers no day when SAMO finds none', async () => {
    fake.reply('SearchTour_CHECKIN', { samoError: 2, message: 'no data' });

    expect(await adapter.listCheckInSeats('912', '6', { adults: 1, children: 0 })).toEqual([]);
  });

  it('asks the days of the night calendar of the bot as before: no party', async () => {
    fake.reply('SearchTour_CHECKIN', {
      json: { SearchTour_CHECKIN: { start: '20270110', valid: '0107' } },
    });

    expect(await adapter.listCheckIns('912', '6', ['301'])).toEqual(['2027-01-11', '2027-01-13']);
    const [request] = fake.requests;
    expect(request!.params).toMatchObject({ TOWNFROMINC: '912', STATEINC: '6', TOURS: '301' });
    expect(request!.params).not.toHaveProperty('ADULT');
    expect(request!.params).not.toHaveProperty('CHILD');
  });
});
```

#### Файл `apps/api/src/search/departure-dates.spec.ts`

```ts
import { SETTINGS, type SearchQuery } from '@amin/contracts';
import type { PinoLogger } from 'nestjs-pino';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SettingsService } from '../settings/settings.service.js';
import { SupplierError } from '../suppliers/supplier-error.js';
import type { SearchableSupplier, SupplierState } from '../suppliers/suppliers.service.js';
import type { SupplierCheckInDay, TravelSupplier } from '../suppliers/travel-supplier.js';
import {
  DEPARTURE_DATES_CONCURRENCY,
  DepartureDates,
  type DepartureParty,
  mergeDepartureDays,
} from './departure-dates.js';
import type { CatalogMatch, SupplierPlan } from './search-catalog.js';

/*
 * The days with departures for the calendar of the «Поиск туров» form (stage 10, part 74 — the
 * owner, 2026-12-08: «если на эти даты нету вылетов то обычным цветом а если есть то зеленым»):
 * SAMO's `SearchTour_CHECKIN` of each supplier that sells the direction, together; one that fails
 * is said, one without the method is not asked; each answer kept `search.departureDatesMinutes`.
 * Part 75 (the owner: «только дни с местами. там где нет мест но есть вылеты красить красным. а где
 * мало мест желтым»): the seats of each day for the party of the form, the best of the suppliers.
 */

const BISHKEK_TURKEY = ['Бишкек', 'Турция'] as const;
const FAMILY: DepartureParty = { adults: 2, children: 1 };

const state = (code: string, name: string, n: number): SupplierState => ({
  id: `0199a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5${n}`,
  code,
  name,
  adapter: 'samo',
  envIndex: n,
  enabled: true,
  configured: true,
});

/** The days `dates`, each with `seats`. */
const days = (seats: SupplierCheckInDay['seats'], ...dates: string[]): SupplierCheckInDay[] =>
  dates.map((date) => ({ date, seats }));

/**
 * A supplier whose `SearchTour_CHECKIN` answers `answer` (days or a failure); null — no seats of
 * the days, the night calendar's `listCheckIns` alone.
 */
function supplier(
  code: string,
  name: string,
  n: number,
  answer: SupplierCheckInDay[] | Error | null,
) {
  const listCheckInSeats = vi.fn<
    (departureId: string, countryId: string, party: DepartureParty) => Promise<SupplierCheckInDay[]>
  >(() => (answer instanceof Error ? Promise.reject(answer) : Promise.resolve(answer ?? [])));
  const listCheckIns = vi.fn(() => Promise.resolve(['2027-01-10']));
  const adapter = {
    capabilities: new Set(['search', 'calendar']),
    listCheckIns,
    ...(answer === null ? {} : { listCheckInSeats }),
  } as unknown as TravelSupplier;
  return {
    searchable: { supplier: state(code, name, n), adapter },
    listCheckInSeats,
    listCheckIns,
  };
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

  it('puts the days of the suppliers together: each once, in order, with the best seats of a day', () => {
    expect(
      mergeDepartureDays([
        [
          ...days('none', '2027-01-12'),
          ...days('few', '2027-01-10'),
          ...days('unknown', '2027-01-13'),
        ],
        [
          ...days('unknown', '2027-01-12'),
          ...days('seats', '2027-01-10'),
          ...days('none', '2027-01-11'),
          ...days('few', '2027-01-13'),
        ],
        [],
      ]),
    ).toEqual([
      { date: '2027-01-10', seats: 'seats' },
      { date: '2027-01-11', seats: 'none' },
      { date: '2027-01-12', seats: 'unknown' },
      { date: '2027-01-13', seats: 'few' },
    ]);
  });

  it('takes seats over few, few over unknown, unknown over none, whichever supplier says it', () => {
    const order = ['seats', 'few', 'unknown', 'none'] as const;
    for (const [at, better] of order.entries()) {
      for (const worse of order.slice(at + 1)) {
        const best = [{ date: '2027-01-10', seats: better }];
        expect(mergeDepartureDays([days(worse, '2027-01-10'), days(better, '2027-01-10')])).toEqual(
          best,
        );
        expect(mergeDepartureDays([days(better, '2027-01-10'), days(worse, '2027-01-10')])).toEqual(
          best,
        );
      }
    }
  });

  it('asks each supplier by its own ids of the city and the country for the party, and answers with the days of both', async () => {
    const kompas = supplier('kompas', 'Kompas', 1, [
      ...days('seats', '2027-01-10'),
      ...days('few', '2027-01-12'),
    ]);
    const crystal = supplier('crystalbay', 'Crystal Bay', 2, [
      ...days('none', '2027-01-11'),
      ...days('unknown', '2027-01-12'),
    ]);
    const { dates, match } = service([
      plan(kompas.searchable, '1', '6'),
      plan(crystal.searchable, '7', '60'),
    ]);

    expect(await dates.of(...BISHKEK_TURKEY, FAMILY)).toEqual({
      dates: ['2027-01-10', '2027-01-11', '2027-01-12'],
      days: [
        { date: '2027-01-10', seats: 'seats' },
        { date: '2027-01-11', seats: 'none' },
        { date: '2027-01-12', seats: 'few' },
      ],
      suppliers: [KOMPAS_OK, { supplier: 'crystalbay', name: 'Crystal Bay', ok: true }],
    });
    expect(kompas.listCheckInSeats).toHaveBeenCalledWith('1', '6', FAMILY);
    expect(crystal.listCheckInSeats).toHaveBeenCalledWith('7', '60', FAMILY);
    // The catalog is asked as the search asks it: the names, no resort, meal or stars.
    expect(match.mock.calls[0]![0]).toMatchObject({
      departure: 'Бишкек',
      country: 'Турция',
      resorts: [],
      meals: [],
      stars: [],
    });
  });

  it('asks for two adults without children when the party is not said', async () => {
    const kompas = supplier('kompas', 'Kompas', 1, days('seats', '2027-01-10'));
    const { dates } = service([plan(kompas.searchable, '1', '6')]);

    await dates.of(...BISHKEK_TURKEY);

    expect(kompas.listCheckInSeats).toHaveBeenCalledWith('1', '6', { adults: 2, children: 0 });
  });

  it('answers with the days of one supplier when the other fails, and says which did not answer', async () => {
    const kompas = supplier('kompas', 'Kompas', 1, days('few', '2027-01-10'));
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

    expect(await dates.of(...BISHKEK_TURKEY, FAMILY)).toEqual({
      dates: ['2027-01-10'],
      days: [{ date: '2027-01-10', seats: 'few' }],
      suppliers: [KOMPAS_OK, { supplier: 'crystalbay', name: 'Crystal Bay', ok: false }],
    });
    // The supplier's failure is in its error log already (SamoTransport): not logged twice.
    expect(warn).not.toHaveBeenCalled();
  });

  it('logs a failure of our own, and answers all the same', async () => {
    const kompas = supplier('kompas', 'Kompas', 1, new TypeError('not a supplier failure'));
    const { dates, warn } = service([plan(kompas.searchable, '1', '6')]);

    expect(await dates.of(...BISHKEK_TURKEY, FAMILY)).toEqual({
      dates: [],
      days: [],
      suppliers: [{ ...KOMPAS_OK, ok: false }],
    });
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it('does not ask a supplier without the seats of the days, nor names it', async () => {
    const kompas = supplier('kompas', 'Kompas', 1, days('seats', '2027-01-10'));
    const other = supplier('other', 'Other', 3, null);
    const { dates } = service([
      plan(kompas.searchable, '1', '6'),
      plan(other.searchable, '9', '9'),
    ]);

    expect(await dates.of(...BISHKEK_TURKEY, FAMILY)).toEqual({
      dates: ['2027-01-10'],
      days: [{ date: '2027-01-10', seats: 'seats' }],
      suppliers: [KOMPAS_OK],
    });
    // Its days without the seats (the night calendar's) are not mixed in.
    expect(other.listCheckIns).not.toHaveBeenCalled();
  });

  it('answers with no day and no supplier when nobody sells the country from the city', async () => {
    const { dates } = service({
      kind: 'unknown',
      field: 'country',
      values: ['Атлантида'],
      options: ['Турция'],
    });

    expect(await dates.of('Бишкек', 'Атлантида', FAMILY)).toEqual({
      dates: [],
      days: [],
      suppliers: [],
    });
  });

  it('keeps the days of a supplier `search.departureDatesMinutes`, then asks again', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-08T06:00:00Z'));
    const kompas = supplier('kompas', 'Kompas', 1, days('seats', '2027-01-10'));
    const { dates } = service([plan(kompas.searchable, '1', '6')], 60);

    await dates.of(...BISHKEK_TURKEY, FAMILY);
    await dates.of(...BISHKEK_TURKEY, FAMILY);
    expect(kompas.listCheckInSeats).toHaveBeenCalledTimes(1);
    vi.setSystemTime(new Date('2026-12-08T06:59:00Z'));
    expect((await dates.of(...BISHKEK_TURKEY, FAMILY)).dates).toEqual(['2027-01-10']);
    expect(kompas.listCheckInSeats).toHaveBeenCalledTimes(1);
    vi.setSystemTime(new Date('2026-12-08T07:00:01Z'));
    await dates.of(...BISHKEK_TURKEY, FAMILY);
    expect(kompas.listCheckInSeats).toHaveBeenCalledTimes(2);
  });

  it('keeps the days of each party apart: the seats are for that many', async () => {
    const kompas = supplier('kompas', 'Kompas', 1, days('seats', '2027-01-10'));
    const { dates } = service([plan(kompas.searchable, '1', '6')]);

    await dates.of(...BISHKEK_TURKEY, FAMILY);
    await dates.of(...BISHKEK_TURKEY, { adults: 2, children: 1 });
    expect(kompas.listCheckInSeats).toHaveBeenCalledTimes(1);
    await dates.of(...BISHKEK_TURKEY, { adults: 2, children: 0 });
    await dates.of(...BISHKEK_TURKEY, { adults: 3, children: 1 });
    expect(kompas.listCheckInSeats.mock.calls.map((call) => call[2])).toEqual([
      FAMILY,
      { adults: 2, children: 0 },
      { adults: 3, children: 1 },
    ]);
  });

  it('keeps nothing with the setting at 0, nor an answer that failed', async () => {
    const kompas = supplier('kompas', 'Kompas', 1, days('seats', '2027-01-10'));
    const { dates } = service([plan(kompas.searchable, '1', '6')], 0);
    await dates.of(...BISHKEK_TURKEY, FAMILY);
    await dates.of(...BISHKEK_TURKEY, FAMILY);
    expect(kompas.listCheckInSeats).toHaveBeenCalledTimes(2);

    const crystal = supplier(
      'crystalbay',
      'Crystal Bay',
      2,
      new SupplierError({ code: 'unavailable', action: 'SearchTour_CHECKIN' }),
    );
    const failing = service([plan(crystal.searchable, '7', '60')], 60);
    await failing.dates.of(...BISHKEK_TURKEY, FAMILY);
    await failing.dates.of(...BISHKEK_TURKEY, FAMILY);
    expect(crystal.listCheckInSeats).toHaveBeenCalledTimes(2);
  });

  it('asks at most DEPARTURE_DATES_CONCURRENCY directions of a supplier at a time', async () => {
    const kompas = supplier('kompas', 'Kompas', 1, []);
    const answers: (() => void)[] = [];
    kompas.listCheckInSeats.mockImplementation(
      () => new Promise((resolve) => answers.push(() => resolve(days('seats', '2027-01-10')))),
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
      dates.of('Бишкек', 'Турция', FAMILY),
      dates.of('Бишкек', 'Египет', FAMILY),
      dates.of('Бишкек', 'ОАЭ', FAMILY),
    ];
    await vi.waitFor(() => expect(kompas.listCheckInSeats).toHaveBeenCalledTimes(2));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(kompas.listCheckInSeats).toHaveBeenCalledTimes(DEPARTURE_DATES_CONCURRENCY);
    answers.shift()!();
    await vi.waitFor(() => expect(kompas.listCheckInSeats).toHaveBeenCalledTimes(3));
    answers.forEach((answer) => answer());
    expect((await Promise.all(asked)).map((one) => one.dates)).toEqual([
      ['2027-01-10'],
      ['2027-01-10'],
      ['2027-01-10'],
    ]);
  });

  it('a second request while the first is asked waits for the same answer', async () => {
    const kompas = supplier('kompas', 'Kompas', 1, days('seats', '2027-01-10'));
    const { dates } = service([plan(kompas.searchable, '1', '6')]);
    const [one, two] = await Promise.all([
      dates.of(...BISHKEK_TURKEY, FAMILY),
      dates.of(...BISHKEK_TURKEY, FAMILY),
    ]);
    expect(one).toEqual(two);
    expect(kompas.listCheckInSeats).toHaveBeenCalledTimes(1);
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
 * part 74; part 75 — the seats of each day for the party of the form): `GET
 * /api/search/departure-dates` over the small catalog of both suppliers (support/search-catalog.ts
 * — Kompas sells Turkey from Bishkek as `1` → `6`, Crystal Bay as `7` → `60`) and a fake SAMO of
 * each answering `SearchTour_CHECKIN`.
 */

const KOMPAS_TOKEN = 'fake-samo-token-departure-dates-kompas';
const CRYSTAL_TOKEN = 'fake-samo-token-departure-dates-crystal';
const TURKEY = `?departure=${encodeURIComponent('Бишкек')}&country=${encodeURIComponent('Турция')}`;

/** SAMO's answer of `SearchTour_CHECKIN`: the days from `start`, a digit a day (0 — no tour). */
const checkIns = (start: string, valid: string) => ({
  json: { SearchTour_CHECKIN: { start, valid } },
});

describe('the days with departures of the search form (stage 10, parts 74 and 75)', () => {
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

  it('is open to a manager and to an administrator: the seats of each day for the party, the best of both suppliers, then kept', async () => {
    // Kompas from 10.01: 11 — not known, 12 — few, 13 — none left, 15 — a digit not explained.
    kompasFake.reply('SearchTour_CHECKIN', checkIns('20270110', '013706'));
    // Crystal Bay from 11.01: 11 — seats on the charter, 12 — on a scheduled flight.
    crystalFake.reply('SearchTour_CHECKIN', checkIns('20270111', '25'));
    const admin = await signIn(app, { role: 'admin' });

    for (const who of [manager, admin]) {
      const res = await get(`${TURKEY}&adults=2&children=1`, who.cookie);

      expect(res.statusCode, who.manager.role).toBe(200);
      expect(PanelDepartureDatesResponseSchema.parse(res.json())).toEqual({
        dates: ['2027-01-11', '2027-01-12', '2027-01-13', '2027-01-15'],
        days: [
          { date: '2027-01-11', seats: 'seats' },
          { date: '2027-01-12', seats: 'seats' },
          { date: '2027-01-13', seats: 'none' },
          { date: '2027-01-15', seats: 'unknown' },
        ],
        suppliers: [
          { supplier: 'kompas', name: 'Kompas', ok: true },
          { supplier: 'crystalbay', name: 'Crystal Bay', ok: true },
        ],
      });
    }
    // Each asked once, by its own ids of Bishkek and Turkey and the party: the second answer was kept.
    expect(checkInRequests(kompasFake).map((request) => request.params)).toEqual([
      expect.objectContaining({ TOWNFROMINC: '1', STATEINC: '6', ADULT: '2', CHILD: '1' }),
    ]);
    expect(checkInRequests(crystalFake).map((request) => request.params)).toEqual([
      expect.objectContaining({ TOWNFROMINC: '7', STATEINC: '60', ADULT: '2', CHILD: '1' }),
    ]);
  });

  it('asks again for another party, and for two adults when the request does not say (an older page)', async () => {
    kompasFake.reply('SearchTour_CHECKIN', checkIns('20270110', '01'));
    crystalFake.reply('SearchTour_CHECKIN', checkIns('20270110', '03'));

    const res = await get(TURKEY);

    expect(res.statusCode).toBe(200);
    expect(PanelDepartureDatesResponseSchema.parse(res.json())).toMatchObject({
      dates: ['2027-01-11'],
      days: [{ date: '2027-01-11', seats: 'few' }],
    });
    expect(checkInRequests(kompasFake).map((request) => request.params)).toEqual([
      expect.objectContaining({ ADULT: '2', CHILD: '0' }),
    ]);
    expect((await get(`${TURKEY}&adults=3&children=0`)).statusCode).toBe(200);
    expect(checkInRequests(kompasFake).map((request) => request.params['ADULT'])).toEqual([
      '2',
      '3',
    ]);
  });

  it('answers with the days of one supplier when the other fails, and says which', async () => {
    kompasFake.reply('SearchTour_CHECKIN', checkIns('20270110', '02'));
    crystalFake.reply('SearchTour_CHECKIN', { status: 500 });
    // A service of its own: the routes' one keeps the answers of the tests before.
    const dates = new DepartureDates(
      app.get(SearchCatalog, { strict: false }),
      app.get(SuppliersService, { strict: false }),
      app.get(SettingsService, { strict: false }),
      { warn: () => undefined } as unknown as PinoLogger,
    );

    expect(await dates.of('Бишкек', 'Турция', { adults: 2, children: 0 })).toEqual({
      dates: ['2027-01-11'],
      days: [{ date: '2027-01-11', seats: 'seats' }],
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
      days: [],
      suppliers: [],
    });
    expect(checkInRequests(kompasFake)).toHaveLength(0);
  });

  it.each([
    ['without the country', `?departure=${encodeURIComponent('Бишкек')}`],
    ['with no adult', `${TURKEY}&adults=0`],
    ['with four children', `${TURKEY}&children=4`],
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
pnpm exec vitest run --project 'api (unit)' apps/api/test/samo-check-in-seats.spec.ts apps/api/src/search/departure-dates.spec.ts
```

Вывод — в «Выводах применения».

- [ ] **Step 3: Код**

#### Правка `packages/contracts/src/search-panel.ts`

Было:

```ts
import {
  boundedList,
  OfferSummarySchema,
  SEARCH_MAX_RESORTS,
  SearchNameSchema,
```

Стало:

```ts
import {
  boundedList,
  OfferSummarySchema,
  SEARCH_MAX_ADULTS,
  SEARCH_MAX_CHILDREN,
  SEARCH_MAX_RESORTS,
  SearchNameSchema,
```

#### Правка `packages/contracts/src/search-panel.ts`

Было:

```ts
/** Query of `GET /api/search/departure-dates`: the city and the country as the form names them. */
export const PanelDepartureDatesQuerySchema = z.object({
  departure: SearchNameSchema,
  country: SearchNameSchema,
});
export type PanelDepartureDatesQuery = z.infer<typeof PanelDepartureDatesQuerySchema>;
```

Стало:

```ts
/**
 * The seats of a day of departure (stage 10, part 75 — the owner, 2026-12-08: «только дни с
 * местами. там где нет мест но есть вылеты красить красным. а где мало мест желтым»), the best
 * first: `seats` — seats on the flight for the party (SAMO's `valid` 2 on the charter, 5 on a
 * scheduled flight), `few` — few (3), `unknown` — departures, the seats not told (1; 4 and 6 the
 * reference does not explain), `none` — none left, overbooking allowed (7).
 */
export const DEPARTURE_SEATS = ['seats', 'few', 'unknown', 'none'] as const;
export const DepartureSeatsSchema = z.enum(DEPARTURE_SEATS);
export type DepartureSeats = z.infer<typeof DepartureSeatsSchema>;

/** The adults the days are asked for when a request does not say (an older page): as a fresh form. */
export const DEPARTURE_DATES_ADULTS = 2;

/**
 * Query of `GET /api/search/departure-dates`: the city and the country as the form names them, and
 * the party the seats are for (part 75) — the bounds of the search form; none — two adults.
 */
export const PanelDepartureDatesQuerySchema = z.object({
  departure: SearchNameSchema,
  country: SearchNameSchema,
  adults: z.coerce.number().int().min(1).max(SEARCH_MAX_ADULTS).default(DEPARTURE_DATES_ADULTS),
  children: z.coerce.number().int().min(0).max(SEARCH_MAX_CHILDREN).default(0),
});
export type PanelDepartureDatesQuery = z.infer<typeof PanelDepartureDatesQuerySchema>;

/** A day with departures and the seats of its flight (part 75). */
export const PanelDepartureDaySchema = z.object({
  date: z.iso.date(),
  seats: DepartureSeatsSchema,
});
export type PanelDepartureDay = z.infer<typeof PanelDepartureDaySchema>;
```

#### Правка `packages/contracts/src/search-panel.ts`

Было:

```ts
/**
 * Response of `GET /api/search/departure-dates`: the days with tours at any supplier, in order; the
 * suppliers asked (one without the days of departure is not); none — nobody sells the direction.
 */
export const PanelDepartureDatesResponseSchema = z.object({
  dates: z.array(z.iso.date()).max(PANEL_DEPARTURE_DATES_MAX),
  suppliers: z.array(PanelDepartureSupplierSchema).max(SEARCH_PANEL_SUPPLIERS_MAX),
});
```

Стало:

```ts
/**
 * Response of `GET /api/search/departure-dates`: the days with tours at any supplier, in order —
 * `days` with the best seats of each (part 75), `dates` the same days alone (part 74: a page loaded
 * before part 75 reads them); the suppliers asked (one without the days of departure is not); none
 * — nobody sells the direction.
 */
export const PanelDepartureDatesResponseSchema = z.object({
  dates: z.array(z.iso.date()).max(PANEL_DEPARTURE_DATES_MAX),
  days: z.array(PanelDepartureDaySchema).max(PANEL_DEPARTURE_DATES_MAX),
  suppliers: z.array(PanelDepartureSupplierSchema).max(SEARCH_PANEL_SUPPLIERS_MAX),
});
```

#### Правка `apps/api/src/suppliers/travel-supplier.ts`

Было:

```ts
import type { OfferAvailability, PackageItemKind } from '@amin/contracts';
```

Стало:

```ts
import type { DepartureSeats, OfferAvailability, PackageItemKind } from '@amin/contracts';
```

#### Правка `apps/api/src/suppliers/travel-supplier.ts`

Было:

```ts
export interface SupplierTour {
  /** SAMO: the tour id, the filter `TOURS`. */
  externalId: string;
  name: string;
}
```

Стало:

```ts
export interface SupplierTour {
  /** SAMO: the tour id, the filter `TOURS`. */
  externalId: string;
  name: string;
}

/** A day of departure of a direction and the seats of its flight for a party (stage 10, part 75). */
export interface SupplierCheckInDay {
  /** `YYYY-MM-DD`. */
  date: string;
  seats: DepartureSeats;
}
```

#### Правка `apps/api/src/suppliers/travel-supplier.ts`

Было:

```ts
  listCheckIns?(
    departureId: string,
    countryId: string,
    tourIds?: readonly string[],
    options?: SupplierCallOptions,
  ): Promise<string[]>;
```

Стало:

```ts
  listCheckIns?(
    departureId: string,
    countryId: string,
    tourIds?: readonly string[],
    options?: SupplierCallOptions,
  ): Promise<string[]>;

  /**
   * `calendar` too (stage 10, part 75): the days of departure of a direction (from today on, in
   * order) with the seats of the flight of each for `adults` and `children`; a day without tours is
   * not among them; none — an empty list.
   */
  listCheckInSeats?(
    departureId: string,
    countryId: string,
    party: { adults: number; children: number },
    options?: SupplierCallOptions,
  ): Promise<SupplierCheckInDay[]>;
```

#### Правка `apps/api/src/suppliers/samo/samo-adapter.ts`

Было:

```ts
  type SupplierCapability,
  type SupplierContentsQuery,
```

Стало:

```ts
  type SupplierCapability,
  type SupplierCheckInDay,
  type SupplierContentsQuery,
```

#### Правка `apps/api/src/suppliers/samo/samo-adapter.ts`

Было:

```ts
/**
 * `SearchTour_CHECKIN` (reference, section 2): one digit per day from `start` (`YYYYMMDD`) —
 * `0` no tours, any other a day with tours (Kompas answers `1` for every one of them, whatever the
 * seats). Other fields are not used.
 */
```

Стало:

```ts
/**
 * `SearchTour_CHECKIN` (reference, section 2): one digit per day from `start` (`YYYYMMDD`) — `0` no
 * tours, any other a day with tours, its seats (checkInSeatsOf). Kompas answered `1` for every day
 * with tours when asked without the party (the probes of 2026-10-08 and 2026-11-04: `TOWNFROMINC`,
 * `STATEINC`, `TOURS`); with `ADULT` and `CHILD` (stage 10, part 75) it was not asked yet. Other
 * fields are not used.
 */
```

#### Правка `apps/api/src/suppliers/samo/samo-adapter.ts`

Было:

```ts
/** The days with tours of an answer of `SearchTour_CHECKIN`, as `YYYY-MM-DD`. */
export function checkInDates(answer: z.output<typeof CheckInsSchema>): string[] {
  const { start, valid } = answer;
  const first = Date.UTC(
    Number(start.slice(0, 4)),
    Number(start.slice(4, 6)) - 1,
    Number(start.slice(6, 8)),
  );
  const dates: string[] = [];
  for (let day = 0; day < valid.length; day += 1) {
    if (valid[day] !== '0')
      dates.push(new Date(first + day * 86_400_000).toISOString().slice(0, 10));
  }
  return dates;
}
```

Стало:

```ts
/**
 * The seats of a day of `SearchTour_CHECKIN` (stage 10, part 75; the reference, section 2): 2 seats
 * on the direct charter for the party, 5 on scheduled flights — `seats`; 3 few, but enough — `few`;
 * 7 none left, overbooking allowed — `none`; 1 offers, the seats on the direct flight not known —
 * `unknown`, and so any other the reference does not explain (4 and 6 of its example); 0 — no
 * offers, not a day of departure (null).
 */
export function checkInSeatsOf(digit: string): SupplierCheckInDay['seats'] | null {
  switch (digit) {
    case '0':
      return null;
    case '2':
    case '5':
      return 'seats';
    case '3':
      return 'few';
    case '7':
      return 'none';
    default:
      return 'unknown';
  }
}

/** The days with tours of an answer of `SearchTour_CHECKIN`, `YYYY-MM-DD`, with their seats. */
export function checkInDays(answer: z.output<typeof CheckInsSchema>): SupplierCheckInDay[] {
  const { start, valid } = answer;
  const first = Date.UTC(
    Number(start.slice(0, 4)),
    Number(start.slice(4, 6)) - 1,
    Number(start.slice(6, 8)),
  );
  const days: SupplierCheckInDay[] = [];
  for (let day = 0; day < valid.length; day += 1) {
    const seats = checkInSeatsOf(valid[day]!);
    if (seats !== null) {
      days.push({ date: new Date(first + day * 86_400_000).toISOString().slice(0, 10), seats });
    }
  }
  return days;
}

/** The days with tours of an answer of `SearchTour_CHECKIN`, as `YYYY-MM-DD`. */
export function checkInDates(answer: z.output<typeof CheckInsSchema>): string[] {
  return checkInDays(answer).map((day) => day.date);
}
```

#### Правка `apps/api/src/suppliers/samo/samo-adapter.ts`

Было:

```ts
  ): Promise<string[]> {
    const action = 'SearchTour_CHECKIN';
    this.#idList(action, 'TOURS', tourIds);
    const params: SamoParams = {
      ...this.#params(action, { TOWNFROMINC: departureId, STATEINC: countryId }),
      ...(tourIds.length === 0 ? {} : { TOURS: tourIds.join(',') }),
    };
    try {
      const answer = await this.transport.call(action, CheckInsSchema, params, {
        ...options,
        minTimeoutMs: SAMO_CALENDAR_TIMEOUT_MS,
      });
      return checkInDates(answer);
    } catch (error) {
      if (error instanceof SupplierError && error.code === 'no_results') return [];
      throw error;
    }
  }
```

Стало:

```ts
  ): Promise<string[]> {
    this.#idList('SearchTour_CHECKIN', 'TOURS', tourIds);
    const days = await this.#checkIns(
      departureId,
      countryId,
      tourIds.length === 0 ? {} : { TOURS: tourIds.join(',') },
      options,
    );
    return days.map((day) => day.date);
  }

  /** The days of a direction with the seats for the party (stage 10, part 75): `ADULT`, `CHILD`. */
  async listCheckInSeats(
    departureId: string,
    countryId: string,
    party: { adults: number; children: number },
    options: SupplierCallOptions = {},
  ): Promise<SupplierCheckInDay[]> {
    return this.#checkIns(
      departureId,
      countryId,
      { ADULT: party.adults, CHILD: party.children },
      options,
    );
  }

  /** `SearchTour_CHECKIN` of a direction with `filters` (checkInDays); `no_results` — no day. */
  async #checkIns(
    departureId: string,
    countryId: string,
    filters: SamoParams,
    options: SupplierCallOptions,
  ): Promise<SupplierCheckInDay[]> {
    const action = 'SearchTour_CHECKIN';
    const params: SamoParams = {
      ...this.#params(action, { TOWNFROMINC: departureId, STATEINC: countryId }),
      ...filters,
    };
    try {
      const answer = await this.transport.call(action, CheckInsSchema, params, {
        ...options,
        minTimeoutMs: SAMO_CALENDAR_TIMEOUT_MS,
      });
      return checkInDays(answer);
    } catch (error) {
      if (error instanceof SupplierError && error.code === 'no_results') return [];
      throw error;
    }
  }
```

#### Файл `apps/api/src/search/departure-dates.ts`

```ts
import {
  DEPARTURE_DATES_ADULTS,
  DEPARTURE_SEATS,
  type DepartureSeats,
  PANEL_DEPARTURE_DATES_MAX,
  type PanelDepartureDatesResponse,
  type PanelDepartureDay,
  type SearchQuery,
} from '@amin/contracts';
import { Inject, Injectable } from '@nestjs/common';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import { settingOf } from '../settings/setting-value.js';
import { SettingsService } from '../settings/settings.service.js';
import { ConcurrencyLimit } from '../suppliers/concurrency-limit.js';
import { SupplierError } from '../suppliers/supplier-error.js';
import { SuppliersService } from '../suppliers/suppliers.service.js';
import type { SupplierCheckInDay } from '../suppliers/travel-supplier.js';
import { SearchCatalog, type SupplierPlan } from './search-catalog.js';

/*
 * The days with departures of a direction for the calendar of the «Поиск туров» form (stage 10,
 * part 74 — the owner, 2026-12-08: «когда в поиске туров открываю календарь для выбора дат нужно
 * там уже зеленым показывать даты вылета есть или нет… посмотри по документации api как это можно
 * легко получить»): SAMO's `SearchTour_CHECKIN` of the city and the country through the transport
 * of the adapter (its slots, time limit and error log), of every supplier the search asks for them
 * (SearchCatalog.match), together. Not a request of a search: `search.maxRequestsPerSearch` does
 * not count it. 5–15 s a supplier at Kompas: each answer is kept `search.departureDatesMinutes` in
 * this process. Part 75 (the owner, 2026-12-08: «только дни с местами. там где нет мест но есть
 * вылеты красить красным. а где мало мест желтым»; «1. оставить» — the suppliers ticked off in the
 * form are asked all the same): the seats of each day for the party of the form (`ADULT`,
 * `CHILD`), a day of several suppliers told by the best of them.
 */

/** The directions and parties of the suppliers kept at most; the oldest goes first. */
export const DEPARTURE_DATES_CACHE_ENTRIES = 200;

/**
 * `SearchTour_CHECKIN` of the calendar at a time per supplier (5–15 s each at Kompas): the other
 * slots of `search.supplierConcurrency` stay the searches' while a manager runs through countries.
 */
export const DEPARTURE_DATES_CONCURRENCY = 2;

/** The party the seats of the days are asked for (SAMO's `ADULT` and `CHILD`). */
export interface DepartureParty {
  adults: number;
  children: number;
}

/** The party of a request that does not say it (a page of before part 75): two adults. */
export const DEPARTURE_DATES_PARTY: DepartureParty = {
  adults: DEPARTURE_DATES_ADULTS,
  children: 0,
};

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

/**
 * The days of several suppliers together: each once, in order, PANEL_DEPARTURE_DATES_MAX at most;
 * a day told by the best seats any of them has — seats, then few, then not known, then none.
 */
export function mergeDepartureDays(
  lists: readonly (readonly SupplierCheckInDay[])[],
): PanelDepartureDay[] {
  const best = new Map<string, DepartureSeats>();
  for (const day of lists.flat()) {
    const kept = best.get(day.date);
    if (kept === undefined || DEPARTURE_SEATS.indexOf(day.seats) < DEPARTURE_SEATS.indexOf(kept)) {
      best.set(day.date, day.seats);
    }
  }
  return [...best]
    .sort(([one], [other]) => (one < other ? -1 : 1))
    .slice(0, PANEL_DEPARTURE_DATES_MAX)
    .map(([date, seats]) => ({ date, seats }));
}

@Injectable()
export class DepartureDates {
  /**
   * The days of a direction of a supplier for a party (`<supplier id>:<city id>:<country id>:<adults>:<children>`),
   * when asked.
   */
  readonly #cache = new Map<string, { at: number; days: Promise<SupplierCheckInDay[]> }>();

  /** The calendar's own limit of each supplier (by its id). */
  readonly #limits = new Map<string, ConcurrencyLimit>();

  constructor(
    @Inject(SearchCatalog) private readonly catalog: Pick<SearchCatalog, 'match'>,
    @Inject(SuppliersService) private readonly suppliers: Pick<SuppliersService, 'searchable'>,
    @Inject(SettingsService) private readonly settings: Pick<SettingsService, 'get'>,
    @InjectPinoLogger(DepartureDates.name) private readonly logger: PinoLogger,
  ) {}

  /**
   * The days with departures from `departure` to `country` (the names of the form) with the seats
   * of each for `party`, of every supplier switched on that sells the direction and has the seats
   * of the days, and whether each answered; a failure of one never fails the answer. Nobody sells
   * it — no day, no supplier.
   */
  async of(
    departure: string,
    country: string,
    party: DepartureParty = DEPARTURE_DATES_PARTY,
  ): Promise<PanelDepartureDatesResponse> {
    const match = await this.catalog.match(
      directionQuery(departure, country),
      await this.suppliers.searchable(),
    );
    if (match.kind !== 'matched') return { dates: [], days: [], suppliers: [] };
    const minutes = await settingOf(this.settings, 'search.departureDatesMinutes');
    const answers = await Promise.all(
      match.plans
        .filter((plan) => plan.adapter.listCheckInSeats !== undefined)
        .map(async (plan) => ({ plan, found: await this.#read(plan, party, minutes) })),
    );
    const days = mergeDepartureDays(answers.map(({ found }) => found ?? []));
    return {
      dates: days.map((day) => day.date),
      days,
      suppliers: answers.map(({ plan, found }) => ({
        supplier: plan.supplier.code,
        name: plan.supplier.name,
        ok: found !== undefined,
      })),
    };
  }

  /** The days of one supplier (#cached); undefined — it failed. */
  async #read(
    plan: SupplierPlan,
    party: DepartureParty,
    minutes: number,
  ): Promise<SupplierCheckInDay[] | undefined> {
    try {
      return await this.#cached(plan, party, minutes);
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
   * The days of a direction of a supplier for a party, kept `minutes` from when they were asked (0
   * — asked each time): a second request meanwhile waits for the same answer; a failed one is not
   * kept.
   */
  #cached(
    plan: SupplierPlan,
    party: DepartureParty,
    minutes: number,
  ): Promise<SupplierCheckInDay[]> {
    const ask = (): Promise<SupplierCheckInDay[]> => {
      let limit = this.#limits.get(plan.supplier.id);
      if (limit === undefined) {
        limit = new ConcurrencyLimit(DEPARTURE_DATES_CONCURRENCY);
        this.#limits.set(plan.supplier.id, limit);
      }
      return limit.run(
        async () =>
          (await plan.adapter.listCheckInSeats?.(plan.departureId, plan.countryId, {
            adults: party.adults,
            children: party.children,
          })) ?? [],
      );
    };
    if (minutes <= 0) return ask();
    const key = [
      plan.supplier.id,
      plan.departureId,
      plan.countryId,
      party.adults,
      party.children,
    ].join(':');
    const now = Date.now();
    const kept = this.#cache.get(key);
    if (kept !== undefined && now - kept.at < minutes * 60_000) return kept.days;
    const days = ask();
    this.#cache.delete(key);
    this.#cache.set(key, { at: now, days });
    for (const [oldest] of this.#cache) {
      if (this.#cache.size <= DEPARTURE_DATES_CACHE_ENTRIES) break;
      this.#cache.delete(oldest);
    }
    days.catch(() => {
      if (this.#cache.get(key)?.days === days) this.#cache.delete(key);
    });
    return days;
  }
}
```

#### Правка `apps/api/src/search/search-options.controller.ts`

Было:

```ts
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

Стало:

```ts
  /**
   * `?departure=…&country=…&adults=…&children=…`: the days with departures of the direction for
   * the calendar of the form (stage 10, part 74) with the seats of each for the party (part 75),
   * of every supplier that sells it — up to some 15 s the first time, then kept
   * `search.departureDatesMinutes`.
   */
  @Get('departure-dates')
  departureDates(
    @Query(new ZodValidationPipe(PanelDepartureDatesQuerySchema)) query: PanelDepartureDatesQuery,
  ): Promise<PanelDepartureDatesResponse> {
    return this.dates.of(query.departure, query.country, {
      adults: query.adults,
      children: query.children,
    });
  }
```

- [ ] **Step 4: Тесты проходят, коммит**

```bash
pnpm --filter @amin/contracts build
pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json
pnpm exec vitest run --project 'contracts' packages/contracts/src/search-panel.spec.ts
pnpm exec vitest run --project 'api (unit)' apps/api/test/samo-check-in-seats.spec.ts apps/api/src/search/departure-dates.spec.ts apps/api/src/destinations
pnpm exec eslint <изменённые файлы> && pnpm exec prettier --check <изменённые файлы>
git add packages/contracts apps/api
git commit -m "feat(search): stage 10, part 75 — the seats of each day of departure for the party of the form"
```

Выводы — в «Выводах применения».

### Task 2: Админка — цвета дней по местам, легенда, состав в запросе

**Files:**
- Modify: `apps/admin/src/theme.ts`, `apps/admin/src/i18n/ru.ts`, `apps/admin/src/api/search.ts`, `apps/admin/src/search/use-search.ts`, `apps/admin/src/search/search-form-values.ts`, `apps/admin/src/search/search-form.tsx`, `apps/admin/e2e/search-mock.ts`, `apps/admin/e2e/shots.ts`
- Rewrite: `apps/admin/src/search/departure-dates.tsx`
- Tests: `apps/admin/src/search/departure-dates.spec.ts` (новый), `apps/admin/src/search/search-form-values.spec.ts`, `apps/admin/src/pages/search-page.spec.tsx`

- [ ] **Step 1: Тесты**

#### Правка `apps/admin/src/search/search-form-values.spec.ts`

Было:

```ts
import {
  bishkekDate,
  formDayText,
```

Стало:

```ts
import {
  bishkekDate,
  departurePartyOf,
  formDayText,
```

#### Правка `apps/admin/src/search/search-form-values.spec.ts`

Было:

```ts
describe('toSearchQuery', () => {
```

Стало:

```ts
describe('the party of the calendar of the dates (stage 10, part 75)', () => {
  it('is the adults and how many children of the form; two adults while the field holds no count the search takes', () => {
    expect(departurePartyOf({ adults: '3', childrenAges: ['5', ''] })).toEqual({
      adults: 3,
      children: 2,
    });
    expect(departurePartyOf({ adults: '2', childrenAges: [] })).toEqual({ adults: 2, children: 0 });
    expect(departurePartyOf({ adults: '', childrenAges: ['7'] })).toEqual({
      adults: 2,
      children: 1,
    });
    expect(departurePartyOf({ adults: '0', childrenAges: [] })).toEqual({ adults: 2, children: 0 });
    expect(departurePartyOf({ adults: '12', childrenAges: [] })).toEqual({
      adults: 2,
      children: 0,
    });
  });
});

describe('toSearchQuery', () => {
```

#### Файл `apps/admin/src/search/departure-dates.spec.ts`

```ts
import type { PanelDepartureDatesResponse, PanelDepartureDay } from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import { departureNoteOf } from './departure-dates.js';

/*
 * The line under the dates of the form (stage 10, part 74; part 75 — the legend of the seats of the
 * days: the owner, 2026-12-08, «только дни с местами. там где нет мест но есть вылеты красить
 * красным. а где мало мест желтым»).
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

describe('the line under the dates of the form', () => {
  it('names the seats the days have, the best first, and who did not answer', () => {
    expect(
      departureNoteOf(
        true,
        query(
          answer(
            [
              { date: '2027-01-12', seats: 'none' },
              { date: '2027-01-10', seats: 'unknown' },
              { date: '2027-01-11', seats: 'seats' },
              { date: '2027-01-13', seats: 'unknown' },
            ],
            [true, false],
          ),
        ),
      ),
    ).toEqual({ kind: 'shown', seats: ['seats', 'unknown', 'none'], silent: ['Crystal Bay'] });
    expect(departureNoteOf(true, query(answer([{ date: '2027-01-10', seats: 'few' }])))).toEqual({
      kind: 'shown',
      seats: ['few'],
      silent: [],
    });
  });

  it('says the days load — another party of the direction too, while the colours of the one before stay', () => {
    expect(departureNoteOf(true, query(undefined, { isPending: true }))).toEqual({
      kind: 'loading',
      seats: [],
      silent: [],
    });
    expect(
      departureNoteOf(
        true,
        query(answer([{ date: '2027-01-10', seats: 'seats' }]), { isPlaceholderData: true }),
      ),
    ).toEqual({ kind: 'loading', seats: [], silent: [] });
  });

  it('says there are none, that none were got, or nothing without the city and the country', () => {
    expect(departureNoteOf(true, query(answer([])))).toEqual({
      kind: 'none',
      seats: [],
      silent: [],
    });
    expect(departureNoteOf(true, query(answer([], [false, false])))).toEqual({
      kind: 'failed',
      seats: [],
      silent: [],
    });
    expect(departureNoteOf(true, query(undefined, { isError: true }))).toEqual({
      kind: 'failed',
      seats: [],
      silent: [],
    });
    expect(departureNoteOf(false, query(undefined, { isPending: true }))).toBeNull();
  });
});
```

#### Правка `apps/admin/src/pages/search-page.spec.tsx`

Было:

```tsx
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
```

Стало:

```tsx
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
      body: {
        dates: [],
        days: [],
        suppliers: [{ supplier: 'kompas', name: 'Kompas', ok: true }],
      },
    });
    expect(
      await screen.findByText('Вылетов на ближайшие даты поставщики не показывают'),
    ).toBeInTheDocument();

    api.on('GET', '/search/departure-dates', {
      status: 200,
      body: {
        dates: [],
        days: [],
        suppliers: [
          { supplier: 'kompas', name: 'Kompas', ok: false },
          { supplier: 'crystalbay', name: 'Crystal Bay', ok: false },
        ],
      },
    });
    await user.click(screen.getByRole('combobox', { name: /^Страна/ }));
    await user.click(await screen.findByRole('option', { name: 'Турция' }));

    expect(await screen.findByText('Даты вылетов не получены')).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Цвета дней календаря' })).toBeNull();
    await user.click(screen.getByRole('textbox', { name: 'Вылет с' }));
    expect(document.querySelectorAll('[data-seats]')).toHaveLength(0);
  });
```

- [ ] **Step 2: Тесты падают**

```bash
pnpm exec vitest run --project admin apps/admin/src/search/departure-dates.spec.ts apps/admin/src/search/search-form-values.spec.ts apps/admin/src/pages/search-page.spec.tsx
```

Вывод — в «Выводах применения».

- [ ] **Step 3: Код**

#### Правка `apps/admin/src/theme.ts`

Было:

```ts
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

Стало:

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

#### Правка `apps/admin/src/i18n/ru.ts`

Было:

```ts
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

Стало:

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
      departureDatesLoading: 'Даты вылетов загружаются…',
      departureDatesNone: 'Вылетов на ближайшие даты поставщики не показывают',
      departureDatesFailed: 'Даты вылетов не получены',
      departureDatesSilent: '{{text}} · не ответил: {{names}}',
      departureDatesNotAnswered: '· не ответил: {{names}}',
```

#### Правка `apps/admin/src/api/search.ts`

Было:

```ts
 * The days with departures of the city and the country for the calendar of the form (stage 10,
 * part 74): up to some 15 s the first time — the suppliers are asked — then kept by the server.
 */
export function getDepartureDates(
  query: PanelDepartureDatesQuery,
  signal?: AbortSignal,
): Promise<PanelDepartureDatesResponse> {
  const params = new URLSearchParams({ departure: query.departure, country: query.country });
```

Стало:

```ts
 * The days with departures of the city and the country for the calendar of the form (stage 10,
 * part 74), with the seats of each for the party (part 75): up to some 15 s the first time — the
 * suppliers are asked — then kept by the server.
 */
export function getDepartureDates(
  query: PanelDepartureDatesQuery,
  signal?: AbortSignal,
): Promise<PanelDepartureDatesResponse> {
  const params = new URLSearchParams({
    departure: query.departure,
    country: query.country,
    adults: String(query.adults),
    children: String(query.children),
  });
```

#### Правка `apps/admin/src/search/use-search.ts`

Было:

```ts
import type { OfferHotelLinks, OfferHotelResponse, SearchPanelRequestInput } from '@amin/contracts';
```

Стало:

```ts
import type { OfferHotelLinks, OfferHotelResponse, SearchPanelRequestInput } from '@amin/contracts';
import { useDebouncedValue } from '@mantine/hooks';
```

#### Правка `apps/admin/src/search/use-search.ts`

Было:

```ts
/** The days with departures are kept half an hour within the page (the server — an hour). */
const DEPARTURE_DATES_STALE_MS = 30 * 60_000;
```

Стало:

```ts
/** The days with departures are kept half an hour within the page (the server — an hour). */
const DEPARTURE_DATES_STALE_MS = 30 * 60_000;
/** A new party asks the days of departure once its counts have stood this long (stage 10, part 75). */
const DEPARTURE_PARTY_WAIT_MS = 400;
```

#### Правка `apps/admin/src/search/use-search.ts`

Было:

```ts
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

Стало:

```ts
/**
 * The days with departures of the city and the country chosen (stage 10, part 74), for the
 * calendar of the dates: asked as soon as both are chosen — before the calendar is opened — and
 * kept while the form is worked with. With the seats of each for the party of the form (part 75):
 * another party is asked once its counts stand DEPARTURE_PARTY_WAIT_MS — not at each step of a
 * count — and the days of the party before stay meanwhile (another city or country: not).
 */
export function useDepartureDates(
  departure: string | null,
  country: string | null,
  party: { adults: number; children: number },
) {
  // A text, not the object: a new object at each render would never settle.
  const [settled] = useDebouncedValue(`${party.adults}:${party.children}`, DEPARTURE_PARTY_WAIT_MS);
  const [adults = party.adults, children = party.children] = settled.split(':').map(Number);
  return useQuery({
    queryKey: ['search', 'departure-dates', departure, country, adults, children],
    queryFn: ({ signal }) =>
      getDepartureDates({ departure: departure!, country: country!, adults, children }, signal),
    enabled: departure !== null && country !== null,
    placeholderData: (previous, previousQuery) =>
      previousQuery?.queryKey[2] === departure && previousQuery.queryKey[3] === country
        ? previous
        : undefined,
    staleTime: DEPARTURE_DATES_STALE_MS,
    gcTime: DEPARTURE_DATES_STALE_MS,
    retry: false,
  });
}
```

#### Правка `apps/admin/src/search/search-form-values.ts`

Было:

```ts
import {
  type BudgetCurrency,
  type MealClass,
```

Стало:

```ts
import {
  type BudgetCurrency,
  DEPARTURE_DATES_ADULTS,
  type MealClass,
  SEARCH_MAX_ADULTS,
  SEARCH_MAX_CHILDREN,
```

#### Правка `apps/admin/src/search/search-form-values.ts`

Было:

```ts
/** A fresh form: departures from tomorrow for a week, 7 to 10 nights, two adults. */
```

Стало:

```ts
/**
 * The party the calendar of the dates asks the seats of the days for (stage 10, part 75): the
 * adults of the form — two while the field holds no count the search takes — and how many children.
 */
export function departurePartyOf(values: Pick<SearchFormValues, 'adults' | 'childrenAges'>): {
  adults: number;
  children: number;
} {
  const adults = integerOf(values.adults);
  return {
    adults: adults >= 1 && adults <= SEARCH_MAX_ADULTS ? adults : DEPARTURE_DATES_ADULTS,
    children: Math.min(values.childrenAges.length, SEARCH_MAX_CHILDREN),
  };
}

/** A fresh form: departures from tomorrow for a week, 7 to 10 nights, two adults. */
```

#### Файл `apps/admin/src/search/departure-dates.tsx`

```tsx
import 'dayjs/locale/ru';
import {
  DEPARTURE_SEATS,
  type DepartureSeats,
  type PanelDepartureDatesResponse,
} from '@amin/contracts';
import { Box, Group, Text } from '@mantine/core';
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
 * browser's own calendar cannot be coloured. Part 75 (the owner, 2026-12-08: «только дни с
 * местами. там где нет мест но есть вылеты красить красным. а где мало мест желтым»): a day with
 * departures of the city and the country chosen is coloured by the seats of its flight for the
 * party of the form — green with seats, yellow with few, red with none, light blue when the
 * supplier does not tell (Kompas may tell it of no day) — filled, deeper when chosen, and says its
 * seats to a reader of the screen and in its tip. Every other day is as before and may be chosen:
 * a supplier's data may lack a day.
 */

/** The calendar in Russian, the week from Monday. */
const CALENDAR: DatesProviderSettings = { locale: 'ru', firstDayOfWeek: 1, weekendDays: [0, 6] };

/** What the query of the days gives the line under the dates. */
interface DepartureDatesQuery {
  data: PanelDepartureDatesResponse | undefined;
  isPending: boolean;
  isError: boolean;
  /** The days of the party before, while those of a new one load (part 75). */
  isPlaceholderData?: boolean;
}

/** One field of a date of departure: `value` and `onChange` — `YYYY-MM-DD`, empty when none. */
export function DepartureDateInput({
  label,
  value,
  onChange,
  error,
  days,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  error: boolean;
  /** The days with departures (`YYYY-MM-DD`) and the seats of each. */
  days: ReadonlyMap<string, DepartureSeats>;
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
          const seats = days.get(date);
          if (seats === undefined) return {};
          const look = SEARCH_LOOK.departureDay[seats];
          const shown = date === value ? look.chosen : look.free;
          const words = t(`search.form.departureSeats.${seats}`);
          return {
            'aria-label': t('search.form.departureDay', {
              day: dayjs(date).locale('ru').format('D MMMM YYYY'),
              seats: words,
            }),
            title: words,
            'data-seats': seats,
            style: { backgroundColor: shown.background, color: shown.color, fontWeight: 700 },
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
): {
  kind: 'loading' | 'shown' | 'none' | 'failed';
  /** The seats the days of the answer have, the best first: the legend. */
  seats: DepartureSeats[];
  silent: string[];
} | null {
  if (!chosen) return null;
  if (query.isError) return { kind: 'failed', seats: [], silent: [] };
  if (query.isPlaceholderData === true) return { kind: 'loading', seats: [], silent: [] };
  const { data } = query;
  if (data === undefined) {
    return query.isPending ? { kind: 'loading', seats: [], silent: [] } : null;
  }
  if (!data.suppliers.some((one) => one.ok)) return { kind: 'failed', seats: [], silent: [] };
  const seats = DEPARTURE_SEATS.filter((kind) => data.days.some((day) => day.seats === kind));
  return {
    kind: seats.length === 0 ? 'none' : 'shown',
    seats,
    silent: data.suppliers.filter((one) => !one.ok).map((one) => one.name),
  };
}

/**
 * The line under the dates (stage 10, part 74): the days with departures load, are none, or were
 * not got — grey, never an error of the form; who did not answer, when another did. With days — the
 * legend of their colours (part 75): a square of the fill and the words of each kind there is.
 */
export function DepartureDatesNote({
  chosen,
  query,
}: {
  chosen: boolean;
  query: DepartureDatesQuery;
}) {
  const { t } = useTranslation();
  const note = departureNoteOf(chosen, query);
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
        {note.seats.map((seats) => {
          const look = SEARCH_LOOK.departureDay[seats].free;
          return (
            <Group key={seats} gap={4} wrap="nowrap">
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
                {t(`search.form.departureSeats.${seats}`)}
              </Text>
            </Group>
          );
        })}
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

#### Правка `apps/admin/src/search/search-form.tsx`

Было:

```tsx
import {
  type SearchFormErrors,
  type SearchFormField,
  type SearchFormValues,
  toPanelRequest,
  toSearchQuery,
} from './search-form-values.js';
```

Стало:

```tsx
import {
  departurePartyOf,
  type SearchFormErrors,
  type SearchFormField,
  type SearchFormValues,
  toPanelRequest,
  toSearchQuery,
} from './search-form-values.js';
```

#### Правка `apps/admin/src/search/search-form.tsx`

Было:

```tsx
  const departureDates = useDepartureDates(values.departure, values.country);
  const departures = useMemo(
    () => new Set(departureDates.data?.dates ?? []),
    [departureDates.data],
  );
```

Стало:

```tsx
  // The seats of each day are those for the party of the form (stage 10, part 75).
  const departureDates = useDepartureDates(
    values.departure,
    values.country,
    departurePartyOf(values),
  );
  const departureDays = useMemo(
    () => new Map((departureDates.data?.days ?? []).map((day) => [day.date, day.seats] as const)),
    [departureDates.data],
  );
```

#### Правка `apps/admin/src/search/search-form.tsx`

Было:

```tsx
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
```

Стало:

```tsx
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
```

#### Правка `apps/admin/e2e/search-mock.ts`

Было:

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
```

Стало:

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
  return {
    dates: days.map((day) => day.date),
    days,
    suppliers: [
      { supplier: 'kompas', name: 'Kompas', ok: true },
      { supplier: 'crystalbay', name: 'Crystal Bay', ok: true },
    ],
  };
}
```

#### Правка `apps/admin/e2e/shots.ts`

Было:

```ts
    { name: 'search-form', path: '/search', steps: filled },
    // The calendar of the dates with the days of departure in green (stage 10, part 74).
    {
```

Стало:

```ts
    // With the legend of the colours of the days under the dates (stage 10, part 75).
    { name: 'search-form', path: '/search', steps: [...filled, { wait: 800 }] },
    // The calendar of the dates with the days of departure coloured by the seats (stage 10, parts
    // 74 and 75).
    {
```

- [ ] **Step 4: Тесты проходят, коммит**

```bash
pnpm --filter @amin/admin typecheck
pnpm exec vitest run --project admin apps/admin/src/search apps/admin/src/pages/search-page.spec.tsx
pnpm exec eslint <изменённые файлы> && pnpm exec prettier --check <изменённые файлы>
git add apps/admin
git commit -m "feat(admin): stage 10, part 75 — the days of the calendar coloured by the seats, their legend, the party asked"
```

Выводы — в «Выводах применения».

### Task 3: Размещение `… one exb` — доп. кровати номера словом, дети по `N+M`

**Files:**
- Modify: `apps/api/src/search/suitable-variant.ts`
- Tests: `apps/api/src/search/suitable-variant.spec.ts`, `apps/api/src/search/search-panel.spec.ts` (тест части 73)

- [ ] **Step 1: Тесты**

#### Правка `apps/api/src/search/suitable-variant.spec.ts`

Было:

```ts
    ['2+3(2-5,99)(6-11,99)(6-11,99) 1 EXB', [2, 6, 11], 'unknown'],
```

Стало:

```ts
    ['2+3(2-5,99)(6-11,99)(6-11,99) 1 EXB', [2, 6, 11], 'unknown'],
    // Stage 10, part 75 (the owner, 2026-12-08: «3. найди в интернете что означает»; EXB — an
    // extra bed): the extra beds of the room in words, and counted against as many children as
    // `N+M` names — `2+2(4-11,99)one exb` (Wyndham Grand Phu Quoc, the message of a manager): one
    // extra bed for two children, their ages written once; how the second sleeps it does not tell.
    ['2+2(4-11,99)one exb', [5, 8], 'unknown'],
    ['2+2(4-11,99)ONE EXB', [5, 8], 'unknown'],
    ['2+2(4-11,99)two exb', [5, 8], 'yes'],
    ['2+1(4-11,99)one exb', [5], 'yes'],
    ['2+1(2-11,99) one extra bed', [5], 'yes'],
    ['2+2(2-11,99) 2 EXB', [5, 8], 'yes'],
    ['2+2(2-11,99) 1 EXB', [5, 8], 'unknown'],
    ['2+2(2-11,99) No EXB', [5, 8], 'no'],
    ['2+2(2-11,99) No EXB', [1, 5], 'no'],
    // The owner, 2026-12-08: an infant takes no extra bed of the room — one extra bed is enough for
    // the child of 5 beside an infant in a cot.
    ['2+2(0-11,99) 1 EXB', [1, 5], 'yes'],
    ['2+2(0-11,99)one exb', [1, 5], 'yes'],
    // Kompas marks each place: one place written for two children still does not tell.
    ['2+2(0-11,99)', [3, 9], 'unknown'],
```

#### Правка `apps/api/src/search/suitable-variant.spec.ts`

Было:

```ts
    ['2+2(2-5,99)(6-11,99)exb', [5, 8], 0],
```

Стало:

```ts
    ['2+2(2-5,99)(6-11,99)exb', [5, 8], 0],
    // Stage 10, part 75: both children on places of children, the room without an extra bed.
    ['2+2(2-11,99) No EXB', [5, 8], 2],
    ['2+2(2-11,99) No EXB', [1, 5], 1],
    ['2+2(4-11,99)one exb', [5, 8], 0],
```

#### Правка `apps/api/src/search/search-panel.spec.ts`

Было:

```ts
    expect(family('2+1(2-11,99)E-BED', [5]).childBed).toEqual({ bed: 'own', children: 1 });
    expect(family('2+2(4-11,99)one exb', [5, 8]).childBed).toEqual({ bed: 'own', children: 2 });
  });
```

Стало:

```ts
    expect(family('2+1(2-11,99)E-BED', [5]).childBed).toEqual({ bed: 'own', children: 1 });
    // Stage 10, part 75: two extra beds of the room for two children; none — both share.
    expect(family('2+2(4-11,99)two exb', [5, 8]).childBed).toEqual({ bed: 'own', children: 2 });
    expect(family('2+2(2-11,99) No EXB', [5, 8]).childBed).toEqual({
      bed: 'shared',
      children: 2,
    });
  });
```

#### Правка `apps/api/src/search/search-panel.spec.ts`

Было:

```ts
    expect(family('2+2(2-11,99)(2-11,99)', [5, 8]).childBed).toBeNull();
```

Стало:

```ts
    expect(family('2+2(2-11,99)(2-11,99)', [5, 8]).childBed).toBeNull();
    // Stage 10, part 75: the sample of the owner — one extra bed of the room for two children; how
    // the second sleeps the placement does not tell (part 73 read it «у детей свои места»).
    expect(family('2+2(4-11,99)one exb', [5, 8]).childBed).toBeNull();
```

- [ ] **Step 2: Тесты падают; выборки до правки**

```bash
pnpm exec vitest run --project 'api (unit)' apps/api/src/search/suitable-variant.spec.ts apps/api/src/search/search-panel.spec.ts
```

До правки кода снят дамп выборок (во временной папке, не в репозитории): по каждому из 794 вариантов 89 случаев `apps/api/test/fixtures/samo/variants/variants.json` — размещение, `childBedOf` и `childrenWithoutBed` для состава случая, и выбор `chooseVariant` случая (877 строк). После кода — тот же дамп и сравнение; вывод — в «Выводах применения».

- [ ] **Step 3: Код**

#### Правка `apps/api/src/search/suitable-variant.ts`

Было:

```ts
 * price is not read: the live answers set it for a bunk bed and an extra bed too (`BUNK-BED`,
 * `4+1(2-11,99)E-BED`), and for `ABF` at one hotel of two. What a placement does not tell is
 * `unknown`, never a guess.
 */
```

Стало:

```ts
 * price is not read: the live answers set it for a bunk bed and an extra bed too (`BUNK-BED`,
 * `4+1(2-11,99)E-BED`), and for `ABF` at one hotel of two. What a placement does not tell is
 * `unknown`, never a guess. Stage 10, part 75 (the owner, 2026-12-08, of `2+2(4-11,99)one exb`:
 * «найди в интернете что означает» — EXB is an extra bed, nothing more is written of it): the
 * extra beds of the room may be written in words (`one exb`), and they are counted against as many
 * children as `N+M` names when the ages are written fewer times — one extra bed for two children
 * does not tell how the second sleeps.
 */
```

#### Правка `apps/api/src/search/suitable-variant.ts`

Было:

```ts
/** Crystal Bay: the extra beds of the room (`1 EXB`). */
const ROOM_EXTRA_BEDS = /(\d+)\s*exb\b/iu;
```

Стало:

```ts
/**
 * Crystal Bay: the extra beds of the room (`1 EXB`); also in words (stage 10, part 75: `one exb`,
 * `one extra bed`).
 */
const ROOM_EXTRA_BEDS = /(?:(\d+)|\b(one|two|three|four))\s*(?:exb|extra\s*beds?)\b/iu;
/** The numbers of extra beds written in words. */
const BED_NUMBERS: Readonly<Record<string, number>> = { one: 1, two: 2, three: 3, four: 4 };
```

#### Правка `apps/api/src/search/suitable-variant.ts`

Было:

```ts
const PLACE_WITH_BED = /e-?bed|exb|extra\s*bed|bunk|sofa/iu;
```

Стало:

```ts
const PLACE_WITH_BED = /e-?bed|exb|extra\s*bed|bunk|sofa/iu;

/** The extra beds of a match of ROOM_EXTRA_BEDS or CHILD_EXTRA_BEDS: a number, or one in words. */
function extraBedsOf(match: RegExpExecArray): number {
  const word = match[2]?.toLowerCase();
  return word === undefined ? Number(match[1]) : (BED_NUMBERS[word] ?? 0);
}

/**
 * The children on places of children of a placement (stage 10, part 75): a place of each age
 * written (`written`), or as many as `N+M` at its start names when more — `2+2(4-11,99)one exb`:
 * two children, their ages written once for both.
 */
function childPlacesOf(text: string, written: number): number {
  const places = PLACES.exec(text);
  return Math.max(written, places === null ? 0 : Number(places[2]));
}
```

#### Правка `apps/api/src/search/suitable-variant.ts`

Было:

```ts
  if (children.length === 0) return 'yes';
  if (ROOM_WITHOUT_EXTRA_BED.test(text) || SHARING.test(text)) {
    return children.length > infants ? 'no' : 'unknown';
  }
  const extraBeds = ROOM_EXTRA_BEDS.exec(text) ?? CHILD_EXTRA_BEDS.exec(text);
  if (extraBeds !== null) return Number(extraBeds[1]) >= children.length ? 'yes' : 'unknown';
```

Стало:

```ts
  if (children.length === 0) return 'yes';
  // The extra beds of the whole room are counted against every child on a place of a child, but an
  // infant takes none (the owner, 2026-12-08: it sleeps in a cot).
  const childPlaces = childPlacesOf(text, children.length);
  if (ROOM_WITHOUT_EXTRA_BED.test(text) || SHARING.test(text)) {
    return childPlaces > infants ? 'no' : 'unknown';
  }
  const extraBeds = ROOM_EXTRA_BEDS.exec(text) ?? CHILD_EXTRA_BEDS.exec(text);
  if (extraBeds !== null) {
    return extraBedsOf(extraBeds) >= childPlaces - infants ? 'yes' : 'unknown';
  }
```

#### Правка `apps/api/src/search/suitable-variant.ts`

Было:

```ts
      : ROOM_WITHOUT_EXTRA_BED.test(text) || SHARING.test(text)
        ? children.length
        : children.filter((child) => PLACE_WITHOUT_BED.test(child[3] ?? '')).length;
```

Стало:

```ts
      : ROOM_WITHOUT_EXTRA_BED.test(text) || SHARING.test(text)
        ? childPlacesOf(text, children.length)
        : children.filter((child) => PLACE_WITHOUT_BED.test(child[3] ?? '')).length;
```

- [ ] **Step 4: Тесты проходят, выборки после правки, коммит**

```bash
pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json
pnpm exec vitest run --project 'api (unit)' apps/api/src/search apps/api/src/ai
pnpm exec eslint apps/api/src/search/suitable-variant.ts apps/api/src/search/suitable-variant.spec.ts apps/api/src/search/search-panel.spec.ts
pnpm exec prettier --check apps/api/src/search/suitable-variant.ts apps/api/src/search/suitable-variant.spec.ts apps/api/src/search/search-panel.spec.ts
git add apps/api
git commit -m "fix(search): stage 10, part 75 — one extra bed of the room for two children does not tell a bed of each (one exb)"
```

Выводы и сравнение выборок — в «Выводах применения».

### Task 4: Документы, проверки, снимки

**Files:**
- Modify: `docs/superpowers/plans/2026-11-17-stage-10/README.md` («Части», «Итоги частей», «Переносы»)
- Create: `docs/superpowers/plans/2026-11-17-stage-10/75-shots/*.png`

- [ ] **Step 1: Документы**

#### Правка `docs/superpowers/plans/2026-11-17-stage-10/README.md`

Было:

```
Поиск, цены, ночной календарь бота не меняются. Миграций нет | `claude/determined-mendel-z48lat` |
```

Стало:

```
Поиск, цены, ночной календарь бота не меняются. Миграций нет | `claude/determined-mendel-z48lat` |
| 75 | `75-seats-colours-one-exb.md` | Решения владельца 2026-12-08 на вопросы части 74: «1. оставить. 2. только дни с местами. там где нет мест но есть вылеты красить красным. а где мало мест желтым. 3. найди в интернете что означает». А: дни календаря «Поиска туров» по местам на рейс для состава формы — зелёный «есть места» (`valid` 2, 5), жёлтый «мало мест» (3), красный «мест нет» (7), светло-синий «есть вылеты, места неизвестны» (1, 4, 6 и прочие); заливка, выбранный — темнее; легенда под датами вместо «Зелёным отмечены…». Сервер: `listCheckInSeats` (SAMO `SearchTour_CHECKIN` с `ADULT`, `CHILD`), маршрут `GET /api/search/departure-dates?…&adults=&children=` (по умолчанию 2 и 0), ответ `days: [{ date, seats }]` и прежний `dates`, на день — лучший статус поставщиков, кэш с составом; галочки поставщиков не учитываются. Б: `childBedOf` — доп. кровати номера словом (`one exb`), дети на детских местах по `N+M`: `2+2(4-11,99)one exb` для двух детей — «не сказано» (было «у детей свои места»); выбор варианта на выборках не меняется. Миграций нет | `claude/determined-mendel-z48lat` |
```

#### Правка `docs/superpowers/plans/2026-11-17-stage-10/README.md`

Было:

```
- Проверено: см. «Выводы применения» плана; снимки — `74-shots/`.

## Переносы
```

Стало:

```
- Проверено: см. «Выводы применения» плана; снимки — `74-shots/`.

### Часть 75 — дни календаря по местам; размещение `… one exb`

- Ветка `claude/determined-mendel-z48lat`, перемотана на `main` `3cf95c2` (слита часть 74) перед началом; простая часть — шаг 1; план `75-seats-colours-one-exb.md` применён один раз, коммит на задачу. Миграций нет.
- Решения владельца 2026-12-08 (вопросы части 74 и вопрос части 73 об `one exb`): «1. оставить. 2. только дни с местами. там где нет мест но есть вылеты красить красным. а где мало мест желтым. 3. найди в интернете что означает».
- Сервер: `SamoAdapter.listCheckInSeats(город, страна, { adults, children })` — `SearchTour_CHECKIN` с `ADULT`/`CHILD`, цифры `valid` → `seats`/`few`/`unknown`/`none` (`checkInSeatsOf`, `checkInDays`); `listCheckIns` ночного календаря — как был. `DepartureDates.of(город, страна, состав)` — лучший статус дня у поставщиков (`mergeDepartureDays`, `DEPARTURE_SEATS`), ключ кэша «поставщик:город:страна:взрослых:детей». Контракт: `adults` (1–9, 2), `children` (0–3, 0), ответ `{ dates, days, suppliers }`.
- Админка: дни — четыре заливки (`SEARCH_LOOK.departureDay.seats/few/none/unknown`), `aria-label`/`title` словами, `data-seats`; легенда «Цвета дней календаря»; `useDepartureDates(город, страна, состав)` — состав через 400 мс тишины, цвета прежнего состава остаются, пока грузится новый; `departurePartyOf`.
- Б: `childBedOf`/`childrenWithoutBed` (`search/suitable-variant.ts`) — `one`–`four exb`/`extra bed` как число, дети на детских местах по `N+M` в ветках доп. кроватей номера; на 794 вариантах выборок не изменился ни один результат и ни один выбор (см. план).
- Проверено: см. «Выводы применения» плана; снимки — `75-shots/`.

## Переносы
```

#### Правка `docs/superpowers/plans/2026-11-17-stage-10/README.md`

Было:

```
| Часть 73 | Размещение `2+2(4-11,99)one exb` (пример владельца) разбор бота (`childBedOf`) читает «у каждого ребёнка своё место» (одно место ребёнка с `exb`), хотя «one exb» для двух детей может значить одну доп. кровать на двоих — пометка в колонке «у детей свои места» | На решение владельца: менять ли разбор (это и список/подбор бота) |
```

Стало:

```
| Часть 73 | Размещение `2+2(4-11,99)one exb` (пример владельца) разбор бота (`childBedOf`) читает «у каждого ребёнка своё место» (одно место ребёнка с `exb`), хотя «one exb» для двух детей может значить одну доп. кровать на двоих — пометка в колонке «у детей свои места» | Закрыто решением владельца 2026-12-08: «3. найди в интернете что означает» — EXB — доп. кровать; `one exb` читается как одна доп. кровать на номер: для двух детей — «не сказано» (бот: «уточнит менеджер», в таблице пометки нет) (часть 75) |
```

#### Правка `docs/superpowers/plans/2026-11-17-stage-10/README.md`

Было:

```
| Часть 74 | Зелёные — все дни с любыми турами направления (цифра `valid` не `0`), без учёта мест, типа рейса и состава; цифры статусов (2 — места на чартер, 3 — мало мест, 5 — регулярные, 7 — овербукинг) не различаются | Если попросит владелец (например, отдельный цвет «мало мест») |
| Часть 74 | Зелёным показываются дни всех включённых поставщиков направления, даже если менеджер снял галочку поставщика в «Ещё параметрах» — поиск его не спросит | На решение владельца |
| Часть 74 | День «мест нет, разрешён овербукинг» (цифра 7) тоже зелёный: зелёный — любой день с турами | На решение владельца |
```

Стало:

```
| Часть 74 | Зелёные — все дни с любыми турами направления (цифра `valid` не `0`), без учёта мест, типа рейса и состава; цифры статусов (2 — места на чартер, 3 — мало мест, 5 — регулярные, 7 — овербукинг) не различаются | Закрыто решением владельца 2026-12-08: «2. только дни с местами. там где нет мест но есть вылеты красить красным. а где мало мест желтым» — зелёный 2 и 5, жёлтый 3, красный 7, «места неизвестны» 1 и прочие, для состава формы (часть 75) |
| Часть 74 | Зелёным показываются дни всех включённых поставщиков направления, даже если менеджер снял галочку поставщика в «Ещё параметрах» — поиск его не спросит | Закрыто решением владельца 2026-12-08: «1. оставить» |
| Часть 74 | День «мест нет, разрешён овербукинг» (цифра 7) тоже зелёный: зелёный — любой день с турами | Закрыто решением владельца 2026-12-08: «2. только дни с местами. там где нет мест но есть вылеты красить красным» — красный (часть 75) |
| Часть 75 | После выкладки, живой Kompas (и Crystal Bay), «Поиск туров», Бишкек → Вьетнам, Алматы → Турция, 2 взрослых и 2 + 1 ребёнок: какие цифры `valid` приходят с `ADULT`/`CHILD` (журнал или `supplier-probe`). Если все `1` — календарь будет весь светло-синий «места неизвестны»: тогда нужен другой источник статуса мест (например, `SearchTour_ALL`, `SearchTour_NIGHTS` с `places`, `place_date` или места рейса из цен); время первого ответа с составом (без него было 5–15 с у Kompas) и время после смены состава; совпадают ли жёлтые и красные дни с кабинетом поставщика | Координатор после выкладки |
| Часть 75 | Подтвердить у менеджера или поставщика (Kompas, Wyndham Grand Phu Quoc), что `2+2(4-11,99)one exb` — одна доп. кровать на номер (второй ребёнок — без своего места или на другом месте), а не по кровати каждому ребёнку; если по кровати каждому — вернуть «у детей свои места» для `one exb` | Владелец / менеджер |
| Часть 75 | Старая вкладка браузера (админка до части 75) получает ответ с `dates` и красит зелёным все дни с вылетами, как в части 74, пока её не перезагрузят | Не мешает |
```

- [ ] **Step 2: Проверки**

```bash
pnpm test:unit
pnpm typecheck
pnpm lint
pnpm format:check
pnpm build
pnpm exec vitest run --project 'api (integration)' apps/api/test/departure-dates.int-spec.ts apps/api/test/destination-calendar.int-spec.ts apps/api/test/search-panel.int-spec.ts   # на временном PostgreSQL 16
bash scripts/e2e-smoke.sh   # на той же базе
SHOTS_DIR=docs/superpowers/plans/2026-11-17-stage-10 node apps/admin/e2e/shots.ts 75-shots search-calendar --mock --widths=1440,390
SHOTS_DIR=docs/superpowers/plans/2026-11-17-stage-10 node apps/admin/e2e/shots.ts 75-shots search-form --mock --widths=1440,390
```

Выводы — в «Выводах применения».

- [ ] **Step 3: Коммит**

```bash
git add docs
git commit -m "docs: stage 10, part 75 — the days of the calendar by the seats; one exb"
```

## Переносы

| Что | Куда |
| --- | --- |
| Какие цифры `valid` отдаёт Kompas с `ADULT`/`CHILD`; если все `1` — другой источник статуса мест | Координатор после выкладки |
| Подтвердить смысл `one exb` у менеджера или поставщика | Владелец / менеджер |

## Выводы применения

- Номер части: перед началом и в конце (`git ls-tree origin/main …/2026-11-17-stage-10`) заняты 70 (слита владельцем в `main` `1614545` во время работы), 73, 74; 75 свободен.
- Задача 1 применена один раз: `STEP=1` — `search-panel.spec.ts`: `Tests  7 failed | 7 passed (14)` (новые проверки состава и `days`); `samo-check-in-seats.spec.ts` и `departure-dates.spec.ts`: `Test Files  2 failed (2)`, `Tests  26 failed | 2 passed (28)` (`checkInSeatsOf is not a function`, `adapter.listCheckInSeats is not a function`, `mergeDepartureDays` нет; проходят сразу только «asks the days of the night calendar of the bot as before: no party» и «keeps the days an hour by default» — прежнее поведение). `STEP=3` (код) → `search-panel.spec.ts` 14 из 14; `samo-check-in-seats`, `departure-dates`, `src/destinations` — `Test Files  4 passed (4)`, `Tests  34 passed (34)`; типы `contracts` и `api` — без ошибок. prettier переносил две строки `departure-dates.spec.ts` — исправлено в коде и в блоке плана. «План = дерево» (`HEAD` до задачи + шаги 1 и 3 во временной копии): 9 файлов, 0 расхождений. Коммит `9c042ac`.
- Задача 2 применена один раз: `STEP=1` — `Test Files  3 failed (3)`, `Tests  5 failed | 69 passed (74)` (легенды «Цвета дней календаря» нет; `departureNoteOf` без `seats`; `departurePartyOf is not a function`); второй тест страницы (загрузка, «не показывают», «не получены») проходит и до кода — прежнее поведение с новой формой ответа. `STEP=3` → `apps/admin/src/search` и `search-page.spec.tsx`: `Test Files  7 passed (7)`, `Tests  102 passed (102)`; `typecheck` — без ошибок. prettier — четыре переноса строк (`search-page.spec.tsx`, `search-form.tsx`, `use-search.ts`, `departure-dates.spec.ts`), исправлены в коде и в тексте плана. «План = дерево»: 12 файлов, 0 расхождений. Коммит `dd450d0`.
- Задача 3 применена один раз: `STEP=1` — `Test Files  2 failed (2)`, `Tests  8 failed | 77 passed (85)`: `2+2(4-11,99)one exb` и `ONE EXB` с детьми 5 и 8 — `expected 'yes' to be 'unknown'`, `2+2(2-11,99) 1 EXB` — то же, `2+2(2-11,99) No EXB` с детьми 1 и 5 — `expected 'unknown' to be 'no'`, `childrenWithoutBed` `No EXB` — `expected 1 to be 2` и `expected +0 to be 1`, таблица части 73 — `expected { bed: 'shared', children: 1 } …` и `expected { bed: 'own', children: 2 } to be null`. `STEP=3` → `src/search` и `src/ai`: `Test Files  154 passed (154)`, `Tests  1506 passed (1506)`. «План = дерево»: 3 файла, 0 расхождений. Коммит `86c1631`.
- **Выборки (задача Б).** Дамп до правки и после (`childBedOf` и `childrenWithoutBed` каждого из 794 вариантов 89 случаев для состава случая, плюс выбор `chooseVariant` каждого случая — 877 строк) совпал побайтно: ни один результат разбора и ни один выбранный вариант записанных ответов не изменился. Тесты, которые считают по выборкам, — без правок: «says no only where a placement of the samples says so» (`yes: 301, no: 140, unknown: 155`) и «changes the variant of these cases of the samples, and of no other» (27 случаев) проходят. Изменились только размещения, которых в выборках нет: доп. кровати номера словом (`one exb`, `one extra bed`) и `N+M` больше числа групп при `No EXB`/`N EXB`/`sharing` (`2+2(2-11,99) No EXB`, `2+2(2-11,99) 1 EXB`). Сужать правку не понадобилось: ветка пометок мест Kompas не тронута, а в ветках доп. кроватей номера выборки пишут группу на каждого ребёнка.
- Задача 4: документы (`STEP=1`, README — строка 75 в «Частях», «Часть 75» в «Итогах», вопросы частей 73 и 74 закрыты, три новые строки «Переносов»), затем проверки на всей ветке:
  - `pnpm test:unit` — `Test Files  433 passed (433)`, `Tests  4481 passed | 1 skipped (4482)`;
  - `pnpm typecheck` — три пакета без ошибок; `pnpm lint` — без замечаний; `pnpm format:check` — «All matched files use Prettier code style!»;
  - `pnpm build` — успешно (admin: «check-no-eval: 67 chunks load without new Function()», `search-page` 97,65 kB; api: Done);
  - интеграционные на PostgreSQL 16 во временной папке (`/tmp/pg75`, порт 55432, `uuidv7()` в `template1`, как в частях 65, 73, 74; без `NODE_OPTIONS`/`NODE_EXTRA_CA_CERTS`/`SSL_CERT_FILE`/`NODE_PATH`): `departure-dates.int-spec.ts`, `destination-calendar.int-spec.ts`, `search-panel.int-spec.ts` — `Test Files  3 passed (3)`, `Tests  25 passed (25)`;
  - `bash scripts/e2e-smoke.sh` (та же база): `migrate: "applied":110`, `e2e exit: 0 4 passed`, `web exit: 0`, `error lines: 0`; база остановлена и удалена;
  - снимки (админка `vite --port 5273`, API — мок `search-mock.ts`, Алматы → Вьетнам): `search-calendar` и `search-form`, 1440 и 390 — везде `x=0 y=1`. `75-shots/search-calendar-1440.png`, `-390.png`: открыт календарь «Вылет по», русская неделя с понедельника; дни с местами — светло-зелёные (выбранный 15-е — сплошной зелёный), «мало мест» — жёлтые, «мест нет» — светло-красные заливкой (12, 19, 26), «места неизвестны» — светло-синие; выходные без вылетов — красные цифры без заливки (13, 20, 27) — с «мест нет» не путаются. `75-shots/search-form-1440.png` — легенда под датами: «есть места», «мало мест», «есть вылеты, места неизвестны», «мест нет» (в узкой колонке «Когда» на 1440 переносится на вторую строку); на 390 легенда ниже первого экрана (`search-form-390.png`) и закрыта календарём (`search-calendar-390.png`).
- Полный `pnpm check` не запускался: интеграционные тесты в этой среде целиком падают на PostgreSQL 16 (часть 65); полный прогон — CI. Живых запросов к поставщикам нет; `playwright install` не запускался.
- `apply-step.mjs` в среде нет — применение `apply-plan.mjs` (тот же смысл, что в частях 65, 73, 74; вне репозитория).

## Исправление итоговой проверки

- **Тест смены состава** (`search-page.spec.tsx`): два `selectOptions` подряд на медленной машине дольше `DEPARTURE_PARTY_WAIT_MS` (400 мс) пускали промежуточный запрос `adults=2&children=1`, и `toEqual` из двух строк падал. Теперь тест ждёт последний запрос `adults=3&children=1`, а промежуточный отбрасывает фильтром; код приложения не менялся. Файл прогнан три раза: `Tests  52 passed (52)` каждый раз.
- **Цифры жёлтого дня** (`theme.ts`, `SEARCH_LOOK.departureDay`, вид `few`, свободный день): `yellow-9` на `yellow-2` давал контраст около 2.5:1; `dark-7` — больше 12:1. Выбранный жёлтый день задан отдельно (`yellow-5` с чёрными цифрами) и читается. Теста на это значение нет. Снимки `search-calendar-1440.png`, `-390.png` пересняты (`x=0 y=1`); `search-form-*` перегнаны, на них жёлтых дней нет.
- **README этапа**: в строку проверки части 75 на живом Kompas дописан случай ошибки `SearchTour_CHECKIN` с составом; добавлены две строки «на решение владельца» — нагрузка при переборе состава и `1 EXB` с младенцем.
- **Замечание 5 — решение владельца 2026-12-08: «Правильнее второй вариант»** (`2+2(0-11,99) 1 EXB` с ребёнком до 2 лет и ребёнком постарше: у ребёнка своё место, младенец в детской кроватке доп. кровать не занимает). `childBedOf`: `extraBedsOf(extraBeds) >= childPlaces - infants`, где `infants` — дети младше `ownBedFrom`. Тест первым: `2+2(0-11,99) 1 EXB` и `2+2(0-11,99)one exb` с детьми 1 и 5 — `Tests  2 failed | 74 passed (76)`; после правки `Tests  74 passed (74)`. Закрепляющие строки (`2+2(2-11,99) 1 EXB` и `2+2(4-11,99)one exb` с детьми 5 и 8 — `unknown`, `No EXB` с детьми 1 и 5 — `no`, `2+1(4-11,99)one exb` — `yes`) уже были в таблице и проходят до и после. Он же подтвердил («да верно»), что `one exb` — одна доп. кровать на номер.
