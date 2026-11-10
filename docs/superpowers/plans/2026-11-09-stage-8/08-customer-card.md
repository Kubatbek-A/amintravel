# Этап 8, часть 8. Карточка клиента — Implementation Plan

> **For agentic workers:** порядок работы — только `docs/superpowers/PROCESS.md`. План применяется автором один раз к рабочей ветке; эта ветка и сливается. Повторно план не применять.

**Основа.** `main` `6597536` (части 1–7 CRM слиты). Рабочая ветка `stage-8-part-8`. **Миграции нет** (все поля и таблицы сделаны в части 1, следующий свободный номер `0048` не используется).

**Goal:** у менеджера есть страница `/customers/:id`: имя и номер, источник, метки, заметки, все диалоги и все сделки клиента. На неё ведут ссылки из карточки сделки и страницы диалога.

**Architecture:** `packages/contracts/src/customers-crm.ts` — контракты. `apps/api/src/customers/`: `customers-reader.ts` (карточка и подсказки меток), `customers-store.ts` (правка и заметка с блокировкой клиента), контроллеры `customers.controller.ts` и `crm-tags.controller.ts`, модуль в web-роли. На панели — ленивая `pages/customer-page.tsx`, папка `apps/admin/src/customers/`, общий блок заметок `deals/notes-block.tsx` вместо копии. Подписки — в `use-realtime.ts`.

**Tech Stack:** TypeScript 6, NestJS, Drizzle ORM 0.45, PostgreSQL 18, React 19, React Router 8, TanStack Query 5, Mantine 9, Vitest 5, zod 4. Новых зависимостей и переменных окружения нет.

**Spec:** `docs/superpowers/specs/2026-11-09-crm-funnel-design.md` — разделы 4.2, 7, 8.6, 9, 10, 11.1; карта: `docs/superpowers/plans/2026-11-09-stage-8/README.md`, строка 8 раздела 4, раздел 3г, переносы раздела 5.

**Откуда взят код плана.** Текст написан сразу с полным кодом; код отдельно не собирался. Затем план применён один раз (`apply-step.mjs`), коммит на задачу; числа и падения ниже — из этого прогона.

**Что закрывает часть из раздела 5 карты:**

| Перенос | Где закрыт |
| --- | --- |
| Часть 1: триггера на `customers` нет, `PATCH /customers/:id` вызывает `announce` с `customer.updated` | Задача 2, `customers-store.ts`; тест |
| Часть 1: `/privacy` не называет заметки менеджера | Задача 3 |
| Часть 1: панель получает `customer.updated`, ничего не перечитывает | Задача 4, `use-realtime.ts` |
| Части 1, 2: запись метки — клиент сначала, отказ при `erased_at` (`FOR KEY SHARE`, не `FOR SHARE`) | Задача 2: заметка — `FOR KEY SHARE`; метки и источник — см. «Порядок блокировок» |
| Часть 5: `customer.updated` таблицу не перечитывает | Задача 4: `use-realtime.ts`; задача 2: смена имени объявляет событие |
| Часть 6: ссылка на клиента из шапки карточки сделки | Задача 4, `deal-drawer.tsx` |
| Часть 7: `customer.updated` очередь «Сегодня» не перечитывает | Задача 4: `add(todayKey())` |
| Часть 7: отключённый менеджер остаётся ответственным, его дела только в «Все» | Задача 2: `inAudience`; тесты |

**Порядок блокировок** (сверен с `deal-sweep.service.ts`, `customer-erasure.ts`, `deal-links.ts`; порядок системы: идентичности → клиент → диалоги → сделка → заявка):

| Путь | Что берёт | Почему нет взаимоблокировки |
| --- | --- | --- |
| `POST /customers/:id/notes` | клиент `FOR KEY SHARE` (как `lockCustomer`), затем вставка заметки | Ждёт `FOR UPDATE` стирания и видит `erased_at`; с `deal.sweep` (`FOR KEY SHARE`) и ответом AI (пишет строку клиента, `FOR NO KEY UPDATE`) не конфликтует |
| `PATCH /customers/:id` | клиент `FOR NO KEY UPDATE`, затем `customer_tags` | Сильнее, чем `FOR KEY SHARE`, намеренно **[решение автора]**: транзакция сама пишет строку клиента (`source`, `source_note`) и заменяет список меток; двух одновременных `PATCH` без взаимного исключения хватило бы, чтобы набрать больше 20 меток (удаление и вставка чередуются). Правило частей 1 и 2 «`FOR KEY SHARE`, не `FOR SHARE`» написано для транзакции, которая держит клиента и потом ссылается на диалог: здесь **ни диалог, ни сделка не трогаются**, поэтому цикла с ответом AI (диалог → клиент) нет. С `deal.sweep` и заметкой (`FOR KEY SHARE`) `FOR NO KEY UPDATE` совместим, стирание (`FOR UPDATE`) ждёт короткую транзакцию, а `PATCH`, ждавший стирание, видит его запись (перечтение после блокировки) и отказывает 409 |

Стирание (`customer-erasure.ts`) берёт идентичности → клиента `FOR UPDATE` → диалоги → сделки и затем удаляет заметки и метки: новые пути идут тем же порядком (клиент первым) и дальше клиента ничего не блокируют.

**AI и имя.** Карточка показывает правку имени — тот же `PUT /customers/:id/name`, новое поле `customers.manual_name` не появляется. AI этого имени не читает: контекст `ai-context.ts` берёт у клиента только `phoneKnown`, `language`, `consentAt`; имя заявки — аргумент инструмента `create_lead`, в `leads.customer_name` оно лежит снимком; `customers.name` пишет только `conversations-store.ts` при получении сообщения. Метки, источник и заметки AI тоже не читает. Поэтому смена имени в карточке ответы AI не меняет, а файлы путей AI и отправки эта часть не трогает. Единственное касание AI — короткая блокировка строки клиента: `PATCH` держит её миллисекунды и не трогает диалоги.

**Решения части** (спецификация их не задаёт; каждое — **[решение автора]**, строкой в разделе 17 спецификации CRM, задача 5):

| Что | Значение | Почему |
| --- | --- | --- |
| Заметка из карточки клиента | Новый маршрут `POST /customers/:id/notes`: `deal_id` пуст, `touched_at` сделок не двигает | Раздел 4.2 разрешает заметку без сделки, а `POST /deals/:id/notes` нужна сделка; такая заметка не действие над сделкой |
| Блокировка `PATCH` | Клиент `FOR NO KEY UPDATE` | См. таблицу выше: удержание предела 20 |
| Метки | `PATCH` заменяет весь список; нижний регистр и обрезка пробелов — в контракте; дубли после нижнего регистра схлопываются до проверки предела; управляющие символы — 400 | Иначе «VIP» и «vip» считались бы за две, а `\0` дал бы 500 |
| Стёртый клиент | `GET` отдаёт `customer` с пустыми именами, `source` (категория, раздел 11.1), списки диалогов и сделок; `tags` и `notes` пустые и не запрашиваются, `sourceNote` пуст; `PATCH` и заметка — 409 `DEAL_CUSTOMER_ERASED` | Раздел 11.1; код ошибки уже есть у панели |
| События | `PATCH` объявляет `customer.updated`, только если изменился источник (метки объявляют триггеры части 1); смена имени и стирание тоже объявляют | Иначе таблица сделок и «Сегодня» показывали бы старое имя и после стирания |
| Подсказки меток | `GET /crm/tags?prefix=` отдаёт только строки меток, без числа клиентов и без id, первые 20 по алфавиту; панель спрашивает их только при вводе | Раздел 7: «подсказки»; лишнее — личные данные |
| Количество на карточке | Заметки — последние 100 (`DEAL_NOTES_MAX`); диалоги и сделки — все | Как у карточки сделки; у клиента сделок единицы, чтение без предела безопасно |
| Сделка на карточке клиента | Открывается сбоку `?deal=<id>`, той же панелью, что на «Сделках» | Не уводит со страницы клиента |
| Стёртый клиент на панели | Ссылки на него из карточки сделки и диалога нет; его страница по прямому адресу работает | Смотреть там нечего, кроме учёта сделок |
| «Отключённый» в очереди | `inAudience` считает `managers.active = false` ничьим только в «Сегодня»; фильтр `mine_or_none` в «Сделках» не меняется — перенос | В части 7 адресовано `inAudience`; правка списка — отдельная мелкая |
| Текст `/privacy` | Заметки, метки и источник названы среди данных; сказано, что заметки и метки удаляются, а после удаления остаётся только общая отметка, откуда клиент узнал о турфирме, без связи с именем и номером (категория источника, раздел 11.1); редакция 10 ноября 2026 | Перенос части 1; текст утверждён владельцем 2026-11-10 вместе с фразой про источник — решение владельца, не автора |

**Отступления при применении** (внесены в текст плана, поведение кода продукта не менялось): проверка журнала вынесена в отдельный файл `customers-log.int-spec.ts`, потому что журнал создаётся один раз на процесс и остаётся у первого приложения файла; число «падают» задачи 2 снято до этого выноса, когда проверка журнала ещё лежала в общем файле; в тестах `expect.any` и `expect.objectContaining` со значением `any` заменены точными значениями (линтер); поле меток в тестах ищется `findByLabelText('Метки', { selector: 'input' })`, у `TagsInput` подпись называет два элемента; номер в тесте — через `formatPhoneNumber`; при открытой правке имени на странице две кнопки «Сохранить», тест берёт первую; формат Prettier. Блок `deal-notes.tsx` один раз был ошибочно перезаписан старым кодом при сверке блоков с файлами и восстановлен до применения задачи 4.

**Часть готова, когда** задачи закоммичены, `pnpm check` — код 0 (или разобранные известные падения под нагрузкой), `pnpm build && bash scripts/e2e-smoke.sh` — зелёный, `check-files.mjs` — 0 расхождений, рост основного файла ≤ 1 000 байт `gzip -9`.

## Global Constraints

1. Файлы `apps/api/src/ai/**`, `apps/api/src/channels/message-sender.ts`, `apps/api/src/channels/outgoing-messages.ts`, `apps/api/src/conversations/conversations-store.ts` не меняются.
2. В журнал — только id, числа и признаки; ни метки, ни уточнения, ни заметки, ни имени.
3. Адресная строка панели — только `id` и `?deal=<id>`; метки в адрес не попадают.
4. Стёртый клиент: только учёт раздела 11.1; любые правки — отказ.
5. Основной файл сборки растёт не больше чем на 1 000 байт `gzip -9`; страница ленивая.
6. Миграции нет.

## Review Focus

1. **Гонки со стиранием** (задача 2): `PATCH` и заметка ждут стирание и не пишут после него; `PATCH` не блокирует диалоги.
2. **Предел 20 при параллельных `PATCH`** (задача 2).
3. **Что отдаёт `GET /crm/tags`** (задача 2): только строки.
4. **Карточка стёртого клиента** (задача 2 и задача 4): ни имени, ни заметок, ни меток; правки отвергаются.
5. **Подписки** (задача 4): какие события перечитывают карточку клиента, таблицу сделок и очередь.
6. **Вынос заметок** (задача 4): карточка сделки ведёт себя как раньше.
7. **`inAudience`** (задача 2): отключённый менеджер — ничей только в очереди.

---
### Task 1: Контракт карточки клиента

**Files:**
- Create: `packages/contracts/src/customers-crm.ts`, `packages/contracts/src/customers-crm.spec.ts`
- Modify: `packages/contracts/src/index.ts`

- [ ] **Step 1: Убедиться, что основа — та, на которой написан план**

```bash
git log --oneline -1 | cut -c1-7
```

Expected: `6597536`. Настоящий вывод: `6597536`.

- [ ] **Step 2: Написать падающий тест**

Создайте `packages/contracts/src/customers-crm.spec.ts`:

```ts
import { describe, expect, it } from 'vitest';
import {
  CrmTagsQuerySchema,
  CrmTagsResponseSchema,
  CustomerCardSchema,
  CustomerUpdateSchema,
} from './customers-crm.js';
import { CUSTOMER_TAG_MAX, CUSTOMER_TAGS_MAX } from './deals.js';

const ID = '01923d4e-0000-7000-8000-000000000000';
const AT = '2026-11-10T08:00:00.000Z';

const CARD = {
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
  source: 'ad',
  sourceNote: 'Реклама в Instagram',
  tags: ['vip'],
  notes: [
    { id: ID, dealId: null, manager: { id: ID, name: 'Анна' }, text: 'Заметка', createdAt: AT },
  ],
  conversations: [{ id: ID, channel: 'whatsapp', status: 'open', mode: 'ai', lastMessageAt: AT }],
  deals: [
    {
      id: ID,
      stage: 'lead',
      destination: 'Турция',
      tripFrom: '2026-11-03',
      tripTo: '2026-11-10',
      amount: 1000,
      currency: 'USD',
      lostReason: null,
      assignedManager: null,
      closedAt: null,
      createdAt: AT,
    },
  ],
  createdAt: AT,
};

describe('the card of a customer', () => {
  it('reads a card', () => {
    expect(CustomerCardSchema.parse(CARD).tags).toEqual(['vip']);
  });

  it('reads the card of an erased customer: the accounts, nothing of the person', () => {
    const erased = {
      ...CARD,
      customer: {
        ...CARD.customer,
        name: null,
        phone: null,
        erasedAt: AT,
      },
      sourceNote: null,
      tags: [],
      notes: [],
    };
    expect(CustomerCardSchema.safeParse(erased).success).toBe(true);
  });
});

describe('a change of a customer', () => {
  it('needs something to change', () => {
    expect(CustomerUpdateSchema.safeParse({}).success).toBe(false);
    expect(CustomerUpdateSchema.safeParse({ phone: '1' }).success).toBe(false);
  });

  it('lowers the tags, trims them and removes repeats before the limit', () => {
    const update = CustomerUpdateSchema.parse({ tags: [' VIP ', 'vip', 'Бали'] });
    expect(update.tags).toEqual(['vip', 'бали']);
    const twenty = Array.from({ length: CUSTOMER_TAGS_MAX }, (_, i) => `tag-${i}`);
    expect(CustomerUpdateSchema.safeParse({ tags: [...twenty, 'TAG-0'] }).success).toBe(true);
    expect(CustomerUpdateSchema.safeParse({ tags: [...twenty, 'tag-20'] }).success).toBe(false);
  });

  it('refuses a tag empty, too long or with a control character', () => {
    expect(CustomerUpdateSchema.safeParse({ tags: ['   '] }).success).toBe(false);
    expect(
      CustomerUpdateSchema.safeParse({ tags: ['a'.repeat(CUSTOMER_TAG_MAX + 1)] }).success,
    ).toBe(false);
    expect(CustomerUpdateSchema.safeParse({ tags: ['a\0b'] }).success).toBe(false);
    expect(CustomerUpdateSchema.safeParse({ tags: ['a\nb'] }).success).toBe(false);
  });

  it('refuses a tag with nothing to see, and takes an emoji joined by a ZWJ', () => {
    expect(CustomerUpdateSchema.safeParse({ tags: ['\u200b'] }).success).toBe(false);
    expect(CustomerUpdateSchema.safeParse({ tags: ['\u{1F469}\u200D\u{1F4BB}'] }).success).toBe(
      true,
    );
  });

  it('takes the source and its note, null takes them away', () => {
    expect(CustomerUpdateSchema.parse({ source: 'referral', sourceNote: ' от Анны ' })).toEqual({
      source: 'referral',
      sourceNote: 'от Анны',
    });
    expect(CustomerUpdateSchema.parse({ source: null, sourceNote: null })).toEqual({
      source: null,
      sourceNote: null,
    });
    expect(CustomerUpdateSchema.safeParse({ source: 'elsewhere' }).success).toBe(false);
    expect(CustomerUpdateSchema.safeParse({ sourceNote: '' }).success).toBe(false);
    expect(CustomerUpdateSchema.safeParse({ sourceNote: 'a'.repeat(201) }).success).toBe(false);
  });
});

describe('the suggestions of tags', () => {
  it('asks by a lowered prefix or by nothing, and answers only the tags', () => {
    expect(CrmTagsQuerySchema.parse({ prefix: ' Ви ' })).toEqual({ prefix: 'ви' });
    expect(CrmTagsQuerySchema.parse({})).toEqual({});
    expect(CrmTagsQuerySchema.safeParse({ prefix: 'a'.repeat(41) }).success).toBe(false);
    expect(CrmTagsResponseSchema.parse({ tags: ['vip'] })).toEqual({ tags: ['vip'] });
  });
});
```

- [ ] **Step 3: Убедиться, что тест падает**

Run: `pnpm vitest run packages/contracts/src/customers-crm.spec.ts`

Expected: FAIL — нет файла `./customers-crm.js`. Настоящий вывод: `Test Files  1 failed (1)`, `Tests  no tests`.

- [ ] **Step 4: Написать контракт**

Создайте `packages/contracts/src/customers-crm.ts`:

```ts
import * as z from 'zod';
import {
  CONVERSATION_CHANNELS,
  CONVERSATION_MODES,
  CONVERSATION_STATUSES,
} from './conversations.js';
import {
  CUSTOMER_SOURCE_NOTE_MAX,
  CUSTOMER_SOURCES,
  CUSTOMER_TAG_MAX,
  CUSTOMER_TAGS_MAX,
  DEAL_ALL_LOST_REASONS,
  DEAL_ALL_STAGES,
  DealCustomerSchema,
  DealNoteViewSchema,
} from './deals.js';

/*
 * The card of a customer (stage 8, part 8; the spec of the CRM, sections 7 and 8.6): the customer,
 * the source, the tags, the notes, all the conversations and all the deals. Notes and comments are
 * a manager's; nothing here goes to the log or to an event.
 */

const Iso = z.iso.datetime({ offset: true });
const ManagerRefSchema = z.object({ id: z.uuid(), name: z.string() });

/** How many tags `GET /crm/tags` suggests. */
export const CRM_TAGS_SUGGESTED = 20;

/**
 * A tag: lower case, no spaces around it, no control character (PostgreSQL refuses NUL, and the
 * rest are not text). Lowered before the length is checked: that is what is stored.
 */
export const CustomerTagSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(1)
  .max(CUSTOMER_TAG_MAX)
  .regex(/^\P{Cc}*$/u, { message: 'A control character is not allowed' })
  .refine((tag) => /[^\p{Cc}\p{Cf}\p{Z}]/u.test(tag), {
    message: 'A tag must have a visible character',
  });

/** A manager's words about the source; NUL would be a 500. */
const SourceNoteSchema = z
  .string()
  .trim()
  .min(1)
  .max(CUSTOMER_SOURCE_NOTE_MAX)
  .refine((text) => !text.includes('\0'), { message: 'NUL is not allowed' });

/** The list of a customer's tags as given: repeats are gone before the limit is counted. */
const TagListSchema = z
  .array(CustomerTagSchema)
  .transform((tags) => [...new Set(tags)])
  .refine((tags) => tags.length <= CUSTOMER_TAGS_MAX, {
    message: `No more than ${CUSTOMER_TAGS_MAX} tags`,
  });

/**
 * Body of `PATCH /api/customers/:id`: the whole list of tags, the source, the note about it; null
 * takes the source or the note away. The name is `PUT /customers/:id/name`. At least one field.
 */
export const CustomerUpdateSchema = z
  .strictObject({
    tags: TagListSchema.optional(),
    source: z.enum(CUSTOMER_SOURCES).nullable().optional(),
    sourceNote: SourceNoteSchema.nullable().optional(),
  })
  .refine((update) => Object.values(update).some((value) => value !== undefined), {
    message: 'Nothing to change',
  });
export type CustomerUpdate = z.infer<typeof CustomerUpdateSchema>;

/** A conversation on the card of a customer. */
export const CustomerConversationSchema = z.object({
  id: z.uuid(),
  channel: z.enum(CONVERSATION_CHANNELS),
  status: z.enum(CONVERSATION_STATUSES),
  mode: z.enum(CONVERSATION_MODES),
  lastMessageAt: Iso.nullable(),
});
export type CustomerConversation = z.infer<typeof CustomerConversationSchema>;

/** A deal on the card of a customer, shortly: the rest is in its own card. */
export const CustomerDealSchema = z.object({
  id: z.uuid(),
  stage: z.enum(DEAL_ALL_STAGES),
  destination: z.string().nullable(),
  tripFrom: z.iso.date().nullable(),
  tripTo: z.iso.date().nullable(),
  amount: z.number().nullable(),
  currency: z.string().nullable(),
  lostReason: z.enum(DEAL_ALL_LOST_REASONS).nullable(),
  assignedManager: ManagerRefSchema.nullable(),
  closedAt: Iso.nullable(),
  createdAt: Iso,
});
export type CustomerDeal = z.infer<typeof CustomerDealSchema>;

/**
 * Response of `GET /api/customers/:id`. The card of an erased customer has the accounts only
 * (the spec of the CRM, section 11.1): no name, no number, no tags, no notes, no note about the
 * source; the source itself is a category and stays.
 */
export const CustomerCardSchema = z.object({
  customer: DealCustomerSchema,
  source: z.enum(CUSTOMER_SOURCES).nullable(),
  sourceNote: z.string().nullable(),
  tags: z.array(z.string()),
  /** The latest DEAL_NOTES_MAX notes, newest first. */
  notes: z.array(DealNoteViewSchema),
  conversations: z.array(CustomerConversationSchema),
  /** Newest first. */
  deals: z.array(CustomerDealSchema),
  createdAt: Iso,
});
export type CustomerCard = z.infer<typeof CustomerCardSchema>;

/** Query of `GET /api/crm/tags`. */
export const CrmTagsQuerySchema = z.object({ prefix: CustomerTagSchema.optional() });
export type CrmTagsQuery = z.infer<typeof CrmTagsQuerySchema>;

/** Response of `GET /api/crm/tags`: the tags alone, never who has them. */
export const CrmTagsResponseSchema = z.object({ tags: z.array(z.string()) });
export type CrmTagsResponse = z.infer<typeof CrmTagsResponseSchema>;

export const CustomerErrorCode = {
  /** 404: no such customer. */
  notFound: 'CUSTOMER_NOT_FOUND',
} as const;
```

```bash
python3 - <<'PY'
from pathlib import Path
file = Path('packages/contracts/src/index.ts')
text = file.read_text()
old = "export * from './customer-erase.js';\n"
if text.count(old) != 1: raise SystemExit('no single place')
file.write_text(text.replace(old, old + "export * from './customers-crm.js';\n"))
print('edited')
PY
```

Expected: `edited`.

- [ ] **Step 5: Убедиться, что тест проходит, типы**

Run: `pnpm vitest run packages/contracts/src/customers-crm.spec.ts && pnpm --filter @amin/contracts exec tsc --noEmit -p tsconfig.json`

Expected: тесты проходят, типы без ошибок. Настоящий вывод: `Test Files  1 passed (1)`, `Tests  8 passed (8)`, типы — код 0`.

- [ ] **Step 6: Коммит**

```bash
git add packages/contracts
git commit -m "feat(contracts): the card of a customer, its change and the suggestions of tags

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

### Task 2: Маршруты карточки клиента

**Files:**
- Create: `apps/api/src/customers/customers-reader.ts`, `apps/api/src/customers/customers-store.ts`, `apps/api/src/customers/customers.controller.ts`, `apps/api/src/customers/crm-tags.controller.ts`, `apps/api/src/customers/customers-admin.module.ts`, `apps/api/test/customers-api.int-spec.ts`, `apps/api/test/customers-log.int-spec.ts`
- Modify: `apps/api/src/web.module.ts`, `apps/api/src/conversations/customer-name.controller.ts`, `apps/api/src/conversations/customer-erasure.ts`, `apps/api/src/deals/today-sources/today-source.ts`, `apps/api/test/today.int-spec.ts`

- [ ] **Step 1: Написать падающие тесты**

Создайте `apps/api/test/customers-api.int-spec.ts`:

```ts
import { randomUUID } from 'node:crypto';
import {
  CrmTagsResponseSchema,
  CUSTOMER_ERASE_WORD,
  CUSTOMER_TAG_MAX,
  CUSTOMER_TAGS_MAX,
  CustomerCardSchema,
  CustomerErrorCode,
  DealErrorCode,
  DealNoteViewSchema,
} from '@amin/contracts';
import { eq } from 'drizzle-orm';
import type pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it, vi } from 'vitest';
import { CHANGES_CHANNEL } from '../src/db/change-notifications.js';
import { conversations, customerNotes, customers, customerTags, deals } from '../src/db/schema.js';
import type { SignedInManager } from './support/auth.js';
import { DealWorld, HOUR_AGO } from './support/deal-world.js';

const SOME_ID = '01923d4e-0000-7000-8000-000000000000';

/** `GET`/`PATCH /customers/:id`, the notes, `GET /crm/tags` (stage 8, part 8). */
describe('the card of a customer', () => {
  let world: DealWorld;
  let listener: pg.PoolClient;
  const received: Record<string, unknown>[] = [];

  const url = (id: string) => `/customers/${id}`;
  const read = async (id: string, as?: SignedInManager | null) => {
    const response = await world.call('GET', url(id), { as });
    expect(response.statusCode).toBe(200);
    return CustomerCardSchema.parse(response.json());
  };
  const patch = (id: string, body: object) => world.call('PATCH', url(id), { body });
  const addNote = (id: string, text: string) =>
    world.call('POST', `${url(id)}/notes`, { body: { text } });
  const tagsOf = async (id: string) =>
    (await world.db.select().from(customerTags).where(eq(customerTags.customerId, id)))
      .map((row) => row.tag)
      .sort();
  const erase = (id: string) =>
    world.call('POST', `${url(id)}/erase`, {
      as: world.admin,
      body: { confirm: CUSTOMER_ERASE_WORD },
    });
  const suggestions = async (query = '') => {
    const response = await world.call('GET', `/crm/tags${query}`);
    expect(response.statusCode).toBe(200);
    return CrmTagsResponseSchema.parse(response.json()).tags;
  };
  /** Everything announced so far; a marker sent after it comes after it. */
  const announced = async () => {
    const marker = randomUUID();
    await world.pool.query('SELECT pg_notify($1, $2)', [
      CHANGES_CHANNEL,
      JSON.stringify({ marker }),
    ]);
    await vi.waitFor(() => expect(received).toContainEqual({ marker }));
    return received.filter((event) => !('marker' in event));
  };
  const customerEvents = async () =>
    (await announced()).filter((event) => event['type'] === 'customer.updated');

  beforeAll(async () => {
    world = await DealWorld.create(inject('adminUrl'));
    listener = await world.pool.connect();
    listener.on('notification', (notification) => {
      if (notification.channel !== CHANGES_CHANNEL) return;
      received.push(JSON.parse(notification.payload ?? 'null') as Record<string, unknown>);
    });
    await listener.query(`LISTEN ${CHANGES_CHANNEL}`);
  }, 60_000);

  afterAll(async () => {
    await listener.query('UNLISTEN *');
    listener.release();
    await world.close();
  });

  beforeEach(async () => {
    await world.pool.query('TRUNCATE customers CASCADE');
    await announced();
    received.length = 0;
  });

  describe('access', () => {
    it('is closed without a session', async () => {
      for (const [method, path] of [
        ['GET', url(SOME_ID)],
        ['PATCH', url(SOME_ID)],
        ['POST', `${url(SOME_ID)}/notes`],
        ['GET', '/crm/tags'],
      ] as const) {
        const body = method === 'GET' ? {} : { body: {} };
        expect((await world.call(method, path, { as: null, ...body })).statusCode).toBe(401);
      }
    });

    it('answers both roles', async () => {
      const { customerId } = await world.deal('lead');
      await expect(read(customerId)).resolves.toBeDefined();
      await expect(read(customerId, world.admin)).resolves.toBeDefined();
    });

    it('answers 404 with its code for a customer not there, 400 for a malformed id', async () => {
      for (const [method, path, body] of [
        ['GET', url(SOME_ID), undefined],
        ['PATCH', url(SOME_ID), { tags: ['a'] }],
        ['POST', `${url(SOME_ID)}/notes`, { text: 'x' }],
      ] as const) {
        const response = await world.call(method, path, body === undefined ? {} : { body });
        expect(response.statusCode).toBe(404);
        expect(world.codeOf(response)).toBe(CustomerErrorCode.notFound);
      }
      expect((await world.call('GET', url('not-a-uuid'))).statusCode).toBe(400);
    });
  });

  describe('reading', () => {
    it('shows the customer, the source, the notes, the conversations and the deals', async () => {
      const deal = await world.deal('lead', [], {
        destination: 'Турция',
        amount: 1_000,
        currency: 'USD',
        assignedManagerId: world.manager.manager.id,
      });
      await world.db
        .update(customers)
        .set({ source: 'ad', sourceNote: 'Реклама' })
        .where(eq(customers.id, deal.customerId));
      await world.db.insert(customerTags).values({ customerId: deal.customerId, tag: 'vip' });
      expect(
        (await world.call('POST', `/deals/${deal.id}/notes`, { body: { text: 'Раз' } })).statusCode,
      ).toBe(201);

      const card = await read(deal.customerId);

      expect(card.customer).toMatchObject({
        id: deal.customerId,
        name: 'Айгуль',
        phone: '996555123456',
        erasedAt: null,
      });
      expect(card).toMatchObject({ source: 'ad', sourceNote: 'Реклама', tags: ['vip'] });
      expect(card.notes).toEqual([expect.objectContaining({ text: 'Раз', dealId: deal.id })]);
      expect(card.conversations).toEqual([
        expect.objectContaining({ id: deal.conversation.id, channel: 'whatsapp', mode: 'ai' }),
      ]);
      expect(card.deals).toEqual([
        expect.objectContaining({
          id: deal.id,
          stage: 'lead',
          destination: 'Турция',
          amount: 1_000,
          currency: 'USD',
          assignedManager: { id: world.manager.manager.id, name: world.manager.manager.name },
        }),
      ]);
      expect(Object.keys(card).sort()).toEqual([
        'conversations',
        'createdAt',
        'customer',
        'deals',
        'notes',
        'source',
        'sourceNote',
        'tags',
      ]);
    });

    it('shows every deal, newest first, and the customer without a deal', async () => {
      const newer = await world.deal('lost');
      const [older] = await world.db
        .insert(deals)
        .values({
          customerId: newer.customerId,
          conversationId: newer.conversation.id,
          stage: 'returned',
          factsSince: HOUR_AGO,
          stageChangedAt: HOUR_AGO,
          touchedAt: HOUR_AGO,
          closedAt: HOUR_AGO,
          createdAt: new Date(HOUR_AGO.getTime() - 86_400_000),
        })
        .returning({ id: deals.id });

      const card = await read(newer.customerId);
      expect(card.deals.map((row) => row.id)).toEqual([newer.id, older!.id]);

      const alone = await world.fixtures.conversation({ name: 'Без сделки' });
      await expect(read(alone.customerId)).resolves.toMatchObject({
        deals: [],
        conversations: [{ id: alone.id }],
      });
    });

    it('shows every conversation of the customer', async () => {
      const first = await world.deal('lead');
      const [second] = await world.db
        .insert(conversations)
        .values({ customerId: first.customerId, channel: 'instagram', mode: 'human' })
        .returning({ id: conversations.id });

      const card = await read(first.customerId);
      expect(new Set(card.conversations.map((row) => row.id))).toEqual(
        new Set([first.conversation.id, second!.id]),
      );
    });

    it('shows no more than the latest hundred notes', async () => {
      const { customerId } = await world.deal('lead');
      await world.db
        .insert(customerNotes)
        .values(Array.from({ length: 105 }, (_, i) => ({ customerId, text: `Заметка ${i}` })));
      const card = await read(customerId);
      expect(card.notes).toHaveLength(100);
    });
  });

  describe('the tags', () => {
    it('stores them lower case, without repeats, and answers with the card', async () => {
      const { customerId } = await world.deal('lead');

      const response = await patch(customerId, { tags: [' VIP ', 'vip', 'Бали'] });

      expect(response.statusCode).toBe(200);
      expect([...CustomerCardSchema.parse(response.json()).tags].sort()).toEqual(['vip', 'бали']);
      expect(await tagsOf(customerId)).toEqual(['vip', 'бали']);
    });

    it('replaces the whole list', async () => {
      const { customerId } = await world.deal('lead');
      await patch(customerId, { tags: ['a', 'b'] });
      await patch(customerId, { tags: ['b', 'c'] });
      expect(await tagsOf(customerId)).toEqual(['b', 'c']);
      await patch(customerId, { tags: [] });
      expect(await tagsOf(customerId)).toEqual([]);
    });

    it('takes twenty tags and refuses more', async () => {
      const { customerId } = await world.deal('lead');
      const twenty = Array.from({ length: CUSTOMER_TAGS_MAX }, (_, i) => `tag-${i}`);
      expect((await patch(customerId, { tags: twenty })).statusCode).toBe(200);
      expect((await patch(customerId, { tags: [...twenty, 'one-more'] })).statusCode).toBe(400);
      expect(await tagsOf(customerId)).toHaveLength(CUSTOMER_TAGS_MAX);
    });

    it('refuses a tag too long, empty, or with a control character', async () => {
      const { customerId } = await world.deal('lead');
      for (const tags of [['a'.repeat(CUSTOMER_TAG_MAX + 1)], ['   '], ['a\0b'], ['a\nb'], 'vip']) {
        expect((await patch(customerId, { tags })).statusCode).toBe(400);
      }
      expect(await tagsOf(customerId)).toEqual([]);
    });

    it('holds twenty when two managers save at once', async () => {
      const { customerId } = await world.deal('lead');
      const list = (prefix: string) =>
        Array.from({ length: CUSTOMER_TAGS_MAX }, (_, i) => `${prefix}-${i}`);

      const answers = await Promise.all(
        Array.from({ length: 6 }, (_, i) => patch(customerId, { tags: list(`set${i}`) })),
      );

      expect(answers.map((answer) => answer.statusCode)).toEqual(Array(6).fill(200));
      const tags = await tagsOf(customerId);
      expect(tags).toHaveLength(CUSTOMER_TAGS_MAX);
      expect(new Set(tags.map((tag) => tag.split('-')[0])).size).toBe(1);
    });
  });

  describe('the source', () => {
    it('sets the source and the words about it, and takes them away', async () => {
      const { customerId } = await world.deal('lead');

      expect(
        CustomerCardSchema.parse(
          (await patch(customerId, { source: 'referral', sourceNote: ' от Анны ' })).json(),
        ),
      ).toMatchObject({ source: 'referral', sourceNote: 'от Анны' });

      await expect(patch(customerId, { source: null, sourceNote: null })).resolves.toMatchObject({
        statusCode: 200,
      });
      await expect(read(customerId)).resolves.toMatchObject({ source: null, sourceNote: null });
    });

    it('refuses what is not a source, an empty body, an unknown field', async () => {
      const { customerId } = await world.deal('lead');
      for (const body of [{ source: 'elsewhere' }, {}, { name: 'Аня' }, { sourceNote: '' }]) {
        expect((await patch(customerId, body)).statusCode).toBe(400);
      }
    });
  });

  describe('the events', () => {
    it('announces a change of the source, by the id only', async () => {
      const { customerId } = await world.deal('lead');
      await announced();
      received.length = 0;

      await patch(customerId, { source: 'ad' });

      await expect(customerEvents()).resolves.toEqual([{ type: 'customer.updated', customerId }]);
    });

    it('announces a change of the tags', async () => {
      const { customerId } = await world.deal('lead');
      received.length = 0;
      await patch(customerId, { tags: ['vip'] });
      await expect(customerEvents()).resolves.toEqual([{ type: 'customer.updated', customerId }]);
    });

    it('announces nothing when nothing changed', async () => {
      const { customerId } = await world.deal('lead');
      await patch(customerId, { source: 'ad', tags: ['vip'] });
      await announced();
      received.length = 0;

      await patch(customerId, { source: 'ad', tags: ['vip'] });

      await expect(customerEvents()).resolves.toEqual([]);
    });

    it('announces a new name, so the table of deals and the queue read it again', async () => {
      const { customerId } = await world.deal('lead');
      received.length = 0;
      const response = await world.call('PUT', `${url(customerId)}/name`, {
        body: { name: 'Новое имя' },
      });
      expect(response.statusCode).toBe(200);
      await expect(customerEvents()).resolves.toEqual([{ type: 'customer.updated', customerId }]);
    });

    it('announces an erasure', async () => {
      const { customerId } = await world.deal('lead');
      received.length = 0;
      expect((await erase(customerId)).statusCode).toBe(200);
      await expect(customerEvents()).resolves.toContainEqual({
        type: 'customer.updated',
        customerId,
      });
    });
  });

  describe('the notes', () => {
    it('writes a note on the customer, with no deal, and leaves the clock of the deal', async () => {
      const deal = await world.deal('lead');

      const response = await addNote(deal.customerId, 'Перезвонить');

      expect(response.statusCode).toBe(201);
      expect(DealNoteViewSchema.parse(response.json())).toMatchObject({
        dealId: null,
        text: 'Перезвонить',
      });
      const [row] = await world.db
        .select()
        .from(customerNotes)
        .where(eq(customerNotes.customerId, deal.customerId));
      expect(row).toMatchObject({ dealId: null, managerId: world.manager.manager.id });
      expect((await world.row(deal.id)).touchedAt).toEqual(HOUR_AGO);
    });

    it('refuses an empty note or one too long', async () => {
      const { customerId } = await world.deal('lead');
      expect((await addNote(customerId, '   ')).statusCode).toBe(400);
      expect((await addNote(customerId, 'a'.repeat(2_001))).statusCode).toBe(400);
    });

    it('lets its author delete it, as on the deal', async () => {
      const { customerId } = await world.deal('lead');
      const note = DealNoteViewSchema.parse((await addNote(customerId, 'Моя')).json());
      expect((await world.call('DELETE', `/notes/${note.id}`)).statusCode).toBe(204);
      await expect(read(customerId)).resolves.toMatchObject({ notes: [] });
    });
  });

  describe('an erased customer', () => {
    const filled = async () => {
      const deal = await world.deal('lead', [], {
        destination: 'Бали',
        amount: 500,
        currency: 'USD',
      });
      expect(
        (await patch(deal.customerId, { tags: ['vip'], source: 'ad', sourceNote: 'реклама' }))
          .statusCode,
      ).toBe(200);
      expect((await addNote(deal.customerId, 'Личное')).statusCode).toBe(201);
      return deal;
    };

    it('erases the tags, the notes and the words about the source, and keeps the category', async () => {
      const deal = await filled();

      expect((await erase(deal.customerId)).statusCode).toBe(200);

      expect(await tagsOf(deal.customerId)).toEqual([]);
      expect(
        await world.db
          .select()
          .from(customerNotes)
          .where(eq(customerNotes.customerId, deal.customerId)),
      ).toEqual([]);
      const [row] = await world.db
        .select({ source: customers.source, sourceNote: customers.sourceNote })
        .from(customers)
        .where(eq(customers.id, deal.customerId));
      expect(row).toEqual({ source: 'ad', sourceNote: null });
      await expect(suggestions()).resolves.toEqual([]);
    });

    it('shows only the accounts: no name, number, tags, notes or words about the source', async () => {
      const deal = await filled();
      await erase(deal.customerId);

      const card = await read(deal.customerId);

      expect(card.customer.erasedAt).not.toBeNull();
      expect(card.customer).toEqual({
        id: deal.customerId,
        name: null,
        manualName: null,
        phone: null,
        contactName: null,
        whatsappName: null,
        avatarUrl: null,
        erasedAt: card.customer.erasedAt,
      });
      expect(card).toMatchObject({ source: 'ad', sourceNote: null, tags: [], notes: [] });
      expect(card.deals).toEqual([
        expect.objectContaining({ id: deal.id, destination: 'Бали', amount: 500 }),
      ]);
      expect(JSON.stringify(card)).not.toContain('Айгуль');
    });

    it('refuses a change and a note: 409', async () => {
      const deal = await filled();
      await erase(deal.customerId);

      for (const answer of [
        await patch(deal.customerId, { tags: ['новая'] }),
        await patch(deal.customerId, { source: 'referral' }),
        await addNote(deal.customerId, 'Поздно'),
      ]) {
        expect(answer.statusCode).toBe(409);
        expect(world.codeOf(answer)).toBe(DealErrorCode.customerErased);
      }
      expect(await tagsOf(deal.customerId)).toEqual([]);
      await expect(read(deal.customerId)).resolves.toMatchObject({ source: 'ad', notes: [] });
    });

    it.each([
      ['a change', (id: string) => patch(id, { tags: ['поздно'], source: 'referral' })],
      ['a note', (id: string) => addNote(id, 'Поздно')],
    ])('makes %s wait for an erasure under way, and write nothing after it', async (_, act) => {
      const deal = await world.deal('lead');
      const erasure = await world.pool.connect();
      try {
        await erasure.query('BEGIN');
        await erasure.query('SELECT 1 FROM customers WHERE id = $1 FOR UPDATE', [deal.customerId]);
        const write = act(deal.customerId);
        await world.oneQueryWaits();
        await erasure.query('UPDATE customers SET erased_at = now() WHERE id = $1', [
          deal.customerId,
        ]);
        await erasure.query('COMMIT');
        const answer = await write;
        expect(answer.statusCode).toBe(409);
        expect(world.codeOf(answer)).toBe(DealErrorCode.customerErased);
      } finally {
        erasure.release();
      }
      expect(await tagsOf(deal.customerId)).toEqual([]);
      expect(
        await world.db
          .select()
          .from(customerNotes)
          .where(eq(customerNotes.customerId, deal.customerId)),
      ).toEqual([]);
      const [row] = await world.db
        .select({ source: customers.source })
        .from(customers)
        .where(eq(customers.id, deal.customerId));
      expect(row!.source).toBeNull();
    });
  });

  describe('the locks', () => {
    it('does not wait for a conversation a reply of the AI holds', async () => {
      const deal = await world.deal('lead');
      const reply = await world.pool.connect();
      try {
        await reply.query('BEGIN');
        await reply.query('SELECT 1 FROM conversations WHERE id = $1 FOR UPDATE', [
          deal.conversation.id,
        ]);

        expect((await patch(deal.customerId, { tags: ['a'], source: 'ad' })).statusCode).toBe(200);
        expect((await addNote(deal.customerId, 'Пока отвечает AI')).statusCode).toBe(201);
      } finally {
        await reply.query('COMMIT');
        reply.release();
      }
    });
  });

  describe('the suggestions of tags', () => {
    const tagged = async (...tags: string[]) => {
      const { customerId } = await world.deal('lead');
      await world.db.insert(customerTags).values(tags.map((tag) => ({ customerId, tag })));
    };

    it('gives the distinct tags by prefix, in order, and nothing else', async () => {
      await tagged('vip', 'виза', 'горы');
      await tagged('vip', 'визит');

      const response = await world.call('GET', '/crm/tags?prefix=ВИ');

      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual({ tags: ['виза', 'визит'] });
    });

    it('gives the first twenty without a prefix', async () => {
      await tagged(...Array.from({ length: 25 }, (_, i) => `tag-${String(i).padStart(2, '0')}`));

      const tags = await suggestions();

      expect(tags).toHaveLength(20);
      expect(tags[0]).toBe('tag-00');
      expect(tags.at(-1)).toBe('tag-19');
    });

    it('reads a percent sign and an underscore literally', async () => {
      await tagged('a%b', 'a_b', 'axb');
      await expect(suggestions('?prefix=a%25')).resolves.toEqual(['a%b']);
      await expect(suggestions('?prefix=a_')).resolves.toEqual(['a_b']);
    });

    it('refuses a prefix too long', async () => {
      expect((await world.call('GET', `/crm/tags?prefix=${'a'.repeat(41)}`)).statusCode).toBe(400);
    });
  });
});
```

Создайте `apps/api/test/customers-log.int-spec.ts`:

```ts
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Db } from '../src/db/client.js';
import { DATABASE } from '../src/db/database.module.js';
import { customerNotes, customers } from '../src/db/schema.js';
import { signIn, type SignedInManager } from './support/auth.js';
import { createTestApp } from './support/create-test-app.js';
import { createLogCapture } from './support/log-capture.js';

describe('the log of the card of a customer', () => {
  const capture = createLogCapture();
  let app: NestFastifyApplication;
  let db: Db;
  let manager: SignedInManager;
  let customerId: string;

  beforeAll(async () => {
    app = await createTestApp({ logLevel: 'info', logDestination: capture.destination });
    db = app.get<Db>(DATABASE);
    manager = await signIn(app, { role: 'manager' });
    const [customer] = await db.insert(customers).values({}).returning({ id: customers.id });
    customerId = customer!.id;
  });

  afterAll(async () => {
    await db.delete(customerNotes).where(eq(customerNotes.customerId, customerId));
    await db.delete(customers).where(eq(customers.id, customerId));
    await app.close();
  });

  it('names ids, counts and marks, and never a tag, a note or the words about the source', async () => {
    const patch = await app.inject({
      method: 'PATCH',
      url: `/api/customers/${customerId}`,
      headers: { cookie: manager.cookie },
      payload: { tags: ['секретная-метка'], source: 'ad', sourceNote: 'секретная-реклама' },
    });
    expect(patch.statusCode).toBe(200);
    const note = await app.inject({
      method: 'POST',
      url: `/api/customers/${customerId}/notes`,
      headers: { cookie: manager.cookie },
      payload: { text: 'секретная-заметка' },
    });
    expect(note.statusCode).toBe(201);

    const line = capture
      .entries()
      .find((entry) => entry['msg'] === 'customer changed' && entry['customerId'] === customerId);
    expect(line).toMatchObject({ managerId: manager.manager.id, tags: 1, source: true });
    expect(capture.text()).not.toContain('секретная');
  });
});
```

Затем:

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

edit('apps/api/test/today.int-spec.ts', [
    ("import { conversations, customers, deals, messages } from '../src/db/schema.js';\nimport type { SignedInManager } from './support/auth.js';\n",
     "import { conversations, customers, deals, managers, messages } from '../src/db/schema.js';\nimport { signIn, type SignedInManager } from './support/auth.js';\n"),
    ("    it('takes the holder of the conversation for a conversation', async () => {\n",
     """    it('takes a switched-off holder of a deal for nobody, and the deal stays named after them', async () => {
      const gone = await signIn(world.app, { role: 'manager' });
      const deal = await stuck('lead', { assignedManagerId: gone.manager.id });
      await world.db
        .update(managers)
        .set({ active: false })
        .where(eq(managers.id, gone.manager.id));

      const { items, total } = await read();

      expect(total).toBe(1);
      expect(items[0]).toMatchObject({
        dealId: deal.id,
        assignedManager: { id: gone.manager.id },
      });
    });

    it('takes a switched-off holder of a conversation for nobody', async () => {
      const gone = await signIn(world.app, { role: 'manager' });
      await waitingChat({ assignedManagerId: gone.manager.id });
      await world.db
        .update(managers)
        .set({ active: false })
        .where(eq(managers.id, gone.manager.id));

      await expect(read()).resolves.toMatchObject({ total: 1 });
    });

    it('takes the holder of the conversation for a conversation', async () => {
"""),
])
print('edited')
PY
```

Expected: `edited`.

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `pnpm vitest run apps/api/test/customers-api.int-spec.ts apps/api/test/today.int-spec.ts`

Expected: FAIL — маршрутов нет, `inAudience` не считает отключённого ничьим. Настоящий вывод: `Test Files  2 failed (2)`, `Tests  34 failed | 57 passed (91)`.

- [ ] **Step 3: Написать чтение**

Создайте `apps/api/src/customers/customers-reader.ts`:

```ts
import {
  CRM_TAGS_SUGGESTED,
  type CrmTagsResponse,
  type CustomerCard,
  type CustomerConversation,
  type CustomerDeal,
  DEAL_NOTES_MAX,
  type DealNoteView,
} from '@amin/contracts';
import { Injectable } from '@nestjs/common';
import { asc, desc, eq, sql } from 'drizzle-orm';
import { avatarUrlOf } from '../conversations/conversations-reader.js';
import { withoutCustomerData } from '../conversations/data-error.js';
import type { Db } from '../db/client.js';
import { InjectDb } from '../db/database.module.js';
import {
  conversations,
  customerNotes,
  customers,
  customerTags,
  deals,
  managers,
} from '../db/schema.js';

const managerOf = (id: string | null, name: string | null) =>
  id === null || name === null ? null : { id, name };

/**
 * The card of a customer (stage 8, part 8; the spec of the CRM, sections 7, 8.6 and 11.1). The
 * notes and the tags of an erased customer are gone with the erasure; they are not asked for at
 * all, and the card keeps the accounts: the deals and which conversations there were.
 */
@Injectable()
export class CustomersReader {
  constructor(@InjectDb() private readonly db: Db) {}

  /** The card; undefined when there is no such customer. */
  async card(id: string): Promise<CustomerCard | undefined> {
    return withoutCustomerData('read a customer', async () => {
      const [customer] = await this.db.select().from(customers).where(eq(customers.id, id));
      if (customer === undefined) return undefined;
      const erased = customer.erasedAt !== null;
      const [tags, notes, chats, ownDeals] = await Promise.all([
        erased
          ? Promise.resolve([])
          : this.db
              .select({ tag: customerTags.tag })
              .from(customerTags)
              .where(eq(customerTags.customerId, id))
              .orderBy(asc(customerTags.tag)),
        erased
          ? Promise.resolve([])
          : this.db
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
              .where(eq(customerNotes.customerId, id))
              .orderBy(desc(customerNotes.createdAt), desc(customerNotes.id))
              .limit(DEAL_NOTES_MAX),
        this.db
          .select({
            id: conversations.id,
            channel: conversations.channel,
            status: conversations.status,
            mode: conversations.mode,
            lastMessageAt: conversations.lastMessageAt,
          })
          .from(conversations)
          .where(eq(conversations.customerId, id))
          .orderBy(sql`${conversations.lastMessageAt} desc nulls last`, asc(conversations.id)),
        this.db
          .select({
            id: deals.id,
            stage: deals.stage,
            destination: deals.destination,
            tripFrom: deals.tripFrom,
            tripTo: deals.tripTo,
            amount: deals.amount,
            currency: deals.currency,
            lostReason: deals.lostReason,
            managerId: managers.id,
            managerName: managers.name,
            closedAt: deals.closedAt,
            createdAt: deals.createdAt,
          })
          .from(deals)
          .leftJoin(managers, eq(managers.id, deals.assignedManagerId))
          .where(eq(deals.customerId, id))
          .orderBy(desc(deals.createdAt), desc(deals.id)),
      ]);
      return {
        customer: {
          id: customer.id,
          name: customer.name,
          manualName: customer.manualName,
          phone: customer.phone,
          contactName: customer.contactName,
          whatsappName: customer.whatsappName,
          avatarUrl: avatarUrlOf(customer.id, customer.avatarKey, customer.profileCheckedAt),
          erasedAt: customer.erasedAt?.toISOString() ?? null,
        },
        source: customer.source,
        sourceNote: erased ? null : customer.sourceNote,
        tags: tags.map((row) => row.tag),
        notes: notes.map((note): DealNoteView => ({
          id: note.id,
          dealId: note.dealId,
          manager: managerOf(note.managerId, note.managerName),
          text: note.text,
          createdAt: note.createdAt.toISOString(),
        })),
        conversations: chats.map((chat): CustomerConversation => ({
          id: chat.id,
          channel: chat.channel,
          status: chat.status,
          mode: chat.mode,
          lastMessageAt: chat.lastMessageAt?.toISOString() ?? null,
        })),
        deals: ownDeals.map((deal): CustomerDeal => ({
          id: deal.id,
          stage: deal.stage,
          destination: deal.destination,
          tripFrom: deal.tripFrom,
          tripTo: deal.tripTo,
          amount: deal.amount,
          currency: deal.currency,
          lostReason: deal.lostReason,
          assignedManager: managerOf(deal.managerId, deal.managerName),
          closedAt: deal.closedAt?.toISOString() ?? null,
          createdAt: deal.createdAt.toISOString(),
        })),
        createdAt: customer.createdAt.toISOString(),
      };
    });
  }

  /** The tags to suggest, first by the alphabet; nothing but the tags. */
  async tags(prefix: string | undefined): Promise<CrmTagsResponse> {
    const rows = await withoutCustomerData('read the tags', () =>
      this.db
        .selectDistinct({ tag: customerTags.tag })
        .from(customerTags)
        .where(prefix === undefined ? undefined : sql`starts_with(${customerTags.tag}, ${prefix})`)
        .orderBy(asc(customerTags.tag))
        .limit(CRM_TAGS_SUGGESTED),
    );
    return { tags: rows.map((row) => row.tag) };
  }
}
```

- [ ] **Step 4: Написать запись**

Создайте `apps/api/src/customers/customers-store.ts`:

```ts
import type { CustomerUpdate, DealNoteView } from '@amin/contracts';
import { Inject, Injectable } from '@nestjs/common';
import { and, eq, inArray, sql } from 'drizzle-orm';
import type pg from 'pg';
import { withoutCustomerData } from '../conversations/data-error.js';
import { announce } from '../db/change-notifications.js';
import { type Tx, withTransaction } from '../db/client.js';
import { DATABASE_POOL } from '../db/database.module.js';
import { customerNotes, customers, customerTags } from '../db/schema.js';
import { lockCustomer } from '../deals/deal-links.js';
import type { NoteAuthor } from '../deals/deals-store.js';

export type CustomerChangeOutcome = 'changed' | 'unchanged' | 'missing' | 'customer_erased';

/**
 * What a manager changes in a customer (stage 8, part 8; the spec of the CRM, sections 7 and 11.1).
 * The customer is locked first, as in an erasure: a write waiting for one sees it and is refused.
 */
@Injectable()
export class CustomersStore {
  constructor(@Inject(DATABASE_POOL) private readonly pool: pg.Pool) {}

  /**
   * The tags as a whole, the source and the words about it. The row of the customer is taken
   * `FOR NO KEY UPDATE`, not `FOR KEY SHARE` as a note takes it: this transaction writes the row
   * and replaces the list of tags, and two managers saving at once must not add up to more than
   * the limit. It locks no conversation and no deal, so a reply of the AI (a conversation and then
   * this row) can only wait for it, never go round a circle with it.
   */
  async update(id: string, change: CustomerUpdate): Promise<CustomerChangeOutcome> {
    return withoutCustomerData('change a customer', () =>
      withTransaction(this.pool, async (tx) => {
        const [customer] = await tx
          .select({
            erasedAt: customers.erasedAt,
            source: customers.source,
            sourceNote: customers.sourceNote,
          })
          .from(customers)
          .where(eq(customers.id, id))
          .for('no key update');
        if (customer === undefined) return 'missing';
        if (customer.erasedAt !== null) return 'customer_erased';

        const values: Partial<typeof customers.$inferInsert> = {};
        if (change.source !== undefined && change.source !== customer.source) {
          values.source = change.source;
        }
        if (change.sourceNote !== undefined && change.sourceNote !== customer.sourceNote) {
          values.sourceNote = change.sourceNote;
        }
        const tagsChanged =
          change.tags !== undefined && (await this.#replaceTags(tx, id, change.tags));
        const rowChanged = Object.keys(values).length > 0;
        if (rowChanged) {
          await tx
            .update(customers)
            .set({ ...values, updatedAt: sql`now()` })
            .where(eq(customers.id, id));
          // The triggers of part 1 announce the tags and the notes; nothing announces this row.
          await announce(tx, { type: 'customer.updated', customerId: id });
        }
        return rowChanged || tagsChanged ? 'changed' : 'unchanged';
      }),
    );
  }

  /** Makes the list of tags this one; true when anything was added or removed. */
  async #replaceTags(tx: Tx, customerId: string, tags: readonly string[]): Promise<boolean> {
    const before = (
      await tx
        .select({ tag: customerTags.tag })
        .from(customerTags)
        .where(eq(customerTags.customerId, customerId))
    ).map((row) => row.tag);
    const gone = before.filter((tag) => !tags.includes(tag));
    const fresh = tags.filter((tag) => !before.includes(tag));
    if (gone.length > 0) {
      await tx
        .delete(customerTags)
        .where(and(eq(customerTags.customerId, customerId), inArray(customerTags.tag, gone)));
    }
    if (fresh.length > 0) {
      await tx.insert(customerTags).values(fresh.map((tag) => ({ customerId, tag })));
    }
    return gone.length > 0 || fresh.length > 0;
  }

  /** A note of the customer, on no deal. Waits for an erasure and refuses after it. */
  async addNote(
    customerId: string,
    author: NoteAuthor,
    text: string,
  ): Promise<DealNoteView | 'missing' | 'customer_erased'> {
    return withoutCustomerData('write a note', () =>
      withTransaction(this.pool, async (tx) => {
        const customer = await lockCustomer(tx, customerId);
        if (customer === undefined) return 'missing';
        if (customer.erasedAt !== null) return 'customer_erased';
        const [note] = await tx
          .insert(customerNotes)
          .values({ customerId, managerId: author.id, text })
          .returning({ id: customerNotes.id, createdAt: customerNotes.createdAt });
        return {
          id: note!.id,
          dealId: null,
          manager: { id: author.id, name: author.name },
          text,
          createdAt: note!.createdAt.toISOString(),
        };
      }),
    );
  }
}
```

Создайте `apps/api/src/customers/customers.controller.ts`:

```ts
import {
  type CustomerCard,
  CustomerErrorCode,
  type CustomerUpdate,
  CustomerUpdateSchema,
  type DealNoteCreate,
  DealNoteCreateSchema,
  type DealNoteView,
} from '@amin/contracts';
import {
  Body,
  Controller,
  Get,
  HttpException,
  HttpStatus,
  Param,
  Patch,
  Post,
} from '@nestjs/common';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import * as z from 'zod';
import type { AuthContext } from '../auth/auth-context.js';
import { CurrentAuth, Roles } from '../auth/auth.decorators.js';
import { dealRefusal } from '../deals/deal-refusals.js';
import { ZodValidationPipe } from '../http/zod-validation.pipe.js';
import { CustomersReader } from './customers-reader.js';
import { CustomersStore } from './customers-store.js';

/** An id that is not a UUID is a malformed request (400). */
const customerIdPipe = new ZodValidationPipe(z.uuid().transform((id) => id.toLowerCase()));

function customerMissing(): HttpException {
  return new HttpException('No such customer', HttpStatus.NOT_FOUND, {
    errorCode: CustomerErrorCode.notFound,
  });
}

/**
 * The card of a customer (stage 8, part 8; the spec of the CRM, section 7): both roles read and
 * change every customer (section 10). A change answers with the card as it is after it. The log
 * names the ids, how many tags and whether the source was given — never a tag, a note or a word.
 */
@Controller('customers')
@Roles('manager', 'admin')
export class CustomersController {
  constructor(
    private readonly reader: CustomersReader,
    private readonly store: CustomersStore,
    @InjectPinoLogger(CustomersController.name) private readonly logger: PinoLogger,
  ) {}

  @Get(':id')
  async card(@Param('id', customerIdPipe) id: string): Promise<CustomerCard> {
    return this.#read(id);
  }

  @Patch(':id')
  async update(
    @Param('id', customerIdPipe) id: string,
    @Body(new ZodValidationPipe(CustomerUpdateSchema)) change: CustomerUpdate,
    @CurrentAuth() auth: AuthContext,
  ): Promise<CustomerCard> {
    const outcome = await this.store.update(id, change);
    if (outcome === 'missing') throw customerMissing();
    if (outcome === 'customer_erased') throw dealRefusal('customer_erased');
    this.logger.info(
      {
        customerId: id,
        managerId: auth.manager.id,
        outcome,
        tags: change.tags?.length,
        source: change.source !== undefined,
        sourceNote: change.sourceNote !== undefined,
      },
      'customer changed',
    );
    return this.#read(id);
  }

  @Post(':id/notes')
  async addNote(
    @Param('id', customerIdPipe) id: string,
    @Body(new ZodValidationPipe(DealNoteCreateSchema)) body: DealNoteCreate,
    @CurrentAuth() auth: AuthContext,
  ): Promise<DealNoteView> {
    const note = await this.store.addNote(id, auth.manager, body.text);
    if (note === 'missing') throw customerMissing();
    if (note === 'customer_erased') throw dealRefusal('customer_erased');
    return note;
  }

  async #read(id: string): Promise<CustomerCard> {
    const card = await this.reader.card(id);
    if (card === undefined) throw customerMissing();
    return card;
  }
}
```

Создайте `apps/api/src/customers/crm-tags.controller.ts`:

```ts
import { type CrmTagsQuery, CrmTagsQuerySchema, type CrmTagsResponse } from '@amin/contracts';
import { Controller, Get, Query } from '@nestjs/common';
import { Roles } from '../auth/auth.decorators.js';
import { ZodValidationPipe } from '../http/zod-validation.pipe.js';
import { CustomersReader } from './customers-reader.js';

/** `GET /api/crm/tags` (stage 8, part 8): the tags to suggest, by a prefix; tags and nothing else. */
@Controller('crm')
@Roles('manager', 'admin')
export class CrmTagsController {
  constructor(private readonly reader: CustomersReader) {}

  @Get('tags')
  tags(
    @Query(new ZodValidationPipe(CrmTagsQuerySchema)) query: CrmTagsQuery,
  ): Promise<CrmTagsResponse> {
    return this.reader.tags(query.prefix);
  }
}
```

Создайте `apps/api/src/customers/customers-admin.module.ts`:

```ts
import { Module } from '@nestjs/common';
import { CrmTagsController } from './crm-tags.controller.js';
import { CustomersController } from './customers.controller.js';
import { CustomersReader } from './customers-reader.js';
import { CustomersStore } from './customers-store.js';

/**
 * The card of a customer (stage 8, part 8), in the web role only. The name stays in
 * `customer-name.controller.ts`, the erasure in `customer-erasure.ts`: they belong to the
 * conversations, this is what the CRM adds. The database comes from its global module.
 */
@Module({
  controllers: [CustomersController, CrmTagsController],
  providers: [CustomersReader, CustomersStore],
})
export class CustomersAdminModule {}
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

edit('apps/api/src/web.module.ts', [
    ("import { ConversationsModule } from './conversations/conversations.module.js';\n",
     "import { ConversationsModule } from './conversations/conversations.module.js';\nimport { CustomersAdminModule } from './customers/customers-admin.module.js';\n"),
    ("        DealsAdminModule,\n", "        DealsAdminModule,\n        CustomersAdminModule,\n"),
])
edit('apps/api/src/conversations/customer-name.controller.ts', [
    ("import type { Db } from '../db/client.js';\nimport { InjectDb } from '../db/database.module.js';\n",
     "import { announce } from '../db/change-notifications.js';\nimport type { Db } from '../db/client.js';\nimport { InjectDb } from '../db/database.module.js';\n"),
    (" * the customer change with it (`updated_at`), so the other open panels read them again (the trigger\n * of migration 0018). A customer",
     " * the customer change with it (`updated_at`), so the other open panels read them again (the trigger\n * of migration 0018); `customer.updated` (stage 8, part 8) tells the deals and the queue. A customer"),
    ("          .where(eq(conversations.customerId, id));\n        return true;\n",
     "          .where(eq(conversations.customerId, id));\n        await announce(tx, { type: 'customer.updated', customerId: id });\n        return true;\n"),
])
edit('apps/api/src/conversations/customer-erasure.ts', [
    ("import type { Db, Tx } from '../db/client.js';\n",
     "import { announce } from '../db/change-notifications.js';\nimport type { Db, Tx } from '../db/client.js';\n"),
    ("    return { erasedAt: done!.erasedAt!, keys, counts };\n",
     "    // Open tables of the deals and queues keep the name otherwise (stage 8, part 8).\n    await announce(tx, { type: 'customer.updated', customerId });\n    return { erasedAt: done!.erasedAt!, keys, counts };\n"),
])
edit('apps/api/src/deals/today-sources/today-source.ts', [
    ("import { type SQL, sql } from 'drizzle-orm';\n",
     "import { type SQL, sql } from 'drizzle-orm';\nimport { managers } from '../../db/schema.js';\n"),
    ("/** The condition of the scope, on the expression that names who holds the case. */\n",
     "/**\n * The condition of the scope, on the expression that names who holds the case. A switched-off\n * manager holds nothing any more: their cases are nobody's (stage 8, part 8), and the name stays\n * on the case until somebody takes it.\n */\n"),
    ("  return sql`(${holder} = ${audience.managerId} or ${holder} is null)`;\n",
     "  return sql`(${holder} = ${audience.managerId} or ${holder} is null or ${holder} in (select ${managers.id} from ${managers} where not ${managers.active}))`;\n"),
])
print('edited')
PY
```

Expected: `edited`.

- [ ] **Step 5: Убедиться, что тесты проходят**

Run: `pnpm vitest run apps/api/test/customers-api.int-spec.ts apps/api/test/customers-log.int-spec.ts apps/api/test/today.int-spec.ts apps/api/test/customer-name-api.int-spec.ts apps/api/test/customer-erase-api.int-spec.ts`

Expected: все проходят. Настоящий вывод: `Test Files  5 passed (5)`, `Tests  107 passed (107)`.

- [ ] **Step 6: Типы и коммит**

Run: `pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json`

Expected: без ошибок. Настоящий вывод: `код 0`.

```bash
git add apps/api
git commit -m "feat(api): the card of a customer: tags, source, notes, suggestions; a switched-off holder is nobody in the queue

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

### Task 3: Текст `/privacy`

**Files:**
- Modify: `apps/api/src/privacy/privacy-page.ts`, `apps/api/src/privacy/privacy-page.spec.ts`

- [ ] **Step 1: Написать падающий тест**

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

edit('apps/api/src/privacy/privacy-page.spec.ts', [
    ("  it('names who gets the data and for how long, as the system keeps it', () => {\n",
     """  it("names a manager's notes, tags and source among the data and the erasure (stage 8)", () => {
    const page = renderPrivacyPage({ operator: NOBODY, attachmentDays: 0 });

    expect(page).toContain('заметки менеджеров о работе с вами, метки и откуда вы о нас узнали');
    expect(page).toContain('сиз менен иштөө боюнча менеджерлердин эскертмелери');
    expect(page).toContain('заметки и метки менеджеров');
    expect(page).toContain('менеджерлердин эскертмелерин жана белгилерин');
    expect(page).toContain(
      'заметки и метки менеджеров. После удаления остаётся только общая отметка, откуда вы о нас узнали, без связи с вашим именем и номером.',
    );
    expect(page).toContain(
      'белгилерин өчүрөт. Өчүрүлгөндөн кийин биз жөнүндө кайдан билгениңиз тууралуу жалпы белги гана калат, ал атыңыз жана номериңиз менен байланышпайт.',
    );
    expect(page).toContain('Редакция от 10 ноября 2026 года.');
    expect(page).toContain('2026-жылдын 10-ноябрындагы редакция.');
  });

  it('names who gets the data and for how long, as the system keeps it', () => {
"""),
])
print('edited')
PY
```

Expected: `edited`.

- [ ] **Step 2: Убедиться, что тест падает**

Run: `pnpm vitest run apps/api/src/privacy/privacy-page.spec.ts`

Expected: FAIL — новых строк нет. Настоящий вывод: `Test Files  1 failed (1)`, `Tests  1 failed | 5 passed (6)`.

- [ ] **Step 3: Написать текст**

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

edit('apps/api/src/privacy/privacy-page.ts', [
    ("export const PRIVACY_EDITION = '2026-10-20';", "export const PRIVACY_EDITION = '2026-11-10';"),
    ("<li>условия подбора тура (направление, даты, число туристов) и данные заявки: имя, телефон, выбранный тур и его цена.</li>\n",
     "<li>условия подбора тура (направление, даты, число туристов) и данные заявки: имя, телефон, выбранный тур и его цена;</li>\n<li>заметки менеджеров о работе с вами, метки и откуда вы о нас узнали.</li>\n"),
    ("Администратор турфирмы удалит переписку, файлы, расшифровки, описания, ваше имя и номер.",
     "Администратор турфирмы удалит переписку, файлы, расшифровки, описания, ваше имя и номер, а также заметки и метки менеджеров. После удаления остаётся только общая отметка, откуда вы о нас узнали, без связи с вашим именем и номером."),
    ("Редакция от 20 октября 2026 года.", "Редакция от 10 ноября 2026 года."),
    ("<li>тур тандоонун шарттары (багыт, даталар, туристтердин саны) жана өтүнмөнүн маалыматтары: аты, телефону, тандалган тур жана анын баасы.</li>\n",
     "<li>тур тандоонун шарттары (багыт, даталар, туристтердин саны) жана өтүнмөнүн маалыматтары: аты, телефону, тандалган тур жана анын баасы;</li>\n<li>сиз менен иштөө боюнча менеджерлердин эскертмелери, белгилер жана биз жөнүндө кайдан билгениңиз.</li>\n"),
    ("Турфирманын администратору кат алышууну, файлдарды, тексттерди, сүрөттөмөлөрдү, атыңызды жана номериңизди өчүрөт.",
     "Турфирманын администратору кат алышууну, файлдарды, тексттерди, сүрөттөмөлөрдү, атыңызды жана номериңизди, ошондой эле менеджерлердин эскертмелерин жана белгилерин өчүрөт. Өчүрүлгөндөн кийин биз жөнүндө кайдан билгениңиз тууралуу жалпы белги гана калат, ал атыңыз жана номериңиз менен байланышпайт."),
    ("2026-жылдын 20-октябрындагы редакция.", "2026-жылдын 10-ноябрындагы редакция."),
])
print('edited')
PY
```

Expected: `edited`.

- [ ] **Step 4: Убедиться, что тест проходит, и коммит**

Run: `pnpm vitest run apps/api/src/privacy/privacy-page.spec.ts`

Expected: все проходят. Настоящий вывод: `Test Files  1 passed (1)`, `Tests  6 passed (6)`.

```bash
git add apps/api/src/privacy
git commit -m "docs(privacy): the notes, the tags and the source of a customer among the data

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

### Task 4: Страница клиента, ссылки, подписки

**Files:**
- Create: `apps/admin/src/api/customers.ts`, `apps/admin/src/customers/use-customer.ts`, `apps/admin/src/customers/customer-card.ts`, `apps/admin/src/customers/customer-card.spec.ts`, `apps/admin/src/customers/customer-profile-form.tsx`, `apps/admin/src/customers/customer-sections.tsx`, `apps/admin/src/deals/notes-block.tsx`, `apps/admin/src/pages/customer-page.tsx`, `apps/admin/src/pages/customer-page.spec.tsx`, `apps/admin/src/realtime/realtime-customer.spec.tsx`, `apps/admin/src/test/customers.ts`
- Modify: `apps/admin/src/app.tsx`, `apps/admin/src/deals/deal-notes.tsx` (заменён), `apps/admin/src/deals/deals-keys.ts`, `apps/admin/src/deals/deal-drawer.tsx`, `apps/admin/src/conversations/conversation-thread.tsx`, `apps/admin/src/conversations/customer-name.tsx`, `apps/admin/src/conversations/use-conversations.ts`, `apps/admin/src/i18n/ru.ts`, `apps/admin/src/i18n/ru-deals.ts`, `apps/admin/src/realtime/use-realtime.ts`

- [ ] **Step 1: Написать падающие тесты**

Создайте `apps/admin/src/test/customers.ts`:

```ts
import type { CustomerCard, CustomerDeal } from '@amin/contracts';
import { AT, conversation } from './conversations.js';
import { DEAL } from './deals.js';
import type { FetchMock } from './fetch-mock.js';

/** The customer of the test data of the conversations. */
export const CUSTOMER = conversation().customer.id;

export const customerDeal = (overrides: Partial<CustomerDeal> = {}): CustomerDeal => ({
  id: DEAL,
  stage: 'lead',
  destination: 'Турция',
  tripFrom: '2026-11-03',
  tripTo: '2026-11-10',
  amount: 1_000,
  currency: 'USD',
  lostReason: null,
  assignedManager: null,
  closedAt: null,
  createdAt: AT,
  ...overrides,
});

export const customerCard = (overrides: Partial<CustomerCard> = {}): CustomerCard => ({
  customer: conversation().customer,
  source: null,
  sourceNote: null,
  tags: [],
  notes: [],
  conversations: [
    { id: conversation().id, channel: 'whatsapp', status: 'open', mode: 'ai', lastMessageAt: AT },
  ],
  deals: [customerDeal()],
  createdAt: AT,
  ...overrides,
});

export const customerRoute = `/customers/${CUSTOMER}`;

export function withCustomer(api: FetchMock, card: CustomerCard = customerCard()): void {
  api.on('GET', customerRoute, { status: 200, body: card });
  api.on('GET', '/crm/tags', { status: 200, body: { tags: [] } });
}

export const customerCalls = (api: FetchMock) =>
  api.calls().filter((call) => call.route === `GET /api${customerRoute}`);
```

Создайте `apps/admin/src/customers/customer-card.spec.ts`:

```ts
import { CUSTOMER_TAG_MAX } from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import { customerCard } from '../test/customers.js';
import { draftChange, draftOf, normalTags, rebaseDraft, sameDraft } from './customer-card.js';

const BASE = { source: 'ad', sourceNote: 'реклама', tags: ['vip'] };

describe('the form of a customer', () => {
  it('reads the card, an empty value as nothing', () => {
    expect(draftOf(customerCard({ source: null, sourceNote: null, tags: ['a'] }))).toEqual({
      source: '',
      sourceNote: '',
      tags: ['a'],
    });
  });

  it('lowers the tags, trims them, and takes away repeats', () => {
    expect(normalTags([' VIP ', 'vip', ' ', 'Бали'])).toEqual(['vip', 'бали']);
  });

  it('cuts a pasted tag to the longest the server takes', () => {
    expect(normalTags(['x'.repeat(60)])[0]).toHaveLength(CUSTOMER_TAG_MAX);
  });

  it('compares tags without their order', () => {
    expect(sameDraft(BASE, { ...BASE, tags: ['vip'] })).toBe(true);
    expect(sameDraft({ ...BASE, tags: ['a', 'b'] }, { ...BASE, tags: ['b', 'a'] })).toBe(true);
    expect(sameDraft(BASE, { ...BASE, tags: [] })).toBe(false);
  });

  it('sends only what changed, an emptied field as null', () => {
    expect(draftChange(BASE, BASE)).toEqual({});
    expect(draftChange(BASE, { ...BASE, source: '' })).toEqual({ source: null });
    expect(draftChange(BASE, { ...BASE, sourceNote: '  ' })).toEqual({ sourceNote: null });
    expect(draftChange(BASE, { ...BASE, tags: ['a'] })).toEqual({ tags: ['a'] });
  });

  it('takes what a colleague saved into the fields not touched, and keeps what was typed', () => {
    const typed = { ...BASE, sourceNote: 'мой текст' };
    const fresh = { source: 'referral', sourceNote: 'реклама', tags: ['new'] };
    expect(rebaseDraft(typed, BASE, fresh)).toEqual({
      source: 'referral',
      sourceNote: 'мой текст',
      tags: ['new'],
    });
  });

  it('adds what a colleague tagged to what the manager tagged', () => {
    const typed = { ...BASE, tags: ['vip', 'моя'] };
    const fresh = { ...BASE, tags: ['vip', 'чужая'] };
    expect(rebaseDraft(typed, BASE, fresh).tags).toEqual(['vip', 'чужая', 'моя']);
  });
});
```

Создайте `apps/admin/src/pages/customer-page.spec.tsx`:

```tsx
import { CUSTOMER_TAGS_MAX, CustomerErrorCode, formatPhoneNumber } from '@amin/contracts';
import { screen, waitFor, within } from '@testing-library/react';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  conversation,
  customer,
  ID,
  message,
  signedIn,
  STAFF,
  withConversation,
} from '../test/conversations.js';
import {
  CUSTOMER,
  customerCalls,
  customerCard,
  customerDeal,
  customerRoute,
  withCustomer,
} from '../test/customers.js';
import { DEAL, dealCard, NOTE, renderAt, withDrawer } from '../test/deals.js';

const page = `/customers/${CUSTOMER}`;
/** The field of the tags: its label also names the list of them. */
const tagsInput = () => screen.findByLabelText('Метки', { selector: 'input' });
const AT = '2026-10-10T08:00:00.000Z';
const NOTE_VIEW = {
  id: NOTE,
  dealId: null,
  manager: { id: STAFF.id, name: 'Анна' },
  text: 'Перезвонить завтра',
  createdAt: AT,
};

/** The card of a customer (stage 8, part 8; the spec of the CRM, section 8.6). */
describe('the card of a customer', () => {
  beforeAll(() => import('./customer-page.js'));

  it('shows the name, the number, the source, the tags, the notes, the conversations and the deals', async () => {
    const api = signedIn(STAFF);
    withCustomer(
      api,
      customerCard({
        source: 'ad',
        sourceNote: 'Реклама весной',
        tags: ['vip', 'бали'],
        notes: [NOTE_VIEW],
      }),
    );
    renderAt(page);

    expect(await screen.findByRole('heading', { name: 'Айгуль' })).toBeInTheDocument();
    expect(screen.getByText(formatPhoneNumber('996555123456'))).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Источник' })).toHaveValue('ad');
    expect(screen.getByRole('textbox', { name: 'Уточнение' })).toHaveValue('Реклама весной');
    expect(screen.getByText('vip')).toBeInTheDocument();
    expect(screen.getByText('Перезвонить завтра')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'WhatsApp' })).toHaveAttribute(
      'href',
      `/conversations/${ID}`,
    );
    expect(screen.getByRole('link', { name: 'Турция' })).toHaveAttribute(
      'href',
      `${page}?deal=${DEAL}`,
    );
    expect(screen.getByText('1 000 USD')).toBeInTheDocument();
  });

  it('breaks a long name instead of widening the page', async () => {
    const api = signedIn(STAFF);
    withCustomer(api);
    renderAt(`/customers/${CUSTOMER}`);
    const heading = await screen.findByRole('heading', { name: 'Айгуль' });
    expect(heading.style.overflowWrap).toBe('anywhere');
  });

  it('breaks a long WhatsApp name and a long destination too', async () => {
    const api = signedIn(STAFF);
    withCustomer(api, customerCard({ customer: customer({ whatsappName: 'Длинноеимя' }) }));
    renderAt(page);

    const link = await screen.findByRole('link', { name: 'Турция' });
    expect(link.style.overflowWrap).toBe('anywhere');
    expect(screen.getByText(/Длинноеимя/).style.overflowWrap).toBe('anywhere');
  });

  it('saves only what changed and shows the answer', async () => {
    const api = signedIn(STAFF);
    withCustomer(api);
    api.on('PATCH', customerRoute, {
      status: 200,
      body: customerCard({ source: 'ad', tags: ['vip'] }),
    });
    const { user } = renderAt(page);

    await user.selectOptions(await screen.findByRole('combobox', { name: 'Источник' }), 'Реклама');
    await user.click(screen.getByRole('button', { name: 'Сохранить' }));

    await waitFor(() =>
      expect(api.calls().find((call) => call.route === `PATCH /api${customerRoute}`)?.body).toEqual(
        {
          source: 'ad',
        },
      ),
    );
    expect(await screen.findByText('vip')).toBeInTheDocument();
  });

  it('adds a tag in lower case and sends the whole list', async () => {
    const api = signedIn(STAFF);
    withCustomer(api, customerCard({ tags: ['vip'] }));
    api.on('PATCH', customerRoute, {
      status: 200,
      body: customerCard({ tags: ['vip', 'море'] }),
    });
    const { user } = renderAt(page);

    await user.type(await tagsInput(), 'МОРЕ{Enter}');
    await user.click(screen.getByRole('button', { name: 'Сохранить' }));

    await waitFor(() =>
      expect(api.calls().find((call) => call.route === `PATCH /api${customerRoute}`)?.body).toEqual(
        {
          tags: ['vip', 'море'],
        },
      ),
    );
  });

  it('stops at the limit of tags', async () => {
    const api = signedIn(STAFF);
    const tags = Array.from({ length: CUSTOMER_TAGS_MAX }, (_, i) => `tag-${i}`);
    withCustomer(api, customerCard({ tags }));
    const { user } = renderAt(page);

    await user.type(await tagsInput(), 'лишняя{Enter}');

    expect(screen.queryByText('лишняя')).not.toBeInTheDocument();
  });

  it('says so when a colleague took the tags over the limit, and does not save', async () => {
    const api = signedIn(STAFF);
    const tags = Array.from({ length: CUSTOMER_TAGS_MAX + 1 }, (_, i) => `tag-${i}`);
    withCustomer(api, customerCard({ tags }));
    const { user } = renderAt(page);

    await user.selectOptions(await screen.findByRole('combobox', { name: 'Источник' }), 'Реклама');

    expect(
      screen.getByText('Меток больше 20: коллега добавил свои. Уберите лишние, чтобы сохранить.'),
    ).toBeInTheDocument();
    const save = screen.getByRole('button', { name: 'Сохранить' });
    expect(save).toBeDisabled();
    await user.click(save);
    expect(api.calls().filter((call) => call.route === `PATCH /api${customerRoute}`)).toEqual([]);
  });

  it('asks for the suggestions of tags only while typing', async () => {
    const api = signedIn(STAFF);
    withCustomer(api);
    api.on('GET', '/crm/tags', { status: 200, body: { tags: ['виза'] } });
    const { user } = renderAt(page);

    const input = await tagsInput();
    expect(api.calls().filter((call) => call.route === 'GET /api/crm/tags')).toHaveLength(0);

    await user.type(input, 'ВИ');

    await waitFor(() => {
      const asked = api.calls().filter((call) => call.route === 'GET /api/crm/tags');
      expect(asked.at(-1)?.search).toBe('?prefix=%D0%B2%D0%B8');
    });
    expect(await screen.findByRole('option', { name: 'виза' })).toBeInTheDocument();
  });

  it('adds a note and deletes it', async () => {
    const api = signedIn(STAFF);
    withCustomer(api, customerCard({ notes: [NOTE_VIEW] }));
    api.on('POST', `${customerRoute}/notes`, { status: 201, body: NOTE_VIEW });
    api.on('DELETE', `/notes/${NOTE}`, { status: 204 });
    const { user } = renderAt(page);

    await user.type(await screen.findByRole('textbox', { name: 'Новая заметка' }), 'Текст');
    await user.click(screen.getByRole('button', { name: 'Добавить заметку' }));
    await waitFor(() =>
      expect(
        api.calls().find((call) => call.route === `POST /api${customerRoute}/notes`)?.body,
      ).toEqual({ text: 'Текст' }),
    );

    await user.click(screen.getByRole('button', { name: 'Удалить заметку' }));
    await waitFor(() =>
      expect(api.calls().some((call) => call.route === `DELETE /api/notes/${NOTE}`)).toBe(true),
    );
  });

  it('opens the deal beside the page', async () => {
    const api = signedIn(STAFF);
    withCustomer(api);
    withDrawer(api, dealCard());
    const { user } = renderAt(page);

    await user.click(await screen.findByRole('link', { name: 'Турция' }));

    expect(await screen.findByRole('dialog', { name: 'Сделка' })).toBeInTheDocument();
  });

  it('shows the deals and the source of an erased customer, and nothing to change', async () => {
    const api = signedIn(STAFF);
    withCustomer(
      api,
      customerCard({
        customer: customer({ name: null, phone: null, erasedAt: AT }),
        source: 'ad',
        deals: [customerDeal({ stage: 'lost', lostReason: 'customer_erased', closedAt: AT })],
      }),
    );
    renderAt(page);

    expect(await screen.findByRole('heading', { name: 'Удалённый клиент' })).toBeInTheDocument();
    expect(screen.getByText('Данные клиента удалены. Остался учёт сделок.')).toBeInTheDocument();
    expect(screen.getByText('Источник: Реклама')).toBeInTheDocument();
    expect(screen.queryByLabelText('Метки', { selector: 'input' })).not.toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: 'Новая заметка' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Изменить имя' })).not.toBeInTheDocument();
  });

  it('reads the card again after the name is changed', async () => {
    const api = signedIn(STAFF);
    withCustomer(api);
    api.on('PUT', `${customerRoute}/name`, { status: 200, body: { manualName: 'Гуля' } });
    const { user } = renderAt(page);
    await user.click(await screen.findByRole('button', { name: 'Изменить имя' }));
    const reads = customerCalls(api).length;

    await user.type(screen.getByRole('textbox', { name: 'Имя клиента' }), 'Гуля');
    // The name's form comes first on the page, before the one of the source.
    await user.click(screen.getAllByRole('button', { name: 'Сохранить' })[0]!);

    await waitFor(() => expect(customerCalls(api).length).toBeGreaterThan(reads));
  });

  it('says so when there is no such customer, and offers to try again otherwise', async () => {
    const api = signedIn(STAFF);
    api.on('GET', customerRoute, {
      status: 404,
      body: { statusCode: 404, code: CustomerErrorCode.notFound, message: 'x' },
    });
    renderAt(page);
    expect(await screen.findByText('Такого клиента нет.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Повторить' })).toBeInTheDocument();
  });
});

describe('the way to the card of a customer', () => {
  beforeAll(async () => {
    await import('./deals-page.js');
    await import('./conversation-page.js');
  });

  it('leads there from the card of a deal', async () => {
    const api = signedIn(STAFF);
    withDrawer(api, dealCard());
    renderAt(`/deals?assignee=all&deal=${DEAL}`);

    const panel = await screen.findByRole('dialog', { name: 'Сделка' });
    expect(await within(panel).findByRole('link', { name: 'Карточка клиента' })).toHaveAttribute(
      'href',
      `/customers/${CUSTOMER}`,
    );
  });

  it('breaks a long name in the card of a deal', async () => {
    const api = signedIn(STAFF);
    withDrawer(api, dealCard());
    renderAt(`/deals?assignee=all&deal=${DEAL}`);

    const panel = await screen.findByRole('dialog', { name: 'Сделка' });
    const heading = await within(panel).findByRole('heading', { name: 'Айгуль' });
    expect(heading.style.overflowWrap).toBe('anywhere');
  });

  it('does not lead there for an erased customer', async () => {
    const api = signedIn(STAFF);
    withDrawer(api, dealCard({ customer: customer({ name: null, phone: null, erasedAt: AT }) }));
    renderAt(`/deals?assignee=all&deal=${DEAL}`);

    const panel = await screen.findByRole('dialog', { name: 'Сделка' });
    await within(panel).findByRole('heading', { name: 'Удалённый клиент' });
    expect(within(panel).queryByRole('link', { name: 'Карточка клиента' })).not.toBeInTheDocument();
  });

  it('leads there from the page of a conversation', async () => {
    const api = signedIn(STAFF);
    withConversation(api, conversation(), [message()]);
    renderAt(`/conversations/${ID}`);

    expect(await screen.findByRole('link', { name: 'Карточка клиента' })).toHaveAttribute(
      'href',
      `/customers/${CUSTOMER}`,
    );
  });
});
```

Создайте `apps/admin/src/realtime/realtime-customer.spec.tsx`:

```tsx
import { screen, waitFor } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { conversation, signedIn, STAFF } from '../test/conversations.js';
import { CUSTOMER, customerCalls, withCustomer } from '../test/customers.js';
import { DEAL, listCalls, renderAt, withDeals } from '../test/deals.js';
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
const opened = async () => {
  await waitFor(() => expect(FakeSocket.instances).toHaveLength(1));
  latest().open();
};
const UPDATED = { type: 'customer.updated', customerId: CUSTOMER };

/** `customer.updated` in the live updates (stage 8, part 8). */
describe('the live updates of a customer', () => {
  beforeAll(async () => {
    await import('../pages/customer-page.js');
    await import('../pages/deals-page.js');
    await import('../pages/today-page.js');
  });

  beforeEach(() => {
    FakeSocket.instances = [];
    vi.stubGlobal('WebSocket', FakeSocket);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it.each([
    ['customer.updated', UPDATED],
    ['deal.updated of the customer', { type: 'deal.updated', dealId: DEAL, customerId: CUSTOMER }],
    ['deal.created of the customer', { type: 'deal.created', dealId: DEAL, customerId: CUSTOMER }],
    ['conversation.updated', { type: 'conversation.updated', conversationId: conversation().id }],
    ['resync', { type: 'resync' }],
  ])('reads the card of the customer again on %s', async (_, event) => {
    const api = signedIn(STAFF);
    withCustomer(api);
    renderAt(`/customers/${CUSTOMER}`);
    await screen.findByRole('heading', { name: 'Айгуль' });
    await opened();
    const reads = customerCalls(api).length;

    latest().deliver(event);

    await waitFor(() => expect(customerCalls(api).length).toBe(reads + 1));
  });

  it('reads the table of the deals again', async () => {
    const api = signedIn(STAFF);
    withDeals(api);
    renderAt('/deals');
    await screen.findByRole('table', { name: 'Сделки' });
    await opened();
    const reads = listCalls(api).length;

    latest().deliver(UPDATED);

    await waitFor(() => expect(listCalls(api)).toHaveLength(reads + 1));
  });

  it('reads the counts of the deals again', async () => {
    const api = signedIn(STAFF);
    withDeals(api);
    renderAt('/deals');
    await screen.findByRole('table', { name: 'Сделки' });
    await opened();
    const countsBefore = api
      .calls()
      .filter((call) => call.route === 'GET /api/deals/counts').length;

    latest().deliver(UPDATED);

    await waitFor(() =>
      expect(api.calls().filter((call) => call.route === 'GET /api/deals/counts').length).toBe(
        countsBefore + 1,
      ),
    );
  });

  it('reads the queue of today again', async () => {
    const api = signedIn(STAFF);
    withToday(api);
    renderAt('/');
    await screen.findByRole('list', { name: 'Дела на сегодня' });
    await opened();
    const reads = todayCalls(api).length;

    latest().deliver(UPDATED);

    await waitFor(() => expect(todayCalls(api)).toHaveLength(reads + 1));
  });
});
```

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `pnpm vitest run apps/admin/src/customers apps/admin/src/pages/customer-page.spec.tsx apps/admin/src/realtime/realtime-customer.spec.tsx`

Expected: FAIL — нет файлов. Настоящий вывод: `Test Files  3 failed (3)`, `Tests  no tests`.

- [ ] **Step 3: Написать API панели, ключи, форму и страницу**

Создайте `apps/admin/src/api/customers.ts`:

```ts
import {
  type CrmTagsResponse,
  CrmTagsResponseSchema,
  type CustomerCard,
  CustomerCardSchema,
  type CustomerUpdate,
  type DealNoteCreate,
  type DealNoteView,
  DealNoteViewSchema,
} from '@amin/contracts';
import { apiRequest } from './client.js';

const customerPath = (id: string) => `/customers/${encodeURIComponent(id)}`;

export function getCustomer(id: string, signal?: AbortSignal): Promise<CustomerCard> {
  return apiRequest(customerPath(id), { schema: CustomerCardSchema, signal });
}

/** Answers with the card as it is after the change. */
export function updateCustomer(id: string, change: CustomerUpdate): Promise<CustomerCard> {
  return apiRequest(customerPath(id), {
    method: 'PATCH',
    body: change,
    schema: CustomerCardSchema,
  });
}

export function addCustomerNote(id: string, body: DealNoteCreate): Promise<DealNoteView> {
  return apiRequest(`${customerPath(id)}/notes`, {
    method: 'POST',
    body,
    schema: DealNoteViewSchema,
  });
}

/** The tags to suggest for what is being typed. */
export function suggestTags(prefix: string, signal?: AbortSignal): Promise<CrmTagsResponse> {
  return apiRequest(`/crm/tags?prefix=${encodeURIComponent(prefix)}`, {
    schema: CrmTagsResponseSchema,
    signal,
  });
}
```

Создайте `apps/admin/src/customers/use-customer.ts`:

```ts
import type { CustomerUpdate, DealNoteCreate } from '@amin/contracts';
import { useDebouncedValue } from '@mantine/hooks';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { addCustomerNote, getCustomer, suggestTags, updateCustomer } from '../api/customers.js';
import { deleteDealNote } from '../api/deals.js';
import { crmTagsKey, customerCardKey } from '../deals/deals-keys.js';

export function useCustomer(id: string) {
  return useQuery({
    queryKey: customerCardKey(id),
    queryFn: ({ signal }) => getCustomer(id, signal),
  });
}

/** A change answers with the card: it is kept as is. */
export function useUpdateCustomer(id: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (change: CustomerUpdate) => updateCustomer(id, change),
    onSuccess: (card) => client.setQueryData(customerCardKey(id), card),
  });
}

export function useAddCustomerNote(id: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: DealNoteCreate) => addCustomerNote(id, body),
    onSuccess: () => client.invalidateQueries({ queryKey: customerCardKey(id) }),
  });
}

export function useDeleteCustomerNote(id: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (noteId: string) => deleteDealNote(noteId),
    onSuccess: () => client.invalidateQueries({ queryKey: customerCardKey(id) }),
  });
}

/** How long the input settles before the suggestions are asked for. */
const TAGS_DEBOUNCE_MS = 200;

/** The tags to suggest: only while something is typed. */
export function useCrmTags(typed: string) {
  const [prefix] = useDebouncedValue(typed.trim().toLowerCase(), TAGS_DEBOUNCE_MS);
  return useQuery({
    queryKey: crmTagsKey(prefix),
    queryFn: ({ signal }) => suggestTags(prefix, signal),
    enabled: prefix !== '',
    staleTime: 30_000,
  });
}
```

Создайте `apps/admin/src/customers/customer-card.ts`:

```ts
import { CUSTOMER_TAG_MAX, type CustomerCard, type CustomerUpdate } from '@amin/contracts';

/** The form of a customer: what the manager types, before it is a request. */
export interface CustomerDraft {
  /** An empty string is no source. */
  source: string;
  sourceNote: string;
  tags: readonly string[];
}

export const draftOf = (card: CustomerCard): CustomerDraft => ({
  source: card.source ?? '',
  sourceNote: card.sourceNote ?? '',
  tags: card.tags,
});

/**
 * As the server keeps them: lower case, trimmed, no longer than the limit (a paste goes past the
 * field's own), without repeats, without empties.
 */
export const normalTags = (tags: readonly string[]): string[] => [
  ...new Set(
    tags
      .map((tag) => Array.from(tag.trim().toLowerCase()).slice(0, CUSTOMER_TAG_MAX).join(''))
      .filter((tag) => tag !== ''),
  ),
];

const sameTags = (a: readonly string[], b: readonly string[]): boolean =>
  [...a].sort().join('\n') === [...b].sort().join('\n');

export const sameDraft = (a: CustomerDraft, b: CustomerDraft): boolean =>
  a.source === b.source && a.sourceNote === b.sourceNote && sameTags(a.tags, b.tags);

/**
 * What a colleague saved goes into the fields the manager did not touch. The tags are merged: what
 * the manager added and took away, over what the colleague saved.
 */
export function rebaseDraft(
  draft: CustomerDraft,
  base: CustomerDraft,
  fresh: CustomerDraft,
): CustomerDraft {
  const added = draft.tags.filter((tag) => !base.tags.includes(tag));
  const removed = base.tags.filter((tag) => !draft.tags.includes(tag));
  return {
    source: draft.source === base.source ? fresh.source : draft.source,
    sourceNote: draft.sourceNote === base.sourceNote ? fresh.sourceNote : draft.sourceNote,
    tags: normalTags([...fresh.tags.filter((tag) => !removed.includes(tag)), ...added]),
  };
}

/** The request: only what differs; an emptied field is null. */
export function draftChange(base: CustomerDraft, draft: CustomerDraft): CustomerUpdate {
  const change: CustomerUpdate = {};
  if (draft.source !== base.source) {
    change.source =
      draft.source === '' ? null : (draft.source as NonNullable<CustomerCard['source']>);
  }
  const note = draft.sourceNote.trim();
  if (note !== base.sourceNote) change.sourceNote = note === '' ? null : note;
  if (!sameTags(draft.tags, base.tags)) change.tags = [...draft.tags];
  return change;
}
```

Создайте `apps/admin/src/customers/customer-profile-form.tsx`:

```tsx
import {
  CUSTOMER_SOURCE_NOTE_MAX,
  CUSTOMER_SOURCES,
  CUSTOMER_TAG_MAX,
  CUSTOMER_TAGS_MAX,
  type CustomerCard,
} from '@amin/contracts';
import {
  Alert,
  Button,
  Group,
  NativeSelect,
  Stack,
  TagsInput,
  TextInput,
  Title,
} from '@mantine/core';
import { type FormEvent, useState } from 'react';
import { dealErrorMessage } from '../deals/deals-error.js';
import { useDealsTranslation } from '../deals/deals-i18n.js';
import { draftChange, draftOf, normalTags, rebaseDraft, sameDraft } from './customer-card.js';
import { useCrmTags, useUpdateCustomer } from './use-customer.js';

/**
 * The source of a customer and the tags: one form, one request, only what changed. What the card
 * says changes under the form when a colleague saves: the fields not touched take it, the tags
 * are merged, in the other fields what the manager typed stays (as the details of a deal do).
 */
export function CustomerProfileForm({ card }: { card: CustomerCard }) {
  const { t, common } = useDealsTranslation();
  const update = useUpdateCustomer(card.customer.id);
  const [base, setBase] = useState(() => draftOf(card));
  const [draft, setDraft] = useState(base);
  const [typed, setTyped] = useState('');
  const fresh = draftOf(card);
  if (!sameDraft(fresh, base)) {
    setBase(fresh);
    setDraft(rebaseDraft(draft, base, fresh));
  }
  const suggestions = useCrmTags(typed);
  const change = draftChange(base, draft);
  const empty = Object.keys(change).length === 0;
  const tooMany = draft.tags.length > CUSTOMER_TAGS_MAX;

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (empty || tooMany) return;
    update.mutate(change, {
      onSuccess: (saved) => {
        const now = draftOf(saved);
        setBase(now);
        setDraft(now);
      },
    });
  };

  return (
    <form onSubmit={onSubmit} noValidate>
      <Stack gap="xs">
        <Title order={4}>{t('customer.profile.title')}</Title>
        <NativeSelect
          label={t('customer.profile.source')}
          value={draft.source}
          data={[
            { value: '', label: t('customer.profile.sourceNone') },
            ...CUSTOMER_SOURCES.map((value) => ({ value, label: t(`sources.${value}`) })),
          ]}
          onChange={(event) => setDraft({ ...draft, source: event.currentTarget.value })}
        />
        <TextInput
          label={t('customer.profile.sourceNote')}
          maxLength={CUSTOMER_SOURCE_NOTE_MAX}
          value={draft.sourceNote}
          onChange={(event) => setDraft({ ...draft, sourceNote: event.currentTarget.value })}
        />
        <TagsInput
          label={t('customer.profile.tags')}
          description={t('customer.profile.tagsHint', { max: CUSTOMER_TAGS_MAX })}
          error={
            tooMany ? t('customer.profile.tagsTooMany', { max: CUSTOMER_TAGS_MAX }) : undefined
          }
          value={[...draft.tags]}
          data={(suggestions.data?.tags ?? []).filter((tag) => !draft.tags.includes(tag))}
          maxTags={CUSTOMER_TAGS_MAX}
          maxLength={CUSTOMER_TAG_MAX}
          searchValue={typed}
          onSearchChange={setTyped}
          onChange={(next) => setDraft({ ...draft, tags: normalTags(next) })}
        />
        {update.error && (
          <Alert color="red" role="alert">
            {dealErrorMessage(update.error, t, common)}
          </Alert>
        )}
        <Group>
          <Button
            type="submit"
            size="compact-sm"
            disabled={empty || tooMany}
            loading={update.isPending}
          >
            {t('customer.profile.save')}
          </Button>
        </Group>
      </Stack>
    </form>
  );
}
```

Создайте `apps/admin/src/deals/notes-block.tsx`:

```tsx
import { CUSTOMER_NOTE_MAX, type DealNoteView } from '@amin/contracts';
import {
  Alert,
  Button,
  CloseButton,
  Group,
  Paper,
  Stack,
  Text,
  Textarea,
  Title,
} from '@mantine/core';
import { useState } from 'react';
import { useCurrentManager } from '../auth/session.js';
import { formatDateTime } from '../format.js';
import { dealErrorMessage } from './deals-error.js';
import { useDealsTranslation } from './deals-i18n.js';

interface AddNote {
  mutate(body: { text: string }, options: { onSuccess: () => void }): void;
  isPending: boolean;
  error: unknown;
}

interface RemoveNote {
  mutate(noteId: string): void;
  isPending: boolean;
  error: unknown;
}

/**
 * The notes of a customer, newest first (section 4.2), on the card of a deal and on the card of the
 * customer. Only its author or an administrator deletes one; there is no editing. `remark` tells what
 * the small line beside the author says, when there is more to say.
 */
export function NotesBlock({
  notes,
  add,
  remove,
  remark,
}: {
  notes: readonly DealNoteView[];
  add: AddNote;
  remove: RemoveNote;
  remark?: (note: DealNoteView) => string | undefined;
}) {
  const { t, common } = useDealsTranslation();
  const me = useCurrentManager();
  const [text, setText] = useState('');
  const trimmed = text.trim();
  const mayDelete = (note: DealNoteView) =>
    me.data?.role === 'admin' || (note.manager !== null && note.manager.id === me.data?.id);
  const error = add.error ?? remove.error;

  return (
    <Stack gap="xs">
      <Title order={4}>{t('drawer.notes.title')}</Title>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (trimmed === '') return;
          add.mutate({ text: trimmed }, { onSuccess: () => setText('') });
        }}
      >
        <Stack gap="xs">
          <Textarea
            label={t('drawer.notes.new')}
            rows={2}
            maxLength={CUSTOMER_NOTE_MAX}
            value={text}
            onChange={(event) => setText(event.currentTarget.value)}
          />
          <Group>
            <Button
              type="submit"
              size="compact-sm"
              disabled={trimmed === ''}
              loading={add.isPending}
            >
              {t('drawer.notes.add')}
            </Button>
          </Group>
        </Stack>
      </form>
      {error !== null && error !== undefined && (
        <Alert color="red" role="alert">
          {dealErrorMessage(error, t, common)}
        </Alert>
      )}
      {notes.length === 0 ? (
        <Text c="dimmed">{t('drawer.notes.empty')}</Text>
      ) : (
        <Stack gap="xs" component="ul" style={{ listStyle: 'none', padding: 0, margin: 0 }}>
          {notes.map((note) => {
            const said = remark?.(note);
            return (
              <Paper key={note.id} component="li" withBorder p="xs">
                <Group justify="space-between" wrap="nowrap" align="flex-start">
                  <Text size="xs" c="dimmed">
                    {t('drawer.notes.by', {
                      who: note.manager?.name ?? t('actors.manager'),
                      date: formatDateTime(note.createdAt),
                    })}
                    {said !== undefined && ` · ${said}`}
                  </Text>
                  {mayDelete(note) && (
                    <CloseButton
                      size="sm"
                      aria-label={t('drawer.notes.delete')}
                      disabled={remove.isPending}
                      onClick={() => remove.mutate(note.id)}
                    />
                  )}
                </Group>
                <Text size="sm" style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
                  {note.text}
                </Text>
              </Paper>
            );
          })}
        </Stack>
      )}
    </Stack>
  );
}
```

Замените содержимое `apps/admin/src/deals/deal-notes.tsx`:

```tsx
import type { DealCard } from '@amin/contracts';
import { useDealsTranslation } from './deals-i18n.js';
import { NotesBlock } from './notes-block.js';
import { useAddDealNote, useDeleteDealNote } from './use-deal.js';

/** The notes of the customer on the card of a deal: a note written here also remembers the deal. */
export function DealNotes({ card }: { card: DealCard }) {
  const { t } = useDealsTranslation();
  const add = useAddDealNote(card.id);
  const remove = useDeleteDealNote(card.id);
  return (
    <NotesBlock
      notes={card.notes}
      add={add}
      remove={remove}
      remark={(note) => (note.dealId === card.id ? undefined : t('drawer.notes.otherDeal'))}
    />
  );
}
```

Создайте `apps/admin/src/customers/customer-sections.tsx`:

```tsx
import type { CustomerCard } from '@amin/contracts';
import { Anchor, Badge, Group, Paper, Stack, Text, Title } from '@mantine/core';
import { Link } from 'react-router';
import { amountText, NOTHING, STAGE_COLOR, tripDates } from '../deals/deal-text.js';
import { useDealsTranslation } from '../deals/deals-i18n.js';
import { NotesBlock } from '../deals/notes-block.js';
import { formatDateTime } from '../format.js';
import { useAddCustomerNote, useDeleteCustomerNote } from './use-customer.js';

/** Every conversation of the customer, each a link to its page. */
export function CustomerConversations({ card }: { card: CustomerCard }) {
  const { t, common } = useDealsTranslation();
  return (
    <Stack gap="xs">
      <Title order={4}>{t('customer.conversations')}</Title>
      {card.conversations.length === 0 ? (
        <Text c="dimmed">{t('customer.noConversations')}</Text>
      ) : (
        card.conversations.map((chat) => (
          <Paper key={chat.id} withBorder p="xs">
            <Group justify="space-between" wrap="wrap" gap="xs">
              <Anchor component={Link} to={`/conversations/${chat.id}`} fw={600}>
                {common(`conversations.channels.${chat.channel}`)}
              </Anchor>
              <Group gap={6}>
                <Badge variant="light" color="gray">
                  {common(`conversations.modes.${chat.mode}`)}
                </Badge>
                <Badge variant="outline" color="gray">
                  {common(`conversations.statuses.${chat.status}`)}
                </Badge>
                {chat.lastMessageAt !== null && (
                  <Text size="xs" c="dimmed">
                    {formatDateTime(chat.lastMessageAt)}
                  </Text>
                )}
              </Group>
            </Group>
          </Paper>
        ))
      )}
    </Stack>
  );
}

/** Every deal of the customer, newest first; a click opens the card of the deal beside the page. */
export function CustomerDeals({ card }: { card: CustomerCard }) {
  const { t } = useDealsTranslation();
  return (
    <Stack gap="xs">
      <Title order={4}>{t('customer.deals')}</Title>
      {card.deals.length === 0 ? (
        <Text c="dimmed">{t('customer.noDeals')}</Text>
      ) : (
        card.deals.map((deal) => (
          <Paper key={deal.id} withBorder p="xs">
            <Group justify="space-between" wrap="wrap" gap="xs">
              <Stack gap={0} style={{ minWidth: 0, flex: '1 1 14rem' }}>
                <Anchor
                  component={Link}
                  to={`?deal=${deal.id}`}
                  fw={600}
                  style={{ overflowWrap: 'anywhere' }}
                >
                  {deal.destination ?? t(`stages.${deal.stage}`)}
                </Anchor>
                <Text size="sm" c="dimmed">
                  {tripDates(deal)}
                </Text>
              </Stack>
              <Group gap={6}>
                {amountText(deal) !== NOTHING && <Text size="sm">{amountText(deal)}</Text>}
                <Badge variant="light" color={STAGE_COLOR[deal.stage]}>
                  {t(`stages.${deal.stage}`)}
                </Badge>
              </Group>
            </Group>
          </Paper>
        ))
      )}
    </Stack>
  );
}

/** The notes on the card of the customer: written here, they remember no deal. */
export function CustomerNotes({ card }: { card: CustomerCard }) {
  const add = useAddCustomerNote(card.customer.id);
  const remove = useDeleteCustomerNote(card.customer.id);
  return <NotesBlock notes={card.notes} add={add} remove={remove} />;
}
```

Создайте `apps/admin/src/pages/customer-page.tsx`:

```tsx
import { CustomerErrorCode, formatPhoneNumber, type CustomerCard } from '@amin/contracts';
import {
  Alert,
  Anchor,
  Avatar,
  Button,
  Center,
  Group,
  Loader,
  Stack,
  Text,
  Title,
} from '@mantine/core';
import { Suspense, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { isApiRequestError } from '../api/client.js';
import { errorMessage } from '../api/error-message.js';
import { customerTitle } from '../conversations/conversation-text.js';
import { CustomerNameEditor } from '../conversations/customer-name.js';
import { CustomerProfileForm } from '../customers/customer-profile-form.js';
import {
  CustomerConversations,
  CustomerDeals,
  CustomerNotes,
} from '../customers/customer-sections.js';
import { useCustomer } from '../customers/use-customer.js';
import { useDealsTranslation } from '../deals/deals-i18n.js';
import { lazySection } from '../layout/section-boundary.js';

/** The card of a deal: the conversation with it is heavy, a file of its own. */
const DealDrawer = lazySection(() =>
  import('../deals/deal-drawer.js').then((module) => module.DealDrawer),
);

function Profile({ card }: { card: CustomerCard }) {
  const { t, common } = useDealsTranslation();
  const { customer } = card;
  const title = customerTitle(customer, common);
  const erased = customer.erasedAt !== null;
  return (
    <Group align="flex-start" wrap="nowrap">
      <Avatar
        src={customer.avatarUrl}
        alt={common('conversations.customer.avatar')}
        size="lg"
        radius="xl"
      />
      <Stack gap={4} style={{ minWidth: 0 }}>
        <Title order={2} style={{ overflowWrap: 'anywhere' }}>
          {title}
        </Title>
        {customer.phone !== null && title !== formatPhoneNumber(customer.phone) && (
          <Text c="dimmed">{formatPhoneNumber(customer.phone)}</Text>
        )}
        {customer.whatsappName !== null && customer.whatsappName !== title && (
          <Text size="sm" c="dimmed" style={{ overflowWrap: 'anywhere' }}>
            {common('conversations.customer.whatsappName', { name: customer.whatsappName })}
          </Text>
        )}
        {!erased && (
          <CustomerNameEditor conversationId={card.conversations[0]?.id} customer={customer} />
        )}
        {erased && card.source !== null && (
          <Text size="sm">
            {t('customer.profile.source')}: {t(`sources.${card.source}`)}
          </Text>
        )}
      </Stack>
    </Group>
  );
}

/**
 * The card of a customer (stage 8, part 8; the spec of the CRM, section 8.6): the name and the
 * number, the source, the tags, the notes, every conversation and every deal; `?deal=<id>` opens
 * the card of a deal beside it. A file of its own. An erased customer: the accounts only.
 */
export function CustomerPage() {
  const { t, common } = useDealsTranslation();
  const { id = '' } = useParams();
  const [params, setParams] = useSearchParams();
  const customer = useCustomer(id);
  const dealParam = params.get('deal');
  const selected = dealParam === '' ? null : dealParam;
  // The card's file is asked for the first time a deal is chosen; then it stays, closes and opens.
  const [drawerWanted, setDrawerWanted] = useState(selected !== null);
  if (selected !== null && !drawerWanted) setDrawerWanted(true);

  const back = (
    <Anchor component={Link} to="/deals" size="sm">
      {t('customer.back')}
    </Anchor>
  );

  if (customer.data === undefined && !customer.isError) {
    return (
      <Center py="xl">
        <Loader aria-label={common('app.loading')} />
      </Center>
    );
  }
  if (customer.data === undefined) {
    return (
      <Stack align="flex-start">
        {back}
        <Alert color="red" role="alert">
          {isApiRequestError(customer.error, CustomerErrorCode.notFound)
            ? t('customer.notFound')
            : errorMessage(customer.error, common)}
        </Alert>
        <Button onClick={() => void customer.refetch()}>{common('errors.retry')}</Button>
      </Stack>
    );
  }

  const card = customer.data;
  const erased = card.customer.erasedAt !== null;
  return (
    <Stack>
      {back}
      <Profile card={card} />
      {erased && <Alert color="gray">{t('customer.erased')}</Alert>}
      {!erased && <CustomerProfileForm card={card} />}
      {!erased && <CustomerNotes card={card} />}
      <CustomerConversations card={card} />
      <CustomerDeals card={card} />
      {drawerWanted && (
        <Suspense fallback={null}>
          <DealDrawer
            id={selected}
            onClose={() => {
              const next = new URLSearchParams(params);
              next.delete('deal');
              setParams(next);
            }}
          />
        </Suspense>
      )}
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

edit('apps/admin/src/app.tsx', [
    ("const LeadsPage = lazySection(() =>\n",
     "const CustomerPage = lazySection(() =>\n  import('./pages/customer-page.js').then((module) => module.CustomerPage),\n);\nconst LeadsPage = lazySection(() =>\n"),
    ('        <Route path="leads" element={<LeadsPage />} />\n',
     '        <Route path="customers/:id" element={<CustomerPage />} />\n        <Route path="leads" element={<LeadsPage />} />\n'),
])
edit('apps/admin/src/deals/deals-keys.ts', [
    ("/** The queue «Сегодня» (stage 8, part 7): under DEALS_KEY, so `resync` reads it again too. */\n",
     "export const customerCardsKey = () => [...DEALS_KEY, 'customer'] as const;\nexport const customerCardKey = (id: string) => [...customerCardsKey(), id] as const;\nexport const crmTagsKey = (prefix: string) => [...DEALS_KEY, 'tags', prefix] as const;\n/** The queue «Сегодня» (stage 8, part 7): under DEALS_KEY, so `resync` reads it again too. */\n"),
])
edit('apps/admin/src/realtime/use-realtime.ts', [
    ("""  DEALS_KEY,
  dealCardKey,
  dealCardsKey,
""", """  customerCardKey,
  customerCardsKey,
  DEALS_KEY,
  dealCardKey,
  dealCardsKey,
"""),
    ("""    case 'conversation.updated':
      add(conversationListsKey());
      add(conversationKey(event.conversationId));
      add(todayKey());
""", """    case 'conversation.updated':
      add(conversationListsKey());
      add(conversationKey(event.conversationId));
      add(customerCardsKey());
      add(todayKey());
"""),
    ("""      add(dealCardKey(event.dealId));
      add(todayKey());
      return;
    // The notes are the customer's: an open card shows them.
    case 'customer.updated':
      add(dealCardsKey());
      return;
""", """      add(dealCardKey(event.dealId));
      add(customerCardKey(event.customerId));
      add(todayKey());
      return;
    // The notes, the tags, the source, the name of a customer, or an erasure: every card and list
    // that names the customer.
    case 'customer.updated':
      add(dealListsKey());
      add(dealCountsKey());
      add(dealCardsKey());
      add(customerCardKey(event.customerId));
      add(todayKey());
      return;
"""),
])
edit('apps/admin/src/conversations/use-conversations.ts', [
    ("""export function useCustomerName(conversationId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ customerId, name }: { customerId: string; name: string }) =>
      setCustomerName(customerId, name),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: conversationKey(conversationId) });
      void client.invalidateQueries({ queryKey: conversationListsKey() });
    },
  });
}
""", """export function useCustomerName(conversationId?: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ customerId, name }: { customerId: string; name: string }) =>
      setCustomerName(customerId, name),
    onSuccess: (_saved, { customerId }) => {
      if (conversationId !== undefined) {
        void client.invalidateQueries({ queryKey: conversationKey(conversationId) });
      }
      void client.invalidateQueries({ queryKey: conversationListsKey() });
      void client.invalidateQueries({ queryKey: customerCardKey(customerId) });
    },
  });
}
"""),
    ("} from '../api/conversations.js';\n",
     "} from '../api/conversations.js';\nimport { customerCardKey } from '../deals/deals-keys.js';\n"),
])
edit('apps/admin/src/conversations/customer-name.tsx', [
    ("""  conversationId: string;
  customer: ConversationSummary['customer'];""",
     """  /** The conversation to read again; the card of a customer may have none. */
  conversationId?: string | undefined;
  customer: ConversationSummary['customer'];"""),
])
edit('apps/admin/src/conversations/conversation-thread.tsx', [
    ("import { Alert, Avatar, Button, Center, Group, Loader, Stack, Text, Title } from '@mantine/core';\n",
     "import {\n  Alert,\n  Anchor,\n  Avatar,\n  Button,\n  Center,\n  Group,\n  Loader,\n  Stack,\n  Text,\n  Title,\n} from '@mantine/core';\n"),
    ("import { useTranslation } from 'react-i18next';\n",
     "import { useTranslation } from 'react-i18next';\nimport { Link } from 'react-router';\n"),
    ("""              {!erased && (
                <CustomerNameEditor conversationId={current.id} customer={current.customer} />
              )}
""", """              {!erased && (
                <CustomerNameEditor conversationId={current.id} customer={current.customer} />
              )}
              {!erased && (
                <Anchor component={Link} to={`/customers/${current.customer.id}`} size="sm">
                  {t('conversations.customer.card')}
                </Anchor>
              )}
"""),
])
edit('apps/admin/src/deals/deal-drawer.tsx', [
    ("""        {!erased && (
          <Anchor component={Link} to={`/conversations/${card.conversationId}`} size="sm">
            {t('drawer.openConversation')}
          </Anchor>
        )}
""", """        {!erased && (
          <Group gap="md">
            <Anchor component={Link} to={`/customers/${card.customer.id}`} size="sm">
              {t('drawer.openCustomer')}
            </Anchor>
            <Anchor component={Link} to={`/conversations/${card.conversationId}`} size="sm">
              {t('drawer.openConversation')}
            </Anchor>
          </Group>
        )}
"""),
    ("          <Title order={3}>{title}</Title>\n",
     "          <Title order={3} style={{ overflowWrap: 'anywhere' }}>\n            {title}\n          </Title>\n"),
])
edit('apps/admin/src/i18n/ru.ts', [
    ("      avatar: 'Фото профиля',\n", "      avatar: 'Фото профиля',\n      card: 'Карточка клиента',\n"),
])
edit('apps/admin/src/i18n/ru-deals.ts', [
    ("    openConversation: 'Открыть диалог',\n",
     "    openConversation: 'Открыть диалог',\n    openCustomer: 'Карточка клиента',\n"),
    ("  drawer: {\n    title: 'Сделка',\n",
     """  // The card of a customer (stage 8, part 8), on the same namespace.
  customer: {
    back: 'К сделкам',
    notFound: 'Такого клиента нет.',
    erased: 'Данные клиента удалены. Остался учёт сделок.',
    conversations: 'Диалоги',
    noConversations: 'Диалогов нет.',
    deals: 'Сделки клиента',
    noDeals: 'Сделок нет.',
    profile: {
      title: 'Источник и метки',
      source: 'Источник',
      sourceNone: 'Не указан',
      sourceNote: 'Уточнение',
      tags: 'Метки',
      tagsHint: 'До {{max}} меток. Enter добавляет метку.',
      tagsTooMany: 'Меток больше {{max}}: коллега добавил свои. Уберите лишние, чтобы сохранить.',
      save: 'Сохранить',
    },
  },
  drawer: {
    title: 'Сделка',
"""),
])
print('edited')
PY
```

Expected: `edited`.

- [ ] **Step 4: Убедиться, что тесты проходят, и прежние тесты заметок и переписки**

Run: `pnpm vitest run apps/admin/src/customers apps/admin/src/pages/customer-page.spec.tsx apps/admin/src/realtime/realtime-customer.spec.tsx apps/admin/src/realtime/realtime-today.spec.tsx apps/admin/src/pages/deal-drawer.spec.tsx apps/admin/src/pages/deal-drawer-actions.spec.tsx apps/admin/src/pages/conversation-name.spec.tsx apps/admin/src/pages/conversation-erase.spec.tsx apps/admin/src/pages/conversation-profile.spec.tsx`

Expected: все проходят. Настоящий вывод: `Test Files  9 passed (9)`, `Tests  89 passed (89)`.

- [ ] **Step 5: Типы и коммит**

Run: `pnpm --filter @amin/admin exec tsc --noEmit -p tsconfig.json`

Expected: без ошибок. Настоящий вывод: `код 0`.

```bash
git add apps/admin
git commit -m "feat(admin): the card of a customer, the way to it, the live updates of a customer

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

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
    ("| `PATCH /customers/:id` | `tags`, `source`, `sourceNote` |\n",
     "| `PATCH /customers/:id` | `tags`, `source`, `sourceNote` |\n| `POST /customers/:id/notes` | Заметка на клиенте, без сделки **[решение автора]** |\n"),
    ("Имя и номер (правка имени — существующая), источник, метки, заметки, все диалоги со ссылками, все сделки со стадией и суммой; «Объединить с…» (часть 9).\n",
     "Имя и номер (правка имени — существующая), источник, метки, заметки, все диалоги со ссылками, все сделки со стадией и суммой; «Объединить с…» (часть 9).\n"
     "\nУточнения части 8 **[решение автора]**:\n\n"
     "- `PATCH /customers/:id` заменяет весь список меток; метки — нижний регистр, без пробелов по краям, без управляющих символов, дубли схлопываются до проверки предела 20.\n"
     "- `PATCH` берёт клиента `FOR NO KEY UPDATE`: транзакция пишет строку клиента и заменяет метки, двое сохраняющих одновременно не наберут больше предела. Диалогов и сделок она не трогает. Заметка — клиент `FOR KEY SHARE`, как в `POST /deals/:id/notes`.\n"
     "- Заметка из карточки клиента — `POST /customers/:id/notes`: сделку не помнит, `touched_at` сделок не двигает.\n"
     "- `GET /crm/tags?prefix=` — только строки меток, первые 20 по алфавиту; панель спрашивает их только при вводе.\n"
     "- Заметок на карточке — последние 100; диалоги и сделки — все, новые сделки сверху.\n"
     "- Сделка на карточке открывается сбоку, `?deal=<id>`. Ссылка на клиента — в карточке сделки и на странице диалога, у стёртого клиента её нет.\n"
     "- Стёртый клиент: `GET` отдаёт пустые имена, `source` (категория), диалоги и сделки; меток и заметок не запрашивает; `PATCH` и заметка — 409 `DEAL_CUSTOMER_ERASED`.\n"
     "- Отключённый менеджер — ничей только в очереди «Сегодня».\n"),
    ("триггеры создаются **после** переноса данных. Панель читает строки через API.\n",
     "триггеры создаются **после** переноса данных. Панель читает строки через API. `customer.updated` объявляют также `PATCH /customers/:id` при смене источника, `PUT /customers/:id/name` и стирание; панель перечитывает по нему таблицу сделок, карточки и очередь **[решение автора]**.\n"),
    ("| 62 | Окно 7 дней от последнего слова клиента у AiIdleSource (`AI_IDLE_WINDOW_DAYS`), старше — дело ведёт `deal_stuck` (открытая сделка, кроме `paid` и `in_trip`), без такой сделки клиент только непрочитан в «Диалогах». При AI вкл., контакте в правиле, `ai_due_at IS NULL` и слове старше `whatsapp.maxReplyAgeMinutes` — `late_message` | 6 |\n",
     "| 62 | Окно 7 дней от последнего слова клиента у AiIdleSource (`AI_IDLE_WINDOW_DAYS`), старше — дело ведёт `deal_stuck` (открытая сделка, кроме `paid` и `in_trip`), без такой сделки клиент только непрочитан в «Диалогах». При AI вкл., контакте в правиле, `ai_due_at IS NULL` и слове старше `whatsapp.maxReplyAgeMinutes` — `late_message` | 6 |\n"
     "| 63 | Заметка из карточки клиента — `POST /customers/:id/notes`, сделку не помнит | 7, 8.6 |\n"
     "| 64 | `PATCH` заменяет весь список меток; нижний регистр, дубли схлопываются до предела 20; управляющие символы — 400 | 8.6 |\n"
     "| 65 | `PATCH /customers/:id` блокирует клиента `FOR NO KEY UPDATE`, диалогов не трогает; заметка — `FOR KEY SHARE` | 8.6 |\n"
     "| 66 | `GET /crm/tags`: только строки меток, первые 20 по алфавиту, панель спрашивает при вводе | 8.6 |\n"
     "| 67 | Заметок на карточке 100; диалоги и сделки — все; сделка открывается сбоку | 8.6 |\n"
     "| 68 | Стёртый клиент: имена пусты, `source` и учёт сделок остаются, меток и заметок нет, правки — 409 | 8.6, 11.1 |\n"
     "| 69 | `customer.updated` также при смене источника, имени и стирании; панель перечитывает таблицу, карточки и очередь | 9 |\n"
     "| 70 | Отключённый менеджер ничей только в очереди «Сегодня» | 6 |\n"
     "| 71 | Текст `/privacy`: заметки, метки и источник среди данных, заметки и метки удаляются, остаётся только общая отметка источника без связи с именем и номером; редакция 2026-11-10; текст утверждён владельцем 2026-11-10 вместе с фразой про источник | 11 |\n"),
])
edit('docs/superpowers/specs/2026-10-05-travel-platform-design.md', [
    ("| Клиенты | Профиль, история диалогов, поисков и заявок; объединение дублей |\n",
     "| Клиенты | Карточка клиента `/customers/:id` (этап 8), общего списка нет — клиентов находят через «Сделки» и диалоги: имя и номер, источник, метки, заметки, все диалоги и все сделки; объединение дублей (этап 8, часть 9) |\n"),
    ("| `GET /customers`, `GET /customers/:id`, `POST /customers/:id/merge` | Клиенты, объединение дублей |\n",
     "| `GET /customers/:id`, `PATCH /customers/:id`, `POST /customers/:id/notes`, `GET /crm/tags` | Карточка клиента (этап 8): метки (`tags`, весь список), источник, заметка на клиенте, подсказки меток по префиксу. У стёртого клиента — только учёт сделок, правки отвергаются |\n"
     "| `POST /customers/:id/merge` | Объединение дублей (этап 8, часть 9) |\n"),
])
edit('docs/superpowers/plans/2026-11-09-stage-8/README.md', [
    ("| Часть 7 | Шапка рамки на 375 px переносится поверх заголовка страницы | Отдельная мелкая правка |\n",
     "| Часть 7 | Шапка рамки на 375 px переносится поверх заголовка страницы | Отдельная мелкая правка |\n"
     "| Часть 8 | Фильтр «мои и ничьи» на «Сделках» (`assignee=mine_or_none`) считает отключённого менеджера ответственным: это только очередь «Сегодня» считает его ничьим (`inAudience`) | Отдельная мелкая правка |\n"
     "| Часть 8 | Объединение: метки двух клиентов вместе могут превысить 20 — обрезать или отказать; `PATCH /customers/:id` держит клиента `FOR NO KEY UPDATE` | Часть 9 |\n"
     "| Часть 8 | Карточка клиента без подтверждения удаляет заметку, как карточка сделки (`notes-block.tsx`) | Отдельная мелкая правка |\n"
     "| Часть 8 | `PUT /customers/:id/name` блокирует клиента, потом диалоги, а AI — диалог, потом клиента: взаимоблокировка при одновременной записи (редко: AI пишет клиента при согласии и смене языка; данные не теряются, один запрос 500). Разнести запись клиента и обновление диалогов на две транзакции | Раздел 8 карты |\n"
     "| Часть 8 | Объединение: спецификация 11.3 называет `source`, но не `source_note`: переносить их парой. `customer_tags` удаляется каскадом вместе с клиентом, а `customer_notes` — нет: метки переносить `INSERT … ON CONFLICT DO NOTHING` до удаления второго клиента | Часть 9 |\n"
     "| Часть 8 | Форме и заметкам на `customer-page.tsx` нужен `key={card.customer.id}`, когда объединение станет вести с карточки на карточку: иначе незаписанное в форме сольётся в другого клиента | Часть 9 |\n"),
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

Expected: код 0 или разобранные падения только под нагрузкой. Настоящий результат (один полный прогон, на `34f2ac6` с правками документов задачи 5): типы, линтер и формат прошли; `Tests  1 failed | 4404 passed (4405)`, `Test Files  1 failed | 446 passed (447)`. Упал только `samo-prices.spec.ts › a large answer › is read within a few tens of milliseconds` — из списка падений под нагрузкой; отдельно с `--maxWorkers=2` `Test Files  1 passed (1)`, `Tests  60 passed (60)`. `pnpm build` из-за этого в прогоне не запускался (шаг 4). Полный прогон не повторялся (`PROCESS.md`, один раз у автора), его делает CI.

- [ ] **Step 4: Сборка, размер основного файла, e2e**

```bash
pnpm build > /dev/null && main=$(grep -o 'assets/index-[^"]*\.js' apps/admin/dist/index.html) && echo "$main $(gzip -9 -c "apps/admin/dist/$main" | wc -c)"; ls apps/admin/dist/assets | grep -E 'customer-page'; grep -l 'Источник и метки' apps/admin/dist/assets/index-*.js; bash scripts/e2e-smoke.sh
```

Expected: основной файл — не больше чем на 1 000 байт `gzip -9` больше числа до части (`135864`, сборка `main` перед задачей 1); есть отдельный файл `customer-page-…js`; `grep -l` не называет основной файл (тексты страницы — в ленивом файле); `e2e-smoke` зелёный. Настоящий вывод: `pnpm build` — код 0; `assets/index-CRTkxi-K.js   136221` (+357 байт при пределе 1 000); отдельный файл `customer-page-3-4-VvMv.js`, 5 613 байт `gzip -9`; `grep -l` основной файл не назвал; `migrate: "applied":48`, `e2e exit: 0 4 passed`, `web exit: 0`, `error lines: 0`.

- [ ] **Step 5: Сверка файлов с планом**

Run: `node "/Users/gulbadam/Desktop/Own/untitled folder/.superpowers/stage3-wip/plan-tools/check-files.mjs" docs/superpowers/plans/2026-11-09-stage-8/08-customer-card.md .`

Expected: `0 problem(s)`. Настоящий вывод: `21 files, 0 problem(s)`.

- [ ] **Step 6: Коммит**

```bash
git add docs apps packages
git commit -m "docs(crm): the card of a customer in the specs, the carry-overs of part 8, the numbers of the plan

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```
