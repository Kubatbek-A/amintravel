# Этап 8, часть 7. «Сегодня» — очередь дел менеджера — Implementation Plan

> **For agentic workers:** порядок работы — только `docs/superpowers/PROCESS.md`. План применяется автором один раз к рабочей ветке; эта ветка и сливается. Повторно план не применять.

**Основа.** `main` `bbe9565` (части 1–6 CRM слиты). Рабочая ветка `stage-8-part-7`. **Миграции нет.**

**Goal:** `/` становится рабочим экраном «Сегодня»: очередь дел менеджера сверху вниз — кто ждёт ответа, кого передал AI, какая сделка застряла, какая бронь близка к сроку оплаты; клик открывает карточку сделки сбоку.

**Architecture:** `packages/contracts/src/today.ts` — контракт `GET /today`. `apps/api/src/deals/today-sources/` — по одному классу на вид дела (`TodaySource { kind, rank, items(audience, limit) }`), общая выборка для диалогов и для сделок, ранги — одна константа `TODAY_RANK`. `today-reader.ts` складывает источники, оставляет одну запись на сделку и обрезает до 200 строк; `today.controller.ts` отдаёт. На панели `home-page.tsx` остаётся в основном файле (приветствие на месте сразу), а очередь — ленивый файл `pages/today-page.tsx`; карточка сделки загружается ещё одним ленивым файлом, только когда нужна. Подписки — в `use-realtime.ts`: для `/today` окно пакета 200 мс расширено паузой между чтениями.

**Tech Stack:** TypeScript 6, NestJS, Drizzle ORM 0.45, PostgreSQL 18, React 19, React Router 8, TanStack Query 5, Mantine 9, Vitest 5, zod 4. Новых зависимостей и переменных окружения нет.

**Spec:** `docs/superpowers/specs/2026-11-09-crm-funnel-design.md` — разделы 6, 7, 8.1, 8.2, 9, 10, 11.1, 12, 15; карта: `docs/superpowers/plans/2026-11-09-stage-8/README.md`, строка 7 раздела 4, раздел 3г, переносы раздела 5.

**Откуда взят код плана.** Текст написан сразу с полным кодом; код отдельно не собирался. Затем план применён один раз (`apply-step.mjs`), коммит на задачу; числа и падения ниже — из этого прогона.

**Что закрывает часть из раздела 5 карты:**

| Перенос | Где закрыт |
| --- | --- |
| Часть 2: настройки `crm.stuckDays*`, `crm.paymentWarnDays` никем не читаются | Задача 2: `DealStuckSource`, `PaymentDueSource` |
| Часть 4: `reopen` на «Бронь» при оплаченной заявке — источник `payment_due` не показывает такую сделку | Задача 2: `PaymentDueSource`, условие `not exists` заявки `paid`; тест |
| Часть 6: «Сегодня» подключает `DealDrawer` со своим адресом | Задача 4: `today-page.tsx`, `DealDrawer({ id, onClose })`, `/?deal=<id>` |
| Часть 1: панель получает `deal.*`, но пока не перечитывает | Задача 4: `use-realtime.ts` |

**Решения части** (спецификация их не задаёт; каждое — **[решение автора]**, строкой в разделе 17 спецификации CRM, задача 5):

| Что | Значение | Почему |
| --- | --- | --- |
| Чьё дело | Ответственный дела — ответственный открытой сделки, если есть, иначе ответственный диалога. Закрытая сделка своего ответственного не даёт | Сделка важнее диалога; у закрытой сделки менеджер мог уже не работать, а диалог живой |
| Область по умолчанию | «Мои и ничьи» для обеих ролей; `?scope=all` в адресе; переключатель | Раздел 6: область по умолчанию одна; `admin` видит всё переключателем, как в «Сделках» |
| Сколько читает источник | До 5 000 строк (`TODAY_SOURCE_LIMIT`), затем слияние и обрезка до 200; числа по видам считаются после слияния | Иначе счётчики разошлись бы с очередью, а слияние в SQL потребовало бы отказаться от отдельных источников раздела 6 |
| Один приоритет: порядок и выбор | Внутри одного приоритета — все виды по времени «с какого момента»; при одной сделке выигрывает вид, что раньше в `TODAY_KINDS` (`customer_waiting` важнее `handed_over`) | Раздел 6: «старые сверху»; «клиент ждёт» точнее, чем «передан» |
| `handed_over` | Считаются сообщения менеджера со статусом не `failed` и не `cancelled` и `occurred_at >= mode_changed_at`; `mode_changed_at` пуст — дела нет | Сообщение с телефона переводит диалог в `human` своим временем: иначе менеджер, написавший с телефона, сам себе «передан». Неотправленное не считается ответом |
| `customer_waiting` при неушедшем ответе | Ответ менеджера или AI со статусом `failed` после последнего сообщения клиента, если больше ничего не ушло, — клиент всё ещё ждёт (`FailedReplySource`, вид тот же) **[решение автора]** | Время диалога двигается при захвате сообщения на отправку и при `failed` не возвращается (`message-sender.ts`, его менять нельзя): иначе клиент молча уходил бы из очереди |
| `attention` и режим | Метка делает дело только в режиме `ai`; у диалога менеджера — последнее сообщение клиента | Ответ с телефона метку не снимает, а дело уже сделано |
| `payment_due` без срока | «С какого времени» — смена стадии; внутри приоритета вперемешку со сроками — по времени | Срока нет, но бронь уже старая; сверху стоят самые ранние |
| Сутки срока оплаты | По Бишкеку на сервере и на панели | Как всё время в панели |
| `customer.updated` | «Сегодня» не перечитывает | Этого события нет на имя клиента; заметки уже двигают `touched_at`, и приходит `deal.updated` |
| Главная | Приветствие остаётся (`home-page.tsx`), под ним очередь | Первая страница не пуста, пока грузится ленивый файл; тесты и e2e держатся за заголовок приветствия |
| Пункт меню | «Главная» → «Сегодня» | Раздел 8.1 |
| Как часто читается | События — не чаще раза в 3 с (`TODAY_GAP_MS`) на вкладку; сама очередь — раз в 60 с, когда вкладка видна | `deal.sweep` за прогон двигает сделки по одной короткой транзакцией: без паузы шли бы чтения каждые 200 мс |

**Отступления при применении** (внесены в текст плана, поведение не менялось, если не сказано иное): у `DealWorld.call` не было метода `PUT` (настройки в тесте порогов); подставной ответ `GET /today` в `pages.spec.tsx` и `channel-alerts.spec.tsx`: эти проверки смотрят на всю страницу `/`; в текстах `dueIn` и `overdue` параметр `days`, а не `count` (`count` у i18next — число для склонения); подпись загрузки в тесте — `Загрузка…`; в наборе замера оплаченные заявки: `i % 16 = 13` (условие `i % 2 = 0` при `i % 8 = 5` не срабатывало никогда); лишнее приведение типа убрано; формат Prettier.

**Часть готова, когда** задачи закоммичены, `pnpm check` — код 0 (или разобранные известные падения под нагрузкой), `pnpm build && bash scripts/e2e-smoke.sh` — зелёный, `check-files.mjs` — 0 расхождений, замер задачи 3 записан.

## Global Constraints

1. Файлы `apps/api/src/ai/**`, `apps/api/src/channels/message-sender.ts`, `apps/api/src/channels/outgoing-messages.ts`, `apps/api/src/conversations/conversations-store.ts` не меняются. Источники только читают то, что уже в базе.
2. В журнал — только id, коды и числа.
3. Основной файл сборки растёт не больше чем на 1 000 байт `gzip -9`.
4. Стёртые клиенты в очередь не попадают ни одним источником.

## Review Focus

1. **Условия выхода из очереди** (задача 2): каждое условие раздела 6 — отдельный тест.
2. **Одна запись на сделку** (задача 2): два диалога одного клиента, разные виды одного диалога, закрытая сделка, числа по видам.
3. **Область** (задача 2): чей ответственный считается у дела.
4. **Индексы и `EXPLAIN`** (задача 3).
5. **Подписки** (задача 4): пауза 3 с в `use-realtime.ts`, поведение при всплеске и при открытой другой странице.
6. **Загрузка** (задача 4): что попало в основной файл, что мелькает при первой загрузке.

---
### Task 1: Контракт `GET /today`

**Files:**
- Create: `packages/contracts/src/today.ts`, `packages/contracts/src/today.spec.ts`
- Modify: `packages/contracts/src/index.ts`

- [ ] **Step 1: Убедиться, что основа — та, на которой написан план**

```bash
git log --oneline -1 | cut -c1-7
```

Expected: `bbe9565`. Настоящий вывод: `bbe9565`.

- [ ] **Step 2: Написать падающий тест**

Создайте `packages/contracts/src/today.spec.ts`:

```ts
import { describe, expect, it } from 'vitest';
import {
  TODAY_ITEMS_MAX,
  TODAY_KINDS,
  TODAY_SCOPES,
  TodayQuerySchema,
  TodayResponseSchema,
} from './today.js';

const ID = '01923d4e-0000-7000-8000-000000000000';

const ITEM = {
  kind: 'customer_waiting',
  since: '2026-11-10T08:00:00.000Z',
  dealId: ID,
  conversationId: ID,
  customer: {
    id: ID,
    name: 'Айгуль',
    manualName: null,
    phone: '996555123456',
    contactName: null,
    whatsappName: null,
    avatarUrl: null,
    erasedAt: null,
  },
  channel: 'whatsapp',
  stage: 'lead',
  assignedManager: { id: ID, name: 'Анна' },
  attention: null,
  paymentDueOn: null,
};

describe('the queue «Сегодня»', () => {
  it('has the four kinds of the owner, in order', () => {
    expect(TODAY_KINDS).toEqual(['customer_waiting', 'handed_over', 'deal_stuck', 'payment_due']);
    expect(TODAY_ITEMS_MAX).toBe(200);
  });

  it("opens on a manager's own and nobody's cases", () => {
    expect(TODAY_SCOPES).toEqual(['mine_or_none', 'all']);
    expect(TodayQuerySchema.parse({})).toEqual({ scope: 'mine_or_none' });
    expect(TodayQuerySchema.parse({ scope: 'all' })).toEqual({ scope: 'all' });
    expect(TodayQuerySchema.safeParse({ scope: 'someone' }).success).toBe(false);
  });

  it('reads an item with a deal, and one without', () => {
    const counts = { customer_waiting: 1, handed_over: 0, deal_stuck: 0, payment_due: 0 };
    expect(TodayResponseSchema.parse({ items: [ITEM], counts, total: 1 }).items).toHaveLength(1);
    const withoutDeal = { ...ITEM, dealId: null, stage: null, assignedManager: null };
    expect(TodayResponseSchema.safeParse({ items: [withoutDeal], counts, total: 1 }).success).toBe(
      true,
    );
    expect(
      TodayResponseSchema.safeParse({ items: [{ ...ITEM, kind: 'other' }], counts, total: 1 })
        .success,
    ).toBe(false);
  });
});
```

- [ ] **Step 3: Убедиться, что тест падает**

Run: `pnpm vitest run packages/contracts/src/today.spec.ts`

Expected: FAIL — нет файла `./today.js`. Настоящий вывод: `Test Files  1 failed (1)`, `Tests  no tests`.

- [ ] **Step 4: Контракт**

Создайте `packages/contracts/src/today.ts`:

```ts
import * as z from 'zod';
import { CONVERSATION_ATTENTIONS, CONVERSATION_CHANNELS } from './conversations.js';
import { DEAL_ALL_STAGES, DealCustomerSchema } from './deals.js';

const Iso = z.iso.datetime({ offset: true });

/**
 * The kinds of a case in the queue «Сегодня» (stage 8, part 7; the spec of the CRM, section 6), in
 * order within one priority. A new kind — a new source and a new value here.
 */
export const TODAY_KINDS = [
  'customer_waiting',
  'handed_over',
  'deal_stuck',
  'payment_due',
] as const;
export type TodayKind = (typeof TODAY_KINDS)[number];

/** Whose cases the queue shows. */
export const TODAY_SCOPES = ['mine_or_none', 'all'] as const;
export type TodayScope = (typeof TODAY_SCOPES)[number];

/** The queue is worked from the top down, without paging. */
export const TODAY_ITEMS_MAX = 200;

/** Query of `GET /api/today`. */
export const TodayQuerySchema = z.object({
  scope: z.enum(TODAY_SCOPES).default('mine_or_none'),
});
export type TodayQuery = z.infer<typeof TodayQuerySchema>;

export const TodayItemSchema = z.object({
  kind: z.enum(TODAY_KINDS),
  /** Since when the case waits; for a payment with a due date — the start of that day in Bishkek. */
  since: Iso,
  /** The deal of the customer; null when the job has not read the conversation yet. */
  dealId: z.uuid().nullable(),
  conversationId: z.uuid(),
  customer: DealCustomerSchema,
  channel: z.enum(CONVERSATION_CHANNELS),
  /** The stage of the deal; null when there is no deal yet. */
  stage: z.enum(DEAL_ALL_STAGES).nullable(),
  assignedManager: z.object({ id: z.uuid(), name: z.string() }).nullable(),
  /** Why the AI could not answer, for `customer_waiting`. */
  attention: z.enum(CONVERSATION_ATTENTIONS).nullable(),
  /** The due date of the payment, for `payment_due`. */
  paymentDueOn: z.iso.date().nullable(),
});
export type TodayItem = z.infer<typeof TodayItemSchema>;

/** Response of `GET /api/today`: the first TODAY_ITEMS_MAX cases, the counts of all of them. */
export const TodayResponseSchema = z.object({
  items: z.array(TodayItemSchema),
  counts: z.record(z.enum(TODAY_KINDS), z.int().min(0)),
  total: z.int().min(0),
});
export type TodayResponse = z.infer<typeof TodayResponseSchema>;
```

```bash
python3 - <<'PY'
from pathlib import Path
file = Path('packages/contracts/src/index.ts')
text = file.read_text()
old = "export * from './suppliers.js';\n"
if text.count(old) != 1:
    raise SystemExit('index.ts: no single place')
file.write_text(text.replace(old, old + "export * from './today.js';\n"))
print('edited')
PY
```

Expected: `edited`.

- [ ] **Step 5: Убедиться, что тест проходит**

Run: `pnpm --filter @amin/contracts build && pnpm vitest run packages/contracts/src/today.spec.ts`

Expected: PASS. Настоящий вывод: `Test Files  1 passed (1)`, `Tests  3 passed (3)`.

- [ ] **Step 6: Коммит**

```bash
git add packages/contracts/src docs/superpowers/plans/2026-11-09-stage-8/07-today.md
git commit -m "feat(contracts): the queue «Сегодня»: GET /today, the kinds and the scope

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---
### Task 2: Источники и `GET /today`

**Files:**
- Create: `apps/api/test/today.int-spec.ts`, `apps/api/src/deals/today-sources/today-source.ts`, `apps/api/src/deals/today-sources/today-rows.ts`, `apps/api/src/deals/today-sources/customer-waiting.source.ts`, `apps/api/src/deals/today-sources/failed-reply.source.ts`, `apps/api/src/deals/today-sources/handed-over.source.ts`, `apps/api/src/deals/today-sources/deal-stuck.source.ts`, `apps/api/src/deals/today-sources/payment-due.source.ts`, `apps/api/src/deals/today-reader.ts`, `apps/api/src/deals/today.controller.ts`
- Modify: `apps/api/src/deals/deals-admin.module.ts`, `apps/api/test/support/deal-world.ts` (метод `PUT` для настроек)

- [ ] **Step 1: Написать падающие тесты**

Создайте `apps/api/test/today.int-spec.ts`:

```ts
import { type TodayKind, type TodayResponse, TodayResponseSchema } from '@amin/contracts';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it } from 'vitest';
import { conversations, customers, deals, messages } from '../src/db/schema.js';
import type { SignedInManager } from './support/auth.js';
import { DealWorld } from './support/deal-world.js';

const NOW = Date.now();
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const ago = (ms: number) => new Date(NOW - ms);
const bishkekDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bishkek' });
const inDays = (days: number) => bishkekDay.format(NOW + days * DAY);

type ChatValues = Partial<typeof conversations.$inferInsert>;
type DealValues = Partial<typeof deals.$inferInsert>;

describe('GET /today', () => {
  let world: DealWorld;

  const read = async (query = '', as?: SignedInManager | null): Promise<TodayResponse> => {
    const response = await world.call('GET', `/today${query}`, { as });
    expect(response.statusCode).toBe(200);
    return TodayResponseSchema.parse(response.json());
  };
  const update = async (id: string, values: ChatValues) => {
    await world.db.update(conversations).set(values).where(eq(conversations.id, id));
  };
  const updateDeal = async (id: string, values: DealValues) => {
    await world.db.update(deals).set(values).where(eq(deals.id, id));
  };
  const chat = async (values: ChatValues = {}) => {
    const conversation = await world.fixtures.conversation({ name: 'Айгуль' });
    if (Object.keys(values).length > 0) await update(conversation.id, values);
    return conversation;
  };
  /** A conversation of a manager in which the customer spoke last. */
  const waitingChat = (values: ChatValues = {}) =>
    chat({
      mode: 'human',
      lastCustomerMessageAt: ago(HOUR),
      lastMessageAt: ago(HOUR),
      ...values,
    });
  /** A deal without a move for three weeks. */
  const stuck = (stage: Parameters<DealWorld['deal']>[0], values: DealValues = {}) =>
    world.deal(stage, [], { stageChangedAt: ago(21 * DAY), touchedAt: ago(21 * DAY), ...values });
  const managerSaid = async (
    conversationId: string,
    occurredAt: Date,
    status = 'sent',
    heldAt: Date | null = null,
  ) => {
    await world.db.insert(messages).values({
      conversationId,
      channel: 'whatsapp',
      direction: 'out',
      author: 'manager',
      type: 'text',
      text: 'x',
      occurredAt,
      status: status as 'sent',
      heldAt,
    });
  };

  beforeAll(async () => {
    world = await DealWorld.create(inject('adminUrl'));
  }, 60_000);

  afterAll(async () => {
    await world.close();
  });

  beforeEach(async () => {
    await world.pool.query('TRUNCATE customers CASCADE');
  });

  describe('access', () => {
    it('is closed without a session', async () => {
      const response = await world.call('GET', '/today', { as: null });
      expect(response.statusCode).toBe(401);
    });

    it('refuses an unknown scope', async () => {
      const response = await world.call('GET', '/today?scope=someone');
      expect(response.statusCode).toBe(400);
    });

    it('answers both roles and starts empty', async () => {
      await expect(read('', world.admin)).resolves.toEqual({
        items: [],
        counts: { customer_waiting: 0, handed_over: 0, deal_stuck: 0, payment_due: 0 },
        total: 0,
      });
      await expect(read()).resolves.toMatchObject({ total: 0 });
    });
  });

  describe('a customer waits', () => {
    it('is a conversation of a manager in which the customer spoke last', async () => {
      const conversation = await waitingChat();

      const { items, counts } = await read();

      expect(items).toHaveLength(1);
      expect(items[0]).toMatchObject({
        kind: 'customer_waiting',
        conversationId: conversation.id,
        since: ago(HOUR).toISOString(),
        attention: null,
      });
      expect(counts.customer_waiting).toBe(1);
    });

    it('is a conversation the AI could not answer, since it began to wait', async () => {
      const conversation = await chat({ attention: 'ai_failed', attentionAt: ago(2 * HOUR) });

      const { items } = await read();

      expect(items[0]).toMatchObject({
        kind: 'customer_waiting',
        conversationId: conversation.id,
        attention: 'ai_failed',
        since: ago(2 * HOUR).toISOString(),
      });
    });

    it('is not a conversation the AI answers', async () => {
      await chat({ lastCustomerMessageAt: ago(HOUR), lastMessageAt: ago(HOUR) });

      await expect(read()).resolves.toMatchObject({ total: 0 });
    });

    it('ends when a manager answers', async () => {
      const conversation = await waitingChat();
      await update(conversation.id, { lastMessageAt: ago(MINUTE) });

      await expect(read()).resolves.toMatchObject({ total: 0 });
    });

    it('ends when the conversation is closed', async () => {
      await waitingChat({ status: 'closed' });
      await chat({ status: 'closed', attention: 'ai_failed', attentionAt: ago(HOUR) });

      await expect(read()).resolves.toMatchObject({ total: 0 });
    });

    it('stays when the answer did not go', async () => {
      const conversation = await waitingChat({ assignedManagerId: world.manager.manager.id });
      await managerSaid(conversation.id, ago(MINUTE), 'failed');
      await update(conversation.id, { lastMessageAt: ago(MINUTE) });

      const { items } = await read();

      expect(items[0]).toMatchObject({
        kind: 'customer_waiting',
        conversationId: conversation.id,
        since: ago(HOUR).toISOString(),
      });
    });

    it('stays when a reply of the AI did not go', async () => {
      const conversation = await chat({
        lastCustomerMessageAt: ago(HOUR),
        lastMessageAt: ago(MINUTE),
      });
      await world.db.insert(messages).values({
        conversationId: conversation.id,
        channel: 'whatsapp',
        direction: 'out',
        author: 'ai',
        type: 'text',
        text: 'x',
        occurredAt: ago(MINUTE),
        status: 'failed',
      });

      await expect(read()).resolves.toMatchObject({ counts: { customer_waiting: 1 } });
    });

    it('ends when the next answer goes', async () => {
      const conversation = await waitingChat({ assignedManagerId: world.manager.manager.id });
      await managerSaid(conversation.id, ago(2 * MINUTE), 'failed');
      await managerSaid(conversation.id, ago(MINUTE));
      await update(conversation.id, { lastMessageAt: ago(MINUTE) });

      await expect(read()).resolves.toMatchObject({ total: 0 });
    });

    it('ends when a manager answers a marked conversation from the phone', async () => {
      const conversation = await chat({
        mode: 'human',
        modeChangedAt: ago(MINUTE),
        attention: 'ai_failed',
        attentionAt: ago(HOUR),
        lastCustomerMessageAt: ago(HOUR),
        lastMessageAt: ago(MINUTE),
      });
      await managerSaid(conversation.id, ago(MINUTE));

      await expect(read()).resolves.toMatchObject({ total: 0 });
    });

    it('counts a new message of the customer from its time, not from an old mark', async () => {
      const conversation = await chat({
        mode: 'human',
        modeChangedAt: ago(HOUR),
        assignedManagerId: world.manager.manager.id,
        attention: 'ai_failed',
        attentionAt: ago(3 * HOUR),
        lastCustomerMessageAt: ago(MINUTE),
        lastMessageAt: ago(MINUTE),
      });

      const { items } = await read();

      expect(items[0]).toMatchObject({
        kind: 'customer_waiting',
        conversationId: conversation.id,
        since: ago(MINUTE).toISOString(),
        attention: null,
      });
    });

    it('stays when the answer after a failed one is held and has not gone', async () => {
      const conversation = await waitingChat({ assignedManagerId: world.manager.manager.id });
      await managerSaid(conversation.id, ago(2 * MINUTE), 'failed');
      await managerSaid(conversation.id, ago(MINUTE), 'queued', ago(MINUTE));
      await update(conversation.id, { lastMessageAt: ago(MINUTE) });

      await expect(read()).resolves.toMatchObject({ counts: { customer_waiting: 1 } });
    });
  });

  describe('handed over by the AI', () => {
    it('waits for somebody to take it, since the handover', async () => {
      const conversation = await chat({ mode: 'human', modeChangedAt: ago(2 * HOUR) });

      const { items, counts } = await read();

      expect(items[0]).toMatchObject({
        kind: 'handed_over',
        conversationId: conversation.id,
        since: ago(2 * HOUR).toISOString(),
      });
      expect(counts.handed_over).toBe(1);
    });

    it('ends when a manager takes it', async () => {
      await chat({
        mode: 'human',
        modeChangedAt: ago(HOUR),
        assignedManagerId: world.manager.manager.id,
      });

      await expect(read()).resolves.toMatchObject({ total: 0 });
    });

    it('ends with a message of a manager, a message from the phone at the very moment too', async () => {
      const answered = await chat({ mode: 'human', modeChangedAt: ago(HOUR) });
      await managerSaid(answered.id, ago(HOUR));
      const later = await chat({ mode: 'human', modeChangedAt: ago(3 * HOUR) });
      await managerSaid(later.id, ago(MINUTE));

      await expect(read()).resolves.toMatchObject({ total: 0 });
    });

    it('stays while the message of the manager did not go', async () => {
      const conversation = await chat({ mode: 'human', modeChangedAt: ago(HOUR) });
      await managerSaid(conversation.id, ago(MINUTE), 'failed');

      await expect(read()).resolves.toMatchObject({ total: 1 });
    });

    it('stays when the only message of a manager is older than the handover', async () => {
      const conversation = await chat({ mode: 'human', modeChangedAt: ago(HOUR) });
      await managerSaid(conversation.id, ago(5 * HOUR));

      await expect(read()).resolves.toMatchObject({ total: 1 });
    });

    it('is not a conversation that was never handed over', async () => {
      await chat({ mode: 'human' });

      await expect(read()).resolves.toMatchObject({ total: 0 });
    });
  });

  describe('a deal is stuck', () => {
    it.each(['new_contact', 'discovery', 'offers_shown', 'tour_chosen'] as const)(
      'at %s after the early threshold',
      async (stage) => {
        const deal = await stuck(stage, {
          stageChangedAt: ago(6 * DAY),
          touchedAt: ago(6 * DAY),
        });

        const { items } = await read();

        expect(items[0]).toMatchObject({ kind: 'deal_stuck', dealId: deal.id, stage });
      },
    );

    it('not before the early threshold', async () => {
      await stuck('discovery', { stageChangedAt: ago(4 * DAY), touchedAt: ago(4 * DAY) });

      await expect(read()).resolves.toMatchObject({ total: 0 });
    });

    it.each(['lead', 'booked'] as const)('at %s after the late threshold', async (stage) => {
      const deal = await stuck(stage, {
        stageChangedAt: ago(3 * DAY),
        touchedAt: ago(3 * DAY),
        paymentDueOn: inDays(30),
      });

      const { items } = await read();

      expect(items[0]).toMatchObject({ kind: 'deal_stuck', dealId: deal.id });
    });

    it('not before the late threshold', async () => {
      await stuck('lead', { stageChangedAt: ago(DAY), touchedAt: ago(DAY) });

      await expect(read()).resolves.toMatchObject({ total: 0 });
    });

    it.each(['paid', 'in_trip'] as const)('never at %s', async (stage) => {
      await stuck(stage);

      await expect(read()).resolves.toMatchObject({ total: 0 });
    });

    it('never when closed', async () => {
      await world.deal('returned', [], { stageChangedAt: ago(30 * DAY), touchedAt: ago(30 * DAY) });

      await expect(read()).resolves.toMatchObject({ total: 0 });
    });

    it('since its latest move: the stage, a touch or a message', async () => {
      const deal = await stuck('lead');

      const { items } = await read();

      expect(items[0]!.since).toBe(ago(21 * DAY).toISOString());

      await updateDeal(deal.id, { touchedAt: ago(MINUTE) });
      await expect(read()).resolves.toMatchObject({ total: 0 });

      await updateDeal(deal.id, { touchedAt: ago(21 * DAY) });
      await update(deal.conversation.id, { lastMessageAt: ago(MINUTE) });
      await expect(read()).resolves.toMatchObject({ total: 0 });
    });

    it('by the thresholds of the settings', async () => {
      await stuck('lead', { stageChangedAt: ago(3 * DAY), touchedAt: ago(3 * DAY) });
      expect((await read()).total).toBe(1);

      const changed = await world.call('PUT', '/settings/crm.stuckDaysLate', {
        as: world.admin,
        body: { value: 4 },
      });
      expect(changed.statusCode).toBe(200);
      try {
        expect((await read()).total).toBe(0);
      } finally {
        await world.call('DELETE', '/settings/crm.stuckDaysLate', { as: world.admin });
      }
    });
  });

  describe('a payment is due', () => {
    /** A booking recent enough not to be stuck. */
    const booking = (values: DealValues = {}) => world.deal('booked', [], values);

    it('within the days of the warning, overdue too', async () => {
      const soon = await booking({ paymentDueOn: inDays(2) });
      const overdue = await booking({ paymentDueOn: inDays(-3) });
      const today = await booking({ paymentDueOn: inDays(0) });

      const { items, counts } = await read();

      expect(items.map((item) => item.dealId)).toEqual([overdue.id, today.id, soon.id]);
      expect(items.every((item) => item.kind === 'payment_due')).toBe(true);
      expect(counts.payment_due).toBe(3);
      expect(items[2]!.paymentDueOn).toBe(inDays(2));
    });

    it('not when it is further away', async () => {
      await booking({ paymentDueOn: inDays(3) });

      await expect(read()).resolves.toMatchObject({ total: 0 });
    });

    it('without a due date — after the same days at the booking', async () => {
      const old = await booking({
        paymentDueOn: null,
        stageChangedAt: ago(3 * DAY),
        touchedAt: ago(HOUR),
      });

      const { items } = await read();

      expect(items).toHaveLength(1);
      expect(items[0]).toMatchObject({
        kind: 'payment_due',
        dealId: old.id,
        paymentDueOn: null,
        since: ago(3 * DAY).toISOString(),
      });
    });

    it('not yet without a due date when the booking is recent', async () => {
      await booking({ paymentDueOn: null, stageChangedAt: ago(DAY) });

      await expect(read()).resolves.toMatchObject({ total: 0 });
    });

    it('not when the deal has left the booking', async () => {
      await world.deal('paid', [], { paymentDueOn: inDays(0) });

      await expect(read()).resolves.toMatchObject({ total: 0 });
    });

    it('not when a lead of the deal is already paid (reopened at the booking)', async () => {
      await world.deal('booked', ['paid'], { paymentDueOn: inDays(0) });

      await expect(read()).resolves.toMatchObject({ total: 0 });
    });

    it('reads a booking with a live lead', async () => {
      await world.deal('booked', ['booked'], { paymentDueOn: inDays(0) });

      await expect(read()).resolves.toMatchObject({ total: 1 });
    });
  });

  describe('the order of the cases', () => {
    it('is by priority, and from the oldest within one', async () => {
      const handed = await chat({ mode: 'human', modeChangedAt: ago(5 * HOUR) });
      const waiting = await waitingChat({
        lastCustomerMessageAt: ago(2 * HOUR),
        lastMessageAt: ago(2 * HOUR),
      });
      const deal = await stuck('discovery');
      const due = await world.deal('booked', [], { paymentDueOn: inDays(-1) });

      const { items } = await read();

      expect(items.map((item) => item.kind)).toEqual<TodayKind[]>([
        'handed_over',
        'customer_waiting',
        'deal_stuck',
        'payment_due',
      ]);
      expect(items[0]!.conversationId).toBe(handed.id);
      expect(items[1]!.conversationId).toBe(waiting.id);
      expect(items[2]!.dealId).toBe(deal.id);
      expect(items[3]!.dealId).toBe(due.id);
    });
  });

  describe('one case for a deal', () => {
    it('is the senior case: a waiting customer over a stuck deal', async () => {
      const deal = await stuck('lead');
      await update(deal.conversation.id, {
        mode: 'human',
        lastCustomerMessageAt: ago(HOUR),
        lastMessageAt: ago(HOUR),
      });
      await updateDeal(deal.id, { stageChangedAt: ago(21 * DAY) });

      const { items, counts, total } = await read();

      expect(items).toHaveLength(1);
      expect(items[0]).toMatchObject({ kind: 'customer_waiting', dealId: deal.id });
      expect(total).toBe(1);
      expect(counts).toEqual({
        customer_waiting: 1,
        handed_over: 0,
        deal_stuck: 0,
        payment_due: 0,
      });
    });

    it('for two conversations of a customer, the older of the two', async () => {
      const deal = await world.deal('lead');
      await update(deal.conversation.id, {
        mode: 'human',
        lastCustomerMessageAt: ago(HOUR),
        lastMessageAt: ago(HOUR),
      });
      const [second] = await world.db
        .insert(conversations)
        .values({
          customerId: deal.customerId,
          channel: 'instagram',
          mode: 'human',
          lastCustomerMessageAt: ago(3 * HOUR),
          lastMessageAt: ago(3 * HOUR),
        })
        .returning({ id: conversations.id });

      const { items, counts } = await read();

      expect(items).toHaveLength(1);
      expect(items[0]).toMatchObject({ dealId: deal.id, conversationId: second!.id });
      expect(counts.customer_waiting).toBe(1);
    });

    it('for a conversation both waiting and handed over, says the customer waits', async () => {
      const conversation = await waitingChat({ modeChangedAt: ago(5 * HOUR) });

      const { items, counts } = await read();

      expect(items).toHaveLength(1);
      expect(items[0]).toMatchObject({
        kind: 'customer_waiting',
        conversationId: conversation.id,
        dealId: null,
      });
      expect(counts).toMatchObject({ customer_waiting: 1, handed_over: 0 });
    });

    it('for a conversation both waiting and handed over, counts from the longer wait', async () => {
      const conversation = await chat({
        mode: 'human',
        modeChangedAt: ago(3 * HOUR),
        lastCustomerMessageAt: ago(MINUTE),
        lastMessageAt: ago(MINUTE),
      });

      const { items } = await read();

      expect(items).toHaveLength(1);
      expect(items[0]).toMatchObject({
        kind: 'customer_waiting',
        conversationId: conversation.id,
        since: ago(3 * HOUR).toISOString(),
      });
    });
  });

  describe('whose cases', () => {
    it("shows a manager's own and nobody's by default, everything on request", async () => {
      const mine = await stuck('lead', { assignedManagerId: world.manager.manager.id });
      const nobody = await stuck('lead');
      const theirs = await stuck('lead', { assignedManagerId: world.admin.manager.id });

      const own = await read();
      expect(new Set(own.items.map((item) => item.dealId))).toEqual(new Set([mine.id, nobody.id]));
      expect(own.counts.deal_stuck).toBe(2);

      const all = await read('?scope=all');
      expect(new Set(all.items.map((item) => item.dealId))).toEqual(
        new Set([mine.id, nobody.id, theirs.id]),
      );
      expect(all.total).toBe(3);
    });

    it('takes the holder of the deal before the holder of its conversation', async () => {
      const deal = await stuck('lead', { assignedManagerId: world.admin.manager.id });
      await update(deal.conversation.id, { assignedManagerId: world.manager.manager.id });

      await expect(read()).resolves.toMatchObject({ total: 0 });

      await expect(read('?scope=all')).resolves.toMatchObject({
        items: [{ assignedManager: { id: world.admin.manager.id } }],
      });
    });

    it('takes the holder of the conversation when the deal has none', async () => {
      const deal = await stuck('lead');
      await update(deal.conversation.id, { assignedManagerId: world.admin.manager.id });

      await expect(read()).resolves.toMatchObject({ total: 0 });
    });

    it('takes the holder of the conversation for a conversation', async () => {
      await waitingChat({ assignedManagerId: world.admin.manager.id });

      await expect(read()).resolves.toMatchObject({ total: 0 });
      await expect(read('?scope=all')).resolves.toMatchObject({ total: 1 });
    });

    it('does not take the holder of a closed deal', async () => {
      const conversation = await waitingChat();
      await world.db.insert(deals).values({
        customerId: conversation.customerId,
        conversationId: conversation.id,
        stage: 'returned',
        factsSince: ago(30 * DAY),
        stageChangedAt: ago(30 * DAY),
        touchedAt: ago(30 * DAY),
        closedAt: ago(10 * DAY),
        assignedManagerId: world.admin.manager.id,
      });

      await expect(read()).resolves.toMatchObject({ total: 1 });
    });
  });

  describe('which deal a case leads to', () => {
    it('is none yet: the conversation', async () => {
      const conversation = await waitingChat();

      const { items } = await read();

      expect(items[0]).toMatchObject({
        dealId: null,
        stage: null,
        conversationId: conversation.id,
        channel: 'whatsapp',
        customer: { name: 'Айгуль', erasedAt: null },
      });
    });

    it('is the open deal of the customer', async () => {
      const deal = await world.deal('lead');
      await update(deal.conversation.id, {
        mode: 'human',
        lastCustomerMessageAt: ago(HOUR),
        lastMessageAt: ago(HOUR),
      });

      await expect(read()).resolves.toMatchObject({
        items: [{ dealId: deal.id, stage: 'lead' }],
      });
    });

    it('is the closed one in the quiet term, the newest of them', async () => {
      const conversation = await waitingChat();
      const closed = (createdAt: Date) => ({
        customerId: conversation.customerId,
        conversationId: conversation.id,
        stage: 'returned' as const,
        factsSince: createdAt,
        stageChangedAt: createdAt,
        touchedAt: createdAt,
        closedAt: createdAt,
        createdAt,
      });
      await world.db.insert(deals).values(closed(ago(40 * DAY)));
      const [newest] = await world.db
        .insert(deals)
        .values(closed(ago(20 * DAY)))
        .returning({ id: deals.id });

      await expect(read()).resolves.toMatchObject({
        items: [{ dealId: newest!.id, stage: 'returned' }],
      });
    });

    it('prefers the open deal to a closed one', async () => {
      const deal = await world.deal('lead');
      await update(deal.conversation.id, {
        mode: 'human',
        lastCustomerMessageAt: ago(HOUR),
        lastMessageAt: ago(HOUR),
      });
      await world.db.insert(deals).values({
        customerId: deal.customerId,
        conversationId: deal.conversation.id,
        stage: 'returned',
        factsSince: ago(HOUR),
        stageChangedAt: ago(HOUR),
        touchedAt: ago(HOUR),
        closedAt: ago(MINUTE),
        createdAt: ago(MINUTE),
      });

      await expect(read()).resolves.toMatchObject({ items: [{ dealId: deal.id }] });
    });
  });

  describe('erased customers', () => {
    const erase = async (customerId: string) => {
      await world.db
        .update(customers)
        .set({ erasedAt: new Date() })
        .where(eq(customers.id, customerId));
    };

    it('leave every source', async () => {
      await erase((await waitingChat()).customerId);
      await erase((await chat({ attention: 'ai_failed', attentionAt: ago(HOUR) })).customerId);
      await erase((await chat({ mode: 'human', modeChangedAt: ago(HOUR) })).customerId);
      await erase((await stuck('lead')).customerId);
      await erase((await world.deal('booked', [], { paymentDueOn: inDays(0) })).customerId);

      await expect(read('?scope=all')).resolves.toMatchObject({ total: 0 });
    });
  });

  describe('the limit', () => {
    it('gives the first 200 and counts all of them', async () => {
      await world.pool.query(`
        WITH seed AS (
          SELECT i, uuidv7() AS customer_id FROM generate_series(1, 205) i
        ), made AS (
          INSERT INTO customers (id, name) SELECT customer_id, 'Клиент' FROM seed
        )
        INSERT INTO conversations
          (customer_id, channel, mode, last_customer_message_at, last_message_at)
        SELECT customer_id, 'whatsapp', 'human',
               now() - i * interval '1 minute', now() - i * interval '1 minute'
        FROM seed
      `);

      const { items, counts, total } = await read();

      expect(items).toHaveLength(200);
      expect(total).toBe(205);
      expect(counts.customer_waiting).toBe(205);
    });
  });
});
```

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `pnpm vitest run apps/api/test/today.int-spec.ts`

Expected: FAIL — `GET /today` отвечает 404. Настоящий вывод: `Test Files  1 failed (1)`, `Tests  49 failed (49)`.

- [ ] **Step 3: Источники**

Создайте `apps/api/src/deals/today-sources/today-source.ts`:

```ts
import type { TodayItem, TodayKind, TodayScope } from '@amin/contracts';
import { type SQL, sql } from 'drizzle-orm';

/** Who reads the queue: the manager and the scope they asked for. */
export interface TodayAudience {
  readonly scope: TodayScope;
  readonly managerId: string;
}

/** One case of the queue: without the names, which only the rows on screen need. */
export interface TodayRow {
  readonly kind: TodayKind;
  readonly since: Date;
  readonly conversationId: string;
  readonly customerId: string;
  readonly channel: TodayItem['channel'];
  readonly dealId: string | null;
  readonly stage: TodayItem['stage'];
  readonly assignedManagerId: string | null;
  readonly attention: TodayItem['attention'];
  readonly paymentDueOn: string | null;
}

/**
 * One kind of case of the queue «Сегодня» (the spec of the CRM, section 6). The tasks of the next
 * stage are a new source and a new value in TODAY_KINDS, without changing the others.
 */
export interface TodaySource {
  readonly kind: TodayKind;
  /** Lower is earlier in the queue. */
  readonly rank: number;
  /** The cases, oldest first, at most `limit`. */
  items(audience: TodayAudience, limit: number): Promise<TodayRow[]>;
}

/** The order of the owner: the customer first, then a stuck deal, then a booking (question 6). */
export const TODAY_RANK: Record<TodayKind, number> = {
  customer_waiting: 1,
  handed_over: 1,
  deal_stuck: 2,
  payment_due: 3,
};

/** How many cases one source reads; the counters are true up to this. */
export const TODAY_SOURCE_LIMIT = 5_000;

/** Injects the sources: one line in the module adds a kind. */
export const TODAY_SOURCES = Symbol('TODAY_SOURCES');

/** The condition of the scope, on the expression that names who holds the case. */
export function inAudience(audience: TodayAudience, holder: SQL): SQL | undefined {
  if (audience.scope === 'all') return undefined;
  return sql`(${holder} = ${audience.managerId} or ${holder} is null)`;
}
```

Создайте `apps/api/src/deals/today-sources/today-rows.ts`:

```ts
import { and, asc, desc, eq, isNull, type SQL, sql } from 'drizzle-orm';
import type { Db } from '../../db/client.js';
import { conversations, customers, DEAL_IS_OPEN, deals } from '../../db/schema.js';
import { inAudience, type TodayAudience, type TodayRow } from './today-source.js';

/**
 * The cases over the conversations: the customers' erased ones are out, and each row carries the
 * deal of its customer — the open one, or the newest closed one (the quiet term of section 4.3).
 * A case is held by the holder of the open deal, otherwise by the holder of the conversation.
 */
export function conversationRowsQuery(
  db: Db,
  audience: TodayAudience,
  limit: number,
  condition: SQL,
  since: SQL<Date>,
) {
  const deal = db
    .select({
      id: deals.id,
      stage: deals.stage,
      assignedManagerId: deals.assignedManagerId,
      isOpen: sql<boolean>`${DEAL_IS_OPEN}`.as('is_open'),
    })
    .from(deals)
    .where(eq(deals.customerId, conversations.customerId))
    .orderBy(sql`${DEAL_IS_OPEN} desc`, desc(deals.createdAt), desc(deals.id))
    .limit(1)
    .as('deal');
  const holder = sql<
    string | null
  >`coalesce(case when ${deal.isOpen} then ${deal.assignedManagerId} end, ${conversations.assignedManagerId})`;
  return db
    .select({
      conversationId: conversations.id,
      customerId: conversations.customerId,
      channel: conversations.channel,
      dealId: deal.id,
      stage: deal.stage,
      assignedManagerId: holder,
      since,
      attention: sql<
        TodayRow['attention']
      >`case when ${conversations.mode} = 'ai' then ${conversations.attention} end`,
    })
    .from(conversations)
    .innerJoin(
      customers,
      and(eq(customers.id, conversations.customerId), isNull(customers.erasedAt)),
    )
    .leftJoinLateral(deal, sql`true`)
    .where(and(condition, inAudience(audience, holder)))
    .orderBy(asc(since), asc(conversations.id))
    .limit(limit);
}

type ConversationRow = Awaited<ReturnType<typeof conversationRowsQuery>>[number];

export function fromConversations(
  kind: TodayRow['kind'],
  rows: readonly ConversationRow[],
): TodayRow[] {
  return rows.map((row) => ({ ...row, kind, paymentDueOn: null }));
}

/**
 * The cases over the open deals: the conversation of the deal gives the channel and the holder when
 * the deal has none; the customers' erased ones are out.
 */
export function dealRowsQuery(
  db: Db,
  audience: TodayAudience,
  limit: number,
  condition: SQL,
  since: SQL<Date>,
) {
  const holder = sql<
    string | null
  >`coalesce(${deals.assignedManagerId}, ${conversations.assignedManagerId})`;
  return db
    .select({
      conversationId: deals.conversationId,
      customerId: deals.customerId,
      channel: conversations.channel,
      dealId: deals.id,
      stage: deals.stage,
      assignedManagerId: holder,
      since,
      paymentDueOn: deals.paymentDueOn,
    })
    .from(deals)
    .innerJoin(conversations, eq(conversations.id, deals.conversationId))
    .innerJoin(customers, and(eq(customers.id, deals.customerId), isNull(customers.erasedAt)))
    .where(and(condition, inAudience(audience, holder)))
    .orderBy(asc(since), asc(deals.id))
    .limit(limit);
}

type DealRow = Awaited<ReturnType<typeof dealRowsQuery>>[number];

export function fromDeals(kind: TodayRow['kind'], rows: readonly DealRow[]): TodayRow[] {
  return rows.map((row) => ({ ...row, kind, attention: null }));
}
```

Создайте `apps/api/src/deals/today-sources/customer-waiting.source.ts`:

```ts
import { Injectable } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import type { Db } from '../../db/client.js';
import { InjectDb } from '../../db/database.module.js';
import { conversations } from '../../db/schema.js';
import { conversationRowsQuery, fromConversations } from './today-rows.js';
import { TODAY_RANK, type TodayAudience, type TodayRow, type TodaySource } from './today-source.js';

const WAITING = sql`${conversations.status} = 'open' and ((${conversations.attention} is not null and ${conversations.mode} = 'ai') or (${conversations.mode} = 'human' and ${conversations.lastMessageAt} = ${conversations.lastCustomerMessageAt}))`;

const SINCE =
  sql<Date>`coalesce(case when ${conversations.mode} = 'ai' then ${conversations.attentionAt} end, ${conversations.lastCustomerMessageAt}, ${conversations.createdAt})`.mapWith(
    conversations.createdAt,
  );

export const customerWaitingQuery = (db: Db, audience: TodayAudience, limit: number) =>
  conversationRowsQuery(db, audience, limit, WAITING, SINCE);

/** The AI could not answer, or a manager has the conversation and the customer spoke last. */
@Injectable()
export class CustomerWaitingSource implements TodaySource {
  readonly kind = 'customer_waiting' as const;
  readonly rank = TODAY_RANK.customer_waiting;

  constructor(@InjectDb() private readonly db: Db) {}

  async items(audience: TodayAudience, limit: number): Promise<TodayRow[]> {
    return fromConversations(this.kind, await customerWaitingQuery(this.db, audience, limit));
  }
}
```

Создайте `apps/api/src/deals/today-sources/failed-reply.source.ts`:

```ts
import { Injectable } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import type { Db } from '../../db/client.js';
import { InjectDb } from '../../db/database.module.js';
import { conversations, messages } from '../../db/schema.js';
import { conversationRowsQuery, fromConversations } from './today-rows.js';
import { TODAY_RANK, type TodayAudience, type TodayRow, type TodaySource } from './today-source.js';

/*
 * A reply after the customer's last message did not go, and nothing has gone since. The time of
 * the conversation moved when the reply was taken for sending, so `customer_waiting` no longer
 * sees it; a failed reply of the AI leaves no `attention`.
 */
const REPLY_FAILED = sql`${conversations.status} = 'open' and exists (select 1 from ${messages} where ${messages.conversationId} = ${conversations.id} and ${messages.direction} = 'out' and ${messages.author} in ('manager', 'ai') and ${messages.status} = 'failed' and ${messages.occurredAt} >= ${conversations.lastCustomerMessageAt}) and not exists (select 1 from ${messages} where ${messages.conversationId} = ${conversations.id} and ${messages.direction} = 'out' and ${messages.author} in ('manager', 'ai') and ${messages.status} not in ('failed', 'cancelled') and ${messages.heldAt} is null and ${messages.occurredAt} >= ${conversations.lastCustomerMessageAt})`;

const SINCE = sql<Date>`${conversations.lastCustomerMessageAt}`.mapWith(conversations.createdAt);

/** The customer waits: the answer they were given did not go. */
@Injectable()
export class FailedReplySource implements TodaySource {
  readonly kind = 'customer_waiting' as const;
  readonly rank = TODAY_RANK.customer_waiting;

  constructor(@InjectDb() private readonly db: Db) {}

  async items(audience: TodayAudience, limit: number): Promise<TodayRow[]> {
    return fromConversations(
      this.kind,
      await conversationRowsQuery(this.db, audience, limit, REPLY_FAILED, SINCE),
    );
  }
}
```

Создайте `apps/api/src/deals/today-sources/handed-over.source.ts`:

```ts
import { Injectable } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import type { Db } from '../../db/client.js';
import { InjectDb } from '../../db/database.module.js';
import { conversations, messages } from '../../db/schema.js';
import { conversationRowsQuery, fromConversations } from './today-rows.js';
import { TODAY_RANK, type TodayAudience, type TodayRow, type TodaySource } from './today-source.js';

/*
 * Mode `human`, no holder, and no message of a manager since the change — a message that did not
 * go is not an answer. `>=` on purpose: a message from the phone moves the mode at its own time.
 */
const HANDED_OVER = sql`${conversations.status} = 'open' and ${conversations.mode} = 'human' and ${conversations.assignedManagerId} is null and ${conversations.modeChangedAt} is not null and not exists (select 1 from ${messages} where ${messages.conversationId} = ${conversations.id} and ${messages.author} = 'manager' and ${messages.status} not in ('failed', 'cancelled') and ${messages.occurredAt} >= ${conversations.modeChangedAt})`;

const SINCE = sql<Date>`${conversations.modeChangedAt}`.mapWith(conversations.createdAt);

export const handedOverQuery = (db: Db, audience: TodayAudience, limit: number) =>
  conversationRowsQuery(db, audience, limit, HANDED_OVER, SINCE);

/** The AI handed the conversation over and nobody has taken it. */
@Injectable()
export class HandedOverSource implements TodaySource {
  readonly kind = 'handed_over' as const;
  readonly rank = TODAY_RANK.handed_over;

  constructor(@InjectDb() private readonly db: Db) {}

  async items(audience: TodayAudience, limit: number): Promise<TodayRow[]> {
    return fromConversations(this.kind, await handedOverQuery(this.db, audience, limit));
  }
}
```

Создайте `apps/api/src/deals/today-sources/deal-stuck.source.ts`:

```ts
import { Injectable } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import type { Db } from '../../db/client.js';
import { InjectDb } from '../../db/database.module.js';
import { conversations, DEAL_IS_OPEN, deals } from '../../db/schema.js';
import { SettingsService } from '../../settings/settings.service.js';
import { dealRowsQuery, fromDeals } from './today-rows.js';
import { TODAY_RANK, type TodayAudience, type TodayRow, type TodaySource } from './today-source.js';

/** The latest move of a deal (section 6): its stage, a manager, or a message of its conversation. */
const MOVED_AT =
  sql<Date>`greatest(${deals.stageChangedAt}, ${deals.touchedAt}, ${conversations.lastMessageAt})`.mapWith(
    deals.stageChangedAt,
  );

export function dealStuckQuery(
  db: Db,
  audience: TodayAudience,
  limit: number,
  days: { readonly early: number; readonly late: number },
) {
  const threshold = sql`case when ${deals.stage} in ('lead', 'booked') then ${days.late}::int else ${days.early}::int end`;
  const stuck = sql`${DEAL_IS_OPEN} and ${deals.stage} not in ('paid', 'in_trip') and ${MOVED_AT} <= now() - make_interval(days => ${threshold})`;
  return dealRowsQuery(db, audience, limit, stuck, MOVED_AT);
}

/** An open deal, except the paid ones, without a move past the threshold of its stage. */
@Injectable()
export class DealStuckSource implements TodaySource {
  readonly kind = 'deal_stuck' as const;
  readonly rank = TODAY_RANK.deal_stuck;

  constructor(
    @InjectDb() private readonly db: Db,
    private readonly settings: SettingsService,
  ) {}

  async items(audience: TodayAudience, limit: number): Promise<TodayRow[]> {
    const [early, late] = await Promise.all([
      this.settings.get('crm.stuckDaysEarly'),
      this.settings.get('crm.stuckDaysLate'),
    ]);
    return fromDeals(this.kind, await dealStuckQuery(this.db, audience, limit, { early, late }));
  }
}
```

Создайте `apps/api/src/deals/today-sources/payment-due.source.ts`:

```ts
import { Injectable } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import type { Db } from '../../db/client.js';
import { InjectDb } from '../../db/database.module.js';
import { deals, leads } from '../../db/schema.js';
import { SettingsService } from '../../settings/settings.service.js';
import { dealRowsQuery, fromDeals } from './today-rows.js';
import { TODAY_RANK, type TodayAudience, type TodayRow, type TodaySource } from './today-source.js';

const TODAY_IN_BISHKEK = sql`(now() at time zone 'Asia/Bishkek')::date`;

/** With a due date, the start of that day in Bishkek; without one, since the booking. */
const SINCE =
  sql<Date>`coalesce(${deals.paymentDueOn}::timestamp at time zone 'Asia/Bishkek', ${deals.stageChangedAt})`.mapWith(
    deals.stageChangedAt,
  );

export function paymentDueQuery(db: Db, audience: TodayAudience, limit: number, warnDays: number) {
  // `paid` on a booking: a deal reopened at «Бронь» whose payment is done is not waiting for one.
  const due = sql`${deals.stage} = 'booked' and (${deals.paymentDueOn} <= ${TODAY_IN_BISHKEK} + ${warnDays}::int or (${deals.paymentDueOn} is null and ${deals.stageChangedAt} <= now() - make_interval(days => ${warnDays}::int))) and not exists (select 1 from ${leads} where ${leads.dealId} = ${deals.id} and ${leads.status} = 'paid')`;
  return dealRowsQuery(db, audience, limit, due, SINCE);
}

/** A booking whose payment is close or overdue, or without a due date after the same days. */
@Injectable()
export class PaymentDueSource implements TodaySource {
  readonly kind = 'payment_due' as const;
  readonly rank = TODAY_RANK.payment_due;

  constructor(
    @InjectDb() private readonly db: Db,
    private readonly settings: SettingsService,
  ) {}

  async items(audience: TodayAudience, limit: number): Promise<TodayRow[]> {
    const warnDays = await this.settings.get('crm.paymentWarnDays');
    return fromDeals(this.kind, await paymentDueQuery(this.db, audience, limit, warnDays));
  }
}
```

- [ ] **Step 4: Чтение и маршрут**

Создайте `apps/api/src/deals/today-reader.ts`:

```ts
import {
  TODAY_ITEMS_MAX,
  TODAY_KINDS,
  type TodayItem,
  type TodayKind,
  type TodayQuery,
  type TodayResponse,
} from '@amin/contracts';
import { Inject, Injectable } from '@nestjs/common';
import { inArray } from 'drizzle-orm';
import { avatarUrlOf } from '../conversations/conversations-reader.js';
import { withoutCustomerData } from '../conversations/data-error.js';
import type { Db } from '../db/client.js';
import { InjectDb } from '../db/database.module.js';
import { customers, managers } from '../db/schema.js';
import {
  TODAY_SOURCE_LIMIT,
  TODAY_SOURCES,
  type TodayRow,
  type TodaySource,
} from './today-sources/today-source.js';

type Ranked = TodayRow & { readonly rank: number };

/** One case for a deal (or for a conversation without one): the senior one. */
function oneForEachDeal(rows: readonly Ranked[]): Ranked[] {
  const senior = [...rows].sort(
    (a, b) =>
      a.rank - b.rank ||
      TODAY_KINDS.indexOf(a.kind) - TODAY_KINDS.indexOf(b.kind) ||
      a.since.getTime() - b.since.getTime(),
  );
  const kept = new Map<string, Ranked>();
  for (const row of senior) {
    const key = row.dealId ?? row.conversationId;
    const first = kept.get(key);
    if (first === undefined) kept.set(key, row);
    // Within one priority a case keeps the longest wait of its deal.
    else if (first.rank === row.rank && row.since < first.since) {
      kept.set(key, { ...first, since: row.since });
    }
  }
  return [...kept.values()];
}

const inQueueOrder = (a: Ranked, b: Ranked) =>
  a.rank - b.rank ||
  a.since.getTime() - b.since.getTime() ||
  (a.conversationId < b.conversationId ? -1 : 1);

function zeroCounts(): Record<TodayKind, number> {
  return Object.fromEntries(TODAY_KINDS.map((kind) => [kind, 0])) as Record<TodayKind, number>;
}

/**
 * The queue «Сегодня» (stage 8, part 7; the spec of the CRM, section 6): the sources, one case for
 * a deal, the priorities, the first 200 and the counts of all of them.
 */
@Injectable()
export class TodayReader {
  constructor(
    @InjectDb() private readonly db: Db,
    @Inject(TODAY_SOURCES) private readonly sources: readonly TodaySource[],
  ) {}

  async today(query: TodayQuery, managerId: string): Promise<TodayResponse> {
    const audience = { scope: query.scope, managerId };
    const batches = await withoutCustomerData('read the queue of today', () =>
      Promise.all(
        this.sources.map(async (source) =>
          (await source.items(audience, TODAY_SOURCE_LIMIT)).map((row) => ({
            ...row,
            rank: source.rank,
          })),
        ),
      ),
    );
    const cases = oneForEachDeal(batches.flat()).sort(inQueueOrder);
    const counts = zeroCounts();
    for (const row of cases) counts[row.kind] += 1;
    return {
      items: await this.#views(cases.slice(0, TODAY_ITEMS_MAX)),
      counts,
      total: cases.length,
    };
  }

  /** The names, only for the rows on screen. */
  async #views(rows: readonly Ranked[]): Promise<TodayItem[]> {
    if (rows.length === 0) return [];
    const customerIds = [...new Set(rows.map((row) => row.customerId))];
    const managerIds = [...new Set(rows.flatMap((row) => row.assignedManagerId ?? []))];
    const [named, holders] = await withoutCustomerData('read the names of the queue', () =>
      Promise.all([
        this.db
          .select({
            id: customers.id,
            name: customers.name,
            manualName: customers.manualName,
            phone: customers.phone,
            contactName: customers.contactName,
            whatsappName: customers.whatsappName,
            avatarKey: customers.avatarKey,
            profileCheckedAt: customers.profileCheckedAt,
          })
          .from(customers)
          .where(inArray(customers.id, customerIds)),
        managerIds.length === 0
          ? Promise.resolve([])
          : this.db
              .select({ id: managers.id, name: managers.name })
              .from(managers)
              .where(inArray(managers.id, managerIds)),
      ]),
    );
    const customerOf = new Map(named.map((row) => [row.id, row]));
    const managerOf = new Map(holders.map((row) => [row.id, row]));
    return rows.flatMap((row) => {
      const customer = customerOf.get(row.customerId);
      // Removed between the two queries (a customer merged away): not a case any more.
      if (customer === undefined) return [];
      const holder =
        row.assignedManagerId === null ? undefined : managerOf.get(row.assignedManagerId);
      return [
        {
          kind: row.kind,
          since: row.since.toISOString(),
          dealId: row.dealId,
          conversationId: row.conversationId,
          customer: {
            id: customer.id,
            name: customer.name,
            manualName: customer.manualName,
            phone: customer.phone,
            contactName: customer.contactName,
            whatsappName: customer.whatsappName,
            avatarUrl: avatarUrlOf(customer.id, customer.avatarKey, customer.profileCheckedAt),
            erasedAt: null,
          },
          channel: row.channel,
          stage: row.stage,
          assignedManager: holder === undefined ? null : { id: holder.id, name: holder.name },
          attention: row.attention,
          paymentDueOn: row.paymentDueOn,
        },
      ];
    });
  }
}
```

Создайте `apps/api/src/deals/today.controller.ts`:

```ts
import { type TodayQuery, TodayQuerySchema, type TodayResponse } from '@amin/contracts';
import { Controller, Get, Query } from '@nestjs/common';
import type { AuthContext } from '../auth/auth-context.js';
import { CurrentAuth, Roles } from '../auth/auth.decorators.js';
import { ZodValidationPipe } from '../http/zod-validation.pipe.js';
import { TodayReader } from './today-reader.js';

/** The queue «Сегодня» (the spec of the CRM, section 6): every signed-in manager of either role. */
@Controller('today')
@Roles('manager', 'admin')
export class TodayController {
  constructor(private readonly reader: TodayReader) {}

  @Get()
  today(
    @Query(new ZodValidationPipe(TodayQuerySchema)) query: TodayQuery,
    @CurrentAuth() auth: AuthContext,
  ): Promise<TodayResponse> {
    return this.reader.today(query, auth.manager.id);
  }
}
```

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

edit('apps/api/test/support/deal-world.ts', [
    ("type Method = 'GET' | 'POST' | 'PATCH' | 'DELETE';\n",
     "type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';\n"),
])
edit('apps/api/src/deals/deals-admin.module.ts', [
    ("import { DealsStore } from './deals-store.js';\n",
     "import { DealsStore } from './deals-store.js';\nimport { TodayController } from './today.controller.js';\nimport { TodayReader } from './today-reader.js';\nimport { CustomerWaitingSource } from './today-sources/customer-waiting.source.js';\nimport { DealStuckSource } from './today-sources/deal-stuck.source.js';\nimport { FailedReplySource } from './today-sources/failed-reply.source.js';\nimport { HandedOverSource } from './today-sources/handed-over.source.js';\nimport { PaymentDueSource } from './today-sources/payment-due.source.js';\nimport { TODAY_SOURCES, type TodaySource } from './today-sources/today-source.js';\n"),
    ("/**\n * The «Сделки» section (stage 8), in the web role only",
     "/** A new source of «Сегодня» — one line here, and a value in TODAY_KINDS. */\nconst TODAY_SOURCE_CLASSES = [\n  CustomerWaitingSource,\n  FailedReplySource,\n  HandedOverSource,\n  DealStuckSource,\n  PaymentDueSource,\n];\n\n/**\n * The «Сделки» section (stage 8), in the web role only"),
    ("  controllers: [DealsController, DealNotesController, DealFiltersController],\n  providers: [DealsReader, DealCardReader, DealsStore, DealFiltersStore],\n",
     "  controllers: [DealsController, DealNotesController, DealFiltersController, TodayController],\n  providers: [\n    DealsReader,\n    DealCardReader,\n    DealsStore,\n    DealFiltersStore,\n    TodayReader,\n    ...TODAY_SOURCE_CLASSES,\n    {\n      provide: TODAY_SOURCES,\n      useFactory: (...sources: TodaySource[]) => sources,\n      inject: TODAY_SOURCE_CLASSES,\n    },\n  ],\n"),
])
print('edited')
PY
```

Expected: `edited`.

- [ ] **Step 5: Убедиться, что тесты проходят**

Run: `pnpm --filter @amin/api typecheck && pnpm vitest run apps/api/test/today.int-spec.ts`

Expected: PASS. Настоящий вывод: `Test Files  1 passed (1)`, `Tests  49 passed (49)`; после исправлений построчной проверки — `Tests  54 passed (54)`; после исправлений итоговой проверки — `Tests  56 passed (56)` (два новых сценария сперва падали: `attention` `ai_failed` и `since` старой метки; `items: []` при задержанном ответе).

- [ ] **Step 6: Коммит**

```bash
git add apps/api/src/deals apps/api/test/today.int-spec.ts docs/superpowers/plans/2026-11-09-stage-8/07-today.md
git commit -m "feat(crm): GET /today: the sources of the queue, one case for a deal, the scope

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---
### Task 3: Замер на наборе раздела 12

**Files:**
- Create: `apps/api/test/today-speed.int-spec.ts`

- [ ] **Step 1: Тест и замер скорости**

Создайте `apps/api/test/today-speed.int-spec.ts`:

```ts
import { appendFileSync, writeFileSync } from 'node:fs';
import { TodayQuerySchema } from '@amin/contracts';
import { sql, type SQL } from 'drizzle-orm';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { createDb, type Db } from '../src/db/client.js';
import { runMigrations } from '../src/db/migrate.js';
import { managers } from '../src/db/schema.js';
import { TodayReader } from '../src/deals/today-reader.js';
import {
  CustomerWaitingSource,
  customerWaitingQuery,
} from '../src/deals/today-sources/customer-waiting.source.js';
import { DealStuckSource, dealStuckQuery } from '../src/deals/today-sources/deal-stuck.source.js';
import { FailedReplySource } from '../src/deals/today-sources/failed-reply.source.js';
import {
  HandedOverSource,
  handedOverQuery,
} from '../src/deals/today-sources/handed-over.source.js';
import {
  PaymentDueSource,
  paymentDueQuery,
} from '../src/deals/today-sources/payment-due.source.js';
import type { SettingsService } from '../src/settings/settings.service.js';
import { DealSeed } from './support/deal-seed.js';
import { createDatabase, dropDatabase } from './support/db-admin.js';
import { settingsStub } from './support/worker-test-module.js';

/** Where the plans and the times of a measurement go; unset — no measurement. */
const MEASURE_FILE = process.env['TODAY_MEASURE'];
/** A sanity bound for the suite on a busy machine; the target is checked alone. */
const SUITE_BOUND_MS = 2_000;
/** The target of section 12 of the spec of the CRM, ms. */
const TARGET_MS = 100;
const RUNS = 3;

const median = (values: readonly number[]) =>
  [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)] ?? 0;

/**
 * The queue on the volume of section 12: 20 000 deals and conversations, 5 000 open deals, messages
 * and leads. `TODAY_MEASURE=<file>` writes the times and the plans there and holds the target.
 */
describe('the speed of the queue «Сегодня»', () => {
  let databaseName: string;
  let pool: pg.Pool;
  let db: Db;
  let reader: TodayReader;
  let manager: string;

  beforeAll(async () => {
    const database = await createDatabase(inject('adminUrl'), 'amin_migrate');
    databaseName = database.name;
    await runMigrations(database.url);
    pool = new pg.Pool({ connectionString: database.url, max: 6 });
    db = createDb(pool);
    const settings = settingsStub({}) as unknown as SettingsService;
    reader = new TodayReader(db, [
      new CustomerWaitingSource(db),
      new FailedReplySource(db),
      new HandedOverSource(db),
      new DealStuckSource(db, settings),
      new PaymentDueSource(db, settings),
    ]);
    const [row] = await db
      .insert(managers)
      .values({ email: 'today@example.com', name: 'Today', passwordHash: 'x', role: 'manager' })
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
        INSERT INTO customers (id, name, phone)
          SELECT customer_id, 'Клиент ' || i, '99655' || lpad(i::text, 7, '0') FROM seed
      `);
      await client.query(
        `INSERT INTO conversations
           (id, customer_id, channel, mode, status, mode_changed_at, assigned_manager_id,
            attention, attention_at, created_at, last_message_at, last_customer_message_at)
         SELECT conversation_id, customer_id, 'whatsapp',
           CASE WHEN i <= 4000 THEN 'human' ELSE 'ai' END,
           CASE WHEN i % 10 = 0 THEN 'closed' ELSE 'open' END,
           CASE WHEN i <= 4000 THEN now() - (i % 500) * interval '1 hour' END,
           CASE WHEN i % 7 = 0 THEN $1::uuid END,
           CASE WHEN i % 97 = 0 THEN 'ai_failed' END,
           CASE WHEN i % 97 = 0 THEN now() - (i % 200) * interval '1 hour' END,
           now() - interval '90 days',
           now() - (i % 1000) * interval '1 hour',
           CASE WHEN i % 3 = 0 THEN now() - (i % 1000) * interval '1 hour'
                ELSE now() - ((i % 1000) + 1) * interval '1 hour' END
         FROM seed`,
        [manager],
      );
      await client.query(
        `INSERT INTO deals
           (id, customer_id, conversation_id, stage, stage_changed_at, touched_at, facts_since,
            created_at, assigned_manager_id, payment_due_on, lost_reason, lost_from_stage, closed_at)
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
           CASE WHEN i <= 5000 AND i % 16 = 5 THEN CURRENT_DATE + (i % 5) END,
           CASE WHEN i > 5000 AND i % 2 = 0 THEN 'other' END,
           CASE WHEN i > 5000 AND i % 2 = 0 THEN 'lead' END,
           CASE WHEN i > 5000 THEN now() - (i % 2000) * interval '1 hour' END
         FROM seed`,
        [manager],
      );
      await client.query(`
        INSERT INTO messages (conversation_id, channel, direction, author, type, text, occurred_at, status)
          SELECT conversation_id, 'whatsapp', 'in', 'customer', 'text', 'x',
                 now() - (i % 900) * interval '1 hour', 'received'
          FROM seed, generate_series(1, 3)
      `);
      await client.query(`
        INSERT INTO messages (conversation_id, channel, direction, author, type, text, occurred_at, status)
          SELECT conversation_id, 'whatsapp', 'out', 'manager', 'text', 'x',
                 now() - (i % 400) * interval '1 hour', 'sent'
          FROM seed WHERE i <= 2000
      `);
      const seed = new DealSeed(client);
      const offerId = await seed.offer();
      await client.query(
        `INSERT INTO leads
           (conversation_id, customer_id, offer_id, source, status, price_at_search,
            price_at_recheck, recheck_status, currency, customer_name, deal_id)
         SELECT conversation_id, customer_id, $1::uuid, 'ai',
           CASE WHEN i % 16 = 13 THEN 'paid' ELSE 'booked' END,
           900, 1000, 'same', 'USD', 'x', deal_id
         FROM seed WHERE i <= 5000 AND i % 8 = 5`,
        [offerId],
      );
      await client.query('ANALYZE');
    } finally {
      client.release();
    }
  }, 180_000);

  afterAll(async () => {
    await pool.end();
    await dropDatabase(inject('adminUrl'), databaseName);
  });

  const query = (scope: 'mine_or_none' | 'all') => TodayQuerySchema.parse({ scope });
  const audience = (scope: 'mine_or_none' | 'all') => ({ scope, managerId: manager });
  const LIMIT = 5_000;
  const SCENARIOS: readonly {
    name: string;
    target: number | null;
    run: () => Promise<unknown>;
    plan: () => SQL;
  }[] = [
    {
      name: "the queue, mine or nobody's",
      target: TARGET_MS,
      run: () => reader.today(query('mine_or_none'), manager),
      plan: () => customerWaitingQuery(db, audience('mine_or_none'), LIMIT).getSQL(),
    },
    {
      name: 'the queue, everybody',
      target: TARGET_MS,
      run: () => reader.today(query('all'), manager),
      plan: () => customerWaitingQuery(db, audience('all'), LIMIT).getSQL(),
    },
    {
      name: 'handed over, everybody',
      target: null,
      run: () => handedOverQuery(db, audience('all'), LIMIT),
      plan: () => handedOverQuery(db, audience('all'), LIMIT).getSQL(),
    },
    {
      name: 'stuck deals, everybody',
      target: null,
      run: () => dealStuckQuery(db, audience('all'), LIMIT, { early: 5, late: 2 }),
      plan: () => dealStuckQuery(db, audience('all'), LIMIT, { early: 5, late: 2 }).getSQL(),
    },
    {
      name: 'payments, everybody',
      target: null,
      run: () => paymentDueQuery(db, audience('all'), LIMIT, 2),
      plan: () => paymentDueQuery(db, audience('all'), LIMIT, 2).getSQL(),
    },
  ];

  it('reads the queue quickly', async () => {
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

- [ ] **Step 2: Измерить**

Run: `TODAY_MEASURE=/private/tmp/claude-501/-Users-gulbadam-Desktop-Own-untitled-folder/e1487d4b-3c0b-4744-97bd-d337ad971895/scratchpad/today-plans.txt pnpm vitest run apps/api/test/today-speed.int-spec.ts`

Expected: PASS, цели выполнены. Настоящий вывод: `Test Files  1 passed (1)`, `Tests  1 passed (1)`; цель 100 мс выполнена. Числа итоговой проверки, с `FailedReplySource`, `load` 3,5–3,8 (медиана трёх чтений, мс; три запуска, «мои и ничьи» / «все»): 85,8 / 62,1; 66,8 / 61,2; 67,8 / 84,5; медианы трёх запусков — 67,8 и 62,1 мс. Набор с 1 500 неудачными ответами, `load` 2,4–2,7: 80,9 / 82,7 / 68,3 («мои и ничьи») и 60,8 / 64,2 / 65,5 («все»). Замер на четырёх источниках, `load` 4,3, источники по отдельности: `handed_over` 41,9, `deal_stuck` 29,0, `payment_due` 12,7. В `EXPLAIN (ANALYZE, BUFFERS)` `customer_waiting` — `Bitmap Heap Scan`, `BitmapOr` по `conversations_attention_idx` и `conversations_waiting_idx`, сделка клиента — `Index Scan using deals_customer_id_idx`, `Execution Time` около 13 мс. `handed_over` — `Seq Scan on messages` (план выбирает 2 000 сообщений менеджеров из 62 000 хешем; при большем `messages` планировщик перейдёт на `messages_conversation_id_occurred_at_idx`), затем `Hash Right Anti Join`. `payment_due` — `Index Scan using deals_open_customer_key` (партиальный индекс открытых). Прогон при исправлениях построчной проверки ничего не доказывает: два запуска подряд на занятой машине (`load` 73–107), медиана трёх чтений без `FailedReplySource` «мои и ничьи» 135,9 и «все» 125,6 мс, с ним 140,3 и 135,0 мс; разница (+4,4 и +9,4 мс) — в пределах разброса, цель проверена числами итоговой проверки выше.

- [ ] **Step 3: Коммит**

```bash
git add apps/api/test/today-speed.int-spec.ts docs/superpowers/plans/2026-11-09-stage-8/07-today.md
git commit -m "test(crm): the speed of the queue «Сегодня» on the volume of section 12

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---
### Task 4: Экран «Сегодня», подписки, карточка сделки

**Files:**
- Create: `apps/admin/src/api/today.ts`, `apps/admin/src/today/today-text.ts`, `apps/admin/src/today/today-text.spec.ts`, `apps/admin/src/today/use-today.ts`, `apps/admin/src/pages/today-page.tsx`, `apps/admin/src/pages/today-page.spec.tsx`, `apps/admin/src/realtime/realtime-today.spec.tsx`, `apps/admin/src/test/today.ts`
- Modify: `apps/admin/src/deals/deals-keys.ts`, `apps/admin/src/realtime/use-realtime.ts`, `apps/admin/src/pages/home-page.tsx`, `apps/admin/src/pages/deals-page.spec.tsx`, `apps/admin/src/pages/pages.spec.tsx` и `apps/admin/src/alerts/channel-alerts.spec.tsx` (проверки главной ждут `GET /today`), `apps/admin/src/i18n/ru.ts`, `apps/admin/src/i18n/ru-deals.ts`

- [ ] **Step 1: Написать падающие тесты**

Создайте `apps/admin/src/test/today.ts`:

```ts
import { TODAY_KINDS, type TodayItem, type TodayResponse } from '@amin/contracts';
import { AT, conversation, customer } from './conversations.js';
import type { FetchMock } from './fetch-mock.js';

/** The deal of the items, the same as `DEAL` of the deals' test data. */
const DEAL_ID = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7a01';

/** A case of the queue as the API gives it. */
export const todayItem = (overrides: Partial<TodayItem> = {}): TodayItem => ({
  kind: 'customer_waiting',
  since: AT,
  dealId: DEAL_ID,
  conversationId: conversation().id,
  customer: customer(),
  channel: 'whatsapp',
  stage: 'lead',
  assignedManager: null,
  attention: null,
  paymentDueOn: null,
  ...overrides,
});

/** The answer of `GET /today` for these cases. */
export function todayOf(items: TodayItem[], total = items.length): TodayResponse {
  const counts = Object.fromEntries(
    TODAY_KINDS.map((kind) => [kind, items.filter((item) => item.kind === kind).length]),
  ) as TodayResponse['counts'];
  return { items, counts, total };
}

export function withToday(api: FetchMock, items: TodayItem[] = [todayItem()]): void {
  api.on('GET', '/today', { status: 200, body: todayOf(items) });
}

export const todayCalls = (api: FetchMock) =>
  api.calls().filter((call) => call.route === 'GET /api/today');
```

Создайте `apps/admin/src/today/today-text.spec.ts`:

```ts
import type { TFunction } from 'i18next';
import { beforeAll, describe, expect, it } from 'vitest';
import { createI18n } from '../i18n/i18n.js';
import { deals } from '../i18n/ru-deals.js';
import { todayItem } from '../test/today.js';
import { DEALS_NS } from '../deals/deals-i18n.js';
import { elapsedText, reasonText } from './today-text.js';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const NOW = Date.parse('2026-11-10T12:00:00Z');
const at = (ms: number) => new Date(NOW - ms).toISOString();

describe('the words of the queue', () => {
  const i18n = createI18n();
  let t: TFunction<'deals'>;
  let common: TFunction;

  beforeAll(() => {
    i18n.addResourceBundle('ru', DEALS_NS, deals);
    t = i18n.getFixedT<'deals'>('ru', DEALS_NS);
    common = i18n.getFixedT('ru');
  });

  it('counts minutes, hours and days', () => {
    expect(elapsedText(at(30_000), NOW, t)).toBe('меньше минуты');
    expect(elapsedText(at(12 * MINUTE), NOW, t)).toBe('12 мин');
    expect(elapsedText(at(3 * HOUR), NOW, t)).toBe('3 ч');
    expect(elapsedText(at(DAY), NOW, t)).toBe('1 день');
    expect(elapsedText(at(3 * DAY), NOW, t)).toBe('3 дня');
    expect(elapsedText(at(5 * DAY), NOW, t)).toBe('5 дней');
    expect(elapsedText(at(11 * DAY), NOW, t)).toBe('11 дней');
    expect(elapsedText(at(21 * DAY), NOW, t)).toBe('21 день');
  });

  it('says a customer waits', () => {
    expect(reasonText(todayItem({ since: at(12 * MINUTE) }), NOW, t, common)).toBe(
      'Ждёт ответа 12 мин',
    );
  });

  it('says why the AI could not answer', () => {
    expect(
      reasonText(todayItem({ since: at(12 * MINUTE), attention: 'ai_failed' }), NOW, t, common),
    ).toBe('Ждёт менеджера: AI не смог ответить, 12 мин');
  });

  it('says a conversation was handed over', () => {
    expect(reasonText(todayItem({ kind: 'handed_over', since: at(HOUR) }), NOW, t, common)).toBe(
      'AI передал, никто не взял: 1 ч',
    );
  });

  it('says a deal stands', () => {
    expect(reasonText(todayItem({ kind: 'deal_stuck', since: at(3 * DAY) }), NOW, t, common)).toBe(
      'Нет движения 3 дня',
    );
  });

  describe('of a payment', () => {
    const due = (paymentDueOn: string | null, since = at(3 * DAY)) =>
      reasonText(todayItem({ kind: 'payment_due', since, paymentDueOn }), NOW, t, common);

    it('counts the days of Bishkek, not of the computer', () => {
      expect(due('2026-11-10')).toBe('Срок оплаты сегодня');
      expect(due('2026-11-11')).toBe('Срок оплаты завтра');
      expect(due('2026-11-12')).toBe('Срок оплаты через 2 дня');
      expect(due('2026-11-09')).toBe('Оплата просрочена на 1 день');
      expect(due('2026-11-05')).toBe('Оплата просрочена на 5 дней');
    });

    it('counts it after midnight of Bishkek, still before the midnight of UTC', () => {
      const lateEvening = Date.parse('2026-11-10T20:00:00Z');
      expect(
        reasonText(
          todayItem({ kind: 'payment_due', paymentDueOn: '2026-11-11' }),
          lateEvening,
          t,
          common,
        ),
      ).toBe('Срок оплаты сегодня');
    });

    it('says a booking has no date', () => {
      expect(due(null)).toBe('Бронь без срока оплаты 3 дня');
    });
  });
});
```

Создайте `apps/admin/src/pages/today-page.spec.tsx`:

```tsx
import { screen, waitFor, within } from '@testing-library/react';
import { beforeAll, describe, expect, it } from 'vitest';
import { STAFF, conversation, customer, signedIn } from '../test/conversations.js';
import { DEAL, addressNow, dealCard, renderAt, withDrawer } from '../test/deals.js';
import type { MockResponse } from '../test/fetch-mock.js';
import { todayCalls, todayItem, todayOf, withToday } from '../test/today.js';

const since = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();
const queue = () => screen.findByRole('list', { name: 'Дела на сегодня' });

describe('the screen «Сегодня»', () => {
  /** The section's file is loaded here: under load the first test would wait for it over 1 s. */
  beforeAll(() => import('./today-page.js'));

  it('shows a case: the customer, the reason, the stage, who holds it', async () => {
    const api = signedIn(STAFF);
    withToday(api, [
      todayItem({
        since: since(12),
        customer: customer({ name: 'Айгуль' }),
        channel: 'instagram',
        assignedManager: { id: STAFF.id, name: 'Анна' },
      }),
    ]);

    renderAt('/');

    const row = await within(await queue()).findByRole('button', { name: /Айгуль/ });
    expect(row).toHaveTextContent('Ждёт ответа 12 мин');
    expect(row).toHaveTextContent('Заявка');
    expect(row).toHaveTextContent('Instagram');
    expect(row).toHaveTextContent('Анна');
    expect(screen.getByRole('heading', { name: 'Сегодня' })).toBeInTheDocument();
  });

  it('shows the greeting and a loader, not an empty page, while the queue is read', async () => {
    const api = signedIn(STAFF);
    let release: (response: MockResponse) => void = () => undefined;
    api.on(
      'GET',
      '/today',
      () =>
        new Promise<MockResponse>((resolve) => {
          release = resolve;
        }),
    );

    renderAt('/');

    expect(
      await screen.findByRole('heading', { name: `Здравствуйте, ${STAFF.name}` }),
    ).toBeInTheDocument();
    await waitFor(() => expect(todayCalls(api)).toHaveLength(1));
    expect(screen.getAllByLabelText('Загрузка…').length).toBeGreaterThan(0);
    expect(screen.queryByText('Дел нет', { exact: false })).not.toBeInTheDocument();

    release({ status: 200, body: todayOf([]) });

    expect(await screen.findByText('Дел нет', { exact: false })).toBeInTheDocument();
  });

  it('counts the cases above the list, by kind', async () => {
    const api = signedIn(STAFF);
    withToday(api, [
      todayItem({ conversationId: conversation().id }),
      todayItem({ kind: 'deal_stuck', dealId: DEAL }),
    ]);

    renderAt('/');

    const counts = await screen.findByLabelText('Дела по видам');
    expect(counts).toHaveTextContent('Клиент ждёт: 1');
    expect(counts).toHaveTextContent('Передан менеджеру: 0');
    expect(counts).toHaveTextContent('Застряли: 1');
    expect(counts).toHaveTextContent('Оплата брони: 0');
  });

  it('says only the first cases are shown when there are more', async () => {
    const api = signedIn(STAFF);
    api.on('GET', '/today', { status: 200, body: todayOf([todayItem()], 240) });

    renderAt('/');

    expect(await screen.findByText('Показаны первые 1 из 240')).toBeInTheDocument();
  });

  it('opens the card of the deal beside the list, and closes it', async () => {
    const api = signedIn(STAFF);
    withDrawer(api, dealCard());
    withToday(api, [todayItem()]);
    const { user } = renderAt('/');

    await user.click(await within(await queue()).findByRole('button', { name: /Айгуль/ }));

    const panel = await screen.findByRole('dialog');
    expect(addressNow().get('deal')).toBe(DEAL);
    await within(panel).findByText('Заявки', { exact: false });
    expect(await queue()).toBeInTheDocument();

    await user.click(within(panel).getByRole('button', { name: 'Закрыть карточку' }));

    await waitFor(() => expect(addressNow().get('deal')).toBeNull());
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('opens the card by the address', async () => {
    const api = signedIn(STAFF);
    withDrawer(api, dealCard());
    withToday(api, []);

    renderAt(`/?deal=${DEAL}`);

    expect(await screen.findByRole('dialog')).toBeInTheDocument();
  });

  it('leads a case without a deal to its conversation', async () => {
    const api = signedIn(STAFF);
    withToday(api, [todayItem({ dealId: null, stage: null })]);

    renderAt('/');

    const row = await within(await queue()).findByRole('link', { name: /Айгуль/ });
    expect(row).toHaveAttribute('href', `/conversations/${conversation().id}`);
    expect(row).toHaveTextContent('Сделки ещё нет');
  });

  it("asks for a manager's own and nobody's first, and for everybody by the switch", async () => {
    const api = signedIn(STAFF);
    withToday(api);
    const { user } = renderAt('/');

    await queue();
    expect(new URLSearchParams(todayCalls(api)[0]?.search).get('scope')).toBe('mine_or_none');
    expect(addressNow().has('scope')).toBe(false);

    await user.click(screen.getByRole('radio', { name: 'Все' }));

    await waitFor(() =>
      expect(new URLSearchParams(todayCalls(api).at(-1)?.search).get('scope')).toBe('all'),
    );
    expect(addressNow().get('scope')).toBe('all');
  });

  it('keeps the scope of the address, and the deal when the scope changes', async () => {
    const api = signedIn(STAFF);
    withDrawer(api, dealCard());
    withToday(api);
    const { user } = renderAt(`/?scope=all&deal=${DEAL}`);

    await screen.findByRole('dialog');
    expect(new URLSearchParams(todayCalls(api)[0]?.search).get('scope')).toBe('all');

    await user.click(screen.getByRole('radio', { name: 'Мои и ничьи', hidden: true }));

    await waitFor(() => expect(addressNow().has('scope')).toBe(false));
    expect(addressNow().get('deal')).toBe(DEAL);
  });

  it('says what went wrong and reads again', async () => {
    const api = signedIn(STAFF);
    let fail = true;
    api.on('GET', '/today', () =>
      fail
        ? {
            status: 500,
            body: { statusCode: 500, code: 'INTERNAL_ERROR', message: 'broken' },
          }
        : { status: 200, body: todayOf([]) },
    );
    const { user } = renderAt('/');

    await screen.findByRole('alert');
    fail = false;
    await user.click(screen.getByRole('button', { name: 'Повторить' }));

    expect(await screen.findByText('Дел нет', { exact: false })).toBeInTheDocument();
  });
});
```

Создайте `apps/admin/src/realtime/realtime-today.spec.tsx`:

```tsx
import { screen, waitFor } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { conversation, signedIn, STAFF } from '../test/conversations.js';
import { DEAL, renderAt, withDeals } from '../test/deals.js';
import type { FetchMock } from '../test/fetch-mock.js';
import { todayCalls, withToday } from '../test/today.js';

/** A WebSocket the test drives: it opens and delivers when told. */
class FakeSocket {
  static instances: FakeSocket[] = [];
  onopen: ((event: Event) => void) | null = null;
  onmessage: ((event: MessageEvent) => void) | null = null;
  onclose: ((event: CloseEvent) => void) | null = null;
  onerror: ((event: Event) => void) | null = null;

  constructor(readonly url: string) {
    FakeSocket.instances.push(this);
  }

  close(): void {}

  send(): void {}

  open(): void {
    this.onopen?.(new Event('open'));
  }

  deliver(data: unknown): void {
    this.onmessage?.({ data: JSON.stringify(data) } as MessageEvent);
  }
}

const latest = () => FakeSocket.instances.at(-1)!;
const CUSTOMER = conversation().customer.id;
const CONVERSATION = conversation().id;
const LEAD = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7b01';
const DEAL_EVENT = { type: 'deal.updated', dealId: DEAL, customerId: CUSTOMER };

async function opened(api: FetchMock): Promise<void> {
  withToday(api);
  renderAt('/');
  await screen.findByRole('list', { name: 'Дела на сегодня' });
  await waitFor(() => expect(FakeSocket.instances).toHaveLength(1));
  latest().open();
}

/** The queue in the live updates: an event, read at most once in three seconds (stage 8, part 7). */
describe('the live updates of «Сегодня»', () => {
  beforeAll(() => import('../pages/today-page.js'));

  beforeEach(() => {
    FakeSocket.instances = [];
    vi.stubGlobal('WebSocket', FakeSocket);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it.each([
    DEAL_EVENT,
    { type: 'deal.created', dealId: DEAL, customerId: CUSTOMER },
    { type: 'conversation.updated', conversationId: CONVERSATION },
    { type: 'conversation.handoff', conversationId: CONVERSATION, reason: 'lead' },
    { type: 'lead.created', leadId: LEAD, conversationId: CONVERSATION },
    { type: 'lead.updated', leadId: LEAD, conversationId: CONVERSATION },
    { type: 'message.status', conversationId: CONVERSATION, messageId: LEAD, author: 'manager' },
  ])('reads again on $type', async (event) => {
    const api = signedIn(STAFF);
    await opened(api);
    const reads = todayCalls(api).length;

    latest().deliver(event);

    await waitFor(() => expect(todayCalls(api)).toHaveLength(reads + 1));
  });

  it('reads again after a gap', async () => {
    const api = signedIn(STAFF);
    await opened(api);
    const reads = todayCalls(api).length;

    latest().deliver({ type: 'resync' });

    await waitFor(() => expect(todayCalls(api)).toHaveLength(reads + 1));
  });

  it('reads once for a burst, and no more than once in three seconds for a stream', async () => {
    const api = signedIn(STAFF);
    await opened(api);
    const reads = todayCalls(api).length;

    for (let i = 0; i < 20; i += 1) latest().deliver(DEAL_EVENT);
    await waitFor(() => expect(todayCalls(api)).toHaveLength(reads + 1));

    for (let i = 0; i < 5; i += 1) {
      latest().deliver(DEAL_EVENT);
      await new Promise((resolve) => setTimeout(resolve, 200));
    }
    expect(todayCalls(api)).toHaveLength(reads + 1);

    await waitFor(() => expect(todayCalls(api)).toHaveLength(reads + 2), { timeout: 4_000 });
  }, 10_000);

  it('asks nothing when the queue is not on screen', async () => {
    const api = signedIn(STAFF);
    withDeals(api);
    renderAt('/deals');
    await screen.findByRole('table', { name: 'Сделки' });
    await waitFor(() => expect(FakeSocket.instances).toHaveLength(1));
    latest().open();

    latest().deliver(DEAL_EVENT);
    await new Promise((resolve) => setTimeout(resolve, 300));

    expect(todayCalls(api)).toHaveLength(0);
  });
});
```

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `pnpm vitest run apps/admin/src/today/today-text.spec.ts apps/admin/src/pages/today-page.spec.tsx apps/admin/src/realtime/realtime-today.spec.tsx`

Expected: FAIL — файлов очереди ещё нет. Настоящий вывод: `Test Files  3 failed (3)`, `Tests  no tests`.

- [ ] **Step 3: Запрос, тексты и экран**

Создайте `apps/admin/src/api/today.ts`:

```ts
import { type TodayResponse, TodayResponseSchema, type TodayScope } from '@amin/contracts';
import { apiRequest } from './client.js';

/** The queue «Сегодня» of the manager asking. */
export function getToday(scope: TodayScope, signal?: AbortSignal): Promise<TodayResponse> {
  return apiRequest(`/today?scope=${scope}`, { schema: TodayResponseSchema, signal });
}
```

Создайте `apps/admin/src/today/use-today.ts`:

```ts
import type { TodayScope } from '@amin/contracts';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { getToday } from '../api/today.js';
import { todayKey } from '../deals/deals-keys.js';

/** A case can appear with no event at all: a deal stands long enough, a due date comes. */
const TODAY_REFRESH_MS = 60_000;

/** The queue; the old rows stay on screen while another scope loads. */
export function useToday(scope: TodayScope) {
  return useQuery({
    queryKey: [...todayKey(), scope],
    queryFn: ({ signal }) => getToday(scope, signal),
    placeholderData: keepPreviousData,
    refetchInterval: TODAY_REFRESH_MS,
  });
}
```

Создайте `apps/admin/src/today/today-text.ts`:

```ts
import type { TodayItem } from '@amin/contracts';
import type { TFunction } from 'i18next';
import { TIME_ZONE } from '../format.js';

const MINUTE = 60_000;
const DAY = 86_400_000;

/** A time as «12 мин», «3 ч», «2 дня». */
export function elapsedText(since: string, now: number, t: TFunction<'deals'>): string {
  const minutes = Math.max(0, Math.floor((now - Date.parse(since)) / MINUTE));
  if (minutes < 1) return t('today.time.now');
  if (minutes < 60) return t('today.time.minutes', { count: minutes });
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return t('today.time.hours', { count: hours });
  return t('today.time.days', { count: Math.floor(hours / 24) });
}

const dayInBishkek = new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE });

/** Whole days from today to the due date, in Bishkek; below zero — overdue. */
function daysUntil(dueOn: string, now: number): number {
  return Math.round((Date.parse(dueOn) - Date.parse(dayInBishkek.format(now))) / DAY);
}

function paymentReason(item: TodayItem, now: number, t: TFunction<'deals'>): string {
  if (item.paymentDueOn === null) {
    return t('today.reasons.noDueDate', { time: elapsedText(item.since, now, t) });
  }
  const days = daysUntil(item.paymentDueOn, now);
  if (days === 0) return t('today.reasons.dueToday');
  if (days === 1) return t('today.reasons.dueTomorrow');
  const within = t('today.time.days', { count: Math.abs(days) });
  return days < 0
    ? t('today.reasons.overdue', { days: within })
    : t('today.reasons.dueIn', { days: within });
}

/** Why a case is in the queue, in words. */
export function reasonText(
  item: TodayItem,
  now: number,
  t: TFunction<'deals'>,
  common: TFunction,
): string {
  const time = elapsedText(item.since, now, t);
  switch (item.kind) {
    case 'customer_waiting':
      return item.attention === null
        ? t('today.reasons.waiting', { time })
        : `${common(`conversations.attention.${item.attention}`)}, ${time}`;
    case 'handed_over':
      return t('today.reasons.handedOver', { time });
    case 'deal_stuck':
      return t('today.reasons.stuck', { time });
    case 'payment_due':
      return paymentReason(item, now, t);
  }
}
```

Создайте `apps/admin/src/pages/today-page.tsx`:

```tsx
import { type TodayItem, TODAY_KINDS, type TodayScope } from '@amin/contracts';
import {
  Alert,
  Badge,
  Button,
  Center,
  Group,
  Loader,
  Paper,
  SegmentedControl,
  Stack,
  Text,
  Title,
  UnstyledButton,
} from '@mantine/core';
import { Suspense, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { errorMessage } from '../api/error-message.js';
import { customerTitle } from '../conversations/conversation-text.js';
import { STAGE_COLOR } from '../deals/deal-text.js';
import { useDealsTranslation } from '../deals/deals-i18n.js';
import { lazySection } from '../layout/section-boundary.js';
import { reasonText } from '../today/today-text.js';
import { useToday } from '../today/use-today.js';

/** The card is heavy (the conversation with it) and most of a day nobody opens it: a file of its own. */
const DealDrawer = lazySection(() =>
  import('../deals/deal-drawer.js').then((module) => module.DealDrawer),
);

function TodayRow({
  item,
  selected,
  now,
  onSelect,
}: {
  item: TodayItem;
  selected: boolean;
  now: number;
  onSelect: (id: string) => void;
}) {
  const { t, common } = useDealsTranslation();
  const body = (
    <Group justify="space-between" wrap="wrap" gap="xs">
      <Stack gap={0} style={{ minWidth: 0, flex: '1 1 16rem' }}>
        <Text fw={600} style={{ overflowWrap: 'anywhere' }}>
          {customerTitle(item.customer, common)}
        </Text>
        <Text size="sm" c="dimmed">
          {reasonText(item, now, t, common)}
        </Text>
      </Stack>
      <Group gap="xs" wrap="wrap">
        {item.stage === null ? (
          <Text size="sm" c="dimmed">
            {t('today.noDeal')}
          </Text>
        ) : (
          <Badge
            variant="light"
            color={STAGE_COLOR[item.stage]}
            styles={{ label: { overflow: 'visible' } }}
          >
            {t(`stages.${item.stage}`)}
          </Badge>
        )}
        <Text size="sm" c="dimmed">
          {common(`conversations.channels.${item.channel}`)}
        </Text>
        <Text size="sm">{item.assignedManager?.name ?? t('nobody')}</Text>
      </Group>
    </Group>
  );
  const dealId = item.dealId;
  return (
    <Paper
      withBorder
      p="sm"
      role="listitem"
      bg={selected ? 'var(--mantine-primary-color-light)' : undefined}
      data-selected={selected || undefined}
    >
      {dealId === null ? (
        <UnstyledButton
          component={Link}
          to={`/conversations/${item.conversationId}`}
          display="block"
          w="100%"
        >
          {body}
        </UnstyledButton>
      ) : (
        <UnstyledButton w="100%" onClick={() => onSelect(dealId)}>
          {body}
        </UnstyledButton>
      )}
    </Paper>
  );
}

/**
 * «Сегодня» (stage 8, part 7; the spec of the CRM, sections 6 and 8.2): the queue of cases of a
 * manager, from the top down. `?scope=all` — everybody's; `?deal=<id>` — the card of a deal beside
 * the list, as on «Сделки». A case without a deal leads to its conversation. Loaded on first visit
 * (home-page.tsx); the card is another file, loaded when it is first opened.
 */
export function TodayPage() {
  const { t, common } = useDealsTranslation();
  const [params, setParams] = useSearchParams();
  const scope: TodayScope = params.get('scope') === 'all' ? 'all' : 'mine_or_none';
  const dealParam = params.get('deal');
  const selected = dealParam === '' ? null : dealParam;
  const today = useToday(scope);
  // While another scope loads, `dataUpdatedAt` is 0.
  const [readAt, setReadAt] = useState(today.dataUpdatedAt);
  if (today.dataUpdatedAt !== 0 && today.dataUpdatedAt !== readAt) setReadAt(today.dataUpdatedAt);
  // The card's file is asked for the first time a deal is chosen; then it stays, closes and opens.
  const [drawerWanted, setDrawerWanted] = useState(selected !== null);
  if (selected !== null && !drawerWanted) setDrawerWanted(true);

  const write = (change: (next: URLSearchParams) => void, replace: boolean) => {
    const next = new URLSearchParams(params);
    change(next);
    setParams(next, { replace });
  };
  const chooseScope = (value: string) =>
    write((next) => {
      if (value === 'all') next.set('scope', 'all');
      else next.delete('scope');
    }, true);
  const select = (id: string | null) =>
    write((next) => {
      if (id === null) next.delete('deal');
      else next.set('deal', id);
    }, false);

  let queue;
  if (today.data === undefined && !today.isError) {
    queue = (
      <Center py="md">
        <Loader aria-label={common('app.loading')} />
      </Center>
    );
  } else if (today.data === undefined) {
    queue = (
      <Stack align="flex-start">
        <Alert color="red" role="alert">
          {errorMessage(today.error, common)}
        </Alert>
        <Button onClick={() => void today.refetch()}>{common('errors.retry')}</Button>
      </Stack>
    );
  } else {
    const data = today.data;
    queue = (
      <Stack gap="sm">
        <Group gap="xs" aria-label={t('today.counts')} role="group">
          {TODAY_KINDS.map((kind) => (
            <Badge key={kind} variant="light" size="lg" styles={{ label: { overflow: 'visible' } }}>
              {t('today.count', { kind: t(`today.kinds.${kind}`), value: data.counts[kind] })}
            </Badge>
          ))}
        </Group>
        {data.items.length === 0 ? (
          <Text c="dimmed">{t('today.empty')}</Text>
        ) : (
          <Stack
            gap="xs"
            role="list"
            aria-label={t('today.list')}
            aria-busy={today.isPlaceholderData}
            opacity={today.isPlaceholderData ? 0.6 : undefined}
          >
            {data.items.map((item) => (
              <TodayRow
                key={item.dealId ?? item.conversationId}
                item={item}
                selected={item.dealId !== null && item.dealId === selected}
                now={readAt}
                onSelect={select}
              />
            ))}
          </Stack>
        )}
        {data.total > data.items.length && (
          <Text size="sm" c="dimmed">
            {t('today.more', { shown: data.items.length, total: data.total })}
          </Text>
        )}
      </Stack>
    );
  }

  return (
    <Stack>
      <Group justify="space-between" wrap="wrap">
        <Title order={3}>{t('today.title')}</Title>
        <SegmentedControl
          aria-label={t('today.scope')}
          value={scope}
          onChange={chooseScope}
          data={[
            { value: 'mine_or_none', label: t('today.scopes.mine_or_none') },
            { value: 'all', label: t('today.scopes.all') },
          ]}
        />
      </Group>
      {queue}
      {drawerWanted && (
        <Suspense fallback={null}>
          <DealDrawer id={selected} onClose={() => select(null)} />
        </Suspense>
      )}
    </Stack>
  );
}
```

Замените содержимое `apps/admin/src/pages/home-page.tsx`:

```tsx
import { Center, Loader, Stack, Title } from '@mantine/core';
import { Suspense } from 'react';
import { useTranslation } from 'react-i18next';
import { useCurrentManager } from '../auth/session.js';
import { lazySection } from '../layout/section-boundary.js';

const TodayPage = lazySection(() => import('./today-page.js').then((module) => module.TodayPage));

/**
 * The first page after signing in: the greeting at once, the queue «Сегодня» (stage 8, part 7)
 * under it. The queue is a file of its own: the main file does not grow with it, and the page is
 * not empty while it loads. A file that failed to load is the affair of the boundary of the frame.
 */
export function HomePage() {
  const { t } = useTranslation();
  const me = useCurrentManager();
  return (
    <Stack>
      <Title order={2}>{t('home.greeting', { name: me.data?.name ?? '' })}</Title>
      <Suspense
        fallback={
          <Center py="md">
            <Loader aria-label={t('app.loading')} />
          </Center>
        }
      >
        <TodayPage />
      </Suspense>
    </Stack>
  );
}
```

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

edit('apps/admin/src/i18n/ru.ts', [
    ("    home: 'Главная',\n", "    home: 'Сегодня',\n"),
])
edit('apps/admin/src/i18n/ru-deals.ts', [
    ("  // By the stage of a deal (DEAL_ALL_STAGES, @amin/contracts).\n  stages: {\n",
     """  // The queue of cases of a manager (stage 8, part 7), on the same namespace.
  today: {
    title: 'Сегодня',
    list: 'Дела на сегодня',
    empty: 'Дел нет. Новые появятся сами.',
    noDeal: 'Сделки ещё нет',
    scope: 'Чьи дела показывать',
    scopes: {
      mine_or_none: 'Мои и ничьи',
      all: 'Все',
    },
    counts: 'Дела по видам',
    count: '{{kind}}: {{value}}',
    more: 'Показаны первые {{shown}} из {{total}}',
    // By the kind of a case (TODAY_KINDS, @amin/contracts).
    kinds: {
      customer_waiting: 'Клиент ждёт',
      handed_over: 'Передан менеджеру',
      deal_stuck: 'Застряли',
      payment_due: 'Оплата брони',
    },
    reasons: {
      waiting: 'Ждёт ответа {{time}}',
      handedOver: 'AI передал, никто не взял: {{time}}',
      stuck: 'Нет движения {{time}}',
      noDueDate: 'Бронь без срока оплаты {{time}}',
      dueToday: 'Срок оплаты сегодня',
      dueTomorrow: 'Срок оплаты завтра',
      dueIn: 'Срок оплаты через {{days}}',
      overdue: 'Оплата просрочена на {{days}}',
    },
    time: {
      now: 'меньше минуты',
      minutes: '{{count}} мин',
      hours: '{{count}} ч',
      days_one: '{{count}} день',
      days_few: '{{count}} дня',
      days_many: '{{count}} дней',
      days_other: '{{count}} дня',
    },
  },
  // By the stage of a deal (DEAL_ALL_STAGES, @amin/contracts).
  stages: {
"""),
])
edit('apps/admin/src/deals/deals-keys.ts', [
    ("export const dealCardKey = (id: string) => [...dealCardsKey(), id] as const;\n",
     "export const dealCardKey = (id: string) => [...dealCardsKey(), id] as const;\n/** The queue «Сегодня» (stage 8, part 7): under DEALS_KEY, so `resync` reads it again too. */\nexport const todayKey = () => [...DEALS_KEY, 'today'] as const;\n"),
])
edit('apps/admin/src/pages/pages.spec.tsx', [
    ("import { MANAGER, renderApp, UNAUTHORIZED } from '../test/render-app.js';\n",
     "import { MANAGER, renderApp, UNAUTHORIZED } from '../test/render-app.js';\nimport { withToday } from '../test/today.js';\n"),
    ("      api.on('GET', '/auth/me', { status: 200, body: MANAGER });\n      const { queryClient } = renderApp('/');\n      expect(\n        await screen.findByRole('heading', { name: 'Здравствуйте, Анна' }),\n",
     "      api.on('GET', '/auth/me', { status: 200, body: MANAGER });\n      withToday(api, []);\n      const { queryClient } = renderApp('/');\n      expect(\n        await screen.findByRole('heading', { name: 'Здравствуйте, Анна' }),\n"),
    ("      api.on('POST', '/auth/logout', { status: 503, text: 'Service Unavailable' });\n      const { user } = renderApp('/');\n",
     "      api.on('POST', '/auth/logout', { status: 503, text: 'Service Unavailable' });\n      withToday(api, []);\n      const { user } = renderApp('/');\n"),
])
edit('apps/admin/src/alerts/channel-alerts.spec.tsx', [
    ("import { MANAGER, renderApp } from '../test/render-app.js';\n",
     "import { MANAGER, renderApp } from '../test/render-app.js';\nimport { withToday } from '../test/today.js';\n"),
    ("    const api = signedIn(STAFF, { alerts: [], heldMessages: 0 });\n    renderApp('/');\n\n    await waitFor(() =>\n      expect(api.calls().some((call) => call.route === 'GET /api/alerts')).toBe(true),\n    );\n    expect(screen.queryByText(/WhatsApp/)).not.toBeInTheDocument();\n",
     "    const api = signedIn(STAFF, { alerts: [], heldMessages: 0 });\n    withToday(api, []);\n    renderApp('/');\n\n    await waitFor(() =>\n      expect(api.calls().some((call) => call.route === 'GET /api/alerts')).toBe(true),\n    );\n    expect(screen.queryByText(/WhatsApp/)).not.toBeInTheDocument();\n"),
    ("      body: { statusCode: 500, code: 'INTERNAL_ERROR', message: 'Internal server error' },\n    });\n    renderApp('/');\n\n    expect(await screen.findAllByText(/Анна/)).not.toHaveLength(0);\n",
     "      body: { statusCode: 500, code: 'INTERNAL_ERROR', message: 'Internal server error' },\n    });\n    withToday(failing, []);\n    renderApp('/');\n\n    expect(await screen.findAllByText(/Анна/)).not.toHaveLength(0);\n"),
])
edit('apps/admin/src/pages/deals-page.spec.tsx', [
    ("      'Главная',\n      'Сделки',\n", "      'Сегодня',\n      'Сделки',\n"),
])
print('edited')
PY
```

Expected: `edited`.

- [ ] **Step 4: Подписки**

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

edit('apps/admin/src/realtime/use-realtime.ts', [
    ("  dealCountsKey,\n  dealListsKey,\n} from '../deals/deals-keys.js';\n",
     "  dealCountsKey,\n  dealListsKey,\n  todayKey,\n} from '../deals/deals-keys.js';\n"),
    ("const DEAL_LISTS = JSON.stringify(dealListsKey());\n",
     "const DEAL_LISTS = JSON.stringify(dealListsKey());\n"
     "\n"
     "/**\n"
     " * The queue «Сегодня» is read at most this often. `deal.sweep` moves deals one by one for up to\n"
     " * 45 s: each move is an event, and each window of 200 ms would ask again; and so would a busy\n"
     " * minute of messages. Three seconds are still quite fresh for a list worked from the top down.\n"
     " */\n"
     "const TODAY_GAP_MS = 3_000;\n"
     "const TODAY = JSON.stringify(todayKey());\n"),
    ("  let timer: ReturnType<typeof setTimeout> | undefined;\n  const add = (queryKey: readonly unknown[]) => {\n    keys.set(JSON.stringify(queryKey), queryKey);\n    timer ??= setTimeout(flush, BATCH_MS);\n  };\n",
     "  let timer: ReturnType<typeof setTimeout> | undefined;\n"
     "  let todayTimer: ReturnType<typeof setTimeout> | undefined;\n"
     "  let todayReadAt = Number.NEGATIVE_INFINITY;\n"
     "  const readToday = () => {\n"
     "    todayTimer = undefined;\n"
     "    todayReadAt = Date.now();\n"
     "    void client.invalidateQueries({ queryKey: todayKey() });\n"
     "  };\n"
     "  const add = (queryKey: readonly unknown[]) => {\n"
     "    const id = JSON.stringify(queryKey);\n"
     "    if (id === TODAY) {\n"
     "      todayTimer ??= setTimeout(\n"
     "        readToday,\n"
     "        Math.max(BATCH_MS, todayReadAt + TODAY_GAP_MS - Date.now()),\n"
     "      );\n"
     "      return;\n"
     "    }\n"
     "    keys.set(id, queryKey);\n"
     "    timer ??= setTimeout(flush, BATCH_MS);\n"
     "  };\n"),
    ("  return { add, stop: () => clearTimeout(timer) };\n",
     "  return {\n    add,\n    stop: () => {\n      clearTimeout(timer);\n      clearTimeout(todayTimer);\n    },\n  };\n"),
    ("      add(conversationListsKey());\n      add(conversationKey(event.conversationId));\n      // The alert of an administrator about the AI (AI_TODAY_KEY) is not read on every message:\n",
     "      add(conversationListsKey());\n      add(conversationKey(event.conversationId));\n      add(todayKey());\n      // The alert of an administrator about the AI (AI_TODAY_KEY) is not read on every message:\n"),
    ("    case 'conversation.handoff':\n      add(conversationListsKey());\n      add(conversationKey(event.conversationId));\n      return;\n",
     "    case 'conversation.handoff':\n      add(conversationListsKey());\n      add(conversationKey(event.conversationId));\n      add(todayKey());\n      return;\n"),
    ("      // A lead may change without its deal moving; an open card shows it.\n      add(dealCardsKey());\n      return;\n",
     "      // A lead may change without its deal moving; an open card shows it.\n      add(dealCardsKey());\n      add(todayKey());\n      return;\n"),
    ("    case 'message.created':\n    case 'message.updated':\n    case 'message.status':\n      add(messagesKey(event.conversationId));\n      return;\n",
     "    case 'message.created':\n    case 'message.updated':\n      add(messagesKey(event.conversationId));\n      return;\n    // A reply that did not go brings the customer back to the queue at once.\n    case 'message.status':\n      add(messagesKey(event.conversationId));\n      add(todayKey());\n      return;\n"),
    ("      add(dealCountsKey());\n      add(dealCardKey(event.dealId));\n      return;\n",
     "      add(dealCountsKey());\n      add(dealCardKey(event.dealId));\n      add(todayKey());\n      return;\n"),
])
print('edited')
PY
```

Expected: `edited`.

- [ ] **Step 5: Убедиться, что тесты проходят**

Run: `pnpm --filter @amin/admin typecheck && pnpm vitest run apps/admin/src/today/today-text.spec.ts apps/admin/src/pages/today-page.spec.tsx apps/admin/src/realtime/realtime-today.spec.tsx apps/admin/src/pages/deals-page.spec.tsx apps/admin/src/pages/pages.spec.tsx apps/admin/src/realtime`

Expected: PASS. Настоящий вывод: `Test Files  11 passed (11)`, `Tests  89 passed (89)`; после исправлений итоговой проверки — `Tests  90 passed (90)` (`reads again on message.status` сперва падал: одно чтение вместо двух).

- [ ] **Step 6: Коммит**

```bash
git add apps/admin/src docs/superpowers/plans/2026-11-09-stage-8/07-today.md
git commit -m "feat(admin): the screen «Сегодня»: the queue, the scope, the card of a deal beside it, the live updates

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---
### Task 5: Документы и итоговая сверка

**Files:**
- Modify: `docs/superpowers/specs/2026-11-09-crm-funnel-design.md`, `docs/superpowers/specs/2026-10-05-travel-platform-design.md`, `docs/superpowers/plans/2026-11-09-stage-8/README.md`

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

edit('docs/superpowers/specs/2026-11-09-crm-funnel-design.md', [
    ("| 1 | `customer_waiting` | Диалог `status = 'open'` и: `attention IS NOT NULL` (AI не смог ответить), или",
     "| 1 | `customer_waiting` | Диалог `status = 'open'` и: `attention IS NOT NULL` и `mode = 'ai'` (AI не смог ответить), или"),
    ("- Лимит 200 строк без листания — очередь работают сверху вниз; ниже — «показаны первые 200» и общее число по видам.\n",
     "- Лимит 200 строк без листания — очередь работают сверху вниз; ниже — «показаны первые 200» и общее число по видам.\n"
     "\nУточнения части 7 **[решение автора]**:\n\n"
     "- Дело принадлежит ответственному открытой сделки, если он есть, иначе ответственному диалога. Закрытая сделка своего ответственного делу не даёт.\n"
     "- Область по умолчанию одна для обеих ролей: «Мои и ничьи»; `?scope=all` в адресе.\n"
     "- Источник читает до 5 000 строк (`TODAY_SOURCE_LIMIT`); числа по видам считаются после слияния и верны до этого предела.\n"
     "- Внутри одного приоритета — все виды по времени «с какого момента». При одной сделке выигрывает вид, что раньше в `TODAY_KINDS`: `customer_waiting` важнее `handed_over`.\n"
     "- `handed_over`: `mode_changed_at` пуст — дела нет; сообщение менеджера считается со статусом не `failed` и не `cancelled` и `occurred_at >= mode_changed_at`, чтобы менеджер, написавший с телефона, не становился «передан» сам себе.\n"
     "- `payment_due` не показывает сделку, у которой есть заявка `paid` (случай `reopen` на «Бронь»). Без срока оплаты «с какого времени» — смена стадии. Сутки срока — по Бишкеку.\n"
     "- Дело без сделки: `dealId` пуст, строка ведёт в диалог. Несколько диалогов клиента с открытой сделкой — одна запись.\n"
     "- `customer_waiting`: ответ менеджера или AI со статусом `failed` после последнего сообщения клиента, если больше ничего не ушло, — клиент всё ещё ждёт (`FailedReplySource`, вид тот же) **[решение автора]**.\n"
     "- Метка `attention` делает дело только в режиме `ai`; у диалога менеджера — последнее сообщение клиента.\n"),
    ("Над списком — числа по видам и переключатель области.\n",
     "Над списком — числа по видам и переключатель области.\n"
     "\nУточнения части 7 **[решение автора]**:\n\n"
     "- `/` — приветствие (`home-page.tsx`, основной файл) и под ним очередь, ленивый файл: страница не пуста, пока он грузится. Пункт меню — «Сегодня». Роль `admin` видит тот же экран.\n"
     "- Строка без сделки — ссылка в диалог, с подписью «Сделки ещё нет». Карточка сделки — отдельный ленивый файл, загружается при первом открытии.\n"
     "- Причина словами считается на панели; сутки — по Бишкеку.\n"),
    ("Очередь «Сегодня» перечитывается также при `conversation.updated`, `conversation.handoff`, `lead.*`; `use-realtime` уже объединяет запросы окном 200 мс. Звук и уведомления этап не добавляет (решение этапа 5).\n",
     "Очередь «Сегодня» перечитывается также при `conversation.updated`, `conversation.handoff`, `lead.*`, `message.status`; `use-realtime` уже объединяет запросы окном 200 мс. Для `GET /today` между чтениями — не меньше 3 с (`TODAY_GAP_MS`), иначе `deal.sweep`, двигая сделки по одной, вызывал бы чтение каждые 200 мс; а раз в минуту очередь перечитывается сама — дело может появиться и без события (застряла сделка, настал срок оплаты) **[решение автора]**. Звук и уведомления этап не добавляет (решение этапа 5).\n"),
    ("| 50 | Карточка перечитывается при `deal.*`, `lead.*` и `customer.updated` | 9 |\n",
     "| 50 | Карточка перечитывается при `deal.*`, `lead.*` и `customer.updated` | 9 |\n"
     "| 51 | Чьё дело: ответственный открытой сделки, иначе диалога; закрытая сделка ответственного не даёт | 6 |\n"
     "| 52 | Область по умолчанию одна для обеих ролей; `?scope=all` в адресе | 6 |\n"
     "| 53 | Источник читает до 5 000 строк; числа по видам — после слияния, верны до этого предела | 6 |\n"
     "| 54 | Внутри приоритета — по времени; при одной сделке `customer_waiting` важнее `handed_over` | 6 |\n"
     "| 55 | `handed_over`: только сообщение менеджера, ушедшее клиенту, и `>= mode_changed_at`; пустой `mode_changed_at` — дела нет | 6 |\n"
     "| 56 | `payment_due`: сделка с заявкой `paid` не показывается; без срока — с даты смены стадии; сутки по Бишкеку | 6 |\n"
     "| 57 | Приветствие на `/` остаётся в основном файле, очередь и карточка сделки — ленивые файлы; пункт меню «Сегодня» | 8.1, 8.2 |\n"
     "| 58 | Причина строки считается на панели; строка без сделки — ссылка в диалог с подписью | 8.2 |\n"
     "| 59 | `GET /today` не чаще раза в 3 с на событие и раз в минуту сам | 9 |\n"
     "| 60 | Неушедший ответ (failed) не снимает «клиент ждёт»: и у менеджера, и у AI | 6 |\n"),
])
edit('docs/superpowers/specs/2026-10-05-travel-platform-design.md', [
    ("| Диалоги | Список диалогов WhatsApp и Instagram, переписка, ответ менеджера, «взять» и «вернуть AI», трассировка действий AI |\n",
     "| Сегодня | Главный экран менеджера (этап 8, `/`): очередь дел сверху вниз — клиент ждёт ответа, передан AI, застрявшая сделка, бронь близка к сроку оплаты; числа по видам, переключатель «Мои и ничьи» / «Все», карточка сделки сбоку, `/?deal=<id>` |\n"
     "| Диалоги | Список диалогов WhatsApp и Instagram, переписка, ответ менеджера, «взять» и «вернуть AI», трассировка действий AI |\n"),
    ("| `GET /deals`, `GET /deals/counts`, `GET /deals/:id` | Сделки (этап 8): список с фильтрами, сортировкой и курсором, счётчики по стадиям при тех же фильтрах, карточка |\n",
     "| `GET /today?scope=` | Очередь «Сегодня» (этап 8): `items` (первые 200), `counts` по видам, `total`; `scope` — `mine_or_none` (по умолчанию) или `all` |\n"
     "| `GET /deals`, `GET /deals/counts`, `GET /deals/:id` | Сделки (этап 8): список с фильтрами, сортировкой и курсором, счётчики по стадиям при тех же фильтрах, карточка |\n"),
])
edit('docs/superpowers/plans/2026-11-09-stage-8/README.md', [
    ("| Часть 6 | «Вернуть в работу» на «Бронь»: `reopen` прошёл, запись срока оплаты упала — сделка открыта без срока, повтор отвечает 409 `DEAL_NOT_CLOSED`; принимать `paymentDueOn` в `POST /reopen` одним запросом | Отдельная мелкая правка |\n",
     "| Часть 6 | «Вернуть в работу» на «Бронь»: `reopen` прошёл, запись срока оплаты упала — сделка открыта без срока, повтор отвечает 409 `DEAL_NOT_CLOSED`; принимать `paymentDueOn` в `POST /reopen` одним запросом | Отдельная мелкая правка |\n"
     "| Часть 7 | `customer.updated` очередь «Сегодня» не перечитывает: новое имя видно при следующем событии или минутном чтении | Часть 8 |\n"
     "| Часть 7 | Источник «Сегодня» читает до 5 000 строк, числа по видам верны до этого предела; если строк больше — слияние в SQL | Раздел 8 карты |\n"
     "| Часть 7 | handed_over читает messages целиком: при messages > 500 000 строк или /api/today > 100 мс — миграция CREATE INDEX messages_manager_conversation_idx ON messages (conversation_id, occurred_at) WHERE author = 'manager' (2 млн строк: handed_over 195 → 63 мс; замена без миграции не помогает) | Раздел 8 карты |\n"
     "| Часть 7 | Отключённый менеджер остаётся ответственным: его дела видны только в «Все»; считать отключённого «ничьим» в inAudience | Часть 8 |\n"
     "| Часть 7 | Диалог в режиме ai при ai.enabled=false или вне списка номеров в «Сегодня» не виден: метки нет | Вопрос владельцу |\n"
     "| Часть 7 | Шапка рамки на 375 px переносится поверх заголовка страницы | Отдельная мелкая правка |\n"),
])
print('edited')
PY
```

Expected: `edited`.

- [ ] **Step 2: Пустой diff по путям AI**

Run: `git diff main -- apps/api/src/ai apps/api/src/channels/message-sender.ts apps/api/src/channels/outgoing-messages.ts apps/api/src/conversations/conversations-store.ts | wc -l`

Expected: `0`. Настоящий вывод: `0`.

- [ ] **Step 3: Полная проверка**

Run: `pnpm check`

Expected: код 0 или разобранные падения только под нагрузкой. Настоящий результат (один полный прогон, на `e907671` с правками документов задачи 5): `Tests  2 failed | 4327 passed (4329)`, `Test Files  2 failed | 439 passed (441)`; типы, линтер и формат прошли, `pnpm build` из-за падения тестов в этом прогоне не запускался (шаг 4). Упали: `samo-prices.spec.ts › a large answer › is read within a few tens of milliseconds` — из списка нагрузки, отдельно с `--maxWorkers=2` `Tests  60 passed (60)`; и `channel-alerts.spec.tsx › shows nothing while all is well, nor when the alerts cannot be read` — **настоящее падение от этой части**: проверка смотрит на всю страницу `/`, а там теперь `GET /today` без подставного ответа показывает ошибку. Подставной ответ добавлен в тест (шаг 3 задачи 4); затем `pnpm vitest run apps/admin/src/alerts apps/admin/src/pages/pages.spec.tsx apps/admin/src/pages/today-page.spec.tsx` — `Test Files  4 passed (4)`, `Tests  45 passed (45)`. Полный прогон не повторялся (`PROCESS.md`, один раз у автора), его делает CI.

- [ ] **Step 4: Сборка, размер основного файла, e2e**

```bash
pnpm build > /dev/null && main=$(grep -o 'assets/index-[^"]*\.js' apps/admin/dist/index.html) && echo "$main $(gzip -9 -c "apps/admin/dist/$main" | wc -c)"; ls apps/admin/dist/assets | grep -E 'today-page|deal-drawer'; grep -l 'Срок оплаты завтра' apps/admin/dist/assets/index-*.js; bash scripts/e2e-smoke.sh
```

Expected: основной файл — не больше чем на 1 000 байт `gzip -9` больше числа до части (`135525`, сборка `main` `bbe9565` перед задачей 1); `grep -l` не называет основной файл; `e2e-smoke` зелёный. Настоящий вывод: `assets/index-B7iFbmB4.js   135858` (+333 байта при пределе 1 000); `today-page-CYiwTC8U.js` 2 703 байта `gzip -9`, отдельный файл `deal-drawer-Be4TA2IC.js`; `grep -l` основной файл не назвал; `migrate: "applied":48`, `e2e exit: 0 4 passed`, `web exit: 0`, `error lines: 0`.

- [ ] **Step 5: Сверка файлов с планом**

Run: `node "/Users/gulbadam/Desktop/Own/untitled folder/.superpowers/stage3-wip/plan-tools/check-files.mjs" docs/superpowers/plans/2026-11-09-stage-8/07-today.md .`

Expected: `0 problem(s)`. Настоящий вывод: `21 files, 0 problem(s)`.

- [ ] **Step 6: Коммит**

```bash
git add docs apps packages
git commit -m "docs(crm): «Сегодня» in the specs, the carry-overs of part 7, the numbers of the plan

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```
