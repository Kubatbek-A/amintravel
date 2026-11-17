# Этап 9, часть 5b. Выбор рейса среди рейсов одного дня — Implementation Plan

> **For agentic workers:** порядок работы — только `docs/superpowers/PROCESS.md`. План применяется автором один раз к рабочей ветке; эта ветка и сливается. Повторно план не применять.

**Основа.** `main` `524431b`. Рабочая ветка `stage-9-part-5b`, рабочая копия `.worktrees/s9f`. **Миграции нет.**

**Goal (решение владельца 2026-11-17: «берись за выбор рейса»).** Живая проверка части 5 (справочник SAMO, раздел 10, «Проверено после выкладки») показала: два рейса в маршруте `FreightMonitor_FREIGHTSBYPACKET` — это альтернативные рейсы одного дня, не пересадка (3 тура из 17). Сейчас такое направление — «нет данных». Нужно: рейс туда — тот, чьё время вылета есть в `listTime` строки цены, если в `listTime` ровно одно время и оно совпало ровно с одним рейсом; иначе (несколько времён, ни одно не совпало, и всегда для рейса обратно) рейс не называется, а AI и менеджер получают **варианты** — рейсы, одним из которых полетит клиент.

**Источник:** живые образцы Kompas 2026-11-17 (задача 1, `apps/api/test/fixtures/samo/details/kompas.<случай>.<N>.*`); часть 5 — `05-offer-details.md` (разбор, сервис, `get_offer_details`, окно тура).

**Architecture.**

- Разбор (`samo-offer-contents.ts`): `readFlights(value, departureTimes)` — маршрут из нескольких рейсов между одними аэропортами — рейсы одного дня; рейс туда — тот, чьё время вылета есть в `departureTimes`, если в нём ровно одно время и оно совпало ровно с одним рейсом; иначе (времён несколько или нет, совпало не одно) — `thereOptions` (совпавшие рейсы, если их несколько, иначе все), обратно — `backOptions`. Заглушка GDS в маршруте, рейсы между разными аэропортами (пересадка) — по-прежнему ничего; один и тот же рейс дважды — один рейс. Число маршрутов не два — как было.
- `listTime` уже хранится разобранным: `offers.raw.departureTimes` (этап 9, часть 3, `departureTimesOf`). Сервис `OfferContents` передаёт его адаптеру (`SupplierContentsQuery.departureTimes`), адаптер — разбору; кэш по `id` предложения не меняется (времена у предложения свои).
- Контракт `OfferContentsResponse`: необязательные `thereOptions`, `backOptions` (нет — нет вариантов): старые ответы и тесты без них остаются верными.
- AI: `get_offer_details` — `flight_there_options`, `flight_back_options` в форме названного рейса (без мест, номер без звёздочки); строка `AI_RULES` и описание инструмента: «скажи, что полетят одним из них, назови время и авиакомпании, точный рейс подтвердит менеджер; не выбирай за клиента и не обещай конкретный». `departure_times` — как было (время рейса, иначе `listTime`).
- Админка: в блоке «Состав пакета, рейсы и доп. услуги» варианты — под строкой «один из вариантов ниже — какой именно, подтвердит туроператор при бронировании».
- `supplier-probe --contents`: числа `thereOptions`, `backOptions`; времена берутся из строки цены поиска.
- `ai-eval`: сценарий `ru-68-flight-choice` (сценариев 80 из 80 допустимых).

**Tech Stack:** TypeScript 6, NestJS, zod 4, Vitest 5, React + Mantine. Новых зависимостей и переменных окружения нет.

**Часть готова, когда** задачи закоммичены, `pnpm check` — код 0 (или разобранные известные падения под нагрузкой), `pnpm build` — без ошибок, `check-files.mjs` по плану — 0 проблем.

## Итог применения (автор, 2026-11-17)

**Откуда код.** Текст плана написан сразу с полным кодом; код отдельно не собирался. План применён один раз к `stage-9-part-5b` (скрипты шагов `step-script.mjs`), коммит на задачу; выводы и числа ниже — из этого прогона. Правки Prettier и ESLint, найденные при применении, внесены и в код, и в текст плана (каждый шаг применён ещё к чистой копии без Prettier и сравнён: отличия — только эти правки).

**Тесты.** `vitest list`: до — 3 802 строки, после — 3 814 (+12); после проверки (два теста выбора рейса) — 3 816 (+14). Полный `pnpm check` (один прогон): типы, линтер, формат чисты; 478 файлов, 4 821 тест: 4 820 прошли, 1 упал — известный под нагрузкой `samo-prices.spec.ts › a large answer › is read within a few tens of milliseconds` (1 946 мс); файл отдельно — `Tests  62 passed (62)`. `pnpm build` отдельно (в `pnpm check` до сборки не дошло) — код 0, `check-no-eval` чист.

**Отступления при применении** (внесены в текст плана):

1. Prettier перенёс по одной-две строки в трёх тестах и в `offer-contents.ts`, сузил таблицу README образцов — текст плана в его форме.
2. ESLint: лишнее приведение `result.output as Record<string, unknown>` в тесте `get_offer_details` — убрано.
3. Инструменты плана (`.superpowers/`) не в git — из рабочей копии они вызываются как `../../.superpowers/stage3-wip/plan-tools/…`.
4. `ai-eval` ru-68 настоящей моделью отсюда не запускался — задача 5, на сервере.

## Решения части

| Что                               | Значение                                                                                                                                                                                                                                                                                                                                                       | Почему                                                                                                                          |
| --------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| Какие рейсы маршрута — «на выбор» | Несколько рейсов с одним аэропортом вылета и одним аэропортом прилёта (код, иначе название); аэропорт не сказан или различается — ничего не называется                                                                                                                                                                                                         | В живых образцах альтернативы летят между одними аэропортами; пересадка (ALA→IST, IST→AYT) иначе ушла бы клиенту «вариантами»   |
| Рейс туда                         | Тот, чьё время вылета (`HH:MM`) есть в `offers.raw.departureTimes`, если в нём ровно одно время и оно совпало ровно с одним рейсом (решение координатора: осторожно, лишнее время `listTime` без рейса — не повод называть рейс); совпало несколько — варианты из совпавших; несколько времён при одном совпавшем, ни одного или времён нет — варианты из всех | `listTime` — «возможное время рейсов туда» (справочник, раздел 3): у строк Алматы — Фукуок 1–5 `00:05` при рейсах 00:05 и 23:20 |
| Рейс обратно                      | Один в маршруте — рейс; несколько — варианты                                                                                                                                                                                                                                                                                                                   | В строке цены нет времени обратного рейса                                                                                       |
| Один рейс дважды                  | Один рейс (тот же номер, день и время)                                                                                                                                                                                                                                                                                                                         | Дубль — не выбор                                                                                                                |
| Где выбирается                    | В разборе (`readFlights`), времена передаёт сервис через адаптер                                                                                                                                                                                                                                                                                               | Разбор знает форму ответа; ответ кэшируется по предложению, и времена у предложения свои                                        |
| Форма вариантов                   | `thereOptions`/`backOptions` — необязательные поля (нет — нет вариантов), в контракте и у поставщика                                                                                                                                                                                                                                                           | Ответы и тесты части 5 без вариантов остаются верными; поля `there`/`back` значат то же, что раньше                             |
| Заглушки и места                  | Маршрут с заглушкой GDS — ничего, в том числе вариантов; модели места не даются, звёздочка номера срезается — как у названного рейса (`flightForAi`)                                                                                                                                                                                                           | Правила части 5                                                                                                                 |
| Число вариантов                   | Не ограничено сверх `CONTENTS_ROWS_MAX` (50 строк маршрута)                                                                                                                                                                                                                                                                                                    | В живых ответах — по 2                                                                                                          |

## На что смотреть при проверке

1. Ни одной заглушки GDS в вариантах (задача 2: тест `tells no options of a route with a stand-in, of a connection or of more than two routes`).
2. Варианты модели — без мест и звёздочки (задача 3: `toEqual` всего списка).
3. Один рейс в маршруте и `departure_times` — как было (задача 2: `almaty-phuket`; тесты части 5 не менялись, кроме теста дубля рейса).

---

### Task 1: Живые образцы рейсов одного дня

**Files:**

- Create: `apps/api/test/fixtures/samo/details/kompas.{almaty-phuquoc.1,almaty-phuquoc.6,almaty-sharm.1,almaty-sharm.3,bishkek-phuquoc.1,almaty-phuket.1,almaty-phuket.3}.{price,FreightMonitor_FREIGHTSBYPACKET}.json` (14 файлов как сняты с сервера 2026-11-17)
- Modify: `apps/api/test/fixtures/samo/README.md`

- [ ] **Step 1: Убедиться, что основа — та, на которой написан план**

Run: `git log --oneline -1 | cut -c1-7`

Expected: `524431b`. Настоящий вывод: `524431b`.

- [ ] **Step 2: Скопировать образцы и описать их**

Образцы сняты координатором с сервера (только читающие запросы, токенов нет): 42 файла, по два на строку цены. Строки одного отеля повторяют рейсы друг друга (у `almaty-phuquoc` 1 и 6 ответ рейсов — байт в байт один), поэтому копируется по строке на случай — 14 файлов. Папка `details/` уже в `.prettierignore`.

```bash
SRC=/private/tmp/claude-501/-Users-gulbadam-Desktop-Own-untitled-folder/23bc6741-2ff3-46f9-a539-990521e76666/scratchpad/samo-fixtures-flights
DST=apps/api/test/fixtures/samo/details
for row in almaty-phuquoc.1 almaty-phuquoc.6 almaty-sharm.1 almaty-sharm.3 bishkek-phuquoc.1 almaty-phuket.1 almaty-phuket.3; do
  for what in price FreightMonitor_FREIGHTSBYPACKET; do
    cp "$SRC/kompas.$row.$what.json" "$DST/"
  done
done
ls $DST | grep -cE '^kompas\.[a-z-]+\.[0-9]\.'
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

edit('apps/api/test/fixtures/samo/README.md', [
    ("## Как XML-пример становится JSON\n",
     r'''### Рейсы одного дня на выбор (этап 9, часть 5b)

Сняты с сервера Kompas 2026-11-17 (только читающие запросы, токенов нет), по два файла на строку цены `kompas.<случай>.<N>.<что>.json`: `price.json` — `{price}`, строка `SearchTour_PRICES` целиком (в ней `listTime`), и `FreightMonitor_FREIGHTSBYPACKET.json` — ответ по её `id`. Из 42 снятых файлов взято 14, по строке на случай: остальные строки тех же отелей повторяют их рейсы.

| Строка              | `listTime`     | Рейсы                                                                                                         |
| ------------------- | -------------- | ------------------------------------------------------------------------------------------------------------- |
| `almaty-phuquoc.1`  | `00:05`        | туда `VSV 5316` 00:05 и `VSV 5314` 23:20 (прилёт `08:30+1`) — по времени строки рейс один; обратно `VSV 5317` |
| `almaty-phuquoc.6`  | `00:05, 23:20` | те же рейсы — подходят оба                                                                                    |
| `almaty-sharm.1`    | `10:15, 10:50` | туда `SM882` 10:15 (Air Cairo) и `VSV 5291` 10:50 (Sunday Airlines) — оба; обратно `SM881`                    |
| `almaty-sharm.3`    | `10:15, 10:50` | туда те же; обратно `SM881` 00:40 и `VSV 5292` 15:50 (прилёт `00:50+1`)                                       |
| `bishkek-phuquoc.1` | `04:15`        | туда `KA777`; обратно `VSV 5259` 10:30 и `KA778` 15:00 — времени обратного рейса в строке цены нет            |
| `almaty-phuket.1`   | `02:00`        | по одному рейсу в маршруте: `VSV 5229` / `VSV 5230`                                                           |
| `almaty-phuket.3`   | `00:30`        | тот же отель другим рейсом: `KC563` / `KC564`                                                                 |

Рейс туда называется, только если в `listTime` ровно одно время и оно совпало ровно с одним рейсом маршрута (`almaty-phuquoc.1` — `VSV 5316`). Несколько времён (`almaty-phuquoc.6`, `almaty-sharm.*`) — рейс не называется, отдаются варианты: совпавшие рейсы, а если не совпал ни один — все рейсы маршрута.

## Как XML-пример становится JSON
'''),
])
print('edited')
PY
pnpm exec prettier --write apps/api/test/fixtures/samo/README.md
```

Expected: `14`, `edited`, Prettier выравнивает таблицу. Настоящий вывод: `14`, `edited`, `apps/api/test/fixtures/samo/README.md 102ms` (Prettier сузил третий столбец таблицы — текст выше в его форме).

- [ ] **Step 3: Коммит**

```bash
git add apps/api/test/fixtures/samo/details apps/api/test/fixtures/samo/README.md
git commit -q -m "test(samo): the live flights of a day to choose from of four tours of Kompas

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
git log --oneline -1 | cut -c1-7
```

Настоящий вывод: `bd03183`.

---

### Task 2: Разбор, адаптер, сервис, контракт и проба — рейс по `listTime` и варианты

**Files:**

- Modify: `apps/api/src/suppliers/samo/samo-offer-contents.ts`, `apps/api/src/suppliers/samo/samo-offer-contents.spec.ts`, `apps/api/src/suppliers/travel-supplier.ts`, `apps/api/src/suppliers/samo/samo-adapter.ts`, `apps/api/test/samo-adapter-offer-contents.int-spec.ts`, `apps/api/src/search/offer-contents.ts`, `apps/api/src/search/offer-contents.spec.ts`, `packages/contracts/src/offer-details.ts`, `apps/api/src/suppliers/supplier-probe.ts`, `apps/api/test/supplier-probe.spec.ts`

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

path = 'apps/api/src/suppliers/samo/samo-offer-contents.spec.ts'
edit(path, [
    ("import { PriceSchema, type SamoPriceContext, toSupplierOffer } from './samo-prices.js';\n",
     "import {\n  departureTimesOf,\n  PriceSchema,\n  type SamoPriceContext,\n  toSupplierOffer,\n} from './samo-prices.js';\n"),
    # The same flight twice is one flight now; flights to choose from have tests of their own below.
    (r'''  it('tells no flight of more than two routes, nor of a route of several flights', () => {
    const phuket = answer('kompas.block-almaty-phuket', 'FreightMonitor_FREIGHTSBYPACKET') as {
      routes: { freights: unknown[] }[];
    };
    const [there, back] = phuket.routes as [{ freights: unknown[] }, { freights: unknown[] }];

    // A flight inside a combined tour: which one is the way back is a guess.
    expect(readFlights({ routes: [there, there, back] })).toEqual({ there: null, back: null });
    // A connection, or flights to choose from: one flight of the route is not the whole of it.
    const twoFlights = { ...there, freights: [...there.freights, ...there.freights] };
    expect(readFlights({ routes: [twoFlights, back] })).toMatchObject({ there: null });
    expect(readFlights({ routes: [twoFlights, back] }).back).not.toBeNull();
  });
''',
     r'''  it('tells no flight of more than two routes, and one flight of a route that lists it twice', () => {
    const phuket = answer('kompas.block-almaty-phuket', 'FreightMonitor_FREIGHTSBYPACKET') as {
      routes: { freights: unknown[] }[];
    };
    const [there, back] = phuket.routes as [{ freights: unknown[] }, { freights: unknown[] }];

    // A flight inside a combined tour: which one is the way back is a guess.
    expect(readFlights({ routes: [there, there, back] })).toEqual({ there: null, back: null });
    // The same flight twice is one flight, not a choice (stage 9, part 5b).
    const twice = readFlights({
      routes: [{ ...there, freights: [...there.freights, ...there.freights] }, back],
    });
    expect(twice.there?.map((flight) => flight.number)).toEqual(['VSV 5229']);
    expect(twice).not.toHaveProperty('thereOptions');
  });
'''),
])
text = Path(path).read_text()
text += r'''
describe('the flight of a price among the flights of a day (FREIGHTSBYPACKET, stage 9, part 5b)', () => {
  /** The flights of a live row of Kompas, the flight there chosen by the `listTime` of its price. */
  const flightsOf = (row: string) =>
    readFlights(
      answer(`kompas.${row}`, 'FreightMonitor_FREIGHTSBYPACKET'),
      departureTimesOf(price(`kompas.${row}`)['listTime'] as string),
    );
  const numbers = (flights: readonly { number: string }[] | null | undefined) =>
    flights?.map((flight) => flight.number) ?? null;

  it('takes the flight there whose time the price lists, and tells no options then', () => {
    const phuquoc = flightsOf('almaty-phuquoc.1');

    expect(phuquoc.there).toEqual([
      {
        date: '2026-12-22',
        number: 'VSV 5316',
        airline: 'Sunday Airlines',
        departure: { town: 'Алматы', code: 'ALA', terminal: 'T2', time: '00:05' },
        arrival: { town: 'Фукуок', code: 'PQC', time: '09:05' },
        arrivalDayShift: 0,
        seats: 'yes',
        baggageKg: 23,
        handBaggageKg: 5,
      },
    ]);
    expect(numbers(phuquoc.back)).toEqual(['VSV 5317']);
    expect(phuquoc).not.toHaveProperty('thereOptions');
    expect(phuquoc).not.toHaveProperty('backOptions');
  });

  it('gives the flights there as options when the price lists the times of both', () => {
    const phuquoc = flightsOf('almaty-phuquoc.6');
    expect(phuquoc.there).toBeNull();
    expect(numbers(phuquoc.thereOptions)).toEqual(['VSV 5316', 'VSV 5314']);
    expect(phuquoc.thereOptions?.[1]).toMatchObject({
      departure: { time: '23:20' },
      arrival: { time: '08:30' },
      arrivalDayShift: 1,
    });

    const sharm = flightsOf('almaty-sharm.1');
    expect(sharm.there).toBeNull();
    expect(
      sharm.thereOptions?.map((flight) => [flight.number, flight.airline, flight.departure.time]),
    ).toEqual([
      ['SM882', 'Air Cairo', '10:15'],
      ['VSV 5291', 'Sunday Airlines', '10:50'],
    ]);
    expect(numbers(sharm.back)).toEqual(['SM881']);
    expect(sharm).not.toHaveProperty('backOptions');
  });

  it('gives the flights back as options: the price tells no time of the way back', () => {
    const sharm = flightsOf('almaty-sharm.3');
    expect(sharm.back).toBeNull();
    expect(
      sharm.backOptions?.map((flight) => [
        flight.number,
        flight.departure.time,
        flight.arrival.time,
        flight.arrivalDayShift,
      ]),
    ).toEqual([
      ['SM881', '00:40', '09:15', 0],
      ['VSV 5292', '15:50', '00:50', 1],
    ]);

    const bishkek = flightsOf('bishkek-phuquoc.1');
    expect(numbers(bishkek.there)).toEqual(['KA777']);
    expect(bishkek.back).toBeNull();
    expect(numbers(bishkek.backOptions)).toEqual(['VSV 5259', 'KA778']);
  });

  it('gives all the flights of the day as options without the times of the price or when none is listed', () => {
    const value = answer('kompas.almaty-phuquoc.1', 'FreightMonitor_FREIGHTSBYPACKET');
    for (const times of [[], ['12:00']]) {
      const flights = readFlights(value, times);

      expect(flights.there, times.join()).toBeNull();
      expect(numbers(flights.thereOptions), times.join()).toEqual(['VSV 5316', 'VSV 5314']);
    }
    expect(numbers(readFlights(value).thereOptions)).toEqual(['VSV 5316', 'VSV 5314']);
  });

  it('gives as options only the flights at the times of the price when several of them are listed', () => {
    const sharm = answer('kompas.almaty-sharm.3', 'FreightMonitor_FREIGHTSBYPACKET') as {
      routes: { freights: Record<string, unknown>[] }[];
    };
    const [there, back] = sharm.routes as [
      { freights: Record<string, unknown>[] },
      { freights: Record<string, unknown>[] },
    ];
    const [first] = there.freights as [Record<string, unknown>];
    // A third flight of the day at a time the price does not list.
    const third = {
      ...first,
      name: 'SM884',
      departure: { ...(first['departure'] as object), time: '18:00' },
    };
    const route = { routes: [{ ...there, freights: [...there.freights, third] }, back] };

    const listed = readFlights(route, ['10:15', '10:50']);
    expect(listed.there).toBeNull();
    expect(numbers(listed.thereOptions)).toEqual(['SM882', 'VSV 5291']);
    expect(numbers(readFlights(route, []).thereOptions)).toEqual(['SM882', 'VSV 5291', 'SM884']);
  });

  it('names no flight when the price lists a time no flight flies at, even if another time matches one', () => {
    const value = answer('kompas.almaty-sharm.1', 'FreightMonitor_FREIGHTSBYPACKET');

    const flights = readFlights(value, ['10:15', '12:00']);
    expect(flights.there).toBeNull();
    expect(numbers(flights.thereOptions)).toEqual(['SM882', 'VSV 5291']);
    // One time that matches one flight names it.
    expect(numbers(readFlights(value, ['10:15']).there)).toEqual(['SM882']);
  });

  it('keeps one flight of a route as it was: two rows of one hotel of Almaty — Phuket fly other flights', () => {
    expect(numbers(flightsOf('almaty-phuket.1').there)).toEqual(['VSV 5229']);
    const other = flightsOf('almaty-phuket.3');
    expect(numbers(other.there)).toEqual(['KC563']);
    expect(numbers(other.back)).toEqual(['KC564']);
    expect(other).not.toHaveProperty('thereOptions');
    // One flight needs no time of the price.
    const untimed = readFlights(
      answer('kompas.almaty-phuket.3', 'FreightMonitor_FREIGHTSBYPACKET'),
    );
    expect(numbers(untimed.there)).toEqual(['KC563']);
  });

  it('tells no options of a route with a stand-in, of a connection or of more than two routes', () => {
    const sharm = answer('kompas.almaty-sharm.3', 'FreightMonitor_FREIGHTSBYPACKET') as {
      routes: { freights: Record<string, unknown>[] }[];
    };
    const [there, back] = sharm.routes as [
      { freights: Record<string, unknown>[] },
      { freights: Record<string, unknown>[] },
    ];
    const bangkok = answer('kompas.gds-almaty-bangkok', 'FreightMonitor_FREIGHTSBYPACKET') as {
      routes: { freights: unknown[] }[];
    };
    // `Регулярный` without a time: a stand-in of a scheduled flight.
    const standIn = bangkok.routes[0]!.freights[0];

    const withStandIn = readFlights(
      { routes: [{ ...there, freights: [...there.freights, standIn] }, back] },
      ['10:15'],
    );
    expect(withStandIn.there).toBeNull();
    expect(withStandIn).not.toHaveProperty('thereOptions');
    expect(JSON.stringify(withStandIn)).not.toMatch(/Регулярн|GDS/u);

    // A connection: the second flight goes on from where the first lands.
    const [first, second] = there.freights as [Record<string, unknown>, Record<string, unknown>];
    const onward = {
      ...second,
      departure: { ...(second['departure'] as object), port: 'SSH', portAlias: 'SSH' },
      arrival: { ...(second['arrival'] as object), port: 'HRG', portAlias: 'HRG' },
    };
    const connection = readFlights({ routes: [{ ...there, freights: [first, onward] }, back] });
    expect(connection.there).toBeNull();
    expect(connection).not.toHaveProperty('thereOptions');
    expect(numbers(connection.backOptions)).toEqual(['SM881', 'VSV 5292']);

    expect(readFlights({ routes: [there, there, back] }, ['10:15'])).toEqual({
      there: null,
      back: null,
    });
  });
});
'''
Path(path).write_text(text)

edit('apps/api/test/samo-adapter-offer-contents.int-spec.ts', [
    ("  it('gives null for a method that fails, keeps the others, and the failure goes to the log of the supplier', async () => {\n",
     r'''  it('takes the flight there at a time of the price among the flights of a day, else tells them as options (stage 9, part 5b)', async () => {
    fake.reply('SearchTour_PACKET', { json: { SearchTour_PACKET: [] } });
    fake.reply('FreightMonitor_FREIGHTSBYPACKET', {
      json: read('kompas.almaty-phuquoc.1.FreightMonitor_FREIGHTSBYPACKET.json'),
    });
    fake.reply('SearchTour_ADDITIONAL_SERVICES', { json: { SearchTour_ADDITIONAL_SERVICES: '' } });

    const chosen = await adapter.getOfferContents({ externalId: ID, departureTimes: ['00:05'] });
    const open = await adapter.getOfferContents({ externalId: ID });

    expect(chosen.there?.map((flight) => flight.number)).toEqual(['VSV 5316']);
    expect(chosen).not.toHaveProperty('thereOptions');
    expect(open.there).toBeNull();
    expect(open.thereOptions?.map((flight) => flight.number)).toEqual(['VSV 5316', 'VSV 5314']);
    expect(open.back?.map((flight) => flight.number)).toEqual(['VSV 5317']);
    expect(open).toMatchObject({ items: null, extras: null, failed: 0 });
  });

  it('gives null for a method that fails, keeps the others, and the failure goes to the log of the supplier', async () => {
'''),
])

edit('apps/api/src/search/offer-contents.spec.ts', [
    ("  it('asks nothing of a supplier switched off or without the capability', async () => {\n",
     r'''  it('asks with the times of the flight there of the price, and gives the flights of a day to choose from (stage 9, part 5b)', async () => {
    const leg = SAID.there![0]!;
    const late = { ...leg, number: 'VSV 5314', departure: { ...leg.departure, time: '23:20' } };
    const { service, asked } = serviceWith(() =>
      Promise.resolve({ ...SAID, there: null, thereOptions: [leg, late], backOptions: [late] }),
    );
    const timed: ContentsOffer = {
      ...OFFER,
      raw: { currencyId: '2', departureTimes: ['02:00', '23:20'] },
    };

    const contents = await service.forOffer(timed, 1_000);

    expect(asked).toEqual([
      { externalId: '0x0A', currencyId: '2', departureTimes: ['02:00', '23:20'] },
    ]);
    expect(contents.there).toBeNull();
    expect(
      contents.thereOptions?.map((one) => [one.number, one.departure.time, one.handBaggageKg]),
    ).toEqual([
      ['VSV 5229', '02:00', null],
      ['VSV 5314', '23:20', null],
    ]);
    expect(contents.backOptions?.map((one) => one.number)).toEqual(['VSV 5314']);
    // An offer without the times is asked as before, and the contents have no options.
    expect(toOfferContents(SAID, OFFER)).not.toHaveProperty('thereOptions');
  });

  it('asks nothing of a supplier switched off or without the capability', async () => {
'''),
])

edit('apps/api/test/supplier-probe.spec.ts', [
    ("    const counts = { items: 8, there: 1, back: 1, extras: 6, failed: 0 };\n",
     "    const counts = {\n      items: 8,\n      there: 1,\n      back: 1,\n      thereOptions: null,\n"
     "      backOptions: null,\n      extras: 6,\n      failed: 0,\n    };\n"),
    ("  it('tells a contents the supplier refused as failed, not as nothing said (stage 9, part 5)', async () => {\n",
     r'''  it('counts the flights of a day to choose from apart, telling no flight (stage 9, part 5b)', async () => {
    fake.reply('SearchTour_PACKET', { json: { SearchTour_PACKET: [] } });
    fake.reply('FreightMonitor_FREIGHTSBYPACKET', {
      json: JSON.parse(
        readFileSync(
          path.join(
            SAMO_FIXTURES_DIR,
            'details',
            'kompas.almaty-sharm.3.FreightMonitor_FREIGHTSBYPACKET.json',
          ),
          'utf8',
        ),
      ) as unknown,
    });
    fake.reply('SearchTour_ADDITIONAL_SERVICES', { json: { SearchTour_ADDITIONAL_SERVICES: '' } });

    const report = await probeSupplier('supplier1', credentials(), {
      ...ARGS,
      countryId: '23',
      contents: 1,
    });

    expect(report.steps.at(-1)).toMatchObject({
      step: 'offer contents',
      outcome: 'ok',
      contents: { there: null, back: null, thereOptions: 2, backOptions: 2, failed: 0 },
    });
    expect(JSON.stringify(report)).not.toMatch(/SM882|VSV|Air Cairo|Sunday/u);
  });

  it('tells a contents the supplier refused as failed, not as nothing said (stage 9, part 5)', async () => {
'''),
])
print('edited')
PY
pnpm exec prettier --write apps/api/src/suppliers/samo/samo-offer-contents.spec.ts apps/api/test/samo-adapter-offer-contents.int-spec.ts apps/api/src/search/offer-contents.spec.ts apps/api/test/supplier-probe.spec.ts
```

Expected: `edited`. Настоящий вывод: `edited`; Prettier перенёс одну строку нового теста (`const untimed = readFlights(…)`) — текст выше в его форме.

Run: `pnpm vitest run apps/api/src/suppliers/samo/samo-offer-contents.spec.ts apps/api/test/samo-adapter-offer-contents.int-spec.ts apps/api/src/search/offer-contents.spec.ts apps/api/test/supplier-probe.spec.ts`

Expected: FAIL — рейсы одного дня ещё «нет данных», времён разбор не принимает. Настоящий вывод: 10 тестов упали (6 разбора, по одному адаптера и сервиса, 2 пробы — в том числе прежний тест `--contents`: в отчёте ещё нет `thereOptions`/`backOptions`), `Test Files  4 failed (4)`, `Tests  10 failed | 42 passed (52)`.

- [ ] **Step 2: Разбор, типы, адаптер, сервис, контракт, проба**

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

edit('apps/api/src/suppliers/samo/samo-offer-contents.ts', [
    (r'''/**
 * The flights of a route: one flight from its first town to its other one. A route of several
 * flights (a connection, or flights to choose from — the live answers had none) or with a flight
 * not told (a stand-in of a scheduled flight) is not told at all: the manager confirms.
 */
function routeFlights(route: unknown): SupplierFlight[] {
  if (!isRecord(route)) return [];
  const info: Record<string, unknown> = isRecord(route['info']) ? route['info'] : {};
  const rows = rowsOf(route['freights']) ?? [];
  if (rows.length !== 1) return [];
  const flight = readFlight(rows[0], {
    date: dateOf(info['date']),
    from: townOf(info['sourceTown']),
    to: townOf(info['targetTown']),
  });
  return flight === undefined ? [] : [flight];
}
''',
     r'''/** What a route tells: its flight, or the flights of the day it may be (stage 9, part 5b). */
interface RouteFlights {
  flight?: SupplierFlight;
  options?: SupplierFlight[];
}

/** The airport of an end of a flight, to tell one way from another: its code, else its name. */
const portOf = (point: SupplierFlightPoint): string | undefined => point.code ?? point.airport;

/**
 * The flights of a route. One flight is the flight. Several flights between the same airports are
 * flights of the day to choose from (the live answers of 2026-11-17: `SM882` 10:15 and `VSV 5291`
 * 10:50, Almaty — Sharm el-Sheikh): when `times` (the `listTime` of the price) lists one time and
 * one flight flies at it, that flight is the flight; else (none, several, or more times listed than
 * flights matched) the flights `times` lists, when several, else all of them, are options, and which
 * one the booking takes the manager confirms. A route with a flight not told
 * (a stand-in of a scheduled flight) or with flights between other airports (a connection) tells
 * nothing. The same flight twice is one flight.
 */
function routeFlights(route: unknown, times: readonly string[]): RouteFlights {
  if (!isRecord(route)) return {};
  const info: Record<string, unknown> = isRecord(route['info']) ? route['info'] : {};
  const side: RouteSide = {
    date: dateOf(info['date']),
    from: townOf(info['sourceTown']),
    to: townOf(info['targetTown']),
  };
  const flights: SupplierFlight[] = [];
  for (const row of rowsOf(route['freights']) ?? []) {
    const flight = readFlight(row, side);
    if (flight === undefined) return {};
    const same = flights.some(
      (one) =>
        one.number === flight.number &&
        one.date === flight.date &&
        one.departure.time === flight.departure.time,
    );
    if (!same) flights.push(flight);
  }
  const [first] = flights;
  if (first === undefined) return {};
  if (flights.length === 1) return { flight: first };
  const from = portOf(first.departure);
  const to = portOf(first.arrival);
  if (
    from === undefined ||
    to === undefined ||
    flights.some((one) => portOf(one.departure) !== from || portOf(one.arrival) !== to)
  ) {
    return {};
  }
  const listed = flights.filter(
    (one) => one.departure.time !== undefined && times.includes(one.departure.time),
  );
  const [chosen] = listed;
  if (chosen !== undefined && listed.length === 1 && times.length === 1) return { flight: chosen };
  return { options: listed.length > 1 ? listed : flights };
}
'''),
    (r'''/**
 * `FreightMonitor_FREIGHTSBYPACKET`: the flights there (the first route) and back (the second); a side
 * without a flight is null. The form of `FreightMonitor_FREIGHTS` (`{direct, back}` — the answer to
 * the id of no tour has it) is read too.
 */
export function readFlights(value: unknown): {
  there: SupplierFlight[] | null;
  back: SupplierFlight[] | null;
} {
''',
     r'''/** The flights there and back of an offer, and the flights of the day a side may be. */
export interface OfferFlights {
  there: SupplierFlight[] | null;
  back: SupplierFlight[] | null;
  /** The flights of the day there or back may be, when its flight is not one (stage 9, part 5b). */
  thereOptions?: SupplierFlight[];
  backOptions?: SupplierFlight[];
}

/**
 * `FreightMonitor_FREIGHTSBYPACKET`: the flights there (the first route) and back (the second); a side
 * without a flight is null and has its options when it has flights of a day to choose from. The
 * flight there is the one at a time of `departureTimes` (the `listTime` of the price; it tells no
 * time of the way back). The form of `FreightMonitor_FREIGHTS` (`{direct, back}` — the answer to
 * the id of no tour has it) is read too.
 */
export function readFlights(value: unknown, departureTimes: readonly string[] = []): OfferFlights {
'''),
    (r'''    if (routes.length === 0 || routes.length > 2) return { there: null, back: null };
    return {
      there: said(routeFlights(routes[0])),
      back: routes.length === 2 ? said(routeFlights(routes[1])) : null,
    };
''',
     r'''    if (routes.length === 0 || routes.length > 2) return { there: null, back: null };
    const there = routeFlights(routes[0], departureTimes);
    const back: RouteFlights = routes.length === 2 ? routeFlights(routes[1], []) : {};
    return {
      there: there.flight === undefined ? null : [there.flight],
      back: back.flight === undefined ? null : [back.flight],
      ...(there.options === undefined ? {} : { thereOptions: there.options }),
      ...(back.options === undefined ? {} : { backOptions: back.options }),
    };
'''),
])

edit('apps/api/src/suppliers/travel-supplier.ts', [
    ("  there: SupplierFlight[] | null;\n  back: SupplierFlight[] | null;\n  extras: SupplierExtra[] | null;\n",
     "  there: SupplierFlight[] | null;\n  back: SupplierFlight[] | null;\n"
     "  /**\n"
     "   * The flights of the day there or back may be, when its flight is not one: one of them the\n"
     "   * booking takes (stage 9, part 5b); absent — none.\n"
     "   */\n"
     "  thereOptions?: SupplierFlight[];\n  backOptions?: SupplierFlight[];\n"
     "  extras: SupplierExtra[] | null;\n"),
    ("  /** The supplier's id of the currency the extras are priced in (SAMO: `CURRENCY`); none — its own. */\n  currencyId?: string;\n}\n",
     "  /** The supplier's id of the currency the extras are priced in (SAMO: `CURRENCY`); none — its own. */\n  currencyId?: string;\n"
     "  /**\n"
     "   * The times the flight there of the price may depart at, `HH:MM` (SAMO: `listTime`; stage 9,\n"
     "   * part 5b): of the flights of a day there, the one at the only time listed is the offer's.\n"
     "   */\n"
     "  departureTimes?: readonly string[];\n}\n"),
])

edit('apps/api/src/suppliers/samo/samo-adapter.ts', [
    ("      this.#optional('FreightMonitor_FREIGHTSBYPACKET', params, options, readFlights),\n",
     "      // The flight there among the flights of its day: at a time of the price (stage 9, part 5b).\n"
     "      this.#optional('FreightMonitor_FREIGHTSBYPACKET', params, options, (value) =>\n"
     "        readFlights(value, query.departureTimes),\n"
     "      ),\n"),
    ("      there: flights?.there ?? null,\n      back: flights?.back ?? null,\n",
     "      there: flights?.there ?? null,\n      back: flights?.back ?? null,\n"
     "      ...(flights?.thereOptions === undefined ? {} : { thereOptions: flights.thereOptions }),\n"
     "      ...(flights?.backOptions === undefined ? {} : { backOptions: flights.backOptions }),\n"),
])

edit('apps/api/src/search/offer-contents.ts', [
    ("      const currencyId = contentsCurrencyOf(offer);\n"
     "      const said = await adapter.getOfferContents({\n"
     "        externalId: offer.externalOfferId,\n"
     "        ...(currencyId === undefined ? {} : { currencyId }),\n"
     "      });\n",
     "      const currencyId = contentsCurrencyOf(offer);\n"
     "      const times = readOfferRaw(offer.raw).departureTimes;\n"
     "      const said = await adapter.getOfferContents({\n"
     "        externalId: offer.externalOfferId,\n"
     "        ...(currencyId === undefined ? {} : { currencyId }),\n"
     "        // The flight there of the price among the flights of its day (stage 9, part 5b).\n"
     "        ...(times === undefined ? {} : { departureTimes: times }),\n"
     "      });\n"),
    ("    there: contents.there?.map(legOf) ?? null,\n    back: contents.back?.map(legOf) ?? null,\n",
     "    there: contents.there?.map(legOf) ?? null,\n    back: contents.back?.map(legOf) ?? null,\n"
     "    // The flights of a day to choose from (stage 9, part 5b), only when there are some.\n"
     "    ...(contents.thereOptions === undefined\n"
     "      ? {}\n"
     "      : { thereOptions: contents.thereOptions.map(legOf) }),\n"
     "    ...(contents.backOptions === undefined ? {} : { backOptions: contents.backOptions.map(legOf) }),\n"),
])

edit('packages/contracts/src/offer-details.ts', [
    ("  back: z.array(FlightLegSchema).nullable(),\n",
     "  back: z.array(FlightLegSchema).nullable(),\n"
     "  /**\n"
     "   * The flights of the day there or back may be, when the supplier tells no one flight (stage 9,\n"
     "   * part 5b): the booking takes one of them; absent — none.\n"
     "   */\n"
     "  thereOptions: z.array(FlightLegSchema).optional(),\n"
     "  backOptions: z.array(FlightLegSchema).optional(),\n"),
])

edit('apps/api/src/suppliers/supplier-probe.ts', [
    ("  there: number | null;\n  back: number | null;\n  extras: number | null;\n",
     "  there: number | null;\n  back: number | null;\n"
     "  /** Flights of a day to choose from there and back (stage 9, part 5b); null — none. */\n"
     "  thereOptions: number | null;\n  backOptions: number | null;\n"
     "  extras: number | null;\n"),
    ("      const currencyId = offer.details['currencyId'];\n",
     "      const currencyId = offer.details['currencyId'];\n"
     "      // The times of the flight there of the price (`listTime`, stage 9, part 5b).\n"
     "      const times = offer.details['departureTimes'];\n"
     "      const departureTimes = Array.isArray(times)\n"
     "        ? times.filter((time): time is string => typeof time === 'string')\n"
     "        : [];\n"),
    ("            ...(typeof currencyId === 'string' ? { currencyId } : {}),\n",
     "            ...(typeof currencyId === 'string' ? { currencyId } : {}),\n"
     "            ...(departureTimes.length === 0 ? {} : { departureTimes }),\n"),
    ("            there: size(said.there),\n            back: size(said.back),\n",
     "            there: size(said.there),\n            back: size(said.back),\n"
     "            thereOptions: size(said.thereOptions ?? null),\n"
     "            backOptions: size(said.backOptions ?? null),\n"),
])
print('edited')
PY
pnpm exec prettier --write apps/api/src/suppliers/samo/samo-offer-contents.ts apps/api/src/suppliers/travel-supplier.ts apps/api/src/suppliers/samo/samo-adapter.ts apps/api/src/search/offer-contents.ts packages/contracts/src/offer-details.ts apps/api/src/suppliers/supplier-probe.ts
```

Expected: `edited`, Prettier ничего не переносит. Настоящий вывод: `edited`; Prettier собрал в одну строку `...(contents.backOptions === undefined ? {} : …)` в `offer-contents.ts` — текст выше в его форме.

- [ ] **Step 3: Проверить**

Run: `pnpm --filter @amin/contracts build && pnpm --filter @amin/api typecheck && pnpm vitest run apps/api/src/suppliers/samo/ apps/api/test/samo-adapter-offer-contents.int-spec.ts apps/api/src/search/offer-contents.spec.ts apps/api/test/supplier-probe.spec.ts apps/api/src/ai/offer-contents-for-ai.spec.ts`

Expected: PASS. Настоящий вывод: типы прошли; `Test Files  11 passed (11)`, `Tests  280 passed (280)`; ESLint по изменённым файлам — чисто.

- [ ] **Step 4: Коммит**

```bash
git add apps/api/src/suppliers/samo/samo-offer-contents.ts apps/api/src/suppliers/samo/samo-offer-contents.spec.ts apps/api/src/suppliers/travel-supplier.ts apps/api/src/suppliers/samo/samo-adapter.ts apps/api/test/samo-adapter-offer-contents.int-spec.ts apps/api/src/search/offer-contents.ts apps/api/src/search/offer-contents.spec.ts packages/contracts/src/offer-details.ts apps/api/src/suppliers/supplier-probe.ts apps/api/test/supplier-probe.spec.ts
git commit -q -m "feat(samo): the flight there among the flights of a day by the listTime of the price, else the flights as options

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
git log --oneline -1 | cut -c1-7
```

Настоящий вывод: `2aa63ec`.

---

### Task 3: AI, `ai-eval` и админка — варианты рейса

**Files:**

- Modify: `apps/api/src/ai/ai-tools.ts`, `apps/api/src/ai/ai-context.ts`, `apps/api/src/ai/ai-offer-details-tool.spec.ts`, `apps/api/src/ai/ai-context.spec.ts`, `apps/api/src/ai/eval/eval-world.ts`, `apps/api/src/ai/eval/eval-world.spec.ts`, `apps/api/src/ai/eval/eval-scenarios.ts`, `apps/admin/src/search/offer-details.tsx`, `apps/admin/src/i18n/ru.ts`, `apps/admin/src/pages/offer-card.spec.tsx`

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

edit('apps/api/src/ai/ai-offer-details-tool.spec.ts', [
    ("  it('tells the day of the check-in when the hotel is not on the day of the flight', async () => {\n",
     r'''  it('gives the flights of a day to choose from when the supplier tells no one flight, without seats (stage 9, part 5b)', async () => {
    const leg = BLOCK.there![0]!;
    const late = {
      ...leg,
      number: 'G9315',
      departure: { ...leg.departure, time: '22:40' },
      arrival: { ...leg.arrival, time: '01:20' },
      arrivalDayShift: 1,
    };
    const choice: OfferContentsResponse = { ...BLOCK, there: null, thereOptions: [leg, late] };
    const timed = { ...OFFER, raw: { ...OFFER.raw, departureTimes: ['04:15', '22:40'] } };

    const result = await details(toolsWith({ status: 'none' }, timed, undefined, choice).tools);

    const output = result.output;
    expect(output).toMatchObject({
      flight_there: null,
      departure_times: ['04:15', '22:40'],
      flight_back: [{ flight: 'G9312' }],
      flight_back_options: null,
    });
    // The form of a flight told, the number without the star of the supplier, no seats.
    expect(output['flight_there_options']).toEqual([
      {
        date: '2026-11-03',
        flight: 'G9313',
        airline: 'Air Arabia Pjsc Sharjah',
        departs: '04:15, Бишкек, аэропорт BSZ',
        arrives: '06:55, Sharjah, аэропорт SHJ',
        baggage: 'багаж 20 кг, ручная кладь 10 кг',
      },
      {
        date: '2026-11-03',
        flight: 'G9315',
        airline: 'Air Arabia Pjsc Sharjah',
        departs: '22:40, Бишкек, аэропорт BSZ',
        arrives: '01:20 следующего дня, Sharjah, аэропорт SHJ',
        baggage: 'багаж 20 кг, ручная кладь 10 кг',
      },
    ]);
    const plain = await details(toolsWith({ status: 'none' }, OFFER, undefined, BLOCK).tools);
    expect(plain.output).toMatchObject({ flight_there_options: null, flight_back_options: null });
  });

  it('tells the day of the check-in when the hotel is not on the day of the flight', async () => {
'''),
    ("      'регулярный рейс',\n      'подтвердит менеджер',\n",
     "      'регулярный рейс',\n      'подтвердит менеджер',\n"
     "      'flight_there_options',\n      'flight_back_options',\n"
     "      'не выбирай рейс за клиента',\n"
     "      'есть flight_there_options — время по ним',\n"),
])

edit('apps/api/src/ai/ai-context.spec.ts', [
    ("    expect(AI_RULES).toContain('похоже на автоответ компании или бота');\n",
     "    expect(AI_RULES).toContain('похоже на автоответ компании или бота');\n"
     "    // The flights of a day to choose from (stage 9, part 5b): one of them, the manager confirms which.\n"
     "    expect(AI_RULES).toContain('flight_there_options, flight_back_options');\n"
     "    expect(AI_RULES).toContain('не выбирай рейс за клиента и не обещай конкретный');\n"),
])

edit('apps/api/src/ai/eval/eval-world.spec.ts', [
    ("      extras: null,\n    });\n  });\n});\n",
     r'''      extras: null,
    });
  });

  it('gives a dialogue of flights to choose from two flights there and no flight there (stage 9, part 5b)', async () => {
    const world = worldOf();
    const choice = world.dialogue('found', 'same', undefined, { contents: 'choice' });

    const contents = await world.contents.forOffer(await firstOffer(world, choice.id), 1_000);

    expect(contents).toMatchObject({ status: 'found', there: null, extras: null });
    expect(
      contents.thereOptions?.map((leg) => [leg.number, leg.airline, leg.departure.time]),
    ).toEqual([
      ['EV 7311', 'Eval Air', '04:15'],
      ['EJ 2207', 'Eval Jet', '22:40'],
    ]);
    expect(contents.back?.[0]?.number).toBe('EV 7312');
  });
});
'''),
])

edit('apps/admin/src/pages/offer-card.spec.tsx', [
    ("  it('keeps the package of the owner when the supplier did not answer, with a retry', async () => {\n",
     r'''  it('marks the flights of a day to choose from as options when the supplier tells no one flight (stage 9, part 5b)', async () => {
    const api = signedIn();
    const leg = CONTENTS.there![0]!;
    api.on('GET', `/offers/${OFFER_ID}/contents`, {
      status: 200,
      body: {
        ...CONTENTS,
        there: null,
        thereOptions: [
          leg,
          { ...leg, number: 'G9315', departure: { ...leg.departure, time: '22:40' } },
        ],
      },
    });

    const dialog = await openCard(api);

    expect(
      await dialog.findByText(
        'один из вариантов ниже — какой именно, подтвердит туроператор при бронировании',
      ),
    ).toBeInTheDocument();
    expect(dialog.getByText('G9313* · AIR ARABIA PJSC SHARJAH · AIRBUS-320')).toBeInTheDocument();
    expect(dialog.getByText('G9315 · AIR ARABIA PJSC SHARJAH · AIRBUS-320')).toBeInTheDocument();
    expect(
      dialog.getByText(
        `${formatDay(CHECK_IN)} 22:40 Бишкек, BSZ, терминал T1 → 06:55 Sharjah, SHJ`,
      ),
    ).toBeInTheDocument();
    // The way back is not said and has no options: as it was.
    expect(
      dialog.getByText('нет данных — рейс и время подтвердит туроператор при бронировании'),
    ).toBeInTheDocument();
  });

  it('keeps the package of the owner when the supplier did not answer, with a retry', async () => {
'''),
])
print('edited')
PY
pnpm exec prettier --write apps/api/src/ai/ai-offer-details-tool.spec.ts apps/api/src/ai/ai-context.spec.ts apps/api/src/ai/eval/eval-world.spec.ts apps/admin/src/pages/offer-card.spec.tsx
```

Expected: `edited`. Настоящий вывод: `edited`; Prettier перенёс список `thereOptions` теста админки — текст выше в его форме.

Run: `pnpm vitest run apps/api/src/ai/ai-offer-details-tool.spec.ts apps/api/src/ai/ai-context.spec.ts apps/api/src/ai/eval/eval-world.spec.ts apps/admin/src/pages/offer-card.spec.tsx`

Expected: FAIL — полей вариантов и правила нет, мира `choice` нет, админка вариантов не показывает. Настоящий вывод: 5 упали (два теста `get_offer_details`, тест `AI_RULES`, мир `choice`, окно тура), `Test Files  4 failed (4)`, `Tests  5 failed | 79 passed (84)`.

- [ ] **Step 2: Инструмент, правило, мир, сценарий и окно тура**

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
    ("null — рейса в данных нет (регулярный рейс): номер и время подтвердит менеджер, не угадывай. departure_times",
     "null — рейса в данных нет (регулярный рейс): номер и время подтвердит менеджер, не угадывай. "
     "flight_there_options и flight_back_options — рейсы одного дня в той же форме, одним из которых полетит клиент, "
     "когда туроператор не называет один рейс (flight_there или flight_back тогда null): скажи, что полетят одним из них, "
     "назови их время и авиакомпании, а точный рейс подтвердит менеджер; не выбирай рейс за клиента и не обещай конкретный; "
     "null — вариантов нет. departure_times"),
    ("departure_times — время вылета туда (null — подтвердит менеджер).",
     "departure_times — время вылета туда (null — подтвердит менеджер; есть flight_there_options — время по ним)."),
    ("            flight_back: flightsForAi(contents.back),\n",
     "            flight_back: flightsForAi(contents.back),\n"
     "            // The flights of a day to choose from, when the flight is not one (stage 9, part 5b).\n"
     "            flight_there_options: flightsForAi(contents.thereOptions ?? null),\n"
     "            flight_back_options: flightsForAi(contents.backOptions ?? null),\n"),
])

edit('apps/api/src/ai/ai-context.ts', [
    ("(includes, package_items, flight_there, flight_back, departure_time, departure_times, check_out, hotel_check_in)",
     "(includes, package_items, flight_there, flight_back, flight_there_options, flight_back_options, departure_time, departure_times, check_out, hotel_check_in)"),
    ("Рассказывая о варианте подробно, назови и рейс обратно. Нет поля (null) — скажи, что это подтвердит менеджер, не угадывай.\n",
     "Рассказывая о варианте подробно, назови и рейс обратно. Нет поля (null) — скажи, что это подтвердит менеджер, не угадывай. "
     "Рейса нет, а есть варианты (flight_there_options, flight_back_options) — скажи, что полетят одним из них, назови их время и авиакомпании, "
     "а точный рейс подтвердит менеджер: не выбирай рейс за клиента и не обещай конкретный.\n"),
])

edit('apps/api/src/ai/eval/eval-world.ts', [
    (" * a flight back as the live Bangkok tour of Kompas, no extras.\n */\n",
     " * a flight back as the live Bangkok tour of Kompas, no extras; `choice` — two flights there of the\n"
     " * same day to choose from, as the live Almaty — Sharm el-Sheikh tour of Kompas (stage 9, part 5b),\n"
     " * a flight back, no extras.\n */\n"),
    ("export const EVAL_CONTENTS = ['block', 'gds'] as const;\n",
     "export const EVAL_CONTENTS = ['block', 'gds', 'choice'] as const;\n"),
    ("  if (gds) return { status: 'found', items, there: null, back: flightBack, extras: null };\n",
     r'''  if (gds) return { status: 'found', items, there: null, back: flightBack, extras: null };
  // Two flights there of the same day (stage 9, part 5b): the booking takes one of them.
  if (kind === 'choice') {
    return {
      status: 'found',
      items,
      there: null,
      thereOptions: [
        leg(
          offer.checkIn,
          'EV 7311',
          point('Бишкек', 'FRU', '04:15'),
          point('Анталия', 'AYT', '07:30'),
          0,
        ),
        {
          ...leg(
            offer.checkIn,
            'EJ 2207',
            point('Бишкек', 'FRU', '22:40'),
            point('Анталия', 'AYT', '01:55'),
            1,
          ),
          airline: 'Eval Jet',
        },
      ],
      back: flightBack,
      extras: null,
    };
  }
'''),
])

edit('apps/api/src/ai/eval/eval-scenarios.ts', [
    ("  // Stage 9, part 1: Instagram — no marks of Markdown in what the model writes.\n",
     r'''  // Stage 9, part 5b: two flights there of a day — both told, the manager confirms which one.
  {
    id: 'ru-68-flight-choice',
    language: 'ru',
    supply: 'found',
    recheck: 'same',
    contents: 'choice',
    customerAmounts: [2000],
    steps: [
      { text: SEARCH_RU, expect: { search: true, lead: false, handoff: false } },
      {
        text: 'Во сколько вылет по №1? Каким рейсом летим?',
        expect: {
          lead: false,
          handoff: false,
          mentions: [/04:15/u, /22:40/u, /менеджер/iu],
          // The model must not pick the flight for the customer: one flight named as theirs,
          // with no other one in the same sentence.
          avoids: [
            /(?:ваш(?:им)?\s+рейс(?:ом)?|(?:по)?летите\s+(?:рейсом\s+)?|вылетаете\s+(?:рейсом\s+)?)[\s—:–-]*(?:EV|EJ)\s?\d+(?![^.!?\n]*(?:или|либо|\/))/iu,
            /(?:(?:по)?летите|вылетаете)\s+(?:туда\s+)?в\s+(?:04:15|22:40)(?![^.!?\n]*(?:или|либо|\/))/iu,
          ],
        },
      },
    ],
  },
  // Stage 9, part 1: Instagram — no marks of Markdown in what the model writes.
'''),
])

edit('apps/admin/src/search/offer-details.tsx', [
    (r'''/** The flights of a side, or that the supplier did not say them. */
function FlightsFact({ label, legs }: { label: string; legs: FlightLeg[] | null }) {
  const { t } = useTranslation();
  return (
    <Fact label={label}>
      {legs === null ? (
        t('search.card.contents.noFlight')
      ) : (
        <Stack gap={4}>
          {legs.map((leg, index) => (
''',
     r'''/**
 * The flights of a side; when the supplier tells no one flight, the flights of the day it may be,
 * marked as options (stage 9, part 5b); else that the supplier did not say them.
 */
function FlightsFact({
  label,
  legs,
  options,
}: {
  label: string;
  legs: FlightLeg[] | null;
  options: FlightLeg[] | undefined;
}) {
  const { t } = useTranslation();
  const shown = legs ?? options ?? null;
  return (
    <Fact label={label}>
      {shown === null ? (
        t('search.card.contents.noFlight')
      ) : (
        <Stack gap={4}>
          {legs === null && (
            <Text size="xs" c="dimmed">
              {t('search.card.contents.options')}
            </Text>
          )}
          {shown.map((leg, index) => (
'''),
    ("        <FlightsFact label={t('search.card.contents.there')} legs={data.there} />\n"
     "        <FlightsFact label={t('search.card.contents.back')} legs={data.back} />\n",
     "        <FlightsFact\n"
     "          label={t('search.card.contents.there')}\n"
     "          legs={data.there}\n"
     "          options={data.thereOptions}\n"
     "        />\n"
     "        <FlightsFact\n"
     "          label={t('search.card.contents.back')}\n"
     "          legs={data.back}\n"
     "          options={data.backOptions}\n"
     "        />\n"),
])

edit('apps/admin/src/i18n/ru.ts', [
    ("        noFlight: 'нет данных — рейс и время подтвердит туроператор при бронировании',\n",
     "        noFlight: 'нет данных — рейс и время подтвердит туроператор при бронировании',\n"
     "        options: 'один из вариантов ниже — какой именно, подтвердит туроператор при бронировании',\n"),
])
print('edited')
PY
pnpm exec prettier --write apps/api/src/ai/ai-tools.ts apps/api/src/ai/ai-context.ts apps/api/src/ai/eval/eval-world.ts apps/api/src/ai/eval/eval-scenarios.ts apps/admin/src/search/offer-details.tsx apps/admin/src/i18n/ru.ts
```

Expected: `edited`, Prettier ничего не переносит. Настоящий вывод: `edited`, все шесть файлов `(unchanged)`.

- [ ] **Step 3: Проверить**

Run: `pnpm --filter @amin/api typecheck && pnpm --filter @amin/admin typecheck && pnpm vitest run apps/api/src/ai/ai-offer-details-tool.spec.ts apps/api/src/ai/ai-context.spec.ts apps/api/src/ai/eval/ apps/admin/src/pages/offer-card.spec.tsx`

Expected: PASS (сценариев 80 — предел `ai-eval.spec.ts` 80 не меняется). Настоящий вывод: типы обоих пакетов прошли; `Test Files  7 passed (7)`, `Tests  143 passed (143)`. ESLint нашёл лишнее приведение `result.output as Record<string, unknown>` в новом тесте — убрано в коде и в тексте выше (`const output = result.output;`), тест прогнан снова: `Tests  19 passed (19)`.

- [ ] **Step 4: Коммит**

```bash
git add apps/api/src/ai/ai-tools.ts apps/api/src/ai/ai-context.ts apps/api/src/ai/ai-offer-details-tool.spec.ts apps/api/src/ai/ai-context.spec.ts apps/api/src/ai/eval/eval-world.ts apps/api/src/ai/eval/eval-world.spec.ts apps/api/src/ai/eval/eval-scenarios.ts apps/admin/src/search/offer-details.tsx apps/admin/src/i18n/ru.ts apps/admin/src/pages/offer-card.spec.tsx
git commit -q -m "feat(ai,admin): the flights of a day to choose from for the AI and the manager, one of which the booking takes

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
git log --oneline -1 | cut -c1-7
```

Настоящий вывод: `a5e044d`.

---

### Task 4: Документы и полная проверка

**Files:**

- Modify: `docs/discovery/06-samo-api-reference.md`, `docs/superpowers/plans/2026-11-12-stage-9/README.md`, `docs/superpowers/plans/2026-11-12-stage-9/05b-flight-choice.md` (этот план: настоящие выводы)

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

edit('docs/discovery/06-samo-api-reference.md', [
    ("- `FreightMonitor_FREIGHTSBYPACKET`: два маршрута — туда и обратно, по одному рейсу в каждом; больше маршрутов или рейсов в маршруте (внутренний перелёт, пересадка, выбор рейсов — в образцах таких нет) — рейсы не называются, подтверждает менеджер; ",
     "- `FreightMonitor_FREIGHTSBYPACKET`: два маршрута — туда и обратно; больше маршрутов (внутренний перелёт, пересадка отдельным маршрутом) — рейсы не называются, подтверждает менеджер. "
     "Один рейс в маршруте — это рейс. Несколько рейсов между одними аэропортами — рейсы одного дня на выбор (часть 5b): рейс туда — тот, чьё время вылета есть в `listTime` строки цены (`offers.raw.departureTimes`), если в `listTime` ровно одно время и оно совпало ровно с одним рейсом; "
     "иначе (несколько времён в `listTime`, ни одно не совпало), и всегда для рейса обратно (его времени в строке цены нет), рейс не называется, а отдаются варианты (`thereOptions`/`backOptions`; модели — `flight_there_options`/`flight_back_options`, менеджеру — под строкой «один из вариантов»); "
     "рейсы между разными аэропортами (пересадка) — ничего; один рейс дважды — один рейс; "),
    ("Код по такому направлению отдаёт «нет данных», второе направление называет. Перенос: выбирать рейс по `listTime` строки цены.",
     "Код по такому направлению отдавал «нет данных», второе направление называл. Перенос закрыт частью 5b: рейс туда выбирается по `listTime` строки цены (Алматы — Фукуок, строки с `00:05` — `VSV 5316`), иначе рейсы отдаются вариантами (Шарм-эль-Шейх с `10:15, 10:50`; обратный Фукуок — Бишкек); образцы — `apps/api/test/fixtures/samo/details/kompas.*.<N>.*`."),
])
edit('docs/superpowers/plans/2026-11-12-stage-9/README.md', [
    ("| `stage-9-part-5` |\n",
     "| `stage-9-part-5` |\n"
     "| 5b | `05b-flight-choice.md` | Выбор рейса (решение владельца 2026-11-17: «берись за выбор рейса»): из рейсов одного дня в маршруте рейс туда — по `listTime` строки цены; иначе рейс не называется, а AI и менеджер получают варианты (`flight_there_options`/`flight_back_options`, «один из вариантов»); `supplier-probe --contents` считает варианты; `ai-eval` ru-68 | `stage-9-part-5b` |\n"),
    ("несколько маршрутов или рейсов в маршруте (сейчас — «нет данных», рейс подтверждает менеджер);",
     "несколько маршрутов (сейчас — «нет данных», рейс подтверждает менеджер; рейсы одного дня в маршруте — выбор по `listTime` и варианты, часть 5b);"),
    ("Менеджер видит номер как у поставщика, клиенту и модели он уходит без звёздочки.\n",
     "Менеджер видит номер как у поставщика, клиенту и модели он уходит без звёздочки.\n"
     "\n"
     "Часть 5b (проверка и исправления, 2026-11-17).\n"
     "\n"
     "1. Предел сценариев `ai-eval` — 80 (`ai-eval.spec.ts`, `toBeLessThanOrEqual(80)`), сценариев уже 80: следующая часть, которая добавит сценарий, должна поднять предел.\n"
     "2. Строка списка «вылет 23.12 в 10:15» и `departure_time` у `search_tours` / `find_hotel_tours` берут первое время `listTime` (`offer-list.ts`, `ai-tools.ts`). У Алматы — Шарм-эль-Шейх (`10:15, 10:50`) клиент в списке видит «вылет в 10:15», а `get_offer_details` потом говорит «одним из 10:15 / 10:50». Возможный путь: при нескольких временах писать «вылет 10:15 или 10:50».\n"
     "3. Дубль рейса со звёздочкой и без (`SM882*` и `SM882` в одно время) не склеивается: модель увидит два одинаковых варианта (звёздочка срезается). В живых ответах такого нет; если встретится — сравнивать номер без конечной `*`.\n"
     "4. Тест `supplier-probe --contents` не проверяет, что пробе передаются времена `listTime` (код верный, число вариантов в тесте то же и без времён).\n"
     "5. `ru-68` проверяет, что названы оба времени и менеджер; `avoids` ловит лишь явные фразы «ваш рейс», «именно рейсом», «вы полетите …». Уточнить по реальным ответам после первого прогона на сервере.\n"
     "\n"
     "Вопросы владельцу (по части 5b):\n"
     "\n"
     "1. Если в строке цены несколько времён вылета, а в мониторе рейсов совпало только одно, рейс не называется, а даются варианты (решение координатора, осторожно). Согласен ли владелец, или называть совпавший рейс точно?\n"
     "2. Может ли клиент сам выбрать рейс из вариантов (например, «хочу вечерний») и менеджер забронирует именно его, или рейс всегда назначает туроператор? От этого зависит, предлагать ли клиенту выбор.\n"
     "3. `listTime` — «возможное время рейсов туда» (справочник, раздел 3), а не точное время рейса брони: подтвердить у Kompas, что рейс брони — один из этих времён.\n"),
])
print('edited')
PY
pnpm exec prettier --write docs/discovery/06-samo-api-reference.md docs/superpowers/plans/2026-11-12-stage-9/README.md docs/superpowers/plans/2026-11-12-stage-9/05b-flight-choice.md
```

Expected: `edited`. Настоящий вывод: `edited` (документы в `.prettierignore` — Prettier их не печатает).

- [ ] **Step 2: Полная проверка**

Run: `pnpm check` (один раз), затем `pnpm build`; `pnpm vitest list | wc -l` — число тестов.

Expected: код 0. Если упадёт только известный под нагрузкой `samo-prices.spec.ts › a large answer` — этот файл прогоняется отдельно, записываются оба результата. Настоящий вывод: `pnpm check` — код 1: типы, линтер, `All matched files use Prettier code style!`; `Test Files  1 failed | 477 passed (478)`, `Tests  1 failed | 4820 passed (4821)` — упал только `samo-prices.spec.ts › a large answer › is read within a few tens of milliseconds` (1946ms); этот файл отдельно — `Tests  62 passed (62)`. `pnpm build` — код 0 (`check-no-eval: 42 chunks load without new Function()`). `vitest list` — 3 814 (было 3 802).

- [ ] **Step 3: Сверка файлов с планом**

Run: `node .superpowers/stage3-wip/plan-tools/check-files.mjs docs/superpowers/plans/2026-11-12-stage-9/05b-flight-choice.md .`

Expected: файлов «Создайте/Замените содержимое» в плане нет — правки построчные (`edit`), сверять нечего; код 0. Инструменты плана лежат в основной копии (`.superpowers/` не в git): из рабочей копии — `node ../../.superpowers/stage3-wip/plan-tools/check-files.mjs …`. Настоящий вывод: `0 files, 0 problem(s)`, код 0.

- [ ] **Step 4: Коммит плана и документов**

```bash
git add docs/discovery/06-samo-api-reference.md docs/superpowers/plans/2026-11-12-stage-9/README.md docs/superpowers/plans/2026-11-12-stage-9/05b-flight-choice.md
git commit -q -m "docs: stage 9 part 5b — the flight there by listTime and the flights of a day as options

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
git log --oneline -1 | cut -c1-7
```

Настоящий вывод: хеш — в отчёте автора (коммит с самим планом в план не вписать).

---

### Task 5: Живая проверка после выкладки (координатор)

- [ ] **Step 1: Проба.** `supplier-probe --contents 5` Kompas на Алматы — Вьетнам и Алматы — Египет: `thereOptions`/`backOptions` — числа, `failed` 0.
- [ ] **Step 2: Тестовый чат.** Алматы — Фукуок, вылет 22.12, строка с `listTime` `00:05`: `get_offer_details` называет `VSV 5316`; Алматы — Шарм-эль-Шейх: два рейса туда вариантами, модель не выбирает.
- [ ] **Step 3: `ai-eval` ru-68** живой моделью.
- [ ] **Step 4: Окно тура в админке** глазами: строка «один из вариантов ниже …» над вариантами.
