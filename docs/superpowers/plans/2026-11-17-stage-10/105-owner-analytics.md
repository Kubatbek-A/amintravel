# Этап 10, часть 105 — раздел «Аналитика» для владельца: итог периода, воронка, работа команды, спрос

> Порядок — `docs/superpowers/PROCESS.md`, «Облегчённый порядок»: часть открывает данные клиентов и менеджеров (только администратору) — шаг 1 (автор: план с полным кодом, одно применение, проверки в конце) → шаг 4 (итоговая проверка) → одно исправление → слияние.

**Источник.** Владелец 2026-12-15: «также нужна аналитика полная по работе с клиентами для основателя турфирмы. как это реализовать удобно и полезно? но без лишней информации и каши». На предложение: «без рекламы. можно еще кол-во новых клиентов в общем, также по вотсапу и инсте»; о блоке источников: «Откуда клиенты: каналы и источники … - не нужно. а то непонятно.» Согласованное описание раздела: одна страница администратора; период — неделя, месяц (по умолчанию текущий), квартал, свои даты, сравнение с прошлым таким же периодом, сутки Бишкека; блоки «Итог периода», «Воронка» с причинами потерь, «Скорость и работа команды», «Спрос»; любую цифру можно нажать — список клиентов; удобно на телефоне. Не включать: логи, технические счётчики, расходы бота, рекламу, источники клиентов, прибыль.

**Откуда код.** Текст написан сразу с полным кодом по `main` `8a79375a` (последняя часть в `main` — 104); код отдельно не собирался. Применён один раз к рабочей ветке `claude/determined-mendel-z48lat` (равна `main` `8a79375a`), задача за задачей скриптом частей 73–104 (`apply-plan.mjs <план> <задача> .`, `STEP=<шаг>`: блок «Файл» записывается целиком, «Было»/«Стало» — замена единственного вхождения), коммит на задачу; сверка `check-plan.mjs` — 0 расхождений. Выводы и числа — в «Выводы применения».

## Что выяснено (код `main` `8a79375a`)

1. **Клиенты.** `customers.created_at` — когда клиент появился (первое сообщение в канале или карточка менеджера вручную, часть 46); `erased_at` — данные удалены (строка остаётся); объединённый клиент удаляется строкой (`customer_merges` хранит только id). Канал первой связи — канал первого диалога клиента (`conversations`, один на клиента, канал и номер); у клиента, добавленного вручную, диалога может не быть. Источник клиента (`customers.source`) есть, но по решению владельца не показывается.
2. **Сделки.** `deals.created_at` — начало обращения (`deal.sweep` открывает сделку по сообщению клиента, менеджер — вручную, заявка без сделки — со стадией `lead`); история — `deal_events` (`created`, `stage`, `lost`, `reopened` с `to_stage`; на каждый переход стадии — запись). Стадия может идти назад (менеджер, отмена заявки), поэтому «дошла до стадии» — по истории: самая дальняя стадия из `to_stage` событий, текущей и `lost_from_stage`. Миграция 0046 перенесла старые сделки: их событие `created` с фактом `migration` стоит на времени начала сделки и сразу на её тогдашней стадии — история до запуска CRM неполная. Служебные причины `customer_erased`, `merged` закрывают сделки системой (удаление, слияние). Сумма и валюта — `deals.amount`/`currency` (из главной заявки или вписаны менеджером), может не быть.
3. **Заявки.** `leads.created_at`, `source` (`ai` — бот, `manager` — вручную, `excursion` — экскурсионный тур бота, часть 97), статус оплаты связан со стадией сделки (часть 8, 5.6).
4. **Сообщения.** `messages.author` (`customer`, `ai`, `manager`, `system`), `status` (ушедшие — `sent`, `delivered`, `read`; `failed`, `cancelled`, `queued` — нет), `manager_id` — менеджер из админки (с телефона — пусто), `occurred_at` — время канала. Служебные заметки — `system`, `received`. Передача ботом — заметка системы: `AI передал диалог менеджеру: …` (`handoff_to_human`), `AI дважды не смог ответить — диалог передан менеджеру.`, после заявки — `Создана заявка — диалог передан менеджеру.` (`system-notes.ts` `noteText`). Индекса по одному времени сообщений нет (только по диалогу и времени, исходящие по статусу).
5. **«Ждут ответа».** Очередь «Нужно действие» части 103 (`TodayReader.queue`): виды `customer_waiting` (клиент написал, ответа нет; пометка AI) и `handed_over` (передан, менеджер не ответил), время ожидания — `since` (первое неотвеченное слово, `WAITS_SINCE`), держатель — ответственный клиента; удалённые и архив — вне очереди, срок дел 7 дней.
6. **Поиски.** `searches` — поиск бота с `conversation_id` (панели — `manager_id`, тестового чата — ни того ни другого, часть 14), `query->>'country'`, `result_count`; хранятся 30 дней (`SEARCH_RETENTION_DAYS`); повтор того же запроса из кэша записан на первый диалог.
7. **Тестовый чат** не пишет ни клиентов, ни диалогов, ни сделок, ни заявок (`ai_test_turns`, поиски без диалога) — в цифры не попадает сам собой.
8. **Доступ.** Разделы администратора в API — `@Roles('admin')` на контроллере (`UsageController`, `ManagersController`), в админке — маршрут под `RequireRole role="admin"` и группа меню `role: 'admin'`; у менеджера по прямому адресу — «Нет доступа». В «Работе» пунктов только для админа не было.
9. **Фильтры CRM** (`crm-address.ts`) — стадии, ответственный, канал, направление, месяц поездки, источник, теги; фильтра по датам создания/оплаты нет — список «за цифрой» периода через них не выразить.

## Решения автора (владелец их прочитает)

1. **Определения цифр** (все — по времени события внутри периода; удалённые клиенты, служебные `customer_erased`/`merged` и тестовый чат не считаются; в интерфейсе — подсказка «?» у каждой):
   - **Новые клиенты** — клиенты с `created_at` в периоде (первое сообщение или карточка вручную); **WhatsApp / Instagram** — из них те, чей первый диалог в этом канале (добавленные вручную без переписки — только во «всего»).
   - **Обращения** — сделки, начатые в периоде (`deals.created_at`).
   - **Заявки** — заявки, созданные в периоде (бот, вручную, экскурсионные; отменённые потом тоже).
   - **Брони** / **Оплаты** — сделки, которые **впервые** дошли до брони (оплаты) или дальше в периоде — по `deal_events`; сделка, сдвинутая назад и снова вперёд, считается один раз, по первому разу.
   - **Сумма оплат** — `deals.amount` этих сделок по валютам; без суммы — «ещё N без суммы».
   - **Изменение** — к прошлому периоду той же длины: месяц — те же дни прошлого месяца (31-е — последний день короткого месяца), неделя — те же дни прошлой недели, квартал — те же дни прошлого квартала, свои даты — столько же дней непосредственно перед ними. «▲ 12 % · было 25», «▼ 5 % · было 20», «▲ было 0», «как в прошлом периоде».
   - **Воронка** — обращения периода и самая дальняя стадия каждого к сегодняшнему дню: Обращение → Подбор (`discovery`) → Показали туры → Выбрали тур → Заявка → Бронь → Оплата; процент — от прошлого шага, самое большое падение (наименьшая доля) — красным. **Почему отказались** — сделки, проигранные в периоде (`closed_at`), по причине менеджера: Дорого, Не подошли даты, Ушёл к конкуренту, Молчит, Другое.
   - **Ответ бота / менеджеров** — медиана времени от первого сообщения клиента после последнего ушедшего ответа до следующего ушедшего ответа (бота — `ai`; менеджеров — `manager`, из админки и с телефона); ожидания, начатые в периоде; неушедшие ответы и заметки — не ответ. Подпись «медиана, по N ответам».
   - **Бот довёл до заявки сам** — клиенты с заявкой бота (`ai`, `excursion`) в периоде. **Бот передал менеджеру** — клиенты, чей диалог бот сам передал в периоде (заметки `handoff_to_human` и «дважды не смог ответить»); передача после заявки — нет.
   - **По менеджеру** (по ответственному клиента **сейчас**: истории ответственного у сделки нет): **В работе** — открытые сделки его клиентов сейчас; **Оплат** — оплаты периода его клиентов; **До оплаты** — из обращений периода его клиентов сколько уже оплачено («25 % (2 из 8)»); **Время ответа** — медиана его ответов из админки (ответ с телефона без имени — только в общем «Ответе менеджеров»); **Ждут ответа дольше часа** — дела «Клиент ждёт»/«Передан менеджеру» очереди «Нужно действие» (тот же `TodayReader`, весь список) с ожиданием дольше часа сейчас. Отдельной строкой — «Без ответственного ждут дольше часа». Отключённые менеджеры — только если у них есть цифры.
   - **Направления**, **Месяцы поездки** — `deals.destination` и месяц `trip_from` обращений периода (топ-8; «без направления: N», «без дат: N»). **Экскурсионные туры и отдых в отеле** — заявки периода: `excursion` против `ai`+`manager`. **Где бот ничего не нашёл** — страны поисков бота в диалогах периода: сколько диалогов не получили ни одного тура (лучший `result_count` = 0) «из» всех, где бот искал страну; топ-8, только с пустыми.
2. **Подписи о неполных данных.** «Стадии сделок записываются с <дата>…» — когда прошлый период начинается раньше первого события сделки, записанного самой CRM (`deal_events.fact` не `migration`); «Сделок ещё нет…» — если событий нет. «Поиски бота хранятся 30 дней…» — у блока пустых поисков, если период начинается раньше.
3. **Список за цифрой** — окно (не переход в CRM: у списков CRM нет фильтра по датам события): до 100 клиентов, новые сверху (ждущие — дольше ждущие сверху), имя — ссылка на карточку (`/?customer=<id>`), время события, сумма оплаты; «Показаны первые 100 из N». Те же SQL, что считают цифру (`analytics-sql.ts`): цифра и список не расходятся.
4. **Без графиков ради графиков**: числа, полосы (`Progress`) у воронки и спроса, короткие подписи. Сверху вниз: переключатель периода (на телефоне на всю ширину), даты периода и сравнения, подпись о неполных данных, «Итог периода» (плитки по 2 в ряд на телефоне, 6 — на широком), «Воронка», «Скорость и работа команды» (карточка на менеджера), «Спрос».
5. **Скорость.** Агрегаты в SQL; страница — один снимок (`repeatable read`, только чтение), JIT выключен для её запросов (`set local jit = off`: запрос сообщений месяца переходит порог JIT и платит компиляцией). Сообщения читаются один раз за страницу (ответы и передачи — одним запросом) по окну периода ±7 дней. Новых индексов и миграции нет: на 1 000 000 сообщений страница укладывается в цель (замеры ниже).
6. **Доступ.** `GET /api/analytics` и `GET /api/analytics/items` — `@Roles('admin')` (менеджер — 403, без входа — 401); пункт меню «Аналитика» — в «Работе», только администратору (`adminOnly`), маршрут `/analytics` под `RequireRole role="admin"`.
7. **Период** — в адресе (`?period=week|month|quarter|custom&from=&to=`), по умолчанию — текущий месяц до сегодняшнего дня Бишкека; свои даты — не больше 366 дней.

## Global Constraints

1. После задачи — типы (`pnpm --filter @amin/contracts exec tsc --noEmit`, `pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json`, `pnpm --filter @amin/admin exec tsc --noEmit`), eslint и prettier по изменённым файлам, тесты затронутых файлов. Интеграционные — на временном PostgreSQL 16 со стабом `uuidv7()`, упорядоченным по времени (свой каталог `/tmp/pg105`, порт 55438; `int.sh` — `TEST_DATABASE_ADMIN_URL` на него и `pnpm exec vitest run --project integration`); проекту нужен 18 — полный прогон делает CI. В конце — `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm test:unit`, `pnpm build`, `bash scripts/e2e-smoke.sh`.
2. Совместимость на время выкладки: новые пути API, старая админка их не зовёт; миграции нет; контракты только добавлены.
3. Не трогаются: AI, сообщения, сделки, заявки, очередь «Нужно действие» (только читается). Текст заметки `handoff_to_human` тот же (префикс вынесен в `AI_HANDED_PREFIX`). Живых запросов нет.

Инструменты применения: `T=/tmp/claude-0/s/524875595464/scratchpad/tools`, `P=docs/superpowers/plans/2026-11-17-stage-10/105-owner-analytics.md`, рабочая папка — корень ветки; `STEP=<шаг> node $T/apply-plan.mjs $P <задача> .`.

---
### Task 1: Контракт раздела «Аналитика»: период, сравнение, ответ, список за цифрой

**Files:**
- Create: `packages/contracts/src/analytics.ts`, `packages/contracts/src/analytics.spec.ts`
- Modify: `packages/contracts/src/index.ts`

- [ ] **Step 1: Тесты**

#### Файл `packages/contracts/src/analytics.spec.ts`

```ts
import { describe, expect, it } from 'vitest';
import {
  ANALYTICS_FUNNEL,
  ANALYTICS_MAX_DAYS,
  AnalyticsItemsQuerySchema,
  AnalyticsQuerySchema,
  analyticsRange,
} from './analytics.js';
import { DEAL_STAGES } from './deals.js';

const ID = '01923d4e-0000-7000-8000-000000000000';

describe('the period of «Аналитика»', () => {
  it('is the week from its Monday to today, against the same days a week before', () => {
    // 2026-12-16 is a Wednesday.
    expect(analyticsRange('week', '2026-12-16')).toEqual({
      from: '2026-12-14',
      to: '2026-12-16',
      compareFrom: '2026-12-07',
      compareTo: '2026-12-09',
    });
    // A Monday: one day against one day; a Sunday: the whole week.
    expect(analyticsRange('week', '2026-12-14')).toMatchObject({
      from: '2026-12-14',
      compareFrom: '2026-12-07',
      compareTo: '2026-12-07',
    });
    expect(analyticsRange('week', '2026-12-20')).toMatchObject({
      from: '2026-12-14',
      to: '2026-12-20',
    });
  });

  it('is the month from its first day to today, against the same days of the month before', () => {
    expect(analyticsRange('month', '2026-12-15')).toEqual({
      from: '2026-12-01',
      to: '2026-12-15',
      compareFrom: '2026-11-01',
      compareTo: '2026-11-15',
    });
    // The 31st against a month of 30 days, of February, of January of the year before.
    expect(analyticsRange('month', '2026-12-31')).toMatchObject({ compareTo: '2026-11-30' });
    expect(analyticsRange('month', '2027-03-31')).toMatchObject({
      compareFrom: '2027-02-01',
      compareTo: '2027-02-28',
    });
    expect(analyticsRange('month', '2027-01-10')).toMatchObject({
      from: '2027-01-01',
      compareFrom: '2026-12-01',
      compareTo: '2026-12-10',
    });
  });

  it('is the quarter from its first day to today, against the quarter before', () => {
    expect(analyticsRange('quarter', '2026-12-15')).toEqual({
      from: '2026-10-01',
      to: '2026-12-15',
      compareFrom: '2026-07-01',
      compareTo: '2026-09-15',
    });
    expect(analyticsRange('quarter', '2027-02-10')).toMatchObject({
      from: '2027-01-01',
      compareFrom: '2026-10-01',
      compareTo: '2026-11-10',
    });
    expect(analyticsRange('quarter', '2026-05-31')).toMatchObject({ compareTo: '2026-02-28' });
  });

  it('is the chosen days against as many days just before them', () => {
    expect(
      analyticsRange('custom', '2026-12-15', { from: '2026-12-01', to: '2026-12-10' }),
    ).toEqual({
      from: '2026-12-01',
      to: '2026-12-10',
      compareFrom: '2026-11-21',
      compareTo: '2026-11-30',
    });
    // Swapped dates are put in order; one day against the day before.
    expect(
      analyticsRange('custom', '2026-12-15', { from: '2026-12-10', to: '2026-12-01' }),
    ).toMatchObject({ from: '2026-12-01', to: '2026-12-10' });
    expect(
      analyticsRange('custom', '2026-12-15', { from: '2026-12-05', to: '2026-12-05' }),
    ).toMatchObject({ compareFrom: '2026-12-04', compareTo: '2026-12-04' });
    // Without chosen days — the month.
    expect(analyticsRange('custom', '2026-12-15')).toEqual(analyticsRange('month', '2026-12-15'));
  });
});

describe('the requests of «Аналитика»', () => {
  const range = {
    from: '2026-12-01',
    to: '2026-12-15',
    compareFrom: '2026-11-01',
    compareTo: '2026-11-15',
  };

  it('takes two periods of days in order, at most ANALYTICS_MAX_DAYS each', () => {
    expect(AnalyticsQuerySchema.parse(range)).toEqual(range);
    expect(AnalyticsQuerySchema.safeParse({ ...range, from: '2026-12-16' }).success).toBe(false);
    expect(
      AnalyticsQuerySchema.safeParse({
        ...range,
        compareFrom: '2026-11-16',
        compareTo: '2026-11-15',
      }).success,
    ).toBe(false);
    expect(AnalyticsQuerySchema.safeParse({ ...range, from: '2025-12-01' }).success).toBe(false);
    expect(ANALYTICS_MAX_DAYS).toBe(366);
    expect(AnalyticsQuerySchema.safeParse({ ...range, to: '2026-12-32' }).success).toBe(false);
  });

  it('has the funnel of the stages from the request to the payment', () => {
    expect(ANALYTICS_FUNNEL).toEqual(DEAL_STAGES.slice(0, 7));
  });

  it('asks the list of a number with its value where the number has one', () => {
    const items = { from: '2026-12-01', to: '2026-12-15' };
    expect(AnalyticsItemsQuerySchema.parse({ ...items, metric: 'paid' })).toEqual({
      ...items,
      metric: 'paid',
    });
    expect(AnalyticsItemsQuerySchema.safeParse({ ...items, metric: 'stage' }).success).toBe(false);
    expect(
      AnalyticsItemsQuerySchema.safeParse({ ...items, metric: 'stage', value: 'lead' }).success,
    ).toBe(true);
    // Only the stages of the funnel, the reasons a manager gives, a manager or nobody, a month.
    expect(
      AnalyticsItemsQuerySchema.safeParse({ ...items, metric: 'stage', value: 'returned' }).success,
    ).toBe(false);
    expect(
      AnalyticsItemsQuerySchema.safeParse({ ...items, metric: 'lost', value: 'merged' }).success,
    ).toBe(false);
    expect(
      AnalyticsItemsQuerySchema.safeParse({ ...items, metric: 'manager_paid', value: ID }).success,
    ).toBe(true);
    expect(
      AnalyticsItemsQuerySchema.safeParse({ ...items, metric: 'manager_paid', value: 'none' })
        .success,
    ).toBe(false);
    expect(
      AnalyticsItemsQuerySchema.safeParse({ ...items, metric: 'waiting', value: 'none' }).success,
    ).toBe(true);
    expect(
      AnalyticsItemsQuerySchema.safeParse({ ...items, metric: 'month', value: '2027-01' }).success,
    ).toBe(true);
    expect(
      AnalyticsItemsQuerySchema.safeParse({ ...items, metric: 'month', value: '2027-1' }).success,
    ).toBe(false);
    expect(
      AnalyticsItemsQuerySchema.safeParse({ ...items, metric: 'destination', value: 'Турция' })
        .success,
    ).toBe(true);
    expect(
      AnalyticsItemsQuerySchema.safeParse({ ...items, metric: 'paid', value: 'x' }).success,
    ).toBe(false);
  });
});
```

- [ ] **Step 2: Тесты падают**

Run: `pnpm --filter @amin/contracts exec vitest run src/analytics.spec.ts`

Expected/получено: FAIL — `Error: Cannot find module './analytics.js' imported from …/analytics.spec.ts`.

- [ ] **Step 3: Код**

#### Файл `packages/contracts/src/analytics.ts`

```ts
import * as z from 'zod';
import { DEAL_LOST_REASONS } from './deal-lost.js';
import { DealCustomerSchema } from './deals.js';
import { daysBetween } from './search.js';

/*
 * «Аналитика» (stage 10, part 105; the owner, 2026-12-15: «полная аналитика по работе с клиентами
 * для основателя турфирмы … без лишней информации и каши», «без рекламы», «новых клиентов в общем,
 * также по вотсапу и инсте»): one page of the administrators — the totals of a period against the
 * period before, the funnel of the deals, the speed and the work of the team, the demand. No source
 * of the customers, no advert, no profit. Days are Bishkek's; every number counts the events whose
 * time falls within the period.
 */

/** The periods of the page: the current week, month, quarter, or chosen days. */
export const ANALYTICS_PERIODS = ['week', 'month', 'quarter', 'custom'] as const;
export type AnalyticsPeriod = (typeof ANALYTICS_PERIODS)[number];

/** The longest period, in days. */
export const ANALYTICS_MAX_DAYS = 366;

/** The steps of the funnel: the stages of a deal from the request to the payment. */
export const ANALYTICS_FUNNEL = [
  'new_contact',
  'discovery',
  'offers_shown',
  'tour_chosen',
  'lead',
  'booked',
  'paid',
] as const;
export type AnalyticsFunnelStage = (typeof ANALYTICS_FUNNEL)[number];

/** The rows of a list of the demand at most (the directions, the months, the empty searches). */
export const ANALYTICS_TOP = 8;
/** The customers of a list behind a number at most. */
export const ANALYTICS_ITEMS_MAX = 100;
/** «Ждут ответа дольше часа»: how long a customer waits, in hours. */
export const ANALYTICS_WAIT_HOURS = 1;

const Day = z.iso.date();
const Iso = z.iso.datetime({ offset: true });

const DAY_MS = 86_400_000;
const msOf = (day: string) => Date.parse(`${day}T00:00:00Z`);
const dayOf = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const addDays = (day: string, days: number) => dayOf(msOf(day) + days * DAY_MS);

/** The same day `months` months before, or the last day of that month when it is shorter. */
function monthsBack(day: string, months: number): string {
  const date = new Date(msOf(day));
  const year = date.getUTCFullYear();
  const month = date.getUTCMonth() - months;
  const last = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return dayOf(Date.UTC(year, month, Math.min(date.getUTCDate(), last)));
}

/** The first day of the month of `day`, `months` months before. */
function monthStart(day: string, months: number): string {
  const date = new Date(msOf(day));
  return dayOf(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() - months, 1));
}

/** A period of days, both included, and the period it is compared with. */
export interface AnalyticsRange {
  from: string;
  to: string;
  compareFrom: string;
  compareTo: string;
}

/**
 * The days of a period, `today` being the day in Bishkek: the current week (from Monday), month or
 * quarter up to today, against the same days of the week, month or quarter before (the 31st against
 * a shorter month — its last day); chosen days against as many days just before them. Without
 * chosen days `custom` is the month.
 */
export function analyticsRange(
  period: AnalyticsPeriod,
  today: string,
  custom?: { from: string; to: string },
): AnalyticsRange {
  switch (period) {
    case 'week': {
      const monday = addDays(today, -((new Date(msOf(today)).getUTCDay() + 6) % 7));
      return {
        from: monday,
        to: today,
        compareFrom: addDays(monday, -7),
        compareTo: addDays(today, -7),
      };
    }
    case 'month':
      return {
        from: monthStart(today, 0),
        to: today,
        compareFrom: monthStart(today, 1),
        compareTo: monthsBack(today, 1),
      };
    case 'quarter': {
      const inQuarter = new Date(msOf(today)).getUTCMonth() % 3;
      return {
        from: monthStart(today, inQuarter),
        to: today,
        compareFrom: monthStart(today, inQuarter + 3),
        compareTo: monthsBack(today, 3),
      };
    }
    case 'custom': {
      if (custom === undefined) return analyticsRange('month', today);
      const [from, to] =
        custom.from <= custom.to ? [custom.from, custom.to] : [custom.to, custom.from];
      const days = daysBetween(from, to) + 1;
      return { from, to, compareFrom: addDays(from, -days), compareTo: addDays(from, -1) };
    }
  }
}

const inOrder = (from: string, to: string) =>
  from <= to && daysBetween(from, to) + 1 <= ANALYTICS_MAX_DAYS;

/** Query of `GET /api/analytics`: the period and the period it is compared with. */
export const AnalyticsQuerySchema = z
  .object({ from: Day, to: Day, compareFrom: Day, compareTo: Day })
  .refine((query) => inOrder(query.from, query.to), {
    message: `From before to, at most ${ANALYTICS_MAX_DAYS} days`,
  })
  .refine((query) => inOrder(query.compareFrom, query.compareTo), {
    message: `From before to, at most ${ANALYTICS_MAX_DAYS} days`,
  });
export type AnalyticsQuery = z.infer<typeof AnalyticsQuerySchema>;

/** A number of the period and of the period before. */
const PairSchema = z.object({ current: z.int().min(0), previous: z.int().min(0) });
export type AnalyticsPair = z.infer<typeof PairSchema>;

/** A sum of one currency. */
const MoneySchema = z.object({ currency: z.string(), amount: z.number().min(0) });

/** The answers of a period: how many, and the median time from the customer's word, seconds. */
const ReplySchema = z.object({
  count: z.int().min(0),
  medianSeconds: z.number().min(0).nullable(),
});
export type AnalyticsReply = z.infer<typeof ReplySchema>;

const Count = z.int().min(0);

export const AnalyticsOverviewSchema = z.object({
  range: z.object({ from: Day, to: Day, compareFrom: Day, compareTo: Day }),
  /**
   * Since when the CRM writes the stages of the deals itself: the first event of a deal not carried
   * over from before the CRM (migration 0046); null — no deal yet. Earlier numbers of the deals,
   * the bookings and the payments are incomplete.
   */
  dealsSince: Iso.nullable(),
  /** The oldest search kept (the searches are kept SEARCH_RETENTION_DAYS days). */
  searchesSince: Iso,
  summary: z.object({
    customers: PairSchema,
    customersWhatsapp: PairSchema,
    customersInstagram: PairSchema,
    deals: PairSchema,
    leads: PairSchema,
    booked: PairSchema,
    paid: PairSchema,
    /** The sums of the payments by currency, the currency's code in order. */
    paidSums: z.object({ current: z.array(MoneySchema), previous: z.array(MoneySchema) }),
    /** The payments of the period without a sum. */
    paidWithoutSum: Count,
  }),
  funnel: z.object({
    /** The requests of the period that reached each stage, by now. */
    steps: z.array(z.object({ stage: z.enum(ANALYTICS_FUNNEL), count: Count })),
    /** The deals lost in the period, by the reason a manager gave. */
    lost: z.array(z.object({ reason: z.enum(DEAL_LOST_REASONS), count: Count })),
  }),
  team: z.object({
    bot: ReplySchema,
    managers: ReplySchema,
    /** The customers to whom the bot made a lead itself in the period. */
    botLeads: Count,
    /** The customers whose conversation the bot handed to a manager in the period (not for a lead). */
    botHandoffs: Count,
    people: z.array(
      z.object({
        id: z.uuid(),
        name: z.string(),
        active: z.boolean(),
        /** The open deals of the manager's customers now. */
        open: Count,
        /** The payments of the period of the manager's customers. */
        paid: Count,
        /** The requests of the period of the manager's customers, and how many of them are paid. */
        cohort: Count,
        cohortPaid: Count,
        reply: ReplySchema,
        /** The manager's customers who wait for an answer longer than ANALYTICS_WAIT_HOURS now. */
        waiting: Count,
      }),
    ),
    /** The customers nobody holds who wait longer than ANALYTICS_WAIT_HOURS now. */
    unheldWaiting: Count,
  }),
  demand: z.object({
    destinations: z.array(z.object({ name: z.string(), count: Count })),
    noDestination: Count,
    months: z.array(z.object({ month: z.string().regex(/^\d{4}-\d{2}$/), count: Count })),
    noMonth: Count,
    /** The leads of the period: of the agency's excursion tours, and of the hotels. */
    excursion: Count,
    hotel: Count,
    /** The countries the bot searched, by customers, and how many of them it found nothing for. */
    empty: z.array(z.object({ country: z.string(), searched: Count, empty: Count })),
  }),
});
export type AnalyticsOverview = z.infer<typeof AnalyticsOverviewSchema>;

/**
 * The numbers a list of customers stands behind (`GET /api/analytics/items`). With a value: the
 * stage of the funnel (`stage`), the reason (`lost`), the manager (`manager_open`, `manager_paid`;
 * `waiting` — or `none`), the place (`destination`), the month `YYYY-MM` (`month`), the country
 * (`empty`).
 */
export const ANALYTICS_METRICS = [
  'customers',
  'customers_whatsapp',
  'customers_instagram',
  'deals',
  'leads',
  'booked',
  'paid',
  'stage',
  'lost',
  'bot_leads',
  'bot_handoffs',
  'manager_open',
  'manager_paid',
  'waiting',
  'destination',
  'month',
  'excursion',
  'hotel',
  'empty',
] as const;
export type AnalyticsMetric = (typeof ANALYTICS_METRICS)[number];

/** What the value of each metric with one must be. */
const VALUES: Partial<Record<AnalyticsMetric, z.ZodType>> = {
  stage: z.enum(ANALYTICS_FUNNEL),
  lost: z.enum(DEAL_LOST_REASONS),
  manager_open: z.uuid(),
  manager_paid: z.uuid(),
  waiting: z.union([z.uuid(), z.literal('none')]),
  destination: z.string().min(1).max(100),
  month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),
  empty: z.string().min(1).max(100),
};

export const AnalyticsItemsQuerySchema = z
  .object({
    from: Day,
    to: Day,
    metric: z.enum(ANALYTICS_METRICS),
    value: z.string().max(100).optional(),
  })
  .refine((query) => inOrder(query.from, query.to), {
    message: `From before to, at most ${ANALYTICS_MAX_DAYS} days`,
  })
  .refine(
    (query) => {
      const value = VALUES[query.metric];
      return value === undefined ? query.value === undefined : value.safeParse(query.value).success;
    },
    { message: 'A value of its kind where the metric has one, none otherwise', path: ['value'] },
  );
export type AnalyticsItemsQuery = z.infer<typeof AnalyticsItemsQuerySchema>;

export const AnalyticsItemSchema = z.object({
  customer: DealCustomerSchema,
  dealId: z.uuid().nullable(),
  /** When it happened: the customer came, the deal began, the payment, the wait began. */
  at: Iso,
  /** The sum of a payment, of a deal; null — none. */
  amount: z.number().nullable(),
  currency: z.string().nullable(),
});
export type AnalyticsItem = z.infer<typeof AnalyticsItemSchema>;

export const AnalyticsItemsResponseSchema = z.object({
  /** Newest first, at most ANALYTICS_ITEMS_MAX. */
  items: z.array(AnalyticsItemSchema),
  total: Count,
});
export type AnalyticsItemsResponse = z.infer<typeof AnalyticsItemsResponseSchema>;
```

#### Правка `packages/contracts/src/index.ts`

Было:

```ts
export * from './ai-usage.js';
```

Стало:

```ts
export * from './ai-usage.js';
export * from './analytics.js';
```

- [ ] **Step 4: Тесты проходят**

Run: `pnpm --filter @amin/contracts exec vitest run src/analytics.spec.ts`; `pnpm --filter @amin/contracts exec tsc --noEmit`; eslint и prettier по файлам задачи.

Expected: PASS.

- [ ] **Step 5: Коммит**

```bash
git add packages/contracts/src/analytics.ts packages/contracts/src/analytics.spec.ts packages/contracts/src/index.ts
git commit -m "feat: the contract of «Аналитика» - the period against the one before, the numbers, the list behind a number (stage 10, part 105)"
```

### Task 2: API `GET /analytics` и `GET /analytics/items` — числа периода и клиенты за каждым

**Files:**
- Create: `apps/api/src/analytics/analytics-sql.ts`, `apps/api/src/analytics/analytics-reader.ts`, `apps/api/src/analytics/analytics.controller.ts`
- Modify: `apps/api/src/deals/deals-admin.module.ts`, `apps/api/src/conversations/system-notes.ts`
- Create (тесты): `apps/api/test/analytics-api.int-spec.ts`

- [ ] **Step 1: Тесты**

Свои данные в своей базе (`DealWorld`): ноябрь 2026 против октября, клиенты A…J на границах суток Бишкека (`2026-10-31T17:59:59Z` — ещё октябрь, `2026-10-31T18:00:00Z` — уже ноябрь, `2026-11-30T18:00:00Z` — уже декабрь), удалённый D, сделка, закрытая слиянием, перенесённые миграцией события G и I, ответ «не ушёл» и «отменён», поиск панели, ожидающие сейчас W, X, Y.

#### Файл `apps/api/test/analytics-api.int-spec.ts`

```ts
import {
  type AnalyticsItemsResponse,
  AnalyticsItemsResponseSchema,
  type AnalyticsOverview,
  AnalyticsOverviewSchema,
  type DealStage,
  type SearchQuery,
} from '@amin/contracts';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { noteText } from '../src/conversations/system-notes.js';
import {
  conversations,
  customers,
  dealEvents,
  deals,
  leads,
  messages,
  searches,
  suppliers,
} from '../src/db/schema.js';
import type { SignedInManager } from './support/auth.js';
import { DealWorld } from './support/deal-world.js';

const HOUR = 3_600_000;
const at = (iso: string) => new Date(iso);

/** November 2026 in Bishkek against October: 1 November begins at 31 October 18:00 UTC. */
const RANGE = 'from=2026-11-01&to=2026-11-30&compareFrom=2026-10-01&compareTo=2026-10-31';
const NOVEMBER = 'from=2026-11-01&to=2026-11-30';

const QUERY: SearchQuery = {
  departure: 'Бишкек',
  country: 'Турция',
  resorts: [],
  checkIn: { from: '2027-01-10', to: '2027-01-17' },
  nights: { from: 7, to: 7 },
  adults: 2,
  childrenAges: [],
  meals: [],
  stars: [],
};

type Channel = 'whatsapp' | 'instagram';

interface Person {
  id: string;
  conversationId: string | null;
  channel: Channel | null;
}

describe('GET /analytics', () => {
  let world: DealWorld;
  let overview: AnalyticsOverview;
  const names = new Map<string, string>();
  const ids: Record<string, Person> = {};
  const dealIds: Record<string, string> = {};

  const get = (url: string, as?: SignedInManager | null) =>
    world.call('GET', url, { as: as === undefined ? world.admin : as });
  const items = async (query: string): Promise<AnalyticsItemsResponse> => {
    const response = await get(`/analytics/items?${query}`);
    expect(response.statusCode).toBe(200);
    return AnalyticsItemsResponseSchema.parse(response.json());
  };
  const namesOf = (list: AnalyticsItemsResponse) =>
    list.items.map((item) => names.get(item.customer.id));

  /** A customer added at `created`, with a conversation of `channel` (none — added by hand). */
  const person = async (
    key: string,
    created: string,
    channel: Channel | null,
    values: Partial<typeof customers.$inferInsert> = {},
  ): Promise<Person> => {
    const [row] = await world.db
      .insert(customers)
      .values({ name: `Клиент ${key}`, createdAt: at(created), ...values })
      .returning({ id: customers.id });
    names.set(row!.id, key);
    let conversationId: string | null = null;
    if (channel !== null) {
      const [conversation] = await world.db
        .insert(conversations)
        .values({ customerId: row!.id, channel, mode: 'ai', createdAt: at(created) })
        .returning({ id: conversations.id });
      conversationId = conversation!.id;
    }
    ids[key] = { id: row!.id, conversationId, channel };
    return ids[key];
  };

  /**
   * A deal of the customer begun at `created`, its stages at their times; `migrated` — carried over
   * by the CRM's migration at that stage.
   */
  const deal = async (
    key: string,
    of: Person,
    created: string,
    stage: DealStage,
    moves: readonly [DealStage, string][],
    values: Partial<typeof deals.$inferInsert> = {},
    migrated: DealStage | null = null,
  ) => {
    const [row] = await world.db
      .insert(deals)
      .values({
        customerId: of.id,
        conversationId: of.conversationId,
        stage,
        factsSince: at(created),
        stageChangedAt: at(created),
        touchedAt: at(created),
        createdAt: at(created),
        ...values,
      })
      .returning({ id: deals.id });
    dealIds[key] = row!.id;
    await world.db.insert(dealEvents).values([
      {
        dealId: row!.id,
        at: at(created),
        kind: 'created',
        actor: 'auto',
        toStage: migrated ?? 'new_contact',
        fact: migrated === null ? 'customer_message' : 'migration',
      },
      ...moves.map(([to, time]) => ({
        dealId: row!.id,
        at: at(time),
        kind: to === 'lost' ? ('lost' as const) : ('stage' as const),
        actor: 'manager' as const,
        toStage: to,
      })),
    ]);
    return row!.id;
  };

  const lead = async (
    of: Person,
    created: string,
    source: 'ai' | 'manager' | 'excursion',
    dealId: string | null,
  ) => {
    const [supplier] = await world.db.select({ id: suppliers.id }).from(suppliers).limit(1);
    const offerId =
      source === 'ai' ? (await world.fixtures.offers(supplier!.id, 1))[0]! : undefined;
    await world.db.insert(leads).values({
      conversationId: of.conversationId,
      customerId: of.id,
      offerId,
      source,
      priceAtSearch: 1_000,
      recheckStatus: 'unconfirmed',
      currency: 'USD',
      customerName: 'Клиент',
      dealId,
      createdAt: at(created),
      ...(source === 'excursion' ? { hotelName: 'Тур по Турции', checkIn: '2027-01-10' } : {}),
    });
  };

  /** A message of the conversation of the customer. */
  const say = async (
    of: Person,
    author: 'customer' | 'ai' | 'manager' | 'system',
    time: string,
    values: Partial<typeof messages.$inferInsert> = {},
  ) => {
    await world.db.insert(messages).values({
      conversationId: of.conversationId!,
      channel: of.channel!,
      direction: author === 'customer' ? 'in' : 'out',
      author,
      type: 'text',
      text: 'x',
      occurredAt: at(time),
      status: author === 'customer' || author === 'system' ? 'received' : 'sent',
      ...values,
    });
  };

  const search = async (
    of: Person | null,
    country: string,
    found: number,
    time: string,
    partial = false,
  ) => {
    await world.db.insert(searches).values({
      conversationId: of?.conversationId ?? null,
      query: { ...QUERY, country },
      queryHash: `analytics-${country}-${time}`,
      partial,
      resultCount: found,
      supplierResults: [],
      durationMs: 10,
      createdAt: at(time),
    });
  };

  beforeAll(async () => {
    world = await DealWorld.create(inject('adminUrl'));
    const manager = world.manager.manager.id;
    const admin = world.admin.manager.id;

    // A: November's first hours, WhatsApp, the manager's — the whole way to the payment.
    const a = await person('A', '2026-11-01T00:00:00Z', 'whatsapp', { managerId: manager });
    const aDeal = await deal(
      'A',
      a,
      '2026-11-01T00:00:00Z',
      'paid',
      [
        ['discovery', '2026-11-01T00:01:00Z'],
        ['offers_shown', '2026-11-01T01:00:00Z'],
        ['tour_chosen', '2026-11-01T02:00:00Z'],
        ['lead', '2026-11-02T00:00:00Z'],
        ['booked', '2026-11-03T00:00:00Z'],
        ['paid', '2026-11-10T00:00:00Z'],
      ],
      { amount: 1_500, currency: 'USD', destination: 'Турция', tripFrom: '2027-01-10' },
    );
    await lead(a, '2026-11-02T00:00:00Z', 'ai', aDeal);
    await say(a, 'customer', '2026-11-01T00:00:00Z');
    await say(a, 'customer', '2026-11-01T00:00:30Z');
    await say(a, 'ai', '2026-11-01T00:01:00Z');
    await say(a, 'customer', '2026-11-02T10:00:00Z');
    await say(a, 'ai', '2026-11-02T10:00:20Z', { status: 'failed' });
    await say(a, 'ai', '2026-11-02T10:02:00Z', { status: 'delivered' });
    await say(a, 'system', '2026-11-02T10:03:00Z', {
      text: noteText({ reason: 'asked', topic: 'customer_asked', summary: 'x' }, null),
    });
    await say(a, 'customer', '2026-11-02T10:05:00Z');
    await say(a, 'manager', '2026-11-02T10:15:00Z', { managerId: manager, status: 'read' });
    await say(a, 'customer', '2026-11-03T09:00:00Z');
    // From the phone: the managers' answer without a name.
    await say(a, 'manager', '2026-11-03T09:30:00Z');
    await search(a, 'Турция', 0, '2026-11-02T09:00:00Z');
    await search(a, 'Турция', 12, '2026-11-03T08:00:00Z');

    // B: the last hour of November, Instagram, nobody's; an excursion lead of the bot.
    const b = await person('B', '2026-11-30T17:00:00Z', 'instagram');
    const bDeal = await deal('B', b, '2026-11-30T17:00:00Z', 'discovery', [
      ['discovery', '2026-11-30T18:00:29Z'],
    ]);
    await lead(b, '2026-11-30T17:30:00Z', 'excursion', bDeal);
    await say(b, 'system', '2026-11-30T17:31:00Z', {
      text: noteText({ reason: 'lead', leadId: bDeal }, null),
    });
    await say(b, 'customer', '2026-11-30T17:59:59Z');
    // The answer after the end of the period answers a wait begun in it.
    await say(b, 'ai', '2026-11-30T18:00:29Z');
    await search(b, 'Египет', 0, '2026-11-30T17:10:00Z');

    // C: the last second of 31 October in Bishkek, the administrator's; booked at the first second
    // of November, paid at the first second of December.
    const c = await person('C', '2026-10-31T17:59:59Z', 'whatsapp', { managerId: admin });
    await deal(
      'C',
      c,
      '2026-10-31T17:59:59Z',
      'paid',
      [
        ['booked', '2026-10-31T18:00:00Z'],
        ['paid', '2026-11-30T18:00:00Z'],
      ],
      { amount: 2_000, currency: 'EUR', destination: 'ОАЭ' },
    );
    await say(c, 'customer', '2026-10-31T17:59:00Z');
    await say(c, 'ai', '2026-10-31T18:01:00Z');

    // D: erased — counts nowhere.
    const d = await person('D', '2026-11-05T00:00:00Z', 'whatsapp', {
      erasedAt: at('2026-12-01T00:00:00Z'),
    });
    const dDeal = await deal(
      'D',
      d,
      '2026-11-05T00:00:00Z',
      'paid',
      [['paid', '2026-11-06T00:00:00Z']],
      { amount: 700, currency: 'USD' },
    );
    await lead(d, '2026-11-05T04:00:00Z', 'manager', dDeal);
    await say(d, 'customer', '2026-11-05T01:00:00Z');
    await say(d, 'ai', '2026-11-05T01:01:00Z');
    await say(d, 'system', '2026-11-05T02:00:00Z', {
      text: noteText({ reason: 'ai_failed' }, null),
    });
    await search(d, 'Египет', 0, '2026-11-05T03:00:00Z');

    // E: the manager's; lost as too expensive, and a deal a merge closed.
    const e = await person('E', '2026-11-06T00:00:00Z', 'whatsapp', { managerId: manager });
    const eDeal = await deal(
      'E',
      e,
      '2026-11-06T00:00:00Z',
      'lost',
      [
        ['offers_shown', '2026-11-06T03:00:00Z'],
        ['lost', '2026-11-07T00:00:00Z'],
      ],
      {
        lostReason: 'expensive',
        lostFromStage: 'offers_shown',
        closedAt: at('2026-11-07T00:00:00Z'),
        destination: 'Анталия',
        tripFrom: '2027-01-20',
      },
    );
    await deal('E2', e, '2026-11-06T01:00:00Z', 'lost', [['lost', '2026-11-08T00:00:00Z']], {
      lostReason: 'merged',
      lostFromStage: 'new_contact',
      closedAt: at('2026-11-08T00:00:00Z'),
      destination: 'Дубай',
    });
    await lead(e, '2026-11-06T05:00:00Z', 'manager', eDeal);
    await say(e, 'customer', '2026-11-06T05:00:00Z');
    await say(e, 'ai', '2026-11-06T05:00:10Z', { status: 'cancelled' });
    await say(e, 'system', '2026-11-06T06:00:00Z', {
      text: noteText({ reason: 'ai_failed' }, null),
    });
    await search(e, 'Египет', 0, '2026-11-06T04:00:00Z');

    // F: added by hand, no conversation.
    await person('F', '2026-11-08T00:00:00Z', null);

    // G: October, Instagram; a deal carried over by the CRM's migration, paid in October.
    const g = await person('G', '2026-10-10T00:00:00Z', 'instagram');
    const gDeal = await deal(
      'G',
      g,
      '2026-10-10T00:00:00Z',
      'paid',
      [['paid', '2026-10-20T00:00:00Z']],
      { amount: 900, currency: 'USD' },
      'lead',
    );
    await lead(g, '2026-10-12T00:00:00Z', 'excursion', gDeal);

    // I: September's, carried over; paid in November without a sum.
    const i = await person('I', '2026-09-01T00:00:00Z', 'whatsapp');
    await deal(
      'I',
      i,
      '2026-09-01T00:00:00Z',
      'paid',
      [['paid', '2026-11-15T00:00:00Z']],
      {},
      'lead',
    );

    // J: 1 December in Bishkek — out of November.
    await person('J', '2026-11-30T18:00:00Z', 'whatsapp');

    // K: written in the period, but the contact had a chat from before the connection — not new.
    const k = await person('K', '2026-11-09T00:00:00Z', 'whatsapp');
    await world.db
      .update(conversations)
      .set({ preexisting: true })
      .where(eq(conversations.id, k.conversationId!));

    // A search a supplier failed in (partial) found nothing by its fault, not the bot's.
    await search(a, 'Египет', 0, '2026-11-04T00:00:00Z', true);

    // A search of the panel: no conversation, not the bot's.
    await search(null, 'Египет', 0, '2026-11-10T00:00:00Z');

    // Who waits now: W (the manager's, 2 hours), X (nobody's, half an hour), Y (nobody's, 3 hours);
    // each went to the managers 5 minutes before the customer's word, nobody answered since.
    for (const [key, hours, holder] of [
      ['W', 2, manager],
      ['X', 0.5, null],
      ['Y', 3, null],
    ] as const) {
      const now = Date.now();
      const waiter = await person(key, new Date(now - 4 * HOUR).toISOString(), 'whatsapp', {
        managerId: holder,
      });
      const word = new Date(now - hours * HOUR);
      await world.db
        .update(conversations)
        .set({
          mode: 'human',
          modeChangedAt: new Date(word.getTime() - 5 * 60_000),
          lastMessageAt: word,
          lastCustomerMessageAt: word,
        })
        .where(eq(conversations.id, waiter.conversationId!));
      await say(waiter, 'customer', word.toISOString());
    }

    const response = await get(`/analytics?${RANGE}`);
    expect(response.statusCode).toBe(200);
    overview = AnalyticsOverviewSchema.parse(response.json());
  }, 60_000);

  afterAll(async () => {
    await world.close();
  });

  it('counts the totals of November against October by the days of Bishkek', () => {
    expect(overview.range).toEqual({
      from: '2026-11-01',
      to: '2026-11-30',
      compareFrom: '2026-10-01',
      compareTo: '2026-10-31',
    });
    expect(overview.summary).toEqual({
      // A, B, E, F; C — the last second of October; D erased; J — 1 December; K had a chat before.
      customers: { current: 4, previous: 2 },
      customersWhatsapp: { current: 2, previous: 1 },
      customersInstagram: { current: 1, previous: 1 },
      // A, B, E; the deal a merge closed and D's do not count.
      deals: { current: 3, previous: 2 },
      leads: { current: 3, previous: 1 },
      // A; C at the first second of November; I, paid at once. G in October by its payment.
      booked: { current: 3, previous: 1 },
      // A, I; C — 1 December; D erased.
      paid: { current: 2, previous: 1 },
      paidSums: {
        current: [{ currency: 'USD', amount: 1_500 }],
        previous: [{ currency: 'USD', amount: 900 }],
      },
      paidWithoutSum: 1,
    });
  });

  it('dates the stages from the first event the CRM wrote itself', () => {
    // G's payment: the earlier events of G and I were carried over by the migration.
    expect(overview.dealsSince).toBe('2026-10-20T00:00:00.000Z');
    const kept = Date.parse(overview.searchesSince);
    expect(Math.abs(kept - (Date.now() - 30 * 24 * HOUR))).toBeLessThan(60_000);
  });

  it('follows the requests of the period along the funnel, and the reasons of the lost ones', () => {
    expect(overview.funnel.steps).toEqual([
      { stage: 'new_contact', count: 3 },
      { stage: 'discovery', count: 3 },
      { stage: 'offers_shown', count: 2 },
      { stage: 'tour_chosen', count: 1 },
      { stage: 'lead', count: 1 },
      { stage: 'booked', count: 1 },
      { stage: 'paid', count: 1 },
    ]);
    // The merge's deal is not a loss.
    expect(overview.funnel.lost).toEqual([{ reason: 'expensive', count: 1 }]);
  });

  it('measures the answers by the median from the customer’s first unanswered word', () => {
    // The bot: 60 s (from the first of two words), 120 s (a failed reply is none), 30 s (B, the
    // answer past midnight); C's wait began in October, E's is unanswered (cancelled), D erased.
    expect(overview.team.bot).toEqual({ count: 3, medianSeconds: 60 });
    // 10 minutes in the panel, 30 minutes from the phone.
    expect(overview.team.managers).toEqual({ count: 2, medianSeconds: 1_200 });
    // A (the bot's lead), B (the bot's excursion lead); E's lead is a manager's.
    expect(overview.team.botLeads).toBe(2);
    // A asked for a person, E's turns failed; B's hand-over came with its lead; D erased.
    expect(overview.team.botHandoffs).toBe(2);
  });

  it('gives each manager the work of their customers and who waits for them now', () => {
    const manager = overview.team.people.find((row) => row.id === world.manager.manager.id);
    const admin = overview.team.people.find((row) => row.id === world.admin.manager.id);
    expect(manager).toMatchObject({
      active: true,
      open: 1,
      paid: 1,
      cohort: 2,
      cohortPaid: 1,
      reply: { count: 1, medianSeconds: 600 },
      waiting: 1,
    });
    expect(admin).toMatchObject({
      open: 1,
      paid: 0,
      cohort: 0,
      cohortPaid: 0,
      reply: { count: 0, medianSeconds: null },
      waiting: 0,
    });
    // Y for 3 hours; X only half an hour.
    expect(overview.team.unheldWaiting).toBe(1);
  });

  it('shows the demand of the requests, the leads by kind and where the bot found nothing', () => {
    expect(overview.demand).toEqual({
      destinations: [
        { name: 'Анталия', count: 1 },
        { name: 'Турция', count: 1 },
      ],
      noDestination: 1,
      months: [{ month: '2027-01', count: 2 }],
      noMonth: 1,
      excursion: 1,
      hotel: 2,
      // B and E found nothing in Egypt; A found Turkey the second time; D erased; the panel's.
      empty: [{ country: 'Египет', searched: 2, empty: 2 }],
    });
  });

  it('lists the customers behind a number, newest first', async () => {
    const paid = await items(`${NOVEMBER}&metric=paid`);
    expect(namesOf(paid)).toEqual(['I', 'A']);
    expect(paid.total).toBe(2);
    expect(paid.items[1]).toMatchObject({
      dealId: dealIds['A'],
      at: '2026-11-10T00:00:00.000Z',
      amount: 1_500,
      currency: 'USD',
    });
    expect(paid.items[0]).toMatchObject({ amount: null, currency: null });
    expect(namesOf(await items(`${NOVEMBER}&metric=customers`))).toEqual(['B', 'F', 'E', 'A']);
    expect(namesOf(await items('from=2026-10-01&to=2026-10-31&metric=customers'))).toEqual([
      'C',
      'G',
    ]);
    expect(namesOf(await items(`${NOVEMBER}&metric=customers_instagram`))).toEqual(['B']);
    expect(namesOf(await items(`${NOVEMBER}&metric=booked`))).toEqual(['I', 'A', 'C']);
    expect(namesOf(await items(`${NOVEMBER}&metric=stage&value=offers_shown`))).toEqual(['E', 'A']);
    const lost = await items(`${NOVEMBER}&metric=lost&value=expensive`);
    expect(lost.items.map((item) => item.dealId)).toEqual([dealIds['E']]);
    expect(namesOf(await items(`${NOVEMBER}&metric=bot_leads`))).toEqual(['B', 'A']);
    expect(namesOf(await items(`${NOVEMBER}&metric=bot_handoffs`))).toEqual(['E', 'A']);
    expect(namesOf(await items(`${NOVEMBER}&metric=excursion`))).toEqual(['B']);
    expect(namesOf(await items(`${NOVEMBER}&metric=hotel`))).toEqual(['E', 'A']);
    expect(namesOf(await items(`${NOVEMBER}&metric=destination&value=Турция`))).toEqual(['A']);
    expect(namesOf(await items(`${NOVEMBER}&metric=month&value=2027-01`))).toEqual(['E', 'A']);
    expect(namesOf(await items(`${NOVEMBER}&metric=empty&value=Египет`))).toEqual(['B', 'E']);
  });

  it('lists the managers’ customers, and who waits now — the longest first', async () => {
    const manager = world.manager.manager.id;
    const admin = world.admin.manager.id;
    expect(namesOf(await items(`${NOVEMBER}&metric=manager_paid&value=${manager}`))).toEqual(['A']);
    expect(namesOf(await items(`${NOVEMBER}&metric=manager_open&value=${admin}`))).toEqual(['C']);
    expect(namesOf(await items(`${NOVEMBER}&metric=waiting&value=${manager}`))).toEqual(['W']);
    const nobody = await items(`${NOVEMBER}&metric=waiting&value=none`);
    expect(namesOf(nobody)).toEqual(['Y']);
    expect(nobody.items[0]!.customer).toMatchObject({ id: ids['Y']!.id, name: 'Клиент Y' });
  });

  it('is the administrators’ only', async () => {
    for (const url of [`/analytics?${RANGE}`, `/analytics/items?${NOVEMBER}&metric=paid`]) {
      const refused = await get(url, world.manager);
      expect(refused.statusCode).toBe(403);
      expect(world.codeOf(refused)).toBe('FORBIDDEN');
      expect((await get(url, null)).statusCode).toBe(401);
    }
  });

  it('refuses a period out of order or too long, and a number without its value', async () => {
    for (const url of [
      '/analytics?from=2026-11-30&to=2026-11-01&compareFrom=2026-10-01&compareTo=2026-10-31',
      '/analytics?from=2025-11-01&to=2026-11-30&compareFrom=2026-10-01&compareTo=2026-10-31',
      '/analytics?from=2026-11-01&to=2026-11-30',
      `/analytics/items?${NOVEMBER}&metric=stage`,
      `/analytics/items?${NOVEMBER}&metric=lost&value=merged`,
    ]) {
      expect((await get(url)).statusCode).toBe(400);
    }
  });
});
```

- [ ] **Step 2: Тесты падают**

Run: `bash int.sh test/analytics-api.int-spec.ts` (временный PostgreSQL 16, см. Global Constraints)

Expected/получено: FAIL — `AssertionError: expected 404 to be 200` (пути нет), 10 тестов пропущены.

- [ ] **Step 3: Код**

#### Файл `apps/api/src/analytics/analytics-sql.ts`

```ts
import {
  ANALYTICS_TOP,
  type AnalyticsFunnelStage,
  DEAL_LOST_REASONS,
  DEAL_STAGES,
  type LeadSource,
} from '@amin/contracts';
import { type SQL, sql } from 'drizzle-orm';
import { AI_FAILED_NOTE, AI_HANDED_PREFIX } from '../conversations/system-notes.js';

/*
 * The queries of «Аналитика» (stage 10, part 105): each number is a count over rows of one kind —
 * `customer_id`, `deal_id`, `at`, `amount`, `currency` — and the list behind the number is the same
 * rows (AnalyticsReader.items). Aggregates in SQL; no row of a customer leaves the database for a
 * count. Everywhere: an erased customer counts for nothing (a merged one is gone with its row), nor
 * does a deal the system closed (`merged`, `customer_erased`).
 */

/** Days of Bishkek, both included. */
export interface Days {
  readonly from: string;
  readonly to: string;
}

/** The start of the first day and of the day after the last one, in Bishkek. */
const startOf = (days: Days) => sql`(${days.from}::date)::timestamp at time zone 'Asia/Bishkek'`;
const endOf = (days: Days) => sql`(${days.to}::date + 1)::timestamp at time zone 'Asia/Bishkek'`;

/** A time within the days. */
export const inDays = (time: SQL, days: Days): SQL =>
  sql`${time} >= ${startOf(days)} and ${time} < ${endOf(days)}`;

/** The customer of `c` is not erased. */
const LIVE = sql`c.erased_at is null`;
/** The deal `d` was not closed by the system: a merge of two customers, an erasure. */
const REAL_DEAL = sql`d.lost_reason is distinct from 'merged' and d.lost_reason is distinct from 'customer_erased'`;

/** The place of a stage on the way of a deal, from 1 (`new_contact`); null for `lost`. */
const STAGES = sql.raw(`array[${DEAL_STAGES.map((stage) => `'${stage}'`).join(', ')}]::text[]`);
const rank = (stage: SQL) => sql`array_position(${STAGES}, ${stage})`;
export const rankOf = (stage: AnalyticsFunnelStage): number => DEAL_STAGES.indexOf(stage) + 1;

/** The furthest stage the deal `d` ever reached: now, before it was lost, in its history. */
const REACHED = sql`greatest(${rank(sql`d.stage`)}, ${rank(sql`d.lost_from_stage`)}, (select max(${rank(sql`e.to_stage`)}) from deal_events e where e.deal_id = d.id))`;

/** The channel of the customer's first conversation: where they first wrote. */
const FIRST_CHANNEL = sql`(select v.channel from conversations v where v.customer_id = c.id order by v.created_at, v.id limit 1)`;

/**
 * «Новые клиенты»: the customers added in the period — the first message, a manager by hand; of a
 * channel — whose first conversation is of it. A contact that had a chat with the firm in WhatsApp
 * before the connection (`preexisting`) is an old one, not new.
 */
export function newCustomers(days: Days, channel?: 'whatsapp' | 'instagram'): SQL {
  const ofChannel = channel === undefined ? sql`` : sql` and ${FIRST_CHANNEL} = ${channel}`;
  return sql`select c.id as customer_id, null::uuid as deal_id, c.created_at as at, null::numeric as amount, null::text as currency
    from customers c
    where ${LIVE} and ${inDays(sql`c.created_at`, days)}${ofChannel}
      and not exists (select 1 from conversations p where p.customer_id = c.id and p.preexisting)`;
}

/**
 * «Обращения»: the deals begun in the period, with the furthest stage each reached by now
 * (`reached`), its holder, place and first day of the trip.
 */
export function requests(days: Days): SQL {
  return sql`select d.customer_id, d.id as deal_id, d.created_at as at, d.amount, d.currency,
      ${REACHED} as reached, c.manager_id as holder, d.destination, d.trip_from
    from deals d
    join customers c on c.id = d.customer_id
    where ${LIVE} and ${REAL_DEAL} and ${inDays(sql`d.created_at`, days)}`;
}

/**
 * «Брони», «Оплаты»: the deals that reached the stage (or one after it) for the first time in the
 * period — by the history of the deal; a deal moved back and forth counts once, at its first time.
 */
export function reached(days: Days, stage: 'booked' | 'paid'): SQL {
  return sql`select d.customer_id, d.id as deal_id, r.at, d.amount, d.currency, c.manager_id as holder
    from (
      select e.deal_id, min(e.at) as at from deal_events e
      where ${rank(sql`e.to_stage`)} >= ${sql.raw(String(rankOf(stage)))} and e.at < ${endOf(days)}
      group by e.deal_id
    ) r
    join deals d on d.id = r.deal_id
    join customers c on c.id = d.customer_id
    where ${LIVE} and ${REAL_DEAL} and r.at >= ${startOf(days)}`;
}

/** «Заявки»: the leads made in the period — by the bot, by a manager, of an excursion tour. */
export function leadsOf(days: Days, sources?: readonly LeadSource[]): SQL {
  const ofSource =
    sources === undefined
      ? sql``
      : sql` and l.source in (${sql.join(
          sources.map((source) => sql`${source}`),
          sql`, `,
        )})`;
  return sql`select l.customer_id, l.deal_id, l.created_at as at, null::numeric as amount, null::text as currency, l.source
    from leads l
    join customers c on c.id = l.customer_id
    where ${LIVE} and ${inDays(sql`l.created_at`, days)}${ofSource}`;
}

/** «Бот довёл до заявки»: the customers with a lead of the bot in the period, at the first one. */
export function botLeads(days: Days): SQL {
  return sql`select distinct on (x.customer_id) x.customer_id, x.deal_id, x.at, x.amount, x.currency
    from (${leadsOf(days, ['ai', 'excursion'])}) x
    order by x.customer_id, x.at`;
}

/** A note of the bot handing the conversation over by itself, not for a lead. */
const HANDOFF = sql`(starts_with(m.text, ${AI_HANDED_PREFIX}) or m.text = ${AI_FAILED_NOTE})`;

/** «Бот передал менеджеру»: the customers the bot handed over in the period, at the first time. */
export function botHandoffs(days: Days): SQL {
  return sql`select distinct on (v.customer_id) v.customer_id, null::uuid as deal_id, m.occurred_at as at, null::numeric as amount, null::text as currency
    from messages m
    join conversations v on v.id = m.conversation_id
    join customers c on c.id = v.customer_id
    where ${LIVE} and m.author = 'system' and ${inDays(sql`m.occurred_at`, days)} and ${HANDOFF}
    order by v.customer_id, m.occurred_at`;
}

/** The deals lost in the period with a reason a manager gave (`reason`). */
export function lost(days: Days): SQL {
  return sql`select d.customer_id, d.id as deal_id, d.closed_at as at, d.amount, d.currency, d.lost_reason as reason
    from deals d
    join customers c on c.id = d.customer_id
    where ${LIVE} and d.stage = 'lost' and ${inDays(sql`d.closed_at`, days)}
      and d.lost_reason in (${sql.join(
        DEAL_LOST_REASONS.map((reason) => sql`${reason}`),
        sql`, `,
      )})`;
}

/** The open deals of the customers of a holder, now. */
export function openOf(holder: string): SQL {
  return sql`select d.customer_id, d.id as deal_id, d.created_at as at, d.amount, d.currency
    from deals d
    join customers c on c.id = d.customer_id
    where ${LIVE} and c.manager_id = ${holder} and d.stage not in ('returned', 'lost')`;
}

/**
 * The searches of the bot in the period by conversation and country: the best number of offers any
 * of them found (`best`; 0 — nothing). The searches of the panel and of the test chat have no
 * conversation; a search the cache gave back is the first conversation's (searches.conversation_id).
 * A partial search (a supplier failed) is not counted: it found nothing by the supplier's fault.
 */
export function searchesOf(days: Days): SQL {
  return sql`select v.customer_id, null::uuid as deal_id, min(s.created_at) as at, null::numeric as amount, null::text as currency,
      s.query->>'country' as country, max(s.result_count) as best
    from searches s
    join conversations v on v.id = s.conversation_id
    join customers c on c.id = v.customer_id
    where ${LIVE} and not s.partial and ${inDays(sql`s.created_at`, days)}
    group by s.conversation_id, v.customer_id, s.query->>'country'`;
}

const count = (rows: SQL) => sql`(select count(*)::int from (${rows}) x)`;

/** The numbers of «Итог периода» of one period. */
export function summarySql(days: Days): SQL {
  return sql`select ${count(newCustomers(days))} as customers,
      ${count(newCustomers(days, 'whatsapp'))} as "customersWhatsapp",
      ${count(newCustomers(days, 'instagram'))} as "customersInstagram",
      ${count(requests(days))} as deals,
      ${count(leadsOf(days))} as leads,
      ${count(reached(days, 'booked'))} as booked,
      ${count(reached(days, 'paid'))} as paid`;
}

/** The sums of the payments of the period by currency; `currency` null — the payments without one. */
export function paidSumsSql(days: Days): SQL {
  return sql`select x.currency, coalesce(sum(x.amount), 0)::float8 as amount, count(*)::int as count
    from (${reached(days, 'paid')}) x
    group by x.currency
    order by x.currency collate "C" nulls last`;
}

/** The steps of the funnel: the requests of the period that reached each stage by now. */
export function funnelSql(days: Days, stages: readonly AnalyticsFunnelStage[]): SQL {
  return sql`select array[${sql.join(
    stages.map(
      (stage) => sql`count(*) filter (where x.reached >= ${sql.raw(String(rankOf(stage)))})::int`,
    ),
    sql`, `,
  )}] as counts from (${requests(days)}) x`;
}

export function lostSql(days: Days): SQL {
  return sql`select x.reason, count(*)::int as count from (${lost(days)}) x group by x.reason`;
}

/**
 * The managers with their numbers: the open deals of their customers now, the payments of the
 * period, the requests of the period and how many of them are paid. By the holder of the customer
 * now (`customers.manager_id`).
 */
export function peopleSql(days: Days): SQL {
  return sql`with paid as materialized (${reached(days, 'paid')}),
      cohort as materialized (${requests(days)})
    select g.id, g.name, g.active,
      (select count(*)::int from deals d join customers c on c.id = d.customer_id
        where ${LIVE} and c.manager_id = g.id and d.stage not in ('returned', 'lost')) as open,
      (select count(*)::int from paid x where x.holder = g.id) as paid,
      (select count(*)::int from cohort x where x.holder = g.id) as cohort,
      (select count(*)::int from cohort x where x.holder = g.id and x.reached >= ${sql.raw(String(rankOf('paid')))}) as "cohortPaid"
    from managers g
    order by g.name collate "C", g.id`;
}

/** The days around the period a wait or its answer may lie in. */
const WAIT_MARGIN = sql`interval '7 days'`;

/**
 * The answers to the customers and the hand-overs of the bot, by one read of the messages of the
 * period. A wait begins with the customer's first message after the last answer that went (sent,
 * delivered, read: one that failed, was cancelled or still waits is none; a note of the system is
 * none) and ends with the next answer that went: of the bot (`ai`), of a manager (`manager`), of
 * one manager by name (`person`; an answer from the phone has no name). Medians of the waits begun
 * in the period, in seconds. `handoffs` — the customers the bot handed over in the period.
 */
export function teamSql(days: Days): SQL {
  return sql`with m as materialized (
      select m.id, m.conversation_id as c, m.occurred_at as at, m.author, m.manager_id
      from messages m
      where m.occurred_at >= ${startOf(days)} - ${WAIT_MARGIN} and m.occurred_at < ${endOf(days)} + ${WAIT_MARGIN}
        and (m.author = 'customer'
          or (m.author in ('ai', 'manager') and m.status in ('sent', 'delivered', 'read'))
          or (m.author = 'system' and ${HANDOFF}))
        and m.conversation_id in (select v.id from conversations v join customers c on c.id = v.customer_id where ${LIVE})
    ), numbered as (
      select m.*, count(*) filter (where m.author <> 'customer') over (partition by m.c order by m.at, m.id) as n
      from m where m.author <> 'system'
    ), grouped as (
      select numbered.*, min(numbered.at) filter (where numbered.author = 'customer') over (partition by numbered.c, numbered.n) as began
      from numbered
    ), answered as (
      select grouped.*, lag(grouped.began) over (partition by grouped.c order by grouped.at, grouped.id) as asked
      from grouped
    ), waits as (
      select a.author, a.manager_id, extract(epoch from a.at - a.asked)::float8 as seconds
      from answered a
      where a.author <> 'customer' and ${inDays(sql`a.asked`, days)}
    )
    select 'ai' as kind, null::uuid as manager_id, count(*)::int as count,
        percentile_cont(0.5) within group (order by seconds) as median
      from waits where author = 'ai'
    union all
    select 'manager', null, count(*)::int, percentile_cont(0.5) within group (order by seconds)
      from waits where author = 'manager'
    union all
    select 'person', manager_id, count(*)::int, percentile_cont(0.5) within group (order by seconds)
      from waits where author = 'manager' and manager_id is not null group by manager_id
    union all
    select 'handoffs', null, count(distinct v.customer_id)::int, null
      from m join conversations v on v.id = m.c
      where m.author = 'system' and ${inDays(sql`m.at`, days)}`;
}

/** The places of the requests of the period, the most asked first; and how many have none. */
export function destinationsSql(days: Days): SQL {
  return sql`select x.destination as name, count(*)::int as count
    from (${requests(days)}) x
    where x.destination is not null
    group by x.destination
    order by count(*) desc, x.destination collate "C"
    limit ${sql.raw(String(ANALYTICS_TOP))}`;
}

/** The months of the trips of the requests of the period, the most asked first. */
export function monthsSql(days: Days): SQL {
  return sql`select to_char(x.trip_from, 'YYYY-MM') as month, count(*)::int as count
    from (${requests(days)}) x
    where x.trip_from is not null
    group by 1
    order by count(*) desc, 1
    limit ${sql.raw(String(ANALYTICS_TOP))}`;
}

/** The requests without a place, without a date; the leads of the excursion tours and the rest. */
export function demandCountsSql(days: Days): SQL {
  return sql`select
      (select count(*)::int from (${requests(days)}) x where x.destination is null) as "noDestination",
      (select count(*)::int from (${requests(days)}) x where x.trip_from is null) as "noMonth",
      (select count(*)::int from (${leadsOf(days, ['excursion'])}) x) as excursion,
      (select count(*)::int from (${leadsOf(days, ['ai', 'manager'])}) x) as hotel`;
}

/** The countries the bot found nothing for, by conversations: the most such first. */
export function emptySql(days: Days): SQL {
  return sql`select x.country, count(*)::int as searched, count(*) filter (where x.best = 0)::int as empty
    from (${searchesOf(days)}) x
    where x.country is not null
    group by x.country
    having count(*) filter (where x.best = 0) > 0
    order by 3 desc, 2 desc, x.country collate "C"
    limit ${sql.raw(String(ANALYTICS_TOP))}`;
}

/** When the CRM began to write the stages itself: the first event not carried over by 0046. */
export const DEALS_SINCE_SQL = sql`select min(e.at) as since from deal_events e where e.fact is distinct from 'migration'`;
```

#### Файл `apps/api/src/analytics/analytics-reader.ts`

```ts
import {
  ANALYTICS_FUNNEL,
  ANALYTICS_ITEMS_MAX,
  ANALYTICS_WAIT_HOURS,
  type AnalyticsFunnelStage,
  type AnalyticsItem,
  type AnalyticsItemsQuery,
  type AnalyticsItemsResponse,
  type AnalyticsOverview,
  type AnalyticsQuery,
  type AnalyticsReply,
  DEAL_LOST_REASONS,
  type DealLostReason,
} from '@amin/contracts';
import { Inject, Injectable } from '@nestjs/common';
import { type SQL, sql } from 'drizzle-orm';
import type pg from 'pg';
import { avatarUrlOf } from '../conversations/conversations-reader.js';
import { withoutCustomerData } from '../conversations/data-error.js';
import { type Tx, withTransaction } from '../db/client.js';
import { DATABASE_POOL } from '../db/database.module.js';
import { type Ranked, TodayReader } from '../deals/today-reader.js';
import { SEARCH_RETENTION_DAYS } from '../search/search-retention.js';
import {
  botHandoffs,
  botLeads,
  DEALS_SINCE_SQL,
  type Days,
  demandCountsSql,
  destinationsSql,
  emptySql,
  funnelSql,
  leadsOf,
  lost,
  lostSql,
  monthsSql,
  newCustomers,
  openOf,
  paidSumsSql,
  peopleSql,
  rankOf,
  reached,
  requests,
  searchesOf,
  summarySql,
  teamSql,
} from './analytics-sql.js';

const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;

/** The numbers of «Итог периода» of one period (summarySql). */
interface Summary {
  customers: number;
  customersWhatsapp: number;
  customersInstagram: number;
  deals: number;
  leads: number;
  booked: number;
  paid: number;
}

interface TeamRow {
  kind: 'ai' | 'manager' | 'person' | 'handoffs';
  manager_id: string | null;
  count: number;
  median: number | null;
}

interface PersonRow {
  id: string;
  name: string;
  active: boolean;
  open: number;
  paid: number;
  cohort: number;
  cohortPaid: number;
}

interface ItemRow {
  customer_id: string;
  deal_id: string | null;
  at_ms: number;
  amount: number | null;
  currency: string | null;
  name: string | null;
  manual_name: string | null;
  phone: string | null;
  contact_name: string | null;
  whatsapp_name: string | null;
  avatar_key: string | null;
  checked_ms: number | null;
  total: number;
}

const reply = (row: TeamRow | undefined): AnalyticsReply => ({
  count: row?.count ?? 0,
  medianSeconds: row?.median ?? null,
});

/** The kinds of the queue «Нужно действие» where a customer waits for an answer (stage 10, part 103). */
const WAITING_KINDS: ReadonlySet<Ranked['kind']> = new Set(['customer_waiting', 'handed_over']);

/**
 * «Аналитика» (stage 10, part 105): the numbers of a period and the customers behind each. All the
 * queries of a page read one snapshot (`repeatable read`); JIT is off for them — a query of the
 * messages of a month crosses its threshold and pays more for the compilation than it saves. Who
 * waits for an answer now is the queue «Нужно действие» itself (TodayReader, scope `all`).
 */
@Injectable()
export class AnalyticsReader {
  constructor(
    @Inject(DATABASE_POOL) private readonly pool: pg.Pool,
    private readonly today: TodayReader,
  ) {}

  async overview(query: AnalyticsQuery, adminId: string): Promise<AnalyticsOverview> {
    const current: Days = { from: query.from, to: query.to };
    const previous: Days = { from: query.compareFrom, to: query.compareTo };
    const [read, waiting] = await Promise.all([
      this.#read('read the analytics', async (rows) => {
        const [now] = await rows<Summary>(summarySql(current));
        const [before] = await rows<Summary>(summarySql(previous));
        const sumsNow = await rows<{ currency: string | null; amount: number; count: number }>(
          paidSumsSql(current),
        );
        const sumsBefore = await rows<{ currency: string | null; amount: number }>(
          paidSumsSql(previous),
        );
        const [funnel] = await rows<{ counts: number[] }>(funnelSql(current, ANALYTICS_FUNNEL));
        const lostRows = await rows<{ reason: DealLostReason; count: number }>(lostSql(current));
        const team = await rows<TeamRow>(teamSql(current));
        const [bots] = await rows<{ count: number }>(
          sql`select count(*)::int as count from (${botLeads(current)}) x`,
        );
        const people = await rows<PersonRow>(peopleSql(current));
        const destinations = await rows<{ name: string; count: number }>(destinationsSql(current));
        const months = await rows<{ month: string; count: number }>(monthsSql(current));
        const [counts] = await rows<{
          noDestination: number;
          noMonth: number;
          excursion: number;
          hotel: number;
        }>(demandCountsSql(current));
        const empty = await rows<{ country: string; searched: number; empty: number }>(
          emptySql(current),
        );
        const [since] = await rows<{ since_ms: number | null }>(
          sql`select floor(extract(epoch from x.since) * 1000)::float8 as since_ms from (${DEALS_SINCE_SQL}) x`,
        );
        return {
          now: now!,
          before: before!,
          sumsNow,
          sumsBefore,
          funnel: funnel!.counts,
          lostRows,
          team,
          botLeads: bots!.count,
          people,
          destinations,
          months,
          counts: counts!,
          empty,
          sinceMs: since?.since_ms ?? null,
        };
      }),
      this.#waiting(adminId),
    ]);
    const pair = (key: keyof Summary) => ({ current: read.now[key], previous: read.before[key] });
    const money = (rows: readonly { currency: string | null; amount: number }[]) =>
      rows.flatMap((row) =>
        row.currency === null ? [] : [{ currency: row.currency, amount: row.amount }],
      );
    const of = (kind: TeamRow['kind']) => read.team.find((row) => row.kind === kind);
    const replies = new Map(
      read.team.flatMap((row) =>
        row.kind === 'person' && row.manager_id !== null ? [[row.manager_id, row] as const] : [],
      ),
    );
    const lostOf = new Map(read.lostRows.map((row) => [row.reason, row.count]));
    return {
      range: { ...query },
      dealsSince: read.sinceMs === null ? null : new Date(read.sinceMs).toISOString(),
      searchesSince: new Date(Date.now() - SEARCH_RETENTION_DAYS * DAY_MS).toISOString(),
      summary: {
        customers: pair('customers'),
        customersWhatsapp: pair('customersWhatsapp'),
        customersInstagram: pair('customersInstagram'),
        deals: pair('deals'),
        leads: pair('leads'),
        booked: pair('booked'),
        paid: pair('paid'),
        paidSums: { current: money(read.sumsNow), previous: money(read.sumsBefore) },
        paidWithoutSum: read.sumsNow.find((row) => row.currency === null)?.count ?? 0,
      },
      funnel: {
        steps: ANALYTICS_FUNNEL.map((stage, index) => ({
          stage,
          count: read.funnel[index] ?? 0,
        })),
        lost: DEAL_LOST_REASONS.flatMap((reason) => {
          const count = lostOf.get(reason) ?? 0;
          return count === 0 ? [] : [{ reason, count }];
        }),
      },
      team: {
        bot: reply(of('ai')),
        managers: reply(of('manager')),
        botLeads: read.botLeads,
        botHandoffs: of('handoffs')?.count ?? 0,
        people: read.people.flatMap((person) => {
          const row = {
            ...person,
            reply: reply(replies.get(person.id)),
            waiting: waiting.get(person.id) ?? 0,
          };
          const busy = row.open + row.paid + row.cohort + row.reply.count + row.waiting > 0;
          return person.active || busy ? [row] : [];
        }),
        unheldWaiting: waiting.get(null) ?? 0,
      },
      demand: {
        destinations: read.destinations,
        noDestination: read.counts.noDestination,
        months: read.months,
        noMonth: read.counts.noMonth,
        excursion: read.counts.excursion,
        hotel: read.counts.hotel,
        empty: read.empty,
      },
    };
  }

  /** The customers behind a number, newest first (who waits — the longest wait first). */
  async items(query: AnalyticsItemsQuery, adminId: string): Promise<AnalyticsItemsResponse> {
    const days: Days = { from: query.from, to: query.to };
    if (query.metric === 'waiting') return this.#waitingItems(query.value ?? 'none', adminId);
    const rows = rowsOf(query, days);
    const found = await this.#read('read the list of the analytics', (read) =>
      read<ItemRow>(sql`select x.customer_id, x.deal_id,
          floor(extract(epoch from x.at) * 1000)::float8 as at_ms,
          x.amount::float8 as amount, x.currency,
          c.name, c.manual_name, c.phone, c.contact_name, c.whatsapp_name, c.avatar_key,
          floor(extract(epoch from c.profile_checked_at) * 1000)::float8 as checked_ms,
          count(*) over ()::int as total
        from (${rows}) x
        join customers c on c.id = x.customer_id
        order by x.at desc, x.customer_id
        limit ${ANALYTICS_ITEMS_MAX}`),
    );
    return {
      items: found.map((row) => itemOf(row)),
      total: found[0]?.total ?? 0,
    };
  }

  /** Rows of one snapshot, without JIT; any error comes out without the data. */
  #read<T>(
    operation: string,
    work: (rows: <R>(query: SQL) => Promise<R[]>) => Promise<T>,
  ): Promise<T> {
    return withoutCustomerData(operation, () =>
      withTransaction(this.pool, async (tx: Tx) => {
        await tx.execute(sql`set transaction isolation level repeatable read, read only`);
        await tx.execute(sql`set local jit = off`);
        return work(async <R>(query: SQL) => (await tx.execute(query)).rows as R[]);
      }),
    );
  }

  /** The cases of a customer waiting longer than ANALYTICS_WAIT_HOURS now, of everybody. */
  async #waitingCases(adminId: string): Promise<Ranked[]> {
    const before = Date.now() - ANALYTICS_WAIT_HOURS * HOUR_MS;
    const cases = await this.today.queue('all', adminId);
    return cases.filter((row) => WAITING_KINDS.has(row.kind) && row.since.getTime() <= before);
  }

  /** How many customers wait by holder; `null` — nobody's. */
  async #waiting(adminId: string): Promise<Map<string | null, number>> {
    const counts = new Map<string | null, number>();
    for (const row of await this.#waitingCases(adminId)) {
      counts.set(row.assignedManagerId, (counts.get(row.assignedManagerId) ?? 0) + 1);
    }
    return counts;
  }

  async #waitingItems(holder: string, adminId: string): Promise<AnalyticsItemsResponse> {
    const cases = (await this.#waitingCases(adminId))
      .filter((row) => row.assignedManagerId === (holder === 'none' ? null : holder))
      .sort((a, b) => a.since.getTime() - b.since.getTime());
    const shown = cases.slice(0, ANALYTICS_ITEMS_MAX);
    if (shown.length === 0) return { items: [], total: 0 };
    const ids = [...new Set(shown.map((row) => row.customerId))];
    const named = await this.#read('read the names of the analytics', (read) =>
      read<ItemRow>(sql`select c.id as customer_id, c.name, c.manual_name, c.phone, c.contact_name,
          c.whatsapp_name, c.avatar_key,
          floor(extract(epoch from c.profile_checked_at) * 1000)::float8 as checked_ms
        from customers c
        where c.id in (${sql.join(
          ids.map((id) => sql`${id}::uuid`),
          sql`, `,
        )})`),
    );
    const byId = new Map(named.map((row) => [row.customer_id, row]));
    const items = shown.flatMap((row) => {
      const customer = byId.get(row.customerId);
      // Gone between the two reads (merged away): not a case any more.
      if (customer === undefined) return [];
      return [
        itemOf({
          ...customer,
          deal_id: row.dealId,
          at_ms: row.since.getTime(),
          amount: null,
          currency: null,
        }),
      ];
    });
    return { items, total: cases.length };
  }
}

/** The rows of a metric (the list behind its number). */
function rowsOf(query: AnalyticsItemsQuery, days: Days): SQL {
  const value = query.value ?? '';
  switch (query.metric) {
    case 'customers':
      return newCustomers(days);
    case 'customers_whatsapp':
      return newCustomers(days, 'whatsapp');
    case 'customers_instagram':
      return newCustomers(days, 'instagram');
    case 'deals':
      return requests(days);
    case 'leads':
      return leadsOf(days);
    case 'booked':
      return reached(days, 'booked');
    case 'paid':
      return reached(days, 'paid');
    case 'stage':
      return sql`select * from (${requests(days)}) r where r.reached >= ${sql.raw(String(rankOf(value as AnalyticsFunnelStage)))}`;
    case 'lost':
      return sql`select * from (${lost(days)}) r where r.reason = ${value}`;
    case 'bot_leads':
      return botLeads(days);
    case 'bot_handoffs':
      return botHandoffs(days);
    case 'manager_open':
      return openOf(value);
    case 'manager_paid':
      return sql`select * from (${reached(days, 'paid')}) r where r.holder = ${value}::uuid`;
    case 'destination':
      return sql`select * from (${requests(days)}) r where r.destination = ${value}`;
    case 'month':
      return sql`select * from (${requests(days)}) r where to_char(r.trip_from, 'YYYY-MM') = ${value}`;
    case 'excursion':
      return leadsOf(days, ['excursion']);
    case 'hotel':
      return leadsOf(days, ['ai', 'manager']);
    case 'empty':
      return sql`select * from (${searchesOf(days)}) r where r.country = ${value} and r.best = 0`;
    case 'waiting':
      throw new Error('the waiting customers come from the queue');
  }
}

function itemOf(
  row: Omit<ItemRow, 'total' | 'deal_id' | 'at_ms' | 'amount' | 'currency'> & {
    deal_id: string | null;
    at_ms: number;
    amount: number | null;
    currency: string | null;
  },
): AnalyticsItem {
  return {
    customer: {
      id: row.customer_id,
      name: row.name,
      manualName: row.manual_name,
      phone: row.phone,
      contactName: row.contact_name,
      whatsappName: row.whatsapp_name,
      avatarUrl: avatarUrlOf(
        row.customer_id,
        row.avatar_key,
        row.checked_ms === null ? null : new Date(row.checked_ms),
      ),
      erasedAt: null,
    },
    dealId: row.deal_id,
    at: new Date(row.at_ms).toISOString(),
    amount: row.amount,
    currency: row.currency,
  };
}
```

#### Файл `apps/api/src/analytics/analytics.controller.ts`

```ts
import {
  type AnalyticsItemsQuery,
  AnalyticsItemsQuerySchema,
  type AnalyticsItemsResponse,
  type AnalyticsOverview,
  type AnalyticsQuery,
  AnalyticsQuerySchema,
} from '@amin/contracts';
import { Controller, Get, Query } from '@nestjs/common';
import type { AuthContext } from '../auth/auth-context.js';
import { CurrentAuth, Roles } from '../auth/auth.decorators.js';
import { ZodValidationPipe } from '../http/zod-validation.pipe.js';
import { AnalyticsReader } from './analytics-reader.js';

/**
 * «Аналитика» (stage 10, part 105): the administrators only, like the costs of the AI — the numbers
 * of the customers and of the managers' work. A manager is refused (403), and the panel hides the
 * section from them.
 */
@Controller('analytics')
@Roles('admin')
export class AnalyticsController {
  constructor(private readonly reader: AnalyticsReader) {}

  @Get()
  overview(
    @Query(new ZodValidationPipe(AnalyticsQuerySchema)) query: AnalyticsQuery,
    @CurrentAuth() auth: AuthContext,
  ): Promise<AnalyticsOverview> {
    return this.reader.overview(query, auth.manager.id);
  }

  @Get('items')
  items(
    @Query(new ZodValidationPipe(AnalyticsItemsQuerySchema)) query: AnalyticsItemsQuery,
    @CurrentAuth() auth: AuthContext,
  ): Promise<AnalyticsItemsResponse> {
    return this.reader.items(query, auth.manager.id);
  }
}
```

#### Правка `apps/api/src/deals/deals-admin.module.ts`

Было:

```ts
import { Module } from '@nestjs/common';
import { ConversationsModule } from '../conversations/conversations.module.js';
```

Стало:

```ts
import { Module } from '@nestjs/common';
import { AnalyticsController } from '../analytics/analytics.controller.js';
import { AnalyticsReader } from '../analytics/analytics-reader.js';
import { ConversationsModule } from '../conversations/conversations.module.js';
```

#### Правка `apps/api/src/deals/deals-admin.module.ts`

Было:

```ts
/**
 * The «Сделки» section (stage 8), in the web role only: the reading and the writing of the deals,
 * the notes and the saved filters. The job `deal.sweep` lives in the worker. The database comes
 * from its global module.
 */
@Module({
  imports: [ConversationsModule],
  controllers: [
    DealsController,
    DealNotesController,
    DealFiltersController,
    TodayController,
    CrmController,
  ],
  providers: [
    DealsReader,
```

Стало:

```ts
/**
 * The «Сделки» section (stage 8), in the web role only: the reading and the writing of the deals,
 * the notes and the saved filters. The job `deal.sweep` lives in the worker. The database comes
 * from its global module. «Аналитика» (stage 10, part 105) is here too: it reads the queue.
 */
@Module({
  imports: [ConversationsModule],
  controllers: [
    DealsController,
    DealNotesController,
    DealFiltersController,
    TodayController,
    CrmController,
    AnalyticsController,
  ],
  providers: [
    AnalyticsReader,
    DealsReader,
```

#### Правка `apps/api/src/conversations/system-notes.ts`

Было:

```ts
const TOPICS: Record<HandoffTopic, string> = {
```

Стало:

```ts
/**
 * How the note of `handoff_to_human` begins (stage 10, part 105: «Аналитика» counts the customers the
 * bot handed over by it).
 */
export const AI_HANDED_PREFIX = 'AI передал диалог менеджеру: ';

const TOPICS: Record<HandoffTopic, string> = {
```

#### Правка `apps/api/src/conversations/system-notes.ts`

Было:

```ts
      return `AI передал диалог менеджеру: ${TOPICS[change.topic]}.${summary === '' ? '' : `\nКратко: ${summary}`}${phone}`;
```

Стало:

```ts
      return `${AI_HANDED_PREFIX}${TOPICS[change.topic]}.${summary === '' ? '' : `\nКратко: ${summary}`}${phone}`;
```

#### Правка `apps/api/src/conversations/system-notes.ts`

Было:

```ts
export const AI_OFF_NOTES: readonly string[] = [
  noteText({ reason: 'ai_off', managerId: null }, null),
  noteText({ reason: 'number_ai_off' }, null),
  noteText({ reason: 'instagram_ai_off' }, null),
];
```

Стало:

```ts
export const AI_OFF_NOTES: readonly string[] = [
  noteText({ reason: 'ai_off', managerId: null }, null),
  noteText({ reason: 'number_ai_off' }, null),
  noteText({ reason: 'instagram_ai_off' }, null),
];

/**
 * The note of a conversation the bot handed over as its turn failed twice (stage 10, part 105:
 * «Бот передал менеджеру» with the notes beginning with AI_HANDED_PREFIX; a hand-over after a lead
 * is the bot's lead, not among them).
 */
export const AI_FAILED_NOTE = noteText({ reason: 'ai_failed' }, null);
```

- [ ] **Step 4: Тесты проходят**

Run: `bash int.sh test/analytics-api.int-spec.ts test/ai-handoff.int-spec.ts test/today.int-spec.ts`; `pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json`; eslint и prettier по файлам задачи.

Expected: PASS.

- [ ] **Step 5: Коммит**

```bash
git add apps/api/src/analytics apps/api/src/deals/deals-admin.module.ts apps/api/src/conversations/system-notes.ts apps/api/test/analytics-api.int-spec.ts
git commit -m "feat: GET /analytics - the totals of a period against the one before, the funnel, the answers of the bot and the managers, the demand; the customers behind each number, administrators only (stage 10, part 105)"
```

### Task 3: Скорость раздела на объёме: 20 000 клиентов, 1 000 000 сообщений

**Files:**
- Create: `apps/api/test/analytics-speed.int-spec.ts`
- Modify: `apps/api/src/analytics/analytics-sql.ts`, `apps/api/src/analytics/analytics-reader.ts`

Тест с замером, как `today-speed.int-spec.ts`: без `ANALYTICS_MEASURE` — 20 000 клиентов и по 10 сообщений на диалог (200 000), предел 10 с на сценарий (CI); с `ANALYTICS_MEASURE=<файл>` — по 50 сообщений (1 000 000), цель 2 000 мс для недели, месяца, квартала и списков, планы запросов в файл. Год (свои даты, 366 дней) читает все сообщения набора — замеряется, держится только общего предела.

- [ ] **Step 1: Тест**

#### Файл `apps/api/test/analytics-speed.int-spec.ts`

```ts
import { appendFileSync, writeFileSync } from 'node:fs';
import { analyticsRange } from '@amin/contracts';
import { type SQL, sql } from 'drizzle-orm';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { AnalyticsReader } from '../src/analytics/analytics-reader.js';
import { type Days, summarySql, teamSql } from '../src/analytics/analytics-sql.js';
import { ContactPolicy } from '../src/conversations/contact-policy.js';
import { createDb, type Db } from '../src/db/client.js';
import { runMigrations } from '../src/db/migrate.js';
import { managers } from '../src/db/schema.js';
import { TodayReader } from '../src/deals/today-reader.js';
import { AiIdleSource } from '../src/deals/today-sources/ai-idle.source.js';
import { CustomerWaitingSource } from '../src/deals/today-sources/customer-waiting.source.js';
import { DealStuckSource } from '../src/deals/today-sources/deal-stuck.source.js';
import { FailedReplySource } from '../src/deals/today-sources/failed-reply.source.js';
import { HandedOverSource } from '../src/deals/today-sources/handed-over.source.js';
import { PaymentDueSource } from '../src/deals/today-sources/payment-due.source.js';
import type { SettingsService } from '../src/settings/settings.service.js';
import { createDatabase, dropDatabase } from './support/db-admin.js';
import { settingsStub } from './support/worker-test-module.js';

/** Where the plans and the times of a measurement go; unset — no measurement, a smaller set. */
const MEASURE_FILE = process.env['ANALYTICS_MEASURE'];
/** The messages of a conversation: 1 000 000 in all when measured. */
const MESSAGES = MEASURE_FILE === undefined ? 10 : 50;
/**
 * The target of the page (part 105: «за 1–2 с»), checked when measured: the week, the month, the
 * quarter. A year of chosen days reads every message of the set — measured, held to the suite's
 * bound only.
 */
const TARGET_MS = 2_000;
/** A sanity bound for the suite on a busy machine. */
const SUITE_BOUND_MS = 10_000;
const RUNS = 3;

const median = (values: readonly number[]) =>
  [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)] ?? 0;
const bishkekDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bishkek' });

/**
 * «Аналитика» on a year of work: 20 000 customers of WhatsApp and Instagram added over 365 days,
 * a deal each with its history, leads, searches of the last 30 days, the messages of every
 * conversation. `ANALYTICS_MEASURE=<file>` — 1 000 000 messages, the times and the plans there.
 */
describe('the speed of «Аналитика»', () => {
  let databaseName: string;
  let pool: pg.Pool;
  let db: Db;
  let reader: AnalyticsReader;
  let admin: string;

  beforeAll(async () => {
    const database = await createDatabase(inject('adminUrl'), 'amin_migrate');
    databaseName = database.name;
    await runMigrations(database.url);
    pool = new pg.Pool({ connectionString: database.url, max: 6 });
    db = createDb(pool);
    const settings = settingsStub({}) as unknown as SettingsService;
    const today = new TodayReader(db, [
      new CustomerWaitingSource(db),
      new AiIdleSource(db, settings, new ContactPolicy(settings)),
      new FailedReplySource(db),
      new HandedOverSource(db),
      new DealStuckSource(db, settings),
      new PaymentDueSource(db, settings),
    ]);
    reader = new AnalyticsReader(pool, today);
    const rows = await db
      .insert(managers)
      .values(
        Array.from({ length: 6 }, (_, index) => ({
          username: `speed${index}`,
          name: `Менеджер ${index}`,
          passwordHash: 'x',
          role: index === 0 ? ('admin' as const) : ('manager' as const),
        })),
      )
      .returning({ id: managers.id });
    admin = rows[0]!.id;
    const holders = rows.map((row) => row.id);
    const client = await pool.connect();
    try {
      await client.query(
        `CREATE TEMP TABLE seed AS
           SELECT i, uuidv7() AS customer_id, uuidv7() AS conversation_id, uuidv7() AS deal_id,
             ($1::uuid[])[1 + i % 6] AS holder,
             now() - (i % 365) * interval '1 day' - (i % 24) * interval '1 hour' AS born
           FROM generate_series(1, 20000) i`,
        [holders],
      );
      await client.query(`
        INSERT INTO customers (id, name, phone, manager_id, created_at, erased_at)
          SELECT customer_id, 'Клиент ' || i, '99655' || lpad(i::text, 7, '0'), holder, born,
            CASE WHEN i % 500 = 0 THEN now() END
          FROM seed`);
      await client.query(`
        INSERT INTO conversations
          (id, customer_id, channel, mode, status, mode_changed_at, created_at, last_message_at,
           last_customer_message_at)
        SELECT conversation_id, customer_id,
          CASE WHEN i % 10 < 7 THEN 'whatsapp' ELSE 'instagram' END,
          CASE WHEN i % 5 = 0 THEN 'human' ELSE 'ai' END,
          CASE WHEN i % 10 = 0 THEN 'closed' ELSE 'open' END,
          CASE WHEN i % 5 = 0 THEN born + interval '2 hours' END,
          born, born + interval '25 hours', born + interval '24 hours'
        FROM seed`);
      // The customer, then the bot or a manager; now and then a note of a hand-over.
      await client.query(
        `INSERT INTO messages
           (conversation_id, channel, direction, author, manager_id, type, text, occurred_at, status)
         SELECT conversation_id, CASE WHEN i % 10 < 7 THEN 'whatsapp' ELSE 'instagram' END,
           CASE WHEN k % 2 = 1 THEN 'in' ELSE 'out' END,
           CASE WHEN k % 2 = 1 THEN 'customer' WHEN k % 25 = 0 THEN 'system'
                WHEN i % 5 = 0 AND k > 6 THEN 'manager' ELSE 'ai' END,
           CASE WHEN k % 2 = 0 AND k % 25 <> 0 AND i % 5 = 0 AND k > 6 THEN holder END,
           'text',
           CASE WHEN k % 50 = 0 THEN 'AI передал диалог менеджеру: клиент просит менеджера.' ELSE 'x' END,
           born + k * interval '30 minutes',
           CASE WHEN k % 2 = 1 OR k % 25 = 0 THEN 'received' ELSE 'sent' END
         FROM seed, generate_series(1, $1::int) k`,
        [MESSAGES],
      );
      await client.query(`
        INSERT INTO deals
          (id, customer_id, conversation_id, stage, stage_changed_at, touched_at, facts_since,
           created_at, destination, trip_from, amount, currency, lost_reason, lost_from_stage,
           closed_at)
        SELECT deal_id, customer_id, conversation_id,
          CASE WHEN i % 9 = 8 THEN 'lost'
            ELSE (ARRAY['new_contact','discovery','offers_shown','tour_chosen','lead','booked','paid','returned'])[(i % 8) + 1] END,
          born + interval '1 day', born + interval '1 day', born, born,
          (ARRAY['Турция','Анталия','ОАЭ','Египет','Таиланд','Вьетнам','Кемер', NULL])[(i % 8) + 1],
          (born + interval '40 days')::date,
          CASE WHEN i % 8 >= 5 THEN 1000 + i % 900 END,
          CASE WHEN i % 8 >= 5 THEN (CASE WHEN i % 3 = 0 THEN 'EUR' ELSE 'USD' END) END,
          CASE WHEN i % 9 = 8 THEN (ARRAY['expensive','wrong_dates','competitor','silent','other','merged'])[(i % 6) + 1] END,
          CASE WHEN i % 9 = 8 THEN 'discovery' END,
          CASE WHEN i % 9 = 8 OR (i % 8) + 1 = 8 THEN born + interval '3 days' END
        FROM seed`);
      await client.query(`
        INSERT INTO deal_events (deal_id, at, kind, actor, to_stage, fact)
          SELECT deal_id, born, 'created', 'auto', 'new_contact', 'customer_message' FROM seed`);
      await client.query(`
        INSERT INTO deal_events (deal_id, at, kind, actor, to_stage)
          SELECT deal_id, born + s * interval '3 hours', 'stage', 'auto',
            (ARRAY['new_contact','discovery','offers_shown','tour_chosen','lead','booked','paid','in_trip','returned'])[s + 1]
          FROM seed, generate_series(1, 7) s WHERE s <= i % 8`);
      await client.query(`
        INSERT INTO leads
          (conversation_id, customer_id, source, status, price_at_search, recheck_status,
           currency, customer_name, hotel_name, check_in, deal_id, created_at)
        SELECT conversation_id, customer_id,
          CASE WHEN i % 20 = 0 THEN 'excursion' ELSE 'manager' END,
          'new', 1000, 'unconfirmed', 'USD', 'x', 'Тур ' || i, (born + interval '30 days')::date,
          deal_id, born + interval '6 hours'
        FROM seed WHERE i % 5 = 0`);
      await client.query(`
        INSERT INTO searches
          (conversation_id, query, query_hash, partial, result_count, supplier_results,
           duration_ms, created_at)
        SELECT conversation_id,
          jsonb_build_object('departure', 'Бишкек',
            'country', (ARRAY['Турция','ОАЭ','Египет','Таиланд','Вьетнам'])[(k % 5) + 1],
            'resorts', '[]'::jsonb,
            'checkIn', jsonb_build_object('from', '2027-01-01', 'to', '2027-01-07'),
            'nights', jsonb_build_object('from', 7, 'to', 7), 'adults', 2,
            'childrenAges', '[]'::jsonb, 'meals', '[]'::jsonb, 'stars', '[]'::jsonb),
          md5(conversation_id::text || k), false, CASE WHEN k % 7 = 0 THEN 0 ELSE 50 END,
          '[]'::jsonb, 100, now() - (k % 30) * interval '1 day' - (i % 24) * interval '1 hour'
        FROM seed, generate_series(1, 2) k`);
      await client.query('ANALYZE');
    } finally {
      client.release();
    }
  }, 300_000);

  afterAll(async () => {
    await pool.end();
    await dropDatabase(inject('adminUrl'), databaseName);
  });

  const today = bishkekDay.format(Date.now());
  const month = analyticsRange('month', today);
  const quarter = analyticsRange('quarter', today);
  const year = analyticsRange('custom', today, {
    from: bishkekDay.format(Date.now() - 365 * 86_400_000),
    to: today,
  });
  const days = (range: { from: string; to: string }): Days => ({ from: range.from, to: range.to });
  const SCENARIOS: readonly {
    name: string;
    target: number | null;
    run: () => Promise<unknown>;
    plan?: SQL;
  }[] = [
    {
      name: 'the page, the month',
      target: TARGET_MS,
      run: () => reader.overview(month, admin),
      plan: teamSql(days(month)),
    },
    {
      name: 'the page, the quarter',
      target: TARGET_MS,
      run: () => reader.overview(quarter, admin),
      plan: teamSql(days(quarter)),
    },
    {
      name: 'the page, the year',
      target: null,
      run: () => reader.overview(year, admin),
      plan: summarySql(days(year)),
    },
    {
      name: 'the list of the payments, the quarter',
      target: TARGET_MS,
      run: () => reader.items({ ...days(quarter), metric: 'paid' }, admin),
    },
    {
      name: 'the list of the hand-overs, the month',
      target: TARGET_MS,
      run: () => reader.items({ ...days(month), metric: 'bot_handoffs' }, admin),
    },
  ];

  it('reads the page within the target', async () => {
    if (MEASURE_FILE !== undefined) writeFileSync(MEASURE_FILE, '');
    const results: { name: string; target: number | null; ms: number }[] = [];
    for (const scenario of SCENARIOS) {
      await scenario.run();
      const times: number[] = [];
      for (let run = 0; run < RUNS; run += 1) {
        const started = performance.now();
        await scenario.run();
        times.push(performance.now() - started);
      }
      results.push({ name: scenario.name, target: scenario.target, ms: median(times) });
      if (MEASURE_FILE !== undefined) {
        let plan = '';
        if (scenario.plan !== undefined) {
          const { rows } = await db.execute<{ 'QUERY PLAN': string }>(
            sql`EXPLAIN (ANALYZE, BUFFERS) ${scenario.plan}`,
          );
          plan = rows.map((row) => row['QUERY PLAN']).join('\n');
        }
        appendFileSync(
          MEASURE_FILE,
          `\n--- ${scenario.name}: ${median(times).toFixed(1)} ms (${times
            .map((time) => time.toFixed(1))
            .join(', ')})\n${plan}\n`,
        );
      }
    }
    for (const { name, target, ms } of results) {
      expect(ms, name).toBeLessThanOrEqual(
        MEASURE_FILE !== undefined && target !== null ? target : SUITE_BOUND_MS,
      );
    }
  }, 300_000);
});
```

- [ ] **Step 2: Первый замер**

Run: `ANALYTICS_MEASURE=<файл> bash int.sh test/analytics-speed.int-spec.ts` (временный PostgreSQL 16) с кодом задачи 2.

Expected/получено: месяц 836 мс, квартал 1 402 мс, год 3 365 мс; разбор по запросам на том же объёме (год): ответы и передачи ~2,7 с, воронка 492 мс (самая дальняя стадия читалась подзапросом на каждую сделку), остальные — десятки мс.

- [ ] **Step 3: Код по замеру**

Самая дальняя стадия — одним хешем событий (`HISTORY`), а не подзапросом на сделку (воронка за год — 75 мс вместо 492); сортировки страницы — в памяти (`work_mem` 64 МБ на транзакцию раздела).

#### Правка `apps/api/src/analytics/analytics-sql.ts`

Было:

```ts
/** The furthest stage the deal `d` ever reached: now, before it was lost, in its history. */
const REACHED = sql`greatest(${rank(sql`d.stage`)}, ${rank(sql`d.lost_from_stage`)}, (select max(${rank(sql`e.to_stage`)}) from deal_events e where e.deal_id = d.id))`;
```

Стало:

```ts
/**
 * The furthest stage the deal `d` ever reached: now, before it was lost, in its history (`h`, the
 * furthest of its events: one hash of the events, not a read of them for each deal — a year of
 * deals takes a tenth of the time).
 */
const REACHED = sql`greatest(${rank(sql`d.stage`)}, ${rank(sql`d.lost_from_stage`)}, h.top)`;
const HISTORY = sql`left join (select e.deal_id, max(${rank(sql`e.to_stage`)}) as top from deal_events e group by e.deal_id) h on h.deal_id = d.id`;
```

#### Правка `apps/api/src/analytics/analytics-sql.ts`

Было:

```ts
      ${REACHED} as reached, c.manager_id as holder, d.destination, d.trip_from
    from deals d
    join customers c on c.id = d.customer_id
    where
```

Стало:

```ts
      ${REACHED} as reached, c.manager_id as holder, d.destination, d.trip_from
    from deals d
    join customers c on c.id = d.customer_id
    ${HISTORY}
    where
```

#### Правка `apps/api/src/analytics/analytics-reader.ts`

Было:

```ts
 * messages of a month crosses its threshold and pays more for the compilation than it saves. Who
 * waits for an answer now is the queue «Нужно действие» itself (TodayReader, scope `all`).
```

Стало:

```ts
 * messages of a month crosses its threshold and pays more for the compilation than it saves — and
 * their sorts get 64 MB (`work_mem`) instead of spilling to disk. Who waits for an answer now is the
 * queue «Нужно действие» itself (TodayReader, scope `all`).
```

#### Правка `apps/api/src/analytics/analytics-reader.ts`

Было:

```ts
        await tx.execute(sql`set local jit = off`);
```

Стало:

```ts
        await tx.execute(sql`set local jit = off`);
        // The answers of a quarter sort a few hundred thousand messages: in memory, not on disk.
        await tx.execute(sql`set local work_mem = '64MB'`);
```

- [ ] **Step 4: Замер после**

Run: тот же замер, затем `bash int.sh test/analytics-api.int-spec.ts test/analytics-speed.int-spec.ts` без замера.

Expected: PASS; времена — в «Замеры» ниже.

- [ ] **Step 5: Коммит**

```bash
git add apps/api/test/analytics-speed.int-spec.ts apps/api/src/analytics/analytics-sql.ts apps/api/src/analytics/analytics-reader.ts
git commit -m "perf: «Аналитика» on a year of work - the furthest stage by one hash of the events, the sorts in memory; the speed measured on 20 000 customers and 1 000 000 messages (stage 10, part 105)"
```

### Task 4: Админка: раздел «Аналитика» — период, четыре блока, подсказки, список за цифрой, только админ

**Files:**
- Create: `apps/admin/src/i18n/ru-analytics.ts`, `apps/admin/src/analytics/analytics-i18n.ts`, `apps/admin/src/analytics/analytics-text.ts`, `apps/admin/src/analytics/use-analytics.ts`, `apps/admin/src/analytics/analytics-blocks.tsx`, `apps/admin/src/analytics/metric-list.tsx`, `apps/admin/src/api/analytics.ts`, `apps/admin/src/pages/analytics-page.tsx`
- Modify: `apps/admin/src/i18n/i18n.ts`, `apps/admin/src/i18n/ru-ui.ts`, `apps/admin/src/layout/nav.ts`, `apps/admin/src/app.tsx`
- Create/Modify (тесты): `apps/admin/src/analytics/analytics-text.spec.ts`, `apps/admin/src/pages/analytics-page.spec.tsx`, `apps/admin/src/layout/app-layout.spec.tsx`

- [ ] **Step 1: Тесты**

#### Файл `apps/admin/src/analytics/analytics-text.spec.ts`

```ts
import { describe, expect, it } from 'vitest';
import {
  biggestDrop,
  bishkekToday,
  changeOf,
  durationOf,
  monthName,
  percentOf,
} from './analytics-text.js';

describe('the words of «Аналитика»', () => {
  it('takes today by the clock of Bishkek', () => {
    // 19:00 UTC on 30 November is 1 December in Bishkek.
    expect(bishkekToday(new Date('2026-11-30T19:00:00Z'))).toBe('2026-12-01');
    expect(bishkekToday(new Date('2026-11-30T17:59:59Z'))).toBe('2026-11-30');
  });

  it('compares a number with the period before', () => {
    expect(changeOf({ current: 28, previous: 25 })).toEqual({ kind: 'up', percent: 12 });
    expect(changeOf({ current: 19, previous: 20 })).toEqual({ kind: 'down', percent: 5 });
    expect(changeOf({ current: 4, previous: 4 })).toEqual({ kind: 'same' });
    expect(changeOf({ current: 0, previous: 0 })).toEqual({ kind: 'same' });
    expect(changeOf({ current: 3, previous: 0 })).toEqual({ kind: 'fromZero' });
    expect(changeOf({ current: 0, previous: 7 })).toEqual({ kind: 'down', percent: 100 });
  });

  it('finds the biggest drop of the funnel', () => {
    expect(biggestDrop([10, 8, 2, 2, 1, 1, 1])).toBe(2);
    expect(biggestDrop([10, 10, 10])).toBeNull();
    expect(biggestDrop([0, 0, 0])).toBeNull();
    // Nothing after a step of none: the drop is where they were lost.
    expect(biggestDrop([4, 0, 0])).toBe(1);
    expect(percentOf(1, 3)).toBe(33);
    expect(percentOf(0, 0)).toBe(0);
  });

  it('tells a duration in seconds, minutes, hours and days', () => {
    expect(durationOf(null)).toEqual({ key: 'none' });
    expect(durationOf(45.4)).toEqual({ key: 'seconds', count: 45 });
    expect(durationOf(60)).toEqual({ key: 'minutes', count: 1 });
    expect(durationOf(1_200)).toEqual({ key: 'minutes', count: 20 });
    expect(durationOf(3_600)).toEqual({ key: 'hours', hours: 1 });
    expect(durationOf(11_100)).toEqual({ key: 'hoursMinutes', hours: 3, minutes: 5 });
    expect(durationOf(2 * 86_400)).toEqual({ key: 'days', days: 2 });
    expect(durationOf(2 * 86_400 + 4 * 3_600)).toEqual({ key: 'daysHours', days: 2, hours: 4 });
  });

  it('names a month of a trip', () => {
    expect(monthName('2027-01')).toBe('январь 2027 г.');
  });
});
```

#### Файл `apps/admin/src/pages/analytics-page.spec.tsx`

```tsx
import { type AnalyticsOverview, analyticsRange } from '@amin/contracts';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { bishkekToday } from '../analytics/analytics-text.js';
import { formatDay } from '../format.js';
import { mockFetch } from '../test/fetch-mock.js';
import { MANAGER, renderApp } from '../test/render-app.js';

const STAFF = { ...MANAGER, id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d11', role: 'manager' } as const;
const BORIS = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d12';
const CUSTOMER = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d20';

function overview(range: ReturnType<typeof analyticsRange>): AnalyticsOverview {
  return {
    range,
    // The last day of the period in Bishkek (UTC+6: the evening of the day before in UTC): the
    // period before began before it.
    dealsSince: new Date(
      new Date(`${range.to}T00:00:00.000Z`).getTime() - 4 * 3_600_000,
    ).toISOString(),
    searchesSince: '2026-11-15T00:00:00.000Z',
    summary: {
      customers: { current: 28, previous: 25 },
      customersWhatsapp: { current: 20, previous: 18 },
      customersInstagram: { current: 8, previous: 7 },
      deals: { current: 19, previous: 20 },
      leads: { current: 6, previous: 6 },
      booked: { current: 3, previous: 0 },
      paid: { current: 2, previous: 1 },
      paidSums: {
        current: [
          { currency: 'EUR', amount: 900 },
          { currency: 'USD', amount: 3_200 },
        ],
        previous: [{ currency: 'USD', amount: 1_500 }],
      },
      paidWithoutSum: 1,
    },
    funnel: {
      steps: [
        { stage: 'new_contact', count: 19 },
        { stage: 'discovery', count: 17 },
        { stage: 'offers_shown', count: 12 },
        { stage: 'tour_chosen', count: 4 },
        { stage: 'lead', count: 4 },
        { stage: 'booked', count: 3 },
        { stage: 'paid', count: 2 },
      ],
      lost: [
        { reason: 'expensive', count: 3 },
        { reason: 'silent', count: 2 },
      ],
    },
    team: {
      bot: { count: 120, medianSeconds: 42 },
      managers: { count: 30, medianSeconds: 1_500 },
      botLeads: 5,
      botHandoffs: 7,
      people: [
        {
          id: BORIS,
          name: 'Борис',
          active: true,
          open: 6,
          paid: 2,
          cohort: 8,
          cohortPaid: 2,
          reply: { count: 30, medianSeconds: 1_500 },
          waiting: 2,
        },
      ],
      unheldWaiting: 0,
    },
    demand: {
      destinations: [
        { name: 'Турция', count: 9 },
        { name: 'ОАЭ', count: 4 },
      ],
      noDestination: 6,
      months: [{ month: '2027-01', count: 7 }],
      noMonth: 12,
      excursion: 2,
      hotel: 4,
      empty: [{ country: 'Египет', searched: 5, empty: 3 }],
    },
  };
}

function signedIn(manager: typeof MANAGER | typeof STAFF) {
  const api = mockFetch();
  api.on('GET', '/auth/me', { status: 200, body: manager });
  api.on('GET', '/analytics', (_init, url) => {
    const range = {
      from: url.searchParams.get('from')!,
      to: url.searchParams.get('to')!,
      compareFrom: url.searchParams.get('compareFrom')!,
      compareTo: url.searchParams.get('compareTo')!,
    };
    return { status: 200, body: overview(range) };
  });
  return api;
}

const queryOf = (range: ReturnType<typeof analyticsRange>) =>
  `?from=${range.from}&to=${range.to}&compareFrom=${range.compareFrom}&compareTo=${range.compareTo}`;

describe('the «Аналитика» page', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('is in the menu of an administrator and shows the month against the month before', async () => {
    const api = signedIn(MANAGER);
    const { user } = renderApp('/');

    await user.click(await screen.findByRole('link', { name: 'Аналитика' }));

    expect(await screen.findByRole('heading', { name: 'Аналитика' })).toBeInTheDocument();
    const month = analyticsRange('month', bishkekToday());
    await waitFor(() =>
      expect(api.calls().find((call) => call.route === 'GET /api/analytics')?.search).toBe(
        queryOf(month),
      ),
    );
    const summary = await screen.findByRole('region', { name: 'Итог периода' });
    expect(
      within(summary).getByRole('button', { name: 'Новые клиенты: 28 — показать клиентов' }),
    ).toBeInTheDocument();
    expect(within(summary).getByText('▲ 12 % · было 25')).toBeInTheDocument();
    expect(within(summary).getByText('▼ 5 % · было 20')).toBeInTheDocument();
    expect(within(summary).getByText('▲ было 0')).toBeInTheDocument();
    expect(within(summary).getByText('как в прошлом периоде')).toBeInTheDocument();
    expect(
      within(summary).getByRole('button', {
        name: 'Новые клиенты, Instagram: 8 — показать клиентов',
      }),
    ).toBeInTheDocument();
    expect(within(summary).getByText('900 EUR')).toBeInTheDocument();
    expect(within(summary).getByText('3 200 USD')).toBeInTheDocument();
    expect(within(summary).getByText('ещё 1 без суммы')).toBeInTheDocument();
    expect(within(summary).getByText('было: 1 500 USD')).toBeInTheDocument();
  });

  it('marks the biggest drop of the funnel and lists the reasons of the lost deals', async () => {
    signedIn(MANAGER);
    renderApp('/analytics');

    const funnel = await screen.findByRole('region', { name: 'Воронка' });
    // 12 → 4: a third.
    expect(
      within(funnel).getByText('33 % от прошлого шага · самое большое падение'),
    ).toBeInTheDocument();
    expect(within(funnel).getByText('89 % от прошлого шага')).toBeInTheDocument();
    expect(
      within(funnel).getByRole('button', {
        name: 'Почему отказались: Дорого: 3 — показать клиентов',
      }),
    ).toBeInTheDocument();
  });

  it('shows the answers by their median and each manager’s work', async () => {
    signedIn(MANAGER);
    renderApp('/analytics');

    const team = await screen.findByRole('region', { name: 'Скорость и работа команды' });
    expect(within(team).getByText('42 с')).toBeInTheDocument();
    expect(within(team).getByText('медиана, по 120 ответам')).toBeInTheDocument();
    const boris = within(team).getByRole('article', { name: 'Борис' });
    expect(within(boris).getByText('25 % (2 из 8)')).toBeInTheDocument();
    expect(within(boris).getByText('25 мин')).toBeInTheDocument();
    expect(
      within(boris).getByRole('button', {
        name: 'Борис: Ждут ответа дольше часа: 2 — показать клиентов',
      }),
    ).toBeInTheDocument();
  });

  it('does not read the numbers again when the tab is back within five minutes', async () => {
    const api = signedIn(MANAGER);
    renderApp('/analytics');
    await screen.findByRole('region', { name: 'Итог периода' });
    const reads = () => api.calls().filter((call) => call.route === 'GET /api/analytics').length;
    expect(reads()).toBe(1);

    // The tab is left and come back to: fresh numbers stay.
    const state = vi.spyOn(document, 'visibilityState', 'get');
    for (const value of ['hidden', 'visible'] as const) {
      state.mockReturnValue(value);
      act(() => {
        document.dispatchEvent(new Event('visibilitychange', { bubbles: true }));
      });
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(reads()).toBe(1);
  });

  it('tells what each number counts, and that earlier stages are incomplete', async () => {
    signedIn(MANAGER);
    const { user } = renderApp('/analytics');

    const summary = await screen.findByRole('region', { name: 'Итог периода' });
    await user.click(within(summary).getByRole('button', { name: 'Что считается: Оплаты' }));
    expect(
      await screen.findByText(
        'Сделки, которые впервые дошли до оплаты (или дальше) в этот период — по истории сделки.',
      ),
    ).toBeInTheDocument();
    // The month before began before the stages were written.
    const month = analyticsRange('month', bishkekToday());
    expect(
      screen.getByText(
        `Стадии сделок записываются с ${formatDay(month.to)}: обращения, брони и оплаты до этой даты учтены не полностью.`,
      ),
    ).toBeInTheDocument();
    const demand = screen.getByRole('region', { name: 'Спрос' });
    expect(within(demand).getByText('январь 2027 г.')).toBeInTheDocument();
    expect(within(demand).getByText('без направления: 6')).toBeInTheDocument();
    expect(within(demand).getByText('из 5')).toBeInTheDocument();
  });

  it('opens the customers behind a number, each a link to the card', async () => {
    const api = signedIn(MANAGER);
    api.on('GET', '/analytics/items', {
      status: 200,
      body: {
        items: [
          {
            customer: {
              id: CUSTOMER,
              name: 'Айгуль',
              manualName: null,
              phone: '996555123456',
              contactName: null,
              whatsappName: null,
              avatarUrl: null,
              erasedAt: null,
            },
            dealId: null,
            at: '2026-12-10T06:00:00.000Z',
            amount: 1_500,
            currency: 'USD',
          },
        ],
        total: 2,
      },
    });
    const { user } = renderApp('/analytics');

    const team = await screen.findByRole('region', { name: 'Скорость и работа команды' });
    await user.click(
      within(team).getByRole('button', { name: 'Борис: Оплат: 2 — показать клиентов' }),
    );

    const dialog = await screen.findByRole('dialog', { name: 'Борис: Оплат' });
    const link = await within(dialog).findByRole('link', { name: 'Айгуль' });
    expect(link).toHaveAttribute('href', `/?customer=${CUSTOMER}`);
    expect(within(dialog).getByText('1 500 USD')).toBeInTheDocument();
    expect(within(dialog).getByText('Показаны первые 1 из 2.')).toBeInTheDocument();
    const month = analyticsRange('month', bishkekToday());
    expect(api.calls().find((call) => call.route === 'GET /api/analytics/items')?.search).toBe(
      `?from=${month.from}&to=${month.to}&metric=manager_paid&value=${BORIS}`,
    );
  });

  it('asks the week, and the chosen days against as many before', async () => {
    const api = signedIn(MANAGER);
    const { user } = renderApp('/analytics');
    await screen.findByRole('region', { name: 'Итог периода' });

    await user.click(screen.getByText('Неделя'));
    const week = analyticsRange('week', bishkekToday());
    await waitFor(() =>
      expect(
        api
          .calls()
          .filter((call) => call.route === 'GET /api/analytics')
          .at(-1)?.search,
      ).toBe(queryOf(week)),
    );

    await user.click(screen.getByText('Свои даты'));
    fireEvent.change(screen.getByLabelText('С'), { target: { value: '2026-11-01' } });
    fireEvent.change(screen.getByLabelText('По'), { target: { value: '2026-11-10' } });
    await waitFor(() =>
      expect(
        api
          .calls()
          .filter((call) => call.route === 'GET /api/analytics')
          .at(-1)?.search,
      ).toBe('?from=2026-11-01&to=2026-11-10&compareFrom=2026-10-22&compareTo=2026-10-31'),
    );
  });

  it('is neither in the menu nor open to a manager', async () => {
    const api = signedIn(STAFF);
    renderApp('/analytics');

    expect(await screen.findByRole('heading', { name: 'Нет доступа' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Аналитика' })).not.toBeInTheDocument();
    expect(api.calls().some((call) => call.route === 'GET /api/analytics')).toBe(false);
  });
});
```

#### Правка `apps/admin/src/layout/app-layout.spec.tsx`

Было:

```ts
    expect(links).toEqual([
      '/',
      '/conversations',
      '/search',
      '/favourites',
      '/ai/prompts',
```

Стало:

```ts
    expect(links).toEqual([
      '/',
      '/conversations',
      '/search',
      '/favourites',
      // Stage 10, part 105: «Аналитика», the administrators' only.
      '/analytics',
      '/ai/prompts',
```

- [ ] **Step 2: Тесты падают**

Run: `pnpm --filter @amin/admin exec vitest run src/analytics/analytics-text.spec.ts src/pages/analytics-page.spec.tsx src/layout/app-layout.spec.tsx`

Expected/получено: FAIL — `Failed to resolve import "./analytics-text.js"`, `Failed to resolve import "../analytics/analytics-text.js"`; `shows an administrator three groups in the order of the work` — в меню 17 адресов вместо 18.

- [ ] **Step 3: Код**

#### Файл `apps/admin/src/i18n/ru-analytics.ts`

```ts
/**
 * The texts of «Аналитика» (stage 10, part 105). An i18n namespace of its own, `analytics`: the page
 * adds it when it first opens (analytics/analytics-i18n.ts). Every number has a short definition
 * (`hints`), so the owner reads what it counts.
 */
export const analytics = {
  title: 'Аналитика',
  periods: {
    week: 'Неделя',
    month: 'Месяц',
    quarter: 'Квартал',
    custom: 'Свои даты',
  },
  period: 'Период',
  from: 'С',
  to: 'По',
  range: '{{from}} — {{to}}',
  compared: 'сравнение: {{from}} — {{to}}',
  tooLong: 'Выберите не больше {{days}} дней.',
  datesNeeded: 'Выберите обе даты.',
  dealsSince:
    'Стадии сделок записываются с {{date}}: обращения, брони и оплаты до этой даты учтены не полностью.',
  noDeals: 'Сделок ещё нет: обращения, брони и оплаты появятся с первой сделкой.',
  searchesKept: 'Поиски бота хранятся 30 дней: за более ранние дни их нет.',
  hint: 'Что считается',
  showList: '{{label}}: {{count}} — показать клиентов',
  change: {
    up: '▲ {{percent}} %',
    down: '▼ {{percent}} %',
    same: 'как в прошлом периоде',
    fromZero: '▲ было 0',
    was: 'было {{count}}',
  },
  summary: {
    title: 'Итог периода',
    customers: 'Новые клиенты',
    customersWhatsapp: 'WhatsApp',
    customersInstagram: 'Instagram',
    deals: 'Обращения',
    leads: 'Заявки',
    booked: 'Брони',
    paid: 'Оплаты',
    sums: 'Сумма оплат',
    noSums: 'Нет сумм',
    withoutSum: 'ещё {{count}} без суммы',
    wasSums: 'было: {{sums}}',
  },
  funnel: {
    title: 'Воронка',
    stages: {
      new_contact: 'Обращение',
      discovery: 'Подбор',
      offers_shown: 'Показали туры',
      tour_chosen: 'Выбрали тур',
      lead: 'Заявка',
      booked: 'Бронь',
      paid: 'Оплата',
    },
    ofPrevious: '{{percent}} % от прошлого шага',
    drop: 'самое большое падение',
    lost: 'Почему отказались',
    noLost: 'Проигранных сделок за период нет.',
    reasons: {
      expensive: 'Дорого',
      wrong_dates: 'Не подошли даты',
      competitor: 'Ушёл к конкуренту',
      silent: 'Молчит',
      other: 'Другое',
    },
  },
  team: {
    title: 'Скорость и работа команды',
    bot: 'Ответ бота',
    managers: 'Ответ менеджеров',
    median: 'медиана',
    answers: 'по {{count}} ответам',
    noAnswers: 'ответов не было',
    botLeads: 'Бот довёл до заявки сам',
    botHandoffs: 'Бот передал менеджеру',
    people: 'Менеджеры',
    inactive: 'отключён',
    open: 'В работе',
    paid: 'Оплат',
    conversion: 'До оплаты',
    conversionValue: '{{percent}} % ({{paid}} из {{all}})',
    reply: 'Время ответа',
    waiting: 'Ждут ответа дольше часа',
    unheld: 'Без ответственного ждут дольше часа',
    nobody: 'Менеджеров нет.',
  },
  demand: {
    title: 'Спрос',
    destinations: 'Направления',
    noDestination: 'без направления: {{count}}',
    months: 'Месяцы поездки',
    noMonth: 'без дат: {{count}}',
    kinds: 'Экскурсионные туры и отдых в отеле',
    excursion: 'Экскурсионные туры',
    hotel: 'Отели и заявки вручную',
    empty: 'Где бот ничего не нашёл',
    emptyOf: 'из {{searched}}',
    noEmpty: 'Пустых поисков за период нет.',
    none: 'Нет данных за период.',
  },
  duration: {
    none: '—',
    seconds: '{{count}} с',
    minutes: '{{count}} мин',
    hours: '{{hours}} ч',
    hoursMinutes: '{{hours}} ч {{minutes}} мин',
    days: '{{days}} дн',
    daysHours: '{{days}} дн {{hours}} ч',
  },
  list: {
    title: '{{label}}',
    empty: 'Никого нет.',
    more: 'Показаны первые {{shown}} из {{total}}.',
    amount: '{{amount}} {{currency}}',
  },
  hints: {
    customers:
      'Клиенты, которые впервые написали (или добавлены менеджером вручную) в этот период. Контакты, переписывавшиеся с турфирмой в WhatsApp до подключения, и удалённые не считаются.',
    customersWhatsapp: 'Новые клиенты, чей первый диалог — в WhatsApp.',
    customersInstagram: 'Новые клиенты, чей первый диалог — в Instagram.',
    deals:
      'Сделки, начатые в этот период: новое обращение клиента или сделка, открытая менеджером. Объединённые и удалённые не считаются.',
    leads: 'Заявки, созданные в этот период: ботом, менеджером вручную и на экскурсионные туры.',
    booked:
      'Сделки, которые впервые дошли до брони (или дальше) в этот период — по истории сделки.',
    paid: 'Сделки, которые впервые дошли до оплаты (или дальше) в этот период — по истории сделки.',
    sums: 'Суммы сделок, оплаченных в этот период, по валютам — как записано в сделке.',
    funnel:
      'Обращения этого периода и до какой стадии каждое дошло к сегодняшнему дню. Процент — от прошлого шага.',
    lost: 'Сделки, проигранные в этот период, по причине, которую указал менеджер.',
    bot: 'Медиана времени от первого сообщения клиента, оставшегося без ответа, до ушедшего ответа бота. Ожидания, начатые в этот период.',
    managers:
      'То же для ответов менеджеров — из админки и с телефона. Неушедшие ответы и служебные заметки не считаются.',
    botLeads:
      'Клиенты, которым бот сам оформил заявку в этот период (на отель или экскурсионный тур).',
    botHandoffs:
      'Клиенты, чей диалог бот сам передал менеджеру в этот период: клиент попросил человека, бот не смог помочь, жалоба, сбой бота. Передача после заявки сюда не входит.',
    people:
      'По ответственному клиента сейчас. «В работе» — открытые сделки сейчас; «Оплат» — оплаты периода; «До оплаты» — сколько обращений периода уже оплачено; «Время ответа» — медиана ответов менеджера из админки; «Ждут» — как в очереди «Нужно действие», дольше часа сейчас.',
    destinations: 'Направления обращений этого периода — как записаны в сделке.',
    months: 'Месяц начала поездки в обращениях этого периода.',
    kinds:
      'Заявки периода: экскурсионные туры, оформленные ботом, и остальные — на отели и все заявки менеджеров вручную.',
    empty:
      'Страны, где поиски бота в диалоге за период не нашли ни одного тура (нет мест, нет вылетов): сколько таких диалогов из всех, где бот искал эту страну.',
  },
};
```

#### Правка `apps/admin/src/i18n/i18n.ts`

Было:

```ts
import type { alertsSystem } from './ru-alerts-system.js';
```

Стало:

```ts
import type { alertsSystem } from './ru-alerts-system.js';
import type { analytics } from './ru-analytics.js';
```

#### Правка `apps/admin/src/i18n/i18n.ts`

Было:

```ts
      /** The agency's excursion tours (stage 10, part 97): added when the page first opens. */
      excursions: typeof excursions;
```

Стало:

```ts
      /** The agency's excursion tours (stage 10, part 97): added when the page first opens. */
      excursions: typeof excursions;
      /** «Аналитика» (stage 10, part 105): added when the page first opens. */
      analytics: typeof analytics;
```

#### Файл `apps/admin/src/analytics/analytics-i18n.ts`

```ts
import { useTranslation } from 'react-i18next';
import { DEFAULT_LANGUAGE } from '../i18n/i18n.js';
import { analytics } from '../i18n/ru-analytics.js';

/** The i18n namespace of «Аналитика»: its texts come with the page's file (stage 10, part 105). */
export const ANALYTICS_NS = 'analytics';

/**
 * The texts of «Аналитика» (`t`) and the panel's common ones (`common`: errors, loading, names).
 * The namespace joins the panel's i18next the first time the page renders: no request.
 */
export function useAnalyticsTranslation() {
  const { t: common, i18n } = useTranslation();
  if (!i18n.hasResourceBundle(DEFAULT_LANGUAGE, ANALYTICS_NS)) {
    i18n.addResourceBundle(DEFAULT_LANGUAGE, ANALYTICS_NS, analytics);
  }
  const { t } = useTranslation(ANALYTICS_NS);
  return { t, common };
}
```

#### Файл `apps/admin/src/analytics/analytics-text.ts`

```ts
import type { AnalyticsPair } from '@amin/contracts';
import { TIME_ZONE } from '../format.js';

/** Today in Bishkek, `YYYY-MM-DD`: the periods of the page end with it. */
export function bishkekToday(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE }).format(now);
}

/** A number against the period before: up, down, the same, or up from nothing. */
export type Change =
  { kind: 'up' | 'down'; percent: number } | { kind: 'same' } | { kind: 'fromZero' };

export function changeOf(pair: AnalyticsPair): Change {
  if (pair.current === pair.previous) return { kind: 'same' };
  if (pair.previous === 0) return { kind: 'fromZero' };
  const percent = Math.round((Math.abs(pair.current - pair.previous) / pair.previous) * 100);
  return { kind: pair.current > pair.previous ? 'up' : 'down', percent };
}

/** A share in whole percent; 0 of nothing is 0. */
export function percentOf(part: number, whole: number): number {
  return whole === 0 ? 0 : Math.round((part / whole) * 100);
}

/**
 * The step of the funnel the most requests were lost before: the lowest share of the step before
 * it, among the steps after a step with any; null — nothing was lost anywhere.
 */
export function biggestDrop(counts: readonly number[]): number | null {
  let found: number | null = null;
  let lowest = 1;
  for (let index = 1; index < counts.length; index += 1) {
    const before = counts[index - 1]!;
    if (before === 0) continue;
    const share = counts[index]! / before;
    if (share < lowest) {
      lowest = share;
      found = index;
    }
  }
  return found;
}

/** A duration as the keys of `analytics:duration` and their values. */
export type Duration =
  | { key: 'none' }
  | { key: 'seconds' | 'minutes'; count: number }
  | { key: 'hours'; hours: number }
  | { key: 'hoursMinutes'; hours: number; minutes: number }
  | { key: 'days'; days: number }
  | { key: 'daysHours'; days: number; hours: number };

/** Seconds as a person reads them: 45 с, 12 мин, 3 ч 5 мин, 2 дн 4 ч. */
export function durationOf(seconds: number | null): Duration {
  if (seconds === null) return { key: 'none' };
  if (seconds < 60) return { key: 'seconds', count: Math.round(seconds) };
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return { key: 'minutes', count: minutes };
  if (minutes < 24 * 60) {
    const hours = Math.floor(minutes / 60);
    const rest = minutes % 60;
    return rest === 0 ? { key: 'hours', hours } : { key: 'hoursMinutes', hours, minutes: rest };
  }
  const hours = Math.round(minutes / 60);
  const days = Math.floor(hours / 24);
  const rest = hours % 24;
  return rest === 0 ? { key: 'days', days } : { key: 'daysHours', days, hours: rest };
}

const monthFormat = new Intl.DateTimeFormat('ru-RU', {
  timeZone: 'UTC',
  month: 'long',
  year: 'numeric',
});

/** `2027-01` → `январь 2027 г.` */
export function monthName(month: string): string {
  return monthFormat.format(new Date(`${month}-01T00:00:00Z`));
}
```

#### Файл `apps/admin/src/api/analytics.ts`

```ts
import {
  type AnalyticsItemsQuery,
  type AnalyticsItemsResponse,
  AnalyticsItemsResponseSchema,
  type AnalyticsOverview,
  AnalyticsOverviewSchema,
  type AnalyticsRange,
} from '@amin/contracts';
import { apiRequest } from './client.js';

/** The numbers of a period against the period before (stage 10, part 105). */
export function getAnalytics(
  range: AnalyticsRange,
  signal?: AbortSignal,
): Promise<AnalyticsOverview> {
  const query = new URLSearchParams({
    from: range.from,
    to: range.to,
    compareFrom: range.compareFrom,
    compareTo: range.compareTo,
  });
  return apiRequest(`/analytics?${query.toString()}`, { schema: AnalyticsOverviewSchema, signal });
}

/** The customers behind a number of the period. */
export function getAnalyticsItems(
  query: AnalyticsItemsQuery,
  signal?: AbortSignal,
): Promise<AnalyticsItemsResponse> {
  const params = new URLSearchParams({ from: query.from, to: query.to, metric: query.metric });
  if (query.value !== undefined) params.set('value', query.value);
  return apiRequest(`/analytics/items?${params.toString()}`, {
    schema: AnalyticsItemsResponseSchema,
    signal,
  });
}
```

#### Файл `apps/admin/src/analytics/use-analytics.ts`

```ts
import type { AnalyticsItemsQuery, AnalyticsRange } from '@amin/contracts';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { getAnalytics, getAnalyticsItems } from '../api/analytics.js';

/** The numbers of a period; nothing asked while `range` is null (chosen dates not ready). */
export function useAnalytics(range: AnalyticsRange | null) {
  return useQuery({
    queryKey: ['analytics', range],
    queryFn: ({ signal }) => getAnalytics(range!, signal),
    enabled: range !== null,
    // The numbers of a period are heavy to count: coming back to the tab (the default refetch on
    // focus) asks again only when they are older than five minutes.
    staleTime: 5 * 60_000,
    // The page keeps the numbers of the period before while the next ones come.
    placeholderData: keepPreviousData,
  });
}

/** The customers behind a number; nothing asked while no number is open. */
export function useAnalyticsItems(query: AnalyticsItemsQuery | null) {
  return useQuery({
    queryKey: ['analytics', 'items', query],
    queryFn: ({ signal }) => getAnalyticsItems(query!, signal),
    enabled: query !== null,
  });
}
```

#### Файл `apps/admin/src/analytics/analytics-blocks.tsx`

```tsx
import { type AnalyticsMetric, type AnalyticsOverview, type AnalyticsPair } from '@amin/contracts';
import {
  ActionIcon,
  Anchor,
  Badge,
  Group,
  Paper,
  Popover,
  Progress,
  SimpleGrid,
  Stack,
  Text,
  Title,
} from '@mantine/core';
import { IconHelpCircle } from '@tabler/icons-react';
import type { ReactNode } from 'react';
import { formatDecimal } from '../format.js';
import { useAnalyticsTranslation } from './analytics-i18n.js';
import {
  biggestDrop,
  changeOf,
  type Duration,
  durationOf,
  monthName,
  percentOf,
} from './analytics-text.js';

/** Opens the list of the customers behind a number: its metric, its title, its value. */
export type OpenList = (metric: AnalyticsMetric, label: string, value?: string) => void;

interface BlockProps {
  data: AnalyticsOverview;
  open: OpenList;
}

/** The short definition of a number, opened by a tap (a tooltip does not open on a phone). */
function Hint({ label, text }: { label: string; text: string }) {
  const { t } = useAnalyticsTranslation();
  return (
    <Popover width={300} withArrow shadow="md" position="bottom-start">
      <Popover.Target>
        <ActionIcon variant="subtle" color="gray" size="sm" aria-label={`${t('hint')}: ${label}`}>
          <IconHelpCircle size={16} stroke={1.6} />
        </ActionIcon>
      </Popover.Target>
      <Popover.Dropdown>
        <Text size="sm">{text}</Text>
      </Popover.Dropdown>
    </Popover>
  );
}

/** A number; with any behind it — a button that opens their list. */
function Count({
  value,
  label,
  onOpen,
  size = 'xl',
  color,
}: {
  value: number;
  label: string;
  onOpen?: () => void;
  size?: string;
  /** `red`: a number that asks for attention (customers who wait). */
  color?: string;
}) {
  const { t } = useAnalyticsTranslation();
  const text = formatDecimal(value, 0);
  if (value === 0 || onOpen === undefined) {
    return (
      <Text fw={700} fz={size} lh={1.2} c={color}>
        {text}
      </Text>
    );
  }
  return (
    <Anchor
      component="button"
      type="button"
      fw={700}
      fz={size}
      lh={1.2}
      c={color}
      onClick={onOpen}
      aria-label={t('showList', { label, count: value })}
    >
      {text}
    </Anchor>
  );
}

/** The number against the period before: «▲ 12 % · было 25». */
function Change({ pair }: { pair: AnalyticsPair }) {
  const { t } = useAnalyticsTranslation();
  const change = changeOf(pair);
  switch (change.kind) {
    case 'same':
      return (
        <Text size="xs" c="dimmed">
          {t('change.same')}
        </Text>
      );
    case 'fromZero':
      return (
        <Text size="xs" c="teal">
          {t('change.fromZero')}
        </Text>
      );
    default:
      return (
        <Text size="xs" c={change.kind === 'up' ? 'teal' : 'red'}>
          {t(`change.${change.kind}`, { percent: change.percent })} ·{' '}
          {t('change.was', { count: pair.previous })}
        </Text>
      );
  }
}

function DurationText({ seconds }: { seconds: number | null }) {
  const { t } = useAnalyticsTranslation();
  const duration: Duration = durationOf(seconds);
  const { key, ...values } = duration;
  return <>{t(`duration.${key}`, values)}</>;
}

/** A tile of a number: its name, its definition, the number and below it what else it says. */
function Tile({ label, hint, children }: { label: string; hint: string; children: ReactNode }) {
  return (
    <Paper withBorder p="sm" radius="md">
      <Stack gap={4}>
        <Group gap={4} wrap="nowrap">
          <Text size="xs" c="dimmed" tt="uppercase" fw={600}>
            {label}
          </Text>
          <Hint label={label} text={hint} />
        </Group>
        {children}
      </Stack>
    </Paper>
  );
}

function Section({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <Stack gap="xs" component="section" aria-label={title}>
      <Group gap={4}>
        <Title order={3}>{title}</Title>
        {hint !== undefined && <Hint label={title} text={hint} />}
      </Group>
      {children}
    </Stack>
  );
}

const SUMMARY = ['deals', 'leads', 'booked', 'paid'] as const;

/** «Итог периода»: the new customers (by channel), the requests, the leads, the bookings, the payments, their sums. */
export function SummaryBlock({ data, open }: BlockProps) {
  const { t } = useAnalyticsTranslation();
  const { summary } = data;
  const money = (rows: readonly { currency: string; amount: number }[]) =>
    rows.map((row) => `${formatDecimal(row.amount, 0)} ${row.currency}`);
  return (
    <Section title={t('summary.title')}>
      <SimpleGrid cols={{ base: 2, sm: 3, lg: 6 }} spacing="xs">
        <Tile label={t('summary.customers')} hint={t('hints.customers')}>
          <Count
            value={summary.customers.current}
            label={t('summary.customers')}
            onOpen={() => open('customers', t('summary.customers'))}
          />
          <Change pair={summary.customers} />
          {(['customersWhatsapp', 'customersInstagram'] as const).map((key) => (
            <Group key={key} gap={6} wrap="nowrap" align="baseline">
              <Text size="sm">{t(`summary.${key}`)}</Text>
              <Count
                size="sm"
                value={summary[key].current}
                label={`${t('summary.customers')}, ${t(`summary.${key}`)}`}
                onOpen={() =>
                  open(
                    key === 'customersWhatsapp' ? 'customers_whatsapp' : 'customers_instagram',
                    `${t('summary.customers')}, ${t(`summary.${key}`)}`,
                  )
                }
              />
              <Hint label={t(`summary.${key}`)} text={t(`hints.${key}`)} />
            </Group>
          ))}
        </Tile>
        {SUMMARY.map((key) => (
          <Tile key={key} label={t(`summary.${key}`)} hint={t(`hints.${key}`)}>
            <Count
              value={summary[key].current}
              label={t(`summary.${key}`)}
              onOpen={() => open(key, t(`summary.${key}`))}
            />
            <Change pair={summary[key]} />
          </Tile>
        ))}
        <Tile label={t('summary.sums')} hint={t('hints.sums')}>
          {summary.paidSums.current.length === 0 ? (
            <Text fw={700} fz="lg">
              {t('summary.noSums')}
            </Text>
          ) : (
            money(summary.paidSums.current).map((line) => (
              <Text key={line} fw={700} fz="lg" lh={1.2}>
                {line}
              </Text>
            ))
          )}
          {summary.paidWithoutSum > 0 && (
            <Text size="xs" c="dimmed">
              {t('summary.withoutSum', { count: summary.paidWithoutSum })}
            </Text>
          )}
          {summary.paidSums.previous.length > 0 && (
            <Text size="xs" c="dimmed">
              {t('summary.wasSums', { sums: money(summary.paidSums.previous).join(', ') })}
            </Text>
          )}
        </Tile>
      </SimpleGrid>
    </Section>
  );
}

/** «Воронка»: the requests of the period by the furthest stage, the biggest drop, the reasons. */
export function FunnelBlock({ data, open }: BlockProps) {
  const { t } = useAnalyticsTranslation();
  const { steps, lost } = data.funnel;
  const counts = steps.map((step) => step.count);
  const drop = biggestDrop(counts);
  const first = counts[0] ?? 0;
  return (
    <Section title={t('funnel.title')} hint={t('hints.funnel')}>
      <Paper withBorder p="sm" radius="md">
        <Stack gap="sm">
          {steps.map((step, index) => {
            const label = t(`funnel.stages.${step.stage}`);
            const dropped = index === drop;
            return (
              <Stack key={step.stage} gap={2}>
                <Group justify="space-between" wrap="nowrap">
                  <Text size="sm" fw={dropped ? 600 : undefined}>
                    {label}
                  </Text>
                  <Count
                    size="md"
                    value={step.count}
                    label={label}
                    onOpen={() => open('stage', label, step.stage)}
                  />
                </Group>
                <Progress
                  value={percentOf(step.count, first)}
                  color={dropped ? 'red' : 'blue'}
                  size="sm"
                  aria-label={label}
                />
                {index > 0 && (
                  <Text size="xs" c={dropped ? 'red' : 'dimmed'}>
                    {t('funnel.ofPrevious', { percent: percentOf(step.count, counts[index - 1]!) })}
                    {dropped ? ` · ${t('funnel.drop')}` : ''}
                  </Text>
                )}
              </Stack>
            );
          })}
        </Stack>
      </Paper>
      <Group gap={4}>
        <Text fw={600}>{t('funnel.lost')}</Text>
        <Hint label={t('funnel.lost')} text={t('hints.lost')} />
      </Group>
      {lost.length === 0 ? (
        <Text size="sm" c="dimmed">
          {t('funnel.noLost')}
        </Text>
      ) : (
        <Paper withBorder p="sm" radius="md">
          <Stack gap={6}>
            {lost.map((row) => {
              const label = t(`funnel.reasons.${row.reason}`);
              return (
                <Group key={row.reason} justify="space-between" wrap="nowrap">
                  <Text size="sm">{label}</Text>
                  <Count
                    size="md"
                    value={row.count}
                    label={`${t('funnel.lost')}: ${label}`}
                    onOpen={() => open('lost', `${t('funnel.lost')}: ${label}`, row.reason)}
                  />
                </Group>
              );
            })}
          </Stack>
        </Paper>
      )}
    </Section>
  );
}

/** A line of a card: a name and its number (a button, when it opens a list). */
function Line({ label, children }: { label: string; children: ReactNode }) {
  return (
    <Group justify="space-between" wrap="nowrap" gap="xs">
      <Text size="sm" c="dimmed">
        {label}
      </Text>
      {children}
    </Group>
  );
}

/** «Скорость и работа команды»: the answers of the bot and of the managers, each manager. */
export function TeamBlock({ data, open }: BlockProps) {
  const { t } = useAnalyticsTranslation();
  const { team } = data;
  const replies = [
    ['bot', team.bot],
    ['managers', team.managers],
  ] as const;
  return (
    <Section title={t('team.title')}>
      <SimpleGrid cols={{ base: 2, md: 4 }} spacing="xs">
        {replies.map(([key, reply]) => (
          <Tile key={key} label={t(`team.${key}`)} hint={t(`hints.${key}`)}>
            <Text fw={700} fz="xl" lh={1.2}>
              <DurationText seconds={reply.medianSeconds} />
            </Text>
            <Text size="xs" c="dimmed">
              {reply.count === 0
                ? t('team.noAnswers')
                : `${t('team.median')}, ${t('team.answers', { count: reply.count })}`}
            </Text>
          </Tile>
        ))}
        {(['botLeads', 'botHandoffs'] as const).map((key) => (
          <Tile key={key} label={t(`team.${key}`)} hint={t(`hints.${key}`)}>
            <Count
              value={team[key]}
              label={t(`team.${key}`)}
              onOpen={() =>
                open(key === 'botLeads' ? 'bot_leads' : 'bot_handoffs', t(`team.${key}`))
              }
            />
          </Tile>
        ))}
      </SimpleGrid>
      <Group gap={4}>
        <Text fw={600}>{t('team.people')}</Text>
        <Hint label={t('team.people')} text={t('hints.people')} />
      </Group>
      {team.people.length === 0 ? (
        <Text size="sm" c="dimmed">
          {t('team.nobody')}
        </Text>
      ) : (
        <SimpleGrid cols={{ base: 1, sm: 2, lg: 3 }} spacing="xs">
          {team.people.map((person) => (
            <Paper
              key={person.id}
              withBorder
              p="sm"
              radius="md"
              component="article"
              aria-label={person.name}
            >
              <Stack gap={4}>
                <Group gap="xs">
                  <Text fw={600}>{person.name}</Text>
                  {!person.active && (
                    <Badge size="xs" variant="light" color="gray">
                      {t('team.inactive')}
                    </Badge>
                  )}
                </Group>
                <Line label={t('team.open')}>
                  <Count
                    size="sm"
                    value={person.open}
                    label={`${person.name}: ${t('team.open')}`}
                    onOpen={() =>
                      open('manager_open', `${person.name}: ${t('team.open')}`, person.id)
                    }
                  />
                </Line>
                <Line label={t('team.paid')}>
                  <Count
                    size="sm"
                    value={person.paid}
                    label={`${person.name}: ${t('team.paid')}`}
                    onOpen={() =>
                      open('manager_paid', `${person.name}: ${t('team.paid')}`, person.id)
                    }
                  />
                </Line>
                <Line label={t('team.conversion')}>
                  <Text size="sm" fw={600}>
                    {person.cohort === 0
                      ? t('duration.none')
                      : t('team.conversionValue', {
                          percent: percentOf(person.cohortPaid, person.cohort),
                          paid: person.cohortPaid,
                          all: person.cohort,
                        })}
                  </Text>
                </Line>
                <Line label={t('team.reply')}>
                  <Text size="sm" fw={600}>
                    <DurationText seconds={person.reply.medianSeconds} />
                  </Text>
                </Line>
                <Line label={t('team.waiting')}>
                  <Count
                    size="sm"
                    color={person.waiting > 0 ? 'red' : undefined}
                    value={person.waiting}
                    label={`${person.name}: ${t('team.waiting')}`}
                    onOpen={() =>
                      open('waiting', `${person.name}: ${t('team.waiting')}`, person.id)
                    }
                  />
                </Line>
              </Stack>
            </Paper>
          ))}
        </SimpleGrid>
      )}
      <Group gap="xs" wrap="nowrap">
        <Text size="sm">{t('team.unheld')}</Text>
        <Count
          size="sm"
          color={team.unheldWaiting > 0 ? 'red' : undefined}
          value={team.unheldWaiting}
          label={t('team.unheld')}
          onOpen={() => open('waiting', t('team.unheld'), 'none')}
        />
      </Group>
    </Section>
  );
}

/** Bars of a list: a name, its number, its share of the largest. */
function Bars({
  rows,
  footer,
}: {
  rows: readonly { key: string; label: string; count: number; onOpen: () => void }[];
  footer?: string;
}) {
  const { t } = useAnalyticsTranslation();
  const largest = Math.max(0, ...rows.map((row) => row.count));
  return (
    <Stack gap={6}>
      {rows.length === 0 && (
        <Text size="sm" c="dimmed">
          {t('demand.none')}
        </Text>
      )}
      {rows.map((row) => (
        <Stack key={row.key} gap={2}>
          <Group justify="space-between" wrap="nowrap">
            <Text size="sm">{row.label}</Text>
            <Count size="sm" value={row.count} label={row.label} onOpen={row.onOpen} />
          </Group>
          <Progress value={percentOf(row.count, largest)} size="xs" aria-label={row.label} />
        </Stack>
      ))}
      {footer !== undefined && (
        <Text size="xs" c="dimmed">
          {footer}
        </Text>
      )}
    </Stack>
  );
}

/** «Спрос»: the places, the months, the kinds of the leads, where the bot found nothing. */
export function DemandBlock({
  data,
  open,
  searchesPartial,
}: BlockProps & { searchesPartial: boolean }) {
  const { t } = useAnalyticsTranslation();
  const { demand } = data;
  const card = (key: 'destinations' | 'months' | 'kinds' | 'empty', body: ReactNode) => (
    <Paper withBorder p="sm" radius="md" component="article" aria-label={t(`demand.${key}`)}>
      <Stack gap="xs">
        <Group gap={4}>
          <Text fw={600}>{t(`demand.${key}`)}</Text>
          <Hint label={t(`demand.${key}`)} text={t(`hints.${key}`)} />
        </Group>
        {body}
      </Stack>
    </Paper>
  );
  return (
    <Section title={t('demand.title')}>
      <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="xs">
        {card(
          'destinations',
          <Bars
            rows={demand.destinations.map((row) => ({
              key: row.name,
              label: row.name,
              count: row.count,
              onOpen: () => open('destination', row.name, row.name),
            }))}
            footer={
              demand.noDestination > 0
                ? t('demand.noDestination', { count: demand.noDestination })
                : undefined
            }
          />,
        )}
        {card(
          'months',
          <Bars
            rows={demand.months.map((row) => ({
              key: row.month,
              label: monthName(row.month),
              count: row.count,
              onOpen: () => open('month', monthName(row.month), row.month),
            }))}
            footer={demand.noMonth > 0 ? t('demand.noMonth', { count: demand.noMonth }) : undefined}
          />,
        )}
        {card(
          'kinds',
          <Bars
            rows={(['excursion', 'hotel'] as const).map((key) => ({
              key,
              label: t(`demand.${key}`),
              count: demand[key],
              onOpen: () => open(key, t(`demand.${key}`)),
            }))}
          />,
        )}
        {card(
          'empty',
          <Stack gap={6}>
            {demand.empty.length === 0 ? (
              <Text size="sm" c="dimmed">
                {t('demand.noEmpty')}
              </Text>
            ) : (
              demand.empty.map((row) => (
                <Group key={row.country} justify="space-between" wrap="nowrap">
                  <Text size="sm">{row.country}</Text>
                  <Group gap={4} wrap="nowrap">
                    <Count
                      size="sm"
                      value={row.empty}
                      label={`${t('demand.empty')}: ${row.country}`}
                      onOpen={() =>
                        open('empty', `${t('demand.empty')}: ${row.country}`, row.country)
                      }
                    />
                    <Text size="sm" c="dimmed">
                      {t('demand.emptyOf', { searched: row.searched })}
                    </Text>
                  </Group>
                </Group>
              ))
            )}
            {searchesPartial && (
              <Text size="xs" c="dimmed">
                {t('searchesKept')}
              </Text>
            )}
          </Stack>,
        )}
      </SimpleGrid>
    </Section>
  );
}
```

#### Файл `apps/admin/src/analytics/metric-list.tsx`

```tsx
import type { AnalyticsItemsQuery } from '@amin/contracts';
import { Alert, Anchor, Center, Group, Loader, Modal, Stack, Text } from '@mantine/core';
import { Link } from 'react-router';
import { errorMessage } from '../api/error-message.js';
import { customerTitle } from '../conversations/conversation-text.js';
import { customerHref } from '../crm/crm-address.js';
import { formatDateTime, formatDecimal } from '../format.js';
import { useAnalyticsTranslation } from './analytics-i18n.js';
import { useAnalyticsItems } from './use-analytics.js';

/** A number opened: what the list asks, and its title. */
export interface OpenedList {
  query: AnalyticsItemsQuery;
  label: string;
}

/**
 * The customers behind a number (stage 10, part 105): a short list in a window, each name a link to
 * the card of the customer. The lists of the CRM have no filter by the days of a period, so the
 * window, not a jump to them.
 */
export function MetricList({
  opened,
  onClose,
}: {
  opened: OpenedList | null;
  onClose: () => void;
}) {
  const { t, common } = useAnalyticsTranslation();
  const list = useAnalyticsItems(opened?.query ?? null);
  return (
    <Modal
      opened={opened !== null}
      onClose={onClose}
      title={opened === null ? '' : t('list.title', { label: opened.label })}
      size="lg"
    >
      {list.data === undefined ? (
        list.isError ? (
          <Alert color="red" role="alert">
            {errorMessage(list.error, common)}
          </Alert>
        ) : (
          <Center py="md">
            <Loader aria-label={common('app.loading')} />
          </Center>
        )
      ) : list.data.items.length === 0 ? (
        <Text c="dimmed">{t('list.empty')}</Text>
      ) : (
        <Stack gap={6}>
          <Stack gap={6} component="ul" style={{ listStyle: 'none', padding: 0, margin: 0 }}>
            {list.data.items.map((item, index) => (
              <Group
                key={`${item.customer.id}-${item.dealId ?? index}`}
                component="li"
                justify="space-between"
                wrap="nowrap"
                gap="xs"
              >
                <Stack gap={0} style={{ minWidth: 0 }}>
                  <Anchor component={Link} to={customerHref(item.customer.id)} onClick={onClose}>
                    {customerTitle(item.customer, common)}
                  </Anchor>
                  <Text size="xs" c="dimmed">
                    {formatDateTime(item.at)}
                  </Text>
                </Stack>
                {item.amount !== null && item.currency !== null && (
                  <Text size="sm" fw={600} style={{ flexShrink: 0 }}>
                    {t('list.amount', {
                      amount: formatDecimal(item.amount, 0),
                      currency: item.currency,
                    })}
                  </Text>
                )}
              </Group>
            ))}
          </Stack>
          {list.data.total > list.data.items.length && (
            <Text size="xs" c="dimmed">
              {t('list.more', { shown: list.data.items.length, total: list.data.total })}
            </Text>
          )}
        </Stack>
      )}
    </Modal>
  );
}
```

#### Файл `apps/admin/src/pages/analytics-page.tsx`

```tsx
import {
  ANALYTICS_MAX_DAYS,
  ANALYTICS_PERIODS,
  type AnalyticsMetric,
  type AnalyticsPeriod,
  analyticsRange,
  daysBetween,
} from '@amin/contracts';
import {
  Alert,
  Center,
  Group,
  Loader,
  SegmentedControl,
  Stack,
  Text,
  TextInput,
} from '@mantine/core';
import { useState } from 'react';
import { useSearchParams } from 'react-router';
import {
  DemandBlock,
  FunnelBlock,
  type OpenList,
  SummaryBlock,
  TeamBlock,
} from '../analytics/analytics-blocks.js';
import { useAnalyticsTranslation } from '../analytics/analytics-i18n.js';
import { bishkekToday } from '../analytics/analytics-text.js';
import { MetricList, type OpenedList } from '../analytics/metric-list.js';
import { useAnalytics } from '../analytics/use-analytics.js';
import { errorMessage } from '../api/error-message.js';
import { formatDay } from '../format.js';
import { Page } from '../ui/page.js';

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

/**
 * «Аналитика» (stage 10, part 105): the administrator's page of the numbers of the work with the
 * customers — the period (in the address: `period`, `from`, `to`; the month by default) against the
 * period before, four blocks, a list of the customers behind each number. The day of Bishkek ends
 * the period.
 */
export function AnalyticsPage() {
  const { t, common } = useAnalyticsTranslation();
  const [params, setParams] = useSearchParams();
  const period: AnalyticsPeriod =
    ANALYTICS_PERIODS.find((value) => value === params.get('period')) ?? 'month';
  const from = params.get('from') ?? '';
  const to = params.get('to') ?? '';
  const today = bishkekToday();
  const chosen = ISO_DAY.test(from) && ISO_DAY.test(to);
  const tooLong = chosen && Math.abs(daysBetween(from, to)) + 1 > ANALYTICS_MAX_DAYS;
  const range =
    period !== 'custom'
      ? analyticsRange(period, today)
      : chosen && !tooLong
        ? analyticsRange('custom', today, { from, to })
        : null;
  const overview = useAnalytics(range);
  const [opened, setOpened] = useState<OpenedList | null>(null);

  const setPeriod = (value: string) => {
    const next = new URLSearchParams(params);
    next.set('period', value);
    if (value !== 'custom') {
      next.delete('from');
      next.delete('to');
    } else if (!chosen) {
      const month = analyticsRange('month', today);
      next.set('from', month.from);
      next.set('to', month.to);
    }
    setParams(next, { replace: true });
  };
  const setDay = (name: 'from' | 'to', value: string) => {
    const next = new URLSearchParams(params);
    if (value === '') next.delete(name);
    else next.set(name, value);
    setParams(next, { replace: true });
  };
  const open: OpenList = (metric: AnalyticsMetric, label: string, value?: string) => {
    if (range === null) return;
    setOpened({
      label,
      query: { from: range.from, to: range.to, metric, ...(value === undefined ? {} : { value }) },
    });
  };

  const data = overview.data;
  const dealsDay =
    data?.dealsSince === null || data === undefined
      ? null
      : bishkekToday(new Date(data.dealsSince));
  const searchesDay = data === undefined ? null : bishkekToday(new Date(data.searchesSince));

  return (
    <Page title={t('title')}>
      <Stack gap="xs">
        <SegmentedControl
          value={period}
          onChange={setPeriod}
          aria-label={t('period')}
          fullWidth
          data={ANALYTICS_PERIODS.map((value) => ({ value, label: t(`periods.${value}`) }))}
        />
        {period === 'custom' && (
          <Group grow gap="xs">
            <TextInput
              type="date"
              label={t('from')}
              value={from}
              max={today}
              onChange={(event) => setDay('from', event.currentTarget.value)}
            />
            <TextInput
              type="date"
              label={t('to')}
              value={to}
              max={today}
              onChange={(event) => setDay('to', event.currentTarget.value)}
            />
          </Group>
        )}
        {range !== null && (
          <Text size="sm" c="dimmed">
            {t('range', { from: formatDay(range.from), to: formatDay(range.to) })} ·{' '}
            {t('compared', { from: formatDay(range.compareFrom), to: formatDay(range.compareTo) })}
          </Text>
        )}
        {period === 'custom' && !chosen && (
          <Text size="sm" c="dimmed">
            {t('datesNeeded')}
          </Text>
        )}
        {tooLong && <Alert color="yellow">{t('tooLong', { days: ANALYTICS_MAX_DAYS })}</Alert>}
      </Stack>
      {range !== null &&
        (data === undefined ? (
          overview.isError ? (
            <Alert color="red" role="alert">
              {errorMessage(overview.error, common)}
            </Alert>
          ) : (
            <Center py="xl">
              <Loader aria-label={common('app.loading')} />
            </Center>
          )
        ) : (
          <Stack gap="lg" style={{ opacity: overview.isPlaceholderData ? 0.6 : 1 }}>
            {data.dealsSince === null ? (
              <Text size="xs" c="dimmed">
                {t('noDeals')}
              </Text>
            ) : (
              dealsDay !== null &&
              range.compareFrom < dealsDay && (
                <Text size="xs" c="dimmed">
                  {t('dealsSince', { date: formatDay(dealsDay) })}
                </Text>
              )
            )}
            <SummaryBlock data={data} open={open} />
            <FunnelBlock data={data} open={open} />
            <TeamBlock data={data} open={open} />
            <DemandBlock
              data={data}
              open={open}
              searchesPartial={searchesDay !== null && range.from < searchesDay}
            />
          </Stack>
        ))}
      <MetricList opened={opened} onClose={() => setOpened(null)} />
    </Page>
  );
}
```

#### Правка `apps/admin/src/layout/nav.ts`

Было:

```ts
  IconPlugConnected,
  IconRoute,
```

Стало:

```ts
  IconPlugConnected,
  IconReportAnalytics,
  IconRoute,
```

#### Правка `apps/admin/src/layout/nav.ts`

Было:

```ts
  | 'favourites'
  | 'aiPrompts'
```

Стало:

```ts
  | 'favourites'
  | 'analytics'
  | 'aiPrompts'
```

#### Правка `apps/admin/src/layout/nav.ts`

Было:

```ts
  forManagers?: true;
}
```

Стало:

```ts
  forManagers?: true;
  /**
   * Of the group «Работа», the administrators' only (stage 10, part 105: «Аналитика» — the numbers
   * of the customers and of the managers' work).
   */
  adminOnly?: true;
}
```

#### Правка `apps/admin/src/layout/nav.ts`

Было:

```ts
      { to: '/favourites', label: 'favourites', icon: IconHeart },
    ],
  },
```

Стало:

```ts
      { to: '/favourites', label: 'favourites', icon: IconHeart },
      { to: '/analytics', label: 'analytics', icon: IconReportAnalytics, adminOnly: true },
    ],
  },
```

#### Правка `apps/admin/src/layout/nav.ts`

Было:

```ts
  return own.map((group) =>
    group.key === 'work' ? { ...group, items: [...group.items, ...opened] } : group,
  );
```

Стало:

```ts
  return own.map((group) =>
    group.key === 'work'
      ? { ...group, items: [...group.items.filter((item) => item.adminOnly !== true), ...opened] }
      : group,
  );
```

#### Правка `apps/admin/src/i18n/ru-ui.ts`

Было:

```ts
    favourites: 'Избранное',
    aiPrompts: 'Промпты',
```

Стало:

```ts
    favourites: 'Избранное',
    analytics: 'Аналитика',
    aiPrompts: 'Промпты',
```

#### Правка `apps/admin/src/app.tsx`

Было:

```ts
/** The CRM on one page (stage 10, part 62): «Клиенты», the home page of the panel. */
```

Стало:

```ts
/** «Аналитика» (stage 10, part 105): the administrators' only. */
const AnalyticsPage = lazySection(() =>
  import('./pages/analytics-page.js').then((module) => module.AnalyticsPage),
);
/** The CRM on one page (stage 10, part 62): «Клиенты», the home page of the panel. */
```

#### Правка `apps/admin/src/app.tsx`

Было:

```tsx
        <Route path="favourites" element={<FavouritesPage />} />
```

Стало:

```tsx
        <Route path="favourites" element={<FavouritesPage />} />
        <Route
          path="analytics"
          element={
            <RequireRole role="admin">
              <AnalyticsPage />
            </RequireRole>
          }
        />
```


- [ ] **Step 4: Тесты проходят**

Run: тот же набор, затем все тесты админки (`pnpm --filter @amin/admin exec vitest run`); `pnpm --filter @amin/admin exec tsc --noEmit`; eslint и prettier по изменённым файлам.

Expected: PASS.

- [ ] **Step 5: Коммит**

```bash
git add apps/admin/src
git commit -m "feat: «Аналитика» in the panel - the period against the one before, the totals, the funnel, the team, the demand, what each number counts, the customers behind it; the administrators only (stage 10, part 105)"
```

### Task 5: Снимки собранной админки на телефоне и в окне; число-кнопка по своей ширине

**Files:**
- Modify: `apps/admin/src/analytics/analytics-blocks.tsx`
- Create: `docs/superpowers/plans/2026-11-17-stage-10/105-shots/*.png`

Первые снимки (`vite preview` собранной `dist`, Playwright `page.route` для `/api/*` и `routeWebSocket` для `/api/events`, Chrome системы, 390 и 1280 px; скрипт — во временной папке, не в ветке) показали: число-кнопка в плитке растягивалась на всю ширину плитки (у `Stack` дети тянутся), и цифра стояла по центру, а подпись под ней — слева.

- [ ] **Step 1: Код**

#### Правка `apps/admin/src/analytics/analytics-blocks.tsx`

Было:

```tsx
    <Anchor
      component="button"
      type="button"
      fw={700}
```

Стало:

```tsx
    <Anchor
      component="button"
      type="button"
      w="fit-content"
      fw={700}
```

- [ ] **Step 2: Снимки**

Run: `pnpm --filter @amin/admin build`, `vite preview`, скрипт снимков; `pnpm --filter @amin/admin exec vitest run src/pages/analytics-page.spec.tsx`.

Expected: `105-shots/analytics-390.png`, `analytics-1280.png` (вся страница), `analytics-hint-*.png` (подсказка «Оплаты»), `analytics-list-*.png` (окно «Оплаты» со ссылками на карточки); вбок страница не выходит (`sideways: 0` на 390 и 1280).

- [ ] **Step 3: Коммит**

```bash
git add apps/admin/src/analytics/analytics-blocks.tsx docs/superpowers/plans/2026-11-17-stage-10/105-shots
git commit -m "fix: the number of a tile of «Аналитика» as wide as itself; the screenshots on a phone and in a window (stage 10, part 105)"
```

## Итоговая проверка и исправление

- «Новые клиенты» не считали контакты WhatsApp, которые переписывались с турфирмой до подключения (`conversations.preexisting`): клиент K (9 ноября, WhatsApp, `preexisting`) давал 5 и 3 вместо 4 и 2 и попадал в список; в `newCustomers` добавлено `not exists (… p.preexisting)`, подсказка уточнена.
- «Где бот ничего не нашёл» считало частичные поиски (сбой поставщика): поиск `partial` с нулём давал 3 из 3 вместо 2 из 2; в `searchesOf` добавлено `not s.partial`; помощник `search` теста получил параметр `partial`.
- Тексты: «Отели и заявки вручную», подсказка «Заявки периода: экскурсионные туры, оформленные ботом, и остальные — на отели и все заявки менеджеров вручную.»
- `useAnalytics`: `staleTime: 5 * 60_000` — возврат на вкладку (`refetchOnWindowFocus: true` по умолчанию) не перечитывает страницу раньше чем через 5 минут; тест падал (2 чтения вместо 1), проходит. Ограничение одновременных расчётов на сервере — в «Переносы».
- Дата «Стадии сделок записываются с …» и граница поисков — по Бишкеку (`bishkekToday(new Date(...))`), не срезом UTC: `…T20:00:00Z` показывает следующий день; тест страницы падал, проходит.

## Замеры

`ANALYTICS_MEASURE=<файл> bash int.sh test/analytics-speed.int-spec.ts` — временный PostgreSQL 16, набор теста: 20 000 клиентов за 365 дней (70 % WhatsApp, 30 % Instagram, каждый 500-й удалён), сделка на клиента с историей стадий (90 000 событий), 4 000 заявок, 40 000 поисков за 30 дней, **1 000 000 сообщений** (50 на диалог, ответы бота и менеджеров, заметки о передаче). Медиана трёх прогонов после прогрева:

| Сценарий | Задача 2 (первый замер) | После задачи 3 |
| --- | --- | --- |
| Страница, месяц | 836 мс | 812 мс |
| Страница, квартал | 1 402 мс | 1 147 мс |
| Страница, год (свои даты, 366 дней) | 3 365 мс | 3 114 мс |
| Список «Оплаты», квартал | 34 мс | 34 мс |
| Список «Бот передал менеджеру», месяц | 61 мс | 56 мс |

- По запросам (год, тот же объём): ответы и передачи — ~2,2–2,7 с (окно по всем сообщениям года: чтение, сортировка ~1 млн строк, два прохода окна; варианты с одним проходом и группировкой — те же ~2,1 с), воронка — 492 мс → 75 мс (`HISTORY`), остальное — десятки мс. Месяц: ответы ~190 мс, итог двух периодов ~110 мс.
- Очередь «Нужно действие» (`TodayReader.queue('all')`, «ждут дольше часа») идёт параллельно со снимком страницы; на этом наборе её источник «Клиент ждёт» — ~640 мс (часть 103, проверка Instagram `CAME_AFTER_REPLY` по 50 сообщениям диалога) — он и задаёт время месяца (~0,8 с). Записан в «Переносы».
- План ответов квартала без `jit = off` и `work_mem` (EXPLAIN вне транзакции раздела) — с JIT и внешней сортировкой на диске (12,7 МБ), 900 мс на один запрос; в транзакции раздела JIT выключен, сортировки в памяти.
- Индекса и миграции нет: цель «1–2 с» выдерживается для недели, месяца и квартала; год — ~3 с.

## Выводы применения

- План применён один раз к `claude/determined-mendel-z48lat` от `main` `8a79375a`, задача за задачей: коммиты `2ee57f09` (задача 1), `c808135a` (2), `53ae344d` (3), `c32fab96` (4), `5c913f5e` (5). Повтор всего плана на `8a79375a` в отдельной копии (задачи 1–5, все шаги кода) — 25 файлов кода и тестов совпадают с веткой байт в байт. `check-plan.mjs` отмечает три блока «Файл», которые позже меняют «Правки» задач 3 и 5 (`analytics-sql.ts`, `analytics-reader.ts`, `analytics-blocks.tsx`) — так и задумано.
- При применении: блок `analytics-sql.ts` задачи 2 был без закрывающей ограды (применение записало в файл и следующий блок) — ограда добавлена, файлы задачи сняты и шаг применён заново; prettier переформатировал `analytics.ts`, `analytics.spec.ts`, `analytics-sql.ts`, `analytics-reader.ts`, `analytics-api.int-spec.ts` и семь файлов админки — блоки плана обновлены по файлам; в тесте API два исправления сценария (событие миграции G и I — на стадии `lead`, а не на текущей; смена режима ожидающих — за 5 минут до слова клиента: иначе очередь честно считает «Передан» с момента смены).
- Тесты: контракты — `analytics.spec.ts` 7; API (PostgreSQL 16 со стабом `uuidv7()`, `RETURNING old.mode` местно заменён подзапросом — в ветку не попал) — `analytics-api` 10, `analytics-speed` 1, вместе с `auth-guard`, `ai-handoff`, `ai-handoff-phone`, `today`, `today-speed` — `Test Files  7 passed (7)`, `Tests  114 passed (114)`; админка — `analytics-text.spec.ts` 5, `analytics-page.spec.tsx` 7, `app-layout.spec.tsx` 5; все тесты админки — `Test Files  114 passed (114)`, `Tests  1001 passed (1001)`.
- Конец части: `pnpm typecheck` — exit 0; `pnpm lint` — exit 0; `pnpm format:check` — exit 0; `pnpm test:unit` — `Test Files  505 passed (505)`, `Tests  5109 passed | 1 skipped (5110)`; `pnpm build` — exit 0; `bash scripts/e2e-smoke.sh` (временный PostgreSQL 16, порт 55438) — `migrate: "applied":122`, `admin served: 1`, `page: 200 text/html; charset=utf-8`, `api 404: 404 application/json; charset=utf-8`, `e2e exit: 0 5 passed`, `web exit: 0`, `error lines: 0`.
- Снимки `105-shots/` (собранная админка, `vite preview`, API и `/api/events` подменены в браузере, Chrome системы): `analytics-390.png` — переключатель периода на всю ширину, плитки по две, воронка с красным «самое большое падение», карточка на менеджера, спрос столбиком; `analytics-1280.png` — плитки итога в ряд, менеджеры по три, спрос по два; `analytics-hint-*.png` — подсказка «Оплаты»; `analytics-list-*.png` — окно «Оплаты»: имена-ссылки, время, суммы. Вбок страница не выходит (`sideways: 0` на 390 и 1280).

## С какой даты цифры достоверны

- Новые клиенты, заявки, ответы бота и менеджеров, передачи — с начала записи этих таблиц (сообщения и клиенты — с подключения каналов; удалённые клиенты не считаются).
- Обращения, брони, оплаты, воронка, причины отказа — с запуска CRM (миграция 0046, этап 8): старые сделки перенесены одним событием на тогдашней стадии. Страница показывает дату первого события, записанного самой CRM, и подпись, если период сравнения начинается раньше.
- «Где бот ничего не нашёл» — только последние 30 дней (поиски хранятся 30 дней; подпись, если период начинается раньше).

## Что не проверено

- Живые данные сервера (живых запросов нет): насколько цифры совпадают с ожиданиями владельца — после выкладки.
- PostgreSQL 18 — полный прогон делает CI; местно — 16.
- На телефоне — эмуляция Chrome 390 px, не настоящий телефон.
