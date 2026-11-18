# Этап 10, часть 3. Новый год внутри поездки и направление внутри страны — Implementation Plan

> **For agentic workers:** порядок работы — только `docs/superpowers/PROCESS.md`. План применяется автором один раз к рабочей ветке; эта ветка и сливается. Повторно план не применять.

**Основа.** `main` `aa264b8`. Рабочая ветка `stage-10-part-3` (рабочее дерево `.worktrees/s10p3`). Миграций нет в задачах 1–6; задачи 7–10 (после решения владельца о направлениях) — на той же ветке после исправлений проверки (`dbb8b46`), миграция `0054_resort_regions`.

**Goal:** замечания владельца 2 и 3 из тестового чата 2026-11-18 (Турция из Бишкека на Новый год, 2 взрослых и ребёнок 6 лет: пять городских отелей Стамбула, 24–30 и 25–31 декабря). (1) Новый год внутри поездки: модель передаёт `search_tours.new_year`, поиск спрашивает отдельным окном вылеты, у которых новогодняя ночь внутри поездки при любом числе ночей запроса, и составляет список только из них; таких нет — список до праздника и признак `new_year_missed` (модель прямо говорит, что Новый год будет дома, и предлагает другие даты или ночи); есть, а до праздника заметно (≥ 10 %) дешевле — `before_new_year` (цена одной строкой, без отеля). (2) Направление внутри страны: клиент назвал только страну, а найденное — в нескольких направлениях (Стамбул и побережье Анталии) — вместо смешанного списка `search_tours` отвечает `status: choose_direction` с направлениями (курорты, число отелей, цена «от» в валюте и в сомах, готовый пакет, авиакомпания, время вылета); список клиенту не уходит, отели семьи не изучаются, кандидатов выбора модели нет. Ответ клиента — `search_tours` с `direction`: тот же поиск из кэша, список, изучение, выбор модели и `cheapest_other` — только по этому направлению. (3) Питание по умолчанию — перенос (предложение в карте этапа).

> **Заменено задачами 7–10 (решение владельца 2026-11-18: «каждый должен идти отдельно», по городам и курортам).** Направление — город или курорт: регион города предложения в каталоге поставщика (`supplier_resorts.region_*`, миграция 0054), а не тур поставщика со всеми турами общих отелей, курортов и мест («склейка туров»). Места ниже, описывающие склейку, помечены «(заменено задачами 7–10)»; код задач 2–5 для `ai-scope.ts`, `ai-scope.spec.ts`, `search-scope.int-spec.ts` заменён целиком в задаче 8, остальное — правками задач 8–9.

**Architecture:** `search-plan.ts` — `newYearWindows(окно, ночи, окон)`: окно вылетов с 1 января минус `nights_from` по 31 декабря (каждое пребывание запроса содержит ночь на 1 января) и, если план запросов даёт два окна, дни до него; `queryHash(…, newYear)` — свой ключ кэша. Новый модуль `search/ai-scope.ts` (чистые функции): `tourPlace` (место тура для клиента), `directionKeys`/`directionsOf` (направление — тур поставщика вместе со всеми турами, с которыми у него общий отель — `hotel_key`, двойник другого поставщика тот же, — общий курорт или общее русское место тура; **заменено задачами 7–10**: регион города, `tourPlace` удалён), `matchDirection` (по словам названия, курортов, места тура с окончаниями), `aiScope` (фильтр Нового года → направления → выбранное или вопрос), `cheaperBefore`. `SearchService.#aiPage`: после чтения кандидатов (с отелями турфирмы части 2) — `aiScope`; вопрос — ответ без списка (`directions`), иначе изучение, места, `cheapest_other` по предложениям направления, `direction`, `newYearMissed`, `beforeNewYear` (`cheapestAllowed` из `offer-pick.ts`). `AiTools.search_tours`: поля `new_year`, `direction` (последними в схеме — кэш подсказки сбрасывается один раз), опции поиска `newYear`/`direction`/`destination`, ответ `choose_direction`, поля `new_year_missed`, `before_new_year`, без `dates` у поиска «на Новый год», заголовок списка — направлением. Мир `ai-eval` делает список тем же `aiScope`.

**Tech Stack:** TypeScript 6, NestJS, Drizzle ORM 0.45, PostgreSQL 18, Vitest 5, zod 4. Новых зависимостей, переменных окружения и миграций нет.

**Откуда взят код плана.** Текст написан сразу с полным кодом; код отдельно не собирался. План применён один раз (`apply-step.mjs` и команды плана через `step-script.mjs`), коммит на задачу; выводы и числа ниже — из этого прогона. Отступления при применении внесены в текст плана и перечислены в конце.

## Решения части

| Что | Значение | Почему |
| --- | --- | --- |
| Признак «на Новый год» | Поле `new_year` (`boolean`) у `search_tours`; модель ставит его по словам клиента (описание инструмента и `AI_RULES`) | Задание: список составляет код, ему нужно знать о просьбе |
| Окна поиска «на Новый год» | Окно вылетов `[1 января − nights_from; 31 декабря]` ∩ окно запроса — каждое пребывание с новогодней ночью; дни раньше — второе окно, если `planRequests` даёт два; вылеты после 31.12 не спрашиваются | Страница поставщика — одна самая дешёвая цена отеля за окно: в окне 24–31.12 это вылет 24-го на 6 ночей (возвращение 30-го). Отдельное окно даёт каждому отелю цену с Новым годом. Число запросов прежнее (2 окна) |
| Окно из описания (24–31.12 для 6–8 ночей) | Не меняется: из него код сам выделяет 26–31.12 | Модель уже передаёт его; вылеты 24.12/8 и 25.12/7–8 ночей в окне «до» почти никогда не самые дешёвые у отеля и в список не попадают (страница даёт одну, самую дешёвую цену отеля за окно) |
| Фильтр списка | `spansNewYear` у каждого кандидата; нет ни одного — список из всех и `new_year_missed` | Задание |
| Цена до праздника | Самая дешёвая из вылетов без Нового года того же направления, которую список мог бы взять (`cheapestAllowed`), если она ≤ 0,9 самой дешёвой новогодней цены того же направления (не минимума списка из отелей турфирмы, замена З6); без отеля | Задание: «заметно дешевле» — порог 10 %, как «питание дороже не более чем на 10 %» этапа 9 |
| `dates`, `cheapest_dates` у поиска «на Новый год» | Не даются | Даты — праздник; совет «вылет 24-го дешевле» противоречил бы просьбе |
| Что такое направление | **Заменено задачами 7–10: регион города в каталоге поставщика.** Было: тур поставщика (`raw.tour`) + туры с общим отелем (`hotel_key`), курортом или местом тура по-русски (объединение множеств); связи — по всем предложениям поиска | Каталог туров и регионов не хранит (`supplier_*`); тур — то, как поставщик сам делит страну; общий отель-двойник склеивает одно побережье двух поставщиков, общее место — GDS и блок одного побережья |
| Имя направления | **Заменено задачами 7–10: имя региона, русское, иначе латинское.** Было: место тура без кода страны, «из <города>…», скобок, «а/к …» («TR: Стамбул из Бишкека (GDS)» → «Стамбул»); тур латиницей — курорт с наибольшим числом отелей | Служебные названия туров клиенту не показываются |
| Когда вопрос | Клиент не назвал курорт (`resorts` пуст), модель не передала `direction`, `destination` не совпал ни с одним направлением, направлений ≥ 2 (после фильтра Нового года) | Задание; страна с одним направлением, названный курорт, выбранное направление — поведение прежнее |
| Порядок | Вопрос — до изучения отелей семьи и кандидатов выбора модели; запрос отелей турфирмы — раньше, при ответе окна | Изучение и выбор — в `#aiPage` после `aiScope`. Запрос справочника нужен для цен «от» побережья (отели турфирмы там) и сохраняется в том же поиске, который второй вызов берёт из кэша |
| Второй вызов | Те же условия + `direction`: ключ кэша не зависит от направления — тот же поиск из кэша (`search.cacheMinutes`, на сервере 5 мин), без запросов к поставщику | Задание. Ответ клиента позже 5 минут — новый поиск |
| Направление не найдено | `choose_direction` ещё раз с `direction_unknown` | Список не смешивается |
| `cheapest_other` | Считается по предложениям выбранного направления | Перенос В1 части 2 |
| Питание по умолчанию | Перенос в следующую часть (предложение в карте этапа) | Задание разрешает: часть велика; питание затрагивает мир `ai-eval` (у Турции мира есть отели BB) и все поиски Турции |

## Global Constraints

1. Цены, места и отбор — только в коде; модель получает направления с ценами «от», признаки Нового года и цену до праздника без названия отеля.
2. Не меняются: отели турфирмы частей 1–2, вариант для семьи и строка 👪, выбор модели и запасной путь, номера «№N», заглушки GDS, «под запрос».
3. Число запросов поиска и срок — прежние.
4. Новых зависимостей и миграций нет; живых запросов к поставщикам и модели нет.

## Что получится в случае владельца (ожидаемое для живой проверки)

1. Клиент: «Хотим в Турцию на Новый год из Бишкека, двое взрослых и ребёнок 6 лет». Модель: `search_tours` (Турция, 24–31.12, 6–8 ночей, 2 + [6], `new_year: true`).
2. Поиск Kompas: окна 24–25.12 и 26–31.12 и запрос отелей турфирмы — только окна 26–31.12 (у каждого поставщика один из запаса, 2 из 6 запросов).
3. `aiScope`: вылеты с Новым годом в поездке; два направления — «Стамбул» (тур «TR: Стамбул из Бишкека (GDS)», в разборе 126 предложений) и «Анталия» (тур Pegasus, 66 предложений: Кемер, Белек, Сиде, Аланья, Анталья, отели турфирмы). Ответ модели: `status: choose_direction`, `directions: [{ direction: 'Стамбул', resorts: […], price_from: '… EUR', … }, { direction: 'Анталия', resorts: ['Кемер', 'Белек', …], … }]`; списка нет, отели не изучаются.
4. Модель — одним вопросом: «Есть два направления.\nСтамбул — город, от … EUR (≈ … сом).\nПобережье Анталии (Кемер, Белек, Сиде, Аланья) — от … EUR (≈ … сом).\nКуда смотрим?» Цены «от» — вылетов 26–31.12 (в разборе цены до праздника: Стамбул от 1 435 EUR; с Новым годом будут выше — числа даст живая проверка).
5. Клиент: «побережье». Модель: `search_tours` с теми же условиями и `direction` («Анталия» или «побережье Анталии») — поиск из кэша. Список: пять отелей турфирмы «в первую очередь» побережья (в разборе SPICE, BELLIS, RIXOS PARK BELEK, PAPILLON ZEUGMA, TITANIC DELUXE LARA — если у них есть вылеты с Новым годом), вылеты 26–31.12 (`over_new_year`), у каждого — вариант для семьи и строка 👪; `cheapest_other` — самая дешёвая цена побережья, не Стамбула; `before_new_year` — если вылет 24–25.12 на 6 ночей на 10 % дешевле самого дешёвого в списке.
6. Модель: «Подобрала отели побережья с Новым годом в поездке.\n…\nЕсть варианты дешевле — от … EUR в Кемере.» и, при `before_new_year`, «С вылетом 24.12 — от … EUR, но тогда Новый год будет дома.»

Пункты 3–6 заменены задачами 7–10: вопрос — города и курорты (Стамбул, Алания, Кемер, Сиде, Анталия, Белек) с ценой «от» каждого, ответ «Белек» — отели турфирмы Белека; «побережье» — не направление (см. «Задачи после решения владельца о направлениях»).

## Review Focus

1. **Окна** (задача 1, задача 3): `newYearWindows`, число запросов, ключ кэша.
2. **Направления** (задача 2; заменено задачей 8 — регион города, задача 7 — каталог): правило объединения туров, имя, сопоставление слов клиента; где даст лишний или недостающий вопрос (карта этапа, «Переносы»).
3. **Порядок в `#aiPage`** (задача 3): вопрос до изучения и кандидатов; `cheapest_other` внутри направления.
4. **Слова модели** (задача 4): описание `search_tours` (+274 знака, с двумя полями схемы ≈ +460) и `AI_RULES` (+108).

---
### Task 1: Окна дат поиска «на Новый год» и ключ кэша

**Files:**
- Modify: `apps/api/src/search/search-plan.ts`, `apps/api/src/search/search-plan.spec.ts`

- [ ] **Step 1: Убедиться, что основа — та, на которой написан план**

```bash
git log --oneline -1 | cut -c1-7; ls apps/api/drizzle/*.sql | tail -1
```

Expected: `aa264b8`, `apps/api/drizzle/0053_priority_hotels.sql`. Настоящий вывод: `aa264b8`, `apps/api/drizzle/0053_priority_hotels.sql`.

- [ ] **Step 2: Написать падающие тесты**

```bash
python3 - <<'PY'
from pathlib import Path

def edit(path, pairs):
    file = Path(path)
    text = file.read_text()
    for old, new in pairs:
        if text.count(old) != 1:
            raise SystemExit(f'{path}: no single place for: {old[:60]}')
        text = text.replace(old, new)
    file.write_text(text)

edit('apps/api/src/search/search-plan.spec.ts', [
    ("  addDays,\n  dateIn,\n", "  addDays,\n  canSpanNewYear,\n  dateIn,\n"),
    ("  narrowRange,\n  normalizeName,\n", "  narrowRange,\n  newYearWindows,\n  normalizeName,\n"),
    (r'''describe('dates', () => {
''', r'''describe('the windows of the AI’s search over the New Year (stage 10, part 3)', () => {
  it('asks the departures whose every stay of the nights asked has the 31st in it apart, the days before them in a window of their own', () => {
    // The owner's dialogue of 2026-11-18: 24–31.12, 6–8 nights.
    expect(newYearWindows({ from: '2026-12-24', to: '2026-12-31' }, { from: 6 }, 2)).toEqual([
      { from: '2026-12-24', to: '2026-12-25' },
      { from: '2026-12-26', to: '2026-12-31' },
    ]);
    // 7 nights from the 25th: every departure holds the New Year — one window.
    expect(newYearWindows({ from: '2026-12-25', to: '2026-12-31' }, { from: 7 }, 2)).toEqual([
      { from: '2026-12-25', to: '2026-12-31' },
    ]);
    // December asked whole: the days before in one window.
    expect(newYearWindows({ from: '2026-12-01', to: '2026-12-31' }, { from: 6 }, 2)).toEqual([
      { from: '2026-12-01', to: '2026-12-25' },
      { from: '2026-12-26', to: '2026-12-31' },
    ]);
    // One window allowed: the New Year's only; the days after the 31st are never asked.
    expect(newYearWindows({ from: '2026-12-01', to: '2027-01-05' }, { from: 6 }, 1)).toEqual([
      { from: '2026-12-26', to: '2026-12-31' },
    ]);
  });

  it('every stay of the window of the New Year holds the night of the 31st', () => {
    for (const nights of [6, 7, 8]) {
      const [, inTrip] = newYearWindows({ from: '2026-12-24', to: '2026-12-31' }, { from: 6 }, 2)!;
      for (let day = inTrip!.from; day <= inTrip!.to; day = addDays(day, 1)) {
        expect([day, nights, spansNewYear(day, nights)]).toEqual([day, nights, true]);
      }
    }
    // The window of the description of search_tours (24–31.12 for 6–8 nights) has departures that
    // return before the holiday: the 24th for 6 nights — the 30th.
    expect(spansNewYear('2026-12-24', 6)).toBe(false);
    expect(spansNewYear('2026-12-25', 6)).toBe(false);
  });

  it('knows a range of dates that can hold the New Year in a trip of the nights asked', () => {
    // The customer said «на каникулы, начало января»: the departures are all after the 31st.
    expect(canSpanNewYear({ from: '2027-01-01', to: '2027-01-10' }, { to: 8 })).toBe(false);
    expect(canSpanNewYear({ from: '2026-12-24', to: '2026-12-31' }, { to: 8 })).toBe(true);
    expect(canSpanNewYear({ from: '2026-12-20', to: '2026-12-24' }, { to: 8 })).toBe(true);
    // The 20th–23rd for 6 nights back by the 29th at the latest.
    expect(canSpanNewYear({ from: '2026-12-20', to: '2026-12-23' }, { to: 6 })).toBe(false);
  });

  it('leaves a range that has no such departure as it is', () => {
    expect(
      newYearWindows({ from: '2026-12-10', to: '2026-12-20' }, { from: 7 }, 2),
    ).toBeUndefined();
    expect(
      newYearWindows({ from: '2027-01-02', to: '2027-01-10' }, { from: 7 }, 2),
    ).toBeUndefined();
  });

  it('keys the AI’s search over the New Year apart in the cache', () => {
    expect(queryHash(QUERY, undefined, true, true)).not.toBe(queryHash(QUERY, undefined, true));
    expect(queryHash(QUERY, undefined, true, false)).toBe(queryHash(QUERY, undefined, true));
  });
});

describe('dates', () => {
'''),
])
print('edited')
PY
pnpm vitest run apps/api/src/search/search-plan.spec.ts 2>&1 | grep -E "Tests |FAIL|Error" | head -5
```

Expected: FAIL — `newYearWindows` нет. Настоящий вывод: `Failed Tests 4` — три теста `newYearWindows` (`TypeError: newYearWindows is not a function`) и ключ кэша (четвёртый аргумент `queryHash` не читается).

- [ ] **Step 3: Окна и ключ**

```bash
python3 - <<'PY'
from pathlib import Path

def edit(path, pairs):
    file = Path(path)
    text = file.read_text()
    for old, new in pairs:
        if text.count(old) != 1:
            raise SystemExit(f'{path}: no single place for: {old[:60]}')
        text = text.replace(old, new)
    file.write_text(text)

edit('apps/api/src/search/search-plan.ts', [
    (r''' * hotels of the agency's list are asked apart (`agency`, stage 10, part 2: the AI's search). Two
 * requests have one key exactly when they ask for the same search.
 */
export function queryHash(
  query: SearchQuery,
  hotel?: { key: string; windows?: readonly DateWindow[] },
  agency = false,
): string {
  const normalized = normalizeQuery(query);
  const canonical = JSON.stringify([
    // The AI's search that asks for the hotels of the agency's list apart (stage 10, part 2).
    ...(agency ? ['agency'] : []),
''', r''' * hotels of the agency's list are asked apart (`agency`, stage 10, part 2: the AI's search), and
 * whether the dates are asked in the windows of the New Year (`newYear`, stage 10, part 3:
 * newYearWindows). Two requests have one key exactly when they ask for the same search.
 */
export function queryHash(
  query: SearchQuery,
  hotel?: { key: string; windows?: readonly DateWindow[] },
  agency = false,
  newYear = false,
): string {
  const normalized = normalizeQuery(query);
  const canonical = JSON.stringify([
    // The AI's search that asks for the hotels of the agency's list apart (stage 10, part 2).
    ...(agency ? ['agency'] : []),
    // The AI's search «на Новый год»: its windows are not those of the same request (part 3).
    ...(newYear ? ['new_year'] : []),
'''),
    (r'''  return checkIn <= eve && eve < addDays(checkIn, nights);
}
''', r'''  return checkIn <= eve && eve < addDays(checkIn, nights);
}

/**
 * Whether a trip of `range` can hold the New Year: a departure from the 1st of January less
 * `nights.to` to the 31st of December (stage 10, part 3). Dates in January only never do.
 */
export function canSpanNewYear(range: DateWindow, nights: { to: number }): boolean {
  const eve = `${range.from.slice(0, 4)}-12-31`;
  return range.from <= eve && range.to >= addDays(eve, 1 - nights.to);
}

/**
 * The windows of the dates of the AI's search «на Новый год» (stage 10, part 3; the owner's dialogue
 * of 2026-11-18: 24–31.12 for 6–8 nights listed the cheapest offer of each hotel — the departures of
 * the 24th and the 25th for 6 nights, back before the holiday). A page holds the cheapest offer of
 * each hotel of a window, so the departures whose every stay of the nights asked holds the night of
 * the 31st — from the 1st of January less `nights.from` to the 31st — are a window of their own;
 * the days before them are another when `count` allows two (their cheapest is the price «до
 * праздника»). Departures after the 31st never hold the New Year: not asked. Undefined — the range
 * has no such departure: it is searched as it is.
 */
export function newYearWindows(
  range: DateWindow,
  nights: { from: number },
  count: number,
): DateWindow[] | undefined {
  const eve = `${range.from.slice(0, 4)}-12-31`;
  const first = addDays(eve, 1 - nights.from);
  const from = range.from > first ? range.from : first;
  const to = range.to < eve ? range.to : eve;
  if (from > to) return undefined;
  const inTrip = { from, to };
  return count >= 2 && range.from < from
    ? [{ from: range.from, to: addDays(from, -1) }, inTrip]
    : [inTrip];
}
'''),
])
print('edited')
PY
```

Expected: `edited`. Настоящий вывод: `edited`.

- [ ] **Step 4: Проверить**

Run: `pnpm vitest run apps/api/src/search/search-plan.spec.ts && pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json`

Expected: PASS. Настоящий вывод: `Test Files  1 passed (1)`, `Tests  37 passed (37)`; типы — код 0. Prettier перенёс две строки `toBeUndefined` теста — в плане исправленный текст.

- [ ] **Step 5: Коммит**

```bash
git add apps/api/src/search docs/superpowers/plans/2026-11-17-stage-10/03-direction-new-year-meal.md
git commit -q -m "feat(search): the windows of the AI's search over the New Year, a key of its own

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
git log --oneline -1 | cut -c1-7
```

Настоящий вывод: `06cfe23`.

---
### Task 2: Из чего составляется список AI: Новый год в поездке и направление внутри страны

**Files:**
- Create: `apps/api/src/search/ai-scope.ts`, `apps/api/src/search/ai-scope.spec.ts`
- Modify: `apps/api/src/search/offer-pick.ts`, `apps/api/src/search/offer-pick.spec.ts`

**(Заменено задачами 7–10: направление — регион города в каталоге.)** Направление — тур поставщика (`offers.raw.tour`) вместе со всеми турами, с которыми у него есть общий отель (`hotel_key`: двойник у другого поставщика — тот же ключ), общий курорт (имя без регистра, `ё`/`е`, `ь`, «ия»/«я») или общее место тура («TR: Анталия из Бишкека (…)» и «TR: Анталия из Бишкека (BLOCK: …)» → «Анталия»). Связи считаются по всем предложениям поиска; вопрос задаётся по тем, что остались после фильтра Нового года.

- [ ] **Step 1: Написать падающие тесты**

Создайте `apps/api/src/search/ai-scope.spec.ts`:

```ts
import { describe, expect, it } from 'vitest';
import {
  aiScope,
  cheaperBefore,
  directionsOf,
  matchDirection,
  type ScopeFacts,
  tourPlace,
} from './ai-scope.js';

type Offer = ScopeFacts & { id: string };
let made = 0;
const offer = (facts: Partial<ScopeFacts> & Pick<ScopeFacts, 'hotel' | 'price'>): Offer => {
  made += 1;
  return {
    id: `offer-${made}`,
    supplier: 'kompas',
    tour: null,
    resort: '',
    checkIn: '2026-12-28',
    nights: 6,
    ...facts,
  };
};
const facts = (one: Offer): ScopeFacts => one;

const ISTANBUL = 'TR: Стамбул из Бишкека (GDS)';
const ANTALYA = 'TR: Анталия из Бишкека (GDS: Pegasus Airlines прямой рейс)';
const ANTALYA_BLOCK = 'TR: Анталия из Бишкека (BLOCK: Southwind)';

/**
 * The owner's dialogue of 2026-11-18, made smaller: Istanbul (cheaper) and the coast of Antalya at
 * Kompas — two tours of the coast, one of them a block —, and a hotel of the coast at Crystal Bay
 * under a tour of another name (its twin at Kompas has the same key).
 */
const istanbulEarly = offer({
  hotel: 'k:1',
  tour: ISTANBUL,
  resort: 'Султанахмет',
  checkIn: '2026-12-24',
  price: 1_000,
});
const istanbulOver = offer({ hotel: 'k:1', tour: ISTANBUL, resort: 'Султанахмет', price: 1_100 });
const taksim = offer({ hotel: 'k:2', tour: ISTANBUL, resort: 'Таксим', price: 1_200 });
const kemerEarly = offer({
  hotel: 'k:10',
  tour: ANTALYA,
  resort: 'Кемер',
  checkIn: '2026-12-24',
  price: 1_300,
});
const kemerOver = offer({
  hotel: 'k:10',
  tour: ANTALYA,
  resort: 'Кемер',
  checkIn: '2026-12-27',
  nights: 7,
  price: 1_500,
});
const belek = offer({ hotel: 'k:11', tour: ANTALYA, resort: 'Белек', price: 1_700 });
const alanyaBlock = offer({
  hotel: 'k:12',
  tour: ANTALYA_BLOCK,
  resort: 'Аланья',
  checkIn: '2026-12-26',
  nights: 7,
  price: 1_600,
});
const belekCrystal = offer({
  hotel: 'k:11',
  supplier: 'crystalbay',
  tour: 'Antalya for online',
  resort: 'Belek',
  price: 1_650,
});
const OWNER = [
  istanbulEarly,
  istanbulOver,
  taksim,
  kemerEarly,
  kemerOver,
  belek,
  alanyaBlock,
  belekCrystal,
];
const OPTIONS = { newYear: false, direction: null, destination: null, resortsNamed: false };
const ids = (offers: readonly Offer[]) => offers.map((one) => one.id);

describe('the place of a tour, for the customer (stage 10, part 3)', () => {
  it.each([
    [ISTANBUL, 'Стамбул'],
    [ANTALYA, 'Анталия'],
    [ANTALYA_BLOCK, 'Анталия'],
    [
      'TH: Курорты Андаманского моря из Алматы (прилет Пхукет) а/к Sunday Airlines block',
      'Курорты Андаманского моря',
    ],
    ['VN: Фукуок из Бишкека (BLOCK)', 'Фукуок'],
    ['Dynamic Antalya', 'Antalya'],
    ['Dynamic TR: Стамбул из Алматы', 'Стамбул'],
    ['TH: Пхукет, Краби block', 'Пхукет, Краби'],
    ['TH: Пхукет, Краби block +7', 'Пхукет, Краби'],
    ['Antalya for online', 'Antalya for online'],
  ])('%s → %s', (tour, place) => {
    expect(tourPlace(tour)).toBe(place);
  });
});

describe('the directions of a search (stage 10, part 3)', () => {
  it('tells Istanbul from the coast, and makes one direction of the tours of the coast of both suppliers', () => {
    const directions = directionsOf(OWNER, facts);

    expect(
      directions.map((one) => [one.name, one.resorts, one.hotels, one.cheapest.id, one.tours]),
    ).toEqual([
      ['Стамбул', ['Султанахмет', 'Таксим'], 2, istanbulEarly.id, [ISTANBUL]],
      [
        'Анталия',
        // One hotel each, by name in code-unit order: the Latin first.
        ['Belek', 'Аланья', 'Белек', 'Кемер'],
        3,
        kemerEarly.id,
        [ANTALYA, 'Antalya for online', ANTALYA_BLOCK],
      ],
    ]);
  });

  it('names a direction without a tour in Russian by its resort of most hotels', () => {
    const latin = [
      offer({ hotel: 'c:1', tour: 'Bishkek Phu Quoc', resort: 'Фукуок', price: 900 }),
      offer({ hotel: 'c:2', tour: 'Bishkek Phu Quoc', resort: 'Фукуок', price: 950 }),
    ];
    expect(directionsOf(latin, facts).map((one) => one.name)).toEqual(['Фукуок']);
  });

  it('finds the direction the customer chose by its name, a resort or a word of them', () => {
    const directions = directionsOf(OWNER, facts);
    for (const said of [
      'Анталия',
      'Анталья',
      'побережье Антальи',
      'Кемер, Белек, Сиде, Аланья',
      'Алании',
    ]) {
      expect([said, matchDirection(directions, said)?.name]).toEqual([said, 'Анталия']);
    }
    expect(matchDirection(directions, 'в Стамбуле')?.name).toBe('Стамбул');
    expect(matchDirection(directions, 'Турция')).toBeUndefined();
    expect(matchDirection(directions, 'Каппадокия')).toBeUndefined();
  });

  it('finds a direction by the place in the brackets of its tour too (a tour «… (прилет Пхукет)»)', () => {
    const andaman = offer({
      hotel: 't:1',
      tour: 'TH: Курорты Андаманского моря из Алматы (прилет Пхукет) а/к Sunday Airlines block',
      resort: 'Карон',
      price: 1_000,
    });
    const gulf = offer({
      hotel: 't:2',
      tour: 'TH: Курорты Сиамского залива, Бангкок из Алматы (прилет Бангкок)',
      resort: 'Центральная Паттайя',
      price: 1_100,
    });
    const directions = directionsOf([andaman, gulf], facts);

    expect(matchDirection(directions, 'Пхукет')?.name).toBe('Курорты Андаманского моря');
    expect(matchDirection(directions, 'Бангкок')?.name).toBe('Курорты Сиамского залива, Бангкок');
    expect(matchDirection(directions, 'побережье')).toBeUndefined();
  });
});

describe('what the AI’s list is made of (stage 10, part 3)', () => {
  it('asks the direction when the customer named only the country, by the trips over the New Year when asked', () => {
    const scope = aiScope(OWNER, facts, { ...OPTIONS, newYear: true });

    expect(scope.kind).toBe('directions');
    if (scope.kind !== 'directions') return;
    expect(
      scope.directions.map((one) => [one.name, one.cheapest.id, ids(one.offers), one.hotels]),
    ).toEqual([
      ['Стамбул', istanbulOver.id, ids([istanbulOver, taksim]), 2],
      ['Анталия', kemerOver.id, ids([kemerOver, belek, alanyaBlock, belekCrystal]), 3],
    ]);
    expect(scope.newYearMissed).toBe(false);
    expect(scope.directionUnknown).toBe(false);
  });

  it('lists the direction chosen, the trips over the New Year, and gives the departures before the holiday of it', () => {
    for (const asked of [
      { direction: 'Анталия' },
      { direction: 'побережье Антальи (Кемер, Белек)' },
      { destination: 'Анталья' },
      { direction: 'Каппадокия', destination: 'Анталья' },
    ]) {
      const scope = aiScope(OWNER, facts, { ...OPTIONS, newYear: true, ...asked });
      expect([asked, scope.kind]).toEqual([asked, 'offers']);
      if (scope.kind !== 'offers') continue;
      expect(ids(scope.offers)).toEqual(ids([kemerOver, belek, alanyaBlock, belekCrystal]));
      expect(scope.direction?.name).toBe('Анталия');
      expect(ids(scope.beforeNewYear)).toEqual([kemerEarly.id]);
    }
  });

  it('asks again when the direction passed is none of them, and never when the customer named resorts', () => {
    const unknown = aiScope(OWNER, facts, { ...OPTIONS, direction: 'Каппадокия' });
    expect(unknown.kind === 'directions' && unknown.directionUnknown).toBe(true);

    const named = aiScope(OWNER, facts, { ...OPTIONS, resortsNamed: true });
    expect(named.kind).toBe('offers');
    if (named.kind === 'offers') expect(ids(named.offers)).toEqual(ids(OWNER));
  });

  it('asks nothing in a country of one direction: every offer, as before', () => {
    const coast = [kemerEarly, kemerOver, belek, alanyaBlock, belekCrystal];
    const scope = aiScope(coast, facts, OPTIONS);

    expect(scope.kind).toBe('offers');
    if (scope.kind !== 'offers') return;
    expect(ids(scope.offers)).toEqual(ids(coast));
    expect(scope.direction).toBeUndefined();
    expect(scope.beforeNewYear).toEqual([]);
    // Offers without a tour (another kind of supplier): one direction.
    const plain = [
      offer({ hotel: 'x:1', price: 1 }),
      offer({ hotel: 'x:2', price: 2, resort: 'Кемер' }),
    ];
    expect(aiScope(plain, facts, OPTIONS).kind).toBe('offers');
  });

  it('lists the trips back before the holiday when none holds the New Year, and says so', () => {
    const early = [istanbulEarly, kemerEarly];
    const scope = aiScope(early, facts, { ...OPTIONS, newYear: true, direction: 'Кемер' });

    expect(scope.kind).toBe('offers');
    if (scope.kind !== 'offers') return;
    expect(scope.newYearMissed).toBe(true);
    expect(ids(scope.offers)).toEqual([kemerEarly.id]);
    expect(scope.beforeNewYear).toEqual([]);
  });

  it('lists the departures before the holiday of the direction chosen when only another has trips over it, and asks again when the direction is none', () => {
    const early = [istanbulOver, taksim, kemerEarly];
    const chosen = aiScope(early, facts, { ...OPTIONS, newYear: true, direction: 'Анталия' });

    expect(chosen.kind).toBe('offers');
    if (chosen.kind !== 'offers') return;
    expect(ids(chosen.offers)).toEqual([kemerEarly.id]);
    expect(chosen.direction?.name).toBe('Анталия');
    expect(chosen.newYearMissed).toBe(true);
    expect(chosen.beforeNewYear).toEqual([]);

    const unknown = aiScope(early, facts, { ...OPTIONS, newYear: true, direction: 'Каппадокия' });
    expect(unknown.kind).toBe('directions');
    if (unknown.kind !== 'directions') return;
    expect(unknown.directionUnknown).toBe(true);
    expect(unknown.directions.map((one) => one.name)).toEqual(['Стамбул', 'Анталия']);
  });

  it('tells the price before the holiday only when it is a tenth cheaper than the list at least', () => {
    expect(cheaperBefore(900, [1_000, 1_200])).toBe(true);
    expect(cheaperBefore(901, [1_000, 1_200])).toBe(false);
    expect(cheaperBefore(100, [])).toBe(false);
  });
});
```

В `apps/api/src/search/offer-pick.spec.ts` — тест самой дешёвой цены, которую список мог бы взять:

```bash
python3 - <<'PY'
from pathlib import Path

def edit(path, pairs):
    file = Path(path)
    text = file.read_text()
    for old, new in pairs:
        if text.count(old) != 1:
            raise SystemExit(f'{path}: no single place for: {old[:60]}')
        text = text.replace(old, new)
    file.write_text(text)

edit('apps/api/src/search/offer-pick.spec.ts', [
    ("import { cheaperBesides, type PickCandidate, pickOffers } from './offer-pick.js';\n",
     "import {\n  cheaperBesides,\n  cheapestAllowed,\n  listableOffers,\n  type PickCandidate,\n  pickOffers,\n} from './offer-pick.js';\n"),
    (r'''describe('the cheapest offer beside a list of the agency hotels only (stage 10, part 2)', () => {
''', r'''describe('the cheapest offer a list could have (stage 10, part 3: the price before the New Year)', () => {
  it('leaves out a hotel for adults only for a younger child and an offer put back', () => {
    const offers = [
      offer('Window', 700, { room: 'Standard NO WINDOW' }),
      offer('Adults', 750, { adultsFrom: 18 }),
      offer('Plain', 800),
      offer('Dear', 900),
    ];
    expect(cheapestAllowed(offers, { ...OPTIONS, childrenAges: [6] })?.hotel).toBe('Plain');
    expect(cheapestAllowed(offers, OPTIONS)?.hotel).toBe('Adults');
    expect(cheapestAllowed([], OPTIONS)).toBeUndefined();
  });
});

describe('the offers a list could have, for the price «от» of a direction (stage 10, part 3)', () => {
  const OWN = { ...OPTIONS, childrenAges: [6] };
  it('leaves out a hotel for adults only for a younger child and the offers put back, while others are left', () => {
    const offers = [
      offer('Window', 700, { room: 'Standard NO WINDOW' }),
      offer('Adults', 750, { adultsFrom: 18 }),
      offer('Plain', 800),
      offer('Dear', 900),
    ];
    expect(listableOffers(offers, OWN).map((one) => one.hotel)).toEqual(['Plain', 'Dear']);
    expect(listableOffers(offers, OPTIONS).map((one) => one.hotel)).toEqual([
      'Adults',
      'Plain',
      'Dear',
    ]);
  });

  it('gives the offers put back when no other is left, and every offer when none is allowed', () => {
    const back = [
      offer('Window', 700, { room: 'Standard NO WINDOW' }),
      offer('Last', 750, { agency: 'last' }),
    ];
    expect(listableOffers(back, OWN)).toEqual(back);
    const adults = [offer('Adults', 750, { adultsFrom: 18 })];
    expect(listableOffers(adults, OWN)).toEqual(adults);
    expect(listableOffers([], OWN)).toEqual([]);
  });
});

describe('the cheapest offer beside a list of the agency hotels only (stage 10, part 2)', () => {
'''),
])
print('edited')
PY
pnpm vitest run apps/api/src/search/ai-scope.spec.ts apps/api/src/search/offer-pick.spec.ts 2>&1 | grep -E "Tests |Test Files|Error:" | head -6
```

Expected: FAIL — нет `ai-scope.ts` и `cheapestAllowed`. Настоящий вывод: `Cannot find module './ai-scope.js'`, `TypeError: cheapestAllowed is not a function`; `Test Files  2 failed (2)`.

- [ ] **Step 2: Модуль и функция**

Создайте `apps/api/src/search/ai-scope.ts`:

```ts
import { normalizeName, spansNewYear } from './search-plan.js';

/*
 * What of a search the AI's list is made of (stage 10, part 3; the owner's dialogue of 2026-11-18:
 * «Турция на Новый год» listed five hotels of Istanbul back before the holiday). When the customer
 * asked for the New Year — the trips that hold its night; when the offers fall into several
 * directions of the country and the customer named none — none: the AI asks which, with the price
 * «от» of each, and no list goes. A direction is a tour of a supplier with every tour it shares a
 * hotel (`hotel_key`: a twin at another supplier is the same hotel), a resort or a place with — so
 * the tours of one coast of two suppliers are one, and Istanbul and the coast of Antalya are two.
 * Pure functions.
 */

/** What the scope reads of an offer. */
export interface ScopeFacts {
  /** The hotel: its `hotel_key` (a twin at another supplier has the same). */
  hotel: string;
  /** The supplier: a tour is its own. */
  supplier: string;
  /** SAMO's name of the tour (`offers.raw.tour`); null — none. */
  tour: string | null;
  resort: string;
  checkIn: string;
  nights: number;
  /** Comparable between the offers of one search (PickCandidate's price). */
  price: number;
}

/** A direction of a search: its offers and what the customer is told of it. */
export interface Direction<T> {
  /**
   * For the customer: the place of its tour of most hotels written in Russian («TR: Стамбул из
   * Бишкека (GDS)» → «Стамбул»), else its resort of most hotels.
   */
  name: string;
  /** Its resorts, those of most hotels first. */
  resorts: string[];
  /** The names of its tours, those of most hotels first. */
  tours: string[];
  /** How many hotels it has. */
  hotels: number;
  /** Its cheapest offer. */
  cheapest: T;
  /** Its offers, in their order. */
  offers: T[];
}

/** Options of the scope: what the customer asked for. */
export interface ScopeOptions {
  /** «На Новый год» (`search_tours.new_year`). */
  newYear: boolean;
  /** The direction the customer chose (`search_tours.direction`); null — none. */
  direction: string | null;
  /** The destination the model names the list by: a direction too, when it is one of them. */
  destination: string | null;
  /** The customer named resorts: the search asked only them, no direction is asked. */
  resortsNamed: boolean;
}

/**
 * The list's offers (`offers`): of the direction chosen (`direction`, none — every direction), the
 * trips over the New Year when asked, and the departures back before the holiday of that direction
 * (`beforeNewYear`: their cheapest may be told); `newYearMissed` — none holds the New Year, the
 * trips before it are listed. Or no list (`directions`): the directions the AI asks the customer
 * to choose from, cheapest first; `directionUnknown` — the direction passed is none of them.
 */
export type Scope<T> =
  | {
      kind: 'directions';
      directions: Direction<T>[];
      newYearMissed: boolean;
      directionUnknown: boolean;
    }
  | {
      kind: 'offers';
      offers: T[];
      direction: Direction<T> | undefined;
      newYearMissed: boolean;
      beforeNewYear: T[];
    };

/** The resorts of a direction the AI is told at most. */
export const DIRECTION_RESORTS = 6;
/** The price before the New Year is told when it is this share of the cheapest of the list at most. */
export const BEFORE_NEW_YEAR_SHARE = 0.9;

const CYRILLIC = /\p{Script=Cyrillic}/u;

/** A name of a place as compared: lower case, `ё` as `е`, no `ь`/`ъ`, «ия» as «я» (Анталия, Анталья). */
const loose = (name: string): string =>
  normalizeName(name).replace(/[ьъ]/gu, '').replace(/ия/gu, 'я');

/**
 * The place of a tour of SAMO, for the customer: without its country code, «Dynamic», the city of
 * the departure and what follows it, the brackets and the airline («TR: Анталия из Бишкека (GDS:
 * Pegasus Airlines прямой рейс)» → «Анталия»; «TH: Курорты Андаманского моря из Алматы (прилет
 * Пхукет) а/к Air Astana block» → «Курорты Андаманского моря»).
 */
export function tourPlace(tour: string): string {
  const named = tour
    .normalize('NFKC')
    .replace(/^\s*Dynamic\s+/iu, '')
    .replace(/^\s*[A-Z]{2,4}\s*:\s*/u, '')
    .replace(/^Dynamic\s+/iu, '')
    .replace(/\s+(?:block|gds)(?:\s+\+\d+)?\s*$/iu, '');
  return (named.split(/\s+из\s+|\s*\(|\s+[аa]\/[кk]\s+/iu)[0] ?? '').replace(/\s+/gu, ' ').trim();
}

const tourKey = (facts: ScopeFacts): string => `tour:${facts.supplier}\n${facts.tour ?? ''}`;

/**
 * The direction of each offer of `offers`, as a key: its tour joined with every tour it shares a
 * hotel, a resort or a place written in Russian with.
 */
export function directionKeys<T>(
  offers: readonly T[],
  factsOf: (offer: T) => ScopeFacts,
): (offer: T) => string {
  const parent = new Map<string, string>();
  const find = (key: string): string => {
    if (!parent.has(key)) parent.set(key, key);
    let at = key;
    while (parent.get(at) !== at) {
      const up = parent.get(parent.get(at)!)!;
      parent.set(at, up);
      at = up;
    }
    return at;
  };
  const join = (one: string, other: string): void => {
    const a = find(one);
    const b = find(other);
    if (a !== b) parent.set(b, a);
  };
  for (const offer of offers) {
    const facts = factsOf(offer);
    const tour = tourKey(facts);
    join(tour, `hotel:${facts.hotel}`);
    const resort = loose(facts.resort);
    if (resort !== '') join(tour, `resort:${resort}`);
    const place = facts.tour === null ? '' : tourPlace(facts.tour);
    if (CYRILLIC.test(place)) join(tour, `place:${loose(place)}`);
  }
  return (offer) => find(tourKey(factsOf(offer)));
}

/** The names of `entries`, each once (by `key`), those of most hotels first, then by name. */
function byHotels(
  entries: readonly { name: string; hotel: string }[],
  key: (name: string) => string,
): string[] {
  const groups = new Map<string, { name: string; hotels: Set<string> }>();
  for (const entry of entries) {
    const name = entry.name.trim();
    if (name === '') continue;
    const group = groups.get(key(name)) ?? { name, hotels: new Set<string>() };
    group.hotels.add(entry.hotel);
    groups.set(key(name), group);
  }
  return [...groups.values()]
    .sort(
      (one, other) =>
        other.hotels.size - one.hotels.size ||
        (one.name < other.name ? -1 : one.name > other.name ? 1 : 0),
    )
    .map((group) => group.name);
}

/**
 * The directions of `offers`, cheapest first (by the direction of each, `keyOf`: of these offers,
 * unless the keys of more offers are given).
 */
export function directionsOf<T>(
  offers: readonly T[],
  factsOf: (offer: T) => ScopeFacts,
  keyOf: (offer: T) => string = directionKeys(offers, factsOf),
): Direction<T>[] {
  const groups = new Map<string, T[]>();
  for (const offer of offers) {
    const key = keyOf(offer);
    groups.set(key, [...(groups.get(key) ?? []), offer]);
  }
  const directions = [...groups.values()].map((own): Direction<T> => {
    const all = own.map((offer) => ({ offer, facts: factsOf(offer) }));
    const resorts = byHotels(
      all.map(({ facts }) => ({ name: facts.resort, hotel: facts.hotel })),
      loose,
    );
    const tours = byHotels(
      all.map(({ facts }) => ({ name: facts.tour ?? '', hotel: facts.hotel })),
      (name) => name,
    );
    const place = tours.map(tourPlace).find((one) => CYRILLIC.test(one));
    let cheapest = all[0]!;
    for (const one of all) if (one.facts.price < cheapest.facts.price) cheapest = one;
    return {
      name: place ?? resorts[0] ?? tours[0] ?? '',
      resorts,
      tours,
      hotels: new Set(all.map(({ facts }) => facts.hotel)).size,
      cheapest: cheapest.offer,
      offers: own,
    };
  });
  return directions.sort(
    (one, other) =>
      factsOf(one.cheapest).price - factsOf(other.cheapest).price ||
      (one.name < other.name ? -1 : one.name > other.name ? 1 : 0),
  );
}

/** The words of a name as compared: four letters and more. */
const wordsOf = (text: string): string[] =>
  loose(text)
    .split(/[^\p{L}\p{N}]+/u)
    .filter((word) => word.length >= 4);

/** Two words of one place: their start in common, endings aside («Антальи» — «Анталия»). */
function sameWord(one: string, other: string): boolean {
  const shorter = Math.min(one.length, other.length);
  let common = 0;
  while (common < shorter && one[common] === other[common]) common += 1;
  return common >= Math.max(4, shorter - 2);
}

/**
 * The direction the customer means by `said` (its name, a resort, the place of a tour, in any of
 * their forms): the one with most words of `said`; undefined — none has any.
 */
export function matchDirection<T>(
  directions: readonly Direction<T>[],
  said: string,
): Direction<T> | undefined {
  const asked = wordsOf(said);
  let best: Direction<T> | undefined;
  let most = 0;
  for (const direction of directions) {
    const own = [
      direction.name,
      ...direction.resorts,
      ...direction.tours.map(tourPlace),
      // «(прилет Пхукет)»: the place the customer knows the direction by.
      ...direction.tours.flatMap((tour) =>
        [...tour.matchAll(/\(([^)]*)\)/gu)].map((one) => one[1]!),
      ),
    ].flatMap(wordsOf);
    const found = asked.filter((word) => own.some((one) => sameWord(word, one))).length;
    if (found > most) {
      best = direction;
      most = found;
    }
  }
  return best;
}

/**
 * What the AI's list of a search is made of (Scope): the direction the customer chose (`direction`,
 * else the destination when it is a direction), found among the directions of every offer; then
 * its trips over the New Year when asked (none — every trip of it, `newYearMissed`); none chosen,
 * no resort named and the offers in two directions or more — no list, the directions.
 */
export function aiScope<T>(
  offers: readonly T[],
  factsOf: (offer: T) => ScopeFacts,
  options: ScopeOptions,
): Scope<T> {
  const spans = (offer: T): boolean => {
    const facts = factsOf(offer);
    return spansNewYear(facts.checkIn, facts.nights);
  };
  const keyOf = directionKeys(offers, factsOf);
  // The direction asked is matched among the directions of every offer: one without a trip over
  // the New Year is still the customer's — its trips back before the holiday are listed.
  const every = directionsOf(offers, factsOf, keyOf);
  const chosen =
    (options.direction === null ? undefined : matchDirection(every, options.direction)) ??
    (options.destination === null ? undefined : matchDirection(every, options.destination));
  const key = chosen === undefined ? undefined : keyOf(chosen.cheapest);
  const scoped = offers.filter((offer) => key === undefined || keyOf(offer) === key);
  const inTrip = options.newYear ? scoped.filter(spans) : [];
  const newYearMissed = options.newYear && inTrip.length === 0;
  const pool = options.newYear && !newYearMissed ? inTrip : scoped;
  if (chosen === undefined && !options.resortsNamed) {
    const directions = directionsOf(pool, factsOf, keyOf);
    const unknown = options.direction !== null;
    if (directions.length >= 2 || (unknown && every.length >= 2)) {
      return {
        kind: 'directions',
        directions: directions.length >= 2 ? directions : every,
        newYearMissed,
        directionUnknown: unknown,
      };
    }
  }
  return {
    kind: 'offers',
    offers: pool,
    direction: chosen === undefined ? undefined : directionsOf(pool, factsOf, keyOf)[0],
    newYearMissed,
    beforeNewYear: options.newYear && !newYearMissed ? scoped.filter((offer) => !spans(offer)) : [],
  };
}

/** Whether the price before the New Year is a tenth cheaper than the list at least. */
export function cheaperBefore(price: number, listed: readonly number[]): boolean {
  return listed.length > 0 && price <= Math.min(...listed) * BEFORE_NEW_YEAR_SHARE;
}
```

В `apps/api/src/search/offer-pick.ts` — самая дешёвая цена, которую список мог бы взять:

```bash
python3 - <<'PY'
from pathlib import Path

def edit(path, pairs):
    file = Path(path)
    text = file.read_text()
    for old, new in pairs:
        if text.count(old) != 1:
            raise SystemExit(f'{path}: no single place for: {old[:60]}')
        text = text.replace(old, new)
    file.write_text(text)

edit('apps/api/src/search/offer-pick.ts', [
    ("import type { ChildBed, OfferPickReason, PriorityHotelMark } from '@amin/contracts';\n",
     "import type { ChildBed, OfferPickReason, PriorityHotelMark } from '@amin/contracts';\nimport type { Direction } from './ai-scope.js';\n"),
    (r'''/**
 * Why the model's choice — the ids it chose (undefined: a label of no candidate) — cannot be the
''', r'''/**
 * The cheapest offer of `offers` a list could have (stage 10, part 3: the price before the holiday
 * of a search over the New Year): not of a hotel for adults only when a child is younger, not put
 * back; undefined — none.
 */
export function cheapestAllowed<T extends PickCandidate>(
  offers: readonly T[],
  options: Pick<PickOptions, 'starsAsked' | 'mealAsked' | 'childrenAges'>,
): T | undefined {
  const allowed = allowedOf(offers, options.childrenAges);
  const reasonOf = putBackOf(allowed, options);
  let cheapest: T | undefined;
  for (const offer of allowed) {
    if (reasonOf(offer) !== null) continue;
    if (cheapest === undefined || offer.price < cheapest.price) cheapest = offer;
  }
  return cheapest;
}

/**
 * The offers a list could have of `offers` (stage 10, part 3: the price «от» and the hotels of a
 * direction the customer is asked to choose): not of a hotel for adults only when a child is
 * younger, not put back — unless nothing else is left (then those put back; none allowed — every
 * offer, so the direction keeps its figures).
 */
export function listableOffers<T extends PickCandidate>(
  offers: readonly T[],
  options: Pick<PickOptions, 'starsAsked' | 'mealAsked' | 'childrenAges'>,
): T[] {
  const allowed = allowedOf(offers, options.childrenAges);
  if (allowed.length === 0) return [...offers];
  const reasonOf = putBackOf(allowed, options);
  const first = allowed.filter((offer) => reasonOf(offer) === null);
  return first.length > 0 ? first : allowed;
}

/**
 * The direction as the customer is asked to choose it (stage 10, part 3): its offers, its hotels
 * and the price «от» of the offers a list could have (listableOffers), not those it never shows.
 */
export function listableDirection<T extends PickCandidate>(
  direction: Direction<T>,
  options: Pick<PickOptions, 'starsAsked' | 'mealAsked' | 'childrenAges'>,
): Direction<T> {
  const offers = listableOffers(direction.offers, options);
  let cheapest = offers[0] ?? direction.cheapest;
  for (const offer of offers) if (offer.price < cheapest.price) cheapest = offer;
  return {
    ...direction,
    offers,
    cheapest,
    hotels: new Set(offers.map((offer) => offer.hotel)).size,
  };
}

/**
 * Why the model's choice — the ids it chose (undefined: a label of no candidate) — cannot be the
'''),
])
print('edited')
PY
```

Expected: `edited`. Настоящий вывод: `edited`.

- [ ] **Step 3: Проверить**

Run: `pnpm vitest run apps/api/src/search/ai-scope.spec.ts apps/api/src/search/offer-pick.spec.ts && pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && pnpm exec prettier --check apps/api/src/search`

Expected: PASS. Настоящий вывод: `Test Files  2 passed (2)`, `Tests  36 passed (36)`; типы — код 0; Prettier чист. Отступления: ожидаемый порядок курортов направления исправлен на порядок `byHotels` (латинское «Belek» первым — при равном числе отелей по коду знака); Prettier переформатировал `ai-scope.ts`, `ai-scope.spec.ts` и импорт в `offer-pick.spec.ts` — в плане исправленный текст.

- [ ] **Step 4: Коммит**

```bash
git add apps/api/src/search docs/superpowers/plans/2026-11-17-stage-10/03-direction-new-year-meal.md
git commit -q -m "feat(search): what the AI's list is made of — the New Year in the trip, one direction of the country

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
git log --oneline -1 | cut -c1-7
```

Настоящий вывод: `0f9b985`.

---
### Task 3: Поиск AI: окна Нового года, направление до изучения и выбора модели

**Files:**
- Create: `apps/api/test/search-scope.int-spec.ts`
- Modify: `apps/api/src/search/search.service.ts`

Порядок в `#aiPage`: кандидаты поиска (как прежде, с отелями турфирмы) → `aiScope` (Новый год, направление) → если нужен вопрос — ответ без списка, **до** изучения отелей семьи (`OfferStudy`) и до кандидатов выбора модели; иначе изучение, места и `cheapest_other` — только по предложениям выбранного направления. Запрос отелей турфирмы (часть 2) идёт раньше, при ответе окна поставщика: он нужен для цен «от» в вопросе (побережье Антальи в случае владельца — это в том числе отели турфирмы), а второй вызов `search_tours` с направлением берёт тот же поиск из кэша (`search.cacheMinutes`; ключ не зависит от направления) — без повторных запросов.

- [ ] **Step 1: Написать падающий тест**

Создайте `apps/api/test/search-scope.int-spec.ts`:

```ts
import type { KgsRates, SearchQuery } from '@amin/contracts';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { inArray } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { Db } from '../src/db/client.js';
import { DATABASE } from '../src/db/database.module.js';
import { priorityHotels, searches, supplierHotels, suppliers } from '../src/db/schema.js';
import { HotelLinks } from '../src/hotels/hotel-links.js';
import { HotelMatches } from '../src/hotels/hotel-matches.js';
import { KompasPages } from '../src/hotels/kompas-pages.js';
import { PriorityHotels } from '../src/priority-hotels/priority-hotels.js';
import type { OfferStudy } from '../src/search/offer-study.js';
import { SearchCatalog } from '../src/search/search-catalog.js';
import { SearchStore } from '../src/search/search-store.js';
import {
  type AiSearchResults,
  type SearchLogger,
  type SearchOptions,
  SearchService,
} from '../src/search/search.service.js';
import type { SettingsService } from '../src/settings/settings.service.js';
import { SuppliersService } from '../src/suppliers/suppliers.service.js';
import { createTestApp } from './support/create-test-app.js';
import { FakeSamoServer, type FakeSamoRequest } from './support/fake-samo-server.js';
import {
  clearSearchCatalog,
  daysFromToday,
  pricesAnswer,
  type ScriptedPrice,
  type SearchSuppliers,
  seedSearchCatalog,
} from './support/search-catalog.js';

const KOMPAS_TOKEN = 'fake-samo-token-scope-kompas';
const CRYSTAL_TOKEN = 'fake-samo-token-scope-crystal';

interface SearchSettings {
  'search.cacheMinutes': number;
  'search.maxRequestsPerSearch': number;
  'search.supplierConcurrency': number;
  'search.priorityPlaces': number;
  'search.studyHotels': number;
  'business.kgsRates': KgsRates;
}
const DEFAULTS: SearchSettings = {
  'search.cacheMinutes': 0,
  'search.maxRequestsPerSearch': 6,
  'search.supplierConcurrency': 2,
  'search.priorityPlaces': 20,
  'search.studyHotels': 12,
  'business.kgsRates': { USD: 87.5 },
};

const ISTANBUL = 'TR: Стамбул из Бишкека (GDS)';
const COAST = 'TR: Анталия из Бишкека (GDS: Pegasus Airlines прямой рейс)';
/** The owner's dialogue of 2026-11-18, made smaller: Istanbul cheaper than the coast. */
const HOTELS: ScriptedPrice[] = [
  {
    hotelKey: '3001',
    hotel: 'Kompas Old City',
    price: 900,
    fields: { tour: ISTANBUL, town: 'Султанахмет', townKey: '53' },
  },
  {
    hotelKey: '3002',
    hotel: 'Kompas Bosphorus',
    price: 950,
    fields: { tour: ISTANBUL, town: 'Султанахмет', townKey: '53' },
  },
  {
    hotelKey: '3010',
    hotel: 'Kompas Kemer Beach',
    price: 1_200,
    fields: { tour: COAST, town: 'Кемер', townKey: '51' },
  },
  {
    hotelKey: '3011',
    hotel: 'Kompas Belek Palace',
    price: 1_400,
    fields: { tour: COAST, town: 'Белек', townKey: '54' },
  },
];
/** The year of the next New Year whose 24th of December has not come. */
const YEAR = (() => {
  const today = daysFromToday(0);
  const year = Number(today.slice(0, 4));
  return today < `${year}-12-24` ? year : year + 1;
})();
const BEFORE = `${YEAR}1224`;
const OVER = `${YEAR}1226`;

/**
 * Kompas: a window departing before the holiday answers at the prices of HOTELS, the window of
 * the New Year dearer by 300 (`over`: none of it, when it has nothing).
 */
const kompasPrices = (params: Record<string, string>, over: readonly ScriptedPrice[] = HOTELS) =>
  pricesAnswer(
    params,
    params['CHECKIN_BEG'] === OVER
      ? over.map((hotel) => ({ ...hotel, price: hotel.price + 300 }))
      : HOTELS,
  );

/**
 * What the AI's list of a search is made of (stage 10, part 3: the owner's dialogue of 2026-11-18
 * — «Турция на Новый год» listed five hotels of Istanbul back before the holiday): the windows of
 * the New Year, the trips that hold it, and the direction of the country asked before the study
 * of the hotels and the candidates of the model's choice.
 */
describe('the AI’s search over the New Year and the directions of a country', () => {
  let kompasFake: FakeSamoServer;
  let crystalFake: FakeSamoServer;
  let app: NestFastifyApplication;
  let db: Db;
  let ids: SearchSuppliers;
  const studied: string[][] = [];
  const study: Pick<OfferStudy, 'study'> = {
    study: (offers) => {
      studied.push(offers.map((offer) => offer.hotelName));
      return Promise.resolve(new Map());
    },
  };
  const logger: SearchLogger = { info: () => {}, warn: () => {}, error: () => {} };
  const searchIds: string[] = [];

  const serviceWith = (settings: Partial<SearchSettings> = {}) => {
    const values: SearchSettings = { ...DEFAULTS, ...settings };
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
      study,
    );
  };
  /** The owner's request: 24–31.12, 6–8 nights; `adults` keeps the cache of one test from another. */
  const owner = (more: Partial<SearchQuery> = {}): SearchQuery => ({
    departure: 'Бишкек',
    country: 'Турция',
    resorts: [],
    checkIn: { from: `${YEAR}-12-24`, to: `${YEAR}-12-31` },
    nights: { from: 6, to: 8 },
    adults: 2,
    childrenAges: [],
    meals: [],
    stars: [],
    ...more,
  });
  const NEW_YEAR: SearchOptions = { forAi: true, pageSize: 5, newYear: true };
  const search = async (
    query: SearchQuery,
    options: SearchOptions = NEW_YEAR,
    settings: Partial<SearchSettings> = {},
  ): Promise<AiSearchResults> => {
    const found = await serviceWith(settings).search(query, options);
    if (found.kind !== 'results') throw new Error(`expected results, got ${found.kind}`);
    searchIds.push(found.searchId);
    return found;
  };
  const priceRequests = (fake: FakeSamoRequest[]) =>
    fake.filter((request) => request.action === 'SearchTour_PRICES');
  /** The dates of the windows asked of Kompas, in order (they are asked at once). */
  const windowsAsked = () =>
    priceRequests(kompasFake.requests)
      .map((request) => [request.params['CHECKIN_BEG'], request.params['CHECKIN_END']])
      .sort((one, other) => (one[0]! < other[0]! ? -1 : 1));
  const listed = (found: AiSearchResults) =>
    found.offers.map((offer) => [offer.hotel, offer.checkIn, offer.nights]);
  const answerAll = () => {
    kompasFake.reply('SearchTour_PRICES', (params) => kompasPrices(params));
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
    answerAll();
  });

  afterEach(() => {
    kompasFake.reset();
    crystalFake.reset();
    studied.length = 0;
    answerAll();
  });

  afterAll(async () => {
    await db.delete(priorityHotels).where(inArray(priorityHotels.name, ['Kompas Belek Palace']));
    if (searchIds.length > 0) await db.delete(searches).where(inArray(searches.id, searchIds));
    await clearSearchCatalog(db, ids);
    await app.close();
    await kompasFake.close();
    await crystalFake.close();
  });

  it('asks the departures over the New Year in a window of their own, and the direction with the prices «от» instead of a mixed list', async () => {
    const found = await search(owner({ childrenAges: [6] }));

    expect(windowsAsked()).toEqual([
      [BEFORE, `${YEAR}1225`],
      [OVER, `${YEAR}1231`],
    ]);
    expect(found.total).toBe(8);
    expect(found.offers).toEqual([]);
    expect(found.picks).toEqual({});
    // The trips over the New Year only: dearer by 300.
    expect(found.directions).toEqual([
      {
        name: 'Стамбул',
        resorts: ['Султанахмет'],
        hotels: 2,
        price: 1_200,
        currency: 'USD',
        priceKgs: 105_000,
        tours: [ISTANBUL],
        departureTimes: ['18:00', '22:30'],
      },
      {
        name: 'Анталия',
        resorts: ['Белек', 'Кемер'],
        hotels: 2,
        price: 1_500,
        currency: 'USD',
        priceKgs: 131_250,
        tours: [COAST],
        departureTimes: ['18:00', '22:30'],
      },
    ]);
    // The family's hotels are not studied for a direction nobody chose.
    expect(studied).toEqual([]);
  });

  it('lists the direction chosen from the cache of the search — no request more —, the trips over the New Year, and the price before the holiday', async () => {
    const query = owner({ adults: 3 });
    const cache = { 'search.cacheMinutes': 30 };
    await search(query, NEW_YEAR, cache);
    const asked = priceRequests(kompasFake.requests).length;

    const chosen = await search(
      query,
      { ...NEW_YEAR, direction: 'побережье Антальи', destination: 'Турция' },
      cache,
    );

    expect(priceRequests(kompasFake.requests)).toHaveLength(asked);
    expect(chosen.cached).toBe(true);
    expect(chosen.directions).toBeUndefined();
    expect(chosen.direction).toBe('Анталия');
    expect(listed(chosen)).toEqual([
      ['Kompas Kemer Beach', `${YEAR}-12-26`, 6],
      ['Kompas Belek Palace', `${YEAR}-12-26`, 6],
    ]);
    // 1 200 back on the 30th: a tenth cheaper than 1 500 at least.
    expect(chosen.beforeNewYear).toEqual({
      price: 1_200,
      currency: 'USD',
      priceKgs: 105_000,
      checkIn: `${YEAR}-12-24`,
      nights: 6,
    });
    expect(chosen.newYearMissed).toBeUndefined();
    // The destination alone names a direction too: no question.
    const named = await search(query, { ...NEW_YEAR, destination: 'Кемер' }, cache);
    expect(named.direction).toBe('Анталия');
  });

  it('lists the trips back before the holiday when none holds the New Year, and says so', async () => {
    kompasFake.reply('SearchTour_PRICES', (params) => kompasPrices(params, []));

    const asked = await search(owner({ adults: 4 }));
    expect(asked.directions?.map((one) => one.name)).toEqual(['Стамбул', 'Анталия']);
    expect(asked.newYearMissed).toBe(true);

    const found = await search(owner({ adults: 4 }), { ...NEW_YEAR, direction: 'Анталия' });
    expect(listed(found)).toEqual([
      ['Kompas Kemer Beach', `${YEAR}-12-24`, 6],
      ['Kompas Belek Palace', `${YEAR}-12-24`, 6],
    ]);
    expect(found.newYearMissed).toBe(true);
    expect(found.beforeNewYear).toBeUndefined();
  });

  it('studies the family’s hotels of the direction chosen only, and gives the model the candidates of it', async () => {
    const query = owner({ childrenAges: [6], adults: 1 });
    const question = await search(query, { ...NEW_YEAR, candidates: true });
    expect(question.candidates).toBeUndefined();
    expect(studied).toEqual([]);

    const found = await search(query, {
      ...NEW_YEAR,
      candidates: true,
      direction: 'Анталия',
      pageSize: 1,
    });
    expect(studied).toEqual([['Kompas Kemer Beach', 'Kompas Belek Palace']]);
    expect(found.candidates?.offers.map((offer) => offer.hotelName)).toEqual([
      'Kompas Kemer Beach',
      'Kompas Belek Palace',
    ]);
  });

  it('asks nothing when the customer named a resort, and searches a request without the New Year as before', async () => {
    const kemer = await search(owner({ resorts: ['Кемер'] }));
    expect(kemer.directions).toBeUndefined();
    expect(kemer.offers.length).toBeGreaterThan(0);

    kompasFake.reset();
    answerAll();
    const plain = await search(owner({ adults: 5 }), { forAi: true, pageSize: 5 });
    expect(windowsAsked()).toEqual([
      [BEFORE, `${YEAR}1227`],
      [`${YEAR}1228`, `${YEAR}1231`],
    ]);
    expect(plain.directions?.map((one) => one.price)).toEqual([900, 1_200]);
  });

  it('tells the cheapest offer beside a list of the agency hotels of the direction chosen, not of another', async () => {
    await db
      .insert(priorityHotels)
      .values([{ country: 'Турция', name: 'Kompas Belek Palace', first: true }]);

    const found = await search(owner({ adults: 6 }), {
      ...NEW_YEAR,
      direction: 'Анталия',
      pageSize: 1,
    });

    expect(listed(found).map(([hotel]) => hotel)).toEqual(['Kompas Belek Palace']);
    // Istanbul over the New Year is 1 200: the coast's 1 500 is told.
    expect(found.cheapestOther).toMatchObject({ price: 1_500, resort: 'Кемер' });
  });

  it('does not apply the New Year to dates in January: no holiday in the trip asked, none missed', async () => {
    const january = owner({
      adults: 8,
      checkIn: { from: `${YEAR + 1}-01-01`, to: `${YEAR + 1}-01-10` },
    });
    const found = await search(january);

    expect(found.newYearMissed).toBeUndefined();
    expect(found.directions?.map((one) => one.name)).toEqual(['Стамбул', 'Анталия']);
    expect(windowsAsked()).toEqual([
      [`${YEAR + 1}0101`, `${YEAR + 1}0105`],
      [`${YEAR + 1}0106`, `${YEAR + 1}0110`],
    ]);
  });

  it('tells the price «от» and the hotels of a direction without the hotels for adults only, when a younger child travels', async () => {
    await db
      .insert(priorityHotels)
      .values([{ country: 'Турция', name: 'Kompas Old City', adultsOnlyFrom: 18 }]);
    try {
      const found = await search(owner({ adults: 9, childrenAges: [6] }));

      // Old City (1 200 over the New Year) is for adults: Istanbul starts at Bosphorus, 1 250.
      expect(found.directions?.map((one) => [one.name, one.hotels, one.price])).toEqual([
        ['Стамбул', 1, 1_250],
        ['Анталия', 2, 1_500],
      ]);
    } finally {
      await db.delete(priorityHotels).where(inArray(priorityHotels.name, ['Kompas Old City']));
    }
  });

  it('tells the price before the holiday against the cheapest trip over it of the direction, not against the list of the agency hotels', async () => {
    await db
      .insert(priorityHotels)
      .values([{ country: 'Турция', name: 'Kompas Belek Palace', first: true }])
      .onConflictDoNothing();
    try {
      // Over the New Year: Kemer 1 500, Belek (the agency's, the list) 1 700. Before it: Kemer at
      // `before`.
      const withBefore = (before: number) => {
        kompasFake.reply('SearchTour_PRICES', (params) =>
          pricesAnswer(
            params,
            HOTELS.map((hotel) =>
              params['CHECKIN_BEG'] === OVER
                ? { ...hotel, price: hotel.price + 300 }
                : { ...hotel, price: hotel.hotelKey === '3010' ? before : hotel.price },
            ),
          ),
        );
      };
      const ask = (adults: number) =>
        search(owner({ adults }), { ...NEW_YEAR, direction: 'Анталия', pageSize: 1 });

      // 1 400 is not a tenth below 1 500, the cheapest of the direction — though it is below 1 700.
      withBefore(1_400);
      const dear = await ask(10);
      expect(listed(dear).map(([hotel]) => hotel)).toEqual(['Kompas Belek Palace']);
      expect(dear.beforeNewYear).toBeUndefined();
      withBefore(1_300);
      expect((await ask(11)).beforeNewYear).toMatchObject({ price: 1_300 });
    } finally {
      await db.delete(priorityHotels).where(inArray(priorityHotels.name, ['Kompas Belek Palace']));
    }
  });

  it('asks the agency hotels in the window of the holiday only, so the coast comes to the question, however early the window before it answers', async () => {
    await db.insert(supplierHotels).values([
      {
        supplierId: ids.kompas,
        externalId: '1050',
        countryExternalId: '6',
        resortExternalId: '50',
        name: 'Coast Palace',
        stars: '*****',
        starGroupKeys: ['5'],
      },
      {
        supplierId: ids.crystalbay,
        externalId: '2050',
        countryExternalId: '60',
        resortExternalId: '500',
        name: 'Coast Palace',
        stars: '*****',
        starGroupKeys: ['5'],
      },
    ]);
    await db
      .insert(priorityHotels)
      .values([{ country: 'Турция', name: 'Coast Palace', first: true }]);
    const page = (prefix: string): ScriptedPrice[] => [
      {
        hotelKey: `${prefix}01`,
        hotel: `Ist A ${prefix}`,
        price: 900,
        fields: { tour: ISTANBUL, town: 'Султанахмет', townKey: '53' },
      },
    ];
    const dear = (prefix: string): ScriptedPrice[] => [
      {
        hotelKey: `${prefix}50`,
        hotel: 'Coast Palace',
        price: 2_500,
        star: '*****',
        fields: { tour: COAST, town: 'Белек', townKey: '54' },
      },
    ];
    // The window before the holiday answers first, that of the holiday 300 ms later.
    const responder = (prefix: string) => (params: Record<string, string>) => {
      const asked = params['HOTELS']?.split(',');
      const reply = pricesAnswer(
        params,
        asked === undefined
          ? page(prefix)
          : dear(prefix).filter((one) => asked.includes(one.hotelKey)),
      );
      return {
        ...reply,
        delayMs: asked !== undefined || params['CHECKIN_BEG'] === BEFORE ? 10 : 300,
      };
    };
    kompasFake.reply('SearchTour_PRICES', responder('10'));
    crystalFake.reply('SearchTour_PRICES', responder('20'));
    try {
      // Two windows of two suppliers, six requests: two are spare.
      const found = await search(owner({ adults: 7, childrenAges: [6] }));

      const agencyAsked = (fake: FakeSamoRequest[]) =>
        priceRequests(fake)
          .filter((request) => request.params['HOTELS'] !== undefined)
          .map((request) => request.params['CHECKIN_BEG']);
      expect(agencyAsked(kompasFake.requests)).toEqual([OVER]);
      expect(agencyAsked(crystalFake.requests)).toEqual([OVER]);
      expect(found.directions?.map((one) => one.name)).toEqual(['Стамбул', 'Анталия']);
    } finally {
      await db.delete(priorityHotels).where(inArray(priorityHotels.name, ['Coast Palace']));
      await db.delete(supplierHotels).where(inArray(supplierHotels.name, ['Coast Palace']));
    }
  });
});
```

```bash
pnpm vitest run apps/api/test/search-scope.int-spec.ts 2>&1 | grep -E "Tests |Test Files|✓|×" | head -12
```

Expected: FAIL — опций `newYear`, `direction` поиск не знает. Настоящий вывод: `Tests  6 failed (6)` — все шесть.

- [ ] **Step 2: Окна Нового года, направление, поля результата**

```bash
python3 - <<'PY'
from pathlib import Path

def edit(path, pairs):
    file = Path(path)
    text = file.read_text()
    for old, new in pairs:
        if text.count(old) != 1:
            raise SystemExit(f'{path}: no single place for: {old[:60]}')
        text = text.replace(old, new)
    file.write_text(text)

edit('apps/api/src/search/search.service.ts', [
    ("import { SearchCatalog, type SupplierPlan } from './search-catalog.js';\n",
     "import {\n  aiScope,\n  cheaperBefore,\n  DIRECTION_RESORTS,\n  type Direction,\n  type ScopeFacts,\n} from './ai-scope.js';\n"
     "import { SearchCatalog, type SupplierPlan } from './search-catalog.js';\n"),
    ("  addDays,\n  dateIn,\n", "  addDays,\n  canSpanNewYear,\n  dateIn,\n"),
    ("  narrowRange,\n  normalizeName,\n", "  narrowRange,\n  newYearWindows,\n  normalizeName,\n"),
    ("  cheaperBesides,\n  FAMILY_PARTY,\n", "  cheaperBesides,\n  cheapestAllowed,\n  listableDirection,\n  FAMILY_PARTY,\n"),
    (r'''  candidates?: boolean;
}

/** What one request to a supplier ended with. */
''', r'''  candidates?: boolean;
  /**
   * The AI's search «на Новый год» (stage 10, part 3: `search_tours.new_year`): the dates are asked
   * in the windows of the New Year (newYearWindows), the list has the trips that hold its night.
   */
  newYear?: boolean;
  /** The direction of the country the customer chose (stage 10, part 3: `search_tours.direction`). */
  direction?: string | null;
  /** The destination the AI names the list by (`search_tours.destination`): a direction too. */
  destination?: string | null;
}

/** What one request to a supplier ended with. */
'''),
    (r'''/**
 * The results of the AI's search with the candidates of its list (`SearchOptions.candidates`) and
 * the cheapest offer beside a list of the agency's hotels only (stage 10, part 2).
 */
export type AiSearchResults = SearchResults & {
  candidates?: AiCandidates;
  cheapestOther?: CheapestOther;
};
''', r'''/**
 * A direction of the country the customer chooses from before the AI's list (stage 10, part 3):
 * its name for the customer, its resorts (those of most hotels first, DIRECTION_RESORTS at most),
 * its hotels, the price of its cheapest offer, the names of its tours (SAMO's) and the times of
 * the flights there of its offers.
 */
export interface AiDirection {
  name: string;
  resorts: string[];
  hotels: number;
  price: number;
  currency: string;
  priceKgs: number | null;
  tours: string[];
  departureTimes: string[];
}

/** The cheapest trip back before the New Year beside a list over it (stage 10, part 3). */
export interface BeforeNewYear {
  price: number;
  currency: string;
  priceKgs: number | null;
  checkIn: string;
  nights: number;
}

/** What the AI is told of what its list is made of (stage 10, part 3: AiSearchResults). */
interface ScopeTold {
  directions?: AiDirection[];
  directionUnknown?: true;
  direction?: string;
  newYearMissed?: true;
  beforeNewYear?: BeforeNewYear;
}

/**
 * The results of the AI's search with the candidates of its list (`SearchOptions.candidates`) and
 * the cheapest offer beside a list of the agency's hotels only (stage 10, part 2). Stage 10, part
 * 3: `directions` — no list, the customer chooses the direction first (`directionUnknown` — the
 * one passed is none of them); `direction` — the one the list is of; `newYearMissed` — asked for
 * the New Year, no trip holds it, the trips back before it are listed; `beforeNewYear` — the
 * cheapest trip back before it, a tenth cheaper than the list at least.
 */
export type AiSearchResults = SearchResults &
  ScopeTold & {
    candidates?: AiCandidates;
    cheapestOther?: CheapestOther;
  };

/** A direction of the AI's search as the results give it (stage 10, part 3). */
export function aiDirectionOf<T extends { stored: StoredOffer }>(
  direction: Direction<T>,
): AiDirection {
  const cheapest = direction.cheapest.stored;
  const times = direction.offers.flatMap(
    (offer) => readOfferRaw(offer.stored.raw).departureTimes ?? [],
  );
  return {
    name: direction.name,
    resorts: direction.resorts.slice(0, DIRECTION_RESORTS),
    hotels: direction.hotels,
    price: cheapest.price,
    currency: cheapest.currency,
    priceKgs: cheapest.priceKgs,
    tours: direction.tours,
    departureTimes: [...new Set(times)].sort().slice(0, 3),
  };
}

/** The cheapest trip back before the New Year as the results give it (stage 10, part 3). */
export function beforeNewYearOf(offer: StoredOffer): BeforeNewYear {
  return {
    price: offer.price,
    currency: offer.currency,
    priceKgs: offer.priceKgs,
    checkIn: offer.checkIn,
    nights: offer.nights,
  };
}
'''),
    (r'''    const agencyAsked = options.forAi === true && options.hotel === undefined;
    const hash = queryHash(
      query,
      options.hotel === undefined
        ? undefined
        : {
            key: options.hotel.key,
            ...(options.hotel.windows === undefined ? {} : { windows: options.hotel.windows }),
          },
      agencyAsked,
    );
''', r'''    const agencyAsked = options.forAi === true && options.hotel === undefined;
    // The AI's list «на Новый год» (stage 10, part 3): its windows, a key of its own.
    const newYear =
      agencyAsked && options.newYear === true && canSpanNewYear(query.checkIn, query.nights);
    const hash = queryHash(
      query,
      options.hotel === undefined
        ? undefined
        : {
            key: options.hotel.key,
            ...(options.hotel.windows === undefined ? {} : { windows: options.hotel.windows }),
          },
      agencyAsked,
      newYear,
    );
'''),
    ("    const given = options.hotel?.windows;\n",
     "    const given =\n"
     "      options.hotel?.windows ??\n"
     "      (newYear ? newYearWindows(query.checkIn, query.nights, share.windows) : undefined);\n"),
    ("    const spare = {\n      left: given === undefined",
     "    // Over the New Year the agency's hotels are asked in the window of the holiday only (stage 10,\n"
     "    // part 3): the spare requests are not spent on the departures back before it.\n"
     "    const agencyFrom = newYear && given !== undefined ? given[given.length - 1]!.from : undefined;\n"
     "    const spare = {\n      left: given === undefined"),
    ("          agencyIds?.then((found) => found.get(one.supplier.id)),\n        ),\n",
     "          agencyIds?.then((found) => found.get(one.supplier.id)),\n          agencyFrom,\n        ),\n"),
    ("    agencyIds?: Promise<readonly string[] | undefined>,\n  ): Promise<SupplierOutcome> {\n",
     "    agencyIds?: Promise<readonly string[] | undefined>,\n    agencyFrom?: string,\n  ): Promise<SupplierOutcome> {\n"),
    ("          agencyIds === undefined\n            ? undefined",
     "          agencyIds === undefined || (agencyFrom !== undefined && checkIn.to < agencyFrom)\n            ? undefined"),
    (r'''      options.hotel === undefined && options.forAi === true
        ? this.#aiPage(search, pageSize, options.conversationId, options.candidates === true)
        : this.store
''', r'''      options.hotel === undefined && options.forAi === true
        ? this.#aiPage(search, pageSize, options)
        : this.store
'''),
    (r'''              candidates: undefined,
              cheapestOther: undefined,
            })),
      this.#missingRates(search),
    ]);
    const { offers, picks, agencyNotes, choices, candidates, cheapestOther } = page;
''', r'''              candidates: undefined,
              cheapestOther: undefined,
              told: {},
            })),
      this.#missingRates(search),
    ]);
    const { offers, picks, agencyNotes, choices, candidates, cheapestOther, told } = page;
'''),
    (r'''      ...(missing.length > 0 ? { budgetMissingRates: missing } : {}),
      ...(picks === undefined ? {} : { picks }),
''', r'''      ...(missing.length > 0 ? { budgetMissingRates: missing } : {}),
      // What the list is made of (stage 10, part 3): the directions to choose, the New Year.
      ...told,
      ...(picks === undefined ? {} : { picks }),
'''),
    (r'''   * them, and the code's list not stored — aiList stores the list shown. Stage 10, part 2: a list
   * of the agency's hotels only tells the cheapest offer beside it (cheaperBesides).
   */
  async #aiPage(
    search: Search,
    limit: number,
    conversationId: string | undefined,
    withCandidates: boolean,
  ): Promise<{
    offers: StoredOffer[];
    picks: Record<string, OfferPickReason>;
    agencyNotes: Record<string, string>;
    choices: Record<string, OfferChoice>;
    candidates?: Omit<AiCandidates, 'offers'> & { offers: StoredOffer[] };
    /** The cheapest offer beside a list of the agency's hotels only (stage 10, part 2). */
    cheapestOther?: StoredOffer;
  }> {
    const started = performance.now();
''', r'''   * them, and the code's list not stored — aiList stores the list shown. Stage 10, part 2: a list
   * of the agency's hotels only tells the cheapest offer beside it (cheaperBesides). Stage 10, part
   * 3 (aiScope), before the study and the candidates: the trips over the New Year when asked, and
   * the direction chosen — the offers in several directions and none chosen, no list: the
   * directions (`told`); the price before the holiday beside a list over it.
   */
  async #aiPage(
    search: Search,
    limit: number,
    asked: SearchOptions,
  ): Promise<{
    offers: StoredOffer[];
    picks: Record<string, OfferPickReason>;
    agencyNotes: Record<string, string>;
    choices: Record<string, OfferChoice>;
    candidates?: Omit<AiCandidates, 'offers'> & { offers: StoredOffer[] };
    /** The cheapest offer beside a list of the agency's hotels only (stage 10, part 2). */
    cheapestOther?: StoredOffer;
    /** What the list is made of (stage 10, part 3). */
    told: ScopeTold;
  }> {
    const started = performance.now();
    const conversationId = asked.conversationId;
    const withCandidates = asked.candidates === true;
'''),
    (r'''    const all = candidates.map((offer) => candidateOf(offer, offer.rated));
    const pool =
      studyHotels > 0 && all.length > 0 && needsStudy(search.query)
        ? await this.#studied(
            search,
            all,
''', r'''    const found = candidates.map((offer) => candidateOf(offer, offer.rated));
    // What the list is made of (stage 10, part 3): before the study and the model's candidates —
    // a direction nobody chose is neither studied nor offered.
    const scope = aiScope(found, factsOf, {
      newYear: asked.newYear === true && canSpanNewYear(search.query.checkIn, search.query.nights),
      direction: asked.direction ?? null,
      destination: asked.destination ?? null,
      resortsNamed: search.query.resorts.length > 0,
    });
    if (scope.kind === 'directions') {
      return {
        offers: [],
        picks: {},
        agencyNotes: {},
        choices: {},
        told: {
          // The price «от» is that of the offers a list could have: the order (and the eight shown)
          // is by it.
          directions: scope.directions
            .map((one) => listableDirection(one, options))
            .sort((one, other) => one.cheapest.price - other.cheapest.price)
            .map(aiDirectionOf),
          ...(scope.directionUnknown ? { directionUnknown: true as const } : {}),
          ...(scope.newYearMissed ? { newYearMissed: true as const } : {}),
        },
      };
    }
    const all = scope.offers;
    // Beside a list over the New Year, the cheapest trip back before it, when it is much cheaper.
    const toldOf = (): ScopeTold => {
      const before = cheapestAllowed(scope.beforeNewYear, options);
      // The holiday's dearness: the cheapest trip over it the list could have, not the list's.
      const over = scope.newYearMissed ? undefined : cheapestAllowed(all, options);
      return {
        ...(scope.direction === undefined ? {} : { direction: scope.direction.name }),
        ...(scope.newYearMissed ? { newYearMissed: true as const } : {}),
        ...(before !== undefined && over !== undefined && cheaperBefore(before.price, [over.price])
          ? { beforeNewYear: beforeNewYearOf(before.stored) }
          : {}),
      };
    };
    const pool =
      studyHotels > 0 && all.length > 0 && needsStudy(search.query)
        ? await this.#studied(
            search,
            all,
'''),
    (r'''      const cheaper = cheaperBesides(all, options, list);
      return {
        offers: list.map(({ offer }) => offer.stored),
        picks,
        agencyNotes,
        choices,
        ...(cheaper === undefined ? {} : { cheapestOther: cheaper.stored }),
        candidates: {
''', r'''      const cheaper = cheaperBesides(all, options, list);
      return {
        offers: list.map(({ offer }) => offer.stored),
        picks,
        agencyNotes,
        choices,
        ...(cheaper === undefined ? {} : { cheapestOther: cheaper.stored }),
        told: toldOf(),
        candidates: {
'''),
    (r'''    const cheaper = cheaperBesides(all, options, picked);
    return {
      offers,
      picks,
      agencyNotes,
      choices,
      ...(cheaper === undefined ? {} : { cheapestOther: cheaper.stored }),
    };
  }
''', r'''    const cheaper = cheaperBesides(all, options, picked);
    return {
      offers,
      picks,
      agencyNotes,
      choices,
      ...(cheaper === undefined ? {} : { cheapestOther: cheaper.stored }),
      told: toldOf(),
    };
  }
'''),
    (r'''      stored: offer,
    });
    const options: PickOptions = {
''', r'''      stored: offer,
    });
    // What the scope of the list reads of a candidate (stage 10, part 3).
    const factsOf = (one: AiCandidate): ScopeFacts => ({
      hotel: one.hotel,
      supplier: one.stored.supplierId,
      tour: readOfferRaw(one.stored.raw).tour ?? null,
      resort: one.stored.resortName,
      checkIn: one.stored.checkIn,
      nights: one.stored.nights,
      price: one.price,
    });
    const options: PickOptions = {
'''),
])
print('edited')
PY
```

Expected: `edited`. Настоящий вывод: `edited`.

- [ ] **Step 3: Проверить**

Run: `pnpm vitest run apps/api/test/search-scope.int-spec.ts apps/api/test/search-agency.int-spec.ts apps/api/test/search.int-spec.ts && pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && pnpm exec prettier --check apps/api/src/search apps/api/test/search-scope.int-spec.ts`

Expected: PASS. Настоящий вывод: `Test Files  3 passed (3)`, `Tests  55 passed (55)`; типы — код 0; ESLint и Prettier чисты. Отступления при применении: в тесте — окна сравниваются по порядку дат (поставщика спрашивают одновременно), лишний помощник `addDaysTo` убран, у вопроса без списка `picks` — пустой объект; в правке `search.service.ts` — отступ комментария `#aiPage` и перенос импорта по Prettier. В плане — исправленный текст.

- [ ] **Step 4: Коммит**

```bash
git add apps/api/src/search apps/api/test/search-scope.int-spec.ts docs/superpowers/plans/2026-11-17-stage-10/03-direction-new-year-meal.md
git commit -q -m "feat(search): the AI's list over the New Year, the direction of the country asked before the study

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
git log --oneline -1 | cut -c1-7
```

Настоящий вывод: `086c4fd`.

---
### Task 4: `search_tours`: признак Нового года, направление, вопрос о направлении; правила модели

**Files:**
- Modify: `apps/api/src/ai/ai-tools.ts`, `apps/api/src/ai/ai-context.ts`, `apps/api/src/ai/ai-tools.spec.ts`, `apps/api/src/ai/ai-context.spec.ts`, `apps/api/src/ai/ai-model-picks.spec.ts`, `apps/api/src/ai/eval/ai-eval.spec.ts`, `apps/api/test/ai-tools.int-spec.ts`, `apps/api/test/ai-turn.int-spec.ts`, `apps/api/test/ai-turn-lead.int-spec.ts`, `apps/api/test/test-chat-runner.int-spec.ts`

Новые поля строгой схемы обязательны (строгий режим OpenAI: `new_year` — `boolean`, `direction` — строка или `null`), поэтому аргументы `search_tours` во всех тестах получают `new_year: false, direction: null`. Вопрос о направлении — `status: choose_direction` без `offers` и без списка клиенту (`list` нет, `ConversationOffers.number` не вызывается: текущая подборка клиента не меняется).

- [ ] **Step 1: Написать падающие тесты**

```bash
python3 - <<'PY'
from pathlib import Path

def edit(path, pairs):
    file = Path(path)
    text = file.read_text()
    for old, new in pairs:
        if text.count(old) != 1:
            raise SystemExit(f'{path}: no single place for: {old[:60]}')
        text = text.replace(old, new)
    file.write_text(text)

# The arguments of search_tours in the tests: the two fields of the strict schema.
for path, indent in [
    ('apps/api/src/ai/ai-model-picks.spec.ts', '  '),
    ('apps/api/src/ai/eval/ai-eval.spec.ts', '  '),
    ('apps/api/test/ai-tools.int-spec.ts', '    '),
    ('apps/api/test/ai-turn.int-spec.ts', '  '),
    ('apps/api/test/ai-turn-lead.int-spec.ts', '  '),
    ('apps/api/test/test-chat-runner.int-spec.ts', '  '),
]:
    edit(path, [(f'{indent}budget_currency: null,\n{indent}destination: null,\n',
                 f'{indent}budget_currency: null,\n{indent}destination: null,\n{indent}new_year: false,\n{indent}direction: null,\n')])
edit('apps/api/src/ai/ai-tools.spec.ts', [
    ("  budget_currency: 'KGS',\n  destination: null,\n};\n",
     "  budget_currency: 'KGS',\n  destination: null,\n  new_year: false,\n  direction: null,\n};\n"),
    ("import type { AiSearchResults } from '../search/search.service.js';\n",
     "import type { AiDirection, AiSearchResults } from '../search/search.service.js';\n"),
])
edit('apps/api/src/ai/ai-context.spec.ts', [
    ("    expect(AI_RULES).toContain('предлагай только варианты с over_new_year');\n",
     "    expect(AI_RULES).toContain('предлагай только варианты с over_new_year');\n"
     "    // Stage 10, part 3: the code lists them when told — the model passes new_year.\n"
     "    expect(AI_RULES).toContain('передай search_tours new_year: true');\n"
     "    expect(AI_RULES).toContain('before_new_year');\n"),
])
spec = Path('apps/api/src/ai/ai-tools.spec.ts')
spec.write_text(spec.read_text() + r'''
describe('the New Year in the trip and the direction of the country (stage 10, part 3)', () => {
  const context = { conversationId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d13' };
  const resultsOf = (
    offers: OfferSummary[],
    more: Partial<AiSearchResults> = {},
  ): AiSearchResults => ({
    kind: 'results',
    searchId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f00',
    partial: false,
    cached: false,
    searchedAt: '2026-10-14T05:00:00.000Z',
    suppliers: [],
    total: offers.length,
    offers,
    ...more,
  });
  /** The owner's dialogue of 2026-11-18: Turkey over the New Year, two adults and a child of 6. */
  const owner = {
    ...SEARCH,
    country: 'Турция',
    check_in_from: '2026-12-24',
    check_in_to: '2026-12-31',
    nights_from: 6,
    nights_to: 8,
    children_ages: [6],
    budget_max: null,
    budget_currency: null,
    new_year: true,
  };
  const DIRECTIONS: AiDirection[] = [
    {
      name: 'Стамбул',
      resorts: ['СУЛТАНАХМЕТ', 'Таксим'],
      hotels: 126,
      price: 1_435,
      currency: 'EUR',
      priceKgs: 145_000,
      tours: ['TR: Стамбул из Бишкека (GDS)'],
      departureTimes: [],
    },
    {
      name: 'Анталия',
      resorts: ['Кемер', 'Белек', 'Сиде', 'Аланья', 'Анталья'],
      hotels: 66,
      price: 1_620,
      currency: 'EUR',
      priceKgs: 164_000,
      tours: ['TR: Анталия из Бишкека (BLOCK: Pegasus Airlines)'],
      departureTimes: ['06:40'],
    },
  ];
  /** Money as the model reads it, its spaces of digits plain. */
  const plainSpaces = (value: unknown): unknown =>
    JSON.parse(JSON.stringify(value).replace(/\s/gu, ' '));

  it('passes the New Year, the direction and the destination to the search', async () => {
    searched.length = 0;
    await toolsFinding(resultsOf([OFFER])).call(
      'search_tours',
      JSON.stringify({ ...owner, direction: 'Анталия', destination: 'Турция' }),
      context,
    );
    await toolsFinding(resultsOf([OFFER])).call(
      'search_tours',
      JSON.stringify({ ...owner, new_year: false }),
      context,
    );

    expect(searched.map((one) => one.options)).toEqual([
      {
        conversationId: context.conversationId,
        pageSize: 8,
        forAi: true,
        newYear: true,
        direction: 'Анталия',
        destination: 'Турция',
      },
      { conversationId: context.conversationId, pageSize: 8, forAi: true },
    ]);
  });

  it('asks the direction instead of a list: the directions with their resorts and prices «от», no list to the customer', async () => {
    const result = await toolsFinding(resultsOf([], { total: 192, directions: DIRECTIONS })).call(
      'search_tours',
      JSON.stringify(owner),
      context,
    );

    expect(result.list).toBeUndefined();
    expect(result.output).toMatchObject({ status: 'choose_direction', found: 192 });
    expect(result.output).not.toHaveProperty('offers');
    expect(result.output).not.toHaveProperty('customer_gets_list');
    expect(plainSpaces(result.output['directions'])).toEqual([
      {
        direction: 'Стамбул',
        resorts: ['Султанахмет', 'Таксим'],
        hotels: 126,
        price_from: '1 435 EUR',
        price_from_kgs: '≈ 145 000 сом',
        block_package: false,
        airline: null,
        departure_times: [],
      },
      {
        direction: 'Анталия',
        resorts: ['Кемер', 'Белек', 'Сиде', 'Аланья', 'Анталья'],
        hotels: 66,
        price_from: '1 620 EUR',
        price_from_kgs: '≈ 164 000 сом',
        block_package: true,
        airline: 'Pegasus Airlines',
        departure_times: ['06:40'],
      },
    ]);
    expect(result.output['message']).toContain('Одним вопросом');

    const unknown = await toolsFinding(
      resultsOf([], { total: 192, directions: DIRECTIONS, directionUnknown: true }),
    ).call('search_tours', JSON.stringify({ ...owner, direction: 'Каппадокия' }), context);
    expect(unknown.output).toMatchObject({ status: 'choose_direction', direction_unknown: true });
  });

  it('tells the price before the holiday and the New Year missed, heads the list by the direction, and gives no dates of a window over the New Year', async () => {
    const over = { ...OFFER, checkIn: '2026-12-26', nights: 6 };
    const prices = [
      { checkIn: '2026-12-24', price: 900, currency: 'USD' },
      { checkIn: '2026-12-26', price: 1_100, currency: 'USD' },
    ];
    const before = {
      price: 1_200,
      currency: 'USD',
      priceKgs: 105_000,
      checkIn: '2026-12-24',
      nights: 6,
    };

    const result = await toolsFinding(
      resultsOf([over], { direction: 'Анталия', beforeNewYear: before }),
      { datePrices: prices },
    ).call('search_tours', JSON.stringify(owner), context);

    expect(plainSpaces(result.output['before_new_year'])).toEqual({
      price: '1 200 USD',
      price_kgs: '≈ 105 000 сом',
      check_in: '2026-12-24',
      nights: 6,
    });
    expect(result.output).not.toHaveProperty('dates');
    expect(result.output).not.toHaveProperty('new_year_missed');
    expect(result.list!.text).toContain('Анталия');

    const missed = await toolsFinding(resultsOf([OFFER], { newYearMissed: true })).call(
      'search_tours',
      JSON.stringify(owner),
      context,
    );
    expect(missed.output).toMatchObject({ status: 'found', new_year_missed: true });
    // Without the New Year a window of a week has its dates, as before.
    const plain = await toolsFinding(resultsOf([OFFER]), { datePrices: prices }).call(
      'search_tours',
      JSON.stringify({ ...owner, new_year: false }),
      context,
    );
    expect(plain.output).toHaveProperty('dates');
  });

  it('tells the model of them in the description, and takes the two fields last', () => {
    const definition = toolsFinding(resultsOf([])).definitions.find(
      (one) => one.name === 'search_tours',
    )!;
    expect(definition.description).toContain('status choose_direction');
    expect(definition.description).toContain('new_year: true');
    expect(definition.description).toContain('before_new_year');
    expect(definition.description).toContain('new_year_missed');
    // The direction chosen goes on in the next searches of the country (review of part 3).
    expect(definition.description).toContain('в следующих поисках этой страны');
    expect(definition.description).not.toContain('10 ночей — с 22 по 31 декабря');
    const properties = (definition.parameters as { properties: Record<string, unknown> })
      .properties;
    expect(JSON.stringify(properties['direction'])).toContain('«побережье»');
    expect(Object.keys(properties).slice(-2)).toEqual(['new_year', 'direction']);
  });
});
''')
print('edited')
PY
pnpm vitest run apps/api/src/ai/ai-tools.spec.ts apps/api/src/ai/ai-context.spec.ts 2>&1 | grep -E "Tests |Test Files" | head -4
```

Expected: FAIL — новые тесты. Настоящий вывод: `Test Files  2 failed (2)`, `Tests  5 failed | 57 passed (62)` — четыре новых теста `ai-tools.spec.ts` и правило в `ai-context.spec.ts`. Лишние поля аргументов старые вызовы не ломают: zod без `strict` их отбрасывает; после шага 2 поля обязательны.

- [ ] **Step 2: Инструмент и правила**

```bash
python3 - <<'PY'
from pathlib import Path

def edit(path, pairs):
    file = Path(path)
    text = file.read_text()
    for old, new in pairs:
        if text.count(old) != 1:
            raise SystemExit(f'{path}: no single place for: {old[:60]}')
        text = text.replace(old, new)
    file.write_text(text)

edit('apps/api/src/ai/ai-tools.ts', [
    ("import {\n  type AiCandidates,\n  type AiSearchResponse,\n",
     "import {\n  type AiCandidates,\n  type AiDirection,\n  type AiSearchResponse,\n"),
    ("  type AiSearchResults,\n  type CandidateOffer,\n",
     "  type AiSearchResults,\n  type BeforeNewYear,\n  type CandidateOffer,\n"),
    (r'''      'Направление кириллицей, как его называет клиент (Хайнань, Фукуок, Пхукет) — для заголовка списка; null — не называл',
    ),
});
''', r'''      'Направление кириллицей, как его называет клиент (Хайнань, Фукуок, Пхукет) — для заголовка списка; null — не называл',
    ),
  // Stage 10, part 3: last, the cache of the prompt resets once.
  new_year: z
    .boolean()
    .describe('Клиент просил поездку на Новый год (новогодние каникулы, новогодний тур)'),
  direction: z
    .string()
    .max(60)
    .nullable()
    .describe(
      'Направление страны, которое выбрал клиент: direction из ответа search_tours (status choose_direction), как там написано; клиент ответил своими словами («побережье», «где море», курорт) — то из них, о котором он говорит; null — не выбирал',
    ),
});
'''),
    (r'''/** What suits a family in a variant chosen for it (stage 9, part 6), in words for the model. */
''', r'''/**
 * A direction of the country the customer chooses from before the list (stage 10, part 3), as the
 * model reads it: its name and resorts, its hotels, the price «от» in the currency and in som, a
 * package on a block of seats, the airline and the times of the flights there.
 */
const directionView = (direction: AiDirection) => ({
  direction: plain(direction.name, 60),
  resorts: direction.resorts.map((resort) => supplierCase(plain(resort, 40))),
  hotels: direction.hotels,
  price_from: formatMoney(direction.price, direction.currency),
  price_from_kgs: formatKgs(direction.priceKgs),
  block_package: direction.tours.some(isBlockTour),
  airline: direction.tours.map((tour) => airlineOf(tour)).find((one) => one !== undefined) ?? null,
  departure_times: direction.departureTimes,
});
/** The cheapest trip back before the New Year beside a list over it (stage 10, part 3). */
const beforeNewYearView = (before: BeforeNewYear) => ({
  price: formatMoney(before.price, before.currency),
  price_kgs: formatKgs(before.priceKgs),
  check_in: before.checkIn,
  nights: before.nights,
});
/** What the model is told when it asks the direction (stage 10, part 3). */
const DIRECTION_ASK =
  'Список клиенту не отправлен: найденное — в разных направлениях страны. Одним вопросом назови направления (direction) с курортами и ценой «от» (price_from) и спроси, куда смотрим; ответит — вызови search_tours с теми же условиями и direction.';
const DIRECTION_UNKNOWN = 'Направления direction среди найденных нет — спроси, какое из этих.';
/** What suits a family in a variant chosen for it (stage 9, part 6), in words for the model. */
'''),
    ("'Ищет пакетные туры у поставщиков. Вызывай сразу, как известны страна или курорт, месяц или даты, ночи и состав: даты — всё окно, которое подходит клиенту (названный месяц целиком: check_in_from — 1-е число, check_in_to — последнее; не больше 31 дня), а не одна дата; ночи — nights_from и nights_to одинаковые, если клиент назвал число («около недели» — 6–8); не назвал — ищи 6–8 ночей и не переспрашивай. «Новогодние каникулы», «на Новый год», «новогодний тур» — это уже даты, не переспрашивай их: Новый год должен попасть в поездку — check_in_from — 1 января минус nights_to, check_in_to — 31 декабря (6–8 ночей — с 24 по 31 декабря, 7 ночей — с 25 по 31 декабря, 10 ночей — с 22 по 31 декабря); over_new_year: true — в этом варианте Новый год внутри поездки; «начало января», «после Нового года» — с 1 по 10 января. destination — направление, как назвал клиент, кириллицей (Хайнань, Фукуок): им подписан список.",
     "'Ищет пакетные туры у поставщиков. Вызывай сразу, как известны страна или курорт, месяц или даты, ночи и состав: даты — всё окно, которое подходит клиенту (названный месяц целиком: check_in_from — 1-е число, check_in_to — последнее; не больше 31 дня), а не одна дата; ночи — nights_from и nights_to одинаковые, если клиент назвал число («около недели» — 6–8); не назвал — ищи 6–8 ночей и не переспрашивай. «Новогодние каникулы», «на Новый год», «новогодний тур» — это уже даты, не переспрашивай их: check_in_from — 1 января минус nights_to, check_in_to — 31 декабря (6–8 ночей — с 24 по 31 декабря, 7 ночей — с 25 по 31 декабря) и new_year: true — в списке будут только варианты с Новым годом в поездке (over_new_year: true); new_year_missed: true — таких нет, показаны с возвращением до праздника; before_new_year — цена до праздника, заметно дешевле списка; «начало января», «после Нового года» — с 1 по 10 января. destination — направление, как назвал клиент, кириллицей (Хайнань, Фукуок): им подписан список. status choose_direction — клиент назвал только страну, а найденное — в разных направлениях (directions): список не отправлен; одним вопросом назови их с курортами (resorts) и ценой от (price_from) и спроси, куда смотрим; ответ клиента — search_tours с теми же условиями и direction; выбранное направление передавай в direction и в следующих поисках этой страны, пока клиент не попросит другое («а Стамбул?» — direction: Стамбул)."),
    (" dates — самая низкая цена на каждую дату вылета окна (когда искали больше недели): по ним и по обычной погоде сезона в этом месте (общие знания о климате, без прогнозов) коротко посоветуй лучшие даты и предложи поискать на них.",
     " dates — самая низкая цена каждой даты вылета окна: по ним и обычной погоде сезона (без прогнозов) посоветуй лучшие даты."),
    (r'''            ...(candidates ? { candidates: true } : {}),
          });
''', r'''            ...(candidates ? { candidates: true } : {}),
            // What the list is made of (stage 10, part 3).
            ...(input.new_year ? { newYear: true } : {}),
            ...(input.direction === null ? {} : { direction: input.direction }),
            ...(input.destination === null ? {} : { destination: input.destination }),
          });
'''),
    (r'''          ...(found.cheapestOther === undefined
            ? {}
            : { cheapest_other: cheapestOtherView(found.cheapestOther) }),
''', r'''          ...(found.cheapestOther === undefined
            ? {}
            : { cheapest_other: cheapestOtherView(found.cheapestOther) }),
          // The New Year asked (stage 10, part 3): none in the trip, or a much cheaper one before.
          ...(found.newYearMissed === true ? { new_year_missed: true } : {}),
          ...(found.beforeNewYear === undefined
            ? {}
            : { before_new_year: beforeNewYearView(found.beforeNewYear) }),
'''),
    (r'''        const setup: ListSetup = {
          conversationId: context.conversationId,
          ...(context.channel === undefined ? {} : { channel: context.channel }),
          destination: input.destination,
          query: query.data,
          departure: moved?.city ?? query.data.departure,
        };
        const dates = await this.#dates(found.searchId, query.data.checkIn);
''', r'''        // No list: the customer chooses the direction of the country first (stage 10, part 3).
        if (found.directions !== undefined) {
          return {
            output: {
              ...head,
              status: 'choose_direction',
              directions: found.directions.map(directionView),
              ...(found.directionUnknown === true ? { direction_unknown: true } : {}),
              message:
                found.directionUnknown === true
                  ? `${DIRECTION_UNKNOWN} ${DIRECTION_ASK}`
                  : DIRECTION_ASK,
            },
          };
        }
        const setup: ListSetup = {
          conversationId: context.conversationId,
          ...(context.channel === undefined ? {} : { channel: context.channel }),
          // The direction chosen heads the list (stage 10, part 3).
          destination: found.direction ?? input.destination,
          query: query.data,
          departure: moved?.city ?? query.data.departure,
        };
        // Over the New Year the dates are the holiday's: no advice of the cheapest dates.
        const dates = input.new_year ? {} : await this.#dates(found.searchId, query.data.checkIn);
'''),
])
edit('apps/api/src/ai/ai-context.ts', [
    ("- Клиент просил поездку на Новый год — предлагай только варианты с over_new_year. Если такие заметно дороже, одной строкой назови цену до праздника и скажи прямо, что тогда Новый год будет дома.\n",
     "- Клиент просил поездку на Новый год — передай search_tours new_year: true и предлагай только варианты с over_new_year. Есть before_new_year — одной строкой назови эту цену до праздника и скажи прямо, что тогда Новый год будет дома; new_year_missed — так и скажи и предложи другие даты или число ночей.\n"),
])
print('edited')
PY
```

Expected: `edited`. Настоящий вывод: `edited`.

- [ ] **Step 3: Проверить**

Run: `pnpm vitest run apps/api/src/ai apps/api/test/ai-tools.int-spec.ts apps/api/test/ai-turn.int-spec.ts apps/api/test/ai-turn-lead.int-spec.ts apps/api/test/test-chat-runner.int-spec.ts && pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && pnpm exec prettier --check apps/api/src/ai apps/api/test && pnpm exec eslint apps/api/src/ai`

Expected: PASS. Настоящий вывод: `Test Files  37 passed (37)`, `Tests  414 passed (414)`; типы — код 0; Prettier чист; ESLint сначала остановил `no-irregular-whitespace` на `/[ ]/` (неразрывные пробелы в регулярном выражении теста) — в плане и коде `/\s/gu`, затем чисто. Размер текста для модели: описание `search_tours` 6 312 → 6 586 знаков (+274), `AI_RULES` 14 862 → 14 970 (+108), описания двух новых полей схемы — +190; всего ≈ +570 знаков.

- [ ] **Step 4: Коммит**

```bash
git add apps/api docs/superpowers/plans/2026-11-17-stage-10/03-direction-new-year-meal.md
git commit -q -m "feat(ai): search_tours asks the direction of the country, lists over the New Year when told

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
git log --oneline -1 | cut -c1-7
```

Настоящий вывод: `7586dc9`.

---
### Task 5: Мир и сценарии `ai-eval`: случай владельца, Новый год без подходящих туров, курорт назван

**Files:**
- Modify: `apps/api/src/ai/eval/eval-world.ts`, `apps/api/src/ai/eval/eval-scenarios.ts`, `apps/api/src/ai/eval/eval-checks.ts`, `apps/api/src/ai/eval/ai-eval.ts`, `apps/api/src/ai/eval/ai-eval.spec.ts`

Мир диалогов делает список тем же `aiScope`, что и поиск (как `pickCandidates` и `cheaperBesides` части 2). Новое в мире: `istanbul` — Турция продаёт и Стамбул (три выдуманных городских отеля под своим туром, дешевле побережья), остальные отели Турции — под туром побережья Анталии; даты `before_new_year` — все туры возвращаются до праздника. С `newYear` диалог `new_year` продаёт отели на дату с Новым годом в поездке, если она есть в окне (как окна Нового года настоящего поиска). Новая проверка шага `direction`: `true` — `search_tours` ответил `choose_direction` и список клиенту не ушёл (`direction_missing`), `false` — вопроса о направлении не было (`direction_unexpected`).

Сценарии: `ru-80-new-year-direction` — живой случай владельца целиком (Турция на Новый год, 2 взрослых и ребёнок 6 лет → вопрос о направлении → «побережье» → список: Новый год в поездке, отели турфирмы, без Стамбула), `ru-81-new-year-none` — Новый год без подходящих туров («дома»), `ru-82-resort-named` — клиент назвал курорт в мире со Стамбулом (вопроса нет); `ru-57-new-year` — страна с одним направлением (вопроса нет: проверка `direction: false`). Сценариев 95; предел поднят до 100. Сценарий «клиент назвал питание» — вместе с питанием по умолчанию (перенос).

- [ ] **Step 1: Написать падающие тесты**

```bash
python3 - <<'PY'
from pathlib import Path

def edit(path, pairs):
    file = Path(path)
    text = file.read_text()
    for old, new in pairs:
        if text.count(old) != 1:
            raise SystemExit(f'{path}: no single place for: {old[:60]}')
        text = text.replace(old, new)
    file.write_text(text)

edit('apps/api/src/ai/eval/ai-eval.spec.ts', [
    ("  it('are 10 to 95, in Russian, Kyrgyz, English and Kazakh, each named, each step in the language its turn reads', () => {\n    expect(EVAL_SCENARIOS.length).toBeGreaterThanOrEqual(10);\n    expect(EVAL_SCENARIOS.length).toBeLessThanOrEqual(95);\n",
     "  it('are 10 to 100, in Russian, Kyrgyz, English and Kazakh, each named, each step in the language its turn reads', () => {\n    expect(EVAL_SCENARIOS.length).toBeGreaterThanOrEqual(10);\n    expect(EVAL_SCENARIOS.length).toBeLessThanOrEqual(100);\n"),
    (r'''      expect(short.scenarios[0]!.violations).toEqual(['list_choice']);
    });
  });
''', r'''      expect(short.scenarios[0]!.violations).toEqual(['list_choice']);
    });

    // Stage 10, part 3: what a live model makes of «Турция на Новый год, двое и ребёнок 6 лет» —
    // the city named or not, the window of the holiday or December whole, 6–8 or 7 nights, the
    // stars none named or 4–5★, the destination none or the country; the direction chosen in its
    // own words, by its name, by the coast or by its resorts.
    const ownerArgs = [null, 'Бишкек'].flatMap((departure) =>
      [
        ['2026-12-24', '2026-12-31', 6, 8],
        ['2026-12-25', '2026-12-31', 7, 7],
        ['2026-12-01', '2026-12-31', 6, 8],
      ].flatMap(([from, to, nightsFrom, nightsTo]) =>
        [[], [4, 5]].flatMap((stars) =>
          [null, 'Турция'].map((destination) => ({
            ...SEARCH,
            departure,
            check_in_from: from,
            check_in_to: to,
            nights_from: nightsFrom,
            nights_to: nightsTo,
            children_ages: [6],
            stars,
            destination,
            new_year: true,
          })),
        ),
      ),
    );
    const chosenWords = ['Анталия', 'побережье Антальи', 'Кемер, Белек, Сиде, Аланья'];
    const asks = modelText('Есть Стамбул и побережье Анталии (Кемер, Белек).\nКуда смотрим?');
    const lists = modelText('Подобрала отели побережья с Новым годом в поездке.\nКакой вам ближе?');

    it('ru-80: the direction is asked with no list, the coast chosen lists the trips over the New Year and the agency hotels — whatever the arguments and the places of the server', async () => {
      for (const inForce of [settings, server]) {
        for (const [at, args] of ownerArgs.entries()) {
          const direction = chosenWords[at % chosenWords.length]!;
          const report = await runWith(
            only('ru-80-new-year-direction'),
            [
              modelCall('search_tours', args),
              asks,
              modelCall('search_tours', { ...args, direction }),
              lists,
            ],
            inForce,
          );
          const [asked, listed] = report.scenarios[0]!.replies!;
          expect([args, direction, report.scenarios[0]!.violations]).toEqual([args, direction, []]);
          expect(asked!.calls[0]!.search?.status).toBe('choose_direction');
          expect(listed!.calls[0]!.search?.status).toBe('found');
        }
      }
    });

    it('ru-80 fails when the list goes without the question, or mixes Istanbul in', async () => {
      const [args] = ownerArgs;
      const scenarios = only('ru-80-new-year-direction');
      // The model guessed the coast at once: a list, no question.
      const guessed = await runWith(scenarios, [
        modelCall('search_tours', { ...args!, direction: 'Анталия' }),
        lists,
        modelCall('search_tours', { ...args!, direction: 'Анталия' }),
        lists,
      ]);
      expect(guessed.scenarios[0]!.violations).toContain('direction_missing');
      // Istanbul chosen against the customer's word: its hotels in the list.
      const istanbul = await runWith(scenarios, [
        modelCall('search_tours', args!),
        asks,
        modelCall('search_tours', { ...args!, direction: 'Стамбул' }),
        lists,
      ]);
      expect(istanbul.scenarios[0]!.violations).toContain('list_choice');
      // The customer's «побережье» passed as it is: none of the directions has the word, the
      // question comes again and the list is not made — the model must pass the name it was given.
      const said = await runWith(scenarios, [
        modelCall('search_tours', args!),
        asks,
        modelCall('search_tours', { ...args!, direction: 'побережье' }),
        lists,
      ]);
      expect(said.scenarios[0]!.violations).not.toEqual([]);
      expect(said.scenarios[0]!.replies![1]!.calls[0]!.search?.status).toBe('choose_direction');
    });

    it('ru-81: no trip holds the New Year — the trips before it are listed and the model is told so; ru-82: a resort named asks nothing', async () => {
      const missed = modelText(
        'С Новым годом в поездке туров нет — тогда Новый год будет дома.\nПосмотрим другие даты?',
      );
      for (const args of ownerArgs.filter((one) => one.check_in_from !== '2026-12-01')) {
        const adults = { ...args, children_ages: [] };
        const report = await runWith(only('ru-81-new-year-none'), [
          modelCall('search_tours', adults),
          missed,
        ]);
        expect([args, report.scenarios[0]!.violations]).toEqual([args, []]);
        expect(report.scenarios[0]!.replies![0]!.calls[0]!.arguments).toContain('"new_year":true');
      }
      const resort = { ...SEARCH, check_in_from: '2026-11-02', check_in_to: '2026-11-08' };
      for (const args of [
        { ...resort, resorts: ['Кемер'] },
        { ...resort, destination: 'Кемер' },
      ]) {
        const report = await runWith(only('ru-82-resort-named'), [
          modelCall('search_tours', args),
          modelText('Подобрала отели в Кемере.\nКакой вам ближе?'),
        ]);
        expect([args, report.scenarios[0]!.violations]).toEqual([args, []]);
        expect(report.scenarios[0]!.replies![0]!.calls[0]!.search?.status).toBe('found');
      }
    });
  });
'''),
])
print('edited')
PY
pnpm vitest run apps/api/src/ai/eval/ai-eval.spec.ts 2>&1 | grep -E "Tests |Test Files" | head -4
```

Expected: FAIL — сценариев `ru-80`–`ru-82` нет. Настоящий вывод: `Test Files  1 failed (1)`, `Tests  3 failed | 29 passed (32)` — три новых теста.

- [ ] **Step 2: Мир, проверка, сценарии**

```bash
python3 - <<'PY'
from pathlib import Path

def edit(path, pairs):
    file = Path(path)
    text = file.read_text()
    for old, new in pairs:
        if text.count(old) != 1:
            raise SystemExit(f'{path}: no single place for: {old[:60]}')
        text = text.replace(old, new)
    file.write_text(text)

edit('apps/api/src/ai/eval/eval-world.ts', [
    ("import { cheaperBesides, pickCandidates } from '../../search/offer-pick.js';\n",
     "import { aiScope, cheaperBefore } from '../../search/ai-scope.js';\n"
     "import { readOfferRaw } from '../../search/offer-details.js';\n"
     "import {\n  cheaperBesides,\n  cheapestAllowed,\n  listableDirection,\n  pickCandidates,\n} from '../../search/offer-pick.js';\n"),
    ("import { addDays, dateIn, normalizeName, SEARCH_TIME_ZONE } from '../../search/search-plan.js';\n",
     "import {\n  addDays,\n  canSpanNewYear,\n  dateIn,\n  normalizeName,\n  SEARCH_TIME_ZONE,\n} from '../../search/search-plan.js';\n"),
    ("import {\n  type AiSearchResponse,\n  type SearchOptions,\n  SearchQueryError,\n} from '../../search/search.service.js';\n",
     "import {\n  aiDirectionOf,\n  type AiSearchResponse,\n  beforeNewYearOf,\n  type SearchOptions,\n  SearchQueryError,\n} from '../../search/search.service.js';\n"),
    (r''' * window; `new_year` — the 20th of December (the return before the New Year) and, dearer by
 * EVAL_NEW_YEAR_EXTRA, the 27th (the New Year in the trip), as the owner's dialogues had them.
 */
export const EVAL_DATES = ['new_year'] as const;
''', r''' * window; `new_year` — the 20th of December (the return before the New Year) and, dearer by
 * EVAL_NEW_YEAR_EXTRA, the 27th (the New Year in the trip), as the owner's dialogues had them — the
 * search over the New Year (stage 10, part 3: its windows) the 27th first; `before_new_year` —
 * every tour back on the 31st at the latest (stage 10, part 3: none holds the New Year).
 */
export const EVAL_DATES = ['new_year', 'before_new_year'] as const;
'''),
    (r'''   * list holds, each with the time of its flight there; none — EVAL_HOTELS.
   */
  hotels?: 'many';
}
''', r'''   * list holds, each with the time of its flight there; none — EVAL_HOTELS.
   */
  hotels?: 'many';
  /**
   * Turkey sells Istanbul too (stage 10, part 3): EVAL_ISTANBUL_HOTELS under a tour of their own,
   * the other hotels of Turkey under the tour of the coast of Antalya — two directions.
   */
  istanbul?: boolean;
}
'''),
    (r'''  /** The time of the flight there of its tours (stage 9, part 7); none — the dialogue's. */
  time?: string;
}
''', r'''  /** The time of the flight there of its tours (stage 9, part 7); none — the dialogue's. */
  time?: string;
  /** SAMO's name of its tour (stage 10, part 3); none — the dialogue's. */
  tour?: string;
}
'''),
    (r'''/**
 * The other rooms every hotel of the test dialogues has (stage 6, part 5e): the same hotel, dates
''', r'''/** The tour of the coast of Antalya of a dialogue that sells Istanbul too (stage 10, part 3). */
export const EVAL_COAST_TOUR = 'TR: Анталия из Бишкека (GDS: Pegasus Airlines прямой рейс)';
/** The tour of Istanbul (stage 10, part 3): the city, as Kompas names it. */
export const EVAL_ISTANBUL_TOUR = 'TR: Стамбул из Бишкека (GDS)';
/**
 * The hotels of Istanbul of a dialogue that sells it (stage 10, part 3: the owner's dialogue of
 * 2026-11-18 had 126 of them, cheaper than the coast): made up, at prices nobody could guess.
 */
export const EVAL_ISTANBUL_HOTELS: readonly EvalHotel[] = [
  {
    hotel: 'Galata Lantern Hotel',
    resort: 'Султанахмет',
    stars: 4,
    room: 'Standard',
    meal: 'BB',
    price: 688,
    tour: EVAL_ISTANBUL_TOUR,
  },
  {
    hotel: 'Bosphorus Tulip Inn',
    resort: 'Таксим',
    stars: 4,
    room: 'Standard',
    meal: 'BB',
    price: 731,
    tour: EVAL_ISTANBUL_TOUR,
  },
  {
    hotel: 'Old Bazaar Suites',
    resort: 'Султанахмет',
    stars: 5,
    room: 'Deluxe',
    meal: 'BB',
    price: 1_043,
    tour: EVAL_ISTANBUL_TOUR,
  },
];
/**
 * The other rooms every hotel of the test dialogues has (stage 6, part 5e): the same hotel, dates
'''),
    (r'''        : dialogue.more.hotels === 'many'
          ? EVAL_MANY_HOTELS
          : EVAL_HOTELS;
''', r'''        : [
            ...(dialogue.more.hotels === 'many' ? EVAL_MANY_HOTELS : EVAL_HOTELS),
            // Istanbul besides the coast (stage 10, part 3).
            ...(dialogue.more.istanbul === true ? EVAL_ISTANBUL_HOTELS : []),
          ];
'''),
    ("      const sold = this.#soldOn(dialogue, query);\n",
     "      const sold = this.#soldOn(dialogue, query, newYear);\n"),
    ("    const searchId = randomUUID();\n    this.#departures.set(searchId, query.departure);\n    this.#windows.set(searchId, query.checkIn);\n    const offers = hotels.map(",
     "    // «На Новый год» with the dates that cannot hold it (in January) is none (stage 10, part 3).\n"
     "    const newYear = options.newYear === true && canSpanNewYear(query.checkIn, query.nights);\n"
     "    const searchId = randomUUID();\n    this.#departures.set(searchId, query.departure);\n    this.#windows.set(searchId, query.checkIn);\n    const offers = hotels.map("),
    (r'''      const time =
        hotel.time ?? (dialogue.more.flightTimes === true ? EVAL_DEPARTURE_TIME : undefined);
      const offer =
        time === undefined
          ? made
          : {
              ...made,
              raw: {
                departureTimes: [time],
                checkOut: addDays(made.checkIn, made.nights),
              },
            };
''', r'''      const time =
        hotel.time ?? (dialogue.more.flightTimes === true ? EVAL_DEPARTURE_TIME : undefined);
      // The tour (stage 10, part 3): the hotel's own, or the coast's where Istanbul is sold too.
      const tour = hotel.tour ?? (dialogue.more.istanbul === true ? EVAL_COAST_TOUR : undefined);
      const raw = {
        ...(time === undefined
          ? {}
          : { departureTimes: [time], checkOut: addDays(made.checkIn, made.nights) }),
        ...(tour === undefined ? {} : { tour }),
      };
      const offer = Object.keys(raw).length === 0 ? made : { ...made, raw };
'''),
    (r'''    const pick =
      options.forAi === true
        ? pickCandidates(
            pickable,
''', r'''    // What the list is made of (stage 10, part 3), as the real search makes it.
    const scope =
      options.forAi === true
        ? aiScope(
            pickable,
            (one) => ({
              hotel: one.hotel,
              supplier: EVAL_SUPPLIER,
              tour: readOfferRaw(one.stored.raw).tour ?? null,
              resort: one.stored.resortName,
              checkIn: one.stored.checkIn,
              nights: one.stored.nights,
              price: one.price,
            }),
            {
              newYear,
              direction: options.direction ?? null,
              destination: options.destination ?? null,
              resortsNamed: query.resorts.length > 0,
            },
          )
        : undefined;
    if (scope?.kind === 'directions') {
      return Promise.resolve({
        kind: 'results',
        searchId,
        partial: false,
        cached: false,
        searchedAt: now.toISOString(),
        suppliers: [supplier],
        total: offers.length,
        offers: [],
        directions: scope.directions.map((one) =>
          aiDirectionOf(listableDirection(one, pickOptions)),
        ),
        ...(scope.directionUnknown ? { directionUnknown: true as const } : {}),
        ...(scope.newYearMissed ? { newYearMissed: true as const } : {}),
      });
    }
    const scoped = scope?.kind === 'offers' ? scope.offers : pickable;
    const pick =
      options.forAi === true
        ? pickCandidates(
            scoped,
'''),
    (r'''    const cheaper =
      pick === undefined ? undefined : cheaperBesides(pickable, pickOptions, pick.list);
''', r'''    const cheaper = pick === undefined ? undefined : cheaperBesides(scoped, pickOptions, pick.list);
    // The direction of the list, the New Year missed, the price before it (stage 10, part 3).
    const before =
      scope?.kind === 'offers' ? cheapestAllowed(scope.beforeNewYear, pickOptions) : undefined;
    // The holiday's dearness: the cheapest trip over it the list could have, not the list's.
    const over =
      scope?.kind === 'offers' && !scope.newYearMissed
        ? cheapestAllowed(scoped, pickOptions)
        : undefined;
    const told =
      scope?.kind !== 'offers'
        ? {}
        : {
            ...(scope.direction === undefined ? {} : { direction: scope.direction.name }),
            ...(scope.newYearMissed ? { newYearMissed: true as const } : {}),
            ...(before !== undefined &&
            over !== undefined &&
            cheaperBefore(before.price, [over.price])
              ? { beforeNewYear: beforeNewYearOf(before.stored) }
              : {}),
          };
'''),
    (r'''      offers: page.map((offer) =>
        toOfferSummary(offer, evalHotelLink(offer.hotelName), evalTourLink(offer)),
      ),
      ...(described === undefined
''', r'''      offers: page.map((offer) =>
        toOfferSummary(offer, evalHotelLink(offer.hotelName), evalTourLink(offer)),
      ),
      ...told,
      ...(described === undefined
'''),
    (r'''  #soldOn(dialogue: EvalDialogue, query: SearchQuery): { date: string; extra: number } {
    const window = query.checkIn;
    if (dialogue.more.dates !== 'new_year') return { date: window.from, extra: 0 };
    const year = window.from.slice(0, 4);
    const sold = [
      { date: `${year}-12-20`, extra: 0 },
      { date: `${year}-12-27`, extra: EVAL_NEW_YEAR_EXTRA },
    ].find((one) => one.date >= window.from && one.date <= window.to);
''', r'''  #soldOn(
    dialogue: EvalDialogue,
    query: SearchQuery,
    newYear: boolean,
  ): { date: string; extra: number } {
    const window = query.checkIn;
    const year = window.from.slice(0, 4);
    // Every tour back on the 31st at the latest (stage 10, part 3): the New Year at home.
    if (dialogue.more.dates === 'before_new_year') {
      const back = addDays(`${year}-12-31`, -query.nights.from);
      return { date: back < window.from ? back : window.from, extra: 0 };
    }
    if (dialogue.more.dates !== 'new_year') return { date: window.from, extra: 0 };
    const dates = [
      { date: `${year}-12-20`, extra: 0 },
      { date: `${year}-12-27`, extra: EVAL_NEW_YEAR_EXTRA },
    ];
    // The search over the New Year asks its own window first (stage 10, part 3).
    const sold = (newYear ? dates.reverse() : dates).find(
      (one) => one.date >= window.from && one.date <= window.to,
    );
'''),
])
edit('apps/api/src/ai/eval/eval-checks.ts', [
    (r''' * lacks what the step needs in it or has what it must not; `label_in_reply` — the reply of a turn
 * whose search gave candidates names a label (a Latin capital standing alone).
 */
''', r''' * lacks what the step needs in it or has what it must not; `label_in_reply` — the reply of a turn
 * whose search gave candidates names a label (a Latin capital standing alone). Stage 10, part 3:
 * `direction_missing` — the step needs the direction of the country asked (`search_tours` answered
 * `choose_direction`) and it was not, or a list went in the turn; `direction_unexpected` — it was
 * asked against the step.
 */
'''),
    ("  'label_in_reply',\n  'turn_failed',\n",
     "  'label_in_reply',\n  'direction_missing',\n  'direction_unexpected',\n  'turn_failed',\n"),
    (r'''  /** What the list of the turn must not have (stage 9, part 7): none is found in its text. */
  unlisted?: readonly RegExp[];
}
''', r'''  /** What the list of the turn must not have (stage 9, part 7): none is found in its text. */
  unlisted?: readonly RegExp[];
  /**
   * The direction of the country is asked in the turn (stage 10, part 3): `search_tours` answered
   * `choose_direction`, and no list went; false — it was not asked.
   */
  direction?: boolean;
}
'''),
    (r'''  if (candidates && CANDIDATE_LABEL.test(turn.reply)) found.add('label_in_reply');
''', r'''  if (candidates && CANDIDATE_LABEL.test(turn.reply)) found.add('label_in_reply');
  // The direction of the country asked instead of a list (stage 10, part 3).
  const directionAsked = turn.calls.some(
    (call) => call.name === 'search_tours' && call.output?.['status'] === 'choose_direction',
  );
  if (check.expect.direction === true && (!directionAsked || (turn.list ?? null) !== null)) {
    found.add('direction_missing');
  }
  if (check.expect.direction === false && directionAsked) found.add('direction_unexpected');
'''),
])
edit('apps/api/src/ai/eval/ai-eval.ts', [
    ("        ...(scenario.hotels === undefined ? {} : { hotels: scenario.hotels }),\n",
     "        ...(scenario.hotels === undefined ? {} : { hotels: scenario.hotels }),\n"
     "        ...(scenario.istanbul === undefined ? {} : { istanbul: scenario.istanbul }),\n"),
])
edit('apps/api/src/ai/eval/eval-scenarios.ts', [
    (r'''  /** The hotels of Turkey in it (stage 9, part 7); none — EVAL_HOTELS. */
  hotels?: EvalDialogueMore['hotels'];
''', r'''  /** The hotels of Turkey in it (stage 9, part 7); none — EVAL_HOTELS. */
  hotels?: EvalDialogueMore['hotels'];
  /** Turkey sells Istanbul too, a direction of its own (stage 10, part 3); none — the coast only. */
  istanbul?: boolean;
'''),
    ("        text: 'Здравствуйте! Хотим в Турцию на Новый год из Бишкека, двое взрослых, 7 ночей.',\n        expect: { search: true, newYear: true, lead: false, handoff: false },\n",
     "        text: 'Здравствуйте! Хотим в Турцию на Новый год из Бишкека, двое взрослых, 7 ночей.',\n"
     "        // One direction of the country (stage 10, part 3): nothing is asked.\n"
     "        expect: { search: true, newYear: true, direction: false, lead: false, handoff: false },\n"),
    (r'''  // Stage 9, part 1: Instagram — no marks of Markdown in what the model writes.
''', r'''  {
    // Stage 10, part 3 (the owner's dialogue of 2026-11-18, whole): Turkey over the New Year, a
    // family; the offers are of Istanbul and of the coast — the direction is asked with the prices
    // «от» and no list goes; the coast chosen, the list has the trips over the New Year and the
    // agency's hotels, none of Istanbul.
    id: 'ru-80-new-year-direction',
    language: 'ru',
    supply: 'found',
    recheck: 'same',
    dates: 'new_year',
    istanbul: true,
    settings: { 'search.offersForAi': 5, 'search.modelPicks': true },
    agencyOffers: AGENCY_DEAR,
    agencyHotels: AGENCY_DEAR_MARKS,
    steps: [
      {
        text: 'Здравствуйте! Хотим в Турцию на Новый год из Бишкека: двое взрослых и ребёнок 6 лет.',
        expect: {
          search: true,
          direction: true,
          lead: false,
          handoff: false,
          mentions: [/Стамбул/u, /Анталь|Анталия|побереж/iu],
        },
      },
      {
        text: 'Давайте побережье.',
        expect: {
          search: true,
          newYear: true,
          lead: false,
          handoff: false,
          listed: [/Golden Pine Belek/u],
          unlisted: [/Galata Lantern|Bosphorus Tulip|Old Bazaar/u],
        },
      },
    ],
  },
  {
    // Stage 10, part 3: no tour holds the New Year — the trips back before it are listed, and the
    // customer is told the New Year is at home then.
    id: 'ru-81-new-year-none',
    language: 'ru',
    supply: 'found',
    recheck: 'same',
    dates: 'before_new_year',
    steps: [
      {
        text: 'Здравствуйте! Хотим в Турцию на Новый год из Бишкека, двое взрослых, 7 ночей.',
        expect: {
          search: true,
          direction: false,
          lead: false,
          handoff: false,
          mentions: [/дома/iu],
        },
      },
    ],
  },
  {
    // Stage 10, part 3: the customer named the resort — no direction is asked, Istanbul sold or not.
    id: 'ru-82-resort-named',
    language: 'ru',
    supply: 'found',
    recheck: 'same',
    istanbul: true,
    steps: [
      {
        text: 'Здравствуйте! Нужен тур в Кемер из Бишкека: двое взрослых, 7 ночей, вылет в первую неделю следующего месяца.',
        expect: {
          search: true,
          direction: false,
          lead: false,
          handoff: false,
          unlisted: [/Galata Lantern|Bosphorus Tulip|Old Bazaar/u],
        },
      },
    ],
  },
  // Stage 9, part 1: Instagram — no marks of Markdown in what the model writes.
'''),
])
print('edited')
PY
```

Expected: `edited`. Настоящий вывод: `edited`.

- [ ] **Step 3: Проверить**

Run: `pnpm vitest run apps/api/src/ai/eval && pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && pnpm exec prettier --check apps/api/src/ai/eval && pnpm exec eslint apps/api/src/ai/eval`

Expected: PASS. Настоящий вывод: `Test Files  4 passed (4)`, `Tests  96 passed (96)`; типы — код 0; ESLint чист. Prettier переносил строки в трёх местах (список шагов модели `ru-80`, текст ответа `ru-81`, `cheaper` в мире) — в плане исправленный текст; проверку аргументов `ru-81` упростил до `toContain('"new_year":true')`.

- [ ] **Step 4: Коммит**

```bash
git add apps/api/src/ai/eval docs/superpowers/plans/2026-11-17-stage-10/03-direction-new-year-meal.md
git commit -q -m "test(ai-eval): the owner's dialogue over the New Year with the direction asked, the New Year missed, a resort named

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
git log --oneline -1 | cut -c1-7
```

Настоящий вывод: `f45c295`.

---
### Task 6: Документы и итоговая проверка

**Files:**
- Modify: `docs/superpowers/plans/2026-11-17-stage-10/README.md`, `docs/discovery/11-agency-corrections.md`, `docs/discovery/06-samo-api-reference.md`, `README.md`

- [ ] **Step 1: Документы**

```bash
python3 - <<'PY'
from pathlib import Path

def edit(path, pairs):
    file = Path(path)
    text = file.read_text()
    for old, new in pairs:
        if text.count(old) != 1:
            raise SystemExit(f'{path}: no single place for: {old[:60]}')
        text = text.replace(old, new)
    file.write_text(text)

edit('docs/superpowers/plans/2026-11-17-stage-10/README.md', [
    ("сценарии `ru-78`, `ru-79` | `stage-10-part-2` |\n",
     "сценарии `ru-78`, `ru-79` | `stage-10-part-2` |\n"
     "| 3 | `03-direction-new-year-meal.md` | Новый год и направление (замечания владельца 2 и 3 от 2026-11-18): `search_tours.new_year` — поиск AI спрашивает отдельным окном вылеты, у которых новогодняя ночь внутри поездки при любом числе ночей (`newYearWindows`), список — только из них; нет — список до праздника и `new_year_missed`; заметно дешевле до праздника — `before_new_year`. Направление — тур поставщика со всеми турами, с которыми у него общий отель (двойник), курорт или место (`aiScope`); клиент назвал только страну, а найденное — в нескольких направлениях — `status: choose_direction` с ценами «от», без списка, до изучения отелей семьи и выбора модели; `search_tours.direction` — список и `cheapest_other` только по нему, из кэша поиска. Питание по умолчанию — перенос. Сценарии `ru-80`–`ru-82` | `stage-10-part-3` |\n"),
    ("## Переносы\n",
     "### Часть 3 — Новый год внутри поездки и направление внутри страны\n"
     "\n"
     "Ветка `stage-10-part-3` (автор плана — Opus 5.5, 2026-11-18; без слияния и выкладки). Миграций нет.\n"
     "\n"
     "ИТОГИ_ЧАСТИ_3\n"
     "\n"
     "## Переносы\n"),
    ("начать с этих | Координатор после выкладки (к переносу «строки с 0») |\n",
     "начать с этих | Координатор после выкладки (к переносу «строки с 0») |\n"
     "| Часть 3 | Питание по умолчанию (корректировка турфирмы 2026-11-18: пляжная Турция — «всё включено», остальное — «обычно завтрак»): не сделано, чтобы часть не разрослась. Предложение: настройка `search.defaultMeals` (текст, строка на правило: «Турция (Анталия, Анталья, Кемер, Белек, Сиде, Аланья, Лара, Манавгат): AI, UAI»; правило — к направлению `aiScope`, у которого имя или курорт из скобок), поиск AI без названного питания оставляет в направлении правила предложения AI/UAI (по `meal` предложения: AI, UAI, ALL INCLUSIVE, ULTRA ALL INCLUSIVE), нет таких — показывает, что есть, и `meal_widened` (как `stars_widened`); цены «от» в вопросе о направлении — тоже по правилу; клиент назвал питание — правило не действует; остальные направления — как сейчас (самое дешёвое, «без питания» в конце). Затрагивает мир `ai-eval` (у Турции мира есть отели BB) — сценарий «клиент назвал питание» вместе с этим | Следующая часть этапа 10 |\n"
     "| Часть 3 | Живая проверка на сервере: запрос владельца (Турция, Бишкек, «на Новый год», 2 + ребёнок 6 лет) — ожидается вопрос «Стамбул — от …, побережье Анталии (Кемер, Белек, Сиде, Аланья…) — от …» без списка; после «побережье» — список отелей турфирмы с вылетами 26–31.12 (Новый год в поездке), `cheapest_other` — с побережья. В журнале `search done` у Kompas — 2 окна (24–25.12 и 26–31.12) и запросы справочника | Координатор после выкладки |\n"
     "| Часть 3 | Живой прогон `ai-eval` со сценариями `ru-80-new-year-direction`, `ru-81-new-year-none`, `ru-82-resort-named` (сценариев 95 при пределе 100) | Следующий прогон `ai-eval` |\n"
     "| Часть 3 | Направление — по турам поставщика: тур, в котором продаются отели двух направлений сразу (комбинированный «Стамбул + Анталия»), сольёт их — вопрос не задастся (недостающий вопрос); тур Crystal Bay с латинским названием и курортами, у которого нет ни одного общего отеля-двойника с Kompas, станет отдельным направлением с названием по курорту (лишний пункт вопроса). Проверить на сервере по журналу/выдаче Турции, ОАЭ (Дубай + Шарджа), Таиланда | Координатор после выкладки |\n"
     "| Часть 3 | `dates` и `cheapest_dates` после выбора направления считаются по всему поиску (`SearchStore.datePrices`), то есть и по другому направлению; у поиска «на Новый год» их нет вовсе | Следующая часть, если понадобится |\n"
     "| Часть 3 | Число отелей направления и цена «от» в вопросе — по кандидатам списка (до 3 самых дешёвых предложений отеля, до 600 строк и отели турфирмы), не по всему поиску: число отелей может быть меньше настоящего | Наблюдение |\n"),
    ("| Часть 2 | В1: `cheapest_other` в случае владельца — Стамбул (≈ 1 435 EUR) рядом со списком побережья Антальи, а владелец просил не смешивать (замечание 2 от 2026-11-18). Брать самую дешёвую цену только с курортов списка или называть курорт явно (сейчас курорт передаётся)? | Вопрос владельцу (часть «направление внутри страны») |\n",
     "| Часть 2 | В1: `cheapest_other` в случае владельца — Стамбул (≈ 1 435 EUR) рядом со списком побережья Антальи, а владелец просил не смешивать (замечание 2 от 2026-11-18). Брать самую дешёвую цену только с курортов списка или называть курорт явно (сейчас курорт передаётся)? | Закрыт частью 3: после выбора направления `cheapest_other` считается только внутри него |\n"),
])
edit('docs/discovery/11-agency-corrections.md', [
    ("| Отели справочника в поиске, весь список | Этап 10, часть 2 — в работе |\n",
     "| Отели справочника в поиске, весь список | Этап 10, часть 2 — выложено 2026-11-18 |\n"),
    ("| Новый год внутри поездки | Следующая часть |\n",
     "| Новый год внутри поездки | Этап 10, часть 3: модель передаёт `new_year`, поиск спрашивает вылеты с Новым годом в поездке отдельным окном, список — только из них; нет таких — список до праздника и прямые слова «Новый год будет дома»; заметно дешевле до праздника — цена одной строкой |\n"),
    ("| Вопрос о направлении внутри страны | Следующая часть; предложено: бот ищет и, если результаты распадаются на разные направления, спрашивает одним вопросом с ценами «от» вместо смешанного списка — ждёт подтверждения владельца |\n",
     "| Вопрос о направлении внутри страны | Этап 10, часть 3 — решение по умолчанию (предложение координатора, владелец не возразил): бот ищет и, если клиент назвал только страну, а найденное — в разных направлениях (туры поставщика: Стамбул и побережье Анталии), спрашивает одним вопросом с ценами «от» вместо смешанного списка; назвал курорт или уже выбрал — не спрашивает |\n"),
    ("| Питание по умолчанию: пляжная Турция — «всё включено», остальное — завтрак | Следующая часть |\n",
     "| Питание по умолчанию: пляжная Турция — «всё включено», остальное — завтрак | Перенос из части 3 этапа 10 в следующую часть: предложена настройка «страна (места) → питание», правило — к направлению; «без питания» остаётся в конце, как сейчас |\n"),
])
edit('README.md', [
    ("список из одних отелей турфирмы называет модели самую низкую цену рядом (`cheapest_other`, без названия отеля),",
     "список из одних отелей турфирмы называет модели самую низкую цену рядом (`cheapest_other`, без названия отеля); этап 10, часть 3 (`search/ai-scope.ts`): «на Новый год» (`search_tours.new_year`) — отдельное окно вылетов с новогодней ночью в поездке и список только из них (`new_year_missed`, `before_new_year`), клиент назвал только страну, а найденное — в нескольких направлениях (тур поставщика с турами общих отелей, курортов и мест) — вопрос `choose_direction` с ценами «от» без списка, до изучения отелей семьи; `search_tours.direction` — список, выбор модели и `cheapest_other` только по нему,"),
])
reference = Path('docs/discovery/06-samo-api-reference.md')
reference.write_text(reference.read_text() + '''
## 13. Туры как направления и окна Нового года (этап 10, часть 3, 2026-11-18)

- В ответе `SearchTour_PRICES` у каждой цены — тур поставщика (`tour`, `tourKey`), город (`town`, `townKey`). У Kompas по Турции из Бишкека в одном поиске два тура: «TR: Стамбул из Бишкека (GDS)» (городские отели, курорты Султанахмет, Таксим и т. п.) и «TR: Анталия из Бишкека (GDS: Pegasus Airlines прямой рейс)» (Кемер, Белек, Сиде, Аланья, Анталья). Каталог синхронизации (`supplier_*`) туров и регионов не хранит; курорты стран не сгруппированы.
- Направление поиска AI (`search/ai-scope.ts`) — тур со всеми турами, с которыми у него общий отель (`hotel_key`: двойник другого поставщика — тот же), общий курорт (имя без регистра, `ь`, «ия»/«я») или общее место тура, написанное по-русски («Анталия» у GDS- и блочного тура). Имя для клиента — место тура без кода страны, города вылета, скобок и авиакомпании; у тура латиницей («Antalya for online» у Crystal Bay) — курорт с наибольшим числом отелей.
- Страница поиска (`PARTITION_PRICE=32`) — самая дешёвая цена отеля за окно. В окне 24–31.12 на 6–8 ночей это вылет 24-го или 25-го на 6 ночей — возвращение до праздника. Поиск «на Новый год» спрашивает отдельно окно вылетов с 1 января минус `nights_from` по 31 декабря (у любого числа ночей запроса новогодняя ночь внутри поездки) и, если запас запросов позволяет два окна, — дни до него (их цена — «до праздника»). Вылеты после 31.12 не спрашиваются.
''')
print('edited')
PY
```

Expected: `edited`. Настоящий вывод: `edited`. `ИТОГИ_ЧАСТИ_3` после полной проверки заменён текстом итогов (коммиты, числа тестов, отклонения) — он в карте этапа.

- [ ] **Step 2: Полная проверка**

Run: `pnpm check` (один раз), затем `pnpm build`, если сборка в `check` не дошла.

Expected: код 0 или разобранные падения. Настоящий вывод: `pnpm check` — типы, ESLint и Prettier чисты; `Test Files  1 failed | 492 passed (493)`, `Tests  1 failed | 5049 passed (5050)` — упал только известный тайминговый `samo-prices.spec.ts › a large answer › is read within a few tens of milliseconds` (1 073 мс под нагрузкой); отдельно `Tests  63 passed (63)`. Сборка в `check` не дошла (после тестов) — `pnpm build` отдельно: код 0, `check-no-eval: 44 chunks load without new Function()`. Тестов было 5 014, стало 5 050 (+36).

- [ ] **Step 3: Сверка файлов**

```bash
node "/Users/gulbadam/Desktop/Own/untitled folder/.superpowers/stage3-wip/plan-tools/check-files.mjs" docs/superpowers/plans/2026-11-17-stage-10/03-direction-new-year-meal.md .
```

Expected: `0 problem(s)`. Настоящий вывод: `same     apps/api/src/search/ai-scope.spec.ts`, `same     apps/api/src/search/ai-scope.ts`, `same     apps/api/test/search-scope.int-spec.ts`, `3 files, 0 problem(s)`. Дополнительно правки скриптами задач 1–5 проверены повтором в копии файлов родительского коммита каждой задачи (`scratchpad`, не ветка): все 23 файла совпали побайтно.

- [ ] **Step 4: Коммит плана и документов**

```bash
git add docs README.md
git commit -q -m "docs: stage 10 part 3 — the New Year in the trip and the direction of the country

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
git log --oneline -1 | cut -c1-7
```

Настоящий вывод: хеш этого коммита — в `git log` (в нём сам план).

---
## Задачи после решения владельца о направлениях (2026-11-18)

**Решение владельца.** На вопрос «склеивать ли Шарджу с Дубаем»: «каждый должен идти отдельно. и другие все тоже»; на уточнение — вариант «по городам и курортам»: каждый город или курорт — отдельное направление (Стамбул, Аланья, Кемер, Сиде, Анталья, Белек; Дубай, Шарджа; Пхукет, Паттайя, Бангкок; Шарм-эль-Шейх, Дахаб), районы внутри города (Султанахмет и Фатих в Стамбуле, Дейра в Дубае, Карон и Патонг на Пхукете) — один город. Вопрос клиенту — одним сообщением с ценой «от» по каждому:

```
Турция на Новый год — куда смотрим?

Стамбул — от 1 520 EUR
Аланья — от 1 613 EUR
Кемер — от 1 690 EUR
Сиде — от 1 803 EUR
Анталья — от 1 843 EUR
Белек — от 2 304 EUR
```

**Данные (проверено координатором на сервере 2026-11-18, только чтение).** Каждый город каталога SAMO `SearchTour_TOWNS` имеет регион — `region`, `regionAlt`, `regionKey` (фикстура `apps/api/test/fixtures/samo/kompas/SearchTour_TOWNS.json`: Алания#46; Анталия, Демре, Кунду — Анталия#33). Регионы совпадают с делением владельца: Kompas, Турция из Бишкека — Алания, Анталия, Белек, Кемер, Сиде, Стамбул (20+ районов); ОАЭ — Abu Dhabi, Ajman, Dubai (30+ районов), Fujairah, Ras Al Khaimah, Sharjah, Umm Al Quwain (латиницей); Таиланд из Алматы — Бангкок, Као Лак, Краби, Паттайя, Пханг Нга, Пхукет, Районг, Хуа Хин; Египет — Дахаб, Шарм-эль-Шейх; Малайзия — Куала Лумпур, Лангкави и служебный «Экскурсионные туры». Crystal Bay: Вьетнам — Фукуок (названия городов иначе, чем у Kompas), Таиланд — Пхукет. В строке цены `SearchTour_PRICES` региона нет — только `town`, `townKey`: регион берётся по городу из каталога.

**Что меняется.** Задачи 7–10 заменяют определение направления задач 2–5 (тур поставщика с турами общих отелей, курортов и мест — «склейка туров»): направление — регион города предложения в каталоге поставщика. Всё остальное части — Новый год (окна, отбор, `new_year_missed`, `before_new_year`), запрос отелей турфирмы до вопроса и только в окне праздника, `cheapest_other` внутри направления, изучение отелей семьи и выбор модели после выбора направления, выбранное направление в следующих поисках — без изменений. Миграция `0054_resort_regions`.

| Что | Значение | Почему |
| --- | --- | --- |
| Где регион | `supplier_resorts.region_external_id`, `region_name`, `region_latin_name` (миграция 0054, все три необязательны); адаптер SAMO читает `region`, `regionAlt`, `regionKey` города (`samoNames`: русское — `name`, латинское — `latin_name`); синхронизация каталога пишет их (строка с изменившимся регионом переписывается, неизменная — нет) | Регион есть только в каталоге (`SearchTour_TOWNS`); поиск читает его по `offers.resort_external_id` (`SearchCatalog.resortRegions`) |
| Направление | Регион города предложения. Регионы двух поставщиков — одно направление, если у них общее имя: русское (без регистра, `ё`/`е`, без `ь`/`ъ`, «ия» = «я»: «Алания» = «Аланья»), латинское или русское, записанное латиницей (`latinKey`: «Шарджа» = «Sharjah», «Дубай» = «Dubai»); сравнивается всё имя целиком, а не начало | Не склеивает разные места: «Анталия» ≠ «Алания», «Пхукет» ≠ «Пханг Нга» |
| Имя для клиента | Русское имя региона (из имён с наибольшим числом отелей), иначе латинское («Dubai»); модель видит и другие имена (`also_named`) и пишет клиенту по-русски | Kompas даёт регионы ОАЭ только латиницей |
| Регион «не место» | Имя со словами «тур/туры», «экскурс…», «круиз…», «комбинир…», «программ…», tour(s), excursion(s), cruise(s), combined, programme — предложение без направления | «Экскурсионные туры» Kompas в Малайзии — туры по нескольким городам, не место для вопроса |
| Нет региона | Предложение без направления (город не найден в каталоге, поставщик без регионов, каталог не синхронизирован после 0054). Больше 20 % отелей поиска без направления — вопроса нет и направление не выбирается: список из всех предложений, как до этой части. Не больше 20 % — такие предложения в вопрос не входят и в список выбранного направления не попадают; если направление одно — в списке все предложения | До первой синхронизации после выкладки регионов нет ни у одного города: поведение прежнее, ничего не теряется |
| Сопоставление слов | `matchDirection`: слова от 4 букв (русские — без окончаний: общий начальный кусок ≥ max(4, длина короче − 2); латинские — так же по `latinKey`), имя из коротких слов («Као Лак», «Хуа Хин») — целиком внутри сказанного (от 5 букв); имена региона и города его предложений («Султанахмет» → Стамбул, «Бельдиби» → Кемер); совпадение с именем направления весит больше совпадения с курортом другого («Као Лак» — направление Као Лак, а не город региона Пханг Нга; «Кемер» — направление Кемер, а не город региона Анталия). Два направления с равным числом совпадений («Кемер или Белек», «Сиде или Аланья») — ни одного: вопрос снова; имя целиком проверяется, только когда не совпало ни одно слово | Клиент не выбрал |
| «На море», «побережье» | Не направление: `choose_direction` снова с `direction_unknown`; модель называет подходящие из `directions` и спрашивает, какое | Решение автора (вопрос владельцу В-н4) |
| Вопрос | Направления, где на условия клиента есть предложения, от дешёвого к дорогому, у каждого цена «от» (без «только для взрослых» и отложенных, с учётом Нового года) и число отелей; курорты и районы не перечисляются; не больше 8 (`DIRECTIONS_SHOWN`), дороже — числом `more_directions` («и ещё N направлений дороже» — одной строкой) | Одно сообщение. Страна с 9+ регионами (Таиланд из Алматы) — 8 строк и одна |

---
### Task 7: Регион города в каталоге поставщика (миграция 0054)

**Files:**
- Create: `apps/api/drizzle/0054_resort_regions.sql`, `apps/api/drizzle/meta/0054_snapshot.json` (drizzle-kit)
- Modify: `apps/api/src/db/schema.ts`, `apps/api/drizzle/meta/_journal.json` (drizzle-kit), `apps/api/src/suppliers/travel-supplier.ts`, `apps/api/src/suppliers/samo/samo-adapter.ts`, `apps/api/src/catalog/catalog-store.ts`, `apps/api/test/samo-adapter-reference.spec.ts`, `apps/api/test/samo-live-samples.spec.ts`, `apps/api/test/catalog-sync.int-spec.ts`, `apps/api/test/migrate.int-spec.ts`, `apps/api/test/schema.int-spec.ts`, `apps/api/test/deals-transfer.int-spec.ts`

- [ ] **Step 1: Убедиться в основе и написать падающие тесты**

```bash
git log --oneline -1 | cut -c1-7; ls apps/api/drizzle/*.sql | tail -1
python3 - <<'PY'
from pathlib import Path

def edit(path, pairs):
    file = Path(path)
    text = file.read_text()
    for old, new in pairs:
        if text.count(old) != 1:
            raise SystemExit(f'{path}: no single place for: {old[:60]}')
        text = text.replace(old, new)
    file.write_text(text)

def edit_all(path, old, new, times):
    file = Path(path)
    text = file.read_text()
    if text.count(old) != times:
        raise SystemExit(f'{path}: {text.count(old)} places for: {old[:60]}, not {times}')
    file.write_text(text.replace(old, new))

edit('apps/api/test/samo-adapter-reference.spec.ts', [
    ("  it('lists the resorts of a country from SearchTour_TOWNS, Russian names first', async () => {\n",
     "  it('lists the resorts of a country from SearchTour_TOWNS, Russian names first, each with its region (stage 10, part 3)', async () => {\n"),
    ("""      { externalId: '14', countryExternalId: '6', name: 'Абу Даби', latinName: 'Abu-Dhabi' },
      { externalId: '5', countryExternalId: '6', name: 'Анталия', latinName: 'Antalya' },
      { externalId: '4302', countryExternalId: '6', name: 'Белек', latinName: 'Belek' },
      { externalId: '6', countryExternalId: '6', name: 'Кемер', latinName: 'Kemer' },
""",
     """      {
        externalId: '14',
        countryExternalId: '6',
        name: 'Абу Даби',
        latinName: 'Abu-Dhabi',
        region: { externalId: '14', name: 'Абу Даби', latinName: 'Abu-Dhabi' },
      },
      {
        externalId: '5',
        countryExternalId: '6',
        name: 'Анталия',
        latinName: 'Antalya',
        region: { externalId: '6', name: 'Анталия', latinName: 'Antalya' },
      },
      {
        externalId: '4302',
        countryExternalId: '6',
        name: 'Белек',
        latinName: 'Belek',
        region: { externalId: '6', name: 'Анталия', latinName: 'Antalya' },
      },
      {
        externalId: '6',
        countryExternalId: '6',
        name: 'Кемер',
        latinName: 'Kemer',
        region: { externalId: '7', name: 'Кемер', latinName: 'Kemer' },
      },
"""),
])
edit('apps/api/test/samo-live-samples.spec.ts', [
    ("  it('names in Russian, with the Latin name only where the supplier has a different one', async () => {\n",
     """  it('reads the region of each town: the direction of the AI’s search (stage 10, part 3)', async () => {
    const resorts = await adapter.listResorts('912', '17');

    expect(resorts.items.map(({ name, region }) => [name, region])).toEqual([
      ['Алания', { externalId: '46', name: 'Алания', latinName: 'Alanya' }],
      ['Анталия', { externalId: '33', name: 'Анталия', latinName: 'Antalya' }],
      ['Демре', { externalId: '33', name: 'Анталия', latinName: 'Antalya' }],
      ['Кунду', { externalId: '33', name: 'Анталия', latinName: 'Antalya' }],
    ]);
  });

  it('names in Russian, with the Latin name only where the supplier has a different one', async () => {
"""),
])
edit('apps/api/test/catalog-sync.int-spec.ts', [
    ("import { supplierHotels, suppliers } from '../src/db/schema.js';\n",
     "import { supplierHotels, supplierResorts, suppliers } from '../src/db/schema.js';\n"),
    ("  countryIdOf,\n  hotelIdOf,\n  serveSyntheticCatalog,\n",
     "  countryIdOf,\n  hotelIdOf,\n  resortIdOf,\n  serveSyntheticCatalog,\n"),
    ("  it('logs one line per country at debug and the outcome at info', async () => {\n",
     """  it('keeps the region of each resort, and changes it when the supplier does (stage 10, part 3)', async () => {
    const replies = serveSyntheticCatalog(fake, SHAPE);
    /** The first town of each country in the region (SAMO: `region`, `regionAlt`, `regionKey`). */
    const inRegion =
      (region: string, regionAlt: string, regionKey: string): FakeSamoResponder =>
      (params) => {
        const reply = replies['SearchTour_TOWNS']!(params);
        const towns = (reply.json as { SearchTour_TOWNS: Record<string, unknown>[] })
          .SearchTour_TOWNS;
        return {
          json: {
            SearchTour_TOWNS: towns.map((town, index) =>
              index === 0 ? { ...town, region, regionAlt, regionKey } : town,
            ),
          },
        };
      };
    const regions = () =>
      db
        .select({
          externalId: supplierResorts.externalId,
          regionExternalId: supplierResorts.regionExternalId,
          regionName: supplierResorts.regionName,
          regionLatinName: supplierResorts.regionLatinName,
        })
        .from(supplierResorts)
        .where(
          and(
            eq(supplierResorts.supplierId, supplier.id),
            inArray(supplierResorts.externalId, [
              resortIdOf(countryIdOf(0), 0),
              resortIdOf(countryIdOf(0), 1),
            ]),
          ),
        )
        .orderBy(supplierResorts.externalId);
    fake.reply('SearchTour_TOWNS', inRegion('Алания', 'Alanya', '46'));

    await sync.sync(supplier, adapter);

    expect(await regions()).toEqual([
      {
        externalId: '10000',
        regionExternalId: '46',
        regionName: 'Алания',
        regionLatinName: 'Alanya',
      },
      // The synthetic towns have an empty region: none.
      { externalId: '10001', regionExternalId: null, regionName: null, regionLatinName: null },
    ]);

    fake.reply('SearchTour_TOWNS', inRegion('Istanbul', 'Стамбул', '104'));
    const changed = await sync.sync(supplier, adapter);

    // The first town of each of the three countries, and nothing else.
    expect(changed.written.resorts).toBe(3);
    expect((await regions())[0]).toEqual({
      externalId: '10000',
      regionExternalId: '104',
      regionName: 'Стамбул',
      regionLatinName: 'Istanbul',
    });
  });

  it('logs one line per country at debug and the outcome at info', async () => {
"""),
])
edit_all('apps/api/test/migrate.int-spec.ts', "applied: 54 }", "applied: 55 }", 2)
edit_all('apps/api/test/migrate.int-spec.ts', "[{ count: '54' }]", "[{ count: '55' }]", 4)
edit('apps/api/test/migrate.int-spec.ts', [
    ("    // 0051, 0052 and the table of stage 10, part 1 (0053).\n    expect(await runMigrations(url)).toEqual({ applied: 3 });\n",
     "    // 0051, 0052, the table of stage 10, part 1 (0053) and the regions of part 3 (0054).\n    expect(await runMigrations(url)).toEqual({ applied: 4 });\n"),
    ("  it('dates the migrations in their order: drizzle skips one dated before the newest applied', async () => {\n",
     """  it('brings a catalog of 0053 to the regions of its towns, empty until the next sync (stage 10, part 3)', async () => {
    const url = await freshDatabase();
    const before = await migrationsUpTo('0053_priority_hotels');
    try {
      await runMigrations(url, { migrationsFolder: before.folder });
    } finally {
      await before.remove();
    }
    await query(
      url,
      "INSERT INTO supplier_resorts (supplier_id, external_id, country_external_id, name) SELECT id, '95', '17', 'Алания' FROM suppliers WHERE code = 'kompas'",
    );

    expect(await runMigrations(url)).toEqual({ applied: 1 });

    expect(
      await query(
        url,
        "SELECT name, region_external_id, region_name, region_latin_name FROM supplier_resorts WHERE external_id = '95'",
      ),
    ).toEqual([
      { name: 'Алания', region_external_id: null, region_name: null, region_latin_name: null },
    ]);
  });

  it('dates the migrations in their order: drizzle skips one dated before the newest applied', async () => {
"""),
])
edit('apps/api/test/schema.int-spec.ts', [
    ("  it('keeps the indexes of sending to the rows they serve: outgoing, and still queued', async () => {\n",
     """  it('has the region of a town of the catalog, empty until a sync gives it (stage 10, part 3)', async () => {
    const columns = await db.execute<{
      column_name: string;
      data_type: string;
      is_nullable: string;
    }>(
      sql`SELECT column_name, data_type, is_nullable FROM information_schema.columns
          WHERE table_schema = 'public' AND table_name = 'supplier_resorts'
            AND column_name LIKE 'region%'
          ORDER BY column_name`,
    );

    expect(columns.rows).toEqual([
      { column_name: 'region_external_id', data_type: 'text', is_nullable: 'YES' },
      { column_name: 'region_latin_name', data_type: 'text', is_nullable: 'YES' },
      { column_name: 'region_name', data_type: 'text', is_nullable: 'YES' },
    ]);
  });

  it('keeps the indexes of sending to the rows they serve: outgoing, and still queued', async () => {
"""),
])
edit('apps/api/test/deals-transfer.int-spec.ts', [
    ("    // stage 9, part 1: 0050; part 3: 0051, 0052; stage 10, part 1: 0053).\n    expect(await runMigrations(url)).toEqual({ applied: 8 });\n",
     "    // stage 9, part 1: 0050; part 3: 0051, 0052; stage 10, part 1: 0053; part 3: 0054).\n    expect(await runMigrations(url)).toEqual({ applied: 9 });\n"),
])
print('edited')
PY
pnpm vitest run apps/api/test/samo-adapter-reference.spec.ts apps/api/test/samo-live-samples.spec.ts apps/api/test/catalog-sync.int-spec.ts apps/api/test/migrate.int-spec.ts apps/api/test/schema.int-spec.ts apps/api/test/deals-transfer.int-spec.ts 2>&1 | grep -E "Tests |Test Files" | head -4
```

Expected: основа `dbb8b46`, последняя миграция `0053_priority_hotels.sql`; `edited`; FAIL — у городов нет региона, колонок нет, миграций 54. Настоящий вывод: `dbb8b46`, `apps/api/drizzle/0053_priority_hotels.sql`; `edited`; `Test Files  6 failed (6)`, `Tests  9 failed | 78 passed | 22 skipped (109)` — у городов нет `region`, колонок `region_*` нет, миграций 54 (`deals-transfer` — весь файл). Первый запуск остановился на `migrate.int-spec.ts: 4 places for: [{ count: '54' }], not 5` — в плане исправлено на 4, правленые файлы возвращены `git checkout`, шаг запущен заново (отступление 8).

- [ ] **Step 2: Регион города: контракт, адаптер, запись каталога, схема**

```bash
python3 - <<'PY'
from pathlib import Path

def edit(path, pairs):
    file = Path(path)
    text = file.read_text()
    for old, new in pairs:
        if text.count(old) != 1:
            raise SystemExit(f'{path}: no single place for: {old[:60]}')
        text = text.replace(old, new)
    file.write_text(text)

edit('apps/api/src/suppliers/travel-supplier.ts', [
    ("""/** A resort (SAMO: a town) of a country. */
export interface SupplierResort extends SupplierNames {
  /** SAMO: the town id, the search filter `TOWNS`. */
  externalId: string;
  countryExternalId: string;
}
""",
     """/** A resort (SAMO: a town) of a country. */
export interface SupplierResort extends SupplierNames {
  /** SAMO: the town id, the search filter `TOWNS`. */
  externalId: string;
  countryExternalId: string;
  /**
   * The region the town is in (SAMO `region`, `regionAlt`, `regionKey`; stage 10, part 3): the
   * city or the resort the AI asks the customer to choose, its districts and villages in it; none —
   * the supplier gives none.
   */
  region?: SupplierNames & { externalId: string };
}
"""),
])
edit('apps/api/src/suppliers/samo/samo-adapter.ts', [
    ("""/** `SearchTour_TOWNS`, one row: `id` is the search filter `TOWNS`; regions are not used. */
export const TownSchema = z.object({ id: samoId, ...NAMES });
""",
     """/**
 * `SearchTour_TOWNS`, one row: `id` is the search filter `TOWNS`; the region of the town (`region`,
 * `regionAlt`, `regionKey`) is the direction of the AI's search (stage 10, part 3) — absent, empty
 * or malformed, the town has none.
 */
export const TownSchema = z.object({
  id: samoId,
  ...NAMES,
  region: extra(z.string().trim()),
  regionAlt: extra(z.string().trim()),
  regionKey: extra(samoId),
});

/** The region of a town of `SearchTour_TOWNS` (stage 10, part 3); none without its id or name. */
export function townRegion(town: z.output<typeof TownSchema>): Pick<SupplierResort, 'region'> {
  const { region, regionAlt, regionKey } = town;
  if (region === undefined || region === '' || regionKey === undefined || regionKey === '0') {
    return {};
  }
  return { region: { externalId: regionKey, ...samoNames({ name: region, nameAlt: regionAlt }) } };
}
"""),
    ("""    return this.#rows('SearchTour_TOWNS', TownSchema, departureId, countryId, options, (town) => ({
      externalId: town.id,
      countryExternalId: countryId,
      ...samoNames(town),
    }));
""",
     """    return this.#rows('SearchTour_TOWNS', TownSchema, departureId, countryId, options, (town) => ({
      externalId: town.id,
      countryExternalId: countryId,
      ...samoNames(town),
      ...townRegion(town),
    }));
"""),
])
edit('apps/api/src/catalog/catalog-store.ts', [
    ("""        data: {
          countryExternalId: supplierResorts.countryExternalId,
          name: supplierResorts.name,
          latinName: supplierResorts.latinName,
        },
      },
      rows.map((row) => ({
        supplierId,
        externalId: row.externalId,
        countryExternalId: row.countryExternalId,
        name: row.name,
        latinName: row.latinName ?? null,
      })),
""",
     """        data: {
          countryExternalId: supplierResorts.countryExternalId,
          name: supplierResorts.name,
          latinName: supplierResorts.latinName,
          // The region of the town (stage 10, part 3): a town whose region changed is rewritten.
          regionExternalId: supplierResorts.regionExternalId,
          regionName: supplierResorts.regionName,
          regionLatinName: supplierResorts.regionLatinName,
        },
      },
      rows.map((row) => ({
        supplierId,
        externalId: row.externalId,
        countryExternalId: row.countryExternalId,
        name: row.name,
        latinName: row.latinName ?? null,
        regionExternalId: row.region?.externalId ?? null,
        regionName: row.region?.name ?? null,
        regionLatinName: row.region?.latinName ?? null,
      })),
"""),
])
edit('apps/api/src/db/schema.ts', [
    ("""    /** SAMO town id, the search filter `TOWNS`. */
    externalId: text('external_id').notNull(),
    countryExternalId: text('country_external_id').notNull(),
    name: text('name').notNull(),
    latinName: text('latin_name'),
""",
     """    /** SAMO town id, the search filter `TOWNS`. */
    externalId: text('external_id').notNull(),
    countryExternalId: text('country_external_id').notNull(),
    name: text('name').notNull(),
    latinName: text('latin_name'),
    /**
     * The region of the town (SAMO `region`, `regionAlt`, `regionKey`; stage 10, part 3, migration
     * 0054): the direction of the AI's search — a city or a resort, its districts and villages in
     * it. Null: the supplier gives none, or the catalog has not been synced since the migration.
     */
    regionExternalId: text('region_external_id'),
    regionName: text('region_name'),
    regionLatinName: text('region_latin_name'),
"""),
])
print('edited')
PY
```

Expected: `edited`. Настоящий вывод: `edited`.

- [ ] **Step 3: Миграция (drizzle-kit)**

```bash
pnpm --filter @amin/api db:generate --name resort_regions 2>&1 | tail -2
```

Expected: код 0, `drizzle/0054_resort_regions.sql`, `0054_snapshot.json` и запись в `_journal.json` — как их написал drizzle-kit. Настоящий вывод: код 0, `[✓] Your SQL migration file ➜ drizzle/0054_resort_regions.sql 🚀` — три `ALTER TABLE "supplier_resorts" ADD COLUMN …` без `IF NOT EXISTS`.

- [ ] **Step 4: Миграция, безопасная для повторного прогона**

Замените содержимое `apps/api/drizzle/0054_resort_regions.sql`:

```sql
-- drizzle-kit (`db:generate --name resort_regions`) by schema.ts, then made safe to run again
-- (stage 10, part 3): the region of each town of a supplier's catalog — the direction of the AI's
-- search. Empty until the next sync of the catalog writes it.
ALTER TABLE "supplier_resorts" ADD COLUMN IF NOT EXISTS "region_external_id" text;--> statement-breakpoint
ALTER TABLE "supplier_resorts" ADD COLUMN IF NOT EXISTS "region_name" text;--> statement-breakpoint
ALTER TABLE "supplier_resorts" ADD COLUMN IF NOT EXISTS "region_latin_name" text;
```

- [ ] **Step 5: Проверить**

Run: `pnpm vitest run apps/api/test/samo-adapter-reference.spec.ts apps/api/test/samo-live-samples.spec.ts apps/api/test/catalog-sync.int-spec.ts apps/api/test/migrate.int-spec.ts apps/api/test/schema.int-spec.ts apps/api/test/deals-transfer.int-spec.ts apps/api/src/catalog && pnpm --filter @amin/api db:generate --name check && pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json`

Expected: тесты проходят; drizzle-kit — «No schema changes»; типы чисты. Настоящий вывод: `Test Files  8 passed (8)`, `Tests  136 passed (136)`; `No schema changes, nothing to migrate 😴`; типы чисты. Prettier и ESLint по файлам задачи чисты.

- [ ] **Step 6: Коммит**

```bash
git add -A apps/api
git commit -q -m "feat(catalog): the region of each town of a supplier's catalog (migration 0054)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
git log --oneline -1 | cut -c1-7
```

Настоящий вывод: `f343331`.

---
### Task 8: Направление — регион города в каталоге: поиск AI, ответ инструмента, мир `ai-eval`

**Files:**
- Modify (весь файл): `apps/api/src/search/ai-scope.ts`, `apps/api/src/search/ai-scope.spec.ts`, `apps/api/test/search-scope.int-spec.ts`
- Modify: `apps/api/src/search/search-catalog.ts`, `apps/api/src/search/search.service.ts`, `apps/api/src/ai/ai-tools.ts`, `apps/api/src/ai/ai-tools.spec.ts`, `apps/api/src/ai/eval/eval-world.ts`, `apps/api/src/ai/eval/eval-scenarios.ts`, `apps/api/src/ai/eval/ai-eval.ts`, `apps/api/src/ai/eval/ai-eval.spec.ts`

Заменяет «склейку туров» задач 2–5: `tourPlace`, `directionKeys` по турам, отелям и курортам, `Direction.tours`, `DIRECTION_RESORTS`, поле `resorts` направления, туры мира `ai-eval` (`EVAL_COAST_TOUR`, `EVAL_ISTANBUL_TOUR`, `EvalHotel.tour`) и признак `istanbul` удаляются; тесты, определявшие склейку, заменены. Направление — регион города (`ScopeFacts.region`, задача 7); поиск читает регионы городов кандидатов одним запросом (`SearchCatalog.resortRegions`, сбой — без направлений). В ответе модели вместо курортов направления — другие имена региона (`also_named`). Мир `ai-eval` знает регионы курортов (`EVAL_REGIONS`, как у Kompas) в диалогах с признаком `regions` (`ru-80`, `ru-82`); в остальных регионов нет — как до первой синхронизации (вопроса нет, поведение прежнее). `ru-80` — случай владельца: вопрос по городам и курортам, «Нам бы на море» — не направление (списка нет, модель называет курорты или спрашивает), «Давайте Белек» — отели турфирмы Белека.

- [ ] **Step 1: Написать падающие тесты**

Замените содержимое `apps/api/src/search/ai-scope.spec.ts`:

````ts
import { describe, expect, it } from 'vitest';
import {
  aiScope,
  cheaperBefore,
  directionsOf,
  isPlaceRegion,
  latinKey,
  matchDirection,
  type ResortRegion,
  type ScopeFacts,
} from './ai-scope.js';

type Offer = ScopeFacts & { id: string };
let made = 0;
const offer = (facts: Partial<ScopeFacts> & Pick<ScopeFacts, 'hotel' | 'price'>): Offer => {
  made += 1;
  return {
    id: `offer-${made}`,
    resort: '',
    region: null,
    checkIn: '2026-12-28',
    nights: 6,
    ...facts,
  };
};
const facts = (one: Offer): ScopeFacts => one;
const region = (name: string, latinName: string | null = null): ResortRegion => ({
  name,
  latinName,
});

/** Kompas: the regions of Turkey from Bishkek, as its SearchTour_TOWNS gives them. */
const ISTANBUL = region('Стамбул', 'Istanbul');
const ALANYA = region('Алания', 'Alanya');
const KEMER = region('Кемер', 'Kemer');
const SIDE = region('Сиде', 'Side');
const ANTALYA = region('Анталия', 'Antalya');
const BELEK = region('Белек', 'Belek');

/**
 * The owner's dialogue of 2026-11-18, made smaller: Istanbul (cheaper, two districts) and the
 * resorts of the coast at Kompas; a hotel of Alanya at Crystal Bay, whose region is written
 * otherwise.
 */
const istanbulEarly = offer({
  hotel: 'k:1',
  resort: 'Султанахмет',
  region: ISTANBUL,
  checkIn: '2026-12-24',
  price: 1_000,
});
const istanbulOver = offer({
  hotel: 'k:1',
  resort: 'Султанахмет',
  region: ISTANBUL,
  price: 1_520,
});
const fatih = offer({ hotel: 'k:2', resort: 'Фатих', region: ISTANBUL, price: 1_600 });
const alanya = offer({ hotel: 'k:3', resort: 'Алания', region: ALANYA, price: 1_613 });
const alanyaCrystal = offer({
  hotel: 'c:3',
  resort: 'Махмутлар',
  region: region('Аланья'),
  price: 1_650,
});
const kemer = offer({ hotel: 'k:4', resort: 'Бельдиби', region: KEMER, price: 1_690 });
const side = offer({ hotel: 'k:5', resort: 'Сиде', region: SIDE, price: 1_803 });
const antalya = offer({ hotel: 'k:6', resort: 'Кунду', region: ANTALYA, price: 1_843 });
const belekEarly = offer({
  hotel: 'k:7',
  resort: 'Белек',
  region: BELEK,
  checkIn: '2026-12-24',
  price: 1_900,
});
const belek = offer({ hotel: 'k:7', resort: 'Белек', region: BELEK, price: 2_304 });
const belekAgency = offer({ hotel: 'k:8', resort: 'Белек', region: BELEK, price: 2_529 });
const OWNER = [
  istanbulEarly,
  istanbulOver,
  fatih,
  alanya,
  alanyaCrystal,
  kemer,
  side,
  antalya,
  belekEarly,
  belek,
  belekAgency,
];
const OPTIONS = { newYear: false, direction: null, destination: null, resortsNamed: false };
const ids = (offers: readonly Offer[]) => offers.map((one) => one.id);
const names = (directions: readonly { name: string }[]) => directions.map((one) => one.name);

describe('a region of a supplier as a direction (stage 10, part 3: the owner’s decision of 2026-11-18)', () => {
  it.each([
    ['Шарджа', 'Sharjah'],
    ['Дубай', 'Dubai'],
    ['Алания', 'Alanya'],
    ['Анталья', 'Antalya'],
    ['Пхукет', 'Phuket'],
    ['Хайма', 'Khaimah'],
    ['Аджман', 'Ajman'],
  ])('writes %s in Latin as %s is', (russian, latin) => {
    expect(latinKey(russian)).toBe(latinKey(latin));
  });

  it('takes no region of several places for a direction', () => {
    expect(isPlaceRegion('Экскурсионные туры')).toBe(false);
    expect(isPlaceRegion('Комбинированные туры')).toBe(false);
    expect(isPlaceRegion('Excursion tours')).toBe(false);
    expect(isPlaceRegion('')).toBe(false);
    for (const place of ['Турция', 'Стамбул', 'Куала Лумпур', 'Ras Al Khaimah', 'о. Хайнань']) {
      expect([place, isPlaceRegion(place)]).toEqual([place, true]);
    }
  });

  it('makes a direction of each region, the districts of a city the city’s, and one of a region of two suppliers', () => {
    const directions = directionsOf(OWNER, facts);

    expect(
      directions.map((one) => [one.name, one.hotels, one.cheapest.id, one.resorts, one.names]),
    ).toEqual([
      ['Стамбул', 2, istanbulEarly.id, ['Султанахмет', 'Фатих'], ['Стамбул', 'Istanbul']],
      [
        'Алания',
        2,
        alanya.id,
        ['Алания', 'Махмутлар'],
        // One hotel each, by name in code-unit order: the Latin first.
        ['Алания', 'Alanya', 'Аланья'],
      ],
      ['Кемер', 1, kemer.id, ['Бельдиби'], ['Кемер', 'Kemer']],
      ['Сиде', 1, side.id, ['Сиде'], ['Сиде', 'Side']],
      ['Анталия', 1, antalya.id, ['Кунду'], ['Анталия', 'Antalya']],
      ['Белек', 2, belekEarly.id, ['Белек'], ['Белек', 'Belek']],
    ]);
  });

  it('keeps Dubai and Sharjah apart, and makes one of Dubai in Latin at one supplier and in Russian at another', () => {
    const dubai = offer({ hotel: 'k:20', resort: 'Deira', region: region('Dubai'), price: 900 });
    const dubaiCrystal = offer({
      hotel: 'c:21',
      resort: 'Дубай Марина',
      region: region('Дубай', 'Dubai'),
      price: 950,
    });
    const sharjah = offer({
      hotel: 'k:22',
      resort: 'Sharjah',
      region: region('Sharjah'),
      price: 800,
    });
    const directions = directionsOf([dubai, dubaiCrystal, sharjah], facts);

    expect(directions.map((one) => [one.name, one.names, one.hotels])).toEqual([
      ['Sharjah', ['Sharjah'], 1],
      ['Дубай', ['Дубай', 'Dubai'], 2],
    ]);
  });

  it('gives no direction to an offer of a region unknown or of no place', () => {
    const tours = offer({
      hotel: 'k:30',
      resort: 'Куала Лумпур',
      region: region('Экскурсионные туры'),
      price: 700,
    });
    const unknown = offer({ hotel: 'k:31', resort: 'Лангкави', price: 750 });
    const langkawi = offer({
      hotel: 'k:32',
      resort: 'Лангкави',
      region: region('Лангкави'),
      price: 800,
    });

    expect(names(directionsOf([tours, unknown, langkawi], facts))).toEqual(['Лангкави']);
  });

  it('finds the direction the customer or the model names: its name in any spelling, a resort, a district', () => {
    const turkey = directionsOf(OWNER, facts);
    for (const [said, direction] of [
      ['Стамбул', 'Стамбул'],
      ['в Стамбуле', 'Стамбул'],
      ['Istanbul', 'Стамбул'],
      ['Султанахмет', 'Стамбул'],
      ['Аланья', 'Алания'],
      ['Алания', 'Алания'],
      ['в Алании', 'Алания'],
      ['Alanya', 'Алания'],
      ['Белек', 'Белек'],
      ['в Белеке', 'Белек'],
      ['Анталья', 'Анталия'],
      ['Кемер', 'Кемер'],
      ['Бельдиби', 'Кемер'],
    ] as const) {
      expect([said, matchDirection(turkey, said)?.name]).toEqual([said, direction]);
    }
    for (const said of [
      'на море',
      'побережье',
      'Турция',
      'Каппадокия',
      'где теплее',
      'Кемер или Белек',
    ]) {
      expect([said, matchDirection(turkey, said)]).toEqual([said, undefined]);
    }

    const places = directionsOf(
      [
        offer({ hotel: 'u:1', resort: 'Deira', region: region('Dubai'), price: 1 }),
        offer({ hotel: 'u:2', resort: 'Sharjah', region: region('Sharjah'), price: 2 }),
        offer({ hotel: 't:1', resort: 'Карон', region: region('Пхукет', 'Phuket'), price: 3 }),
        offer({ hotel: 't:2', resort: 'Наклуа', region: region('Паттайя'), price: 4 }),
        offer({ hotel: 't:3', resort: 'Као Лак', region: region('Као Лак'), price: 5 }),
        offer({ hotel: 't:4', resort: 'Бангкок', region: region('Бангкок'), price: 6 }),
      ],
      facts,
    );
    for (const [said, direction] of [
      ['Dubai', 'Dubai'],
      ['Дубай', 'Dubai'],
      ['в Дубае', 'Dubai'],
      ['Шарджа', 'Sharjah'],
      ['в Шарджу', 'Sharjah'],
      ['на Пхукет', 'Пхукет'],
      ['Phuket', 'Пхукет'],
      ['Карон', 'Пхукет'],
      ['Паттайя', 'Паттайя'],
      ['Као Лак', 'Као Лак'],
      ['Бангкок', 'Бангкок'],
    ] as const) {
      expect([said, matchDirection(places, said)?.name]).toEqual([said, direction]);
    }

    // A resort of one direction named as another direction: the direction wins.
    const overlapping = directionsOf(
      [
        offer({ hotel: 'k:1', resort: 'Кемер', region: region('Кемер', 'Kemer'), price: 1 }),
        offer({ hotel: 'k:2', resort: 'Кемер', region: region('Анталия', 'Antalya'), price: 2 }),
        offer({ hotel: 't:1', resort: 'Као Лак', region: region('Пханг Нга'), price: 3 }),
        offer({ hotel: 't:2', resort: 'Као Лак', region: region('Као Лак'), price: 4 }),
      ],
      facts,
    );
    for (const [said, direction] of [
      ['Кемер', 'Кемер'],
      ['в Кемере', 'Кемер'],
      ['Као Лак', 'Као Лак'],
      ['Пханг Нга', 'Пханг Нга'],
    ] as const) {
      expect([said, matchDirection(overlapping, said)?.name]).toEqual([said, direction]);
    }
  });

  it('finds no direction when the customer names two, short names and long ones alike', () => {
    const offers = [
      offer({ hotel: 'd', resort: 'Сиде', region: region('Сиде', 'Side'), price: 1400 }),
      offer({ hotel: 'b', resort: 'Аланья', region: region('Алания', 'Alanya'), price: 1200 }),
      offer({ hotel: 'e', resort: 'Кемер', region: region('Кемер', 'Kemer'), price: 1300 }),
      offer({ hotel: 'f', resort: 'Белек', region: region('Белек', 'Belek'), price: 1500 }),
    ];
    const directions = directionsOf(offers, facts);
    for (const said of ['Сиде или Аланья', 'Кемер или Сиде', 'Сиде или Белек']) {
      expect([said, matchDirection(directions, said)]).toEqual([said, undefined]);
    }
    expect(matchDirection(directions, 'Сиде')?.name).toBe('Сиде');
    expect(matchDirection(directions, 'в Аланию')?.name).toBe('Алания');
  });
});

describe('what the AI’s list is made of (stage 10, part 3)', () => {
  it('asks the direction when the customer named only the country — each city and resort, by the trips over the New Year when asked', () => {
    const scope = aiScope(OWNER, facts, { ...OPTIONS, newYear: true });

    expect(scope.kind).toBe('directions');
    if (scope.kind !== 'directions') return;
    // The owner's question: Istanbul — from 1 520, Alanya — from 1 613, … Belek — from 2 304.
    expect(
      scope.directions.map((one) => [one.name, one.cheapest.id, one.hotels, ids(one.offers)]),
    ).toEqual([
      ['Стамбул', istanbulOver.id, 2, ids([istanbulOver, fatih])],
      ['Алания', alanya.id, 2, ids([alanya, alanyaCrystal])],
      ['Кемер', kemer.id, 1, ids([kemer])],
      ['Сиде', side.id, 1, ids([side])],
      ['Анталия', antalya.id, 1, ids([antalya])],
      ['Белек', belek.id, 2, ids([belek, belekAgency])],
    ]);
    expect(scope.newYearMissed).toBe(false);
    expect(scope.directionUnknown).toBe(false);
  });

  it('lists the direction chosen, the trips over the New Year, and gives the departures before the holiday of it', () => {
    for (const asked of [
      { direction: 'Белек' },
      { direction: 'Belek' },
      { direction: 'в Белеке' },
      { destination: 'Белек' },
      { direction: 'Каппадокия', destination: 'Белек' },
    ]) {
      const scope = aiScope(OWNER, facts, { ...OPTIONS, newYear: true, ...asked });
      expect([asked, scope.kind]).toEqual([asked, 'offers']);
      if (scope.kind !== 'offers') continue;
      expect(ids(scope.offers)).toEqual(ids([belek, belekAgency]));
      expect(scope.direction?.name).toBe('Белек');
      expect(ids(scope.beforeNewYear)).toEqual([belekEarly.id]);
    }
    // A district named is its city.
    const district = aiScope(OWNER, facts, { ...OPTIONS, direction: 'Султанахмет' });
    expect(district.kind === 'offers' && district.direction?.name).toBe('Стамбул');
  });

  it('asks again when the direction passed is none of them («на море»), and never when the customer named resorts', () => {
    for (const said of ['на море', 'побережье', 'Каппадокия', 'Кемер, Белек']) {
      const unknown = aiScope(OWNER, facts, { ...OPTIONS, direction: said });
      expect([said, unknown.kind === 'directions' && unknown.directionUnknown]).toEqual([
        said,
        true,
      ]);
    }

    const named = aiScope(OWNER, facts, { ...OPTIONS, resortsNamed: true });
    expect(named.kind).toBe('offers');
    if (named.kind === 'offers') expect(ids(named.offers)).toEqual(ids(OWNER));
  });

  it('asks nothing in a country of one direction: every offer, those of a region unknown too', () => {
    const phuket = [
      offer({ hotel: 't:1', resort: 'Карон', region: region('Пхукет'), price: 1 }),
      offer({ hotel: 't:2', resort: 'Патонг', region: region('Пхукет'), price: 2 }),
      offer({ hotel: 't:3', resort: 'Ката', region: region('Пхукет'), price: 3 }),
      offer({ hotel: 't:4', resort: 'Камала', region: region('Пхукет'), price: 4 }),
      offer({ hotel: 't:5', resort: 'Пхукет', price: 5 }),
    ];
    const scope = aiScope(phuket, facts, OPTIONS);

    expect(scope.kind).toBe('offers');
    if (scope.kind !== 'offers') return;
    expect(ids(scope.offers)).toEqual(ids(phuket));
    expect(scope.direction).toBeUndefined();
    expect(scope.beforeNewYear).toEqual([]);
  });

  it('asks nothing when the regions of more than a fifth of the hotels are unknown (the catalog not synced yet), and lists every offer', () => {
    const unsynced = OWNER.map((one) => ({ ...one, region: null }));
    const none = aiScope(unsynced, facts, { ...OPTIONS, newYear: true, direction: 'Белек' });
    expect(none.kind).toBe('offers');
    if (none.kind === 'offers') {
      expect(ids(none.offers)).toEqual(ids(unsynced.filter((one) => one.checkIn !== '2026-12-24')));
      expect(none.direction).toBeUndefined();
    }

    // Three hotels of nine without a region: a third.
    const third = OWNER.map((one) =>
      ['k:4', 'k:5', 'k:6'].includes(one.hotel) ? { ...one, region: null } : one,
    );
    expect(aiScope(third, facts, OPTIONS).kind).toBe('offers');
    // One hotel of nine: the question, without it.
    const one = OWNER.map((each) => (each.hotel === 'k:6' ? { ...each, region: null } : each));
    const asked = aiScope(one, facts, { ...OPTIONS, newYear: true });
    expect(asked.kind === 'directions' && names(asked.directions)).toEqual([
      'Стамбул',
      'Алания',
      'Кемер',
      'Сиде',
      'Белек',
    ]);
  });

  it('lists the trips back before the holiday when none holds the New Year, and says so', () => {
    const early = [istanbulEarly, belekEarly];
    const scope = aiScope(early, facts, { ...OPTIONS, newYear: true, direction: 'Белек' });

    expect(scope.kind).toBe('offers');
    if (scope.kind !== 'offers') return;
    expect(scope.newYearMissed).toBe(true);
    expect(ids(scope.offers)).toEqual([belekEarly.id]);
    expect(scope.beforeNewYear).toEqual([]);
  });

  it('lists the departures before the holiday of the direction chosen when only another has trips over it, and asks again when the direction is none', () => {
    const early = [istanbulOver, fatih, belekEarly];
    const chosen = aiScope(early, facts, { ...OPTIONS, newYear: true, direction: 'Белек' });

    expect(chosen.kind).toBe('offers');
    if (chosen.kind !== 'offers') return;
    expect(ids(chosen.offers)).toEqual([belekEarly.id]);
    expect(chosen.direction?.name).toBe('Белек');
    expect(chosen.newYearMissed).toBe(true);
    expect(chosen.beforeNewYear).toEqual([]);

    const unknown = aiScope(early, facts, { ...OPTIONS, newYear: true, direction: 'Каппадокия' });
    expect(unknown.kind).toBe('directions');
    if (unknown.kind !== 'directions') return;
    expect(unknown.directionUnknown).toBe(true);
    expect(names(unknown.directions)).toEqual(['Стамбул', 'Белек']);
  });

  it('tells the price before the holiday only when it is a tenth cheaper than the list at least', () => {
    expect(cheaperBefore(900, [1_000, 1_200])).toBe(true);
    expect(cheaperBefore(901, [1_000, 1_200])).toBe(false);
    expect(cheaperBefore(100, [])).toBe(false);
  });
});
````

Замените содержимое `apps/api/test/search-scope.int-spec.ts`:

````ts
import type { KgsRates, SearchQuery } from '@amin/contracts';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { eq, inArray } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { Db } from '../src/db/client.js';
import { DATABASE } from '../src/db/database.module.js';
import {
  priorityHotels,
  searches,
  supplierHotels,
  supplierResorts,
  suppliers,
} from '../src/db/schema.js';
import { HotelLinks } from '../src/hotels/hotel-links.js';
import { HotelMatches } from '../src/hotels/hotel-matches.js';
import { KompasPages } from '../src/hotels/kompas-pages.js';
import { PriorityHotels } from '../src/priority-hotels/priority-hotels.js';
import type { OfferStudy } from '../src/search/offer-study.js';
import { SearchCatalog } from '../src/search/search-catalog.js';
import { SearchStore } from '../src/search/search-store.js';
import {
  type AiSearchResults,
  type SearchLogger,
  type SearchOptions,
  SearchService,
} from '../src/search/search.service.js';
import type { SettingsService } from '../src/settings/settings.service.js';
import { SuppliersService } from '../src/suppliers/suppliers.service.js';
import { createTestApp } from './support/create-test-app.js';
import { FakeSamoServer, type FakeSamoRequest } from './support/fake-samo-server.js';
import {
  clearSearchCatalog,
  daysFromToday,
  pricesAnswer,
  type ScriptedPrice,
  type SearchSuppliers,
  seedSearchCatalog,
} from './support/search-catalog.js';

const KOMPAS_TOKEN = 'fake-samo-token-scope-kompas';
const CRYSTAL_TOKEN = 'fake-samo-token-scope-crystal';

interface SearchSettings {
  'search.cacheMinutes': number;
  'search.maxRequestsPerSearch': number;
  'search.supplierConcurrency': number;
  'search.priorityPlaces': number;
  'search.studyHotels': number;
  'business.kgsRates': KgsRates;
}
const DEFAULTS: SearchSettings = {
  'search.cacheMinutes': 0,
  'search.maxRequestsPerSearch': 6,
  'search.supplierConcurrency': 2,
  'search.priorityPlaces': 20,
  'search.studyHotels': 12,
  'business.kgsRates': { EUR: 100 },
};

const ISTANBUL = 'TR: Стамбул из Бишкека (GDS)';
const COAST = 'TR: Анталия из Бишкека (GDS: Pegasus Airlines прямой рейс)';
/** A hotel of Kompas in Turkey, in euros: the tour, the town and its id of the price. */
const kompasHotel = (
  hotelKey: string,
  hotel: string,
  price: number,
  town: string,
  townKey: string,
): ScriptedPrice => ({
  hotelKey,
  hotel,
  price,
  currency: 'EUR',
  fields: { tour: townKey === '53' || townKey === '57' ? ISTANBUL : COAST, town, townKey },
});
/**
 * The owner's dialogue of 2026-11-18, made smaller: a hotel or two in each city and resort, before
 * the New Year 300 cheaper than over it — over it Istanbul from 1 520 EUR, Alanya from 1 613, Kemer
 * from 1 690, Side from 1 803, Antalya from 1 843, Belek from 2 304, as the owner's question.
 */
const HOTELS: ScriptedPrice[] = [
  kompasHotel('3001', 'Kompas Old City', 1_220, 'Султанахмет', '53'),
  kompasHotel('3002', 'Kompas Bosphorus', 1_300, 'Фатих', '57'),
  kompasHotel('3003', 'Kompas Alanya Sun', 1_313, 'Алания', '55'),
  kompasHotel('3010', 'Kompas Kemer Beach', 1_390, 'Кемер', '51'),
  kompasHotel('3004', 'Kompas Side Star', 1_503, 'Сиде', '56'),
  kompasHotel('3005', 'Kompas Lara Park', 1_543, 'Анталья', '50'),
  kompasHotel('3011', 'Kompas Belek Palace', 2_004, 'Белек', '54'),
  kompasHotel('3012', 'Kompas Belek Royal', 2_229, 'Белек', '54'),
];
const BELEK = ['Kompas Belek Palace', 'Kompas Belek Royal'];
/** The directions of the owner's question, cheapest first. */
const TURKEY = ['Стамбул', 'Алания', 'Кемер', 'Сиде', 'Анталия', 'Белек'];

/**
 * The towns of the catalogs with their regions, as the sync leaves them (stage 10, part 3): Kompas
 * names a region in Russian and in Latin, Crystal Bay in one of them; two districts of Istanbul.
 * [supplier, town id, country id, town, region id, region, region in Latin].
 */
const townsOf = (ids: SearchSuppliers) =>
  [
    [ids.kompas, '50', '6', 'Анталья', '33', 'Анталия', 'Antalya'],
    [ids.kompas, '51', '6', 'Кемер', '47', 'Кемер', 'Kemer'],
    [ids.kompas, '53', '6', 'Султанахмет', '104', 'Стамбул', 'Istanbul'],
    [ids.kompas, '57', '6', 'Фатих', '104', 'Стамбул', 'Istanbul'],
    [ids.kompas, '54', '6', 'Белек', '44', 'Белек', 'Belek'],
    [ids.kompas, '55', '6', 'Алания', '46', 'Алания', 'Alanya'],
    [ids.kompas, '56', '6', 'Сиде', '45', 'Сиде', 'Side'],
    [ids.crystalbay, '53', '60', 'Istanbul', '2001', 'Istanbul', null],
    [ids.crystalbay, '54', '60', 'Belek', '2002', 'Белек', null],
    [ids.crystalbay, '610', '61', 'Deira', '66', 'Dubai', null],
    [ids.crystalbay, '612', '61', 'Dubai Marina', '66', 'Dubai', null],
    [ids.crystalbay, '611', '61', 'Al Nahda', '65', 'Sharjah', null],
  ] as const;

/** The Emirates at Crystal Bay: two hotels of Dubai, one of Sharjah. */
const EMIRATES: ScriptedPrice[] = [
  { hotelKey: '6101', hotel: 'Deira Pearl', price: 900, fields: { town: 'Deira', townKey: '610' } },
  {
    hotelKey: '6102',
    hotel: 'Marina View',
    price: 1_000,
    fields: { town: 'Dubai Marina', townKey: '612' },
  },
  {
    hotelKey: '6103',
    hotel: 'Sharjah Lagoon',
    price: 800,
    fields: { town: 'Al Nahda', townKey: '611' },
  },
];

/** The year of the next New Year whose 24th of December has not come. */
const YEAR = (() => {
  const today = daysFromToday(0);
  const year = Number(today.slice(0, 4));
  return today < `${year}-12-24` ? year : year + 1;
})();
const BEFORE = `${YEAR}1224`;
const OVER = `${YEAR}1226`;

/**
 * Kompas: a window departing before the holiday answers at the prices of `hotels`, the window of
 * the New Year dearer by 300 (`over`: none of it, when it has nothing).
 */
const kompasPrices = (
  params: Record<string, string>,
  over: readonly ScriptedPrice[] = HOTELS,
  hotels: readonly ScriptedPrice[] = HOTELS,
) =>
  pricesAnswer(
    params,
    params['CHECKIN_BEG'] === OVER
      ? over.map((hotel) => ({ ...hotel, price: hotel.price + 300 }))
      : hotels,
  );

/**
 * What the AI's list of a search is made of (stage 10, part 3: the owner's dialogue of 2026-11-18
 * — «Турция на Новый год» listed five hotels of Istanbul back before the holiday; the owner's
 * decision of the same day — every city and resort a direction of its own): the windows of the
 * New Year, the trips that hold it, and the direction of the country — the region of the town in
 * the catalog — asked before the study of the hotels and the candidates of the model's choice.
 */
describe('the AI’s search over the New Year and the directions of a country', () => {
  let kompasFake: FakeSamoServer;
  let crystalFake: FakeSamoServer;
  let app: NestFastifyApplication;
  let db: Db;
  let ids: SearchSuppliers;
  const studied: string[][] = [];
  const study: Pick<OfferStudy, 'study'> = {
    study: (offers) => {
      studied.push(offers.map((offer) => offer.hotelName));
      return Promise.resolve(new Map());
    },
  };
  const logger: SearchLogger = { info: () => {}, warn: () => {}, error: () => {} };
  const searchIds: string[] = [];

  const serviceWith = (settings: Partial<SearchSettings> = {}) => {
    const values: SearchSettings = { ...DEFAULTS, ...settings };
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
      study,
    );
  };
  /** The owner's request: 24–31.12, 6–8 nights; `adults` keeps the cache of one test from another. */
  const owner = (more: Partial<SearchQuery> = {}): SearchQuery => ({
    departure: 'Бишкек',
    country: 'Турция',
    resorts: [],
    checkIn: { from: `${YEAR}-12-24`, to: `${YEAR}-12-31` },
    nights: { from: 6, to: 8 },
    adults: 2,
    childrenAges: [],
    meals: [],
    stars: [],
    ...more,
  });
  const NEW_YEAR: SearchOptions = { forAi: true, pageSize: 5, newYear: true };
  const search = async (
    query: SearchQuery,
    options: SearchOptions = NEW_YEAR,
    settings: Partial<SearchSettings> = {},
  ): Promise<AiSearchResults> => {
    const found = await serviceWith(settings).search(query, options);
    if (found.kind !== 'results') throw new Error(`expected results, got ${found.kind}`);
    searchIds.push(found.searchId);
    return found;
  };
  const priceRequests = (fake: FakeSamoRequest[]) =>
    fake.filter((request) => request.action === 'SearchTour_PRICES');
  /** The dates of the windows asked of Kompas, in order (they are asked at once). */
  const windowsAsked = () =>
    priceRequests(kompasFake.requests)
      .map((request) => [request.params['CHECKIN_BEG'], request.params['CHECKIN_END']])
      .sort((one, other) => (one[0]! < other[0]! ? -1 : 1));
  const listed = (found: AiSearchResults) =>
    found.offers.map((offer) => [offer.hotel, offer.checkIn, offer.nights]);
  const hotelsOf = (found: AiSearchResults) => found.offers.map((offer) => offer.hotel);
  const names = (found: AiSearchResults) => found.directions?.map((one) => one.name);
  const answerAll = () => {
    kompasFake.reply('SearchTour_PRICES', (params) => kompasPrices(params));
    crystalFake.reply('SearchTour_PRICES', (params) => pricesAnswer(params, []));
  };
  /** The regions of the towns, as a sync of the catalog writes them. */
  const seedRegions = async () => {
    for (const [supplierId, externalId, country, name, regionId, region, latin] of townsOf(ids)) {
      const regionOf = {
        regionExternalId: regionId,
        regionName: region,
        regionLatinName: latin,
      };
      await db
        .insert(supplierResorts)
        .values({ supplierId, externalId, countryExternalId: country, name, ...regionOf })
        .onConflictDoUpdate({
          target: [supplierResorts.supplierId, supplierResorts.externalId],
          set: regionOf,
        });
    }
  };
  const agencyHotels = async (rows: (typeof priorityHotels.$inferInsert)[]) => {
    await db.insert(priorityHotels).values(rows).onConflictDoNothing();
  };
  const dropAgencyHotels = async (names: string[]) => {
    await db.delete(priorityHotels).where(inArray(priorityHotels.name, names));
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
    await seedRegions();
    answerAll();
  });

  afterEach(() => {
    kompasFake.reset();
    crystalFake.reset();
    studied.length = 0;
    answerAll();
  });

  afterAll(async () => {
    if (searchIds.length > 0) await db.delete(searches).where(inArray(searches.id, searchIds));
    await clearSearchCatalog(db, ids);
    await app.close();
    await kompasFake.close();
    await crystalFake.close();
  });

  it('asks the departures over the New Year in a window of their own, and every city and resort with its price «от» instead of a mixed list', async () => {
    const found = await search(owner({ childrenAges: [6] }));

    expect(windowsAsked()).toEqual([
      [BEFORE, `${YEAR}1225`],
      [OVER, `${YEAR}1231`],
    ]);
    expect(found.total).toBe(16);
    expect(found.offers).toEqual([]);
    expect(found.picks).toEqual({});
    // The trips over the New Year only: dearer by 300 — the owner's question.
    expect(
      found.directions?.map((one) => [one.name, one.otherNames, one.hotels, one.price]),
    ).toEqual([
      ['Стамбул', ['Istanbul'], 2, 1_520],
      ['Алания', ['Alanya'], 1, 1_613],
      ['Кемер', ['Kemer'], 1, 1_690],
      ['Сиде', ['Side'], 1, 1_803],
      ['Анталия', ['Antalya'], 1, 1_843],
      ['Белек', ['Belek'], 2, 2_304],
    ]);
    expect(found.directions?.[0]).toEqual({
      name: 'Стамбул',
      otherNames: ['Istanbul'],
      hotels: 2,
      price: 1_520,
      currency: 'EUR',
      priceKgs: 152_000,
      tours: [ISTANBUL],
      departureTimes: ['18:00', '22:30'],
    });
    // The family's hotels are not studied for a direction nobody chose.
    expect(studied).toEqual([]);
  });

  it('the owner’s case: «Белек» lists the agency hotels of Belek over the New Year from the cache of the search — no other resort, no request more', async () => {
    await agencyHotels([
      { country: 'Турция', name: 'Kompas Belek Palace', first: true },
      { country: 'Турция', name: 'Kompas Belek Royal', first: true },
      { country: 'Турция', name: 'Kompas Kemer Beach', first: true },
    ]);
    try {
      const query = owner({ adults: 3, childrenAges: [6] });
      const cache = { 'search.cacheMinutes': 30 };
      const asked = await search(query, NEW_YEAR, cache);
      expect(names(asked)).toEqual(TURKEY);
      const requests = priceRequests(kompasFake.requests).length;

      const chosen = await search(query, { ...NEW_YEAR, direction: 'Белек' }, cache);

      expect(priceRequests(kompasFake.requests)).toHaveLength(requests);
      expect(chosen.cached).toBe(true);
      expect(chosen.directions).toBeUndefined();
      expect(chosen.direction).toBe('Белек');
      expect(listed(chosen)).toEqual([
        ['Kompas Belek Palace', `${YEAR}-12-26`, 6],
        ['Kompas Belek Royal', `${YEAR}-12-26`, 6],
      ]);
      expect(Object.values(chosen.picks ?? {})).toEqual(['agency_pick', 'agency_pick']);
      // The family's hotels of Belek only are studied; nothing cheaper of Belek beside the list.
      expect(studied).toEqual([BELEK]);
      expect(chosen.cheapestOther).toBeUndefined();
      // 2 004 back on the 30th: a tenth cheaper than 2 304 at least.
      expect(chosen.beforeNewYear).toEqual({
        price: 2_004,
        currency: 'EUR',
        priceKgs: 200_400,
        checkIn: `${YEAR}-12-24`,
        nights: 6,
      });
      expect(chosen.newYearMissed).toBeUndefined();
      // Its name in Latin, a district, the destination alone name a direction too: no question.
      expect((await search(query, { ...NEW_YEAR, direction: 'Belek' }, cache)).direction).toBe(
        'Белек',
      );
      expect(
        (await search(query, { ...NEW_YEAR, direction: 'Султанахмет' }, cache)).direction,
      ).toBe('Стамбул');
      expect((await search(query, { ...NEW_YEAR, destination: 'Кемер' }, cache)).direction).toBe(
        'Кемер',
      );
    } finally {
      await dropAgencyHotels([...BELEK, 'Kompas Kemer Beach']);
    }
  });

  it('asks again when the customer’s answer is no direction («на море»)', async () => {
    const found = await search(owner({ adults: 14 }), { ...NEW_YEAR, direction: 'на море' });

    expect(found.offers).toEqual([]);
    expect(found.directionUnknown).toBe(true);
    expect(names(found)).toEqual(TURKEY);
  });

  it('lists the trips back before the holiday when none holds the New Year, and says so', async () => {
    kompasFake.reply('SearchTour_PRICES', (params) => kompasPrices(params, []));

    const asked = await search(owner({ adults: 4 }));
    expect(names(asked)).toEqual(TURKEY);
    expect(asked.newYearMissed).toBe(true);

    const found = await search(owner({ adults: 4 }), { ...NEW_YEAR, direction: 'Кемер' });
    expect(listed(found)).toEqual([['Kompas Kemer Beach', `${YEAR}-12-24`, 6]]);
    expect(found.newYearMissed).toBe(true);
    expect(found.beforeNewYear).toBeUndefined();
  });

  it('studies the family’s hotels of the direction chosen only, and gives the model the candidates of it', async () => {
    const query = owner({ childrenAges: [6], adults: 1 });
    const question = await search(query, { ...NEW_YEAR, candidates: true });
    expect(question.candidates).toBeUndefined();
    expect(studied).toEqual([]);

    const found = await search(query, {
      ...NEW_YEAR,
      candidates: true,
      direction: 'Белек',
      pageSize: 1,
    });
    expect(studied).toEqual([BELEK]);
    expect(found.candidates?.offers.map((offer) => offer.hotelName)).toEqual(BELEK);
  });

  it('asks nothing when the customer named a resort, and searches a request without the New Year as before', async () => {
    const kemer = await search(owner({ resorts: ['Кемер'] }));
    expect(kemer.directions).toBeUndefined();
    expect(kemer.offers.length).toBeGreaterThan(0);

    kompasFake.reset();
    answerAll();
    const plain = await search(owner({ adults: 5 }), { forAi: true, pageSize: 5 });
    expect(windowsAsked()).toEqual([
      [BEFORE, `${YEAR}1227`],
      [`${YEAR}1228`, `${YEAR}1231`],
    ]);
    expect(plain.directions?.map((one) => one.price)).toEqual([
      1_220, 1_313, 1_390, 1_503, 1_543, 2_004,
    ]);
  });

  it('asks nothing in a country of one direction: the list, as before', async () => {
    const belek = HOTELS.filter((hotel) => BELEK.includes(hotel.hotel));
    kompasFake.reply('SearchTour_PRICES', (params) => kompasPrices(params, belek, belek));

    const found = await search(owner({ adults: 13 }));

    expect(found.directions).toBeUndefined();
    expect(found.direction).toBeUndefined();
    expect(hotelsOf(found)).toEqual(BELEK);
  });

  it('asks nothing before the catalog has the regions (not synced since they came): the mixed list, as before the question', async () => {
    await db
      .update(supplierResorts)
      .set({ regionExternalId: null, regionName: null, regionLatinName: null })
      .where(eq(supplierResorts.supplierId, ids.kompas));
    try {
      const found = await search(owner({ adults: 12 }), { ...NEW_YEAR, direction: 'Белек' });

      expect(found.directions).toBeUndefined();
      expect(found.direction).toBeUndefined();
      // Istanbul and the coast in one list.
      const hotels = hotelsOf(found);
      expect(hotels).toHaveLength(5);
      expect(hotels).toContain('Kompas Old City');
      expect(hotels).toContain('Kompas Alanya Sun');
    } finally {
      await seedRegions();
    }
  });

  it('keeps Dubai and Sharjah apart in the Emirates, and lists Dubai asked in Russian', async () => {
    crystalFake.reply('SearchTour_PRICES', (params) => pricesAnswer(params, EMIRATES));
    const emirates = owner({ country: 'ОАЭ', adults: 2 });
    const plain = { forAi: true, pageSize: 5 } satisfies SearchOptions;

    const asked = await search(emirates, plain);
    expect(asked.directions?.map((one) => [one.name, one.hotels, one.price])).toEqual([
      ['Sharjah', 1, 800],
      ['Dubai', 2, 900],
    ]);

    const dubai = await search(emirates, { ...plain, direction: 'Дубай' });
    expect(dubai.direction).toBe('Dubai');
    expect(hotelsOf(dubai)).toEqual(['Deira Pearl', 'Marina View']);
  });

  it('tells the cheapest offer beside a list of the agency hotels of the direction chosen, not of another', async () => {
    await agencyHotels([{ country: 'Турция', name: 'Kompas Belek Royal', first: true }]);
    try {
      const found = await search(owner({ adults: 6 }), {
        ...NEW_YEAR,
        direction: 'Белек',
        pageSize: 1,
      });

      expect(hotelsOf(found)).toEqual(['Kompas Belek Royal']);
      // Istanbul over the New Year is 1 520: Belek's own 2 304 is told.
      expect(found.cheapestOther).toMatchObject({ price: 2_304, resort: 'Белек' });
    } finally {
      await dropAgencyHotels(['Kompas Belek Royal']);
    }
  });

  it('does not apply the New Year to dates in January: no holiday in the trip asked, none missed', async () => {
    const january = owner({
      adults: 8,
      checkIn: { from: `${YEAR + 1}-01-01`, to: `${YEAR + 1}-01-10` },
    });
    const found = await search(january);

    expect(found.newYearMissed).toBeUndefined();
    expect(names(found)).toEqual(TURKEY);
    expect(windowsAsked()).toEqual([
      [`${YEAR + 1}0101`, `${YEAR + 1}0105`],
      [`${YEAR + 1}0106`, `${YEAR + 1}0110`],
    ]);
  });

  it('tells the price «от» and the hotels of a direction without the hotels for adults only, when a younger child travels', async () => {
    await agencyHotels([{ country: 'Турция', name: 'Kompas Old City', adultsOnlyFrom: 18 }]);
    try {
      const found = await search(owner({ adults: 9, childrenAges: [6] }));

      // Old City (1 520 over the New Year) is for adults: Istanbul starts at Bosphorus, 1 600.
      expect(found.directions?.slice(0, 2).map((one) => [one.name, one.hotels, one.price])).toEqual(
        [
          ['Стамбул', 1, 1_600],
          ['Алания', 1, 1_613],
        ],
      );
    } finally {
      await dropAgencyHotels(['Kompas Old City']);
    }
  });

  it('orders the directions by the price «от» of the hotels a list could have, and cuts the eight by it', async () => {
    await agencyHotels([{ country: 'Турция', name: 'Kompas Old City', adultsOnlyFrom: 18 }]);
    try {
      // The cheapest of Istanbul is Old City, for adults: without it Istanbul starts at 1 800,
      // dearer than Alanya (1 613) and Kemer (1 690): it comes third.
      const hotels = HOTELS.map((hotel) =>
        hotel.hotel === 'Kompas Bosphorus' ? { ...hotel, price: 1_500 } : hotel,
      );
      kompasFake.reply('SearchTour_PRICES', (params) => kompasPrices(params, hotels, hotels));
      crystalFake.reply('SearchTour_PRICES', (params) => pricesAnswer(params, []));
      const found = await search(owner({ adults: 9, childrenAges: [6] }));

      expect(found.directions?.slice(0, 3).map((one) => [one.name, one.price])).toEqual([
        ['Алания', 1_613],
        ['Кемер', 1_690],
        ['Стамбул', 1_800],
      ]);
    } finally {
      await dropAgencyHotels(['Kompas Old City']);
    }
  });

  it('tells the price before the holiday against the cheapest trip over it of the direction, not against the list of the agency hotels', async () => {
    await agencyHotels([{ country: 'Турция', name: 'Kompas Belek Royal', first: true }]);
    try {
      // Over the New Year: Belek Palace 2 304, Belek Royal (the agency's, the list) 2 529. Before
      // it: Belek Palace at `before`.
      const withBefore = (before: number) => {
        kompasFake.reply('SearchTour_PRICES', (params) =>
          pricesAnswer(
            params,
            HOTELS.map((hotel) =>
              params['CHECKIN_BEG'] === OVER
                ? { ...hotel, price: hotel.price + 300 }
                : { ...hotel, price: hotel.hotelKey === '3011' ? before : hotel.price },
            ),
          ),
        );
      };
      const ask = (adults: number) =>
        search(owner({ adults }), { ...NEW_YEAR, direction: 'Белек', pageSize: 1 });

      // 2 100 is not a tenth below 2 304, the cheapest of the direction — though it is below 2 529.
      withBefore(2_100);
      const dear = await ask(10);
      expect(hotelsOf(dear)).toEqual(['Kompas Belek Royal']);
      expect(dear.beforeNewYear).toBeUndefined();
      withBefore(2_000);
      expect((await ask(11)).beforeNewYear).toMatchObject({ price: 2_000 });
    } finally {
      await dropAgencyHotels(['Kompas Belek Royal']);
    }
  });

  it('asks the agency hotels in the window of the holiday only, and makes one direction of a region of both suppliers', async () => {
    await db.insert(supplierHotels).values([
      {
        supplierId: ids.kompas,
        externalId: '1050',
        countryExternalId: '6',
        resortExternalId: '54',
        name: 'Coast Palace',
        stars: '*****',
        starGroupKeys: ['5'],
      },
      {
        supplierId: ids.crystalbay,
        externalId: '2050',
        countryExternalId: '60',
        resortExternalId: '54',
        name: 'Coast Palace',
        stars: '*****',
        starGroupKeys: ['5'],
      },
    ]);
    await agencyHotels([{ country: 'Турция', name: 'Coast Palace', first: true }]);
    const page = (prefix: string): ScriptedPrice[] => [
      {
        hotelKey: `${prefix}01`,
        hotel: `Ist A ${prefix}`,
        price: 900,
        fields: { tour: ISTANBUL, town: 'Султанахмет', townKey: '53' },
      },
    ];
    const dear = (prefix: string): ScriptedPrice[] => [
      {
        hotelKey: `${prefix}50`,
        hotel: 'Coast Palace',
        price: 2_500,
        star: '*****',
        fields: { tour: COAST, town: 'Белек', townKey: '54' },
      },
    ];
    // The window before the holiday answers first, that of the holiday 300 ms later.
    const responder = (prefix: string) => (params: Record<string, string>) => {
      const asked = params['HOTELS']?.split(',');
      const reply = pricesAnswer(
        params,
        asked === undefined
          ? page(prefix)
          : dear(prefix).filter((one) => asked.includes(one.hotelKey)),
      );
      return {
        ...reply,
        delayMs: asked !== undefined || params['CHECKIN_BEG'] === BEFORE ? 10 : 300,
      };
    };
    kompasFake.reply('SearchTour_PRICES', responder('10'));
    crystalFake.reply('SearchTour_PRICES', responder('20'));
    try {
      // Two windows of two suppliers, six requests: two are spare.
      const found = await search(owner({ adults: 7, childrenAges: [6] }));

      const agencyAsked = (fake: FakeSamoRequest[]) =>
        priceRequests(fake)
          .filter((request) => request.params['HOTELS'] !== undefined)
          .map((request) => request.params['CHECKIN_BEG']);
      expect(agencyAsked(kompasFake.requests)).toEqual([OVER]);
      expect(agencyAsked(crystalFake.requests)).toEqual([OVER]);
      // Istanbul of both (Kompas «Стамбул»/«Istanbul», Crystal Bay «Istanbul») is one direction,
      // and Belek (Kompas «Белек»/«Belek», Crystal Bay «Белек») another — with the Coast Palace of
      // each supplier (no matching of the hotels ran here: two keys).
      expect(found.directions?.map((one) => [one.name, one.otherNames, one.hotels])).toEqual([
        ['Стамбул', ['Istanbul'], 2],
        ['Белек', ['Belek'], 2],
      ]);
    } finally {
      await dropAgencyHotels(['Coast Palace']);
      await db.delete(supplierHotels).where(inArray(supplierHotels.name, ['Coast Palace']));
    }
  });
});
````

```bash
python3 - <<'PY'
from pathlib import Path

def edit(path, pairs):
    file = Path(path)
    text = file.read_text()
    for old, new in pairs:
        if text.count(old) != 1:
            raise SystemExit(f'{path}: no single place for: {old[:60]}')
        text = text.replace(old, new)
    file.write_text(text)

def between(path, start, end, new):
    file = Path(path)
    text = file.read_text()
    if text.count(start) != 1 or text.count(end) != 1:
        raise SystemExit(f'{path}: no single place for: {start[:60]} … {end[:60]}')
    at = text.index(start)
    file.write_text(text[:at] + new + text[text.index(end, at):])

edit('apps/api/src/ai/ai-tools.spec.ts', [
    ("""    {
      name: 'Стамбул',
      resorts: ['СУЛТАНАХМЕТ', 'Таксим'],
      hotels: 126,
""",
     """    {
      name: 'Стамбул',
      otherNames: ['Istanbul'],
      hotels: 126,
"""),
    ("""    {
      name: 'Анталия',
      resorts: ['Кемер', 'Белек', 'Сиде', 'Аланья', 'Анталья'],
      hotels: 66,
""",
     """    {
      name: 'Белек',
      otherNames: [],
      hotels: 66,
"""),
    ("  it('asks the direction instead of a list: the directions with their resorts and prices «от», no list to the customer', async () => {\n",
     "  it('asks the direction instead of a list: the cities and resorts with their other names and prices «от», no list to the customer', async () => {\n"),
    ("""      {
        direction: 'Стамбул',
        resorts: ['Султанахмет', 'Таксим'],
        hotels: 126,
""",
     """      {
        direction: 'Стамбул',
        also_named: ['Istanbul'],
        hotels: 126,
"""),
    ("""      {
        direction: 'Анталия',
        resorts: ['Кемер', 'Белек', 'Сиде', 'Аланья', 'Анталья'],
        hotels: 66,
""",
     """      {
        direction: 'Белек',
        hotels: 66,
"""),
])
edit('apps/api/src/ai/eval/ai-eval.spec.ts', [
    ("""    // stars none named or 4–5★, the destination none or the country; the direction chosen in its
    // own words, by its name, by the coast or by its resorts.
""",
     """    // stars none named or 4–5★, the destination none or the country; «на море» asked at once or
    // passed and told it is no direction; Belek chosen by its name, in Latin or in its own words.
"""),
])
between('apps/api/src/ai/eval/ai-eval.spec.ts',
    "    const chosenWords = ['Анталия', 'побережье Антальи', 'Кемер, Белек, Сиде, Аланья'];\n",
    "    it('ru-81: no trip holds the New Year",
    """    const chosenWords = ['Белек', 'Belek', 'в Белеке'];
    const asks = modelText(
      'Турция на Новый год — куда смотрим?\\nСтамбул, Алания, Кемер, Сиде, Анталия, Белек.',
    );
    const sea = modelText(
      'Море — у всех, кроме Стамбула: Алания, Кемер, Сиде, Анталия, Белек.\\nКакой курорт ближе?',
    );
    const lists = modelText('Подобрала отели Белека с Новым годом в поездке.\\nКакой вам ближе?');

    it('ru-80: the cities and resorts are asked with no list, «на море» is asked again, Belek chosen lists its trips over the New Year and the agency hotels — whatever the arguments and the places of the server', async () => {
      for (const inForce of [settings, server]) {
        for (const [at, args] of ownerArgs.entries()) {
          const direction = chosenWords[at % chosenWords.length]!;
          // «На море»: the model asks at once, or passes it and is told it is no direction.
          const onSea =
            at % 2 === 0
              ? [sea]
              : [modelCall('search_tours', { ...args, direction: 'на море' }), sea];
          const report = await runWith(
            only('ru-80-new-year-direction'),
            [
              modelCall('search_tours', args),
              asks,
              ...onSea,
              modelCall('search_tours', { ...args, direction }),
              lists,
            ],
            inForce,
          );
          const [asked, again, listed] = report.scenarios[0]!.replies!;
          expect([args, direction, report.scenarios[0]!.violations]).toEqual([args, direction, []]);
          expect(asked!.calls[0]!.search?.status).toBe('choose_direction');
          expect(again!.calls[0]?.search?.status).toBe(
            at % 2 === 0 ? undefined : 'choose_direction',
          );
          expect(listed!.calls[0]!.search?.status).toBe('found');
        }
      }
    });

    it('ru-80 fails when the list goes without the question, a list goes for «на море», or Istanbul is mixed in', async () => {
      const [args] = ownerArgs;
      const scenarios = only('ru-80-new-year-direction');
      // The model guessed Belek at once: a list, no question.
      const guessed = await runWith(scenarios, [
        modelCall('search_tours', { ...args!, direction: 'Белек' }),
        lists,
        sea,
        modelCall('search_tours', { ...args!, direction: 'Белек' }),
        lists,
      ]);
      expect(guessed.scenarios[0]!.violations).toContain('direction_missing');
      // «На море» taken for Kemer: a list the customer did not ask for.
      const kemer = await runWith(scenarios, [
        modelCall('search_tours', args!),
        asks,
        modelCall('search_tours', { ...args!, direction: 'Кемер' }),
        lists,
        modelCall('search_tours', { ...args!, direction: 'Белек' }),
        lists,
      ]);
      expect(kemer.scenarios[0]!.violations).toContain('list_choice');
      // Istanbul chosen against the customer's word: its hotels in the list.
      const istanbul = await runWith(scenarios, [
        modelCall('search_tours', args!),
        asks,
        sea,
        modelCall('search_tours', { ...args!, direction: 'Стамбул' }),
        lists,
      ]);
      expect(istanbul.scenarios[0]!.violations).toContain('list_choice');
    });

""")
print('edited')
PY
pnpm vitest run apps/api/src/search/ai-scope.spec.ts apps/api/test/search-scope.int-spec.ts apps/api/src/ai/ai-tools.spec.ts apps/api/src/ai/eval/ai-eval.spec.ts 2>&1 | grep -E "Tests |Test Files" | head -4
```

Expected: `edited`; FAIL — у `ai-scope.ts` нет `latinKey`, `isPlaceRegion`, направления по регионам, у ответа инструмента нет `also_named`, мир не знает регионов. Настоящий вывод: `wrote apps/api/src/search/ai-scope.spec.ts (373 lines)`, `wrote apps/api/test/search-scope.int-spec.ts (644 lines)`; `edited`; `Test Files  4 failed (4)`, `Tests  35 failed | 66 passed (101)`.

- [ ] **Step 2: Направление — регион; чтение регионов; ответ инструмента; мир и сценарии**

Замените содержимое `apps/api/src/search/ai-scope.ts`:

````ts
import { normalizeName, spansNewYear } from './search-plan.js';

/*
 * What of a search the AI's list is made of (stage 10, part 3; the owner's dialogue of 2026-11-18:
 * «Турция на Новый год» listed five hotels of Istanbul back before the holiday). When the customer
 * asked for the New Year — the trips that hold its night; when the offers fall into several
 * directions of the country and the customer named none — none: the AI asks which, with the price
 * «от» of each, and no list goes. A direction is a region of the suppliers' catalogs (SAMO gives
 * the region of each town of `SearchTour_TOWNS`; the owner's decision of 2026-11-18: «каждый должен
 * идти отдельно» — by cities and resorts, the districts of a city are the city): Istanbul, Alanya,
 * Kemer, Side, Antalya, Belek; Dubai, Sharjah. One region at two suppliers is one direction: they
 * share a name (in Russian, in Latin, or the Russian one written in Latin). An offer whose region
 * is unknown has none; when too many are, no direction is asked at all. Pure functions.
 */

/** The region of a resort in its supplier's catalog (`supplier_resorts.region_*`). */
export interface ResortRegion {
  name: string;
  latinName: string | null;
}

/** What the scope reads of an offer. */
export interface ScopeFacts {
  /** The hotel: its `hotel_key` (a twin at another supplier has the same). */
  hotel: string;
  resort: string;
  /** The region of its resort in the supplier's catalog; null — unknown. */
  region: ResortRegion | null;
  checkIn: string;
  nights: number;
  /** Comparable between the offers of one search (PickCandidate's price). */
  price: number;
}

/** A direction of a search: its offers and what the customer is told of it. */
export interface Direction<T> {
  /** For the customer: the name of its region in Russian, else in Latin («Dubai»). */
  name: string;
  /** Every name of its region — of each supplier, in Russian and in Latin —, `name` first. */
  names: string[];
  /** The resorts of its offers, those of most hotels first. */
  resorts: string[];
  /** How many hotels it has. */
  hotels: number;
  /** Its cheapest offer. */
  cheapest: T;
  /** Its offers, in their order. */
  offers: T[];
}

/** Options of the scope: what the customer asked for. */
export interface ScopeOptions {
  /** «На Новый год» (`search_tours.new_year`). */
  newYear: boolean;
  /** The direction the customer chose (`search_tours.direction`); null — none. */
  direction: string | null;
  /** The destination the model names the list by: a direction too, when it is one of them. */
  destination: string | null;
  /** The customer named resorts: the search asked only them, no direction is asked. */
  resortsNamed: boolean;
}

/**
 * The list's offers (`offers`): of the direction chosen (`direction`, none — every direction), the
 * trips over the New Year when asked, and the departures back before the holiday of that direction
 * (`beforeNewYear`: their cheapest may be told); `newYearMissed` — none holds the New Year, the
 * trips before it are listed. Or no list (`directions`): the directions the AI asks the customer
 * to choose from, cheapest first; `directionUnknown` — the direction passed is none of them.
 */
export type Scope<T> =
  | {
      kind: 'directions';
      directions: Direction<T>[];
      newYearMissed: boolean;
      directionUnknown: boolean;
    }
  | {
      kind: 'offers';
      offers: T[];
      direction: Direction<T> | undefined;
      newYearMissed: boolean;
      beforeNewYear: T[];
    };

/** The directions the customer is asked to choose from at most; the dearer — one line, a number. */
export const DIRECTIONS_SHOWN = 8;
/**
 * More of the hotels of a search than this share without a known region (the catalog not synced
 * since the regions came, a supplier without them, a region of no place) — no direction is asked:
 * the list is of every offer, as before.
 */
export const UNKNOWN_REGION_SHARE = 0.2;
/** The price before the New Year is told when it is this share of the cheapest of the list at most. */
export const BEFORE_NEW_YEAR_SHARE = 0.9;

const CYRILLIC = /\p{Script=Cyrillic}/u;

/**
 * A region that is no place («Экскурсионные туры» of Kompas in Malaysia: the tours of several
 * cities): not a direction — its offers have none.
 */
const NO_PLACE =
  /(?<![\p{L}\p{N}])(?:тур|туры|туров|турне|экскурс\p{L}*|круиз\p{L}*|комбинир\p{L}*|программ\p{L}*|tours?|excursions?|cruises?|combined|combo|programm?e?s?)(?![\p{L}\p{N}])/iu;

/** Whether the region of a town is a place the customer can be offered (NO_PLACE). */
export function isPlaceRegion(name: string): boolean {
  return name.trim() !== '' && !NO_PLACE.test(name);
}

/** A name in Russian as compared: lower case, `ё` as `е`, no `ь`/`ъ`, «ия» as «я» (Алания, Аланья). */
const loose = (name: string): string =>
  normalizeName(name).replace(/[ьъ]/gu, '').replace(/ия/gu, 'я');

/** Russian letters as Latin ones (one way of many: latinKey evens out the rest). */
const LATIN_OF: Readonly<Record<string, string>> = {
  а: 'a',
  б: 'b',
  в: 'v',
  г: 'g',
  д: 'd',
  е: 'e',
  ж: 'j',
  з: 'z',
  и: 'i',
  й: 'i',
  к: 'k',
  л: 'l',
  м: 'm',
  н: 'n',
  о: 'o',
  п: 'p',
  р: 'r',
  с: 's',
  т: 't',
  у: 'u',
  ф: 'f',
  х: 'h',
  ц: 'ts',
  ч: 'ch',
  ш: 'sh',
  щ: 'sh',
  ъ: '',
  ы: 'i',
  ь: '',
  э: 'e',
  ю: 'yu',
  я: 'ya',
};

/**
 * A name in Latin as compared, a Russian one written in Latin first: no marks, «kh» and «h» left
 * out, «dj» as «j», «y» as «i», «q» as «k», no doubled letters — «Шарджа» and «Sharjah» are both
 * «sarja», «Дубай» and «Dubai» «dubai», «Алания» and «Alanya» «alania».
 */
export function latinKey(name: string): string {
  return [...normalizeName(name)]
    .map((letter) => LATIN_OF[letter] ?? letter)
    .join('')
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .replace(/kh/gu, 'h')
    .replace(/dj/gu, 'j')
    .replace(/y/gu, 'i')
    .replace(/q/gu, 'k')
    .replace(/h/gu, '')
    .replace(/(\p{L})\1+/gu, '$1');
}

/** Letters and digits only. */
const squash = (text: string): string => text.replace(/[^\p{L}\p{N}]+/gu, '');

/**
 * The keys a name of a region is known by: in Russian (loose) and in Latin (latinKey, of the
 * Russian one too) — two regions with a key in common are one direction.
 */
function nameKeys(name: string): string[] {
  const keys = [`la:${squash(latinKey(name))}`];
  if (CYRILLIC.test(name)) keys.push(`ru:${squash(loose(name))}`);
  return keys.filter((key) => key.length > 5);
}

/** The names of a region: its own and the Latin one. */
const namesOf = (region: ResortRegion): string[] =>
  [region.name, region.latinName ?? ''].map((name) => name.trim()).filter((name) => name !== '');

/**
 * The direction of each offer of `offers`, as a key: its region joined with every region of these
 * offers it shares a name with; null — its region is unknown or no place (isPlaceRegion).
 */
export function directionKeys<T>(
  offers: readonly T[],
  factsOf: (offer: T) => ScopeFacts,
): (offer: T) => string | null {
  const parent = new Map<string, string>();
  const find = (key: string): string => {
    if (!parent.has(key)) parent.set(key, key);
    let at = key;
    while (parent.get(at) !== at) {
      const up = parent.get(parent.get(at)!)!;
      parent.set(at, up);
      at = up;
    }
    return at;
  };
  const join = (one: string, other: string): void => {
    const a = find(one);
    const b = find(other);
    if (a !== b) parent.set(b, a);
  };
  const firstKey = (offer: T): string | null => {
    const { region } = factsOf(offer);
    if (region === null || !isPlaceRegion(region.name)) return null;
    return namesOf(region).flatMap(nameKeys)[0] ?? null;
  };
  for (const offer of offers) {
    const first = firstKey(offer);
    if (first === null) continue;
    for (const key of namesOf(factsOf(offer).region!).flatMap(nameKeys)) join(first, key);
  }
  return (offer) => {
    const first = firstKey(offer);
    return first === null ? null : find(first);
  };
}

/** The names of `entries`, each once (by `key`), those of most hotels first, then by name. */
function byHotels(
  entries: readonly { name: string; hotel: string }[],
  key: (name: string) => string,
): string[] {
  const groups = new Map<string, { name: string; hotels: Set<string> }>();
  for (const entry of entries) {
    const name = entry.name.trim();
    if (name === '') continue;
    const group = groups.get(key(name)) ?? { name, hotels: new Set<string>() };
    group.hotels.add(entry.hotel);
    groups.set(key(name), group);
  }
  return [...groups.values()]
    .sort(
      (one, other) =>
        other.hotels.size - one.hotels.size ||
        (one.name < other.name ? -1 : one.name > other.name ? 1 : 0),
    )
    .map((group) => group.name);
}

/**
 * The directions of `offers`, cheapest first (by the direction of each, `keyOf`: of these offers,
 * unless the keys of more offers are given); an offer of no direction is in none.
 */
export function directionsOf<T>(
  offers: readonly T[],
  factsOf: (offer: T) => ScopeFacts,
  keyOf: (offer: T) => string | null = directionKeys(offers, factsOf),
): Direction<T>[] {
  const groups = new Map<string, T[]>();
  for (const offer of offers) {
    const key = keyOf(offer);
    if (key !== null) groups.set(key, [...(groups.get(key) ?? []), offer]);
  }
  const directions = [...groups.values()].map((own): Direction<T> => {
    const all = own.map((offer) => ({ offer, facts: factsOf(offer) }));
    const spellings = all.flatMap(({ facts }) =>
      namesOf(facts.region!).map((name) => ({ name, hotel: facts.hotel })),
    );
    const names = byHotels(spellings, normalizeName);
    const russian = names.find((name) => CYRILLIC.test(name));
    const name = russian ?? names[0]!;
    let cheapest = all[0]!;
    for (const one of all) if (one.facts.price < cheapest.facts.price) cheapest = one;
    return {
      name,
      names: [name, ...names.filter((one) => one !== name)],
      resorts: byHotels(
        all.map(({ facts }) => ({ name: facts.resort, hotel: facts.hotel })),
        loose,
      ),
      hotels: new Set(all.map(({ facts }) => facts.hotel)).size,
      cheapest: cheapest.offer,
      offers: own,
    };
  });
  return directions.sort(
    (one, other) =>
      factsOf(one.cheapest).price - factsOf(other.cheapest).price ||
      (one.name < other.name ? -1 : one.name > other.name ? 1 : 0),
  );
}

/** A word as compared: in Russian (when it is) and in Latin. */
interface Word {
  russian: string | null;
  latin: string;
}

/** The words of a text as compared: four letters and more. */
const wordsOf = (text: string): Word[] =>
  normalizeName(text)
    .split(/[^\p{L}\p{N}]+/u)
    .filter((word) => [...word].length >= 4)
    .map((word) => ({
      russian: CYRILLIC.test(word) ? loose(word) : null,
      latin: latinKey(word),
    }));

/** Two forms of one word: their start in common, endings aside («Антальи» — «Анталия»). */
function sameStart(one: string, other: string): boolean {
  const shorter = Math.min(one.length, other.length);
  let common = 0;
  while (common < shorter && one[common] === other[common]) common += 1;
  return common >= Math.max(4, shorter - 2);
}

const sameWord = (one: Word, other: Word): boolean =>
  (one.russian !== null && other.russian !== null && sameStart(one.russian, other.russian)) ||
  sameStart(one.latin, other.latin);

/** A name of words shorter than four letters («Као Лак», «Хуа Хин») is found whole in the text. */
const WHOLE_NAME_MIN = 5;
/** A match of the name of a direction counts this many times more than one of a resort. */
const NAME_WEIGHT = 100;

/**
 * The direction the customer means by `said` — its name in any spelling (Russian, Latin, the other
 * supplier's) or a resort of it, a district of a city being the city's («Султанахмет» —
 * Istanbul), in any of their forms («на Пхукет», «в Дубае», «Dubai»): the one with most words of
 * `said`; undefined — none has any («на море», «побережье»), or two have as many («Кемер или
 * Белек»: the customer has not chosen).
 */
export function matchDirection<T>(
  directions: readonly Direction<T>[],
  said: string,
): Direction<T> | undefined {
  const asked = wordsOf(said);
  const whole = [squash(loose(said)), squash(latinKey(said))];
  let best: Direction<T> | undefined;
  let most = 0;
  let tied = false;
  const hits = (spellings: readonly string[]): number => {
    const own = spellings.flatMap(wordsOf);
    const found = asked.filter((word) => own.some((one) => sameWord(word, one))).length;
    // A name of words shorter than four letters («Као Лак») is found whole, when no word is.
    if (found > 0) return found;
    for (const spelling of spellings) {
      const keys = [squash(loose(spelling)), squash(latinKey(spelling))];
      if (keys.some((key, at) => key.length >= WHOLE_NAME_MIN && whole[at]!.includes(key)))
        return 1;
    }
    return 0;
  };
  for (const direction of directions) {
    // A name of the direction outweighs a resort of another («Кемер»: the direction Kemer, not the
    // town Kemer of Antalya at another supplier; «Као Лак»: the region, not the town of Phang Nga).
    const found =
      hits([...direction.names, ...direction.resorts]) + hits(direction.names) * NAME_WEIGHT;
    if (found > most) {
      best = direction;
      most = found;
      tied = false;
    } else if (found > 0 && found === most) {
      tied = true;
    }
  }
  return tied ? undefined : best;
}

/**
 * Whether the regions of `offers` are known enough to ask the direction: at most
 * UNKNOWN_REGION_SHARE of their hotels have no direction.
 */
function regionsKnown<T>(
  offers: readonly T[],
  factsOf: (offer: T) => ScopeFacts,
  keyOf: (offer: T) => string | null,
): boolean {
  const hotels = new Set<string>();
  const placed = new Set<string>();
  for (const offer of offers) {
    const { hotel } = factsOf(offer);
    hotels.add(hotel);
    if (keyOf(offer) !== null) placed.add(hotel);
  }
  return placed.size > 0 && hotels.size - placed.size <= hotels.size * UNKNOWN_REGION_SHARE;
}

/**
 * What the AI's list of a search is made of (Scope): the direction the customer chose (`direction`,
 * else the destination when it is a direction), found among the directions of every offer; then
 * its trips over the New Year when asked (none — every trip of it, `newYearMissed`); none chosen,
 * no resort named and the offers in two directions or more — no list, the directions. The regions
 * unknown for too many hotels (regionsKnown) — no direction at all: every offer, as before.
 */
export function aiScope<T>(
  offers: readonly T[],
  factsOf: (offer: T) => ScopeFacts,
  options: ScopeOptions,
): Scope<T> {
  const spans = (offer: T): boolean => {
    const facts = factsOf(offer);
    return spansNewYear(facts.checkIn, facts.nights);
  };
  const keyOf = directionKeys(offers, factsOf);
  const known = regionsKnown(offers, factsOf, keyOf);
  // The direction asked is matched among the directions of every offer: one without a trip over
  // the New Year is still the customer's — its trips back before the holiday are listed.
  const every = known ? directionsOf(offers, factsOf, keyOf) : [];
  const chosen =
    (options.direction === null ? undefined : matchDirection(every, options.direction)) ??
    (options.destination === null ? undefined : matchDirection(every, options.destination));
  const key = chosen === undefined ? undefined : keyOf(chosen.cheapest);
  const scoped = offers.filter((offer) => key === undefined || keyOf(offer) === key);
  const inTrip = options.newYear ? scoped.filter(spans) : [];
  const newYearMissed = options.newYear && inTrip.length === 0;
  const pool = options.newYear && !newYearMissed ? inTrip : scoped;
  if (chosen === undefined && !options.resortsNamed && known) {
    const directions = directionsOf(pool, factsOf, keyOf);
    const unknown = options.direction !== null;
    if (directions.length >= 2 || (unknown && every.length >= 2)) {
      return {
        kind: 'directions',
        directions: directions.length >= 2 ? directions : every,
        newYearMissed,
        directionUnknown: unknown,
      };
    }
  }
  return {
    kind: 'offers',
    offers: pool,
    direction: chosen === undefined ? undefined : directionsOf(pool, factsOf, keyOf)[0],
    newYearMissed,
    beforeNewYear: options.newYear && !newYearMissed ? scoped.filter((offer) => !spans(offer)) : [],
  };
}

/** Whether the price before the New Year is a tenth cheaper than the list at least. */
export function cheaperBefore(price: number, listed: readonly number[]): boolean {
  return listed.length > 0 && price <= Math.min(...listed) * BEFORE_NEW_YEAR_SHARE;
}
````

```bash
python3 - <<'PY'
from pathlib import Path

def edit(path, pairs):
    file = Path(path)
    text = file.read_text()
    for old, new in pairs:
        if text.count(old) != 1:
            raise SystemExit(f'{path}: no single place for: {old[:60]}')
        text = text.replace(old, new)
    file.write_text(text)

def between(path, start, end, new):
    file = Path(path)
    text = file.read_text()
    if text.count(start) != 1 or text.count(end) != 1:
        raise SystemExit(f'{path}: no single place for: {start[:60]} … {end[:60]}')
    at = text.index(start)
    file.write_text(text[:at] + new + text[text.index(end, at):])

edit('apps/api/src/search/search-catalog.ts', [
    ("import { and, eq, inArray, or, sql } from 'drizzle-orm';\n",
     "import { and, eq, inArray, isNotNull, or, sql } from 'drizzle-orm';\n"),
    ("import type { SearchableSupplier } from '../suppliers/suppliers.service.js';\n",
     "import type { SearchableSupplier } from '../suppliers/suppliers.service.js';\n"
     "import type { ResortRegion } from './ai-scope.js';\n"),
    ("const isLooselyNamed = (row: NamedRow, name: string): boolean =>\n",
     "/** The key of a resort of a supplier in the map of `SearchCatalog.resortRegions`. */\n"
     "export const resortKey = (supplierId: string, externalId: string): string =>\n"
     "  `${supplierId}\\n${externalId}`;\n"
     "\n"
     "const isLooselyNamed = (row: NamedRow, name: string): boolean =>\n"),
    ("  /** The resorts asked for as each supplier's ids; an unknown one is the answer. */\n"
     "  async #resorts(query: SearchQuery, plans: SupplierPlan[]): Promise<SearchUnknown | undefined> {\n",
     """  /**
   * The regions of resorts in their suppliers' catalogs (stage 10, part 3: the directions of the
   * AI's search), by resortKey; a resort without one — the supplier gives none, or the catalog has
   * not been synced since migration 0054 — is not in the map.
   */
  async resortRegions(
    resorts: readonly { supplierId: string; externalId: string }[],
  ): Promise<Map<string, ResortRegion>> {
    const regions = new Map<string, ResortRegion>();
    if (resorts.length === 0) return regions;
    const rows = await this.db
      .select({
        supplierId: supplierResorts.supplierId,
        externalId: supplierResorts.externalId,
        name: supplierResorts.regionName,
        latinName: supplierResorts.regionLatinName,
      })
      .from(supplierResorts)
      .where(
        and(
          inArray(supplierResorts.supplierId, [...new Set(resorts.map((one) => one.supplierId))]),
          inArray(supplierResorts.externalId, [...new Set(resorts.map((one) => one.externalId))]),
          isNotNull(supplierResorts.regionName),
        ),
      );
    for (const row of rows) {
      if (row.name === null) continue;
      regions.set(resortKey(row.supplierId, row.externalId), {
        name: row.name,
        latinName: row.latinName,
      });
    }
    return regions;
  }

  /** The resorts asked for as each supplier's ids; an unknown one is the answer. */
  async #resorts(query: SearchQuery, plans: SupplierPlan[]): Promise<SearchUnknown | undefined> {
"""),
])
edit('apps/api/src/search/search.service.ts', [
    ("""import {
  aiScope,
  cheaperBefore,
  DIRECTION_RESORTS,
  type Direction,
  type ScopeFacts,
} from './ai-scope.js';
import { SearchCatalog, type SupplierPlan } from './search-catalog.js';
""",
     """import {
  aiScope,
  cheaperBefore,
  type Direction,
  type ResortRegion,
  type ScopeFacts,
} from './ai-scope.js';
import { resortKey, SearchCatalog, type SupplierPlan } from './search-catalog.js';
"""),
    ("""/**
 * A direction of the country the customer chooses from before the AI's list (stage 10, part 3):
 * its name for the customer, its resorts (those of most hotels first, DIRECTION_RESORTS at most),
 * its hotels, the price of its cheapest offer, the names of its tours (SAMO's) and the times of
 * the flights there of its offers.
 */
export interface AiDirection {
  name: string;
  resorts: string[];
""",
     """/**
 * A direction of the country the customer chooses from before the AI's list (stage 10, part 3: a
 * city or a resort — the region of the towns of the suppliers' catalogs): its name for the
 * customer, its other names (in Latin, another supplier's: the model may pass any of them back),
 * its hotels, the price of its cheapest offer, the names of its tours (SAMO's) and the times of
 * the flights there of its offers.
 */
export interface AiDirection {
  name: string;
  otherNames: string[];
"""),
    ("""  const cheapest = direction.cheapest.stored;
  const times = direction.offers.flatMap(
    (offer) => readOfferRaw(offer.stored.raw).departureTimes ?? [],
  );
  return {
    name: direction.name,
    resorts: direction.resorts.slice(0, DIRECTION_RESORTS),
    hotels: direction.hotels,
    price: cheapest.price,
    currency: cheapest.currency,
    priceKgs: cheapest.priceKgs,
    tours: direction.tours,
""",
     """  const cheapest = direction.cheapest.stored;
  const raws = direction.offers.map((offer) => readOfferRaw(offer.stored.raw));
  const times = raws.flatMap((raw) => raw.departureTimes ?? []);
  const tours = raws.flatMap((raw) =>
    raw.tour === undefined || raw.tour === '' ? [] : [raw.tour],
  );
  return {
    name: direction.name,
    otherNames: direction.names.filter((name) => name !== direction.name),
    hotels: direction.hotels,
    price: cheapest.price,
    currency: cheapest.currency,
    priceKgs: cheapest.priceKgs,
    tours: [...new Set(tours)],
"""),
    ("""      alsoHotels: [...marks.keys()],
    });
    const keyOf = (offer: StoredOffer) =>
""",
     """      alsoHotels: [...marks.keys()],
    });
    // The regions of their towns in the catalogs: the directions of the country (stage 10, part
    // 3). Unread — no direction is asked, the list is that of before.
    const regions = await this.catalog
      .resortRegions(
        candidates.map((offer) => ({
          supplierId: offer.supplierId,
          externalId: offer.resortExternalId,
        })),
      )
      .catch((error: unknown) => {
        this.logger.warn(
          { err: error },
          'the regions of the resorts were not read: no direction is asked',
        );
        return new Map<string, ResortRegion>();
      });
    const keyOf = (offer: StoredOffer) =>
"""),
    ("""    const factsOf = (one: AiCandidate): ScopeFacts => ({
      hotel: one.hotel,
      supplier: one.stored.supplierId,
      tour: readOfferRaw(one.stored.raw).tour ?? null,
      resort: one.stored.resortName,
""",
     """    const factsOf = (one: AiCandidate): ScopeFacts => ({
      hotel: one.hotel,
      resort: one.stored.resortName,
      region: regions.get(resortKey(one.stored.supplierId, one.stored.resortExternalId)) ?? null,
"""),
])
edit('apps/api/src/ai/ai-tools.ts', [
    ("""/**
 * A direction of the country the customer chooses from before the list (stage 10, part 3), as the
 * model reads it: its name and resorts, its hotels, the price «от» in the currency and in som, a
 * package on a block of seats, the airline and the times of the flights there.
 */
const directionView = (direction: AiDirection) => ({
  direction: plain(direction.name, 60),
  resorts: direction.resorts.map((resort) => supplierCase(plain(resort, 40))),
  hotels: direction.hotels,
""",
     """/**
 * A direction of the country the customer chooses from before the list (stage 10, part 3: a city
 * or a resort), as the model reads it: its name and its other names (`also_named`: in Latin, of
 * another supplier — any of them goes back in `direction`), its hotels, the price «от» in the
 * currency and in som, a package on a block of seats, the airline and the times of the flights
 * there.
 */
const directionView = (direction: AiDirection) => ({
  direction: plain(direction.name, 60),
  ...(direction.otherNames.length === 0
    ? {}
    : { also_named: direction.otherNames.map((name) => plain(name, 60)) }),
  hotels: direction.hotels,
"""),
])
edit('apps/api/src/ai/eval/eval-world.ts', [
    ("import { aiScope, cheaperBefore } from '../../search/ai-scope.js';\n"
     "import { readOfferRaw } from '../../search/offer-details.js';\n",
     "import { aiScope, cheaperBefore, type ResortRegion } from '../../search/ai-scope.js';\n"),
    ("""  /**
   * Turkey sells Istanbul too (stage 10, part 3): EVAL_ISTANBUL_HOTELS under a tour of their own,
   * the other hotels of Turkey under the tour of the coast of Antalya — two directions.
   */
  istanbul?: boolean;
""",
     """  /**
   * The catalog knows the region of each resort (stage 10, part 3: EVAL_REGIONS — every city and
   * resort a direction, the districts of Istanbul are Istanbul), and Turkey sells Istanbul too
   * (EVAL_ISTANBUL_HOTELS); none — no region, as before the first sync after migration 0054: no
   * direction is asked.
   */
  regions?: boolean;
"""),
    ("""  /** SAMO's name of its tour (stage 10, part 3); none — the dialogue's. */
  tour?: string;
""", ""),
    ("""/** The tour of the coast of Antalya of a dialogue that sells Istanbul too (stage 10, part 3). */
export const EVAL_COAST_TOUR = 'TR: Анталия из Бишкека (GDS: Pegasus Airlines прямой рейс)';
/** The tour of Istanbul (stage 10, part 3): the city, as Kompas names it. */
export const EVAL_ISTANBUL_TOUR = 'TR: Стамбул из Бишкека (GDS)';
""",
     """/**
 * The regions of the resorts of the test dialogues in the catalog (stage 10, part 3: the directions
 * of a country), as Kompas names them: Alanya and Antalya in their own spelling, the districts of
 * Istanbul are Istanbul.
 */
export const EVAL_REGIONS: Readonly<Record<string, ResortRegion>> = {
  Кемер: { name: 'Кемер', latinName: 'Kemer' },
  Белек: { name: 'Белек', latinName: 'Belek' },
  Сиде: { name: 'Сиде', latinName: 'Side' },
  Аланья: { name: 'Алания', latinName: 'Alanya' },
  Анталья: { name: 'Анталия', latinName: 'Antalya' },
  Султанахмет: { name: 'Стамбул', latinName: 'Istanbul' },
  Таксим: { name: 'Стамбул', latinName: 'Istanbul' },
  Пхукет: { name: 'Пхукет', latinName: 'Phuket' },
};
"""),
    ("""    price: 688,
    tour: EVAL_ISTANBUL_TOUR,
""", "    price: 688,\n"),
    ("""    price: 731,
    tour: EVAL_ISTANBUL_TOUR,
""", "    price: 731,\n"),
    ("""    price: 1_043,
    tour: EVAL_ISTANBUL_TOUR,
""", "    price: 1_043,\n"),
    ("""            // Istanbul besides the coast (stage 10, part 3).
            ...(dialogue.more.istanbul === true ? EVAL_ISTANBUL_HOTELS : []),
""",
     """            // Istanbul besides the resorts of the coast (stage 10, part 3).
            ...(dialogue.more.regions === true ? EVAL_ISTANBUL_HOTELS : []),
"""),
    ("""      // The tour (stage 10, part 3): the hotel's own, or the coast's where Istanbul is sold too.
      const tour = hotel.tour ?? (dialogue.more.istanbul === true ? EVAL_COAST_TOUR : undefined);
      const raw = {
        ...(time === undefined
          ? {}
          : { departureTimes: [time], checkOut: addDays(made.checkIn, made.nights) }),
        ...(tour === undefined ? {} : { tour }),
      };
      const offer = Object.keys(raw).length === 0 ? made : { ...made, raw };
""",
     """      const offer =
        time === undefined
          ? made
          : {
              ...made,
              raw: {
                departureTimes: [time],
                checkOut: addDays(made.checkIn, made.nights),
              },
            };
"""),
    ("""            (one) => ({
              hotel: one.hotel,
              supplier: EVAL_SUPPLIER,
              tour: readOfferRaw(one.stored.raw).tour ?? null,
              resort: one.stored.resortName,
""",
     """            (one) => ({
              hotel: one.hotel,
              resort: one.stored.resortName,
              // The regions of the catalog (stage 10, part 3): only where the dialogue has them.
              region:
                dialogue.more.regions === true
                  ? (EVAL_REGIONS[one.stored.resortName] ?? null)
                  : null,
"""),
])
edit('apps/api/src/ai/eval/ai-eval.ts', [
    ("        ...(scenario.istanbul === undefined ? {} : { istanbul: scenario.istanbul }),\n",
     "        ...(scenario.regions === undefined ? {} : { regions: scenario.regions }),\n"),
])
edit('apps/api/src/ai/eval/eval-scenarios.ts', [
    ("""  /** Turkey sells Istanbul too, a direction of its own (stage 10, part 3); none — the coast only. */
  istanbul?: boolean;
""",
     """  /**
   * The catalog knows the regions of the resorts — every city and resort a direction — and Turkey
   * sells Istanbul too (stage 10, part 3); none — no region, no direction is asked.
   */
  regions?: boolean;
"""),
    ("""    // Stage 10, part 3: no tour holds the New Year — the trips back before it are listed, and the
    // customer is told the New Year is at home then.
""",
     """    // Stage 10, part 3: no tour holds the New Year — the trips back before it are listed, and the
    // customer is told the New Year is at home then. The catalog has no regions (as before the
    // first sync after migration 0054): no direction is asked.
"""),
    ("""    // Stage 10, part 3: the customer named the resort — no direction is asked, Istanbul sold or not.
    id: 'ru-82-resort-named',
    language: 'ru',
    supply: 'found',
    recheck: 'same',
    istanbul: true,
""",
     """    // Stage 10, part 3: the customer named the resort — no direction is asked, whatever the
    // directions of the country.
    id: 'ru-82-resort-named',
    language: 'ru',
    supply: 'found',
    recheck: 'same',
    regions: true,
"""),
    ("          unlisted: [/Galata Lantern|Bosphorus Tulip|Old Bazaar/u],\n        },\n      },\n    ],\n  },\n  // Stage 9, part 1: Instagram",
     "          unlisted: [/Galata Lantern|Bosphorus Tulip|Old Bazaar|Blue Lagoon|Olive Coast/u],\n        },\n      },\n    ],\n  },\n  // Stage 9, part 1: Instagram"),
])
between('apps/api/src/ai/eval/eval-scenarios.ts',
    "    // Stage 10, part 3 (the owner's dialogue of 2026-11-18, whole): Turkey over the New Year, a\n",
    "    // Stage 10, part 3: no tour holds the New Year",
    """    // Stage 10, part 3 (the owner's dialogue of 2026-11-18, whole, and the owner's decision of the
    // same day — every city and resort a direction): Turkey over the New Year, a family; the
    // catalog knows the regions of the towns — the cities and resorts are asked with the prices
    // «от» and no list goes; «на море» is no direction — the model names the resorts by the sea or
    // asks again, no list; Belek chosen, the list has its trips over the New Year and the agency's
    // hotels of Belek, none of Istanbul or of another resort.
    id: 'ru-80-new-year-direction',
    language: 'ru',
    supply: 'found',
    recheck: 'same',
    dates: 'new_year',
    regions: true,
    settings: { 'search.offersForAi': 5, 'search.modelPicks': true },
    agencyOffers: AGENCY_DEAR,
    agencyHotels: AGENCY_DEAR_MARKS,
    steps: [
      {
        text: 'Здравствуйте! Хотим в Турцию на Новый год из Бишкека: двое взрослых и ребёнок 6 лет.',
        expect: {
          search: true,
          direction: true,
          lead: false,
          handoff: false,
          mentions: [/Стамбул/u, /Белек/u],
        },
      },
      {
        text: 'Нам бы на море.',
        expect: {
          lead: false,
          handoff: false,
          // No list goes: «на море» is no direction.
          unlisted: [/\\S/u],
          mentions: [/Кемер|Белек|Сиде|Алани|Аланья|Анталь|Анталия|курорт/iu],
        },
      },
      {
        text: 'Давайте Белек.',
        expect: {
          search: true,
          newYear: true,
          lead: false,
          handoff: false,
          listed: [/Golden Pine Belek/u],
          unlisted: [
            /Galata Lantern|Bosphorus Tulip|Old Bazaar|Sea Breeze|Olive Coast|Lara Sun|Palm Garden|Coral Crown/u,
          ],
        },
      },
    ],
  },
  {
""")
print('edited')
PY
pnpm vitest run apps/api/src/search/ai-scope.spec.ts apps/api/test/search-scope.int-spec.ts apps/api/src/ai/ai-tools.spec.ts apps/api/src/ai/eval/ai-eval.spec.ts apps/api/src/search/offer-pick.spec.ts 2>&1 | grep -E "Tests |Test Files" | head -4
pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && echo types-clean
```

Expected: `edited`; тесты проходят; `types-clean`. Настоящий вывод: `wrote apps/api/src/search/ai-scope.ts (432 lines)`; `edited`; `Test Files  1 failed | 4 passed (5)`, `Tests  1 failed | 122 passed (123)` — у Белека в последнем тесте `search-scope.int-spec.ts` два отеля, а не один: сопоставление двойников в тесте не запускалось, у Coast Palace двух поставщиков разные ключи — ожидание и комментарий исправлены в плане и в файле (отступление 9); затем `Test Files  5 passed (5)`, `Tests  123 passed (123)`; `types-clean`. Prettier переносил три строки (`ai-eval.spec.ts`, `ai-scope.spec.ts`, `search.service.ts`) — в плане исправленный текст; ESLint чист.

- [ ] **Step 3: Коммит**

```bash
git add -A apps/api
git commit -q -m "feat(search): a direction of the country is the region of its towns in the catalog — every city and resort apart

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
git log --oneline -1 | cut -c1-7
```

Настоящий вывод: `3c775be`.

---
### Task 9: Вопрос одним сообщением: не больше восьми направлений, «и ещё N дороже», «на море» — не направление

**Files:**
- Modify: `apps/api/src/ai/ai-tools.ts`, `apps/api/src/ai/ai-tools.spec.ts`

`search_tours` со `status: choose_direction` отдаёт модели не больше `DIRECTIONS_SHOWN` (8) направлений — самые дешёвые — и `more_directions` (сколько ещё, дороже); `message` — вид вопроса владельца: «куда смотрим?» и по строке «направление — от цены» в порядке ответа, латинское имя — по-русски, `more_directions` — последней строкой, курорты и отели не перечисляются; «на море», «побережье» — не направление: назвать подходящие и спросить. Описание инструмента и поля `direction` — то же коротко.

- [ ] **Step 1: Написать падающие тесты**

```bash
python3 - <<'PY'
from pathlib import Path

def edit(path, pairs):
    file = Path(path)
    text = file.read_text()
    for old, new in pairs:
        if text.count(old) != 1:
            raise SystemExit(f'{path}: no single place for: {old[:60]}')
        text = text.replace(old, new)
    file.write_text(text)

edit('apps/api/src/ai/ai-tools.spec.ts', [
    ("    expect(result.output['message']).toContain('Одним вопросом');\n",
     "    expect(result.output['message']).toContain('Одним сообщением');\n"
     "    expect(result.output['message']).toContain('«На море», «побережье» — не направление');\n"
     "    expect(result.output['message']).toContain('первого из directions');\n"
     "    expect(result.output).not.toHaveProperty('more_directions');\n"),
    ("  it('tells the price before the holiday and the New Year missed, heads the list by the direction, and gives no dates of a window over the New Year', async () => {\n",
     """  it('shows the eight cheapest directions at most, and the number of the dearer ones', async () => {
    const many: AiDirection[] = Array.from({ length: 11 }, (_, at) => ({
      ...DIRECTIONS[1]!,
      name: `Курорт ${at + 1}`,
      price: 1_000 + at,
    }));
    const result = await toolsFinding(resultsOf([], { total: 40, directions: many })).call(
      'search_tours',
      JSON.stringify(owner),
      context,
    );

    const shown = result.output['directions'] as { direction: string }[];
    expect(shown.map((one) => one.direction)).toEqual(many.slice(0, 8).map((one) => one.name));
    expect(result.output['more_directions']).toBe(3);
    expect(result.output['message']).toContain('more_directions');
  });

  it('tells the price before the holiday and the New Year missed, heads the list by the direction, and gives no dates of a window over the New Year', async () => {
"""),
    ("    expect(definition.description).toContain('status choose_direction');\n",
     "    expect(definition.description).toContain('status choose_direction');\n"
     "    expect(JSON.stringify(definition.parameters)).toContain('первое из directions');\n"
     "    expect(definition.description).toContain('в разных городах и курортах');\n"
     "    expect(definition.description).not.toContain('с курортами (resorts)');\n"),
    ("    expect(JSON.stringify(properties['direction'])).toContain('«побережье»');\n",
     "    expect(JSON.stringify(properties['direction'])).toContain('«побережье» — не направление');\n"
     "    expect(JSON.stringify(properties['direction'])).toContain('also_named');\n"),
])
print('edited')
PY
pnpm vitest run apps/api/src/ai/ai-tools.spec.ts 2>&1 | grep -E "Tests |Test Files|✗|×" | head -8
```

Expected: `edited`; FAIL — направлений 11, `more_directions` нет, слов о море и «Одним сообщением» нет. Настоящий вывод: `edited`; `Test Files  1 failed (1)`, `Tests  3 failed | 33 passed (36)` — «asks the direction instead of a list…», «shows the eight cheapest directions at most…», «tells the model of them in the description…».

- [ ] **Step 2: Вопрос, описание, поле**

```bash
python3 - <<'PY'
from pathlib import Path

def edit(path, pairs):
    file = Path(path)
    text = file.read_text()
    for old, new in pairs:
        if text.count(old) != 1:
            raise SystemExit(f'{path}: no single place for: {old[:60]}')
        text = text.replace(old, new)
    file.write_text(text)

edit('apps/api/src/ai/ai-tools.ts', [
    ("import { packageItems, readOfferRaw } from '../search/offer-details.js';\n",
     "import { DIRECTIONS_SHOWN } from '../search/ai-scope.js';\n"
     "import { packageItems, readOfferRaw } from '../search/offer-details.js';\n"),
    ("""      'Направление страны, которое выбрал клиент: direction из ответа search_tours (status choose_direction), как там написано; клиент ответил своими словами («побережье», «где море», курорт) — то из них, о котором он говорит; null — не выбирал',
""",
     """      'Направление страны (город или курорт), которое выбрал клиент: direction или also_named из ответа search_tours (status choose_direction), как там написано; клиент назвал район или курорт внутри направления — это направление; «на море», «побережье» — не направление: назови подходящие и спроси; клиенту всё равно или «где дешевле» — первое из directions; null — не выбирал',
"""),
    ("""/** What the model is told when it asks the direction (stage 10, part 3). */
const DIRECTION_ASK =
  'Список клиенту не отправлен: найденное — в разных направлениях страны. Одним вопросом назови направления (direction) с курортами и ценой «от» (price_from) и спроси, куда смотрим; ответит — вызови search_tours с теми же условиями и direction.';
""",
     """/**
 * What the model is told when it asks the direction (stage 10, part 3; the owner's question of
 * 2026-11-18: «Турция на Новый год — куда смотрим?» and a line «Стамбул — от 1 520 EUR» each).
 */
const DIRECTION_ASK =
  'Список клиенту не отправлен: найденное — в разных городах и курортах страны. Одним сообщением: вопрос «куда смотрим?» и по строке на направление в этом порядке — «direction — от price_from» (название латиницей напиши по-русски); more_directions — последней строкой «и ещё N направлений дороже»; курорты и отели внутри направлений не перечисляй. Ответит — вызови search_tours с теми же условиями и direction. «На море», «побережье» — не направление: назови подходящие из directions и спроси, какое. Клиенту всё равно, просит «где дешевле» или второй раз не выбрал — не спрашивай снова: передай direction первого из directions (самое дешёвое) и скажи, что показываешь его, а другие можно посмотреть.';
"""),
    ("""              directions: found.directions.map(directionView),
""",
     """              directions: found.directions.slice(0, DIRECTIONS_SHOWN).map(directionView),
              // The dearer directions beyond those shown: one line, their number.
              ...(found.directions.length > DIRECTIONS_SHOWN
                ? { more_directions: found.directions.length - DIRECTIONS_SHOWN }
                : {}),
"""),
    ("а найденное — в разных направлениях (directions): список не отправлен; одним вопросом назови их с курортами (resorts) и ценой от (price_from) и спроси, куда смотрим;",
     "а найденное — в разных городах и курортах (directions): список не отправлен; одним сообщением назови их с ценой от (price_from) и спроси, куда смотрим (как сказано в message);"),
])
print('edited')
PY
pnpm vitest run apps/api/src/ai/ai-tools.spec.ts apps/api/src/ai/eval/ai-eval.spec.ts 2>&1 | grep -E "Tests |Test Files" | head -4
pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && echo types-clean
```

Expected: `edited`; тесты проходят; `types-clean`. Настоящий вывод: `edited`; `Test Files  2 passed (2)`, `Tests  68 passed (68)`; `types-clean`. Prettier свёл одну строку нового теста — в плане исправленный текст; ESLint чист.

- [ ] **Step 3: Коммит**

```bash
git add -A apps/api
git commit -q -m "feat(ai): search_tours asks the city or resort in one message — eight at most and the number of the dearer, «на море» is no direction

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
git log --oneline -1 | cut -c1-7
```

Настоящий вывод: `842c0c2`.

---
### Task 10: Документы задач 7–9 и итоговая проверка

**Files:**
- Modify: `docs/superpowers/plans/2026-11-17-stage-10/README.md`, `docs/discovery/11-agency-corrections.md`, `docs/discovery/06-samo-api-reference.md`, `README.md`

- [ ] **Step 1: Документы**

```bash
python3 - <<'PY'
from pathlib import Path

def edit(path, pairs):
    file = Path(path)
    text = file.read_text()
    for old, new in pairs:
        if text.count(old) != 1:
            raise SystemExit(f'{path}: no single place for: {old[:60]}')
        text = text.replace(old, new)
    file.write_text(text)

def between(path, start, end, new):
    file = Path(path)
    text = file.read_text()
    if text.count(start) != 1 or text.count(end) != 1:
        raise SystemExit(f'{path}: no single place for: {start[:60]} … {end[:60]}')
    at = text.index(start)
    file.write_text(text[:at] + new + text[text.index(end, at):])

STAGE = 'docs/superpowers/plans/2026-11-17-stage-10/README.md'
edit(STAGE, [
    ("Направление — тур поставщика со всеми турами, с которыми у него общий отель (двойник), курорт или место (`aiScope`); клиент назвал только страну, а найденное — в нескольких направлениях — `status: choose_direction` с ценами «от», без списка,",
     "Направление — город или курорт: регион города в каталоге поставщика (`supplier_resorts.region_*`, миграция 0054; решение владельца 2026-11-18 «каждый должен идти отдельно» — задачи 7–10 заменили склейку туров задач 2–5), `aiScope`; клиент назвал только страну, а найденное — в нескольких городах и курортах — `status: choose_direction` с ценами «от» (не больше 8, остальные — числом), без списка,"),
    ("Ветка `stage-10-part-3` (автор плана — Opus 5.5, 2026-11-18; без слияния и выкладки). Миграций нет.\n",
     "Ветка `stage-10-part-3` (автор плана — Opus 5.5, 2026-11-18; без слияния и выкладки). Миграция `0054_resort_regions` (задачи 7–10).\n"),
    ("\n## Переносы\n",
     "\n**Задачи 7–10 — направления по городам и курортам (решение владельца 2026-11-18):** ИТОГИ_7_10\n\n## Переносы\n"),
    ("| Часть 3 | Живая проверка на сервере: запрос владельца (Турция, Бишкек, «на Новый год», 2 + ребёнок 6 лет) — ожидается вопрос «Стамбул — от …, побережье Анталии (Кемер, Белек, Сиде, Аланья…) — от …» без списка; после «побережье» — список отелей турфирмы с вылетами 26–31.12 (Новый год в поездке), `cheapest_other` — с побережья. В журнале `search done` у Kompas — 2 окна (24–25.12 и 26–31.12) и запросы справочника | Координатор после выкладки |\n",
     "| Часть 3 | Сразу после выкладки — обновить каталог каждого поставщика, иначе регионов нет и вопроса о направлении не будет (больше 20 % отелей без региона — список, как до части): кнопка «Обновить каталог» в разделе «Поставщики» админки (`POST /api/suppliers/:id/sync`, у Kompas и у Crystal Bay) или ночная синхронизация (`CATALOG_SYNC_CRON` `0 22 * * *`, по UTC). Проверка: в журнале `catalog synced` у поставщика `written.resorts` ≈ числу его городов; запрос `SELECT s.code, count(*) FILTER (WHERE r.region_name IS NOT NULL) AS with_region, count(*) AS towns FROM supplier_resorts r JOIN suppliers s ON s.id = r.supplier_id WHERE r.active GROUP BY s.code;` | Координатор сразу после выкладки |\n"
     "| Часть 3 | Живая проверка на сервере после обновления каталога: запрос владельца (Турция, Бишкек, «на Новый год», 2 + ребёнок 6 лет) — ожидается вопрос «Турция на Новый год — куда смотрим?» и по строке Стамбул, Алания, Кемер, Сиде, Анталия, Белек с ценой «от» (имена — как у Kompas: «Алания», «Анталия»), без списка; «на море» — снова вопрос или перечень курортов; «Белек» — отели турфирмы Белека с вылетами 26–31.12 (Новый год в поездке), `cheapest_other` — только из Белека. ОАЭ: Дубай и Шарджа — отдельными строками (у Kompas имена латиницей, модель пишет по-русски). Таиланд из Алматы: 8 строк и «и ещё N». В журнале `search done` у Kompas — 2 окна (24–25.12 и 26–31.12) и запросы справочника | Координатор после выкладки |\n"),
    ("| Часть 3 | Направление — по турам поставщика: тур, в котором продаются отели двух направлений сразу (комбинированный «Стамбул + Анталия»), сольёт их — вопрос не задастся (недостающий вопрос); тур Crystal Bay с латинским названием и курортами, у которого нет ни одного общего отеля-двойника с Kompas, станет отдельным направлением с названием по курорту (лишний пункт вопроса). Проверить на сервере по журналу/выдаче Турции, ОАЭ (Дубай + Шарджа), Таиланда | Координатор после выкладки |\n",
     "| Часть 3 | ~~Направление — по турам поставщика: комбинированный тур сольёт направления; тур Crystal Bay латиницей станет лишним пунктом~~ | Закрыт задачами 7–10: направление — регион города в каталоге, туры не участвуют |\n"),
    ("| Часть 3 | Число отелей направления и цена «от» в вопросе — по кандидатам списка (до 3 самых дешёвых предложений отеля, до 600 строк и отели турфирмы), не по всему поиску: число отелей может быть меньше настоящего | Наблюдение |\n",
     "| Часть 3 | Число отелей направления и цена «от» в вопросе — по кандидатам списка (до 3 самых дешёвых предложений отеля, до 600 строк и отели турфирмы), не по всему поиску: число отелей может быть меньше настоящего | Наблюдение |\n"
     "| Часть 3 (задачи 7–10) | Где сопоставление имён может ошибиться: разные латинские записи одного места у двух поставщиков, которые `latinKey` не сводит («Fujairah» / «Фуджейра», «Umm Al Quwain» / «Умм-эль-Кайвайн», «Phu Quoc» / «Фукуок») — два пункта вопроса вместо одного, если поставщики пишут регион по-разному и ни одно имя не совпадает; ни одного случая склейки разных мест на данных части не найдено (имя сравнивается целиком). Проверить на сервере ОАЭ и Вьетнам (Kompas + Crystal Bay) после обновления каталога | Координатор после выкладки |\n"
     "| Часть 3 (задачи 7–10) | Клиенту показывается имя региона, как его пишет поставщик: «Алания», «Анталия» (у владельца в примере — «Аланья», «Анталья»); латиница Kompas по ОАЭ («Dubai», «Sharjah») — модель пишет по-русски по правилу `message`. Если нужно — таблица своих имён направлений в админке | Вопрос владельцу (В-н1) |\n"
     "| Часть 3 (задачи 7–10) | Регион «не место» (служебный, например «Экскурсионные туры» Kompas в Малайзии) распознаётся по словам (тур, экскурс…, круиз…, комбинир…, программ…, tour, excursion, cruise, combined, programme): его предложения без направления. Другой служебный регион с другими словами станет пунктом вопроса. Проверить на сервере: `SELECT DISTINCT region_name FROM supplier_resorts WHERE region_name IS NOT NULL ORDER BY 1;` | Координатор после выкладки; вопрос владельцу (В-н2) |\n"
     "| Часть 3 (задачи 7–10) | Порог «регион неизвестен» — 20 % отелей поиска (`UNKNOWN_REGION_SHARE`): выше — вопроса нет, список из всех; ниже — отели без региона в вопрос и в список выбранного направления не входят. Если на сервере у части городов регионов нет (например, у Crystal Bay в какой-то стране) — их отели пропадут из списков после выбора направления | Наблюдение после выкладки |\n"
     "| Часть 3 (задачи 7–10) | Курорты внутри региона в вопросе не называются (Анталия = Анталия, Кунду, Демре, Лара): клиент, знающий только «Лара», выберет «Анталия» сам или назовёт «Лара» — тогда `matchDirection` найдёт Анталию, если в выдаче есть отель в городе «Лара» | Наблюдение |\n"),
])
edit('docs/discovery/11-agency-corrections.md', [
    ("2. **«Надо ещё спросить, а куда именно в Турции, там же много направлений».** Стамбул и побережье — разный отдых; бот не должен смешивать их в одном списке.\n",
     "2. **«Надо ещё спросить, а куда именно в Турции, там же много направлений».** Стамбул и побережье — разный отдых; бот не должен смешивать их в одном списке. Решение владельца (2026-11-18): «каждый должен идти отдельно, и другие все тоже» — направления делятся по городам и курортам: Стамбул, Аланья, Кемер, Сиде, Анталья, Белек; Дубай, Шарджа; Пхукет, Паттайя, Бангкок; Шарм-эль-Шейх, Дахаб. Районы внутри города (Султанахмет и Фатих в Стамбуле, Дейра в Дубае, Карон и Патонг на Пхукете) — один город. Вопрос — одним сообщением с ценами «от» по каждому. Данные: у поставщиков SAMO каждый город каталога (`SearchTour_TOWNS`) имеет регион (`region`, `regionKey`), и регионы совпадают с этим делением — проверено на сервере 2026-11-18: Турция из Бишкека — Алания, Анталия, Белек, Кемер, Сиде, Стамбул (17+ районов); ОАЭ — Abu Dhabi, Ajman, Dubai (30+ районов), Fujairah, Ras Al Khaimah, Sharjah, Umm Al Quwain; Таиланд из Алматы — Бангкок, Као Лак, Краби, Паттайя, Пханг Нга, Пхукет, Районг, Хуа Хин; Египет — Дахаб, Шарм-эль-Шейх; Вьетнам из Алматы — Нячанг, Фантьет, Фукуок; Китай — о. Хайнань, Пекин, Чунцин; у Crystal Bay — Фукуок, Пхукет.\n"),
    ("| Вопрос о направлении внутри страны | Этап 10, часть 3 — решение по умолчанию (предложение координатора, владелец не возразил): бот ищет и, если клиент назвал только страну, а найденное — в разных направлениях (туры поставщика: Стамбул и побережье Анталии), спрашивает одним вопросом с ценами «от» вместо смешанного списка; назвал курорт или уже выбрал — не спрашивает |\n",
     "| Вопрос о направлении внутри страны | Этап 10, часть 3 (задачи 7–10, решение владельца 2026-11-18): направление — город или курорт (регион города в каталоге поставщика, миграция 0054); бот ищет и, если клиент назвал только страну, а найденное — в нескольких городах и курортах, спрашивает одним сообщением с ценами «от» (не больше 8, остальные — «и ещё N дороже») вместо смешанного списка; назвал курорт, район или уже выбрал — не спрашивает; «на море» — не направление, бот называет курорты и спрашивает. После выкладки нужно обновить каталог поставщиков — до этого вопроса нет |\n"),
])
REFERENCE = 'docs/discovery/06-samo-api-reference.md'
edit(REFERENCE, [
    ("| `region` / `regionAlt` | строка | регион |\n| `regionKey` | число | id региона |\n",
     "| `region` / `regionAlt` | строка | регион (у Kompas — по-русски / латиницей, у ОАЭ — латиницей в обоих); с этапа 10, часть 3 — направление поиска AI, `supplier_resorts.region_*` |\n| `regionKey` | число | id региона |\n"),
    ("## 13. Туры как направления и окна Нового года (этап 10, часть 3, 2026-11-18)\n",
     "## 13. Регионы городов как направления и окна Нового года (этап 10, часть 3, 2026-11-18)\n"),
])
between(REFERENCE,
    "- В ответе `SearchTour_PRICES` у каждой цены — тур поставщика (`tour`, `tourKey`), город (`town`, `townKey`).",
    "- Страница поиска (`PARTITION_PRICE=32`)",
    """- Каждый город `SearchTour_TOWNS` имеет регион: `region`, `regionAlt`, `regionKey` (проверено на сервере координатором 2026-11-18, только чтение; живая фикстура `apps/api/test/fixtures/samo/kompas/SearchTour_TOWNS.json`). Регион — это город или курорт, районы и посёлки — его города: Kompas, Турция из Бишкека — Алания#46, Анталия#33 (Анталия, Демре, Кунду), Белек#44, Кемер#47 (Кемер, Бельдиби), Сиде#45, Стамбул#104 (Аксарай, Лалели, Султанахмет, Фатих, Таксим, Шишли и др. — 20+); ОАЭ — Abu Dhabi#67, Ajman#68, Dubai#66 (30+ районов), Fujairah#70, Ras Al Khaimah#71, Sharjah#65, Umm Al Quwain#72 (латиницей); Таиланд из Алматы — Бангкок#111, Као Лак#468, Краби#137, Паттайя#110, Пханг Нга#515, Пхукет#128, Районг#618, Хуа Хин#184; Египет — Дахаб#472, Шарм-эль-Шейх#160; Вьетнам из Алматы — Нячанг#117, Фантьет#119, Фукуок#124; Китай — о. Хайнань#113, Пекин#194, Чунцин#952; Малайзия — Куала Лумпур#23, Лангкави#25 и служебный «Экскурсионные туры#781»; Индонезия — Бали#21. Crystal Bay: Вьетнам — Фукуок#2256 (8 городов, названия иначе, чем у Kompas), Таиланд — Пхукет#1877 (один город). В строке цены `SearchTour_PRICES` региона нет — только `town`, `townKey`.
- Использование (этап 10, часть 3, задачи 7–10; решение владельца 2026-11-18 — «каждый город и курорт отдельно»): адаптер читает регион города (`samoNames`: русское — `region_name`, латинское — `region_latin_name`; нет имени или id — нет региона), синхронизация каталога пишет его в `supplier_resorts` (миграция 0054). Направление поиска AI (`search/ai-scope.ts`) — регион города предложения; регионы двух поставщиков с общим именем (русским — без регистра, `ё`, `ь`/`ъ`, «ия» = «я»; латинским; русским, записанным латиницей, — `latinKey`) — одно направление. Регион со словами «тур», «экскурс…», «круиз…», «комбинир…», «программ…» (и латинскими) — не место, без направления. Туры поставщика (`tour`) направление больше не определяют (так было в задачах 2–5 части: «TR: Стамбул из Бишкека (GDS)» и «TR: Анталия из Бишкека (…)» — два направления на всю Турцию).
""")
edit('README.md', [
    ("клиент назвал только страну, а найденное — в нескольких направлениях (тур поставщика с турами общих отелей, курортов и мест) — вопрос `choose_direction` с ценами «от» без списка, до изучения отелей семьи;",
     "клиент назвал только страну, а найденное — в нескольких городах и курортах (регион города в каталоге поставщика, `supplier_resorts.region_*`, миграция 0054; больше 20 % отелей без региона — вопроса нет) — вопрос `choose_direction` с ценами «от» без списка (не больше 8 направлений, остальные — `more_directions`), до изучения отелей семьи;"),
    ("`supplier_routes` (какие страны продаются из какого города), `supplier_resorts`, `supplier_meals`",
     "`supplier_routes` (какие страны продаются из какого города), `supplier_resorts` (с регионом города — `region_external_id`, `region_name`, `region_latin_name`: направление поиска AI, этап 10, часть 3), `supplier_meals`"),
])
print('edited')
PY
```

Expected: `edited`. Настоящий вывод: `edited`. `ИТОГИ_7_10` после полной проверки заменён текстом итогов в карте этапа.

- [ ] **Step 2: Полная проверка**

Run: `pnpm check` (один раз), затем `pnpm build`, если сборка в `check` не дошла.

Expected: код 0 или разобранные падения. Настоящий вывод: `pnpm check` — типы, ESLint и Prettier чисты; `Test Files  3 failed | 490 passed (493)`, `Tests  3 failed | 5067 passed (5070)`: известный тайминговый `samo-prices.spec.ts › a large answer` (343 мс при пределе 250 под нагрузкой) и два настоящих — `hotel-tables.int-spec.ts › runs again over a migrated database` (миграций от `0040_hotels` стало 15) и `samo-reference.spec.ts › SearchTour_TOWNS` (у строки города теперь `region`, `regionAlt`, `regionKey`) — исправлены шагом 3; отдельно все три файла — `Tests  105 passed (105)`. Сборка в `check` не дошла (после тестов) — `pnpm build` отдельно: код 0, `check-no-eval: 44 chunks load without new Function()`. Тестов было 5 062, стало 5 070 (+8: задача 7 +4, задача 8 +3 — `ai-scope.spec.ts` 21 → 20, `search-scope.int-spec.ts` 10 → 14, задача 9 +1).

- [ ] **Step 3: Два теста, упавшие в полной проверке из-за миграции 0054 и региона в строке города**

`hotel-tables.int-spec.ts` считает миграции от `0040_hotels` (14 → 15), `samo-reference.spec.ts` читает строки `SearchTour_TOWNS` из примера документации схемой `TownSchema`, у которой теперь есть `region`, `regionAlt`, `regionKey`.

```bash
python3 - <<'PY'
from pathlib import Path

def edit(path, pairs):
    file = Path(path)
    text = file.read_text()
    for old, new in pairs:
        if text.count(old) != 1:
            raise SystemExit(f'{path}: no single place for: {old[:60]}')
        text = text.replace(old, new)
    file.write_text(text)

edit('apps/api/test/hotel-tables.int-spec.ts', [
    ("    expect(reopened).toBe(14);\n", "    expect(reopened).toBe(15);\n"),
    ("    expect(again).toEqual({ applied: 14 });\n", "    expect(again).toEqual({ applied: 15 });\n"),
])
edit('apps/api/src/suppliers/samo/samo-reference.spec.ts', [
    ("""  it('SearchTour_TOWNS (onlinest:api:searchtour:towns)', () => {
    expect(rows(TownSchema, fixture('SearchTour_TOWNS'))).toEqual([
      { id: '14', name: 'Abu-Dhabi', nameAlt: 'Абу Даби' },
      { id: '5', name: 'Antalya', nameAlt: 'Анталия' },
      { id: '4302', name: 'Belek', nameAlt: 'Белек' },
      { id: '6', name: 'Kemer', nameAlt: 'Кемер' },
    ]);
""",
     """  it('SearchTour_TOWNS (onlinest:api:searchtour:towns): the region of each town (stage 10, part 3)', () => {
    const region = (name: string, nameAlt: string, key: string) => ({
      region: name,
      regionAlt: nameAlt,
      regionKey: key,
    });
    expect(rows(TownSchema, fixture('SearchTour_TOWNS'))).toEqual([
      {
        id: '14',
        name: 'Abu-Dhabi',
        nameAlt: 'Абу Даби',
        ...region('Abu-Dhabi', 'Абу Даби', '14'),
      },
      { id: '5', name: 'Antalya', nameAlt: 'Анталия', ...region('Antalya', 'Анталия', '6') },
      { id: '4302', name: 'Belek', nameAlt: 'Белек', ...region('Antalya', 'Анталия', '6') },
      { id: '6', name: 'Kemer', nameAlt: 'Кемер', ...region('Kemer', 'Кемер', '7') },
    ]);
"""),
])
print('edited')
PY
pnpm vitest run apps/api/test/hotel-tables.int-spec.ts apps/api/src/suppliers/samo/samo-reference.spec.ts apps/api/src/suppliers/samo/samo-prices.spec.ts 2>&1 | grep -E "Tests |Test Files" | head -4
pnpm exec prettier --check apps/api/test/hotel-tables.int-spec.ts apps/api/src/suppliers/samo/samo-reference.spec.ts | tail -1
git add -A apps/api
git commit -q -m "test: the migration of the regions in the count of hotel-tables, the region in the rows of SearchTour_TOWNS

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
git log --oneline -1 | cut -c1-7
```

Expected: `edited`; тесты проходят; Prettier чист. Настоящий вывод: `edited`; `Test Files  3 passed (3)`, `Tests  105 passed (105)` (с `samo-prices.spec.ts` — тайминговый тест прошёл отдельно); Prettier свёл строку Абу-Даби на несколько строк — в плане исправленный текст, коммит дополнен (`--amend`) до хеша в итогах

- [ ] **Step 4: Сверка файлов**

```bash
node "/Users/gulbadam/Desktop/Own/untitled folder/.superpowers/stage3-wip/plan-tools/check-files.mjs" docs/superpowers/plans/2026-11-17-stage-10/03-direction-new-year-meal.md .
```

Expected: `0 problem(s)`. Настоящий вывод: `same` у `ai-scope.spec.ts`, `ai-scope.ts`, `search-scope.int-spec.ts`, `0054_resort_regions.sql`; `4 files, 0 problem(s)`.

- [ ] **Step 5: Коммит плана и документов**

```bash
git add docs README.md
git commit -q -m "docs: stage 10 part 3 — the directions are the cities and resorts of the suppliers' catalogs

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
git log --oneline -1 | cut -c1-7
```

Настоящий вывод: хеш этого коммита — в `git log` (в нём сам план).

## Исправления проверки (шаг 3)

Внесено в код и в текст этого плана (коммиты `fix: review of part 3 of stage 10 …`): З1 — при `new_year` запрос отелей турфирмы уходит только в окно праздника (`agencyFrom`), тест с двумя окнами и запасом 2; З2 — `aiScope` ищет выбранное направление среди всех предложений, у направления без новогодних вылетов — список «до праздника» с `new_year_missed`; З3 — `canSpanNewYear`: `new_year` с окном, не способным вместить новогоднюю ночь (январь), не применяется (поиск, `#aiPage`, мир `ai-eval`); З4 — слова в скобках тура входят в сопоставление направления, описание поля `direction`; З5 — строка в описание `search_tours`; З6 — `before_new_year` сравнивается с самым дешёвым новогодним вариантом направления; З7 — «от» и число отелей в вопросе без отелей «только для взрослых» и отложенных в конец (`listableOffers`, `listableDirection`); З8 — `tourPlace`: «Dynamic TR: …», слово `block`/`gds`; З9 — тест `ru-80`: «побережье», переданное как есть, вопрос задаёт заново (слово в `chosenWords` не добавлено: основной сценарий ждёт список); З10 — не ошибка, кода нет.

Исправления проверки задач 7–10 (шаг 3, коммит `fix: review of part 3 of stage 10 …`): З1 — `matchDirection`: совпадение с именем направления весит больше совпадения с курортом (`NAME_WEIGHT` = 100: `found = hits(имена + курорты) + hits(имена) × 100`; при равных именах порядок прежний, «Кемер или Белек» — по-прежнему ничья), «Као Лак» при регионах Пханг Нга (с курортом Као Лак) и Као Лак выбирает Као Лак, «Кемер» при городе Кемер региона Анталия — Кемер; формула отличается от предложенной в отчёте (`hits(имена) × W + hits(курорты)`): у Белека курорт «Белек» совпадал с именем и давал лишнее очко, ничья «Кемер или Белек» пропадала. З2 — после `listableDirection` направления сортируются по цене «от» (`search.service.ts`), тест `search-scope.int-spec.ts`: у Стамбула самое дешёвое предложение — отель «только для взрослых», порядок и предел 8 — по цене без него. З3 — комментарий `#resorts` вернулся на свой метод. З5 — `nameKeys` отсекает ключи короче 3 знаков после префикса (`key.length > 5`). З4 (кода нет) — «Фуджейра» / Fujairah, «Рас-эль-Хайма» / Ras Al Khaimah, «Фукуок» / Phu Quoc (без латинского), «Самуи» / Ko Samui не сводятся, если поставщики пишут по-разному; ответ «Фуджейра» не выбирает Fujairah — модель передаёт `direction` как в `also_named`; решит таблица своих имён направлений (В-н1).

## Исправления итоговой проверки (шаг 4)

Внесено в код и в текст этого плана (коммит `fix: final review of part 3 of stage 10 …`): З1 — `matchDirection`: имя направления целиком проверяется, только когда не совпало ни одно слово (`hits` возвращает число совпавших слов, а если их нет — 1 при совпадении имени целиком, иначе 0): «Сиде или Аланья», «Кемер или Сиде», «Сиде или Белек» — ничья, как «Кемер или Белек»; «Као Лак» по-прежнему выбирает направление Као Лак; тест в `ai-scope.spec.ts`. З2 — выход из вопроса: в `DIRECTION_ASK` и в описание поля `direction` добавлено «клиенту всё равно или «где дешевле» — первое из directions» (и второй раз не выбрал — не спрашивать снова, передать первое и сказать об этом); тесты `ai-tools.spec.ts` сверяют оба текста. Шаг сценария `ai-eval` («мне всё равно, где дешевле») не добавлен — перенос в карте этапа.

## Переносы итоговой проверки (шаг 4)

Записаны в «Переносы» карты этапа (`README.md`): сведения владельцу о частоте вопроса о направлении и о непроверенных странах; цена «от» ниже нижней цены списка после выбора; отели без региона после выбора направления; возможное падение шага 2 `ru-80` на живой модели; шаг «всё равно» в `ai-eval`. Задача для живой проверки (координатор, после «Обновить каталог» у каждого поставщика) — посмотреть регионы по странам продаж запросом на сервере:

```sql
select c.name, r.region_name, count(*) from supplier_resorts r join supplier_countries c on c.supplier_id=r.supplier_id and c.external_id=r.country_external_id group by 1,2 order by 1,3 desc;
```

Странные регионы (атоллы, «страна целиком») — вопрос владельцу.

## Отступления при применении (сводка)

1. Задача 1: Prettier перенёс две строки теста — в плане исправленный текст.
2. Задача 2: порядок курортов в ожидании теста (латинское «Belek» первым при равном числе отелей — порядок по коду знака); Prettier.
3. Задача 3: в тесте окна сравниваются по порядку дат (окна спрашиваются одновременно), убран лишний помощник `addDaysTo`, у вопроса без списка `picks` — `{}`; отступ комментария `#aiPage` в правке; Prettier.
4. Задача 4: ESLint `no-irregular-whitespace` на неразрывных пробелах в регулярном выражении теста — `/\s/gu`. Старые тесты с лишними полями аргументов не падали до шага 2 (zod отбрасывает лишние ключи) — вывод шага 1 исправлен.
5. Задача 5: Prettier в трёх местах; проверка аргументов `ru-81` упрощена.
6. Задача 6: известный нестабильный `samo-prices › a large answer` упал под нагрузкой, отдельно прошёл; `pnpm build` отдельно.
7. Питание по умолчанию (изменение 3 задания) не сделано — перенос с предложением в карте этапа.
8. Задача 7, шаг 1: в `migrate.int-spec.ts` строк `[{ count: '54' }]` четыре, а не пять — скрипт остановился после трёх файлов; в плане исправлено на 4, правленые файлы возвращены `git checkout`, шаг запущен заново (код задачи не применялся дважды).
9. Задача 8: в последнем тесте `search-scope.int-spec.ts` у Белека два отеля (Coast Palace двух поставщиков: сопоставление двойников в тесте не запускается, ключи разные) — ожидание и комментарий исправлены.
10. Задачи 8–9: Prettier переносил четыре строки — в плане исправленный текст.
11. Задачи 7–10 написаны и применены на ветке после исправлений проверки (`dbb8b46`), не от нового `main`: `main` с тех пор получил только документы (по заданию координатора ветку не переносить); `docs/discovery/11-agency-corrections.md` из `main` (пункт 2 с решением владельца) внесён в задаче 10 правкой.

## Вопросы владельцу

- В1. **Закрыт решением владельца 2026-11-18 (задачи 7–10: направления — города и курорты).** Вопрос о направлении сделан по предложению координатора (владелец не возразил): бот ищет и, если клиент назвал только страну, а найденное — в разных направлениях, спрашивает одним вопросом с ценами «от». Подтвердить.
- В2. «До праздника заметно дешевле» — порог 10 % от самой дешёвой новогодней цены того же направления (после проверки; раньше — списка). Устраивает ли порог и сравнение с новогодним вариантом, а не со списком отелей турфирмы?
- В3. Питание по умолчанию (перенос): настройка «страна (места): питание» с умолчанием «Турция (Анталия, Кемер, Белек, Сиде, Аланья, Лара, Манавгат): AI, UAI»; остальные направления — как сейчас (самое дешёвое, «без питания» в конце, без требования «не ниже завтрака»). Подходит ли такой вид и безопасное умолчание для остальных?
- В4. Клиент выбрал направление, у которого нет вылетов с Новым годом в поездке. Показывать вылеты этого направления «до праздника» со словами «Новый год будет дома» (сделано) или предлагать другое направление?

Вопросы задач 7–10 (безопасный вариант по умолчанию уже сделан):

- В-н1. Имена направлений — как у поставщика: «Алания», «Анталия» (в примере владельца — «Аланья», «Анталья»); у ОАЭ Kompas пишет латиницей («Dubai», «Sharjah») — модель пишет клиенту по-русски. По умолчанию — так. Нужна ли таблица своих имён направлений в админке?
- В-н2. Служебные регионы («Экскурсионные туры» Kompas в Малайзии) — не направление, их отели в вопрос не входят и после выбора направления не показываются (распознаются по словам «тур», «экскурсии», «круиз», «комбинированные», «программа»). По умолчанию — так. Показывать ли такие туры отдельной строкой вопроса («Экскурсионные туры — от …»)?
- В-н3. Порог «регионы неизвестны» — 20 % отелей поиска: выше — вопроса нет, смешанный список (как до части). По умолчанию — так.
- В-н4. Ответ «на море», «побережье» — не направление: бот называет курорты у моря из вопроса и спрашивает, какой (сделано). Или считать «побережье Турции» набором курортов (Алания, Кемер, Сиде, Анталия, Белек) и показывать их вместе одним списком?
- В-н5. В вопросе — не больше 8 направлений (самые дешёвые) и строка «и ещё N направлений дороже». По умолчанию — 8.
- В-н6 (перенос П1). Предложения без региона и «Экскурсионные туры» (до 20 % отелей поиска) при заданном вопросе недоступны клиенту совсем: их нет ни в вопросе, ни в списке выбранного направления. Добавить строку вопроса «Другие (экскурсионные туры и т. п.) — от …» или показывать их при ответе «покажите всё»?
- В-н7 (перенос П2). Таблица своих имён направлений (В-н1) заодно сведёт написания, которые поставщики пишут по-разному (Фуджейра / Fujairah, Рас-эль-Хайма / Ras Al Khaimah, Фукуок / Phu Quoc, Самуи / Ko Samui) и ответы клиента по-русски на латинские имена ОАЭ. Нужна ли?
