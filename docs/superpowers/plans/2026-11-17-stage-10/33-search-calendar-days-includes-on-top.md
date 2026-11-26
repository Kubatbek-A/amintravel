# Этап 10, часть 33 — дни вылета из календаря, повтор дня без ответа, состав тура в шапке списка

> Порядок — `docs/superpowers/PROCESS.md`, «Облегчённый порядок». Часть меняет список вариантов, который видит клиент, и запросы поиска: после неё — одна итоговая проверка (opus). Полный `pnpm check` не запускается (задание координатора: он — на слитом `main`).

**Источник.** Задание координатора 2026-11-26 (решения владельца: «давай делай все») по поиску бота «Вьетнам из Бишкека, 01–31.01.2027, 6–8 ночей, 2 взрослых, 4–5★»: 35 запросов к Crystal Bay (31 по дням + 4 отелей турфирмы), 15,6 с, `partial: true`, `error: timeout`; 5 запросов `SearchTour_PRICES` не ответили за 15 000 мс, в очереди каждый ждал 0,4–0,7 с. В календаре (`destination_calendar`) у Crystal Bay Бишкек → Вьетнам в январе 13 дат вылета (02, 05, 07, 09, 12, 14, 16, 19, 21, 23, 26, 28, 30); пришли полностью 07, 12, 23, 26, 28, 30, по одному отелю — 09, 14, не пришли — 02, 05, 16, 19, 21: 18 из 31 запроса ушли на дни без вылетов.

**Откуда взят код плана.** Текст написан сразу с полным кодом; код отдельно не собирался. План применён один раз к ветке `stage-10-part-33` от `main` `501e5e50` (новые файлы — `apply-step.mjs`, правки — `apply-edits.mjs` по блокам «Было/Стало»), коммит на задачу; настоящие выводы — в конце плана.

## Что выяснено (код `main` `501e5e50`, база сервера — только `select`)

1. Поиск AI по стране (`byDays` в `SearchService.search`) делит окно клиента на окна по `search.windowDays` (1) — `splitDates`, окна праздника — `splitWindows`, не больше `search.supplierConcurrency` × `WINDOWS_PER_SLOT` (8 × 4 = 32) окон у поставщика; окна одинаковы у всех поставщиков (`#askPlans`). Календарь вылетов поиск не читает: его читает только `suggest_destinations` (`DestinationCalendar.forWindow`).
2. Календарь — строка на поставщика, город вылета и страну (`supplier_id`, `departure_external_id` = `SupplierPlan.departureId`, `country_external_id` = `SupplierPlan.countryId`), `dates` (дни вылета любых туров), `block_dates` (туров на блоке), `checked_at`. Ночное чтение (`destination.sync`) обновляет все строки около 00:30 UTC; строка направления, чтение которого не удалось, остаётся вчерашней. На сервере 26.11 (все строки прочитаны этой ночью, кроме Voyager — 13.11):

| Поставщик | Направление | Дат всего | Последняя | Январь 2027 |
| --- | --- | --- | --- | --- |
| Crystal Bay | Бишкек → Вьетнам | 51 | 23.03.2027 | 13: 02, 05, 07, 09, 12, 14, 16, 19, 21, 23, 26, 28, 30 |
| Crystal Bay | Алматы → Вьетнам | 99 | 09.04.2027 | 22 |
| Crystal Bay | Алматы → Таиланд | 60 | 26.03.2027 | 15: чётные 02–30 |
| Kompas | Бишкек → Вьетнам | 50 | 20.03.2027 | 13 (те же) |
| Kompas | Алматы → Таиланд | 269 | 25.10.2027 | 31 |
| Kompas | Бишкек → Турция, ОАЭ; Алматы → Турция, ОАЭ | 126–300 | 31.03–31.05.2027 | 31 |
| Kompas | Бишкек → Египет | 61 | 30.03.2027 | 17 |
| Voyager | Бишкек → ОАЭ | 80 | 31.01.2027 | 31 (строка от 13.11 — старше 3 суток) |

3. Отели турфирмы спрашиваются по группам окон (`agencyGroups`): окна подряд не дольше 7 дней; окно после пропуска начинает свою группу — у дней из календаря (02, 05, 07…) каждый день стал бы группой (13 запросов вместо 5).
4. Повтора запроса нет: таймаут или `unavailable` окна делает поставщика `partial` (`statusOf`), повторяется только окно, отказанное как слишком широкое (`narrow_range`, `#ask`).
5. Строка «✅ Во все варианты входит: …» (часть 32a) стоит после последнего варианта (`offerListText`, `hotelDatesText`); в Instagram-списке гостиниц — в последнем блоке перед строкой о ценах (`instagramHotels`, `tail`); у вариантов и дат отеля в Instagram — последней строкой последней части (`listUnits` из `offerListText`).

## Решения автора

1. **Дни вылета из календаря — у каждого поставщика свои** (`calendarDays`, `departureWindows`, новый `search-calendar.ts`). Поиск AI по дням читает календарь каждого спрашиваемого поставщика (`SearchCatalog.departureCalendars`, один `select` на все планы) и спрашивает только дни `dates` ∪ `block_dates` в окне клиента — по `search.windowDays` дней в окне (окно — от дня вылета до дня вылета), не больше прежнего предела окон у поставщика; когда дней больше предела — они делятся поровну (как `splitWindows`). Окна праздника — так же, каждое по своим дням вылета.
2. **Когда календарь ничего не говорит — все дни, как сейчас:** строки нет; `checked_at` старше **3 суток** (`CALENDAR_FRESH_DAYS`: чтение идёт каждую ночь, неудачное оставляет вчерашнюю строку, поэтому строка в 1–2 суток — обычное дело; старше трёх — три ночи подряд не прочиталось, верить нельзя; Voyager на сервере как раз такой); в строке нет ни одной даты; последняя дата календаря раньше окна. **Окно выходит за горизонт календаря** (последняя дата внутри окна) — дни календаря до неё и все дни после неё.
3. **Календарь знает окно, а дней вылета в нём нет** — не ноль запросов и не «вариантов нет» по календарю: окно спрашивается **одним широким запросом** целиком (окна праздника — как есть, до трёх). Тур, поставленный в продажу после ночного чтения, не теряется; ответ «у основного поставщика вариантов нет», после которого спрашивают других поставщиков, — ответ самого поставщика, а не календаря. День вылета широкое окно найдёт, если он есть (поставщик обрывает ответ на первых днях окна, а здесь днём вылета может быть только редкий новый).
4. **Отели турфирмы — по неделям с днями вылета.** У поиска по дням `agencyGroups(…, gaps = true)`: окно после пропуска (дни без вылета) входит в группу, пока группа не длиннее 7 дней. Неделя без дней вылета группы не получает, значит и запроса. Вьетнам из Бишкека в январе: 02–07, 09–14, 16–21, 23–28, 30 — 5 групп (было 5 недель подряд).
5. **Повтор дня.** В поиске по дням запрос окна, завершившийся `timeout` (и наш `busy`) или `unavailable` (503, 429, сеть), повторяется один раз (`RETRIED_ERRORS`), пока у поиска есть запас запросов и срок (`SEARCH_DEADLINE_MS` 25 с); повтор и ответ на него — у того же окна (`requests` +1, `retried`); упал и повтор — окно остаётся с ошибкой, поиск частичный, как сейчас. `bad_request`, `auth`, `unknown` не повторяются (повтор даст то же). Поиск менеджера и поиск одного отеля — без повтора.
6. **Одновременность — без изменений, 8** (`search.supplierConcurrency`, на сервере не задана). Обоснование числом: в поиске 26.11 у Crystal Bay 31 запрос при 8 одновременно — ответили 26, в том числе стоявшие в очереди за тремя кругами; не ответили 5, и каждый ждал места 0,4–0,7 с — это запросы первого круга, которые поставщик не обработал за 15 с, а не очередь. Снижение до 4–6 не спасает такой запрос, а Kompas (основной для всех стран, кроме Вьетнама) теряет: 31 день Таиланда при 8 — 31 окно за 9,9 с (замер части 31), при 6 — не больше 24 окон (часть по 2 дня), при 4 — 16. Теперь у Crystal Bay в январе 13 запросов — два круга по 8 (около 6–8 с при 1,2–5,4 с на запрос), а повисший запрос после 15 с повторяется уже при пустой очереди (у повтора до 10 с срока поиска). Если в журналах `search done` у Crystal Bay останутся `retried` и `partial` — значение настройки можно снизить на сервере без выкладки (оно общее для поставщиков; раздельной одновременности нет — в «Переносы»).
7. **Журнал.** В строке `search done` — `calendar: [{ supplier, days }]` (сколько дней вылета дал календарь; 0 — окно одним запросом; поставщика без календаря нет) и `retried` (сколько окон повторено).
8. **Строка состава — в шапке.** «✅ Во все варианты входит: …» — сразу после строки «✈️ …» (нет строки авиакомпании — на её месте), до питания и строки о ценах: в списке гостиниц, вариантов и дат отеля (WhatsApp, тестовый чат — `offerListText`); в Instagram-списке гостиниц — в первом блоке (шапке) после «✈️», последний блок — строка о ценах, «все под запрос» и вопрос; у вариантов и дат отеля Instagram — в первом блоке (шапке), он режется из того же текста. «✅ входит: …» у вариантов с разным составом остаются у вариантов.

**Запросов теперь (по календарю 26.11, все отвечают с вариантами):**

| Поиск | Было | Стало |
| --- | --- | --- |
| Вьетнам из Бишкека, январь (Crystal Bay) | 31 + 5 отелей турфирмы = 36 | 13 + 5 = 18 (+ повторы не ответивших) |
| Таиланд из Алматы, январь (Kompas) | 31 + 5 = 36 | 31 + 5 = 36 (вылеты каждый день) |
| то же, если у Kompas нет вариантов (Crystal Bay) | ещё 31 + отели | ещё 15 + 4 |
| Египет из Бишкека, январь (Kompas) | 31 + 5 | 17 + 5 |

## Global Constraints

1. Полный `pnpm check` не запускается: `pnpm typecheck`, eslint и prettier по изменённым файлам, затронутые файлы тестов по одному (`pnpm exec vitest run <файл>`), тесты с базой — по одному файлу (Mac 8 ГБ), `db:check`, `pnpm build`, `check-files.mjs`.
2. Живые поставщики и модель не используются; база сервера — только `select`.
3. Миграций нет; контракт и админка не меняются.

Инструменты применения: `T=/Users/gulbadam/Desktop/Own/untitled\ folder/.superpowers/stage3-wip/plan-tools`, `P=docs/superpowers/plans/2026-11-17-stage-10/33-search-calendar-days-includes-on-top.md`, рабочая папка — корень ветки.

---

### Task 1: Дни вылета календаря, окна по ним, группы отелей турфирмы через пропуски

**Files:**
- Create: `apps/api/src/search/search-calendar.ts`, `apps/api/src/search/search-calendar.spec.ts`
- Modify: `apps/api/src/search/search-plan.ts` (`agencyGroups` — `gaps`)

- [ ] **Step 1: Тесты**

Создайте `apps/api/src/search/search-calendar.spec.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { CALENDAR_FRESH_DAYS, calendarDays, departureWindows, spanOf } from './search-calendar.js';
import { agencyGroups } from './search-plan.js';

const NOW = new Date('2026-11-26T09:00:00Z');
const JANUARY = { from: '2027-01-01', to: '2027-01-31' };
/** Crystal Bay, Bishkek to Vietnam, read on the night of 26.11 (destination_calendar). */
const VIETNAM = ['02', '05', '07', '09', '12', '14', '16', '19', '21', '23', '26', '28', '30'].map(
  (day) => `2027-01-${day}`,
);
const read = (dates: readonly string[], hoursAgo = 8) => ({
  dates,
  checkedAt: new Date(NOW.getTime() - hoursAgo * 3_600_000),
});
const day = (date: string) => ({ from: date, to: date });

describe('the days of departure of the night’s calendar (stage 10, part 33)', () => {
  it('gives the days of departure of the range, in order, once', () => {
    // The days of the tours on a block of seats come with the others: some twice.
    const dates = [...VIETNAM, '2027-03-23', '2026-12-30', '2027-01-05', '2027-01-30'];
    expect(calendarDays(JANUARY, read(dates), NOW)).toEqual(VIETNAM);
  });

  it('gives every day after the last day the calendar knows', () => {
    const march = { from: '2027-03-20', to: '2027-03-26' };
    expect(calendarDays(march, read(['2027-01-02', '2027-03-21', '2027-03-23']), NOW)).toEqual([
      '2027-03-21',
      '2027-03-23',
      '2027-03-24',
      '2027-03-25',
      '2027-03-26',
    ]);
  });

  it('tells nothing without a calendar, of one too old, of one without days or ending before the range', () => {
    expect(CALENDAR_FRESH_DAYS).toBe(3);
    expect(calendarDays(JANUARY, undefined, NOW)).toBeUndefined();
    // The calendar goes on to March: the whole of January is known.
    const known = [...VIETNAM, '2027-03-23'];
    expect(calendarDays(JANUARY, read(known, 3 * 24 + 1), NOW)).toBeUndefined();
    expect(calendarDays(JANUARY, read(known, 3 * 24 - 1), NOW)).toEqual(VIETNAM);
    expect(calendarDays(JANUARY, read([]), NOW)).toBeUndefined();
    expect(calendarDays(JANUARY, read(['2026-12-30']), NOW)).toBeUndefined();
  });

  it('gives no day when the calendar knows the range and has no departure in it', () => {
    expect(calendarDays({ from: '2027-01-03', to: '2027-01-04' }, read(VIETNAM), NOW)).toEqual([]);
  });

  it('spans windows in any order', () => {
    expect(
      spanOf([
        { from: '2027-01-11', to: '2027-01-20' },
        { from: '2027-01-01', to: '2027-01-10' },
      ]),
    ).toEqual({ from: '2027-01-01', to: '2027-01-20' });
  });
});

describe('the windows of the days of departure (stage 10, part 33)', () => {
  it('asks each day of departure alone by days, and the days of a week together by weeks', () => {
    expect(departureWindows([JANUARY], VIETNAM, 1, 32)).toEqual(VIETNAM.map(day));
    expect(departureWindows([JANUARY], VIETNAM, 7, 32)).toEqual([
      { from: '2027-01-02', to: '2027-01-07' },
      { from: '2027-01-09', to: '2027-01-14' },
      { from: '2027-01-16', to: '2027-01-21' },
      { from: '2027-01-23', to: '2027-01-28' },
      { from: '2027-01-30', to: '2027-01-30' },
    ]);
  });

  it('shares the days out evenly when they need more windows than the room', () => {
    expect(departureWindows([JANUARY], VIETNAM, 1, 5)).toEqual([
      { from: '2027-01-02', to: '2027-01-07' },
      { from: '2027-01-09', to: '2027-01-14' },
      { from: '2027-01-16', to: '2027-01-21' },
      { from: '2027-01-23', to: '2027-01-26' },
      { from: '2027-01-28', to: '2027-01-30' },
    ]);
    // The windows of an occasion: each its share by its days of departure.
    const ranges = [
      { from: '2027-01-11', to: '2027-01-20' },
      { from: '2027-01-01', to: '2027-01-10' },
    ];
    expect(departureWindows(ranges, VIETNAM, 1, 4)).toEqual([
      { from: '2027-01-02', to: '2027-01-05' },
      { from: '2027-01-07', to: '2027-01-09' },
      { from: '2027-01-12', to: '2027-01-14' },
      { from: '2027-01-16', to: '2027-01-19' },
    ]);
  });

  it('gives a range without a day of departure no window, and none when no range has one', () => {
    const ranges = [
      { from: '2027-01-03', to: '2027-01-04' },
      { from: '2027-01-05', to: '2027-01-06' },
    ];
    expect(departureWindows(ranges, VIETNAM, 1, 32)).toEqual([day('2027-01-05')]);
    expect(departureWindows([ranges[0]!], VIETNAM, 1, 32)).toEqual([]);
  });
});

describe('agencyGroups over the days without a departure (stage 10, part 33)', () => {
  it('groups the days of departure of a week over the days between them', () => {
    const days = VIETNAM.map(day);
    expect(agencyGroups(days, 7, true)).toEqual([
      days.slice(0, 3),
      days.slice(3, 6),
      days.slice(6, 9),
      days.slice(9, 12),
      days.slice(12),
    ]);
    // Without the calendar a gap starts a group of its own, as before.
    expect(agencyGroups(days.slice(0, 2))).toEqual([[days[0]], [days[1]]]);
  });
});
```

- [ ] **Step 2: Тесты падают**

```bash
pnpm exec vitest run apps/api/src/search/search-calendar.spec.ts 2>&1 | grep -E "Tests |FAIL|Error" | head -5
```

Expected: падает — нет модуля `./search-calendar.js`.

- [ ] **Step 3: Код**

Создайте `apps/api/src/search/search-calendar.ts`:

```ts
import { addDays, type DateWindow } from './search-plan.js';

/*
 * The days of departure the AI's search asks a supplier (stage 10, part 33: the search of 26.11 —
 * Vietnam from Bishkek, January, Crystal Bay — sent 18 of its 31 requests on days without a flight,
 * and lost 5 of the 13 days with one to the time limit): those of the night's calendar of the
 * direction (`destination_calendar`, DestinationCalendar.sync). Pure functions.
 */

/**
 * The age of the calendar of a direction the search still trusts, in days (stage 10, part 33): it is
 * read every night, and a night whose read failed (the supplier down, a deploy at its hour) keeps
 * the row of the night before — a row of a day or two is usual; older than three, three reads in a
 * row have failed, and the direction is asked every day, as before the calendar.
 */
export const CALENDAR_FRESH_DAYS = 3;

const DAY_MS = 86_400_000;

/** The night's calendar of one direction of a supplier: its days of departure and when it was read. */
export interface DepartureCalendar {
  /** The days of departure of any tour and of those on a block of seats, `YYYY-MM-DD`. */
  dates: readonly string[];
  checkedAt: Date;
}

/** The dates from the first of `windows` to the last, whatever their order. */
export function spanOf(windows: readonly DateWindow[]): DateWindow {
  return {
    from: windows.reduce((first, one) => (one.from < first ? one.from : first), windows[0]!.from),
    to: windows.reduce((last, one) => (one.to > last ? one.to : last), windows[0]!.to),
  };
}

/**
 * The days of departure of `range` to ask a supplier by its calendar, in order: those it has within
 * the range and, after its last day (the end of what it knows), every day of the range. Undefined —
 * the calendar tells nothing: there is none, it is older than CALENDAR_FRESH_DAYS, it has no day at
 * all, or its last is before the range — every day is asked, as before; empty — it knows the range
 * and there is no departure in it.
 */
export function calendarDays(
  range: DateWindow,
  calendar: DepartureCalendar | undefined,
  now: Date,
): string[] | undefined {
  if (calendar === undefined) return undefined;
  if (now.getTime() - calendar.checkedAt.getTime() > CALENDAR_FRESH_DAYS * DAY_MS) return undefined;
  const known = [...new Set(calendar.dates)].sort();
  const last = known.at(-1);
  if (last === undefined || last < range.from) return undefined;
  const days = known.filter((day) => day >= range.from && day <= range.to);
  for (let day = addDays(last, 1); day <= range.to; day = addDays(day, 1)) days.push(day);
  return days;
}

/** The days in windows of `windowDays` days at most, each from a day of departure to one. */
function byWindowDays(days: readonly string[], windowDays: number): DateWindow[] {
  const windows: DateWindow[] = [];
  for (const day of days) {
    const last = windows.at(-1);
    if (last !== undefined && day <= addDays(last.from, Math.max(1, windowDays) - 1)) {
      last.to = day;
    } else {
      windows.push({ from: day, to: day });
    }
  }
  return windows;
}

/** The days in `count` windows of days that follow, the first ones having one day more. */
function evenly(days: readonly string[], count: number): DateWindow[] {
  const base = Math.floor(days.length / count);
  const longer = days.length % count;
  const windows: DateWindow[] = [];
  let at = 0;
  for (let index = 0; index < count; index += 1) {
    const length = base + (index < longer ? 1 : 0);
    windows.push({ from: days[at]!, to: days[at + length - 1]! });
    at += length;
  }
  return windows;
}

/**
 * The windows of the AI's search of a supplier whose calendar knows the days (calendarDays): the
 * days of departure of each of `ranges` (the dates of the request, or the windows of an occasion) in
 * windows of `windowDays` days at most, each from a day of departure to one; `max` windows at most —
 * when they need more, each range gets a share of `max` by its days of departure (one at least) and
 * its days go evenly into them. A range without a day of departure gets none; empty — no range has
 * one. In date order.
 */
export function departureWindows(
  ranges: readonly DateWindow[],
  days: readonly string[],
  windowDays: number,
  max: number,
): DateWindow[] {
  const within = ranges.map((range) => days.filter((day) => day >= range.from && day <= range.to));
  const wanted = within.map((list) => byWindowDays(list, windowDays));
  const total = within.reduce((sum, list) => sum + list.length, 0);
  const room = Math.max(max, within.filter((list) => list.length > 0).length);
  const fits = wanted.reduce((sum, windows) => sum + windows.length, 0) <= room;
  return within
    .flatMap((list, at) => {
      if (list.length === 0) return [];
      if (fits) return wanted[at]!;
      const share = Math.floor((room * list.length) / total);
      return evenly(list, Math.max(1, Math.min(wanted[at]!.length, share)));
    })
    .sort((one, other) => (one.from < other.from ? -1 : one.from > other.from ? 1 : 0));
}
```

#### Правка `apps/api/src/search/search-plan.ts`

Было:

```ts
 * (AGENCY_WINDOW_DAYS); a window as long or longer, or after a gap, starts a group of its own. In
 * the order given.
 */
export function agencyGroups(
  windows: readonly DateWindow[],
  days = AGENCY_WINDOW_DAYS,
): DateWindow[][] {
  const groups: DateWindow[][] = [];
  for (const window of windows) {
    const group = groups.at(-1);
    const last = group?.at(-1);
    if (
      group !== undefined &&
      last !== undefined &&
      addDays(last.to, 1) === window.from &&
```

Стало:

```ts
 * (AGENCY_WINDOW_DAYS); a window as long or longer, or after a gap, starts a group of its own. In
 * the order given. `gaps` — the days between the windows have no departure (the AI's search by the
 * days of the calendar, stage 10, part 33): a window after a gap joins the group too.
 */
export function agencyGroups(
  windows: readonly DateWindow[],
  days = AGENCY_WINDOW_DAYS,
  gaps = false,
): DateWindow[][] {
  const groups: DateWindow[][] = [];
  for (const window of windows) {
    const group = groups.at(-1);
    const last = group?.at(-1);
    if (
      group !== undefined &&
      last !== undefined &&
      (gaps ? window.from > last.to : addDays(last.to, 1) === window.from) &&
```

- [ ] **Step 4: Тесты проходят, типы**

```bash
pnpm exec vitest run apps/api/src/search/search-calendar.spec.ts apps/api/src/search/search-plan.spec.ts 2>&1 | grep -E "Tests |FAIL"
pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && echo types-ok
```

Expected: проходят; `types-ok`.

- [ ] **Step 5: Коммит**

```bash
git add apps/api/src/search/search-calendar.ts apps/api/src/search/search-calendar.spec.ts apps/api/src/search/search-plan.ts
git commit -m "feat: the days of departure of the night's calendar and their windows for the AI's search

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 2: Поиск AI по дням — дни календаря у каждого поставщика, повтор дня без ответа

**Files:**
- Create: `apps/api/test/search-calendar-days.int-spec.ts`
- Modify: `apps/api/src/search/search-catalog.ts` (`departureCalendars`), `apps/api/src/search/search.service.ts` (`#askPlans`, `#askSupplier`, `#ask`, `#calendarsOf`, журнал `search done`)

- [ ] **Step 1: Тесты**

Создайте `apps/api/test/search-calendar-days.int-spec.ts`:

```ts
import type { CountrySuppliers, KgsRates, SearchQuery } from '@amin/contracts';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { eq, inArray } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { Db } from '../src/db/client.js';
import { DATABASE } from '../src/db/database.module.js';
import {
  destinationCalendar,
  priorityHotels,
  searches,
  settings,
  supplierHotels,
  suppliers,
} from '../src/db/schema.js';
import { HotelLinks } from '../src/hotels/hotel-links.js';
import { HotelMatches } from '../src/hotels/hotel-matches.js';
import { KompasPages } from '../src/hotels/kompas-pages.js';
import { PriorityHotels } from '../src/priority-hotels/priority-hotels.js';
import { NO_STUDY } from '../src/search/offer-study.js';
import { SearchCatalog } from '../src/search/search-catalog.js';
import { addDays } from '../src/search/search-plan.js';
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
import {
  type FakeSamoReply,
  type FakeSamoRequest,
  FakeSamoServer,
} from './support/fake-samo-server.js';
import {
  clearSearchCatalog,
  daysFromToday,
  pricesAnswer,
  type ScriptedPrice,
  type SearchSuppliers,
  seedSearchCatalog,
} from './support/search-catalog.js';

const KOMPAS_TOKEN = 'fake-samo-token-calendar-kompas';
const CRYSTAL_TOKEN = 'fake-samo-token-calendar-crystal';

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
  // Kompas the main supplier of Turkey: Crystal Bay only when it has no offer.
  'search.countrySuppliers': { main: 'Kompas', countries: '' },
};

const KOMPAS_HOTELS: ScriptedPrice[] = [
  { hotelKey: '1001', hotel: 'Kompas Five', price: 900, star: '*****' },
  { hotelKey: '1002', hotel: 'Kompas Four', price: 700, star: '****' },
];
const CRYSTAL_HOTELS: ScriptedPrice[] = [
  { hotelKey: '2001', hotel: 'Crystal Four', price: 800, star: '4*' },
];
/** An agency's hotel of Kompas, dearer than its page: asked apart, by id. */
const CALENDAR_PALACE: ScriptedPrice = {
  hotelKey: '1071',
  hotel: 'Kompas Calendar Palace',
  price: 2_500,
  star: '*****',
};

/**
 * The AI's search by the days of departure of the night's calendar (stage 10, part 33): only the
 * days of the calendar of each supplier, the agency's hotels only for the weeks with one; every day
 * without a calendar or with one too old; the dates once as a whole when it has no departure in
 * them; a day asked once more after a timeout or the supplier unavailable.
 */
describe('the AI’s search by the days of the calendar, a day asked again (stage 10, part 33)', () => {
  let kompasFake: FakeSamoServer;
  let crystalFake: FakeSamoServer;
  let app: NestFastifyApplication;
  let db: Db;
  let ids: SearchSuppliers;
  const lines: { level: string; fields: Record<string, unknown>; message: string }[] = [];
  const logger: SearchLogger = {
    info: (fields, message) => lines.push({ level: 'info', fields, message }),
    warn: (fields, message) => lines.push({ level: 'warn', fields, message }),
    error: (fields, message) => lines.push({ level: 'error', fields, message }),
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
  /** A request of its own dates for each test: `days` of departure from `from` days ahead. */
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
  ): Promise<AiSearchResults> => {
    const found = await serviceWith().search(query, options);
    if (found.kind !== 'results') throw new Error(`expected results, got ${found.kind}`);
    searchIds.push(found.searchId);
    return found;
  };
  const priceRequests = (fake: FakeSamoServer): FakeSamoRequest[] =>
    fake.requests.filter((request) => request.action === 'SearchTour_PRICES');
  /** The requests of the windows: without the agency's hotels. */
  const plainOf = (fake: FakeSamoServer) =>
    priceRequests(fake).filter((request) => request.params['HOTELS'] === undefined);
  const datesOf = (requests: FakeSamoRequest[]) =>
    requests.map((request) => [request.params['CHECKIN_BEG'], request.params['CHECKIN_END']]);
  const samo = (day: string) => day.replaceAll('-', '');
  const searchDone = () => lines.find((line) => line.message === 'search done')?.fields ?? {};
  /** Kompas's calendar of Turkey from Bishkek (the seed: departure `1`, country `6`). */
  const calendarOf = async (dates: readonly string[], checkedAt = new Date()) => {
    await db
      .insert(destinationCalendar)
      .values({
        supplierId: ids.kompas,
        departureExternalId: '1',
        countryExternalId: '6',
        dates: [...dates],
        checkedAt,
      })
      .onConflictDoUpdate({
        target: [
          destinationCalendar.supplierId,
          destinationCalendar.departureExternalId,
          destinationCalendar.countryExternalId,
        ],
        set: { dates: [...dates], checkedAt },
      });
  };
  const kompasAnswer = (params: Record<string, string>): FakeSamoReply => {
    const asked = params['HOTELS']?.split(',');
    return pricesAnswer(
      params,
      asked === undefined ? KOMPAS_HOTELS : asked.includes('1071') ? [CALENDAR_PALACE] : [],
    );
  };
  const answerAll = () => {
    kompasFake.reply('SearchTour_PRICES', kompasAnswer);
    crystalFake.reply('SearchTour_PRICES', (params) => pricesAnswer(params, CRYSTAL_HOTELS));
  };
  /** Kompas's answers, its first `fails` requests of the first day of `query` answered by `how`. */
  const failFirstDay = (
    query: SearchQuery,
    fails: number,
    how: (params: Record<string, string>) => FakeSamoReply,
  ) => {
    let failed = 0;
    kompasFake.reply('SearchTour_PRICES', (params) => {
      const first =
        params['HOTELS'] === undefined && params['CHECKIN_BEG'] === samo(query.checkIn.from);
      if (first && failed < fails) {
        failed += 1;
        return how(params);
      }
      return kompasAnswer(params);
    });
  };
  const firstDayOf = (query: SearchQuery) =>
    plainOf(kompasFake).filter(
      (request) => request.params['CHECKIN_BEG'] === samo(query.checkIn.from),
    );
  const reset = async () => {
    kompasFake.reset();
    crystalFake.reset();
    lines.length = 0;
    answerAll();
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
    await db.insert(supplierHotels).values({
      supplierId: ids.kompas,
      externalId: '1071',
      countryExternalId: '6',
      resortExternalId: '50',
      name: 'Kompas Calendar Palace',
      stars: '*****',
      starGroupKeys: ['5'],
    });
    await db.insert(priorityHotels).values({ country: 'Турция', name: 'Kompas Calendar Palace' });
    await reset();
  });

  afterEach(reset);

  afterAll(async () => {
    await db.delete(priorityHotels).where(eq(priorityHotels.name, 'Kompas Calendar Palace'));
    if (searchIds.length > 0) await db.delete(searches).where(inArray(searches.id, searchIds));
    await clearSearchCatalog(db, ids);
    await app.close();
    await kompasFake.close();
    await crystalFake.close();
  });

  it('asks the 13 days of departure of 31, the agency’s hotels only for the weeks with one; the panel as before', async () => {
    const query = queryOn(60, 31);
    const at = (offset: number) => addDays(query.checkIn.from, offset);
    // No departure from the 8th to the 14th day.
    const offsets = [0, 2, 4, 6, 14, 16, 18, 20, 21, 23, 25, 27, 29];
    // The calendar goes on after the dates: the 31st day is known to have no departure.
    await calendarOf([...offsets.map(at), at(40)]);
    const found = await search(query);

    expect(datesOf(plainOf(kompasFake)).sort()).toEqual(
      offsets.map((offset) => [samo(at(offset)), samo(at(offset))]),
    );
    const agency = priceRequests(kompasFake).filter((one) => one.params['HOTELS'] !== undefined);
    expect(datesOf(agency).sort()).toEqual([
      [samo(at(0)), samo(at(6))],
      [samo(at(14)), samo(at(20))],
      [samo(at(21)), samo(at(27))],
      [samo(at(29)), samo(at(29))],
    ]);
    expect(priceRequests(crystalFake)).toEqual([]);
    expect(found.partial).toBe(false);
    expect(found.suppliers[0]).toMatchObject({ supplier: 'kompas', outcome: 'ok', requests: 17 });
    expect(searchDone()).toMatchObject({ calendar: [{ supplier: 'kompas', days: 13 }] });
    expect(searchDone()).not.toHaveProperty('retried');

    kompasFake.reset();
    crystalFake.reset();
    answerAll();
    // The panel's search of the same dates: its two windows, the calendar not read.
    await search(query, { pageSize: 5 });
    expect(priceRequests(kompasFake)).toHaveLength(2);
  });

  it('asks every day without a calendar, with one older than three days, or one ending before the dates', async () => {
    const cases: [string, number, (query: SearchQuery) => Promise<void>][] = [
      ['none', 70, () => Promise.resolve()],
      [
        'old',
        80,
        (query) =>
          calendarOf(
            [addDays(query.checkIn.from, 1)],
            new Date(Date.now() - (3 * 24 + 1) * 3_600_000),
          ),
      ],
      ['ended', 90, (query) => calendarOf([addDays(query.checkIn.from, -1)])],
    ];
    for (const [name, from, seed] of cases) {
      await reset();
      const query = queryOn(from, 5);
      await seed(query);
      await search(query);
      expect([name, plainOf(kompasFake).length]).toEqual([name, 5]);
      expect([name, searchDone()['calendar']]).toEqual([name, undefined]);
    }
  });

  it('asks the days of the calendar up to its last day and every day after it', async () => {
    const query = queryOn(110, 10);
    const at = (offset: number) => addDays(query.checkIn.from, offset);
    await calendarOf([at(1), at(4)]);
    await search(query);

    expect(datesOf(plainOf(kompasFake)).sort()).toEqual(
      [1, 4, 5, 6, 7, 8, 9].map((offset) => [samo(at(offset)), samo(at(offset))]),
    );
    expect(searchDone()).toMatchObject({ calendar: [{ supplier: 'kompas', days: 7 }] });
  });

  it('asks the dates once as a whole when the calendar has none of them; the others when nothing is found', async () => {
    const query = queryOn(130, 10);
    await calendarOf([addDays(query.checkIn.from, -3), addDays(query.checkIn.to, 5)]);
    kompasFake.reply('SearchTour_PRICES', (params) => pricesAnswer(params, []));
    const found = await search(query);

    expect(datesOf(plainOf(kompasFake))).toEqual([
      [samo(query.checkIn.from), samo(query.checkIn.to)],
    ]);
    expect(found.suppliers[0]).toMatchObject({ supplier: 'kompas', outcome: 'ok', requests: 1 });
    expect(searchDone()).toMatchObject({ calendar: [{ supplier: 'kompas', days: 0 }] });
    // Kompas has no offer: Crystal Bay, without a calendar, every day.
    expect(plainOf(crystalFake)).toHaveLength(10);
    expect(found.partial).toBe(false);
  });

  it('asks a day once more after a timeout or the supplier unavailable: whole when the repeat answers', async () => {
    // A request of a supplier has 3 s; the first one of the first day takes 3.5 s.
    await db
      .insert(settings)
      .values({ key: 'search.supplierTimeoutSeconds', value: 3 })
      .onConflictDoUpdate({ target: settings.key, set: { value: 3 } });
    app.get(SettingsService).invalidate();
    try {
      const slow = queryOn(150, 3);
      failFirstDay(slow, 1, (params) => ({ ...kompasAnswer(params), delayMs: 3_500 }));
      const found = await search(slow);

      expect(found.partial).toBe(false);
      expect(firstDayOf(slow)).toHaveLength(2);
      // Three days, the repeat, the agency's hotels of the week.
      expect(found.suppliers[0]).toMatchObject({ supplier: 'kompas', outcome: 'ok', requests: 5 });
      expect(searchDone()).toMatchObject({ retried: 1 });
    } finally {
      await db.delete(settings).where(eq(settings.key, 'search.supplierTimeoutSeconds'));
      app.get(SettingsService).invalidate();
    }

    await reset();
    const down = queryOn(155, 3);
    failFirstDay(down, 1, () => ({ status: 503 }));
    const found = await search(down);
    expect(found.partial).toBe(false);
    expect(firstDayOf(down)).toHaveLength(2);
  }, 20_000);

  it('asks the agency’s hotels beside the repeat of a day, not after it: a repeat running to the deadline leaves them time', async () => {
    // A request has 3 s, the search 5 s: the first day takes 3.5 s twice — its repeat (from the
    // third second) would run to the deadline, the agency's hotels of the week go at the third second.
    await db
      .insert(settings)
      .values({ key: 'search.supplierTimeoutSeconds', value: 3 })
      .onConflictDoUpdate({ target: settings.key, set: { value: 3 } });
    app.get(SettingsService).invalidate();
    try {
      const query = queryOn(170, 3);
      failFirstDay(query, 2, (params) => ({ ...kompasAnswer(params), delayMs: 3_500 }));
      const found = await search(query);

      const agency = priceRequests(kompasFake).filter((one) => one.params['HOTELS'] !== undefined);
      expect(agency).toHaveLength(1);
      expect(firstDayOf(query).filter((one) => one.params['HOTELS'] === undefined)).toHaveLength(2);
      expect(found.partial).toBe(true);
      expect(searchDone()).toMatchObject({ retried: 1 });
      expect(JSON.stringify(found)).toContain('Kompas Calendar Palace');
    } finally {
      await db.delete(settings).where(eq(settings.key, 'search.supplierTimeoutSeconds'));
      app.get(SettingsService).invalidate();
    }
  }, 20_000);

  it('leaves the search partial when the repeat fails too, asking no third time; the panel asks none', async () => {
    const query = queryOn(160, 3);
    failFirstDay(query, 5, () => ({ status: 503 }));
    const found = await search(query);

    expect(found.partial).toBe(true);
    expect(firstDayOf(query)).toHaveLength(2);
    expect(found.suppliers[0]).toMatchObject({
      supplier: 'kompas',
      outcome: 'partial',
      error: 'unavailable',
      requests: 5,
    });
    // Kompas has offers of the other days: Crystal Bay is not asked.
    expect(priceRequests(crystalFake)).toEqual([]);

    await reset();
    const panel = queryOn(165, 3);
    failFirstDay(panel, 5, () => ({ status: 503 }));
    const shown = await search(panel, { pageSize: 5 });
    expect(shown.partial).toBe(true);
    expect(plainOf(kompasFake)).toHaveLength(1);
  });
});
```

#### Правка `apps/api/test/search-agency.int-spec.ts`

Было:

```ts
    kompasFake.reply('SearchTour_PRICES', { status: 503, raw: 'Service Unavailable' });
    await search(queryOn(62));
    expect(hotelsAsked(kompasFake)).toEqual([undefined]);
```

Стало:

```ts
    kompasFake.reply('SearchTour_PRICES', { status: 503, raw: 'Service Unavailable' });
    await search(queryOn(62));
    // The window is asked once more (stage 10, part 33), the agency's hotels never.
    expect(hotelsAsked(kompasFake)).toEqual([undefined, undefined]);
```

- [ ] **Step 2: Тесты падают**

```bash
pnpm exec vitest run apps/api/test/search-calendar-days.int-spec.ts 2>&1 | grep -E "Tests |✓|×|FAIL" | head -12
```

Expected: падают проверки дней календаря, широкого окна и повтора; «every day without a calendar…» проходит и до кода.

- [ ] **Step 3: Код**

#### Правка `apps/api/src/search/search-catalog.ts`

Было:

```ts
import {
  supplierCountries,
  supplierDepartures,
  supplierHotels,
```

Стало:

```ts
import {
  destinationCalendar,
  supplierCountries,
  supplierDepartures,
  supplierHotels,
```

#### Правка `apps/api/src/search/search-catalog.ts`

Было:

```ts
import { namesPlaceStrictly, type ResortRegion } from './ai-scope.js';
```

Стало:

```ts
import { namesPlaceStrictly, type ResortRegion } from './ai-scope.js';
import type { DepartureCalendar } from './search-calendar.js';
```

#### Правка `apps/api/src/search/search-catalog.ts`

Было:

```ts
      regions.set(resortKey(row.supplierId, row.externalId), {
        name: row.name,
        latinName: row.latinName,
      });
    }
    return regions;
  }
```

Стало:

```ts
      regions.set(resortKey(row.supplierId, row.externalId), {
        name: row.name,
        latinName: row.latinName,
      });
    }
    return regions;
  }

  /**
   * The night's calendar of the departures of the direction of each of `plans` (stage 10, part 33:
   * `destination_calendar` by the supplier, the departure city and the country of the plan), by the
   * supplier's id: the days of departure of any tour with those on a block of seats, and when it
   * was read. A direction never read is not in the map.
   */
  async departureCalendars(
    plans: readonly Pick<SupplierPlan, 'supplier' | 'departureId' | 'countryId'>[],
  ): Promise<Map<string, DepartureCalendar>> {
    const calendars = new Map<string, DepartureCalendar>();
    if (plans.length === 0) return calendars;
    const rows = await this.db
      .select({
        supplierId: destinationCalendar.supplierId,
        dates: destinationCalendar.dates,
        blockDates: destinationCalendar.blockDates,
        checkedAt: destinationCalendar.checkedAt,
      })
      .from(destinationCalendar)
      .where(
        or(
          ...plans.map((plan) =>
            and(
              eq(destinationCalendar.supplierId, plan.supplier.id),
              eq(destinationCalendar.departureExternalId, plan.departureId),
              eq(destinationCalendar.countryExternalId, plan.countryId),
            ),
          ),
        ),
      );
    for (const row of rows) {
      calendars.set(row.supplierId, {
        dates: [...row.dates, ...row.blockDates],
        checkedAt: row.checkedAt,
      });
    }
    return calendars;
  }
```

#### Правка `apps/api/src/search/search.service.ts`

Было:

```ts
import { isSupplierNamed, mainSupplierOf } from './country-suppliers.js';
```

Стало:

```ts
import { isSupplierNamed, mainSupplierOf } from './country-suppliers.js';
import {
  calendarDays,
  type DepartureCalendar,
  departureWindows,
  spanOf,
} from './search-calendar.js';
```

#### Правка `apps/api/src/search/search.service.ts`

Было:

```ts
  addDays,
  agencyGroups,
```

Стало:

```ts
  addDays,
  AGENCY_WINDOW_DAYS,
  agencyGroups,
```

#### Правка `apps/api/src/search/search.service.ts`

Было:

```ts
  /** The `timeout` was ours: the request waited for a free slot held by our other requests. */
  busy?: boolean;
}
```

Стало:

```ts
  /** The `timeout` was ours: the request waited for a free slot held by our other requests. */
  busy?: boolean;
  /** Asked once more after a timeout or the supplier unavailable (stage 10, part 33). */
  retried?: boolean;
}
```

#### Правка `apps/api/src/search/search.service.ts`

Было:

```ts
  /** The requests of the hotels of the agency's list (stage 10, part 2), one a group at most. */
  agency: AgencyOutcome[];
}
```

Стало:

```ts
  /** The requests of the hotels of the agency's list (stage 10, part 2), one a group at most. */
  agency: AgencyOutcome[];
  /**
   * The days of departure its calendar gave the AI's search (stage 10, part 33: calendarDays); 0 —
   * none in the dates, asked once as a whole; absent — no calendar to go by, every day.
   */
  calendarDays?: number;
}
```

#### Правка `apps/api/src/search/search.service.ts`

Было:

```ts
const MANAGER_CONCURRENCY = 2;
```

Стало:

```ts
const MANAGER_CONCURRENCY = 2;

/**
 * The failures of a request of a window of the AI's search by days asked once more (stage 10, part
 * 33: of the 31 requests of Crystal Bay of 26.11, 5 timed out after waiting 0,4–0,7 s for a slot —
 * the supplier's own delay, while the other 26 answered within the limit at 8 at a time): no answer
 * in time, the supplier unavailable. A refusal (`bad_request`, `auth`) would be the same again.
 */
const RETRIED_ERRORS: ReadonlySet<SupplierErrorKind> = new Set(['timeout', 'unavailable']);
```

#### Правка `apps/api/src/search/search.service.ts`

Было:

```ts
        failed: outcome.agency.filter((one) => one.error !== undefined).length,
      }));
```

Стало:

```ts
        failed: outcome.agency.filter((one) => one.error !== undefined).length,
      }));
    // The days of departure the calendar gave each supplier, and the windows asked again (stage 10,
    // part 33).
    const calendarLog = outcomes.flatMap((outcome) =>
      outcome.calendarDays === undefined
        ? []
        : [{ supplier: outcome.plan.supplier.code, days: outcome.calendarDays }],
    );
    const retried = outcomes.reduce(
      (sum, outcome) => sum + outcome.requests.filter((request) => request.retried === true).length,
      0,
    );
```

#### Правка `apps/api/src/search/search.service.ts`

Было:

```ts
        ...(agencyLog.length === 0 ? {} : { agency: agencyLog }),
      },
      'search done',
```

Стало:

```ts
        ...(agencyLog.length === 0 ? {} : { agency: agencyLog }),
        ...(calendarLog.length === 0 ? {} : { calendar: calendarLog }),
        ...(retried === 0 ? {} : { retried }),
      },
      'search done',
```

#### Правка `apps/api/src/search/search.service.ts`

Было:

```ts
   * (of an occasion — occasionWindows, of the AI's search split by days, splitWindows), each
   * supplier as #askSupplier asks it.
   */
```

Стало:

```ts
   * (of an occasion — occasionWindows, of the AI's search split by days, splitWindows), each
   * supplier as #askSupplier asks it. The AI's search by days (stage 10, part 33): each supplier
   * the days of departure of its night's calendar only (calendarDays, departureWindows) — those
   * windows when the calendar tells nothing; the dates once as a whole when it has none of them.
   */
```

#### Правка `apps/api/src/search/search.service.ts`

Было:

```ts
    const agencyDates = planned === undefined ? undefined : planned.held;
    const spare = {
      left: given === undefined ? share.spare : Math.max(0, limit - windows.length * plans.length),
    };
    const searched = plans.slice(0, share.suppliers);
    // Read while the windows are asked: the request of the agency's hotels waits for its windows.
    const agencyIds = asks.agencyAsked ? this.#agencyIds(query, searched) : undefined;
    return Promise.all(
      searched.map((one) =>
        this.#askSupplier(
          one,
          query,
          windows,
          spare,
          asks.deadline,
          asks.hotelIds.get(one),
          agencyIds?.then((ids) => ids.get(one.supplier.id)),
          agencyDates,
        ),
      ),
    );
  }
```

Стало:

```ts
    const agencyDates = planned === undefined ? undefined : planned.held;
    const searched = plans.slice(0, share.suppliers);
    // Read while the windows are asked: the request of the agency's hotels waits for its windows.
    const agencyIds = asks.agencyAsked ? this.#agencyIds(query, searched) : undefined;
    // The days of departure of each supplier's calendar (stage 10, part 33): the AI's search by days
    // asks those only; a supplier whose calendar tells nothing — the windows above, every day.
    const calendars = asks.byDays
      ? await this.#calendarsOf(searched)
      : new Map<string, DepartureCalendar>();
    const ranges = given ?? [query.checkIn];
    const now = new Date();
    const own = searched.map((plan) => {
      const days =
        asks.byDays && ranges.length > 0
          ? calendarDays(spanOf(ranges), calendars.get(plan.supplier.id), now)
          : undefined;
      if (days === undefined) return { windows, days };
      const found = departureWindows(ranges, days, windowDays, most);
      // The calendar knows the dates and has no departure in them: they are asked once as a whole
      // (the windows of an occasion as they are) — a tour put on sale since the night is not missed,
      // and «no offer» of the main supplier, which sends the search to the others, is its own.
      return { windows: found.length > 0 ? found : [...ranges], days };
    });
    const spare = {
      left: Math.max(0, limit - own.reduce((sum, one) => sum + one.windows.length, 0)),
    };
    return Promise.all(
      searched.map(async (one, at) => {
        const outcome = await this.#askSupplier(
          one,
          query,
          own[at]!.windows,
          spare,
          asks.deadline,
          asks.hotelIds.get(one),
          agencyIds?.then((ids) => ids.get(one.supplier.id)),
          agencyDates,
          asks.byDays,
        );
        const days = own[at]!.days;
        return days === undefined ? outcome : { ...outcome, calendarDays: days.length };
      }),
    );
  }
```

#### Правка `apps/api/src/search/search.service.ts`

Было:

```ts
   * (`agencyIds`, #askAgency).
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
  ): Promise<SupplierOutcome> {
    const asked = await Promise.all(
      agencyGroups(windows).map(async (group) => {
        const answers = await Promise.all(
          group.map((checkIn) =>
            this.#ask(plan, query, { checkIn, nights: query.nights }, spare, deadline, hotelIds),
          ),
        );
        const dates = { from: group[0]!.from, to: group.at(-1)!.to };
        const agency =
          agencyIds === undefined ||
          (agencyDates !== undefined &&
            (dates.to < agencyDates.from || dates.from > agencyDates.to))
            ? undefined
            : await this.#askAgency(
                plan,
                query,
                { checkIn: dates, nights: query.nights },
                answers,
                spare,
                deadline,
                agencyIds,
              );
        return { answers, agency };
```

Стало:

```ts
   * (`agencyIds`, #askAgency). The AI's search by days (`byDays`, stage 10, part 33): the days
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
        const agencyAsked =
          agencyIds === undefined ||
          (agencyDates !== undefined &&
            (dates.to < agencyDates.from || dates.from > agencyDates.to))
            ? Promise.resolve(undefined)
            : this.#askAgency(
                plan,
                query,
                { checkIn: dates, nights: query.nights },
                first,
                spare,
                deadline,
                agencyIds,
              );
        const [answers, asked] = await Promise.all([repeats, agencyAsked]);
        // A repeat that found a hotel the agency's request asked for as well: its offer stays.
        const priced = new Set(
          answers.flatMap((one) => one.offers.map((offer) => offer.hotelExternalId)),
        );
        const agency =
          asked === undefined
            ? undefined
            : { ...asked, offers: asked.offers.filter((o) => !priced.has(o.hotelExternalId)) };
        return { answers, agency };
```

#### Правка `apps/api/src/search/search.service.ts`

Было:

```ts
        'the agency hotels to ask were not read: the search goes without them',
      );
      return new Map();
    }
  }
```

Стало:

```ts
        'the agency hotels to ask were not read: the search goes without them',
      );
      return new Map();
    }
  }

  /**
   * The night's calendars of the directions of `plans` (stage 10, part 33:
   * SearchCatalog.departureCalendars), by the supplier's id. Unread — none: every day is asked.
   */
  async #calendarsOf(plans: readonly SupplierPlan[]): Promise<Map<string, DepartureCalendar>> {
    try {
      return await this.catalog.departureCalendars(plans);
    } catch (error) {
      this.logger.warn(
        { err: error },
        'the calendar of the departures was not read: every day is asked',
      );
      return new Map();
    }
  }
```

#### Правка `apps/api/src/search/search.service.ts`

Было:

```ts
    return { ...second, requests: 2, narrowed: true };
  }
```

Стало:

```ts
    return { ...second, requests: 2, narrowed: true };
  }

  /**
   * A window of the AI's search by days that timed out or found the supplier unavailable
   * (RETRIED_ERRORS), asked once more (stage 10, part 33), the range it was last asked (the narrower
   * one after a narrow_range), while the limit has room and the search has time; any other failure,
   * or the same twice, is the window's outcome.
   */
  async #again(
    plan: SupplierPlan,
    query: SearchQuery,
    got: RequestOutcome,
    range: RequestRange,
    spare: { left: number },
    deadline: AbortSignal,
    hotelIds?: readonly string[],
  ): Promise<RequestOutcome> {
    if (
      got.error === undefined ||
      !RETRIED_ERRORS.has(got.error) ||
      spare.left === 0 ||
      deadline.aborted
    ) {
      return got;
    }
    spare.left -= 1;
    const asked = got.narrowed ? (narrowRange(range) ?? range) : range;
    const again = await this.#request(plan, query, asked, deadline, hotelIds);
    return { ...again, requests: got.requests + 1, narrowed: got.narrowed, retried: true };
  }
```

- [ ] **Step 4: Тесты проходят, типы**

```bash
pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && echo types-ok
pnpm exec vitest run apps/api/test/search-calendar-days.int-spec.ts 2>&1 | grep -E "Tests |FAIL"
pnpm exec vitest run apps/api/test/search-days-suppliers.int-spec.ts 2>&1 | grep -E "Tests |FAIL"
pnpm exec vitest run apps/api/test/search.int-spec.ts 2>&1 | grep -E "Tests |FAIL"
pnpm exec vitest run apps/api/test/search-agency.int-spec.ts 2>&1 | grep -E "Tests |FAIL"
pnpm exec vitest run apps/api/test/search-scope.int-spec.ts 2>&1 | grep -E "Tests |FAIL"
pnpm exec vitest run apps/api/src/search 2>&1 | grep -E "Tests |FAIL"
```

Expected: `types-ok`; все проходят.

- [ ] **Step 5: Коммит**

```bash
git add apps/api/src/search/search-catalog.ts apps/api/src/search/search.service.ts apps/api/test/search-calendar-days.int-spec.ts
git commit -m "feat: the AI's search asks the days of departure of each supplier's calendar and a failed day once more

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 3: Строка «Во все варианты входит» — в шапке списка во всех видах и каналах

**Files:**
- Modify: `apps/api/src/ai/offer-list.ts`, `apps/api/src/ai/list-includes.ts` (описание), `apps/api/src/ai/offer-list-includes.spec.ts`, `apps/api/src/ai/offer-list-instagram.spec.ts`, `apps/api/src/ai/eval/eval-scenarios.ts` (комментарий)

- [ ] **Step 1: Тесты**

#### Правка `apps/api/src/ai/offer-list-includes.spec.ts`

Было:

```ts
  it('writes one line under the list when every variant includes the same, never the lines of a setting', () => {
    const text = offerListText({
      ...base,
      offers: [offer(), { ...offer(), id: 'other', index: 2 }],
      includes: { kompas: KOMPAS_WORDS, other: KOMPAS_WORDS },
    });

    expect(text.split('\n').slice(-2)).toEqual([
      '',
      '✅ Во все варианты входит: перелёт, групповой трансфер, страховка, экскурсия, проживание',
    ]);
```

Стало:

```ts
  it('writes one line in the head after the airline when every variant includes the same, never the lines of a setting', () => {
    const text = offerListText({
      ...base,
      offers: [offer(), { ...offer(), id: 'other', index: 2 }],
      includes: { kompas: KOMPAS_WORDS, other: KOMPAS_WORDS },
    });

    // Stage 10, part 33: in the head, after the airline and before the prices — not under the list.
    const lines = text.split('\n');
    expect(lines[lines.indexOf('✈️ Air Astana') + 1]).toBe(
      '✅ Во все варианты входит: перелёт, групповой трансфер, страховка, экскурсия, проживание',
    );
    expect(lines.indexOf(PRICE_LINE)).toBeGreaterThan(lines.indexOf('✈️ Air Astana') + 1);
    expect(lines.filter((line) => line.startsWith('✅'))).toHaveLength(1);
    expect(lines.at(-1)).not.toMatch(/^✅/u);
```

#### Правка `apps/api/src/ai/offer-list-includes.spec.ts`

Было:

```ts
    expect(variants.at(-1)).toBe('✅ Во все варианты входит: перелёт, проживание');
  });
```

Стало:

```ts
    expect(variants[variants.indexOf('✈️ Air Astana') + 1]).toBe(
      '✅ Во все варианты входит: перелёт, проживание',
    );
    expect(variants.at(-1)).not.toMatch(/^✅/u);

    // The dates of a hotel that all include the same (stage 10, part 33): in the head too.
    const same = offerListText({
      ...base,
      kind: 'hotel_dates',
      offers: [offer(), { ...offer(), id: 'late', index: 2, checkIn: '2027-01-14' }],
      includes: { kompas: ['перелёт', 'проживание'], late: ['перелёт', 'проживание'] },
    }).split('\n');
    expect(same[same.indexOf('✈️ Air Astana') + 1]).toBe(
      '✅ Во все варианты входит: перелёт, проживание',
    );
    expect(same.at(-1)).toBe('№2 14.01 - 6 ночей - 2 400 USD');
  });
```

#### Правка `apps/api/src/ai/offer-list-includes.spec.ts`

Было:

```ts
  it('writes the airline under the head and what all include before the line of the prices in Instagram', () => {
    const same = offerList({
      ...base,
      offers: [offer(), { ...offer(), id: 'other', index: 2 }],
      includes: { kompas: KOMPAS_WORDS, other: KOMPAS_WORDS },
      channel: 'instagram',
    })!;
    const blocks = same.text.split('\n\n');
    expect(blocks[0]).toBe('Пхукет из Алматы, 2 взрослых\n✈️ Air Astana');
    expect(blocks.slice(-2)).toEqual([
      `✅ Во все варианты входит: перелёт, групповой трансфер, страховка, экскурсия, проживание\n${PRICE_LINE}`,
      INSTAGRAM_LIST_QUESTION,
    ]);
```

Стало:

```ts
  it('writes the airline and what all include in the first block of Instagram, the prices in the last', () => {
    const same = offerList({
      ...base,
      offers: [offer(), { ...offer(), id: 'other', index: 2 }],
      includes: { kompas: KOMPAS_WORDS, other: KOMPAS_WORDS },
      channel: 'instagram',
    })!;
    const blocks = same.text.split('\n\n');
    expect(blocks[0]).toBe(
      'Пхукет из Алматы, 2 взрослых\n✈️ Air Astana\n✅ Во все варианты входит: перелёт, групповой трансфер, страховка, экскурсия, проживание',
    );
    expect(blocks.slice(-2)).toEqual([PRICE_LINE, INSTAGRAM_LIST_QUESTION]);
```

#### Правка `apps/api/src/ai/offer-list-includes.spec.ts`

Было:

```ts
    // No time of the flight of the scheduled one.
    expect(differ.text).toContain('📅 07.01, 6 ночей\n🍽 питание на базе завтрака, номер Deluxe\n');
  });
```

Стало:

```ts
    // No time of the flight of the scheduled one.
    expect(differ.text).toContain('📅 07.01, 6 ночей\n🍽 питание на базе завтрака, номер Deluxe\n');
  });

  it('writes what all include in the head of the variants of a hotel in Instagram too', () => {
    const list = offerList({
      ...base,
      kind: 'variants',
      offers: [offer(), { ...offer(), id: 'suite', index: 2, room: 'Suite' }],
      includes: { kompas: ['перелёт', 'проживание'], suite: ['перелёт', 'проживание'] },
      channel: 'instagram',
    })!;
    const head = list.parts![0]!.split('\n\n')[0]!.split('\n');

    expect(head[head.indexOf('✈️ Air Astana') + 1]).toBe(
      '✅ Во все варианты входит: перелёт, проживание',
    );
    expect(list.text.split('\n').at(-1)).not.toMatch(/^✅/u);
  });
```

#### Правка `apps/api/src/ai/offer-list-instagram.spec.ts`

Было:

```ts
        'Пхукет из Алматы, 2 взрослых\n✈️ Air Astana, эконом',
```

Стало:

```ts
        'Пхукет из Алматы, 2 взрослых\n✈️ Air Astana, эконом\n✅ Во все варианты входит: перелёт, групповой трансфер, страховка',
```

#### Правка `apps/api/src/ai/offer-list-instagram.spec.ts`

Было:

```ts
        `✅ Во все варианты входит: перелёт, групповой трансфер, страховка\n${PRICE_LINE}`,
```

Стало:

```ts
        PRICE_LINE,
```

#### Правка `apps/api/src/ai/eval/eval-scenarios.ts`

Было:

```ts
    // line under the list for all; «что входит?» by it.
```

Стало:

```ts
    // line in the head, after the airline, for all (stage 10, part 33); «что входит?» by it.
```

#### Правка `apps/api/src/ai/offer-list-includes.spec.ts`

Было:

```ts
  it('writes what all include in the head of the variants of a hotel in Instagram too', () => {
```

Стало:

```ts
  it('keeps the head with the first block when the head is long: no part of the head alone', () => {
    const big = offer({
      id: 'big',
      hotelName: 'Ж'.repeat(60),
      room: 'Д'.repeat(60),
      meal: 'Ф'.repeat(60),
    });
    const list = offerList({
      ...base,
      offers: [big, { ...offer(), id: 'other', index: 2 }],
      links: new Map([['big', `https://www.booking.com/hotel/th/${'a'.repeat(190)}.html`]]),
      ratings: new Map([['big', { score: 8.1, reviews: 1200 }]]),
      includes: { big: KOMPAS_WORDS, other: KOMPAS_WORDS },
      channel: 'instagram',
    })!;

    expect(Buffer.byteLength(list.text.split('\n\n')[1]!, 'utf8')).toBeGreaterThan(650);
    expect(list.parts![0]).toMatch(/^Пхукет из Алматы[\s\S]*✅ Во все варианты входит[\s\S]*№1 /u);
    for (const part of list.parts!) {
      expect(Buffer.byteLength(part, 'utf8')).toBeLessThanOrEqual(950);
    }

    // The head and the first block together over a part: the head goes first alone, no part over it.
    const huge = offerList({
      ...base,
      offers: [big, { ...offer(), id: 'other', index: 2 }],
      links: new Map([['big', `https://www.booking.com/hotel/th/${'a'.repeat(400)}.html`]]),
      ratings: new Map([['big', { score: 8.1, reviews: 1200 }]]),
      includes: { big: KOMPAS_WORDS, other: KOMPAS_WORDS },
      channel: 'instagram',
    })!;
    expect(huge.parts![0]).not.toContain('№1 ');
    for (const part of huge.parts!) {
      expect(Buffer.byteLength(part, 'utf8')).toBeLessThanOrEqual(950);
    }
  });

  it('writes what all include in the head of the variants of a hotel in Instagram too', () => {
```

- [ ] **Step 2: Тесты падают**

```bash
pnpm exec vitest run apps/api/src/ai/offer-list-includes.spec.ts apps/api/src/ai/offer-list-instagram.spec.ts 2>&1 | grep -E "Tests |FAIL" | head -8
```

Expected: падают пять проверок строки состава (четыре в `offer-list-includes`, одна в `offer-list-instagram`).

- [ ] **Step 3: Код**

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
   * supplier's package read before the list): the same for all — a line under the list; else a line
   * under each offer it is known of; none — no line.
```

Стало:

```ts
   * supplier's package read before the list): the same for all — a line of the head, after the
   * airline (stage 10, part 33); else a line under each offer it is known of; none — no line.
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
  // The airline (and the class) of every offer (stage 10, part 32a): what is included is the
  // supplier's package of each offer, under the list or under its offers — never a setting's text.
  lines.push(
    ...(flight === '' ? [] : [`✈️ ${flight}`]),
    oneMeal ? `🍽️ ${mealWords(first.meal, texts.meals)}` : MEALS_DIFFER,
  );
```

Стало:

```ts
  // What every offer includes, the same (stage 10, part 32a): one line of the head, after the
  // airline (stage 10, part 33 — it was under the list); else a line under each offer.
  const allInclude = commonIncludes(
    offers.map((offer) => offer.id),
    input.includes,
  );
  // The airline (and the class) of every offer (stage 10, part 32a): what is included is the
  // supplier's package of each offer, in the head or under its offers — never a setting's text.
  lines.push(
    ...(flight === '' ? [] : [`✈️ ${flight}`]),
    ...(allInclude === undefined ? [] : [allIncludeLine(allInclude)]),
    oneMeal ? `🍽️ ${mealWords(first.meal, texts.meals)}` : MEALS_DIFFER,
  );
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
  if (allOnRequest) lines.push(ON_REQUEST_ALL_LINE);
  // What every offer includes, the same (stage 10, part 32a): one line under the list.
  const allInclude = commonIncludes(
    offers.map((offer) => offer.id),
    input.includes,
  );

  for (const [at, offer] of offers.entries()) {
```

Стало:

```ts
  if (allOnRequest) lines.push(ON_REQUEST_ALL_LINE);

  for (const [at, offer] of offers.entries()) {
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
      if (link !== null) lines.push(link);
    }
  }
  if (allInclude !== undefined) lines.push('', allIncludeLine(allInclude));
  return lines.join('\n');
}
```

Стало:

```ts
      if (link !== null) lines.push(link);
    }
  }
  return lines.join('\n');
}
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
  // The airline of every date (stage 10, part 32a); what is included — by the supplier's package.
  lines.push(
    ...(flight === '' ? [] : [`✈️ ${flight}`]),
    oneMeal ? `🍽️ ${mealWords(first.meal, texts.meals)}` : MEALS_DIFFER,
  );
  if (oneRoom) lines.push(`🛏️ ${rooms[0]!}`);
  const allInclude = commonIncludes(
    offers.map((offer) => offer.id),
    input.includes,
  );
  lines.push(`👫 ${partyWords(first.adults, first.childrenAges)}`, texts.priceLine, '');
```

Стало:

```ts
  // What every date includes, the same: in the head after the airline (stage 10, part 33).
  const allInclude = commonIncludes(
    offers.map((offer) => offer.id),
    input.includes,
  );
  // The airline of every date (stage 10, part 32a); what is included — by the supplier's package.
  lines.push(
    ...(flight === '' ? [] : [`✈️ ${flight}`]),
    ...(allInclude === undefined ? [] : [allIncludeLine(allInclude)]),
    oneMeal ? `🍽️ ${mealWords(first.meal, texts.meals)}` : MEALS_DIFFER,
  );
  if (oneRoom) lines.push(`🛏️ ${rooms[0]!}`);
  lines.push(`👫 ${partyWords(first.adults, first.childrenAges)}`, texts.priceLine, '');
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
    if (included !== undefined) lines.push(includesLine(included));
  }
  if (allInclude !== undefined) lines.push('', allIncludeLine(allInclude));
  return lines.join('\n');
```

Стало:

```ts
    if (included !== undefined) lines.push(includesLine(included));
  }
  return lines.join('\n');
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
 * characters went in six parts, and the channel's limit stopped it at the third): the head — where
 * to, from where, the party, the airline of all; each hotel a block, a fact a line with its mark
```

Стало:

```ts
 * characters went in six parts, and the channel's limit stopped it at the third): the head — where
 * to, from where, the party, the airline of all and what all include (stage 10, part 33); each
 * hotel a block, a fact a line with its mark
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
 * choice, what it includes, on request, «💰 price», «⭐ rating», «🔗 link»); the last block — what
 * all include, the line of the prices, and the question alone (INSTAGRAM_LIST_QUESTION). The parts
```

Стало:

```ts
 * choice, what it includes, on request, «💰 price», «⭐ rating», «🔗 link»); the last block — the
 * line of the prices and the question alone (INSTAGRAM_LIST_QUESTION). The parts
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
  // The airline of every hotel under the head (stage 10, part 32a; the blocks of part 32b to come).
  const head = flight === '' ? top : `${top}\n✈️ ${flight}`;
  // Every hotel of the list on request (stage 10, part 17): one line after the prices.
  const allOnRequest = allHotelsOnRequest(input, offers);
  // What every hotel includes, the same (stage 10, part 32a): in the tail, before the prices.
  const allInclude = commonIncludes(
    offers.map((offer) => offer.id),
    input.includes,
  );
  // The last block (stage 10, part 32b): what all include, the prices, all on request — and the
  // question alone after a blank line.
  const tail = [
    [
      ...(allInclude === undefined ? [] : [allIncludeLine(allInclude)]),
      texts.priceLine,
      ...(allOnRequest ? [ON_REQUEST_ALL_LINE] : []),
    ].join('\n'),
    INSTAGRAM_LIST_QUESTION,
  ].join('\n\n');
```

Стало:

```ts
  // What every hotel includes, the same (stage 10, part 32a): in the first block, after the
  // airline (stage 10, part 33 — it was in the last one).
  const allInclude = commonIncludes(
    offers.map((offer) => offer.id),
    input.includes,
  );
  // The airline of every hotel under the head (stage 10, part 32a), then what all include.
  const head = [
    top,
    ...(flight === '' ? [] : [`✈️ ${flight}`]),
    ...(allInclude === undefined ? [] : [allIncludeLine(allInclude)]),
  ].join('\n');
  // Every hotel of the list on request (stage 10, part 17): one line after the prices.
  const allOnRequest = allHotelsOnRequest(input, offers);
  // The last block (stage 10, part 32b): the prices, all on request — and the question alone after
  // a blank line.
  const tail = [
    [texts.priceLine, ...(allOnRequest ? [ON_REQUEST_ALL_LINE] : [])].join('\n'),
    INSTAGRAM_LIST_QUESTION,
  ].join('\n\n');
```

#### Правка `apps/api/src/ai/list-includes.ts`

Было:

```ts
/** «✅ Во все варианты входит: …»: the line under a list whose variants all include the same. */
```

Стало:

```ts
/**
 * «✅ Во все варианты входит: …»: the line of the head of a list whose variants all include the
 * same, after its airline (stage 10, part 33; it was under the list).
 */
```

- [ ] **Step 4: Тесты проходят, типы**

```bash
pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && echo types-ok
pnpm exec vitest run apps/api/src/ai/offer-list-includes.spec.ts apps/api/src/ai/offer-list-instagram.spec.ts apps/api/src/ai/offer-list.spec.ts apps/api/src/ai/list-facts.spec.ts apps/api/src/ai/short-dash.spec.ts apps/api/src/ai/ai-list-flights.spec.ts apps/api/src/ai/ai-replies-instagram.spec.ts 2>&1 | grep -E "Tests |FAIL"
```

Expected: `types-ok`; проходят.

- [ ] **Step 5: Коммит**

```bash
git add apps/api/src/ai/offer-list.ts apps/api/src/ai/list-includes.ts apps/api/src/ai/offer-list-includes.spec.ts apps/api/src/ai/offer-list-instagram.spec.ts
git commit -m "feat: what every variant includes goes in the head of the list, after the airline

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 4: Карта этапа, итоговые проверки

**Files:**
- Modify: `docs/superpowers/plans/2026-11-17-stage-10/README.md` (строка части 33 в «Частях», две строки в «Переносах»), этот план (настоящие выводы)

- [ ] **Step 1: Итоговые проверки части**

```bash
pnpm typecheck 2>&1 | grep -E "Done|error"
git diff --name-only main -- '*.ts' | xargs pnpm exec eslint && echo eslint-ok
(git diff --name-only main -- '*.ts' '*.md'; git ls-files --others --exclude-standard -- '*.ts' '*.md') | sort -u | xargs pnpm exec prettier --check
(cd apps/api && pnpm exec drizzle-kit check 2>&1 | tail -2)
pnpm exec vitest run apps/api/src/search apps/api/src/ai 2>&1 | grep -E "Test Files |Tests |FAIL"
for f in search-calendar-days search-days-suppliers search search-agency search-scope search-budget ai-tools ai-turn test-chat-api test-chat-runner; do echo "== $f"; pnpm exec vitest run apps/api/test/$f.int-spec.ts 2>&1 | grep -E "Tests |FAIL"; done
pnpm build 2>&1 | tail -3
node $T/check-files.mjs $P . 2>&1 | tail -3
```

Expected: typecheck — Done; `eslint-ok`; prettier — чисто; `drizzle-kit check` — «Everything's fine»; тесты проходят; `pnpm build` — Done; `check-files.mjs` — 0 расхождений.

- [ ] **Step 2: Карта этапа и коммит**

Строка части 33 — после строки 32c в «Частях»; две строки — в конце «Переносов» (тексты — в разделе «Строки карты этапа» ниже).

```bash
git add -A docs
git commit -m "docs: stage 10 part 33 - the days of departure of the calendar, a failed day asked again, what all include in the head

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

## Строки карты этапа

Часть 33 (в «Части»):

| 33 | `33-search-calendar-days-includes-on-top.md` | Задание координатора 2026-11-26 по поиску «Вьетнам из Бишкека, январь» (Crystal Bay: 18 из 31 запроса — на дни без вылетов, 5 дней из 13 потеряны по таймауту). Поиск AI по дням спрашивает у каждого поставщика только дни вылета его ночного календаря (`destination_calendar`: `dates` ∪ `block_dates`, `SearchCatalog.departureCalendars`, `calendarDays`, `departureWindows`); календаря нет, он старше 3 суток (`CALENDAR_FRESH_DAYS`), пуст или кончается до окна — все дни; окно за горизонтом — дни календаря и все дни после его последней даты; календарь знает окно, а вылетов в нём нет — окно одним широким запросом (поставщик отвечает сам, от этого зависит, спросят ли другого). Отели турфирмы — по неделям с днями вылета (`agencyGroups(…, gaps)`). Окно с `timeout`/`unavailable` повторяется один раз, пока есть запас и срок (`RETRIED_ERRORS`); упал и повтор — поиск частичный. Одновременность — 8, как была. Журнал `search done` — `calendar`, `retried`. Вьетнам из Бишкека, январь — 13 + 5 запросов (было 31 + 5), Таиланд из Алматы — 31 + 5, как было. «✅ Во все варианты входит: …» — в шапке после «✈️» во всех видах списка и каналах (Instagram — первый блок; последний — цены и вопрос). Без миграции; поиск менеджера и ночная синхронизация не менялись | `stage-10-part-33` |

«Переносы»:

| Часть 33 | Одновременность к поставщику одна на всех (`search.supplierConcurrency` 8): если у Crystal Bay при 13 запросах останутся таймауты и после повтора (`search done`: `retried`, `partial`), нужна своя одновременность у поставщика (Kompas при 8 — 31 день за 9,9 с) | Координатор по журналам `search done` |
| Часть 33 | Даты отеля (`find_hotel_tours`) и окна ближайших дат (`emptyLook`, `nearDates`) календарь не читают | Если в журналах будут пустые запросы дат отеля |

## Что сделать координатору на сервере

1. Миграций нет. Тестовый чат или бот: «Вьетнам из Бишкека, январь, 6–8 ночей, 2 взрослых». В журнале `search done` — `calendar: [{ supplier: 'crystalbay', days: 13 }]`, у Crystal Bay `requests` около 18, `partial: false` (или `retried` и всё же `partial` — тогда см. «Переносы»), время меньше прежних 15,6 с. В `searches`/`offers` — даты 02, 05, 07, …, 30.
2. «Таиланд из Алматы, январь»: `calendar: [{ supplier: 'kompas', days: 31 }]`, 36 запросов, как было.
3. Список (WhatsApp и Instagram) с одинаковым составом у всех вариантов: «✅ Во все варианты входит: …» — сразу под «✈️ …», в Instagram — в первом сообщении; последнее сообщение Instagram — строка о ценах и «Какой вариант рассказать подробнее?».
4. Живой `ai-eval` `ru-133-list-includes` (строка состава ищется в любом месте списка — должна пройти без изменений).

## Не проверено

- Живьём (поставщики, модель) ничего не запускалось: время поиска по дням календаря и поведение Crystal Bay при 13 запросах по 8 — оценка по журналу 26.11.
- Не появляются ли у поставщика туры на дни, которых нет в ночном календаре, в течение дня (тогда эти дни не спрашиваются до следующей ночи, кроме окна без вылетов вовсе — оно спрашивается целиком).
- Вид списка с новой шапкой на телефоне.

## Настоящие выводы

Применено один раз к `stage-10-part-33` от `main` `501e5e50`, 2026-11-26. Коммиты: `e2c943d8` (задача 1), `1f6609f8` (2), `dbc6ffb3` (3), затем документы.

**Задача 1.** Тесты падают: `search-calendar.spec` — нет модуля `./search-calendar.js`. При применении: ожидание «календарь младше 3 суток» было неверным — у календаря, кончающегося 30.01, 31.01 идёт как день за горизонтом; в проверку добавлена дата 23.03 (план и код). После: `types-ok`; `search-calendar` + `search-plan` 52/52; eslint, prettier — чисто.

**Задача 2.** Тесты падают: `search-calendar-days.int-spec` 5 из 6 (проходит «every day without a calendar…», как и ожидалось). При применении: в первом тесте последняя дата календаря была 30-м днём окна, и 31-й шёл как день за горизонтом — в календарь добавлен день после окна (план и код); `search-agency.int-spec` «asks nothing more… or the window failed» ждал один запрос окна — теперь окно с 503 повторяется: ожидание `[undefined, undefined]`, правка добавлена в шаг 1. После: `types-ok`; `search-calendar-days` 6/6, `search-days-suppliers` 9/9, `search` 44/44, `search-agency` 14/14, `search-scope` 21/21, `search-budget` 4/4, `ai-tools.int-spec` 19/19, `ai-turn.int-spec` 12/12, `apps/api/src/search` 312/312; eslint, prettier — чисто.

**Задача 3.** Тесты падают: `offer-list-includes` 4, `offer-list-instagram` 1. После: `types-ok`; `offer-list-includes`, `offer-list-instagram`, `offer-list`, `list-facts`, `short-dash`, `ai-list-flights`, `ai-replies-instagram` — 96/96; eslint, prettier — чисто.

**Задача 4.** `pnpm typecheck` — Done (contracts, admin, api); eslint по изменённым `.ts` — чисто; prettier — чисто; `drizzle-kit check` — «Everything's fine»; `apps/api/src/search` + `apps/api/src/ai` — 90 файлов, 994/994; `apps/api/src/channels` — 33 файла, 324/324; с базой: `search-calendar-days` 6/6, `search-days-suppliers` 9/9, `search` 44/44, `search-agency` 14/14, `search-scope` 21/21, `search-budget` 4/4, `test-chat-api` 5/5, `test-chat-runner` 12/12, `test-chat-tables` 4/4, `hotel-photos` 4/4, `instagram-pipeline` 1/1, `destination-calendar` 3/3; `pnpm build` — Done (admin, api; `check-no-eval: 46 chunks`); `check-files.mjs` — 3 файла, 0 расхождений; все 33 правки «Стало» — в коде ветки. Полный `pnpm check` не запускался (задание координатора).
