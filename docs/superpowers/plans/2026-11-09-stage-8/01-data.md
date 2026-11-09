# Этап 8, часть 1. Данные и перенос: таблицы CRM, миграция `0046_crm_deals`, триггеры, стирание — Implementation Plan

> **For agentic workers:** порядок работы — только `docs/superpowers/PROCESS.md`. План применён автором один раз к рабочей ветке; эта ветка и сливается. Повторно план не применять.

**Основа — `main` `c1d1382` плюс два документа этапа (`stage-8-map`, `917cd26`).** Рабочая ветка `stage-8-part-1`. **Миграция `0046_crm_deals`.** До части — 46 миграций, последняя `0045_instagram_channel`.

**Goal:** В базе есть сделки, их история, заметки, метки клиентов и сохранённые фильтры; существующие заявки и диалоги безопасно перенесены в сделки на живой базе; изменения сделок объявляются панелям; стирание клиента учитывает новые данные. Экранов и задачи `deal.sweep` в этой части нет.

**Architecture:** Контракты (`packages/contracts/src/deals.ts`) задают списки значений, `schema.ts` повторяет их, тест сверяет. Вся база — одна транзакционная миграция `0046`: таблицы и индексы, перенос двумя командами с изменяющими CTE (сделка, привязка заявок, источник клиента и событие истории — одной командой, поэтому повтор не трогает уже перенесённого клиента), затем триггеры `deals_notify_change`, `customer_notes_notify_change`, `customer_tags_notify_change`. Стирание — в транзакции `CustomerErasure.#erase`, порядок блокировок клиент → диалоги → сделки.

**Tech Stack:** TypeScript 6, Drizzle ORM 0.45, PostgreSQL 18, Vitest 5, zod. Новых зависимостей и переменных окружения нет.

**Spec:** `docs/superpowers/specs/2026-11-09-crm-funnel-design.md` — разделы 3, 4, 9, 11.1, 12, 13, 17; карта: `docs/superpowers/plans/2026-11-09-stage-8/README.md`, строка 1 раздела 4.

**Откуда взят код плана.** Текст написан сразу с полным кодом по `917cd26`; код отдельно не собирался. Затем план применён один раз (`apply-step.mjs`), коммит на задачу; числа и падения ниже — из этого прогона.

**Решения части** (спецификация их не задаёт):

| Что | Значение | Почему |
| --- | --- | --- |
| `touched_at` | `NOT NULL DEFAULT now()`; у перенесённых — `created_at` | В спецификации не помечено «пусто»; значение времени переноса испортило бы «дни без движения» |
| Все заявки отменены: сумма, даты, куда | По самой новой отменённой заявке | Основной заявки по правилу 4.1 нет, а учёт проигранной сделки без суммы бесполезен |
| `lost_from_stage` при переносе | `lead` | Проверка требует значения; клиент дошёл до заявки |
| Оплаченная прошедшая поездка и другая не отменённая заявка, чья поездка ещё не кончилась | Сделка остаётся открытой на `paid`, а не `returned` | Иначе заявка, которая ещё может состояться, оказалась бы привязанной к закрытой сделке и выпала из воронки. Заявка с прошедшей датой не считается: она не должна держать сделку открытой навсегда. Основная заявка остаётся по правилу 4.1 |
| Время стадии при переносе | `lost` — последнее событие заявок; `returned` — дата возврата, `in_trip` — дата вылета (полночь по Бишкеку, не раньше `created_at`); иначе — последняя смена статуса основной заявки (нет — её создание) | Раздел 13 требует верных «дней без движения»; `closed_at` по дате возврата нужен тихому сроку раздела 4.3 |
| `destination` при переносе | `nullif(left(btrim(resort_name), 100), '')` | У `offers.resort_name` нет ограничения длины: без этого миграция упала бы на проверке 1–100 |
| Клиент с двумя диалогами без заявок | Одна сделка: диалог с самым новым сообщением клиента | Частичный уникальный индекс |
| Ответственный у сделки из диалога без заявок | Пусто, ставит первый прогон задачи | Раздел 5.5: так в истории появится событие `assigned` |
| `customers.source = 'instagram'` | Ставит и миграция, если диалог сделки в Instagram и поле пусто | Раздел 4.2: «при создании сделки» |
| Событие истории при переносе | Одно: `created`, `auto`, `migration`, `to_stage` — итоговая стадия, `at` — `created_at` | Фильтр повтора и история карточки |
| Событие закрытия при стирании | `lost`, `auto`, `fact` пуст | Спецификация не даёт кода факта |
| `customer_tags.customer_id` | Каскад, как `customer_identities` | Спецификация не задаёт |
| `lost_comment` | 1–2000, только у `lost` | Предел как у `deal_events.comment` |
| Проверки `trip_from <= trip_to` нет | — | `offers.nights` не ограничен, миграция не должна падать на данных поставщика |

**Часть готова, когда** задачи закоммичены, `pnpm check` — код 0, `check-files.mjs` — 0 расхождений.

## Global Constraints

1. Файлы `apps/api/src/ai/**`, `channels/message-sender.ts`, `channels/outgoing-messages.ts`, `conversations/conversations-store.ts` не меняются.
2. В журнал и события — только id, коды и числа.
3. Миграция только добавляет; старый код работает поверх новой схемы.
4. Стёртые клиенты сделок не получают, их заявки остаются с пустым `deal_id` (К2).

## Review Focus

1. **Перенос** (задача 3): основная заявка, стадия по датам, повтор, стёртые, отсутствие падений на настоящих данных.
2. **Блокировки миграции**: всё в одной транзакции, `ALTER` на `customers` и `leads` держит `ACCESS EXCLUSIVE` до конца; время — замер задачи 3.
3. **Стирание** (задача 4): порядок блокировок, что закрывается, что очищается, повтор.
4. **Решение про `paid` при живой заявке** — единственное отступление от буквы раздела 13.

**Сколько тестов проходит после каждой задачи.** До части — `Tests  3701 passed (3701)`, `Test Files  399 passed (399)`:

| После задачи | `Tests` и `Test Files` |
| --- | --- |
| 1 | `Tests  3707` (`3705 passed`, `2 failed` — по времени под нагрузкой: `samo-prices.spec.ts › a large answer` и `waha-pipeline.int-spec.ts › answers in the order of a person`, ожидание 14 с; отдельно оба файла — `64 passed`), `Test Files  400` |
| 2 | `Tests  3730 passed (3730)`, `Test Files  401 passed (401)` |
| 3 | `Tests  3752 passed (3752)`, `Test Files  403 passed (403)` в прогоне автора; четыре теста исправлений проверки добавляют к этому числу 4 (полный прогон на этой задаче не повторялся) |
| 4 | `Tests  3755` (`3754 passed`, `1 failed` — разовое `ai-turn-lead.int-spec.ts › makes no lead at a new price…`: порядок строк `tool_calls`; файл этой частью не затронут, отдельно три прогона по `5 passed`), `Test Files  403` в прогоне автора; пять тестов исправлений проверки добавляют к этому числу 5 (полный прогон на этой задаче не повторялся) |
| 5 | Прогон автора: `Tests  3755` (`3754 passed`, `1 failed` — известное ложное `samo-prices.spec.ts › a large answer`, отдельно `60 passed`), `Test Files  403`; `pnpm build` отдельно — код 0; `git diff main` по путям AI — 0 строк. После исправлений проверки: `pnpm check` — код 1, `Tests  3759` (`3752 passed`, `7 failed`), `Test Files  403` (`397 passed`, `6 failed`), `Duration  5342.23s`: компьютер спал с закрытой крышкой с 18:14 до 19:31 посреди прогона. Упали `samo-prices.spec.ts › a large answer`, `schema.int-spec.ts › deletes the sessions of a manager…` (`canceling statement due to statement timeout`), `manager-actions.spec.tsx › opens an account…`, `settings-page.spec.tsx › says when nothing has been changed yet`, `search-budget.spec.tsx › warns that the budget…`, две `search-page.spec.tsx` (ожидание 5000 мс). Эти шесть файлов отдельно — `Test Files  6 passed (6)`, `Tests  119 passed (119)`. Итоговая проверка на `68b5ac6`, компьютер не спал: `pnpm check` — код 0, `Tests  3759 passed`, `Test Files  403 passed`. Тест итоговой проверки добавляет к этому числу 1: всего 3760 (выведено, полный прогон после него не повторялся) |

---
### Task 1: Контракты сделок, события реального времени, решение К6

**Files:**
- Create: `packages/contracts/src/deals.ts`, `packages/contracts/src/deals.spec.ts`
- Modify: `packages/contracts/src/index.ts`, `packages/contracts/src/realtime.ts`, `packages/contracts/src/realtime.spec.ts`, `apps/api/src/realtime/realtime-server.ts`, `apps/admin/src/realtime/use-realtime.ts`, спецификация CRM

- [ ] **Step 1: Убедиться, что основа — та, на которой написан план**

```bash
while read -r hash file; do [ "$(git hash-object "$file")" = "$hash" ] || echo "ОТЛИЧАЕТСЯ: $file"; done <<'EOF2'
bd00b116914a3bdf28892400c0f432e7eacbb2f4 apps/api/src/db/schema.ts
c591c16cfa99515b6d4efd84c199920968525581 packages/contracts/src/realtime.ts
bfd9d7a5cff9e140faeed1c993c62a7584985afa packages/contracts/src/realtime.spec.ts
3313acd2cd4964f5536ff0a62b9d2cce9abb8286 packages/contracts/src/index.ts
bccfe1733e1e6e08947e44f8a9557d1dfa61b522 apps/api/src/realtime/realtime-server.ts
19989b53efb25380c8e09f71d31221307682f9bf apps/admin/src/realtime/use-realtime.ts
5ff3afb00c31e64ebc69c172c9a5257c1a518c5f apps/api/src/conversations/customer-erasure.ts
aa3dc1dba52ef05811ea13f1f395f3c65ae4288a apps/api/test/migrate.int-spec.ts
2ca05fbd5e571b87a441c0917733b2cceb03d8ec apps/api/test/database.int-spec.ts
bb79286d9da9bae7c971d0655e83ad94cf1b73b5 apps/api/test/schema.int-spec.ts
53a3f5070e281fc9cc8c8a35a024ee2abfe6721c apps/api/test/hotel-tables.int-spec.ts
8a207a0ea830ddb3c2163212a799627f14dc0d17 apps/api/test/customer-erase-api.int-spec.ts
5c6886c720f2c10f734ae1876666ac626ea0b43f docs/superpowers/specs/2026-11-09-crm-funnel-design.md
804993798bcedeb761f34ffd326785400828497d docs/superpowers/specs/2026-10-05-travel-platform-design.md
EOF2
echo checked
```

Expected: одна строка `checked`, ни одной `ОТЛИЧАЕТСЯ`.

- [ ] **Step 2: Написать падающие тесты**

Создайте `packages/contracts/src/deals.spec.ts`:

```ts
import { describe, expect, it } from 'vitest';
import {
  CUSTOMER_SOURCES,
  DEAL_ALL_LOST_REASONS,
  DEAL_ALL_STAGES,
  DEAL_CLOSED_STAGES,
  DEAL_EVENT_FACTS,
  DEAL_EVENT_KINDS,
  DEAL_LOST_REASONS,
  DEAL_SERVICE_LOST_REASONS,
  DEAL_STAGES,
} from './deals.js';

describe('the values of a deal', () => {
  it('orders the stages, with `lost` outside the order', () => {
    expect(DEAL_STAGES).toEqual([
      'new_contact',
      'discovery',
      'offers_shown',
      'tour_chosen',
      'lead',
      'booked',
      'paid',
      'in_trip',
      'returned',
    ]);
    expect(DEAL_ALL_STAGES).toEqual([...DEAL_STAGES, 'lost']);
    expect(DEAL_CLOSED_STAGES).toEqual(['returned', 'lost']);
  });

  it('offers a manager five reasons; the service ones are apart', () => {
    expect(DEAL_LOST_REASONS).toEqual([
      'expensive',
      'wrong_dates',
      'competitor',
      'silent',
      'other',
    ]);
    expect(DEAL_SERVICE_LOST_REASONS).toEqual(['customer_erased', 'merged']);
    expect(DEAL_ALL_LOST_REASONS).toEqual([...DEAL_LOST_REASONS, ...DEAL_SERVICE_LOST_REASONS]);
  });

  it('names the events of the history and where a customer came from', () => {
    expect(DEAL_EVENT_KINDS).toEqual([
      'created',
      'stage',
      'assigned',
      'details',
      'lost',
      'reopened',
      'comment',
    ]);
    expect(DEAL_EVENT_FACTS).toContain('migration');
    expect(CUSTOMER_SOURCES).toEqual([
      'ad',
      'referral',
      'instagram',
      'whatsapp',
      'repeat',
      'other',
    ]);
  });
});
```

Затем тест событий (скрипт):

```bash
python3 - <<'PY'
from pathlib import Path
p = Path('packages/contracts/src/realtime.spec.ts')
text = p.read_text()
old = "    { type: 'resync' },\n"
new = """    { type: 'deal.created', dealId: ID, customerId: ID },
    { type: 'deal.updated', dealId: ID, customerId: ID },
    { type: 'customer.updated', customerId: ID },
    { type: 'resync' },
"""
if text.count(old) != 1:
    raise SystemExit('realtime.spec.ts: anchor')
p.write_text(text.replace(old, new))
print('realtime.spec.ts updated')
PY
```

Expected: `realtime.spec.ts updated`.

- [ ] **Step 3: Убедиться, что тесты падают**

Run: `pnpm vitest run packages/contracts/src/deals.spec.ts packages/contracts/src/realtime.spec.ts`

Expected: FAIL — `Test Files  2 failed (2)`, `Tests  3 failed | 10 passed (13)`: `deals.spec.ts` — `Cannot find module './deals.js'`; `realtime.spec.ts` — `reads deal.created`, `reads deal.updated`, `reads customer.updated` (`ZodError`).

- [ ] **Step 4: Контракты**

Создайте `packages/contracts/src/deals.ts`:

```ts
/*
 * The deals of the CRM (stage 8; the spec of the CRM, sections 3 and 4): one way of a customer from
 * the first message to the trip. The lists of values are the API's tables' own (a test checks that
 * the two agree).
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
```

Затем события, индекс контрактов, адресаты и панель (скрипт):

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

edit('packages/contracts/src/index.ts', [
    ("export * from './customer-erase.js';\n", "export * from './customer-erase.js';\nexport * from './deals.js';\n"),
])
edit('packages/contracts/src/realtime.ts', [
    (
        """ * - `resync` — the server may have missed changes""",
        """ * - `deal.created`, `deal.updated` — a deal changed, `customer.updated` — the notes or the tags of
 *   a customer changed (stage 8, part 1);
 * - `resync` — the server may have missed changes""",
    ),
    (
        """  z.object({ type: z.literal('system.alerts') }),
""",
        """  z.object({ type: z.literal('system.alerts') }),
  z.object({ type: z.literal('deal.created'), dealId: z.uuid(), customerId: z.uuid() }),
  z.object({ type: z.literal('deal.updated'), dealId: z.uuid(), customerId: z.uuid() }),
  z.object({ type: z.literal('customer.updated'), customerId: z.uuid() }),
""",
    ),
])
edit('apps/api/src/realtime/realtime-server.ts', [
    (
        """  'system.alerts': ['admin'],
""",
        """  'system.alerts': ['admin'],
  // Every manager sees every deal and customer, as the leads (stage 8, part 1).
  'deal.created': ['manager', 'admin'],
  'deal.updated': ['manager', 'admin'],
  'customer.updated': ['manager', 'admin'],
""",
    ),
])
edit('apps/admin/src/realtime/use-realtime.ts', [
    (
        """    case 'resync':
      add(CONVERSATIONS_KEY);
""",
        """    // The screens of the deals and the customers read these (stage 8, parts 5–8); none yet.
    case 'deal.created':
    case 'deal.updated':
    case 'customer.updated':
      return;
    case 'resync':
      add(CONVERSATIONS_KEY);
""",
    ),
])
print('contracts updated')
PY
```

Expected: `contracts updated`.

- [ ] **Step 5: Убедиться, что тесты проходят**

Run: `pnpm vitest run packages/contracts/src/deals.spec.ts packages/contracts/src/realtime.spec.ts`

Expected: PASS — `Test Files  2 passed (2)`, `Tests  16 passed (16)`.

- [ ] **Step 6: Документация — решение К6**

```bash
python3 - <<'PY'
from pathlib import Path
p = Path('docs/superpowers/specs/2026-11-09-crm-funnel-design.md')
text = p.read_text()
pairs = [
    (
        "- **Во всех случаях** `created_at` и `stage_changed_at` — момент создания, поэтому новая сделка не бывает застрявшей сразу, а факты старше `facts_since` её не поднимают.\n",
        "- **Во всех случаях** `created_at` и `stage_changed_at` — момент создания, поэтому новая сделка не бывает застрявшей сразу, а факты старше `facts_since` её не поднимают.\n\n**`facts_since` сделки, созданной вручную** (`POST /deals`) — `now()` [решение координатора].\n",
    ),
    (
        "Решения координатора (пять пробелов, найденных при чтении спецификации):",
        "Решения координатора (пробелы, найденные при чтении спецификации):",
    ),
    (
        "| К5 | Оплаченная заявка не даёт закрыть сделку при отмене основной: сделка открыта, основной становится оплаченная; у `PATCH /leads/:id` нет `confirmPaid` | 4.1, 5.6 |\n",
        "| К5 | Оплаченная заявка не даёт закрыть сделку при отмене основной: сделка открыта, основной становится оплаченная; у `PATCH /leads/:id` нет `confirmPaid` | 4.1, 5.6 |\n| К6 | `facts_since` сделки, созданной вручную (`POST /deals`), — `now()` | 4.3, 7 |\n",
    ),
]
for old, new in pairs:
    if text.count(old) != 1:
        raise SystemExit(f'{text.count(old)} places for {old[:50]!r}')
    text = text.replace(old, new)
p.write_text(text)
print('spec updated')
PY
```

Expected: `spec updated`.

- [ ] **Step 7: Прогнать все проверки**

Run: `pnpm check`

Expected: код 0.

- [ ] **Step 8: Коммит**

```bash
git add packages/contracts/src apps/api/src/realtime/realtime-server.ts apps/admin/src/realtime/use-realtime.ts docs/superpowers/specs/2026-11-09-crm-funnel-design.md docs/superpowers/plans/2026-11-09-stage-8/01-data.md
git commit -m "feat(crm): the values of a deal and the events deal.created, deal.updated, customer.updated

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---
### Task 2: Таблицы и индексы — миграция 0046, без переноса

**Files:**
- Create: `apps/api/drizzle/0046_crm_deals.sql`, `apps/api/drizzle/meta/0046_snapshot.json` (drizzle-kit), `apps/api/test/support/deal-seed.ts`, `apps/api/test/deals-tables.int-spec.ts`
- Modify: `apps/api/src/db/schema.ts`, `apps/api/drizzle/meta/_journal.json` (drizzle-kit), `apps/api/test/support/lead-fixtures.ts`, тесты со списками таблиц и индексов

- [ ] **Step 1: Написать падающие тесты**

Создайте `apps/api/test/support/deal-seed.ts`:

```ts
import { randomUUID } from 'node:crypto';
import type pg from 'pg';

const QUERY = { departure: 'Бишкек', country: 'Турция' };

/**
 * Rows of the tables as they stood before migration 0046, by plain SQL: a test of the transfer
 * writes them into a database that does not have the new columns yet.
 */
export class DealSeed {
  #supplierId: string | undefined;
  #searchId: string | undefined;
  #rank = 0;

  constructor(private readonly client: pg.Client) {}

  async customer(values: { erasedAt?: Date } = {}): Promise<string> {
    const { rows } = await this.client.query<{ id: string }>(
      'INSERT INTO customers (erased_at) VALUES ($1) RETURNING id',
      [values.erasedAt ?? null],
    );
    return rows[0]!.id;
  }

  async manager(): Promise<string> {
    const { rows } = await this.client.query<{ id: string }>(
      `INSERT INTO managers (email, name, password_hash, role)
       VALUES ($1, 'Менеджер', 'x', 'manager') RETURNING id`,
      [`seed-${randomUUID()}@example.test`],
    );
    return rows[0]!.id;
  }

  async conversation(
    customerId: string,
    values: {
      channel?: 'whatsapp' | 'instagram';
      preexisting?: boolean;
      createdAt?: Date;
      lastCustomerMessageAt?: Date | null;
      assignedManagerId?: string;
    } = {},
  ): Promise<string> {
    const { rows } = await this.client.query<{ id: string }>(
      `INSERT INTO conversations
         (customer_id, channel, mode, preexisting, created_at, last_customer_message_at,
          last_message_at, assigned_manager_id)
       VALUES ($1, $2, 'ai', $3, $4, $5, $5, $6) RETURNING id`,
      [
        customerId,
        values.channel ?? 'whatsapp',
        values.preexisting ?? false,
        values.createdAt ?? new Date('2026-01-01T00:00:00Z'),
        values.lastCustomerMessageAt ?? null,
        values.assignedManagerId ?? null,
      ],
    );
    return rows[0]!.id;
  }

  /** An offer of a search of this seed. */
  async offer(
    values: { checkIn?: string; nights?: number; resortName?: string } = {},
  ): Promise<string> {
    if (this.#supplierId === undefined) {
      const supplier = await this.client.query<{ id: string }>(
        "SELECT id FROM suppliers WHERE code = 'kompas'",
      );
      this.#supplierId = supplier.rows[0]!.id;
      const search = await this.client.query<{ id: string }>(
        `INSERT INTO searches (query, query_hash, partial, result_count, supplier_results, duration_ms)
         VALUES ($1, $2, false, 1, '[]', 10) RETURNING id`,
        [JSON.stringify(QUERY), `seed-${randomUUID()}`],
      );
      this.#searchId = search.rows[0]!.id;
    }
    const { rows } = await this.client.query<{ id: string }>(
      `INSERT INTO offers
         (search_id, rank, supplier_id, external_offer_id, request, hotel_external_id, hotel_name,
          resort_external_id, resort_name, room, meal, check_in, nights, adults, price, currency,
          hotel_availability, flight_there, flight_back, raw)
       VALUES ($1, $2, $3, '0x1', '{}', '1', 'Hotel', '2', $4, 'STD', 'AI', $5, $6, 2, 1000, 'USD',
               'yes', 'yes', 'yes', '{}')
       RETURNING id`,
      [
        this.#searchId,
        (this.#rank += 1),
        this.#supplierId,
        values.resortName ?? 'Кемер',
        values.checkIn ?? '2030-06-01',
        values.nights ?? 7,
      ],
    );
    return rows[0]!.id;
  }

  async lead(
    customerId: string,
    conversationId: string,
    values: {
      status?: 'new' | 'in_progress' | 'booked' | 'paid' | 'cancelled';
      createdAt?: Date;
      offerId?: string;
      checkIn?: string;
      nights?: number;
      resortName?: string;
      priceAtSearch?: number;
      priceAtRecheck?: number | null;
      assignedManagerId?: string;
    } = {},
  ): Promise<string> {
    const offerId =
      values.offerId ??
      (await this.offer({
        checkIn: values.checkIn,
        nights: values.nights,
        resortName: values.resortName,
      }));
    const recheck = values.priceAtRecheck === undefined ? 1_000 : values.priceAtRecheck;
    const at = values.createdAt ?? new Date('2026-02-01T00:00:00Z');
    const { rows } = await this.client.query<{ id: string }>(
      `INSERT INTO leads
         (conversation_id, customer_id, offer_id, source, status, price_at_search, price_at_recheck,
          recheck_status, currency, customer_name, assigned_manager_id, created_at, updated_at)
       VALUES ($1, $2, $3, 'ai', $4, $5, $6, $7, 'USD', 'Айгуль', $8, $9, $9) RETURNING id`,
      [
        conversationId,
        customerId,
        offerId,
        values.status ?? 'new',
        values.priceAtSearch ?? 900,
        recheck,
        recheck === null ? 'unavailable' : 'same',
        values.assignedManagerId ?? null,
        at,
      ],
    );
    return rows[0]!.id;
  }

  async leadEvent(leadId: string, from: string | null, to: string, at: Date): Promise<void> {
    await this.client.query(
      'INSERT INTO lead_events (lead_id, from_status, to_status, created_at) VALUES ($1, $2, $3, $4)',
      [leadId, from, to, at],
    );
  }
}
```

Создайте `apps/api/test/deals-tables.int-spec.ts`:

```ts
import {
  CUSTOMER_SOURCES as API_CUSTOMER_SOURCES,
  DEAL_ALL_LOST_REASONS as API_DEAL_ALL_LOST_REASONS,
  DEAL_ALL_STAGES as API_DEAL_ALL_STAGES,
  DEAL_EVENT_ACTORS as API_DEAL_EVENT_ACTORS,
  DEAL_EVENT_FACTS as API_DEAL_EVENT_FACTS,
  DEAL_EVENT_KINDS as API_DEAL_EVENT_KINDS,
  DEAL_STAGE_SOURCES as API_DEAL_STAGE_SOURCES,
} from '@amin/contracts';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { runMigrations } from '../src/db/migrate.js';
import * as schema from '../src/db/schema.js';
import { createDatabase, dropDatabase } from './support/db-admin.js';
import { DealSeed } from './support/deal-seed.js';
import { reopenMigrationsFrom } from './support/migrations.js';

/** The constraint a statement broke; undefined when it went through. */
async function brokenConstraint(work: Promise<unknown>): Promise<string | undefined> {
  try {
    await work;
    return undefined;
  } catch (error) {
    if (error instanceof pg.DatabaseError) return error.constraint;
    throw error;
  }
}

/** What migration 0046 gives the CRM (stage 8, part 1), in a database of its own. */
describe('the tables of the CRM', () => {
  const created: string[] = [];
  let url: string;
  let client: pg.Client;
  let seed: DealSeed;

  beforeAll(async () => {
    const database = await createDatabase(inject('adminUrl'), 'amin_migrate');
    created.push(database.name);
    url = database.url;
    await runMigrations(url);
    client = new pg.Client({ connectionString: url });
    await client.connect();
    seed = new DealSeed(client);
  });

  afterAll(async () => {
    await client.end();
    await Promise.all(created.map((name) => dropDatabase(inject('adminUrl'), name)));
  });

  const owner = async () => {
    const customerId = await seed.customer();
    return { customerId, conversationId: await seed.conversation(customerId) };
  };

  const insertDeal = (
    who: { customerId: string; conversationId: string },
    values: Record<string, unknown> = {},
  ) => {
    const row: Record<string, unknown> = {
      customer_id: who.customerId,
      conversation_id: who.conversationId,
      stage: 'new_contact',
      facts_since: new Date(),
      ...values,
    };
    const columns = Object.keys(row);
    return client.query<{ id: string }>(
      `INSERT INTO deals (${columns.join(', ')})
       VALUES (${columns.map((_, index) => `$${index + 1}`).join(', ')}) RETURNING id`,
      Object.values(row),
    );
  };

  const LOST = {
    stage: 'lost',
    lost_reason: 'silent',
    lost_from_stage: 'lead',
    closed_at: new Date(),
  };

  it('keeps the same lists of values as the contracts', () => {
    expect([...schema.DEAL_ALL_STAGES]).toEqual([...API_DEAL_ALL_STAGES]);
    expect([...schema.DEAL_STAGE_SOURCES]).toEqual([...API_DEAL_STAGE_SOURCES]);
    expect([...schema.DEAL_ALL_LOST_REASONS]).toEqual([...API_DEAL_ALL_LOST_REASONS]);
    expect([...schema.DEAL_EVENT_KINDS]).toEqual([...API_DEAL_EVENT_KINDS]);
    expect([...schema.DEAL_EVENT_ACTORS]).toEqual([...API_DEAL_EVENT_ACTORS]);
    expect([...schema.DEAL_EVENT_FACTS]).toEqual([...API_DEAL_EVENT_FACTS]);
    expect([...schema.CUSTOMER_SOURCES]).toEqual([...API_CUSTOMER_SOURCES]);
  });

  it.each([
    ['deals_stage_check', { stage: 'nowhere' }],
    ['deals_stage_source_check', { stage_source: 'robot' }],
    ['deals_destination_check', { destination: '' }],
    ['deals_destination_check', { destination: 'х'.repeat(101) }],
    ['deals_amount_check', { amount: 100 }],
    ['deals_amount_check', { currency: 'USD' }],
    ['deals_amount_check', { amount: -1, currency: 'USD' }],
    ['deals_lost_check', { stage: 'lost', lost_from_stage: 'lead', closed_at: new Date() }],
    ['deals_lost_check', { stage: 'lost', lost_reason: 'silent', closed_at: new Date() }],
    ['deals_lost_check', { lost_reason: 'silent' }],
    ['deals_lost_check', { lost_comment: 'почему' }],
    ['deals_lost_reason_check', { ...LOST, lost_reason: 'bored' }],
    ['deals_lost_from_stage_check', { ...LOST, lost_from_stage: 'lost' }],
    ['deals_lost_comment_check', { ...LOST, lost_comment: '' }],
    ['deals_closed_check', { stage: 'returned' }],
    ['deals_closed_check', { closed_at: new Date() }],
  ])('refuses by %s: %j', async (constraint, values) => {
    expect(await brokenConstraint(insertDeal(await owner(), values))).toBe(constraint);
  });

  it('takes a lost deal, a returned one and one with its details', async () => {
    expect(await brokenConstraint(insertDeal(await owner(), LOST))).toBeUndefined();
    expect(
      await brokenConstraint(
        insertDeal(await owner(), { stage: 'returned', closed_at: new Date() }),
      ),
    ).toBeUndefined();
    expect(
      await brokenConstraint(
        insertDeal(await owner(), {
          destination: 'Кемер',
          amount: 1200.5,
          currency: 'USD',
          trip_from: '2030-06-01',
          trip_to: '2030-06-08',
        }),
      ),
    ).toBeUndefined();
  });

  it('holds one open deal per customer, closed ones aside', async () => {
    const who = await owner();
    await insertDeal(who, LOST);
    await insertDeal(who, { stage: 'returned', closed_at: new Date() });
    await insertDeal(who);

    expect(await brokenConstraint(insertDeal(who, { stage: 'lead' }))).toBe(
      'deals_open_customer_key',
    );
  });

  it('keeps a deal with its customer, conversation and leads; a manager goes from it', async () => {
    const who = await owner();
    const manager = await seed.manager();
    const lead = await seed.lead(who.customerId, who.conversationId);
    const deal = (await insertDeal(who, { assigned_manager_id: manager })).rows[0]!.id;
    await client.query('UPDATE leads SET deal_id = $1 WHERE id = $2', [deal, lead]);
    await client.query(
      "INSERT INTO deal_events (deal_id, kind, actor) VALUES ($1, 'created', 'auto')",
      [deal],
    );

    expect(await brokenConstraint(client.query('DELETE FROM deals WHERE id = $1', [deal]))).toBe(
      'leads_deal_id_deals_id_fk',
    );
    expect(
      await brokenConstraint(client.query('DELETE FROM customers WHERE id = $1', [who.customerId])),
    ).toMatch(/_customer_id_customers_id_fk$/);

    await client.query('DELETE FROM managers WHERE id = $1', [manager]);
    const kept = await client.query<{ assigned_manager_id: string | null }>(
      'SELECT assigned_manager_id FROM deals WHERE id = $1',
      [deal],
    );
    expect(kept.rows).toEqual([{ assigned_manager_id: null }]);

    await client.query('UPDATE leads SET deal_id = NULL WHERE id = $1', [lead]);
    await client.query('DELETE FROM deals WHERE id = $1', [deal]);
    const events = await client.query('SELECT 1 FROM deal_events WHERE deal_id = $1', [deal]);
    expect(events.rows).toEqual([]);
  });

  it('checks the history, the notes, the tags, the filters and the source', async () => {
    const who = await owner();
    const deal = (await insertDeal(who)).rows[0]!.id;
    const event = (values: { kind?: string; actor?: string; fact?: string; comment?: string }) =>
      client.query(
        'INSERT INTO deal_events (deal_id, kind, actor, fact, comment) VALUES ($1, $2, $3, $4, $5)',
        [
          deal,
          values.kind ?? 'stage',
          values.actor ?? 'auto',
          values.fact ?? null,
          values.comment ?? null,
        ],
      );
    expect(await brokenConstraint(event({ kind: 'moved' }))).toBe('deal_events_kind_check');
    expect(await brokenConstraint(event({ actor: 'ai' }))).toBe('deal_events_actor_check');
    expect(await brokenConstraint(event({ fact: 'text' }))).toBe('deal_events_fact_check');
    expect(await brokenConstraint(event({ comment: '' }))).toBe('deal_events_comment_check');

    expect(
      await brokenConstraint(
        client.query("INSERT INTO customer_notes (customer_id, text) VALUES ($1, '')", [
          who.customerId,
        ]),
      ),
    ).toBe('customer_notes_text_check');

    const tag = (value: string) =>
      client.query('INSERT INTO customer_tags (customer_id, tag) VALUES ($1, $2)', [
        who.customerId,
        value,
      ]);
    expect(await brokenConstraint(tag('VIP'))).toBe('customer_tags_tag_check');
    expect(await brokenConstraint(tag('х'.repeat(41)))).toBe('customer_tags_tag_check');
    expect(await brokenConstraint(tag('vip'))).toBeUndefined();
    expect(await brokenConstraint(tag('vip'))).toBe('customer_tags_pkey');

    const manager = await seed.manager();
    const filter = (name: string) =>
      client.query(
        "INSERT INTO saved_deal_filters (manager_id, name, filter) VALUES ($1, $2, '{}')",
        [manager, name],
      );
    expect(await brokenConstraint(filter(''))).toBe('saved_deal_filters_name_check');
    expect(await brokenConstraint(filter('Мои'))).toBeUndefined();
    expect(await brokenConstraint(filter('Мои'))).toBe('saved_deal_filters_manager_id_name_key');

    const source = (column: string, value: string) =>
      client.query(`UPDATE customers SET ${column} = $1 WHERE id = $2`, [value, who.customerId]);
    expect(await brokenConstraint(source('source', 'tv'))).toBe('customers_source_check');
    expect(await brokenConstraint(source('source_note', ''))).toBe('customers_source_note_check');
  });

  it('indexes the open deals, the closed ones and the leads apart', async () => {
    const { rows } = await client.query<{ indexname: string; indexdef: string }>(
      `SELECT indexname, indexdef FROM pg_indexes
        WHERE indexname = ANY($1) ORDER BY indexname`,
      [
        [
          'conversations_waiting_idx',
          'deals_closed_idx',
          'deals_open_customer_key',
          'deals_payment_due_idx',
          'leads_deal_id_idx',
          'leads_unlinked_idx',
        ],
      ],
    );
    const definition = (name: string) => rows.find((row) => row.indexname === name)!.indexdef;

    expect(rows).toHaveLength(6);
    expect(definition('deals_open_customer_key')).toContain('UNIQUE');
    expect(definition('deals_open_customer_key')).toContain('returned');
    expect(definition('deals_closed_idx')).toContain('(closed_at, id)');
    expect(definition('deals_payment_due_idx')).toContain("stage = 'booked'");
    expect(definition('leads_deal_id_idx')).toContain('deal_id IS NOT NULL');
    expect(definition('leads_unlinked_idx')).toContain('deal_id IS NULL');
    expect(definition('conversations_waiting_idx')).toContain(
      'last_message_at = last_customer_message_at',
    );
  });

  it('runs 0046 again over itself, keeping the rows', async () => {
    const who = await owner();
    const deal = (await insertDeal(who)).rows[0]!.id;

    expect(await reopenMigrationsFrom(client, '0046_crm_deals')).toBe(1);
    expect(await runMigrations(url)).toEqual({ applied: 1 });

    const kept = await client.query('SELECT 1 FROM deals WHERE id = $1', [deal]);
    expect(kept.rows).toHaveLength(1);
    expect(await brokenConstraint(insertDeal(who))).toBe('deals_open_customer_key');
  });
});
```

Затем прежние тесты и фикстуры (скрипт):

```bash
python3 - <<'PY'
from pathlib import Path

def edit(path, pairs):
    p = Path(path)
    text = p.read_text()
    for old, new, times in pairs:
        if text.count(old) != times:
            raise SystemExit(f'{path}: {text.count(old)} places for {old[:60]!r}, expected {times}')
        text = text.replace(old, new)
    p.write_text(text)

TABLES = [
    (
        """      'customer_identities',
      'customers',
      'destination_calendar',
""",
        """      'customer_identities',
      'customer_notes',
      'customer_tags',
      'customers',
      'deal_events',
      'deals',
      'destination_calendar',
""",
        1,
    ),
    (
        """      'prompts',
      'searches',
""",
        """      'prompts',
      'saved_deal_filters',
      'searches',
""",
        1,
    ),
]
edit('apps/api/test/migrate.int-spec.ts', TABLES + [
    ("expect(result).toEqual({ applied: 46 });", "expect(result).toEqual({ applied: 47 });", 1),
    ("[{ count: '46' }]", "[{ count: '47' }]", 3),
    ("[{ applied: 46 }, { applied: 0 }]", "[{ applied: 47 }, { applied: 0 }]", 1),
    (
        "'DROP TABLE prompts, ai_test_turns, tool_calls, ai_runs, ai_turns, conversation_offers, lead_events, leads',",
        "'DROP TABLE saved_deal_filters, customer_tags, customer_notes, deal_events, prompts, ai_test_turns, tool_calls, ai_runs, ai_turns, conversation_offers, lead_events, leads, deals',",
        1,
    ),
])
edit('apps/api/test/database.int-spec.ts', TABLES)
edit('apps/api/test/schema.int-spec.ts', [
    (
        """      'conversations_unread_idx',
""",
        """      'conversations_unread_idx',
      'conversations_waiting_idx',
""",
        1,
    ),
    (
        """      'customer_identities_pkey',
      'customers_phone_idx',
      'customers_pkey',
""",
        """      'customer_identities_pkey',
      'customer_notes_customer_id_idx',
      'customer_notes_deal_id_idx',
      'customer_notes_pkey',
      'customer_tags_pkey',
      'customer_tags_tag_idx',
      'customers_phone_idx',
      'customers_pkey',
      'deal_events_deal_id_idx',
      'deal_events_pkey',
      'deals_closed_idx',
      'deals_conversation_id_idx',
      'deals_customer_id_idx',
      'deals_open_assigned_idx',
      'deals_open_customer_key',
      'deals_open_stage_idx',
      'deals_payment_due_idx',
      'deals_pkey',
""",
        1,
    ),
    (
        """      'leads_customer_id_idx',
      'leads_offer_id_idx',
      'leads_pkey',
      'leads_status_created_at_idx',
""",
        """      'leads_customer_id_idx',
      'leads_deal_id_idx',
      'leads_offer_id_idx',
      'leads_pkey',
      'leads_status_created_at_idx',
      'leads_unlinked_idx',
""",
        1,
    ),
    (
        """      'prompts_pkey',
      'searches_conversation_id_idx',
""",
        """      'prompts_pkey',
      'saved_deal_filters_manager_id_name_key',
      'saved_deal_filters_pkey',
      'searches_conversation_id_idx',
""",
        1,
    ),
])
edit('apps/api/test/schema.int-spec.ts', [
    (
        "'TRUNCATE TABLE manager_sessions, settings, settings_history, lead_events, leads,",
        "'TRUNCATE TABLE manager_sessions, settings, settings_history, customer_notes, deal_events, lead_events, leads, deals,",
        1,
    ),
])
edit('apps/api/test/hotel-tables.int-spec.ts', [
    ("expect(reopened).toBe(6);", "expect(reopened).toBe(7);", 1),
    ("expect(again).toEqual({ applied: 6 });", "expect(again).toEqual({ applied: 7 });", 1),
])
edit('apps/api/test/support/lead-fixtures.ts', [
    (
        """  conversations,
  customers,
  leads,
""",
        """  conversations,
  customerNotes,
  customers,
  deals,
  leads,
""",
        1,
    ),
    (
        """      await this.db.delete(leads).where(inArray(leads.customerId, this.customerIds));
""",
        """      await this.db.delete(leads).where(inArray(leads.customerId, this.customerIds));
      await this.db
        .delete(customerNotes)
        .where(inArray(customerNotes.customerId, this.customerIds));
      await this.db.delete(deals).where(inArray(deals.customerId, this.customerIds));
""",
        1,
    ),
])
print('tests updated')
PY
```

Expected: `tests updated`.

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `pnpm vitest run apps/api/test/deals-tables.int-spec.ts apps/api/test/migrate.int-spec.ts apps/api/test/database.int-spec.ts apps/api/test/schema.int-spec.ts apps/api/test/hotel-tables.int-spec.ts`

Expected: FAIL — `Test Files  5 failed (5)`, `Tests  29 failed | 26 passed (55)`: `relation "deals" does not exist`, `table "saved_deal_filters" does not exist`, `expected undefined to be 'deals_stage_check'` и другие проверки, `expected { applied: 46 } to deeply equal { applied: 47 }`, `expected 6 to be 7`, `expected [ …(125) ] to deeply equal [ …(145) ]`.

- [ ] **Step 3: Схема**

```bash
python3 - <<'PY'
from pathlib import Path

p = Path('apps/api/src/db/schema.ts')
text = p.read_text()
pairs = [
    (
        """  numeric,
  pgTable,
  smallint,
""",
        """  numeric,
  pgTable,
  primaryKey,
  smallint,
""",
    ),
    (
        """/** A customer: one person, whatever channels they wrote through. */
""",
        """/** Where a customer came from (stage 8): `CUSTOMER_SOURCES` of @amin/contracts (a test checks). */
export const CUSTOMER_SOURCES = [
  'ad',
  'referral',
  'instagram',
  'whatsapp',
  'repeat',
  'other',
] as const;
export const CUSTOMER_SOURCE_NOTE_MAX = 200;

/** A customer: one person, whatever channels they wrote through. */
""",
    ),
    (
        """    erasedAt: timestamp('erased_at', { withTimezone: true }),
    createdAt: createdAt(),
""",
        """    erasedAt: timestamp('erased_at', { withTimezone: true }),
    /** Where the customer came from (stage 8); empty — not known. Stays after an erasure. */
    source: text('source', { enum: CUSTOMER_SOURCES }),
    /** A manager's words about the source (which advert): goes with an erasure. */
    sourceNote: text('source_note'),
    createdAt: createdAt(),
""",
    ),
    (
        """    check(
      'customers_manual_name_check',
      sql`char_length(${t.manualName}) between 1 and ${sql.raw(String(CUSTOMER_MANUAL_NAME_MAX))}`,
    ),
""",
        """    check(
      'customers_manual_name_check',
      sql`char_length(${t.manualName}) between 1 and ${sql.raw(String(CUSTOMER_MANUAL_NAME_MAX))}`,
    ),
    check('customers_source_check', sql`${t.source} in ${sqlList(CUSTOMER_SOURCES)}`),
    check(
      'customers_source_note_check',
      sql`char_length(${t.sourceNote}) between 1 and ${sql.raw(String(CUSTOMER_SOURCE_NOTE_MAX))}`,
    ),
""",
    ),
    (
        """    index('conversations_unread_idx')
      .on(t.lastMessageAt)
      .where(sql`${t.unreadCount} > 0`),
""",
        """    index('conversations_unread_idx')
      .on(t.lastMessageAt)
      .where(sql`${t.unreadCount} > 0`),
    // «Сегодня» (stage 8): the conversations of a manager whose last word is the customer's.
    index('conversations_waiting_idx')
      .on(t.lastCustomerMessageAt)
      .where(
        sql`${t.status} = 'open' and ${t.mode} = 'human' and ${t.lastMessageAt} = ${t.lastCustomerMessageAt}`,
      ),
""",
    ),
    (
        """    note: text('note'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex('leads_conversation_id_offer_id_key').on(t.conversationId, t.offerId),
""",
        """    note: text('note'),
    /**
     * The deal of the lead (stage 8). Empty until `deal.sweep` links it, within a minute: a lead is
     * made on the AI's way, where the CRM writes nothing. Empty for good when the customer's data
     * were erased before it was linked.
     */
    dealId: uuid('deal_id').references((): AnyPgColumn => deals.id, { onDelete: 'restrict' }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex('leads_conversation_id_offer_id_key').on(t.conversationId, t.offerId),
    index('leads_deal_id_idx')
      .on(t.dealId)
      .where(sql`${t.dealId} is not null`),
    index('leads_unlinked_idx')
      .on(t.createdAt)
      .where(sql`${t.dealId} is null`),
""",
    ),
    (
        """/*
 * The knowledge base of the AI (spec, section 4 «Управление»""",
        """/*
 * The CRM (stage 8; the spec of the CRM, section 4). The lists are those of @amin/contracts (a test
 * checks that they agree).
 */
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
export const DEAL_ALL_STAGES = [...DEAL_STAGES, 'lost'] as const;
export const DEAL_STAGE_SOURCES = ['auto', 'manager'] as const;
export const DEAL_ALL_LOST_REASONS = [
  'expensive',
  'wrong_dates',
  'competitor',
  'silent',
  'other',
  'customer_erased',
  'merged',
] as const;
export const DEAL_EVENT_KINDS = [
  'created',
  'stage',
  'assigned',
  'details',
  'lost',
  'reopened',
  'comment',
] as const;
export const DEAL_EVENT_ACTORS = ['auto', 'manager'] as const;
export const DEAL_EVENT_FACTS = [
  'customer_message',
  'ai_or_manager_reply',
  'offers_shown',
  'offer_chosen',
  'lead_created',
  'lead_status',
  'migration',
] as const;

/**
 * One way of a customer from the first message to the trip. At most one open deal per customer
 * (`deals_open_customer_key`); a lead is an account of one tour, the deal is the way. No
 * `updated_at`: `synced_at` changes every minute.
 */
export const deals = pgTable(
  'deals',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    // No cascade: a customer or a conversation with deals is never deleted.
    customerId: uuid('customer_id')
      .notNull()
      .references(() => customers.id),
    /** The conversation the customer wrote to last. */
    conversationId: uuid('conversation_id')
      .notNull()
      .references(() => conversations.id),
    /** The deal before this one, of a customer who came back. */
    previousDealId: uuid('previous_deal_id').references((): AnyPgColumn => deals.id),
    stage: text('stage', { enum: DEAL_ALL_STAGES }).notNull(),
    /** `manager` — the job leaves the stage alone. */
    stageSource: text('stage_source', { enum: DEAL_STAGE_SOURCES }).notNull().default('auto'),
    stageChangedAt: timestamp('stage_changed_at', { withTimezone: true }).notNull().defaultNow(),
    /** Facts older than this do not move the stage. */
    factsSince: timestamp('facts_since', { withTimezone: true }).notNull(),
    assignedManagerId: uuid('assigned_manager_id').references(() => managers.id, {
      onDelete: 'set null',
    }),
    destination: text('destination'),
    tripFrom: date('trip_from', { mode: 'string' }),
    tripTo: date('trip_to', { mode: 'string' }),
    amount: numeric('amount', { precision: 12, scale: 2, mode: 'number' }),
    currency: text('currency'),
    /** A manager edited the place, the dates or the sum: the job no longer writes them. */
    detailsByManager: boolean('details_by_manager').notNull().default(false),
    paymentDueOn: date('payment_due_on', { mode: 'string' }),
    lostReason: text('lost_reason', { enum: DEAL_ALL_LOST_REASONS }),
    lostComment: text('lost_comment'),
    lostFromStage: text('lost_from_stage', { enum: DEAL_STAGES }),
    closedAt: timestamp('closed_at', { withTimezone: true }),
    /** The last action of a manager on the deal. */
    touchedAt: timestamp('touched_at', { withTimezone: true }).notNull().defaultNow(),
    /** When the job last read the facts; empty — not yet. */
    syncedAt: timestamp('synced_at', { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('deals_open_customer_key')
      .on(t.customerId)
      .where(sql`${t.stage} not in ('returned', 'lost')`),
    index('deals_open_stage_idx')
      .on(t.stage, t.stageChangedAt, t.id)
      .where(sql`${t.stage} not in ('returned', 'lost')`),
    index('deals_open_assigned_idx')
      .on(t.assignedManagerId, t.stageChangedAt, t.id)
      .where(sql`${t.stage} not in ('returned', 'lost')`),
    index('deals_closed_idx')
      .on(t.closedAt, t.id)
      .where(sql`${t.stage} in ('returned', 'lost')`),
    index('deals_customer_id_idx').on(t.customerId, t.createdAt),
    index('deals_conversation_id_idx').on(t.conversationId),
    index('deals_payment_due_idx')
      .on(t.paymentDueOn)
      .where(sql`${t.stage} = 'booked'`),
    check('deals_stage_check', sql`${t.stage} in ${sqlList(DEAL_ALL_STAGES)}`),
    check('deals_stage_source_check', sql`${t.stageSource} in ${sqlList(DEAL_STAGE_SOURCES)}`),
    check('deals_destination_check', sql`char_length(${t.destination}) between 1 and 100`),
    check(
      'deals_amount_check',
      sql`(${t.amount} is null) = (${t.currency} is null) and ${t.amount} >= 0`,
    ),
    check(
      'deals_lost_check',
      sql`(${t.stage} = 'lost') = (${t.lostReason} is not null) and (${t.stage} = 'lost') = (${t.lostFromStage} is not null) and (${t.lostComment} is null or ${t.stage} = 'lost')`,
    ),
    check('deals_lost_reason_check', sql`${t.lostReason} in ${sqlList(DEAL_ALL_LOST_REASONS)}`),
    check('deals_lost_from_stage_check', sql`${t.lostFromStage} in ${sqlList(DEAL_STAGES)}`),
    check('deals_lost_comment_check', sql`char_length(${t.lostComment}) between 1 and 2000`),
    check(
      'deals_closed_check',
      sql`(${t.closedAt} is not null) = (${t.stage} in ('returned', 'lost'))`,
    ),
  ],
);
export type DealRow = typeof deals.$inferSelect;
export type NewDeal = typeof deals.$inferInsert;

/** The condition of an open deal, as the partial indexes have it. */
export const DEAL_IS_OPEN = sql`${deals.stage} not in ('returned', 'lost')`;

/** The history of a deal: only added to. `fact` is a code, never a text of the customer. */
export const dealEvents = pgTable(
  'deal_events',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    dealId: uuid('deal_id')
      .notNull()
      .references(() => deals.id, { onDelete: 'cascade' }),
    at: timestamp('at', { withTimezone: true }).notNull().defaultNow(),
    kind: text('kind', { enum: DEAL_EVENT_KINDS }).notNull(),
    actor: text('actor', { enum: DEAL_EVENT_ACTORS }).notNull(),
    managerId: uuid('manager_id').references(() => managers.id, { onDelete: 'set null' }),
    fromStage: text('from_stage', { enum: DEAL_ALL_STAGES }),
    toStage: text('to_stage', { enum: DEAL_ALL_STAGES }),
    fact: text('fact', { enum: DEAL_EVENT_FACTS }),
    comment: text('comment'),
  },
  (t) => [
    index('deal_events_deal_id_idx').on(t.dealId, t.at),
    check('deal_events_kind_check', sql`${t.kind} in ${sqlList(DEAL_EVENT_KINDS)}`),
    check('deal_events_actor_check', sql`${t.actor} in ${sqlList(DEAL_EVENT_ACTORS)}`),
    check('deal_events_from_stage_check', sql`${t.fromStage} in ${sqlList(DEAL_ALL_STAGES)}`),
    check('deal_events_to_stage_check', sql`${t.toStage} in ${sqlList(DEAL_ALL_STAGES)}`),
    check('deal_events_fact_check', sql`${t.fact} in ${sqlList(DEAL_EVENT_FACTS)}`),
    check('deal_events_comment_check', sql`char_length(${t.comment}) between 1 and 2000`),
  ],
);

/** A manager's note of a customer; written in a deal's card it remembers the deal. */
export const customerNotes = pgTable(
  'customer_notes',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    customerId: uuid('customer_id')
      .notNull()
      .references(() => customers.id),
    dealId: uuid('deal_id').references(() => deals.id),
    managerId: uuid('manager_id').references(() => managers.id, { onDelete: 'set null' }),
    text: text('text').notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    index('customer_notes_customer_id_idx').on(t.customerId, t.createdAt),
    index('customer_notes_deal_id_idx').on(t.dealId),
    check('customer_notes_text_check', sql`char_length(${t.text}) between 1 and 2000`),
  ],
);

/** The tags of a customer: lower case, at most 20 per customer (the API checks the number). */
export const customerTags = pgTable(
  'customer_tags',
  {
    customerId: uuid('customer_id')
      .notNull()
      .references(() => customers.id, { onDelete: 'cascade' }),
    tag: text('tag').notNull(),
  },
  (t) => [
    primaryKey({ name: 'customer_tags_pkey', columns: [t.customerId, t.tag] }),
    index('customer_tags_tag_idx').on(t.tag),
    check(
      'customer_tags_tag_check',
      sql`char_length(${t.tag}) between 1 and 40 and ${t.tag} = lower(${t.tag})`,
    ),
  ],
);

/** A manager's saved filters of the deals. Never the search text: it may hold a name or a number. */
export const savedDealFilters = pgTable(
  'saved_deal_filters',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    managerId: uuid('manager_id')
      .notNull()
      .references(() => managers.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    filter: jsonb('filter').$type<Record<string, unknown>>().notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('saved_deal_filters_manager_id_name_key').on(t.managerId, t.name),
    check('saved_deal_filters_name_check', sql`char_length(${t.name}) between 1 and 60`),
  ],
);

/*
 * The knowledge base of the AI (spec, section 4 «Управление»""",
    ),
]
for old, new in pairs:
    if text.count(old) != 1:
        raise SystemExit(f'{text.count(old)} places for {old[:60]!r}')
    text = text.replace(old, new)
p.write_text(text)
print('schema.ts updated')
PY
```

Expected: `schema.ts updated`.

- [ ] **Step 4: Создать миграцию**

Run: `pnpm --filter @amin/api db:generate --name crm_deals && cp apps/api/drizzle/0046_crm_deals.sql "${TMPDIR:-/tmp}/s8p1-0046-generated.sql"`

Expected: код 0, файл `drizzle/0046_crm_deals.sql`; `0046_snapshot.json` и `_journal.json` остаются как их написал drizzle-kit.

- [ ] **Step 5: Написать миграцию**

Замените содержимое `apps/api/drizzle/0046_crm_deals.sql` целиком на:

```sql
-- drizzle-kit (`db:generate --name crm_deals`) by schema.ts, then made safe to run again by hand
-- (stage 8, part 1), as every migration after 0026.
--
-- The CRM: deals, their history, the notes and the tags of a customer, the saved filters. Only
-- additions: the release before this one works over the new schema.
CREATE TABLE IF NOT EXISTS "customer_notes" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"customer_id" uuid NOT NULL,
	"deal_id" uuid,
	"manager_id" uuid,
	"text" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "customer_notes_text_check" CHECK (char_length("customer_notes"."text") between 1 and 2000)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "customer_tags" (
	"customer_id" uuid NOT NULL,
	"tag" text NOT NULL,
	CONSTRAINT "customer_tags_pkey" PRIMARY KEY("customer_id","tag"),
	CONSTRAINT "customer_tags_tag_check" CHECK (char_length("customer_tags"."tag") between 1 and 40 and "customer_tags"."tag" = lower("customer_tags"."tag"))
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "deal_events" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"deal_id" uuid NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	"kind" text NOT NULL,
	"actor" text NOT NULL,
	"manager_id" uuid,
	"from_stage" text,
	"to_stage" text,
	"fact" text,
	"comment" text,
	CONSTRAINT "deal_events_kind_check" CHECK ("deal_events"."kind" in ('created', 'stage', 'assigned', 'details', 'lost', 'reopened', 'comment')),
	CONSTRAINT "deal_events_actor_check" CHECK ("deal_events"."actor" in ('auto', 'manager')),
	CONSTRAINT "deal_events_from_stage_check" CHECK ("deal_events"."from_stage" in ('new_contact', 'discovery', 'offers_shown', 'tour_chosen', 'lead', 'booked', 'paid', 'in_trip', 'returned', 'lost')),
	CONSTRAINT "deal_events_to_stage_check" CHECK ("deal_events"."to_stage" in ('new_contact', 'discovery', 'offers_shown', 'tour_chosen', 'lead', 'booked', 'paid', 'in_trip', 'returned', 'lost')),
	CONSTRAINT "deal_events_fact_check" CHECK ("deal_events"."fact" in ('customer_message', 'ai_or_manager_reply', 'offers_shown', 'offer_chosen', 'lead_created', 'lead_status', 'migration')),
	CONSTRAINT "deal_events_comment_check" CHECK (char_length("deal_events"."comment") between 1 and 2000)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "deals" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"customer_id" uuid NOT NULL,
	"conversation_id" uuid NOT NULL,
	"previous_deal_id" uuid,
	"stage" text NOT NULL,
	"stage_source" text DEFAULT 'auto' NOT NULL,
	"stage_changed_at" timestamp with time zone DEFAULT now() NOT NULL,
	"facts_since" timestamp with time zone NOT NULL,
	"assigned_manager_id" uuid,
	"destination" text,
	"trip_from" date,
	"trip_to" date,
	"amount" numeric(12, 2),
	"currency" text,
	"details_by_manager" boolean DEFAULT false NOT NULL,
	"payment_due_on" date,
	"lost_reason" text,
	"lost_comment" text,
	"lost_from_stage" text,
	"closed_at" timestamp with time zone,
	"touched_at" timestamp with time zone DEFAULT now() NOT NULL,
	"synced_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "deals_stage_check" CHECK ("deals"."stage" in ('new_contact', 'discovery', 'offers_shown', 'tour_chosen', 'lead', 'booked', 'paid', 'in_trip', 'returned', 'lost')),
	CONSTRAINT "deals_stage_source_check" CHECK ("deals"."stage_source" in ('auto', 'manager')),
	CONSTRAINT "deals_destination_check" CHECK (char_length("deals"."destination") between 1 and 100),
	CONSTRAINT "deals_amount_check" CHECK (("deals"."amount" is null) = ("deals"."currency" is null) and "deals"."amount" >= 0),
	CONSTRAINT "deals_lost_check" CHECK (("deals"."stage" = 'lost') = ("deals"."lost_reason" is not null) and ("deals"."stage" = 'lost') = ("deals"."lost_from_stage" is not null) and ("deals"."lost_comment" is null or "deals"."stage" = 'lost')),
	CONSTRAINT "deals_lost_reason_check" CHECK ("deals"."lost_reason" in ('expensive', 'wrong_dates', 'competitor', 'silent', 'other', 'customer_erased', 'merged')),
	CONSTRAINT "deals_lost_from_stage_check" CHECK ("deals"."lost_from_stage" in ('new_contact', 'discovery', 'offers_shown', 'tour_chosen', 'lead', 'booked', 'paid', 'in_trip', 'returned')),
	CONSTRAINT "deals_lost_comment_check" CHECK (char_length("deals"."lost_comment") between 1 and 2000),
	CONSTRAINT "deals_closed_check" CHECK (("deals"."closed_at" is not null) = ("deals"."stage" in ('returned', 'lost')))
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "saved_deal_filters" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"manager_id" uuid NOT NULL,
	"name" text NOT NULL,
	"filter" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "saved_deal_filters_name_check" CHECK (char_length("saved_deal_filters"."name") between 1 and 60)
);
--> statement-breakpoint
ALTER TABLE "customers" ADD COLUMN IF NOT EXISTS "source" text;--> statement-breakpoint
ALTER TABLE "customers" ADD COLUMN IF NOT EXISTS "source_note" text;--> statement-breakpoint
ALTER TABLE "leads" ADD COLUMN IF NOT EXISTS "deal_id" uuid;--> statement-breakpoint
ALTER TABLE "customer_notes" DROP CONSTRAINT IF EXISTS "customer_notes_customer_id_customers_id_fk";--> statement-breakpoint
ALTER TABLE "customer_notes" ADD CONSTRAINT "customer_notes_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customer_notes" DROP CONSTRAINT IF EXISTS "customer_notes_deal_id_deals_id_fk";--> statement-breakpoint
ALTER TABLE "customer_notes" ADD CONSTRAINT "customer_notes_deal_id_deals_id_fk" FOREIGN KEY ("deal_id") REFERENCES "public"."deals"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customer_notes" DROP CONSTRAINT IF EXISTS "customer_notes_manager_id_managers_id_fk";--> statement-breakpoint
ALTER TABLE "customer_notes" ADD CONSTRAINT "customer_notes_manager_id_managers_id_fk" FOREIGN KEY ("manager_id") REFERENCES "public"."managers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customer_tags" DROP CONSTRAINT IF EXISTS "customer_tags_customer_id_customers_id_fk";--> statement-breakpoint
ALTER TABLE "customer_tags" ADD CONSTRAINT "customer_tags_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deal_events" DROP CONSTRAINT IF EXISTS "deal_events_deal_id_deals_id_fk";--> statement-breakpoint
ALTER TABLE "deal_events" ADD CONSTRAINT "deal_events_deal_id_deals_id_fk" FOREIGN KEY ("deal_id") REFERENCES "public"."deals"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deal_events" DROP CONSTRAINT IF EXISTS "deal_events_manager_id_managers_id_fk";--> statement-breakpoint
ALTER TABLE "deal_events" ADD CONSTRAINT "deal_events_manager_id_managers_id_fk" FOREIGN KEY ("manager_id") REFERENCES "public"."managers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deals" DROP CONSTRAINT IF EXISTS "deals_customer_id_customers_id_fk";--> statement-breakpoint
ALTER TABLE "deals" ADD CONSTRAINT "deals_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deals" DROP CONSTRAINT IF EXISTS "deals_conversation_id_conversations_id_fk";--> statement-breakpoint
ALTER TABLE "deals" ADD CONSTRAINT "deals_conversation_id_conversations_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "public"."conversations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deals" DROP CONSTRAINT IF EXISTS "deals_previous_deal_id_deals_id_fk";--> statement-breakpoint
ALTER TABLE "deals" ADD CONSTRAINT "deals_previous_deal_id_deals_id_fk" FOREIGN KEY ("previous_deal_id") REFERENCES "public"."deals"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deals" DROP CONSTRAINT IF EXISTS "deals_assigned_manager_id_managers_id_fk";--> statement-breakpoint
ALTER TABLE "deals" ADD CONSTRAINT "deals_assigned_manager_id_managers_id_fk" FOREIGN KEY ("assigned_manager_id") REFERENCES "public"."managers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "saved_deal_filters" DROP CONSTRAINT IF EXISTS "saved_deal_filters_manager_id_managers_id_fk";--> statement-breakpoint
ALTER TABLE "saved_deal_filters" ADD CONSTRAINT "saved_deal_filters_manager_id_managers_id_fk" FOREIGN KEY ("manager_id") REFERENCES "public"."managers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "leads" DROP CONSTRAINT IF EXISTS "leads_deal_id_deals_id_fk";--> statement-breakpoint
ALTER TABLE "leads" ADD CONSTRAINT "leads_deal_id_deals_id_fk" FOREIGN KEY ("deal_id") REFERENCES "public"."deals"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "customer_notes_customer_id_idx" ON "customer_notes" USING btree ("customer_id","created_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "customer_notes_deal_id_idx" ON "customer_notes" USING btree ("deal_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "customer_tags_tag_idx" ON "customer_tags" USING btree ("tag");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "deal_events_deal_id_idx" ON "deal_events" USING btree ("deal_id","at");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "deals_open_customer_key" ON "deals" USING btree ("customer_id") WHERE "deals"."stage" not in ('returned', 'lost');--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "deals_open_stage_idx" ON "deals" USING btree ("stage","stage_changed_at","id") WHERE "deals"."stage" not in ('returned', 'lost');--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "deals_open_assigned_idx" ON "deals" USING btree ("assigned_manager_id","stage_changed_at","id") WHERE "deals"."stage" not in ('returned', 'lost');--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "deals_closed_idx" ON "deals" USING btree ("closed_at","id") WHERE "deals"."stage" in ('returned', 'lost');--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "deals_customer_id_idx" ON "deals" USING btree ("customer_id","created_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "deals_conversation_id_idx" ON "deals" USING btree ("conversation_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "deals_payment_due_idx" ON "deals" USING btree ("payment_due_on") WHERE "deals"."stage" = 'booked';--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "saved_deal_filters_manager_id_name_key" ON "saved_deal_filters" USING btree ("manager_id","name");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "conversations_waiting_idx" ON "conversations" USING btree ("last_customer_message_at") WHERE "conversations"."status" = 'open' and "conversations"."mode" = 'human' and "conversations"."last_message_at" = "conversations"."last_customer_message_at";--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "leads_deal_id_idx" ON "leads" USING btree ("deal_id") WHERE "leads"."deal_id" is not null;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "leads_unlinked_idx" ON "leads" USING btree ("created_at") WHERE "leads"."deal_id" is null;--> statement-breakpoint
ALTER TABLE "customers" DROP CONSTRAINT IF EXISTS "customers_source_check";--> statement-breakpoint
ALTER TABLE "customers" ADD CONSTRAINT "customers_source_check" CHECK ("customers"."source" in ('ad', 'referral', 'instagram', 'whatsapp', 'repeat', 'other'));--> statement-breakpoint
ALTER TABLE "customers" DROP CONSTRAINT IF EXISTS "customers_source_note_check";--> statement-breakpoint
ALTER TABLE "customers" ADD CONSTRAINT "customers_source_note_check" CHECK (char_length("customers"."source_note") between 1 and 200);
```

- [ ] **Step 6: Сверить ручной файл с тем, что написал drizzle-kit**

```bash
python3 - <<'PY'
import os, re
from pathlib import Path

def statements(text):
    text = re.sub(r'^--( .*)?$', '', text, flags=re.M)
    parts = re.split(r'--> statement-breakpoint', text)
    return {re.sub(r'\s+', ' ', p).strip().rstrip(';').replace(' IF NOT EXISTS', '') for p in parts if p.strip()}

generated = statements(Path(os.environ.get('TMPDIR', '/tmp'), 's8p1-0046-generated.sql').read_text())
hand = statements(Path('apps/api/drizzle/0046_crm_deals.sql').read_text())
missing = sorted(generated - hand)
for statement in missing:
    print('MISSING:', statement[:200])
print(len(generated), 'statements of drizzle-kit,', len(missing), 'missing')
raise SystemExit(1 if missing else 0)
PY
```

Expected: `37 statements of drizzle-kit, 0 missing`.

- [ ] **Step 7: Убедиться, что тесты проходят**

Run: `pnpm vitest run apps/api/test/deals-tables.int-spec.ts apps/api/test/migrate.int-spec.ts apps/api/test/database.int-spec.ts apps/api/test/schema.int-spec.ts apps/api/test/hotel-tables.int-spec.ts`

Expected: PASS — `Test Files  5 passed (5)`, `Tests  55 passed (55)`. Отступления прогона: порядок имён в тестах исправлен на порядок типа `name` (`customer_tags` раньше `customers`), `TRUNCATE` в `schema.int-spec.ts` получил новые таблицы, тест индекса не ищет `NOT IN` (PostgreSQL пишет `<> ALL`), сверка учитывает пустой `--`; план исправлен.

- [ ] **Step 8: Прогнать все проверки**

Run: `pnpm check`

Expected: код 0.

- [ ] **Step 9: Коммит**

```bash
git add apps/api/src/db/schema.ts apps/api/drizzle apps/api/test docs/superpowers/plans/2026-11-09-stage-8/01-data.md
git commit -m "feat(db): the tables of the CRM — deals, their history, notes, tags, saved filters (migration 0046)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---
### Task 3: Перенос заявок и диалогов, триггеры

**Files:**
- Modify: `apps/api/drizzle/0046_crm_deals.sql` (замена целиком), `apps/api/test/support/migrations.ts` (замена целиком), `apps/api/test/migrate.int-spec.ts`
- Test: `apps/api/test/deals-transfer.int-spec.ts`, `apps/api/test/deals-notifications.int-spec.ts` (новые)

- [ ] **Step 1: Написать падающие тесты**

Замените содержимое `apps/api/test/support/migrations.ts` целиком на:

```ts
import { cp, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type pg from 'pg';
import { MIGRATIONS_FOLDER, MIGRATIONS_SCHEMA, MIGRATIONS_TABLE } from '../../src/db/migrate.js';

/**
 * Makes the migration `tag` (`0028_message_repair`) and every later one pending again: their rows
 * go, and the next run applies them once more (drizzle applies every migration newer than the
 * newest row — removing only the newest row would run the newest migration, whichever it is). A
 * test that runs a migration over rows written as an older release wrote them stays right when
 * later migrations come (stage 5, part 1). Returns how many migrations the next run applies.
 */
export async function reopenMigrationsFrom(client: pg.Client, tag: string): Promise<number> {
  const journal = JSON.parse(
    readFileSync(path.join(MIGRATIONS_FOLDER, 'meta', '_journal.json'), 'utf8'),
  ) as { entries: { tag: string; when: number }[] };
  const entry = journal.entries.find((found) => found.tag === tag);
  if (entry === undefined) throw new Error(`No migration ${tag}`);
  const removed = await client.query(
    `DELETE FROM ${MIGRATIONS_SCHEMA}.${MIGRATIONS_TABLE} WHERE created_at >= $1`,
    [entry.when],
  );
  return removed.rowCount ?? 0;
}

/**
 * A copy of the migrations that ends with `tag`: a database migrated from it stands as it stood
 * before the later ones, and a test can write rows of that time into it (stage 8, part 1). `remove`
 * deletes the copy.
 */
export async function migrationsUpTo(
  tag: string,
): Promise<{ folder: string; remove: () => Promise<void> }> {
  const folder = await mkdtemp(path.join(tmpdir(), 'amin-migrations-'));
  await cp(MIGRATIONS_FOLDER, folder, { recursive: true });
  const journalPath = path.join(folder, 'meta', '_journal.json');
  const journal = JSON.parse(await readFile(journalPath, 'utf8')) as {
    entries: { tag: string }[];
  };
  const last = journal.entries.findIndex((entry) => entry.tag === tag);
  if (last === -1) throw new Error(`No migration ${tag}`);
  const later = new Set(journal.entries.slice(last + 1).map((entry) => `${entry.tag}.sql`));
  journal.entries = journal.entries.slice(0, last + 1);
  await writeFile(journalPath, JSON.stringify(journal));
  for (const name of await readdir(folder)) {
    if (later.has(name)) await rm(path.join(folder, name));
  }
  return { folder, remove: () => rm(folder, { recursive: true, force: true }) };
}
```

Создайте `apps/api/test/deals-transfer.int-spec.ts`:

```ts
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it, vi } from 'vitest';
import { runMigrations } from '../src/db/migrate.js';
import { createDatabase, dropDatabase } from './support/db-admin.js';
import { DealSeed } from './support/deal-seed.js';
import { migrationsUpTo, reopenMigrationsFrom } from './support/migrations.js';

const DAY_MS = 86_400_000;
const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bishkek' }).format(new Date());
/** The date `offset` days from today in Bishkek. */
const day = (offset: number) =>
  new Date(Date.parse(`${today}T00:00:00Z`) + offset * DAY_MS).toISOString().slice(0, 10);
const midnight = (date: string) => new Date(`${date}T00:00:00+06:00`);
const daysAgo = (days: number) => new Date(Date.now() - days * DAY_MS);

interface DealRow {
  id: string;
  customer_id: string;
  conversation_id: string;
  stage: string;
  stage_source: string;
  stage_changed_at: Date;
  facts_since: Date;
  assigned_manager_id: string | null;
  destination: string | null;
  from_day: string | null;
  to_day: string | null;
  amount_text: string | null;
  currency: string | null;
  lost_reason: string | null;
  lost_comment: string | null;
  lost_from_stage: string | null;
  closed_at: Date | null;
  touched_at: Date;
  synced_at: Date | null;
  created_at: Date;
}

/**
 * The transfer of migration 0046 (the spec of the CRM, section 13) over a database that stands as
 * before it and holds rows of every shape the live one has.
 */
describe('the transfer of the leads and the conversations into deals', () => {
  let name: string;
  let url: string;
  let client: pg.Client;
  let listener: pg.Client;
  const announced: { type?: string; marker?: string }[] = [];
  const ids: Record<string, string> = {};
  const leadIds: Record<string, string> = {};
  const T1 = new Date('2026-03-01T10:00:00Z');
  const T2 = new Date('2026-04-01T10:00:00Z');
  const T3 = new Date('2026-05-01T10:00:00Z');
  const STARTED = new Date('2026-02-20T10:00:00Z');
  let managerA: string;
  let managerB: string;

  const dealsOf = async (customerId: string) =>
    (
      await client.query<DealRow>(
        `SELECT *, trip_from::text AS from_day, trip_to::text AS to_day, amount::text AS amount_text
           FROM deals WHERE customer_id = $1`,
        [customerId],
      )
    ).rows;
  const dealOf = async (customerId: string) => {
    const rows = await dealsOf(customerId);
    expect(rows).toHaveLength(1);
    return rows[0]!;
  };
  const linkOf = async (leadId: string) =>
    (
      await client.query<{ deal_id: string | null }>('SELECT deal_id FROM leads WHERE id = $1', [
        leadId,
      ])
    ).rows[0]!.deal_id;

  beforeAll(async () => {
    const database = await createDatabase(inject('adminUrl'), 'amin_migrate');
    name = database.name;
    url = database.url;
    const before = await migrationsUpTo('0045_instagram_channel');
    try {
      expect(await runMigrations(url, { migrationsFolder: before.folder })).toEqual({
        applied: 46,
      });
    } finally {
      await before.remove();
    }
    client = new pg.Client({ connectionString: url });
    await client.connect();
    const seed = new DealSeed(client);
    managerA = await seed.manager();
    managerB = await seed.manager();

    /** A customer with a conversation of WhatsApp started at STARTED. */
    const person = async (key: string, values: Parameters<DealSeed['conversation']>[1] = {}) => {
      const customer = await seed.customer();
      const conversation = await seed.conversation(customer, { createdAt: STARTED, ...values });
      ids[key] = customer;
      ids[`${key}Conversation`] = conversation;
      return { customer, conversation };
    };

    let who = await person('fresh', { assignedManagerId: managerB });
    leadIds['fresh'] = await seed.lead(who.customer, who.conversation, {
      createdAt: T1,
      checkIn: '2030-06-01',
      nights: 10,
      resortName: 'Аланья',
      priceAtSearch: 900,
      priceAtRecheck: 1_150.5,
    });

    who = await person('working');
    leadIds['working'] = await seed.lead(who.customer, who.conversation, {
      status: 'in_progress',
      createdAt: T1,
      priceAtRecheck: null,
      priceAtSearch: 777,
      assignedManagerId: managerA,
    });
    await seed.leadEvent(leadIds['working'], null, 'new', T1);
    await seed.leadEvent(leadIds['working'], 'new', 'in_progress', T2);
    await seed.leadEvent(leadIds['working'], 'in_progress', 'in_progress', T3);

    who = await person('booked');
    leadIds['booked'] = await seed.lead(who.customer, who.conversation, {
      status: 'booked',
      createdAt: T1,
    });

    // The newest lead is live, but a paid one is the main one.
    who = await person('twoLeads');
    leadIds['twoPaid'] = await seed.lead(who.customer, who.conversation, {
      status: 'paid',
      createdAt: T1,
      checkIn: day(30),
      nights: 5,
      resortName: 'Сиде',
    });
    leadIds['twoNew'] = await seed.lead(who.customer, who.conversation, {
      createdAt: T2,
      checkIn: day(60),
      resortName: 'Белек',
    });

    // The newest lead is cancelled: the main one is the newest not cancelled.
    who = await person('cancelledNewest');
    leadIds['cnLive'] = await seed.lead(who.customer, who.conversation, {
      createdAt: T1,
      resortName: 'Кемер',
    });
    leadIds['cnCancelled'] = await seed.lead(who.customer, who.conversation, {
      status: 'cancelled',
      createdAt: T2,
      resortName: 'Сиде',
    });

    who = await person('allCancelled');
    leadIds['acOld'] = await seed.lead(who.customer, who.conversation, {
      status: 'cancelled',
      createdAt: T1,
    });
    leadIds['acNew'] = await seed.lead(who.customer, who.conversation, {
      status: 'cancelled',
      createdAt: T2,
      resortName: 'Дубай',
    });
    await seed.leadEvent(leadIds['acOld'], 'new', 'cancelled', T3);
    await seed.leadEvent(leadIds['acNew'], 'new', 'cancelled', T2);

    who = await person('tripOver');
    leadIds['tripOver'] = await seed.lead(who.customer, who.conversation, {
      status: 'paid',
      createdAt: T1,
      checkIn: day(-20),
      nights: 7,
    });

    who = await person('tripNow');
    leadIds['tripNow'] = await seed.lead(who.customer, who.conversation, {
      status: 'paid',
      createdAt: T1,
      checkIn: day(-2),
      nights: 7,
    });

    who = await person('tripEndsToday');
    leadIds['tripEndsToday'] = await seed.lead(who.customer, who.conversation, {
      status: 'paid',
      createdAt: T1,
      checkIn: day(-7),
      nights: 7,
    });

    // A paid trip that is over and a live lead after it: the deal stays open.
    who = await person('overAndLive');
    leadIds['oalPaid'] = await seed.lead(who.customer, who.conversation, {
      status: 'paid',
      createdAt: T1,
      checkIn: day(-20),
      nights: 7,
    });
    leadIds['oalNew'] = await seed.lead(who.customer, who.conversation, { createdAt: T2 });

    // A paid trip that is over, and a lead still `new` whose date has passed too.
    who = await person('overAndDead');
    await seed.lead(who.customer, who.conversation, {
      status: 'paid',
      createdAt: T1,
      checkIn: day(-40),
      nights: 7,
    });
    await seed.lead(who.customer, who.conversation, {
      createdAt: T2,
      checkIn: day(-30),
      nights: 7,
    });

    // A paid trip that is over, and a cancelled lead whose date is still ahead.
    who = await person('overAndCancelled');
    await seed.lead(who.customer, who.conversation, {
      status: 'paid',
      createdAt: T1,
      checkIn: day(-20),
      nights: 7,
    });
    await seed.lead(who.customer, who.conversation, {
      status: 'cancelled',
      createdAt: T2,
      checkIn: day(30),
      nights: 7,
    });

    // The newest paid trip is over; a paid one made earlier is still ahead.
    who = await person('paidAhead');
    await seed.lead(who.customer, who.conversation, {
      status: 'paid',
      createdAt: T1,
      checkIn: day(45),
      nights: 7,
    });
    await seed.lead(who.customer, who.conversation, {
      status: 'paid',
      createdAt: T2,
      checkIn: day(-20),
      nights: 5,
    });

    // Two conversations: the main (paid) lead in the first, the newest lead in the second.
    who = await person('leadsInTwoChats');
    ids['leadsInTwoChatsSecond'] = await seed.conversation(who.customer, {
      channel: 'instagram',
      createdAt: T2,
    });
    await seed.lead(who.customer, who.conversation, {
      status: 'paid',
      createdAt: T1,
      checkIn: day(30),
      nights: 5,
      resortName: 'Сиде',
    });
    await seed.lead(who.customer, ids['leadsInTwoChatsSecond'], {
      createdAt: T2,
      checkIn: day(60),
      resortName: 'Белек',
    });

    // Erased customers: neither a deal, nor a link.
    who = await person('erasedLead', { lastCustomerMessageAt: daysAgo(1) });
    await client.query('UPDATE customers SET erased_at = now() WHERE id = $1', [who.customer]);
    leadIds['erased'] = await seed.lead(who.customer, who.conversation, { createdAt: T1 });
    who = await person('erasedChat', { lastCustomerMessageAt: daysAgo(1) });
    await client.query('UPDATE customers SET erased_at = now() WHERE id = $1', [who.customer]);

    await person('recent', { lastCustomerMessageAt: daysAgo(59) });
    await person('old', { lastCustomerMessageAt: daysAgo(61) });
    await person('silent', { lastCustomerMessageAt: null });
    await person('preexisting', { preexisting: true, lastCustomerMessageAt: daysAgo(1) });
    who = await person('preexistingLead', { preexisting: true });
    leadIds['preexisting'] = await seed.lead(who.customer, who.conversation, { createdAt: T1 });

    // Two conversations of one person: one deal, on the one written to last.
    who = await person('twoChannels', { lastCustomerMessageAt: daysAgo(10) });
    ids['twoChannelsInstagram'] = await seed.conversation(who.customer, {
      channel: 'instagram',
      createdAt: T1,
      lastCustomerMessageAt: daysAgo(2),
    });

    // What a supplier may send: no limit on the name of a place.
    who = await person('longPlace');
    await seed.lead(who.customer, who.conversation, { resortName: 'Я'.repeat(150) });
    who = await person('emptyPlace');
    await seed.lead(who.customer, who.conversation, { resortName: '   ' });

    who = await person('instagramLead', { channel: 'instagram' });
    await seed.lead(who.customer, who.conversation, { createdAt: T1 });

    listener = new pg.Client({ connectionString: url });
    await listener.connect();
    listener.on('notification', (notification) => {
      announced.push(
        JSON.parse(notification.payload ?? '{}') as { type?: string; marker?: string },
      );
    });
    await listener.query('LISTEN amin_changes');

    expect(await runMigrations(url)).toEqual({ applied: 1 });

    await client.query(`SELECT pg_notify('amin_changes', '{"marker":"done"}')`);
    await vi.waitFor(() => expect(announced).toContainEqual({ marker: 'done' }));
  });

  afterAll(async () => {
    await listener.end();
    await client.end();
    await dropDatabase(inject('adminUrl'), name);
  });

  it('makes a lead a deal at `lead`, with the sum, the dates and the place of the lead', async () => {
    const deal = await dealOf(ids['fresh']!);

    expect(deal).toMatchObject({
      conversation_id: ids['freshConversation'],
      stage: 'lead',
      stage_source: 'auto',
      assigned_manager_id: managerB,
      destination: 'Аланья',
      from_day: '2030-06-01',
      to_day: '2030-06-11',
      amount_text: '1150.50',
      currency: 'USD',
      lost_reason: null,
      closed_at: null,
      synced_at: null,
    });
    expect(deal.created_at).toEqual(T1);
    expect(deal.facts_since).toEqual(STARTED);
    expect(deal.touched_at).toEqual(T1);
    expect(deal.stage_changed_at).toEqual(T1);
    expect(await linkOf(leadIds['fresh']!)).toBe(deal.id);
  });

  it('takes the price found at the search when the recheck has none, the manager of the lead, the time of its last status', async () => {
    const deal = await dealOf(ids['working']!);

    expect(deal).toMatchObject({
      stage: 'lead',
      amount_text: '777.00',
      assigned_manager_id: managerA,
    });
    // A comment (`in_progress` to `in_progress`) is not a change of status.
    expect(deal.stage_changed_at).toEqual(T2);
  });

  it('makes a booked lead a deal at `booked`', async () => {
    expect((await dealOf(ids['booked']!)).stage).toBe('booked');
  });

  it('prefers the newest paid lead, takes the conversation of the newest and links them all', async () => {
    const deal = await dealOf(ids['twoLeads']!);

    expect(deal).toMatchObject({
      stage: 'paid',
      destination: 'Сиде',
      from_day: day(30),
      to_day: day(35),
    });
    expect(deal.created_at).toEqual(T1);
    expect(await linkOf(leadIds['twoPaid']!)).toBe(deal.id);
    expect(await linkOf(leadIds['twoNew']!)).toBe(deal.id);
  });

  it('skips a cancelled lead for the main one when another is alive', async () => {
    expect(await dealOf(ids['cancelledNewest']!)).toMatchObject({
      stage: 'lead',
      destination: 'Кемер',
    });
  });

  it('closes as lost, at the last event, when every lead was cancelled', async () => {
    const deal = await dealOf(ids['allCancelled']!);

    expect(deal).toMatchObject({
      stage: 'lost',
      lost_reason: 'other',
      lost_comment: 'Перенос: заявка была отменена',
      lost_from_stage: 'lead',
      destination: 'Дубай',
    });
    expect(deal.closed_at).toEqual(T3);
    expect(deal.stage_changed_at).toEqual(T3);
    expect(await linkOf(leadIds['acOld']!)).toBe(deal.id);
  });

  it('closes a paid trip that is over, as of the day of the return', async () => {
    const deal = await dealOf(ids['tripOver']!);

    expect(deal.stage).toBe('returned');
    expect(deal.closed_at).toEqual(midnight(day(-13)));
    expect(deal.stage_changed_at).toEqual(midnight(day(-13)));
  });

  it('puts a paid trip under way at `in_trip`, its last day included', async () => {
    const deal = await dealOf(ids['tripNow']!);

    expect(deal).toMatchObject({ stage: 'in_trip', closed_at: null });
    expect(deal.stage_changed_at).toEqual(midnight(day(-2)));
    expect((await dealOf(ids['tripEndsToday']!)).stage).toBe('in_trip');
  });

  it('leaves the deal open at `paid` when a trip is over but another lead is alive', async () => {
    const deal = await dealOf(ids['overAndLive']!);

    expect(deal).toMatchObject({ stage: 'paid', closed_at: null });
    expect(await linkOf(leadIds['oalNew']!)).toBe(deal.id);
  });

  it('closes a paid trip that is over when the date of the other lead has passed too', async () => {
    expect((await dealOf(ids['overAndDead']!)).stage).toBe('returned');
  });

  it('closes a paid trip that is over when the lead still ahead was cancelled', async () => {
    expect((await dealOf(ids['overAndCancelled']!)).stage).toBe('returned');
  });

  it('leaves the deal open at `paid` when another paid trip is still ahead', async () => {
    expect(await dealOf(ids['paidAhead']!)).toMatchObject({ stage: 'paid', closed_at: null });
  });

  it('takes the conversation of the newest lead and the place of the main one, across conversations', async () => {
    expect(await dealOf(ids['leadsInTwoChats']!)).toMatchObject({
      conversation_id: ids['leadsInTwoChatsSecond'],
      stage: 'paid',
      destination: 'Сиде',
    });
  });

  it('makes no deal for an erased customer, and leaves the lead without one', async () => {
    expect(await dealsOf(ids['erasedLead']!)).toEqual([]);
    expect(await dealsOf(ids['erasedChat']!)).toEqual([]);
    expect(await linkOf(leadIds['erased']!)).toBeNull();
  });

  it('makes a deal of a conversation without leads only within 60 days', async () => {
    const deal = await dealOf(ids['recent']!);

    expect(deal).toMatchObject({
      conversation_id: ids['recentConversation'],
      stage: 'new_contact',
      stage_source: 'auto',
      assigned_manager_id: null,
      destination: null,
      amount_text: null,
    });
    expect(deal.created_at).toEqual(STARTED);
    expect(deal.facts_since).toEqual(STARTED);
    expect(deal.stage_changed_at).toEqual(STARTED);
    expect(deal.touched_at).toEqual(STARTED);
    expect(await dealsOf(ids['old']!)).toEqual([]);
    expect(await dealsOf(ids['silent']!)).toEqual([]);
  });

  it('skips a preexisting contact without leads, but not one with a lead', async () => {
    expect(await dealsOf(ids['preexisting']!)).toEqual([]);
    expect((await dealOf(ids['preexistingLead']!)).stage).toBe('lead');
  });

  it('makes one deal of two conversations, on the one written to last, and marks Instagram', async () => {
    const deal = await dealOf(ids['twoChannels']!);

    expect(deal.conversation_id).toBe(ids['twoChannelsInstagram']);
    const source = await client.query<{ source: string | null }>(
      'SELECT source FROM customers WHERE id = $1',
      [ids['twoChannels']],
    );
    expect(source.rows).toEqual([{ source: 'instagram' }]);
  });

  it('marks the source of a lead of Instagram; leaves that of WhatsApp empty', async () => {
    const sourceOf = async (customerId: string) =>
      (
        await client.query<{ source: string | null }>(
          'SELECT source FROM customers WHERE id = $1',
          [customerId],
        )
      ).rows[0]!.source;

    expect(await sourceOf(ids['instagramLead']!)).toBe('instagram');
    expect(await sourceOf(ids['fresh']!)).toBeNull();
  });

  it('cuts a long name of a place and drops an empty one', async () => {
    expect((await dealOf(ids['longPlace']!)).destination).toBe('Я'.repeat(100));
    expect((await dealOf(ids['emptyPlace']!)).destination).toBeNull();
  });

  it('writes one event of the transfer per deal, and leaves no live customer unlinked', async () => {
    const { rows: mismatch } = await client.query(
      `SELECT d.id FROM deals d
        WHERE (SELECT count(*) FROM deal_events e
                WHERE e.deal_id = d.id AND e.kind = 'created' AND e.actor = 'auto'
                  AND e.fact = 'migration' AND e.to_stage = d.stage AND e.at = d.created_at) <> 1`,
    );
    expect(mismatch).toEqual([]);
    const { rows: unlinked } = await client.query(
      `SELECT l.id FROM leads l JOIN customers c ON c.id = l.customer_id
        WHERE c.erased_at IS NULL AND l.deal_id IS NULL`,
    );
    expect(unlinked).toEqual([]);
    const { rows: doubled } = await client.query(
      `SELECT customer_id FROM deals WHERE stage NOT IN ('returned', 'lost')
        GROUP BY customer_id HAVING count(*) > 1`,
    );
    expect(doubled).toEqual([]);
  });

  it('announces no deal while it transfers: the triggers come after', () => {
    expect(announced.filter((event) => event.type?.startsWith('deal.'))).toEqual([]);
    expect(announced.filter((event) => event.type === 'customer.updated')).toEqual([]);
  });

  it('changes nothing on a repeat: what a manager did stays, a later lead waits for the job', async () => {
    const seed = new DealSeed(client);
    const moved = await dealOf(ids['fresh']!);
    await client.query(
      "UPDATE deals SET stage = 'discovery', stage_source = 'manager' WHERE id = $1",
      [moved.id],
    );
    const later = await seed.lead(ids['fresh']!, ids['freshConversation']!, { createdAt: T3 });
    const count = async () =>
      (
        await client.query<{ deals: number; events: number }>(
          'SELECT (SELECT count(*)::int FROM deals) AS deals, (SELECT count(*)::int FROM deal_events) AS events',
        )
      ).rows[0]!;
    const before = await count();

    expect(await reopenMigrationsFrom(client, '0046_crm_deals')).toBe(1);
    expect(await runMigrations(url)).toEqual({ applied: 1 });

    expect(await count()).toEqual(before);
    expect(await dealOf(ids['fresh']!)).toMatchObject({
      id: moved.id,
      stage: 'discovery',
      stage_source: 'manager',
    });
    expect(await linkOf(later)).toBeNull();
    expect(await dealsOf(ids['erasedLead']!)).toEqual([]);
  });
});
```

Создайте `apps/api/test/deals-notifications.int-spec.ts`:

```ts
import { randomUUID } from 'node:crypto';
import { RealtimeEventSchema } from '@amin/contracts';
import { eq, inArray } from 'drizzle-orm';
import pg from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, inject, it, vi } from 'vitest';
import { loadConfig } from '../src/config/config.js';
import { CHANGES_CHANNEL } from '../src/db/change-notifications.js';
import { createDb, createPool, type Db } from '../src/db/client.js';
import { conversations, customerNotes, customers, customerTags, deals } from '../src/db/schema.js';

/** The announcements of the CRM (migration 0046): ids only, and not for `synced_at` alone. */
describe('the announcements of the deals and the customers', () => {
  let pool: pg.Pool;
  let db: Db;
  let listener: pg.Client;
  const received: Record<string, unknown>[] = [];
  const created: string[] = [];

  /** Everything announced so far; a marker sent after it comes after it. */
  const announced = async () => {
    const marker = randomUUID();
    await pool.query('SELECT pg_notify($1, $2)', [CHANGES_CHANNEL, JSON.stringify({ marker })]);
    await vi.waitFor(() => expect(received).toContainEqual({ marker }));
    return received.filter((event) => !('marker' in event));
  };

  const owner = async () => {
    const [customer] = await db.insert(customers).values({}).returning({ id: customers.id });
    created.push(customer!.id);
    const [conversation] = await db
      .insert(conversations)
      .values({ customerId: customer!.id, channel: 'whatsapp', mode: 'ai' })
      .returning({ id: conversations.id });
    return { customerId: customer!.id, conversationId: conversation!.id };
  };
  const deal = async (who: { customerId: string; conversationId: string }) => {
    const [row] = await db
      .insert(deals)
      .values({ ...who, stage: 'new_contact', factsSince: new Date() })
      .returning({ id: deals.id });
    return row!.id;
  };

  beforeAll(async () => {
    pool = createPool(
      loadConfig({ DATABASE_URL: inject('databaseUrl') }),
      'amin-test',
      () => undefined,
    );
    db = createDb(pool);
    listener = new pg.Client({ connectionString: inject('databaseUrl') });
    await listener.connect();
    listener.on('notification', (notification) => {
      if (notification.channel !== CHANGES_CHANNEL) return;
      received.push(JSON.parse(notification.payload ?? 'null') as Record<string, unknown>);
    });
    await listener.query(`LISTEN ${CHANGES_CHANNEL}`);
  });

  afterEach(async () => {
    if (created.length > 0) {
      await db.delete(customerNotes).where(inArray(customerNotes.customerId, created));
      await db.delete(deals).where(inArray(deals.customerId, created));
      await db.delete(conversations).where(inArray(conversations.customerId, created));
      await db.delete(customers).where(inArray(customers.id, created));
      created.length = 0;
    }
    await announced();
    received.length = 0;
  });

  afterAll(async () => {
    await listener.end();
    await pool.end();
  });

  const ofDeals = (events: Record<string, unknown>[]) =>
    events.filter((event) => String(event['type']).startsWith('deal.'));

  it('announces a new deal and its changes by ids the panel can read', async () => {
    const who = await owner();
    const id = await deal(who);
    await db.update(deals).set({ stage: 'discovery' }).where(eq(deals.id, id));

    const events = ofDeals(await announced());

    expect(events).toEqual([
      { type: 'deal.created', dealId: id, customerId: who.customerId },
      { type: 'deal.updated', dealId: id, customerId: who.customerId },
    ]);
    for (const event of events) expect(RealtimeEventSchema.parse(event)).toEqual(event);
  });

  it('says nothing when only `synced_at` changed, and speaks when something else did too', async () => {
    const who = await owner();
    const id = await deal(who);
    await announced();
    received.length = 0;

    await db.update(deals).set({ syncedAt: new Date() }).where(eq(deals.id, id));
    expect(ofDeals(await announced())).toEqual([]);

    await db
      .update(deals)
      .set({ syncedAt: new Date(Date.now() + 1_000), stage: 'lead' })
      .where(eq(deals.id, id));
    expect(ofDeals(await announced())).toEqual([
      { type: 'deal.updated', dealId: id, customerId: who.customerId },
    ]);
  });

  it('says nothing of an update that changes no value', async () => {
    const id = await deal(await owner());
    await announced();
    received.length = 0;

    await db.update(deals).set({ stage: 'new_contact' }).where(eq(deals.id, id));

    expect(ofDeals(await announced())).toEqual([]);
  });

  it('announces a note and a tag, added or removed, by the customer alone', async () => {
    const who = await owner();
    const expected = { type: 'customer.updated', customerId: who.customerId };
    const customerEvents = async () =>
      (await announced()).filter((event) => event['type'] === 'customer.updated');

    const [note] = await db
      .insert(customerNotes)
      .values({ customerId: who.customerId, text: 'Хочет в Анталью' })
      .returning({ id: customerNotes.id });
    expect(await customerEvents()).toEqual([expected]);
    received.length = 0;

    await db.delete(customerNotes).where(eq(customerNotes.id, note!.id));
    expect(await customerEvents()).toEqual([expected]);
    received.length = 0;

    await db.insert(customerTags).values({ customerId: who.customerId, tag: 'vip' });
    expect(await customerEvents()).toEqual([expected]);
    received.length = 0;

    await db.delete(customerTags).where(eq(customerTags.customerId, who.customerId));
    expect(await customerEvents()).toEqual([expected]);
    expect(RealtimeEventSchema.parse(expected)).toEqual(expected);
  });
});
```

Затем список триггеров в `migrate.int-spec.ts` (скрипт):

```bash
python3 - <<'PY'
from pathlib import Path
p = Path('apps/api/test/migrate.int-spec.ts')
text = p.read_text()
old = """      'conversations_notify_change',
      'lead_events_notify_change',
"""
new = """      'conversations_notify_change',
      'customer_notes_notify_change',
      'customer_tags_notify_change',
      'deals_notify_change',
      'lead_events_notify_change',
"""
if text.count(old) != 1:
    raise SystemExit('migrate.int-spec.ts: anchor')
p.write_text(text.replace(old, new))
print('migrate.int-spec.ts updated')
PY
```

Expected: `migrate.int-spec.ts updated`.

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `pnpm vitest run apps/api/test/deals-transfer.int-spec.ts apps/api/test/deals-notifications.int-spec.ts apps/api/test/migrate.int-spec.ts`

Expected: FAIL — `Test Files  3 failed (3)`, `Tests  24 failed | 10 passed (34)` (с тестом итоговой проверки; выведено из замера `23 failed | 10 passed (33)`, этот набор заново не запускался): сделок нет (`expected [] to have a length of 1 but got +0`, 18 раз), `expected null to be 'instagram'`, нет объявлений (`expected [] to deeply equal [ { type: 'deal.updated', … } ]`), заявки без сделок (`expected [ …(26) ] to deeply equal []`), `expected [ 'attachments_notify_change', …(6) ] to deeply equal [ …(9) ]`.

- [ ] **Step 3: Написать перенос и триггеры**

Замените содержимое `apps/api/drizzle/0046_crm_deals.sql` целиком на:

```sql
-- drizzle-kit (`db:generate --name crm_deals`) by schema.ts, then made safe to run again by hand
-- (stage 8, part 1), as every migration after 0026; the transfer and the triggers are written by
-- hand below drizzle-kit's statements.
--
-- The CRM: deals, their history, the notes and the tags of a customer, the saved filters. Only
-- additions: the release before this one works over the new schema. The tables are small, so plain
-- CREATE INDEX (CONCURRENTLY cannot run in the migrator's transaction): the coordinator counts
-- `conversations` and `leads` before the deploy.
CREATE TABLE IF NOT EXISTS "customer_notes" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"customer_id" uuid NOT NULL,
	"deal_id" uuid,
	"manager_id" uuid,
	"text" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "customer_notes_text_check" CHECK (char_length("customer_notes"."text") between 1 and 2000)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "customer_tags" (
	"customer_id" uuid NOT NULL,
	"tag" text NOT NULL,
	CONSTRAINT "customer_tags_pkey" PRIMARY KEY("customer_id","tag"),
	CONSTRAINT "customer_tags_tag_check" CHECK (char_length("customer_tags"."tag") between 1 and 40 and "customer_tags"."tag" = lower("customer_tags"."tag"))
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "deal_events" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"deal_id" uuid NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	"kind" text NOT NULL,
	"actor" text NOT NULL,
	"manager_id" uuid,
	"from_stage" text,
	"to_stage" text,
	"fact" text,
	"comment" text,
	CONSTRAINT "deal_events_kind_check" CHECK ("deal_events"."kind" in ('created', 'stage', 'assigned', 'details', 'lost', 'reopened', 'comment')),
	CONSTRAINT "deal_events_actor_check" CHECK ("deal_events"."actor" in ('auto', 'manager')),
	CONSTRAINT "deal_events_from_stage_check" CHECK ("deal_events"."from_stage" in ('new_contact', 'discovery', 'offers_shown', 'tour_chosen', 'lead', 'booked', 'paid', 'in_trip', 'returned', 'lost')),
	CONSTRAINT "deal_events_to_stage_check" CHECK ("deal_events"."to_stage" in ('new_contact', 'discovery', 'offers_shown', 'tour_chosen', 'lead', 'booked', 'paid', 'in_trip', 'returned', 'lost')),
	CONSTRAINT "deal_events_fact_check" CHECK ("deal_events"."fact" in ('customer_message', 'ai_or_manager_reply', 'offers_shown', 'offer_chosen', 'lead_created', 'lead_status', 'migration')),
	CONSTRAINT "deal_events_comment_check" CHECK (char_length("deal_events"."comment") between 1 and 2000)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "deals" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"customer_id" uuid NOT NULL,
	"conversation_id" uuid NOT NULL,
	"previous_deal_id" uuid,
	"stage" text NOT NULL,
	"stage_source" text DEFAULT 'auto' NOT NULL,
	"stage_changed_at" timestamp with time zone DEFAULT now() NOT NULL,
	"facts_since" timestamp with time zone NOT NULL,
	"assigned_manager_id" uuid,
	"destination" text,
	"trip_from" date,
	"trip_to" date,
	"amount" numeric(12, 2),
	"currency" text,
	"details_by_manager" boolean DEFAULT false NOT NULL,
	"payment_due_on" date,
	"lost_reason" text,
	"lost_comment" text,
	"lost_from_stage" text,
	"closed_at" timestamp with time zone,
	"touched_at" timestamp with time zone DEFAULT now() NOT NULL,
	"synced_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "deals_stage_check" CHECK ("deals"."stage" in ('new_contact', 'discovery', 'offers_shown', 'tour_chosen', 'lead', 'booked', 'paid', 'in_trip', 'returned', 'lost')),
	CONSTRAINT "deals_stage_source_check" CHECK ("deals"."stage_source" in ('auto', 'manager')),
	CONSTRAINT "deals_destination_check" CHECK (char_length("deals"."destination") between 1 and 100),
	CONSTRAINT "deals_amount_check" CHECK (("deals"."amount" is null) = ("deals"."currency" is null) and "deals"."amount" >= 0),
	CONSTRAINT "deals_lost_check" CHECK (("deals"."stage" = 'lost') = ("deals"."lost_reason" is not null) and ("deals"."stage" = 'lost') = ("deals"."lost_from_stage" is not null) and ("deals"."lost_comment" is null or "deals"."stage" = 'lost')),
	CONSTRAINT "deals_lost_reason_check" CHECK ("deals"."lost_reason" in ('expensive', 'wrong_dates', 'competitor', 'silent', 'other', 'customer_erased', 'merged')),
	CONSTRAINT "deals_lost_from_stage_check" CHECK ("deals"."lost_from_stage" in ('new_contact', 'discovery', 'offers_shown', 'tour_chosen', 'lead', 'booked', 'paid', 'in_trip', 'returned')),
	CONSTRAINT "deals_lost_comment_check" CHECK (char_length("deals"."lost_comment") between 1 and 2000),
	CONSTRAINT "deals_closed_check" CHECK (("deals"."closed_at" is not null) = ("deals"."stage" in ('returned', 'lost')))
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "saved_deal_filters" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"manager_id" uuid NOT NULL,
	"name" text NOT NULL,
	"filter" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "saved_deal_filters_name_check" CHECK (char_length("saved_deal_filters"."name") between 1 and 60)
);
--> statement-breakpoint
ALTER TABLE "customers" ADD COLUMN IF NOT EXISTS "source" text;--> statement-breakpoint
ALTER TABLE "customers" ADD COLUMN IF NOT EXISTS "source_note" text;--> statement-breakpoint
ALTER TABLE "leads" ADD COLUMN IF NOT EXISTS "deal_id" uuid;--> statement-breakpoint
ALTER TABLE "customer_notes" DROP CONSTRAINT IF EXISTS "customer_notes_customer_id_customers_id_fk";--> statement-breakpoint
ALTER TABLE "customer_notes" ADD CONSTRAINT "customer_notes_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customer_notes" DROP CONSTRAINT IF EXISTS "customer_notes_deal_id_deals_id_fk";--> statement-breakpoint
ALTER TABLE "customer_notes" ADD CONSTRAINT "customer_notes_deal_id_deals_id_fk" FOREIGN KEY ("deal_id") REFERENCES "public"."deals"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customer_notes" DROP CONSTRAINT IF EXISTS "customer_notes_manager_id_managers_id_fk";--> statement-breakpoint
ALTER TABLE "customer_notes" ADD CONSTRAINT "customer_notes_manager_id_managers_id_fk" FOREIGN KEY ("manager_id") REFERENCES "public"."managers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customer_tags" DROP CONSTRAINT IF EXISTS "customer_tags_customer_id_customers_id_fk";--> statement-breakpoint
ALTER TABLE "customer_tags" ADD CONSTRAINT "customer_tags_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deal_events" DROP CONSTRAINT IF EXISTS "deal_events_deal_id_deals_id_fk";--> statement-breakpoint
ALTER TABLE "deal_events" ADD CONSTRAINT "deal_events_deal_id_deals_id_fk" FOREIGN KEY ("deal_id") REFERENCES "public"."deals"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deal_events" DROP CONSTRAINT IF EXISTS "deal_events_manager_id_managers_id_fk";--> statement-breakpoint
ALTER TABLE "deal_events" ADD CONSTRAINT "deal_events_manager_id_managers_id_fk" FOREIGN KEY ("manager_id") REFERENCES "public"."managers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deals" DROP CONSTRAINT IF EXISTS "deals_customer_id_customers_id_fk";--> statement-breakpoint
ALTER TABLE "deals" ADD CONSTRAINT "deals_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deals" DROP CONSTRAINT IF EXISTS "deals_conversation_id_conversations_id_fk";--> statement-breakpoint
ALTER TABLE "deals" ADD CONSTRAINT "deals_conversation_id_conversations_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "public"."conversations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deals" DROP CONSTRAINT IF EXISTS "deals_previous_deal_id_deals_id_fk";--> statement-breakpoint
ALTER TABLE "deals" ADD CONSTRAINT "deals_previous_deal_id_deals_id_fk" FOREIGN KEY ("previous_deal_id") REFERENCES "public"."deals"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deals" DROP CONSTRAINT IF EXISTS "deals_assigned_manager_id_managers_id_fk";--> statement-breakpoint
ALTER TABLE "deals" ADD CONSTRAINT "deals_assigned_manager_id_managers_id_fk" FOREIGN KEY ("assigned_manager_id") REFERENCES "public"."managers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "saved_deal_filters" DROP CONSTRAINT IF EXISTS "saved_deal_filters_manager_id_managers_id_fk";--> statement-breakpoint
ALTER TABLE "saved_deal_filters" ADD CONSTRAINT "saved_deal_filters_manager_id_managers_id_fk" FOREIGN KEY ("manager_id") REFERENCES "public"."managers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "leads" DROP CONSTRAINT IF EXISTS "leads_deal_id_deals_id_fk";--> statement-breakpoint
ALTER TABLE "leads" ADD CONSTRAINT "leads_deal_id_deals_id_fk" FOREIGN KEY ("deal_id") REFERENCES "public"."deals"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "customer_notes_customer_id_idx" ON "customer_notes" USING btree ("customer_id","created_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "customer_notes_deal_id_idx" ON "customer_notes" USING btree ("deal_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "customer_tags_tag_idx" ON "customer_tags" USING btree ("tag");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "deal_events_deal_id_idx" ON "deal_events" USING btree ("deal_id","at");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "deals_open_customer_key" ON "deals" USING btree ("customer_id") WHERE "deals"."stage" not in ('returned', 'lost');--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "deals_open_stage_idx" ON "deals" USING btree ("stage","stage_changed_at","id") WHERE "deals"."stage" not in ('returned', 'lost');--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "deals_open_assigned_idx" ON "deals" USING btree ("assigned_manager_id","stage_changed_at","id") WHERE "deals"."stage" not in ('returned', 'lost');--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "deals_closed_idx" ON "deals" USING btree ("closed_at","id") WHERE "deals"."stage" in ('returned', 'lost');--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "deals_customer_id_idx" ON "deals" USING btree ("customer_id","created_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "deals_conversation_id_idx" ON "deals" USING btree ("conversation_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "deals_payment_due_idx" ON "deals" USING btree ("payment_due_on") WHERE "deals"."stage" = 'booked';--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "saved_deal_filters_manager_id_name_key" ON "saved_deal_filters" USING btree ("manager_id","name");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "conversations_waiting_idx" ON "conversations" USING btree ("last_customer_message_at") WHERE "conversations"."status" = 'open' and "conversations"."mode" = 'human' and "conversations"."last_message_at" = "conversations"."last_customer_message_at";--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "leads_deal_id_idx" ON "leads" USING btree ("deal_id") WHERE "leads"."deal_id" is not null;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "leads_unlinked_idx" ON "leads" USING btree ("created_at") WHERE "leads"."deal_id" is null;--> statement-breakpoint
ALTER TABLE "customers" DROP CONSTRAINT IF EXISTS "customers_source_check";--> statement-breakpoint
ALTER TABLE "customers" ADD CONSTRAINT "customers_source_check" CHECK ("customers"."source" in ('ad', 'referral', 'instagram', 'whatsapp', 'repeat', 'other'));--> statement-breakpoint
ALTER TABLE "customers" DROP CONSTRAINT IF EXISTS "customers_source_note_check";--> statement-breakpoint
ALTER TABLE "customers" ADD CONSTRAINT "customers_source_note_check" CHECK (char_length("customers"."source_note") between 1 and 200);--> statement-breakpoint
-- The transfer (the spec of the CRM, section 13). One statement per kind of source: the deal, the
-- link of its leads, the source of its customer and its event are written together, so a run again
-- touches only customers that have no deal, and never links a later lead (that is the job's). A
-- customer with `erased_at` never gets a deal, and their leads stay without one.
--
-- The leads: one deal per customer. The main lead is the newest paid one, else the newest not
-- cancelled, else (every lead cancelled) the newest; it gives the sum, the dates and the place.
WITH ranked AS (
  SELECT
    l.id,
    l.customer_id,
    l.conversation_id,
    l.status,
    l.currency,
    l.created_at,
    l.assigned_manager_id,
    coalesce(l.price_at_recheck, l.price_at_search) AS amount,
    o.check_in,
    (o.check_in + o.nights::int) AS trip_to,
    nullif(left(btrim(o.resort_name), 100), '') AS destination,
    min(l.created_at) OVER (PARTITION BY l.customer_id) AS first_at,
    max(l.updated_at) OVER (PARTITION BY l.customer_id) AS last_updated_at,
    bool_or(l.status <> 'cancelled' AND (o.check_in + o.nights::int) >= (now() AT TIME ZONE 'Asia/Bishkek')::date) OVER (PARTITION BY l.customer_id) AS has_live,
    row_number() OVER (
      PARTITION BY l.customer_id
      ORDER BY CASE l.status WHEN 'paid' THEN 0 WHEN 'cancelled' THEN 2 ELSE 1 END, l.created_at DESC, l.id DESC
    ) AS main_rank,
    first_value(l.conversation_id) OVER (
      PARTITION BY l.customer_id ORDER BY l.created_at DESC, l.id DESC
    ) AS newest_conversation_id
  FROM leads l
  JOIN customers c ON c.id = l.customer_id
  JOIN offers o ON o.id = l.offer_id
  WHERE c.erased_at IS NULL
    AND NOT EXISTS (SELECT 1 FROM deals d WHERE d.customer_id = l.customer_id)
),
planned AS (
  SELECT
    main.*,
    main.newest_conversation_id AS deal_conversation_id,
    v.created_at AS conversation_created_at,
    v.assigned_manager_id AS conversation_manager_id,
    v.channel,
    coalesce(status_change.at, main.created_at) AS status_at,
    coalesce(last_event.at, main.last_updated_at) AS last_event_at,
    CASE
      WHEN main.status = 'cancelled' THEN 'lost'
      WHEN main.status IN ('new', 'in_progress') THEN 'lead'
      WHEN main.status = 'booked' THEN 'booked'
      WHEN main.check_in > (now() AT TIME ZONE 'Asia/Bishkek')::date THEN 'paid'
      WHEN main.trip_to >= (now() AT TIME ZONE 'Asia/Bishkek')::date THEN 'in_trip'
      WHEN main.has_live THEN 'paid'
      ELSE 'returned'
    END AS stage
  FROM ranked main
  JOIN conversations v ON v.id = main.newest_conversation_id
  LEFT JOIN LATERAL (
    SELECT max(e.created_at) AS at FROM lead_events e
    WHERE e.lead_id = main.id AND e.to_status = main.status AND e.from_status IS DISTINCT FROM e.to_status
  ) status_change ON true
  LEFT JOIN LATERAL (
    SELECT max(e.created_at) AS at FROM lead_events e
    JOIN leads x ON x.id = e.lead_id
    WHERE x.customer_id = main.customer_id
  ) last_event ON true
  WHERE main.main_rank = 1
),
timed AS (
  SELECT
    planned.*,
    CASE stage
      WHEN 'lost' THEN last_event_at
      WHEN 'returned' THEN greatest(trip_to::timestamp AT TIME ZONE 'Asia/Bishkek', first_at)
      WHEN 'in_trip' THEN greatest(check_in::timestamp AT TIME ZONE 'Asia/Bishkek', first_at)
      ELSE greatest(status_at, first_at)
    END AS moved_at
  FROM planned
),
inserted AS (
  INSERT INTO deals (
    customer_id, conversation_id, stage, stage_source, stage_changed_at, facts_since,
    assigned_manager_id, destination, trip_from, trip_to, amount, currency,
    lost_reason, lost_comment, lost_from_stage, closed_at, touched_at, created_at
  )
  SELECT
    customer_id, deal_conversation_id, stage, 'auto', moved_at, conversation_created_at,
    coalesce(assigned_manager_id, conversation_manager_id), destination, check_in, trip_to, amount, currency,
    CASE WHEN stage = 'lost' THEN 'other' END,
    CASE WHEN stage = 'lost' THEN 'Перенос: заявка была отменена' END,
    CASE WHEN stage = 'lost' THEN 'lead' END,
    CASE WHEN stage IN ('lost', 'returned') THEN moved_at END,
    first_at, first_at
  FROM timed
  RETURNING id, customer_id, conversation_id, stage, created_at
),
linked AS (
  UPDATE leads l SET deal_id = i.id
  FROM inserted i
  WHERE l.customer_id = i.customer_id AND l.deal_id IS NULL
  RETURNING l.id
),
sourced AS (
  UPDATE customers c SET source = 'instagram'
  FROM inserted i
  JOIN conversations v ON v.id = i.conversation_id
  WHERE c.id = i.customer_id AND c.source IS NULL AND v.channel = 'instagram'
  RETURNING c.id
)
INSERT INTO deal_events (deal_id, at, kind, actor, to_stage, fact)
SELECT id, created_at, 'created', 'auto', stage, 'migration' FROM inserted;
--> statement-breakpoint
-- The conversations without leads, of the last 60 days; a preexisting contact gets its deal when it
-- writes again. Of two conversations of one person, the one written to last.
WITH planned AS (
  SELECT DISTINCT ON (v.customer_id) v.id, v.customer_id, v.created_at
  FROM conversations v
  JOIN customers c ON c.id = v.customer_id
  WHERE c.erased_at IS NULL
    AND NOT v.preexisting
    AND v.last_customer_message_at >= now() - interval '60 days'
    AND NOT EXISTS (SELECT 1 FROM deals d WHERE d.customer_id = v.customer_id)
  ORDER BY v.customer_id, v.last_customer_message_at DESC, v.id DESC
),
inserted AS (
  INSERT INTO deals (customer_id, conversation_id, stage, stage_source, stage_changed_at, facts_since, touched_at, created_at)
  SELECT customer_id, id, 'new_contact', 'auto', created_at, created_at, created_at, created_at FROM planned
  RETURNING id, customer_id, conversation_id, stage, created_at
),
sourced AS (
  UPDATE customers c SET source = 'instagram'
  FROM inserted i
  JOIN conversations v ON v.id = i.conversation_id
  WHERE c.id = i.customer_id AND c.source IS NULL AND v.channel = 'instagram'
  RETURNING c.id
)
INSERT INTO deal_events (deal_id, at, kind, actor, to_stage, fact)
SELECT id, created_at, 'created', 'auto', stage, 'migration' FROM inserted;
--> statement-breakpoint
-- The announcements on `amin_changes`, after the transfer: it announces no deal. By ids only. The
-- job writes `synced_at` every minute: that alone is not a change for a panel.
CREATE OR REPLACE FUNCTION notify_deal_change() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  unsynced deals;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    unsynced := OLD;
    unsynced.synced_at := NEW.synced_at;
    IF unsynced IS NOT DISTINCT FROM NEW THEN
      RETURN NULL;
    END IF;
  END IF;
  PERFORM pg_notify(
    'amin_changes',
    json_build_object(
      'type', CASE WHEN TG_OP = 'INSERT' THEN 'deal.created' ELSE 'deal.updated' END,
      'dealId', NEW.id,
      'customerId', NEW.customer_id
    )::text
  );
  RETURN NULL;
END;
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION notify_customer_change() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  owner uuid;
BEGIN
  IF TG_OP = 'DELETE' THEN
    owner := OLD.customer_id;
  ELSE
    owner := NEW.customer_id;
  END IF;
  PERFORM pg_notify(
    'amin_changes',
    json_build_object('type', 'customer.updated', 'customerId', owner)::text
  );
  RETURN NULL;
END;
$$;
--> statement-breakpoint
CREATE OR REPLACE TRIGGER deals_notify_change
AFTER INSERT OR UPDATE ON deals
FOR EACH ROW
EXECUTE FUNCTION notify_deal_change();
--> statement-breakpoint
CREATE OR REPLACE TRIGGER customer_notes_notify_change
AFTER INSERT OR UPDATE OR DELETE ON customer_notes
FOR EACH ROW
EXECUTE FUNCTION notify_customer_change();
--> statement-breakpoint
CREATE OR REPLACE TRIGGER customer_tags_notify_change
AFTER INSERT OR UPDATE OR DELETE ON customer_tags
FOR EACH ROW
EXECUTE FUNCTION notify_customer_change();
```

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `pnpm vitest run apps/api/test/deals-transfer.int-spec.ts apps/api/test/deals-notifications.int-spec.ts apps/api/test/deals-tables.int-spec.ts apps/api/test/migrate.int-spec.ts`

Expected: PASS — `Test Files  4 passed (4)`, `Tests  57 passed (57)` (выведено: измерено `56 passed (56)`, затем добавлен один тест, запускался только `deals-transfer.int-spec.ts`).

Исправление по проверке (шаг 3 `PROCESS.md`): `has_live` прежде смотрел только на статус (`bool_or(l.status IN ('new', 'in_progress', 'booked'))`). С прежним условием и двумя новыми тестами `pnpm vitest run apps/api/test/deals-transfer.int-spec.ts` — FAIL, `Test Files  1 failed (1)`, `Tests  2 failed | 19 passed (21)`: `closes a paid trip that is over when the date of the other lead has passed too` — `expected 'paid' to be 'returned'`; `leaves the deal open at `paid` when another paid trip is still ahead` — получено `"stage": "returned"` и `closed_at`, ожидалось `paid` и `null`. С условием выше — PASS, `Test Files  1 passed (1)`, `Tests  21 passed (21)`. `drizzle-kit generate` после правки — `No schema changes, nothing to migrate`.

Итоговая проверка (шаг 4 `PROCESS.md`) добавила тест на половину условия про статус. Без `l.status <> 'cancelled' AND` `pnpm vitest run apps/api/test/deals-transfer.int-spec.ts` — FAIL, `Test Files  1 failed (1)`, `Tests  1 failed | 21 passed (22)`: `closes a paid trip that is over when the lead still ahead was cancelled` — `expected 'paid' to be 'returned'`. С условием выше — PASS, `Test Files  1 passed (1)`, `Tests  22 passed (22)`.

- [ ] **Step 5: Прогнать все проверки**

Run: `pnpm check`

Expected: код 0.

- [ ] **Step 6: Замер миграции на большом наборе**

База `amin_measure_0046` на тестовом сервере: состояние до `0046`, 20 000 клиентов и диалогов, 5 000 заявок.

```bash
cd apps/api && node --input-type=module <<'JS'
import { cp, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import pg from 'pg';
import { runMigrations, MIGRATIONS_FOLDER } from './dist/db/migrate.js';

const admin = 'postgres://amin:amin@127.0.0.1:55432/postgres';
const url = 'postgres://amin:amin@127.0.0.1:55432/amin_measure_0046';
const withAdmin = async (sql) => {
  const client = new pg.Client({ connectionString: admin });
  await client.connect();
  await client.query(sql);
  await client.end();
};
await withAdmin('DROP DATABASE IF EXISTS amin_measure_0046 WITH (FORCE)');
await withAdmin('CREATE DATABASE amin_measure_0046');
const folder = await mkdtemp(path.join(tmpdir(), 'amin-measure-'));
await cp(MIGRATIONS_FOLDER, folder, { recursive: true });
const journalPath = path.join(folder, 'meta', '_journal.json');
const journal = JSON.parse(await readFile(journalPath, 'utf8'));
journal.entries = journal.entries.filter((entry) => entry.tag !== '0046_crm_deals');
await writeFile(journalPath, JSON.stringify(journal));
for (const name of await readdir(folder)) if (name.startsWith('0046')) await rm(path.join(folder, name));
await runMigrations(url, { migrationsFolder: folder });
await rm(folder, { recursive: true });
const client = new pg.Client({ connectionString: url });
await client.connect();
await client.query(`
  WITH c AS (INSERT INTO customers (name) SELECT 'x' FROM generate_series(1, 20000) RETURNING id)
  INSERT INTO conversations (customer_id, channel, mode, last_customer_message_at, last_message_at)
  SELECT id, 'whatsapp', 'ai', now() - interval '1 day', now() - interval '1 day' FROM c`);
await client.query(`
  WITH s AS (INSERT INTO searches (query, query_hash, partial, result_count, supplier_results, duration_ms)
             VALUES ('{}', 'measure', false, 1, '[]', 1) RETURNING id),
  o AS (INSERT INTO offers (search_id, rank, supplier_id, external_offer_id, request, hotel_external_id, hotel_name,
          resort_external_id, resort_name, room, meal, check_in, nights, adults, price, currency,
          hotel_availability, flight_there, flight_back, raw)
        SELECT s.id, 1, (SELECT id FROM suppliers LIMIT 1), '0x1', '{}', '1', 'H', '2', 'Кемер', 'S', 'AI', '2030-06-01', 7, 2, 1000, 'USD', 'yes', 'yes', 'yes', '{}' FROM s RETURNING id)
  INSERT INTO leads (conversation_id, customer_id, offer_id, source, status, price_at_search, recheck_status, currency, customer_name)
  SELECT v.id, v.customer_id, o.id, 'ai', 'new', 1000, 'unavailable', 'USD', 'x'
  FROM (SELECT * FROM conversations LIMIT 5000) v CROSS JOIN o`);
const started = performance.now();
const result = await runMigrations(url);
const elapsed = Math.round(performance.now() - started);
const { rows } = await client.query('SELECT count(*)::int AS deals FROM deals');
console.log(JSON.stringify({ result, elapsedMs: elapsed, deals: rows[0].deals }));
await client.end();
await withAdmin('DROP DATABASE amin_measure_0046 WITH (FORCE)');
JS
```

Expected: `{"result":{"applied":1},"elapsedMs":2086,"deals":20000}` — 2,1 с на 20 000 диалогов и 5 000 заявок (Docker на Mac 8 ГБ). Отступление прогона: первый вариант с соединением CTE `ranked` с самой собой занимал 8,4 с (квадратичный проход, 7,2 с на одну команду заявок); заменён на `first_value`, поведение то же, тесты прошли; план исправлен.

- [ ] **Step 7: Коммит**

```bash
git add apps/api/drizzle apps/api/test docs/superpowers/plans/2026-11-09-stage-8/01-data.md
git commit -m "feat(crm): the transfer of the leads and the conversations into deals; the announcements of the deals and the customers

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---
### Task 4: Стирание клиента учитывает сделки

**Files:**
- Modify: `apps/api/src/conversations/customer-erasure.ts`, `apps/api/test/customer-erase-api.int-spec.ts`

- [ ] **Step 1: Написать падающие тесты**

```bash
python3 - <<'PY'
from pathlib import Path
p = Path('apps/api/test/customer-erase-api.int-spec.ts')
text = p.read_text()
pairs = [
    (
        """  customerIdentities,
  customers,
  fileRemovals,
  leadEvents,
""",
        """  customerIdentities,
  customerNotes,
  customers,
  customerTags,
  dealEvents,
  deals,
  fileRemovals,
  leadEvents,
""",
    ),
    (
        """  it('leaves the files in the queue in the window of the nightly backup', async () => {
""",
        """  describe('the deals of the customer (stage 8, part 1)', () => {
    const NOTE = 'Паспорт у мамы, звонить вечером';
    const SOURCE_NOTE = 'реклама от Асель';
    const COMMENT = 'Асель передумала';

    const dealFor = async (
      conversation: { id: string; customerId: string },
      values: Partial<typeof deals.$inferInsert> = {},
    ) => {
      const [row] = await db
        .insert(deals)
        .values({
          customerId: conversation.customerId,
          conversationId: conversation.id,
          stage: 'discovery',
          factsSince: PAST,
          ...values,
        })
        .returning({ id: deals.id });
      return row!.id;
    };
    const dealRow = async (id: string) =>
      (await db.select().from(deals).where(eq(deals.id, id)))[0]!;
    const lastLine = (customerId: string) =>
      capture
        .entries()
        .filter((entry) => entry['msg'] === 'customer erased' && entry['customerId'] === customerId)
        .at(-1);

    it('closes an open deal without leads, and removes the notes, the tags and the texts', async () => {
      const conversation = await fixtures.conversation({ name: 'Асель' });
      const { customerId } = conversation;
      const id = await dealFor(conversation, {
        destination: 'Кемер',
        amount: 500,
        currency: 'USD',
      });
      await db
        .insert(dealEvents)
        .values({ dealId: id, kind: 'comment', actor: 'manager', comment: COMMENT });
      await db.insert(customerNotes).values({ customerId, dealId: id, text: NOTE });
      await db.insert(customerTags).values([
        { customerId, tag: 'vip' },
        { customerId, tag: 'повторный' },
      ]);
      await db
        .update(customers)
        .set({ source: 'ad', sourceNote: SOURCE_NOTE })
        .where(eq(customers.id, customerId));

      expect((await erase(customerId, { confirm: 'удалить' })).statusCode).toBe(200);

      expect(await dealRow(id)).toMatchObject({
        stage: 'lost',
        stageSource: 'auto',
        lostReason: 'customer_erased',
        lostFromStage: 'discovery',
        lostComment: null,
        destination: 'Кемер',
        amount: 500,
      });
      expect((await dealRow(id)).closedAt).toBeInstanceOf(Date);
      const history = await db.select().from(dealEvents).where(eq(dealEvents.dealId, id));
      expect(history.map((event) => event.comment)).toEqual([null, null]);
      expect(history.find((event) => event.kind === 'lost')).toMatchObject({
        actor: 'auto',
        fromStage: 'discovery',
        toStage: 'lost',
        fact: null,
      });
      expect(
        await db.select().from(customerNotes).where(eq(customerNotes.customerId, customerId)),
      ).toEqual([]);
      expect(
        await db.select().from(customerTags).where(eq(customerTags.customerId, customerId)),
      ).toEqual([]);
      const [customer] = await db.select().from(customers).where(eq(customers.id, customerId));
      expect(customer).toMatchObject({ source: 'ad', sourceNote: null });
      expect(lastLine(customerId)).toMatchObject({
        dealsClosed: 1,
        dealEvents: 1,
        customerNotes: 1,
        customerTags: 2,
      });
      const logged = capture.text();
      expect(logged).not.toContain(NOTE);
      expect(logged).not.toContain(SOURCE_NOTE);
      expect(logged).not.toContain(COMMENT);
    });

    it('keeps the stage of a deal with a lead, and clears the comment of a closed one', async () => {
      const conversation = await fixtures.conversation({ name: 'Асель' });
      const [offer] = await fixtures.offers(supplierId);
      const lead = await fixtures.lead(conversation, offer!);
      const open = await dealFor(conversation, { stage: 'booked' });
      await db.update(leads).set({ dealId: open }).where(eq(leads.id, lead));
      const closed = await dealFor(conversation, {
        stage: 'lost',
        lostReason: 'other',
        lostComment: COMMENT,
        lostFromStage: 'lead',
        closedAt: PAST,
      });

      expect((await erase(conversation.customerId, { confirm: 'удалить' })).statusCode).toBe(200);

      expect(await dealRow(open)).toMatchObject({
        stage: 'booked',
        closedAt: null,
        lostReason: null,
      });
      expect(await dealRow(closed)).toMatchObject({
        stage: 'lost',
        lostReason: 'other',
        lostComment: null,
        closedAt: PAST,
      });
      expect(await db.select().from(dealEvents).where(eq(dealEvents.dealId, open))).toEqual([]);
      expect(lastLine(conversation.customerId)).toMatchObject({ dealsClosed: 0 });
    });

    it('changes nothing of the deals on a repeat', async () => {
      const conversation = await fixtures.conversation({ name: 'Асель' });
      const id = await dealFor(conversation);
      await erase(conversation.customerId, { confirm: 'удалить' });
      const before = await dealRow(id);

      expect((await erase(conversation.customerId, { confirm: 'удалить' })).statusCode).toBe(200);

      expect(await dealRow(id)).toEqual(before);
      expect(await db.select().from(dealEvents).where(eq(dealEvents.dealId, id))).toHaveLength(1);
      expect(lastLine(conversation.customerId)).toMatchObject({
        dealsClosed: 0,
        dealEvents: 0,
        customerNotes: 0,
        customerTags: 0,
      });
    });

    it('locks the deals after the conversations: the order of every path that writes a deal', async () => {
      const holder = await pool.connect();
      const free = await pool.connect();
      const waitsForHolder = async () => {
        const { rows } = await holder.query<{ pid: number }>('SELECT pg_backend_pid() AS pid');
        await vi.waitFor(
          async () => {
            const blocked = await free.query(
              'SELECT 1 FROM pg_stat_activity WHERE $1 = ANY(pg_blocking_pids(pid))',
              [rows[0]!.pid],
            );
            expect(blocked.rows.length).toBeGreaterThan(0);
          },
          { timeout: 5_000, interval: 25 },
        );
      };
      try {
        // Stopped at the conversation: the deal is not locked yet.
        const first = await fixtures.conversation({ name: 'Асель' });
        const firstDeal = await dealFor(first);
        await holder.query('BEGIN');
        await holder.query('SELECT 1 FROM conversations WHERE id = $1 FOR UPDATE', [first.id]);
        const erasingFirst = erase(first.customerId, { confirm: 'удалить' });
        await waitsForHolder();
        await expect(
          free.query('SELECT 1 FROM deals WHERE id = $1 FOR UPDATE NOWAIT', [firstDeal]),
        ).resolves.toMatchObject({ rowCount: 1 });
        await holder.query('ROLLBACK');
        expect((await erasingFirst).statusCode).toBe(200);

        // Stopped at the deal: the conversation is locked already.
        const second = await fixtures.conversation({ name: 'Асель' });
        const secondDeal = await dealFor(second);
        await holder.query('BEGIN');
        await holder.query('SELECT 1 FROM deals WHERE id = $1 FOR UPDATE', [secondDeal]);
        const erasingSecond = erase(second.customerId, { confirm: 'удалить' });
        await waitsForHolder();
        await expect(
          free.query('SELECT 1 FROM conversations WHERE id = $1 FOR UPDATE NOWAIT', [second.id]),
        ).rejects.toMatchObject({ code: '55P03' });
        await holder.query('ROLLBACK');
        expect((await erasingSecond).statusCode).toBe(200);
      } finally {
        holder.release();
        free.release();
      }
    });
  });

  it('leaves the files in the queue in the window of the nightly backup', async () => {
""",
    ),
]
for old, new in pairs:
    if text.count(old) != 1:
        raise SystemExit(f'{text.count(old)} places for {old[:60]!r}')
    text = text.replace(old, new)
p.write_text(text)
print('erase tests updated')
PY
```

Expected: `erase tests updated`.

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `pnpm vitest run apps/api/test/customer-erase-api.int-spec.ts`

Expected: FAIL — `Test Files  1 failed (1)`, `Tests  4 failed | 8 passed (12)`: `closes an open deal without leads…` — `expected { …(23) } to match object { stage: 'lost', … }`; `keeps the stage of a deal with a lead…` — комментарий не очищен; `changes nothing of the deals on a repeat` — `expected [] to have a length of 1 but got +0`; `locks the deals after the conversations…` — `expected 0 to be greater than 0` (стирание не трогает сделку, ожидания за ней нет). Незавершённая транзакция этого упавшего теста держит блокировку, поэтому падает и очистка `afterAll` (`Failed query: delete from "deals"…`); после шага 3 её нет.

- [ ] **Step 3: Стирание**

```bash
python3 - <<'PY'
from pathlib import Path
p = Path('apps/api/src/conversations/customer-erasure.ts')
text = p.read_text()
pairs = [
    (
        """  conversations,
  customerIdentities,
  customers,
  leadEvents,
""",
        """  conversations,
  customerIdentities,
  customerNotes,
  customers,
  customerTags,
  DEAL_IS_OPEN,
  dealEvents,
  deals,
  leadEvents,
""",
    ),
    (
        """  channelEvents: number;
  toolCalls: number;
}
""",
        """  channelEvents: number;
  toolCalls: number;
  dealsClosed: number;
  dealEvents: number;
  customerNotes: number;
  customerTags: number;
}
""",
    ),
    (
        """ * - the customer stays as «Удалённый клиент»""",
        """ * - the deals stay for the accounts (stage 8): an open one without leads closes as `lost` with
 *   `customer_erased`, one with a lead keeps its stage for a manager to close; the comments of the
 *   deals and of their history go, the notes and the tags of the customer go, and `source_note`
 *   (`source` stays: a category);
 * - the customer stays as «Удалённый клиент»""",
    ),
    (
        """        .for('update')
    ).map((row) => row.id);
    const identities = await identitiesOf();
""",
        """        .for('update')
    ).map((row) => row.id);
    // After the conversations: the order of every path that writes a deal (the spec of the CRM).
    const dealIds = (
      await tx
        .select({ id: deals.id })
        .from(deals)
        .where(eq(deals.customerId, customerId))
        .for('update')
    ).map((row) => row.id);
    const identities = await identitiesOf();
""",
    ),
    (
        """      channelEvents: 0,
      toolCalls: 0,
    };
""",
        """      channelEvents: 0,
      toolCalls: 0,
      dealsClosed: 0,
      dealEvents: 0,
      customerNotes: 0,
      customerTags: 0,
    };
""",
    ),
    (
        """    await tx.delete(customerIdentities).where(eq(customerIdentities.customerId, customerId));
""",
        """    if (dealIds.length > 0) {
      const closed = await tx
        .update(deals)
        .set({
          stage: 'lost',
          stageSource: 'auto',
          stageChangedAt: sql`now()`,
          lostReason: 'customer_erased',
          lostFromStage: sql`${deals.stage}`,
          closedAt: sql`now()`,
        })
        .where(
          and(
            inArray(deals.id, dealIds),
            DEAL_IS_OPEN,
            sql`not exists (select 1 from ${leads} where ${leads.dealId} = ${deals.id})`,
          ),
        )
        .returning({ id: deals.id, fromStage: deals.lostFromStage });
      counts.dealsClosed = closed.length;
      if (closed.length > 0) {
        await tx.insert(dealEvents).values(
          closed.map((row) => ({
            dealId: row.id,
            kind: 'lost' as const,
            actor: 'auto' as const,
            fromStage: row.fromStage,
            toStage: 'lost' as const,
          })),
        );
      }
      await tx
        .update(deals)
        .set({ lostComment: null })
        .where(and(inArray(deals.id, dealIds), isNotNull(deals.lostComment)));
      counts.dealEvents =
        (
          await tx
            .update(dealEvents)
            .set({ comment: null })
            .where(and(inArray(dealEvents.dealId, dealIds), isNotNull(dealEvents.comment)))
        ).rowCount ?? 0;
    }
    counts.customerNotes =
      (await tx.delete(customerNotes).where(eq(customerNotes.customerId, customerId))).rowCount ??
      0;
    counts.customerTags =
      (await tx.delete(customerTags).where(eq(customerTags.customerId, customerId))).rowCount ?? 0;
    await tx.delete(customerIdentities).where(eq(customerIdentities.customerId, customerId));
""",
    ),
    (
        """        profileCheckedAt: null,
        erasedAt: sql`coalesce(${customers.erasedAt}, now())`,
""",
        """        profileCheckedAt: null,
        sourceNote: null,
        erasedAt: sql`coalesce(${customers.erasedAt}, now())`,
""",
    ),
]
for old, new in pairs:
    if text.count(old) != 1:
        raise SystemExit(f'{text.count(old)} places for {old[:60]!r}')
    text = text.replace(old, new)
p.write_text(text)
print('customer-erasure.ts updated')
PY
```

Expected: `customer-erasure.ts updated`.

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `pnpm vitest run apps/api/test/customer-erase-api.int-spec.ts`

Expected: PASS — `Test Files  1 passed (1)`, `Tests  12 passed (12)`.

- [ ] **Step 5: Прогнать все проверки**

Run: `pnpm check`

Expected: код 0.

- [ ] **Step 6: Коммит**

```bash
git add apps/api/src/conversations/customer-erasure.ts apps/api/test/customer-erase-api.int-spec.ts docs/superpowers/plans/2026-11-09-stage-8/01-data.md
git commit -m "feat(crm): erasing a customer closes an open deal without leads, clears the comments, removes the notes and the tags

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---
### Task 5: Документация и итоговая сверка

**Files:**
- Modify: `docs/superpowers/specs/2026-10-05-travel-platform-design.md`, `docs/superpowers/specs/2026-11-09-crm-funnel-design.md`, `docs/superpowers/plans/2026-11-09-stage-8/README.md`

- [ ] **Step 1: Правки документов**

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
        "`erased_at` (администратор удалил данные клиента — этап 6, часть 4) |\n",
        "`erased_at` (администратор удалил данные клиента — этап 6, часть 4), `source` (`ad`, `referral`, `instagram`, `whatsapp`, `repeat`, `other`), `source_note` (этап 8) |\n",
    ),
    (
        "`assigned_manager_id`, `note`; уникальность по (`conversation_id`, `offer_id`) |\n",
        "`assigned_manager_id`, `note`, `deal_id` (сделка; пусто до привязки, у стёртых клиентов — навсегда; этап 8); уникальность по (`conversation_id`, `offer_id`) |\n",
    ),
    (
        "| `lead_events` | `lead_id`, `manager_id`, `from_status`, `to_status`, `comment` |\n",
        """| `lead_events` | `lead_id`, `manager_id`, `from_status`, `to_status`, `comment` |
| `deals` | Этап 8, спецификация CRM, раздел 4: `customer_id`, `conversation_id`, `previous_deal_id`, `stage`, `stage_source`, `stage_changed_at`, `facts_since`, `assigned_manager_id`, `destination`, `trip_from`, `trip_to`, `amount`, `currency`, `details_by_manager`, `payment_due_on`, `lost_reason`, `lost_comment`, `lost_from_stage`, `closed_at`, `touched_at`, `synced_at`; одна открытая на клиента |
| `deal_events` | `deal_id`, `at`, `kind`, `actor`, `manager_id`, `from_stage`, `to_stage`, `fact`, `comment` |
| `customer_notes` | `customer_id`, `deal_id`, `manager_id`, `text` |
| `customer_tags` | `customer_id`, `tag` |
| `saved_deal_filters` | `manager_id`, `name`, `filter` (jsonb, без строки поиска) |
""",
    ),
    (
        "и хранятся у OpenAI до 30 дней для контроля злоупотреблений (этап 6, часть 4).\n",
        """и хранятся у OpenAI до 30 дней для контроля злоупотреблений (этап 6, часть 4).
- Стирание и CRM (этап 8): сделки остаются для учёта; открытая сделка без заявок закрывается как проигранная с причиной `customer_erased`, сделка с заявкой сохраняет стадию; комментарии сделки и её истории очищаются, заметки и метки клиента удаляются, `source_note` очищается, `source` остаётся. Стёртому клиенту сделка не создаётся, его не привязанные заявки остаются без сделки.
""",
    ),
])
edit('docs/superpowers/plans/2026-11-09-stage-8/README.md', [
    (
        "(заполняются по ходу работ)\n",
        """| Откуда | Что | Куда |
| --- | --- | --- |
| Часть 1 | Триггера на `customers` нет (спецификация CRM, раздел 9): правка `source` и `source_note` сама не объявляется — `PATCH /customers/:id` вызывает `announce` с `customer.updated` | Часть 8 |
| Часть 1 | `/privacy` не называет заметки менеджера среди хранимых данных; заметки появляются в интерфейсе в части 8 — вписать текст там | Часть 8 |
| Часть 1 | Панель получает `deal.*` и `customer.updated`, но пока ничего не перечитывает (`use-realtime.ts`) | Части 5–8 |
| Часть 1 | Запись заметки и метки: сначала клиент `FOR SHARE` и отказ при `erased_at`, как в `AiLeads.#store`, иначе заметка, ожидавшая стирание, записывается после него | Часть 8 |
| Часть 1 | Комментарии на сделке стёртого клиента: сделка с заявкой остаётся открытой, и `POST /deals/:id/lose` и `PATCH /deals/:id` могут снова записать свободный текст в `lost_comment` и `deal_events.comment`. Сервер отказывает в комментарии, если у клиента `erased_at` (клиент `FOR SHARE`, как для заметок); закрыть сделку без комментария можно | Часть 4 |
| Часть 1 | Нестабильные тесты, не связанные с CRM: `ai-turn-lead.int-spec.ts` (строки 180 и 287 — чтение `tool_calls` без `orderBy`: добавить порядок по `step`), `cleanup.int-spec.ts › runs through the queue` (состояние читается сразу после строки журнала, до отметки pg-boss: обернуть в `vi.waitFor`), `waha-pipeline › answers in the order of a person` (ожидание 14 с под нагрузкой) | Отдельная мелкая правка |
""",
    ),
    (
        "- **Перенос на живом сервере** занимает блокировку. Меры: `lock_timeout` 10 с, только добавления, проверка размеров таблиц перед выкладкой, откат образа безопасен, `pg_dump` перед выкладкой.\n",
        "- **Перенос на живом сервере** занимает блокировку: до конца транзакции читать `customers` и `leads` нельзя, писать в `conversations` нельзя, старый `web` и `worker` в это время работают и ждут. Меры: `lock_timeout` 10 с, только добавления, проверка размеров таблиц перед выкладкой, откат образа безопасен, `pg_dump` перед выкладкой, выкладка в тихий час. Взаимоблокировка с ходом AI возможна в окне миллисекунд: либо выкладка откажет (запустить снова), либо одна задача очереди повторится.\n",
    ),
])
edit('docs/superpowers/specs/2026-11-09-crm-funnel-design.md', [
    (
        "иначе старые оплаты навсегда останутся открытыми].\n",
        "иначе старые оплаты навсегда останутся открытыми]. Если у клиента есть другая не отменённая заявка, чья поездка ещё не кончилась, сделка остаётся на `paid` [решение автора части 1: заявка, которая ещё может состояться, не должна оказаться на закрытой сделке].\n",
    ),
    (
        "старые оплаченные по датам в `in_trip` / `returned`",
        "старые оплаченные по датам в `in_trip` / `returned`, кроме случая другой не отменённой заявки с непрошедшей поездкой (`paid`)",
    ),
])
print('docs updated')
PY
```

Expected: `docs updated`.

- [ ] **Step 2: Пустой diff по путям AI**

Run: `git diff main -- apps/api/src/ai apps/api/src/channels/message-sender.ts apps/api/src/channels/outgoing-messages.ts apps/api/src/conversations/conversations-store.ts | wc -l`

Expected: `0`.

- [ ] **Step 3: Прогнать все проверки**

Run: `pnpm check`

Expected: код 0.

- [ ] **Step 4: Сверка файлов с планом**

Run: `node "/Users/gulbadam/Desktop/Own/untitled folder/.superpowers/stage3-wip/plan-tools/check-files.mjs" docs/superpowers/plans/2026-11-09-stage-8/01-data.md .`

Expected: `8 files, 0 problem(s)`.

- [ ] **Step 5: Коммит**

```bash
git add docs
git commit -m "docs(crm): the tables of the CRM in the main spec, what the erasure does to deals, carry-overs of part 1

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```
