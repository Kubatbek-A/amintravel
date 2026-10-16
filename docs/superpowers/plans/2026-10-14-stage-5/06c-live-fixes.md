# Этап 5, часть 6c. Исправления по живому тесту владельца (2026-10-15): очередь, сообщение после новой привязки, язык, оплата, «Обновить», непрочитанные, имя клиента — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ] `) syntax for tracking.

**Основа — вершина части 6b `ad5a221`** (ветка `stage-5-part-6b`, на проверке; миграция `0034`; 35 миграций; `Tests  3103 passed (3103)`, `Test Files  306 passed (306)` — отчёт автора 6b). Рабочая ветка `stage-5-part-6c` (worktree `$S/s5p6c-run`). Миграция части — **`0035_customer_name`**. После слияния 6b координатор переносит ветку: `git rebase --onto main ad5a221 stage-5-part-6c` (общие с 6b файлы — ниже).

**Goal:** Исправить то, что владелец нашёл в живом тесте 2026-10-15 (диагнозы координатора: очередь и привязка, язык; замечания 7–12): очередь `webhook.process` разбирается пачками, без 2-секундных пауз; сообщение клиента, полученное до новой привязки номера и разобранное после неё, не теряется, а каждый отброс виден в журнале; язык ответа — по просьбе клиента или по самому новому понятному сообщению; распознавание речи получает подсказку «русский или кыргызский, кириллицей»; вопросы об оплате и бронировании AI отвечает по правилам агентства и базе знаний; «Обновить» не спотыкается о файлы удалённых сообщений; у «Диалогов» в меню — число непрочитанных диалогов; менеджер задаёт имя клиента.

**Architecture:** `JobRunner` — `batchSize`/`burstWhenBatchFull` по `QueueDefinition.batchSize`, ошибка задания — `JobResult` `failed`, а не исключение. `StoredChannelEvent.receivedAt` → `WahaEventReader` (`isHistory`), обновление `dropped` с причиной → строка журнала процессора. `ai-context.ts`: `askedLanguageOf`, `languageOfText`, `languageOf`. `STT_PROMPT`. `AI_RULES` и описания `handoff_to_human`/`get_offer_details`. `ConversationRefresher` (`isNull(deleted_at)`, `refresh step failed`), `MessageChanges.recordRevoke` (`gone:` для несохранённых файлов), `ChannelCallError.status`. Миграция `0035`: `customers.manual_name`, частичный индекс `conversations_unread_idx`. API: `GET /api/conversations/unread`, `PUT /api/customers/:id/name`, `customer.manualName`. Админка: бейдж в `AppLayout` (ключ под `conversationListsKey`), `CustomerNameEditor`, `customerTitle`.

**Tech Stack:** то же, что в частях 1–6b (Node.js 24, TypeScript 6, NestJS 12, zod 4.6, Drizzle 0.45, drizzle-kit 0.31, PostgreSQL 18, pg-boss 12.36, Vitest 5, React/Mantine). Новых зависимостей, сервисов и переменных окружения нет.

**Spec:** `docs/superpowers/specs/2026-10-05-travel-platform-design.md` — разделы 4 (`customers`), 8 (история до подключения), 10 (`webhook.process`). Карта этапа: `docs/superpowers/plans/2026-10-14-stage-5/README.md` — разделы 4, 5, 7, 10. Порядок работы — `docs/superpowers/PROCESS.md`.

**Откуда взят код плана.** Текст плана написан сразу с полным кодом по вершине 6b `ad5a221` и диагнозам координатора (файлы и строки — в задачах); код отдельно не собирался и не запускался до плана. Числа сервера — только счётными запросами (`whatsapp_session.connected_at` = 2026-10-15 19:40:31; событий `message.any` без сообщения — одно вне шапок альбомов: получено 19:35:14, через 1 с после написания; `system.agency` v2 начинается с заглушки `0029`, `system.sales` v1 содержит п. 6 из `0023`); тексты, телефоны и LID не читались. Затем план применён **один раз** к рабочей ветке задача за задачей (`apply-step.mjs`: файлы — ровно как в блоках, скрипты — как написаны), коммит на задачу; строки `Tests`, `Test Files`, описания падений и вывод drizzle-kit ниже — из этого прогона. Блоки выровнены Prettier до прогона (только переносы строк). Отступления прогона — исправлены в тексте плана, файлы записаны из плана заново: (1) задача 1: первый прогон `worker-queue.int-spec.ts` с пачками упал — pg-boss отдаёт пачку в порядке, в каком `UPDATE … RETURNING` вернул строки (12 заданий пришли как 0, 2, 3, 1, 4, 9, 8, …), а не по `created_on`; в план добавлены `inSentOrder` и её тест, `job-runner.ts` и `job-runner.spec.ts` записаны из плана заново, скрипт шага 4 повторён на нетронутом `queues.ts`, шаг 3 («падают») — повторён с новым тестом; (2) задача 2: полный `pnpm check` нашёл тест `waha-gows-forms.int-spec.ts`, ждавший `[]` для группы, статусов и канала — его правка добавлена в скрипт шага 1 (и строка в проверку основы задачи 1), тесты и код записаны заново из исходных файлов, шаги 1–4 повторены; (3) задача 3: «по киргизски» не находилось — в выражении просьбы было `к[ыи]ргызски` (вторая гласная — только «ы»); исправлено на `к[ыи]рг[ыи]зски`, скрипт шага 3 повторён на нетронутых файлах; (4) задача 3: `eslint` — лишнее приведение `as ActivePrompts` в `ai-language.spec.ts` (`no-unnecessary-type-assertion`): убрано из плана, файл записан из плана заново; (5) задача 7: полный `pnpm check` — `schema.int-spec.ts › has the indexes …` перечисляет все индексы базы; новый `conversations_unread_idx` добавлен в его список правкой в скрипт шага 1 (и строка в проверку основы задачи 1); `migrate.int-spec.ts` взят из коммита заново, скрипт шага 1 повторён; (6) задача 8: тест журнала `customer-name-api.int-spec.ts` брал первую строку `customer named` в файле (её написал предыдущий тест) — поиск сужен по `customerId`, файл записан из плана заново. Ложные падения полного `pnpm check` на медленной машине (отдельно проходят, затем `pnpm build` — код 0): `samo-prices.spec.ts › a large answer` в задачах 1, 3, 5, 7, 8, 9; `waha-pipeline.int-spec.ts › answers in the order of a person` в задаче 1; `openai-model-client.spec.ts › takes nothing from the environment` (HTTP 500 подставного сервера) в первом прогоне задачи 2; перегрузка машины в задаче 6 (20 тестов четырёх файлов; повторный полный прогон — без падений). Шаги «тесты падают» и «тесты проходят» запускают только файлы задачи, весь набор — в `pnpm check` каждой задачи.

**Решения части** (направление — решения владельца в задании координатора; подробности выбраны здесь):

| Что | Значение | Где |
| --- | --- | --- |
| Пачка `webhook.process` | 25 событий за выборку, следующая — сразу, пока пачки полные (`burstWhenBatchFull`, pg-boss 12.36); по порядку, одна выборка за раз; ошибка — только это событие | задача 1 |
| История до привязки | отброс, только если написано до привязки **и** не «живое сообщение прежней привязки» (пришло до привязки, не позже 10 минут после написания) | задача 2 |
| Журнал отбросов | `channel event applied` с `update: dropped`, `outcome`: `before-connection` / `unknown-chat`; только для `message.any` | задача 2 |
| Язык хода | просьба клиента (самая новая) → самое новое из 5 сообщений, где язык понятен (ң/ө/ү или кыргызское слово — `ky`, 8+ русских букв — `ru`) → сохранённый язык; `extract_language` не используется | задача 3 |
| Подсказка STT | «на русском или кыргызском языке… кириллицей… без перевода» + кыргызские слова; `languages` не передаётся | задача 4 |
| Оплата и бронирование | `AI_RULES`: отвечать по правилам агентства и базе знаний, передавать — если ответа нет; `cannot_help` — принять оплату, скидка, документы; кеш промпта меняется один раз | задача 5 |
| Промпты администратора | `system.sales` п. 6 и первый абзац `system.agency` — правит владелец (точные тексты — в карте этапа); миграцией не меняются | задача 10 |
| «Обновить» | файлы удалённых сообщений не запрашиваются; удаление помечает несохранённые файлы `gone: the message was deleted`; шаг — `refresh step failed` с видом, ошибкой и HTTP-статусом | задача 6 |
| Непрочитанные | число **диалогов** (`unread_count > 0`), частичный индекс; бейдж обновляется существующими событиями realtime (ключ под списками), без опроса | задачи 7–9 |
| Имя клиента | `customers.manual_name`, 1–100 символов, одна строка; менеджер и админ; показ: ручное → книга → как назвался → WhatsApp → номер; пустое — к автоматическому; в журнале — без имени | задачи 7–9 |
| Не делать (решение владельца) | звук и уведомления на новые сообщения (п. 8), `sendSeen` при открытии диалога (п. 10) | — |

**Общие с частью 6b файлы** (правки обеих частей — в разных местах; при `rebase` на `main` после слияния 6b конфликт возможен, только если исправления проверки 6b тронут те же строки): `apps/api/src/db/schema.ts` (6b — `supplier_hotel_details`; 6c — `customers`, индекс `conversations`), `apps/api/drizzle/meta/_journal.json` и `apps/api/test/migrate.int-spec.ts` (0035 после 0034 — если 6b добавит вторую миграцию, номер 0035 придётся сдвинуть), `apps/api/src/ai/ai-tools.ts` (6b — `get_offer_details`: адрес и удобства; 6c — последнее предложение того же описания и `handoff_to_human`), `apps/admin/src/i18n/ru.ts`, `README.md`, спецификация и карта этапа 5.

**Сколько тестов проходит после каждой задачи** (полный `pnpm check` этого прогона; ложные падения медленной машины перезапущены отдельно). До части — `Tests  3103 passed (3103)` и `Test Files  306 passed (306)`:

| После задачи | `Tests` и `Test Files` |
| --- | --- |
| 1 | 3108 и 306 |
| 2 | 3114 и 307 |
| 3 | 3122 и 308 |
| 4 | 3123 и 308 |
| 5 | 3125 и 309 |
| 6 | 3127 и 309 |
| 7 | 3130 и 310 |
| 8 | 3137 и 312 |
| 9 | 3143 и 314 |
| 10 | 3143 и 314 |

Числа таблицы — прогон автора на основе 6b `ad5a221`. На ветке после `rebase` на `main` `8f7e3e1` и исправлений проверки на 3 теста больше: 2 теста исправлений 6b (уже в `main`) и 1 тест пачки с истёкшим сроком (задача 1). Итог ветки — `Tests  3146 passed (3146)`, `Test Files  314 passed (314)` (в полном прогоне упали два известных ложных, `samo-prices.spec.ts › a large answer` и `manager-actions.spec.tsx`; отдельно проходят — 71 тест).

**Часть готова, когда** задачи 1–10 закоммичены в рабочую ветку, `pnpm check` из корня завершается с кодом 0, `pnpm --filter @amin/api db:check` — без замечаний, `pnpm build && bash scripts/e2e-smoke.sh` — без ошибок (админка: бейдж, имя), `check-files.mjs` — 0 расхождений. **Выкладка:** новых переменных и сервисов нет; миграция `0035` — при выкладке как обычно (столбец без умолчания и частичный индекс на `conversations` — доли секунды). **После выкладки** — координатор: «Обновить» в диалоге владельца возвращает сообщение 2026-10-15 19:35 (см. «Переносы из части 6c»); владелец правит два промпта. **Откат образа:** старый образ не читает `manual_name` (столбец и индекс ему не мешают), берёт задания `webhook.process` по одному, снова отбрасывает сообщение прежней привязки; данные откат не портит.

## Global Constraints

Правила этапов 1–4 и частей 1–6b этапа 5 действуют полностью. К ним добавляются:

1. **Безопасность, дословно от владельца:** «AI не должен напрямую получать supplier credentials. AI не должен напрямую обращаться к внешним API. AI работает только через наши backend tools.» Часть не даёт AI новых инструментов и данных.
2. **Личные данные в журнале:** строки `channel event applied` (`dropped`), `refresh step failed`, `customer named` — только наши id, вид, причина, имя и код ошибки, HTTP-статус; ни текста, ни номера, ни LID, ни имени клиента, ни адреса WAHA.
3. **Тесты не обращаются к WAHA, поставщикам и OpenAI** (подставные клиенты); `.env`, `/opt/amin/.env` и `connections.md` не читаются.
4. **Миграция `0035` выдерживает повторный запуск** и ничего не теряет.
5. **Порядок событий канала** не меняется: один worker, одна выборка за раз, задания пачки — одно за другим в порядке поступления.

## Review Focus

1. **Очередь** (Task 1): `perJobResults` и `failed` вместо исключения (сериализация ошибки, повторы, dead letter), `burstWhenBatchFull`, порядок, срок пачки.
2. **История** (Task 2): `isHistory` — граница 10 минут, `receivedAt` без значения, отложенная запись `connected_at`; что вернёт «Обновить».
3. **Язык** (Task 3): регулярные выражения просьб (ложные срабатывания: «гид говорит на русском?»), кыргызские слова, порог 8 букв, `ai-eval`.
4. **Оплата** (Task 5): текст `AI_RULES`, кеш — один раз; тексты владельцу.
5. **«Обновить»** (Task 6): транзакция `recordRevoke`, гонка с `MediaFetcher`, журнал шага.
6. **Миграция и API** (Tasks 7–8): индекс используется, маршрут `unread` до `:id`, права, `updated_at` диалогов и событие realtime, журнал без имени.
7. **Админка** (Task 9): ключ бейджа под списками, запросы только для активного менеджера, форма имени.

---
### Task 1: Очередь `webhook.process` — пачками, без пауз, по порядку; ошибка одного события — только его повтор

Диагноз (координатор, 2026-10-15): `JobRunner` берёт задания по одному (`batchSize` по умолчанию — 1) и ждёт 2 с между выборками (`QUEUE_POLL_SECONDS`); разбор события — 3–12 мс. После перезапуска сессии WAHA прислала 351 квитанцию: они разбирались 11–12 минут, а сообщение клиента и квитанции ответов менеджера за ними ждали по 7–10 минут.

- **Пачки.** `QueueDefinition.batchSize` (новое; по умолчанию 1). `webhookProcessQueue` — `WEBHOOK_PROCESS_BATCH` = 25. `JobRunner` передаёт `batchSize` и, если он больше 1, `burstWhenBatchFull: true` (pg-boss 12.36, `JobPollingOptions`: пока выборка приходит полной, следующая — сразу, без паузы; первая неполная возвращает обычный опрос). 351 событие — 15 выборок подряд, доли секунды разбора каждая.
- **Порядок.** Как и раньше, `webhook.process` разбирает один процесс worker, одна выборка за раз (`localConcurrency` 1); pg-boss **выбирает** задания по `priority desc, created_on`, но пачку **отдаёт** в том порядке, в каком её вернул `UPDATE … RETURNING`, — то есть в произвольном (прогон: 0, 2, 3, 1, 4, 9, …); поэтому `JobRunner` сортирует пачку так же — `inSentOrder` (приоритет, затем `createdOn`) — и выполняет задания строго одно за другим (`for … await`). Два события одного чата не обгоняют друг друга. Кандидат выкладки (`AMIN_RELEASE_CHECK`) заданий не берёт.
- **Ошибка одного события.** `run` больше не бросает исключение (брошенное — по документации pg-boss — роняет всю пачку): возвращает `{ status: 'failed', output: error }` — pg-boss хранит ошибку так же (`serializeError`) и повторяет только это задание, остальные завершаются. Повторённое задание старше остальных — следующая выборка отдаёт его первым (как и раньше, повтор идёт через 5–40 с).
- **Срок пачки.** pg-boss даёт пачке срок самого долгого задания (`expireInSeconds` 60): 25 × ~10 мс — с большим запасом.

Другие очереди не меняются (`batchSize` не задан — по одному, без `burst`).

**Files:**
- Modify: `apps/api/src/worker/job-runner.ts`, `apps/api/src/worker/job-runner.spec.ts` (замена целиком), `apps/api/src/queue/queues.ts` (правка скриптом)
- Test: `apps/api/src/worker/job-runner.spec.ts`; `apps/api/src/queue/queues.spec.ts`, `apps/api/test/worker-queue.int-spec.ts` (правка скриптом)

**Interfaces:**
- Produces: `QueueDefinition.batchSize?`; `WEBHOOK_PROCESS_BATCH` (25); `inSentOrder(jobs)` (`job-runner.ts`).

- [ ] **Step 1: Убедиться, что основа — та, на которой написан план**

Файлы, которые план меняет правкой скриптом или заменяет, должны быть такими, как в `ad5a221` (вершина части 6b): иначе правка потеряет чужие изменения.

Run:

```bash
while read -r hash file; do [ "$(git hash-object "$file")" = "$hash" ] || echo "ОТЛИЧАЕТСЯ: $file"; done <<'EOF2'
07683dea8cda1bae5d0a8847a566434858b9a686 apps/api/src/worker/job-runner.ts
b763a95379e77703b0aa3f1d54bffd3bf6cd8b05 apps/api/src/worker/job-runner.spec.ts
1f04eba8261ad4d41cb249760ed805b4c629eff1 apps/api/src/queue/queues.ts
3703e2368127d3476f3096a508a6c8c1e5c7d23b apps/api/src/queue/queues.spec.ts
44cde2295135a340b9238aa8a885c3b5847fba58 apps/api/test/worker-queue.int-spec.ts
46a86371aa02d87894c6d2cf38d207b2b0c8804f apps/api/src/channels/channel-gateway.ts
f4c7c14544efb7b48929db27b923cf16fc4fabb2 apps/api/src/channels/channel-event-processor.ts
1c8cfcbabf50a17e39e7a41c97f6abbef37ba8d4 apps/api/src/channels/whatsapp/waha-events.ts
5a4b70ca9c7c353f90b7a17ec7ca49d4c7e33fa4 apps/api/test/waha-events.int-spec.ts
6845a91c816f64b7ce6da26d2e547c3f3e86a84c apps/api/test/waha-gows-forms.int-spec.ts
09d4da18b9e23671a0ac514266babc3a3bfbcc80 apps/api/test/schema.int-spec.ts
a46e1e885b8acf7a1330c70731bd3cba6da52f93 apps/api/test/conversation-refresh.int-spec.ts
bb98f3fd3b42a2724d9134c3bcf9b611f3a3f99b apps/api/src/ai/ai-context.ts
df51f879284db3c3a07d8f9e4a4db2b09bd171b4 apps/api/src/ai/eval/eval-checks.ts
f21d5d9a2309cca1b47b340e728b50b4bfbb5466 apps/api/src/ai/eval/ai-eval.spec.ts
a9fbe035cfdf439723a45ccd03bc33ddf1eef5fd apps/api/src/media/speech-to-text.ts
7a8f8c3352a34d8cdfd60158ae694ba3b327247e apps/api/src/media/speech-to-text.spec.ts
e65926caef03ddba6997f71809bace2b92e52b03 apps/api/src/ai/ai-tools.ts
cc75ff7eff30e9c77910118d81dd7e8728a4874f apps/api/src/channels/whatsapp/conversation-refresh.ts
294ca0845a9aab272e4ea05132e6800189f984b9 apps/api/src/conversations/message-changes.ts
f7e546f55a29fb1137020bbcb03a8799b593cba2 apps/api/test/message-changes.int-spec.ts
11841c661bee39eec1f24853f47f09ac3fa0c591 apps/api/src/db/schema.ts
0b324befa53e4372218c5828d0be41e9aa83d66d apps/api/test/migrate.int-spec.ts
3fce199983faad167300e1be73815f32a4b03ab1 apps/api/drizzle/meta/_journal.json
089e7c2a1f77d0b8806214c88649a5a15a2e537d packages/contracts/src/conversations.ts
b8f85ee6bda3fc6d56f964285a795c93ae21b227 apps/api/src/conversations/conversations-reader.ts
7d6fa9900a0bcde4d41b21cbb2a1426b71068a72 apps/api/src/conversations/conversations.controller.ts
e7d47955a7f6df17f559934e456fb6b6db40fe21 apps/api/src/conversations/conversations-admin.module.ts
86d70d171f16a5d0b909b3b843ae5b11319814e3 apps/api/test/conversations-api.int-spec.ts
56472893047b1353eb9a173d9db001b51be65a9b apps/admin/src/test/conversations.ts
fe47661426ef237982e3fca1102ebcef3bbf8714 apps/admin/src/api/conversations.ts
449cf386b08d9c19e341dc7b983b903ff7b8ed05 apps/admin/src/conversations/use-conversations.ts
199bae75373522157556618d3e8d28c74820fc27 apps/admin/src/layout/app-layout.tsx
11ce8eaebae780b56943749dfd4316812f5f3b3c apps/admin/src/conversations/conversation-text.ts
20b7ca7714ccfe75584a957da90dc86d1599dc18 apps/admin/src/pages/conversation-page.tsx
11f5a7ca5eab1eb64a455217c238da894cd7688f apps/admin/src/i18n/ru.ts
9cbc026d45d633a72ea24a3bacde59b5a5254fa1 README.md
582ff0957d3b89a49491a80244bb88f3158a8361 docs/superpowers/specs/2026-10-05-travel-platform-design.md
605653a1acbdcd1902884e03c02dcfbb407be2c3 docs/superpowers/plans/2026-10-14-stage-5/README.md
EOF2
echo checked
```

Expected: одна строка `checked`, ни одной `ОТЛИЧАЕТСЯ`.

- [ ] **Step 2: Написать падающие тесты**

Замените содержимое `apps/api/src/worker/job-runner.spec.ts` целиком на:

```ts
import type { PinoLogger } from 'nestjs-pino';
import type { JobResult, JobWithMetadata, PgBoss } from 'pg-boss';
import { describe, expect, it } from 'vitest';
import type { AppConfig } from '../config/config.js';
import { defineQueue, type QueueDefinition } from '../queue/queues.js';
import { inSentOrder, type JobHandler, jobHandler, JobRunner } from './job-runner.js';

type BatchHandler = (jobs: JobWithMetadata[]) => Promise<JobResult[]>;

/** A boss that records what each queue is worked with, and keeps the handler of each. */
function recordingBoss() {
  const works: { name: string; options: Record<string, unknown> }[] = [];
  const batches = new Map<string, BatchHandler>();
  const boss = {
    work: (name: string, options: Record<string, unknown>, handler: BatchHandler) => {
      works.push({ name, options });
      batches.set(name, handler);
      return Promise.resolve('worker');
    },
    schedule: () => Promise.resolve(),
  } as unknown as PgBoss;
  return { boss, works, batches };
}

const logger = {
  info: () => undefined,
  warn: () => undefined,
  error: () => undefined,
} as unknown as PinoLogger;

async function started(boss: PgBoss, handlers: JobHandler[]): Promise<void> {
  await new JobRunner(
    boss,
    handlers,
    { queuePollSeconds: 1 },
    { AMIN_RELEASE_CHECK: false } as AppConfig,
    logger,
  ).onApplicationBootstrap();
}

/** A job of `queue` as pg-boss hands it over, sent at `second`, on its first attempt of four. */
const jobOf = (queue: string, id: string, second: number) =>
  ({
    id,
    name: queue,
    data: {},
    priority: 0,
    createdOn: new Date(Date.UTC(2026, 9, 15, 19, 35, second)),
    retryCount: 0,
    retryLimit: 3,
  }) as unknown as JobWithMetadata;

describe('the job runner', () => {
  it('works each queue with as many jobs at once as the queue allows, one by default', async () => {
    const { boss, works } = recordingBoss();
    const plain = defineQueue<object>('test.plain', {});
    const wide: QueueDefinition<object> = {
      ...defineQueue<object>('test.wide', {}),
      concurrency: 3,
    };

    await started(boss, [
      jobHandler(plain, () => Promise.resolve()),
      jobHandler(wide, () => Promise.resolve()),
    ]);

    expect(
      works.map(({ name, options }) => ({ name, localConcurrency: options['localConcurrency'] })),
    ).toEqual([
      { name: 'test.plain', localConcurrency: 1 },
      { name: 'test.wide', localConcurrency: 3 },
    ]);
  });

  it('fetches a queue in batches when it says so, and the next batch at once while they come full', async () => {
    const { boss, works } = recordingBoss();
    const plain = defineQueue<object>('test.plain', {});
    const batched: QueueDefinition<object> = {
      ...defineQueue<object>('test.batched', {}),
      batchSize: 25,
    };

    await started(boss, [
      jobHandler(plain, () => Promise.resolve()),
      jobHandler(batched, () => Promise.resolve()),
    ]);

    expect(
      works.map(({ name, options }) => ({
        name,
        batchSize: options['batchSize'],
        burstWhenBatchFull: options['burstWhenBatchFull'],
        perJobResults: options['perJobResults'],
      })),
    ).toEqual([
      { name: 'test.plain', batchSize: 1, burstWhenBatchFull: false, perJobResults: true },
      { name: 'test.batched', batchSize: 25, burstWhenBatchFull: true, perJobResults: true },
    ]);
  });

  it('runs a batch one job after another in the order sent, whatever order it came in; a failing job fails alone', async () => {
    const { boss, batches } = recordingBoss();
    const batched: QueueDefinition<object> = {
      ...defineQueue<object>('test.batched', {}),
      batchSize: 3,
    };
    const ran: string[] = [];
    const failure = new Error('the second fails');
    let running = 0;
    await started(boss, [
      jobHandler(batched, async (job) => {
        running += 1;
        expect(running).toBe(1);
        ran.push(job.id);
        await Promise.resolve();
        running -= 1;
        if (job.id === 'b') throw failure;
        return { done: job.id };
      }),
    ]);

    // pg-boss hands a batch over in the order its UPDATE returns the rows.
    const results = await batches.get('test.batched')!([
      jobOf('test.batched', 'c', 3),
      jobOf('test.batched', 'a', 1),
      jobOf('test.batched', 'b', 2),
    ]);

    expect(ran).toEqual(['a', 'b', 'c']);
    expect(results).toEqual([
      { id: 'a', status: 'completed', output: { done: 'a' } },
      { id: 'b', status: 'failed', output: failure },
      { id: 'c', status: 'completed', output: { done: 'c' } },
    ]);
  });

  it('stops a batch whose time is over: the rest are retried, and must not run beside the retries', async () => {
    const { boss, batches } = recordingBoss();
    const batched: QueueDefinition<object> = {
      ...defineQueue<object>('test.batched', {}),
      batchSize: 2,
    };
    const ran: string[] = [];
    await started(boss, [
      jobHandler(batched, (job) => {
        ran.push(job.id);
        return Promise.resolve({ done: job.id });
      }),
    ]);
    const expired = { ...jobOf('test.batched', 'b', 2), signal: AbortSignal.abort() };

    const results = await batches.get('test.batched')!([jobOf('test.batched', 'a', 1), expired]);

    expect(ran).toEqual(['a']);
    expect(results).toEqual([{ id: 'a', status: 'completed', output: { done: 'a' } }]);
  });

  it('orders a batch by priority, then by the time each job was sent', () => {
    const job = (id: string, priority: number, second: number) => ({
      id,
      priority,
      createdOn: new Date(Date.UTC(2026, 9, 15, 19, 35, second)),
    });

    expect(
      inSentOrder([job('late', 0, 9), job('urgent', 5, 9), job('early', 0, 1)]).map((j) => j.id),
    ).toEqual(['urgent', 'early', 'late']);
  });
});
```

Run:

```bash
python3 - <<'PY'
from pathlib import Path

QUEUES = Path('apps/api/src/queue/queues.spec.ts')
WORKER = Path('apps/api/test/worker-queue.int-spec.ts')
edits = [
    (QUEUES, "  WEBHOOK_PROCESS_QUEUE,\n", "  WEBHOOK_PROCESS_BATCH,\n  WEBHOOK_PROCESS_QUEUE,\n"),
    (
        QUEUES,
        """    expect(webhookProcessQueue.options).toEqual({ ...QUEUE_DEFAULTS, expireInSeconds: 60 });
  });
""",
        """    expect(webhookProcessQueue.options).toEqual({ ...QUEUE_DEFAULTS, expireInSeconds: 60 });
  });

  it('reads the channel events 25 at a time, and takes every other queue one job at a time', () => {
    expect(webhookProcessQueue.batchSize).toBe(WEBHOOK_PROCESS_BATCH);
    expect(WEBHOOK_PROCESS_BATCH).toBe(25);
    expect(
      APP_QUEUES.filter((queue) => queue.batchSize !== undefined).map((queue) => queue.name),
    ).toEqual([WEBHOOK_PROCESS_QUEUE]);
  });
""",
    ),
    (
        WORKER,
        "import { DEAD_LETTER_QUEUE, defineQueue } from '../src/queue/queues.js';\n",
        "import { DEAD_LETTER_QUEUE, defineQueue, type QueueDefinition } from '../src/queue/queues.js';\n",
    ),
    (
        WORKER,
        "const counting = defineQueue<{ n: number }>('test.counting', { retryLimit: 0 });\n",
        """const counting = defineQueue<{ n: number }>('test.counting', { retryLimit: 0 });
/** Taken five at a time (stage 5, part 6c); a job that fails is retried at once. */
const batched: QueueDefinition<{ n: number }> = {
  ...defineQueue<{ n: number }>('test.batched', { retryLimit: 1, retryDelay: 0 }),
  batchSize: 5,
};
""",
    ),
    (
        WORKER,
        "  let slowFinished = false;\n",
        """  let slowFinished = false;
  /** Each run of a batched job: its number and its attempt (0 — the first). */
  const batchedRuns: { n: number; retry: number }[] = [];
""",
    ),
    (
        WORKER,
        "    jobHandler(counting, (job) => Promise.resolve({ counted: job.data.n })),\n",
        """    jobHandler(counting, (job) => Promise.resolve({ counted: job.data.n })),
    jobHandler(batched, (job) => {
      batchedRuns.push({ n: job.data.n, retry: job.retryCount });
      return job.data.n === 3 && job.retryCount === 0
        ? Promise.reject(new Error('the fourth fails once'))
        : Promise.resolve();
    }),
""",
    ),
    (
        WORKER,
        "    for (const definition of [echo, flaky, slow, lasting, counting]) {\n",
        "    for (const definition of [echo, flaky, slow, lasting, counting, batched]) {\n",
    ),
    (
        WORKER,
        "        counting.name,\n      ].sort(),\n",
        "        counting.name,\n        batched.name,\n      ].sort(),\n",
    ),
    (
        WORKER,
        "  it('writes the heartbeat file on every beat', async () => {\n",
        """  it('takes a batched queue in batches, in the order sent; a failing job is retried alone', async () => {
    const ids: string[] = [];
    for (let n = 0; n < 12; n += 1) ids.push((await queue.enqueue(batched, { n }))!);

    await vi.waitFor(
      async () => {
        const jobs = await boss.findJobs(batched.name);
        expect(jobs.filter((job) => job.state === 'completed')).toHaveLength(12);
      },
      { timeout: 10_000, interval: 200 },
    );

    // Each job ran once in the order sent; the one that failed, once more.
    const first = batchedRuns.filter((run) => run.retry === 0).map((run) => run.n);
    expect(first).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
    expect(batchedRuns.filter((run) => run.retry > 0)).toEqual([{ n: 3, retry: 1 }]);
    const ours = (entry: Record<string, unknown>) => ids.includes(entry['jobId'] as string);
    const failures = entries('job failed').filter(ours);
    expect(failures).toHaveLength(1);
    expect(failures[0]).toMatchObject({ level: 40, jobId: ids[3], attempt: 1, attempts: 2 });
  });

  it('writes the heartbeat file on every beat', async () => {
""",
    ),
]
# Each edit: the file, the text found exactly once, and what it becomes. Nothing is written on a miss.
texts = {}
for path, old, new in edits:
    text = texts.get(path) or path.read_text()
    if text.count(old) != 1:
        raise SystemExit(f'{path}: {text.count(old)} places for {old[:60]!r}')
    texts[path] = text.replace(old, new)
for path, text in texts.items():
    path.write_text(text)
print('tests updated')
PY
```

Expected: `tests updated`.

- [ ] **Step 3: Убедиться, что тесты падают**

Run: `pnpm vitest run apps/api/src/worker/job-runner.spec.ts apps/api/src/queue/queues.spec.ts apps/api/test/worker-queue.int-spec.ts`

Expected: FAIL — четыре из 27: `queues.spec.ts` — `expected undefined to be 25` (у очереди нет `batchSize`); `job-runner.spec.ts` — пачки (`expected [ { name: 'test.plain', …(3) }, …(1) ] to deeply equal …`: `batchSize` и `burstWhenBatchFull` не передаются), пачка с ошибкой (`Error: the second fails` — исключение роняет пачку целиком) и `TypeError: inSentOrder is not a function`. Новый тест `worker-queue.int-spec.ts` проходит и до кода: по одному заданию за выборку порядок и повтор одного задания были и раньше — тест сторожит их при пачках (первый прогон с пачками без сортировки упал именно на нём, см. отступления). `Test Files  2 failed | 1 passed (3)`, `Tests  4 failed | 23 passed (27)`.

- [ ] **Step 4: Брать события пачками**

Замените содержимое `apps/api/src/worker/job-runner.ts` целиком на:

```ts
import { Inject, Injectable, type OnApplicationBootstrap } from '@nestjs/common';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import type { JobResult, JobWithMetadata, PgBoss } from 'pg-boss';
import type { AppConfig } from '../config/config.js';
import { InjectConfig } from '../config/config.module.js';
import { QUEUE } from '../queue/queue.module.js';
import { APP_SCHEDULES, type QueueDefinition } from '../queue/queues.js';
import { TerminalJobError } from '../queue/terminal-job-error.js';

/**
 * The code behind one queue: receives one job at a time; throwing fails the attempt (a
 * TerminalJobError fails the job for good and dead-letters it). What it gives back, an object, is
 * kept as the output of the completed job (QueueService.findJob): counts, never personal data. A job that runs longer than its
 * queue's `expireInSeconds` is failed and retried while this call may still be running: long work
 * checks `job.signal` (aborted at that moment) and stops. Every handler must be idempotent — a
 * retry, or a job that outlived the worker's shutdown, runs it again.
 */
export interface JobHandler<TData extends object = object> {
  queue: QueueDefinition<TData>;
  // A method, not a function-typed property: a handler of a specific data type must be
  // assignable to the list of handlers of any data type.
  handle(job: JobWithMetadata<TData>): Promise<unknown>;
}

/** Pairs a queue with its code, keeping the job data typed as the queue declares it. */
export function jobHandler<TData extends object>(
  queue: QueueDefinition<TData>,
  handle: (job: JobWithMetadata<TData>) => Promise<unknown>,
): JobHandler<TData> {
  return { queue, handle };
}

/**
 * Whether no retry follows if this attempt fails: the handler then records the failure where the
 * user sees it (a message `failed`) before the job goes to the dead-letter queue.
 */
export function isLastAttempt(job: { retryCount: number; retryLimit: number }): boolean {
  return job.retryCount >= job.retryLimit;
}

/**
 * The jobs of a batch in the order pg-boss picks them — higher priority first, then the older one
 * first (`created_on`): it picks the oldest, but hands a batch over in the order its UPDATE returns
 * the rows, which is none in particular (stage 5, part 6c: twelve jobs came 0, 2, 3, 1, 4, 9, …). A
 * retried job is older than the rest and comes first, as pg-boss would fetch it.
 */
export function inSentOrder<T extends { priority: number; createdOn: Date }>(
  jobs: readonly T[],
): T[] {
  return [...jobs].sort(
    (a, b) => b.priority - a.priority || a.createdOn.getTime() - b.createdOn.getTime(),
  );
}

/** The handlers this worker process runs: the application's, plus a test's own. */
export const JOB_HANDLERS = Symbol('JOB_HANDLERS');
export const JOB_RUNNER_OPTIONS = Symbol('JOB_RUNNER_OPTIONS');

/**
 * What `work()` gets. The literal `true`s give the handler `JobWithMetadata` and make it answer one
 * `JobResult` per job, which is how a job goes to the dead-letter queue without its retries — and
 * how one job of a batch fails alone.
 */
interface JobRunnerWorkOptions {
  pollingIntervalSeconds: number;
  localConcurrency: number;
  batchSize: number;
  burstWhenBatchFull: boolean;
  includeMetadata: true;
  perJobResults: true;
}

export interface JobRunnerOptions {
  /** Between polls of an idle queue, in seconds. Tests shorten it. */
  queuePollSeconds: number;
}

/**
 * Registers every handler with the boss once the queue has started (QueueModule is global, and
 * NestJS bootstraps global modules before the others, in their `imports` order), then the
 * recurring schedules. Logs each job's outcome with its id, queue and attempt — never its data,
 * which may hold personal information.
 *
 * A queue that says so (`QueueDefinition.batchSize`, stage 5, part 6c) is fetched in batches: the
 * jobs of a batch run one after another, in the order they were sent (inSentOrder), and while
 * batches come full the next is fetched at once (`burstWhenBatchFull`), not after the pause of an
 * idle queue. A job that fails fails alone: the others of its batch complete, and only it is
 * retried.
 *
 * In a release check (`AMIN_RELEASE_CHECK=1`, the candidate worker of `deploy.sh`) it does
 * neither: the running release keeps doing the work and keeps its schedules, and the candidate
 * only proves that it starts, reaches the database and starts its queue.
 */
@Injectable()
export class JobRunner implements OnApplicationBootstrap {
  constructor(
    @Inject(QUEUE) private readonly boss: PgBoss,
    @Inject(JOB_HANDLERS) private readonly handlers: readonly JobHandler[],
    @Inject(JOB_RUNNER_OPTIONS) private readonly options: JobRunnerOptions,
    @InjectConfig() private readonly config: AppConfig,
    @InjectPinoLogger(JobRunner.name) private readonly logger: PinoLogger,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    if (this.config.AMIN_RELEASE_CHECK) {
      this.logger.info(
        { queues: this.handlers.map((handler) => handler.queue.name) },
        'release check: no jobs taken and no schedules written',
      );
      return;
    }
    for (const handler of this.handlers) {
      const batchSize = handler.queue.batchSize ?? 1;
      await this.boss.work<object, void, JobRunnerWorkOptions>(
        handler.queue.name,
        {
          pollingIntervalSeconds: this.options.queuePollSeconds,
          // One at a time, unless the queue says more (the AI's turns: QueueDefinition.concurrency).
          localConcurrency: handler.queue.concurrency ?? 1,
          // One job a fetch, unless the queue says more (the channel's events): a full batch means
          // more are waiting, and the next is fetched at once.
          batchSize,
          burstWhenBatchFull: batchSize > 1,
          // The job's own retry limit (copied when it was sent), not the registry's current one.
          includeMetadata: true,
          perJobResults: true,
        },
        async (jobs: JobWithMetadata[]) => {
          // In the order they were sent, one after another: the next waits for the one before.
          const results: JobResult[] = [];
          for (const job of inSentOrder(jobs)) {
            // The batch outlived its time: pg-boss failed it already and retries its jobs — the rest
            // must not run beside those retries.
            if (job.signal?.aborted === true) break;
            results.push(await this.run(handler, job));
          }
          return results;
        },
      );
    }
    this.logger.info(
      { queues: this.handlers.map((handler) => handler.queue.name) },
      'job handlers registered',
    );
    // An upsert in pg-boss's schedule table: the last worker to start writes it. A schedule removed
    // from APP_SCHEDULES stays in the table until someone calls `unschedule`.
    for (const schedule of APP_SCHEDULES) {
      await this.boss.schedule(schedule.queue, schedule.cron, null, {
        tz: 'UTC',
        ...(schedule.key === undefined ? {} : { singletonKey: schedule.key }),
      });
    }
    this.logger.info({ schedules: APP_SCHEDULES.map((s) => s.queue) }, 'schedules ensured');
  }

  /**
   * Runs one job and says how it ended: completed; dead-lettered at once (TerminalJobError); or
   * failed — pg-boss keeps the error as the job's output, as for a thrown one, and retries the job
   * while it can. A failure is answered, not thrown: a throw would fail every job of the batch.
   */
  private async run(handler: JobHandler, job: JobWithMetadata): Promise<JobResult> {
    const started = performance.now();
    // How many times pg-boss will run this job at most: the first run plus the retries.
    const attempts = job.retryLimit + 1;
    const attempt = job.retryCount + 1;
    const fields = { queue: job.name, jobId: job.id, attempt, attempts };
    try {
      const output = await handler.handle(job);
      this.logger.info({ ...fields, ms: Math.round(performance.now() - started) }, 'job completed');
      return typeof output === 'object' && output !== null
        ? { id: job.id, status: 'completed', output }
        : { id: job.id, status: 'completed' };
    } catch (error) {
      const ms = Math.round(performance.now() - started);
      if (error instanceof TerminalJobError) {
        // Nothing will retry it: it is an error, and it waits in the dead-letter queue.
        this.logger.error({ ...fields, err: error.reason, ms, terminal: true }, 'job failed');
        return {
          id: job.id,
          status: 'deadletter',
          output: { name: error.reason.name, message: error.message },
        };
      }
      // The last attempt is an error: nothing will retry this job on its own (it goes to the
      // dead-letter queue). Earlier attempts are warnings: pg-boss retries them.
      const line = { ...fields, err: error, ms };
      if (attempt >= attempts) this.logger.error(line, 'job failed');
      else this.logger.warn(line, 'job failed');
      return { id: job.id, status: 'failed', output: error };
    }
  }
}
```

Run:

```bash
python3 - <<'PY'
from pathlib import Path

QUEUES = Path('apps/api/src/queue/queues.ts')
edits = [
    (
        """  concurrency?: number;
  /** Phantom marker for `TData`; always undefined. */
""",
        """  concurrency?: number;
  /**
   * How many jobs one fetch takes (pg-boss `batchSize`); one when unset (stage 5, part 6c). The
   * jobs of a batch run one after another in the order they were sent, a failed one is retried
   * alone, and while batches come full the next is fetched at once (JobRunner). Only for a queue
   * of many short jobs that run one at a time (`concurrency` unset).
   */
  batchSize?: number;
  /** Phantom marker for `TData`; always undefined. */
""",
    ),
    (
        """/**
 * An event is read once the web role stored it, a minute at most per attempt (no call outside the
 * database). Three retries, 5–10, 10–20 and 20–40 s apart (the defaults): an event whose message
 * is in a transaction of another event waits it out; one that keeps failing goes to «Ошибки».
 */
export const webhookProcessQueue = defineQueue<WebhookProcessJob>(WEBHOOK_PROCESS_QUEUE, {
  expireInSeconds: 60,
});
""",
        """/**
 * The events one fetch of `webhook.process` takes (stage 5, part 6c): a restart of the session of
 * WhatsApp brings hundreds of receipts at once (351 on 2026-10-15), and one event every 2 s held
 * the messages behind them for 12 minutes. An event takes 3–12 ms: a batch is far within the minute
 * pg-boss gives it (the longest `expireInSeconds` of its jobs).
 */
export const WEBHOOK_PROCESS_BATCH = 25;

/**
 * An event is read once the web role stored it, a minute at most per attempt (no call outside the
 * database). Three retries, 5–10, 10–20 and 20–40 s apart (the defaults): an event whose message
 * is in a transaction of another event waits it out; one that keeps failing goes to «Ошибки».
 * WEBHOOK_PROCESS_BATCH at a time, one after another in the order they came (one worker, one
 * batch at a time): two events of a chat never overtake each other; a failed one is retried alone.
 */
export const webhookProcessQueue: QueueDefinition<WebhookProcessJob> = {
  ...defineQueue<WebhookProcessJob>(WEBHOOK_PROCESS_QUEUE, { expireInSeconds: 60 }),
  batchSize: WEBHOOK_PROCESS_BATCH,
};
""",
    ),
]
# The text found exactly once, and what it becomes. Nothing is written on a miss.
text = QUEUES.read_text()
for old, new in edits:
    if text.count(old) != 1:
        raise SystemExit(f'queues.ts: {text.count(old)} places for {old[:60]!r}')
    text = text.replace(old, new)
QUEUES.write_text(text)
print('queues.ts updated')
PY
```

Expected: `queues.ts updated`.

- [ ] **Step 5: Убедиться, что тесты проходят**

Run: `pnpm vitest run apps/api/src/worker/job-runner.spec.ts apps/api/src/queue/queues.spec.ts apps/api/test/worker-queue.int-spec.ts`

Expected: PASS — `Test Files  3 passed (3)`, `Tests  28 passed (28)`.

- [ ] **Step 6: Прогнать все проверки**

Run: `pnpm check`

Expected: код 0; `Tests  3108 passed (3108)`, `Test Files  306 passed (306)`; `prettier`, `eslint` и `pnpm build` — код 0. В полном прогоне упали по времени `samo-prices.spec.ts › a large answer` (304 мс при пределе 250) и `waha-pipeline.int-spec.ts › answers in the order of a person` (между вызовами хода вклинились запросы профиля задачи `whatsapp.contacts`) — известные ложные падения медленной машины; отдельно оба файла прошли (`Tests  63 passed (63)`), затем `pnpm build` — код 0.

- [ ] **Step 7: Коммит**

```bash
git add apps/api/src/worker/job-runner.ts apps/api/src/worker/job-runner.spec.ts apps/api/src/queue/queues.ts apps/api/src/queue/queues.spec.ts apps/api/test/worker-queue.int-spec.ts
git commit -m "fix(queue): webhook.process takes 25 events a fetch and the next at once while they come full, in order; a failed job of a batch is retried alone (stage 5, part 6c)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---
### Task 2: Сообщение, полученное до новой привязки и разобранное после неё, не теряется; каждый отброс — строка журнала

Диагноз (2026-10-15): сообщение клиента написано в 19:35:13, сохранено webhook в 19:35:14, но очередь (задача 1) разобрала его только в 19:45:48 — уже после «Выйти» и новой привязки номера (`connected_at` = 19:40:31). `WahaEventReader` отбросил его как «историю до подключения» (`occurredAt < connectedAt`) и ничего не записал в журнал: при пустом списке обновлений строки `channel event applied` нет. «Обновить» его не возвращало по тому же правилу.

- **Правило.** История — это сообщение, написанное до привязки (`occurredAt < connectedAt`, в секундах, как раньше), **кроме** живого сообщения прежней привязки: пришло на webhook **до** нынешней привязки (`receivedAt < connectedAt`) и **вскоре** после того, как написано (`receivedAt − occurredAt ≤ LIVE_MESSAGE_LAG_MS`, 10 минут). Только «пришло до привязки» (без второго условия) не годится: `connected_at` записывается событием `WORKING` или — если очередь отстала — синхронизацией контактов позже (2026-10-15: `WORKING` в 19:38:18, `connected_at` 19:40:31), и история, которую WhatsApp приносит новой привязке в эти минуты, иначе попала бы в диалоги. История приходит через часы и дни после написания — второе условие её отсекает. Сообщения, написанные за последние 10 минут до привязки и пришедшие до записи момента, — живые сообщения клиента этого номера: добавляются (список разрешённых номеров проверяется, как всегда).
- **Время получения.** `StoredChannelEvent.receivedAt` (необязательное: без него — «сейчас», то есть как раньше) — `channel_events.received_at`; `ChannelEventProcessor` его уже читает и теперь передаёт шлюзу.
- **Журнал.** Новое обновление `{ kind: 'dropped', reason }` (`DropReason`: `before-connection` — история; `unknown-chat` — чат не клиента из списка) для `message.any`. Процессор ничего не пишет и выводит его обычной строкой `channel event applied` — `{ eventId, update: 'dropped', outcome: <причина> }`: id нашего события и причина, без текста, номера и LID. Квитанции, правки, реакции чужих чатов — по-прежнему пустой список (их сотни после перезапуска, строка на каждую — шум).
- **«Обновить».** `LostMessages.events` находит события без сообщения за все 30 дней хранения, `replay` разбирает их тем же правилом: событие 19:35:14 (оно есть на сервере, `processed_at` заполнен, сообщения нет — проверено счётным запросом: «потерянных» событий в базе ровно одно, задержка получения 1 с) после выкладки вернётся при нажатии «Обновить» в этом диалоге — тест ниже воспроизводит именно этот случай. Сверка (`whatsapp-reconcile.ts`) по-прежнему не добавляет написанное до привязки: она читает чат у WAHA сейчас, это история.

**Files:**
- Modify: `apps/api/src/channels/channel-gateway.ts`, `apps/api/src/channels/channel-event-processor.ts`, `apps/api/src/channels/whatsapp/waha-events.ts` (правка скриптом)
- Test: `apps/api/src/channels/whatsapp/waha-history.spec.ts` (новый); `apps/api/test/waha-events.int-spec.ts`, `apps/api/test/waha-gows-forms.int-spec.ts`, `apps/api/test/conversation-refresh.int-spec.ts` (правка скриптом)

**Interfaces:**
- Produces: `StoredChannelEvent.receivedAt?`; `DropReason`; `ChannelUpdate` `{ kind: 'dropped'; reason }`; `isHistory(occurredAt, connectedAt, receivedAt)`, `LIVE_MESSAGE_LAG_MS` (`waha-events.ts`).

- [ ] **Step 1: Написать падающие тесты**

Создайте `apps/api/src/channels/whatsapp/waha-history.spec.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { isHistory, LIVE_MESSAGE_LAG_MS } from './waha-events.js';

/** The link of 2026-10-15: the number was linked again at 19:40:31 (UTC). */
const LINKED = new Date('2026-10-15T19:40:31.059Z');
const at = (time: string) => new Date(`2026-10-15T${time}Z`);

/** Whether a message is history the account had before the number was linked (stage 5, part 6c). */
describe('a message written before the number was linked', () => {
  it('is history when it came after the link: WhatsApp brings the chats to a new link', () => {
    expect(isHistory(at('19:35:13'), LINKED, at('19:40:40'))).toBe(true);
  });

  it('is no history when it came while the earlier link worked, and the queue read it late', () => {
    // Written at 19:35:13, stored a second later, read at 19:45:48 (2026-10-15): it was lost.
    expect(isHistory(at('19:35:13'), LINKED, at('19:35:14.022'))).toBe(false);
  });

  it('is history when it came before the moment was recorded, long after it was written', () => {
    expect(isHistory(at('18:00:00'), LINKED, at('19:40:00'))).toBe(true);
    expect(isHistory(at('19:29:59'), LINKED, at('19:40:00'))).toBe(true);
    expect(isHistory(at('19:30:00'), LINKED, at('19:40:00'))).toBe(false);
    expect(LIVE_MESSAGE_LAG_MS).toBe(10 * 60_000);
  });

  it('is never a message of the second of the link or later, whenever it came', () => {
    expect(isHistory(at('19:40:31'), LINKED, at('19:41:00'))).toBe(false);
    expect(isHistory(at('19:45:00'), LINKED, at('19:30:00'))).toBe(false);
  });
});
```

Run:

```bash
python3 - <<'PY'
from pathlib import Path

EVENTS = Path('apps/api/test/waha-events.int-spec.ts')
GOWS = Path('apps/api/test/waha-gows-forms.int-spec.ts')
REFRESH = Path('apps/api/test/conversation-refresh.int-spec.ts')
edits = [
    (
        GOWS,
        """  it('means nothing for a group, the statuses or a channel, either way', async () => {
    for (const chat of [
      '120363000000000000@g.us',
      'status@broadcast',
      '120363000000000001@newsletter',
    ]) {
      for (const fromMe of [false, true]) {
        expect(
          await reader.read(stored(gows(messageAny({ chat, fromMe, body: 'текст' })))),
        ).toEqual([]);
""",
        """  it('drops, saying why, a message of a group, the statuses or a channel, either way', async () => {
    for (const chat of [
      '120363000000000000@g.us',
      'status@broadcast',
      '120363000000000001@newsletter',
    ]) {
      for (const fromMe of [false, true]) {
        expect(
          await reader.read(stored(gows(messageAny({ chat, fromMe, body: 'текст' })))),
        ).toEqual([{ kind: 'dropped', reason: 'unknown-chat' }]);
""",
    ),
    (
        EVENTS,
        """/** An event as the webhook stored it: the envelope without `me` and `environment`. */
function stored(envelope: Record<string, unknown> & { event: string }) {
  const kept: Record<string, unknown> = { ...envelope };
  delete kept['me'];
  delete kept['environment'];
  return { id: randomUUID(), event: envelope.event, payload: kept };
}
""",
        """/**
 * An event as the webhook stored it: the envelope without `me` and `environment`; `receivedAt` —
 * when it was stored (unset: now).
 */
function stored(envelope: Record<string, unknown> & { event: string }, receivedAt?: Date) {
  const kept: Record<string, unknown> = { ...envelope };
  delete kept['me'];
  delete kept['environment'];
  return {
    id: randomUUID(),
    event: envelope.event,
    payload: kept,
    ...(receivedAt === undefined ? {} : { receivedAt }),
  };
}
""",
    ),
    (
        EVENTS,
        """    it('means nothing for a LID nobody resolved, a group, the statuses or a channel', async () => {
      for (const chat of [
        `${lidOf()}@lid`,
        '120363000000000000@g.us',
        'status@broadcast',
        '120363000000000001@newsletter',
      ]) {
        expect(await reader.read(stored(messageAny({ chat, body: 'текст' })))).toEqual([]);
      }
    });
""",
        """    it('drops, saying why, a message of a LID nobody resolved, a group, the statuses or a channel', async () => {
      for (const chat of [
        `${lidOf()}@lid`,
        '120363000000000000@g.us',
        'status@broadcast',
        '120363000000000001@newsletter',
      ]) {
        expect(await reader.read(stored(messageAny({ chat, body: 'текст' })))).toEqual([
          { kind: 'dropped', reason: 'unknown-chat' },
        ]);
      }
    });
""",
    ),
    (
        EVENTS,
        "      expect(before).toEqual([]);\n",
        "      expect(before).toEqual([{ kind: 'dropped', reason: 'before-connection' }]);\n",
    ),
    (
        EVENTS,
        "    it('marks the message of a contact the account talked to before as preexisting', async () => {\n",
        """    it('keeps a message the queue read only after the number was linked again, when it came while the earlier link worked', async () => {
      const { number } = await listed();
      await db.delete(whatsappSession).where(eq(whatsappSession.name, 'default'));
      // 2026-10-15: linked again at 19:40:31; written at 19:35:13, stored by the webhook a second later.
      await contacts.markConnected(new Date('2026-10-15T19:40:31.059Z'));
      const written = Date.parse('2026-10-15T19:35:13Z') / 1000;
      const message = (timestamp: number) =>
        messageAny({ chat: `${number}@c.us`, body: 'Да', timestamp });

      const live = await reader.read(
        stored(message(written), new Date('2026-10-15T19:35:14.022Z')),
      );
      // What WhatsApp brings to the new link: stored after the moment of the link.
      const brought = await reader.read(stored(message(written), new Date('2026-10-15T19:40:40Z')));
      // Stored before the moment was recorded, but written an hour before: history all the same.
      const old = await reader.read(
        stored(message(written - 3_600), new Date('2026-10-15T19:40:00Z')),
      );

      expect(live).toMatchObject([
        { kind: 'inbound', message: { text: 'Да', occurredAt: new Date(written * 1000) } },
      ]);
      expect(brought).toEqual([{ kind: 'dropped', reason: 'before-connection' }]);
      expect(old).toEqual([{ kind: 'dropped', reason: 'before-connection' }]);
    });

    it('marks the message of a contact the account talked to before as preexisting', async () => {
""",
    ),
    (
        REFRESH,
        """  /** A `message.any` the webhook stored and processed. */
  const processedEvent = async (message: Record<string, unknown> & { id: string }) => {
""",
        """  /** A `message.any` the webhook stored (at `receivedAt`; unset — now) and processed. */
  const processedEvent = async (
    message: Record<string, unknown> & { id: string },
    receivedAt?: Date,
  ) => {
""",
    ),
    (
        REFRESH,
        """        payload: { timestamp: Date.now(), payload: message },
        processedAt: new Date(),
      })
""",
        """        payload: { timestamp: Date.now(), payload: message },
        processedAt: new Date(),
        ...(receivedAt === undefined ? {} : { receivedAt }),
      })
""",
    ),
    (
        REFRESH,
        """    expect(await refresher().refresh({ conversationId: randomUUID() })).toMatchObject({
      conversations: 0,
    });
  });
});
""",
        """    expect(await refresher().refresh({ conversationId: randomUUID() })).toMatchObject({
      conversations: 0,
    });
  });

  it('brings back a message the queue read only after the number was linked again (2026-10-15), and logs what it drops', async () => {
    const linked = new Date();
    await contacts.markConnected(linked);
    const { number: phone, lid } = await number();
    const conversationId = await conversationWithFailedPhoto(phone, lid);
    const written = Math.floor(linked.getTime() / 1000) - 5 * 60;
    const lost = messageIdOf();
    await processedEvent(
      wamessage({ chat: `${phone}@c.us`, id: lost, body: 'Да', timestamp: written }),
      new Date(written * 1000 + 1_000),
    );
    // History of the chat WhatsApp brings to the new link: never added.
    const history = messageIdOf();
    await processedEvent(
      wamessage({ chat: `${phone}@c.us`, id: history, body: 'Старое', timestamp: written - 3_600 }),
    );

    const counts = await refresher().refresh({ conversationId });

    expect(counts).toMatchObject({ events: 2, messages: 1, failed: 0 });
    const stored = (await messagesOf(conversationId)).map((m) => m.externalId);
    expect(stored).toContain(lost);
    expect(stored).not.toContain(history);
    const applied = lines
      .filter((line) => line.message === 'channel event applied')
      .map((line) => `${String(line.fields['update'])}: ${String(line.fields['outcome'])}`);
    expect(applied.sort()).toEqual(['dropped: before-connection', 'inbound: created']);
    expect(JSON.stringify(lines)).not.toContain(phone);
    expect(JSON.stringify(lines)).not.toContain('Старое');
  });
});
""",
    ),
]
# Each edit: the file, the text found exactly once, and what it becomes. Nothing is written on a miss.
texts = {}
for path, old, new in edits:
    text = texts.get(path) or path.read_text()
    if text.count(old) != 1:
        raise SystemExit(f'{path}: {text.count(old)} places for {old[:60]!r}')
    texts[path] = text.replace(old, new)
for path, text in texts.items():
    path.write_text(text)
print('tests updated')
PY
```

Expected: `tests updated`.

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `pnpm vitest run apps/api/src/channels/whatsapp/waha-history.spec.ts apps/api/test/waha-events.int-spec.ts apps/api/test/waha-gows-forms.int-spec.ts apps/api/test/conversation-refresh.int-spec.ts`

Expected: FAIL — девять из 37: `waha-history.spec.ts` — все четыре (`TypeError: isHistory is not a function`); `waha-events.int-spec.ts` — три: отброс чужого чата и истории (`expected [] to deeply equal [ { kind: 'dropped', …(1) } ]`) и сообщение прежней привязки (`expected [] to match object [ { kind: 'inbound', …(1) } ]` — отброшено); `waha-gows-forms.int-spec.ts` — отброс группы, статусов, канала (то же `expected [] to deeply equal …`); `conversation-refresh.int-spec.ts` — «Обновить» после новой привязки (`expected { conversations: 1, events: 2, …(3) } to match object { events: 2, messages: 1, failed: +0 }`: сообщение не вернулось). `Test Files  4 failed (4)`, `Tests  9 failed | 28 passed (37)`.

- [ ] **Step 3: Отбрасывать только историю, называя причину**

Run:

```bash
python3 - <<'PY'
from pathlib import Path

GATEWAY = Path('apps/api/src/channels/channel-gateway.ts')
PROCESSOR = Path('apps/api/src/channels/channel-event-processor.ts')
EVENTS = Path('apps/api/src/channels/whatsapp/waha-events.ts')
edits = [
    (
        GATEWAY,
        """  /** The event as it was stored. */
  payload: Record<string, unknown>;
}
""",
        """  /** The event as it was stored. */
  payload: Record<string, unknown>;
  /**
   * When the webhook stored it (`channel_events.received_at`); unset — now. A message written before
   * the number was linked again is still the customer's when it came while the earlier link worked
   * (WahaEventReader, stage 5, part 6c).
   */
  receivedAt?: Date;
}
""",
    ),
    (
        GATEWAY,
        """/**
 * What an event means for the conversations, in the words of the conversations layer: a message
""",
        """/**
 * Why a message of the channel is not added (stage 5, part 6c: each is a line of the log, with our
 * id of the event and nothing of the message): `before-connection` — history the account had before
 * the number was linked (spec, section 8); `unknown-chat` — a chat that is no listed customer's.
 */
export type DropReason = 'before-connection' | 'unknown-chat';

/**
 * What an event means for the conversations, in the words of the conversations layer: a message
""",
    ),
    (
        GATEWAY,
        """ * waits to be paired again — the number was unlinked, from the phone too (ChannelGateway.unpaired).
 */
export type ChannelUpdate =
""",
        """ * waits to be paired again — the number was unlinked, from the phone too (ChannelGateway.unpaired);
 * `dropped`: a message that is not added, and why.
 */
export type ChannelUpdate =
""",
    ),
    (
        GATEWAY,
        "  | { kind: 'unpaired'; at: Date };\n",
        "  | { kind: 'unpaired'; at: Date }\n  | { kind: 'dropped'; reason: DropReason };\n",
    ),
    (
        PROCESSOR,
        """ * not read goes to «Ошибки» at once, named by our id. The log names our id of the event, the kind
 * of update and its outcome — nothing of the content.
""",
        """ * not read goes to «Ошибки» at once, named by our id. The log names our id of the event, the kind
 * of update and its outcome — nothing of the content. A message the gateway does not add
 * (`dropped`) is such a line too, with why (stage 5, part 6c: a message lost after the number was
 * linked again had been dropped without a word).
""",
    ),
    (
        PROCESSOR,
        """        event: event.event,
        payload: event.payload,
      });
""",
        """        event: event.event,
        payload: event.payload,
        receivedAt: event.receivedAt,
      });
""",
    ),
    (
        PROCESSOR,
        """      case 'unpaired':
        await gateway.unpaired?.(update.at);
        return 'noted';
    }
""",
        """      case 'unpaired':
        await gateway.unpaired?.(update.at);
        return 'noted';
      case 'dropped':
        // Nothing is written: the line of the log says why.
        return update.reason;
    }
""",
    ),
    (
        EVENTS,
        """ *   one the platform sent, which the conversations layer finds stored. A message older than the
 *   first connection of the number is never added (spec, section 8: history is not imported).
""",
        """ *   one the platform sent, which the conversations layer finds stored. A message older than the
 *   connection of the number is never added (spec, section 8: history is not imported), unless it
 *   came while an earlier link of the number worked (isHistory). A message not added is `dropped`,
 *   with why.
""",
    ),
    (
        EVENTS,
        "/** The customer behind a chat: the listed number and the LID WAHA gave for it, if any. */\n",
        """/**
 * How long after it was written a message may reach the webhook and still be live (stage 5, part
 * 6c). WhatsApp brings a live message within seconds; the history it brings to a new link is hours
 * or days old. Ten minutes leave room for a session that was down a while.
 */
export const LIVE_MESSAGE_LAG_MS = 10 * 60_000;

/**
 * Whether a message written at `occurredAt` is history the account had before the number was linked
 * at `connectedAt` (spec, section 8: never added). WAHA dates a message in whole seconds: they are
 * compared in seconds, so a message of the very second of the link is no history. Nor is a message
 * that reached the webhook (`receivedAt`) before the link, within LIVE_MESSAGE_LAG_MS of being
 * written: a live message of the earlier link that the queue read only after the number was linked
 * again (2026-10-15: written at 19:35:13, stored a second later, read at 19:45:48 — after the link
 * of 19:40:31 — and lost). The moment of the link may be recorded minutes late (whatsapp.contacts,
 * when the queue is behind): history brought meanwhile came long after it was written, and stays
 * history.
 */
export function isHistory(occurredAt: Date, connectedAt: Date, receivedAt: Date): boolean {
  if (Math.floor(occurredAt.getTime() / 1000) >= Math.floor(connectedAt.getTime() / 1000)) {
    return false;
  }
  const live =
    receivedAt.getTime() < connectedAt.getTime() &&
    receivedAt.getTime() - occurredAt.getTime() <= LIVE_MESSAGE_LAG_MS;
  return !live;
}

/** The customer behind a chat: the listed number and the LID WAHA gave for it, if any. */
""",
    ),
    (
        EVENTS,
        """    const customer = await this.#customerOf(event, message);
    if (customer === undefined) return [];
""",
        """    const customer = await this.#customerOf(event, message);
    if (customer === undefined) return [{ kind: 'dropped', reason: 'unknown-chat' }];
""",
    ),
    (
        EVENTS,
        """    // WAHA dates a message in whole seconds: compare in seconds, so a message of the very second
    // of the connection is kept.
    if (Math.floor(occurredAt.getTime() / 1000) < Math.floor(connectedAt.getTime() / 1000)) {
      return [];
    }
""",
        """    if (isHistory(occurredAt, connectedAt, event.receivedAt ?? new Date())) {
      return [{ kind: 'dropped', reason: 'before-connection' }];
    }
""",
    ),
]
# Each edit: the file, the text found exactly once, and what it becomes. Nothing is written on a miss.
texts = {}
for path, old, new in edits:
    text = texts.get(path) or path.read_text()
    if text.count(old) != 1:
        raise SystemExit(f'{path}: {text.count(old)} places for {old[:60]!r}')
    texts[path] = text.replace(old, new)
for path, text in texts.items():
    path.write_text(text)
print('gateway, processor and reader updated')
PY
```

Expected: `gateway, processor and reader updated`.

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `pnpm vitest run apps/api/src/channels/whatsapp/waha-history.spec.ts apps/api/test/waha-events.int-spec.ts apps/api/test/waha-gows-forms.int-spec.ts apps/api/test/conversation-refresh.int-spec.ts`

Expected: PASS — `Test Files  4 passed (4)`, `Tests  37 passed (37)`.

- [ ] **Step 5: Прогнать все проверки**

Run: `pnpm check`

Expected: код 0; `Tests  3114 passed (3114)`, `Test Files  307 passed (307)`; `prettier`, `eslint` и `pnpm build` — код 0. Первый полный прогон нашёл ещё один тест, ждавший `[]` для чужого чата, — `waha-gows-forms.int-spec.ts › means nothing for a group, …` (`expected [ { kind: 'dropped', …(1) } ] to deeply equal []`): правка этого теста добавлена в скрипт шага 1, тесты записаны заново из исходных файлов (`git checkout`), шаги 1–4 повторены; второй полный прогон — без падений.

- [ ] **Step 6: Коммит**

```bash
git add apps/api/src/channels/channel-gateway.ts apps/api/src/channels/channel-event-processor.ts apps/api/src/channels/whatsapp/waha-events.ts apps/api/src/channels/whatsapp/waha-history.spec.ts apps/api/test/waha-events.int-spec.ts apps/api/test/waha-gows-forms.int-spec.ts apps/api/test/conversation-refresh.int-spec.ts
git commit -m "fix(whatsapp): a message that came while the earlier link worked is kept when the queue reads it after the number was linked again; every dropped message is a line of the log (stage 5, part 6c)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---
### Task 3: Язык ответа — по самому новому сообщению, где язык понятен; явная просьба клиента

Диагноз (2026-10-15): `languageOf` (`ai-context.ts`) давал `ky`, если ң/ө/ү есть **хоть в одном** из пяти последних сообщений клиента. Одно кыргызское голосовое держало «Язык клиента: кыргызский» ещё четыре русских сообщения; расшифровка латиницей (`en`) тоже ничего не меняла.

- **Правило** (`languageOf`, от новых к старым): (1) язык, на котором клиент **попросил** отвечать, — самая новая такая просьба во всей истории хода (`askedLanguageOf`): «отвечайте/пишите/напишите/давайте/можно … на русском / по-русски», «орусча жазыңыз / жооп …», «орус тилинде жаз…» — и то же для кыргызского; вопрос о языке («гид говорит на русском?», «гид орусча сүйлөйбү?») — не просьба (нужен глагол «отвечать/писать»); (2) иначе — самое новое из пяти последних сообщений, где язык понятен (`languageOfText`): ң/ө/ү или обиходное кыргызское слово без них («барбы», «канча», «керек», «саламатсызбы», …; не «рахмат» — его говорят и по-русски — и не «барам» — «к барам») — `ky`; не меньше `RUSSIAN_MIN_LETTERS` (8) кириллических букв — `ru`; короче («ок», «да», «3 ночи»), латиница (расшифровка `en`), эмодзи — язык не ясен, решает предыдущее; (3) иначе — язык, сохранённый у клиента, как раньше.
- **Просьба — в коде, не в `AI_RULES`:** язык хода уже приходит модели строкой «Язык клиента: …» в «Сведениях хода»; правило в `AI_RULES` спорило бы с ней. Просьба меняет эту строку и `customers.language`, кеш промпта не трогает.
- **`extract_language` не используется:** для кыргызского голосового распознавание вернуло пусто, для другого — `en` вместе с латиницей; надёжнее буквы самой расшифровки.
- **Ответ AI в проверках `ai-eval`** (`eval-checks.ts`): один текст ответа — `languageOfText(reply, 1)`: как раньше, любая русская буква без кыргызских — `ru` (короткий русский ответ не становится «язык не ясен»).
- **`ai-eval.spec.ts`**: шаги сценария идут от старых к новым, а `languageOf` читает от новых — тест передаёт `[...texts].reverse()`.

Риск: кыргызская фраза из 8+ букв без ң/ө/ү и без слов списка («Тур бар?» — 6 букв, не решает) будет принята за русскую. Модель всё равно видит текст клиента; список слов можно дополнять.

**Files:**
- Modify: `apps/api/src/ai/ai-context.ts`, `apps/api/src/ai/eval/eval-checks.ts`, `apps/api/src/ai/eval/ai-eval.spec.ts` (правка скриптом)
- Test: `apps/api/src/ai/ai-language.spec.ts` (новый); `apps/api/src/ai/eval/ai-eval.spec.ts`

**Interfaces:**
- Produces: `languageOfText(text, russianLetters?)`, `askedLanguageOf(text)`, `RUSSIAN_MIN_LETTERS` (8); `languageOf` — новое правило.

- [ ] **Step 1: Написать падающие тесты**

Создайте `apps/api/src/ai/ai-language.spec.ts`:

```ts
import { describe, expect, it } from 'vitest';
import {
  askedLanguageOf,
  assembleContext,
  type ContextSource,
  type HistoryMessage,
  languageOf,
  languageOfText,
  RUSSIAN_MIN_LETTERS,
} from './ai-context.js';

/** 12:00 + `minute` in Bishkek on 2026-10-15. */
const at = (minute: number) => new Date(Date.UTC(2026, 9, 15, 6, minute));
/** A voice message of the customer, transcribed. */
const said = (id: string, minute: number, text: string): HistoryMessage => ({
  id,
  author: 'customer',
  type: 'audio',
  text: null,
  occurredAt: at(minute),
  editedAt: null,
  voice: { file: 'stored', extract: 'done', text, error: null },
});
const written = (id: string, minute: number, text: string): HistoryMessage => ({
  id,
  author: 'customer',
  type: 'text',
  text,
  occurredAt: at(minute),
  editedAt: null,
});

const SOURCE: Omit<ContextSource, 'history'> = {
  conversationId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d12',
  customerId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d13',
  phoneKnown: true,
  language: 'ky',
  consentAt: null,
  aiReplied: true,
  prompts: new Map([['system.role', { version: 1, content: 'Роль' }]]),
  offers: [],
  now: at(30),
};

/** The language of the customer's messages, newest first (stage 5, part 6c). */
describe('the language of the customer', () => {
  it('is the language of the newest message that tells one', () => {
    expect(languageOf(['Расскажите, пожалуйста, про туры', 'Түркияга тур канча турат?'])).toBe(
      'ru',
    );
    expect(languageOf(['Хочу в Турцию', 'Түркияга барам'])).toBe('ru');
    expect(languageOf(['Түркияга барам', 'Хочу в Турцию на неделю'])).toBe('ky');
  });

  it('is not told by a short reply or by Latin letters: the message before it decides', () => {
    expect(languageOf(['ок', 'Түркияга тур канча турат?'])).toBe('ky');
    expect(languageOf(['Turkiyaga tur barby', 'Түркияга тур канча турат?'])).toBe('ky');
    expect(languageOf(['3 ночи', '👍', 'Здравствуйте, хочу в Турцию'])).toBe('ru');
    expect(languageOf(['да', 'ok', '👍'])).toBeNull();
    expect(RUSSIAN_MIN_LETTERS).toBe(8);
  });

  it('reads Kyrgyz by its everyday words too, where they have no letter of its own', () => {
    expect(languageOfText('Салам, тур барбы?')).toBe('ky');
    expect(languageOfText('Канча турат?')).toBe('ky');
    expect(languageOfText('Хорошо, спасибо')).toBe('ru');
    // Russian speakers say «рахмат»; «барам» is Russian too.
    expect(languageOfText('Хорошо, рахмат, жду предложений')).toBe('ru');
    expect(languageOfText('Рахмат!')).toBeNull();
    expect(languageOfText('Отель близко к барам?')).toBe('ru');
    expect(languageOfText('Хорошо')).toBeNull();
    // One reply of the AI, as the test dialogues check it: any Russian letter tells Russian.
    expect(languageOfText('Хорошо', 1)).toBe('ru');
  });

  it('reads the five newest messages only', () => {
    expect(languageOf(['ок', 'ок', 'ок', 'ок', 'ок', 'Түркияга барам'])).toBeNull();
  });

  it('is the one the customer asked to be answered in, the newest request, over the letters', () => {
    expect(languageOf(['Түркияга тур канча турат?', 'Отвечайте, пожалуйста, на русском'])).toBe(
      'ru',
    );
    expect(languageOf(['Орусча жазыңызчы', 'Здравствуйте, хочу в Турцию'])).toBe('ru');
    expect(languageOf(['Хочу в Турцию на неделю', 'Пишите мне по-кыргызски'])).toBe('ky');
    expect(languageOf(['Кыргызча жооп бериңиз', 'Отвечайте на русском'])).toBe('ky');
    expect(askedLanguageOf('Можно на русском?')).toBe('ru');
    expect(askedLanguageOf('Напишите по киргизски')).toBe('ky');
  });

  it('takes no question about a language for a request', () => {
    expect(askedLanguageOf('Гид говорит на русском?')).toBeNull();
    expect(askedLanguageOf('Гид орусча сүйлөйбү?')).toBeNull();
    expect(languageOf(['Гид орусча сүйлөйбү?', 'Хочу в Турцию на неделю'])).toBe('ky');
  });

  it('answers in Russian after a Kyrgyz voice message, a Latin transcript and a Russian voice message (2026-10-15)', () => {
    const context = assembleContext({
      ...SOURCE,
      // Newest first, as the database reads them.
      history: [
        said('m3', 3, 'Мне нужен тур в Турцию на неделю'),
        said('m2', 2, 'Turkiyaga tur barby'),
        said('m1', 1, 'Түркияга тур канча турат?'),
      ],
    });

    expect(context.language).toBe('ru');
    expect(context.input.at(-1)!.content).toContain('Язык клиента: русский.');
  });

  it('keeps Kyrgyz after a Latin transcript, and keeps the stored language when nothing tells one', () => {
    const latin = assembleContext({
      ...SOURCE,
      language: 'ru',
      history: [said('m2', 2, 'Turkiyaga tur barby'), said('m1', 1, 'Түркияга тур канча турат?')],
    });
    const nothing = assembleContext({ ...SOURCE, history: [written('m1', 1, 'ок')] });

    expect(latin.language).toBe('ky');
    expect(nothing.language).toBe('ky');
  });
});
```

Run:

```bash
python3 - <<'PY'
from pathlib import Path

EVAL = Path('apps/api/src/ai/eval/ai-eval.spec.ts')
old = "      expect(languageOf(texts)).toBe(found.language);\n"
new = """      // Newest first, as a turn reads them.
      expect(languageOf([...texts].reverse())).toBe(found.language);
"""
text = EVAL.read_text()
if text.count(old) != 1:
    raise SystemExit(f'ai-eval.spec.ts: {text.count(old)} places for the check of the language')
EVAL.write_text(text.replace(old, new))
print('ai-eval.spec.ts updated')
PY
```

Expected: `ai-eval.spec.ts updated`.

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `pnpm vitest run apps/api/src/ai/ai-language.spec.ts apps/api/src/ai/eval/ai-eval.spec.ts`

Expected: FAIL — восемь из 21, весь новый `ai-language.spec.ts`: `expected 'ky' to be 'ru'` (одно кыргызское сообщение из пяти держит `ky`), `expected 'ru' to be null` («да», «ок» — уже русский), `expected 'ru' to be 'ky'` (латиница после кыргызского — русский по другому сообщению), `TypeError: languageOfText is not a function`, `TypeError: askedLanguageOf is not a function`. `ai-eval.spec.ts` проходит и до кода (старое правило «любое из пяти» не зависит от порядка). `Test Files  1 failed | 1 passed (2)`, `Tests  8 failed | 13 passed (21)`.

- [ ] **Step 3: Читать язык по новому правилу**

Run:

```bash
python3 - <<'PY'
from pathlib import Path

CONTEXT = Path('apps/api/src/ai/ai-context.ts')
CHECKS = Path('apps/api/src/ai/eval/eval-checks.ts')
edits = [
    (
        CONTEXT,
        """/** Kyrgyz letters Russian has not. */
const KYRGYZ_LETTERS = /[ңөүҢӨҮ]/;
const CYRILLIC = /[а-яёА-ЯЁ]/;
""",
        """/** Kyrgyz letters Russian has not. */
const KYRGYZ_LETTERS = /[ңөүҢӨҮ]/;
/**
 * Everyday Kyrgyz words without those letters («Салам, тур барбы?»): without them such a message
 * would read as Russian. «рахмат» and «барам» are not here: Russian speakers say «рахмат», and
 * «барам» is Russian too («к барам»).
 */
const KYRGYZ_WORDS =
  /(?<!\\p{L})(?:барбы|канча|керек|жакшы|кандай|эмне|качан|кайда|ооба|жок|менен|болобу|турат|саламатсызбы|сураныч|сиз|биз)(?!\\p{L})/iu;
const CYRILLIC_LETTERS = /[а-яё]/giu;
/**
 * The Russian letters a message needs to tell Russian (stage 5, part 6c): a shorter one — «ок»,
 * «да», «3 ночи» — tells nothing, and the message before it decides.
 */
export const RUSSIAN_MIN_LETTERS = 8;
/** The verbs of a request to be answered in a language: «отвечайте», «пишите», «можно» … */
const ASK = String.raw`(?<!\\p{L})(?:отвеча\\p{L}*|ответь\\p{L}*|пиши\\p{L}*|напиши\\p{L}*|давай\\p{L}*|можно)[\\s,]+(?:(?:мне|нам|пожалуйста|лучше)[\\s,]+)*`;
/** The customer asks, in Russian or in Kyrgyz, to be answered in Russian. */
const ASKS_RUSSIAN = new RegExp(
  String.raw`${ASK}(?:на\\s+русском|по-?\\s?русски)|(?<!\\p{L})(?:орусча|орус\\s+тилинде)[\\s,]+(?:жаз|жооп)`,
  'iu',
);
/** The customer asks, in Russian or in Kyrgyz, to be answered in Kyrgyz. */
const ASKS_KYRGYZ = new RegExp(
  String.raw`${ASK}(?:на\\s+к[ыи]рг[ыи]зском|по-?\\s?к[ыи]рг[ыи]зски)|(?<!\\p{L})(?:кыргызча|кыргыз\\s+тилинде)[\\s,]+(?:жаз|жооп)`,
  'iu',
);
""",
    ),
    (
        CONTEXT,
        """/** The language of the customer's messages, latest first: Kyrgyz letters say `ky`. */
export function languageOf(texts: readonly string[]): CustomerLanguage | null {
  const latest = texts.slice(0, LANGUAGE_MESSAGES);
  if (latest.some((text) => KYRGYZ_LETTERS.test(text))) return 'ky';
  if (latest.some((text) => CYRILLIC.test(text))) return 'ru';
  return null;
}
""",
        """/** The language the customer asked to be answered in, in so many words; null — none asked. */
export function askedLanguageOf(text: string): CustomerLanguage | null {
  if (ASKS_RUSSIAN.test(text)) return 'ru';
  if (ASKS_KYRGYZ.test(text)) return 'ky';
  return null;
}

/**
 * The language one text tells: Kyrgyz letters or words — `ky`; else at least `russianLetters`
 * Russian letters — `ru`; else none (a short reply, Latin letters — a transcript the recognition
 * wrote in them —, emoji).
 */
export function languageOfText(
  text: string,
  russianLetters = RUSSIAN_MIN_LETTERS,
): CustomerLanguage | null {
  if (KYRGYZ_LETTERS.test(text) || KYRGYZ_WORDS.test(text)) return 'ky';
  return (text.match(CYRILLIC_LETTERS)?.length ?? 0) >= russianLetters ? 'ru' : null;
}

/**
 * The language of the customer's messages, latest first (stage 5, part 6c): the one they asked to
 * be answered in — the latest request of them all (askedLanguageOf); else that of the latest of the
 * last LANGUAGE_MESSAGES that tells one (languageOfText). Not «any of the five»: one Kyrgyz voice
 * message held the answers in Kyrgyz for four Russian ones after it (2026-10-15).
 */
export function languageOf(texts: readonly string[]): CustomerLanguage | null {
  for (const text of texts) {
    const asked = askedLanguageOf(text);
    if (asked !== null) return asked;
  }
  for (const text of texts.slice(0, LANGUAGE_MESSAGES)) {
    const told = languageOfText(text);
    if (told !== null) return told;
  }
  return null;
}
""",
    ),
    (
        CHECKS,
        "import { type CustomerLanguage, languageOf } from '../ai-context.js';\n",
        "import { type CustomerLanguage, languageOfText } from '../ai-context.js';\n",
    ),
    (
        CHECKS,
        "  if (languageOf([turn.reply]) !== check.language) found.add('language');\n",
        """  // One reply: any Russian letter without the Kyrgyz ones tells Russian, as before stage 5, part 6c.
  if (languageOfText(turn.reply, 1) !== check.language) found.add('language');
""",
    ),
]
# Each edit: the file, the text found exactly once, and what it becomes. Nothing is written on a miss.
texts = {}
for path, old, new in edits:
    text = texts.get(path) or path.read_text()
    if text.count(old) != 1:
        raise SystemExit(f'{path}: {text.count(old)} places for {old[:60]!r}')
    texts[path] = text.replace(old, new)
for path, text in texts.items():
    path.write_text(text)
print('the language of the customer updated')
PY
```

Expected: `the language of the customer updated`.

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `pnpm vitest run apps/api/src/ai/ai-language.spec.ts apps/api/src/ai/eval/ai-eval.spec.ts apps/api/src/ai/eval/eval-checks.spec.ts apps/api/src/ai/ai-context.spec.ts apps/api/src/ai/ai-context-voice.spec.ts apps/api/test/ai-context.int-spec.ts apps/api/test/voice-context.int-spec.ts`

Expected: PASS — `Test Files  7 passed (7)`, `Tests  50 passed (50)`.

- [ ] **Step 5: Прогнать все проверки**

Run: `pnpm check`

Expected: код 0; `Tests  3122 passed (3122)`, `Test Files  308 passed (308)`; `prettier`, `eslint` и `pnpm build` — код 0. В полном прогоне упал по времени `samo-prices.spec.ts › a large answer` — отдельно прошёл (`Tests  59 passed (59)`), затем `pnpm build` — код 0. Отступления прогона: (1) просьба «по киргизски» не находилась — `к[ыи]ргызски` в выражении исправлено на `к[ыи]рг[ыи]зски`, скрипт шага 3 повторён на нетронутых файлах; (2) `eslint` (`no-unnecessary-type-assertion`) — из `ai-language.spec.ts` убрано лишнее `as ActivePrompts`, файл записан из плана заново.

- [ ] **Step 6: Коммит**

```bash
git add apps/api/src/ai/ai-context.ts apps/api/src/ai/ai-language.spec.ts apps/api/src/ai/eval/eval-checks.ts apps/api/src/ai/eval/ai-eval.spec.ts
git commit -m "fix(ai): the language of a turn is the one the customer asked for, else that of the newest message that tells one — not any of the five (stage 5, part 6c)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---
### Task 4: Подсказка распознаванию речи — русский или кыргызский, кириллицей

Диагноз (2026-10-15): кыргызское голосовое `gpt-transcribe` вернул латиницей с языком `en` (0 кириллических и 46 латинских букв). Язык речи модели не называется (`STT_LANGUAGES` пуст: `ky` OpenAI отклоняет, `['ru']` переводит кыргызскую речь на русский). Остаётся постоянная подсказка `prompt`: в неё добавлено, что речь — на русском или кыргызском и записывается кириллицей, без перевода, и несколько кыргызских слов с ө, ү — образец букв (не фраза клиента: на беззвучном голосовом модель может вернуть подсказку, и вопрос из неё AI принял бы за вопрос клиента). Подсказка одна для всех и не содержит ничего от клиента; длина — 207 символов (цена распознавания считается по секундам звука, подсказка её не меняет). `languages` по-прежнему не передаётся. Действие подсказки на живых голосовых проверяется после выкладки (`ai-media-probe`, координатор, с «да» владельца — голосовые владельца).

**Files:**
- Modify: `apps/api/src/media/speech-to-text.ts` (правка скриптом)
- Test: `apps/api/src/media/speech-to-text.spec.ts` (правка скриптом)

**Interfaces:**
- Produces: новое значение `STT_PROMPT`.

- [ ] **Step 1: Написать падающий тест**

Run:

```bash
python3 - <<'PY'
from pathlib import Path

SPEC = Path('apps/api/src/media/speech-to-text.spec.ts')
edits = [
    ("  STT_OGG_UPLOAD,\n", "  STT_OGG_UPLOAD,\n  STT_PROMPT,\n"),
    (
        """    expect(readOggOpus(VOICE)?.seconds).toBe(4);
  });
});
""",
        """    expect(readOggOpus(VOICE)?.seconds).toBe(4);
  });

  it('hints at Russian or Kyrgyz speech written in Cyrillic, naming no language (stage 5, part 6c)', () => {
    expect(STT_PROMPT).toContain('на русском или кыргызском языке');
    expect(STT_PROMPT).toContain('кириллицей');
    expect(STT_PROMPT).toContain('без перевода');
    expect(STT_PROMPT).toMatch(/[ңөү]/);
    // Words, not a question of a customer: the model may give its hint back for a silent note.
    expect(STT_PROMPT).not.toContain('?');
    expect(STT_PROMPT).not.toMatch(/[a-z]/i);
    expect(STT_LANGUAGES).toEqual([]);
  });
});
""",
    ),
]
# The text found exactly once, and what it becomes. Nothing is written on a miss.
text = SPEC.read_text()
for old, new in edits:
    if text.count(old) != 1:
        raise SystemExit(f'speech-to-text.spec.ts: {text.count(old)} places for {old[:60]!r}')
    text = text.replace(old, new)
SPEC.write_text(text)
print('speech-to-text.spec.ts updated')
PY
```

Expected: `speech-to-text.spec.ts updated`.

- [ ] **Step 2: Убедиться, что тест падает**

Run: `pnpm vitest run apps/api/src/media/speech-to-text.spec.ts`

Expected: FAIL — `expected 'Разговор клиента с турфирмой: туры, к…' to contain 'на русском или кыргызском языке'`. `Test Files  1 failed (1)`, `Tests  1 failed | 7 passed (8)`.

- [ ] **Step 3: Уточнить подсказку**

Run:

```bash
python3 - <<'PY'
from pathlib import Path

STT = Path('apps/api/src/media/speech-to-text.ts')
old = """/** A fixed hint of the topic (`prompt`): the same for everyone, never anything of the customer. */
export const STT_PROMPT =
  'Разговор клиента с турфирмой: туры, курорты, отели, перелёт, даты, ночи, цены.';
"""
new = """/**
 * A fixed hint (`prompt`): the same for everyone, never anything of the customer. The topic, and
 * that the speech is Russian or Kyrgyz, written in Cyrillic as said (stage 5, part 6c: a Kyrgyz note
 * came back in Latin letters, marked `en`); the language itself is not named (STT_LANGUAGES). The
 * Kyrgyz words show the model the letters ө, ү — words, not a question of a customer: a model may
 * give its hint back for a silent note, and a question there would be answered.
 */
export const STT_PROMPT =
  'Голосовое сообщение клиента турфирме на русском или кыргызском языке. Записывай кириллицей, как сказано, без перевода. Туры, курорты, отели, перелёт, даты, ночи, цены; Түркия, Ысык-Көл, мейманкана, түн, баа.';
"""
text = STT.read_text()
if text.count(old) != 1:
    raise SystemExit(f'speech-to-text.ts: {text.count(old)} places for the hint')
STT.write_text(text.replace(old, new))
print('speech-to-text.ts updated')
PY
```

Expected: `speech-to-text.ts updated`.

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `pnpm vitest run apps/api/src/media/speech-to-text.spec.ts apps/api/test/voice-transcriber.int-spec.ts`

Expected: PASS — `Test Files  2 passed (2)`, `Tests  16 passed (16)`.

- [ ] **Step 5: Прогнать все проверки**

Run: `pnpm check`

Expected: код 0; `Tests  3123 passed (3123)`, `Test Files  308 passed (308)`; `prettier`, `eslint` и `pnpm build` — код 0.

- [ ] **Step 6: Коммит**

```bash
git add apps/api/src/media/speech-to-text.ts apps/api/src/media/speech-to-text.spec.ts
git commit -m "fix(media): the hint of the recognition of speech says Russian or Kyrgyz, written in Cyrillic, without a translation (stage 5, part 6c)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---
### Task 5: Вопросы об оплате и бронировании — ответ по правилам агентства и базе знаний, а не передача менеджеру

Диагноз (2026-10-15): голосовое «график работы / куда подойти / как оплатить / как забронировать» — `search_knowledge_base` нашёл три статьи, затем модель вызвала `handoff_to_human` с `cannot_help`. Три причины: описание `cannot_help` в коде («ты не можешь помочь (скидка, **оплата**, документы, особые условия)»), п. 6 промпта `system.sales` («… оплату, … бронирование без заявки … — передай диалог менеджеру») и первый абзац «Правил агентства» v2 — заглушка миграции `0029` («на вопросы об офисе, часах работы, оплате … отвечай, что это уточнит менеджер»).

- **Код** (эта задача): описание `cannot_help` — «нужно то, чего ты сделать не можешь (принять оплату, дать скидку, оформить документы, особые условия), или ответа нет ни в правилах турфирмы, ни в базе знаний»; в `AI_RULES` — правило: на вопросы, как оплатить или забронировать, где офис и когда он работает, — отвечать по правилам агентства и статьям базы знаний, передавать — только если ответа там нет; забронировать — это заявка (`create_lead`); принять оплату, дать скидку, оформить документы — менеджер. `AI_RULES` сильнее текстов администратора, поэтому правило действует и до того, как владелец поправит промпты. Описание `get_offer_details`: «Условия отмены и оплаты этого тура здесь не даются: как оплатить — в правилах турфирмы и базе знаний (search_knowledge_base), условия этого тура уточнит менеджер.»
- **Кеш промпта** OpenAI меняется **один раз** при выкладке: описания двух инструментов и `AI_RULES` — в одном образе.
- **Промпты администратора** (`system.sales`, `system.agency`) — тексты в базе, их правит владелец в «AI → Промпты»; миграцией не меняются. Точные тексты — в «Что нужно от владельца» карты этапа (задача 10) и в отчёте.
- Сценарий `ai-eval` «как оплатить / где офис → ответ без передачи» — перенос в часть 7 (нужна статья базы знаний в мире `ai-eval`).

**Files:**
- Modify: `apps/api/src/ai/ai-tools.ts`, `apps/api/src/ai/ai-context.ts` (правка скриптом)
- Test: `apps/api/src/ai/ai-payment-questions.spec.ts` (новый)

**Interfaces:**
- Produces: новые описания `handoff_to_human.reason`, `get_offer_details`; новая строка `AI_RULES`.

- [ ] **Step 1: Написать падающий тест**

Создайте `apps/api/src/ai/ai-payment-questions.spec.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { AI_RULES } from './ai-context.js';
import { AiTools } from './ai-tools.js';

const unused = () => Promise.reject(new Error('not used by this test'));
const tools = new AiTools(
  { search: unused },
  { options: unused },
  { number: unused, find: unused },
  {} as never,
  { create: unused },
  { active: unused },
);
const definitionOf = (name: string) =>
  JSON.stringify(tools.definitions.find((one) => one.name === name));

/**
 * «Как оплатить», «как забронировать», «где офис»: the AI answers them by the agency's rules and the
 * knowledge base, and hands the conversation over only when neither has the answer, or for what
 * only a manager does (stage 5, part 6c: a voice message with these questions went to a manager).
 */
describe('the questions of payment and booking', () => {
  it('are no reason of handoff_to_human: taking a payment, a discount, documents are', () => {
    const handoff = definitionOf('handoff_to_human');

    expect(handoff).not.toContain('(скидка, оплата');
    expect(handoff).toContain(
      'cannot_help — нужно то, чего ты сделать не можешь (принять оплату, дать скидку, оформить документы, особые условия)',
    );
    expect(handoff).toContain('ни в правилах турфирмы, ни в базе знаний');
  });

  it('are answered by the rules of the agency and the knowledge base, the rules of the code say', () => {
    expect(AI_RULES).toContain(
      '- На вопросы, как оплатить или забронировать тур, где офис и когда он работает, отвечай по правилам агентства и статьям базы знаний (search_knowledge_base).',
    );
    expect(AI_RULES).toContain('Передавай такой вопрос менеджеру, только если ответа там нет');
    expect(definitionOf('get_offer_details')).toContain(
      'как оплатить — в правилах турфирмы и базе знаний',
    );
  });
});
```

- [ ] **Step 2: Убедиться, что тест падает**

Run: `pnpm vitest run apps/api/src/ai/ai-payment-questions.spec.ts`

Expected: FAIL — оба: `expected '{"type":"function","name":"handoff_to…' not to contain '(скидка, оплата'` и `expected 'Правила, которые действуют всегда:\n-…' to contain '- На вопросы, как оплатить или заброн…'`. `Test Files  1 failed (1)`, `Tests  2 failed (2)`.

- [ ] **Step 3: Изменить описания и правило**

Run:

```bash
python3 - <<'PY'
from pathlib import Path

TOOLS = Path('apps/api/src/ai/ai-tools.ts')
CONTEXT = Path('apps/api/src/ai/ai-context.ts')
edits = [
    (
        TOOLS,
        "cannot_help — ты не можешь помочь (скидка, оплата, документы, особые условия);",
        "cannot_help — нужно то, чего ты сделать не можешь (принять оплату, дать скидку, оформить документы, особые условия), или ответа нет ни в правилах турфирмы, ни в базе знаний;",
    ),
    (
        TOOLS,
        " Условия отмены и оплаты здесь не даются: их уточнит менеджер.",
        " Условия отмены и оплаты этого тура здесь не даются: как оплатить — в правилах турфирмы и базе знаний (search_knowledge_base), условия этого тура уточнит менеджер.",
    ),
    (
        CONTEXT,
        "- Если клиент просит менеджера, недоволен или ты не можешь помочь, вызови handoff_to_human и коротко скажи, что менеджер скоро ответит здесь.\n",
        """- Если клиент просит менеджера, недоволен или ты не можешь помочь, вызови handoff_to_human и коротко скажи, что менеджер скоро ответит здесь.
- На вопросы, как оплатить или забронировать тур, где офис и когда он работает, отвечай по правилам агентства и статьям базы знаний (search_knowledge_base). Передавай такой вопрос менеджеру, только если ответа там нет. Забронировать тур — это оформить заявку (create_lead) на предложение, которое выбрал клиент. Принять оплату, дать скидку и оформить документы ты не можешь — для этого передай диалог менеджеру.
""",
    ),
]
# Each edit: the file, the text found exactly once, and what it becomes. Nothing is written on a miss.
texts = {}
for path, old, new in edits:
    text = texts.get(path) or path.read_text()
    if text.count(old) != 1:
        raise SystemExit(f'{path}: {text.count(old)} places for {old[:60]!r}')
    texts[path] = text.replace(old, new)
for path, text in texts.items():
    path.write_text(text)
print('descriptions and rules updated')
PY
```

Expected: `descriptions and rules updated`.

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `pnpm vitest run apps/api/src/ai/ai-payment-questions.spec.ts apps/api/src/ai/ai-offer-details-tool.spec.ts apps/api/src/ai/ai-knowledge-tool.spec.ts apps/api/src/ai/ai-context.spec.ts apps/api/src/ai/eval/ai-eval.spec.ts`

Expected: PASS — `Test Files  5 passed (5)`, `Tests  34 passed (34)`.

- [ ] **Step 5: Прогнать все проверки**

Run: `pnpm check`

Expected: код 0; `Tests  3125 passed (3125)`, `Test Files  309 passed (309)`; `prettier`, `eslint` и `pnpm build` — код 0. В полном прогоне упал по времени `samo-prices.spec.ts › a large answer` — отдельно прошёл (`Tests  59 passed (59)`), затем `pnpm build` — код 0.

- [ ] **Step 6: Коммит**

```bash
git add apps/api/src/ai/ai-tools.ts apps/api/src/ai/ai-context.ts apps/api/src/ai/ai-payment-questions.spec.ts
git commit -m "fix(ai): how to pay or book, where the office is — answered by the agency's rules and the knowledge base; cannot_help is for what only a manager does (stage 5, part 6c)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---
### Task 6: «Обновить» не скачивает файлы удалённых сообщений; удаление помечает файл невозвратным; код ошибки шага — в журнале

Диагноз (2026-10-15): все задания `conversation.refresh` заканчивались `failed: 1` — «Не получилось шагов: 1». Единственный несохранённый файл в базе — фото клиента от 12.10, которое клиент удалил у всех (`message.revoked`, `messages.deleted_at` заполнено). `#fetchFailed` выбирал упавшие файлы, не исключая удалённые сообщения, каждый раз просил файл у WAHA, получал ошибку (не 404 — значит, не `gone:`) и считал неудачный шаг; код ошибки не журналировался (`catch {}`).

- **Выборка** `#fetchFailed`: `isNull(messages.deleted_at)` — файлы удалённых сообщений не запрашиваются (то самое фото после выкладки пропускается само, правка данных не нужна).
- **Удаление** (`MessageChanges.recordRevoke`): в той же транзакции, где сообщение помечается удалённым, его несохранённые файлы (`pending`, `failed`) получают `failed` с `DELETED_FILE_ERROR` = `gone: the message was deleted` (приставка `gone:` — как у `MediaFetcher`: обновление такие не трогает). Сохранённый файл остаётся. Если файл в это время скачивается, `MediaFetcher` не возьмёт его (обновление только из `pending`) и удалит скачанное.
- **Журнал шага.** Каждый неудачный шаг — строка `refresh step failed` (`warn`): `conversationId`, `step` (`reconcile`, `event`, `file`), `error` — для вызова канала текст `ChannelCallError` («could not fetch the file: WahaCallError»: что не удалось и имя ошибки), иначе имя и код (`describeError`), и `status` — HTTP-ответ WAHA, если он был (`ChannelCallError.status`, новое; в текст ошибки не попадает). Ни адреса, ни номера, ни текста.

**Files:**
- Modify: `apps/api/src/channels/whatsapp/conversation-refresh.ts`, `apps/api/src/channels/channel-gateway.ts`, `apps/api/src/conversations/message-changes.ts` (правка скриптом)
- Test: `apps/api/test/conversation-refresh.int-spec.ts`, `apps/api/test/message-changes.int-spec.ts` (правка скриптом)

**Interfaces:**
- Produces: `DELETED_FILE_ERROR` (`message-changes.ts`); `ChannelCallError.status`; строка журнала `refresh step failed`.

- [ ] **Step 1: Написать падающие тесты**

Run:

```bash
python3 - <<'PY'
from pathlib import Path

REFRESH = Path('apps/api/test/conversation-refresh.int-spec.ts')
CHANGES = Path('apps/api/test/message-changes.int-spec.ts')
edits = [
    (
        REFRESH,
        "import type { WahaClient } from '../src/channels/whatsapp/waha-client.js';\n",
        "import { WahaCallError, type WahaClient } from '../src/channels/whatsapp/waha-client.js';\n",
    ),
    (
        REFRESH,
        """    expect(JSON.stringify(lines)).not.toContain('Старое');
  });
});
""",
        """    expect(JSON.stringify(lines)).not.toContain('Старое');
  });

  it('fetches no file of a message the customer deleted, and logs how a step failed', async () => {
    await contacts.markConnected(new Date(Date.now() - 24 * 60 * 60_000));
    const { number: phone, lid } = await number();
    const conversationId = await conversationWithFailedPhoto(phone, lid);
    // WAHA answers for the file with HTTP 500 (as for the deleted photo of 2026-10-12).
    const refusing = {
      ...(fakeWaha() as unknown as Record<string, unknown>),
      file: () => Promise.reject(new WahaCallError('download a file', 500)),
    } as unknown as WahaClient;

    expect(await refresher(refusing).refresh({ conversationId })).toMatchObject({
      files: 0,
      failed: 1,
    });
    expect(lines.filter((line) => line.message === 'refresh step failed')).toEqual([
      {
        message: 'refresh step failed',
        fields: {
          conversationId,
          step: 'file',
          error: 'could not fetch the file: WahaCallError',
          status: 500,
        },
      },
    ]);

    // The customer deleted the message, its file never stored: nothing asks for it any more.
    await db
      .update(messages)
      .set({ deletedAt: new Date() })
      .where(eq(messages.conversationId, conversationId));
    lines.length = 0;

    expect(await refresher(refusing).refresh({ conversationId })).toMatchObject({
      files: 0,
      failed: 0,
    });
    expect(lines.some((line) => line.message === 'refresh step failed')).toBe(false);
  });
});
""",
    ),
    (
        CHANGES,
        "import { afterAll, afterEach, beforeAll, describe, expect, inject, it } from 'vitest';\n",
        """import { afterAll, afterEach, beforeAll, describe, expect, inject, it } from 'vitest';
import { GONE_PREFIX } from '../src/channels/media-fetcher.js';
""",
    ),
    (
        CHANGES,
        "import {\n  MESSAGE_ERROR_MAX_LENGTH,\n",
        "import {\n  DELETED_FILE_ERROR,\n  MESSAGE_ERROR_MAX_LENGTH,\n",
    ),
    (
        CHANGES,
        "import {\n  conversations,\n  customerIdentities,\n",
        "import {\n  attachments,\n  conversations,\n  customerIdentities,\n",
    ),
    (
        CHANGES,
        """    it('says when the message is not stored', async () => {
      expect(await changes.recordRevoke(unknown, new Date())).toBe('missing');
    });
""",
        """    it('says when the message is not stored', async () => {
      expect(await changes.recordRevoke(unknown, new Date())).toBe('missing');
    });

    it('marks its files not stored yet as gone, and keeps a stored one', async () => {
      const ref = await seed({ type: 'image', text: null });
      const { id } = await messageOf(ref);
      await db.insert(attachments).values([
        { messageId: id, position: 0, status: 'pending' },
        { messageId: id, position: 1, status: 'failed', error: 'the file could not be fetched' },
        { messageId: id, position: 2, status: 'stored', storageKey: 'whatsapp/2026/10/kept' },
      ]);

      expect(await changes.recordRevoke(ref, new Date('2026-10-09T08:05:00Z'))).toBe('revoked');

      const files = await db
        .select({
          position: attachments.position,
          status: attachments.status,
          error: attachments.error,
        })
        .from(attachments)
        .where(eq(attachments.messageId, id))
        .orderBy(attachments.position);
      expect(files).toEqual([
        { position: 0, status: 'failed', error: DELETED_FILE_ERROR },
        { position: 1, status: 'failed', error: DELETED_FILE_ERROR },
        { position: 2, status: 'stored', error: null },
      ]);
      expect(DELETED_FILE_ERROR.startsWith(GONE_PREFIX)).toBe(true);
    });
""",
    ),
]
# Each edit: the file, the text found exactly once, and what it becomes. Nothing is written on a miss.
texts = {}
for path, old, new in edits:
    text = texts.get(path) or path.read_text()
    if text.count(old) != 1:
        raise SystemExit(f'{path}: {text.count(old)} places for {old[:60]!r}')
    texts[path] = text.replace(old, new)
for path, text in texts.items():
    path.write_text(text)
print('tests updated')
PY
```

Expected: `tests updated`.

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `pnpm vitest run apps/api/test/conversation-refresh.int-spec.ts apps/api/test/message-changes.int-spec.ts`

Expected: FAIL — два из 25: «Обновить» — `expected [] to deeply equal [ { …(2) } ]` (строки `refresh step failed` нет: ошибка шага проглатывалась); удаление — `expected [ { position: +0, …(2) }, …(2) ] to deeply equal …` (несохранённые файлы удалённого сообщения остались `pending` и `failed`). `Test Files  2 failed (2)`, `Tests  2 failed | 23 passed (25)`.

- [ ] **Step 3: Пропускать удалённые, помечать при удалении, журналировать шаг**

Run:

```bash
python3 - <<'PY'
from pathlib import Path

REFRESH = Path('apps/api/src/channels/whatsapp/conversation-refresh.ts')
GATEWAY = Path('apps/api/src/channels/channel-gateway.ts')
CHANGES = Path('apps/api/src/conversations/message-changes.ts')
edits = [
    (
        GATEWAY,
        """export class ChannelCallError extends Error {
  override readonly name = 'ChannelCallError';

  constructor(operation: string, error: unknown) {
    super(`could not ${operation}: ${describeError(error)}`);
  }
}
""",
        """export class ChannelCallError extends Error {
  override readonly name = 'ChannelCallError';
  /**
   * The HTTP status the channel answered with, when it did (WahaCallError): for the log of a step
   * that failed (stage 5, part 6c); never in the message.
   */
  readonly status: number | undefined;

  constructor(operation: string, error: unknown) {
    super(`could not ${operation}: ${describeError(error)}`);
    const status = (error as { status?: unknown } | null | undefined)?.status;
    this.status = typeof status === 'number' ? status : undefined;
  }
}
""",
    ),
    (
        REFRESH,
        "import { withoutCustomerData } from '../../conversations/data-error.js';\n",
        "import { describeError, withoutCustomerData } from '../../conversations/data-error.js';\n",
    ),
    (
        REFRESH,
        "import { ChannelEventProcessor } from '../channel-event-processor.js';\n",
        """import { ChannelEventProcessor } from '../channel-event-processor.js';
import { ChannelCallError } from '../channel-gateway.js';
""",
    ),
    (
        REFRESH,
        """ *    too large (their error begins with `gone:`), and those waiting for over REFRESH_PENDING_STALE_MS
""",
        """ *    too large (their error begins with `gone:`), nor those of a message the customer deleted
 *    (stage 5, part 6c: WhatsApp gives them no more), and those waiting for over REFRESH_PENDING_STALE_MS
""",
    ),
    (
        REFRESH,
        """ * A failing step is counted and the next goes on: the job fails only when the database does. A refresh
 * of all stops between conversations when its job is aborted (`signal`). The
""",
        """ * A failing step is counted and logged — `refresh step failed`: its kind, the error's name and code,
 * the channel's HTTP status (stage 5, part 6c) — and the next goes on: the job fails only when the
 * database does. A refresh of all stops between conversations when its job is aborted (`signal`). The
""",
    ),
    (
        REFRESH,
        """@Injectable()
export class ConversationRefresher {
""",
        """/** The steps of a refresh that may fail on their own (RefreshCounts.failed). */
type RefreshStep = 'reconcile' | 'event' | 'file';

/**
 * How a step failed, for the log (stage 5, part 6c): for a call of the channel, what could not be
 * done and the error's name (ChannelCallError); else the error's name and code; and the HTTP status
 * the channel answered with, when it did. Never an address, a number or a text.
 */
function failureOf(error: unknown): { error: string; status?: number } {
  const status = (error as { status?: unknown } | null | undefined)?.status;
  return {
    error: error instanceof ChannelCallError ? error.message : describeError(error),
    ...(typeof status === 'number' ? { status } : {}),
  };
}

@Injectable()
export class ConversationRefresher {
""",
    ),
    (
        REFRESH,
        """        added.push(...(await this.reconciler.reconcileNumber(number, now)));
      } catch {
        counts.failed += 1;
      }
""",
        """        added.push(...(await this.reconciler.reconcileNumber(number, now)));
      } catch (error) {
        counts.failed += 1;
        this.#stepFailed(conversationId, 'reconcile', error);
      }
""",
    ),
    (
        REFRESH,
        """        if (!(error instanceof TerminalJobError)) counts.failed += 1;
""",
        """        if (!(error instanceof TerminalJobError)) {
          counts.failed += 1;
          this.#stepFailed(conversationId, 'event', error);
        }
""",
    ),
    (
        REFRESH,
        """        await this.media.fetch({ attachmentId: file.id, eventId }, true);
      } catch {
        counts.failed += 1;
      }
""",
        """        await this.media.fetch({ attachmentId: file.id, eventId }, true);
      } catch (error) {
        counts.failed += 1;
        this.#stepFailed(conversationId, 'file', error);
      }
""",
    ),
    (
        REFRESH,
        """            eq(messages.conversationId, conversationId),
            or(
""",
        """            eq(messages.conversationId, conversationId),
            isNull(messages.deletedAt),
            or(
""",
    ),
    (
        REFRESH,
        "  /** Fetches the failed files of the conversation again; how many are stored now. */\n",
        """  /** A step that failed: a line of the log — the conversation, the kind of step, how it failed. */
  #stepFailed(conversationId: string, step: RefreshStep, error: unknown): void {
    this.logger.warn({ conversationId, step, ...failureOf(error) }, 'refresh step failed');
  }

  /** Fetches the failed files of the conversation again; how many are stored now. */
""",
    ),
    (
        CHANGES,
        "import { and, eq, sql } from 'drizzle-orm';\n",
        "import { and, eq, inArray, sql } from 'drizzle-orm';\n",
    ),
    (
        CHANGES,
        "import {\n  type Channel,\n  conversations,\n",
        "import {\n  attachments,\n  type Channel,\n  conversations,\n",
    ),
    (
        CHANGES,
        "export const MESSAGE_ERROR_MAX_LENGTH = 300;\n",
        """export const MESSAGE_ERROR_MAX_LENGTH = 300;

/**
 * What a file of a message the customer deleted is marked with, unless it was stored (stage 5, part
 * 6c): it begins with `gone:` (GONE_PREFIX of MediaFetcher), so the refresh of the conversations
 * never asks the channel for it again.
 */
export const DELETED_FILE_ERROR = 'gone: the message was deleted';
""",
    ),
    (
        CHANGES,
        """  /** The customer deleted the message at `revokedAt`: it is marked, its text stays. */
  async recordRevoke(ref: MessageRef, revokedAt: Date): Promise<RevokeOutcome> {
    return withoutCustomerData('record a deletion', async () => {
      const admitted = await this.#admitted(this.db, ref);
      if (admitted !== 'admitted') return admitted;
      const updated = await this.db
        .update(messages)
        .set({ deletedAt: revokedAt })
        .where(
          and(
            eq(messages.channel, ref.channel),
            eq(messages.externalId, ref.externalId),
            sql`${messages.deletedAt} is null`,
          ),
        )
        .returning({ id: messages.id });
      if (updated.length > 0) return 'revoked';
      return (await this.#exists(ref)) ? 'unchanged' : 'missing';
    });
  }
""",
        """  /**
   * The customer deleted the message at `revokedAt`: it is marked, its text stays. Its files not
   * stored yet are marked gone in the same transaction (DELETED_FILE_ERROR): WhatsApp gives them no
   * more (stage 5, part 6c: «Обновить» asked for the photo of a deleted message at every press).
   */
  async recordRevoke(ref: MessageRef, revokedAt: Date): Promise<RevokeOutcome> {
    return withoutCustomerData('record a deletion', async () => {
      const admitted = await this.#admitted(this.db, ref);
      if (admitted !== 'admitted') return admitted;
      const revoked = await withTransaction(this.pool, async (tx) => {
        const [updated] = await tx
          .update(messages)
          .set({ deletedAt: revokedAt })
          .where(
            and(
              eq(messages.channel, ref.channel),
              eq(messages.externalId, ref.externalId),
              sql`${messages.deletedAt} is null`,
            ),
          )
          .returning({ id: messages.id });
        if (updated === undefined) return false;
        await tx
          .update(attachments)
          .set({ status: 'failed', error: DELETED_FILE_ERROR })
          .where(
            and(
              eq(attachments.messageId, updated.id),
              inArray(attachments.status, ['pending', 'failed']),
            ),
          );
        return true;
      });
      if (revoked) return 'revoked';
      return (await this.#exists(ref)) ? 'unchanged' : 'missing';
    });
  }
""",
    ),
]
# Each edit: the file, the text found exactly once, and what it becomes. Nothing is written on a miss.
texts = {}
for path, old, new in edits:
    text = texts.get(path) or path.read_text()
    if text.count(old) != 1:
        raise SystemExit(f'{path}: {text.count(old)} places for {old[:60]!r}')
    texts[path] = text.replace(old, new)
for path, text in texts.items():
    path.write_text(text)
print('refresh, deletion and errors of the channel updated')
PY
```

Expected: `refresh, deletion and errors of the channel updated`.

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `pnpm vitest run apps/api/test/conversation-refresh.int-spec.ts apps/api/test/message-changes.int-spec.ts apps/api/test/conversation-refresh-api.int-spec.ts`

Expected: PASS — `Test Files  3 passed (3)`, `Tests  30 passed (30)`.

- [ ] **Step 5: Прогнать все проверки**

Run: `pnpm check`

Expected: код 0; `Tests  3127 passed (3127)`, `Test Files  309 passed (309)`; `prettier`, `eslint` и `pnpm build` — код 0. Первый полный прогон упал на 20 тестах четырёх файлов, не связанных с задачей (`samo-prices.spec.ts › a large answer`; в `channel-pipeline.int-spec.ts` ход не уложился в 10 с, после чего все 16 тестов `message-sender.int-spec.ts` — `expected 'queued' to be 'sent'`; `waha-pipeline.int-spec.ts › answers in the order of a person`): отдельно все четыре файла прошли (`Tests  91 passed (91)`), повторный полный прогон — без падений (машина была перегружена).

- [ ] **Step 6: Коммит**

```bash
git add apps/api/src/channels/whatsapp/conversation-refresh.ts apps/api/src/channels/channel-gateway.ts apps/api/src/conversations/message-changes.ts apps/api/test/conversation-refresh.int-spec.ts apps/api/test/message-changes.int-spec.ts
git commit -m "fix(whatsapp): «Обновить» asks for no file of a deleted message, a deletion marks such a file gone, and a failed step is logged with its kind and status (stage 5, part 6c)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---
### Task 7: Миграция 0035 — ручное имя клиента и индекс непрочитанных диалогов

Задачи 8 и 9 опираются на два изменения базы — одна миграция `0035_customer_name`:

- `customers.manual_name` — `text`, без умолчания (таблица не переписывается), от 1 до 100 символов (`customers_manual_name_check`; `CUSTOMER_MANUAL_NAME_MAX`); `null` — имени нет, показывается автоматическое. Отдельный столбец, а не `customers.name`: `name` пишет канал («как клиент назвался»), и очистка ручного имени должна возвращать к автоматическому, ничего не теряя.
- `conversations_unread_idx` — частичный индекс `(last_message_at) WHERE unread_count > 0`: счёт непрочитанных диалогов для меню читает столько строк, сколько таких диалогов, а не всю таблицу; обновляется только у строк, где счётчик больше нуля.

Миграция повторяемая (как все после 0026): столбец и индекс — `IF NOT EXISTS`, проверка — `DROP … IF EXISTS` и снова `ADD`.

**Files:**
- Create: `apps/api/drizzle/0035_customer_name.sql`, `apps/api/drizzle/meta/0035_snapshot.json` (drizzle-kit)
- Modify: `apps/api/drizzle/meta/_journal.json` (drizzle-kit), `apps/api/src/db/schema.ts` (правка скриптом)
- Test: `apps/api/test/customer-name-tables.int-spec.ts` (новый); `apps/api/test/migrate.int-spec.ts` (правка скриптом: 35 → 36 миграций), `apps/api/test/schema.int-spec.ts` (правка скриптом: новый индекс в списке)

**Interfaces:**
- Produces: `customers.manualName` (`string | null`), `CUSTOMER_MANUAL_NAME_MAX` (100); индекс `conversations_unread_idx`.

- [ ] **Step 1: Написать падающие тесты**

Создайте `apps/api/test/customer-name-tables.int-spec.ts`:

```ts
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { runMigrations } from '../src/db/migrate.js';
import { CUSTOMER_MANUAL_NAME_MAX } from '../src/db/schema.js';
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
 * The name a manager gives a customer and the index of the unread conversations (migration 0035,
 * stage 5, part 6c). A database of its own, migrated: no row of these tests reaches another file.
 */
describe('the name of a customer and the unread conversations in the tables', () => {
  const created: string[] = [];
  let url: string;
  let client: pg.Client;

  beforeAll(async () => {
    const database = await createDatabase(inject('adminUrl'), 'amin_migrate');
    created.push(database.name);
    url = database.url;
    await runMigrations(url);
    client = new pg.Client({ connectionString: url });
    await client.connect();
  });

  afterAll(async () => {
    await client.end();
    await Promise.all(created.map((name) => dropDatabase(inject('adminUrl'), name)));
  });

  const customer = (manualName: string | null) =>
    client.query<{ id: string }>('INSERT INTO customers (manual_name) VALUES ($1) RETURNING id', [
      manualName,
    ]);

  it('keeps a name of one to 100 characters, or none', async () => {
    expect(CUSTOMER_MANUAL_NAME_MAX).toBe(100);
    expect(await brokenConstraint(customer(null))).toBeUndefined();
    expect(await brokenConstraint(customer('Айгуль (Анталья)'))).toBeUndefined();
    expect(await brokenConstraint(customer('а'.repeat(100)))).toBeUndefined();
    expect(await brokenConstraint(customer(''))).toBe('customers_manual_name_check');
    expect(await brokenConstraint(customer('а'.repeat(101)))).toBe('customers_manual_name_check');
  });

  it('indexes only the conversations with unread messages', async () => {
    const { rows } = await client.query<{ indexdef: string }>(
      "SELECT indexdef FROM pg_indexes WHERE indexname = 'conversations_unread_idx'",
    );

    expect(rows).toHaveLength(1);
    expect(rows[0]!.indexdef).toContain('(last_message_at)');
    expect(rows[0]!.indexdef).toContain('WHERE (unread_count > 0)');
  });

  it('runs 0035 again over itself, keeping the names', async () => {
    const { rows } = await customer('Айгуль');

    const reopened = await reopenMigrationsFrom(client, '0035_customer_name');

    expect(reopened).toBe(1);
    expect(await runMigrations(url)).toEqual({ applied: 1 });
    const kept = await client.query<{ manual_name: string }>(
      'SELECT manual_name FROM customers WHERE id = $1',
      [rows[0]!.id],
    );
    expect(kept.rows).toEqual([{ manual_name: 'Айгуль' }]);
    expect(await brokenConstraint(customer(''))).toBe('customers_manual_name_check');
  });
});
```

Run:

```bash
python3 - <<'PY'
from pathlib import Path

MIGRATE = Path('apps/api/test/migrate.int-spec.ts')
SCHEMA = Path('apps/api/test/schema.int-spec.ts')
edits = [
    (MIGRATE, "expect(result).toEqual({ applied: 35 });", "expect(result).toEqual({ applied: 36 });", 1),
    (MIGRATE, "toEqual([{ count: '35' }]);", "toEqual([{ count: '36' }]);", 3),
    (MIGRATE, "toEqual([{ applied: 35 }, { applied: 0 }]);", "toEqual([{ applied: 36 }, { applied: 0 }]);", 1),
    (
        SCHEMA,
        "      'conversations_status_last_message_at_idx',\n",
        "      'conversations_status_last_message_at_idx',\n      'conversations_unread_idx',\n",
        1,
    ),
]
# Each edit: the file, the text, how many times it must be found, and what it becomes.
# Nothing is written on a miss.
texts = {}
for path, old, new, times in edits:
    text = texts.get(path) or path.read_text()
    if text.count(old) != times:
        raise SystemExit(f'{path}: {text.count(old)} places for {old!r}, not {times}')
    texts[path] = text.replace(old, new)
for path, text in texts.items():
    path.write_text(text)
print('migrate.int-spec.ts and schema.int-spec.ts updated')
PY
```

Expected: `migrate.int-spec.ts and schema.int-spec.ts updated`.

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `pnpm vitest run apps/api/test/customer-name-tables.int-spec.ts apps/api/test/migrate.int-spec.ts apps/api/test/schema.int-spec.ts`

Expected: FAIL — семь из 22: `customer-name-tables.int-spec.ts` — все три (`expected undefined to be 100` — нет `CUSTOMER_MANUAL_NAME_MAX`; `expected [] to have a length of 1 but got +0` — нет индекса; `error: column "manual_name" of relation "customers" does not exist`); `migrate.int-spec.ts` — три (`expected { applied: 35 } to deeply equal { applied: 36 }`, `expected [ { count: '35' } ] to deeply equal [ { count: '36' } ]`, `expected [ { applied: 35 }, { applied: +0 } ] to deeply equal [ { applied: 36 }, { applied: +0 } ]`); `schema.int-spec.ts` — список индексов (нет `conversations_unread_idx`). `Test Files  3 failed (3)`, `Tests  7 failed | 15 passed (22)`.

- [ ] **Step 3: Столбец, проверка и индекс в схеме**

Run:

```bash
python3 - <<'PY'
from pathlib import Path

SCHEMA = Path('apps/api/src/db/schema.ts')
edits = [
    (
        "/** A customer: one person, whatever channels they wrote through. */\n",
        """/**
 * The longest name a manager gives a customer (`customers.manual_name`; CUSTOMER_NAME_MAX of
 * @amin/contracts).
 */
export const CUSTOMER_MANUAL_NAME_MAX = 100;

/** A customer: one person, whatever channels they wrote through. */
""",
    ),
    (
        """    /** As the customer gave it, or as the channel showed it; empty until known. */
    name: text('name'),
""",
        """    /** As the customer gave it, or as the channel showed it; empty until known. */
    name: text('name'),
    /**
     * The name a manager gave the customer in the panel (stage 5, part 6c: WhatsApp gives no names
     * of the phone's address book); shown before every other; empty — none.
     */
    manualName: text('manual_name'),
""",
    ),
    (
        "    check('customers_language_check', sql`${t.language} in ('ru', 'ky')`),\n",
        """    check('customers_language_check', sql`${t.language} in ('ru', 'ky')`),
    check(
      'customers_manual_name_check',
      sql`char_length(${t.manualName}) between 1 and ${sql.raw(String(CUSTOMER_MANUAL_NAME_MAX))}`,
    ),
""",
    ),
    (
        """    index('conversations_attention_idx')
      .on(t.lastMessageAt, t.id)
      .where(sql`${t.attention} is not null`),
""",
        """    index('conversations_attention_idx')
      .on(t.lastMessageAt, t.id)
      .where(sql`${t.attention} is not null`),
    // The badge of «Диалоги» in the menu (stage 5, part 6c): the conversations with messages no
    // manager read — a count reads as many rows as there are such conversations.
    index('conversations_unread_idx')
      .on(t.lastMessageAt)
      .where(sql`${t.unreadCount} > 0`),
""",
    ),
]
# The text found exactly once, and what it becomes. Nothing is written on a miss.
text = SCHEMA.read_text()
for old, new in edits:
    if text.count(old) != 1:
        raise SystemExit(f'schema.ts: {text.count(old)} places for {old[:60]!r}')
    text = text.replace(old, new)
SCHEMA.write_text(text)
print('schema.ts updated')
PY
```

Expected: `schema.ts updated`.

- [ ] **Step 4: Создать миграцию**

Run: `pnpm --filter @amin/api db:generate --name customer_name`

Expected: код выхода 0; в конце вывода — `[✓] Your SQL migration file ➜ drizzle/0035_customer_name.sql 🚀`; `0035_snapshot.json` — с `prevId` снимка `0034` (`6d8916c9-…`). drizzle-kit пишет те же три оператора, что шаг 5 (столбец, индекс, проверка — слово в слово), но без `IF NOT EXISTS`/`IF EXISTS`.

Снимок `0035_snapshot.json` и `_journal.json` остаются как их написал drizzle-kit.

- [ ] **Step 5: Написать миграцию**

Замените содержимое `apps/api/drizzle/0035_customer_name.sql` целиком на:

```sql
-- drizzle-kit (`db:generate --name customer_name`) by schema.ts, then made safe to run again by
-- hand (stage 5, part 6c), as every migration after 0026 (`reopenMigrationsFrom` in the tests): the
-- column and the index are added only when missing, the check is dropped when there and added again.
--
-- `customers.manual_name`: the name a manager gives the customer in the panel (the owner's decision
-- of 2026-10-16: WhatsApp gives no names of the phone's address book); shown before every other;
-- null — none, the automatic one is shown. No default: the table is not rewritten.
-- `conversations_unread_idx`: the conversations with messages no manager read, for the badge of
-- «Диалоги» in the menu (`GET /api/conversations/unread`): partial — as small as they are few.
ALTER TABLE "customers" ADD COLUMN IF NOT EXISTS "manual_name" text;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "conversations_unread_idx" ON "conversations" USING btree ("last_message_at") WHERE "conversations"."unread_count" > 0;--> statement-breakpoint
ALTER TABLE "customers" DROP CONSTRAINT IF EXISTS "customers_manual_name_check";--> statement-breakpoint
ALTER TABLE "customers" ADD CONSTRAINT "customers_manual_name_check" CHECK (char_length("customers"."manual_name") between 1 and 100);
```

- [ ] **Step 6: Убедиться, что тесты проходят**

Run: `pnpm vitest run apps/api/test/customer-name-tables.int-spec.ts apps/api/test/migrate.int-spec.ts apps/api/test/schema.int-spec.ts && pnpm --filter @amin/api db:check`

Expected: PASS — `Test Files  3 passed (3)`, `Tests  22 passed (22)`; `db:check` — `Everything's fine 🐶🔥`.

- [ ] **Step 7: Прогнать все проверки**

Run: `pnpm check`

Expected: код 0; `Tests  3130 passed (3130)`, `Test Files  310 passed (310)`; `prettier`, `eslint` и `pnpm build` — код 0. В полном прогоне упал по времени `samo-prices.spec.ts › a large answer` — отдельно прошёл (`Tests  59 passed (59)`), затем `pnpm build` — код 0. Отступление прогона: первый полный прогон нашёл `schema.int-spec.ts › has the indexes the lookups of later parts rely on` (`expected [ …(108) ] to deeply equal [ …(107) ]`: тест перечисляет все индексы) — правка его списка добавлена в скрипт шага 1, `migrate.int-spec.ts` взят из коммита заново, скрипт шага 1 повторён; шаг 2 повторён со всеми тремя файлами (код задачи на это время убран `git stash`).

- [ ] **Step 8: Коммит**

```bash
git add apps/api/drizzle/0035_customer_name.sql apps/api/drizzle/meta/0035_snapshot.json apps/api/drizzle/meta/_journal.json apps/api/src/db/schema.ts apps/api/test/customer-name-tables.int-spec.ts apps/api/test/migrate.int-spec.ts apps/api/test/schema.int-spec.ts
git commit -m "feat(db): customers.manual_name keeps the name a manager gives a customer; a partial index counts the unread conversations (migration 0035)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---
### Task 8: API — `GET /api/conversations/unread` и `PUT /api/customers/:id/name`; `customer.manualName` в диалоге

- **Непрочитанные** (решение владельца: число непрочитанных **диалогов**): `GET /api/conversations/unread` → `{ conversations: N }` — диалоги, где `unread_count > 0` (и есть сообщения, как у списков). Один `count(*)` по частичному индексу `conversations_unread_idx` (задача 7): читает столько строк, сколько непрочитанных диалогов. Условие — литералом `unread_count > 0` (не параметром): так планировщик всегда видит, что индекс подходит. Для любого вошедшего менеджера, как остальные маршруты «Диалогов». Маршрут объявлен до `GET /conversations/:id`.
- **Ручное имя** (решение владельца: имён из адресной книги телефона WhatsApp не отдаёт): `PUT /api/customers/:id/name`, тело `{ name }` — строка, обрезается по краям, до 100 символов (`CUSTOMER_NAME_MAX`), без управляющих символов (одна строка); пустая — убрать ручное имя (вернуть автоматическое). Ответ — `{ manualName }`. Менеджер и администратор (как все действия с диалогом); 404 — нет клиента; 400 — неверное тело или id. В той же транзакции у диалогов клиента обновляется `updated_at` — триггер миграции 0018 сообщает открытым панелям `conversation.updated`, и они перечитывают список и диалог (новых событий realtime не нужно). Журнал: `customer named` — `customerId`, `managerId`, `cleared`; самого имени нет ни в журнале, ни в истории.
- **Порядок показа** — ручное → из книги (`contactName`) → как назвался (`name`) → профиль WhatsApp (`whatsappName`) → номер: `ConversationSummary.customer.manualName` (новое поле, всегда есть, `null` — нет), показ — в админке (задача 9).

**Files:**
- Create: `apps/api/src/conversations/customer-name.controller.ts`
- Modify: `packages/contracts/src/conversations.ts`, `apps/api/src/conversations/conversations-reader.ts`, `apps/api/src/conversations/conversations.controller.ts`, `apps/api/src/conversations/conversations-admin.module.ts`, `apps/admin/src/test/conversations.ts` (правка скриптом: образец диалога с `manualName: null`)
- Test: `packages/contracts/src/customer-name.spec.ts`, `apps/api/test/customer-name-api.int-spec.ts` (новые); `apps/api/test/conversations-api.int-spec.ts` (правка скриптом)

**Interfaces:**
- Produces: `UnreadConversationsSchema`/`UnreadConversations`, `CUSTOMER_NAME_MAX`, `CustomerNameRequestSchema`/`CustomerNameRequest`, `CustomerNameResponseSchema`/`CustomerNameResponse`, `ConversationSummary.customer.manualName` (`@amin/contracts`); `ConversationsReader.unread()`; `CustomerNameController`.

- [ ] **Step 1: Написать падающие тесты**

Создайте `packages/contracts/src/customer-name.spec.ts`:

```ts
import { describe, expect, it } from 'vitest';
import {
  CUSTOMER_NAME_MAX,
  CustomerNameRequestSchema,
  UnreadConversationsSchema,
} from './conversations.js';

/** The name a manager gives a customer, and the badge of «Диалоги» (stage 5, part 6c). */
describe('the name of a customer and the unread conversations', () => {
  it('takes a name trimmed, on one line, of at most 100 characters; an empty one clears it', () => {
    expect(CustomerNameRequestSchema.parse({ name: '  Айгуль (Анталья)  ' })).toEqual({
      name: 'Айгуль (Анталья)',
    });
    expect(CustomerNameRequestSchema.parse({ name: '   ' })).toEqual({ name: '' });
    expect(CustomerNameRequestSchema.safeParse({ name: 'а'.repeat(101) }).success).toBe(false);
    expect(CustomerNameRequestSchema.safeParse({ name: 'Айгуль\tАнталья' }).success).toBe(false);
    expect(CustomerNameRequestSchema.safeParse({ name: null }).success).toBe(false);
    expect(CUSTOMER_NAME_MAX).toBe(100);
  });

  it('counts the unread conversations as a whole number', () => {
    expect(UnreadConversationsSchema.parse({ conversations: 3 })).toEqual({ conversations: 3 });
    expect(UnreadConversationsSchema.safeParse({ conversations: -1 }).success).toBe(false);
    expect(UnreadConversationsSchema.safeParse({ conversations: 1.5 }).success).toBe(false);
  });
});
```

Создайте `apps/api/test/customer-name-api.int-spec.ts`:

```ts
import { randomUUID } from 'node:crypto';
import {
  CUSTOMER_NAME_MAX,
  ConversationSummarySchema,
  CustomerNameResponseSchema,
} from '@amin/contracts';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { eq, inArray } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Db } from '../src/db/client.js';
import { DATABASE } from '../src/db/database.module.js';
import {
  conversations,
  CUSTOMER_MANUAL_NAME_MAX,
  customerIdentities,
  customers,
} from '../src/db/schema.js';
import { signIn, type SignedInManager } from './support/auth.js';
import { createTestApp } from './support/create-test-app.js';
import { createLogCapture } from './support/log-capture.js';

/** A number of this file: tests of other files never list it. */
const numberOf = () => `9968${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`;

/** `PUT /api/customers/:id/name` (stage 5, part 6c): the name a manager gives a customer. */
describe('the name a manager gives a customer', () => {
  const capture = createLogCapture();
  let app: NestFastifyApplication;
  let db: Db;
  let manager: SignedInManager;
  let admin: SignedInManager;
  const created: string[] = [];

  const put = (customerId: string, body: unknown, as: SignedInManager | null = manager) =>
    app.inject({
      method: 'PUT',
      url: `/api/customers/${customerId}/name`,
      headers: as === null ? {} : { cookie: as.cookie },
      payload: body as object,
    });
  const summary = async (conversationId: string) => {
    const res = await app.inject({
      method: 'GET',
      url: `/api/conversations/${conversationId}`,
      headers: { cookie: manager.cookie },
    });
    expect(res.statusCode).toBe(200);
    return ConversationSummarySchema.parse(res.json());
  };
  /** A customer named by the phone's book and by WhatsApp, with a conversation. */
  const customerWithConversation = async () => {
    const phone = numberOf();
    const [customer] = await db
      .insert(customers)
      .values({ phone, contactName: 'Из книги', whatsappName: 'Aigul' })
      .returning({ id: customers.id });
    created.push(customer!.id);
    await db
      .insert(customerIdentities)
      .values({ customerId: customer!.id, channel: 'whatsapp', kind: 'phone', externalId: phone });
    const [conversation] = await db
      .insert(conversations)
      .values({
        customerId: customer!.id,
        channel: 'whatsapp',
        mode: 'ai',
        lastMessageAt: new Date(),
        updatedAt: new Date('2026-10-01T00:00:00Z'),
      })
      .returning({ id: conversations.id });
    return { customerId: customer!.id, conversationId: conversation!.id };
  };

  beforeAll(async () => {
    app = await createTestApp({ logLevel: 'info', logDestination: capture.destination });
    db = app.get<Db>(DATABASE);
    manager = await signIn(app, { role: 'manager' });
    admin = await signIn(app, { role: 'admin' });
  });

  afterAll(async () => {
    if (created.length > 0) {
      await db.delete(conversations).where(inArray(conversations.customerId, created));
      await db.delete(customers).where(inArray(customers.id, created));
    }
    await app.close();
  });

  it('keeps the limit of the table', () => {
    expect(CUSTOMER_MANUAL_NAME_MAX).toBe(CUSTOMER_NAME_MAX);
  });

  it('names the customer before every other name; an empty name brings the automatic one back', async () => {
    const { customerId, conversationId } = await customerWithConversation();

    const named = await put(customerId, { name: '  Айгуль (Анталья, октябрь)  ' });
    expect(named.statusCode).toBe(200);
    expect(CustomerNameResponseSchema.parse(named.json())).toEqual({
      manualName: 'Айгуль (Анталья, октябрь)',
    });
    expect((await summary(conversationId)).customer).toMatchObject({
      manualName: 'Айгуль (Анталья, октябрь)',
      contactName: 'Из книги',
      whatsappName: 'Aigul',
    });

    const cleared = await put(customerId, { name: '' }, admin);
    expect(cleared.statusCode).toBe(200);
    expect(cleared.json()).toEqual({ manualName: null });
    expect((await summary(conversationId)).customer).toMatchObject({
      manualName: null,
      contactName: 'Из книги',
    });
  });

  it('tells the open panels through the conversations of the customer, and logs no name', async () => {
    const { customerId, conversationId } = await customerWithConversation();

    await put(customerId, { name: 'Асель Маматова' });

    const [row] = await db
      .select({ updatedAt: conversations.updatedAt })
      .from(conversations)
      .where(eq(conversations.id, conversationId));
    expect(row!.updatedAt.getTime()).toBeGreaterThan(Date.parse('2026-10-02T00:00:00Z'));
    const line = capture
      .entries()
      .find((entry) => entry['msg'] === 'customer named' && entry['customerId'] === customerId);
    expect(line).toMatchObject({ managerId: manager.manager.id, cleared: false });
    expect(capture.text()).not.toContain('Асель');
  });

  it('refuses a name too long or with a control character, a customer not there, and no session', async () => {
    const { customerId } = await customerWithConversation();

    expect((await put(customerId, { name: 'а'.repeat(CUSTOMER_NAME_MAX + 1) })).statusCode).toBe(
      400,
    );
    expect((await put(customerId, { name: 'Айгуль\nАнталья' })).statusCode).toBe(400);
    expect((await put(customerId, {})).statusCode).toBe(400);
    expect((await put(randomUUID(), { name: 'Айгуль' })).statusCode).toBe(404);
    expect((await put('not-an-id', { name: 'Айгуль' })).statusCode).toBe(400);
    expect((await put(customerId, { name: 'Айгуль' }, null)).statusCode).toBe(401);
  });
});
```

Run:

```bash
python3 - <<'PY'
from pathlib import Path

API = Path('apps/api/test/conversations-api.int-spec.ts')
edits = [
    ("  MessagesResponseSchema,\n} from '@amin/contracts';\n", "  MessagesResponseSchema,\n  UnreadConversationsSchema,\n} from '@amin/contracts';\n"),
    ("        name: 'Клиент 1',\n", "        name: 'Клиент 1',\n        manualName: null,\n"),
    (
        "  it('shows one conversation, 404 for one that is not there and 400 for an id that is not one', async () => {\n",
        """  it('counts the conversations with unread messages for the menu, through its index', async () => {
    const count = async () => {
      const res = await call('GET', '/conversations/unread');
      expect(res.statusCode).toBe(200);
      return UnreadConversationsSchema.parse(res.json()).conversations;
    };
    const before = await count();
    await conversation(1, { unreadCount: 2 });
    await conversation(2, { unreadCount: 1, status: 'closed' });
    await conversation(3);
    await conversation(4, { unreadCount: 5, lastMessageAt: null });

    expect(await count()).toBe(before + 2);
    const signedOut = await app.inject({ method: 'GET', url: '/api/conversations/unread' });
    expect(signedOut.statusCode).toBe(401);
    const plan = await db.transaction(async (tx) => {
      await tx.execute(sql`set local enable_seqscan = off`);
      return tx.execute(
        sql`explain select count(*)::int from conversations where unread_count > 0 and last_message_at is not null`,
      );
    });
    expect(JSON.stringify(plan.rows)).toContain('conversations_unread_idx');
  });

  it('shows one conversation, 404 for one that is not there and 400 for an id that is not one', async () => {
""",
    ),
]
# Each edit: the text found exactly once, and what it becomes. Nothing is written on a miss.
text = API.read_text()
for old, new in edits:
    if text.count(old) != 1:
        raise SystemExit(f'conversations-api.int-spec.ts: {text.count(old)} places for {old[:60]!r}')
    text = text.replace(old, new)
API.write_text(text)
print('conversations-api.int-spec.ts updated')
PY
```

Expected: `conversations-api.int-spec.ts updated`.

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `pnpm vitest run packages/contracts/src/customer-name.spec.ts apps/api/test/customer-name-api.int-spec.ts apps/api/test/conversations-api.int-spec.ts`

Expected: FAIL — восемь из 20: `customer-name.spec.ts` — оба (`TypeError: Cannot read properties of undefined (reading 'parse')`: схем ещё нет); `conversations-api.int-spec.ts` — два (в карточке нет `manualName`: `expected { …(13) } to deeply equal { …(13) }`; `GET /conversations/unread` попадает в `:id` — `expected 400 to be 200`); `customer-name-api.int-spec.ts` — все четыре (`expected 100 to be undefined` — в контракте нет `CUSTOMER_NAME_MAX`; `expected 404 to be 200` — маршрута нет; `expected 1790812800000 to be greater than 1790899200000` — диалог не менялся; `expected 404 to be 400`). `Test Files  3 failed (3)`, `Tests  8 failed | 12 passed (20)`.

- [ ] **Step 3: Контракт, чтение, маршруты**

Создайте `apps/api/src/conversations/customer-name.controller.ts`:

```ts
import {
  type CustomerNameRequest,
  CustomerNameRequestSchema,
  type CustomerNameResponse,
} from '@amin/contracts';
import { Body, Controller, NotFoundException, Param, Put } from '@nestjs/common';
import { eq, sql } from 'drizzle-orm';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import * as z from 'zod';
import type { AuthContext } from '../auth/auth-context.js';
import { CurrentAuth } from '../auth/auth.decorators.js';
import type { Db } from '../db/client.js';
import { InjectDb } from '../db/database.module.js';
import { conversations, customers } from '../db/schema.js';
import { ZodValidationPipe } from '../http/zod-validation.pipe.js';
import { withoutCustomerData } from './data-error.js';

/**
 * `PUT /api/customers/:id/name` (stage 5, part 6c; the owner's decision of 2026-10-16: WhatsApp gives
 * no names of the phone's address book): the name a manager or an administrator gives a customer,
 * shown before every other — the name of the phone's book, the one the customer gave, the one of
 * WhatsApp; an empty one takes it away, and the automatic name is shown again. The conversations of
 * the customer change with it (`updated_at`), so the other open panels read them again (the trigger
 * of migration 0018). The log names who did it and whether the name was taken away — never the name.
 */
@Controller('customers')
export class CustomerNameController {
  constructor(
    @InjectDb() private readonly db: Db,
    @InjectPinoLogger(CustomerNameController.name) private readonly logger: PinoLogger,
  ) {}

  @Put(':id/name')
  async name(
    @Param('id', new ZodValidationPipe(z.uuid().transform((id) => id.toLowerCase()))) id: string,
    @Body(new ZodValidationPipe(CustomerNameRequestSchema)) body: CustomerNameRequest,
    @CurrentAuth() auth: AuthContext,
  ): Promise<CustomerNameResponse> {
    const manualName = body.name === '' ? null : body.name;
    const found = await withoutCustomerData('name a customer', () =>
      this.db.transaction(async (tx) => {
        const named = await tx
          .update(customers)
          .set({ manualName, updatedAt: sql`now()` })
          .where(eq(customers.id, id))
          .returning({ id: customers.id });
        if (named.length === 0) return false;
        await tx
          .update(conversations)
          .set({ updatedAt: sql`now()` })
          .where(eq(conversations.customerId, id));
        return true;
      }),
    );
    if (!found) throw new NotFoundException('No such customer');
    this.logger.info(
      { customerId: id, managerId: auth.manager.id, cleared: manualName === null },
      'customer named',
    );
    return { manualName };
  }
}
```

Run:

```bash
python3 - <<'PY'
from pathlib import Path

CONTRACT = Path('packages/contracts/src/conversations.ts')
READER = Path('apps/api/src/conversations/conversations-reader.ts')
CONTROLLER = Path('apps/api/src/conversations/conversations.controller.ts')
MODULE = Path('apps/api/src/conversations/conversations-admin.module.ts')
FIXTURE = Path('apps/admin/src/test/conversations.ts')
edits = [
    (
        CONTRACT,
        """    /** As the customer gave it, or as the channel showed it; null until known. */
    name: z.string().nullable(),
""",
        """    /** As the customer gave it, or as the channel showed it; null until known. */
    name: z.string().nullable(),
    /**
     * The name a manager gave the customer (stage 5, part 6c): shown before every other; null — none.
     */
    manualName: z.string().nullable(),
""",
    ),
    (
        CONTRACT,
        "/** The codes of the section's refusals, for the panel's messages. */\n",
        """/** Response of `GET /api/conversations/unread`: the badge of «Диалоги» in the menu (stage 5, part 6c). */
export const UnreadConversationsSchema = z.object({
  /** The conversations with messages of the customer no manager read yet. */
  conversations: z.int().min(0),
});
export type UnreadConversations = z.infer<typeof UnreadConversationsSchema>;

/** The longest name a manager gives a customer. */
export const CUSTOMER_NAME_MAX = 100;

/**
 * Body of `PUT /api/customers/:id/name` (stage 5, part 6c: WhatsApp gives no names of the phone's
 * address book): the name a manager gives the customer, one line, trimmed; an empty one takes it
 * away, and the automatic name is shown again.
 */
export const CustomerNameRequestSchema = z.object({
  name: z
    .string()
    .trim()
    .max(CUSTOMER_NAME_MAX)
    .regex(/^\\P{Cc}*$/u),
});
export type CustomerNameRequest = z.infer<typeof CustomerNameRequestSchema>;

/** Response of the name: as it is kept now; null — none. */
export const CustomerNameResponseSchema = z.object({ manualName: z.string().nullable() });
export type CustomerNameResponse = z.infer<typeof CustomerNameResponseSchema>;

/** The codes of the section's refusals, for the panel's messages. */
""",
    ),
    (
        READER,
        "  PREVIEW_MAX_LENGTH,\n} from '@amin/contracts';\n",
        "  PREVIEW_MAX_LENGTH,\n  type UnreadConversations,\n} from '@amin/contracts';\n",
    ),
    (READER, "  customerName: customers.name,\n", "  customerName: customers.name,\n  manualName: customers.manualName,\n"),
    (READER, "          name: row.customerName,\n", "          name: row.customerName,\n          manualName: row.manualName,\n"),
    (
        READER,
        "  /** A page of the messages of a conversation, newest first; undefined when there is none. */\n",
        """  /**
   * How many conversations have messages of the customer no manager read (stage 5, part 6c): the
   * badge of «Диалоги» in the menu. One count over the partial index `conversations_unread_idx`
   * (migration 0035) — as many rows as there are such conversations, however many there are in all.
   * The condition is a literal, never a parameter: the planner then always sees the index fits.
   */
  async unread(): Promise<UnreadConversations> {
    const [row] = await withoutCustomerData('count the unread conversations', () =>
      this.db
        .select({ count: sql<number>`count(*)::int` })
        .from(conversations)
        .where(and(sql`${conversations.unreadCount} > 0`, isNotNull(conversations.lastMessageAt))),
    );
    return { conversations: row?.count ?? 0 };
  }

  /** A page of the messages of a conversation, newest first; undefined when there is none. */
""",
    ),
    (
        CONTROLLER,
        "  type ReplyResponse,\n} from '@amin/contracts';\n",
        "  type ReplyResponse,\n  type UnreadConversations,\n} from '@amin/contracts';\n",
    ),
    (
        CONTROLLER,
        """    return this.reader.list(query.filter, auth.manager.id, query.before);
  }
""",
        """    return this.reader.list(query.filter, auth.manager.id, query.before);
  }

  /** The badge of «Диалоги» in the menu: how many conversations have unread messages (part 6c). */
  @Get('unread')
  unread(): Promise<UnreadConversations> {
    return this.reader.unread();
  }
""",
    ),
    (
        MODULE,
        "import { CustomerAvatarController } from './customer-avatar.controller.js';\n",
        """import { CustomerAvatarController } from './customer-avatar.controller.js';
import { CustomerNameController } from './customer-name.controller.js';
""",
    ),
    (
        MODULE,
        " * the customers' WhatsApp profile pictures as our storage keeps them (CustomerAvatarController),\n",
        """ * the customers' WhatsApp profile pictures as our storage keeps them (CustomerAvatarController),
 * the name a manager gives a customer (CustomerNameController, stage 5, part 6c),
""",
    ),
    (
        MODULE,
        "  controllers: [ConversationsController, AttachmentsController, CustomerAvatarController],\n",
        """  controllers: [
    ConversationsController,
    AttachmentsController,
    CustomerAvatarController,
    CustomerNameController,
  ],
""",
    ),
    (FIXTURE, "    contactName: null,\n", "    manualName: null,\n    contactName: null,\n"),
]
# Each edit: the file, the text found exactly once, and what it becomes. Nothing is written on a miss.
texts = {}
for path, old, new in edits:
    text = texts.get(path) or path.read_text()
    if text.count(old) != 1:
        raise SystemExit(f'{path}: {text.count(old)} places for {old[:60]!r}')
    texts[path] = text.replace(old, new)
for path, text in texts.items():
    path.write_text(text)
print('contract, reader and routes updated')
PY
```

Expected: `contract, reader and routes updated`.

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `pnpm vitest run packages/contracts/src/customer-name.spec.ts apps/api/test/customer-name-api.int-spec.ts apps/api/test/conversations-api.int-spec.ts`

Expected: PASS — `Test Files  3 passed (3)`, `Tests  20 passed (20)`.

- [ ] **Step 5: Прогнать все проверки**

Run: `pnpm check`

Expected: код 0; `Tests  3137 passed (3137)`, `Test Files  312 passed (312)`; `prettier`, `eslint` и `pnpm build` — код 0. В полном прогоне упал по времени `samo-prices.spec.ts › a large answer` — отдельно прошёл (`Tests  59 passed (59)`), затем `pnpm build` — код 0. Отступление прогона: тест журнала брал первую строку `customer named` файла (её писал предыдущий тест) — поиск сужен по `customerId`, файл записан из плана заново.

- [ ] **Step 6: Коммит**

```bash
git add packages/contracts/src/conversations.ts packages/contracts/src/customer-name.spec.ts apps/api/src/conversations/customer-name.controller.ts apps/api/src/conversations/conversations-reader.ts apps/api/src/conversations/conversations.controller.ts apps/api/src/conversations/conversations-admin.module.ts apps/api/test/customer-name-api.int-spec.ts apps/api/test/conversations-api.int-spec.ts apps/admin/src/test/conversations.ts
git commit -m "feat(api): GET /api/conversations/unread counts the unread conversations by an index; PUT /api/customers/:id/name keeps the name a manager gives a customer (stage 5, part 6c)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---
### Task 9: Админка — бейдж непрочитанных у «Диалогов» и ручное имя клиента

- **Бейдж** (решение владельца: число непрочитанных **диалогов**; звук и уведомления — не делать): у пункта «Диалоги» левого меню — красный кружок с числом (`99+` — больше 99; ноль — без бейджа), подпись для чтения с экрана «Непрочитанных диалогов: N». Запрос `GET /api/conversations/unread` (`useUnreadConversations`) — только для вошедшего менеджера, который может работать с панелью (как `useRealtime`: не до смены пароля). Ключ — `unreadKey()` = `['conversations', 'list', 'unread']`, под `conversationListsKey()`: его перечитывают все существующие поводы — событие `conversation.updated` (новое сообщение клиента меняет `unread_count` и диалог, триггер миграции 0018), действие менеджера (открыл диалог — `read`), «Обновить», `resync` после обрыва связи. Опроса по таймеру нет; новых событий realtime нет.
- **Ручное имя** (`CustomerNameEditor`, под заголовком диалога): «Изменить имя» → поле «Имя клиента» (подсказка: видно только менеджерам; пустое — имя из WhatsApp) → «Сохранить»; «Убрать имя» — если имя задано; «Отмена». После сохранения перечитываются диалог и списки; ошибка — сообщением, набранное остаётся.
- **Порядок показа** (`customerTitle`): ручное → из книги телефона → как назвался → профиль WhatsApp → номер → «Без имени». Строка «Имя в WhatsApp: …» под заголовком — как была.

**Files:**
- Create: `apps/admin/src/conversations/customer-name.tsx`
- Modify: `apps/admin/src/api/conversations.ts`, `apps/admin/src/conversations/use-conversations.ts`, `apps/admin/src/layout/app-layout.tsx`, `apps/admin/src/conversations/conversation-text.ts`, `apps/admin/src/pages/conversation-page.tsx`, `apps/admin/src/i18n/ru.ts` (правка скриптом)
- Test: `apps/admin/src/pages/conversation-name.spec.tsx`, `apps/admin/src/realtime/realtime-unread.spec.tsx` (новые)

**Interfaces:**
- Consumes: `GET /api/conversations/unread`, `PUT /api/customers/:id/name`, `customer.manualName` (задача 8).
- Produces: `getUnreadConversations`, `setCustomerName` (`api/conversations.ts`); `unreadKey`, `useUnreadConversations(enabled)`, `useCustomerName(conversationId)` (`use-conversations.ts`); `CustomerNameEditor`.

- [ ] **Step 1: Написать падающие тесты**

Создайте `apps/admin/src/pages/conversation-name.spec.tsx`:

```tsx
import { screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  calls,
  conversation,
  customer,
  ID,
  message,
  signedIn,
  withConversation,
} from '../test/conversations.js';
import { renderApp } from '../test/render-app.js';

const CUSTOMER = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f11';
const NAME_ROUTE = `PUT /api/customers/${CUSTOMER}/name`;

/** The name a manager gives a customer (stage 5, part 6c). */
describe('the name a manager gives a customer', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("names the customer before the name of the owner's phone and of WhatsApp", async () => {
    const api = signedIn();
    withConversation(
      api,
      conversation({
        customer: customer({
          manualName: 'Айгуль, Анталья в октябре',
          contactName: 'Айгуль',
          whatsappName: 'Aigul',
        }),
      }),
      [message()],
    );
    renderApp(`/conversations/${ID}`);

    expect(
      await screen.findByRole('heading', { name: 'Айгуль, Анталья в октябре' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Имя в WhatsApp: Aigul')).toBeInTheDocument();
  });

  it('keeps the name a manager types, and takes it away again', async () => {
    const api = signedIn();
    let current = conversation({ customer: customer({ name: null, whatsappName: 'Aigul' }) });
    withConversation(api, current, [message()]);
    api.on('GET', `/conversations/${ID}`, () => ({ status: 200, body: current }));
    api.on('PUT', `/customers/${CUSTOMER}/name`, (init) => {
      const { name } = JSON.parse(init.body as string) as { name: string };
      const manualName = name === '' ? null : name;
      current = conversation({
        customer: customer({ name: null, whatsappName: 'Aigul', manualName }),
      });
      return { status: 200, body: { manualName } };
    });
    const { user } = renderApp(`/conversations/${ID}`);
    expect(await screen.findByRole('heading', { name: 'Aigul' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Изменить имя' }));
    await user.type(screen.getByLabelText(/Имя клиента/), 'Айгуль (Анталья)');
    await user.click(screen.getByRole('button', { name: 'Сохранить' }));

    expect(await screen.findByRole('heading', { name: 'Айгуль (Анталья)' })).toBeInTheDocument();
    expect(screen.queryByLabelText(/Имя клиента/)).not.toBeInTheDocument();
    expect(calls(api, NAME_ROUTE).map((call) => call.body)).toEqual([{ name: 'Айгуль (Анталья)' }]);

    await user.click(screen.getByRole('button', { name: 'Изменить имя' }));
    expect(screen.getByLabelText(/Имя клиента/)).toHaveValue('Айгуль (Анталья)');
    await user.click(screen.getByRole('button', { name: 'Убрать имя' }));

    expect(await screen.findByRole('heading', { name: 'Aigul' })).toBeInTheDocument();
    expect(calls(api, NAME_ROUTE).at(-1)?.body).toEqual({ name: '' });
  });

  it('says why a name was not kept, and keeps what was typed', async () => {
    const api = signedIn();
    withConversation(api, conversation(), [message()]);
    api.on('PUT', `/customers/${CUSTOMER}/name`, {
      status: 400,
      body: { statusCode: 400, code: 'VALIDATION_FAILED', message: 'Invalid request' },
    });
    const { user } = renderApp(`/conversations/${ID}`);

    await user.click(await screen.findByRole('button', { name: 'Изменить имя' }));
    await user.type(screen.getByLabelText(/Имя клиента/), 'Айгуль');
    await user.click(screen.getByRole('button', { name: 'Сохранить' }));

    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.getByLabelText(/Имя клиента/)).toHaveValue('Айгуль');
  });
});
```

Создайте `apps/admin/src/realtime/realtime-unread.spec.tsx`:

```tsx
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { calls, ID, signedIn, STAFF } from '../test/conversations.js';
import { renderApp } from '../test/render-app.js';

const UNREAD_ROUTE = 'GET /api/conversations/unread';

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

/** The badge of «Диалоги» in the menu (stage 5, part 6c): how many conversations are unread. */
describe('the unread conversations in the menu', () => {
  beforeEach(() => {
    FakeSocket.instances = [];
    vi.stubGlobal('WebSocket', FakeSocket);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('shows how many conversations are unread, and follows the live updates without asking on its own', async () => {
    const api = signedIn();
    let unread = 2;
    api.on('GET', '/conversations/unread', () => ({
      status: 200,
      body: { conversations: unread },
    }));
    renderApp('/');

    const link = await screen.findByRole('link', { name: /^Диалоги/ });
    await waitFor(() => expect(within(link).getByText('2')).toBeInTheDocument());
    expect(within(link).getByLabelText('Непрочитанных диалогов: 2')).toBeInTheDocument();
    await waitFor(() => expect(FakeSocket.instances).toHaveLength(1));
    latest().open();
    const asked = calls(api, UNREAD_ROUTE).length;

    unread = 3;
    latest().deliver({ type: 'conversation.updated', conversationId: ID });

    await waitFor(() => expect(within(link).getByText('3')).toBeInTheDocument());
    expect(calls(api, UNREAD_ROUTE)).toHaveLength(asked + 1);
  });

  it('shows no badge when every conversation is read', async () => {
    const api = signedIn();
    api.on('GET', '/conversations/unread', { status: 200, body: { conversations: 0 } });
    renderApp('/');

    await waitFor(() => expect(calls(api, UNREAD_ROUTE).length).toBeGreaterThan(0));
    const link = screen.getByRole('link', { name: 'Диалоги' });
    expect(within(link).queryByText('0')).not.toBeInTheDocument();
  });

  it('asks nothing for a manager who must change the password first', async () => {
    const api = signedIn({ ...STAFF, mustChangePassword: true } as never);
    renderApp('/change-password');

    expect(await screen.findByRole('heading', { name: 'Смена пароля' })).toBeInTheDocument();
    expect(calls(api, UNREAD_ROUTE)).toEqual([]);
  });
});
```

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `pnpm vitest run apps/admin/src/pages/conversation-name.spec.tsx apps/admin/src/realtime/realtime-unread.spec.tsx`

Expected: FAIL — пять из шести: заголовок с ручным именем не найден (`Unable to find role="heading" and name "Айгуль, Анталья в октябре"`), нет кнопки «Изменить имя» (`Unable to find role="button" and name "Изменить имя"` — два теста), бейджа нет (`Unable to find an element with the text: 2`), запроса `GET /api/conversations/unread` нет (`expected 0 to be greater than 0`). Проходит «asks nothing for a manager who must change the password first» (запроса нет и до кода). `Test Files  2 failed (2)`, `Tests  5 failed | 1 passed (6)`.

- [ ] **Step 3: Бейдж и имя**

Создайте `apps/admin/src/conversations/customer-name.tsx`:

```tsx
import { type ConversationSummary, CUSTOMER_NAME_MAX } from '@amin/contracts';
import { Alert, Button, Group, Stack, TextInput } from '@mantine/core';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { errorMessage } from '../api/error-message.js';
import { useCustomerName } from './use-conversations.js';

/**
 * The name a manager gives the customer (stage 5, part 6c; the owner's decision: WhatsApp gives no
 * names of the phone's address book): «Изменить имя» opens the field with the name given, if any;
 * «Сохранить» keeps it, «Убрать имя» takes it away and the automatic name is shown again. It is
 * shown before every other name, in the conversation and in the lists, to every manager.
 */
export function CustomerNameEditor({
  conversationId,
  customer,
}: {
  conversationId: string;
  customer: ConversationSummary['customer'];
}) {
  const { t } = useTranslation();
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState('');
  const save = useCustomerName(conversationId);

  if (!editing) {
    return (
      <Group>
        <Button
          variant="subtle"
          size="compact-sm"
          onClick={() => {
            save.reset();
            setValue(customer.manualName ?? '');
            setEditing(true);
          }}
        >
          {t('conversations.customer.name.edit')}
        </Button>
      </Group>
    );
  }
  const submit = (name: string) =>
    save.mutate({ customerId: customer.id, name }, { onSuccess: () => setEditing(false) });
  return (
    <Stack
      gap="xs"
      component="form"
      onSubmit={(event) => {
        event.preventDefault();
        submit(value);
      }}
    >
      <TextInput
        label={t('conversations.customer.name.label')}
        description={t('conversations.customer.name.hint')}
        value={value}
        maxLength={CUSTOMER_NAME_MAX}
        onChange={(event) => setValue(event.currentTarget.value)}
        data-autofocus
      />
      <Group gap="xs">
        <Button type="submit" loading={save.isPending}>
          {t('conversations.customer.name.save')}
        </Button>
        {customer.manualName !== null && (
          <Button variant="default" disabled={save.isPending} onClick={() => submit('')}>
            {t('conversations.customer.name.clear')}
          </Button>
        )}
        <Button variant="subtle" disabled={save.isPending} onClick={() => setEditing(false)}>
          {t('conversations.customer.name.cancel')}
        </Button>
      </Group>
      {save.error && (
        <Alert color="red" role="alert">
          {errorMessage(save.error, t)}
        </Alert>
      )}
    </Stack>
  );
}
```

Run:

```bash
python3 - <<'PY'
from pathlib import Path

API = Path('apps/admin/src/api/conversations.ts')
HOOKS = Path('apps/admin/src/conversations/use-conversations.ts')
LAYOUT = Path('apps/admin/src/layout/app-layout.tsx')
TEXT = Path('apps/admin/src/conversations/conversation-text.ts')
PAGE = Path('apps/admin/src/pages/conversation-page.tsx')
RU = Path('apps/admin/src/i18n/ru.ts')
edits = [
    (
        API,
        "  ConversationsResponseSchema,\n",
        "  ConversationsResponseSchema,\n  type CustomerNameResponse,\n  CustomerNameResponseSchema,\n",
    ),
    (
        API,
        "  ShownOffersResponseSchema,\n} from '@amin/contracts';\n",
        "  ShownOffersResponseSchema,\n  type UnreadConversations,\n  UnreadConversationsSchema,\n} from '@amin/contracts';\n",
    ),
    (
        API,
        "/** Where the file of an attachment is served (the session cookie goes with it). */\n",
        """/** How many conversations have unread messages: the badge of «Диалоги» (stage 5, part 6c). */
export function getUnreadConversations(signal?: AbortSignal): Promise<UnreadConversations> {
  return apiRequest('/conversations/unread', { schema: UnreadConversationsSchema, signal });
}

/** The name a manager gives the customer; empty — none, the automatic one is shown again. */
export function setCustomerName(customerId: string, name: string): Promise<CustomerNameResponse> {
  return apiRequest(`/customers/${encodeURIComponent(customerId)}/name`, {
    method: 'PUT',
    body: { name },
    schema: CustomerNameResponseSchema,
  });
}

/** Where the file of an attachment is served (the session cookie goes with it). */
""",
    ),
    (HOOKS, "  getShownOffers,\n", "  getShownOffers,\n  getUnreadConversations,\n"),
    (HOOKS, "  sendReply,\n", "  sendReply,\n  setCustomerName,\n"),
    (
        HOOKS,
        "export const messagesKey = (id: string) => [...CONVERSATIONS_KEY, 'messages', id] as const;\n",
        """export const messagesKey = (id: string) => [...CONVERSATIONS_KEY, 'messages', id] as const;
/**
 * The count of the unread conversations (the badge of the menu, stage 5, part 6c): under the lists,
 * so whatever reads them again — a change of a conversation (realtime/), an action, a refresh, a
 * gap in the updates — reads it too. Nothing asks for it on a timer.
 */
export const unreadKey = () => [...conversationListsKey(), 'unread'] as const;
""",
    ),
    (
        HOOKS,
        "/** After a reply or an action: the conversation, its messages and the lists load again. */\n",
        """/**
 * How many conversations have unread messages; 0 until known, after a failure, and while `enabled`
 * is false (no manager who may use the panel: nothing is asked).
 */
export function useUnreadConversations(enabled: boolean): number {
  const unread = useQuery({
    queryKey: unreadKey(),
    queryFn: ({ signal }) => getUnreadConversations(signal),
    enabled,
  });
  return enabled ? (unread.data?.conversations ?? 0) : 0;
}

/**
 * The name a manager gives the customer of the conversation (stage 5, part 6c); empty — none. The
 * conversation and the lists load again with it.
 */
export function useCustomerName(conversationId: string) {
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

/** After a reply or an action: the conversation, its messages and the lists load again. */
""",
    ),
    (
        LAYOUT,
        "import { useCurrentManager, useLogout } from '../auth/session.js';\n",
        """import { useCurrentManager, useLogout } from '../auth/session.js';
import { useUnreadConversations } from '../conversations/use-conversations.js';
""",
    ),
    (
        LAYOUT,
        """ * who may use the panel, and says when they are lost; the switch of its chime is in the header.
 */
""",
        """ * who may use the panel, and says when they are lost; the switch of its chime is in the header.
 * «Диалоги» in the menu carries how many conversations are unread (stage 5, part 6c).
 */
""",
    ),
    (
        LAYOUT,
        """  const live = useRealtime(
    me.data !== undefined && me.data !== null && !me.data.mustChangePassword,
  );
""",
        """  // A manager who may use the panel: the live updates, and the count of the unread conversations.
  const active = me.data !== undefined && me.data !== null && !me.data.mustChangePassword;
  const live = useRealtime(active);
  const unread = useUnreadConversations(active);
""",
    ),
    (
        LAYOUT,
        """            label={item.label}
            onClick={close}
""",
        """            label={item.label}
            rightSection={
              item.to === '/conversations' && unread > 0 ? (
                <Badge
                  size="sm"
                  circle={unread < 10}
                  color="red"
                  aria-label={t('layout.unread', { count: unread })}
                >
                  {unread > 99 ? '99+' : unread}
                </Badge>
              ) : undefined
            }
            onClick={close}
""",
    ),
    (
        TEXT,
        """ * How a customer is named: as the owner's phone has them (its address book), else the name they
 * gave, else their name in WhatsApp, else the number, else «Без имени».
""",
        """ * How a customer is named: as a manager named them (stage 5, part 6c), else as the owner's phone
 * has them (its address book), else the name they gave, else their name in WhatsApp, else the
 * number, else «Без имени».
""",
    ),
    (
        TEXT,
        "    /** Not known where only the name and the number are (the deliveries tab of «Ошибки»). */\n",
        """    /** Not known where only the name and the number are (the deliveries tab of «Ошибки»). */
    manualName?: string | null;
""",
    ),
    (
        TEXT,
        "  for (const name of [customer.contactName, customer.name, customer.whatsappName]) {\n",
        """  for (const name of [
    customer.manualName,
    customer.contactName,
    customer.name,
    customer.whatsappName,
  ]) {
""",
    ),
    (
        PAGE,
        "import { conversationsErrorMessage } from '../conversations/conversations-error.js';\n",
        """import { conversationsErrorMessage } from '../conversations/conversations-error.js';
import { CustomerNameEditor } from '../conversations/customer-name.js';
""",
    ),
    (
        PAGE,
        """                  {t('conversations.customer.whatsappName', { name: whatsappName })}
                </Text>
              )}
              <ConversationBadges conversation={current} />
""",
        """                  {t('conversations.customer.whatsappName', { name: whatsappName })}
                </Text>
              )}
              <ConversationBadges conversation={current} />
              <CustomerNameEditor conversationId={current.id} customer={current.customer} />
""",
    ),
    (
        RU,
        "    conversations: 'Диалоги',\n    leads: 'Заявки',\n",
        """    conversations: 'Диалоги',
    // The badge of «Диалоги» (stage 5, part 6c): how many conversations are unread.
    unread: 'Непрочитанных диалогов: {{count}}',
    leads: 'Заявки',
""",
    ),
    (
        RU,
        """      whatsappName: 'Имя в WhatsApp: {{name}}',
    },
""",
        """      whatsappName: 'Имя в WhatsApp: {{name}}',
      // The name a manager gives the customer (stage 5, part 6c).
      name: {
        edit: 'Изменить имя',
        label: 'Имя клиента',
        hint: 'Его видят только менеджеры. Пустое — имя, которое показывалось до этого.',
        save: 'Сохранить',
        clear: 'Убрать имя',
        cancel: 'Отмена',
      },
    },
""",
    ),
]
# Each edit: the file, the text found exactly once, and what it becomes. Nothing is written on a miss.
texts = {}
for path, old, new in edits:
    text = texts.get(path) or path.read_text()
    if text.count(old) != 1:
        raise SystemExit(f'{path}: {text.count(old)} places for {old[:60]!r}')
    texts[path] = text.replace(old, new)
for path, text in texts.items():
    path.write_text(text)
print('panel updated')
PY
```

Expected: `panel updated`.

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `pnpm vitest run apps/admin/src/pages/conversation-name.spec.tsx apps/admin/src/realtime/realtime-unread.spec.tsx apps/admin/src/pages/conversation-profile.spec.tsx apps/admin/src/realtime/realtime.spec.tsx apps/admin/src/pages/pages.spec.tsx`

Expected: PASS — `Test Files  5 passed (5)`, `Tests  42 passed (42)`.

- [ ] **Step 5: Прогнать все проверки и сборку панели**

Run: `pnpm check && bash scripts/e2e-smoke.sh`

Expected: код 0; `Tests  3146 passed (3146)`, `Test Files  314 passed (314)`; `prettier`, `eslint` и `pnpm build` — код 0 (основной файл админки 132,88 kB gzip); `e2e-smoke.sh` — `"applied":36`, `e2e exit: 0 4 passed`, `error lines: 0`. В полном прогоне упал по времени `samo-prices.spec.ts › a large answer` — отдельно прошёл (`Tests  59 passed (59)`), затем `pnpm build` — код 0.

- [ ] **Step 6: Коммит**

```bash
git add apps/admin/src/conversations/customer-name.tsx apps/admin/src/api/conversations.ts apps/admin/src/conversations/use-conversations.ts apps/admin/src/layout/app-layout.tsx apps/admin/src/conversations/conversation-text.ts apps/admin/src/pages/conversation-page.tsx apps/admin/src/i18n/ru.ts apps/admin/src/pages/conversation-name.spec.tsx apps/admin/src/realtime/realtime-unread.spec.tsx
git commit -m "feat(admin): «Диалоги» in the menu shows how many conversations are unread, read again by the live updates; a manager names a customer, and that name comes first (stage 5, part 6c)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---
### Task 10: Документы

README (живые исправления части 6c), спецификация (`customers.manual_name`, история до подключения, `webhook.process`) и карта этапа 5 (строка части 6c в разделе 4, «Переносы из части 6c (план)» — с точными текстами промптов для владельца, строки «Что нужно от владельца», «Итоги частей»).

**Files:**
- Modify: `README.md`, `docs/superpowers/specs/2026-10-05-travel-platform-design.md`, `docs/superpowers/plans/2026-10-14-stage-5/README.md` (правка скриптом)

- [ ] **Step 1: Обновить документы**

Run:

```bash
python3 - <<'PY'
from pathlib import Path

README = Path('README.md')
SPEC = Path('docs/superpowers/specs/2026-10-05-travel-platform-design.md')
MAP = Path('docs/superpowers/plans/2026-10-14-stage-5/README.md')

FIXES_ITEM = (
    '- **Исправления по живому тесту** (этап 5, часть 6c; миграция `0035_customer_name`). '
    '`webhook.process` разбирается пачками по 25 (`QueueDefinition.batchSize`): следующая пачка — '
    'сразу, пока они приходят полными; по порядку поступления; упавшее событие повторяется одно '
    '(после перезапуска сессии сотни квитанций — секунды, а не минуты). Сообщение, написанное до '
    'новой привязки номера, сохраняется, если пришло на webhook, пока работала прежняя привязка, и '
    'не позже 10 минут после написания (`isHistory`): живое сообщение, которое очередь разобрала '
    'после привязки; каждое недобавленное сообщение — строка `channel event applied` с `update: '
    'dropped` и причиной (`before-connection`, `unknown-chat`). Язык хода AI — тот, на котором '
    'клиент попросил отвечать («отвечайте на русском», «орусча жазыңыз»), иначе язык самого '
    'нового из 5 сообщений, где он понятен (ң/ө/ү или обиходное кыргызское слово — кыргызский; 8+ '
    'русских букв — русский; короче или латиница — решает предыдущее). Подсказка распознаванию '
    'речи: русский или кыргызский, кириллицей, без перевода. На вопросы «как оплатить, '
    'забронировать, где офис» AI отвечает по правилам агентства и базе знаний (`AI_RULES`), '
    '`cannot_help` — для того, что делает только менеджер. «Обновить» не просит файлы удалённых '
    'сообщений; удаление помечает несохранённый файл `gone:`; неудачный шаг — строка `refresh step '
    'failed` (вид шага, имя ошибки, HTTP-статус WAHA). В меню у «Диалогов» — число непрочитанных '
    'диалогов (`GET /api/conversations/unread`, частичный индекс `conversations_unread_idx`; '
    'перечитывается событиями realtime, без опроса). Менеджер задаёт имя клиента (`PUT '
    '/api/customers/:id/name`, `customers.manual_name`, до 100 символов): оно показывается первым, '
    'пустое возвращает автоматическое (из книги телефона, как назвался, из WhatsApp); в журнале — '
    'без самого имени.\n'
)

edits = [
    (
        SPEC,
        '| `customers` | `name`, `phone`, `language` (`ru`, `ky`), `consent_at` |',
        '| `customers` | `name`, `phone`, `language` (`ru`, `ky`), `consent_at`, `manual_name` (имя, '
        'которое дал менеджер в админке; показывается первым — этап 5, часть 6c) |',
    ),
    (
        SPEC,
        '- При первом подключении backend загружает из WAHA список уже существующих чатов и помечает их '
        'как `preexisting`. Старая переписка в базу не импортируется.',
        '- При первом подключении backend загружает из WAHA список уже существующих чатов и помечает их '
        'как `preexisting`. Старая переписка в базу не импортируется. Сообщение, написанное до новой '
        'привязки номера, добавляется, только если пришло, пока работала прежняя привязка, и вскоре '
        'после написания: живое сообщение, которое очередь разобрала позже (этап 5, часть 6c).',
    ),
    (
        SPEC,
        '| `webhook.process` | пришло событие от WAHA или Meta | да |',
        '| `webhook.process` | пришло событие от WAHA или Meta (пачками до 25, по порядку поступления; '
        'этап 5, часть 6c) | да |',
    ),
]
# Each edit: the file, the text found exactly once, and what it becomes. Nothing is written on a miss.
texts = {}
for path, old, new in edits:
    text = texts.get(path) or path.read_text()
    if text.count(old) != 1:
        raise SystemExit(f'{path}: {text.count(old)} places for {old[:60]!r}')
    texts[path] = text.replace(old, new)

# The README: the item after the one of the forms of WhatsApp's messages (stage 4, part 7).
lines = README.read_text().split('\n')
places = [i for i, line in enumerate(lines) if line.startswith('- **Формы сообщений WhatsApp и галочки** (этап 4, часть 7).')]
if len(places) != 1:
    raise SystemExit(f'README.md: {len(places)} items of the forms of messages')
lines.insert(places[0] + 1, FIXES_ITEM.rstrip('\n'))
texts[README] = '\n'.join(lines)

text = MAP.read_text()
ROW = (
    '| 6c | Исправления по живому тесту владельца (2026-10-15) | Очередь `webhook.process` пачками; '
    'сообщение до новой привязки не теряется, отброс — в журнале; язык ответа — по просьбе клиента или '
    'самому новому понятному сообщению; подсказка распознаванию; вопросы об оплате — без передачи '
    'менеджеру; «Обновить» без файлов удалённых сообщений; бейдж непрочитанных диалогов в меню; '
    'ручное имя клиента | 6b | Тесты задач; `pnpm check`, `pnpm build && e2e-smoke.sh`; после '
    'выкладки «Обновить» возвращает сообщение 2026-10-15 19:35 | да (`0035_customer_name`) | M, 10 '
    'задач |'
)
lines = text.split('\n')
places = [i for i, line in enumerate(lines) if line.startswith('| 6b | Адрес и удобства отеля; порог поиска базы знаний |')]
if len(places) != 1:
    raise SystemExit(f'map: {len(places)} rows of part 6b')
lines.insert(places[0] + 1, ROW)
text = '\n'.join(lines)

OWNER_ROWS = (
    '| После выкладки части 6c | «AI → Промпты» → «Правила агентства»: удалить первый абзац (заглушку '
    'миграции 0029) — текст в «Переносах из части 6c» | Заглушка велит отвечать «уточнит менеджер» на '
    'вопросы об офисе, часах работы и оплате |\n'
    '| После выкладки части 6c | «AI → Промпты» → «Продажи»: заменить п. 6 текстом из «Переносов из '
    'части 6c» | П. 6 передаёт менеджеру вопросы об оплате и бронировании |\n'
)
anchor = '| В день части 7 | Телефон и 30–60 минут: голосовые, фото, альбом, снимок тура, вопросы по базе знаний | Живая проверка |\n'
if text.count(anchor) != 1:
    raise SystemExit(f'map: {text.count(anchor)} rows of the day of part 7')
text = text.replace(anchor, anchor + OWNER_ROWS)

CARRY = """### Переносы из части 6c (план)

Исправления по живому тесту владельца 2026-10-15 (план `06c-live-fixes.md`; диагнозы координатора). Решения владельца: бейдж — число непрочитанных **диалогов**; имя клиента — ручное, в админке (имён из книги телефона WhatsApp не отдаёт); звук и уведомления на новые сообщения и отметка «прочитано» при открытии диалога — **не делать**.

- **Владельцу, в «AI → Промпты»** (тексты администратора; миграцией не меняются):
  1. «Правила агентства» (`system.agency`, сейчас v2): удалить первый абзац целиком — «Сведения о турфирме ещё не заполнены. Не придумывай их: на вопросы об офисе, часах работы, оплате, рассрочке и услугах кроме туров отвечай, что это уточнит менеджер.» — и сохранить (будет v3). Строки ниже (адрес, часы работы, оплата) оставить.
  2. «Продажи» (`system.sales`, v1): п. 6 заменить на «6. Если клиент хочет скидку или особые условия, просит оформить документы или оплатить прямо сейчас, или хочет поговорить с человеком — передай диалог менеджеру. На вопросы, как оплатить, как забронировать тур, где офис и когда он работает, отвечай по правилам агентства и базе знаний: забронировать — это выбрать тур и оформить заявку, дальше менеджер поможет с оплатой.»

  `AI_RULES` (код) уже требует отвечать на такие вопросы по правилам агентства и базе знаний и сильнее этих текстов; правка убирает противоречие, из-за которого модель могла бы колебаться.
- **После выкладки** (координатор): «Обновить» в диалоге тестового номера владельца — сообщение клиента 2026-10-15 19:35 UTC (событие сохранено, получено через 1 с после написания, `connected_at` 19:40:31) возвращается (`messages: 1`), «Не получилось шагов» больше нет; счётный SQL — событий `message.any` без сообщения в чатах из списка (кроме шапок альбомов) — 0; в журнале worker нет `refresh step failed`. При следующем перезапуске сессии (только с «да» владельца) — `job completed` у `webhook.process` идут пачками, задержка событий — секунды.
- **Часть 7.** `ai-eval`: (1) «как оплатить и где ваш офис?» — ответ по статье базы знаний без `handoff_to_human` (нужна статья в мире `ai-eval`); (2) кыргызское голосовое, затем русское — ответ на русском; (3) «орусча жазыңызчы» — ответ на русском. Живое: кыргызское голосовое — расшифровка кириллицей (`extract_language` не `en`); если латиница останется — второй сервис распознавания отдельным решением владельца (вопрос 4 карты).
- **Список кыргызских слов** (`KYRGYZ_WORDS`, `ai-context.ts`) — дополнять по живым диалогам, если короткие кыргызские фразы без ң/ө/ү будут читаться как русские.
- **Просьба о языке с отрицанием** («не пишите на русском») читается как просьба отвечать по-русски (`askedLanguageOf` → `ru`) — редкий случай, язык по умолчанию от этого не меняется; дополнить, если встретится в живых диалогах.
- **Имя клиента** показывается в «Диалогах» (заголовок, список); в «Заявках» — имя из заявки, как было. Понадобится там — отдельная правка.
- **Оставлено:** звук и уведомления на новые сообщения (п. 8 владельца), `sendSeen` при открытии диалога (п. 10) — по решению владельца; повторная привязка номера ради имён из книги — не нужна. Тревога потерянных сообщений («Каналы», `LostMessages.count`) по-прежнему считает только написанное после привязки.

"""
anchor = '## 6. Учесть из этапов 1–4\n'
if text.count(anchor) != 1:
    raise SystemExit(f'map: {text.count(anchor)} places for the section 6')
text = text.replace(anchor, CARRY + anchor)

RESULT = (
    '- **Часть 6c** — план `06c-live-fixes.md` (10 задач: очередь `webhook.process` пачками; сообщение '
    'до новой привязки и журнал отбросов; язык ответа; подсказка распознаванию; вопросы об оплате; '
    '«Обновить» и файлы удалённых сообщений; миграция `0035_customer_name`; API непрочитанных и '
    'имени; админка — бейдж и имя; документы). Основа — вершина части 6b `ad5a221` (после слияния 6b: '
    '`git rebase --onto main ad5a221 stage-5-part-6c`). Миграция `0035_customer_name`. '
    'Тесты: 3103 → 3146 (306 → 314 файлов; из 43 — 2 теста исправлений 6b в `main`); `db:check` — без замечаний; `e2e-smoke.sh` — '
    '`"applied":36`, 4 passed, `error lines: 0`; основной файл админки 132,63 → 132,88 kB gzip; '
    '`check-files` — 0 расхождений. После выкладки — «Обновить» в диалоге владельца (сообщение '
    '2026-10-15 19:35) и две правки промптов владельцем (см. «Переносы из части 6c»).\n'
)
if not text.endswith('\n'):
    text += '\n'
text += RESULT
texts[MAP] = text

for path, text in texts.items():
    path.write_text(text)
print('documents updated')
PY
```

Expected: `documents updated`.

- [ ] **Step 2: Проверить документы**

Run: `pnpm format:check`

Expected: `All matched files use Prettier code style!` (код 0). Полный `pnpm check` после задачи 10 — `Tests  3146 passed (3146)`, `Test Files  314 passed (314)`: документы тестов не меняют.

- [ ] **Step 3: Коммит**

```bash
git add README.md docs/superpowers/specs/2026-10-05-travel-platform-design.md docs/superpowers/plans/2026-10-14-stage-5/README.md
git commit -m "docs(stage-5): part 6c — the fixes of the owner's live test: the queue in batches, a message read after a new link, the language, payment questions, «Обновить», the unread badge and the name of a customer

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```
