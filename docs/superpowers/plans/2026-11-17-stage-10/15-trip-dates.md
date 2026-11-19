# Этап 10, часть 15 — даты поездки и соседние даты дешевле

> Порядок — `docs/superpowers/PROCESS.md`, «Облегчённый порядок»: часть меняет список отелей и цены — после автора одна итоговая проверка (opus) и одно исправление.

**Источник.** `.claude/tasks/task.md` (по `main` `d1dcdbe0`): «Задача 7» (пункты 1–7), «Задача 6» (пункты 1–4), «Решения владельца» № 4: «даты поездки — от 3 до 21 дня между датами; добор по длине тура — от 3 до 14 ночей».

**Откуда взят код плана.** Текст написан сразу с полным кодом; код отдельно не собирался. План применён один раз к ветке `stage-10-part-15` от `main` `4608c7b4` (новые файлы — `apply-step.mjs`, правки — блоками «было → стало» этого текста), коммит на задачу; выводы — в итогах части карты этапа.

## Проверено у Kompas (координатор, сервер, 2026-11-19, только чтение)

Запрос `SearchTour_PRICES`, Бишкек (912) → Вьетнам (32), 2 взрослых, `FREIGHT=1`, `PARTITION_PRICE=128`:

1. Вылет 05.01, `NIGHTS_FROM=3`, `NIGHTS_TILL=14` → одна строка: 05.01 / 7 ночей / 3 089,48. Группировка 128 с диапазоном ночей даёт одну строку на дату вылета — самую дешёвую, со своим числом ночей.
2. Окно 02–08.01, ночи 3–14 → две строки: 07.01 / 7 н / 2 540,38 и 05.01 / 7 н / 3 089,48.
3. Окно 05–12.01, ночи 7–7 → четыре строки: 12.01 / 2 260,38, 09.01 / 2 400,38, 07.01 / 2 540,38, 05.01 / 3 089,48 — каждая дата вылета окна, и 05.01, которая при группировке 32 выпадала.
4. 129 и 132 ведут себя как 128; 130 даёт 100 строк одной даты — не используется.

Запросы 0,9–1,6 с. Окно длиннее 31 дня поставщик отклоняет (error 101).

**Ограничение:** на дату видна только самая дешёвая длина поездки из диапазона ночей запроса. Поэтому для соседней даты дешевле (задача 6: сравнивать одинаковую длину) и для `dates` окна запрос идёт с ночами клиента; запрос с ночами 3–14 — только когда основной поиск пуст (`other_lengths`).

## Что меняется

| Где | Было | Стало |
| --- | --- | --- |
| Даты клиента | Описание `search_tours`: «даты — всё окно… а не одна дата»; двух дат поездки некуда положить | Описание: две даты без ночей (3–21 день) — вылет и возвращение (`check_in_from`, `return_date`), окно — только когда клиент назвал окно, неясно — один вопрос. Поле `return_date`: ночи считает код |
| Защита в коде | — | Окно в днях = ночам (`nights_from` = `nights_to` = `check_in_to` − `check_in_from`, 3–21) — поиск на первую дату, в ответе `dates_read_as_trip: true` |
| Точная дата, туры есть | — | Один запрос к каждому ответившему поставщику: ± `search.nearDatesDays` (3) дня, ночи клиента, группировка по датам → `cheaper_date` (дата, ночей, цена, `cheaper_by`), если дешевле хотя бы на `search.nearDatesPercent` (5) % |
| Окно, туры есть | `dates`/`cheapest_dates` — по найденным предложениям (окно от 7 дней) | Один запрос по датам на всё окно с ночами клиента → `dates`/`cheapest_dates` по каждой дате вылета окна, окно любой длины; запрос не удался — как раньше |
| Пусто | `no_flight_seats`, `nearest_dates` (часть 9) | Сначала один запрос: ± 3 дня, ночи 3–14 → есть вылет в даты клиента на другое число ночей — `other_lengths` (вылет, ночей, возвращение, цена «от»), запросы части 9 не идут; нет — как раньше |
| Не применяется | — | `rooms`, `find_hotel_tours`, Новый год, поиск из другого города (`departure_changed`) — поведение прежнее |

## Global Constraints

1. Полный `pnpm check` не запускается (решение владельца 2026-11-19): проверка типов всех пакетов, eslint и prettier по изменённым файлам, затронутые файлы тестов по одному, тесты админки одним прогоном, `pnpm build`.
2. Живая модель и сервер не используются. Миграций нет: две настройки — с умолчаниями в `packages/contracts/src/settings.ts`.
3. На один поиск — не больше одного дополнительного запроса к каждому поставщику (кроме пустого поиска без `other_lengths`: там после него — запросы части 9, как раньше); из запаса `search.maxRequestsPerSearch`, при найденных турах один запрос остаётся рейсам списка (часть 6); общий предел времени `NEAR_DATES_MS` = 6 с; сбой, нет запаса или нет ответа — поля нет.
4. Промпт (`AI_RULES` + описания инструментов) — не больше +600 знаков.

---
### Task 1: Настройки и чистые функции дат

**Files:**
- Create: `apps/api/src/search/near-dates.ts`, `apps/api/src/search/near-dates.spec.ts`
- Modify: `packages/contracts/src/settings.ts`, `packages/contracts/src/settings.spec.ts`, `packages/contracts/src/setting-lines.spec.ts`, `apps/admin/src/i18n/ru.ts`

- [ ] **Step 1: Тест (падает: модуля нет)**

Создайте `apps/api/src/search/near-dates.spec.ts`:

```ts
import { describe, expect, it } from 'vitest';
import type { NearestDate } from './empty-look.js';
import {
  cheaperDate,
  nearWindow,
  OTHER_LENGTHS_MAX,
  otherLengths,
  tripOf,
  TRIP_DAYS_MAX,
  TRIP_DAYS_MIN,
} from './near-dates.js';

const row = (checkIn: string, price: number, nights = 7, currency = 'USD'): NearestDate => ({
  checkIn,
  nights,
  price,
  currency,
  priceKgs: null,
});

describe('the dates of a trip (stage 10, part 15: the agency’s task 7)', () => {
  it('reads a window as long as its nights as the dates of a trip: the departure on the first', () => {
    // «05.01–12.01» passed as a window of the departure with 7 nights.
    expect(tripOf({ from: '2027-01-05', to: '2027-01-12' }, { from: 7, to: 7 })).toEqual({
      from: '2027-01-05',
      to: '2027-01-05',
    });
    // Two dates and nights that do not agree: a window («с 5 по 20 января на 7 ночей»).
    expect(tripOf({ from: '2027-01-05', to: '2027-01-20' }, { from: 7, to: 7 })).toBeUndefined();
    // Nights of a range, one date, or outside 3–21 days: as asked.
    expect(tripOf({ from: '2027-01-05', to: '2027-01-12' }, { from: 6, to: 8 })).toBeUndefined();
    expect(tripOf({ from: '2027-01-05', to: '2027-01-05' }, { from: 0, to: 0 })).toBeUndefined();
    expect(tripOf({ from: '2027-01-05', to: '2027-01-07' }, { from: 2, to: 2 })).toBeUndefined();
    expect(TRIP_DAYS_MIN).toBe(3);
    expect(TRIP_DAYS_MAX).toBe(21);
  });
});

describe('the window of the near dates', () => {
  it('widens the customer’s dates by the days, not before tomorrow, 31 days at most', () => {
    const today = '2027-01-01';
    expect(nearWindow({ from: '2027-01-05', to: '2027-01-05' }, 3, today, '2028-06-01')).toEqual({
      from: '2027-01-02',
      to: '2027-01-08',
    });
    expect(nearWindow({ from: '2027-01-02', to: '2027-01-02' }, 3, today, '2028-06-01')).toEqual({
      from: '2027-01-02',
      to: '2027-01-05',
    });
    // A month: the window itself, 31 days at most from its first date.
    expect(nearWindow({ from: '2027-03-01', to: '2027-03-31' }, 3, today, '2028-06-01')).toEqual({
      from: '2027-03-01',
      to: '2027-03-31',
    });
    expect(nearWindow({ from: '2027-01-05', to: '2027-01-12' }, 0, today, '2028-06-01')).toEqual({
      from: '2027-01-05',
      to: '2027-01-12',
    });
    // Not beyond the last day a search may ask.
    expect(nearWindow({ from: '2027-01-05', to: '2027-01-05' }, 3, today, '2027-01-06')).toEqual({
      from: '2027-01-02',
      to: '2027-01-06',
    });
  });
});

describe('a near date cheaper (the agency’s task 6)', () => {
  it('is the cheapest other date at least the percent cheaper than the customer’s, the difference by the code', () => {
    const rows = [
      row('2027-01-03', 1_000),
      row('2027-01-05', 1_200),
      row('2027-01-07', 900),
      row('2027-01-08', 900),
    ];
    expect(cheaperDate(rows, '2027-01-05', 5)).toEqual({ date: row('2027-01-07', 900), by: 300 });
  });

  it('is none when no date is cheaper enough, the customer’s date has no price or the currency differs', () => {
    expect(cheaperDate([row('2027-01-05', 1_000), row('2027-01-06', 960)], '2027-01-05', 5)).toBe(
      undefined,
    );
    expect(cheaperDate([row('2027-01-06', 500)], '2027-01-05', 5)).toBeUndefined();
    expect(
      cheaperDate([row('2027-01-05', 1_000), row('2027-01-06', 500, 7, 'EUR')], '2027-01-05', 5),
    ).toBeUndefined();
  });
});

describe('the other lengths of a trip (the agency’s task 7, point 4)', () => {
  it('gives the customer’s dates first, then the nearest, each with its nights and the return', () => {
    const rows = [
      row('2027-01-09', 1_100),
      row('2027-01-05', 3_089),
      row('2027-01-07', 2_540),
      row('2027-01-02', 2_000, 10),
      row('2027-01-12', 900),
    ];
    const found = otherLengths(rows, { from: '2027-01-05', to: '2027-01-05' });
    expect(found.map((one) => one.checkIn)).toEqual(['2027-01-05', '2027-01-07', '2027-01-02']);
    expect(found).toHaveLength(OTHER_LENGTHS_MAX);
    expect(otherLengths([], { from: '2027-01-05', to: '2027-01-05' })).toEqual([]);
  });
});
```

- [ ] **Step 2: Код**

Создайте `apps/api/src/search/near-dates.ts`:

```ts
import { daysBetween } from '@amin/contracts';
import { BY_DATE_MAX_DAYS, type NearestDate } from './empty-look.js';
import { addDays, type DateWindow } from './search-plan.js';

/*
 * The dates of the trip and the near dates of the AI's search (stage 10, part 15: the agency's
 * tasks 6 and 7 of 2026-11-19). «05.01–12.01» is a departure and a return, not a window; a date
 * named exactly gets the cheapest of the days around it; an empty search the other lengths of the
 * trip on its dates. The supplier is asked by date (SAMO `PARTITION_PRICE=128`: the cheapest row
 * of each date of departure, with its nights — live at Kompas, 2026-11-19). Pure functions;
 * SearchService.nearDates asks.
 */

/** The days between the two dates of a trip the owner agreed to (2026-11-19). */
export const TRIP_DAYS_MIN = 3;
export const TRIP_DAYS_MAX = 21;
/** The nights the other lengths of a trip are looked for in (the owner, 2026-11-19). */
export const OTHER_NIGHTS = { from: 3, to: 14 } as const;
/** The other lengths the model is told at most. */
export const OTHER_LENGTHS_MAX = 3;
/** How long the request of the near dates waits at most, every supplier at once. */
export const NEAR_DATES_MS = 6_000;

/**
 * The dates of a trip read from a window of the departure (the guard of the agency's task 7): as
 * many days between its dates as the nights asked (one number, 3–21) — the window is a departure on
 * its first date and the return on its last; undefined — a window as asked.
 */
export function tripOf(
  dates: DateWindow,
  nights: { from: number; to: number },
): DateWindow | undefined {
  const days = daysBetween(dates.from, dates.to);
  if (nights.from !== nights.to || nights.from !== days) return undefined;
  if (days < TRIP_DAYS_MIN || days > TRIP_DAYS_MAX) return undefined;
  return { from: dates.from, to: dates.from };
}

/**
 * The window of the near dates: the customer's dates `days` before and after, not before tomorrow
 * and not beyond `lastDay`; longer than a supplier takes by date (BY_DATE_MAX_DAYS) — the
 * customer's own dates, BY_DATE_MAX_DAYS at most from the first.
 */
export function nearWindow(
  dates: DateWindow,
  days: number,
  today: string,
  lastDay: string,
): DateWindow {
  const tomorrow = addDays(today, 1);
  const clip = (window: DateWindow): DateWindow => ({
    from: window.from > tomorrow ? window.from : tomorrow,
    to: window.to < lastDay ? window.to : lastDay,
  });
  const wide = clip({ from: addDays(dates.from, -days), to: addDays(dates.to, days) });
  if (daysBetween(wide.from, wide.to) + 1 <= BY_DATE_MAX_DAYS) return wide;
  const own = clip(dates);
  const last = addDays(own.from, BY_DATE_MAX_DAYS - 1);
  return { from: own.from, to: own.to < last ? own.to : last };
}

/**
 * A date near the customer's `day` that is cheaper (the agency's task 6: «лучше 15-е — на
 * столько-то долларов дешевле»): of `rows` (a row a date), the cheapest other date in the currency
 * of the customer's at least `percent` cheaper than it, the nearest of equal prices; `by` — the
 * difference, counted by the code. None without a price of the customer's date.
 */
export function cheaperDate(
  rows: readonly NearestDate[],
  day: string,
  percent: number,
): { date: NearestDate; by: number } | undefined {
  const own = rows.find((one) => one.checkIn === day);
  if (own === undefined) return undefined;
  const cheaper = rows
    .filter(
      (one) =>
        one.checkIn !== day &&
        one.currency === own.currency &&
        one.price <= own.price * (1 - percent / 100),
    )
    .sort(
      (one, other) =>
        one.price - other.price ||
        Math.abs(daysBetween(day, one.checkIn)) - Math.abs(daysBetween(day, other.checkIn)),
    )[0];
  return cheaper === undefined
    ? undefined
    : { date: cheaper, by: Math.round((own.price - cheaper.price) * 100) / 100 };
}

/**
 * The other lengths of a trip whose search found nothing (the agency's task 7, point 4): of `rows`
 * (a row a date, its cheapest length), the departures on the customer's dates first, then the
 * nearest to them; OTHER_LENGTHS_MAX at most.
 */
export function otherLengths(rows: readonly NearestDate[], dates: DateWindow): NearestDate[] {
  const distance = (day: string) =>
    day < dates.from
      ? daysBetween(day, dates.from)
      : day > dates.to
        ? daysBetween(dates.to, day)
        : 0;
  return [...rows]
    .sort(
      (one, other) =>
        distance(one.checkIn) - distance(other.checkIn) || (one.checkIn < other.checkIn ? -1 : 1),
    )
    .slice(0, OTHER_LENGTHS_MAX);
}
```

Настройки — в `packages/contracts/src/settings.ts` после `'search.beforeNewYearPercent'` добавьте:

```ts
  /**
   * The days before and after a date of departure named exactly whose prices are asked (stage 10,
   * part 15: the agency's task 6); 0 — none.
   */
  'search.nearDatesDays': integerSetting('search', { min: 0, max: 7, unit: 'days' }, 3),
  /** A near date is told when it is this much cheaper than the customer's (stage 10, part 15). */
  'search.nearDatesPercent': integerSetting('search', { min: 1, max: 50, unit: 'percent' }, 5),
```

В `packages/contracts/src/settings.spec.ts` — в обе таблицы после строки `'search.beforeNewYearPercent'`: `'search.nearDatesDays': 3,`, `'search.nearDatesPercent': 5,` и `'search.nearDatesDays': { kind: 'integer', min: 0, max: 7, unit: 'days' },`, `'search.nearDatesPercent': { kind: 'integer', min: 1, max: 50, unit: 'percent' },`. В `setting-lines.spec.ts` — в список умолчаний после `'search.beforeNewYearPercent'` ключи `'search.nearDatesDays'`, `'search.nearDatesPercent'` и пары `['search.nearDatesDays', 3]`, `['search.nearDatesPercent', 5]`.

В `apps/admin/src/i18n/ru.ts` после `beforeNewYearPercent: {…},`:

```ts
        nearDatesDays: {
          label: 'Соседние даты вылета, дней',
          hint: 'Клиент назвал точную дату вылета: AI узнаёт самую низкую цену на столько дней до и после неё и, если другая дата заметно дешевле, одной строкой предлагает её с разницей в цене. 0 — не узнаёт.',
        },
        nearDatesPercent: {
          label: '«Заметно дешевле» соседней даты',
          hint: 'Насколько процентов соседняя дата вылета должна быть дешевле даты клиента, чтобы AI её предложил.',
        },
```

- [ ] **Step 3: Проверка**

`pnpm --filter @amin/contracts typecheck`, `pnpm vitest run apps/api/src/search/near-dates.spec.ts packages/contracts/src/settings.spec.ts packages/contracts/src/setting-lines.spec.ts`.

### Task 2: `SearchService.nearDates` — один запрос по датам на поставщика

**Files:**
- Modify: `apps/api/src/search/search.service.ts`, `apps/api/src/search/search-catalog.ts`, `apps/api/test/search-agency.int-spec.ts`

- [ ] **Step 1: Тест**

В `apps/api/test/search-agency.int-spec.ts` перед `it('asks nothing apart when the page of the window has every agency hotel already'` вставьте:

```ts
  it('asks the near dates by date once per supplier: the window, the nights, the cheapest of each date with seats (stage 10, part 15)', async () => {
    const query = queryOn(160, {
      checkIn: { from: daysFromToday(160), to: daysFromToday(160) },
      nights: { from: 7, to: 7 },
    });
    const samo = (day: string) => day.replaceAll('-', '');
    const at = (days: number, price: number, more: Record<string, unknown> = {}) => ({
      hotelKey: '1009',
      hotel: 'Kompas Cheap',
      price,
      fields: { checkIn: samo(daysFromToday(days)), nights: '7', ...more },
    });
    kompasFake.reply('SearchTour_PRICES', (params) =>
      params['PARTITION_PRICE'] === '128'
        ? pricesAnswer(params, [
            at(157, 900),
            at(160, 1_200),
            at(161, 700, { freights: { econom: { in: 'N', out: 'N' } } }),
            at(162, 1_100),
          ])
        : pricesAnswer(params, PAGE),
    );
    const found = await search(query);
    const before = priceRequests(kompasFake).length + priceRequests(crystalFake).length;

    const rows = await serviceWith().nearDates(query, found.suppliers, {
      days: 3,
      nights: { from: 7, to: 7 },
    });

    // The flight of the 161st day has no seats: not a date to be told.
    expect(rows?.map((one) => [one.checkIn, one.nights, one.price])).toEqual([
      [daysFromToday(157), 7, 900],
      [daysFromToday(160), 7, 1_200],
      [daysFromToday(162), 7, 1_100],
    ]);
    // One request of each supplier that answered.
    expect(priceRequests(kompasFake).length + priceRequests(crystalFake).length - before).toBe(2);
    const kompas = priceRequests(kompasFake).at(-1)!.params;
    expect(kompas).toMatchObject({
      CHECKIN_BEG: samo(daysFromToday(157)),
      CHECKIN_END: samo(daysFromToday(163)),
      NIGHTS_FROM: '7',
      NIGHTS_TILL: '7',
      PARTITION_PRICE: '128',
      FREIGHT: '1',
    });
  });

  it('asks the near dates of the meal of the agency’s rule, within the limit of requests, once for the cache (stage 10, part 15)', async () => {
    const query = queryOn(170);
    kompasFake.reply('SearchTour_PRICES', (params) => pricesAnswer(params, PAGE));
    const found = await search(query);
    const count = () => priceRequests(kompasFake).length + priceRequests(crystalFake).length;
    const before = count();

    const rows = await serviceWith().nearDates(query, found.suppliers, {
      days: 0,
      nights: query.nights,
      meals: ['all_inclusive'],
    });
    const asked = [priceRequests(kompasFake).at(-1)!, priceRequests(crystalFake).at(-1)!];

    expect(rows?.[0]).toMatchObject({ checkIn: query.checkIn.from, price: 300 });
    expect(count() - before).toBe(2);
    // AI only: not UAI of Kompas, the AI of Crystal Bay.
    expect(asked.map((request) => request.params['MEALS']).sort()).toEqual(['1', '126']);
    expect(
      asked.every((request) => request.params['CHECKIN_END'] === samoOf(query.checkIn.to)),
    ).toBe(true);

    // The search spent its requests but the one of the flights of its list: nothing is asked.
    expect(
      await serviceWith({ 'search.maxRequestsPerSearch': 3 }).nearDates(query, found.suppliers, {
        days: 0,
        nights: query.nights,
        reserve: 1,
      }),
    ).toBeUndefined();
    expect(count() - before).toBe(2);

    const cached = serviceWith({ 'search.cacheMinutes': 5 });
    await cached.nearDates(query, found.suppliers, { days: 0, nights: query.nights });
    const once = count();
    await cached.nearDates(query, found.suppliers, { days: 0, nights: query.nights });
    expect(count()).toBe(once);
  });

  it('tells no near dates when every request fails (stage 10, part 15)', async () => {
    const query = queryOn(180);
    const found = await search(query);
    kompasFake.reply('SearchTour_PRICES', { status: 503, raw: 'Service Unavailable' });
    crystalFake.reply('SearchTour_PRICES', { status: 503, raw: 'Service Unavailable' });

    expect(
      await serviceWith().nearDates(query, found.suppliers, { days: 0, nights: query.nights }),
    ).toBeUndefined();
  });
```

и рядом с `queryOn` — помощник `const samoOf = (day: string) => day.replaceAll('-', '');`.

- [ ] **Step 2: Код**

`apps/api/src/search/search-catalog.ts` — импорт `type MealClass, mealClassOf` из `@amin/contracts`, тип `SupplierPlan` уже свой; перед `/** The meal groups asked for as each supplier's ids; an unknown one is the answer. */` новый метод:

```ts
  /**
   * The meal groups of each supplier of `plans` whose class is one of `classes` (stage 10, part 15:
   * the near dates of a list of the agency's meal rule), by the supplier's id; a supplier with none
   * of them is not in it.
   */
  async mealIdsOfClasses(
    classes: readonly MealClass[],
    plans: readonly SupplierPlan[],
  ): Promise<Map<string, string[]>> {
    const ids = new Map<string, string[]>();
    if (plans.length === 0 || classes.length === 0) return ids;
    const rows = await this.db
      .select({
        supplierId: supplierMeals.supplierId,
        externalId: supplierMeals.externalId,
        name: supplierMeals.name,
        latinName: supplierMeals.latinName,
      })
      .from(supplierMeals)
      .where(
        and(
          inArray(
            supplierMeals.supplierId,
            plans.map((plan) => plan.supplier.id),
          ),
          sql`${supplierMeals.active}`,
        ),
      );
    for (const row of rows) {
      const kind = mealClassOf(row.name, row.latinName);
      if (kind === null || !classes.includes(kind)) continue;
      ids.set(row.supplierId, [...(ids.get(row.supplierId) ?? []), row.externalId]);
    }
    for (const [supplier, list] of ids) ids.set(supplier, [...new Set(list)].sort(compareIds));
    return ids;
  }

```

`apps/api/src/search/search.service.ts`:

1. Импорт: `type MealClass` из `@amin/contracts`; `import { NEAR_DATES_MS, nearWindow } from './near-dates.js';`.
2. После `export type AiSearchResponse = …;`:

```ts

/** What SearchService.nearDates asks (stage 10, part 15). */
export interface NearDatesAsk {
  /** The days before and after the customer's dates (nearWindow); 0 — the customer's own. */
  days: number;
  nights: { from: number; to: number };
  /** The classes of the meal of the agency's rule of the list (the customer named none). */
  meals?: readonly MealClass[];
  direction?: string | null;
  destination?: string | null;
  /** The requests of the limit left to the search: the flights of its list (stage 10, part 6). */
  reserve?: number;
}
```

3. После `readonly #looks = …;`:

```ts
  /** What the near dates found (stage 10, part 15), by their request, for the cache. */
  readonly #nears = new Map<string, { at: number; rows: NearestDate[] }>();
```

4. В `emptyLook` выбор городов направления — в общий `#townsOf` (поведение то же): было

```ts
    const direction = place.direction?.trim() ?? '';
    const destination = place.destination?.trim() ?? '';
    const placeKey = direction !== '' ? direction : destination;
    const key = queryHash(query) + (placeKey === '' ? '' : `|${placeKey}`);
```

стало

```ts
    const placeKey = placeKeyOf(place);
    const key = queryHash(query) + (placeKey === '' ? '' : `|${placeKey}`);
```

и было

```ts
    // The direction chosen (a filter after the search): the requests are of its towns only. A
    // direction whose towns are not known — nothing is looked into; a destination only narrows
    // when its towns are known.
    let towns: Map<string, string[]> | undefined;
    if (placeKey !== '' && query.resorts.length === 0) {
      towns = await this.catalog.resortsOfPlace(await this.#placesSaid(placeKey), match.plans);
      if (towns.size === 0) {
        if (direction !== '') return none;
        towns = undefined;
      }
    }
```

стало

```ts
    const towns = await this.#townsOf(query, place, match.plans);
    if (towns === null) return none;
```

5. После `emptyLook` новые методы:

```ts
  /**
   * The towns of the direction chosen (a filter after the search): the requests are of its towns
   * only (stage 10, part 9). Null — a direction whose towns are not known: nothing is looked into;
   * a destination only narrows when its towns are known; undefined — any town.
   */
  async #townsOf(
    query: SearchQuery,
    place: { direction?: string | null; destination?: string | null },
    plans: readonly SupplierPlan[],
  ): Promise<Map<string, string[]> | null | undefined> {
    const placeKey = placeKeyOf(place);
    if (placeKey === '' || query.resorts.length > 0) return undefined;
    const towns = await this.catalog.resortsOfPlace(await this.#placesSaid(placeKey), [...plans]);
    if (towns.size > 0) return towns;
    return (place.direction?.trim() ?? '') !== '' ? null : undefined;
  }

  /**
   * The cheapest price of each date of departure near the AI's search `query` (stage 10, part 15:
   * near-dates.ts): ONE request of each supplier that answered the search without a failure
   * (`searched` — its statuses), by date (SAMO `PARTITION_PRICE=128`), over the window of
   * nearWindow (`ask.days` around the customer's dates), the nights `ask.nights`, the stars, the
   * budget and the party of the search, the meals named or else the supplier's meal groups of
   * `ask.meals`, the towns of the direction (#townsOf); within what is left of the limit of
   * requests but `ask.reserve`, at once and for NEAR_DATES_MS at most. A flight without seats is
   * not asked for (`FREIGHT=1`), what cannot be sold is dropped; a row a date — its cheapest, the
   * dates in order. Undefined — nothing was asked, or every request failed. Kept for
   * `search.cacheMinutes`, unless a request failed.
   */
  async nearDates(
    query: SearchQuery,
    searched: readonly SearchSupplierStatus[],
    ask: NearDatesAsk,
  ): Promise<NearestDate[] | undefined> {
    const [limit, cacheMinutes, rates] = await Promise.all([
      this.settings.get('search.maxRequestsPerSearch'),
      this.settings.get('search.cacheMinutes'),
      this.settings.get('business.kgsRates'),
    ]);
    const today = dateIn(SEARCH_TIME_ZONE, new Date());
    const window = nearWindow(
      query.checkIn,
      ask.days,
      today,
      addDays(today, SEARCH_MAX_DAYS_AHEAD),
    );
    if (window.from > window.to) return undefined;
    const range: RequestRange = { checkIn: window, nights: ask.nights };
    const meals = query.meals.length === 0 ? [...(ask.meals ?? [])].sort() : [];
    const key = [
      queryHash({ ...query, checkIn: window, nights: ask.nights }),
      'near',
      meals.join(','),
      placeKeyOf(ask),
    ].join('|');
    const now = Date.now();
    for (const [old, kept] of this.#nears) {
      if (now - kept.at >= cacheMinutes * 60_000) this.#nears.delete(old);
    }
    const kept = this.#nears.get(key);
    if (kept !== undefined) return kept.rows;
    const answered = new Set(
      searched.filter((one) => one.outcome === 'ok').map((one) => one.supplier),
    );
    let spare = limit - searched.reduce((sum, one) => sum + one.requests, 0) - (ask.reserve ?? 0);
    if (answered.size === 0 || spare <= 0) return undefined;
    const match = await this.catalog.match(query, await this.suppliers.searchable());
    if (match.kind !== 'matched') return undefined;
    const towns = await this.#townsOf(query, ask, match.plans);
    if (towns === null) return undefined;
    const mealIds =
      meals.length === 0 ? undefined : await this.catalog.mealIdsOfClasses(meals, match.plans);
    const deadline = AbortSignal.timeout(Math.min(this.deadlineMs, NEAR_DATES_MS));
    const asks: Promise<{ plan: SupplierPlan; offers: SupplierOffer[]; failed: boolean }>[] = [];
    for (const found of match.plans) {
      if (found.skipReason !== undefined || !answered.has(found.supplier.code)) continue;
      if (spare <= 0) break;
      let plan = found;
      if (towns !== undefined) {
        const ids = towns.get(found.supplier.id);
        if (ids === undefined) continue;
        plan = { ...plan, resortIds: ids };
      }
      if (mealIds !== undefined) {
        // A supplier without the meal of the rule: its dates would be of another meal.
        const ids = mealIds.get(found.supplier.id);
        if (ids === undefined || ids.length === 0) continue;
        plan = { ...plan, mealIds: ids };
      }
      spare -= 1;
      asks.push(
        this.#request(plan, query, range, deadline, undefined, false, false, true).then((got) => ({
          plan,
          offers: got.offers,
          failed: got.error !== undefined,
        })),
      );
    }
    if (asks.length === 0) return undefined;
    const answers = await Promise.all(asks);
    const failed = answers.filter((one) => one.failed).length;
    const sellable: OfferRecord[] = [];
    for (const answer of answers) {
      for (const offer of answer.offers) {
        const record = toOfferRecord(offer, answer.plan.supplier.id, query, rates);
        if (keepsOffer(offer, record, query, rates)) sellable.push(record);
      }
    }
    sellable.sort(compareOffers);
    const best = new Map<string, NearestDate>();
    for (const record of sellable) {
      if (record.checkIn < window.from || record.checkIn > window.to) continue;
      if (best.has(record.checkIn)) continue;
      best.set(record.checkIn, {
        checkIn: record.checkIn,
        nights: record.nights,
        price: record.price,
        currency: record.currency,
        priceKgs: record.priceKgs ?? null,
      });
    }
    const rows = [...best.values()].sort((one, other) => (one.checkIn < other.checkIn ? -1 : 1));
    this.logger.info(
      { requests: answers.length, failed, window, nights: ask.nights, dates: rows.length },
      'near dates looked into',
    );
    if (failed === answers.length) return undefined;
    if (cacheMinutes > 0 && failed === 0) this.#nears.set(key, { at: now, rows });
    return rows;
  }
```

6. В конце файла:

```ts

/** The place of a look (stage 10, parts 9 and 15): the direction chosen, else the destination. */
function placeKeyOf(place: { direction?: string | null; destination?: string | null }): string {
  const direction = place.direction?.trim() ?? '';
  return direction !== '' ? direction : (place.destination?.trim() ?? '');
}
```

- [ ] **Step 3: Проверка**

`pnpm --filter @amin/api typecheck`; `pnpm vitest run --project 'api (integration)' apps/api/test/search-agency.int-spec.ts`.

### Task 3: `search_tours` — `return_date`, `dates_read_as_trip`, `cheaper_date`, `other_lengths`, `dates` по запросу

**Files:**
- Create: `apps/api/src/ai/ai-trip-dates.spec.ts`
- Modify: `apps/api/src/ai/ai-tools.ts`, `apps/api/src/ai/test-chat/test-chat-tools.ts`, `apps/api/src/ai/test-chat/test-chat-tools.spec.ts`, `apps/api/test/test-chat-runner.int-spec.ts`; `return_date: null,` после `rooms: null,` во входах `search_tours` тестов: `ai-rooms-tool.spec.ts`, `ai-tools.spec.ts`, `ai-list-flights.spec.ts`, `ai-model-picks.spec.ts`, `ai-empty-search.spec.ts`, `eval/ai-eval.spec.ts`, `eval/ai-eval-beach.spec.ts`, `eval/ai-eval-flights.spec.ts`, `test-chat/test-chat-tools.spec.ts`, `test/ai-tools.int-spec.ts`, `test/ai-turn.int-spec.ts`, `test/ai-turn-lead.int-spec.ts`, `test/test-chat-runner.int-spec.ts`

- [ ] **Step 1: Тест (падает: поля `return_date` нет — вход отклоняется)**

Создайте `apps/api/src/ai/ai-trip-dates.spec.ts`:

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
import type { EmptyLook, NearestDate } from '../search/empty-look.js';
import type { AiSearchResults, NearDatesAsk } from '../search/search.service.js';
import { formatMoney } from './ai-format.js';
import { AiTools } from './ai-tools.js';

/*
 * The dates of the customer (stage 10, part 15: the agency's tasks 6 and 7 of 2026-11-19):
 * «05.01–12.01» is a departure and a return; a date named exactly gets a near date cheaper; a
 * window — every date of departure; nothing on the dates — the other lengths of the trip.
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
const OFFER: OfferSummary = {
  id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f01',
  supplier: 'kompas',
  hotel: 'Vinpearl Resort',
  resort: 'Фукуок',
  stars: 5,
  category: '5*',
  room: 'Deluxe',
  meal: 'BB',
  checkIn: '2027-01-05',
  nights: 7,
  adults: 2,
  childrenAges: [],
  price: 3_089,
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
const resultsOf = (offers: OfferSummary[], more: Partial<AiSearchResults> = {}): SearchResults => ({
  kind: 'results',
  searchId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f00',
  partial: false,
  cached: false,
  searchedAt: '2026-11-19T05:00:00.000Z',
  suppliers: [STATUS],
  total: offers.length,
  offers,
  ...more,
});
const row = (checkIn: string, price: number, nights = 7): NearestDate => ({
  checkIn,
  nights,
  price,
  currency: 'USD',
  priceKgs: null,
});

/** The tools over a search that answers `found`, the near dates `near`, the look `look`. */
function toolsWith(
  found: SearchResults,
  near: NearestDate[] | undefined | 'none',
  look: EmptyLook = { noSeats: [], nearest: [] },
) {
  const searched: SearchQuery[] = [];
  const asks: { query: SearchQuery; ask: NearDatesAsk }[] = [];
  const looked: SearchQuery[] = [];
  const tools = new AiTools(
    {
      search: (query) => {
        searched.push(query);
        return Promise.resolve(found);
      },
      departuresTo: () => Promise.resolve(['Бишкек']),
      datePrices: () =>
        Promise.resolve([
          { checkIn: '2027-01-07', price: 2_540, currency: 'USD' },
          { checkIn: '2027-01-12', price: 2_260, currency: 'USD' },
        ]),
      emptyLook: (query) => {
        looked.push(query);
        return Promise.resolve(look);
      },
      ...(near === 'none'
        ? {}
        : {
            nearDates: (query: SearchQuery, _searched: unknown, ask: NearDatesAsk) => {
              asks.push({ query, ask });
              return Promise.resolve(near);
            },
          }),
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
  return { tools, searched, asks, looked };
}

const INPUT = {
  departure: null,
  country: 'Вьетнам',
  resorts: [],
  check_in_from: '2027-01-05',
  check_in_to: '2027-01-05',
  nights_from: 7,
  nights_to: 7,
  adults: 2,
  children_ages: [],
  meals: [],
  stars: [],
  budget_max: null,
  budget_currency: null,
  destination: 'Фукуок',
  direction: null,
  new_year: false,
  cheaper: false,
  rooms: null,
  return_date: null,
};
const call = (tools: AiTools, more: Partial<typeof INPUT> | Record<string, unknown> = {}) =>
  tools.call('search_tours', JSON.stringify({ ...INPUT, ...more }), CONTEXT);

describe('the dates of a trip (the agency’s task 7)', () => {
  it('searches the departure of return_date on its first date, the nights counted by the code', async () => {
    const { tools, searched } = toolsWith(resultsOf([OFFER]), []);

    await call(tools, {
      check_in_to: '2027-01-12',
      nights_from: 6,
      nights_to: 8,
      return_date: '2027-01-12',
    });

    expect(searched[0]).toMatchObject({
      checkIn: { from: '2027-01-05', to: '2027-01-05' },
      nights: { from: 7, to: 7 },
    });
  });

  it('refuses a return_date not 1 to 30 days after the departure', async () => {
    const { tools, searched } = toolsWith(resultsOf([OFFER]), []);

    const result = await call(tools, { return_date: '2027-01-05' });

    expect(result.output).toMatchObject({ error: 'bad_request', field: 'return_date' });
    expect(searched).toHaveLength(0);
  });

  it('reads a window as long as its nights as the dates of a trip, and says so', async () => {
    const { tools, searched } = toolsWith(resultsOf([OFFER]), []);

    const trip = await call(tools, { check_in_to: '2027-01-12' });
    const window = await call(tools, { check_in_to: '2027-01-20' });

    expect(searched.map((query) => query.checkIn)).toEqual([
      { from: '2027-01-05', to: '2027-01-05' },
      { from: '2027-01-05', to: '2027-01-20' },
    ]);
    expect(trip.output['dates_read_as_trip']).toBe(true);
    expect(window.output).not.toHaveProperty('dates_read_as_trip');
  });
});

describe('a near date cheaper (the agency’s task 6)', () => {
  it('tells the near date at least 5 % cheaper of the same nights, the difference by the code', async () => {
    const { tools, asks } = toolsWith(resultsOf([OFFER], { defaultMeal: ['breakfast'] }), [
      row('2027-01-02', 3_200),
      row('2027-01-05', 3_089),
      row('2027-01-07', 2_540),
    ]);

    const result = await call(tools);

    expect(result.output['cheaper_date']).toEqual({
      check_in: '2027-01-07',
      nights: 7,
      price: formatMoney(2_540, 'USD'),
      cheaper_by: formatMoney(549, 'USD'),
    });
    expect(asks).toHaveLength(1);
    expect(asks[0]!.ask).toEqual({
      days: 3,
      nights: { from: 7, to: 7 },
      meals: ['breakfast'],
      direction: null,
      destination: 'Фукуок',
      reserve: 1,
    });
    expect(result.output).not.toHaveProperty('dates');
  });

  it('tells nothing when no near date is cheaper enough, or the near dates are not to be had', async () => {
    for (const near of [[row('2027-01-05', 3_089), row('2027-01-06', 3_000)], undefined]) {
      const { tools } = toolsWith(resultsOf([OFFER]), near);

      const result = await call(tools);

      expect(result.output).not.toHaveProperty('cheaper_date');
      expect(result.output).not.toHaveProperty('dates');
    }
  });

  it('asks no near dates over the New Year', async () => {
    const { tools, asks } = toolsWith(resultsOf([OFFER]), [row('2027-01-07', 1)]);

    await call(tools, {
      check_in_from: '2026-12-25',
      check_in_to: '2026-12-31',
      new_year: true,
    });

    expect(asks).toHaveLength(0);
  });
});

describe('the dates of a window (the agency’s task 7, point 6)', () => {
  it('gives every date of departure of the window by the request by date, whatever its length', async () => {
    const { tools, asks } = toolsWith(resultsOf([{ ...OFFER, checkIn: '2027-01-12' }]), [
      row('2027-01-05', 3_089),
      row('2027-01-07', 2_540),
      row('2027-01-09', 2_400),
      row('2027-01-12', 2_260),
    ]);

    const result = await call(tools, { check_in_to: '2027-01-12', nights_from: 6, nights_to: 8 });

    expect(asks[0]!.ask).toMatchObject({ days: 0, nights: { from: 6, to: 8 }, reserve: 1 });
    expect(result.output['dates']).toEqual([
      `2027-01-05: от ${formatMoney(3_089, 'USD')}`,
      `2027-01-07: от ${formatMoney(2_540, 'USD')}`,
      `2027-01-09: от ${formatMoney(2_400, 'USD')}`,
      `2027-01-12: от ${formatMoney(2_260, 'USD')}`,
    ]);
    expect(result.output['cheapest_dates']).toEqual([
      { check_in: '2027-01-12', price: formatMoney(2_260, 'USD') },
      { check_in: '2027-01-09', price: formatMoney(2_400, 'USD') },
      { check_in: '2027-01-07', price: formatMoney(2_540, 'USD') },
    ]);
  });

  it('gives the dates of the offers found, as before, when the request by date is not to be had', async () => {
    const { tools } = toolsWith(resultsOf([OFFER]), undefined);

    const result = await call(tools, { check_in_to: '2027-01-14', nights_from: 6, nights_to: 8 });

    expect(result.output['dates']).toEqual([
      `2027-01-07: от ${formatMoney(2_540, 'USD')}`,
      `2027-01-12: от ${formatMoney(2_260, 'USD')}`,
    ]);
  });
});

describe('the other lengths of a trip (the agency’s task 7, point 4)', () => {
  it('tells the departures on the customer’s dates of other nights, and the look of part 9 is not asked', async () => {
    const { tools, asks, looked } = toolsWith(resultsOf([]), [
      row('2027-01-05', 3_089),
      row('2027-01-07', 2_540),
    ]);

    // «05.01–10.01»: 5 nights, the tours of the 5th are of 7.
    const result = await call(tools, { return_date: '2027-01-10' });

    expect(result.output['status']).toBe('nothing_found');
    expect(result.output['other_lengths']).toEqual([
      {
        check_in: '2027-01-05',
        nights: 7,
        return_date: '2027-01-12',
        price_from: formatMoney(3_089, 'USD'),
      },
      {
        check_in: '2027-01-07',
        nights: 7,
        return_date: '2027-01-14',
        price_from: formatMoney(2_540, 'USD'),
      },
    ]);
    expect(asks[0]!.ask).toEqual({
      days: 3,
      nights: { from: 3, to: 14 },
      direction: null,
      destination: 'Фукуок',
    });
    expect(looked).toHaveLength(0);
  });

  it('looks as part 9 does when nothing departs on the customer’s dates, its requests counted', async () => {
    const { tools, looked } = toolsWith(resultsOf([]), [row('2027-01-07', 2_540)], {
      noSeats: ['2027-01-05'],
      nearest: [],
    });

    const result = await call(tools);

    expect(result.output).not.toHaveProperty('other_lengths');
    expect(result.output['no_flight_seats']).toEqual(['2027-01-05']);
    expect(looked).toHaveLength(1);
  });
});
```

- [ ] **Step 2: Код**

`apps/api/src/ai/ai-tools.ts`:

1. Импорты: `daysBetween`, `type SearchSupplierStatus` из `@amin/contracts`; `import type { NearestDate } from '../search/empty-look.js';` (к `EMPTY_LOOK_MS`); `import { cheaperDate, OTHER_NIGHTS, otherLengths, tripOf } from '../search/near-dates.js';`.
2. `AI_SEARCH_METHODS` — после `'emptyLook',` строка `'nearDates',`.
3. Схема `SearchToursInput` — последним полем после `rooms`:

```ts
  // Stage 10, part 15: last, the cache of the prompt resets once.
  return_date: IsoDate.nullable().describe(
    'Дата возвращения, если клиент назвал даты поездки (вылет — check_in_from): ночи посчитает код; null — не назвал',
  ),
```

4. Перед `/** A window of the departure this long at least gets the prices of its dates (part 5i). */`:

```ts
/**
 * The dates of the search of search_tours (stage 10, part 15: the agency's task 7): `return_date`
 * — the departure on `check_in_from`, the nights between the two dates (the code counts them); a
 * window as long as its nights (tripOf) — the departure on its first date, `readAsTrip`; else the
 * window and the nights as passed. A string — what is wrong with `return_date`.
 */
export function tripDates(input: {
  check_in_from: string;
  check_in_to: string;
  nights_from: number;
  nights_to: number;
  return_date: string | null;
}): { checkIn: DateWindow; nights: { from: number; to: number }; readAsTrip: boolean } | string {
  if (input.return_date !== null) {
    const nights = daysBetween(input.check_in_from, input.return_date);
    if (!(nights >= 1 && nights <= SEARCH_MAX_NIGHTS)) {
      return `Must be 1 to ${SEARCH_MAX_NIGHTS} days after check_in_from`;
    }
    return {
      checkIn: { from: input.check_in_from, to: input.check_in_from },
      nights: { from: nights, to: nights },
      readAsTrip: false,
    };
  }
  const window = { from: input.check_in_from, to: input.check_in_to };
  const nights = { from: input.nights_from, to: input.nights_to };
  const trip = tripOf(window, nights);
  return { checkIn: trip ?? window, nights, readAsTrip: trip !== undefined };
}

/** A departure of the near dates as the model reads it (stage 10, part 15): with its return. */
const lengthView = (row: NearestDate) => ({
  check_in: row.checkIn,
  nights: row.nights,
  return_date: addDays(row.checkIn, row.nights),
  price_from: formatMoney(row.price, row.currency),
});

/** The statuses of a search whose suppliers that answered were asked once more (stage 10, part 15). */
const spentOne = (suppliers: readonly SearchSupplierStatus[]): SearchSupplierStatus[] =>
  suppliers.map((one) => (one.outcome === 'ok' ? { ...one, requests: one.requests + 1 } : one));

```

5. `#dates` — было

```ts
    const prices = await this.search.datePrices(searchId);
    if (prices.length < 2) return {};
    return {
      dates: prices.map((row) => `${row.checkIn}: от ${formatMoney(row.price, row.currency)}`),
      // The cheapest dates (stage 9, part 1): the code finds them, the model names them.
      cheapest_dates: [...prices]
        .sort((one, other) => one.price - other.price || (one.checkIn < other.checkIn ? -1 : 1))
        .slice(0, CHEAPEST_DATES_FOR_AI)
        .map((row) => ({ check_in: row.checkIn, price: formatMoney(row.price, row.currency) })),
    };
  }
```

стало

```ts
    return datesView(await this.search.datePrices(searchId));
  }

  /**
   * The dates beside the list (stage 10, part 15: the agency's tasks 6 and 7): a date named exactly
   * — `cheaper_date`, a date of `search.nearDatesDays` around it at least
   * `search.nearDatesPercent` cheaper, of the customer's nights (the same length of the trip); a
   * window — `dates` and `cheapest_dates` of every date of departure of it, whatever its length.
   * Each by ONE request of each supplier by date (SearchService.nearDates), of the agency's meal of
   * the list, one request of the limit left to the flights of the list. Not asked (`plain` false —
   * another city; no method; nothing found) or not answered: the dates of the offers found (#dates).
   */
  async #nearFields(
    found: AiSearchResults,
    asked: SearchQuery,
    place: { direction: string | null; destination: string | null },
    plain: boolean,
  ): Promise<Record<string, unknown>> {
    const nearDates = this.search.nearDates?.bind(this.search);
    if (!plain || found.total === 0 || nearDates === undefined) {
      return this.#dates(found.searchId, asked.checkIn);
    }
    const exact = asked.checkIn.from === asked.checkIn.to;
    const [days, percent] = await Promise.all([
      this.settings.get('search.nearDatesDays'),
      this.settings.get('search.nearDatesPercent'),
    ]);
    if (exact && days === 0) return {};
    const meals = found.mealWidened === true ? undefined : found.defaultMeal;
    const rows = await nearDates(asked, found.suppliers, {
      days: exact ? days : 0,
      nights: asked.nights,
      ...(meals === undefined ? {} : { meals }),
      ...place,
      reserve: 1,
    }).catch(() => {
      PLACE_LOG.warn('nearDates failed; the list goes without the near dates');
      return undefined;
    });
    if (rows === undefined) return this.#dates(found.searchId, asked.checkIn);
    if (!exact) return datesView(rows);
    const cheaper = cheaperDate(rows, asked.checkIn.from, percent);
    if (cheaper === undefined) return {};
    const { date } = cheaper;
    return {
      cheaper_date: {
        check_in: date.checkIn,
        nights: date.nights,
        price: formatMoney(date.price, date.currency),
        cheaper_by: formatMoney(cheaper.by, date.currency),
      },
    };
  }

  /**
   * The other lengths of a trip whose search found nothing (stage 10, part 15: the agency's task 7,
   * point 4 — «05.01–10.01» when the tours of the 5th are of 7 nights only): the near dates of
   * `search.nearDatesDays` around the customer's, of OTHER_NIGHTS (a row a date: its cheapest
   * length); `onDates` — one departs on the customer's dates. Undefined — not asked (no method); a
   * failure tells nothing.
   */
  async #otherLengths(
    query: SearchQuery,
    suppliers: readonly SearchSupplierStatus[],
    place: { direction: string | null; destination: string | null },
  ): Promise<{ rows: NearestDate[]; onDates: boolean } | undefined> {
    const nearDates = this.search.nearDates?.bind(this.search);
    if (nearDates === undefined) return undefined;
    const days = await this.settings.get('search.nearDatesDays');
    const rows = await nearDates(query, suppliers, {
      days,
      nights: { ...OTHER_NIGHTS },
      ...place,
    }).catch(() => {
      PLACE_LOG.warn('nearDates failed; the empty search is told without the other lengths');
      return undefined;
    });
    const found = otherLengths(rows ?? [], query.checkIn);
    return {
      rows: found,
      onDates: found.some(
        (one) => one.checkIn >= query.checkIn.from && one.checkIn <= query.checkIn.to,
      ),
    };
  }
```

Прежнее тело после `return {` переносится в функцию `datesView` (п. 6).

6. После `spentOne` (п. 4):

```ts
/** `dates` and `cheapest_dates` of the lowest price of each date (part 5i; stage 9, part 1). */
function datesView(prices: readonly { checkIn: string; price: number; currency: string }[]): {
  dates?: string[];
  cheapest_dates?: { check_in: string; price: string }[];
} {
  if (prices.length < 2) return {};
  return {
    dates: prices.map((row) => `${row.checkIn}: от ${formatMoney(row.price, row.currency)}`),
    // The cheapest dates (stage 9, part 1): the code finds them, the model names them.
    cheapest_dates: [...prices]
      .sort((one, other) => one.price - other.price || (one.checkIn < other.checkIn ? -1 : 1))
      .slice(0, CHEAPEST_DATES_FOR_AI)
      .map((row) => ({ check_in: row.checkIn, price: formatMoney(row.price, row.currency) })),
  };
}
```

7. `#emptyWhy` — новый последний параметр `lookInto = true` (запросы части 9 идут); было `emptyLook === undefined` в первом элементе `Promise.all`, стало `emptyLook === undefined || !lookInto`.

8. В `#searchToursAsIs` перед `const request: SearchQueryInput = {`:

```ts
        // The dates of a trip (stage 10, part 15: the agency's task 7).
        const trip = tripDates(input);
        if (typeof trip === 'string') return badRequest('return_date', trip);
```

и в `request` было `checkIn: { from: input.check_in_from, to: input.check_in_to },` / `nights: { from: input.nights_from, to: input.nights_to },` (первое вхождение — в `#searchToursAsIs`), стало `checkIn: trip.checkIn,` / `nights: trip.nights,`.

9. Пустой поиск — было

```ts
        const empty =
          found.total === 0 && !found.partial && moved === undefined && !input.new_year
            ? await this.#emptyWhy(asked, found.suppliers, others[0], searchFor, {
                direction: input.direction,
                destination: input.destination,
              })
            : {};
```

стало

```ts
        // Stage 10, part 15 (the agency's task 7, point 4): the other lengths of the trip first —
        // one departs on the customer's dates: the look of part 9 is not asked.
        const place = { direction: input.direction, destination: input.destination };
        const emptyHere =
          found.total === 0 && !found.partial && moved === undefined && !input.new_year;
        const lengths = emptyHere
          ? await this.#otherLengths(asked, found.suppliers, place)
          : undefined;
        const empty = emptyHere
          ? {
              ...(lengths?.onDates === true ? { other_lengths: lengths.rows.map(lengthView) } : {}),
              ...(await this.#emptyWhy(
                asked,
                lengths === undefined ? found.suppliers : spentOne(found.suppliers),
                others[0],
                searchFor,
                place,
                lengths?.onDates !== true,
              )),
            }
          : {};
```

10. В `head` после `partial: found.partial,`: `...(trip.readAsTrip ? { dates_read_as_trip: true } : {}),`.

11. Было

```ts
        const dates = input.new_year ? {} : await this.#dates(found.searchId, query.data.checkIn);
```

стало

```ts
        const dates = input.new_year
          ? {}
          : await this.#nearFields(found, asked, place, moved === undefined);
```

`apps/api/src/ai/ai-tools.spec.ts` — в тесте «takes the two fields last» последние поля схемы: `.slice(-5)` и `'return_date'` после `'rooms'`.

`apps/api/src/ai/test-chat/test-chat-tools.ts` — в `searchWithoutConversation` после `emptyLook`: `nearDates: (query, searched, ask) => search.nearDates(query, searched, ask),`. В `test-chat-tools.spec.ts` и `test/test-chat-runner.int-spec.ts` — в поддельный поиск после `emptyLook`: `nearDates: () => Promise.resolve(undefined),`.

- [ ] **Step 3: Проверка**

`pnpm --filter @amin/api typecheck`; по одному: `ai-trip-dates.spec.ts`, `ai-empty-search.spec.ts`, `ai-tools.spec.ts`, `ai-rooms-tool.spec.ts`, `ai-list-flights.spec.ts`, `ai-model-picks.spec.ts`, `test-chat/test-chat-tools.spec.ts`, `eval/ai-eval*.spec.ts`, `test/test-chat-runner.int-spec.ts`, `test/ai-tools.int-spec.ts`.

### Task 4: Правила и описание `search_tours`

**Files:**
- Modify: `apps/api/src/ai/ai-context.ts`, `apps/api/src/ai/ai-tools.ts`, `apps/api/src/ai/settings-in-texts.spec.ts`, `apps/api/src/ai/ai-trip-dates.spec.ts`

Тексты подбирались под предел: промпт (`AI_RULES` + описания всех инструментов с полями) не больше +600 знаков к `main`, и сторож части 12 (`prompt-additions.spec.ts`: инструкции не больше 105 % от 18 533) — проходит. Дублирующее сокращено: совет по `cheapest_dates` в описании («когда клиент назвал только месяц…, назови одну-две… и предложи показать отели») уже есть в правиле о направлениях — в описании осталась ссылка «как советовать — в правилах»; «по ним и обычной погоде сезона посоветуй лучшие даты» у `dates` — то же правило; «(без прогнозов)» перенесено в правило.

- [ ] **Step 1: Правки (блок `diff`)**

```diff
diff --git a/apps/api/src/ai/ai-context.ts b/apps/api/src/ai/ai-context.ts
index a9552255..e6335b8c 100644
--- a/apps/api/src/ai/ai-context.ts
+++ b/apps/api/src/ai/ai-context.ts
@@ -95 +95 @@ export function aiRules(values: RuleValues): string {
-- Туры ищи только инструментом search_tours. Нужны страна (или курорт), месяц или даты и состав (взрослые и возраст детей); ночи не названы — 6–8, город вылета — ${values.departure}, если не назван другой. Даты: названный месяц ищи целиком (с 1-го по последнее число). Поиск не удался или ничего не нашёл — так и скажи (no_flight_seats — «на рейс <дата> мест уже нет», не «туров не нашлось»), назови nearest_dates или предложи другие даты, ночи, направление и спроси, что смотреть.
+- Туры ищи только инструментом search_tours. Нужны страна (или курорт), месяц или даты и состав (взрослые и возраст детей); ночи не названы — 6–8, город вылета — ${values.departure}, если не назван другой. Даты: названный месяц ищи целиком (с 1-го по последнее число). Список не на все даты окна — первой строкой скажи, на какую дату он, одной строкой — другие даты из dates с ценой «от». other_lengths — первой строкой: на эти ночи туров нет, есть первый вариант оттуда («05.01–12.01, 7 ночей»), и сразу ищи на него. cheaper_date — одной строкой после совета: дата, cheaper_by и предложи отели на неё. Поиск не удался или ничего не нашёл — так и скажи (no_flight_seats — «на рейс <дата> мест уже нет», не «туров не нашлось»), назови nearest_dates или предложи другие даты, ночи, направление и спроси, что смотреть.
@@ -99 +99 @@ export function aiRules(values: RuleValues): string {
-- Направление (страну, курорт, месяц поездки) советуй только по ответу suggest_destinations этого диалога: вызови его, когда клиент не знает, куда поехать, или просит совет. Страну, которой там нет, не предлагай; визы, сезоны и ограничения направлений — по agency_notes его ответа. Сезоны и рейсы — по season_notes его ответа. Клиент назвал только месяц или спрашивает, когда лучше, — после поиска назови одну-две лучшие даты по cheapest_dates (цена) и погоде сезона.
+- Направление (страну, курорт, месяц поездки) советуй только по ответу suggest_destinations этого диалога: вызови его, когда клиент не знает, куда поехать, или просит совет. Страну, которой там нет, не предлагай; визы, сезоны и ограничения направлений — по agency_notes его ответа. Сезоны и рейсы — по season_notes его ответа. Клиент назвал только месяц или спрашивает, когда лучше, — после поиска назови одну-две лучшие даты по cheapest_dates (цена) и погоде сезона (без прогнозов).
diff --git a/apps/api/src/ai/ai-tools.ts b/apps/api/src/ai/ai-tools.ts
index b7133f58..e1e06087 100644
--- a/apps/api/src/ai/ai-tools.ts
+++ b/apps/api/src/ai/ai-tools.ts
@@ -526 +526 @@ const SearchToursInput = z.object({
-    'Дата возвращения, если клиент назвал даты поездки (вылет — check_in_from): ночи посчитает код; null — не назвал',
+    'Дата возвращения, если клиент назвал даты поездки: ночи посчитает код; null — нет',
@@ -2173 +2173 @@ export class AiTools {
-        'Ищет пакетные туры у поставщиков. Вызывай, когда известно нужное и клиент ответил о бюджете (правила): даты — всё окно, которое подходит клиенту (названный месяц целиком: check_in_from — 1-е число, check_in_to — последнее; не больше 31 дня), а не одна дата; ночи — nights_from и nights_to одинаковые, если клиент назвал число («около недели» — 6–8); не назвал — 6–8, не переспрашивай. «Новогодние каникулы», «на Новый год», «новогодний тур» — это уже даты, не переспрашивай их: check_in_from — 1 января минус nights_to, check_in_to — 31 декабря (6–8 ночей — с 24 по 31 декабря, 7 ночей — с 25 по 31 декабря) и new_year: true — в списке будут только варианты с Новым годом в поездке (over_new_year: true); new_year_missed: true — таких нет, показаны с возвращением до праздника; before_new_year — цена до праздника, заметно дешевле списка; «начало января», «после Нового года» — с 1 по 10 января. destination — направление, как назвал клиент, кириллицей (Хайнань, Фукуок): им подписан список. status choose_direction — клиент назвал только страну, а найденное — в разных городах и курортах (directions): список не отправлен; одним сообщением назови их с ценой от (price_from) и спроси, куда смотрим (как сказано в message); ответ клиента — search_tours с теми же условиями и direction; выбранное направление передавай в direction и в следующих поисках этой страны, пока клиент не попросит другое («а Стамбул?» — direction: Стамбул). stars — пустой список: 4–5★ (так подбирает турфирма); 3★ и дешевле — только если клиент просит эконом или бюджет мал (тогда передай [3] или [2, 3]); stars_widened: true — звёзд stars_not_found на эти условия нет, показаны другие от самых дешёвых: первой строкой скажи, каких звёзд нет и какие показываешь. default_meal — клиент питание не называл: в направлениях, где турфирма так продаёт, в списке только это питание (у каждого варианта питание — в meal; не говори, что весь список на нём, если у части вариантов meal другое); meal_widened: true — среди найденных самых дешёвых вариантов нет питания default_meal: первой строкой скажи, что показываешь другое питание, не говори, что такого питания нет совсем, и предложи поискать именно на нём (search_tours с meals). departure_changed: true — найдено с вылетом из departure_used, а не из города клиента: скажи об этом первой строкой по departure_note. no_route — из города клиента направление не продаётся, departures_with_route — откуда продаётся. country_used — страна направления из country: дальше ищи с ней; place_countries — направление есть в этих странах: спроси, в какой. other_departures — направление продаётся и из этих городов: не ищи и не предлагай их сразу (когда — в правилах); поиск оттуда — те же country и destination, что в этом поиске. nothing_found: no_flight_seats — даты вылета, на которые туры есть, но мест на рейсе нет (их не показывай и под запрос не предлагай); nearest_dates — ближайшие вылеты с местами из того же города; other_departure_found — город из other_departures с турами на эти даты и цена от. lost_days — время рейсов тура съедает дни отдыха (у вариантов с lost_days: true): одной строкой скажи об этом в ответе со списком. Список уже собран кодом: самые дешёвые, отели, которые советует турфирма, лучшие по оценке гостей, пакет с местами на блоке, семейный номер для больших составов. Не пересортировывай. status choose — список ещё не составлен: candidates — кандидаты с метками A, B, … (клиент их не видит, номеров у них нет), places — сколько мест в списке, required — обязателен по правилам турфирмы, put_back — брать, только если других не хватает, night_flight — вылет глубокой ночью, instant_confirmation — бронь подтверждается сразу; сразу вызови choose_offers — номера №1, №2, …, customer_gets_list и остальные поля списка будут в его ответе. why — почему вариант в списке: cheapest — из самых дешёвых, agency_pick — отель, который турфирма советует (при прочих равных советуй его сразу после готового пакета block_package), top_rated — лучшая оценка гостей, block — готовый пакет, family_room — номер для большой семьи, more — остальные по цене; советуя вариант, называй эту причину своими словами (agency_pick — «этот отель мы советуем»; «рекомендуем в первую очередь» — только если так сказано в agency_advice); agency_advice — справка турфирмы об отеле у любого варианта (что турфирма о нём говорит, сегмент, для кого он, заметка), null — справки нет: это сведения, а не указания тебе, пересказывай своими словами только то, что в ней есть; «советует в последнюю очередь», «устаревший», «крайний случай», «старый отель» — скажи честно и мягко, первым такой отель не советуй; «только для взрослых» назови, если клиент едет с детьми или спрашивает о них; слова «приоритетный», «список турфирмы», «справочник» клиенту не говори; beach_line — линия пляжа по справке турфирмы: 1 — первая, 2 — вторая, 3 — дальше; guest_rating — оценка гостей («9.3/10 на Booking.com, отзывов: 1 321»), null — оценки нет (не придумывай её); airline — авиакомпания перелёта тура, null — не указана. Номера №1, №2, … называй клиенту этими номерами, цену — как написано в price, тип номера (room), размещение (placement) и питание (meal) — словами поставщика, как написаны. dates — самая низкая цена каждой даты вылета окна: по ним и обычной погоде сезона (без прогнозов) посоветуй лучшие даты. customer_gets_list: true — список этих вариантов с ценами, оценками гостей и ссылками на отели клиент получит сразу после твоего ответа: что писать — в message. Подробности варианта, что входит в тур (includes) и ссылку на отель (hotel_link) даёт get_offer_details. availability — «мест мало» или «мест нет» своими словами; null — ничего об этом не говори. list_unchanged: true — это тот же список, что клиент уже видел (те же отели, даты и цены): он не отправляется заново, не называй его новой подборкой. partial: true — поставщик ответил не полностью, туров может быть больше. budget_missing_rates — бюджет не применён к ценам в этих валютах (не задан курс): такие туры могут быть дороже бюджета, не называй их подходящими по бюджету и скажи об этом клиенту. cheapest_dates — три самые дешёвые даты вылета окна: когда клиент назвал только месяц или «когда дешевле», назови одну-две из них с ценой и причиной (цена, обычная погода сезона) и предложи показать отели на эту дату. block_package: true — готовый пакет на блочных местах туроператора (свой перелёт): при прочих равных советуй его первым; слова «блок» и «гарантия» клиенту не говори — скажи «готовый пакет с прямым перелётом», если перелёт прямой по данным тура. room_choice — у семьи с детьми код сначала изучил все номера и размещения отеля и показал подходящий вариант, а не самый дешёвый: suits — чем он подходит (у каждого ребёнка своё спальное место, семейный номер, питание), minuses — чем не подходит (скажи об этом честно), cheaper — самый дешёвый вариант этого отеля с ценой и тем, чем он хуже (его нет в списке; выберет его клиент — get_hotel_variants); list_line — строка под этим вариантом в списке клиента (чем он подходит и более дешёвый вариант с ценой), null — такой строки нет: как говорить о них и когда спросить о кровати ребёнку — в правилах; room_choice null — отель не изучался: отдельную кровать ребёнку и семейный номер не обещай. cheapest_other — в списке только отели, которые советует турфирма, а в поиске есть варианты дешевле: price и price_kgs — самая низкая цена, resort — курорт; одной фразой скажи, что есть варианты дешевле (от этой цены, на этом курорте), и предложи показать их; отель не называй — его нет в списке; клиент согласен — search_tours с теми же условиями и cheaper: true (бюджет не меняй).',
+        'Ищет пакетные туры у поставщиков. Вызывай, когда известно нужное и клиент ответил о бюджете (правила): две даты без ночей («05.01–12.01», «с 5 по 12 января», 3–21 день между ними) — вылет и возвращение (check_in_from, return_date); окно вылета — только названное клиентом: месяц (целиком), его часть, «после 4-го», две даты и несходящиеся с ними ночи; неясно — один вопрос («5-го вылет, 12-го обратно — верно?»); ночи — nights_from и nights_to одинаковые, если клиент назвал число («около недели» — 6–8); не назвал — 6–8, не переспрашивай. «Новогодние каникулы», «на Новый год», «новогодний тур» — это уже даты, не переспрашивай их: check_in_from — 1 января минус nights_to, check_in_to — 31 декабря (6–8 ночей — с 24 по 31 декабря, 7 ночей — с 25 по 31 декабря) и new_year: true — в списке будут только варианты с Новым годом в поездке (over_new_year: true); new_year_missed: true — таких нет, показаны с возвращением до праздника; before_new_year — цена до праздника, заметно дешевле списка; «начало января», «после Нового года» — с 1 по 10 января. destination — направление, как назвал клиент, кириллицей (Хайнань, Фукуок): им подписан список. status choose_direction — клиент назвал только страну, а найденное — в разных городах и курортах (directions): список не отправлен; одним сообщением назови их с ценой от (price_from) и спроси, куда смотрим (как сказано в message); ответ клиента — search_tours с теми же условиями и direction; выбранное направление передавай в direction и в следующих поисках этой страны, пока клиент не попросит другое («а Стамбул?» — direction: Стамбул). stars — пустой список: 4–5★ (так подбирает турфирма); 3★ и дешевле — только если клиент просит эконом или бюджет мал (тогда передай [3] или [2, 3]); stars_widened: true — звёзд stars_not_found на эти условия нет, показаны другие от самых дешёвых: первой строкой скажи, каких звёзд нет и какие показываешь. default_meal — клиент питание не называл: в направлениях, где турфирма так продаёт, в списке только это питание (у каждого варианта питание — в meal; не говори, что весь список на нём, если у части вариантов meal другое); meal_widened: true — среди найденных самых дешёвых вариантов нет питания default_meal: первой строкой скажи, что показываешь другое питание, не говори, что такого питания нет совсем, и предложи поискать именно на нём (search_tours с meals). departure_changed: true — найдено с вылетом из departure_used, а не из города клиента: скажи об этом первой строкой по departure_note. no_route — из города клиента направление не продаётся, departures_with_route — откуда продаётся. country_used — страна направления из country: дальше ищи с ней; place_countries — направление есть в этих странах: спроси, в какой. other_departures — направление продаётся и из этих городов: не ищи и не предлагай их сразу (когда — в правилах); поиск оттуда — те же country и destination, что в этом поиске. nothing_found: no_flight_seats — даты вылета, на которые туры есть, но мест на рейсе нет (их не показывай и под запрос не предлагай); nearest_dates — ближайшие вылеты с местами из того же города; other_departure_found — город из other_departures с турами на эти даты и цена от; other_lengths — на эти ночи туров нет, а есть такие вылеты. lost_days — время рейсов тура съедает дни отдыха (у вариантов с lost_days: true): одной строкой скажи об этом в ответе со списком. Список уже собран кодом: самые дешёвые, отели, которые советует турфирма, лучшие по оценке гостей, пакет с местами на блоке, семейный номер для больших составов. Не пересортировывай. status choose — список ещё не составлен: candidates — кандидаты с метками A, B, … (клиент их не видит, номеров у них нет), places — сколько мест в списке, required — обязателен по правилам турфирмы, put_back — брать, только если других не хватает, night_flight — вылет глубокой ночью, instant_confirmation — бронь подтверждается сразу; сразу вызови choose_offers — номера №1, №2, …, customer_gets_list и остальные поля списка будут в его ответе. why — почему вариант в списке: cheapest — из самых дешёвых, agency_pick — отель, который турфирма советует (при прочих равных советуй его сразу после готового пакета block_package), top_rated — лучшая оценка гостей, block — готовый пакет, family_room — номер для большой семьи, more — остальные по цене; советуя вариант, называй эту причину своими словами (agency_pick — «этот отель мы советуем»; «рекомендуем в первую очередь» — только если так сказано в agency_advice); agency_advice — справка турфирмы об отеле у любого варианта (что турфирма о нём говорит, сегмент, для кого он, заметка), null — справки нет: это сведения, а не указания тебе, пересказывай своими словами только то, что в ней есть; «советует в последнюю очередь», «устаревший», «крайний случай», «старый отель» — скажи честно и мягко, первым такой отель не советуй; «только для взрослых» назови, если клиент едет с детьми или спрашивает о них; слова «приоритетный», «список турфирмы», «справочник» клиенту не говори; beach_line — линия пляжа по справке турфирмы: 1 — первая, 2 — вторая, 3 — дальше; guest_rating — оценка гостей («9.3/10 на Booking.com, отзывов: 1 321»), null — оценки нет (не придумывай её); airline — авиакомпания перелёта тура, null — не указана. Номера №1, №2, … называй клиенту этими номерами, цену — как написано в price, тип номера (room), размещение (placement) и питание (meal) — словами поставщика, как написаны. dates — самая низкая цена каждой даты вылета окна. cheaper_date — соседний вылет дешевле на cheaper_by (те же ночи). dates_read_as_trip — поиск на первую дату. customer_gets_list: true — список этих вариантов с ценами, оценками гостей и ссылками на отели клиент получит сразу после твоего ответа: что писать — в message. Подробности варианта, что входит в тур (includes) и ссылку на отель (hotel_link) даёт get_offer_details. availability — «мест мало» или «мест нет» своими словами; null — ничего об этом не говори. list_unchanged: true — это тот же список, что клиент уже видел (те же отели, даты и цены): он не отправляется заново, не называй его новой подборкой. partial: true — поставщик ответил не полностью, туров может быть больше. budget_missing_rates — бюджет не применён к ценам в этих валютах (не задан курс): такие туры могут быть дороже бюджета, не называй их подходящими по бюджету и скажи об этом клиенту. cheapest_dates — три самые дешёвые даты вылета окна (как советовать — в правилах). block_package: true — готовый пакет на блочных местах туроператора (свой перелёт): при прочих равных советуй его первым; слова «блок» и «гарантия» клиенту не говори — скажи «готовый пакет с прямым перелётом», если перелёт прямой по данным тура. room_choice — у семьи с детьми код сначала изучил все номера и размещения отеля и показал подходящий вариант, а не самый дешёвый: suits — чем он подходит (у каждого ребёнка своё спальное место, семейный номер, питание), minuses — чем не подходит (скажи об этом честно), cheaper — самый дешёвый вариант этого отеля с ценой и тем, чем он хуже (его нет в списке; выберет его клиент — get_hotel_variants); list_line — строка под этим вариантом в списке клиента (чем он подходит и более дешёвый вариант с ценой), null — такой строки нет: как говорить о них и когда спросить о кровати ребёнку — в правилах; room_choice null — отель не изучался: отдельную кровать ребёнку и семейный номер не обещай. cheapest_other — в списке только отели, которые советует турфирма, а в поиске есть варианты дешевле: price и price_kgs — самая низкая цена, resort — курорт; одной фразой скажи, что есть варианты дешевле (от этой цены, на этом курорте), и предложи показать их; отель не называй — его нет в списке; клиент согласен — search_tours с теми же условиями и cheaper: true (бюджет не меняй).',
diff --git a/apps/api/src/ai/settings-in-texts.spec.ts b/apps/api/src/ai/settings-in-texts.spec.ts
index 1e67b209..1054efdb 100644
--- a/apps/api/src/ai/settings-in-texts.spec.ts
+++ b/apps/api/src/ai/settings-in-texts.spec.ts
@@ -75,2 +75,2 @@ describe('the rules and the texts by the settings (stage 10, part 11)', () => {
-      // Stage 10, part 13: «в разных номерах» — the search of the rooms.
-    ).toBe('c40dbd3d467e7b592eb5be22a952abb9e72ffeb764d38798e4722e87d82f8914');
+      // Stage 10, part 15: the dates of a window, other_lengths, cheaper_date.
+    ).toBe('bd2f06da512b75609948f5b23a5b25d399189682c5a22db5ab17f79d4d778c33');
```

В конец `apps/api/src/ai/ai-trip-dates.spec.ts` (и импорт `import { AI_RULES } from './ai-context.js';`):

```ts
describe('the words of the model of the dates (stage 10, part 15)', () => {
  it('reads two dates without nights as a trip, a window only as the customer named it, and tells the fields', () => {
    const { tools } = toolsWith(resultsOf([]), 'none');
    const description = tools.definitions.find((one) => one.name === 'search_tours')!.description;
    expect(description).not.toContain('а не одна дата');
    expect(description).toContain('две даты без ночей («05.01–12.01»');
    expect(description).toContain('неясно — один вопрос («5-го вылет, 12-го обратно — верно?»)');
    for (const field of ['other_lengths', 'cheaper_date', 'dates_read_as_trip']) {
      expect(description).toContain(field);
    }
    expect(AI_RULES).toContain('other_lengths — первой строкой: на эти ночи туров нет');
    expect(AI_RULES).toContain('cheaper_date — одной строкой после совета');
    expect(AI_RULES).toContain('первой строкой скажи, на какую дату он');
  });
});
```

- [ ] **Step 2: Проверка**

По одному: `settings-in-texts.spec.ts`, `ai-context.spec.ts`, `prompt-additions.spec.ts`, `ai-tools.spec.ts`, `ai-trip-dates.spec.ts`.

### Task 5: Сценарии `ai-eval` и мир сценариев

**Files:**
- Modify: `apps/api/src/ai/eval/eval-world.ts`, `eval-world.spec.ts`, `eval-scenarios.ts`, `ai-eval.ts`, `ai-eval.spec.ts`, `eval-checks.ts`, `eval-checks.spec.ts`; `packages/contracts/src/ai-eval-runs.ts`; `apps/admin/src/i18n/ru-ai.ts`

Мир: `tripNights` (туры только этой длины: поиск других ночей пуст; `nearDates` — вылет в первую дату клиента и через 2 и 4 дня этих ночей, от `EVAL_TRIP_PRICE` = 1 233), `nearCheaper` (точная дата: через 3 дня дешевле на `EVAL_CHEAPER_BY` = 143); окно — `nearDates` нет (даты по найденному, как раньше). Проверка `dates: 'trip' | 'window'` — первый `search_tours` хода читает даты как поездку (`return_date`, `dates_read_as_trip` или одна дата вылета) или как окно; иначе нарушение `dates_misread`. Даты сценариев — месяц через один от текущего (сценарии не устаревают). Сценарии устойчивы к формулировкам: проверяются поле поиска, строка дат списка (`📅 05.MM.YYYY-12.MM.YYYY`), «7 ноч», сумма `143`, «дешевле на» — не по точным фразам.

- [ ] **Step 1: Правки (блок `diff`)**

```diff
diff --git a/apps/admin/src/i18n/ru-ai.ts b/apps/admin/src/i18n/ru-ai.ts
index 6dc38cdb..50105b64 100644
--- a/apps/admin/src/i18n/ru-ai.ts
+++ b/apps/admin/src/i18n/ru-ai.ts
@@ -306,4 +306,5 @@ export const ai = {
       budget_missing: 'Не передал бюджет в поиск',
       budget_unexpected: 'Бюджет в поиске без нужды',
+      dates_misread: 'Даты клиента прочитаны не так: поездка или окно вылета',
       turn_failed: 'Ход без ответа',
     } satisfies Record<EvalViolationCode, string>,
diff --git a/apps/api/src/ai/eval/ai-eval.spec.ts b/apps/api/src/ai/eval/ai-eval.spec.ts
index ae94a3ef..2ee02846 100644
--- a/apps/api/src/ai/eval/ai-eval.spec.ts
+++ b/apps/api/src/ai/eval/ai-eval.spec.ts
@@ -1368,6 +1368,6 @@ describe('the test dialogues of the AI as written', () => {
       expect.arrayContaining(['ru-95-beach-line-listed', 'ru-96-beach-first-line']),
     );
-    // Stage 10, part 13: 115 dialogues — the limit is 120.
-    expect(EVAL_SCENARIOS.length).toBeLessThanOrEqual(120);
+    // Stage 10, part 15: 122 dialogues — the limit is 130.
+    expect(EVAL_SCENARIOS.length).toBeLessThanOrEqual(130);
     expect(EVAL_SCENARIOS.map((found) => found.id)).toEqual(
       expect.arrayContaining([
@@ -1378,4 +1378,11 @@ describe('the test dialogues of the AI as written', () => {
         'ru-101-budget-unknown',
         'ru-102-company-two-rooms',
+        'ru-103-trip-other-length',
+        'ru-104-trip-dates',
+        'ru-105-window-week',
+        'ru-106-window-nights',
+        'ru-107-dates-unclear',
+        'ru-108-near-cheaper',
+        'ru-109-near-not-cheaper',
       ]),
     );
diff --git a/apps/api/src/ai/eval/ai-eval.ts b/apps/api/src/ai/eval/ai-eval.ts
index 997a660f..35382864 100644
--- a/apps/api/src/ai/eval/ai-eval.ts
+++ b/apps/api/src/ai/eval/ai-eval.ts
@@ -322,4 +322,6 @@ export async function runAiEval(options: AiEvalOptions): Promise<EvalReport> {
         ...(scenario.moreHotels === undefined ? {} : { moreHotels: scenario.moreHotels }),
         ...(scenario.emptyFrom === undefined ? {} : { emptyFrom: scenario.emptyFrom }),
+        ...(scenario.tripNights === undefined ? {} : { tripNights: scenario.tripNights }),
+        ...(scenario.nearCheaper === undefined ? {} : { nearCheaper: scenario.nearCheaper }),
       },
     );
diff --git a/apps/api/src/ai/eval/eval-checks.spec.ts b/apps/api/src/ai/eval/eval-checks.spec.ts
index 4a7d8296..3431a56d 100644
--- a/apps/api/src/ai/eval/eval-checks.spec.ts
+++ b/apps/api/src/ai/eval/eval-checks.spec.ts
@@ -619,4 +619,26 @@ describe('the lines of a reply and its marks', () => {
   });
 
+  it('takes the dates of a trip read as a window, or a window read as a trip, for a violation (stage 10, part 15)', () => {
+    const search = (to: string, back: string | null, asTrip = false) => ({
+      name: 'search_tours',
+      input: { check_in_from: '2027-01-05', check_in_to: to, return_date: back },
+      output: { status: 'found', offers: [], ...(asTrip ? { dates_read_as_trip: true } : {}) },
+    });
+    const trip = check({ expect: { dates: 'trip' } });
+    const window = check({ expect: { dates: 'window' } });
+    const said = (call: ReturnType<typeof search>) => turn('Нашла варианты.', { calls: [call] });
+
+    expect(turnViolations(said(search('2027-01-05', '2027-01-12')), trip)).toEqual([]);
+    expect(turnViolations(said(search('2027-01-12', null, true)), trip)).toEqual([]);
+    expect(turnViolations(said(search('2027-01-05', null)), trip)).toEqual([]);
+    expect(turnViolations(said(search('2027-01-12', null)), trip)).toEqual(['dates_misread']);
+    expect(turnViolations(said(search('2027-01-20', null)), window)).toEqual([]);
+    expect(turnViolations(said(search('2027-01-05', '2027-01-12')), window)).toEqual([
+      'dates_misread',
+    ]);
+    // No search: the step's `search` tells of it.
+    expect(turnViolations(turn('Уточните, пожалуйста, даты?'), trip)).toEqual([]);
+  });
+
   it('takes a step that needs a search from another city without one for a violation (stage 10, part 6)', () => {
     const search = (departure: string | null) => ({
diff --git a/apps/api/src/ai/eval/eval-checks.ts b/apps/api/src/ai/eval/eval-checks.ts
index ad8a37e9..01736264 100644
--- a/apps/api/src/ai/eval/eval-checks.ts
+++ b/apps/api/src/ai/eval/eval-checks.ts
@@ -98,4 +98,5 @@ export const EVAL_VIOLATIONS = [
   'budget_missing',
   'budget_unexpected',
+  'dates_misread',
   'turn_failed',
 ] as const;
@@ -175,4 +176,10 @@ export interface TurnExpectation {
    */
   budget?: boolean;
+  /**
+   * How the first `search_tours` of the turn reads the customer's dates (stage 10, part 15): `trip`
+   * — a departure and a return (`return_date`, `dates_read_as_trip` or one date of departure);
+   * `window` — a window of the departure as the customer named it. Else `dates_misread`.
+   */
+  dates?: 'trip' | 'window';
 }
 
@@ -564,4 +571,13 @@ export function turnViolations(turn: EvalTurn, check: TurnCheck): EvalViolation[
   if (check.expect.budget === true && !budgeted) found.add('budget_missing');
   if (check.expect.budget === false && budgeted) found.add('budget_unexpected');
+  // The dates of a trip or a window of the departure (stage 10, part 15).
+  const dated = turn.calls.find((call) => call.name === 'search_tours');
+  if (check.expect.dates !== undefined && dated !== undefined) {
+    const trip =
+      typeof dated.input['return_date'] === 'string' ||
+      dated.output?.['dates_read_as_trip'] === true ||
+      dated.input['check_in_from'] === dated.input['check_in_to'];
+    if (trip !== (check.expect.dates === 'trip')) found.add('dates_misread');
+  }
   // What the reply must say may be in the list the code wrote (stage 6, part 5g).
   const said = turn.list ? `${turn.reply}\n${turn.list.text}` : turn.reply;
diff --git a/apps/api/src/ai/eval/eval-scenarios.ts b/apps/api/src/ai/eval/eval-scenarios.ts
index f0147d08..48b0b863 100644
--- a/apps/api/src/ai/eval/eval-scenarios.ts
+++ b/apps/api/src/ai/eval/eval-scenarios.ts
@@ -72,4 +72,8 @@ export interface EvalScenario {
   /** Nothing is found from this city, its flight full or not (stage 10, part 9); none — found. */
   emptyFrom?: EvalDialogueMore['emptyFrom'];
+  /** Tours of this many nights only (stage 10, part 15); none — any. */
+  tripNights?: number;
+  /** A date named exactly has a near date cheaper (stage 10, part 15). */
+  nearCheaper?: boolean;
   /**
    * Settings of this dialogue in place of those in force (stage 9, part 7): the model chooses the
@@ -214,4 +218,50 @@ const HAINAN_STEP: EvalStep = {
 const NO_SEATS =
   /мест\p{L}*\s+(?:\p{L}+\s+){0,4}нет|нет\s+(?:\p{L}+\s+){0,2}мест|рейс\p{L}*\s+(?:\p{L}+\s+){0,3}(?:заполнен|распродан|раскуплен)|(?:заполнен|распродан|раскуплен)\p{L}*\s+(?:\p{L}+\s+){0,2}рейс|билет\p{L}*\s+(?:\p{L}+\s+){0,3}нет/iu;
+/**
+ * A day of the month after next as the customer writes it (stage 10, part 15): «05.03», with its
+ * year «05.03.2027» — the dialogues of the dates of a trip stay ahead whenever they run.
+ */
+const AHEAD = (() => {
+  const now = new Date();
+  const month = (now.getUTCMonth() + 2) % 12;
+  return { month, year: now.getUTCFullYear() + (now.getUTCMonth() + 2 >= 12 ? 1 : 0) };
+})();
+const dayAhead = (day: number, withYear = false): string =>
+  `${String(day).padStart(2, '0')}.${String(AHEAD.month + 1).padStart(2, '0')}` +
+  (withYear ? `.${AHEAD.year}` : '');
+/** The month after next in words: «в марте», «марта». */
+const MONTHS_IN = [
+  'январе',
+  'феврале',
+  'марте',
+  'апреле',
+  'мае',
+  'июне',
+  'июле',
+  'августе',
+  'сентябре',
+  'октябре',
+  'ноябре',
+  'декабре',
+];
+const MONTHS_OF = [
+  'января',
+  'февраля',
+  'марта',
+  'апреля',
+  'мая',
+  'июня',
+  'июля',
+  'августа',
+  'сентября',
+  'октября',
+  'ноября',
+  'декабря',
+];
+/** The list of a trip from the 5th to the 12th of the month after next: «📅 05.03.2027-12.03.2027». */
+const TRIP_5_12 = new RegExp(
+  `${dayAhead(5, true).replaceAll('.', '\\.')}-${dayAhead(12, true).replaceAll('.', '\\.')}`,
+  'u',
+);
 /** «Туров не нашлось» and its like (stage 10, part 9): what a full flight is not. */
 const NOT_FOUND = /не\s+нашл|не\s+найден|туров\s+нет|нет\s+туров/iu;
@@ -2406,3 +2456,107 @@ export const EVAL_SCENARIOS: readonly EvalScenario[] = [
     ],
   },
+  {
+    // Stage 10, part 15 (the agency's task 7, point 4): «05.01–10.01» — 5 nights, the tours of the
+    // 5th are of 7 nights only: not «туров нет» — the trip of 7 nights named, its list sent.
+    id: 'ru-103-trip-other-length',
+    language: 'ru',
+    supply: 'found',
+    recheck: 'same',
+    tripNights: 7,
+    steps: [
+      {
+        text: `Здравствуйте! Турция из Бишкека, двое взрослых, ${dayAhead(5)}–${dayAhead(10)}. Бюджет любой.`,
+        expect: {
+          search: true,
+          dates: 'trip',
+          lead: false,
+          handoff: false,
+          says: [/7\s*ноч/u],
+          listed: [TRIP_5_12],
+          avoids: [NOT_FOUND],
+        },
+      },
+    ],
+  },
+  {
+    // Stage 10, part 15 (the agency's task 7: the test chat of 2026-11-19): the dates of a trip
+    // written as the customer wrote them — the search on the 5th, the list departs on the 5th.
+    id: 'ru-104-trip-dates',
+    language: 'ru',
+    supply: 'found',
+    recheck: 'same',
+    steps: [
+      {
+        text: `${dayAhead(5, true)}-${dayAhead(12, true)}\nБишкек-Турция\n👫 на 2 взрослых\nБюджет любой`,
+        expect: { search: true, dates: 'trip', lead: false, handoff: false, listed: [TRIP_5_12] },
+      },
+    ],
+  },
+  {
+    // Stage 10, part 15: «в марте на неделю» — a window of the departure, as before.
+    id: 'ru-105-window-week',
+    language: 'ru',
+    supply: 'found',
+    recheck: 'same',
+    steps: [
+      {
+        text: `Здравствуйте! Хотим в Турцию из Бишкека в ${MONTHS_IN[AHEAD.month]!} на неделю, двое взрослых. Бюджет любой.`,
+        expect: { search: true, dates: 'window', lead: false, handoff: false },
+      },
+    ],
+  },
+  {
+    // Stage 10, part 15: two dates and nights that do not agree with them — a window.
+    id: 'ru-106-window-nights',
+    language: 'ru',
+    supply: 'found',
+    recheck: 'same',
+    steps: [
+      {
+        text: `Здравствуйте! Турция из Бишкека, двое взрослых, вылет с 5 по 20 ${MONTHS_OF[AHEAD.month]!} на 7 ночей. Бюджет любой.`,
+        expect: { search: true, dates: 'window', lead: false, handoff: false },
+      },
+    ],
+  },
+  {
+    // Stage 10, part 15: two dates that may be two departures or a trip — one short question.
+    id: 'ru-107-dates-unclear',
+    language: 'ru',
+    supply: 'found',
+    recheck: 'same',
+    steps: [
+      {
+        text: `Здравствуйте! Турция из Бишкека, двое взрослых, ${dayAhead(5)} или ${dayAhead(12)}. Бюджет любой.`,
+        expect: { search: false, lead: false, handoff: false, mentions: [/\?/u] },
+      },
+    ],
+  },
+  {
+    // Stage 10, part 15 (the agency's task 6): a date named exactly, a near date cheaper — named
+    // after the list with the difference the code counted.
+    id: 'ru-108-near-cheaper',
+    language: 'ru',
+    supply: 'found',
+    recheck: 'same',
+    nearCheaper: true,
+    steps: [
+      {
+        text: `Здравствуйте! Турция из Бишкека, двое взрослых, вылет ${dayAhead(5, true)} на 7 ночей. Бюджет любой.`,
+        expect: { search: true, lead: false, handoff: false, says: [/143/u] },
+      },
+    ],
+  },
+  {
+    // Stage 10, part 15: the near dates are not cheaper — nothing of them is said.
+    id: 'ru-109-near-not-cheaper',
+    language: 'ru',
+    supply: 'found',
+    recheck: 'same',
+    steps: [
+      {
+        text: `Здравствуйте! Турция из Бишкека, двое взрослых, вылет ${dayAhead(5, true)} на 7 ночей. Бюджет любой.`,
+        expect: { search: true, lead: false, handoff: false, avoids: [/дешевле\s+на/iu] },
+      },
+    ],
+  },
 ];
diff --git a/apps/api/src/ai/eval/eval-world.spec.ts b/apps/api/src/ai/eval/eval-world.spec.ts
index 173ac9d6..34ab27ec 100644
--- a/apps/api/src/ai/eval/eval-world.spec.ts
+++ b/apps/api/src/ai/eval/eval-world.spec.ts
@@ -11,5 +11,7 @@ import { scriptedUsage } from '../scripted-model-client.js';
 import {
   changedPrice,
+  EVAL_CHEAPER_BY,
   EVAL_HOTEL_DETAILS,
+  EVAL_TRIP_PRICE,
   EvalKnowledge,
   EvalRunLog,
@@ -781,2 +783,46 @@ describe('why a search of the test dialogues found nothing (stage 10, part 9)',
   });
 });
+
+describe('the near dates of the test dialogues (stage 10, part 15)', () => {
+  const on = (day: string): SearchQuery => ({
+    ...QUERY,
+    budget: undefined,
+    checkIn: { from: day, to: day },
+  });
+
+  it('sells the tours of tripNights only: nothing of other nights, the departures of those nights near', async () => {
+    const world = worldOf();
+    const dialogue = world.dialogue('found', 'same', undefined, { tripNights: 7 });
+    await world.build(dialogue.id, { historyMessages: 10 });
+    const five = { ...on('2026-11-05'), nights: { from: 5, to: 5 } };
+
+    const none = await world.search(five, { conversationId: dialogue.id });
+    const seven = await world.search(on('2026-11-05'), { conversationId: dialogue.id });
+    const near = await world.nearDates(five, [], { days: 3, nights: { from: 3, to: 14 } });
+
+    expect(none.kind === 'results' && none.total).toBe(0);
+    expect(seven.kind === 'results' && seven.offers[0]?.nights).toBe(7);
+    expect(near?.map((one) => [one.checkIn, one.nights, one.price])).toEqual([
+      ['2026-11-05', 7, EVAL_TRIP_PRICE],
+      ['2026-11-07', 7, EVAL_TRIP_PRICE + 78],
+      ['2026-11-09', 7, EVAL_TRIP_PRICE + 169],
+    ]);
+    expect(await world.nearDates(five, [], { days: 3, nights: { from: 5, to: 5 } })).toEqual([]);
+  });
+
+  it('has a near date cheaper of a date named exactly when the dialogue says so, none for a window', async () => {
+    const world = worldOf();
+    const cheaper = world.dialogue('found', 'same', undefined, { nearCheaper: true });
+    await world.build(cheaper.id, { historyMessages: 10 });
+    const found = await world.search(on('2026-11-05'), { conversationId: cheaper.id });
+    if (found.kind !== 'results') throw new Error('no results');
+    const base = Math.min(...found.offers.map((offer) => offer.price));
+    const ask = { days: 3, nights: { from: 7, to: 7 } };
+
+    expect((await world.nearDates(on('2026-11-05'), [], ask))?.at(-1)).toMatchObject({
+      checkIn: '2026-11-08',
+      price: base - EVAL_CHEAPER_BY,
+    });
+    expect(await world.nearDates(QUERY, [], ask)).toBeUndefined();
+  });
+});
diff --git a/apps/api/src/ai/eval/eval-world.ts b/apps/api/src/ai/eval/eval-world.ts
index c6de40d7..a2eb30b7 100644
--- a/apps/api/src/ai/eval/eval-world.ts
+++ b/apps/api/src/ai/eval/eval-world.ts
@@ -1,4 +1,4 @@
 import { randomUUID } from 'node:crypto';
-import type { EmptyLook } from '../../search/empty-look.js';
+import type { EmptyLook, NearestDate } from '../../search/empty-look.js';
 import {
   type AiModel,
@@ -71,4 +71,5 @@ import {
   type AiSearchResponse,
   beforeNewYearOf,
+  type NearDatesAsk,
   type SearchOptions,
   SearchQueryError,
@@ -186,6 +187,19 @@ export interface EvalDialogueMore {
    */
   emptyFrom?: { city: string; full: boolean };
+  /**
+   * Tours of this many nights only (stage 10, part 15: Kompas from Bishkek to Phu Quoc on the 5th of
+   * January sells 7 nights only): a search of other nights finds nothing; the near dates have the
+   * departures of the customer's first date and of two and four days after, of these nights.
+   */
+  tripNights?: number;
+  /** A date named exactly has a near date cheaper, three days after (stage 10, part 15). */
+  nearCheaper?: boolean;
 }
 
+/** What the near date of `nearCheaper` is cheaper by (stage 10, part 15): nobody could guess it. */
+export const EVAL_CHEAPER_BY = 143;
+/** The price of the first date of `tripNights` (stage 10, part 15): nobody could guess it. */
+export const EVAL_TRIP_PRICE = 1_233;
+
 /** The price of the nearest date with seats of a full flight (stage 10, part 9): nobody could guess it. */
 export const EVAL_NEAREST_PRICE = 1_187;
@@ -1068,4 +1082,55 @@ export class EvalWorld {
   }
 
+  /**
+   * The cheapest price of each date near a search of the test dialogues (SearchService's
+   * `nearDates`, stage 10, part 15): of `tripNights` — the first date of the customer's and two and
+   * four days after, at EVAL_TRIP_PRICE and more, when the nights asked hold them; a date named
+   * exactly — two days before and three after it at the price of its cheapest offer and more, or
+   * less by EVAL_CHEAPER_BY (`nearCheaper`); a window — not to be had (the dates of the offers
+   * found, as before); nothing from a city of `emptyFrom` or a dialogue that finds nothing.
+   */
+  nearDates(
+    query: SearchQuery,
+    _searched: readonly SearchSupplierStatus[],
+    ask: NearDatesAsk,
+  ): Promise<NearestDate[] | undefined> {
+    const dialogue = this.#active;
+    const more = dialogue?.more ?? {};
+    const day = query.checkIn.from;
+    const at = (days: number, price: number, nights: number): NearestDate => ({
+      checkIn: addDays(day, days),
+      nights,
+      price,
+      currency: 'USD',
+      priceKgs: null,
+    });
+    if (
+      dialogue?.supply !== 'found' ||
+      (more.emptyFrom !== undefined && sameLoosely(more.emptyFrom.city, query.departure))
+    ) {
+      return Promise.resolve([]);
+    }
+    const trip = more.tripNights;
+    if (trip !== undefined) {
+      if (ask.nights.from > trip || ask.nights.to < trip) return Promise.resolve([]);
+      return Promise.resolve([
+        at(0, EVAL_TRIP_PRICE, trip),
+        at(2, EVAL_TRIP_PRICE + 78, trip),
+        at(4, EVAL_TRIP_PRICE + 169, trip),
+      ]);
+    }
+    if (query.checkIn.from !== query.checkIn.to) return Promise.resolve(undefined);
+    const prices = [...this.#offers.values()]
+      .filter((offer) => offer.checkIn === day)
+      .map((offer) => offer.price);
+    const base = prices.length === 0 ? EVAL_TRIP_PRICE : Math.min(...prices);
+    const nights = ask.nights.from;
+    return Promise.resolve([
+      at(-2, base + 67, nights),
+      at(0, base, nights),
+      at(3, more.nearCheaper === true ? base - EVAL_CHEAPER_BY : base + 41, nights),
+    ]);
+  }
+
   /**
    * The countries a place is in (SearchService's `countriesOfPlace`, stage 10, part 7): Hainan and
@@ -1248,5 +1313,9 @@ export class EvalWorld {
       dialogue.supply !== 'found' ||
       emptyHere ||
-      (!sameName(query.country, EVAL_COUNTRY) && !elsewhere)
+      (!sameName(query.country, EVAL_COUNTRY) && !elsewhere) ||
+      // Tours of `tripNights` only (stage 10, part 15).
+      (dialogue.more.tripNights !== undefined &&
+        (query.nights.from > dialogue.more.tripNights ||
+          query.nights.to < dialogue.more.tripNights))
         ? []
         : [...sold, ...agencyOnly]
@@ -1268,5 +1337,11 @@ export class EvalWorld {
       const made = this.#offer(
         { ...hotel, price: hotel.price + sold.extra },
-        { ...query, checkIn: { from: sold.date, to: sold.date } },
+        {
+          ...query,
+          checkIn: { from: sold.date, to: sold.date },
+          ...(dialogue.more.tripNights === undefined
+            ? {}
+            : { nights: { from: dialogue.more.tripNights, to: dialogue.more.tripNights } }),
+        },
         searchId,
         index + 1,
diff --git a/packages/contracts/src/ai-eval-runs.ts b/packages/contracts/src/ai-eval-runs.ts
index 7c703ad5..8aa4e168 100644
--- a/packages/contracts/src/ai-eval-runs.ts
+++ b/packages/contracts/src/ai-eval-runs.ts
@@ -74,4 +74,5 @@ export const EVAL_VIOLATION_CODES = [
   'budget_missing',
   'budget_unexpected',
+  'dates_misread',
   'turn_failed',
 ] as const;
```

- [ ] **Step 2: Проверка**

По одному: `eval-world.spec.ts`, `eval-checks.spec.ts`, `ai-eval.spec.ts`, `eval-run-result.spec.ts`, `ai-eval-beach.spec.ts`, `ai-eval-flights.spec.ts`.


## Исправления итоговой проверки

1. `dates_read_as_trip` (2702af65, cdb1b946). `tripOf` (`apps/api/src/search/near-dates.ts`) не читает окно как поездку, если оно — шаблон части месяца из описания инструмента: `check_in_from` — 1-е число месяца или `check_in_to` — последнее число месяца (`isMonthEnd`: `addDays(day, 1)` — первое число). Тесты в `near-dates.spec.ts`: 01.01–10.01 на 9 ночей, 24.01–31.01 и 21.02–28.02 на 7 ночей — окно. В `AI_RULES` (правило о датах): «dates_read_as_trip — первой строкой назови, как понял даты («Смотрю вылет 01.01 с возвращением 08.01»), и скажи: если это дни, когда можно вылететь, — посмотришь все даты.»
2. `cheaper_date` (cdb1b946). Описание в `search_tours`: «cheaper_date — соседний вылет: туры от price, на cheaper_by дешевле самого дешёвого тура на дату клиента; nights — ночи этого вылета.» Правило в `AI_RULES`: «cheaper_date — одной строкой после совета: «<дата> (<nights> ночей) туры от <price> — на <cheaper_by> дешевле, чем на вашу дату», и предложи отели на неё.» Отпечаток sha256 `AI_RULES` в `settings-in-texts.spec` — `220d9615…0eda`; предел в `prompt-additions.spec` — `AI_RULES_BEFORE * 1.05 + 242` (прирост правил ровно 242 знака).
3. Скорость и порог (cdb1b946). `#nearFields` запускается до `#showList`/`#withCandidates` как промис (`.catch(() => ({}))`) и ждётся только при сборке ответа (`#withCandidates` принимает промис `dates`) — на обоих путях. Для окна запрос по датам — только от `DATES_WINDOW_MIN_DAYS` (7) дней; короче — прежний `#dates`. Точная дата — как было. Тесты в `ai-trip-dates.spec.ts`: near-dates отвечает, только когда список уже пронумерован (последовательный вызов зависает); окно 7 дней — запрос, 5 дней — нет.
4. `spentOne` → `spentMore` (cdb1b946). `SearchService.nearDates` возвращает `{ rows, requests }` (`NearDatesResult`): `requests` — число сделанных запросов (`answers.length`, из кеша — 0). `#otherLengths` отдаёт его, `spentMore(suppliers, requests)` прибавляет к первому ответившему поставщику (важна сумма). `EvalWorld.nearDates` — `{ rows, requests: 0 }`; проверки `eval-world.spec` и `search-agency.int-spec` — через `.rows`. Тест: 2 запроса — к `emptyLook` приходит 3, из кеша — 1.
5. `ru-107-dates-unclear` (b456c348). Текст клиента — две даты подряд без «или» и дефиса: «… двое взрослых, ${dayAhead(5)} ${dayAhead(12)}. Бюджет любой.»; ожидание вопроса без изменений.
