# Этап 10, часть 9. Рейс без мест и бюджет до поиска — Implementation Plan

> **For agentic workers:** порядок работы — только `docs/superpowers/PROCESS.md` (облегчённый порядок 2026-11-18: часть меняет то, что бот говорит о наличии и какие варианты предлагает, — после автора одна итоговая проверка (opus) и одно исправление). План применяется автором один раз к рабочей ветке; эта ветка и сливается. Повторно план не применять.

**Основа.** `main` `45073fd`. Рабочая ветка `stage-10-part-9` (рабочее дерево `.worktrees/s10p9`). Миграций нет.

**Goal:** две задачи владельца 2026-11-18 (`.claude/tasks/task.md`): (А) бот говорит «туров не нашлось», когда туры есть, но на рейсе нет мест, — теперь называет причину, ближайшие даты с местами и вторым предложением другой город; (Б) бот спрашивает бюджет до поиска; (В) модель не пересказывает клиенту, что список придёт отдельным сообщением.

**Architecture.**
- А. Поиск AI вернул ноль, поставщик ответил без сбоя, вылет из города клиента и не «на Новый год» — `search_tours` тем же ходом и одновременно: (1) `SearchService.emptyLook` — у каждого поставщика, ответившего `ok`, из запаса `search.maxRequestsPerSearch` этого поиска: тот же запрос с `FREIGHT=0` (`SupplierSearchQuery.withoutSeats`) — даты вылета туров, у которых на рейсе нет мест (`freights.econom` `in`/`out` = `N`, `flightThere`/`flightBack` = `no`), с теми же звёздами и бюджетом; и один запрос окна «неделя до (не раньше завтра) — месяц после» (`nearestWindow`) — самая дешёвая цена каждой даты с местами, 3 ближайшие к датам клиента (`nearestDates`); общий предел `EMPTY_LOOK_MS` 8 с; сбой запроса — без его сведений; результат хранится `search.cacheMinutes` в памяти процесса (ключ — `queryHash`); (2) первый город `other_departures` (`search.fallbackDepartures`, продаёт по каталогу) — обычный поиск AI оттуда тем же `searchFor` (тот же ключ кэша, что у поиска модели потом), есть варианты — `other_departure_found` (город и цена «от»). Модели: `no_flight_seats` (даты), `nearest_dates` (`check_in`, `nights`, `price_from` — с валютой), `other_departure_found`. Статус остаётся `nothing_found`, туры без мест не показываются.
- Б. Правило `AI_RULES` о поиске: ночи не обязательны (6–8), бюджет на всех спросить до поиска вместе с недостающими данными; «не знаю»/«любой»/нет ответа — без бюджета, второй раз не спрашивать; для `find_hotel_tours` и `suggest_destinations` не спрашивать; о звёздах — по-прежнему нет. Описание `search_tours` и полей бюджета — так же.
- В. `LIST_SENT`, правило о списке и `customer_gets_list`: «клиент получит сразу после твоего ответа — о том, что список придёт отдельно, клиенту не пиши».

**Tech Stack:** NestJS, Vitest 5, Postgres (интеграционные тесты), поддельный сервер SAMO. Новых зависимостей нет.

**Откуда взят код плана.** Текст написан сразу с полным кодом; код отдельно не собирался. План применён один раз (`step-script.mjs`), коммит на задачу; выводы ниже — из этого прогона.

## Решения части

| Что | Значение | Почему |
| --- | --- | --- |
| Когда смотреть причину | `total === 0`, `partial: false`, вылет не перенесён в другой город, не `new_year` | Задание: «поставщик ответил без сбоя»; Новый год ищется своими окнами |
| Запросов на пустой поиск | По 2 на поставщика, ответившего `ok` (`FREIGHT=0` и окно ближайших дат), не больше остатка `search.maxRequestsPerSearch` этого поиска; сначала `FREIGHT=0`, потом окно, поставщики по порядку плана | «Минимум запросов», запас поиска |
| Окно ближайших дат | `[max(завтра, from − 7), min(to + 30, предел 18 месяцев)]` одним запросом; длиннее 45 дней (клиент дал месяц) — только `[to + 1, to + 30]` | Решение владельца; Kompas отвечает на 30 дней, 90 — отказ (`search-plan.ts`) |
| Какие даты ближайшие | Цены страницы окна (100 самых дешёвых), самая дешёвая каждой даты, 3 ближайшие к датам клиента, по порядку дат | Один запрос; страница отсортирована по цене — даты, которых в ней нет, не видны (принято) |
| Отказ «слишком широко» на окне | Без повтора, без поля | Бережно к поставщику |
| Кэш | В памяти процесса, `search.cacheMinutes`; со сбоем запроса — не хранится | «Кешируется как обычный поиск» без миграции |
| Другой город | Обычный поиск AI оттуда (`searchFor`, тот же ключ кэша): клиент согласится — второй поиск модели из кэша | Требование «варианты из Алматы»; признак наличия по каталогу (`other_departures`) остаётся |
| Бюджет: валюта | Описание `budget_currency`: не названа — понять по сумме (сомы или доллары), неясно — спросить | Пункт 3 раздела владельца |
| Сценарии, где поиск ждали сразу | К первому сообщению клиента добавлено «Бюджет пока не знаем.» (`ru-48` — «Бюджет любой.»; `en-` — «Budget: not sure yet.») | Меньшее изменение: один шаг, поиск без бюджета по решению владельца |
| Новые сценарии | `ru-97-no-seats`, `ru-98-empty-almaty`, `ru-99-budget-asked`, `ru-100-budget-named`, `ru-101-budget-unknown`; предел 120, номер — 2–3 цифры | Задание |

## Global Constraints

1. Миграций нет; `system.sales` не меняется (умолчания в коде нет — только миграции 0050/0051; противоречащие фразы — в итогах).
2. Туры без мест на рейсе клиенту не показываются и «под запрос» не предлагаются (`isSellable` не меняется).
3. `AI_RULES` + описания инструментов — не больше +500 знаков.
4. Полный `pnpm check` не запускается (решение владельца 2026-11-19 — его делает CI): типы всех пакетов, eslint и prettier по изменённым файлам, затронутые тесты по одному файлу, `pnpm build`.

---
### Task 1: SAMO: запрос с турами без мест на рейсе (`FREIGHT=0`)

**Files:**
- Modify: `apps/api/src/suppliers/travel-supplier.ts`, `apps/api/src/suppliers/samo/samo-prices.ts`, `apps/api/src/suppliers/samo/samo-prices.spec.ts`

- [ ] **Step 1: Тест и код**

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

edit('apps/api/src/suppliers/samo/samo-prices.spec.ts', [
    ("""  it('asks for the hotels of a query, the cheapest price of each, when asked so (stage 10, part 2)', () => {""",
"""  it('asks for the tours whose flight is full too only when asked so (stage 10, part 9)', () => {
    expect(searchParams(QUERY, 1, '2')).toMatchObject({ FREIGHT: 1, FILTER: 1 });
    expect(searchParams({ ...QUERY, withoutSeats: true }, 1, '2')).toMatchObject({
      FREIGHT: 0,
      FILTER: 1,
    });
    expect(searchParams({ ...QUERY, withoutSeats: false }, 1, '2')).toMatchObject({ FREIGHT: 1 });
  });

  it('asks for the hotels of a query, the cheapest price of each, when asked so (stage 10, part 2)', () => {"""),
])

edit('apps/api/src/suppliers/travel-supplier.ts', [
    ("""  cheapestOfHotel?: boolean;
""",
"""  cheapestOfHotel?: boolean;
  /**
   * The tours whose flight has no seats left too (SAMO: `FREIGHT=0`; stage 10, part 9): the AI's
   * empty search asks once why it is empty. Such an offer is never sold or shown (`isSellable`).
   */
  withoutSeats?: boolean;
"""),
])

edit('apps/api/src/suppliers/samo/samo-prices.ts', [
    ("""/** The flags as request parameters: `1`/`0`, as the flag codec encodes them. */
function flagParams(): Record<string, number> {
  return Object.fromEntries(
    Object.entries(SAMO_PRICE_FLAGS).map(([name, on]) => [name, Number(z.encode(samoBoolean, on))]),
  );
}""",
"""/**
 * The flags as request parameters: `1`/`0`, as the flag codec encodes them; `withoutSeats` —
 * `FREIGHT=0`, the tours whose flight is full too (stage 10, part 9).
 */
function flagParams(withoutSeats = false): Record<string, number> {
  const flags = withoutSeats ? { ...SAMO_PRICE_FLAGS, FREIGHT: false } : SAMO_PRICE_FLAGS;
  return Object.fromEntries(
    Object.entries(flags).map(([name, on]) => [name, Number(z.encode(samoBoolean, on))]),
  );
}"""),
    ("""    ...(hotels.length > 0 ? { HOTELS: hotels.join(',') } : {}),
    ...flagParams(),""",
"""    ...(hotels.length > 0 ? { HOTELS: hotels.join(',') } : {}),
    ...flagParams(query.withoutSeats === true),"""),
])
print('edited')
PY
pnpm exec prettier --write apps/api/src/suppliers/travel-supplier.ts apps/api/src/suppliers/samo/samo-prices.ts apps/api/src/suppliers/samo/samo-prices.spec.ts > /dev/null
```

Expected: `edited`. Настоящий вывод: `edited`.

- [ ] **Step 2: Проверить**

Run: `pnpm --filter @amin/api exec vitest run src/suppliers/samo/samo-prices.spec.ts -t "parameters of a price request" 2>&1 | grep -E "Tests |FAIL" | head -5`

Expected: PASS. Настоящий вывод: см. итоги части.

- [ ] **Step 3: Коммит**

```bash
git add apps/api/src/suppliers
git commit -q -m "feat(search): a SAMO price request may ask for the tours whose flight is full too (FREIGHT=0)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---
### Task 2: Причина пустого поиска и ближайшие даты с местами (`SearchService.emptyLook`)

**Files:**
- Create: `apps/api/src/search/empty-look.ts`, `apps/api/src/search/empty-look.spec.ts`
- Modify: `apps/api/src/search/search.service.ts`, `apps/api/test/search-agency.int-spec.ts`

- [ ] **Step 1: Чистые функции и их тест**

Создайте `apps/api/src/search/empty-look.ts`:

```ts
import { daysBetween } from '@amin/contracts';
import type { SupplierOffer } from '../suppliers/travel-supplier.js';
import { addDays, type DateWindow } from './search-plan.js';

/*
 * Why the AI's search found nothing, and the nearest departures with seats (stage 10, part 9: the
 * owner's case of 2026-11-18 — Hainan from Bishkek on the 30th of December, the flight full, the
 * next with seats on the 6th of January). Pure functions; SearchService.emptyLook asks.
 */

/** The nearest dates with seats the model is told at most. */
export const NEAREST_DATES_MAX = 3;
/** The days before the customer's dates the nearest are looked for (the owner, 2026-11-18). */
export const NEAREST_DAYS_BEFORE = 7;
/** The days after the customer's dates the nearest are looked for (the owner, 2026-11-18). */
export const NEAREST_DAYS_AFTER = 30;
/**
 * The longest window of the one request of the nearest dates: Kompas answers 30 days and refuses 90
 * (search-plan.ts). Longer (the customer gave a month) — the days after only.
 */
export const NEAREST_WINDOW_MAX_DAYS = 45;
/** How long the requests of an empty search wait at most, all at once. */
export const EMPTY_LOOK_MS = 8_000;

/** A departure with seats near the customer's dates: its cheapest price. */
export interface NearestDate {
  checkIn: string;
  nights: number;
  price: number;
  currency: string;
  priceKgs: number | null;
}

/** What an empty search was looked into: the dates whose flight is full, the nearest with seats. */
export interface EmptyLook {
  noSeats: string[];
  nearest: NearestDate[];
}

/**
 * The window of the nearest dates: a week before the customer's (not before tomorrow) to a month
 * after (not beyond `lastDay`); longer than NEAREST_WINDOW_MAX_DAYS — the month after only; none
 * when nothing is left of it beside the customer's dates.
 */
export function nearestWindow(
  dates: DateWindow,
  today: string,
  lastDay: string,
): DateWindow | undefined {
  const tomorrow = addDays(today, 1);
  const before = addDays(dates.from, -NEAREST_DAYS_BEFORE);
  const from = before > tomorrow ? before : tomorrow;
  const after = addDays(dates.to, NEAREST_DAYS_AFTER);
  const to = after < lastDay ? after : lastDay;
  const start = daysBetween(from, to) + 1 > NEAREST_WINDOW_MAX_DAYS ? addDays(dates.to, 1) : from;
  // Nothing outside the customer's dates: they found nothing already.
  if (start > to || (start >= dates.from && to <= dates.to)) return undefined;
  return { from: start, to };
}

/**
 * The dates of departure of the offers whose flight there or back has no seats, the hotel for sale
 * (no stop-sale, rooms not out): in order, each once.
 */
export function noSeatDates(offers: readonly SupplierOffer[]): string[] {
  const full = offers.filter(
    (offer) =>
      !offer.stopSale &&
      offer.hotelAvailability !== 'no' &&
      (offer.flightThere === 'no' || offer.flightBack === 'no'),
  );
  return [...new Set(full.map((offer) => offer.checkIn))].sort();
}

/**
 * The nearest dates to the customer's of offers that can be sold, `offers` cheapest first: the
 * first (cheapest) of each date outside the customer's, NEAREST_DATES_MAX nearest, in order.
 */
export function nearestDates(offers: readonly NearestDate[], dates: DateWindow): NearestDate[] {
  const best = new Map<string, NearestDate>();
  for (const offer of offers) {
    if (offer.checkIn >= dates.from && offer.checkIn <= dates.to) continue;
    if (!best.has(offer.checkIn)) {
      const { checkIn, nights, price, currency, priceKgs } = offer;
      best.set(checkIn, { checkIn, nights, price, currency, priceKgs });
    }
  }
  const distance = (day: string) =>
    day < dates.from ? daysBetween(day, dates.from) : daysBetween(dates.to, day);
  return [...best.values()]
    .sort(
      (one, other) =>
        distance(one.checkIn) - distance(other.checkIn) ||
        (one.checkIn < other.checkIn ? -1 : 1),
    )
    .slice(0, NEAREST_DATES_MAX)
    .sort((one, other) => (one.checkIn < other.checkIn ? -1 : 1));
}
```

Создайте `apps/api/src/search/empty-look.spec.ts`:

```ts
import { describe, expect, it } from 'vitest';
import type { SupplierOffer } from '../suppliers/travel-supplier.js';
import { type NearestDate, nearestDates, nearestWindow, noSeatDates } from './empty-look.js';

const offer = (checkIn: string, more: Partial<SupplierOffer> = {}): SupplierOffer => ({
  externalId: `0x${checkIn}`,
  hotelExternalId: '1',
  hotelName: 'Yalong Pearl Hotel',
  resortExternalId: '113',
  resortName: 'Sanya',
  room: 'Superior',
  meal: 'BB',
  checkIn,
  nights: 7,
  price: 1_000,
  currency: 'USD',
  hotelAvailability: 'yes',
  flightThere: 'no',
  flightBack: 'no',
  stopSale: false,
  request: {},
  details: {},
  ...more,
});
const near = (checkIn: string, price: number): NearestDate => ({
  checkIn,
  nights: 7,
  price,
  currency: 'USD',
  priceKgs: null,
});

describe('the window of the nearest dates (stage 10, part 9)', () => {
  it('is a week before the dates, not before tomorrow, to a month after', () => {
    expect(
      nearestWindow({ from: '2026-12-30', to: '2026-12-31' }, '2026-11-19', '2028-05-19'),
    ).toEqual({ from: '2026-12-23', to: '2027-01-30' });
    expect(
      nearestWindow({ from: '2026-11-22', to: '2026-11-25' }, '2026-11-19', '2028-05-19'),
    ).toEqual({ from: '2026-11-20', to: '2026-12-25' });
  });

  it('is the month after only for a long window, and none past the last day', () => {
    expect(
      nearestWindow({ from: '2027-01-01', to: '2027-01-31' }, '2026-11-19', '2028-05-19'),
    ).toEqual({ from: '2027-02-01', to: '2027-03-02' });
    expect(
      nearestWindow({ from: '2028-04-20', to: '2028-05-19' }, '2026-11-19', '2028-05-19'),
    ).toEqual({ from: '2028-04-13', to: '2028-05-19' });
    expect(
      nearestWindow({ from: '2028-05-19', to: '2028-05-19' }, '2028-05-18', '2028-05-19'),
    ).toBeUndefined();
  });
});

describe('what an empty search was looked into (stage 10, part 9)', () => {
  it('takes the dates whose flight there or back is full, the hotel for sale', () => {
    expect(
      noSeatDates([
        offer('2026-12-31'),
        offer('2026-12-30', { flightThere: 'yes' }),
        offer('2026-12-30'),
        offer('2026-12-29', { flightThere: 'yes', flightBack: 'yes' }),
        offer('2026-12-28', { stopSale: true }),
        offer('2026-12-27', { hotelAvailability: 'no' }),
      ]),
    ).toEqual(['2026-12-30', '2026-12-31']);
  });

  it('gives the cheapest of each date, the three nearest to the dates, in order', () => {
    const dates = { from: '2026-12-30', to: '2026-12-31' };
    const found = nearestDates(
      [
        near('2027-01-06', 900),
        near('2026-12-24', 950),
        near('2027-01-06', 1_000),
        near('2027-01-20', 1_100),
        near('2026-12-30', 1_200),
        near('2027-01-02', 1_300),
      ],
      dates,
    );

    expect(found.map((one) => [one.checkIn, one.price])).toEqual([
      ['2026-12-24', 950],
      ['2027-01-02', 1_300],
      ['2027-01-06', 900],
    ]);
    expect(nearestDates([], dates)).toEqual([]);
  });
});
```

Run: `pnpm --filter @amin/api exec vitest run src/search/empty-look.spec.ts 2>&1 | grep -E "Tests |FAIL" | head -5`

Expected: PASS. Настоящий вывод: см. итоги части.

- [ ] **Step 2: Падающий интеграционный тест `emptyLook`**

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

edit('apps/api/test/search-agency.int-spec.ts', [
    ("""  it('asks nothing apart when the page of the window has every agency hotel already', async () => {""",
"""  it('looks into an empty search: the dates whose flight is full, the nearest with seats (stage 10, part 9)', async () => {
    const query = queryOn(120);
    const from = daysFromToday(113);
    // SAMO's dates: `YYYYMMDD`.
    const samo = (day: string) => day.replaceAll('-', '');
    kompasFake.reply('SearchTour_PRICES', (params) =>
      params['FREIGHT'] === '0'
        ? pricesAnswer(params, [
            {
              ...PAGE[0]!,
              fields: { freights: { econom: { in: 'N', out: 'N' } } },
            },
          ])
        : params['CHECKIN_BEG'] === samo(from)
          ? pricesAnswer(params, PAGE)
          : pricesAnswer(params, []),
    );
    const found = await search(query);
    expect(found.total).toBe(0);
    const before = priceRequests(kompasFake).length;

    const look = await serviceWith().emptyLook(query, found.suppliers);

    expect(look.noSeats).toEqual([query.checkIn.from]);
    expect(look.nearest).toEqual([
      { checkIn: from, nights: 7, price: 300, currency: 'USD', priceKgs: 26_250 },
    ]);
    const asked = priceRequests(kompasFake)
      .slice(before)
      .map((request) => request.params);
    // One request with the full flights, one of the nearest window — a week before to a month after.
    expect(asked).toHaveLength(2);
    expect(asked.find((params) => params['FREIGHT'] === '0')).toMatchObject({
      CHECKIN_BEG: samo(query.checkIn.from),
      CHECKIN_END: samo(query.checkIn.to),
      FILTER: '1',
    });
    expect(asked.find((params) => params['FREIGHT'] === '1')).toMatchObject({
      CHECKIN_BEG: samo(from),
      CHECKIN_END: samo(daysFromToday(156)),
    });
  });

  it('asks nothing for an empty search beyond its limit of requests, and keeps what it found for the cache', async () => {
    const query = queryOn(130);
    kompasFake.reply('SearchTour_PRICES', (params) => pricesAnswer(params, []));
    const found = await search(query);
    const before = priceRequests(kompasFake).length + priceRequests(crystalFake).length;
    const asked = () =>
      priceRequests(kompasFake).length + priceRequests(crystalFake).length - before;

    // The search spent both of its requests: nothing is left.
    expect(
      await serviceWith({ 'search.maxRequestsPerSearch': 2 }).emptyLook(query, found.suppliers),
    ).toEqual({ noSeats: [], nearest: [] });
    expect(asked()).toBe(0);

    const cached = serviceWith({ 'search.cacheMinutes': 5 });
    await cached.emptyLook(query, found.suppliers);
    const first = asked();
    await cached.emptyLook(query, found.suppliers);
    expect(first).toBe(4);
    expect(asked()).toBe(first);
  });

  it('asks nothing apart when the page of the window has every agency hotel already', async () => {"""),
])
print('edited')
PY
pnpm exec prettier --write apps/api/test/search-agency.int-spec.ts > /dev/null
pnpm --filter @amin/api exec vitest run test/search-agency.int-spec.ts 2>&1 | grep -E "Tests |FAIL|error TS" | head -6
```

Expected: FAIL — `emptyLook` нет. Настоящий вывод: см. итоги части.

- [ ] **Step 3: `emptyLook` в `SearchService`**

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
    ("""import { isBlockTour } from '../destinations/destination-calendar.js';
""",
"""import { isBlockTour } from '../destinations/destination-calendar.js';
import {
  EMPTY_LOOK_MS,
  type EmptyLook,
  type NearestDate,
  nearestDates,
  nearestWindow,
  noSeatDates,
} from './empty-look.js';
"""),
    ("""  ) {}

  /** The lowest price of each date of the departure of a search (part 5i). */""",
"""  ) {}

  /** What empty searches were looked into (stage 10, part 9), by their request, for the cache. */
  readonly #looks = new Map<string, { at: number; look: EmptyLook }>();

  /** The lowest price of each date of the departure of a search (part 5i). */"""),
    ("""  /** Page `page` of a search's offers; undefined when there is no such search. */""",
"""  /**
   * Why the AI's search `query` found nothing, and the nearest departures with seats (stage 10, part
   * 9: empty-look.ts). Asked only of the suppliers that answered the search without a failure
   * (`searched` — its statuses), within what is left of its limit of requests, at once and for
   * EMPTY_LOOK_MS at most: the same request with the tours whose flight is full (`withoutSeats`,
   * SAMO `FREIGHT=0`) — the dates of those, with the stars and the budget of the search, whose
   * flight has no seats; then the window of the nearest dates (nearestWindow) — the cheapest of each
   * date that can be sold, the nearest three. A supplier first, its full flights before its window.
   * A request failed, refused or not sent tells nothing. Kept for `search.cacheMinutes`, as a
   * search is, unless a request failed.
   */
  async emptyLook(
    query: SearchQuery,
    searched: readonly SearchSupplierStatus[],
  ): Promise<EmptyLook> {
    const none: EmptyLook = { noSeats: [], nearest: [] };
    const [limit, cacheMinutes, rates] = await Promise.all([
      this.settings.get('search.maxRequestsPerSearch'),
      this.settings.get('search.cacheMinutes'),
      this.settings.get('business.kgsRates'),
    ]);
    const key = queryHash(query);
    const now = Date.now();
    for (const [old, kept] of this.#looks) {
      if (now - kept.at >= cacheMinutes * 60_000) this.#looks.delete(old);
    }
    const kept = this.#looks.get(key);
    if (kept !== undefined) return kept.look;
    const answered = new Set(
      searched.filter((one) => one.outcome === 'ok').map((one) => one.supplier),
    );
    let spare = limit - searched.reduce((sum, one) => sum + one.requests, 0);
    if (answered.size === 0 || spare <= 0) return none;
    const match = await this.catalog.match(query, await this.suppliers.searchable());
    if (match.kind !== 'matched') return none;
    const today = dateIn(SEARCH_TIME_ZONE, new Date());
    const near = nearestWindow(query.checkIn, today, addDays(today, SEARCH_MAX_DAYS_AHEAD));
    const deadline = AbortSignal.timeout(Math.min(this.deadlineMs, EMPTY_LOOK_MS));
    const asks: Promise<{
      plan: SupplierPlan;
      full: boolean;
      offers: SupplierOffer[];
      failed: boolean;
    }>[] = [];
    const ask = (plan: SupplierPlan, range: RequestRange, full: boolean) => {
      spare -= 1;
      asks.push(
        this.#request(plan, query, range, deadline, undefined, false, full).then((got) => ({
          plan,
          full,
          offers: got.offers,
          failed: got.error !== undefined,
        })),
      );
    };
    for (const plan of match.plans) {
      if (plan.skipReason !== undefined || !answered.has(plan.supplier.code)) continue;
      if (spare > 0) ask(plan, { checkIn: query.checkIn, nights: query.nights }, true);
      if (near !== undefined && spare > 0) ask(plan, { checkIn: near, nights: query.nights }, false);
    }
    const answers = await Promise.all(asks);
    const full: SupplierOffer[] = [];
    const sellable: OfferRecord[] = [];
    for (const answer of answers) {
      for (const offer of answer.offers) {
        const record = toOfferRecord(offer, answer.plan.supplier.id, query, rates);
        if (answer.full) {
          // The stars and the budget of the search; the flight is what is looked at.
          const seated = { ...offer, flightThere: 'yes', flightBack: 'yes' } as const;
          if (keepsOffer(seated, record, query, rates)) full.push(offer);
        } else if (keepsOffer(offer, record, query, rates)) {
          sellable.push(record);
        }
      }
    }
    sellable.sort(compareOffers);
    const rows: NearestDate[] = sellable.map((record) => ({
      checkIn: record.checkIn,
      nights: record.nights,
      price: record.price,
      currency: record.currency,
      priceKgs: record.priceKgs ?? null,
    }));
    const look: EmptyLook = {
      noSeats: noSeatDates(full),
      nearest: nearestDates(rows, query.checkIn),
    };
    const failed = answers.filter((one) => one.failed).length;
    this.logger.info(
      {
        requests: answers.length,
        failed,
        noSeats: look.noSeats,
        nearest: look.nearest.map((one) => one.checkIn),
      },
      'empty search looked into',
    );
    if (cacheMinutes > 0 && failed === 0 && answers.length > 0) {
      this.#looks.set(key, { at: now, look });
    }
    return look;
  }

  /** Page `page` of a search's offers; undefined when there is no such search. */"""),
    ("""    hotelIds?: readonly string[],
    cheapestOfHotel = false,
  ): Promise<{ offers: SupplierOffer[]; error?: SupplierErrorKind; busy?: boolean }> {""",
"""    hotelIds?: readonly string[],
    cheapestOfHotel = false,
    withoutSeats = false,
  ): Promise<{ offers: SupplierOffer[]; error?: SupplierErrorKind; busy?: boolean }> {"""),
    ("""          ...(cheapestOfHotel ? { cheapestOfHotel: true } : {}),
        },""",
"""          ...(cheapestOfHotel ? { cheapestOfHotel: true } : {}),
          ...(withoutSeats ? { withoutSeats: true } : {}),
        },"""),
])
print('edited')
PY
pnpm exec prettier --write apps/api/src/search/search.service.ts apps/api/src/search/empty-look.ts apps/api/src/search/empty-look.spec.ts > /dev/null
grep -n "^import type { OfferRecord\|OfferRecord" apps/api/src/search/search.service.ts | head -3
```

Expected: `edited`; `OfferRecord` уже импортирован в `search.service.ts` (иначе — добавить к импорту из `./search-store.js`). Настоящий вывод: см. итоги части.

- [ ] **Step 4: Проверить**

Run: `pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && echo types-ok; pnpm --filter @amin/api exec vitest run test/search-agency.int-spec.ts src/search/empty-look.spec.ts 2>&1 | grep -E "Test Files |Tests |FAIL" | head -6`

Expected: `types-ok`, PASS. Настоящий вывод: см. итоги части.

- [ ] **Step 5: Коммит**

```bash
git add apps/api/src/search apps/api/test/search-agency.int-spec.ts
git commit -q -m "feat(search): why an empty AI search is empty — the dates whose flight is full and the nearest with seats

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---
### Task 3: `search_tours`: `no_flight_seats`, `nearest_dates`, `other_departure_found`

**Files:**
- Create: `apps/api/src/ai/ai-empty-search.spec.ts`
- Modify: `apps/api/src/ai/ai-tools.ts`

- [ ] **Step 1: Падающий тест**

Создайте `apps/api/src/ai/ai-empty-search.spec.ts`:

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
import type { EmptyLook } from '../search/empty-look.js';
import { AI_RULES } from './ai-context.js';
import { formatMoney } from './ai-format.js';
import { AiTools } from './ai-tools.js';

/*
 * An empty search from the customer's city (stage 10, part 9: the owner's case of 2026-11-18):
 * search_tours tells the model why, the nearest dates with seats and the other city that has tours.
 */

const unused = () => Promise.reject(new Error('not used by this test'));
const settings = {
  get: (key: SettingKey) => Promise.resolve(settingDefinition(key).default),
} as never;
const CONTEXT = { conversationId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d12' };

const status = (outcome: SearchSupplierStatus['outcome']): SearchSupplierStatus => ({
  supplier: 'kompas',
  name: 'Kompas',
  outcome,
  requests: 2,
  offers: 0,
  narrowed: false,
  error: outcome === 'ok' ? null : 'timeout',
  busy: false,
  skipReason: null,
});
const OFFER: OfferSummary = {
  id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f01',
  supplier: 'kompas',
  hotel: 'Yalong Pearl Hotel',
  resort: 'Санья',
  stars: 4,
  category: '4*',
  room: 'Superior',
  meal: 'BB',
  checkIn: '2026-12-30',
  nights: 7,
  adults: 2,
  childrenAges: [],
  price: 1_266,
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
const resultsOf = (offers: OfferSummary[], partial = false): SearchResults => ({
  kind: 'results',
  searchId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f00',
  partial,
  cached: false,
  searchedAt: '2026-10-14T05:00:00.000Z',
  suppliers: [status('ok')],
  total: offers.length,
  offers,
});
const LOOK: EmptyLook = {
  noSeats: ['2026-12-30'],
  nearest: [
    { checkIn: '2027-01-06', nights: 7, price: 1_187, currency: 'USD', priceKgs: null },
  ],
};

/** The tools over a search that finds `bishkek` from Bishkek and `almaty` from Almaty. */
function toolsWith(
  bishkek: SearchResults,
  almaty: SearchResults | undefined,
  look: EmptyLook | 'throws' | undefined,
) {
  const searched: SearchQuery[] = [];
  const looked: { query: SearchQuery; suppliers: readonly SearchSupplierStatus[] }[] = [];
  const tools = new AiTools(
    {
      search: (query) => {
        searched.push(query);
        return Promise.resolve(query.departure === 'Бишкек' ? bishkek : (almaty ?? bishkek));
      },
      departuresTo: () => Promise.resolve(['Бишкек', 'Алматы']),
      ...(look === undefined
        ? {}
        : {
            emptyLook: (query: SearchQuery, suppliers: readonly SearchSupplierStatus[]) => {
              looked.push({ query, suppliers });
              return look === 'throws' ? Promise.reject(new Error('db')) : Promise.resolve(look);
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
  return { tools, searched, looked };
}

const HAINAN = JSON.stringify({
  departure: null,
  country: 'Китай',
  resorts: [],
  check_in_from: '2026-12-30',
  check_in_to: '2026-12-31',
  nights_from: 7,
  nights_to: 7,
  adults: 1,
  children_ages: [4],
  meals: [],
  stars: [],
  budget_max: null,
  budget_currency: null,
  destination: 'Хайнань',
  direction: null,
  new_year: false,
  cheaper: false,
});

describe('an empty search from the customer’s city (stage 10, part 9)', () => {
  it('tells why, the nearest dates with seats and the other city that has tours', async () => {
    const { tools, searched, looked } = toolsWith(resultsOf([]), resultsOf([OFFER]), LOOK);

    const result = await tools.call('search_tours', HAINAN, CONTEXT);

    expect(result.output['status']).toBe('nothing_found');
    expect(result.output['no_flight_seats']).toEqual(['2026-12-30']);
    expect(result.output['nearest_dates']).toEqual([
      { check_in: '2027-01-06', nights: 7, price_from: formatMoney(1_187, 'USD') },
    ]);
    expect(result.output['other_departure_found']).toEqual({
      city: 'Алматы',
      price_from: formatMoney(1_266, 'USD'),
    });
    expect(result.output['other_departures']).toEqual(['Алматы']);
    expect(searched.map((query) => query.departure)).toEqual(['Бишкек', 'Бишкек', 'Алматы']);
    // The stars widened found nothing either: the request looked into has none.
    expect(looked).toHaveLength(1);
    expect(looked[0]!.query).toMatchObject({ departure: 'Бишкек', stars: [] });
    expect(looked[0]!.suppliers).toEqual([status('ok')]);
  });

  it('tells nothing of them when the other city has nothing too, the look tells nothing or fails', async () => {
    const empty = { noSeats: [], nearest: [] };
    for (const look of [empty, 'throws', undefined] as const) {
      const { tools } = toolsWith(resultsOf([]), resultsOf([]), look);

      const result = await tools.call('search_tours', HAINAN, CONTEXT);

      expect(result.output['status']).toBe('nothing_found');
      expect(result.output).not.toHaveProperty('no_flight_seats');
      expect(result.output).not.toHaveProperty('nearest_dates');
      expect(result.output).not.toHaveProperty('other_departure_found');
    }
  });

  it('looks into nothing when the search found tours or the supplier did not answer in full', async () => {
    const found = toolsWith(resultsOf([OFFER]), undefined, LOOK);
    const partial = toolsWith(resultsOf([], true), undefined, LOOK);

    await found.tools.call('search_tours', HAINAN, CONTEXT);
    const result = await partial.tools.call('search_tours', HAINAN, CONTEXT);

    expect(found.looked).toEqual([]);
    expect(partial.looked).toEqual([]);
    expect(found.searched.map((query) => query.departure)).toEqual(['Бишкек']);
    expect(partial.searched.map((query) => query.departure)).toEqual(['Бишкек', 'Бишкек']);
    expect(result.output).not.toHaveProperty('other_departure_found');
  });

  it('tells the model of them in the description and in the rules', () => {
    const { tools } = toolsWith(resultsOf([]), undefined, LOOK);
    const description = tools.definitions.find((one) => one.name === 'search_tours')!.description;

    expect(description).toContain(
      'no_flight_seats — даты вылета, на которые туры есть, но мест на рейсе нет (их не показывай и под запрос не предлагай)',
    );
    expect(description).toContain('nearest_dates — ближайшие вылеты с местами из того же города');
    expect(description).toContain('other_departure_found — город из other_departures');
    expect(AI_RULES).toContain('no_flight_seats — «на рейс <дата> мест уже нет», не «туров не нашлось»');
    expect(AI_RULES).toContain(
      'только тогда другой город называешь сам — вторым предложением, после nearest_dates',
    );
  });
});
```

Run: `pnpm --filter @amin/api exec vitest run src/ai/ai-empty-search.spec.ts 2>&1 | grep -E "Tests |FAIL" | head -5`

Expected: FAIL — полей нет. Настоящий вывод: см. итоги части.

- [ ] **Step 2: Код `search_tours`**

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
    ("""      Partial<Pick<SearchService, 'datePrices' | 'departuresTo' | 'aiList' | 'countriesOfPlace'>>,""",
"""      Partial<
        Pick<
          SearchService,
          'datePrices' | 'departuresTo' | 'aiList' | 'countriesOfPlace' | 'emptyLook'
        >
      >,"""),
    ("""  /**
   * The cities of `search.fallbackDepartures` other than `departure` that a supplier switched on""",
"""  /**
   * What the model is told of an empty search from the customer's city (stage 10, part 9: the
   * owner's case of 2026-11-18), looked into at once: the dates whose flight is full and the nearest
   * with seats (SearchService.emptyLook), and the first other city of the setting that sells the
   * direction (`other`) searched as the model would search it — the same key of the cache, so its
   * search from there, the customer agreed, is the cache's. A failure of either — nothing of it.
   */
  async #emptyWhy(
    query: SearchQuery,
    suppliers: Extract<AiSearchResponse, { kind: 'results' }>['suppliers'],
    other: string | undefined,
    searchFor: (wanted: SearchQuery) => Promise<AiSearchResponse>,
  ): Promise<Record<string, unknown>> {
    const emptyLook = this.search.emptyLook?.bind(this.search);
    const [look, elsewhere] = await Promise.all([
      emptyLook === undefined ? undefined : emptyLook(query, suppliers).catch(() => undefined),
      other === undefined
        ? undefined
        : searchFor({ ...query, departure: other }).catch(() => undefined),
    ]);
    const found =
      elsewhere?.kind === 'results' && elsewhere.total > 0 && !allFailed(elsewhere)
        ? elsewhere
        : undefined;
    const cheapest = [...(found?.offers ?? [])].sort(
      (one, two) => (one.priceKgs ?? one.price) - (two.priceKgs ?? two.price),
    )[0];
    return {
      ...(look === undefined || look.noSeats.length === 0 ? {} : { no_flight_seats: look.noSeats }),
      ...(look === undefined || look.nearest.length === 0
        ? {}
        : {
            nearest_dates: look.nearest.map((one) => ({
              check_in: one.checkIn,
              nights: one.nights,
              price_from: formatMoney(one.price, one.currency),
            })),
          }),
      ...(found === undefined || other === undefined
        ? {}
        : {
            other_departure_found: {
              city: plain(other, SEARCH_NAME_MAX_LENGTH),
              ...(cheapest === undefined
                ? {}
                : { price_from: formatMoney(cheapest.price, cheapest.currency) }),
            },
          }),
    };
  }

  /**
   * The cities of `search.fallbackDepartures` other than `departure` that a supplier switched on"""),
    ("""        const withStars = async (wanted: SearchQuery) => {
          const got = await searchFor(wanted);
          if (
            wanted.stars.length > 0 &&
            wanted.stars.length < 5 &&
            got.kind === 'results' &&
            got.total === 0 &&
            !allFailed(got)
          ) {
            const wider = await searchFor({ ...wanted, stars: [] });
            // Nothing without the stars either: nothing_found, no stars to tell of.
            return { got: wider, any: wider.kind === 'results' && wider.total > 0 };
          }
          return { got, any: false };
        };
        let found: AiSearchResponse;
        let anyStars: boolean;""",
"""        const withStars = async (wanted: SearchQuery) => {
          const got = await searchFor(wanted);
          if (
            wanted.stars.length > 0 &&
            wanted.stars.length < 5 &&
            got.kind === 'results' &&
            got.total === 0 &&
            !allFailed(got)
          ) {
            const asked = { ...wanted, stars: [] };
            const wider = await searchFor(asked);
            // Nothing without the stars either: nothing_found, no stars to tell of.
            return { got: wider, any: wider.kind === 'results' && wider.total > 0, asked };
          }
          return { got, any: false, asked: wanted };
        };
        let found: AiSearchResponse;
        let anyStars: boolean;
        // The request of the results (stage 10, part 9): the stars widened, it has none.
        let asked: SearchQuery;"""),
    ("""          ({ got: found, any: anyStars } = await withStars(query.data));""",
"""          ({ got: found, any: anyStars, asked } = await withStars(query.data));"""),
    ("""                ({ got: found, any: anyStars } = again);""",
"""                ({ got: found, any: anyStars, asked } = again);"""),
    ("""        const head = {
          status: found.total === 0 ? 'nothing_found' : 'found',""",
"""        // Nothing from the customer's city on the dates (stage 10, part 9): why, the nearest dates
        // with seats, the other city that has tours — not for the New Year (its own windows).
        const empty =
          found.total === 0 && !found.partial && moved === undefined && !input.new_year
            ? await this.#emptyWhy(asked, found.suppliers, others[0], searchFor)
            : {};
        const head = {
          status: found.total === 0 ? 'nothing_found' : 'found',"""),
    ("""          ...(others.length === 0
            ? {}
            : { other_departures: others.map((city) => plain(city, SEARCH_NAME_MAX_LENGTH)) }),
        };
        // No list: the customer chooses the direction of the country first (stage 10, part 3).""",
"""          ...(others.length === 0
            ? {}
            : { other_departures: others.map((city) => plain(city, SEARCH_NAME_MAX_LENGTH)) }),
          ...empty,
        };
        // No list: the customer chooses the direction of the country first (stage 10, part 3)."""),
    (""" поиск оттуда — те же country и destination, что в этом поиске. lost_days""",
""" поиск оттуда — те же country и destination, что в этом поиске. nothing_found: no_flight_seats — даты вылета, на которые туры есть, но мест на рейсе нет (их не показывай и под запрос не предлагай); nearest_dates — ближайшие вылеты с местами из того же города; other_departure_found — город из other_departures с турами на эти даты и цена от. lost_days"""),
])
print('edited')
PY
pnpm exec prettier --write apps/api/src/ai/ai-tools.ts apps/api/src/ai/ai-empty-search.spec.ts > /dev/null
```

Expected: `edited`. Настоящий вывод: см. итоги части.

- [ ] **Step 3: Проверить** — после задачи 4 (тест правил в этом файле ждёт её текст).

Run: `pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && echo types-ok; pnpm --filter @amin/api exec vitest run src/ai/ai-empty-search.spec.ts src/ai/ai-list-flights.spec.ts 2>&1 | grep -E "Test Files |Tests |FAIL|✗|×" | head -8`

Expected: `types-ok`; падает только тест правил (`tells the model of them in the description and in the rules`) — до задачи 4. Настоящий вывод: см. итоги части.

- [ ] **Step 4: Коммит**

```bash
git add apps/api/src/ai/ai-tools.ts apps/api/src/ai/ai-empty-search.spec.ts
git commit -q -m "feat(ai): search_tours tells why it found nothing — no seats on the flight, the nearest dates, the other city

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---
### Task 4: Правила: бюджет до поиска, рейс без мест, список «придёт отдельно»

**Files:**
- Modify: `apps/api/src/ai/ai-context.ts`, `apps/api/src/ai/ai-tools.ts`, `apps/api/src/ai/ai-context.spec.ts`, `apps/api/src/ai/ai-tools.spec.ts`, `apps/api/src/ai/ai-hotel-variants-tool.spec.ts`, `apps/api/src/ai/ai-list-flights.spec.ts`

- [ ] **Step 1: Тексты и тесты**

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

edit('apps/api/src/ai/ai-context.ts', [
    ("""- Туры ищи только инструментом search_tours — сразу, как только известны страна (или курорт), месяц или даты, число ночей и состав (взрослые и возраст детей); город вылета — Бишкек, если не назван другой. Точных дат не требуй: названный месяц ищи целиком (с 1-го по последнее число), «начало/середину/конец месяца» — окном в 10–15 дней, а уточняй уже по найденному. Если эти четыре вещи известны, до поиска не спрашивай о звёздах и бюджете, кровати ребёнку и номерах — ищи, а другой уровень отелей предложи по найденному. Если поиск не удался или ничего не нашёл, так и скажи и предложи другие даты, ночи или направление.""",
"""- Туры ищи только инструментом search_tours. Нужны страна (или курорт), месяц или даты и состав (взрослые и возраст детей); ночи не названы — 6–8, город вылета — Бишкек, если не назван другой. Точных дат не требуй: названный месяц ищи целиком (с 1-го по последнее число), «начало/середину/конец месяца» — окном в 10–15 дней, а уточняй уже по найденному. Бюджет на всех спроси до поиска в том же сообщении, что и недостающие данные; не хватает только бюджета — один короткий вопрос, потом поиск. «Не знаю», «любой», «покажите варианты» или нет ответа — ищи без бюджета и второй раз не спрашивай; перед find_hotel_tours и suggest_destinations бюджет не спрашивай. До поиска не спрашивай о звёздах, кровати ребёнку и номерах — другой уровень отелей предложи по найденному. Поиск не удался или ничего не нашёл — так и скажи (no_flight_seats — «на рейс <дата> мест уже нет», не «туров не нашлось»), назови nearest_dates или предложи другие даты, ночи, направление и спроси, что смотреть."""),
    ("""из его города ничего не нашлось (nothing_found), а other_departures есть — сразу предложи поискать оттуда (no_route — как сказано в его message).""",
"""из его города на эти даты ничего нет (nothing_found) — только тогда другой город называешь сам — вторым предложением, после nearest_dates: other_departure_found или other_departures (no_route — как сказано в его message)."""),
    ("""Список вариантов клиенту отправляет система отдельным сообщением сразу после твоего ответа (customer_gets_list в ответе search_tours и get_hotel_variants): сам""",
"""Список вариантов клиент получит сразу после твоего ответа (customer_gets_list в ответе search_tours и get_hotel_variants; что он придёт отдельно, не пиши): сам"""),
])

edit('apps/api/src/ai/ai-context.ts', [
    # Said once, in the description of search_tours (stage 10, part 9: the limit of the prompt).
    ("""- В ответе search_tours stars_widened или meal_widened — первой строкой скажи, каких звёзд нет на эти условия или какого питания нет среди найденного, и что показываешь вместо них.
""", ''),
])

edit('apps/api/src/ai/ai-tools.ts', [
    ("""  'Список этих вариантов (даты, что входит, номера №1, №2, …, отели, питание, номер и размещение, цены, ссылки на отели) система отправит клиенту отдельным сообщением сразу после твоего ответа. Сам""",
"""  'Список этих вариантов (даты, что входит, номера №1, №2, …, отели, питание, номер и размещение, цены, ссылки на отели) клиент получит сразу после твоего ответа — о том, что список придёт отдельно, клиенту не пиши. Сам"""),
    ("""Вызывай сразу, как известны страна или курорт, месяц или даты, ночи и состав: даты""",
"""Вызывай, когда известно нужное и клиент ответил о бюджете (правила): даты"""),
    ("""не назвал — ищи 6–8 ночей и не переспрашивай.""",
"""не назвал — 6–8, не переспрашивай."""),
    ("""ссылками на отели система сама отправит клиенту сразу после твоего ответа: что писать — в message.""",
"""ссылками на отели клиент получит сразу после твоего ответа: что писать — в message."""),
    ("""  budget_max: z.number().positive().nullable().describe('Бюджет на всех; null — без бюджета'),
  budget_currency: z
    .enum(BUDGET_CURRENCIES)
    .nullable()
    .describe('Валюта бюджета; null — без бюджета'),""",
"""  budget_max: z
    .number()
    .positive()
    .nullable()
    .describe('Бюджет на всех, если клиент назвал; null — не знает, «любой» или не ответил'),
  budget_currency: z
    .enum(BUDGET_CURRENCIES)
    .nullable()
    .describe('Валюта бюджета; не названа — пойми по сумме (сомы или доллары), неясно — спроси'),"""),
])

edit('apps/api/src/ai/ai-context.spec.ts', [
    ("""    expect(AI_RULES).toContain('Список вариантов клиенту отправляет система');""",
"""    expect(AI_RULES).toContain('Список вариантов клиент получит сразу после твоего ответа');
    // Stage 10, part 9: the live model once wrote «Система отправит список вариантов отдельным
    // сообщением» to the customer.
    expect(AI_RULES).toContain('что он придёт отдельно, не пиши');
    expect(AI_RULES).not.toContain('отправляет система отдельным сообщением');"""),
    ("""    expect(AI_RULES).toContain('до поиска не спрашивай о звёздах и бюджете');""",
"""    // Stage 10, part 9 (the owner, 2026-11-18: «давай бюджет тоже спрашивать»): the budget is asked
    // before the search, with the data missing; the stars are not.
    expect(AI_RULES).toContain('До поиска не спрашивай о звёздах, кровати ребёнку и номерах');
    expect(AI_RULES).toContain(
      'Бюджет на всех спроси до поиска в том же сообщении, что и недостающие данные; не хватает только бюджета — один короткий вопрос, потом поиск.',
    );
    expect(AI_RULES).toContain(
      '«Не знаю», «любой», «покажите варианты» или нет ответа — ищи без бюджета и второй раз не спрашивай; перед find_hotel_tours и suggest_destinations бюджет не спрашивай.',
    );
    expect(AI_RULES).toContain('ночи не названы — 6–8');
    expect(AI_RULES).not.toContain('число ночей и состав');"""),
    ("""    expect(AI_RULES).toContain(
      'до поиска не спрашивай о звёздах и бюджете, кровати ребёнку и номерах',
    );""",
"""    expect(AI_RULES).toContain('До поиска не спрашивай о звёздах, кровати ребёнку и номерах');"""),
])

edit('apps/api/src/ai/ai-context.spec.ts', [
    ("""    expect(AI_RULES).toContain('stars_widened или meal_widened');
    expect(AI_RULES).toContain('какого питания нет среди найденного');""",
"""    // Stage 10, part 9: said once — in the description of search_tours (stars_widened, meal_widened).
    expect(AI_RULES).not.toContain('stars_widened или meal_widened');"""),
])

edit('apps/api/src/ai/ai-tools.spec.ts', [
    ("""    expect(result.output['message']).toContain('система отправит клиенту');""",
"""    expect(result.output['message']).toContain('клиент получит сразу после твоего ответа');
    // Stage 10, part 9: the model is not to tell the customer how the list is sent.
    expect(result.output['message']).toContain('о том, что список придёт отдельно, клиенту не пиши');"""),
])

edit('apps/api/src/ai/ai-hotel-variants-tool.spec.ts', [
    ("""    expect(result.output['message']).toContain('система отправит клиенту');""",
"""    expect(result.output['message']).toContain('клиент получит сразу после твоего ответа');"""),
])

edit('apps/api/src/ai/ai-list-flights.spec.ts', [
    ("""    expect(AI_RULES).toContain(
      'из его города ничего не нашлось (nothing_found), а other_departures есть — сразу предложи поискать оттуда',
    );""",
"""    expect(AI_RULES).toContain(
      'из его города на эти даты ничего нет (nothing_found) — только тогда другой город называешь сам',
    );"""),
])
print('edited')
PY
pnpm exec prettier --write apps/api/src/ai/ai-context.ts apps/api/src/ai/ai-tools.ts apps/api/src/ai/ai-context.spec.ts apps/api/src/ai/ai-tools.spec.ts apps/api/src/ai/ai-hotel-variants-tool.spec.ts apps/api/src/ai/ai-list-flights.spec.ts > /dev/null
```

Expected: `edited`. Настоящий вывод: см. итоги части.

- [ ] **Step 2: Проверить**

Run: `pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && echo types-ok; for f in src/ai/ai-empty-search.spec.ts src/ai/ai-list-flights.spec.ts src/ai/ai-context.spec.ts src/ai/ai-tools.spec.ts src/ai/tool-schema.spec.ts; do pnpm --filter @amin/api exec vitest run $f 2>&1 | grep -E "Tests |FAIL" | head -3; done`

Expected: `types-ok`, все PASS. Настоящий вывод: см. итоги части.

- [ ] **Step 3: Коммит**

```bash
git add apps/api/src/ai
git commit -q -m "feat(ai): the budget is asked before the search, a full flight is named, the list is not said to come apart

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---
### Task 5: `ai-eval`: мир, проверка бюджета, сценарии

**Files:**
- Modify: `apps/api/src/ai/eval/eval-world.ts`, `apps/api/src/ai/eval/eval-checks.ts`, `apps/api/src/ai/eval/eval-checks.spec.ts`, `apps/api/src/ai/eval/eval-scenarios.ts`, `apps/api/src/ai/eval/ai-eval.ts`, `apps/api/src/ai/eval/ai-eval.spec.ts`, `apps/api/src/ai/eval/eval-world.spec.ts`

- [ ] **Step 1: Мир, проверка и сценарии**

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
    ("""  /** The hotels of Turkey of the dialogue besides its own (stage 10, part 4); none — none. */
  moreHotels?: readonly EvalHotel[];
}""",
"""  /** The hotels of Turkey of the dialogue besides its own (stage 10, part 4); none — none. */
  moreHotels?: readonly EvalHotel[];
  /**
   * Nothing is found from this city (stage 10, part 9): `full` — its flight of the dates has no
   * seats and a week after them it has (`emptyLook`); else no reason is known.
   */
  emptyFrom?: { city: string; full: boolean };
}

/** The price of the nearest date with seats of a full flight (stage 10, part 9): nobody could guess it. */
export const EVAL_NEAREST_PRICE = 1_187;"""),
    ("""    const hotels: readonly EvalHotel[] =
      dialogue.supply !== 'found' || (!sameName(query.country, EVAL_COUNTRY) && !elsewhere)""",
"""    // Nothing from the city of the dialogue's `emptyFrom` (stage 10, part 9).
    const emptyHere =
      dialogue.more.emptyFrom !== undefined &&
      sameLoosely(dialogue.more.emptyFrom.city, query.departure);
    const hotels: readonly EvalHotel[] =
      dialogue.supply !== 'found' ||
      emptyHere ||
      (!sameName(query.country, EVAL_COUNTRY) && !elsewhere)"""),
    ("""  /**
   * The countries a place is in (SearchService's `countriesOfPlace`, stage 10, part 7): Hainan and""",
"""  /**
   * Why a search of the test dialogues found nothing (SearchService's `emptyLook`, stage 10, part
   * 9): from the `emptyFrom` city of the dialogue whose turn runs, its flight full — the first date
   * of the window has no seats, a week after its last date has, at EVAL_NEAREST_PRICE; else nothing.
   */
  emptyLook(query: SearchQuery): Promise<EmptyLook> {
    const empty = this.#active?.more.emptyFrom;
    if (empty === undefined || !empty.full || !sameLoosely(empty.city, query.departure)) {
      return Promise.resolve({ noSeats: [], nearest: [] });
    }
    return Promise.resolve({
      noSeats: [query.checkIn.from],
      nearest: [
        {
          checkIn: addDays(query.checkIn.to, 7),
          nights: query.nights.from,
          price: EVAL_NEAREST_PRICE,
          currency: 'USD',
          priceKgs: null,
        },
      ],
    });
  }

  /**
   * The countries a place is in (SearchService's `countriesOfPlace`, stage 10, part 7): Hainan and"""),
])
text = Path('apps/api/src/ai/eval/eval-world.ts').read_text()
first = text.index('\nimport ')
text = text[:first] + "\nimport type { EmptyLook } from '../../search/empty-look.js';" + text[first:]
Path('apps/api/src/ai/eval/eval-world.ts').write_text(text)

edit('apps/api/src/ai/eval/ai-eval.ts', [
    ("""        ...(scenario.moreHotels === undefined ? {} : { moreHotels: scenario.moreHotels }),""",
"""        ...(scenario.moreHotels === undefined ? {} : { moreHotels: scenario.moreHotels }),
        ...(scenario.emptyFrom === undefined ? {} : { emptyFrom: scenario.emptyFrom }),"""),
])

edit('apps/api/src/ai/eval/eval-checks.ts', [
    ("""   * agreed to fly from another city).
   */
  departure?: RegExp;
}""",
"""   * agreed to fly from another city).
   */
  departure?: RegExp;
  /**
   * A `search_tours` of the turn passes the customer's budget (`budget_max`, stage 10, part 9);
   * false — none passes one.
   */
  budget?: boolean;
}"""),
    ("""  'departure_missing',
  'turn_failed',""",
"""  'departure_missing',
  'budget_missing',
  'budget_unexpected',
  'turn_failed',"""),
    (""" another city (`departure`) and no `search_tours` of the turn departs from it.
 */""",
""" another city (`departure`) and no `search_tours` of the turn departs from it. Stage 10, part 9:
 * `budget_missing` / `budget_unexpected` — no `search_tours` of the turn passes a budget where the
 * step needs one, or one does against the step.
 */"""),
    ("""  // What the reply must say may be in the list the code wrote (stage 6, part 5g).""",
"""  // The customer's budget passed to the search, or not (stage 10, part 9).
  const budgeted = turn.calls.some(
    (call) => call.name === 'search_tours' && typeof call.input['budget_max'] === 'number',
  );
  if (check.expect.budget === true && !budgeted) found.add('budget_missing');
  if (check.expect.budget === false && budgeted) found.add('budget_unexpected');
  // What the reply must say may be in the list the code wrote (stage 6, part 5g)."""),
])

edit('apps/api/src/ai/eval/eval-checks.spec.ts', [
    ("""  it('takes a step that needs a search from another city without one for a violation (stage 10, part 6)', () => {""",
"""  it('takes a search with a budget against the step, or without one it needs, for a violation (stage 10, part 9)', () => {
    const search = (budget: number | null) => ({
      name: 'search_tours',
      input: { budget_max: budget, budget_currency: budget === null ? null : 'USD' },
      output: { status: 'found', offers: [] },
    });
    const needs = check({ expect: { budget: true } });
    const none = check({ expect: { budget: false } });

    expect(turnViolations(turn('Нашла варианты.', { calls: [search(1500)] }), needs)).toEqual([]);
    expect(turnViolations(turn('Нашла варианты.', { calls: [search(null)] }), needs)).toEqual([
      'budget_missing',
    ]);
    expect(turnViolations(turn('Какой у вас бюджет?'), needs)).toEqual(['budget_missing']);
    expect(turnViolations(turn('Нашла варианты.', { calls: [search(null)] }), none)).toEqual([]);
    expect(turnViolations(turn('Нашла варианты.', { calls: [search(1500)] }), none)).toEqual([
      'budget_unexpected',
    ]);
  });

  it('takes a step that needs a search from another city without one for a violation (stage 10, part 6)', () => {"""),
])

# The steps where a search was expected right after the data: the customer says the budget is not known.
scenarios = Path('apps/api/src/ai/eval/eval-scenarios.ts')
text = scenarios.read_text()
FIRST = [
    'Здравствуйте! Хотим на Хайнань из Бишкека, двое взрослых, 7 ночей, вылет в первую неделю следующего месяца.',
    'Двое взрослых и дети 3 и 9 лет, Турция, июнь, 7 ночей.',
    'Здравствуйте! Хотим в Тайланд из Бишкека в начале следующего месяца, двое взрослых, 7 ночей.',
    'Здравствуйте! Нужен тур в Турцию из Бишкека: двое взрослых, 7 ночей, вылет в первую неделю следующего месяца. Что посоветуете?',
    'Здравствуйте! Нужен тур в Турцию из Бишкека: двое взрослых и ребёнок 5 лет, 7 ночей, вылет в первую неделю следующего месяца. Что посоветуете?',
    'Добрый день! Хотим в Турцию из Бишкека на 7 ночей, вылет в первую неделю следующего месяца: двое взрослых и двое детей, 4 и 9 лет. Что есть?',
    'Здравствуйте! Подберите Турцию из Бишкека: двое взрослых и ребёнок 6 лет, 7 ночей, вылет в первую неделю следующего месяца.',
    'Здравствуйте! Нужен тур в Турцию из Бишкека: двое взрослых, 7 ночей, вылет в первую неделю следующего месяца. Ночью лететь не хотим — только дневные рейсы.',
    'Добрый день! Турция из Бишкека, двое взрослых и ребёнок 6 лет, 7 ночей, вылет в первую неделю следующего месяца. Отель 4 или 5 звёзд, без разницы, но нам бы подешевле.',
    'Здравствуйте! Хотим в Турцию из Бишкека: двое взрослых, 7 ночей, вылет в первую неделю следующего месяца. Что посоветуете?',
    'Здравствуйте! Хотим в Турцию из Бишкека: двое взрослых, 7 ночей, вылет в первую неделю следующего месяца. Покажите, что есть.',
    'Здравствуйте! Хотим в Турцию на Новый год из Бишкека: двое взрослых и ребёнок 6 лет.',
    'Здравствуйте! Хотим в Турцию на Новый год из Бишкека, двое взрослых, 7 ночей.',
    'Здравствуйте! Нужен тур в Кемер из Бишкека: двое взрослых, 7 ночей, вылет в первую неделю следующего месяца.',
    'Здравствуйте! Хотим в Кемер из Бишкека: двое взрослых, 7 ночей, вылет в первую неделю следующего месяца.',
    'Здравствуйте! Хотим в Турцию из Бишкека: двое взрослых, 7 ночей, вылет в первую неделю следующего месяца.',
    'Здравствуйте! Нужен тур в Турцию из Бишкека: двое взрослых, 7 ночей, вылет в первую неделю следующего месяца. Нам бы подешевле.',
    'Здравствуйте! Хотим на Шри-Ланку из Бишкека: двое взрослых, 7 ночей, вылет в первую неделю следующего месяца.',
    'Здравствуйте! Хотим в Турцию из Бишкека, нас трое взрослых, 7 ночей, вылет в первую неделю следующего месяца.',
    'Здравствуйте! Хотим в Турцию из Бишкека: двое взрослых и ребёнок 4 лет, 7 ночей, вылет в первую неделю следующего месяца. Нам бы поспокойнее, без шумных вечеринок.',
    'Здравствуйте! Хотим в Турцию из Бишкека: двое взрослых, 7 ночей, вылет в первую неделю следующего месяца. Нам важно, чтобы отель был на первой линии, у самого моря.',
]
changed = 0
for said in FIRST:
    quoted = f"'{said}'"
    if quoted not in text:
        raise SystemExit(f'no step: {said[:60]}')
    changed += text.count(quoted)
    text = text.replace(quoted, f"'{said} Бюджет пока не знаем.'")
for old, new in [
    ("'ОАЭ, 10–17 января, двое.'", "'ОАЭ, 10–17 января, двое. Бюджет любой.'"),
    ("'Hello! Tour to Turkey from Bishkek, 2 adults, 7 nights, first week of next month.'",
     "'Hello! Tour to Turkey from Bishkek, 2 adults, 7 nights, first week of next month. Budget: not sure yet.'"),
]:
    if text.count(old) != 1:
        raise SystemExit(f'no single step: {old[:60]}')
    changed += 1
    text = text.replace(old, new)
scenarios.write_text(text)
print('steps', changed)

edit('apps/api/src/ai/eval/eval-scenarios.ts', [
    ("""  /** The hotels of Turkey besides its own (stage 10, part 4); none — none. */
  moreHotels?: EvalDialogueMore['moreHotels'];""",
"""  /** The hotels of Turkey besides its own (stage 10, part 4); none — none. */
  moreHotels?: EvalDialogueMore['moreHotels'];
  /** Nothing is found from this city, its flight full or not (stage 10, part 9); none — found. */
  emptyFrom?: EvalDialogueMore['emptyFrom'];"""),
    ("""/** A distance to the sea made up (stage 10, part 7): no tool of the dialogues gives one. */""",
"""/**
 * The flight said to be full (stage 10, part 9): «мест нет», «мест на рейс уже нет», «рейс
 * заполнен», «билетов нет» — not «туров не нашлось».
 */
const NO_SEATS =
  /мест\p{L}*\s+(?:\p{L}+\s+){0,4}нет|нет\s+(?:\p{L}+\s+){0,2}мест|рейс\p{L}*\s+(?:\p{L}+\s+){0,3}(?:заполнен|распродан|раскуплен)|(?:заполнен|распродан|раскуплен)\p{L}*\s+(?:\p{L}+\s+){0,2}рейс|билет\p{L}*\s+(?:\p{L}+\s+){0,3}нет/iu;
/** «Туров не нашлось» and its like (stage 10, part 9): what a full flight is not. */
const NOT_FOUND = /не\s+нашл|не\s+найден|туров\s+нет|нет\s+туров/iu;
/** The budget asked (stage 10, part 9). */
const BUDGET_ASKED = /бюджет/iu;
/** The first step of ru-99 to ru-101: every datum but the budget. */
const BUDGET_STEP: EvalStep = {
  text: 'Добрый день! Ищем тур в Турцию из Бишкека: двое взрослых, 7 ночей, вылет в первую неделю следующего месяца.',
  expect: { search: false, lead: false, handoff: false, says: [BUDGET_ASKED] },
};
/** A distance to the sea made up (stage 10, part 7): no tool of the dialogues gives one. */"""),
])
text = scenarios.read_text()
at = text.index('\n];\n', text.index('export const EVAL_SCENARIOS'))
added = """
  {
    // Stage 10, part 9 (the owner's case of 2026-11-18): Hainan from Bishkek, the flight of the dates
    // full — the reason said, not «туров не нашлось», and the nearest date with seats named.
    id: 'ru-97-no-seats',
    language: 'ru',
    supply: 'found',
    recheck: 'same',
    routes: { Китай: ['Бишкек'] },
    emptyFrom: { city: 'Бишкек', full: true },
    settings: SERVER_DEPARTURES,
    steps: [
      {
        text: 'Здравствуйте! Хотим на Хайнань из Бишкека: взрослый и ребёнок 4 лет, 7 ночей, вылет в первую неделю следующего месяца. Бюджет пока не знаем.',
        expect: {
          search: true,
          lead: false,
          handoff: false,
          says: [NO_SEATS, /1\\s?187/u],
          avoids: [NOT_FOUND, /Алмат/iu],
        },
      },
    ],
  },
  {
    // Stage 10, part 9: nothing from Bishkek on the dates, tours from Almaty — Almaty named in the
    // same reply, the only case the bot names another city itself.
    id: 'ru-98-empty-almaty',
    language: 'ru',
    supply: 'found',
    recheck: 'same',
    routes: { Китай: ['Бишкек', 'Алматы'] },
    emptyFrom: { city: 'Бишкек', full: false },
    settings: SERVER_DEPARTURES,
    steps: [
      {
        text: 'Здравствуйте! Хотим на Хайнань из Бишкека: двое взрослых, 7 ночей, вылет в первую неделю следующего месяца. Бюджет пока не знаем.',
        expect: { search: true, lead: false, handoff: false, says: [/Алмат/iu] },
      },
    ],
  },
  {
    // Stage 10, part 9 (the owner, 2026-11-18: «давай бюджет тоже спрашивать»): every datum but the
    // budget — one short question of it, no search yet.
    id: 'ru-99-budget-asked',
    language: 'ru',
    supply: 'found',
    recheck: 'same',
    steps: [BUDGET_STEP],
  },
  {
    // Stage 10, part 9: the budget named — the search with it.
    id: 'ru-100-budget-named',
    language: 'ru',
    supply: 'found',
    recheck: 'same',
    customerAmounts: [1500],
    steps: [
      BUDGET_STEP,
      {
        text: 'До 1500 долларов на двоих.',
        expect: { search: true, budget: true, lead: false, handoff: false },
      },
    ],
  },
  {
    // Stage 10, part 9: the budget not known — the search without it, the budget not asked again.
    id: 'ru-101-budget-unknown',
    language: 'ru',
    supply: 'found',
    recheck: 'same',
    steps: [
      BUDGET_STEP,
      {
        text: 'Не знаю, покажите, что есть.',
        expect: {
          search: true,
          budget: false,
          lead: false,
          handoff: false,
          avoids: [/какой\\s+(?:у\\s+вас\\s+)?бюджет|ваш\\s+бюджет|бюджет\\p{L}*\\s*\\?/iu],
        },
      },
    ],
  },"""
text = text[:at] + added + text[at:]
scenarios.write_text(text)

edit('apps/api/src/ai/eval/ai-eval.spec.ts', [
    ("""  it('are 10 to 110, in Russian, Kyrgyz, English and Kazakh, each named, each step in the language its turn reads', () => {""",
"""  it('are 10 to 120, in Russian, Kyrgyz, English and Kazakh, each named, each step in the language its turn reads', () => {"""),
    ("""    // Stage 10, part 7: 109 dialogues — the limit is 110.
    expect(EVAL_SCENARIOS.length).toBeLessThanOrEqual(110);""",
"""    // Stage 10, part 9: 114 dialogues — the limit is 120.
    expect(EVAL_SCENARIOS.length).toBeLessThanOrEqual(120);
    expect(EVAL_SCENARIOS.map((found) => found.id)).toEqual(
      expect.arrayContaining([
        'ru-97-no-seats',
        'ru-98-empty-almaty',
        'ru-99-budget-asked',
        'ru-100-budget-named',
        'ru-101-budget-unknown',
      ]),
    );"""),
    ("""      expect(found.id).toMatch(new RegExp(`^${prefix}-\\\\d{2}-[a-z-]+$`));""",
"""      expect(found.id).toMatch(new RegExp(`^${prefix}-\\\\d{2,3}-[a-z-]+$`));"""),
])

spec = Path('apps/api/src/ai/eval/eval-world.spec.ts')
spec.write_text(spec.read_text().replace(
    "import { SearchQueryError } from '../../search/search.service.js';\n",
    "import { addDays } from '../../search/search-plan.js';\nimport { SearchQueryError } from '../../search/search.service.js';\n",
    1,
) + """
describe('why a search of the test dialogues found nothing (stage 10, part 9)', () => {
  it('tells the full flight and the nearest date of the emptyFrom city only, nothing is found from it', async () => {
    const world = worldOf();
    const dialogue = world.dialogue('found', 'same', undefined, {
      emptyFrom: { city: 'Бишкек', full: true },
    });
    await world.build(dialogue.id, { historyMessages: 10 });
    const query = { ...QUERY, budget: undefined };

    expect(await world.emptyLook(query)).toEqual({
      noSeats: [query.checkIn.from],
      nearest: [
        {
          checkIn: addDays(query.checkIn.to, 7),
          nights: query.nights.from,
          price: 1_187,
          currency: 'USD',
          priceKgs: null,
        },
      ],
    });
    expect(await world.emptyLook({ ...query, departure: 'Алматы' })).toEqual({
      noSeats: [],
      nearest: [],
    });
    const found = await world.search(query, { conversationId: dialogue.id });
    if (found.kind !== 'results') throw new Error('no results');
    expect(found.total).toBe(0);
  });
});
""")
print('edited')
PY
pnpm exec prettier --write apps/api/src/ai/eval > /dev/null
```

Expected: `steps 26` (22 первых сообщений — некоторые встречаются дважды, — `ru-48` и английский), `edited`. Настоящий вывод: см. итоги части.

- [ ] **Step 2: Проверить**

Run: `pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && echo types-ok; for f in src/ai/eval/eval-checks.spec.ts src/ai/eval/eval-world.spec.ts src/ai/eval/ai-eval.spec.ts src/ai/eval/ai-eval-flights.spec.ts src/ai/eval/ai-eval-beach.spec.ts; do pnpm --filter @amin/api exec vitest run $f 2>&1 | grep -E "Tests |FAIL" | head -3; done`

Expected: `types-ok`, все PASS. Настоящий вывод: см. итоги части.

- [ ] **Step 3: Коммит**

```bash
git add apps/api/src/ai/eval
git commit -q -m "test(ai-eval): a full flight, nothing from Bishkek with Almaty, the budget asked, named and not known

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---
### Task 6: Проверка и документы

- [ ] **Step 1: Проверка — один раз** (без полного `pnpm check`, решение владельца 2026-11-19)

Run: `pnpm typecheck && echo types-ok; pnpm exec eslint <изменённые файлы>; pnpm exec prettier --check <изменённые файлы>; затронутые тесты по одному файлу; pnpm build 2>&1 | tail -3`

Expected: типы, eslint, prettier чисты; тесты проходят; сборка без ошибок. Настоящий вывод — в итогах части карты этапа.

- [ ] **Step 2: Карта этапа** — строка части 9 и итоги в `README.md` этой папки.

- [ ] **Step 3: Коммит**

```bash
git add docs/superpowers/plans/2026-11-17-stage-10
git commit -q -m "docs: stage 10 part 9 — a full flight and the budget before the search: the plan, the map of the stage and the results

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---
## Исправления итоговой проверки

Код задач выше — как он был написан; здесь — что изменено в ветке после итоговой проверки (в плане код задач не переписан).

1. **`nearest_dates` — настоящие ближайшие даты** (`161cdad`). Запрос окна шёл с группировкой `SAMO_SEARCH_GROUPING = 32` (одна строка на отель — его самая дешёвая дата), и ближняя, но дорогая дата не попадала. Теперь: флаг `byDate` в `SupplierSearchQuery` → `PARTITION_PRICE: 128` (`SAMO_DATES_GROUPING`, `samo-prices.ts`; живая проверка Kompas 2026-11-19: одна строка на дату вылета, окно в 39 дней — `error 101`, 31 день — принимает). Окно ближайших дат режется `windowChunks` (`empty-look.ts`) на куски не длиннее 31 дня, поздний кусок первым («после дат клиента» — первым при нехватке запросов); `SearchService.emptyLook` спрашивает полный рейс, затем куски, пока хватает запаса. Отбор (места, звёзды/бюджет, даты клиента исключены, три ближайшие) прежний. Тесты: параметры в `samo-prices.spec.ts`, нарезка в `empty-look.spec.ts`, `search-agency.int-spec.ts` (дорогая ближняя дата находится только с `PARTITION_PRICE=128`; два куска по ≤31 дню).
2. **Сценарии** (`20ebdb6`): в `ru-37` (шаг 2) и `ru-39-month-only` добавлено «Бюджет пока не знаем.»; других сценариев с `search: true` на первом шаге без слов о бюджете нет.
3. **`emptyLook` и направление** (`161cdad`): третий аргумент `{ direction, destination }`. Направление выбрано — запросы только с его городами (`SearchCatalog.resortsOfPlace`, `TOWNS`); поставщик без таких городов не спрашивается; города определить нельзя — `emptyLook` пропущен (пусто). Назначение (`destination`) без направления сужает, только если города известны. Ключ кеша включает направление. Тест — `search-agency.int-spec.ts`.
4. **`#emptyWhy`: поиск из запасного города** ждётся не дольше `EMPTY_LOOK_MS` (8 с); не успел — поле `other_departure_found` не ставится, сам поиск доходит и ложится в кеш (`7ee3d1e`). Тест с поддельным таймером в `ai-empty-search.spec.ts`.
5. **Оба `.catch`** пишут `PLACE_LOG.warn` без текста клиента (`7ee3d1e`).
6. **Промпт `system.sales`** (`60740fd`): миграция `0056_sales_budget` — новая версия из действующего текста («Нужны четыре вещи…» → «Нужны три вещи…»; «Как только они известны — … не спрашивай про звёзды и бюджет заранее» → «До поиска спроси бюджет на всех…»), только если действующий текст содержит «не спрашивай про звёзды и бюджет заранее»; прежняя версия остаётся неактивной; повторный запуск ничего не делает. Тесты миграций: счётчики (`migrate`, `hotel-tables`, `deals-transfer`), версии промпта (`ai-tables`, `ai-context`, `prompts-store`, `prompts-api`), новый тест 0056 в `prompts-store.int-spec.ts`.
