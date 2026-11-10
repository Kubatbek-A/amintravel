# Этап 8, часть 7а. «Сегодня»: клиенты, которых никто не обслуживает — Implementation Plan

> **For agentic workers:** порядок работы — только `docs/superpowers/PROCESS.md`. План применяется автором один раз к рабочей ветке; эта ветка и сливается. Повторно план не применять.

**Основа.** `main` `6597536` (части 1–7 CRM слиты). Рабочая ветка `stage-8-today-ai-off`. **Миграции нет.**

**Goal:** диалог в режиме `ai`, на который AI не ответит, потому что AI выключен (`ai.enabled = false`) или контакт вне разрешённого списка, виден в «Сегодня» как «клиент ждёт» с понятной причиной. Решение владельца 2026-11-10; закрывает строку раздела 5 карты.

**Architecture:** один новый источник `apps/api/src/deals/today-sources/ai-idle.source.ts` (`AiIdleSource`, вид `customer_waiting`, тот же приоритет) поверх общей выборки `conversationRowsQuery`. Причины — два новых значения поля `attention` только в контракте очереди (`TODAY_ATTENTIONS`); в базе и в контракте диалога меток нет.

**Tech Stack:** TypeScript 6, NestJS, Drizzle ORM 0.45, PostgreSQL 18, Vitest 5, zod 4. Новых зависимостей и переменных окружения нет.

**Spec:** `docs/superpowers/specs/2026-11-09-crm-funnel-design.md` — раздел 6; карта: `docs/superpowers/plans/2026-11-09-stage-8/README.md`, раздел 5.

**Откуда взят код плана.** Текст написан сразу с полным кодом; код отдельно не собирался. Затем план применён один раз (`apply-step.mjs`), коммит на задачу; числа и падения ниже — из этого прогона.

**Как определяется дело, и почему так.** Метка `attention` не ставится (`ai-turns.ts`: у `disabled` и `not_listed` нет записи в `ATTENTION_OF`, и этот файл менять нельзя), значит дело определяется при чтении — по состоянию диалога и настройкам этого момента. Проверки — те же и в том же порядке, что в `#gate` `ai-turns.ts`:

- База: диалог открыт, режим `ai`, метки нет (иначе дело уже показывает `CustomerWaitingSource`), `last_message_at = last_customer_message_at` — последнее слово за клиентом (как у `customer_waiting` в режиме `human`), и оно младше `AI_IDLE_WINDOW_DAYS` (7 дней): клиента старше окна ведёт `deal_stuck` (открытая сделка, кроме `paid` и `in_trip`), иначе он только непрочитан в «Диалогах».
- `ai.enabled = false` — дело у любого такого диалога, причина `ai_disabled`, правило не смотрится (как в `#gate`: `disabled` раньше `not_listed`).
- `ai.enabled = true` — дело только у диалога, контакт которого правило канала не пропускает, причина `ai_not_listed`. У WhatsApp правило — разрешённые номера или «Отвечать всем» с исключениями, у Instagram — имена `INSTAGRAM_ALLOWED_USERNAMES` или `*`.
- `ai.enabled = true`, контакт допущен, `ai_due_at IS NULL`, нет хода под живой арендой, последнее слово клиента старше `whatsapp.maxReplyAgeMinutes` — AI не ответит (`#gate`: `late`), причина `late_message` (`aiMissedQuery`).

Настройки читаются один раз на запрос через кэш (`SettingsService.get`, `ContactPolicy.cachedRule` — как вебхук): запрос базы на настройки не чаще раза в 30 с на процесс и один на всех одновременных; очередь и так читается не чаще раза в 3 с на вкладку.

**Два места правила.** `ruleAddresses` работает над уже прочитанными идентичностями в коде; источнику нужен предикат в SQL: фильтр кодом после `LIMIT` терял бы строки, а без `LIMIT` — читал бы все кандидаты на каждый запрос (порядка 5 000 на наборе раздела 12). Поэтому SQL-выражение `refused` написано по веткам `ruleAddresses`, а расхождение ловит тест на настоящей базе: таблица правил и идентичностей сверяется с самим `ruleAdmits` (задача 2).

**Решения части** (спецификация их не задаёт; каждое — **[решение автора]**, строка в разделе 17 спецификации):

| Что | Значение | Почему |
| --- | --- | --- |
| Причины | `ai_disabled`, `ai_not_listed` — только в `TODAY_ATTENTIONS` очереди | Значение в `CONVERSATION_ATTENTIONS` потребовало бы миграции (проверка столбца) и правки путей AI, а метки в базе нет |
| Тексты | «Ждёт менеджера: AI выключен», «Контакт вне списка: ответить из админки нельзя» + время, как у меток | Причина ai_not_listed — это правило платформы: ответ из админки заблокирован, снять дело можно закрытием диалога |
| Менеджер взял диалог | Источник дело снимает; пока менеджер не ответил, остаётся обычное «клиент ждёт» у ответственного (режим `human`, последнее слово клиента — правило раздела 6) | Клиент всё ещё ждёт ответа; менять поведение `CustomerWaitingSource` здесь незачем. В очереди «ничьих» дела больше нет |
| AI снова включён | Дело уходит сразу, только пока AI ещё может ответить (младше whatsapp.maxReplyAgeMinutes); старше, ход не назначен — дело снова в очереди с причиной late_message, чтобы клиента не потеряли. | Старый вопрос сам AI не подхватит: ответит менеджер |
| Менеджер вернул диалог AI | Дело остаётся или появляется: сразу, если слово старше whatsapp.maxReplyAgeMinutes, иначе после этого срока, с причиной late_message | Возврат не назначает ход, AI не ответит; снять дело можно ответом или закрытием |
| `Сегодня` и кэш настроек | Изменение настроек видно в пределах кэша (до 60 с в другом процессе, сразу в том, что её записал) | Как у `crm.stuckDays*`; для запросов, где важна свежесть (отправка), `ContactPolicy.rule` остаётся |
| Индекс | Не добавляется | Замер задачи 3: с окном 7 дней источник читается за 15–17 мс, очередь целиком 64–80 мс при цели 100; частичный индекс убрал бы `Seq Scan` (4,9 → 0,55 мс) и сэкономил около 5 мс, этого не нужно |
| Тестовый чат | Ничего не требуется | Он не хранится в `conversations` (`ai_runs.source = 'test_chat'`, диалога нет) |

**Известное ограничение.** Сообщение, пришедшее при выключенном AI, новый ход AI не получает; после включения оно видно в очереди как late_message, а AI ответит только на следующее сообщение. Записано в «Переносы» карты; менять пути AI здесь нельзя. Дела, появившиеся при выключении AI у всех диалогов сразу, — ожидаемо: это и есть то, что просил владелец. Новые сообщения контакта вне правила канала не сохраняются (conversations-store.ts): показать их очередь не может; в ней только диалоги, контакт которых был допущен раньше.

**Что не меняется.** `apps/api/src/ai/**`, `apps/api/src/channels/message-sender.ts`, `apps/api/src/channels/outgoing-messages.ts`, `apps/api/src/conversations/conversations-store.ts`: `git diff main` пуст. `CustomerWaitingSource` и остальные источники не меняются; добавление — одна строка в `deals-admin.module.ts`.

**Отступления при применении** (внесены в текст плана): форма Prettier в `today-ai-idle.int-spec.ts`; предикат `refused` сразу был написан через `exists` по строке, замер задачи 3 показал `JIT` на запросе (оценка стоимости `exists` на каждую строку, +20 мс), заменён на `in (select …)` — план без `JIT`, поведение то же (матрица прошла заново).

**Цель скорости.** Числа проверки при `load` ниже 4, медиана трёх чтений, мс: вариант «HEAD» 115,5 / 102,5 / 97,8; «Окно 7 дней» 83,5 / 71,3 / 64,1; «Окно + `inAudience` части 8» 90,3 / 69,9 / 65,3; «Окно + M2 + `inAudience` части 8» 83,4 / 66,2 / 83,8 («мои и ничьи» / «все» / «все, AI вкл. и список»); вывод: цель выполнена окном 7 дней, ограничение 1 000 строк не нужно. Итоговый замер — в задаче 3. Порог в тесте не менялся.

**Часть готова, когда** задачи закоммичены, `pnpm check` — код 0 (или разобранные известные падения под нагрузкой), `pnpm build && bash scripts/e2e-smoke.sh` — зелёный, `check-files.mjs` — 0 проблем, замер задачи 3 записан.

## Global Constraints

1. Пути AI и отправки не меняются (см. выше). Константы из них читать можно.
2. В журнал — только id, коды и числа.
3. Миграции нет.

## Review Focus

1. **Согласие с `#gate`** (задача 2): `refused` против `ruleAddresses`, порядок `disabled` → `not_listed`, идентичности только канала диалога.
2. **Нет мигания** (задача 2): при включённом AI и контакте из правила дела нет, пока AI может ответить.
3. **Скорость** (задача 3): строки при выключенном AI — худший случай; `EXPLAIN`.
4. **Кэш настроек** (задача 2): `get` и `cachedRule`, а не `rule` и `current`.

---
### Task 1: Контракт и слова

**Files:**
- Modify: `packages/contracts/src/today.ts`, `packages/contracts/src/today.spec.ts`, `apps/admin/src/i18n/ru.ts`, `apps/admin/src/today/today-text.spec.ts`

- [ ] **Step 1: Убедиться, что основа — та, на которой написан план**

```bash
git log --oneline -1 | cut -c1-7
```

Expected: `6597536`. Настоящий вывод: `6597536`.

- [ ] **Step 2: Написать падающие тесты**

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

edit('packages/contracts/src/today.spec.ts', [
    ("import { describe, expect, it } from 'vitest';\nimport {\n  TODAY_ITEMS_MAX,\n",
     "import { describe, expect, it } from 'vitest';\nimport { CONVERSATION_ATTENTIONS } from './conversations.js';\nimport {\n  TODAY_ATTENTIONS,\n  TODAY_ITEMS_MAX,\n"),
    ("  it('reads an item with a deal, and one without', () => {\n",
     "  it('tells why the AI does not answer, beyond the marks of a conversation', () => {\n"
     "    expect(TODAY_ATTENTIONS).toEqual([...CONVERSATION_ATTENTIONS, 'ai_disabled', 'ai_not_listed']);\n"
     "    const counts = { customer_waiting: 1, handed_over: 0, deal_stuck: 0, payment_due: 0 };\n"
     "    for (const attention of ['ai_disabled', 'ai_not_listed']) {\n"
     "      expect(\n"
     "        TodayResponseSchema.safeParse({ items: [{ ...ITEM, attention }], counts, total: 1 })\n"
     "          .success,\n"
     "      ).toBe(true);\n"
     "    }\n"
     "    expect(\n"
     "      TodayResponseSchema.safeParse({\n"
     "        items: [{ ...ITEM, attention: 'other' }],\n"
     "        counts,\n"
     "        total: 1,\n"
     "      }).success,\n"
     "    ).toBe(false);\n"
     "  });\n\n"
     "  it('reads an item with a deal, and one without', () => {\n"),
])
edit('apps/admin/src/today/today-text.spec.ts', [
    ("  it('says a conversation was handed over', () => {\n",
     "  it('says the AI is off, or the contact is off its list', () => {\n"
     "    expect(\n"
     "      reasonText(todayItem({ since: at(12 * MINUTE), attention: 'ai_disabled' }), NOW, t, common),\n"
     "    ).toBe('Ждёт менеджера: AI выключен, 12 мин');\n"
     "    expect(\n"
     "      reasonText(todayItem({ since: at(3 * HOUR), attention: 'ai_not_listed' }), NOW, t, common),\n"
     "    ).toBe('Контакт вне списка: ответить из админки нельзя, 3 ч');\n"
     "  });\n\n"
     "  it('says a conversation was handed over', () => {\n"),
])
print('edited')
PY
```

Expected: `edited`. Настоящий вывод: `edited`.

Run: `pnpm vitest run packages/contracts/src/today.spec.ts apps/admin/src/today/today-text.spec.ts`

Expected: FAIL — нет `TODAY_ATTENTIONS`, нет значений в перечне, нет текстов. Настоящий вывод: `Test Files  2 failed (2)`, `Tests  2 failed | 11 passed (13)`.

- [ ] **Step 3: Значения и слова**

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

edit('packages/contracts/src/today.ts', [
    ("export type TodayScope = (typeof TODAY_SCOPES)[number];\n",
     "export type TodayScope = (typeof TODAY_SCOPES)[number];\n"
     "\n"
     "/**\n"
     " * Why the AI could not answer: the marks of a conversation (`CONVERSATION_ATTENTIONS`), and what\n"
     " * only this queue tells — `ai_disabled` (`ai.enabled` is off), `ai_not_listed` (the contact is off\n"
     " * the rule of its channel). These two are not marks: a skipped turn leaves none (`ai-turns.ts`).\n"
     " */\n"
     "export const TODAY_ATTENTIONS = [\n"
     "  ...CONVERSATION_ATTENTIONS,\n"
     "  'ai_disabled',\n"
     "  'ai_not_listed',\n"
     "] as const;\n"
     "export type TodayAttention = (typeof TODAY_ATTENTIONS)[number];\n"),
    ("  attention: z.enum(CONVERSATION_ATTENTIONS).nullable(),\n",
     "  attention: z.enum(TODAY_ATTENTIONS).nullable(),\n"),
])
edit('apps/admin/src/i18n/ru.ts', [
    ("    // By the mark of a conversation (CONVERSATION_ATTENTIONS, @amin/contracts).\n",
     "    // By the mark of a conversation (CONVERSATION_ATTENTIONS, @amin/contracts); `ai_disabled` and\n"
     "    // `ai_not_listed` are the reasons only the queue «Сегодня» gives (TODAY_ATTENTIONS).\n"),
    ("      ai_failed: 'Ждёт менеджера: AI не смог ответить',\n",
     "      ai_failed: 'Ждёт менеджера: AI не смог ответить',\n"
     "      ai_disabled: 'Ждёт менеджера: AI выключен',\n"
     "      ai_not_listed: 'Контакт вне списка: ответить из админки нельзя',\n"),
])
print('edited')
PY
```

Expected: `edited`. Настоящий вывод: `edited`.

- [ ] **Step 4: Проверить**

Run: `pnpm --filter @amin/contracts build && pnpm --filter @amin/api typecheck && pnpm --filter @amin/admin typecheck && pnpm vitest run packages/contracts/src/today.spec.ts apps/admin/src/today/today-text.spec.ts apps/admin/src/pages/conversation-attention.spec.tsx`

Expected: PASS. Настоящий вывод: `Test Files  3 passed (3)`, `Tests  15 passed (15)`; типы `@amin/api` и `@amin/admin` прошли.

- [ ] **Step 5: Коммит**

```bash
git add packages/contracts/src/today.ts packages/contracts/src/today.spec.ts apps/admin/src/i18n/ru.ts apps/admin/src/today/today-text.spec.ts
git commit -q -m "feat(crm): the reasons of the queue: the AI is off, the contact is off its list

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
git log --oneline -1 | cut -c1-7
```

Настоящий вывод: `039d00b`.

---
### Task 2: Источник `AiIdleSource`

**Files:**
- Create: `apps/api/src/deals/today-sources/ai-idle.source.ts`, `apps/api/test/today-ai-idle.int-spec.ts`
- Modify: `apps/api/src/deals/deals-admin.module.ts`, `apps/api/test/today.int-spec.ts`

- [ ] **Step 1: Написать падающий тест**

Создайте `apps/api/test/today-ai-idle.int-spec.ts`:

```ts
import { type TodayResponse, TodayResponseSchema } from '@amin/contracts';
import { eq } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, inject, it } from 'vitest';
import {
  type ContactPolicy,
  type ContactRule,
  ruleAdmits,
} from '../src/conversations/contact-policy.js';
import {
  aiTurns,
  type Channel,
  conversations,
  customerIdentities,
  customers,
  deals,
  type IdentityKind,
  messages,
} from '../src/db/schema.js';
import { AiIdleSource } from '../src/deals/today-sources/ai-idle.source.js';
import type { SettingsService } from '../src/settings/settings.service.js';
import type { SignedInManager } from './support/auth.js';
import { DealWorld } from './support/deal-world.js';

const NOW = Date.now();
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const ago = (ms: number) => new Date(NOW - ms);

const PHONE = '996555000111';
const OTHER = '996555000222';
const DISABLED = 'ai_disabled';
const NOT_LISTED = 'ai_not_listed';

type ChatValues = Partial<typeof conversations.$inferInsert>;
type Identity = { channel: Channel; kind: IdentityKind; externalId: string };

const wa = (kind: IdentityKind, externalId: string): Identity => ({
  channel: 'whatsapp',
  kind,
  externalId,
});
const ig = (kind: IdentityKind, externalId: string): Identity => ({
  channel: 'instagram',
  kind,
  externalId,
});
const NOBODY: ContactRule = { kind: 'list', numbers: [] };
/** Words the AI may still answer: within `whatsapp.maxReplyAgeMinutes`. */
const JUST_WRITTEN = { lastCustomerMessageAt: ago(MINUTE), lastMessageAt: ago(MINUTE) };

/** Every branch of `ruleAddresses`, against the SQL of the source. */
const RULE_CASES: readonly {
  name: string;
  channel: Channel;
  rule: ContactRule;
  identities: readonly Identity[];
}[] = [
  {
    name: 'list: a listed number',
    channel: 'whatsapp',
    rule: { kind: 'list', numbers: [PHONE] },
    identities: [wa('phone', PHONE)],
  },
  {
    name: 'list: another number',
    channel: 'whatsapp',
    rule: { kind: 'list', numbers: [OTHER] },
    identities: [wa('phone', PHONE)],
  },
  {
    name: 'list: one of two numbers',
    channel: 'whatsapp',
    rule: { kind: 'list', numbers: [OTHER] },
    identities: [wa('phone', PHONE), wa('phone', OTHER)],
  },
  { name: 'list: empty', channel: 'whatsapp', rule: NOBODY, identities: [wa('phone', PHONE)] },
  {
    name: 'list: a LID alone',
    channel: 'whatsapp',
    rule: { kind: 'list', numbers: [PHONE] },
    identities: [wa('lid', '12345')],
  },
  {
    name: 'list: no identity',
    channel: 'whatsapp',
    rule: { kind: 'list', numbers: [PHONE] },
    identities: [],
  },
  {
    name: 'all: a number',
    channel: 'whatsapp',
    rule: { kind: 'all', excluded: [] },
    identities: [wa('phone', PHONE)],
  },
  {
    name: 'all: an excluded number',
    channel: 'whatsapp',
    rule: { kind: 'all', excluded: [PHONE] },
    identities: [wa('phone', PHONE)],
  },
  {
    name: 'all: one of two numbers excluded',
    channel: 'whatsapp',
    rule: { kind: 'all', excluded: [PHONE] },
    identities: [wa('phone', PHONE), wa('phone', OTHER)],
  },
  {
    name: 'all: a LID alone',
    channel: 'whatsapp',
    rule: { kind: 'all', excluded: [PHONE] },
    identities: [wa('lid', '12345')],
  },
  {
    name: 'all: no identity',
    channel: 'whatsapp',
    rule: { kind: 'all', excluded: [] },
    identities: [],
  },
  {
    name: 'usernames: listed, with an IGSID',
    channel: 'instagram',
    rule: { kind: 'usernames', usernames: ['amin'] },
    identities: [ig('instagram', '77'), ig('instagram_username', 'amin')],
  },
  {
    name: 'usernames: not listed',
    channel: 'instagram',
    rule: { kind: 'usernames', usernames: ['amin'] },
    identities: [ig('instagram', '77'), ig('instagram_username', 'other')],
  },
  {
    name: 'usernames: an IGSID without a username',
    channel: 'instagram',
    rule: { kind: 'usernames', usernames: ['amin'] },
    identities: [ig('instagram', '77')],
  },
  {
    name: 'usernames: listed, without an IGSID',
    channel: 'instagram',
    rule: { kind: 'usernames', usernames: ['amin'] },
    identities: [ig('instagram_username', 'amin')],
  },
  {
    name: 'usernames: empty',
    channel: 'instagram',
    rule: { kind: 'usernames', usernames: [] },
    identities: [ig('instagram', '77'), ig('instagram_username', 'amin')],
  },
  {
    name: 'everyone: an IGSID',
    channel: 'instagram',
    rule: { kind: 'everyone' },
    identities: [ig('instagram', '77')],
  },
  {
    name: 'everyone: no IGSID',
    channel: 'instagram',
    rule: { kind: 'everyone' },
    identities: [ig('instagram_username', 'amin')],
  },
  {
    name: 'everyone: only an identity of WhatsApp',
    channel: 'instagram',
    rule: { kind: 'everyone' },
    identities: [wa('phone', PHONE)],
  },
];

describe('GET /today: a customer nobody answers', () => {
  let world: DealWorld;
  const changed = new Set<string>();

  const read = async (query = '', as?: SignedInManager | null): Promise<TodayResponse> => {
    const response = await world.call('GET', `/today${query}`, { as });
    expect(response.statusCode).toBe(200);
    return TodayResponseSchema.parse(response.json());
  };
  const update = async (id: string, values: ChatValues) => {
    await world.db.update(conversations).set(values).where(eq(conversations.id, id));
  };
  /** A conversation of the AI in which the customer spoke last, nothing else about it. */
  const unanswered = async (values: ChatValues = {}) => {
    const conversation = await world.fixtures.conversation({ name: 'Айгуль' });
    await update(conversation.id, {
      lastCustomerMessageAt: ago(HOUR),
      lastMessageAt: ago(HOUR),
      ...values,
    });
    return conversation;
  };
  const identify = async (customerId: string, identities: readonly Identity[]) => {
    if (identities.length === 0) return;
    await world.db
      .insert(customerIdentities)
      .values(identities.map((identity) => ({ ...identity, customerId })));
  };
  const set = async (key: string, value: unknown) => {
    const response = await world.call('PUT', `/settings/${key}`, {
      as: world.admin,
      body: { value },
    });
    expect(response.statusCode).toBe(200);
    changed.add(key);
  };
  const managerSaid = async (conversationId: string, occurredAt: Date) => {
    await world.db.insert(messages).values({
      conversationId,
      channel: 'whatsapp',
      direction: 'out',
      author: 'manager',
      type: 'text',
      text: 'x',
      occurredAt,
      status: 'sent',
    });
    await update(conversationId, { lastMessageAt: occurredAt });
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

  afterEach(async () => {
    for (const key of changed) {
      await world.call('DELETE', `/settings/${key}`, { as: world.admin });
    }
    changed.clear();
  });

  describe('the AI is off', () => {
    it('is a case, from the last message of the customer', async () => {
      const conversation = await unanswered();

      const { items, counts, total } = await read();

      expect(total).toBe(1);
      expect(items[0]).toMatchObject({
        kind: 'customer_waiting',
        conversationId: conversation.id,
        attention: DISABLED,
        since: ago(HOUR).toISOString(),
      });
      expect(counts.customer_waiting).toBe(1);
    });

    it('is the reason, whatever the rule of the contact', async () => {
      const conversation = await unanswered();
      await identify(conversation.customerId, [wa('phone', PHONE)]);
      await set('whatsapp.allowedNumbers', [PHONE]);

      const { items } = await read();

      expect(items[0]!.attention).toBe(DISABLED);
    });

    it('is no case when the last word is not the customer’s', async () => {
      await unanswered({ lastMessageAt: ago(MINUTE) });

      await expect(read()).resolves.toMatchObject({ total: 0 });
    });

    it('is a case only within the window of the customer’s last word', async () => {
      const inside = await unanswered({
        lastCustomerMessageAt: ago(6 * DAY),
        lastMessageAt: ago(6 * DAY),
      });
      await unanswered({ lastCustomerMessageAt: ago(8 * DAY), lastMessageAt: ago(8 * DAY) });

      const { items, total } = await read();

      expect(total).toBe(1);
      expect(items[0]!.conversationId).toBe(inside.id);
    });

    it('leaves a customer past the window to the stuck deal', async () => {
      const deal = await world.deal('discovery');
      await update(deal.conversation.id, {
        lastCustomerMessageAt: ago(8 * DAY),
        lastMessageAt: ago(8 * DAY),
      });
      await world.db
        .update(deals)
        .set({ stageChangedAt: ago(8 * DAY), touchedAt: ago(8 * DAY) })
        .where(eq(deals.id, deal.id));

      const { items, total } = await read();

      expect(total).toBe(1);
      expect(items[0]).toMatchObject({ kind: 'deal_stuck', dealId: deal.id });
    });

    it('is no case without a message of the customer', async () => {
      await world.fixtures.conversation({ name: 'Айгуль' });

      await expect(read()).resolves.toMatchObject({ total: 0 });
    });
  });

  describe('the contact is off the rule of its channel', () => {
    it('is a case for a number not on the list', async () => {
      await set('ai.enabled', true);
      await set('whatsapp.allowedNumbers', [OTHER]);
      const conversation = await unanswered();
      await identify(conversation.customerId, [wa('phone', PHONE)]);

      const { items } = await read();

      expect(items).toHaveLength(1);
      expect(items[0]).toMatchObject({ attention: NOT_LISTED, since: ago(HOUR).toISOString() });
    });

    it('is a case when the list is empty', async () => {
      await set('ai.enabled', true);
      const conversation = await unanswered();
      await identify(conversation.customerId, [wa('phone', PHONE)]);

      await expect(read()).resolves.toMatchObject({ total: 1 });
    });

    it('is a case of an excluded number while «Отвечать всем» is on', async () => {
      await set('ai.enabled', true);
      await set('whatsapp.answerAll', true);
      await set('whatsapp.excludedNumbers', [PHONE]);
      const conversation = await unanswered();
      await identify(conversation.customerId, [wa('phone', PHONE)]);

      const { items } = await read();

      expect(items[0]!.attention).toBe(NOT_LISTED);
    });

    it('is a case of Instagram when its usernames are not configured', async () => {
      await set('ai.enabled', true);
      await set('whatsapp.answerAll', true);
      const conversation = await unanswered({ channel: 'instagram' });
      await identify(conversation.customerId, [ig('instagram', '77')]);

      const { items } = await read();

      expect(items[0]!.attention).toBe(NOT_LISTED);
    });

    it.each(RULE_CASES)('$name', async ({ channel, rule, identities }) => {
      const conversation = await unanswered({ channel, ...JUST_WRITTEN });
      await identify(conversation.customerId, identities);
      const source = sourceOf(true, { whatsapp: NOBODY, instagram: NOBODY, [channel]: rule });

      const rows = await source.items({ scope: 'all', managerId: world.manager.manager.id }, 100);

      const admitted = ruleAdmits(
        rule,
        identities.filter((identity) => identity.channel === channel),
      );
      expect(rows.map((row) => row.conversationId)).toEqual(admitted ? [] : [conversation.id]);
      if (!admitted) expect(rows[0]!.attention).toBe(NOT_LISTED);
    });

    /** The settings only from the cache: anything else fails the test. */
    const sourceOf = (enabled: boolean, rules: Record<Channel, ContactRule>) =>
      new AiIdleSource(
        world.db,
        {
          get: (key: string) => Promise.resolve(key === 'ai.enabled' ? enabled : 30),
          current: () => Promise.reject(new Error('read per request')),
        } as unknown as SettingsService,
        {
          cachedRule: (channel: Channel) => Promise.resolve(rules[channel]),
          rule: () => Promise.reject(new Error('read per request')),
        } as unknown as ContactPolicy,
      );
  });

  describe('the AI answers', () => {
    it('is no case for a listed number', async () => {
      await set('ai.enabled', true);
      await set('whatsapp.allowedNumbers', [PHONE]);
      const conversation = await unanswered(JUST_WRITTEN);
      await identify(conversation.customerId, [wa('phone', PHONE)]);

      await expect(read()).resolves.toMatchObject({ total: 0 });
    });

    it('is no case while «Отвечать всем» is on', async () => {
      await set('ai.enabled', true);
      await set('whatsapp.answerAll', true);
      const conversation = await unanswered(JUST_WRITTEN);
      await identify(conversation.customerId, [wa('phone', PHONE)]);

      await expect(read()).resolves.toMatchObject({ total: 0 });
    });

    it('is a case again once the AI will not answer it any more', async () => {
      await set('ai.enabled', true);
      await set('whatsapp.allowedNumbers', [PHONE]);
      const conversation = await unanswered();
      await identify(conversation.customerId, [wa('phone', PHONE)]);

      const { items, total } = await read();

      expect(total).toBe(1);
      expect(items[0]).toMatchObject({
        kind: 'customer_waiting',
        conversationId: conversation.id,
        attention: 'late_message',
        since: ago(HOUR).toISOString(),
      });
    });

    it('is no case while a turn of the AI is still due', async () => {
      await set('ai.enabled', true);
      await set('whatsapp.allowedNumbers', [PHONE]);
      const conversation = await unanswered({
        aiDueAt: ago(MINUTE),
        aiSeriesStartedAt: ago(2 * MINUTE),
      });
      await identify(conversation.customerId, [wa('phone', PHONE)]);

      await expect(read()).resolves.toMatchObject({ total: 0 });
    });

    const turnOf = async (leaseUntil: Date) => {
      await set('ai.enabled', true);
      await set('whatsapp.allowedNumbers', [PHONE]);
      const conversation = await unanswered();
      await identify(conversation.customerId, [wa('phone', PHONE)]);
      await world.db.insert(aiTurns).values({
        conversationId: conversation.id,
        leaseUntil,
        restarts: 0,
      });
    };

    it('is no case while a turn of the AI is running', async () => {
      await turnOf(new Date(Date.now() + MINUTE));

      await expect(read()).resolves.toMatchObject({ total: 0 });
    });

    it('is a case when the worker of the turn is gone', async () => {
      await turnOf(ago(MINUTE));

      const { items } = await read();

      expect(items[0]).toMatchObject({ attention: 'late_message' });
    });

    it('leaves the queue when the AI is switched on', async () => {
      const conversation = await unanswered(JUST_WRITTEN);
      await identify(conversation.customerId, [wa('phone', PHONE)]);
      await expect(read()).resolves.toMatchObject({ total: 1 });

      await set('ai.enabled', true);
      await set('whatsapp.allowedNumbers', [PHONE]);

      await expect(read()).resolves.toMatchObject({ total: 0 });
    });
  });

  describe('when it ends', () => {
    it('is no longer nobody’s when a manager takes the conversation', async () => {
      const conversation = await unanswered();

      const taken = await world.call('POST', `/conversations/${conversation.id}/takeover`);
      expect(taken.statusCode).toBe(200);

      const { items } = await read();
      expect(items).toHaveLength(1);
      expect(items[0]).toMatchObject({
        kind: 'customer_waiting',
        attention: null,
        assignedManager: { id: world.manager.manager.id },
      });
      await expect(read('', world.admin)).resolves.toMatchObject({ total: 0 });
    });

    it('ends when a manager answers', async () => {
      const conversation = await unanswered();

      await managerSaid(conversation.id, ago(MINUTE));

      await expect(read()).resolves.toMatchObject({ total: 0 });
    });

    it('ends when a manager who took it answers', async () => {
      const conversation = await unanswered();
      await world.call('POST', `/conversations/${conversation.id}/takeover`);

      await managerSaid(conversation.id, ago(MINUTE));

      await expect(read()).resolves.toMatchObject({ total: 0 });
    });

    it('is no case for a closed conversation', async () => {
      await unanswered({ status: 'closed' });

      await expect(read()).resolves.toMatchObject({ total: 0 });
    });

    it('is no case for an erased customer', async () => {
      const conversation = await unanswered();
      await world.db
        .update(customers)
        .set({ erasedAt: new Date() })
        .where(eq(customers.id, conversation.customerId));

      await expect(read()).resolves.toMatchObject({ total: 0 });
    });
  });

  describe('with the other cases', () => {
    it('leaves a conversation marked for a manager to its mark', async () => {
      await unanswered({ attention: 'ai_failed', attentionAt: ago(2 * HOUR) });

      const { items, total } = await read();

      expect(total).toBe(1);
      expect(items[0]).toMatchObject({
        attention: 'ai_failed',
        since: ago(2 * HOUR).toISOString(),
      });
    });

    it('is one case for a deal, from the longer wait of its conversations', async () => {
      const deal = await world.deal('discovery');
      await update(deal.conversation.id, {
        lastCustomerMessageAt: ago(HOUR),
        lastMessageAt: ago(HOUR),
      });
      await world.db.insert(conversations).values({
        customerId: deal.customerId,
        channel: 'instagram',
        mode: 'ai',
        lastCustomerMessageAt: ago(2 * HOUR),
        lastMessageAt: ago(2 * HOUR),
      });

      const { items, total } = await read();

      expect(total).toBe(1);
      expect(items[0]).toMatchObject({
        dealId: deal.id,
        attention: DISABLED,
        since: ago(2 * HOUR).toISOString(),
      });
    });

    it('is held by the holder of the conversation', async () => {
      await unanswered({ assignedManagerId: world.manager.manager.id });

      await expect(read('', world.admin)).resolves.toMatchObject({ total: 0 });
      await expect(read('?scope=all', world.admin)).resolves.toMatchObject({ total: 1 });
      await expect(read()).resolves.toMatchObject({ total: 1 });
    });
  });
});
```

Run: `pnpm vitest run apps/api/test/today-ai-idle.int-spec.ts`

Expected: FAIL — нет файла `ai-idle.source.js`. Настоящий вывод: `Test Files  1 failed (1)`, `Tests  no tests`.

- [ ] **Step 2: Написать источник**

Создайте `apps/api/src/deals/today-sources/ai-idle.source.ts`:

```ts
import { Injectable } from '@nestjs/common';
import { inArray, type SQL, sql } from 'drizzle-orm';
import { ContactPolicy, type ContactRule } from '../../conversations/contact-policy.js';
import type { Db } from '../../db/client.js';
import { InjectDb } from '../../db/database.module.js';
import {
  aiTurns,
  type Channel,
  CHANNELS,
  conversations,
  customerIdentities,
  type IdentityKind,
} from '../../db/schema.js';
import { SettingsService } from '../../settings/settings.service.js';
import { conversationRowsQuery, fromConversations } from './today-rows.js';
import { TODAY_RANK, type TodayAudience, type TodayRow, type TodaySource } from './today-source.js';

/**
 * How long a case of this source lives after the customer's last word. Past it, an open deal (not
 * `paid` or `in_trip`) is `deal_stuck` from `crm.stuckDaysEarly` (5 days by default) on; a customer
 * without such a deal stays only unread in «Диалоги». Without the window, a word left unanswered in
 * any earlier spell of the AI being off comes back on top of the queue the next time it is off.
 */
export const AI_IDLE_WINDOW_DAYS = 7;

/** The AI's own conversation, without a mark, in which the customer spoke last, within the window. */
const UNANSWERED = sql`${conversations.status} = 'open' and ${conversations.mode} = 'ai' and ${conversations.attention} is null and ${conversations.lastMessageAt} = ${conversations.lastCustomerMessageAt} and ${conversations.lastCustomerMessageAt} > now() - make_interval(days => ${AI_IDLE_WINDOW_DAYS}::int)`;

const SINCE = sql<Date>`${conversations.lastCustomerMessageAt}`.mapWith(conversations.createdAt);

/**
 * The contact of the conversation is refused by the rule: the branches of `ruleAddresses` in SQL, as
 * the queue has to filter before its limit. The test `today-ai-idle.int-spec` holds the two together,
 * rule by rule. Only the identities of the channel of the conversation count, as in the turn.
 * `in (select …)`, not a correlated `exists`: the planner hashes it once, while `exists` is costed
 * per row and pushes the query over the threshold of JIT (+20 ms for nothing on the section 12 set).
 */
function refused(channel: Channel, rule: ContactRule): SQL {
  const has = (kind: IdentityKind, externalIds?: readonly string[]) => {
    const only =
      externalIds === undefined
        ? sql``
        : sql` and ${inArray(customerIdentities.externalId, [...externalIds])}`;
    return sql`${conversations.customerId} in (select ${customerIdentities.customerId} from ${customerIdentities} where ${customerIdentities.channel} = ${channel} and ${customerIdentities.kind} = ${kind}${only})`;
  };
  switch (rule.kind) {
    case 'list':
      return sql`not ${has('phone', rule.numbers)}`;
    case 'all':
      return sql`(${has('phone', rule.excluded)} or not (${has('phone')} or ${has('lid')}))`;
    case 'usernames':
      return sql`not (${has('instagram_username', rule.usernames)} and ${has('instagram')})`;
    case 'everyone':
      return sql`not ${has('instagram')}`;
  }
}

/** What the AI would decide right now: whether it is on, and the rule of each channel. */
export interface AiIdleState {
  readonly enabled: boolean;
  readonly rules: Readonly<Record<Channel, ContactRule>>;
}

function refusedByRules(rules: AiIdleState['rules']): SQL {
  return sql`(${sql.join(
    CHANNELS.map(
      (channel) =>
        sql`(${conversations.channel} = ${channel} and ${refused(channel, rules[channel])})`,
    ),
    sql` or `,
  )})`;
}

export function aiIdleQuery(db: Db, audience: TodayAudience, limit: number, state: AiIdleState) {
  const condition = state.enabled
    ? sql`${UNANSWERED} and ${refusedByRules(state.rules)}`
    : UNANSWERED;
  return conversationRowsQuery(db, audience, limit, condition, SINCE);
}

/** A turn under a live lease: the AI is answering. A lease run out is a worker gone, and counts for nothing. */
const TURN_RUNNING = sql`${conversations.id} in (select ${aiTurns.conversationId} from ${aiTurns} where ${aiTurns.status} = 'running' and ${aiTurns.leaseUntil} > now())`;

/**
 * The AI is on and the contact admitted, but nothing is due and the customer's last word is past
 * `whatsapp.maxReplyAgeMinutes`: the AI will not answer it (`#gate`: `late`), and only a new message
 * would bring a turn — the word that came while the AI was off, say. Not "this moment's" rule: a
 * turn still due (`ai_due_at`) is the worker's to answer or to mark.
 */
export function aiMissedQuery(
  db: Db,
  audience: TodayAudience,
  limit: number,
  rules: AiIdleState['rules'],
  maxReplyAgeMinutes: number,
) {
  const condition = sql`${UNANSWERED} and not ${refusedByRules(rules)} and ${conversations.aiDueAt} is null and not ${TURN_RUNNING} and ${conversations.lastCustomerMessageAt} < now() - make_interval(mins => ${maxReplyAgeMinutes}::int)`;
  return conversationRowsQuery(db, audience, limit, condition, SINCE);
}

/**
 * The customer spoke last and the AI will not answer: it is off, or the rule of the channel refuses
 * the contact. A skipped turn leaves no mark there (`ai-turns.ts`), so the case comes from the state
 * of the moment, not a stored mark; `disabled` is decided before the rule, as in the turn. The
 * settings come from the cache, as the webhook's do: one read for all the requests of a period.
 */
@Injectable()
export class AiIdleSource implements TodaySource {
  readonly kind = 'customer_waiting' as const;
  readonly rank = TODAY_RANK.customer_waiting;

  constructor(
    @InjectDb() private readonly db: Db,
    private readonly settings: SettingsService,
    private readonly policy: ContactPolicy,
  ) {}

  async items(audience: TodayAudience, limit: number): Promise<TodayRow[]> {
    const [enabled, maxReplyAgeMinutes, whatsapp, instagram] = await Promise.all([
      this.settings.get('ai.enabled'),
      this.settings.get('whatsapp.maxReplyAgeMinutes'),
      this.policy.cachedRule('whatsapp'),
      this.policy.cachedRule('instagram'),
    ]);
    const rules = { whatsapp, instagram };
    const [idle, missed] = await Promise.all([
      aiIdleQuery(this.db, audience, limit, { enabled, rules }),
      enabled ? aiMissedQuery(this.db, audience, limit, rules, maxReplyAgeMinutes) : [],
    ]);
    const attention: TodayRow['attention'] = enabled ? 'ai_not_listed' : 'ai_disabled';
    return [
      ...fromConversations(this.kind, idle).map((row) => ({ ...row, attention })),
      ...fromConversations(this.kind, missed).map((row) => ({
        ...row,
        attention: 'late_message' as const,
      })),
    ];
  }
}
```

- [ ] **Step 3: Подключить и поправить старый тест**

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

edit('apps/api/src/deals/deals-admin.module.ts', [
    ("import { Module } from '@nestjs/common';\n",
     "import { Module } from '@nestjs/common';\nimport { ConversationsModule } from '../conversations/conversations.module.js';\n"),
    ("import { CustomerWaitingSource } from './today-sources/customer-waiting.source.js';\n",
     "import { AiIdleSource } from './today-sources/ai-idle.source.js';\nimport { CustomerWaitingSource } from './today-sources/customer-waiting.source.js';\n"),
    ("const TODAY_SOURCE_CLASSES = [\n  CustomerWaitingSource,\n  FailedReplySource,\n",
     "const TODAY_SOURCE_CLASSES = [\n  CustomerWaitingSource,\n  AiIdleSource,\n  FailedReplySource,\n"),
    ("@Module({\n  controllers: [DealsController,",
     "@Module({\n  imports: [ConversationsModule],\n  controllers: [DealsController,"),
])
# With the AI off by default this conversation is a case now; the check moved to
# today-ai-idle.int-spec.ts, where the AI is on and the contact listed.
edit('apps/api/test/today.int-spec.ts', [
    ("    it('is not a conversation the AI answers', async () => {\n"
     "      await chat({ lastCustomerMessageAt: ago(HOUR), lastMessageAt: ago(HOUR) });\n"
     "\n"
     "      await expect(read()).resolves.toMatchObject({ total: 0 });\n"
     "    });\n\n", ""),
])
print('edited')
PY
```

Expected: `edited`. Настоящий вывод: `edited`.

- [ ] **Step 4: Проверить**

Run: `pnpm --filter @amin/api typecheck && pnpm vitest run apps/api/test/today.int-spec.ts apps/api/test/today-ai-idle.int-spec.ts`

Expected: PASS. Настоящий вывод (после исправлений проверки): `Test Files  2 passed (2)`, `Tests  99 passed (99)`; типы прошли (`today.int-spec` было 56, снята одна проверка, новых 44; проверка самой матрицы мутацией при первом применении, на 38 тестах: `or`→`and` в ветке `all` выражения `refused` — падает 4 из 38, откат).

- [ ] **Step 5: Коммит**

```bash
git add apps/api/src/deals/today-sources/ai-idle.source.ts apps/api/src/deals/deals-admin.module.ts apps/api/test/today-ai-idle.int-spec.ts apps/api/test/today.int-spec.ts
git commit -q -m "feat(crm): Today shows a customer the AI will not answer

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
git log --oneline -1 | cut -c1-7
```

Настоящий вывод: `9da5403`.

---
### Task 3: Скорость

**Files:**
- Modify: `apps/api/test/today-speed.int-spec.ts`

- [ ] **Step 1: Добавить источник и сценарии**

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

edit('apps/api/test/today-speed.int-spec.ts', [
    ("import { createDb, type Db } from '../src/db/client.js';\n",
     "import { ContactPolicy } from '../src/conversations/contact-policy.js';\nimport { createDb, type Db } from '../src/db/client.js';\n"),
    ("import {\n  CustomerWaitingSource,\n",
     "import { AiIdleSource, aiIdleQuery } from '../src/deals/today-sources/ai-idle.source.js';\nimport {\n  CustomerWaitingSource,\n"),
    ("  let reader: TodayReader;\n",
     "  let reader: TodayReader;\n  /** The AI on, a list of one number: every contact is off it. */\n  let listReader: TodayReader;\n"),
    ("    const settings = settingsStub({}) as unknown as SettingsService;\n"
     "    reader = new TodayReader(db, [\n"
     "      new CustomerWaitingSource(db),\n"
     "      new FailedReplySource(db),\n"
     "      new HandedOverSource(db),\n"
     "      new DealStuckSource(db, settings),\n"
     "      new PaymentDueSource(db, settings),\n"
     "    ]);\n",
     "    const readerOf = (values: Parameters<typeof settingsStub>[0]) => {\n"
     "      const settings = settingsStub(values) as unknown as SettingsService;\n"
     "      return new TodayReader(db, [\n"
     "        new CustomerWaitingSource(db),\n"
     "        new AiIdleSource(db, settings, new ContactPolicy(settings)),\n"
     "        new FailedReplySource(db),\n"
     "        new HandedOverSource(db),\n"
     "        new DealStuckSource(db, settings),\n"
     "        new PaymentDueSource(db, settings),\n"
     "      ]);\n"
     "    };\n"
     "    reader = readerOf({});\n"
     "    listReader = readerOf({ 'ai.enabled': true, 'whatsapp.allowedNumbers': [LISTED_NUMBER] });\n"),
    ("const RUNS = 3;\n",
     "const RUNS = 3;\n/** A number nobody in the set has but one customer. */\nconst LISTED_NUMBER = '996550000001';\n"),
    ("          SELECT customer_id, 'Клиент ' || i, '99655' || lpad(i::text, 7, '0') FROM seed\n      `);\n",
     "          SELECT customer_id, 'Клиент ' || i, '99655' || lpad(i::text, 7, '0') FROM seed\n      `);\n"
     "      await client.query(`\n"
     "        INSERT INTO customer_identities (customer_id, channel, kind, external_id)\n"
     "          SELECT customer_id, 'whatsapp', 'phone', '99655' || lpad(i::text, 7, '0') FROM seed\n"
     "      `);\n"),
    ("    {\n      name: 'handed over, everybody',\n",
     "    {\n"
     "      name: 'the queue, everybody, the AI on and a list',\n"
     "      target: TARGET_MS,\n"
     "      run: () => listReader.today(query('all'), manager),\n"
     "      plan: () =>\n"
     "        aiIdleQuery(db, audience('all'), LIMIT, {\n"
     "          enabled: true,\n"
     "          rules: {\n"
     "            whatsapp: { kind: 'list', numbers: [LISTED_NUMBER] },\n"
     "            instagram: { kind: 'usernames', usernames: [] },\n"
     "          },\n"
     "        }).getSQL(),\n"
     "    },\n"
     "    {\n"
     "      name: 'the AI idle, everybody',\n"
     "      target: null,\n"
     "      run: () => aiIdleQuery(db, audience('all'), LIMIT, IDLE_OFF),\n"
     "      plan: () => aiIdleQuery(db, audience('all'), LIMIT, IDLE_OFF).getSQL(),\n"
     "    },\n"
     "    {\n      name: 'handed over, everybody',\n"),
    ("  const LIMIT = 5_000;\n",
     "  const LIMIT = 5_000;\n"
     "  const IDLE_OFF = {\n"
     "    enabled: false,\n"
     "    rules: {\n"
     "      whatsapp: { kind: 'list', numbers: [] },\n"
     "      instagram: { kind: 'usernames', usernames: [] },\n"
     "    },\n"
     "  } as const;\n"),
])
print('edited')
PY
```

Expected: `edited`. Настоящий вывод: `edited`.

- [ ] **Step 2: Замер (при `uptime` ниже 6)**

Run: `TODAY_MEASURE=/private/tmp/claude-501/-Users-gulbadam-Desktop-Own-untitled-folder/e1487d4b-3c0b-4744-97bd-d337ad971895/scratchpad/today-ai-idle-plans.txt pnpm vitest run apps/api/test/today-speed.int-spec.ts`

Expected: PASS, цель 100 мс выполнена. Результат проверки при `load` ниже 4, медиана трёх чтений, мс: вариант «HEAD» 115,5 / 102,5 / 97,8; «Окно 7 дней» 83,5 / 71,3 / 64,1; «Окно + `inAudience` части 8» 90,3 / 69,9 / 65,3; «Окно + M2 + `inAudience` части 8» 83,4 / 66,2 / 83,8 («мои и ничьи» / «все» / «все, AI вкл. и список»); вывод: цель выполнена окном 7 дней, ограничение 1 000 строк не нужно.

**Итоговый замер на коде с окном и `late_message`** (один запуск, `load` на старте 2,66, в конце 4,68, `uptime` ниже 6), медиана трёх чтений, мс: «мои и ничьи» 80,1 (106,3 / 80,1 / 79,7); «все» 70,4 (68,0 / 77,4 / 70,4); «все», AI включён и список 76,3 (76,3 / 73,4 / 78,4); источник отдельно 15,7 (15,8 / 15,7 / 15,3). `Test Files  1 passed (1)`, `Tests  1 passed (1)`. `EXPLAIN` источника: 797 строк вместо 4 750, `Seq Scan on conversations` 4,8 мс, `Execution Time` 10,4 мс, `JIT` нет.

- [ ] **Step 3: Коммит**

```bash
git add apps/api/test/today-speed.int-spec.ts apps/api/src/deals/today-sources/ai-idle.source.ts
git commit -q -m "test(crm): the speed of Today with the AI idle source

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
git log --oneline -1 | cut -c1-7
```

Настоящий вывод: `5889d7e`.

---
### Task 4: Документы и итоговая сверка

**Files:**
- Modify: `docs/superpowers/specs/2026-11-09-crm-funnel-design.md`, `docs/superpowers/plans/2026-11-09-stage-8/README.md`
- Create: этот план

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
    ("| 1 | `customer_waiting` | Диалог `status = 'open'` и: `attention IS NOT NULL` и `mode = 'ai'` (AI не смог ответить), или `mode = 'human'` и последнее сообщение от клиента (`last_message_at = last_customer_message_at`) | `attention_at` или `last_customer_message_at` | старые сверху |\n",
     "| 1 | `customer_waiting` | Диалог `status = 'open'` и: `attention IS NOT NULL` и `mode = 'ai'` (AI не смог ответить), или `mode = 'human'` и последнее сообщение от клиента (`last_message_at = last_customer_message_at`), или `mode = 'ai'` без метки, последнее сообщение от клиента, и AI выключен либо контакт вне правила канала (решение владельца 2026-11-10) | `attention_at` или `last_customer_message_at` | старые сверху |\n"),
    ("- Метка `attention` делает дело только в режиме `ai`; у диалога менеджера — последнее сообщение клиента.\n",
     "- Метка `attention` делает дело только в режиме `ai`; у диалога менеджера — последнее сообщение клиента.\n"
     "\nДополнение 2026-11-10 (план `07a-today-ai-off.md`, решение владельца): диалог в режиме `ai` без метки, в котором последнее слово за клиентом, при `ai.enabled = false` (причина `ai_disabled`) или с контактом вне правила канала — разрешённых номеров, «Отвечать всем» с исключениями, имён Instagram (причина `ai_not_listed`) — это `customer_waiting` с причиной в поле `attention` (`TODAY_ATTENTIONS`) **[решение автора в форме]**. Настройки — из кэша, не чаще раза в 30 с на процесс. Окно 7 дней от последнего слова клиента (AI_IDLE_WINDOW_DAYS) **[решение автора]**, старше — дело ведёт deal_stuck (кроме paid и in_trip), без такой сделки клиент только непрочитан в «Диалогах». Включён AI, контакт в правиле — дела нет, пока AI может ответить; при ai_due_at IS NULL и слове старше whatsapp.maxReplyAgeMinutes — customer_waiting с причиной late_message.\n"),
    ("| 60 | Неушедший ответ (failed) не снимает «клиент ждёт»: и у менеджера, и у AI | 6 |\n",
     "| 60 | Неушедший ответ (failed) не снимает «клиент ждёт»: и у менеджера, и у AI | 6 |\n"
     "| 61 | Диалог AI при выключенном AI или вне правила канала — «клиент ждёт» с причиной; значения только в контракте очереди | 6 |\n"
     "| 62 | Окно 7 дней от последнего слова клиента у AiIdleSource (`AI_IDLE_WINDOW_DAYS`), старше — дело ведёт `deal_stuck` (открытая сделка, кроме `paid` и `in_trip`), без такой сделки клиент только непрочитан в «Диалогах». При AI вкл., контакте в правиле, `ai_due_at IS NULL` и слове старше `whatsapp.maxReplyAgeMinutes` — `late_message` | 6 |\n"),
])
edit('docs/superpowers/plans/2026-11-09-stage-8/README.md', [
    ("| Часть 7 | Диалог в режиме ai при ai.enabled=false или вне списка номеров в «Сегодня» не виден: метки нет | Вопрос владельцу |\n",
     "| Часть 7 | ~~Диалог в режиме ai при ai.enabled=false или вне списка номеров в «Сегодня» не виден: метки нет~~ — решено: `07a-today-ai-off.md` (решение владельца 2026-11-10) | — |\n"
     "| Часть 7а | Старое сообщение AI сам не подхватит; после включения AI оно в очереди как late_message | Закрыто в плане |\n"
     "| Часть 7а | CustomerWaitingSource (режим human, в том числе preexisting) без окна давности: старые диалоги могут заполнить очередь; окно 7 дней есть только у AiIdleSource. Также: окно короче crm.stuckDaysEarly при значении настройки > 7 | Вопрос владельцу |\n"
     "| Часть 7а | Клиент без открытой сделки или со сделкой paid/in_trip после 7 дней без ответа виден только непрочитанным в «Диалогах»: deal_stuck его не ведёт | Вопрос владельцу |\n"),
])
print('edited')
PY
```

Expected: `edited`. Настоящий вывод: `edited`.

- [ ] **Step 2: Пути AI и отправки**

Run: `git diff main -- apps/api/src/ai apps/api/src/channels/message-sender.ts apps/api/src/channels/outgoing-messages.ts apps/api/src/conversations/conversations-store.ts | wc -l`

Expected: `0`. Настоящий вывод: `0`.

- [ ] **Step 3: Полная проверка**

Run: `pnpm check`

Expected: код 0 или разобранные падения только под нагрузкой. Настоящий вывод: `Test Files  1 failed | 441 passed (442)`, `Tests  1 failed | 4375 passed (4376)`; типы, линтер и формат прошли, упал только `samo-prices.spec.ts › a large answer › is read within a few tens of milliseconds` (из списка падений под нагрузкой); отдельно с `--maxWorkers=2`: `Test Files  1 passed (1)`, `Tests  60 passed (60)`. `pnpm build` внутри `check` из-за этого падения не запускался, он выполнен в шаге 4.

- [ ] **Step 4: Сборка, основной файл, e2e, сверка файлов**

```bash
pnpm build > /dev/null && main=$(grep -o 'assets/index-[^"]*\.js' apps/admin/dist/index.html) && echo "$main $(gzip -9 -c "apps/admin/dist/$main" | wc -c)"; bash scripts/e2e-smoke.sh
node "/Users/gulbadam/Desktop/Own/untitled folder/.superpowers/stage3-wip/plan-tools/check-files.mjs" docs/superpowers/plans/2026-11-09-stage-8/07a-today-ai-off.md .
```

Expected: основной файл не больше чем на 1 000 байт `gzip -9` больше `135864` (сборка `main` `6597536` перед задачей 1); `e2e` зелёный; `0 problem(s)`. Настоящий вывод: `assets/index-DCsIz0Zw.js   135905` (+41 байт к `135864`); `migrate: "applied":48`, `e2e exit: 0 4 passed`, `web exit: 0`, `error lines: 0`; `2 files, 0 problem(s)`.

- [ ] **Step 5: Коммит плана и документов**

```bash
git add docs/superpowers/plans/2026-11-09-stage-8/07a-today-ai-off.md docs/superpowers/specs/2026-11-09-crm-funnel-design.md docs/superpowers/plans/2026-11-09-stage-8/README.md
git commit -q -m "docs(crm): Today shows the customers nobody answers

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
git log --oneline -1 | cut -c1-7
```

Настоящий вывод: коммит этого шага, в нём сам план: хеш см. `git log`.
