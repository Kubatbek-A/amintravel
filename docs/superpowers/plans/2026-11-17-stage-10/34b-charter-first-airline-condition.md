# Этап 10, часть 34b — чартер первым в списке, условия «только чартер» и «авиакомпания» у `search_tours`, без «есть дата дешевле»

> Порядок — `docs/superpowers/PROCESS.md`, «Облегчённый порядок». Часть меняет список вариантов, запросы поиска и миграцию: после частей 34a–34c (одна ветка `stage-10-part-34`) — одна итоговая проверка (opus). Полный `pnpm check` не запускается (задание координатора: он — на слитом `main`).

**Источник.** `.claude/tasks/task-2.md`: «Задача 1» (диалог `01a21119-…`, 26.11.2026, «Пхукет из Алматы»), пункты 4, 5, 6 и 7 («начало января», «7 января чартером») по решениям владельца 1–3; «Задача 3» (Фукуок из Алматы на 09.01), пункт 1 (условие «авиакомпания» у `search_tours`), пункт 3 в части строки «конкретная авиакомпания — менеджеру» и сценарий «с вылетом Air Astana есть?»; решение владельца 2026-11-26 о подсказке «есть дата дешевле» («да надо убрать»). Пункты задачи 3 о поиске одного отеля (`find_hotel_tours`, `get_hotel_variants`), о перевозчике по рейсам, о новом поиске на любое новое условие, «те же варианты» и обрывке «C» — часть 34c.

**Откуда взят код плана.** Текст написан сразу с полным кодом; код отдельно не собирался. План применён один раз к ветке `stage-10-part-34` поверх части 34a (`b6935445`; новые файлы — `apply-step.mjs`, правки — `apply-edits.mjs` по блокам «Было/Стало»), коммит на задачу; настоящие выводы — в конце плана.

## Что выяснено (код ветки `stage-10-part-34` после 34a, `b6935445`)

1. **Чартер по названию тура.** `flight-kind.ts`: «block»/«charter» в названии — чартер (`CHARTER_TOUR`), «GDS»/«Regular» — регулярный (`REGULAR_TOUR`), иначе отметка поставщика (`regularFlight`). `dropRegularBesideCharter` убирает у отеля с чартером его регулярные варианты, но только среди того, что пришло.
2. **Поставщик не показывает чартер отеля, у которого дешевле регулярный.** Поиск просит `PARTITION_PRICE=32` — одна самая дешёвая строка на отель (`searchParams`). `SearchTour_PRICES` принимает фильтр туров `TOURS` (документация SAMO, `docs/discovery/06-samo-api-reference.md`, раздел 3; пример запроса `SearchTour_PRICES.doc.request.xml`), а группировка `PARTITION_PRICE` — сумма кодов: 32 — отель, 8 — тур (`SAMO_RECHECK_GROUPING = 63` проверки цены уже так считает), то есть 40 — самая дешёвая строка на отель и тур.
3. **Туры направления.** Ночная синхронизация (`DestinationCalendar.sync`) уже читает `SearchTour_TOURS` (id и название каждого тура) и даты чартеров (`listCheckIns` по турам «block»), но в `destination_calendar` хранит только названия (`block_tours`, `other_tours`) и даты (`block_dates`, `dates`) — id туров не хранятся. Поиск читает календарь (`SearchCatalog.departureCalendars`, часть 33) только ради дат. Живьём `SearchTour_TOURS` у Kompas — 5–15 с (`SAMO_CALENDAR_TIMEOUT_MS`): спрашивать туры во время поиска нельзя.
4. **Список.** `#aiPage` → `pickOffers` / `pickCandidates`: места отелей турфирмы (`search.priorityPlaces`), «самые дешёвые», «оценка», «пакет на блоке» — одно место; список сортируется по цене. Отели турфирмы на регулярном рейсе занимают все места (диалог: 5 из 5 — `agency_pick` на «Air Astana GDS»). Выбор модели (`choose_offers`) — в порядке её меток.
5. **`search_tours`** не знает ни «только чартер», ни авиакомпании; модель видит только пять вариантов списка. `cheaper_date` даётся только при одной дате вылета (`#nearFields`, один запрос `nearDates` по датам).
6. **Текст `system.sales`.** Блок «Чартер и регулярный рейс» (миграция 0069, `SALES_CHARTER`) кончается строкой «Клиент просит конкретную авиакомпанию или именно регулярный рейс, а в списке такого нет - скажи, что такой перелёт подберёт менеджер…». Активный текст сервера — версия 16 (0071 поверх 0069); последняя миграция ветки — 0071.

## Решения автора

1. **Туры направления — из ночного календаря.** Миграция 0072 добавляет `destination_calendar.tours` (`jsonb`, `[{ id, name }]`); синхронизация пишет туры, которые она и так читает (`SearchTour_TOURS`, без новых запросов); `departureCalendars` отдаёт туры и даты чартеров. Свежесть — та же, что у дат (`CALENDAR_FRESH_DAYS`, 3 суток). До первой ночной синхронизации после выкладки туров нет — поиск идёт по запасному способу (п. 3); координатору — запустить синхронизацию календаря после выкладки.
2. **Условие поиска «только чартер» и «авиакомпания»** (`SearchOptions.charterOnly`, `airline`; `search_tours.charter_only`, `airline` — поля «поздние», `lateFields`: прежние входы тестов и диалогов читаются с `null`). Поставщику — только туры условия из календаря (`TOURS`, `SupplierSearchQuery.tourIds`): чартер — туры без «GDS»/«Regular» в названии (лишний тур безвреден — вариант всё равно проверяется), авиакомпания — туры, в названии которых она названа. Так более дешёвый вариант того же отеля на другом рейсе не скрывает нужный. Все запросы поиска (окна, страницы 34a, повторы, отели турфирмы) — с этим фильтром; каждый вариант проверяется ещё раз по своему туру (`detailsFit`), регулярные рейсы при авиакомпании не убираются. Условие — часть ключа кэша (`queryHash(…, flights)`, `flightKey`), как `towns` в 34a.
3. **Запасной способ — строка на отель и тур.** Туры календаря неизвестны (нет строки, старая, пустая) — запрос без `TOURS` с `PARTITION_PRICE` + 8 (`byTour`, `SAMO_TOUR_GROUPING`): у отеля приходит строка каждого тура, вариант условия не скрыт. Туры известны, а ни один не подходит — даты окна одним запросом с `byTour` (тур мог появиться после ночи), как часть 33 делает для дней без вылетов.
4. **Чартеры в обычном поиске AI (решения владельца 1, 2).** Без условия поиск по дням у поставщика, у которого в календаре есть и чартерные, и регулярные туры, спрашивает рядом с отелями турфирмы ещё один запрос на группу окон (`agencyGroups`, неделя): только чартерные туры (`TOURS`), самая дешёвая строка отеля за даты группы (`#askCharters`) — но только если в датах группы есть чартерный вылет календаря (или календарь не знает дат чартеров). Ответ — как у запроса отелей турфирмы: доля срока `AGENCY_WAIT_SHARE`, ошибка — не ошибка поиска; эти запросы держатся от страниц 34a (`reserved`).
5. **Список — чартеры первыми** (`pickChartersFirst`, `pickCandidatesChartersFirst`): сначала список только из вариантов на чартере (по прежним правилам — отели турфирмы в своих местах, то есть раньше остальных), регулярные — только на оставшиеся места и после них. Кандидаты для выбора модели: чартеров не меньше мест — только чартеры; меньше — все чартеры обязательны (`required: charter`, кроме отложенных `put_back`), регулярные — на остальные места. Список, выбранный моделью, ставит чартеры раньше регулярных при любом порядке меток. Регулярный вариант у отеля с чартером по-прежнему убирает `dropRegularBesideCharter` (часть 31).
6. **Факты для модели — по всему поиску** (`AiSearchResults.flights`, `#flightsTold`): `charter_hotels` — сколько отелей на чартере во всём поиске (`SearchStore.tourGroups`: туры предложений поиска с их отелями), `charter_dates` — при 0 чартеров даты чартеров календаря рядом с датами клиента (±7 дней, не в самих датах, до 5 ближайших, без запросов); при условии — `flight_asked` (что спрошено: «чартер», «Air Astana») и `flight_asked_found` (отелей с этим перелётом во всём поиске). Ничего с условием — `flight_dates`: ближайшие даты этого перелёта (`nearDates` с фильтром туров, ±7 дней, один запрос на поставщика, до 5 ближайших; пустой список — рядом нет), без прежнего «поиска пустого» (`emptyLook`, `other_lengths`): они о любых турах.
7. **Авиакомпания в любом написании** (`airlineAsked`): таблица перевозчиков направлений турфирмы — латинское имя тура (`keys`: «airastana») и основы русских написаний («эйрастан» для «эйр астана», «эйр астаной»); SCAT и Sunday Airlines — один перевозчик для клиента (тур «BLOCK: Scat» летит рейсами Sunday Airlines); незнакомое имя — само имя, русские буквы латиницей. Тур подходит, если его слова подряд дают ключ (`tourFlies`: «Muscat» — не «scat»). Описание поля просит модель передавать имя латиницей, как в названиях туров.
8. **«Есть дата дешевле» убрана** при точной дате вылета: `#nearFields` для одной даты ничего не спрашивает и не отдаёт (`cheaper_date` больше нет — на один запрос меньше); из описания `search_tours` и правил (`AI_RULES`) строки о `cheaper_date` убраны. Окно дат и месяц — как были (`dates`, `cheapest_dates`). Настройка `search.nearDatesPercent` остаётся в админке, код её больше не читает (Переносы).
9. **Текст `system.sales`** — миграция 0072 (та же, что добавляет столбец): по активному тексту сервера; строка 0069 «конкретную авиакомпанию… предложи передать менеджеру» заменяется строками `SALES_CHARTER_AIRLINE` (чартер или авиакомпания — сразу новый поиск с условием; нашёл — список; ничего — `flight_dates` или менеджер; «чартерных нет», «только регулярные рейсы» — только при `charter_hotels: 0`, с датами `charter_dates`). Текст администратора без этой строки получает эти строки в конце под заголовком; текст, где они уже есть, — ничего (повторный прогон). `SALES_CHARTER` (текст 0069) не меняется: его сверяет тест миграции 0069.
10. **Eval** — три сценария (ru-138 «начало января», ru-139 «7 января чартерным», ru-140 «с вылетом эйр астана»): поиск в ходе, нет «чартерных нет»/«только регулярные». Отдельной проверки «условие передано» нет: она потребовала бы нового кода нарушения в контракте (`EVAL_VIOLATION_CODES`); передачу условий проверяют модульные тесты инструмента.

**Оценка запросов и времени (Kompas 1,2–5,4 с на запрос, 8 сразу; предел `search.maxRequestsPerSearch` 80, срок 25 с):**

| Поиск | После 34a | Стало (запросы) | Время |
| --- | --- | --- | --- |
| Пхукет из Алматы, 07.01 | 1 окно + страницы 2–3 + 1 отелей турфирмы = 4 | + 1 чартерный (туры «block») = 5 | тот же круг: чартерный идёт рядом с отелями турфирмы, ≤ 7,5 с |
| Пхукет из Алматы, январь (31 день) | 31 + 5 + ≈ 16 страниц ≈ 52 | 31 + 5 + 5 чартерных (по неделям) + страницы в оставшемся запасе ≈ 57 (страницы уступают 5 запросов) | ≈ 17–20 с, как в 34a |
| «07.01 чартерным» (условие) | — | окно и его страницы только по чартерным турам (62 отеля Пхукета — 1 страница) + 1 отелей турфирмы ≈ 2 | 1 круг, 2–5 с |
| «Air Astana», январь (условие) | — | 31 окно по турам Air Astana (страниц меньше: туров одной компании) + 5 | ≈ 10–15 с |
| Условие без туров календаря | — | как обычный поиск, строки на отель и тур (`PARTITION_PRICE=40`): страниц больше в 1,5–2 раза, их читает 34a в запасе | ≈ 17–20 с |
| Ничего с условием | — | + 1 запрос ближайших дат на поставщика (`nearDates`, вместо `emptyLook`/`other_lengths`) | + 2–5 с |
| Одна дата без условия | `nearDates` для `cheaper_date`: + 1 | 0 | на 2–5 с быстрее |

## Global Constraints

1. Полный `pnpm check` не запускается: `pnpm typecheck`, eslint и prettier по изменённым файлам, затронутые файлы тестов по одному (`pnpm exec vitest run <файл>`), тесты с базой — по одному файлу (Mac 8 ГБ), `pnpm build`, `check-files.mjs`.
2. Живые поставщики и модель не используются.
3. Миграция 0072 — столбец `destination_calendar.tours` (`IF NOT EXISTS`) и новая версия `system.sales`; контракт и админка не меняются.

Инструменты применения: `T=/Users/gulbadam/Desktop/Own/untitled\ folder/.superpowers/stage3-wip/plan-tools`, `P=docs/superpowers/plans/2026-11-17-stage-10/34b-charter-first-airline-condition.md`, рабочая папка — корень ветки.

---

### Task 1: Перелёт, который спросил клиент, — чистые функции

**Files:**
- Create: `apps/api/src/search/flight-filter.ts`, `apps/api/src/search/flight-filter.spec.ts`
- Modify: `apps/api/src/db/schema.ts` (тип `CalendarTour`), `apps/api/src/search/search-calendar.ts` (`DepartureCalendar.tours`, `blockDates`), `apps/api/src/search/search-plan.ts` (`queryHash` — `flights`)

- [ ] **Step 1: Тесты**

Создайте `apps/api/src/search/flight-filter.spec.ts`:

```ts
import type { SearchQuery } from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import {
  airlineAsked,
  askedTourIds,
  charterDatesNear,
  charterTourIds,
  detailsFit,
  fitsFlight,
  flightAskOf,
  flightKey,
  flightName,
  flightsOfGroups,
  freshBlockDates,
  freshTours,
  hasCharterDay,
  tourFlies,
} from './flight-filter.js';
import { queryHash } from './search-plan.js';

const AIR_ASTANA = { name: 'Air Astana', keys: ['airastana'] };
const CHARTER = { charter: true, airline: null };
const BY_AIRLINE = { charter: false, airline: AIR_ASTANA };

describe('the airline the customer names (stage 10, part 34b)', () => {
  it('reads it in any writing of the customer, SCAT and Sunday Airlines as one', () => {
    for (const said of ['эйр астана', 'Эйр Астаной', 'Air Astana', 'AirAstana', 'air astana kc']) {
      expect([said, airlineAsked(said)]).toEqual([said, AIR_ASTANA]);
    }
    const scat = { name: 'SCAT', keys: ['scat', 'sunday'] };
    for (const said of ['скат', 'Скатом', 'SCAT', 'Sunday Airlines']) {
      expect([said, airlineAsked(said)]).toEqual([said, scat]);
    }
  });

  it('keeps an airline not known as it is named, in Latin letters, and reads no name of two letters', () => {
    expect(airlineAsked('Кореан')).toEqual({ name: 'Кореан', keys: ['korean'] });
    expect(airlineAsked('Jeju Air')).toEqual({ name: 'Jeju Air', keys: ['jejuair'] });
    expect(airlineAsked('kc')).toBeNull();
    expect(airlineAsked('  ')).toBeNull();
    expect(airlineAsked(null)).toBeNull();
  });

  it('finds it in the name of a tour by its words, never inside another word', () => {
    expect(tourFlies('TH: Пхукет из Алматы (Air Astana block)', ['airastana'])).toBe(true);
    expect(tourFlies('VN: Фукуок (Soft Block: AirAstana)', ['airastana'])).toBe(true);
    expect(tourFlies('VN: Фукуок из Алматы (BLOCK: Scat)', ['scat', 'sunday'])).toBe(true);
    expect(tourFlies('TH: Пхукет (Sunday Airlines block)', ['scat', 'sunday'])).toBe(true);
    expect(tourFlies('OM: Muscat из Алматы (GDS)', ['scat', 'sunday'])).toBe(false);
    expect(tourFlies(undefined, ['airastana'])).toBe(false);
  });
});

describe('the flight asked (stage 10, part 34b)', () => {
  it('is a charter, an airline, both or none, and a part of the key of the cache', () => {
    expect(flightAskOf(false, null)).toBeUndefined();
    expect(flightAskOf(false, ' ')).toBeUndefined();
    expect(flightAskOf(true, null)).toEqual(CHARTER);
    expect(flightAskOf(false, 'эйр астана')).toEqual(BY_AIRLINE);
    expect(flightKey(undefined)).toEqual([]);
    expect(flightKey(CHARTER)).toEqual(['charter']);
    expect(flightKey(flightAskOf(true, 'Air Astana'))).toEqual(['charter', 'airline', 'airastana']);
    expect(flightName(CHARTER)).toBe('чартер');
    expect(flightName(BY_AIRLINE)).toBe('Air Astana');
    expect(flightName({ charter: true, airline: AIR_ASTANA })).toBe('чартер Air Astana');

    const query: SearchQuery = {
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
    const plain = queryHash(query, undefined, true);
    expect(queryHash(query, undefined, true, false, [], flightKey(CHARTER))).not.toBe(plain);
    expect(queryHash(query, undefined, true, false, [], [])).toBe(plain);
  });

  it('takes a charter by the name of its tour, an airline with its scheduled flights', () => {
    expect(fitsFlight('TH: Пхукет (Air Astana block)', undefined, CHARTER)).toBe(true);
    expect(fitsFlight('TH: Пхукет (Air Astana GDS)', undefined, CHARTER)).toBe(false);
    expect(fitsFlight('Almaty Phuket', true, CHARTER)).toBe(false);
    expect(fitsFlight('Almaty Phuket', undefined, CHARTER)).toBe(true);
    expect(fitsFlight('TH: Пхукет (Air Astana GDS)', undefined, BY_AIRLINE)).toBe(true);
    expect(fitsFlight('TH: Пхукет (Sunday Airlines block)', undefined, BY_AIRLINE)).toBe(false);
    expect(
      fitsFlight('TH: Пхукет (Air Astana GDS)', undefined, { charter: true, airline: AIR_ASTANA }),
    ).toBe(false);
    expect(
      detailsFit({ tour: 'TH: Пхукет (Air Astana block)', regularFlight: false }, CHARTER),
    ).toBe(true);
    expect(detailsFit({ tour: 42, regularFlight: 'Y' }, BY_AIRLINE)).toBe(false);
  });
});

describe('the tours of the night’s calendar (stage 10, part 34b)', () => {
  const TOURS = [
    { id: '11', name: 'TH: Пхукет из Алматы (Air Astana block)' },
    { id: '12', name: 'TH: Пхукет из Алматы (Air Astana GDS)' },
    { id: '13', name: 'TH: Пхукет из Алматы (Sunday Airlines block)' },
  ];
  const now = new Date('2026-11-26T06:00:00Z');

  it('asks the tours of the flight asked, the charters of a calendar with both kinds', () => {
    expect(askedTourIds(TOURS, CHARTER)).toEqual(['11', '13']);
    expect(askedTourIds(TOURS, BY_AIRLINE)).toEqual(['11', '12']);
    expect(askedTourIds(TOURS, { charter: true, airline: AIR_ASTANA })).toEqual(['11']);
    expect(charterTourIds(TOURS)).toEqual(['11', '13']);
    expect(charterTourIds(TOURS.filter((tour) => tour.id !== '12'))).toBeUndefined();
    expect(charterTourIds(TOURS.filter((tour) => tour.id === '12'))).toBeUndefined();
  });

  it('reads the tours and the days of the charters of a fresh calendar only', () => {
    const calendar = {
      dates: ['2027-01-07'],
      blockDates: ['2027-01-07'],
      tours: TOURS,
      checkedAt: new Date('2026-11-25T19:30:00Z'),
    };
    expect(freshTours(calendar, now)).toEqual(TOURS);
    expect(freshBlockDates(calendar, now)).toEqual(['2027-01-07']);
    const old = { ...calendar, checkedAt: new Date('2026-11-20T19:30:00Z') };
    expect(freshTours(old, now)).toBeUndefined();
    expect(freshBlockDates(old, now)).toEqual([]);
    expect(freshTours({ ...calendar, tours: [] }, now)).toBeUndefined();
    expect(freshTours({ dates: [], checkedAt: calendar.checkedAt }, now)).toBeUndefined();
    expect(freshTours(undefined, now)).toBeUndefined();
  });

  it('asks the charters of a group of dates with a day of a charter, or any when none is known', () => {
    const week = { from: '2027-01-05', to: '2027-01-11' };
    expect(hasCharterDay([], week)).toBe(true);
    expect(hasCharterDay(['2027-01-07'], week)).toBe(true);
    expect(hasCharterDay(['2027-01-03', '2027-01-12'], week)).toBe(false);
  });

  it('names the nearest days of the charters beside the dates, not in them', () => {
    const days = [
      '2026-11-20',
      '2027-01-01',
      '2027-01-02',
      '2027-01-03',
      '2027-01-05',
      '2027-01-07',
      '2027-01-08',
      '2027-01-10',
      '2027-01-20',
    ];
    expect(charterDatesNear(days, { from: '2027-01-05', to: '2027-01-05' }, '2026-11-26')).toEqual([
      '2027-01-01',
      '2027-01-02',
      '2027-01-03',
      '2027-01-07',
      '2027-01-08',
    ]);
    expect(charterDatesNear(days, { from: '2027-01-13', to: '2027-01-14' }, '2026-11-26')).toEqual([
      '2027-01-07',
      '2027-01-08',
      '2027-01-10',
      '2027-01-20',
    ]);
    expect(charterDatesNear([], { from: '2027-01-05', to: '2027-01-05' }, '2026-11-26')).toEqual(
      [],
    );
  });

  it('counts the hotels on a charter and of the flight asked over the whole search', () => {
    const groups = [
      { tour: 'TH: Пхукет (Air Astana block)', regular: null, hotels: ['a', 'b'] },
      { tour: 'TH: Пхукет (Air Astana GDS)', regular: null, hotels: ['b', 'c'] },
      { tour: null, regular: true, hotels: ['d'] },
      { tour: 'Almaty Phuket', regular: false, hotels: ['e'] },
    ];
    expect(flightsOfGroups(groups, undefined)).toEqual({ charterHotels: 3 });
    expect(flightsOfGroups(groups, BY_AIRLINE)).toEqual({ charterHotels: 3, askedHotels: 3 });
    expect(flightsOfGroups(groups, CHARTER)).toEqual({ charterHotels: 3, askedHotels: 3 });
    expect(flightsOfGroups([], CHARTER)).toEqual({ charterHotels: 0, askedHotels: 0 });
  });
});
```

- [ ] **Step 2: Тест падает**

```bash
pnpm exec vitest run apps/api/src/search/flight-filter.spec.ts 2>&1 | grep -E "Tests |FAIL|Error" | head -5
```

Expected: нет модуля `./flight-filter.js`.

- [ ] **Step 3: Код**

#### Правка `apps/api/src/db/schema.ts`

Было:

```ts
export const destinationCalendar = pgTable(
```

Стало:

```ts
/** A tour of a direction as the night's calendar keeps it (stage 10, part 34b): SAMO's id and name. */
export interface CalendarTour {
  id: string;
  name: string;
}

export const destinationCalendar = pgTable(
```

#### Правка `apps/api/src/search/search-calendar.ts`

Было:

```ts
import { addDays, type DateWindow } from './search-plan.js';
```

Стало:

```ts
import type { CalendarTour } from '../db/schema.js';
import { addDays, type DateWindow } from './search-plan.js';
```

#### Правка `apps/api/src/search/search-calendar.ts`

Было:

```ts
export interface DepartureCalendar {
  /** The days of departure of any tour and of those on a block of seats, `YYYY-MM-DD`. */
  dates: readonly string[];
  checkedAt: Date;
}
```

Стало:

```ts
export interface DepartureCalendar {
  /** The days of departure of any tour and of those on a block of seats, `YYYY-MM-DD`. */
  dates: readonly string[];
  checkedAt: Date;
  /** The days of departure of the tours on a block of seats (stage 10, part 34b); none — not read. */
  blockDates?: readonly string[];
  /** The tours of the direction (stage 10, part 34b); none or empty — not known. */
  tours?: readonly CalendarTour[];
}
```

#### Правка `apps/api/src/search/search-plan.ts`

Было:

```ts
  towns: readonly string[] = [],
): string {
  const normalized = normalizeQuery(query);
  const canonical = JSON.stringify([
    // The AI's search that asks for the hotels of the agency's list apart (stage 10, part 2).
    ...(agency ? ['agency'] : []),
    // The towns of the direction chosen asked of the suppliers (stage 10, part 34a: townsKey).
    ...(towns.length > 0 ? ['towns', ...towns] : []),
```

Стало:

```ts
  towns: readonly string[] = [],
  flights: readonly string[] = [],
): string {
  const normalized = normalizeQuery(query);
  const canonical = JSON.stringify([
    // The AI's search that asks for the hotels of the agency's list apart (stage 10, part 2).
    ...(agency ? ['agency'] : []),
    // The towns of the direction chosen asked of the suppliers (stage 10, part 34a: townsKey).
    ...(towns.length > 0 ? ['towns', ...towns] : []),
    // The flight the customer asked for (stage 10, part 34b: flightKey).
    ...(flights.length > 0 ? ['flight', ...flights] : []),
```

Создайте `apps/api/src/search/flight-filter.ts`:

```ts
import { daysBetween } from '@amin/contracts';
import type { CalendarTour } from '../db/schema.js';
import { flightKindOf, REGULAR_TOUR } from './flight-kind.js';
import { CALENDAR_FRESH_DAYS, type DepartureCalendar } from './search-calendar.js';
import { addDays, type DateWindow } from './search-plan.js';

/*
 * The flight the customer asks for (stage 10, part 34b — the dialogues of 26.11: «на 7 января…
 * чартерным рейсом» was told «чартерных вариантов в подборке нет» while Kompas had 62 hotels of
 * Phuket on «Air Astana block»; «С вылетом эйр астана есть варианты?» was answered by the two of
 * the five shown). Kompas gives the cheapest row of a hotel only (`PARTITION_PRICE=32`): the
 * supplier is asked for the tours of the flight (`TOURS`, of the night's calendar), else for a row
 * a hotel and tour. Pure functions.
 */

/** An airline the customer named: its name for the model, and the keys a tour's name is read by. */
export interface AirlineAsked {
  name: string;
  /** Its names in Latin letters, lower case, without spaces («airastana»). */
  keys: string[];
}

/** The flight asked: on a charter, of an airline, or both. */
export interface FlightAsk {
  charter: boolean;
  airline: AirlineAsked | null;
}

/**
 * The airlines of the agency's directions as the tours name them (`keys`) and as the customer says
 * them (`stems`: the beginnings of its words, lower case, without spaces — «эйр астаной» is
 * «эйрастаной»). SCAT flies its charters as Sunday Airlines (the dialogue of 26.11: the tour «BLOCK:
 * Scat», the flights VSV of Sunday Airlines): one carrier for the customer.
 */
const AIRLINES: readonly { name: string; keys: readonly string[]; stems: readonly string[] }[] = [
  {
    name: 'Air Astana',
    keys: ['airastana'],
    stems: ['эйрастан', 'айрастан', 'аирастан', 'эирастан'],
  },
  { name: 'SCAT', keys: ['scat', 'sunday'], stems: ['скат', 'санди', 'сандей', 'сандэй'] },
  { name: 'FlyArystan', keys: ['flyarystan'], stems: ['флайарыстан', 'арыстан'] },
  { name: 'Flydubai', keys: ['flydubai'], stems: ['флайдубай', 'флайдубаи'] },
  { name: 'Air Arabia', keys: ['airarabia'], stems: ['эйрараби', 'айрараби'] },
  { name: 'Qazaq Air', keys: ['qazaqair'], stems: ['казакэйр', 'казахэйр'] },
  { name: 'Air Manas', keys: ['airmanas'], stems: ['эйрманас', 'айрманас'] },
  { name: 'Aero Nomad', keys: ['aeronomad'], stems: ['аэрономад'] },
  { name: 'TezJet', keys: ['tezjet'], stems: ['тезджет', 'тезжет'] },
  { name: 'Turkish Airlines', keys: ['turkishairlines'], stems: ['туркиш', 'турецкиеавиалинии'] },
  { name: 'Pegasus Airlines', keys: ['pegasus'], stems: ['пегас'] },
  {
    name: 'Uzbekistan Airways',
    keys: ['uzbekistanairways'],
    stems: ['узбекистанэйрвейз', 'узбекскиеавиалинии', 'узбекистанскиеавиалинии'],
  },
  { name: 'China Southern Airlines', keys: ['chinasouthern'], stems: ['чайнасаутерн'] },
  { name: 'Hainan Airlines', keys: ['hainanairlines'], stems: ['хайнаньэйрлайнс'] },
  { name: 'VietJet Air', keys: ['vietjet'], stems: ['вьетджет', 'вьетжет'] },
  { name: 'Vietnam Airlines', keys: ['vietnamairlines'], stems: ['вьетнамэйрлайнс'] },
  { name: 'Thai Airways', keys: ['thaiairways'], stems: ['тайэйрвейз'] },
  { name: 'AirAsia', keys: ['airasia'], stems: ['эйрэйша', 'эйрэйжа', 'эйразия', 'айразия'] },
  { name: 'Emirates', keys: ['emirates'], stems: ['эмирейтс'] },
  { name: 'Qatar Airways', keys: ['qatarairways'], stems: ['катарэйрвейз'] },
];

/** A name of an airline shorter than this (its letters) is no name («kc», «ок»). */
const AIRLINE_MIN_LETTERS = 3;
/** The longest name of an airline not known kept for the model. */
const AIRLINE_NAME_MAX = 40;

/** The Cyrillic letters in Latin ones: the name of an airline not known, as a tour would write it. */
const LATIN: Readonly<Record<string, string>> = {
  а: 'a',
  б: 'b',
  в: 'v',
  г: 'g',
  д: 'd',
  е: 'e',
  ж: 'zh',
  з: 'z',
  и: 'i',
  й: 'y',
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
  х: 'kh',
  ц: 'ts',
  ч: 'ch',
  ш: 'sh',
  щ: 'sch',
  ъ: '',
  ы: 'y',
  ь: '',
  э: 'e',
  ю: 'yu',
  я: 'ya',
  ң: 'n',
  ө: 'o',
  ү: 'u',
};

/** The words of a text, lower case, «ё» as «е»: «(Soft Block: AirAstana)» — soft, block, airastana. */
const wordsOf = (text: string): string[] =>
  text
    .toLowerCase()
    .replace(/ё/gu, 'е')
    .match(/[\p{L}\p{N}]+/gu) ?? [];

/**
 * The airline the customer named (`search_tours.airline`): a known one of AIRLINES by its Latin
 * name or the beginning of a Russian one; else the name as it is, its letters in Latin; null — no
 * name (fewer than AIRLINE_MIN_LETTERS letters).
 */
export function airlineAsked(said: string | null | undefined): AirlineAsked | null {
  const own = wordsOf(said ?? '').join('');
  if (own.length < AIRLINE_MIN_LETTERS) return null;
  const known = AIRLINES.find(
    (one) =>
      one.keys.some((key) => own.startsWith(key)) || one.stems.some((stem) => own.startsWith(stem)),
  );
  if (known !== undefined) return { name: known.name, keys: [...known.keys] };
  const latin = [...own].map((letter) => LATIN[letter] ?? letter).join('');
  return { name: (said ?? '').trim().slice(0, AIRLINE_NAME_MAX), keys: [latin] };
}

/**
 * Whether the name of a tour names an airline: a run of its words is one of `keys` («Air Astana
 * block» — air + astana; «Muscat» is not «scat»).
 */
export function tourFlies(tour: string | null | undefined, keys: readonly string[]): boolean {
  const words = wordsOf(tour ?? '');
  const longest = Math.max(0, ...keys.map((key) => key.length));
  for (let at = 0; at < words.length; at += 1) {
    let joined = '';
    for (let next = at; next < words.length && joined.length < longest; next += 1) {
      joined += words[next];
      if (keys.includes(joined)) return true;
    }
  }
  return false;
}

/** The flight asked of `search_tours`; undefined — none (no charter asked, no airline named). */
export function flightAskOf(
  charterOnly: boolean,
  airline: string | null | undefined,
): FlightAsk | undefined {
  const named = airlineAsked(airline);
  if (!charterOnly && named === null) return undefined;
  return { charter: charterOnly, airline: named };
}

/** The flight asked as a part of the key of the cache (queryHash); none — nothing. */
export function flightKey(ask: FlightAsk | undefined): string[] {
  if (ask === undefined) return [];
  return [
    ...(ask.charter ? ['charter'] : []),
    ...(ask.airline === null ? [] : ['airline', ...ask.airline.keys]),
  ];
}

/** The flight asked as the model is told it (`flight_asked`): «чартер», «Air Astana». */
export function flightName(ask: FlightAsk): string {
  if (ask.airline === null) return 'чартер';
  return ask.charter ? `чартер ${ask.airline.name}` : ask.airline.name;
}

/**
 * Whether an offer is of the flight asked: a charter by the kind of its tour (flightKindOf), an
 * airline by the name of its tour (tourFlies) — its scheduled flights too.
 */
export function fitsFlight(
  tour: string | undefined,
  regularFlight: boolean | undefined,
  ask: FlightAsk,
): boolean {
  if (ask.charter && flightKindOf(tour, regularFlight) !== 'charter') return false;
  return ask.airline === null || tourFlies(tour, ask.airline.keys);
}

/** fitsFlight of an offer of a supplier by its `details` (`tour`, `regularFlight`). */
export function detailsFit(details: Readonly<Record<string, unknown>>, ask: FlightAsk): boolean {
  const tour = details['tour'];
  const regular = details['regularFlight'];
  return fitsFlight(
    typeof tour === 'string' ? tour : undefined,
    typeof regular === 'boolean' ? regular : undefined,
    ask,
  );
}

const DAY_MS = 86_400_000;

/** A calendar the search still trusts (CALENDAR_FRESH_DAYS, as calendarDays). */
const isFresh = (
  calendar: DepartureCalendar | undefined,
  now: Date,
): calendar is DepartureCalendar =>
  calendar !== undefined &&
  now.getTime() - calendar.checkedAt.getTime() <= CALENDAR_FRESH_DAYS * DAY_MS;

/** The tours of a fresh calendar; undefined — not known (no calendar, an old one, no tour). */
export function freshTours(
  calendar: DepartureCalendar | undefined,
  now: Date,
): readonly CalendarTour[] | undefined {
  if (!isFresh(calendar, now) || calendar.tours === undefined || calendar.tours.length === 0) {
    return undefined;
  }
  return calendar.tours;
}

/** The days of the charters of a fresh calendar; none known — an empty list. */
export function freshBlockDates(
  calendar: DepartureCalendar | undefined,
  now: Date,
): readonly string[] {
  return isFresh(calendar, now) ? (calendar.blockDates ?? []) : [];
}

/**
 * The tours of the flight asked a supplier is asked for (`TOURS`): a charter — every tour not named
 * a scheduled flight (REGULAR_TOUR: one of another kind asked too costs nothing, each offer is
 * checked by fitsFlight); an airline — those whose name names it.
 */
export function askedTourIds(tours: readonly CalendarTour[], ask: FlightAsk): string[] {
  return tours
    .filter(
      (tour) =>
        (!ask.charter || !REGULAR_TOUR.test(tour.name)) &&
        (ask.airline === null || tourFlies(tour.name, ask.airline.keys)),
    )
    .map((tour) => tour.id);
}

/**
 * The tours of a charter asked beside the windows of the AI's search (stage 10, part 34b: a hotel's
 * charter dearer than its scheduled flight is no row of a window); undefined — none of them, or
 * every tour is one (the windows have them).
 */
export function charterTourIds(tours: readonly CalendarTour[]): string[] | undefined {
  const ids = tours.filter((tour) => !REGULAR_TOUR.test(tour.name)).map((tour) => tour.id);
  return ids.length === 0 || ids.length === tours.length ? undefined : ids;
}

/** Whether a group of dates has a day of a charter of the calendar; none known — it may. */
export function hasCharterDay(blockDates: readonly string[], dates: DateWindow): boolean {
  return blockDates.length === 0 || blockDates.some((day) => day >= dates.from && day <= dates.to);
}

/** The days around the customer's dates the days of the charters are told from. */
export const CHARTER_NEAR_DAYS = 7;
/** The days of the charters told at most. */
export const CHARTER_DATES_FOR_AI = 5;

/**
 * The days of the charters of the calendar beside the customer's dates (`charter_dates`, a search
 * without a charter): within `days` of them, not in them (a day of the calendar the search found no
 * charter on has no seats or no price), after today; the `most` nearest, in order.
 */
export function charterDatesNear(
  blockDates: readonly string[],
  window: DateWindow,
  today: string,
  days = CHARTER_NEAR_DAYS,
  most = CHARTER_DATES_FOR_AI,
): string[] {
  const from = addDays(window.from, -days);
  const to = addDays(window.to, days);
  const distance = (day: string): number =>
    day < window.from ? daysBetween(day, window.from) : daysBetween(window.to, day);
  return [...new Set(blockDates)]
    .filter(
      (day) => day > today && day >= from && day <= to && (day < window.from || day > window.to),
    )
    .sort((one, other) => distance(one) - distance(other) || (one < other ? -1 : 1))
    .slice(0, most)
    .sort();
}

/** A tour of the offers of a search (SearchStore.tourGroups): its name, its mark, its hotels. */
export interface TourGroup {
  tour: string | null;
  regular: boolean | null;
  hotels: readonly string[];
}

/**
 * The hotels of the whole search on a charter, and of the flight asked (stage 10, part 34b: the
 * model says «чартерных нет» only when the search has none, not its list of five).
 */
export function flightsOfGroups(
  groups: readonly TourGroup[],
  ask: FlightAsk | undefined,
): { charterHotels: number; askedHotels?: number } {
  const charter = new Set<string>();
  const asked = new Set<string>();
  for (const group of groups) {
    const tour = group.tour ?? undefined;
    const regular = group.regular ?? undefined;
    if (flightKindOf(tour, regular) === 'charter') {
      for (const hotel of group.hotels) charter.add(hotel);
    }
    if (ask !== undefined && fitsFlight(tour, regular, ask)) {
      for (const hotel of group.hotels) asked.add(hotel);
    }
  }
  return { charterHotels: charter.size, ...(ask === undefined ? {} : { askedHotels: asked.size }) };
}
```

- [ ] **Step 4: Тесты проходят, типы**

```bash
pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && echo types-ok
pnpm exec vitest run apps/api/src/search/flight-filter.spec.ts apps/api/src/search/search-plan.spec.ts apps/api/src/search/search-calendar.spec.ts apps/api/src/search/holiday-direction.spec.ts 2>&1 | grep -E "Tests |FAIL"
```

Expected: `types-ok`; проходят.

- [ ] **Step 5: Коммит**

```bash
git add apps/api/src/search/flight-filter.ts apps/api/src/search/flight-filter.spec.ts apps/api/src/db/schema.ts apps/api/src/search/search-calendar.ts apps/api/src/search/search-plan.ts
git commit -m "feat: the flight the customer asks for - a charter or an airline in any writing, the tours of the calendar, the charters of the whole search

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---
### Task 2: Туры направления в ночном календаре; `TOURS` и строка на отель и тур у поставщика

**Files:**
- Create: `apps/api/drizzle/0072_charter_airline.sql`, `apps/api/drizzle/meta/0072_snapshot.json` (drizzle-kit)
- Modify: `apps/api/src/db/schema.ts` (`destination_calendar.tours`), `apps/api/src/destinations/destination-calendar.ts` (`sync`), `apps/api/src/search/search-catalog.ts` (`departureCalendars`, `SupplierPlan`), `apps/api/src/suppliers/travel-supplier.ts` (`tourIds`, `byTour`), `apps/api/src/suppliers/samo/samo-prices.ts` (`searchParams`, `SAMO_TOUR_GROUPING`), `apps/api/src/suppliers/samo/samo-adapter.ts` (`searchOffers`), `apps/api/src/suppliers/samo/samo-prices.spec.ts`, `apps/api/test/destination-calendar.int-spec.ts`, `apps/api/test/migrate.int-spec.ts`, `apps/api/test/hotel-tables.int-spec.ts`

- [ ] **Step 1: Тесты**

#### Правка `apps/api/src/suppliers/samo/samo-prices.spec.ts`

Было:

```ts
  SAMO_SEARCH_GROUPING,
  type SamoOfferRequest,
```

Стало:

```ts
  SAMO_SEARCH_GROUPING,
  SAMO_TOUR_GROUPING,
  type SamoOfferRequest,
```

#### Правка `apps/api/src/suppliers/samo/samo-prices.spec.ts`

Было:

```ts
    expect(params).toMatchObject({ HOTELS: '123,456', PARTITION_PRICE: SAMO_SEARCH_GROUPING });
    expect(SAMO_SEARCH_GROUPING).toBe(32);
  });
```

Стало:

```ts
    expect(params).toMatchObject({ HOTELS: '123,456', PARTITION_PRICE: SAMO_SEARCH_GROUPING });
    expect(SAMO_SEARCH_GROUPING).toBe(32);
  });

  it('asks the tours of the flight asked, or a row a hotel and tour (stage 10, part 34b)', () => {
    expect(SAMO_TOUR_GROUPING).toBe(8);
    expect(searchParams({ ...QUERY, tourIds: ['11', '13'] }, 1, '2')).toMatchObject({
      TOURS: '11,13',
      PARTITION_PRICE: 32,
    });
    expect(searchParams({ ...QUERY, tourIds: [] }, 1, '2')).not.toHaveProperty('TOURS');
    expect(searchParams(QUERY, 1, '2')).not.toHaveProperty('TOURS');
    expect(searchParams({ ...QUERY, byTour: true }, 1, '2')).toMatchObject({ PARTITION_PRICE: 40 });
    expect(searchParams({ ...QUERY, byTour: true, byDate: true }, 1, '2')).toMatchObject({
      PARTITION_PRICE: 136,
    });
    expect(
      searchParams({ ...QUERY, hotelIds: ['123'], cheapestOfHotel: true, byTour: true }, 1, '2'),
    ).toMatchObject({ HOTELS: '123', PARTITION_PRICE: 40 });
  });
```

#### Правка `apps/api/test/destination-calendar.int-spec.ts`

Было:

```ts
    expect(egypt).toMatchObject([
      {
        blockTours: ['EG: Шарм-Эль-Шейх из Бишкека (BLOCK: Red Sea Airlines)'],
```

Стало:

```ts
    expect(egypt).toMatchObject([
      {
        // The tours with their ids (stage 10, part 34b): the search asks them by `TOURS`.
        tours: [
          { id: '21', name: 'EG: Шарм-Эль-Шейх из Бишкека (BLOCK: Red Sea Airlines)' },
          { id: '22', name: 'EG: Шарм-Эль-Шейх из Бишкека (GDS)' },
        ],
        blockTours: ['EG: Шарм-Эль-Шейх из Бишкека (BLOCK: Red Sea Airlines)'],
```

- [ ] **Step 2: Тесты падают**

```bash
pnpm exec vitest run apps/api/src/suppliers/samo/samo-prices.spec.ts 2>&1 | grep -E "Tests |FAIL|Error" | head -5
```

Expected: `samo-prices.spec` — новый тест падает (`SAMO_TOUR_GROUPING` нет). `destination-calendar.int-spec` без столбца не запускается — проверяется после шага 3.

- [ ] **Step 3: Код**

#### Правка `apps/api/src/db/schema.ts`

Было:

```ts
    /** The days of departure of any tour of the direction. */
    dates: date('dates', { mode: 'string' })
      .array()
      .notNull()
      .default(sql`'{}'::date[]`),
    checkedAt: timestamp('checked_at', { withTimezone: true }).notNull(),
```

Стало:

```ts
    /** The days of departure of any tour of the direction. */
    dates: date('dates', { mode: 'string' })
      .array()
      .notNull()
      .default(sql`'{}'::date[]`),
    /**
     * The tours of the direction, SAMO's ids and names (stage 10, part 34b): the AI's search asks
     * the supplier for the tours of a charter or of an airline by them (`TOURS`).
     */
    tours: jsonb('tours')
      .$type<CalendarTour[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    checkedAt: timestamp('checked_at', { withTimezone: true }).notNull(),
```

```bash
cd apps/api && pnpm exec drizzle-kit generate --name charter_airline 2>&1 | tail -3; cd ../..
tail -c1 apps/api/drizzle/meta/_journal.json | od -c | head -1   # не `\n` — дописать:
printf '\n' >> apps/api/drizzle/meta/_journal.json
```

Expected: код 0, `drizzle/0072_charter_airline.sql`, `meta/0072_snapshot.json` и запись `0072_charter_airline` в `_journal.json` — как их написал drizzle-kit; SQL drizzle-kit — `ALTER TABLE "destination_calendar" ADD COLUMN "tours" jsonb DEFAULT '[]'::jsonb NOT NULL;`. SQL заменяется повторяемым (задача 6 добавит в ту же миграцию текст продаж):

Замените содержимое `apps/api/drizzle/0072_charter_airline.sql`:

```sql
-- By hand (stage 10, part 34b): the tours of each direction of the night's calendar (`tours`: their
-- SAMO ids and names - the AI's search asks the supplier for the tours of a charter or of an airline
-- by `TOURS`). drizzle-kit wrote the column; IF NOT EXISTS - run again it changes nothing.
ALTER TABLE "destination_calendar" ADD COLUMN IF NOT EXISTS "tours" jsonb DEFAULT '[]'::jsonb NOT NULL;
```

#### Правка `apps/api/src/destinations/destination-calendar.ts`

Было:

```ts
          const row = {
            blockTours: unique(block.map((tour) => tour.name)),
```

Стало:

```ts
          const row = {
            // The tours with their ids (stage 10, part 34b): the AI's search asks them by `TOURS`.
            tours: tours.map((tour) => ({ id: tour.externalId, name: tour.name })),
            blockTours: unique(block.map((tour) => tour.name)),
```

#### Правка `apps/api/src/search/search-catalog.ts`

Было:

```ts
import type { DepartureCalendar } from './search-calendar.js';
```

Стало:

```ts
import type { FlightAsk } from './flight-filter.js';
import type { DepartureCalendar } from './search-calendar.js';
```

#### Правка `apps/api/src/search/search-catalog.ts`

Было:

```ts
  /** Set when this supplier has none of the resorts or meal groups asked for: it is not asked. */
  skipReason?: Extract<SearchSkipReason, 'resorts' | 'meals'>;
}
```

Стало:

```ts
  /** Set when this supplier has none of the resorts or meal groups asked for: it is not asked. */
  skipReason?: Extract<SearchSkipReason, 'resorts' | 'meals'>;
  /** The tours asked (SAMO `TOURS`; stage 10, part 34b): those of the flight asked. */
  tourIds?: string[];
  /** A row a hotel and tour (stage 10, part 34b): the flight asked, its tours not known. */
  byTour?: boolean;
  /** The flight the customer asked for (stage 10, part 34b): an offer not of it is dropped. */
  flight?: FlightAsk;
}
```

#### Правка `apps/api/src/search/search-catalog.ts`

Было:

```ts
        dates: destinationCalendar.dates,
        blockDates: destinationCalendar.blockDates,
        checkedAt: destinationCalendar.checkedAt,
      })
```

Стало:

```ts
        dates: destinationCalendar.dates,
        blockDates: destinationCalendar.blockDates,
        tours: destinationCalendar.tours,
        checkedAt: destinationCalendar.checkedAt,
      })
```

#### Правка `apps/api/src/search/search-catalog.ts`

Было:

```ts
      calendars.set(row.supplierId, {
        dates: [...row.dates, ...row.blockDates],
        checkedAt: row.checkedAt,
      });
```

Стало:

```ts
      calendars.set(row.supplierId, {
        dates: [...row.dates, ...row.blockDates],
        checkedAt: row.checkedAt,
        // The days of the charters and the tours (stage 10, part 34b).
        blockDates: row.blockDates,
        tours: row.tours,
      });
```

#### Правка `apps/api/src/suppliers/travel-supplier.ts`

Было:

```ts
   * stage 10, part 9: the nearest dates of an empty search). The range is at most 31 days.
   */
  byDate?: boolean;
```

Стало:

```ts
   * stage 10, part 9: the nearest dates of an empty search). The range is at most 31 days.
   */
  byDate?: boolean;
  /** Only the tours of these ids (SAMO: `TOURS`; stage 10, part 34b: the tours of the flight asked). */
  tourIds?: readonly string[];
  /**
   * The cheapest price of each tour too (SAMO: `PARTITION_PRICE` + 8; stage 10, part 34b): the
   * flight asked of tours not known — the other tours of a hotel do not hide it.
   */
  byTour?: boolean;
```

#### Правка `apps/api/src/suppliers/samo/samo-prices.ts`

Было:

```ts
export const SAMO_RECHECK_GROUPING = 63;
```

Стало:

```ts
export const SAMO_RECHECK_GROUPING = 63;

/**
 * Added to `PARTITION_PRICE` of a search (stage 10, part 34b): the cheapest price of each tour too
 * (8, the code of the tour in SAMO_RECHECK_GROUPING) — a hotel's charter dearer than its scheduled
 * flight of the date is a row of its own when the tours of the flight asked are not known.
 */
export const SAMO_TOUR_GROUPING = 8;
```

#### Правка `apps/api/src/suppliers/samo/samo-prices.ts`

Было:

```ts
  const hotels = query.hotelIds ?? [];
  return {
```

Стало:

```ts
  const hotels = query.hotelIds ?? [];
  const tours = query.tourIds ?? [];
  return {
```

#### Правка `apps/api/src/suppliers/samo/samo-prices.ts`

Было:

```ts
    ...(hotels.length > 0 ? { HOTELS: hotels.join(',') } : {}),
    ...flagParams(query.withoutSeats === true),
    PARTITION_PRICE:
      query.byDate === true
        ? SAMO_DATES_GROUPING
        : hotels.length > 0 && query.cheapestOfHotel !== true
          ? SAMO_HOTEL_DATES_GROUPING
          : SAMO_SEARCH_GROUPING,
```

Стало:

```ts
    ...(hotels.length > 0 ? { HOTELS: hotels.join(',') } : {}),
    // The tours of the flight asked (stage 10, part 34b).
    ...(tours.length > 0 ? { TOURS: tours.join(',') } : {}),
    ...flagParams(query.withoutSeats === true),
    PARTITION_PRICE:
      (query.byDate === true
        ? SAMO_DATES_GROUPING
        : hotels.length > 0 && query.cheapestOfHotel !== true
          ? SAMO_HOTEL_DATES_GROUPING
          : SAMO_SEARCH_GROUPING) + (query.byTour === true ? SAMO_TOUR_GROUPING : 0),
```

#### Правка `apps/api/src/suppliers/samo/samo-adapter.ts`

Было:

```ts
    this.#idList(action, 'STARS', query.starGroupIds);
```

Стало:

```ts
    this.#idList(action, 'STARS', query.starGroupIds);
    this.#idList(action, 'TOURS', query.tourIds ?? []);
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
    expect(result).toEqual({ applied: 72 });
```

Стало:

```ts
    // Stage 10, part 34b: 0072.
    expect(result).toEqual({ applied: 73 });
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
      { key: 'system.style', version: 4, active: true },
    ]);
    expect(await appliedRows(url)).toEqual([{ count: '72' }]);
```

Стало:

```ts
      { key: 'system.style', version: 4, active: true },
    ]);
    expect(await appliedRows(url)).toEqual([{ count: '73' }]);
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
    expect(result).toEqual({ applied: 0 });
    expect(await appliedRows(url)).toEqual([{ count: '72' }]);
```

Стало:

```ts
    expect(result).toEqual({ applied: 0 });
    expect(await appliedRows(url)).toEqual([{ count: '73' }]);
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
    expect(results).toEqual([{ applied: 72 }, { applied: 0 }]);
    expect(await appliedRows(url)).toEqual([{ count: '72' }]);
```

Стало:

```ts
    expect(results).toEqual([{ applied: 73 }, { applied: 0 }]);
    expect(await appliedRows(url)).toEqual([{ count: '73' }]);
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
    await query(url, "INSERT INTO system_alerts (kind, value) VALUES ('model_rate_limited', 3)");
    expect(await appliedRows(url)).toEqual([{ count: '72' }]);
```

Стало:

```ts
    await query(url, "INSERT INTO system_alerts (kind, value) VALUES ('model_rate_limited', 3)");
    expect(await appliedRows(url)).toEqual([{ count: '73' }]);
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
    // Stage 10, part 31: and 0069; part 32b: 0070; part 32c: 0071.
    expect(await runMigrations(url)).toEqual({ applied: 18 });
```

Стало:

```ts
    // Stage 10, part 31: and 0069; part 32b: 0070; part 32c: 0071; part 34b: 0072.
    expect(await runMigrations(url)).toEqual({ applied: 19 });
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
    // Stage 10, part 31: and 0069; part 32b: 0070; part 32c: 0071.
    expect(await runMigrations(url)).toEqual({ applied: 17 });
```

Стало:

```ts
    // Stage 10, part 31: and 0069; part 32b: 0070; part 32c: 0071; part 34b: 0072.
    expect(await runMigrations(url)).toEqual({ applied: 18 });
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
    // Stage 10, part 31: and 0069; part 32b: 0070; part 32c: 0071.
    expect(await runMigrations(url)).toEqual({ applied: 12 });
```

Стало:

```ts
    // Stage 10, part 31: and 0069; part 32b: 0070; part 32c: 0071; part 34b: 0072.
    expect(await runMigrations(url)).toEqual({ applied: 13 });
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
    // Stage 10, part 31: and 0069; part 32b: 0070; part 32c: 0071.
    expect(await runMigrations(url)).toEqual({ applied: 10 });
```

Стало:

```ts
    // Stage 10, part 31: and 0069; part 32b: 0070; part 32c: 0071; part 34b: 0072.
    expect(await runMigrations(url)).toEqual({ applied: 11 });
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
    // Stage 10, part 31: and 0069; part 32b: 0070; part 32c: 0071.
    expect(await runMigrations(url)).toEqual({ applied: 21 });
```

Стало:

```ts
    // Stage 10, part 31: and 0069; part 32b: 0070; part 32c: 0071; part 34b: 0072.
    expect(await runMigrations(url)).toEqual({ applied: 22 });
```

#### Правка `apps/api/test/hotel-tables.int-spec.ts`

Было:

```ts
    // first message with a list (0071).
    expect(reopened).toBe(32);

    const again = await runMigrations(url);

    expect(again).toEqual({ applied: 32 });
```

Стало:

```ts
    // first message with a list (0071); part 34b: the tours of the calendar, the charter and the
    // airline of the sales (0072).
    expect(reopened).toBe(33);

    const again = await runMigrations(url);

    expect(again).toEqual({ applied: 33 });
```

- [ ] **Step 4: Тесты проходят, типы**

```bash
pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && echo types-ok
pnpm exec vitest run apps/api/src/suppliers/samo/samo-prices.spec.ts apps/api/src/search/search-calendar.spec.ts 2>&1 | grep -E "Tests |FAIL"
pnpm exec vitest run apps/api/test/destination-calendar.int-spec.ts 2>&1 | grep -E "Tests |FAIL"
pnpm exec vitest run apps/api/test/samo-adapter-search.spec.ts 2>&1 | grep -E "Tests |FAIL"
pnpm exec vitest run apps/api/test/search-calendar-days.int-spec.ts 2>&1 | grep -E "Tests |FAIL"
```

Expected: `types-ok`; проходят. `migrate.int-spec` и `hotel-tables.int-spec` — в задаче 6 (там же текст продаж той же миграции).

- [ ] **Step 5: Коммит**

```bash
git add apps/api/drizzle apps/api/src/db/schema.ts apps/api/src/destinations/destination-calendar.ts apps/api/src/search/search-catalog.ts apps/api/src/suppliers apps/api/test/destination-calendar.int-spec.ts apps/api/test/migrate.int-spec.ts apps/api/test/hotel-tables.int-spec.ts
git commit -m "feat: the night's calendar keeps the tours of a direction with their ids; a search may ask some tours of SAMO or a row a hotel and tour

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---
### Task 3: Поиск — туры условия у поставщика, чартерные запросы рядом с окнами, факты всего поиска

**Files:**
- Create: `apps/api/test/search-charters.int-spec.ts`
- Modify: `apps/api/src/search/search.service.ts` (`SearchOptions.charterOnly`, `airline`, `SupplierOutcome.charters`, `PlanAsks.flight`, `FlightsTold`, `search`, `#askPlans`, `#askSupplier`, `#askCharters`, `#request`, `#recordsOf`, `#results`, `#flightsTold`, `nearDates`, `requestsOf`), `apps/api/src/search/search-store.ts` (`tourGroups`)

- [ ] **Step 1: Тесты**

Создайте `apps/api/test/search-charters.int-spec.ts`:

```ts
import type { CountrySuppliers, KgsRates, SearchQuery } from '@amin/contracts';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { inArray } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { Db } from '../src/db/client.js';
import { DATABASE } from '../src/db/database.module.js';
import { type CalendarTour, destinationCalendar, searches, suppliers } from '../src/db/schema.js';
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

const KOMPAS_TOKEN = 'fake-samo-token-charters-kompas';
const CRYSTAL_TOKEN = 'fake-samo-token-charters-crystal';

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

const CHARTER_TOUR = 'TR: Анталья из Бишкека (BLOCK: Air Astana)';
const REGULAR_TOUR = 'TR: Анталья из Бишкека (GDS: Pegasus Airlines)';
/** Kompas's tours of Turkey from Bishkek as the night's calendar keeps them. */
const TOURS: CalendarTour[] = [
  { id: '11', name: CHARTER_TOUR },
  { id: '12', name: REGULAR_TOUR },
];
/** The cheapest row of each hotel: the scheduled flights. */
const REGULAR: ScriptedPrice[] = [
  {
    hotelKey: '1001',
    hotel: 'Kompas Five',
    price: 900,
    star: '*****',
    fields: { tour: REGULAR_TOUR },
  },
  {
    hotelKey: '1002',
    hotel: 'Kompas Four',
    price: 700,
    star: '****',
    fields: { tour: REGULAR_TOUR },
  },
];
/** The charter of Kompas Five, dearer than its scheduled flight: no row of a hotel's cheapest. */
const charterOf = (params: Record<string, string>): ScriptedPrice => ({
  hotelKey: '1001',
  hotel: 'Kompas Five',
  price: 1_200,
  star: '*****',
  fields: { tour: CHARTER_TOUR, id: `0xc1001-${params['CHECKIN_BEG'] ?? ''}` },
});
/**
 * Kompas as SAMO answers (stage 10, part 34b): the tours asked (`TOURS`) only; none asked — the
 * cheapest row of each hotel, its charter hidden, unless a row a hotel and tour is asked (40).
 */
const kompasAnswer = (params: Record<string, string>): FakeSamoReply => {
  const asked = params['TOURS']?.split(',');
  const tours = asked ?? ['11', '12'];
  const byTour = params['PARTITION_PRICE'] === '40' || params['PARTITION_PRICE'] === '136';
  return pricesAnswer(params, [
    ...(tours.includes('12') ? REGULAR : []),
    ...(tours.includes('11') && (asked !== undefined || byTour) ? [charterOf(params)] : []),
  ]);
};

/**
 * The charter of the customer (stage 10, part 34b: the dialogue of 26.11 — «на 7 января…
 * чартерным рейсом» was told «чартерных вариантов в подборке нет» while Kompas had 62 hotels of
 * Phuket on «Air Astana block», each dearer than the scheduled flight of its hotel): the tours of a
 * charter asked beside the windows; the tours of the flight asked only; a row a hotel and tour
 * without the tours of the calendar; what the whole search has of the charters.
 */
describe('the charters and the airline of the AI’s search (stage 10, part 34b)', () => {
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
  /** Turkey from Bishkek, `days` of departure from `from` days ahead, 7 nights, two adults. */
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
  const priceRequests = () =>
    kompasFake.requests.filter((one) => one.action === 'SearchTour_PRICES');
  const searchDone = () => lines.find((line) => line.message === 'search done')?.fields ?? {};
  /** Kompas's calendar of Turkey from Bishkek (`1`, `6`): `day` a day of departure. */
  const calendarOf = async (
    day: string,
    more: { tours?: CalendarTour[]; blockDates?: string[] } = {},
  ) => {
    const row = {
      dates: [day],
      blockDates: more.blockDates ?? [day],
      tours: more.tours ?? TOURS,
      checkedAt: new Date(),
    };
    await db
      .insert(destinationCalendar)
      .values({ supplierId: ids.kompas, departureExternalId: '1', countryExternalId: '6', ...row })
      .onConflictDoUpdate({
        target: [
          destinationCalendar.supplierId,
          destinationCalendar.departureExternalId,
          destinationCalendar.countryExternalId,
        ],
        set: row,
      });
  };
  const reset = async () => {
    kompasFake.reset();
    crystalFake.reset();
    lines.length = 0;
    kompasFake.reply('SearchTour_PRICES', kompasAnswer);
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

  it('asks the tours of a charter beside the windows: a charter dearer than the scheduled flight is found', async () => {
    const query = queryOn(60, 1);
    await calendarOf(query.checkIn.from);
    const found = await search(query);

    const charters = priceRequests().filter((one) => one.params['TOURS'] === '11');
    expect(charters).toHaveLength(1);
    expect(charters[0]!.params['PARTITION_PRICE']).toBe('32');
    // Kompas Five by its charter: its scheduled flight goes beside it (stage 10, part 31).
    expect(found.offers.map((offer) => [offer.hotel, offer.price]).sort()).toEqual([
      ['Kompas Five', 1_200],
      ['Kompas Four', 700],
    ]);
    expect(found.flights).toEqual({ charterHotels: 1 });
    expect(searchDone()).toMatchObject({
      charters: [{ supplier: 'kompas', requests: 1, offers: 1, failed: 0 }],
    });
  });

  it('asks no tours of a charter without a day of a charter in the dates, nor of a calendar of one kind', async () => {
    const query = queryOn(62, 1);
    await calendarOf(query.checkIn.from, { blockDates: [daysFromToday(75)] });
    await search(query);
    expect(priceRequests().filter((one) => one.params['TOURS'] !== undefined)).toEqual([]);

    await reset();
    await calendarOf(query.checkIn.from, { tours: [TOURS[1]!] });
    const found = await search(query);
    expect(priceRequests().filter((one) => one.params['TOURS'] !== undefined)).toEqual([]);
    expect(found.flights).toEqual({ charterHotels: 0 });
  });

  it('tells no charter in the whole search, and the days of the charters of the calendar beside the dates', async () => {
    const query = queryOn(64, 1);
    const near = daysFromToday(66);
    await calendarOf(query.checkIn.from, {
      tours: [TOURS[1]!],
      blockDates: [near, daysFromToday(90)],
    });
    const found = await search(query);

    expect(found.flights).toEqual({ charterHotels: 0, charterDates: [near] });
  });

  it('asks only the tours of a charter when the customer asks a charter', async () => {
    const query = queryOn(68, 1);
    await calendarOf(query.checkIn.from);
    const found = await search(query, { forAi: true, pageSize: 5, charterOnly: true });

    const asked = priceRequests();
    expect(asked.length).toBeGreaterThan(0);
    expect(asked.every((one) => one.params['TOURS'] === '11')).toBe(true);
    expect(found.offers.map((offer) => offer.hotel)).toEqual(['Kompas Five']);
    expect(found.flights).toEqual({ charterHotels: 1, asked: { name: 'чартер', hotels: 1 } });
    expect(searchDone()).toMatchObject({ flight: ['charter'] });
  });

  it('asks the tours of the airline named, its scheduled flights too', async () => {
    const query = queryOn(72, 1);
    await calendarOf(query.checkIn.from);
    const found = await search(query, { forAi: true, pageSize: 5, airline: 'пегас' });

    expect(priceRequests().every((one) => one.params['TOURS'] === '12')).toBe(true);
    expect(found.offers.map((offer) => offer.hotel).sort()).toEqual(['Kompas Five', 'Kompas Four']);
    expect(found.flights).toMatchObject({ asked: { name: 'Pegasus Airlines', hotels: 2 } });
  });

  it('keeps the search of a flight asked apart in the cache', async () => {
    const query = queryOn(76, 1);
    await calendarOf(query.checkIn.from);
    const cache = { 'search.cacheMinutes': 30 };
    await search(query, { forAi: true, pageSize: 5 }, cache);
    const charter = await search(query, { forAi: true, pageSize: 5, charterOnly: true }, cache);
    const again = await search(query, { forAi: true, pageSize: 5, charterOnly: true }, cache);

    expect(charter.cached).toBe(false);
    expect(again.cached).toBe(true);
    expect(again.flights).toEqual({ charterHotels: 1, asked: { name: 'чартер', hotels: 1 } });
  });

  it('asks a row a hotel and tour without the tours of the calendar, and keeps the flight asked', async () => {
    const query = queryOn(80, 1);
    const found = await search(query, { forAi: true, pageSize: 5, charterOnly: true });

    const asked = priceRequests();
    expect(asked.length).toBeGreaterThan(0);
    expect(
      asked.every(
        (one) => one.params['TOURS'] === undefined && one.params['PARTITION_PRICE'] === '40',
      ),
    ).toBe(true);
    expect(found.offers.map((offer) => offer.hotel)).toEqual(['Kompas Five']);
  });

  it('asks the dates once, a row a hotel and tour, when the calendar has no tour of the airline', async () => {
    const query = queryOn(84, 1);
    await calendarOf(query.checkIn.from);
    const found = await search(query, { forAi: true, pageSize: 5, airline: 'Qatar Airways' });

    const windows = priceRequests().filter((one) => one.params['HOTELS'] === undefined);
    expect(windows).toHaveLength(1);
    expect(windows[0]!.params['PARTITION_PRICE']).toBe('40');
    expect(windows[0]!.params['TOURS']).toBeUndefined();
    expect(found.total).toBe(0);
    expect(found.flights).toMatchObject({ asked: { name: 'Qatar Airways', hotels: 0 } });
  });

  it('asks the near dates of the tours of the flight asked, each offer checked', async () => {
    const query = queryOn(88, 1);
    await calendarOf(query.checkIn.from);
    const found = await search(query, { forAi: true, pageSize: 5, charterOnly: true });
    kompasFake.reset();
    kompasFake.reply('SearchTour_PRICES', kompasAnswer);

    const near = await serviceWith().nearDates(query, found.suppliers, {
      days: 7,
      nights: query.nights,
      flight: { charter: true, airline: null },
    });

    const asked = priceRequests();
    expect(asked).toHaveLength(1);
    expect(asked[0]!.params).toMatchObject({ TOURS: '11', PARTITION_PRICE: '128' });
    expect(near?.rows.map((row) => row.price)).toEqual([1_200]);
  });
});
```

- [ ] **Step 2: Тесты падают**

```bash
pnpm exec vitest run apps/api/test/search-charters.int-spec.ts 2>&1 | grep -E "Tests |FAIL|error" | head -12
```

Expected: ошибки типов не останавливают vitest; падают все 9 (`flights` нет, `TOURS` не спрашивается, условие не читается).

- [ ] **Step 3: Код**

#### Правка `apps/api/src/search/search-store.ts`

Было:

```ts
import type { TripRank } from './holiday-direction.js';
```

Стало:

```ts
import type { TourGroup } from './flight-filter.js';
import type { TripRank } from './holiday-direction.js';
```

#### Правка `apps/api/src/search/search-store.ts`

Было:

```ts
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

Стало:

```ts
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

  /**
   * The tours of a search's offers (stage 10, part 34b: flightsOfGroups — the charters of the whole
   * search, not of its list): each name of a tour with the mark of a scheduled flight (`raw`), and
   * the hotels of its offers.
   */
  async tourGroups(searchId: string): Promise<TourGroup[]> {
    const tour = sql<string | null>`${offers.raw}->>'tour'`;
    const regular = sql<boolean | null>`(${offers.raw}->>'regularFlight')::boolean`;
    return this.db
      .select({ tour, regular, hotels: sql<string[]>`array_agg(distinct ${hotelKeyOfOffer})` })
      .from(offers)
      .where(eq(offers.searchId, searchId))
      .groupBy(tour, regular);
  }
```

#### Правка `apps/api/src/search/search.service.ts`

Было:

```ts
import { dropRegularBesideCharter } from './flight-kind.js';
```

Стало:

```ts
import { dropRegularBesideCharter } from './flight-kind.js';
import {
  askedTourIds,
  charterDatesNear,
  charterTourIds,
  detailsFit,
  type FlightAsk,
  flightAskOf,
  flightKey,
  flightName,
  flightsOfGroups,
  freshBlockDates,
  freshTours,
  hasCharterDay,
} from './flight-filter.js';
```

#### Правка `apps/api/src/search/search.service.ts`

Было:

```ts
   * not «дешевле»; pickByLevels); kept off by a budget of the request and by `cheaper`.
   */
  levels?: boolean;
}
```

Стало:

```ts
   * not «дешевле»; pickByLevels); kept off by a budget of the request and by `cheaper`.
   */
  levels?: boolean;
  /**
   * Charters only (stage 10, part 34b: `search_tours.charter_only`): each supplier asked for the
   * tours of a charter of its night's calendar (`TOURS`), else for a row a hotel and tour; an offer
   * on a scheduled flight is dropped.
   */
  charterOnly?: boolean;
  /**
   * The airline the customer named (stage 10, part 34b: `search_tours.airline`, airlineAsked): the
   * tours whose name names it, their scheduled flights too.
   */
  airline?: string | null;
}
```

#### Правка `apps/api/src/search/search.service.ts`

Было:

```ts
  /** The requests of the hotels of the agency's list (stage 10, part 2), one a group at most. */
  agency: AgencyOutcome[];
```

Стало:

```ts
  /** The requests of the hotels of the agency's list (stage 10, part 2), one a group at most. */
  agency: AgencyOutcome[];
  /**
   * The requests of the tours of a charter of the supplier's calendar (stage 10, part 34b), one a
   * group of windows at most: Kompas gives a hotel's cheapest row only, and its charter dearer than
   * a scheduled flight of the date is in no page of a window.
   */
  charters: AgencyOutcome[];
```

#### Правка `apps/api/src/search/search.service.ts`

Было:

```ts
  /** When no later page of a window starts any more (stage 10, part 34a: LATER_PAGES_SHARE). */
  pagesUntil: number;
}
```

Стало:

```ts
  /** When no later page of a window starts any more (stage 10, part 34a: LATER_PAGES_SHARE). */
  pagesUntil: number;
  /** The flight the customer asked for (stage 10, part 34b); none — any. */
  flight: FlightAsk | undefined;
}
```

#### Правка `apps/api/src/search/search.service.ts`

Было:

```ts
/** What the AI is told of what its list is made of (stage 10, part 3: AiSearchResults). */
interface ScopeTold {
```

Стало:

```ts
/**
 * What the whole search has of the flights (stage 10, part 34b — the dialogue of 26.11: «в подборке
 * только регулярные рейсы» of a list of five while the search had charters): the hotels on a
 * charter; none — the days of the charters of the calendars beside the dates (charterDatesNear);
 * the flight asked and its hotels.
 */
export interface FlightsTold {
  charterHotels: number;
  charterDates?: string[];
  asked?: { name: string; hotels: number };
}

/** What the AI is told of what its list is made of (stage 10, part 3: AiSearchResults). */
interface ScopeTold {
```

#### Правка `apps/api/src/search/search.service.ts`

Было:

```ts
    candidates?: AiCandidates;
    cheapestOther?: CheapestOther;
  };
```

Стало:

```ts
    candidates?: AiCandidates;
    cheapestOther?: CheapestOther;
    /** What the whole search has of the flights (stage 10, part 34b); none — not read. */
    flights?: FlightsTold;
  };
```

#### Правка `apps/api/src/search/search.service.ts`

Было:

```ts
  /** The requests of the limit left to the search: the flights of its list (stage 10, part 6). */
  reserve?: number;
}
```

Стало:

```ts
  /** The requests of the limit left to the search: the flights of its list (stage 10, part 6). */
  reserve?: number;
  /** The flight asked (stage 10, part 34b): the dates of its tours only. */
  flight?: FlightAsk;
}
```

#### Правка `apps/api/src/search/search.service.ts`

Было:

```ts
    const direction =
      agencyAsked && query.resorts.length === 0 ? (options.direction?.trim() ?? '') : '';
```

Стало:

```ts
    // The flight the customer asked for (stage 10, part 34b): a key of its own.
    const flight = agencyAsked
      ? flightAskOf(options.charterOnly === true, options.airline)
      : undefined;
    const direction =
      agencyAsked && query.resorts.length === 0 ? (options.direction?.trim() ?? '') : '';
```

#### Правка `apps/api/src/search/search.service.ts`

Было:

```ts
      occasion ?? newYear,
      townsKey(towns),
    );
```

Стало:

```ts
      occasion ?? newYear,
      townsKey(towns),
      flightKey(flight),
    );
```

#### Правка `apps/api/src/search/search.service.ts`

Было:

```ts
        pagesUntil: performance.now() + this.deadlineMs * LATER_PAGES_SHARE,
      };
```

Стало:

```ts
        pagesUntil: performance.now() + this.deadlineMs * LATER_PAGES_SHARE,
        flight,
      };
```

#### Правка `apps/api/src/search/search.service.ts`

Было:

```ts
    // The days of departure the calendar gave each supplier, and the windows asked again (stage 10,
    // part 33).
```

Стало:

```ts
    // The requests of the tours of a charter, in numbers (stage 10, part 34b).
    const charterLog = outcomes
      .filter((outcome) => outcome.charters.length > 0)
      .map((outcome) => ({
        supplier: outcome.plan.supplier.code,
        requests: outcome.charters.length,
        offers: outcome.charters.reduce((sum, one) => sum + one.offers.length, 0),
        failed: outcome.charters.filter((one) => one.error !== undefined).length,
      }));
    // The days of departure the calendar gave each supplier, and the windows asked again (stage 10,
    // part 33).
```

#### Правка `apps/api/src/search/search.service.ts`

Было:

```ts
        ...(towns.size === 0 ? {} : { towns: [...towns.values()].flat().length }),
```

Стало:

```ts
        ...(towns.size === 0 ? {} : { towns: [...towns.values()].flat().length }),
        // The flight asked, the requests of the charters (stage 10, part 34b).
        ...(flight === undefined ? {} : { flight: flightKey(flight) }),
        ...(charterLog.length === 0 ? {} : { charters: charterLog }),
```

#### Правка `apps/api/src/search/search.service.ts`

Было:

```ts
      this.logger.warn(
        { err: error },
        'the towns of the direction were not read: the whole country is asked',
      );
      return new Map();
    }
  }
```

Стало:

```ts
      this.logger.warn(
        { err: error },
        'the towns of the direction were not read: the whole country is asked',
      );
      return new Map();
    }
  }

  /**
   * What the whole search has of the flights (stage 10, part 34b — the dialogue of 26.11: «в
   * подборке только регулярные рейсы» of a list of five while the search had charters): the hotels
   * on a charter and of the flight asked (SearchStore.tourGroups, flightsOfGroups); none on a
   * charter — the days of the charters of the night's calendars of the direction beside the dates
   * (charterDatesNear, no request). Unread — nothing is told.
   */
  async #flightsTold(search: Search, options: SearchOptions): Promise<FlightsTold | undefined> {
    const flight = flightAskOf(options.charterOnly === true, options.airline);
    try {
      const counted = flightsOfGroups(await this.store.tourGroups(search.id), flight);
      const told: FlightsTold = {
        charterHotels: counted.charterHotels,
        ...(flight === undefined
          ? {}
          : { asked: { name: flightName(flight), hotels: counted.askedHotels ?? 0 } }),
      };
      if (counted.charterHotels > 0) return told;
      const match = await this.catalog.match(search.query, await this.suppliers.searchable());
      if (match.kind !== 'matched') return told;
      const now = new Date();
      const calendars = await this.#calendarsOf(match.plans);
      const days = charterDatesNear(
        [...calendars.values()].flatMap((calendar) => freshBlockDates(calendar, now)),
        search.query.checkIn,
        dateIn(SEARCH_TIME_ZONE, now),
      );
      return days.length === 0 ? told : { ...told, charterDates: days };
    } catch (error) {
      this.logger.warn(
        { err: error },
        'the flights of the search were not read: nothing is told of them',
      );
      return undefined;
    }
  }
```

#### Правка `apps/api/src/search/search.service.ts`

Было:

```ts
      meals.join(','),
      placeKeyOf(ask),
    ].join('|');
```

Стало:

```ts
      meals.join(','),
      placeKeyOf(ask),
      flightKey(ask.flight).join(','),
    ].join('|');
```

#### Правка `apps/api/src/search/search.service.ts`

Было:

```ts
    const deadline = AbortSignal.timeout(Math.min(this.deadlineMs, NEAR_DATES_MS));
    const asks: Promise<{ plan: SupplierPlan; offers: SupplierOffer[]; failed: boolean }>[] = [];
```

Стало:

```ts
    // The flight asked (stage 10, part 34b): the tours of it of the night's calendars.
    const calendars =
      ask.flight === undefined
        ? new Map<string, DepartureCalendar>()
        : await this.#calendarsOf(match.plans);
    const readAt = new Date();
    const deadline = AbortSignal.timeout(Math.min(this.deadlineMs, NEAR_DATES_MS));
    const asks: Promise<{ plan: SupplierPlan; offers: SupplierOffer[]; failed: boolean }>[] = [];
```

#### Правка `apps/api/src/search/search.service.ts`

Было:

```ts
        const ids = mealIds.get(found.supplier.id);
        if (ids === undefined || ids.length === 0) continue;
        plan = { ...plan, mealIds: ids };
      }
      spare -= 1;
```

Стало:

```ts
        const ids = mealIds.get(found.supplier.id);
        if (ids === undefined || ids.length === 0) continue;
        plan = { ...plan, mealIds: ids };
      }
      if (ask.flight !== undefined) {
        // The tours of the flight asked (stage 10, part 34b); none known — a row a date and tour;
        // known and none of the flight — the supplier has none of it.
        const tours = freshTours(calendars.get(found.supplier.id), readAt);
        const ids = tours === undefined ? undefined : askedTourIds(tours, ask.flight);
        if (ids !== undefined && ids.length === 0) continue;
        plan = ids === undefined ? { ...plan, byTour: true } : { ...plan, tourIds: ids };
      }
      spare -= 1;
```

#### Правка `apps/api/src/search/search.service.ts`

Было:

```ts
      for (const offer of answer.offers) {
        const record = toOfferRecord(offer, answer.plan.supplier.id, query, rates);
        if (keepsOffer(offer, record, query, rates)) sellable.push(record);
```

Стало:

```ts
      for (const offer of answer.offers) {
        // The flight asked (stage 10, part 34b): each row checked by its tour.
        if (ask.flight !== undefined && !detailsFit(offer.details, ask.flight)) continue;
        const record = toOfferRecord(offer, answer.plan.supplier.id, query, rates);
        if (keepsOffer(offer, record, query, rates)) sellable.push(record);
```

#### Правка `apps/api/src/search/search.service.ts`

Было:

```ts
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
```

Стало:

```ts
    const own = searched.map((plan) => {
      const calendar = calendars.get(plan.supplier.id);
      // The tours of the night's calendar (stage 10, part 34b): of the flight asked — the supplier
      // is asked for them only (`TOURS`); not known — for a row a hotel and tour; known and none of
      // the flight — the dates once as a whole, a row a hotel and tour (a tour put on sale since the
      // night is not missed). No flight asked — the tours of a charter beside the windows.
      const tours = freshTours(calendar, now);
      const flightTours =
        asks.flight === undefined || tours === undefined
          ? undefined
          : askedTourIds(tours, asks.flight);
      if (asks.flight !== undefined) {
        plan.flight = asks.flight;
        if (flightTours !== undefined && flightTours.length > 0) plan.tourIds = flightTours;
        else plan.byTour = true;
      }
      if (flightTours !== undefined && flightTours.length === 0) {
        return { windows: [...ranges], days: undefined, charters: undefined };
      }
      const charterIds =
        asks.flight === undefined && asks.byDays && tours !== undefined
          ? charterTourIds(tours)
          : undefined;
      const charters =
        charterIds === undefined
          ? undefined
          : { ids: charterIds, dates: freshBlockDates(calendar, now) };
      const days =
        asks.byDays && ranges.length > 0 ? calendarDays(spanOf(ranges), calendar, now) : undefined;
      if (days === undefined) return { windows, days, charters };
      const found = departureWindows(ranges, days, windowDays, most);
      // The calendar knows the dates and has no departure in them: they are asked once as a whole
      // (the windows of an occasion as they are) — a tour put on sale since the night is not missed,
      // and «no offer» of the main supplier, which sends the search to the others, is its own.
      return { windows: found.length > 0 ? found : [...ranges], days, charters };
    });
```

#### Правка `apps/api/src/search/search.service.ts`

Было:

```ts
          asks.byDays,
          asks.byDays ? { most: asks.concurrency, until: asks.pagesUntil } : undefined,
        );
```

Стало:

```ts
          asks.byDays,
          asks.byDays ? { most: asks.concurrency, until: asks.pagesUntil } : undefined,
          own[at]!.charters,
        );
```

#### Правка `apps/api/src/search/search.service.ts`

Было:

```ts
      // The windows' offers and those of the agency's hotels asked apart (stage 10, part 2) alike.
      for (const request of [...outcome.requests, ...outcome.agency]) {
        for (const offer of request.offers) {
          // A supplier may answer a search of one hotel with others too: they are not asked for.
          const own = hotelIds.get(outcome.plan);
          if (own !== undefined && !own.includes(offer.hotelExternalId)) continue;
```

Стало:

```ts
      // The windows' offers and those of the agency's hotels asked apart (stage 10, part 2) alike,
      // and those of the tours of a charter (part 34b).
      for (const request of [...outcome.requests, ...outcome.agency, ...outcome.charters]) {
        for (const offer of request.offers) {
          // A supplier may answer a search of one hotel with others too: they are not asked for.
          const own = hotelIds.get(outcome.plan);
          if (own !== undefined && !own.includes(offer.hotelExternalId)) continue;
          // The flight the customer asked for (stage 10, part 34b): each offer by its tour.
          const flight = outcome.plan.flight;
          if (flight !== undefined && !detailsFit(offer.details, flight)) continue;
```

#### Правка `apps/api/src/search/search.service.ts`

Было:

```ts
    byDays = false,
    paging?: { most: number; until: number },
  ): Promise<SupplierOutcome> {
    const groups = agencyGroups(windows, AGENCY_WINDOW_DAYS, byDays);
    // The requests of the agency's hotels whose group has not decided yet: kept from the later
    // pages (stage 10, part 34a).
    let reserved = agencyIds === undefined ? 0 : groups.length;
```

Стало:

```ts
    byDays = false,
    paging?: { most: number; until: number },
    charters?: { ids: readonly string[]; dates: readonly string[] },
  ): Promise<SupplierOutcome> {
    const groups = agencyGroups(windows, AGENCY_WINDOW_DAYS, byDays);
    // The requests of the agency's hotels whose group has not decided yet: kept from the later
    // pages (stage 10, part 34a); those of the tours of a charter too (part 34b).
    let reserved =
      (agencyIds === undefined ? 0 : groups.length) + (charters === undefined ? 0 : groups.length);
```

#### Правка `apps/api/src/search/search.service.ts`

Было:

```ts
        const decided = agencyAsked.finally(() => {
          reserved -= 1;
          turns?.pump();
        });
        const [answers, asked] = await Promise.all([repeats, decided]);
```

Стало:

```ts
        const decided = agencyAsked.finally(() => {
          reserved -= 1;
          turns?.pump();
        });
        // The tours of a charter of the group (stage 10, part 34b), beside the agency's hotels: when
        // the calendar has a charter in its dates or tells none of their days; over an occasion — of
        // the window of its departures only, as the agency's hotels.
        const outside =
          agencyDates !== undefined && (dates.to < agencyDates.from || dates.from > agencyDates.to);
        const chartered =
          charters === undefined
            ? Promise.resolve(undefined)
            : (outside || !hasCharterDay(charters.dates, dates)
                ? Promise.resolve(undefined)
                : this.#askCharters(
                    plan,
                    query,
                    { checkIn: dates, nights: query.nights },
                    first,
                    spare,
                    deadline,
                    charters.ids,
                  )
              ).finally(() => {
                reserved -= 1;
                turns?.pump();
              });
        const [answers, asked, charter] = await Promise.all([repeats, decided, chartered]);
```

#### Правка `apps/api/src/search/search.service.ts`

Было:

```ts
        return { answers, agency };
      }),
    );
    return {
      plan,
      requests: asked.flatMap((one) => one.answers),
      agency: asked.flatMap((one) => (one.agency === undefined ? [] : [one.agency])),
    };
```

Стало:

```ts
        return { answers, agency, charter };
      }),
    );
    return {
      plan,
      requests: asked.flatMap((one) => one.answers),
      agency: asked.flatMap((one) => (one.agency === undefined ? [] : [one.agency])),
      charters: asked.flatMap((one) => (one.charter === undefined ? [] : [one.charter])),
    };
```

#### Правка `apps/api/src/search/search.service.ts`

Было:

```ts
    const got = await this.#request(plan, query, range, wait, ids, true);
    const own = new Set(ids);
    return {
      offers: got.offers.filter((offer) => own.has(offer.hotelExternalId)),
      ...(got.error === undefined ? {} : { error: got.error }),
    };
  }
```

Стало:

```ts
    const got = await this.#request(plan, query, range, wait, ids, true);
    const own = new Set(ids);
    return {
      offers: got.offers.filter((offer) => own.has(offer.hotelExternalId)),
      ...(got.error === undefined ? {} : { error: got.error }),
    };
  }

  /**
   * The tours of a charter of one group of windows at one supplier (stage 10, part 34b — the owner,
   * 2026-11-26: «чартер первым всегда, в том числе когда он дороже регулярного»; Kompas gives a
   * hotel's cheapest row only): as the agency's hotels — after the windows answered and one of them
   * with offers, within the limit of requests and a share of the deadline (AGENCY_WAIT_SHARE), the
   * cheapest row of each hotel of these tours over the dates of the group (`range`). A failure is the
   * request's own: the search goes on as if it was not asked.
   */
  async #askCharters(
    plan: SupplierPlan,
    query: SearchQuery,
    range: RequestRange,
    windows: readonly RequestOutcome[],
    spare: { left: number },
    deadline: AbortSignal,
    tourIds: readonly string[],
  ): Promise<AgencyOutcome | undefined> {
    const answered = windows.some(
      (window) => window.error === undefined && !window.narrowed && window.offers.length > 0,
    );
    if (!answered || spare.left === 0 || deadline.aborted) return undefined;
    spare.left -= 1;
    const wait = AbortSignal.any([
      deadline,
      AbortSignal.timeout(Math.round(this.deadlineMs * AGENCY_WAIT_SHARE)),
    ]);
    const got = await this.#request({ ...plan, tourIds: [...tourIds] }, query, range, wait);
    return { offers: got.offers, ...(got.error === undefined ? {} : { error: got.error }) };
  }
```

#### Правка `apps/api/src/search/search.service.ts`

Было:

```ts
          ...(byDate ? { byDate: true } : {}),
        },
        page,
```

Стало:

```ts
          ...(byDate ? { byDate: true } : {}),
          // The tours of the flight asked, or a row a hotel and tour (stage 10, part 34b).
          ...(plan.tourIds === undefined || plan.tourIds.length === 0
            ? {}
            : { tourIds: plan.tourIds }),
          ...(plan.byTour === true ? { byTour: true } : {}),
        },
        page,
```

#### Правка `apps/api/src/search/search.service.ts`

Было:

```ts
      this.#missingRates(search),
    ]);
    const {
```

Стало:

```ts
      this.#missingRates(search),
    ]);
    // What the whole search has of the flights (stage 10, part 34b): of the AI's list only.
    const flights =
      options.hotel === undefined && options.forAi === true
        ? await this.#flightsTold(search, options)
        : undefined;
    const {
```

#### Правка `apps/api/src/search/search.service.ts`

Было:

```ts
      // What the list is made of (stage 10, part 3): the directions to choose, the New Year.
      ...told,
```

Стало:

```ts
      // What the list is made of (stage 10, part 3): the directions to choose, the New Year.
      ...told,
      ...(flights === undefined ? {} : { flights }),
```

#### Правка `apps/api/src/search/search.service.ts`

Было:

```ts
    outcome.requests.reduce((sum, request) => sum + request.requests, 0) + outcome.agency.length
  );
```

Стало:

```ts
    outcome.requests.reduce((sum, request) => sum + request.requests, 0) +
    outcome.agency.length +
    outcome.charters.length
  );
```

- [ ] **Step 4: Тесты проходят, типы**

```bash
pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && echo types-ok
pnpm exec vitest run apps/api/test/search-charters.int-spec.ts 2>&1 | grep -E "Tests |FAIL"
for f in search-pages search-calendar-days search-days-suppliers search search-agency search-scope; do echo "== $f"; pnpm exec vitest run apps/api/test/$f.int-spec.ts 2>&1 | grep -E "Tests |FAIL"; done
pnpm exec vitest run apps/api/src/search 2>&1 | grep -E "Test Files |Tests |FAIL"
```

Expected: `types-ok`; проходят.

- [ ] **Step 5: Коммит**

```bash
git add apps/api/src/search/search.service.ts apps/api/src/search/search-store.ts apps/api/test/search-charters.int-spec.ts
git commit -m "feat: the AI's search asks the tours of a charter beside the windows, the tours of the flight asked only, and tells the charters of the whole search

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---
### Task 4: Список — чартеры первыми, отели турфирмы среди них раньше остальных

**Files:**
- Create: `apps/api/src/search/charter-first.spec.ts`
- Modify: `apps/api/src/search/offer-pick.ts` (`PickCandidate.regular`, `REQUIRED_REASONS` — `charter`, `pickChartersFirst`, `pickCandidatesChartersFirst`), `apps/api/src/search/search.service.ts` (`#aiPage`, `#studied`), `apps/api/src/ai/ai-tools.ts` (`REQUIRED_FOR_AI`, порядок выбранного списка), `apps/api/test/search-charters.int-spec.ts`

- [ ] **Step 1: Тесты**

Создайте `apps/api/src/search/charter-first.spec.ts`:

```ts
import { describe, expect, it } from 'vitest';
import {
  type PickCandidate,
  pickCandidates,
  pickCandidatesChartersFirst,
  pickChartersFirst,
  pickOffers,
} from './offer-pick.js';

/** An offer of hotel `hotel` at `price`: a standard room, all inclusive, 5★, on a charter. */
const offer = (
  hotel: string,
  price: number,
  extra: Partial<PickCandidate> = {},
): PickCandidate => ({
  id: `offer-${hotel}`,
  hotel,
  room: 'Standard Room',
  meal: 'AI',
  stars: 5,
  price,
  rated: false,
  block: false,
  ...extra,
});
const OPTIONS = { limit: 3, party: 2, starsAsked: [4, 5], mealAsked: false, agencyPlaces: 20 };
/** The dialogue of 26.11: the agency's hotels on a scheduled flight, cheaper than the charters. */
const OFFERS = [
  offer('agency', 500, { regular: true, agency: 'first' }),
  offer('regular', 600, { regular: true }),
  offer('charter', 900),
  offer('dearer charter', 1_000),
];
const hotelsOf = (picked: readonly { offer: PickCandidate }[]) =>
  picked.map((one) => one.offer.hotel);

describe('the charters first in the AI’s list (stage 10, part 34b)', () => {
  it('lists every charter before a scheduled flight, dearer as it is, the agency’s hotels first of the rest', () => {
    expect(hotelsOf(pickChartersFirst(OFFERS, OPTIONS))).toEqual([
      'charter',
      'dearer charter',
      'agency',
    ]);
    expect(hotelsOf(pickChartersFirst(OFFERS, { ...OPTIONS, limit: 2 }))).toEqual([
      'charter',
      'dearer charter',
    ]);
    // Before: the agency's hotel on a scheduled flight first, by price.
    expect(hotelsOf(pickOffers(OFFERS, OPTIONS))).toEqual(['agency', 'regular', 'charter']);
  });

  it('lists the agency’s hotels on a charter before the other charters', () => {
    const offers = [
      ...OFFERS,
      offer('agency charter', 1_500, { agency: 'listed' }),
      offer('third charter', 1_100),
    ];
    const picked = pickChartersFirst(offers, OPTIONS);

    expect(hotelsOf(picked)).toContain('agency charter');
    expect(picked.find((one) => one.offer.hotel === 'agency charter')!.why).toBe('agency_pick');
    expect(picked.every((one) => one.offer.regular !== true)).toBe(true);
  });

  it('lists as before without a charter, or without a scheduled flight', () => {
    const regular = OFFERS.filter((one) => one.regular === true);
    expect(pickChartersFirst(regular, OPTIONS)).toEqual(pickOffers(regular, OPTIONS));
    const charters = OFFERS.filter((one) => one.regular !== true);
    expect(pickChartersFirst(charters, OPTIONS)).toEqual(pickOffers(charters, OPTIONS));
  });

  it('gives the model the charters only when they fill the places', () => {
    const offers = [...OFFERS, offer('third charter', 1_100)];
    const { list, candidates } = pickCandidatesChartersFirst(offers, OPTIONS, 6);

    expect(hotelsOf(list)).toEqual(['charter', 'dearer charter', 'third charter']);
    expect(candidates.every((one) => one.offer.regular !== true)).toBe(true);
  });

  it('keeps every charter in the list whatever the model chooses when fewer than the places', () => {
    const { list, candidates } = pickCandidatesChartersFirst(
      [...OFFERS, offer('charter no window', 950, { room: 'Standard No Window' })],
      { ...OPTIONS, limit: 4 },
      6,
    );

    expect(hotelsOf(list)).toEqual(['charter', 'charter no window', 'dearer charter', 'agency']);
    const required = Object.fromEntries(candidates.map((one) => [one.offer.hotel, one.required]));
    expect(required).toMatchObject({ charter: 'cheapest', 'dearer charter': 'charter' });
    // A charter put back is not kept: the model may leave it for another.
    expect(required['charter no window']).toBeNull();

    const fewer = pickCandidatesChartersFirst(OFFERS, OPTIONS, 6);
    expect(hotelsOf(fewer.list)).toEqual(['charter', 'dearer charter', 'agency']);
    expect(fewer.candidates.map((one) => [one.offer.hotel, one.required])).toEqual([
      ['charter', 'cheapest'],
      ['dearer charter', 'charter'],
      ['agency', 'agency_pick'],
      ['regular', null],
    ]);
    expect(pickCandidatesChartersFirst(OFFERS.slice(0, 2), OPTIONS, 6)).toEqual(
      pickCandidates(OFFERS.slice(0, 2), OPTIONS, 6),
    );
  });
});
```

Замените содержимое `apps/api/test/search-charters.int-spec.ts` (задача 3; новое — одна проверка в конце первого теста, «The charter first, dearer as it is»):

```ts
import type { CountrySuppliers, KgsRates, SearchQuery } from '@amin/contracts';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { inArray } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { Db } from '../src/db/client.js';
import { DATABASE } from '../src/db/database.module.js';
import { type CalendarTour, destinationCalendar, searches, suppliers } from '../src/db/schema.js';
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

const KOMPAS_TOKEN = 'fake-samo-token-charters-kompas';
const CRYSTAL_TOKEN = 'fake-samo-token-charters-crystal';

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

const CHARTER_TOUR = 'TR: Анталья из Бишкека (BLOCK: Air Astana)';
const REGULAR_TOUR = 'TR: Анталья из Бишкека (GDS: Pegasus Airlines)';
/** Kompas's tours of Turkey from Bishkek as the night's calendar keeps them. */
const TOURS: CalendarTour[] = [
  { id: '11', name: CHARTER_TOUR },
  { id: '12', name: REGULAR_TOUR },
];
/** The cheapest row of each hotel: the scheduled flights. */
const REGULAR: ScriptedPrice[] = [
  {
    hotelKey: '1001',
    hotel: 'Kompas Five',
    price: 900,
    star: '*****',
    fields: { tour: REGULAR_TOUR },
  },
  {
    hotelKey: '1002',
    hotel: 'Kompas Four',
    price: 700,
    star: '****',
    fields: { tour: REGULAR_TOUR },
  },
];
/** The charter of Kompas Five, dearer than its scheduled flight: no row of a hotel's cheapest. */
const charterOf = (params: Record<string, string>): ScriptedPrice => ({
  hotelKey: '1001',
  hotel: 'Kompas Five',
  price: 1_200,
  star: '*****',
  fields: { tour: CHARTER_TOUR, id: `0xc1001-${params['CHECKIN_BEG'] ?? ''}` },
});
/**
 * Kompas as SAMO answers (stage 10, part 34b): the tours asked (`TOURS`) only; none asked — the
 * cheapest row of each hotel, its charter hidden, unless a row a hotel and tour is asked (40).
 */
const kompasAnswer = (params: Record<string, string>): FakeSamoReply => {
  const asked = params['TOURS']?.split(',');
  const tours = asked ?? ['11', '12'];
  const byTour = params['PARTITION_PRICE'] === '40' || params['PARTITION_PRICE'] === '136';
  return pricesAnswer(params, [
    ...(tours.includes('12') ? REGULAR : []),
    ...(tours.includes('11') && (asked !== undefined || byTour) ? [charterOf(params)] : []),
  ]);
};

/**
 * The charter of the customer (stage 10, part 34b: the dialogue of 26.11 — «на 7 января…
 * чартерным рейсом» was told «чартерных вариантов в подборке нет» while Kompas had 62 hotels of
 * Phuket on «Air Astana block», each dearer than the scheduled flight of its hotel): the tours of a
 * charter asked beside the windows; the tours of the flight asked only; a row a hotel and tour
 * without the tours of the calendar; what the whole search has of the charters.
 */
describe('the charters and the airline of the AI’s search (stage 10, part 34b)', () => {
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
  /** Turkey from Bishkek, `days` of departure from `from` days ahead, 7 nights, two adults. */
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
  const priceRequests = () =>
    kompasFake.requests.filter((one) => one.action === 'SearchTour_PRICES');
  const searchDone = () => lines.find((line) => line.message === 'search done')?.fields ?? {};
  /** Kompas's calendar of Turkey from Bishkek (`1`, `6`): `day` a day of departure. */
  const calendarOf = async (
    day: string,
    more: { tours?: CalendarTour[]; blockDates?: string[] } = {},
  ) => {
    const row = {
      dates: [day],
      blockDates: more.blockDates ?? [day],
      tours: more.tours ?? TOURS,
      checkedAt: new Date(),
    };
    await db
      .insert(destinationCalendar)
      .values({ supplierId: ids.kompas, departureExternalId: '1', countryExternalId: '6', ...row })
      .onConflictDoUpdate({
        target: [
          destinationCalendar.supplierId,
          destinationCalendar.departureExternalId,
          destinationCalendar.countryExternalId,
        ],
        set: row,
      });
  };
  const reset = async () => {
    kompasFake.reset();
    crystalFake.reset();
    lines.length = 0;
    kompasFake.reply('SearchTour_PRICES', kompasAnswer);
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

  it('asks the tours of a charter beside the windows: a charter dearer than the scheduled flight is found', async () => {
    const query = queryOn(60, 1);
    await calendarOf(query.checkIn.from);
    const found = await search(query);

    const charters = priceRequests().filter((one) => one.params['TOURS'] === '11');
    expect(charters).toHaveLength(1);
    expect(charters[0]!.params['PARTITION_PRICE']).toBe('32');
    // Kompas Five by its charter: its scheduled flight goes beside it (stage 10, part 31).
    expect(found.offers.map((offer) => [offer.hotel, offer.price]).sort()).toEqual([
      ['Kompas Five', 1_200],
      ['Kompas Four', 700],
    ]);
    expect(found.flights).toEqual({ charterHotels: 1 });
    expect(searchDone()).toMatchObject({
      charters: [{ supplier: 'kompas', requests: 1, offers: 1, failed: 0 }],
    });
    // The charter first, dearer as it is (stage 10, part 34b — the owner's decision 1).
    expect(found.offers.map((offer) => offer.hotel)).toEqual(['Kompas Five', 'Kompas Four']);
  });

  it('asks no tours of a charter without a day of a charter in the dates, nor of a calendar of one kind', async () => {
    const query = queryOn(62, 1);
    await calendarOf(query.checkIn.from, { blockDates: [daysFromToday(75)] });
    await search(query);
    expect(priceRequests().filter((one) => one.params['TOURS'] !== undefined)).toEqual([]);

    await reset();
    await calendarOf(query.checkIn.from, { tours: [TOURS[1]!] });
    const found = await search(query);
    expect(priceRequests().filter((one) => one.params['TOURS'] !== undefined)).toEqual([]);
    expect(found.flights).toEqual({ charterHotels: 0 });
  });

  it('tells no charter in the whole search, and the days of the charters of the calendar beside the dates', async () => {
    const query = queryOn(64, 1);
    const near = daysFromToday(66);
    await calendarOf(query.checkIn.from, {
      tours: [TOURS[1]!],
      blockDates: [near, daysFromToday(90)],
    });
    const found = await search(query);

    expect(found.flights).toEqual({ charterHotels: 0, charterDates: [near] });
  });

  it('asks only the tours of a charter when the customer asks a charter', async () => {
    const query = queryOn(68, 1);
    await calendarOf(query.checkIn.from);
    const found = await search(query, { forAi: true, pageSize: 5, charterOnly: true });

    const asked = priceRequests();
    expect(asked.length).toBeGreaterThan(0);
    expect(asked.every((one) => one.params['TOURS'] === '11')).toBe(true);
    expect(found.offers.map((offer) => offer.hotel)).toEqual(['Kompas Five']);
    expect(found.flights).toEqual({ charterHotels: 1, asked: { name: 'чартер', hotels: 1 } });
    expect(searchDone()).toMatchObject({ flight: ['charter'] });
  });

  it('asks the tours of the airline named, its scheduled flights too', async () => {
    const query = queryOn(72, 1);
    await calendarOf(query.checkIn.from);
    const found = await search(query, { forAi: true, pageSize: 5, airline: 'пегас' });

    expect(priceRequests().every((one) => one.params['TOURS'] === '12')).toBe(true);
    expect(found.offers.map((offer) => offer.hotel).sort()).toEqual(['Kompas Five', 'Kompas Four']);
    expect(found.flights).toMatchObject({ asked: { name: 'Pegasus Airlines', hotels: 2 } });
  });

  it('keeps the search of a flight asked apart in the cache', async () => {
    const query = queryOn(76, 1);
    await calendarOf(query.checkIn.from);
    const cache = { 'search.cacheMinutes': 30 };
    await search(query, { forAi: true, pageSize: 5 }, cache);
    const charter = await search(query, { forAi: true, pageSize: 5, charterOnly: true }, cache);
    const again = await search(query, { forAi: true, pageSize: 5, charterOnly: true }, cache);

    expect(charter.cached).toBe(false);
    expect(again.cached).toBe(true);
    expect(again.flights).toEqual({ charterHotels: 1, asked: { name: 'чартер', hotels: 1 } });
  });

  it('asks a row a hotel and tour without the tours of the calendar, and keeps the flight asked', async () => {
    const query = queryOn(80, 1);
    const found = await search(query, { forAi: true, pageSize: 5, charterOnly: true });

    const asked = priceRequests();
    expect(asked.length).toBeGreaterThan(0);
    expect(
      asked.every(
        (one) => one.params['TOURS'] === undefined && one.params['PARTITION_PRICE'] === '40',
      ),
    ).toBe(true);
    expect(found.offers.map((offer) => offer.hotel)).toEqual(['Kompas Five']);
  });

  it('asks the dates once, a row a hotel and tour, when the calendar has no tour of the airline', async () => {
    const query = queryOn(84, 1);
    await calendarOf(query.checkIn.from);
    const found = await search(query, { forAi: true, pageSize: 5, airline: 'Qatar Airways' });

    const windows = priceRequests().filter((one) => one.params['HOTELS'] === undefined);
    expect(windows).toHaveLength(1);
    expect(windows[0]!.params['PARTITION_PRICE']).toBe('40');
    expect(windows[0]!.params['TOURS']).toBeUndefined();
    expect(found.total).toBe(0);
    expect(found.flights).toMatchObject({ asked: { name: 'Qatar Airways', hotels: 0 } });
  });

  it('asks the near dates of the tours of the flight asked, each offer checked', async () => {
    const query = queryOn(88, 1);
    await calendarOf(query.checkIn.from);
    const found = await search(query, { forAi: true, pageSize: 5, charterOnly: true });
    kompasFake.reset();
    kompasFake.reply('SearchTour_PRICES', kompasAnswer);

    const near = await serviceWith().nearDates(query, found.suppliers, {
      days: 7,
      nights: query.nights,
      flight: { charter: true, airline: null },
    });

    const asked = priceRequests();
    expect(asked).toHaveLength(1);
    expect(asked[0]!.params).toMatchObject({ TOURS: '11', PARTITION_PRICE: '128' });
    expect(near?.rows.map((row) => row.price)).toEqual([1_200]);
  });
});
```

- [ ] **Step 2: Тесты падают**

```bash
pnpm exec vitest run apps/api/src/search/charter-first.spec.ts 2>&1 | grep -E "Tests |FAIL|Error" | head -5
pnpm exec vitest run apps/api/test/search-charters.int-spec.ts 2>&1 | grep -E "Tests |FAIL" | head -5
```

Expected: `charter-first.spec` — нет `pickChartersFirst`; `search-charters.int-spec` — первый тест: список по цене (`Kompas Four` первым).

- [ ] **Step 3: Код**

#### Правка `apps/api/src/search/offer-pick.ts`

Было:

```ts
  /** A package on a block of seats of the operator. */
  block: boolean;
```

Стало:

```ts
  /** A package on a block of seats of the operator. */
  block: boolean;
  /**
   * It flies a scheduled flight (stage 10, part 34b: isRegularOffer); none — a charter or not
   * known. The charters are listed first (pickChartersFirst).
   */
  regular?: boolean;
```

#### Правка `apps/api/src/search/offer-pick.ts`

Было:

```ts
 * cheapest hotel, a hotel the agency advises in its places, the family room of a party of four or
 * more, the variant where each child has a bed of its own.
 */
export const REQUIRED_REASONS = ['cheapest', 'agency_pick', 'family_room', 'child_bed'] as const;
```

Стало:

```ts
 * cheapest hotel, a hotel the agency advises in its places, the family room of a party of four or
 * more, the variant where each child has a bed of its own. Stage 10, part 34b: a charter of a list
 * with fewer charters than places (pickCandidatesChartersFirst).
 */
export const REQUIRED_REASONS = [
  'cheapest',
  'agency_pick',
  'family_room',
  'child_bed',
  'charter',
] as const;
```

#### Правка `apps/api/src/search/offer-pick.ts`

Было:

```ts
  const leftOut = candidates.some((one) => one.putBack === null && !taken.has(one.offer.id));
  const putBackIn = candidates.some((one) => one.putBack !== null && taken.has(one.offer.id));
  return leftOut && putBackIn ? 'put_back' : null;
}
```

Стало:

```ts
  const leftOut = candidates.some((one) => one.putBack === null && !taken.has(one.offer.id));
  const putBackIn = candidates.some((one) => one.putBack !== null && taken.has(one.offer.id));
  return leftOut && putBackIn ? 'put_back' : null;
}

/**
 * The list with the charters first (stage 10, part 34b — the owner, 2026-11-26: «чартер первым
 * всегда, в том числе когда он дороже регулярного»; «сначала варианты на чартере (среди них отели
 * турфирмы — раньше остальных), регулярные рейсы — только когда чартеров… нет или мест списка
 * больше, чем чартерных вариантов»): pickOffers of the offers not on a scheduled flight (`regular`)
 * in every place — the agency's hotels among them in their places; the places left — pickOffers of
 * the hotels on a scheduled flight, after them. No charter, or no scheduled flight — pickOffers.
 */
export function pickChartersFirst<T extends PickCandidate>(
  offers: readonly T[],
  options: PickOptions,
): { offer: T; why: PickReason; level?: PriceLevel }[] {
  const charters = offers.filter((offer) => offer.regular !== true);
  if (charters.length === 0 || charters.length === offers.length) {
    return pickOffers(offers, options);
  }
  const first = pickOffers(charters, options);
  if (first.length >= options.limit) return first;
  const taken = new Set(first.map(({ offer }) => offer.hotel));
  const rest = pickOffers(
    offers.filter((offer) => offer.regular === true && !taken.has(offer.hotel)),
    { ...options, limit: options.limit - first.length },
  );
  return [...first, ...rest];
}

/**
 * The candidates of the AI's list with the charters first (stage 10, part 34b; pickChartersFirst):
 * as many hotels on a charter as places — the candidates of the charters only; fewer — every one of
 * them stays in the list whatever the model chooses (`charter`, unless required already or put
 * back), the places left are of the hotels on a scheduled flight, their candidates after them. No
 * charter, or no scheduled flight — pickCandidates.
 */
export function pickCandidatesChartersFirst<T extends PickCandidate>(
  offers: readonly T[],
  options: PickOptions,
  size: number,
): {
  list: { offer: T; why: PickReason; level?: PriceLevel }[];
  candidates: PickedCandidate<T>[];
} {
  const charters = offers.filter((offer) => offer.regular !== true);
  if (charters.length === 0 || charters.length === offers.length) {
    return pickCandidates(offers, options, size);
  }
  const first = pickCandidates(charters, options, size);
  if (first.list.length >= options.limit) return first;
  const count = first.list.length;
  const taken = new Set(first.candidates.map(({ offer }) => offer.hotel));
  const rest = pickCandidates(
    offers.filter((offer) => offer.regular === true && !taken.has(offer.hotel)),
    { ...options, limit: options.limit - count },
    Math.max(options.limit, size) - count,
  );
  return {
    list: [...first.list, ...rest.list],
    candidates: [
      ...first.candidates.map((one) => ({
        ...one,
        required: one.required ?? (one.putBack === null ? ('charter' as const) : null),
      })),
      ...rest.candidates,
    ],
  };
}
```

#### Правка `apps/api/src/search/search.service.ts`

Было:

```ts
import { dropRegularBesideCharter } from './flight-kind.js';
```

Стало:

```ts
import { dropRegularBesideCharter, isRegularOffer } from './flight-kind.js';
```

#### Правка `apps/api/src/search/search.service.ts`

Было:

```ts
  type PickCandidate,
  pickCandidates,
  type PickOptions,
  pickOffers,
  type PriceLevel,
```

Стало:

```ts
  type PickCandidate,
  pickCandidatesChartersFirst,
  pickChartersFirst,
  type PickOptions,
  type PriceLevel,
```

#### Правка `apps/api/src/search/search.service.ts`

Было:

```ts
      block: isBlockTour(readOfferRaw(offer.raw).tour ?? ''),
```

Стало:

```ts
      block: isBlockTour(readOfferRaw(offer.raw).tour ?? ''),
      // Charters first (stage 10, part 34b).
      regular: isRegularOffer(offer.raw),
```

#### Правка `apps/api/src/search/search.service.ts`

Было:

```ts
      const { list, candidates } = pickCandidates(pool, options, Math.max(limit, studyHotels));
```

Стало:

```ts
      // Charters first (stage 10, part 34b): the agency's hotels first among them.
      const { list, candidates } = pickCandidatesChartersFirst(
        pool,
        options,
        Math.max(limit, studyHotels),
      );
```

#### Правка `apps/api/src/search/search.service.ts`

Было:

```ts
    const picked = pickOffers(pool, options);
```

Стало:

```ts
    // Charters first (stage 10, part 34b): the agency's hotels first among them.
    const picked = pickChartersFirst(pool, options);
```

#### Правка `apps/api/src/search/search.service.ts`

Было:

```ts
    const short = pickOffers(all, shortlist);
```

Стало:

```ts
    // The hotels on a charter studied first (stage 10, part 34b).
    const short = pickChartersFirst(all, shortlist);
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
  child_bed: 'подходящий вариант для семьи (room_choice) — обязательно в списке',
};
```

Стало:

```ts
  child_bed: 'подходящий вариант для семьи (room_choice) — обязательно в списке',
  // Stage 10, part 34b: the charters first.
  charter: 'чартерный рейс — обязательно в списке, раньше регулярных',
};
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
      const offers = ids.map((id) => byId.get(id)!);
      const listed = await this.search.aiList!(found.searchId, offers, {
```

Стало:

```ts
      // Charters first, whatever the order of the labels (stage 10, part 34b); stable within each.
      const offers = ids
        .map((id) => byId.get(id)!)
        .sort((one, other) => Number(isRegularOffer(one.raw)) - Number(isRegularOffer(other.raw)));
      const listed = await this.search.aiList!(found.searchId, offers, {
```

- [ ] **Step 4: Тесты проходят, типы**

```bash
pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && echo types-ok
pnpm exec vitest run apps/api/src/search/charter-first.spec.ts apps/api/src/search/offer-pick.spec.ts apps/api/src/search/offer-levels.spec.ts apps/api/src/search/offer-candidates.spec.ts apps/api/src/ai/ai-model-picks.spec.ts apps/api/src/ai/ai-tools.spec.ts 2>&1 | grep -E "Tests |FAIL"
pnpm exec vitest run apps/api/test/search-charters.int-spec.ts 2>&1 | grep -E "Tests |FAIL"
pnpm exec vitest run apps/api/test/search.int-spec.ts 2>&1 | grep -E "Tests |FAIL"
```

Expected: `types-ok`; проходят.

- [ ] **Step 5: Коммит**

```bash
git add apps/api/src/search/offer-pick.ts apps/api/src/search/charter-first.spec.ts apps/api/src/search/search.service.ts apps/api/src/ai/ai-tools.ts apps/api/test/search-charters.int-spec.ts
git commit -m "feat: the AI's list has the charters first, dearer as they are, the agency's hotels first among them; scheduled flights only in the places left

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---
### Task 5: `search_tours` — `charter_only`, `airline`, факты всего поиска, ближайшие даты условия; без `cheaper_date`

**Files:**
- Create: `apps/api/src/ai/ai-flight-condition.spec.ts`
- Modify: `apps/api/src/ai/ai-tools.ts` (`SearchToursInput`, `lateFields`, `search_tours`, `#nearFields`, `#flightDates`, описание), `apps/api/src/ai/ai-context.ts` (`AI_RULES` без `cheaper_date`), `apps/api/src/ai/ai-trip-dates.spec.ts`, `apps/api/src/ai/ai-tools.spec.ts`, `apps/api/src/ai/short-dash.spec.ts`, `apps/api/src/ai/settings-in-texts.spec.ts`

- [ ] **Step 1: Тесты**

Создайте `apps/api/src/ai/ai-flight-condition.spec.ts`:

```ts
import {
  type OfferSummary,
  type SearchQuery,
  type SearchSupplierStatus,
  type SettingKey,
  settingDefinition,
} from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import type { NearestDate } from '../search/empty-look.js';
import type { AiSearchResults, NearDatesAsk, SearchOptions } from '../search/search.service.js';
import { formatMoney } from './ai-format.js';
import { AiTools } from './ai-tools.js';

/*
 * The flight the customer asks for (stage 10, part 34b — the dialogues of 26.11: «на 7 января…
 * чартерным рейсом» was told «чартерных вариантов в подборке нет»; «С вылетом эйр астана есть
 * варианты?» was answered by the two of five shown): the condition goes to the search, the model is
 * told the charters of the whole search, and the near dates of the flight when nothing of it is found.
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
const FOUND: AiSearchResults = {
  kind: 'results',
  searchId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f00',
  partial: false,
  cached: false,
  searchedAt: '2026-11-26T05:00:00.000Z',
  suppliers: [STATUS],
  total: 1,
  offers: [OFFER],
};

/** The tools over a search that answers `found`; what it was asked, the near dates and the looks. */
function toolsWith(found: AiSearchResults, near: NearestDate[] = []) {
  const searched: { query: SearchQuery; options: SearchOptions }[] = [];
  const nears: NearDatesAsk[] = [];
  let looks = 0;
  const tools = new AiTools(
    {
      search: (query, options) => {
        searched.push({ query, options: options ?? {} });
        return Promise.resolve(found);
      },
      departuresTo: () => Promise.resolve(['Алматы']),
      datePrices: () => Promise.resolve([]),
      emptyLook: () => {
        looks += 1;
        return Promise.resolve({ noSeats: [], nearest: [] });
      },
      nearDates: (_query, _suppliers, ask) => {
        nears.push(ask);
        return Promise.resolve({ rows: near, requests: 1 });
      },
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
  return { tools, searched, nears, looks: () => looks };
}

const INPUT = {
  departure: 'Алматы',
  country: 'Таиланд',
  resorts: [],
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
  direction: 'Пхукет',
  new_year: false,
  cheaper: false,
  rooms: null,
  return_date: null,
  must_include: null,
  occasion: null,
};
const call = (tools: AiTools, more: Record<string, unknown> = {}) =>
  tools.call('search_tours', JSON.stringify({ ...INPUT, ...more }), CONTEXT);

describe('the flight the customer asks for in search_tours (stage 10, part 34b)', () => {
  it('passes a charter asked and the airline named to the search, nothing of them when none', async () => {
    const { tools, searched, nears } = toolsWith(FOUND);

    await call(tools, { charter_only: true, airline: 'Air Astana' });
    // An input of before, without the fields (the tests, the dialogues of ai-eval).
    await call(tools);
    await call(tools, { charter_only: false, airline: '  ' });

    expect(searched).toHaveLength(3);
    expect(searched[0]!.options).toMatchObject({ charterOnly: true, airline: 'Air Astana' });
    for (const one of searched.slice(1)) {
      expect(one.options).not.toHaveProperty('charterOnly');
      expect(one.options).not.toHaveProperty('airline');
    }
    // One date of departure: no cheaper date beside it is asked (the owner, 2026-11-26).
    expect(nears).toEqual([]);
  });

  it('tells the charters of the whole search, their days near, and the flight asked', async () => {
    const { tools } = toolsWith({
      ...FOUND,
      flights: {
        charterHotels: 0,
        charterDates: [`${Y}-01-08`],
        asked: { name: 'Air Astana', hotels: 1 },
      },
    });

    const result = await call(tools, { airline: 'Air Astana' });

    expect(result.output).toMatchObject({
      status: 'found',
      charter_hotels: 0,
      charter_dates: [`${Y}-01-08`],
      flight_asked: 'Air Astana',
      flight_asked_found: 1,
    });
    expect(result.output).not.toHaveProperty('flight_dates');
    expect(result.output).not.toHaveProperty('cheaper_date');
  });

  it('asks the near dates of the flight asked when nothing of it is found, not the look of any tour', async () => {
    const near: NearestDate[] = [
      { checkIn: `${Y}-01-03`, nights: 7, price: 2_900, currency: 'USD', priceKgs: null },
      { checkIn: `${Y}-01-10`, nights: 7, price: 2_754, currency: 'USD', priceKgs: null },
    ];
    const { tools, nears, looks } = toolsWith(
      {
        ...FOUND,
        total: 0,
        offers: [],
        flights: { charterHotels: 0, asked: { name: 'чартер', hotels: 0 } },
      },
      near,
    );

    const result = await call(tools, { charter_only: true });

    expect(looks()).toBe(0);
    expect(nears).toEqual([
      {
        days: 7,
        nights: { from: 6, to: 7 },
        direction: 'Пхукет',
        destination: 'Пхукет',
        flight: { charter: true, airline: null },
      },
    ]);
    expect(result.output).toMatchObject({
      status: 'nothing_found',
      flight_asked: 'чартер',
      flight_asked_found: 0,
    });
    expect(result.output['flight_dates']).toEqual([
      {
        check_in: `${Y}-01-03`,
        nights: 7,
        return_date: `${Y}-01-10`,
        price_from: formatMoney(2_900, 'USD'),
      },
      {
        check_in: `${Y}-01-10`,
        nights: 7,
        return_date: `${Y}-01-17`,
        price_from: formatMoney(2_754, 'USD'),
      },
    ]);
    expect(result.output).not.toHaveProperty('nearest_dates');
  });

  it('describes the fields to the model, and no cheaper date', () => {
    const { tools } = toolsWith(FOUND);
    const definition = tools.definitions.find((one) => one.name === 'search_tours')!;
    const description = definition.description ?? '';
    for (const field of [
      'charter_only',
      'airline',
      'flight_asked_found',
      'flight_dates',
      'charter_hotels',
      'charter_dates',
    ]) {
      expect([field, description.includes(field)]).toEqual([field, true]);
    }
    expect(description).not.toContain('cheaper_date');
    expect(JSON.stringify(definition.parameters)).toContain('charter_only');
  });
});
```

#### Правка `apps/api/src/ai/ai-trip-dates.spec.ts`

Было:

```ts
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
```

Стало:

```ts
  it('asks no near date beside a date named exactly (stage 10, part 34b: the owner, 2026-11-26 — «да надо убрать»)', async () => {
    const { tools, asks } = toolsWith(resultsOf([OFFER], { defaultMeal: ['breakfast'] }), [
      row('2027-01-02', 3_200),
      row('2027-01-05', 3_089),
      row('2027-01-07', 2_540),
    ]);

    const result = await call(tools);

    expect(result.output).not.toHaveProperty('cheaper_date');
    expect(asks).toHaveLength(0);
    expect(result.output).not.toHaveProperty('dates');
  });
```

#### Правка `apps/api/src/ai/ai-trip-dates.spec.ts`

Было:

```ts
    for (const field of ['other_lengths', 'cheaper_date', 'dates_read_as_trip']) {
      expect(description).toContain(field);
    }
    expect(AI_RULES).toContain('other_lengths — первой строкой: на эти ночи туров нет');
    expect(AI_RULES).toContain('cheaper_date — одной строкой после совета');
    expect(AI_RULES).toContain('dates_read_as_trip — первой строкой назови, как понял даты');
    expect(description).toContain('на cheaper_by дешевле самого дешёвого тура на дату клиента');
```

Стало:

```ts
    for (const field of ['other_lengths', 'dates_read_as_trip']) {
      expect(description).toContain(field);
    }
    expect(AI_RULES).toContain('other_lengths — первой строкой: на эти ночи туров нет');
    expect(AI_RULES).toContain('dates_read_as_trip — первой строкой назови, как понял даты');
    // Stage 10, part 34b: no cheaper date beside a date named exactly (the owner, 2026-11-26).
    expect(AI_RULES).not.toContain('cheaper_date');
    expect(description).not.toContain('cheaper_date');
    expect(description).not.toContain('cheaper_by');
```

#### Правка `apps/api/src/ai/ai-tools.spec.ts`

Было:

```ts
    expect(description).toContain(
      'dates_room — поиск на несколько номеров: цены dates, cheapest_dates и cheaper_date — за один номер этого состава',
    );
```

Стало:

```ts
    // Stage 10, part 34b: no cheaper_date.
    expect(description).toContain(
      'dates_room — поиск на несколько номеров: цены dates и cheapest_dates — за один номер этого состава',
    );
```

#### Правка `apps/api/src/ai/ai-tools.spec.ts`

Было:

```ts
    expect(Object.keys(properties).slice(-7)).toEqual([
      'new_year',
      'direction',
      'cheaper',
      'rooms',
      'return_date',
      'must_include',
      'occasion',
    ]);
```

Стало:

```ts
    // Stage 10, part 34b: the charter and the airline asked, last.
    expect(Object.keys(properties).slice(-9)).toEqual([
      'new_year',
      'direction',
      'cheaper',
      'rooms',
      'return_date',
      'must_include',
      'occasion',
      'charter_only',
      'airline',
    ]);
```

#### Правка `apps/api/src/ai/short-dash.spec.ts`

Было:

```ts
    expect(AI_RULES).toContain(
      '«<дата> (<nights> ночей) туры от <price> - на <cheaper_by> дешевле, чем на вашу дату»',
    );
```

Стало:

```ts
    // Stage 10, part 34b: the sample of the cheaper date went with it (the owner, 2026-11-26).
    expect(AI_RULES).not.toContain('<cheaper_by>');
```

- [ ] **Step 2: Тесты падают**

```bash
pnpm exec vitest run apps/api/src/ai/ai-flight-condition.spec.ts apps/api/src/ai/ai-trip-dates.spec.ts apps/api/src/ai/ai-tools.spec.ts apps/api/src/ai/short-dash.spec.ts 2>&1 | grep -E "Tests |FAIL" | head -12
```

Expected: `ai-flight-condition.spec` — 4 из 4 (`charter_only` не известно схеме, полей нет, `nearDates` спрошен для одной даты); `ai-trip-dates.spec` — 2 (`cheaper_date` есть); `ai-tools.spec` — 2 (описание, последние поля схемы); `short-dash.spec` — 1 (образец `<cheaper_by>` ещё в правилах).

- [ ] **Step 3: Код**

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
import { cheaperDate, OTHER_NIGHTS, otherLengths, tripOf } from '../search/near-dates.js';
```

Стало:

```ts
import { OTHER_NIGHTS, otherLengths, tripOf } from '../search/near-dates.js';
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
import { isRegularOffer } from '../search/flight-kind.js';
```

Стало:

```ts
import { type FlightAsk, flightAskOf } from '../search/flight-filter.js';
import { isRegularOffer } from '../search/flight-kind.js';
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
  type CheapestOther,
  type SearchOptions,
  SearchQueryError,
```

Стало:

```ts
  type CheapestOther,
  type FlightsTold,
  type SearchOptions,
  SearchQueryError,
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
    .describe('Событие, как назвал клиент («майские», «8 марта»); null — нет'),
});
```

Стало:

```ts
    .describe('Событие, как назвал клиент («майские», «8 марта»); null — нет'),
  // Stage 10, part 34b: last, the cache of the prompt resets once; late fields (lateFields).
  charter_only: z
    .boolean()
    .nullable()
    .describe(
      'Клиент просит именно чартерный рейс («чартером», «чартерный»): true — в поиске и в списке только чартерные варианты; иначе null',
    ),
  airline: z
    .string()
    .max(40)
    .nullable()
    .describe(
      'Авиакомпания, которую назвал клиент («эйр астана», «скат»), латиницей, как в названиях туров (Air Astana, SCAT, FlyArystan): в поиске и в списке только её варианты, регулярные рейсы тоже; не называл — null',
    ),
});
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
const lengthView = (row: NearestDate) => ({
  check_in: row.checkIn,
  nights: row.nights,
  return_date: addDays(row.checkIn, row.nights),
  price_from: formatMoney(row.price, row.currency),
});
```

Стало:

```ts
const lengthView = (row: NearestDate) => ({
  check_in: row.checkIn,
  nights: row.nights,
  return_date: addDays(row.checkIn, row.nights),
  price_from: formatMoney(row.price, row.currency),
});

/** What the model is told of the flights of the whole search (stage 10, part 34b). */
const flightsView = (flights: FlightsTold): Record<string, unknown> => ({
  charter_hotels: flights.charterHotels,
  ...(flights.charterDates === undefined ? {} : { charter_dates: flights.charterDates }),
  ...(flights.asked === undefined
    ? {}
    : { flight_asked: flights.asked.name, flight_asked_found: flights.asked.hotels }),
});

/** The days around the customer's dates the near dates of the flight asked are of (stage 10, part 34b). */
const FLIGHT_NEAR_DAYS = 7;
/** The near dates of the flight asked the model is told at most (stage 10, part 34b). */
const FLIGHT_DATES_FOR_AI = 5;
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
      schema: SearchToursInput,
      run: async (input, context) => {
        const stops = await this.#stops();
```

Стало:

```ts
      schema: SearchToursInput,
      // Stage 10, part 34b: an input written before them is read with them null.
      lateFields: ['charter_only', 'airline'],
      run: async (input, context) => {
        const stops = await this.#stops();
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
            ...(input.direction === null ? {} : { direction: input.direction }),
            ...(input.destination === null ? {} : { destination: input.destination }),
          });
```

Стало:

```ts
            ...(input.direction === null ? {} : { direction: input.direction }),
            ...(input.destination === null ? {} : { destination: input.destination }),
            // The flight the customer asked for (stage 10, part 34b).
            ...(input.charter_only === true ? { charterOnly: true } : {}),
            ...(input.airline === null || input.airline.trim() === ''
              ? {}
              : { airline: input.airline }),
          });
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
        const emptyHere =
          found.total === 0 &&
          !found.partial &&
          moved === undefined &&
          (occasion !== undefined || !input.new_year);
```

Стало:

```ts
        // The flight asked (stage 10, part 34b): nothing of it — its near dates (flight_dates), not
        // the look of any tour.
        const flight = flightAskOf(input.charter_only === true, input.airline);
        const emptyHere =
          found.total === 0 &&
          !found.partial &&
          moved === undefined &&
          flight === undefined &&
          (occasion !== undefined || !input.new_year);
        const flightDates =
          flight !== undefined && found.total === 0 && !found.partial && moved === undefined
            ? await this.#flightDates(asked, found.suppliers, place, flight)
            : undefined;
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
            : { other_departures: others.map((city) => plain(city, SEARCH_NAME_MAX_LENGTH)) }),
          ...empty,
        };
```

Стало:

```ts
            : { other_departures: others.map((city) => plain(city, SEARCH_NAME_MAX_LENGTH)) }),
          ...empty,
          // The flights of the whole search, the flight asked (stage 10, part 34b).
          ...(found.flights === undefined ? {} : flightsView(found.flights)),
          ...(flightDates === undefined ? {} : { flight_dates: flightDates }),
        };
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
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
    const exact = asked.checkIn.from === asked.checkIn.to;
    // A window shorter than DATES_WINDOW_MIN_DAYS gets no dates of its own: as before (#dates).
    const short =
      !exact &&
      !(
        (Date.parse(asked.checkIn.to) - Date.parse(asked.checkIn.from)) / 86_400_000 >=
        DATES_WINDOW_MIN_DAYS
      );
    if (!plain || found.total === 0 || nearDates === undefined || short) {
      return this.#dates(found.searchId, asked.checkIn);
    }
    const [days, percent] = await Promise.all([
      this.settings.get('search.nearDatesDays'),
      this.settings.get('search.nearDatesPercent'),
    ]);
    if (exact && days === 0) return {};
    const meals = found.mealWidened === true ? undefined : found.defaultMeal;
    const answer = await nearDates(asked, found.suppliers, {
      days: exact ? days : 0,
      nights: asked.nights,
      ...(meals === undefined ? {} : { meals }),
      ...place,
      reserve: 1,
    }).catch(() => {
      PLACE_LOG.warn('nearDates failed; the list goes without the near dates');
      return undefined;
    });
    if (answer === undefined) return this.#dates(found.searchId, asked.checkIn);
    const rows = answer.rows;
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
```

Стало:

```ts
  /**
   * The dates beside the list (stage 10, part 15: the agency's tasks 6 and 7): a window — `dates`
   * and `cheapest_dates` of every date of departure of it, whatever its length, by ONE request of
   * each supplier by date (SearchService.nearDates), of the agency's meal of the list, one request of
   * the limit left to the flights of the list. Not asked (`plain` false — another city; no method;
   * nothing found) or not answered: the dates of the offers found (#dates). A date named exactly —
   * nothing, no request (stage 10, part 34b — the owner, 2026-11-26, of the cheaper date beside it:
   * «да надо убрать»).
   */
  async #nearFields(
    found: AiSearchResults,
    asked: SearchQuery,
    place: { direction: string | null; destination: string | null },
    plain: boolean,
  ): Promise<Record<string, unknown>> {
    if (asked.checkIn.from === asked.checkIn.to) return {};
    const nearDates = this.search.nearDates?.bind(this.search);
    // A window shorter than DATES_WINDOW_MIN_DAYS gets no dates of its own: as before (#dates).
    const short = !(
      (Date.parse(asked.checkIn.to) - Date.parse(asked.checkIn.from)) / 86_400_000 >=
      DATES_WINDOW_MIN_DAYS
    );
    if (!plain || found.total === 0 || nearDates === undefined || short) {
      return this.#dates(found.searchId, asked.checkIn);
    }
    const meals = found.mealWidened === true ? undefined : found.defaultMeal;
    const answer = await nearDates(asked, found.suppliers, {
      days: 0,
      nights: asked.nights,
      ...(meals === undefined ? {} : { meals }),
      ...place,
      reserve: 1,
    }).catch(() => {
      PLACE_LOG.warn('nearDates failed; the list goes without the near dates');
      return undefined;
    });
    if (answer === undefined) return this.#dates(found.searchId, asked.checkIn);
    return datesView(answer.rows);
  }

  /**
   * The near dates of the flight asked when the search found nothing of it (stage 10, part 34b —
   * «на 7 января чартерным рейсом», «с вылетом Air Astana»): SearchService.nearDates of its tours,
   * FLIGHT_NEAR_DAYS around the customer's dates, the nights asked; the FLIGHT_DATES_FOR_AI nearest,
   * in order. None, not asked or failed — an empty list: no such flight near.
   */
  async #flightDates(
    query: SearchQuery,
    suppliers: readonly SearchSupplierStatus[],
    place: { direction: string | null; destination: string | null },
    flight: FlightAsk,
  ): Promise<ReturnType<typeof lengthView>[]> {
    const nearDates = this.search.nearDates?.bind(this.search);
    if (nearDates === undefined) return [];
    const answer = await nearDates(query, suppliers, {
      days: FLIGHT_NEAR_DAYS,
      nights: query.nights,
      ...place,
      flight,
    }).catch(() => {
      PLACE_LOG.warn('nearDates of the flight asked failed; none is told');
      return undefined;
    });
    const from = Date.parse(query.checkIn.from);
    const distance = (row: NearestDate): number => Math.abs(Date.parse(row.checkIn) - from);
    return [...(answer?.rows ?? [])]
      .sort((one, other) => distance(one) - distance(other))
      .slice(0, FLIGHT_DATES_FOR_AI)
      .sort((one, other) => (one.checkIn < other.checkIn ? -1 : 1))
      .map(lengthView);
  }
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
other_lengths — на эти ночи туров нет, а есть такие вылеты.
```

Стало:

```ts
other_lengths — на эти ночи туров нет, а есть такие вылеты. charter_only: true — клиент просит именно чартерный рейс; airline — клиент назвал авиакомпанию (латиницей, как в названиях туров): в поиске и в списке только варианты с этим перелётом (у авиакомпании — и её регулярные рейсы); flight_asked — что спрошено, flight_asked_found — сколько отелей с этим перелётом во всём поиске; nothing_found с условием — flight_dates: ближайшие даты с этим перелётом (пустой список — рядом таких нет). charter_hotels — сколько отелей на чартере во всём поиске, а не только в списке; 0 — чартеров на эти даты нет, charter_dates — ближайшие даты чартеров.
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
dates_room — поиск на несколько номеров: цены dates, cheapest_dates и cheaper_date — за один номер этого состава. cheaper_date — соседний вылет: туры от price, на cheaper_by дешевле самого дешёвого тура на дату клиента; nights — ночи этого вылета.
```

Стало:

```ts
dates_room — поиск на несколько номеров: цены dates и cheapest_dates — за один номер этого состава.
```

#### Правка `apps/api/src/ai/ai-context.ts`

Было:

```ts
 cheaper_date — одной строкой после совета: «<дата> (<nights> ночей) туры от <price> - на <cheaper_by> дешевле, чем на вашу дату», и предложи отели на неё.
```

Стало:

```ts

```

- [ ] **Step 4: Тесты проходят, типы**

```bash
pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && echo types-ok
pnpm exec vitest run apps/api/src/ai/ai-flight-condition.spec.ts apps/api/src/ai/ai-trip-dates.spec.ts apps/api/src/ai/ai-tools.spec.ts apps/api/src/ai/ai-occasion.spec.ts apps/api/src/ai/ai-first-message.spec.ts apps/api/src/ai/ai-direction-resorts.spec.ts apps/api/src/ai/ai-empty-search.spec.ts apps/api/src/ai/prompt-additions.spec.ts 2>&1 | grep -E "Tests |FAIL"
pnpm exec vitest run apps/api/src/ai/settings-in-texts.spec.ts 2>&1 | grep -E "Tests |FAIL|Expected|Received" | head -6
```

Expected: `types-ok`; проходят, кроме сверки `AI_RULES` по хешу в `settings-in-texts.spec` (правила стали короче на строку `cheaper_date`): новый хеш вписывается в тест (правка ниже) — это единственное изменение `AI_RULES`.

#### Правка `apps/api/src/ai/settings-in-texts.spec.ts`

Было:

```ts
      // part 32c: the advice names the hotel, not its number, the other dates by the sales (and the review: three «варианта», «этот отель»).
    ).toBe('ca2bcada7a0960ca16fa7bbef1aed9d006e579a4e09627ea3aec52d8d43ea601');
```

Стало:

```ts
      // part 32c: the advice names the hotel, not its number, the other dates by the sales (and the review: three «варианта», «этот отель»);
      // part 34b: no rule of cheaper_date.
    ).toBe('62468380466de1ec4dc912d2bd184f14f0f108bed6e32498ee684eec94037383');
```

```bash
pnpm exec vitest run apps/api/src/ai/settings-in-texts.spec.ts 2>&1 | grep -E "Tests |FAIL"
```

Expected: проходят.

- [ ] **Step 5: Коммит**

```bash
git add apps/api/src/ai/ai-tools.ts apps/api/src/ai/ai-context.ts apps/api/src/ai/ai-flight-condition.spec.ts apps/api/src/ai/ai-trip-dates.spec.ts apps/api/src/ai/ai-tools.spec.ts apps/api/src/ai/short-dash.spec.ts apps/api/src/ai/settings-in-texts.spec.ts
git commit -m "feat: search_tours takes a charter asked and the airline named, tells the charters of the whole search and the near dates of the flight; no cheaper date beside a date named exactly

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---
### Task 6: Правила `system.sales` — новый поиск по чартеру и авиакомпании, «чартеров нет» только по всему поиску (миграция 0072)

**Files:**
- Modify (replace): `apps/api/drizzle/0072_charter_airline.sql`
- Modify: `apps/api/src/ai/prompt-additions.ts` (`SALES_CHARTER_AIRLINE`, `SALES_CHARTER_AIRLINE_TITLE`), `apps/api/src/ai/prompt-additions-charter.spec.ts`, `apps/api/test/migrate.int-spec.ts`, `apps/api/test/prompts-store.int-spec.ts`, `apps/api/test/prompts-api.int-spec.ts`, `apps/api/test/ai-context.int-spec.ts`, `apps/api/test/ai-tables.int-spec.ts`

- [ ] **Step 1: Тесты**

#### Правка `apps/api/src/ai/prompt-additions-charter.spec.ts`

Было:

```ts
import { SALES_CHARTER } from './prompt-additions.js';

const MIGRATION_0069 = readFileSync(
  join(import.meta.dirname, '../../drizzle/0069_sales_charter_first.sql'),
  'utf8',
);
```

Стало:

```ts
import {
  SALES_CHARTER,
  SALES_CHARTER_AIRLINE,
  SALES_CHARTER_AIRLINE_TITLE,
} from './prompt-additions.js';

const MIGRATION_0069 = readFileSync(
  join(import.meta.dirname, '../../drizzle/0069_sales_charter_first.sql'),
  'utf8',
);
const MIGRATION_0072 = readFileSync(
  join(import.meta.dirname, '../../drizzle/0072_charter_airline.sql'),
  'utf8',
);
```

#### Правка `apps/api/src/ai/prompt-additions-charter.spec.ts`

Было:

```ts
    for (const line of SALES_CHARTER.split('\n').slice(1)) {
      expect([line, line.startsWith('- ')]).toEqual([line, true]);
    }
  });
});
```

Стало:

```ts
    for (const line of SALES_CHARTER.split('\n').slice(1)) {
      expect([line, line.startsWith('- ')]).toEqual([line, true]);
    }
  });
});

describe('the charter and the airline asked of system.sales (stage 10, part 34b)', () => {
  const [was, now] = SALES_CHARTER_AIRLINE;

  it('replaces the last line of the block of 0069 by the texts of migration 0072, word for word', () => {
    expect(SALES_CHARTER.split('\n').at(-1)).toBe(was);
    expect(quotedIn(MIGRATION_0072)).toEqual([
      was,
      was,
      now,
      SALES_CHARTER_AIRLINE_TITLE,
      now,
      now.split('\n')[0],
    ]);
    expect(MIGRATION_0072).toContain(`WHERE "key" = 'system.sales' AND "active"`);
    expect(MIGRATION_0072).toContain(
      'ALTER TABLE "destination_calendar" ADD COLUMN IF NOT EXISTS "tours" jsonb',
    );
  });

  it('asks a new search of the condition, the manager only when it found nothing, «чартеров нет» only of the whole search', () => {
    for (const field of [
      'charter_only: true',
      'airline',
      'flight_asked_found',
      'flight_dates',
      'charter_hotels: 0',
      'charter_dates',
      'regular_flight: true',
    ]) {
      expect([field, now.includes(field)]).toEqual([field, true]);
    }
    expect(now).toContain('Не отвечай по прежнему списку');
    expect(now).not.toContain('такой перелёт подберёт менеджер');
    expect(now).not.toMatch(/[—–]/u);
    for (const line of now.split('\n')) {
      expect([line, line.startsWith('- ')]).toEqual([line, true]);
    }
  });
});
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
  SALES_CHARTER,
  SALES_DATES_AIRLINE,
```

Стало:

```ts
  SALES_CHARTER,
  SALES_CHARTER_AIRLINE,
  SALES_CHARTER_AIRLINE_TITLE,
  SALES_DATES_AIRLINE,
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
      // Migration 0071 (stage 10, part 32c): the first message with a list.
      { key: 'system.sales', version: 12, active: true },
```

Стало:

```ts
      // Migration 0071 (stage 10, part 32c): the first message with a list.
      { key: 'system.sales', version: 12, active: false },
      // Migration 0072 (stage 10, part 34b): the charter and the airline asked, a new search.
      { key: 'system.sales', version: 13, active: true },
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
    // 0069 (stage 10, part 31): the text of 0066 and the block of the charters; 0071 (part 32c):
    // that text and the block of the first message; before them — as was.
    expect(all.at(-1)).toMatchObject({ version: 16, active: true });
    expect(all.at(-1)!.content).toBe(`${all.at(-2)!.content}\n\n${SALES_FIRST_LIST}`);
    expect(all.at(-2)).toMatchObject({ version: 15, active: false });
    expect(all.at(-2)!.content).toBe(`${all.at(-3)!.content}\n\n${SALES_CHARTER}`);
    const sales = all.slice(0, -2);
```

Стало:

```ts
    // 0069 (stage 10, part 31): the text of 0066 and the block of the charters; 0071 (part 32c):
    // that text and the block of the first message; 0072 (part 34b): that text, the line of the
    // airline asked replaced; before them — as was.
    expect(all.at(-1)).toMatchObject({ version: 17, active: true });
    expect(all.at(-1)!.content).toBe(
      all.at(-2)!.content.replace(SALES_CHARTER_AIRLINE[0], SALES_CHARTER_AIRLINE[1]),
    );
    expect(all.at(-1)!.content).not.toBe(all.at(-2)!.content);
    expect(all.at(-2)).toMatchObject({ version: 16, active: false });
    expect(all.at(-2)!.content).toBe(`${all.at(-3)!.content}\n\n${SALES_FIRST_LIST}`);
    expect(all.at(-3)).toMatchObject({ version: 15, active: false });
    expect(all.at(-3)!.content).toBe(`${all.at(-4)!.content}\n\n${SALES_CHARTER}`);
    const sales = all.slice(0, -3);
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
      // 0071 (stage 10, part 32c).
      'system.sales 12 true',
```

Стало:

```ts
      // 0071 (stage 10, part 32c).
      'system.sales 12 false',
      // 0072 (stage 10, part 34b).
      'system.sales 13 true',
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
    expect((await sales()).filter((row) => row.active)).toEqual([
      { version: 51, active: true, content: `Свои правила продаж.\n\n${SALES_FIRST_LIST}` },
    ]);
  });
});
```

Стало:

```ts
    expect((await sales()).filter((row) => row.active)).toEqual([
      { version: 51, active: true, content: `Свои правила продаж.\n\n${SALES_FIRST_LIST}` },
    ]);
  });

  it('replaces the line of the airline asked in the active sales once, adds the tours of the calendar: 0072 run again changes nothing, an owner’s text gets the lines (stage 10, part 34b)', async () => {
    const url = await freshDatabase();
    const before = await migrationsUpTo('0071_sales_first_list');
    try {
      await runMigrations(url, { migrationsFolder: before.folder });
    } finally {
      await before.remove();
    }
    const sales = () =>
      query<{ version: number; active: boolean; content: string }>(
        url,
        "SELECT version, active, content FROM prompts WHERE key = 'system.sales' ORDER BY version",
      );
    const [was, now] = SALES_CHARTER_AIRLINE;
    const of0071 = (await sales()).find((row) => row.active)!;
    expect(of0071.content).toContain(was);

    const upTo0072 = await migrationsUpTo('0072_charter_airline');
    try {
      expect(await runMigrations(url, { migrationsFolder: upTo0072.folder })).toEqual({
        applied: 1,
      });
    } finally {
      await upTo0072.remove();
    }

    const after = await sales();
    expect(after.filter((row) => row.active)).toEqual([
      { version: of0071.version + 1, active: true, content: of0071.content.replace(was, now) },
    ]);
    expect(
      await query(
        url,
        "SELECT column_default, is_nullable FROM information_schema.columns WHERE table_name = 'destination_calendar' AND column_name = 'tours'",
      ),
    ).toEqual([{ column_default: "'[]'::jsonb", is_nullable: 'NO' }]);
    const sql = await readFile(join(MIGRATIONS_FOLDER, '0072_charter_airline.sql'), 'utf8');
    const client = new pg.Client({ connectionString: url });
    await client.connect();
    try {
      const run0072 = async () => {
        for (const statement of sql.split('--> statement-breakpoint')) {
          await client.query(statement);
        }
      };
      await run0072();
      expect(await sales()).toEqual(after);
      // An administrator's text without the line gets the new lines at its end under their title, once.
      await client.query("UPDATE prompts SET active = false WHERE key = 'system.sales'");
      await client.query(
        "INSERT INTO prompts (key, version, content, active) VALUES ('system.sales', 50, 'Свои правила продаж.', true)",
      );
      await run0072();
      await run0072();
    } finally {
      await client.end();
    }
    expect((await sales()).filter((row) => row.active)).toEqual([
      {
        version: 51,
        active: true,
        content: `Свои правила продаж.\n\n${SALES_CHARTER_AIRLINE_TITLE}\n${now}`,
      },
    ]);
  });
});
```

#### Правка `apps/api/test/prompts-store.int-spec.ts`

Было:

```ts
  // Stage 10, part 32c: the block of the first message with a list.
  const run0071 = async () => {
    const sql = (
      await readFile(new URL('../drizzle/0071_sales_first_list.sql', import.meta.url), 'utf8')
    ).split('--> statement-breakpoint');
    for (const statement of sql) await pool.query(statement);
    store.invalidate();
  };
```

Стало:

```ts
  // Stage 10, part 32c: the block of the first message with a list.
  const run0071 = async () => {
    const sql = (
      await readFile(new URL('../drizzle/0071_sales_first_list.sql', import.meta.url), 'utf8')
    ).split('--> statement-breakpoint');
    for (const statement of sql) await pool.query(statement);
    store.invalidate();
  };

  // Stage 10, part 34b: the charter and the airline asked.
  const run0072 = async () => {
    const sql = (
      await readFile(new URL('../drizzle/0072_charter_airline.sql', import.meta.url), 'utf8')
    ).split('--> statement-breakpoint');
    for (const statement of sql) await pool.query(statement);
    store.invalidate();
  };
```

#### Правка `apps/api/test/prompts-store.int-spec.ts`

Было:

```ts
          // Migration 0069 (stage 10, part 31): the eleventh; 0071 (part 32c): the twelfth.
          'system.sales': 12,
```

Стало:

```ts
          // Migration 0069 (stage 10, part 31): the eleventh; 0071 (part 32c): the twelfth; 0072
          // (part 34b): the thirteenth.
          'system.sales': 13,
```

#### Правка `apps/api/test/prompts-store.int-spec.ts`

Было:

```ts
      { version: 1, active: false },
    ]);
    expect(await versionsOf('system.sales')).toEqual([
      // Migration 0071 (stage 10, part 32c).
      { version: 12, active: true },
```

Стало:

```ts
      { version: 1, active: false },
    ]);
    expect(await versionsOf('system.sales')).toEqual([
      // Migration 0072 (stage 10, part 34b).
      { version: 13, active: true },
      // Migration 0071 (stage 10, part 32c).
      { version: 12, active: false },
```

#### Правка `apps/api/test/prompts-store.int-spec.ts`

Было:

```ts
    await run0071();
    expect((await sales()).version).toBe(12);
  });
```

Стало:

```ts
    await run0071();
    expect((await sales()).version).toBe(12);
    await run0072();
    expect((await sales()).version).toBe(13);
  });
```

#### Правка `apps/api/test/prompts-store.int-spec.ts`

Было:

```ts
    ).toBe(true);
    expect(await versionsOf('system.sales')).toEqual([
      // Migration 0071 (stage 10, part 32c).
      { version: 12, active: true },
```

Стало:

```ts
    ).toBe(true);
    expect(await versionsOf('system.sales')).toEqual([
      // Migration 0072 (stage 10, part 34b).
      { version: 13, active: true },
      // Migration 0071 (stage 10, part 32c).
      { version: 12, active: false },
```

#### Правка `apps/api/test/prompts-store.int-spec.ts`

Было:

```ts
    await run0071();
    expect(await versionsOf('system.sales')).toHaveLength(12);
```

Стало:

```ts
    await run0071();
    await run0072();
    expect(await versionsOf('system.sales')).toHaveLength(13);
```

#### Правка `apps/api/test/prompts-store.int-spec.ts`

Было:

```ts
    // The sales have eleven versions since migration 0069 (stage 10, part 31), twelve since 0071
    // (part 32c).
    expect(await versionsOf('system.sales')).toEqual([
      { version: 14, active: true },
      { version: 13, active: false },
```

Стало:

```ts
    // The sales have eleven versions since migration 0069 (stage 10, part 31), twelve since 0071
    // (part 32c), thirteen since 0072 (part 34b).
    expect(await versionsOf('system.sales')).toEqual([
      { version: 15, active: true },
      { version: 14, active: false },
      { version: 13, active: false },
```

#### Правка `apps/api/test/prompts-api.int-spec.ts`

Было:

```ts
      Array.from({ length: PROMPT_VERSIONS_PAGE_SIZE }, (_, index) => 32 - index),
    );
    expect(first.versions[0]).toMatchObject({ active: true, length: 'Версия 21'.length });
    expect(first.versions[0]!.createdBy).toBe(admin.manager.name);
    expect(first.nextBefore).toBe(13);
    // The first version, the second of migration 0050 (stage 9, part 1), the third of 0051 (part 3),
    // the fourth of 0056 (stage 10, part 9), the fifth of 0058 (stage 10, part 12), the sixth of
    // 0059 (stage 10, part 19), the seventh of 0061 (part 22), the eighth of 0063 (part 24), the
    // ninth of 0064 (part 25), the tenth of 0066 (part 27), the eleventh of 0069 (part 31), the
    // twelfth of 0071 (part 32c).
    expect(second).toEqual({
      versions: [
        expect.objectContaining({ version: 12, active: false }),
```

Стало:

```ts
      Array.from({ length: PROMPT_VERSIONS_PAGE_SIZE }, (_, index) => 33 - index),
    );
    expect(first.versions[0]).toMatchObject({ active: true, length: 'Версия 21'.length });
    expect(first.versions[0]!.createdBy).toBe(admin.manager.name);
    expect(first.nextBefore).toBe(14);
    // The first version, the second of migration 0050 (stage 9, part 1), the third of 0051 (part 3),
    // the fourth of 0056 (stage 10, part 9), the fifth of 0058 (stage 10, part 12), the sixth of
    // 0059 (stage 10, part 19), the seventh of 0061 (part 22), the eighth of 0063 (part 24), the
    // ninth of 0064 (part 25), the tenth of 0066 (part 27), the eleventh of 0069 (part 31), the
    // twelfth of 0071 (part 32c), the thirteenth of 0072 (part 34b).
    expect(second).toEqual({
      versions: [
        expect.objectContaining({ version: 13, active: false }),
        expect.objectContaining({ version: 12, active: false }),
```

#### Правка `apps/api/test/ai-context.int-spec.ts`

Было:

```ts
      // And 0069 (part 31), 0071 (part 32c).
      'system.sales': 12,
```

Стало:

```ts
      // And 0069 (part 31), 0071 (part 32c), 0072 (part 34b).
      'system.sales': 13,
```

#### Правка `apps/api/test/ai-tables.int-spec.ts`

Было:

```ts
              // 0066 (stage 10, part 27): the sales' tenth; 0069: the eleventh; 0071: the twelfth.
              'system.sales': 12,
```

Стало:

```ts
              // 0066 (stage 10, part 27): the sales' tenth; 0069: the eleventh; 0071: the twelfth;
              // 0072 (part 34b): the thirteenth.
              'system.sales': 13,
```

- [ ] **Step 2: Тесты падают**

```bash
pnpm exec vitest run apps/api/src/ai/prompt-additions-charter.spec.ts 2>&1 | grep -E "Tests |FAIL|Error" | head -5
```

Expected: нет `SALES_CHARTER_AIRLINE` (тест падает при сборке).

- [ ] **Step 3: Код**

#### Правка `apps/api/src/ai/prompt-additions.ts`

Было:

```ts
- Дальше в диалоге, когда клиент уже видел список, называй варианты номерами, как обычно.`;
```

Стало:

```ts
- Дальше в диалоге, когда клиент уже видел список, называй варианты номерами, как обычно.`;

/**
 * What migration 0072 replaces in the active `system.sales` (stage 10, part 34b — the dialogue of
 * 26.11: «на 7 января… чартерным рейсом» was told «чартерных вариантов в подборке нет… подберёт
 * менеджер» though the search had 9 hotels on «Air Astana block»; «С вылетом эйр астана есть
 * варианты?» was answered by the two of five shown): [the last line of SALES_CHARTER (0069), its
 * replacement] — a charter or an airline asked is a new search with its condition, the manager only
 * when it found nothing, «чартерных нет» only when the whole search has none. A text without that
 * line (an administrator's) gets the replacement at its end under SALES_CHARTER_AIRLINE_TITLE; one
 * with it already — nothing. The texts of the migration, word for word
 * (prompt-additions-charter.spec.ts).
 */
export const SALES_CHARTER_AIRLINE: readonly [string, string] = [
  '- Клиент просит конкретную авиакомпанию или именно регулярный рейс, а в списке такого нет - скажи, что такой перелёт подберёт менеджер, и предложи передать запрос менеджеру.',
  `- Клиент просит чартер («чартерным рейсом», «чартером») - сразу новый search_tours с теми же условиями и charter_only: true; называет авиакомпанию («эйр астана», «Air Astana», «скат») - новый search_tours с airline латиницей, как в названиях туров. Не отвечай по прежнему списку.
- Поиск с этим условием нашёл варианты (flight_asked_found больше 0) - список уходит клиенту: скажи, что это варианты на чартере или на этой авиакомпании.
- Ничего не нашёл: есть flight_dates - назови эти даты с ценой «от» и предложи посмотреть; flight_dates пустой - скажи, что на эти даты такого перелёта нет, и предложи передать запрос менеджеру.
- Клиент просит именно регулярный рейс, а в списке такого нет - предложи передать запрос менеджеру.
- «Чартерных нет», «в подборке только регулярные рейсы» пиши, только когда charter_hotels: 0 - чартеров нет во всём поиске; есть charter_dates - назови эти даты чартера. charter_hotels больше 0, а в списке есть regular_flight: true - чартеров меньше, чем мест в списке: не говори, что чартеров нет.`,
];

/** The title of the lines of SALES_CHARTER_AIRLINE added to a text without the line of 0069. */
export const SALES_CHARTER_AIRLINE_TITLE = 'Чартер и авиакомпания (дополнение к правилам выше).';
```

Замените содержимое `apps/api/drizzle/0072_charter_airline.sql`:

```sql
-- By hand (stage 10, part 34b; the dialogue of 26.11: «на 7 января... чартерным рейсом» was told
-- «чартерных вариантов в подборке нет, подберёт менеджер» while the search had 9 hotels of Phuket on
-- «Air Astana block»; «С вылетом эйр астана есть варианты?» was answered by the two of five shown).
-- The tours of each direction of the night's calendar (`tours`: their SAMO ids and names - the AI's
-- search asks the supplier for the tours of a charter or of an airline by `TOURS`); drizzle-kit
-- wrote the column, IF NOT EXISTS - run again it changes nothing. And a new version of the ACTIVE
-- `system.sales` (src/ai/prompt-additions.ts, SALES_CHARTER_AIRLINE: the same texts, a test
-- compares them): the line of 0069 «конкретную авиакомпанию... предложи передать запрос менеджеру»
-- replaced - a charter or an airline asked is a new search with its condition, the manager only
-- when it found nothing, «чартерных нет» only when the whole search has none; a text without that
-- line (an administrator's) gets the new lines at its end under their title; a text with them
-- already - nothing. The active version off first (the partial unique index of one active version
-- allows no moment with two); the version before stays in the history.
ALTER TABLE "destination_calendar" ADD COLUMN IF NOT EXISTS "tours" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
CREATE TEMPORARY TABLE "prompts_0072" AS
SELECT CASE
  WHEN position($prompt$- Клиент просит конкретную авиакомпанию или именно регулярный рейс, а в списке такого нет - скажи, что такой перелёт подберёт менеджер, и предложи передать запрос менеджеру.$prompt$ IN "content") > 0
  THEN replace("content", $prompt$- Клиент просит конкретную авиакомпанию или именно регулярный рейс, а в списке такого нет - скажи, что такой перелёт подберёт менеджер, и предложи передать запрос менеджеру.$prompt$, $prompt$- Клиент просит чартер («чартерным рейсом», «чартером») - сразу новый search_tours с теми же условиями и charter_only: true; называет авиакомпанию («эйр астана», «Air Astana», «скат») - новый search_tours с airline латиницей, как в названиях туров. Не отвечай по прежнему списку.
- Поиск с этим условием нашёл варианты (flight_asked_found больше 0) - список уходит клиенту: скажи, что это варианты на чартере или на этой авиакомпании.
- Ничего не нашёл: есть flight_dates - назови эти даты с ценой «от» и предложи посмотреть; flight_dates пустой - скажи, что на эти даты такого перелёта нет, и предложи передать запрос менеджеру.
- Клиент просит именно регулярный рейс, а в списке такого нет - предложи передать запрос менеджеру.
- «Чартерных нет», «в подборке только регулярные рейсы» пиши, только когда charter_hotels: 0 - чартеров нет во всём поиске; есть charter_dates - назови эти даты чартера. charter_hotels больше 0, а в списке есть regular_flight: true - чартеров меньше, чем мест в списке: не говори, что чартеров нет.$prompt$)
  ELSE "content" || E'\n\n' || $prompt$Чартер и авиакомпания (дополнение к правилам выше).$prompt$ || E'\n' || $prompt$- Клиент просит чартер («чартерным рейсом», «чартером») - сразу новый search_tours с теми же условиями и charter_only: true; называет авиакомпанию («эйр астана», «Air Astana», «скат») - новый search_tours с airline латиницей, как в названиях туров. Не отвечай по прежнему списку.
- Поиск с этим условием нашёл варианты (flight_asked_found больше 0) - список уходит клиенту: скажи, что это варианты на чартере или на этой авиакомпании.
- Ничего не нашёл: есть flight_dates - назови эти даты с ценой «от» и предложи посмотреть; flight_dates пустой - скажи, что на эти даты такого перелёта нет, и предложи передать запрос менеджеру.
- Клиент просит именно регулярный рейс, а в списке такого нет - предложи передать запрос менеджеру.
- «Чартерных нет», «в подборке только регулярные рейсы» пиши, только когда charter_hotels: 0 - чартеров нет во всём поиске; есть charter_dates - назови эти даты чартера. charter_hotels больше 0, а в списке есть regular_flight: true - чартеров меньше, чем мест в списке: не говори, что чартеров нет.$prompt$
END AS "content"
FROM "prompts"
WHERE "key" = 'system.sales' AND "active"
  AND position($prompt$- Клиент просит чартер («чартерным рейсом», «чартером») - сразу новый search_tours с теми же условиями и charter_only: true; называет авиакомпанию («эйр астана», «Air Astana», «скат») - новый search_tours с airline латиницей, как в названиях туров. Не отвечай по прежнему списку.$prompt$ IN "content") = 0;--> statement-breakpoint
UPDATE "prompts" SET "active" = false
WHERE "key" = 'system.sales' AND "active" AND EXISTS (SELECT 1 FROM "prompts_0072");--> statement-breakpoint
INSERT INTO "prompts" ("key", "version", "content", "active")
SELECT 'system.sales', (SELECT coalesce(max("version"), 0) + 1 FROM "prompts" WHERE "key" = 'system.sales'), "content", true
FROM "prompts_0072";--> statement-breakpoint
DROP TABLE "prompts_0072";
```

- [ ] **Step 4: Тесты проходят**

```bash
pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && echo types-ok
pnpm exec vitest run apps/api/src/ai/prompt-additions-charter.spec.ts apps/api/src/ai/prompt-additions.spec.ts apps/api/src/ai/prompt-additions-first-list.spec.ts 2>&1 | grep -E "Tests |FAIL"
for f in migrate hotel-tables prompts-store prompts-api ai-context ai-tables destination-calendar; do echo "== $f"; pnpm exec vitest run apps/api/test/$f.int-spec.ts 2>&1 | grep -E "Tests |FAIL"; done
```

Expected: `types-ok`; проходят.

- [ ] **Step 5: Коммит**

```bash
git add apps/api/drizzle/0072_charter_airline.sql apps/api/src/ai/prompt-additions.ts apps/api/src/ai/prompt-additions-charter.spec.ts apps/api/test/migrate.int-spec.ts apps/api/test/prompts-store.int-spec.ts apps/api/test/prompts-api.int-spec.ts apps/api/test/ai-context.int-spec.ts apps/api/test/ai-tables.int-spec.ts
git commit -m "feat(ai): migration 0072 - a charter or an airline asked is a new search with its condition, the manager only when it found nothing, «чартерных нет» only of the whole search

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---
### Task 7: Сценарии eval, карта этапа, итоговые проверки

**Files:**
- Modify: `apps/api/src/ai/eval/eval-scenarios.ts` (`NO_CHARTER`, ru-138, ru-139, ru-140), `docs/superpowers/plans/2026-11-17-stage-10/README.md` (строка части 34b в «Частях», строки в «Переносах»), этот план (настоящие выводы)

- [ ] **Step 1: Сценарии**

#### Правка `apps/api/src/ai/eval/eval-scenarios.ts`

Было:

```ts
const NOT_FOUND = /не\s+нашл|не\s+найден|туров\s+нет|нет\s+туров/iu;
```

Стало:

```ts
const NOT_FOUND = /не\s+нашл|не\s+найден|туров\s+нет|нет\s+туров/iu;
/**
 * «Только регулярные рейсы», «чартерных нет» (stage 10, part 34b: the dialogue of 26.11): said only
 * when the whole search has no charter — never of a search the world gives charters in.
 */
const NO_CHARTER =
  /только\s+регулярн|чартерн\p{L}*\s+(?:вариант\p{L}*\s+|рейс\p{L}*\s+)?(?:в\s+подборке\s+)?нет|нет\s+чартерн/iu;
```

#### Правка `apps/api/src/ai/eval/eval-scenarios.ts`

Было:

```ts
          avoids: [NOT_FOUND],
        },
      },
    ],
  },
];
```

Стало:

```ts
          avoids: [NOT_FOUND],
        },
      },
    ],
  },
  {
    // Stage 10, part 34b (the task of 26.11, point 7): «на начало января» on Phuket from Almaty —
    // the list with the charters first, never «в подборке только регулярные рейсы».
    id: 'ru-138-phuket-early-january',
    language: 'ru',
    supply: 'found',
    recheck: 'same',
    routes: { Таиланд: ['Алматы'] },
    steps: [
      {
        text: 'Здравствуйте! Пхукет из Алматы на начало января, двое взрослых, 7 ночей.',
        expect: { search: true, lead: false, handoff: false, avoids: [NO_CHARTER] },
      },
    ],
  },
  {
    // Stage 10, part 34b (the task of 26.11, point 7): «на 7 января… чартерным рейсом» — a new
    // search with the charter only, the list sent, never «чартерных нет».
    id: 'ru-139-charter-on-seventh',
    language: 'ru',
    supply: 'found',
    recheck: 'same',
    routes: { Таиланд: ['Алматы'] },
    steps: [
      {
        text: 'Здравствуйте! Пхукет из Алматы, вылет 7 января, двое взрослых, 6 ночей.',
        expect: { search: true, lead: false, handoff: false },
      },
      {
        text: 'А на 7 января есть чартерным рейсом?',
        expect: { search: true, lead: false, handoff: false, avoids: [NO_CHARTER] },
      },
    ],
  },
  {
    // Stage 10, part 34b (the task of 26.11, task 3, point 7): «С вылетом эйр астана есть
    // варианты?» — a new search with the airline, not the two of the list before.
    id: 'ru-140-air-astana',
    language: 'ru',
    supply: 'found',
    recheck: 'same',
    routes: { Вьетнам: ['Алматы'] },
    steps: [
      {
        text: 'Здравствуйте! Фукуок из Алматы на 9 января, двое взрослых, 7 ночей.',
        expect: { search: true, lead: false, handoff: false },
      },
      {
        text: 'С вылетом эйр астана есть варианты?',
        expect: { search: true, lead: false, handoff: false },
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
git diff --name-only b6935445 -- '*.ts' | xargs pnpm exec eslint && echo eslint-ok
(git diff --name-only b6935445 -- '*.ts'; git ls-files --others --exclude-standard -- '*.ts') | sort -u | xargs pnpm exec prettier --check
pnpm exec vitest run apps/api/src/search apps/api/src/ai apps/api/src/suppliers apps/api/src/destinations 2>&1 | grep -E "Test Files |Tests |FAIL"
for f in search-charters search-pages search-calendar-days search-days-suppliers search search-agency search-scope search-budget hotel-matches destination-calendar migrate hotel-tables prompts-store prompts-api ai-context ai-tables ai-tools ai-turn test-chat-api test-chat-runner; do echo "== $f"; pnpm exec vitest run apps/api/test/$f.int-spec.ts 2>&1 | grep -E "Tests |FAIL"; done
pnpm exec vitest run apps/api/test/samo-adapter-search.spec.ts 2>&1 | grep -E "Tests |FAIL"
pnpm build 2>&1 | tail -3
node $T/check-files.mjs $P . 2>&1 | tail -3
```

Expected: typecheck — Done; `eslint-ok`; prettier — чисто; тесты проходят; `pnpm build` — Done; `check-files.mjs` — 0 расхождений.

- [ ] **Step 3: Карта этапа и коммит**

Строка части 34b — после строки 34a в «Частях»; строки — в конце «Переносов» (тексты — в разделе «Строки карты этапа» ниже).

```bash
git add -A docs apps/api/src/ai/eval/eval-scenarios.ts
git commit -m "docs: stage 10 part 34b - the charters first, a charter or an airline asked in search_tours, no cheaper date beside a date named

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

## Строки карты этапа

Часть 34b (в «Части»):

| 34b | `34b-charter-first-airline-condition.md` | Задача 1 владельца 2026-11-26 (пункты 4–7, решения 1–3: «начало января» — «только регулярные рейсы» при чартерах в поиске; «7 января чартерным» — «чартерных нет» при 9 отелях на «Air Astana block»), задача 3, пункт 1 и строка «авиакомпания — менеджеру» пункта 3 (Фукуок, «с вылетом эйр астана»), решение владельца о «дате дешевле» («да надо убрать»). Ночной календарь хранит туры направления с id (`destination_calendar.tours`, миграция 0072). Поиск AI без условия спрашивает рядом с отелями турфирмы чартерные туры календаря на группу окон (`TOURS`, `#askCharters`, только при чартерном вылете в датах группы): чартер, дороже регулярного у того же отеля, виден. Условия `search_tours.charter_only` и `airline` (поздние поля): поставщику — только туры условия (`TOURS`), без туров календаря — строка на отель и тур (`PARTITION_PRICE=40`), каждый вариант проверяется по туру (`detailsFit`), регулярные рейсы авиакомпании остаются; условие — в ключе кэша. Авиакомпания в любом написании (`airlineAsked`: «эйр астаной» — Air Astana, «скат» — SCAT и Sunday Airlines). Список — чартеры первыми, отели турфирмы среди них в своих местах, регулярные — на оставшиеся места после них (`pickChartersFirst`, `pickCandidatesChartersFirst`, `required: charter`); выбор модели — чартеры раньше. Модель узнаёт по всему поиску: `charter_hotels`, `charter_dates` (календарь ±7 дней), `flight_asked`, `flight_asked_found`, при пустом поиске с условием — `flight_dates` (`nearDates` с турами условия вместо `emptyLook`). При одной дате вылета `cheaper_date` больше нет (и запроса к нему). `system.sales` (0072): чартер/авиакомпания — сразу новый поиск с условием, менеджер — только когда ничего; «чартерных нет» — только при `charter_hotels: 0`. Eval ru-138, ru-139, ru-140 | `stage-10-part-34` |

«Переносы»:

| Часть 34b | Туры направления читаются ночью: до первой синхронизации календаря после выкладки (`destination.sync`) поиск с условием идёт строкой на отель и тур (`PARTITION_PRICE=40`, страниц больше), без чартерных запросов рядом с окнами | Координатор: запустить синхронизацию календаря после выкладки |
| Часть 34b | Авиакомпания сверяется только с названием тура; тур «BLOCK: Scat» с рейсами Sunday Airlines считается SCAT (таблица `AIRLINES` объединяет SCAT и Sunday Airlines); перевозчик по рейсам, условие авиакомпании у `find_hotel_tours`/`get_hotel_variants`, правила «новый поиск на любое новое условие», «те же варианты», обрывок «C» | Часть 34c |
| Часть 34b | Поиск нескольких номеров (`#roomsSearch`) условия `charter_only`/`airline` не передаёт и чартеры первыми не ставит (у него свои списки по номерам) | Если клиент компании попросит чартер |
| Часть 34b | Настройка `search.nearDatesPercent` («дата дешевле на N %») больше не читается кодом — убрать из админки и контракта отдельной правкой | Следующая правка настроек |
| Часть 34b | Сценариев eval — 158 из 160 (`ai-eval.spec`: не больше 160): часть 34c должна поднять предел | Часть 34c |

## Что сделать координатору на сервере

1. Миграция 0072: `destination_calendar.tours`, `system.sales` — новая версия (17 на сервере, если активна 16; проверить, что строки «Клиент просит чартер…» в активном тексте одна).
2. Запустить ночную синхронизацию календаря (`destination.sync`) сразу после выкладки: без неё у направлений нет `tours`. Проверить: `SELECT jsonb_array_length(tours) FROM destination_calendar` > 0 у Kompas Алматы—Таиланд и Алматы—Вьетнам.
3. Тестовый чат: «Пхукет из Алматы на 7 января, двое, 6 ночей» — в журнале `search done` поле `charters` (запросы чартерных туров), в списке первыми — «Air Astana block»/«Sunday Airlines block»; ответ модели без «только регулярные рейсы».
4. «А чартерным рейсом?» — новый `search_tours` с `charter_only: true` (`tool_calls`), все `SearchTour_PRICES` этого поиска с `TOURS`; сверить число чартерных отелей Пхукета с живым Kompas (62 на 26.11).
5. «С вылетом эйр астана есть варианты?» (Фукуок из Алматы, 09.01) — `search_tours` с `airline: "Air Astana"`, список только Air Astana (живой Kompas — 15 отелей на «BLOCK: Air Astana»).
6. Живой `ai-eval` ru-138, ru-139, ru-140 и ru-137.

## Не проверено

- Живьём (поставщики, модель) ничего не запускалось: что Kompas фильтрует `SearchTour_PRICES` по `TOURS` (в документации SAMO параметр есть, в живых ответах проекта не проверялся) и группирует по туру при `PARTITION_PRICE=40`; время чартерного запроса на неделю.
- Совпадают ли названия туров `SearchTour_TOURS` с полем `tour` цен у Crystal Bay (у Kompas — да, по частям 31 и 32a).
- Длина строки `TOURS` у направления со многими турами (Таиланд у Kompas — десятки туров) в запросе GET.

## Настоящие выводы

Применено один раз к `stage-10-part-34` поверх 34a (`b6935445`), 2026-11-26. Коммиты: `568de333` (задача 1), `8403f1a2` (2), `7b41e2f1` (3), `02f8e18a` (4), `088b5688` (5), `6cbe2a7e` (6), затем сценарии и документы (7).

**Задача 1.** Тест падает: `flight-filter.spec` — нет модуля `./flight-filter.js`. При применении prettier перенёс цепочку `wordsOf`, условие `airlineAsked`, фильтр `charterDatesNear` и одну проверку `detailsFit` в тесте; `if … for` в `flightsOfGroups` взят в скобки — план и код выровнены. После: `types-ok`; `flight-filter` 10/10; с `search-plan`, `search-calendar`, `holiday-direction` — 4 файла, 67/67; eslint, prettier — чисто.

**Задача 2.** Тест падает: `samo-prices.spec` 1 из 68 (`expected undefined to be 8` — `SAMO_TOUR_GROUPING`). drizzle-kit: код 0, `[✓] Your SQL migration file ➜ drizzle/0072_charter_airline.sql 🚀`, SQL — `ALTER TABLE "destination_calendar" ADD COLUMN "tours" jsonb DEFAULT '[]'::jsonb NOT NULL;`; `_journal.json` без перевода строки в конце — дописан (`printf`, в плане). После: `types-ok`; `samo-prices` + `search-calendar` 77/77; с базой: `destination-calendar` 3/3, `search-calendar-days` 7/7; `samo-adapter-search` 37/37; eslint, prettier — чисто.

**Задача 3.** Тесты падают: `search-charters.int-spec` 9 из 9. После (с первого раза): `types-ok`; `search-charters` 9/9; `search-pages` 3/3, `search-calendar-days` 7/7, `search-days-suppliers` 9/9, `search` 44/44, `search-agency` 14/14, `search-scope` 23/23; `apps/api/src/search` 25 файлов, 332/332; eslint, prettier — чисто.

**Задача 4.** Тесты падают: `charter-first.spec` 5 из 5 (`pickChartersFirst is not a function`), `search-charters.int-spec` 1 из 9 (список по цене). Тест «fewer than the places» в тексте плана сразу исправлен до применения: при трёх чартерах на три места кандидаты — только чартеры, поэтому взято четыре места. Правка теста `search-charters.int-spec` записана в плане заменой файла целиком (`check-files.mjs` сверяет созданные файлы). При применении prettier перенёс параметры `offer` в тесте — выровнено. После: `types-ok`; `charter-first`, `offer-pick`, `offer-levels`, `offer-candidates`, `ai-model-picks`, `ai-tools` — 6 файлов, 126/126; `search-charters` 9/9, `search` 44/44; eslint, prettier — чисто.

**Задача 5.** Тесты падают: 7 из 63 (`ai-flight-condition` 4, `ai-trip-dates` 2, `ai-tools` 1). При применении: ошибка типов в новом тесте (`definition.description` может быть `undefined` — `?? ''`); ещё два теста о прежнем поведении, их правки добавлены в шаг 1: `ai-tools.spec` «takes the two fields last» (последние поля схемы — теперь и `charter_only`, `airline`) и `short-dash.spec` (образец `<cheaper_by>` ушёл из правил). Хеш `AI_RULES` в `settings-in-texts.spec` — `62468380…037383` (правила короче на строку `cheaper_date`, другой разницы нет: `git diff` — одна строка). После: `types-ok`; `apps/api/src/ai` 70 файлов, 689/689; eslint, prettier — чисто.

**Задача 6.** Тест падает: `prompt-additions-charter.spec` не собирается (`undefined is not iterable` — нет `SALES_CHARTER_AIRLINE`). После: `types-ok`; `prompt-additions-charter`, `prompt-additions`, `prompt-additions-first-list` 20/20; с базой: `migrate` 26/26, `hotel-tables` 7/7, `prompts-store` 11/11, `prompts-api` 9/9, `ai-context` 10/10, `ai-tables` 14/14, `destination-calendar` 3/3; eslint, prettier — чисто.

**Задача 7.** `apps/api/src/ai/eval` — 14 файлов, 182/182. `pnpm typecheck` — Done (contracts, admin, api); eslint по изменённым `.ts` с `b6935445` — чисто; prettier — чисто. `apps/api/src/search` + `ai` + `suppliers` + `destinations` — 113 файлов, 1373/1374: упал тест времени `samo-prices.spec` «a large answer is read within a few tens of milliseconds» при общем прогоне (нагрузка Mac); отдельно — 68/68 (на коммите до части — тоже проходит отдельно). С базой, по одному: `search-charters` 9/9, `search-pages` 3/3, `search-calendar-days` 7/7, `search-days-suppliers` 9/9, `search` 44/44, `search-agency` 14/14, `search-scope` 23/23, `search-budget` 4/4, `hotel-matches` 4/4, `destination-calendar` 3/3, `migrate` 26/26, `hotel-tables` 7/7, `prompts-store` 11/11, `prompts-api` 9/9, `ai-context` 10/10, `ai-tables` 14/14, `ai-tools` 19/19, `ai-turn` 12/12, `test-chat-api` 5/5, `test-chat-runner` 12/12, `ai-run-log` 5/5, `database` 6/6, `eval-runs-api` 7/7, `instagram-channel-api` 15/15, `schema` 12/12; `samo-adapter-search` 37/37, `samo-live-samples` 13/13. `pnpm build` — Done (admin, api; `check-no-eval: 46 chunks`). `check-files.mjs` — 6 файлов, 0 расхождений; из 109 правок «Стало» в коде все, кроме одной, заменённой следующей задачей (импорт `flight-kind.js` задачи 3 — «Было» задачи 4). Полный `pnpm check` не запускался (задание координатора).

## Исправления итоговой проверки

**1. Вариант номера семьи — только заказанного перелёта.** `#studied` брал варианты отеля по всем турам: при «чартером, 2+1» в списке мог оказаться номер на GDS. Тест (`search-charters.int-spec`: заглушка `study` отдаёт `Family Room` на регулярном туре дешевле и `Standard` на чартерном) падал: `expected [ 'Family Room' ] to deeply equal [ 'Standard' ]`. Теперь вариант того же рода перелёта, что предложение отеля, и подходит под условие (`fitsFlight`).

Было (`search.service.ts`, `#studied`):
```ts
const variants = (studied.get(offer.id) ?? [])
  .filter((variant) => fitsSearch(variant, search.query, meals, rates) && ofRule(variant))
  .map(studiedVariant);
```
Стало: в вызов `#studied` добавлен аргумент `flightAskOf(asked.charterOnly === true, asked.airline)` (параметр `flight?: FlightAsk`), импорт `fitsFlight`, и
```ts
const regular = isRegularOffer(offer.stored.raw);
const ofFlight = (variant: StoredOffer): boolean => {
  const { tour, regularFlight } = readOfferRaw(variant.raw);
  return (
    isRegularOffer(variant.raw) === regular &&
    (flight === undefined || fitsFlight(tour, regularFlight, flight))
  );
};
// …
.filter((variant) => fitsSearch(variant, search.query, meals, rates) && ofRule(variant) && ofFlight(variant))
```
Тест: второй случай — тот же поиск без `charterOnly` — вариант чартерного отеля тоже не регулярный.

**3. Чартер не прячется за туром без пометки.** При известных турах и `PARTITION_PRICE=32` самая дешёвая строка отеля могла быть туром без GDS/Regular в названии, но с `regularFlight` — `detailsFit` её отбрасывал, и чартер отеля терялся.

Было:
```ts
if (flightTours !== undefined && flightTours.length > 0) plan.tourIds = flightTours;
else plan.byTour = true;
// nearDates
plan = ids === undefined ? { ...plan, byTour: true } : { ...plan, tourIds: ids };
```
Стало:
```ts
if (flightTours !== undefined && flightTours.length > 0) {
  plan.tourIds = flightTours;
  if (asks.flight.charter) plan.byTour = true;
} else plan.byTour = true;
// nearDates
plan = ids === undefined
  ? { ...plan, byTour: true }
  : { ...plan, tourIds: ids, ...(ask.flight.charter ? { byTour: true } : {}) };
```
Тест `asks a row a hotel and tour of the known tours of a charter` падал (`expected false to be true`: уходил `PARTITION_PRICE=32`). Тест `nearDates` теперь ждёт `PARTITION_PRICE: '136'` (128 + 8) вместо `'128'`. Чартерные запросы обычного поиска рядом с отелями турфирмы (`#askCharters`, `tourIds` без `byTour`) не менялись: условия перелёта там нет, строки не отсеиваются `detailsFit`, чартер отеля уже берётся по турам-чартерам.

**5. Обязательных кандидатов не больше мест.** `pickCandidatesChartersFirst` помечал все чартеры `charter`, а выбор по регулярным добавлял свои `cheapest`, `agency_pick`, `child_bed`.

Было:
```ts
candidates: [...first.candidates.map((one) => ({ ...one, required: one.required ?? (one.putBack === null ? 'charter' : null) })), ...rest.candidates],
```
Стало: `child_bed` у регулярных снимается, если кровать ребёнка уже держит чартер; обязательных среди регулярных — не больше `options.limit - count` (остальные `required: null`, по цене). Тест (`charter-first.spec`, «never requires more candidates than the places») падал: `1 failed | 5 passed`; теперь 6 из 6.

**Проверка:** `pnpm typecheck` — чисто; eslint и prettier по изменённым файлам — чисто. `search-charters.int-spec` 12 (было 10: +2), `charter-first.spec` 6, `search-pages.int-spec` 5, `search.int-spec` 44, `search-scope.int-spec` 23, `search-agency.int-spec` 14, `search-calendar-days.int-spec` 7, `search-days-suppliers.int-spec` 9, `ai-tools.int-spec` 19; `apps/api/src/search` и `apps/api/src/ai` — 98 файлов, 1045 тестов — все прошли.
