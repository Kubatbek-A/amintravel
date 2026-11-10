# Этап 8, часть 4. Изменение сделок: создание, правка, проигрыш, возврат, заметки, связь с заявкой — Implementation Plan

> **For agentic workers:** порядок работы — только `docs/superpowers/PROCESS.md`. План применяется автором один раз к рабочей ветке; эта ветка и сливается. Повторно план не применять.

**Основа — `main` `f3d98ad` (части 1–3 слиты; последняя миграция `0047`).** Рабочая ветка `stage-8-part-4`. **Миграции нет:** все поля и таблицы созданы в `0046`, индекс `deals_open_customer_key` уже держит «одну открытую сделку».

**Goal:** Менеджер по API создаёт сделку, меняет стадию, ответственного, куда, даты, сумму и срок оплаты, закрывает сделку как проигранную с причиной, возвращает закрытую в работу, пишет и удаляет заметки. Стадия сделки и статус заявки держатся вместе в одной транзакции менеджера в обе стороны (таблицы раздела 5.6). Экранов в этой части нет.

**Architecture:** Контракты записи — `packages/contracts/src/deals.ts`; причины проигрыша вынесены в `deal-lost.ts`, потому что `leads.ts` теперь нужны причины, а `deals.ts` уже импортирует `leads.ts`. `apps/api/src/deals/deal-links.ts` — таблицы 5.6 чистыми функциями и общие шаги транзакции (блокировки, смена статуса основной заявки, пересчёт суммы и дат). `deals-store.ts` (`DealsStore`) — записи сделки; `leads/leads-store.ts` — та же смена заявки плюс её последствия для сделки. Контроллеры `deals.controller.ts`, `deal-notes.controller.ts`; ошибки — одна таблица `deal-refusals.ts`. Файлы пути AI и отправки не меняются; `deal-sweep.service.ts` тоже не меняется.

**Tech Stack:** TypeScript 6, Drizzle ORM 0.45, PostgreSQL 18, Vitest 5, zod 4. Новых зависимостей и переменных окружения нет.

**Spec:** `docs/superpowers/specs/2026-11-09-crm-funnel-design.md` — разделы 4.2, 5.4–5.6, 7, 10, 11.1, 14; карта: `docs/superpowers/plans/2026-11-09-stage-8/README.md`, строка 4 раздела 4, разделы 3г и 5.

**Откуда взят код плана.** Текст написан сразу с полным кодом; код отдельно не собирался. Затем план применён один раз (`apply-step.mjs`), коммит на задачу; числа и падения ниже — из этого прогона.

**Порядок блокировок.** Каждая транзакция менеджера в этой части: **клиент `FOR KEY SHARE` → сделка `FOR UPDATE` → заявки сделки `FOR UPDATE`**. Это тот же порядок, что у `deal.sweep` (`#customer` → `#openDeal`/`#readDeal` → `leads`) и у стирания (`customer-erasure.ts`: идентичности → клиент `FOR UPDATE` → диалоги `FOR UPDATE` → сделки `FOR UPDATE` → обновление заявок). Клиент берётся `FOR KEY SHARE`, а не `FOR SHARE`, как и у задачи: `FOR KEY SHARE` конфликтует только с `FOR UPDATE`, то есть дожидается стирания и видит `erased_at`, но не мешает ответу AI, который блокирует диалог и затем пишет строку клиента (`FOR NO KEY UPDATE`), и `AiLeads.#store` (`FOR SHARE`). Строка клиента в транзакции менеджера не пишется: источник Instagram у `POST /deals` — отдельным запросом после фиксации, как у задачи. Диалог транзакции не блокируют и не пишут; `POST /deals` ссылается на него внешним ключом уже после блокировки клиента. `PATCH /leads` сначала читает `leads.deal_id` без блокировки; если сделка есть — берёт клиента и сделку, затем заявку, и перечитывает `deal_id`. Изменился (задача привязала заявку в это время) — транзакция ничего не записала, повтор с новой сделкой (до 3 раз). Доказано тестами задачи 4: запрос ждёт сделку и не держит заявку, повтор при появившейся сделке, параллельные `PATCH /deals`, `PATCH /leads` и прогоны `deal.sweep` без единого отказа.

**Решения части** (спецификация их не задаёт; в спецификации CRM они помечены `[решение автора]`, строки 23–32 раздела 17):

| Что | Значение | Почему |
| --- | --- | --- |
| Стадия новой сделки вручную | `new_contact`, `stage_source = 'auto'`, ответственный — создавший, `facts_since = now()` (К6) | Менеджер открыл сделку, а не выбрал стадию: дальше её поднимут факты |
| `PATCH` закрытой сделки | `stage` — 409 `DEAL_CLOSED`, вернуть можно только `reopen`; остальные поля можно | Поправить сумму у завершённой поездки нужно; смена стадии закрытой обошла бы правила `reopen` |
| Какая заявка «основная» в таблице 5.6 | При отмене — по состоянию до изменения; при остальных статусах — после; заявка, которая перестала быть основной, передаёт стадию новой основной, если та не оплачена; стадия не падает с «Бронь» на «Лид», пока другая заявка сделки в статусе `booked`; со стадии «Оплата» в этом случае — на «Бронь» | Отменённая никогда не основная «после»; оплата неосновной делает её основной и должна двинуть сделку; перевод заявки в `new` при другой оплаченной сделку не трогает |
| Что считать «оплаченной сделкой» для `confirmPaid` | Есть заявка `paid` или стадия `paid`/`in_trip` | Сделка могла дойти до оплаты без заявки |
| `reopen` и заявки | Первая таблица 5.6, кроме оплаченной заявки: `paid` не меняется; отменённые заявки не воскресают | Возврат в работу — не возврат денег: деньги менеджер решает сам, журнала платежей в этом этапе нет |
| `reopen` стёртого клиента | 409 `DEAL_CUSTOMER_ERASED` | Новых дел для стёртых нет (раздел 4.3) |
| Окно дат | Годы 2000–2100 для `tripFrom`, `tripTo`, `paymentDueOn`; `tripFrom ≤ tripTo` (в теле — 400 схемы, с уже записанной датой — 400 `DEAL_DATES_INVERTED`) | Курсор `tripFrom` держит шесть цифр дня от 1970 (перенос части 3); опечатка в годе — ошибка |
| Комментарий у стёртого | `comment` в `PATCH /deals`, `POST lose`, `lostComment` при закрытии из заявки — 409 `DEAL_CUSTOMER_ERASED`; без комментария можно | Перенос части 1: стирание не должно возвращать свободный текст |
| Причина `other` у стёртого | Нельзя (нужен комментарий) — выбрать другую | Следствие строки выше |
| Запись `assigned` | `manager_id` — новый ответственный (пусто при снятии), как у задачи; кто сделал — `actor` | Так история показывает, на кого назначили |
| Снятый ответственный | Вернётся при следующем чтении сделки задачей (когда изменится её диалог), если диалог всё ещё у менеджера — принято | Перенос части 2: снимать в диалоге нельзя (это путь диалога, `takeover`), а сделка следует за диалогом |
| Сумма и валюта | Только вместе, валюта — три заглавные буквы | Проверка `deals_amount_check`; валюты в базе записаны так же |
| Комментарий к смене стадии | В той же записи истории; без смены стадии — отдельная запись `comment` | Как у заявки: статус с комментарием — одна строка |

**Отступления при применении:**

- **Сбой вспомогательного скрипта.** Скрипт синхронизации блоков (`sync-plan.mjs`, вне репозитория) приводил блоки плана к отформатированным файлам, но в первых версиях брал все файлы, которые уже есть в дереве. Поэтому после задачи 1 в плане оказался старый код четырёх ещё не применённых файлов: `apps/api/src/deals/deals.controller.ts`, `apps/api/src/deals/deals-admin.module.ts`, `apps/api/src/leads/leads-store.ts`, `apps/api/src/leads/leads.controller.ts`. `apply-step.mjs` записал старые версии двух файлов задачи 3 (`63` и `16` строк), что заметно по его выводу и по падениям с кодом 404. Эти четыре файла восстановлены вручную из исходного текста плана (первые два — записью файла, два других — точечными правками старого файла), затем их блоки возвращены в план. Скрипт ограничен списком файлов текущей задачи. В коммитах `4d9c727` и `8eaa327` план содержит старые блоки этих файлов; блоки задачи 3 исправлены в `ad7cbef`, задачи 4 — в коммите задачи 4. Второго применения плана не было.
- **Prettier.** Блоки `deals.ts`, `deal-links.ts`, `deal-links.spec.ts`, файлов задач 3 и 4 заменены отформатированными файлами, поведение не менялось.
- **Блокировка клиента.** В переносе части 1 для заметки указан `FOR SHARE`; в коде `FOR KEY SHARE`, как требует более поздняя строка переносов части 2, иначе взаимоблокировка с ответом AI.
- **Проверка порядка блокировок.** Временно заблокировал заявку раньше сделки в `PATCH /leads`: группа `order of the locks` — `Tests  4 failed | 2 passed | 23 skipped (29)`, стресс-тест тоже упал. Правка снята, файл сверен с копией.

**Часть готова, когда** задачи закоммичены, `pnpm check` — код 0 (или разобранные известные падения под нагрузкой), `check-files.mjs` — 0 расхождений.

## Global Constraints

1. Файлы `apps/api/src/ai/**`, `channels/message-sender.ts`, `channels/outgoing-messages.ts`, `conversations/conversations-store.ts` не меняются; пустой `git diff main` в задаче 5.
2. В журнал и ответы об ошибках — только id и коды; `withoutCustomerData` на каждой записи.
3. Порядок блокировок — абзац выше.
4. Деньги: цена и комиссия заявки не трогаются; `leads` меняется только в статусе и ответственном.

## Review Focus

1. **Порядок блокировок и повтор `PATCH /leads`** (задача 4): нет взаимоблокировки с `deal.sweep`, стиранием и транзакцией ответа AI; повтор при новой `deal_id`.
2. **Таблицы 5.6** (задачи 2–4): каждая строка; что считается основной заявкой до и после; `lost` с причиной, К5.
3. **Переносы**: заметка и комментарий после стирания (задача 3); окно лет (задача 1); пересчёт суммы и дат транзакцией менеджера (задачи 3, 4).
4. **Деньги и статус заявки**: `paid` не отменяется при `lost` без подтверждения, старые тесты `leads` проходят без правок сути.

**Сколько тестов проходит после каждой задачи.** До части — `Tests  3985`, `Test Files  419` (первый полный прогон этой части, минус её 13 новых тестов и 1 файл; совпадает с расчётом итога части 3; отдельно основа не прогонялась). Полный `pnpm check` идёт только на машине 8 ГБ; известные падения под нагрузкой перезапускаются отдельно с `--maxWorkers=2`.

| После задачи | `Tests` и `Test Files` |
| --- | --- |
| 1 | `Tests  3998` (`3997 passed`, `1 failed` — `samo-prices.spec.ts › a large answer`; отдельно с `--maxWorkers=2` — `Tests  60 passed (60)`), `Test Files  420`; типы, линтер, формат прошли; `pnpm build` — 0 |
| 2 | `Tests  4039` (`4038 passed`, `1 failed` — `samo-prices`; отдельно с `--maxWorkers=2` — `Tests  60 passed (60)`), `Test Files  421`; `pnpm build` — 0 |
| 3 | `Tests  4094` (`4093 passed`, `1 failed` — `samo-prices`; отдельно с `--maxWorkers=2` — `Tests  60 passed (60)`), `Test Files  422`; `pnpm build` — 0 |
| 4 | `Tests  4123` (`4122 passed`, `1 failed` — `samo-prices`; отдельно с `--maxWorkers=2` — `Tests  60 passed (60)`), `Test Files  423`; типы, линтер, формат прошли; `pnpm build` — 0 |
| 5 | `Tests  4123` (`4122 passed`, `1 failed` — `samo-prices`; отдельно с `--maxWorkers=2` — `Tests  60 passed (60)`), `Test Files  423`; типы, линтер, формат прошли; `pnpm build` — 0; `git diff main` по путям AI — 0 строк |
| Исправления построчной и итоговой проверок | `Tests  4129` (`4109 passed`, `20 failed` — `samo-prices` 1, `channel-pipeline` 2, `message-sender` 16, `waha-pipeline` 1; эти 4 файла отдельно с `--maxWorkers=2` — `Tests  92 passed (92)`), `Test Files  423`; типы, линтер, формат — 0; `pnpm build` — 0 |

---
### Task 1: Контракты записи

**Files:**
- Create: `packages/contracts/src/deal-lost.ts`, `packages/contracts/src/deals-write.spec.ts`
- Modify: `packages/contracts/src/deals.ts`, `packages/contracts/src/leads.ts`

- [ ] **Step 1: Убедиться, что основа — та, на которой написан план**

```bash
while read -r hash file; do [ "$(git hash-object "$file")" = "$hash" ] || echo "ОТЛИЧАЕТСЯ: $file"; done <<'EOF2'
57302beab93bb948fbd874bf477960e0c6aa19d3 packages/contracts/src/deals.ts
2d8e08c8ed95d08e6efc555eb7d5c154e8f9e2ea packages/contracts/src/leads.ts
f14337463a5053134f2be0b4152461655a2de6f2 apps/api/src/leads/leads-store.ts
cc9cc916ec68a907f3e3c56a266dc896ea1a77e9 apps/api/src/leads/leads.controller.ts
f4b4d76f8bac6b823ead0c760799f892a27115fa apps/api/src/deals/deals.controller.ts
de94bab7761ff5fd9f5f308378a652603cfb41e8 apps/api/src/deals/deals-admin.module.ts
EOF2
echo checked
```

Expected: одна строка `checked`, ни одной `ОТЛИЧАЕТСЯ`.

- [ ] **Step 2: Написать падающие тесты**

Создайте `packages/contracts/src/deals-write.spec.ts`:

```ts
import { describe, expect, it } from 'vitest';
import {
  CUSTOMER_NOTE_MAX,
  DEAL_COMMENT_MAX,
  DEAL_OPEN_STAGES,
  DEAL_STAGES,
  DealCreateSchema,
  DealLoseSchema,
  DealNoteCreateSchema,
  DealReopenSchema,
  DealUpdateSchema,
} from './deals.js';
import { LeadUpdateSchema } from './leads.js';

const ID = '01923d4e-0000-7000-8000-000000000000';

describe('the writing of the deals', () => {
  it('opens a deal on a conversation, nothing else', () => {
    expect(DealCreateSchema.parse({ conversationId: ID.toUpperCase() })).toEqual({
      conversationId: ID,
    });
    expect(DealCreateSchema.safeParse({ conversationId: 'x' }).success).toBe(false);
    expect(DealCreateSchema.safeParse({ conversationId: ID, stage: 'lead' }).success).toBe(false);
  });

  it('changes any stage but lost, and refuses an empty change or an unknown field', () => {
    expect(DealUpdateSchema.parse({ stage: 'returned' })).toEqual({ stage: 'returned' });
    expect(DealUpdateSchema.safeParse({ stage: 'lost' }).success).toBe(false);
    expect(DealUpdateSchema.safeParse({}).success).toBe(false);
    expect(DealUpdateSchema.safeParse({ stage: 'lead', other: 1 }).success).toBe(false);
  });

  it('takes a manager by id, or null to take the deal off them', () => {
    expect(DealUpdateSchema.parse({ assignedManagerId: ID.toUpperCase() })).toEqual({
      assignedManagerId: ID,
    });
    expect(DealUpdateSchema.parse({ assignedManagerId: null })).toEqual({
      assignedManagerId: null,
    });
  });

  it('keeps dates within the years the cursor and a manager can mean', () => {
    for (const date of ['2000-01-01', '2100-12-31']) {
      expect(DealUpdateSchema.safeParse({ tripFrom: date }).success).toBe(true);
      expect(DealUpdateSchema.safeParse({ tripTo: date }).success).toBe(true);
      expect(DealUpdateSchema.safeParse({ paymentDueOn: date }).success).toBe(true);
    }
    for (const date of ['1999-12-31', '2101-01-01', '4708-01-01', '2026-13-01', '2026-1-1']) {
      expect(DealUpdateSchema.safeParse({ tripFrom: date }).success).toBe(false);
      expect(DealUpdateSchema.safeParse({ tripTo: date }).success).toBe(false);
      expect(DealUpdateSchema.safeParse({ paymentDueOn: date }).success).toBe(false);
    }
    expect(DealUpdateSchema.safeParse({ tripFrom: null }).success).toBe(true);
  });

  it('refuses dates the wrong way round in one body', () => {
    expect(
      DealUpdateSchema.safeParse({ tripFrom: '2027-01-10', tripTo: '2027-01-01' }).success,
    ).toBe(false);
    expect(
      DealUpdateSchema.safeParse({ tripFrom: '2027-01-10', tripTo: '2027-01-10' }).success,
    ).toBe(true);
  });

  it('takes a sum only with its currency', () => {
    expect(DealUpdateSchema.safeParse({ amount: 100 }).success).toBe(false);
    expect(DealUpdateSchema.safeParse({ currency: 'USD' }).success).toBe(false);
    expect(DealUpdateSchema.safeParse({ amount: null, currency: 'USD' }).success).toBe(false);
    expect(DealUpdateSchema.safeParse({ amount: 100.5, currency: 'USD' }).success).toBe(true);
    expect(DealUpdateSchema.safeParse({ amount: null, currency: null }).success).toBe(true);
    expect(DealUpdateSchema.safeParse({ amount: -1, currency: 'USD' }).success).toBe(false);
    expect(DealUpdateSchema.safeParse({ amount: 1.001, currency: 'USD' }).success).toBe(false);
    expect(DealUpdateSchema.safeParse({ amount: 1, currency: 'usd' }).success).toBe(false);
  });

  it('refuses a text PostgreSQL would refuse', () => {
    expect(DealUpdateSchema.safeParse({ destination: 'Ке\0мер' }).success).toBe(false);
    expect(DealUpdateSchema.safeParse({ comment: 'a\0' }).success).toBe(false);
    expect(DealUpdateSchema.safeParse({ destination: ' ' }).success).toBe(false);
    expect(DealUpdateSchema.safeParse({ comment: 'x'.repeat(DEAL_COMMENT_MAX + 1) }).success).toBe(
      false,
    );
  });

  it('closes with a reason a manager may choose, and `other` needs a comment', () => {
    expect(DealLoseSchema.parse({ reason: 'silent' })).toEqual({ reason: 'silent' });
    expect(DealLoseSchema.safeParse({ reason: 'other' }).success).toBe(false);
    expect(DealLoseSchema.parse({ reason: 'other', comment: ' Передумал ' })).toEqual({
      reason: 'other',
      comment: 'Передумал',
    });
    expect(DealLoseSchema.safeParse({ reason: 'customer_erased' }).success).toBe(false);
    expect(DealLoseSchema.safeParse({ reason: 'merged' }).success).toBe(false);
    expect(DealLoseSchema.safeParse({ reason: 'silent', confirmPaid: 'yes' }).success).toBe(false);
    expect(DealLoseSchema.parse({ reason: 'silent', confirmPaid: true }).confirmPaid).toBe(true);
  });

  it('reopens at an open stage only', () => {
    expect(DEAL_OPEN_STAGES).toEqual(DEAL_STAGES.filter((stage) => stage !== 'returned'));
    expect(DealReopenSchema.parse({ stage: 'in_trip' })).toEqual({ stage: 'in_trip' });
    expect(DealReopenSchema.safeParse({ stage: 'returned' }).success).toBe(false);
    expect(DealReopenSchema.safeParse({ stage: 'lost' }).success).toBe(false);
  });

  it('takes the text of a note', () => {
    expect(DealNoteCreateSchema.parse({ text: ' Перезвонить ' })).toEqual({ text: 'Перезвонить' });
    expect(DealNoteCreateSchema.safeParse({ text: '' }).success).toBe(false);
    expect(DealNoteCreateSchema.safeParse({ text: 'a\0' }).success).toBe(false);
    expect(
      DealNoteCreateSchema.safeParse({ text: 'x'.repeat(CUSTOMER_NOTE_MAX + 1) }).success,
    ).toBe(false);
  });
});

describe('the reason a lead gives for the deal', () => {
  it('goes only with the cancelling of the lead', () => {
    expect(LeadUpdateSchema.parse({ status: 'cancelled', lostReason: 'silent' })).toEqual({
      status: 'cancelled',
      lostReason: 'silent',
    });
    expect(LeadUpdateSchema.safeParse({ status: 'booked', lostReason: 'silent' }).success).toBe(
      false,
    );
    expect(LeadUpdateSchema.safeParse({ lostReason: 'silent' }).success).toBe(false);
  });

  it('needs a comment for `other`, and a reason for a comment', () => {
    expect(LeadUpdateSchema.safeParse({ status: 'cancelled', lostReason: 'other' }).success).toBe(
      false,
    );
    expect(
      LeadUpdateSchema.safeParse({ status: 'cancelled', lostReason: 'other', lostComment: 'x' })
        .success,
    ).toBe(true);
    expect(LeadUpdateSchema.safeParse({ status: 'cancelled', lostComment: 'x' }).success).toBe(
      false,
    );
    expect(
      LeadUpdateSchema.safeParse({ status: 'cancelled', lostReason: 'other', lostComment: 'a\0' })
        .success,
    ).toBe(false);
  });

  it('has no confirmPaid and no service reason', () => {
    expect(LeadUpdateSchema.safeParse({ status: 'cancelled', confirmPaid: true }).success).toBe(
      false,
    );
    expect(LeadUpdateSchema.safeParse({ status: 'cancelled', lostReason: 'merged' }).success).toBe(
      false,
    );
  });
});
```

- [ ] **Step 3: Убедиться, что тесты падают**

Run: `pnpm exec vitest run packages/contracts/src/deals-write.spec.ts`

Expected: падают все тесты файла: `Tests  12 failed | 1 passed (13)`

- [ ] **Step 4: Контракты**

Создайте `packages/contracts/src/deal-lost.ts`:

```ts
/*
 * The reasons a deal is lost (the spec of the CRM, section 3). A file of their own: the leads need
 * them too — a cancelled lead may lose its deal — and `deals.ts` imports the statuses of the leads.
 */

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

export const DEAL_COMMENT_MAX = 2_000;
```

Замените содержимое `packages/contracts/src/deals.ts`:

```ts
import * as z from 'zod';
import { CONVERSATION_CHANNELS, CONVERSATION_STATUSES } from './conversations.js';
import { DEAL_ALL_LOST_REASONS, DEAL_COMMENT_MAX, DEAL_LOST_REASONS } from './deal-lost.js';
import { LEAD_STATUSES } from './leads.js';

export * from './deal-lost.js';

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
/** The stages of an open deal, in order: what `POST /deals/:id/reopen` takes. */
export const DEAL_OPEN_STAGES = [
  'new_contact',
  'discovery',
  'offers_shown',
  'tour_chosen',
  'lead',
  'booked',
  'paid',
  'in_trip',
] as const;

/** Who set the current stage: the job `deal.sweep`, or a manager. */
export const DEAL_STAGE_SOURCES = ['auto', 'manager'] as const;
export type DealStageSource = (typeof DEAL_STAGE_SOURCES)[number];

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
/** The largest sum `deals.amount` (numeric 12, 2) takes, rounded down. */
export const DEAL_AMOUNT_MAX = 9_999_999_999;
/**
 * The years of the dates a manager gives. The cursor of `tripFrom` holds six digits of a day from
 * 1970: a date after the year 4707 would break the next page, and a year this far is a typo anyway.
 */
export const DEAL_DATE_YEAR_MIN = 2000;
export const DEAL_DATE_YEAR_MAX = 2100;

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

const DealIdSchema = z.uuid().transform((id) => id.toLowerCase());

/** A date a manager gives, within the years of DEAL_DATE_YEAR_MIN and DEAL_DATE_YEAR_MAX. */
const DealDateSchema = z.iso.date().refine(
  (date) => {
    const year = Number(date.slice(0, 4));
    return year >= DEAL_DATE_YEAR_MIN && year <= DEAL_DATE_YEAR_MAX;
  },
  { message: 'The year is out of range' },
);

/** Body of `POST /api/deals`: a new deal by hand, on one conversation. */
export const DealCreateSchema = z.strictObject({ conversationId: DealIdSchema });
export type DealCreate = z.infer<typeof DealCreateSchema>;

/**
 * Body of `PATCH /api/deals/:id`: any stage but `lost` (`POST .../lose` closes a deal with its
 * reason), the manager (null takes the deal off them), the place, the dates, the sum with its
 * currency, the date payment is due, and a comment for the history. At least one.
 */
export const DealUpdateSchema = z
  .strictObject({
    stage: z.enum(DEAL_STAGES).optional(),
    assignedManagerId: DealIdSchema.nullable().optional(),
    destination: typed(DEAL_DESTINATION_MAX).nullable().optional(),
    tripFrom: DealDateSchema.nullable().optional(),
    tripTo: DealDateSchema.nullable().optional(),
    amount: z.number().min(0).max(DEAL_AMOUNT_MAX).multipleOf(0.01).nullable().optional(),
    currency: z
      .string()
      .regex(/^[A-Z]{3}$/)
      .nullable()
      .optional(),
    paymentDueOn: DealDateSchema.nullable().optional(),
    comment: typed(DEAL_COMMENT_MAX).optional(),
  })
  .refine((update) => Object.values(update).some((value) => value !== undefined), {
    message: 'Nothing to change',
  })
  .refine(({ tripFrom, tripTo }) => !tripFrom || !tripTo || tripFrom <= tripTo, {
    path: ['tripTo'],
    message: 'The trip ends before it starts',
  })
  .refine(
    ({ amount, currency }) =>
      (amount === undefined) === (currency === undefined) &&
      (amount === null) === (currency === null),
    { path: ['currency'], message: 'A sum goes with its currency' },
  );
export type DealUpdate = z.infer<typeof DealUpdateSchema>;

/** Body of `POST /api/deals/:id/lose`: a reason, a comment (needed for `other`), confirmPaid. */
export const DealLoseSchema = z
  .strictObject({
    reason: z.enum(DEAL_LOST_REASONS),
    comment: typed(DEAL_COMMENT_MAX).optional(),
    /** Closing a deal with money on it needs this: the paid lead stays, the money is a manager's. */
    confirmPaid: z.boolean().optional(),
  })
  .refine(({ reason, comment }) => reason !== 'other' || comment !== undefined, {
    path: ['comment'],
    message: 'The reason `other` needs a comment',
  });
export type DealLose = z.infer<typeof DealLoseSchema>;

/** Body of `POST /api/deals/:id/reopen`: the open stage the deal returns to. */
export const DealReopenSchema = z.strictObject({ stage: z.enum(DEAL_OPEN_STAGES) });
export type DealReopen = z.infer<typeof DealReopenSchema>;

/** Body of `POST /api/deals/:id/notes`. */
export const DealNoteCreateSchema = z.strictObject({ text: typed(CUSTOMER_NOTE_MAX) });
export type DealNoteCreate = z.infer<typeof DealNoteCreateSchema>;

export const DealErrorCode = {
  /** 404: no such deal. */
  notFound: 'DEAL_NOT_FOUND',
  /** 404: `POST /deals` names a conversation that does not exist. */
  conversationNotFound: 'DEAL_CONVERSATION_NOT_FOUND',
  /** 409: the customer already has an open deal. */
  openExists: 'DEAL_OPEN_EXISTS',
  /** 409: the deal is closed: only `reopen` changes its stage. */
  closed: 'DEAL_CLOSED',
  /** 409: `reopen` of a deal that is open. */
  notClosed: 'DEAL_NOT_CLOSED',
  /** 409: the customer's data were erased: no text, no new deal. */
  customerErased: 'DEAL_CUSTOMER_ERASED',
  /** 409: the deal has money on it and `confirmPaid` was not given. */
  paidConfirmRequired: 'DEAL_PAID_CONFIRM_REQUIRED',
  /** 409: the last lead of the deal is being cancelled, and the deal needs a reason to close. */
  lostReasonRequired: 'DEAL_LOST_REASON_REQUIRED',
  /** 400: the manager to assign does not exist or is not active. */
  managerUnknown: 'DEAL_MANAGER_UNKNOWN',
  /** 400: `tripTo` before `tripFrom`, against the date the deal already has. */
  datesInverted: 'DEAL_DATES_INVERTED',
  /** 404: no such note. */
  noteNotFound: 'DEAL_NOTE_NOT_FOUND',
  /** 403: only its author or an administrator deletes a note. */
  noteForbidden: 'DEAL_NOTE_FORBIDDEN',
} as const;
```

Замените содержимое `packages/contracts/src/leads.ts`:

```ts
import * as z from 'zod';
import { DEAL_COMMENT_MAX, DEAL_LOST_REASONS } from './deal-lost.js';
import { ErrorLogCursorSchema } from './error-log.js';
import { OfferSummarySchema, RECHECK_STATUSES } from './search.js';

/*
 * Leads (spec, sections 4 «Продажа», 7 «Заявка» and 9; stage 4, part 3): a customer chose an offer
 * the AI showed, and a manager takes it from there. Every signed-in manager, of either role, sees
 * and changes every lead (the owner's answer 4). The lists of values are the API's tables' own (a
 * test checks that the two agree).
 */

/** The way of a lead: new → in progress → booked → paid, or cancelled. */
export const LEAD_STATUSES = ['new', 'in_progress', 'booked', 'paid', 'cancelled'] as const;
export type LeadStatus = (typeof LEAD_STATUSES)[number];
/** Who made the lead: the AI (`create_lead`), or a manager by hand. */
export const LEAD_SOURCES = ['ai', 'manager'] as const;
export type LeadSource = (typeof LEAD_SOURCES)[number];

/**
 * Why the AI handed a conversation to a manager (spec, section 7 «Передача менеджеру»): `lead` — a
 * lead was made; `asked` — the AI called `handoff_to_human` (the customer asked for a person, or
 * the AI cannot help); `ai_failed` — the AI's turn failed twice in a row (part 4).
 */
export const HANDOFF_REASONS = ['lead', 'asked', 'ai_failed'] as const;
export type HandoffReason = (typeof HANDOFF_REASONS)[number];

/** Leads on a page of the list. */
export const LEADS_PAGE_SIZE = 50;
/** The latest events of a lead's history its card shows. */
export const LEAD_EVENTS_MAX = 100;
/** The longest comment, booking number and note a manager writes. */
export const LEAD_COMMENT_MAX = 2_000;
export const LEAD_BOOKING_REF_MAX = 100;
export const LEAD_NOTE_MAX = 2_000;
/** The largest commission `leads.commission_amount` (numeric 12, 2) takes, rounded down. */
export const LEAD_COMMISSION_MAX = 9_999_999_999;

const Iso = z.iso.datetime({ offset: true });
const ManagerRefSchema = z.object({ id: z.uuid(), name: z.string() });

/** Query of `GET /api/leads`: newest first, all or of one status, page by page. */
export const LeadsQuerySchema = z.object({
  status: z.enum(LEAD_STATUSES).optional(),
  before: ErrorLogCursorSchema.optional(),
});
export type LeadsQuery = z.infer<typeof LeadsQuerySchema>;

/** A lead as the queue of the «Заявки» section shows it. */
export const LeadSummarySchema = z.object({
  id: z.uuid(),
  conversationId: z.uuid(),
  customerId: z.uuid(),
  source: z.enum(LEAD_SOURCES),
  status: z.enum(LEAD_STATUSES),
  /** As the customer gave it. */
  customerName: z.string(),
  /** Digits of the international number, from the channel; null when it has none. */
  phone: z.string().nullable(),
  hotel: z.string(),
  resort: z.string(),
  checkIn: z.iso.date(),
  nights: z.int(),
  /** The price when the offer was found, and the one the recheck found (null when none). */
  priceAtSearch: z.number(),
  priceAtRecheck: z.number().nullable(),
  recheckStatus: z.enum(RECHECK_STATUSES),
  currency: z.string(),
  /** The manager who holds it; null until a manager takes the conversation or changes the lead. */
  assignedManager: ManagerRefSchema.nullable(),
  createdAt: Iso,
  updatedAt: Iso,
});
export type LeadSummary = z.infer<typeof LeadSummarySchema>;

/** Response of `GET /api/leads`. */
export const LeadsResponseSchema = z.object({
  leads: z.array(LeadSummarySchema),
  /** Pass as `before` for the next, older page; null when there is none. */
  nextBefore: ErrorLogCursorSchema.nullable(),
});
export type LeadsResponse = z.infer<typeof LeadsResponseSchema>;

/** One entry of a lead's history: its creation, a change of status, a comment. */
export const LeadEventViewSchema = z.object({
  id: z.uuid(),
  /** Who: null for the AI and the system. */
  manager: ManagerRefSchema.nullable(),
  /** Null for the creation. */
  fromStatus: z.enum(LEAD_STATUSES).nullable(),
  toStatus: z.enum(LEAD_STATUSES),
  comment: z.string().nullable(),
  createdAt: Iso,
});
export type LeadEventView = z.infer<typeof LeadEventViewSchema>;

/** Response of `GET /api/leads/:id` and `PATCH /api/leads/:id`: the card of a lead. */
export const LeadDetailsSchema = LeadSummarySchema.extend({
  /** The offer as it was found (the snapshot the AI showed). */
  offer: OfferSummarySchema,
  supplierBookingRef: z.string().nullable(),
  commissionAmount: z.number().nullable(),
  note: z.string().nullable(),
  /** The latest LEAD_EVENTS_MAX entries, oldest first. */
  events: z.array(LeadEventViewSchema),
});
export type LeadDetails = z.infer<typeof LeadDetailsSchema>;

/**
 * Body of `PATCH /api/leads/:id`: what a manager changes — the status (written in the history,
 * with the comment if one is given), a comment alone, the supplier's booking number, the
 * commission, the note (null clears the last three). At least one. With `status: 'cancelled'`, the
 * reason the deal closes for when this was its last lead (the spec of the CRM, section 5.6);
 * `other` needs `lostComment`. There is no `confirmPaid` here: a paid lead keeps its deal open.
 */
export const LeadUpdateSchema = z
  .strictObject({
    status: z.enum(LEAD_STATUSES).optional(),
    comment: z.string().trim().min(1).max(LEAD_COMMENT_MAX).optional(),
    supplierBookingRef: z.string().trim().min(1).max(LEAD_BOOKING_REF_MAX).nullable().optional(),
    commissionAmount: z
      .number()
      .min(0)
      .max(LEAD_COMMISSION_MAX)
      .multipleOf(0.01)
      .nullable()
      .optional(),
    note: z.string().trim().min(1).max(LEAD_NOTE_MAX).nullable().optional(),
    lostReason: z.enum(DEAL_LOST_REASONS).optional(),
    lostComment: z
      .string()
      .trim()
      .min(1)
      .max(DEAL_COMMENT_MAX)
      .refine((text) => !text.includes('\0'), { message: 'NUL is not allowed' })
      .optional(),
  })
  .refine((update) => Object.values(update).some((value) => value !== undefined), {
    message: 'Nothing to change',
  })
  .refine(({ status, lostReason }) => lostReason === undefined || status === 'cancelled', {
    path: ['lostReason'],
    message: 'A reason goes with the cancelling of the lead',
  })
  .refine(({ lostReason, lostComment }) => lostComment === undefined || lostReason !== undefined, {
    path: ['lostComment'],
    message: 'A comment goes with a reason',
  })
  .refine(({ lostReason, lostComment }) => lostReason !== 'other' || lostComment !== undefined, {
    path: ['lostComment'],
    message: 'The reason `other` needs a comment',
  });
export type LeadUpdate = z.infer<typeof LeadUpdateSchema>;
```

- [ ] **Step 5: Убедиться, что тесты проходят**

Run: `pnpm exec vitest run packages/contracts/src/deals-write.spec.ts`

Expected: все тесты файла проходят: `Tests  13 passed (13)`

- [ ] **Step 6: Прогнать все проверки**

Run: `pnpm check` и отдельно `pnpm build`

Expected: код 0 (настоящий результат — строка 1 таблицы в начале плана).

- [ ] **Step 7: Коммит**

```bash
git add packages/contracts/src/deal-lost.ts packages/contracts/src/deals-write.spec.ts packages/contracts/src/deals.ts packages/contracts/src/leads.ts docs/superpowers/plans/2026-11-09-stage-8/04-deal-changes.md
git commit -m "feat(contracts): the writing of deals: new, change, lose, reopen, notes, the reason from a lead

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---
### Task 2: Правила связи заявки и сделки

**Files:**
- Create: `apps/api/src/deals/deal-links.ts`, `apps/api/src/deals/deal-links.spec.ts`

- [ ] **Step 1: Написать падающие тесты**

Создайте `apps/api/src/deals/deal-links.spec.ts`:

```ts
import type { DealStage, LeadStatus } from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import type { DealRow } from '../db/schema.js';
import {
  type LeadOfDeal,
  mainLeadStatusFor,
  mainOf,
  planOfLeadStatus,
  recomputedDetails,
  stageForLeadStatus,
} from './deal-links.js';

const lead = (id: string, status: LeadStatus, price = 100): LeadOfDeal => ({
  id,
  status,
  assignedManagerId: null,
  checkIn: '2027-02-01',
  nights: 7,
  resortName: 'Кемер',
  priceAtSearch: price,
  priceAtRecheck: null,
  currency: 'USD',
});

const deal = (values: Partial<DealRow> = {}): DealRow =>
  ({
    destination: null,
    tripFrom: null,
    tripTo: null,
    amount: null,
    currency: null,
    detailsByManager: false,
    ...values,
  }) as DealRow;

describe('the main lead', () => {
  it('is the newest paid, else the newest not cancelled, else none', () => {
    expect(mainOf([lead('c', 'new'), lead('b', 'paid'), lead('a', 'paid')])?.id).toBe('b');
    expect(mainOf([lead('b', 'cancelled'), lead('a', 'new')])?.id).toBe('a');
    expect(mainOf([lead('a', 'cancelled')])).toBeUndefined();
    expect(mainOf([])).toBeUndefined();
  });
});

describe('a stage a manager sets, for the main lead (the first table of 5.6)', () => {
  it.each<[DealStage, LeadStatus, LeadStatus | null]>([
    ['lead', 'booked', 'in_progress'],
    ['lead', 'paid', 'in_progress'],
    ['lead', 'new', null],
    ['lead', 'in_progress', null],
    ['booked', 'new', 'booked'],
    ['booked', 'paid', 'booked'],
    ['booked', 'booked', null],
    ['paid', 'new', 'paid'],
    ['paid', 'paid', null],
    ['in_trip', 'booked', 'paid'],
    ['returned', 'in_progress', 'paid'],
    ['new_contact', 'paid', null],
    ['discovery', 'booked', null],
    ['offers_shown', 'new', null],
    ['tour_chosen', 'in_progress', null],
    ['lost', 'new', null],
  ])('%s over a lead %s makes it %s', (stage, status, expected) => {
    expect(mainLeadStatusFor(stage, status)).toBe(expected);
  });
});

describe('a status a manager sets, for the stage (the second table of 5.6)', () => {
  it.each<[LeadStatus, DealStage, DealStage | null]>([
    ['booked', 'lead', 'booked'],
    ['booked', 'paid', 'booked'],
    ['booked', 'in_trip', 'booked'],
    ['paid', 'lead', 'paid'],
    ['paid', 'booked', 'paid'],
    ['paid', 'in_trip', null],
    ['paid', 'paid', null],
    ['new', 'booked', 'lead'],
    ['new', 'paid', 'lead'],
    ['in_progress', 'paid', 'lead'],
    ['new', 'lead', null],
    ['in_progress', 'in_trip', null],
    ['new', 'discovery', null],
    ['cancelled', 'booked', null],
  ])('%s on a deal at %s moves it to %s', (status, stage, expected) => {
    expect(stageForLeadStatus(status, stage)).toBe(expected);
  });
});

describe('what a change of status does to the deal', () => {
  it('moves the stage when the lead is the main one', () => {
    expect(planOfLeadStatus([lead('a', 'new')], 'a', 'booked', 'lead')).toEqual({
      kind: 'stage',
      stage: 'booked',
    });
  });

  it('does nothing for a lead that is not the main one', () => {
    expect(
      planOfLeadStatus([lead('b', 'new'), lead('a', 'in_progress')], 'a', 'booked', 'lead'),
    ).toEqual({ kind: 'none' });
  });

  it('moves the stage when the payment makes a lead the main one', () => {
    expect(planOfLeadStatus([lead('b', 'new'), lead('a', 'new')], 'a', 'paid', 'lead')).toEqual({
      kind: 'stage',
      stage: 'paid',
    });
  });

  it('follows the new main lead when the main one stops being paid', () => {
    expect(
      planOfLeadStatus([lead('b', 'new'), lead('a', 'paid')], 'a', 'in_progress', 'paid'),
    ).toEqual({ kind: 'stage', stage: 'lead' });
    expect(planOfLeadStatus([lead('b', 'booked'), lead('a', 'paid')], 'a', 'new', 'paid')).toEqual({
      kind: 'stage',
      stage: 'booked',
    });
  });

  it('keeps the deal booked while another lead is still booked', () => {
    expect(
      planOfLeadStatus([lead('b', 'new'), lead('a', 'booked')], 'b', 'in_progress', 'booked'),
    ).toEqual({ kind: 'none' });
  });

  it('falls from paid to booked, not to lead, while another lead is still booked', () => {
    expect(planOfLeadStatus([lead('b', 'paid'), lead('a', 'booked')], 'b', 'new', 'paid')).toEqual({
      kind: 'stage',
      stage: 'booked',
    });
    expect(planOfLeadStatus([lead('b', 'new'), lead('a', 'paid')], 'a', 'booked', 'paid')).toEqual({
      kind: 'stage',
      stage: 'booked',
    });
  });

  it('leaves the stage when another paid lead stays the main one', () => {
    expect(planOfLeadStatus([lead('b', 'paid'), lead('a', 'paid')], 'b', 'new', 'paid')).toEqual({
      kind: 'none',
    });
  });

  it('closes the deal when the last lead is cancelled', () => {
    expect(planOfLeadStatus([lead('a', 'booked')], 'a', 'cancelled', 'booked')).toEqual({
      kind: 'lost',
    });
    expect(
      planOfLeadStatus([lead('b', 'cancelled'), lead('a', 'new')], 'a', 'cancelled', 'lead'),
    ).toEqual({ kind: 'lost' });
  });

  it('keeps the deal when another lead is alive or paid', () => {
    expect(
      planOfLeadStatus([lead('b', 'new'), lead('a', 'new')], 'b', 'cancelled', 'lead'),
    ).toEqual({ kind: 'none' });
    expect(
      planOfLeadStatus([lead('b', 'paid'), lead('a', 'paid')], 'b', 'cancelled', 'paid'),
    ).toEqual({ kind: 'none' });
  });

  it('does nothing when a lead that is not the main one is cancelled', () => {
    expect(
      planOfLeadStatus([lead('b', 'new'), lead('a', 'new')], 'a', 'cancelled', 'lead'),
    ).toEqual({ kind: 'none' });
  });
});

describe('the sum and the dates again', () => {
  it('come from the main lead', () => {
    expect(recomputedDetails(deal(), [lead('a', 'new', 250)])).toEqual({
      destination: 'Кемер',
      tripFrom: '2027-02-01',
      tripTo: '2027-02-08',
      amount: 250,
      currency: 'USD',
    });
  });

  it('write only what differs, and keep a place already there', () => {
    expect(
      recomputedDetails(
        deal({
          destination: 'Анталья',
          tripFrom: '2027-02-01',
          tripTo: '2027-02-08',
          amount: 100,
          currency: 'USD',
        }),
        [lead('a', 'new', 150)],
      ),
    ).toEqual({ amount: 150 });
  });

  it('never touch what a manager edited, and need a main lead', () => {
    expect(recomputedDetails(deal({ detailsByManager: true }), [lead('a', 'new')])).toEqual({});
    expect(recomputedDetails(deal(), [lead('a', 'cancelled')])).toEqual({});
  });
});
```

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `pnpm exec vitest run apps/api/src/deals/deal-links.spec.ts`

Expected: `Error: Cannot find module` от `./deal-links.js`; `Test Files  1 failed (1)`, `Tests  no tests`

- [ ] **Step 3: Правила и общие шаги транзакции**

Создайте `apps/api/src/deals/deal-links.ts`:

```ts
import { DEAL_STAGES, type DealLostReason, type DealStage, type LeadStatus } from '@amin/contracts';
import { and, desc, eq, isNull } from 'drizzle-orm';
import type { Db, Tx } from '../db/client.js';
import {
  customers,
  type DealRow,
  dealEvents,
  deals,
  leadEvents,
  leads,
  type NewDeal,
  offers,
} from '../db/schema.js';
import { type DealDetails, detailsOf } from './deal-facts.js';

/*
 * A deal and its leads stay together (the spec of the CRM, section 5.6): the two tables as pure
 * functions, and the steps every transaction of a manager shares. The order of the locks of all of
 * them is the job's and the erasure's: the customer `FOR KEY SHARE` (waits for an erasure, does not
 * stop a reply of the AI), the deal `FOR UPDATE`, the leads of the deal. Nothing here locks or
 * writes a conversation or the row of a customer.
 */

export type NewDealEvent = typeof dealEvents.$inferInsert;

/** A stage a manager sets; `lost` goes through closing with a reason. */
export type SettableStage = Exclude<DealStage, 'lost'>;

/** A lead of the deal as the rules need it. */
export interface LeadOfDeal {
  id: string;
  status: LeadStatus;
  assignedManagerId: string | null;
  checkIn: string;
  nights: number;
  resortName: string;
  priceAtSearch: number;
  priceAtRecheck: number | null;
  currency: string;
}

export const isClosedStage = (stage: DealStage): boolean =>
  stage === 'returned' || stage === 'lost';

/** The main lead (section 4.1) of rows newest first: the newest paid, else the newest not cancelled. */
export function mainOf<T extends { status: LeadStatus }>(rows: readonly T[]): T | undefined {
  return (
    rows.find((row) => row.status === 'paid') ?? rows.find((row) => row.status !== 'cancelled')
  );
}

/** The first table of 5.6: what a stage set by a manager makes of the main lead; null — nothing. */
export function mainLeadStatusFor(stage: DealStage, current: LeadStatus): LeadStatus | null {
  switch (stage) {
    case 'lead':
      return current === 'booked' || current === 'paid' ? 'in_progress' : null;
    case 'booked':
      return current === 'booked' ? null : 'booked';
    case 'paid':
    case 'in_trip':
    case 'returned':
      return current === 'paid' ? null : 'paid';
    default:
      return null;
  }
}

/** The second table of 5.6: the stage a new status of the main lead asks for; null — none. */
export function stageForLeadStatus(status: LeadStatus, stage: DealStage): SettableStage | null {
  switch (status) {
    case 'booked':
      return stage === 'booked' ? null : 'booked';
    case 'paid':
      return DEAL_STAGES.indexOf(stage as (typeof DEAL_STAGES)[number]) <
        DEAL_STAGES.indexOf('paid')
        ? 'paid'
        : null;
    case 'new':
    case 'in_progress':
      return stage === 'booked' || stage === 'paid' ? 'lead' : null;
    case 'cancelled':
      return null;
  }
}

export type LeadStatusPlan =
  { kind: 'none' } | { kind: 'stage'; stage: SettableStage } | { kind: 'lost' };

/**
 * What a change of a lead's status does to its open deal (5.6). `before` — the leads of the deal,
 * newest first. A cancelled lead is judged as it was (it is never main after it); any other status
 * as it will be, and a lead that stops being main hands the stage to the new main one, unless that
 * one is paid: a payment makes a lead main, and a paid lead elsewhere keeps the stage. While another
 * lead is still booked, the stage does not fall from booked to lead, and from paid it falls to booked.
 */
export function planOfLeadStatus(
  before: readonly LeadOfDeal[],
  leadId: string,
  status: LeadStatus,
  stage: DealStage,
): LeadStatusPlan {
  const after = before.map((row) => (row.id === leadId ? { ...row, status } : row));
  if (status === 'cancelled') {
    if (mainOf(before)?.id !== leadId) return { kind: 'none' };
    return after.some((row) => row.status !== 'cancelled') ? { kind: 'none' } : { kind: 'lost' };
  }
  const main = mainOf(after);
  const wasMain = mainOf(before)?.id === leadId;
  // Stopped being main: the stage follows the lead that is main now, unless that one is paid.
  if (main === undefined || (main.id !== leadId && (!wasMain || main.status === 'paid'))) {
    return { kind: 'none' };
  }
  const next = stageForLeadStatus(main.status, stage);
  if (next === null) {
    return { kind: 'none' };
  }
  // A live booking of another lead keeps the deal booked, or brings a paid one down to booked:
  // its payment term is still running.
  if (next === 'lead' && after.some((row) => row.id !== main.id && row.status === 'booked')) {
    return stage === 'paid' ? { kind: 'stage', stage: 'booked' } : { kind: 'none' };
  }
  return { kind: 'stage', stage: next };
}

/** What the deal should say again after its leads changed (5.3); empty when a manager edited it. */
export function recomputedDetails(deal: DealRow, rows: readonly LeadOfDeal[]): Partial<NewDeal> {
  const main = mainOf(rows);
  if (deal.detailsByManager || main === undefined) return {};
  const current: DealDetails = {
    destination: deal.destination,
    tripFrom: deal.tripFrom,
    tripTo: deal.tripTo,
    amount: deal.amount,
    currency: deal.currency,
  };
  const next = detailsOf(current, null, {
    checkIn: main.checkIn,
    nights: main.nights,
    resortName: main.resortName,
    price: main.priceAtRecheck ?? main.priceAtSearch,
    currency: main.currency,
  });
  const values: Partial<NewDeal> = {};
  if (next.destination !== current.destination) values.destination = next.destination;
  if (next.tripFrom !== current.tripFrom) values.tripFrom = next.tripFrom;
  if (next.tripTo !== current.tripTo) values.tripTo = next.tripTo;
  if (next.amount !== current.amount) values.amount = next.amount;
  if (next.currency !== current.currency) values.currency = next.currency;
  return values;
}

/** The columns of a stage a manager set (section 5.4): the job leaves the stage alone from now. */
export function stageValues(stage: SettableStage, at: Date): Partial<NewDeal> {
  return {
    stage,
    stageSource: 'manager',
    stageChangedAt: at,
    factsSince: at,
    closedAt: stage === 'returned' ? at : null,
  };
}

/** The columns of a deal closed as lost. `from` — its open stage. */
export function lostValues(
  from: SettableStage,
  reason: DealLostReason,
  comment: string | null,
  at: Date,
): Partial<NewDeal> {
  return {
    stage: 'lost',
    stageSource: 'manager',
    stageChangedAt: at,
    factsSince: at,
    lostReason: reason,
    lostComment: comment,
    lostFromStage: from,
    closedAt: at,
  };
}

/**
 * The customer `FOR KEY SHARE`: waits for an erasure (`FOR UPDATE`) and sees its `erased_at`, and
 * does not stop a reply of the AI, which locks its conversation and then writes this row.
 */
export async function lockCustomer(tx: Tx, customerId: string) {
  const [customer] = await tx
    .select({ erasedAt: customers.erasedAt })
    .from(customers)
    .where(eq(customers.id, customerId))
    .for('key share');
  return customer;
}

/** The customer and then the deal. Undefined when either is gone. */
export async function lockDeal(
  tx: Tx,
  dealId: string,
): Promise<{ deal: DealRow; erased: boolean } | undefined> {
  const [seen] = await tx
    .select({ customerId: deals.customerId })
    .from(deals)
    .where(eq(deals.id, dealId));
  if (seen === undefined) return undefined;
  const customer = await lockCustomer(tx, seen.customerId);
  if (customer === undefined) return undefined;
  const [deal] = await tx.select().from(deals).where(eq(deals.id, dealId)).for('update');
  return deal === undefined ? undefined : { deal, erased: customer.erasedAt !== null };
}

/** The leads of a locked deal, newest first, each locked in that order. */
export function leadsOfDeal(tx: Tx, dealId: string): Promise<LeadOfDeal[]> {
  return tx
    .select({
      id: leads.id,
      status: leads.status,
      assignedManagerId: leads.assignedManagerId,
      checkIn: offers.checkIn,
      nights: offers.nights,
      resortName: offers.resortName,
      priceAtSearch: leads.priceAtSearch,
      priceAtRecheck: leads.priceAtRecheck,
      currency: leads.currency,
    })
    .from(leads)
    .innerJoin(offers, eq(offers.id, leads.offerId))
    .where(eq(leads.dealId, dealId))
    .orderBy(desc(leads.createdAt), desc(leads.id))
    .for('update', { of: leads });
}

/** A status a manager's action gave a lead, in its history; the lead is theirs if nobody held it. */
export async function setLeadStatus(
  tx: Tx,
  lead: LeadOfDeal,
  status: LeadStatus,
  managerId: string,
  assignTo: string = managerId,
): Promise<void> {
  await tx
    .update(leads)
    .set({
      status,
      ...(lead.assignedManagerId === null ? { assignedManagerId: assignTo } : {}),
    })
    .where(eq(leads.id, lead.id));
  await tx.insert(leadEvents).values({
    leadId: lead.id,
    managerId,
    fromStatus: lead.status,
    toStatus: status,
    comment: null,
  });
}

/** The first table of 5.6 applied: the main lead follows the stage. The leads as they are after. */
export async function moveMainLead(
  tx: Tx,
  rows: LeadOfDeal[],
  stage: DealStage,
  managerId: string,
  assignTo: string = managerId,
): Promise<LeadOfDeal[]> {
  const main = mainOf(rows);
  if (main === undefined) return rows;
  const status = mainLeadStatusFor(stage, main.status);
  if (status === null) return rows;
  await setLeadStatus(tx, main, status, managerId, assignTo);
  return rows.map((row) =>
    row.id === main.id
      ? { ...row, status, assignedManagerId: row.assignedManagerId ?? assignTo }
      : row,
  );
}

/** Lost (5.6): every living lead of the deal is cancelled; paid ones stay as they are. */
export async function cancelLivingLeads(
  tx: Tx,
  rows: readonly LeadOfDeal[],
  managerId: string,
): Promise<void> {
  for (const lead of rows) {
    if (lead.status === 'new' || lead.status === 'in_progress' || lead.status === 'booked') {
      await setLeadStatus(tx, lead, 'cancelled', managerId);
    }
  }
}

/**
 * The deal after a manager changed the status of its lead in the lead's card (the second table of
 * 5.6): moves or closes it, or only corrects its sum and dates. `after` — its leads as they are now.
 */
export async function followLeadStatus(
  tx: Tx,
  deal: DealRow,
  plan: LeadStatusPlan,
  after: readonly LeadOfDeal[],
  managerId: string,
  lost: { reason: DealLostReason; comment: string | null } | undefined,
): Promise<void> {
  if (deal.stage === 'lost') return;
  const at = new Date();
  const values = recomputedDetails(deal, after);
  const events: NewDealEvent[] = [];
  const base = { dealId: deal.id, at, actor: 'manager', managerId } as const;
  if (plan.kind === 'stage') {
    Object.assign(values, stageValues(plan.stage, at));
    events.push({
      ...base,
      kind: 'stage',
      fromStage: deal.stage,
      toStage: plan.stage,
      fact: 'lead_status',
    });
  }
  if (plan.kind === 'lost' && lost !== undefined) {
    Object.assign(values, lostValues(deal.stage, lost.reason, lost.comment, at));
    events.push({
      ...base,
      kind: 'lost',
      fromStage: deal.stage,
      toStage: 'lost',
      fact: 'lead_status',
      comment: lost.comment,
    });
  }
  if (events.length > 0) {
    values.touchedAt = at;
    if (deal.assignedManagerId === null) {
      values.assignedManagerId = managerId;
      events.push({ ...base, kind: 'assigned' });
    }
  }
  if (Object.keys(values).length === 0) return;
  await tx.update(deals).set(values).where(eq(deals.id, deal.id));
  if (events.length > 0) await tx.insert(dealEvents).values(events);
}

/** The source of a customer of Instagram, when empty: a statement after the commit of the deal. */
export async function noteInstagramSource(db: Db, customerId: string): Promise<void> {
  await db
    .update(customers)
    .set({ source: 'instagram' })
    .where(and(eq(customers.id, customerId), isNull(customers.source), isNull(customers.erasedAt)));
}
```

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `pnpm exec vitest run apps/api/src/deals/deal-links.spec.ts`

Expected: `Tests  44 passed (44)`

- [ ] **Step 5: Прогнать все проверки**

Run: `pnpm check` и отдельно `pnpm build`

Expected: код 0 (настоящий результат — строка 2 таблицы).

- [ ] **Step 6: Коммит**

```bash
git add apps/api/src/deals/deal-links.ts apps/api/src/deals/deal-links.spec.ts docs/superpowers/plans/2026-11-09-stage-8/04-deal-changes.md
git commit -m "feat(crm): the rules of a deal and its leads, the steps a manager's transaction shares

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---
### Task 3: Запись сделки и маршруты

**Files:**
- Create: `apps/api/src/deals/deals-store.ts`, `apps/api/src/deals/deal-refusals.ts`, `apps/api/src/deals/deal-notes.controller.ts`, `apps/api/test/support/deal-world.ts`, `apps/api/test/deal-changes-api.int-spec.ts`
- Modify: `apps/api/src/deals/deals.controller.ts`, `apps/api/src/deals/deals-admin.module.ts`

- [ ] **Step 1: Написать падающие тесты**

Создайте `apps/api/test/support/deal-world.ts`:

```ts
import type { DealStage, LeadStatus } from '@amin/contracts';
import { ApiErrorSchema } from '@amin/contracts';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { asc, eq } from 'drizzle-orm';
import pg from 'pg';
import { vi } from 'vitest';
import type { Db } from '../../src/db/client.js';
import { DATABASE } from '../../src/db/database.module.js';
import { runMigrations } from '../../src/db/migrate.js';
import {
  dealEvents,
  deals,
  leadEvents,
  leads,
  type NewDeal,
  suppliers,
} from '../../src/db/schema.js';
import { signIn, type SignedInManager } from './auth.js';
import { createTestApp } from './create-test-app.js';
import { createDatabase, dropDatabase } from './db-admin.js';
import { LeadFixtures } from './lead-fixtures.js';

const MINUTE = 60_000;
/** Before anything a test does: a change moves the clock of a deal past it. */
export const HOUR_AGO = new Date(Date.now() - 60 * MINUTE);

type Method = 'GET' | 'POST' | 'PATCH' | 'DELETE';

/**
 * A database and an application of their own for the tests of the changes of a deal: a lock a test
 * holds and the job `deal.sweep` must see no rows of other files.
 */
export class DealWorld {
  private constructor(
    private readonly adminUrl: string,
    private readonly databaseName: string,
    readonly app: NestFastifyApplication,
    readonly db: Db,
    readonly pool: pg.Pool,
    readonly manager: SignedInManager,
    readonly admin: SignedInManager,
    readonly fixtures: LeadFixtures,
    private readonly supplierId: string,
  ) {}

  static async create(adminUrl: string): Promise<DealWorld> {
    const database = await createDatabase(adminUrl, 'amin_migrate');
    await runMigrations(database.url);
    const app = await createTestApp({ databaseUrl: database.url });
    const db = app.get<Db>(DATABASE);
    const pool = new pg.Pool({ connectionString: database.url, max: 8 });
    const manager = await signIn(app, { role: 'manager' });
    const admin = await signIn(app, { role: 'admin' });
    const [supplier] = await db.select({ id: suppliers.id }).from(suppliers);
    return new DealWorld(
      adminUrl,
      database.name,
      app,
      db,
      pool,
      manager,
      admin,
      new LeadFixtures(db, 'deal-world-'),
      supplier!.id,
    );
  }

  async close(): Promise<void> {
    await this.pool.end();
    await this.app.close();
    await dropDatabase(this.adminUrl, this.databaseName);
  }

  call(method: Method, url: string, options: { as?: SignedInManager | null; body?: object } = {}) {
    return this.app.inject({
      method,
      url: `/api${url}`,
      headers: options.as === null ? {} : { cookie: (options.as ?? this.manager).cookie },
      ...(options.body === undefined ? {} : { payload: options.body }),
    });
  }

  codeOf(response: { json: () => unknown }): string {
    return ApiErrorSchema.parse(response.json()).code;
  }

  /** A deal at `stage` with its leads, oldest first (the last one is the newest). */
  async deal(
    stage: DealStage,
    statuses: readonly LeadStatus[] = [],
    values: Partial<NewDeal> = {},
  ) {
    const conversation = await this.fixtures.conversation({
      phone: '996555123456',
      name: 'Айгуль',
    });
    const closed =
      stage === 'lost'
        ? { closedAt: HOUR_AGO, lostReason: 'silent' as const, lostFromStage: 'lead' as const }
        : stage === 'returned'
          ? { closedAt: HOUR_AGO }
          : {};
    const [deal] = await this.db
      .insert(deals)
      .values({
        customerId: conversation.customerId,
        conversationId: conversation.id,
        stage,
        factsSince: HOUR_AGO,
        stageChangedAt: HOUR_AGO,
        touchedAt: HOUR_AGO,
        ...closed,
        ...values,
      })
      .returning({ id: deals.id });
    const offerIds =
      statuses.length === 0 ? [] : await this.fixtures.offers(this.supplierId, statuses.length);
    const leadIds: string[] = [];
    for (const [index, status] of statuses.entries()) {
      const price = 1_000 + index * 100;
      leadIds.push(
        await this.fixtures.lead(conversation, offerIds[index]!, {
          status,
          dealId: deal!.id,
          priceAtSearch: price,
          priceAtRecheck: price,
          createdAt: new Date(HOUR_AGO.getTime() + index * MINUTE),
        }),
      );
    }
    return { id: deal!.id, conversation, customerId: conversation.customerId, leadIds };
  }

  async row(id: string) {
    const [row] = await this.db.select().from(deals).where(eq(deals.id, id));
    return row!;
  }

  async lead(id: string) {
    const [row] = await this.db.select().from(leads).where(eq(leads.id, id));
    return row!;
  }

  events(dealId: string) {
    return this.db
      .select()
      .from(dealEvents)
      .where(eq(dealEvents.dealId, dealId))
      .orderBy(asc(dealEvents.id));
  }

  leadEvents(leadId: string) {
    return this.db
      .select()
      .from(leadEvents)
      .where(eq(leadEvents.leadId, leadId))
      .orderBy(asc(leadEvents.id));
  }

  /** Resolves once exactly one query of this database waits for a lock. */
  oneQueryWaits(): Promise<void> {
    return vi.waitFor(
      async () => {
        const { rows } = await this.pool.query<{ n: number }>(
          `SELECT count(*)::int AS n FROM pg_stat_activity
             WHERE datname = current_database() AND wait_event_type = 'Lock'`,
        );
        if (rows[0]!.n !== 1) throw new Error(`${rows[0]!.n} queries wait`);
      },
      { timeout: 5_000, interval: 20 },
    );
  }
}
```

Создайте `apps/api/test/deal-changes-api.int-spec.ts`:

```ts
import { randomUUID } from 'node:crypto';
import { DealCardSchema, DealErrorCode, DealNoteViewSchema } from '@amin/contracts';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { conversations, customerNotes, customers, deals, managers } from '../src/db/schema.js';
import { DealWorld, HOUR_AGO } from './support/deal-world.js';

const ID = '01923d4e-0000-7000-8000-000000000000';

/** The writing of a deal over HTTP (stage 8, part 4); what a lead does to it is in the next file. */
describe('the changes of a deal', () => {
  let world: DealWorld;

  beforeAll(async () => {
    world = await DealWorld.create(inject('adminUrl'));
  }, 60_000);

  afterAll(async () => {
    await world.close();
  });

  const managerId = () => world.manager.manager.id;
  const eraseCustomer = async (customerId: string) => {
    await world.db
      .update(customers)
      .set({ erasedAt: new Date() })
      .where(eq(customers.id, customerId));
  };

  it('needs a session on every route', async () => {
    for (const [method, url] of [
      ['POST', '/deals'],
      ['PATCH', `/deals/${ID}`],
      ['POST', `/deals/${ID}/lose`],
      ['POST', `/deals/${ID}/reopen`],
      ['POST', `/deals/${ID}/notes`],
      ['DELETE', `/notes/${ID}`],
    ] as const) {
      expect((await world.call(method, url, { as: null })).statusCode).toBe(401);
    }
  });

  it('serves both roles', async () => {
    const deal = await world.deal('lead');
    for (const as of [world.manager, world.admin]) {
      const response = await world.call('PATCH', `/deals/${deal.id}`, {
        as,
        body: { comment: 'Звонил' },
      });
      expect(response.statusCode).toBe(200);
      DealCardSchema.parse(response.json());
    }
  });

  it('refuses a malformed request with 400, and never fails on it', async () => {
    const deal = await world.deal('lead');
    expect(
      (await world.call('PATCH', '/deals/not-a-uuid', { body: { comment: 'x' } })).statusCode,
    ).toBe(400);
    for (const body of [
      {},
      { stage: 'lost' },
      { other: 1 },
      { tripFrom: '4708-01-01' },
      { paymentDueOn: '1999-12-31' },
      { amount: 1 },
      { destination: 'a\0' },
      { assignedManagerId: 'x' },
    ]) {
      expect((await world.call('PATCH', `/deals/${deal.id}`, { body })).statusCode).toBe(400);
    }
    expect((await world.call('POST', '/deals', { body: {} })).statusCode).toBe(400);
    expect(
      (await world.call('POST', `/deals/${deal.id}/lose`, { body: { reason: 'other' } }))
        .statusCode,
    ).toBe(400);
    expect(
      (await world.call('POST', `/deals/${deal.id}/lose`, { body: { reason: 'customer_erased' } }))
        .statusCode,
    ).toBe(400);
    expect(
      (await world.call('POST', `/deals/${deal.id}/reopen`, { body: { stage: 'returned' } }))
        .statusCode,
    ).toBe(400);
    expect((await world.call('POST', `/deals/${deal.id}/notes`, { body: {} })).statusCode).toBe(
      400,
    );
  });

  it('answers 404 for a deal that does not exist', async () => {
    const missing = randomUUID();
    for (const [method, url, body] of [
      ['PATCH', `/deals/${missing}`, { comment: 'x' }],
      ['POST', `/deals/${missing}/lose`, { reason: 'silent' }],
      ['POST', `/deals/${missing}/reopen`, { stage: 'lead' }],
      ['POST', `/deals/${missing}/notes`, { text: 'x' }],
    ] as const) {
      const response = await world.call(method, url, { body });
      expect(response.statusCode).toBe(404);
      expect(world.codeOf(response)).toBe(DealErrorCode.notFound);
    }
  });

  describe('a new deal by hand', () => {
    it('opens on the conversation, the manager its holder, and leaves the stage to the facts', async () => {
      const conversation = await world.fixtures.conversation({ phone: '996555000001' });
      const before = Date.now();

      const response = await world.call('POST', '/deals', {
        body: { conversationId: conversation.id },
      });

      expect(response.statusCode).toBe(201);
      const card = DealCardSchema.parse(response.json());
      expect(card).toMatchObject({
        conversationId: conversation.id,
        stage: 'new_contact',
        stageSource: 'auto',
        assignedManager: { id: managerId() },
        previousDealId: null,
      });
      const row = await world.row(card.id);
      expect(row.factsSince.getTime()).toBeGreaterThanOrEqual(before - 1_000);
      expect(await world.events(card.id)).toMatchObject([
        { kind: 'created', actor: 'manager', managerId: managerId(), toStage: 'new_contact' },
      ]);
    });

    it('refuses a second open deal of the customer: 409', async () => {
      const deal = await world.deal('lead');
      const response = await world.call('POST', '/deals', {
        body: { conversationId: deal.conversation.id },
      });
      expect(response.statusCode).toBe(409);
      expect(world.codeOf(response)).toBe(DealErrorCode.openExists);
    });

    it('opens one deal out of two requests at once', async () => {
      const conversation = await world.fixtures.conversation({});
      const answers = await Promise.all(
        [0, 1].map(() =>
          world.call('POST', '/deals', { body: { conversationId: conversation.id } }),
        ),
      );
      expect(answers.map((answer) => answer.statusCode).sort()).toEqual([201, 409]);
    });

    it('remembers the deal before it', async () => {
      const closed = await world.deal('lost');
      const response = await world.call('POST', '/deals', {
        body: { conversationId: closed.conversation.id },
      });
      expect(DealCardSchema.parse(response.json()).previousDealId).toBe(closed.id);
    });

    it('answers 404 for no conversation and 409 for an erased customer', async () => {
      const missing = await world.call('POST', '/deals', {
        body: { conversationId: randomUUID() },
      });
      expect(missing.statusCode).toBe(404);
      expect(world.codeOf(missing)).toBe(DealErrorCode.conversationNotFound);

      const conversation = await world.fixtures.conversation({});
      await eraseCustomer(conversation.customerId);
      const erased = await world.call('POST', '/deals', {
        body: { conversationId: conversation.id },
      });
      expect(erased.statusCode).toBe(409);
      expect(world.codeOf(erased)).toBe(DealErrorCode.customerErased);
    });

    it('names Instagram the source of a customer of Instagram, when none is set', async () => {
      const conversation = await world.fixtures.conversation({});
      await world.db
        .update(conversations)
        .set({ channel: 'instagram' })
        .where(eq(conversations.id, conversation.id));
      await world.call('POST', '/deals', { body: { conversationId: conversation.id } });
      const [customer] = await world.db
        .select()
        .from(customers)
        .where(eq(customers.id, conversation.customerId));
      expect(customer?.source).toBe('instagram');
    });
  });

  describe('a stage a manager sets', () => {
    it.each([
      ['lead', 'booked', 'in_progress'],
      ['lead', 'paid', 'in_progress'],
      ['lead', 'new', 'new'],
      ['lead', 'in_progress', 'in_progress'],
      ['booked', 'new', 'booked'],
      ['booked', 'paid', 'booked'],
      ['paid', 'booked', 'paid'],
      ['in_trip', 'new', 'paid'],
      ['returned', 'in_progress', 'paid'],
      ['new_contact', 'paid', 'paid'],
      ['discovery', 'booked', 'booked'],
      ['offers_shown', 'new', 'new'],
      ['tour_chosen', 'new', 'new'],
    ] as const)('%s over a lead %s leaves it %s', async (stage, status, expected) => {
      const deal = await world.deal(stage === 'lead' ? 'tour_chosen' : 'lead', [status]);
      const response = await world.call('PATCH', `/deals/${deal.id}`, { body: { stage } });
      expect(response.statusCode).toBe(200);
      expect((await world.lead(deal.leadIds[0]!)).status).toBe(expected);
      const history = await world.leadEvents(deal.leadIds[0]!);
      expect(history).toHaveLength(status === expected ? 0 : 1);
      if (status !== expected) {
        expect(history[0]).toMatchObject({
          fromStatus: status,
          toStatus: expected,
          managerId: managerId(),
        });
      }
    });

    it('takes the stage from the job, and gives the deal to the manager', async () => {
      const deal = await world.deal('lead');
      await world.call('PATCH', `/deals/${deal.id}`, {
        body: { stage: 'booked', comment: 'Бронь в кабинете' },
      });
      const row = await world.row(deal.id);
      expect(row).toMatchObject({
        stage: 'booked',
        stageSource: 'manager',
        assignedManagerId: managerId(),
      });
      expect(row.factsSince.getTime()).toBeGreaterThan(HOUR_AGO.getTime());
      expect(row.stageChangedAt.getTime()).toBeGreaterThan(HOUR_AGO.getTime());
      expect(row.touchedAt.getTime()).toBeGreaterThan(HOUR_AGO.getTime());
      expect(await world.events(deal.id)).toMatchObject([
        {
          kind: 'stage',
          actor: 'manager',
          managerId: managerId(),
          fromStage: 'lead',
          toStage: 'booked',
          comment: 'Бронь в кабинете',
        },
        { kind: 'assigned', actor: 'manager', managerId: managerId() },
      ]);
    });

    it('closes the deal on `returned`', async () => {
      const deal = await world.deal('in_trip');
      await world.call('PATCH', `/deals/${deal.id}`, { body: { stage: 'returned' } });
      const row = await world.row(deal.id);
      expect(row.stage).toBe('returned');
      expect(row.closedAt).not.toBeNull();
    });

    it('does nothing for the stage already there', async () => {
      const deal = await world.deal('lead');
      await world.call('PATCH', `/deals/${deal.id}`, { body: { stage: 'lead' } });
      expect(await world.row(deal.id)).toMatchObject({
        stageSource: 'auto',
        touchedAt: HOUR_AGO,
        assignedManagerId: null,
      });
      expect(await world.events(deal.id)).toEqual([]);
    });

    it('refuses to move a closed deal: 409', async () => {
      const deal = await world.deal('returned');
      const response = await world.call('PATCH', `/deals/${deal.id}`, { body: { stage: 'lead' } });
      expect(response.statusCode).toBe(409);
      expect(world.codeOf(response)).toBe(DealErrorCode.closed);
    });

    it('still lets a closed deal be corrected', async () => {
      const deal = await world.deal('returned');
      const response = await world.call('PATCH', `/deals/${deal.id}`, {
        body: { amount: 5_000, currency: 'USD' },
      });
      expect(response.statusCode).toBe(200);
      expect(await world.row(deal.id)).toMatchObject({
        amount: 5_000,
        currency: 'USD',
        detailsByManager: true,
      });
    });

    it('recounts the sum and the dates when the main lead changes', async () => {
      const deal = await world.deal('paid', ['paid', 'paid'], { amount: 1_100, currency: 'USD' });
      await world.call('PATCH', `/deals/${deal.id}`, { body: { stage: 'lead' } });
      expect(await world.lead(deal.leadIds[1]!)).toMatchObject({ status: 'in_progress' });
      expect(await world.row(deal.id)).toMatchObject({
        amount: 1_000,
        currency: 'USD',
        tripFrom: '2026-11-03',
        tripTo: '2026-11-10',
        detailsByManager: false,
      });
    });
  });

  describe('the fields of a deal', () => {
    it('writes the place, the dates and the sum, and takes them from the job', async () => {
      const deal = await world.deal('lead');
      await world.call('PATCH', `/deals/${deal.id}`, {
        body: {
          destination: 'Кемер',
          tripFrom: '2027-02-01',
          tripTo: '2027-02-08',
          amount: 2_500.5,
          currency: 'EUR',
        },
      });
      expect(await world.row(deal.id)).toMatchObject({
        destination: 'Кемер',
        tripFrom: '2027-02-01',
        tripTo: '2027-02-08',
        amount: 2_500.5,
        currency: 'EUR',
        detailsByManager: true,
      });
      expect(await world.events(deal.id)).toMatchObject([
        { kind: 'details', actor: 'manager', managerId: managerId() },
      ]);
    });

    it('writes when payment is due without taking the details from the job', async () => {
      const deal = await world.deal('booked');
      await world.call('PATCH', `/deals/${deal.id}`, { body: { paymentDueOn: '2027-01-15' } });
      expect(await world.row(deal.id)).toMatchObject({
        paymentDueOn: '2027-01-15',
        detailsByManager: false,
      });
      expect(await world.events(deal.id)).toMatchObject([{ kind: 'details' }]);
    });

    it('clears a field with null', async () => {
      const deal = await world.deal('lead', [], {
        destination: 'Кемер',
        amount: 10,
        currency: 'USD',
      });
      await world.call('PATCH', `/deals/${deal.id}`, {
        body: { destination: null, amount: null, currency: null },
      });
      expect(await world.row(deal.id)).toMatchObject({
        destination: null,
        amount: null,
        currency: null,
      });
    });

    it('checks the order of the dates against the one the deal has', async () => {
      const deal = await world.deal('lead', [], { tripFrom: '2027-03-10' });
      const response = await world.call('PATCH', `/deals/${deal.id}`, {
        body: { tripTo: '2027-03-01' },
      });
      expect(response.statusCode).toBe(400);
      expect(world.codeOf(response)).toBe(DealErrorCode.datesInverted);
    });

    it('changes nothing and writes no history when all is as given', async () => {
      const deal = await world.deal('lead', [], { destination: 'Кемер' });
      const response = await world.call('PATCH', `/deals/${deal.id}`, {
        body: { destination: 'Кемер' },
      });
      expect(response.statusCode).toBe(200);
      expect(await world.row(deal.id)).toMatchObject({
        detailsByManager: false,
        touchedAt: HOUR_AGO,
      });
      expect(await world.events(deal.id)).toEqual([]);
    });

    it('writes a comment alone in the history', async () => {
      const deal = await world.deal('lead');
      await world.call('PATCH', `/deals/${deal.id}`, { body: { comment: 'Перезвонить' } });
      expect(await world.events(deal.id)).toMatchObject([
        { kind: 'comment', comment: 'Перезвонить' },
      ]);
      expect((await world.row(deal.id)).touchedAt.getTime()).toBeGreaterThan(HOUR_AGO.getTime());
    });
  });

  describe('the holder of a deal', () => {
    it('gives the deal, and the main lead if nobody holds it', async () => {
      const deal = await world.deal('lead', ['new']);
      await world.call('PATCH', `/deals/${deal.id}`, {
        as: world.admin,
        body: { assignedManagerId: managerId() },
      });
      expect(await world.row(deal.id)).toMatchObject({ assignedManagerId: managerId() });
      expect(await world.lead(deal.leadIds[0]!)).toMatchObject({ assignedManagerId: managerId() });
      expect(await world.events(deal.id)).toMatchObject([
        { kind: 'assigned', actor: 'manager', managerId: managerId() },
      ]);
    });

    it('leaves a lead somebody holds', async () => {
      const deal = await world.deal('lead', ['new']);
      await world.db.update(deals).set({ assignedManagerId: null }).where(eq(deals.id, deal.id));
      await world.call('PATCH', `/deals/${deal.id}`, {
        body: { assignedManagerId: world.admin.manager.id },
      });
      const leadId = deal.leadIds[0]!;
      await world.call('PATCH', `/deals/${deal.id}`, {
        as: world.admin,
        body: { assignedManagerId: managerId() },
      });
      expect(await world.lead(leadId)).toMatchObject({ assignedManagerId: world.admin.manager.id });
    });

    it('takes the deal off a manager', async () => {
      const deal = await world.deal('lead', [], { assignedManagerId: managerId() });
      await world.call('PATCH', `/deals/${deal.id}`, { body: { assignedManagerId: null } });
      expect(await world.row(deal.id)).toMatchObject({ assignedManagerId: null });
      expect(await world.events(deal.id)).toMatchObject([
        { kind: 'assigned', actor: 'manager', managerId: null },
      ]);
    });

    it('does not take a holder given with the stage for another', async () => {
      const deal = await world.deal('lead', ['new']);
      await world.call('PATCH', `/deals/${deal.id}`, {
        body: { stage: 'booked', assignedManagerId: world.admin.manager.id },
      });
      expect(await world.row(deal.id)).toMatchObject({ assignedManagerId: world.admin.manager.id });
      expect(await world.lead(deal.leadIds[0]!)).toMatchObject({
        assignedManagerId: world.admin.manager.id,
      });
    });

    it('refuses a manager who does not exist or is not active: 400', async () => {
      const deal = await world.deal('lead');
      const unknown = await world.call('PATCH', `/deals/${deal.id}`, {
        body: { assignedManagerId: randomUUID() },
      });
      expect(unknown.statusCode).toBe(400);
      expect(world.codeOf(unknown)).toBe(DealErrorCode.managerUnknown);

      const [gone] = await world.db
        .insert(managers)
        .values({
          email: `gone-${randomUUID()}@example.com`,
          name: 'Ушёл',
          passwordHash: 'x',
          role: 'manager',
          active: false,
        })
        .returning({ id: managers.id });
      const inactive = await world.call('PATCH', `/deals/${deal.id}`, {
        body: { assignedManagerId: gone!.id },
      });
      expect(inactive.statusCode).toBe(400);
    });
  });

  describe('a deal lost', () => {
    it('closes with the reason, cancels the living leads, keeps the paid ones out of it', async () => {
      const deal = await world.deal('lead', ['paid', 'booked', 'in_progress', 'new', 'cancelled']);

      const response = await world.call('POST', `/deals/${deal.id}/lose`, {
        body: { reason: 'other', comment: 'Передумал', confirmPaid: true },
      });

      expect(response.statusCode).toBe(200);
      expect(DealCardSchema.parse(response.json())).toMatchObject({
        stage: 'lost',
        lostReason: 'other',
        lostComment: 'Передумал',
        lostFromStage: 'lead',
      });
      const statuses = await Promise.all(
        deal.leadIds.map(async (id) => (await world.lead(id)).status),
      );
      expect(statuses).toEqual(['paid', 'cancelled', 'cancelled', 'cancelled', 'cancelled']);
      const row = await world.row(deal.id);
      expect(row).toMatchObject({
        stage: 'lost',
        stageSource: 'manager',
        assignedManagerId: managerId(),
      });
      expect(row.closedAt).not.toBeNull();
      const events = await world.events(deal.id);
      expect(events).toMatchObject([
        {
          kind: 'lost',
          actor: 'manager',
          fromStage: 'lead',
          toStage: 'lost',
          comment: 'Передумал',
        },
        { kind: 'assigned' },
      ]);
      expect(await world.leadEvents(deal.leadIds[1]!)).toMatchObject([
        { fromStatus: 'booked', toStatus: 'cancelled', managerId: managerId() },
      ]);
    });

    it('needs confirmPaid when the deal has money on it', async () => {
      for (const [stage, statuses] of [
        ['lead', ['paid']],
        ['paid', []],
        ['in_trip', []],
      ] as const) {
        const deal = await world.deal(stage, statuses);
        const refused = await world.call('POST', `/deals/${deal.id}/lose`, {
          body: { reason: 'silent' },
        });
        expect(refused.statusCode).toBe(409);
        expect(world.codeOf(refused)).toBe(DealErrorCode.paidConfirmRequired);
        expect((await world.row(deal.id)).stage).toBe(stage);

        const confirmed = await world.call('POST', `/deals/${deal.id}/lose`, {
          body: { reason: 'silent', confirmPaid: true },
        });
        expect(confirmed.statusCode).toBe(200);
      }
    });

    it('needs no confirmation when no money is on the deal', async () => {
      const deal = await world.deal('booked', ['booked']);
      expect(
        (await world.call('POST', `/deals/${deal.id}/lose`, { body: { reason: 'expensive' } }))
          .statusCode,
      ).toBe(200);
      expect((await world.lead(deal.leadIds[0]!)).status).toBe('cancelled');
    });

    it('refuses a closed deal: 409', async () => {
      const deal = await world.deal('lost');
      const response = await world.call('POST', `/deals/${deal.id}/lose`, {
        body: { reason: 'silent' },
      });
      expect(response.statusCode).toBe(409);
      expect(world.codeOf(response)).toBe(DealErrorCode.closed);
    });
  });

  describe('a closed deal back in work', () => {
    it('returns at the stage given, clean of its loss', async () => {
      const deal = await world.deal('lost', [], { lostComment: 'Передумал' });
      const response = await world.call('POST', `/deals/${deal.id}/reopen`, {
        body: { stage: 'discovery' },
      });
      expect(response.statusCode).toBe(200);
      const row = await world.row(deal.id);
      expect(row).toMatchObject({
        stage: 'discovery',
        stageSource: 'manager',
        lostReason: null,
        lostComment: null,
        lostFromStage: null,
        closedAt: null,
        assignedManagerId: managerId(),
      });
      expect(row.factsSince.getTime()).toBeGreaterThan(HOUR_AGO.getTime());
      expect(await world.events(deal.id)).toMatchObject([
        { kind: 'reopened', actor: 'manager', fromStage: 'lost', toStage: 'discovery' },
        { kind: 'assigned' },
      ]);
    });

    it('keeps a paid lead paid, and raises no cancelled one', async () => {
      const deal = await world.deal('returned', ['cancelled', 'paid']);
      const answer = await world.call('POST', `/deals/${deal.id}/reopen`, {
        body: { stage: 'lead' },
      });
      expect(answer.statusCode).toBe(200);
      expect((await world.lead(deal.leadIds[1]!)).status).toBe('paid');
      expect((await world.lead(deal.leadIds[0]!)).status).toBe('cancelled');
    });

    it('moves a main lead that is not paid', async () => {
      const deal = await world.deal('returned', ['booked']);
      await world.call('POST', `/deals/${deal.id}/reopen`, { body: { stage: 'lead' } });
      expect((await world.lead(deal.leadIds[0]!)).status).toBe('in_progress');
    });

    it('says the sum of the main lead again even when that lead does not move', async () => {
      const deal = await world.deal('lost', ['paid'], { amount: 999, currency: 'USD' });
      const answer = await world.call('POST', `/deals/${deal.id}/reopen`, {
        body: { stage: 'paid' },
      });
      expect(answer.statusCode).toBe(200);
      expect((await world.row(deal.id)).amount).toBe(1_000);
    });

    it('answers 409, not 500, when another open deal appears during the reopening', async () => {
      const deal = await world.deal('lost');
      const rival = await world.pool.connect();
      try {
        await rival.query('BEGIN');
        await rival.query(
          `INSERT INTO deals (customer_id, conversation_id, stage, facts_since)
           VALUES ($1, $2, 'new_contact', $3)`,
          [deal.customerId, deal.conversation.id, HOUR_AGO],
        );
        const reopen = world.call('POST', `/deals/${deal.id}/reopen`, { body: { stage: 'lead' } });
        await world.oneQueryWaits();
        await rival.query('COMMIT');
        const answer = await reopen;
        expect(answer.statusCode).toBe(409);
        expect(world.codeOf(answer)).toBe(DealErrorCode.openExists);
      } finally {
        rival.release();
      }
    });

    it('refuses an open deal and a second open one of the customer: 409', async () => {
      const open = await world.deal('lead');
      const notClosed = await world.call('POST', `/deals/${open.id}/reopen`, {
        body: { stage: 'lead' },
      });
      expect(notClosed.statusCode).toBe(409);
      expect(world.codeOf(notClosed)).toBe(DealErrorCode.notClosed);

      const closed = await world.deal('lost');
      await world.db.insert(deals).values({
        customerId: closed.customerId,
        conversationId: closed.conversation.id,
        stage: 'new_contact',
        factsSince: HOUR_AGO,
      });
      const second = await world.call('POST', `/deals/${closed.id}/reopen`, {
        body: { stage: 'lead' },
      });
      expect(second.statusCode).toBe(409);
      expect(world.codeOf(second)).toBe(DealErrorCode.openExists);
    });

    it('refuses a deal of an erased customer: 409', async () => {
      const deal = await world.deal('lost');
      await eraseCustomer(deal.customerId);
      const response = await world.call('POST', `/deals/${deal.id}/reopen`, {
        body: { stage: 'lead' },
      });
      expect(response.statusCode).toBe(409);
      expect(world.codeOf(response)).toBe(DealErrorCode.customerErased);
    });
  });

  describe('an erased customer', () => {
    it('takes no comment on a change or a closing, and the rest still works', async () => {
      const deal = await world.deal('lead', ['new']);
      await eraseCustomer(deal.customerId);

      const comment = await world.call('PATCH', `/deals/${deal.id}`, {
        body: { comment: 'Текст' },
      });
      expect(comment.statusCode).toBe(409);
      expect(world.codeOf(comment)).toBe(DealErrorCode.customerErased);
      const lose = await world.call('POST', `/deals/${deal.id}/lose`, {
        body: { reason: 'other', comment: 'Текст' },
      });
      expect(lose.statusCode).toBe(409);
      expect(world.codeOf(lose)).toBe(DealErrorCode.customerErased);
      expect((await world.row(deal.id)).lostComment).toBeNull();

      expect(
        (await world.call('PATCH', `/deals/${deal.id}`, { body: { stage: 'booked' } })).statusCode,
      ).toBe(200);
      expect(
        (await world.call('POST', `/deals/${deal.id}/lose`, { body: { reason: 'silent' } }))
          .statusCode,
      ).toBe(200);
      expect((await world.row(deal.id)).stage).toBe('lost');
    });
  });

  describe('the notes', () => {
    it('writes a note on the customer, remembers the deal, moves the clock of the deal', async () => {
      const deal = await world.deal('lead');
      const response = await world.call('POST', `/deals/${deal.id}/notes`, {
        body: { text: ' Перезвонить завтра ' },
      });
      expect(response.statusCode).toBe(201);
      expect(DealNoteViewSchema.parse(response.json())).toMatchObject({
        dealId: deal.id,
        text: 'Перезвонить завтра',
        manager: { id: managerId() },
      });
      const [note] = await world.db
        .select()
        .from(customerNotes)
        .where(eq(customerNotes.dealId, deal.id));
      expect(note).toMatchObject({ customerId: deal.customerId, managerId: managerId() });
      expect((await world.row(deal.id)).touchedAt.getTime()).toBeGreaterThan(HOUR_AGO.getTime());
      const card = DealCardSchema.parse((await world.call('GET', `/deals/${deal.id}`)).json());
      expect(card.notes.map((row) => row.text)).toEqual(['Перезвонить завтра']);
    });

    it('takes a note on a closed deal', async () => {
      const deal = await world.deal('lost');
      expect(
        (await world.call('POST', `/deals/${deal.id}/notes`, { body: { text: 'После' } }))
          .statusCode,
      ).toBe(201);
    });

    it('refuses a note on an erased customer: 409', async () => {
      const deal = await world.deal('lead');
      await eraseCustomer(deal.customerId);
      const response = await world.call('POST', `/deals/${deal.id}/notes`, {
        body: { text: 'Текст' },
      });
      expect(response.statusCode).toBe(409);
      expect(world.codeOf(response)).toBe(DealErrorCode.customerErased);
    });

    it('waits for an erasure under way and writes nothing after it', async () => {
      const deal = await world.deal('lead');
      const erasure = await world.pool.connect();
      try {
        await erasure.query('BEGIN');
        await erasure.query('SELECT 1 FROM customers WHERE id = $1 FOR UPDATE', [deal.customerId]);
        const note = world.call('POST', `/deals/${deal.id}/notes`, { body: { text: 'Поздно' } });
        await world.oneQueryWaits();
        await erasure.query('UPDATE customers SET erased_at = now() WHERE id = $1', [
          deal.customerId,
        ]);
        await erasure.query('COMMIT');
        const answer = await note;
        expect(answer.statusCode).toBe(409);
        expect(world.codeOf(answer)).toBe(DealErrorCode.customerErased);
      } finally {
        erasure.release();
      }
      expect(
        await world.db
          .select()
          .from(customerNotes)
          .where(eq(customerNotes.customerId, deal.customerId)),
      ).toEqual([]);
    });

    it('lets its author or an administrator delete a note, and nobody else', async () => {
      const deal = await world.deal('lead');
      const author = await world.call('POST', `/deals/${deal.id}/notes`, { body: { text: 'Моя' } });
      const byAdmin = await world.call('POST', `/deals/${deal.id}/notes`, {
        as: world.admin,
        body: { text: 'Админ' },
      });
      const adminNote = DealNoteViewSchema.parse(byAdmin.json()).id;

      const refused = await world.call('DELETE', `/notes/${adminNote}`);
      expect(refused.statusCode).toBe(403);
      expect(world.codeOf(refused)).toBe(DealErrorCode.noteForbidden);

      expect(
        (await world.call('DELETE', `/notes/${DealNoteViewSchema.parse(author.json()).id}`))
          .statusCode,
      ).toBe(204);
      expect(
        (await world.call('DELETE', `/notes/${adminNote}`, { as: world.admin })).statusCode,
      ).toBe(204);

      const gone = await world.call('DELETE', `/notes/${adminNote}`, { as: world.admin });
      expect(gone.statusCode).toBe(404);
      expect(world.codeOf(gone)).toBe(DealErrorCode.noteNotFound);
      expect((await world.call('DELETE', '/notes/not-a-uuid')).statusCode).toBe(400);
    });

    it("lets an administrator delete another manager's note", async () => {
      const deal = await world.deal('lead');
      const note = DealNoteViewSchema.parse(
        (await world.call('POST', `/deals/${deal.id}/notes`, { body: { text: 'Чужая' } })).json(),
      );
      expect(
        (await world.call('DELETE', `/notes/${note.id}`, { as: world.admin })).statusCode,
      ).toBe(204);
    });
  });
});
```

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `pnpm exec vitest run apps/api/test/deal-changes-api.int-spec.ts`

Expected: `Tests  58 failed (58)`: маршрутов нет, ответ 404 (расчёт, а не вывод: состояние без маршрутов при 58 тестах не прогонялось. Настоящий вывод при 57 тестах — `Tests  56 failed | 1 passed (57)`; единственный проходивший без маршрута тест `keeps a paid lead paid` теперь проверяет ответ 200, новый тест про сумму тоже получает 404)

- [ ] **Step 3: Запись и маршруты**

Создайте `apps/api/src/deals/deals-store.ts`:

```ts
import type { DealLose, DealNoteView, DealStage, DealUpdate } from '@amin/contracts';
import { Inject, Injectable } from '@nestjs/common';
import { and, eq, ne, sql } from 'drizzle-orm';
import type pg from 'pg';
import { ConversationsDataError, withoutCustomerData } from '../conversations/data-error.js';
import { type Db, type Tx, withTransaction } from '../db/client.js';
import { DATABASE_POOL, InjectDb } from '../db/database.module.js';
import { PgErrorCode } from '../db/errors.js';
import {
  conversations,
  customerNotes,
  DEAL_IS_OPEN,
  dealEvents,
  deals,
  leads,
  managers,
  type NewDeal,
} from '../db/schema.js';
import {
  cancelLivingLeads,
  isClosedStage,
  type LeadOfDeal,
  leadsOfDeal,
  lockCustomer,
  lockDeal,
  lostValues,
  mainOf,
  moveMainLead,
  type NewDealEvent,
  noteInstagramSource,
  recomputedDetails,
  stageValues,
} from './deal-links.js';

export type DealCreateOutcome =
  { id: string } | 'conversation_missing' | 'customer_erased' | 'open_exists';

export type DealChangeOutcome =
  | 'changed'
  | 'unchanged'
  | 'missing'
  | 'closed'
  | 'customer_erased'
  | 'manager_unknown'
  | 'dates_inverted';

export type DealLoseOutcome =
  'lost' | 'missing' | 'closed' | 'customer_erased' | 'paid_confirm_required';

export type DealReopenOutcome =
  'reopened' | 'missing' | 'not_closed' | 'customer_erased' | 'open_exists';

export type NoteRemoveOutcome = 'removed' | 'missing' | 'forbidden';

/** Who writes: the note's author is told in the answer without reading the row back. */
export interface NoteAuthor {
  id: string;
  name: string;
}

/** Who wrote the stage: a manager. */
const openedStage = 'new_contact' as const;

/**
 * What a manager changes in a deal (stage 8, part 4; the spec of the CRM, sections 5.4–5.6, 7): a
 * new deal by hand, a change, a loss with its reason, a return to work, the notes. Each is one
 * transaction with the locks in the order of `deal-links.ts`; a refusal is decided before anything
 * is written. A change leaves the job the stage only by the way of a new `facts_since` (5.4).
 */
@Injectable()
export class DealsStore {
  constructor(
    @InjectDb() private readonly db: Db,
    @Inject(DATABASE_POOL) private readonly pool: pg.Pool,
  ) {}

  /** A deal by hand (`POST /deals`): the job raises its stage from the facts after this moment. */
  async create(conversationId: string, managerId: string): Promise<DealCreateOutcome> {
    const made = await withoutCustomerData('open a deal', () =>
      withTransaction(this.pool, async (tx) => {
        const [conversation] = await tx
          .select({ customerId: conversations.customerId, channel: conversations.channel })
          .from(conversations)
          .where(eq(conversations.id, conversationId));
        if (conversation === undefined) return 'conversation_missing' as const;
        const customer = await lockCustomer(tx, conversation.customerId);
        if (customer === undefined) return 'conversation_missing' as const;
        if (customer.erasedAt !== null) return 'customer_erased' as const;
        const at = new Date();
        const [previous] = await tx
          .select({ id: deals.id })
          .from(deals)
          .where(eq(deals.customerId, conversation.customerId))
          .orderBy(sql`${deals.closedAt} desc nulls last`)
          .limit(1);
        const [created] = await tx
          .insert(deals)
          .values({
            customerId: conversation.customerId,
            conversationId,
            previousDealId: previous?.id ?? null,
            stage: openedStage,
            stageSource: 'auto',
            stageChangedAt: at,
            factsSince: at,
            assignedManagerId: managerId,
            touchedAt: at,
            createdAt: at,
          })
          .onConflictDoNothing()
          .returning({ id: deals.id });
        if (created === undefined) return 'open_exists' as const;
        await tx.insert(dealEvents).values({
          dealId: created.id,
          at,
          kind: 'created',
          actor: 'manager',
          managerId,
          toStage: openedStage,
        });
        return {
          id: created.id,
          customerId: conversation.customerId,
          channel: conversation.channel,
        };
      }),
    );
    if (typeof made === 'string') return made;
    if (made.channel === 'instagram') await noteInstagramSource(this.db, made.customerId);
    return { id: made.id };
  }

  /** A change (`PATCH /deals/:id`): what differs is written, in one row of history per kind. */
  async update(id: string, managerId: string, change: DealUpdate): Promise<DealChangeOutcome> {
    return withoutCustomerData('change a deal', () =>
      withTransaction(this.pool, async (tx) => {
        const locked = await lockDeal(tx, id);
        if (locked === undefined) return 'missing';
        const { deal, erased } = locked;
        if (change.comment !== undefined && erased) return 'customer_erased';
        const stage =
          change.stage !== undefined && change.stage !== deal.stage ? change.stage : undefined;
        if (stage !== undefined && isClosedStage(deal.stage)) return 'closed';
        const tripFrom = change.tripFrom === undefined ? deal.tripFrom : change.tripFrom;
        const tripTo = change.tripTo === undefined ? deal.tripTo : change.tripTo;
        if (tripFrom !== null && tripTo !== null && tripFrom > tripTo) return 'dates_inverted';

        const at = new Date();
        const values: Partial<NewDeal> = {};
        const events: NewDealEvent[] = [];
        const event = (
          rest: Omit<NewDealEvent, 'dealId' | 'at' | 'actor' | 'managerId'> & {
            managerId?: string | null;
          },
        ): NewDealEvent => ({
          dealId: id,
          at,
          actor: 'manager',
          managerId,
          ...rest,
        });

        if (stage !== undefined) {
          Object.assign(values, stageValues(stage, at));
          events.push(
            event({
              kind: 'stage',
              fromStage: deal.stage,
              toStage: stage,
              comment: change.comment ?? null,
            }),
          );
        } else if (change.comment !== undefined) {
          events.push(event({ kind: 'comment', comment: change.comment }));
        }

        const assignee = change.assignedManagerId;
        if (assignee !== undefined && assignee !== deal.assignedManagerId) {
          if (assignee !== null && !(await this.#isActive(tx, assignee))) return 'manager_unknown';
          values.assignedManagerId = assignee;
          // The holder, as the job names them: `actor` tells who did it.
          events.push(event({ kind: 'assigned', managerId: assignee }));
        } else if (
          assignee === undefined &&
          stage !== undefined &&
          deal.assignedManagerId === null
        ) {
          values.assignedManagerId = managerId;
          events.push(event({ kind: 'assigned' }));
        }

        const details = this.#detailsOf(deal, change);
        if (Object.keys(details).length > 0)
          Object.assign(values, details, { detailsByManager: true });
        const paymentDue =
          change.paymentDueOn !== undefined && change.paymentDueOn !== deal.paymentDueOn;
        if (change.paymentDueOn !== undefined && paymentDue)
          values.paymentDueOn = change.paymentDueOn;
        if (Object.keys(details).length > 0 || paymentDue) events.push(event({ kind: 'details' }));

        const holder = values.assignedManagerId;
        if (stage !== undefined || typeof holder === 'string') {
          const before = await leadsOfDeal(tx, id);
          const after =
            stage === undefined
              ? before
              : await moveMainLead(
                  tx,
                  before,
                  stage,
                  managerId,
                  typeof holder === 'string' ? holder : managerId,
                );
          if (typeof holder === 'string') await this.#holdMainLead(tx, after, holder);
          if (after !== before && values.detailsByManager !== true) {
            Object.assign(values, recomputedDetails(deal, after));
          }
        }

        if (Object.keys(values).length === 0 && events.length === 0) return 'unchanged';
        await tx
          .update(deals)
          .set({ ...values, touchedAt: at })
          .where(eq(deals.id, id));
        if (events.length > 0) await tx.insert(dealEvents).values(events);
        return 'changed';
      }),
    );
  }

  /** Closes the deal as lost (`POST /deals/:id/lose`): the first table of 5.6, its `lost` row. */
  async lose(id: string, managerId: string, body: DealLose): Promise<DealLoseOutcome> {
    return withoutCustomerData('lose a deal', () =>
      withTransaction(this.pool, async (tx) => {
        const locked = await lockDeal(tx, id);
        if (locked === undefined) return 'missing';
        const { deal, erased } = locked;
        if (deal.stage === 'lost' || deal.stage === 'returned') return 'closed';
        if (body.comment !== undefined && erased) return 'customer_erased';
        const rows = await leadsOfDeal(tx, id);
        const paid =
          rows.some((lead) => lead.status === 'paid') ||
          deal.stage === 'paid' ||
          deal.stage === 'in_trip';
        if (paid && body.confirmPaid !== true) return 'paid_confirm_required';

        await cancelLivingLeads(tx, rows, managerId);
        const at = new Date();
        const comment = body.comment ?? null;
        const values = lostValues(deal.stage, body.reason, comment, at);
        const events: NewDealEvent[] = [
          {
            dealId: id,
            at,
            kind: 'lost',
            actor: 'manager',
            managerId,
            fromStage: deal.stage,
            toStage: 'lost',
            comment,
          },
        ];
        if (deal.assignedManagerId === null) {
          values.assignedManagerId = managerId;
          events.push({ dealId: id, at, kind: 'assigned', actor: 'manager', managerId });
        }
        await tx
          .update(deals)
          .set({ ...values, touchedAt: at })
          .where(eq(deals.id, id));
        await tx.insert(dealEvents).values(events);
        return 'lost';
      }),
    );
  }

  /** Back to work (`POST /deals/:id/reopen`): an open stage; the main lead follows it by the first table of 5.6 unless it is paid. */
  async reopen(
    id: string,
    managerId: string,
    stage: Exclude<DealStage, 'lost' | 'returned'>,
  ): Promise<DealReopenOutcome> {
    try {
      return await withoutCustomerData('reopen a deal', () =>
        withTransaction(this.pool, async (tx) => {
          const locked = await lockDeal(tx, id);
          if (locked === undefined) return 'missing';
          const { deal, erased } = locked;
          if (!isClosedStage(deal.stage)) return 'not_closed';
          if (erased) return 'customer_erased';
          const [open] = await tx
            .select({ id: deals.id })
            .from(deals)
            .where(and(eq(deals.customerId, deal.customerId), DEAL_IS_OPEN, ne(deals.id, id)))
            .limit(1);
          if (open !== undefined) return 'open_exists';

          const at = new Date();
          const values: Partial<NewDeal> = {
            ...stageValues(stage, at),
            lostReason: null,
            lostComment: null,
            lostFromStage: null,
            touchedAt: at,
          };
          const events: NewDealEvent[] = [
            {
              dealId: id,
              at,
              kind: 'reopened',
              actor: 'manager',
              managerId,
              fromStage: deal.stage,
              toStage: stage,
            },
          ];
          if (deal.assignedManagerId === null) {
            values.assignedManagerId = managerId;
            events.push({ dealId: id, at, kind: 'assigned', actor: 'manager', managerId });
          }
          const before = await leadsOfDeal(tx, id);
          // Back in work is not a refund: a paid lead stays paid until a manager changes it.
          const after =
            mainOf(before)?.status === 'paid'
              ? before
              : await moveMainLead(tx, before, stage, managerId);
          Object.assign(values, recomputedDetails(deal, after));
          await tx.update(deals).set(values).where(eq(deals.id, id));
          await tx.insert(dealEvents).values(events);
          return 'reopened';
        }),
      );
    } catch (error) {
      if (
        error instanceof ConversationsDataError &&
        error.code === PgErrorCode.uniqueViolation &&
        error.constraint === 'deals_open_customer_key'
      ) {
        return 'open_exists';
      }
      throw error;
    }
  }

  /** A note of the customer, written on this deal. Waits for an erasure and refuses after it. */
  async addNote(
    dealId: string,
    author: NoteAuthor,
    text: string,
  ): Promise<DealNoteView | 'missing' | 'customer_erased'> {
    return withoutCustomerData('write a note', () =>
      withTransaction(this.pool, async (tx) => {
        const locked = await lockDeal(tx, dealId);
        if (locked === undefined) return 'missing';
        if (locked.erased) return 'customer_erased';
        const [note] = await tx
          .insert(customerNotes)
          .values({ customerId: locked.deal.customerId, dealId, managerId: author.id, text })
          .returning({ id: customerNotes.id, createdAt: customerNotes.createdAt });
        await tx.update(deals).set({ touchedAt: new Date() }).where(eq(deals.id, dealId));
        return {
          id: note!.id,
          dealId,
          manager: { id: author.id, name: author.name },
          text,
          createdAt: note!.createdAt.toISOString(),
        };
      }),
    );
  }

  /** Deletes a note: its author or an administrator. */
  async removeNote(
    noteId: string,
    manager: { id: string; role: string },
  ): Promise<NoteRemoveOutcome> {
    return withoutCustomerData('delete a note', async () => {
      const [note] = await this.db
        .select({ managerId: customerNotes.managerId })
        .from(customerNotes)
        .where(eq(customerNotes.id, noteId));
      if (note === undefined) return 'missing';
      if (manager.role !== 'admin' && note.managerId !== manager.id) return 'forbidden';
      await this.db.delete(customerNotes).where(eq(customerNotes.id, noteId));
      return 'removed';
    });
  }

  async #isActive(tx: Tx, managerId: string): Promise<boolean> {
    const [manager] = await tx
      .select({ id: managers.id })
      .from(managers)
      .where(and(eq(managers.id, managerId), eq(managers.active, true)))
      .for('key share');
    return manager !== undefined;
  }

  /** The place, the dates and the sum as they change; `detailsByManager` goes with any of them. */
  #detailsOf(deal: typeof deals.$inferSelect, change: DealUpdate): Partial<NewDeal> {
    const details: Partial<NewDeal> = {};
    if (change.destination !== undefined && change.destination !== deal.destination) {
      details.destination = change.destination;
    }
    if (change.tripFrom !== undefined && change.tripFrom !== deal.tripFrom)
      details.tripFrom = change.tripFrom;
    if (change.tripTo !== undefined && change.tripTo !== deal.tripTo)
      details.tripTo = change.tripTo;
    if (
      change.amount !== undefined &&
      (change.amount !== deal.amount || change.currency !== deal.currency)
    ) {
      details.amount = change.amount;
      details.currency = change.currency ?? null;
    }
    return details;
  }

  /** The holder of the card holds the main lead too, if nobody did (section 5.5). */
  async #holdMainLead(tx: Tx, rows: readonly LeadOfDeal[], holder: string): Promise<void> {
    const main = mainOf(rows);
    if (main === undefined || main.assignedManagerId !== null) return;
    await tx.update(leads).set({ assignedManagerId: holder }).where(eq(leads.id, main.id));
  }
}
```

Создайте `apps/api/src/deals/deal-refusals.ts`:

```ts
import { DealErrorCode } from '@amin/contracts';
import { HttpException, HttpStatus } from '@nestjs/common';

const REFUSALS = {
  missing: [HttpStatus.NOT_FOUND, DealErrorCode.notFound, 'No such deal'],
  conversation_missing: [
    HttpStatus.NOT_FOUND,
    DealErrorCode.conversationNotFound,
    'No such conversation',
  ],
  open_exists: [HttpStatus.CONFLICT, DealErrorCode.openExists, 'The customer has an open deal'],
  closed: [HttpStatus.CONFLICT, DealErrorCode.closed, 'The deal is closed'],
  not_closed: [HttpStatus.CONFLICT, DealErrorCode.notClosed, 'The deal is open'],
  customer_erased: [
    HttpStatus.CONFLICT,
    DealErrorCode.customerErased,
    "The customer's data were erased",
  ],
  paid_confirm_required: [
    HttpStatus.CONFLICT,
    DealErrorCode.paidConfirmRequired,
    'The deal has money on it',
  ],
  lost_reason_required: [
    HttpStatus.CONFLICT,
    DealErrorCode.lostReasonRequired,
    'The deal closes: a reason is needed',
  ],
  manager_unknown: [HttpStatus.BAD_REQUEST, DealErrorCode.managerUnknown, 'No such active manager'],
  dates_inverted: [
    HttpStatus.BAD_REQUEST,
    DealErrorCode.datesInverted,
    'The trip ends before it starts',
  ],
  note_missing: [HttpStatus.NOT_FOUND, DealErrorCode.noteNotFound, 'No such note'],
  note_forbidden: [
    HttpStatus.FORBIDDEN,
    DealErrorCode.noteForbidden,
    'Only its author or an administrator',
  ],
} as const;

export type DealRefusal = keyof typeof REFUSALS;

/** The error of a refused change of a deal or of its lead: the code tells the panel why. */
export function dealRefusal(reason: DealRefusal): HttpException {
  const [status, errorCode, message] = REFUSALS[reason];
  return new HttpException(message, status, { errorCode });
}
```

Создайте `apps/api/src/deals/deal-notes.controller.ts`:

```ts
import { Controller, Delete, HttpCode, HttpStatus, Param } from '@nestjs/common';
import * as z from 'zod';
import type { AuthContext } from '../auth/auth-context.js';
import { CurrentAuth, Roles } from '../auth/auth.decorators.js';
import { ZodValidationPipe } from '../http/zod-validation.pipe.js';
import { dealRefusal } from './deal-refusals.js';
import { DealsStore } from './deals-store.js';

/** An id that is not a UUID is a malformed request (400). Exported: see `deals.controller.ts`. */
export const noteIdPipe = new ZodValidationPipe(z.uuid().transform((id) => id.toLowerCase()));

/** `DELETE /notes/:id` (stage 8, part 4): its author or an administrator deletes a note. */
@Controller('notes')
@Roles('manager', 'admin')
export class DealNotesController {
  constructor(private readonly store: DealsStore) {}

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(
    @Param('id', noteIdPipe) id: string,
    @CurrentAuth() auth: AuthContext,
  ): Promise<void> {
    const outcome = await this.store.removeNote(id, auth.manager);
    if (outcome === 'missing') throw dealRefusal('note_missing');
    if (outcome === 'forbidden') throw dealRefusal('note_forbidden');
  }
}
```

Замените содержимое `apps/api/src/deals/deals.controller.ts`:

```ts
import {
  type DealCard,
  type DealCounts,
  type DealCountsQuery,
  DealCountsQuerySchema,
  type DealCreate,
  DealCreateSchema,
  type DealLose,
  DealLoseSchema,
  type DealNoteCreate,
  DealNoteCreateSchema,
  type DealNoteView,
  type DealReopen,
  DealReopenSchema,
  type DealsQuery,
  DealsQuerySchema,
  type DealsResponse,
  type DealUpdate,
  DealUpdateSchema,
} from '@amin/contracts';
import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import * as z from 'zod';
import type { AuthContext } from '../auth/auth-context.js';
import { CurrentAuth, Roles } from '../auth/auth.decorators.js';
import { ZodValidationPipe } from '../http/zod-validation.pipe.js';
import { DealCardReader } from './deal-card-reader.js';
import { dealRefusal } from './deal-refusals.js';
import { DealsReader } from './deals-reader.js';
import { DealsStore } from './deals-store.js';

/**
 * An id that is not a UUID is a malformed request (400). Exported: ESLint's
 * `no-useless-assignment` does not see a use in the only parameter decorator of a file.
 */
export const idPipe = new ZodValidationPipe(z.uuid().transform((id) => id.toLowerCase()));

/**
 * The «Сделки» section (stage 8, parts 3 and 4; the spec of the CRM, section 7): the list, the
 * counters, the card, and what a manager changes. Every signed-in manager of either role reads and
 * changes every deal (section 10). A change answers with the card as it is after it.
 */
@Controller('deals')
@Roles('manager', 'admin')
export class DealsController {
  constructor(
    private readonly reader: DealsReader,
    private readonly cards: DealCardReader,
    private readonly store: DealsStore,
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
  card(@Param('id', idPipe) id: string): Promise<DealCard> {
    return this.#cardOf(id);
  }

  @Post()
  async create(
    @Body(new ZodValidationPipe(DealCreateSchema)) body: DealCreate,
    @CurrentAuth() auth: AuthContext,
  ): Promise<DealCard> {
    const made = await this.store.create(body.conversationId, auth.manager.id);
    if (typeof made === 'string') throw dealRefusal(made);
    return this.#cardOf(made.id);
  }

  @Patch(':id')
  async update(
    @Param('id', idPipe) id: string,
    @Body(new ZodValidationPipe(DealUpdateSchema)) body: DealUpdate,
    @CurrentAuth() auth: AuthContext,
  ): Promise<DealCard> {
    const outcome = await this.store.update(id, auth.manager.id, body);
    if (outcome !== 'changed' && outcome !== 'unchanged') throw dealRefusal(outcome);
    return this.#cardOf(id);
  }

  @Post(':id/lose')
  @HttpCode(HttpStatus.OK)
  async lose(
    @Param('id', idPipe) id: string,
    @Body(new ZodValidationPipe(DealLoseSchema)) body: DealLose,
    @CurrentAuth() auth: AuthContext,
  ): Promise<DealCard> {
    const outcome = await this.store.lose(id, auth.manager.id, body);
    if (outcome !== 'lost') throw dealRefusal(outcome);
    return this.#cardOf(id);
  }

  @Post(':id/reopen')
  @HttpCode(HttpStatus.OK)
  async reopen(
    @Param('id', idPipe) id: string,
    @Body(new ZodValidationPipe(DealReopenSchema)) body: DealReopen,
    @CurrentAuth() auth: AuthContext,
  ): Promise<DealCard> {
    const outcome = await this.store.reopen(id, auth.manager.id, body.stage);
    if (outcome !== 'reopened') throw dealRefusal(outcome);
    return this.#cardOf(id);
  }

  @Post(':id/notes')
  async addNote(
    @Param('id', idPipe) id: string,
    @Body(new ZodValidationPipe(DealNoteCreateSchema)) body: DealNoteCreate,
    @CurrentAuth() auth: AuthContext,
  ): Promise<DealNoteView> {
    const note = await this.store.addNote(id, auth.manager, body.text);
    if (typeof note === 'string') throw dealRefusal(note);
    return note;
  }

  async #cardOf(id: string): Promise<DealCard> {
    const card = await this.cards.card(id);
    if (card === undefined) throw dealRefusal('missing');
    return card;
  }
}
```

Замените содержимое `apps/api/src/deals/deals-admin.module.ts`:

```ts
import { Module } from '@nestjs/common';
import { DealCardReader } from './deal-card-reader.js';
import { DealFiltersController } from './deal-filters.controller.js';
import { DealFiltersStore } from './deal-filters-store.js';
import { DealNotesController } from './deal-notes.controller.js';
import { DealsController } from './deals.controller.js';
import { DealsReader } from './deals-reader.js';
import { DealsStore } from './deals-store.js';

/**
 * The «Сделки» section (stage 8), in the web role only: the reading and the writing of the deals,
 * the notes and the saved filters. The job `deal.sweep` lives in the worker. The database comes
 * from its global module.
 */
@Module({
  controllers: [DealsController, DealNotesController, DealFiltersController],
  providers: [DealsReader, DealCardReader, DealsStore, DealFiltersStore],
})
export class DealsAdminModule {}
```

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `pnpm exec vitest run apps/api/test/deal-changes-api.int-spec.ts`

Expected: `Tests  58 passed (58)`

- [ ] **Step 5: Прогнать все проверки**

Run: `pnpm check` и отдельно `pnpm build`

Expected: код 0 (настоящий результат — строка 3 таблицы).

- [ ] **Step 6: Коммит**

```bash
git add apps/api/src/deals apps/api/test/support/deal-world.ts apps/api/test/deal-changes-api.int-spec.ts docs/superpowers/plans/2026-11-09-stage-8/04-deal-changes.md
git commit -m "feat(crm): a manager changes a deal: new, change, lose, reopen, notes

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---
### Task 4: Заявка двигает сделку, порядок блокировок

**Files:**
- Modify: `apps/api/src/leads/leads-store.ts`, `apps/api/src/leads/leads.controller.ts`
- Create: `apps/api/test/lead-deal-links.int-spec.ts`

- [ ] **Step 1: Написать падающие тесты**

Создайте `apps/api/test/lead-deal-links.int-spec.ts`:

```ts
import { DealErrorCode, LeadDetailsSchema } from '@amin/contracts';
import { eq } from 'drizzle-orm';
import type { PinoLogger } from 'nestjs-pino';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { conversations, leads } from '../src/db/schema.js';
import { DealSweep } from '../src/deals/deal-sweep.service.js';
import { DealWorld, HOUR_AGO } from './support/deal-world.js';
import { settingsStub } from './support/worker-test-module.js';

/** The second table of 5.6: a lead changed in its own card, and the order of the locks. */
describe('a lead moves its deal', () => {
  let world: DealWorld;
  let sweep: DealSweep;

  beforeAll(async () => {
    world = await DealWorld.create(inject('adminUrl'));
    const logger = { warn: () => undefined, info: () => undefined } as unknown as PinoLogger;
    sweep = new DealSweep(world.db, world.pool, settingsStub({}), logger);
  }, 60_000);

  afterAll(async () => {
    await world.close();
  });

  const managerId = () => world.manager.manager.id;
  const patchLead = (id: string, body: object) => world.call('PATCH', `/leads/${id}`, { body });

  it('changes a lead with no deal as before', async () => {
    const deal = await world.deal('lead', ['new']);
    await world.db.update(leads).set({ dealId: null }).where(eq(leads.id, deal.leadIds[0]!));
    const response = await patchLead(deal.leadIds[0]!, { status: 'booked' });
    expect(response.statusCode).toBe(200);
    expect(LeadDetailsSchema.parse(response.json()).status).toBe('booked');
    expect((await world.row(deal.id)).stage).toBe('lead');
  });

  describe('a status set on the main lead', () => {
    it.each([
      ['booked', 'lead', 'booked'],
      ['booked', 'paid', 'booked'],
      ['paid', 'lead', 'paid'],
      ['paid', 'booked', 'paid'],
      ['paid', 'in_trip', 'in_trip'],
      ['in_progress', 'booked', 'lead'],
      ['new', 'paid', 'lead'],
      ['in_progress', 'lead', 'lead'],
      ['new', 'in_trip', 'in_trip'],
    ] as const)('%s on a deal at %s leaves it at %s', async (status, stage, expected) => {
      const leadStatus = status === 'booked' ? 'new' : status === 'paid' ? 'booked' : 'booked';
      const deal = await world.deal(stage, [leadStatus]);
      const response = await patchLead(deal.leadIds[0]!, { status });
      expect(response.statusCode).toBe(200);
      expect(await world.row(deal.id)).toMatchObject({ stage: expected });
    });

    it('moves the deal as a manager: the source, the clock, the holder, the history', async () => {
      const deal = await world.deal('lead', ['new']);
      await patchLead(deal.leadIds[0]!, { status: 'booked' });
      const row = await world.row(deal.id);
      expect(row).toMatchObject({
        stage: 'booked',
        stageSource: 'manager',
        assignedManagerId: managerId(),
      });
      expect(row.factsSince.getTime()).toBeGreaterThan(HOUR_AGO.getTime());
      expect(row.touchedAt.getTime()).toBeGreaterThan(HOUR_AGO.getTime());
      expect(await world.events(deal.id)).toMatchObject([
        {
          kind: 'stage',
          actor: 'manager',
          managerId: managerId(),
          fromStage: 'lead',
          toStage: 'booked',
          fact: 'lead_status',
        },
        { kind: 'assigned', actor: 'manager', managerId: managerId() },
      ]);
      expect(await world.leadEvents(deal.leadIds[0]!)).toMatchObject([
        { fromStatus: 'new', toStatus: 'booked', managerId: managerId() },
      ]);
    });

    it('leaves a closed deal alone', async () => {
      const deal = await world.deal('returned', ['paid']);
      await patchLead(deal.leadIds[0]!, { status: 'booked' });
      expect(await world.row(deal.id)).toMatchObject({ stage: 'returned', stageSource: 'auto' });
    });

    it('ignores a change without a new status', async () => {
      const deal = await world.deal('lead', ['new']);
      await patchLead(deal.leadIds[0]!, { note: 'Заметка' });
      expect(await world.row(deal.id)).toMatchObject({ stage: 'lead', stageSource: 'auto' });
      expect(await world.events(deal.id)).toEqual([]);
    });

    it('recounts the sum and the dates when the main lead changes', async () => {
      const deal = await world.deal('lead', ['new', 'in_progress'], {
        amount: 1_100,
        currency: 'USD',
      });
      await patchLead(deal.leadIds[0]!, { status: 'paid' });
      expect(await world.row(deal.id)).toMatchObject({
        stage: 'paid',
        amount: 1_000,
        tripFrom: '2026-11-03',
        tripTo: '2026-11-10',
      });
    });

    it('moves nothing for a lead that is not the main one', async () => {
      const deal = await world.deal('lead', ['new', 'new']);
      await patchLead(deal.leadIds[0]!, { status: 'booked' });
      expect((await world.row(deal.id)).stage).toBe('lead');
    });
  });

  describe('the main lead cancelled', () => {
    it('needs a reason when it was the last: 409, and changes nothing', async () => {
      const deal = await world.deal('lead', ['new']);
      const response = await patchLead(deal.leadIds[0]!, { status: 'cancelled' });
      expect(response.statusCode).toBe(409);
      expect(world.codeOf(response)).toBe(DealErrorCode.lostReasonRequired);
      expect((await world.lead(deal.leadIds[0]!)).status).toBe('new');
      expect((await world.row(deal.id)).stage).toBe('lead');
    });

    it('closes the deal with the reason and a comment', async () => {
      const deal = await world.deal(
        'lead',
        ['booked', 'cancelled'].reverse() as ['cancelled', 'booked'],
      );
      const response = await patchLead(deal.leadIds[1]!, {
        status: 'cancelled',
        lostReason: 'other',
        lostComment: 'Передумал',
      });
      expect(response.statusCode).toBe(200);
      expect(await world.row(deal.id)).toMatchObject({
        stage: 'lost',
        stageSource: 'manager',
        lostReason: 'other',
        lostComment: 'Передумал',
        lostFromStage: 'lead',
        assignedManagerId: managerId(),
      });
      expect(await world.events(deal.id)).toMatchObject([
        {
          kind: 'lost',
          actor: 'manager',
          fromStage: 'lead',
          toStage: 'lost',
          fact: 'lead_status',
          comment: 'Передумал',
        },
        { kind: 'assigned' },
      ]);
    });

    it('refuses `other` without a comment before anything: 400', async () => {
      const deal = await world.deal('lead', ['new']);
      const response = await patchLead(deal.leadIds[0]!, {
        status: 'cancelled',
        lostReason: 'other',
      });
      expect(response.statusCode).toBe(400);
      expect((await world.lead(deal.leadIds[0]!)).status).toBe('new');
    });

    it('has no confirmPaid: a field too many is 400', async () => {
      const deal = await world.deal('lead', ['paid']);
      expect(
        (await patchLead(deal.leadIds[0]!, { status: 'cancelled', confirmPaid: true })).statusCode,
      ).toBe(400);
    });

    it('keeps the deal when another lead is alive, no reason needed, and recounts', async () => {
      const deal = await world.deal('booked', ['in_progress', 'booked'], {
        amount: 1_100,
        currency: 'USD',
      });
      const response = await patchLead(deal.leadIds[1]!, { status: 'cancelled' });
      expect(response.statusCode).toBe(200);
      expect(await world.row(deal.id)).toMatchObject({
        stage: 'booked',
        amount: 1_000,
        stageSource: 'auto',
      });
      expect(await world.events(deal.id)).toEqual([]);
    });

    it('keeps the deal when another lead is paid: the paid one is main, the sum follows, the reason is not used', async () => {
      const deal = await world.deal('paid', ['paid', 'paid'], { amount: 1_100, currency: 'USD' });
      const response = await patchLead(deal.leadIds[1]!, {
        status: 'cancelled',
        lostReason: 'silent',
      });
      expect(response.statusCode).toBe(200);
      const row = await world.row(deal.id);
      expect(row).toMatchObject({ stage: 'paid', lostReason: null, closedAt: null, amount: 1_000 });
      const card = (await world.call('GET', `/deals/${deal.id}`)).json<{ mainLeadId: string }>();
      expect(card.mainLeadId).toBe(deal.leadIds[0]);
    });

    it('does nothing when a lead that is not the main one is cancelled', async () => {
      const deal = await world.deal('lead', ['new', 'new']);
      expect((await patchLead(deal.leadIds[0]!, { status: 'cancelled' })).statusCode).toBe(200);
      expect((await world.row(deal.id)).stage).toBe('lead');
    });

    it('takes no comment of an erased customer when the deal closes', async () => {
      const deal = await world.deal('lead', ['new']);
      await world.pool.query('UPDATE customers SET erased_at = now() WHERE id = $1', [
        deal.customerId,
      ]);
      const refused = await patchLead(deal.leadIds[0]!, {
        status: 'cancelled',
        lostReason: 'other',
        lostComment: 'Текст',
      });
      expect(refused.statusCode).toBe(409);
      expect(world.codeOf(refused)).toBe(DealErrorCode.customerErased);
      expect(
        (await patchLead(deal.leadIds[0]!, { status: 'cancelled', lostReason: 'silent' }))
          .statusCode,
      ).toBe(200);
      expect((await world.row(deal.id)).stage).toBe('lost');
    });
  });

  describe('the order of the locks', () => {
    it('makes a change of a lead wait for its deal without holding the lead', async () => {
      const deal = await world.deal('lead', ['new']);
      const holder = await world.pool.connect();
      try {
        await holder.query('BEGIN');
        await holder.query('SELECT 1 FROM deals WHERE id = $1 FOR UPDATE', [deal.id]);
        const change = patchLead(deal.leadIds[0]!, { status: 'booked' });
        await world.oneQueryWaits();
        // The request waits on the deal, so the lead is free: NOWAIT does not fail.
        await world.pool.query('SELECT 1 FROM leads WHERE id = $1 FOR UPDATE NOWAIT', [
          deal.leadIds[0],
        ]);
        await holder.query('COMMIT');
        expect((await change).statusCode).toBe(200);
      } finally {
        holder.release();
      }
      expect((await world.row(deal.id)).stage).toBe('booked');
    });

    it('makes a change of a deal wait for the deal, then take its leads', async () => {
      const deal = await world.deal('lead', ['new']);
      const holder = await world.pool.connect();
      try {
        await holder.query('BEGIN');
        await holder.query('SELECT 1 FROM deals WHERE id = $1 FOR UPDATE', [deal.id]);
        const change = world.call('PATCH', `/deals/${deal.id}`, { body: { stage: 'booked' } });
        await world.oneQueryWaits();
        await world.pool.query('SELECT 1 FROM leads WHERE id = $1 FOR UPDATE NOWAIT', [
          deal.leadIds[0],
        ]);
        await holder.query('COMMIT');
        expect((await change).statusCode).toBe(200);
      } finally {
        holder.release();
      }
      expect((await world.lead(deal.leadIds[0]!)).status).toBe('booked');
    });

    it('starts again with the deal when the job linked the lead meanwhile', async () => {
      const deal = await world.deal('lead', ['new']);
      const leadId = deal.leadIds[0]!;
      await world.db.update(leads).set({ dealId: null }).where(eq(leads.id, leadId));
      const job = await world.pool.connect();
      try {
        await job.query('BEGIN');
        await job.query('SELECT 1 FROM leads WHERE id = $1 FOR UPDATE', [leadId]);
        const change = patchLead(leadId, { status: 'booked' });
        await world.oneQueryWaits();
        await job.query('UPDATE leads SET deal_id = $1 WHERE id = $2', [deal.id, leadId]);
        await job.query('COMMIT');
        expect((await change).statusCode).toBe(200);
      } finally {
        job.release();
      }
      expect((await world.row(deal.id)).stage).toBe('booked');
      expect(await world.lead(leadId)).toMatchObject({ status: 'booked', dealId: deal.id });
    });

    it('does not deadlock with a reply of the AI: `POST /deals` under its conversation lock', async () => {
      const conversation = await world.fixtures.conversation({});
      const turn = await world.pool.connect();
      try {
        await turn.query('BEGIN');
        await turn.query('SELECT 1 FROM conversations WHERE id = $1 FOR UPDATE', [conversation.id]);
        const open = world.call('POST', '/deals', { body: { conversationId: conversation.id } });
        await world.oneQueryWaits();
        await turn.query('UPDATE customers SET language = $1 WHERE id = $2', [
          'ru',
          conversation.customerId,
        ]);
        await turn.query('COMMIT');
        expect((await open).statusCode).toBe(201);
      } finally {
        turn.release();
      }
    });

    it('does not deadlock: changes of a deal and of its leads at once, with the job', async () => {
      const deal = await world.deal('lead', ['new', 'in_progress']);
      const [older, newer] = deal.leadIds as [string, string];
      const stages = ['booked', 'paid', 'lead'] as const;
      const statuses = ['booked', 'paid', 'in_progress'] as const;
      const requests = [];
      for (let round = 0; round < 12; round += 1) {
        requests.push(
          world.call('PATCH', `/deals/${deal.id}`, { body: { stage: stages[round % 3] } }),
        );
        requests.push(patchLead(newer, { status: statuses[round % 3] }));
        requests.push(patchLead(older, { comment: `Запись ${round}` }));
      }
      const runs = [sweep.run(), sweep.run(), sweep.run()];

      const answers = await Promise.all(requests);
      const outcomes = await Promise.all(runs);

      expect(
        answers.filter((answer) => answer.statusCode !== 200).map((answer) => answer.statusCode),
      ).toEqual([]);
      expect(outcomes.map((outcome) => outcome.failed)).toEqual([0, 0, 0]);
      expect(await world.row(deal.id)).toMatchObject({ stageSource: 'manager' });
    }, 60_000);

    it('gives the holder back from the conversation: taking a deal off a manager who holds its conversation lasts until the next run', async () => {
      const deal = await world.deal('lead');
      await world.db
        .update(conversations)
        .set({ assignedManagerId: managerId() })
        .where(eq(conversations.id, deal.conversation.id));
      await world.call('PATCH', `/deals/${deal.id}`, { body: { assignedManagerId: managerId() } });
      await world.call('PATCH', `/deals/${deal.id}`, { body: { assignedManagerId: null } });
      expect(await world.row(deal.id)).toMatchObject({ assignedManagerId: null });
      await sweep.run();
      expect(await world.row(deal.id)).toMatchObject({ assignedManagerId: managerId() });
    });
  });
});
```

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `pnpm exec vitest run apps/api/test/lead-deal-links.int-spec.ts`

Expected: `Tests  15 failed | 14 passed (29)`

- [ ] **Step 3: Заявка и её сделка**

Замените содержимое `apps/api/src/leads/leads-store.ts`:

```ts
import {
  LEAD_EVENTS_MAX,
  LEADS_PAGE_SIZE,
  type LeadDetails,
  type LeadEventView,
  type LeadStatus,
  type LeadSummary,
  type LeadsResponse,
  type LeadUpdate,
} from '@amin/contracts';
import { Inject, Injectable } from '@nestjs/common';
import { and, desc, eq, getTableColumns, type SQL } from 'drizzle-orm';
import type pg from 'pg';
import { withoutCustomerData } from '../conversations/data-error.js';
import { type Db, type Tx, withTransaction } from '../db/client.js';
import { DATABASE_POOL, InjectDb } from '../db/database.module.js';
import { leadEvents, leads, managers, offers, suppliers } from '../db/schema.js';
import { microsOf, olderThan, readTimeCursor, writeTimeCursor } from '../db/time-cursor.js';
import {
  followLeadStatus,
  isClosedStage,
  type LeadStatusPlan,
  leadsOfDeal,
  lockDeal,
  planOfLeadStatus,
} from '../deals/deal-links.js';
import { toOfferSummary } from '../search/search-store.js';
import { fieldChangesText } from './lead-changes.js';

/**
 * What a change did: `missing` — no such lead; `lost_reason_required` — it was the last lead of an
 * open deal and no reason was given (the deal would close); `customer_erased` — a text was given
 * for a deal of an erased customer. Nothing is written in the last two.
 */
export type LeadUpdateOutcome =
  'changed' | 'unchanged' | 'missing' | 'lost_reason_required' | 'customer_erased';

/** How many times a change starts over when the job linked the lead to a deal meanwhile. */
const LEAD_UPDATE_TRIES = 3;

/** The columns of a lead the queue shows, with its offer's hotel and the manager who holds it. */
const SUMMARY = {
  id: leads.id,
  conversationId: leads.conversationId,
  customerId: leads.customerId,
  source: leads.source,
  status: leads.status,
  customerName: leads.customerName,
  phone: leads.phone,
  hotel: offers.hotelName,
  resort: offers.resortName,
  checkIn: offers.checkIn,
  nights: offers.nights,
  priceAtSearch: leads.priceAtSearch,
  priceAtRecheck: leads.priceAtRecheck,
  recheckStatus: leads.recheckStatus,
  currency: leads.currency,
  assignedId: managers.id,
  assignedName: managers.name,
  createdAt: leads.createdAt,
  updatedAt: leads.updatedAt,
  cursorMicros: microsOf(leads.createdAt),
};

/** Leads with their offer and the manager who holds them, newest first. */
function summariesOf(db: Db, where: SQL | undefined, limit: number) {
  return db
    .select(SUMMARY)
    .from(leads)
    .innerJoin(offers, eq(offers.id, leads.offerId))
    .leftJoin(managers, eq(managers.id, leads.assignedManagerId))
    .where(where)
    .orderBy(desc(leads.createdAt), desc(leads.id))
    .limit(limit);
}
type SummaryRow = Awaited<ReturnType<typeof summariesOf>>[number];

function summaryOf(row: SummaryRow): LeadSummary {
  return {
    id: row.id,
    conversationId: row.conversationId,
    customerId: row.customerId,
    source: row.source,
    status: row.status,
    customerName: row.customerName,
    phone: row.phone,
    hotel: row.hotel,
    resort: row.resort,
    checkIn: row.checkIn,
    nights: row.nights,
    priceAtSearch: row.priceAtSearch,
    priceAtRecheck: row.priceAtRecheck,
    recheckStatus: row.recheckStatus,
    currency: row.currency,
    assignedManager:
      row.assignedId === null || row.assignedName === null
        ? null
        : { id: row.assignedId, name: row.assignedName },
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

/**
 * The «Заявки» section (spec, section 9: `GET /leads`, `GET /leads/:id`, `PATCH /leads/:id`; stage
 * 4, part 3): the queue of leads newest first, page by page by a cursor of the time and the id
 * (`leads_created_at_idx`, `leads_status_created_at_idx`: no OFFSET), the card of one with its offer
 * and history, and a manager's change of one. A change is one short transaction that locks the
 * lead's row: its status and its comment go into the history (`lead_events`) with the manager, so
 * does what it did to the commission, the booking number and the note (stage 4, part 5: money
 * leaves a trace), and the lead becomes theirs if nobody held it. The open panels learn of it from the database
 * (`lead.updated`, migration 0024). Errors carry no customer's data (withoutCustomerData).
 * A lead of a deal also moves the deal (stage 8, part 4; the spec of the CRM, section 5.6): the
 * customer and the deal are locked first, as everywhere (`deals/deal-links.ts`), the lead after.
 */
@Injectable()
export class LeadsStore {
  constructor(
    @InjectDb() private readonly db: Db,
    @Inject(DATABASE_POOL) private readonly pool: pg.Pool,
  ) {}

  /** A page of the queue: all leads, or those of one status. */
  async list(status?: LeadStatus, before?: string): Promise<LeadsResponse> {
    const rows = await withoutCustomerData('read the leads', () =>
      summariesOf(
        this.db,
        and(
          status === undefined ? undefined : eq(leads.status, status),
          before === undefined
            ? undefined
            : olderThan(leads.createdAt, leads.id, readTimeCursor(before)),
        ),
        // One more than a page: whether an older page exists, without counting.
        LEADS_PAGE_SIZE + 1,
      ),
    );
    const page = rows.slice(0, LEADS_PAGE_SIZE);
    const last = page.at(-1);
    return {
      leads: page.map(summaryOf),
      nextBefore:
        rows.length > LEADS_PAGE_SIZE && last !== undefined
          ? writeTimeCursor({ micros: last.cursorMicros, id: last.id })
          : null,
    };
  }

  /** The card of a lead; undefined when there is none. Three queries at once, by primary keys. */
  async get(id: string): Promise<LeadDetails | undefined> {
    return withoutCustomerData('read a lead', async () => {
      const [[row], [card], events] = await Promise.all([
        summariesOf(this.db, eq(leads.id, id), 1),
        this.db
          .select({
            offer: { ...getTableColumns(offers), supplierCode: suppliers.code },
            supplierBookingRef: leads.supplierBookingRef,
            commissionAmount: leads.commissionAmount,
            note: leads.note,
          })
          .from(leads)
          .innerJoin(offers, eq(offers.id, leads.offerId))
          .innerJoin(suppliers, eq(suppliers.id, offers.supplierId))
          .where(eq(leads.id, id)),
        this.db
          .select({
            id: leadEvents.id,
            managerId: managers.id,
            managerName: managers.name,
            fromStatus: leadEvents.fromStatus,
            toStatus: leadEvents.toStatus,
            comment: leadEvents.comment,
            createdAt: leadEvents.createdAt,
          })
          .from(leadEvents)
          .leftJoin(managers, eq(managers.id, leadEvents.managerId))
          .where(eq(leadEvents.leadId, id))
          .orderBy(desc(leadEvents.createdAt), desc(leadEvents.id))
          .limit(LEAD_EVENTS_MAX),
      ]);
      if (row === undefined || card === undefined) return undefined;
      return {
        ...summaryOf(row),
        offer: toOfferSummary(card.offer),
        supplierBookingRef: card.supplierBookingRef,
        commissionAmount: card.commissionAmount,
        note: card.note,
        events: events.reverse().map((event): LeadEventView => ({
          id: event.id,
          manager:
            event.managerId === null || event.managerName === null
              ? null
              : { id: event.managerId, name: event.managerName },
          fromStatus: event.fromStatus,
          toStatus: event.toStatus,
          comment: event.comment,
          createdAt: event.createdAt.toISOString(),
        })),
      };
    });
  }

  /**
   * A manager's change of the lead: what differs is written, a new status and a comment go into
   * its history, a changed commission, booking number or note as one more entry after them (the
   * status as it is then on both sides), and the lead is the manager's if nobody held it.
   * `unchanged` — everything was as given and there is no comment. The lead's `deal_id` is read
   * without a lock so the deal can be locked first; if it changed by the time the lead is locked
   * (the job linked it), nothing was written and the change starts over with the new deal.
   */
  async update(id: string, managerId: string, change: LeadUpdate): Promise<LeadUpdateOutcome> {
    return withoutCustomerData('change a lead', async () => {
      for (let attempt = 0; attempt < LEAD_UPDATE_TRIES; attempt += 1) {
        const outcome = await withTransaction(this.pool, (tx) =>
          this.#change(tx, id, managerId, change),
        );
        if (outcome !== 'retry') return outcome;
      }
      throw new Error('the deal of a lead kept changing');
    });
  }

  async #change(
    tx: Tx,
    id: string,
    managerId: string,
    change: LeadUpdate,
  ): Promise<LeadUpdateOutcome | 'retry'> {
    const [seen] = await tx.select({ dealId: leads.dealId }).from(leads).where(eq(leads.id, id));
    if (seen === undefined) return 'missing';
    const locked = seen.dealId === null ? undefined : await lockDeal(tx, seen.dealId);
    const [lead] = await tx
      .select({
        status: leads.status,
        supplierBookingRef: leads.supplierBookingRef,
        commissionAmount: leads.commissionAmount,
        note: leads.note,
        assignedManagerId: leads.assignedManagerId,
        dealId: leads.dealId,
      })
      .from(leads)
      .where(eq(leads.id, id))
      .for('update');
    if (lead === undefined) return 'missing';
    if (lead.dealId !== seen.dealId) return 'retry';

    const values: Partial<typeof leads.$inferInsert> = {};
    if (change.status !== undefined && change.status !== lead.status) {
      values.status = change.status;
    }
    if (
      change.supplierBookingRef !== undefined &&
      change.supplierBookingRef !== lead.supplierBookingRef
    ) {
      values.supplierBookingRef = change.supplierBookingRef;
    }
    if (
      change.commissionAmount !== undefined &&
      change.commissionAmount !== lead.commissionAmount
    ) {
      values.commissionAmount = change.commissionAmount;
    }
    if (change.note !== undefined && change.note !== lead.note) values.note = change.note;
    if (Object.keys(values).length === 0 && change.comment === undefined) return 'unchanged';

    // The deal's side is decided before anything is written: a refusal leaves no trace.
    let effect: { plan: LeadStatusPlan; rows: Awaited<ReturnType<typeof leadsOfDeal>> } | undefined;
    if (values.status !== undefined && locked !== undefined && !isClosedStage(locked.deal.stage)) {
      const rows = await leadsOfDeal(tx, locked.deal.id);
      const plan = planOfLeadStatus(rows, id, values.status, locked.deal.stage);
      if (plan.kind === 'lost') {
        if (change.lostReason === undefined) return 'lost_reason_required';
        if (change.lostComment !== undefined && locked.erased) return 'customer_erased';
      }
      effect = { plan, rows };
    }

    if (lead.assignedManagerId === null) values.assignedManagerId = managerId;
    // A comment alone on a lead somebody holds changes no column: only its history.
    if (Object.keys(values).length > 0) {
      await tx.update(leads).set(values).where(eq(leads.id, id));
    }
    const status = values.status ?? lead.status;
    if (values.status !== undefined || change.comment !== undefined) {
      await tx.insert(leadEvents).values({
        leadId: id,
        managerId,
        fromStatus: lead.status,
        toStatus: status,
        comment: change.comment ?? null,
      });
    }
    const fields = fieldChangesText(lead, values);
    if (fields !== null) {
      await tx.insert(leadEvents).values({
        leadId: id,
        managerId,
        fromStatus: status,
        toStatus: status,
        comment: fields,
      });
    }
    if (effect !== undefined && locked !== undefined) {
      await followLeadStatus(
        tx,
        locked.deal,
        effect.plan,
        effect.rows.map((row) => (row.id === id ? { ...row, status } : row)),
        managerId,
        change.lostReason === undefined
          ? undefined
          : { reason: change.lostReason, comment: change.lostComment ?? null },
      );
    }
    return 'changed';
  }
}
```

Замените содержимое `apps/api/src/leads/leads.controller.ts`:

```ts
import {
  type LeadDetails,
  type LeadsQuery,
  LeadsQuerySchema,
  type LeadsResponse,
  type LeadUpdate,
  LeadUpdateSchema,
} from '@amin/contracts';
import { Body, Controller, Get, NotFoundException, Param, Patch, Query } from '@nestjs/common';
import * as z from 'zod';
import type { AuthContext } from '../auth/auth-context.js';
import { CurrentAuth, Roles } from '../auth/auth.decorators.js';
import { dealRefusal } from '../deals/deal-refusals.js';
import { ZodValidationPipe } from '../http/zod-validation.pipe.js';
import { LeadsStore } from './leads-store.js';

/** An id that is not a UUID is a malformed request (400), not a missing lead. */
const idPipe = new ZodValidationPipe(z.uuid().transform((id) => id.toLowerCase()));

const missing = () => new NotFoundException('No such lead');

/**
 * The «Заявки» section (spec, section 9: `GET /leads`, `GET /leads/:id`, `PATCH /leads/:id`; stage
 * 4, part 3): every signed-in manager, of either role, sees and changes every lead (the owner's
 * answer 4). The section's page and the manual lead (`POST /leads`) come in part 5 and later.
 */
@Controller('leads')
@Roles('manager', 'admin')
export class LeadsController {
  constructor(private readonly store: LeadsStore) {}

  @Get()
  list(@Query(new ZodValidationPipe(LeadsQuerySchema)) query: LeadsQuery): Promise<LeadsResponse> {
    return this.store.list(query.status, query.before);
  }

  @Get(':id')
  async get(@Param('id', idPipe) id: string): Promise<LeadDetails> {
    const lead = await this.store.get(id);
    if (lead === undefined) throw missing();
    return lead;
  }

  /** A manager's change: answers with the card as it is after it. */
  @Patch(':id')
  async update(
    @Param('id', idPipe) id: string,
    @Body(new ZodValidationPipe(LeadUpdateSchema)) body: LeadUpdate,
    @CurrentAuth() auth: AuthContext,
  ): Promise<LeadDetails> {
    const outcome = await this.store.update(id, auth.manager.id, body);
    if (outcome === 'missing') throw missing();
    if (outcome === 'lost_reason_required' || outcome === 'customer_erased') {
      throw dealRefusal(outcome);
    }
    const lead = await this.store.get(id);
    if (lead === undefined) throw missing();
    return lead;
  }
}
```

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `pnpm exec vitest run apps/api/test/lead-deal-links.int-spec.ts apps/api/test/leads-api.int-spec.ts`

Expected: `Tests  36 passed (36)`

- [ ] **Step 5: Прогнать все проверки**

Run: `pnpm check` и отдельно `pnpm build`

Expected: код 0 (настоящий результат — строка 4 таблицы).

- [ ] **Step 6: Коммит**

```bash
git add apps/api/src/leads apps/api/test/lead-deal-links.int-spec.ts docs/superpowers/plans/2026-11-09-stage-8/04-deal-changes.md
git commit -m "feat(crm): a lead moves its deal: the second table of 5.6, the order of the locks

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---
### Task 5: Документация, итоговая сверка

**Files:**
- Modify: `docs/superpowers/specs/2026-10-05-travel-platform-design.md`, `docs/superpowers/specs/2026-11-09-crm-funnel-design.md`, `docs/superpowers/plans/2026-11-09-stage-8/README.md`

- [ ] **Step 1: Правки документов**

Run:

```bash
python3 - <<'PY'
from pathlib import Path

def edit(path, pairs):
    file = Path(path)
    text = file.read_text()
    for old, new in pairs:
        assert text.count(old) == 1, (path, old[:60])
        text = text.replace(old, new)
    file.write_text(text)

edit('docs/superpowers/specs/2026-10-05-travel-platform-design.md', [
    (
        "| `GET /deals`, `GET /deals/counts`, `GET /deals/:id` | Сделки (этап 8): список с фильтрами, сортировкой и курсором, счётчики по стадиям при тех же фильтрах, карточка |\n",
        """| `GET /deals`, `GET /deals/counts`, `GET /deals/:id` | Сделки (этап 8): список с фильтрами, сортировкой и курсором, счётчики по стадиям при тех же фильтрах, карточка |
| `POST /deals`, `PATCH /deals/:id`, `POST /deals/:id/lose`, `POST /deals/:id/reopen` | Сделки (этап 8): новая вручную, стадия кроме проигрыша, ответственный, куда, даты, сумма, срок оплаты, комментарий; закрытие как проигранная с причиной; возврат закрытой в работу |
| `POST /deals/:id/notes`, `DELETE /notes/:id` | Заметки менеджера о клиенте (этап 8): удаляет автор или `admin` |
""",
    ),
    (
        "| `GET /leads`, `GET /leads/:id`, `POST /leads`, `PATCH /leads/:id` | Заявки: список, создание менеджером вручную, смена статуса |\n",
        "| `GET /leads`, `GET /leads/:id`, `POST /leads`, `PATCH /leads/:id` | Заявки: список, создание менеджером вручную, смена статуса; с этапа 8 `PATCH` принимает `lostReason` и `lostComment` при отмене последней заявки сделки (ошибка `DEAL_LOST_REASON_REQUIRED`) |\n",
    ),
    (
        "6. Повторный вызов с тем же диалогом и предложением возвращает существующую заявку.\n",
        """6. Повторный вызов с тем же диалогом и предложением возвращает существующую заявку.
7. Заявку привязывает к сделке задача `deal.sweep` (этап 8). Смена статуса менеджером и смена стадии сделки держатся вместе: одна транзакция менеджера, правила — спецификация CRM, раздел 5.6.
""",
    ),
])

edit('docs/superpowers/specs/2026-11-09-crm-funnel-design.md', [
    (
        "Причина `merged` не отменяет ни одной заявки (раздел 11.3).\n",
        """Причина `merged` не отменяет ни одной заявки (раздел 11.3).

### 5.7. Уточнения части 4

- Новая сделка вручную: `new_contact`, `stage_source = 'auto'`, ответственный — создавший **[решение автора]**.
- `PATCH /deals/:id` со стадией у закрытой сделки — 409 `DEAL_CLOSED`, остальные поля можно **[решение автора]**.
- В таблице 5.6 основная заявка определяется при отмене — по состоянию до изменения, при остальных статусах — после него; заявка, которая перестала быть основной, передаёт стадию новой основной, если та не оплачена; стадия не падает с «Бронь» на «Лид», пока другая заявка сделки в статусе `booked`; со стадии «Оплата» в этом случае — на «Бронь» **[решение автора]**.
- Подтверждение `confirmPaid` нужно, если у сделки есть заявка `paid` или она на `paid`/`in_trip` **[решение автора]**.
- `POST /deals/:id/reopen` двигает основную заявку по первой таблице 5.6, кроме оплаченной: `paid` не меняется, деньги решает менеджер. Отменённые заявки не воскрешает; у стёртого клиента — 409 **[решение автора]**.
- Даты `tripFrom`, `tripTo`, `paymentDueOn` — годы 2000–2100, `tripFrom ≤ tripTo` **[решение автора]**.
- Комментарий к сделке стёртого клиента — 409 `DEAL_CUSTOMER_ERASED`; без комментария закрывать и двигать можно **[решение автора]**.
- Запись истории `assigned`: в `manager_id` — новый ответственный (пусто при снятии), кто сделал — `actor` **[решение автора]**.
- Ответственный, снятый со сделки при диалоге у менеджера, вернётся при следующем чтении сделки задачей (когда изменится её диалог), если диалог всё ещё у менеджера (раздел 5.5) **[решение автора]**.
- Сумма и валюта меняются только вместе, валюта — три заглавные буквы **[решение автора]**.
""",
    ),
    (
        "| 22 | Цель 50 мс — только у вида «Открытые» (с поиском `q` — 100 мс); у «Закрытых» и «Всех» цели нет, замер 57–65 мс записан в плане части 3 | 12 |\n",
        """| 22 | Цель 50 мс — только у вида «Открытые» (с поиском `q` — 100 мс); у «Закрытых» и «Всех» цели нет, замер 57–65 мс записан в плане части 3 | 12 |
| 23 | Сделка вручную — `new_contact`, стадия остаётся за фактами, ответственный — создавший | 5.7 |
| 24 | Стадию закрытой сделки меняет только `reopen`; остальные поля можно | 5.7 |
| 25 | Основная заявка в таблице 5.6: при отмене — до изменения, иначе — после; перестала быть основной — стадия по новой основной, кроме оплаченной; живая бронь другой заявки не даёт стадии упасть на «Лид», а с «Оплаты» опускает на «Бронь» | 5.7 |
| 26 | `confirmPaid` — при заявке `paid` или стадии `paid`/`in_trip` | 5.7 |
| 27 | `reopen` применяет первую таблицу 5.6, кроме оплаченной заявки: `paid` не меняется; стёртому клиенту — отказ | 5.7 |
| 28 | Даты — годы 2000–2100, порядок дат | 5.7 |
| 29 | Комментарий на сделке стёртого клиента — отказ | 5.7 |
| 30 | В `assigned` — новый ответственный, кто сделал — `actor` | 5.7 |
| 31 | Снятый ответственный вернётся при следующем чтении сделки задачей (когда изменится её диалог), если диалог всё ещё у менеджера | 5.7 |
| 32 | Сумма и валюта только вместе | 5.7 |
""",
    ),
])

edit('docs/superpowers/plans/2026-11-09-stage-8/README.md', [
    (
        "| Часть 3 | Нестабильный тест `manager-actions.spec.tsx › opens an account and shows its password once`: первый тест файла ждёт ленивую загрузку раздела дольше 1 с под нагрузкой; поднять ожидание `findByRole` или `asyncUtilTimeout` в `src/test/setup.ts` | Отдельная мелкая правка |\n",
        """| Часть 3 | Нестабильный тест `manager-actions.spec.tsx › opens an account and shows its password once`: первый тест файла ждёт ленивую загрузку раздела дольше 1 с под нагрузкой; поднять ожидание `findByRole` или `asyncUtilTimeout` в `src/test/setup.ts` | Отдельная мелкая правка |
| Часть 4 | Коды ошибок записи (`DEAL_CLOSED`, `DEAL_OPEN_EXISTS`, `DEAL_CUSTOMER_ERASED`, `DEAL_PAID_CONFIRM_REQUIRED`, `DEAL_LOST_REASON_REQUIRED`) панель показывает словами; карточка заявки при `DEAL_LOST_REASON_REQUIRED` спрашивает причину (раздел 8.5) | Часть 6 |
| Часть 4 | `reopen` не запрещает причину `merged`: проигравшая сделка объединения останется без заявок и может вернуться в работу, если у оставшейся нет открытой | Часть 9 |
| Часть 4 | `readSearch` (`deal-facts.ts`) не ограничивает год дат из `search_tours`: окно 2000–2100 проверяет только `PATCH /deals/:id`; нужна та же проверка, если у поставщика появятся такие даты | Отдельная мелкая правка |
| Часть 4 | Взятие диалога (assignLeads) и запись сделки или заявки (`leadsOfDeal`) могут встать во взаимоблокировку при двух заявках без ответственного: один запрос получит 500 без потери данных; если встретится в журнале — брать заявки в одном порядке | Раздел 8 карты |
| Часть 4 | Событие assigned: manager в карточке — новый ответственный, не автор; при снятии пусто; панель пишет «назначен X» / «снят» | Часть 6 |
| Часть 4 | Объединение меняет customer_id сделки и удаляет клиента: ожидавший lockDeal получит 404 по живой сделке или старого клиента; перечитывать клиента после блокировки либо повторять | Часть 9 |
| Часть 4 | При снятии ответственного панель предупреждает, если диалог закреплён за менеджером: снятый вернётся при следующем чтении сделки задачей | Часть 6 |
| Часть 4 | Правило «живая бронь» не снимается само: при двух бронях сделка может остаться на «Бронь» без брони, если неосновная заявка ушла последней; стадию меняет менеджер | Часть 6 |
| Часть 4 | `reopen` на «Бронь» при оплаченной заявке: источник `payment_due` не должен показывать сделку, у которой есть заявка `paid` | Часть 7 |
| Часть 4 | Стёртый клиент: `PATCH /deals` `destination` и `PATCH /leads` `comment`/`note` пишут свободный текст после стирания; отказать 409 `DEAL_CUSTOMER_ERASED` | Отдельная мелкая правка |
""",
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

Run: `pnpm check` и отдельно `pnpm build`

Expected: код 0 (настоящий результат — строка 5 таблицы).

- [ ] **Step 4: Сверка файлов с планом**

Run: `node "/Users/gulbadam/Desktop/Own/untitled folder/.superpowers/stage3-wip/plan-tools/check-files.mjs" docs/superpowers/plans/2026-11-09-stage-8/04-deal-changes.md .`

Expected: `16 files, 0 problem(s)`.

- [ ] **Step 5: Коммит**

```bash
git add docs
git commit -m "docs(crm): the changes of deals in the specs, carry-overs of part 4

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```
