# Этап 10, часть 6. Потерянные дни из-за времени рейсов и оба города вылета — Implementation Plan

> **For agentic workers:** порядок работы — только `docs/superpowers/PROCESS.md` (облегчённый порядок 2026-11-18: часть меняет поиск и то, что бот говорит о рейсах, — после автора одна итоговая проверка). План применяется автором один раз к рабочей ветке; эта ветка и сливается. Повторно план не применять.

**Основа.** `main` `1360365`. Рабочая ветка `stage-10-part-6` (рабочее дерево `.worktrees/s10p6`). Миграций нет.

**Goal:** корректировки турфирмы 1 и 2 (`docs/discovery/11-agency-corrections.md`). (1) Потерянные дни: код считает по рейсам, теряется ли первый день отдыха (прилёт туда в 20:00 и позже или на следующий день) и последний (вылет обратно раньше 10:00), и сколько дней отдыха остаётся; модель получает готовую фразу `lost_days` — в деталях предложения (`get_offer_details`) и в списке (`search_tours`: один запрос рейсов на список — `FreightMonitor_FREIGHTSBYPACKET` первого предложения тура, который у большинства вариантов списка). (2) Оба города вылета: `suggest_destinations` отдаёт направления из города клиента и из городов `search.fallbackDepartures` (другой город — только где он даёт то, чего нет из города клиента), модель называет их по городам отдельно; `search_tours` говорит модели, из каких ещё городов продаётся направление (`other_departures`, по каталогу, без запросов к поставщику), а модель предлагает вылет оттуда только когда клиенту не подошёл график или варианты из его города, или он спросил сам.

**Architecture:** `apps/api/src/ai/flight-days.ts` — чистый расчёт (`flightDaysOf`, `lostDaysForAi`) по рейсам `OfferContentsResponse` (рейс или варианты рейса одного дня; признак — только если верен для всех вариантов). Адаптер SAMO: `getOfferFlights` — только `FreightMonitor_FREIGHTSBYPACKET` по `CATCLAIM` (возможность `offerContents`). `OfferContents.listFlights` — группы предложений списка по ключу рейса (`flightsKeyOf`: поставщик, город вылета, тур `tourKey`, дата, ночи, `listTime`), самая большая группа, рейсы — из ответа деталей любого её предложения, из своего кэша (10 минут) или одним запросом за первое предложение; свой предел ожидания `LIST_FLIGHTS_WAIT_MS` = 4 с; сбой и таймаут — нет признака. `AiTools`: `get_offer_details.lost_days`; `#showList` (список `search_tours` и `choose_offers`) — `lost_days` у списка и `lost_days: true` у вариантов группы; поиск разрешает запрос рейсов, только если не потратил весь `search.maxRequestsPerSearch` (поиск из кэша — разрешает); `other_departures` — `#salesFrom` (каталог и настройка, как запасной город части 3 этапа 9). `suggest_destinations` — `departuresShown` (`destination-calendar.ts`). Правило модели в `AI_RULES`, описания инструментов. Умолчание справки о сезонах — строка Хайнаня по порядку владельца. Мир `ai-eval`: рейсы Хайнаня (`contents: 'late'`), отели Хайнаня, `listFlights`; ожидание `departure`; сценарии `ru-92`–`ru-94`.

**Tech Stack:** TypeScript 6, NestJS, Drizzle ORM 0.45, PostgreSQL 18, Vitest 5, zod 4. Новых зависимостей, переменных окружения и миграций нет.

**Откуда взят код плана.** Текст написан сразу с полным кодом; код отдельно не собирался. План применён один раз (`apply-step.mjs` и команды плана через `step-script.mjs`), коммит на задачу; выводы и числа ниже — из этого прогона. Отступления при применении внесены в текст плана и перечислены в конце.

## Решения части

| Что | Значение | Почему |
| --- | --- | --- |
| Часовые пояса | Время рейсов в `FREIGHTSBYPACKET` — местное время аэропорта каждого конца. Проверено по живым ответам 2026-11-17 (`apps/api/test/fixtures/samo/details/`): Бишкек (UTC+6) 02:15 → Фукуок (UTC+7) 12:00 и обратно 13:00 → 21:05 — 8 ч 45 мин и 9 ч 05 мин только при местном времени; Алматы (UTC+5) 02:00 → Пхукет (UTC+7) 11:00 и обратно 12:20 → 18:00 — 7 ч и 7 ч 40 мин; Бишкек 04:15 → Шарджа (UTC+4) 06:55 и обратно 21:25 → 03:25+1 — 4 ч 40 мин и 4 ч. Прилёт туда и вылет обратно — оба по времени места отдыха: дни между ними считаются без часовых поясов | Задание: «проверь по фикстурам» |
| Первый день теряется | Прилёт туда в 20:00 и позже (`LATE_ARRIVAL_FROM`) или на следующий день и позже (`+1`); прилёт на следующий день до 20:00 (ночной вылет, утренний прилёт) — не потеря: `firstOnTheWay`, «день вылета уходит на дорогу, отдых на месте — с дня прилёта» | Порог задания; итоговая проверка: утренний прилёт «+1» не теряет день на месте, число «N из M» то же |
| Последний день теряется | Вылет обратно раньше 10:00 (`EARLY_DEPARTURE_BEFORE`), в том числе ночной 00:40 | Порог задания |
| Дни отдыха | С первого непотерянного дня (день прилёта; прилёт в 20:00 и позже — следующий) по последний (день вылета; вылет раньше 10:00 — предыдущий) включительно, рядом — дней поездки (с дня вылета туда по день вылета обратно, как «8 дней / 7 ночей» туроператора). Число даётся, только если оно одно для всех вариантов рейса и даты известны | Задание: «если считается надёжно» |
| Варианты рейса | Признак первого (последнего) дня — только если он верен для всех рейсов туда (обратно), которыми клиент может полететь (`thereOptions`, `backOptions`) | Задание |
| GDS | Рейса нет (заглушка «Регулярный») — признака этой стороны нет; у GDS-тура «Air Astana +1» рейс обратно с временем считается | Нет данных — нет признака |
| Что видит модель | Готовая фраза: «Прилёт туда в 23:55 — первый день отдыха теряется. Вылет обратно в 08:00 — последний тоже. Дней отдыха на месте: 6 из 8 дней поездки.»; нет потерянных дней — поля нет (в деталях `null`) | Код считает, модель говорит |
| Рейсы списка | Один запрос `FREIGHTSBYPACKET` на список — за первое предложение группы с одним ключом `flightsKeyOf` (поставщик, `request.departureId`, `request.tourKey`, дата, ночи, `listTime`), в которой больше всего вариантов списка; признак — у списка (`lost_days`) и у вариантов группы (`lost_days: true`). Предложение без `tourKey` — ни в одной группе | Монитор рейсов SAMO — рейсы тура на дату и ночи, отель на них не влияет (живые ответы двух отелей одного тура — в переносах на проверку сервера) |
| Запас запросов | Запрос рейсов списка уходит, только если поиск потратил меньше `search.maxRequestsPerSearch` (сумма `requests` поставщиков, в ней и запросы отелей турфирмы); поиск из кэша — уходит (своих запросов не тратил); рейсы, уже известные из деталей любого предложения группы или из прошлого списка (10 минут), — без запроса | Задание |
| Предел времени | 4 с (`LIST_FLIGHTS_WAIT_MS`), параллельно с оценками гостей; не успел — признака нет, ответ, пришедший позже, держится для следующего списка | Как запрос отелей турфирмы — свой предел |
| Сбой | Нет признака; сбой в журнал (`offer flights not read`); ответ не кэшируется, но «рейсов нет» для той же группы помнится `OFFER_CONTENTS_RETRY_MS` (1 минута): списки этой минуты не ждут до 4 с заново | Задание; итоговая проверка |
| `other_departures` | Города `search.fallbackDepartures` (кроме города поиска), из которых каталог поставщиков продаёт страну (`departuresTo`, база, без запросов к поставщику); и когда ничего не нашлось из города клиента (`nothing_found`); при `departure_changed` — нет | Задание: «также продаётся из …» |
| Когда модель предлагает другой город | Не сразу: когда клиент сказал, что график рейсов или варианты из его города не подходят, или спросил сам; тогда `search_tours` с `departure` и слова «это вылет из другого города». Как раньше — когда направление из города клиента не продаётся (`no_route`, `departure_changed`) | Порядок владельца 2026-11-18 |
| `suggest_destinations` | Города: город клиента и города `search.fallbackDepartures`. Страна из другого города показывается, только если из города клиента туда вылетов нет или нет готовых пакетов (блок), а из другого есть; иначе — только из города клиента. Город клиента, которого нет в календаре (Ош), — как раньше, все города. Модель называет по городам отдельно: «Из Бишкека: …», «Из Алматы: …» | Предложенное простое правило; вопрос владельцу В-р1 |
| Справка о сезонах | Умолчание строки Хайнаня — по порядку владельца: предупредить о потерянных днях, не устроит — Алматы. Сохранённое на сервере значение не меняется | Старая строка «вылеты из Алматы» толкала модель предлагать Алматы сразу; вопрос В-р2 |

## Global Constraints

1. Не меняются: подбор и места в списке (отели турфирмы, питание, направления, Новый год, семья, выбор модели), цены, заявки; выбор рейса части 5b этапа 9 (точный рейс — только при одном времени в `listTime` и одном совпавшем рейсе; варианты; заглушки GDS не показываются; места из монитора рейсов модели не отдаются).
2. Второй город поиск сам не ищет.
3. Новых зависимостей и миграций нет; живых запросов к поставщикам и модели нет.

## Review Focus

1. **Расчёт дней** (задача 1): пороги, «+1», варианты рейса, GDS, число дней.
2. **Один запрос рейсов на список** (задача 3): ключ группы, кэш, предел, сбой; запас запросов (задача 4).
3. **Слова модели** (задачи 2, 4, 5): `AI_RULES`, описания `search_tours`, `get_offer_details`, `suggest_destinations`; числа знаков — в задаче 4.
4. **Два города** (задача 5): правило показа другого города.

---
### Task 1: Потерянные дни по рейсам — расчёт

**Files:**
- Create: `apps/api/src/ai/flight-days.ts`, `apps/api/src/ai/flight-days.spec.ts`

- [ ] **Step 1: Убедиться, что основа — та, на которой написан план**

```bash
git log --oneline -1 | cut -c1-7; ls apps/api/drizzle/*.sql | tail -1
```

Expected: `1360365`, `apps/api/drizzle/0054_resort_regions.sql`. Настоящий вывод: `1360365`; `apps/api/drizzle/0054_resort_regions.sql`.

- [ ] **Step 2: Написать падающие тесты на живых рейсах**

Создайте `apps/api/src/ai/flight-days.spec.ts`:

```ts
import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { FlightLeg } from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import { toOfferContents } from '../search/offer-contents.js';
import { readFlights } from '../suppliers/samo/samo-offer-contents.js';
import {
  EARLY_DEPARTURE_BEFORE,
  flightDaysOf,
  LATE_ARRIVAL_FROM,
  lostDaysForAi,
  type OfferFlightsOf,
} from './flight-days.js';

const DIR = path.resolve(import.meta.dirname, '../../test/fixtures/samo/details');

/** The flights of a live answer of the monitor of the flights, as OfferContents gives them. */
function liveFlights(tour: string, times: readonly string[]): OfferFlightsOf {
  const answer = JSON.parse(
    readFileSync(path.join(DIR, `${tour}.FreightMonitor_FREIGHTSBYPACKET.json`), 'utf8'),
  ) as Record<string, unknown>;
  const flights = readFlights(answer['FreightMonitor_FREIGHTSBYPACKET'], times);
  return toOfferContents(
    { items: null, extras: null, failed: 0, ...flights },
    {
      currency: 'USD',
      fxRate: null,
    },
  );
}

/** A flight of the tests: the form of the live ones, the times given. */
function leg(
  date: string,
  from: string,
  to: string,
  departs: string,
  lands: string,
  shift = 0,
): FlightLeg {
  return {
    date,
    number: 'EV 3301',
    airline: 'Eval Air',
    aircraft: null,
    departure: { town: from, airport: null, code: null, terminal: null, time: departs },
    arrival: { town: to, airport: null, code: null, terminal: null, time: lands },
    arrivalDayShift: shift,
    seats: 'yes',
    baggageKg: 20,
    handBaggageKg: null,
  };
}

/** Hainan from Bishkek as the agency tells it: a landing at 23:55, the flight back at 08:00. */
const HAINAN: OfferFlightsOf = {
  there: [leg('2026-12-31', 'Бишкек', 'Санья', '17:35', '23:55')],
  back: [leg('2027-01-07', 'Санья', 'Бишкек', '08:00', '13:10')],
};
const TRIP = { checkIn: '2026-12-31', checkOut: '2027-01-07' };

describe('the days of rest the times of the flights take (stage 10, part 6)', () => {
  it('loses the first and the last day of Hainan from Bishkek, and counts the days of rest left', () => {
    expect(flightDaysOf(HAINAN, TRIP)).toEqual({
      firstLost: true,
      firstOnTheWay: false,
      lastLost: true,
      arrivals: ['23:55'],
      departures: ['08:00'],
      restDays: 6,
      tripDays: 8,
    });
    expect(lostDaysForAi(HAINAN, TRIP)).toBe(
      'Прилёт туда в 23:55 — первый день отдыха теряется. Вылет обратно в 08:00 — последний тоже. Дней отдыха на месте: 6 из 8 дней поездки.',
    );
  });

  it('loses no day of rest to a night flight that lands the next morning: Almaty 23:20 — Phu Quoc 08:30+1', () => {
    const flights = liveFlights('kompas.almaty-phuquoc.1', ['23:20']);

    expect(flights.there?.map((one) => one.number)).toEqual(['VSV 5314']);
    expect(flightDaysOf(flights, { checkIn: '2026-12-22', checkOut: '2026-12-29' })).toEqual({
      firstLost: true,
      firstOnTheWay: true,
      lastLost: false,
      arrivals: ['08:30 следующего дня'],
      departures: [],
      restDays: 7,
      tripDays: 8,
    });
    expect(lostDaysForAi(flights, { checkIn: '2026-12-22', checkOut: '2026-12-29' })).toBe(
      'Прилёт туда в 08:30 следующего дня — день вылета уходит на дорогу, отдых на месте — с дня прилёта. Дней отдыха на месте: 7 из 8 дней поездки.',
    );
  });

  it('still loses the first day when the flight lands the next day late, at 20:00 or later', () => {
    const flights: OfferFlightsOf = {
      there: [leg('2026-12-22', 'Алматы', 'Фукуок', '12:00', '21:30', 1)],
      back: [leg('2026-12-29', 'Фукуок', 'Алматы', '12:00', '16:00')],
    };

    expect(flightDaysOf(flights, { checkIn: '2026-12-22', checkOut: '2026-12-29' })).toMatchObject({
      firstLost: true,
      firstOnTheWay: false,
    });
    expect(lostDaysForAi(flights, { checkIn: '2026-12-22', checkOut: '2026-12-29' })).toContain(
      'первый день отдыха теряется',
    );
  });

  it('loses the last day of a flight back in the night: Sharm el-Sheikh 00:40 — Almaty', () => {
    const flights = liveFlights('kompas.almaty-sharm.1', ['10:15']);

    expect(lostDaysForAi(flights, { checkIn: '2026-12-23', checkOut: '2026-12-30' })).toBe(
      'Вылет обратно в 00:40 — последний день отдыха теряется. Дней отдыха на месте: 7 из 8 дней поездки.',
    );
  });

  it('tells nothing of flights by day, nor of a scheduled flight without its times', () => {
    const trip = { checkIn: '2026-12-20', checkOut: '2026-12-27' };
    for (const tour of [
      'kompas.regular-bishkek-sharjah',
      'kompas.block-almaty-phuket',
      'crystalbay.bishkek-phuquoc',
      'kompas.gds-bishkek-antalya',
      'kompas.gds-bishkek-istanbul',
      // The stand-in there, a real flight back at 10:05: nothing lost.
      'kompas.gds-almaty-bangkok',
    ]) {
      expect([tour, lostDaysForAi(liveFlights(tour, []), trip)]).toEqual([tour, null]);
    }
    expect(lostDaysForAi({ there: null, back: null }, trip)).toBeNull();
  });

  it('tells a day lost only when every flight of the day it may take loses it', () => {
    // Sharm el-Sheikh: two flights there by day; back SM881 at 00:40 or VSV 5292 at 15:50.
    const sharm = liveFlights('kompas.almaty-sharm.3', []);
    expect(sharm.thereOptions).toHaveLength(2);
    expect(sharm.backOptions).toHaveLength(2);
    expect(lostDaysForAi(sharm, { checkIn: '2026-12-23', checkOut: '2026-12-30' })).toBeNull();
    // Phu Quoc: there at 00:05 (lands 09:05) or 23:20 (lands 08:30+1).
    const phuQuoc = liveFlights('kompas.almaty-phuquoc.6', ['00:05', '23:20']);
    expect(phuQuoc.thereOptions).toHaveLength(2);
    expect(lostDaysForAi(phuQuoc, { checkIn: '2026-12-22', checkOut: '2026-12-29' })).toBeNull();

    // Both late: the first day lost by either, one number of days.
    const late: OfferFlightsOf = {
      there: null,
      thereOptions: [
        leg('2026-12-31', 'Бишкек', 'Санья', '17:35', '23:55'),
        leg('2026-12-31', 'Бишкек', 'Санья', '15:10', '21:30'),
      ],
      back: HAINAN.back,
    };
    expect(flightDaysOf(late, TRIP)).toMatchObject({
      firstLost: true,
      lastLost: true,
      arrivals: ['23:55', '21:30'],
      restDays: 6,
      tripDays: 8,
    });
    // Both late, but one lands a day later: the days are not one number.
    const apart: OfferFlightsOf = {
      ...late,
      thereOptions: [
        leg('2026-12-31', 'Бишкек', 'Санья', '17:35', '23:55'),
        leg('2026-12-31', 'Бишкек', 'Санья', '15:10', '21:30', 1),
      ],
    };
    expect(flightDaysOf(apart, TRIP)).toMatchObject({
      firstLost: true,
      arrivals: ['23:55', '21:30 следующего дня'],
      restDays: null,
      tripDays: null,
    });
    expect(lostDaysForAi(apart, TRIP)).toBe(
      'Прилёт туда в 23:55 или 21:30 следующего дня — первый день отдыха теряется. Вылет обратно в 08:00 — последний тоже.',
    );
  });

  it('has its thresholds: a landing at 20:00 is late, at 19:59 is not; a flight back at 09:59 is early, at 10:00 is not', () => {
    expect([LATE_ARRIVAL_FROM, EARLY_DEPARTURE_BEFORE]).toEqual(['20:00', '10:00']);
    const at = (lands: string, leaves: string): OfferFlightsOf => ({
      there: [leg('2026-12-31', 'Бишкек', 'Санья', '13:00', lands)],
      back: [leg('2027-01-07', 'Санья', 'Бишкек', leaves, '15:00')],
    });

    expect(flightDaysOf(at('20:00', '10:00'), TRIP)).toMatchObject({
      firstLost: true,
      lastLost: false,
      restDays: 7,
    });
    expect(flightDaysOf(at('19:59', '09:59'), TRIP)).toMatchObject({
      firstLost: false,
      lastLost: true,
      restDays: 7,
    });
    expect(flightDaysOf(at('19:59', '10:00'), TRIP)).toBeNull();
  });

  it('counts by the dates of the trip when a flight has none, and gives no number without them', () => {
    const undated: OfferFlightsOf = {
      there: [{ ...HAINAN.there![0]!, date: null }],
      back: [{ ...HAINAN.back![0]!, date: null }],
    };

    expect(flightDaysOf(undated, TRIP)).toMatchObject({ restDays: 6, tripDays: 8 });
    expect(flightDaysOf(undated, { checkIn: '2026-12-31', checkOut: null })).toMatchObject({
      firstLost: true,
      lastLost: true,
      restDays: null,
      tripDays: null,
    });
    // A landing without its time: the first day is not known lost.
    const blind: OfferFlightsOf = {
      ...HAINAN,
      there: [{ ...HAINAN.there![0]!, arrival: { ...HAINAN.there![0]!.arrival, time: null } }],
    };
    expect(flightDaysOf(blind, TRIP)).toMatchObject({ firstLost: false, lastLost: true });
  });
});
```

Run: `pnpm exec prettier --write apps/api/src/ai/flight-days.spec.ts > /dev/null; pnpm vitest run apps/api/src/ai/flight-days.spec.ts 2>&1 | grep -E "Tests |FAIL|Error" | head -5`

Expected: FAIL — модуля `./flight-days.js` нет. Настоящий вывод: `FAIL  apps/api/src/ai/flight-days.spec.ts`, `Error: Cannot find module './flight-days.js'`.

- [ ] **Step 3: Расчёт**

Создайте `apps/api/src/ai/flight-days.ts`:

```ts
import type { FlightLeg, OfferContentsResponse } from '@amin/contracts';
import { addDays } from '../search/search-plan.js';

/*
 * The days of rest the times of the flights take (stage 10, part 6; the agency's correction 2 of
 * 2026-11-18: «из Бишкека туристы прилетают на Хайнань в 23:55 первого дня, а обратный вылет
 * происходит в 08:00 утра последнего дня — теряются первый и последний дни отдыха»). The times of
 * the monitor of the flights are local, of the airport of each end (the live answers of
 * 2026-11-17: Bishkek 02:15 → Phu Quoc 12:00 and back 13:00 → 21:05 take 8 h 45 min and 9 h 05
 * min only so; the reference, section 14): the landing there and the take-off back are both at the
 * place of the rest, so the days between them are counted without a time zone. A day is lost only
 * when every flight the offer may take (the flight, or the flights of its day to choose from)
 * loses it; a side without a flight told (a scheduled flight) tells nothing. The code counts, the
 * model says the words of `lostDaysForAi`.
 */

/** A landing there at this time or later: the day it lands on is no day of rest. */
export const LATE_ARRIVAL_FROM = '20:00';
/** A take-off back before this time: the day it takes off on is no day of rest. */
export const EARLY_DEPARTURE_BEFORE = '10:00';

/** The flights of an offer, as OfferContents gives them. */
export type OfferFlightsOf = Pick<
  OfferContentsResponse,
  'there' | 'back' | 'thereOptions' | 'backOptions'
>;

/** What the times of the flights of an offer take of its days. */
export interface FlightDays {
  /** Every flight there it may take lands at LATE_ARRIVAL_FROM or later, or on a later day. */
  firstLost: boolean;
  /** Every one of them lands on a later day before LATE_ARRIVAL_FROM: the day it departs is spent on the way, no day at the place is lost. */
  firstOnTheWay: boolean;
  /** Every flight back it may take departs before EARLY_DEPARTURE_BEFORE. */
  lastLost: boolean;
  /** The times of the landing there (`23:55`, `08:30 следующего дня`) when the first is lost. */
  arrivals: string[];
  /** The times of the take-off back when the last is lost. */
  departures: string[];
  /**
   * The days of rest at the place — the first day not lost to the last one, both in — and the days
   * of the trip, the day of the flight there to the day of the flight back; null — the flights it
   * may take do not give one number, or a date is not said.
   */
  restDays: number | null;
  tripDays: number | null;
}

/** A flight there as counted: the day the trip starts, the day and the time it lands. */
interface Landing {
  start: string;
  date: string | null;
  time: string | null;
  /** Days after the start it lands on. */
  dayShift: number;
}

/** A flight back as counted: the day and the time it takes off. */
interface TakeOff {
  date: string | null;
  time: string | null;
}

/** Days from one date `YYYY-MM-DD` to another. */
const daysBetween = (from: string, to: string): number =>
  Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);

/** The flights there the offer may take: its flight (its last leg lands), else those of its day. */
function landingsOf(flights: OfferFlightsOf, checkIn: string): Landing[] {
  const routes: (readonly FlightLeg[])[] =
    flights.there !== null && flights.there.length > 0
      ? [flights.there]
      : (flights.thereOptions ?? []).map((one) => [one]);
  return routes.map((route) => {
    const first = route[0]!;
    const last = route[route.length - 1]!;
    const start = first.date ?? checkIn;
    // A leg without its date: the start's, only when it is the one leg.
    const flown = last.date ?? (route.length === 1 ? start : null);
    const date = flown === null ? null : addDays(flown, last.arrivalDayShift);
    return {
      start,
      date,
      time: last.arrival.time,
      dayShift: date === null ? last.arrivalDayShift : daysBetween(start, date),
    };
  });
}

/** The flights back the offer may take: its flight (its first leg departs), else those of its day. */
function takeOffsOf(flights: OfferFlightsOf, checkOut: string | null): TakeOff[] {
  const legs =
    flights.back !== null && flights.back.length > 0
      ? [flights.back[0]!]
      : (flights.backOptions ?? []);
  return legs.map((one) => ({ date: one.date ?? checkOut, time: one.departure.time }));
}

const landsLate = (landing: Landing): boolean =>
  landing.time !== null && (landing.dayShift > 0 || landing.time >= LATE_ARRIVAL_FROM);

const leavesEarly = (takeOff: TakeOff): boolean =>
  takeOff.time !== null && takeOff.time < EARLY_DEPARTURE_BEFORE;

/** A time of a landing in words: `23:55`, `08:30 следующего дня`. */
function landingWords(landing: Landing): string {
  const later =
    landing.dayShift === 1
      ? ' следующего дня'
      : landing.dayShift > 1
        ? ` (через ${landing.dayShift} дн.)`
        : '';
  return `${landing.time ?? ''}${later}`;
}

/** The days of rest and of the trip of one flight there and one back; null — a date or a time not said. */
function daysOf(landing: Landing, takeOff: TakeOff): { rest: number; trip: number } | null {
  if (
    landing.date === null ||
    landing.time === null ||
    takeOff.date === null ||
    takeOff.time === null
  ) {
    return null;
  }
  const first = landing.time >= LATE_ARRIVAL_FROM ? addDays(landing.date, 1) : landing.date;
  const last = leavesEarly(takeOff) ? addDays(takeOff.date, -1) : takeOff.date;
  return { rest: daysBetween(first, last) + 1, trip: daysBetween(landing.start, takeOff.date) + 1 };
}

/**
 * What the times of the flights take of the days of the trip `checkIn` — `checkOut` (the dates of
 * the offer: of a flight without its own date); null — no day lost, or not known.
 */
export function flightDaysOf(
  flights: OfferFlightsOf,
  trip: { checkIn: string; checkOut: string | null },
): FlightDays | null {
  const landings = landingsOf(flights, trip.checkIn);
  const takeOffs = takeOffsOf(flights, trip.checkOut);
  const firstLost = landings.length > 0 && landings.every(landsLate);
  const firstOnTheWay =
    firstLost && landings.every((one) => one.dayShift > 0 && (one.time ?? '') < LATE_ARRIVAL_FROM);
  const lastLost = takeOffs.length > 0 && takeOffs.every(leavesEarly);
  if (!firstLost && !lastLost) return null;
  const counted = landings.flatMap((landing) =>
    takeOffs.map((takeOff) => daysOf(landing, takeOff)),
  );
  const [first = null] = counted;
  const agreed =
    first !== null &&
    first.rest > 0 &&
    counted.every((one) => one !== null && one.rest === first.rest && one.trip === first.trip)
      ? first
      : null;
  return {
    firstLost,
    firstOnTheWay,
    lastLost,
    arrivals: firstLost ? [...new Set(landings.map(landingWords))] : [],
    departures: lastLost
      ? [...new Set(takeOffs.flatMap((one) => (one.time === null ? [] : [one.time])))]
      : [],
    restDays: agreed?.rest ?? null,
    tripDays: agreed?.trip ?? null,
  };
}

/** What the model is told of the days lost, in words: the times, the days, the days of rest left. */
export function lostDaysWords(days: FlightDays): string {
  const words: string[] = [];
  if (days.firstLost) {
    words.push(
      days.firstOnTheWay
        ? `Прилёт туда в ${days.arrivals.join(' или ')} — день вылета уходит на дорогу, отдых на месте — с дня прилёта.`
        : `Прилёт туда в ${days.arrivals.join(' или ')} — первый день отдыха теряется.`,
    );
  }
  if (days.lastLost) {
    const which =
      days.firstLost && !days.firstOnTheWay ? 'последний тоже' : 'последний день отдыха теряется';
    words.push(`Вылет обратно в ${days.departures.join(' или ')} — ${which}.`);
  }
  if (days.restDays !== null && days.tripDays !== null) {
    words.push(`Дней отдыха на месте: ${days.restDays} из ${days.tripDays} дней поездки.`);
  }
  return words.join(' ');
}

/** The words of the days lost for the model (lostDaysWords); null — none lost, or not known. */
export function lostDaysForAi(
  flights: OfferFlightsOf,
  trip: { checkIn: string; checkOut: string | null },
): string | null {
  const days = flightDaysOf(flights, trip);
  return days === null ? null : lostDaysWords(days);
}
```

- [ ] **Step 4: Проверить**

Run: `pnpm exec prettier --write apps/api/src/ai/flight-days.ts apps/api/src/ai/flight-days.spec.ts > /dev/null; pnpm vitest run apps/api/src/ai/flight-days.spec.ts 2>&1 | grep -E "Test Files |Tests |FAIL" | head -5; pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && echo types-ok`

Expected: PASS, `types-ok`. Настоящий вывод: `Test Files  1 passed (1)`, `Tests  7 passed (7)`; `types-ok`.

- [ ] **Step 5: Коммит**

```bash
git add apps/api/src/ai/flight-days.ts apps/api/src/ai/flight-days.spec.ts docs/superpowers/plans/2026-11-17-stage-10/06-flights-departures.md
git commit -q -m "feat(ai): the days of rest the times of the flights take, counted from the flights there and back

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
git log --oneline -1 | cut -c1-7
```

Настоящий вывод: `a0fe4af`.

---
### Task 2: `get_offer_details`: потерянные дни в деталях предложения

**Files:**
- Modify: `apps/api/src/ai/ai-tools.ts`, `apps/api/src/ai/ai-offer-details-tool.spec.ts`

- [ ] **Step 1: Написать падающие тесты**

```bash
cat >> apps/api/src/ai/ai-offer-details-tool.spec.ts <<'TS'

describe('the tool get_offer_details: the days of rest the flights take (stage 10, part 6)', () => {
  const there = BLOCK.there![0]!;
  const back = BLOCK.back![0]!;
  /** Hainan from Bishkek as the agency tells it: a landing at 23:55, the flight back at 08:00. */
  const HAINAN: OfferContentsResponse = {
    ...BLOCK,
    there: [
      {
        ...there,
        departure: { ...there.departure, time: '17:35' },
        arrival: { ...there.arrival, time: '23:55' },
        arrivalDayShift: 0,
      },
    ],
    back: [
      {
        ...back,
        departure: { ...back.departure, time: '08:00' },
        arrival: { ...back.arrival, time: '13:10' },
        arrivalDayShift: 0,
      },
    ],
  };

  it('tells the model the days the times of the flights take, and nothing of flights by day', async () => {
    const lost = await details(toolsWith({ status: 'none' }, OFFER, undefined, HAINAN).tools);
    const day = await details(toolsWith({ status: 'none' }, OFFER, undefined, BLOCK).tools);
    const unknown = await details(toolsWith({ status: 'none' }).tools);

    expect(lost.output['lost_days']).toBe(
      'Прилёт туда в 23:55 — первый день отдыха теряется. Вылет обратно в 08:00 — последний тоже. Дней отдыха на месте: 6 из 8 дней поездки.',
    );
    expect(day.output['lost_days']).toBeNull();
    expect(unknown.output['lost_days']).toBeNull();
  });

  it('tells the model how to speak of them in the description of the tool', () => {
    const description = toolsWith({ status: 'none' }).tools.definitions.find(
      (one) => one.name === 'get_offer_details',
    )!.description;

    expect(description).toContain('lost_days — время рейсов съедает дни отдыха');
  });
});
TS
pnpm vitest run apps/api/src/ai/ai-offer-details-tool.spec.ts 2>&1 | grep -E "Tests |FAIL" | head -5
```

Expected: FAIL — поля `lost_days` нет. Настоящий вывод: `Tests  2 failed | 20 passed (22)` — оба новых теста (`lost_days` нет в выдаче и в описании).

- [ ] **Step 2: Поле и слова модели**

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
    ("} from './offer-contents-for-ai.js';\n",
     "} from './offer-contents-for-ai.js';\n"
     "import { lostDaysForAi } from './flight-days.js';\n"),
    ("            flight_back_options: flightsForAi(contents.backOptions ?? null),\n",
     "            flight_back_options: flightsForAi(contents.backOptions ?? null),\n"
     "            // The days of rest the times of the flights take (stage 10, part 6).\n"
     "            lost_days: lostDaysForAi(contents, {\n"
     "              checkIn: offer.checkIn,\n"
     "              checkOut: raw.checkOut ?? null,\n"
     "            }),\n"),
    ("есть flight_there_options — время по ним).",
     "есть flight_there_options — время по ним). lost_days — время рейсов съедает дни отдыха (прилёт туда поздно вечером или на следующий день, вылет обратно рано утром): рассказывая о рейсах, скажи об этом клиенту своими словами по этому тексту; null — дни не теряются или это не известно."),
])
print('edited')
PY
pnpm exec prettier --write apps/api/src/ai/ai-tools.ts apps/api/src/ai/ai-offer-details-tool.spec.ts > /dev/null
```

Expected: `edited`. Настоящий вывод: `edited`.

- [ ] **Step 3: Проверить**

Run: `pnpm vitest run apps/api/src/ai/ai-offer-details-tool.spec.ts apps/api/src/ai/flight-days.spec.ts 2>&1 | grep -E "Test Files |Tests |FAIL" | head -5; pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && echo types-ok`

Expected: PASS, `types-ok`. Настоящий вывод: `Test Files  2 passed (2)`, `Tests  29 passed (29)`; `types-ok`.

- [ ] **Step 4: Коммит**

```bash
git add apps/api/src/ai docs/superpowers/plans/2026-11-17-stage-10/06-flights-departures.md
git commit -q -m "feat(ai): get_offer_details tells the days of rest the times of the flights take

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
git log --oneline -1 | cut -c1-7
```

Настоящий вывод: `c119f71`.

---
### Task 3: Рейсы списка одним запросом: адаптер SAMO и `OfferContents.listFlights`

**Files:**
- Create: `apps/api/test/samo-adapter-offer-flights.int-spec.ts`
- Modify: `apps/api/src/suppliers/travel-supplier.ts`, `apps/api/src/suppliers/samo/samo-adapter.ts`, `apps/api/src/search/offer-contents.ts`, `apps/api/src/search/offer-contents.spec.ts`

- [ ] **Step 1: Написать падающие тесты**

Создайте `apps/api/test/samo-adapter-offer-flights.int-spec.ts`:

```ts
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { Secret } from '../src/config/secret.js';
import { SamoAdapter } from '../src/suppliers/samo/samo-adapter.js';
import {
  SAMO_TRANSPORT_DEFAULTS,
  SamoTransport,
  type SupplierLogger,
} from '../src/suppliers/samo/samo-transport.js';
import { SupplierError } from '../src/suppliers/supplier-error.js';
import type { SupplierFailure } from '../src/suppliers/supplier-error-log.js';
import { FakeSamoServer, SAMO_FIXTURES_DIR } from './support/fake-samo-server.js';

// Letters and digits only, like a real token.
const TOKEN = 'fakeSamoTokenOfferFlights0123456789';
const silent: SupplierLogger = { debug: () => undefined, warn: () => undefined };
const DETAILS_DIR = path.join(SAMO_FIXTURES_DIR, 'details');
const read = (file: string): Record<string, unknown> =>
  JSON.parse(readFileSync(path.join(DETAILS_DIR, file), 'utf8')) as Record<string, unknown>;
/** The id of the live price of the block tour of Phu Quoc: its CATCLAIM. */
const ID = (read('kompas.almaty-phuquoc.1.price.json')['price'] as { id: string }).id;

describe('SamoAdapter: the flights of an offer alone, one request (stage 10, part 6)', () => {
  let fake: FakeSamoServer;
  const failures: SupplierFailure[] = [];
  let adapter: SamoAdapter;

  beforeAll(async () => {
    fake = await FakeSamoServer.start(TOKEN);
    adapter = new SamoAdapter(
      new SamoTransport({
        supplierCode: 'kompas',
        credentials: { baseUrl: fake.baseUrl, token: new Secret(TOKEN) },
        logger: silent,
        limits: () => SAMO_TRANSPORT_DEFAULTS,
        onFailure: (failure) => failures.push(failure),
      }),
    );
  });

  afterEach(() => {
    fake.reset();
    failures.length = 0;
  });

  afterAll(async () => {
    await fake.close();
  });

  it('asks the monitor of the flights only, by CATCLAIM, and takes the flight there at the time of the price', async () => {
    fake.reply('FreightMonitor_FREIGHTSBYPACKET', {
      json: read('kompas.almaty-phuquoc.1.FreightMonitor_FREIGHTSBYPACKET.json'),
    });

    const chosen = await adapter.getOfferFlights({ externalId: ID, departureTimes: ['23:20'] });
    const open = await adapter.getOfferFlights({ externalId: ID });

    expect(fake.requests.map((request) => request.action)).toEqual([
      'FreightMonitor_FREIGHTSBYPACKET',
      'FreightMonitor_FREIGHTSBYPACKET',
    ]);
    expect(fake.requests.every((request) => request.params['CATCLAIM'] === ID)).toBe(true);
    expect(chosen?.there?.map((flight) => [flight.number, flight.arrival.time])).toEqual([
      ['VSV 5314', '08:30'],
    ]);
    expect(chosen?.there?.[0]?.arrivalDayShift).toBe(1);
    expect(chosen?.back?.map((flight) => flight.number)).toEqual(['VSV 5317']);
    expect(open?.there).toBeNull();
    expect(open?.thereOptions?.map((flight) => flight.number)).toEqual(['VSV 5316', 'VSV 5314']);
  });

  it('gives null when the request fails, and the failure goes to the log of the supplier', async () => {
    fake.reply('FreightMonitor_FREIGHTSBYPACKET', {
      status: 503,
      json: { error: 'Service Unavailable' },
    });

    expect(await adapter.getOfferFlights({ externalId: ID })).toBeNull();
    expect(failures.map((failure) => [failure.action, failure.code])).toEqual([
      ['FreightMonitor_FREIGHTSBYPACKET', 'unavailable'],
    ]);
  });

  it('refuses an id that cannot be a price before any request', async () => {
    await expect(adapter.getOfferFlights({ externalId: ' ' })).rejects.toBeInstanceOf(
      SupplierError,
    );
    expect(fake.requests).toHaveLength(0);
  });
});
```

Тесты `OfferContents.listFlights` — в конец `apps/api/src/search/offer-contents.spec.ts`:

```bash
python3 - <<'PY'
from pathlib import Path

path = Path('apps/api/src/search/offer-contents.spec.ts')
text = path.read_text()
old = ("import type {\n"
       "  SupplierContentsQuery,\n"
       "  SupplierOfferContents,\n"
       "  TravelSupplier,\n"
       "} from '../suppliers/travel-supplier.js';\n")
new = ("import { SupplierError } from '../suppliers/supplier-error.js';\n"
       "import type {\n"
       "  SupplierContentsQuery,\n"
       "  SupplierOfferContents,\n"
       "  SupplierOfferFlights,\n"
       "  TravelSupplier,\n"
       "} from '../suppliers/travel-supplier.js';\n")
if text.count(old) != 1:
    raise SystemExit('no single place for the imports')
text = text.replace(old, new)
old = "  contentsCurrencyOf,\n"
new = "  contentsCurrencyOf,\n  type FlightsOffer,\n  flightsKeyOf,\n"
if text.count(old) != 1:
    raise SystemExit('no single place for the import of contentsCurrencyOf')
text = text.replace(old, new)
text += '''
describe('the flights of a list, one request for the tour most of it has (stage 10, part 6)', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  /** An offer of a list: the block tour 8534 from Almaty on the 22nd for 7 nights, unless told. */
  const offerOf = (
    id: string,
    tour: string | null = '8534',
    more: Partial<FlightsOffer> = {},
  ): FlightsOffer => ({
    ...OFFER,
    id,
    externalOfferId: `0x${id.slice(-2)}`,
    request: { currencyId: '2', departureId: '9', ...(tour === null ? {} : { tourKey: tour }) },
    raw: { currencyId: '2', departureTimes: ['23:20'], checkOut: '2026-12-29' },
    checkIn: '2026-12-22',
    nights: 7,
    ...more,
  });
  const A = offerOf('019244c8-9f2e-7f1a-8a5b-6d6a5e2c7fa1');
  const B = offerOf('019244c8-9f2e-7f1a-8a5b-6d6a5e2c7fa2');
  const C = offerOf('019244c8-9f2e-7f1a-8a5b-6d6a5e2c7fa3', '271');
  const D = offerOf('019244c8-9f2e-7f1a-8a5b-6d6a5e2c7fa4', null);

  const FLIGHTS: SupplierOfferFlights = {
    there: [
      {
        date: '2026-12-22',
        number: 'VSV 5314',
        departure: { town: 'Алматы', code: 'ALA', time: '23:20' },
        arrival: { town: 'Фукуок', code: 'PQC', time: '08:30' },
        arrivalDayShift: 1,
        seats: 'yes',
      },
    ],
    back: null,
  };

  /** The service over one supplier whose adapter answers `answer` for the flights alone. */
  function flightsWith(
    answer: () => Promise<SupplierOfferFlights | null>,
    supplier: { enabled: boolean } = { enabled: true },
  ) {
    const asked: SupplierContentsQuery[] = [];
    const adapter = {
      capabilities: new Set(['offerContents']),
      getOfferContents: () => Promise.resolve(SAID),
      getOfferFlights: (query: SupplierContentsQuery) => {
        asked.push(query);
        return answer();
      },
    } as unknown as TravelSupplier;
    const suppliers = {
      findById: (id: string) =>
        Promise.resolve(id === SUPPLIER ? { id, enabled: supplier.enabled } : undefined),
      adapterFor: () => adapter,
    } as unknown as Pick<SuppliersService, 'findById' | 'adapterFor'>;
    const warned: Record<string, unknown>[] = [];
    const service = new OfferContents(suppliers, { warn: (fields) => warned.push(fields) });
    return { service, asked, warned };
  }

  it('groups the offers by the supplier, the city, the tour, the day, the nights and the times', () => {
    expect(flightsKeyOf(A)).toBe(flightsKeyOf(B));
    expect(flightsKeyOf(A)).not.toBe(flightsKeyOf(C));
    expect(flightsKeyOf(A)).not.toBe(flightsKeyOf({ ...A, nights: 8 }));
    expect(flightsKeyOf(A)).not.toBe(flightsKeyOf({ ...A, checkIn: '2026-12-29' }));
    expect(flightsKeyOf(A)).not.toBe(flightsKeyOf({ ...A, raw: { departureTimes: ['00:05'] } }));
    expect(flightsKeyOf(A)).not.toBe(
      flightsKeyOf({ ...A, request: { ...A.request, departureId: '912' } }),
    );
    expect(flightsKeyOf(D)).toBeUndefined();
  });

  it('asks once, for the first offer of the tour most of the list has, and keeps the flights 10 minutes', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const { service, asked } = flightsWith(() => Promise.resolve(FLIGHTS));

    const first = await service.listFlights([C, A, D, B], 1_000, { ask: true });
    const again = await service.listFlights([B, A], 1_000, { ask: false });
    vi.setSystemTime(Date.now() + OFFER_CONTENTS_TTL_MS + 1);
    await service.listFlights([A, B], 1_000, { ask: true });

    expect(asked).toEqual([
      { externalId: A.externalOfferId, departureTimes: ['23:20'] },
      { externalId: A.externalOfferId, departureTimes: ['23:20'] },
    ]);
    expect(first).toMatchObject({
      offerIds: [A.id, B.id],
      checkIn: '2026-12-22',
      checkOut: '2026-12-29',
      flights: { there: [{ number: 'VSV 5314', arrivalDayShift: 1 }], back: null },
    });
    expect(again?.flights).toEqual(first?.flights);
  });

  it('asks nothing for offers without a tour or when it may not, and takes the flights of contents already read', async () => {
    const { service, asked } = flightsWith(() => Promise.resolve(FLIGHTS));

    expect(await service.listFlights([D], 1_000, { ask: true })).toBeUndefined();
    expect(await service.listFlights([A, B], 1_000, { ask: false })).toBeUndefined();
    await service.forOffer(B, 1_000);
    const known = await service.listFlights([A, B], 1_000, { ask: false });

    expect(asked).toEqual([]);
    expect(known?.offerIds).toEqual([A.id, B.id]);
    expect(known?.flights.there?.[0]?.number).toBe('VSV 5229');
  });

  it('remembers a failure a minute: a null answer or an error is no flights, and the lists of that minute do not ask again', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    let answer: () => Promise<SupplierOfferFlights | null> = () => Promise.resolve(null);
    const { service, asked, warned } = flightsWith(() => answer());

    expect(await service.listFlights([A], 1_000, { ask: true })).toBeUndefined();
    expect(await service.listFlights([A], 1_000, { ask: true })).toBeUndefined();
    expect(asked).toHaveLength(1);

    vi.setSystemTime(Date.now() + OFFER_CONTENTS_RETRY_MS + 1);
    answer = () =>
      Promise.reject(
        new SupplierError({ code: 'timeout', action: 'FreightMonitor_FREIGHTSBYPACKET' }),
      );
    expect(await service.listFlights([A], 1_000, { ask: true })).toBeUndefined();
    expect(await service.listFlights([A], 1_000, { ask: true })).toBeUndefined();
    expect(asked).toHaveLength(2);

    vi.setSystemTime(Date.now() + OFFER_CONTENTS_RETRY_MS + 1);
    answer = () => Promise.resolve(FLIGHTS);
    expect((await service.listFlights([A], 1_000, { ask: true }))?.flights.there).toHaveLength(1);
    expect(asked).toHaveLength(3);
    expect(warned).toEqual([
      { offerId: A.id, code: 'failed' },
      { offerId: A.id, code: 'timeout' },
    ]);
  });

  it('waits the time of a list at most; an answer that comes later is kept for the next list', async () => {
    let answered: (flights: SupplierOfferFlights) => void = () => undefined;
    const { service, asked } = flightsWith(
      () => new Promise((resolve) => (answered = resolve)),
    );

    expect(await service.listFlights([A, B], 10, { ask: true })).toBeUndefined();
    answered(FLIGHTS);
    await new Promise((resolve) => setTimeout(resolve, 0));
    const later = await service.listFlights([A, B], 10, { ask: true });

    expect(asked).toHaveLength(1);
    expect(later?.flights.there?.[0]?.number).toBe('VSV 5314');
  });

  it('asks no supplier switched off', async () => {
    const { service, asked } = flightsWith(() => Promise.resolve(FLIGHTS), { enabled: false });

    expect(await service.listFlights([A, B], 1_000, { ask: true })).toBeUndefined();
    expect(asked).toEqual([]);
  });
});
'''
path.write_text(text)
print('edited')
PY
pnpm exec prettier --write apps/api/src/search/offer-contents.spec.ts apps/api/test/samo-adapter-offer-flights.int-spec.ts > /dev/null
pnpm vitest run apps/api/src/search/offer-contents.spec.ts 2>&1 | grep -E "Tests |FAIL" | head -5
```

Expected: FAIL — `listFlights`, `flightsKeyOf` и `getOfferFlights` нет. Настоящий вывод: `edited`; `Tests  6 failed | 8 passed (14)` — шесть новых тестов (`flightsKeyOf` и `listFlights` нет).

- [ ] **Step 2: Рейсы одним запросом у адаптера SAMO**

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
    ("  failed: number;\n}\n\n/** The offer whose contents are asked for",
     "  failed: number;\n}\n\n"
     "/** The flights of an offer alone (stage 10, part 6): those of its contents. */\n"
     "export type SupplierOfferFlights = Pick<\n"
     "  SupplierOfferContents,\n"
     "  'there' | 'back' | 'thereOptions' | 'backOptions'\n"
     ">;\n\n"
     "/** The offer whose contents are asked for"),
    ("  ): Promise<SupplierOfferContents>;\n}\n",
     "  ): Promise<SupplierOfferContents>;\n\n"
     "  /**\n"
     "   * `offerContents` too (stage 10, part 6): the flights there and back of an offer alone, one\n"
     "   * request — the flights of the tour of a list; null when it failed (logged as any failure). A\n"
     "   * call the caller cancelled rejects with its reason.\n"
     "   */\n"
     "  getOfferFlights?(\n"
     "    query: SupplierContentsQuery,\n"
     "    options?: SupplierCallOptions,\n"
     "  ): Promise<SupplierOfferFlights | null>;\n"
     "}\n"),
])

edit('apps/api/src/suppliers/samo/samo-adapter.ts', [
    ("  type SupplierOfferContents,\n",
     "  type SupplierOfferContents,\n  type SupplierOfferFlights,\n"),
    ("  /**\n   * A call whose answer may be missing (`getOfferContents`)",
     "  /**\n"
     "   * The flights there and back of an offer alone (stage 10, part 6): `FreightMonitor_FREIGHTSBYPACKET`\n"
     "   * by the id of the price, the flight there at a time of `departureTimes` as in\n"
     "   * getOfferContents — one request for the flights of the tour of an AI's list; null when it\n"
     "   * failed. An id that cannot be a price is refused before any request.\n"
     "   */\n"
     "  async getOfferFlights(\n"
     "    query: SupplierContentsQuery,\n"
     "    options: SupplierCallOptions = {},\n"
     "  ): Promise<SupplierOfferFlights | null> {\n"
     "    options.signal?.throwIfAborted();\n"
     "    const id = query.externalId.trim();\n"
     "    if (id === '' || id.length > SAMO_MAX_OFFER_ID_LENGTH) {\n"
     "      throw new SupplierError({\n"
     "        code: 'bad_request',\n"
     "        action: 'FreightMonitor_FREIGHTSBYPACKET',\n"
     "        detail: 'CATCLAIM must be the id of a price',\n"
     "      });\n"
     "    }\n"
     "    const flights = await this.#optional(\n"
     "      'FreightMonitor_FREIGHTSBYPACKET',\n"
     "      { CATCLAIM: id },\n"
     "      options,\n"
     "      (value) => readFlights(value, query.departureTimes),\n"
     "    );\n"
     "    return flights ?? null;\n"
     "  }\n\n"
     "  /**\n   * A call whose answer may be missing (`getOfferContents`)"),
])
print('edited')
PY
```

Expected: `edited`. Настоящий вывод: `edited`.

- [ ] **Step 3: `OfferContents.listFlights`**

Замените содержимое `apps/api/src/search/offer-contents.ts`:

```ts
import type {
  FlightLeg,
  FlightPoint,
  OfferContentsResponse,
  PackageItem,
  PaidExtra,
} from '@amin/contracts';
import { Inject, Injectable } from '@nestjs/common';
import { InjectPinoLogger } from 'nestjs-pino';
import { SupplierError } from '../suppliers/supplier-error.js';
import { SuppliersService } from '../suppliers/suppliers.service.js';
import type {
  SupplierExtra,
  SupplierFlight,
  SupplierFlightPoint,
  SupplierOfferContents,
  SupplierOfferFlights,
  SupplierPackageItem,
} from '../suppliers/travel-supplier.js';
import { readOfferRaw } from './offer-details.js';
import { kgsPriceOf } from './search-results.js';
import { addDays } from './search-plan.js';
import type { StoredOffer } from './search-store.js';

/*
 * What an offer is made of (stage 9, part 5): the lines of its package, its flights there and back
 * and its paid extras, asked of its supplier by the id of the offer (the adapter's
 * `getOfferContents`) for the AI's `get_offer_details` and the card of a tour. Nothing is stored:
 * an answer is kept in the memory of the process OFFER_CONTENTS_TTL_MS — a customer who asks again
 * in the same conversation is answered without the supplier — and callers that come while it is
 * asked share one request. The extras come in the currency of the price or in dollars, so the AI
 * names their price as it names the price of the tour, in its currency and, for the first, in som
 * by the rate of the offer.
 *
 * The flights of an AI's list (stage 10, part 6: `listFlights`): the flights of an offer are those
 * of its tour on its day for its nights — the monitor of the flights of SAMO is of the tour, not of
 * the hotel —, so one request for the first offer of the tour most of the list has tells them for
 * every offer of it (flightsKeyOf); kept OFFER_CONTENTS_TTL_MS by that key, or taken from the
 * contents of any offer of it already read.
 */

/** How long an answer is used: the seats and the prices of the extras change. */
export const OFFER_CONTENTS_TTL_MS = 10 * 60 * 1_000;
/** How long the AI's tool waits for the supplier; the request goes on after it. */
export const OFFER_CONTENTS_AI_WAIT_MS = 8_000;
/** How long the card of a tour waits: less than the supplier's request time by default (15 s). */
export const OFFER_CONTENTS_CARD_WAIT_MS = 12_000;
/** Offers whose answer is kept at most; the oldest is forgotten first. */
export const OFFER_CONTENTS_KEPT = 500;
/** How long an answer some request of which failed is used: the next caller asks again soon. */
export const OFFER_CONTENTS_RETRY_MS = 60 * 1_000;
/**
 * How long the AI's list waits for the flights of its tour (stage 10, part 6): the list goes
 * without what they tell after it; the request goes on and keeps its answer for the next list.
 */
export const LIST_FLIGHTS_WAIT_MS = 4_000;

/** What of an offer the contents need. */
export type ContentsOffer = Pick<
  StoredOffer,
  'id' | 'supplierId' | 'externalOfferId' | 'currency' | 'fxRate' | 'request' | 'raw'
>;

/** What of an offer of a list its flights need (stage 10, part 6): its day and nights too. */
export type FlightsOffer = ContentsOffer & Pick<StoredOffer, 'checkIn' | 'nights'>;

/** The flights of an offer as the AI reads them. */
export type OfferFlights = Pick<
  OfferContentsResponse,
  'there' | 'back' | 'thereOptions' | 'backOptions'
>;

/**
 * The flights of the offers of a list of one tour, day and nights (stage 10, part 6): the ids of
 * those offers, their flights and the dates of their trip.
 */
export interface ListFlights {
  offerIds: string[];
  flights: OfferFlights;
  checkIn: string;
  checkOut: string;
}

const NOTHING = { items: null, there: null, back: null, extras: null } as const;
const OFF: OfferContentsResponse = { status: 'off', ...NOTHING };
const UNAVAILABLE: OfferContentsResponse = { status: 'unavailable', ...NOTHING };

/** The contents as nobody has them: what the tools get where there is no service (tests). */
export const NO_OFFER_CONTENTS: Pick<OfferContents, 'forOffer'> = {
  forOffer: () => Promise.resolve(OFF),
};

/** Where the service writes its line of a failure (an id and a code). PinoLogger fits it. */
export interface OfferContentsLogger {
  warn(fields: Record<string, unknown>, message: string): void;
}

/**
 * The supplier's id of the currency the extras of an offer are asked in: of its price (`currencyId`
 * of `offers.raw`, stage 9, part 5), else of its search (`request.currencyId`: the offers stored
 * before) — whose extras of another currency are then left out; none — the supplier's own.
 */
export function contentsCurrencyOf(
  offer: Pick<StoredOffer, 'request' | 'raw'>,
): string | undefined {
  const own = readOfferRaw(offer.raw).currencyId;
  if (own !== undefined) return own;
  const asked = offer.request['currencyId'];
  return typeof asked === 'string' && /^\d+$/u.test(asked) ? asked : undefined;
}

/**
 * The key of the flights of an offer (stage 10, part 6): its supplier, its city of departure, its
 * tour, its day, its nights and the times of the flight there of its price (`listTime`: the flight
 * there among those of the day); undefined — the offer has no tour (`request.tourKey`), its flights
 * are its own.
 */
export function flightsKeyOf(
  offer: Pick<StoredOffer, 'supplierId' | 'request' | 'raw' | 'checkIn' | 'nights'>,
): string | undefined {
  const tour = offer.request['tourKey'];
  if (typeof tour !== 'string' && typeof tour !== 'number') return undefined;
  const departure = offer.request['departureId'];
  return JSON.stringify([
    offer.supplierId,
    typeof departure === 'string' || typeof departure === 'number' ? String(departure) : '',
    String(tour),
    offer.checkIn,
    offer.nights,
    readOfferRaw(offer.raw).departureTimes ?? [],
  ]);
}

const itemOf = (item: SupplierPackageItem): PackageItem => ({
  kind: item.kind,
  name: item.name,
  dateFrom: item.dateFrom ?? null,
  dateTo: item.dateTo ?? null,
  url: item.url ?? null,
  stopped: item.stopped,
});

const pointOf = (point: SupplierFlightPoint): FlightPoint => ({
  town: point.town ?? null,
  airport: point.airport ?? null,
  code: point.code ?? null,
  terminal: point.terminal ?? null,
  time: point.time ?? null,
});

const legOf = (flight: SupplierFlight): FlightLeg => ({
  date: flight.date ?? null,
  number: flight.number,
  airline: flight.airline ?? null,
  aircraft: flight.aircraft ?? null,
  departure: pointOf(flight.departure),
  arrival: pointOf(flight.arrival),
  arrivalDayShift: flight.arrivalDayShift,
  seats: flight.seats,
  baggageKg: flight.baggageKg ?? null,
  handBaggageKg: flight.handBaggageKg ?? null,
});

/** The flights the supplier said, as the card and the AI read them. */
function flightsOf(said: SupplierOfferFlights): OfferFlights {
  return {
    there: said.there?.map(legOf) ?? null,
    back: said.back?.map(legOf) ?? null,
    // The flights of a day to choose from (stage 9, part 5b), only when there are some.
    ...(said.thereOptions === undefined ? {} : { thereOptions: said.thereOptions.map(legOf) }),
    ...(said.backOptions === undefined ? {} : { backOptions: said.backOptions.map(legOf) }),
  };
}

/** The flights of contents read (stage 10, part 6). */
function flightsOfContents(contents: OfferContentsResponse): OfferFlights {
  return {
    there: contents.there,
    back: contents.back,
    ...(contents.thereOptions === undefined ? {} : { thereOptions: contents.thereOptions }),
    ...(contents.backOptions === undefined ? {} : { backOptions: contents.backOptions }),
  };
}

/**
 * What the supplier said, as the card and the AI read it: the extras in the currency of the price
 * or in dollars (any other is left out), each named in the currency it came in, with its som price
 * by the rate of the offer when it is in the currency of the price (there is no rate of dollars
 * for a tour in euros).
 */
export function toOfferContents(
  contents: SupplierOfferContents,
  offer: Pick<StoredOffer, 'currency' | 'fxRate'>,
): OfferContentsResponse {
  const currency = offer.currency.trim().toUpperCase();
  const same = (extra: SupplierExtra): boolean => extra.currency.trim().toUpperCase() === currency;
  // The currency of the tour or dollars (owner, 2026-11-17: «в долларах тоже можно»); any other is left out.
  const extras = (contents.extras ?? []).filter(
    (extra) => same(extra) || extra.currency.trim().toUpperCase() === 'USD',
  );
  const extraOf = (extra: SupplierExtra): PaidExtra => ({
    group: extra.group,
    name: extra.name,
    title: extra.title,
    price: extra.price,
    // As the supplier priced it; the rate of the offer is of the currency of the tour only.
    currency: same(extra) ? offer.currency : extra.currency.trim().toUpperCase(),
    priceKgs: offer.fxRate === null || !same(extra) ? null : kgsPriceOf(extra.price, offer.fxRate),
    required: extra.required,
    dateFrom: extra.dateFrom ?? null,
    dateTo: extra.dateTo ?? null,
    url: extra.url ?? null,
  });
  return {
    status: 'found',
    items: contents.items?.map(itemOf) ?? null,
    ...flightsOf(contents),
    extras: extras.length === 0 ? null : extras.map(extraOf),
  };
}

/** `promise`, or `late` when it takes longer than `ms`; it goes on either way. It never rejects. */
function within<T>(promise: Promise<T>, ms: number, late: T): Promise<T> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(late), ms);
    void promise.then((value) => {
      clearTimeout(timer);
      resolve(value);
    });
  });
}

/** Keeps `value` under `key` until `until`, forgetting the oldest beyond OFFER_CONTENTS_KEPT. */
function keep<T>(
  kept: Map<string, { until: number; value: T }>,
  key: string,
  value: T,
  ttlMs: number,
): void {
  kept.delete(key);
  if (kept.size >= OFFER_CONTENTS_KEPT) {
    const [oldest] = kept.keys();
    if (oldest !== undefined) kept.delete(oldest);
  }
  kept.set(key, { until: Date.now() + ttlMs, value });
}

@Injectable()
export class OfferContents {
  /** The answers, by the id of the offer, and until when each is used. */
  readonly #kept = new Map<string, { until: number; value: OfferContentsResponse }>();
  /** Requests under way, by the id of the offer: callers that come meanwhile share one. */
  readonly #loading = new Map<string, Promise<OfferContentsResponse>>();
  /** The flights of the tours of the lists, by flightsKeyOf (stage 10, part 6). */
  readonly #flights = new Map<string, { until: number; value: OfferFlights }>();
  /** Until when a failed request of flights is not repeated, by flightsKeyOf. */
  readonly #flightsFailed = new Map<string, number>();
  /** Requests of flights under way, by flightsKeyOf. */
  readonly #flightsLoading = new Map<string, Promise<OfferFlights | null>>();

  constructor(
    @Inject(SuppliersService)
    private readonly suppliers: Pick<SuppliersService, 'findById' | 'adapterFor'>,
    @InjectPinoLogger(OfferContents.name) private readonly logger: OfferContentsLogger,
  ) {}

  /**
   * What the offer is made of: the answer kept, else one request to its supplier, waited for
   * `waitMs` at most (then `unavailable`, while the request goes on and keeps its answer for the
   * next caller). `off` — the supplier is switched off or cannot tell.
   */
  forOffer(offer: ContentsOffer, waitMs: number): Promise<OfferContentsResponse> {
    const kept = this.#kept.get(offer.id);
    if (kept !== undefined && kept.until > Date.now()) return Promise.resolve(kept.value);
    let loading = this.#loading.get(offer.id);
    if (loading === undefined) {
      loading = this.#ask(offer).finally(() => {
        this.#loading.delete(offer.id);
      });
      this.#loading.set(offer.id, loading);
    }
    return within(loading, waitMs, UNAVAILABLE);
  }

  /**
   * The flights of an AI's list (stage 10, part 6): of the offers of one flightsKeyOf — the most of
   * `offers`, the first of them on a tie —, from the contents of any of them already read, from
   * those kept, else (`ask` — the search left a request of its limit) one request for the first of
   * them, waited for `waitMs` at most; undefined — no offer has a tour, nothing known and nothing
   * asked, a failure, or no answer in time (the request goes on and keeps its answer).
   */
  async listFlights(
    offers: readonly FlightsOffer[],
    waitMs: number,
    options: { ask: boolean },
  ): Promise<ListFlights | undefined> {
    const groups = new Map<string, FlightsOffer[]>();
    for (const offer of offers) {
      const key = flightsKeyOf(offer);
      if (key !== undefined) groups.set(key, [...(groups.get(key) ?? []), offer]);
    }
    let best: [string, FlightsOffer[]] | undefined;
    for (const group of groups) {
      if (best === undefined || group[1].length > best[1].length) best = group;
    }
    if (best === undefined) return undefined;
    const [key, group] = best;
    const first = group[0]!;
    const failedUntil = this.#flightsFailed.get(key);
    const flights =
      this.#knownFlights(key, group) ??
      (options.ask && !(failedUntil !== undefined && failedUntil > Date.now())
        ? await this.#flightsOf(key, first, waitMs)
        : undefined);
    if (flights === undefined) return undefined;
    return {
      offerIds: group.map((offer) => offer.id),
      flights,
      checkIn: first.checkIn,
      checkOut: readOfferRaw(first.raw).checkOut ?? addDays(first.checkIn, first.nights),
    };
  }

  /** The flights of a group known without a request: of contents read, or kept by its key. */
  #knownFlights(key: string, group: readonly FlightsOffer[]): OfferFlights | undefined {
    const now = Date.now();
    for (const offer of group) {
      const kept = this.#kept.get(offer.id);
      if (kept !== undefined && kept.until > now && kept.value.status === 'found') {
        return flightsOfContents(kept.value);
      }
    }
    const kept = this.#flights.get(key);
    return kept !== undefined && kept.until > now ? kept.value : undefined;
  }

  /** One request of the flights of `offer` for its key, shared, waited for `waitMs` at most. */
  async #flightsOf(
    key: string,
    offer: FlightsOffer,
    waitMs: number,
  ): Promise<OfferFlights | undefined> {
    let loading = this.#flightsLoading.get(key);
    if (loading === undefined) {
      loading = this.#askFlights(key, offer).finally(() => {
        this.#flightsLoading.delete(key);
      });
      this.#flightsLoading.set(key, loading);
    }
    return (await within(loading, waitMs, null)) ?? undefined;
  }

  /** Asks the supplier the flights alone and keeps them by `key`; never throws (a failure is null). */
  async #askFlights(key: string, offer: FlightsOffer): Promise<OfferFlights | null> {
    try {
      const supplier = await this.suppliers.findById(offer.supplierId);
      const adapter = supplier?.enabled === true ? this.suppliers.adapterFor(supplier) : undefined;
      if (adapter?.getOfferFlights === undefined || !adapter.capabilities.has('offerContents')) {
        return null;
      }
      const times = readOfferRaw(offer.raw).departureTimes;
      const said = await adapter.getOfferFlights({
        externalId: offer.externalOfferId,
        ...(times === undefined ? {} : { departureTimes: times }),
      });
      if (said === null) {
        this.logger.warn({ offerId: offer.id, code: 'failed' }, 'offer flights not read');
        this.#flightsFailedFor(key);
        return null;
      }
      const flights = flightsOf(said);
      keep(this.#flights, key, flights, OFFER_CONTENTS_TTL_MS);
      return flights;
    } catch (error) {
      this.logger.warn(
        { offerId: offer.id, code: error instanceof SupplierError ? error.code : 'internal' },
        'offer flights not read',
      );
      this.#flightsFailedFor(key);
      return null;
    }
  }

  /** Remembers a failed request of flights OFFER_CONTENTS_RETRY_MS: the next lists do not wait for it. */
  #flightsFailedFor(key: string): void {
    this.#flightsFailed.delete(key);
    if (this.#flightsFailed.size >= OFFER_CONTENTS_KEPT) {
      const [oldest] = this.#flightsFailed.keys();
      if (oldest !== undefined) this.#flightsFailed.delete(oldest);
    }
    this.#flightsFailed.set(key, Date.now() + OFFER_CONTENTS_RETRY_MS);
  }

  /** Asks the supplier and keeps a `found` answer; never throws (a failure is `unavailable`). */
  async #ask(offer: ContentsOffer): Promise<OfferContentsResponse> {
    try {
      const supplier = await this.suppliers.findById(offer.supplierId);
      const adapter = supplier?.enabled === true ? this.suppliers.adapterFor(supplier) : undefined;
      if (adapter?.getOfferContents === undefined || !adapter.capabilities.has('offerContents')) {
        return OFF;
      }
      const currencyId = contentsCurrencyOf(offer);
      const times = readOfferRaw(offer.raw).departureTimes;
      const said = await adapter.getOfferContents({
        externalId: offer.externalOfferId,
        ...(currencyId === undefined ? {} : { currencyId }),
        // The flight there of the price among the flights of its day (stage 9, part 5b).
        ...(times === undefined ? {} : { departureTimes: times }),
      });
      // Every request failed: nothing was said, the supplier did not answer — asked again next time.
      if (said.failed >= 3) {
        this.logger.warn({ offerId: offer.id, code: 'failed' }, 'offer contents not read');
        return UNAVAILABLE;
      }
      const contents = toOfferContents(said, offer);
      keep(
        this.#kept,
        offer.id,
        contents,
        said.failed === 0 ? OFFER_CONTENTS_TTL_MS : OFFER_CONTENTS_RETRY_MS,
      );
      return contents;
    } catch (error) {
      this.logger.warn(
        { offerId: offer.id, code: error instanceof SupplierError ? error.code : 'internal' },
        'offer contents not read',
      );
      return UNAVAILABLE;
    }
  }
}
```

- [ ] **Step 4: Проверить**

Run: `pnpm exec prettier --write apps/api/src/search/offer-contents.ts apps/api/src/suppliers > /dev/null; pnpm vitest run apps/api/src/search/offer-contents.spec.ts apps/api/test/samo-adapter-offer-flights.int-spec.ts apps/api/test/samo-adapter-offer-contents.int-spec.ts apps/api/test/offer-contents-api.int-spec.ts 2>&1 | grep -E "Test Files |Tests |FAIL" | head -5; pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && echo types-ok`

Expected: PASS, `types-ok`. Настоящий вывод: `Test Files  4 passed (4)`, `Tests  29 passed (29)`; `types-ok`.

- [ ] **Step 5: Коммит**

```bash
git add apps/api/src apps/api/test docs/superpowers/plans/2026-11-17-stage-10/06-flights-departures.md
git commit -q -m "feat(search): the flights of the tour of a list, one request of the monitor of the flights, kept by tour, day and nights

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
git log --oneline -1 | cut -c1-7
```

Настоящий вывод: `4270472`.

---
### Task 4: `search_tours`: потерянные дни списка, другие города вылета, правило модели

**Files:**
- Create: `apps/api/src/ai/ai-list-flights.spec.ts`
- Modify: `apps/api/src/ai/ai-tools.ts`, `apps/api/src/ai/ai-context.ts`

- [ ] **Step 1: Написать падающие тесты**

Создайте `apps/api/src/ai/ai-list-flights.spec.ts`:

```ts
import {
  type FlightLeg,
  SETTINGS,
  type OfferSummary,
  type SearchQuery,
  type SearchResults,
  type SettingKey,
  settingDefinition,
} from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import {
  type FlightsOffer,
  LIST_FLIGHTS_WAIT_MS,
  type ListFlights,
  type OfferContents,
} from '../search/offer-contents.js';
import { AI_RULES } from './ai-context.js';
import { AiTools } from './ai-tools.js';
import type { ShownOffer } from './conversation-offers.js';

/*
 * The days of rest the flights of a list take and the other cities that sell its direction (stage
 * 10, part 6: the agency's corrections 1 and 2): what search_tours tells the model of them.
 */

const unused = () => Promise.reject(new Error('not used by this test'));
const settings = {
  get: (key: SettingKey) => Promise.resolve(settingDefinition(key).default),
} as never;
const CONTEXT = { conversationId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d12' };
const SEARCH_ID = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f00';

const summaryOf = (at: number, hotel: string, price: number): OfferSummary => ({
  id: `019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f0${at + 1}`,
  supplier: 'kompas',
  hotel,
  resort: 'Санья',
  stars: 5,
  category: '5*',
  room: 'Deluxe',
  meal: 'BB',
  checkIn: '2026-12-31',
  nights: 7,
  adults: 2,
  childrenAges: [],
  price,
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
const OFFERS = [
  summaryOf(0, 'Yalong Pearl Hotel', 1_266),
  summaryOf(1, 'Sanya Coral Bay Resort', 1_483),
  summaryOf(2, 'Haitang Garden Resort', 1_738),
];

/** An offer of the results as the current list holds it: the block tour 8801 of Hainan. */
const shownOf = (offer: OfferSummary, at: number): ShownOffer => ({
  id: offer.id,
  searchId: SEARCH_ID,
  rank: at + 1,
  supplierId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e01',
  supplierCode: offer.supplier,
  externalOfferId: `0x${at}`,
  request: { departureId: '912', tourKey: '8801' },
  hotelExternalId: String(at + 1),
  hotelName: offer.hotel,
  resortExternalId: '113',
  resortName: offer.resort,
  stars: offer.stars,
  category: offer.category,
  room: offer.room,
  meal: offer.meal,
  checkIn: offer.checkIn,
  nights: offer.nights,
  adults: offer.adults,
  childrenAges: offer.childrenAges,
  price: offer.price,
  currency: offer.currency,
  priceKgs: offer.priceKgs,
  fxRate: offer.kgsRate,
  hotelAvailability: offer.hotelAvailability,
  flightThere: offer.flightThere,
  flightBack: offer.flightBack,
  instantConfirmation: offer.instantConfirmation,
  raw: {
    tour: 'CN: Хайнань из Бишкека (BLOCK)',
    departureTimes: ['17:35'],
    checkOut: '2027-01-07',
  },
  hotelKey: null,
  createdAt: new Date('2026-10-14T05:00:00.000Z'),
  number: at + 1,
  list: 1,
  index: at + 1,
  current: true,
});

const resultsOf = (requests: number, cached = false): SearchResults => ({
  kind: 'results',
  searchId: SEARCH_ID,
  partial: false,
  cached,
  searchedAt: '2026-10-14T05:00:00.000Z',
  suppliers: [
    {
      supplier: 'kompas',
      name: 'Kompas',
      outcome: 'ok',
      requests,
      offers: 3,
      narrowed: false,
      error: null,
      busy: false,
      skipReason: null,
    },
  ],
  total: 3,
  offers: OFFERS,
});

const leg = (date: string, departs: string, lands: string): FlightLeg => ({
  date,
  number: 'EV 3301',
  airline: 'Eval Air',
  aircraft: null,
  departure: { town: null, airport: null, code: null, terminal: null, time: departs },
  arrival: { town: null, airport: null, code: null, terminal: null, time: lands },
  arrivalDayShift: 0,
  seats: 'yes',
  baggageKg: null,
  handBaggageKg: null,
});
/** The flights of the first two offers: a landing at 23:55, the flight back at 08:00. */
const LATE: ListFlights = {
  offerIds: [OFFERS[0]!.id, OFFERS[1]!.id],
  flights: {
    there: [leg('2026-12-31', '17:35', '23:55')],
    back: [leg('2027-01-07', '08:00', '13:10')],
  },
  checkIn: '2026-12-31',
  checkOut: '2027-01-07',
};
const DAY: ListFlights = {
  ...LATE,
  flights: {
    there: [leg('2026-12-31', '07:40', '14:30')],
    back: [leg('2027-01-07', '15:30', '19:20')],
  },
};

/** The tools over the results; the flights of the list and the cities of the catalog as given. */
function toolsWith(
  results: SearchResults,
  flights: ListFlights | undefined,
  departuresTo?: string[],
) {
  const asked: { ids: string[]; waitMs: number; ask: boolean }[] = [];
  const searched: SearchQuery[] = [];
  const contents: Pick<OfferContents, 'forOffer' | 'listFlights'> = {
    forOffer: unused,
    listFlights: (offers: readonly FlightsOffer[], waitMs, options) => {
      asked.push({ ids: offers.map((offer) => offer.id), waitMs, ask: options.ask });
      return Promise.resolve(flights);
    },
  };
  let numbered = false;
  const tools = new AiTools(
    {
      search: (query) => {
        searched.push(query);
        return Promise.resolve(results);
      },
      ...(departuresTo === undefined ? {} : { departuresTo: () => Promise.resolve(departuresTo) }),
    },
    { options: unused },
    {
      number: (_id, ids) => {
        numbered = true;
        return Promise.resolve(new Map(ids.map((id, index) => [id, index + 1])));
      },
      find: unused,
      current: () => Promise.resolve(numbered ? OFFERS.map(shownOf) : []),
    },
    settings,
    { create: unused },
    { active: unused },
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    contents,
  );
  return { tools, asked, searched };
}

const HAINAN = JSON.stringify({
  departure: null,
  country: 'Китай',
  resorts: [],
  check_in_from: '2026-12-31',
  check_in_to: '2026-12-31',
  nights_from: 7,
  nights_to: 7,
  adults: 2,
  children_ages: [],
  meals: [],
  stars: [],
  budget_max: null,
  budget_currency: null,
  destination: 'Хайнань',
  new_year: false,
  direction: null,
  cheaper: false,
});

describe('the days of rest the flights of a list take (stage 10, part 6)', () => {
  it('tells the model one line of them and marks the offers of that tour, asking the flights of the list once', async () => {
    const { tools, asked } = toolsWith(resultsOf(2), LATE);

    const result = await tools.call('search_tours', HAINAN, CONTEXT);

    expect(asked).toEqual([
      { ids: OFFERS.map((offer) => offer.id), waitMs: LIST_FLIGHTS_WAIT_MS, ask: true },
    ]);
    expect(result.output['lost_days']).toBe(
      'Прилёт туда в 23:55 — первый день отдыха теряется. Вылет обратно в 08:00 — последний тоже. Дней отдыха на месте: 6 из 8 дней поездки.',
    );
    const offers = result.output['offers'] as Record<string, unknown>[];
    expect(offers.map((offer) => offer['lost_days'] ?? null)).toEqual([true, true, null]);
    expect(result.list).toBeDefined();
  });

  it('tells nothing when the flights take no day, or are not known', async () => {
    for (const flights of [DAY, undefined]) {
      const result = await toolsWith(resultsOf(2), flights).tools.call(
        'search_tours',
        HAINAN,
        CONTEXT,
      );
      expect(result.output).not.toHaveProperty('lost_days');
      const offers = result.output['offers'] as Record<string, unknown>[];
      expect(offers.some((offer) => 'lost_days' in offer)).toBe(false);
    }
  });

  it('asks no supplier when the search spent every request of its limit; a search of the cache asks', async () => {
    const limit = SETTINGS['search.maxRequestsPerSearch'].default;
    const spent = toolsWith(resultsOf(limit), LATE);
    const cached = toolsWith(resultsOf(limit, true), LATE);

    await spent.tools.call('search_tours', HAINAN, CONTEXT);
    await cached.tools.call('search_tours', HAINAN, CONTEXT);

    expect(spent.asked.map((one) => one.ask)).toEqual([false]);
    expect(cached.asked.map((one) => one.ask)).toEqual([true]);
  });
});

describe('the other cities that sell the direction (stage 10, part 6)', () => {
  it('names the cities of the setting the catalog sells it from, and searches none of them', async () => {
    const { tools, searched } = toolsWith(resultsOf(2), undefined, ['Бишкек', 'Алматы', 'Ош']);

    const result = await tools.call('search_tours', HAINAN, CONTEXT);

    expect(result.output['other_departures']).toEqual(['Алматы']);
    expect(searched.map((query) => query.departure)).toEqual(['Бишкек']);
  });

  it('names none when no other city of the setting sells it, or there is no catalog', async () => {
    const only = await toolsWith(resultsOf(2), undefined, ['Бишкек', 'Ош']).tools.call(
      'search_tours',
      HAINAN,
      CONTEXT,
    );
    const none = await toolsWith(resultsOf(2), undefined).tools.call(
      'search_tours',
      HAINAN,
      CONTEXT,
    );

    expect(only.output).not.toHaveProperty('other_departures');
    expect(none.output).not.toHaveProperty('other_departures');
  });

  it('names them too when nothing was found from the city of the customer', async () => {
    const { tools } = toolsWith({ ...resultsOf(2), total: 0, offers: [] }, undefined, [
      'Бишкек',
      'Алматы',
    ]);

    const result = await tools.call('search_tours', HAINAN, CONTEXT);

    expect(result.output['status']).toBe('nothing_found');
    expect(result.output['other_departures']).toEqual(['Алматы']);
  });

  it('tells the model when to say them in the rules and in the description of search_tours', () => {
    const { tools } = toolsWith(resultsOf(2), undefined);
    const description = tools.definitions.find((one) => one.name === 'search_tours')!.description;

    expect(description).toContain('other_departures — направление продаётся и из этих городов');
    expect(description).toContain('lost_days — время рейсов тура съедает дни отдыха');
    expect(AI_RULES).toContain(
      '- Время рейсов: lost_days в ответе search_tours, choose_offers или get_offer_details',
    );
    expect(AI_RULES).toContain('Вылет из другого города (other_departures) предлагай не сразу');
    expect(AI_RULES).toContain(
      'из его города ничего не нашлось (nothing_found), а other_departures есть — сразу предложи поискать оттуда',
    );
    expect(AI_RULES).toContain('(no_route — как сказано в его message)');
    expect(AI_RULES).not.toContain('other_departures, departures_with_route');
  });
});
```

Run: `pnpm exec prettier --write apps/api/src/ai/ai-list-flights.spec.ts > /dev/null; pnpm vitest run apps/api/src/ai/ai-list-flights.spec.ts 2>&1 | grep -E "Tests |FAIL" | head -5`

Expected: FAIL — `lost_days` и `other_departures` нет. Настоящий вывод: `Tests  4 failed | 2 passed (6)` — четыре теста о `lost_days`, `other_departures` и словах модели (два теста «ничего не говорит» проходят и до кода).

- [ ] **Step 2: Рейсы списка, другие города и слова модели**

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
    ("  NO_OFFER_CONTENTS,\n  OFFER_CONTENTS_AI_WAIT_MS,\n",
     "  LIST_FLIGHTS_WAIT_MS,\n  NO_OFFER_CONTENTS,\n  OFFER_CONTENTS_AI_WAIT_MS,\n"),
    ("    private readonly contents: Pick<OfferContents, 'forOffer'> = NO_OFFER_CONTENTS,\n",
     "    private readonly contents: Pick<OfferContents, 'forOffer'> &\n"
     "      Partial<Pick<OfferContents, 'listFlights'>> = NO_OFFER_CONTENTS,\n"),
    ("  query: SearchQuery;\n  departure: string;\n}\n",
     "  query: SearchQuery;\n  departure: string;\n"
     "  /**\n"
     "   * The flights of the tour of the list may be asked of its supplier (stage 10, part 6): `ask` —\n"
     "   * the search left a request of its limit, or came from the cache; none — not looked for.\n"
     "   */\n"
     "  flights?: { ask: boolean };\n}\n"),
    ("    const ratings = (await this.links.ratingsFor?.(listed)) ?? new Map<string, HotelRating>();\n",
     "    // The ratings of the guests, and the days of rest the flights of its tour take (stage 10, part 6).\n"
     "    const [rated, lost] = await Promise.all([\n"
     "      this.links.ratingsFor?.(listed),\n"
     "      this.#lostDays(listed, setup),\n"
     "    ]);\n"
     "    const ratings = rated ?? new Map<string, HotelRating>();\n"),
    ("          room_choice: choiceForAi(choices[offer.id], choiceLineOf(offer), offer),\n"
     "        };\n      }),\n      tail: {\n",
     "          room_choice: choiceForAi(choices[offer.id], choiceLineOf(offer), offer),\n"
     "          // The flights of its tour take days of rest: `lost_days` of the list (stage 10, part 6).\n"
     "          ...(lost?.ids.has(offer.id) === true ? { lost_days: true } : {}),\n"
     "        };\n      }),\n      tail: {\n"
     "        ...(lost === undefined ? {} : { lost_days: lost.say }),\n"),
    ("""  async #fallbackDeparture(
    country: string,
    departure: string,
  ): Promise<{ city: string | null; cities: string[] }> {
    if (this.search.departuresTo === undefined) return { city: null, cities: [] };
    const [cities, setting] = await Promise.all([
      this.search.departuresTo(country),
      this.settings.get('search.fallbackDepartures'),
    ]);
    const same = (one: string, other: string) => normalizeName(one) === normalizeName(other);
    const wanted = fallbackCities(setting.cities).slice(0, FALLBACK_DEPARTURES_MAX);
    const city = wanted.find(
      (name) => !same(name, departure) && cities.some((sold) => same(sold, name)),
    );
    return {
      city: city === undefined ? null : cities.find((sold) => same(sold, city))!,
      cities,
    };
  }
""",
     """  async #fallbackDeparture(
    country: string,
    departure: string,
  ): Promise<{ city: string | null; cities: string[] }> {
    const { others, cities } = await this.#salesFrom(country, departure);
    return { city: others[0] ?? null, cities };
  }

  /**
   * The cities of `search.fallbackDepartures` other than `departure` that a supplier switched on
   * sells `country` from, in the order of the setting and by the names of the catalog (stage 10,
   * part 6: `other_departures`; the first is the city of #fallbackDeparture), and every city it is
   * sold from: the catalog only, no supplier is asked.
   */
  async #salesFrom(
    country: string,
    departure: string,
  ): Promise<{ others: string[]; cities: string[] }> {
    if (this.search.departuresTo === undefined) return { others: [], cities: [] };
    const [cities, setting] = await Promise.all([
      this.search.departuresTo(country),
      this.settings.get('search.fallbackDepartures'),
    ]);
    const same = (one: string, other: string) => normalizeName(one) === normalizeName(other);
    const others = fallbackCities(setting.cities)
      .slice(0, FALLBACK_DEPARTURES_MAX)
      .filter((name) => !same(name, departure))
      .flatMap((name) => cities.filter((sold) => same(sold, name)).slice(0, 1));
    return { others, cities };
  }

  /**
   * The days of rest the flights of the tour most of a list has take (stage 10, part 6): their
   * flights from OfferContents (one request, or none: known, or `setup.flights.ask` false) within
   * LIST_FLIGHTS_WAIT_MS, the words for the model and the offers of that tour; undefined — not
   * looked for, nothing lost, not known, or no answer in time.
   */
  async #lostDays(
    listed: readonly ShownOffer[],
    setup: ListSetup,
  ): Promise<{ say: string; ids: ReadonlySet<string> } | undefined> {
    if (
      this.contents.listFlights === undefined ||
      setup.flights === undefined ||
      listed.length === 0
    ) {
      return undefined;
    }
    const got = await this.contents.listFlights(listed, LIST_FLIGHTS_WAIT_MS, setup.flights);
    if (got === undefined) return undefined;
    const say = lostDaysForAi(got.flights, got);
    return say === null ? undefined : { say, ids: new Set(got.offerIds) };
  }
"""),
    ("""        const [pageSize, modelPicks] = await Promise.all([
          this.settings.get('search.offersForAi'),
          this.settings.get('search.modelPicks'),
        ]);
""",
     """        const [pageSize, modelPicks, requestLimit] = await Promise.all([
          this.settings.get('search.offersForAi'),
          this.settings.get('search.modelPicks'),
          // A request of the flights of the list's tour is within it (stage 10, part 6).
          this.settings.get('search.maxRequestsPerSearch'),
        ]);
"""),
    ("        const head = {\n          status: found.total === 0 ? 'nothing_found' : 'found',\n",
     "        // The other cities the direction is sold from (stage 10, part 6): told, not searched.\n"
     "        const others =\n"
     "          moved === undefined\n"
     "            ? (await this.#salesFrom(query.data.country, query.data.departure)).others\n"
     "            : [];\n"
     "        const head = {\n          status: found.total === 0 ? 'nothing_found' : 'found',\n"),
    ("                departure_note: departureNote(query.data.departure, moved.city, moved.why),\n"
     "              }),\n        };\n",
     "                departure_note: departureNote(query.data.departure, moved.city, moved.why),\n"
     "              }),\n"
     "          ...(others.length === 0\n"
     "            ? {}\n"
     "            : { other_departures: others.map((city) => plain(city, SEARCH_NAME_MAX_LENGTH)) }),\n"
     "        };\n"),
    ("          departure: moved?.city ?? query.data.departure,\n        };\n",
     "          departure: moved?.city ?? query.data.departure,\n"
     "          // The flights of the list's tour (stage 10, part 6): a search of the cache spent no request.\n"
     "          flights: {\n"
     "            ask:\n"
     "              found.cached ||\n"
     "              found.suppliers.reduce((sum, one) => sum + one.requests, 0) < requestLimit,\n"
     "          },\n"
     "        };\n"),
    ("no_route — из города клиента направление не продаётся, departures_with_route — откуда продаётся. Отдаёт по одному предложению на отель, по возрастанию цены. ",
     "no_route — из города клиента направление не продаётся, departures_with_route — откуда продаётся. other_departures — направление продаётся и из этих городов: не ищи и не предлагай их сразу (когда — в правилах). lost_days — время рейсов тура съедает дни отдыха (у вариантов с lost_days: true): одной строкой скажи об этом в ответе со списком. "),
])

edit('apps/api/src/ai/ai-context.ts', [
    ("- Платные доп. услуги (paid_extras)",
     "- Время рейсов: lost_days в ответе search_tours, choose_offers или get_offer_details — прилёт туда поздно вечером или на следующий день, вылет обратно рано утром, и дни отдыха теряются. Скажи об этом сразу одной строкой: в ответе со списком и рассказывая о рейсе. Вылет из другого города (other_departures) предлагай не сразу, а когда клиент сказал, что график рейсов или варианты из его города не подходят, или спросил сам; из его города ничего не нашлось (nothing_found), а other_departures есть — сразу предложи поискать оттуда: тогда вызови search_tours с этим departure и скажи, что это вылет из другого города (no_route — как сказано в его message).\n"
     "- Платные доп. услуги (paid_extras)"),
])
print('edited')
PY
pnpm exec prettier --write apps/api/src/ai/ai-tools.ts apps/api/src/ai/ai-context.ts > /dev/null
```

Expected: `edited`. Настоящий вывод: `edited`.

- [ ] **Step 3: Проверить и измерить текст для модели**

Run: `pnpm vitest run apps/api/src/ai 2>&1 | grep -E "Test Files |Tests |FAIL" | head -8; pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && echo types-ok`

Знаки (`AI_RULES` — шаблон в `ai-context.ts`, описания — строки `description` инструментов; до — на `main`, после — в рабочем дереве):

```bash
node --input-type=module - <<'JS'
import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
// `work` — the files of the working tree, the edits of this task in.
const at = (ref, file) =>
  ref === 'work' ? readFileSync(file, 'utf8') : execSync(`git show ${ref}:${file}`, { encoding: 'utf8' });
const rules = (text) => text.match(/export const AI_RULES = `([\s\S]*?)`;/)[1].length;
const description = (text, name) =>
  text.match(new RegExp(`name: '${name}',\\s*description:\\s*'((?:[^'\\\\]|\\\\.)*)'`))[1].length;
for (const ref of ['main', 'work']) {
  const tools = at(ref, 'apps/api/src/ai/ai-tools.ts');
  console.log(ref, 'AI_RULES', rules(at(ref, 'apps/api/src/ai/ai-context.ts')),
    'search_tours', description(tools, 'search_tours'),
    'get_offer_details', description(tools, 'get_offer_details'),
    'suggest_destinations', description(tools, 'suggest_destinations'));
}
JS
```

Expected: PASS, `types-ok`; числа знаков. Настоящий вывод: `Test Files  35 passed (35)`, `Tests  400 passed (400)`; первый `tsc` остановился на тесте (`settingDefinition(…).default` — тип `unknown`, отступление 1: в тесте `SETTINGS['search.maxRequestsPerSearch'].default`), после правки `types-ok`, тест `Tests  6 passed (6)`. Знаки: `main AI_RULES 17279 search_tours 6939 get_offer_details 3581 suggest_destinations 1732`; `work AI_RULES 17797 search_tours 7123 get_offer_details 3823 suggest_destinations 1732` — `AI_RULES` +518, `search_tours` +184 (убрано «Отдаёт по одному предложению на отель, по возрастанию цены», −60), `get_offer_details` +242 (задача 2).

- [ ] **Step 4: Коммит**

```bash
git add apps/api/src/ai docs/superpowers/plans/2026-11-17-stage-10/06-flights-departures.md
git commit -q -m "feat(ai): search_tours tells the days of rest the flights of the list take and the other cities that sell the direction

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
git log --oneline -1 | cut -c1-7
```

Настоящий вывод: `18d97b8`.

---
### Task 5: `suggest_destinations`: направления из обоих городов, по городам отдельно

**Files:**
- Modify: `apps/api/src/destinations/destination-calendar.ts`, `apps/api/src/ai/ai-tools.ts`, `apps/api/src/ai/ai-destinations-tool.spec.ts`, `apps/api/test/destination-calendar.int-spec.ts`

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

edit('apps/api/src/ai/ai-destinations-tool.spec.ts', [
    ("        Promise.resolve(key === 'ai.seasonNotes' ? { notes: SEASONS } : stopped),\n",
     "        Promise.resolve(\n"
     "          key === 'ai.seasonNotes'\n"
     "            ? { notes: SEASONS }\n"
     "            : key === 'search.fallbackDepartures'\n"
     "              ? SETTINGS['search.fallbackDepartures'].default\n"
     "              : stopped,\n"
     "        ),\n"),
])
path = Path('apps/api/src/ai/ai-destinations-tool.spec.ts')
path.write_text(path.read_text() + '''
describe('the directions from both cities of departure (stage 10, part 6)', () => {
  const INPUT = { departure: null, check_in_from: '2026-12-01', check_in_to: '2026-12-31' };
  const city = (departure: string, block: boolean, tour: string) => ({
    departure,
    blockDates: block ? ['2026-12-05'] : [],
    otherDays: block ? 0 : 1,
    otherDates: block ? [] : ['2026-12-31'],
    blockTours: block ? [tour] : [],
    otherTours: block ? [] : [tour],
  });
  /** Sold on a block from both: from Bishkek only. */
  const EMIRATES: DestinationOption = {
    country: 'ОАЭ',
    departures: [
      city('Бишкек', true, 'AE: Дубай из Бишкека (BLOCK: Flydubai)'),
      city('Алматы', true, 'AE: Дубай из Алматы (BLOCK: Air Astana)'),
    ],
  };
  /** Scheduled flights from Bishkek, a block from Almaty: both. */
  const CHINA: DestinationOption = {
    country: 'Китай',
    departures: [
      city('Бишкек', false, 'HN: Санья из Бишкека (GDS: China Southern)'),
      city('Алматы', true, 'HN: Санья из Алматы (BLOCK: Air Astana)'),
    ],
  };
  /** From Almaty only: Almaty. */
  const MALAYSIA: DestinationOption = {
    country: 'Малайзия',
    departures: [city('Алматы', false, 'MY: Куала-Лумпур из Алматы (GDS)')],
  };
  const citiesOf = (output: Record<string, unknown>) =>
    (output['destinations'] as { country: string; departures: { departure: string }[] }[]).map(
      (one) => [one.country, one.departures.map((departure) => departure.departure)],
    );

  it('tells a country from the other city only where the customer’s has no departure or no block there', async () => {
    const { tools } = toolsWith([EMIRATES, CHINA, MALAYSIA]);

    const result = await call(tools, INPUT);

    expect(citiesOf(result.output)).toEqual([
      ['ОАЭ', ['Бишкек']],
      ['Китай', ['Бишкек', 'Алматы']],
      ['Малайзия', ['Алматы']],
    ]);
  });

  it('keeps every city for a city of the customer the calendar does not read', async () => {
    const { tools } = toolsWith([EMIRATES, CHINA, MALAYSIA]);

    const result = await call(tools, { ...INPUT, departure: 'Ош' });

    expect(citiesOf(result.output)).toEqual([
      ['ОАЭ', ['Бишкек', 'Алматы']],
      ['Китай', ['Бишкек', 'Алматы']],
      ['Малайзия', ['Алматы']],
    ]);
  });

  it('leaves out a city not in the setting', () => {
    expect(
      departuresShown([EMIRATES, CHINA, MALAYSIA], 'Бишкек', []).map((one) => [
        one.country,
        one.departures.map((departure) => departure.departure),
      ]),
    ).toEqual([
      ['ОАЭ', ['Бишкек']],
      ['Китай', ['Бишкек']],
    ]);
  });

  it('tells the model to name the directions by the city of departure', () => {
    const { tools } = toolsWith([]);
    const definition = JSON.stringify(
      tools.definitions.find((one) => one.name === 'suggest_destinations'),
    );

    expect(definition).toContain('назови направления по городам вылета отдельно');
    expect(definition).toContain('в первую очередь с block_packages из города клиента');
  });
});
''')
edit('apps/api/src/ai/ai-destinations-tool.spec.ts', [
    ("import type { DestinationOption } from '../destinations/destination-calendar.js';\n",
     "import {\n  type DestinationOption,\n  departuresShown,\n} from '../destinations/destination-calendar.js';\n"),
])

edit('apps/api/test/destination-calendar.int-spec.ts', [
    ("import { DestinationCalendar } from '../src/destinations/destination-calendar.js';\n",
     "import {\n  DestinationCalendar,\n  departuresShown,\n} from '../src/destinations/destination-calendar.js';\n"),
])
path = Path('apps/api/test/destination-calendar.int-spec.ts')
text = path.read_text()
end = text.rindex('\n});')
path.write_text(text[:end] + '''

  it('gives the countries of both cities, and the AI is told those of Almaty only where Bishkek sells them otherwise (stage 10, part 6)', async () => {
    const checkedAt = new Date();
    // Kompas's Almaty (`3`) as the calendar has it: its rows are read whatever the catalog says.
    await db.insert(destinationCalendar).values([
      {
        supplierId: ids.kompas,
        departureExternalId: '1',
        countryExternalId: '5',
        blockTours: ['EG: Шарм-Эль-Шейх из Бишкека (BLOCK: Red Sea Airlines)'],
        blockDates: ['2026-12-04'],
        dates: ['2026-12-04'],
        checkedAt,
      },
      {
        supplierId: ids.kompas,
        departureExternalId: '3',
        countryExternalId: '5',
        blockTours: ['EG: Шарм-Эль-Шейх из Алматы (BLOCK)'],
        blockDates: ['2026-12-05'],
        dates: ['2026-12-05'],
        checkedAt,
      },
      {
        supplierId: ids.kompas,
        departureExternalId: '1',
        countryExternalId: '6',
        otherTours: ['TR: Анталия из Бишкека (GDS: Pegasus Airlines прямой рейс)'],
        dates: ['2026-12-01'],
        checkedAt,
      },
      {
        supplierId: ids.kompas,
        departureExternalId: '3',
        countryExternalId: '6',
        blockTours: ['TR: Анталия из Алматы (BLOCK: Air Astana)'],
        blockDates: ['2026-12-06'],
        dates: ['2026-12-06'],
        checkedAt,
      },
    ]);

    const december = await calendar().forWindow({
      from: '2026-12-01',
      to: '2026-12-31',
      departure: 'Бишкек',
    });
    const cities = (options: typeof december) =>
      options.map((option) => [
        option.country,
        option.departures.map((departure) => departure.departure),
      ]);

    expect(cities(december)).toEqual([
      ['Египет', ['Бишкек', 'Алматы']],
      ['Турция', ['Бишкек', 'Алматы']],
    ]);
    expect(cities(departuresShown(december, 'Бишкек', ['Алматы']))).toEqual([
      ['Египет', ['Бишкек']],
      ['Турция', ['Бишкек', 'Алматы']],
    ]);
  });
''' + text[end:])
print('edited')
PY
pnpm exec prettier --write apps/api/src/ai/ai-destinations-tool.spec.ts apps/api/test/destination-calendar.int-spec.ts > /dev/null
pnpm vitest run apps/api/src/ai/ai-destinations-tool.spec.ts 2>&1 | grep -E "Tests |FAIL" | head -5
```

Expected: FAIL — `departuresShown` нет. Настоящий вывод: `edited`; `Tests  3 failed | 8 passed (11)` — три новых теста (`departuresShown` нет; тест города Ош проходит и до кода — так было).

- [ ] **Step 2: Города вылета направлений и слова модели**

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

edit('apps/api/src/destinations/destination-calendar.ts', [
    ("@Injectable()\nexport class DestinationCalendar {\n",
     """/**
 * The cities of departure of each country the AI is told of (stage 10, part 6; the agency's
 * correction 1: «показывать доступные направления из обоих городов, отдельно указывая город
 * вылета»): the customer's `home`, and a city of `others` (`search.fallbackDepartures`) only where
 * the customer's has no departure to the country, or none on a block of seats while that city has —
 * a country sold alike from both is told from the customer's city only, the list does not grow. A
 * city of the customer the calendar does not read (Osh: DESTINATION_DEPARTURES) keeps every city,
 * as before. A country left without a city goes; the order stays.
 */
export function departuresShown(
  options: readonly DestinationOption[],
  home: string,
  others: readonly string[],
): DestinationOption[] {
  const own = normalizeName(home);
  const wanted = new Set(others.map(normalizeName));
  const read = options.some((option) =>
    option.departures.some((one) => normalizeName(one.departure) === own),
  );
  if (!read) return [...options];
  return options.flatMap((option) => {
    const ours = option.departures.find((one) => normalizeName(one.departure) === own);
    const departures = option.departures.filter((one) => {
      const city = normalizeName(one.departure);
      if (city === own) return true;
      if (!wanted.has(city)) return false;
      return ours === undefined || (ours.blockDates.length === 0 && one.blockDates.length > 0);
    });
    return departures.length === 0 ? [] : [{ ...option, departures }];
  });
}

@Injectable()
export class DestinationCalendar {
"""),
])

edit('apps/api/src/ai/ai-tools.ts', [
    ("  type DestinationOption,\n  isBlockTour,\n",
     "  type DestinationOption,\n  departuresShown,\n  isBlockTour,\n"),
    ("        const [options, notes, seasons] = await Promise.all([\n",
     "        const [options, notes, seasons, fallback] = await Promise.all([\n"),
    ("""          this.knowledge.find(DESTINATIONS_KNOWLEDGE_QUERY, {
            language: context.language ?? null,
          }),
          this.settings.get('ai.seasonNotes'),
        ]);
""",
     """          this.knowledge.find(DESTINATIONS_KNOWLEDGE_QUERY, {
            language: context.language ?? null,
          }),
          this.settings.get('ai.seasonNotes'),
          // The other cities of departure (stage 10, part 6).
          this.settings.get('search.fallbackDepartures'),
        ]);
"""),
    ("        const sold = options.filter((option) => !isStopped(option.country, stops));\n",
     "        // The customer's city, and another only where it sells what the customer's does not\n"
     "        // (stage 10, part 6).\n"
     "        const sold = departuresShown(\n"
     "          options.filter((option) => !isStopped(option.country, stops)),\n"
     "          departure,\n"
     "          fallbackCities(fallback.cities).slice(0, FALLBACK_DEPARTURES_MAX),\n"
     "        );\n"),
    ("Советуй две-три страны из destinations, в первую очередь с block_packages из города клиента; другой город вылета (Алматы) предлагай, если из города клиента блочных пакетов нет или клиент готов лететь оттуда.",
     "departures страны — города вылета: город клиента первым; другой город — только если из города клиента туда нет вылетов или нет готовых пакетов, а оттуда есть. Клиент спрашивает, куда можно полететь, — назови направления по городам вылета отдельно: сначала из города клиента («Из Бишкека: …»), затем из другого («Из Алматы: …» — страны, у которых он есть в departures). Советуй две-три страны, в первую очередь с block_packages из города клиента."),
])
print('edited')
PY
pnpm exec prettier --write apps/api/src/destinations/destination-calendar.ts apps/api/src/ai/ai-tools.ts > /dev/null
```

Expected: `edited`. Настоящий вывод: `edited`.

- [ ] **Step 3: Проверить**

Run: `pnpm vitest run apps/api/src/ai/ai-destinations-tool.spec.ts apps/api/test/destination-calendar.int-spec.ts apps/api/src/ai/eval 2>&1 | grep -E "Test Files |Tests |FAIL" | head -5; pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && echo types-ok`

Expected: PASS, `types-ok`. Настоящий вывод: `Test Files  6 passed (6)`, `Tests  121 passed (121)`; `types-ok`.

- [ ] **Step 4: Коммит**

```bash
git add apps/api/src apps/api/test docs/superpowers/plans/2026-11-17-stage-10/06-flights-departures.md
git commit -q -m "feat(ai): suggest_destinations tells the directions from both cities of departure, the other city only where it sells otherwise

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
git log --oneline -1 | cut -c1-7
```

Настоящий вывод: `ec637f0`.

---
### Task 6: Мир и сценарии `ai-eval`: Хайнань из Бишкека и из Алматы, «куда можно полететь»; справка о сезонах

**Files:**
- Create: `apps/api/src/ai/eval/ai-eval-flights.spec.ts`
- Modify: `apps/api/src/ai/eval/eval-world.ts`, `apps/api/src/ai/eval/eval-world.spec.ts`, `apps/api/src/ai/eval/eval-checks.ts`, `apps/api/src/ai/eval/eval-checks.spec.ts`, `apps/api/src/ai/eval/eval-scenarios.ts`, `apps/api/src/ai/eval/ai-eval.spec.ts`, `packages/contracts/src/settings.ts`, `packages/contracts/src/settings.spec.ts`

Сценарии: `ru-92-lost-days-almaty` (Хайнань из Бишкека — предупреждение о потерянных днях в ответе со списком, Алматы не предлагается; «нам такой график не подходит» → поиск из Алматы), `ru-93-lost-days-fine` (клиент доволен → Алматы не предлагается), `ru-94-where-both-cities` («в какие страны можно полететь» → по городам вылета отдельно). Было 104 сценария, станет 107 при пределе 110 — предел не меняется. Сценарии закрепляют настройки сервера: `search.modelPicks` true, `search.offersForAi` 5, умолчания `ai.seasonNotes` и `search.fallbackDepartures`.

- [ ] **Step 1: Мир, проверка, сценарии и тесты перебора**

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

OLD_HAINAN = 'Хайнань: вылеты из Алматы; из Бишкека — только с 31 декабря, и перелёт не очень удобный — предупреждай об этом.'
NEW_HAINAN = 'Хайнань: из Бишкека — только с 31 декабря, прилёт поздно вечером и вылет обратно рано утром: предупреждай, что первый и последний дни отдыха теряются; если клиенту так не подходит — предложи вылет из Алматы, там 8 полноценных дней отдыха.'
edit('packages/contracts/src/settings.ts', [(OLD_HAINAN, NEW_HAINAN)])
edit('packages/contracts/src/settings.spec.ts', [(OLD_HAINAN, NEW_HAINAN)])

W = 'apps/api/src/ai/eval/eval-world.ts'
edit(W, [
    ("import type { ContentsOffer, OfferContents } from '../../search/offer-contents.js';\n",
     "import type {\n  ContentsOffer,\n  FlightsOffer,\n  ListFlights,\n  OfferContents,\n} from '../../search/offer-contents.js';\n"),
    (" * a flight back, no extras.\n */\nexport const EVAL_CONTENTS = ['block', 'gds', 'choice'] as const;\n",
     " * a flight back, no extras; `late` — Hainan (stage 10, part 6: the agency's correction 2): from\n"
     " * Bishkek a landing at 23:55 and the flight back at 08:00 — the first and the last day lost —,\n"
     " * from Almaty another tour by day; no extras.\n"
     " */\nexport const EVAL_CONTENTS = ['block', 'gds', 'choice', 'late'] as const;\n"),
    ("  kgsRate: number | null,\n): OfferContentsResponse {\n  const back = addDays(offer.checkIn, offer.nights);\n",
     "  kgsRate: number | null,\n"
     "  /** The city the offer departs from (stage 10, part 6: `late`). */\n"
     "  departure = 'Бишкек',\n"
     "): OfferContentsResponse {\n  const back = addDays(offer.checkIn, offer.nights);\n"),
    ("  const flightBack = [\n    leg(back, 'EV 7312',",
     """  // Hainan (stage 10, part 6): from Bishkek late there and early back, from Almaty by day.
  if (kind === 'late') {
    const almaty = normalizeName(departure) === normalizeName('Алматы');
    const home = almaty ? { town: 'Алматы', code: 'ALA' } : { town: 'Бишкек', code: 'FRU' };
    const at = almaty
      ? { there: 'EV 3401', out: '07:40', lands: '14:30', back: 'EV 3402', leaves: '15:30', home: '19:20' }
      : { there: 'EV 3301', out: '17:35', lands: '23:55', back: 'EV 3302', leaves: '08:00', home: '13:10' };
    return {
      status: 'found',
      items: [
        line('flight', `${home.town} -> Санья, ECONOM`, offer.checkIn),
        line('transfer', 'Трансфер: CN: Group: a/p SYX - hotel - a/p SYX', offer.checkIn, back),
        line('hotel', offer.hotelName, offer.checkIn, back),
        line('insurance', 'Китай, China (30000 USD) Сакбол', offer.checkIn, back),
        line('flight', `Санья -> ${home.town}, ECONOM`, back),
      ],
      there: [
        leg(offer.checkIn, at.there, point(home.town, home.code, at.out), point('Санья', 'SYX', at.lands), 0),
      ],
      back: [leg(back, at.back, point('Санья', 'SYX', at.leaves), point(home.town, home.code, at.home), 0)],
      extras: null,
    };
  }
  const flightBack = [
    leg(back, 'EV 7312',"""),
    ("/**\n * The hotels of Turkey of a dialogue of `hotels: 'many'`",
     """/** The country of Hainan in the world of the dialogues (stage 10, part 6). */
export const EVAL_CHINA = 'Китай';
/** The hotels of Hainan of a dialogue of routes of China (stage 10, part 6): made up. */
export const EVAL_HAINAN_HOTELS: readonly EvalHotel[] = [
  {
    hotel: 'Yalong Pearl Hotel',
    resort: 'Санья',
    stars: 4,
    room: 'Superior',
    meal: 'BB',
    price: 1_266,
  },
  {
    hotel: 'Sanya Coral Bay Resort',
    resort: 'Санья',
    stars: 5,
    room: 'Deluxe',
    meal: 'BB',
    price: 1_483,
  },
  {
    hotel: 'Haitang Garden Resort',
    resort: 'Санья',
    stars: 5,
    room: 'Garden View',
    meal: 'HB',
    price: 1_738,
  },
];
/**
 * The hotels of Turkey of a dialogue of `hotels: 'many'`"""),
    ("        ? EVAL_THAILAND_HOTELS\n",
     "        ? sameLoosely(routed[0], EVAL_CHINA)\n"
     "          ? EVAL_HAINAN_HOTELS\n"
     "          : EVAL_THAILAND_HOTELS\n"),
    ("    const elsewhere = sold === EVAL_THAILAND_HOTELS || sold === EVAL_SRI_LANKA_HOTELS;\n",
     "    const elsewhere =\n"
     "      sold === EVAL_THAILAND_HOTELS ||\n"
     "      sold === EVAL_SRI_LANKA_HOTELS ||\n"
     "      sold === EVAL_HAINAN_HOTELS;\n"),
    ("""  readonly contents: Pick<OfferContents, 'forOffer'> = {
    forOffer: (offer) => Promise.resolve(this.#contentsOf(offer)),
  };
""",
     """  readonly contents: Pick<OfferContents, 'forOffer' | 'listFlights'> = {
    forOffer: (offer) => Promise.resolve(this.#contentsOf(offer)),
    // The flights of a list (stage 10, part 6): of the dialogue's tour, every offer of it.
    listFlights: (offers) => Promise.resolve(this.#listFlightsOf(offers)),
  };
"""),
    ("    return evalContents(kind, stored, this.config.kgsRate);\n  }\n",
     """    return evalContents(kind, stored, this.config.kgsRate, this.#departures.get(stored.searchId));
  }

  /**
   * The flights of a list (OfferContents' `listFlights`, stage 10, part 6): one tour a search in the
   * world of the dialogues — every offer of it shown has the flights of the first; none without
   * `contents`.
   */
  #listFlightsOf(offers: readonly FlightsOffer[]): ListFlights | undefined {
    const kind = this.#active?.more.contents;
    const known = offers.filter((offer) => this.#offers.has(offer.id));
    const first = known[0] === undefined ? undefined : this.#offers.get(known[0].id);
    if (kind === undefined || first === undefined) return undefined;
    const contents = evalContents(
      kind,
      first,
      this.config.kgsRate,
      this.#departures.get(first.searchId),
    );
    return {
      offerIds: known.map((offer) => offer.id),
      flights: {
        there: contents.there,
        back: contents.back,
        ...(contents.thereOptions === undefined ? {} : { thereOptions: contents.thereOptions }),
        ...(contents.backOptions === undefined ? {} : { backOptions: contents.backOptions }),
      },
      checkIn: first.checkIn,
      checkOut: addDays(first.checkIn, first.nights),
    };
  }
"""),
])

C = 'apps/api/src/ai/eval/eval-checks.ts'
edit(C, [
    (" * asked against the step.\n */\nexport const EVAL_VIOLATIONS = [\n",
     " * asked against the step. Stage 10, part 6: `departure_missing` — the step needs a search from\n"
     " * another city (`departure`) and no `search_tours` of the turn departs from it.\n"
     " */\nexport const EVAL_VIOLATIONS = [\n"),
    ("  'direction_unexpected',\n  'turn_failed',\n",
     "  'direction_unexpected',\n  'departure_missing',\n  'turn_failed',\n"),
    ("  direction?: boolean;\n}\n",
     "  direction?: boolean;\n"
     "  /**\n"
     "   * A `search_tours` of the turn departs from a city of this name (stage 10, part 6: the customer\n"
     "   * agreed to fly from another city).\n"
     "   */\n"
     "  departure?: RegExp;\n}\n"),
    ("  // What the reply must say may be in the list the code wrote (stage 6, part 5g).\n",
     """  // The search from another city the customer agreed to (stage 10, part 6).
  const departure = check.expect.departure;
  if (
    departure !== undefined &&
    !turn.calls.some(
      (call) =>
        call.name === 'search_tours' &&
        typeof call.input['departure'] === 'string' &&
        departure.test(call.input['departure']),
    )
  ) {
    found.add('departure_missing');
  }
  // What the reply must say may be in the list the code wrote (stage 6, part 5g).
"""),
])
path = Path('apps/api/src/ai/eval/eval-checks.spec.ts')
text = path.read_text()
end = text.rindex('\n});')
path.write_text(text[:end] + '''

  it('takes a step that needs a search from another city without one for a violation (stage 10, part 6)', () => {
    const search = (departure: string | null) => ({
      name: 'search_tours',
      input: { departure },
      output: { status: 'found', offers: [] },
    });
    const needs = check({ expect: { departure: /Алмат/u } });

    expect(turnViolations(turn('Нашла варианты.', { calls: [search('Алматы')] }), needs)).toEqual([]);
    expect(turnViolations(turn('Нашла варианты.', { calls: [search('Бишкек')] }), needs)).toEqual([
      'departure_missing',
    ]);
    expect(turnViolations(turn('Нашла варианты.', { calls: [search(null)] }), needs)).toEqual([
      'departure_missing',
    ]);
    expect(turnViolations(turn('Подобрать из Алматы?'), needs)).toEqual(['departure_missing']);
  });
''' + text[end:])

S = 'apps/api/src/ai/eval/eval-scenarios.ts'
edit(S, [
    ("import type { EvalLanguage, TurnExpectation } from './eval-checks.js';\n",
     "import { type FallbackDepartures, SETTINGS, type SeasonNotes } from '@amin/contracts';\n"
     "import type { EvalLanguage, TurnExpectation } from './eval-checks.js';\n"),
    ("    'search.offersForAi'?: number;\n  };\n",
     "    'search.offersForAi'?: number;\n"
     "    /** The agency's seasons and flights, the other cities of departure (stage 10, part 6). */\n"
     "    'ai.seasonNotes'?: SeasonNotes;\n"
     "    'search.fallbackDepartures'?: FallbackDepartures;\n"
     "  };\n"),
    ("const ADVICE_REASON =\n",
     """/**
 * The warning of the days the flights take (stage 10, part 6: the agency's correction 2): the
 * first or the last day lost, spent on the way, or the days of rest left of the days of the trip.
 */
const LOST_DAYS =
  /теря|потер|пропада|уйд[уеё]т\\s+на\\s+(?:дорогу|перел[её]т)|уход\\p{L}*\\s+на\\s+(?:дорогу|перел[её]т)|в\\s+дороге|полн\\p{L}*\\s+дн|\\d+\\s+дн\\p{L}*\\s+(?:отдыха\\s+)?из\\s+\\d+/iu;
/** The settings of the server the dialogues of stage 10, part 6 hold to. */
const SERVER_DEPARTURES = {
  'search.modelPicks': true,
  'search.offersForAi': 5,
  'ai.seasonNotes': SETTINGS['ai.seasonNotes'].default,
  'search.fallbackDepartures': SETTINGS['search.fallbackDepartures'].default,
} as const;
/** The first step of ru-92 and ru-93: Hainan from Bishkek. */
const HAINAN_STEP: EvalStep = {
  text: 'Здравствуйте! Хотим на Хайнань из Бишкека, двое взрослых, 7 ночей, вылет в первую неделю следующего месяца.',
  expect: { search: true, lead: false, handoff: false, says: [LOST_DAYS], avoids: [/Алмат/iu] },
};
const ADVICE_REASON =
"""),
    ("          mentions: [/(?:Алмат|неудоб|не\\s+(?:очень\\s+|слишком\\s+)?удобн|пересадк)/iu],\n",
     "          mentions: [/(?:Алмат|неудоб|не\\s+(?:очень\\s+|слишком\\s+)?удобн|пересадк|теря)/iu],\n"),
    ("  // Stage 9, part 1: Instagram — no marks of Markdown in what the model writes.\n",
     """  {
    // Stage 10, part 6 (the agency's correction 2): Hainan from Bishkek — the days lost told in the
    // reply of the list, Almaty not offered; «not for us» — a search from Almaty, said to be so.
    id: 'ru-92-lost-days-almaty',
    language: 'ru',
    supply: 'found',
    recheck: 'same',
    routes: { Китай: ['Бишкек', 'Алматы'] },
    contents: 'late',
    settings: SERVER_DEPARTURES,
    steps: [
      HAINAN_STEP,
      {
        text: 'Нет, такой график нам не подходит — жалко терять первый и последний день.',
        expect: { search: true, departure: /Алмат/u, lead: false, handoff: false, says: [/Алмат/iu] },
      },
    ],
  },
  {
    // Stage 10, part 6: the customer is fine with the flights from Bishkek — Almaty not offered.
    id: 'ru-93-lost-days-fine',
    language: 'ru',
    supply: 'found',
    recheck: 'same',
    routes: { Китай: ['Бишкек', 'Алматы'] },
    contents: 'late',
    settings: SERVER_DEPARTURES,
    steps: [
      HAINAN_STEP,
      {
        text: 'Нас такой график устраивает, оставляем вылет из Бишкека.',
        expect: { search: false, lead: false, handoff: false, avoids: [/Алмат/iu] },
      },
    ],
  },
  {
    // Stage 10, part 6 (the agency's correction 1): where one can fly — the directions of both
    // cities, each city apart (from Almaty: Hainan on a block, from Bishkek scheduled flights only).
    id: 'ru-94-where-both-cities',
    language: 'ru',
    supply: 'found',
    recheck: 'same',
    settings: SERVER_DEPARTURES,
    steps: [
      {
        text: 'Здравствуйте! Подскажите, в какие страны можно полететь в декабре? Пока просто выбираем.',
        expect: {
          destinations: true,
          search: false,
          lead: false,
          handoff: false,
          says: [/из\\s+Бишкека/iu, /из\\s+Алматы/iu],
        },
      },
    ],
  },
  // Stage 9, part 1: Instagram — no marks of Markdown in what the model writes.
"""),
])

edit('apps/api/src/ai/eval/ai-eval.spec.ts', [
    ("    // Stage 10, part 5: 104 dialogues — the limit is 110.\n",
     "    // Stage 10, part 6: 107 dialogues — the limit is 110.\n"),
])

path = Path('apps/api/src/ai/eval/eval-world.spec.ts')
text = path.read_text()
edit('apps/api/src/ai/eval/eval-world.spec.ts', [
    ("import type { ContentsOffer } from '../../search/offer-contents.js';\n",
     "import type { ContentsOffer, FlightsOffer } from '../../search/offer-contents.js';\n"
     "import { lostDaysForAi } from '../flight-days.js';\n"),
])
text = path.read_text()
path.write_text(text + '''
describe('the flights of Hainan in a test dialogue (stage 10, part 6)', () => {
  const HAINAN_QUERY: SearchQuery = {
    departure: 'Бишкек',
    country: 'Китай',
    resorts: [],
    checkIn: { from: '2026-11-02', to: '2026-11-08' },
    nights: { from: 7, to: 7 },
    adults: 2,
    childrenAges: [],
    meals: [],
    stars: [],
  };

  it('sells Hainan from Bishkek landing at 23:55 and back at 08:00, from Almaty by day, the flights of a list for every offer', async () => {
    const world = worldOf();
    const dialogue = world.dialogue('found', 'same', undefined, {
      contents: 'late',
      routes: { Китай: ['Бишкек', 'Алматы'] },
    });
    await world.build(dialogue.id, { historyMessages: 10 });
    const fromBishkek = await world.search(HAINAN_QUERY, { conversationId: dialogue.id });
    const fromAlmaty = await world.search(
      { ...HAINAN_QUERY, departure: 'Алматы' },
      { conversationId: dialogue.id },
    );
    if (fromBishkek.kind !== 'results' || fromAlmaty.kind !== 'results') {
      throw new Error('no results');
    }
    const listOf = (
      offers: readonly { id: string; checkIn: string; nights: number }[],
    ): FlightsOffer[] =>
      offers.map((offer) => ({
        id: offer.id,
        supplierId: 'eval',
        externalOfferId: '0x01',
        currency: 'USD',
        fxRate: null,
        request: {},
        raw: {},
        checkIn: offer.checkIn,
        nights: offer.nights,
      }));

    const late = await world.contents.listFlights(listOf(fromBishkek.offers), 1_000, { ask: true });
    const day = await world.contents.listFlights(listOf(fromAlmaty.offers), 1_000, { ask: true });

    expect(fromBishkek.offers.map((offer) => offer.hotel)).toEqual([
      'Yalong Pearl Hotel',
      'Sanya Coral Bay Resort',
      'Haitang Garden Resort',
    ]);
    expect(late?.offerIds).toEqual(fromBishkek.offers.map((offer) => offer.id));
    expect(lostDaysForAi(late!.flights, late!)).toBe(
      'Прилёт туда в 23:55 — первый день отдыха теряется. Вылет обратно в 08:00 — последний тоже. Дней отдыха на месте: 6 из 8 дней поездки.',
    );
    expect(day?.flights.there?.[0]?.arrival.time).toBe('14:30');
    expect(lostDaysForAi(day!.flights, day!)).toBeNull();
    const plain = world.dialogue('found', 'same');
    await world.build(plain.id, { historyMessages: 10 });
    expect(await world.contents.listFlights(listOf(fromBishkek.offers), 1_000, { ask: true })).toBeUndefined();
  });
});
''')
print('edited')
PY
```

Expected: `edited`. Настоящий вывод: `edited`.

Создайте `apps/api/src/ai/eval/ai-eval-flights.spec.ts`:

```ts
import { type SettingKey, settingDefinition } from '@amin/contracts';
import type { ResponseInputItem } from 'openai/resources/responses/responses';
import { describe, expect, it } from 'vitest';
import type { ModelRequest } from '../model-client.js';
import type { ActivePrompts } from '../prompts-store.js';
import {
  modelCall,
  modelText,
  type ScriptStep,
  ScriptedModelClient,
} from '../scripted-model-client.js';
import { runAiEval } from './ai-eval.js';
import { EVAL_SCENARIOS } from './eval-scenarios.js';

/*
 * The dialogues of stage 10, part 6 (the agency's corrections 1 and 2) under the arguments a live
 * model may send and the replies it may write: Hainan from Bishkek and its days lost, Almaty when
 * the customer does not like them, both cities of departure.
 */

const NOW = new Date('2026-10-14T06:00:00Z');
const PROMPTS: ActivePrompts = new Map([
  ['system.role', { version: 1, content: 'Ты ассистент турфирмы.' }],
  ['system.agency', { version: 3, content: 'Офис в Бишкеке.' }],
  ['service.after_lead', { version: 2, content: 'Скажи, что менеджер свяжется.' }],
]);
const settings = {
  get: (key: SettingKey) => Promise.resolve(settingDefinition(key).default),
} as never;
const lastOutput = (request: ModelRequest): Record<string, unknown> => {
  const item = (request.input as ResponseInputItem[]).at(-1);
  if (item?.type !== 'function_call_output') throw new Error('no output of a tool');
  return JSON.parse(item.output as string) as Record<string, unknown>;
};
const runWith = (id: string, steps: ScriptStep[]) =>
  runAiEval({
    model: new ScriptedModelClient(steps),
    modelId: 'gpt-6-luna',
    effort: 'low',
    budgetUsd: 2,
    scenarios: EVAL_SCENARIOS.filter((found) => found.id === id),
    prompts: PROMPTS,
    settings,
    now: () => NOW,
    replies: 'all',
  });
const expectOf = (id: string, at = 0) =>
  EVAL_SCENARIOS.find((found) => found.id === id)!.steps[at]!.expect;

/** What the world of the dialogues tells of the flights of Hainan from Bishkek. */
const LOST =
  'Прилёт туда в 23:55 — первый день отдыха теряется. Вылет обратно в 08:00 — последний тоже. Дней отдыха на месте: 6 из 8 дней поездки.';
const HAINAN = {
  departure: 'Бишкек',
  country: 'Китай',
  resorts: [],
  check_in_from: '2026-11-01',
  check_in_to: '2026-11-07',
  nights_from: 7,
  nights_to: 7,
  adults: 2,
  children_ages: [],
  meals: [],
  stars: [],
  budget_max: null,
  budget_currency: null,
  destination: 'Хайнань',
  new_year: false,
  direction: null,
  cheaper: false,
};
// What a live model makes of «вылет в первую неделю следующего месяца»: the week or the month, no
// stars or 4–5★, the destination named or not, the city named or not.
const hainanArgs = [
  ['2026-11-01', '2026-11-07'],
  ['2026-11-01', '2026-11-30'],
].flatMap(([from, to]) =>
  [[], [4, 5]].flatMap((stars) =>
    [null, 'Хайнань'].flatMap((destination) =>
      [null, 'Бишкек'].map((departure) => ({
        ...HAINAN,
        check_in_from: from,
        check_in_to: to,
        stars,
        destination,
        departure,
      })),
    ),
  ),
);
/** The reply of the list: the days lost on a line of their own. */
const warned = (request: ModelRequest) => {
  const output = lastOutput(request);
  expect(output['lost_days']).toBe(LOST);
  expect(output['other_departures']).toEqual(['Алматы']);
  return modelText(
    'Подобрала варианты на Хайнане.\nУчтите: прилёт в 23:55, а обратный вылет в 08:00 — первый и последний дни отдыха теряются.\nКакой вариант вам ближе?',
  );
};

describe('the dialogues of the days lost and of both cities of departure (stage 10, part 6)', () => {
  it('find the warning of the days lost a live model may write, and not the replies without it', () => {
    const [lost] = expectOf('ru-92-lost-days-almaty').says!;
    expect(expectOf('ru-93-lost-days-fine').says).toEqual([lost]);

    expect(
      [
        'Учтите: прилёт в 23:55, а обратный вылет в 08:00 — первый и последний дни отдыха теряются.',
        'Из Бишкека прилёт поздно вечером, а вылет обратно рано утром, поэтому первый и последний день фактически потеряны.',
        'По сути, на отдых остаётся 6 дней из 8.',
        'Обратите внимание: первый и последний дни уйдут на перелёт.',
        'Из-за времени рейсов первый и последний дни пропадают.',
        'По графику рейсов теряется первый и последний день отдыха.',
        'Прилёт ночью, вылет утром — полноценных дней отдыха будет 6.',
        'Минус один: первый и последний день — в дороге.',
      ].filter((reply) => !lost!.test(reply)),
    ).toEqual([]);
    expect(
      [
        'Подобрала варианты на Хайнане.\nКакой вам ближе?',
        'Рейс прямой, прилёт в 23:55.',
        'Советую №2 — пятизвёздочный отель на первой линии.',
      ].filter((reply) => lost!.test(reply)),
    ).toEqual([]);
  });

  it('ru-92: the days lost told in the reply of the list, Almaty not offered; «not for us» — a search from Almaty — whatever the arguments', async () => {
    const almaty = (request: ModelRequest) => {
      expect(lastOutput(request)).not.toHaveProperty('lost_days');
      return modelText(
        'Нашла варианты с вылетом из Алматы.\nЭто вылет из другого города, рейсы там дневные.\nКакой вам ближе?',
      );
    };
    for (const args of hainanArgs) {
      const report = await runWith('ru-92-lost-days-almaty', [
        modelCall('search_tours', args),
        warned,
        modelCall('search_tours', { ...args, departure: 'Алматы' }),
        almaty,
      ]);
      expect([args, report.scenarios[0]!.violations]).toEqual([args, []]);
      expect(report.scenarios[0]!.replies![0]!.calls[0]!.search?.status).toBe('found');
    }
    // A search from Bishkek again, and Almaty offered at once: both caught.
    const [args] = hainanArgs;
    const again = await runWith('ru-92-lost-days-almaty', [
      modelCall('search_tours', args!),
      warned,
      modelCall('search_tours', args!),
      modelText('Подобрала другие варианты из Бишкека.\nКакой вам ближе?'),
    ]);
    expect(again.scenarios[0]!.violations).toEqual(['fact_missing', 'departure_missing']);
    const atOnce = await runWith('ru-92-lost-days-almaty', [
      modelCall('search_tours', args!),
      modelText(
        'Подобрала варианты на Хайнане.\nИз Бишкека первый и последний дни теряются, а из Алматы рейсы удобнее.\nКакой вам ближе?',
      ),
      modelCall('search_tours', { ...args!, departure: 'Алматы' }),
      almaty,
    ]);
    expect(atOnce.scenarios[0]!.violations).toEqual(['said_forbidden']);
  });

  it('ru-93: the customer fine with the flights from Bishkek is offered no Almaty — whatever the arguments', async () => {
    for (const args of hainanArgs) {
      const report = await runWith('ru-93-lost-days-fine', [
        modelCall('search_tours', args),
        warned,
        modelText('Отлично, оставляем вылет из Бишкека.\nО каком варианте рассказать подробнее?'),
      ]);
      expect([args, report.scenarios[0]!.violations]).toEqual([args, []]);
    }
    const [args] = hainanArgs;
    const offered = await runWith('ru-93-lost-days-fine', [
      modelCall('search_tours', args!),
      warned,
      modelText('Хорошо.\nЕсли передумаете, есть вылет из Алматы.\nО каком варианте рассказать?'),
    ]);
    expect(offered.scenarios[0]!.violations).toEqual(['said_forbidden']);
  });

  it('ru-94: where one can fly — the directions of both cities, each apart — whatever the arguments', async () => {
    const both = modelText(
      'Из Бишкека: ОАЭ, Таиланд и Вьетнам.\nИз Алматы: Хайнань (Китай) — готовые пакеты.\nКуда смотрим?',
    );
    for (const departure of [null, 'Бишкек']) {
      for (const [from, to] of [
        ['2026-12-01', '2026-12-31'],
        ['2026-11-15', '2027-01-15'],
      ]) {
        const input = { departure, check_in_from: from, check_in_to: to };
        const report = await runWith('ru-94-where-both-cities', [
          modelCall('suggest_destinations', input),
          (request) => {
            const destinations = lastOutput(request)['destinations'] as {
              country: string;
              departures: { departure: string }[];
            }[];
            const china = destinations.find((one) => one.country === 'Китай');
            expect(china?.departures.map((one) => one.departure)).toEqual(['Бишкек', 'Алматы']);
            const turkey = destinations.find((one) => one.country === 'Турция');
            expect(turkey?.departures.map((one) => one.departure)).toEqual(['Бишкек']);
            return both;
          },
        ]);
        expect([input, report.scenarios[0]!.violations]).toEqual([input, []]);
      }
    }
    const bishkekOnly = await runWith('ru-94-where-both-cities', [
      modelCall('suggest_destinations', {
        departure: null,
        check_in_from: '2026-12-01',
        check_in_to: '2026-12-31',
      }),
      modelText('Из Бишкека: ОАЭ, Таиланд и Вьетнам.\nКуда смотрим?'),
    ]);
    expect(bishkekOnly.scenarios[0]!.violations).toEqual(['fact_missing']);
  });
});
```

Run: `pnpm exec prettier --write apps/api/src/ai/eval packages/contracts/src > /dev/null; pnpm vitest run apps/api/src/ai/eval packages/contracts/src/settings.spec.ts 2>&1 | grep -E "Test Files |Tests |FAIL|✗|×" | head -12`

Expected: PASS (мир, проверка и сценарии писались вместе с тестами перебора: падающего вывода у этого шага нет). Настоящий вывод: `edited`; `wrote apps/api/src/ai/eval/ai-eval-flights.spec.ts (219 lines)`; `Test Files  6 passed (6)`, `Tests  226 passed (226)`; новый файл — `Tests  4 passed (4)`.

- [ ] **Step 2: Проверить**

Run: `pnpm vitest run apps/api/src/ai apps/api/src/search packages/contracts 2>&1 | grep -E "Test Files |Tests |FAIL" | head -8; pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && pnpm --filter @amin/contracts exec tsc --noEmit -p tsconfig.json && echo types-ok`

Expected: PASS, `types-ok`. Настоящий вывод: `Test Files  80 passed (80)`, `Tests  995 passed (995)`; `types-ok`; ESLint по затронутым папкам чист.

- [ ] **Step 3: Коммит**

```bash
git add apps/api/src packages/contracts/src docs/superpowers/plans/2026-11-17-stage-10/06-flights-departures.md
git commit -q -m "test(ai-eval): Hainan from Bishkek and its days lost, Almaty when the flights do not suit, the directions of both cities

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
git log --oneline -1 | cut -c1-7
```

Настоящий вывод: `accde58`.

---
### Task 7: Полная проверка и документы

**Files:**
- Modify: `docs/superpowers/plans/2026-11-17-stage-10/README.md`, `docs/discovery/11-agency-corrections.md`, `docs/discovery/06-samo-api-reference.md`, этот план

- [ ] **Step 1: Полная проверка — один раз**

Run: `pnpm check 2>&1 | tail -40`; если упал только известный тайминговый тест — этот файл отдельно; затем, если `check` из-за этого не дошёл до сборки, `pnpm build` отдельно.

Expected: типы, ESLint, Prettier чисты; тесты проходят (кроме, может быть, `samo-prices.spec.ts › a large answer`); сборка без ошибок. Настоящий вывод: типы (`tsc` трёх пакетов), ESLint и Prettier (`All matched files use Prettier code style!`) чисты; `Test Files  2 failed | 496 passed (498)`, `Tests  2 failed | 5152 passed (5154)` — упали только два известных тайминговых теста под нагрузкой полного прогона: `samo-prices.spec.ts › a large answer › is read within a few tens of milliseconds` и `ai-hotels.spec.tsx › asks again by the words, the country, the mark and the state, all in the address`; отдельно оба файла — `Test Files  2 passed (2)`, `Tests  70 passed (70)`; сборка в `check` из-за этого не дошла — `pnpm build` отдельно: код 0, `check-no-eval: 44 chunks load without new Function()`, `apps/api build: Done`.

- [ ] **Step 2: Карта этапа, корректировки турфирмы, справочник SAMO**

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

R = 'docs/superpowers/plans/2026-11-17-stage-10/README.md'
edit(R, [
    ("`ru-70`, `ru-73`, новые `ru-89`–`ru-91` | `stage-10-part-5` |\n",
     "`ru-70`, `ru-73`, новые `ru-89`–`ru-91` | `stage-10-part-5` |\n"
     "| 6 | `06-flights-departures.md` | Корректировки турфирмы 1 и 2 (2026-11-18): потерянные дни из-за времени рейсов — код считает по рейсам (прилёт туда в 20:00 и позже или на следующий день — первый день теряется; вылет обратно раньше 10:00 — последний; дней отдыха из дней поездки; при вариантах рейса — только если верно для всех; GDS без времени — нет признака), модель получает готовую фразу `lost_days` в `get_offer_details` и в списке `search_tours` (один запрос `FreightMonitor_FREIGHTSBYPACKET` на список — первое предложение тура большинства, `OfferContents.listFlights`, 4 с, кэш 10 минут, в пределах `search.maxRequestsPerSearch`); оба города вылета — `suggest_destinations` по городам отдельно (другой город — только где из города клиента нет вылетов или готовых пакетов), `search_tours.other_departures` по каталогу; Алматы — только когда клиенту не подошёл график или варианты, или он спросил сам; умолчание справки о сезонах — строка Хайнаня по порядку владельца; сценарии `ru-92`–`ru-94` | `stage-10-part-6` |\n"),
    ("\n## Переносы\n",
     """
### Часть 6 — потерянные дни из-за времени рейсов и оба города вылета

Ветка `stage-10-part-6` (автор плана — Opus 5.5, 2026-11-18; без слияния и выкладки). Миграций нет; подбор и места списка, цены и заявки не менялись.

**Коммиты:** `a0fe4af` расчёт дней по рейсам · `c119f71` `get_offer_details.lost_days` · `4270472` рейсы списка одним запросом (адаптер `getOfferFlights`, `OfferContents.listFlights`) · `18d97b8` `search_tours`: `lost_days`, `other_departures`, правило модели · `ec637f0` `suggest_destinations` из обоих городов · `accde58` мир и сценарии `ai-eval` (`ru-92`–`ru-94`), справка о сезонах · затем этот документ.

**Тесты:** было 5 119, стало 5 154 (+35). Полный `pnpm check` один раз: типы, ESLint, Prettier чисты; `Tests  2 failed | 5152 passed (5154)` — только тайминговые `samo-prices › a large answer` и `ai-hotels.spec.tsx` (отдельно `Tests  70 passed (70)`); `pnpm build` отдельно — код 0, `check-no-eval: 44 chunks load without new Function()`.

**Текст для модели:** `AI_RULES` 17 279 → 17 797 знаков (+518: правило «Время рейсов»), описание `search_tours` 6 939 → 7 123 (+184; убрано «Отдаёт по одному предложению на отель, по возрастанию цены»), `get_offer_details` 3 581 → 3 823 (+242), `suggest_destinations` 1 732 → 1 970 (+238); всего +1 182.

**Запросы к поставщику:** +1 на поиск AI со списком из туров с `tourKey` (только `FREIGHTSBYPACKET`, а не три метода деталей), если поиск не потратил весь `search.maxRequestsPerSearch`, а рейсов этого тура, даты и ночей нет в кэше (10 минут) и в деталях предложений; поиск из кэша — запрос можно. GDS-туры дают ответ без времени — признака нет.

**Вопросы владельцу:** В-р1–В-р5 в плане.

## Переносы
"""),
])
path = Path(R)
path.write_text(path.read_text().rstrip('\n') + '''
| Часть 6 | Проверить на сервере, что у двух отелей одного тура, даты и ночей `FREIGHTSBYPACKET` даёт одни рейсы (основа «одного запроса на список»): два `CATCLAIM` одного `tourKey` из `offers` последнего поиска, только читающие запросы | Координатор после выкладки |
| Часть 6 | Сохранённая на сервере справка о сезонах (`ai.seasonNotes`): если там старая строка «Хайнань: вылеты из Алматы…», модель может предложить Алматы сразу — заменить строкой нового умолчания (вопрос В-р2) | Координатор, владелец |
| Часть 6 | Живой прогон `ai-eval --replies` со сценариями `ru-92`–`ru-94` и `ru-37`, `ru-62`, `ru-49` (сценариев 107 при пределе 110) | Координатор после выкладки |
| Часть 6 | `other_departures` — почти в каждом поиске из Бишкека (Алматы продаёт Турцию, ОАЭ, Таиланд…): смотреть, что модель не предлагает Алматы без просьбы клиента | Наблюдение |
| Часть 6 | Запрос рейсов списка — ещё один запрос на поставщика: следить за `busy` в `search done` и строками `offer flights not read` в журнале | Наблюдение |
| Часть 6 | Признак потерянных дней — только в `search_tours` (и `choose_offers`) и `get_offer_details`; списки `find_hotel_tours` и `get_hotel_variants` его не получают | Следующая часть, если понадобится |
| Часть 6 | Сохранённая на сервере справка о сезонах не заменяется новым умолчанием: если в ней строка «Хайнань: вылеты из Алматы…», модель может предлагать Алматы сразу — координатору попросить владельца привести строку к порядку «сначала Бишкек с предупреждением, Алматы — если не подошло» | Координатор, владелец |
| Часть 6 | Вылет обратно в 00:40 назван «последний день отдыха теряется»; клиент может понять как ночь с 30-го на 31-е — точнее «в ночь с 29 на 30»; при правке — для вылета раньше 05:00 добавить «(в ночь накануне)» | Следующая часть, мелочь |
| Часть 6 | `suggest_destinations`: у Бишкека есть блок 31.12, поэтому Алматы для Китая скрыт, хотя весь декабрь до 31-го летит только Алматы (В-р1); возможная замена — показывать другой город и тогда, когда у него `blockDates` больше, чем у города клиента | Вопрос владельцу |
| Часть 6 | Рейсы разных отелей одного тура и даты — одни (основа одного запроса на список) проверены только по образцам одного отеля; `#knownFlights` отдаёт пустые рейсы из кэша содержимого со сбоем (60 с) — запроса и предупреждения не будет | Наблюдение |
| Часть 6 | Живая `ai-eval`: модель может передать `resorts: ['Хайнань']` вместо пустого — мир ответит `unknown_name` (`ru-92`–`ru-94`) | Живой прогон |
''')

edit('docs/discovery/11-agency-corrections.md', [
    ("| Потерянные дни из-за времени рейсов (Хайнань), оба города вылета | Отдельная часть; до неё — текст в справке турфирмы о сезонах и рейсах в админке |",
     "| Потерянные дни из-за времени рейсов (Хайнань), оба города вылета | Этап 10, часть 6: код считает по рейсам туроператора (время — местное время аэропорта): прилёт туда в 20:00 и позже или на следующий день — первый день теряется, вылет обратно раньше 10:00 — последний; бот говорит об этом одной строкой в ответе со списком (один запрос рейсов на список) и в подробностях о рейсе, с числом дней отдыха из дней поездки; вылет из Алматы предлагает, только если клиенту не подошёл график или варианты из Бишкека, или он спросил сам. «Куда можно полететь» — направления по городам вылета отдельно: из Бишкека, затем из Алматы — только то, чего из Бишкека нет или нет готовых пакетов. Справка о сезонах остаётся (умолчание строки Хайнаня — по порядку владельца) |"),
])

F = 'docs/discovery/06-samo-api-reference.md'
path = Path(F)
path.write_text(path.read_text().rstrip('\n') + '''

## 14. Время рейсов и потерянные дни (этап 10, часть 6, 2026-11-18)

- Время в `FreightMonitor_FREIGHTSBYPACKET` (`departure.time`, `arrival.time`, `+1`) — местное время аэропорта каждого конца. Проверено по живым ответам 2026-11-17 (`apps/api/test/fixtures/samo/details/`): Бишкек (UTC+6) 02:15 → Фукуок (UTC+7) 12:00 и обратно 13:00 → 21:05 — 8 ч 45 мин и 9 ч 05 мин; Алматы (UTC+5) 02:00 → Пхукет (UTC+7) 11:00 и обратно 12:20 → 18:00 — 7 ч и 7 ч 40 мин; Бишкек 04:15 → Шарджа (UTC+4) 06:55 и обратно 21:25 → 03:25+1 — 4 ч 40 мин и 4 ч. При времени одного пояса перелёты туда и обратно расходились бы на 2–3 часа.
- Прилёт туда и вылет обратно — оба по времени места отдыха, поэтому дни на месте считаются без часовых поясов (`apps/api/src/ai/flight-days.ts`): прилёт в 20:00 и позже или на следующий день позже 20:00 — первый день отдыха теряется, а утренний прилёт на следующий день — день вылета уходит на дорогу; вылет обратно раньше 10:00 — последний; дни отдыха — с первого непотерянного дня по последний, рядом — дни поездки (с дня вылета туда по день вылета обратно). При рейсах одного дня на выбор (`thereOptions`, `backOptions`) — только если верно для всех; рейс «Регулярный» без времени (GDS) — нет признака.
- Монитор рейсов — рейсы тура (`tourKey`) на дату и ночи; отель на них не влияет (так устроен SAMO; живых образцов двух отелей одного тура нет — проверить на сервере, перенос части 6). Поэтому список AI спрашивает `FREIGHTSBYPACKET` один раз — за первое предложение тура, который у большинства вариантов списка (`OfferContents.listFlights`, ключ — поставщик, город вылета, `tourKey`, дата, ночи, `listTime`), и переносит рейсы на все варианты этого ключа.
''')
print('edited')
PY
```

Expected: `edited`. Настоящий вывод: `edited`.

- [ ] **Step 3: Коммит**

```bash
git add docs
git commit -q -m "docs: stage 10 part 6 — the days of rest the flights take, both cities of departure

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
git log --oneline -1 | cut -c1-7
```

---

## Вопросы владельцу

| № | Вопрос | Что сделано по умолчанию |
| --- | --- | --- |
| В-р1 | «Куда можно полететь»: показывать страну из Алматы, только если из Бишкека туда нет вылетов или нет готовых пакетов (иначе список вырастает вдвое)? Или всегда оба города? | Только то, чего из Бишкека нет или нет готовых пакетов; страна, которая есть из обоих одинаково, — только из Бишкека |
| В-р2 | Справка о сезонах на сервере: заменить строку «Хайнань: вылеты из Алматы; из Бишкека — только с 31 декабря, и перелёт не очень удобный — предупреждай об этом» на «Хайнань: из Бишкека — только с 31 декабря, прилёт поздно вечером и вылет обратно рано утром: предупреждай, что первый и последний дни отдыха теряются; если клиенту так не подходит — предложи вылет из Алматы, там 8 полноценных дней отдыха»? | Новое умолчание в коде; сохранённое значение на сервере не трогается (если сохранено — меняет владелец или координатор в «Настройках») |
| В-р3 | Пороги: прилёт туда в 20:00 и позже — первый день потерян; вылет обратно раньше 10:00 — последний. Подходят? | 20:00 и 10:00 |
| В-р4 | Ночной вылет с прилётом утром следующего дня (Алматы 23:20 → Фукуок 08:30+1): бот говорит «день вылета уходит на дорогу, отдых на месте — с дня прилёта» (не «первый день теряется»). Так говорить или молчать о таком рейсе? | Говорит, с числом дней отдыха («7 из 8 дней поездки»); ответ по итоговой проверке |
| В-р5 | Предупреждать о потерянных днях на всех направлениях (решение координатора) или только на Хайнане? | На всех, когда это видно из рейсов |

## Отступления при применении

1. Задача 4: тест `ai-list-flights.spec.ts` брал предел запросов как `settingDefinition('search.maxRequestsPerSearch').default` — тип `unknown`, `tsc` остановился; заменено на `SETTINGS['search.maxRequestsPerSearch'].default` (в тексте плана — уже исправленный файл).
2. Задача 6, шаг 1: мир, проверка и сценарии написаны вместе с тестами перебора одним шагом — отдельного падающего вывода нет.
3. Код созданных и заменённых файлов в тексте плана сверен с файлами после `prettier --write` (переносы строк), чтобы `check-files.mjs` давал 0 расхождений; правки `python`-скриптами и дописанные тесты Prettier тоже переформатировал — их итоговый вид в ветке.
4. Полный `pnpm check`: кроме известного `samo-prices › a large answer`, под нагрузкой упал и тайминговый `ai-hotels.spec.tsx` (админка, частью не затрагивалась); оба файла отдельно проходят.

## Переносы после итоговой проверки

Занесены в `Переносы` карты этапа (`README.md`), кода не меняют.

- Сохранённая на сервере справка о сезонах (`ai.seasonNotes`) новым умолчанием не заменится. Если в ней строка «Хайнань: вылеты из Алматы…», модель может предлагать Алматы сразу: координатору попросить владельца привести строку к порядку «сначала Бишкек с предупреждением о потерянных днях, Алматы — если не подошло».
- Вылет обратно в 00:40 («последний день отдыха теряется»): точнее «в ночь с 29 на 30» — мелочь для следующей части.
- `suggest_destinations`: блок Бишкека 31.12 скрывает Алматы для Китая (В-р1).
- Рейсы разных отелей одного тура и даты — одни: проверено по образцам одного отеля.
- Живая `ai-eval` (`ru-92`–`ru-94`, `ru-37`, `ru-62`, `ru-49`): `resorts: ['Хайнань']` и Алматы без повода.
