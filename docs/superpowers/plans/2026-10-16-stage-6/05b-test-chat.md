# Этап 6, часть 5b. «AI → Тестовый чат»: администратор пишет как клиент, отвечает тот же AI — без WhatsApp, без клиентов, диалогов и заявок — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ] `) syntax for tracking.

**Основа — `main` `0e17330`** (часть 5 слита и выложена; до части — `Tests  3414 passed (3414)`, `Test Files  360 passed (360)`; 40 миграций в журнале, последняя `0038_storage_privacy`). Рабочая ветка `stage-6-test-chat` (worktree `$S/tc-run`, `S=/private/tmp/claude-501/-Users-gulbadam-Desktop-Own-untitled-folder/05ff7293-c1d9-4aba-9f40-ed3079fc8e8c/scratchpad`). **Миграция есть:** `0039_test_chat` (номер `0039` частью 5 не занят).

**Порядок работы над этой частью — решение владельца 2026-10-27:** «планирование на fable и выполнение на opus. без лишних циклов проверок. чисто план и реализация и выкладка». План пишет fable (этот документ, код полностью); исполнитель (opus) применяет его **один раз** к рабочей ветке задача за задачей (тест падает → код → тест проходит → `pnpm check` → коммит), вписывает настоящие выводы и числа тестов, затем слияние, push, выкладка и шаги координатора (задача 6). **Построчной проверки, волны исправлений и итоговой проверки у этой части нет** (отступление от `PROCESS.md`, шаги 2–4, по слову владельца; записано в карте этапа — задача 5).

**Goal:** В разделе «AI» админки появляется вкладка «Тестовый чат» (только `admin`). Администратор пишет как клиент — отвечает **тот же AI, что и клиентам**: тот же ход (`AiTurn`), те же инструменты (`AiTools`), те же действующие промпты и `AI_RULES`, та же модель и настройки AI, настоящая база знаний, настоящий поиск туров у поставщиков (`search_tours`, `get_offer_details`, описания отелей) — чтобы после правки промпта сразу видеть, как меняется ответ. При этом в WhatsApp ничего не уходит; клиенты, диалоги, сообщения и заявки не создаются; `create_lead` и `handoff_to_human` не выполняются по-настоящему — под ответом показано «AI создал бы заявку на T2 (имя …)» / «AI передал бы диалог менеджеру». Под каждым ответом — что сделал AI: вызванные инструменты с кратким итогом (поиск — сколько вариантов и их номера; база знаний — найдено с заголовками статей или не найдено; заявка и передача — «симулировано»), версии промптов, токены, стоимость, время. Кнопка «Начать заново». Сообщение можно отметить как «голосовое (расшифровка)» — модель читает его с пометкой `VOICE_MARKS.transcript`. Расход идёт в учёт (`ai_runs`, источник `test_chat`) и в дневной предел `ai.dailyBudgetUsd`; в «AI → Расход» строки теста помечены «тест». Тестовый чат работает и при выключенном `ai.enabled` (это инструмент администратора; выключатель относится к ответам клиентам). История теста живёт, пока открыта вкладка; на сервере — сутки в `ai_test_turns`, затем `cleanup.run` удаляет. Данные теста не попадают в «Диалоги», «Заявки», сторожа, тревоги `ai_failing`, «Ошибки → AI» и `ai-eval`.

**Architecture:** Ключ OpenAI есть только у worker, поэтому ход выполняет worker, а web только принимает запрос и отдаёт итог. Путь: админка `POST /api/test-chat/turns` (`{ messages, shown }` — вся история теста и показанные предложения, которые админка носит с собой) → web пишет строку `ai_test_turns` (`queued`) и в той же транзакции ставит задачу `ai.test-turn` `{ turnId }` (pg-boss; в задаче — только id) → worker (`TestChatRunner`) берёт строку (`queued` → `running`), собирает мир теста в памяти (`TestChatWorld`: переписка из запроса, показанные предложения — настоящие строки `offers` по id, симулированная заявка) и настоящие службы (`SearchService` без `conversationId`, `SearchOptionsService`, `KnowledgeSearch`, `HotelDetails`, `PromptsStore`, `SettingsService`, `MODEL_CLIENT`), запускает **тот же `AiTurn` с теми же `AiTools`**, пишет проход в `ai_runs` (`source = 'test_chat'`, `conversation_id` пустой) и `tool_calls` (`TestChatRunLog`), затем ответ, отчёт и новые показанные предложения — в строку (`done`/`failed`) → админка опрашивает `GET /api/test-chat/turns/:id` раз в секунду, пока строка не закончена (не дольше 5 минут: старше — `failed: timeout`). Один ход на администратора за раз (409 `TEST_CHAT_BUSY`). Миграция `0039_test_chat`: таблица `ai_test_turns`, `ai_runs.conversation_id` без `NOT NULL`, `ai_runs.source` (`chat`/`test_chat`, проверка: `test_chat` ⇔ без диалога). Очистка: `cleanup.run` удаляет строки `ai_test_turns` старше суток; проходы `ai_runs` остаются навсегда (расход по дням), `tool_calls` — 90 дней, как у клиентов. Задача очереди без повторов (`retryLimit: 0`), сбой хода пишется в строку; законченная задача удаляется через час.

**Tech Stack:** TypeScript 6, NestJS 12 (Fastify), Drizzle ORM 0.45 + drizzle-kit, PostgreSQL 18, pg-boss, React 19 + Mantine 9 + TanStack Query 5 (админка), Vitest 5, Playwright (`e2e-smoke.sh`). Новых зависимостей и переменных окружения нет.

**Spec:** `docs/superpowers/specs/2026-10-05-travel-platform-design.md` — разделы 7 («Работа AI», инструменты), 9 («Админка»: раздел «AI», таблица API), 15 (стоимость). Карта этапа: `docs/superpowers/plans/2026-10-16-stage-6/README.md` — решение 1 (безопасность), раздел 4 (строка 5b — добавляет задача 5), раздел 10 («Итоги»). Порядок работы — `docs/superpowers/PROCESS.md` с отступлением по слову владельца (выше).

**Откуда взят код плана.** Текст плана написан сразу с полным кодом по `main` `0e17330`: `ai-turn.ts` (конструктор `AiTurn` и его `Pick`-зависимости — ход собирается из частей, как в `ai-eval`), `ai-tools.ts` (восемь служб инструментов), `ai-context.ts` (`assembleContext`, `HistoryMessage`, `VoiceState`, `SHOWN_OFFERS_IN_CONTEXT`), `eval/eval-world.ts` и `eval/ai-eval.ts` (образец мира в памяти и сборки хода без базы — отсюда взяты переписка в памяти, нумерация показанных предложений, симуляция `create` и учёт прохода), `ai-run-log.ts`, `daily-spend.ts`, `ai-usage.ts`, `ai-trace.ts`, `error-log/ai-failures.ts`, `system/system-readings.ts`, `conversation-offers.ts`, `queue/queues.ts`, `worker/worker.module.ts`, `worker/cleanup.service.ts`, `ai-admin.module.ts`, `usage.controller.ts` и `prompts.controller.ts` (образец контроллера `admin`), `db/schema.ts`, миграция `0038_storage_privacy.sql` (образец «безопасной для повтора» миграции), тесты `ai-turn.int-spec.ts`, `ai-usage-api.int-spec.ts`, `storage-privacy-tables.int-spec.ts`, `support/lead-fixtures.ts`, `support/worker-test-module.ts`; админка — `pages/ai-page.tsx`, `ai/usage-tab.tsx`, `ai/use-ai.ts`, `api/ai.ts`, `conversations/use-conversations.ts` (опрос задачи `refetchInterval`), `i18n/ru-ai.ts`, `pages/ai-page.spec.tsx`, `test/fetch-mock.ts`. Код отдельно не собирался и не запускался до плана (на машине автора нет `node_modules` в worktree). Исполнитель применяет план **один раз** к рабочей ветке задача за задачей, коммит на задачу; строки `Tests`, `Test Files` и описания падений ниже исполнитель вписывает из своего прогона; отступления прогона — в описании шага «Прогнать все проверки» своей задачи (план правится, файл записывается заново, шаг повторяется).

**Решения части** (направление — задание владельца; подробности выбраны здесь):

| Что | Значение | Где |
| --- | --- | --- |
| Web ↔ worker | Строка `ai_test_turns` + задача pg-boss `ai.test-turn` `{ turnId }` + опрос `GET …/turns/:id` раз в секунду (`TEST_CHAT_POLL_MS`). Ответ 3–15 с, один администратор: опрос в секунду — 3–15 лёгких запросов на ход; живые обновления (`pg_notify`) не нужны. Альтернатива «web ждёт ответ в одном HTTP-запросе» отвергнута: web не имеет ключа, а держать запрос 15–60 с под прокси и `shutdownGrace` хуже, чем опрос | задачи 1–4 |
| Что носит админка | Всю историю теста (`messages`: `customer`/`ai`, текст, `voice`) и показанные предложения (`shown`: номер → `offers.id`) — сервер ничего о «сессии» не хранит, кроме строк ходов; «Начать заново» — обнуление в админке. Пределы: 100 сообщений (`ai.contextMessages` читает не больше 100), 4 000 символов каждое (история режет на 2 000), 50 показанных предложений | задача 1 |
| Мир теста | `TestChatWorld`: `build` (контекст из переписки запроса: `assembleContext`, телефон «известен», согласия нет, приветствие — пока в истории нет ответа AI, ссылка на `/privacy` — как у клиентов), `number`/`find` (номера `T1, T2…` в памяти, сами предложения — строки `offers` по id; пропавшие за 30 дней — выпадают), `create` — **симуляция** (`created`, цена поиска, `recheck: 'same'`, перепроверки у поставщика нет; второй вызов того же предложения в одном ходе — `exists`). Поиск, варианты поиска, база знаний, описания отелей — настоящие службы worker. `search_tours` зовёт `SearchService.search` **без `conversationId`** (`searches.conversation_id` — внешний ключ на диалоги): поиск хранится 30 дней без диалога и менеджера, как любой поиск | задача 2 |
| Учёт | Проход теста — строка `ai_runs` с `source = 'test_chat'` и пустым `conversation_id` (миграция); `tool_calls` — как у клиентов (90 дней); дневной предел — `spentSince` считает все `ai_runs`, так что тест входит в предел; перед ходом — проверка предела (как `AiTurns.take`), внутри — `AiTurn` сам. «Ошибки → AI» и тревога `ai_failing` считают только проходы с диалогом; `openai_quota`/`openai_key` — все (отказ ключа в тесте — настоящий сигнал). «Расход» группирует по дню, модели и источнику; строка теста помечена «тест» | задача 1 |
| `ai.enabled` выключен | Тестовый чат **работает**: это инструмент администратора, чтобы проверить промпты до включения AI клиентам; дневной предел и ключ действуют. Без ключа — ход кончается `model_no_key`, как у клиентов | задача 2 |
| Срок хода и зависание | `AbortSignal.timeout(TEST_CHAT_DEADLINE_MS = 4 мин)` + сигнал задачи; задача `expireInSeconds` 300, `retryLimit: 0` (сбой — в строку, повторять нечего), `deleteAfterSeconds` 3600. Worker убит посреди хода — строка остаётся `running`: API отдаёт её как `failed: timeout` через 5 минут (`TEST_CHAT_WAIT_MS`), очистка удалит через сутки; тот же срок снимает блокировку «один ход на администратора» | задачи 1–3 |
| Хранение текстов теста | Сутки в `ai_test_turns` (`removeOldTestChatTurns` в `cleanup.run`); это тексты администратора, не клиента; в журнал — только id, коды и числа | задача 2 |
| Тексты админки | В `apps/admin/src/i18n/ru-ai.ts` (туда `ru.ts` подключает все тексты раздела «AI»; задание называет `ru.ts`): основной файл вырастет на ~1 КБ `gzip`; код вкладки — отдельный чанк (`lazySection`), как «База знаний» | задача 4 |
| Что не делается | Выбор языка (язык — по сообщениям, как у клиентов); фото в тесте (только текст и «голосовое»); сохранение истории между перезагрузками страницы; повтор неудачного хода (администратор отправляет сообщение снова); тестовые ходы в трассе «Диалогов» (нет диалога) | — |

**Часть готова, когда** задачи 1–5 закоммичены в рабочую ветку, `pnpm check` из корня — код 0, `pnpm build && bash scripts/e2e-smoke.sh` — код 0 (`4 passed`). **Выкладка:** миграция `0039_test_chat` применяется `deploy.sh` (без блокировок надолго: таблицы малы, `ALTER TABLE ai_runs` — доли секунды); web и worker пересоздаются; на сервере ничего не включается. **После выкладки** — координатор (задача 6, только числа).

## Global Constraints

Правила этапов 1–5 и частей 1–5 действуют полностью. К ним добавляются:

1. **Безопасность, дословно от владельца:** «реальные API credentials и токены не должны попадать в код, Git, frontend, логи, prompt'ы или документацию»; «AI не должен напрямую получать supplier credentials. AI не должен напрямую обращаться к внешним API. AI работает только через наши backend tools.» Тестовый чат даёт модели **те же инструменты, что у клиентов, и ничего сверх**: ни новых инструментов, ни данных поставщиков как есть; ключ OpenAI остаётся только у worker; админка видит только ответ, итоги инструментов (числа, номера `T1…`, заголовки статей, имя из заявки, которое ввёл сам администратор) и счётчики.
2. **Журналы:** строки `TestChatRunner` — только `turnId`, `runId`, коды, числа; ни текста сообщения, ни ответа. Тесты журнала не пишут текст (проверяется чтением кода задачи 2).
3. **Ничего клиентского не создаётся:** ни `customers`, ни `conversations`, ни `messages`, ни `leads`, ни `ai_turns`; `searches` без `conversation_id` и `manager_id` (как поиск AI без диалога); `ai_runs` — с `conversation_id = null`. Тесты задачи 2 проверяют заявки и сообщения по уникальным текстам, строку `ai_runs` — по полям.
4. **Тесты** не ходят во внешний мир: модель — `ScriptedModelClient`, поиск и база знаний — подделки в тесте, описания отелей — `NO_HOTEL_DETAILS`.
5. **Необратимое** в части нет; на сервере ничего не включается.

## Review Focus

Проверки по `PROCESS.md` у части нет (решение владельца); исполнитель сам держит в поле зрения:

1. **Тот же ход** (задача 2): `AiTurn` и `AiTools` — те же классы, никакой копии логики; отличия только в мире (`TestChatWorld`, `TestChatRunLog`) и в отсутствии `conversationId` у поиска.
2. **Миграция** (задача 1): `ai_runs` без `NOT NULL` у `conversation_id` не ломает ни одно чтение: `ai-trace` (нет диалога — нет трассы), «Ошибки → AI» и `ai_failing` (только с диалогом), «Расход» (все), `spentSince` (все), `customer-erasure` (по диалогам).
3. **Один ход за раз, срок, очистка** (задачи 2–3): 409 при незаконченном ходе моложе 5 минут; строка старше 5 минут в `queued`/`running` отдаётся как `failed: timeout`; `cleanup.run` удаляет строки старше суток.
4. **Админка** (задача 4): отдельный чанк; основной файл — рост ≤ 1,5 КБ `gzip`; «Что сделал AI» — только из отчёта; `e2e-smoke.sh` проходит.

**Сколько тестов проходит после каждой задачи** (полный `pnpm check` прогона исполнителя). До части — `Tests  3414 passed (3414)`, `Test Files  360 passed (360)`. Ожидаемо (исполнитель вписывает настоящие числа):

| После задачи | `Tests` и `Test Files` |
| --- | --- |
| 1 | `Tests  3423 passed (3423)`, `Test Files  363 passed (363)` (контракты +4, очередь +1, таблицы +4) |
| 2 | `Tests  3439 passed (3439)`, `Test Files  365 passed (365)` (отчёт +4, ход теста +12) |
| 3 | `Tests  3444 passed (3444)`, `Test Files  366 passed (366)` (API +5) |
| 4 | `Tests  3449`, `Test Files  367` (админка +5); `e2e-smoke.sh` — `4 passed`; основной файл админки 132 754 → 133 767 байт `gzip -9` (+1 013) |
| 5 | те же числа; документы; `pnpm build` — код 0 |

---
### Task 1: Данные и учёт — контракты тестового чата, `ai_runs.source` и `ai_test_turns` (миграция `0039_test_chat`), очередь `ai.test-turn`, «Расход» по источнику

Всё, на что опираются worker (задача 2), web (задача 3) и админка (задача 4): схемы запроса, отчёта и строки хода в контрактах; таблица `ai_test_turns`; у `ai_runs` — источник `chat`/`test_chat` и пустой диалог у теста; очередь `ai.test-turn`; `AiRunLog.start` принимает проход без диалога; чтения `ai_runs`, которым нужен диалог, его требуют явно (`ai-trace`, «Ошибки → AI», `ai_failing`); «Расход» группирует по источнику.

**Files:**
- Create: `packages/contracts/src/ai-test-chat.ts`, `packages/contracts/src/ai-test-chat.spec.ts`, `apps/api/drizzle/0039_test_chat.sql` (drizzle-kit, затем замена целиком), `apps/api/drizzle/meta/0039_snapshot.json` (drizzle-kit), `apps/api/src/queue/test-chat-queue.spec.ts`, `apps/api/test/test-chat-tables.int-spec.ts`
- Modify (скриптом): `packages/contracts/src/index.ts`, `packages/contracts/src/ai-usage.ts`, `apps/api/src/db/schema.ts`, `apps/api/drizzle/meta/_journal.json` (drizzle-kit), `apps/api/src/ai/ai-run-log.ts`, `apps/api/src/ai/ai-trace.ts`, `apps/api/src/ai/ai-usage.ts`, `apps/api/src/error-log/ai-failures.ts`, `apps/api/src/system/system-readings.ts`, `apps/api/src/queue/queues.ts`
- Test (правка скриптом): `apps/api/test/migrate.int-spec.ts`, `apps/api/test/schema.int-spec.ts`, `apps/api/test/database.int-spec.ts`, `apps/api/test/ops-tables.int-spec.ts`, `apps/api/test/customer-name-tables.int-spec.ts`, `apps/api/test/ai-usage-api.int-spec.ts`

**Interfaces:**
- Produces (контракты): `TEST_CHAT_TEXT_MAX = 4_000`, `TEST_CHAT_MESSAGES_MAX = 100`, `TEST_CHAT_SHOWN_MAX = 50`, `TEST_CHAT_POLL_MS = 1_000`, `TEST_CHAT_WAIT_MS = 300_000`, `TEST_CHAT_TURN_STATUSES`, `TEST_CHAT_HANDOFF_TOPICS`, `TestChatMessageSchema`, `TestChatShownSchema`, `TestChatRequestSchema` (+ `TestChatRequestInput`), `TestChatToolSchema`, `TestChatHandoffSchema`, `TestChatReportSchema`, `TestChatTurnSchema`, `TestChatStartedSchema`, `TestChatErrorCode.busy = 'TEST_CHAT_BUSY'`; `AI_RUN_SOURCES` и `UsageDay.source`.
- Produces (API): `schema.AI_RUN_SOURCES`, `schema.aiTestTurns`, `AiTestTurn`, `NewAiTestTurn`, `schema.TEST_CHAT_TURN_STATUSES`; `RunStart.turnId: string | null`, `RunStart.conversationId: string | null`, `RunStart.source?`; очередь `aiTestTurnQueue` (`AI_TEST_TURN_QUEUE = 'ai.test-turn'`, `AiTestTurnJob { turnId }`).

- [ ] **Step 1: Убедиться, что основа — та, на которой написан план**

Файлы, которые план меняет правкой скриптом, должны быть такими, как в `0e17330`: иначе правка потеряет чужие изменения.

Run:

```bash
while read -r hash file; do [ "$(git hash-object "$file")" = "$hash" ] || echo "ОТЛИЧАЕТСЯ: $file"; done <<'EOF2'
f2bb165cf2ba94e93b3d97f513bc5c61c95ff481 apps/api/src/db/schema.ts
dbf8febb2ff733ad48c92f86dfd2f8b4f4a2a751 apps/api/src/ai/ai-run-log.ts
2cf626bf4f600548d0f8862914ac46367597cd05 apps/api/src/ai/ai-trace.ts
5aeefaefc30873795c47e2e8cefef430926d578d apps/api/src/ai/ai-usage.ts
0df3b2b497221024324bfbf8bd4d29e9bd92b339 apps/api/src/ai/ai-turn.module.ts
7787e37002134052137efac3fab2c0a0866dbd66 apps/api/src/error-log/ai-failures.ts
40fffe01c09b798f9138f9c62c931a0f184f54b2 apps/api/src/system/system-readings.ts
12614ad5dab6a088b7c1d5bad41adeb9daf753b8 apps/api/src/queue/queues.ts
b7a86608e5381196fd80aebb49da8a0fd1829e5c apps/api/src/worker/worker.module.ts
d64b13cb777772e466960a2912b3f1c2d1454dde apps/api/src/worker/cleanup.service.ts
1f1219ad6e49f83a4c42941bc352add8c13391d8 apps/api/src/ai/ai-admin.module.ts
9b03248e7a0cf5d4090ac18942c7c3794b9150f4 packages/contracts/src/index.ts
160fc0624a4676553586c2c7dfb1751777a5e526 packages/contracts/src/ai-usage.ts
da708b0884de35caa75e9a4e35a247d292096d6f apps/admin/src/i18n/ru-ai.ts
6ea261f5c3cbb3b99b2ab6eda951e95509159001 apps/admin/src/pages/ai-page.tsx
51cbb7be77fac5369fc5b5b88e38dbb09082ff26 apps/admin/src/ai/usage-tab.tsx
f0d9474b5006ded1e4249e6341b993947764ad56 apps/api/test/migrate.int-spec.ts
99ba56f42396a8d79fd95b41d0a35b9a598ffea8 apps/api/test/schema.int-spec.ts
a3fadcf846a26f0873eb4d0d4f14752bdb587ec3 apps/api/test/database.int-spec.ts
2c0c6b7e438ec3cca2823192c8eaf2ec22cd7f6a apps/api/test/ops-tables.int-spec.ts
bd3c70c50c6c972ecff1f1922571bc3c56db863f apps/api/test/customer-name-tables.int-spec.ts
3720486bea5175723d6c961dfd3f33b121df6d38 apps/api/test/ai-usage-api.int-spec.ts
ff524a6577ff0a4e69651ccb1b9bff563b6b2c03 README.md
f6a679f7cffd77ee818421d5da6f8b52f8316853 docs/superpowers/specs/2026-10-05-travel-platform-design.md
e359a680a38b6e8689db093025ce907726c53201 docs/superpowers/plans/2026-10-16-stage-6/README.md
EOF2
echo checked
```

Expected: одна строка `checked`, ни одной `ОТЛИЧАЕТСЯ`.

- [ ] **Step 2: Написать падающие тесты**

Создайте `packages/contracts/src/ai-test-chat.spec.ts`:

```ts
import { describe, expect, it } from 'vitest';
import {
  TEST_CHAT_MESSAGES_MAX,
  TEST_CHAT_SHOWN_MAX,
  TEST_CHAT_TEXT_MAX,
  TEST_CHAT_WAIT_MS,
  TestChatErrorCode,
  TestChatReportSchema,
  TestChatRequestSchema,
  TestChatTurnSchema,
} from './ai-test-chat.js';

const OFFER = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f21';
const customer = (text: string) => ({ author: 'customer' as const, text });

/** The test chat of the «AI» section (stage 6, part 5b): what the panel sends and reads. */
describe('the contracts of the test chat', () => {
  it('takes a history that ends with a message of the customer, with its defaults', () => {
    const parsed = TestChatRequestSchema.parse({
      messages: [customer('Привет'), { author: 'ai', text: 'Здравствуйте!' }, customer('Тур')],
    });

    expect(parsed).toEqual({
      messages: [
        { author: 'customer', text: 'Привет', voice: false },
        { author: 'ai', text: 'Здравствуйте!', voice: false },
        { author: 'customer', text: 'Тур', voice: false },
      ],
      shown: [],
    });
    expect(
      TestChatRequestSchema.parse({
        messages: [{ author: 'customer', text: 'Тур', voice: true }],
        shown: [{ number: 2, offerId: OFFER }],
      }).shown,
    ).toEqual([{ number: 2, offerId: OFFER }]);
  });

  it('refuses a history without messages, one that ends with the AI, a long text and repeated numbers', () => {
    const refused = (value: unknown) => TestChatRequestSchema.safeParse(value).success;

    expect(refused({ messages: [] })).toBe(false);
    expect(refused({ messages: [customer('Привет'), { author: 'ai', text: 'Да' }] })).toBe(false);
    expect(refused({ messages: [customer('x'.repeat(TEST_CHAT_TEXT_MAX + 1))] })).toBe(false);
    expect(refused({ messages: [customer('')] })).toBe(false);
    expect(
      refused({
        messages: Array.from({ length: TEST_CHAT_MESSAGES_MAX + 1 }, () => customer('x')),
      }),
    ).toBe(false);
    expect(
      refused({
        messages: [customer('x')],
        shown: [
          { number: 1, offerId: OFFER },
          { number: 1, offerId: OFFER },
        ],
      }),
    ).toBe(false);
    expect(
      refused({
        messages: [customer('x')],
        shown: Array.from({ length: TEST_CHAT_SHOWN_MAX + 1 }, (_, index) => ({
          number: index + 1,
          offerId: OFFER,
        })),
      }),
    ).toBe(false);
    expect(refused({ messages: [customer('x')], extra: true })).toBe(false);
  });

  it('reads a finished turn with its report, and a failed one without', () => {
    const report = TestChatReportSchema.parse({
      model: 'gpt-6-luna',
      effort: 'low',
      promptVersions: { 'system.role': 2 },
      steps: 2,
      inputTokens: 5_200,
      cacheReadTokens: 4_000,
      cacheWriteTokens: 0,
      outputTokens: 140,
      reasoningTokens: 60,
      costUsd: 0.00059,
      durationMs: 4_200,
      language: 'ru',
      tools: [
        {
          step: 1,
          name: 'search_tours',
          status: 'ok',
          error: null,
          durationMs: 1_500,
          summary: { status: 'found', found: 2, partial: false, offers: ['T1', 'T2'] },
        },
      ],
      handoff: { reason: 'lead', offer: 'T1', customerName: 'Асан', again: false },
    });
    expect(report.handoff).toEqual({
      reason: 'lead',
      offer: 'T1',
      customerName: 'Асан',
      again: false,
    });
    expect(
      TestChatReportSchema.safeParse({ ...report, handoff: { reason: 'asked', topic: 'nope' } })
        .success,
    ).toBe(false);

    const failed = TestChatTurnSchema.parse({
      id: OFFER,
      status: 'failed',
      reply: null,
      error: 'model_unavailable',
      report: null,
      shown: [],
      createdAt: '2026-10-27T08:00:00.000Z',
      finishedAt: '2026-10-27T08:00:03.000Z',
    });
    expect(failed.status).toBe('failed');
    expect(TestChatTurnSchema.safeParse({ ...failed, status: 'odd' }).success).toBe(false);
  });

  it('names the codes and the waiting the panel relies on', () => {
    expect(TestChatErrorCode.busy).toBe('TEST_CHAT_BUSY');
    expect(TEST_CHAT_WAIT_MS).toBe(5 * 60_000);
  });
});
```

Создайте `apps/api/src/queue/test-chat-queue.spec.ts`:

```ts
import { describe, expect, it } from 'vitest';
import {
  AI_TEST_TURN_QUEUE,
  aiTestTurnQueue,
  APP_QUEUES,
  QUEUE_DEFAULTS,
  queueByName,
} from './queues.js';

/** The queue of the turns of the test chat (stage 6, part 5b). */
describe('the queue of the test chat', () => {
  it('runs a turn once, within five minutes, and forgets a finished job in an hour', () => {
    expect(AI_TEST_TURN_QUEUE).toBe('ai.test-turn');
    expect(aiTestTurnQueue.options).toEqual({
      ...QUEUE_DEFAULTS,
      retryLimit: 0,
      deleteAfterSeconds: 60 * 60,
    });
    expect(aiTestTurnQueue.concurrency).toBeUndefined();
    expect(aiTestTurnQueue.batchSize).toBeUndefined();
    expect(queueByName(AI_TEST_TURN_QUEUE)).toBe(aiTestTurnQueue);
    expect(APP_QUEUES).toContain(aiTestTurnQueue);
  });
});
```

Создайте `apps/api/test/test-chat-tables.int-spec.ts`:

```ts
import { AI_RUN_SOURCES, TEST_CHAT_TURN_STATUSES } from '@amin/contracts';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { runMigrations } from '../src/db/migrate.js';
import * as schema from '../src/db/schema.js';
import { createDatabase, dropDatabase } from './support/db-admin.js';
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

/**
 * What migration 0039 (stage 6, part 5b) gives the test chat of the «AI» section: a pass of the AI
 * without a conversation (`ai_runs.source`), and the turns of the test (`ai_test_turns`). A
 * database of its own, migrated: no row of these tests reaches another file.
 */
describe('the tables of the test chat', () => {
  const created: string[] = [];
  let url: string;
  let client: pg.Client;
  let managerId: string;
  let conversationId: string;

  beforeAll(async () => {
    const database = await createDatabase(inject('adminUrl'), 'amin_migrate');
    created.push(database.name);
    url = database.url;
    await runMigrations(url);
    client = new pg.Client({ connectionString: url });
    await client.connect();
    const manager = await client.query<{ id: string }>(
      `INSERT INTO managers (email, name, password_hash, role) VALUES ('t@example.com', 'T', 'x', 'admin') RETURNING id`,
    );
    managerId = manager.rows[0]!.id;
    const customer = await client.query<{ id: string }>(
      'INSERT INTO customers DEFAULT VALUES RETURNING id',
    );
    const conversation = await client.query<{ id: string }>(
      `INSERT INTO conversations (customer_id, channel, mode) VALUES ($1, 'whatsapp', 'ai') RETURNING id`,
      [customer.rows[0]!.id],
    );
    conversationId = conversation.rows[0]!.id;
  });

  afterAll(async () => {
    await client.end();
    await Promise.all(created.map((name) => dropDatabase(inject('adminUrl'), name)));
  });

  const run = (source: string, conversation: string | null) =>
    client.query(
      `INSERT INTO ai_runs (conversation_id, source, model, effort) VALUES ($1, $2, 'gpt-6-luna', 'low')`,
      [conversation, source],
    );

  it('keeps a pass of the test chat without a conversation, and a pass of a chat with one', async () => {
    expect([...schema.AI_RUN_SOURCES]).toEqual(['chat', 'test_chat']);
    expect([...AI_RUN_SOURCES]).toEqual([...schema.AI_RUN_SOURCES]);
    expect(await brokenConstraint(run('test_chat', null))).toBeUndefined();
    expect(await brokenConstraint(run('chat', conversationId))).toBeUndefined();
    expect(await brokenConstraint(run('chat', null))).toBe('ai_runs_source_conversation_check');
    expect(await brokenConstraint(run('test_chat', conversationId))).toBe(
      'ai_runs_source_conversation_check',
    );
    expect(await brokenConstraint(run('eval', null))).toBe('ai_runs_source_check');
    const defaults = await client.query<{ source: string }>(
      `INSERT INTO ai_runs (conversation_id, model, effort) VALUES ($1, 'gpt-6-luna', 'low') RETURNING source`,
      [conversationId],
    );
    expect(defaults.rows[0]!.source).toBe('chat');
  });

  it('keeps the turns of the test with their statuses, and the same list in the contracts', async () => {
    expect([...schema.TEST_CHAT_TURN_STATUSES]).toEqual(['queued', 'running', 'done', 'failed']);
    expect([...TEST_CHAT_TURN_STATUSES]).toEqual([...schema.TEST_CHAT_TURN_STATUSES]);
    const turn = (status: string, finished: boolean, error: string | null = null) =>
      client.query(
        `INSERT INTO ai_test_turns (manager_id, status, request, error, finished_at)
         VALUES ($1, $2, '{"messages":[],"shown":[]}'::jsonb, $3, CASE WHEN $4 THEN now() END)`,
        [managerId, status, error, finished],
      );

    expect(await brokenConstraint(turn('queued', false))).toBeUndefined();
    expect(await brokenConstraint(turn('done', true))).toBeUndefined();
    expect(await brokenConstraint(turn('failed', true, 'budget'))).toBeUndefined();
    expect(await brokenConstraint(turn('odd', true))).toBe('ai_test_turns_status_check');
    expect(await brokenConstraint(turn('queued', true))).toBe('ai_test_turns_finished_at_check');
    expect(await brokenConstraint(turn('done', false))).toBe('ai_test_turns_finished_at_check');
    expect(await brokenConstraint(turn('failed', true, ''))).toBe('ai_test_turns_error_check');
    const columns = await client.query<{ column_name: string }>(
      `SELECT column_name FROM information_schema.columns WHERE table_name = 'ai_test_turns' ORDER BY column_name`,
    );
    expect(columns.rows.map((row) => row.column_name)).toEqual([
      'ai_run_id',
      'created_at',
      'error',
      'finished_at',
      'id',
      'manager_id',
      'reply',
      'report',
      'request',
      'shown',
      'status',
    ]);
  });

  it('goes with its administrator, and keeps the pass when its row goes', async () => {
    const pass = await client.query<{ id: string }>(
      `INSERT INTO ai_runs (conversation_id, source, model, effort) VALUES (NULL, 'test_chat', 'gpt-6-luna', 'low') RETURNING id`,
    );
    const other = await client.query<{ id: string }>(
      `INSERT INTO managers (email, name, password_hash, role) VALUES ('o@example.com', 'O', 'x', 'admin') RETURNING id`,
    );
    await client.query(
      `INSERT INTO ai_test_turns (manager_id, status, request, ai_run_id, finished_at)
       VALUES ($1, 'done', '{"messages":[],"shown":[]}'::jsonb, $2, now())`,
      [other.rows[0]!.id, pass.rows[0]!.id],
    );

    await client.query('DELETE FROM managers WHERE id = $1', [other.rows[0]!.id]);

    const turns = await client.query('SELECT 1 FROM ai_test_turns WHERE manager_id = $1', [
      other.rows[0]!.id,
    ]);
    expect(turns.rowCount).toBe(0);
    const kept = await client.query('SELECT 1 FROM ai_runs WHERE id = $1', [pass.rows[0]!.id]);
    expect(kept.rowCount).toBe(1);
  });

  it('runs again over a migrated database without changing it', async () => {
    const reopened = await reopenMigrationsFrom(client, '0039_test_chat');

    expect(reopened).toBe(1);
    expect(await runMigrations(url)).toEqual({ applied: 1 });
    expect(await brokenConstraint(run('chat', null))).toBe('ai_runs_source_conversation_check');
  });
});
```

Правка существующих тестов (число миграций, список таблиц и индексов, ожидания «Расхода», повторный прогон миграций с `0035` и `0037`):

```bash
python3 - <<'PY'
from pathlib import Path

def edit(path, pairs):
    p = Path(path)
    text = p.read_text()
    for old, new, count in pairs:
        if text.count(old) != count:
            raise SystemExit(f'{path}: {text.count(old)} places for {old[:60]!r}, expected {count}')
        text = text.replace(old, new)
    p.write_text(text)

TABLES = (
    """      'ai_runs',
      'ai_turns',
""",
    """      'ai_runs',
      'ai_test_turns',
      'ai_turns',
""",
    1,
)
edit('apps/api/test/migrate.int-spec.ts', [
    ("expect(result).toEqual({ applied: 39 });", "expect(result).toEqual({ applied: 40 });", 1),
    ("[{ count: '39' }]", "[{ count: '40' }]", 3),
    ("[{ applied: 39 }, { applied: 0 }]", "[{ applied: 40 }, { applied: 0 }]", 1),
    TABLES,
])
edit('apps/api/test/database.int-spec.ts', [TABLES])
# The turns of the test refer to ai_runs and managers: TRUNCATE and DROP take them too (a deviation
# of the run: without it every test of schema.int-spec.ts and the lock timeout of migrate fail).
edit('apps/api/test/migrate.int-spec.ts', [
    (
        "'DROP TABLE prompts, tool_calls, ai_runs, ai_turns, conversation_offers, lead_events, leads',",
        "'DROP TABLE prompts, ai_test_turns, tool_calls, ai_runs, ai_turns, conversation_offers, lead_events, leads',",
        1,
    ),
])
edit('apps/api/test/schema.int-spec.ts', [
    (
        "lead_events, leads, conversation_offers, tool_calls, ai_runs, ai_turns,",
        "lead_events, leads, conversation_offers, ai_test_turns, tool_calls, ai_runs, ai_turns,",
        1,
    ),
    (
        """      'ai_runs_turn_id_idx',
""",
        """      'ai_runs_turn_id_idx',
      'ai_test_turns_created_at_idx',
      'ai_test_turns_pending_idx',
      'ai_test_turns_pkey',
""",
        1,
    ),
])
# 0035 and 0037 run again now run 0039 after them too: it is safe to run again.
edit('apps/api/test/customer-name-tables.int-spec.ts', [
    ("expect(reopened).toBe(4);", "expect(reopened).toBe(5);", 1),
    ("expect(await runMigrations(url)).toEqual({ applied: 4 });", "expect(await runMigrations(url)).toEqual({ applied: 5 });", 1),
])
edit('apps/api/test/ops-tables.int-spec.ts', [
    ("expect(reopened).toBe(2);", "expect(reopened).toBe(3);", 1),
    ("expect(await runMigrations(url)).toEqual({ applied: 2 });", "expect(await runMigrations(url)).toEqual({ applied: 3 });", 1),
])
# The costs by day name the source of the passes (stage 6, part 5b).
edit('apps/api/test/ai-usage-api.int-spec.ts', [
    (
        """          date: '2099-01-02',
          model: 'gpt-6-luna',
          runs: 2,
""",
        """          date: '2099-01-02',
          model: 'gpt-6-luna',
          source: 'chat',
          runs: 2,
""",
        1,
    ),
])
print('tests updated')
PY
```

Expected: `tests updated`.

- [ ] **Step 3: Убедиться, что тесты падают**

Run: `pnpm vitest run packages/contracts/src/ai-test-chat.spec.ts apps/api/src/queue/test-chat-queue.spec.ts apps/api/test/test-chat-tables.int-spec.ts apps/api/test/migrate.int-spec.ts apps/api/test/schema.int-spec.ts apps/api/test/database.int-spec.ts apps/api/test/ops-tables.int-spec.ts apps/api/test/customer-name-tables.int-spec.ts apps/api/test/ai-usage-api.int-spec.ts`

Expected: FAIL — `ai-test-chat.spec.ts` и `test-chat-queue.spec.ts` не собираются (нет `./ai-test-chat.js`, нет `AI_TEST_TURN_QUEUE`); `test-chat-tables.int-spec.ts` — нет `AI_RUN_SOURCES` в контрактах; `migrate.int-spec.ts` — `expected { applied: 39 } to deeply equal { applied: 40 }`; `database.int-spec.ts` и `schema.int-spec.ts` — списки без `ai_test_turns`; `ops-tables.int-spec.ts` — `expected 2 to be 3`; `customer-name-tables.int-spec.ts` — `expected 4 to be 5`; `ai-usage-api.int-spec.ts` — в строке дня нет `source`.

Вывод прогона: `Test Files  9 failed (9)`, `Tests  13 failed | 30 passed (43)` — `Cannot find module './ai-test-chat.js'`; `expected undefined to be 'ai.test-turn'`; `TypeError: AI_RUN_SOURCES is not iterable`; `Error: No migration 0039_test_chat`; `expected { applied: 39 } to deeply equal { applied: 40 }`; `expected [ { count: '39' } ] to deeply equal [ { count: '40' } ]`; `expected 4 to be 5`; `expected 2 to be 3`; списки таблиц и индексов без `ai_test_turns`; строка «Расхода» без `source`.

- [ ] **Step 4: Контракты**

Создайте `packages/contracts/src/ai-test-chat.ts`:

```ts
import * as z from 'zod';

/*
 * The test chat of the «AI» section (stage 6, part 5b): an administrator writes as a customer, and
 * the same turn of the AI that answers customers answers here — over a history the panel keeps and
 * sends back with every turn, never over a customer, a conversation or a lead. Administrators only.
 */

/** Characters of one message of the test, at most (the history of a turn cuts a message at 2 000). */
export const TEST_CHAT_TEXT_MAX = 4_000;
/** Messages of the test the panel sends with a turn, at most (`ai.contextMessages` reads 100 at most). */
export const TEST_CHAT_MESSAGES_MAX = 100;
/** Offers shown in a test the panel carries, at most. */
export const TEST_CHAT_SHOWN_MAX = 50;
/** How often the panel asks about a turn under way. */
export const TEST_CHAT_POLL_MS = 1_000;
/**
 * How long a turn may stay unfinished: a turn `queued` or `running` longer is read as `failed`
 * with `timeout` (a worker killed under it), and stops holding the administrator's one turn at a
 * time.
 */
export const TEST_CHAT_WAIT_MS = 5 * 60_000;

/** Who wrote a message of the test: the administrator as the customer, or the AI. */
export const TEST_CHAT_AUTHORS = ['customer', 'ai'] as const;
export type TestChatAuthor = (typeof TEST_CHAT_AUTHORS)[number];

/** One message of the test. `voice` — the customer's message is a voice message with this transcript. */
export const TestChatMessageSchema = z.strictObject({
  author: z.enum(TEST_CHAT_AUTHORS),
  text: z.string().min(1).max(TEST_CHAT_TEXT_MAX),
  voice: z.boolean().default(false),
});
export type TestChatMessage = z.infer<typeof TestChatMessageSchema>;

/** An offer the test was shown, under its number (`T2` → 2): the offer's id of `offers`. */
export const TestChatShownSchema = z.strictObject({
  number: z.int().min(1),
  offerId: z.uuid(),
});
export type TestChatShown = z.infer<typeof TestChatShownSchema>;

/**
 * Body of `POST /api/test-chat/turns`: the whole history of the test, oldest first, ending with the
 * customer's message the turn answers, and the offers shown so far (the `shown` of the last turn).
 */
export const TestChatRequestSchema = z
  .strictObject({
    messages: z.array(TestChatMessageSchema).min(1).max(TEST_CHAT_MESSAGES_MAX),
    shown: z.array(TestChatShownSchema).max(TEST_CHAT_SHOWN_MAX).default([]),
  })
  .refine((request) => request.messages.at(-1)?.author === 'customer', {
    message: "The last message must be the customer's",
    path: ['messages'],
  })
  .refine(
    (request) => new Set(request.shown.map((shown) => shown.number)).size === request.shown.length,
    { message: 'The numbers of the offers shown must differ', path: ['shown'] },
  );
export type TestChatRequest = z.infer<typeof TestChatRequestSchema>;
/** What the panel sends: the defaults may be left out. */
export type TestChatRequestInput = z.input<typeof TestChatRequestSchema>;

export const TEST_CHAT_TURN_STATUSES = ['queued', 'running', 'done', 'failed'] as const;
export type TestChatTurnStatus = (typeof TEST_CHAT_TURN_STATUSES)[number];

/** The reasons of `handoff_to_human` (HANDOFF_TOPICS of the API; a test checks the two agree). */
export const TEST_CHAT_HANDOFF_TOPICS = [
  'customer_asked',
  'cannot_help',
  'complaint',
  'suppliers_failed',
  'other',
] as const;
export type TestChatHandoffTopic = (typeof TEST_CHAT_HANDOFF_TOPICS)[number];

/**
 * One call of a tool in the turn, in short: its name, how it ended, and `summary` by the tool —
 * `search_tours`: `status`, `found`, `partial`, `offers` (`T1`, …); `get_search_options`: the
 * counts of the lists; `get_offer_details`: `offer`, `hotel`, `described`; `search_knowledge_base`:
 * `status`, `titles`; `create_lead`: `simulated`, `status`, `offer`, `customerName`, `newPrice`;
 * `handoff_to_human`: `simulated`, `topic`; a failed call: `error` (and `field`).
 */
export const TestChatToolSchema = z.object({
  step: z.int().min(1),
  name: z.string(),
  status: z.enum(['ok', 'error']),
  error: z.string().nullable(),
  durationMs: z.int().min(0),
  summary: z.record(z.string(), z.unknown()),
});
export type TestChatTool = z.infer<typeof TestChatToolSchema>;

/** What the AI would have done with the conversation after its reply: nothing was done. */
export const TestChatHandoffSchema = z.discriminatedUnion('reason', [
  z.object({
    reason: z.literal('lead'),
    offer: z.string(),
    customerName: z.string(),
    /** A lead on this offer was «made» earlier in the turn: `exists`. */
    again: z.boolean(),
  }),
  z.object({
    reason: z.literal('asked'),
    topic: z.enum(TEST_CHAT_HANDOFF_TOPICS),
    summary: z.string(),
  }),
]);
export type TestChatHandoff = z.infer<typeof TestChatHandoffSchema>;

/** What the turn did: the model, the prompts, the requests, the tokens, the cost, the tools. */
export const TestChatReportSchema = z.object({
  model: z.string(),
  effort: z.string(),
  /** The version of each prompt the requests were built from, by key. */
  promptVersions: z.record(z.string(), z.int()),
  /** Requests to the model. */
  steps: z.int().min(0),
  inputTokens: z.int().min(0),
  cacheReadTokens: z.int().min(0),
  cacheWriteTokens: z.int().min(0),
  outputTokens: z.int().min(0),
  reasoningTokens: z.int().min(0),
  /** US dollars, by the prices of the model at the time. */
  costUsd: z.number().min(0),
  durationMs: z.int().min(0),
  /** The language the turn read from the customer's messages; null when they told none. */
  language: z.enum(['ru', 'ky']).nullable(),
  tools: z.array(TestChatToolSchema),
  handoff: TestChatHandoffSchema.nullable(),
});
export type TestChatReport = z.infer<typeof TestChatReportSchema>;

/**
 * Response of `GET /api/test-chat/turns/:id`: the turn as it stands. `done` — `reply` and
 * `report`; `failed` — `error` (the code of the pass: `model_unavailable`, `budget`, `timeout`, …)
 * and the `report` of what was done before it failed, when a request was made; `shown` — the
 * offers shown after the turn, to send with the next one.
 */
export const TestChatTurnSchema = z.object({
  id: z.uuid(),
  status: z.enum(TEST_CHAT_TURN_STATUSES),
  reply: z.string().nullable(),
  error: z.string().nullable(),
  report: TestChatReportSchema.nullable(),
  shown: z.array(TestChatShownSchema),
  createdAt: z.iso.datetime({ offset: true }),
  finishedAt: z.iso.datetime({ offset: true }).nullable(),
});
export type TestChatTurn = z.infer<typeof TestChatTurnSchema>;

/** Response of `POST /api/test-chat/turns` (202): the turn is queued. */
export const TestChatStartedSchema = z.object({ id: z.uuid(), status: z.literal('queued') });
export type TestChatStarted = z.infer<typeof TestChatStartedSchema>;

/** `code` values of ApiError the test chat answers with. */
export const TestChatErrorCode = {
  /** 409: a turn of this administrator is still under way (younger than TEST_CHAT_WAIT_MS). */
  busy: 'TEST_CHAT_BUSY',
} as const;
```

Правка `packages/contracts/src/ai-usage.ts` и `packages/contracts/src/index.ts`:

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

edit('packages/contracts/src/ai-usage.ts', [
    (
        """/** The passes of one model on one day, and what they cost. */
export const UsageDaySchema = z.object({
  /** The day by Bishkek time, `YYYY-MM-DD`. */
  date: z.iso.date(),
  model: z.string(),
  runs: z.int().min(0),
  /** All the input""",
        """/**
 * Where a pass came from: a conversation of a customer (`chat`), or the test chat of the «AI»
 * section (`test_chat`, stage 6, part 5b: no conversation). The API's table has the same list (a
 * test checks the two agree).
 */
export const AI_RUN_SOURCES = ['chat', 'test_chat'] as const;
export type AiRunSource = (typeof AI_RUN_SOURCES)[number];

/** The passes of one model from one source on one day, and what they cost. */
export const UsageDaySchema = z.object({
  /** The day by Bishkek time, `YYYY-MM-DD`. */
  date: z.iso.date(),
  model: z.string(),
  /** None in an answer of a server from before stage 6, part 5b. */
  source: z.enum(AI_RUN_SOURCES).default('chat'),
  runs: z.int().min(0),
  /** All the input""",
    ),
    (
        """ * Response of `GET /api/usage`: newest day first, the models of a day in the order of their ids; the""",
        """ * Response of `GET /api/usage`: newest day first, the models of a day in the order of their ids,
 * the sources of a model in theirs (`chat` before `test_chat`); the""",
    ),
])
edit('packages/contracts/src/index.ts', [
    (
        "export * from './ai-models.js';\n",
        "export * from './ai-models.js';\nexport * from './ai-test-chat.js';\n",
    ),
])
print('contracts updated')
PY
```

Expected: `contracts updated`.

- [ ] **Step 5: Схема**

Правка `apps/api/src/db/schema.ts` (импорт типов контрактов, источник прохода, `ai_runs` без `NOT NULL` у диалога, таблица `ai_test_turns`, типы):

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

edit('apps/api/src/db/schema.ts', [
    (
        "import type { SearchQuery, SearchSupplierStatus } from '@amin/contracts';\n",
        """import type {
  SearchQuery,
  SearchSupplierStatus,
  TestChatReport,
  TestChatRequest,
  TestChatShown,
} from '@amin/contracts';
""",
    ),
    (
        """/**
 * `running` — the model is being asked; `replied` — its reply is queued; `superseded` — the
""",
        """/**
 * Where a pass came from: a conversation of a customer (`chat`), or the test chat of the «AI»
 * section (`test_chat`, stage 6, part 5b) — a pass without a conversation. `AI_RUN_SOURCES` of
 * @amin/contracts has the same list (a test checks).
 */
export const AI_RUN_SOURCES = ['chat', 'test_chat'] as const;
export type AiRunSource = (typeof AI_RUN_SOURCES)[number];

/**
 * `running` — the model is being asked; `replied` — its reply is queued; `superseded` — the
""",
    ),
    (
        """    turnId: uuid('turn_id').references(() => aiTurns.id, { onDelete: 'set null' }),
    conversationId: uuid('conversation_id')
      .notNull()
      .references(() => conversations.id, { onDelete: 'cascade' }),
""",
        """    turnId: uuid('turn_id').references(() => aiTurns.id, { onDelete: 'set null' }),
    /**
     * The conversation of the pass; empty for a pass of the test chat (`source` `test_chat`, stage
     * 6, part 5b): nothing of such a pass is a customer's.
     */
    conversationId: uuid('conversation_id').references(() => conversations.id, {
      onDelete: 'cascade',
    }),
""",
    ),
    (
        """    /** The reasoning effort of the requests (`reasoning.effort`). */
    effort: text('effort').notNull(),
""",
        """    /** The reasoning effort of the requests (`reasoning.effort`). */
    effort: text('effort').notNull(),
    /** Where the pass came from (AI_RUN_SOURCES): `test_chat` has no conversation. */
    source: text('source', { enum: AI_RUN_SOURCES }).notNull().default('chat'),
""",
    ),
    (
        """    check('ai_runs_finished_at_check', sql`(${t.status} = 'running') = (${t.finishedAt} is null)`),
  ],
);
""",
        """    check('ai_runs_finished_at_check', sql`(${t.status} = 'running') = (${t.finishedAt} is null)`),
    check('ai_runs_source_check', sql`${t.source} in ${sqlList(AI_RUN_SOURCES)}`),
    check(
      'ai_runs_source_conversation_check',
      sql`(${t.source} = 'test_chat') = (${t.conversationId} is null)`,
    ),
  ],
);
""",
    ),
    (
        """/**
 * The offers the AI showed a conversation, under short numbers of that conversation (`T1`, `T2`,
""",
        """/** The way of a turn of the test chat: TEST_CHAT_TURN_STATUSES of @amin/contracts (a test checks). */
export const TEST_CHAT_TURN_STATUSES = ['queued', 'running', 'done', 'failed'] as const;
export type TestChatTurnStatus = (typeof TEST_CHAT_TURN_STATUSES)[number];

/**
 * One turn of the test chat of the «AI» section (stage 6, part 5b): what the administrator sent (the
 * whole history of the test and the offers it was shown), then the reply, the report and the offers
 * shown after it, or the code of a failure. The pass of the turn is a row of `ai_runs` (`source`
 * `test_chat`), kept for good with its cost; this row holds the texts of the administrator's test
 * and goes in a day (the cleanup). `queued` → `running` (the worker took it) → `done` or `failed`.
 */
export const aiTestTurns = pgTable(
  'ai_test_turns',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    managerId: uuid('manager_id')
      .notNull()
      .references(() => managers.id, { onDelete: 'cascade' }),
    status: text('status', { enum: TEST_CHAT_TURN_STATUSES }).notNull().default('queued'),
    /** The history of the test and the offers it was shown, as the panel sent them. */
    request: jsonb('request').$type<TestChatRequest>().notNull(),
    /** The pass of the turn; empty until it started, or once the pass was removed. */
    aiRunId: uuid('ai_run_id').references(() => aiRuns.id, { onDelete: 'set null' }),
    reply: text('reply'),
    report: jsonb('report').$type<TestChatReport>(),
    /** Why it failed: the code of the pass (`model_unavailable`, `budget`), never a text. */
    error: text('error'),
    /** The offers shown after the turn, under their numbers: what the panel sends back next. */
    shown: jsonb('shown')
      .$type<TestChatShown[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    createdAt: createdAt(),
    /** When it ended; empty while it is queued or runs. */
    finishedAt: timestamp('finished_at', { withTimezone: true }),
  },
  (t) => [
    // The cleanup, oldest first.
    index('ai_test_turns_created_at_idx').on(t.createdAt),
    // The one unfinished turn of an administrator (a few rows at any time).
    index('ai_test_turns_pending_idx')
      .on(t.managerId)
      .where(sql`${t.status} in ('queued', 'running')`),
    check('ai_test_turns_status_check', sql`${t.status} in ${sqlList(TEST_CHAT_TURN_STATUSES)}`),
    check('ai_test_turns_error_check', sql`char_length(${t.error}) between 1 and 100`),
    check(
      'ai_test_turns_finished_at_check',
      sql`(${t.status} in ('queued', 'running')) = (${t.finishedAt} is null)`,
    ),
  ],
);

/**
 * The offers the AI showed a conversation, under short numbers of that conversation (`T1`, `T2`,
""",
    ),
    (
        "export type NewAiRun = typeof aiRuns.$inferInsert;\n",
        """export type NewAiRun = typeof aiRuns.$inferInsert;
export type AiTestTurn = typeof aiTestTurns.$inferSelect;
export type NewAiTestTurn = typeof aiTestTurns.$inferInsert;
""",
    ),
])
print('schema updated')
PY
```

Expected: `schema updated`.

- [ ] **Step 6: Миграция drizzle-kit, затем замена SQL**

Run: `pnpm --filter @amin/api db:generate --name test_chat`

Expected: код выхода 0; в конце вывода — `[✓] Your SQL migration file ➜ drizzle/0039_test_chat.sql 🚀`; `0039_snapshot.json` — с `prevId` снимка `0038`. drizzle-kit пишет те же изменения, что ниже, но без `IF NOT EXISTS`/`IF EXISTS` и с внешними ключами внутри `CREATE TABLE`.

Снимок `0039_snapshot.json` и `_journal.json` остаются как их написал drizzle-kit.

Замените содержимое `apps/api/drizzle/0039_test_chat.sql` целиком на:

```sql
-- drizzle-kit (`db:generate --name test_chat`) by schema.ts, then made safe to run again by hand
-- (stage 6, part 5b), as every migration after 0026: the table, the column and the indexes are made
-- only when missing, the checks are dropped when there and added again.
--
-- `ai_test_turns`: the turns of the test chat of the «AI» section — the administrator's history of
-- the test, the reply, the report and the offers shown; a day of life (the cleanup). The pass of
-- a turn is a row of `ai_runs` without a conversation (`source` = 'test_chat'): the cost counts
-- with the customers' passes, in the daily limit and the costs by day.
CREATE TABLE IF NOT EXISTS "ai_test_turns" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"manager_id" uuid NOT NULL,
	"status" text DEFAULT 'queued' NOT NULL,
	"request" jsonb NOT NULL,
	"ai_run_id" uuid,
	"reply" text,
	"report" jsonb,
	"error" text,
	"shown" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone,
	CONSTRAINT "ai_test_turns_manager_id_managers_id_fk" FOREIGN KEY ("manager_id") REFERENCES "public"."managers"("id") ON DELETE cascade ON UPDATE no action,
	CONSTRAINT "ai_test_turns_ai_run_id_ai_runs_id_fk" FOREIGN KEY ("ai_run_id") REFERENCES "public"."ai_runs"("id") ON DELETE set null ON UPDATE no action,
	CONSTRAINT "ai_test_turns_status_check" CHECK ("ai_test_turns"."status" in ('queued', 'running', 'done', 'failed')),
	CONSTRAINT "ai_test_turns_error_check" CHECK (char_length("ai_test_turns"."error") between 1 and 100),
	CONSTRAINT "ai_test_turns_finished_at_check" CHECK (("ai_test_turns"."status" in ('queued', 'running')) = ("ai_test_turns"."finished_at" is null))
);
--> statement-breakpoint
-- A pass of the test chat has no conversation.
ALTER TABLE "ai_runs" ALTER COLUMN "conversation_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "ai_runs" ADD COLUMN IF NOT EXISTS "source" text DEFAULT 'chat' NOT NULL;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ai_test_turns_created_at_idx" ON "ai_test_turns" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ai_test_turns_pending_idx" ON "ai_test_turns" USING btree ("manager_id") WHERE "ai_test_turns"."status" in ('queued', 'running');--> statement-breakpoint
ALTER TABLE "ai_runs" DROP CONSTRAINT IF EXISTS "ai_runs_source_check";--> statement-breakpoint
ALTER TABLE "ai_runs" ADD CONSTRAINT "ai_runs_source_check" CHECK ("ai_runs"."source" in ('chat', 'test_chat'));--> statement-breakpoint
ALTER TABLE "ai_runs" DROP CONSTRAINT IF EXISTS "ai_runs_source_conversation_check";--> statement-breakpoint
ALTER TABLE "ai_runs" ADD CONSTRAINT "ai_runs_source_conversation_check" CHECK (("ai_runs"."source" = 'test_chat') = ("ai_runs"."conversation_id" is null));
```

Если drizzle-kit назвал внешние ключи иначе (`…_fk`), оставьте имена drizzle-kit: снимок должен сходиться с SQL (`db:check` в шаге 9).

- [ ] **Step 7: Очередь, учёт прохода и чтения `ai_runs`**

Правка `apps/api/src/queue/queues.ts`, `apps/api/src/ai/ai-run-log.ts`, `apps/api/src/ai/ai-trace.ts`, `apps/api/src/ai/ai-usage.ts`, `apps/api/src/error-log/ai-failures.ts`, `apps/api/src/system/system-readings.ts`:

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

edit('apps/api/src/queue/queues.ts', [
    (
        """/**
 * `system.watch` (stage 6, part 2)""",
        """/**
 * `ai.test-turn` (stage 6, part 5b): one turn of the test chat of the «AI» section, in the worker
 * (the only role with the key of the model). The job carries the id of its row of `ai_test_turns`
 * and nothing else: the texts are in the row, and so is the outcome. No retry — a failure of the
 * turn is written into the row (the administrator sends the message again), a failure of the
 * database goes to the dead-letter queue with the id; five minutes at most (the turn stops itself
 * after four); a finished job goes in an hour.
 */
export const AI_TEST_TURN_QUEUE = 'ai.test-turn';
export interface AiTestTurnJob {
  /** `ai_test_turns.id`. */
  turnId: string;
}
export const aiTestTurnQueue = defineQueue<AiTestTurnJob>(AI_TEST_TURN_QUEUE, {
  retryLimit: 0,
  deleteAfterSeconds: 60 * 60,
});

/**
 * `system.watch` (stage 6, part 2)""",
    ),
    (
        """  aiReplyQueue,
  systemWatchQueue,
];""",
        """  aiReplyQueue,
  aiTestTurnQueue,
  systemWatchQueue,
];""",
    ),
])

edit('apps/api/src/ai/ai-run-log.ts', [
    (
        "import { aiRuns, type PromptKey } from '../db/schema.js';\n",
        "import { aiRuns, type AiRunSource, type PromptKey } from '../db/schema.js';\n",
    ),
    (
        """/** A pass that begins. */
export interface RunStart {
  turnId: string;
  conversationId: string;
  triggerMessageId: string | null;
  model: string;
  effort: string;
  promptVersions: Partial<Record<PromptKey, number>>;
}
""",
        """/**
 * A pass that begins: of a turn in a conversation, or — without either (null) — of the test chat of
 * the «AI» section (stage 6, part 5b; `source` `test_chat`).
 */
export interface RunStart {
  turnId: string | null;
  conversationId: string | null;
  triggerMessageId: string | null;
  model: string;
  effort: string;
  promptVersions: Partial<Record<PromptKey, number>>;
  /** Where the pass comes from; `chat` unless said. */
  source?: AiRunSource;
}
""",
    ),
    (
        """        promptVersions: run.promptVersions,
      })
      .returning({ id: aiRuns.id });""",
        """        promptVersions: run.promptVersions,
        source: run.source ?? 'chat',
      })
      .returning({ id: aiRuns.id });""",
    ),
])

edit('apps/api/src/ai/ai-trace.ts', [
    (
        "      if (replied === undefined) return undefined;\n",
        """      // A pass of the test chat (stage 6, part 5b) has no conversation and never a reply.
      if (replied === undefined || replied.conversationId === null) return undefined;
""",
    ),
])

edit('apps/api/src/ai/ai-usage.ts', [
    (
        """ * change it. The transcriptions of voice messages (stage 5, part 4: `media_runs`, by day, kind and
 * model) are apart, in `media`, and in the total and the limit with the passes.""",
        """ * change it. The passes of the test chat of the «AI» section (stage 6, part 5b: `source`
 * `test_chat`) are rows of their own, by source, in the total and the limit with the customers'.
 * The transcriptions of voice messages (stage 5, part 4: `media_runs`, by day, kind and
 * model) are apart, in `media`, and in the total and the limit with the passes.""",
    ),
    (
        """  /** The passes of the turns from `since` to `until`, by day and model. */
  #runs(since: Date, until: Date) {
    return this.db
      .select({
        date: runDay,
        model: aiRuns.model,
        runs: count(),""",
        """  /** The passes of the turns from `since` to `until`, by day, model and source. */
  #runs(since: Date, until: Date) {
    return this.db
      .select({
        date: runDay,
        model: aiRuns.model,
        source: aiRuns.source,
        runs: count(),""",
    ),
    (
        """      .groupBy(runDay, aiRuns.model)
      .orderBy(desc(runDay), asc(aiRuns.model));""",
        """      .groupBy(runDay, aiRuns.model, aiRuns.source)
      .orderBy(desc(runDay), asc(aiRuns.model), asc(aiRuns.source));""",
    ),
])

edit('apps/api/src/error-log/ai-failures.ts', [
    (
        """            WHERE r.status = 'failed'
""",
        """            WHERE r.status = 'failed' AND r.conversation_id IS NOT NULL
""",
    ),
    (
        """            WHERE t.status = 'error'
""",
        """            WHERE t.status = 'error' AND r.conversation_id IS NOT NULL
""",
    ),
    (
        """ * the passes of turns that failed (`ai_runs.status = 'failed'`, its code) and the calls of tools""",
        """ * the passes of turns that failed (`ai_runs.status = 'failed'`, its code; the passes of the test
 * chat — without a conversation, stage 6, part 5b — are not failures of the AI with customers) and the calls of tools""",
    ),
])

edit('apps/api/src/system/system-readings.ts', [
    (
        """          where ${aiRuns.createdAt} > ${window}::timestamptz and ${aiRuns.status} = 'failed'
""",
        """          where ${aiRuns.createdAt} > ${window}::timestamptz and ${aiRuns.status} = 'failed'
            and ${aiRuns.conversationId} is not null
""",
    ),
])
print('readers updated')
PY
```

Expected: `readers updated`.

Что здесь изменилось по смыслу: `ai_failing` (три сбоя за 15 минут) и «Ошибки → AI» считают только проходы с диалогом — сбои теста видны в самом тестовом чате; `openai_quota` и `openai_key` по-прежнему читают все проходы (отказ ключа в тесте — настоящий сигнал); «Расход» — строка на день, модель и источник; `AiRunLog.start` пишет источник (`chat` по умолчанию — `AiTurn` в диалогах не меняется).

- [ ] **Step 8: Прогнать тесты задачи**

Run: `pnpm vitest run packages/contracts/src/ai-test-chat.spec.ts apps/api/src/queue/test-chat-queue.spec.ts apps/api/test/test-chat-tables.int-spec.ts apps/api/test/migrate.int-spec.ts apps/api/test/schema.int-spec.ts apps/api/test/database.int-spec.ts apps/api/test/ops-tables.int-spec.ts apps/api/test/customer-name-tables.int-spec.ts apps/api/test/ai-usage-api.int-spec.ts apps/api/test/queue-schema.int-spec.ts apps/api/src/queue/queues.spec.ts && pnpm --filter @amin/api db:check`

Expected: все файлы проходят; `db:check` — `Everything's fine 🐶🔥`.

Вывод прогона: `Test Files  11 passed (11)`, `Tests  69 passed (69)`; `Everything's fine 🐶🔥`. drizzle-kit назвал внешние ключи так же, как в SQL выше (`ai_test_turns_manager_id_managers_id_fk`, `ai_test_turns_ai_run_id_ai_runs_id_fk`), но вынес их в отдельные `ALTER TABLE … ADD CONSTRAINT`; в замене они внутри `CREATE TABLE IF NOT EXISTS`, `db:check` сходится.

**Отступления прогона (задача 1):** (1) `test-chat-tables.int-spec.ts`: строка со статусом `odd` вставляется с `finished_at` (`turn('odd', true)`): без него ломается и `ai_test_turns_finished_at_check`, и Postgres называет её первой; (2) `schema.int-spec.ts` (TRUNCATE в `beforeEach`) и `migrate.int-spec.ts` (DROP TABLE в «lock timeout») — добавлена `ai_test_turns` (ссылается на `ai_runs` и `managers`): без этого падали все 11 тестов `schema.int-spec.ts` и один `migrate.int-spec.ts`; обе правки — в скрипте шага 2; (3) `prettier` перенёс длинный `refused({ messages: Array.from(…) })` в `ai-test-chat.spec.ts` — файл в плане записан заново.

- [ ] **Step 9: Прогнать все проверки**

Run: `pnpm check`

Expected: код 0.

Вывод прогона: `typecheck`, `lint`, `format:check`, `build` — код 0; `Test Files  363 passed (363)`, `Tests  3423 passed (3423)` (в общем прогоне `ai-knowledge-edit.spec.tsx` дважды упал по `Test timed out in 5000ms` под нагрузкой — отдельно `7 passed`, админку задача 1 не трогает).

- [ ] **Step 10: Коммит**

```bash
git add packages/contracts/src/ai-test-chat.ts packages/contracts/src/ai-test-chat.spec.ts packages/contracts/src/ai-usage.ts packages/contracts/src/index.ts apps/api/src/db/schema.ts apps/api/drizzle/0039_test_chat.sql apps/api/drizzle/meta/0039_snapshot.json apps/api/drizzle/meta/_journal.json apps/api/src/queue/queues.ts apps/api/src/queue/test-chat-queue.spec.ts apps/api/src/ai/ai-run-log.ts apps/api/src/ai/ai-trace.ts apps/api/src/ai/ai-usage.ts apps/api/src/error-log/ai-failures.ts apps/api/src/system/system-readings.ts apps/api/test/test-chat-tables.int-spec.ts apps/api/test/migrate.int-spec.ts apps/api/test/schema.int-spec.ts apps/api/test/database.int-spec.ts apps/api/test/ops-tables.int-spec.ts apps/api/test/customer-name-tables.int-spec.ts apps/api/test/ai-usage-api.int-spec.ts
git commit -m "feat(ai): the test chat — its contracts, ai_runs.source and ai_test_turns (migration 0039_test_chat), the queue ai.test-turn, the costs by source

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---
### Task 2: Ход тестового чата в worker — `TestChatWorld`, `TestChatRunLog`, отчёт, `TestChatRunner`, задача `ai.test-turn`, очистка

Worker берёт строку `ai_test_turns` (`queued` → `running`), собирает мир теста в памяти и запускает **тот же** `AiTurn` с **теми же** `AiTools`: модель worker (`MODEL_CLIENT`), настоящие `SearchService` (без `conversationId`), `SearchOptionsService`, `KnowledgeSearch`, `HotelDetails`, `PromptsStore`, `SettingsService`. Переписка — из запроса (голосовое — расшифровкой с пометкой `VOICE_MARKS.transcript`), показанные предложения — строки `offers` по id под номерами теста, `create_lead` — симуляция (заявки нет), `handoff_to_human` — как есть (он и так ничего не пишет). Проход — `ai_runs` с `source = 'test_chat'` и `tool_calls` (`TestChatRunLog`); перед ходом — дневной предел. Итог — ответ, отчёт (инструменты с краткими итогами, версии промптов, токены, стоимость, время, язык, «что сделал бы AI с диалогом») и новые `shown` в строке; сбой — код в `error` и отчёт о сделанном. `cleanup.run` удаляет строки старше суток.

**Files:**
- Create: `apps/api/src/ai/test-chat/test-chat-world.ts`, `apps/api/src/ai/test-chat/test-chat-run-log.ts`, `apps/api/src/ai/test-chat/test-chat-report.ts`, `apps/api/src/ai/test-chat/test-chat-report.spec.ts`, `apps/api/src/ai/test-chat/test-chat-retention.ts`, `apps/api/src/ai/test-chat/test-chat-runner.ts`, `apps/api/test/test-chat-runner.int-spec.ts`
- Modify (скриптом): `apps/api/src/ai/ai-turn.module.ts`, `apps/api/src/worker/worker.module.ts`, `apps/api/src/worker/cleanup.service.ts`, `apps/api/test/worker-queue.int-spec.ts` (отступление прогона)

**Interfaces:**
- Produces: `TestChatWorld.load(db, turnId, request, { prompts, now })` → `build`, `number`, `find`, `create`, `leadOf`, `shownState`; `TestChatRunLog` (`AiTurnRunLog`: `runId`, `started`, `calls`, `usage`, `steps`, `costUsd`); `toolSummary`, `toolView`, `handoffView`, `reportOf`; `removeOldTestChatTurns(db, now)`, `TEST_CHAT_RETENTION_HOURS = 24`; `TestChatRunner.run(turnId, signal?, now?)` → `{ outcome: 'done' | 'skipped' | 'failed:<code>' }`, `TEST_CHAT_DEADLINE_MS = 240_000`; `CleanupResult.testChatTurns`.

- [ ] **Step 1: Написать падающие тесты**

Создайте `apps/api/src/ai/test-chat/test-chat-report.spec.ts`:

```ts
import { TEST_CHAT_HANDOFF_TOPICS } from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import { HANDOFF_TOPICS } from '../../conversations/system-notes.js';
import { handoffView, reportOf, toolSummary, toolView } from './test-chat-report.js';

/** The report of a turn of the test chat (stage 6, part 5b): what the panel shows under a reply. */
describe('the report of the test chat', () => {
  it('sums up every tool by what it answered the model', () => {
    expect(
      toolSummary(
        'search_tours',
        {},
        {
          status: 'found',
          found: 3,
          partial: true,
          offers: [{ offer: 'T1' }, { offer: 'T2' }, { offer: 'T3' }],
        },
      ),
    ).toEqual({ status: 'found', found: 3, partial: true, offers: ['T1', 'T2', 'T3'] });
    expect(toolSummary('search_tours', {}, { status: 'nothing_found', found: 0 })).toEqual({
      status: 'nothing_found',
      found: 0,
      partial: false,
      offers: [],
    });
    expect(
      toolSummary(
        'get_search_options',
        {},
        { departures: ['Бишкек'], countries: ['Турция', 'Египет'], resorts: [], meals: ['AI'] },
      ),
    ).toEqual({ departures: 1, countries: 2, resorts: 0, meals: 1 });
    expect(
      toolSummary(
        'get_offer_details',
        { offer: 'T2' },
        { status: 'found', offer: 'T2', hotel: 'Hotel 2', hotel_description: 'На первой линии.' },
      ),
    ).toEqual({ offer: 'T2', hotel: 'Hotel 2', described: true });
    expect(
      toolSummary(
        'search_knowledge_base',
        { query: 'виза' },
        { status: 'found', articles: [{ title: 'Виза' }, { title: 'Паспорт' }] },
      ),
    ).toEqual({ status: 'found', titles: ['Виза', 'Паспорт'] });
    expect(toolSummary('search_knowledge_base', {}, { status: 'not_found', articles: [] })).toEqual(
      { status: 'not_found', titles: [] },
    );
    expect(
      toolSummary(
        'create_lead',
        { offer: 'T1', customer_name: 'Асан', accepted_price: null },
        { status: 'created', lead_status: 'new', price: '900 USD' },
      ),
    ).toEqual({ simulated: true, status: 'created', offer: 'T1', customerName: 'Асан' });
    expect(
      toolSummary(
        'create_lead',
        { offer: 'T1', customer_name: 'Асан', accepted_price: null },
        { status: 'price_changed', new_price: '963 USD' },
      ),
    ).toEqual({
      simulated: true,
      status: 'price_changed',
      offer: 'T1',
      customerName: 'Асан',
      newPrice: '963 USD',
    });
    expect(
      toolSummary(
        'handoff_to_human',
        { reason: 'complaint', summary: 'x' },
        { status: 'handed_over' },
      ),
    ).toEqual({ simulated: true, topic: 'complaint' });
    expect(toolSummary('get_offer_details', { offer: 'T9' }, { error: 'unknown_offer' })).toEqual({
      error: 'unknown_offer',
    });
    expect(
      toolSummary('search_tours', {}, { error: 'bad_request', field: 'check_in_to', message: 'x' }),
    ).toEqual({ error: 'bad_request', field: 'check_in_to' });
    expect(toolSummary('search_tours', {}, null)).toEqual({
      status: 'found',
      found: 0,
      partial: false,
      offers: [],
    });
    expect(toolSummary('unknown_tool', {}, {})).toEqual({});
  });

  it('shows a call as the panel reads it', () => {
    expect(
      toolView({
        aiRunId: 'run',
        step: 2,
        name: 'get_offer_details',
        input: { offer: 'T9' },
        output: { error: 'unknown_offer', message: 'x' },
        error: 'unknown_offer',
        durationMs: 12.6,
      }),
    ).toEqual({
      step: 2,
      name: 'get_offer_details',
      status: 'error',
      error: 'unknown_offer',
      durationMs: 13,
      summary: { error: 'unknown_offer' },
    });
  });

  it('tells what the AI would have done with the conversation, and names the same reasons as the API', () => {
    expect([...TEST_CHAT_HANDOFF_TOPICS]).toEqual([...HANDOFF_TOPICS]);
    const leads = new Map([['lead-1', { offer: 'T2', customerName: 'Асан' }]]);
    const leadOf = (id: string) => leads.get(id);

    expect(handoffView(null, leadOf)).toBeNull();
    expect(handoffView({ reason: 'lead', leadId: 'lead-1' }, leadOf)).toEqual({
      reason: 'lead',
      offer: 'T2',
      customerName: 'Асан',
      again: false,
    });
    expect(handoffView({ reason: 'lead', leadId: 'lead-1', again: true }, leadOf)).toEqual({
      reason: 'lead',
      offer: 'T2',
      customerName: 'Асан',
      again: true,
    });
    expect(handoffView({ reason: 'lead', leadId: 'nope' }, leadOf)).toBeNull();
    expect(
      handoffView(
        { reason: 'asked', topic: 'customer_asked', summary: 'Просит менеджера' },
        leadOf,
      ),
    ).toEqual({ reason: 'asked', topic: 'customer_asked', summary: 'Просит менеджера' });
    expect(handoffView({ reason: 'ai_failed' }, leadOf)).toBeNull();
  });

  it('builds the report from the record of the pass, the cost rounded to cents of cents', () => {
    const report = reportOf(
      {
        steps: 2,
        usage: {
          inputTokens: 5_200,
          cacheReadTokens: 4_000,
          cacheWriteTokens: 0,
          outputTokens: 140,
          reasoningTokens: 60,
        },
        costUsd: 0.000589999999,
        calls: [
          {
            aiRunId: 'run',
            step: 1,
            name: 'handoff_to_human',
            input: { reason: 'other', summary: 'x' },
            output: { status: 'handed_over' },
            durationMs: 1,
          },
        ],
      },
      {
        model: 'gpt-6-luna',
        effort: 'low',
        promptVersions: { 'system.role': 2 },
        durationMs: 4_199.6,
        language: 'ky',
        handoff: { reason: 'asked', topic: 'other', summary: 'x' },
      },
    );

    expect(report).toEqual({
      model: 'gpt-6-luna',
      effort: 'low',
      promptVersions: { 'system.role': 2 },
      steps: 2,
      inputTokens: 5_200,
      cacheReadTokens: 4_000,
      cacheWriteTokens: 0,
      outputTokens: 140,
      reasoningTokens: 60,
      costUsd: 0.00059,
      durationMs: 4_200,
      language: 'ky',
      tools: [
        {
          step: 1,
          name: 'handoff_to_human',
          status: 'ok',
          error: null,
          durationMs: 1,
          summary: { simulated: true, topic: 'other' },
        },
      ],
      handoff: { reason: 'asked', topic: 'other', summary: 'x' },
    });
  });
});
```

Создайте `apps/api/test/test-chat-runner.int-spec.ts`:

```ts
import { randomBytes } from 'node:crypto';
import { AI_MODELS, aiCostUsd, type TestChatRequest } from '@amin/contracts';
import type { TestingModule } from '@nestjs/testing';
import { asc, count, eq, getTableColumns, inArray } from 'drizzle-orm';
import type { ResponseInputItem } from 'openai/resources/responses/responses';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { AI_RULES, VOICE_MARKS } from '../src/ai/ai-context.js';
import { AiRunLog, usageOf } from '../src/ai/ai-run-log.js';
import { AiTurnModule } from '../src/ai/ai-turn.module.js';
import { AiUsage } from '../src/ai/ai-usage.js';
import { ModelError, type ModelRequest } from '../src/ai/model-client.js';
import { PromptsStore } from '../src/ai/prompts-store.js';
import {
  modelCall,
  modelText,
  ScriptedModelClient,
  scriptedUsage,
} from '../src/ai/scripted-model-client.js';
import { removeOldTestChatTurns } from '../src/ai/test-chat/test-chat-retention.js';
import { TestChatRunner } from '../src/ai/test-chat/test-chat-runner.js';
import { hashPassword } from '../src/auth/password.js';
import type { Db } from '../src/db/client.js';
import { DATABASE } from '../src/db/database.module.js';
import {
  aiRuns,
  aiTestTurns,
  leads,
  managers,
  messages,
  offers,
  suppliers,
  toolCalls,
} from '../src/db/schema.js';
import type { KnowledgeSearch } from '../src/knowledge/knowledge-search.js';
import { NO_HOTEL_DETAILS } from '../src/search/hotel-details.js';
import type { SearchOptionsService } from '../src/search/search-options.js';
import { type StoredOffer, toOfferSummary } from '../src/search/search-store.js';
import type { SearchOptions, SearchService } from '../src/search/search.service.js';
import type { SettingsService } from '../src/settings/settings.service.js';
import { LeadFixtures } from './support/lead-fixtures.js';
import {
  createWorkerTestModule,
  settingsStub,
  type TestSettings,
} from './support/worker-test-module.js';

const runId = randomBytes(3).toString('hex');
const PRIVACY_URL = 'https://example.test/privacy';
const LUNA = AI_MODELS[0];
const QUIET = { info: () => undefined, warn: () => undefined };
const SEARCH = {
  departure: null,
  country: 'Турция',
  resorts: [],
  check_in_from: '2027-03-01',
  check_in_to: '2027-03-03',
  nights_from: 7,
  nights_to: 7,
  adults: 2,
  children_ages: [],
  meals: [],
  stars: [],
  budget_max: null,
  budget_currency: null,
};

const customer = (text: string, voice = false) => ({ author: 'customer' as const, text, voice });
const ai = (text: string) => ({ author: 'ai' as const, text, voice: false });

/** What the last tool answered in the request (its output, parsed). */
const lastOutput = (request: ModelRequest): Record<string, unknown> => {
  const item = (request.input as ResponseInputItem[]).at(-1);
  if (item?.type !== 'function_call_output') throw new Error('no output of a tool');
  return JSON.parse(item.output as string) as Record<string, unknown>;
};

/**
 * A turn of the test chat end to end (stage 6, part 5b): the worker's own AiTurn and AiTools over
 * the world of the test, with the scripted model (no request reaches OpenAI), a search and a
 * knowledge base of the test's own (no supplier), and the real tables for the pass and the offers.
 */
describe('the turn of the test chat', () => {
  const model = new ScriptedModelClient();
  const settings: TestSettings = {};
  const searchCalls: SearchOptions[] = [];
  let knowledgeFinds = 0;
  let moduleRef: TestingModule;
  let db: Db;
  let fixtures: LeadFixtures;
  let runner: TestChatRunner;
  let managerId: string;
  let offerIds: string[];
  let shownOffers: StoredOffer[];
  const extraRunIds: string[] = [];

  const fakeSearch: Pick<SearchService, 'search'> = {
    search: (_query, options = {}) => {
      searchCalls.push(options);
      return Promise.resolve({
        kind: 'results',
        searchId: shownOffers[0]!.searchId,
        partial: false,
        cached: false,
        searchedAt: new Date().toISOString(),
        suppliers: [
          {
            supplier: 'kompas',
            name: 'Kompas',
            outcome: 'ok',
            requests: 1,
            offers: shownOffers.length,
            narrowed: false,
            error: null,
            busy: false,
            skipReason: null,
          },
        ],
        total: shownOffers.length,
        offers: shownOffers.map(toOfferSummary),
      });
    },
  };
  const fakeOptions: Pick<SearchOptionsService, 'options'> = {
    options: () =>
      Promise.resolve({
        departures: ['Бишкек'],
        countries: ['Турция'],
        resorts: ['Кемер'],
        meals: ['AI'],
        stars: [4, 5],
        unavailable: null,
      }),
  };
  const fakeKnowledge: Pick<KnowledgeSearch, 'find'> = {
    find: () => {
      knowledgeFinds += 1;
      return Promise.resolve({
        method: 'text',
        articles: [
          {
            id: 'a1',
            title: 'Виза в Турцию',
            content: 'Виза не нужна до 30 дней.',
            language: 'ru',
            updated: '2026-10-01',
          },
        ],
      });
    },
  };

  const turnWith = async (request: TestChatRequest): Promise<string> => {
    const [row] = await db
      .insert(aiTestTurns)
      .values({ managerId, request })
      .returning({ id: aiTestTurns.id });
    return row!.id;
  };
  const turnRow = async (id: string) =>
    (await db.select().from(aiTestTurns).where(eq(aiTestTurns.id, id)))[0]!;
  const shownTwo = () => [
    { number: 1, offerId: offerIds[0]! },
    { number: 2, offerId: offerIds[1]! },
  ];

  beforeAll(async () => {
    moduleRef = await createWorkerTestModule({
      imports: [AiTurnModule.forRoot({ modelClient: model })],
      settings,
    });
    db = moduleRef.get<Db>(DATABASE);
    const [manager] = await db
      .insert(managers)
      .values({
        email: `test-chat-${runId}@example.com`,
        name: 'Test chat',
        passwordHash: await hashPassword('irrelevant-password-1'),
        role: 'admin',
      })
      .returning({ id: managers.id });
    managerId = manager!.id;
    fixtures = new LeadFixtures(db, `test-chat-${runId}-`);
    const [kompas] = await db
      .select({ id: suppliers.id })
      .from(suppliers)
      .where(eq(suppliers.code, 'kompas'));
    offerIds = await fixtures.offers(kompas!.id, 2, 900);
    shownOffers = await db
      .select({ ...getTableColumns(offers), supplierCode: suppliers.code })
      .from(offers)
      .innerJoin(suppliers, eq(suppliers.id, offers.supplierId))
      .where(inArray(offers.id, offerIds))
      .orderBy(asc(offers.rank));
    runner = new TestChatRunner(
      db,
      fakeSearch,
      fakeOptions,
      settingsStub(settings),
      moduleRef.get(PromptsStore),
      fakeKnowledge,
      NO_HOTEL_DETAILS,
      model,
      moduleRef.get(AiRunLog),
      QUIET,
      PRIVACY_URL,
    );
  });

  const reset = () => {
    for (const key of Object.keys(settings)) delete settings[key as keyof TestSettings];
    Object.assign(settings, {
      'ai.dailyBudgetUsd': 100,
      'business.kgsRates': { USD: 87.5 },
    } satisfies TestSettings);
    model.script();
    searchCalls.length = 0;
    knowledgeFinds = 0;
  };
  beforeAll(reset);

  afterEach(async () => {
    reset();
    if (extraRunIds.length > 0) {
      await db.delete(aiRuns).where(inArray(aiRuns.id, extraRunIds));
      extraRunIds.length = 0;
    }
  });

  afterAll(async () => {
    const turns = await db
      .select({ runId: aiTestTurns.aiRunId })
      .from(aiTestTurns)
      .where(eq(aiTestTurns.managerId, managerId));
    const runIds = turns.map((turn) => turn.runId).filter((id) => id !== null);
    // The manager goes with the turns of the test; the passes stay for good — gone here only.
    await db.delete(managers).where(eq(managers.id, managerId));
    if (runIds.length > 0) await db.delete(aiRuns).where(inArray(aiRuns.id, runIds));
    await fixtures.clear();
    await moduleRef.close();
  });

  it('answers a first message with the greeting and the privacy link, records the pass as a test, and writes no message', async () => {
    const text = `Здравствуйте! Куда и когда хотите поехать? ${runId}`;
    const usage = scriptedUsage(5_200, 140, { cacheWrite: 4_800, reasoning: 60 });
    model.script(modelText(text, { usage }));
    const id = await turnWith({ messages: [customer('Здравствуйте, хочу тур')], shown: [] });

    expect(await runner.run(id)).toEqual({ outcome: 'done' });

    const row = await turnRow(id);
    expect(row.status).toBe('done');
    expect(row.reply).toBe(`${text}\n\nКак мы храним и используем ваши данные: ${PRIVACY_URL}`);
    expect(row.error).toBeNull();
    expect(row.finishedAt).not.toBeNull();
    expect(row.shown).toEqual([]);
    expect(row.report).toMatchObject({
      model: 'gpt-6-luna',
      effort: 'low',
      steps: 1,
      inputTokens: 5_200,
      cacheReadTokens: 0,
      cacheWriteTokens: 4_800,
      outputTokens: 140,
      reasoningTokens: 60,
      costUsd: aiCostUsd(LUNA, usageOf(usage)),
      language: 'ru',
      tools: [],
      handoff: null,
    });
    expect(row.report?.promptVersions).toMatchObject({
      'system.role': expect.any(Number) as number,
      'service.greeting': expect.any(Number) as number,
    });
    expect(row.report?.durationMs).toBeGreaterThanOrEqual(0);
    const [run] = await db.select().from(aiRuns).where(eq(aiRuns.id, row.aiRunId!));
    expect(run).toMatchObject({
      source: 'test_chat',
      conversationId: null,
      turnId: null,
      triggerMessageId: null,
      status: 'replied',
      steps: 1,
      inputTokens: 5_200,
      costUsd: aiCostUsd(LUNA, usageOf(usage)),
    });
    expect(run!.finishedAt).not.toBeNull();
    // The same request as a customer's turn: the instructions, the tools, the history as data.
    const [request] = model.requests;
    expect(request!.instructions).toContain(AI_RULES);
    expect((request!.tools ?? []).map((tool) => (tool as { name: string }).name)).toEqual([
      'get_search_options',
      'search_tours',
      'get_offer_details',
      'search_knowledge_base',
      'create_lead',
      'handoff_to_human',
    ]);
    expect(request).toMatchObject({ model: 'gpt-6-luna', store: false, tool_choice: 'auto' });
    const input = request!.input as { role: string; content: string }[];
    expect(input[0]).toEqual({ role: 'user', content: 'Здравствуйте, хочу тур' });
    expect(input.at(-1)!.role).toBe('developer');
    expect(input.at(-1)!.content).toContain('известен из WhatsApp');
    // Nothing of the test is a message of a customer.
    const stored = await db
      .select({ n: count() })
      .from(messages)
      .where(eq(messages.text, row.reply!));
    expect(stored[0]!.n).toBe(0);
  });

  it('reads the history as it was sent, a voice message as its transcript, and greets no more after a reply', async () => {
    model.script(modelText('Понял вас.'));
    const id = await turnWith({
      messages: [
        customer('Привет'),
        ai('Здравствуйте! Куда хотите?'),
        customer('В Турцию на неделю', true),
      ],
      shown: [],
    });

    await runner.run(id);

    const input = model.requests[0]!.input as { role: string; content: string }[];
    expect(input.slice(0, 3)).toEqual([
      { role: 'user', content: 'Привет' },
      { role: 'assistant', content: 'Здравствуйте! Куда хотите?' },
      { role: 'user', content: `${VOICE_MARKS.transcript} В Турцию на неделю` },
    ]);
    expect((await turnRow(id)).reply).toBe('Понял вас.');
    expect((await turnRow(id)).report?.promptVersions).not.toHaveProperty('service.greeting');
  });

  it('searches for real without a conversation, numbers the offers for the test and gives them back with the reply', async () => {
    model.script(modelCall('search_tours', SEARCH), (request) =>
      modelText(`Нашёл ${String(lastOutput(request)['found'])}: T1 и T2`),
    );
    const id = await turnWith({
      messages: [customer('Турция, 2 взрослых, 7 ночей, в начале марта')],
      shown: [],
    });

    await runner.run(id);

    const row = await turnRow(id);
    expect(row.status).toBe('done');
    // The first reply of a test links the privacy policy, as a customer's first reply.
    expect(row.reply).toBe(
      `Нашёл 2: T1 и T2\n\nКак мы храним и используем ваши данные: ${PRIVACY_URL}`,
    );
    expect(row.shown).toEqual(shownTwo());
    expect(searchCalls).toEqual([{ pageSize: 8 }]);
    expect(row.report?.steps).toBe(2);
    expect(row.report?.tools).toEqual([
      {
        step: 1,
        name: 'search_tours',
        status: 'ok',
        error: null,
        durationMs: expect.any(Number) as number,
        summary: { status: 'found', found: 2, partial: false, offers: ['T1', 'T2'] },
      },
    ]);
    const calls = await db.select().from(toolCalls).where(eq(toolCalls.aiRunId, row.aiRunId!));
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({ step: 1, name: 'search_tours', status: 'ok', error: null });
    const [first] = lastOutput(model.requests[1]!)['offers'] as { offer: string; hotel: string }[];
    expect(first).toMatchObject({ offer: 'T1', hotel: 'Hotel 1' });
  });

  it('tells the details of an offer shown earlier in the test by its number, and refuses a number it never showed', async () => {
    model.script(
      modelCall('get_offer_details', { offer: 'T2' }),
      modelCall('get_offer_details', { offer: 'T9' }),
      modelText('T2 — Hotel 2.'),
    );
    const id = await turnWith({
      messages: [customer('Турция'), ai('T1, T2'), customer('Расскажи про T2')],
      shown: shownTwo(),
    });

    await runner.run(id);

    const row = await turnRow(id);
    expect(row.shown).toEqual(shownTwo());
    expect(lastOutput(model.requests[1]!)).toMatchObject({
      status: 'found',
      offer: 'T2',
      hotel: 'Hotel 2',
      price: '901 USD',
    });
    expect(lastOutput(model.requests[2]!)).toMatchObject({ error: 'unknown_offer' });
    expect(row.report?.tools).toMatchObject([
      {
        name: 'get_offer_details',
        status: 'ok',
        summary: { offer: 'T2', hotel: 'Hotel 2', described: false },
      },
      { name: 'get_offer_details', status: 'error', error: 'unknown_offer' },
    ]);
    const input = model.requests[0]!.input as { role: string; content: string }[];
    expect(input.at(-1)!.content).toContain('T2 — Hotel 2');
  });

  it('makes no lead: create_lead is simulated, and the report says the AI would hand over', async () => {
    model.script(
      modelCall('create_lead', { offer: 'T1', customer_name: 'Асан Асанов', accepted_price: null }),
      modelText('Заявка оформлена, менеджер ответит.'),
    );
    const id = await turnWith({
      messages: [customer('Турция'), ai('T1, T2'), customer('Беру T1, Асан Асанов')],
      shown: shownTwo(),
    });

    await runner.run(id);

    const row = await turnRow(id);
    expect(row.status).toBe('done');
    expect(row.report?.handoff).toEqual({
      reason: 'lead',
      offer: 'T1',
      customerName: 'Асан Асанов',
      again: false,
    });
    expect(row.report?.tools[0]).toMatchObject({
      name: 'create_lead',
      status: 'ok',
      summary: { simulated: true, status: 'created', offer: 'T1', customerName: 'Асан Асанов' },
    });
    expect(lastOutput(model.requests[1]!)).toMatchObject({
      status: 'created',
      lead_status: 'new',
      price: '900 USD',
      confirmed: true,
    });
    const made = await db
      .select({ n: count() })
      .from(leads)
      .where(inArray(leads.offerId, offerIds));
    expect(made[0]!.n).toBe(0);
  });

  it('hands over nowhere: handoff_to_human only shows what the AI would do', async () => {
    model.script(
      modelCall('handoff_to_human', {
        reason: 'customer_asked',
        summary: 'Клиент просит менеджера',
      }),
      modelText('Менеджер скоро ответит.'),
    );
    const id = await turnWith({ messages: [customer('Позовите менеджера')], shown: [] });

    await runner.run(id);

    const row = await turnRow(id);
    expect(row.status).toBe('done');
    expect(row.report?.handoff).toEqual({
      reason: 'asked',
      topic: 'customer_asked',
      summary: 'Клиент просит менеджера',
    });
    expect(row.report?.tools[0]).toMatchObject({
      name: 'handoff_to_human',
      summary: { simulated: true, topic: 'customer_asked' },
    });
  });

  it('asks the knowledge base for real and names the articles found', async () => {
    model.script(
      modelCall('search_knowledge_base', { query: 'виза Турция' }),
      modelText('Виза не нужна.'),
    );
    const id = await turnWith({ messages: [customer('Нужна ли виза в Турцию?')], shown: [] });

    await runner.run(id);

    expect(knowledgeFinds).toBe(1);
    expect((await turnRow(id)).report?.tools[0]).toMatchObject({
      name: 'search_knowledge_base',
      status: 'ok',
      summary: { status: 'found', titles: ['Виза в Турцию'] },
    });
  });

  it('records a failure of the model with its code, as a pass of the test', async () => {
    model.script(new ModelError('unavailable'));
    const id = await turnWith({ messages: [customer('Привет')], shown: [] });

    expect(await runner.run(id)).toEqual({ outcome: 'failed:model_unavailable' });

    const row = await turnRow(id);
    expect(row.status).toBe('failed');
    expect(row.error).toBe('model_unavailable');
    expect(row.reply).toBeNull();
    expect(row.finishedAt).not.toBeNull();
    expect(row.report).toMatchObject({ steps: 0, costUsd: 0, tools: [], handoff: null });
    const [run] = await db.select().from(aiRuns).where(eq(aiRuns.id, row.aiRunId!));
    expect(run).toMatchObject({
      source: 'test_chat',
      status: 'failed',
      error: 'model_unavailable',
    });
  });

  it('does not start when the daily limit is spent, and asks the model nothing', async () => {
    settings['ai.dailyBudgetUsd'] = 1;
    const [spent] = await db
      .insert(aiRuns)
      .values({
        conversationId: null,
        source: 'test_chat',
        model: 'gpt-6-luna',
        effort: 'low',
        status: 'failed',
        error: 'budget_fixture',
        costUsd: 1.5,
        durationMs: 1,
        finishedAt: new Date(),
      })
      .returning({ id: aiRuns.id });
    extraRunIds.push(spent!.id);
    const id = await turnWith({ messages: [customer('Привет')], shown: [] });

    expect(await runner.run(id)).toEqual({ outcome: 'failed:budget' });

    const row = await turnRow(id);
    expect(row.status).toBe('failed');
    expect(row.error).toBe('budget');
    expect(row.report).toBeNull();
    expect(row.aiRunId).toBeNull();
    expect(model.requests).toHaveLength(0);
  });

  it('skips a turn that is not queued', async () => {
    const id = await turnWith({ messages: [customer('Привет')], shown: [] });
    await db
      .update(aiTestTurns)
      .set({ status: 'done', finishedAt: new Date() })
      .where(eq(aiTestTurns.id, id));

    expect(await runner.run(id)).toEqual({ outcome: 'skipped' });
    expect(model.requests).toHaveLength(0);
  });

  it('removes the turns of the test older than a day (the cleanup) and keeps the rest', async () => {
    const old = await turnWith({ messages: [customer('Старое')], shown: [] });
    await db
      .update(aiTestTurns)
      .set({ createdAt: new Date(Date.now() - 25 * 3_600_000) })
      .where(eq(aiTestTurns.id, old));
    const fresh = await turnWith({ messages: [customer('Новое')], shown: [] });

    expect(await removeOldTestChatTurns(db, new Date())).toBeGreaterThanOrEqual(1);

    expect(await db.select().from(aiTestTurns).where(eq(aiTestTurns.id, old))).toEqual([]);
    expect(await db.select().from(aiTestTurns).where(eq(aiTestTurns.id, fresh))).toHaveLength(1);
  });

  it('counts the passes of the test apart in the costs by day, and in the total', async () => {
    const usage = new AiUsage(db, settingsStub(settings) as unknown as SettingsService);
    const at = new Date('2098-06-01T10:00:00Z');
    const conversation = await fixtures.conversation();
    const rows = await db
      .insert(aiRuns)
      .values([
        {
          conversationId: conversation.id,
          model: 'gpt-6-luna',
          effort: 'low',
          status: 'replied',
          costUsd: 0.001,
          createdAt: at,
          finishedAt: at,
          durationMs: 1,
        },
        {
          conversationId: null,
          source: 'test_chat',
          model: 'gpt-6-luna',
          effort: 'low',
          status: 'replied',
          costUsd: 0.002,
          createdAt: at,
          finishedAt: at,
          durationMs: 1,
        },
      ])
      .returning({ id: aiRuns.id });
    extraRunIds.push(...rows.map((row) => row.id));

    const report = await usage.byDay({ from: '2098-06-01', to: '2098-06-01' });

    expect(report.days).toEqual([
      expect.objectContaining({
        date: '2098-06-01',
        model: 'gpt-6-luna',
        source: 'chat',
        runs: 1,
        costUsd: 0.001,
      }),
      expect.objectContaining({
        date: '2098-06-01',
        model: 'gpt-6-luna',
        source: 'test_chat',
        runs: 1,
        costUsd: 0.002,
      }),
    ]);
    expect(report.totalUsd).toBe(0.003);
  });
});
```

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `pnpm vitest run apps/api/src/ai/test-chat/test-chat-report.spec.ts apps/api/test/test-chat-runner.int-spec.ts`

Expected: FAIL — оба файла не собираются: нет `./test-chat-report.js`, `../src/ai/test-chat/test-chat-runner.js`, `../src/ai/test-chat/test-chat-retention.js`.

Вывод прогона: `Test Files  2 failed (2)`, `Tests  no tests` — `Cannot find module './test-chat-report.js'`, `Cannot find module '../src/ai/test-chat/test-chat-retention.js'`.

- [ ] **Step 3: Мир теста**

Создайте `apps/api/src/ai/test-chat/test-chat-world.ts`:

```ts
import { randomUUID } from 'node:crypto';
import type { TestChatRequest, TestChatShown } from '@amin/contracts';
import { eq, getTableColumns, inArray } from 'drizzle-orm';
import type { Db } from '../../db/client.js';
import { offers, suppliers } from '../../db/schema.js';
import type { StoredOffer } from '../../search/search-store.js';
import {
  type AiContext,
  assembleContext,
  type HistoryMessage,
  SHOWN_OFFERS_IN_CONTEXT,
} from '../ai-context.js';
import type { AiLeadOutcome, AiLeadRequest } from '../ai-leads.js';
import { offerLabel, offerNumberOf, type ShownOffer } from '../conversation-offers.js';
import type { ActivePrompts } from '../prompts-store.js';

/*
 * The world of a turn of the test chat (stage 6, part 5b), after the world of `ai-eval`
 * (eval-world.ts): the conversation — the history the administrator sent — and the offers it was
 * shown, in memory; the offers themselves are the real rows of `offers` (the search is the real
 * one), a lead is only «made». The turn and its tools are the worker's own (AiTurn, AiTools),
 * given this instead of the conversation's tables: nothing of a customer is read or written.
 */

/** A lead the test «made»: what the report says of it. */
export interface SimulatedLead {
  /** The number of the offer in the test (`T2`). */
  offer: string;
  customerName: string;
}

export interface TestChatWorldOptions {
  /** The active prompts: the same the AI answers customers with. */
  prompts: { active(): Promise<ActivePrompts> };
  now: () => Date;
}

/** The offers by their ids, with their suppliers' codes; those gone (30 days) are left out. */
async function readOffers(db: Db, ids: readonly string[]): Promise<StoredOffer[]> {
  if (ids.length === 0) return [];
  return db
    .select({ ...getTableColumns(offers), supplierCode: suppliers.code })
    .from(offers)
    .innerJoin(suppliers, eq(suppliers.id, offers.supplierId))
    .where(inArray(offers.id, [...ids]));
}

/**
 * The services a turn and its tools use, over the test: AiContextBuilder (`build`),
 * ConversationOffers (`number`, `find`) and AiLeads (`create`). The "conversation" is the turn's
 * id. The history comes from the request, a message a second apart, a voice message with its
 * transcript ready; the greeting goes while the history has no reply of the AI; the phone is
 * "known" (the AI never asks a customer of WhatsApp for it). `create` makes no lead: `created` at
 * the price of the search, the recheck of the supplier is not made (`same`); the same offer asked
 * again in the turn — `exists`.
 */
export class TestChatWorld {
  readonly #history: HistoryMessage[];
  readonly #shown = new Map<number, ShownOffer>();
  readonly #leads = new Map<string, SimulatedLead & { offerId: string }>();

  private constructor(
    private readonly db: Db,
    readonly turnId: string,
    request: TestChatRequest,
    shown: readonly ShownOffer[],
    private readonly options: TestChatWorldOptions,
  ) {
    for (const offer of [...shown].sort((a, b) => a.number - b.number)) {
      this.#shown.set(offer.number, offer);
    }
    const start = options.now().getTime() - request.messages.length * 1_000;
    this.#history = request.messages.map((message, index): HistoryMessage => {
      const voice = message.author === 'customer' && message.voice;
      return {
        id: randomUUID(),
        author: message.author,
        type: voice ? 'audio' : 'text',
        text: voice ? null : message.text,
        occurredAt: new Date(start + index * 1_000),
        editedAt: null,
        ...(voice
          ? { voice: { file: 'stored', extract: 'done', text: message.text, error: null } }
          : {}),
      };
    });
  }

  /** The world of the turn `turnId` over `request`: its offers shown are read from the table. */
  static async load(
    db: Db,
    turnId: string,
    request: TestChatRequest,
    options: TestChatWorldOptions,
  ): Promise<TestChatWorld> {
    const rows = await readOffers(
      db,
      request.shown.map((shown) => shown.offerId),
    );
    const byId = new Map(rows.map((row) => [row.id, row]));
    const shown = request.shown.flatMap((item): ShownOffer[] => {
      const offer = byId.get(item.offerId);
      return offer === undefined ? [] : [{ ...offer, number: item.number }];
    });
    return new TestChatWorld(db, turnId, request, shown, options);
  }

  /** The context of the turn (AiContextBuilder.build); undefined for another "conversation". */
  async build(
    conversationId: string,
    options: { historyMessages: number; now?: Date },
  ): Promise<AiContext | undefined> {
    if (conversationId !== this.turnId) return undefined;
    const prompts = await this.options.prompts.active();
    return assembleContext({
      conversationId,
      customerId: this.turnId,
      phoneKnown: true,
      language: null,
      consentAt: null,
      aiReplied: this.#history.some((message) => message.author === 'ai'),
      history: this.#history.slice(-options.historyMessages).reverse(),
      prompts,
      offers: this.#latest(SHOWN_OFFERS_IN_CONTEXT),
      now: options.now ?? this.options.now(),
    });
  }

  /** The numbers of `offerIds` in the test, giving the next ones to those shown for the first time. */
  async number(_conversationId: string, offerIds: readonly string[]): Promise<Map<string, number>> {
    const numbers = new Map<string, number>();
    for (const [number, offer] of this.#shown) numbers.set(offer.id, number);
    const fresh = [...new Set(offerIds)].filter((id) => !numbers.has(id));
    if (fresh.length === 0) return numbers;
    const rows = await readOffers(this.db, fresh);
    const byId = new Map(rows.map((row) => [row.id, row]));
    let next = Math.max(0, ...this.#shown.keys()) + 1;
    for (const id of fresh) {
      const offer = byId.get(id);
      if (offer === undefined) continue;
      this.#shown.set(next, { ...offer, number: next });
      numbers.set(id, next);
      next += 1;
    }
    return numbers;
  }

  /** The offer of the test under `label`; undefined for a label it was never shown. */
  find(_conversationId: string, label: string): Promise<ShownOffer | undefined> {
    return Promise.resolve(this.#find(label));
  }

  /** A lead «made» on an offer of the test (AiLeads.create): nothing is written anywhere. */
  create(request: AiLeadRequest): Promise<AiLeadOutcome> {
    const offer = this.#find(request.offer);
    if (offer === undefined) return Promise.resolve({ kind: 'unknown_offer' });
    const made = {
      status: 'new' as const,
      recheck: 'same' as const,
      price: offer.price,
      currency: offer.currency,
      priceKgs: offer.priceKgs,
    };
    for (const [leadId, lead] of this.#leads) {
      if (lead.offerId === offer.id) return Promise.resolve({ kind: 'exists', leadId, ...made });
    }
    const leadId = randomUUID();
    this.#leads.set(leadId, {
      offerId: offer.id,
      offer: offerLabel(offer.number),
      customerName: request.customerName,
    });
    return Promise.resolve({ kind: 'created', leadId, ...made });
  }

  /** The lead the test «made» under `leadId`; undefined for another. */
  leadOf(leadId: string): SimulatedLead | undefined {
    const lead = this.#leads.get(leadId);
    return lead === undefined ? undefined : { offer: lead.offer, customerName: lead.customerName };
  }

  /** The offers shown so far, under their numbers: what the panel sends back with the next turn. */
  shownState(): TestChatShown[] {
    return [...this.#shown.values()].map((offer) => ({ number: offer.number, offerId: offer.id }));
  }

  #find(label: string): ShownOffer | undefined {
    const number = offerNumberOf(label);
    return number === undefined ? undefined : this.#shown.get(number);
  }

  /** The last `limit` offers shown, by number. */
  #latest(limit: number): ShownOffer[] {
    return [...this.#shown.values()].slice(-limit);
  }
}
```

- [ ] **Step 4: Учёт прохода теста**

Создайте `apps/api/src/ai/test-chat/test-chat-run-log.ts`:

```ts
import type { AiModel } from '@amin/contracts';
import type { ResponseUsage } from 'openai/resources/responses/responses';
import type { Db } from '../../db/client.js';
import { toolCalls } from '../../db/schema.js';
import type { AiRunLog, RunStart, RunUsage, ToolCallRecord } from '../ai-run-log.js';
import type { AiTurnRunLog } from '../ai-turn.js';
import { spentSince } from '../daily-spend.js';

/** The longest error code `tool_calls` keeps (its check). */
const TOOL_ERROR_MAX = 200;

/**
 * The record of a pass of the test chat (stage 6, part 5b): the pass goes into `ai_runs` as any
 * other, but with `source` `test_chat` and no turn or conversation (AiRunLog, the same statements);
 * its calls of tools into `tool_calls` directly (AiRunLog.addToolCall reads the customer of the
 * pass — the test has none). What was recorded is kept here too, for the report of the turn:
 * the requests, the tokens, the cost and every call. The daily limit is the platform's
 * (`spentSince`): a turn of the test spends it like a customer's.
 */
export class TestChatRunLog implements AiTurnRunLog {
  /** The pass (`ai_runs`), once started. */
  runId: string | undefined;
  /** What the pass was started with: the model, the effort and the versions of the prompts. */
  started: RunStart | undefined;
  readonly calls: ToolCallRecord[] = [];
  readonly usage: RunUsage = {
    inputTokens: 0,
    cacheReadTokens: 0,
    cacheWriteTokens: 0,
    outputTokens: 0,
    reasoningTokens: 0,
  };
  /** Requests to the model. */
  steps = 0;
  costUsd = 0;

  constructor(
    private readonly db: Db,
    private readonly runs: Pick<AiRunLog, 'start' | 'addResponse' | 'replied' | 'fail'>,
  ) {}

  async start(run: RunStart): Promise<string> {
    this.started = run;
    this.runId = await this.runs.start({
      ...run,
      turnId: null,
      conversationId: null,
      // The messages of the test are not rows of `messages` (their ids are made in memory).
      triggerMessageId: null,
      source: 'test_chat',
    });
    return this.runId;
  }

  spentSince(since: Date): Promise<number> {
    return spentSince(this.db, since);
  }

  async addResponse(
    runId: string,
    model: AiModel,
    usage: ResponseUsage | undefined,
  ): Promise<RunUsage & { costUsd: number }> {
    const counted = await this.runs.addResponse(runId, model, usage);
    this.steps += 1;
    this.usage.inputTokens += counted.inputTokens;
    this.usage.cacheReadTokens += counted.cacheReadTokens;
    this.usage.cacheWriteTokens += counted.cacheWriteTokens;
    this.usage.outputTokens += counted.outputTokens;
    this.usage.reasoningTokens += counted.reasoningTokens;
    this.costUsd += counted.costUsd;
    return counted;
  }

  async addToolCall(call: ToolCallRecord): Promise<void> {
    this.calls.push(call);
    await this.db.insert(toolCalls).values({
      aiRunId: call.aiRunId,
      step: call.step,
      name: call.name,
      input: call.input,
      output: call.output,
      status: call.error === undefined ? 'ok' : 'error',
      error: call.error === undefined ? null : call.error.slice(0, TOOL_ERROR_MAX),
      durationMs: Math.max(0, Math.round(call.durationMs)),
    });
  }

  replied(runId: string, durationMs: number): Promise<void> {
    return this.runs.replied(runId, durationMs);
  }

  fail(
    runId: string,
    status: 'failed' | 'interrupted',
    error: string | null,
    durationMs: number,
  ): Promise<void> {
    return this.runs.fail(runId, status, error, durationMs);
  }
}
```

- [ ] **Step 5: Отчёт**

Создайте `apps/api/src/ai/test-chat/test-chat-report.ts`:

```ts
import type { TestChatHandoff, TestChatReport, TestChatTool } from '@amin/contracts';
import type { AiHandoff } from '../../conversations/system-notes.js';
import type { CustomerLanguage } from '../ai-context.js';
import type { RunUsage, ToolCallRecord } from '../ai-run-log.js';
import type { SimulatedLead } from './test-chat-world.js';

/*
 * The report of a turn of the test chat (stage 6, part 5b): what the panel shows under a reply —
 * every call of a tool in short (by what it answered the model, never the answer itself), what the
 * AI would have done with the conversation, the versions of the prompts, the tokens, the cost and
 * the time. Numbers, codes, the numbers of the offers, the titles of the articles found and the
 * name the administrator gave for the lead: nothing of a supplier as it is.
 */

const text = (value: unknown): string | undefined =>
  typeof value === 'string' ? value : undefined;
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
const field = (item: unknown, name: string): unknown =>
  typeof item === 'object' && item !== null ? (item as Record<string, unknown>)[name] : undefined;
const texts = (items: unknown[], name: string): string[] =>
  items.map((item) => text(field(item, name))).filter((value) => value !== undefined);

/** What a call of `name` did, in short: its `summary` of TestChatToolSchema. */
export function toolSummary(
  name: string,
  input: Record<string, unknown>,
  output: Record<string, unknown> | null,
): Record<string, unknown> {
  const out = output ?? {};
  const error = text(out['error']);
  if (error !== undefined) {
    const where = text(out['field']);
    return { error, ...(where === undefined ? {} : { field: where }) };
  }
  switch (name) {
    case 'search_tours':
      return {
        status: text(out['status']) ?? 'found',
        found: typeof out['found'] === 'number' ? out['found'] : 0,
        partial: out['partial'] === true,
        offers: texts(list(out['offers']), 'offer'),
      };
    case 'get_search_options':
      return {
        departures: list(out['departures']).length,
        countries: list(out['countries']).length,
        resorts: list(out['resorts']).length,
        meals: list(out['meals']).length,
      };
    case 'get_offer_details':
      return {
        offer: text(out['offer']) ?? text(input['offer']) ?? '',
        hotel: text(out['hotel']) ?? '',
        described: typeof out['hotel_description'] === 'string',
      };
    case 'search_knowledge_base':
      return {
        status: text(out['status']) ?? 'not_found',
        titles: texts(list(out['articles']), 'title'),
      };
    case 'create_lead': {
      const newPrice = text(out['new_price']);
      return {
        simulated: true,
        status: text(out['status']) ?? '',
        offer: text(input['offer']) ?? '',
        customerName: text(input['customer_name']) ?? '',
        ...(newPrice === undefined ? {} : { newPrice }),
      };
    }
    case 'handoff_to_human':
      return { simulated: true, topic: text(input['reason']) ?? '' };
    default:
      return {};
  }
}

/** A call of a tool as the panel reads it. */
export function toolView(call: ToolCallRecord): TestChatTool {
  return {
    step: call.step,
    name: call.name,
    status: call.error === undefined ? 'ok' : 'error',
    error: call.error ?? null,
    durationMs: Math.max(0, Math.round(call.durationMs)),
    summary: toolSummary(call.name, call.input, call.output),
  };
}

/** What the AI would have done with the conversation after its reply; null — nothing. */
export function handoffView(
  handoff: AiHandoff | null,
  leadOf: (leadId: string) => SimulatedLead | undefined,
): TestChatHandoff | null {
  if (handoff === null) return null;
  if (handoff.reason === 'lead') {
    const lead = leadOf(handoff.leadId);
    return lead === undefined
      ? null
      : {
          reason: 'lead',
          offer: lead.offer,
          customerName: lead.customerName,
          again: handoff.again === true,
        };
  }
  if (handoff.reason === 'asked') {
    return { reason: 'asked', topic: handoff.topic, summary: handoff.summary };
  }
  return null;
}

/** What the record of the pass gives the report. */
export interface ReportedRun {
  steps: number;
  usage: RunUsage;
  costUsd: number;
  calls: readonly ToolCallRecord[];
}

/** What the turn itself gives the report. */
export interface ReportSource {
  model: string;
  effort: string;
  promptVersions: Partial<Record<string, number>>;
  durationMs: number;
  language: CustomerLanguage | null;
  handoff: TestChatHandoff | null;
}

/** The report of the turn: the record of its pass and what the turn told of itself. */
export function reportOf(run: ReportedRun, source: ReportSource): TestChatReport {
  const promptVersions: Record<string, number> = {};
  for (const [key, version] of Object.entries(source.promptVersions)) {
    if (version !== undefined) promptVersions[key] = version;
  }
  return {
    model: source.model,
    effort: source.effort,
    promptVersions,
    steps: run.steps,
    inputTokens: run.usage.inputTokens,
    cacheReadTokens: run.usage.cacheReadTokens,
    cacheWriteTokens: run.usage.cacheWriteTokens,
    outputTokens: run.usage.outputTokens,
    reasoningTokens: run.usage.reasoningTokens,
    costUsd: Math.round(run.costUsd * 1e8) / 1e8,
    durationMs: Math.max(0, Math.round(source.durationMs)),
    language: source.language,
    tools: run.calls.map(toolView),
    handoff: source.handoff,
  };
}
```

- [ ] **Step 6: Очистка**

Создайте `apps/api/src/ai/test-chat/test-chat-retention.ts`:

```ts
import { lt } from 'drizzle-orm';
import type { Db } from '../../db/client.js';
import { aiTestTurns } from '../../db/schema.js';

/**
 * A turn of the test chat is kept this long (stage 6, part 5b): the row holds the administrator's
 * test — its messages and the reply — and the panel keeps the history itself while the tab is
 * open. The pass (`ai_runs`, the cost) stays for good, its calls 90 days, as a customer's.
 */
export const TEST_CHAT_RETENTION_HOURS = 24;

/** Removes the turns of the test chat made more than TEST_CHAT_RETENTION_HOURS ago; how many went. */
export async function removeOldTestChatTurns(db: Db, now: Date): Promise<number> {
  const before = new Date(now.getTime() - TEST_CHAT_RETENTION_HOURS * 3_600_000);
  // Counted from the command tag; by `ai_test_turns_created_at_idx`. A few rows a day: no batches.
  const result = await db.delete(aiTestTurns).where(lt(aiTestTurns.createdAt, before));
  return result.rowCount ?? 0;
}
```

- [ ] **Step 7: Ход теста**

Создайте `apps/api/src/ai/test-chat/test-chat-runner.ts`:

```ts
import { aiModel, DEFAULT_AI_MODEL, effortFor, type TestChatReport } from '@amin/contracts';
import { Inject, Injectable, Optional } from '@nestjs/common';
import { and, eq } from 'drizzle-orm';
import { InjectPinoLogger } from 'nestjs-pino';
import type { Db } from '../../db/client.js';
import { InjectDb } from '../../db/database.module.js';
import { aiTestTurns } from '../../db/schema.js';
import { KnowledgeSearch } from '../../knowledge/knowledge-search.js';
import { PRIVACY_PAGE_URL } from '../../privacy/privacy-link.js';
import { HotelDetails } from '../../search/hotel-details.js';
import { SearchOptionsService } from '../../search/search-options.js';
import { type SearchOptions, SearchService } from '../../search/search.service.js';
import { SettingsService } from '../../settings/settings.service.js';
import type { CustomerLanguage } from '../ai-context.js';
import { AiRunLog, bishkekDayStart } from '../ai-run-log.js';
import { AiTools } from '../ai-tools.js';
import { AiTurn, AiTurnError, type AiTurnLogger, type AiTurnReply } from '../ai-turn.js';
import { spentSince } from '../daily-spend.js';
import { MODEL_CLIENT, type ModelClient } from '../model-client.js';
import { PromptsStore } from '../prompts-store.js';
import { handoffView, reportOf } from './test-chat-report.js';
import { TestChatRunLog } from './test-chat-run-log.js';
import { TestChatWorld } from './test-chat-world.js';

/**
 * The longest a turn of the test may run: within the five minutes of the job (`expireInSeconds` of
 * ai.test-turn), as a customer's turn (TURN_DEADLINE_MS of AiReplies).
 */
export const TEST_CHAT_DEADLINE_MS = 4 * 60_000;
/** The longest error code `ai_test_turns` keeps (its check). */
const TEST_CHAT_ERROR_MAX = 100;

/** What a job of ai.test-turn came to: a code, kept as the job's output (no text). */
export interface TestChatOutcome {
  outcome: string;
}

/**
 * The job `ai.test-turn` (stage 6, part 5b): one turn of the test chat of the «AI» section, in the
 * worker. The row of `ai_test_turns` is taken (`queued` → `running`; another status — the job is a
 * repeat and does nothing), the world of the test is made of its request (TestChatWorld), and the
 * worker's own turn runs over it with the worker's own tools — the same AiTurn and AiTools, the
 * model, the search of the suppliers (without a conversation), the lists of the search, the
 * knowledge base, the descriptions of the hotels, the prompts and the settings the AI answers
 * customers with. The daily limit is checked before the turn, as a customer's take does; the pass is
 * recorded as a test (TestChatRunLog). Then the reply, the report and the offers shown go into the
 * row (`done`), or the code of the failure with the report of what was done (`failed`). Nothing is
 * sent and nothing of a customer is written. The log names the turn, the pass, codes and numbers.
 */
@Injectable()
export class TestChatRunner {
  constructor(
    @InjectDb() private readonly db: Db,
    @Inject(SearchService) private readonly search: Pick<SearchService, 'search'>,
    @Inject(SearchOptionsService) private readonly options: Pick<SearchOptionsService, 'options'>,
    @Inject(SettingsService) private readonly settings: Pick<SettingsService, 'get'>,
    @Inject(PromptsStore) private readonly prompts: Pick<PromptsStore, 'active'>,
    @Inject(KnowledgeSearch) private readonly knowledge: Pick<KnowledgeSearch, 'find'>,
    @Inject(HotelDetails) private readonly hotels: Pick<HotelDetails, 'forOffer'>,
    @Inject(MODEL_CLIENT) private readonly model: ModelClient,
    @Inject(AiRunLog)
    private readonly runs: Pick<AiRunLog, 'start' | 'addResponse' | 'replied' | 'fail' | 'finish'>,
    @InjectPinoLogger(TestChatRunner.name) private readonly logger: AiTurnLogger,
    /** The page of the privacy policy the first reply links (stage 6, part 4); none — no link. */
    @Optional()
    @Inject(PRIVACY_PAGE_URL)
    private readonly privacyUrl: string | null = null,
  ) {}

  async run(turnId: string, jobSignal?: AbortSignal, now = new Date()): Promise<TestChatOutcome> {
    const [taken] = await this.db
      .update(aiTestTurns)
      .set({ status: 'running' })
      .where(and(eq(aiTestTurns.id, turnId), eq(aiTestTurns.status, 'queued')))
      .returning({ request: aiTestTurns.request });
    if (taken === undefined) return { outcome: 'skipped' };
    const started = performance.now();
    const [modelId, effortSetting, dailyBudgetUsd] = await Promise.all([
      this.settings.get('ai.model'),
      this.settings.get('ai.effort'),
      this.settings.get('ai.dailyBudgetUsd'),
    ]);
    const model = aiModel(modelId) ?? aiModel(DEFAULT_AI_MODEL)!;
    const effort = effortFor(model, effortSetting);
    const log = new TestChatRunLog(this.db, this.runs);
    const world = await TestChatWorld.load(this.db, turnId, taken.request, {
      prompts: this.prompts,
      now: () => now,
    });
    const report = (language: CustomerLanguage | null, reply: AiTurnReply | AiTurnError) =>
      reportOf(log, {
        model: log.started?.model ?? model.id,
        effort: log.started?.effort ?? effort,
        promptVersions: log.started?.promptVersions ?? {},
        durationMs: performance.now() - started,
        language,
        handoff: handoffView(reply.handoff, (leadId) => world.leadOf(leadId)),
      });
    const finish = async (values: {
      status: 'done' | 'failed';
      reply: string | null;
      error: string | null;
      report: TestChatReport | null;
    }): Promise<void> => {
      await this.db
        .update(aiTestTurns)
        .set({
          ...values,
          error: values.error === null ? null : values.error.slice(0, TEST_CHAT_ERROR_MAX),
          aiRunId: log.runId ?? null,
          shown: world.shownState(),
          finishedAt: new Date(),
        })
        .where(eq(aiTestTurns.id, turnId));
    };

    // The daily limit, as a customer's take checks it (AiTurns.take): no pass is started past it.
    if ((await spentSince(this.db, bishkekDayStart(now))) >= dailyBudgetUsd) {
      await finish({ status: 'failed', reply: null, error: 'budget', report: null });
      this.logger.warn({ turnId, code: 'budget' }, 'test chat turn gave no reply');
      return { outcome: 'failed:budget' };
    }

    // The real search, without a conversation (`searches.conversation_id` is a conversation's).
    const search: Pick<SearchService, 'search'> = {
      search: (query, options?: SearchOptions) =>
        this.search.search(
          query,
          options?.pageSize === undefined ? {} : { pageSize: options.pageSize },
        ),
    };
    const tools = new AiTools(
      search,
      this.options,
      world,
      this.settings,
      world,
      this.prompts,
      this.knowledge,
      this.hotels,
    );
    const turn = new AiTurn(
      this.model,
      world,
      tools,
      log,
      this.settings,
      this.logger,
      this.privacyUrl,
    );
    const signal = AbortSignal.any([
      AbortSignal.timeout(TEST_CHAT_DEADLINE_MS),
      ...(jobSignal === undefined ? [] : [jobSignal]),
    ]);
    let reply: AiTurnReply;
    try {
      reply = await turn.run(turnId, { turnId, signal });
    } catch (error) {
      if (!(error instanceof AiTurnError)) throw error;
      await finish({
        status: 'failed',
        reply: null,
        error: error.code,
        report: report(null, error),
      });
      this.logger.warn(
        { turnId, runId: error.runId ?? null, code: error.code },
        'test chat turn gave no reply',
      );
      return { outcome: `failed:${error.code}` };
    }
    // A pass with a reply stays `running` until its reply is queued: here it is given at once.
    if (log.runId !== undefined) await this.runs.finish(this.db, log.runId, 'replied', null);
    await finish({
      status: 'done',
      reply: reply.text,
      error: null,
      report: report(reply.language, reply),
    });
    this.logger.info(
      {
        turnId,
        runId: log.runId ?? null,
        steps: reply.steps,
        tools: log.calls.length,
        durationMs: Math.round(performance.now() - started),
        handoff: reply.handoff?.reason ?? null,
      },
      'test chat turn replied',
    );
    return { outcome: 'done' };
  }
}
```

- [ ] **Step 8: Модули worker и очистка**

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

edit('apps/api/src/ai/ai-turn.module.ts', [
    (
        "import { OpenAiModelClient } from './openai-model-client.js';\n",
        "import { OpenAiModelClient } from './openai-model-client.js';\nimport { TestChatRunner } from './test-chat/test-chat-runner.js';\n",
    ),
    (
        """ * privacy policy at the domain of the panel (stage 6, part 4: PRIVACY_PAGE_URL; none without
 * `DOMAIN`).
 */""",
        """ * privacy policy at the domain of the panel (stage 6, part 4: PRIVACY_PAGE_URL; none without
 * `DOMAIN`). The turn of the test chat of the «AI» section (stage 6, part 5b: TestChatRunner) runs
 * over the same model, search, knowledge base and prompts.
 */""",
    ),
    (
        """        AiTurn,
      ],
      exports: [AiTurn, AiRunLog, MODEL_CLIENT],""",
        """        AiTurn,
        TestChatRunner,
      ],
      exports: [AiTurn, AiRunLog, MODEL_CLIENT, TestChatRunner],""",
    ),
])

edit('apps/api/src/worker/worker.module.ts', [
    (
        "import { AiModule } from '../ai/ai.module.js';\n",
        "import { AiModule } from '../ai/ai.module.js';\nimport { TestChatRunner } from '../ai/test-chat/test-chat-runner.js';\n",
    ),
    (
        "  aiReplyQueue,\n  catalogSyncAllQueue,\n",
        "  aiReplyQueue,\n  aiTestTurnQueue,\n  catalogSyncAllQueue,\n",
    ),
    (
        """  channels: ChannelWork,
  system: SystemWatch,
): JobHandler[] {""",
        """  channels: ChannelWork,
  system: SystemWatch,
  testChat: TestChatRunner,
): JobHandler[] {""",
    ),
    (
        """    jobHandler(systemWatchQueue, () => system.run()),
  ];""",
        """    jobHandler(systemWatchQueue, () => system.run()),
    // A turn of the test chat of the «AI» section (stage 6, part 5b); its outcome is the job's output.
    jobHandler(aiTestTurnQueue, (job) => testChat.run(job.data.turnId, job.signal)),
  ];""",
    ),
    (
        """            SystemWatch,
          ],
          useFactory: (""",
        """            SystemWatch,
            TestChatRunner,
          ],
          useFactory: (""",
    ),
    (
        """            system: SystemWatch,
          ): JobHandler[] => [""",
        """            system: SystemWatch,
            testChat: TestChatRunner,
          ): JobHandler[] => [""",
    ),
    (
        """              system,
            ),
            ...(options.extraJobHandlers ?? []),""",
        """              system,
              testChat,
            ),
            ...(options.extraJobHandlers ?? []),""",
    ),
])

edit('apps/api/src/worker/cleanup.service.ts', [
    (
        "import { removeOldAiTurns } from '../ai/ai-turn-retention.js';\n",
        "import { removeOldAiTurns } from '../ai/ai-turn-retention.js';\nimport { removeOldTestChatTurns } from '../ai/test-chat/test-chat-retention.js';\n",
    ),
    (
        """  /** Turns of the AI started more than 180 days ago (and over) removed (their passes stay). */
  aiTurns: number;
""",
        """  /** Turns of the AI started more than 180 days ago (and over) removed (their passes stay). */
  aiTurns: number;
  /** Turns of the test chat of the «AI» section older than a day removed (stage 6, part 5b). */
  testChatTurns: number;
""",
    ),
    (
        """ * the AI started more than 180 days ago and over (`removeOldAiTurns`; their passes stay), and the""",
        """ * the AI started more than 180 days ago and over (`removeOldAiTurns`; their passes stay), the
 * turns of the test chat older than a day (`removeOldTestChatTurns`, stage 6, part 5b), and the""",
    ),
    (
        "    const removedAiTurns = await removeOldAiTurns(this.db, now);\n",
        "    const removedAiTurns = await removeOldAiTurns(this.db, now);\n    const removedTestChatTurns = await removeOldTestChatTurns(this.db, now);\n",
    ),
    (
        "      aiTurns: removedAiTurns,\n",
        "      aiTurns: removedAiTurns,\n      testChatTurns: removedTestChatTurns,\n",
    ),
])
# The worker announces the handler of ai.test-turn (a deviation of the run: the list of the test).
edit('apps/api/test/worker-queue.int-spec.ts', [
    (
        "        'ai.reply',\n        'system.watch',\n",
        "        'ai.reply',\n        'ai.test-turn',\n        'system.watch',\n",
    ),
])
print('worker updated')
PY
```

Expected: `worker updated`.

- [ ] **Step 9: Прогнать тесты задачи**

Run: `pnpm vitest run apps/api/src/ai/test-chat/test-chat-report.spec.ts apps/api/test/test-chat-runner.int-spec.ts apps/api/test/cleanup.int-spec.ts apps/api/test/worker.int-spec.ts apps/api/test/ai-turn.int-spec.ts`

Expected: все проходят. Если `prettier` переформатирует новые файлы — перенести форматирование в план (файл записывается заново).

Вывод прогона: `Test Files  5 passed (5)`, `Tests  34 passed (34)`.

**Отступления прогона (задача 2):** (1) `TestChatRunLog.start` пишет `triggerMessageId: null`: `AiTurn` даёт id последнего сообщения истории, а у теста это id в памяти — `ai_runs_trigger_message_id_messages_id_fk` отказывал (8 тестов падали с `23503`); (2) в тесте «searches for real…» ответ — с ссылкой на `/privacy`: это первый ответ теста, как у клиента (ожидание плана её не учитывало); (3) `worker-queue.int-spec.ts` — в списке обработчиков worker добавлен `ai.test-turn` (правка в скрипте шага 8); (4) `prettier` переформатировал `test-chat-report.ts`, `test-chat-report.spec.ts`, `test-chat-runner.int-spec.ts` — файлы в плане записаны заново.

- [ ] **Step 10: Прогнать все проверки**

Run: `pnpm check`

Expected: код 0.

Вывод прогона: `Test Files  1 failed | 364 passed (365)`, `Tests  1 failed | 3438 passed (3439)` — упал `worker-queue.int-spec.ts` (список обработчиков без `ai.test-turn`, отступление 3 выше); после правки он отдельно — `11 passed`; `format:check`, `lint`, `build` — код 0. Итого после задачи 2: `Tests  3439 passed (3439)`, `Test Files  365 passed (365)`.

- [ ] **Step 11: Коммит**

```bash
git add apps/api/src/ai/test-chat apps/api/src/ai/ai-turn.module.ts apps/api/src/worker/worker.module.ts apps/api/src/worker/cleanup.service.ts apps/api/test/test-chat-runner.int-spec.ts apps/api/test/worker-queue.int-spec.ts docs/superpowers/plans/2026-10-16-stage-6/05b-test-chat.md
git commit -m "feat(ai): the turn of the test chat in the worker — TestChatWorld over the real search and knowledge base, the pass recorded as test_chat, the report, the job ai.test-turn, the cleanup of the turns

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---
### Task 3: API для админки — `POST /api/test-chat/turns`, `GET /api/test-chat/turns/:id` (только `admin`)

Web принимает ход: пишет строку `ai_test_turns` и в той же транзакции ставит задачу `ai.test-turn` `{ turnId }`; отдаёт строку хода её администратору. Один незаконченный ход на администратора моложе `TEST_CHAT_WAIT_MS` (409 `TEST_CHAT_BUSY`); строка, застрявшая в `queued`/`running` дольше, читается как `failed: timeout` и ход не держит.

**Files:**
- Create: `apps/api/src/ai/test-chat/test-chat-turns.ts`, `apps/api/src/ai/test-chat/test-chat.controller.ts`, `apps/api/test/test-chat-api.int-spec.ts`
- Modify (скриптом): `apps/api/src/ai/ai-admin.module.ts`

**Interfaces:**
- Produces: `TestChatTurns.start(managerId, request, now?)` → `TestChatStarted` (бросает `TestChatBusyError`), `TestChatTurns.get(managerId, id, now?)` → `TestChatTurn | undefined`, `testChatTurnView(row, now?)`; маршруты `POST /api/test-chat/turns` (202; 400 `VALIDATION_FAILED`; 409 `TEST_CHAT_BUSY`), `GET /api/test-chat/turns/:id` (200; 404 для чужого или несуществующего; 400 для не-uuid).

- [ ] **Step 1: Написать падающие тесты**

Создайте `apps/api/test/test-chat-api.int-spec.ts`:

```ts
import { randomUUID } from 'node:crypto';
import {
  ApiErrorSchema,
  TEST_CHAT_TEXT_MAX,
  TestChatStartedSchema,
  TestChatTurnSchema,
} from '@amin/contracts';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { eq, inArray } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Db } from '../src/db/client.js';
import { DATABASE } from '../src/db/database.module.js';
import { aiTestTurns } from '../src/db/schema.js';
import { QueueService } from '../src/queue/queue.module.js';
import { aiTestTurnQueue } from '../src/queue/queues.js';
import { signIn, type SignedInManager } from './support/auth.js';
import { createTestApp } from './support/create-test-app.js';

const REQUEST = { messages: [{ author: 'customer', text: 'Хочу в Турцию' }] };

/** `POST /api/test-chat/turns`, `GET /api/test-chat/turns/:id` (stage 6, part 5b). */
describe('the test chat of the «AI» section (API)', () => {
  let app: NestFastifyApplication;
  let db: Db;
  let queue: QueueService;
  let admin: SignedInManager;
  let other: SignedInManager;
  let manager: SignedInManager;

  const post = (body: unknown, as: SignedInManager | null = admin) =>
    app.inject({
      method: 'POST',
      url: '/api/test-chat/turns',
      headers: as === null ? {} : { cookie: as.cookie },
      payload: body as object,
    });
  const get = (id: string, as: SignedInManager | null = admin) =>
    app.inject({
      method: 'GET',
      url: `/api/test-chat/turns/${id}`,
      headers: as === null ? {} : { cookie: as.cookie },
    });
  const row = async (id: string) =>
    (await db.select().from(aiTestTurns).where(eq(aiTestTurns.id, id)))[0];
  /** A row written by the worker's hand, for the cases the API must read. */
  const inserted = async (values: {
    status: 'queued' | 'running' | 'done';
    createdAt?: Date;
    as?: SignedInManager;
  }) => {
    const [made] = await db
      .insert(aiTestTurns)
      .values({
        managerId: (values.as ?? admin).manager.id,
        status: values.status,
        request: { messages: [{ author: 'customer', text: 'x', voice: false }], shown: [] },
        ...(values.createdAt === undefined ? {} : { createdAt: values.createdAt }),
        ...(values.status === 'done' ? { finishedAt: new Date(), reply: 'Ок' } : {}),
      })
      .returning({ id: aiTestTurns.id });
    return made!.id;
  };

  beforeAll(async () => {
    app = await createTestApp();
    db = app.get<Db>(DATABASE);
    queue = app.get(QueueService);
    admin = await signIn(app, { role: 'admin' });
    other = await signIn(app, { role: 'admin' });
    manager = await signIn(app, { role: 'manager' });
  });

  afterAll(async () => {
    await db
      .delete(aiTestTurns)
      .where(inArray(aiTestTurns.managerId, [admin.manager.id, other.manager.id]));
    await app.close();
  });

  it('is for administrators only', async () => {
    const refused = await post(REQUEST, manager);
    expect(refused.statusCode).toBe(403);
    expect(ApiErrorSchema.parse(refused.json()).code).toBe('FORBIDDEN');
    expect((await post(REQUEST, null)).statusCode).toBe(401);
    expect((await get(randomUUID(), manager)).statusCode).toBe(403);
    expect((await get(randomUUID(), null)).statusCode).toBe(401);
  });

  it('refuses a history that is empty, ends with the AI, is too long or repeats a number', async () => {
    for (const body of [
      { messages: [] },
      {
        messages: [
          { author: 'customer', text: 'Привет' },
          { author: 'ai', text: 'Да' },
        ],
      },
      { messages: [{ author: 'customer', text: 'x'.repeat(TEST_CHAT_TEXT_MAX + 1) }] },
      {
        messages: [{ author: 'customer', text: 'x' }],
        shown: [
          { number: 1, offerId: randomUUID() },
          { number: 1, offerId: randomUUID() },
        ],
      },
      { messages: [{ author: 'customer', text: 'x' }], extra: 1 },
    ]) {
      const res = await post(body);
      expect(res.statusCode).toBe(400);
      expect(ApiErrorSchema.parse(res.json()).code).toBe('VALIDATION_FAILED');
    }
    expect((await get('nope')).statusCode).toBe(400);
  });

  it('queues a turn with its job, which carries the id of the row and nothing else', async () => {
    const res = await post({
      messages: [
        { author: 'customer', text: 'Привет' },
        { author: 'ai', text: 'Здравствуйте!' },
        { author: 'customer', text: 'Тур в Турцию', voice: true },
      ],
    });

    expect(res.statusCode).toBe(202);
    const started = TestChatStartedSchema.parse(res.json());
    expect(started.status).toBe('queued');
    const stored = await row(started.id);
    expect(stored).toMatchObject({
      managerId: admin.manager.id,
      request: {
        messages: [
          { author: 'customer', text: 'Привет', voice: false },
          { author: 'ai', text: 'Здравствуйте!', voice: false },
          { author: 'customer', text: 'Тур в Турцию', voice: true },
        ],
        shown: [],
      },
      reply: null,
      report: null,
      shown: [],
    });
    // Another test file may run a worker that takes the job meanwhile: the job is looked for
    // finished or not.
    const job = await queue.findLatest(aiTestTurnQueue, started.id);
    expect(job).toBeDefined();
    // The row of this test must not hold the administrator's one turn for the next cases.
    await db
      .update(aiTestTurns)
      .set({ status: 'done', finishedAt: new Date() })
      .where(eq(aiTestTurns.id, started.id));
  });

  it('shows a turn to its administrator only, as the panel reads it', async () => {
    const id = await inserted({ status: 'done' });

    const res = await get(id);

    expect(res.statusCode).toBe(200);
    expect(TestChatTurnSchema.parse(res.json())).toMatchObject({
      id,
      status: 'done',
      reply: 'Ок',
      error: null,
      report: null,
      shown: [],
    });
    expect((await get(id, other)).statusCode).toBe(404);
    expect((await get(randomUUID())).statusCode).toBe(404);
  });

  it('refuses a second turn while one is under way, and takes one once it is over or too old', async () => {
    const running = await inserted({ status: 'running' });

    const refused = await post(REQUEST);
    expect(refused.statusCode).toBe(409);
    expect(ApiErrorSchema.parse(refused.json()).code).toBe('TEST_CHAT_BUSY');
    // Another administrator's turn is their own.
    const theirs = await post(REQUEST, other);
    expect(theirs.statusCode).toBe(202);
    await db
      .update(aiTestTurns)
      .set({ status: 'done', finishedAt: new Date() })
      .where(inArray(aiTestTurns.id, [running, TestChatStartedSchema.parse(theirs.json()).id]));

    const again = await post(REQUEST);
    expect(again.statusCode).toBe(202);
    await db
      .update(aiTestTurns)
      .set({ status: 'done', finishedAt: new Date() })
      .where(eq(aiTestTurns.id, TestChatStartedSchema.parse(again.json()).id));

    // A turn left `queued` by a worker killed under it: read as a failure, and not in the way.
    const stale = await inserted({
      status: 'queued',
      createdAt: new Date(Date.now() - 6 * 60_000),
    });
    expect(TestChatTurnSchema.parse((await get(stale)).json())).toMatchObject({
      status: 'failed',
      error: 'timeout',
      finishedAt: null,
    });
    const after = await post(REQUEST);
    expect(after.statusCode).toBe(202);
    await db
      .update(aiTestTurns)
      .set({ status: 'done', finishedAt: new Date() })
      .where(eq(aiTestTurns.id, TestChatStartedSchema.parse(after.json()).id));
  });
});
```

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `pnpm vitest run apps/api/test/test-chat-api.int-spec.ts`

Expected: FAIL — `5 failed`: `POST /api/test-chat/turns` отвечает 404 (`NOT_FOUND`), не 403/400/202/409.

Вывод прогона: `Test Files  1 failed (1)`, `Tests  5 failed (5)` — `expected 404 to be 403`, `expected 404 to be 400`, `expected 404 to be 202`, `expected 404 to be 200`, `expected 404 to be 409`.

- [ ] **Step 3: Служба и контроллер**

Создайте `apps/api/src/ai/test-chat/test-chat-turns.ts`:

```ts
import {
  TEST_CHAT_WAIT_MS,
  type TestChatRequest,
  type TestChatStarted,
  type TestChatTurn,
} from '@amin/contracts';
import { Inject, Injectable } from '@nestjs/common';
import { and, eq, gt, inArray, sql } from 'drizzle-orm';
import type pg from 'pg';
import { type Db, withTransaction } from '../../db/client.js';
import { DATABASE_POOL, InjectDb } from '../../db/database.module.js';
import { type AiTestTurn, aiTestTurns } from '../../db/schema.js';
import { QueueService } from '../../queue/queue.module.js';
import { aiTestTurnQueue } from '../../queue/queues.js';

/** A turn of this administrator is still under way (younger than TEST_CHAT_WAIT_MS). */
export class TestChatBusyError extends Error {
  override readonly name = 'TestChatBusyError';

  constructor() {
    super('A turn of the test chat of this administrator is still under way');
  }
}

/**
 * The turn as the panel reads it. One left `queued` or `running` longer than TEST_CHAT_WAIT_MS —
 * a worker killed under it — reads as `failed` with `timeout`: the panel stops asking, and the
 * administrator may send again.
 */
export function testChatTurnView(row: AiTestTurn, now = new Date()): TestChatTurn {
  const unfinished = row.status === 'queued' || row.status === 'running';
  const late = unfinished && now.getTime() - row.createdAt.getTime() > TEST_CHAT_WAIT_MS;
  return {
    id: row.id,
    status: late ? 'failed' : row.status,
    reply: row.reply,
    error: late ? 'timeout' : row.error,
    report: row.report,
    shown: row.shown,
    createdAt: row.createdAt.toISOString(),
    finishedAt: row.finishedAt?.toISOString() ?? null,
  };
}

/**
 * The turns of the test chat as the web role handles them (stage 6, part 5b): `start` writes the
 * row and its job `ai.test-turn` in one transaction — the worker, the only role with the key of
 * the model, runs it (TestChatRunner); `get` reads a turn to the administrator who sent it. One
 * unfinished turn per administrator at a time, under a lock of their id: two requests at once make
 * one turn; a turn older than TEST_CHAT_WAIT_MS holds nothing.
 */
@Injectable()
export class TestChatTurns {
  constructor(
    @InjectDb() private readonly db: Db,
    @Inject(DATABASE_POOL) private readonly pool: pg.Pool,
    private readonly queue: QueueService,
  ) {}

  async start(
    managerId: string,
    request: TestChatRequest,
    now = new Date(),
  ): Promise<TestChatStarted> {
    return withTransaction(this.pool, async (tx) => {
      await tx.execute(
        sql`SELECT pg_advisory_xact_lock(hashtext('amin.test-chat'), hashtext(${managerId}))`,
      );
      const since = new Date(now.getTime() - TEST_CHAT_WAIT_MS);
      const [busy] = await tx
        .select({ id: aiTestTurns.id })
        .from(aiTestTurns)
        .where(
          and(
            eq(aiTestTurns.managerId, managerId),
            inArray(aiTestTurns.status, ['queued', 'running']),
            gt(aiTestTurns.createdAt, since),
          ),
        )
        .limit(1);
      if (busy !== undefined) throw new TestChatBusyError();
      const [row] = await tx
        .insert(aiTestTurns)
        .values({ managerId, request })
        .returning({ id: aiTestTurns.id });
      await this.queue.enqueue(aiTestTurnQueue, { turnId: row!.id }, { tx, singletonKey: row!.id });
      return { id: row!.id, status: 'queued' };
    });
  }

  /** The turn `id` of the administrator; undefined for another's or none. */
  async get(managerId: string, id: string, now = new Date()): Promise<TestChatTurn | undefined> {
    const [row] = await this.db
      .select()
      .from(aiTestTurns)
      .where(and(eq(aiTestTurns.id, id), eq(aiTestTurns.managerId, managerId)));
    return row === undefined ? undefined : testChatTurnView(row, now);
  }
}
```

Создайте `apps/api/src/ai/test-chat/test-chat.controller.ts`:

```ts
import {
  type TestChatRequest,
  TestChatRequestSchema,
  type TestChatStarted,
  type TestChatTurn,
  TestChatErrorCode,
} from '@amin/contracts';
import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpException,
  HttpStatus,
  NotFoundException,
  Param,
  Post,
} from '@nestjs/common';
import * as z from 'zod';
import type { AuthContext } from '../../auth/auth-context.js';
import { CurrentAuth, Roles } from '../../auth/auth.decorators.js';
import { ZodValidationPipe } from '../../http/zod-validation.pipe.js';
import { TestChatBusyError, TestChatTurns } from './test-chat-turns.js';

/**
 * The test chat of the «AI» section (stage 6, part 5b): administrators only, like the prompts and
 * the costs. A turn is queued (202) and read back by its id until it is over; a second turn while
 * one is under way — 409 TestChatErrorCode.busy.
 */
@Controller('test-chat')
@Roles('admin')
export class TestChatController {
  constructor(private readonly turns: TestChatTurns) {}

  @Post('turns')
  @HttpCode(HttpStatus.ACCEPTED)
  async start(
    @Body(new ZodValidationPipe(TestChatRequestSchema)) body: TestChatRequest,
    @CurrentAuth() auth: AuthContext,
  ): Promise<TestChatStarted> {
    try {
      return await this.turns.start(auth.manager.id, body);
    } catch (error) {
      if (error instanceof TestChatBusyError) {
        throw new HttpException(error.message, HttpStatus.CONFLICT, {
          errorCode: TestChatErrorCode.busy,
        });
      }
      throw error;
    }
  }

  @Get('turns/:id')
  async get(
    @Param('id', new ZodValidationPipe(z.uuid())) id: string,
    @CurrentAuth() auth: AuthContext,
  ): Promise<TestChatTurn> {
    const found = await this.turns.get(auth.manager.id, id);
    if (found === undefined) throw new NotFoundException('No such turn of the test chat');
    return found;
  }
}
```

Правка `apps/api/src/ai/ai-admin.module.ts`:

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

edit('apps/api/src/ai/ai-admin.module.ts', [
    (
        "import { ShownOffersController } from './shown-offers.controller.js';\n",
        "import { ShownOffersController } from './shown-offers.controller.js';\nimport { TestChatController } from './test-chat/test-chat.controller.js';\nimport { TestChatTurns } from './test-chat/test-chat-turns.js';\n",
    ),
    (
        """ * (part 5, from AiModule's store) and the costs (part 5) for administrators; the traces of the
 * turns (part 5) and the offers the AI showed a conversation (part 7) for every manager: each
 * controller says who.
 */""",
        """ * (part 5, from AiModule's store), the costs (part 5) and the test chat (stage 6, part 5b: the
 * turn itself runs in the worker) for administrators; the traces of the turns (part 5) and the
 * offers the AI showed a conversation (part 7) for every manager: each controller says who.
 */""",
    ),
    (
        """    ShownOffersController,
  ],
  providers: [AiTraces, PromptsAdmin, AiUsage, ConversationOffers],""",
        """    ShownOffersController,
    TestChatController,
  ],
  providers: [AiTraces, PromptsAdmin, AiUsage, ConversationOffers, TestChatTurns],""",
    ),
])
print('module updated')
PY
```

Expected: `module updated`.

- [ ] **Step 4: Прогнать тесты задачи**

Run: `pnpm vitest run apps/api/test/test-chat-api.int-spec.ts apps/api/test/admin-access.int-spec.ts apps/api/test/auth-guard.int-spec.ts`

Expected: все проходят.

Вывод прогона: `Test Files  3 passed (3)`, `Tests  32 passed (32)`.

**Отступления прогона (задача 3):** (1) в тесте `payload: body as object` (`typecheck`: `Type 'unknown' is not assignable to type 'InjectPayload | undefined'`), как в других тестах API; (2) `eslint` (`no-useless-assignment`) отказал константе `idPipe`, использованной один раз в декораторе — пайп записан прямо в `@Param`; (3) `prettier` переформатировал `test-chat-turns.ts` и тест — файлы в плане записаны заново.

- [ ] **Step 5: Прогнать все проверки**

Run: `pnpm check`

Expected: код 0.

Вывод прогона: код 0; `Test Files  366 passed (366)`, `Tests  3444 passed (3444)`.

- [ ] **Step 6: Коммит**

```bash
git add apps/api/src/ai/test-chat/test-chat-turns.ts apps/api/src/ai/test-chat/test-chat.controller.ts apps/api/src/ai/ai-admin.module.ts apps/api/test/test-chat-api.int-spec.ts
git commit -m "feat(ai): the API of the test chat — a turn queued for the worker and read back by its administrator (one at a time, timeout after five minutes)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---
### Task 4: Админка — вкладка «AI → Тестовый чат» (отдельный чанк), тексты, пометка «тест» в «Расходе»

Вкладка в разделе «AI» (только `admin`, как весь раздел), код и тексты которой не утяжеляют основной файл: компонент — `lazySection`, как «База знаний»; тексты — в `ru-ai.ts` (≈ 1 КБ `gzip`). Чат: сообщения администратора («Клиент») и ответы AI сверху вниз; под ответом — «Что сделал AI» (инструменты с краткими итогами, что сделал бы AI с диалогом, версии промптов, запросы, токены, стоимость, время, язык); форма — текст, галочка «Голосовое (расшифровка)», «Отправить», «Начать заново». Ход ставится `POST`, затем `GET` раз в секунду, пока ход не кончен (сервер сам отдаёт `timeout` через 5 минут). Пока ход идёт, форма ждёт. В «Расходе» строка с источником `test_chat` помечена «тест».

**Files:**
- Create: `apps/admin/src/api/test-chat.ts`, `apps/admin/src/ai/test-chat-tab.tsx`, `apps/admin/src/ai/test-chat-tab.spec.tsx`
- Modify (скриптом): `apps/admin/src/pages/ai-page.tsx`, `apps/admin/src/i18n/ru-ai.ts`, `apps/admin/src/ai/usage-tab.tsx`

**Interfaces:**
- Produces: `startTestTurn(request)`, `getTestTurn(id, signal?)`; `TestChatTab`; тексты `ai.tabs.testChat`, `ai.usage.testChat`, `ai.testChat.*`.

- [ ] **Step 1: Написать падающие тесты**

Создайте `apps/admin/src/ai/test-chat-tab.spec.tsx`:

```tsx
import {
  type AiToday,
  PROMPT_KEYS,
  type PromptSummary,
  type TestChatTurn,
  type UsageResponse,
} from '@amin/contracts';
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AT, signedIn } from '../test/conversations.js';
import type { FetchMock } from '../test/fetch-mock.js';
import { MANAGER, renderApp } from '../test/render-app.js';

const TURN_1 = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e01';
const TURN_2 = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e02';
const OFFER_1 = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f21';
const OFFER_2 = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f22';
const SHOWN = [
  { number: 1, offerId: OFFER_1 },
  { number: 2, offerId: OFFER_2 },
];
const TODAY: AiToday = {
  date: '2026-10-27',
  enabled: false,
  model: 'gpt-6-luna',
  effort: 'low',
  spentUsd: 0.01,
  dailyBudgetUsd: 5,
  budgetSpent: false,
  waiting: { noKey: 0, budget: 0 },
};

const prompt = (key: (typeof PROMPT_KEYS)[number]): PromptSummary => ({
  key,
  versions: 1,
  active: {
    key,
    version: 1,
    active: true,
    content: `Текст ${key}`,
    length: 10,
    createdAt: AT,
    createdBy: null,
  },
});

/** A finished turn with a search in its report. */
const done = (id: string, reply: string, overrides: Partial<TestChatTurn> = {}): TestChatTurn => ({
  id,
  status: 'done',
  reply,
  error: null,
  report: {
    model: 'gpt-6-luna',
    effort: 'low',
    promptVersions: { 'system.role': 2, 'system.agency': 3 },
    steps: 2,
    inputTokens: 5_200,
    cacheReadTokens: 4_000,
    cacheWriteTokens: 0,
    outputTokens: 140,
    reasoningTokens: 60,
    costUsd: 0.00059,
    durationMs: 4_200,
    language: 'ru',
    tools: [
      {
        step: 1,
        name: 'search_tours',
        status: 'ok',
        error: null,
        durationMs: 1_500,
        summary: { status: 'found', found: 2, partial: false, offers: ['T1', 'T2'] },
      },
    ],
    handoff: null,
  },
  shown: SHOWN,
  createdAt: AT,
  finishedAt: AT,
  ...overrides,
});

/** An administrator in the «AI» section, on the tab of the test chat. */
async function openTestChat(): Promise<{
  api: FetchMock;
  user: ReturnType<typeof renderApp>['user'];
}> {
  const api = signedIn(MANAGER);
  api.on('GET', '/prompts', { status: 200, body: { prompts: PROMPT_KEYS.map(prompt) } });
  api.on('GET', '/usage/today', { status: 200, body: TODAY });
  const { user } = renderApp('/ai');
  await user.click(await screen.findByRole('tab', { name: 'Тестовый чат' }));
  await screen.findByText(/Напишите первое сообщение/);
  return { api, user };
}

const posts = (api: FetchMock) =>
  api.calls().filter((call) => call.route === 'POST /api/test-chat/turns');

describe('the test chat of the «AI» section', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('sends the message as the customer, shows the reply and what the AI did, and carries the history on', async () => {
    const { api, user } = await openTestChat();
    const ids = [TURN_1, TURN_2];
    api.on('POST', '/test-chat/turns', () => ({
      status: 202,
      body: { id: ids.shift(), status: 'queued' },
    }));
    api.on('GET', `/test-chat/turns/${TURN_1}`, {
      status: 200,
      body: done(TURN_1, 'Нашёл 2 варианта: T1 и T2'),
    });
    api.on('GET', `/test-chat/turns/${TURN_2}`, {
      status: 200,
      body: done(TURN_2, 'Заявка оформлена.', {
        report: {
          ...done(TURN_2, '').report!,
          tools: [
            {
              step: 1,
              name: 'create_lead',
              status: 'ok',
              error: null,
              durationMs: 20,
              summary: { simulated: true, status: 'created', offer: 'T1', customerName: 'Асан' },
            },
          ],
          handoff: { reason: 'lead', offer: 'T1', customerName: 'Асан', again: false },
        },
      }),
    });

    await user.type(screen.getByRole('textbox', { name: 'Сообщение клиента' }), 'Хочу в Турцию');
    await user.click(screen.getByRole('button', { name: 'Отправить' }));

    expect(await screen.findByText('Нашёл 2 варианта: T1 и T2')).toBeInTheDocument();
    expect(posts(api)[0]?.body).toEqual({
      messages: [{ author: 'customer', text: 'Хочу в Турцию', voice: false }],
      shown: [],
    });
    expect(screen.getByText('Хочу в Турцию')).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Сообщение клиента' })).toHaveValue('');

    await user.click(screen.getByRole('button', { name: 'Что сделал AI' }));
    expect(screen.getByText('Поиск туров: найдено, вариантов 2 (T1, T2)')).toBeInTheDocument();
    expect(screen.getByText('Промпты: system.role v2, system.agency v3')).toBeInTheDocument();
    expect(screen.getByText(/^Запросов к модели: 2 ·/)).toBeInTheDocument();
    expect(screen.getByText(/\$0,0006 · 4,2 с$/)).toBeInTheDocument();
    expect(screen.getByText('Язык клиента: русский')).toBeInTheDocument();

    await user.type(screen.getByRole('textbox', { name: 'Сообщение клиента' }), 'Беру T1, Асан');
    await user.click(screen.getByRole('button', { name: 'Отправить' }));

    expect(await screen.findByText('Заявка оформлена.')).toBeInTheDocument();
    expect(posts(api)[1]?.body).toEqual({
      messages: [
        { author: 'customer', text: 'Хочу в Турцию', voice: false },
        { author: 'ai', text: 'Нашёл 2 варианта: T1 и T2', voice: false },
        { author: 'customer', text: 'Беру T1, Асан', voice: false },
      ],
      shown: SHOWN,
    });
    // The first report stays open («Скрыть»): the last «Что сделал AI» is the second reply's.
    await user.click(screen.getAllByRole('button', { name: 'Что сделал AI' }).at(-1)!);
    expect(
      screen.getByText(
        'Заявка (симулировано, у поставщика не перепроверялось): T1, имя Асан — created',
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText('AI создал бы заявку на T1 (имя: Асан) — дальше отвечал бы менеджер.'),
    ).toBeInTheDocument();
  });

  it('waits while the turn runs, asking again, and marks a voice message', async () => {
    const { api, user } = await openTestChat();
    api.on('POST', '/test-chat/turns', { status: 202, body: { id: TURN_1, status: 'queued' } });
    let polls = 0;
    api.on('GET', `/test-chat/turns/${TURN_1}`, () => ({
      status: 200,
      body:
        (polls += 1) === 1
          ? done(TURN_1, '', { status: 'running', reply: null, report: null, finishedAt: null })
          : done(TURN_1, 'Понял, голосовое.'),
    }));

    await user.type(screen.getByRole('textbox', { name: 'Сообщение клиента' }), 'Тур в Турцию');
    await user.click(screen.getByRole('checkbox', { name: 'Голосовое (расшифровка)' }));
    await user.click(screen.getByRole('button', { name: 'Отправить' }));

    expect(await screen.findByRole('status')).toHaveTextContent('AI отвечает…');
    expect(screen.getByRole('button', { name: 'Начать заново' })).toBeDisabled();
    expect(posts(api)[0]?.body).toEqual({
      messages: [{ author: 'customer', text: 'Тур в Турцию', voice: true }],
      shown: [],
    });
    expect(
      await screen.findByText('Понял, голосовое.', {}, { timeout: 3_000 }),
    ).toBeInTheDocument();
    expect(polls).toBeGreaterThanOrEqual(2);
    expect(screen.getByText('голосовое, расшифровка')).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'Голосовое (расшифровка)' })).not.toBeChecked();
  });

  it('shows a failure of the turn with its code, and starts afresh', async () => {
    const { api, user } = await openTestChat();
    api.on('POST', '/test-chat/turns', { status: 202, body: { id: TURN_1, status: 'queued' } });
    api.on('GET', `/test-chat/turns/${TURN_1}`, {
      status: 200,
      body: done(TURN_1, '', {
        status: 'failed',
        reply: null,
        error: 'model_unavailable',
        report: null,
        shown: [],
      }),
    });

    await user.type(screen.getByRole('textbox', { name: 'Сообщение клиента' }), 'Привет');
    await user.click(screen.getByRole('button', { name: 'Отправить' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('AI не ответил: model_unavailable');
    expect(screen.getByText('Привет')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Начать заново' }));

    expect(screen.queryByText('Привет')).not.toBeInTheDocument();
    expect(screen.getByText(/Напишите первое сообщение/)).toBeInTheDocument();
  });

  it('tells when a turn is still under way, and when the AI did not answer in time', async () => {
    const { api, user } = await openTestChat();
    api.on('POST', '/test-chat/turns', {
      status: 409,
      body: { statusCode: 409, code: 'TEST_CHAT_BUSY', message: 'busy' },
    });

    await user.type(screen.getByRole('textbox', { name: 'Сообщение клиента' }), 'Привет');
    await user.click(screen.getByRole('button', { name: 'Отправить' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Предыдущий ход ещё не закончился: подождите.',
    );

    api.on('POST', '/test-chat/turns', { status: 202, body: { id: TURN_1, status: 'queued' } });
    api.on('GET', `/test-chat/turns/${TURN_1}`, {
      status: 200,
      body: done(TURN_1, '', {
        status: 'failed',
        reply: null,
        error: 'timeout',
        report: null,
        finishedAt: null,
      }),
    });
    await user.click(screen.getByRole('button', { name: 'Отправить' }));

    expect(await screen.findByText('Ответ не пришёл за 5 минут.')).toBeInTheDocument();
  });

  it('marks the passes of the test in the costs by day', async () => {
    const api = signedIn(MANAGER);
    api.on('GET', '/prompts', { status: 200, body: { prompts: PROMPT_KEYS.map(prompt) } });
    api.on('GET', '/usage/today', { status: 200, body: TODAY });
    const usage: UsageResponse = {
      from: '2026-09-28',
      to: '2026-10-27',
      totalUsd: 0.003,
      days: [
        {
          date: '2026-10-27',
          model: 'gpt-6-luna',
          source: 'chat',
          runs: 1,
          inputTokens: 1_000,
          cacheReadTokens: 0,
          cacheWriteTokens: 0,
          outputTokens: 100,
          costUsd: 0.001,
        },
        {
          date: '2026-10-27',
          model: 'gpt-6-luna',
          source: 'test_chat',
          runs: 1,
          inputTokens: 2_000,
          cacheReadTokens: 0,
          cacheWriteTokens: 0,
          outputTokens: 200,
          costUsd: 0.002,
        },
      ],
      media: [],
    };
    api.on('GET', '/usage', { status: 200, body: usage });
    const { user } = renderApp('/ai');

    await user.click(await screen.findByRole('tab', { name: 'Расход' }));

    const days = await screen.findByRole('table', { name: 'Расход по дням' });
    const rows = within(days).getAllByRole('row', { name: /gpt-6-luna/ });
    expect(rows).toHaveLength(2);
    expect(within(rows[0]!).queryByText('тест')).toBeNull();
    expect(within(rows[1]!).getByText('тест')).toBeInTheDocument();
    await waitFor(() => expect(within(rows[1]!).getByText('2 000')).toBeInTheDocument());
  });
});
```

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `pnpm vitest run apps/admin/src/ai/test-chat-tab.spec.tsx`

Expected: FAIL — четыре теста не находят `tab` «Тестовый чат» (`Unable to find role="tab" and name "Тестовый чат"`); последний — в строке теста нет текста «тест».

Вывод прогона: `Test Files  1 failed (1)`, `Tests  5 failed (5)` — четыре `Unable to find role="tab" and name "Тестовый чат"`, последний `Unable to find an element with the text: тест`.

- [ ] **Step 3: Клиент API и вкладка**

Создайте `apps/admin/src/api/test-chat.ts`:

```ts
import {
  type TestChatRequestInput,
  type TestChatStarted,
  TestChatStartedSchema,
  type TestChatTurn,
  TestChatTurnSchema,
} from '@amin/contracts';
import { apiRequest } from './client.js';

/*
 * The test chat of the «AI» section (stage 6, part 5b): administrators only. Loaded with its tab,
 * not with the frame.
 */

/** Queues a turn over the whole history of the test (202); 409 TestChatErrorCode.busy while one runs. */
export function startTestTurn(request: TestChatRequestInput): Promise<TestChatStarted> {
  return apiRequest('/test-chat/turns', {
    method: 'POST',
    body: request,
    schema: TestChatStartedSchema,
  });
}

/** The turn as it stands: asked again until it is `done` or `failed`. */
export function getTestTurn(id: string, signal?: AbortSignal): Promise<TestChatTurn> {
  return apiRequest(`/test-chat/turns/${encodeURIComponent(id)}`, {
    schema: TestChatTurnSchema,
    signal,
  });
}
```

Создайте `apps/admin/src/ai/test-chat-tab.tsx`:

```tsx
import {
  TEST_CHAT_POLL_MS,
  TEST_CHAT_TEXT_MAX,
  type TestChatMessage,
  type TestChatReport,
  type TestChatTool,
  type TestChatTurn,
  TestChatErrorCode,
} from '@amin/contracts';
import {
  Alert,
  Badge,
  Button,
  Checkbox,
  Group,
  List,
  Loader,
  Paper,
  Stack,
  Text,
  Textarea,
} from '@mantine/core';
import { queryOptions, useMutation, useQueries } from '@tanstack/react-query';
import type { TFunction } from 'i18next';
import { type FormEvent, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { isApiRequestError } from '../api/client.js';
import { errorMessage } from '../api/error-message.js';
import { getTestTurn, startTestTurn } from '../api/test-chat.js';
import { formatDecimal } from '../format.js';
import { dollars } from './ai-text.js';

/** A turn sent: its id on the server and the message it answers. */
interface SentTurn {
  id: string;
  message: TestChatMessage;
}

const TEST_CHAT_KEY = ['test-chat', 'turns'] as const;

const isOver = (turn: TestChatTurn | undefined): boolean =>
  turn !== undefined && (turn.status === 'done' || turn.status === 'failed');

/** The turn `id`, asked again every TEST_CHAT_POLL_MS until it is over (the server times it out). */
const turnQuery = (id: string) =>
  queryOptions({
    queryKey: [...TEST_CHAT_KEY, id],
    queryFn: ({ signal }) => getTestTurn(id, signal),
    refetchInterval: (query) => (isOver(query.state.data) ? false : TEST_CHAT_POLL_MS),
    staleTime: Number.POSITIVE_INFINITY,
  });

const str = (value: unknown): string => (typeof value === 'string' ? value : '');
const num = (value: unknown): number => (typeof value === 'number' ? value : 0);
const strings = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];

/** One line of «Что сделал AI» for a call of a tool: by its name, from its summary. */
function toolLine(tool: TestChatTool, t: TFunction): string {
  const { summary } = tool;
  if (tool.status === 'error' || typeof summary['error'] === 'string') {
    return t('ai.testChat.tools.error', {
      name: tool.name,
      error: tool.error ?? str(summary['error']),
    });
  }
  switch (tool.name) {
    case 'search_tours': {
      const status = str(summary['status']);
      const statusText =
        status === 'found'
          ? t('ai.testChat.searchStatus.found')
          : status === 'nothing_found'
            ? t('ai.testChat.searchStatus.nothing_found')
            : status === 'unknown_name'
              ? t('ai.testChat.searchStatus.unknown_name')
              : status;
      const line = t('ai.testChat.tools.search_tours', {
        status: statusText,
        found: formatDecimal(num(summary['found']), 0),
        offers: strings(summary['offers']).join(', ') || '—',
      });
      return summary['partial'] === true ? `${line}; ${t('ai.testChat.tools.partial')}` : line;
    }
    case 'get_search_options':
      return t('ai.testChat.tools.get_search_options', {
        countries: num(summary['countries']),
        resorts: num(summary['resorts']),
      });
    case 'get_offer_details':
      return t('ai.testChat.tools.get_offer_details', {
        offer: str(summary['offer']),
        hotel: str(summary['hotel']) || '—',
      });
    case 'search_knowledge_base':
      return str(summary['status']) === 'found'
        ? t('ai.testChat.tools.search_knowledge_base', {
            titles: strings(summary['titles']).join(', ') || '—',
          })
        : t('ai.testChat.tools.knowledgeNotFound');
    case 'create_lead':
      return t('ai.testChat.tools.create_lead', {
        offer: str(summary['offer']),
        name: str(summary['customerName']),
        status: str(summary['status']),
      });
    case 'handoff_to_human':
      return t('ai.testChat.tools.handoff_to_human', { topic: str(summary['topic']) });
    default:
      return t('ai.testChat.tools.other', { name: tool.name });
  }
}

/** What the AI would have done with the conversation after the reply. */
function handoffLine(report: TestChatReport, t: TFunction): string | null {
  const { handoff } = report;
  if (handoff === null) return null;
  if (handoff.reason === 'lead') {
    return t(handoff.again ? 'ai.testChat.handoff.leadAgain' : 'ai.testChat.handoff.lead', {
      offer: handoff.offer,
      name: handoff.customerName,
    });
  }
  return t('ai.testChat.handoff.asked', {
    topic: t(`ai.testChat.topics.${handoff.topic}`),
    summary: handoff.summary,
  });
}

/** «Что сделал AI» under a reply: closed until asked. */
function Details({ report }: { report: TestChatReport }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const handoff = handoffLine(report, t);
  const versions = Object.entries(report.promptVersions)
    .map(([key, version]) => `${key} v${version}`)
    .join(', ');
  return (
    <Stack gap={4} align="flex-start">
      <Button variant="subtle" size="compact-xs" onClick={() => setOpen((before) => !before)}>
        {open ? t('ai.testChat.hideDetails') : t('ai.testChat.details')}
      </Button>
      {open && (
        <Stack gap={4}>
          {report.tools.length === 0 ? (
            <Text size="sm" c="dimmed">
              {t('ai.testChat.noTools')}
            </Text>
          ) : (
            <List size="sm">
              {report.tools.map((tool) => (
                <List.Item key={`${tool.step}-${tool.name}`}>{toolLine(tool, t)}</List.Item>
              ))}
            </List>
          )}
          {handoff !== null && (
            <Text size="sm" fw={500}>
              {handoff}
            </Text>
          )}
          <Text size="sm" c="dimmed">
            {t('ai.testChat.prompts', { versions: versions || '—' })}
          </Text>
          <Text size="sm" c="dimmed">
            {t('ai.testChat.stats', {
              steps: report.steps,
              input: formatDecimal(report.inputTokens, 0),
              cached: formatDecimal(report.cacheReadTokens, 0),
              output: formatDecimal(report.outputTokens, 0),
              reasoning: formatDecimal(report.reasoningTokens, 0),
              cost: dollars(report.costUsd),
              seconds: formatDecimal(report.durationMs / 1_000, 1),
            })}
          </Text>
          <Text size="sm" c="dimmed">
            {t('ai.testChat.language', {
              language: t(`ai.testChat.languages.${report.language ?? 'none'}`),
            })}
          </Text>
        </Stack>
      )}
    </Stack>
  );
}

/** The administrator's message as the customer. */
function CustomerMessage({ message }: { message: TestChatMessage }) {
  const { t } = useTranslation();
  return (
    <Paper withBorder p="sm" ml="xl">
      <Group gap="xs">
        <Text size="sm" fw={500}>
          {t('ai.testChat.customer')}
        </Text>
        {message.voice && (
          <Badge size="xs" variant="light">
            {t('ai.testChat.voiceMark')}
          </Badge>
        )}
      </Group>
      <Text style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{message.text}</Text>
    </Paper>
  );
}

/** What became of a turn: the reply with its report, a failure, or the wait. */
function TurnOutcome({ turn, error }: { turn: TestChatTurn | undefined; error: unknown }) {
  const { t } = useTranslation();
  if (error !== null && error !== undefined) {
    return (
      <Alert color="red" role="alert">
        {errorMessage(error, t)}
      </Alert>
    );
  }
  if (turn === undefined || !isOver(turn)) {
    return (
      <Group gap="xs">
        <Loader size="sm" />
        <Text size="sm" c="dimmed" role="status">
          {t('ai.testChat.typing')}
        </Text>
      </Group>
    );
  }
  if (turn.status === 'failed') {
    return (
      <Stack gap={4}>
        <Alert color="red" role="alert">
          {turn.error === 'timeout'
            ? t('ai.testChat.timeout')
            : t('ai.testChat.failed', { code: turn.error ?? 'unknown' })}
        </Alert>
        {turn.report !== null && <Details report={turn.report} />}
      </Stack>
    );
  }
  return (
    <Paper withBorder p="sm" mr="xl" bg="var(--mantine-color-default-hover)">
      <Text size="sm" fw={500}>
        {t('ai.testChat.ai')}
      </Text>
      <Text style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{turn.reply}</Text>
      {turn.report !== null && <Details report={turn.report} />}
    </Paper>
  );
}

/** Why a turn was not queued: its own words for the one code of the test chat. */
function sendError(error: unknown, t: TFunction): string {
  if (isApiRequestError(error, TestChatErrorCode.busy)) return t('ai.testChat.busy');
  return errorMessage(error, t);
}

/**
 * The test chat (stage 6, part 5b): the administrator writes as a customer, the same AI answers.
 * The history and the offers shown live here, in the tab: every turn sends them all (the server
 * keeps a turn a day, for the reply). A turn sent is asked about every second until it is over;
 * meanwhile the form waits. «Начать заново» forgets everything.
 */
export function TestChatTab() {
  const { t } = useTranslation();
  const [turns, setTurns] = useState<SentTurn[]>([]);
  const [text, setText] = useState('');
  const [voice, setVoice] = useState(false);
  const results = useQueries({ queries: turns.map((turn) => turnQuery(turn.id)) });

  const waiting = results.some((result) => !result.isError && !isOver(result.data));
  // The history for the next turn: every message sent and every reply that came.
  const messages: TestChatMessage[] = turns.flatMap((turn, index) => {
    const data = results[index]?.data;
    const reply =
      data !== undefined && data.status === 'done' && data.reply !== null
        ? [{ author: 'ai' as const, text: data.reply, voice: false }]
        : [];
    return [turn.message, ...reply];
  });
  const shown =
    results
      .map((result) => result.data)
      .filter((data) => data !== undefined && data.status === 'done')
      .at(-1)?.shown ?? [];

  const send = useMutation({
    mutationFn: (message: TestChatMessage) =>
      startTestTurn({ messages: [...messages, message], shown }),
    onSuccess: (started, message) => {
      setTurns((before) => [...before, { id: started.id, message }]);
      setText('');
      setVoice(false);
    },
  });
  const busy = send.isPending || waiting;

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    const trimmed = text.trim();
    if (trimmed === '' || busy) return;
    send.mutate({ author: 'customer', text: trimmed, voice });
  };
  const restart = () => {
    setTurns([]);
    setText('');
    setVoice(false);
    send.reset();
  };

  return (
    <Stack>
      <Text c="dimmed">{t('ai.testChat.intro')}</Text>
      <Stack aria-label={t('ai.testChat.chat')}>
        {turns.length === 0 && <Text c="dimmed">{t('ai.testChat.empty')}</Text>}
        {turns.map((turn, index) => (
          <Stack key={turn.id} gap="xs">
            <CustomerMessage message={turn.message} />
            <TurnOutcome turn={results[index]?.data} error={results[index]?.error} />
          </Stack>
        ))}
      </Stack>
      <form onSubmit={onSubmit} noValidate>
        <Stack>
          <Textarea
            label={t('ai.testChat.message')}
            rows={3}
            maxLength={TEST_CHAT_TEXT_MAX}
            value={text}
            onChange={(event) => setText(event.currentTarget.value)}
            disabled={busy}
          />
          <Checkbox
            label={t('ai.testChat.asVoice')}
            description={t('ai.testChat.asVoiceHint')}
            checked={voice}
            onChange={(event) => setVoice(event.currentTarget.checked)}
            disabled={busy}
          />
          {send.error !== null && (
            <Alert color="red" role="alert">
              {sendError(send.error, t)}
            </Alert>
          )}
          <Group>
            <Button type="submit" loading={busy} disabled={text.trim() === ''}>
              {t('ai.testChat.send')}
            </Button>
            <Button variant="default" onClick={restart} disabled={busy || turns.length === 0}>
              {t('ai.testChat.restart')}
            </Button>
          </Group>
        </Stack>
      </form>
    </Stack>
  );
}
```

- [ ] **Step 4: Вкладка в разделе, тексты, пометка в «Расходе»**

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

edit('apps/admin/src/pages/ai-page.tsx', [
    (
        """const KnowledgeTab = lazySection(() =>
  import('../knowledge/knowledge-tab.js').then((module) => module.KnowledgeTab),
);
""",
        """const KnowledgeTab = lazySection(() =>
  import('../knowledge/knowledge-tab.js').then((module) => module.KnowledgeTab),
);
/** The test chat (stage 6, part 5b): the same, a file of its own. */
const TestChatTab = lazySection(() =>
  import('../ai/test-chat-tab.js').then((module) => module.TestChatTab),
);
""",
    ),
    (
        """type Tab = 'prompts' | 'knowledge' | 'models' | 'usage';
const TABS: readonly Tab[] = ['prompts', 'knowledge', 'models', 'usage'];
""",
        """type Tab = 'prompts' | 'knowledge' | 'testChat' | 'models' | 'usage';
const TABS: readonly Tab[] = ['prompts', 'knowledge', 'testChat', 'models', 'usage'];
""",
    ),
    (
        """ * versions, the knowledge base of the agency (stage 5, part 3), the model with its prices and the
 * settings of the AI, and what it costs.""",
        """ * versions, the knowledge base of the agency (stage 5, part 3), the test chat (stage 6, part 5b),
 * the model with its prices and the settings of the AI, and what it costs.""",
    ),
    (
        """        <Tabs.Panel value="models" pt="md">""",
        """        <Tabs.Panel value="testChat" pt="md">
          <Suspense
            fallback={
              <Center py="md">
                <Loader aria-label={t('app.loading')} />
              </Center>
            }
          >
            <TestChatTab />
          </Suspense>
        </Tabs.Panel>
        <Tabs.Panel value="models" pt="md">""",
    ),
])

edit('apps/admin/src/i18n/ru-ai.ts', [
    (
        """    knowledge: 'База знаний',
    models: 'Модель и настройки',""",
        """    knowledge: 'База знаний',
    testChat: 'Тестовый чат',
    models: 'Модель и настройки',""",
    ),
    (
        """    kinds: {
      transcribe: 'Голосовые',
      describe: 'Фото',
    },
  },
} as const;""",
        """    kinds: {
      transcribe: 'Голосовые',
      describe: 'Фото',
    },
    // A pass of the test chat (stage 6, part 5b), next to the model.
    testChat: 'тест',
  },
  // The test chat (stage 6, part 5b).
  testChat: {
    intro:
      'Напишите как клиент — ответит тот же AI, что отвечает клиентам: действующие промпты, модель и настройки, база знаний и настоящий поиск туров у поставщиков. В WhatsApp ничего не уходит; клиенты, диалоги и заявки не создаются — заявка и передача менеджеру только показываются. Расход входит в учёт и в дневной предел (в «Расходе» — с пометкой «тест»). История живёт, пока открыта вкладка.',
    empty: 'Напишите первое сообщение — так, как написал бы клиент.',
    chat: 'Тестовый чат',
    customer: 'Клиент',
    ai: 'AI',
    voiceMark: 'голосовое, расшифровка',
    message: 'Сообщение клиента',
    asVoice: 'Голосовое (расшифровка)',
    asVoiceHint: 'AI получит текст как расшифровку голосового сообщения клиента.',
    send: 'Отправить',
    restart: 'Начать заново',
    typing: 'AI отвечает…',
    failed: 'AI не ответил: {{code}}',
    timeout: 'Ответ не пришёл за 5 минут.',
    busy: 'Предыдущий ход ещё не закончился: подождите.',
    details: 'Что сделал AI',
    hideDetails: 'Скрыть',
    noTools: 'Инструменты не вызывались.',
    // By the name of a tool (AiTools of the API), from the summary of its call.
    tools: {
      search_tours: 'Поиск туров: {{status}}, вариантов {{found}} ({{offers}})',
      partial: 'поставщик ответил не полностью',
      get_search_options: 'Варианты поиска: стран {{countries}}, курортов {{resorts}}',
      get_offer_details: 'Подробности {{offer}}: {{hotel}}',
      search_knowledge_base: 'База знаний: найдено — {{titles}}',
      knowledgeNotFound: 'База знаний: ничего не найдено',
      create_lead:
        'Заявка (симулировано, у поставщика не перепроверялось): {{offer}}, имя {{name}} — {{status}}',
      handoff_to_human: 'Передача менеджеру (симулировано): {{topic}}',
      other: 'Инструмент {{name}}',
      error: '{{name}}: ошибка {{error}}',
    },
    searchStatus: {
      found: 'найдено',
      nothing_found: 'ничего не найдено',
      unknown_name: 'неизвестное название',
    },
    handoff: {
      lead: 'AI создал бы заявку на {{offer}} (имя: {{name}}) — дальше отвечал бы менеджер.',
      leadAgain:
        'AI создал бы заявку на {{offer}} (имя: {{name}}) — заявка на него в этом чате уже была; дальше отвечал бы менеджер.',
      asked: 'AI передал бы диалог менеджеру ({{topic}}): {{summary}}',
    },
    // By the reason of `handoff_to_human` (TEST_CHAT_HANDOFF_TOPICS of @amin/contracts).
    topics: {
      customer_asked: 'клиент просит менеджера',
      cannot_help: 'AI не может помочь',
      complaint: 'клиент недоволен',
      suppliers_failed: 'поставщики не отвечают',
      other: 'другая причина',
    },
    prompts: 'Промпты: {{versions}}',
    stats:
      'Запросов к модели: {{steps}} · токенов: вход {{input}} (из кеша {{cached}}), выход {{output}} (рассуждение {{reasoning}}) · {{cost}} · {{seconds}} с',
    language: 'Язык клиента: {{language}}',
    languages: {
      ru: 'русский',
      ky: 'кыргызский',
      none: 'не определён',
    },
  },
} as const;""",
    ),
])

edit('apps/admin/src/ai/usage-tab.tsx', [
    (
        """                  <Table.Tr key={`${day.date}-${day.model}`}>
                    <Table.Td>{formatDay(day.date)}</Table.Td>
                    <Table.Td>{day.model}</Table.Td>""",
        """                  <Table.Tr key={`${day.date}-${day.model}-${day.source}`}>
                    <Table.Td>{formatDay(day.date)}</Table.Td>
                    <Table.Td>
                      {day.model}
                      {day.source === 'test_chat' && (
                        <Badge ml="xs" size="xs" variant="light">
                          {t('ai.usage.testChat')}
                        </Badge>
                      )}
                    </Table.Td>""",
    ),
    (
        """ * limit, then the last 30 days by day and model — passes, tokens and dollars, by the prices of the
 * models at the time of each pass; then the voice messages and the photos (stage 5, parts 4 and 5),
 * in the total too.""",
        """ * limit, then the last 30 days by day, model and source (the passes of the test chat, stage 6,
 * part 5b, marked «тест») — passes, tokens and dollars, by the prices of the models at the time of
 * each pass; then the voice messages and the photos (stage 5, parts 4 and 5), in the total too.""",
    ),
])
print('admin updated')
PY
```

Expected: `admin updated`.

- [ ] **Step 5: Прогнать тесты задачи**

Run: `pnpm vitest run apps/admin/src/ai/test-chat-tab.spec.tsx apps/admin/src/pages/ai-page.spec.tsx apps/admin/src/pages/pages.spec.tsx`

Expected: все проходят. Если `prettier` переформатирует `test-chat-tab.tsx` или тест — перенести форматирование в план.

Вывод прогона: `Test Files  3 passed (3)`, `Tests  39 passed (39)`.

**Отступления прогона (задача 4):** (1) `TurnOutcome`: `if (turn === undefined || !isOver(turn))` — `isOver` не сужает тип, `typecheck` отказывал (`'turn' is possibly 'undefined'`, 8 мест); (2) в тесте второй «Что сделал AI» — `.at(-1)!`, не `[1]!`: первый отчёт остаётся открытым (кнопка «Скрыть»), и кнопка «Что сделал AI» на странице одна; (3) `prettier` переформатировал тест — файл в плане записан заново. Типизация `useQueries`/`queryOptions` и типизированные ключи i18n (`ai.testChat.topics.${topic}`, `ai.testChat.languages.${…}`) приняты `typecheck` без правок.

- [ ] **Step 6: Сборка, размер основного файла, `e2e-smoke.sh`**

Run:

```bash
pnpm build && ls apps/admin/dist/assets | grep -c . && for f in apps/admin/dist/assets/index-*.js; do echo "$f $(gzip -9 -c "$f" | wc -c)"; done && ls apps/admin/dist/assets | grep -i 'test-chat' && bash scripts/e2e-smoke.sh
```

Expected: код 0; основной файл (`index-*.js`) — не больше чем на 1 500 байт `gzip -9` больше 132 750 (часть 5); есть отдельный файл `test-chat-tab-*.js`; `e2e-smoke.sh` — `e2e exit: 0 4 passed`, `error lines: 0`. Числа — в план и в «Итоги» карты (задача 5).

Вывод прогона: код 0; файлов в `assets` — 43 (до задачи 40); основной файл `index-DlSvAB5L.js` — 133 767 байт `gzip -9` (до задачи, сборка задачи 3, — 132 754: +1 013); `test-chat-tab-B-lpv8-6.js` (9,87 кБ, `gzip` 3,77 кБ); `e2e exit: 0 4 passed`, `error lines: 0`.

- [ ] **Step 7: Прогнать все проверки**

Run: `pnpm check`

Expected: код 0.

Вывод прогона: `typecheck`, `lint`, `format:check` — код 0; `Test Files  3 failed | 364 passed (367)`, `Tests  19 failed | 3430 passed (3449)` — упали только известные ложные (`message-sender.int-spec.ts` 16, `channel-pipeline.int-spec.ts` 2, `waha-pipeline.int-spec.ts` 1; часть их не трогает): отдельно `28 passed` и `4 passed`; `pnpm build` отдельно — код 0. Итого после задачи 4: `Tests  3449`, `Test Files  367`.

- [ ] **Step 8: Коммит**

```bash
git add apps/admin/src/api/test-chat.ts apps/admin/src/ai/test-chat-tab.tsx apps/admin/src/ai/test-chat-tab.spec.tsx apps/admin/src/pages/ai-page.tsx apps/admin/src/i18n/ru-ai.ts apps/admin/src/ai/usage-tab.tsx
git commit -m "feat(admin): «AI → Тестовый чат» — the administrator writes as a customer, the reply with what the AI did; the passes of the test marked in the costs

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---
### Task 5: Документы — README («AI», «Админка»), спецификация (§9), карта этапа (строка 5b, «Итоги», порядок работы части), план

**Files:**
- Modify (скриптом): `README.md`, `docs/superpowers/specs/2026-10-05-travel-platform-design.md`, `docs/superpowers/plans/2026-10-16-stage-6/README.md`
- Create: `docs/superpowers/plans/2026-10-16-stage-6/05b-test-chat.md` (этот план; уже лежит в рабочей ветке — исполнитель вписывает в него настоящие числа)

- [ ] **Step 1: Обновить документы**

Run:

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

edit('README.md', [
    (
        "- Тестовые диалоги AI (часть 6, `apps/api/src/ai/eval/`):",
        """- Тестовый чат администратора (этап 6, часть 5b; `apps/api/src/ai/test-chat/`, миграция `0039_test_chat`): вкладка «AI → Тестовый чат», только `admin`. Администратор пишет как клиент — отвечает тот же ход (`AiTurn`) с теми же инструментами (`AiTools`), действующими промптами и `AI_RULES`, моделью и настройками AI, настоящей базой знаний и настоящим поиском у поставщиков; работает и при выключенном `ai.enabled` (это инструмент проверки промптов). Путь: админка носит с собой всю историю теста и показанные предложения (`POST /api/test-chat/turns` `{ messages, shown }`, до 100 сообщений по 4 000 символов и 50 предложений; последнее сообщение — клиента; `voice: true` — текст идёт модели как расшифровка голосового с пометкой `[голосовое сообщение, расшифровка]`) → web пишет строку `ai_test_turns` (`queued`) и в той же транзакции ставит задачу `ai.test-turn` `{ turnId }` (без текстов; `retryLimit: 0`, законченная удаляется через час) → worker (`TestChatRunner`, единственный с ключом) берёт строку, собирает мир теста в памяти (`TestChatWorld`: переписка из запроса, показанные предложения — строки `offers` по id под номерами `T1, T2…`, `create_lead` — симуляция: `created` по цене поиска без перепроверки у поставщика, `handoff_to_human` — как есть) и настоящие службы worker (`SearchService` без `conversation_id`, `SearchOptionsService`, `KnowledgeSearch`, `HotelDetails`, `PromptsStore`, `SettingsService`, `MODEL_CLIENT`), проверяет дневной предел и запускает ход; проход пишется в `ai_runs` с `source = 'test_chat'` и пустым `conversation_id` (`TestChatRunLog`; `tool_calls` — как у клиентов), итог — ответ, отчёт (инструменты с краткими итогами: поиск — статус, число вариантов, номера; база знаний — найдено с заголовками или не найдено; заявка и передача — «симулировано»; что сделал бы AI с диалогом; версии промптов; запросы, токены, стоимость, время; язык) и новые `shown` — в строку (`done`/`failed` с кодом) → админка опрашивает `GET /api/test-chat/turns/:id` раз в секунду; строка в `queued`/`running` старше 5 минут (worker убит) отдаётся как `failed: timeout`. Один незаконченный ход на администратора (409 `TEST_CHAT_BUSY`). Ничего клиентского не создаётся: ни клиентов, ни диалогов, ни сообщений, ни заявок, ни `ai_turns`; в WhatsApp ничего не уходит. Расход — в дневном пределе (`spentSince` считает все `ai_runs`) и в «AI → Расход» строкой с пометкой «тест» (`UsageDay.source`); «Ошибки → AI» и тревога `ai_failing` считают только проходы с диалогом, `openai_quota`/`openai_key` — все. `cleanup.run` удаляет строки `ai_test_turns` старше суток (`removeOldTestChatTurns`); проходы остаются навсегда. В журнал — `turnId`, `runId`, коды и числа. Тесты — на `ScriptedModelClient`, поддельных поиске и базе знаний.
- Тестовые диалоги AI (часть 6, `apps/api/src/ai/eval/`):""",
    ),
    (
        "- «Настройки»: у всех настроек есть поле",
        """- «AI → Тестовый чат» (этап 6, часть 5b; `apps/admin/src/ai/test-chat-tab.tsx`, отдельный файл при первом открытии; тексты — `ru-ai.ts`): сообщения «Клиент» и «AI» сверху вниз, под ответом — «Что сделал AI»; поле сообщения, галочка «Голосовое (расшифровка)», «Отправить» (ждёт, пока ход идёт: `GET` раз в секунду), «Начать заново» (история живёт, пока открыта вкладка). Сбой хода — код под сообщением, администратор отправляет снова.
- «Настройки»: у всех настроек есть поле""",
    ),
])

edit('docs/superpowers/specs/2026-10-05-travel-platform-design.md', [
    (
        "| AI | Промпты с версиями и откатом, база знаний, выбор модели, расход токенов |",
        "| AI | Промпты с версиями и откатом, база знаний, выбор модели, расход токенов, тестовый чат (этап 6, часть 5b: администратор пишет как клиент — отвечает тот же AI с теми же промптами, настройками, базой знаний и поиском; в WhatsApp ничего не уходит, клиенты, диалоги и заявки не создаются, заявка и передача менеджеру только показываются; расход — в учёте с пометкой «тест») |",
    ),
    (
        "| `GET /errors`, `GET /usage` | Ошибки и расход AI |",
        """| `GET /errors`, `GET /usage` | Ошибки и расход AI |
| `POST /test-chat/turns`, `GET /test-chat/turns/:id` | Тестовый чат администратора: ход AI без клиента и без WhatsApp, итог по id (только `admin`; этап 6, часть 5b) |""",
    ),
])

MAP = 'docs/superpowers/plans/2026-10-16-stage-6/README.md'
edit(MAP, [
    (
        "| 6 | Подключение рабочего номера и первая неделя |",
        """| 5b | «AI → Тестовый чат» (план `05b-test-chat.md`; задание владельца 2026-10-27) | Вкладка «Тестовый чат» в разделе «AI» (только `admin`): администратор пишет как клиент — отвечает тот же `AiTurn` с теми же `AiTools`, промптами, `AI_RULES`, моделью и настройками, настоящей базой знаний и поиском у поставщиков; в WhatsApp ничего не уходит, клиенты, диалоги, сообщения, заявки не создаются (`create_lead` — симуляция, `handoff_to_human` — показ); под ответом — инструменты с итогами, версии промптов, токены, стоимость, время; «голосовое (расшифровка)»; «Начать заново». Web → строка `ai_test_turns` + задача `ai.test-turn` → worker (`TestChatRunner`, `TestChatWorld`, `TestChatRunLog`) → опрос `GET` раз в секунду; расход — `ai_runs` с `source = 'test_chat'` (дневной предел, «Расход» с пометкой «тест»); работает при выключенном `ai.enabled`; очистка через сутки. **Порядок работы — по слову владельца 2026-10-27:** план (fable) и выполнение (opus) без построчной проверки, исправлений и итоговой проверки | 5 | Тесты: контракты, таблицы и миграция, очередь, ход теста на `ScriptedModelClient` (ответ с приветствием, голосовое, поиск без диалога и номера, подробности по номеру, заявка без строки `leads`, передача, база знаний, сбой модели, предел, повтор задачи, очистка, «Расход» по источнику), API (роли, проверка тела, очередь, свой/чужой, 409, `timeout`), админка (ход, опрос, голосовое, сбой, «Начать заново», 409, «тест» в «Расходе»); `pnpm build && e2e-smoke.sh`. После выкладки: миграций 41; один ход через API — ответ есть, ничего клиентского не добавилось, расход записан | да (`0039_test_chat`) | M, 4 задачи кода + документы |
| 6 | Подключение рабочего номера и первая неделя |""",
    ),
    (
        "Порядок: **1 → 2 → 3 → 4 → 5 → 6.**",
        "Порядок: **1 → 2 → 3 → 4 → 5 → 5b → 6.** Часть 5b добавлена заданием владельца 2026-10-27 (после части 5, до части 6; миграция `0039_test_chat` — номер, который часть 5 не заняла).",
    ),
])
p = Path(MAP)
text = p.read_text().rstrip('\n')
text += '\n' + '''- **Часть 5b** — план `05b-test-chat.md` (4 задачи кода, задача документов и шаги координатора после выкладки; по слову владельца 2026-10-27 — план fable, выполнение opus, без построчной проверки, исправлений и итоговой проверки): контракты `ai-test-chat.ts`; миграция `0039_test_chat` (`ai_test_turns`, `ai_runs.source` `chat`/`test_chat`, `ai_runs.conversation_id` без `NOT NULL`); очередь `ai.test-turn`; `TestChatWorld`, `TestChatRunLog`, отчёт, `TestChatRunner` в `AiTurnModule` и worker; `cleanup.run` — `removeOldTestChatTurns` (сутки); API `POST /api/test-chat/turns`, `GET /api/test-chat/turns/:id` (только `admin`; 409 `TEST_CHAT_BUSY`; `timeout` через 5 минут); вкладка «AI → Тестовый чат» (отдельный чанк), «тест» в «Расходе»; «Ошибки → AI» и `ai_failing` — только проходы с диалогом. Основа — `main` 0e17330. Тесты: 3414 → 3449 (файлов 360 → 367; по задачам 3423/363, 3439/365, 3444/366, 3449/367). Основной файл админки: 132 754 → 133 767 байт (`gzip -9`, +1 013), вкладка — свой файл `test-chat-tab-*.js` (`gzip` 3,77 кБ). `e2e-smoke.sh` — `4 passed`, `error lines: 0`. Отступления прогона (каждое — в плане у своего шага): задача 1 — статус `odd` в тесте таблиц вставляется с `finished_at`; `ai_test_turns` добавлена в TRUNCATE `schema.int-spec.ts` и DROP `migrate.int-spec.ts`; drizzle-kit назвал внешние ключи как в плане; задача 2 — `TestChatRunLog.start` пишет `triggerMessageId: null` (id сообщений теста — в памяти, внешний ключ на `messages` отказывал); первый ответ теста с ссылкой на `/privacy` (ожидание теста поиска); `ai.test-turn` в списке обработчиков `worker-queue.int-spec.ts`; задача 3 — `payload: body as object` в тесте API; пайп id прямо в `@Param` (`no-useless-assignment`); задача 4 — `turn === undefined ||` в `TurnOutcome` (тип); второй «Что сделал AI» в тесте — `.at(-1)`; во всех задачах — форматирование `prettier` перенесено в план. Ложные падения общего прогона (отдельно проходят): `ai-knowledge-edit.spec.tsx` (задача 1), `message-sender`, `channel-pipeline`, `waha-pipeline` (задача 4).
  - После выкладки __ (координатор, 2026-__): __ (числа задачи 6 плана: миграций, строк `ai_test_turns`, страница, ход через API, ничего клиентского, расход).''' + '\n'
p.write_text(text)
print('documents updated')
PY
```

Expected: `documents updated`. Прочерки `__` в «Итогах» исполнитель заменяет своими числами (тесты, файлы, размер основного файла, отступления) в этом же шаге; строку «После выкладки» заполняет координатор после задачи 6.

Вывод прогона: `documents updated`; числа исполнителя вписаны прямо в текст скрипта выше (строка «Часть 5b» «Итогов»), так что скрипт плана и карта совпадают.

- [ ] **Step 2: Вписать числа в план**

В `docs/superpowers/plans/2026-10-16-stage-6/05b-test-chat.md` — настоящие строки `Tests`/`Test Files` после каждой задачи (таблица в начале и шаги «Прогнать все проверки»), размер основного файла и отступления прогона.

- [ ] **Step 3: Прогнать все проверки**

Run: `pnpm check`

Expected: код 0; числа — как после задачи 4; `pnpm build` (отдельно) — код 0.

Вывод прогона: `Test Files  1 failed | 366 passed (367)`, `Tests  1 failed | 3448 passed (3449)` — упал только известный ложный `samo-prices.spec.ts › a large answer` (отдельно `59 passed`); `typecheck`, `lint`, `format:check` — код 0; `pnpm build` отдельно — код 0.

- [ ] **Step 4: Коммит**

```bash
git add README.md docs/superpowers/specs/2026-10-05-travel-platform-design.md docs/superpowers/plans/2026-10-16-stage-6/README.md docs/superpowers/plans/2026-10-16-stage-6/05b-test-chat.md
git commit -m "docs(stage-6): the test chat — README (AI, the panel), spec (section 9), the map of stage 6 (row 5b, order, outcomes), the plan of part 5b

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Затем — слияние в `main` (`merge --no-ff`), push, выкладка (workflow «Deploy»), задача 6.

---
### Task 6: После выкладки — координатор (на сервере, только числа и коды)

Выполняет координатор после слияния и выкладки. Ни текстов сообщений, ни ответов модели: только числа, «да/нет» и коды. Команды — от пользователя `deploy` в `/opt/amin` (`cd /opt/amin && sudo -u deploy …`). Для хода через API нужна учётная запись администратора — координатор создаёт временную командой `create-admin` и удаляет её в конце (её строки `ai_test_turns` уходят с ней, проход `ai_runs` остаётся — это учёт).

- [ ] **Step 1: Выкладка и миграция**

Run:

```bash
cd /opt/amin
tail -n 3 deploy.log
sudo -u deploy docker compose exec -T db psql -U amin -d amin -tA -c "select count(*) from drizzle.__drizzle_migrations"
sudo -u deploy docker compose exec -T db psql -U amin -d amin -tA -c "select count(*) from ai_test_turns"
sudo -u deploy docker compose exec -T db psql -U amin -d amin -tA -c "select source, count(*) from ai_runs group by 1 order by 1"
sudo -u deploy docker compose exec -T db psql -U amin -d amin -tA -c "select name from pgboss.queue where name = 'ai.test-turn'"
curl -s -o /dev/null -w '%{http_code} %{content_type}\n' "https://$(grep -o '^DOMAIN=.*' .env | cut -d= -f2)/ai"
```

Expected: `deploy: done: … <коммит> serves`; миграций `41`; строк `ai_test_turns` `0`; `chat|<число>` (строк `test_chat` нет); очередь `ai.test-turn` есть; страница — `200 text/html; charset=utf-8`.

- [ ] **Step 2: Один ход через API**

Run (временный администратор, вход, смена выданного пароля, ход, опрос; выводится только статус, код, числа и имена инструментов):

```bash
cd /opt/amin
EMAIL="coordinator-check-$(date +%s)@example.com"
ISSUED=$(sudo -u deploy docker compose exec -T web node dist/create-admin.js --email "$EMAIL" --name "Coordinator check" 2>&1 | sed -n 's/^Password (shown once, must be changed at first login): //p')
[ -n "$ISSUED" ] && echo "admin created: yes"
NEW="chk-$(openssl rand -hex 12)A1"
BASE="https://$(grep -o '^DOMAIN=.*' .env | cut -d= -f2)"
JAR=$(mktemp)
curl -s -c "$JAR" -b "$JAR" -H 'content-type: application/json' -H "origin: $BASE" -o /dev/null -w 'login: %{http_code}\n' -d "{\"email\":\"$EMAIL\",\"password\":\"$ISSUED\"}" "$BASE/api/auth/login"
curl -s -c "$JAR" -b "$JAR" -H 'content-type: application/json' -H "origin: $BASE" -o /dev/null -w 'password changed: %{http_code}\n' -d "{\"currentPassword\":\"$ISSUED\",\"newPassword\":\"$NEW\"}" "$BASE/api/auth/password"
BEFORE=$(sudo -u deploy docker compose exec -T db psql -U amin -d amin -tA -c "select (select count(*) from customers)||'|'||(select count(*) from conversations)||'|'||(select count(*) from messages)||'|'||(select count(*) from leads)||'|'||(select count(*) from ai_turns)")
echo "before: $BEFORE"
TURN=$(curl -s -c "$JAR" -b "$JAR" -H 'content-type: application/json' -H "origin: $BASE" -d '{"messages":[{"author":"customer","text":"Здравствуйте! Хочу тур в Турцию в марте на неделю, двое взрослых."}]}' "$BASE/api/test-chat/turns")
ID=$(printf '%s' "$TURN" | sed -n 's/.*"id":"\([^"]*\)".*/\1/p'); echo "turn queued: $([ -n "$ID" ] && echo yes || echo no)"
for _ in $(seq 1 90); do sleep 2; OUT=$(curl -s -b "$JAR" "$BASE/api/test-chat/turns/$ID"); case "$OUT" in *'"status":"done"'*|*'"status":"failed"'*) break;; esac; done
printf '%s' "$OUT" | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const t=JSON.parse(s);const r=t.report||{};console.log(JSON.stringify({status:t.status,error:t.error,replyChars:(t.reply||"").length,steps:r.steps,tools:(r.tools||[]).map(x=>x.name+":"+x.status),costUsd:r.costUsd,durationMs:r.durationMs,promptVersions:r.promptVersions,shown:(t.shown||[]).length}))})'
AFTER=$(sudo -u deploy docker compose exec -T db psql -U amin -d amin -tA -c "select (select count(*) from customers)||'|'||(select count(*) from conversations)||'|'||(select count(*) from messages)||'|'||(select count(*) from leads)||'|'||(select count(*) from ai_turns)")
echo "after: $AFTER"
sudo -u deploy docker compose exec -T db psql -U amin -d amin -tA -c "select source, status, conversation_id is null, steps, cost_usd > 0 from ai_runs where source = 'test_chat' order by created_at desc limit 1"
sudo -u deploy docker compose exec -T db psql -U amin -d amin -tA -c "select count(*) from searches where created_at > now() - interval '10 minutes' and conversation_id is null and manager_id is null"
sudo -u deploy docker compose exec -T db psql -U amin -d amin -tA -c "delete from managers where email = '$EMAIL'"
rm -f "$JAR"
```

Expected: `admin created: yes`, `login: 200`, `password changed: 204` (`POST /api/auth/password`), `turn queued: yes`; строка JSON: `status: "done"`, `error: null`, `replyChars > 0`, `steps ≥ 1`, `tools` — например `["search_tours:ok"]` или пустой список (модель спросила даты), `costUsd > 0`, `promptVersions` с `system.role`, `system.sales`, `system.channel.whatsapp`, `system.agency`, `service.greeting`; `before` равно `after` (клиентов, диалогов, сообщений, заявок, ходов не прибавилось); строка `ai_runs` — `test_chat|replied|t|<шаги>|t`; поисков без диалога и менеджера за 10 минут — `1` при вызове `search_tours`, иначе `0`; `DELETE 1`. Если `status: "failed"` с `error: "model_no_key"`/`model_unauthorized` — ключ worker не принят (как и у клиентов): записать код, тревога `openai_key` должна открыться в течение минуты (шаг 3).

- [ ] **Step 3: Через 15 минут — очистка, тревоги, журнал**

Run:

```bash
cd /opt/amin
sudo -u deploy docker compose exec -T db psql -U amin -d amin -tA -c "select count(*) from system_alerts where status = 'open'"
sudo -u deploy docker compose logs --since 20m worker | grep -c '"msg":"test chat turn replied"'
sudo -u deploy docker compose logs --since 20m worker | grep -c '"msg":"test chat turn gave no reply"'
sudo -u deploy docker compose logs --since 20m web worker | grep -c '"level":[5-6][0-9]'
sudo -u deploy docker compose logs --since 20m worker | grep '"msg":"cleanup done"' | tail -1 | grep -o '"testChatTurns":[0-9]*'
sudo -u deploy docker compose exec -T db psql -U amin -d amin -tA -c "select count(*) from ai_test_turns"
```

Expected: открытых тревог `0` (или `openai_key`/`openai_quota`, если шаг 2 кончился таким кодом); `test chat turn replied` — `1`, `gave no reply` — `0`; ошибок уровня 50+ — `0`; `"testChatTurns":0` (строка моложе суток); строк `ai_test_turns` — `0` (ушли с временным администратором). Числа шагов 1–3 — в «Итоги частей» карты этапа (строка «После выкладки» части 5b), коммит в `main`.

---
## Сводка задач

| № | Задача | Файлы (новые / изменённые) | Тесты (ожидаемо) |
| --- | --- | --- | --- |
| 1 | Данные и учёт: контракты, `ai_runs.source` и `ai_test_turns` (миграция `0039_test_chat`), очередь `ai.test-turn`, «Расход» по источнику | новые: `ai-test-chat.ts` (+spec), `0039_test_chat.sql`, снимок, `test-chat-queue.spec.ts`, `test-chat-tables.int-spec.ts`; изменённые: `index.ts`, `ai-usage.ts` (контракты и API), `schema.ts`, `_journal.json`, `ai-run-log.ts`, `ai-trace.ts`, `ai-failures.ts`, `system-readings.ts`, `queues.ts`, 6 тестов | +10 (3 файла) |
| 2 | Ход теста в worker: `TestChatWorld`, `TestChatRunLog`, отчёт, `TestChatRunner`, задача, очистка | новые: `test-chat/{world,run-log,report,report.spec,retention,runner}.ts`, `test-chat-runner.int-spec.ts`; изменённые: `ai-turn.module.ts`, `worker.module.ts`, `cleanup.service.ts` | +16 (2 файла) |
| 3 | API: `POST /api/test-chat/turns`, `GET /api/test-chat/turns/:id` | новые: `test-chat-turns.ts`, `test-chat.controller.ts`, `test-chat-api.int-spec.ts`; изменённый: `ai-admin.module.ts` | +5 (1 файл) |
| 4 | Админка: вкладка «Тестовый чат» (отдельный чанк), тексты, «тест» в «Расходе» | новые: `api/test-chat.ts`, `ai/test-chat-tab.tsx` (+spec); изменённые: `ai-page.tsx`, `ru-ai.ts`, `usage-tab.tsx` | +5 (1 файл); `e2e-smoke.sh` |
| 5 | Документы: README, спецификация §9, карта (строка 5b, порядок, «Итоги»), план | `README.md`, спецификация, карта, `05b-test-chat.md` | — |
| 6 | После выкладки — координатор | — | — |

Итого ожидаемо: `Tests` 3414 → ≈ 3450, `Test Files` 360 → ≈ 367 (исполнитель вписывает настоящие числа).

## Риски и что принято по умолчанию

- **`ai_runs.conversation_id` становится необязательным.** Все чтения проверены планом (задача 1, шаг 7): трасса, «Ошибки → AI», `ai_failing`, «Расход», `spentSince`, стирание данных клиента. Новое чтение `ai_runs`, которое соединит его с `conversations` внутренним соединением, молча потеряет проходы теста — это и нужно; внешнее соединение должно помнить о `null`.
- **Worker убит посреди хода** — строка остаётся `running`; через 5 минут API отдаёт `failed: timeout`, админка перестаёт опрашивать, администратор отправляет снова; очистка удалит строку через сутки. Повтора задачи нет (`retryLimit: 0`): повторный ход стоил бы денег без ведома администратора.
- **Параллельные тесты одной базы:** `test-chat-api.int-spec.ts` ставит настоящие задачи `ai.test-turn`, которые может взять worker другого файла тестов (без ключа — `failed:model_no_key`), поэтому тест смотрит задачу `findLatest` (законченную или нет) и сразу закрывает свои строки; `test-chat-runner.int-spec.ts` на минуту вставляет проход на $1,5 для проверки предела — другие файлы читают предел с запасом (100).
- **Симуляция `create_lead`** даёт `created` по цене поиска без перепроверки у поставщика: администратор видит ветку «заявка оформлена», но не `price_changed`/`unavailable`. Проверка этих веток — `ai-eval` (там они есть).
- **Расход:** тест тратит дневной предел наравне с клиентами (так задано); администратор видит его в «Расходе» с пометкой «тест» и в «Сегодня». Предел исчерпан — тест отвечает `budget`, как и клиентам.
- **Размер основного файла админки** растёт на тексты `ru-ai.ts` (≈ 1 КБ `gzip`); код вкладки — отдельный файл. Если понадобится, тексты переносятся в пространство имён по образцу `ru-knowledge.ts` (тогда нужна правка `i18n.ts`).
