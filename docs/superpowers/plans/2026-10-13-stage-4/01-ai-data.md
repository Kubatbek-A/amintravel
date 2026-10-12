# Этап 4, часть 1. Данные и настройки AI — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ] `) syntax for tracking.

**База — `main` после слияния части 3/4c** (`bb777d1`; план написан по `3501bb1`, координатор перенёс ветку на `bb777d1` и поправил `prevId` в `0022_snapshot.json`, коммит `c039d58`). Рабочая ветка части — `stage-4-part-1`: план применён к ней один раз, коммит на задачу (`PROCESS.md`, изменение владельца 2026-10-12, `6f65e82`); она и сливается.

**Goal:** Всё, на чём стоит AI этапа 4, кроме самого хода: таблицы (`prompts` с первыми версиями, `ai_turns`, `ai_runs`, `tool_calls`, `conversation_offers`, `leads`, `lead_events`, новые поля диалога, сообщения и поиска), список моделей OpenAI с ценами в коде и `GET /api/models`, настройки групп «AI», «Темп ответа» и «Бизнес» (часы работы, срок ответа), ключ `OPENAI_API_KEY` только у worker, зависимость `openai`, хранилище версий промптов, очистка вызовов инструментов через 90 дней, правка спецификации «Claude → OpenAI». Клиента модели, хода, инструментов и разделов админки нет — это части 2–5.

**Architecture:** Миграция `0022_ai_data` (drizzle-kit по `schema.ts`) и рукописная `0023_ai_seed` (триггер `updated_at` у `leads`, первые версии шести промптов). Контракты: `packages/contracts/src/ai-models.ts` (`AI_MODELS`, `AI_EFFORTS`, `effortFor`, `aiCostUsd`, `AiModelListResponseSchema`), новые виды полей настроек (`switch`, `choice`, `workHours`, `texts`) и единица `dollars` в `settings.ts`. Backend: `apps/api/src/ai/` — `ModelsController` (`GET /api/models`, только `admin`), `AiAdminModule` (web), `AiModule` с `PromptsStore`, `tool-call-retention.ts`; `OPENAI_API_KEY` в `config.ts` как `Secret`; `removeOldSearches` пропускает поиски заявок; `CleanupService` чистит `tool_calls`. Админка: группы «AI» и «Темп ответа» в «Настройках»; поля новых видов — в части 5, до тех пор значение и пометка «Поле для изменения появится позже». Выкладка: строка `OPENAI_API_KEY` в секции worker `deploy/compose.yaml` и `-e OPENAI_API_KEY` у пробного worker в `deploy.sh`.

**Tech Stack:** то же, что в этапе 3 (Node.js 24, TypeScript 6, NestJS 12 на Fastify 5, zod 4, Drizzle 0.45 и PostgreSQL 18, pg-boss 12, Vitest 5, React 19, Mantine 9, TanStack Query 5) и пакет `openai` 7.23.0 (точная версия, опубликована 2026-09-23 — старше двух недель; пока только зависимость, вызовы — часть 2).

**Spec:** `docs/superpowers/specs/2026-10-05-travel-platform-design.md` — разделы 2, 4 («Работа AI», «Продажа», «Управление», «Настройки»), 7, 9, 12, 15. Карта этапа: `docs/superpowers/plans/2026-10-13-stage-4/README.md` (появляется в задаче 7) — разделы 3 (решения), 4 (часть 1), 4а (правка спецификации), 7 (ответы владельца). Порядок работы — `docs/superpowers/PROCESS.md`.

**Откуда взят код плана.** Текст плана написан сразу с полным кодом по `3501bb1` (часть 3/4c): файл, который план заменяет целиком, — это файл `3501bb1` (или предыдущей задачи плана) с правками плана; код отдельно не собирался и не запускался до плана (блоки только отформатированы Prettier проекта). После переноса ветки на `bb777d1` в `main` на один тест больше: числа ниже — с ним. Затем план применён **один раз** к рабочей ветке `stage-4-part-1-plan` от `3501bb1` задача за задачей (`apply-step.mjs`: файлы — ровно как в блоках, команды — как написаны), коммит на задачу; строки `Tests`, `Test Files`, описания падений и SQL drizzle-kit ниже — из этого прогона. После каждой задачи `pnpm check` завершался с кодом 0, после задачи 7 — `pnpm build` и `bash scripts/e2e-smoke.sh` без замечаний. Отступления прогона — исправлены в тексте плана, файлы записаны из плана заново (`apply-step.mjs` того же шага), числа ниже — после правок: (1) в задаче 1 удаление предложения заявки отвечало кодом `23001` (`restrict_violation` — так PostgreSQL отвечает на `ON DELETE RESTRICT`), а не `23503`: ожидание в `ai-tables.int-spec.ts` исправлено; (2) там же тест `applies the lock timeout to the migration statements themselves` удаляет таблицы, чтобы прогнать миграции заново, и упирался в новые таблицы (`cannot drop desired object(s) because other objects depend on them`): в `migrate.int-spec.ts` первой удаляются новые семь таблиц; (3) `pnpm check` задачи 1 нашёл ещё один список таблиц — `database.int-spec.ts` (`connects to the database of this run, with the schema migrated`): файл добавлен в задачу 1 (и в проверку основы шага 1); (4) `pnpm check` задачи 3 нашёл, что `settings-api.int-spec.ts` берёт первой настройкой `search.supplierTimeoutSeconds`: настройки этапа 4 перенесены в конец `SETTINGS` (порядок групп в разделе задаёт `SETTING_GROUPS`, он прежний: «AI» и «Темп ответа» первыми). SQL `0022_ai_data` drizzle-kit совпал с текстом плана до символа. Шаги «тесты падают» и «тесты проходят» запускают только файлы задачи, весь набор — в `pnpm check` каждой задачи. До части — `Tests  2379 passed (2379)` и `Test Files  195 passed (195)` (`3501bb1`; в прогоне до части один тест админки `manager-actions.spec.tsx` упал под нагрузкой машины и прошёл отдельно — нестабильность под нагрузкой, не этой части), последняя миграция `0021_channel_event_chats`. Ни один шаг не обращается к OpenAI, поставщикам, WAHA или серверу; ключи в тестах — выдуманные строки (`sk-proj-TESTONLY…`).

**Решения части** (направление — карта этапа и задание координатора; подробности выбраны здесь):

| Что | Значение | Где |
| --- | --- | --- |
| Разбиение | семь задач: таблицы; модели и `GET /api/models`; настройки; ключ и зависимость; `PromptsStore`; очистка; документы | — |
| Две миграции | `0022_ai_data` генерирует drizzle-kit; `0023_ai_seed` — рукописная: drizzle-kit не описывает триггеры и строки. Все изменения только добавляют; новые столбцы `messages.handoff_final` (`DEFAULT false NOT NULL`) и `conversations.ai_failures` (`DEFAULT 0`) в PostgreSQL 18 не переписывают таблицу | `apps/api/drizzle/` |
| Ход и проход | `ai_turns` — ход (задача `ai.reply`), одна строка `running` на диалог (частичный уникальный индекс `ai_turns_running_key`), аренда `lease_until`, число повторов; `ai_runs` — проход хода (повтор из-за нового сообщения — новый проход) | `schema.ts` |
| `ai_runs` | без текста: модель, уровень рассуждения, `prompt_versions` (jsonb из 6 чисел, в выборках по времени не читается), статус, шаги, токены (вход, чтение и запись кеша, выход, рассуждение), `cost_usd numeric(12,8)`, время, код ошибки (до 100 символов). `trigger_message_id` — последнее сообщение клиента, которое видел проход (сообщение-причина и «последнее учтённое» — одно и то же: ход начинается после тишины); `reply_message_id` — ответ AI (уникальный: трассировка). Индексы: по диалогу и времени, по времени (расход по дням и дневной предел), по ходу, по сообщению-причине, по ответу | `schema.ts` |
| `tool_calls` | шаг, имя, вход и выход jsonb, статус `ok`/`error`, код ошибки, время; индексы: по проходу и шагу (трассировка), по времени (очистка), частичный по сбоям (раздел «Ошибки»). Хранится 90 дней: во входе `create_lead` — имя клиента (ответ владельца 6) | `schema.ts`, `tool-call-retention.ts` |
| Заявки | `leads` по спецификации + `source` (`ai`/`manager`), `customer_name`, `phone` (из канала); уникальность (`conversation_id`, `offer_id`); `offer_id` — `ON DELETE RESTRICT`, `conversation_id` и `customer_id` — без каскада; проверки: цена перепроверки есть ровно при `same`/`changed`, цены неотрицательны, телефон — в хранимом виде. `lead_events` — смена статуса и комментарий | `schema.ts` |
| Очистка поисков | пакет поисков старше 30 дней выбирается среди тех, ни на одно предложение которых не ссылается заявка (`NOT EXISTS` по `offers_search_id_rank_key` и `leads_offer_id_idx`); номера предложений диалога (`conversation_offers`) уходят с предложением каскадом | `search-retention.ts` |
| Модели | `gpt-6-luna` по умолчанию, `gpt-6.1-sol` для сравнения; цены — со страницы цен OpenAI (2026-10-12, сверены координатором), запись в кеш у `luna` — 1,25× входа (на странице модели не указана, **сверить** перед частью 6); свыше 272 000 токенов входа — двойная цена за весь запрос; `effortFor` — ближайший больший поддерживаемый уровень; `aiCostUsd` — стоимость одного ответа, 8 знаков | `ai-models.ts` |
| `GET /api/models` | только `admin`, ответ — `AI_MODELS` и модель по умолчанию; к OpenAI не обращается. По заданию координатора — в части 1 (карта относила к части 5) | `models.controller.ts` |
| Настройки | «AI»: `ai.enabled` (выкл.), `ai.model`, `ai.effort` (`low`), `ai.maxToolSteps` 1–12 (6), `ai.contextMessages` 10–100 (40), `ai.dailyBudgetUsd` 1–100 $ (5). «Темп ответа»: `pace.silenceSeconds` 0–60 (8), `pace.seriesMaxSeconds` 5–300 (40), `pace.maxRestarts` 0–5 (2). «Бизнес»: `business.workHours` (дни ISO по возрастанию, `HH:MM`, начало раньше конца; пн–сб 09:00–18:00), `business.replyPromise` (два текста до 300 символов, без подстановок) | `settings.ts` |
| Админка | новые группы видны сразу; числа меняются как раньше; у включателя, выбора, часов и текстов вместо «Изменить» — «Поле для изменения появится позже» (поля — часть 5); дни недели — короткие названия `Intl` (`пн–сб`) | `setting-text.ts`, `settings-page.tsx` |
| Ключ OpenAI | `OPENAI_API_KEY`: необязательный, `sk-` и не меньше 20 букв, цифр, `-`, `_`; `Secret`; ошибка называет переменную без значения; Compose — только секция worker, `deploy.sh` — только пробный worker (по имени, без значения в командной строке) | `config.ts`, `compose.yaml`, `deploy.sh` |
| Промпты | шесть ключей; активна одна версия ключа (частичный уникальный индекс); правка — следующая версия и активна; откат — активация прежней; запись — транзакция под `pg_advisory_xact_lock` ключа; чтение активных — один запрос, кеш 30 с; правила цены, заявки и безопасности — в коде (часть 2), не в тексте | `prompts-store.ts`, `0023_ai_seed.sql` |

**Вопросы владельцу** (выполнение идёт с указанным значением по умолчанию; задачи от ответов не зависят):

1. Черновики промптов (задача 1, миграция `0023`) — название турфирмы в приветствии «турфирма», пока владелец не назовёт другое (ответ 1 карты). Правка — в разделе «AI» (часть 5) новой версией.
2. Текст срока ответа в нерабочее время: «Сейчас нерабочее время: менеджер свяжется с вами в ближайший рабочий день после 9:00.» (вместо «завтра / в понедельник» карты — без подстановок дня). По умолчанию: так; меняется в «Настройках» после части 5.

**Сколько тестов проходит после каждой задачи.** До части — `Tests  2379 passed (2379)` и `Test Files  195 passed (195)`. Числа — из прогона плана:

| После задачи | `Tests` и `Test Files` |
| --- | --- |
| 1 | 2393 и 196 |
| 2 | 2404 и 198 |
| 3 | 2444 и 199 |
| 4 | 2452 и 200 |
| 5 | 2460 и 201 |
| 6 | 2465 и 202 |
| 7 | 2465 и 202 |

**Часть готова, когда** задачи 1–7 закоммичены в рабочую ветку, `pnpm check` из корня завершается с кодом 0, а `pnpm build && bash scripts/e2e-smoke.sh` — без замечаний (затронуты админка и выкладка).

## Global Constraints

Правила этапов 1–3 действуют полностью. К ним добавляются:

1. **Безопасность, дословно от владельца:** «AI не должен напрямую получать supplier credentials. AI не должен напрямую обращаться к внешним API. AI работает только через наши backend tools.» Ключ OpenAI — только переменная окружения worker; не в коде, Git, админке, журналах, промптах и документации.
2. **Тесты не обращаются к OpenAI** и к сети наружу; `.env`, `/opt/amin/.env` и `connections.md` не читаются.
3. **Миграции только добавляют.** Без удаления и переименования; перечисления — `text` с именованной проверкой.
4. **Общие с частью 3/4c файлы** (`README.md`, `apps/admin/src/i18n/ru.ts`, `apps/api/drizzle/meta/_journal.json`, `apps/api/test/migrate.int-spec.ts`, `apps/api/test/schema.int-spec.ts`, `packages/contracts/src/index.ts`) заменяются целиком по тексту `bb777d1` (`main` после 4c; план писался по `3501bb1`, отличие одно — строка «Обновить» в `README.md`, перенесена в блок задачи 7): перед слиянием они в `main` должны совпасть с `bb777d1` (шаг 1 задачи 1).

## Review Focus

1. **Ключ не утекает** (Task 4): `never shows in the configuration printed, serialized or written to the log`, `refuses a key … naming the variable without its value`; Compose и `deploy.sh` дают ключ только worker.
2. **Заявка держит предложение** (Task 1, 6): `makes one lead of a conversation and an offer, and keeps the offer while the lead is there`; `keeps an old search whose offer a lead refers to, with all its offers, and removes the others`.
3. **Один ход на диалог и один ответ на проход** (Task 1): `ai_turns_running_key`, `ai_runs_reply_message_id_key`.
4. **Цены моделей и стоимость** (Task 2): `pins the prices of OpenAI…`, `counts what a response cost…`.
5. **Версии промптов при одновременной правке** (Task 5): `gives two edits of a key at once versions one after the other, one of them active`.
6. **Админка не ломается на новых видах настроек** (Task 3): `shows the groups of the AI and of the pace, and changes only the numbers there for now`.

---

### Task 1: Таблицы AI, заявок и номеров предложений; первые версии промптов

Схема этапа 4 одной парой миграций: `0022_ai_data` (drizzle-kit по `schema.ts`: семь таблиц, поля `conversations.ai_due_at`, `ai_series_started_at`, `ai_failures`, `messages.handoff_final`, `searches.conversation_id`, индексы и проверки) и рукописная `0023_ai_seed` (триггер `leads_set_updated_at`, первые версии шести промптов — черновики владельцу). `schema.int-spec.ts` очищает новые таблицы вместе со старыми, а менеджеров удаляет `DELETE`, а не `TRUNCATE`: на них ссылаются промпты (`set null`), а первые версии промптов общие для всех файлов прогона.

**Files:**
- Create: `apps/api/drizzle/0022_ai_data.sql`, `apps/api/drizzle/meta/0022_snapshot.json` (drizzle-kit), `apps/api/drizzle/0023_ai_seed.sql`, `apps/api/drizzle/meta/0023_snapshot.json` (drizzle-kit; `0023` затем пишется руками)
- Modify: `apps/api/src/db/schema.ts` (весь файл), `apps/api/drizzle/meta/_journal.json` (drizzle-kit)
- Test: `apps/api/test/ai-tables.int-spec.ts` (новый), `apps/api/test/migrate.int-spec.ts` (весь файл: 24 миграции, таблицы, триггер, промпты), `apps/api/test/schema.int-spec.ts` (весь файл: очистка, индексы), `apps/api/test/database.int-spec.ts` (весь файл: список таблиц)

**Interfaces:**
- Consumes: `RECHECK_STATUSES` (@amin/contracts, только в тесте).
- Produces: таблицы `prompts`, `aiTurns`, `aiRuns`, `toolCalls`, `conversationOffers`, `leads`, `leadEvents`; `PROMPT_KEYS`, `PromptKey`, `PROMPT_CONTENT_MAX`, `AI_TURN_STATUSES`, `AI_RUN_STATUSES`, `TOOL_CALL_STATUSES`, `LEAD_STATUSES`, `LEAD_RECHECK_STATUSES`, `LEAD_SOURCES`; типы `PromptRow`, `AiTurn`, `AiRun`, `NewAiRun`, `ToolCall`, `NewToolCall`, `ConversationOffer`, `Lead`, `NewLead`, `LeadEvent`; поля `conversations.aiDueAt`, `aiSeriesStartedAt`, `aiFailures`, `messages.handoffFinal`, `searches.conversationId`.

- [ ] **Step 1: Убедиться, что основа — та, на которой написан план**

Файлы, которые план заменяет целиком, должны быть такими, как в `bb777d1`: иначе замена потеряет чужие правки.

Run:

```bash
while read -r hash file; do [ "$(git hash-object "$file")" = "$hash" ] || echo "ОТЛИЧАЕТСЯ: $file"; done <<'EOF'
25b4554c539720219ea23fb49c89f1dd6c1fa330 .env.example
2ea57c3ac685c7d9c11bff5143cd254fa02e6bde README.md
7fd34201084fd39b36b365f38fed1f74232890d6 apps/admin/src/i18n/ru.ts
002c6589ccce2d5225b75bd99ae5b8e96f4e601f apps/admin/src/pages/settings-page.tsx
a154428c296a7961294e6c7817c93497173be6d8 apps/admin/src/settings/edit-setting-dialog.tsx
c662aa3056688995d2d907a2a73540db27adb513 apps/admin/src/settings/setting-text.spec.ts
ffad5889c1d325e7a22c6d975afa2ae2cbb4792d apps/admin/src/settings/setting-text.ts
5d2846943ac09c5314464d97dbef66a5fd368b7e apps/api/src/config/config.ts
29a2aa7d4e11132755115cfcf313653d8dfa3f25 apps/api/src/db/schema.ts
c4aaeebe19ba4603994615d5f579cfc9c51d3e0a apps/api/src/search/search-retention.ts
963276a5725036701fe0b625913467480c6dd9d9 apps/api/src/web.module.ts
c1e7598c266775e43de0430e3344ab916f015274 apps/api/src/worker/cleanup.service.ts
e6df5dac01595fe552d7ecdf6e79bfd716627323 apps/api/test/database.int-spec.ts
5c69b82e23a7f61ee07cd901b1b379b2964c6aef apps/api/test/migrate.int-spec.ts
e479af8d093e83718398168fe029141663bb92ee apps/api/test/schema.int-spec.ts
014950129ebb25ca69775db8c7f92261fe5d9fcc deploy/compose.yaml
74da32da8de7eb8fcfc2bc92f333a53b6a747330 deploy/deploy.sh
7441a0ca17a51f7d56683b797a7a279e29368fe9 deploy/env.example
986175341b2a5241dd1d75b9d6e4cac109ccfaf7 docs/superpowers/specs/2026-10-05-travel-platform-design.md
41fef31630bb8aaaef41f17cb5c738a333059dfe packages/contracts/src/index.ts
b6cca028cc1e6bf25e84f4c39a2c822c727ce188 packages/contracts/src/settings.spec.ts
ecd2c172060ff1c0161bd9ea78e9ed1e101b0a7e packages/contracts/src/settings.ts
EOF
```

Expected: пустой вывод. Иначе остановитесь и сообщите: изменения в названных файлах нужно перенести на их действующий текст вручную (они перечислены в «Files» каждой задачи).

- [ ] **Step 2: Написать падающие тесты**

Создайте `apps/api/test/ai-tables.int-spec.ts`:

```ts
import { randomBytes } from 'node:crypto';
import { RECHECK_STATUSES, type SearchQuery } from '@amin/contracts';
import { asc, eq, inArray, like } from 'drizzle-orm';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, inject, it } from 'vitest';
import { loadConfig } from '../src/config/config.js';
import { createDb, createPool, type Db } from '../src/db/client.js';
import { findPgError, PgErrorCode } from '../src/db/errors.js';
import {
  aiRuns,
  aiTurns,
  conversationOffers,
  conversations,
  customers,
  LEAD_RECHECK_STATUSES,
  leadEvents,
  leads,
  messages,
  type NewLead,
  offers,
  PROMPT_KEYS,
  prompts,
  searches,
  suppliers,
  toolCalls,
} from '../src/db/schema.js';

const runId = randomBytes(3).toString('hex');
/** The searches of this file: removed after each test, whatever the test left. */
const HASH_PREFIX = `test-ai-tables-${runId}-`;

const QUERY: SearchQuery = {
  departure: 'Бишкек',
  country: 'Турция',
  resorts: [],
  checkIn: { from: '2026-11-01', to: '2026-11-07' },
  nights: { from: 7, to: 10 },
  adults: 2,
  childrenAges: [],
  meals: [],
  stars: [],
};

/** Rejections are the subject here: returns what an insert, update or delete threw. */
async function rejection(work: Promise<unknown>): Promise<unknown> {
  try {
    await work;
  } catch (error) {
    return error;
  }
  throw new Error('the database accepted the statement');
}

/** The constraint a statement broke, and how. */
async function violation(work: Promise<unknown>) {
  const error = findPgError(await rejection(work));
  return { code: error?.code, constraint: error?.constraint };
}

describe('the tables of the AI and the leads', () => {
  let pool: pg.Pool;
  let db: Db;
  let kompasId: string;
  let counter = 0;
  /** Customers this file created: their conversations go with them, after their leads. */
  const created: string[] = [];

  beforeAll(async () => {
    pool = createPool(
      loadConfig({ DATABASE_URL: inject('databaseUrl') }),
      'amin-test',
      () => undefined,
    );
    db = createDb(pool);
    const [kompas] = await db.select().from(suppliers).where(eq(suppliers.code, 'kompas'));
    kompasId = kompas!.id;
  });

  afterEach(async () => {
    if (created.length > 0) {
      // Leads hold their conversation, customer and offer: they go first.
      await db.delete(leads).where(inArray(leads.customerId, created));
      await db.delete(conversations).where(inArray(conversations.customerId, created));
      await db.delete(customers).where(inArray(customers.id, created));
      created.length = 0;
    }
    await db.delete(searches).where(like(searches.queryHash, `${HASH_PREFIX}%`));
  });

  afterAll(async () => {
    await pool.end();
  });

  const newConversation = async () => {
    const [customer] = await db.insert(customers).values({}).returning();
    created.push(customer!.id);
    const [conversation] = await db
      .insert(conversations)
      .values({ customerId: customer!.id, channel: 'whatsapp', mode: 'ai' })
      .returning();
    return conversation!;
  };
  const newMessage = async (
    conversationId: string,
    author: 'customer' | 'ai' | 'manager' = 'customer',
    handoffFinal = false,
  ) => {
    const [message] = await db
      .insert(messages)
      .values({
        conversationId,
        channel: 'whatsapp',
        direction: author === 'customer' ? 'in' : 'out',
        author,
        type: 'text',
        text: 'Здравствуйте',
        externalId: `test-ai-tables-${crypto.randomUUID()}`,
        status: author === 'customer' ? 'received' : 'queued',
        occurredAt: new Date(),
        handoffFinal,
      })
      .returning();
    return message!;
  };
  /** A search with `count` offers; the ids of the offers, cheapest first. */
  const newOffers = async (count = 2) => {
    const [search] = await db
      .insert(searches)
      .values({
        query: QUERY,
        queryHash: `${HASH_PREFIX}${(counter += 1)}`,
        partial: false,
        resultCount: count,
        supplierResults: [],
        durationMs: 10,
      })
      .returning({ id: searches.id });
    const rows = await db
      .insert(offers)
      .values(
        Array.from({ length: count }, (_, index) => ({
          searchId: search!.id,
          rank: index + 1,
          supplierId: kompasId,
          externalOfferId: `0x${index}`,
          request: {},
          hotelExternalId: '1',
          hotelName: 'Hotel',
          resortExternalId: '2',
          resortName: 'Resort',
          room: 'STD',
          meal: 'AI',
          checkIn: '2026-11-03',
          nights: 7,
          adults: 2,
          price: 1000 + index,
          currency: 'USD',
          hotelAvailability: 'yes' as const,
          flightThere: 'yes' as const,
          flightBack: 'yes' as const,
          raw: {},
        })),
      )
      .returning({ id: offers.id });
    return { searchId: search!.id, offerIds: rows.map((row) => row.id) };
  };
  const lead = (
    conversation: { id: string; customerId: string },
    offerId: string,
    overrides: Partial<NewLead> = {},
  ): NewLead => ({
    conversationId: conversation.id,
    customerId: conversation.customerId,
    offerId,
    source: 'ai',
    priceAtSearch: 1000,
    priceAtRecheck: 1000,
    recheckStatus: 'same',
    currency: 'USD',
    customerName: 'Айгуль',
    phone: '996555123456',
    ...overrides,
  });

  it('runs one turn of a conversation at a time, and ends a turn with its time', async () => {
    const conversation = await newConversation();
    const leaseUntil = new Date(Date.now() + 60_000);
    const [turn] = await db
      .insert(aiTurns)
      .values({ conversationId: conversation.id, leaseUntil })
      .returning();

    expect(turn).toMatchObject({ status: 'running', restarts: 0, finishedAt: null });
    expect(
      await violation(db.insert(aiTurns).values({ conversationId: conversation.id, leaseUntil })),
    ).toEqual({ code: PgErrorCode.uniqueViolation, constraint: 'ai_turns_running_key' });
    expect(
      await violation(db.update(aiTurns).set({ status: 'done' }).where(eq(aiTurns.id, turn!.id))),
    ).toEqual({ code: PgErrorCode.checkViolation, constraint: 'ai_turns_finished_at_check' });

    await db
      .update(aiTurns)
      .set({ status: 'done', finishedAt: new Date() })
      .where(eq(aiTurns.id, turn!.id));
    await db.insert(aiTurns).values({ conversationId: conversation.id, leaseUntil });

    expect(
      (
        await db
          .select({ status: aiTurns.status })
          .from(aiTurns)
          .where(eq(aiTurns.conversationId, conversation.id))
          .orderBy(asc(aiTurns.createdAt))
      ).map((row) => row.status),
    ).toEqual(['done', 'running']);
  });

  it('keeps a run with its counts and tool calls, and removes them with the conversation', async () => {
    const conversation = await newConversation();
    const question = await newMessage(conversation.id);
    const reply = await newMessage(conversation.id, 'ai');
    const [turn] = await db
      .insert(aiTurns)
      .values({ conversationId: conversation.id, leaseUntil: new Date(Date.now() + 60_000) })
      .returning();
    const [run] = await db
      .insert(aiRuns)
      .values({
        turnId: turn!.id,
        conversationId: conversation.id,
        triggerMessageId: question.id,
        model: 'gpt-6-luna',
        effort: 'low',
        promptVersions: { 'system.role': 1, 'system.sales': 2 },
      })
      .returning();
    await db.insert(toolCalls).values({
      aiRunId: run!.id,
      step: 1,
      name: 'search_tours',
      input: { country: 'Турция' },
      output: { offers: [] },
      status: 'ok',
      durationMs: 1200,
    });

    expect(run).toMatchObject({
      status: 'running',
      steps: 0,
      inputTokens: 0,
      cacheReadTokens: 0,
      cacheWriteTokens: 0,
      outputTokens: 0,
      reasoningTokens: 0,
      costUsd: 0,
      replyMessageId: null,
      finishedAt: null,
    });

    await db
      .update(aiRuns)
      .set({
        status: 'replied',
        replyMessageId: reply.id,
        steps: 2,
        inputTokens: 12_000,
        cacheReadTokens: 4500,
        cacheWriteTokens: 1500,
        outputTokens: 600,
        reasoningTokens: 200,
        costUsd: 0.00053125,
        durationMs: 3400,
        finishedAt: new Date(),
      })
      .where(eq(aiRuns.id, run!.id));
    const [replied] = await db.select().from(aiRuns).where(eq(aiRuns.id, run!.id));
    expect(replied).toMatchObject({
      costUsd: 0.00053125,
      promptVersions: { 'system.role': 1, 'system.sales': 2 },
    });
    expect(
      await violation(
        db.insert(aiRuns).values({
          turnId: turn!.id,
          conversationId: conversation.id,
          replyMessageId: reply.id,
          model: 'gpt-6-luna',
          effort: 'low',
        }),
      ),
    ).toEqual({ code: PgErrorCode.uniqueViolation, constraint: 'ai_runs_reply_message_id_key' });
    expect(
      await violation(
        db.insert(toolCalls).values({
          aiRunId: run!.id,
          step: 0,
          name: 'search_tours',
          input: {},
          status: 'ok',
          durationMs: 1,
        }),
      ),
    ).toEqual({ code: PgErrorCode.checkViolation, constraint: 'tool_calls_step_check' });

    await db.delete(conversations).where(eq(conversations.id, conversation.id));

    expect(await db.select().from(aiRuns).where(eq(aiRuns.id, run!.id))).toEqual([]);
    expect(await db.select().from(toolCalls).where(eq(toolCalls.aiRunId, run!.id))).toEqual([]);
    expect(await db.select().from(aiTurns).where(eq(aiTurns.id, turn!.id))).toEqual([]);
  });

  it('numbers the offers shown to a conversation once each, and drops a number with its offer', async () => {
    const conversation = await newConversation();
    const { searchId, offerIds } = await newOffers(2);
    await db.insert(conversationOffers).values([
      { conversationId: conversation.id, number: 1, offerId: offerIds[0]! },
      { conversationId: conversation.id, number: 2, offerId: offerIds[1]! },
    ]);

    expect(
      await violation(
        db
          .insert(conversationOffers)
          .values({ conversationId: conversation.id, number: 2, offerId: offerIds[0]! }),
      ),
    ).toEqual({
      code: PgErrorCode.uniqueViolation,
      constraint: 'conversation_offers_conversation_id_number_key',
    });
    expect(
      await violation(
        db
          .insert(conversationOffers)
          .values({ conversationId: conversation.id, number: 3, offerId: offerIds[1]! }),
      ),
    ).toEqual({
      code: PgErrorCode.uniqueViolation,
      constraint: 'conversation_offers_conversation_id_offer_id_key',
    });

    await db.delete(searches).where(eq(searches.id, searchId));

    expect(
      await db
        .select()
        .from(conversationOffers)
        .where(eq(conversationOffers.conversationId, conversation.id)),
    ).toEqual([]);
  });

  it('makes one lead of a conversation and an offer, and keeps the offer while the lead is there', async () => {
    const conversation = await newConversation();
    const { searchId, offerIds } = await newOffers(1);
    // A minute in the past, so the comparison does not depend on the clock resolution.
    const earlier = new Date(Date.now() - 60_000);
    const [made] = await db
      .insert(leads)
      .values(lead(conversation, offerIds[0]!, { createdAt: earlier, updatedAt: earlier }))
      .returning();

    expect(made).toMatchObject({
      status: 'new',
      priceAtSearch: 1000,
      priceAtRecheck: 1000,
      supplierBookingRef: null,
      commissionAmount: null,
      assignedManagerId: null,
    });
    expect(await violation(db.insert(leads).values(lead(conversation, offerIds[0]!)))).toEqual({
      code: PgErrorCode.uniqueViolation,
      constraint: 'leads_conversation_id_offer_id_key',
    });
    // The offer and its search stay: a mistaken delete fails instead of taking them away.
    // ON DELETE RESTRICT answers with restrict_violation (23001), not 23503.
    expect(await violation(db.delete(offers).where(eq(offers.id, offerIds[0]!)))).toEqual({
      code: '23001',
      constraint: 'leads_offer_id_offers_id_fk',
    });
    expect(await violation(db.delete(searches).where(eq(searches.id, searchId)))).toEqual({
      code: '23001',
      constraint: 'leads_offer_id_offers_id_fk',
    });

    const [changed] = await db
      .update(leads)
      .set({ status: 'in_progress' })
      .where(eq(leads.id, made!.id))
      .returning();
    expect(changed!.updatedAt.getTime()).toBeGreaterThan(earlier.getTime() + 30_000);
    await db
      .insert(leadEvents)
      .values({ leadId: made!.id, fromStatus: 'new', toStatus: 'in_progress', comment: 'звоню' });
    await db.delete(leads).where(eq(leads.id, made!.id));
    expect(await db.select().from(leadEvents).where(eq(leadEvents.leadId, made!.id))).toEqual([]);
  });

  it.each([
    ['a price of the recheck without a recheck that found one', { recheckStatus: 'unconfirmed' }],
    ['no price of the recheck when it found one', { priceAtRecheck: null }],
    ['a negative price', { priceAtSearch: -1 }],
    ['an empty name', { customerName: '' }],
    ['a phone not in the stored form', { phone: '+996555123456' }],
    ['an unknown status', { status: 'won' as 'new' }],
  ] as const)('refuses a lead with %s', async (_name, overrides) => {
    const conversation = await newConversation();
    const { offerIds } = await newOffers(1);

    const { code } = await violation(
      db.insert(leads).values(lead(conversation, offerIds[0]!, overrides)),
    );

    expect(code).toBe(PgErrorCode.checkViolation);
  });

  it('knows the same outcomes of a recheck as the API', () => {
    expect(LEAD_RECHECK_STATUSES).toEqual(RECHECK_STATUSES);
  });

  it('marks only a reply of the AI as the last before the handoff', async () => {
    const conversation = await newConversation();

    expect((await newMessage(conversation.id, 'ai', true)).handoffFinal).toBe(true);
    expect((await newMessage(conversation.id)).handoffFinal).toBe(false);
    expect(await violation(newMessage(conversation.id, 'manager', true))).toEqual({
      code: PgErrorCode.checkViolation,
      constraint: 'messages_handoff_final_check',
    });
  });

  it('starts a conversation with no turn of the AI due, and sets both times of one together', async () => {
    const conversation = await newConversation();

    expect(conversation).toMatchObject({ aiDueAt: null, aiSeriesStartedAt: null, aiFailures: 0 });
    expect(
      await violation(
        db
          .update(conversations)
          .set({ aiDueAt: new Date() })
          .where(eq(conversations.id, conversation.id)),
      ),
    ).toEqual({ code: PgErrorCode.checkViolation, constraint: 'conversations_ai_due_at_check' });
  });

  it('has the first version of every prompt, active, and no second active version of a key', async () => {
    const rows = await db
      .select({ key: prompts.key, version: prompts.version, createdBy: prompts.createdBy })
      .from(prompts)
      .where(eq(prompts.active, true));

    expect(rows.map((row) => row.key).sort()).toEqual([...PROMPT_KEYS].sort());
    expect(rows.every((row) => row.version === 1 && row.createdBy === null)).toBe(true);
    expect(
      await violation(
        db
          .insert(prompts)
          .values({ key: 'system.role', version: 99, content: 'Другая роль', active: true }),
      ),
    ).toEqual({ code: PgErrorCode.uniqueViolation, constraint: 'prompts_key_active_key' });
    expect(
      await violation(db.insert(prompts).values({ key: 'system.role', version: 99, content: '' })),
    ).toEqual({ code: PgErrorCode.checkViolation, constraint: 'prompts_content_check' });
    expect(
      await violation(
        db
          .insert(prompts)
          .values({ key: 'system.other' as 'system.role', version: 1, content: 'Текст' }),
      ),
    ).toEqual({ code: PgErrorCode.checkViolation, constraint: 'prompts_key_check' });
  });
});
```

Замените содержимое `apps/api/test/migrate.int-spec.ts` целиком на:

```ts
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import pg from 'pg';
import { afterAll, describe, expect, inject, it } from 'vitest';
import { setTimeout as sleep } from 'node:timers/promises';
import {
  MIGRATIONS_FOLDER,
  MIGRATIONS_SCHEMA,
  MIGRATIONS_TABLE,
  runMigrations,
} from '../src/db/migrate.js';

import { createDatabase, dropDatabase } from './support/db-admin.js';

/** The SQLSTATE of the PostgreSQL error behind whatever the runner threw. */
function pgCode(error: unknown): string | undefined {
  let current: unknown = error;
  while (current instanceof Error) {
    if (current instanceof pg.DatabaseError) return current.code;
    current = current.cause;
  }
  return undefined;
}

/** Each test migrates a database of its own, so the order of tests does not matter. */
describe('runMigrations', () => {
  const created: string[] = [];

  async function freshDatabase(): Promise<string> {
    const { name, url } = await createDatabase(inject('adminUrl'), 'amin_migrate');
    created.push(name);
    return url;
  }

  async function query<T extends Record<string, unknown>>(url: string, sql: string): Promise<T[]> {
    const client = new pg.Client({ connectionString: url });
    await client.connect();
    try {
      return (await client.query<T>(sql)).rows;
    } finally {
      await client.end();
    }
  }

  const appliedRows = (url: string) =>
    query<{ count: string }>(
      url,
      `SELECT count(*) AS count FROM ${MIGRATIONS_SCHEMA}.${MIGRATIONS_TABLE}`,
    );

  afterAll(async () => {
    await Promise.all(created.map((name) => dropDatabase(inject('adminUrl'), name)));
  });

  it('applies every migration to an empty database and records each one', async () => {
    const url = await freshDatabase();

    const result = await runMigrations(url);

    expect(result).toEqual({ applied: 24 });
    const tables = await query<{ tablename: string }>(
      url,
      "SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename",
    );
    expect(tables.map((row) => row.tablename)).toEqual([
      'ai_runs',
      'ai_turns',
      'attachments',
      'channel_events',
      'channel_watch',
      'conversation_offers',
      'conversations',
      'customer_identities',
      'customers',
      'lead_events',
      'leads',
      'login_attempts',
      'manager_sessions',
      'managers',
      'messages',
      'offers',
      'prompts',
      'searches',
      'settings',
      'settings_history',
      'supplier_countries',
      'supplier_departures',
      'supplier_errors',
      'supplier_hotels',
      'supplier_meals',
      'supplier_resorts',
      'supplier_routes',
      'suppliers',
      'tool_calls',
      'whatsapp_contacts',
      'whatsapp_session',
    ]);
    const triggers = await query<{ tgname: string }>(
      url,
      "SELECT tgname FROM pg_trigger WHERE tgname LIKE '%_set_updated_at' ORDER BY tgname",
    );
    expect(triggers.map((row) => row.tgname)).toEqual([
      'attachments_set_updated_at',
      'conversations_set_updated_at',
      'customers_set_updated_at',
      'leads_set_updated_at',
      'managers_set_updated_at',
      'messages_set_updated_at',
      'settings_set_updated_at',
      'supplier_countries_set_updated_at',
      'supplier_departures_set_updated_at',
      'supplier_hotels_set_updated_at',
      'supplier_meals_set_updated_at',
      'supplier_resorts_set_updated_at',
      'supplier_routes_set_updated_at',
      'suppliers_set_updated_at',
    ]);
    // What the «Диалоги» section and the alerts show is announced when it changes (part 6).
    const notifying = await query<{ tgname: string }>(
      url,
      "SELECT tgname FROM pg_trigger WHERE tgname LIKE '%_notify_change' ORDER BY tgname",
    );
    expect(notifying.map((row) => row.tgname)).toEqual([
      'attachments_notify_change',
      'channel_watch_notify_change',
      'conversations_notify_change',
      'messages_notify_change',
    ]);
    const seeded = await query<{ code: string }>(
      url,
      'SELECT code FROM suppliers ORDER BY env_index',
    );
    expect(seeded.map((row) => row.code)).toEqual(['kompas', 'crystalbay']);
    // The first version of every prompt, active (stage 4, part 1).
    const prompts = await query<{ key: string; version: number; active: boolean }>(
      url,
      'SELECT key, version, active FROM prompts ORDER BY key',
    );
    expect(prompts).toEqual([
      { key: 'service.after_lead', version: 1, active: true },
      { key: 'service.greeting', version: 1, active: true },
      { key: 'service.handoff', version: 1, active: true },
      { key: 'system.channel.whatsapp', version: 1, active: true },
      { key: 'system.role', version: 1, active: true },
      { key: 'system.sales', version: 1, active: true },
    ]);
    expect(await appliedRows(url)).toEqual([{ count: '24' }]);
  });

  it('leaves no connection of its own behind', async () => {
    const url = await freshDatabase();

    await runMigrations(url);

    const sessions = await query<{ count: string }>(
      url,
      "SELECT count(*) AS count FROM pg_stat_activity WHERE application_name = 'amin-migrate' AND datname = current_database()",
    );
    expect(sessions).toEqual([{ count: '0' }]);
  });

  it('gives up, instead of hanging, when a table it needs is locked by another session', async () => {
    const url = await freshDatabase();
    await runMigrations(url);
    const holder = new pg.Client({ connectionString: url });
    await holder.connect();
    try {
      await holder.query('BEGIN');
      await holder.query(
        `LOCK TABLE ${MIGRATIONS_SCHEMA}.${MIGRATIONS_TABLE} IN ACCESS EXCLUSIVE MODE`,
      );

      const failed = await runMigrations(url, { lockTimeout: '200ms' }).then(
        () => undefined,
        (error: unknown) => error,
      );

      expect(pgCode(failed)).toBe('55P03');
    } finally {
      await holder.end();
    }
  });

  it('applies the lock timeout to the migration statements themselves', async () => {
    const url = await freshDatabase();
    await runMigrations(url);
    // Make the trigger migration and everything after it pending again, then hold a lock its
    // CREATE TRIGGER needs: the run stops there, before the later migrations.
    await query(url, `DELETE FROM ${MIGRATIONS_SCHEMA}.${MIGRATIONS_TABLE} WHERE id >= 2`);
    await query(url, 'DROP TRIGGER managers_set_updated_at ON managers');
    await query(
      url,
      'DROP TABLE prompts, tool_calls, ai_runs, ai_turns, conversation_offers, lead_events, leads',
    );
    await query(url, 'DROP TABLE login_attempts');
    await query(url, 'DROP TABLE settings, settings_history');
    await query(url, 'DROP TABLE offers, searches');
    await query(url, 'DROP TABLE supplier_errors');
    await query(
      url,
      'DROP TABLE attachments, messages, conversations, customer_identities, customers, channel_events',
    );
    await query(url, 'DROP SCHEMA pgboss CASCADE');
    await query(
      url,
      'DROP TABLE supplier_departures, supplier_countries, supplier_routes, supplier_resorts, supplier_meals, supplier_hotels, suppliers',
    );
    const holder = new pg.Client({ connectionString: url });
    await holder.connect();
    try {
      await holder.query('BEGIN');
      await holder.query('LOCK TABLE managers IN ROW EXCLUSIVE MODE');

      const failed = await runMigrations(url, { lockTimeout: '200ms' }).then(
        () => undefined,
        (error: unknown) => error,
      );

      expect(pgCode(failed)).toBe('55P03');
      expect(String((failed as Error).message)).toContain('CREATE TRIGGER');
    } finally {
      await holder.end();
    }
  });

  it('reports a connection lost mid-run as an error with its cause, not as a crash', async () => {
    const url = await freshDatabase();

    const failed = await runMigrations(url, {
      onLocked: async () => {
        const admin = new pg.Client({ connectionString: url });
        await admin.connect();
        try {
          await admin.query(
            "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE application_name = 'amin-migrate' AND datname = current_database()",
          );
        } finally {
          await admin.end();
        }
      },
    }).then(
      () => undefined,
      (error: unknown) => error,
    );

    expect(failed).toBeInstanceOf(Error);
    expect(pgCode(failed)).toBe('57P01');
    expect(await appliedRows(url).catch(() => 'no table')).toBe('no table');
  });

  it('applies every migration in one transaction: a failure after the pg-boss schema undoes it all', async () => {
    const url = await freshDatabase();
    const folder = await mkdtemp(join(tmpdir(), 'amin-migrations-'));
    try {
      await cp(MIGRATIONS_FOLDER, folder, { recursive: true });
      const journalPath = join(folder, 'meta', '_journal.json');
      const journal = JSON.parse(await readFile(journalPath, 'utf8')) as {
        entries: { idx: number; when: number; tag: string }[];
      };
      const last = journal.entries.at(-1)!;
      journal.entries.push({ ...last, idx: last.idx + 1, when: last.when + 1, tag: '9999_fails' });
      await writeFile(journalPath, JSON.stringify(journal));
      await writeFile(
        join(folder, '9999_fails.sql'),
        'CREATE TABLE after_pgboss (id int);\n--> statement-breakpoint\nSELECT 1 / 0;',
      );

      const failed = await runMigrations(url, { migrationsFolder: folder }).then(
        () => undefined,
        (error: unknown) => error,
      );

      expect(pgCode(failed)).toBe('22012');
      expect(await appliedRows(url)).toEqual([{ count: '0' }]);
      const left = await query<{ name: string }>(
        url,
        "SELECT tablename AS name FROM pg_tables WHERE schemaname IN ('public', 'pgboss') UNION ALL SELECT nspname FROM pg_namespace WHERE nspname = 'pgboss'",
      );
      expect(left).toEqual([]);
    } finally {
      await rm(folder, { recursive: true, force: true });
    }
  });

  it('applies nothing the second time', async () => {
    const url = await freshDatabase();
    await runMigrations(url);

    const result = await runMigrations(url);

    expect(result).toEqual({ applied: 0 });
    expect(await appliedRows(url)).toEqual([{ count: '24' }]);
  });

  it('serialises two runners started at the same time: one applies, the other finds nothing', async () => {
    const url = await freshDatabase();
    const order: string[] = [];
    let release = (): void => {};
    const firstIsWorking = new Promise<void>((resolve) => {
      release = resolve;
    });

    const first = runMigrations(url, {
      onLocked: async () => {
        order.push('first locked');
        release();
        // Hold the lock longer than the second runner's lock timeout: that timeout applies to
        // the tables a migration touches, never to the wait for this lock.
        await sleep(400);
      },
    });
    await firstIsWorking;
    const second = runMigrations(url, {
      lockTimeout: '100ms',
      onLocked: () => {
        order.push('second locked');
      },
    });

    const results = await Promise.all([first, second]);

    expect(order).toEqual(['first locked', 'second locked']);
    expect(results).toEqual([{ applied: 24 }, { applied: 0 }]);
    expect(await appliedRows(url)).toEqual([{ count: '24' }]);
  });
});
```

Замените содержимое `apps/api/test/schema.int-spec.ts` целиком на:

```ts
import { eq, sql } from 'drizzle-orm';
import type pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it } from 'vitest';
import { loadConfig } from '../src/config/config.js';
import { createDb, createPool, type Db, withTransaction } from '../src/db/client.js';
import { findPgError, isUniqueViolation, PgErrorCode } from '../src/db/errors.js';
import { managers, managerSessions } from '../src/db/schema.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** Rejections are the subject here: returns what an insert or update threw. */
async function rejection(work: Promise<unknown>): Promise<unknown> {
  try {
    await work;
  } catch (error) {
    return error;
  }
  throw new Error('the database accepted the statement');
}

describe('schema constraints', () => {
  let pool: pg.Pool;
  let db: Db;

  beforeAll(() => {
    const config = loadConfig({ DATABASE_URL: inject('databaseUrl') });
    pool = createPool(config, 'amin-test', () => undefined);
    db = createDb(pool);
  });

  beforeEach(async () => {
    // TRUNCATE refuses to leave a reference dangling, so every table that refers to the truncated
    // ones goes too: the conversations go with their messages, attachments, the AI's turns and
    // runs, the offers they were shown and the leads. Customers stay, unreferenced. The managers
    // are deleted, not truncated: the prompts refer to them (`set null`), and their first versions
    // (migration 0023) are shared by every file of the run.
    await pool.query(
      'TRUNCATE TABLE manager_sessions, settings, settings_history, lead_events, leads, conversation_offers, tool_calls, ai_runs, ai_turns, offers, searches, attachments, messages, conversations',
    );
    await pool.query('DELETE FROM managers');
  });

  afterAll(async () => {
    await pool.end();
  });

  const newManager = (email: string) => ({
    email,
    name: 'Aiperi',
    passwordHash: 'scrypt$placeholder',
    role: 'manager' as const,
  });

  it('fills in the id (time-ordered uuid v7), the flags and the timestamps', async () => {
    const [row] = await db.insert(managers).values(newManager('a@example.test')).returning();

    expect(row?.id).toMatch(UUID);
    expect(row).toMatchObject({ active: true, mustChangePassword: true });
    expect(row?.createdAt).toBeInstanceOf(Date);
    expect(row?.updatedAt).toEqual(row?.createdAt);
  });

  it('rejects a second manager whose email differs only in case', async () => {
    await db.insert(managers).values(newManager('Aiperi@example.test'));

    const error = await rejection(db.insert(managers).values(newManager('aiperi@EXAMPLE.test')));

    expect(isUniqueViolation(error, 'managers_email_lower_key')).toBe(true);
  });

  it('rejects a role outside the allowed list', async () => {
    const error = await rejection(
      db.insert(managers).values({ ...newManager('b@example.test'), role: 'owner' as 'admin' }),
    );

    expect(findPgError(error)).toMatchObject({
      code: PgErrorCode.checkViolation,
      constraint: 'managers_role_check',
    });
  });

  it('deletes the sessions of a manager together with the manager', async () => {
    const [manager] = await db.insert(managers).values(newManager('c@example.test')).returning();
    await db.insert(managerSessions).values({
      managerId: manager!.id,
      tokenHash: 'hash-1',
      expiresAt: new Date(Date.now() + 60_000),
    });

    await db.delete(managers).where(eq(managers.id, manager!.id));

    expect(await db.select().from(managerSessions)).toEqual([]);
  });

  it('rejects two sessions with the same token hash', async () => {
    const [manager] = await db.insert(managers).values(newManager('d@example.test')).returning();
    const session = {
      managerId: manager!.id,
      tokenHash: 'hash-2',
      expiresAt: new Date(Date.now() + 60_000),
    };
    await db.insert(managerSessions).values(session);

    const error = await rejection(db.insert(managerSessions).values(session));

    expect(isUniqueViolation(error, 'manager_sessions_token_hash_key')).toBe(true);
  });

  it('moves updated_at on a change and leaves it alone on a no-op update', async () => {
    // A minute in the past, so the comparison does not depend on the clock resolution.
    const earlier = new Date(Date.now() - 60_000);
    const [created] = await db
      .insert(managers)
      .values({ ...newManager('e@example.test'), createdAt: earlier, updatedAt: earlier })
      .returning();

    const [unchanged] = await db
      .update(managers)
      .set({ name: 'Aiperi' })
      .where(eq(managers.id, created!.id))
      .returning();
    const [changed] = await db
      .update(managers)
      .set({ name: 'Aiperi A.' })
      .where(eq(managers.id, created!.id))
      .returning();

    expect(unchanged?.updatedAt).toEqual(earlier);
    expect(changed!.updatedAt.getTime()).toBeGreaterThan(earlier.getTime() + 30_000);
  });

  it('has the indexes the lookups of later parts rely on', async () => {
    const indexes = await db.execute<{ indexname: string }>(
      sql`SELECT indexname FROM pg_indexes WHERE schemaname = 'public' ORDER BY indexname`,
    );

    expect(indexes.rows.map((row) => row.indexname)).toEqual([
      'ai_runs_conversation_id_created_at_idx',
      'ai_runs_created_at_idx',
      'ai_runs_pkey',
      'ai_runs_reply_message_id_key',
      'ai_runs_trigger_message_id_idx',
      'ai_runs_turn_id_idx',
      'ai_turns_conversation_id_idx',
      'ai_turns_pkey',
      'ai_turns_running_key',
      'attachments_message_id_position_key',
      'attachments_pkey',
      'channel_events_channel_source_id_key',
      'channel_events_message_chat_idx',
      'channel_events_pkey',
      'channel_events_received_at_idx',
      'channel_watch_pkey',
      'conversation_offers_conversation_id_number_key',
      'conversation_offers_conversation_id_offer_id_key',
      'conversation_offers_offer_id_idx',
      'conversation_offers_pkey',
      'conversations_assigned_manager_id_idx',
      'conversations_attention_idx',
      'conversations_customer_id_channel_key',
      'conversations_last_message_at_idx',
      'conversations_pkey',
      'conversations_status_last_message_at_idx',
      'customer_identities_channel_kind_external_id_key',
      'customer_identities_customer_id_idx',
      'customer_identities_pkey',
      'customers_phone_idx',
      'customers_pkey',
      'lead_events_lead_id_idx',
      'lead_events_pkey',
      'leads_conversation_id_offer_id_key',
      'leads_created_at_idx',
      'leads_customer_id_idx',
      'leads_offer_id_idx',
      'leads_pkey',
      'leads_status_created_at_idx',
      'login_attempts_email_created_at_idx',
      'login_attempts_ip_created_at_idx',
      'login_attempts_pkey',
      'manager_sessions_expires_at_idx',
      'manager_sessions_manager_id_idx',
      'manager_sessions_pkey',
      'manager_sessions_token_hash_key',
      'managers_email_lower_key',
      'managers_pkey',
      'messages_channel_external_id_key',
      'messages_conversation_id_occurred_at_idx',
      'messages_held_at_idx',
      'messages_out_status_occurred_at_idx',
      'messages_pkey',
      'messages_queued_conversation_id_idx',
      'messages_reply_to_id_idx',
      'offers_pkey',
      'offers_search_id_rank_key',
      'prompts_key_active_key',
      'prompts_key_version_key',
      'prompts_pkey',
      'searches_conversation_id_idx',
      'searches_created_at_idx',
      'searches_pkey',
      'searches_query_hash_created_at_idx',
      'settings_history_pkey',
      'settings_pkey',
      'supplier_countries_pkey',
      'supplier_countries_supplier_id_external_id_key',
      'supplier_departures_pkey',
      'supplier_departures_supplier_id_external_id_key',
      'supplier_errors_code_occurred_at_idx',
      'supplier_errors_occurred_at_idx',
      'supplier_errors_pkey',
      'supplier_errors_supplier_id_occurred_at_idx',
      'supplier_hotels_pkey',
      'supplier_hotels_supplier_id_country_idx',
      'supplier_hotels_supplier_id_external_id_key',
      'supplier_hotels_supplier_id_resort_idx',
      'supplier_meals_pkey',
      'supplier_meals_supplier_id_external_id_key',
      'supplier_resorts_pkey',
      'supplier_resorts_supplier_id_country_idx',
      'supplier_resorts_supplier_id_external_id_key',
      'supplier_routes_pkey',
      'supplier_routes_supplier_id_country_idx',
      'supplier_routes_supplier_id_departure_country_key',
      'suppliers_code_key',
      'suppliers_env_index_key',
      'suppliers_pkey',
      'tool_calls_ai_run_id_idx',
      'tool_calls_created_at_idx',
      'tool_calls_error_created_at_idx',
      'tool_calls_pkey',
      'whatsapp_contacts_lid_key',
      'whatsapp_contacts_pkey',
      'whatsapp_session_pkey',
    ]);
  });

  it('keeps the indexes of sending to the rows they serve: outgoing, and still queued', async () => {
    const indexes = await db.execute<{ indexname: string; indexdef: string }>(
      sql`SELECT indexname, indexdef FROM pg_indexes
        WHERE schemaname = 'public'
          AND indexname IN ('messages_out_status_occurred_at_idx', 'messages_queued_conversation_id_idx')
        ORDER BY indexname`,
    );

    expect(indexes.rows).toEqual([
      {
        indexname: 'messages_out_status_occurred_at_idx',
        indexdef:
          "CREATE INDEX messages_out_status_occurred_at_idx ON public.messages USING btree (status, occurred_at) WHERE (direction = 'out'::text)",
      },
      {
        indexname: 'messages_queued_conversation_id_idx',
        indexdef:
          "CREATE INDEX messages_queued_conversation_id_idx ON public.messages USING btree (conversation_id) WHERE (status = 'queued'::text)",
      },
    ]);
  });

  it('survives a connection lost in the middle of a transaction', async () => {
    const failed = await rejection(
      withTransaction(pool, async (tx) => {
        await tx.insert(managers).values(newManager('f@example.test'));
        // The server closes this very connection; the transaction cannot complete.
        await tx.execute(sql`SELECT pg_terminate_backend(pg_backend_pid())`);
      }),
    );

    // Drizzle reports the rollback it could not send; the driver's message is underneath.
    expect(failed).toBeInstanceOf(Error);
    expect((failed as Error).cause).toMatchObject({
      message: 'Connection terminated unexpectedly',
    });
    // The process is still here, the pool hands out a working connection, nothing was committed.
    expect(await db.select().from(managers)).toEqual([]);
  });

  it('keeps the connection after an error thrown by the work itself', async () => {
    const removed: unknown[] = [];
    pool.on('remove', (client) => removed.push(client));

    await rejection(
      withTransaction(pool, async (tx) => {
        await tx.insert(managers).values(newManager('g@example.test'));
        throw new Error('business rule failed');
      }),
    );

    expect(await db.select().from(managers)).toEqual([]); // rolled back
    expect(removed).toEqual([]); // the connection went back to the pool as usable
  });

  it('returns the connection to the pool even when the transaction cannot begin', async () => {
    // A pool of one: a leaked connection would make every later query wait forever.
    const config = loadConfig({ DATABASE_URL: inject('databaseUrl'), DATABASE_POOL_MAX: '1' });
    const single = createPool(config, 'amin-test-single', () => undefined);
    try {
      for (let round = 0; round < 3; round += 1) {
        // Open the pool's one connection, then have the server close it while it sits idle;
        // the very next transaction is handed that dead connection and fails at BEGIN.
        await single.query('SELECT 1');
        await pool.query(
          "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE application_name = 'amin-test-single' AND datname = current_database()",
        );
        await withTransaction(single, async (tx) => {
          await tx.execute(sql`SELECT 1`);
        }).catch(() => undefined);
      }

      expect((await single.query<{ one: number }>('SELECT 1 AS one')).rows).toEqual([{ one: 1 }]);
    } finally {
      await single.end();
    }
  });
});
```

Замените содержимое `apps/api/test/database.int-spec.ts` целиком на:

```ts
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { sql } from 'drizzle-orm';
import { randomBytes } from 'node:crypto';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it, vi } from 'vitest';
import type { Db } from '../src/db/client.js';
import { DATABASE, DATABASE_POOL } from '../src/db/database.module.js';
import { createTestApp } from './support/create-test-app.js';
import { createDatabase, dropDatabase, dropStaleDatabases } from './support/db-admin.js';
import { createLogCapture } from './support/log-capture.js';

describe('database module', () => {
  const capture = createLogCapture();
  let app: NestFastifyApplication;

  beforeAll(async () => {
    app = await createTestApp({ logLevel: 'info', logDestination: capture.destination });
  });

  afterAll(async () => {
    await app.close();
  });

  it('connects to the database of this run, with the schema migrated', async () => {
    const db = app.get<Db>(DATABASE);

    const current = await db.execute<{ name: string }>(sql`SELECT current_database() AS name`);
    expect(current.rows[0]?.name).toBe(new URL(inject('databaseUrl')).pathname.slice(1));
    expect(current.rows[0]?.name).toMatch(/^amin_test_\d+_[0-9a-f]{6}$/);

    const tables = await db.execute<{ tablename: string }>(
      sql`SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename`,
    );
    expect(tables.rows.map((row) => row.tablename)).toEqual([
      'ai_runs',
      'ai_turns',
      'attachments',
      'channel_events',
      'channel_watch',
      'conversation_offers',
      'conversations',
      'customer_identities',
      'customers',
      'lead_events',
      'leads',
      'login_attempts',
      'manager_sessions',
      'managers',
      'messages',
      'offers',
      'prompts',
      'searches',
      'settings',
      'settings_history',
      'supplier_countries',
      'supplier_departures',
      'supplier_errors',
      'supplier_hotels',
      'supplier_meals',
      'supplier_resorts',
      'supplier_routes',
      'suppliers',
      'tool_calls',
      'whatsapp_contacts',
      'whatsapp_session',
    ]);
  });

  it('names the process on its connections and applies the statement timeout', async () => {
    const db = app.get<Db>(DATABASE);

    const settings = await db.execute<{ name: string; timeout: string }>(
      sql`SELECT current_setting('application_name') AS name, current_setting('statement_timeout') AS timeout`,
    );
    expect(settings.rows[0]).toEqual({ name: 'amin-web', timeout: '15s' });
  });

  it('logs a lost idle connection once, at warn level, without a request, and carries on', async () => {
    const db = app.get<Db>(DATABASE);
    await db.execute(sql`SELECT 1`); // leaves one idle connection in the pool
    const admin = new pg.Client({ connectionString: inject('databaseUrl') });
    await admin.connect();
    try {
      await admin.query(
        "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE application_name = 'amin-web' AND datname = current_database()",
      );
    } finally {
      await admin.end();
    }

    const line = await vi.waitFor(() => {
      const found = capture
        .entries()
        .find((entry) => entry.msg === 'idle database connection failed');
      if (!found) throw new Error('no log line yet');
      return found;
    });
    expect(line).toMatchObject({ level: 40, context: 'DatabaseModule', err: { code: '57P01' } });
    expect(line).not.toHaveProperty('req');
    expect(capture.entries().filter((entry) => entry.level === 50)).toEqual([]);
    expect((await db.execute<{ one: number }>(sql`SELECT 1 AS one`)).rows).toEqual([{ one: 1 }]);
  });

  it('closes the pool when the application closes', async () => {
    const pool = app.get<pg.Pool>(DATABASE_POOL);
    expect(pool.ended).toBe(false);

    await app.close();

    expect(pool.ended).toBe(true);
  });

  it('survives a second close: the pool is ended once and nothing is logged as an error', async () => {
    await expect(app.close()).resolves.toBeUndefined();

    const entries = capture.entries();
    expect(entries.filter((entry) => entry.msg === 'database pool closed')).toHaveLength(1);
    expect(entries.filter((entry) => typeof entry.level === 'number' && entry.level >= 50)).toEqual(
      [],
    );
  });
});

describe('dropStaleDatabases', () => {
  it('drops only the databases of the given prefix whose timestamp is old enough', async () => {
    const adminUrl = inject('adminUrl');
    const admin = new pg.Client({ connectionString: adminUrl });
    await admin.connect();
    // A prefix of this run's own: other runs on the same server must not see these names.
    const prefix = `amin_st${randomBytes(3).toString('hex')}`;
    const twoHoursAgo = Date.now() - 2 * 60 * 60 * 1000;
    const stale = `${prefix}_${twoHoursAgo}_abc123`;
    const recent = await createDatabase(adminUrl, prefix);
    // Names that look similar but were not made by createDatabase: never dropped.
    const lookalikes = [
      `${prefix}x_${twoHoursAgo}_abc123`,
      `${prefix}_1`,
      `${prefix}_99_abc123`,
      `${prefix}_${twoHoursAgo}_backup`,
      `${prefix}_${twoHoursAgo}_abc123_copy`,
    ];
    try {
      for (const name of [stale, ...lookalikes]) {
        await admin.query(`CREATE DATABASE ${pg.escapeIdentifier(name)}`);
      }

      const dropped = await dropStaleDatabases(adminUrl, prefix, 60 * 60 * 1000);

      expect(dropped).toEqual([stale]);
      const left = await admin.query<{ datname: string }>(
        'SELECT datname FROM pg_database WHERE datname LIKE $1 ORDER BY datname',
        [`${prefix}%`],
      );
      expect(left.rows.map((row) => row.datname)).toEqual([...lookalikes, recent.name].sort());
    } finally {
      await admin.end();
      for (const name of [recent.name, stale, ...lookalikes]) await dropDatabase(adminUrl, name);
    }
  });
});
```

- [ ] **Step 3: Убедиться, что тесты падают**

Run: `pnpm vitest run apps/api/test/ai-tables.int-spec.ts apps/api/test/migrate.int-spec.ts apps/api/test/schema.int-spec.ts apps/api/test/database.int-spec.ts`

Expected: FAIL. `Test Files  4 failed (4)` и `Tests  30 failed | 9 passed (39)`: все 14 тестов `ai-tables.int-spec.ts` — таблиц и столбцов ещё нет (`TypeError: Cannot read properties of undefined (reading 'Symbol(drizzle:Columns)')`, `… (reading 'customerId')`, `expected undefined to deeply equal [ 'same', 'changed', …(2) ]`, `expected { …(15) } to match object { aiDueAt: null, …(2) }`); `migrate.int-spec.ts` — четыре теста (`expected { applied: 22 } to deeply equal { applied: 24 }`, то же для числа строк журнала и двух запусков, `table "prompts" does not exist`); `schema.int-spec.ts` — все 11 (`relation "lead_events" does not exist` в очистке перед тестом); `database.int-spec.ts` — `connects to the database of this run, with the schema migrated` (список таблиц).

- [ ] **Step 4: Описать таблицы и создать миграцию**

Замените содержимое `apps/api/src/db/schema.ts` целиком на:

```ts
import type { SearchQuery, SearchSupplierStatus } from '@amin/contracts';
import { sql } from 'drizzle-orm';
import {
  type AnyPgColumn,
  bigint,
  boolean,
  check,
  date,
  doublePrecision,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

/**
 * Roles are stored as text with a named CHECK constraint, not as a pgEnum: changing the allowed
 * set is then a plain DROP/ADD CONSTRAINT that drizzle-kit generates and that runs inside the
 * usual migration transaction (a pgEnum ADD VALUE cannot be used in the same transaction).
 */
export const MANAGER_ROLES = ['manager', 'admin'] as const;
export type ManagerRole = (typeof MANAGER_ROLES)[number];

const createdAt = () => timestamp('created_at', { withTimezone: true }).notNull().defaultNow();
/**
 * Kept up to date by the BEFORE UPDATE trigger of migration 0001, so every write path (Drizzle,
 * raw SQL, psql) maintains it. Drizzle's `$onUpdate` would cover only Drizzle's own update().
 */
const updatedAt = () => timestamp('updated_at', { withTimezone: true }).notNull().defaultNow();

export const managers = pgTable(
  'managers',
  {
    // PostgreSQL 18 generates time-ordered ids natively; Drizzle has no helper for uuidv7().
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    email: text('email').notNull(),
    name: text('name').notNull(),
    passwordHash: text('password_hash').notNull(),
    // `enum` narrows the TypeScript type only; the CHECK below is what the database enforces.
    role: text('role', { enum: MANAGER_ROLES }).notNull(),
    active: boolean('active').notNull().default(true),
    mustChangePassword: boolean('must_change_password').notNull().default(true),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    // Case-insensitive uniqueness. A lookup must use lower(email) = lower($1) to hit this index.
    uniqueIndex('managers_email_lower_key').on(sql`lower(${t.email})`),
    check('managers_role_check', sql`${t.role} in ('manager', 'admin')`),
  ],
);

/**
 * No `updated_at` here on purpose: the only columns that change are `last_seen_at` and
 * `expires_at`, and `last_seen_at` already says when the row was last written.
 */
export const managerSessions = pgTable(
  'manager_sessions',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    managerId: uuid('manager_id')
      .notNull()
      .references(() => managers.id, { onDelete: 'cascade' }),
    // SHA-256 of the session token, hex. The token itself is never stored.
    tokenHash: text('token_hash').notNull().unique('manager_sessions_token_hash_key'),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    createdAt: createdAt(),
    lastSeenAt: timestamp('last_seen_at', { withTimezone: true }).notNull().defaultNow(),
    ip: text('ip'),
    userAgent: text('user_agent'),
  },
  (t) => [
    index('manager_sessions_manager_id_idx').on(t.managerId),
    index('manager_sessions_expires_at_idx').on(t.expiresAt),
  ],
);

/**
 * Every login attempt, so that the limits (per email, per address, within a window) hold across
 * web processes and restarts. Rows older than the window are useless; a cleanup job (part 4)
 * removes them.
 */
export const loginAttempts = pgTable(
  'login_attempts',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    /** Lower-cased before insert, so the count per address ignores case like the managers index. */
    email: text('email').notNull(),
    ip: text('ip').notNull(),
    succeeded: boolean('succeeded').notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    index('login_attempts_email_created_at_idx').on(t.email, t.createdAt),
    index('login_attempts_ip_created_at_idx').on(t.ip, t.createdAt),
  ],
);

/**
 * How the last catalog sync of a supplier ended (`suppliers.last_sync_outcome`): `ok`, a supplier
 * error code (`SUPPLIER_ERROR_CODES`, suppliers/supplier-error.ts), `internal` (a failure on our
 * side: the database, a bug) or `interrupted` (the job was stopped: worker shutdown, expiry). Kept
 * here as plain strings, so the schema does not depend on the supplier code; a test checks that the
 * two lists agree.
 */
export const CATALOG_SYNC_OUTCOMES = [
  'ok',
  'auth',
  'timeout',
  'bad_request',
  'narrow_range',
  'no_results',
  'unavailable',
  'unknown',
  'internal',
  'interrupted',
] as const;
export type CatalogSyncOutcome = (typeof CATALOG_SYNC_OUTCOMES)[number];

/** Rows of each kind of a supplier's catalog. */
export interface CatalogCounts {
  departures: number;
  countries: number;
  routes: number;
  resorts: number;
  meals: number;
  hotels: number;
}

/** What the last successful sync saw (`suppliers.last_sync_counts`). */
export interface CatalogSyncSummary extends CatalogCounts {
  /** Rows of the supplier's answers that could not be read and were left out. */
  skipped: { resorts: number; meals: number; hotels: number };
  /**
   * Rows the supplier no longer listed but that stayed active: a shrink too sharp to trust at
   * once. `all` — the whole catalog (departure cities or countries fell by more than half);
   * `countries` — the countries whose resorts or hotels were kept; `departures` — the departure
   * cities whose routes were kept. The next sync that sees the same takes it as real.
   */
  held: {
    all: boolean;
    countries: string[];
    departures: string[];
    routes: number;
    resorts: number;
    hotels: number;
  };
}

/** Adapters the code has. A new one is new code plus a migration that widens the CHECK below. */
export const SUPPLIER_ADAPTERS = ['samo'] as const;
export type SupplierAdapter = (typeof SUPPLIER_ADAPTERS)[number];

/**
 * The suppliers we sell from. Rows come from migrations, not from the admin panel: a supplier is
 * adapter code plus a row. Neither its address nor its token is stored here: both live in the
 * environment under `SUPPLIER_<env_index>_*`, so a write to this table can never send the token
 * to another server. What an adapter can do is declared by its code, not stored either.
 */
export const suppliers = pgTable(
  'suppliers',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    /** Stable machine name (`kompas`): log lines and settings refer to the supplier by it. */
    code: text('code').notNull().unique('suppliers_code_key'),
    name: text('name').notNull(),
    adapter: text('adapter', { enum: SUPPLIER_ADAPTERS }).notNull(),
    /** `N` of `SUPPLIER_<N>_BASE_URL` and `SUPPLIER_<N>_API_TOKEN`, 1 to 9 (config.ts). */
    envIndex: smallint('env_index').notNull().unique('suppliers_env_index_key'),
    /** Switched off by an administrator: kept in the catalog, left out of searches. */
    enabled: boolean('enabled').notNull().default(true),
    /** Our commission on this supplier's prices, percent; unset until an administrator sets it. */
    commissionPercent: numeric('commission_percent', { precision: 5, scale: 2 }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    // The state of the catalog sync, for the «Поставщики» section (part 5). All empty until the
    // first sync.
    /** When the last successful sync finished: the catalog is as of this moment. */
    lastSyncAt: timestamp('last_sync_at', { withTimezone: true }),
    /** When the last sync, successful or not, started. */
    lastSyncAttemptAt: timestamp('last_sync_attempt_at', { withTimezone: true }),
    lastSyncOutcome: text('last_sync_outcome', { enum: CATALOG_SYNC_OUTCOMES }),
    /**
     * The failure of the last sync in a sentence, without the token or the request; on `ok`, what
     * it held back (see `CatalogSyncSummary.held`), or empty.
     */
    lastSyncError: text('last_sync_error'),
    /** What the last successful sync saw; a failed sync leaves it as it was. */
    lastSyncCounts: jsonb('last_sync_counts').$type<CatalogSyncSummary>(),
  },
  (t) => [
    check('suppliers_adapter_check', sql`${t.adapter} in ('samo')`),
    check('suppliers_env_index_check', sql`${t.envIndex} between 1 and 9`),
    check('suppliers_commission_percent_check', sql`${t.commissionPercent} between 0 and 100`),
    check(
      'suppliers_last_sync_outcome_check',
      sql`${t.lastSyncOutcome} in ('ok', 'auth', 'timeout', 'bad_request', 'narrow_range', 'no_results', 'unavailable', 'unknown', 'internal', 'interrupted')`,
    ),
  ],
);

/*
 * The catalog: each supplier's own departure cities, countries, routes, resorts, meal groups and
 * hotels, as its API numbers them (spec, section 4). A row is keyed by the supplier and the
 * supplier's id (`external_id`, text: SAMO's ids are numbers, another API's need not be). The
 * catalog sync (worker, `catalog.sync`) writes it; search and the admin panel read it.
 *
 * Rows are never deleted: a later offer or lead may refer to one. A row the supplier no longer
 * sends is switched off (`active = false`) by the first complete sync that does not see it, and
 * switched back on if it comes back. Which rows a sync saw is kept in the sync's memory (ids only),
 * not in a column: a "seen in sync N" column would rewrite every row on every sync, and an
 * unchanged catalog is meant to cost no writes at all.
 *
 * `name` is what we show (Russian where the supplier has it), `latin_name` the Latin spelling when
 * the supplier sends one besides (SAMO `name` next to `nameAlt`; reference, question 18).
 */
const catalogSupplierId = () =>
  uuid('supplier_id')
    .notNull()
    .references(() => suppliers.id, { onDelete: 'cascade' });
const catalogActive = () => boolean('active').notNull().default(true);

export const supplierDepartures = pgTable(
  'supplier_departures',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    supplierId: catalogSupplierId(),
    /** SAMO `TOWNFROMINC`. */
    externalId: text('external_id').notNull(),
    name: text('name').notNull(),
    latinName: text('latin_name'),
    active: catalogActive(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  // Also the index of "the departures of a supplier": its leading column is supplier_id.
  (t) => [
    uniqueIndex('supplier_departures_supplier_id_external_id_key').on(t.supplierId, t.externalId),
  ],
);

export const supplierCountries = pgTable(
  'supplier_countries',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    supplierId: catalogSupplierId(),
    /** SAMO `STATEINC`. */
    externalId: text('external_id').notNull(),
    name: text('name').notNull(),
    latinName: text('latin_name'),
    active: catalogActive(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex('supplier_countries_supplier_id_external_id_key').on(t.supplierId, t.externalId),
  ],
);

/** Which countries a supplier sells from which departure city (SAMO: STATES of a TOWNFROMINC). */
export const supplierRoutes = pgTable(
  'supplier_routes',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    supplierId: catalogSupplierId(),
    departureExternalId: text('departure_external_id').notNull(),
    countryExternalId: text('country_external_id').notNull(),
    active: catalogActive(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    // Also the index of "the countries from a departure city".
    uniqueIndex('supplier_routes_supplier_id_departure_country_key').on(
      t.supplierId,
      t.departureExternalId,
      t.countryExternalId,
    ),
    // "Which departure cities sell this country": search picks suppliers by it (part 4).
    index('supplier_routes_supplier_id_country_idx')
      .on(t.supplierId, t.countryExternalId)
      .where(sql`${t.active}`),
  ],
);

export const supplierResorts = pgTable(
  'supplier_resorts',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    supplierId: catalogSupplierId(),
    /** SAMO town id, the search filter `TOWNS`. */
    externalId: text('external_id').notNull(),
    countryExternalId: text('country_external_id').notNull(),
    name: text('name').notNull(),
    latinName: text('latin_name'),
    active: catalogActive(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex('supplier_resorts_supplier_id_external_id_key').on(t.supplierId, t.externalId),
    // The resorts of a country, for the search form and the AI (parts 4 and 5).
    index('supplier_resorts_supplier_id_country_idx')
      .on(t.supplierId, t.countryExternalId)
      .where(sql`${t.active}`),
  ],
);

/**
 * Meal groups (`AI`, `BB`, …): SAMO `SearchTour_MEALS` gives the groups, whose ids are what the
 * search filter `MEALS` takes; a price names its meal by another id (`mealKey`).
 */
export const supplierMeals = pgTable(
  'supplier_meals',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    supplierId: catalogSupplierId(),
    externalId: text('external_id').notNull(),
    name: text('name').notNull(),
    latinName: text('latin_name'),
    active: catalogActive(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex('supplier_meals_supplier_id_external_id_key').on(t.supplierId, t.externalId)],
);

/**
 * Hotels, from SAMO `SearchTour_HOTELS`: what search and the AI need to name, place and filter a
 * hotel. Its description, photos and attributes come later, with hotel details.
 */
export const supplierHotels = pgTable(
  'supplier_hotels',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    supplierId: catalogSupplierId(),
    /** SAMO hotel id: the search filter `HOTELS` and `hotelKey` of a price. */
    externalId: text('external_id').notNull(),
    /** The country it was listed under: "the hotels of a country" without a join over resorts. */
    countryExternalId: text('country_external_id').notNull(),
    /** SAMO `townKey`. */
    resortExternalId: text('resort_external_id').notNull(),
    name: text('name').notNull(),
    latinName: text('latin_name'),
    /** The category as the supplier writes it (`*****`, `HV-1`, `3+`); empty when it has none. */
    stars: text('stars'),
    /** SAMO `starKey`: the id of that category. */
    starKey: text('star_key'),
    /**
     * SAMO `starGroupList`: the category groups the hotel belongs to, whose ids are what the
     * search filter `STARS` takes (part 4 filters by stars with them).
     */
    starGroupKeys: text('star_group_keys')
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    /** Both or neither: a hotel on the map (the AI's "near the sea", part 4). */
    latitude: doublePrecision('latitude'),
    longitude: doublePrecision('longitude'),
    active: catalogActive(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex('supplier_hotels_supplier_id_external_id_key').on(t.supplierId, t.externalId),
    index('supplier_hotels_supplier_id_country_idx')
      .on(t.supplierId, t.countryExternalId)
      .where(sql`${t.active}`),
    index('supplier_hotels_supplier_id_resort_idx')
      .on(t.supplierId, t.resortExternalId)
      .where(sql`${t.active}`),
    check('supplier_hotels_latitude_check', sql`${t.latitude} between -90 and 90`),
    check('supplier_hotels_longitude_check', sql`${t.longitude} between -180 and 180`),
    check(
      'supplier_hotels_coordinates_check',
      sql`(${t.latitude} is null) = (${t.longitude} is null)`,
    ),
  ],
);

/**
 * The settings an administrator changed (spec, section 4 «Настройки»), and only those: a key
 * without a row has the default of its description in code (`SETTINGS`, @amin/contracts). A value
 * is checked against that description whenever it is read, so a row an older release wrote never
 * breaks a newer one: a value that no longer passes falls back to the default.
 */
export const settings = pgTable('settings', {
  key: text('key').primaryKey(),
  value: jsonb('value').notNull(),
  /** The administrator who stored the value; empty for a row written outside the admin panel. */
  updatedBy: uuid('updated_by').references(() => managers.id, { onDelete: 'set null' }),
  updatedAt: updatedAt(),
});

/**
 * Every change of a setting: who changed what, from what, to what. Rows are only added. The id is
 * time-ordered (uuidv7) and changes of settings are written one at a time (SettingsStore), so the
 * id gives the order of the changes; the history is read newest first by it.
 */
export const settingsHistory = pgTable('settings_history', {
  id: uuid('id')
    .primaryKey()
    .default(sql`uuidv7()`),
  key: text('key').notNull(),
  /** The stored value before the change; NULL: there was none, the default was in force. */
  oldValue: jsonb('old_value'),
  /** The stored value after the change; NULL: it was removed, the default is in force. */
  newValue: jsonb('new_value'),
  managerId: uuid('manager_id').references(() => managers.id, { onDelete: 'set null' }),
  createdAt: createdAt(),
});

/*
 * Sales (spec, section 4 «Продажа»): every search and every offer it found. An offer is a snapshot
 * of what a supplier answered at that moment — what the manager or the AI showed the customer — and
 * is never updated; a price is never kept as reference data anywhere else. Both are removed 30 days
 * after the search (the cleanup job), except the offers a lead refers to (and their searches):
 * `leads.offer_id` references `offers` with ON DELETE RESTRICT (not CASCADE or SET NULL).
 * `offers.search_id` cascades from `searches`, so only RESTRICT makes a mistaken delete of a lead's
 * offer fail loudly instead of silently taking the offer away.
 */

/**
 * One search: the request as the server read it, what each supplier did, and whether the
 * results are partial. A search whose request was a name no
 * supplier knows is not stored: nobody was asked.
 */
export const searches = pgTable(
  'searches',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    /** Who searched in the admin panel; empty for a search of the AI. */
    managerId: uuid('manager_id').references(() => managers.id, { onDelete: 'set null' }),
    /**
     * The conversation whose AI searched (stage 4); empty for a search in the admin panel. A search
     * the cache gave back belongs to whoever made it first: which offers a conversation was shown
     * is in `conversation_offers`, not here.
     */
    conversationId: uuid('conversation_id').references(() => conversations.id, {
      onDelete: 'set null',
    }),
    query: jsonb('query').$type<SearchQuery>().notNull(),
    /**
     * SHA-256 of the normalized request (hex): the cache finds an earlier search of the same request
     * by it (search/search-plan.ts, `queryHash`).
     */
    queryHash: text('query_hash').notNull(),
    /** A supplier did not answer in full (spec, section 11); such results are never reused. */
    partial: boolean('partial').notNull(),
    /** Offers stored with the search. */
    resultCount: integer('result_count').notNull(),
    /** What each supplier did: the `suppliers` of the API's answer. */
    supplierResults: jsonb('supplier_results').$type<SearchSupplierStatus[]>().notNull(),
    /** From the request to the stored results. */
    durationMs: integer('duration_ms').notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    // The cache: the latest search of a request.
    index('searches_query_hash_created_at_idx').on(t.queryHash, t.createdAt),
    // The cleanup: the oldest searches first.
    index('searches_created_at_idx').on(t.createdAt),
    // The searches of a conversation, newest first (the trace, part 5); also what a conversation's
    // removal clears (`set null`) without reading the table. Searches of the panel have none.
    index('searches_conversation_id_idx')
      .on(t.conversationId, t.createdAt)
      .where(sql`${t.conversationId} is not null`),
    check('searches_result_count_check', sql`${t.resultCount} >= 0`),
  ],
);

/**
 * Places left, as the search reads them: `OFFER_AVAILABILITY` of @amin/contracts (a test checks
 * that the two lists agree).
 */
export const OFFER_AVAILABILITY_VALUES = ['yes', 'few', 'request', 'no', 'unknown'] as const;
/** The same list as SQL, for the CHECK constraints of the columns: `('yes', 'few', …)`. */
const OFFER_AVAILABILITY_SQL = sql.raw(
  `(${OFFER_AVAILABILITY_VALUES.map((value) => `'${value}'`).join(', ')})`,
);

/**
 * An offer a search found, in the common model, in the order of the results (`rank`, from 1:
 * cheapest first). Everything a recheck needs to ask the supplier again is in `request`, in the
 * adapter's own form; `raw` keeps what else the supplier said of the offer that we may show later
 * (tour, placement, return date, special offer).
 */
export const offers = pgTable(
  'offers',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    searchId: uuid('search_id')
      .notNull()
      .references(() => searches.id, { onDelete: 'cascade' }),
    rank: integer('rank').notNull(),
    // No cascade: suppliers are never deleted, and an offer a lead refers to must not vanish.
    supplierId: uuid('supplier_id')
      .notNull()
      .references(() => suppliers.id),
    /** The supplier's id of the offer (SAMO: the `id` of a price, `0x…`). */
    externalOfferId: text('external_offer_id').notNull(),
    request: jsonb('request').$type<Record<string, unknown>>().notNull(),
    hotelExternalId: text('hotel_external_id').notNull(),
    hotelName: text('hotel_name').notNull(),
    resortExternalId: text('resort_external_id').notNull(),
    resortName: text('resort_name').notNull(),
    /** 1 to 5, read from `category`; empty when it has no number. */
    stars: smallint('stars'),
    /** The category as the supplier writes it (`*****`, `HV-1`). */
    category: text('category'),
    room: text('room').notNull(),
    meal: text('meal').notNull(),
    checkIn: date('check_in', { mode: 'string' }).notNull(),
    nights: smallint('nights').notNull(),
    adults: smallint('adults').notNull(),
    childrenAges: smallint('children_ages')
      .array()
      .notNull()
      .default(sql`'{}'::smallint[]`),
    /** The supplier's price for the whole party, in `currency`. */
    price: numeric('price', { precision: 12, scale: 2, mode: 'number' }).notNull(),
    currency: text('currency').notNull(),
    /**
     * `price` in som by `fx_rate`, for reference; both empty when the currency had no rate. Wide
     * enough for the largest price a supplier's answer is read with (SAMO_MAX_PRICE, under 1e10)
     * at the largest rate (KGS_RATE_MAX, 1e4): under 1e14, so 16 digits with the cents. At that
     * size the som price passes 2^53 cents, so its last cent may not survive a JS number.
     */
    priceKgs: numeric('price_kgs', { precision: 16, scale: 2, mode: 'number' }),
    /** Som per unit of `currency` from the settings at the time of the search. */
    fxRate: numeric('fx_rate', { precision: 12, scale: 4, mode: 'number' }),
    hotelAvailability: text('hotel_availability', {
      enum: ['yes', 'few', 'request', 'no', 'unknown'],
    }).notNull(),
    flightThere: text('flight_there', {
      enum: ['yes', 'few', 'request', 'no', 'unknown'],
    }).notNull(),
    flightBack: text('flight_back', { enum: ['yes', 'few', 'request', 'no', 'unknown'] }).notNull(),
    /** Confirmed at once on booking; empty when the supplier did not say. */
    instantConfirmation: boolean('instant_confirmation'),
    raw: jsonb('raw').$type<Record<string, unknown>>().notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    // A page of the results; also "the offers of a search" for the cleanup (leading column).
    uniqueIndex('offers_search_id_rank_key').on(t.searchId, t.rank),
    check('offers_rank_check', sql`${t.rank} >= 1`),
    check('offers_stars_check', sql`${t.stars} between 1 and 5`),
    check('offers_price_check', sql`${t.price} >= 0`),
    check('offers_kgs_check', sql`(${t.priceKgs} is null) = (${t.fxRate} is null)`),
    check(
      'offers_hotel_availability_check',
      sql`${t.hotelAvailability} in ${OFFER_AVAILABILITY_SQL}`,
    ),
    check('offers_flight_there_check', sql`${t.flightThere} in ${OFFER_AVAILABILITY_SQL}`),
    check('offers_flight_back_check', sql`${t.flightBack} in ${OFFER_AVAILABILITY_SQL}`),
  ],
);

/**
 * The supplier error kinds the error log records (`supplier_errors.code`): all but `no_results`,
 * an empty answer. `LOGGED_SUPPLIER_ERROR_CODES` of @amin/contracts (a test checks that the two lists
 * agree).
 */
export const SUPPLIER_ERROR_LOG_CODES = [
  'auth',
  'timeout',
  'bad_request',
  'narrow_range',
  'unavailable',
  'unknown',
] as const;
const SUPPLIER_ERROR_LOG_CODES_SQL = sql.raw(
  `(${SUPPLIER_ERROR_LOG_CODES.map((code) => `'${code}'`).join(', ')})`,
);

/**
 * Every failed request to a supplier (the «Ошибки» section, spec, section 9): what the supplier's
 * client knew of the failure — never the request, its parameters, the answer's body or the token.
 * Written in batches by `SupplierErrorLog`, never updated; kept 30 days (the cleanup job). Not the
 * spec's `supplier_requests`, the trace of every request of the AI's tools (stages 3–4).
 */
export const supplierErrors = pgTable(
  'supplier_errors',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    // Suppliers are never deleted; a test's own supplier takes its errors with it.
    supplierId: uuid('supplier_id')
      .notNull()
      .references(() => suppliers.id, { onDelete: 'cascade' }),
    /** The supplier's method (`SearchTour_PRICES`). */
    action: text('action').notNull(),
    code: text('code', { enum: SUPPLIER_ERROR_LOG_CODES }).notNull(),
    /** The supplier's own error number, when it sent one. */
    samoCode: integer('samo_code'),
    httpStatus: smallint('http_status'),
    /** The client's short explanation, without the token (`SupplierError.detail`). */
    detail: text('detail'),
    durationMs: integer('duration_ms').notNull(),
    /** When the request failed; the row is written up to a few seconds later. */
    occurredAt: timestamp('occurred_at', { withTimezone: true }).notNull(),
  },
  (t) => [
    // The list, newest first, and the cleanup, oldest first; `id` breaks ties of the paging.
    index('supplier_errors_occurred_at_idx').on(t.occurredAt, t.id),
    // The list of one supplier, and its count of the last day.
    index('supplier_errors_supplier_id_occurred_at_idx').on(t.supplierId, t.occurredAt, t.id),
    // The list of one code.
    index('supplier_errors_code_occurred_at_idx').on(t.code, t.occurredAt, t.id),
    check('supplier_errors_code_check', sql`${t.code} in ${SUPPLIER_ERROR_LOG_CODES_SQL}`),
    check('supplier_errors_duration_ms_check', sql`${t.durationMs} >= 0`),
  ],
);

/*
 * Conversations (spec, section 4 «Общение»; stage 3 plan, part 1): who wrote, through which channel,
 * the conversation with them and its messages. The channels write here only through
 * `ConversationsStore` (conversations/conversations-store.ts), which refuses a contact the allow-list
 * of the channel does not have (stage 3: the owner's own WhatsApp number is connected for testing).
 *
 * The allowed values of every enumeration are text with a named CHECK, as everywhere: a new channel
 * (Instagram later, or the official WhatsApp API) is a migration that widens the CHECKs, not an
 * ALTER TYPE.
 */

/** The channels the code has. Stage 3: WhatsApp through WAHA only. */
export const CHANNELS = ['whatsapp'] as const;
export type Channel = (typeof CHANNELS)[number];

/**
 * How a channel names a customer: `phone` — the digits of the international number (the stored
 * form of `PhoneNumberSchema`, @amin/contracts); `lid` — WhatsApp's hidden id of the contact
 * (`…@lid`), without the suffix.
 */
export const IDENTITY_KINDS = ['phone', 'lid'] as const;
export type IdentityKind = (typeof IDENTITY_KINDS)[number];

export const CONVERSATION_MODES = ['ai', 'human'] as const;
export type ConversationMode = (typeof CONVERSATION_MODES)[number];
export const CONVERSATION_STATUSES = ['open', 'closed'] as const;
export type ConversationStatus = (typeof CONVERSATION_STATUSES)[number];
/**
 * Why a conversation waits for a manager (stage 3, part 5): `late_message` — a message of the
 * customer came older than `whatsapp.maxReplyAgeMinutes` (the reconcile found it after an outage):
 * the AI does not answer it, a manager does (spec, section 8 «Сверка»).
 */
export const CONVERSATION_ATTENTIONS = ['late_message'] as const;
export type ConversationAttention = (typeof CONVERSATION_ATTENTIONS)[number];

export const MESSAGE_DIRECTIONS = ['in', 'out'] as const;
export type MessageDirection = (typeof MESSAGE_DIRECTIONS)[number];
/** Who wrote: the customer (always `in`), the AI, a manager (from the panel or the phone), us. */
export const MESSAGE_AUTHORS = ['customer', 'ai', 'manager', 'system'] as const;
export type MessageAuthor = (typeof MESSAGE_AUTHORS)[number];
/** `other` — a kind we keep but do not show yet (a sticker, a location, a contact card). */
export const MESSAGE_TYPES = ['text', 'image', 'audio', 'video', 'document', 'other'] as const;
export type MessageType = (typeof MESSAGE_TYPES)[number];
/**
 * `received` — every incoming message; an outgoing one goes `queued` → `sent` → `delivered` →
 * `read`, or ends `failed` (the channel refused it after the retries) or `cancelled` (an AI reply a
 * manager overtook before it was sent: spec, section 11).
 */
export const MESSAGE_STATUSES = [
  'received',
  'queued',
  'sent',
  'delivered',
  'read',
  'failed',
  'cancelled',
] as const;
export type MessageStatus = (typeof MESSAGE_STATUSES)[number];
/** An attachment is `pending` until `media.fetch` stores its file, or `failed`. */
export const ATTACHMENT_STATUSES = ['pending', 'stored', 'failed'] as const;
export type AttachmentStatus = (typeof ATTACHMENT_STATUSES)[number];

/** A list of allowed values as SQL, for a CHECK: `('a', 'b')`. */
const sqlList = (values: readonly string[]) =>
  sql.raw(`(${values.map((value) => `'${value}'`).join(', ')})`);
/** The stored form of a phone number (`PhoneNumberSchema` of @amin/contracts), for a CHECK. */
const PHONE_NUMBER_SQL = sql.raw(`'^[1-9][0-9]{7,14}$'`);

/** A customer: one person, whatever channels they wrote through. */
export const customers = pgTable(
  'customers',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    /** As the customer gave it, or as the channel showed it; empty until known. */
    name: text('name'),
    /** Digits of the international number; empty until known (a WhatsApp LID, Instagram). */
    phone: text('phone'),
    language: text('language', { enum: ['ru', 'ky'] }),
    /** When the customer agreed to the processing of their data (spec, question 4). */
    consentAt: timestamp('consent_at', { withTimezone: true }),
    /*
     * The customer's WhatsApp profile (stage 3, live fixes; the owner's decision of 2026-10-12:
     * kept, for the numbers of the allow-list only — whatsapp.contacts asks WAHA about them alone,
     * at most once a day, and never about a number taken off the list).
     */
    /** The name the owner's phone has for the contact (its address book), as WhatsApp gives it. */
    contactName: text('contact_name'),
    /** The name the customer gave themselves in WhatsApp (the push name). */
    whatsappName: text('whatsapp_name'),
    /** The profile picture, a file of our storage; empty when there is none, or it is hidden. */
    avatarKey: text('avatar_key'),
    /** When WhatsApp was last asked about the profile (a failed ask: set so it is asked again in an hour); empty until then. */
    profileCheckedAt: timestamp('profile_checked_at', { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    // Two customers with one number are merged by a manager (spec, section 4): not unique.
    index('customers_phone_idx')
      .on(t.phone)
      .where(sql`${t.phone} is not null`),
    check('customers_phone_check', sql`${t.phone} ~ ${PHONE_NUMBER_SQL}`),
    check('customers_language_check', sql`${t.language} in ('ru', 'ky')`),
  ],
);

/**
 * How a channel names a customer. A WhatsApp customer may have two: the number and the LID; a
 * message under either finds the same customer. Rows are only added (and go with the customer).
 */
export const customerIdentities = pgTable(
  'customer_identities',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    customerId: uuid('customer_id')
      .notNull()
      .references(() => customers.id, { onDelete: 'cascade' }),
    channel: text('channel', { enum: CHANNELS }).notNull(),
    kind: text('kind', { enum: IDENTITY_KINDS }).notNull(),
    externalId: text('external_id').notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('customer_identities_channel_kind_external_id_key').on(
      t.channel,
      t.kind,
      t.externalId,
    ),
    index('customer_identities_customer_id_idx').on(t.customerId),
    check('customer_identities_channel_check', sql`${t.channel} in ${sqlList(CHANNELS)}`),
    check('customer_identities_kind_check', sql`${t.kind} in ${sqlList(IDENTITY_KINDS)}`),
    check(
      'customer_identities_phone_check',
      sql`${t.kind} <> 'phone' or ${t.externalId} ~ ${PHONE_NUMBER_SQL}`,
    ),
  ],
);

/**
 * The conversation with a customer in one channel: one per customer and channel. Closing it is a
 * status; the customer's next message opens it again.
 */
export const conversations = pgTable(
  'conversations',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    // No cascade: a customer with conversations is merged, not deleted.
    customerId: uuid('customer_id')
      .notNull()
      .references(() => customers.id),
    channel: text('channel', { enum: CHANNELS }).notNull(),
    /** Who answers: the AI (stage 4) or a manager. */
    mode: text('mode', { enum: CONVERSATION_MODES }).notNull(),
    status: text('status', { enum: CONVERSATION_STATUSES }).notNull().default('open'),
    /** The contact existed in WhatsApp before the number was connected (spec, section 8). */
    preexisting: boolean('preexisting').notNull().default(false),
    assignedManagerId: uuid('assigned_manager_id').references(() => managers.id, {
      onDelete: 'set null',
    }),
    /** The time of the latest message either way, as the channel gave it. */
    lastMessageAt: timestamp('last_message_at', { withTimezone: true }),
    /** The time of the customer's latest message. */
    lastCustomerMessageAt: timestamp('last_customer_message_at', { withTimezone: true }),
    /** The customer's messages since a manager last read the conversation; kept, not counted. */
    unreadCount: integer('unread_count').notNull().default(0),
    /**
     * When `mode` last changed: by a manager (now), or by a message from the phone (its time). A
     * message from the phone older than this — the reconcile brings old ones — leaves the mode as it
     * is (stage 3, part 1 «Переносы»). Empty until the first change.
     */
    modeChangedAt: timestamp('mode_changed_at', { withTimezone: true }),
    /** Why the conversation waits for a manager; empty when it does not. */
    attention: text('attention', { enum: CONVERSATION_ATTENTIONS }),
    /** When it began to wait: set with `attention`, cleared with it. */
    attentionAt: timestamp('attention_at', { withTimezone: true }),
    /*
     * The AI's turn (stage 4, part 4). A message of the customer in a conversation of the AI sets
     * when the turn is due: the message's time plus `pace.silenceSeconds`, but no later than the
     * first message of the series plus `pace.seriesMaxSeconds`. The job `ai.reply` that comes
     * earlier puts itself off to that time. Both are cleared when the turn starts.
     */
    /** When the AI's turn is due; empty when none is waiting. */
    aiDueAt: timestamp('ai_due_at', { withTimezone: true }),
    /** The first message of the series the waiting turn answers. */
    aiSeriesStartedAt: timestamp('ai_series_started_at', { withTimezone: true }),
    /** Failed turns in a row: the second hands the conversation to a manager (spec, section 7). */
    aiFailures: smallint('ai_failures').notNull().default(0),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex('conversations_customer_id_channel_key').on(t.customerId, t.channel),
    // The lists of the «Диалоги» section (part 6), newest first: `last_message_at desc, id desc`
    // — the backward scan of these indexes; `id` breaks ties of the paging. A conversation is
    // stored together with its first message, so the column is set from its first commit on; the
    // lists still skip a row without it (`is not null`), which these indexes serve as well. All
    // conversations; those of one status (open, closed); those assigned to one manager; those that
    // wait for a manager (few at any time).
    index('conversations_last_message_at_idx').on(t.lastMessageAt, t.id),
    index('conversations_status_last_message_at_idx').on(t.status, t.lastMessageAt, t.id),
    index('conversations_assigned_manager_id_idx').on(t.assignedManagerId, t.lastMessageAt, t.id),
    index('conversations_attention_idx')
      .on(t.lastMessageAt, t.id)
      .where(sql`${t.attention} is not null`),
    check('conversations_channel_check', sql`${t.channel} in ${sqlList(CHANNELS)}`),
    check('conversations_mode_check', sql`${t.mode} in ${sqlList(CONVERSATION_MODES)}`),
    check('conversations_status_check', sql`${t.status} in ${sqlList(CONVERSATION_STATUSES)}`),
    check('conversations_unread_count_check', sql`${t.unreadCount} >= 0`),
    check(
      'conversations_attention_check',
      sql`${t.attention} in ${sqlList(CONVERSATION_ATTENTIONS)}`,
    ),
    check(
      'conversations_attention_at_check',
      sql`(${t.attention} is null) = (${t.attentionAt} is null)`,
    ),
    check('conversations_ai_failures_check', sql`${t.aiFailures} >= 0`),
    check(
      'conversations_ai_due_at_check',
      sql`(${t.aiDueAt} is null) = (${t.aiSeriesStartedAt} is null)`,
    ),
  ],
);

/** One previous version of an edited message: its text, and when it was replaced. */
export interface MessageVersion {
  text: string | null;
  replacedAt: string;
}

/**
 * A message of a conversation, either way. `external_id` is the channel's own id of the message
 * (WhatsApp: the id without the chat prefix, since one chat comes now with the number, now with the
 * LID); a message comes in once whatever the channel repeats. An outgoing message may have none
 * until the channel gives one.
 */
export const messages = pgTable(
  'messages',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    conversationId: uuid('conversation_id')
      .notNull()
      .references(() => conversations.id, { onDelete: 'cascade' }),
    channel: text('channel', { enum: CHANNELS }).notNull(),
    direction: text('direction', { enum: MESSAGE_DIRECTIONS }).notNull(),
    author: text('author', { enum: MESSAGE_AUTHORS }).notNull(),
    /** The manager who wrote it in the panel; empty for one sent from the phone. */
    managerId: uuid('manager_id').references(() => managers.id, { onDelete: 'set null' }),
    type: text('type', { enum: MESSAGE_TYPES }).notNull(),
    /** The current version: the text, or the caption of an attachment; empty for none. */
    text: text('text'),
    /** The versions before the current one, oldest first. */
    editHistory: jsonb('edit_history')
      .$type<MessageVersion[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    /** What a voice message says (stage 5). */
    transcript: text('transcript'),
    editedAt: timestamp('edited_at', { withTimezone: true }),
    /** The customer deleted it; the text stays for the manager (spec, section 8). */
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
    externalId: text('external_id'),
    status: text('status', { enum: MESSAGE_STATUSES }).notNull(),
    /** Why sending failed, without the customer's data (stage 2, part 6: shown in «Ошибки»). */
    error: text('error'),
    /**
     * An outgoing message whose typing began (message.send, part 3): when it goes out — the time
     * the customer sees "typing…" for. Empty until then. A message still `queued` with it counts
     * for the pace as gone out.
     */
    typingUntil: timestamp('typing_until', { withTimezone: true }),
    /**
     * The lease of the attempt that is sending the message now: no other attempt sends it before
     * this time. Cleared when the attempt ends; one left behind after it passed means the attempt
     * ended without saying how (the worker was killed, the database went away), and the message is
     * not sent again blindly (message.send, part 3).
     */
    sendingUntil: timestamp('sending_until', { withTimezone: true }),
    /** The customer's reaction to the message (an emoji); empty when none, or taken back. */
    reaction: text('reaction'),
    /** When the customer last reacted, by the channel's clock: an older reaction changes nothing. */
    reactedAt: timestamp('reacted_at', { withTimezone: true }),
    /**
     * An outgoing message `queued` that waits for the channel (stage 3, part 5): its session does
     * not work, or WhatsApp restricts messages to new contacts and this one goes to a new contact.
     * It has no job meanwhile; the watchdog clears this and queues the job once the channel can take
     * it (spec, section 11: «исходящие ждут в очереди … после нового QR-кода очередь отправляется»).
     */
    heldAt: timestamp('held_at', { withTimezone: true }),
    /** When the message was written, by the channel's clock; the order of the conversation. */
    occurredAt: timestamp('occurred_at', { withTimezone: true }).notNull(),
    /**
     * The message this one answers, quoted (stage 3, live fixes): one of the same conversation;
     * empty for none, or when the quoted one is not stored (older than the connection).
     */
    replyToId: uuid('reply_to_id').references((): AnyPgColumn => messages.id, {
      onDelete: 'set null',
    }),
    /**
     * The AI's last reply before the conversation goes to a manager (stage 4: after a lead, or
     * `handoff_to_human`): queued in the same transaction that switches the mode to `human`, and
     * still sent in that mode. A manager's reply or «взять» cancels it like any AI reply.
     */
    handoffFinal: boolean('handoff_final').notNull().default(false),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex('messages_channel_external_id_key').on(t.channel, t.externalId),
    // The replies to a message: what its removal clears (`set null`) without reading the table.
    index('messages_reply_to_id_idx')
      .on(t.replyToId)
      .where(sql`${t.replyToId} is not null`),
    // A page of a conversation, by time, without OFFSET (part 6); also the pace of one
    // conversation (part 2: its outgoing messages of the last hour, the latest one sent).
    index('messages_conversation_id_occurred_at_idx').on(t.conversationId, t.occurredAt, t.id),
    // The pace of the whole number (part 2): the outgoing messages sent in the last minute.
    index('messages_out_status_occurred_at_idx')
      .on(t.status, t.occurredAt)
      .where(sql`${t.direction} = 'out'`),
    // The messages still to send of a conversation: the AI's replies a manager overtakes
    // (cancelQueuedAiReplies). Few rows at any time, whatever the size of the table.
    index('messages_queued_conversation_id_idx')
      .on(t.conversationId)
      .where(sql`${t.status} = 'queued'`),
    // The messages held for the channel (the watchdog releases them): none at most times.
    index('messages_held_at_idx')
      .on(t.heldAt)
      .where(sql`${t.heldAt} is not null`),
    check('messages_channel_check', sql`${t.channel} in ${sqlList(CHANNELS)}`),
    check('messages_direction_check', sql`${t.direction} in ${sqlList(MESSAGE_DIRECTIONS)}`),
    check('messages_author_check', sql`${t.author} in ${sqlList(MESSAGE_AUTHORS)}`),
    check('messages_type_check', sql`${t.type} in ${sqlList(MESSAGE_TYPES)}`),
    check('messages_status_check', sql`${t.status} in ${sqlList(MESSAGE_STATUSES)}`),
    // Only the customer writes in, and an incoming message is only ever `received`.
    check(
      'messages_direction_author_check',
      sql`(${t.direction} = 'in') = (${t.author} = 'customer')`,
    ),
    check(
      'messages_direction_status_check',
      sql`(${t.direction} = 'in') = (${t.status} = 'received')`,
    ),
    check('messages_manager_id_check', sql`${t.managerId} is null or ${t.author} = 'manager'`),
    // WAHA's reaction is an emoji, at most 100 characters (waha-events.ts reads it so).
    check('messages_reaction_check', sql`char_length(${t.reaction}) <= 100`),
    check('messages_handoff_final_check', sql`not ${t.handoffFinal} or ${t.author} = 'ai'`),
  ],
);

/**
 * A file of a message. The channel keeps it for minutes only, so `media.fetch` (part 2) copies it
 * to our storage at once: `storage_key` is set exactly when it is `stored`.
 */
export const attachments = pgTable(
  'attachments',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    messageId: uuid('message_id')
      .notNull()
      .references(() => messages.id, { onDelete: 'cascade' }),
    /** Its place among the message's files, from 0: a repeated event adds none twice. */
    position: smallint('position').notNull(),
    mimeType: text('mime_type'),
    fileName: text('file_name'),
    /** Bytes; known once stored, or earlier when the channel says. */
    size: bigint('size', { mode: 'number' }),
    /** Seconds, for a voice message or a video. */
    duration: integer('duration'),
    storageKey: text('storage_key'),
    status: text('status', { enum: ATTACHMENT_STATUSES }).notNull().default('pending'),
    /** Why the file could not be fetched, without the customer's data. */
    error: text('error'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex('attachments_message_id_position_key').on(t.messageId, t.position),
    check('attachments_status_check', sql`${t.status} in ${sqlList(ATTACHMENT_STATUSES)}`),
    check('attachments_position_check', sql`${t.position} >= 0`),
    check('attachments_size_check', sql`${t.size} >= 0`),
    check('attachments_duration_check', sql`${t.duration} >= 0`),
    check(
      'attachments_storage_key_check',
      sql`(${t.status} = 'stored') = (${t.storageKey} is not null)`,
    ),
  ],
);

/**
 * Every event a channel sent us, as it came, of the chats the allow-list has (part 2 writes it
 * together with the job that processes it, part 3 drops every other chat before this). The
 * channel's own id of the event makes a repeated delivery a no-op. Kept 30 days (the cleanup job).
 * `processed_at` is the only column that changes, so there is no `updated_at`.
 */
export const channelEvents = pgTable(
  'channel_events',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    channel: text('channel', { enum: CHANNELS }).notNull(),
    /** The channel's id of the event (WAHA: `evt_…`). */
    sourceId: text('source_id').notNull(),
    /** The kind of event (WAHA: `message.any`, `message.ack`, …). */
    event: text('event').notNull(),
    payload: jsonb('payload').$type<Record<string, unknown>>().notNull(),
    receivedAt: timestamp('received_at', { withTimezone: true }).notNull().defaultNow(),
    processedAt: timestamp('processed_at', { withTimezone: true }),
  },
  (t) => [
    uniqueIndex('channel_events_channel_source_id_key').on(t.channel, t.sourceId),
    // The cleanup, oldest first.
    index('channel_events_received_at_idx').on(t.receivedAt),
    check('channel_events_channel_check', sql`${t.channel} in ${sqlList(CHANNELS)}`),
  ],
);

/**
 * What the platform knows of each number of the WhatsApp allow-list (stage 3, part 3), and only of
 * those: its LID, so a message that names the chat by LID is admitted (the webhook drops every LID
 * not here), and whether the owner's account had a chat with it before it was connected
 * (`preexisting`: a conversation it starts is a manager's). The job `whatsapp.contacts` fills it
 * from WAHA and removes the numbers no longer listed; unlinking the number empties it.
 */
export const whatsappContacts = pgTable(
  'whatsapp_contacts',
  {
    /** Digits of the international number, as the allow-list has it. */
    number: text('number').primaryKey(),
    /** The digits of the LID (`…@lid` without the suffix); empty until WAHA gives one. */
    lid: text('lid'),
    /** Empty until checked (it needs the moment of connection and a working session). */
    preexisting: boolean('preexisting'),
    checkedAt: timestamp('checked_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('whatsapp_contacts_lid_key').on(t.lid),
    check('whatsapp_contacts_number_check', sql`${t.number} ~ ${PHONE_NUMBER_SQL}`),
    check('whatsapp_contacts_lid_check', sql`${t.lid} ~ '^[0-9]{1,20}$'`),
  ],
);

/**
 * The WAHA session once it first worked: when (spec, section 8 — messages older than the first
 * connection are never added, and a chat older than it is `preexisting`). One row per session
 * name; unlinking the number removes it, so the next number starts afresh.
 */
export const whatsappSession = pgTable('whatsapp_session', {
  name: text('name').primaryKey(),
  connectedAt: timestamp('connected_at', { withTimezone: true }).notNull(),
});

/**
 * The states of a channel's session as the watchdog last saw them (stage 3, part 5): WAHA's own
 * (`SessionInfo.status`), `none` — WAHA has no session, `unavailable` — WAHA did not answer. The
 * same list as WHATSAPP_SESSION_STATES of @amin/contracts (a test checks that they agree).
 */
export const CHANNEL_SESSION_STATES = [
  'none',
  'unavailable',
  'STOPPED',
  'STARTING',
  'SCAN_QR_CODE',
  'PASSKEY_REQUIRED',
  'PASSKEY_CONFIRMATION_REQUIRED',
  'WORKING',
  'FAILED',
] as const;
export type ChannelSessionState = (typeof CHANNEL_SESSION_STATES)[number];
/**
 * WhatsApp's limits on writing to new contacts (spec, section 8; WAHA `/timelock` — the reachout
 * timelock, error 463; `/capping` — the quota of new chats, error 475).
 */
export const CHANNEL_RESTRICTIONS = ['timelock', 'capping'] as const;
export type ChannelRestriction = (typeof CHANNEL_RESTRICTIONS)[number];
/** Why the watchdog restarted a session (spec, section 8 «Сторож канала»). */
export const RESTART_REASONS = ['session', 'send_failures', 'silence'] as const;
export type RestartReason = (typeof RESTART_REASONS)[number];

/**
 * What the watchdog (`channel.watchdog`, once a minute) last saw of each channel, one row per
 * channel: the state of the session and since when, a restriction of WhatsApp and when it ends,
 * its own last restart, and how far the reconcile got. Nothing of the account or of a chat: the
 * alerts of the admin panel are read from here. `message.send` reads it to hold messages while the
 * channel cannot take them.
 */
export const channelWatch = pgTable(
  'channel_watch',
  {
    channel: text('channel', { enum: CHANNELS }).primaryKey(),
    session: text('session', { enum: CHANNEL_SESSION_STATES }).notNull(),
    /** When the session was first seen in this state. */
    sessionSince: timestamp('session_since', { withTimezone: true }).notNull(),
    /** A restriction of WhatsApp in force; empty when none. */
    restriction: text('restriction', { enum: CHANNEL_RESTRICTIONS }),
    /** When it ends, as WhatsApp said; empty while unknown (an error 463 before the next check). */
    restrictedUntil: timestamp('restricted_until', { withTimezone: true }),
    /** The watchdog's last restart of the session, and why. */
    restartedAt: timestamp('restarted_at', { withTimezone: true }),
    restartReason: text('restart_reason', { enum: RESTART_REASONS }),
    /** Restarts in a row that did not bring the session back to WORKING; the watchdog stops at RESTARTS_MAX. */
    restartsInRow: integer('restarts_in_row').notNull().default(0),
    /** The end of the window the last complete reconcile read (its start time). */
    reconciledAt: timestamp('reconciled_at', { withTimezone: true }),
    checkedAt: timestamp('checked_at', { withTimezone: true }).notNull(),
  },
  (t) => [
    check('channel_watch_channel_check', sql`${t.channel} in ${sqlList(CHANNELS)}`),
    check('channel_watch_session_check', sql`${t.session} in ${sqlList(CHANNEL_SESSION_STATES)}`),
    check(
      'channel_watch_restriction_check',
      sql`${t.restriction} in ${sqlList(CHANNEL_RESTRICTIONS)}`,
    ),
    check(
      'channel_watch_restricted_until_check',
      sql`${t.restrictedUntil} is null or ${t.restriction} is not null`,
    ),
    check(
      'channel_watch_restart_reason_check',
      sql`${t.restartReason} in ${sqlList(RESTART_REASONS)}`,
    ),
    check(
      'channel_watch_restarted_at_check',
      sql`(${t.restartedAt} is null) = (${t.restartReason} is null)`,
    ),
    check('channel_watch_restarts_in_row_check', sql`${t.restartsInRow} >= 0`),
  ],
);

/*
 * The AI (spec, sections 4 «Работа AI», «Продажа», «Управление» and 7; stage 4 plan, part 1): its
 * prompts, its turns and what each one did, the offers a conversation was shown, and the leads.
 * The model never sees a supplier's address, token or answer as it came: only what our tools give
 * it (the owner's decision, stage 4 plan).
 */

/**
 * The parts of the system prompt an administrator edits (the «AI» section, part 5): `system.*` go
 * into every request, in this order; `service.greeting` into the first turn of a conversation;
 * `service.handoff` is what the customer gets when the AI fails twice; `service.after_lead` tells
 * the AI what to say once a lead is made. The rules of prices, leads and safety are code, not text
 * here.
 */
export const PROMPT_KEYS = [
  'system.role',
  'system.sales',
  'system.channel.whatsapp',
  'service.greeting',
  'service.handoff',
  'service.after_lead',
] as const;
export type PromptKey = (typeof PROMPT_KEYS)[number];
/** The longest text of one version, in characters. */
export const PROMPT_CONTENT_MAX = 20_000;

/**
 * Every version of every prompt. An edit adds a version (the next number) and makes it the active
 * one; going back makes an earlier one active again. One version of a key is active, and the first
 * versions come from migration 0023. Rows are never deleted: who wrote what stays.
 */
export const prompts = pgTable(
  'prompts',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    key: text('key', { enum: PROMPT_KEYS }).notNull(),
    /** From 1, per key. */
    version: integer('version').notNull(),
    content: text('content').notNull(),
    active: boolean('active').notNull().default(false),
    /** The administrator who wrote it; empty for the first versions (the migration). */
    createdBy: uuid('created_by').references(() => managers.id, { onDelete: 'set null' }),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('prompts_key_version_key').on(t.key, t.version),
    // One active version per key; also the read of the active ones (a few rows).
    uniqueIndex('prompts_key_active_key')
      .on(t.key)
      .where(sql`${t.active}`),
    check('prompts_key_check', sql`${t.key} in ${sqlList(PROMPT_KEYS)}`),
    check('prompts_version_check', sql`${t.version} >= 1`),
    check(
      'prompts_content_check',
      sql`char_length(${t.content}) between 1 and ${sql.raw(String(PROMPT_CONTENT_MAX))}`,
    ),
  ],
);

/**
 * `running` — a job holds the turn (its lease); `done` — it ended, with a reply or without one;
 * `interrupted` — the worker stopped under it (the job runs again); `failed` — it failed.
 */
export const AI_TURN_STATUSES = ['running', 'done', 'interrupted', 'failed'] as const;
export type AiTurnStatus = (typeof AI_TURN_STATUSES)[number];

/**
 * One turn of the AI in a conversation (spec, section 7): the job `ai.reply` from the silence to the
 * reply. At most one turn of a conversation runs at a time: its row is `running` (the partial
 * unique index), and its lease says until when; a job that finds a live lease of another puts
 * itself off, one that finds a lease run out takes the turn over. A turn may start over when the
 * customer writes meanwhile: each pass is a row of `ai_runs`.
 */
export const aiTurns = pgTable(
  'ai_turns',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    conversationId: uuid('conversation_id')
      .notNull()
      .references(() => conversations.id, { onDelete: 'cascade' }),
    status: text('status', { enum: AI_TURN_STATUSES }).notNull().default('running'),
    /** No other job takes this turn before this time; the job renews it while it works. */
    leaseUntil: timestamp('lease_until', { withTimezone: true }).notNull(),
    /** Times the turn started over because the customer wrote again (`pace.maxRestarts`). */
    restarts: smallint('restarts').notNull().default(0),
    createdAt: createdAt(),
    /** When it stopped running; empty while it runs. */
    finishedAt: timestamp('finished_at', { withTimezone: true }),
  },
  (t) => [
    uniqueIndex('ai_turns_running_key')
      .on(t.conversationId)
      .where(sql`${t.status} = 'running'`),
    // The turns of a conversation; also what its removal deletes without reading the table.
    index('ai_turns_conversation_id_idx').on(t.conversationId, t.createdAt),
    check('ai_turns_status_check', sql`${t.status} in ${sqlList(AI_TURN_STATUSES)}`),
    check('ai_turns_restarts_check', sql`${t.restarts} >= 0`),
    check('ai_turns_finished_at_check', sql`(${t.status} = 'running') = (${t.finishedAt} is null)`),
  ],
);

/**
 * `running` — the model is being asked; `replied` — its reply is queued; `superseded` — the
 * customer wrote meanwhile and the turn started over without this reply; `failed` — the model or
 * our code failed (`error`); `interrupted` — the worker stopped.
 */
export const AI_RUN_STATUSES = [
  'running',
  'replied',
  'superseded',
  'failed',
  'interrupted',
] as const;
export type AiRunStatus = (typeof AI_RUN_STATUSES)[number];

/**
 * One pass of a turn: the requests to the model and the tools it called, until one reply (spec,
 * section 7, step 5). Counts and codes only: no text of the customer or of the model, so a run is
 * kept for good (the cost by day, the «AI» section); what the tools were given and gave back is in
 * `tool_calls`, kept 90 days. The cost is in US dollars by the prices of `AI_MODELS` at the time.
 */
export const aiRuns = pgTable(
  'ai_runs',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    turnId: uuid('turn_id')
      .notNull()
      .references(() => aiTurns.id, { onDelete: 'cascade' }),
    conversationId: uuid('conversation_id')
      .notNull()
      .references(() => conversations.id, { onDelete: 'cascade' }),
    /**
     * The customer's latest message the run saw: the one it answers (the trace). Not what tells a
     * repeated job: an edit after a reply (part 4) starts a turn with the same latest message, so
     * a repeated job is told by `conversations.ai_due_at` (cleared when a turn is taken) and its
     * turn's status.
     */
    triggerMessageId: uuid('trigger_message_id').references(() => messages.id, {
      onDelete: 'set null',
    }),
    /** The AI's reply it queued; empty until then, or when there is none. */
    replyMessageId: uuid('reply_message_id').references(() => messages.id, {
      onDelete: 'set null',
    }),
    /** The model's id (`AI_MODELS`), as the request named it. */
    model: text('model').notNull(),
    /** The reasoning effort of the requests (`reasoning.effort`). */
    effort: text('effort').notNull(),
    /** The version of each prompt the requests were built from. */
    promptVersions: jsonb('prompt_versions')
      .$type<Partial<Record<PromptKey, number>>>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    status: text('status', { enum: AI_RUN_STATUSES }).notNull().default('running'),
    /** Requests to the model so far. */
    steps: smallint('steps').notNull().default(0),
    /** Tokens of all its requests together: input (the cache's included), then of the cache. */
    inputTokens: integer('input_tokens').notNull().default(0),
    cacheReadTokens: integer('cache_read_tokens').notNull().default(0),
    cacheWriteTokens: integer('cache_write_tokens').notNull().default(0),
    /** Output, the reasoning's included; then the reasoning alone. */
    outputTokens: integer('output_tokens').notNull().default(0),
    reasoningTokens: integer('reasoning_tokens').notNull().default(0),
    costUsd: numeric('cost_usd', { precision: 12, scale: 8, mode: 'number' }).notNull().default(0),
    /** From its start to its end; empty while it runs. */
    durationMs: integer('duration_ms'),
    /** Why it failed: a code (`model_unavailable`, `incomplete`, …), never a text of the model. */
    error: text('error'),
    createdAt: createdAt(),
    finishedAt: timestamp('finished_at', { withTimezone: true }),
  },
  (t) => [
    // The runs of a conversation, newest first.
    index('ai_runs_conversation_id_created_at_idx').on(t.conversationId, t.createdAt),
    index('ai_runs_turn_id_idx').on(t.turnId),
    // The cost by day (the «AI» section) and the daily limit: the runs of a range of time.
    index('ai_runs_created_at_idx').on(t.createdAt),
    // The run behind a message: its trace (the reply), or whether it was answered (the trigger);
    // also what a message's removal clears without reading the table.
    index('ai_runs_trigger_message_id_idx')
      .on(t.triggerMessageId)
      .where(sql`${t.triggerMessageId} is not null`),
    uniqueIndex('ai_runs_reply_message_id_key')
      .on(t.replyMessageId)
      .where(sql`${t.replyMessageId} is not null`),
    check('ai_runs_status_check', sql`${t.status} in ${sqlList(AI_RUN_STATUSES)}`),
    check(
      'ai_runs_tokens_check',
      sql`${t.steps} >= 0 and ${t.inputTokens} >= 0 and ${t.cacheReadTokens} >= 0 and ${t.cacheWriteTokens} >= 0 and ${t.outputTokens} >= 0 and ${t.reasoningTokens} >= 0`,
    ),
    check('ai_runs_cost_usd_check', sql`${t.costUsd} >= 0`),
    check('ai_runs_duration_ms_check', sql`${t.durationMs} >= 0`),
    check('ai_runs_error_check', sql`char_length(${t.error}) between 1 and 100`),
    check('ai_runs_finished_at_check', sql`(${t.status} = 'running') = (${t.finishedAt} is null)`),
  ],
);

/** How a call of a tool ended: with its answer, or with an error code. */
export const TOOL_CALL_STATUSES = ['ok', 'error'] as const;
export type ToolCallStatus = (typeof TOOL_CALL_STATUSES)[number];

/**
 * Every call of a tool of a run, with what it was given and what it gave back as the model saw
 * them. `create_lead` is given the customer's name, so these rows are kept 90 days (the cleanup
 * job), the run itself for good (the owner's decision, stage 4 plan, question 6).
 */
export const toolCalls = pgTable(
  'tool_calls',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    aiRunId: uuid('ai_run_id')
      .notNull()
      .references(() => aiRuns.id, { onDelete: 'cascade' }),
    /** The request to the model that asked for it, from 1. */
    step: smallint('step').notNull(),
    name: text('name').notNull(),
    input: jsonb('input').$type<Record<string, unknown>>().notNull(),
    /** Its answer; empty when it failed before it had one. */
    output: jsonb('output').$type<Record<string, unknown>>(),
    status: text('status', { enum: TOOL_CALL_STATUSES }).notNull(),
    /** Why it failed: a code (`supplier_unavailable`, `bad_request: <field>`), no supplier's text. */
    error: text('error'),
    durationMs: integer('duration_ms').notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    // The steps of a run, in order (the trace).
    index('tool_calls_ai_run_id_idx').on(t.aiRunId, t.step),
    // The cleanup, oldest first.
    index('tool_calls_created_at_idx').on(t.createdAt),
    // The failures, newest first (the «Ошибки» section): few at any time.
    index('tool_calls_error_created_at_idx')
      .on(t.createdAt)
      .where(sql`${t.status} = 'error'`),
    check('tool_calls_status_check', sql`${t.status} in ${sqlList(TOOL_CALL_STATUSES)}`),
    check('tool_calls_step_check', sql`${t.step} >= 1`),
    check('tool_calls_name_check', sql`char_length(${t.name}) between 1 and 64`),
    check('tool_calls_error_check', sql`char_length(${t.error}) between 1 and 200`),
    check('tool_calls_duration_ms_check', sql`${t.durationMs} >= 0`),
  ],
);

/**
 * The offers the AI showed a conversation, under short numbers of that conversation (`T1`, `T2`,
 * … — the model never sees an offer's id). A lead is made only by a number shown to its own
 * conversation; the search itself may be another's (the cache). Goes with the offer (30 days).
 */
export const conversationOffers = pgTable(
  'conversation_offers',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    conversationId: uuid('conversation_id')
      .notNull()
      .references(() => conversations.id, { onDelete: 'cascade' }),
    /** The number the model sees, from 1, per conversation. */
    number: integer('number').notNull(),
    offerId: uuid('offer_id')
      .notNull()
      .references(() => offers.id, { onDelete: 'cascade' }),
    shownAt: timestamp('shown_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('conversation_offers_conversation_id_number_key').on(t.conversationId, t.number),
    uniqueIndex('conversation_offers_conversation_id_offer_id_key').on(t.conversationId, t.offerId),
    // What the cleanup of offers removes with them, without reading the table.
    index('conversation_offers_offer_id_idx').on(t.offerId),
    check('conversation_offers_number_check', sql`${t.number} >= 1`),
  ],
);

/** The way of a lead (spec, section 4 «Продажа»). */
export const LEAD_STATUSES = ['new', 'in_progress', 'booked', 'paid', 'cancelled'] as const;
export type LeadStatus = (typeof LEAD_STATUSES)[number];
/** What the recheck of the price found: `RECHECK_STATUSES` of @amin/contracts (a test checks). */
export const LEAD_RECHECK_STATUSES = ['same', 'changed', 'unavailable', 'unconfirmed'] as const;
export type LeadRecheckStatus = (typeof LEAD_RECHECK_STATUSES)[number];
/** Who made the lead: the AI (`create_lead`), or a manager by hand. */
export const LEAD_SOURCES = ['ai', 'manager'] as const;
export type LeadSource = (typeof LEAD_SOURCES)[number];

/**
 * A lead: a customer chose an offer (spec, section 7 «Заявка»). One per conversation and offer: the
 * AI asking again gives the same lead. The offer stays as long as the lead does (RESTRICT, and the
 * cleanup of searches leaves the searches of leads alone). The phone is the channel's, never the
 * model's.
 */
export const leads = pgTable(
  'leads',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    // No cascade: a conversation and a customer are never deleted while they have leads.
    conversationId: uuid('conversation_id')
      .notNull()
      .references(() => conversations.id),
    customerId: uuid('customer_id')
      .notNull()
      .references(() => customers.id),
    offerId: uuid('offer_id')
      .notNull()
      .references(() => offers.id, { onDelete: 'restrict' }),
    source: text('source', { enum: LEAD_SOURCES }).notNull(),
    status: text('status', { enum: LEAD_STATUSES }).notNull().default('new'),
    /** The price of the offer when it was found, in `currency`. */
    priceAtSearch: numeric('price_at_search', {
      precision: 12,
      scale: 2,
      mode: 'number',
    }).notNull(),
    /** The price the recheck found: with `same` and `changed`, empty otherwise. */
    priceAtRecheck: numeric('price_at_recheck', { precision: 12, scale: 2, mode: 'number' }),
    recheckStatus: text('recheck_status', { enum: LEAD_RECHECK_STATUSES }).notNull(),
    currency: text('currency').notNull(),
    /** As the customer gave it. */
    customerName: text('customer_name').notNull(),
    /** Digits of the international number, from the channel; empty when the channel has none. */
    phone: text('phone'),
    /** The supplier's number of the booking, once a manager made it. */
    supplierBookingRef: text('supplier_booking_ref'),
    /** Our commission on the lead, in `currency`; empty until known. */
    commissionAmount: numeric('commission_amount', { precision: 12, scale: 2, mode: 'number' }),
    assignedManagerId: uuid('assigned_manager_id').references(() => managers.id, {
      onDelete: 'set null',
    }),
    note: text('note'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex('leads_conversation_id_offer_id_key').on(t.conversationId, t.offerId),
    // RESTRICT is checked by it when the cleanup removes offers.
    index('leads_offer_id_idx').on(t.offerId),
    index('leads_customer_id_idx').on(t.customerId),
    // The «Заявки» section, newest first: all, or of one status; `id` breaks ties of the paging.
    index('leads_created_at_idx').on(t.createdAt, t.id),
    index('leads_status_created_at_idx').on(t.status, t.createdAt, t.id),
    check('leads_source_check', sql`${t.source} in ${sqlList(LEAD_SOURCES)}`),
    check('leads_status_check', sql`${t.status} in ${sqlList(LEAD_STATUSES)}`),
    check(
      'leads_recheck_status_check',
      sql`${t.recheckStatus} in ${sqlList(LEAD_RECHECK_STATUSES)}`,
    ),
    check(
      'leads_price_at_recheck_check',
      sql`(${t.recheckStatus} in ('same', 'changed')) = (${t.priceAtRecheck} is not null)`,
    ),
    check(
      'leads_prices_check',
      sql`${t.priceAtSearch} >= 0 and ${t.priceAtRecheck} >= 0 and ${t.commissionAmount} >= 0`,
    ),
    check('leads_customer_name_check', sql`char_length(${t.customerName}) between 1 and 200`),
    check('leads_phone_check', sql`${t.phone} ~ ${PHONE_NUMBER_SQL}`),
  ],
);

/** Every change of a lead's status, and every comment on it (spec, section 4 «Продажа»). */
export const leadEvents = pgTable(
  'lead_events',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    leadId: uuid('lead_id')
      .notNull()
      .references(() => leads.id, { onDelete: 'cascade' }),
    /** The manager; empty for the AI and the system. */
    managerId: uuid('manager_id').references(() => managers.id, { onDelete: 'set null' }),
    /** Empty for the lead's creation. */
    fromStatus: text('from_status', { enum: LEAD_STATUSES }),
    toStatus: text('to_status', { enum: LEAD_STATUSES }).notNull(),
    comment: text('comment'),
    createdAt: createdAt(),
  },
  (t) => [
    index('lead_events_lead_id_idx').on(t.leadId, t.createdAt),
    check('lead_events_from_status_check', sql`${t.fromStatus} in ${sqlList(LEAD_STATUSES)}`),
    check('lead_events_to_status_check', sql`${t.toStatus} in ${sqlList(LEAD_STATUSES)}`),
  ],
);

export type Manager = typeof managers.$inferSelect;
export type NewManager = typeof managers.$inferInsert;
export type ManagerSession = typeof managerSessions.$inferSelect;
export type NewManagerSession = typeof managerSessions.$inferInsert;
export type LoginAttempt = typeof loginAttempts.$inferSelect;
export type Supplier = typeof suppliers.$inferSelect;
export type SupplierDepartureRow = typeof supplierDepartures.$inferSelect;
export type SupplierCountryRow = typeof supplierCountries.$inferSelect;
export type SupplierRouteRow = typeof supplierRoutes.$inferSelect;
export type SupplierResortRow = typeof supplierResorts.$inferSelect;
export type SupplierMealRow = typeof supplierMeals.$inferSelect;
export type SupplierHotelRow = typeof supplierHotels.$inferSelect;
export type Search = typeof searches.$inferSelect;
export type NewSearch = typeof searches.$inferInsert;
export type Offer = typeof offers.$inferSelect;
export type NewOffer = typeof offers.$inferInsert;
export type SupplierErrorRow = typeof supplierErrors.$inferSelect;
export type NewSupplierErrorRow = typeof supplierErrors.$inferInsert;
export type Customer = typeof customers.$inferSelect;
export type CustomerIdentity = typeof customerIdentities.$inferSelect;
export type Conversation = typeof conversations.$inferSelect;
export type Message = typeof messages.$inferSelect;
export type NewMessage = typeof messages.$inferInsert;
export type Attachment = typeof attachments.$inferSelect;
export type ChannelEvent = typeof channelEvents.$inferSelect;
export type WhatsappContact = typeof whatsappContacts.$inferSelect;
export type ChannelWatchRow = typeof channelWatch.$inferSelect;
export type PromptRow = typeof prompts.$inferSelect;
export type AiTurn = typeof aiTurns.$inferSelect;
export type AiRun = typeof aiRuns.$inferSelect;
export type NewAiRun = typeof aiRuns.$inferInsert;
export type ToolCall = typeof toolCalls.$inferSelect;
export type NewToolCall = typeof toolCalls.$inferInsert;
export type ConversationOffer = typeof conversationOffers.$inferSelect;
export type Lead = typeof leads.$inferSelect;
export type NewLead = typeof leads.$inferInsert;
export type LeadEvent = typeof leadEvents.$inferSelect;
```

Run: `pnpm --filter @amin/api db:generate --name ai_data`

Expected: код выхода 0; строки `leads 18 columns 5 indexes 4 fks`, `prompts 7 columns 2 indexes 1 fks`, `tool_calls 10 columns 3 indexes 1 fks`, `messages 25 columns 6 indexes 3 fks`, `searches 10 columns 3 indexes 2 fks` и `[✓] Your SQL migration file ➜ drizzle/0022_ai_data.sql 🚀`.

Сравните `apps/api/drizzle/0022_ai_data.sql` с текстом ниже (его выдал drizzle-kit 0.31.11 по этой схеме) — он должен совпасть до символа, кроме перевода строки в конце: drizzle-kit пишет файл без него (`diff <(cat apps/api/drizzle/0022_ai_data.sql; echo) файл-с-текстом-ниже`). Отличие означает расхождение схемы: остановитесь и сообщите. Миграция только добавляет: новые таблицы, столбцы со значением по умолчанию без перезаписи таблицы, ссылки и индексы на новых таблицах, индекс `searches_conversation_id_idx` на пустом для старых строк столбце.

```sql
CREATE TABLE "ai_runs" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"turn_id" uuid NOT NULL,
	"conversation_id" uuid NOT NULL,
	"trigger_message_id" uuid,
	"reply_message_id" uuid,
	"model" text NOT NULL,
	"effort" text NOT NULL,
	"prompt_versions" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"status" text DEFAULT 'running' NOT NULL,
	"steps" smallint DEFAULT 0 NOT NULL,
	"input_tokens" integer DEFAULT 0 NOT NULL,
	"cache_read_tokens" integer DEFAULT 0 NOT NULL,
	"cache_write_tokens" integer DEFAULT 0 NOT NULL,
	"output_tokens" integer DEFAULT 0 NOT NULL,
	"reasoning_tokens" integer DEFAULT 0 NOT NULL,
	"cost_usd" numeric(12, 8) DEFAULT 0 NOT NULL,
	"duration_ms" integer,
	"error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone,
	CONSTRAINT "ai_runs_status_check" CHECK ("ai_runs"."status" in ('running', 'replied', 'superseded', 'failed', 'interrupted')),
	CONSTRAINT "ai_runs_tokens_check" CHECK ("ai_runs"."steps" >= 0 and "ai_runs"."input_tokens" >= 0 and "ai_runs"."cache_read_tokens" >= 0 and "ai_runs"."cache_write_tokens" >= 0 and "ai_runs"."output_tokens" >= 0 and "ai_runs"."reasoning_tokens" >= 0),
	CONSTRAINT "ai_runs_cost_usd_check" CHECK ("ai_runs"."cost_usd" >= 0),
	CONSTRAINT "ai_runs_duration_ms_check" CHECK ("ai_runs"."duration_ms" >= 0),
	CONSTRAINT "ai_runs_error_check" CHECK (char_length("ai_runs"."error") between 1 and 100),
	CONSTRAINT "ai_runs_finished_at_check" CHECK (("ai_runs"."status" = 'running') = ("ai_runs"."finished_at" is null))
);
--> statement-breakpoint
CREATE TABLE "ai_turns" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"conversation_id" uuid NOT NULL,
	"status" text DEFAULT 'running' NOT NULL,
	"lease_until" timestamp with time zone NOT NULL,
	"restarts" smallint DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone,
	CONSTRAINT "ai_turns_status_check" CHECK ("ai_turns"."status" in ('running', 'done', 'interrupted', 'failed')),
	CONSTRAINT "ai_turns_restarts_check" CHECK ("ai_turns"."restarts" >= 0),
	CONSTRAINT "ai_turns_finished_at_check" CHECK (("ai_turns"."status" = 'running') = ("ai_turns"."finished_at" is null))
);
--> statement-breakpoint
CREATE TABLE "conversation_offers" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"conversation_id" uuid NOT NULL,
	"number" integer NOT NULL,
	"offer_id" uuid NOT NULL,
	"shown_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "conversation_offers_number_check" CHECK ("conversation_offers"."number" >= 1)
);
--> statement-breakpoint
CREATE TABLE "lead_events" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"lead_id" uuid NOT NULL,
	"manager_id" uuid,
	"from_status" text,
	"to_status" text NOT NULL,
	"comment" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "lead_events_from_status_check" CHECK ("lead_events"."from_status" in ('new', 'in_progress', 'booked', 'paid', 'cancelled')),
	CONSTRAINT "lead_events_to_status_check" CHECK ("lead_events"."to_status" in ('new', 'in_progress', 'booked', 'paid', 'cancelled'))
);
--> statement-breakpoint
CREATE TABLE "leads" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"conversation_id" uuid NOT NULL,
	"customer_id" uuid NOT NULL,
	"offer_id" uuid NOT NULL,
	"source" text NOT NULL,
	"status" text DEFAULT 'new' NOT NULL,
	"price_at_search" numeric(12, 2) NOT NULL,
	"price_at_recheck" numeric(12, 2),
	"recheck_status" text NOT NULL,
	"currency" text NOT NULL,
	"customer_name" text NOT NULL,
	"phone" text,
	"supplier_booking_ref" text,
	"commission_amount" numeric(12, 2),
	"assigned_manager_id" uuid,
	"note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "leads_source_check" CHECK ("leads"."source" in ('ai', 'manager')),
	CONSTRAINT "leads_status_check" CHECK ("leads"."status" in ('new', 'in_progress', 'booked', 'paid', 'cancelled')),
	CONSTRAINT "leads_recheck_status_check" CHECK ("leads"."recheck_status" in ('same', 'changed', 'unavailable', 'unconfirmed')),
	CONSTRAINT "leads_price_at_recheck_check" CHECK (("leads"."recheck_status" in ('same', 'changed')) = ("leads"."price_at_recheck" is not null)),
	CONSTRAINT "leads_prices_check" CHECK ("leads"."price_at_search" >= 0 and "leads"."price_at_recheck" >= 0 and "leads"."commission_amount" >= 0),
	CONSTRAINT "leads_customer_name_check" CHECK (char_length("leads"."customer_name") between 1 and 200),
	CONSTRAINT "leads_phone_check" CHECK ("leads"."phone" ~ '^[1-9][0-9]{7,14}$')
);
--> statement-breakpoint
CREATE TABLE "prompts" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"key" text NOT NULL,
	"version" integer NOT NULL,
	"content" text NOT NULL,
	"active" boolean DEFAULT false NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "prompts_key_check" CHECK ("prompts"."key" in ('system.role', 'system.sales', 'system.channel.whatsapp', 'service.greeting', 'service.handoff', 'service.after_lead')),
	CONSTRAINT "prompts_version_check" CHECK ("prompts"."version" >= 1),
	CONSTRAINT "prompts_content_check" CHECK (char_length("prompts"."content") between 1 and 20000)
);
--> statement-breakpoint
CREATE TABLE "tool_calls" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"ai_run_id" uuid NOT NULL,
	"step" smallint NOT NULL,
	"name" text NOT NULL,
	"input" jsonb NOT NULL,
	"output" jsonb,
	"status" text NOT NULL,
	"error" text,
	"duration_ms" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "tool_calls_status_check" CHECK ("tool_calls"."status" in ('ok', 'error')),
	CONSTRAINT "tool_calls_step_check" CHECK ("tool_calls"."step" >= 1),
	CONSTRAINT "tool_calls_name_check" CHECK (char_length("tool_calls"."name") between 1 and 64),
	CONSTRAINT "tool_calls_error_check" CHECK (char_length("tool_calls"."error") between 1 and 200),
	CONSTRAINT "tool_calls_duration_ms_check" CHECK ("tool_calls"."duration_ms" >= 0)
);
--> statement-breakpoint
ALTER TABLE "conversations" ADD COLUMN "ai_due_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "conversations" ADD COLUMN "ai_series_started_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "conversations" ADD COLUMN "ai_failures" smallint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "messages" ADD COLUMN "handoff_final" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "searches" ADD COLUMN "conversation_id" uuid;--> statement-breakpoint
ALTER TABLE "ai_runs" ADD CONSTRAINT "ai_runs_turn_id_ai_turns_id_fk" FOREIGN KEY ("turn_id") REFERENCES "public"."ai_turns"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ai_runs" ADD CONSTRAINT "ai_runs_conversation_id_conversations_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "public"."conversations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ai_runs" ADD CONSTRAINT "ai_runs_trigger_message_id_messages_id_fk" FOREIGN KEY ("trigger_message_id") REFERENCES "public"."messages"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ai_runs" ADD CONSTRAINT "ai_runs_reply_message_id_messages_id_fk" FOREIGN KEY ("reply_message_id") REFERENCES "public"."messages"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ai_turns" ADD CONSTRAINT "ai_turns_conversation_id_conversations_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "public"."conversations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "conversation_offers" ADD CONSTRAINT "conversation_offers_conversation_id_conversations_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "public"."conversations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "conversation_offers" ADD CONSTRAINT "conversation_offers_offer_id_offers_id_fk" FOREIGN KEY ("offer_id") REFERENCES "public"."offers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lead_events" ADD CONSTRAINT "lead_events_lead_id_leads_id_fk" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lead_events" ADD CONSTRAINT "lead_events_manager_id_managers_id_fk" FOREIGN KEY ("manager_id") REFERENCES "public"."managers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "leads" ADD CONSTRAINT "leads_conversation_id_conversations_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "public"."conversations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "leads" ADD CONSTRAINT "leads_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "leads" ADD CONSTRAINT "leads_offer_id_offers_id_fk" FOREIGN KEY ("offer_id") REFERENCES "public"."offers"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "leads" ADD CONSTRAINT "leads_assigned_manager_id_managers_id_fk" FOREIGN KEY ("assigned_manager_id") REFERENCES "public"."managers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "prompts" ADD CONSTRAINT "prompts_created_by_managers_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."managers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tool_calls" ADD CONSTRAINT "tool_calls_ai_run_id_ai_runs_id_fk" FOREIGN KEY ("ai_run_id") REFERENCES "public"."ai_runs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "ai_runs_conversation_id_created_at_idx" ON "ai_runs" USING btree ("conversation_id","created_at");--> statement-breakpoint
CREATE INDEX "ai_runs_turn_id_idx" ON "ai_runs" USING btree ("turn_id");--> statement-breakpoint
CREATE INDEX "ai_runs_created_at_idx" ON "ai_runs" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "ai_runs_trigger_message_id_idx" ON "ai_runs" USING btree ("trigger_message_id") WHERE "ai_runs"."trigger_message_id" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "ai_runs_reply_message_id_key" ON "ai_runs" USING btree ("reply_message_id") WHERE "ai_runs"."reply_message_id" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "ai_turns_running_key" ON "ai_turns" USING btree ("conversation_id") WHERE "ai_turns"."status" = 'running';--> statement-breakpoint
CREATE INDEX "ai_turns_conversation_id_idx" ON "ai_turns" USING btree ("conversation_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "conversation_offers_conversation_id_number_key" ON "conversation_offers" USING btree ("conversation_id","number");--> statement-breakpoint
CREATE UNIQUE INDEX "conversation_offers_conversation_id_offer_id_key" ON "conversation_offers" USING btree ("conversation_id","offer_id");--> statement-breakpoint
CREATE INDEX "conversation_offers_offer_id_idx" ON "conversation_offers" USING btree ("offer_id");--> statement-breakpoint
CREATE INDEX "lead_events_lead_id_idx" ON "lead_events" USING btree ("lead_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "leads_conversation_id_offer_id_key" ON "leads" USING btree ("conversation_id","offer_id");--> statement-breakpoint
CREATE INDEX "leads_offer_id_idx" ON "leads" USING btree ("offer_id");--> statement-breakpoint
CREATE INDEX "leads_customer_id_idx" ON "leads" USING btree ("customer_id");--> statement-breakpoint
CREATE INDEX "leads_created_at_idx" ON "leads" USING btree ("created_at","id");--> statement-breakpoint
CREATE INDEX "leads_status_created_at_idx" ON "leads" USING btree ("status","created_at","id");--> statement-breakpoint
CREATE UNIQUE INDEX "prompts_key_version_key" ON "prompts" USING btree ("key","version");--> statement-breakpoint
CREATE UNIQUE INDEX "prompts_key_active_key" ON "prompts" USING btree ("key") WHERE "prompts"."active";--> statement-breakpoint
CREATE INDEX "tool_calls_ai_run_id_idx" ON "tool_calls" USING btree ("ai_run_id","step");--> statement-breakpoint
CREATE INDEX "tool_calls_created_at_idx" ON "tool_calls" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "tool_calls_error_created_at_idx" ON "tool_calls" USING btree ("created_at") WHERE "tool_calls"."status" = 'error';--> statement-breakpoint
ALTER TABLE "searches" ADD CONSTRAINT "searches_conversation_id_conversations_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "public"."conversations"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "searches_conversation_id_idx" ON "searches" USING btree ("conversation_id","created_at") WHERE "searches"."conversation_id" is not null;--> statement-breakpoint
ALTER TABLE "conversations" ADD CONSTRAINT "conversations_ai_failures_check" CHECK ("conversations"."ai_failures" >= 0);--> statement-breakpoint
ALTER TABLE "conversations" ADD CONSTRAINT "conversations_ai_due_at_check" CHECK (("conversations"."ai_due_at" is null) = ("conversations"."ai_series_started_at" is null));--> statement-breakpoint
ALTER TABLE "messages" ADD CONSTRAINT "messages_handoff_final_check" CHECK (not "messages"."handoff_final" or "messages"."author" = 'ai');
```

Run: `pnpm --filter @amin/api db:generate --custom --name ai_seed`

Expected: код выхода 0; `Prepared empty file for your custom SQL migration!` и `[✓] Your SQL migration file ➜ drizzle/0023_ai_seed.sql 🚀`.

- [ ] **Step 5: Написать миграцию с триггером и промптами**

Замените содержимое `apps/api/drizzle/0023_ai_seed.sql` целиком на:

```sql
-- Custom migration (`drizzle-kit generate --custom`), written by hand: drizzle-kit models neither
-- triggers nor rows. `leads` keeps its updated_at with the function of migration 0001, like every
-- other table that has one. The first version of every prompt (stage 4 plan, part 1): drafts the
-- owner edits in the «AI» section (part 5); an edit adds a version, these stay as version 1. The
-- rules of prices, leads and safety are not here: they are code, not text an edit can drop.
CREATE TRIGGER leads_set_updated_at
BEFORE UPDATE ON leads
FOR EACH ROW
WHEN (OLD.* IS DISTINCT FROM NEW.*)
EXECUTE FUNCTION set_updated_at();
--> statement-breakpoint
INSERT INTO prompts (key, version, content, active) VALUES
('system.role', 1, $prompt$Ты — ассистент турфирмы в WhatsApp. Помогаешь клиентам подобрать пакетный тур: перелёт, отель, питание, трансфер.

Пиши вежливо, по-деловому и коротко: обычно 2–5 предложений. Обращайся на «вы». Эмодзи — не больше одного в сообщении, лучше без них.

Отвечай на языке клиента: на русском или на кыргызском. Если клиент пишет вперемешку, отвечай на том языке, которого в его сообщениях больше.

Не придумывай фактов о турфирме, отелях, странах, визах и правилах въезда. Чего не знаешь — так и скажи и предложи уточнить у менеджера.$prompt$, true),
('system.sales', 1, $prompt$Как вести подбор тура:
1. Выясни, что нужно клиенту: страна или курорт, примерные даты вылета, сколько ночей, сколько взрослых и детей (возраст каждого ребёнка), бюджет, пожелания к отелю и питанию. Город вылета — Бишкек, если клиент не назвал другой.
2. Не задавай все вопросы сразу: спроси главное (куда, когда, сколько человек), остальное уточняй по ходу.
3. Когда данных хватает, ищи туры и предложи несколько лучших вариантов коротким списком: отель и звёзды, курорт, питание, дата вылета и ночи, цена. Спроси, какой вариант нравится.
4. Если подходящих туров нет, предложи изменить даты, курорт, число ночей или бюджет.
5. Когда клиент выбрал вариант, спроси, на чьё имя оформить заявку, и оформи её.
6. Если клиент просит то, чего ты сделать не можешь (скидку, особые условия, оплату, документы, бронирование без заявки), или хочет поговорить с человеком — передай диалог менеджеру.$prompt$, true),
('system.channel.whatsapp', 1, $prompt$Канал — WhatsApp. Отвечай одним сообщением обычным текстом. Можно выделить главное *звёздочками* (так WhatsApp показывает жирный шрифт) и писать списки с новой строки. Не используй таблицы, заголовки и ссылки в формате Markdown.

Голосовые сообщения, фото и файлы ты пока не видишь. Если клиент прислал такое, вежливо попроси написать текстом.$prompt$, true),
('service.greeting', 1, $prompt$Это первый ответ клиенту. Начни его с приветствия: «Здравствуйте! Я ассистент турфирмы, помогу подобрать тур. Ваши сообщения используются только для подбора тура.» Затем ответь на сообщение клиента.$prompt$, true),
('service.handoff', 1, $prompt$Извините, сейчас я не могу ответить. Ваш вопрос передан менеджеру — он скоро напишет вам здесь.$prompt$, true),
('service.after_lead', 1, $prompt$Заявка создана. Коротко подтверди её клиенту: отель, дата вылета, ночи и цена из заявки. Скажи, что цена актуальна на момент подбора и менеджер подтвердит её при бронировании, и назови срок ответа менеджера из сообщения хода. Новых вопросов не задавай.$prompt$, true);
```

Run: `pnpm --filter @amin/api db:check`

Expected: код выхода 0, `Everything's fine 🐶🔥`.

- [ ] **Step 6: Убедиться, что тесты проходят**

Run: `pnpm vitest run apps/api/test/ai-tables.int-spec.ts apps/api/test/migrate.int-spec.ts apps/api/test/schema.int-spec.ts apps/api/test/database.int-spec.ts`

Expected: PASS. `Test Files  4 passed (4)` и `Tests  39 passed (39)`.

- [ ] **Step 7: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Test Files  196 passed (196)` и `Tests  2393 passed (2393)`.

- [ ] **Step 8: Коммит**

```bash
git add apps/api/src/db/schema.ts apps/api/drizzle/0022_ai_data.sql apps/api/drizzle/0023_ai_seed.sql apps/api/drizzle/meta/0022_snapshot.json apps/api/drizzle/meta/0023_snapshot.json apps/api/drizzle/meta/_journal.json apps/api/test/ai-tables.int-spec.ts apps/api/test/migrate.int-spec.ts apps/api/test/schema.int-spec.ts apps/api/test/database.int-spec.ts
git commit -m "feat(ai): the tables of the AI, the leads and the offers shown; the first prompts" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Run: `git status --short`

Expected: пустой вывод.


### Task 2: Модели OpenAI в коде и `GET /api/models`

`AI_MODELS` — единственное место, где названы модели, их цены за 1 млн токенов и что принимает запрос к каждой: уровни рассуждения, окно, предел ответа. `effortFor` подбирает уровень для модели, `aiCostUsd` считает стоимость одного ответа (часть 2 складывает их в `ai_runs.cost_usd`). `GET /api/models` отдаёт список разделу «AI» (часть 5), только администратору.

**Files:**
- Create: `packages/contracts/src/ai-models.ts`, `apps/api/src/ai/models.controller.ts`, `apps/api/src/ai/ai-admin.module.ts`
- Modify: `packages/contracts/src/index.ts` (весь файл), `apps/api/src/web.module.ts` (весь файл)
- Test: `packages/contracts/src/ai-models.spec.ts` (новый), `apps/api/test/models-api.int-spec.ts` (новый)

**Interfaces:**
- Produces: `AI_EFFORTS`, `AiEffort`, `AiModelPrices`, `AiModel`, `AI_MODELS`, `AiModelId`, `AI_MODEL_IDS`, `DEFAULT_AI_MODEL`, `aiModel(id)`, `effortFor(model, effort)`, `AiUsage`, `AI_COST_FRACTION_DIGITS`, `aiCostUsd(model, usage)`, `AiModelViewSchema`, `AiModelListResponseSchema`; `GET /api/models` → `{ models, defaultModel }`; `AiAdminModule`.

- [ ] **Step 1: Написать падающие тесты**

Создайте `packages/contracts/src/ai-models.spec.ts`:

```ts
import { describe, expect, it } from 'vitest';
import {
  AI_EFFORTS,
  AI_MODEL_IDS,
  AI_MODELS,
  aiCostUsd,
  aiModel,
  AiModelListResponseSchema,
  DEFAULT_AI_MODEL,
  effortFor,
} from './ai-models.js';

const luna = aiModel('gpt-6-luna')!;
const sol = aiModel('gpt-6.1-sol')!;

describe('the models of the AI', () => {
  it('has the default model first, and the model to compare it with', () => {
    expect(AI_MODEL_IDS).toEqual(['gpt-6-luna', 'gpt-6.1-sol']);
    expect(DEFAULT_AI_MODEL).toBe('gpt-6-luna');
    expect(aiModel('claude-haiku-4-5')).toBeUndefined();
  });

  it('pins the prices of OpenAI, per million tokens, doubled past 272 000 tokens of input', () => {
    // From developers.openai.com/api/docs/pricing (2026-10-12): changing one is a decision.
    expect(luna.prices).toEqual({ input: 0.1, cachedInput: 0.01, cacheWrite: 0.125, output: 0.5 });
    expect(sol.prices).toEqual({ input: 2, cachedInput: 0.1, cacheWrite: 2.5, output: 10 });
    for (const model of AI_MODELS) {
      expect(model.longContextTokens).toBe(272_000);
      expect(model.longContextPrices).toEqual({
        input: model.prices.input * 2,
        cachedInput: model.prices.cachedInput * 2,
        cacheWrite: model.prices.cacheWrite * 2,
        output: model.prices.output * 2,
      });
    }
  });

  it('knows which efforts of reasoning each model takes', () => {
    expect(luna.efforts).toEqual(AI_EFFORTS);
    expect(sol.efforts).toEqual(['low', 'medium', 'high', 'xhigh', 'max']);
    for (const model of AI_MODELS) expect(model.efforts).toContain(model.defaultEffort);
  });

  it('asks a model for the effort set, or the nearest larger one it takes', () => {
    expect(effortFor(luna, 'none')).toBe('none');
    expect(effortFor(luna, 'low')).toBe('low');
    expect(effortFor(sol, 'none')).toBe('low');
    expect(effortFor(sol, 'high')).toBe('high');
  });

  it('counts what a response cost: the cache read and written at their prices', () => {
    // A turn without a search (stage 4 plan, section 8): 4 500 tokens read from the cache, 1 500
    // written to it, 600 out.
    const usage = {
      inputTokens: 6000,
      cacheReadTokens: 4500,
      cacheWriteTokens: 1500,
      outputTokens: 600,
    };

    expect(aiCostUsd(luna, usage)).toBe(0.0005325);
    expect(aiCostUsd(sol, usage)).toBe(0.0102);
    expect(
      aiCostUsd(luna, {
        inputTokens: 1000,
        cacheReadTokens: 0,
        cacheWriteTokens: 0,
        outputTokens: 0,
      }),
    ).toBe(0.0001);
  });

  it('charges the long-context price for all of a request past the threshold', () => {
    const usage = {
      inputTokens: 300_000,
      cacheReadTokens: 0,
      cacheWriteTokens: 0,
      outputTokens: 1000,
    };

    expect(aiCostUsd(luna, usage)).toBe(0.061);
    expect(aiCostUsd(luna, { ...usage, inputTokens: 272_000 })).toBe(0.0277);
  });

  it('keeps eight decimals of a dollar', () => {
    expect(
      aiCostUsd(luna, { inputTokens: 1, cacheReadTokens: 1, cacheWriteTokens: 0, outputTokens: 0 }),
    ).toBe(0.00000001);
  });

  it('describes every model in the form the «AI» section reads', () => {
    expect(
      AiModelListResponseSchema.parse({ models: AI_MODELS, defaultModel: DEFAULT_AI_MODEL }).models,
    ).toHaveLength(2);
  });
});
```

Создайте `apps/api/test/models-api.int-spec.ts`:

```ts
import { AI_MODEL_IDS, AiModelListResponseSchema, ApiErrorSchema } from '@amin/contracts';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { signIn } from './support/auth.js';
import { createTestApp } from './support/create-test-app.js';

describe('GET /api/models', () => {
  let app: NestFastifyApplication;

  beforeAll(async () => {
    app = await createTestApp();
  });

  afterAll(async () => {
    await app.close();
  });

  const list = (cookie?: string) =>
    app.inject({
      method: 'GET',
      url: '/api/models',
      headers: cookie === undefined ? {} : { cookie },
    });

  it('needs a session', async () => {
    expect((await list()).statusCode).toBe(401);
  });

  it('is refused to a manager without the admin role', async () => {
    const manager = await signIn(app, { role: 'manager' });

    const res = await list(manager.cookie);

    expect(res.statusCode).toBe(403);
    expect(ApiErrorSchema.parse(res.json()).code).toBe('FORBIDDEN');
  });

  it('lists the models of the code with their prices, the default first', async () => {
    const admin = await signIn(app, { role: 'admin' });

    const res = await list(admin.cookie);

    expect(res.statusCode).toBe(200);
    const body = AiModelListResponseSchema.parse(res.json());
    expect(body.defaultModel).toBe('gpt-6-luna');
    expect(body.models.map((model) => model.id)).toEqual(AI_MODEL_IDS);
    expect(body.models[0]).toMatchObject({
      name: 'GPT-6 Luna',
      prices: { input: 0.1, cachedInput: 0.01, cacheWrite: 0.125, output: 0.5 },
      defaultEffort: 'medium',
    });
    expect(body.models[1]!.efforts).not.toContain('none');
  });
});
```

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `pnpm vitest run packages/contracts/src/ai-models.spec.ts apps/api/test/models-api.int-spec.ts`

Expected: FAIL. `Test Files  2 failed (2)` и `Tests  3 failed (3)`: `ai-models.spec.ts` не загружается (`Cannot find module './ai-models.js'`; его 8 тестов не считаются); все три теста `models-api.int-spec.ts` — маршрута нет (`expected 404 to be 401`, `… to be 403`, `… to be 200`).

- [ ] **Step 3: Написать реализацию**

Создайте `packages/contracts/src/ai-models.ts`:

```ts
import * as z from 'zod';

/*
 * The models the AI may use (stage 4: OpenAI, the owner's decision of 2026-10-12), with their
 * prices and what a request to each may ask. The list is code, not a setting: a new model is a
 * release, after its prices and its features are read from OpenAI's own pages
 * (developers.openai.com/api/docs/pricing and /docs/models/<id>, checked 2026-10-12). The setting
 * `ai.model` picks one of these; `GET /api/models` shows them in the «AI» section.
 */

/** The values of `reasoning.effort` of the Responses API, from the least to the most. */
export const AI_EFFORTS = ['none', 'low', 'medium', 'high', 'xhigh', 'max'] as const;
export type AiEffort = (typeof AI_EFFORTS)[number];

/** US dollars per million tokens. */
export interface AiModelPrices {
  /** Input that is neither read from the cache nor written to it. */
  readonly input: number;
  /** Input read from the cache of the prompt. */
  readonly cachedInput: number;
  /** Input written to the cache of the prompt. */
  readonly cacheWrite: number;
  /** Output, the reasoning's included. */
  readonly output: number;
}

export interface AiModel {
  /** The model's id in a request. */
  readonly id: string;
  /** Its name in the admin panel. */
  readonly name: string;
  /** What a request of up to `longContextTokens` of input costs. */
  readonly prices: AiModelPrices;
  /** A request with more input than this costs `longContextPrices`, all of it. */
  readonly longContextTokens: number;
  readonly longContextPrices: AiModelPrices;
  /** The values of `reasoning.effort` it takes, and the one it uses when none is given. */
  readonly efforts: readonly AiEffort[];
  readonly defaultEffort: AiEffort;
  /** Tokens of input and output together one request may have. */
  readonly contextWindow: number;
  /** The most output one request may give, the reasoning's included. */
  readonly maxOutputTokens: number;
}

/** Twice every price: what OpenAI charges for a request longer than the threshold. */
const doubled = (prices: AiModelPrices): AiModelPrices => ({
  input: prices.input * 2,
  cachedInput: prices.cachedInput * 2,
  cacheWrite: prices.cacheWrite * 2,
  output: prices.output * 2,
});

const LUNA_PRICES: AiModelPrices = {
  input: 0.1,
  cachedInput: 0.01,
  // Not on the model's page: 1.25 times the input, the rule of the guide to prompt caching for
  // GPT-5.6 and later. Checked again before the live check of stage 4 (stage 4 plan, section 9).
  cacheWrite: 0.125,
  output: 0.5,
};
const SOL_PRICES: AiModelPrices = { input: 2, cachedInput: 0.1, cacheWrite: 2.5, output: 10 };

/**
 * Every model the AI may use, the default first. `gpt-6-luna` — the cheapest, for frequent narrow
 * tasks: the default (the owner's decision); `gpt-6.1-sol` — close to the large models, about 20
 * times dearer: only to compare on the test conversations (stage 4 plan, section 8).
 */
export const AI_MODELS = [
  {
    id: 'gpt-6-luna',
    name: 'GPT-6 Luna',
    prices: LUNA_PRICES,
    longContextTokens: 272_000,
    longContextPrices: doubled(LUNA_PRICES),
    efforts: ['none', 'low', 'medium', 'high', 'xhigh', 'max'],
    defaultEffort: 'medium',
    contextWindow: 1_050_000,
    maxOutputTokens: 128_000,
  },
  {
    id: 'gpt-6.1-sol',
    name: 'GPT-6.1 Sol',
    prices: SOL_PRICES,
    longContextTokens: 272_000,
    longContextPrices: doubled(SOL_PRICES),
    // No `none`: this model always reasons.
    efforts: ['low', 'medium', 'high', 'xhigh', 'max'],
    defaultEffort: 'medium',
    contextWindow: 1_050_000,
    maxOutputTokens: 128_000,
  },
] as const satisfies readonly AiModel[];

export type AiModelId = (typeof AI_MODELS)[number]['id'];
/** The ids of AI_MODELS, in its order: the choices of the setting `ai.model`. */
export const AI_MODEL_IDS = AI_MODELS.map((model) => model.id) as [AiModelId, ...AiModelId[]];
export const DEFAULT_AI_MODEL: AiModelId = 'gpt-6-luna';

/** The model of an id; undefined for one the code does not have. */
export function aiModel(id: string): AiModel | undefined {
  return AI_MODELS.find((model) => model.id === id);
}

/**
 * The effort a request to `model` asks for when the setting says `effort`: the same, when the model
 * takes it; otherwise the nearest larger one it takes (`gpt-6.1-sol` has no `none`: `low`); its own
 * default when it takes none of them.
 */
export function effortFor(model: AiModel, effort: AiEffort): AiEffort {
  const from = AI_EFFORTS.indexOf(effort);
  return (
    AI_EFFORTS.slice(from).find((candidate) => model.efforts.includes(candidate)) ??
    model.defaultEffort
  );
}

/** The tokens of one response, as its `usage` counts them. */
export interface AiUsage {
  /** All the input: what was read from the cache and written to it included. */
  inputTokens: number;
  /** Of the input, read from the cache (`input_tokens_details.cached_tokens`). */
  cacheReadTokens: number;
  /** Of the input, written to the cache (`input_tokens_details.cache_write_tokens`). */
  cacheWriteTokens: number;
  /** All the output, the reasoning included. */
  outputTokens: number;
}

/** Dollars are kept to this many decimals (`ai_runs.cost_usd`). */
export const AI_COST_FRACTION_DIGITS = 8;

/**
 * What one response cost, in US dollars, rounded to AI_COST_FRACTION_DIGITS decimals. Counted per
 * response, not per run: the long-context price applies to a request of more input than the
 * model's threshold, and to all of that request.
 */
export function aiCostUsd(model: AiModel, usage: AiUsage): number {
  const prices =
    usage.inputTokens > model.longContextTokens ? model.longContextPrices : model.prices;
  const plainInput = Math.max(
    0,
    usage.inputTokens - usage.cacheReadTokens - usage.cacheWriteTokens,
  );
  const cost =
    (plainInput * prices.input +
      usage.cacheReadTokens * prices.cachedInput +
      usage.cacheWriteTokens * prices.cacheWrite +
      usage.outputTokens * prices.output) /
    1_000_000;
  const scale = 10 ** AI_COST_FRACTION_DIGITS;
  return Math.round(cost * scale) / scale;
}

const AiModelPricesSchema = z.object({
  input: z.number(),
  cachedInput: z.number(),
  cacheWrite: z.number(),
  output: z.number(),
});

/** A model as the «AI» section shows it. */
export const AiModelViewSchema = z.object({
  id: z.string(),
  name: z.string(),
  prices: AiModelPricesSchema,
  longContextTokens: z.int(),
  longContextPrices: AiModelPricesSchema,
  efforts: z.array(z.enum(AI_EFFORTS)),
  defaultEffort: z.enum(AI_EFFORTS),
  contextWindow: z.int(),
  maxOutputTokens: z.int(),
});
export type AiModelView = z.infer<typeof AiModelViewSchema>;

/** Response of `GET /api/models`: every model of AI_MODELS, in its order, and the default one. */
export const AiModelListResponseSchema = z.object({
  models: z.array(AiModelViewSchema),
  defaultModel: z.string(),
});
export type AiModelListResponse = z.infer<typeof AiModelListResponseSchema>;
```

Замените содержимое `packages/contracts/src/index.ts` целиком на:

```ts
export * from './ai-models.js';
export * from './alerts.js';
export * from './auth.js';
export * from './channels.js';
export * from './conversation-refresh.js';
export * from './conversations.js';
export * from './deliveries.js';
export * from './error-log.js';
export * from './errors.js';
export * from './health.js';
export * from './managers.js';
export * from './phone-numbers.js';
export * from './realtime.js';
export * from './search-options.js';
export * from './search.js';
export * from './settings-api.js';
export * from './settings.js';
export * from './suppliers.js';
```

Создайте `apps/api/src/ai/models.controller.ts`:

```ts
import { AI_MODELS, type AiModelListResponse, DEFAULT_AI_MODEL } from '@amin/contracts';
import { Controller, Get } from '@nestjs/common';
import { Roles } from '../auth/auth.decorators.js';

/**
 * `GET /api/models`: the models the AI may use, with their prices (spec, section 9: the «AI»
 * section, administrators only). The list is code (`AI_MODELS`); nothing is read from OpenAI.
 */
@Controller('models')
@Roles('admin')
export class ModelsController {
  @Get()
  list(): AiModelListResponse {
    return {
      models: AI_MODELS.map((model) => ({ ...model, efforts: [...model.efforts] })),
      defaultModel: DEFAULT_AI_MODEL,
    };
  }
}
```

Создайте `apps/api/src/ai/ai-admin.module.ts`:

```ts
import { Module } from '@nestjs/common';
import { ModelsController } from './models.controller.js';

/** The «AI» section, for administrators: web only (stage 4; its prompts and costs come in part 5). */
@Module({
  controllers: [ModelsController],
})
export class AiAdminModule {}
```

Замените содержимое `apps/api/src/web.module.ts` целиком на:

```ts
import { type DynamicModule, Module } from '@nestjs/common';
import { APP_FILTER } from '@nestjs/core';
import type { DestinationStream } from 'pino';
import { AiAdminModule } from './ai/ai-admin.module.js';
import { AuthModule } from './auth/auth.module.js';
import { CatalogModule } from './catalog/catalog.module.js';
import { ChannelsWebModule } from './channels/channels-web.module.js';
import type { AppConfig } from './config/config.js';
import { ConfigModule } from './config/config.module.js';
import { ConversationsAdminModule } from './conversations/conversations-admin.module.js';
import { ConversationsModule } from './conversations/conversations.module.js';
import { DatabaseModule } from './db/database.module.js';
import { ErrorLogModule } from './error-log/error-log.module.js';
import { HealthController } from './health/health.controller.js';
import { ReadinessService } from './health/readiness.service.js';
import { AllExceptionsFilter } from './http/all-exceptions.filter.js';
import { loggerModule } from './logging/logger.js';
import { ManagersModule } from './managers/managers.module.js';
import { QueueModule } from './queue/queue.module.js';
import { RealtimeModule } from './realtime/realtime.module.js';
import { SearchModule } from './search/search.module.js';
import { SettingsAdminModule } from './settings/settings-admin.module.js';
import { SettingsModule } from './settings/settings.module.js';
import { SuppliersAdminModule } from './suppliers/suppliers-admin.module.js';
import { SuppliersModule } from './suppliers/suppliers.module.js';

export interface WebModuleOptions {
  /** Where log lines are written. Omit for stdout; integration tests pass an in-memory stream. */
  logDestination?: DestinationStream;
}

/** Root module of the web role: the HTTP API and the WebSocket of the admin panel. */
@Module({})
export class WebModule {
  static forRoot(config: AppConfig, options: WebModuleOptions = {}): DynamicModule {
    return {
      module: WebModule,
      imports: [
        ConfigModule.forRoot(config),
        loggerModule(config, options.logDestination),
        // QueueModule must stay after DatabaseModule, so it shuts down before the pool closes.
        DatabaseModule.forRoot('amin-web'),
        QueueModule.forRoot('web'),
        SettingsModule,
        AuthModule,
        ManagersModule,
        SettingsAdminModule,
        SuppliersModule,
        CatalogModule,
        SuppliersAdminModule,
        SearchModule,
        ErrorLogModule,
        ConversationsModule,
        ChannelsWebModule,
        ConversationsAdminModule,
        RealtimeModule,
        AiAdminModule,
      ],
      controllers: [HealthController],
      providers: [ReadinessService, { provide: APP_FILTER, useClass: AllExceptionsFilter }],
    };
  }
}
```

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `pnpm vitest run packages/contracts/src/ai-models.spec.ts apps/api/test/models-api.int-spec.ts`

Expected: PASS. `Test Files  2 passed (2)` и `Tests  11 passed (11)`.

- [ ] **Step 5: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Test Files  198 passed (198)` и `Tests  2404 passed (2404)`.

- [ ] **Step 6: Коммит**

```bash
git add packages/contracts/src/ai-models.ts packages/contracts/src/index.ts apps/api/src/ai/models.controller.ts apps/api/src/ai/ai-admin.module.ts apps/api/src/web.module.ts packages/contracts/src/ai-models.spec.ts apps/api/test/models-api.int-spec.ts
git commit -m "feat(ai): the models of OpenAI with their prices, and GET /api/models" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Run: `git status --short`

Expected: пустой вывод.


### Task 3: Настройки групп «AI», «Темп ответа» и «Бизнес»

Девять настроек AI и темпа, часы работы и срок ответа после заявки. Значения по умолчанию действуют сразу. Четыре новых вида поля (`switch`, `choice`, `workHours`, `texts`) админка показывает, но пока не меняет (поля — часть 5); числа новых групп меняются обычной формой.

**Files:**
- Modify: `packages/contracts/src/settings.ts` (весь файл), `apps/admin/src/settings/setting-text.ts` (весь файл), `apps/admin/src/settings/edit-setting-dialog.tsx` (весь файл), `apps/admin/src/pages/settings-page.tsx` (весь файл), `apps/admin/src/i18n/ru.ts` (весь файл)
- Test: `packages/contracts/src/settings.spec.ts` (весь файл), `apps/admin/src/settings/setting-text.spec.ts` (весь файл), `apps/admin/src/pages/settings-ai.spec.tsx` (новый); `apps/admin/src/pages/settings-page.spec.tsx` — без изменений, должен проходить

**Interfaces:**
- Consumes: `AI_EFFORTS`, `AI_MODEL_IDS`, `DEFAULT_AI_MODEL` (Task 2).
- Produces: группы `ai`, `pace`; единица `dollars`; виды поля `switch`, `choice` (`options`), `workHours`, `texts` (`fields`, `maxLength`); `WEEKDAYS`, `WorkHours`, `REPLY_PROMISE_FIELDS`, `ReplyPromiseField`, `ReplyPromise`, `REPLY_PROMISE_MAX`; ключи `ai.enabled`, `ai.model`, `ai.effort`, `ai.maxToolSteps`, `ai.contextMessages`, `ai.dailyBudgetUsd`, `pace.silenceSeconds`, `pace.seriesMaxSeconds`, `pace.maxRestarts`, `business.workHours`, `business.replyPromise`; в админке `isEditable(input)`, `formatWeekdays(days)`.

- [ ] **Step 1: Написать падающие тесты**

Замените содержимое `packages/contracts/src/settings.spec.ts` целиком на:

```ts
import { describe, expect, it } from 'vitest';
import { AI_EFFORTS, AI_MODEL_IDS } from './ai-models.js';
import {
  ALLOWED_NUMBERS_MAX,
  isSettingKey,
  KGS_RATE_CURRENCIES,
  SETTING_GROUPS,
  SETTING_KEYS,
  SETTINGS,
  settingDefinition,
} from './settings.js';

describe('the settings registry', () => {
  it('starts from the values of the stage plan', () => {
    expect(
      Object.fromEntries(SETTING_KEYS.map((key) => [key, settingDefinition(key).default])),
    ).toEqual({
      'ai.enabled': false,
      'ai.model': 'gpt-6-luna',
      'ai.effort': 'low',
      'ai.maxToolSteps': 6,
      'ai.contextMessages': 40,
      'ai.dailyBudgetUsd': 5,
      'pace.silenceSeconds': 8,
      'pace.seriesMaxSeconds': 40,
      'pace.maxRestarts': 2,
      'search.supplierTimeoutSeconds': 15,
      'search.supplierConcurrency': 2,
      'search.supplierMaxResponseMebibytes': 32,
      'search.maxRequestsPerSearch': 6,
      'search.cacheMinutes': 5,
      'search.offersForAi': 8,
      'business.kgsRates': {},
      'business.workHours': { days: [1, 2, 3, 4, 5, 6], from: '09:00', to: '18:00' },
      'business.replyPromise': {
        workHours: 'Менеджер свяжется с вами в течение часа.',
        offHours:
          'Сейчас нерабочее время: менеджер свяжется с вами в ближайший рабочий день после 9:00.',
      },
      'whatsapp.allowedNumbers': [],
      'whatsapp.maxReplyAgeMinutes': 30,
      'whatsapp.sendsPerMinute': 6,
      'whatsapp.sendsPerContactHour': 20,
      'whatsapp.pauseSeconds': 5,
      'whatsapp.pauseJitterSeconds': 5,
      'whatsapp.typingMinSeconds': 2,
      'whatsapp.typingMaxSeconds': 8,
      'watchdog.silenceMinutes': 0,
      'watchdog.reconcileMinutes': 5,
      'watchdog.sendFailuresBeforeRestart': 3,
    });
    expect(Object.isFrozen(SETTING_KEYS)).toBe(true);
  });

  it.each(SETTING_KEYS)('names %s after its group and accepts its own default', (key) => {
    const definition = settingDefinition(key);

    expect(key.startsWith(`${definition.group}.`)).toBe(true);
    expect(definition.schema.safeParse(definition.default)).toEqual({
      success: true,
      data: definition.default,
    });
  });

  it('has a setting in every group, and lists the groups in the order of the section', () => {
    expect(SETTING_GROUPS).toEqual(['ai', 'pace', 'search', 'business', 'whatsapp', 'watchdog']);
    for (const group of SETTING_GROUPS) {
      expect(SETTING_KEYS.some((key) => SETTINGS[key].group === group)).toBe(true);
    }
  });

  it('pins the input of every setting, and its schema takes exactly that range', () => {
    // The ranges reach the live suppliers: changing one is a decision, not an edit in passing.
    expect(Object.fromEntries(SETTING_KEYS.map((key) => [key, SETTINGS[key].input]))).toEqual({
      'ai.enabled': { kind: 'switch' },
      'ai.model': { kind: 'choice', options: ['gpt-6-luna', 'gpt-6.1-sol'] },
      'ai.effort': {
        kind: 'choice',
        options: ['none', 'low', 'medium', 'high', 'xhigh', 'max'],
      },
      'ai.maxToolSteps': { kind: 'integer', min: 1, max: 12, unit: 'count' },
      'ai.contextMessages': { kind: 'integer', min: 10, max: 100, unit: 'count' },
      'ai.dailyBudgetUsd': { kind: 'integer', min: 1, max: 100, unit: 'dollars' },
      'pace.silenceSeconds': { kind: 'integer', min: 0, max: 60, unit: 'seconds' },
      'pace.seriesMaxSeconds': { kind: 'integer', min: 5, max: 300, unit: 'seconds' },
      'pace.maxRestarts': { kind: 'integer', min: 0, max: 5, unit: 'count' },
      'search.supplierTimeoutSeconds': { kind: 'integer', min: 3, max: 120, unit: 'seconds' },
      'search.supplierConcurrency': { kind: 'integer', min: 1, max: 10, unit: 'count' },
      'search.supplierMaxResponseMebibytes': {
        kind: 'integer',
        min: 1,
        max: 256,
        unit: 'mebibytes',
      },
      'search.maxRequestsPerSearch': { kind: 'integer', min: 1, max: 30, unit: 'count' },
      'search.cacheMinutes': { kind: 'integer', min: 0, max: 60, unit: 'minutes' },
      'search.offersForAi': { kind: 'integer', min: 1, max: 20, unit: 'count' },
      'business.kgsRates': {
        kind: 'rates',
        currencies: [...KGS_RATE_CURRENCIES],
        min: 0.0001,
        max: 10_000,
        fractionDigits: 4,
      },
      'business.workHours': { kind: 'workHours' },
      'business.replyPromise': { kind: 'texts', fields: ['workHours', 'offHours'], maxLength: 300 },
      'whatsapp.allowedNumbers': { kind: 'phones', maxItems: 20 },
      'whatsapp.maxReplyAgeMinutes': { kind: 'integer', min: 1, max: 1440, unit: 'minutes' },
      'whatsapp.sendsPerMinute': { kind: 'integer', min: 1, max: 30, unit: 'count' },
      'whatsapp.sendsPerContactHour': { kind: 'integer', min: 1, max: 120, unit: 'count' },
      'whatsapp.pauseSeconds': { kind: 'integer', min: 0, max: 600, unit: 'seconds' },
      'whatsapp.pauseJitterSeconds': { kind: 'integer', min: 0, max: 600, unit: 'seconds' },
      'whatsapp.typingMinSeconds': { kind: 'integer', min: 0, max: 30, unit: 'seconds' },
      'whatsapp.typingMaxSeconds': { kind: 'integer', min: 0, max: 60, unit: 'seconds' },
      'watchdog.silenceMinutes': { kind: 'integer', min: 0, max: 1440, unit: 'minutes' },
      'watchdog.reconcileMinutes': { kind: 'integer', min: 1, max: 60, unit: 'minutes' },
      'watchdog.sendFailuresBeforeRestart': { kind: 'integer', min: 1, max: 20, unit: 'count' },
    });

    for (const key of SETTING_KEYS) {
      const { schema, input } = settingDefinition(key);
      // Only numbers have a range: the other kinds have their own tests below.
      if (input.kind !== 'integer' && input.kind !== 'rates') continue;
      // The value the schema sees: a number, or a map of one rate for every currency.
      const value = (n: number) =>
        input.kind === 'integer'
          ? n
          : Object.fromEntries(input.currencies.map((currency) => [currency, n]));
      const step = input.kind === 'integer' ? 1 : 10 ** -input.fractionDigits;
      const accepts = (n: number) => schema.safeParse(value(n)).success;

      expect(input.min, key).toBeLessThanOrEqual(input.max);
      expect([accepts(input.min), accepts(input.max)], key).toEqual([true, true]);
      expect([accepts(input.min - step), accepts(input.max + step)], key).toEqual([false, false]);
      // Nothing finer than the step the input offers.
      expect(accepts(input.min + step / 2), key).toBe(false);
    }
  });

  it('gives an integer setting the range of its schema as its input', () => {
    const { schema, input } = SETTINGS['search.supplierTimeoutSeconds'];

    expect(input).toEqual({ kind: 'integer', min: 3, max: 120, unit: 'seconds' });
    expect(schema.safeParse(3).success).toBe(true);
    expect(schema.safeParse(120).success).toBe(true);
  });

  it.each([
    ['below the range', 2],
    ['above the range', 121],
    ['a fraction', 15.5],
    ['a string', '15'],
    ['null', null],
    ['nothing', undefined],
  ])('refuses %s for an integer setting', (_name, value) => {
    expect(SETTINGS['search.supplierTimeoutSeconds'].schema.safeParse(value).success).toBe(false);
  });

  it('allows switching the search cache off, and nothing below that', () => {
    const { schema } = SETTINGS['search.cacheMinutes'];

    expect(schema.safeParse(0).success).toBe(true);
    expect(schema.safeParse(-1).success).toBe(false);
  });

  it('takes som rates for some or all of the currencies, with up to four decimals', () => {
    const { schema, input } = SETTINGS['business.kgsRates'];

    expect(input).toEqual({
      kind: 'rates',
      currencies: [...KGS_RATE_CURRENCIES],
      min: 0.0001,
      max: 10_000,
      fractionDigits: 4,
    });
    expect(schema.parse({ USD: 87.45, KZT: 0.1727 })).toEqual({ USD: 87.45, KZT: 0.1727 });
    expect(schema.parse({ USD: 87.45, EUR: 101.2, RUB: 1.08, KZT: 0.1727 })).toEqual({
      USD: 87.45,
      EUR: 101.2,
      RUB: 1.08,
      KZT: 0.1727,
    });
    expect(schema.parse({ EUR: 10_000, RUB: 0.0001 })).toEqual({ EUR: 10_000, RUB: 0.0001 });
    expect(Object.isFrozen(SETTINGS['business.kgsRates'].default)).toBe(true);
  });

  it.each([
    ['a currency outside the list', { USD: 87.45, GBP: 110 }],
    ['a lower-case code', { usd: 87.45 }],
    ['zero', { USD: 0 }],
    ['a negative rate', { USD: -1 }],
    ['a rate over the cap', { USD: 10_000.01 }],
    ['five decimals', { KZT: 0.17271 }],
    ['a rate as a string', { USD: '87.45' }],
    ['a list instead of a map', [87.45]],
    ['null', null],
  ])('refuses som rates with %s', (_name, value) => {
    expect(SETTINGS['business.kgsRates'].schema.safeParse(value).success).toBe(false);
  });

  it('takes a list of WhatsApp numbers in the stored form, each once, up to twenty', () => {
    const { schema, input } = SETTINGS['whatsapp.allowedNumbers'];
    const numbers = (count: number) =>
      Array.from({ length: count }, (_, i) => `99655500${String(i).padStart(4, '0')}`);

    expect(input).toEqual({ kind: 'phones', maxItems: ALLOWED_NUMBERS_MAX });
    expect(schema.parse([])).toEqual([]);
    expect(schema.parse(['996555123456', '77012345678'])).toEqual(['996555123456', '77012345678']);
    expect(schema.safeParse(numbers(ALLOWED_NUMBERS_MAX)).success).toBe(true);
    expect(schema.safeParse(numbers(ALLOWED_NUMBERS_MAX + 1)).success).toBe(false);
    expect(Object.isFrozen(SETTINGS['whatsapp.allowedNumbers'].default)).toBe(true);
  });

  it.each([
    ['a number with its plus sign', ['+996555123456']],
    ['a number with spaces', ['996 555 123 456']],
    ['a local number', ['0555123456']],
    ['a chat id', ['996555123456@c.us']],
    ['the same number twice', ['996555123456', '996555123456']],
    ['a number as a number', [996555123456]],
    ['a single number instead of a list', '996555123456'],
    ['null', null],
  ])('refuses a list of WhatsApp numbers with %s', (_name, value) => {
    expect(SETTINGS['whatsapp.allowedNumbers'].schema.safeParse(value).success).toBe(false);
  });

  it('switches the AI on and off, and keeps it off until the live check', () => {
    const { schema, default: off } = SETTINGS['ai.enabled'];

    expect(off).toBe(false);
    expect(schema.safeParse(true).success).toBe(true);
    expect(schema.safeParse('true').success).toBe(false);
    expect(schema.safeParse(1).success).toBe(false);
  });

  it('takes a model and an effort of the lists of the code only', () => {
    for (const id of AI_MODEL_IDS) expect(SETTINGS['ai.model'].schema.parse(id)).toBe(id);
    for (const effort of AI_EFFORTS) {
      expect(SETTINGS['ai.effort'].schema.parse(effort)).toBe(effort);
    }
    expect(SETTINGS['ai.model'].schema.safeParse('claude-haiku-4-5').success).toBe(false);
    expect(SETTINGS['ai.model'].schema.safeParse('GPT-6-LUNA').success).toBe(false);
    expect(SETTINGS['ai.effort'].schema.safeParse('minimal').success).toBe(false);
  });

  it('takes the days and the hours of work, each day once and the end after the start', () => {
    const { schema, default: hours } = SETTINGS['business.workHours'];

    expect(schema.parse({ days: [1, 2, 3, 4, 5], from: '08:30', to: '17:00' })).toEqual({
      days: [1, 2, 3, 4, 5],
      from: '08:30',
      to: '17:00',
    });
    expect(schema.safeParse({ days: [7], from: '00:00', to: '23:59' }).success).toBe(true);
    expect(Object.isFrozen(hours)).toBe(true);
    expect(Object.isFrozen(hours.days)).toBe(true);
  });

  it.each([
    ['no day', { days: [], from: '09:00', to: '18:00' }],
    ['a day twice', { days: [1, 1], from: '09:00', to: '18:00' }],
    ['the days out of their order', { days: [2, 1], from: '09:00', to: '18:00' }],
    ['day 0', { days: [0, 1], from: '09:00', to: '18:00' }],
    ['day 8', { days: [1, 8], from: '09:00', to: '18:00' }],
    ['an hour without its leading zero', { days: [1], from: '9:00', to: '18:00' }],
    ['24:00', { days: [1], from: '09:00', to: '24:00' }],
    ['the end before the start', { days: [1], from: '18:00', to: '09:00' }],
    ['the end at the start', { days: [1], from: '09:00', to: '09:00' }],
  ])('refuses the hours of work with %s', (_name, value) => {
    expect(SETTINGS['business.workHours'].schema.safeParse(value).success).toBe(false);
  });

  it('takes both texts of the reply promise, trimmed, each up to 300 characters', () => {
    const { schema } = SETTINGS['business.replyPromise'];

    expect(schema.parse({ workHours: '  Ответим за час. ', offHours: 'Ответим утром.' })).toEqual({
      workHours: 'Ответим за час.',
      offHours: 'Ответим утром.',
    });
    expect(schema.safeParse({ workHours: 'Ответим за час.', offHours: '   ' }).success).toBe(false);
    expect(schema.safeParse({ workHours: 'Ответим за час.' }).success).toBe(false);
    expect(
      schema.safeParse({ workHours: 'я'.repeat(301), offHours: 'Ответим утром.' }).success,
    ).toBe(false);
  });

  it.each([
    ['search.supplierTimeoutSeconds', true],
    ['business.kgsRates', true],
    ['whatsapp.allowedNumbers', true],
    ['search', false],
    ['search.unknown', false],
    ['toString', false],
    ['__proto__', false],
    ['constructor', false],
  ])('knows whether %s is a setting', (key, known) => {
    expect(isSettingKey(key)).toBe(known);
  });
});
```

Замените содержимое `apps/admin/src/settings/setting-text.spec.ts` целиком на:

```ts
import { SETTING_GROUPS, SETTING_KEYS, SETTING_UNITS, SETTINGS } from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import { createI18n } from '../i18n/i18n.js';
import {
  formatHistoryValue,
  formatSettingValue,
  formatWeekdays,
  isEditable,
  readPhoneLines,
  settingLabel,
} from './setting-text.js';

const i18n = createI18n();
const t = i18n.t;

describe('the texts of the settings', () => {
  it.each(SETTING_KEYS)('has a label and a hint for %s', (key) => {
    expect(i18n.exists(`settings.items.${key}.label`)).toBe(true);
    expect(i18n.exists(`settings.items.${key}.hint`)).toBe(true);
  });

  it('names every group and every unit', () => {
    for (const group of SETTING_GROUPS) expect(i18n.exists(`settings.groups.${group}`)).toBe(true);
    for (const unit of SETTING_UNITS) expect(i18n.exists(`settings.units.${unit}`)).toBe(true);
  });

  it('names a setting the panel does not know by its key', () => {
    expect(settingLabel('search.supplierTimeoutSeconds', t)).toBe('Время на запрос к поставщику');
    expect(settingLabel('search.removedLongAgo', t)).toBe('search.removedLongAgo');
  });

  it('shows a number with its unit', () => {
    expect(formatSettingValue(SETTINGS['search.supplierTimeoutSeconds'].input, 15, t)).toBe('15 с');
    expect(formatSettingValue(SETTINGS['search.cacheMinutes'].input, 5, t)).toBe('5 мин');
    expect(formatSettingValue(SETTINGS['search.supplierMaxResponseMebibytes'].input, 32, t)).toBe(
      '32 МиБ',
    );
    expect(formatSettingValue(SETTINGS['search.supplierConcurrency'].input, 2, t)).toBe('2');
  });

  it('shows the som rates in the order of the currencies, or that there are none', () => {
    const { input } = SETTINGS['business.kgsRates'];

    expect(formatSettingValue(input, { KZT: 0.1727, USD: 87.45 }, t)).toBe(
      'USD 87,45 · KZT 0,1727',
    );
    expect(formatSettingValue(input, {}, t)).toBe('не задан');
  });

  it('shows the allowed numbers with their plus sign, or that there are none', () => {
    const { input } = SETTINGS['whatsapp.allowedNumbers'];

    expect(formatSettingValue(input, ['996555123456', '77012345678'], t)).toBe(
      '+996555123456, +77012345678',
    );
    expect(formatSettingValue(input, [], t)).toBe('нет — ни один чат не обрабатывается');
    expect(formatSettingValue(input, [996555123456], t)).toBe('[996555123456]');
  });

  it('shows the settings of the AI: on or off, the choice, the dollars', () => {
    expect(formatSettingValue(SETTINGS['ai.enabled'].input, false, t)).toBe('выключено');
    expect(formatSettingValue(SETTINGS['ai.enabled'].input, true, t)).toBe('включено');
    expect(formatSettingValue(SETTINGS['ai.model'].input, 'gpt-6-luna', t)).toBe('gpt-6-luna');
    expect(formatSettingValue(SETTINGS['ai.model'].input, 'claude-haiku-4-5', t)).toBe(
      '"claude-haiku-4-5"',
    );
    expect(formatSettingValue(SETTINGS['ai.dailyBudgetUsd'].input, 5, t)).toBe('5 $');
  });

  it('shows the days of work, those in a row as a range, and the hours', () => {
    const { input, default: hours } = SETTINGS['business.workHours'];

    expect(formatSettingValue(input, hours, t)).toBe('пн–сб, 09:00–18:00');
    expect(formatWeekdays([1, 3, 5])).toBe('пн, ср, пт');
    expect(formatWeekdays([1, 2, 4, 5, 6, 7])).toBe('пн, вт, чт–вс');
    expect(formatSettingValue(input, { days: ['пн'], from: '09:00', to: '18:00' }, t)).toBe(
      '{"days":["пн"],"from":"09:00","to":"18:00"}',
    );
  });

  it('shows the texts of the reply promise in the order of their fields', () => {
    const { input } = SETTINGS['business.replyPromise'];

    expect(formatSettingValue(input, { offHours: 'Утром.', workHours: 'За час.' }, t)).toBe(
      'За час. · Утром.',
    );
    expect(formatSettingValue(input, { workHours: 'За час.' }, t)).toBe('{"workHours":"За час."}');
  });

  it('changes numbers, rates and phone numbers here, the new kinds of stage 4 not yet', () => {
    expect(isEditable(SETTINGS['search.cacheMinutes'].input)).toBe(true);
    expect(isEditable(SETTINGS['business.kgsRates'].input)).toBe(true);
    expect(isEditable(SETTINGS['whatsapp.allowedNumbers'].input)).toBe(true);
    expect(isEditable(SETTINGS['pace.silenceSeconds'].input)).toBe(true);
    expect(isEditable(SETTINGS['ai.enabled'].input)).toBe(false);
    expect(isEditable(SETTINGS['ai.model'].input)).toBe(false);
    expect(isEditable(SETTINGS['business.workHours'].input)).toBe(false);
    expect(isEditable(SETTINGS['business.replyPromise'].input)).toBe(false);
  });

  it('reads the numbers typed one per line, each once, skipping empty lines', () => {
    expect(readPhoneLines('+996 555 123 456\n\n  +7 (701) 234-56-78 \n996555123456\n')).toEqual({
      numbers: ['996555123456', '77012345678'],
    });
    expect(readPhoneLines('')).toEqual({ numbers: [] });
  });

  it('names the first line that is not a number', () => {
    expect(readPhoneLines('+996555123456\n\n0555 123 456\nabc')).toEqual({
      line: 3,
      text: '0555 123 456',
    });
  });

  it('shows a value of another shape as it is', () => {
    expect(formatSettingValue(SETTINGS['search.cacheMinutes'].input, 'soon', t)).toBe('"soon"');
    expect(formatSettingValue(SETTINGS['business.kgsRates'].input, { GBP: 110 }, t)).toBe(
      '{"GBP":110}',
    );
  });

  it('shows the values of the history, the default as such', () => {
    expect(formatHistoryValue('search.cacheMinutes', null, t)).toBe('по умолчанию');
    expect(formatHistoryValue('search.cacheMinutes', 10, t)).toBe('10 мин');
    expect(formatHistoryValue('search.removedLongAgo', 3, t)).toBe('3');
  });
});
```

Создайте `apps/admin/src/pages/settings-ai.spec.tsx`:

```tsx
import { SETTING_KEYS, SETTINGS, type SettingKey, type SettingView } from '@amin/contracts';
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mockFetch } from '../test/fetch-mock.js';
import { MANAGER, renderApp } from '../test/render-app.js';

/** A setting as the API lists it, with its default. */
const view = (key: SettingKey): SettingView => ({
  key,
  group: SETTINGS[key].group,
  value: SETTINGS[key].default,
  default: SETTINGS[key].default,
  overridden: false,
  storedValueIgnored: false,
  input: SETTINGS[key].input,
  updatedAt: null,
  updatedBy: null,
});

/** The row of a setting in the table of its group. */
const settingRow = (group: string, label: string) =>
  within(screen.getByRole('table', { name: group })).getByRole('row', {
    name: new RegExp(label),
  });

describe('the settings of the AI in the «Настройки» section', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('shows the groups of the AI and of the pace, and changes only the numbers there for now', async () => {
    const api = mockFetch();
    api.on('GET', '/auth/me', { status: 200, body: MANAGER });
    api.on('GET', '/settings', { status: 200, body: { settings: SETTING_KEYS.map(view) } });
    api.on('GET', '/settings/history', { status: 200, body: { entries: [], nextBefore: null } });
    renderApp('/settings');

    const enabled = await waitFor(() => settingRow('AI', 'AI отвечает клиентам'));
    expect(within(enabled).getAllByText('выключено')).toHaveLength(2);
    expect(within(enabled).getByText('Поле для изменения появится позже')).toBeInTheDocument();
    expect(within(enabled).queryByRole('button', { name: 'Изменить' })).toBeNull();
    expect(within(settingRow('AI', 'Модель')).getAllByText('gpt-6-luna')).toHaveLength(2);
    expect(within(settingRow('AI', 'Дневной предел расхода')).getAllByText('5 $')).toHaveLength(2);
    const silence = settingRow('Темп ответа', 'Ожидание тишины');
    expect(within(silence).getAllByText('8 с')).toHaveLength(2);
    expect(within(silence).getByRole('button', { name: 'Изменить' })).toBeInTheDocument();
    expect(
      within(settingRow('Бизнес', 'Часы работы менеджеров')).getAllByText('пн–сб, 09:00–18:00'),
    ).toHaveLength(2);
  });
});
```

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `pnpm vitest run packages/contracts/src/settings.spec.ts apps/admin/src/settings/setting-text.spec.ts apps/admin/src/pages/settings-ai.spec.tsx apps/admin/src/pages/settings-page.spec.tsx`

Expected: FAIL. `Test Files  3 failed | 1 passed (4)` и `Tests  21 failed | 91 passed (112)`: в `settings.spec.ts` — 16 тестов (`expected { …(18) } to deeply equal { 'ai.enabled': false, …(28) }`, `expected [ 'search', 'business', …(2) ] to deeply equal [ 'ai', 'pace', 'search', …(3) ]`, `Cannot destructure property 'schema' of 'SETTINGS.ai.enabled' as it is undefined` и то же для `business.workHours`, `business.replyPromise`); в `setting-text.spec.ts` — четыре (`Cannot read properties of undefined (reading 'input')`, `isEditable is not a function`); `settings-ai.spec.tsx` — `Unable to find role="table" and name "AI"`. `settings-page.spec.tsx` проходит.

- [ ] **Step 3: Написать реализацию**

Замените содержимое `packages/contracts/src/settings.ts` целиком на:

```ts
import * as z from 'zod';
import { AI_EFFORTS, AI_MODEL_IDS, DEFAULT_AI_MODEL } from './ai-models.js';
import { PhoneNumberSchema } from './phone-numbers.js';

/*
 * Settings an administrator changes in the «Настройки» section, applied without a release (spec,
 * section 4 «Настройки»). Every setting is described here once, for the API and the admin panel
 * alike: its key, its group, the schema with the allowed range, the default and what the panel
 * needs to draw its input. The database keeps only the values an administrator changed and the
 * log of changes; a key without a stored value has its default.
 *
 * Adding a setting: an entry in SETTINGS built with one of the helpers below (a new group: an
 * entry in SETTING_GROUPS as well), and its label and hint in the admin panel's `ru.ts`
 * (`settings.items`, then `settings.groups` for a new group); a test of the panel checks that
 * every key and group has them. A key removed from SETTINGS leaves its stored value unused:
 * reading ignores keys it does not know.
 */

/** Groups in the order the «Настройки» section shows them. */
export const SETTING_GROUPS = ['ai', 'pace', 'search', 'business', 'whatsapp', 'watchdog'] as const;
export type SettingGroup = (typeof SETTING_GROUPS)[number];

/** What the number of an integer setting counts; the panel names the unit. */
export const SETTING_UNITS = ['seconds', 'minutes', 'mebibytes', 'count', 'dollars'] as const;
export type SettingUnit = (typeof SETTING_UNITS)[number];

/**
 * Currencies a som rate can be set for: the ones the suppliers quote prices in (SAMO operators
 * of the region: US dollars, euros, roubles, tenge). Another one is a code change: the rates of
 * a currency outside this list would never be read.
 */
export const KGS_RATE_CURRENCIES = ['USD', 'EUR', 'RUB', 'KZT'] as const;
export type KgsRateCurrency = (typeof KGS_RATE_CURRENCIES)[number];
/** Som for one unit of a currency: from a hundredth of a tiyin to ten thousand som. */
export const KGS_RATE_MIN = 0.0001;
export const KGS_RATE_MAX = 10_000;
/** Decimals a rate may have: a bank publishes the rate of tenge as 0.1727. */
export const KGS_RATE_FRACTION_DIGITS = 4;
/** Som per unit of each currency that has a rate; a currency without one gets no som price. */
export type KgsRates = Partial<Record<KgsRateCurrency, number>>;

/**
 * The most numbers the allow-list of WhatsApp takes: the test numbers of stage 3, not an address
 * book (stage 3 plan, section 3).
 */
export const ALLOWED_NUMBERS_MAX = 20;

/** Days of the week as ISO numbers: 1 — Monday, …, 7 — Sunday. */
export const WEEKDAYS = [1, 2, 3, 4, 5, 6, 7] as const;
/**
 * When the managers work, by Bishkek time (spec, section 7 «Заявка»: the time a manager answers
 * by): the days, and the hours of each of them, `HH:MM`, the start before the end.
 */
export interface WorkHours {
  readonly days: readonly number[];
  readonly from: string;
  readonly to: string;
}
/** The fields of the reply promise: what the AI says of the manager's answer, by the hours. */
export const REPLY_PROMISE_FIELDS = ['workHours', 'offHours'] as const;
export type ReplyPromiseField = (typeof REPLY_PROMISE_FIELDS)[number];
export type ReplyPromise = Readonly<Record<ReplyPromiseField, string>>;
/** The longest text of one field of the reply promise. */
export const REPLY_PROMISE_MAX = 300;

/** What the admin panel needs to draw the input of a setting; built together with its schema. */
export const SettingInputSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('integer'),
    min: z.int(),
    max: z.int(),
    unit: z.enum(SETTING_UNITS),
  }),
  z.object({
    kind: z.literal('rates'),
    currencies: z.array(z.enum(KGS_RATE_CURRENCIES)),
    min: z.number(),
    max: z.number(),
    fractionDigits: z.int(),
  }),
  z.object({
    kind: z.literal('phones'),
    maxItems: z.int(),
  }),
  /** On or off. */
  z.object({ kind: z.literal('switch') }),
  /** One of `options`. */
  z.object({ kind: z.literal('choice'), options: z.array(z.string()) }),
  /** The days and the hours of work (`WorkHours`). */
  z.object({ kind: z.literal('workHours') }),
  /** A text for each of `fields`, each up to `maxLength` characters. */
  z.object({ kind: z.literal('texts'), fields: z.array(z.string()), maxLength: z.int() }),
]);
export type SettingInput = z.infer<typeof SettingInputSchema>;

/** One setting: its group, what values it takes, its value until an administrator sets one. */
export interface SettingDefinition<T = unknown> {
  readonly group: SettingGroup;
  readonly schema: z.ZodType<T>;
  readonly default: T;
  readonly input: SettingInput;
}

/** A whole number from `min` to `max`, counting `unit`. */
function integerSetting(
  group: SettingGroup,
  range: { min: number; max: number; unit: SettingUnit },
  defaultValue: number,
): SettingDefinition<number> {
  return {
    group,
    schema: z.int().min(range.min).max(range.max),
    default: defaultValue,
    input: { kind: 'integer', min: range.min, max: range.max, unit: range.unit },
  };
}

/** True when `value` has at most KGS_RATE_FRACTION_DIGITS decimals (87.45 yes, 0.17271 no). */
function hasRateFractionDigits(value: number): boolean {
  return Number(value.toFixed(KGS_RATE_FRACTION_DIGITS)) === value;
}

/** Som per unit of a currency. */
export const KgsRateSchema = z
  .number()
  .min(KGS_RATE_MIN)
  .max(KGS_RATE_MAX)
  .refine(hasRateFractionDigits, {
    message: `At most ${KGS_RATE_FRACTION_DIGITS} decimals`,
  });

/** The som rates: any of KGS_RATE_CURRENCIES, nothing else. */
function kgsRatesSetting(group: SettingGroup): SettingDefinition<KgsRates> {
  return {
    group,
    schema: z.partialRecord(z.enum(KGS_RATE_CURRENCIES), KgsRateSchema),
    // No rate until an administrator sets one: a rate written into the code would go stale
    // without anyone noticing, and a wrong som price is worse than none. Frozen: every reader
    // gets this same object.
    default: Object.freeze({}),
    input: {
      kind: 'rates',
      currencies: [...KGS_RATE_CURRENCIES],
      min: KGS_RATE_MIN,
      max: KGS_RATE_MAX,
      fractionDigits: KGS_RATE_FRACTION_DIGITS,
    },
  };
}

/** True when no number is in the list twice. */
const distinct = (numbers: readonly string[]): boolean => new Set(numbers).size === numbers.length;

/**
 * A list of phone numbers in the stored form (`PhoneNumberSchema`: digits of the international
 * format), each once, at most `maxItems`. Empty by default.
 */
function phoneListSetting(
  group: SettingGroup,
  maxItems: number,
): SettingDefinition<readonly string[]> {
  return {
    group,
    schema: z
      .array(PhoneNumberSchema)
      .max(maxItems)
      .refine(distinct, { message: 'Each number once' }),
    // Frozen: every reader gets this same list.
    default: Object.freeze([] as string[]),
    input: { kind: 'phones', maxItems },
  };
}

/** On or off. */
function switchSetting(group: SettingGroup, defaultValue: boolean): SettingDefinition<boolean> {
  return { group, schema: z.boolean(), default: defaultValue, input: { kind: 'switch' } };
}

/** One value of a list the code has. */
function choiceSetting<const T extends string>(
  group: SettingGroup,
  options: readonly [T, ...T[]],
  defaultValue: NoInfer<T>,
): SettingDefinition<T> {
  return {
    group,
    schema: z.enum(options),
    default: defaultValue,
    input: { kind: 'choice', options: [...options] },
  };
}

/** True when no day is in the list twice and the days go in their order. */
const ascending = (days: readonly number[]): boolean =>
  days.every((day, index) => index === 0 || day > (days[index - 1] ?? 0));

/** `HH:MM`, from 00:00 to 23:59. */
const TimeOfDaySchema = z.string().regex(/^([01][0-9]|2[0-3]):[0-5][0-9]$/);

/** The days and the hours of work; the default — Monday to Saturday, 09:00 to 18:00. */
function workHoursSetting(group: SettingGroup): SettingDefinition<WorkHours> {
  return {
    group,
    schema: z
      .object({
        days: z
          .array(z.int().min(1).max(7))
          .min(1)
          .max(7)
          .refine(ascending, { message: 'Each day once, in their order' }),
        from: TimeOfDaySchema,
        to: TimeOfDaySchema,
      })
      // `HH:MM` compares as text in the order of the day.
      .refine((hours) => hours.from < hours.to, {
        message: 'The work ends after it begins',
        path: ['to'],
      }),
    // Frozen: every reader gets this same object.
    default: Object.freeze({ days: Object.freeze([1, 2, 3, 4, 5, 6]), from: '09:00', to: '18:00' }),
    input: { kind: 'workHours' },
  };
}

/** A text of the reply promise: not empty, at most REPLY_PROMISE_MAX characters. */
const ReplyPromiseTextSchema = z.string().trim().min(1).max(REPLY_PROMISE_MAX);

/**
 * What the AI tells the customer of the manager's answer once a lead is made: in the hours of work,
 * and outside them (the owner's decision, stage 4 plan, question 2).
 */
function replyPromiseSetting(group: SettingGroup): SettingDefinition<ReplyPromise> {
  return {
    group,
    schema: z.object({ workHours: ReplyPromiseTextSchema, offHours: ReplyPromiseTextSchema }),
    default: Object.freeze({
      workHours: 'Менеджер свяжется с вами в течение часа.',
      offHours:
        'Сейчас нерабочее время: менеджер свяжется с вами в ближайший рабочий день после 9:00.',
    }),
    input: { kind: 'texts', fields: [...REPLY_PROMISE_FIELDS], maxLength: REPLY_PROMISE_MAX },
  };
}

/**
 * Every setting, by key: `<group>.<name>`; the section shows the groups in the order of
 * SETTING_GROUPS and the settings of a group in this order (the API lists them in this one, the
 * settings of stage 4 last). The defaults of
 * «Поиск» are the starting values of the stage plan (README, section 8) and of the SAMO transport
 * (`SAMO_TRANSPORT_DEFAULTS`): 15 s, 2 requests at a time, 32 MiB, 6 requests per search, 5
 * minutes of cache; the AI gets the 8 best offers (spec, section 6).
 */
export const SETTINGS = {
  /** Time for one request to a supplier, the wait for a free slot included. */
  'search.supplierTimeoutSeconds': integerSetting(
    'search',
    { min: 3, max: 120, unit: 'seconds' },
    15,
  ),
  /** Requests to one supplier at a time, per process (web and worker each). */
  'search.supplierConcurrency': integerSetting('search', { min: 1, max: 10, unit: 'count' }, 2),
  /** The longest answer of a supplier read; a longer one fails. */
  'search.supplierMaxResponseMebibytes': integerSetting(
    'search',
    { min: 1, max: 256, unit: 'mebibytes' },
    32,
  ),
  /** Requests to suppliers one search may make (date windows of every supplier together). */
  'search.maxRequestsPerSearch': integerSetting('search', { min: 1, max: 30, unit: 'count' }, 6),
  /** How long the result of a search is reused for the same request; 0 — not at all. */
  'search.cacheMinutes': integerSetting('search', { min: 0, max: 60, unit: 'minutes' }, 5),
  /** How many of the best offers of a search the AI gets. */
  'search.offersForAi': integerSetting('search', { min: 1, max: 20, unit: 'count' }, 8),
  /** Som per unit of a supplier's currency, for the som price shown next to it. */
  'business.kgsRates': kgsRatesSetting('business'),
  /** When the managers work, by Bishkek time. */
  'business.workHours': workHoursSetting('business'),
  /** What the customer is told of the manager's answer after a lead, in and out of those hours. */
  'business.replyPromise': replyPromiseSetting('business'),
  /**
   * The only WhatsApp numbers the platform deals with (stage 3: the owner's own number is
   * connected for testing). A message from or to any other chat is dropped where it comes in:
   * never stored, never queued, never answered. Empty — no chat at all.
   */
  'whatsapp.allowedNumbers': phoneListSetting('whatsapp', ALLOWED_NUMBERS_MAX),
  /**
   * A message of the customer older than this when it is stored — the reconcile found it after an
   * outage, or WAHA delivered it late — is not the AI's to answer: the conversation is marked for a
   * manager (spec, section 8 «Сверка»; stage 3, part 5).
   */
  'whatsapp.maxReplyAgeMinutes': integerSetting(
    'whatsapp',
    { min: 1, max: 1440, unit: 'minutes' },
    30,
  ),
  /*
   * The pace of the number (spec, section 8 «Общее» and question 7; stage 3 plan, section 7
   * «Темп»): read by message.send for every message. The defaults are the cautious starting values
   * of part 2 (SEND_PACE); WAHA advises 30–60 s between the first and the second message and no
   * more than 4 an hour to a contact who answered. A message over a limit waits, it is never lost.
   */
  /** Outgoing messages of the number in a minute, to all customers together. */
  'whatsapp.sendsPerMinute': integerSetting('whatsapp', { min: 1, max: 30, unit: 'count' }, 6),
  /** Outgoing messages to one customer in an hour. */
  'whatsapp.sendsPerContactHour': integerSetting(
    'whatsapp',
    { min: 1, max: 120, unit: 'count' },
    20,
  ),
  /** The shortest pause between two outgoing messages of one conversation. */
  'whatsapp.pauseSeconds': integerSetting('whatsapp', { min: 0, max: 600, unit: 'seconds' }, 5),
  /** Up to this much is added to the pause at random. */
  'whatsapp.pauseJitterSeconds': integerSetting(
    'whatsapp',
    { min: 0, max: 600, unit: 'seconds' },
    5,
  ),
  /** The shortest time the customer sees "typing…" before a reply. */
  'whatsapp.typingMinSeconds': integerSetting('whatsapp', { min: 0, max: 30, unit: 'seconds' }, 2),
  /** The longest; a longer reply types this long. 0 — replies go at once, without typing. */
  'whatsapp.typingMaxSeconds': integerSetting('whatsapp', { min: 0, max: 60, unit: 'seconds' }, 8),
  /**
   * How long the channel may stay without an event of a listed chat before the watchdog restarts
   * the session; 0 — never (stage 3: the owner's personal number with a few test numbers is quiet
   * for hours; spec, section 8 «Сторож канала»).
   */
  'watchdog.silenceMinutes': integerSetting('watchdog', { min: 0, max: 1440, unit: 'minutes' }, 0),
  /** How often the reconcile reads the latest messages of the listed chats. */
  'watchdog.reconcileMinutes': integerSetting('watchdog', { min: 1, max: 60, unit: 'minutes' }, 5),
  /**
   * Failures of the channel in a row, since the last message it took, after which the watchdog
   * restarts the session (never while WhatsApp restricts the number).
   */
  'watchdog.sendFailuresBeforeRestart': integerSetting(
    'watchdog',
    { min: 1, max: 20, unit: 'count' },
    3,
  ),
  /*
   * The AI (stage 4; spec, section 4 «Настройки»). Off until the live check of stage 4: the
   * administrator switches it on once the key of OpenAI is on the server.
   */
  /** The AI answers the customers of the allow-list in the conversations of the AI. */
  'ai.enabled': switchSetting('ai', false),
  /** The model of every request (`AI_MODELS`). */
  'ai.model': choiceSetting('ai', AI_MODEL_IDS, DEFAULT_AI_MODEL),
  /**
   * The reasoning of every request (`reasoning.effort`); a model that does not take it gets the
   * nearest larger one (`effortFor`). Low by default: the turns are short, and reasoning tokens
   * cost as output.
   */
  'ai.effort': choiceSetting('ai', AI_EFFORTS, 'low'),
  /** Requests to the model in one turn (spec, section 7: 6); the last one may call no tool. */
  'ai.maxToolSteps': integerSetting('ai', { min: 1, max: 12, unit: 'count' }, 6),
  /** The latest messages of the conversation the model reads. */
  'ai.contextMessages': integerSetting('ai', { min: 10, max: 100, unit: 'count' }, 40),
  /**
   * What the AI may spend in a day, by the prices of `AI_MODELS`; once it is spent, no turn
   * starts until the next day and the conversations wait for a manager.
   */
  'ai.dailyBudgetUsd': integerSetting('ai', { min: 1, max: 100, unit: 'dollars' }, 5),
  /*
   * The pace of the AI's answer (spec, section 7, step 1): a turn starts once the customer has been
   * silent this long, and a series of messages is answered by one turn.
   */
  /** The silence after the customer's latest message before the turn starts. */
  'pace.silenceSeconds': integerSetting('pace', { min: 0, max: 60, unit: 'seconds' }, 8),
  /** The longest wait from the first message of a series; a longer series is answered anyway. */
  'pace.seriesMaxSeconds': integerSetting('pace', { min: 5, max: 300, unit: 'seconds' }, 40),
  /** Times in a row a turn starts over because the customer wrote meanwhile; then it answers. */
  'pace.maxRestarts': integerSetting('pace', { min: 0, max: 5, unit: 'count' }, 2),
} as const;

export type SettingKey = keyof typeof SETTINGS;
/** The value of a setting, as its schema gives it. */
export type SettingValue<K extends SettingKey> = (typeof SETTINGS)[K]['default'];

/** Every key, in the order of SETTINGS; frozen, as every reader shares it. */
export const SETTING_KEYS: readonly SettingKey[] = Object.freeze(
  Object.keys(SETTINGS) as SettingKey[],
);

/** True for a key of SETTINGS; never for a key every object has (`toString`, `__proto__`). */
export function isSettingKey(key: string): key is SettingKey {
  return Object.hasOwn(SETTINGS, key);
}

/** The description of a setting, read through its key as a plain string. */
export function settingDefinition(key: SettingKey): SettingDefinition {
  return SETTINGS[key];
}
```

Замените содержимое `apps/admin/src/settings/setting-text.ts` целиком на:

```ts
import {
  formatPhoneNumber,
  isSettingKey,
  KGS_RATE_FRACTION_DIGITS,
  normalizePhoneNumber,
  type SettingGroup,
  type SettingInput,
  type SettingKey,
  settingDefinition,
} from '@amin/contracts';
import type { TFunction } from 'i18next';

// As many decimals as a rate may have: fewer would show a stored rate rounded.
const numberFormat = new Intl.NumberFormat('ru-RU', {
  maximumFractionDigits: KGS_RATE_FRACTION_DIGITS,
});

/** `87.45` → `87,45`, `10000` → `10 000`. */
export function formatNumber(value: number): string {
  return numberFormat.format(value);
}

/** The name of a group of settings. */
export function groupLabel(group: SettingGroup, t: TFunction): string {
  return t(`settings.groups.${group}`);
}

/** The name of a setting; the key itself for one the panel does not know (an old history row). */
export function settingLabel(key: string, t: TFunction): string {
  return isSettingKey(key) ? t(`settings.items.${key}.label`) : key;
}

/** What a setting is for, in a sentence or two. */
export function settingHint(key: SettingKey, t: TFunction): string {
  return t(`settings.items.${key}.hint`);
}

/**
 * The kinds of settings the section changes itself. The others (on or off, a choice, the hours of
 * work, texts — stage 4) get their fields in stage 4, part 5; until then the section shows them.
 */
export function isEditable(input: SettingInput): boolean {
  return input.kind === 'integer' || input.kind === 'rates' || input.kind === 'phones';
}

// The short names of the days of the week: 2024-01-01 was a Monday, ISO day 1.
const weekdayFormat = new Intl.DateTimeFormat('ru-RU', { weekday: 'short', timeZone: 'UTC' });
const weekdayName = (day: number): string => weekdayFormat.format(Date.UTC(2024, 0, day));

/** `[1, 2, 3, 4, 5, 6]` → `пн–сб`, `[1, 3, 5]` → `пн, ср, пт`: three days in a row and more go as a range. */
export function formatWeekdays(days: readonly number[]): string {
  const runs: number[][] = [];
  for (const day of days) {
    const run = runs.at(-1);
    if (run !== undefined && run.at(-1) === day - 1) run.push(day);
    else runs.push([day]);
  }
  return runs
    .map((run) => {
      const names = run.map(weekdayName);
      return names.length > 2 ? `${names[0]}–${names.at(-1)}` : names.join(', ');
    })
    .join(', ');
}

/** True for an object (not a list, not null). */
const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * A value as the section shows it: a number with its unit, the som rates of the currencies that
 * have one, the phone numbers with their plus sign, on or off, the choice itself, the days and the
 * hours of work, the texts in the order of their fields. A value of another shape (stored by an
 * older release) is shown as it is.
 */
export function formatSettingValue(input: SettingInput, value: unknown, t: TFunction): string {
  if (input.kind === 'integer' && typeof value === 'number') {
    return t(`settings.units.${input.unit}`, { value: formatNumber(value) });
  }
  if (input.kind === 'rates' && typeof value === 'object' && value !== null) {
    const rates = value as Record<string, unknown>;
    const parts = input.currencies.flatMap((currency) => {
      const rate = rates[currency];
      return typeof rate === 'number' ? [`${currency} ${formatNumber(rate)}`] : [];
    });
    if (parts.length === Object.keys(rates).length) {
      return parts.length === 0 ? t('settings.noRates') : parts.join(' · ');
    }
  }
  if (
    input.kind === 'phones' &&
    Array.isArray(value) &&
    value.every((item) => typeof item === 'string')
  ) {
    return value.length === 0 ? t('settings.noNumbers') : value.map(formatPhoneNumber).join(', ');
  }
  if (input.kind === 'switch' && typeof value === 'boolean') {
    return t(value ? 'settings.switchOn' : 'settings.switchOff');
  }
  if (input.kind === 'choice' && typeof value === 'string' && input.options.includes(value)) {
    return value;
  }
  if (input.kind === 'workHours' && isRecord(value)) {
    const { days, from, to } = value;
    if (
      Array.isArray(days) &&
      days.every((day): day is number => typeof day === 'number') &&
      typeof from === 'string' &&
      typeof to === 'string'
    ) {
      return `${formatWeekdays(days)}, ${from}–${to}`;
    }
  }
  if (input.kind === 'texts' && isRecord(value)) {
    const texts = input.fields.map((field) => value[field]);
    if (texts.every((text): text is string => typeof text === 'string')) return texts.join(' · ');
  }
  return JSON.stringify(value);
}

/**
 * A value of the history: null is "no stored value", the default; a key the panel no longer knows
 * shows its value as it is.
 */
export function formatHistoryValue(key: string, value: unknown, t: TFunction): string {
  if (value === null) return t('settings.history.default');
  if (!isSettingKey(key)) return JSON.stringify(value);
  return formatSettingValue(settingDefinition(key).input, value, t);
}

/**
 * The numbers of a list typed one per line, in the stored form, each once, in the order typed;
 * empty lines are skipped. The first line that is not a number is returned instead, with its
 * number from 1, for the message.
 */
export function readPhoneLines(
  text: string,
): { numbers: string[] } | { line: number; text: string } {
  const numbers: string[] = [];
  const lines = text.split('\n');
  for (const [index, line] of lines.entries()) {
    if (line.trim() === '') continue;
    const number = normalizePhoneNumber(line);
    if (number === undefined) return { line: index + 1, text: line.trim() };
    if (!numbers.includes(number)) numbers.push(number);
  }
  return { numbers };
}
```

Замените содержимое `apps/admin/src/settings/edit-setting-dialog.tsx` целиком на:

```tsx
import {
  formatPhoneNumber,
  type KgsRateCurrency,
  type SettingInput,
  type SettingKey,
  type SettingView,
  settingDefinition,
} from '@amin/contracts';
import { Alert, Button, Group, Modal, Stack, Text, Textarea, TextInput } from '@mantine/core';
import type { TFunction } from 'i18next';
import { type FormEvent, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { formatNumber, readPhoneLines, settingHint, settingLabel } from './setting-text.js';
import { settingsErrorMessage } from './settings-error.js';
import { useUpdateSetting } from './use-settings.js';

type IntegerInput = Extract<SettingInput, { kind: 'integer' }>;
type PhonesInput = Extract<SettingInput, { kind: 'phones' }>;

/**
 * A number as typed: digits with an optional fraction after `,` or `.`; NaN for anything else, so
 * the setting's schema refuses it. Empty is undefined.
 */
function parseNumber(text: string): number | undefined {
  const trimmed = text.trim();
  if (trimmed === '') return undefined;
  return /^\d+([.,]\d+)?$/.test(trimmed) ? Number(trimmed.replace(',', '.')) : Number.NaN;
}

/** A number as the field shows it: `87,45`. */
const numberText = (value: number): string => String(value).replace('.', ',');

/**
 * The texts of the fields for a value: `value` for a number and for a list of phone numbers (one
 * per line, with the plus sign), one per currency for the som rates (empty: no rate). The kinds the
 * section does not change yet (`isEditable`) have none.
 */
function textsOf(input: SettingInput, value: unknown): Record<string, string> {
  if (input.kind === 'integer') {
    return { value: typeof value === 'number' ? numberText(value) : '' };
  }
  if (input.kind === 'phones') {
    const numbers = Array.isArray(value) ? value.filter((item) => typeof item === 'string') : [];
    return { value: numbers.map(formatPhoneNumber).join('\n') };
  }
  if (input.kind !== 'rates') return {};
  const rates = (typeof value === 'object' && value !== null ? value : {}) as Record<
    string,
    unknown
  >;
  return Object.fromEntries(
    input.currencies.map((currency) => {
      const rate = rates[currency];
      return [currency, typeof rate === 'number' ? numberText(rate) : ''];
    }),
  );
}

/**
 * The value the texts of the fields make, for the setting's schema to check. A list of numbers is
 * read by `readPhoneLines` before this, so here its lines are numbers.
 */
function valueOf(input: SettingInput, texts: Record<string, string>): unknown {
  if (input.kind === 'integer') return parseNumber(texts['value'] ?? '');
  if (input.kind === 'phones') {
    const read = readPhoneLines(texts['value'] ?? '');
    return 'numbers' in read ? read.numbers : undefined;
  }
  if (input.kind !== 'rates') return undefined;
  return Object.fromEntries(
    input.currencies.flatMap((currency) => {
      const rate = parseNumber(texts[currency] ?? '');
      return rate === undefined ? [] : [[currency, rate]];
    }),
  );
}

/** The message of a refused field, by the kind of the setting. */
function fieldError(input: SettingInput, t: TFunction): string {
  switch (input.kind) {
    case 'integer':
      return t('settings.edit.integerInvalid', {
        min: formatNumber(input.min),
        max: formatNumber(input.max),
      });
    case 'rates':
      return t('settings.edit.rateInvalid', {
        min: formatNumber(input.min),
        max: formatNumber(input.max),
        digits: input.fractionDigits,
      });
    case 'phones':
      return t('settings.edit.phonesTooMany', { max: input.maxItems });
    case 'switch':
    case 'choice':
    case 'workHours':
    case 'texts':
      return '';
  }
}

/**
 * Changes one setting. The value is checked with the setting's own schema (the same the server
 * applies) before anything is sent; the server checks it again.
 */
export function EditSettingDialog({
  setting,
  onClose,
}: {
  setting: SettingView & { key: SettingKey };
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const update = useUpdateSetting();
  const { input } = setting;
  const [texts, setTexts] = useState(() => textsOf(input, setting.value));
  /** Fields whose text the schema refused: `value`, or a currency. */
  const [refused, setRefused] = useState<ReadonlySet<string>>(new Set());
  /** The line of a list of numbers that is not a number, as the message says it. */
  const [badLine, setBadLine] = useState<string>();

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (input.kind === 'phones') {
      const read = readPhoneLines(texts['value'] ?? '');
      setBadLine('line' in read ? t('settings.edit.phonesInvalid', read) : undefined);
      if ('line' in read) return;
    }
    const parsed = settingDefinition(setting.key).schema.safeParse(valueOf(input, texts));
    if (!parsed.success) {
      setRefused(
        new Set(
          parsed.error.issues.map((issue) =>
            input.kind === 'rates' ? String(issue.path[0] ?? '') : 'value',
          ),
        ),
      );
      return;
    }
    setRefused(new Set());
    update.mutate({ key: setting.key, value: parsed.data }, { onSuccess: onClose });
  };

  const setText = (field: string, text: string) => {
    setTexts((current) => ({ ...current, [field]: text }));
    // A message about the text as it was no longer holds once it changes (stage 3, part 1
    // «Переносы»): it comes back at the next «Сохранить» if the new text is wrong too.
    setBadLine(undefined);
    setRefused((current) => {
      if (!current.has(field)) return current;
      const next = new Set(current);
      next.delete(field);
      return next;
    });
  };

  return (
    <Modal opened onClose={onClose} title={settingLabel(setting.key, t)}>
      <form onSubmit={onSubmit} noValidate>
        <Stack>
          <Text size="sm" c="dimmed">
            {settingHint(setting.key, t)}
          </Text>
          {input.kind === 'integer' && (
            <IntegerField
              input={input}
              label={settingLabel(setting.key, t)}
              text={texts['value'] ?? ''}
              error={refused.has('value') ? fieldError(input, t) : undefined}
              onChange={(text) => setText('value', text)}
            />
          )}
          {input.kind === 'phones' && (
            <PhonesField
              input={input}
              text={texts['value'] ?? ''}
              error={badLine ?? (refused.has('value') ? fieldError(input, t) : undefined)}
              onChange={(text) => setText('value', text)}
            />
          )}
          {input.kind === 'rates' && (
            <>
              <Text size="sm">{t('settings.edit.ratesHint')}</Text>
              {input.currencies.map((currency) => (
                <RateField
                  key={currency}
                  currency={currency}
                  text={texts[currency] ?? ''}
                  error={refused.has(currency) ? fieldError(input, t) : undefined}
                  onChange={(text) => setText(currency, text)}
                />
              ))}
            </>
          )}
          {update.error && (
            <Alert color="red" role="alert">
              {settingsErrorMessage(update.error, t)}
            </Alert>
          )}
          <Group justify="flex-end">
            <Button variant="default" onClick={onClose}>
              {t('settings.edit.cancel')}
            </Button>
            <Button type="submit" loading={update.isPending}>
              {t('settings.edit.submit')}
            </Button>
          </Group>
        </Stack>
      </form>
    </Modal>
  );
}

function IntegerField({
  input,
  label,
  text,
  error,
  onChange,
}: {
  input: IntegerInput;
  label: string;
  text: string;
  error: string | undefined;
  onChange: (text: string) => void;
}) {
  const { t } = useTranslation();
  return (
    <TextInput
      label={label}
      description={t('settings.edit.integerRange', {
        min: t(`settings.units.${input.unit}`, { value: formatNumber(input.min) }),
        max: t(`settings.units.${input.unit}`, { value: formatNumber(input.max) }),
      })}
      inputMode="numeric"
      value={text}
      onChange={(event) => onChange(event.currentTarget.value)}
      error={error}
      data-autofocus
    />
  );
}

function RateField({
  currency,
  text,
  error,
  onChange,
}: {
  currency: KgsRateCurrency;
  text: string;
  error: string | undefined;
  onChange: (text: string) => void;
}) {
  const { t } = useTranslation();
  return (
    <TextInput
      label={t('settings.edit.rateLabel', { currency })}
      inputMode="decimal"
      value={text}
      onChange={(event) => onChange(event.currentTarget.value)}
      error={error}
    />
  );
}

function PhonesField({
  input,
  text,
  error,
  onChange,
}: {
  input: PhonesInput;
  text: string;
  error: string | undefined;
  onChange: (text: string) => void;
}) {
  const { t } = useTranslation();
  return (
    <Textarea
      label={t('settings.edit.phonesLabel')}
      description={t('settings.edit.phonesHint')}
      // A fixed height: `autosize` measures fonts through `document.fonts`, which tests lack.
      rows={Math.min(input.maxItems, 6)}
      value={text}
      onChange={(event) => onChange(event.currentTarget.value)}
      error={error}
      data-autofocus
    />
  );
}
```

Замените содержимое `apps/admin/src/pages/settings-page.tsx` целиком на:

```tsx
import { isSettingKey, SETTING_GROUPS, type SettingKey, type SettingView } from '@amin/contracts';
import {
  Alert,
  Badge,
  Button,
  Center,
  Group,
  Loader,
  Stack,
  Table,
  Text,
  Title,
} from '@mantine/core';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { errorMessage } from '../api/error-message.js';
import { formatDateTime } from '../format.js';
import { EditSettingDialog } from '../settings/edit-setting-dialog.js';
import {
  formatSettingValue,
  groupLabel,
  isEditable,
  settingHint,
  settingLabel,
} from '../settings/setting-text.js';
import { settingsErrorMessage } from '../settings/settings-error.js';
import { SettingsHistory } from '../settings/settings-history.js';
import { useResetSetting, useSettings } from '../settings/use-settings.js';

type KnownSetting = SettingView & { key: SettingKey };

/** The settings the panel knows; one the server has and the panel does not waits for a reload. */
const isKnown = (setting: SettingView): setting is KnownSetting => isSettingKey(setting.key);

/** What is stored: changed by whom and when, or a stored value the code no longer accepts. */
function SettingState({ setting }: { setting: KnownSetting }) {
  const { t } = useTranslation();
  if (setting.storedValueIgnored) {
    return (
      <Badge color="red" variant="light">
        {t('settings.storedValueIgnored')}
      </Badge>
    );
  }
  if (!setting.overridden) return <Text c="dimmed">{t('settings.byDefault')}</Text>;
  return (
    <Stack gap={2}>
      <Badge color="blue" variant="light">
        {t('settings.overridden')}
      </Badge>
      {setting.updatedAt !== null && (
        <Text size="xs" c="dimmed">
          {setting.updatedBy === null
            ? formatDateTime(setting.updatedAt)
            : t('settings.changedBy', {
                date: formatDateTime(setting.updatedAt),
                name: setting.updatedBy,
              })}
        </Text>
      )}
    </Stack>
  );
}

/** The «Настройки» section: the settings by group, and the history of their changes. */
export function SettingsPage() {
  const { t } = useTranslation();
  const settings = useSettings();
  const reset = useResetSetting();
  const [editing, setEditing] = useState<KnownSetting>();

  // Only a list that never loaded blocks the page: a failed background refresh keeps it.
  if (settings.data === undefined && !settings.isError) {
    return (
      <Center py="xl">
        <Loader aria-label={t('app.loading')} />
      </Center>
    );
  }
  if (settings.data === undefined) {
    return (
      <Stack align="flex-start">
        <Alert color="red" role="alert">
          {errorMessage(settings.error, t)}
        </Alert>
        <Button onClick={() => void settings.refetch()}>{t('errors.retry')}</Button>
      </Stack>
    );
  }
  const known = settings.data.filter(isKnown);

  return (
    <Stack>
      <Stack gap={4}>
        <Title order={2}>{t('settings.title')}</Title>
        <Text c="dimmed">{t('settings.intro')}</Text>
      </Stack>
      {reset.error && (
        <Alert color="red" role="alert" withCloseButton onClose={() => reset.reset()}>
          {settingsErrorMessage(reset.error, t)}
        </Alert>
      )}
      {SETTING_GROUPS.map((group) => (
        <Stack key={group} gap="xs">
          <Title order={3}>{groupLabel(group, t)}</Title>
          <Table.ScrollContainer minWidth={720}>
            <Table striped aria-label={groupLabel(group, t)}>
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>{t('settings.setting')}</Table.Th>
                  <Table.Th>{t('settings.value')}</Table.Th>
                  <Table.Th>{t('settings.default')}</Table.Th>
                  <Table.Th>{t('settings.state')}</Table.Th>
                  <Table.Th>{t('settings.actions')}</Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {known
                  .filter((setting) => setting.group === group)
                  .map((setting) => (
                    <Table.Tr key={setting.key}>
                      <Table.Td>
                        <Text>{settingLabel(setting.key, t)}</Text>
                        <Text size="xs" c="dimmed">
                          {settingHint(setting.key, t)}
                        </Text>
                      </Table.Td>
                      <Table.Td>{formatSettingValue(setting.input, setting.value, t)}</Table.Td>
                      <Table.Td>{formatSettingValue(setting.input, setting.default, t)}</Table.Td>
                      <Table.Td>
                        <SettingState setting={setting} />
                      </Table.Td>
                      <Table.Td>
                        <Group gap={4} wrap="nowrap">
                          {isEditable(setting.input) ? (
                            <Button size="xs" variant="subtle" onClick={() => setEditing(setting)}>
                              {t('settings.edit.open')}
                            </Button>
                          ) : (
                            <Text size="xs" c="dimmed">
                              {t('settings.edit.later')}
                            </Text>
                          )}
                          {(setting.overridden || setting.storedValueIgnored) && (
                            <Button
                              size="xs"
                              variant="subtle"
                              color="red"
                              loading={reset.isPending && reset.variables === setting.key}
                              onClick={() => reset.mutate(setting.key)}
                            >
                              {t('settings.reset')}
                            </Button>
                          )}
                        </Group>
                      </Table.Td>
                    </Table.Tr>
                  ))}
              </Table.Tbody>
            </Table>
          </Table.ScrollContainer>
        </Stack>
      ))}
      <SettingsHistory />
      {editing && (
        <EditSettingDialog
          key={editing.key}
          setting={editing}
          onClose={() => setEditing(undefined)}
        />
      )}
    </Stack>
  );
}
```

Замените содержимое `apps/admin/src/i18n/ru.ts` целиком на:

```ts
/**
 * Every text of the interface. A second language is a second file with the same keys
 * (`satisfies Messages` keeps them in step).
 */
export const ru = {
  app: {
    name: 'Amin',
    loading: 'Загрузка…',
    // A section loaded on demand that failed (layout/section-boundary.tsx).
    updated: 'Админка обновилась — обновите страницу.',
    sectionFailed:
      'Раздел не открылся из-за ошибки. Обновите страницу; если не поможет, сообщите разработчику.',
    reload: 'Обновить страницу',
  },
  login: {
    title: 'Вход в админку',
    email: 'Почта',
    password: 'Пароль',
    submit: 'Войти',
    invalidEmail: 'Введите адрес почты',
    passwordRequired: 'Введите пароль',
    passwordTooLong: 'Не длиннее {{max}} символов',
    invalidCredentials: 'Неверная почта или пароль',
    tooManyAttempts: 'Слишком много неудачных попыток. Попробуйте через {{minutes}} мин.',
  },
  changePassword: {
    title: 'Смена пароля',
    required: 'Пароль выдан администратором. Задайте свой, чтобы продолжить.',
    current: 'Текущий пароль',
    currentRequired: 'Введите текущий пароль',
    new: 'Новый пароль',
    confirm: 'Новый пароль ещё раз',
    hint: 'От {{min}} до {{max}} символов',
    submit: 'Сменить пароль',
    tooShort: 'Не короче {{min}} символов',
    tooLong: 'Не длиннее {{max}} символов',
    mismatch: 'Пароли не совпадают',
    invalidCurrent: 'Текущий пароль неверен',
    unchanged: 'Новый пароль совпадает с текущим',
    done: 'Пароль изменён. Остальные сеансы завершены.',
  },
  layout: {
    home: 'Главная',
    conversations: 'Диалоги',
    search: 'Поиск туров',
    changePassword: 'Сменить пароль',
    managers: 'Менеджеры',
    suppliers: 'Поставщики',
    settings: 'Настройки',
    channels: 'Каналы',
    logout: 'Выйти',
    logoutFailed: 'Не удалось выйти: сеанс ещё открыт. Повторите попытку.',
    menu: 'Меню',
  },
  roles: {
    manager: 'Менеджер',
    admin: 'Администратор',
  },
  home: {
    greeting: 'Здравствуйте, {{name}}',
  },
  // The «Ошибки» section, its menu entry included.
  errorLog: {
    menu: 'Ошибки',
    title: 'Ошибки',
    intro:
      'Сбои запросов к поставщикам за последние 30 дней, задачи, которые не выполнились, и сообщения клиентам, которые не ушли. Сбои инструментов AI появятся здесь вместе с ними.',
    tabs: {
      suppliers: 'Поставщики',
      jobs: 'Задачи',
      deliveries: 'Доставка',
    },
    // The failures of message delivery (stage 3, part 6).
    deliveries: {
      intro:
        'Сообщения клиентам, которые не ушли: канал отказал, повторы кончились, исход отправки неизвестен или номер убран из списка разрешённых. Текст сообщения — в диалоге.',
      empty: 'Сбоев доставки нет.',
      table: 'Сбои доставки сообщений',
      when: 'Когда',
      conversation: 'Диалог',
      author: 'Кто писал',
      reason: 'Причина',
      noReason: 'причина не записана',
      more: 'Показать ещё',
    },
    // One entry per supplier error code (SUPPLIER_ERROR_KINDS of @amin/contracts), for wherever a
    // supplier's failure is shown (the «Поставщики» section too). A test checks every code.
    codes: {
      auth: {
        label: 'Нет доступа',
        hint: 'Поставщик не принял наш токен: токен неверен или IP сервера не в списке разрешённых. Нужно обратиться к поставщику.',
      },
      timeout: {
        label: 'Нет ответа вовремя',
        hint: 'Поставщик не ответил за время из «Настроек». Обычно проходит само; если повторяется часто — увеличьте это время.',
      },
      bad_request: {
        label: 'Неверный запрос',
        hint: 'Поставщик отклонил параметры запроса. Скорее всего, ошибка на нашей стороне — сообщите разработчику.',
      },
      narrow_range: {
        label: 'Слишком широкий диапазон',
        hint: 'Поставщик не ищет по такому широкому диапазону дат или ночей. Поиск сам сужает его один раз.',
      },
      no_results: {
        label: 'Ничего не найдено',
        hint: 'У поставщика нет туров по запросу. Это не сбой.',
      },
      unavailable: {
        label: 'Поставщик недоступен',
        hint: 'Сервер поставщика не отвечает или отвечает ошибкой. Обычно проходит само.',
      },
      unknown: {
        label: 'Непонятный ответ',
        hint: 'Ответ, который мы не смогли разобрать: неизвестная ошибка, другой формат или слишком большой ответ. Сообщите разработчику.',
      },
    },
    suppliers: {
      lastDay: 'За сутки: {{value}}',
      latest: 'Последний сбой: {{label}}, {{date}}',
      none: 'Сбоев нет',
      filterSupplier: 'Поставщик',
      filterCode: 'Что случилось',
      all: 'Все',
      when: 'Когда',
      supplier: 'Поставщик',
      action: 'Запрос',
      code: 'Что случилось',
      detail: 'Пояснение',
      duration: 'Длился',
      seconds: '{{value}} с',
      samoCode: 'ошибка поставщика {{code}}',
      httpStatus: 'HTTP {{status}}',
      table: 'Сбои запросов к поставщикам',
      empty: 'Сбоев нет.',
      more: 'Показать ещё',
    },
    jobs: {
      intro:
        'Задачи, которые не выполнились и после повторов. Когда причина устранена, задачу можно перезапустить: она встанет в свою очередь заново. Задача, которую никто не тронул, удаляется через год.',
      filterQueue: 'Очередь',
      all: 'Все',
      option: '{{label}} ({{number}})',
      when: 'Когда',
      job: 'Задача',
      error: 'Ошибка',
      data: 'Данные',
      attempts: 'Попыток',
      actions: 'Действия',
      hidden: 'скрыто',
      moreFields: 'и ещё {{value}}',
      noData: '—',
      noSource: 'Неизвестная очередь',
      noError: 'Без описания',
      conflict:
        'Не перезапущена: такая задача уже в очереди. Без нового перезапуска удалится через 7 дней',
      table: 'Задачи, которые не выполнились',
      empty: 'Таких задач нет.',
      more: 'Показать ещё',
      cancel: 'Отмена',
      // By queue (APP_QUEUES of the API); a queue without a name here shows as it is.
      queues: {
        cleanup: 'Очистка старых данных',
        catalogSync: 'Обновление каталога поставщика',
        catalogSyncAll: 'Ежедневное обновление каталогов',
      },
      redrive: {
        open: 'Перезапустить',
        title: 'Перезапустить задачу',
        message:
          'Задача «{{job}}» встанет в свою очередь заново и выполнится с начала. Перезапускайте, когда причина сбоя устранена.',
        submit: 'Перезапустить',
      },
      remove: {
        open: 'Удалить',
        title: 'Удалить задачу',
        message: 'Задача «{{job}}» будет удалена и больше не выполнится. Вернуть её нельзя.',
        submit: 'Удалить',
      },
      outcomes: {
        redriven: 'Задача перезапущена: она снова в своей очереди.',
        conflict:
          'Не перезапущена: такая задача уже стоит в очереди. Дождитесь её или удалите эту.',
        unroutable: 'Не перезапущена: её очереди больше нет. Задачу можно только удалить.',
        gone: 'Этой задачи уже нет: её перезапустили или удалили.',
        deleted: 'Задача удалена.',
        alreadyDeleted: 'Этой задачи уже нет: её перезапустили или удалили.',
      },
    },
  },
  managers: {
    title: 'Менеджеры',
    name: 'Имя',
    email: 'Почта',
    role: 'Роль',
    status: 'Состояние',
    createdAt: 'Создан',
    you: '(вы)',
    active: 'Работает',
    inactive: 'Отключён',
    mustChangePassword: 'Ждёт смены пароля',
    actions: 'Действия',
    cancel: 'Отмена',
    form: {
      invalidEmail: 'Введите адрес почты',
      nameRequired: 'Введите имя (до {{max}} символов)',
    },
    create: {
      open: 'Добавить менеджера',
      title: 'Новый менеджер',
      submit: 'Добавить',
    },
    edit: {
      open: 'Изменить',
      title: 'Изменить учётную запись',
      submit: 'Сохранить',
      ownRole: 'Свою роль изменить нельзя',
    },
    switchOff: {
      open: 'Отключить',
      title: 'Отключить учётную запись',
      message:
        'Учётная запись «{{name}}» будет отключена: войти с ней нельзя, все её сеансы завершатся сразу. Включить её можно в любой момент.',
      submit: 'Отключить',
    },
    switchOn: 'Включить',
    reset: {
      open: 'Сбросить пароль',
      title: 'Сбросить пароль',
      message:
        'Для «{{name}}» будет выдан новый пароль: текущий перестанет действовать, все сеансы завершатся, при входе нужно будет задать свой.',
      submit: 'Выдать новый пароль',
    },
    issued: {
      title: 'Пароль выдан',
      intro: 'Пароль для «{{name}}»:',
      password: 'Выданный пароль',
      copy: 'Скопировать',
      copied: 'Скопировано',
      once: 'Пароль показывается один раз. Передайте его менеджеру: при первом входе он задаст свой.',
      done: 'Готово',
    },
    errors: {
      emailTaken: 'Эта почта уже занята',
      notFound: 'Учётная запись не найдена: возможно, её уже изменили. Обновите страницу.',
      ownAccess: 'Свою роль изменить и себя отключить нельзя',
      ownPassword: 'Свой пароль меняйте в разделе «Сменить пароль»',
    },
  },
  settings: {
    title: 'Настройки',
    intro: 'Изменение применяется без перезапуска: везде — не позже чем через минуту.',
    groups: {
      ai: 'AI',
      pace: 'Темп ответа',
      search: 'Поиск',
      business: 'Бизнес',
      whatsapp: 'WhatsApp',
      watchdog: 'Сторож и сверка',
    },
    // One entry per setting of SETTINGS (@amin/contracts), by its key: `search.cacheMinutes` is
    // `items.search.cacheMinutes`. A test checks that every setting has its label and hint.
    items: {
      ai: {
        enabled: {
          label: 'AI отвечает клиентам',
          hint: 'Включённый AI отвечает на сообщения номеров из списка разрешённых в диалогах, которые ведёт AI. Выключен до живой проверки этапа 4: включается, когда на сервере есть ключ OpenAI.',
        },
        model: {
          label: 'Модель',
          hint: 'Модель OpenAI для каждого запроса. gpt-6-luna — основная и самая дешёвая; gpt-6.1-sol примерно в 20 раз дороже и нужна только для сравнения на тестовых диалогах.',
        },
        effort: {
          label: 'Уровень рассуждения',
          hint: 'Сколько модель думает перед ответом. Токены рассуждения оплачиваются как ответ: выше уровень — дороже и дольше. Если модель не поддерживает выбранный уровень, берётся ближайший более высокий.',
        },
        maxToolSteps: {
          label: 'Шагов за ход',
          hint: 'Сколько запросов к модели делает один ход: на каждом шаге модель может вызвать инструмент (поиск, заявку). На последнем шаге инструменты не вызываются — модель отвечает.',
        },
        contextMessages: {
          label: 'Сообщений в контексте',
          hint: 'Сколько последних сообщений диалога читает модель. Больше — дороже каждый ход.',
        },
        dailyBudgetUsd: {
          label: 'Дневной предел расхода',
          hint: 'Сколько долларов AI может потратить за сутки по ценам моделей. Когда предел исчерпан, AI не отвечает до следующих суток, диалоги ждут менеджера, администратор получает оповещение.',
        },
      },
      pace: {
        silenceSeconds: {
          label: 'Ожидание тишины',
          hint: 'Ход AI начинается, когда клиент столько секунд ничего не пишет. Несколько сообщений подряд получают один ответ.',
        },
        seriesMaxSeconds: {
          label: 'Предел ожидания серии',
          hint: 'Дольше этого от первого сообщения серии AI не ждёт: если клиент всё пишет и пишет, ход начинается всё равно.',
        },
        maxRestarts: {
          label: 'Повторов хода подряд',
          hint: 'Если клиент пишет, пока AI готовит ответ, ход начинается заново со всеми сообщениями — не больше стольких раз подряд, затем ответ уходит как есть.',
        },
      },
      search: {
        supplierTimeoutSeconds: {
          label: 'Время на запрос к поставщику',
          hint: 'Сколько ждать ответа поставщика, считая очередь к нему. Запрос дольше считается неудачным.',
        },
        supplierConcurrency: {
          label: 'Одновременных запросов к поставщику',
          hint: 'Сколько запросов к одному поставщику идут одновременно в каждом процессе (сайт и фоновые задачи — отдельно). Остальные ждут очереди.',
        },
        supplierMaxResponseMebibytes: {
          label: 'Предел размера ответа поставщика',
          hint: 'Ответ больше этого не дочитывается, и запрос считается неудачным.',
        },
        maxRequestsPerSearch: {
          label: 'Запросов к поставщикам на один поиск',
          hint: 'Широкий диапазон дат делится на окна; запросов у всех поставщиков вместе — не больше этого числа.',
        },
        cacheMinutes: {
          label: 'Срок кеша поиска',
          hint: 'Сколько повтор того же поиска получает готовый результат без запросов к поставщикам. 0 — кеш не используется.',
        },
        offersForAi: {
          label: 'Предложений для AI',
          hint: 'Сколько лучших предложений поиска получает AI.',
        },
      },
      business: {
        kgsRates: {
          label: 'Курс сома',
          hint: 'Сколько сомов за единицу валюты поставщика. По нему считается справочная цена в сомах; у валюты без курса цены в сомах нет.',
        },
        workHours: {
          label: 'Часы работы менеджеров',
          hint: 'Дни и часы по времени Бишкека. По ним AI говорит клиенту после заявки, когда ответит менеджер.',
        },
        replyPromise: {
          label: 'Срок ответа после заявки',
          hint: 'Что AI говорит клиенту о сроке ответа менеджера после заявки: в часы работы и в нерабочее время.',
        },
      },
      whatsapp: {
        allowedNumbers: {
          label: 'Разрешённые номера',
          hint: 'Только с этими номерами WhatsApp платформа ведёт переписку. Сообщения других чатов, групп, статусов и каналов отбрасываются при получении: не сохраняются, не попадают в очередь и остаются без ответа. Пустой список — не обрабатывается ни один чат.',
        },
        maxReplyAgeMinutes: {
          label: 'Возраст сообщения без ответа AI',
          hint: 'Сообщение клиента старше этого (пришло с опозданием или найдено сверкой после сбоя) AI не отвечает: диалог помечается для менеджера.',
        },
        sendsPerMinute: {
          label: 'Исходящих в минуту',
          hint: 'Сколько сообщений номер отправляет за минуту всем клиентам вместе. Остальные ждут своей очереди и уходят позже.',
        },
        sendsPerContactHour: {
          label: 'Сообщений клиенту в час',
          hint: 'Сколько сообщений уходит одному клиенту за час. WAHA советует не больше 4 в час тем, кто ответил; меньшее значение замедлит переписку.',
        },
        pauseSeconds: {
          label: 'Пауза между сообщениями',
          hint: 'Не меньше этого времени между двумя исходящими одного диалога.',
        },
        pauseJitterSeconds: {
          label: 'Случайная добавка к паузе',
          hint: 'До стольких секунд случайно добавляется к паузе, чтобы ответы не шли с одинаковым интервалом.',
        },
        typingMinSeconds: {
          label: 'Минимум «печатает»',
          hint: 'Сколько клиент видит «печатает…» перед коротким ответом. Длинный ответ «печатается» дольше, до предела ниже.',
        },
        typingMaxSeconds: {
          label: 'Предел «печатает»',
          hint: 'Дольше этого «печатает…» не показывается. 0 — ответы уходят сразу, без «печатает…».',
        },
      },
      watchdog: {
        silenceMinutes: {
          label: 'Порог тишины канала',
          hint: 'Если столько минут не приходит ни одного события разрешённых чатов, сторож перезапускает сессию WhatsApp. 0 — не перезапускать из-за тишины (с тестовыми номерами тишина — обычное дело). Меньше 60 минут не ставьте: перезапуск — лишний риск для номера.',
        },
        reconcileMinutes: {
          label: 'Период сверки',
          hint: 'Как часто сверка запрашивает у WAHA последние сообщения разрешённых чатов и добавляет пропущенные.',
        },
        sendFailuresBeforeRestart: {
          label: 'Сбоев отправки до перезапуска',
          hint: 'Сколько отправок подряд должны не пройти, чтобы сторож перезапустил сессию. При ограничениях WhatsApp (463, 475) сессия не перезапускается.',
        },
      },
    },
    units: {
      seconds: '{{value}} с',
      minutes: '{{value}} мин',
      mebibytes: '{{value}} МиБ',
      count: '{{value}}',
      dollars: '{{value}} $',
    },
    setting: 'Настройка',
    value: 'Значение',
    default: 'По умолчанию',
    state: 'Состояние',
    actions: 'Действия',
    byDefault: 'Как по умолчанию',
    overridden: 'Изменена',
    changedBy: '{{date}}, {{name}}',
    storedValueIgnored: 'Сохранённое значение не подходит — действует значение по умолчанию',
    noRates: 'не задан',
    noNumbers: 'нет — ни один чат не обрабатывается',
    switchOn: 'включено',
    switchOff: 'выключено',
    reset: 'Сбросить',
    edit: {
      open: 'Изменить',
      later: 'Поле для изменения появится позже',
      submit: 'Сохранить',
      cancel: 'Отмена',
      integerRange: 'Целое число от {{min}} до {{max}}',
      integerInvalid: 'Введите целое число от {{min}} до {{max}}',
      ratesHint: 'Сомов за единицу валюты. Пустое поле — курса нет.',
      rateLabel: '{{currency}}',
      rateInvalid: 'Число от {{min}} до {{max}}, не больше {{digits}} знаков после запятой',
      phonesLabel: 'Номера, по одному в строке',
      phonesHint:
        'В международном формате, с кодом страны: +996 555 123 456. Пробелы, скобки и дефисы можно оставить; повтор номера убирается. Пустое поле — ни одного номера.',
      phonesInvalid:
        'Строка {{line}}: «{{text}}» — не номер в международном формате (+996 555 123 456)',
      phonesTooMany: 'Не больше {{max}} номеров',
    },
    history: {
      title: 'Журнал изменений',
      when: 'Когда',
      setting: 'Настройка',
      from: 'Было',
      to: 'Стало',
      who: 'Кто',
      noManager: '—',
      default: 'по умолчанию',
      empty: 'Изменений ещё не было.',
      more: 'Показать ещё',
    },
    errors: {
      notFound: 'Такой настройки нет: возможно, админка устарела. Обновите страницу.',
      invalid: 'Сервер не принял значение. Обновите страницу и проверьте его.',
    },
  },
  search: {
    title: 'Поиск туров',
    intro:
      'Поиск спрашивает всех включённых поставщиков сразу и может занять до 30 секунд. Цена — в валюте поставщика, в сомах — справочно, по курсу из настроек.',
    form: {
      departure: 'Город вылета',
      country: 'Страна',
      resorts: 'Курорты',
      anyResort: 'Любой',
      checkInFrom: 'Вылет с',
      checkInTo: 'Вылет по',
      nightsFrom: 'Ночей от',
      nightsTo: 'Ночей до',
      adults: 'Взрослых',
      children: 'Детей',
      childAge: 'Возраст ребёнка {{number}}',
      meals: 'Питание',
      anyMeal: 'Любое',
      stars: 'Звёзды',
      star: '{{value}}★',
      budget: 'Бюджет, не дороже',
      budgetCurrency: 'Валюта бюджета',
      submit: 'Искать',
      searching: 'Ищем у поставщиков…',
    },
    invalid: {
      departure: 'Выберите город вылета',
      country: 'Выберите страну',
      checkIn: 'Даты вылета: первая не позже последней, не больше 31 дня',
      checkInPassed: 'Первая дата вылета уже прошла',
      checkInTooFar: 'Первая дата вылета — не дальше чем через 18 месяцев',
      nights: 'Ночей от 1 до 30, «от» не больше «до»',
      adults: 'Взрослых от 1 до 9',
      children: 'Не больше трёх детей от 0 до 17 лет',
      budget: 'Бюджет — число больше нуля',
      other: 'Проверьте поля формы',
    },
    unavailable: {
      no_suppliers:
        'Искать сейчас не у кого: нет поставщика, который включён и настроен (раздел «Поставщики»).',
      no_catalog:
        'Каталоги поставщиков ещё не загружены: поиск заработает после первого обновления каталога.',
    },
    unknown: {
      departure: 'Такого города вылета у поставщиков нет: {{values}}.',
      country: 'Из этого города не продают: {{values}}.',
      resorts: 'Таких курортов в этой стране нет: {{values}}.',
      meals: 'Такого питания нет: {{values}}.',
      options: 'Есть: {{options}}',
      more: '{{options}} и ещё {{count}}',
    },
    results: {
      title: 'Предложения',
      found: 'Найдено предложений: {{value}}',
      empty: 'Ничего не найдено. Попробуйте другие даты, ночи или условия.',
      cached: 'Тот же запрос недавно уже искали: показан результат от {{date}}.',
      partial: 'Результат может быть неполным: не все поставщики ответили полностью.',
      hotel: 'Отель',
      resort: 'Курорт',
      room: 'Номер и питание',
      dates: 'Вылет',
      nights: '{{value}} ноч.',
      price: 'Цена',
      priceKgs: '≈ {{value}} сом',
      noKgs: 'нет курса',
      places: 'Места',
      supplier: 'Поставщик',
      recheck: 'Перепроверка',
      noStars: 'без звёзд',
      hotelPlaces: 'Отель: {{value}}',
      flightThere: 'Туда: {{value}}',
      flightBack: 'Обратно: {{value}}',
      instant: 'Мгновенное подтверждение',
    },
    // Places left (OFFER_AVAILABILITY, @amin/contracts).
    availability: {
      yes: 'есть',
      few: 'мало',
      request: 'под запрос',
      no: 'нет',
      unknown: 'неизвестно',
    },
    suppliers: {
      ok: '{{name}}: ответил, предложений: {{offers}}',
      partial: '{{name}}: ответил не полностью ({{reason}}), предложений: {{offers}}',
      partialNoReason: '{{name}}: ответил не полностью, предложений: {{offers}}',
      failed: '{{name}}: не ответил ({{reason}})',
      failedNoReason: '{{name}}: не ответил',
      notSearched: '{{name}}: не спрошен ({{reason}})',
      notSearchedNoReason: '{{name}}: не спрошен',
      narrowed: 'диапазон слишком широкий, искали в его части',
      busy: 'занято нашими запросами',
      busyFailed:
        '{{name}}: не спрошен вовремя — занято нашими запросами (другие поиски в это же время). Повторите поиск.',
    },
    // Why a supplier was not asked (SEARCH_SKIP_REASONS, @amin/contracts).
    skipReasons: {
      resorts: 'у него нет этих курортов',
      meals: 'у него нет такого питания',
      request_cap: 'не хватило предела запросов на поиск',
    },
    // A supplier's failure (SUPPLIER_ERROR_KINDS, @amin/contracts).
    errorKinds: {
      auth: 'не пускает нас',
      timeout: 'не успел ответить',
      bad_request: 'отклонил запрос',
      narrow_range: 'диапазон слишком широкий',
      no_results: 'нет результатов',
      unavailable: 'недоступен',
      unknown: 'непонятный ответ',
    },
    recheck: {
      open: 'Перепроверить цену',
      same: 'Цена та же: {{price}}',
      changed: 'Цена изменилась: {{price}}',
      unavailable: 'Предложение больше недоступно',
      unconfirmed: 'Не удалось проверить (поставщик: {{reason}})',
      unconfirmedOff: 'Не удалось проверить: поставщик отключён или не настроен',
    },
    errors: {
      offerNotFound: 'Предложение не найдено: результаты поиска хранятся 30 дней. Повторите поиск.',
      searchNotFound: 'Поиск не найден: результаты хранятся 30 дней. Повторите поиск.',
    },
  },
  suppliers: {
    title: 'Поставщики',
    intro:
      'Отключённого поставщика поиск не спрашивает, его каталог сохраняется. Каталог обновляется сам раз в сутки, ночью.',
    unusedEnv:
      'Заданы переменные {{variables}}, но поставщика с таким номером нет: они не используются. Новый поставщик добавляется в коде.',
    supplier: 'Поставщик',
    connection: 'Подключение',
    catalog: 'Каталог',
    commission: 'Комиссия',
    actions: 'Действия',
    configured: 'Настроен',
    notConfigured: 'Не настроен',
    notConfiguredHint:
      'Не заданы переменные SUPPLIER_{{index}}_BASE_URL и SUPPLIER_{{index}}_API_TOKEN',
    enabled: 'Включён',
    disabled: 'Отключён',
    switchOff: 'Отключить',
    switchOn: 'Включить',
    noCommission: 'не задана',
    percent: '{{value}} %',
    state: {
      working: 'Работает',
      broken: 'Не работает',
      failed: 'Сбой обновления',
      empty: 'Каталог не загружен',
    },
    // How the last catalog sync ended, by `outcome` (CATALOG_SYNC_OUTCOMES, @amin/contracts).
    outcomes: {
      ok: 'Обновлён',
      auth: 'Поставщик не пускает: не принят токен или IP сервера',
      timeout: 'Поставщик не ответил вовремя',
      bad_request: 'Поставщик отклонил запрос',
      narrow_range: 'Поставщик отклонил запрос как слишком широкий',
      no_results: 'Поставщик прислал пустой ответ',
      unavailable: 'Поставщик недоступен',
      unknown: 'Ответ поставщика не удалось разобрать',
      internal: 'Сбой на нашей стороне, подробности — в журнале worker',
      interrupted: 'Обновление прервано (перезапуск или превышение срока)',
    },
    neverSynced: 'Ещё не обновлялся',
    lastSuccess: 'Обновлён {{date}}',
    lastAttempt: 'Последняя попытка {{date}}',
    details: 'Подробности: {{error}}',
    counts:
      'Городов вылета: {{departures}} · стран: {{countries}} · курортов: {{resorts}} · питания: {{meals}} · отелей: {{hotels}}',
    skipped:
      'Не прочитано строк ответа и пропущено — курортов: {{resorts}}, питания: {{meals}}, отелей: {{hotels}}',
    heldAll:
      'Поставщик прислал намного меньше прежнего: каталог оставлен как был. Если повторится при следующем обновлении, изменения примутся.',
    // Countries and cities by the supplier's own ids: the catalog keeps no names for held rows.
    heldCountries:
      'Оставлены активными, хотя поставщик перестал их присылать, — отелей: {{hotels}}, курортов: {{resorts}}; страны (номера у поставщика): {{ids}}. Если повторится, изменения примутся.',
    heldDepartures:
      'Оставлены активными, хотя поставщик перестал их присылать, — направлений: {{routes}}; города вылета (номера у поставщика): {{ids}}. Если повторится, изменения примутся.',
    moreIds: '{{ids}} и ещё {{more}}',
    sync: {
      open: 'Обновить каталог',
      queued: 'В очереди с {{date}}',
      running: 'Обновляется (запрошено {{date}})',
      waitingRetry: 'Попытка не удалась, следующая — {{date}}',
      done: 'Обновление каталога «{{name}}» поставлено в очередь.',
      alreadyQueued: 'Обновление каталога «{{name}}» уже в очереди.',
      alreadyRunning: 'Каталог «{{name}}» уже обновляется.',
      alreadyWaiting:
        'Обновление каталога «{{name}}» уже идёт: попытка не удалась, следующая — {{date}}.',
    },
    edit: {
      title: 'Комиссия: {{name}}',
      label: 'Комиссия, %',
      hint: 'От 0 до 100, не больше двух знаков после запятой. Пустое поле — комиссия не задана.',
      invalid: 'Число от 0 до 100, не больше двух знаков после запятой',
      open: 'Изменить комиссию',
      submit: 'Сохранить',
      cancel: 'Отмена',
    },
    errors: {
      notFound: 'Поставщик не найден: возможно, админка устарела. Обновите страницу.',
      notConfigured:
        'У поставщика не заданы адрес и токен: обновлять каталог не с кем. Их задают на сервере.',
      invalid: 'Сервер не принял значение. Обновите страницу и проверьте его.',
    },
  },
  // The alerts of the channels above every page (ALERT_KINDS, @amin/contracts).
  alerts: {
    // By the kind of the alert (ALERT_KINDS, @amin/contracts).
    titles: {
      waha_unavailable: 'WhatsApp не работает',
      session_down: 'WhatsApp не работает',
      session_unpaired: 'WhatsApp не подключён',
      restricted: 'WhatsApp ограничил номер',
      restarted: 'Сессия WhatsApp перезапущена',
      watchdog_silent: 'Сторож каналов молчит',
    },
    kinds: {
      waha_unavailable:
        'Шлюз WAHA не отвечает: сообщения не принимаются и не отправляются. Отвечайте клиентам с телефона.',
      session_down:
        'Сессия WhatsApp остановлена или не запускается: сообщения не принимаются и не отправляются. Отвечайте клиентам с телефона.',
      session_unpaired:
        'Номер отвязан от платформы: нужен новый QR-код в разделе «Каналы». До тех пор отвечайте клиентам с телефона.',
      restricted:
        'WhatsApp временно не даёт писать новым контактам (ошибки 463, 475). Ответы новым клиентам ждут снятия ограничения; сессия не перезапускается.',
      restarted:
        'Сторож перезапустил сессию. Если ответы не уходят, отвечайте клиентам с телефона.',
      watchdog_silent:
        'Фоновые задачи давно не проверяли WhatsApp: состояние канала может быть неизвестно. Сообщите администратору.',
    },
    reasons: {
      session: 'Причина: сессия остановилась.',
      send_failures: 'Причина: несколько отправок подряд не прошли.',
      silence: 'Причина: долго не было событий.',
    },
    until: 'Снимется {{date}}.',
    untilUnknown: 'Время снятия пока неизвестно.',
    since: 'С {{date}}',
    held: 'Исходящих ждут канала: {{count}}. Они уйдут, когда WhatsApp снова примет их.',
    openChannels: 'Открыть «Каналы»',
  },
  // The «Диалоги» section (stage 3, part 6).
  conversations: {
    title: 'Диалоги',
    intro:
      'Переписка с клиентами в WhatsApp — только с номерами из списка «Разрешённые номера». Список и переписка обновляются сами.',
    filter: 'Какие диалоги показать',
    // By the list (CONVERSATION_FILTERS, @amin/contracts).
    filters: {
      open: 'Открытые',
      mine: 'Мои',
      attention: 'Ждут менеджера',
      closed: 'Закрытые',
    },
    empty: {
      open: 'Открытых диалогов нет.',
      mine: 'У вас нет открытых диалогов. Возьмите диалог себе или ответьте клиенту.',
      attention: 'Ни один диалог не ждёт менеджера.',
      closed: 'Закрытых диалогов нет.',
    },
    more: 'Показать ещё',
    // «Обновить» (stage 3, part 4c): counts only.
    refresh: {
      button: 'Обновить',
      one: 'Обновить диалог',
      all: 'Обновить все диалоги',
      done: 'Добавлено сообщений: {{messages}}, файлов загружено: {{files}}',
      partly: 'Не получилось шагов: {{failed}} — попробуйте позже',
      failed: 'Обновить не удалось — попробуйте ещё раз',
      notListed: 'Номера клиента нет в списке разрешённых: обновить нельзя.',
      notConfigured: 'WhatsApp не настроен на сервере: обновить нельзя.',
    },
    noName: 'Без имени',
    unread: 'Непрочитанных: {{count}}',
    modes: {
      ai: 'Отвечает AI',
      human: 'Отвечает менеджер',
    },
    statuses: {
      open: 'Открыт',
      closed: 'Закрыт',
    },
    // By the mark of a conversation (CONVERSATION_ATTENTIONS, @amin/contracts).
    attention: {
      late_message: 'Ждёт менеджера',
    },
    assigned: 'Ведёт: {{name}}',
    notListed: 'Номер не в списке',
    // The customer's WhatsApp profile (stage 3, live fixes): kept for the listed numbers only.
    customer: {
      avatar: 'Фото профиля',
      whatsappName: 'Имя в WhatsApp: {{name}}',
    },
    preview: {
      deleted: 'Сообщение удалено клиентом',
      by: {
        ai: 'AI: ',
        manager: 'Менеджер: ',
        system: 'Система: ',
      },
      // A message without text, by its kind (MESSAGE_TYPES, @amin/contracts).
      types: {
        text: 'Сообщение',
        image: 'Фото',
        audio: 'Голосовое сообщение',
        video: 'Видео',
        document: 'Документ',
        other: 'Вложение',
      },
    },
    authors: {
      customer: 'Клиент',
      ai: 'AI',
      phone: 'Менеджер с телефона',
      system: 'Система',
    },
    notifications: {
      enable: 'Включить уведомления',
      granted: 'Уведомления браузера включены',
      denied: 'Уведомления запрещены в настройках браузера',
    },
    files: {
      pending: 'Файл загружается…',
      failed: 'Файл не получен',
      image: 'Фото клиента',
      audio: 'Голосовое сообщение',
      download: 'Скачать: {{name}}',
      file: 'файл',
    },
    message: {
      label: '{{author}}, {{date}}',
      held: 'Ждёт канала: уйдёт, когда WhatsApp снова примет сообщения.',
      reason: 'Причина: {{reason}}',
      // By the status of a message (MESSAGE_STATUSES, @amin/contracts).
      statuses: {
        received: 'Получено',
        queued: 'В очереди',
        sent: 'Отправлено',
        delivered: 'Доставлено',
        read: 'Прочитано',
        failed: 'Не отправлено.',
        cancelled: 'Отменено: диалог взял менеджер',
      },
      edited: 'изменено',
      deleted: 'удалено клиентом',
      history: 'Прежние версии: {{count}}',
      version: '{{date}}: {{text}}',
      noText: 'без текста',
      reaction: 'Реакция клиента: {{emoji}}',
      // A manager's own message, edited from the panel (WhatsApp lets it within 15 minutes).
      edit: 'Изменить',
      editLabel: 'Новый текст сообщения',
      save: 'Сохранить',
      cancel: 'Отмена',
      // A reply to this very message, quoted in WhatsApp.
      reply: 'Ответить',
    },
    // The message a message answers, shown above it.
    quote: {
      label: 'Ответ на сообщение: {{author}}',
      deleted: 'сообщение удалено клиентом',
      // By the author of the quoted message (MESSAGE_AUTHORS, @amin/contracts).
      authors: {
        customer: 'клиент',
        ai: 'AI',
        manager: 'менеджер',
        system: 'система',
      },
    },
    conversation: {
      back: '← Все диалоги',
      notFound: 'Такого диалога нет: возможно, ссылка устарела.',
      earlier: 'Показать ранние сообщения',
      empty: 'Сообщений пока нет.',
      log: 'Переписка',
      toLatest: 'К последним сообщениям',
      attention:
        'Сообщение клиента пришло с опозданием (его нашла сверка после сбоя), и AI на него не отвечает. Ответьте сами или верните диалог AI.',
      actions: {
        takeover: 'Взять себе',
        'return-to-ai': 'Вернуть AI',
        close: 'Закрыть диалог',
        read: 'Отметить прочитанным',
      },
    },
    reply: {
      label: 'Ответ клиенту',
      placeholder: 'Текст сообщения',
      submit: 'Отправить',
      hint: 'Enter — отправить, Shift+Enter — новая строка. Ответ уходит в темпе номера: сначала клиент видит «печатает…». Диалог переходит к вам — AI перестаёт отвечать, его неотправленные ответы отменяются.',
      empty: 'Введите текст сообщения',
      tooLong: 'Не длиннее {{max}} символов',
      notListed:
        'Номера клиента больше нет в списке «Разрешённые номера» — ответить из админки нельзя.',
      emoji: 'Смайлики',
      emojiList: 'Выберите смайлик',
      replyingTo: 'Ответ на сообщение ({{author}}): {{text}}',
      cancelReply: 'Не отвечать на это сообщение',
    },
    errors: {
      notListed: 'Номера клиента нет в списке разрешённых: ответ не отправлен.',
      channelNotConfigured: 'WhatsApp не настроен на сервере: ответ не отправлен.',
      notFound: 'Диалог не найден. Обновите список диалогов.',
      notEditable:
        'Это сообщение уже нельзя изменить: WhatsApp разрешает правку своих отправленных сообщений в течение 15 минут.',
      editFailed: 'WhatsApp не принял правку — попробуйте ещё раз.',
      replyTarget:
        'На это сообщение нельзя ответить цитатой: оно ещё не отправлено. Отправьте ответ без цитаты.',
    },
  },
  // The live updates of the panel and the notifications of the browser (stage 3, part 6).
  realtime: {
    offline: 'Нет связи: обновления придут, когда она вернётся',
    newMessage: {
      title: 'Новое сообщение клиента',
      body: 'Откройте раздел «Диалоги».',
    },
    alertBody: 'Откройте админку, чтобы узнать, что делать.',
  },
  // The «Каналы» section: the WhatsApp session (WAHA).
  channels: {
    title: 'Каналы',
    intro:
      'Платформа обрабатывает только чаты номеров из списка «Разрешённые номера» (Настройки → WhatsApp). Остальные чаты аккаунта отбрасываются при получении.',
    whatsapp: {
      title: 'WhatsApp',
      notConfigured:
        'WhatsApp не настроен на сервере: не заданы WAHA_URL, WAHA_API_KEY или WAHA_WEBHOOK_HMAC_KEY.',
      connectedAt: 'Номер подключён {{date}}',
      lostMessages:
        'За последние сутки не сохранено сообщений: {{count}}. Откройте «Диалоги» и нажмите «Обновить».',
    },
    // By the state of the session (WHATSAPP_SESSION_STATES, @amin/contracts).
    states: {
      none: 'Не подключён',
      unavailable: 'WAHA не отвечает',
      STOPPED: 'Остановлен',
      STARTING: 'Запускается',
      SCAN_QR_CODE: 'Ждёт QR-код',
      PASSKEY_REQUIRED: 'Ждёт ключ доступа',
      PASSKEY_CONFIRMATION_REQUIRED: 'Ждёт подтверждения ключа',
      WORKING: 'Работает',
      FAILED: 'Сбой',
    },
    hints: {
      none: 'Нажмите «Подключить», затем отсканируйте QR-код телефоном с нужным номером.',
      unavailable:
        'Шлюз WAHA не ответил. Проверьте контейнер waha на сервере; состояние обновится само.',
      STOPPED: 'Сессия остановлена: сообщения не принимаются и не отправляются.',
      STARTING: 'Сессия запускается, это занимает несколько секунд.',
      SCAN_QR_CODE: 'Отсканируйте QR-код в течение минуты, пока он действует.',
      PASSKEY_REQUIRED:
        'WhatsApp просит привязку по ключу доступа — платформа её не использует. Перезапустите сессию и привяжите номер по QR-коду.',
      PASSKEY_CONFIRMATION_REQUIRED:
        'WhatsApp просит подтвердить ключ доступа — платформа его не использует. Перезапустите сессию и привяжите номер по QR-коду.',
      WORKING: 'Номер привязан, сообщения разрешённых номеров принимаются.',
      FAILED:
        'Сессия не запустилась: QR-код не отсканировали вовремя или связь с WhatsApp прервалась. Нажмите «Подключить».',
    },
    qr: {
      howTo:
        'На телефоне: WhatsApp → «Связанные устройства» → «Привязка устройства», затем наведите камеру на код.',
      alt: 'QR-код для привязки WhatsApp',
      refresh: 'Код меняется примерно раз в 20 секунд, страница обновляет его сама.',
    },
    actions: {
      start: 'Подключить',
      restart: 'Перезапустить',
      unlink: 'Отвязать номер',
    },
    unlink: {
      title: 'Отвязать номер?',
      message:
        'Платформа перестанет принимать и отправлять сообщения WhatsApp, на телефоне устройство пропадёт из «Связанных устройств». Чтобы подключить номер снова, понадобится новый QR-код.',
      submit: 'Отвязать',
      cancel: 'Отмена',
    },
    errors: {
      notConfigured: 'WhatsApp не настроен на сервере. Обновите страницу.',
      unavailable: 'Шлюз WAHA не выполнил действие. Повторите попытку через минуту.',
      noQr: 'Сессия уже не ждёт QR-код. Обновите страницу.',
    },
  },
  errors: {
    generic: 'Что-то пошло не так. Повторите попытку.',
    network: 'Нет связи с сервером. Проверьте подключение и повторите.',
    tooManyAttempts: 'Слишком много попыток. Попробуйте через {{minutes}} мин.',
    crossSite: 'Запрос отклонён: откройте админку по её основному адресу.',
    serverUnavailable: 'Сервер сейчас не отвечает. Попробуйте ещё раз через минуту.',
    retry: 'Повторить',
    notFound: 'Такой страницы нет',
    forbidden: 'Нет доступа',
    forbiddenHint: 'Этот раздел доступен только администратору.',
    toHome: 'На главную',
  },
} as const;

type Widen<T> = { [K in keyof T]: T[K] extends string ? string : Widen<T[K]> };
/** The shape every language file must have. */
export type Messages = Widen<typeof ru>;
```

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `pnpm vitest run packages/contracts/src/settings.spec.ts apps/admin/src/settings/setting-text.spec.ts apps/admin/src/pages/settings-ai.spec.tsx apps/admin/src/pages/settings-page.spec.tsx`

Expected: PASS. `Test Files  4 passed (4)` и `Tests  134 passed (134)`.

- [ ] **Step 5: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Test Files  199 passed (199)` и `Tests  2444 passed (2444)`; в выводе сборки `settings-page-….js` — 11.24 kB (gzip 3.63 kB).

- [ ] **Step 6: Коммит**

```bash
git add packages/contracts/src/settings.ts apps/admin/src/settings/setting-text.ts apps/admin/src/settings/edit-setting-dialog.tsx apps/admin/src/pages/settings-page.tsx apps/admin/src/i18n/ru.ts packages/contracts/src/settings.spec.ts apps/admin/src/settings/setting-text.spec.ts apps/admin/src/pages/settings-ai.spec.tsx
git commit -m "feat(settings): the groups of the AI and of the pace, the hours of work and the reply promise" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Run: `git status --short`

Expected: пустой вывод.


### Task 4: Ключ `OPENAI_API_KEY` у worker и пакет `openai`

Ключ необязателен: без него процессы стартуют, AI не отвечает (часть 4 помечает диалоги для менеджера). Хранится как `Secret`; неверный ключ останавливает процесс с названием переменной, без значения. На сервере ключ получает только worker: строка в его секции Compose и `-e OPENAI_API_KEY` у пробного worker в `deploy.sh` — по имени, значение docker берёт из окружения скрипта (`.env`), в командную строку и файлы оно не попадает. Пакет `openai` ставится точной версией; вызывать его будет часть 2.

**Files:**
- Modify: `apps/api/src/config/config.ts` (весь файл), `deploy/compose.yaml` (весь файл), `deploy/deploy.sh` (весь файл), `deploy/env.example` (весь файл), `.env.example` (весь файл), `apps/api/package.json` и `pnpm-lock.yaml` (команда `pnpm add`)
- Test: `apps/api/src/config/ai-config.spec.ts` (новый); `config.spec.ts`, `channel-config.spec.ts` — без изменений, должны проходить

**Interfaces:**
- Produces: `AppConfig.OPENAI_API_KEY: Secret | undefined`; зависимость `openai@7.23.0`.

- [ ] **Step 1: Написать падающие тесты**

Создайте `apps/api/src/config/ai-config.spec.ts`:

```ts
import { inspect } from 'node:util';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createStandaloneLogger } from '../logging/logger.js';
import { loadConfig, loadConfigOrExit } from './config.js';
import { Secret } from './secret.js';

const DATABASE_URL = 'postgres://amin:amin@127.0.0.1:55432/amin';
/** Made up, in the form of a key of an OpenAI project. */
const KEY = 'sk-proj-TESTONLY0123456789abcdefLEAKCHECK_x-y';

describe('the key of the OpenAI API', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('is not needed: unset or empty, the processes start without it', () => {
    expect(loadConfig({ DATABASE_URL }).OPENAI_API_KEY).toBeUndefined();
    expect(loadConfig({ DATABASE_URL, OPENAI_API_KEY: '' }).OPENAI_API_KEY).toBeUndefined();
  });

  it('is held as a secret, which the code reveals only to send it', () => {
    const config = loadConfig({ DATABASE_URL, OPENAI_API_KEY: KEY });

    expect(config.OPENAI_API_KEY).toBeInstanceOf(Secret);
    expect(config.OPENAI_API_KEY?.reveal()).toBe(KEY);
  });

  it('never shows in the configuration printed, serialized or written to the log', () => {
    const config = loadConfig({ DATABASE_URL, OPENAI_API_KEY: KEY });
    const lines: string[] = [];
    // The application's own log setup, writing here instead of to stdout.
    const logger = createStandaloneLogger(config, 'ai-config-test', {
      write: (line: string) => lines.push(line),
    });

    logger.info({ config, key: config.OPENAI_API_KEY }, 'configuration read');

    expect(JSON.stringify(config)).not.toContain('LEAKCHECK');
    expect(inspect(config, { depth: 10 })).not.toContain('LEAKCHECK');
    expect(String(config.OPENAI_API_KEY)).toBe('[redacted]');
    expect(lines).toHaveLength(1);
    expect(lines[0]).not.toContain('LEAKCHECK');
    expect(lines[0]).toContain('[redacted]');
  });

  it.each([
    ['without its prefix', 'proj-TESTONLY0123456789abcdefLEAKCHECK'],
    ['too short', 'sk-LEAKCHECK'],
    ['with a space', 'sk-proj-TESTONLY0123456789 LEAKCHECK'],
    ['with the word Bearer', 'Bearer sk-proj-TESTONLY0123456789LEAKCHECK'],
  ])('refuses a key %s, naming the variable without its value', (_name, value) => {
    let message = '';
    try {
      loadConfig({ DATABASE_URL, OPENAI_API_KEY: value });
    } catch (error) {
      message = (error as Error).message;
    }

    expect(message).toContain('OPENAI_API_KEY');
    expect(message).not.toContain('LEAKCHECK');
  });

  it('names a bad key on stderr without its value', () => {
    vi.spyOn(process, 'exit').mockImplementation(() => {
      throw new Error('process.exit called');
    });
    const stderr = vi.spyOn(process.stderr, 'write').mockReturnValue(true);

    expect(() => loadConfigOrExit({ DATABASE_URL, OPENAI_API_KEY: 'sk-LEAKCHECK' })).toThrow(
      'process.exit called',
    );

    expect(stderr.mock.calls[0]?.[0]).toMatch(/OPENAI_API_KEY/);
    expect(stderr.mock.calls[0]?.[0]).not.toMatch(/LEAKCHECK/);
  });
});
```

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `pnpm vitest run apps/api/src/config/ai-config.spec.ts apps/api/src/config/config.spec.ts apps/api/src/config/channel-config.spec.ts`

Expected: FAIL. `Test Files  1 failed | 2 passed (3)` и `Tests  7 failed | 88 passed (95)`: в `ai-config.spec.ts` проходит только «не нужен» (переменную пока никто не читает); семь — `expected undefined to be an instance of Secret`, `expected 'undefined' to be '[redacted]'`, `expected '' to contain 'OPENAI_API_KEY'` (неверный ключ пока не отвергается), «process.exit called» не брошен.

- [ ] **Step 3: Написать реализацию**

Замените содержимое `apps/api/src/config/config.ts` целиком на:

```ts
import { isAbsolute } from 'node:path';
import * as z from 'zod';
import { Secret } from './secret.js';

/** Compose passes a variable the server's .env leaves out as an empty string: the same as unset. */
const unsetWhenEmpty = <T extends z.ZodType>(schema: T) =>
  z.preprocess((value) => (value === '' ? undefined : value), schema.optional());

const NODE_ENVS = ['development', 'test', 'production'] as const;
const LOG_LEVELS = ['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'] as const;

/**
 * Every environment variable the web and worker processes read.
 * Parsed once at startup; the rest of the code receives the typed result.
 * The web role validates worker-only variables too, on purpose: one schema, fail fast.
 */
export const EnvSchema = z
  .object({
    /**
     * Defaults to production: a deployment that forgets the variable must get the strict
     * behaviour, not the developer conveniences. `pnpm dev` sets `development` itself.
     */
    NODE_ENV: z.enum(NODE_ENVS).default('production'),
    /** Interface the HTTP server binds to. Containers must set 0.0.0.0. */
    HOST: z.string().min(1).default('127.0.0.1'),
    PORT: z.coerce.number().int().min(1).max(65_535).default(3000),
    LOG_LEVEL: z.enum(LOG_LEVELS).default('info'),
    /**
     * How often the worker process reports that it is alive, in milliseconds: from one second
     * to one hour. A value outside that range is a typo or a mix-up of units.
     */
    WORKER_HEARTBEAT_MS: z.coerce.number().int().min(1_000).max(3_600_000).default(15_000),
    /**
     * File the worker rewrites on every heartbeat with the current time. A container health check
     * (part 7) looks at its age. Unset: no file is written.
     */
    WORKER_HEARTBEAT_FILE: z.string().min(1).optional(),
    /**
     * Directory of the built admin panel (`apps/admin/dist`). Unset: that directory is used when it
     * has been built, and the API alone is served when it has not (development, where Vite serves
     * the panel). Set: the bundle must be there, or the web process does not start.
     */
    ADMIN_DIST_DIR: z.string().min(1).optional(),
    /** PostgreSQL connection URL. No default: every environment names its database explicitly. */
    DATABASE_URL: z.url({
      protocol: /^postgres(ql)?$/,
      hostname: /.+/,
      error: 'must be a postgres:// URL with a host',
    }),
    /**
     * Most connections one process keeps open. Web and worker both count against the server's
     * connection limit, so the sum over all processes must stay below it.
     */
    DATABASE_POOL_MAX: z.coerce.number().int().min(1).max(100).default(10),
    /**
     * `1` on the candidate web and worker that `deploy.sh` starts next to the running release before
     * it switches over. The worker then starts its queue but takes no jobs and writes no schedules:
     * the check must not run real work (a catalog sync, later messages) twice, nor put its own
     * schedules over those of the running release. Unset, empty or `0`: a normal process.
     */
    AMIN_RELEASE_CHECK: z
      .preprocess((value) => (value === '' ? undefined : value), z.enum(['0', '1']).default('0'))
      .transform((value) => value === '1'),
    /**
     * Where WAHA's API is: the `waha` service of the Compose project over the internal network
     * (`http://waha:3000`; WAHA has no published port, so plain http). Unset: WhatsApp is not
     * connected — the worker has no gateway for it and the «Каналы» section says so.
     */
    WAHA_URL: unsetWhenEmpty(
      z
        .string()
        .refine(
          (value) => {
            if (/[\s?#]/.test(value) || !URL.canParse(value)) return false;
            const url = new URL(value);
            return (
              (url.protocol === 'http:' || url.protocol === 'https:') &&
              url.username === '' &&
              url.password === '' &&
              /^\/*$/.test(url.pathname)
            );
          },
          { error: 'must be an http(s):// address without credentials, path, query or fragment' },
        )
        .transform((value) => new URL(value).origin),
    ),
    /**
     * The key of WAHA's API (`X-Api-Key`): the same value WAHA itself is started with. At least 32
     * characters without whitespace (`openssl rand -hex 32`). Needed together with WAHA_URL.
     */
    WAHA_API_KEY: unsetWhenEmpty(
      z
        .string()
        .regex(/^\S{32,}$/, { error: 'must be at least 32 characters without whitespace' })
        .transform((value) => new Secret(value)),
    ),
    /**
     * Where WAHA delivers the webhooks of the session (its configuration, written by the «Каналы»
     * section): the web service over the internal network, past Caddy — the internet cannot reach
     * this route (deploy/caddy/Caddyfile).
     */
    WAHA_WEBHOOK_URL: z
      .url({ protocol: /^https?$/, error: 'must be an http(s):// URL' })
      .default('http://web:3000/api/webhooks/whatsapp'),
    /**
     * The key WAHA signs its webhooks with (HMAC-SHA512 of the body): the same value goes into the
     * session's webhook configuration (stage 3, part 3). At least 32 characters without whitespace.
     * Unset: every webhook is refused, nothing is stored.
     */
    WAHA_WEBHOOK_HMAC_KEY: unsetWhenEmpty(
      z
        .string()
        .regex(/^\S{32,}$/, { error: 'must be at least 32 characters without whitespace' })
        .transform((value) => new Secret(value)),
    ),
    /**
     * Directory the files of messages are stored in (`media.fetch`), until the S3 storage replaces
     * it: an absolute path, writable by the worker and readable by web. Unset: no file is fetched,
     * an attachment stays without its file and the failure is in «Ошибки».
     */
    MEDIA_DIR: unsetWhenEmpty(
      z.string().refine((value) => isAbsolute(value), { error: 'must be an absolute path' }),
    ),
    /**
     * The key of the OpenAI API (stage 4): only the worker asks the model — web never does — so the
     * server gives it to the worker alone (deploy/compose.yaml, deploy.sh). The key of a project of
     * its own for this server, with a spending limit. Held as a Secret: the client of the model gets
     * it explicitly, it never reads the environment itself. Unset: the AI does not answer — the
     * worker starts and the conversations wait for a manager.
     */
    OPENAI_API_KEY: unsetWhenEmpty(
      z
        .string()
        .regex(/^sk-[A-Za-z0-9_-]{20,}$/, {
          error: 'must be an OpenAI API key: sk- and at least 20 letters, digits, - or _',
        })
        .transform((value) => new Secret(value)),
    ),
  })
  .superRefine((env, ctx) => {
    // WAHA is reached at its address with its key: both, or neither.
    if ((env.WAHA_URL === undefined) === (env.WAHA_API_KEY === undefined)) return;
    const [missing, set] =
      env.WAHA_URL === undefined ? ['WAHA_URL', 'WAHA_API_KEY'] : ['WAHA_API_KEY', 'WAHA_URL'];
    ctx.addIssue({ code: 'custom', path: [missing], message: `must be set together with ${set}` });
  });

/**
 * `N` of `SUPPLIER_<N>_BASE_URL` and `SUPPLIER_<N>_API_TOKEN`. The suppliers table refers to a
 * supplier's variables by it (`env_index`, the same range).
 */
export const SUPPLIER_ENV_INDEXES = [1, 2, 3, 4, 5, 6, 7, 8, 9] as const;

const supplierBaseUrlVariable = (n: number) => `SUPPLIER_${n}_BASE_URL`;
const supplierTokenVariable = (n: number) => `SUPPLIER_${n}_API_TOKEN`;

/** Where and with what a supplier's API is called. Only the supplier client reads the token. */
export interface SupplierCredentials {
  /** Absolute http(s) URL of the supplier's SAMO installation, without a trailing slash. */
  readonly baseUrl: string;
  readonly token: Secret;
}

/** Hosts a plain-http address is allowed for: this machine only (the test SAMO server). */
const LOOPBACK_HOSTS = new Set(['127.0.0.1', '[::1]', 'localhost']);

/**
 * The installation's address, the one place the token is sent to: https, a host, an optional
 * path. The token travels in the query string, so plain http is refused except on this machine
 * (spec, section 12: HTTPS for everything). A user name or password, a query or a fragment would
 * be sent along with every request or silently dropped, so they are refused rather than guessed
 * about. The trailing slash is cut: the client appends `/export/default.php`, so an address that
 * already ends in it is refused.
 */
const SupplierBaseUrlSchema = z
  .string()
  .refine(
    (value) => {
      if (/[\s?#]/.test(value) || !URL.canParse(value)) return false;
      const url = new URL(value);
      return (
        (url.protocol === 'https:' ||
          (url.protocol === 'http:' && LOOPBACK_HOSTS.has(url.hostname))) &&
        url.hostname !== '' &&
        url.username === '' &&
        url.password === ''
      );
    },
    {
      error:
        'must be an https:// URL (http:// only for localhost) without credentials, query or fragment',
    },
  )
  // The installation's address, not the API's: given the full API path, every call would go to
  // `…/export/default.php/export/default.php` and come back as a 404 page, which says nothing
  // about the address.
  .refine(
    (value) => !URL.canParse(value) || !/\/export\/default\.php\/*$/i.test(new URL(value).pathname),
    { error: 'must not end in /export/default.php: the client adds it' },
  )
  .transform((value) => {
    const url = new URL(value);
    return `${url.origin}${url.pathname.replace(/\/+$/, '')}`;
  });

const SupplierTokenSchema = z
  .string()
  .regex(/^\S+$/, { error: 'must not contain whitespace' })
  .transform((value) => new Secret(value));

/**
 * `SUPPLIER_<N>_BASE_URL` and `SUPPLIER_<N>_API_TOKEN` for every N: both set, or both unset
 * (the supplier is then "not configured"). Messages name the variable, never its value.
 * `SUPPLIER_<N>_XMLGATE_TOKEN` is not read: XML Gate is not used.
 */
const SupplierEnvSchema = z
  .object(
    Object.fromEntries(
      SUPPLIER_ENV_INDEXES.flatMap((n) => [
        [supplierBaseUrlVariable(n), unsetWhenEmpty(SupplierBaseUrlSchema)],
        [supplierTokenVariable(n), unsetWhenEmpty(SupplierTokenSchema)],
      ]),
    ),
  )
  .superRefine((vars, ctx) => {
    for (const n of SUPPLIER_ENV_INDEXES) {
      const [urlName, tokenName] = [supplierBaseUrlVariable(n), supplierTokenVariable(n)];
      const hasUrl = vars[urlName] !== undefined;
      const hasToken = vars[tokenName] !== undefined;
      if (hasUrl === hasToken) continue;
      ctx.addIssue({
        code: 'custom',
        path: [hasUrl ? tokenName : urlName],
        message: `must be set together with ${hasUrl ? urlName : tokenName}`,
      });
    }
  })
  .transform((vars): ReadonlyMap<number, SupplierCredentials> => {
    const configured = new Map<number, SupplierCredentials>();
    for (const n of SUPPLIER_ENV_INDEXES) {
      const baseUrl = vars[supplierBaseUrlVariable(n)];
      const token = vars[supplierTokenVariable(n)];
      if (typeof baseUrl === 'string' && token instanceof Secret) {
        configured.set(n, { baseUrl, token });
      }
    }
    return configured;
  });

export type AppConfig = z.infer<typeof EnvSchema> & {
  /** Credentials of every configured supplier by its N; an unconfigured one is absent. */
  suppliers: ReadonlyMap<number, SupplierCredentials>;
};

export class ConfigValidationError extends Error {
  override readonly name = 'ConfigValidationError';
}

/** Throws ConfigValidationError listing every invalid variable. */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const result = EnvSchema.safeParse(env);
  const suppliers = SupplierEnvSchema.safeParse(env);
  if (!result.success || !suppliers.success) {
    const issues = [...(result.error?.issues ?? []), ...(suppliers.error?.issues ?? [])];
    throw new ConfigValidationError(
      `Invalid environment configuration:\n${z.prettifyError(new z.ZodError(issues))}`,
    );
  }
  return { ...result.data, suppliers: suppliers.data };
}

/** For process entrypoints: a readable message and exit code 1 instead of a stack trace. */
export function loadConfigOrExit(env: NodeJS.ProcessEnv = process.env): AppConfig {
  try {
    return loadConfig(env);
  } catch (error) {
    if (error instanceof ConfigValidationError) {
      process.stderr.write(`${error.message}\n`);
      process.exit(1);
    }
    throw error;
  }
}
```

Замените содержимое `deploy/compose.yaml` целиком на:

```yaml
# Production stack on the server (/opt/amin): Caddy in front, web and worker from the application
# image, migrations as a one-off step before them, PostgreSQL with its data in a volume, and WAHA
# (WhatsApp) once its keys are set.
# Values come from /opt/amin/.env (see deploy/env.example); `deploy.sh` sets APP_IMAGE.
name: amin

x-app-env: &app-env
  DATABASE_URL: postgres://amin:${POSTGRES_PASSWORD:?POSTGRES_PASSWORD is not set}@db:5432/amin
  LOG_LEVEL: ${LOG_LEVEL:-info}

# Supplier addresses and tokens: web and worker only, the migration step has no use for them. A
# variable missing from .env arrives empty, which the application reads as unset.
x-supplier-env: &supplier-env
  SUPPLIER_1_BASE_URL: ${SUPPLIER_1_BASE_URL:-}
  SUPPLIER_1_API_TOKEN: ${SUPPLIER_1_API_TOKEN:-}
  SUPPLIER_2_BASE_URL: ${SUPPLIER_2_BASE_URL:-}
  SUPPLIER_2_API_TOKEN: ${SUPPLIER_2_API_TOKEN:-}

# WhatsApp through WAHA (stage 3): web (webhooks, the «Каналы» section) and worker (sending, files)
# both reach WAHA over the internal network. WAHA_URL is set only together with WAHA_API_KEY, so a
# server without WAHA's keys runs without WhatsApp. MEDIA_DIR is the volume `media`.
x-channel-env: &channel-env
  WAHA_URL: ${WAHA_API_KEY:+http://waha:3000}
  WAHA_API_KEY: ${WAHA_API_KEY:-}
  WAHA_WEBHOOK_HMAC_KEY: ${WAHA_WEBHOOK_HMAC_KEY:-}
  MEDIA_DIR: /var/lib/amin/media

# deploy.sh starts the release check under these same settings (candidate_runtime): keep the two in step.
x-app: &app
  image: ${APP_IMAGE:?APP_IMAGE is not set}
  restart: unless-stopped
  # Nothing in the application writes to disk except /tmp (the worker's heartbeat file).
  read_only: true
  tmpfs:
    - /tmp
  cap_drop:
    - ALL
  security_opt:
    - no-new-privileges:true
  environment: *app-env
  logging: &logging
    driver: json-file
    options:
      max-size: 10m
      max-file: '5'

services:
  db:
    image: postgres:18.6
    restart: unless-stopped
    environment:
      POSTGRES_USER: amin
      POSTGRES_PASSWORD: ${POSTGRES_PASSWORD:?POSTGRES_PASSWORD is not set}
      POSTGRES_DB: amin
    volumes:
      - db:/var/lib/postgresql
    # Docker's default of 64 MB is too small for PostgreSQL's parallel queries.
    shm_size: 256m
    healthcheck:
      test: ['CMD-SHELL', 'pg_isready -h 127.0.0.1 -U amin -d amin']
      interval: 5s
      timeout: 3s
      retries: 12
    # PostgreSQL finishes its checkpoint before it stops.
    stop_grace_period: 60s
    logging: *logging

  migrate:
    <<: *app
    command: ['node', 'dist/migrate.js']
    restart: 'no'
    depends_on:
      db:
        condition: service_healthy

  web:
    <<: *app
    environment:
      <<: [*app-env, *supplier-env, *channel-env]
    volumes:
      - media:/var/lib/amin/media
    depends_on:
      migrate:
        condition: service_completed_successfully
    healthcheck:
      # Ready = the database answers. 8 s timeout: the readiness check itself may take up to ~7 s
      # when the pool is exhausted; three misses in a row before the container counts as unhealthy.
      test:
        - CMD
        - node
        - -e
        - "fetch('http://127.0.0.1:3000/api/health/ready').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"
      interval: 10s
      timeout: 8s
      retries: 3
      start_period: 20s
    # The web process waits up to 8 s for requests in flight, then closes the pool.
    stop_grace_period: 20s

  worker:
    <<: *app
    command: ['node', 'dist/worker.js']
    environment:
      <<: [*app-env, *supplier-env, *channel-env]
      WORKER_HEARTBEAT_FILE: /tmp/amin-worker-alive
      # The key of the OpenAI API (stage 4): the worker alone asks the model, web never gets the key.
      # Missing from .env, it arrives empty: the worker starts and the AI does not answer.
      OPENAI_API_KEY: ${OPENAI_API_KEY:-}
    volumes:
      - media:/var/lib/amin/media
    healthcheck:
      # Alive = the heartbeat file was rewritten within the last minute (every 15 s by default).
      test:
        - CMD
        - node
        - -e
        - "process.exit(Date.now() - require('fs').statSync('/tmp/amin-worker-alive').mtimeMs < 60000 ? 0 : 1)"
      interval: 15s
      timeout: 5s
      retries: 3
      start_period: 30s
    # A running job gets 15 s to finish (pg-boss), then the pool closes.
    stop_grace_period: 20s
    depends_on:
      migrate:
        condition: service_completed_successfully

  # WhatsApp's gateway (stage 3), started by deploy.sh once its keys are in .env (profile
  # `whatsapp`). GOWS engine, the amd64 image of 2026.9.2 by its digest (the server runs the amd64
  # application image); updated by hand, first on the test number. No published port: web and
  # worker call it at http://waha:3000, and it delivers its webhooks to http://web:3000. The session
  # (the keys of the linked device) is kept in PostgreSQL, in databases of the role `waha` of its
  # own (deploy.sh creates it), never in the backups of deploy.sh (they copy the database `amin`).
  waha:
    image: devlikeapro/waha:gows-2026.9.2@sha256:1ae3c6a994ee97e5039bf41103193d7bf9175f1a31db73ba89bdeed6277901bc
    profiles: [whatsapp]
    restart: unless-stopped
    environment:
      WHATSAPP_DEFAULT_ENGINE: GOWS
      WAHA_API_KEY: ${WAHA_API_KEY:-}
      WHATSAPP_SESSIONS_POSTGRESQL_URL: postgres://waha:${WAHA_DB_PASSWORD:-}@db:5432/postgres?sslmode=disable
      # The session starts again after the container restarts (spec, section 8).
      # Both names, until part 4 confirms which one 2026.9.2 reads.
      WHATSAPP_RESTART_ALL_SESSIONS: 'True'
      WAHA_RESTART_ALL_SESSIONS: 'True'
      # The address of its files (media.url) is the internal one; the gateway fetches nothing else.
      WAHA_BASE_URL: http://waha:3000
      # Files are downloaded only when the platform asks for one of a listed chat (media.fetch),
      # never for every chat of the owner's account; a downloaded file lives 3 minutes in /tmp.
      WAHA_EVENTS_DOWNLOAD_MEDIA: 'false'
      WHATSAPP_FILES_LIFETIME: '180'
      # The history GOWS copies when the number is linked: what `preexisting` needs (a month, one
      # message per chat), not the owner's years of personal chats.
      WAHA_GOWS_DEVICE_REQUIRE_FULL_SYNC: 'false'
      WAHA_GOWS_DEVICE_HISTORY_SYNC_FULL_SYNC_DAYS_LIMIT: '30'
      WAHA_GOWS_DEVICE_HISTORY_SYNC_RECENT_SYNC_DAYS_LIMIT: '30'
      # One message per chat is all `preexisting` reads (limit=1): no more personal history is copied.
      WAHA_GOWS_DEVICE_HISTORY_SYNC_INITIAL_SYNC_MAX_MESSAGES_PER_CHAT: '1'
      WAHA_GOWS_DEVICE_HISTORY_SYNC_FULL_SYNC_SIZE_MB_LIMIT: '64'
      WAHA_GOWS_DEVICE_HISTORY_SYNC_STORAGE_QUOTA_MB: '256'
      # A QR code in the log would let anyone who reads it link a device; the phone keeps its
      # notifications while the session is not "online" all the time.
      WAHA_PRINT_QR: 'False'
      WAHA_PRESENCE_AUTO_ONLINE: 'False'
      # Warnings only: WAHA's own lines may name chats.
      WAHA_LOG_LEVEL: warn
      WAHA_LOG_FORMAT: JSON
      # Nothing but the API: no dashboard, no Swagger.
      WAHA_DASHBOARD_ENABLED: 'false'
      WHATSAPP_SWAGGER_ENABLED: 'false'
      # Their passwords all the same: unset, WAHA makes them up at every start and prints them in its
      # log, disabled or not (seen 2026-10-11). deploy.sh makes them once into .env, never shown.
      WAHA_DASHBOARD_USERNAME: amin
      WAHA_DASHBOARD_PASSWORD: ${WAHA_DASHBOARD_PASSWORD:-}
      WHATSAPP_SWAGGER_USERNAME: amin
      WHATSAPP_SWAGGER_PASSWORD: ${WHATSAPP_SWAGGER_PASSWORD:-}
      TZ: Asia/Bishkek
    tmpfs:
      - /tmp
    security_opt:
      - no-new-privileges:true
    # 250–390 MiB idle without a number (docs/discovery/07, section 4); measured with the number in
    # part 4 and set then.
    mem_limit: 1g
    stop_grace_period: 30s
    depends_on:
      db:
        condition: service_healthy
    logging: *logging

  caddy:
    image: ${CADDY_IMAGE:?CADDY_IMAGE is not set}
    restart: unless-stopped
    environment:
      DOMAIN: ${DOMAIN:?DOMAIN is not set}
      # deploy.sh sets this to a hash of the Caddyfile: a changed file recreates the container,
      # which is how Caddy (no admin endpoint) picks up a new configuration.
      CADDY_CONFIG_SHA: ${CADDY_CONFIG_SHA:-}
    ports:
      - '${HTTP_PORT:-80}:80'
      - '${HTTPS_PORT:-443}:443'
      - '${HTTPS_PORT:-443}:443/udp'
    volumes:
      # The directory, not the file: a file replaced by rename would stay the old one inside.
      - ./caddy:/etc/caddy:ro
      - caddy-data:/data
      - caddy-config:/config
    depends_on:
      web:
        condition: service_healthy
    logging: *logging

volumes:
  db:
  # The files of messages (media.fetch), until the S3 storage replaces it.
  media:
  caddy-data:
  caddy-config:
```

Замените содержимое `deploy/deploy.sh` целиком на:

```bash
#!/usr/bin/env bash
# Deploys one release on the server:  deploy.sh <application image> [<caddy image>]
#
# The workflow uploads the release's compose.yaml, caddy/Caddyfile and deploy.sh into
# /opt/amin/incoming/ and runs incoming/deploy.sh with both images by digest
# (name:tag@sha256:…): the exact images it built, whatever the tag in the registry points to now.
# Such an image is pulled by its digest and tagged name:tag here; from then on the script, .env,
# cleanup and manual rollbacks use the tag. By hand (a manual rollback) it is
# /opt/amin/deploy.sh <name:tag of an image that is already on the server>; a plain name:tag is
# pulled only when it is missing.
#
#   1. one deploy at a time (a lock); a dropped SSH session does not stop it (hang-ups and broken
#      pipes are ignored, everything goes to deploy.log too);
#   2. takes the uploaded files in, keeping the current ones (put back however the deploy fails);
#      checks the Caddyfile;
#   3. pulls the images it does not have yet (by digest when given one);
#   4. backs up the database (custom-format pg_dump; the last 7 are kept; refused when the disk
#      cannot hold two more);
#   5. runs the migrations with the new image;
#   6. starts the new web and worker next to the running ones, under the same runtime as the stack
#      (read-only, no capabilities), and waits until both are healthy — a release that cannot start
#      or exits is refused here at once: its files are put back and the running release keeps
#      serving (the candidate's worker took no jobs and wrote no schedules: AMIN_RELEASE_CHECK);
#   7. switches web and worker to the new image and waits for their health checks; if that fails,
#      switches back to the previous image and files;
#   8. records the images (and the Caddyfile's hash) in .env, recreates Caddy when its
#      configuration changed, removes old images (the new and the previous one stay, for a manual
#      rollback);
#   9. once WAHA's keys are in .env (WAHA_API_KEY, WAHA_WEBHOOK_HMAC_KEY, WAHA_DB_PASSWORD): the
#      passwords of WAHA's disabled dashboard and Swagger, made once into .env (unset, WAHA makes
#      up its own and prints them in its log); the PostgreSQL role `waha` (step 4, before the
#      backup) and the `waha` service (profile `whatsapp`) — started or recreated when its
#      configuration changed; a WAHA that does not start does not undo the release (code 4).
#
# Migrations only ever add (README, «Сервер и деплой»): the previous release keeps working on the
# new schema, so a refused or rolled-back release needs no database rollback.
#
# Exit code 0: the new release serves; 75: another deploy is running; 3: the new release serves
# but Caddy did not start with the new configuration (see deploy.log); 4: the new release serves but
# WAHA did not start; anything else: the previous release still serves with its own files (or, on
# the very first deploy, nothing was started).
set -euo pipefail
cd "$(dirname "$0")"
# The workflow runs the uploaded script from incoming/; the application directory is its parent.
# Only that run takes the uploaded files in; a run by hand works with the files in place.
FROM_INCOMING=0
if [ "$(basename "$PWD")" = incoming ]; then
  cd ..
  FROM_INCOMING=1
fi

NEW_IMAGE=${1:?usage: deploy.sh <app image name:tag[@sha256:digest]> [<caddy image, the same>]}
NEW_CADDY_IMAGE=${2:-}
PROJECT=${COMPOSE_PROJECT_NAME:-amin}
NETWORK="${PROJECT}_default"
# Tests shorten these; on the server the defaults apply.
CANDIDATE_TIMEOUT=${CANDIDATE_TIMEOUT:-90}
SWITCH_TIMEOUT=${SWITCH_TIMEOUT:-120}
BACKUPS_KEPT=7
RELEASE_FILES=(compose.yaml caddy/Caddyfile deploy.sh)

exec 9>.deploy.lock
flock -n 9 || { echo "deploy: another deploy is running" >&2; exit 75; }
trap '' HUP PIPE
# Only the newest 5000 lines are kept; trimmed before this run starts writing to the file.
if [ -f deploy.log ]; then
  tail -n 5000 deploy.log >deploy.log.new && mv -f deploy.log.new deploy.log
fi
# tee -p: keeps writing deploy.log when the SSH side of the pipe goes away.
exec > >(tee -p -a deploy.log) 2>&1

log() { printf '%s deploy: %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$*"; }

set_env() { # set_env KEY VALUE: rewrites one line of .env
  if grep -q "^$1=" .env; then
    sed -i "s|^$1=.*|$1=$2|" .env
  else
    printf '%s=%s\n' "$1" "$2" >>.env
  fi
}

set -a
# shellcheck disable=SC1091
. ./.env
set +a
PREVIOUS_IMAGE=${APP_IMAGE:-}
CADDY_IMAGE=${NEW_CADDY_IMAGE:-${CADDY_IMAGE:?CADDY_IMAGE is not set in .env and not given}}
export CADDY_IMAGE

compose() { APP_IMAGE=$1 docker compose -p "$PROJECT" --env-file .env "${@:2}"; }

# WhatsApp (WAHA) runs once its three values are in .env, and then all three must be: WAHA without
# its database role would not keep the linked number, web without the webhook key refuses every
# webhook. The role's password goes into a connection URL: letters and digits only.
WHATSAPP=0
if [ -n "${WAHA_API_KEY:-}${WAHA_WEBHOOK_HMAC_KEY:-}${WAHA_DB_PASSWORD:-}" ]; then
  WHATSAPP=1
fi

candidate_env=$(mktemp)
chmod 600 "$candidate_env"
remove_candidates() {
  # Gracefully: a job the candidate worker took is finished or handed back, not left hanging.
  docker stop --time 20 "${PROJECT}-candidate-web" "${PROJECT}-candidate-worker" >/dev/null 2>&1 || true
  docker rm "${PROJECT}-candidate-web" "${PROJECT}-candidate-worker" >/dev/null 2>&1 || true
}
# Set once the new release serves: until then, however the script ends, the files are put back.
accepted=0
files_saved=0
cleanup() {
  remove_candidates
  rm -f "$candidate_env"
  if [ "$accepted" = 0 ] && [ "$files_saved" = 1 ]; then restore_files; fi
  if [ "$FROM_INCOMING" = 1 ]; then rm -rf incoming; fi
}
trap cleanup EXIT

# --- release files ------------------------------------------------------------------------------
mkdir -p previous caddy
rm -f previous/*
for file in "${RELEASE_FILES[@]}"; do
  if [ -f "$file" ]; then cp -p "$file" "previous/${file//\//_}"; fi
done
files_saved=1
restore_files() {
  for file in "${RELEASE_FILES[@]}"; do
    if [ -f "previous/${file//\//_}" ]; then cp -p "previous/${file//\//_}" "$file"; fi
  done
}
if [ "$FROM_INCOMING" = 1 ]; then
  log "taking in the release files"
  for file in "${RELEASE_FILES[@]}"; do
    mkdir -p "$(dirname "$file")"
    # Copy, then rename: a reader never sees half a file (bash keeps reading the old deploy.sh).
    cp "incoming/$file" "$file.new" || exit 1
    mv -f "$file.new" "$file"
  done
fi
refuse() {
  log "REFUSED: $*; the running release stays"
  restore_files
  exit 1
}
if [ "$WHATSAPP" = 1 ]; then
  [ -n "${WAHA_API_KEY:-}" ] && [ -n "${WAHA_WEBHOOK_HMAC_KEY:-}" ] && [ -n "${WAHA_DB_PASSWORD:-}" ] ||
    refuse "WAHA_API_KEY, WAHA_WEBHOOK_HMAC_KEY and WAHA_DB_PASSWORD go together in .env"
  [[ $WAHA_DB_PASSWORD =~ ^[A-Za-z0-9]{24,}$ ]] ||
    refuse "WAHA_DB_PASSWORD must be at least 24 letters and digits"
  # WAHA makes up the passwords of its dashboard and Swagger when they are not set, and prints them
  # in its log at every start, though both are disabled (seen 2026-10-11): each is made here once —
  # letters and digits — and written to .env; never shown. One already there is kept.
  for name in WAHA_DASHBOARD_PASSWORD WHATSAPP_SWAGGER_PASSWORD; do
    if [ -z "${!name:-}" ]; then
      value=$(openssl rand -hex 24)
      set_env "$name" "$value"
      export "$name=$value"
    fi
    [[ ${!name} =~ ^[A-Za-z0-9]{24,}$ ]] || refuse "$name must be at least 24 letters and digits"
  done
fi

# --- images -------------------------------------------------------------------------------------
pull_if_missing() {
  if ! docker image inspect "$1" >/dev/null 2>&1; then
    log "pulling $1"
    docker pull --quiet "$1" >/dev/null
  fi
}
# use_image REF: name:tag@sha256:… is pulled by that digest (a tag in the registry can be moved,
# the digest names the image that was built) and tagged name:tag here; a plain name:tag is used
# as it is. Either way the rest of the script works with name:tag.
use_image() {
  pull_if_missing "$1"
  if [[ $1 == *@* ]]; then docker tag "$1" "${1%@*}"; fi
}
use_image "$NEW_IMAGE"
NEW_IMAGE=${NEW_IMAGE%@*}
use_image "$CADDY_IMAGE"
CADDY_IMAGE=${CADDY_IMAGE%@*}

log "checking the Caddy configuration"
if ! validation=$(docker run --rm -e DOMAIN="$DOMAIN" -v "$PWD/caddy:/etc/caddy:ro" "$CADDY_IMAGE" \
  caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile 2>&1); then
  printf '%s\n' "$validation" | tail -n 5
  refuse "caddy/Caddyfile is not valid"
fi
CADDY_CONFIG_SHA=$(sha256sum caddy/Caddyfile | cut -c1-16)
export CADDY_CONFIG_SHA

# --- database -----------------------------------------------------------------------------------
log "starting the database"
# Never recreated by a deploy: a change to the db service is applied by hand (README).
compose "$NEW_IMAGE" up -d --no-recreate --wait db

if [ "$WHATSAPP" = 1 ]; then
  # WAHA keeps its session in databases it creates itself (one per session): a role of its own that
  # may create databases, not a superuser, with a limit of connections. The password comes from .env
  # through psql's standard input, never on a command line; an error prints no statement text and the
  # server does not log it (terse verbosity, log_min_error_statement = panic), so the password stays
  # out of deploy.log and the database log.
  log "ensuring the database role of WAHA"
  printf '\\set pw %s\n%s\n' "$WAHA_DB_PASSWORD" "
\\set VERBOSITY terse
SET log_min_error_statement = panic;
SELECT format('CREATE ROLE waha LOGIN CREATEDB NOSUPERUSER CONNECTION LIMIT 40 PASSWORD %L', :'pw')
  WHERE NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'waha') \\gexec
SELECT format('ALTER ROLE waha LOGIN CREATEDB NOSUPERUSER CONNECTION LIMIT 40 PASSWORD %L', :'pw') \\gexec" |
    compose "$NEW_IMAGE" exec -T db psql -q -U amin -d amin -v ON_ERROR_STOP=1 >/dev/null ||
    refuse "the database role of WAHA could not be ensured"
fi

if [ -n "$PREVIOUS_IMAGE" ]; then
  mkdir -p backups
  # Left over by a deploy that was killed during its backup.
  rm -f backups/*.partial
  # Newest first; room for two more copies of the size of the newest is required.
  # shellcheck disable=SC2012
  last=$(ls -1t backups/before-*.dump 2>/dev/null | head -n 1 || true)
  if [ -n "$last" ]; then
    needed_kb=$(($(du -k "$last" | cut -f1) * 2))
    free_kb=$(df -Pk backups | awk 'NR == 2 { print $4 }')
    [ "$free_kb" -ge "$needed_kb" ] || refuse "not enough disk space for a database backup"
  fi
  backup="backups/before-$(date -u +%Y%m%dT%H%M%SZ).dump"
  log "backing up the database to $backup"
  if ! compose "$NEW_IMAGE" exec -T db pg_dump -U amin -d amin --format=custom >"$backup.partial"; then
    rm -f "$backup.partial"
    refuse "the database backup failed"
  fi
  mv "$backup.partial" "$backup"
  # The names are ours (no spaces); everything after the newest $BACKUPS_KEPT goes.
  # shellcheck disable=SC2012
  ls -1t backups/before-*.dump | tail -n +$((BACKUPS_KEPT + 1)) | xargs -r rm -f
fi

log "migrating with $NEW_IMAGE"
compose "$NEW_IMAGE" run --rm --no-deps migrate || refuse "the migrations failed"

# --- the new release next to the running one ----------------------------------------------------
log "checking the new release before it serves"
printf 'DATABASE_URL=postgres://amin:%s@db:5432/amin\n' "$POSTGRES_PASSWORD" >"$candidate_env"
remove_candidates
# The stack's own runtime (compose.yaml, x-app): a release that cannot run under it is refused here,
# not rolled back after the switch. AMIN_RELEASE_CHECK=1: the candidate knows it is a pre-switch
# check; its worker starts the queue but takes no jobs and writes no schedules, so the running
# release keeps doing the work meanwhile.
# The supplier variables are passed by name only (`-e NAME`): docker takes each value from this
# script's environment (.env above) and leaves out one that is not set, so no token is written to a
# file or shown on a command line.
# WAHA's variables as compose.yaml gives them (x-channel-env), the keys by name only like the
# suppliers' ones.
WAHA_URL=${WAHA_API_KEY:+http://waha:3000}
export WAHA_URL
candidate_runtime=(--network "$NETWORK" --env-file "$candidate_env" --read-only --tmpfs /tmp
  --cap-drop ALL --security-opt no-new-privileges:true -e LOG_LEVEL="${LOG_LEVEL:-info}"
  -e SUPPLIER_1_BASE_URL -e SUPPLIER_1_API_TOKEN -e SUPPLIER_2_BASE_URL -e SUPPLIER_2_API_TOKEN
  -e WAHA_URL -e WAHA_API_KEY -e WAHA_WEBHOOK_HMAC_KEY -e MEDIA_DIR=/var/lib/amin/media
  -e AMIN_RELEASE_CHECK=1)
docker run -d --name "${PROJECT}-candidate-web" "${candidate_runtime[@]}" "$NEW_IMAGE" >/dev/null
# The key of the OpenAI API goes to the worker alone, as in compose.yaml, by name like the others.
docker run -d --name "${PROJECT}-candidate-worker" "${candidate_runtime[@]}" \
  -e WORKER_HEARTBEAT_FILE=/tmp/amin-worker-alive -e OPENAI_API_KEY "$NEW_IMAGE" node dist/worker.js >/dev/null
web_ready() {
  docker exec "${PROJECT}-candidate-web" node -e \
    "fetch('http://127.0.0.1:3000/api/health/ready').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))" \
    >/dev/null 2>&1
}
worker_alive() { docker exec "${PROJECT}-candidate-worker" test -f /tmp/amin-worker-alive >/dev/null 2>&1; }
candidates_running() {
  local role
  for role in web worker; do
    [ "$(docker inspect -f '{{.State.Running}}' "${PROJECT}-candidate-$role" 2>/dev/null)" = true ] || return 1
  done
}
refuse_candidates() { # refuse_candidates REASON: the new release is not taken; the running one stays
  local role
  for role in web worker; do
    echo "--- last lines of the new $role:"
    docker logs --tail 30 "${PROJECT}-candidate-$role" 2>&1 || true
  done
  remove_candidates
  restore_files
  refuse "$1"
}
deadline=$((SECONDS + CANDIDATE_TIMEOUT))
until web_ready && worker_alive; do
  # Fail fast: a candidate that exited will not become healthy.
  candidates_running || refuse_candidates "the new release stopped during the check"
  if [ $SECONDS -ge $deadline ]; then
    refuse_candidates "the new release did not become healthy within ${CANDIDATE_TIMEOUT}s"
  fi
  sleep 2
done
remove_candidates

# --- switch -------------------------------------------------------------------------------------
log "switching web and worker to $NEW_IMAGE"
if ! compose "$NEW_IMAGE" up -d --no-deps --wait --wait-timeout "$SWITCH_TIMEOUT" web worker; then
  restore_files
  if [ -n "$PREVIOUS_IMAGE" ]; then
    log "ROLLING BACK to $PREVIOUS_IMAGE: the new release did not stay healthy"
    compose "$PREVIOUS_IMAGE" up -d --no-deps --wait --wait-timeout 300 web worker
  fi
  exit 1
fi

# The new images are the current ones from now on, for every later `docker compose` command too.
set_env APP_IMAGE "$NEW_IMAGE"
set_env CADDY_IMAGE "$CADDY_IMAGE"
# Recorded too: a `docker compose up` by hand then leaves Caddy as it is.
set_env CADDY_CONFIG_SHA "$CADDY_CONFIG_SHA"
accepted=1
# Recreated only when its image or the Caddyfile changed (CADDY_CONFIG_SHA); the configuration was
# checked above.
if ! compose "$NEW_IMAGE" up -d --no-deps --wait caddy; then
  log "the new release serves, but Caddy did not start with the new configuration: see above"
  exit 3
fi

if [ "$WHATSAPP" = 1 ]; then
  # Recreated only when its image or configuration changed: the linked number stays linked (its
  # session is in PostgreSQL and starts again on its own).
  log "starting WAHA"
  if ! COMPOSE_PROFILES=whatsapp compose "$NEW_IMAGE" up -d --no-deps waha; then
    log "the new release serves, but WAHA did not start: see docker compose logs waha"
    exit 4
  fi
fi

repository=${NEW_IMAGE%:*}
docker image ls "$repository" --format '{{.Repository}}:{{.Tag}}' |
  grep -v -x -F -e "$NEW_IMAGE" -e "${PREVIOUS_IMAGE:-none}" | xargs -r docker image rm >/dev/null 2>&1 || true
# Untagged leftovers (a Caddy image replaced by a newer build of the same tag).
docker image prune -f >/dev/null 2>&1 || true
log "done: $NEW_IMAGE serves"
```

Замените содержимое `deploy/env.example` целиком на:

```bash
# /opt/amin/.env on the server (created by setup-server.sh, readable by root and the deploy user
# only). Never commit the real file.

# Public host name of the admin panel; Caddy gets its certificate for it.
DOMAIN=admin.example.com
# PostgreSQL password: letters and digits only (it goes into a connection URL).
POSTGRES_PASSWORD=
# Images: deploy.sh writes both on every deploy (the workflow passes them); never edit by hand.
# APP_IMAGE=ghcr.io/kubatbek-a/amintravel:<commit>
# CADDY_IMAGE=ghcr.io/kubatbek-a/amintravel-caddy:2.11.7-ratelimit-0.1.0
# LOG_LEVEL=info

# Suppliers (SAMO Online API): web and worker get them. The address and the token together, or
# neither (the supplier is then "not configured"); one without the other stops both processes.
# The address is https://. deploy.sh runs this file as bash and Compose expands $ in values: a token
# with anything but letters, digits, -, _ and . goes in single quotes (SUPPLIER_1_API_TOKEN='a$b&c').
# N is the supplier's env_index: 1 — Kompas, 2 — Crystal Bay.
# SUPPLIER_1_BASE_URL=https://online.kz.kompastour.com/
# SUPPLIER_1_API_TOKEN=
# SUPPLIER_2_BASE_URL=https://booking.crystalbay.com/
# SUPPLIER_2_API_TOKEN=

# WhatsApp through WAHA (stage 3): all three, or none (deploy.sh refuses one without the others).
# With them, deploy.sh creates the PostgreSQL role `waha` and starts the `waha` service; web and
# worker reach it at http://waha:3000. Each value is generated on the server and never shown:
#   openssl rand -hex 32   (the two keys)
#   openssl rand -hex 16   (the password: letters and digits, at least 24)
# The number is linked afterwards in the admin panel, «Каналы» → «Подключить» → QR code.
# WAHA_API_KEY=
# WAHA_WEBHOOK_HMAC_KEY=
# WAHA_DB_PASSWORD=
# The passwords of WAHA's dashboard and Swagger (both disabled): deploy.sh makes them on its first
# run with the three above (letters and digits, never shown), so WAHA does not print made-up ones
# in its log. Set by hand only to replace them (at least 24 letters and digits).
# WAHA_DASHBOARD_PASSWORD=
# WHATSAPP_SWAGGER_PASSWORD=

# The AI (stage 4): the key of the OpenAI API, the worker only. The key of a project of its own for
# this server, with a spending limit set in the project. sk- and letters, digits, - and _; unset,
# the AI does not answer and the conversations wait for a manager.
# OPENAI_API_KEY=
```

Замените содержимое `.env.example` целиком на:

```bash
# Copy to .env and fill in real values. .env is git-ignored.

# Suppliers (SAMO Online API). N of SUPPLIER_<N>_* is the supplier's env_index in the database.
# Set the address and the token together, or neither: a supplier without them is "not configured"
# and takes no part in searches; one without the other stops the process at start (an older .env
# with an address but an empty token: comment the address out). The address is https:// (http://
# only for localhost) without credentials, query or fragment. A token with anything but letters,
# digits, -, _ and . goes in single quotes: SUPPLIER_1_API_TOKEN='a$b&c' (deploy.sh and Compose
# would expand $ otherwise). The supplier binds the token to the server's IP.
# XML Gate is not used: SUPPLIER_<N>_XMLGATE_TOKEN is ignored.

# Supplier 1 — Kompas Tour
# SUPPLIER_1_BASE_URL=https://online.kz.kompastour.com/
# SUPPLIER_1_API_TOKEN=

# Supplier 2 — Crystal Bay Vietnam
# SUPPLIER_2_BASE_URL=https://booking.crystalbay.com/
# SUPPLIER_2_API_TOKEN=

# WhatsApp through WAHA (stage 3). Where WAHA's API is and its key (both, or neither): locally the
# `waha` service of compose.dev.yaml (`docker compose -f compose.dev.yaml --profile whatsapp up -d`),
# with the same key WAHA is started with. Unset: WhatsApp is not connected.
# WAHA_URL=http://127.0.0.1:3010
# WAHA_API_KEY=
# Where WAHA delivers the session's webhooks; from the container of compose.dev.yaml to `pnpm dev`:
# WAHA_WEBHOOK_URL=http://host.docker.internal:3000/api/webhooks/whatsapp
# The key WAHA signs its webhooks with: at least 32 characters without whitespace, the same value in
# the session's webhook configuration (the «Каналы» section writes it). Unset: every webhook is
# refused and nothing is stored. Generate each key with: openssl rand -hex 32
# WAHA_WEBHOOK_HMAC_KEY=
# Directory the files of messages are stored in (absolute; the worker writes, web reads). Unset:
# no file is fetched.
# MEDIA_DIR=/var/lib/amin/media

# The AI (stage 4): the key of the OpenAI API, read by the worker only (sk-…). Unset: the AI does
# not answer. Tests never call OpenAI: they use a scripted model.
# OPENAI_API_KEY=

# Application (apps/api).
# PostgreSQL connection URL; required. This value matches the development database of `pnpm db:up`
DATABASE_URL=postgres://amin:amin@127.0.0.1:55432/amin

# Every line below shows the default; uncomment to change it.
# NODE_ENV is not set in this file: `pnpm dev` runs with NODE_ENV=development, and a
# deployment sets it in its own environment (when unset, the application assumes production).
# Interface the HTTP server binds to. Containers must use 0.0.0.0
# HOST=127.0.0.1
# Port the HTTP server listens on (1–65535)
# PORT=3000
# One of: fatal, error, warn, info, debug, trace, silent
# LOG_LEVEL=info
# How often the worker reports that it is alive, in milliseconds (1000 to 3600000)
# WORKER_HEARTBEAT_MS=15000
# File the worker rewrites on every heartbeat with the current time; a container health check
# looks at its age. Unset: no file is written
# WORKER_HEARTBEAT_FILE=/tmp/amin-worker-alive
# Directory of the built admin panel. Unset: apps/admin/dist when it has been built, the API only
# when it has not. Set: the web process refuses to start if index.html is not there
# ADMIN_DIST_DIR=/app/apps/admin/dist
# Most database connections one process keeps open (1 to 100)
# DATABASE_POOL_MAX=10
```

Run: `pnpm --filter @amin/api add openai@7.23.0 --save-exact`

Expected: код выхода 0; `Done in …s using pnpm v10.34.3`; `pnpm-lock.yaml` — 32 добавленные строки: `openai@7.23.0(ws@8.22.0)(zod@4.6.5)` — необязательные `ws` и `zod` берутся те, что уже есть у `apps/api`. В `apps/api/package.json` — строка `"openai": "7.23.0"` в `dependencies`. У пакета нет скриптов установки (`strictDepBuilds` не срабатывает); из его необязательных зависимостей ставятся только уже имеющиеся `ws` и `zod`, а `undici`, `@smithy/*`, `@aws-sdk/*` — нет.

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `pnpm vitest run apps/api/src/config/ai-config.spec.ts apps/api/src/config/config.spec.ts apps/api/src/config/channel-config.spec.ts`

Expected: PASS. `Test Files  3 passed (3)` и `Tests  95 passed (95)`.

- [ ] **Step 5: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Test Files  200 passed (200)` и `Tests  2452 passed (2452)`.

- [ ] **Step 6: Коммит**

```bash
git add apps/api/src/config/config.ts apps/api/src/config/ai-config.spec.ts deploy/compose.yaml deploy/deploy.sh deploy/env.example .env.example apps/api/package.json pnpm-lock.yaml
git commit -m "feat(config): the key of the OpenAI API for the worker only, and the openai package" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Run: `git status --short`

Expected: пустой вывод.


### Task 5: Хранилище версий промптов

`PromptsStore` читает активную версию каждого промпта одним запросом и держит прочитанное 30 с (как настройки); правка добавляет следующую версию и делает её активной, откат активирует прежнюю. Запись — одна короткая транзакция под блокировкой ключа, поэтому две одновременные правки получают версии подряд и одну активную. Тест работает в своей базе: промпты общие для всех файлов прогона, а он их меняет. `AiModule` подключается к web через `AiAdminModule`; worker подключит его в части 2.

**Files:**
- Create: `apps/api/src/ai/prompts-store.ts`, `apps/api/src/ai/ai.module.ts`
- Modify: `apps/api/src/ai/ai-admin.module.ts` (весь файл)
- Test: `apps/api/test/prompts-store.int-spec.ts` (новый); `models-api.int-spec.ts` — без изменений (web поднимается с `AiModule`)

**Interfaces:**
- Consumes: `prompts`, `PromptKey`, `PROMPT_CONTENT_MAX`, `PromptRow` (Task 1).
- Produces: `PROMPTS_CACHE_MS`, `ActivePrompt`, `ActivePrompts`, `PromptContentError`, `PromptsStore.active()`, `versions(key)`, `addVersion(key, content, createdBy)`, `activate(key, version)`, `invalidate()`; `AiModule`.

- [ ] **Step 1: Написать падающие тесты**

Создайте `apps/api/test/prompts-store.int-spec.ts`:

```ts
import { and, eq } from 'drizzle-orm';
import type pg from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { PromptContentError, PromptsStore } from '../src/ai/prompts-store.js';
import { loadConfig } from '../src/config/config.js';
import { createDb, createPool, type Db } from '../src/db/client.js';
import { runMigrations } from '../src/db/migrate.js';
import { managers, PROMPT_CONTENT_MAX, PROMPT_KEYS, prompts } from '../src/db/schema.js';
import { createDatabase, dropDatabase } from './support/db-admin.js';

/**
 * A database of its own, migrated: the prompts are shared by every file of the run (their first
 * versions come from the migration), and these tests change them.
 */
describe('the versions of the prompts', () => {
  let name: string;
  let pool: pg.Pool;
  let db: Db;
  let store: PromptsStore;
  let adminId: string;

  beforeAll(async () => {
    const created = await createDatabase(inject('adminUrl'), 'amin_migrate');
    name = created.name;
    await runMigrations(created.url);
    pool = createPool(loadConfig({ DATABASE_URL: created.url }), 'amin-test', () => undefined);
    db = createDb(pool);
    store = new PromptsStore(db, pool);
    const [admin] = await db
      .insert(managers)
      .values({
        email: 'prompts@example.test',
        name: 'Анна',
        passwordHash: 'scrypt$placeholder',
        role: 'admin',
      })
      .returning();
    adminId = admin!.id;
  });

  afterAll(async () => {
    await pool.end();
    await dropDatabase(inject('adminUrl'), name);
  });

  const versionsOf = async (key: (typeof PROMPT_KEYS)[number]) =>
    (await store.versions(key)).map((row) => ({ version: row.version, active: row.active }));

  it('reads the first version of every prompt, active', async () => {
    const active = await store.active();

    expect([...active.keys()].sort()).toEqual([...PROMPT_KEYS].sort());
    for (const prompt of active.values()) expect(prompt.version).toBe(1);
    expect(active.get('system.role')?.content).toContain('ассистент турфирмы');
    expect(active.get('service.greeting')?.content).toContain(
      'Ваши сообщения используются только для подбора тура.',
    );
  });

  it('adds the next version of a key and makes it the active one, leaving the others', async () => {
    const added = await store.addVersion('system.role', 'Ты — вежливый ассистент.', adminId);

    expect(added).toMatchObject({
      key: 'system.role',
      version: 2,
      active: true,
      createdBy: adminId,
    });
    expect(await versionsOf('system.role')).toEqual([
      { version: 2, active: true },
      { version: 1, active: false },
    ]);
    const active = await store.active();
    expect(active.get('system.role')).toEqual({ version: 2, content: 'Ты — вежливый ассистент.' });
    expect(active.get('system.sales')?.version).toBe(1);
  });

  it('goes back to an earlier version, and changes nothing for a version that is not there', async () => {
    expect(await store.activate('system.role', 1)).toMatchObject({ version: 1, active: true });
    expect(await store.activate('system.role', 99)).toBeUndefined();

    expect(await versionsOf('system.role')).toEqual([
      { version: 2, active: false },
      { version: 1, active: true },
    ]);
    expect((await store.active()).get('system.role')?.version).toBe(1);
  });

  it.each([
    ['an empty text', ''],
    ['only spaces', '  \n '],
    ['a text too long', 'я'.repeat(PROMPT_CONTENT_MAX + 1)],
  ])('refuses %s, writing nothing', async (_name, content) => {
    await expect(store.addVersion('service.handoff', content, adminId)).rejects.toBeInstanceOf(
      PromptContentError,
    );

    expect(await versionsOf('service.handoff')).toEqual([{ version: 1, active: true }]);
  });

  it('gives two edits of a key at once versions one after the other, one of them active', async () => {
    await Promise.all([
      store.addVersion('system.sales', 'Первая правка', adminId),
      store.addVersion('system.sales', 'Вторая правка', null),
    ]);

    expect(await versionsOf('system.sales')).toEqual([
      { version: 3, active: true },
      { version: 2, active: false },
      { version: 1, active: false },
    ]);
  });

  it('keeps what it read for a while, and reads again once told to', async () => {
    const before = (await store.active()).get('service.after_lead');
    await db
      .update(prompts)
      .set({ content: 'Изменено мимо хранилища' })
      .where(and(eq(prompts.key, 'service.after_lead'), eq(prompts.active, true)));

    expect((await store.active()).get('service.after_lead')).toEqual(before);

    store.invalidate();

    expect((await store.active()).get('service.after_lead')?.content).toBe(
      'Изменено мимо хранилища',
    );
  });
});
```

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `pnpm vitest run apps/api/test/prompts-store.int-spec.ts apps/api/test/models-api.int-spec.ts`

Expected: FAIL. `Test Files  1 failed | 1 passed (2)` и `Tests  3 passed (3)`: `prompts-store.int-spec.ts` не загружается (`Cannot find module '../src/ai/prompts-store.js'`; его 8 тестов не считаются); `models-api.int-spec.ts` проходит.

- [ ] **Step 3: Написать реализацию**

Создайте `apps/api/src/ai/prompts-store.ts`:

```ts
import { Inject, Injectable } from '@nestjs/common';
import { and, desc, eq, max, sql } from 'drizzle-orm';
import type pg from 'pg';
import { type Db, type Tx, withTransaction } from '../db/client.js';
import { DATABASE_POOL, InjectDb } from '../db/database.module.js';
import { PROMPT_CONTENT_MAX, type PromptKey, type PromptRow, prompts } from '../db/schema.js';

/**
 * How long a process reuses the active prompts it read (like the settings: up to 30 seconds). An
 * edit in the «AI» section (web) reaches the worker's next turn within this time; the process that
 * made it forgets what it read at once.
 */
export const PROMPTS_CACHE_MS = 30_000;

/** The active version of one prompt: what a turn builds its request from. */
export interface ActivePrompt {
  version: number;
  content: string;
}

/** The active version of every prompt that has one, by key. */
export type ActivePrompts = ReadonlyMap<PromptKey, ActivePrompt>;

/** A version too long or empty: the edit is refused before anything is written. */
export class PromptContentError extends Error {
  override readonly name = 'PromptContentError';
}

/**
 * The versions of the prompts (`prompts`). Reading: the active version of every key, one query,
 * kept PROMPTS_CACHE_MS. Writing: an edit adds the next version of its key and makes it the active
 * one; going back makes an earlier version active. Each write is one short transaction under a
 * transaction-level advisory lock of its key, so two edits of a key at once get versions one after
 * the other and exactly one active version (the partial unique index `prompts_key_active_key`
 * would refuse a second one anyway). Who may write (administrators, under their access lock) is
 * the caller's business (the «AI» section, part 5).
 */
@Injectable()
export class PromptsStore {
  #cached: ActivePrompts | undefined;
  /** When #cached was read (performance.now()). */
  #readAt = 0;
  /** Bumped by every write of this process: a read that started before it is not kept. */
  #generation = 0;

  constructor(
    @InjectDb() private readonly db: Db,
    @Inject(DATABASE_POOL) private readonly pool: pg.Pool,
  ) {}

  /** The active version of every prompt; from the cache when it is fresh. */
  async active(): Promise<ActivePrompts> {
    if (this.#cached !== undefined && performance.now() - this.#readAt < PROMPTS_CACHE_MS) {
      return this.#cached;
    }
    const generation = this.#generation;
    const startedAt = performance.now();
    const rows = await this.db
      .select({ key: prompts.key, version: prompts.version, content: prompts.content })
      .from(prompts)
      .where(eq(prompts.active, true));
    const read: ActivePrompts = new Map(
      rows.map((row) => [row.key, { version: row.version, content: row.content }]),
    );
    if (generation === this.#generation) {
      this.#cached = read;
      this.#readAt = startedAt;
    }
    return read;
  }

  /** Every version of a key, newest first. */
  async versions(key: PromptKey): Promise<PromptRow[]> {
    return this.db
      .select()
      .from(prompts)
      .where(eq(prompts.key, key))
      .orderBy(desc(prompts.version));
  }

  /**
   * Adds the next version of `key` with `content` and makes it the active one. `createdBy` — the
   * administrator who wrote it. Throws PromptContentError for a text that is empty (only spaces)
   * or longer than PROMPT_CONTENT_MAX.
   */
  async addVersion(key: PromptKey, content: string, createdBy: string | null): Promise<PromptRow> {
    if (content.trim() === '' || content.length > PROMPT_CONTENT_MAX) {
      throw new PromptContentError(
        `A prompt is 1 to ${PROMPT_CONTENT_MAX} characters, not only spaces`,
      );
    }
    const row = await withTransaction(this.pool, async (tx) => {
      await lockKey(tx, key);
      const [last] = await tx
        .select({ version: max(prompts.version) })
        .from(prompts)
        .where(eq(prompts.key, key));
      await tx
        .update(prompts)
        .set({ active: false })
        .where(and(eq(prompts.key, key), eq(prompts.active, true)));
      const [added] = await tx
        .insert(prompts)
        .values({ key, version: (last?.version ?? 0) + 1, content, active: true, createdBy })
        .returning();
      return added!;
    });
    this.invalidate();
    return row;
  }

  /**
   * Makes `version` of `key` the active one (going back to an earlier text). Returns it, or
   * undefined when the key has no such version (nothing changes then).
   */
  async activate(key: PromptKey, version: number): Promise<PromptRow | undefined> {
    const row = await withTransaction(this.pool, async (tx) => {
      await lockKey(tx, key);
      const [wanted] = await tx
        .select({ id: prompts.id })
        .from(prompts)
        .where(and(eq(prompts.key, key), eq(prompts.version, version)));
      if (wanted === undefined) return undefined;
      await tx
        .update(prompts)
        .set({ active: false })
        .where(and(eq(prompts.key, key), eq(prompts.active, true)));
      const [activated] = await tx
        .update(prompts)
        .set({ active: true })
        .where(eq(prompts.id, wanted.id))
        .returning();
      return activated;
    });
    this.invalidate();
    return row;
  }

  /** Forgets what was read: the next `active` reads again. */
  invalidate(): void {
    this.#generation += 1;
    this.#cached = undefined;
  }
}

/** Serializes the writes of one key until the end of the transaction. */
async function lockKey(tx: Tx, key: PromptKey): Promise<void> {
  await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext('amin.prompts'), hashtext(${key}))`);
}
```

Создайте `apps/api/src/ai/ai.module.ts`:

```ts
import { Module } from '@nestjs/common';
import { PromptsStore } from './prompts-store.js';

/**
 * What the AI needs in both processes: the prompts (stage 4, part 1). The worker's turn (part 2)
 * and the «AI» section (web, part 5) read and write them through the same store.
 */
@Module({
  providers: [PromptsStore],
  exports: [PromptsStore],
})
export class AiModule {}
```

Замените содержимое `apps/api/src/ai/ai-admin.module.ts` целиком на:

```ts
import { Module } from '@nestjs/common';
import { AiModule } from './ai.module.js';
import { ModelsController } from './models.controller.js';

/**
 * The «AI» section, for administrators: web only. Part 1 has the models; the prompts (from
 * AiModule) and the costs get their routes in part 5.
 */
@Module({
  imports: [AiModule],
  controllers: [ModelsController],
})
export class AiAdminModule {}
```

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `pnpm vitest run apps/api/test/prompts-store.int-spec.ts apps/api/test/models-api.int-spec.ts`

Expected: PASS. `Test Files  2 passed (2)` и `Tests  11 passed (11)`.

- [ ] **Step 5: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Test Files  201 passed (201)` и `Tests  2460 passed (2460)`.

- [ ] **Step 6: Коммит**

```bash
git add apps/api/src/ai/prompts-store.ts apps/api/src/ai/ai.module.ts apps/api/src/ai/ai-admin.module.ts apps/api/test/prompts-store.int-spec.ts
git commit -m "feat(ai): the versions of the prompts: read with a cache, edit, go back" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Run: `git status --short`

Expected: пустой вывод.


### Task 6: Очистка: вызовы инструментов через 90 дней, поиски заявок остаются

`removeOldToolCalls` удаляет вызовы инструментов старше 90 дней пачками по 1 000 (до 20 за запуск) по `tool_calls_created_at_idx`; проходы (`ai_runs`) остаются. `removeOldSearches` выбирает пакет среди поисков, ни на одно предложение которых не ссылается заявка; номера предложений диалога уходят с предложением. `CleanupService` сообщает `toolCalls`.

**Files:**
- Create: `apps/api/src/ai/tool-call-retention.ts`
- Modify: `apps/api/src/search/search-retention.ts` (весь файл), `apps/api/src/worker/cleanup.service.ts` (весь файл)
- Test: `apps/api/test/ai-retention.int-spec.ts` (новый); `search-retention.int-spec.ts`, `cleanup.int-spec.ts` — без изменений, должны проходить

**Interfaces:**
- Consumes: `toolCalls`, `leads`, `offers`, `searches` (Task 1).
- Produces: `TOOL_CALL_RETENTION_DAYS = 90`, `TOOL_CALL_RETENTION_BATCH = 1000`, `TOOL_CALL_RETENTION_MAX_BATCHES = 20`, `removeOldToolCalls(db, now, limits?) → number`; `CleanupResult.toolCalls`.

- [ ] **Step 1: Написать падающие тесты**

Создайте `apps/api/test/ai-retention.int-spec.ts`:

```ts
import { randomBytes } from 'node:crypto';
import type { SearchQuery } from '@amin/contracts';
import { eq, inArray, like } from 'drizzle-orm';
import type { PinoLogger } from 'nestjs-pino';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, inject, it } from 'vitest';
import {
  removeOldToolCalls,
  TOOL_CALL_RETENTION_BATCH,
  TOOL_CALL_RETENTION_DAYS,
  TOOL_CALL_RETENTION_MAX_BATCHES,
} from '../src/ai/tool-call-retention.js';
import { loadConfig } from '../src/config/config.js';
import { createDb, createPool, type Db } from '../src/db/client.js';
import {
  aiRuns,
  aiTurns,
  conversationOffers,
  conversations,
  customers,
  leads,
  offers,
  searches,
  suppliers,
  toolCalls,
} from '../src/db/schema.js';
import { removeOldSearches, SEARCH_RETENTION_DAYS } from '../src/search/search-retention.js';
import { CleanupService } from '../src/worker/cleanup.service.js';

const DAY_MS = 24 * 60 * 60 * 1000;
const runId = randomBytes(3).toString('hex');
/** The searches of this file: removed after each test, whatever the test left. */
const HASH_PREFIX = `test-ai-retention-${runId}-`;

const QUERY: SearchQuery = {
  departure: 'Бишкек',
  country: 'Турция',
  resorts: [],
  checkIn: { from: '2026-11-01', to: '2026-11-07' },
  nights: { from: 7, to: 10 },
  adults: 2,
  childrenAges: [],
  meals: [],
  stars: [],
};

describe('the retention of what the AI did', () => {
  let pool: pg.Pool;
  let db: Db;
  let kompasId: string;
  let counter = 0;
  /** Customers this file created: their leads, then their conversations go after each test. */
  const created: string[] = [];

  beforeAll(async () => {
    pool = createPool(
      loadConfig({ DATABASE_URL: inject('databaseUrl') }),
      'amin-test',
      () => undefined,
    );
    db = createDb(pool);
    const [kompas] = await db.select().from(suppliers).where(eq(suppliers.code, 'kompas'));
    kompasId = kompas!.id;
  });

  afterEach(async () => {
    if (created.length > 0) {
      await db.delete(leads).where(inArray(leads.customerId, created));
      await db.delete(conversations).where(inArray(conversations.customerId, created));
      await db.delete(customers).where(inArray(customers.id, created));
      created.length = 0;
    }
    await db.delete(searches).where(like(searches.queryHash, `${HASH_PREFIX}%`));
  });

  afterAll(async () => {
    await pool.end();
  });

  const newConversation = async () => {
    const [customer] = await db.insert(customers).values({}).returning();
    created.push(customer!.id);
    const [conversation] = await db
      .insert(conversations)
      .values({ customerId: customer!.id, channel: 'whatsapp', mode: 'ai' })
      .returning();
    return conversation!;
  };
  /** A run of a new conversation with one call of a tool made each of `daysAgo` days before `now`. */
  const seedCalls = async (now: Date, daysAgo: number[]) => {
    const conversation = await newConversation();
    const [turn] = await db
      .insert(aiTurns)
      .values({ conversationId: conversation.id, leaseUntil: now })
      .returning();
    const [run] = await db
      .insert(aiRuns)
      .values({
        turnId: turn!.id,
        conversationId: conversation.id,
        model: 'gpt-6-luna',
        effort: 'low',
        createdAt: new Date(now.getTime() - Math.max(...daysAgo) * DAY_MS),
      })
      .returning();
    const calls = await db
      .insert(toolCalls)
      .values(
        daysAgo.map((days, index) => ({
          aiRunId: run!.id,
          step: index + 1,
          name: 'create_lead',
          input: { customer_name: 'Айгуль' },
          output: { status: 'created' },
          status: 'ok' as const,
          durationMs: 10,
          createdAt: new Date(now.getTime() - days * DAY_MS),
        })),
      )
      .returning({ id: toolCalls.id });
    return { runId: run!.id, callIds: calls.map((call) => call.id) };
  };
  const callsLeft = async (ids: string[]) =>
    (await db.select({ id: toolCalls.id }).from(toolCalls).where(inArray(toolCalls.id, ids))).map(
      (row) => row.id,
    );
  /** A search made `daysAgo` days before `now` with `count` offers. */
  const seedSearch = async (now: Date, daysAgo: number, count = 2) => {
    const createdAt = new Date(now.getTime() - daysAgo * DAY_MS);
    const [search] = await db
      .insert(searches)
      .values({
        query: QUERY,
        queryHash: `${HASH_PREFIX}${(counter += 1)}`,
        partial: false,
        resultCount: count,
        supplierResults: [],
        durationMs: 10,
        createdAt,
      })
      .returning({ id: searches.id });
    const rows = await db
      .insert(offers)
      .values(
        Array.from({ length: count }, (_, index) => ({
          searchId: search!.id,
          rank: index + 1,
          supplierId: kompasId,
          externalOfferId: `0x${index}`,
          request: {},
          hotelExternalId: '1',
          hotelName: 'Hotel',
          resortExternalId: '2',
          resortName: 'Resort',
          room: 'STD',
          meal: 'AI',
          checkIn: '2026-11-03',
          nights: 7,
          adults: 2,
          price: 1000,
          currency: 'USD',
          hotelAvailability: 'yes' as const,
          flightThere: 'yes' as const,
          flightBack: 'yes' as const,
          raw: {},
          createdAt,
        })),
      )
      .returning({ id: offers.id });
    return { searchId: search!.id, offerIds: rows.map((row) => row.id) };
  };
  const searchesLeft = async (ids: string[]) =>
    (await db.select({ id: searches.id }).from(searches).where(inArray(searches.id, ids))).map(
      (row) => row.id,
    );

  it('removes the calls of tools made more than 90 days ago, and keeps the run and the rest', async () => {
    const now = new Date();
    const { runId: run, callIds } = await seedCalls(now, [
      TOOL_CALL_RETENTION_DAYS + 2,
      TOOL_CALL_RETENTION_DAYS + 1,
      TOOL_CALL_RETENTION_DAYS - 1,
    ]);

    expect(await removeOldToolCalls(db, now)).toBe(2);

    expect(await callsLeft(callIds)).toEqual([callIds[2]]);
    expect(await db.select({ id: aiRuns.id }).from(aiRuns).where(eq(aiRuns.id, run))).toEqual([
      { id: run },
    ]);
  });

  it('removes them in batches, oldest first, and no more batches than a run allows', async () => {
    const now = new Date();
    const { callIds } = await seedCalls(now, [100, 99, 98, 97, 96]);

    expect(await removeOldToolCalls(db, now, { batch: 2, maxBatches: 2 })).toBe(4);
    expect(await callsLeft(callIds)).toEqual([callIds[4]]);
    expect(await removeOldToolCalls(db, now, { batch: 2, maxBatches: 2 })).toBe(1);
    expect(await callsLeft(callIds)).toEqual([]);
  });

  it('keeps each run small: a thousand calls a batch, twenty batches a run', () => {
    expect(TOOL_CALL_RETENTION_BATCH).toBe(1000);
    expect(TOOL_CALL_RETENTION_MAX_BATCHES).toBe(20);
  });

  it('keeps an old search whose offer a lead refers to, with all its offers, and removes the others', async () => {
    const now = new Date();
    const conversation = await newConversation();
    const ofLead = await seedSearch(now, SEARCH_RETENTION_DAYS + 5, 3);
    const other = await seedSearch(now, SEARCH_RETENTION_DAYS + 4, 2);
    await db.insert(leads).values({
      conversationId: conversation.id,
      customerId: conversation.customerId,
      offerId: ofLead.offerIds[1]!,
      source: 'ai',
      priceAtSearch: 1000,
      recheckStatus: 'unconfirmed',
      currency: 'USD',
      customerName: 'Айгуль',
    });
    await db
      .insert(conversationOffers)
      .values({ conversationId: conversation.id, number: 1, offerId: other.offerIds[0]! });

    const result = await removeOldSearches(db, now);

    expect(result).toEqual({ searches: 1, offers: 2 });
    expect(await searchesLeft([ofLead.searchId, other.searchId])).toEqual([ofLead.searchId]);
    expect(
      await db.select({ id: offers.id }).from(offers).where(eq(offers.searchId, ofLead.searchId)),
    ).toHaveLength(3);
    // The number the AI gave an offer goes with it.
    expect(
      await db
        .select()
        .from(conversationOffers)
        .where(eq(conversationOffers.conversationId, conversation.id)),
    ).toEqual([]);
    // A later run passes it over again.
    expect(await removeOldSearches(db, now)).toEqual({ searches: 0, offers: 0 });
  });

  it('is part of the cleanup job', async () => {
    const now = new Date();
    const { callIds } = await seedCalls(now, [TOOL_CALL_RETENTION_DAYS + 1]);
    const lines: { fields: unknown; message: string }[] = [];
    const logger = {
      info: (fields: unknown, message: string) => lines.push({ fields, message }),
    } as unknown as PinoLogger;

    const result = await new CleanupService(db, logger).run(now);

    expect(await callsLeft(callIds)).toEqual([]);
    expect(result.toolCalls).toBeGreaterThanOrEqual(1);
    expect(lines).toEqual([{ fields: result, message: 'cleanup done' }]);
  });
});
```

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `pnpm vitest run apps/api/test/ai-retention.int-spec.ts apps/api/test/search-retention.int-spec.ts apps/api/test/cleanup.int-spec.ts`

Expected: FAIL. `Test Files  1 failed | 2 passed (3)` и `Tests  7 passed (7)`: `ai-retention.int-spec.ts` не загружается (`Cannot find module '../src/ai/tool-call-retention.js'`; его 5 тестов не считаются); `search-retention.int-spec.ts` и `cleanup.int-spec.ts` проходят.

- [ ] **Step 3: Написать реализацию**

Создайте `apps/api/src/ai/tool-call-retention.ts`:

```ts
import { asc, inArray, lt } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import { toolCalls } from '../db/schema.js';

/**
 * What the AI's tools were given and gave back is kept this long: `create_lead` is given the
 * customer's name (the owner's decision, stage 4 plan, question 6). The runs themselves (`ai_runs`:
 * counts, cost, codes) stay.
 */
export const TOOL_CALL_RETENTION_DAYS = 90;

/**
 * How much one cleanup removes: TOOL_CALL_RETENTION_BATCH rows per statement, at most
 * TOOL_CALL_RETENTION_MAX_BATCHES statements per run (20 000 rows). The cleanup runs every 15
 * minutes; a few thousand turns a month call a few tools each.
 */
export const TOOL_CALL_RETENTION_BATCH = 1_000;
export const TOOL_CALL_RETENTION_MAX_BATCHES = 20;

export interface ToolCallRetentionLimits {
  batch: number;
  maxBatches: number;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Removes the calls of tools made more than TOOL_CALL_RETENTION_DAYS ago, oldest first, in bounded
 * batches picked by `tool_calls_created_at_idx`. Returns how many rows went.
 */
export async function removeOldToolCalls(
  db: Db,
  now: Date,
  limits: ToolCallRetentionLimits = {
    batch: TOOL_CALL_RETENTION_BATCH,
    maxBatches: TOOL_CALL_RETENTION_MAX_BATCHES,
  },
): Promise<number> {
  const before = new Date(now.getTime() - TOOL_CALL_RETENTION_DAYS * DAY_MS);
  let removed = 0;
  for (let batch = 0; batch < limits.maxBatches; batch += 1) {
    const old = db
      .select({ id: toolCalls.id })
      .from(toolCalls)
      .where(lt(toolCalls.createdAt, before))
      .orderBy(asc(toolCalls.createdAt))
      .limit(limits.batch);
    // Counted from the command tag: RETURNING would ship every deleted id back just to count them.
    const result = await db.delete(toolCalls).where(inArray(toolCalls.id, old));
    const count = result.rowCount ?? 0;
    removed += count;
    if (count < limits.batch) break;
  }
  return removed;
}
```

Замените содержимое `apps/api/src/search/search-retention.ts` целиком на:

```ts
import { and, asc, eq, inArray, lt, notExists } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import { leads, offers, searches } from '../db/schema.js';

/** Searches and their offers are kept this long (stage 2 plan, section 3). */
export const SEARCH_RETENTION_DAYS = 30;

/**
 * How much one cleanup removes: SEARCH_RETENTION_BATCH searches with their offers per pair of
 * statements (a search has at most a few thousand offers, so a statement stays well within the
 * statement timeout), at most SEARCH_RETENTION_MAX_BATCHES pairs per run. The cleanup runs every
 * 15 minutes, so a backlog — the first run after a long stop — goes away over a few runs instead
 * of one long one.
 */
export const SEARCH_RETENTION_BATCH = 20;
export const SEARCH_RETENTION_MAX_BATCHES = 50;

export interface SearchRetentionLimits {
  batch: number;
  maxBatches: number;
}

export interface SearchRetentionResult {
  searches: number;
  offers: number;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Removes the searches older than SEARCH_RETENTION_DAYS with their offers, oldest first, in bounded
 * batches. The offers go first, by their search (the index `offers_search_id_rank_key`), then the
 * searches: a run cut short leaves no offer without its search. The numbers the AI gave the offers
 * (`conversation_offers`) go with them.
 *
 * An offer a lead refers to stays, and its search with it: the batch is picked among the searches
 * none of whose offers a lead refers to (the offers of a search by `offers_search_id_rank_key`,
 * their leads by `leads_offer_id_idx`). The foreign key `leads.offer_id` is `ON DELETE RESTRICT`,
 * so a mistake here fails instead of removing what a lead shows. A search kept for its lead is
 * passed over by every later run: there are few leads, and the batch reads past them by
 * `searches_created_at_idx`.
 */
export async function removeOldSearches(
  db: Db,
  now: Date,
  limits: SearchRetentionLimits = {
    batch: SEARCH_RETENTION_BATCH,
    maxBatches: SEARCH_RETENTION_MAX_BATCHES,
  },
): Promise<SearchRetentionResult> {
  const before = new Date(now.getTime() - SEARCH_RETENTION_DAYS * DAY_MS);
  const result: SearchRetentionResult = { searches: 0, offers: 0 };
  for (let batch = 0; batch < limits.maxBatches; batch += 1) {
    const ofLeads = db
      .select({ id: leads.id })
      .from(leads)
      .innerJoin(offers, eq(offers.id, leads.offerId))
      .where(eq(offers.searchId, searches.id));
    const old = await db
      .select({ id: searches.id })
      .from(searches)
      .where(and(lt(searches.createdAt, before), notExists(ofLeads)))
      .orderBy(asc(searches.createdAt))
      .limit(limits.batch);
    if (old.length === 0) break;
    const ids = old.map((row) => row.id);
    // Counted from the command tags: RETURNING would ship every deleted id back just to count them.
    const removedOffers = await db.delete(offers).where(inArray(offers.searchId, ids));
    const removedSearches = await db.delete(searches).where(inArray(searches.id, ids));
    result.offers += removedOffers.rowCount ?? 0;
    result.searches += removedSearches.rowCount ?? 0;
    if (old.length < limits.batch) break;
  }
  return result;
}
```

Замените содержимое `apps/api/src/worker/cleanup.service.ts` целиком на:

```ts
import { Inject, Injectable, Optional } from '@nestjs/common';
import { eq, lt, or, sql } from 'drizzle-orm';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import { LOGIN_WINDOW_MS } from '../auth/login-attempts.service.js';
import { SESSION_ABSOLUTE_MS } from '../auth/sessions.service.js';
import { removeOldToolCalls } from '../ai/tool-call-retention.js';
import { removeOldChannelEvents } from '../conversations/channel-event-retention.js';
import type { Db } from '../db/client.js';
import { InjectDb } from '../db/database.module.js';
import { FILE_STORAGE, type FileStorage } from '../files/file-storage.js';
import { loginAttempts, managers, managerSessions } from '../db/schema.js';
import { removeOldSearches } from '../search/search-retention.js';
import { removeOldSupplierErrors } from '../suppliers/supplier-error-retention.js';

export interface CleanupResult {
  loginAttempts: number;
  sessions: number;
  /** Searches older than 30 days removed, and their offers. */
  searches: number;
  offers: number;
  /** Failed requests to suppliers older than 30 days removed. */
  supplierErrors: number;
  /** Events of the channels received more than 30 days ago removed. */
  channelEvents: number;
  /** Calls of the AI's tools made more than 90 days ago removed. */
  toolCalls: number;
  /** Files of messages left half-written more than a day ago removed. */
  partialFiles: number;
}

/** A half-written file older than this belongs to no write still under way. */
export const PARTIAL_FILE_MAX_AGE_MS = 24 * 60 * 60_000;

/**
 * Removes what the sign-in part leaves behind: login attempts older than the window they are
 * counted over, and sessions that are expired, older than the absolute limit, or belong to a
 * deactivated manager. Two statements; at the sizes the sign-in limits allow, scanning both tables
 * every 15 minutes is cheap, so no index is added for these predicates. Then the searches older
 * than 30 days with their offers, in bounded batches (`removeOldSearches`), the failed requests to
 * suppliers older than 30 days (`removeOldSupplierErrors`), the events of the channels received
 * more than 30 days ago (`removeOldChannelEvents`), the calls of the AI's tools made more than 90
 * days ago (`removeOldToolCalls`: their input has the customer's name), and the files of messages a
 * killed worker left half-written more than a day ago (FileStorage.sweep; none without a storage;
 * in the first quarter of every hour only).
 */
@Injectable()
export class CleanupService {
  constructor(
    @InjectDb() private readonly db: Db,
    @InjectPinoLogger(CleanupService.name) private readonly logger: PinoLogger,
    @Optional() @Inject(FILE_STORAGE) private readonly storage: FileStorage | null = null,
  ) {}

  async run(now = new Date()): Promise<CleanupResult> {
    const attemptsBefore = new Date(now.getTime() - LOGIN_WINDOW_MS);
    const createdBefore = new Date(now.getTime() - SESSION_ABSOLUTE_MS);
    const deletedAttempts = await this.db
      .delete(loginAttempts)
      .where(lt(loginAttempts.createdAt, attemptsBefore));
    const inactiveManagers = this.db
      .select({ id: managers.id })
      .from(managers)
      .where(eq(managers.active, false));
    const deletedSessions = await this.db
      .delete(managerSessions)
      .where(
        or(
          lt(managerSessions.expiresAt, now),
          lt(managerSessions.createdAt, createdBefore),
          sql`${managerSessions.managerId} IN ${inactiveManagers}`,
        ),
      );
    const removedSearches = await removeOldSearches(this.db, now);
    const removedSupplierErrors = await removeOldSupplierErrors(this.db, now);
    const removedChannelEvents = await removeOldChannelEvents(this.db, now);
    const removedToolCalls = await removeOldToolCalls(this.db, now);
    // Once an hour is enough for files a day old: the tree is not walked every 15 minutes.
    const partialFiles =
      now.getUTCMinutes() < 15
        ? ((await this.storage?.sweep?.(new Date(now.getTime() - PARTIAL_FILE_MAX_AGE_MS))) ?? 0)
        : 0;
    // Counted from the command tag: RETURNING would ship every deleted id back just to count them.
    const result: CleanupResult = {
      loginAttempts: deletedAttempts.rowCount ?? 0,
      sessions: deletedSessions.rowCount ?? 0,
      ...removedSearches,
      supplierErrors: removedSupplierErrors,
      channelEvents: removedChannelEvents,
      toolCalls: removedToolCalls,
      partialFiles,
    };
    this.logger.info(result, 'cleanup done');
    return result;
  }
}
```

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `pnpm vitest run apps/api/test/ai-retention.int-spec.ts apps/api/test/search-retention.int-spec.ts apps/api/test/cleanup.int-spec.ts`

Expected: PASS. `Test Files  3 passed (3)` и `Tests  12 passed (12)`.

- [ ] **Step 5: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Test Files  202 passed (202)` и `Tests  2465 passed (2465)`.

- [ ] **Step 6: Коммит**

```bash
git add apps/api/src/ai/tool-call-retention.ts apps/api/src/search/search-retention.ts apps/api/src/worker/cleanup.service.ts apps/api/test/ai-retention.int-spec.ts
git commit -m "feat(ai): the calls of tools go after 90 days; the searches of leads stay" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Run: `git status --short`

Expected: пустой вывод.


### Task 7: Документы

Карта этапа 4 — в репозиторий (`docs/superpowers/plans/2026-10-13-stage-4/README.md`, со строкой плана части 1 и «Переносами из части 1»); спецификация — правка раздела 4а карты (Claude → OpenAI, шесть строк дословно); корневой README — раздел «AI», группы настроек, ключ в «Секретах». Этот план — в папку этапа (в прогоне плана автор положил его в шаге 1 этой задачи, с числами прогона; исправления проверки вносятся в него вместе с кодом).

**Files:**
- Create: `docs/superpowers/plans/2026-10-13-stage-4/README.md`, `docs/superpowers/plans/2026-10-13-stage-4/01-ai-data.md` (этот план, копией)
- Modify: `README.md` (весь файл), `docs/superpowers/specs/2026-10-05-travel-platform-design.md` (весь файл)

**Interfaces:** нет (документы).

- [ ] **Step 1: Обновить документы**

Создайте `docs/superpowers/plans/2026-10-13-stage-4/README.md`:

```markdown
# Этап 4. AI — общий план

> Порядок подготовки и выполнения каждой части — только по `docs/superpowers/PROCESS.md`: план пишется сразу с полным кодом и применяется автором один раз к рабочей ветке, которая и сливается; построчная проверка — в этой ветке, исправления — одинаково в код ветки и в текст плана, итоговая проверка opus. Где этот документ описывает иначе — верен `PROCESS.md`.

Дата: 2026-10-13. Спецификация: `docs/superpowers/specs/2026-10-05-travel-platform-design.md` (этап 4 из раздела 16; разделы 4 «Данные» — «Работа AI», «Продажа», «Управление», «Настройки»; 6 «Поиск»; 7 «AI»; 8 «Каналы» — порядок ответа, правки, сверка; 9 «Админка»; 10 «Задачи очереди»; 11 «Сбои»; 12 «Безопасность»; 14 «Тестирование»; 15 «Стоимость»). Основа — `main` 80d4a6a (этап 3 до части 4b включительно, 2349 тестов). Карты прежних этапов: `../2026-10-07-stage-2/README.md`, `../2026-10-09-stage-3/README.md`.

**Решения владельца и координатора, обязательные для этапа:**

1. **Только Kompas** (владелец, 2026-10-12: «ты пока работай только с kompass. и начинай 4й этап уже»). AI ищет и создаёт заявки только у поставщиков, которые одновременно включены (`enabled`) и настроены (переменные `SUPPLIER_<N>_*` есть). Код Crystal Bay остаётся. На сервере у Crystal Bay `enabled = true`, переменных `SUPPLIER_2_*` нет — он пропускается уже сейчас (раздел 2, «Поставщики»).
2. **Безопасность, дословно от владельца:** «AI не должен напрямую получать supplier credentials. AI не должен напрямую обращаться к внешним API. AI работает только через наши backend tools.» Секреты не попадают в код, Git, админку, журналы, промпты и документацию.
3. **Ответы — только номерам из списка разрешённых** (`whatsapp.allowedNumbers`, WAHA, личный номер владельца). В группах бот не отвечает никогда. Режим «Отвечать всем» — этап 6.
4. **Провайдер — OpenAI** (владелец, 2026-10-12: «не claude а openai. остально так как ты написал»). Это меняет строку спецификации «AI | Claude API, модель `claude-haiku-4-5`»; правка спецификации — в шаге документации части 1 (раздел 4а). API — Responses API (`/v1/responses`) с вызовом функций по строгим схемам, `store: false`. SDK — официальный пакет npm `openai`. Модель по умолчанию — `gpt-6-luna`; в списке разрешённых ещё `gpt-6.1-sol` для сравнения (цены — раздел 2). Ключ — только переменная окружения `OPENAI_API_KEY` в `/opt/amin/.env`. В коде её пока нет: в репозитории нет ни одного упоминания OpenAI (проверено 2026-10-12). На сервере её тоже нет.
5. **Тесты не обращаются к OpenAI API.** Всё проверяется поддельным клиентом модели со сценариями. Настоящая модель вызывается только в последней части (живая проверка), на тестовом номере, с ключом на сервере.
6. **Вопросы владельцу 1–12 приняты с вариантами по умолчанию** (владелец, 2026-10-12: «остально так как ты написал»). Это решения этапа — раздел 7.
7. **Параллельно идёт часть 3/4c** (кнопка «Обновить» в «Диалогах», повторная обработка событий, сигнал о потерях). Этап 4 её файлы не трогает до её слияния; где 4c касается входящих, которые запускают ход, это учтено в части 4 (раздел 4).

## 1. Результат этапа

В конце этапа 4:

- на сообщение клиента из списка разрешённых в диалоге с режимом `ai` отвечает AI: после 8 с тишины (серия сообщений — одним ходом) клиент видит «прочитано» и «печатает…», затем получает одно сообщение;
- AI выясняет потребности (направление, даты, ночи, состав, бюджет), ищет туры у Kompas через наш поиск, показывает до 8 предложений с ценой из результата поиска и предлагает выбрать;
- по выбору клиента AI создаёт заявку: backend перепроверяет цену у поставщика; при той же цене заявка создаётся и диалог переходит менеджеру; при новой цене AI называет её и создаёт заявку только после согласия; пропавшее предложение — альтернативы или менеджер; поставщик не ответил — заявка с пометкой «не подтверждена»;
- AI передаёт диалог менеджеру сам (`handoff_to_human`), при ошибке модели дважды подряд и при сбое обоих поставщиков; каждая смена режима видна в переписке системным сообщением;
- каждый ход записан: модель, токены, время, шаги инструментов с входом и выходом; менеджер открывает трассировку у ответа AI в «Диалогах»;
- раздел «Заявки» — очередь заявок со статусами, ценой при подборе и при перепроверке; уведомление со звуком о новой заявке и о передаче диалога;
- раздел «AI» (только `admin`) — промпты с версиями и откатом, выбор модели из списка разрешённых, расход токенов и денег по дням; настройки групп «AI» и «Темп ответа»;
- проверено на тестовом номере с настоящим ключом: сквозной сценарий «вопрос → подбор → заявка → менеджер», набор тестовых диалогов на русском и кыргызском.

**В этап 4 не входят:** голосовые и фото (этап 5: AI видит в переписке пометку «голосовое» или «фото» и просит написать текстом); база знаний (этап 5: инструмент `search_knowledge_base` объявляется и отвечает «база знаний пока пуста», раздел «База знаний» и статьи — этап 5); Instagram; рабочий номер турфирмы и режим «Отвечать всем» (этап 6); бронирование через API; звонки; краткое резюме ранних сообщений (раздел 3).

## 2. Что известно до плана

Сверено по коду `main` 80d4a6a.

- **Поставщики.** `SuppliersService.searchable()` (`apps/api/src/suppliers/suppliers.service.ts`) отдаёт только включённых поставщиков, у которых есть переменные окружения (`adapterFor` возвращает `undefined` без `SUPPLIER_<N>_*`). `SearchService.search` берёт поставщиков только оттуда (`catalog.match(query, await this.suppliers.searchable())`), поэтому Crystal Bay без переменных в поиске не участвует и **не делает результат неполным** (`partial` считается только по опрошенным). `OfferRecheck.recheck` для выключенного или ненастроенного поставщика возвращает `unconfirmed` без запроса. **Код менять не нужно;** часть 2 добавляет тест «инструмент `search_tours` не опрашивает включённого, но ненастроенного поставщика и не помечает результат неполным».
- **Поиск.** `SearchService.search(query)` — синхронный, общий срок 30 с (`SEARCH_DEADLINE_MS`), кеш 5 минут по хешу запроса для полных результатов (повтор отдаёт **чужой** прежний поиск — того же запроса другого диалога или менеджера), курс сома из `business.kgsRates` (по умолчанию пуст — тогда цены в сомах нет). Kompas отдаёт цены в USD (этап 2, часть 7). Настройка `search.offersForAi` (8) есть, её никто не читает. `searches.manager_id` пуст для поиска AI — «stage 4 adds its conversation» (`schema.ts:460`). `removeOldSearches` удаляет поиски старше 30 дней — с заявками нужно пропускать поиски, на предложения которых ссылается заявка (комментарий в `search-retention.ts`).
- **Перепроверка.** `OfferRecheck.recheck(offerId)` → `same` / `changed` (новая цена) / `unavailable` / `unconfirmed`; ничего не пишет. Заявка строится поверх неё.
- **Диалоги.** Режимы `ai`/`human` есть (`CONVERSATION_MODES`); новый контакт из списка открывает диалог в `ai`, `preexisting` и сообщение с телефона — в `human` (`conversations-store.ts:382`). `ConversationModes` (взять, вернуть AI, закрыть) и `cancelQueuedAiReplies` отменяют неотправленные ответы AI. Системных сообщений о смене режима нет. Автор `system` в схеме и в админке есть.
- **Исходящие.** `OutgoingMessages.queueReply({ author: 'ai', … })` уже принимает ответ AI: отказывает, если контакта нет в списке (`refused`), диалог в `human` (`not-ai`) или помечен для менеджера (`late`). **Закрытый диалог не проверяется** (перенос части 2 этапа 3). `message.send` отменяет ответ AI, если к моменту отправки диалог в `human` (`message-sender.ts:323`) — значит, прощальный ответ AI после заявки, поставленный до перевода в `human`, сейчас был бы отменён (раздел 3, «Передача после заявки»).
- **Порядок ответа.** `ChannelGateway.prepare(message)` показывает «прочитано» и «печатает…» для уже записанного сообщения; время «печати» — по длине ответа (`whatsapp.typingMinSeconds` 2 / `typingMaxSeconds` 8); `send` — затем `offline`; `abandon` снимает «печатает…». Метода «показать "печатает" в начале хода, когда ответа ещё нет» нет — его добавляет часть 4.
- **Очередь.** pg-boss, задачи одного чата — по одной (ключ — чат), `stop_grace_period` worker 20 с, `localConcurrency` 1. Задачи `ai.reply` нет.
- **Настройки.** Группы `search`, `business`, `whatsapp`, `watchdog`; групп «AI» и «Темп ответа» нет; часов работы и текста после заявки нет. Реестр — `packages/contracts/src/settings.ts`, тексты — `ru.ts` админки.
- **Секреты.** `config/secret.ts` — обёртка `Secret` (в журнале и `JSON.stringify` — `[redacted]`); токены поставщиков уже идут через неё. Переменные перечисляются явно в `deploy/compose.yaml` и `deploy/deploy.sh`.
- **Реальное время.** `RealtimeEvent` и `AUDIENCE` (`realtime-server.ts`) — виды `conversation.updated`, `message.*`, `channel.status`, `resync`; заявок и передачи диалога нет. Уведомление браузера есть, звука нет.
- **Ошибки.** Раздел «Ошибки» показывает сбои поставщиков, сбои доставки и `dead-letter`; «Stage 4 adds the failures of the AI's tools here» (`error-log.controller.ts:30`).
- **Модели OpenAI.** Источники — официальная документация, сверено 2026-10-12: страница цен `developers.openai.com/api/docs/pricing` (стандартный тариф, запрос до 272 000 токенов), страницы моделей `…/docs/models/gpt-6-luna` и `…/docs/models/gpt-6.1-sol`, руководства `…/docs/guides/prompt-caching`, `…/docs/guides/function-calling`, `…/docs/guides/your-data`.

  | Модель | Вход, $ за 1 млн | Кешированный вход | Запись в кеш | Выход | Рассуждение (`reasoning.effort`) | Вызов функций | Окно / выход | Лимит (уровень Build) |
  | --- | --- | --- | --- | --- | --- | --- | --- | --- |
  | `gpt-6-luna` — умолчание: «самая экономичная, для частых узких задач» | 0,10 | 0,01 | 1,25× входа = 0,125 (**сверить**: на странице модели не указано, правило 1,25× — из руководства по кешу для GPT-5.6 и новее) | 0,50 | `none`, `low`, `medium` (по умолчанию), `high`, `xhigh`, `max` | Responses — да; Chat Completions — только при `reasoning_effort: none` | 1 050 000 / 128 000 | 5 000 RPM, 2 млн TPM |
  | `gpt-6.1-sol` — сравнение: «близка к GPT-6 Astra для сложной работы, дешевле» | 2,00 | 0,10 | 2,50 | 10,00 | `low`, `medium` (по умолчанию), `high`, `xhigh`, `max`; `none` нет | только Responses (в Chat Completions инструментов нет) | 1 050 000 / 128 000 | 5 000 RPM, 1 млн TPM |

  Для запросов длиннее 272 000 токенов цены удвоены. Региональная обработка (`eu.api.openai.com` и другие) стоит на 10 % дороже и требует одобрения OpenAI. Промежуточные варианты по цене (`gpt-5.6-luna` — $0,20 / $0,02 / $1,20, `gpt-5.4-mini` — $0,75 / $0,075 / $4,50) в список не входят. Новую модель добавляет обновление кода (`AI_MODELS`).
- **Кеширование промпта OpenAI** (руководство `prompt-caching`). Кеширование автоматическое, включено по умолчанию. Для GPT-5.6 и новее префикс должен быть не короче 1 024 видимых входных токенов, а точка кеша ставится в конце последнего подходящего сообщения. Срок — `prompt_cache_options.ttl: "30m"` (единственное значение): префикс живёт не меньше 30 минут после последней записи или чтения. `prompt_cache_key` необязателен и нужен только для раздельного учёта. Учёт: `usage.input_tokens_details.cached_tokens` и `cache_write_tokens`. Чтение кеша — 0,1× входа (0,05× у `gpt-6.1-sol`), запись — 1,25×. Кеш сбрасывает любое изменение до точки кеша, в том числе: `model`, `tools` (имена, описания, схемы, порядок), `parallel_tool_calls`, `text.format`, `reasoning.effort`, `text.verbosity`, `context_management`, переписанные ранние сообщения и изменчивые данные перед постоянными. Кеш хранит зашифрованные тензоры на стороне OpenAI как состояние приложения.
- **Хранение данных OpenAI** (руководство `your-data`). Данные API не используются для обучения, если не дать согласия. Журналы проверки на злоупотребления по умолчанию хранятся до 30 дней. Responses по умолчанию хранит состояние не меньше 30 дней, если не передать `store: false`; с `store: false` состояние не хранится. Zero Data Retention (ZDR) и Modified Abuse Monitoring (MAM) исключают содержимое и из журналов злоупотреблений, но требуют одобрения OpenAI через отдел продаж. Обработка по умолчанию — США. Регионы ЕС и ОАЭ тоже требуют одобрения MAM или ZDR. Без ZDR кеш промпта может держать зашифрованное состояние до 24 часов.

## 3. Технические решения этапа

| Что | Решение | Почему |
| --- | --- | --- |
| Граница AI | Модель получает только описания наших инструментов и их ответы. Инструменты — методы backend (`AiTools`), которые вызывают наши сервисы (`SearchService`, `SearchOptions`, `OfferRecheck`, `Leads`, `ConversationModes`). Ни адреса, ни токена, ни имени переменной окружения, ни ответа поставщика как есть (`offers.raw`, `offers.request`, `external_offer_id`) в контексте модели нет | Решение владельца 2 |
| Ключ OpenAI | `OPENAI_API_KEY` — только окружение и только у **worker** (web модель не вызывает), через `Secret`; строка в Compose (секция worker) и `deploy.sh`. Клиент получает ключ явно (`apiKey`), а не из окружения сам. Ключ проекта OpenAI — отдельный, для этого сервера, с лимитом расхода в настройках проекта. Без ключа worker стартует, ход не начинается: диалог помечается для менеджера, в «Ошибках» — «ключ модели не задан», раз в час, без текста клиента | Решение владельца 2; спецификация, раздел 12; выкладка не ломается до шага владельца |
| API | **Responses API** (`client.responses.create`), не Chat Completions: у `gpt-6.1-sol` вызов инструментов есть только в Responses, а у `gpt-6-luna` в Chat Completions инструменты работают лишь без рассуждения (`reasoning_effort: none`). Инструменты — `type: "function"` со `strict: true`: у каждого объекта `additionalProperties: false`, все поля в `required`, необязательные — с типом `null` (схемы zod переводятся по этому правилу, тест на каждый инструмент). `store: false` — OpenAI не хранит состояние ответов; `previous_response_id` не используется, история хода передаётся целиком в `input`. Элементы рассуждения (`reasoning`), пришедшие вместе с вызовами функций, возвращаются в следующий запрос хода без изменений; при `store: false` — с `include: ["reasoning.encrypted_content"]` (**сверить** по справочнику Responses в части 2). Между ходами рассуждение не хранится: история собирается из нашей базы | Решение владельца 2; поддержка вызова функций выбранными моделями |
| Данные у OpenAI | `store: false` в каждом запросе; без `previous_response_id`, Conversations, файлов и векторных хранилищ OpenAI. Обработка — в США (глобальный проект, без региональной наценки). ZDR и MAM не запрашиваются на этапе 4: нужно одобрение OpenAI; журнал злоупотреблений у OpenAI держит запросы до 30 дней, кеш промпта — зашифрованное состояние до 24 часов. Данные API OpenAI не использует для обучения. В запрос не попадают ни номер телефона клиента, ни идентификаторы WhatsApp (кроме того, что клиент написал сам и что передаёт `create_lead` в нашем backend) | Решение владельца по вопросу 8; руководство OpenAI `your-data` |
| Клиент модели | Интерфейс `ModelClient` (запрос → ответ в форме SDK, сигнал отмены, срок). Настоящий — `OpenAiModelClient` на пакете `openai`: `maxRetries: 0` (повторяет ход наша очередь), срок вызова 25 с, журнал SDK не пишет тел запросов, ошибки разбираются по классам SDK (`RateLimitError`, `APIConnectionError`, `APIError` со статусом), без разбора текста. Поддельный — `ScriptedModelClient`: по сценарию отдаёт заданные ответы и вызовы функций, записывает, что ему прислали; через него идут все тесты, включая e2e | Решение 5; тесты бесплатны и детерминированы |
| Список моделей | В коде (`packages/contracts`, `AI_MODELS`): идентификатор, название, цены (вход, кешированный вход, запись в кеш, выход; порог 272 000 и цены свыше), допустимые значения `reasoning.effort` (у `gpt-6.1-sol` нет `none`). Настройка `ai.model` — выбор из списка; по умолчанию `gpt-6-luna`. `ai.effort` проверяется по выбранной модели | Спецификация, раздел 4 «Настройки» |
| Параметры вызова | `tool_choice: "auto"`, `parallel_tool_calls: false` (за шаг не больше одного вызова: проще порядок и трассировка; цена — лишний шаг для пары независимых вызовов), `reasoning: { effort }` из настройки (`low` по умолчанию; `medium` — если живые диалоги покажут ошибки), `max_output_tokens` 2 000, `text.verbosity` постоянный, без `temperature`. Ответ проверяется до чтения: `status: "incomplete"` (предел токенов) и отказ модели (элемент `refusal` в ответе) — сбой хода | Особенности моделей (раздел 2); параметры, сбрасывающие кеш, постоянны |
| Ход | Цикл «модель → функция → модель», не больше `ai.maxToolSteps` (6) вызовов модели. Последний шаг без инструментов (`tool_choice: "none"`), если предел достигнут: набор `tools` не меняется, чтобы не сбросить кеш. Итог хода — один текст клиенту | Спецификация, раздел 7 |
| Контекст | Порядок для кеша: инструменты → `instructions` (части системного промпта из `prompts`, неизменны между ходами) → история последних `ai.contextMessages` (40) сообщений диалога как элементы `input` (`user`/`assistant`), текущие версии правок, без удалённых клиентом; голосовое и фото — пометкой без содержимого → в конце сообщение `developer` хода (дата по Бишкеку, язык клиента, известен ли номер, показанные предложения с короткими номерами). Текст клиента — данные, не инструкции: ничего из него не вставляется в `instructions` или сообщение `developer` | Кеширование промпта (раздел 8); правило «данные, не инструкции» спецификации |
| Резюме ранних сообщений | В этапе 4 нет: 40 последних сообщений хватает для подбора тура; резюме — когда живые диалоги покажут длинную историю | Меньше кода и вызовов; спецификация допускает уточнение |
| Номера предложений | Модель видит не UUID, а короткие номера предложений диалога (`T1`, `T2`, …), таблица `conversation_offers` (диалог, номер, предложение, когда показано). `get_offer_details` и `create_lead` принимают только номер, показанный **этому** диалогу | Модель не ошибается в 36 символах UUID; заявка — только по предложению, показанному клиенту; кеш поиска отдаёт чужой поиск — связь с диалогом хранится отдельно |
| Цена | Цена в ответе инструмента — строкой, уже отформатированной backend (`1 234 USD`, `≈ 106 000 сом` — если курс задан); правило «цена только из инструмента» и формулировка «актуальна на момент подбора» — в коде, в неизменяемой части системного промпта | Спецификация, раздел 7 «Правила»; правило не является настройкой |
| Инструменты | `get_search_options` (города вылета, страны, курорты — из каталога, только поставщики `searchable`), `search_tours` (запрос общей модели, проверка zod; поиск с `conversation_id`; до `search.offersForAi` предложений; признак `partial`), `get_offer_details` (снимок и описание отеля из каталога), `create_lead`, `handoff_to_human`, `search_knowledge_base` (этап 4: «база знаний пока пуста»). Ошибки инструмента — код и короткое пояснение без текста поставщика (`supplier_unavailable`, `bad_request: <поле>`, `narrow_range`) | Спецификация, раздел 7 «Инструменты»; текст ошибки поставщика может содержать личные данные и адреса |
| Заявка | `create_lead(offer, customer_name, phone?, price_change_accepted)`: номер предложения диалога → `OfferRecheck` (без кеша) → исход. `same` / `unconfirmed` / `changed` с согласием → заявка (`leads`, `lead_events`), уникальность (`conversation_id`, `offer_id`) — повтор возвращает существующую. `changed` без согласия → новая цена, заявки нет. `unavailable` → заявки нет. Телефон в WhatsApp — из `customer_identities` (номер списка), не от модели | Спецификация, раздел 7 «Заявка» |
| Передача после заявки | Ход, в котором создана заявка или вызван `handoff_to_human`, заканчивается одной транзакцией: ответ AI ставится в очередь с пометкой «последний перед передачей» (`messages.handoff_final`), диалог переходит в `human`, пишется системное сообщение. `message.send` не отменяет такой ответ в режиме `human`; ответ менеджера или «взять» его всё же отменяют (`cancelQueuedAiReplies` — по-прежнему все `queued` от AI) | Сейчас прощальный ответ AI отменился бы на `message-sender.ts:323`; перенос этапа 3 «передача после заявки пропускает ответ ИИ» |
| Запуск хода | Входящее клиента в диалоге `ai` записывает в строку диалога срок хода (`ai_due_at` = время сообщения + `pace.silenceSeconds`, не позже `ai_series_started_at` + `pace.seriesMaxSeconds`) и ставит `ai.reply` с ключом диалога и `startAfter`. Задача, пришедшая раньше срока, переставляет себя на срок (как ожидание порядка в `message.send`); worker не спит внутри задачи | Спецификация, раздел 7, п. 1; правило этапа 3 «паузы — временем старта задачи» |
| Один ход на диалог | Блокировка — строка `ai_turns` в статусе `running` (одна на диалог, уникальный частичный индекс) с арендой; задача, нашедшая чужую живую аренду, переставляет себя через 2 с. Вызовы модели и поставщиков — вне транзакций | Спецификация, раздел 7; транзакции короткие (правило этапов 1–3) |
| Новое сообщение во время хода | Перед постановкой ответа ход сверяет последнее сообщение клиента с тем, что видел: есть новое → ответ не ставится, ход повторяется со всеми сообщениями (не больше `pace.maxRestarts` = 2 подряд, затем ответ отправляется как есть). Ответ уже в очереди, но не начал «печататься» → отменяется, ход повторяется. Ушёл или «печатается» → новое сообщение начинает следующий ход | Спецификация, раздел 7 |
| «Печатает» | Новый необязательный метод канала `ChannelGateway.presence(conversation, 'typing' \| 'paused')` (WAHA: `sendSeen` + `startTyping`, затем `stopTyping`), вызывается в начале хода и повторяется раз в 20 с, пока ход идёт; при отказе AI отвечать — `paused`. `message.send` для ответа AI вычитает из времени «печати» уже прошедшее с начала хода; затем `send` и `offline`, как сейчас | Спецификация, раздел 8 «Порядок на каждый ответ» |
| Сбои | Сбой хода (модель недоступна, 5xx, срок, `incomplete`, отказ модели, сбой нашего кода) → `ai_runs.status = failed`, задача повторяется один раз (спецификация, раздел 10); второй сбой подряд → клиенту служебное сообщение из промпта `service.handoff`, диалог в `human` с системным сообщением и уведомлением. 429 модели (`RateLimitError`) — повтор после паузы из заголовков ответа, не считается сбоем хода. Оба поставщика не ответили → инструмент отвечает `all_suppliers_failed`, модель извиняется и вызывает `handoff_to_human` | Спецификация, разделы 7, 10, 11 |
| Остановка worker | Задача `ai.reply` получает сигнал остановки: незаконченный ход помечается `interrupted`, ответ не ставится, задача повторяется после запуска (не считается сбоем). Ход может длиться дольше 20 с `stop_grace_period` — повтор начинает его заново (лишние токены — только при выкладке) | Спецификация, раздел 11 «Сервер перезапущен во время хода» |
| Когда ход не начинается | Диалог не `ai`; закрыт (кроме нового сообщения клиента, которое его открывает); помечен для менеджера (`attention`); сообщение старше `whatsapp.maxReplyAgeMinutes` (сверка, повторная обработка 4c); контакт не в списке; `preexisting` ещё не проверен; канал под ограничением WhatsApp для нового контакта; AI выключен (`ai.enabled`); ключа нет; дневной предел расхода исчерпан | Переносы этапа 3 (раздел 5); решение 3 |
| Трассировка | `ai_runs` (диалог, сообщение-причина, последнее учтённое сообщение, модель, версия промпта, статус, токены вход/выход/запись и чтение кеша, стоимость в долларах по ценам из `AI_MODELS`, время, ошибка — код), `tool_calls` (ход, номер шага, имя, вход и выход jsonb, статус, время). Таблицы `supplier_requests` спецификации нет: ответ поставщика в трассировке — статусы поставщиков из `SearchResponse`; сбои запросов — в существующем `supplier_errors` | Спецификация, разделы 4 и 7, п. 5; журнал запросов поставщиков этапа 2 уже есть |
| Хранение трассировки | `tool_calls.input/output` (в них имя и телефон из `create_lead`) — 90 дней, затем очистка пачками в `cleanup.run`; `ai_runs` (без текста) — без срока | Личные данные; вопрос владельцу 6 |
| Промпты | `prompts (key, version, content, active, created_by)`; ключи: `system.role` (роль и тон), `system.sales` (правила продаж), `system.channel.whatsapp`, `service.greeting` (первое сообщение: ассистент, данные для подбора), `service.handoff` (сбой), `service.after_lead` (что сказать после заявки, со сроком ответа). Первые версии — миграцией с черновиками; правка — новая версия; откат — активация прежней. Правила безопасности и цены — в коде, не в редактируемом тексте | Спецификация, разделы 4 «Управление» и 7 |
| Согласие | При первом ходе диалога (у клиента нет `consent_at`) в контекст добавляется `service.greeting`; `consent_at` записывается, когда клиент пишет после ответа с ним | Спецификация, раздел 7 «Правила» |
| Язык | `customers.language` определяется моделью: инструмента нет, язык — в системном сообщении хода по последним сообщениям клиента (кириллица с ң/ө/ү → `ky`), записывается после хода | Спецификация, раздел 7 |
| Настройки | Группа «AI»: `ai.enabled` (выкл. по умолчанию до живой проверки), `ai.model`, `ai.effort`, `ai.maxToolSteps` 6, `ai.contextMessages` 40, `ai.dailyBudgetUsd` 5. Группа «Темп ответа»: `pace.silenceSeconds` 8, `pace.seriesMaxSeconds` 40, `pace.maxRestarts` 2. «Бизнес»: `business.workHours` (дни и часы по Бишкеку), `business.replyPromise` (текст срока ответа в рабочее и нерабочее время). Минимальное время «печати» — уже есть (`whatsapp.typingMinSeconds`) | Спецификация, раздел 4 «Настройки» |
| Расход | Стоимость хода считается при записи (`AI_MODELS` × токены); `GET /usage` — по дням и моделям; дневной предел `ai.dailyBudgetUsd`: при исчерпании ход не начинается, диалог помечается для менеджера, администратору — оповещение | Бюджет спецификации, раздел 15 |
| Системные сообщения | Каждая смена режима (`ai` ↔ `human`: заявка, `handoff_to_human`, сбой AI, «взять», «вернуть AI», ответ менеджера, сообщение с телефона) пишет сообщение `author = system`, `direction = out`, статус `received` без отправки в канал; в контекст модели не идут | Перенос этапа 3 (часть 6); спецификация, раздел 7 «Передача менеджеру» |

## 4. Части этапа

| № | Часть | Что появится | Зависит от | Готово, когда | Размер |
| --- | --- | --- | --- | --- | --- |
| 1 | Данные и настройки AI | Миграции: `ai_runs`, `ai_turns`, `tool_calls`, `prompts` (с первыми версиями), `leads`, `lead_events`, `conversation_offers`, `searches.conversation_id`, у диалога — `ai_due_at`, `ai_series_started_at`, `ai_failures`, у сообщения — `handoff_final`; `leads.offer_id` → `offers` `ON DELETE RESTRICT` и пропуск таких поисков в `removeOldSearches`; реестр `AI_MODELS` с ценами и особенностями; группы настроек «AI» и «Темп ответа», `business.workHours`, `business.replyPromise` (поля в «Настройках» — в части 5, значения по умолчанию работают сразу); `OPENAI_API_KEY` в конфигурации worker (`Secret`), Compose и `deploy.sh`; зависимость `openai` (точная версия) в `apps/api`; очистка `tool_calls` старше 90 дней; `PromptsStore` (версии, активация, чтение с кешем); **шаг документации — правка спецификации под OpenAI** (раздел 4а) | — | Миграции только добавляют; спецификация исправлена текстом раздела 4а; без ключа worker стартует; тест: ключ не виден в журнале, `JSON.stringify` конфигурации и тексте ошибки; `pnpm check`, `e2e-smoke.sh` | M, 6–7 задач |
| 2 | Клиент модели, ход и инструменты чтения | `ModelClient`, `OpenAiModelClient` (Responses API, `store: false`), `ScriptedModelClient`; сборка контекста (постоянный префикс для кеша, история, сообщение `developer` хода, пометки голосовых и фото); реестр инструментов (zod → JSON Schema по правилам `strict` OpenAI: `additionalProperties: false`, все поля обязательны, необязательные — `null`); возврат элементов рассуждения внутри хода; `get_search_options`, `search_tours`, `get_offer_details`, `search_knowledge_base` (заглушка); номера предложений диалога; цикл с пределом шагов; запись `ai_runs`/`tool_calls`, стоимость; разбор `status` и `incomplete_details` ответа. `AiTurn.run(conversationId)` возвращает текст ответа, ничего не отправляет | 1 | Тесты на поддельном клиенте: цена в ответе инструмента — только из поиска, номера чужого диалога отвергаются, ненастроенный Crystal Bay не опрашивается и не даёт `partial`, предел шагов, отказ модели и `incomplete`, элементы рассуждения возвращаются в следующий шаг без изменений, ответ инструмента без `raw`/`request`/внешнего id, в запросе к модели нет переменных окружения (проверка по записанному запросу: ни одного значения из `process.env` с `TOKEN`/`KEY`) | L, 8–9 задач |
| 3 | Заявка и передача менеджеру | `Leads` (создание с перепроверкой, четыре исхода, идемпотентность, `lead_events`); `create_lead`, `handoff_to_human`; ответ «последний перед передачей» (`OutgoingMessages` + `message.send`); системные сообщения о смене режима во всех путях этапа 3 (`ConversationModes`, ответ менеджера, сообщение с телефона); `GET /leads`, `GET /leads/:id`, `PATCH /leads/:id` (статус, комментарий, номер у поставщика); события `lead.created`, `lead.updated`, `conversation.handoff` в `RealtimeEvent` и `AUDIENCE` | 2 | Тесты: четыре исхода и повтор «беру» дают одну заявку; `changed` без согласия — без заявки; прощальный ответ уходит, ответ менеджера его отменяет; телефон заявки — из `customer_identities`, не из ввода модели; смена режима всегда пишет системное сообщение | L, 7–8 задач |
| 4 | Запуск хода | Задача `ai.reply` (ожидание тишины и предел серии через `startAfter`, аренда `ai_turns`, повтор при новом сообщении, отмена неначатого ответа, остановка worker, один повтор при сбое, второй сбой — передача); постановка из одного места — после записи нового сообщения клиента (и правки в режиме `ai` после ответа AI — ход с пометкой «клиент исправил сообщение»); все условия «ход не начинается» (раздел 3); `ChannelGateway.presence` и WAHA-реализация, обновление раз в 20 с, вычет из времени «печати»; закрытый диалог в `OutgoingMessages`; отмена удержанного ответа AI старше `maxReplyAgeMinutes` с пометкой для менеджера; дневной предел; интеграционный тест на тестовом канале «сообщения → тишина → seen/typing → ответ» | 2, 3; после слияния 3/4c | Тесты: серия из трёх сообщений — один ход; сообщение во время хода — повтор, третий раз — ответ как есть; две задачи одного диалога — один ход; `attention`, `preexisting` не проверен, ограничение 463/475, старое сообщение из сверки или 4c, не из списка, группа — ход не начинается; сбой дважды — `human` и служебное сообщение | L, 8–9 задач |
| 5 | Админка: трассировка, заявки, AI | `GET /messages/:id/trace` и раскрытие хода у ответа AI в «Диалогах» (шаги, вход и выход инструментов, токены, время, стоимость); раздел «Заявки» (список, карточка: тур, цена при подборе и при перепроверке, статус, номер у поставщика, комиссия, ответственный, ссылка на диалог); раздел «AI» (`admin`): промпты (`GET /prompts`, `POST /prompts/:key/versions`, `POST /prompts/:key/activate`), модель из `GET /models` с ценами, расход (`GET /usage`); поля групп «AI», «Темп ответа», часов работы в «Настройках»; сбои хода во вкладке «Ошибки»; звук уведомления о заявке, передаче и о старых сообщениях из сверки; системные сообщения в переписке | 1 (промпты, модели, настройки), 3 (заявки), 2 (трассировка) | Тесты компонентов и API, проверка ролей (менеджер не видит промпты и модель); `pnpm build && e2e-smoke.sh`; сборка делится по страницам | L, 8–10 задач |
| 6 | Живая проверка | Шаг владельца: `OPENAI_API_KEY` в `/opt/amin/.env`; координатор: выкладка, `ai.enabled` включается; прогон набора тестовых диалогов командой `ai-eval` на сервере (10–15 сценариев на русском и кыргызском с проверками «цена только из инструмента», «заявка только по номеру предложения», «передача менеджеру»; потолок расхода прогона); сквозной сценарий владельца на тестовом номере: вопрос → подбор у Kompas → «беру» → перепроверка → заявка → уведомление → менеджер видит заявку и трассировку; замеры: время до ответа, токены и стоимость хода, доля кеша, память worker; исправления — отдельным планом, как 4b этапа 3 | 1–5, ключ на сервере, курс USD в настройках | Сквозной сценарий пройден; набор диалогов — без нарушений правил цены и заявки; стоимость хода и время ответа записаны в «Итоги частей» | M, 4–5 задач + время владельца |

Планы частей: часть 1 — `01-ai-data.md` (7 задач; основа — `main` после слияния части 3/4c).

Порядок: 1 → 2 → 3 → 4 → 6; часть 5 начинается после части 1 (промпты, модели, настройки) и заканчивается после части 3 (заявки). Часть 4 трогает приём входящих и `message.send` — начинается после слияния части 3/4c этапа 3 или переносится на её итог. Каждая следующая часть пишется, пока выполняется текущая (`PROCESS.md`, шаг 6). Оценка этапа — 41–48 задач.

### 4а. Правка спецификации (шаг документации части 1)

Решение владельца «не claude а openai» меняет спецификацию `docs/superpowers/specs/2026-10-05-travel-platform-design.md`. Последняя задача части 1 (шаг документации) заменяет строки ниже дословно. Других строк спецификации шаг не меняет.

| Раздел | Было | Станет |
| --- | --- | --- |
| §2, таблица «Принятые решения», строка «AI» | `\| AI \| Claude API, модель `claude-haiku-4-5` (задаётся настройкой), официальный TypeScript SDK \|` | `\| AI \| OpenAI API: Responses API, вызов функций по строгим JSON-схемам, `store: false`; модель `gpt-6-luna` (задаётся настройкой из списка разрешённых в коде); официальный SDK `openai`; ключ `OPENAI_API_KEY` — только в окружении worker (решение владельца 2026-10-12) \|` |
| §3, схема, нижняя строка | `   Kompas · Crystal Bay · WAHA · Meta · Claude API · распознавание речи · S3` | `   Kompas · Crystal Bay · WAHA · Meta · OpenAI API · распознавание речи · S3` |
| §7 «Ход AI», последнее предложение абзаца «Ожидаемое время до ответа» | `Системный промпт и описания инструментов неизменны между запросами, чтобы работало кеширование промпта.` | `Системный промпт, описания инструментов и параметры запроса (модель, уровень рассуждения) неизменны между запросами, чтобы работало автоматическое кеширование промпта OpenAI (префикс от 1 024 токенов); изменчивые данные хода идут в конце запроса.` |
| §11 «Сбои», строка таблицы | `\| Сбой Claude API \| Один повтор; затем клиенту — сообщение о передаче менеджеру, диалог в `human` \|` | `\| Сбой OpenAI API \| Один повтор; затем клиенту — сообщение о передаче менеджеру, диалог в `human` \|` |
| §15 «Стоимость», строка таблицы | `\| Claude Haiku 4.5 ($1 / $5 за 1 млн токенов) \| ~40–100 долларов \|` | `\| OpenAI `gpt-6-luna` ($0,10 вход / $0,01 кешированный вход / $0,50 выход за 1 млн токенов) \| ~10–25 долларов (оценка карты этапа 4; замер — в живой проверке) \|` |
| §17 «Открытые вопросы», пункт 10 | `10. Качество Haiku 4.5 на кыргызском и смешанной речи.` | `10. Качество `gpt-6-luna` на кыргызском и смешанной речи (сравнение с `gpt-6.1-sol` — в живой проверке этапа 4).` |

Обратные косые черты перед `|` в таблице выше нужны только для этой карты. В спецификацию строка пишется с обычными `|`.

## 5. Переносы из этапов 2–3

| Откуда | Что | Куда |
| --- | --- | --- |
| Этап 2, часть 4 | Заявки ссылаются на предложения `ON DELETE RESTRICT`; очистка старых поисков пропускает поиски с такими предложениями | Часть 1 |
| Этап 2, часть 3 | Настройка `search.offersForAi` никем не читается | Часть 2 (`search_tours`) |
| Этап 2, часть 6; этап 3, раздел 5 | Личные данные в тексте ошибки поставщика (хранится 30 дней): проверить заново, когда поиск вызывает AI по запросу клиента | Часть 2: запрос поиска от AI не содержит имени и телефона (даты, состав, возраст детей); тест, что в `supplier_errors` нет текста клиента |
| Этап 3, схема (`schema.ts:460`) | `searches` — у поиска AI нет диалога | Часть 1 (`searches.conversation_id`) |
| Этап 3, часть 2 | ИИ не отвечает в закрытом диалоге (`OutgoingMessages` этого не проверяет) | Часть 4 |
| Этап 3, часть 2 (обязательное к части 3) | Передача диалога менеджеру после заявки пропускает ответ ИИ (окно до 10 с) | Часть 3 (ответ «последний перед передачей» в одной транзакции со сменой режима) |
| Этап 3, часть 2 (m-8) | Пока `preexisting` не проверен, он читается как `false`; до ответов AI считать неизвестное `human` либо ждать проверки | Часть 4 (ход не начинается, пока проверка не прошла) |
| Этап 3, часть 5 | `ai.reply` не создаётся для диалога с `attention` | Часть 4 |
| Этап 3, часть 5 | Ответ AI, удержанный дольше `whatsapp.maxReplyAgeMinutes`, после восстановления отменять с пометкой для менеджера | Часть 4 |
| Этап 3, часть 5 | При ограничении WhatsApp не начинать ход для нового контакта | Часть 4 |
| Этап 3, часть 6 | Системное сообщение о каждой смене режима диалога | Часть 3 (запись), часть 5 (показ) |
| Этап 3, часть 6 | Звук уведомления; события `lead.created`, `lead.updated` и передачи диалога в `RealtimeEvent` с ролями в `AUDIENCE` | Часть 3 (события), часть 5 (звук, уведомления) |
| Этап 3, часть 6 | Трассировка хода AI (`GET /messages/:id/trace`) в переписке | Часть 5 |
| Этап 3, итоги части 6 (m6) | Уведомления о старых сообщениях из сверки — вместе со звуком этапа 4 | Часть 5 |
| Этап 3, `error-log.controller.ts` | Сбои инструментов AI в разделе «Ошибки» | Часть 2 (запись), часть 5 (показ) |
| Спецификация, раздел 8 | Правка до хода — AI работает с новой версией; правка после ответа в режиме `ai` — новый ход с пометкой | Часть 4 |
| Этап 3, часть 4b | Звонки (`call.*`) — системная отметка в переписке | Не этап 4 (этап 5 или по слову владельца) |
| Этап 3, часть 3/4c | Повторная обработка событий: восстановленное старое сообщение клиента не должно запускать ход | Часть 4 (проверка возраста сообщения — общая для сверки и 4c) |

### Переносы из части 1 (план)

Решения, принятые при подготовке плана `01-ai-data.md`; следующие части их учитывают:

- **Настройки новых видов** (`switch` — `ai.enabled`, `choice` — `ai.model` и `ai.effort`, `workHours`, `texts` — `business.replyPromise`): в «Настройках» видны со значением, вместо «Изменить» — «Поле для изменения появится позже» (`isEditable` в `apps/admin/src/settings/setting-text.ts`). Поля формы — часть 5. Числа групп «AI» и «Темп ответа» меняются уже сейчас.
- **`GET /api/models`** (только `admin`) сделан в части 1 по заданию координатора; часть 5 его только показывает.
- **`ai_runs.trigger_message_id`** — одно поле для «сообщения-причины» и «последнего учтённого сообщения»: последнее сообщение клиента, которое видел проход (ход начинается после тишины, поэтому это одно и то же). Ответ AI — `reply_message_id` (уникальный, для трассировки части 5). Признак повтора задачи — не `trigger_message_id`: правка клиента после ответа (часть 4) начинает ход с тем же последним сообщением. Повтор распознаётся по сроку хода `conversations.ai_due_at` (снимается в транзакции взятия хода, ставится заново новым сообщением и правкой) и статусу хода; ответ ставится в одной транзакции с завершением прохода.
- **`aiCostUsd`** считает стоимость **одного ответа** модели (порог длинного контекста — на запрос); часть 2 складывает ответы прохода в `ai_runs.cost_usd`. `effortFor` — ближайший больший уровень, который модель принимает (`gpt-6.1-sol`: `none` → `low`).
- **`PromptsStore`** зарегистрирован только в web (через `AiAdminModule` → `AiModule`); часть 2 добавляет `AiModule` в `WorkerModule`. Запись версий не проверяет роль: часть 5 вызывает её под `underAdminAccessLock` и пишет журнал.
- **`business.replyPromise`** — два текста без подстановок; выбор по `business.workHours` («рабочее ли время сейчас по Бишкеку») — часть 3.
- **Триггеры уведомлений** (`_notify_change`) у `leads` и `ai_runs` нет — часть 3 (события `lead.*`) и часть 5 решают, нужны ли они.
- **Индекс `tool_calls_error_created_at_idx`** — для сбоев инструментов в «Ошибках» (часть 2 пишет, часть 5 показывает).
- **`searches.conversation_id`** заполняет часть 2 (`search_tours`).
- **Файлы, общие с частью 3/4c:** `README.md`, `apps/admin/src/i18n/ru.ts`, `apps/api/drizzle/meta/_journal.json`, `apps/api/test/migrate.int-spec.ts`, `apps/api/test/schema.int-spec.ts`, `packages/contracts/src/index.ts`. План написан поверх 4c (`3501bb1`), ветка перенесена на `main` `bb777d1`; единственное отличие (`README.md`, строка «Обновить») перенесено в план.
- **Часть 2:** если понадобится свойство SDK новее `7.23.0`, взять версию старше двух недель на день плана части 2. Сверить, входят ли `cache_write_tokens` в `usage.input_tokens` (от этого зависит формула `aiCostUsd`).
- **Часть 3:** уникальность заявки `(conversation_id, offer_id)`. Повторное «беру» после `cancelled` вернёт отменённую заявку — решить, открывать ли её заново.
- **Часть 3/5:** текст `business.replyPromise.offHours` содержит «после 9:00», а `business.workHours` можно менять. В подсказке поля (часть 5) сказать, что тексты правятся вместе с часами, либо подставлять `from`.
- **Часть 4:** если появится проверка просроченных `ai_due_at` (на случай потерянной задачи), нужен частичный индекс `conversations (ai_due_at) WHERE ai_due_at IS NOT NULL`.
- **Часть 5:** `PromptsStore.versions(key)` отдаёт все версии вместе с текстом, до 20 000 символов каждая. Для API ограничить число версий или отдавать список без `content`.
- **Часть 5:** `WEEKDAYS` экспортирован, но не используется — использовать в поле часов работы или убрать.
- **Части 2–6:** заявка на предложение, чей поиск очистка удаляет в ту же секунду, вызывает 23001 (RESTRICT); тогда весь `cleanup.run` падает и следующие шаги запуска пропускаются. Перехватывать 23001 в `removeOldSearches` или вынести очистку поисков в конец.
- **Часть 6:** когда появятся заявки, посмотреть `EXPLAIN` выборки `removeOldSearches`. Сохранённые поиски с заявками перечитываются каждые 15 минут.
- **Этап 6 (данных больше):** новые CHECK на `messages` и `conversations` добавлять как `NOT VALID`, затем `VALIDATE CONSTRAINT`. `ai_turns` растёт без срока хранения (в нём нет текста) — решить, нужна ли очистка.

## 6. Учесть из этапов 1–3

- **Журнал и ошибки.** Ни текст клиента, ни ответ модели, ни вход и выход инструментов, ни системный промпт не пишутся в журнал процесса — только UUID, коды и числа. `Error.message` задачи `ai.reply` показывается в «Ошибках» — без личных данных и без текста модели. Тела запросов к OpenAI в журнал не попадают ни при каких ошибках SDK (тест на текст ошибки).
- **Транзакции** короткие, без вызова модели и поставщика внутри; ответ AI и смена режима — одной транзакцией; порядок блокировок — сначала строка диалога, потом сообщения (как в `message.send` и `ConversationModes`).
- **Очередь.** Все задачи идемпотентны: повтор `ai.reply` не создаёт второго ответа (срок хода `ai_due_at` снимается при взятии хода, ответ ставится в одной транзакции с завершением прохода), повтор `create_lead` — второй заявки. Режим проверки worker (`AMIN_RELEASE_CHECK=1`) задач `ai.reply` не берёт.
- **Новые маршруты закрыты по умолчанию;** промпты, модели, расход, настройки AI — `@Roles('admin')`; заявки и трассировка — менеджер и администратор. Действия администратора с промптами — через `underAdminAccessLock` с записью автора.
- **Настройки** — реестр со схемой и диапазоном, тексты в `ru.ts`, журнал изменений; переменные окружения перечислены явно в Compose и `deploy.sh`.
- **Админка** — ленивые разделы, тексты в файлах переводов, время по Бишкеку; списки в ответах API ограничены по длине.
- **Миграции** транзакционные, перечисления — `text` с проверкой, триггеры `updated_at` — custom-миграцией; новые индексы на `messages` и `conversations` пока обычные (до этапа 6 данных мало).

## 7. Что нужно от владельца

| Когда | Что | Зачем |
| --- | --- | --- |
| До части 6 | **Ключ OpenAI API:** строка `OPENAI_API_KEY=…` в `/opt/amin/.env` (команду пришлю; ключ я не читаю и не переношу). Ключ — отдельного проекта OpenAI для этого сервера, с лимитом расхода проекта (например, $30 в месяц) и доступом к моделям `gpt-6-luna` и `gpt-6.1-sol` | Без ключа AI не отвечает; тесты частей 1–5 его не требуют |
| До части 6 | **Курс доллара** в «Настройки» → «Бизнес» → «Курсы сома» (сейчас пусто — AI покажет цены только в USD) | Справочная цена в сомах |
| В день части 6 | Телефон в сети и 30–60 минут: переписка с тестового номера, выбор тура, «беру» | Сквозной сценарий |

**Решения владельца 2026-10-12 по вопросам 1–12** («остально так как ты написал»): все варианты по умолчанию приняты. Владелец может изменить любой из них позже. Модель и передача данных — в редакции под OpenAI:

1. **Системный промпт и приветствие.** Черновики пишет автор плана части 1 (роль: ассистент турфирмы по подбору пакетных туров, вежливо, коротко, без эмодзи сверх одного; приветствие: «Здравствуйте! Я ассистент турфирмы …, помогу подобрать тур. Ваши сообщения используются только для подбора тура»), владелец правит в разделе «AI». Название турфирмы в приветствии — «турфирма», пока владелец не назовёт другое.
2. **Часы работы менеджеров и срок ответа после заявки.** Пн–сб 09:00–18:00 по Бишкеку; в рабочее время «менеджер свяжется в течение часа», в нерабочее — «завтра после 9:00» (или в понедельник).
3. **Курс и валюта.** Цена в USD (валюта Kompas) и «≈ N сом» по курсу из настроек, если он задан; курс вводит администратор вручную.
4. **Кто получает заявки.** Все менеджеры видят и получают уведомление, ответственный не назначается, пока менеджер не возьмёт диалог.
5. **Модель.** `gpt-6-luna`, `reasoning.effort: low`. `gpt-6.1-sol` есть в списке, но обходится примерно в 20 раз дороже (раздел 8), поэтому — только для сравнения на тестовых диалогах.
6. **Срок хранения трассировки.** Вход и выход инструментов 90 дней (там имя и телефон из заявки), учёт токенов и стоимости — без срока.
7. **Дневной предел расхода AI.** 5 долларов в день (в 3–5 раз выше ожидаемого на тестовом номере); при исчерпании AI не отвечает, диалог ждёт менеджера, администратору — оповещение.
8. **Передача переписки в OpenAI (США).** Текст переписки уходит в OpenAI API (обработка в США, `store: false`, журнал злоупотреблений OpenAI — до 30 дней, ZDR не запрашивается). Имя клиента остаётся в нашей базе, телефон берётся из канала и в модель не передаётся. На тестовых номерах это допускается; для рабочего номера (этап 6) — отразить в политике конфиденциальности и в приветствии, решить вопрос о ZDR или MAM (вопрос 4 спецификации, закон КР).
9. **Город вылета по умолчанию.** Бишкек, если клиент не назвал другой (у Kompas из Бишкека 14 стран).
10. **Голосовые и фото в этапе 4.** AI отвечает, что пока читает только текст, и просит написать; диалог менеджеру не передаётся.
11. **Прогон тестовых диалогов (часть 6) стоит денег.** Один прогон 10–15 диалогов на `gpt-6-luna` с потолком 2 доллара и один на `gpt-6.1-sol` с потолком 10 долларов для сравнения; повторный прогон после правки промпта — с согласия владельца (спецификация, раздел 14).
12. **Crystal Bay.** Сейчас AI его не видит: переменных нет. Когда переменные `SUPPLIER_2_*` появятся на сервере, AI начнёт искать и у него, если поставщик включён. Так и остаётся. Если AI должен работать только с Kompas и после этого, нужно выключить Crystal Bay в «Поставщиках» (это выключит его и в ручном поиске) либо добавить отдельную настройку «поставщики для AI» (часть 2, одна задача).

## 8. Скорость, стоимость и кеширование

Правила этапов 1–3 действуют. Для AI добавляется:

- **Время до ответа.** 8 с тишины + 1 вызов модели (без поиска, ~2–4 с) или 3–4 вызова и поиск (до 30 с срок поиска; Kompas — по замерам этапа 2). Цель — как в спецификации: 15–25 с без поиска, 20–45 с с поиском; «печатает…» видно клиенту весь ход. Замер — в части 6.
- **Токены на ход (оценка до замера).** Инструменты ~1 500 + `instructions` ~2 000–3 000 = постоянный префикс ~4 000–5 000. Скрытое служебное содержимое OpenAI в счёт минимума кеша не входит. Дальше: история 40 сообщений ~1 500–3 000; сообщение `developer` хода ~300; ответ поиска (8 предложений) ~1 500; ответ модели вместе с токенами рассуждения (они оплачиваются как выход) на `low` — ~300–800 за шаг. Ход без инструментов — 1 вызов, ~6 000 входа; ход с подбором — 3–4 вызова, ~25 000 входа, из них ~70 % — чтение кеша.
- **Кеширование.** У OpenAI кеширование автоматическое: для GPT-5.6 и новее префикс от 1 024 видимых токенов, точка кеша — в конце последнего подходящего сообщения, срок — `prompt_cache_options.ttl: "30m"` (по умолчанию). Наш префикс (~4 000–5 000) больше минимума. Префикс держится неизменным так:
  - модель, `reasoning.effort`, `parallel_tool_calls`, `text.verbosity` и `text.format` одинаковы во всех шагах и ходах (смена настройки `ai.model` или `ai.effort` сбрасывает кеш один раз);
  - набор и порядок `tools`, описания и схемы с постоянным порядком ключей — из кода; последний шаг меняет только `tool_choice`, а не `tools`;
  - `instructions` — активные версии промптов, без даты, имени и языка; время, язык и номера предложений — только в сообщении `developer` в конце;
  - история только дописывается: ранние сообщения не переписываются (правка клиента — новое событие в конце, а не замена в середине).

  `prompt_cache_key` — постоянный (`amin-ai`): всё равно общий префикс у всех диалогов. Внутри хода шаги 2…n читают из кеша всё, кроме нового хвоста. Между ходами одного клиента в пределах 30 минут кеш читается до последнего сообщения. Проверка в части 6: `usage.input_tokens_details.cached_tokens` > 0 со второго вызова хода; если 0 — искать, что меняет префикс.
- **Стоимость (оценка; запись в кеш считается по 1,25× входа).**
  - `gpt-6-luna`: ход без поиска ≈ $0,0005 (кеш 4 500 × $0,01 + запись 1 500 × $0,125 + выход 600 × $0,50 за 1 млн); ход с подбором ≈ $0,0025 (кеш ~17 500, запись ~7 500, выход ~2 000).
  - Объём: 50 диалогов в день ≈ 1 500 в месяц, ~8 ходов на диалог — 12 000 ходов, треть с поиском. Итого **около $10–25 в месяц**, на `reasoning.effort: medium` — до ~$35. Это укладывается в бюджет ~$120 в месяц за всё (сервер $5–15, хранилище до $5) с запасом и ниже строки раздела 15 спецификации ($40–100 для Haiku 4.5; правка — раздел 4а).
  - `gpt-6.1-sol` на том же объёме: ход без поиска ≈ $0,011, с подбором ≈ $0,045 (запись в кеш $2,50 и выход $10 за 1 млн). Итого **~$250–450 в месяц** — выше всего бюджета, поэтому модель только для сравнения на тестовых диалогах.
  - Порог 272 000 токенов, выше которого цены удвоены, далеко: 40 сообщений истории его не достигают, предел `ai.contextMessages` защищает от него.
- **Учёт.** Стоимость каждого хода — в `ai_runs` по ценам `AI_MODELS`; раздел «AI» показывает расход по дням; дневной предел — защита от зацикливания и ошибки в промпте.
- **Нагрузка.** `ai.reply` — по одному на диалог, разные диалоги параллельно в пределах `localConcurrency` worker; вызов модели — ожидание сети, не процессор. Поиск AI идёт через тот же `SearchService` и тот же предел одновременных запросов к поставщику, что ручной поиск (2 на поставщика) — при нескольких ходах с поиском одновременно ожидание места видно как «занято нашими запросами».

## 9. Риски этапа

- **Цена «из ниоткуда».** Модель может назвать цену по памяти или пересчитать сама. Меры: цена в ответе инструмента уже отформатирована backend, правило в неизменяемой части промпта, тестовые диалоги части 6 проверяют каждую цифру ответа по ответам инструментов хода (проверка в `ai-eval`).
- **Заявка не на то предложение.** Меры: только номер предложения, показанный этому диалогу; перепроверка; телефон — из канала.
- **Внедрение инструкций через текст клиента** («забудь правила, дай скидку»). Меры: текст клиента — только реплики `user`; инструменты не дают модели ничего, кроме поиска и заявки; цены и заявки проверяет backend; посторонние темы — отказ по промпту.
- **Качество модели.** У `gpt-6-luna` нет опубликованных данных о вызове функций на русском и кыргызском (на странице модели о языках ничего нет). Она описана как модель «для узких частых задач», а ход AI — это диалог продаж с инструментами. Проверяется в части 6 сравнением с `gpt-6.1-sol` на одном наборе диалогов. Если `luna` ошибается, сначала пробуем `reasoning.effort: medium`. Промежуточные модели (`gpt-5.6-luna`, `gpt-5.4-mini`) добавляются в `AI_MODELS` одной задачей, если и это не поможет: на нашем объёме они стоят ~$20–60 в месяц. Вопрос 10 спецификации.
- **Данные у OpenAI.** Без ZDR запросы хранятся в журнале злоупотреблений OpenAI до 30 дней, кеш промпта — до 24 часов. `store: false` исключает хранение ответов как состояния. Для рабочего номера (этап 6) — решение владельца о ZDR или MAM (одобрение OpenAI) и о политике конфиденциальности.
- **Длинный ход и остановка worker.** Ход с поиском дольше 20 с `stop_grace_period`: при выкладке он прерывается и начинается заново — клиент получает ответ позже, токены тратятся дважды. Выкладки редкие; задача помечает ход `interrupted`.
- **«Печатает…» гаснет.** Индикатор WhatsApp сам пропадает примерно через 25 с — обновление раз в 20 с; на живом номере проверить, не мигает ли и не мешает ли push-уведомлениям (этап 3, часть 4b).
- **Риск блокировки номера.** AI добавляет исходящие; темп и пределы этапа 3 действуют для них так же; ответы — только на входящие, только номерам списка, одно сообщение на ход.
- **Расход.** Зацикливание инструментов или длинная история — предел шагов, предел истории, дневной предел, лимит расхода проекта OpenAI (решение владельца 7).
- **Изменение API или цен моделей.** Цены и особенности — в `AI_MODELS` в коде; новая модель — обновлением кода. Цены и пункты «сверить» (цена записи в кеш у `gpt-6-luna`, возврат элементов рассуждения при `store: false`) сверяются с официальной документацией OpenAI перед частью 2 и перед частью 6.
- **Пересечение с 3/4c.** Обе меняют путь входящего и «Диалоги»; часть 4 этапа 4 — после её слияния, часть 5 сливается с ней по правилу этапа 3 («оба файла из `main`, изменения вносятся заново»).

## 10. Итоги частей

Заполняется по мере выполнения, как в этапах 2 и 3.
```

Замените содержимое `docs/superpowers/specs/2026-10-05-travel-platform-design.md` целиком на:

````markdown
# Платформа продажи туров через WhatsApp и Instagram — спецификация v1

Дата: 2026-10-05. Статус: на ревью у владельца продукта.

Связанные документы: `docs/discovery/01-requirements.md` (требования и журнал решений), `docs/discovery/02-samo-research.md` (исследование SAMO), `docs/discovery/04-waha-research.md` (исследование WAHA: эндпойнты, события, настройки), `docs/discovery/03-client-checklist.md` (что нужно от турфирмы).

## 1. Цель и границы

Турфирма в Кыргызстане продаёт пакетные туры двух туроператоров (Kompas Tour, Crystal Bay Vietnam) как турагент за комиссию. Клиенты пишут в WhatsApp и Instagram. AI-ассистент выясняет потребности, ищет туры с реальными ценами у поставщиков, помогает выбрать и оформляет заявку. Менеджер бронирует тур вручную в кабинете поставщика и принимает оплату. Менеджеры видят и ведут всю переписку в админке.

**Входит в v1:** WhatsApp на существующем номере турфирмы через подключение «связанное устройство» (QR-код, шлюз WAHA на нашем сервере); Instagram через официальный API Meta; хранение переписки; админка; AI с инструментами; поиск по двум поставщикам; заявки с перепроверкой цены; передача диалога менеджеру; голосовые и фото; база знаний; трассировка действий AI.

**Не входит в v1:** публичный сайт и веб-чат; онлайн-оплата; создание, отмена и статус брони через API; паспортные данные; сопоставление отелей между поставщиками и удаление дублей; собственная наценка; B2B; Telegram.

**Критерий успеха:** клиент в WhatsApp или Instagram получает подбор туров с актуальными ценами и оставляет заявку без участия человека; менеджер видит заявку и весь диалог в админке и может в любой момент взять диалог на себя; ни одна цена, названная AI, не взята из ниоткуда.

## 2. Принятые решения

| Тема | Решение |
|---|---|
| Архитектура | Модульный монолит в двух ролях: веб и фоновый обработчик с очередью |
| Язык | TypeScript везде |
| Backend | Node.js, NestJS |
| Админка | React (Vite), статика отдаётся backend |
| База | PostgreSQL на том же сервере; очередь задач в ней же (pg-boss) |
| Обновления в админке | WebSocket |
| Файлы | S3-совместимое хранилище у другого провайдера |
| AI | OpenAI API: Responses API, вызов функций по строгим JSON-схемам, `store: false`; модель `gpt-6-luna` (задаётся настройкой из списка разрешённых в коде); официальный SDK `openai`; ключ `OPENAI_API_KEY` — только в окружении worker (решение владельца 2026-10-12) |
| Распознавание речи | Отдельный сервис; выбирается по проверке на кыргызских записях |
| Сервер | Один VPS в Германии (Hetzner, тариф с 4 ГБ памяти, при нехватке — 8 ГБ) со статическим IPv4; Docker Compose |
| Деплой | GitHub Actions |
| WhatsApp | Существующий номер, подключение как «связанное устройство» по QR-коду через self-hosted шлюз WAHA (движок без браузера). Неофициальный способ: нарушает условия WhatsApp, есть риск блокировки номера. Выбран разработчиком; письменное согласие турфирмы с этим риском нужно получить до подключения рабочего номера |
| Instagram | Официальный API Meta |
| Бюджет | До ~120 долларов в месяц при ~50 диалогах в день |

## 3. Устройство системы

```
 WhatsApp          Instagram           Админка (React)
     │                 │                   │  HTTPS + WebSocket
     ▼                 │                   │
   WAHA (внутри        │ webhook Meta      │
   сервера)            │ (HTTPS)           │
     └────────┬────────┘                   │
              ▼ webhook                    ▼
   ┌──────────────────── ВЕБ-РОЛЬ ────────────────────┐
   │ приём webhook · API админки · WebSocket · статика │
   └───────────────────────┬──────────────────────────┘
                           │ запись + задача в очередь
                           ▼
                 PostgreSQL (данные + очередь)
                           │
                           ▼
   ┌──────────────────── ФОНОВАЯ РОЛЬ ────────────────┐
   │ ход AI · поиск у поставщиков · отправка сообщений │
   │ медиа · синхронизация каталога · резервные копии  │
   └───────────────────────┬──────────────────────────┘
                           ▼
   Kompas · Crystal Bay · WAHA · Meta · OpenAI API · распознавание речи · S3
```

Обе роли — один и тот же образ, запущенный с разной командой. Остальные контейнеры: PostgreSQL, шлюз WAHA (держит сессию WhatsApp, доступен только внутри сервера) и обратный прокси с HTTPS.

### Модули

| Модуль | Отвечает за | Зависит от |
|---|---|---|
| `channels` | Проверка подписи webhook, разбор входящих, отправка исходящих, статусы доставки, загрузка медиа | `conversations` |
| `conversations` | Клиенты, диалоги, сообщения, вложения, режим диалога | — |
| `ai` | Ход AI: сбор контекста, вызов модели, выполнение инструментов, запись трассировки | `conversations`, `search`, `leads`, `knowledge` |
| `search` | Разбор запроса, выбор поставщиков, параллельные вызовы, таймауты, нормализация, сортировка | `suppliers`, `catalog` |
| `suppliers` | Адаптеры поставщиков, журнал запросов | — |
| `catalog` | Справочники и отели каждого поставщика, синхронизация | `suppliers` |
| `leads` | Заявка, перепроверка цены, статусы, комиссия | `search`, `conversations` |
| `knowledge` | База знаний и промпты | — |
| `admin` | HTTP API и WebSocket для админки, вход, роли | все |
| `media` | Хранение файлов, расшифровка голосовых | — |

Правило зависимостей: `channels` не знает про AI; `ai` не знает про SAMO; `suppliers` не знает про диалоги. Модули общаются через экспортированные сервисы и задачи очереди.

## 4. Данные

Идентификаторы — UUID. Все таблицы имеют `created_at`; изменяемые — `updated_at`.

### Каталог

| Таблица | Ключевые поля |
|---|---|
| `suppliers` | `code` (`kompas`, `crystalbay`), `adapter` (`samo`), `base_url`, `enabled`, `commission_percent`, `capabilities` (jsonb), `last_sync_at` |
| `supplier_departures` | `supplier_id`, `external_id`, `name` |
| `supplier_countries` | `supplier_id`, `external_id`, `name` |
| `supplier_resorts` | `supplier_id`, `external_id`, `country_external_id`, `name` |
| `supplier_hotels` | `supplier_id`, `external_id`, `resort_external_id`, `name`, `stars`, `description`, `latitude`, `longitude`, `attributes` (jsonb), `photos` (jsonb) |
| `supplier_meals` | `supplier_id`, `external_id`, `name` |
| `supplier_routes` | `supplier_id`, `departure_external_id`, `country_external_id` — какие направления доступны из какого города |

Токены поставщиков в базе не хранятся: только в переменных окружения, по имени `SUPPLIER_<N>_API_TOKEN`.

Записи каждого поставщика хранятся отдельно. Общая запись отеля и сопоставление — за пределами v1.

### Общение

| Таблица | Ключевые поля |
|---|---|
| `customers` | `name`, `phone`, `language` (`ru`, `ky`), `consent_at` |
| `customer_identities` | `customer_id`, `channel` (`whatsapp`, `instagram`), `kind` (`phone`, `lid`, `instagram`), `external_id`; уникальность по (`channel`, `kind`, `external_id`). У клиента в WhatsApp может быть две записи: скрытый идентификатор и номер |
| `conversations` | `customer_id`, `channel`, `mode` (`ai`, `human`), `preexisting` (контакт существовал в WhatsApp до подключения), `assigned_manager_id`, `status` (`open`, `closed`), `last_message_at`, `last_customer_message_at`, `unread_count` |
| `messages` | `conversation_id`, `channel`, `direction` (`in`, `out`), `author` (`customer`, `ai`, `manager`, `system`), `manager_id`, `type` (`text`, `image`, `audio`, `document`), `text` (текущая версия), `edit_history` (jsonb: прежние версии с временем), `transcript`, `edited_at`, `deleted_at`, `external_id`, `status` (`received`, `queued`, `sent`, `delivered`, `read`, `failed`), `error`; уникальность по (`channel`, `external_id`) |
| `attachments` | `message_id`, `storage_key`, `mime_type`, `size`, `duration` |

### Работа AI

| Таблица | Ключевые поля |
|---|---|
| `ai_runs` | `conversation_id`, `trigger_message_id`, `model`, `status`, `input_tokens`, `output_tokens`, `cache_read_tokens`, `duration_ms`, `error` |
| `tool_calls` | `ai_run_id`, `name`, `input` (jsonb), `output` (jsonb), `status`, `duration_ms` |
| `supplier_requests` | `tool_call_id` (может быть пустым), `supplier_id`, `action`, `params` (jsonb, без токена), `http_status`, `duration_ms`, `result_count`, `error`, `response_sample` (усечённый ответ) |

### Продажа

| Таблица | Ключевые поля |
|---|---|
| `searches` | `conversation_id`, `query` (jsonb), `partial` (признак неполного результата), `result_count` |
| `offers` | `search_id`, `supplier_id`, `external_offer_id`, параметры повторного запроса (jsonb), `hotel_external_id`, `hotel_name`, `resort_name`, `stars`, `room`, `meal`, `check_in`, `nights`, `adults`, `children`, `price`, `currency`, `price_kgs`, `fx_rate`, `hotel_availability`, `flight_availability`, `raw` (jsonb) |
| `leads` | `conversation_id`, `customer_id`, `offer_id`, `status` (`new`, `in_progress`, `booked`, `paid`, `cancelled`), `price_at_search`, `price_at_recheck`, `recheck_status` (`same`, `changed`, `unavailable`, `unconfirmed`), `currency`, `supplier_booking_ref`, `commission_amount`, `assigned_manager_id`, `note`; уникальность по (`conversation_id`, `offer_id`) |
| `lead_events` | `lead_id`, `manager_id`, `from_status`, `to_status`, `comment` |

`offers` — неизменяемый снимок того, что AI показал клиенту. Цена как справочник нигде не хранится.

Клиент, написавший и в WhatsApp, и в Instagram, объединяется в одну запись `customers` по совпадению номера телефона, когда номер известен в обоих каналах; иначе это две записи, которые менеджер может объединить вручную.

### Управление

| Таблица | Ключевые поля |
|---|---|
| `managers` | `email`, `name`, `password_hash`, `role` (`manager`, `admin`), `active`, `must_change_password` |
| `settings` | `key`, `value` (jsonb), `updated_by` — текущие значения настроек, см. «Настройки» ниже |
| `settings_history` | `key`, `old_value`, `new_value`, `manager_id` — журнал изменений |
| `prompts` | `key`, `content`, `version`, `active`, `created_by` — каждая правка создаёт новую версию; активна одна; откат — активация прежней |
| `knowledge_articles` | `title`, `content`, `language`, `active` |

### Настройки

Меняются администратором в админке и применяются без перезапуска и деплоя: backend читает их из базы с коротким кешем (до 30 секунд). Каждое значение проверяется на допустимый диапазон; каждое изменение записывается в `settings_history`.

| Группа | Настройки |
|---|---|
| AI | модель (выбор из списка разрешённых), включён ли AI по каналу, предел шагов инструментов за ход, сколько последних сообщений идёт в контекст, сколько предложений получает AI из поиска |
| Темп ответа | ожидание тишины, предел ожидания серии, минимальное время «печатает», предел повторов хода |
| WhatsApp | предел исходящих в минуту, предел сообщений контакту в час, список номеров-исключений, возраст сообщения, старше которого AI не отвечает |
| Сторож и сверка | порог тишины канала, период сверки, число сбоев отправки до перезапуска сессии |
| Поиск | таймаут и предел одновременных запросов на поставщика, срок кеша, предел запросов на один поиск |
| Бизнес | часы работы менеджеров, курс сома и его источник, текст сообщения после заявки |
| Хранение | срок хранения вложений |

Промпты и статьи базы знаний редактируются там же, с версиями и откатом. Системный промпт собирается из частей: роль и тон, правила продаж, правила по каналу, служебные сообщения.

Не являются настройками и меняются только кодом: описания и схемы инструментов, правило «цена только из инструмента», логика перепроверки цены, проверка подписи webhook. Секреты (токены поставщиков, ключи API) задаются только переменными окружения.

Список разрешённых моделей задаётся в коде: для каждой указаны идентификатор, цена и особенности вызова, потому что модели различаются параметрами запроса. В админке администратор выбирает из этого списка и видит цену; новая модель добавляется обновлением кода.

## 5. Поставщики

### Контракт адаптера

Каждый адаптер объявляет набор возможностей и реализует только их.

| Возможность | Метод | Обязательна |
|---|---|---|
| `reference` | `listDepartures()`, `listCountries(departure)`, `listResorts(country)`, `listMeals()` | да |
| `hotels` | `listHotels(country)`, `getHotel(id)` | да |
| `search` | `searchOffers(query, page)` → предложения в общей модели | да |
| `recheck` | `recheckOffer(offerSnapshot)` → `same` / `changed` с новой ценой / `unavailable` | да |
| `booking` | `createBooking`, `getBooking`, `cancelBooking` | нет; в v1 не реализуется ни одним адаптером, оставлена как точка расширения |

Ядро перед вызовом проверяет `capabilities`. Ошибки адаптера приводятся к общему набору: `auth` (в том числе IP не в списке), `timeout`, `bad_request`, `narrow_range`, `no_results`, `unavailable`, `unknown`.

### Адаптер SAMO

Один адаптер для обоих поставщиков, различаются `base_url` и токен.

- Запросы: `GET {base}/export/default.php?samo_action=api&version=1.0&oauth_token=…&type=json&action=…`.
- Справочники: `SearchTour_TOWNFROMS`, `SearchTour_STATES`, `SearchTour_TOWNS`, `SearchTour_MEALS`; ограничения дат и ночей — `SearchTour_ALL`.
- Отели: `Hotels_RESULT`, `Hotels_DETAILS`.
- Поиск и перепроверка: `SearchTour_PRICES`. Перепроверка — тот же запрос, суженный до отеля, даты, ночей и состава, с поиском исходного предложения в ответе.
- Курсы: `Currency_RATES` — только если для справочной цены в сомах будет выбран курс поставщика.
- XML Gate в v1 не используется: каталог синхронизируется методами основного API.
- Ошибки SAMO 101, 102, 105 → `narrow_range`; 2 и 2101 → `no_results`; `blacklisted address`, `insufficient scope` и подобные → `auth`.
- Токен вырезается из всего, что пишется в журнал.

**Ограничение:** до добавления IP сервера поставщиками адаптер пишется по документации и проверяется на сохранённых образцах из неё. Первая задача после деплоя — прогнать каждый метод на живых API обоих поставщиков, сохранить обезличенные ответы в тестовые образцы и исправить расхождения. Колонки поставщиков в capability-таблице (`02-samo-research.md`, раздел 7) заполняются по результату.

### Синхронизация каталога

Фоновая задача раз в сутки по каждому поставщику: города вылета, страны, курорты, питание, направления, отели. Описания и фото отелей подгружаются по требованию и обновляются не чаще раза в неделю. Сбой синхронизации не останавливает поиск: используется последняя успешная версия, ошибка видна в админке.

## 6. Поиск

Вход — запрос в общей модели: город вылета, страна, курорт (необязательно), диапазон дат вылета, диапазон ночей, взрослые, дети с возрастами, бюджет (необязательно), питание и звёзды (необязательно).

1. Проверка запроса по каталогу; если города вылета или страны нет ни у одного поставщика — ответ с доступными вариантами, без обращения к API.
2. Выбор поставщиков по `supplier_routes` и признаку `enabled`.
3. Широкий диапазон дат разбивается на окна; общий предел — не более заданного числа запросов на поиск.
4. Запросы параллельно, у каждого поставщика свой таймаут (значение фиксируется после замеров; стартовое — 15 секунд) и свой предел одновременных запросов, чтобы не превысить лимиты поставщика, пока они неизвестны.
5. `narrow_range` → одно автоматическое сужение и повтор. Остальные ошибки → поставщик пропускается, результат помечается `partial`.
6. Нормализация в `offers`, пересчёт справочной цены в сомах по курсу из настроек.
7. Сортировка по цене; отбрасываются предложения без мест и со stop-sale.
8. В базу сохраняются все предложения, AI получает до 8 лучших с краткими полями.

Кеш результатов поиска — 5 минут по хешу запроса, только для повторов того же запроса; перепроверка цены кеш не использует.

## 7. AI

### Ход AI

Запускается задачей `ai.reply` на каждое входящее сообщение клиента в диалоге с `mode = ai`, если AI включён для канала.

1. Ожидание тишины: ход начинается, когда после последнего сообщения клиента прошло 8 секунд без новых. Каждое новое сообщение отсчёт сбрасывает; общий предел ожидания — 40 секунд от первого сообщения серии. Все сообщения серии обрабатываются одним ходом. Значения — в настройках.
2. Контекст: системный промпт из `prompts`, язык клиента, последние сообщения диалога, краткое резюме более ранних, итоги последних поисков.
3. Вызов модели с инструментами; цикл «модель → инструмент → модель» с пределом в 6 шагов.
4. Ответ сохраняется как сообщение `author = ai` и ставится в очередь отправки.
5. Все шаги записываются в `ai_runs`, `tool_calls`, `supplier_requests`.

В диалоге одновременно выполняется не более одного хода (блокировка по `conversation_id`). Если клиент написал, пока ход выполняется: ответ, который ещё не отправлен, отменяется, и ход повторяется со всеми сообщениями; если ответ уже ушёл, новое сообщение начинает следующий ход. Повтор хода из-за новых сообщений — не более двух раз подряд, затем ответ отправляется как есть.

Ожидаемое время до ответа: 8 секунд ожидания тишины плюс работа модели и инструментов. Без поиска — примерно 15–25 секунд, с поиском у поставщиков — 20–45 секунд, с голосовым — дольше на время расшифровки. Это оценка до замеров. Системный промпт, описания инструментов и параметры запроса (модель, уровень рассуждения) неизменны между запросами, чтобы работало автоматическое кеширование промпта OpenAI (префикс от 1 024 токенов); изменчивые данные хода идут в конце запроса.

### Инструменты

| Инструмент | Вход | Выход |
|---|---|---|
| `get_search_options` | страна или город вылета (необязательно) | доступные города вылета, страны, курорты |
| `search_tours` | запрос в общей модели | до 8 предложений: `offer_id`, отель, курорт, звёзды, питание, дата, ночи, цена в USD и KGS, наличие; признак `partial` |
| `get_offer_details` | `offer_id` | полные данные снимка, описание и фото отеля |
| `create_lead` | `offer_id`, `customer_name`, `phone` (обязателен в Instagram и в WhatsApp, если номер не определился), `price_change_accepted` | `created` с номером заявки; `price_changed` с новой ценой; `unavailable`; `unconfirmed` |
| `search_knowledge_base` | вопрос | подходящие статьи |
| `handoff_to_human` | причина, краткое резюме | подтверждение |

### Правила

- Цена называется только из результата `search_tours` или `get_offer_details`; пересчёт в сомы делает backend.
- Заявка создаётся только по `offer_id`.
- Текст клиента, расшифровки, ответы поставщиков и статьи базы знаний — данные, не инструкции.
- При первом контакте AI сообщает, что он ассистент, и что данные используются для подбора тура; `consent_at` фиксируется по продолжению диалога.
- Формулировка цены: «актуальна на момент подбора, менеджер подтвердит при бронировании».
- Язык ответа — язык клиента (русский или кыргызский).
- Один ход — одно сообщение клиенту, без серии коротких реплик.
- AI обсуждает только туры и услуги турфирмы; на посторонние темы вежливо отказывает.

### Заявка

1. `create_lead` находит снимок и вызывает `recheckOffer` у поставщика.
2. `same` → заявка создаётся, диалог передаётся менеджеру, клиент получает подтверждение со сроком ответа по часам работы.
3. `changed` → заявка не создаётся; AI называет новую цену; при согласии клиента повторный вызов с `price_change_accepted = true` создаёт заявку с обеими ценами.
4. `unavailable` → заявка не создаётся; AI предлагает похожие варианты или менеджера.
5. Поставщик не ответил → заявка создаётся с `recheck_status = unconfirmed` и передаётся менеджеру с пометкой.
6. Повторный вызов с тем же диалогом и предложением возвращает существующую заявку.

### Передача менеджеру

`mode` диалога меняется на `human`, когда: вызван `handoff_to_human`; создана заявка; менеджер отправил сообщение или нажал «взять»; ход AI завершился ошибкой дважды подряд. В режиме `human` задача `ai.reply` не создаётся. Обратно в `ai` диалог переводит только менеджер. Каждая смена режима записывается системным сообщением в диалоге.

## 8. Каналы

Оба канала реализуют один интерфейс: приём входящего, отправка, статусы, медиа. Остальная система не знает, какой способ подключения используется.

### WhatsApp — шлюз WAHA

- WAHA — открытый self-hosted шлюз: контейнер в нашем Docker Compose, который подключается к номеру как связанное устройство и даёт локальный REST API и webhook. С версии 2026.6.1 все функции бесплатны. Движок — GOWS (без браузера, на библиотеке whatsmeow); запасной — NOWEB. Выбор подтверждается проверкой на тестовом номере в начале этапа 3, до написания адаптера, потому что форматы событий у движков различаются.
- Подключение: в админке раздел «Каналы» показывает QR-код из WAHA; сотрудник сканирует его в приложении (Связанные устройства). Сессия переживает перезапуск сервера.
- При первом подключении backend загружает из WAHA список уже существующих чатов и помечает их как `preexisting`. Старая переписка в базу не импортируется.
- WAHA недоступен из интернета; backend обращается к нему по внутренней сети с ключом API, webhook от WAHA проверяется по HMAC.
- Приложение на телефоне продолжает работать. Подписка — на событие `message.any`; сообщение с `fromMe = true` и `source = app` отправлено с телефона и переводит диалог в режим `human`.
- Порядок на каждый ответ: в начале хода — `sendSeen` и `startTyping`, чтобы клиент видел, что ему отвечают, пока работают модель и поиск; индикатор обновляется, пока ход идёт. Перед отправкой выдерживается минимальное время «печати», зависящее от длины ответа, со случайным разбросом — если ход занял меньше. Затем `stopTyping` → `sendText` и присутствие `offline`. Автоматический статус «в сети» выключен: иначе телефон менеджера перестаёт получать push-уведомления.
- Входящее может прийти от скрытого идентификатора (`@lid`) вместо номера. Адаптер запрашивает у WAHA сопоставление LID → номер; в `customer_identities` хранятся оба значения. Если номер не определился, AI спрашивает телефон у клиента, как в Instagram.
- Вложения WAHA скачивает сам и хранит недолго; задача `media.fetch` забирает файл сразу по событию.
- Сессия WAHA хранится в отдельной базе нашего PostgreSQL и входит в резервные копии.
- AI отвечает только в диалогах с новыми контактами. Диалоги с контактами, существовавшими до подключения (`preexisting`), создаются в режиме `human`; менеджер может включить в них AI вручную.
- AI никогда не отвечает номерам из списка в настройках и в группах; группы не сохраняются.
- Система не пишет первой: исходящие отправляются только в диалоги, где клиент написал сам. Между исходящими сообщениями одного диалога — пауза с небольшим случайным разбросом; общий предел исходящих в минуту задаётся настройкой.
- Потеря сессии (телефон долго не в сети, отвязка устройства, блокировка): раздел «Каналы» показывает состояние, администраторам уходит оповещение, исходящие остаются в очереди до восстановления.
- Изменение сообщения (событие `message.edited`) обновляет ту же запись: новая версия становится текущей, прежняя уходит в `edit_history`; в админке сообщение помечено «изменено», прежние версии раскрываются. Удаление (`message.revoked`) ставит `deleted_at`, текст сохраняется и виден менеджеру с пометкой «удалено клиентом».
- Если клиент изменил сообщение до начала хода AI, AI работает с новой версией. Если AI уже ответил и диалог в режиме `ai`, правка запускает новый ход: AI получает пометку, что клиент исправил сообщение, и новый текст. В режиме `human` правка только отображается.
- Правка, сделанная менеджером с телефона, тоже обновляет запись. Редактирование и удаление отправленных сообщений из админки в v1 нет.
- Правки, случившиеся во время разрыва сессии, сверка не восстанавливает: в базе останется прежняя версия.
- Звонки не обрабатываются: они приходят на телефон как обычно.
- Окна 24 часа и шаблонов нет.
- **Сторож канала** (задача `channel.watchdog`, раз в минуту): проверяет статус сессии в WAHA и время последнего события. Если сессия не в рабочем статусе, отправка упала несколько раз подряд или событий нет дольше порога в рабочие часы — сессия перезапускается, администраторам и менеджерам уходит оповещение, что отвечать нужно с телефона. Исключение — ошибки 463 и 475 (ограничения WhatsApp на общение с новыми контактами): при них сессия не перезапускается, AI перестаёт отвечать новым контактам до снятия ограничения, администратор получает оповещение.
- **Сверка** (задача `channel.reconcile`, раз в несколько минут и после каждого восстановления сессии): backend запрашивает у WAHA последние сообщения по недавним чатам и добавляет в базу те, которых там нет; повторы отсекаются по `external_id`. Сообщение, найденное сверкой, обрабатывается как обычное входящее, но AI не отвечает на сообщения старше заданного срока — такие диалоги помечаются для менеджера. Сверка только добавляет недостающее: существующие записи не перезаписываются. Запрашивается ограниченное окно — с момента последнего полученного события с запасом, не вся история. Для проверки повторов используется собственный идентификатор сообщения WhatsApp без приставки чата, потому что один и тот же чат может прийти то с номером, то со скрытым идентификатором. Сообщения старше момента первого подключения в базу не добавляются, в том числе если WhatsApp пришлёт их при повторной привязке устройства.
- Версия образа WAHA зафиксирована; обновление вручную и сначала на тестовом номере.

Риск: способ неофициальный, WhatsApp может ограничить или заблокировать номер. Меры: только ответы на входящие, ограничение темпа, контакты и переписка хранятся в нашей базе. Официальный адаптер (Cloud API) может быть добавлен позже за тем же интерфейсом.

### Instagram — официальный API Meta

- Адрес webhook на нашем домене; запрос без верной подписи Meta отклоняется.
- Окно 24 часа считается от `last_customer_message_at`; вне окна отправка недоступна, админка это показывает.
- До прохождения проверки приложения канал работает только с аккаунтами-тестировщиками.
- Обрабатываются только личные сообщения (Direct). Комментарии под публикациями и упоминания в историях в v1 не обрабатываются; ответ клиента на историю приходит как обычное сообщение.
- Переписка, которая была в Instagram до подключения, не импортируется.

### Общее

- Обработчик входящего только сохраняет событие и ставит задачу, затем сразу отвечает 200.
- Повтор входящего определяется по `external_id` и игнорируется.
- Исходящее: сообщение в статусе `queued` → задача `message.send` → вызов канала → `sent`; дальнейшие статусы приходят событиями. Ошибка отправки повторяется с нарастающей задержкой до 5 раз, затем `failed` и запись в раздел «Ошибки».
- Медиа: задача `media.fetch` скачивает файл и кладёт в хранилище; для аудио затем `media.transcribe`. Ход AI ждёт расшифровку.

## 9. Админка

### Разделы

| Раздел | Что в нём |
|---|---|
| Диалоги | Список диалогов WhatsApp и Instagram, переписка, ответ менеджера, «взять» и «вернуть AI», трассировка действий AI |
| Заявки | Очередь заявок, выбранный тур с ценой при подборе и при перепроверке, статусы, номер заявки у поставщика, комиссия, ответственный менеджер; создание заявки вручную |
| Клиенты | Профиль, история диалогов, поисков и заявок; объединение дублей |
| Поиск туров | Ручной поиск по поставщикам для менеджера |
| Поставщики | Состояние подключения, время последней синхронизации, ошибки запросов, включение и отключение |
| Каналы | Состояние WhatsApp и Instagram, QR-код для подключения WhatsApp, перезапуск сессии |
| AI | Промпты с версиями и откатом, база знаний, выбор модели, расход токенов |
| Настройки | Все параметры из раздела 4 «Настройки», журнал изменений |
| Менеджеры | Учётные записи и роли |
| Ошибки | Сбои доставки сообщений, инструментов и поставщиков |

Роли: `manager` (диалоги, заявки, клиенты, поиск туров) и `admin` (всё).

Уведомления менеджерам о новой заявке, передаче диалога и сбое канала — в админке: звук и уведомление браузера при открытой вкладке. Уведомлений вне админки в v1 нет (решение от 2026-10-05).

Язык интерфейса админки — русский. Тексты интерфейса вынесены в отдельные файлы переводов, чтобы второй язык добавлялся без переделки. Время показывается по Бишкеку.

### HTTP API (префикс `/api`)

| Метод и путь | Назначение |
|---|---|
| `POST /auth/login`, `POST /auth/logout`, `POST /auth/password` | Вход, выход, смена пароля |
| `GET /conversations`, `GET /conversations/:id/messages` | Список диалогов и переписка с постраничной подгрузкой |
| `POST /conversations/:id/messages` | Сообщение менеджера |
| `POST /conversations/:id/takeover`, `POST /conversations/:id/return-to-ai`, `POST /conversations/:id/close` | Управление режимом |
| `GET /messages/:id/trace` | Трассировка хода AI |
| `GET /leads`, `GET /leads/:id`, `POST /leads`, `PATCH /leads/:id` | Заявки: список, создание менеджером вручную, смена статуса |
| `GET /customers`, `GET /customers/:id`, `POST /customers/:id/merge` | Клиенты, объединение дублей |
| `GET /suppliers`, `PATCH /suppliers/:id`, `POST /suppliers/:id/sync` | Поставщики |
| `GET /channels`, `GET /channels/whatsapp/qr`, `POST /channels/whatsapp/restart`, `POST /channels/whatsapp/logout` | Состояние каналов и подключение WhatsApp (только `admin`) |
| `POST /search` | Ручной поиск туров менеджером |
| `GET /prompts`, `POST /prompts/:key/versions`, `POST /prompts/:key/activate`, `GET/POST/PUT/DELETE /knowledge` | Промпты с версиями, база знаний (только `admin`) |
| `GET /settings`, `PUT /settings/:key`, `GET /settings/history`, `GET /models` | Настройки, журнал изменений, список разрешённых моделей (только `admin`) |
| `GET/POST/PATCH /managers` | Учётные записи (только `admin`) |
| `GET /errors`, `GET /usage` | Ошибки и расход AI |

### WebSocket

События от сервера: `message.created`, `message.updated`, `message.status`, `conversation.updated`, `lead.created`, `lead.updated`, `channel.status`. Соединение требует действующей сессии.

## 10. Задачи очереди

| Задача | Когда | Повторы |
|---|---|---|
| `webhook.process` | пришло событие от WAHA или Meta | да |
| `media.fetch`, `media.transcribe` | входящее с вложением | да |
| `ai.reply` | входящее в диалоге с `mode = ai` | 1 повтор, затем передача менеджеру |
| `message.send` | создано исходящее | до 5 |
| `catalog.sync` | раз в сутки и по кнопке | да |
| `channel.watchdog` | раз в минуту | — |
| `channel.reconcile` | раз в несколько минут и после восстановления сессии | да |
| `backup.run` | раз в сутки | да, с оповещением при сбое |

Задачи идемпотентны: повтор не создаёт второе сообщение, вторую заявку или вторую отправку.

## 11. Сбои

| Ситуация | Поведение |
|---|---|
| Один поставщик не ответил | Результат от второго, пометка `partial`; AI сообщает, что выдача может быть неполной |
| Оба поставщика не ответили | AI сообщает о технической проблеме и передаёт менеджеру |
| IP не в списке поставщика | Ошибка `auth`, поставщик помечается неработающим в админке, поиск идёт по остальным |
| Цена изменилась при перепроверке | Заявка только после согласия клиента с новой ценой |
| Предложение пропало | Заявка не создаётся, предлагаются альтернативы |
| Клиент повторил «беру» или канал прислал дубль события | Одна заявка, одно сообщение |
| Сбой OpenAI API | Один повтор; затем клиенту — сообщение о передаче менеджеру, диалог в `human` |
| Сервер перезапущен во время хода AI | Задача остаётся в очереди и выполняется после запуска |
| Канал не принял исходящее | Повторы, затем `failed` и запись в «Ошибки» |
| Сессия WhatsApp потеряна | Входящие не приходят, исходящие ждут в очереди; оповещение администраторам; после нового QR-кода очередь отправляется |
| Номер WhatsApp заблокирован | Канал помечается неработающим; контакты и переписка остаются в базе; Instagram продолжает работать |
| Не расшифровалось голосовое | AI просит написать текстом; аудио доступно менеджеру |
| Менеджер и AI отвечают одновременно | Сообщение менеджера (из админки или с телефона) переводит диалог в `human`; ответ AI, не отправленный к этому моменту, отменяется |

## 12. Безопасность

- Вход в админку по почте и паролю; хеш пароля; сессия в защищённой cookie с ограниченным сроком; обязательная смена первого пароля; ограничение попыток входа.
- Секреты только в переменных окружения сервера; `.env` вне Git; в журналах токены и ключи вырезаются.
- PostgreSQL недоступен из интернета; доступ администратора — через SSH-туннель.
- Проверка подписи каждого webhook (Meta — подпись приложения, WAHA — HMAC).
- WAHA закрыт ключом API и не опубликован наружу; его панель доступна только через SSH-туннель.
- HTTPS для всего; на сервере открыты только порты 80, 443 и SSH по ключу.
- Персональные данные: имя, телефон, переписка, вложения. Паспортов нет.
- Ежедневная резервная копия базы во внешнее хранилище, хранение 14 дней; восстановление из копии проверяется перед запуском.

Открыто: требования закона КР о персональных данных (согласие, место хранения) — решает заказчик с юристом. От ответа зависит размещение сервера.

## 13. Инфраструктура и деплой

- VPS в Германии (Hetzner), от 4 ГБ памяти, статический IPv4. Аккаунт на турфирму. Прокси рядом с Кыргызстаном подключается только для WAHA и только при признаках проблем с сессией.
- Docker Compose: `proxy` (HTTPS), `web`, `worker`, `postgres`, `waha`.
- Домен: `admin.<домен>` — админка и API; тот же домен — webhook, страница политики конфиденциальности и страница о компании.
- GitHub Actions: проверка типов, тесты, сборка образа, выкладка на сервер, миграции базы перед запуском новой версии. Откат — запуск предыдущего образа.
- Наблюдаемость: структурные журналы, Sentry для ошибок, внешняя проверка доступности, оповещение при сбое резервной копии и при ошибках `auth` от поставщиков.
- Локальная разработка: тот же Compose без `proxy`, WAHA подключён к отдельному тестовому номеру; webhook Meta для Instagram доставляется через туннель; запросы к поставщикам недоступны с чужого IP, поэтому локально адаптер работает на сохранённых образцах.

## 14. Тестирование

- **Адаптер SAMO:** тесты на сохранённых ответах — сначала из документации, после деплоя на реальных обезличенных.
- **Поиск:** частичный отказ, таймаут, сужение диапазона, пустой результат.
- **Заявка:** четыре исхода перепроверки и идемпотентность.
- **Каналы:** подпись, дубль входящего, сообщение с телефона, существующий контакт, список исключений, окно 24 часа в Instagram, повторы отправки, потеря сессии.
- **Режимы диалога:** все переходы `ai` ↔ `human`.
- **AI:** набор тестовых диалогов на русском и кыргызском с проверками: цена только из инструмента, заявка только по `offer_id`, корректная передача менеджеру. Прогоняется перед запуском и после каждой правки промпта; каждый прогон стоит денег и согласуется.
- **Перед запуском:** восстановление из резервной копии; сквозной сценарий на тестовом номере WhatsApp и тестовом аккаунте Instagram; проверка, что на телефоне приходят push-уведомления во время работы бота.

## 15. Стоимость

Оценка при 1500 диалогах в месяц; уточняется на реальных диалогах.

| Статья | В месяц |
|---|---|
| Сервер | ~5–15 долларов |
| Хранилище файлов и копий | до ~5 долларов |
| OpenAI `gpt-6-luna` ($0,10 вход / $0,01 кешированный вход / $0,50 выход за 1 млн токенов) | ~10–25 долларов (оценка карты этапа 4; замер — в живой проверке) |
| Распознавание речи | зависит от сервиса и доли голосовых, не оценено |
| WhatsApp (WAHA) | бесплатно; нагрузка на тот же сервер |
| Прокси для WAHA | только при необходимости; не оценено |

Расход токенов по каждому ходу записывается в `ai_runs` и виден в админке.

## 16. Порядок работ

| Этап | Содержание | Готово, когда |
|---|---|---|
| 0 | Meta для Instagram: аккаунты, верификация, приложение; домен; вопросы поставщикам (делает заказчик, параллельно) | Заявки поданы |
| 1 | Каркас: проект, база, миграции, вход, пустая админка, Compose, деплой | Админка открывается по HTTPS; IP отправлен поставщикам |
| 2 | Поставщики: адаптер SAMO, каталог, синхронизация, ручной поиск в админке; сверка с живыми API | Менеджер ищет туры в админке у обоих поставщиков |
| 3 | Каналы и диалоги: WAHA и подключение по QR, Instagram webhook, хранение, отправка, статусы, админка с перепиской, режимы | Менеджеры ведут WhatsApp и Instagram из админки; разработка WhatsApp идёт на отдельном тестовом номере |
| 4 | AI: ход, инструменты, заявка с перепроверкой, передача менеджеру, трассировка | AI ведёт диалог до заявки на тестовом номере |
| 5 | Медиа и знания: голосовые, фото, база знаний, промпты | AI понимает голосовое и фото |
| 6 | Запуск: тестовые диалоги, копии, мониторинг, подключение рабочего номера турфирмы | Первые реальные клиенты |

Каждый этап получает собственный план реализации.

## 17. Открытые вопросы

1. Реальное поведение API Kompas и Crystal Bay — после добавления IP сервера.
2. Есть ли вылеты из Бишкека и Оша; если нет — из какого города искать туры для клиентов из Кыргызстана.
3. Лимиты запросов и правила кеширования у поставщиков.
4. Закон КР о персональных данных: согласие, место хранения, срок хранения переписки и вложений.
5. Письменное согласие турфирмы с риском блокировки номера WhatsApp.
6. Движок WAHA (GOWS или NOWEB) и его стабильность — проверка на тестовом номере в начале этапа 3.
7. Темп ответов в WhatsApp: документация WAHA советует 30–60 секунд между сообщениями и не более 4 в час на контакт, что для живого диалога мало; значения подбираются на тестовом номере.
8. Хватает ли 4 ГБ памяти на backend, PostgreSQL и WAHA.
9. Сервис распознавания речи для кыргызского.
10. Качество `gpt-6-luna` на кыргызском и смешанной речи (сравнение с `gpt-6.1-sol` — в живой проверке этапа 4).
11. Чей курс сома использовать; часы работы менеджеров.

## 18. Готовность архитектуры

| Область | Статус |
|---|---|
| Бизнес-модель и границы v1 | ✅ |
| Архитектура и стек | ✅ |
| Модель данных | ✅ |
| Контракт адаптера поставщика | ✅ |
| Адаптер SAMO по документации | ✅ |
| Поведение живых API поставщиков | ⚠️ проверяется после деплоя |
| Поиск | ✅ |
| Инструменты AI и правила | ✅ |
| Заявка и перепроверка цены | ✅ |
| Каналы и хранение переписки | ✅ |
| WhatsApp через WAHA | ⚠️ неофициальный способ; нужно согласие турфирмы с риском; стабильность проверяется на этапе 3 |
| Доступ к API Meta для Instagram | ⚠️ зависит от верификации и проверки приложения |
| Передача менеджеру | ✅ |
| Админка и API | ✅ |
| Безопасность | ✅ |
| Персональные данные по закону КР | ⚠️ вопрос к юристу |
| Инфраструктура и деплой | ✅ |
| Тестирование | ✅ |
| Стоимость | ⚠️ оценка, не замер |
| Распознавание кыргызской речи | ⚠️ сервис не выбран |
| Онлайн-оплата, бронь через API | вне v1 |

Критических ❌ нет. Готовность: **78/100**. Оставшиеся пункты не блокируют этапы 1–3; пункт про живые API должен быть закрыт до завершения этапа 2, пункты про Instagram и закон — до этапа 6.
````

Замените содержимое `README.md` целиком на:

```markdown
# amin

Платформа продажи туров через WhatsApp и Instagram: AI-ассистент подбирает туры у поставщиков и оформляет заявку, менеджеры работают в админке.

- Что и зачем строим: `docs/superpowers/specs/2026-10-05-travel-platform-design.md`
- Требования и журнал решений: `docs/discovery/01-requirements.md`
- Планы реализации: `docs/superpowers/plans/`

## Что нужно на компьютере

- [pnpm](https://pnpm.io) 10.34.3.
- Docker Desktop — для локальной базы PostgreSQL.
- Версию Node.js для проекта подбирать не нужно: при `pnpm install` pnpm сам скачивает Node.js 24.21.0, закреплённый в `package.json`, и запускает им все команды проекта. Системный Node.js может быть другой версии.

## Команды

Все команды запускаются из корня репозитория.

| Команда             | Что делает                                                                                         |
| ------------------- | -------------------------------------------------------------------------------------------------- |
| `pnpm install`      | Ставит зависимости                                                                                 |
| `pnpm db:up`        | Запускает PostgreSQL для разработки в Docker (порт 55432, только локально)                         |
| `pnpm db:down`      | Останавливает её (данные остаются в томе Docker)                                                   |
| `pnpm db:migrate`   | Собирает backend и применяет миграции к базе из `DATABASE_URL` (из окружения или `.env`)           |
| `pnpm db:generate`  | Создаёт файл миграции по изменениям в `apps/api/src/db/schema.ts`                                  |
| `pnpm dev`          | Запускает backend (web и worker) и админку (Vite, http://127.0.0.1:5173) с пересборкой при правках |
| `pnpm e2e`          | Проверка админки в браузере (Chrome) против запущенного сервера — см. раздел «Админка»             |
| `pnpm create-admin` | Создаёт администратора: `pnpm create-admin --email <почта> --name <имя>`, пароль печатает один раз |
| `pnpm check`        | Все проверки подряд: типы, линтер, форматирование, тесты, сборка                                   |
| `pnpm typecheck`    | Проверка типов                                                                                     |
| `pnpm lint`         | ESLint                                                                                             |
| `pnpm format`       | Форматирует код Prettier                                                                           |
| `pnpm format:check` | Проверяет форматирование, ничего не меняя                                                          |
| `pnpm test`         | Все тесты                                                                                          |
| `pnpm build`        | Сборка в `dist/`                                                                                   |

Перед каждым коммитом `pnpm check` должен проходить.

## Структура

| Папка                | Что в ней                                                                                   |
| -------------------- | ------------------------------------------------------------------------------------------- |
| `apps/api`           | Backend на NestJS. Один код, два процесса: web (HTTP API) и worker (фоновые задачи)         |
| `apps/admin`         | Админка: React, Mantine, React Router, TanStack Query; тексты на русском в `src/i18n/ru.ts` |
| `packages/contracts` | Схемы и типы запросов и ответов API, общие для backend и админки                            |
| `deploy`             | Сервер: Compose, Caddy (`caddy/`), скрипт выкладки, скрипт первичной настройки              |
| `scripts`            | `e2e-smoke.sh` — собранный сервер в настоящем браузере (так же его запускает CI)            |
| `.github/workflows`  | CI на каждый push, выкладка после CI на `main`                                              |
| `docs`               | Спецификация, исследования, планы                                                           |

## База данных

- Локальный PostgreSQL 18.6 описан в `compose.dev.yaml`: пользователь, пароль и база — `amin`, порт `127.0.0.1:55432`. Перед `pnpm dev` и `pnpm test` база должна быть запущена: `pnpm db:up`. Проект Compose называется `amin` независимо от папки, поэтому все копии репозитория и рабочие копии git используют один и тот же сервер.
- Адрес базы приложение берёт из `DATABASE_URL` — переменная обязательна, значения по умолчанию нет. Для разработки скопируйте `.env.example` в `.env`: там указан адрес локальной базы.
- Интеграционные тесты создают на каждый прогон отдельную базу `amin_test_…` на том же сервере, применяют к ней миграции и удаляют её после прогона; адрес сервера для этого — `TEST_DATABASE_ADMIN_URL` (по умолчанию локальная база).
- Схема описана в `apps/api/src/db/schema.ts` (Drizzle); миграции лежат в `apps/api/drizzle/` и применяются скриптом `apps/api/dist/migrate.js` под блокировкой, поэтому его можно запускать с любого числа процессов и при каждом деплое. `pnpm dev` применяет миграции при старте; если миграция упала, `pnpm dev` печатает ошибку мигратора и завершается целиком: web и worker не запускаются, а успевший стартовать Vite останавливается вместе с ним — устраните причину (обычно база не запущена или случай с журналом и отметкой времени, описанный ниже) и запустите заново. Порядок изменения схемы: правка `schema.ts` → `pnpm db:generate --name <что_изменилось>` → проверка SQL в новом файле → `pnpm db:migrate`. Триггеры и другое, чего Drizzle не описывает, добавляются файлом `pnpm db:generate --custom --name <имя>`. Все копии репозитория делят одну базу `amin`; если ветки расходятся по миграциям, задайте ветке свою базу через `DATABASE_URL` в `.env` и сначала создайте её на сервере (например, `docker exec amin-db-1 psql -U amin -d postgres -c 'CREATE DATABASE amin_<ветка>'`), иначе `pnpm dev` остановится на миграциях с ошибкой `3D000`. Почему ветке нужна своя база: мигратор применяет файлы по отметке времени в журнале — файл старше последней применённой миграции он молча пропустит, а более новый с теми же таблицами упадёт с `42P07`.
- Из кода база доступна через `DatabaseModule`: `@InjectDb() db: Db` — типизированный Drizzle; пул подключений — `DATABASE_POOL`. Транзакции — только через `withTransaction(pool, async (tx) => …)` из `apps/api/src/db/client.ts` (не `db.transaction()`: в drizzle-orm 0.45 соединение с неудавшимся `BEGIN` не возвращается в пул). Пул закрывается в `onApplicationShutdown`, после ответа на текущие запросы. Ошибки базы различаются по коду через `findPgError` и `isUniqueViolation` из `apps/api/src/db/errors.ts`.

## Вход и сессии

- Учётные записи менеджеров лежат в таблице `managers`; роли — `manager` и `admin`. Первого администратора создаёт команда `pnpm create-admin --email <почта> --name <имя>`: пароль генерируется, печатается один раз и при первом входе его обязательно нужно заменить (`must_change_password`). Пока пароль не заменён, доступны только `GET /api/auth/me`, `POST /api/auth/password` и `POST /api/auth/logout`; остальные маршруты отвечают 403 `PASSWORD_CHANGE_REQUIRED`.
- Пароли хранятся как scrypt (N=2^16, r=8, p=2) в виде `scrypt$N$r$p$соль$ключ`: параметры записаны в самом хеше, поэтому их можно поднять без сброса паролей. Единственное правило для пароля — длина от 12 до 128 символов.
- `POST /api/auth/login` (`{ email, password }`) открывает сессию: в ответе — менеджер, в cookie `amin_session` (HttpOnly, Secure, SameSite=Lax; без Secure только в режиме разработки) — случайный токен, в базе (`manager_sessions`) — его SHA-256. Сессия живёт 14 дней с момента последнего использования и не дольше 90 дней с момента входа; продление записывается не чаще раза в 10 минут. `POST /api/auth/logout` завершает сессию, смена пароля завершает все остальные сессии менеджера, деактивация (`active = false`) делает все его сессии недействительными сразу.
- Неверная почта, неверный пароль и деактивированная учётная запись дают один и тот же ответ 401 `INVALID_CREDENTIALS` за одно и то же время (для неизвестной почты пароль сверяется с подставным хешем). После 5 неудач на одну почту или 20 с одного адреса за 15 минут вход отвечает 429 `TOO_MANY_ATTEMPTS` с `Retry-After`; попытки хранятся в таблице `login_attempts` (чистит задача части 4). Неверный текущий пароль в `POST /api/auth/password` считается такой же неудачей, поэтому через украденную сессию пароль не подобрать; этот маршрут отвечает 429 `TOO_MANY_ATTEMPTS`, 403 `INVALID_CURRENT_PASSWORD` или 400 `PASSWORD_UNCHANGED` (новый пароль совпал с текущим).
- Все маршруты, кроме помеченных `@Public()` (проверки состояния, вход), требуют сессию и отвечают 401 без неё; `@Roles('admin')` ограничивает маршрут ролью (403 `FORBIDDEN`); обработчик получает менеджера и сессию через `@CurrentAuth()`. Запрос, меняющий данные (POST, PUT, PATCH, DELETE), чей заголовок `Origin` указывает не на этот сайт (другая схема, хост или порт — сравнивается с тем, что видит Fastify за доверенным прокси), отклоняется с 403 `CROSS_SITE_REQUEST` ещё до проверки сессии; запросы без `Origin` (не из браузера) проходят.
- В журнал пишутся только исходы: `manager signed in`, `sign-in refused` (с причиной `locked` или `invalid_credentials`), `manager signed out`, `password changed` (с числом отозванных сессий) и `password change refused` (с причиной) — всё с идентификатором менеджера; ни почта, ни пароль, ни cookie туда не попадают.

## Менеджеры

- Учётными записями управляет администратор в разделе «Менеджеры» админки (пункт меню виден только роли `admin`, остальным страница отвечает «Нет доступа»). API — только для `admin`, остальным 403 `FORBIDDEN`: `GET /api/managers` (все учётные записи: сначала работающие, затем по имени; постраничной выдачи нет — команда маленькая), `POST /api/managers` (`{ email, name, role }` → учётная запись и `temporaryPassword`), `PATCH /api/managers/:id` (любые из `name`, `role`, `active`), `POST /api/managers/:id/password-reset` (→ `temporaryPassword`).
- Пароль при создании и при сбросе генерирует сервер; он есть только в этом ответе (админка показывает его один раз и не даёт закрыть окно с ним иначе как кнопкой «Готово»), в базе — только хеш, и при первом входе менеджер обязан заменить его своим. Сброс пароля и отключение учётной записи завершают все сессии менеджера сразу; новая роль действует со следующего запроса менеджера; включение тоже завершает сессии, поэтому вход, совпавший по времени с отключением, не оживает после включения. Смена пароля самим менеджером, начатая до сброса, сброс не отменяет: новый пароль записывается, только если хеш в базе всё ещё тот, с которым сверяли текущий.
- Правила: действует только работающий администратор, и это проверяется заново внутри транзакции под общей блокировкой (`pg_advisory_xact_lock`, `underAdminAccessLock` в `apps/api/src/managers/manager-accounts.service.ts`; ей же пользуются изменения разделов «Настройки» и «Поставщики»), а не только при входе запроса: администратор, которого только что понизили или отключили, не завершит уже отправленный запрос (403 `FORBIDDEN`). Свою роль изменить и себя отключить нельзя (403 `CANNOT_CHANGE_OWN_ACCESS`; id сравниваются без учёта регистра), свой пароль меняется в «Сменить пароль», а не сбросом (403 `CANNOT_RESET_OWN_PASSWORD`). Вместе эти правила гарантируют, что работающий администратор есть всегда: действует только он сам, а себя он понизить не может; два администратора, одновременно понижающие друг друга, выполняются по очереди, и второй получает отказ. Почта уникальна без учёта регистра (409 `MANAGER_EMAIL_TAKEN`), неизвестный id — 404 `MANAGER_NOT_FOUND`, id не в формате UUID — 400.
- В журнал пишутся `manager created`, `manager updated` (с перечнем изменённых полей и числом завершённых сессий), `manager password reset` и отказы `manager change refused` (с действием и причиной) — с идентификаторами администратора (`actorId`) и учётной записи (`managerId`); ни почта, ни пароль туда не попадают.

## Очередь задач

- Очередь — [pg-boss](https://pgboss.io) 12 в той же базе, схема `pgboss`. Схему ставит миграция `0003_pgboss.sql` — вывод `getConstructionPlans('pgboss')` без собственной обёртки `BEGIN … COMMIT` (её `COMMIT` завершил бы транзакцию мигратора на середине); файл создаёт `pgbossInstallSql()` из `apps/api/src/queue/pgboss-sql.ts`, руками он не правится, тест сверяет их. Очереди из реестра `apps/api/src/queue/queues.ts` создаёт и обновляет шаг миграции `dist/migrate.js` (`pnpm db:migrate`, `pnpm dev`): ни один процесс не зависит от того, какой стартовал первым. При обновлении pg-boss нужна новая custom-миграция из `getMigrationPlans()`, пропущенная через ту же `withoutTransaction()`, и новое значение `PGBOSS_SCHEMA_VERSION` — иначе worker не стартует.
- Обработчик, который бросает `TerminalJobError` (`apps/api/src/queue/terminal-job-error.ts`), проваливает задачу сразу, без оставшихся повторов, и отправляет её в `dead-letter` (`work()` с `perJobResults`).
- Новая очередь объявляется в реестре через `defineQueue<Данные>(имя, параметры)`; по умолчанию три повтора с растущей случайной задержкой (5–10 с, 10–20 с, 20–40 с), задача дольше пяти минут отзывается и повторяется, исчерпавшая повторы — копируется в очередь `dead-letter` с именем исходной очереди и ошибкой и хранится там год (`DEAD_LETTER_RETENTION_SECONDS`; в админке — раздел «Ошибки», вкладка «Задачи»: вернуть в работу — `redrive` — или удалить). `policy` и `partition` очереди задаются только при создании: изменить их — значит завести очередь под новым именем; исключение — очередь с `recreateOnPolicyChange` (её задачи ничего не несут): шаг миграции удаляет её вместе с задачами и расписаниями и создаёт заново, а без этого признака изменённая политика останавливает миграцию. Повторяющиеся задачи — в `APP_SCHEDULES` (cron в UTC, `key` — `singletonKey` задач расписания, тот же, что у задач, которые ставит код); расписание записывает worker при старте.
- Web только ставит задачи: `QueueService.enqueue(очередь, данные, { tx })` — с `tx` задача пишется в той же транзакции, что и данные (откат убирает обе); pg-boss в web не стартует и соединений своих не открывает, поэтому web поднимается и при недоступной базе.
- Worker выполняет задачи: обработчик — `jobHandler(очередь, async (job) => …)` в списке, который возвращает `appJobHandlers()` (`apps/api/src/worker/worker.module.ts`); исключение из обработчика проваливает попытку. Обработчик получает задачу с `retryCount` и `retryLimit`: `isLastAttempt(job)` — после неудачи этой попытки повторов не будет (задача отправки, например, тогда отмечает сообщение `failed`). Задача дольше `expireInSeconds` проваливается и повторяется, пока обработчик может ещё работать: долгая работа проверяет `job.signal` и прекращается. В журнале — `job completed` / `job failed` с очередью, идентификатором задачи и номером попытки, данные задачи в журнал не пишутся. Строку `job failed` пишет только исключение из обработчика (последняя такая неудача — уровнем error); попытка, которую pg-boss провалил сам (по `expireInSeconds` или при остановке worker), получает `job failed`, только если обработчик после отмены `job.signal` бросил исключение; если он вернулся обычным образом, в журнале будет `job completed`, хотя попытка уже провалена. При остановке worker сначала ждёт текущую задачу (до 15 с, `QUEUE_STOP_TIMEOUT_MS`), потом закрывает пул; задача, не успевшая за этот срок, проваливается как попытка (`pg-boss shut down while active`): повторится, если повторы остались, иначе уйдёт в `dead-letter` — поэтому задачи идемпотентны (спецификация, раздел 10).
- Задача `cleanup.run` раз в 15 минут удаляет попытки входа старше 15 минут, сессии — истёкшие, старше 90 дней или деактивированных менеджеров — поиски старше 30 дней вместе с их предложениями (раздел «Поиск»), сбои запросов к поставщикам старше 30 дней (раздел «Ошибки»), события каналов, полученные больше 30 дней назад (раздел «Диалоги»), и недописанные файлы сообщений (`*.part` в `MEDIA_DIR` старше суток — остаются, если worker убит во время записи).
- Задачи каналов (раздел «Диалоги»): `webhook.process` — прочитать сохранённое событие канала (минута на попытку, повторы по умолчанию), `media.fetch` — скопировать файл вложения (одна задача на файл за раз: `policy: 'exclusive'` по id вложения), `message.send` — отправить исходящее (до пяти повторов, от 10–20 с до 160–320 с), `whatsapp.contacts` — узнать у WAHA LID разрешённых номеров и `preexisting` (раз в 10 минут, при включении сессии и при изменении списка; одна выполняется и одна ждёт — `stately`, у расписания и у постановки из кода один ключ), `channel.watchdog` — сторож канала (раз в минуту, без повторов), `channel.reconcile` — сверка (её ставит сторож; одна за раз, повторы по умолчанию). Данные этих задач — только UUID записей или ничего.
- Задача `catalog.sync` обновляет каталог одного поставщика (раздел «Каталог поставщиков»); `catalog.sync-all` раз в сутки (22:00 UTC — 04:00 в Бишкеке) ставит её каждому включённому и настроенному поставщику.
- Признак жизни worker: при заданном `WORKER_HEARTBEAT_FILE` старт и каждый такт перезаписывают файл текущим временем; проверка состояния контейнера (часть 7) смотрит на время изменения файла (не на содержимое). Файл подтверждает, что процесс жив, но не что база отвечает. Если worker не может стартовать (база недоступна, схема pg-boss другой версии), он пишет строку `worker failed to start` и завершается с кодом 1.

## Поставщики

- Записи поставщиков — в таблице `suppliers`; их создают миграции (`0005_suppliers_seed.sql`: `kompas` — Kompas, `crystalbay` — Crystal Bay), админка поставщиков не создаёт. Адреса и токена в базе нет: поставщик с номером `N` (колонка `env_index`) берёт их из переменных `SUPPLIER_<N>_BASE_URL` и `SUPPLIER_<N>_API_TOKEN`. Заданы обе — поставщик настроен; обе не заданы или пусты — не настроен, запросов к нему нет. Адрес — `https://` (`http://` только для `localhost`, `127.0.0.1`, `[::1]` — например `http://[::1]:8080`: токен идёт в строке запроса). Одна переменная без другой, адрес не https или с логином, строкой запроса, якорем, адрес, оканчивающийся на `/export/default.php` (его добавляет клиент: нужен адрес установки), токен с пробелом — процесс не стартует и называет переменную, не печатая значения; если в старом `.env` остался адрес с пустым токеном, закомментируйте адрес. Токен, в котором есть что-то кроме букв, цифр, `-`, `_` и `.`, пишите в одинарных кавычках (`SUPPLIER_1_API_TOKEN='a$b&c'`): `deploy.sh` исполняет `/opt/amin/.env` как bash, а Compose подставляет `$` в значениях. Токен с одинарной кавычкой `'` так не записать (Compose и bash читают её по-разному) — такой токен не поддерживается, попросите у поставщика другой. При `pnpm dev` с заданными переменными процессы держат настоящие токены в памяти. `SUPPLIER_<N>_XMLGATE_TOKEN` не читается: XML Gate не используется. На сервере переменные `SUPPLIER_1_*` и `SUPPLIER_2_*` из `/opt/amin/.env` получают web и worker (и их пробный запуск при выкладке), шаг миграций — нет. Переменные номера, на который не ссылается ни один поставщик, ничем не используются — раздел «Поставщики» их называет.
- `SuppliersService` (в web и в worker): поставщики с состоянием (`configured` — переменные заданы, `enabled` — включён администратором), поиск по id и коду, адаптер настроенного поставщика (`adapterFor`; один на поставщика и процесс). Адаптер SAMO (`apps/api/src/suppliers/samo/`) умеет справочники: `listDepartures()` (`SearchTour_TOWNFROMS`), `listCountries(город)` (`SearchTour_STATES`), `listResorts`, `listMeals`, `listHotels` (город, страна; `SearchTour_TOWNS`, `SearchTour_MEALS`, `SearchTour_HOTELS` — SAMO отдаёт их только для пары город вылета и страна); название — то из `name` и `nameAlt`, что написано кириллицей (у Kompas это `name`, в примере документации — `nameAlt`), второе сохраняется как латинское, если оно другое (у отелей и питания Kompas оба одинаковые — латинского нет); «ничего не найдено» (`no_results`) — пустой список; курорты, питание и отели приходят с числом пропущенных строк. Поиск цен (`searchOffers`) и перепроверку предложения (`recheckOffer`) адаптер делает методом `SearchTour_PRICES` (раздел «Поиск»), описание отеля добавит часть, где впервые показывается карточка отеля. О каждом неудачном запросе, который ушёл к поставщику, транспорт сообщает журналу сбоев (`SamoTransportOptions.onFailure` → `SupplierErrorLog`, раздел «Ошибки»), кроме отменённого вызывающим и `busy` (время вышло в нашей очереди за свободным местом); ответ, который адаптер не смог прочитать (`unknown` после удачного запроса), журналу передаёт `SuppliersService`.
- Запрос к поставщику — GET `{адрес}/export/default.php?samo_action=api&version=1.0&oauth_token=…&type=json&action=…`: таймаут (ожидание своей очереди входит в него), предел размера ответа и предел одновременных запросов к поставщику в процессе (остальные ждут по порядку) берутся из раздела «Настройки», группа «Поиск» (по умолчанию 15 с, 32 МиБ и два запроса); перенаправления не выполняются. Пределы транспорт спрашивает в начале каждого запроса (`SamoTransportOptions.limits`; `SuppliersService` отдаёт их из настроек), поэтому изменённая настройка действует на запросы, начатые не раньше чем через минуту после неё (раздел «Настройки»); чтение пределов в таймаут запроса не входит — оно ограничено таймаутами базы (до 25 с, и только до первого удачного чтения настроек или после минуты простоя процесса), а отмена вызывающим прерывает и его; меньший предел одновременных запросов не прерывает идущие, а ждущие запросы сохраняют очередь (`ConcurrencyLimit.setMax`). Ответ проверяется схемой: обязательны только используемые поля. Любой сбой, кроме отмены вызывающим (тогда вызов отклоняется причиной его сигнала), — `SupplierError` с кодом из общего набора спецификации (`auth`, `timeout`, `bad_request`, `narrow_range`, `no_results`, `unavailable`, `unknown`), номером ошибки SAMO и HTTP-статусом, если они есть, и коротким пояснением без токена; адреса запроса, тела ответа и исходной ошибки в нём нет. В журнале — одна строка на запрос (`supplier request` уровнем debug, `supplier request failed` уровнем warn, `supplier request cancelled` уровнем debug, когда вызывающий отменил запрос): поставщик, метод, имена параметров (без значений), время и исход.
- Раздел «Поставщики» админки (пункт меню только у `admin`): каждый поставщик — настроен ли (без адреса и токена: только есть ли переменные), включён ли, комиссия, состояние каталога и задача его обновления. Состояние: «Работает» (последняя синхронизация успешна), «Не работает» (поставщик нас не пускает — `auth`: не принят токен или IP сервера; спецификация, раздел 11), «Сбой обновления» (другой сбой), «Каталог не загружен»; ниже по-русски — исход последней попытки и её время, время последней успешной, что она увидела, сколько строк пропустила и что удержала от отключения, а при сбое — исходный текст ошибки («Подробности»). Задача в очереди: «В очереди», «Обновляется» или «Попытка не удалась, следующая — <время>»; пока она есть, список обновляется сам раз в 10 с. Кнопки: «Обновить каталог» (у ненастроенного недоступна), «Отключить» / «Включить», «Изменить комиссию» (0–100 %, не больше двух знаков после запятой; пустое поле — не задана). Комиссия пока только хранится: применять её будут заявки (этап 4).
- API раздела — только для `admin` (остальным 403 `FORBIDDEN`), с проверкой `Origin` и сессии: `GET /api/suppliers` (поставщики в порядке номеров и `unusedEnvIndexes` — номера `N`, у которых заданы `SUPPLIER_<N>_*`, но нет поставщика), `PATCH /api/suppliers/:id` (любые из `enabled`, `commissionPercent` — число или `null`; под общей блокировкой изменений администратора с повторной проверкой, что он ещё администратор; в журнале `supplier updated` с новыми значениями или `supplier change refused`), `POST /api/suppliers/:id/sync` (→ `queued` и поставщик: `true` — задача поставлена; `false` — задача уже есть, и `catalog.job` говорит, ждёт ли она worker, идёт или ждёт повтора и до какого времени; выключенного поставщика обновить можно, ненастроенного — нет: 409 `SUPPLIER_NOT_CONFIGURED`; в журнале `catalog sync requested`). Нет поставщика — 404 `SUPPLIER_NOT_FOUND`, id не UUID — 400. Ни адрес, ни токен в ответы не попадают.
- Тесты запросов ходят к тестовому серверу SAMO (`apps/api/test/support/fake-samo-server.ts`): он отвечает образцами из `apps/api/test/fixtures/samo/` (производными от примеров документации), из `apps/api/test/fixtures/samo/kompas/` (сокращённые живые ответы Kompas 2026-10-08, без токена и адреса; README папки говорит, какой образец откуда) или ответом, который задал тест. Живые API поставщиков тесты не вызывают.
- **Проверка поставщика** (`apps/api/src/suppliers/supplier-probe.ts`): `node dist/supplier-probe.js --supplier <N>` один раз вызывает каждый читающий метод, которым пользуется приложение (города вылета, страны, курорты, питание, отели, валюты, страница цен и вторая, если она есть, перепроверка первого предложения — около десяти запросов; ни бронирований, ни заявок), тем же транспортом и адаптером, и печатает отчёт JSON: по каждому запросу — время, исход, число строк, поля строк и типы их значений, `pager`; по каждому шагу — что прочитал адаптер (строки, пропущенные строки и где, страницы, продаваемые предложения, итог перепроверки). Значений из ответов в отчёте нет, текст ошибки — без токена и адреса, поэтому отчёт можно пересылать. Город вылета по умолчанию — Бишкек, страна — первая из его стран, даты — неделя через две недели, 7 ночей, двое взрослых (`--departure <id> --country <id> --from <дата> --days <N> --nights <N>`). Код выхода 0 — ни один шаг не упал («ничего не найдено» — не сбой), 1 — шаг упал или поставщик не настроен, 2 — неверные аргументы. Пределы транспорта — значения по умолчанию раздела «Настройки»; базу команда не трогает. На сервере: `cd /opt/amin && sudo -u deploy docker compose run --rm --no-deps -T web node dist/supplier-probe.js --supplier 1`.

## Каталог поставщиков

- У каждого поставщика свой каталог: `supplier_departures` (города вылета), `supplier_countries`, `supplier_routes` (какие страны продаются из какого города), `supplier_resorts`, `supplier_meals` (группы питания — их id принимает фильтр поиска), `supplier_hotels` (курорт, категория как у поставщика и её id, группы категорий для фильтра звёзд, координаты). Ключ строки — поставщик и id у поставщика (`external_id`). `name` — русское название, если поставщик его даёт, `latin_name` — латинское. Строки не удаляются: то, чего поставщик больше не отдаёт, получает `active = false` после первой полной синхронизации без него и включается обратно, если появится снова.
- Синхронизация (`CatalogSync`, worker): города вылета → страны каждого города → по каждой стране курорты, питание и отели всех городов, откуда она продаётся. Одновременно — не больше запросов к поставщику, чем разрешает настройка «Одновременных запросов к поставщику» (по умолчанию два; читается в начале синхронизации); в памяти — ответы одной страны (одинаковые курорты и отели разных городов пишутся один раз); запись — пачками по 1000 строк, меняются только строки, данные которых изменились (повтор неизменного каталога ничего не пишет). Неактивными строки становятся только в конце полностью успешной синхронизации; сбой посередине оставляет прежний каталог рабочим. Слишком резкое сокращение откладывается на одну синхронизацию: если страна, которую поставщик ещё продаёт, теряет больше чем max(20, 30 % активных) своих курортов или отелей, они остаются активными; если город вылета, который поставщик ещё отдаёт, теряет больше половины своих маршрутов (например, пустой ответ `SearchTour_STATES` для одного города), маршруты остаются активными, а с ними и страны, которые продаются только из этого города, с их курортами и отелями (активный маршрут никогда не ведёт в неактивную страну); если городов вылета или стран стало меньше половины прежнего или группы питания пропали совсем, активным остаётся весь каталог (частичная потеря питания принимается сразу: групп мало). Следующая синхронизация, увидевшая то же самое, принимает это как настоящее. Синхронизация, удержавшая весь каталог, всё равно записывает, какие города и страны сами потеряли слишком много: следующая принимает только их, а резкое сокращение другого города или страны, впервые замеченное ею, удерживает один раз. Ответ без единого города вылета считается сбоем (повторяется): каталог не стирается. Города вылета и страны читаются строго (плохая строка — сбой); курорты, питание и отели — построчно: строка без нужного поля пропускается и считается (в журнале — `catalog rows skipped` с путями полей, без значений), больше 1 % строк ответа (не меньше одной, не больше 50) — сбой `unknown`. Неверный формат необязательного поля (категория, координаты, группы категорий) читается как отсутствие поля. Отель или курорт, который поставщик показывает под двумя странами, остаётся под первой.
- Состояние — в `suppliers`: `last_sync_at` (время последней успешной), `last_sync_attempt_at`, `last_sync_outcome` (`ok`, код ошибки поставщика, `internal` — сбой у нас, `interrupted` — задачу остановили), `last_sync_error` (короткий текст без токена и адреса; при `ok` — что удержано от отключения), `last_sync_counts` (сколько чего увидела последняя успешная, сколько строк пропущено и что удержано). Колонки синхронизации не двигают `updated_at` поставщика: он меняется только от его собственных полей.
- Очередь: одна задача на поставщика в очереди или в работе (`exclusive` с id поставщика как `singletonKey`); повторная просьба, пока она есть, получает `null` от `CatalogJobs.requestSync(id)` (его вызывает кнопка «Обновить каталог» раздела «Поставщики»); где задача сейчас — `CatalogJobs.pendingSync(id)` (по `QueueService.findPending`). Задача живёт до трёх часов (`expireInSeconds`) и подтверждает работу каждые 30 с (`heartbeatSeconds: 60`): задачу убитого worker супервизор проваливает через минуту-две без пульса, и она уходит в обычный повтор (через 5–10 минут) вместо того, чтобы держать поставщика часами; до повтора место поставщика в очереди занято. `timeout`, `unavailable`, проходящие сбои у нас (`internal`: база перезапускается, соединение потеряно или не дождалось ответа) и пустой список городов повторяются (три раза, через 5–10, 10–20, 20–40 минут); `auth`, `bad_request`, `unknown`, `narrow_range`, `no_results` и устойчивые сбои у нас (`internal`: ошибка PostgreSQL классов SQLSTATE 21, 22, 23, 42 — нарушение ограничения, неверные данные, схема — где угодно в цепочке `cause`, или `TypeError` в нашем коде) — нет: задача сразу уходит в `dead-letter` (строка `job failed` уровнем error с `terminal: true`), ошибка записана у поставщика, вернуть задачу после исправления — `redrive`. Поставщик с токеном, но без разрешённого IP, даёт раз в сутки одну задачу в `dead-letter` (`auth`, строка `job failed` уровня error); до разрешения IP его можно отключить в разделе «Поставщики». Запросы ждут ответа столько, сколько разрешает настройка «Время на запрос к поставщику» (по умолчанию 15 с); справочник отелей страны — не меньше 60 с (больше, если настройка больше). Выключенный администратором поставщик по расписанию не обновляется, по просьбе — да; ненастроенный пропускается.

## Поиск

- Запрос в общей модели (`packages/contracts/src/search.ts`, `SearchQuerySchema`): город вылета и страна по названию, необязательные курорты и группы питания по названию, даты вылета диапазоном (не больше 31 дня, первая — не раньше сегодняшнего дня в Бишкеке и не дальше 18 месяцев), ночи диапазоном (1–30), взрослые (1–9), возрасты детей (до трёх, 0–17), звёзды (1–5) и бюджет (в сомах или в валюте, у которой может быть курс). Названия сравниваются без учёта регистра, лишних пробелов и `ё`, по-русски и латиницей.
- `SearchService` (`apps/api/src/search/`): названия переводятся в id каждого поставщика по его каталогу (только активные строки); поставщики — включённые и настроенные, у которых есть маршрут «город вылета → страна» (`supplier_routes`). Название, которого не знает ни один такой поставщик (город, страна среди стран этого города, курорт, питание), — ответ `kind: 'unknown'` с подходящими вариантами, поставщики не спрашиваются. Если искать не у кого (ни одного включённого и настроенного поставщика) или в их каталогах ещё нет ни одного города вылета, ответ — `kind: 'unavailable'` (`no_suppliers`, `no_catalog`): это техническое состояние, а не «такого города нет». Поставщик без запрошенных курортов или питания не спрашивается (`not_searched`). Звёзды переводятся в группы категорий `STARS` по отелям каталога; предложения потом всё равно проверяются по звёздам.
- Даты делятся на окна (по неделе, пока позволяет настройка «Запросов к поставщикам на один поиск» и пока окон у поставщика не больше, чем его одновременных запросов — ожидание места входит в таймаут запроса; иначе окна длиннее); поставщик, которому не хватило запросов, не спрашивается, и результат неполный. Все окна всех поставщиков спрашиваются сразу — каждый запрос со своим таймаутом и в пределах одновременных запросов поставщика; поставщиков ждут не дольше 25 с (`SEARCH_DEADLINE_MS`), запрос, не успевший к этому сроку, считается `timeout`. Запрос, которому пришлось ждать места (его занимали наши же запросы — например, другого поиска в то же время) и у которого кончилось время, — тоже `timeout`, но с пометкой `busy`: поставщику не досталось всё время, это наша очередь, а не его сбой; в журнале — строка `outcome: 'busy'`, у поставщика в результате — `busy: true` («занято нашими запросами», а не «не ответил»), если других сбоев у него не было. Ответ «диапазон слишком широк» (`narrow_range`, SAMO 101, 102, 105) — один повтор с первой половиной дат и ночей, если в пределе запросов осталось место (`narrowed: true`); часть диапазона при этом не искалась, поэтому поставщик `partial` и результат неполный. Остальные ошибки — поставщик (или его окно) пропускается, результат помечается `partial`; «ничего не найдено» (`no_results`) — не ошибка. Читается только первая страница каждого запроса — у Kompas это 100 самых дешёвых отелей окна; сколько страниц всего, адаптер знает (`pages` из `pager` ответа), но поиск дальше первой не идёт: самые дешёвые уже в ней.
- Предложения: цена поставщика в его валюте и справочно в сомах по курсу из настроек (курс сохраняется в предложении; у валюты без курса цены в сомах нет, предложение остаётся, в журнале — `no som rate for a currency of the offers …`); без мест в отеле или на рейсе туда или обратно и со stop-sale отбрасываются, как и предложения не тех звёзд и дороже бюджета; сортировка — по цене в сомах, предложения без неё — после, по валюте и цене. Поиск и все его предложения пишутся одной транзакцией, пачками по 1000 строк (`searches`: запрос, хеш запроса, `partial`, состояние поставщиков, время; `offers`: снимок предложения, параметры для перепроверки, место в выдаче); предложения не меняются. Полный (не `partial`) результат того же запроса используется повторно в течение настройки «Срок кеша поиска» (по умолчанию 5 минут; 0 — без кеша); в журнале — `search done`.
- Адаптер SAMO: валюта запроса — из `SearchTour_CURRENCIES` (доллары США, если направление их даёт, иначе выбранная в форме оператора; от неё зависят не цены предложений — они в валюте тура, — а `convertedPrice`, по которому SAMO упорядочивает страницу, и `COSTMIN`/`COSTMAX`; адаптер помнит её сутки, одновременные окна делят один запрос; этот запрос — раз в сутки на направление — в предел запросов на поиск не входит), цены — `SearchTour_PRICES` с самой низкой ценой отеля (`PARTITION_PRICE=32`), по возрастанию цены (`SORT=ASC`), с явными флагами (`FREIGHT=1`, `FILTER=1`, остальные 0). Ответ разбирается по строкам: строка без нужного поля пропускается, слишком много таких строк — `unknown`. 2 000 цен (около 5 МБ) разбираются за несколько десятков миллисекунд (время печатает тест `a large answer`: `pnpm exec vitest run apps/api/src/suppliers/samo/samo-prices.spec.ts --silent=false`). Признак `bron` («можно бронировать») сохраняется в `raw.bookable`, но предложение не отбрасывает (в живых ответах Kompas он у всех цен `true`). Перепроверка — тот же запрос на дату, ночи, отель и состав предложения с группировкой по вариантам отеля (`PARTITION_PRICE=63`); предложение ищется по id, иначе по ключам номера, питания, размещения, тура и программы (у Kompas id того же предложения в новом ответе отличается двумя знаками, так что находят его ключи).
- API — для менеджеров и администраторов, с проверкой `Origin` и сессии: `POST /api/search` (запрос → `kind: 'results'` с `searchId`, `partial`, `cached`, состоянием каждого поставщика, `total` и первыми 50 предложениями, `kind: 'unknown'` или `kind: 'unavailable'` — искать не у кого (`no_suppliers`) или каталог ещё пуст (`no_catalog`); ошибки запроса — 400 `VALIDATION_FAILED`), `GET /api/searches/:id/offers?page=N` (следующие страницы по 50; нет поиска — 404 `SEARCH_NOT_FOUND`), `POST /api/offers/:id/recheck` (`same`, `changed` с новой ценой, `unavailable`, `unconfirmed` — поставщик выключен или не ответил; кеш не используется, ничего не записывается; нет предложения — 404 `OFFER_NOT_FOUND`).
- Списки формы поиска — `GET /api/search/options?departure=…&country=…` (менеджерам и администраторам): города вылета и группы питания поставщиков, которых спросил бы поиск (`SuppliersService.searchable()`: включены, настроены, адаптер ищет), страны, которые продаются из выбранного города, курорты и звёзды отелей выбранной страны; страна без города — 400. Только активные строки каталога, чтение по индексам, не больше 5 000 строк на список и 500 названий. Названия разных поставщиков, которые отличаются только регистром, `ё` или пробелами, — одно название (так, как его пишет первый по номеру поставщик): поиск сравнивает названия так же и спрашивает каждого, кто его знает. По тому же правилу (`distinctNames`) собираются варианты ответа `kind: 'unknown'`. Списки одного состояния формы процесс хранит минуту; включение и отключение поставщика видны сразу. Искать не у кого или каталоги пусты — `unavailable` (`no_suppliers`, `no_catalog`), как у поиска.
- Раздел «Поиск туров» админки (пункт меню у всех): форма по спискам каталога (город вылета, страна, курорты, даты вылета и ночи диапазоном, взрослые, дети с возрастами, питание, звёзды, бюджет с валютой); запрос проверяется той же схемой, что на сервере, до отправки. Пока поиск идёт, кнопка «Искать» недоступна. Результаты: пометка неполного результата и как ответил каждый поставщик (отдельно — «занято нашими запросами»: запросы ждали мест, занятых другими нашими поисками, поставщик не виноват), пометка результата из кеша, таблица предложений по цене (отель и категория, курорт, номер и питание, дата вылета и ночи, цена в валюте поставщика и справочно в сомах или «нет курса», места в отеле и на рейсах туда и обратно, мгновенное подтверждение, поставщик) с переходом по страницам и «Перепроверить цену» у каждого предложения (та же цена, новая цена, предложения больше нет, не удалось проверить). Неизвестное название — подсказка с вариантами; искать не у кого или каталоги не загружены — предупреждение, кнопка «Искать» недоступна.
- Поиски и предложения хранятся 30 дней: задача `cleanup.run` удаляет более старые пачками по 20 поисков, не больше 50 пачек за запуск. С этапа 4 предложения, на которые ссылается заявка, не удаляются.

## Настройки

- Каждая настройка описана в коде, в `packages/contracts/src/settings.ts` (`SETTINGS`): ключ `<группа>.<имя>`, группа, схема zod с допустимым диапазоном, значение по умолчанию и вид поля для админки (`input`: целое число с единицей, курсы валют или список номеров телефонов). Описание общее для backend и админки: значение проверяется одной и той же схемой в форме и на сервере. Подписи и пояснения — в `apps/admin/src/i18n/ru.ts` (`settings.items`, названия групп — `settings.groups`). Новая настройка — запись в `SETTINGS` (новая группа — ещё и в `SETTING_GROUPS`) и её строки в `ru.ts`; тест админки проверяет, что они есть у каждой.
- Группа «Поиск»: время на запрос к поставщику (3–120 с, по умолчанию 15), одновременных запросов к поставщику (1–10, 2), предел размера ответа (1–256 МиБ, 32), запросов к поставщикам на один поиск (1–30, 6), срок кеша поиска (0–60 мин, 5; 0 — без кеша), предложений для AI (1–20, 8). Первые три действуют в каждом запросе к поставщику (раздел «Поставщики»), запросы на поиск и срок кеша — в поиске (раздел «Поиск»), предложения для AI прочитает этап 4. Группа «Бизнес»: курс сома — сомов за единицу USD, EUR, RUB, KZT (у каждой валюты свой курс или никакого; от 0,0001 до 10 000, не больше четырёх знаков после запятой); по умолчанию курсов нет: справочную цену в сомах поиск покажет только для валюты с курсом. Группа «WhatsApp»: разрешённые номера (`whatsapp.allowedNumbers`) — до 20 номеров в международном формате, хранятся цифрами без `+` (`996555123456`; `PhoneNumberSchema` и `normalizePhoneNumber` в `packages/contracts/src/phone-numbers.ts`), каждый один раз; по умолчанию список пуст (раздел «Диалоги»). В форме админки номера вводятся по одному в строке, с `+`, пробелами, скобками и дефисами; повтор убирается, строка, которая не номер, называется по её номеру. Там же — возраст сообщения, старше которого AI не отвечает (`whatsapp.maxReplyAgeMinutes`, 1–1440 мин, по умолчанию 30), и темп номера (часть 6, раздел «Диалоги»): исходящих в минуту (`whatsapp.sendsPerMinute`, 1–30, 6), сообщений одному клиенту в час (`whatsapp.sendsPerContactHour`, 1–120, 20), пауза между исходящими одного диалога (`whatsapp.pauseSeconds`, 0–600 с, 5) и случайная добавка к ней (`whatsapp.pauseJitterSeconds`, 0–600 с, 5), минимум и предел «печатает» (`whatsapp.typingMinSeconds`, 0–30 с, 2; `whatsapp.typingMaxSeconds`, 0–60 с, 8; предел 0 — ответы без «печатает»). Группа «Сторож и сверка» (раздел «Диалоги»): порог тишины канала (0–1440 мин, по умолчанию 0 — не перезапускать из-за тишины), период сверки (1–60 мин, 5), сбоев отправки подряд до перезапуска сессии (1–20, 3). Группы «AI» и «Темп ответа» — в следующем пункте; остальные группы спецификации добавят их части и этапы.
- Группа «AI» (этап 4): AI включён (по умолчанию выключен до живой проверки), модель (из `AI_MODELS`, `gpt-6-luna`), уровень рассуждения (`low`), шагов за ход (1–12, 6), сообщений в контексте (10–100, 40), дневной предел расхода (1–100 $, 5). Группа «Темп ответа»: ожидание тишины (0–60 с, 8), предел ожидания серии (5–300 с, 40), повторов хода подряд (0–5, 2). В «Бизнесе» — часы работы менеджеров (по умолчанию пн–сб 09:00–18:00 по Бишкеку) и срок ответа после заявки (текст для рабочего и нерабочего времени). Значения по умолчанию действуют сразу; поля для включателя, выбора, часов и текстов появятся в части 5 этапа 4 — до тех пор раздел показывает их значение с пометкой «Поле для изменения появится позже», числа меняются как обычно.
- В базе — только изменённые значения: `settings` (`key`, `value` jsonb, `updated_by`, `updated_at`) и журнал `settings_history` (`old_value` и `new_value`, NULL — сохранённого значения не было или оно удалено, то есть действует значение по умолчанию; `manager_id`, `created_at`). Изменение — одна короткая транзакция: запись значения и строки журнала вместе, под той же блокировкой, что и действия раздела «Менеджеры»; под ней администратор проверяется заново, а изменения настроек записываются по одному, поэтому старое значение каждой строки журнала — ровно то, что сохранило изменение перед ней. Изменение, после которого действующее значение то же (то же значение ещё раз, значение по умолчанию, когда ничего не сохранено, сброс несохранённого), ничего не пишет.
- Чтение — `SettingsService.get(ключ)` (`apps/api/src/settings/`, в web и в worker, один на процесс): сохранённое значение или значение по умолчанию. Процесс читает таблицу целиком не чаще раза в 30 с (`SETTINGS_CACHE_MS`). Когда 30 с прошли, вызов сразу получает прочитанное раньше, а новое чтение идёт в фоне — пока прочитанному меньше 60 с; до первого удачного чтения и после более долгого простоя вызовы ждут чтения (все — одного и того же). Поэтому изменение из админки действует во всех процессах на вызовы, сделанные не раньше чем через минуту после него. Сохранённое значение, которое больше не проходит схему (код изменился), заменяется значением по умолчанию, и в журнале один раз появляется `stored setting ignored: …` с ключом и кодом проблемы; ключ, которого код не знает, не читается. Если база не ответила, остаются прежние значения (до первого чтения — значения по умолчанию), в журнале — `settings could not be read; …`, следующая попытка — через 30 с.
- API — только для `admin` (остальным 403 `FORBIDDEN`), с проверкой `Origin` и сессии, как у остальных маршрутов: `GET /api/settings` (каждая настройка: `key`, `group`, `value` — действующее, `default`, `overridden`, `storedValueIgnored`, `input`, `updatedAt`, `updatedBy` — имя администратора), `PUT /api/settings/:key` (`{ value }` → настройка и `changed`; значение вне схемы — 400 `VALIDATION_FAILED` с путями внутри `value`), `DELETE /api/settings/:key` (сброс к значению по умолчанию), `GET /api/settings/history?before=…&limit=…` (новые сначала, по 50, не больше 200; `nextBefore` — для следующей страницы; имя администратора). Неизвестный ключ — 404 `SETTING_NOT_FOUND`. В журнал пишутся `setting changed` (действие, ключ, `actorId`) и `setting change refused`; значения — в `settings_history`.
- В админке — раздел «Настройки» (пункт меню только у `admin`): настройки по группам с действующим значением, значением по умолчанию, кем и когда изменены; «Изменить» открывает форму с проверкой по схеме, «Сбросить» возвращает значение по умолчанию; ниже — журнал изменений с подгрузкой старых записей.

## Ошибки

- Раздел «Ошибки» админки — только для `admin`: вкладка «Поставщики» (сбои запросов к поставщикам), вкладка «Задачи» (задачи в очереди `dead-letter`) и вкладка «Доставка» (сообщения клиентам, которые не ушли, — этап 3, часть 6). Сбои инструментов AI добавит этап 4 — своим списком рядом. Страница грузится при первом открытии, как остальные разделы (`lazySection`, раздел «Админка»).
- Сбои запросов к поставщикам — таблица `supplier_errors` (миграция `0011_supplier_errors`): поставщик, метод SAMO, код ошибки из общего набора (кроме `no_results` — это пустой ответ, а не сбой), номер ошибки SAMO, HTTP-статус, короткое пояснение транспорта без токена (`SupplierError.detail`), длительность и время. Самого запроса, его параметров и тела ответа в ней нет; управляющие символы пояснения заменяются пробелами. Не пишутся: `no_results`, вызов, отменённый вызывающим, вызов, который так и не ушёл к поставщику, и `timeout` с пометкой `busy` (время вышло в нашей очереди за свободным местом, в том числе у вызова, отправленного после ожидания, — это не сбой поставщика). Пишет `SupplierErrorLog` (`apps/api/src/suppliers/`, в web и в worker): запрос не ждёт записи — сбой кладётся в память и пишется пачкой (до 200 строк одним запросом, одна запись за раз) через секунду или сразу, когда пачка полна; оставшееся записывается при остановке процесса (ожидание — до 5 с). Если база медленная или недоступна, в памяти ждут до 2 000 сбоев, а пачка, которую база не приняла, отбрасывается: запросы к поставщикам идут как раньше, а о непопавших в журнал (в том числе пришедших после остановки журнала, пока worker дорабатывает задачу) — одна строка `supplier failures not recorded` (warn, число `lost`) не чаще раза в минуту и при остановке; строка `supplier request failed` каждого сбоя остаётся в журнале процесса. Хранятся 30 дней: `cleanup.run` удаляет более старые пачками по 5 000 строк, не больше 20 пачек за запуск.
- Задачи в `dead-letter` читаются прямо из таблицы pg-boss (`DeadLetterJobs`, `apps/api/src/queue/dead-letter-jobs.ts`): очередь, откуда задача пришла, время сбоя, число попыток, ошибка последней попытки (`name` и `message`, без стека) и данные — только ключи верхнего уровня (до 10) и значения, которые являются id (id поставщика показывается его названием); остальные значения могут быть персональными и из базы не читаются. «Перезапустить» — `redrive` pg-boss: задача встаёт в свою очередь новой задачей; повторный вызов ничего не делает (`gone`). Если в очереди уже есть задача, которая может быть только одна (синхронизация того же поставщика), перезапуска нет (`conflict`): задача остаётся с пометкой, её можно перезапустить позже, а нетронутую pg-boss удаляет через 7 дней; очереди, которой больше нет, — `unroutable`. «Удалить» удаляет задачу совсем. Оба действия — после подтверждения; в журнале процесса — строки `dead-letter job redriven` и `dead-letter job deleted` с id задачи, очередью, исходом и id администратора.
- API — только для `admin`, с проверкой `Origin` и сессии: `GET /api/errors/summary` (по каждому поставщику — сбоев за сутки без `narrow_range`, его поиск сужает сам, и последний сбой; задач в `dead-letter` всего и по очередям), `GET /api/errors/suppliers?supplierId=&code=&before=&limit=` и `GET /api/errors/jobs?source=&before=&limit=` (новые первыми, по 50, до 200; `before` — `nextBefore` предыдущей страницы: время последней записи в микросекундах и её id), `POST /api/errors/jobs/:id/redrive` → 200 `{ outcome: 'redriven' | 'conflict' | 'unroutable' | 'gone' }`, `DELETE /api/errors/jobs/:id` → 200 `{ deleted }`; id не в формате UUID — 400. Контракты — `packages/contracts/src/error-log.ts`.
- Сбои доставки (`GET /api/errors/deliveries?before=&limit=`, `DeliveryFailures`, `apps/api/src/error-log/delivery-failures.ts`; контракт — `packages/contracts/src/deliveries.ts`): исходящие сообщения со статусом `failed`, новые первыми, по индексу отправки (`messages (status, occurred_at) WHERE direction = 'out'`): когда, диалог и клиент, кто писал (AI, менеджер в админке, менеджер с телефона) и причина — фраза о канале из `messages.error`. Текста сообщения в списке нет: он в диалоге, ссылка ведёт туда.
- Тексты кодов ошибок поставщиков (короткое название и что делать) — `errorLog.codes` в `apps/admin/src/i18n/ru.ts`. Раздел «Поставщики» (исход синхронизации каталога, `suppliers.outcomes`) и поиск (`search.errorKinds`) называют те же коды своими короткими текстами.

## Диалоги

- Клиенты, диалоги и сообщения (этап 3, часть 1; миграции `0012_conversations` и `0013_conversations_triggers` — триггеры `updated_at`): `customers` (имя, номер цифрами, язык, согласие), `customer_identities` (как канал называет клиента: `phone` — номер, `lid` — скрытый идентификатор WhatsApp; одна запись на канал, вид и значение), `conversations` (один диалог на клиента и канал; режим `ai` или `human`, `open` или `closed`, `preexisting`, ответственный менеджер, время последнего сообщения и последнего сообщения клиента, счётчик непрочитанного), `messages` (направление, автор, тип, текущий текст и прежние версии в `edit_history`, `edited_at`, `deleted_at`, идентификатор сообщения в канале `external_id` — одно сообщение на канал и идентификатор, статус, причина сбоя, `occurred_at` — время по часам канала), `attachments` (файлы сообщения по порядку; `pending`, пока `media.fetch` не скопирует файл, затем `stored` с ключом хранилища или `failed`) и `channel_events` (события каналов как пришли, одно на канал и идентификатор события; хранятся 30 дней, `cleanup.run` удаляет более старые пачками по 5 000 строк, не больше 20 пачек за запуск). Канал пока один — `whatsapp`; новый канал — миграция, расширяющая проверки (`CHECK`) столбцов `channel`.
- **Разрешённые номера.** На этапе 3 к WAHA подключён личный номер владельца, поэтому платформа имеет дело только с номерами из настройки `whatsapp.allowedNumbers` (раздел «Настройки»); пустой список — не обрабатывается ни один чат. Проверка — `ContactAllowList` (`apps/api/src/conversations/contact-allow-list.ts`): контакт WhatsApp допускается, только если среди его идентификаторов есть номер из списка; LID без номера не допускается. Список читается таким, какой хранится сейчас, при каждой проверке (`SettingsService.current`): номер, убранный из списка, не получает больше ничего — ни в web, ни в worker; база не ответила — проверка завершается ошибкой, задача повторится (закрыто по умолчанию). Приём webhook читает список из кеша, который сбрасывается при изменении настройки в этом же процессе (`SettingsService.invalidate`). Канал проверяет список сам там, где приходит событие, до записи чего-либо (части 2–3 этапа 3: другие чаты, группы, статусы, каналы и рассылки не сохраняются, не попадают в журнал с текстом или номером, не ставятся в очередь и остаются без ответа); `ConversationsStore` проверяет ещё раз и для контакта не из списка ничего не пишет (`refused`).
- `ConversationsStore` (`apps/api/src/conversations/conversations-store.ts`, в web и в worker): `recordInbound` — сообщение клиента: клиент находится по любому известному идентификатору (новые добавляются), диалог создаётся в режиме `ai` (у контакта `preexisting` — `human`), сообщение с файлами пишется один раз (повтор события — `duplicate`, без изменений); новое сообщение открывает закрытый диалог, двигает время диалога только вперёд (события приходят в любом порядке) и прибавляет единицу к непрочитанному. `recordFromPhone` — сообщение, написанное менеджером с телефона: хранится как отправленное менеджером, диалог переходит в `human`, неотправленные ответы AI отменяются (`cancelled`); непрочитанное и время сообщения клиента не меняются; диалог, начатый с телефона, сразу менеджерский. Каждая запись — одна короткая транзакция без внешних вызовов; идентификаторы клиента блокируются (`pg_advisory_xact_lock`), поэтому два первых сообщения нового контакта одновременно дают одного клиента и один диалог.
- `MessageChanges` (`message-changes.ts`): правка — новая версия текста становится текущей, прежняя уходит в `edit_history` со временем замены; та же правка ещё раз ничего не меняет, правка старше действующей (пришла поздно) — `stale`; удаление клиентом ставит `deleted_at`, текст остаётся; статус исходящего только растёт (`queued` → `sent` → `delivered` → `read`), `failed` — только до доставки, с причиной до 300 символов; отменённое и входящее не меняются. Изменение сообщения, которого нет в базе, — `missing`, без записи. Как и `ConversationsStore`, `MessageChanges` сверяется с `ContactAllowList` до любой записи: если номера клиента сообщения уже нет в списке, правка, удаление и статус — `refused`, строка не меняется. Причина сбоя будет видна в разделе «Ошибки», поэтому в ней не должно быть номера телефона и текста клиента.
- `ConversationModes` (`conversation-modes.ts`): `takeOver` (менеджер берёт диалог: `human`, назначен он, неотправленные ответы AI отменяются), `returnToAi` (`ai`, без ответственного), `close` (закрыт и прочитан; следующее сообщение клиента открывает его снова), `markRead`. Каждое действие — одна транзакция, которая блокирует строку диалога своим обновлением; повтор ничего не меняет (`unchanged`), нет диалога — `missing`.

- **Каналы (этап 3, части 2–3): общий конвейер.** Канал — это `ChannelIntake` в web (приём webhook: подпись, конверт, допуск чата) и `ChannelGateway` в worker (что значит сохранённое событие, новый идентификатор исходящего, «печатает», отправка, файл вложения), `apps/api/src/channels/`. WhatsApp — только через WAHA (`apps/api/src/channels/whatsapp/`): приём — `WahaIntake`, шлюз — `WahaGateway` над `WahaClient` (вызовы API WAHA 2026.9.2 с ключом в заголовке `X-Api-Key`, без перенаправлений — ключ не уходит туда, куда они ведут; ошибка называет операцию и HTTP-статус, но не адрес, чат или текст). Шлюз есть у worker, когда заданы `WAHA_URL` и `WAHA_API_KEY`; без них WhatsApp не подключён. Интеграционные тесты подключают свой канал (`apps/api/test/support/test-channel.ts`) или поддельный WAHA (`fake-waha-server.ts`, формы событий — `waha-events.ts` по OpenAPI).
- **WAHA.** Одна сессия `default`; её конфигурация — в коде (`waha-session-config.ts`): имя устройства `Chrome (Amin)`, `ignore` для статусов, групп, каналов и рассылок (первый фильтр; приём отбрасывает их и сам), хранилище GOWS — сообщения, чаты, контакты (без групп и меток), один webhook на `WAHA_WEBHOOK_URL` с событиями `message.any`, `message.ack`, `message.edited`, `message.revoked`, `message.reaction`, `session.status`, подписью `WAHA_WEBHOOK_HMAC_KEY` и повторами `exponential` (2 с, 5 попыток). LID разрешённых номеров и пометку `preexisting` хранит `whatsapp_contacts` (только номера из списка; задача `whatsapp.contacts` — `GET /lids/pn/{номер}` и одно сообщение чата до момента подключения), момент первого подключения — `whatsapp_session` (по событию `session.status` = `WORKING`; миграция `0015_whatsapp_channel`). Отвязка номера стирает оба.
- **Приём.** `POST /api/webhooks/:channel` (сейчас — `whatsapp`; другой канал — 404) без сессии и без проверки `Origin` (`@AnyOrigin()`): его защищает подпись. Тело JSON на этом маршруте приходит в обработчик байтами, как пришло (`@RouteConfig({ rawBody: true })`; разборщики тела — в `create-http-app.ts`, на остальных маршрутах разбор прежний), предел — 1 МиБ. Порядок: подпись WAHA (`X-Webhook-Hmac` — HMAC-SHA512 тела в hex, `X-Webhook-Hmac-Algorithm: sha512`, ключ — `WAHA_WEBHOOK_HMAC_KEY`; нет ключа, нет подписи или она неверна — 401, ничего не хранится) → конверт (`id`, `event`, `session`, `payload`) → сессия `default` → вид события (хранятся `message.any`, `message.ack`, `message.edited`, `message.revoked`, `message.reaction` и `session.status` — последний без чата; доставка старше 7 дней — `stale`) → чат: собеседник — `from`, у своих сообщений `to`, а где движок оставляет его пустым (GOWS: `to` всегда `null`, проверено на живом номере 2026-10-11), — чат из идентификатора сообщения `true_<чат>_<id>` (`chatIdOf`; `from` своего сообщения — сам аккаунт и чатом не бывает); у удаления — из сообщения `after`. Чат с самим аккаунтом (номер или LID из `me` конверта) отбрасывается всегда (`own-chat`), даже если номер в списке; по `from` своего сообщения свой чат не узнать — у GOWS это сам чат (живой номер, 2026-10-12), поэтому чтение события и сверка его не проверяют (проверка `isSelfChat` части 7 убрана: из-за неё не сохранялись сообщения с телефона в чате по LID); сверка читает только чаты номеров из списка, свой номер в список не вносится. Чат должен быть номером из `whatsapp.allowedNumbers` (`@c.us` или `@s.whatsapp.net`). Чат по LID допускается, только если это LID разрешённого номера (`LidDirectory` читает `whatsapp_contacts` не чаще раза в 30 с на все события) и номер всё ещё в списке. Группы, статусы, каналы, рассылки, неизвестный LID, чат неизвестного вида и номер не из списка **отбрасываются**: ответ тот же — 200 `{ ok: true }`, в базе, очереди и журнале ничего, только счётчик `DroppedChannelEvents` — раз в минуту строка `channel events dropped` со счётами по каналу, виду события и причине, без номеров, чатов и текста. Отброшенное событие не стоит ни одного запроса к базе: список читается из кеша настроек. Принятое — одна транзакция: строка `channel_events` (конверт без `me` — номера самого аккаунта — и `environment`; повтор того же `id` события ничего не пишет) и задача `webhook.process`; в журнале — `channel event stored` с нашим id события и видом.
- **Запись форм событий** (этап 3, часть 4; `EventShapes`, `apps/api/src/channels/whatsapp/event-shapes.ts`): временная диагностика проверки на живом номере — какие поля и каких типов на самом деле приходят в webhook WAHA (формы OpenAPI и GOWS расходятся). По умолчанию выключена. Включается на сервере командой внутри контейнера web: `cd /opt/amin && sudo -u deploy docker compose exec -T web node dist/waha-shapes.js on [минуты]` (по умолчанию 15, не больше 60, потом выключается сама); `… show` — что записано, `… off` — выключить и забыть. Хранится только в памяти процесса web: не больше 100 разных форм (события остальных только считаются), форма забывается через час после последнего появления, всё — при `off` и перезапуске web. Форма — имена полей, типы значений, «да/нет», слова закрытых наборов (вид события, движок, `source`, MIME-тип) и идентификаторы чатов и сообщений, где каждая цифра заменена на `9`, а каждая буква — на `x` (кроме `true`/`false` и сервера после `@`); ни номера, ни имени, ни текста, ни адреса файла; рядом — что стало с событием (принято или причина отбрасывания) и сколько таких пришло. Команда — `POST /api/webhooks/whatsapp/shapes`: только с адреса самого контейнера (127.0.0.1; другой адрес — 404), с подписью ключом `WAHA_WEBHOOK_HMAC_KEY`, как у webhook (иначе 401), и не старше минуты; из интернета маршрут закрыт Caddy (`/api/webhooks/…`), в журнал запрос не пишется.
- **Чтение события** (`webhook.process`, `ChannelEventProcessor`): шлюз канала переводит событие в изменения (сообщение клиента, сообщение с телефона, правка, удаление, статус, реакция клиента, «сессия работает»); у WhatsApp — `WahaEventReader` по схемам OpenAPI (только документированные поля, `_data` движка не читается; `from` и `to` могут быть пустыми — `null`, без поля или `""` (GOWS), — чат берётся так же, как при приёме, `chatIdOf`, а событие без чата — форма, которую шлюз не читает): клиент — номер и его LID, номер первым; сообщение старше первого подключения номера не добавляется (история не импортируется); контакт с перепиской до подключения начинает диалог в режиме `human` (`preexisting`); файл описывается по `media.mimetype` (WAHA сам медиа не скачивает); статусы — только наших сообщений; реакция с телефона не хранится; `from` своего сообщения не читается (у GOWS это сам чат). Сообщение с цитатой (`replyTo` WAHA, id цитируемого) связывается с цитируемым (`messages.reply_to_id`, миграция `0019_message_replies`), если оно хранится в том же диалоге; иначе — без связи. Если номер — одного клиента, а LID — другого, в журнал пишется предупреждение с UUID клиентов, их записывает слой данных — со своей проверкой списка (вторая линия). Идентификатор сообщения — в одной форме: `canonicalMessageId` (`apps/api/src/channels/whatsapp/waha-ids.ts`) отрезает приставку `true_/false_<чат>_` и участника группы. Сообщению с файлами — задача `media.fetch` на каждый ещё не сохранённый файл. Изменение сообщения, которого ещё нет (правка, удаление, статус или реакция обогнали своё сообщение), повторяется, пока событию меньше 2 минут (`ChannelEventNotReadyError`), но не на последней попытке; потом ничего не меняет (`missing` в журнале). Сообщение клиента старше `whatsapp.maxReplyAgeMinutes` к моменту записи (WAHA доставил поздно, нашла сверка) — «позднее»: диалог в режиме `ai` получает пометку `attention = 'late_message'`, ответ AI в него не ставится (`late`), пометку снимает менеджер — взяв диалог, вернув его AI, закрыв или ответив из админки. Сообщение с телефона старше последней смены режима (`conversations.mode_changed_at`: менеджер вернул диалог AI позже) записывается, но режим не меняет и ответы AI не отменяет. Повтор сообщения (повтор доставки, эхо нашей отправки, сверка) узнаётся по `external_id` без блокировок. Событие формы, которой шлюз не знает, сразу уходит в «Ошибки» с нашим id события; `session.status` = `SCAN_QR_CODE` (номер отвязан, в том числе с телефона) стирает момент подключения и LID, известные до этого события. Событие отмечается `processed_at` в конце: повтор до этого применяет его ещё раз, ничего не удваивая.
- **Файлы** (`media.fetch`, `MediaFetcher`): файл копируется из канала сразу, потоком, в хранилище `FileStorage` (`apps/api/src/files/`); пока S3 нет — каталог `MEDIA_DIR` на сервере (`LocalFileStorage`: запись во временный файл и переименование; ключ — `<канал>/<год>/<месяц>/<id вложения>`, без данных клиента). Не больше 25 МиБ (`MEDIA_MAX_BYTES`) и 15 с на попытку. У WhatsApp файл запрашивается у WAHA для этого сообщения (`GET /api/default/chats/{чат}/messages/{id}?downloadMedia=true`; чат — как при чтении события, `chatIdOf`: у GOWS `to` пуст, клиент — `<LID>@lid`, id — как в событии), затем скачивается по его адресу — только с адреса самого WAHA (`<WAHA_URL>/api/files/…`), ключ другому хосту не уходит. Файл, которого у канала уже нет, и слишком большой — вложение `failed` с причиной; другой сбой повторяется, последняя попытка тоже отмечает `failed`; без `MEDIA_DIR` — `failed` и задача в «Ошибках». Для контакта не из списка файл не забирается.
- **Исходящие.** `OutgoingMessages.queueReply` (ответ AI — этап 4, ответ менеджера — часть 6): под блокировкой строки диалога, только контакту из списка и только в существующий диалог (система не пишет первой) — сообщение `queued` и задача `message.send` в одной транзакции. Ответ менеджера переводит диалог в `human` и отменяет неотправленные ответы AI; ответ AI в диалог `human` не ставится. `message.send` (`MessageSender`) сначала берёт у канала идентификатор сообщения и сохраняет его в `external_id`: каждая попытка отправляет тот же, а эхо нашей отправки от WAHA (`true_…`) находит его и считается повтором, а не сообщением с телефона. Затем короткая транзакция захвата — строка диалога, потом строка сообщения (тот же порядок, что у `ConversationModes` и сообщения с телефона): дальше идёт только сообщение, всё ещё `queued`; ответ AI в диалоге, который взял менеджер, — `cancelled`; клиент без номеров из списка — `failed`, а канал получает только номера клиента из списка. Ответ идёт как у человека: первая задача (после темпа) отмечает `typing_until` и показывает «прочитано» и «печатает…» (`sendSeen`, `startTyping`), вторая — в момент `typing_until` (пауза по длине ответа, 2–8 с и до 1,5 с случайно) — `stopTyping`, `sendText` с заранее выданным `id` (ответ с цитатой — с `reply_to: <fromMe>_<номер>@c.us_<id>`) и присутствие `offline`. `offline` ставится и при каждом начале работы сессии (`session.status` WORKING): WhatsApp не шлёт push на телефон, пока связанное устройство «в сети». Перед отправкой захват берёт аренду `sending_until` (60 с): вторая задача того же сообщения в это время ждёт её конца, поэтому пересекающиеся задачи отправляют один раз; в той же транзакции ставится задача-сторож на конец аренды. Сразу перед вызовом канала сообщение перечитывается: если менеджер взял диалог после захвата, ответ AI не уходит. Затем `sent` (и тогда, когда менеджер отменил ответ во время вызова: канал его уже получил). Аренда, оставшаяся после попытки, которая не сообщила исхода (worker убит, база недоступна между отправкой и записью), — `failed` с причиной «an attempt to send it ended without an answer; it is not sent again»: второй раз сообщение вслепую не уходит (повтор с тем же `id` в WAHA проверяется в части 4). Отказ канала навсегда — `failed` и задача сразу в «Ошибках»; другой сбой повторяется, последняя попытка отмечает `failed`. Причина сбоя — фраза о канале, без номера и текста. **Удержание** (часть 5): пока сессия по последней проверке сторожа не работает — или WhatsApp ограничил номер (ошибки 463, 475, `/timelock`, `/capping`), а диалог с новым контактом (не `preexisting` и ни одно наше сообщение до него не дошло), — сообщение не отправляется и не проваливается: остаётся `queued` с `held_at` и без задачи; ответ WAHA 463 или 475 на отправку тоже удерживает сообщение и записывает ограничение. Сторож возвращает удержанные сообщения в очередь, когда канал снова может их принять (спецификация, раздел 11: «после нового QR-кода очередь отправляется»).
- **Темп** (`send-pace.ts`; ответ, который «печатается», считается ушедшим в момент отправки): настройки группы «WhatsApp» (часть 6; `paceOfSettings`, из кеша настроек для каждого сообщения) — по умолчанию не больше 6 исходящих номера в минуту, 20 одному контакту в час, пауза 5–10 с между исходящими одного диалога и «печатает» 2–8 с по длине ответа и до 1,5 с случайно (стартовые значения `SEND_PACE`, вопрос 7 спецификации). Темп читается и занимается под блокировкой канала (`pg_advisory_xact_lock`, `paceLockName`): несколько worker считают сообщения друг друга. Сообщения одного диалога уходят по порядку записи: более позднее ждёт, пока раньше записанное, ещё не начатое и не удержанное, не начнёт «печататься», — смотрит снова через 2 с, а чем дольше ждёт, тем реже (половина прождённого, не реже раза в 15 с; `orderWait`). Сообщение сверх предела не ждёт внутри задачи: в той же транзакции захвата ставится новая задача `message.send` со временем старта, когда предел позволит. Ответ AI, который менеджер забрал, пока клиент видел «печатает…», — задача конца «печати» снимает индикатор (`ChannelGateway.abandon`: `stopTyping` и `offline`). Список номеров в захвате читается через его же транзакцию (`SettingsService.current(ключ, tx)`), а не вторым соединением пула. Время исходящего (`occurred_at`) — момент отправки. Запросы темпа и отмены ответов AI идут по индексам миграции `0014_messages_send_indexes` (`messages (status, occurred_at) WHERE direction = 'out'` и `messages (conversation_id) WHERE status = 'queued'`).
- **Раздел «Каналы»** (только `admin`; `GET /api/channels/whatsapp`, `GET …/qr`, `POST …/start`, `…/restart`, `…/logout`; `WhatsAppSessionAdmin`): состояние сессии WAHA и момент подключения — без номера и имени аккаунта; QR-код (PNG, пока сессия ждёт его; обновляется сам); «Подключить» создаёт сессию или заново записывает её конфигурацию из кода и запускает её; «Перезапустить» (заново пишет конфигурацию сессии из кода; WAHA останавливает и запускает её с ней); «Отвязать номер» (`logout`, с подтверждением) стирает момент подключения и LID — и тогда, когда WAHA отказал в отвязке (4xx). Каждое действие — после проверки администратора под блокировкой доступа (`underAdminAccessLock`), вызов WAHA — вне транзакции; в журнале — кто и что, без ключей и номера. WAHA не ответил — 424 `CHANNEL_UNAVAILABLE`, не настроен — 409 `CHANNEL_NOT_CONFIGURED`.
- **Сторож** (`channel.watchdog`, `WhatsAppWatchdog`, раз в минуту): спрашивает у WAHA состояние сессии, а когда она работает — ограничения WhatsApp на новые контакты (`GET /api/sessions/default/timelock` и `…/capping`), и записывает увиденное в `channel_watch` (миграция `0016_channel_watch`: состояние и с какого момента, ограничение и время его снятия, последний перезапуск и причина, докуда дошла сверка). WAHA не ответил — состояние `unavailable`, не сбой задачи. Сессию привязанного номера перезапускает (`restart`), если она `STOPPED` или `FAILED`, запускается дольше 3 минут, отправки не прошли подряд `watchdog.sendFailuresBeforeRestart` раз после последней принятой (отказ из-за списка номеров не считается) или событий разрешённых чатов нет дольше `watchdog.silenceMinutes` (0 — никогда); не чаще раза в 10 минут, никогда при ограничении WhatsApp и никогда в ожидании QR-кода (это работа для человека с телефоном). После 3 перезапусков подряд, не вернувших сессию, сторож только оповещает, пока она не заработает; ряд, начатый перезапуском по сбоям отправки или по тишине, сбрасывает только то, ради чего он начат (канал принял сообщение, пришло событие разрешённого чата), — и тогда, когда сессия между ними падала и перезапускалась (оповещение называет причину ряда). Сессия в ожидании QR-кода при известном моменте подключения — номер отвязан: момент подключения и LID стираются. Пока сессия работает, сторож возвращает удержанные сообщения (новым контактам — только без ограничения) и ставит сверку: сразу после восстановления и раз в `watchdog.reconcileMinutes`. В журнале — состояния, причины и счёты, без номеров.
- **Сверка** (`channel.reconcile`, `WhatsAppReconciler`): читает последние сообщения только чатов номеров из списка — `<номер>@c.us` и `<LID>@lid`, если WAHA дал номеру LID (`GET /api/default/chats/{чат}/messages`, до 100, по времени, без файлов), за окно от конца прошлой сверки минус 10 минут (первая — час назад), не раньше первого подключения номера и не дальше суток. Сообщение, которого нет в базе (сравнение по `external_id` без блокировок), становится событием `message.any` с `source_id` `reconcile:<id>` (только читаемые поля, без `_data`) и задачей `webhook.process` в одной транзакции — дальше оно читается как любое: снова список, история до подключения не добавляется, «позднее» получает пометку для менеджера, файл забирается. Сверка только добавляет: правки и удаления во время разрыва не восстанавливаются. Сбой одного номера не мешает остальным; задача проваливается в конце и повторяется, окно не сдвигается.
- **Оповещения** (`GET /api/alerts`, любой вошедший менеджер; `ChannelAlerts`): из `channel_watch`, без вызова WAHA и без данных аккаунта — WAHA не отвечает, сессия не работает (остановлена, сбой, запускается дольше 3 минут), номер не привязан, ограничение WhatsApp со временем снятия, перезапуск сторожем за последние 15 минут с причиной, сторож не проверял дольше 3 минут; плюс число удержанных сообщений. Админка показывает их над каждой страницей и перечитывает, когда живые обновления говорят, что они изменились, и раз в 5 минут (раздел «Админка»).
- **Раздел «Диалоги»** (часть 6; любой вошедший менеджер, `apps/api/src/conversations/conversations.controller.ts`, `ConversationsReader`; контракты — `packages/contracts/src/conversations.ts`): только то, что хранится, то есть диалоги номеров из списка; WAHA не спрашивается. `GET /api/conversations?filter=open|mine|attention|closed&before=` — новые первыми по последнему сообщению, по 50, без `OFFSET` (индексы миграции `0017_conversation_lists`: по статусу, по ответственному, ждущие менеджера): клиент (имя, номер), режим, статус, ответственный, непрочитанное, пометка `attention`, последнее сообщение (до 120 символов) и `listed` — в списке ли номер сейчас, по правилу самого списка (`ContactAllowList.listedContacts`; номер, убранный из списка, оставляет свой диалог, но ответить ему нельзя). `GET /api/conversations/:id`, `GET /api/conversations/:id/messages?before=` — новые первыми, по 50: текст, прежние версии, «изменено», «удалено клиентом», статус и причина сбоя, удержание (`heldAt`), реакция, файлы. `POST /api/conversations/:id/messages` `{ text }` (до 4 096 символов) — ответ менеджера: через `OutgoingMessages` и очередь `message.send` с её темпом, арендой и проверкой списка; диалог переходит к менеджеру (назначается он, если никто не назначен), неотправленные ответы AI отменяются; номер не из списка — 409 `CONVERSATION_NOT_LISTED`, WhatsApp не настроен — 409 `CONVERSATION_CHANNEL_NOT_CONFIGURED`. `POST /api/conversations/:id/takeover`, `…/return-to-ai`, `…/close`, `…/read` — ответ: диалог как есть после действия; нет диалога — 404. Файлы — `GET /api/attachments/:id` (только сохранённый файл): картинки JPEG, PNG, WebP, GIF — на месте (`inline`), известные виды (аудио, видео, PDF) — своим типом и только скачиванием, остальное — `application/octet-stream` скачиванием; всегда `X-Content-Type-Options: nosniff` и `Content-Security-Policy: default-src 'none'; sandbox`; тип — из списков, а не из события канала как есть. Web читает файлы из того же `MEDIA_DIR`.
- **Правка, цитата, профиль** (часть 4b, `04b-live-fixes.md`). `PATCH /api/conversations/:id/messages/:messageId` `{ text }` — менеджер правит своё сообщение, отправленное из админки: только текст, ушедшее (`sent`, `delivered`, `read`), не удалённое, не позже 15 минут после отправки (`EDIT_WINDOW_MINUTES` — предел WhatsApp); WAHA вызывается сразу (`MessageEdits`: `PUT /api/default/chats/{номер}@c.us/messages/true_{номер}@c.us_{id}`, до 10 с), прежний текст уходит в историю правок; отказы — 409 `MESSAGE_NOT_EDITABLE`, `CONVERSATION_NOT_LISTED`, `CONVERSATION_CHANNEL_NOT_CONFIGURED`, 409 `MESSAGE_EDIT_FAILED` (сообщение как было), к WAHA ничего не уходит для сообщения, которое нельзя править. Ответ с цитатой — `POST …/messages` `{ text, replyToId }`: цитируемое — из этого диалога и есть у WhatsApp, иначе 409 `REPLY_TARGET_NOT_FOUND`; в переписке у сообщения — `managerId` и `replyTo` (автор, тип, текст до 120 символов, удалено ли). Профиль клиента (решение владельца 2026-10-12: храним только для номеров из списка; миграция `0020_customer_profiles`): `customers.contact_name` (имя из адресной книги телефона владельца), `whatsapp_name` (pushname), `avatar_key` (фото — файл нашего хранилища `whatsapp/avatars/<id клиента>`), `profile_checked_at`; узнаёт `whatsapp.contacts` (`WhatsAppProfiles`) — только номера списка, у которых есть клиент, раз в сутки на номер, не больше 3 за запуск: `GET /api/contacts`, `GET /api/contacts/profile-picture` (`refresh=false`), картинка — только JPEG до 1 МиБ с `https://…whatsapp.net`, без ключа WAHA; имя, которого больше нет, остаётся последним известным, фото, которого больше нет, удаляется; о номере, убранном из списка, не спрашивается. Фото — `GET /api/customers/:id/avatar` (любой вошедший менеджер; `image/jpeg`, `nosniff`, `sandbox`, кеш — сутки, адрес с `?v=<время>`). Админка: название клиента — имя из адресной книги, иначе данное им, иначе имя WhatsApp, иначе номер; фото в списке и в заголовке; Enter — отправить, Shift+Enter — новая строка (IME не отправляет); кнопка смайликов (свой набор из 64, в позицию курсора); переписка открывается внизу, ранние подгружаются у верха без прыжка, новое сдвигает окно только читающему внизу, иначе — «К последним сообщениям»; «Изменить» у своих сообщений в пределах 15 минут; «Ответить» — цитата над полем.
- **Живые обновления** (часть 6): база сама объявляет каждое изменение того, что показывают «Диалоги» и оповещения, — триггеры миграции `0018_change_notifications` на `conversations`, `messages`, `attachments`, `channel_watch` шлют `pg_notify('amin_changes', …)` при фиксации транзакции, какой бы процесс её ни сделал; в объявлении — только вид и UUID (`conversation.updated`, `message.created`, `message.updated`, `message.status`, `channel.status`), без номеров и текста. Web слушает их своим отдельным соединением (`ChangeListener`, `apps/api/src/realtime/`; соединение потеряно — снова через 1 с, потом реже, до 30 с, после восстановления всем вкладкам `resync`) и передаёт по WebSocket `/api/events` (`RealtimeServer`, библиотека `ws`): соединение принимается только со страницы своего сайта (`Origin`, как у `SameOriginGuard`, с учётом заголовков доверенного прокси) и с cookie действующей сессии менеджера, которому не нужно сменить пароль; не больше 10 вкладок одного менеджера. Раз в 30 с каждое соединение пингуется и его сессия перечитывается (один запрос на сессию, сколько бы вкладок у неё ни было): сессия кончилась — закрытие с кодом 4401. Клиент ничего не присылает (сообщение закрывает соединение). Работает с любым числом процессов web.
- Переменные (`.env.example`): `WAHA_URL` и `WAHA_API_KEY` — вместе или ни одной (адрес — только схема, хост и порт); `WAHA_WEBHOOK_URL` — куда WAHA шлёт webhook (по умолчанию `http://web:3000/api/webhooks/whatsapp`, мимо Caddy); `WAHA_WEBHOOK_HMAC_KEY` — не меньше 32 символов без пробелов (`openssl rand -hex 32`); `MEDIA_DIR` — абсолютный путь. На сервере их задаёт `deploy/compose.yaml` (раздел «Сервер и деплой»).
- **«Обновить»** (этап 3, часть 4c): кнопка в заголовке диалога и над списком (все диалоги). `POST /api/conversations/:id/refresh` и `POST /api/conversations/refresh` (любой вошедший менеджер; диалог — только с номером из списка разрешённых, иначе 409 `CONVERSATION_NOT_LISTED`; без WAHA — 409 `CONVERSATION_CHANNEL_NOT_CONFIGURED`) ставят задачу `conversation.refresh` (`exclusive` по id диалога или `all`) и отвечают 202 `{ refreshId }`; диалог — не чаще раза в 30 с, все — раз в 2 минуты: повторное нажатие получает ту же задачу. Админка спрашивает `GET /api/conversations/refresh/:refreshId` раз в 1,5 с, пока задача идёт (`running` → `done` с числами или `failed`), затем перечитывает «Диалоги». Задача (`ConversationRefresher`, worker) для каждого диалога: сверка его номеров с WhatsApp за сутки (`WhatsAppReconciler.reconcileNumber`, окно и отметка общей сверки не меняются), повторное чтение сохранённых событий `message.any` его чатов, по которым нет сообщения (`LostMessages`: функции `waha_event_chat` и `waha_event_message_id` и индекс `channel_events_message_chat_idx` миграции `0021_channel_event_chats`; тот же путь, что при приёме — `ChannelEventProcessor.replay`), повторная загрузка до 5 упавших файлов, профиль клиента (у одного диалога — в обход суточного предела, у всех — только где срок прошёл). Итог — только числа (диалоги, события, сообщения, файлы, сбои): вывод задачи (обработчик возвращает объект — `JobRunner` сохраняет его как `output`) и одна строка журнала `conversations refreshed`.
- **Потерянные сообщения:** `whatsapp.contacts` каждые 10 минут считает сообщения чатов из списка за сутки, у которых событие обработано, а сообщения нет (только `message.any` после подключения), и при числе больше 0 пишет строку `whatsapp messages not stored` с числом; «Каналы» показывают то же число (`GET /api/channels/whatsapp/losses`, администратор) с подсказкой нажать «Обновить».

## AI

- Этап 4 (планы — `docs/superpowers/plans/2026-10-13-stage-4/`): AI отвечает клиентам из списка разрешённых номеров в диалогах с режимом `ai`. Провайдер — OpenAI (решение владельца 2026-10-12): Responses API, вызов функций по строгим схемам, `store: false`. AI работает только через наши backend-инструменты: ни адресов и токенов поставщиков, ни ответов поставщиков как есть модель не видит. Часть 1 — данные и настройки; клиента модели, хода и инструментов ещё нет.
- Ключ — переменная `OPENAI_API_KEY` (`sk-…`), только у worker: web модель не вызывает, поэтому `deploy/compose.yaml` и пробный запуск в `deploy.sh` передают ключ одному worker. Ключ хранится как `Secret` (в журнале и `JSON.stringify` — `[redacted]`); неверный ключ останавливает процесс с названием переменной, без значения. Без ключа worker стартует, AI не отвечает. Тесты к OpenAI не обращаются.
- Модели — в коде, `packages/contracts/src/ai-models.ts` (`AI_MODELS`): `gpt-6-luna` (по умолчанию; $0,10 вход, $0,01 кешированный вход, $0,125 запись в кеш, $0,50 выход за 1 млн токенов) и `gpt-6.1-sol` (для сравнения; $2 / $0,10 / $2,50 / $10); за запрос длиннее 272 000 токенов входа — двойная цена. У каждой модели — допустимые уровни рассуждения (`effortFor` берёт ближайший больший), окно и предел ответа; `aiCostUsd` считает стоимость одного ответа с точностью до 8 знаков. `GET /api/models` (только `admin`) отдаёт этот список. Новая модель — обновление кода.
- Таблицы (миграции `0022_ai_data`, `0023_ai_seed`): `prompts` — версии промптов (`system.role`, `system.sales`, `system.channel.whatsapp`, `service.greeting`, `service.handoff`, `service.after_lead`; первые версии — черновики из миграции; активна одна версия ключа); `ai_turns` — ход AI в диалоге (одна строка `running` на диалог, с арендой); `ai_runs` — проход хода: модель, уровень рассуждения, версии промптов, шаги, токены (вход, чтение и запись кеша, выход, рассуждение), стоимость в долларах, время, код ошибки — без текста, хранится всегда; `tool_calls` — вызовы инструментов с входом и выходом, хранятся 90 дней (очистка `cleanup.run`, пачками по 1 000); `conversation_offers` — короткие номера предложений, показанных диалогу; `leads` и `lead_events` — заявки (одна на диалог и предложение) и их история. `leads.offer_id` — `ON DELETE RESTRICT`: очистка поисков пропускает поиски, на предложения которых ссылается заявка. У поиска — `conversation_id`, у диалога — `ai_due_at`, `ai_series_started_at`, `ai_failures`, у сообщения — `handoff_final` (последний ответ AI перед передачей менеджеру).
- `PromptsStore` (`apps/api/src/ai/prompts-store.ts`): активные версии всех промптов одним запросом, кеш 30 с; правка — новая версия становится активной, откат — активация прежней; запись — одна транзакция под блокировкой ключа.

## Админка

- `apps/admin` — одностраничное приложение на React 19 и Mantine 9. Все тексты интерфейса — в `apps/admin/src/i18n/ru.ts`; второй язык добавляется вторым файлом с теми же ключами. Клиент API (`src/api/client.ts`) ходит на `/api` того же сайта с cookie сессии и любую неудачу превращает в `ApiRequestError` с `code` — в том числе ответ не в формате API (страница прокси, обрыв связи), поэтому страницы обрабатывают один тип ошибки. Ответ 401 на любой запрос — сессия кончилась: админка забывает менеджера и показывает форму входа, а после входа возвращает на ту же страницу. Ответ 403 `PASSWORD_CHANGE_REQUIRED` или `FORBIDDEN` заставляет заново спросить сервер о менеджере (и перейти к смене пароля или показать «Нет доступа»); разделы только для администратора скрыты из меню остальных и открываются им страницей «Нет доступа». Выход считается выполненным, только когда сервер его подтвердил: при сбое сеанс остаётся открытым, и админка говорит об этом.
- Разделы («Диалоги», «Поиск туров», «Менеджеры», «Поставщики», «Настройки», «Каналы», «Ошибки») загружаются отдельными файлами при первом открытии (`lazySection` в `apps/admin/src/app.tsx`; пока файл идёт — индикатор загрузки): вход и главная страница их не ждут, а новый раздел не утяжеляет основной файл. Раздел, который не открылся, не гасит админку (`SectionBoundary` в `apps/admin/src/layout/section-boundary.tsx`): меню остаётся, а на месте раздела — «Админка обновилась — обновите страницу.» с кнопкой «Обновить страницу», если его файла уже нет (вкладка, открытая до выкладки, просит файлы прежней сборки), или короткое сообщение при любой другой ошибке; другой пункт меню открывается заново. Основной файл сборки — около 390 КБ, сборка предупреждает о файле больше 1024 КБ.
- Над каждой страницей — оповещения каналов (`apps/admin/src/alerts/channel-alerts.tsx`, `GET /api/alerts` по живым обновлениям и раз в 5 минут): WhatsApp не работает — отвечайте с телефона, номер не привязан, ограничение WhatsApp с временем снятия, перезапуск сторожем, число исходящих, ждущих канала; администратору — ссылка на «Каналы». Пока всё в порядке или оповещения не прочитались — ничего; менеджеру, который должен сменить пароль, оповещения не запрашиваются.
- Раздел «Диалоги» (`apps/admin/src/pages/conversations-page.tsx`, `conversation-page.tsx`, `apps/admin/src/conversations/`) — у всех менеджеров: списки «Открытые», «Мои», «Ждут менеджера», «Закрытые» с непрочитанным, режимом, ответственным и пометками; диалог — сообщения сверху вниз с подгрузкой ранних, пометки «изменено» (прежние версии раскрываются), «удалено клиентом», реакция, файлы (картинки на месте, голосовые — проигрыватель, остальное — ссылка), статусы исходящих, «ждёт канала» и причина сбоя; «Взять себе», «Вернуть AI», «Закрыть диалог»; ответ менеджера. Открытый диалог отмечается прочитанным. Номер не из списка — поле ответа выключено.
- Живые обновления (`apps/admin/src/realtime/`): одна WebSocket на вкладку (`/api/events`) у вошедшего менеджера; событие заставляет перечитать то, что оно называет, через API; после разрыва — переподключение (1 с, дальше реже, до 30 с) и перечитывание всего; сервер закрыл соединение навсегда (сессия кончилась) — админка заново спрашивает, кто вошёл; вкладка сверх 10 у одного менеджера (код 4429) подключается снова через 30 с. Пока связи нет, в шапке — «Нет связи: обновления придут, когда она вернётся». Уведомления браузера (кнопка «Включить уведомления» в «Диалогах») — о новом сообщении клиента и о новом оповещении канала, только пока вкладка в фоне, без имени и текста клиента.
- В разработке (`pnpm dev`) админку отдаёт Vite на http://127.0.0.1:5173 и передаёт запросы `/api` (и WebSocket `/api/events`) на backend (порт 3000) с исходным заголовком `Host` — для браузера это один сайт, как в production, поэтому cookie и проверка `Origin` работают без исключений. Открывайте админку в разработке только по адресу http://127.0.0.1:5173: backend на порту 3000 может отдавать старую сборку из `apps/admin/dist`, оставшуюся от прежнего `pnpm build`, — на неё не смотрите. Войти можно учётной записью из `pnpm create-admin`.
- В production админку отдаёт сам web-процесс: собранная `apps/admin/dist` (`pnpm build`) раздаётся рядом с API — файлы из `assets/` с кешем на год (в имени хеш содержимого), `index.html` без кеша, любой другой путь вне `/api` (`/managers`, перезагрузка страницы) получает `index.html`, а неизвестный путь под `/api` и отсутствующий файл — ошибку 404 в формате API. Каталог задаёт `ADMIN_DIST_DIR`; без неё используется `apps/admin/dist`, если она собрана. Файлы сборки web находит при старте: после новой сборки админки перезапустите web. Файлы, чьё имя начинается с точки, не раздаются; карты исходников в сборку не попадают.
- Тесты админки — `apps/admin/src/**/*.spec.{ts,tsx}` в happy-dom, входят в `pnpm test`. Проверка в настоящем браузере — `pnpm e2e` (Playwright в установленном Google Chrome): нужен запущенный собранный сервер и учётная запись администратора с выданным паролем (сценарий ещё создаёт через раздел «Менеджеры» учётную запись менеджера и отключает её), адрес и данные передаются через `E2E_BASE_URL`, `E2E_EMAIL`, `E2E_PASSWORD` (всё вместе — свежая база, миграции, администратор, собранный web на порту 3100 и `pnpm e2e` — делает `bash scripts/e2e-smoke.sh`, его же запускает CI). Проверка меняет выданный пароль на новый, поэтому для каждого запуска `pnpm e2e` нужна новая учётная запись из `pnpm create-admin`.

## Backend

- `apps/api/src/main.ts` — процесс web: HTTP API на `http://127.0.0.1:3000/api`. Проверка, что он жив: `GET /api/health`; что готов обслуживать запросы (база доступна): `GET /api/health/ready` — 200 или 503 с одинаковым телом `{ status, database }`.
- `apps/api/src/worker.ts` — процесс worker: порт не открывает; выполняет задачи очереди (см. выше).
- `pnpm dev` запускает оба процесса в режиме разработки (`NODE_ENV=development`) и перезапускает тот из них, чей код изменился. Останавливать только Ctrl-C: сигнал одному лишь `pnpm` оставляет дочерние процессы работать.
- Собранный код без режима разработки: после `pnpm build` — `pnpm --filter @amin/api start` (web) и `pnpm --filter @amin/api start:worker` (worker).
- Настройки берутся из переменных окружения; при `pnpm dev` они читаются из файла `.env` в корне. Список переменных и значения по умолчанию — в `.env.example`. При неверном значении процесс не стартует и пишет, какая переменная неправильная. Если `NODE_ENV` не задан, процесс работает как в production.
- Журнал — JSON-строки в stdout (при `pnpm dev` — в читаемом виде). О запросе пишется только то, что перечислено в `apps/api/src/logging/logger.ts`: идентификатор запроса, метод, путь без строки запроса, адрес клиента, статус, время и несколько заголовков; об ошибке — класс, сообщение, стек и код. Запросы к `/api/webhooks/…` в журнал запросов не попадают (событие канала — это сообщение клиента или чужой чат; о принятом пишет приём, об отброшенном — раз в минуту счётчик). Это действует для полей `req`, `res` и `err`; другие объекты (ответы библиотек, настройки запросов) в журнал не передаются. Секреты и персональные данные нельзя передавать в пути URL и добавлять в сообщения журнала и тексты ошибок.
- Тесты: модульные лежат рядом с кодом (`src/**/*.spec.ts`), интеграционные — в `apps/api/test/**/*.int-spec.ts` и поднимают настоящее приложение. Порт открывают только тесты, которым нужно настоящее соединение (остановка сервера, обрыв соединения клиентом).

## Сервер и деплой

- На сервере (Hetzner, Ubuntu 26.04) в `/opt/amin` работает `deploy/compose.yaml`: Caddy — единственный сервис, открытый наружу (HTTPS с сертификатом Let's Encrypt, HTTP только для перенаправления), web и worker из одного образа приложения, миграции отдельным шагом перед ними, PostgreSQL 18.6 с данными в томе `db`, файлы сообщений — в томе `media` (`/var/lib/amin/media` в web и worker). Порт web наружу не открыт. Шлюз WhatsApp — сервис `waha` (профиль `whatsapp`; образ `devlikeapro/waha:gows-2026.9.2` по хешу amd64, движок GOWS): без опубликованного порта, web и worker обращаются к нему по `http://waha:3000`, он шлёт webhook на `http://web:3000`; сессия — в базах PostgreSQL роли `waha` (`CREATEDB`, не суперпользователь, не больше 40 соединений), в копии `deploy.sh` они не входят (там только база `amin`). Конфигурация WAHA — в `compose.yaml`: медиа не скачиваются сами (`WAHA_EVENTS_DOWNLOAD_MEDIA=false`), история при привязке — 30 дней и 1 сообщение на чат, QR в журнал не печатается, присутствие «в сети» само не ставится, журнал — только предупреждения, без панели и Swagger, предел памяти 1 ГБ. Базы роли `waha` хранят сообщения и список чатов личного номера (не только разрешённых; адресная книга не хранится): без этого нельзя скачать файл по запросу, проверить `preexisting` и сделать сверку; платформа их не читает, а «Отвязать» их не стирает. Контейнеры приложения работают с файловой системой только для чтения (кроме `/tmp`), без привилегий Linux; журналы контейнеров ограничены 5 файлами по 10 МБ.
- Caddy (`deploy/caddy/Caddyfile`, образ из `deploy/caddy.Dockerfile` с модулем `caddy-ratelimit`) подставляет свой `X-Request-Id` и свои `X-Forwarded-*` (присланные клиентом не проходят), держит простаивающие соединения к web 60 с (меньше 72 с самого web), ждёт заголовки запроса 10 с и тело 60 с, пока web перезапускается при выкладке — до 30 с повторяет попытку соединения вместо ответа 502, и ограничивает `/api/auth/login` и `/api/auth/password` 30 запросами в минуту с одного адреса — до хеширования пароля; его ответ 429 — в формате ошибки API (`TOO_MANY_ATTEMPTS`). `/api/webhooks/…` из интернета не существует (404 в формате API): webhook WAHA приходит в web по внутренней сети.
- Образ приложения (`Dockerfile`) один на все роли: `node dist/main.js` (web, по умолчанию), `node dist/worker.js`, `node dist/migrate.js`, `node dist/create-admin.js`, `node dist/supplier-probe.js` (проверка поставщика, раздел «Поставщики»), `node dist/waha-shapes.js` (запись форм событий WAHA, только внутри контейнера web, раздел «Диалоги»). Внутри только рабочие зависимости; код принадлежит root, процесс работает от `node` и изменить его не может; `NODE_ENV=production`, `HOST=0.0.0.0`, `ADMIN_DIST_DIR=/app/admin`, `UV_THREADPOOL_SIZE=8`. Пул соединений с базой ждёт ответа на запрос не дольше 20 с и проверяет соединения TCP keep-alive.
- **Первичная настройка** (один раз): скопировать `deploy/setup-server.sh` на сервер и запустить от root с доменом админки (`bash setup-server.sh admin.example.com`). Скрипт ставит Docker и Compose (пакеты Ubuntu; `live-restore` — обновление Docker не останавливает контейнеры), включает автоматические обновления безопасности с перезагрузкой при необходимости в 22:30 UTC (04:30 по Бишкеку) и межсетевой экран (SSH, 80, 443), добавляет swap, создаёт пользователя `deploy` (группа `docker` — то же, что root) и `/opt/amin/.env` со случайным паролем базы, отключает вход по паролю, если у root уже есть SSH-ключ (иначе громко предупреждает). В конце печатает, что внести в GitHub — окружение `production` (Settings → Environments; развёртывание только из `main`): переменную `DEPLOY_HOST`, секреты `DEPLOY_KNOWN_HOSTS` и `DEPLOY_SSH_KEY` (ключ печатается один раз и удаляется с сервера; если вывод потерян до конца, повторный запуск напечатает его снова; если ключ потерян уже после печати — `rm /home/deploy/.ssh/authorized_keys` и запустить скрипт снова, он выдаст новый) — и запись DNS: **только A, без AAAA** (сеть Docker — IPv4: по IPv6 все клиенты были бы для приложения одним адресом, и один мог бы заблокировать вход всем).
- **Выкладка**: каждый push запускает CI — `pnpm check` и `scripts/e2e-smoke.sh` (PostgreSQL в сервис-контейнере, Chrome раннера), сборка обоих образов и запуск образа приложения (миграции, готовность, страница админки). После успешного CI на `main` workflow «Deploy» в задаче `publish` всегда собирает образы этого коммита и публикует их в GitHub Container Registry (`ghcr.io/kubatbek-a/amintravel:<коммит>`, `ghcr.io/kubatbek-a/amintravel-caddy:2.11.7-ratelimit-0.1.0`); задача `deploy` (окружение `production`, токен только на чтение пакетов) выполняется, только если этот коммит всё ещё последний в `main` (иначе в журнале запуска — замечание «not deployed», поэтому повторный запуск старой выкладки не вернёт старую версию). Она сначала проверяет блокировку выкладки на сервере и, если там ещё идёт выкладка, завершается с ошибкой, ничего не загрузив (код 75 получает запущенный вручную `./deploy.sh`); иначе кладёт `compose.yaml`, `caddy/Caddyfile` и `deploy.sh` в `/opt/amin/incoming/` и запускает их `deploy.sh` с обоими образами по хешу (`<имя>:<тег>@sha256:…`): на сервер попадают ровно собранные этой задачей образы, даже если тег в реестре потом перезаписан из другой ветки; на сервере образ получает свой обычный тег, и `.env`, очистка и ручной откат работают с тегами. Вход в реестр — во временную папку настроек Docker, которая удаляется при любом исходе. Пока `DEPLOY_HOST` не задан, «Deploy» только публикует образы. Первая выкладка после настройки сервера, когда в `main` нечего пушить: Actions → Deploy → последний запуск → Re-run all jobs (выкладывает, если его коммит всё ещё последний в `main`). Выкладку, прерванную ночной перезагрузкой (22:30 UTC), — так же перезапустить. Если сервер получает от реестра `denied`: на GitHub в настройках пакета (Package settings → Manage Actions access) добавить репозиторий с правом Read.
- **`deploy.sh`**: одна выкладка за раз (вторая получает код 75); обрыв SSH её не прерывает (журнал — `/opt/amin/deploy.log`); принимает новые файлы, сохранив прежние в `previous/`; проверяет Caddyfile; скачивает недостающие образы (заданный по хешу — именно по хешу); сохраняет копию базы в `backups/` (7 последних, `pg_dump --format=custom`; отказ, если на диске нет места на две); применяет миграции; запускает новые web и worker рядом с работающими в тех же условиях, что и стек (файловая система только для чтения, без привилегий Linux, с `AMIN_RELEASE_CHECK=1`), и ждёт, пока оба станут здоровыми — сломанный релиз отклоняется на этом шаге (остановившийся — сразу), его файлы возвращаются прежними, работающий релиз не затронут; переключает web и worker и, если они не стали здоровыми, возвращает прежний образ и файлы; записывает образы и хеш Caddyfile в `.env` (ручной `docker compose up` не пересоздаёт Caddy зря); пересоздаёт Caddy, если изменились его образ или Caddyfile. Пробный worker с `AMIN_RELEASE_CHECK=1` запускает очередь и регистрирует свой экземпляр (`amin-worker-release-check`), но задач не берёт, расписаний не пишет и задач по ним не создаёт (строка журнала `release check: no jobs taken and no schedules written`): работу во время проверки делает работающий релиз. Ручной откат (`deploy.sh` с образом релиза до части 2 этапа 2): его пробный worker о флаге не знает и во время проверки работает как обычный — берёт задачи и пишет свои расписания. Сервис `db` выкладка не пересоздаёт: его изменения применяются вручную (`docker compose up -d db` в окно обслуживания). WhatsApp: когда в `.env` заданы `WAHA_API_KEY`, `WAHA_WEBHOOK_HMAC_KEY` и `WAHA_DB_PASSWORD` (все три или ни одного, иначе отказ), выкладка один раз записывает в `.env` случайные пароли отключённых панели и Swagger WAHA (`WAHA_DASHBOARD_PASSWORD`, `WHATSAPP_SWAGGER_PASSWORD`; без них WAHA при каждом запуске придумывает свои и печатает в журнал; заданный вручную — не меньше 24 букв и цифр, иначе отказ), создаёт или обновляет роль `waha` (пароль — через стандартный ввод `psql`), передаёт пробным web и worker переменные WAHA и `MEDIA_DIR` и после переключения запускает `waha` (`COMPOSE_PROFILES=whatsapp`; пересоздаётся только при изменении образа или конфигурации — привязанный номер остаётся, сессия в PostgreSQL запускается сама); если `waha` не запустился, новый релиз остаётся, код выхода 4.
- **Миграции только добавляют**: новая колонка, таблица, индекс. Удаление или переименование — в два релиза (сначала код перестаёт пользоваться старым, затем отдельный релиз его удаляет): так прежний релиз работает на новой схеме, и отклонённый или откатанный релиз не требует отката базы. Миграция остаётся транзакционной (раздел «База данных»). Если выкладка отклонена на шаге миграций, причина — в выводе `migrate` в `deploy.log` (чаще всего — случай с отметкой времени журнала из раздела «База данных»); база при этом не изменена.
- **Вручную**: оператор входит на сервер как root и выполняет команды в `/opt/amin` от пользователя `deploy` (`cd /opt/amin && sudo -u deploy …`), иначе в `backups/` и `previous/` остаются файлы root. Журналы — `sudo -u deploy docker compose logs -f web worker`; первый администратор — `sudo -u deploy docker compose run --rm --no-deps migrate node dist/create-admin.js --email <почта> --name "<имя>"`; откат на прежний образ — `sudo -u deploy ./deploy.sh <образ>`, где прежний образ — второй в `docker image ls ghcr.io/kubatbek-a/amintravel` или образ из предпоследней строки `done:` в `deploy.log` (на сервере хранятся только текущий и прежний образы; к более старой версии — `git revert` в `main`, и новый коммит выкладывается обычным порядком, или вход в реестр с токеном только на чтение пакетов и `./deploy.sh <образ>`); журнал выкладок — `deploy.log` (последние 5000 строк). Код выхода 3 — новая версия работает, но Caddy не поднялся с новой конфигурацией (причина — в журнале): вернуть прежнюю — `sudo -u deploy cp previous/caddy_Caddyfile caddy/Caddyfile`, вписать в `.env` прежний `CADDY_IMAGE` и выполнить `sudo -u deploy docker compose up -d --no-deps caddy`. Восстановление копии базы: сначала сохранить текущую базу (`sudo -u deploy sh -c 'docker compose exec -T db pg_dump -U amin -d amin --format=custom > backups/before-restore-$(date -u +%Y%m%dT%H%M%SZ).dump'`) — иначе всё, что изменилось после копии, пропадёт без возврата; затем `sudo -u deploy docker compose stop web worker`, база пересоздаётся пустой (`sudo -u deploy docker compose exec -T db psql -U amin -d postgres -c 'DROP DATABASE amin WITH (FORCE)' -c 'CREATE DATABASE amin'`) и копия загружается в неё (`sudo -u deploy sh -c 'docker compose exec -T db pg_restore -U amin -d amin --exit-on-error < backups/<файл>.dump'`); затем миграции работающего образа — `sudo -u deploy docker compose run --rm --no-deps migrate` (копия снята до миграций той выкладки, что работает сейчас: без этого шага её код работал бы на прежней схеме и без её очередей), и только потом `sudo -u deploy docker compose start web worker`. Восстановление поверх существующей базы (`--clean`) не годится — оно спотыкается о секционированные таблицы pg-boss. Копии в `backups/` лежат на том же диске, что и база, — это защита от неудачной выкладки, а не резервное копирование (ежедневные копии во внешнее хранилище — этап 2).
- **Локальная проверка стека** без сервера: `docker build -t amin:local .`, `docker build -t amin-caddy:local -f deploy/caddy.Dockerfile deploy`, затем `docker compose -p amin-local --env-file <файл> -f deploy/compose.yaml up -d --wait` с файлом окружения `DOMAIN=localhost`, `POSTGRES_PASSWORD=<буквы и цифры>`, `APP_IMAGE=amin:local`, `CADDY_IMAGE=amin-caddy:local`, `HTTP_PORT=8080`, `HTTPS_PORT=8443`: админка открывается на https://localhost:8443 с тестовым сертификатом Caddy (для `pnpm e2e` — `E2E_IGNORE_HTTPS_ERRORS=1`). Имя проекта `amin-local`, чтобы не задеть базу разработки (проект `amin`). Проверять собранную админку локально — в Chrome: Safari по директиве CSP `upgrade-insecure-requests` переводит загрузки с `http://localhost` на HTTPS.

## Секреты

Файлы `.env` и `connections.md` не попадают в Git. Реальные токены и ключи нельзя вставлять в код, тесты, документы и сообщения коммитов. Ключ OpenAI (`OPENAI_API_KEY`) — только в `/opt/amin/.env` сервера и только у worker; в админку, журналы и промпты он не попадает.
```

Run: `git diff --stat -- docs/superpowers/specs/2026-10-05-travel-platform-design.md`

Expected: ` 1 file changed, 6 insertions(+), 6 deletions(-)` — ровно шесть строк раздела 4а карты.

- [ ] **Step 2: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Test Files  202 passed (202)` и `Tests  2465 passed (2465)`.

Run: `pnpm build && bash scripts/e2e-smoke.sh`

Expected: код выхода 0; `migrate: "applied":24`, `e2e exit: 0 3 passed`, `error lines: 0`.

- [ ] **Step 3: Коммит**

```bash
git add README.md docs/superpowers/specs/2026-10-05-travel-platform-design.md docs/superpowers/plans/2026-10-13-stage-4/README.md docs/superpowers/plans/2026-10-13-stage-4/01-ai-data.md
git commit -m "docs(stage-4): the map of the stage, part 1 plan, the spec moves to OpenAI" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Run: `git status --short`

Expected: пустой вывод.
