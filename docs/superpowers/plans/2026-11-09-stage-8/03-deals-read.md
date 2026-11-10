# Этап 8, часть 3. Чтение сделок: список, счётчики, карточка, сохранённые фильтры — Implementation Plan

> **For agentic workers:** порядок работы — только `docs/superpowers/PROCESS.md`. План применяется автором один раз к рабочей ветке; эта ветка и сливается. Повторно план не применять.

**Основа — `main` `184f339` (часть 2 и часть 05l этапа 6 слиты; последняя миграция `0047`).** Рабочая ветка `stage-8-part-3`. **Миграции нет.** Текст написан по `stage-8-part-2` (`16a9ff6`), до слияния части 2; затем сверен с `main` `184f339`: из четырёх файлов задачи 1 изменился только `schema.ts` (поля отелей, часть 05l), таблиц CRM это не задело; `deals.ts`, `web.module.ts`, `lead-fixtures.ts` те же.

**Goal:** Менеджер получает по API список сделок с фильтрами, поиском, сортировкой и листанием курсором, счётчики по стадиям при тех же фильтрах, карточку сделки и свои сохранённые фильтры. Экранов и изменений сделок в этой части нет.

**Architecture:** Контракты — `packages/contracts/src/deals.ts`. `apps/api/src/deals/deals-reader.ts` (`DealsReader`) — один набор условий фильтра для списка и счётчиков (поэтому они не расходятся), таблица сортировок белого списка: выражение, направление, текст курсора и обратное чтение. Курсор — `<sort>_<значение>_<id>`, без `OFFSET`. `deal-card-reader.ts` (`DealCardReader`) собирает карточку поверх строки списка. `deal-filters-store.ts` — фильтры своего менеджера. Контроллеры `deals.controller.ts` и `deal-filters.controller.ts`, модуль `DealsAdminModule` только в web. Запись сделок — часть 4.

**Tech Stack:** TypeScript 6, Drizzle ORM 0.45, PostgreSQL 18, Vitest 5, zod 4. Новых зависимостей и переменных окружения нет.

**Spec:** `docs/superpowers/specs/2026-11-09-crm-funnel-design.md` — разделы 4.2, 7, 7.1, 8.3, 10, 11.2, 12, 14; карта: `docs/superpowers/plans/2026-11-09-stage-8/README.md`, строка 3 раздела 4, раздел 3г.

**Откуда взят код плана.** Текст написан сразу с полным кодом; код отдельно не собирался. Затем план применён один раз (`apply-step.mjs`), коммит на задачу; числа и падения ниже — из этого прогона.

**Решения части** (спецификация их не задаёт):

| Что | Значение | Почему |
| --- | --- | --- |
| Направление сортировки | Одно на сортировку, параметра нет: `moved` и `created` — новые сверху, `silent` — дольше всех молчит сверху, `stage` — по порядку воронки (`lost` последней), `tripFrom` — ближние сверху, `amount` — большие сверху; пустые значения — всегда в конце | Раздел 7.1 называет только белый список; один вид порядка на столбец проще и не требует курсора на направление |
| Формат курсора | `<sort>_<значение>_<id>`; значение пустого поля — `null`; `tripFrom` — номер дня от 1970 года, сумма — как в базе текстом, время — микросекунды | Курсор по `(значение, id)` раздела 12; номер дня не даёт поддельной дате дойти до ошибки 500 |
| Курсор другой сортировки | 400 | Иначе значение прочиталось бы как другой тип |
| `stages` в адресе | Ключ повторяется: `stages=lead&stages=booked` (`stages[]` в разделе 7.1 — запись списка, а не имя ключа) | Так читает разборщик Fastify; лишнего разбора нет |
| Что считать движением и молчанием | Движение — выражение раздела 6, по диалогу сделки (`deals.conversation_id`). Молчание — `coalesce(last_customer_message_at, conversations.created_at)` | Диалог сделки — тот, куда клиент писал последним (5.5); диалог без сообщения клиента молчит с момента создания |
| `channel`, `moved`, `silent` | По диалогу сделки | Столбец таблицы — тот же диалог |
| `tripMonth` | `coalesce(trip_from, trip_to) < начало следующего месяца` и `coalesce(trip_to, trip_from) >= начало месяца` | Пересечение с окном; менеджер в части 4 может задать только одну дату |
| Номер в поиске | `q` без пробелов, `+`, скобок и дефисов состоит только из цифр — ищем по номеру этими цифрами | Менеджер вставляет номер как записан: `+996 555 12-34-56` |
| Стёртые клиенты | В списке и счётчиках остаются, `customer.erasedAt` заполнено | Раздел 11.1: сделки остаются для учёта; панель покажет «Удалённый клиент». Поиском не находятся — имён и номера нет |
| Заметки в карточке | Все заметки клиента (последние 100, новые сверху), у каждой `dealId` | Раздел 4.2: заметка принадлежит клиенту; вернувшемуся клиенту нужны прежние заметки |
| «Последнее действие» | Последняя строка `deal_events` (вид, кто, когда); отдельным запросом только для строк страницы, внутри `GET /deals` — отдельного маршрута нет | Раздел 8.3; в разделе 7 маршрута нет |
| Неизвестные параметры адреса | Игнорируются; счётчики игнорируют `stages`, `sort`, `before` | Как `LeadsQuerySchema`; панель шлёт счётчикам тот же адрес, что и списку |
| Сохранённый фильтр | Строгий объект: лишний ключ — 400, в том числе `q`. `sort` не входит | Раздел 4.2; строгость — чтобы личные данные нельзя было протащить лишним ключом |
| Лимит сохранённых фильтров | Строка менеджера `FOR NO KEY UPDATE` на счёт и вставку | Иначе 25 одновременных запросов обошли бы лимит 20; блокировка внешним ключам не мешает |
| Чужой фильтр при удалении | 404 | Менеджер не узнаёт, что такой id есть |
| «Мои и ничьи» | Значение `assignee=mine_or_none`; на уровне API значения по умолчанию нет, панель в части 5 берёт его умолчанием | Решение владельца (вопрос 11 карты): вид по умолчанию — мои и ничьи |
| Готовые фильтры | Константы панели, часть 5 | Строк не занимают (раздел 4.2), серверу не нужны |
| Запрет NUL в тексте фильтров | 400 | PostgreSQL отвергает `\0` — иначе 500 |

**Отступления при применении:** линтер: `idPipe` в обоих контроллерах экспортирован, как в `ai/shown-offers.controller.ts` (`no-useless-assignment` не видит использования в параметре-декораторе, если он один в файле); убрано лишнее приведение `row.filter as SavedDealFilter`. Форматирование Prettier: блоки кода плана заменены отформатированными файлами, поведение не менялось. Перед применением добавлено значение `assignee=mine_or_none` (решение владельца).

**Часть готова, когда** задачи закоммичены, `pnpm check` — код 0 (или разобранные известные падения под нагрузкой), `check-files.mjs` — 0 расхождений, замер задачи 5 записан.

## Global Constraints

1. Файлы `apps/api/src/ai/**`, `channels/message-sender.ts`, `channels/outgoing-messages.ts`, `conversations/conversations-store.ts` не меняются.
2. В журнал — только id, коды и числа. Строка `q` в журнал не попадает: журнал не пишет строку запроса (`logging/logger.ts`).
3. `q` никогда не сохраняется.
4. Ошибки чтения — через `withoutCustomerData`.

## Review Focus

1. **Курсор** (задача 2): без дыр и повторов при равных значениях, пустых значениях и в пределах одной миллисекунды, по каждой из шести сортировок.
2. **Условия фильтра** (задача 2): один набор на список и счётчики; поиск экранирует `%`, `_`, `\`; нет ошибок 500 на краях (`0000-01`, поддельный курсор, NUL).
3. **Индексы** (задача 5): литеральное условие `DEAL_IS_OPEN` — планировщик видит частичные индексы; цели раздела 12.
4. **Доступ** (задача 4): 401 без сессии; чужие фильтры не видны и не удаляются; лимит не обходится параллельно.
5. **Личные данные** (задача 3): карточка стёртого клиента без имён; в ответе заявки нет имени и номера.

**Сколько тестов проходит после каждой задачи.** До части — `Tests  3918`, `Test Files  414` (первый полный прогон этой части, минус её 11 новых тестов и 1 файл; отдельно основа не прогонялась). `load` 4–5, машина не засыпала (`pmset -g log`). Зелёного полного прогона нет: в каждом падали только тесты из известного списка; `samo-prices` и остальные проходили отдельно. Шаг сборки внутри `check` из-за падения тестов не выполнялся, `pnpm build` запускался отдельно после каждой задачи — код 0.

| После задачи | `Tests` и `Test Files` |
| --- | --- |
| 1 | `Tests  3929` (`3928 passed`, `1 failed` — `samo-prices.spec.ts › a large answer`; отдельно `60 passed`), `Test Files  415`; типы, линтер, формат прошли; `pnpm build` — 0 |
| 2 | `Tests  3957` (`3955 passed`, `2 failed` — `samo-prices` и `search-page.spec.tsx › reads further pages of the offers`; отдельно вместе `79 passed`), `Test Files  416`; `pnpm build` — 0 |
| 3 | `Tests  3969` (`3948 passed`, `21 failed`), `Test Files  417` (`5 failed`): 16 в `message-sender.int-spec.ts`, 2 в `channel-pipeline.int-spec.ts`, 1 в `waha-pipeline.int-spec.ts`, 1 в `settings-page.spec.tsx`, 1 — `samo-prices`; все 5 файлов отдельно (`--maxWorkers=2`) — `Tests  103 passed (103)`; часть не трогает эти файлы; `pnpm build` — 0 |
| 4 | Первый запуск остановился на формате (`deal-filters-store.ts` после правки линтера), исправлено. Затем `Tests  3982` (`3981 passed`, `1 failed` — `samo-prices`; отдельно `60 passed`), `Test Files  418`; `pnpm build` — 0 |
| 5 | `Tests  3983` (`3981 passed`, `2 failed` — `waha-pipeline.int-spec.ts › answers in the order of a person` и `samo-prices`; отдельно вместе `64 passed`), `Test Files  419`; `pnpm build` — 0; `git diff main` по путям AI — 0 строк |

Таблица и вывод `13 failed (13)` в шаге 2 задачи 4 — числа первого применения. Исправление проверки (`fd25d84`) добавило по одному тесту в `deals-reader.int-spec.ts` (28 → 29) и `deals-api.int-spec.ts` (13 → 14); итог ветки по расчёту — `Tests  3985`, `Test Files  419`.

---
### Task 1: Контракты чтения

**Files:**
- Modify: `packages/contracts/src/deals.ts`
- Create: `packages/contracts/src/deals-read.spec.ts`

- [ ] **Step 1: Убедиться, что основа — та, на которой написан план**

```bash
while read -r hash file; do [ "$(git hash-object "$file")" = "$hash" ] || echo "ОТЛИЧАЕТСЯ: $file"; done <<'EOF2'
2e93f92f6bf750f7b47bc09e7f973091bb6e0e78 packages/contracts/src/deals.ts
711fed158ec2f7c6e5a13028f4c21d72fb5c48ee apps/api/src/web.module.ts
bf083fc2cf3b6503cbd9ea35e2b31b91dd520bcd apps/api/src/db/schema.ts
2de73c6b90ef871490971b81289d69ec60d7cba1 apps/api/test/support/lead-fixtures.ts
EOF2
echo checked
```

Expected: одна строка `checked`, ни одной `ОТЛИЧАЕТСЯ`.

- [ ] **Step 2: Написать падающие тесты**

Создайте `packages/contracts/src/deals-read.spec.ts`:

```ts
import { describe, expect, it } from 'vitest';
import {
  DEAL_ALL_STAGES,
  DEAL_FILTER_DAYS_MAX,
  DEAL_FILTER_NAME_MAX,
  DEAL_SORTS,
  DealCountsQuerySchema,
  DealFilterCreateSchema,
  DealsCursorSchema,
  DealsQuerySchema,
  DEALS_SEARCH_MAX,
  SavedDealFilterSchema,
} from './deals.js';

const ID = '01923d4e-0000-7000-8000-000000000000';

describe('the reading of the deals', () => {
  it('opens on the open deals by the last move', () => {
    expect(DealsQuerySchema.parse({})).toEqual({ view: 'open', sort: 'moved' });
  });

  it('takes one stage or several, and only the known ones', () => {
    expect(DealsQuerySchema.parse({ stages: 'lead' }).stages).toEqual(['lead']);
    expect(DealsQuerySchema.parse({ stages: ['lead', 'lost'] }).stages).toEqual(['lead', 'lost']);
    expect(DealsQuerySchema.safeParse({ stages: 'won' }).success).toBe(false);
    expect(DealsQuerySchema.safeParse({ stages: [] }).success).toBe(false);
    expect(DEAL_ALL_STAGES).toContain('lost');
  });

  it('reads who holds a deal: me, nobody, either, or an id in lower case', () => {
    expect(DealsQuerySchema.parse({}).assignee).toBeUndefined();
    expect(DealsQuerySchema.parse({ assignee: 'mine_or_none' }).assignee).toBe('mine_or_none');
    expect(DealsQuerySchema.parse({ assignee: 'me' }).assignee).toBe('me');
    expect(DealsQuerySchema.parse({ assignee: 'none' }).assignee).toBe('none');
    expect(DealsQuerySchema.parse({ assignee: ID.toUpperCase() }).assignee).toBe(ID);
    expect(DealsQuerySchema.safeParse({ assignee: 'someone' }).success).toBe(false);
  });

  it('takes a month of a real year', () => {
    expect(DealsQuerySchema.parse({ tripMonth: '2027-03' }).tripMonth).toBe('2027-03');
    for (const wrong of ['2027-13', '2027-00', '0000-01', '2027-3', '2027']) {
      expect(DealsQuerySchema.safeParse({ tripMonth: wrong }).success).toBe(false);
    }
  });

  it('reads the days from the address and bounds them', () => {
    expect(DealsQuerySchema.parse({ minSilentDays: '3' }).minSilentDays).toBe(3);
    expect(DealsQuerySchema.parse({ minIdleDays: 0 }).minIdleDays).toBe(0);
    for (const wrong of ['-1', '1.5', 'x', String(DEAL_FILTER_DAYS_MAX + 1)]) {
      expect(DealsQuerySchema.safeParse({ minSilentDays: wrong }).success).toBe(false);
      expect(DealsQuerySchema.safeParse({ minIdleDays: wrong }).success).toBe(false);
    }
  });

  it('trims what a manager typed, lowers a tag, and refuses NUL and what is too long', () => {
    expect(DealsQuerySchema.parse({ q: '  Айгуль ', tag: ' VIP ' })).toMatchObject({
      q: 'Айгуль',
      tag: 'vip',
    });
    for (const field of ['q', 'destination', 'tag'] as const) {
      expect(DealsQuerySchema.safeParse({ [field]: '   ' }).success).toBe(false);
      expect(DealsQuerySchema.safeParse({ [field]: 'a\0b' }).success).toBe(false);
    }
    expect(DealsQuerySchema.safeParse({ q: 'x'.repeat(DEALS_SEARCH_MAX) }).success).toBe(true);
    expect(DealsQuerySchema.safeParse({ q: 'x'.repeat(DEALS_SEARCH_MAX + 1) }).success).toBe(false);
  });

  it('takes the cursor each order writes and refuses the rest', () => {
    const good = [
      `moved_1731234567000000_${ID}`,
      `silent_1_${ID}`,
      `created_1_${ID}`,
      `stage_10_${ID}`,
      `tripFrom_20500_${ID}`,
      `tripFrom_-5_${ID}`,
      `tripFrom_null_${ID}`,
      `amount_1000.50_${ID}`,
      `amount_null_${ID}`,
    ];
    for (const cursor of good) expect(DealsCursorSchema.safeParse(cursor).success).toBe(true);
    for (const wrong of [
      `1731234567000000_${ID}`,
      `moved_null_${ID}`,
      `moved_x_${ID}`,
      `stage_null_${ID}`,
      `tripFrom_2027-03-01_${ID}`,
      `amount_-1_${ID}`,
      `amount_1.555_${ID}`,
      `price_1_${ID}`,
      `moved_1_${ID.toUpperCase()}`,
      `moved_1_not-an-id`,
    ]) {
      expect(DealsCursorSchema.safeParse(wrong).success).toBe(false);
    }
    expect(DEAL_SORTS).toHaveLength(6);
  });

  it('refuses a cursor of another order', () => {
    expect(DealsQuerySchema.safeParse({ before: `moved_1_${ID}` }).success).toBe(true);
    expect(DealsQuerySchema.safeParse({ sort: 'amount', before: `moved_1_${ID}` }).success).toBe(
      false,
    );
    expect(DealsQuerySchema.safeParse({ sort: 'amount', before: `amount_1_${ID}` }).success).toBe(
      true,
    );
  });

  it('counts under the filters of the list, without the stage, the order and the page', () => {
    expect(
      DealCountsQuerySchema.parse({
        view: 'all',
        stages: ['lead'],
        sort: 'amount',
        before: 'whatever',
      }),
    ).toEqual({ view: 'all' });
  });

  it('never keeps the search in a saved filter', () => {
    expect(SavedDealFilterSchema.parse({ stages: ['lead'], minSilentDays: 3 })).toEqual({
      stages: ['lead'],
      minSilentDays: 3,
    });
    expect(SavedDealFilterSchema.parse({})).toEqual({});
    expect(SavedDealFilterSchema.safeParse({ q: 'Айгуль' }).success).toBe(false);
    expect(SavedDealFilterSchema.safeParse({ sort: 'moved' }).success).toBe(false);
    expect(SavedDealFilterSchema.safeParse({ phone: '996555123456' }).success).toBe(false);
  });

  it('reads a new saved filter, its name trimmed', () => {
    expect(DealFilterCreateSchema.parse({ name: ' Мои ', filter: { view: 'open' } })).toEqual({
      name: 'Мои',
      filter: { view: 'open' },
    });
    for (const wrong of [
      { filter: {} },
      { name: 'x' },
      { name: '   ', filter: {} },
      { name: 'x'.repeat(DEAL_FILTER_NAME_MAX + 1), filter: {} },
      { name: 'a\0', filter: {} },
      { name: 'x', filter: {}, extra: 1 },
    ]) {
      expect(DealFilterCreateSchema.safeParse(wrong).success).toBe(false);
    }
  });
});
```

- [ ] **Step 3: Убедиться, что тесты падают**

Run: `pnpm vitest run packages/contracts/src/deals-read.spec.ts`

Expected: FAIL — `DealsQuerySchema` и другие не экспортированы. Настоящий вывод: `Test Files  1 failed (1)`, `Tests  11 failed (11)`.

- [ ] **Step 4: Контракты**

Замените содержимое `packages/contracts/src/deals.ts`:

```ts
import * as z from 'zod';
import { CONVERSATION_CHANNELS, CONVERSATION_STATUSES } from './conversations.js';
import { LEAD_STATUSES } from './leads.js';

/*
 * The deals of the CRM (stage 8; the spec of the CRM, sections 3, 4 and 7): one way of a customer
 * from the first message to the trip. The lists of values are the API's tables' own (a test checks
 * that the two agree).
 */

/** The way of a deal, in order. `lost` stands outside it. */
export const DEAL_STAGES = [
  'new_contact',
  'discovery',
  'offers_shown',
  'tour_chosen',
  'lead',
  'booked',
  'paid',
  'in_trip',
  'returned',
] as const;
/** Every value of `deals.stage`. */
export const DEAL_ALL_STAGES = [...DEAL_STAGES, 'lost'] as const;
export type DealStage = (typeof DEAL_ALL_STAGES)[number];
/** The stages of a closed deal; every other is open. */
export const DEAL_CLOSED_STAGES = ['returned', 'lost'] as const;

/** Who set the current stage: the job `deal.sweep`, or a manager. */
export const DEAL_STAGE_SOURCES = ['auto', 'manager'] as const;
export type DealStageSource = (typeof DEAL_STAGE_SOURCES)[number];

/** The reasons a manager chooses from when a deal is lost; `other` needs a comment. */
export const DEAL_LOST_REASONS = [
  'expensive',
  'wrong_dates',
  'competitor',
  'silent',
  'other',
] as const;
/** The reasons only the system writes: never offered to a manager. */
export const DEAL_SERVICE_LOST_REASONS = ['customer_erased', 'merged'] as const;
/** Every value of `deals.lost_reason`. */
export const DEAL_ALL_LOST_REASONS = [...DEAL_LOST_REASONS, ...DEAL_SERVICE_LOST_REASONS] as const;
export type DealLostReason = (typeof DEAL_ALL_LOST_REASONS)[number];

export const DEAL_EVENT_KINDS = [
  'created',
  'stage',
  'assigned',
  'details',
  'lost',
  'reopened',
  'comment',
] as const;
export type DealEventKind = (typeof DEAL_EVENT_KINDS)[number];
export const DEAL_EVENT_ACTORS = ['auto', 'manager'] as const;
export type DealEventActor = (typeof DEAL_EVENT_ACTORS)[number];
/** Why a stage moved: a code, never a text of the customer. */
export const DEAL_EVENT_FACTS = [
  'customer_message',
  'ai_or_manager_reply',
  'offers_shown',
  'offer_chosen',
  'lead_created',
  'lead_status',
  'migration',
] as const;
export type DealEventFact = (typeof DEAL_EVENT_FACTS)[number];

/** Where a customer came from; empty — not known. */
export const CUSTOMER_SOURCES = [
  'ad',
  'referral',
  'instagram',
  'whatsapp',
  'repeat',
  'other',
] as const;
export type CustomerSource = (typeof CUSTOMER_SOURCES)[number];

export const DEAL_DESTINATION_MAX = 100;
export const DEAL_COMMENT_MAX = 2_000;
export const CUSTOMER_NOTE_MAX = 2_000;
export const CUSTOMER_SOURCE_NOTE_MAX = 200;
export const CUSTOMER_TAG_MAX = 40;
/** Tags of one customer: checked by the API. */
export const CUSTOMER_TAGS_MAX = 20;
export const DEAL_FILTER_NAME_MAX = 60;
/** Saved filters of one manager: checked by the API. */
export const DEAL_FILTERS_MAX = 20;

/** Deals on a page of the list. */
export const DEALS_PAGE_SIZE = 50;
/** The latest entries of a deal's history its card shows. */
export const DEAL_EVENTS_MAX = 100;
/** The latest notes of the customer the card of a deal shows. */
export const DEAL_NOTES_MAX = 100;
/** The longest search text. */
export const DEALS_SEARCH_MAX = 100;
/** The largest `minSilentDays` and `minIdleDays`: ten years. */
export const DEAL_FILTER_DAYS_MAX = 3_650;

/** Which deals the list shows: `open` is every stage but `returned` and `lost`. */
export const DEAL_VIEWS = ['open', 'closed', 'all'] as const;
export type DealView = (typeof DEAL_VIEWS)[number];

/**
 * The orders of the list, each one way (the spec of the CRM, section 7.1): `moved` and `created`
 * newest first, `silent` the longest silent first, `stage` by the way of a deal with `lost` last,
 * `tripFrom` the nearest first, `amount` the largest first and in its own currency. Empty values
 * come last.
 */
export const DEAL_SORTS = ['moved', 'silent', 'stage', 'tripFrom', 'amount', 'created'] as const;
export type DealSort = (typeof DEAL_SORTS)[number];

const Iso = z.iso.datetime({ offset: true });
const ManagerRefSchema = z.object({ id: z.uuid(), name: z.string() });

/** Text a manager typed: trimmed, and never NUL, which PostgreSQL refuses (a 500 otherwise). */
const typed = (max: number) =>
  z
    .string()
    .trim()
    .min(1)
    .max(max)
    .refine((text) => !text.includes('\0'), { message: 'NUL is not allowed' });

const CURSOR_ID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
/** What a cursor holds for each order: microseconds, a rank, a day from 1970, a sum or nothing. */
const CURSOR_VALUES: Record<DealSort, string> = {
  moved: '\\d{1,18}',
  silent: '\\d{1,18}',
  created: '\\d{1,18}',
  stage: '\\d{1,2}',
  tripFrom: '-?\\d{1,6}|null',
  amount: '\\d{1,10}(?:\\.\\d{1,2})?|null',
};

/** The paging of the list: `<sort>_<value>_<id>`, the value as the database orders it. */
export const DealsCursorSchema = z
  .string()
  .regex(
    new RegExp(
      `^(?:${DEAL_SORTS.map((sort) => `${sort}_(?:${CURSOR_VALUES[sort]})`).join('|')})_${CURSOR_ID}$`,
    ),
  );

/** One stage from the address (`stages=lead`), several (`stages=lead&stages=booked`), or a list. */
const StagesSchema = z.preprocess(
  (value) => (typeof value === 'string' ? [value] : value),
  z.array(z.enum(DEAL_ALL_STAGES)).min(1).max(DEAL_ALL_STAGES.length),
);

/** A count of days from the address or a saved filter. */
const FilterDaysSchema = z.coerce.number().int().min(0).max(DEAL_FILTER_DAYS_MAX);

/** The filters of the list a manager may also save: everything but the search. */
const DEAL_FILTER_FIELDS = {
  view: z.enum(DEAL_VIEWS).optional(),
  stages: StagesSchema.optional(),
  /** `me` — the manager asking; `none` — nobody's; `mine_or_none` — either; or a manager's id. */
  assignee: z
    .union([z.enum(['me', 'none', 'mine_or_none']), z.uuid().transform((id) => id.toLowerCase())])
    .optional(),
  channel: z.enum(CONVERSATION_CHANNELS).optional(),
  destination: typed(DEAL_DESTINATION_MAX).optional(),
  /** `YYYY-MM`: deals whose window of dates meets the month. */
  tripMonth: z
    .string()
    .regex(/^[1-9]\d{3}-(?:0[1-9]|1[0-2])$/)
    .optional(),
  minSilentDays: FilterDaysSchema.optional(),
  minIdleDays: FilterDaysSchema.optional(),
  tag: typed(CUSTOMER_TAG_MAX).toLowerCase().optional(),
  source: z.enum(CUSTOMER_SOURCES).optional(),
};

/** The filters of the list (section 7.1). `q` — names and number; only digits — the number. */
export const DealsFilterSchema = z.object({
  ...DEAL_FILTER_FIELDS,
  view: z.enum(DEAL_VIEWS).default('open'),
  q: typed(DEALS_SEARCH_MAX).optional(),
});
export type DealsFilter = z.infer<typeof DealsFilterSchema>;

/** Query of `GET /api/deals`: the filters, the order and the page. */
export const DealsQuerySchema = DealsFilterSchema.extend({
  sort: z.enum(DEAL_SORTS).default('moved'),
  before: DealsCursorSchema.optional(),
}).refine((query) => query.before === undefined || query.before.startsWith(`${query.sort}_`), {
  path: ['before'],
  message: 'The cursor is of another order',
});
export type DealsQuery = z.infer<typeof DealsQuerySchema>;

/** Query of `GET /api/deals/counts`: the filters of the list without the stage. */
export const DealCountsQuerySchema = DealsFilterSchema.omit({ stages: true });
export type DealCountsQuery = z.infer<typeof DealCountsQuerySchema>;

/** The customer of a deal: the same fields as a conversation has. */
export const DealCustomerSchema = z.object({
  id: z.uuid(),
  name: z.string().nullable(),
  manualName: z.string().nullable(),
  phone: z.string().nullable(),
  contactName: z.string().nullable(),
  whatsappName: z.string().nullable(),
  avatarUrl: z.string().nullable(),
  /** Set: the panel shows «Удалённый клиент»; the names and the number are gone. */
  erasedAt: Iso.nullable(),
});

/** The latest entry of a deal's history. */
export const DealLastActionSchema = z.object({
  kind: z.enum(DEAL_EVENT_KINDS),
  actor: z.enum(DEAL_EVENT_ACTORS),
  /** Null for the job and the system (the job names the manager it assigned). */
  manager: ManagerRefSchema.nullable(),
  at: Iso,
});

/** A deal as the table of the «Сделки» section shows it. */
export const DealSummarySchema = z.object({
  id: z.uuid(),
  customer: DealCustomerSchema,
  conversationId: z.uuid(),
  channel: z.enum(CONVERSATION_CHANNELS),
  stage: z.enum(DEAL_ALL_STAGES),
  stageSource: z.enum(DEAL_STAGE_SOURCES),
  stageChangedAt: Iso,
  destination: z.string().nullable(),
  tripFrom: z.iso.date().nullable(),
  tripTo: z.iso.date().nullable(),
  amount: z.number().nullable(),
  currency: z.string().nullable(),
  paymentDueOn: z.iso.date().nullable(),
  lostReason: z.enum(DEAL_ALL_LOST_REASONS).nullable(),
  assignedManager: ManagerRefSchema.nullable(),
  /** The last move: of the stage, of a manager, or a message of the deal's conversation. */
  movedAt: Iso,
  lastCustomerMessageAt: Iso.nullable(),
  closedAt: Iso.nullable(),
  createdAt: Iso,
  lastAction: DealLastActionSchema.nullable(),
});
export type DealSummary = z.infer<typeof DealSummarySchema>;

/** Response of `GET /api/deals`. */
export const DealsResponseSchema = z.object({
  deals: z.array(DealSummarySchema),
  /** Pass as `before` with the same `sort` for the next page; null when there is none. */
  nextBefore: DealsCursorSchema.nullable(),
});
export type DealsResponse = z.infer<typeof DealsResponseSchema>;

/** Response of `GET /api/deals/counts`: every stage, zero when none. */
export const DealCountsSchema = z.object({
  counts: z.record(z.enum(DEAL_ALL_STAGES), z.int().min(0)),
  total: z.int().min(0),
});
export type DealCounts = z.infer<typeof DealCountsSchema>;

/** One entry of a deal's history. `fact` is a code; `comment` is a manager's. */
export const DealEventViewSchema = z.object({
  id: z.uuid(),
  at: Iso,
  kind: z.enum(DEAL_EVENT_KINDS),
  actor: z.enum(DEAL_EVENT_ACTORS),
  manager: ManagerRefSchema.nullable(),
  fromStage: z.enum(DEAL_ALL_STAGES).nullable(),
  toStage: z.enum(DEAL_ALL_STAGES).nullable(),
  fact: z.enum(DEAL_EVENT_FACTS).nullable(),
  comment: z.string().nullable(),
});
export type DealEventView = z.infer<typeof DealEventViewSchema>;

/** A note of the customer; `dealId` — the deal it was written on, when it was. */
export const DealNoteViewSchema = z.object({
  id: z.uuid(),
  dealId: z.uuid().nullable(),
  manager: ManagerRefSchema.nullable(),
  text: z.string(),
  createdAt: Iso,
});
export type DealNoteView = z.infer<typeof DealNoteViewSchema>;

/** A lead of the deal, shortly: the rest is in its own card. */
export const DealLeadViewSchema = z.object({
  id: z.uuid(),
  status: z.enum(LEAD_STATUSES),
  hotel: z.string(),
  resort: z.string(),
  checkIn: z.iso.date(),
  nights: z.int(),
  /** The price of the recheck, or of the search without one. */
  price: z.number(),
  currency: z.string(),
  createdAt: Iso,
});
export type DealLeadView = z.infer<typeof DealLeadViewSchema>;

/** Response of `GET /api/deals/:id`: the card of a deal. */
export const DealCardSchema = DealSummarySchema.extend({
  previousDealId: z.uuid().nullable(),
  touchedAt: Iso,
  detailsByManager: z.boolean(),
  lostComment: z.string().nullable(),
  lostFromStage: z.enum(DEAL_STAGES).nullable(),
  /** Every conversation of the customer. */
  conversations: z.array(
    z.object({
      id: z.uuid(),
      channel: z.enum(CONVERSATION_CHANNELS),
      status: z.enum(CONVERSATION_STATUSES),
    }),
  ),
  /** The newest paid lead, else the newest not cancelled; null when there is none. */
  mainLeadId: z.uuid().nullable(),
  /** The leads of the deal, newest first. */
  leads: z.array(DealLeadViewSchema),
  /** The latest DEAL_NOTES_MAX notes of the customer, newest first. */
  notes: z.array(DealNoteViewSchema),
  /** The latest DEAL_EVENTS_MAX entries, oldest first. */
  events: z.array(DealEventViewSchema),
});
export type DealCard = z.infer<typeof DealCardSchema>;

/**
 * What a saved filter holds: the filters of the list, never the search — it may be a name or a
 * number, and an erasure does not reach saved filters (section 4.2). A key it does not know is
 * refused, so nothing else can be stored in its place.
 */
export const SavedDealFilterSchema = z.strictObject(DEAL_FILTER_FIELDS);
export type SavedDealFilter = z.infer<typeof SavedDealFilterSchema>;

/** Body of `POST /api/deal-filters`. */
export const DealFilterCreateSchema = z.strictObject({
  name: typed(DEAL_FILTER_NAME_MAX),
  filter: SavedDealFilterSchema,
});
export type DealFilterCreate = z.infer<typeof DealFilterCreateSchema>;

/** A saved filter of the manager. */
export const DealFilterViewSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  filter: SavedDealFilterSchema,
  createdAt: Iso,
});
export type DealFilterView = z.infer<typeof DealFilterViewSchema>;

/** Response of `GET /api/deal-filters`. */
export const DealFiltersResponseSchema = z.object({ filters: z.array(DealFilterViewSchema) });
export type DealFiltersResponse = z.infer<typeof DealFiltersResponseSchema>;

export const DealFilterErrorCode = {
  /** 404: no such saved filter of this manager. */
  notFound: 'DEAL_FILTER_NOT_FOUND',
  /** 409: the manager already has a filter of this name. */
  nameTaken: 'DEAL_FILTER_NAME_TAKEN',
  /** 409: the manager has DEAL_FILTERS_MAX filters. */
  limitReached: 'DEAL_FILTERS_LIMIT_REACHED',
} as const;

export const DealErrorCode = {
  /** 404: no such deal. */
  notFound: 'DEAL_NOT_FOUND',
} as const;
```

- [ ] **Step 5: Убедиться, что тесты проходят**

Run: `pnpm vitest run packages/contracts/src/deals-read.spec.ts packages/contracts/src/deals.spec.ts`

Expected: PASS. Настоящий вывод: `Tests  14 passed (14)` (оба файла).

- [ ] **Step 6: Прогнать все проверки**

Run: `pnpm check`

Expected: код 0. Настоящий результат — код 1 из-за известных падений под нагрузкой, см. таблицу после задачи 1 в начале плана.

- [ ] **Step 7: Коммит**

```bash
git add packages/contracts/src/deals.ts packages/contracts/src/deals-read.spec.ts
git commit -m "feat(crm): the contracts of reading deals: filters, orders, cursor, card, saved filters

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---
### Task 2: Список и счётчики

**Files:**
- Create: `apps/api/src/deals/deals-reader.ts`, `apps/api/test/deals-reader.int-spec.ts`

- [ ] **Step 1: Написать падающие тесты**

Создайте `apps/api/test/deals-reader.int-spec.ts`:

```ts
import {
  DEAL_ALL_STAGES,
  DEAL_SORTS,
  DEAL_STAGES,
  DealCountsQuerySchema,
  DEALS_PAGE_SIZE,
  type DealSort,
  DealsQuerySchema,
  type DealStage,
} from '@amin/contracts';
import { sql } from 'drizzle-orm';
import pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it } from 'vitest';
import { createDb, type Db } from '../src/db/client.js';
import { runMigrations } from '../src/db/migrate.js';
import {
  conversations,
  customers,
  customerTags,
  dealEvents,
  deals,
  managers,
  type NewDeal,
} from '../src/db/schema.js';
import { DealsReader } from '../src/deals/deals-reader.js';
import { createDatabase, dropDatabase } from './support/db-admin.js';

const NOW = Date.now();
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const ago = (ms: number) => new Date(NOW - ms);
/** Older than anything a test sets on purpose. */
const LONG_AGO = ago(400 * DAY);

const LOST: Partial<NewDeal> = {
  stage: 'lost',
  lostReason: 'other',
  lostFromStage: 'lead',
  closedAt: LONG_AGO,
};

interface Seed {
  customer?: Partial<typeof customers.$inferInsert>;
  conversation?: Partial<typeof conversations.$inferInsert>;
  deal?: Partial<NewDeal>;
}

/**
 * The list and the counters of the deals (stage 8, part 3), in a database of their own: the numbers
 * must not include the deals of other test files.
 */
describe('the reading of the deals', () => {
  let databaseName: string;
  let pool: pg.Pool;
  let db: Db;
  let reader: DealsReader;
  let me: string;
  let other: string;

  const newManager = async (name: string) => {
    const [row] = await db
      .insert(managers)
      .values({
        email: `${name}@example.com`,
        name,
        passwordHash: 'x',
        role: 'manager',
      })
      .returning({ id: managers.id });
    return row!.id;
  };

  const newDeal = async (seed: Seed = {}) => {
    const [customer] = await db
      .insert(customers)
      .values({ name: null, ...seed.customer })
      .returning({ id: customers.id });
    const [conversation] = await db
      .insert(conversations)
      .values({
        customerId: customer!.id,
        channel: 'whatsapp',
        mode: 'ai',
        lastMessageAt: LONG_AGO,
        lastCustomerMessageAt: LONG_AGO,
        ...seed.conversation,
      })
      .returning({ id: conversations.id });
    const [deal] = await db
      .insert(deals)
      .values({
        customerId: customer!.id,
        conversationId: conversation!.id,
        stage: 'new_contact',
        stageChangedAt: LONG_AGO,
        touchedAt: LONG_AGO,
        factsSince: LONG_AGO,
        createdAt: LONG_AGO,
        ...seed.deal,
      })
      .returning({ id: deals.id });
    return { id: deal!.id, customerId: customer!.id, conversationId: conversation!.id };
  };

  const list = (raw: Record<string, unknown> = {}) => reader.list(DealsQuerySchema.parse(raw), me);
  const ids = async (raw: Record<string, unknown> = {}) =>
    (await list(raw)).deals.map((deal) => deal.id);

  beforeAll(async () => {
    const database = await createDatabase(inject('adminUrl'), 'amin_migrate');
    databaseName = database.name;
    await runMigrations(database.url);
    pool = new pg.Pool({ connectionString: database.url, max: 4 });
    db = createDb(pool);
    reader = new DealsReader(db);
    me = await newManager('me');
    other = await newManager('other');
  }, 60_000);

  beforeEach(async () => {
    await db.execute(sql`TRUNCATE customers CASCADE`);
  });

  afterAll(async () => {
    await pool.end();
    await dropDatabase(inject('adminUrl'), databaseName);
  });

  describe('which deals it shows', () => {
    it('shows the open deals by the last move, newest first, whatever moved them', async () => {
      const byMessage = await newDeal({ conversation: { lastMessageAt: ago(3 * HOUR) } });
      const byStage = await newDeal({ deal: { stageChangedAt: ago(HOUR) } });
      const byManager = await newDeal({ deal: { touchedAt: ago(2 * HOUR) } });
      await newDeal({ deal: LOST });

      const { deals: rows, nextBefore } = await list();

      expect(rows.map((row) => row.id)).toEqual([byStage.id, byManager.id, byMessage.id]);
      expect(rows[0]!.movedAt).toBe(ago(HOUR).toISOString());
      expect(rows[1]!.movedAt).toBe(ago(2 * HOUR).toISOString());
      expect(rows[2]!.movedAt).toBe(ago(3 * HOUR).toISOString());
      expect(nextBefore).toBeNull();
    });

    it('separates the closed deals from the open ones', async () => {
      const open = await newDeal();
      const lost = await newDeal({ deal: LOST });
      const returned = await newDeal({ deal: { stage: 'returned', closedAt: LONG_AGO } });

      expect(await ids({ view: 'open' })).toEqual([open.id]);
      expect((await ids({ view: 'closed' })).sort()).toEqual([lost.id, returned.id].sort());
      expect((await ids({ view: 'all' })).sort()).toEqual([open.id, lost.id, returned.id].sort());
    });

    it('filters by stages', async () => {
      const lead = await newDeal({ deal: { stage: 'lead' } });
      const booked = await newDeal({ deal: { stage: 'booked' } });
      await newDeal({ deal: { stage: 'discovery' } });

      expect((await ids({ stages: ['lead', 'booked'] })).sort()).toEqual(
        [lead.id, booked.id].sort(),
      );
      expect(await ids({ stages: ['lost'] })).toEqual([]);
    });

    it('filters by who holds the deal', async () => {
      const mine = await newDeal({ deal: { assignedManagerId: me } });
      const theirs = await newDeal({ deal: { assignedManagerId: other } });
      const nobodys = await newDeal();

      expect(await ids({ assignee: 'me' })).toEqual([mine.id]);
      expect(await ids({ assignee: 'none' })).toEqual([nobodys.id]);
      expect(await ids({ assignee: other })).toEqual([theirs.id]);
      expect((await ids({ assignee: 'mine_or_none' })).sort()).toEqual(
        [mine.id, nobodys.id].sort(),
      );
      expect(await ids()).toHaveLength(3);
    });

    it('filters by the channel of the conversation of the deal', async () => {
      const instagram = await newDeal({ conversation: { channel: 'instagram' } });
      await newDeal();

      expect(await ids({ channel: 'instagram' })).toEqual([instagram.id]);
    });

    it('finds a part of the place, in any case, with % and _ as they are', async () => {
      const kemer = await newDeal({ deal: { destination: 'Кемер' } });
      const percent = await newDeal({ deal: { destination: 'Скидка 50%' } });
      const underscore = await newDeal({ deal: { destination: 'A_B' } });
      await newDeal({ deal: { destination: 'AxB' } });
      await newDeal();

      expect(await ids({ destination: 'кем' })).toEqual([kemer.id]);
      expect(await ids({ destination: '%' })).toEqual([percent.id]);
      expect(await ids({ destination: 'A_B' })).toEqual([underscore.id]);
    });

    it('keeps the deals whose window of dates meets the month', async () => {
      const window = async (tripFrom: string | null, tripTo: string | null) =>
        (await newDeal({ deal: { tripFrom, tripTo } })).id;
      const inside = await window('2027-03-10', '2027-03-17');
      const atStart = await window('2027-02-25', '2027-03-01');
      const atEnd = await window('2027-03-31', '2027-04-05');
      const across = await window('2027-02-01', '2027-05-01');
      const onlyFrom = await window('2027-03-15', null);
      const onlyTo = await window(null, '2027-03-15');
      await window('2027-02-01', '2027-02-28');
      await window('2027-04-01', '2027-04-10');
      await window(null, null);

      expect((await ids({ tripMonth: '2027-03' })).sort()).toEqual(
        [inside, atStart, atEnd, across, onlyFrom, onlyTo].sort(),
      );
    });

    it('counts silence from the last message of the customer', async () => {
      const silent = await newDeal({
        conversation: {
          lastCustomerMessageAt: ago(3 * DAY + MINUTE),
          lastMessageAt: ago(MINUTE),
        },
      });
      const neverWrote = await newDeal({
        conversation: { lastCustomerMessageAt: null, createdAt: ago(10 * DAY) },
      });
      await newDeal({ conversation: { lastCustomerMessageAt: ago(DAY) } });

      expect((await ids({ minSilentDays: 3 })).sort()).toEqual([silent.id, neverWrote.id].sort());
      expect(await ids({ minSilentDays: 8 })).toEqual([neverWrote.id]);
    });

    it('counts idleness from the last move', async () => {
      const idle = await newDeal({ deal: { stageChangedAt: ago(4 * DAY) } });
      await newDeal({ deal: { stageChangedAt: ago(4 * DAY), touchedAt: ago(HOUR) } });
      await newDeal({
        deal: { stageChangedAt: ago(4 * DAY) },
        conversation: { lastMessageAt: ago(HOUR) },
      });

      expect(await ids({ minIdleDays: 3 })).toContain(idle.id);
      expect(await ids({ minIdleDays: 3 })).toHaveLength(1);
    });

    it('filters by a tag and by the source of the customer', async () => {
      const tagged = await newDeal({ customer: { source: 'ad' } });
      const referred = await newDeal({ customer: { source: 'referral' } });
      await db.insert(customerTags).values([
        { customerId: tagged.customerId, tag: 'vip' },
        { customerId: referred.customerId, tag: 'vip-2' },
      ]);

      expect(await ids({ tag: 'vip' })).toEqual([tagged.id]);
      expect(await ids({ source: 'referral' })).toEqual([referred.id]);
    });

    it('takes all the filters at once', async () => {
      const wanted = await newDeal({
        deal: { stage: 'lead', assignedManagerId: me, destination: 'Кемер' },
        conversation: { channel: 'instagram' },
      });
      await newDeal({
        deal: { stage: 'lead', assignedManagerId: other, destination: 'Кемер' },
        conversation: { channel: 'instagram' },
      });
      await newDeal({
        deal: { stage: 'lead', assignedManagerId: me, destination: 'Кемер' },
      });

      expect(
        await ids({
          stages: ['lead'],
          assignee: 'me',
          destination: 'кем',
          channel: 'instagram',
        }),
      ).toEqual([wanted.id]);
    });
  });

  describe('the search', () => {
    it('finds a part of any name of the customer, in any case', async () => {
      const name = await newDeal({ customer: { name: 'Айгуль Асанова' } });
      const manual = await newDeal({ customer: { manualName: 'Айгуль из рекламы' } });
      const contact = await newDeal({ customer: { contactName: 'АЙГУЛЬ К.' } });
      const whatsapp = await newDeal({ customer: { whatsappName: 'Aigul_ok' } });
      await newDeal({ customer: { name: 'Бакыт' } });

      expect((await ids({ q: 'айгуль' })).sort()).toEqual([name.id, manual.id, contact.id].sort());
      expect(await ids({ q: 'AIGUL' })).toEqual([whatsapp.id]);
    });

    it('takes only digits for the number, not for a name', async () => {
      const byNumber = await newDeal({ customer: { phone: '996555123456' } });
      await newDeal({ customer: { name: 'Тур 555123' } });

      expect(await ids({ q: '555123' })).toEqual([byNumber.id]);
    });

    it('reads a number as it is written', async () => {
      const byNumber = await newDeal({ customer: { phone: '996555123456' } });
      await newDeal({ customer: { phone: '996700000000' } });

      expect(await ids({ q: '+996 (555) 12-34' })).toEqual([byNumber.id]);
    });

    it('takes %, _ and the backslash as they are', async () => {
      const percent = await newDeal({ customer: { name: 'Скидка 50%' } });
      const underscore = await newDeal({ customer: { name: 'a_b' } });
      const backslash = await newDeal({ customer: { name: 'a\\b' } });
      await newDeal({ customer: { name: 'axb' } });

      expect(await ids({ q: '%' })).toEqual([percent.id]);
      expect(await ids({ q: '_' })).toEqual([underscore.id]);
      expect(await ids({ q: '\\' })).toEqual([backslash.id]);
      expect(await ids({ q: '50%' })).toEqual([percent.id]);
    });

    it('does not find an erased customer, whose deal still counts', async () => {
      const erased = await newDeal({ customer: { erasedAt: ago(DAY) } });

      expect(await ids({ q: 'Айгуль' })).toEqual([]);
      const [row] = (await list()).deals;
      expect(row).toMatchObject({
        id: erased.id,
        customer: { name: null, phone: null, avatarUrl: null },
      });
      expect(row!.customer.erasedAt).toBe(ago(DAY).toISOString());
    });
  });

  describe('a row of the list', () => {
    it('holds what the table shows, and the customer as a conversation has it', async () => {
      const checkedAt = ago(HOUR);
      const created = await newDeal({
        customer: {
          name: 'Айгуль',
          manualName: 'Айгуль К.',
          phone: '996555123456',
          contactName: 'Контакт',
          whatsappName: 'Имя',
          avatarKey: 'avatars/a',
          profileCheckedAt: checkedAt,
        },
        conversation: { channel: 'instagram', lastCustomerMessageAt: ago(DAY) },
        deal: {
          stage: 'booked',
          stageSource: 'manager',
          destination: 'Кемер',
          tripFrom: '2027-03-10',
          tripTo: '2027-03-17',
          amount: 1250.5,
          currency: 'USD',
          paymentDueOn: '2027-02-01',
          assignedManagerId: me,
        },
      });

      const [row] = (await list()).deals;

      expect(row).toMatchObject({
        id: created.id,
        conversationId: created.conversationId,
        channel: 'instagram',
        stage: 'booked',
        stageSource: 'manager',
        destination: 'Кемер',
        tripFrom: '2027-03-10',
        tripTo: '2027-03-17',
        amount: 1250.5,
        currency: 'USD',
        paymentDueOn: '2027-02-01',
        lostReason: null,
        closedAt: null,
        assignedManager: { id: me, name: 'me' },
        lastCustomerMessageAt: ago(DAY).toISOString(),
        lastAction: null,
        customer: {
          id: created.customerId,
          name: 'Айгуль',
          manualName: 'Айгуль К.',
          phone: '996555123456',
          contactName: 'Контакт',
          whatsappName: 'Имя',
          avatarUrl: `/api/customers/${created.customerId}/avatar?v=${checkedAt.getTime()}`,
          erasedAt: null,
        },
      });
    });

    it('names the latest action of the deal, the manager when there is one', async () => {
      const byManager = await newDeal({ deal: { stageChangedAt: ago(HOUR) } });
      const byJob = await newDeal();
      await db.insert(dealEvents).values([
        { dealId: byManager.id, at: ago(2 * HOUR), kind: 'created', actor: 'auto' },
        { dealId: byManager.id, at: ago(HOUR), kind: 'stage', actor: 'manager', managerId: me },
        { dealId: byJob.id, at: ago(3 * HOUR), kind: 'stage', actor: 'auto' },
      ]);

      const rows = (await list()).deals;

      expect(rows.find((row) => row.id === byManager.id)!.lastAction).toEqual({
        kind: 'stage',
        actor: 'manager',
        manager: { id: me, name: 'me' },
        at: ago(HOUR).toISOString(),
      });
      expect(rows.find((row) => row.id === byJob.id)!.lastAction).toEqual({
        kind: 'stage',
        actor: 'auto',
        manager: null,
        at: ago(3 * HOUR).toISOString(),
      });
    });
  });

  describe('the orders and the pages', () => {
    interface Seeded {
      id: string;
      moved: number;
      silent: number;
      stage: number;
      tripFrom: string | null;
      amount: number | null;
      created: number;
    }
    /** Each order's way: 1 — ascending, -1 — descending; the id follows it. */
    const DIRECTION: Record<DealSort, 1 | -1> = {
      moved: -1,
      silent: 1,
      stage: 1,
      tripFrom: 1,
      amount: -1,
      created: -1,
    };
    const compareValues = (a: number | string, b: number | string) => (a < b ? -1 : a > b ? 1 : 0);

    /** The rows of an order as the test expects them: empties last, ties by id. */
    const expected = (rows: readonly Seeded[], sort: DealSort): string[] =>
      [...rows]
        .sort((a, b) => {
          const left = a[sort];
          const right = b[sort];
          if (left === null && right !== null) return 1;
          if (left !== null && right === null) return -1;
          const value = left === null || right === null ? 0 : compareValues(left, right);
          return (value !== 0 ? value : compareValues(a.id, b.id)) * DIRECTION[sort];
        })
        .map((row) => row.id);

    /** All the pages of an order, following the cursors. */
    const walk = async (raw: Record<string, unknown>) => {
      const seen: string[] = [];
      let before: string | undefined;
      let pages = 0;
      do {
        const page = await list({ ...raw, ...(before === undefined ? {} : { before }) });
        expect(page.deals.length).toBeLessThanOrEqual(DEALS_PAGE_SIZE);
        seen.push(...page.deals.map((deal) => deal.id));
        pages += 1;
        before = page.nextBefore ?? undefined;
      } while (before !== undefined && pages < 20);
      return { seen, pages };
    };

    it.each(DEAL_SORTS)(
      'gives every deal once in the order %s, over ties and empty values',
      async (sort) => {
        const seeded: Seeded[] = [];
        for (let i = 0; i < 120; i += 1) {
          const stage: DealStage = i % 11 === 0 ? 'lost' : DEAL_STAGES[i % 8]!;
          const moved = LONG_AGO.getTime() + (i % 10) * MINUTE;
          const silent = LONG_AGO.getTime() + (i % 9) * MINUTE;
          const created = LONG_AGO.getTime() + (i % 7) * MINUTE;
          const tripFrom = i % 6 === 0 ? null : `2027-0${(i % 5) + 1}-15`;
          const amount = i % 5 === 0 ? null : ((i % 4) + 1) * 100.5;
          const { id } = await newDeal({
            deal: {
              stage,
              stageChangedAt: new Date(moved),
              touchedAt: LONG_AGO,
              createdAt: new Date(created),
              tripFrom,
              amount,
              currency: amount === null ? null : 'USD',
              ...(stage === 'lost' ? LOST : {}),
            },
            conversation: { lastCustomerMessageAt: new Date(silent) },
          });
          seeded.push({
            id,
            moved,
            silent,
            stage: DEAL_ALL_STAGES.indexOf(stage),
            tripFrom,
            amount,
            created,
          });
        }

        const { seen, pages } = await walk({ view: 'all', sort });

        expect(pages).toBe(3);
        expect(new Set(seen).size).toBe(120);
        expect(seen).toEqual(expected(seeded, sort));
      },
      60_000,
    );

    it('breaks a page between two moves of one millisecond without a hole or a repeat', async () => {
      for (let i = 0; i < DEALS_PAGE_SIZE - 1; i += 1) {
        await newDeal({ deal: { stageChangedAt: ago(HOUR - i * 1000) } });
      }
      // Their other times are older, so the stage alone is the last move.
      const older = new Date('2019-01-01T00:00:00Z');
      const oldSeed = { deal: { touchedAt: older }, conversation: { lastMessageAt: older } };
      const a = await newDeal(oldSeed);
      const b = await newDeal(oldSeed);
      const at = (id: string, time: string) =>
        db.execute(
          sql`update deals set stage_changed_at = ${time}::timestamptz where id = ${id}::uuid`,
        );
      await at(a.id, '2020-01-01T00:00:00.000900Z');
      await at(b.id, '2020-01-01T00:00:00.000100Z');

      const first = await list();
      const second = await list({ before: first.nextBefore });

      expect(first.deals.map((deal) => deal.id).at(-1)).toBe(a.id);
      expect(second.deals.map((deal) => deal.id)).toEqual([b.id]);
      expect(second.nextBefore).toBeNull();
    });
  });

  describe('the counters', () => {
    it('counts every stage, zero when none, and what the list shows', async () => {
      await newDeal({ deal: { stage: 'lead', assignedManagerId: me } });
      await newDeal({ deal: { stage: 'lead' } });
      await newDeal({ deal: { stage: 'booked', assignedManagerId: me } });
      await newDeal({ deal: LOST });

      const all = await reader.counts(DealCountsQuerySchema.parse({ view: 'all' }), me);
      const open = await reader.counts(DealCountsQuerySchema.parse({}), me);
      const mine = await reader.counts(DealCountsQuerySchema.parse({ assignee: 'me' }), me);

      expect(all.total).toBe(4);
      expect(open.total).toBe(3);
      expect(open.counts.lost).toBe(0);
      expect(mine.counts).toMatchObject({ lead: 1, booked: 1, discovery: 0 });
      for (const stage of DEAL_ALL_STAGES) {
        expect(await ids({ view: 'all', stages: [stage] })).toHaveLength(all.counts[stage]);
      }
    });

    it('is not narrowed by the stage of the list', async () => {
      await newDeal({ deal: { stage: 'lead' } });
      await newDeal({ deal: { stage: 'booked' } });

      const counts = await reader.counts(DealCountsQuerySchema.parse({ stages: ['lead'] }), me);

      expect(counts.counts).toMatchObject({ lead: 1, booked: 1 });
      expect(counts.total).toBe(2);
    });

    it('counts what the list shows, for each view and each holder', async () => {
      await newDeal({ deal: { stage: 'lead', assignedManagerId: me } });
      await newDeal({ deal: { stage: 'booked', assignedManagerId: other } });
      await newDeal({ deal: { stage: 'discovery' } });
      await newDeal({ deal: { ...LOST, assignedManagerId: me } });

      for (const view of ['open', 'closed', 'all'] as const) {
        for (const assignee of [undefined, 'me', 'none', 'mine_or_none', other]) {
          const raw = { view, ...(assignee === undefined ? {} : { assignee }) };
          const counts = await reader.counts(DealCountsQuerySchema.parse(raw), me);
          expect(await ids(raw), JSON.stringify(raw)).toHaveLength(counts.total);
          for (const stage of DEAL_ALL_STAGES) {
            expect(
              await ids({ ...raw, stages: [stage] }),
              `${JSON.stringify(raw)} ${stage}`,
            ).toHaveLength(counts.counts[stage]);
          }
        }
      }
    });

    it('takes the same filters as the list, the search too', async () => {
      await newDeal({ customer: { name: 'Айгуль' }, deal: { stage: 'lead' } });
      await newDeal({ customer: { name: 'Бакыт' }, deal: { stage: 'lead' } });
      await newDeal({ customer: { phone: '996555123456' }, deal: { stage: 'booked' } });
      await newDeal({ conversation: { channel: 'instagram' }, deal: { stage: 'lead' } });

      const named = await reader.counts(DealCountsQuerySchema.parse({ q: 'айгуль' }), me);
      const channel = await reader.counts(
        DealCountsQuerySchema.parse({ channel: 'instagram' }),
        me,
      );
      const number = await reader.counts(DealCountsQuerySchema.parse({ q: '996555' }), me);

      expect(named.total).toBe(1);
      expect(channel.total).toBe(1);
      expect(number.counts.booked).toBe(1);
    });
  });
});
```

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `pnpm vitest run apps/api/test/deals-reader.int-spec.ts`

Expected: FAIL — нет `../src/deals/deals-reader.js`. Настоящий вывод: `Test Files  1 failed (1)`, `Tests  no tests` (файл не загрузился).

- [ ] **Step 3: Чтение**

Создайте `apps/api/src/deals/deals-reader.ts`:

```ts
import {
  DEAL_ALL_STAGES,
  type DealCounts,
  type DealCountsQuery,
  type DealSort,
  type DealStage,
  DEALS_PAGE_SIZE,
  type DealSummary,
  type DealsQuery,
  type DealsResponse,
} from '@amin/contracts';
import { Injectable } from '@nestjs/common';
import { and, desc, eq, inArray, isNull, type SQL, sql } from 'drizzle-orm';
import { avatarUrlOf } from '../conversations/conversations-reader.js';
import { withoutCustomerData } from '../conversations/data-error.js';
import type { Db } from '../db/client.js';
import { InjectDb } from '../db/database.module.js';
import {
  conversations,
  customers,
  customerTags,
  DEAL_IS_OPEN,
  dealEvents,
  deals,
  managers,
} from '../db/schema.js';
import { microsOf } from '../db/time-cursor.js';

/** The condition of a closed deal, as the partial index `deals_closed_idx` has it. */
const DEAL_IS_CLOSED = sql`${deals.stage} in ('returned', 'lost')`;

/**
 * The last move of a deal (the spec of the CRM, section 6): of its stage, of a manager, or a message
 * of its conversation. A computed time, without a denormalized column (section 12).
 */
const MOVED_AT =
  sql`greatest(${deals.stageChangedAt}, ${deals.touchedAt}, ${conversations.lastMessageAt})`.mapWith(
    deals.stageChangedAt,
  );
/** Since when the customer is silent: a conversation without their message, from its start. */
const SILENT_SINCE = sql`coalesce(${conversations.lastCustomerMessageAt}, ${conversations.createdAt})`;
/** The place of the stage on the way of a deal; `lost` is last. */
const STAGE_RANK = sql`array_position(array[${sql.raw(
  DEAL_ALL_STAGES.map((stage) => `'${stage}'`).join(', '),
)}]::text[], ${deals.stage})`;

/** One order of the list: how to sort by it, and how to write and read its value in a cursor. */
interface SortOf {
  readonly value: SQL;
  readonly direction: 'asc' | 'desc';
  /** Empty values are last, so a page after them is read by id alone. */
  readonly nullable: boolean;
  readonly cursorText: SQL<string | null>;
  readonly fromCursor: (text: string) => SQL;
}

const atMicros = (text: string): SQL =>
  sql`('epoch'::timestamptz + ${text}::bigint * interval '1 microsecond')`;

const byTime = (value: SQL, direction: 'asc' | 'desc'): SortOf => ({
  value,
  direction,
  nullable: false,
  cursorText: microsOf(value),
  fromCursor: atMicros,
});

const SORTS: Record<DealSort, SortOf> = {
  moved: byTime(MOVED_AT, 'desc'),
  silent: byTime(SILENT_SINCE, 'asc'),
  created: byTime(sql`${deals.createdAt}`, 'desc'),
  stage: {
    value: STAGE_RANK,
    direction: 'asc',
    nullable: false,
    cursorText: sql<string | null>`${STAGE_RANK}::text`,
    fromCursor: (text) => sql`${text}::int`,
  },
  tripFrom: {
    value: sql`${deals.tripFrom}`,
    direction: 'asc',
    nullable: true,
    // A day from 1970: a forged cursor cannot be a date PostgreSQL refuses.
    cursorText: sql<string | null>`(${deals.tripFrom} - date '1970-01-01')::text`,
    fromCursor: (text) => sql`(date '1970-01-01' + ${text}::int)`,
  },
  amount: {
    value: sql`${deals.amount}`,
    direction: 'desc',
    nullable: true,
    cursorText: sql<string | null>`${deals.amount}::text`,
    fromCursor: (text) => sql`${text}::numeric`,
  },
};

function orderOf(sort: SortOf): SQL[] {
  const direction = sql.raw(sort.direction);
  return [sql`${sort.value} ${direction} nulls last`, sql`${deals.id} ${direction}`];
}

/** The rows after a cursor `<sort>_<value>_<id>` that passed `DealsCursorSchema`. */
function afterCursor(sort: SortOf, before: string): SQL {
  const value = before.slice(before.indexOf('_') + 1, before.lastIndexOf('_'));
  const id = sql`${before.slice(before.lastIndexOf('_') + 1)}::uuid`;
  const beyond = sql.raw(sort.direction === 'desc' ? '<' : '>');
  if (value === 'null') return sql`(${isNull(sort.value)} and ${deals.id} ${beyond} ${id})`;
  const further = sql`(${sort.value}, ${deals.id}) ${beyond} (${sort.fromCursor(value)}, ${id})`;
  return sort.nullable ? sql`(${further} or ${isNull(sort.value)})` : further;
}

/** A LIKE pattern for a part of a text: %, _ and the backslash stand for themselves. */
function contains(text: string): string {
  return `%${text.replace(/[\\%_]/g, '\\$&')}%`;
}

/** Only digits, as a number is written — the number; anything else — the names and the number. */
function searchOf(q: string): SQL {
  const digits = q.replace(/[\s()+-]/g, '');
  if (/^\d+$/.test(digits)) return sql`${customers.phone} ilike ${contains(digits)}`;
  const pattern = contains(q);
  return sql`(${customers.name} ilike ${pattern} or ${customers.manualName} ilike ${pattern} or ${customers.contactName} ilike ${pattern} or ${customers.whatsappName} ilike ${pattern} or ${customers.phone} ilike ${pattern})`;
}

function assigneeOf(assignee: string, managerId: string): SQL {
  if (assignee === 'none') return isNull(deals.assignedManagerId);
  if (assignee === 'mine_or_none') {
    return sql`(${eq(deals.assignedManagerId, managerId)} or ${isNull(deals.assignedManagerId)})`;
  }
  return eq(deals.assignedManagerId, assignee === 'me' ? managerId : assignee);
}

/** The filter of a month: the window of dates meets it, one given date being a window of a day. */
function tripMonthOf(month: string): SQL {
  const start = `${month}-01`;
  return sql`coalesce(${deals.tripFrom}, ${deals.tripTo}) < (${start}::date + interval '1 month') and coalesce(${deals.tripTo}, ${deals.tripFrom}) >= ${start}::date`;
}

const daysAgo = (days: number): SQL => sql`now() - make_interval(days => ${days})`;

type Conditions = DealCountsQuery & Pick<DealsQuery, 'stages'>;

/** One set of conditions for the list and the counters: their numbers cannot differ. */
function whereOf(filter: Conditions, managerId: string): SQL | undefined {
  const views = { open: DEAL_IS_OPEN, closed: DEAL_IS_CLOSED, all: undefined };
  return and(
    views[filter.view],
    filter.stages === undefined ? undefined : inArray(deals.stage, filter.stages),
    filter.assignee === undefined ? undefined : assigneeOf(filter.assignee, managerId),
    filter.channel === undefined ? undefined : eq(conversations.channel, filter.channel),
    filter.destination === undefined
      ? undefined
      : sql`${deals.destination} ilike ${contains(filter.destination)}`,
    filter.tripMonth === undefined ? undefined : tripMonthOf(filter.tripMonth),
    filter.minSilentDays === undefined
      ? undefined
      : sql`${SILENT_SINCE} <= ${daysAgo(filter.minSilentDays)}`,
    filter.minIdleDays === undefined
      ? undefined
      : sql`${MOVED_AT} <= ${daysAgo(filter.minIdleDays)}`,
    filter.tag === undefined
      ? undefined
      : sql`exists (select 1 from ${customerTags} where ${customerTags.customerId} = ${deals.customerId} and ${customerTags.tag} = ${filter.tag})`,
    filter.source === undefined ? undefined : eq(customers.source, filter.source),
    filter.q === undefined ? undefined : searchOf(filter.q),
  );
}

/** The columns of a deal the table shows, with its customer, conversation and manager. */
const SUMMARY = {
  id: deals.id,
  customerId: customers.id,
  customerName: customers.name,
  manualName: customers.manualName,
  customerPhone: customers.phone,
  contactName: customers.contactName,
  whatsappName: customers.whatsappName,
  avatarKey: customers.avatarKey,
  profileCheckedAt: customers.profileCheckedAt,
  erasedAt: customers.erasedAt,
  conversationId: deals.conversationId,
  channel: conversations.channel,
  stage: deals.stage,
  stageSource: deals.stageSource,
  stageChangedAt: deals.stageChangedAt,
  destination: deals.destination,
  tripFrom: deals.tripFrom,
  tripTo: deals.tripTo,
  amount: deals.amount,
  currency: deals.currency,
  paymentDueOn: deals.paymentDueOn,
  lostReason: deals.lostReason,
  assignedId: managers.id,
  assignedName: managers.name,
  movedAt: MOVED_AT,
  lastCustomerMessageAt: conversations.lastCustomerMessageAt,
  closedAt: deals.closedAt,
  createdAt: deals.createdAt,
};

function summariesOf(db: Db, where: SQL | undefined, sort: SortOf, limit: number) {
  return db
    .select({ ...SUMMARY, cursorValue: sort.cursorText })
    .from(deals)
    .innerJoin(conversations, eq(conversations.id, deals.conversationId))
    .innerJoin(customers, eq(customers.id, deals.customerId))
    .leftJoin(managers, eq(managers.id, deals.assignedManagerId))
    .where(where)
    .orderBy(...orderOf(sort))
    .limit(limit);
}
type SummaryRow = Awaited<ReturnType<typeof summariesOf>>[number];

/** A page of the list, one row more than a page: whether another page exists, without counting. */
export function dealsPageQuery(db: Db, query: DealsQuery, managerId: string) {
  const sort = SORTS[query.sort];
  return summariesOf(
    db,
    and(
      whereOf(query, managerId),
      query.before === undefined ? undefined : afterCursor(sort, query.before),
    ),
    sort,
    DEALS_PAGE_SIZE + 1,
  );
}

/** How many deals of each stage are under the filters. */
export function dealCountsQuery(db: Db, query: DealCountsQuery, managerId: string) {
  return db
    .select({ stage: deals.stage, count: sql<number>`count(*)::int` })
    .from(deals)
    .innerJoin(conversations, eq(conversations.id, deals.conversationId))
    .innerJoin(customers, eq(customers.id, deals.customerId))
    .where(whereOf(query, managerId))
    .groupBy(deals.stage);
}

const isoOrNull = (date: Date | null) => date?.toISOString() ?? null;

/**
 * What the «Сделки» section reads (stage 8, part 3; the spec of the CRM, section 7): the list under
 * the filters, page by page by a cursor of the value and the id without OFFSET, the counters by
 * stage under the same filters, and one row for the card. Every signed-in manager reads every deal.
 * Errors carry no customer's data (withoutCustomerData).
 */
@Injectable()
export class DealsReader {
  constructor(@InjectDb() private readonly db: Db) {}

  async list(query: DealsQuery, managerId: string): Promise<DealsResponse> {
    const rows = await withoutCustomerData('read the deals', () =>
      dealsPageQuery(this.db, query, managerId),
    );
    const page = rows.slice(0, DEALS_PAGE_SIZE);
    const last = page.at(-1);
    return {
      deals: await this.#views(page),
      nextBefore:
        rows.length > DEALS_PAGE_SIZE && last !== undefined
          ? `${query.sort}_${last.cursorValue ?? 'null'}_${last.id}`
          : null,
    };
  }

  /** The counters of the stages: every stage, zero when none. */
  async counts(query: DealCountsQuery, managerId: string): Promise<DealCounts> {
    const rows = await withoutCustomerData('count the deals', () =>
      dealCountsQuery(this.db, query, managerId),
    );
    const counts = Object.fromEntries(DEAL_ALL_STAGES.map((stage) => [stage, 0])) as Record<
      DealStage,
      number
    >;
    let total = 0;
    for (const row of rows) {
      counts[row.stage] = row.count;
      total += row.count;
    }
    return { counts, total };
  }

  /** One deal as the list shows it; undefined when there is none. */
  async one(id: string): Promise<DealSummary | undefined> {
    const rows = await withoutCustomerData('read a deal', () =>
      summariesOf(this.db, eq(deals.id, id), SORTS.created, 1),
    );
    const [view] = await this.#views(rows);
    return view;
  }

  /** The rows as the table shows them, with the latest action of each: only for these rows. */
  async #views(rows: readonly SummaryRow[]): Promise<DealSummary[]> {
    if (rows.length === 0) return [];
    const actions = await withoutCustomerData('read the deals', () =>
      this.db
        .selectDistinctOn([dealEvents.dealId], {
          dealId: dealEvents.dealId,
          kind: dealEvents.kind,
          actor: dealEvents.actor,
          at: dealEvents.at,
          managerId: managers.id,
          managerName: managers.name,
        })
        .from(dealEvents)
        .leftJoin(managers, eq(managers.id, dealEvents.managerId))
        .where(
          inArray(
            dealEvents.dealId,
            rows.map((row) => row.id),
          ),
        )
        .orderBy(dealEvents.dealId, desc(dealEvents.at), desc(dealEvents.id)),
    );
    const latest = new Map(actions.map((action) => [action.dealId, action]));
    return rows.map((row) => {
      const action = latest.get(row.id);
      return {
        id: row.id,
        customer: {
          id: row.customerId,
          name: row.customerName,
          manualName: row.manualName,
          phone: row.customerPhone,
          contactName: row.contactName,
          whatsappName: row.whatsappName,
          avatarUrl: avatarUrlOf(row.customerId, row.avatarKey, row.profileCheckedAt),
          erasedAt: isoOrNull(row.erasedAt),
        },
        conversationId: row.conversationId,
        channel: row.channel,
        stage: row.stage,
        stageSource: row.stageSource,
        stageChangedAt: row.stageChangedAt.toISOString(),
        destination: row.destination,
        tripFrom: row.tripFrom,
        tripTo: row.tripTo,
        amount: row.amount,
        currency: row.currency,
        paymentDueOn: row.paymentDueOn,
        lostReason: row.lostReason,
        assignedManager:
          row.assignedId === null || row.assignedName === null
            ? null
            : { id: row.assignedId, name: row.assignedName },
        movedAt: row.movedAt.toISOString(),
        lastCustomerMessageAt: isoOrNull(row.lastCustomerMessageAt),
        closedAt: isoOrNull(row.closedAt),
        createdAt: row.createdAt.toISOString(),
        lastAction:
          action === undefined
            ? null
            : {
                kind: action.kind,
                actor: action.actor,
                manager:
                  action.managerId === null || action.managerName === null
                    ? null
                    : { id: action.managerId, name: action.managerName },
                at: action.at.toISOString(),
              },
      };
    });
  }
}
```

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `pnpm vitest run apps/api/test/deals-reader.int-spec.ts`

Expected: PASS. Настоящий вывод: `Tests  29 passed (29)`.

- [ ] **Step 5: Прогнать все проверки**

Run: `pnpm check`

Expected: код 0. Настоящий результат — код 1 из-за известных падений под нагрузкой, см. строку 2 таблицы в начале плана.

- [ ] **Step 6: Коммит**

```bash
git add apps/api/src/deals/deals-reader.ts apps/api/test/deals-reader.int-spec.ts
git commit -m "feat(crm): the list of deals and the counters under one set of filters, paged by a cursor

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---
### Task 3: Карточка сделки

**Files:**
- Create: `apps/api/src/deals/deal-card-reader.ts`, `apps/api/test/deal-card.int-spec.ts`

- [ ] **Step 1: Написать падающие тесты**

Создайте `apps/api/test/deal-card.int-spec.ts`:

```ts
import { randomUUID } from 'node:crypto';
import { DEAL_EVENTS_MAX, DEAL_NOTES_MAX, DealCardSchema } from '@amin/contracts';
import { eq, sql } from 'drizzle-orm';
import pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it } from 'vitest';
import { createDb, type Db } from '../src/db/client.js';
import { runMigrations } from '../src/db/migrate.js';
import {
  conversations,
  customerNotes,
  customers,
  dealEvents,
  deals,
  type NewDeal,
  leads,
  managers,
  suppliers,
} from '../src/db/schema.js';
import { DealCardReader } from '../src/deals/deal-card-reader.js';
import { DealsReader } from '../src/deals/deals-reader.js';
import { createDatabase, dropDatabase } from './support/db-admin.js';
import { LeadFixtures } from './support/lead-fixtures.js';

const NOW = Date.now();
const MINUTE = 60_000;
const ago = (ms: number) => new Date(NOW - ms);

/** The card of a deal (stage 8, part 3), in a database of its own. */
describe('the card of a deal', () => {
  let databaseName: string;
  let pool: pg.Pool;
  let db: Db;
  let card: DealCardReader;
  let fixtures: LeadFixtures;
  let supplierId: string;
  let managerId: string;

  const newCustomer = async (values: Partial<typeof customers.$inferInsert> = {}) => {
    const [customer] = await db
      .insert(customers)
      .values({ name: 'Айгуль', phone: '996555123456', ...values })
      .returning({ id: customers.id });
    return customer!.id;
  };

  const newConversation = async (customerId: string, channel: 'whatsapp' | 'instagram') => {
    const [conversation] = await db
      .insert(conversations)
      .values({ customerId, channel, mode: 'ai', lastMessageAt: ago(MINUTE) })
      .returning({ id: conversations.id, customerId: conversations.customerId });
    return conversation!;
  };

  const newDeal = async (
    conversation: { id: string; customerId: string },
    values: Partial<NewDeal> = {},
  ) => {
    const [deal] = await db
      .insert(deals)
      .values({
        customerId: conversation.customerId,
        conversationId: conversation.id,
        stage: 'lead',
        factsSince: ago(60 * MINUTE),
        ...values,
      })
      .returning({ id: deals.id });
    return deal!.id;
  };

  beforeAll(async () => {
    const database = await createDatabase(inject('adminUrl'), 'amin_migrate');
    databaseName = database.name;
    await runMigrations(database.url);
    pool = new pg.Pool({ connectionString: database.url, max: 8 });
    db = createDb(pool);
    card = new DealCardReader(db, new DealsReader(db));
    fixtures = new LeadFixtures(db, 'card-');
    const [supplier] = await db.select({ id: suppliers.id }).from(suppliers);
    supplierId = supplier!.id;
    const [manager] = await db
      .insert(managers)
      .values({ email: 'm@example.com', name: 'Менеджер', passwordHash: 'x', role: 'manager' })
      .returning({ id: managers.id });
    managerId = manager!.id;
  }, 60_000);

  beforeEach(async () => {
    await db.execute(sql`TRUNCATE customers CASCADE`);
  });

  afterAll(async () => {
    await pool.end();
    await dropDatabase(inject('adminUrl'), databaseName);
  });

  it('has no card of a deal that does not exist', async () => {
    expect(await card.card(randomUUID())).toBeUndefined();
  });

  it('shows the deal as the list does, with what only the card has', async () => {
    const customerId = await newCustomer();
    const conversation = await newConversation(customerId, 'whatsapp');
    const previous = await newDeal(conversation, {
      stage: 'lost',
      lostReason: 'other',
      lostFromStage: 'lead',
      lostComment: 'Передумал',
      closedAt: ago(MINUTE),
    });
    const id = await newDeal(conversation, {
      previousDealId: previous,
      detailsByManager: true,
      touchedAt: ago(5 * MINUTE),
      assignedManagerId: managerId,
    });

    const view = DealCardSchema.parse(await card.card(id));
    const lost = DealCardSchema.parse(await card.card(previous));

    expect(view).toMatchObject({
      id,
      stage: 'lead',
      previousDealId: previous,
      detailsByManager: true,
      touchedAt: ago(5 * MINUTE).toISOString(),
      assignedManager: { id: managerId, name: 'Менеджер' },
      customer: { id: customerId, name: 'Айгуль', phone: '996555123456' },
      lostComment: null,
      lostFromStage: null,
    });
    expect(lost).toMatchObject({
      stage: 'lost',
      lostReason: 'other',
      lostComment: 'Передумал',
      lostFromStage: 'lead',
    });
  });

  it('lists every conversation of the customer', async () => {
    const customerId = await newCustomer();
    const whatsapp = await newConversation(customerId, 'whatsapp');
    const instagram = await newConversation(customerId, 'instagram');
    await db
      .update(conversations)
      .set({ status: 'closed' })
      .where(eq(conversations.id, instagram.id));
    const id = await newDeal(whatsapp);

    const view = await card.card(id);

    expect(view!.conversations).toEqual([
      { id: instagram.id, channel: 'instagram', status: 'closed' },
      { id: whatsapp.id, channel: 'whatsapp', status: 'open' },
    ]);
  });

  describe('the leads of the deal', () => {
    const leadsOf = async (statuses: readonly ('new' | 'booked' | 'paid' | 'cancelled')[]) => {
      const customerId = await newCustomer();
      const conversation = await newConversation(customerId, 'whatsapp');
      const id = await newDeal(conversation);
      const offerIds = await fixtures.offers(supplierId, statuses.length);
      const leadIds: string[] = [];
      // Index 0 is the oldest lead.
      for (const [index, status] of statuses.entries()) {
        leadIds.push(
          await fixtures.lead(conversation, offerIds[index]!, {
            status,
            dealId: id,
            createdAt: ago((statuses.length - index) * MINUTE),
          }),
        );
      }
      return { id, leadIds };
    };

    it('takes the newest paid lead as the main one, newest first in the list', async () => {
      const { id, leadIds } = await leadsOf(['paid', 'paid', 'new']);

      const view = await card.card(id);

      expect(view!.mainLeadId).toBe(leadIds[1]);
      expect(view!.leads.map((lead) => lead.id)).toEqual([leadIds[2], leadIds[1], leadIds[0]]);
    });

    it('takes the newest not cancelled lead when none is paid', async () => {
      const { id, leadIds } = await leadsOf(['booked', 'new', 'cancelled']);

      expect((await card.card(id))!.mainLeadId).toBe(leadIds[1]);
    });

    it('has no main lead when all are cancelled, or when there are none', async () => {
      const { id } = await leadsOf(['cancelled']);
      const customerId = await newCustomer();
      const empty = await newDeal(await newConversation(customerId, 'whatsapp'));

      expect((await card.card(id))!.mainLeadId).toBeNull();
      expect(await card.card(empty)).toMatchObject({ mainLeadId: null, leads: [] });
    });

    it('shows a lead shortly, the price of the recheck first, without the name and the number', async () => {
      const { id, leadIds } = await leadsOf(['new']);
      await db
        .update(leads)
        .set({ priceAtRecheck: 1234, customerName: 'Секретное имя', phone: '996700000001' })
        .where(eq(leads.id, leadIds[0]!));

      const view = await card.card(id);

      expect(view!.leads[0]).toMatchObject({
        id: leadIds[0],
        status: 'new',
        hotel: 'Hotel 1',
        resort: 'Кемер',
        checkIn: '2026-11-03',
        nights: 7,
        price: 1234,
        currency: 'USD',
      });
      expect(JSON.stringify(view!.leads)).not.toMatch(/Секретное|996700000001/);
    });

    it('does not show the leads of another deal of the customer', async () => {
      const customerId = await newCustomer();
      const conversation = await newConversation(customerId, 'whatsapp');
      const first = await newDeal(conversation, {
        stage: 'lost',
        lostReason: 'other',
        lostFromStage: 'lead',
        closedAt: ago(MINUTE),
      });
      const second = await newDeal(conversation);
      const [offerId] = await fixtures.offers(supplierId);
      await fixtures.lead(conversation, offerId!, { dealId: first });

      expect((await card.card(second))!.leads).toEqual([]);
    });
  });

  it('shows the notes of the customer, newest first, the deal each was written on', async () => {
    const customerId = await newCustomer();
    const conversation = await newConversation(customerId, 'whatsapp');
    const id = await newDeal(conversation);
    await db.insert(customerNotes).values([
      { customerId, dealId: id, managerId, text: 'На сделке', createdAt: ago(2 * MINUTE) },
      { customerId, text: 'На клиенте', createdAt: ago(MINUTE) },
    ]);

    const view = await card.card(id);

    expect(view!.notes).toMatchObject([
      { text: 'На клиенте', dealId: null, manager: null },
      { text: 'На сделке', dealId: id, manager: { id: managerId, name: 'Менеджер' } },
    ]);
  });

  it('bounds the notes to the latest ones', async () => {
    const customerId = await newCustomer();
    const conversation = await newConversation(customerId, 'whatsapp');
    const id = await newDeal(conversation);
    await db.insert(customerNotes).values(
      Array.from({ length: DEAL_NOTES_MAX + 3 }, (_, index) => ({
        customerId,
        text: `Заметка ${index}`,
        createdAt: ago((DEAL_NOTES_MAX + 3 - index) * MINUTE),
      })),
    );

    const view = await card.card(id);

    expect(view!.notes).toHaveLength(DEAL_NOTES_MAX);
    expect(view!.notes[0]!.text).toBe(`Заметка ${DEAL_NOTES_MAX + 2}`);
    expect(view!.notes.at(-1)!.text).toBe('Заметка 3');
  });

  it('shows the latest entries of the history, oldest first', async () => {
    const customerId = await newCustomer();
    const conversation = await newConversation(customerId, 'whatsapp');
    const id = await newDeal(conversation);
    await db.insert(dealEvents).values(
      Array.from({ length: DEAL_EVENTS_MAX + 2 }, (_, index) => ({
        dealId: id,
        at: ago((DEAL_EVENTS_MAX + 2 - index) * MINUTE),
        kind: 'stage' as const,
        actor: 'auto' as const,
        fromStage: 'new_contact' as const,
        toStage: 'discovery' as const,
        fact: 'ai_or_manager_reply' as const,
        comment: `Запись ${index}`,
      })),
    );

    const view = await card.card(id);

    expect(view!.events).toHaveLength(DEAL_EVENTS_MAX);
    expect(view!.events[0]).toMatchObject({
      comment: 'Запись 2',
      kind: 'stage',
      actor: 'auto',
      manager: null,
      fromStage: 'new_contact',
      toStage: 'discovery',
      fact: 'ai_or_manager_reply',
    });
    expect(view!.events.at(-1)!.comment).toBe(`Запись ${DEAL_EVENTS_MAX + 1}`);
  });

  it('shows the deal of an erased customer without names and number', async () => {
    const customerId = await newCustomer({ name: null, phone: null, erasedAt: ago(MINUTE) });
    const conversation = await newConversation(customerId, 'whatsapp');
    const id = await newDeal(conversation);

    const view = DealCardSchema.parse(await card.card(id));

    expect(view.customer).toMatchObject({ name: null, phone: null, avatarUrl: null });
    expect(view.customer.erasedAt).toBe(ago(MINUTE).toISOString());
    expect(view.notes).toEqual([]);
  });
});
```

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `pnpm vitest run apps/api/test/deal-card.int-spec.ts`

Expected: FAIL — нет `../src/deals/deal-card-reader.js`. Настоящий вывод: `Test Files  1 failed (1)`, `Tests  no tests` (файл не загрузился).

- [ ] **Step 3: Чтение карточки**

Создайте `apps/api/src/deals/deal-card-reader.ts`:

```ts
import {
  type DealCard,
  type DealEventView,
  DEAL_EVENTS_MAX,
  DEAL_NOTES_MAX,
  type DealLeadView,
  type DealNoteView,
} from '@amin/contracts';
import { Injectable } from '@nestjs/common';
import { asc, desc, eq } from 'drizzle-orm';
import { withoutCustomerData } from '../conversations/data-error.js';
import type { Db } from '../db/client.js';
import { InjectDb } from '../db/database.module.js';
import {
  conversations,
  customerNotes,
  dealEvents,
  deals,
  leads,
  managers,
  offers,
} from '../db/schema.js';
import { DealsReader } from './deals-reader.js';

const managerOf = (id: string | null, name: string | null) =>
  id === null || name === null ? null : { id, name };

/**
 * The card of a deal (stage 8, part 3; the spec of the CRM, section 7): the row of the list, the
 * customer's conversations and notes, the deal's leads with the main one (section 4.1) and the
 * latest of its history. A lead here is short: the name and the number stay in its own card.
 */
@Injectable()
export class DealCardReader {
  constructor(
    @InjectDb() private readonly db: Db,
    private readonly reader: DealsReader,
  ) {}

  /** The card; undefined when there is no such deal. */
  async card(id: string): Promise<DealCard | undefined> {
    const summary = await this.reader.one(id);
    if (summary === undefined) return undefined;
    return withoutCustomerData('read a deal', async () => {
      const [[own], chats, dealLeads, notes, events] = await Promise.all([
        this.db
          .select({
            previousDealId: deals.previousDealId,
            touchedAt: deals.touchedAt,
            detailsByManager: deals.detailsByManager,
            lostComment: deals.lostComment,
            lostFromStage: deals.lostFromStage,
          })
          .from(deals)
          .where(eq(deals.id, id)),
        this.db
          .select({
            id: conversations.id,
            channel: conversations.channel,
            status: conversations.status,
          })
          .from(conversations)
          .where(eq(conversations.customerId, summary.customer.id))
          .orderBy(asc(conversations.channel)),
        this.db
          .select({
            id: leads.id,
            status: leads.status,
            hotel: offers.hotelName,
            resort: offers.resortName,
            checkIn: offers.checkIn,
            nights: offers.nights,
            priceAtSearch: leads.priceAtSearch,
            priceAtRecheck: leads.priceAtRecheck,
            currency: leads.currency,
            createdAt: leads.createdAt,
          })
          .from(leads)
          .innerJoin(offers, eq(offers.id, leads.offerId))
          .where(eq(leads.dealId, id))
          .orderBy(desc(leads.createdAt), desc(leads.id)),
        this.db
          .select({
            id: customerNotes.id,
            dealId: customerNotes.dealId,
            managerId: managers.id,
            managerName: managers.name,
            text: customerNotes.text,
            createdAt: customerNotes.createdAt,
          })
          .from(customerNotes)
          .leftJoin(managers, eq(managers.id, customerNotes.managerId))
          .where(eq(customerNotes.customerId, summary.customer.id))
          .orderBy(desc(customerNotes.createdAt), desc(customerNotes.id))
          .limit(DEAL_NOTES_MAX),
        this.db
          .select({
            id: dealEvents.id,
            at: dealEvents.at,
            kind: dealEvents.kind,
            actor: dealEvents.actor,
            managerId: managers.id,
            managerName: managers.name,
            fromStage: dealEvents.fromStage,
            toStage: dealEvents.toStage,
            fact: dealEvents.fact,
            comment: dealEvents.comment,
          })
          .from(dealEvents)
          .leftJoin(managers, eq(managers.id, dealEvents.managerId))
          .where(eq(dealEvents.dealId, id))
          .orderBy(desc(dealEvents.at), desc(dealEvents.id))
          .limit(DEAL_EVENTS_MAX),
      ]);
      if (own === undefined) return undefined;
      // The rule of section 4.1 over the leads as read: newest first.
      const main =
        dealLeads.find((lead) => lead.status === 'paid') ??
        dealLeads.find((lead) => lead.status !== 'cancelled');
      return {
        ...summary,
        previousDealId: own.previousDealId,
        touchedAt: own.touchedAt.toISOString(),
        detailsByManager: own.detailsByManager,
        lostComment: own.lostComment,
        lostFromStage: own.lostFromStage,
        conversations: chats,
        mainLeadId: main?.id ?? null,
        leads: dealLeads.map((lead): DealLeadView => ({
          id: lead.id,
          status: lead.status,
          hotel: lead.hotel,
          resort: lead.resort,
          checkIn: lead.checkIn,
          nights: lead.nights,
          price: lead.priceAtRecheck ?? lead.priceAtSearch,
          currency: lead.currency,
          createdAt: lead.createdAt.toISOString(),
        })),
        notes: notes.map((note): DealNoteView => ({
          id: note.id,
          dealId: note.dealId,
          manager: managerOf(note.managerId, note.managerName),
          text: note.text,
          createdAt: note.createdAt.toISOString(),
        })),
        events: events.reverse().map((event): DealEventView => ({
          id: event.id,
          at: event.at.toISOString(),
          kind: event.kind,
          actor: event.actor,
          manager: managerOf(event.managerId, event.managerName),
          fromStage: event.fromStage,
          toStage: event.toStage,
          fact: event.fact,
          comment: event.comment,
        })),
      };
    });
  }
}
```

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `pnpm vitest run apps/api/test/deal-card.int-spec.ts`

Expected: PASS. Настоящий вывод: `Tests  12 passed (12)`.

- [ ] **Step 5: Прогнать все проверки**

Run: `pnpm check`

Expected: код 0. Настоящий результат — код 1 из-за известных падений под нагрузкой, см. строку 3 таблицы в начале плана.

- [ ] **Step 6: Коммит**

```bash
git add apps/api/src/deals/deal-card-reader.ts apps/api/test/deal-card.int-spec.ts
git commit -m "feat(crm): the card of a deal: its leads with the main one, the customer's notes, the history

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---
### Task 4: Маршруты и сохранённые фильтры

**Files:**
- Create: `apps/api/src/deals/deal-filters-store.ts`, `apps/api/src/deals/deal-filters.controller.ts`, `apps/api/src/deals/deals.controller.ts`, `apps/api/src/deals/deals-admin.module.ts`, `apps/api/test/deals-api.int-spec.ts`
- Modify: `apps/api/src/web.module.ts`

- [ ] **Step 1: Написать падающие тесты**

Создайте `apps/api/test/deals-api.int-spec.ts`:

```ts
import { randomUUID } from 'node:crypto';
import {
  ApiErrorSchema,
  DEAL_FILTERS_MAX,
  DealCardSchema,
  DealCountsSchema,
  DealFilterErrorCode,
  DealFiltersResponseSchema,
  DealFilterViewSchema,
  DealsResponseSchema,
} from '@amin/contracts';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import type { Db } from '../src/db/client.js';
import { DATABASE } from '../src/db/database.module.js';
import { runMigrations } from '../src/db/migrate.js';
import {
  conversations,
  customers,
  deals,
  type NewDeal,
  savedDealFilters,
} from '../src/db/schema.js';
import { signIn, type SignedInManager } from './support/auth.js';
import { createTestApp } from './support/create-test-app.js';
import { createDatabase, dropDatabase } from './support/db-admin.js';

const ID = '01923d4e-0000-7000-8000-000000000000';

/**
 * `/api/deals` and `/api/deal-filters` (stage 8, part 3) over HTTP, in a database of their own: who
 * may call them, what they refuse, and what only the routes do. What the filters select is in
 * `deals-reader.int-spec.ts`.
 */
describe('the routes of the deals', () => {
  const created: string[] = [];
  let app: NestFastifyApplication;
  let db: Db;
  let manager: SignedInManager;
  let admin: SignedInManager;

  const call = (
    method: 'GET' | 'POST' | 'DELETE',
    url: string,
    options: { as?: SignedInManager | null; body?: object } = {},
  ) =>
    app.inject({
      method,
      url: `/api${url}`,
      headers: options.as === null ? {} : { cookie: (options.as ?? manager).cookie },
      ...(options.body === undefined ? {} : { payload: options.body }),
    });

  const newDeal = async (values: Partial<NewDeal> = {}) => {
    const [customer] = await db
      .insert(customers)
      .values({ name: 'Айгуль' })
      .returning({ id: customers.id });
    const [conversation] = await db
      .insert(conversations)
      .values({ customerId: customer!.id, channel: 'whatsapp', mode: 'ai' })
      .returning({ id: conversations.id });
    const [deal] = await db
      .insert(deals)
      .values({
        customerId: customer!.id,
        conversationId: conversation!.id,
        stage: 'lead',
        factsSince: new Date(),
        ...values,
      })
      .returning({ id: deals.id });
    return deal!.id;
  };

  const codeOf = (body: unknown) => ApiErrorSchema.parse(body).code;

  beforeAll(async () => {
    const database = await createDatabase(inject('adminUrl'), 'amin_migrate');
    created.push(database.name);
    await runMigrations(database.url);
    app = await createTestApp({ databaseUrl: database.url });
    db = app.get<Db>(DATABASE);
    manager = await signIn(app, { role: 'manager' });
    admin = await signIn(app, { role: 'admin' });
  }, 60_000);

  afterAll(async () => {
    await app.close();
    await Promise.all(created.map((name) => dropDatabase(inject('adminUrl'), name)));
  });

  it('needs a session', async () => {
    for (const [method, url] of [
      ['GET', '/deals'],
      ['GET', '/deals/counts'],
      ['GET', `/deals/${ID}`],
      ['GET', '/deal-filters'],
      ['POST', '/deal-filters'],
      ['DELETE', `/deal-filters/${ID}`],
    ] as const) {
      expect((await call(method, url, { as: null })).statusCode).toBe(401);
    }
  });

  it('serves both roles', async () => {
    expect((await call('GET', '/deals', { as: manager })).statusCode).toBe(200);
    expect((await call('GET', '/deals', { as: admin })).statusCode).toBe(200);
    expect((await call('GET', '/deals/counts', { as: admin })).statusCode).toBe(200);
    expect((await call('GET', '/deal-filters', { as: admin })).statusCode).toBe(200);
  });

  it('refuses what cannot be read, and never fails on it', async () => {
    for (const url of [
      '/deals?view=x',
      '/deals?stages=won',
      '/deals?sort=price',
      '/deals?before=1_x',
      `/deals?sort=amount&before=moved_1_${ID}`,
      '/deals?tripMonth=2027-13',
      '/deals?tripMonth=0000-01',
      '/deals?minSilentDays=-1',
      '/deals?minIdleDays=x',
      `/deals?q=${'x'.repeat(101)}`,
      '/deals?q=a%00b',
      '/deals?destination=a%00b',
      '/deals?tag=a%00b',
      '/deals?assignee=someone',
      '/deals?source=tv',
      '/deals?q=a&q=b',
      '/deals/counts?view=x',
      '/deals/not-a-deal',
    ]) {
      expect((await call('GET', url)).statusCode, url).toBe(400);
    }
  });

  it('reads a cursor of the right form whatever its value, and never fails on it', async () => {
    for (const before of [
      `moved_999999999999999999_${ID}`,
      `silent_999999999999999999_${ID}`,
      `created_0_${ID}`,
      `stage_99_${ID}`,
      `tripFrom_999999_${ID}`,
      `tripFrom_-999999_${ID}`,
      `tripFrom_null_${ID}`,
      `amount_9999999999.99_${ID}`,
      `amount_null_${ID}`,
    ]) {
      const sort = before.slice(0, before.indexOf('_'));
      const res = await call('GET', `/deals?sort=${sort}&before=${before}`);
      expect(res.statusCode, before).toBe(200);
    }
  });

  it('takes several stages by a repeated key, and pages with the order of the cursor', async () => {
    const lead = await newDeal({ stage: 'lead', amount: 100, currency: 'USD' });
    const booked = await newDeal({ stage: 'booked', amount: 200, currency: 'USD' });
    await newDeal({ stage: 'discovery', amount: 300, currency: 'USD' });

    const res = await call('GET', '/deals?stages=lead&stages=booked&sort=amount');

    expect(res.statusCode).toBe(200);
    const page = DealsResponseSchema.parse(res.json());
    expect(page.deals.map((deal) => deal.id)).toEqual([booked, lead]);
    expect(page.nextBefore).toBeNull();
  });

  it("reads `me` as the manager of the session and the counters as the list's", async () => {
    const mine = await newDeal({ assignedManagerId: manager.manager.id });
    const theirs = await newDeal({ assignedManagerId: admin.manager.id });

    const asManager = DealsResponseSchema.parse((await call('GET', '/deals?assignee=me')).json());
    const asAdmin = DealsResponseSchema.parse(
      (await call('GET', '/deals?assignee=me', { as: admin })).json(),
    );
    const counts = DealCountsSchema.parse((await call('GET', '/deals/counts?assignee=me')).json());

    expect(asManager.deals.map((deal) => deal.id)).toEqual([mine]);
    expect(asAdmin.deals.map((deal) => deal.id)).toEqual([theirs]);
    expect(counts.total).toBe(1);
    expect(counts.counts.lead).toBe(1);
  });

  it('counts without narrowing by the stage it is given', async () => {
    const before = DealCountsSchema.parse((await call('GET', '/deals/counts')).json());

    const narrowed = DealCountsSchema.parse(
      (await call('GET', '/deals/counts?stages=lost&sort=amount&before=x')).json(),
    );

    expect(narrowed).toEqual(before);
  });

  it('shows the card of a deal, and 404 for one that does not exist', async () => {
    const id = await newDeal({ destination: 'Кемер' });

    const res = await call('GET', `/deals/${id.toUpperCase()}`);

    expect(res.statusCode).toBe(200);
    expect(DealCardSchema.parse(res.json())).toMatchObject({ id, destination: 'Кемер' });
    const missing = await call('GET', `/deals/${randomUUID()}`);
    expect(missing.statusCode).toBe(404);
    expect(codeOf(missing.json())).toBe('DEAL_NOT_FOUND');
  });

  describe('the saved filters', () => {
    const save = (name: string, filter: object = {}, as: SignedInManager = manager) =>
      call('POST', '/deal-filters', { as, body: { name, filter } });
    const filtersOf = async (as: SignedInManager) =>
      DealFiltersResponseSchema.parse((await call('GET', '/deal-filters', { as })).json()).filters;

    it('saves a filter, and lists only the own ones', async () => {
      const owner = await signIn(app, { role: 'manager' });
      const stranger = await signIn(app, { role: 'manager' });

      const res = await save('Мои лиды', { stages: ['lead'], assignee: 'me' }, owner);

      expect(res.statusCode).toBe(201);
      const view = DealFilterViewSchema.parse(res.json());
      expect(view).toMatchObject({
        name: 'Мои лиды',
        filter: { stages: ['lead'], assignee: 'me' },
      });
      expect(await filtersOf(owner)).toEqual([view]);
      expect(await filtersOf(stranger)).toEqual([]);
    });

    it('never stores the search: a filter with `q` or an unknown key is refused', async () => {
      const owner = await signIn(app, { role: 'manager' });

      for (const filter of [{ q: 'Айгуль' }, { phone: '996555123456' }, { sort: 'moved' }]) {
        const res = await save('С поиском', filter, owner);
        expect(res.statusCode).toBe(400);
        expect(codeOf(res.json())).toBe('VALIDATION_FAILED');
      }
      expect(
        await db
          .select()
          .from(savedDealFilters)
          .where(eq(savedDealFilters.managerId, owner.manager.id)),
      ).toEqual([]);
    });

    it('refuses a body it cannot read', async () => {
      const owner = await signIn(app, { role: 'manager' });

      for (const body of [
        {},
        { name: 'x' },
        { name: '', filter: {} },
        { name: 'x'.repeat(61), filter: {} },
        { name: 'x', filter: { stages: ['won'] } },
        { name: 'x', filter: {}, extra: 1 },
      ]) {
        expect(
          (await call('POST', '/deal-filters', { as: owner, body })).statusCode,
          JSON.stringify(body),
        ).toBe(400);
      }
    });

    it('takes a name once per manager', async () => {
      const owner = await signIn(app, { role: 'manager' });
      const stranger = await signIn(app, { role: 'manager' });

      expect((await save('Новые', {}, owner)).statusCode).toBe(201);
      const again = await save('Новые', {}, owner);

      expect(again.statusCode).toBe(409);
      expect(codeOf(again.json())).toBe(DealFilterErrorCode.nameTaken);
      expect((await save('Новые', {}, stranger)).statusCode).toBe(201);
    });

    it('keeps the limit, also under requests at once', async () => {
      const owner = await signIn(app, { role: 'manager' });

      const answers = await Promise.all(
        Array.from({ length: DEAL_FILTERS_MAX + 5 }, (_, index) =>
          save(`Фильтр ${index}`, {}, owner),
        ),
      );

      const saved = answers.filter((answer) => answer.statusCode === 201);
      const refused = answers.filter((answer) => answer.statusCode === 409);
      expect(saved).toHaveLength(DEAL_FILTERS_MAX);
      expect(refused).toHaveLength(5);
      expect(codeOf(refused[0]!.json())).toBe(DealFilterErrorCode.limitReached);
      expect(await filtersOf(owner)).toHaveLength(DEAL_FILTERS_MAX);
    });

    it('deletes only the own filter', async () => {
      const owner = await signIn(app, { role: 'manager' });
      const stranger = await signIn(app, { role: 'manager' });
      const { id } = DealFilterViewSchema.parse((await save('Удалить', {}, owner)).json());

      const foreign = await call('DELETE', `/deal-filters/${id}`, { as: stranger });
      expect(foreign.statusCode).toBe(404);
      expect(codeOf(foreign.json())).toBe(DealFilterErrorCode.notFound);
      expect(await filtersOf(owner)).toHaveLength(1);

      const own = await call('DELETE', `/deal-filters/${id.toUpperCase()}`, { as: owner });
      expect(own.statusCode).toBe(204);
      expect(await filtersOf(owner)).toEqual([]);
      expect((await call('DELETE', `/deal-filters/${id}`, { as: owner })).statusCode).toBe(404);
      expect((await call('DELETE', '/deal-filters/not-an-id', { as: owner })).statusCode).toBe(400);
    });
  });
});
```

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `pnpm vitest run apps/api/test/deals-api.int-spec.ts`

Expected: FAIL — маршрутов нет (404). Настоящий вывод: `Test Files  1 failed (1)`, `Tests  13 failed (13)`.

- [ ] **Step 3: Хранилище фильтров, контроллеры, модуль**

Создайте `apps/api/src/deals/deal-filters-store.ts`:

```ts
import { DEAL_FILTERS_MAX, type DealFilterCreate, type DealFilterView } from '@amin/contracts';
import { Inject, Injectable } from '@nestjs/common';
import { and, asc, eq, sql } from 'drizzle-orm';
import type pg from 'pg';
import { withoutCustomerData } from '../conversations/data-error.js';
import { type Db, withTransaction } from '../db/client.js';
import { DATABASE_POOL, InjectDb } from '../db/database.module.js';
import { managers, savedDealFilters } from '../db/schema.js';

/** A row of a filter as the API gives it. Only `SavedDealFilterSchema` writes the column. */
function viewOf(row: typeof savedDealFilters.$inferSelect): DealFilterView {
  return {
    id: row.id,
    name: row.name,
    filter: row.filter,
    createdAt: row.createdAt.toISOString(),
  };
}

/**
 * The saved filters of a manager (stage 8, part 3): each manager sees and deletes only their own.
 * The search is never among them (`SavedDealFilterSchema`).
 */
@Injectable()
export class DealFiltersStore {
  constructor(
    @InjectDb() private readonly db: Db,
    @Inject(DATABASE_POOL) private readonly pool: pg.Pool,
  ) {}

  /** The manager's filters, in the order they were saved. */
  async list(managerId: string): Promise<DealFilterView[]> {
    const rows = await withoutCustomerData('read the saved filters', () =>
      this.db
        .select()
        .from(savedDealFilters)
        .where(eq(savedDealFilters.managerId, managerId))
        .orderBy(asc(savedDealFilters.createdAt), asc(savedDealFilters.id)),
    );
    return rows.map(viewOf);
  }

  /**
   * Saves a filter. The manager's row is locked first: requests at once count one after another,
   * and the limit holds (`FOR NO KEY UPDATE` does not hold up references to the manager).
   */
  async create(
    managerId: string,
    { name, filter }: DealFilterCreate,
  ): Promise<DealFilterView | 'taken' | 'limit'> {
    return withoutCustomerData('save a filter', () =>
      withTransaction(this.pool, async (tx) => {
        await tx
          .select({ id: managers.id })
          .from(managers)
          .where(eq(managers.id, managerId))
          .for('no key update');
        const [counted] = await tx
          .select({ count: sql<number>`count(*)::int` })
          .from(savedDealFilters)
          .where(eq(savedDealFilters.managerId, managerId));
        if ((counted?.count ?? 0) >= DEAL_FILTERS_MAX) return 'limit';
        const [row] = await tx
          .insert(savedDealFilters)
          .values({ managerId, name, filter })
          .onConflictDoNothing({ target: [savedDealFilters.managerId, savedDealFilters.name] })
          .returning();
        return row === undefined ? 'taken' : viewOf(row);
      }),
    );
  }

  /** Deletes the manager's filter; false when they have no such filter. */
  async remove(managerId: string, id: string): Promise<boolean> {
    const rows = await withoutCustomerData('delete a saved filter', () =>
      this.db
        .delete(savedDealFilters)
        .where(and(eq(savedDealFilters.id, id), eq(savedDealFilters.managerId, managerId)))
        .returning({ id: savedDealFilters.id }),
    );
    return rows.length > 0;
  }
}
```

Создайте `apps/api/src/deals/deal-filters.controller.ts`:

```ts
import {
  type DealFilterCreate,
  DealFilterCreateSchema,
  DealFilterErrorCode,
  type DealFiltersResponse,
  type DealFilterView,
} from '@amin/contracts';
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpException,
  HttpStatus,
  Param,
  Post,
} from '@nestjs/common';
import * as z from 'zod';
import type { AuthContext } from '../auth/auth-context.js';
import { CurrentAuth, Roles } from '../auth/auth.decorators.js';
import { ZodValidationPipe } from '../http/zod-validation.pipe.js';
import { DealFiltersStore } from './deal-filters-store.js';

/**
 * An id that is not a UUID is a malformed request (400). Exported: ESLint's
 * `no-useless-assignment` does not see a use in the only parameter decorator of a file.
 */
export const idPipe = new ZodValidationPipe(z.uuid().transform((id) => id.toLowerCase()));

/** `GET`, `POST`, `DELETE /deal-filters` (stage 8, part 3): the manager's own saved filters. */
@Controller('deal-filters')
@Roles('manager', 'admin')
export class DealFiltersController {
  constructor(private readonly store: DealFiltersStore) {}

  @Get()
  async list(@CurrentAuth() auth: AuthContext): Promise<DealFiltersResponse> {
    return { filters: await this.store.list(auth.manager.id) };
  }

  @Post()
  async create(
    @Body(new ZodValidationPipe(DealFilterCreateSchema)) body: DealFilterCreate,
    @CurrentAuth() auth: AuthContext,
  ): Promise<DealFilterView> {
    const saved = await this.store.create(auth.manager.id, body);
    if (saved === 'taken') {
      throw new HttpException('A filter of this name exists', HttpStatus.CONFLICT, {
        errorCode: DealFilterErrorCode.nameTaken,
      });
    }
    if (saved === 'limit') {
      throw new HttpException('Too many saved filters', HttpStatus.CONFLICT, {
        errorCode: DealFilterErrorCode.limitReached,
      });
    }
    return saved;
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(@Param('id', idPipe) id: string, @CurrentAuth() auth: AuthContext): Promise<void> {
    if (!(await this.store.remove(auth.manager.id, id))) {
      throw new HttpException('No such saved filter', HttpStatus.NOT_FOUND, {
        errorCode: DealFilterErrorCode.notFound,
      });
    }
  }
}
```

Создайте `apps/api/src/deals/deals.controller.ts`:

```ts
import {
  type DealCard,
  type DealCounts,
  type DealCountsQuery,
  DealCountsQuerySchema,
  DealErrorCode,
  type DealsQuery,
  DealsQuerySchema,
  type DealsResponse,
} from '@amin/contracts';
import { Controller, Get, HttpException, HttpStatus, Param, Query } from '@nestjs/common';
import * as z from 'zod';
import type { AuthContext } from '../auth/auth-context.js';
import { CurrentAuth, Roles } from '../auth/auth.decorators.js';
import { ZodValidationPipe } from '../http/zod-validation.pipe.js';
import { DealCardReader } from './deal-card-reader.js';
import { DealsReader } from './deals-reader.js';

/**
 * An id that is not a UUID is a malformed request (400). Exported: ESLint's
 * `no-useless-assignment` does not see a use in the only parameter decorator of a file.
 */
export const idPipe = new ZodValidationPipe(z.uuid().transform((id) => id.toLowerCase()));

/**
 * The reading of the «Сделки» section (stage 8, part 3; the spec of the CRM, section 7): the list,
 * the counters, the card. Every signed-in manager of either role reads every deal (section 10).
 */
@Controller('deals')
@Roles('manager', 'admin')
export class DealsController {
  constructor(
    private readonly reader: DealsReader,
    private readonly cards: DealCardReader,
  ) {}

  @Get()
  list(
    @Query(new ZodValidationPipe(DealsQuerySchema)) query: DealsQuery,
    @CurrentAuth() auth: AuthContext,
  ): Promise<DealsResponse> {
    return this.reader.list(query, auth.manager.id);
  }

  @Get('counts')
  counts(
    @Query(new ZodValidationPipe(DealCountsQuerySchema)) query: DealCountsQuery,
    @CurrentAuth() auth: AuthContext,
  ): Promise<DealCounts> {
    return this.reader.counts(query, auth.manager.id);
  }

  @Get(':id')
  async card(@Param('id', idPipe) id: string): Promise<DealCard> {
    const card = await this.cards.card(id);
    if (card === undefined) {
      throw new HttpException('No such deal', HttpStatus.NOT_FOUND, {
        errorCode: DealErrorCode.notFound,
      });
    }
    return card;
  }
}
```

Создайте `apps/api/src/deals/deals-admin.module.ts`:

```ts
import { Module } from '@nestjs/common';
import { DealCardReader } from './deal-card-reader.js';
import { DealFiltersController } from './deal-filters.controller.js';
import { DealFiltersStore } from './deal-filters-store.js';
import { DealsController } from './deals.controller.js';
import { DealsReader } from './deals-reader.js';

/**
 * The «Сделки» section (stage 8), in the web role only: the reading of the deals and the saved
 * filters. The job `deal.sweep` lives in the worker. The database comes from its global module.
 */
@Module({
  controllers: [DealsController, DealFiltersController],
  providers: [DealsReader, DealCardReader, DealFiltersStore],
})
export class DealsAdminModule {}
```

Подключить модуль:

```bash
python3 - <<'PY'
from pathlib import Path
p = Path('apps/api/src/web.module.ts')
text = p.read_text()
pairs = [
    (
        "import { DatabaseModule } from './db/database.module.js';\n",
        "import { DatabaseModule } from './db/database.module.js';\nimport { DealsAdminModule } from './deals/deals-admin.module.js';\n",
    ),
    (
        "        LeadsAdminModule,\n",
        "        LeadsAdminModule,\n        DealsAdminModule,\n",
    ),
]
for old, new in pairs:
    if text.count(old) != 1:
        raise SystemExit(f'{text.count(old)} places for {old[:60]!r}')
    text = text.replace(old, new)
p.write_text(text)
print('web.module.ts updated')
PY
```

Expected: `web.module.ts updated`.

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `pnpm vitest run apps/api/test/deals-api.int-spec.ts`

Expected: PASS. Настоящий вывод: `Tests  14 passed (14)`.

- [ ] **Step 5: Прогнать все проверки**

Run: `pnpm check`

Expected: код 0. Настоящий результат — код 1 из-за известных падений под нагрузкой, см. строку 4 таблицы в начале плана.

- [ ] **Step 6: Коммит**

```bash
git add apps/api/src/deals apps/api/src/web.module.ts apps/api/test/deals-api.int-spec.ts
git commit -m "feat(crm): the routes of reading deals and the saved filters of a manager

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---
### Task 5: Замер, документация, итоговая сверка

**Files:**
- Create: `apps/api/test/deals-speed.int-spec.ts`
- Modify: `docs/superpowers/specs/2026-10-05-travel-platform-design.md`, `docs/superpowers/specs/2026-11-09-crm-funnel-design.md`, `docs/superpowers/plans/2026-11-09-stage-8/README.md`

- [ ] **Step 1: Тест и замер скорости**

Создайте `apps/api/test/deals-speed.int-spec.ts`:

```ts
import { appendFileSync, writeFileSync } from 'node:fs';
import { DealCountsQuerySchema, DealsQuerySchema } from '@amin/contracts';
import { sql, type SQL } from 'drizzle-orm';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { createDb, type Db } from '../src/db/client.js';
import { runMigrations } from '../src/db/migrate.js';
import { managers } from '../src/db/schema.js';
import { dealCountsQuery, DealsReader, dealsPageQuery } from '../src/deals/deals-reader.js';
import { createDatabase, dropDatabase } from './support/db-admin.js';

/** Where the plans and the times of a measurement go; unset — no measurement. */
const MEASURE_FILE = process.env['DEALS_MEASURE'];
/** A sanity bound for the suite on a busy machine; the targets are checked alone. */
const SUITE_BOUND_MS = 2_000;
/** The targets of section 12 of the spec of the CRM, ms. No number there for the closed deals. */
const LIST_TARGET_MS = 50;
const SEARCH_TARGET_MS = 100;
const RUNS = 3;

const median = (values: readonly number[]) =>
  [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)] ?? 0;

/**
 * The reading of the deals on the volume of section 12: 20 000 deals, 5 000 of them open, 500 held by
 * the manager. `DEALS_MEASURE=<file>` writes the times and the plans there and holds the scenarios
 * that have a target to it.
 */
describe('the speed of reading the deals', () => {
  let databaseName: string;
  let pool: pg.Pool;
  let db: Db;
  let reader: DealsReader;
  let manager: string;

  beforeAll(async () => {
    const database = await createDatabase(inject('adminUrl'), 'amin_migrate');
    databaseName = database.name;
    await runMigrations(database.url);
    pool = new pg.Pool({ connectionString: database.url, max: 4 });
    db = createDb(pool);
    reader = new DealsReader(db);
    const [row] = await db
      .insert(managers)
      .values({ email: 'speed@example.com', name: 'Speed', passwordHash: 'x', role: 'manager' })
      .returning({ id: managers.id });
    manager = row!.id;
    const client = await pool.connect();
    try {
      await client.query(
        `CREATE TEMP TABLE seed AS
           SELECT i, uuidv7() AS customer_id, uuidv7() AS conversation_id, uuidv7() AS deal_id
           FROM generate_series(1, 20000) i`,
      );
      await client.query(`
        INSERT INTO customers (id, name, phone, source)
          SELECT customer_id, 'Клиент ' || i, '99655' || lpad(i::text, 7, '0'),
            CASE WHEN i % 3 = 0 THEN 'ad' END
          FROM seed
      `);
      await client.query(`
        INSERT INTO customer_tags (customer_id, tag)
          SELECT customer_id, 'vip' FROM seed WHERE i % 10 = 0
      `);
      await client.query(`
        INSERT INTO conversations
          (id, customer_id, channel, mode, created_at, last_message_at, last_customer_message_at)
        SELECT conversation_id, customer_id,
          CASE WHEN i % 4 = 0 THEN 'instagram' ELSE 'whatsapp' END, 'ai',
          now() - interval '90 days',
          now() - (i % 1000) * interval '1 hour',
          now() - (i % 900) * interval '1 hour'
        FROM seed
      `);
      await client.query(
        `INSERT INTO deals
           (id, customer_id, conversation_id, stage, stage_changed_at, touched_at, facts_since,
            created_at, assigned_manager_id, destination, trip_from, trip_to, amount, currency,
            lost_reason, lost_from_stage, closed_at)
         SELECT deal_id, customer_id, conversation_id,
           CASE
             WHEN i <= 5000 THEN (ARRAY['new_contact','discovery','offers_shown','tour_chosen','lead','booked','paid','in_trip'])[(i % 8) + 1]
             WHEN i % 2 = 0 THEN 'lost'
             ELSE 'returned'
           END,
           now() - (i % 700) * interval '1 hour',
           now() - (i % 800) * interval '1 hour',
           now() - interval '90 days',
           now() - (i % 2000) * interval '1 hour',
           CASE WHEN i <= 500 THEN $1::uuid END,
           CASE WHEN i % 5 = 0 THEN 'Кемер' ELSE 'Анталья' END,
           DATE '2027-01-01' + (i % 300),
           DATE '2027-01-08' + (i % 300),
           (i % 3000) + 100,
           'USD',
           CASE WHEN i > 5000 AND i % 2 = 0 THEN 'other' END,
           CASE WHEN i > 5000 AND i % 2 = 0 THEN 'lead' END,
           CASE WHEN i > 5000 THEN now() - (i % 2000) * interval '1 hour' END
         FROM seed`,
        [manager],
      );
      await client.query(`
        INSERT INTO deal_events (deal_id, at, kind, actor, to_stage)
          SELECT deal_id, now() - (i % 700) * interval '1 hour', 'created', 'auto', 'new_contact'
          FROM seed
      `);
      await client.query(`
        INSERT INTO deal_events (deal_id, at, kind, actor, to_stage)
          SELECT deal_id, now() - (i % 600) * interval '1 hour', 'stage', 'auto', 'discovery'
          FROM seed WHERE i <= 5000
      `);
      await client.query('ANALYZE');
    } finally {
      client.release();
    }
  }, 120_000);

  afterAll(async () => {
    await pool.end();
    await dropDatabase(inject('adminUrl'), databaseName);
  });

  const page = (raw: Record<string, unknown>) => DealsQuerySchema.parse(raw);
  const counted = (raw: Record<string, unknown>) => DealCountsQuerySchema.parse(raw);
  /** A list: a target, or none for the closed deals, which section 12 gives no number for. */
  const SCENARIOS: readonly {
    name: string;
    target: number | null;
    run: () => Promise<unknown>;
    plan: () => SQL;
  }[] = [
    {
      name: 'list, open, by the last move',
      target: LIST_TARGET_MS,
      run: () => reader.list(page({}), manager),
      plan: () => dealsPageQuery(db, page({}), manager).getSQL(),
    },
    {
      name: 'list, mine',
      target: LIST_TARGET_MS,
      run: () => reader.list(page({ assignee: 'me' }), manager),
      plan: () => dealsPageQuery(db, page({ assignee: 'me' }), manager).getSQL(),
    },
    {
      name: "list, mine or nobody's",
      target: LIST_TARGET_MS,
      run: () => reader.list(page({ assignee: 'mine_or_none' }), manager),
      plan: () => dealsPageQuery(db, page({ assignee: 'mine_or_none' }), manager).getSQL(),
    },
    {
      name: 'list, open, two stages',
      target: LIST_TARGET_MS,
      run: () => reader.list(page({ stages: ['lead', 'booked'] }), manager),
      plan: () => dealsPageQuery(db, page({ stages: ['lead', 'booked'] }), manager).getSQL(),
    },
    {
      name: 'list, open, silent over 3 days',
      target: LIST_TARGET_MS,
      run: () => reader.list(page({ minSilentDays: 3, sort: 'silent' }), manager),
      plan: () => dealsPageQuery(db, page({ minSilentDays: 3, sort: 'silent' }), manager).getSQL(),
    },
    {
      name: 'list, open, by the amount',
      target: LIST_TARGET_MS,
      run: () => reader.list(page({ sort: 'amount' }), manager),
      plan: () => dealsPageQuery(db, page({ sort: 'amount' }), manager).getSQL(),
    },
    {
      name: 'list, open, a tag',
      target: LIST_TARGET_MS,
      run: () => reader.list(page({ tag: 'vip' }), manager),
      plan: () => dealsPageQuery(db, page({ tag: 'vip' }), manager).getSQL(),
    },
    {
      name: 'counters, open',
      target: LIST_TARGET_MS,
      run: () => reader.counts(counted({}), manager),
      plan: () => dealCountsQuery(db, counted({}), manager).getSQL(),
    },
    {
      name: 'counters, mine',
      target: LIST_TARGET_MS,
      run: () => reader.counts(counted({ assignee: 'me' }), manager),
      plan: () => dealCountsQuery(db, counted({ assignee: 'me' }), manager).getSQL(),
    },
    {
      name: "counters, mine or nobody's",
      target: LIST_TARGET_MS,
      run: () => reader.counts(counted({ assignee: 'mine_or_none' }), manager),
      plan: () => dealCountsQuery(db, counted({ assignee: 'mine_or_none' }), manager).getSQL(),
    },
    {
      name: 'list, search by a name',
      target: SEARCH_TARGET_MS,
      run: () => reader.list(page({ q: 'Клиент 1234' }), manager),
      plan: () => dealsPageQuery(db, page({ q: 'Клиент 1234' }), manager).getSQL(),
    },
    {
      name: 'list, search by a number',
      target: SEARCH_TARGET_MS,
      run: () => reader.list(page({ q: '9965500123' }), manager),
      plan: () => dealsPageQuery(db, page({ q: '9965500123' }), manager).getSQL(),
    },
    {
      name: 'counters, search by a name',
      target: SEARCH_TARGET_MS,
      run: () => reader.counts(counted({ q: 'Клиент 1234' }), manager),
      plan: () => dealCountsQuery(db, counted({ q: 'Клиент 1234' }), manager).getSQL(),
    },
    {
      name: 'list, closed, by the last move',
      target: null,
      run: () => reader.list(page({ view: 'closed' }), manager),
      plan: () => dealsPageQuery(db, page({ view: 'closed' }), manager).getSQL(),
    },
    {
      name: 'list, all, by the last move',
      target: null,
      run: () => reader.list(page({ view: 'all' }), manager),
      plan: () => dealsPageQuery(db, page({ view: 'all' }), manager).getSQL(),
    },
    {
      name: 'counters, all',
      target: null,
      run: () => reader.counts(counted({ view: 'all' }), manager),
      plan: () => dealCountsQuery(db, counted({ view: 'all' }), manager).getSQL(),
    },
  ];

  it('reads the list and the counters quickly', async () => {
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
        const { rows } = await db.execute<{ 'QUERY PLAN': string }>(
          sql`EXPLAIN (ANALYZE, BUFFERS) ${scenario.plan()}`,
        );
        appendFileSync(
          MEASURE_FILE,
          `\n--- ${scenario.name}: ${median(times).toFixed(1)} ms (${times
            .map((time) => time.toFixed(1))
            .join(', ')})\n${rows.map((row) => row['QUERY PLAN']).join('\n')}\n`,
        );
      }
    }
    for (const { name, target, ms } of results) {
      if (MEASURE_FILE !== undefined && target !== null) {
        expect(ms, name).toBeLessThanOrEqual(target);
      } else {
        expect(ms, name).toBeLessThanOrEqual(SUITE_BOUND_MS);
      }
    }
  }, 120_000);
});
```

Run: `DEALS_MEASURE=<файл> pnpm vitest run apps/api/test/deals-speed.int-spec.ts`

Expected: PASS, медиана каждого сценария с целью — не больше цели. **Настоящий замер (20 000 сделок, 5 000 открытых, 500 у менеджера; медиана трёх чтений после прогрева, три запуска подряд; `load` 4):**

| Сценарий | Цель, мс | Медианы трёх запусков, мс | `Execution Time` последнего, мс | Как читает `deals` |
| --- | --- | --- | --- | --- |
| Список, открытые, `moved` | 50 | 31,6 / 30,4 / 31,3 | 27,8 | `deals_open_customer_key` |
| Список, «мои» | 50 | 14,8 / 14,3 / 15,1 | 11,0 | `deals_open_assigned_idx` |
| Список, «мои и ничьи» | 50 | 29,9 / 30,0 / 30,8 | 28,3 | `deals_open_customer_key` |
| Список, две стадии | 50 | 18,1 / 18,7 / 18,6 | 15,5 | `deals_open_customer_key` |
| Список, молчат больше 3 дней, `silent` | 50 | 31,3 / 31,6 / 39,1 | 39,6 | `deals_open_customer_key` |
| Список, `amount` | 50 | 28,8 / 28,5 / 30,2 | 27,1 | `deals_open_customer_key` |
| Список, метка | 50 | 12,5 / 11,8 / 12,5 | 5,8 | `deals_open_customer_key`, `customer_tags` |
| Счётчики, открытые | 50 | 12,4 / 12,4 / 12,8 | 14,8 | `deals_open_customer_key` |
| Счётчики, «мои» | 50 | 7,5 / 7,3 / 7,8 | 8,2 | `deals_open_assigned_idx` |
| Счётчики, «мои и ничьи» | 50 | 12,9 / 12,9 / 13,2 | 14,8 | `deals_open_customer_key` |
| Поиск по имени, список | 100 | 46,7 / 49,2 / 47,3 | 41,5 | `deals_open_customer_key`, полный просмотр `customers` |
| Поиск по номеру, список | 100 | 22,5 / 22,9 / 23,3 | 19,8 | то же |
| Поиск по имени, счётчики | 100 | 43,5 / 43,3 / 45,0 | 42,0 | то же |
| Список, закрытые, `moved` | нет | 56,9 / 61,1 / 58,9 | 57,0 | полный просмотр `deals` |
| Список, все, `moved` | нет | 64,0 / 63,4 / 65,7 | 67,0 | полный просмотр `deals` |
| Счётчики, все | нет | 23,6 / 23,6 / 24,1 | 28,7 | полный просмотр `deals` |

Все цели достигнуты, индекс GIN не нужен. Закрытые и все — 57–65 мс: цели в разделе 12 у них нет, это перенос в раздел 8 карты.

Если цель раздела 12 не достигнута — не обходить: записать числа и решение в план и согласовать индекс с координатором (раздел 12 разрешает GIN с `pg_trgm` для поиска только по замеру больше 100 мс).

Run: `pnpm vitest run apps/api/test/deals-speed.int-spec.ts`

Expected: PASS — `Test Files  1 passed (1)`, `Tests  1 passed (1)`.

- [ ] **Step 2: Правки документов**

```bash
python3 - <<'PY'
from pathlib import Path

def edit(path, pairs):
    p = Path(path)
    text = p.read_text()
    for old, new in pairs:
        if text.count(old) != 1:
            raise SystemExit(f'{path}: {text.count(old)} places for {old[:60]!r}')
        text = text.replace(old, new)
    p.write_text(text)

edit('docs/superpowers/specs/2026-10-05-travel-platform-design.md', [
    (
        "| `GET /leads`, `GET /leads/:id`, `POST /leads`, `PATCH /leads/:id` | Заявки: список, создание менеджером вручную, смена статуса |\n",
        """| `GET /leads`, `GET /leads/:id`, `POST /leads`, `PATCH /leads/:id` | Заявки: список, создание менеджером вручную, смена статуса |
| `GET /deals`, `GET /deals/counts`, `GET /deals/:id` | Сделки (этап 8): список с фильтрами, сортировкой и курсором, счётчики по стадиям при тех же фильтрах, карточка |
| `GET/POST/DELETE /deal-filters` | Сохранённые фильтры сделок своего менеджера (этап 8); строка поиска не сохраняется |
""",
    ),
])
edit('docs/superpowers/specs/2026-11-09-crm-funnel-design.md', [
    (
        "основная заявка и остальные заявки сделки кратко, заметки, история (последние 100) |",
        "основная заявка и остальные заявки сделки кратко, заметки клиента (последние 100, новые сверху; у каждой — на какой сделке написана), история (последние 100) |",
    ),
    (
        "`view` (`open` по умолчанию, `closed`, `all`), `stages[]`, `assignee` (`me`, `none`, id)",
        "`view` (`open` по умолчанию, `closed`, `all`), `stages` (ключ повторяется: `stages=lead&stages=booked`), `assignee` (`me`, `none`, `mine_or_none` — мои и ничьи, id; без параметра — все, панель по умолчанию шлёт `mine_or_none`)",
    ),
    (
        "`q` (подстрока по именам клиента и номеру; только цифры — по номеру).",
        "`q` (подстрока по именам клиента и номеру; только цифры — по номеру, в том числе записанный с `+`, пробелами, скобками и дефисами). Канал, движение и молчание считаются по диалогу сделки.",
    ),
    (
        "Сортировка — белый список: `moved` (по умолчанию, новые сверху), `silent`, `stage`, `tripFrom`, `amount`, `created`. Сумма сортируется в своей валюте, без пересчёта [решение автора].",
        "Сортировка — белый список, у каждой одно направление: `moved` (по умолчанию) и `created` — новые сверху, `silent` — дольше всех молчит сверху, `stage` — по порядку воронки, `tripFrom` — ближние сверху, `amount` — большие сверху; пустые значения — в конце. Сумма сортируется в своей валюте, без пересчёта [решение автора]. Курсор — `<sort>_<значение>_<id>`, годится только для своей сортировки.",
    ),
    (
        "список и счётчики ≤ 50 мс, «Сегодня» ≤ 100 мс,",
        "список и счётчики вида «Открытые» ≤ 50 мс (с поиском `q` — ≤ 100 мс); у видов «Закрытые» и «Все» цели нет [решение автора], замер — в плане части 3; «Сегодня» ≤ 100 мс,",
    ),
    (
        "кроме случая другой не отменённой заявки с непрошедшей поездкой (`paid`) | 13 |\n",
        """кроме случая другой не отменённой заявки с непрошедшей поездкой (`paid`) | 13 |
| 19 | В карточке сделки — все заметки клиента (последние 100), у каждой `dealId` | 7 |
| 20 | У сортировки одно направление; диалог без сообщения клиента молчит с момента создания | 7.1 |
| 21 | Сохранённый фильтр — строгий объект: `q`, `sort` и любой неизвестный ключ — 400 | 4.2, 7.1 |
| 22 | Цель 50 мс — только у вида «Открытые» (с поиском `q` — 100 мс); у «Закрытых» и «Всех» цели нет, замер 57–65 мс записан в плане части 3 | 12 |
""",
    ),
])
edit('docs/superpowers/plans/2026-11-09-stage-8/README.md', [
    (
        "| Отдельная мелкая правка |\n",
        """| Отдельная мелкая правка |
| Часть 3 | Вид по умолчанию на экране «Сделки» — «мои и ничьи»: панель шлёт `assignee=mine_or_none`, в API значения по умолчанию нет (вопрос 11, решение владельца) | Часть 5 |
| Часть 3 | Форма сохранения фильтра убирает `q` и `sort`: сервер отказывает 400 на любой неизвестный ключ. Готовые фильтры «Мои новые» и «Молчат больше 3 дней» — константы панели. При смене сортировки `before` сбрасывается: курсор другой сортировки — 400 | Часть 5 |
| Часть 3 | `deals_closed_idx` не обслуживает ни одну сортировку белого списка: вид «Закрытые» считает выражение `moved` по всем закрытым сделкам. Если время растёт — сортировка по `closed_at` или денормализация, по замеру | Раздел 8 карты |
| Часть 3 | Курсор `tripFrom` держит шесть цифр дня от 1970: `PATCH /deals/:id` ограничивает `tripFrom`/`tripTo` разумным окном лет, иначе дата после 4707 года ломает следующую страницу (400) | Часть 4 |
| Часть 3 | Адрес списка не содержит пустых параметров: `q=`, `destination=`, `tag=`, `tripMonth=`, `channel=`, `stages=` — 400, `minSilentDays=` и `minIdleDays=` читаются как 0 | Часть 5 |
| Часть 3 | «Показать ещё» склеивает страницы по `id`: если значение сортировки сделки изменилось между запросами, она может прийти второй раз или не прийти до перечитывания | Часть 5 |
| Часть 3 | Нестабильный тест `manager-actions.spec.tsx › opens an account and shows its password once`: первый тест файла ждёт ленивую загрузку раздела дольше 1 с под нагрузкой; поднять ожидание `findByRole` или `asyncUtilTimeout` в `src/test/setup.ts` | Отдельная мелкая правка |
""",
    ),
    (
        "иначе заметка, ожидавшая стирание, записывается после него | Часть 8 |",
        "иначе заметка, ожидавшая стирание, записывается после него | Часть 4 (заметки), часть 8 (метки) |",
    ),
])
print('docs updated')
PY
```

Expected: `docs updated`.

- [ ] **Step 3: Пустой diff по путям AI**

Run: `git diff main -- apps/api/src/ai apps/api/src/channels/message-sender.ts apps/api/src/channels/outgoing-messages.ts apps/api/src/conversations/conversations-store.ts | wc -l`

Expected: `0`.

- [ ] **Step 4: Прогнать все проверки**

Run: `pnpm check`

Expected: код 0. Настоящий результат — код 1 из-за известных падений под нагрузкой, см. строку 5 таблицы в начале плана.

- [ ] **Step 5: Сверка файлов с планом**

Run: `node "/Users/gulbadam/Desktop/Own/untitled folder/.superpowers/stage3-wip/plan-tools/check-files.mjs" docs/superpowers/plans/2026-11-09-stage-8/03-deals-read.md .`

Expected: `12 files, 0 problem(s)`.

- [ ] **Step 6: Коммит**

```bash
git add apps/api/test/deals-speed.int-spec.ts docs
git commit -m "docs(crm): the reading of deals in the main spec, the measurements, carry-overs of part 3

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```
