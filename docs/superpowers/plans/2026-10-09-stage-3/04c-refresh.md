# Этап 3, часть 4c. Кнопка «Обновить» в «Диалогах» — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ] `) syntax for tracking.

**Goal:** Просьба владельца (2026-10-12, дословно): «давай в каждом чате и в списке чатов добавим везде кнопку рефреш чтобы все обновить проверить и отобразить». Кнопка «Обновить» — в заголовке открытого диалога и над списком диалогов (все диалоги). Обновление идёт задачей pg-boss `conversation.refresh` и для каждого диалога с номером из списка разрешённых: сверяет его чаты с WhatsApp за сутки (сверка не сдвигает своё окно), заново читает сохранённые события `message.any` его чатов, по которым нет сообщения (так вернутся 6 сообщений владельца с телефона 2026-10-12 15:33–17:28, выброшенные `isSelfChat` части 7), заново загружает упавшие файлы (4 вложения «Файл не получен») и спрашивает профиль клиента. Итог — только числа. Плюс сигнал о потерях: число сообщений чатов из списка за сутки, чьё событие обработано, а сообщения нет, — строка журнала и предупреждение в «Каналах».

**Architecture:** База — рукописная миграция `0021_channel_event_chats`: функции `waha_event_chat(jsonb)` и `waha_event_message_id(jsonb)` (то же, что `chatIdOf`/`chatOf` и `canonicalMessageId`, в SQL) и частичный индекс `channel_events_message_chat_idx` по чату события (`channel = 'whatsapp' AND event = 'message.any'`). `LostMessages` (`apps/api/src/channels/whatsapp/lost-messages.ts`) — одним запросом события чатов без сообщения (антисоединение с `messages` по уникальному `(channel, external_id)`), событие сообщения, число потерь. Worker: `ChannelEventProcessor.replay`, `WhatsAppReconciler.reconcileNumber`, `WhatsAppProfiles.refresh(…, force)`, `ConversationRefresher` (`conversation-refresh.ts`) за очередью `conversation.refresh`; `JobRunner` сохраняет объект, возвращённый обработчиком, как `output` задачи; `QueueService.findJob`, `findLatest`. Web: `ConversationRefreshes` (`conversation-refreshes.ts`; частота — по последней задаче ключа), `POST /api/conversations/:id/refresh`, `POST /api/conversations/refresh`, `GET /api/conversations/refresh/:refreshId`, `GET /api/channels/whatsapp/losses`. Админка: `refresh-button.tsx`, `useConversationsRefresh` (опрос состояния раз в 1,5 с), предупреждение в «Каналах». Контракты: `conversation-refresh.ts`, `WhatsAppLossesSchema`. Новых переменных окружения и зависимостей нет.

**Tech Stack:** то же, что в частях 1–7 и 4b (Node.js 24, TypeScript 6, NestJS 12 на Fastify 5, zod 4, Drizzle 0.45 и PostgreSQL 18, pg-boss 12, Vitest 5, React 19, Mantine 9, TanStack Query 5).

**Spec:** `docs/superpowers/specs/2026-10-05-travel-platform-design.md` — разделы 4 «Общение», 8 «Каналы» («Сверка»), 9 «Админка» («Диалоги»), 10 «Фоновые задачи», 12 «Безопасность». Общий план этапа: `docs/superpowers/plans/2026-10-09-stage-3/README.md` — «Переносы из части 4b» (повторная загрузка упавших файлов, шесть сообщений с телефона), §9 (итоги части 4b). Порядок работы — `docs/superpowers/PROCESS.md`.

**Откуда взят код плана.** Текст плана написан сразу с полным кодом, по `main` 80d4a6a (часть 4b слита): файл, который план заменяет целиком, — это файл `main` 80d4a6a (или предыдущей задачи плана) с правками плана; код отдельно не собирался и не запускался до плана. Затем план применён **один раз** к чистой копии `main` 80d4a6a задача за задачей (`apply-step.mjs`: файлы — ровно как в блоках кода плана, команды — как написаны); строки `Tests`, `Test Files` и описания падений ниже — из этого прогона; после каждой задачи `pnpm check` завершался с кодом 0, после задачи 7 — `pnpm build` и `bash scripts/e2e-smoke.sh` без замечаний. Отступления прогона — исправлены в тексте плана, файлы записаны из плана заново: (1) в задаче 1 строки `conversations` в тестах вставлялись без `mode` (столбец обязателен, `23502`) — теперь `mode: 'ai'` (то же в `conversation-refresh-api.int-spec.ts` задачи 4, до её прогона); (2) там же `pnpm check` нашёл в тестах тип события `ReturnType<typeof wamessage>`, который не принимает `to: null` формы GOWS (`TS2322`), — теперь `Record<string, unknown> & { id: string }` (так же в тестах задач 2 и 3, до их прогона), и `beforeAll(async …)` без `await` (`require-await`) — теперь без `async`. Числа шагов задачи 1 — после этих правок. Задачи 2–7 прошли как написаны. В задаче 7 файл этого плана в прогоне положен в папку этапа до шага 1 (как это сделает координатор). Шаги «тесты падают» и «тесты проходят» запускают только файлы задачи (`pnpm vitest run <файлы>`), весь набор — в `pnpm check` каждой задачи. До части — `Tests  2349 passed (2349)` и `Test Files  187 passed (187)`, последняя миграция `0020_customer_profiles`; шаг 1 задачи 1 проверяет, что заменяемые целиком файлы — те же. Если результат команды отличается от указанного — это расхождение плана с реальностью: остановитесь и сообщите. Для шагов «тесты падают» главное — какие тесты падают и почему. Ни один шаг задач 1–7 не обращается к настоящему WAHA, WhatsApp или серверу: тесты используют подставной клиент WAHA, `FakeWahaServer` и свои номера (`9963…`, `9967…`, `9968…` со случайным хвостом); ключи — выдуманные строки.

**Решения части** (координатор задал направление; подробности выбраны здесь, легко поменять):

| Что | Значение | Где |
| --- | --- | --- |
| Разбиение | восемь задач: поиск потерянных событий (миграция, `LostMessages`); повтор события, сверка одного номера, профиль по требованию; задача `conversation.refresh`; API; кнопки в админке; сигнал о потерях; документы; живая проверка (координатор, без кода). Исполнителям — пачки 1–2, 3–4, 5–6, 7 | — |
| Чат события | SQL-функция `waha_event_chat` повторяет `chatIdOf` + `chatOf`: `from` клиента, `to` своего, пустая сторона — чат из id `true_/false_<чат>_<id>`; приводится к `<цифры>@c.us` (оба сервера, без устройства) или `<цифры>@lid`; не личный чат — NULL. Чаты диалога — его номера из списка (`@c.us`) и LID: из `customer_identities` и `whatsapp_contacts`. Равенство SQL и TS проверяет тест на формах OpenAPI и GOWS | `0021_channel_event_chats.sql`, `lost-messages.ts` |
| «События без сообщения» без N+1 и полного прохода | один запрос: частичный индекс по `(waha_event_chat(payload), received_at)` только для `message.any` WhatsApp, `NOT EXISTS` по `messages_channel_external_id_key`; одно событие на сообщение (`DISTINCT ON` по id, событие webhook раньше события сверки); обработанные или старше 15 минут (младшие ещё идут своей задачей); до 200 за диалог, старые первыми. Индекс строится обычным `CREATE INDEX` в транзакции мигратора: в таблице 30 дней событий тестового номера (тысячи строк) — запись ждёт доли секунды; `CONCURRENTLY` — перенос на рабочий номер | `0021_channel_event_chats.sql` |
| Повтор события | `ChannelEventProcessor.replay` — тот же путь, что `webhook.process` (шлюз → `WahaEventReader` → `ConversationsStore`): список разрешённых, свой чат, группы, статусы, рассылки, каналы, момент подключения — как при приёме, ничего не ослаблено; как последняя попытка (изменение ненайденного сообщения не повторяется); уже сохранённое сообщение второй раз не создаётся | `channel-event-processor.ts` |
| Сверка диалога | `WhatsAppReconciler.reconcileNumber`: чаты номера за 24 ч (не раньше подключения), то же сравнение и те же события `reconcile:<id>`; окно общей сверки и `channel_watch.reconciled_at` не трогает; задача `webhook.process` добавленного события ждёт 60 с — обновление читает его сразу само, задача — страховка | `whatsapp-reconcile.ts` |
| Файлы | до 5 упавших на диалог за нажатие (новые первыми): `failed` → `pending`, `MediaFetcher.fetch` как последняя попытка, событие — `LostMessages.eventOf` (событие webhook раньше события сверки) | `conversation-refresh.ts` |
| Профиль | `WhatsAppProfiles.refresh(numbers, now, force)`: у одного диалога — сейчас, без суточного предела (частоту ограничивает обновление, 30 с); у «Обновить все» — только где срок прошёл (раз в сутки), чтобы одно нажатие не спрашивало WhatsApp о 50 профилях | `whatsapp-profiles.ts` |
| Очередь | `conversation.refresh`: `exclusive` по ключу (id диалога или `all`), без повторов (повтор — нажатие), до 30 минут, хранится сутки; итог — `output` задачи (числа: диалоги, события, сообщения, файлы, сбои). «Все» — до 50 диалогов с номерами из списка, последние первыми, по одному | `queues.ts`, `conversation-refresh.ts` |
| Частота | диалог — не чаще раза в 30 с, все — раз в 2 минуты: по последней задаче ключа (`findLatest`); идущая или недавняя задача возвращается повторному нажатию; гонку двух нажатий решает `exclusive` | `conversation-refreshes.ts` |
| Как админка узнаёт итог | **опрос состояния задачи** `GET /api/conversations/refresh/:refreshId` раз в 1,5 с, пока `running`; затем перечитываются запросы «Диалогов». Почему не живое событие: оно потерялось бы при переподключении WebSocket (вкладка ждала бы вечно), нужен был бы новый вид события и `pg_notify` из worker; опрос переживает переподключение и работает с любым числом процессов web. Сами новые сообщения и файлы приходят в открытые вкладки живыми обновлениями, как всегда (триггеры части 6) | `use-conversations.ts` |
| Сигнал о потерях | в `whatsapp.contacts` (раз в 10 минут, только база): чаты номеров из списка, события `message.any` за сутки, обработанные, написанные после подключения, без сообщения, по одному на сообщение; больше 0 — строка `whatsapp messages not stored` с числом. «Каналы» считают то же при открытии (`GET /api/channels/whatsapp/losses`, раз в минуту): числа не хранятся, нового столбца нет. Ложные тревоги: квитанции, правки, удаления и реакции — другие виды событий и не считаются; история до подключения не считается; событие, ещё не обработанное, не считается | `lost-messages.ts`, `whatsapp-contacts-sync.ts` |

**Вопросы владельцу** (выполнение идёт с указанным значением по умолчанию; задачи 1–7 от ответов не зависят):

1. Покупатель, написавший давно, при «Обновить» может получить отметку «Ждёт менеджера»: повторно прочитанное старое сообщение клиента, как и найденное сверкой, считается опоздавшим (AI на него не отвечает). По умолчанию: так (как у сверки); иначе — повтор без отметки.
2. «Обновить» видят и нажимают все менеджеры (как «Диалоги»). По умолчанию: так; при желании — только администратор для «Обновить все».
3. Предупреждение о потерях — только в «Каналах» (администратор). По умолчанию: так; при желании — ещё и общим оповещением над всеми страницами для всех менеджеров.
4. Повторно прочитанное сообщение с телефона (как шесть сообщений 2026-10-12) передаёт диалог менеджеру и отменяет неотправленные ответы AI, если режим диалога не меняли после этого сообщения, — так было бы и при приёме. По умолчанию: так; иначе — повтор сообщений с телефона без смены режима.

**Сколько тестов проходит после каждой задачи.** До части — `Tests  2349 passed (2349)` и `Test Files  187 passed (187)` (`main` 80d4a6a). Числа — из прогона плана:

| После задачи | `Tests` и `Test Files` |
| --- | --- |
| 1 | 2354 и 188 |
| 2 | 2359 и 189 |
| 3 | 2364 и 190 |
| 4 | 2371 и 192 |
| 5 | 2375 и 193 |
| 6 | 2379 и 195 |
| 7 | 2379 и 195 |

**Часть готова, когда** задачи 1–7 закоммичены, `pnpm check` из корня завершается с кодом 0, а `pnpm build && bash scripts/e2e-smoke.sh` — без замечаний; после слияния, CI и выкладки координатор выполняет задачу 8 и записывает итоги в общий план этапа.

## Global Constraints

Правила этапа 1, этапа 2, частей 1–7 и 4b этапа 3 действуют полностью. К ним добавляются:

1. **Только номера из списка.** Обновление — только диалогов WhatsApp, у клиента которых есть номер из `whatsapp.allowedNumbers` в момент обновления; диалог номера не из списка — 409 `CONVERSATION_NOT_LISTED` в API и пропуск в задаче. Повтор события и сверка снова проверяют список (как при приёме); ничего не ослаблено.
2. **Только числа.** Итог задачи, её журнал, ответ API и тексты админки — числа и состояния: ни номера, ни LID, ни чата, ни текста, ни адреса или ключа WAHA. `.env`, `/opt/amin/.env` и `connections.md` не читаются; журнал контейнера WAHA не читается.
3. **Общая сверка не меняется:** ни окно, ни `channel_watch.reconciled_at`, ни её задача.
4. **Тесты не трогают ни WAHA, ни WhatsApp, ни сеть наружу:** подставной клиент WAHA, `FakeWahaServer`, свои номера; каждый файл убирает за собой.

## Review Focus

1. **SQL и TS читают чат одинаково** (Task 1): `reads the chat and the id of a message event as the reader of WAHA does`; индекс в плане запроса — `looks the events of a chat up through their index`.
2. **Повтор — тот же путь и без дублей** (Task 2): `stores the message an event processed before did not bring, once (the own chat of 2026-10-12)`, `reads the allow-list again: a number taken off the list gets nothing`; общая сверка не тронута — `reconciles one number over the last day, leaving the window of the reconcile as it was`.
3. **Возврат 6 сообщений и файла** (Task 3): `brings back the messages from the phone that were lost, and the failed file, once`; журнал без номера и LID.
4. **Доступ и частота** (Task 4): 202 и та же задача при повторном нажатии, 409 для номера не из списка, 401 без входа.
5. **Ложные тревоги сигнала** (Task 1, 6): `counts the messages of the listed chats lost within the last day, written since the connection`.

---


### Task 1: Сохранённые события чата без сообщения: функции, индекс, `LostMessages`

2026-10-12 шесть сообщений владельца с телефона пришли событиями `message.any`, были отмечены обработанными, а сообщений не стало (ошибка `isSelfChat` части 7, исправлена в 4b). События хранятся 30 дней. Чтобы найти такие события одного чата без прохода по всей таблице, миграция `0021_channel_event_chats` (рукописная: drizzle-kit не описывает функции и индексы по ним) добавляет `waha_event_chat(jsonb)` — чат события так, как его читает `WahaEventReader` (`chatIdOf` + `chatOf`), в одном виде (`<цифры>@c.us` или `<цифры>@lid`), — `waha_event_message_id(jsonb)` — id сообщения как `canonicalMessageId` — и частичный индекс `channel_events_message_chat_idx` по `(waha_event_chat(payload), received_at)` только для `message.any` WhatsApp. `LostMessages`: события чатов без сообщения (одно на сообщение, события webhook раньше события сверки, обработанные или старше 15 минут, до 200, старые первыми), событие сообщения (для повторной загрузки файла), число потерь за сутки чатов из списка. `schema.ts` не меняется: индекс по функции живёт только в миграции (drizzle-kit о нём не знает и не удаляет его).

**Files:**
- Create: `apps/api/drizzle/0021_channel_event_chats.sql`, `apps/api/drizzle/meta/0021_snapshot.json` (создаёт drizzle-kit; `0021` затем пишется руками), `apps/api/src/channels/whatsapp/lost-messages.ts`
- Modify: `apps/api/drizzle/meta/_journal.json` (drizzle-kit)
- Test: `apps/api/test/channel-event-chats.int-spec.ts` (новый), `apps/api/test/migrate.int-spec.ts` (весь файл: 22 миграции), `apps/api/test/schema.int-spec.ts` (весь файл: новый индекс в списке)

**Interfaces:**
- Consumes: `chatIdOf`, `chatOf`, `canonicalMessageId` (`waha-ids.ts`, только в тесте), `RECONCILE_SOURCE_PREFIX` (`whatsapp-reconcile.ts`), `WhatsAppContacts`, `SettingsService.current`.
- Produces: SQL `waha_event_chat(jsonb) → text`, `waha_event_message_id(jsonb) → text`; `chatsOf(numbers, lids)`, `LOST_EVENTS_MAX = 200`, `LOST_SETTLE_MS`, `LOST_COUNT_WINDOW_MS`; `LostMessages.events(chats, now?) → string[]`, `eventOf(chats, externalId) → string | undefined`, `count(chats, connectedAt, now?) → number`, `countListed(now?) → number`.

- [ ] **Step 1: Убедиться, что основа — та, на которой написан план**

Файлы, которые план заменяет целиком, должны быть такими, как в `main` 80d4a6a: иначе замена потеряет чужие правки.

Run:

```bash
while read -r hash file; do [ "$(git hash-object "$file")" = "$hash" ] || echo "ОТЛИЧАЕТСЯ: $file"; done <<'EOF'
2256907bb1a35d699dc5858343b2a8cbd7e25988 README.md
754d4cf5685c7ad567c7d0c133d043e17e5e7b22 apps/admin/src/api/channels.ts
ab7db0a5cb4e43ca3cdaa7d2adf9604c30bd6c93 apps/admin/src/api/conversations.ts
c0ba00163e13c19541ab8b05d244501fd4a0f2f3 apps/admin/src/channels/use-whatsapp.ts
484741bbca73afb288eaa27fe071ddfc99a54316 apps/admin/src/conversations/use-conversations.ts
030af8747836367133789c6ac3631fe5b752ae2d apps/admin/src/i18n/ru.ts
4bc3831dc2e94ef3fa1ab04948c3817bd649aa90 apps/admin/src/pages/channels-page.tsx
bf3cd6954ad7b6a1c93cf1aeb1ddf746cd7eb89a apps/admin/src/pages/conversation-page.tsx
b12237dcb9c55b4ec37876169987eb370b1d9d0b apps/admin/src/pages/conversations-page.tsx
1db51a28d1dcf167771399e669ff54b51878ab9e apps/api/src/channels/channel-event-processor.ts
4c7ef0146aa2c3a0cc8217171ef503993abbffd9 apps/api/src/channels/channels-web.module.ts
ff22eba6f597610bd3109ec5564a768976a28939 apps/api/src/channels/channels-worker.module.ts
305b8e89164a00b2ff9b3f0c5433cc874effa9f7 apps/api/src/channels/channels.controller.ts
276a335512277ee3f73558784fe8d30a2a68fe6f apps/api/src/channels/whatsapp/whatsapp-contacts-sync.ts
518e44ddf1dda80aa99566b127ae438fb5a10015 apps/api/src/channels/whatsapp/whatsapp-profiles.ts
fa5bd7afd36eb912cea0248408d4be07a1cf1472 apps/api/src/channels/whatsapp/whatsapp-reconcile.ts
892bc4fc3f09fcefd7e8db29d4e21f157b1a6b70 apps/api/src/conversations/conversations-admin.module.ts
96a1af36a183fdde49722aaabd229792b11985b6 apps/api/src/conversations/conversations.controller.ts
a44fb7f00a5e7088681f255a3bed5dc7498e97c7 apps/api/src/queue/queue.module.ts
a44af8faf956ae94ae82379c5177277279b4325e apps/api/src/queue/queues.ts
7d7bb0f7c1acf34eb35ce84afc84dc643808e68f apps/api/src/worker/job-runner.ts
ea023a23a672fe70dedf602692bee5956515f97e apps/api/src/worker/worker.module.ts
67557b2be0e58980bb0597677dbde2656bd17038 apps/api/test/migrate.int-spec.ts
158ab99758d23cdcaccdef94769ccb076fbe3b60 apps/api/test/schema.int-spec.ts
1a094f75d2b6dae24a9adf94fe4a9815444c3a82 apps/api/test/worker-queue.int-spec.ts
d080fb55aca866d6a821f1d2b21aada6a3d0d45c docs/superpowers/plans/2026-10-09-stage-3/README.md
ca1e7747cd6def3e21e813300c10257ae2a563d9 packages/contracts/src/channels.ts
6266b16a8060208f37c0ae95d85b912293cf3039 packages/contracts/src/index.ts
EOF
```

Expected: пустой вывод. Иначе остановитесь и сообщите: изменения в названных файлах нужно перенести на их действующий текст вручную (они перечислены в «Files» каждой задачи).

- [ ] **Step 2: Написать падающие тесты**

Создайте `apps/api/test/channel-event-chats.int-spec.ts`:

```ts
import { randomUUID } from 'node:crypto';
import { inArray, sql } from 'drizzle-orm';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, inject, it } from 'vitest';
import { chatsOf, LOST_SETTLE_MS, LostMessages } from '../src/channels/whatsapp/lost-messages.js';
import { canonicalMessageId, chatIdOf, chatOf } from '../src/channels/whatsapp/waha-ids.js';
import { WhatsAppContacts } from '../src/channels/whatsapp/whatsapp-contacts.js';
import { RECONCILE_SOURCE_PREFIX } from '../src/channels/whatsapp/whatsapp-reconcile.js';
import { loadConfig } from '../src/config/config.js';
import { createDb, createPool, type Db } from '../src/db/client.js';
import {
  channelEvents,
  conversations,
  customers,
  messages,
  whatsappContacts,
} from '../src/db/schema.js';
import { SettingsService } from '../src/settings/settings.service.js';
import { messageIdOf, wamessage } from './support/waha-events.js';

/** Numbers of this file: tests of other files never list them. */
const tail = () => String(Math.floor(Math.random() * 1e8)).padStart(8, '0');
const numberOf = () => `9967${tail()}`;
const lidOf = () => `55${tail()}${tail()}`.slice(0, 15);
const MINUTE = 60_000;

/** The chat of a payload as WahaEventReader reads it, in the one form the SQL function gives. */
function chatAsRead(payload: Parameters<typeof chatIdOf>[0]): string | null {
  const chatId = chatIdOf(payload);
  if (chatId === undefined) return null;
  const chat = chatOf(chatId);
  if (chat.kind === 'phone') return `${chat.number}@c.us`;
  if (chat.kind === 'lid') return `${chat.lid}@lid`;
  return null;
}

/** The stored message events of WhatsApp by their chat (stage 3, part 4c; migration 0021). */
describe('the lost messages of a chat', () => {
  let pool: pg.Pool;
  let db: Db;
  let contacts: WhatsAppContacts;
  let listed: string[] = [];
  let lost: LostMessages;
  const events: string[] = [];
  const created: string[] = [];
  const numbers: string[] = [];

  /** Stores a `message.any` as the webhook (or, with `reconcile`, the reconcile) did. */
  const event = async (
    message: Record<string, unknown> & { id: string },
    options: { processed?: boolean; receivedAt?: Date; reconcile?: boolean } = {},
  ) => {
    const receivedAt = options.receivedAt ?? new Date();
    const [row] = await db
      .insert(channelEvents)
      .values({
        channel: 'whatsapp',
        sourceId: options.reconcile
          ? `${RECONCILE_SOURCE_PREFIX}${canonicalMessageId(message.id)!}`
          : `evt_${randomUUID()}`,
        event: 'message.any',
        payload: { timestamp: receivedAt.getTime(), payload: message },
        receivedAt,
        processedAt: options.processed === false ? null : receivedAt,
      })
      .returning({ id: channelEvents.id });
    events.push(row!.id);
    return row!.id;
  };

  /** A message of `chat` stored in the conversations, by its WhatsApp id. */
  const storedMessage = async (externalId: string) => {
    const [customer] = await db.insert(customers).values({}).returning();
    created.push(customer!.id);
    const [conversation] = await db
      .insert(conversations)
      .values({ customerId: customer!.id, channel: 'whatsapp', mode: 'ai' })
      .returning();
    await db.insert(messages).values({
      conversationId: conversation!.id,
      channel: 'whatsapp',
      direction: 'in',
      author: 'customer',
      type: 'text',
      text: 'Здравствуйте',
      externalId,
      status: 'received',
      occurredAt: new Date(),
    });
  };

  beforeAll(() => {
    pool = createPool(
      loadConfig({ DATABASE_URL: inject('databaseUrl') }),
      'amin-test',
      () => undefined,
    );
    db = createDb(pool);
    contacts = new WhatsAppContacts(db);
    lost = new LostMessages(
      db,
      new SettingsService(
        { load: () => Promise.resolve([{ key: 'whatsapp.allowedNumbers', value: listed }]) },
        { warn: () => undefined },
      ),
      contacts,
    );
  });

  afterEach(async () => {
    if (events.length > 0) await db.delete(channelEvents).where(inArray(channelEvents.id, events));
    if (created.length > 0) {
      await db.delete(conversations).where(inArray(conversations.customerId, created));
      await db.delete(customers).where(inArray(customers.id, created));
    }
    if (numbers.length > 0) {
      await db.delete(whatsappContacts).where(inArray(whatsappContacts.number, numbers));
    }
    await db.execute(sql`DELETE FROM whatsapp_session WHERE name = 'default'`);
    events.length = 0;
    created.length = 0;
    numbers.length = 0;
    listed = [];
  });

  afterAll(async () => {
    await pool.end();
  });

  it('reads the chat and the id of a message event as the reader of WAHA does', async () => {
    const number = numberOf();
    const lid = lidOf();
    const id = messageIdOf();
    const forms = [
      // The customer, by number and by LID (with a device), as the OpenAPI and GOWS give them.
      wamessage({ chat: `${number}@c.us`, id }),
      { ...wamessage({ chat: `${lid}@lid`, id }), from: `${lid}:7@lid` },
      { ...wamessage({ chat: `${number}@c.us`, id }), from: `${number}:12@s.whatsapp.net` },
      // Ours from the phone in GOWS: `from` is the chat itself, `to` null.
      { ...wamessage({ chat: `${lid}@lid`, id, fromMe: true }), to: null },
      // Ours with both sides empty: only the id names the chat.
      { ...wamessage({ chat: `${number}@c.us`, id, fromMe: true }), from: '', to: '' },
      // A bare id, and chats that are never a person's.
      { ...wamessage({ chat: `${number}@c.us` }), id },
      wamessage({ chat: '120363012345678901@g.us', id }),
      wamessage({ chat: 'status@broadcast', id }),
      { ...wamessage({ chat: `${number}@c.us`, id }), id: 'not an id' },
    ];

    for (const message of forms) {
      const { rows } = await db.execute<{ chat: string | null; id: string | null }>(
        sql`SELECT waha_event_chat(${JSON.stringify({ payload: message })}::jsonb) AS chat,
          waha_event_message_id(${JSON.stringify({ payload: message })}::jsonb) AS id`,
      );
      expect(rows[0]).toEqual({
        chat: chatAsRead(message),
        id: canonicalMessageId(message.id) ?? null,
      });
    }
  });

  it('finds the events of a chat whose message is not stored, once per message, oldest first', async () => {
    const number = numberOf();
    const lid = lidOf();
    const now = new Date();
    const ago = (minutes: number) => new Date(now.getTime() - minutes * MINUTE);
    const [lostOne, lostTwo, kept, fresh, other] = [1, 2, 3, 4, 5].map(() => messageIdOf());
    // Lost: the webhook's event and the reconcile's of one message, by number.
    const webhook = await event(wamessage({ chat: `${number}@c.us`, id: lostOne! }), {
      receivedAt: ago(50),
    });
    await event(wamessage({ chat: `${number}@c.us`, id: lostOne! }), {
      receivedAt: ago(40),
      reconcile: true,
    });
    // Lost: ours from the phone, by LID, its job long gone (never processed).
    const fromPhone = await event(
      { ...wamessage({ chat: `${lid}@lid`, id: lostTwo!, fromMe: true }), to: null },
      { processed: false, receivedAt: new Date(now.getTime() - LOST_SETTLE_MS - MINUTE) },
    );
    // Stored; on its way; another chat.
    await event(wamessage({ chat: `${number}@c.us`, id: kept! }), { receivedAt: ago(30) });
    await storedMessage(kept!);
    await event(wamessage({ chat: `${number}@c.us`, id: fresh! }), {
      processed: false,
      receivedAt: ago(1),
    });
    await event(wamessage({ chat: `${numberOf()}@c.us`, id: other! }), { receivedAt: ago(20) });

    expect(await lost.events(chatsOf([number], [lid]), now)).toEqual([webhook, fromPhone]);
    expect(await lost.events(chatsOf([number], []), now)).toEqual([webhook]);
    expect(await lost.events([], now)).toEqual([]);
  });

  it("finds the event of a stored message, the webhook's before the reconcile's", async () => {
    const number = numberOf();
    const id = messageIdOf();
    await event(wamessage({ chat: `${number}@c.us`, id }), { reconcile: true });
    const webhook = await event(wamessage({ chat: `${number}@c.us`, id }), {
      receivedAt: new Date(Date.now() + 1_000),
    });

    expect(await lost.eventOf(chatsOf([number], []), id)).toBe(webhook);
    expect(await lost.eventOf(chatsOf([numberOf()], []), id)).toBeUndefined();
  });

  it('counts the messages of the listed chats lost within the last day, written since the connection', async () => {
    const number = numberOf();
    const lid = lidOf();
    numbers.push(number);
    listed = [number];
    await contacts.save({ number, lid, preexisting: false });
    const connectedAt = new Date(Date.now() - 3 * 24 * 60 * MINUTE);
    await contacts.markConnected(connectedAt);
    const seconds = Math.floor(Date.now() / 1000);
    const one = messageIdOf();
    // Counted once: the webhook's and the reconcile's event of one message, and one by LID.
    await event(wamessage({ chat: `${number}@c.us`, id: one, timestamp: seconds }));
    await event(wamessage({ chat: `${number}@c.us`, id: one, timestamp: seconds }), {
      reconcile: true,
    });
    await event({
      ...wamessage({ chat: `${lid}@lid`, fromMe: true, timestamp: seconds }),
      to: null,
    });
    // Not counted: older than a day; history from before the connection; not processed; stored.
    await event(wamessage({ chat: `${number}@c.us` }), {
      receivedAt: new Date(Date.now() - 25 * 60 * MINUTE),
    });
    await event(
      wamessage({
        chat: `${number}@c.us`,
        timestamp: Math.floor(connectedAt.getTime() / 1000) - 60,
      }),
    );
    await event(wamessage({ chat: `${number}@c.us` }), { processed: false });
    const kept = messageIdOf();
    await event(wamessage({ chat: `${number}@c.us`, id: kept }));
    await storedMessage(kept);

    expect(await lost.countListed()).toBe(2);
    listed = [];
    expect(await lost.countListed()).toBe(0);
  });

  it('looks the events of a chat up through their index', async () => {
    const plan = await db.transaction(async (tx) => {
      await tx.execute(sql`SET LOCAL enable_seqscan = off`);
      return tx.execute<{ 'QUERY PLAN': string }>(
        sql`EXPLAIN SELECT id FROM channel_events
          WHERE channel = 'whatsapp' AND event = 'message.any'
            AND waha_event_chat(payload) IN ('996700000001@c.us', '55000000000001@lid')`,
      );
    });

    expect(plan.rows.map((row) => row['QUERY PLAN']).join('\n')).toContain(
      'channel_events_message_chat_idx',
    );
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

    expect(result).toEqual({ applied: 22 });
    const tables = await query<{ tablename: string }>(
      url,
      "SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename",
    );
    expect(tables.map((row) => row.tablename)).toEqual([
      'attachments',
      'channel_events',
      'channel_watch',
      'conversations',
      'customer_identities',
      'customers',
      'login_attempts',
      'manager_sessions',
      'managers',
      'messages',
      'offers',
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
    expect(await appliedRows(url)).toEqual([{ count: '22' }]);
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
    expect(await appliedRows(url)).toEqual([{ count: '22' }]);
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
    expect(results).toEqual([{ applied: 22 }, { applied: 0 }]);
    expect(await appliedRows(url)).toEqual([{ count: '22' }]);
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
    // Every table that refers to managers goes too: TRUNCATE refuses to leave a reference dangling.
    // The conversations go with their messages and attachments; customers stay, unreferenced.
    await pool.query(
      'TRUNCATE TABLE manager_sessions, settings, settings_history, offers, searches, attachments, messages, conversations, managers',
    );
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
      'attachments_message_id_position_key',
      'attachments_pkey',
      'channel_events_channel_source_id_key',
      'channel_events_message_chat_idx',
      'channel_events_pkey',
      'channel_events_received_at_idx',
      'channel_watch_pkey',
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

- [ ] **Step 3: Убедиться, что тесты падают**

Run: `pnpm vitest run apps/api/test/channel-event-chats.int-spec.ts apps/api/test/migrate.int-spec.ts apps/api/test/schema.int-spec.ts`

Expected: FAIL. `Test Files  3 failed (3)` и `Tests  4 failed | 15 passed (19)`: `channel-event-chats.int-spec.ts` не загружается (`Cannot find module '../src/channels/whatsapp/lost-messages.js'`; его 5 тестов не считаются); `migrate.int-spec.ts` — три теста (`expected { applied: 21 } to deeply equal { applied: 22 }` и то же для числа строк журнала); `schema.int-spec.ts` — `has the indexes the lookups of later parts rely on` (`expected [ …(66) ] to deeply equal [ …(67) ]`).

- [ ] **Step 4: Создать файл миграции**

Run: `pnpm --filter @amin/api db:generate --custom --name channel_event_chats`

Expected: код выхода 0; `Prepared empty file for your custom SQL migration!` и `[✓] Your SQL migration file ➜ drizzle/0021_channel_event_chats.sql 🚀`. Появились `apps/api/drizzle/0021_channel_event_chats.sql` (заглушка) и `apps/api/drizzle/meta/0021_snapshot.json`, в `_journal.json` — запись `0021_channel_event_chats`.

- [ ] **Step 5: Написать реализацию**

Только после команды шага 4 (иначе `--custom` встретит готовый файл и заменит его заглушкой).

Замените содержимое `apps/api/drizzle/0021_channel_event_chats.sql` целиком на:

```sql
-- Custom migration (`drizzle-kit generate --custom`), written by hand: drizzle-kit does not model
-- functions or indexes over them (stage 3, part 4c). The «Обновить» of the «Диалоги» section finds
-- the stored `message.any` events of one chat that have no message — by the chat the event names,
-- through an index, never by reading the whole table — and the check of lost messages counts them.
--
-- waha_event_chat: the person's chat a stored WAHA message event names, as WahaEventReader reads it
-- (chatIdOf, chatOf in src/channels/whatsapp/waha-ids.ts): `from` of the customer's message, `to`
-- of ours, or — where the engine leaves that side empty (GOWS) — the chat its serialized id names
-- (`true_<chat>_<id>`); then a person's chat in one form: `<digits>@c.us` for a number (either
-- server, without a device), `<digits>@lid` for a LID. NULL for anything that is not a person's
-- chat (a group, the statuses, a channel, a form not known).
CREATE FUNCTION waha_event_chat(event jsonb) RETURNS text
LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
  SELECT CASE WHEN person[2] = 'lid' THEN person[1] || '@lid' ELSE person[1] || '@c.us' END
  FROM regexp_match(
    coalesce(
      nullif(
        CASE
          WHEN event #>> '{payload,fromMe}' = 'true' THEN event #>> '{payload,to}'
          ELSE event #>> '{payload,from}'
        END,
        ''
      ),
      substring(
        event #>> '{payload,id}'
        FROM '^(?:true|false)_([^_[:space:]]+@[^_[:space:]]+)_[0-9A-Za-z]{1,128}(?:_[^_[:space:]]+@[^_[:space:]]+)?$'
      )
    ),
    '^([0-9]{1,20})(?::[0-9]{1,5})?@(c\.us|s\.whatsapp\.net|lid)$'
  ) AS person
$$;
--> statement-breakpoint
-- waha_event_message_id: WhatsApp's own id of the message a stored WAHA message event brings, in
-- the one form `messages.external_id` keeps (canonicalMessageId): a bare id as it is, a serialized
-- one without its `true_/false_<chat>_` prefix. NULL for a form not known.
CREATE FUNCTION waha_event_message_id(event jsonb) RETURNS text
LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
  SELECT CASE
    WHEN id ~ '^[0-9A-Za-z]{1,128}$' THEN id
    ELSE substring(
      id
      FROM '^(?:true|false)_[^_[:space:]]+@[^_[:space:]]+_([0-9A-Za-z]{1,128})(?:_[^_[:space:]]+@[^_[:space:]]+)?$'
    )
  END
  FROM (SELECT event #>> '{payload,id}' AS id) AS message
$$;
--> statement-breakpoint
-- The message events of WhatsApp by their chat, then by when they came. Partial: only `message.any`
-- of WhatsApp — the receipts, edits, deletions and reactions never bring a message. Built at once
-- (not CONCURRENTLY: the migrator runs in a transaction); the table holds 30 days of events (a few
-- thousand rows on the test number), so writes wait for it for a moment only.
CREATE INDEX "channel_events_message_chat_idx" ON "channel_events" USING btree (waha_event_chat("payload"), "received_at") WHERE "channel" = 'whatsapp' AND "event" = 'message.any';
```

Создайте `apps/api/src/channels/whatsapp/lost-messages.ts`:

```ts
import { Injectable } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { withoutCustomerData } from '../../conversations/data-error.js';
import type { Db } from '../../db/client.js';
import { InjectDb } from '../../db/database.module.js';
import { channelEvents, messages } from '../../db/schema.js';
import { SettingsService } from '../../settings/settings.service.js';
import { RECONCILE_SOURCE_PREFIX } from './whatsapp-reconcile.js';
import { WhatsAppContacts } from './whatsapp-contacts.js';

/** The most events one refresh of a conversation reads again (the oldest first). */
export const LOST_EVENTS_MAX = 200;
/**
 * An event not processed yet is left to its own job while it is younger than this: its job runs
 * within seconds and retries for about a minute. An older one waits for nothing (its job is gone).
 */
export const LOST_SETTLE_MS = 15 * 60_000;
/** The check of lost messages counts the events of this last stretch of time. */
export const LOST_COUNT_WINDOW_MS = 24 * 60 * 60_000;

/**
 * The chats of a customer as the stored events name them (the SQL function `waha_event_chat`,
 * migration 0021): `<number>@c.us` for each listed number, `<lid>@lid` for each LID, once each.
 */
export function chatsOf(numbers: readonly string[], lids: readonly string[]): string[] {
  return [...new Set([...numbers.map((n) => `${n}@c.us`), ...lids.map((l) => `${l}@lid`)])];
}

/** The chat of a stored message event, as the index `channel_events_message_chat_idx` has it. */
const chatOfEvent = sql`waha_event_chat(${channelEvents.payload})`;
/** WhatsApp's id of the message a stored event brings, as `messages.external_id` keeps it. */
const messageIdOfEvent = sql`waha_event_message_id(${channelEvents.payload})`;
/** A stored WhatsApp message event of one of `chats` (by the index). */
const ofChats = (chats: readonly string[]) =>
  sql`${channelEvents.channel} = 'whatsapp' and ${channelEvents.event} = 'message.any'
    and ${chatOfEvent} in ${chats}`;
/** The message the event brings is not stored (by `messages_channel_external_id_key`). */
const noMessage = sql`${messageIdOfEvent} is not null and not exists (
    select 1 from ${messages}
    where ${messages.channel} = 'whatsapp' and ${messages.externalId} = ${messageIdOfEvent}
  )`;

/**
 * The stored WhatsApp message events whose message is not in the conversations (stage 3, part
 * 4c): the webhook or the reconcile stored the event, it was processed, and no message came of it
 * (a fault of the code, like the own chat of part 7 on 2026-10-12, or a LID not known yet). Found
 * by the chat (`waha_event_chat`, an index of migration 0021) and the message's id against
 * `messages` — one statement, no row read twice, never the whole table. Nothing of an event leaves
 * here but our ids and counts.
 */
@Injectable()
export class LostMessages {
  constructor(
    @InjectDb() private readonly db: Db,
    private readonly settings: SettingsService,
    private readonly contacts: WhatsAppContacts,
  ) {}

  /**
   * Our ids of the events of `chats` whose message is not stored, one per message (the webhook's
   * event before the reconcile's), the oldest first, LOST_EVENTS_MAX at most. An event not
   * processed yet is taken once it is older than LOST_SETTLE_MS.
   */
  async events(chats: readonly string[], now = new Date()): Promise<string[]> {
    if (chats.length === 0) return [];
    const settled = new Date(now.getTime() - LOST_SETTLE_MS);
    const { rows } = await withoutCustomerData('find the lost messages', () =>
      this.db.execute<{ id: string }>(sql`
        select id from (
          select distinct on (${messageIdOfEvent}) ${channelEvents.id} as id,
            ${channelEvents.receivedAt} as received_at
          from ${channelEvents}
          where ${ofChats(chats)}
            and (${channelEvents.processedAt} is not null or ${channelEvents.receivedAt} < ${settled})
            and ${noMessage}
          order by ${messageIdOfEvent},
            ${channelEvents.sourceId} like ${`${RECONCILE_SOURCE_PREFIX}%`},
            ${channelEvents.receivedAt}
        ) as lost
        order by received_at, id
        limit ${LOST_EVENTS_MAX}`),
    );
    return rows.map((row) => row.id);
  }

  /**
   * Our id of the event that brought the message `externalId` of `chats` — the webhook's before
   * the reconcile's (its payload is the whole message) — or undefined when none is stored.
   */
  async eventOf(chats: readonly string[], externalId: string): Promise<string | undefined> {
    if (chats.length === 0) return undefined;
    const { rows } = await withoutCustomerData('find the event of a message', () =>
      this.db.execute<{ id: string }>(sql`
        select ${channelEvents.id} as id from ${channelEvents}
        where ${ofChats(chats)} and ${messageIdOfEvent} = ${externalId}
        order by ${channelEvents.sourceId} like ${`${RECONCILE_SOURCE_PREFIX}%`},
          ${channelEvents.receivedAt}
        limit 1`),
    );
    return rows[0]?.id;
  }

  /**
   * How many messages of `chats` written since `connectedAt` were lost within the last
   * LOST_COUNT_WINDOW_MS: their event was processed and the message is not stored. Only `message.any`
   * counts — receipts, edits, deletions and reactions never bring a message — and only a message
   * written after the connection (history is never added, by design).
   */
  async count(chats: readonly string[], connectedAt: Date, now = new Date()): Promise<number> {
    if (chats.length === 0) return 0;
    const since = new Date(now.getTime() - LOST_COUNT_WINDOW_MS);
    const seconds = Math.floor(connectedAt.getTime() / 1000);
    const { rows } = await withoutCustomerData('count the lost messages', () =>
      this.db.execute<{ count: number }>(sql`
        select count(distinct ${messageIdOfEvent})::int as count from ${channelEvents}
        where ${ofChats(chats)}
          and ${channelEvents.receivedAt} > ${since}
          and ${channelEvents.processedAt} is not null
          and ${channelEvents.payload} -> 'payload' -> 'timestamp' >= to_jsonb(${seconds}::bigint)
          and ${noMessage}`),
    );
    return rows[0]?.count ?? 0;
  }

  /**
   * The count of lost messages of every number on the allow-list as stored now (by the number and
   * by the LID WAHA gave it); 0 before the first connection or for an empty list.
   */
  async countListed(now = new Date()): Promise<number> {
    const numbers = await this.settings.current('whatsapp.allowedNumbers');
    const connectedAt = await this.contacts.connectedAt();
    if (numbers.length === 0 || connectedAt === undefined) return 0;
    const lids = (await this.contacts.all())
      .filter((row) => numbers.includes(row.number) && row.lid !== null)
      .map((row) => row.lid!);
    return this.count(chatsOf(numbers, lids), connectedAt, now);
  }
}
```

Run: `pnpm --filter @amin/api db:check`

Expected: код выхода 0, `Everything's fine 🐶🔥`.

- [ ] **Step 6: Убедиться, что тесты проходят**

Run: `pnpm vitest run apps/api/test/channel-event-chats.int-spec.ts apps/api/test/migrate.int-spec.ts apps/api/test/schema.int-spec.ts`

Expected: PASS. `Test Files  3 passed (3)` и `Tests  24 passed (24)`.

- [ ] **Step 7: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Test Files  188 passed (188)` и `Tests  2354 passed (2354)`.

- [ ] **Step 8: Коммит**

```bash
git add apps/api/drizzle/0021_channel_event_chats.sql apps/api/drizzle/meta/0021_snapshot.json apps/api/drizzle/meta/_journal.json apps/api/src/channels/whatsapp/lost-messages.ts apps/api/test/channel-event-chats.int-spec.ts apps/api/test/migrate.int-spec.ts apps/api/test/schema.int-spec.ts
git commit -m "feat(channels): find the stored WhatsApp events of a chat that brought no message" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Run: `git status --short`

Expected: пустой вывод.


### Task 2: Повтор события, сверка одного номера, профиль по требованию

Три части обновления, каждая — в своём классе, без изменения их прежнего поведения. `ChannelEventProcessor.replay(eventId)` читает событие ещё раз, даже обработанное, тем же путём, что `webhook.process` (как последнюю попытку), и говорит, сохранено ли сообщение сейчас; `process` по-прежнему не трогает обработанное событие. `WhatsAppReconciler.reconcileNumber(number, now)` — сверка одного номера из списка за последние 24 ч (не раньше подключения): то же сравнение и те же события `reconcile:<id>`, но окно общей сверки и отметка `channel_watch.reconciled_at` не меняются, а задача `webhook.process` добавленного события ждёт 60 с (обновление читает событие само сразу); возвращает наши id добавленных событий; при неработающей сессии, без момента подключения или для номера не из списка — пусто, к WAHA не обращается. `WhatsAppProfiles.refresh(numbers, now, force)` с `force` спрашивает о каждом номере сейчас, в обход суточного предела. Тесты прежних файлов этих классов (`channel-event-processor`, `whatsapp-reconcile`, `whatsapp-profiles`) запускаются вместе с новыми: прежнее поведение не меняется.

**Files:**
- Modify: `apps/api/src/channels/channel-event-processor.ts` (весь файл: `replay`, `#process`), `apps/api/src/channels/whatsapp/whatsapp-reconcile.ts` (весь файл: `reconcileNumber`, `#readChats`, `#add` с задержкой задачи), `apps/api/src/channels/whatsapp/whatsapp-profiles.ts` (весь файл: `force`)
- Test: `apps/api/test/event-replay.int-spec.ts` (новый)

**Interfaces:**
- Consumes: `WahaGateway`, `WahaEventReader`, `ConversationsStore`, `MessageChanges`, `ContactAllowList`, `ChannelWatch`, `QueueService` (тесты).
- Produces: `ChannelEventProcessor.replay(eventId) → Promise<boolean>`; `WhatsAppReconciler.reconcileNumber(number, now?) → Promise<string[]>`, `RECONCILE_NUMBER_WINDOW_MS`, `RECONCILE_NUMBER_JOB_DELAY_SECONDS = 60`; `WhatsAppProfiles.refresh(numbers, now?, force?)`.

- [ ] **Step 1: Написать падающие тесты**

Создайте `apps/api/test/event-replay.int-spec.ts`:

```ts
import { randomUUID } from 'node:crypto';
import { eq, inArray, sql } from 'drizzle-orm';
import type { PinoLogger } from 'nestjs-pino';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, inject, it } from 'vitest';
import { ChannelEventProcessor } from '../src/channels/channel-event-processor.js';
import { ChannelWatch } from '../src/channels/channel-watch.js';
import type { WahaClient } from '../src/channels/whatsapp/waha-client.js';
import { WahaEventReader } from '../src/channels/whatsapp/waha-events.js';
import { WahaGateway } from '../src/channels/whatsapp/waha-gateway.js';
import { canonicalMessageId } from '../src/channels/whatsapp/waha-ids.js';
import { WhatsAppContacts } from '../src/channels/whatsapp/whatsapp-contacts.js';
import { WhatsAppProfiles } from '../src/channels/whatsapp/whatsapp-profiles.js';
import {
  RECONCILE_NUMBER_JOB_DELAY_SECONDS,
  RECONCILE_NUMBER_WINDOW_MS,
  RECONCILE_SOURCE_PREFIX,
  WhatsAppReconciler,
} from '../src/channels/whatsapp/whatsapp-reconcile.js';
import { loadConfig } from '../src/config/config.js';
import { ContactAllowList } from '../src/conversations/contact-allow-list.js';
import { ConversationsStore } from '../src/conversations/conversations-store.js';
import { MessageChanges } from '../src/conversations/message-changes.js';
import { createDb, createPool, type Db } from '../src/db/client.js';
import {
  channelEvents,
  channelWatch,
  conversations,
  customerIdentities,
  customers,
  messages,
  whatsappContacts,
  whatsappSession,
} from '../src/db/schema.js';
import { createBoss } from '../src/queue/pg-boss.js';
import { QueueService } from '../src/queue/queue.module.js';
import { SettingsService } from '../src/settings/settings.service.js';
import { messageIdOf, wamessage } from './support/waha-events.js';

/** Numbers of this file: tests of other files never list them. */
const tail = () => String(Math.floor(Math.random() * 1e8)).padStart(8, '0');
const numberOf = () => `9963${tail()}`;
const lidOf = () => `44${tail()}${tail()}`.slice(0, 15);
const MINUTE = 60_000;

/** WAHA as the reconcile and the profiles see it. */
function fakeWaha(options: { status?: string; chats?: Record<string, unknown[]> } = {}) {
  const asked: { chatId: string; since: Date }[] = [];
  const client = {
    session: () => Promise.resolve({ status: options.status ?? 'WORKING' }),
    recentMessages: (chatId: string, since: Date) => {
      asked.push({ chatId, since });
      return Promise.resolve(options.chats?.[chatId] ?? []);
    },
    contact: () => Promise.resolve({ name: 'Айгуль (Анталья)', pushName: 'Aigul' }),
    profilePictureUrl: () => Promise.resolve(null),
  };
  return { client: client as unknown as WahaClient, asked };
}

/**
 * What «Обновить» of the «Диалоги» section is made of (stage 3, part 4c): an event read once more,
 * the reconcile of one number over the last day, a profile asked about before its day is out.
 */
describe('reading again what a chat brought', () => {
  let pool: pg.Pool;
  let db: Db;
  let queue: QueueService;
  let contacts: WhatsAppContacts;
  let settings: SettingsService;
  let processor: ChannelEventProcessor;
  let listed: string[] = [];
  const numbers: string[] = [];
  const events: string[] = [];
  const logger = { info: () => undefined, warn: () => undefined } as unknown as PinoLogger;

  /** A listed number WAHA resolved, with its LID. */
  const number = async () => {
    const created = numberOf();
    const lid = lidOf();
    numbers.push(created);
    listed.push(created);
    await contacts.save({ number: created, lid, preexisting: false });
    return { number: created, lid };
  };
  /** A `message.any` the webhook stored and processed, with no message coming of it. */
  const processedEvent = async (
    message: Record<string, unknown> & { id: string },
    reconcile = false,
  ) => {
    const [row] = await db
      .insert(channelEvents)
      .values({
        channel: 'whatsapp',
        sourceId: reconcile
          ? `${RECONCILE_SOURCE_PREFIX}${canonicalMessageId(message.id)!}`
          : `evt_${randomUUID()}`,
        event: 'message.any',
        payload: { timestamp: Date.now(), payload: message },
        processedAt: new Date(),
      })
      .returning({ id: channelEvents.id });
    events.push(row!.id);
    return row!.id;
  };
  const messagesOf = (externalId: string) =>
    db.select().from(messages).where(eq(messages.externalId, externalId));
  const reconciler = (client: WahaClient | null) =>
    new WhatsAppReconciler(
      client,
      db,
      new ChannelWatch(db, queue),
      contacts,
      settings,
      queue,
      logger,
    );

  beforeAll(async () => {
    pool = createPool(
      loadConfig({ DATABASE_URL: inject('databaseUrl') }),
      'amin-test',
      () => undefined,
    );
    db = createDb(pool);
    queue = new QueueService(createBoss({ pool, role: 'web' }));
    contacts = new WhatsAppContacts(db);
    settings = new SettingsService(
      {
        load: () => Promise.resolve([{ key: 'whatsapp.allowedNumbers', value: listed }]),
      },
      { warn: () => undefined },
    );
    const allowList = new ContactAllowList(settings);
    const reader = new WahaEventReader(contacts);
    processor = new ChannelEventProcessor(
      db,
      [new WahaGateway(fakeWaha().client, reader, contacts, queue)],
      new ConversationsStore(pool, allowList),
      new MessageChanges(db, pool, allowList),
      queue,
      settings,
      logger,
    );
    await db.delete(channelWatch).where(eq(channelWatch.channel, 'whatsapp'));
  });

  afterEach(async () => {
    if (events.length > 0) {
      await db.execute(
        sql`DELETE FROM pgboss.job WHERE name IN ('webhook.process', 'media.fetch') AND data ->> 'eventId' IN ${events}`,
      );
      await db.delete(channelEvents).where(inArray(channelEvents.id, events));
    }
    if (numbers.length > 0) {
      const owners = (
        await db
          .select({ id: customerIdentities.customerId })
          .from(customerIdentities)
          .where(inArray(customerIdentities.externalId, numbers))
      ).map((row) => row.id);
      if (owners.length > 0) {
        await db.delete(conversations).where(inArray(conversations.customerId, owners));
        await db.delete(customers).where(inArray(customers.id, owners));
      }
      await db.delete(whatsappContacts).where(inArray(whatsappContacts.number, numbers));
    }
    await db.delete(whatsappSession).where(eq(whatsappSession.name, 'default'));
    await db.delete(channelWatch).where(eq(channelWatch.channel, 'whatsapp'));
    events.length = 0;
    numbers.length = 0;
    listed = [];
  });

  afterAll(async () => {
    await pool.end();
  });

  it('stores the message an event processed before did not bring, once (the own chat of 2026-10-12)', async () => {
    await contacts.markConnected(new Date(Date.now() - 60 * MINUTE));
    const { lid } = await number();
    const id = messageIdOf();
    // Ours from the phone, as GOWS gives it: `from` the chat by LID, `to` null.
    const message = {
      ...wamessage({ chat: `${lid}@lid`, id, fromMe: true, body: 'Да' }),
      to: null,
    };
    const webhook = await processedEvent(message);
    const reconciled = await processedEvent(message, true);

    // `process` leaves an event that was processed alone.
    await processor.process(webhook);
    expect(await messagesOf(id)).toEqual([]);

    expect(await processor.replay(webhook)).toBe(true);
    expect(await processor.replay(reconciled)).toBe(false);
    expect(await processor.replay(webhook)).toBe(false);
    const stored = await messagesOf(id);
    expect(stored).toHaveLength(1);
    expect(stored[0]).toMatchObject({ direction: 'out', author: 'manager', text: 'Да' });
  });

  it('reads the allow-list again: a number taken off the list gets nothing', async () => {
    await contacts.markConnected(new Date(Date.now() - 60 * MINUTE));
    const { number: listedNumber } = await number();
    const id = messageIdOf();
    const event = await processedEvent(wamessage({ chat: `${listedNumber}@c.us`, id }));
    listed = [];

    expect(await processor.replay(event)).toBe(false);
    expect(await messagesOf(id)).toEqual([]);
  });

  it('reconciles one number over the last day, leaving the window of the reconcile as it was', async () => {
    const connectedAt = new Date(Date.now() - 3 * 24 * 60 * MINUTE);
    await contacts.markConnected(connectedAt);
    const { number: listedNumber, lid } = await number();
    const id = messageIdOf();
    const waha = fakeWaha({
      chats: {
        [`${lid}@lid`]: [
          wamessage({ chat: `${lid}@lid`, id, timestamp: Math.floor(Date.now() / 1000) - 60 }),
        ],
      },
    });
    const now = new Date();

    const added = await reconciler(waha.client).reconcileNumber(listedNumber, now);
    events.push(...added);

    expect(added).toHaveLength(1);
    expect(waha.asked).toEqual([
      {
        chatId: `${listedNumber}@c.us`,
        since: new Date(now.getTime() - RECONCILE_NUMBER_WINDOW_MS),
      },
      { chatId: `${lid}@lid`, since: new Date(now.getTime() - RECONCILE_NUMBER_WINDOW_MS) },
    ]);
    const { rows } = await db.execute<{ delay: number }>(
      sql`SELECT extract(epoch FROM start_after - created_on)::int AS delay FROM pgboss.job
        WHERE name = 'webhook.process' AND data ->> 'eventId' = ${added[0]!}`,
    );
    expect(rows).toEqual([{ delay: RECONCILE_NUMBER_JOB_DELAY_SECONDS }]);
    expect(await db.select().from(channelWatch)).toEqual([]);
    // The event is there to be read at once.
    expect(await processor.replay(added[0]!)).toBe(true);
    expect(await messagesOf(id)).toHaveLength(1);
  });

  it('reconciles nothing of a number off the list, nor while the session does not work', async () => {
    await contacts.markConnected(new Date(Date.now() - 60 * MINUTE));
    const { number: listedNumber } = await number();
    const stopped = fakeWaha({ status: 'STOPPED' });
    const working = fakeWaha();

    expect(await reconciler(stopped.client).reconcileNumber(listedNumber)).toEqual([]);
    expect(await reconciler(working.client).reconcileNumber(numberOf())).toEqual([]);
    expect(await reconciler(null).reconcileNumber(listedNumber)).toEqual([]);
    expect([...stopped.asked, ...working.asked]).toEqual([]);
  });

  it('asks about a profile before its day is out only when told to', async () => {
    const { number: listedNumber } = await number();
    const [customer] = await db
      .insert(customers)
      .values({ phone: listedNumber, profileCheckedAt: new Date(Date.now() - 60 * 60_000) })
      .returning();
    await db.insert(customerIdentities).values({
      customerId: customer!.id,
      channel: 'whatsapp',
      kind: 'phone',
      externalId: listedNumber,
    });
    const profiles = new WhatsAppProfiles(db, fakeWaha().client, null, logger);

    expect(await profiles.refresh([listedNumber])).toEqual({ checked: 0, failed: 0 });
    expect(await profiles.refresh([listedNumber], new Date(), true)).toEqual({
      checked: 1,
      failed: 0,
    });
    const [row] = await db.select().from(customers).where(eq(customers.id, customer!.id));
    expect(row).toMatchObject({ contactName: 'Айгуль (Анталья)', whatsappName: 'Aigul' });
    // Not again within ten minutes, however often it is pressed.
    expect(await profiles.refresh([listedNumber], new Date(), true)).toEqual({
      checked: 0,
      failed: 0,
    });
  });
});
```

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `pnpm vitest run apps/api/test/event-replay.int-spec.ts apps/api/test/channel-event-processor.int-spec.ts apps/api/test/whatsapp-reconcile.int-spec.ts apps/api/test/whatsapp-profiles.int-spec.ts`

Expected: FAIL. `Test Files  1 failed | 3 passed (4)` и `Tests  5 failed | 41 passed (46)`: все пять тестов `event-replay.int-spec.ts` — `TypeError: processor.replay is not a function` (два), `TypeError: reconciler(...).reconcileNumber is not a function` (два), `asks about a profile before its day is out only when told to` (`expected { checked: +0, failed: +0 } to deeply equal { checked: 1, failed: +0 }`). Прежние `channel-event-processor`, `whatsapp-reconcile`, `whatsapp-profiles` проходят.

- [ ] **Step 3: Написать реализацию**

Замените содержимое `apps/api/src/channels/channel-event-processor.ts` целиком на:

```ts
import { Inject, Injectable } from '@nestjs/common';
import { and, eq, isNull, sql } from 'drizzle-orm';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import { ConversationsStore } from '../conversations/conversations-store.js';
import { MessageChanges } from '../conversations/message-changes.js';
import type { Db } from '../db/client.js';
import { InjectDb } from '../db/database.module.js';
import { attachments, channelEvents } from '../db/schema.js';
import { QueueService } from '../queue/queue.module.js';
import { mediaFetchQueue } from '../queue/queues.js';
import { TerminalJobError } from '../queue/terminal-job-error.js';
import { SettingsService } from '../settings/settings.service.js';
import {
  CHANNEL_GATEWAYS,
  ChannelCallError,
  ChannelEventShapeError,
  type ChannelGateway,
  type ChannelUpdate,
} from './channel-gateway.js';

/**
 * How long a change of a message that is not stored yet (an edit, a deletion, a receipt or a
 * reaction that overtook its message: a passing failure holds `message.any` back for 5–40 s) is
 * retried: its event is younger than this. Older, or on the last attempt, it changes nothing.
 */
export const MISSING_RETRY_WINDOW_MS = 2 * 60_000;

/**
 * A change of a message that is not stored yet, while its event is young: the job is retried (stage
 * 3, part 2 «Переносы»). Names our id of the event only.
 */
export class ChannelEventNotReadyError extends Error {
  override readonly name = 'ChannelEventNotReadyError';

  constructor(eventId: string) {
    super(`the message the channel event ${eventId} changes is not stored yet`);
  }
}

/** The changes of a stored message that find none while it is still on its way. */
const CHANGES: readonly ChannelUpdate['kind'][] = ['edit', 'revoke', 'status', 'reaction'];

/**
 * `webhook.process` (spec, section 10): reads one stored channel event into the conversations.
 * The channel's gateway says what the event means; the conversations layer writes it — once, for
 * a contact the allow-list has (its own check, the second line after the intake's). A message with
 * files gets a `media.fetch` job per file. The event is marked processed at the end; until then a
 * retry applies it again, which changes nothing that was applied (every write is idempotent).
 *
 * A change of a message that is not stored (an edit or a receipt that overtook its message, or of
 * a message never admitted) is retried while the event is young (MISSING_RETRY_WINDOW_MS), but not
 * on the last attempt: then it changes nothing and the outcome is logged. A message of the customer
 * older than `whatsapp.maxReplyAgeMinutes` when it is stored is `late`: the AI does not answer it
 * (ConversationsStore marks the conversation for a manager). An event of a form the gateway does
 * not read goes to «Ошибки» at once, named by our id. The log names our id of the event, the kind
 * of update and its outcome — nothing of the content.
 *
 * `replay` reads an event that was processed already once more, the same way (stage 3, part 4c:
 * «Обновить» of the «Диалоги» section) — for an event whose message is not stored (a fault of the
 * code then, a LID not known yet). Every write is idempotent, so a message stored meanwhile is not
 * stored twice.
 */
@Injectable()
export class ChannelEventProcessor {
  readonly #gateways: ReadonlyMap<string, ChannelGateway>;

  constructor(
    @InjectDb() private readonly db: Db,
    @Inject(CHANNEL_GATEWAYS) gateways: readonly ChannelGateway[],
    private readonly store: ConversationsStore,
    private readonly changes: MessageChanges,
    private readonly queue: QueueService,
    private readonly settings: SettingsService,
    @InjectPinoLogger(ChannelEventProcessor.name) private readonly logger: PinoLogger,
  ) {
    this.#gateways = new Map(gateways.map((gateway) => [gateway.channel, gateway]));
  }

  /** `lastAttempt`: no retry follows, so a change of a message not stored is given up. */
  async process(eventId: string, lastAttempt = false): Promise<void> {
    await this.#process(eventId, lastAttempt, false);
  }

  /**
   * Reads the event again, processed or not, as its last attempt (nothing is retried). True when a
   * message of it was stored now — not when it was stored before, or the event brings none.
   */
  async replay(eventId: string): Promise<boolean> {
    return (await this.#process(eventId, true, true)).includes('created');
  }

  /** What the event's updates came to; `again`: an event processed before is read once more. */
  async #process(eventId: string, lastAttempt: boolean, again: boolean): Promise<string[]> {
    const [event] = await this.db
      .select({
        id: channelEvents.id,
        channel: channelEvents.channel,
        event: channelEvents.event,
        payload: channelEvents.payload,
        receivedAt: channelEvents.receivedAt,
        processedAt: channelEvents.processedAt,
      })
      .from(channelEvents)
      .where(eq(channelEvents.id, eventId));
    if (event === undefined) {
      // Removed by the cleanup (30 days) while its job waited: nothing left to read.
      this.logger.warn({ eventId }, 'channel event skipped: not stored');
      return [];
    }
    if (event.processedAt !== null && !again) return [];
    const gateway = this.#gateways.get(event.channel);
    if (gateway === undefined) {
      throw new TerminalJobError(new Error(`the channel ${event.channel} has no gateway`));
    }
    let updates: readonly ChannelUpdate[];
    try {
      updates = await gateway.interpret({
        id: event.id,
        event: event.event,
        payload: event.payload,
      });
    } catch (error) {
      if (error instanceof ChannelEventShapeError) throw new TerminalJobError(error);
      // A failure of the database is retried; its text may repeat what was asked about.
      throw new ChannelCallError('read the event', error);
    }
    let notYet = false;
    const outcomes: string[] = [];
    for (const update of updates) {
      const outcome = await this.#apply(event.id, update, gateway);
      outcomes.push(outcome);
      this.logger.info(
        { eventId, update: update.kind, outcome, ...(again ? { again } : {}) },
        'channel event applied',
      );
      if (outcome === 'missing' && CHANGES.includes(update.kind)) notYet = true;
    }
    if (
      notYet &&
      !lastAttempt &&
      Date.now() - event.receivedAt.getTime() < MISSING_RETRY_WINDOW_MS
    ) {
      // Whatever was applied stays: a retry applies it again and changes nothing.
      throw new ChannelEventNotReadyError(eventId);
    }
    await this.db
      .update(channelEvents)
      .set({ processedAt: sql`now()` })
      .where(and(eq(channelEvents.id, eventId), isNull(channelEvents.processedAt)));
    return outcomes;
  }

  async #apply(eventId: string, update: ChannelUpdate, gateway: ChannelGateway): Promise<string> {
    switch (update.kind) {
      case 'inbound':
      case 'from-phone': {
        const result =
          update.kind === 'inbound'
            ? await this.store.recordInbound({
                ...update.message,
                ...((await this.#late(update.message.occurredAt)) ? { late: true } : {}),
              })
            : await this.store.recordFromPhone(update.message);
        if (result.outcome === 'refused') return result.outcome;
        if (result.otherCustomers !== undefined) {
          // The number is one customer's, the LID another's: a manager merges them (spec, 4).
          this.logger.warn(
            { eventId, customerId: result.customerId, otherCustomers: result.otherCustomers },
            'customer identities name other customers',
          );
        }
        await this.#fetchFiles(result.messageId, eventId);
        return result.outcome;
      }
      case 'edit':
        return this.changes.recordEdit(update.ref, update.text, update.editedAt);
      case 'revoke':
        return this.changes.recordRevoke(update.ref, update.revokedAt);
      case 'status':
        return this.changes.recordStatus(update.ref, update.status, update.error);
      case 'reaction':
        return this.changes.recordReaction(update.ref, update.emoji, update.reactedAt);
      case 'connected':
        await gateway.connected?.(update.at);
        return 'noted';
      case 'unpaired':
        await gateway.unpaired?.(update.at);
        return 'noted';
    }
  }

  /** Whether a message of the customer written at `occurredAt` is too old for the AI to answer. */
  async #late(occurredAt: Date): Promise<boolean> {
    const minutes = await this.settings.get('whatsapp.maxReplyAgeMinutes');
    return Date.now() - occurredAt.getTime() > minutes * 60_000;
  }

  /**
   * A `media.fetch` job for every file of the message not stored yet — also for a repeated
   * message, whose first event's jobs may have failed. One job per file at a time (the queue's
   * `exclusive` policy by the file's id).
   */
  async #fetchFiles(messageId: string, eventId: string): Promise<void> {
    const pending = await this.db
      .select({ id: attachments.id })
      .from(attachments)
      .where(and(eq(attachments.messageId, messageId), eq(attachments.status, 'pending')));
    for (const file of pending) {
      await this.queue.enqueue(
        mediaFetchQueue,
        { attachmentId: file.id, eventId },
        { singletonKey: file.id },
      );
    }
  }
}
```

Замените содержимое `apps/api/src/channels/whatsapp/whatsapp-reconcile.ts` целиком на:

```ts
import { Inject, Injectable } from '@nestjs/common';
import { and, eq } from 'drizzle-orm';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import { withoutCustomerData } from '../../conversations/data-error.js';
import type { Db } from '../../db/client.js';
import { InjectDb } from '../../db/database.module.js';
import { channelEvents, messages } from '../../db/schema.js';
import { QueueService } from '../../queue/queue.module.js';
import { webhookProcessQueue } from '../../queue/queues.js';
import { SettingsService } from '../../settings/settings.service.js';
import { ChannelWatch } from '../channel-watch.js';
import { RECENT_MESSAGES_MAX, type WahaClient } from './waha-client.js';
import { type WahaMessage, WahaMessageSchema } from './waha-events.js';
import { canonicalMessageId, chatIdOf, chatOf } from './waha-ids.js';
import { WAHA_CLIENT } from './waha.providers.js';
import { WhatsAppContacts } from './whatsapp-contacts.js';

/** The longest one run asks WAHA for: within the worker's 20 s to stop. */
export const RECONCILE_TIMEOUT_MS = 15_000;
/** What the chats of one listed number may take: a slow one does not eat the others' time. */
export const RECONCILE_NUMBER_TIMEOUT_MS = 8_000;
/** The window starts this much before the end of the last one: a message stored late is found. */
export const RECONCILE_MARGIN_MS = 10 * 60_000;
/** The first window (none read before) goes back this far. */
export const RECONCILE_FIRST_WINDOW_MS = 60 * 60_000;
/** A window never goes further back than this: the reconcile is not an import of history. */
export const RECONCILE_MAX_WINDOW_MS = 24 * 60 * 60_000;
/** The `source_id` of an event the reconcile adds: its prefix, then the id of the message. */
export const RECONCILE_SOURCE_PREFIX = 'reconcile:';
/** The window of the reconcile of one number for «Обновить» (stage 3, part 4c): the last day. */
export const RECONCILE_NUMBER_WINDOW_MS = 24 * 60 * 60_000;
/**
 * The job of an event the reconcile of one number adds waits this long, in seconds: «Обновить»
 * reads the event itself at once; the job is there in case it could not.
 */
export const RECONCILE_NUMBER_JOB_DELAY_SECONDS = 60;

/** What one run found: chats asked, messages found, events added. */
interface Counts {
  chats: number;
  found: number;
  added: number;
}

/**
 * `channel.reconcile` (spec, section 8 «Сверка»; stage 3, part 5): adds the messages of the listed
 * chats that the webhook lost (WAHA gave up its retries, the platform was down). Only the chats of
 * the numbers on the allow-list as stored now are read — `<number>@c.us`, and `<lid>@lid` where
 * WAHA gave the number a LID (GOWS may keep a chat under it) — never a list of the account's chats.
 * The window is limited: from the end of the last complete reconcile less RECONCILE_MARGIN_MS (the
 * first one: an hour back), never before the first connection of the number, never more than a day.
 *
 * A message found is compared with what is stored by its WhatsApp id without the chat prefix (one
 * chat comes now with the number, now with the LID), without a lock; one not stored becomes an
 * event of its own (`message.any`, `reconcile:<id>`, only the fields the gateway reads) with its
 * `webhook.process` job, in one transaction: from there it is read as any message — the allow-list
 * again, nothing older than the connection, `late` when the AI is not to answer it, its file
 * fetched. The reconcile only adds: stored messages, edits and deletions are left as they are.
 *
 * Nothing is asked while WAHA is not configured, the session does not work or the moment of the
 * connection is not known. One number failing fails that number only; the run fails at the end so
 * the job is retried, and the window does not move. The log names counts only.
 *
 * `reconcileNumber` reads the chats of one listed number over the last day (RECONCILE_NUMBER_WINDOW_MS,
 * never before the connection) for «Обновить» of the «Диалоги» section (stage 3, part 4c): the same
 * comparison and the same events, but the window of the reconcile and its mark (`channel_watch`)
 * stay as they are, and the job of an added event waits (RECONCILE_NUMBER_JOB_DELAY_SECONDS) — the
 * caller reads the event itself.
 */
@Injectable()
export class WhatsAppReconciler {
  constructor(
    @Inject(WAHA_CLIENT) private readonly client: WahaClient | null,
    @InjectDb() private readonly db: Db,
    private readonly watch: ChannelWatch,
    private readonly contacts: WhatsAppContacts,
    private readonly settings: SettingsService,
    private readonly queue: QueueService,
    @InjectPinoLogger(WhatsAppReconciler.name) private readonly logger: PinoLogger,
  ) {}

  async run(now = new Date()): Promise<void> {
    if (this.client === null) return;
    const client = this.client;
    const signal = AbortSignal.timeout(RECONCILE_TIMEOUT_MS);
    let session: string;
    try {
      session = (await client.session(signal))?.status ?? 'none';
    } catch {
      session = 'unavailable';
    }
    if (session !== 'WORKING') {
      this.logger.info({ session }, 'whatsapp not reconciled: the session does not work');
      return;
    }
    const connectedAt = await this.contacts.connectedAt();
    if (connectedAt === undefined) {
      this.logger.info({}, 'whatsapp not reconciled: the moment of connection is not known');
      return;
    }
    const watched = await this.watch.read('whatsapp');
    const last = watched?.reconciledAt?.getTime() ?? now.getTime() - RECONCILE_FIRST_WINDOW_MS;
    const from = new Date(
      Math.max(
        connectedAt.getTime(),
        last - RECONCILE_MARGIN_MS,
        now.getTime() - RECONCILE_MAX_WINDOW_MS,
      ),
    );
    const numbers = await this.settings.current('whatsapp.allowedNumbers');
    const known = new Map((await this.contacts.all()).map((row) => [row.number, row.lid]));
    const seen = new Set<string>();
    const counts: Counts = { chats: 0, found: 0, added: 0 };
    let failed = 0;
    let full = false;
    for (const number of numbers) {
      try {
        const own = AbortSignal.any([signal, AbortSignal.timeout(RECONCILE_NUMBER_TIMEOUT_MS)]);
        const read = await this.#readChats(client, {
          number,
          lid: known.get(number) ?? null,
          from,
          connectedAt,
          signal: own,
          seen,
          counts,
          now,
        });
        if (read.full) full = true;
      } catch {
        // Neither the number nor the error (it may carry the address asked) is logged.
        failed += 1;
      }
    }
    if (failed > 0) {
      this.logger.warn(
        { numbers: numbers.length, ...counts, failed },
        'whatsapp partly reconciled',
      );
      throw new Error(`whatsapp reconcile: ${failed} of ${numbers.length} numbers failed`);
    }
    // A chat that filled its answer has more: the window does not move, the next run reads on.
    if (!full) await this.watch.markReconciled('whatsapp', now);
    else
      this.logger.warn({ numbers: numbers.length, ...counts }, 'whatsapp reconcile hit its limit');
    this.logger.info({ numbers: numbers.length, ...counts }, 'whatsapp reconciled');
  }

  /**
   * Reads the chats of one listed number over the last day and adds what is not stored, as `run`
   * does, without moving the window of the reconcile (stage 3, part 4c). Our ids of the events it
   * added; none while WAHA is not configured, the session does not work, the moment of the
   * connection is not known or the number is not on the list. A failure of WAHA is thrown (without
   * the number).
   */
  async reconcileNumber(number: string, now = new Date()): Promise<string[]> {
    if (this.client === null) return [];
    const client = this.client;
    const signal = AbortSignal.timeout(RECONCILE_NUMBER_TIMEOUT_MS);
    let session: string | undefined;
    try {
      session = (await client.session(signal))?.status;
    } catch {
      session = undefined;
    }
    if (session !== 'WORKING') return [];
    const connectedAt = await this.contacts.connectedAt();
    if (connectedAt === undefined) return [];
    const numbers = await this.settings.current('whatsapp.allowedNumbers');
    if (!numbers.includes(number)) return [];
    const from = new Date(
      Math.max(connectedAt.getTime(), now.getTime() - RECONCILE_NUMBER_WINDOW_MS),
    );
    const added: string[] = [];
    await this.#readChats(client, {
      number,
      lid: (await this.contacts.contactOf(number))?.lid ?? null,
      from,
      connectedAt,
      signal,
      seen: new Set(),
      counts: { chats: 0, found: 0, added: 0 },
      now,
      added,
    });
    return added;
  }

  /**
   * The chats of one number (`<number>@c.us`, and `<lid>@lid` where WAHA gave it a LID) from
   * `from`: each message not stored becomes an event of its own. `full`: a chat filled its answer.
   * `added`: where the ids of the added events go — their jobs then wait (reconcileNumber).
   */
  async #readChats(
    client: WahaClient,
    chats: {
      number: string;
      lid: string | null;
      from: Date;
      connectedAt: Date;
      signal: AbortSignal;
      seen: Set<string>;
      counts: Counts;
      now: Date;
      added?: string[];
    },
  ): Promise<{ full: boolean }> {
    const { number, lid, from, connectedAt, signal, seen, counts, now, added } = chats;
    let full = false;
    for (const chatId of [`${number}@c.us`, ...(lid === null ? [] : [`${lid}@lid`])]) {
      counts.chats += 1;
      const items = await client.recentMessages(chatId, from, RECENT_MESSAGES_MAX, signal);
      for (const item of items) {
        const message = this.#ofChat(item, number, lid);
        if (message === undefined) continue;
        const externalId = canonicalMessageId(message.id);
        if (externalId === undefined || seen.has(externalId)) continue;
        // History the account had before the platform was connected is never added.
        if (message.timestamp < Math.floor(connectedAt.getTime() / 1000)) continue;
        seen.add(externalId);
        counts.found += 1;
        if (await this.#stored(externalId)) continue;
        const eventId = await this.#add(message, externalId, now, added !== undefined);
        if (eventId === undefined) continue;
        counts.added += 1;
        added?.push(eventId);
      }
      if (items.length >= RECENT_MESSAGES_MAX) full = true;
    }
    return { full };
  }

  /**
   * The message, when WAHA gave one of the form the gateway reads, of this number's chat (by the
   * number, or by its LID): anything else in an answer is not read further. The chat of a message
   * is read as the webhook reads it (chatIdOf: GOWS leaves `to` null). Only the chats of the listed
   * numbers are read; the account's chat with itself is one only if the owner lists their own
   * number, which the reconcile cannot tell (`from` of our own message is the chat itself in GOWS).
   */
  #ofChat(item: unknown, number: string, lid: string | null): WahaMessage | undefined {
    const parsed = WahaMessageSchema.safeParse(item);
    if (!parsed.success) return undefined;
    const chatId = chatIdOf(parsed.data);
    if (chatId === undefined) return undefined;
    const chat = chatOf(chatId);
    const ours =
      (chat.kind === 'phone' && chat.number === number) ||
      (chat.kind === 'lid' && lid !== null && chat.lid === lid);
    return ours ? parsed.data : undefined;
  }

  /** Whether the message is stored, read without a lock. */
  async #stored(externalId: string): Promise<boolean> {
    const [row] = await withoutCustomerData('find a message', () =>
      this.db
        .select({ id: messages.id })
        .from(messages)
        .where(and(eq(messages.channel, 'whatsapp'), eq(messages.externalId, externalId))),
    );
    return row !== undefined;
  }

  /**
   * Stores the message as an event of its own with its job. The payload keeps only what the
   * gateway reads of a `message.any`: never `_data`. Our id of the event; undefined when the
   * reconcile added it before. `delayed`: its job waits RECONCILE_NUMBER_JOB_DELAY_SECONDS.
   */
  async #add(
    message: WahaMessage,
    externalId: string,
    now: Date,
    delayed: boolean,
  ): Promise<string | undefined> {
    const payload = {
      id: message.id,
      timestamp: message.timestamp,
      from: message.from ?? null,
      to: message.to ?? null,
      fromMe: message.fromMe,
      body: message.body ?? null,
      hasMedia: message.hasMedia,
      media:
        message.media === undefined || message.media === null
          ? null
          : { mimetype: message.media.mimetype ?? null, filename: message.media.filename ?? null },
    };
    return withoutCustomerData('store a reconciled message', () =>
      this.db.transaction(async (tx) => {
        const [event] = await tx
          .insert(channelEvents)
          .values({
            channel: 'whatsapp',
            sourceId: `${RECONCILE_SOURCE_PREFIX}${externalId}`,
            event: 'message.any',
            payload: { timestamp: now.getTime(), payload },
          })
          .onConflictDoNothing({ target: [channelEvents.channel, channelEvents.sourceId] })
          .returning({ id: channelEvents.id });
        if (event === undefined) return undefined;
        await this.queue.enqueue(
          webhookProcessQueue,
          { eventId: event.id },
          { tx, ...(delayed ? { startAfter: RECONCILE_NUMBER_JOB_DELAY_SECONDS } : {}) },
        );
        return event.id;
      }),
    );
  }
}
```

Замените содержимое `apps/api/src/channels/whatsapp/whatsapp-profiles.ts` целиком на:

```ts
import { Inject, Injectable } from '@nestjs/common';
import { and, eq, inArray, isNull, lt, or, sql } from 'drizzle-orm';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import { withoutCustomerData } from '../../conversations/data-error.js';
import type { Db } from '../../db/client.js';
import { InjectDb } from '../../db/database.module.js';
import { customerIdentities, customers, whatsappContacts } from '../../db/schema.js';
import { FILE_STORAGE, type FileStorage, FileTooLargeError } from '../../files/file-storage.js';
import type { WahaClient } from './waha-client.js';
import { WAHA_CLIENT } from './waha.providers.js';

/** How often WhatsApp is asked about one profile: once a day at most (the owner's decision). */
export const PROFILE_REFRESH_MS = 24 * 60 * 60_000;
/** The least time between two forced asks about one profile («Обновить» may be pressed every 30 s). */
export const PROFILE_FORCE_MIN_MS = 10 * 60_000;
/** The most profiles one run asks about: the run stays within the worker's 20 s to stop. */
export const PROFILES_PER_RUN = 3;
/** What the calls about one profile may take. */
export const PROFILE_TIMEOUT_MS = 8_000;

/** A profile whose refresh failed is asked about again after this, not on every run. */
export const PROFILE_RETRY_MS = 60 * 60_000;
/** The largest profile picture kept (WhatsApp's are 640×640 JPEGs, tens of kilobytes). */
export const AVATAR_MAX_BYTES = 1024 * 1024;

/** Where the profile picture of a customer is kept: the key names the customer's id, nothing else. */
export const avatarKeyOf = (customerId: string) => `whatsapp/avatars/${customerId}`;

/**
 * The WhatsApp profiles of the customers (stage 3, live fixes; the owner's decision of 2026-10-12:
 * kept, for the numbers of the allow-list only): the name the owner's phone has for the contact,
 * the name the contact gave themselves, and the profile picture — copied to our storage, so the
 * panel never loads anything from WhatsApp. Asked only about the numbers of the allow-list as
 * `whatsapp.contacts` reads it, and only about a number that has a customer (it wrote); at most
 * once a day each (PROFILE_REFRESH_MS), PROFILES_PER_RUN a run. A number taken off the list is
 * never asked about again: what was kept of it stays as it was.
 *
 * A name WhatsApp no longer gives keeps the last one known; a picture it no longer gives (removed,
 * or hidden by the contact's privacy) is removed here too. Only a courtesy: a failure is counted
 * and logged without the number, and the profile is asked about again after PROFILE_RETRY_MS (a
 * profile that keeps failing holds up no other). The name of the address book comes from WAHA's
 * contacts store (on since the owner's decision of 2026-10-12): by the number, else by the LID WAHA
 * gave the listed number.
 *
 * `force` (stage 3, part 4c: «Обновить» of the «Диалоги» section, which allows itself once in 30 s
 * per conversation and once in 2 minutes for all) asks about each of the given numbers now, due or
 * not, but not one asked about within PROFILE_FORCE_MIN_MS; the rest is the same.
 */
@Injectable()
export class WhatsAppProfiles {
  constructor(
    @InjectDb() private readonly db: Db,
    @Inject(WAHA_CLIENT) private readonly client: WahaClient | null,
    @Inject(FILE_STORAGE) private readonly storage: FileStorage | null,
    @InjectPinoLogger(WhatsAppProfiles.name) private readonly logger: PinoLogger,
  ) {}

  /**
   * Refreshes the profiles of the listed `numbers` that are due — with `force`, every one of them,
   * due or not (but not within PROFILE_FORCE_MIN_MS of the last ask); never throws.
   */
  async refresh(
    numbers: readonly string[],
    now = new Date(),
    force = false,
  ): Promise<{ checked: number; failed: number }> {
    if (this.client === null || numbers.length === 0) return { checked: 0, failed: 0 };
    let checked = 0;
    let failed = 0;
    try {
      const due = await withoutCustomerData('read the WhatsApp profiles', () =>
        this.db
          .select({
            customerId: customers.id,
            number: customerIdentities.externalId,
            lid: whatsappContacts.lid,
            avatarKey: customers.avatarKey,
          })
          .from(customerIdentities)
          .innerJoin(customers, eq(customers.id, customerIdentities.customerId))
          .leftJoin(whatsappContacts, eq(whatsappContacts.number, customerIdentities.externalId))
          .where(
            and(
              eq(customerIdentities.channel, 'whatsapp'),
              eq(customerIdentities.kind, 'phone'),
              inArray(customerIdentities.externalId, [...numbers]),
              or(
                isNull(customers.profileCheckedAt),
                lt(
                  customers.profileCheckedAt,
                  new Date(now.getTime() - (force ? PROFILE_FORCE_MIN_MS : PROFILE_REFRESH_MS)),
                ),
              ),
            ),
          )
          .orderBy(sql`${customers.profileCheckedAt} nulls first`, customers.id)
          .limit(force ? numbers.length : PROFILES_PER_RUN),
      );
      for (const profile of due) {
        try {
          await this.#refreshOne(this.client, profile, now);
          checked += 1;
        } catch {
          // The number is never logged, nor the error (it may carry the address asked).
          failed += 1;
          await this.#retryLater(profile.customerId, now).catch(() => undefined);
        }
      }
    } catch {
      failed += 1;
    }
    if (checked + failed > 0) {
      this.logger[failed > 0 ? 'warn' : 'info']({ checked, failed }, 'whatsapp profiles refreshed');
    }
    return { checked, failed };
  }

  async #refreshOne(
    client: WahaClient,
    profile: { customerId: string; number: string; lid: string | null; avatarKey: string | null },
    now: Date,
  ): Promise<void> {
    const signal = AbortSignal.timeout(PROFILE_TIMEOUT_MS);
    const chatId = `${profile.number}@c.us`;
    let contact = await client.contact(chatId, signal);
    // GOWS may keep a contact of the address book under its LID: asked only for the LID WAHA gave
    // this listed number (whatsapp_contacts), and only when the number gives no name.
    if ((contact?.name ?? null) === null && profile.lid !== null) {
      const byLid = await client.contact(`${profile.lid}@lid`, signal);
      contact = {
        name: byLid?.name ?? null,
        pushName: contact?.pushName ?? byLid?.pushName ?? null,
      };
    }
    // The picture and the names are independent: a failed picture (the CDN, a stale address that
    // WAHA kept in its cache) leaves the picture kept and is asked about again in an hour.
    let avatarKey: string | null = null;
    let pictureFailed = false;
    try {
      const url = await client.profilePictureUrl(chatId, signal);
      if (url !== null && this.storage !== null) {
        const picture = await client.picture(url, signal);
        if (picture === null) {
          pictureFailed = true;
          avatarKey = profile.avatarKey;
        } else {
          const key = avatarKeyOf(profile.customerId);
          try {
            await this.storage.put(key, picture.stream, { maxBytes: AVATAR_MAX_BYTES, signal });
            avatarKey = key;
          } catch (error) {
            if (!(error instanceof FileTooLargeError)) throw error;
          }
        }
      }
    } catch {
      pictureFailed = true;
      avatarKey = profile.avatarKey;
    }
    if (avatarKey === null && profile.avatarKey !== null) {
      await this.storage?.remove(profile.avatarKey);
    }
    await withoutCustomerData('store a WhatsApp profile', () =>
      this.db
        .update(customers)
        .set({
          contactName: sql`coalesce(${contact?.name ?? null}, ${customers.contactName})`,
          whatsappName: sql`coalesce(${contact?.pushName ?? null}, ${customers.whatsappName})`,
          avatarKey,
          profileCheckedAt: pictureFailed
            ? new Date(now.getTime() - PROFILE_REFRESH_MS + PROFILE_RETRY_MS)
            : now,
        })
        .where(eq(customers.id, profile.customerId)),
    );
  }

  /** A failed profile is asked about again in PROFILE_RETRY_MS: nothing else of it changes. */
  async #retryLater(customerId: string, now: Date): Promise<void> {
    await withoutCustomerData('defer a WhatsApp profile', () =>
      this.db
        .update(customers)
        .set({ profileCheckedAt: new Date(now.getTime() - PROFILE_REFRESH_MS + PROFILE_RETRY_MS) })
        .where(eq(customers.id, customerId)),
    );
  }
}
```

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `pnpm vitest run apps/api/test/event-replay.int-spec.ts apps/api/test/channel-event-processor.int-spec.ts apps/api/test/whatsapp-reconcile.int-spec.ts apps/api/test/whatsapp-profiles.int-spec.ts`

Expected: PASS. `Test Files  4 passed (4)` и `Tests  46 passed (46)`.

- [ ] **Step 5: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Test Files  189 passed (189)` и `Tests  2359 passed (2359)`.

- [ ] **Step 6: Коммит**

```bash
git add apps/api/src/channels/channel-event-processor.ts apps/api/src/channels/whatsapp/whatsapp-reconcile.ts apps/api/src/channels/whatsapp/whatsapp-profiles.ts apps/api/test/event-replay.int-spec.ts
git commit -m "feat(channels): read a processed event again, reconcile one number over a day, a profile on demand" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Run: `git status --short`

Expected: пустой вывод.


### Task 3: Задача `conversation.refresh`

`ConversationRefresher` (worker) — одно обновление: диалог (`conversationId`) или все диалоги с номерами из списка (до 50, последние первыми). Для диалога с номером из списка по порядку: сверка каждого его номера за сутки (задача 2), повторное чтение событий его чатов без сообщения (задача 1) вместе с только что добавленными сверкой, повторная загрузка до 5 упавших файлов (`failed` → `pending`, `MediaFetcher.fetch` как последняя попытка, событие — `LostMessages.eventOf`), профиль клиента (у одного диалога — `force`, у всех — только где срок прошёл). Сбой шага считается и не останавливает остальные. Итог — числа `{ conversations, events, messages, files, failed }` и строка журнала `conversations refreshed` с ними. Очередь `conversation.refresh` (`exclusive` по ключу, без повторов, до 30 минут, хранится сутки); `JobRunner` сохраняет объект, возвращённый обработчиком, как `output` задачи; `QueueService.findJob` и `findLatest` читают задачу по id и последнюю по ключу.

**Files:**
- Create: `apps/api/src/channels/whatsapp/conversation-refresh.ts`
- Modify: `apps/api/src/queue/queues.ts` (весь файл: очередь), `apps/api/src/queue/queue.module.ts` (весь файл: `KeptJob`, `findJob`, `findLatest`), `apps/api/src/worker/job-runner.ts` (весь файл: `output`), `apps/api/src/channels/channels-worker.module.ts` (весь файл: `LostMessages`, `ConversationRefresher`), `apps/api/src/worker/worker.module.ts` (весь файл: обработчик), `apps/api/src/channels/media-fetcher.ts` (весь файл: `GONE_PREFIX`)
- Test: `apps/api/test/conversation-refresh.int-spec.ts` (новый), `apps/api/test/media-fetcher.int-spec.ts` (весь файл: `gone:` в двух ожиданиях), `apps/api/test/worker-queue.int-spec.ts` (весь файл: очередь в списке, `output`), `apps/api/test/queue-schema.int-spec.ts` (без изменений: новая очередь создаётся миграцией)

**Interfaces:**
- Consumes: `LostMessages`, `chatsOf` (задача 1); `ChannelEventProcessor.replay`, `WhatsAppReconciler.reconcileNumber`, `WhatsAppProfiles.refresh(…, true)` (задача 2); `MediaFetcher.fetch`; `ContactAllowList.listedNumbers`; `WhatsAppContacts.contactOf`.
- Produces: `CONVERSATION_REFRESH_QUEUE = 'conversation.refresh'`, `CONVERSATION_REFRESH_ALL_KEY = 'all'`, `ConversationRefreshJob { conversationId? }`, `conversationRefreshQueue`; `ConversationRefresher.refresh(job, now?) → RefreshCounts`; `REFRESH_FILES_MAX = 5`, `REFRESH_ALL_MAX = 50`; `QueueService.findJob(queue, id)`, `findLatest(queue, key) → KeptJob | undefined`; `JobHandler.handle → Promise<unknown>`.

- [ ] **Step 1: Написать падающие тесты**

Создайте `apps/api/test/conversation-refresh.int-spec.ts`:

```ts
import { randomUUID } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { eq, inArray, sql } from 'drizzle-orm';
import type { PinoLogger } from 'nestjs-pino';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, inject, it } from 'vitest';
import { ChannelEventProcessor } from '../src/channels/channel-event-processor.js';
import { ChannelWatch } from '../src/channels/channel-watch.js';
import { MediaFetcher } from '../src/channels/media-fetcher.js';
import { ConversationRefresher } from '../src/channels/whatsapp/conversation-refresh.js';
import { LostMessages } from '../src/channels/whatsapp/lost-messages.js';
import type { WahaClient } from '../src/channels/whatsapp/waha-client.js';
import { WahaEventReader } from '../src/channels/whatsapp/waha-events.js';
import { WahaGateway } from '../src/channels/whatsapp/waha-gateway.js';
import { WhatsAppContacts } from '../src/channels/whatsapp/whatsapp-contacts.js';
import { WhatsAppProfiles } from '../src/channels/whatsapp/whatsapp-profiles.js';
import { WhatsAppReconciler } from '../src/channels/whatsapp/whatsapp-reconcile.js';
import { loadConfig } from '../src/config/config.js';
import { ContactAllowList } from '../src/conversations/contact-allow-list.js';
import { ConversationsStore } from '../src/conversations/conversations-store.js';
import { MessageChanges } from '../src/conversations/message-changes.js';
import { createDb, createPool, type Db } from '../src/db/client.js';
import {
  attachments,
  channelEvents,
  channelWatch,
  conversations,
  customerIdentities,
  customers,
  messages,
  whatsappContacts,
  whatsappSession,
} from '../src/db/schema.js';
import { LocalFileStorage } from '../src/files/local-file-storage.js';
import { createBoss } from '../src/queue/pg-boss.js';
import { QueueService } from '../src/queue/queue.module.js';
import { SettingsService } from '../src/settings/settings.service.js';
import { messageIdOf, wamessage } from './support/waha-events.js';

/** Numbers of this file: tests of other files never list them. */
const tail = () => String(Math.floor(Math.random() * 1e8)).padStart(8, '0');
const numberOf = () => `9968${tail()}`;
const lidOf = () => `33${tail()}${tail()}`.slice(0, 15);
const PHOTO = Buffer.from('a photo of the passport page');

/** WAHA as a refresh sees it: the session works, the chats' latest messages, the files. */
function fakeWaha(chats: Record<string, unknown[]> = {}) {
  const client = {
    session: () => Promise.resolve({ status: 'WORKING' }),
    recentMessages: (chatId: string) => Promise.resolve(chats[chatId] ?? []),
    mediaUrlOf: () => Promise.resolve('http://waha.test/api/files/default/photo.jpeg'),
    file: () => Promise.resolve({ stream: Readable.from([PHOTO]), mimeType: 'image/jpeg' }),
    contact: () => Promise.resolve({ name: null, pushName: 'Aigul' }),
    profilePictureUrl: () => Promise.resolve(null),
  };
  return client as unknown as WahaClient;
}

/** `conversation.refresh` (stage 3, part 4c): «Обновить» of the «Диалоги» section. */
describe('the refresh of a conversation', () => {
  let pool: pg.Pool;
  let db: Db;
  let root: string;
  let queue: QueueService;
  let contacts: WhatsAppContacts;
  let settings: SettingsService;
  let store: ConversationsStore;
  let listed: string[] = [];
  const numbers: string[] = [];
  const events: string[] = [];
  const lines: { fields: Record<string, unknown>; message: string }[] = [];
  const logger = {
    info: (fields: Record<string, unknown>, message: string) => lines.push({ fields, message }),
    warn: (fields: Record<string, unknown>, message: string) => lines.push({ fields, message }),
  } as unknown as PinoLogger;

  const refresher = (client: WahaClient = fakeWaha()) => {
    const allowList = new ContactAllowList(settings);
    const gateway = new WahaGateway(client, new WahaEventReader(contacts), contacts, queue);
    return new ConversationRefresher(
      db,
      allowList,
      settings,
      contacts,
      new LostMessages(db, settings, contacts),
      new ChannelEventProcessor(
        db,
        [gateway],
        store,
        new MessageChanges(db, pool, allowList),
        queue,
        settings,
        logger,
      ),
      new MediaFetcher(db, [gateway], new LocalFileStorage(root), allowList, logger),
      new WhatsAppReconciler(
        client,
        db,
        new ChannelWatch(db, queue),
        contacts,
        settings,
        queue,
        logger,
      ),
      new WhatsAppProfiles(db, client, null, logger),
      logger,
    );
  };
  /** A listed number WAHA resolved, with its LID. */
  const number = async () => {
    const created = numberOf();
    const lid = lidOf();
    numbers.push(created);
    listed.push(created);
    await contacts.save({ number: created, lid, preexisting: false });
    return { number: created, lid };
  };
  /** A `message.any` the webhook stored and processed. */
  const processedEvent = async (message: Record<string, unknown> & { id: string }) => {
    const [row] = await db
      .insert(channelEvents)
      .values({
        channel: 'whatsapp',
        sourceId: `evt_${randomUUID()}`,
        event: 'message.any',
        payload: { timestamp: Date.now(), payload: message },
        processedAt: new Date(),
      })
      .returning({ id: channelEvents.id });
    events.push(row!.id);
    return row!.id;
  };
  /** The customer's conversation, with a photo whose file failed (as on 2026-10-12). */
  const conversationWithFailedPhoto = async (phone: string, lid: string) => {
    const id = messageIdOf();
    await processedEvent(wamessage({ chat: `${lid}@lid`, id, media: { mimetype: 'image/jpeg' } }));
    const outcome = await store.recordInbound({
      channel: 'whatsapp',
      identities: [
        { kind: 'phone', externalId: phone },
        { kind: 'lid', externalId: lid },
      ],
      externalId: id,
      type: 'image',
      text: null,
      occurredAt: new Date(),
      attachments: [{ mimeType: 'image/jpeg' }],
    });
    if (outcome.outcome === 'refused') throw new Error('the number is not listed');
    await db
      .update(attachments)
      .set({ status: 'failed', error: 'the event names no file of WAHA' })
      .where(eq(attachments.messageId, outcome.messageId));
    return outcome.conversationId;
  };
  const messagesOf = (conversationId: string) =>
    db.select().from(messages).where(eq(messages.conversationId, conversationId));

  beforeAll(async () => {
    pool = createPool(
      loadConfig({ DATABASE_URL: inject('databaseUrl') }),
      'amin-test',
      () => undefined,
    );
    db = createDb(pool);
    root = await mkdtemp(join(tmpdir(), 'amin-refresh-'));
    queue = new QueueService(createBoss({ pool, role: 'web' }));
    contacts = new WhatsAppContacts(db);
    settings = new SettingsService(
      {
        load: () => Promise.resolve([{ key: 'whatsapp.allowedNumbers', value: listed }]),
      },
      { warn: () => undefined },
    );
    store = new ConversationsStore(pool, new ContactAllowList(settings));
    await db.delete(channelWatch).where(eq(channelWatch.channel, 'whatsapp'));
  });

  afterEach(async () => {
    if (events.length > 0) {
      await db.execute(
        sql`DELETE FROM pgboss.job WHERE name IN ('webhook.process', 'media.fetch') AND data ->> 'eventId' IN ${events}`,
      );
      await db.delete(channelEvents).where(inArray(channelEvents.id, events));
    }
    if (numbers.length > 0) {
      const owners = (
        await db
          .select({ id: customerIdentities.customerId })
          .from(customerIdentities)
          .where(inArray(customerIdentities.externalId, numbers))
      ).map((row) => row.id);
      if (owners.length > 0) {
        await db.delete(conversations).where(inArray(conversations.customerId, owners));
        await db.delete(customers).where(inArray(customers.id, owners));
      }
      await db.delete(whatsappContacts).where(inArray(whatsappContacts.number, numbers));
    }
    await db.delete(whatsappSession).where(eq(whatsappSession.name, 'default'));
    await db.delete(channelWatch).where(eq(channelWatch.channel, 'whatsapp'));
    events.length = 0;
    numbers.length = 0;
    lines.length = 0;
    listed = [];
  });

  afterAll(async () => {
    await rm(root, { recursive: true, force: true });
    await pool.end();
  });

  it('brings back the messages from the phone that were lost, and the failed file, once', async () => {
    await contacts.markConnected(new Date(Date.now() - 24 * 60 * 60_000));
    const { number: phone, lid } = await number();
    const conversationId = await conversationWithFailedPhoto(phone, lid);
    // Six messages from the phone in the chat by LID, as GOWS gives them, that came to nothing.
    for (let i = 0; i < 6; i += 1) {
      await processedEvent({
        ...wamessage({ chat: `${lid}@lid`, fromMe: true, body: `Ответ ${i}` }),
        to: null,
      });
    }

    const counts = await refresher().refresh({ conversationId });

    expect(counts).toEqual({ conversations: 1, events: 6, messages: 6, files: 1, failed: 0 });
    const stored = await messagesOf(conversationId);
    expect(stored).toHaveLength(7);
    expect(stored.filter((m) => m.author === 'manager' && m.direction === 'out')).toHaveLength(6);
    const [photo] = await db
      .select()
      .from(attachments)
      .where(
        inArray(
          attachments.messageId,
          stored.map((m) => m.id),
        ),
      );
    expect(photo).toMatchObject({ status: 'stored', error: null, size: PHOTO.length });
    const [customer] = await db
      .select()
      .from(customers)
      .innerJoin(conversations, eq(conversations.customerId, customers.id))
      .where(eq(conversations.id, conversationId));
    expect(customer!.customers.whatsappName).toBe('Aigul');
    const line = lines.find((entry) => entry.message === 'conversations refreshed');
    expect(line?.fields).toEqual({ ...counts, all: false });
    expect(JSON.stringify(lines)).not.toContain(phone);
    expect(JSON.stringify(lines)).not.toContain(lid);

    expect(await refresher().refresh({ conversationId })).toEqual({
      conversations: 1,
      events: 0,
      messages: 0,
      files: 0,
      failed: 0,
    });
    expect(await messagesOf(conversationId)).toHaveLength(7);
  });

  it('adds what WhatsApp has of the last day that was never stored', async () => {
    await contacts.markConnected(new Date(Date.now() - 24 * 60 * 60_000));
    const { number: phone, lid } = await number();
    const conversationId = await conversationWithFailedPhoto(phone, lid);
    const id = messageIdOf();
    const client = fakeWaha({
      [`${phone}@c.us`]: [
        wamessage({ chat: `${phone}@c.us`, id, timestamp: Math.floor(Date.now() / 1000) - 60 }),
      ],
    });

    const counts = await refresher(client).refresh({ conversationId });
    const added = await db
      .select({ id: channelEvents.id })
      .from(channelEvents)
      .where(eq(channelEvents.sourceId, `reconcile:${id}`));
    events.push(...added.map((row) => row.id));

    expect(counts).toMatchObject({ conversations: 1, events: 1, messages: 1 });
    expect((await messagesOf(conversationId)).map((m) => m.externalId)).toContain(id);
  });

  it('leaves a file that is gone, takes back one left waiting, and stops when told to', async () => {
    await contacts.markConnected(new Date(Date.now() - 24 * 60 * 60_000));
    const { number: phone, lid } = await number();
    const conversationId = await conversationWithFailedPhoto(phone, lid);
    const ofConversation = async () => {
      const [file] = await db
        .select({ id: attachments.id, status: attachments.status })
        .from(attachments)
        .innerJoin(messages, eq(messages.id, attachments.messageId))
        .where(eq(messages.conversationId, conversationId));
      return file!;
    };
    const file = await ofConversation();
    await db
      .update(attachments)
      .set({ error: 'gone: the channel no longer has the file' })
      .where(eq(attachments.id, file.id));

    expect(await refresher().refresh({ conversationId })).toMatchObject({ files: 0 });
    expect(await ofConversation()).toMatchObject({ status: 'failed' });

    // A worker fell between the two steps of an earlier refresh: the file waits for a job that is gone.
    await db
      .update(attachments)
      .set({ status: 'pending', error: null, createdAt: new Date(Date.now() - 10 * 60_000) })
      .where(eq(attachments.id, file.id));
    const aborted = new AbortController();
    aborted.abort();
    expect(await refresher().refresh({}, new Date(), aborted.signal)).toMatchObject({
      conversations: 0,
    });
    expect(await ofConversation()).toMatchObject({ status: 'pending' });

    expect(await refresher().refresh({ conversationId })).toMatchObject({ files: 1 });
    expect(await ofConversation()).toMatchObject({ status: 'stored' });
  });

  it('refreshes every listed conversation, and nothing of a number taken off the list', async () => {
    await contacts.markConnected(new Date(Date.now() - 24 * 60 * 60_000));
    const first = await number();
    const second = await number();
    const kept = await conversationWithFailedPhoto(first.number, first.lid);
    const dropped = await conversationWithFailedPhoto(second.number, second.lid);
    for (const { lid } of [first, second]) {
      await processedEvent({ ...wamessage({ chat: `${lid}@lid`, fromMe: true }), to: null });
    }
    listed = [first.number];

    const counts = await refresher().refresh({});

    expect(counts).toEqual({ conversations: 1, events: 1, messages: 1, files: 1, failed: 0 });
    expect(await messagesOf(kept)).toHaveLength(2);
    expect(await messagesOf(dropped)).toHaveLength(1);
    expect(await refresher().refresh({ conversationId: dropped })).toEqual({
      conversations: 0,
      events: 0,
      messages: 0,
      files: 0,
      failed: 0,
    });
    expect(await refresher().refresh({ conversationId: randomUUID() })).toMatchObject({
      conversations: 0,
    });
  });
});
```

Замените содержимое `apps/api/test/worker-queue.int-spec.ts` целиком на:

```ts
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import type { INestApplicationContext } from '@nestjs/common';
import type { PgBoss } from 'pg-boss';
import { afterAll, beforeAll, describe, expect, inject, it, vi } from 'vitest';
import { loadConfig } from '../src/config/config.js';
import { QUEUE, QueueService } from '../src/queue/queue.module.js';
import { DEAD_LETTER_QUEUE, defineQueue } from '../src/queue/queues.js';
import { TerminalJobError } from '../src/queue/terminal-job-error.js';
import { createWorkerApp } from '../src/worker/create-worker-app.js';
import { type JobHandler, jobHandler } from '../src/worker/job-runner.js';
import { createLogCapture } from './support/log-capture.js';

const HEARTBEAT_MS = 50;
const POLL_SECONDS = 0.5;

/** Queues that exist only in this test file. */
const echo = defineQueue<{ secret: string }>('test.echo', { retryLimit: 0 });
const flaky = defineQueue<{ attempt: string }>('test.flaky', { retryLimit: 1, retryDelay: 0 });
const slow = defineQueue<{ ms: number }>('test.slow', { retryLimit: 0 });
const lasting = defineQueue<{ attempt: string }>('test.lasting', { retryLimit: 3, retryDelay: 0 });
const counting = defineQueue<{ n: number }>('test.counting', { retryLimit: 0 });

describe('worker role with the queue', () => {
  const capture = createLogCapture();
  const seen: string[] = [];
  let slowFinished = false;
  let app: INestApplicationContext;
  let boss: PgBoss;
  let queue: QueueService;
  let heartbeatFile: string;
  let closed = false;

  const handlers: JobHandler[] = [
    jobHandler(echo, (job) => {
      seen.push(job.data.secret);
      return Promise.resolve();
    }),
    jobHandler(flaky, () => Promise.reject(new Error('flaky failure'))),
    jobHandler(lasting, () =>
      Promise.reject(new TerminalJobError(new Error('the token was refused'))),
    ),
    jobHandler(counting, (job) => Promise.resolve({ counted: job.data.n })),
    jobHandler(slow, async (job) => {
      await sleep(job.data.ms);
      slowFinished = true;
    }),
  ];

  beforeAll(async () => {
    heartbeatFile = join(await mkdtemp(join(tmpdir(), 'amin-heartbeat-')), 'alive');
    const config = {
      ...loadConfig({
        NODE_ENV: 'test',
        LOG_LEVEL: 'debug',
        DATABASE_URL: inject('databaseUrl'),
        WORKER_HEARTBEAT_FILE: heartbeatFile,
      }),
      WORKER_HEARTBEAT_MS: HEARTBEAT_MS,
    };
    app = await createWorkerApp(config, {
      logDestination: capture.destination,
      extraJobHandlers: handlers,
      queuePollSeconds: POLL_SECONDS,
    });
    boss = app.get<PgBoss>(QUEUE);
    queue = app.get(QueueService);
    for (const definition of [echo, flaky, slow, lasting, counting]) {
      await boss.createQueue(definition.name, definition.options);
    }
  });

  afterAll(async () => {
    if (!closed) await app.close();
    await rm(dirname(heartbeatFile), { recursive: true, force: true });
  });

  const entries = (msg: string) => capture.entries().filter((entry) => entry['msg'] === msg);

  it('starts the queue after the database and announces the handlers', () => {
    const messages = capture.entries().map((entry) => entry['msg']);

    expect(messages.indexOf('queue started')).toBeGreaterThan(-1);
    const registered = entries('job handlers registered');
    expect(registered).toHaveLength(1);
    expect(registered[0]).toMatchObject({ level: 30, context: 'JobRunner' });
    expect((registered[0]!['queues'] as string[]).sort()).toEqual(
      [
        'catalog.sync',
        'catalog.sync-all',
        'cleanup.run',
        'webhook.process',
        'media.fetch',
        'message.send',
        'whatsapp.contacts',
        'channel.watchdog',
        'channel.reconcile',
        'conversation.refresh',
        echo.name,
        flaky.name,
        slow.name,
        lasting.name,
        counting.name,
      ].sort(),
    );
  });

  it.each([
    ['channel.watchdog', '* * * * *'],
    ['whatsapp.contacts', '*/10 * * * *'],
  ])('writes the schedule of %s with the key of its jobs', async (name, cron) => {
    const [schedule] = await boss.getSchedules(name);

    expect(schedule).toMatchObject({
      name,
      cron,
      timezone: 'UTC',
      options: { singletonKey: 'whatsapp' },
    });
  });

  it('runs a job and logs its outcome without its data', async () => {
    const id = await queue.enqueue(echo, { secret: 'payload-must-not-be-logged' });

    await vi.waitFor(() => expect(seen).toContain('payload-must-not-be-logged'), {
      timeout: 5_000,
    });

    const completed = entries('job completed').filter((entry) => entry['jobId'] === id);
    expect(completed).toHaveLength(1);
    expect(completed[0]).toMatchObject({ level: 30, context: 'JobRunner', queue: echo.name });
    expect(typeof completed[0]!['ms']).toBe('number');
    expect(capture.text()).not.toContain('payload-must-not-be-logged');
  });

  it('keeps what a handler gives back as the output of its job, found by its id or its key', async () => {
    const id = await queue.enqueue(counting, { n: 3 }, { singletonKey: 'counted' });

    await vi.waitFor(
      async () => {
        expect(await queue.findJob(counting, id!)).toMatchObject({
          id,
          state: 'completed',
          output: { counted: 3 },
        });
      },
      { timeout: 5_000, interval: 100 },
    );
    expect(await queue.findLatest(counting, 'counted')).toMatchObject({ id, state: 'completed' });
    expect(await queue.findLatest(counting, 'no such key')).toBeUndefined();
    expect(await queue.findJob(echo, id!)).toBeUndefined();
  });

  it('retries a failing job and then moves it to the dead-letter queue', async () => {
    const id = await queue.enqueue(flaky, { attempt: 'x' });

    await vi.waitFor(
      async () => {
        const dead = await boss.findJobs<{ attempt: string }>(DEAD_LETTER_QUEUE);
        expect(dead.some((job) => job.sourceId === id)).toBe(true);
      },
      { timeout: 15_000, interval: 200 },
    );

    const [original] = await boss.findJobs(flaky.name, { id: id! });
    expect(original).toMatchObject({ state: 'failed', retryCount: flaky.options.retryLimit });
    const failures = entries('job failed').filter((entry) => entry['jobId'] === id);
    expect(failures).toHaveLength(flaky.options.retryLimit! + 1);
    expect(failures[0]).toMatchObject({ level: 40, attempt: 1, attempts: 2, queue: flaky.name });
    expect(failures[0]!['err']).toMatchObject({ message: 'flaky failure' });
    // The last attempt is an error: nothing will retry this job on its own.
    expect(failures[1]).toMatchObject({ level: 50, attempt: 2, attempts: 2 });
  });

  it('sends a job that fails for good to the dead-letter queue at once, without its retries', async () => {
    const id = await queue.enqueue(lasting, { attempt: 'x' });

    await vi.waitFor(
      async () => {
        const dead = await boss.findJobs<{ attempt: string }>(DEAD_LETTER_QUEUE);
        expect(dead.find((job) => job.sourceId === id)).toMatchObject({
          sourceName: lasting.name,
          data: { attempt: 'x' },
        });
      },
      { timeout: 10_000, interval: 200 },
    );

    const [original] = await boss.findJobs(lasting.name, { id: id! });
    expect(original).toMatchObject({ state: 'failed', retryCount: 0 });
    const failures = entries('job failed').filter((entry) => entry['jobId'] === id);
    expect(failures).toHaveLength(1);
    expect(failures[0]).toMatchObject({ level: 50, terminal: true, attempt: 1, attempts: 4 });
    expect(failures[0]!['err']).toMatchObject({ message: 'the token was refused' });
  });

  it('writes the heartbeat file on every beat', async () => {
    await vi.waitFor(async () => {
      const written = await readFile(heartbeatFile, 'utf8');
      expect(written).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    });
  });

  it('stops the queue after the running job and before the pool closes', async () => {
    await queue.enqueue(slow, { ms: 1_500 });
    await vi.waitFor(
      async () => {
        const [job] = await boss.findJobs(slow.name);
        expect(job?.state).toBe('active');
      },
      { timeout: 5_000, interval: 100 },
    );

    const started = performance.now();
    await app.close();
    closed = true;

    expect(slowFinished).toBe(true);
    expect(performance.now() - started).toBeGreaterThan(500);
    const messages = capture.entries().map((entry) => entry['msg']);
    const queueStopped = messages.indexOf('queue stopped');
    const poolClosed = messages.indexOf('database pool closed');
    expect(queueStopped).toBeGreaterThan(-1);
    expect(poolClosed).toBeGreaterThan(queueStopped);
    expect(messages.indexOf('worker stopped')).toBeLessThan(poolClosed);
  });
});
```

Замените содержимое `apps/api/test/media-fetcher.int-spec.ts` целиком на (отличие от прежнего: ошибка файла, которого у канала больше нет, и файла сверх предела начинается с `gone:`):

```ts
import { randomUUID } from 'node:crypto';
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { eq, inArray, like } from 'drizzle-orm';
import type { PinoLogger } from 'nestjs-pino';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, inject, it } from 'vitest';
import { MEDIA_MAX_BYTES, MediaFetcher } from '../src/channels/media-fetcher.js';
import { loadConfig } from '../src/config/config.js';
import { ContactAllowList } from '../src/conversations/contact-allow-list.js';
import { ConversationsStore } from '../src/conversations/conversations-store.js';
import { createDb, createPool, type Db } from '../src/db/client.js';
import { attachments, channelEvents, conversations, customers } from '../src/db/schema.js';
import type { FileStorage } from '../src/files/file-storage.js';
import { LocalFileStorage } from '../src/files/local-file-storage.js';
import { TerminalJobError } from '../src/queue/terminal-job-error.js';
import { SettingsService } from '../src/settings/settings.service.js';
import { TestChannel } from './support/test-channel.js';

/** A number of this file: tests of other files never list it. */
const numberOf = () => `9967${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`;
const SOURCE_PREFIX = 'test-media-';
const PHOTO = Buffer.from('a photo of the passport page');

describe('fetching the files of messages (media.fetch)', () => {
  let pool: pg.Pool;
  let db: Db;
  let root: string;
  let channel: TestChannel;
  const created = new Set<string>();
  const lines: { fields: Record<string, unknown>; message: string }[] = [];
  const logger = {
    info: (fields: Record<string, unknown>, message: string) => lines.push({ fields, message }),
    warn: (fields: Record<string, unknown>, message: string) => lines.push({ fields, message }),
  } as unknown as PinoLogger;

  const allowListOf = (numbers: string[]) =>
    new ContactAllowList(
      new SettingsService(
        { load: () => Promise.resolve([{ key: 'whatsapp.allowedNumbers', value: numbers }]) },
        { warn: () => undefined },
      ),
    );
  const fetcher = (numbers: string[], storage: FileStorage | null = new LocalFileStorage(root)) =>
    new MediaFetcher(db, [channel], storage, allowListOf(numbers), logger);

  /** A customer's message with one photo, as webhook.process stores it, and its event. */
  const photoMessage = async (phone: string) => {
    const store = new ConversationsStore(pool, allowListOf([phone]));
    const outcome = await store.recordInbound({
      channel: 'whatsapp',
      identities: [{ kind: 'phone', externalId: phone }],
      externalId: `test-media-${randomUUID()}`,
      type: 'image',
      text: null,
      occurredAt: new Date('2026-10-09T08:00:00Z'),
      attachments: [{ mimeType: 'image/jpeg' }],
    });
    if (outcome.outcome === 'refused') throw new Error('refused');
    created.add(outcome.customerId);
    const [file] = await db
      .select({ id: attachments.id })
      .from(attachments)
      .where(eq(attachments.messageId, outcome.messageId));
    const [event] = await db
      .insert(channelEvents)
      .values({
        channel: 'whatsapp',
        sourceId: `${SOURCE_PREFIX}${randomUUID()}`,
        event: 'test',
        payload: { test: { kind: 'nothing' } },
      })
      .returning({ id: channelEvents.id });
    return { attachmentId: file!.id, eventId: event!.id };
  };
  const attachmentOf = async (id: string) =>
    (await db.select().from(attachments).where(eq(attachments.id, id)))[0]!;
  /** The directory of the files of the month the attachment was written in. */
  const monthOf = async (id: string) =>
    (await attachmentOf(id)).createdAt.toISOString().slice(0, 7).replace('-', '/');

  beforeAll(async () => {
    pool = createPool(
      loadConfig({ DATABASE_URL: inject('databaseUrl') }),
      'amin-test',
      () => undefined,
    );
    db = createDb(pool);
    root = await mkdtemp(join(tmpdir(), 'amin-media-'));
  });

  beforeEach(() => {
    channel = new TestChannel();
  });

  afterEach(async () => {
    if (created.size > 0) {
      await db.delete(conversations).where(inArray(conversations.customerId, [...created]));
      await db.delete(customers).where(inArray(customers.id, [...created]));
      created.clear();
    }
    await db.delete(channelEvents).where(like(channelEvents.sourceId, `${SOURCE_PREFIX}%`));
  });

  afterAll(async () => {
    await rm(root, { recursive: true, force: true });
    await pool.end();
  });

  it('stores the file under a key that names only the channel, the month and the attachment', async () => {
    const phone = numberOf();
    const job = await photoMessage(phone);
    channel.files.set(`${job.eventId}:0`, PHOTO);

    await fetcher([phone]).fetch(job, false);

    const key = `whatsapp/${await monthOf(job.attachmentId)}/${job.attachmentId}`;
    expect(await attachmentOf(job.attachmentId)).toMatchObject({
      status: 'stored',
      storageKey: key,
      size: PHOTO.length,
      mimeType: 'image/jpeg',
      error: null,
    });
    expect(await readFile(join(root, key))).toEqual(PHOTO);
    expect(lines.at(-1)).toEqual({
      message: 'file stored',
      fields: { attachmentId: job.attachmentId, size: PHOTO.length },
    });
  });

  it('leaves a stored file alone when the job runs again', async () => {
    const phone = numberOf();
    const job = await photoMessage(phone);
    channel.files.set(`${job.eventId}:0`, PHOTO);
    await fetcher([phone]).fetch(job, false);
    const stored = await attachmentOf(job.attachmentId);
    channel.files.set(`${job.eventId}:0`, Buffer.from('something else'));

    await fetcher([phone]).fetch(job, false);

    expect(await attachmentOf(job.attachmentId)).toEqual(stored);
    expect(await readFile(join(root, stored.storageKey!))).toEqual(PHOTO);
  });

  it('fetches nothing for a contact the allow-list no longer has', async () => {
    const phone = numberOf();
    const job = await photoMessage(phone);
    channel.files.set(`${job.eventId}:0`, PHOTO);

    await fetcher([numberOf()]).fetch(job, false);

    expect(await attachmentOf(job.attachmentId)).toMatchObject({
      status: 'failed',
      storageKey: null,
      error: 'the contact is not on the allow-list',
    });
  });

  it('removes the file when the attachment was failed while it was being written', async () => {
    const phone = numberOf();
    const job = await photoMessage(phone);
    channel.files.set(`${job.eventId}:0`, PHOTO);
    const local = new LocalFileStorage(root);
    const storage: FileStorage = {
      put: async (key, source, options) => {
        const written = await local.put(key, source, options);
        await db
          .update(attachments)
          .set({ status: 'failed', error: 'failed meanwhile' })
          .where(eq(attachments.id, job.attachmentId));
        return written;
      },
      read: (key) => local.read(key),
      remove: (key) => local.remove(key),
    };
    const key = `whatsapp/${await monthOf(job.attachmentId)}/${job.attachmentId}`;

    await fetcher([phone], storage).fetch(job, false);

    expect(await attachmentOf(job.attachmentId)).toMatchObject({
      status: 'failed',
      storageKey: null,
    });
    await expect(readFile(join(root, key))).rejects.toMatchObject({ code: 'ENOENT' });
  });

  it('removes the file and keeps the database error when the update fails after the write', async () => {
    const phone = numberOf();
    const job = await photoMessage(phone);
    channel.files.set(`${job.eventId}:0`, PHOTO);
    const key = `whatsapp/${await monthOf(job.attachmentId)}/${job.attachmentId}`;
    const broken = new Proxy(db, {
      get: (target, property, receiver): unknown =>
        property === 'update'
          ? () => {
              throw new Error('database blip');
            }
          : Reflect.get(target, property, receiver),
    });

    const failure = await new MediaFetcher(
      broken,
      [channel],
      new LocalFileStorage(root),
      allowListOf([phone]),
      logger,
    )
      .fetch(job, true)
      .catch((error: unknown) => error);

    expect((failure as Error).message).toBe('database blip');
    await expect(readFile(join(root, key))).rejects.toMatchObject({ code: 'ENOENT' });
  });

  it('fails the attachment for good when the channel no longer has the file', async () => {
    const phone = numberOf();
    const job = await photoMessage(phone);

    await fetcher([phone]).fetch(job, false);

    expect(await attachmentOf(job.attachmentId)).toMatchObject({
      status: 'failed',
      error: 'gone: the channel no longer has the file',
    });
  });

  it('fails the attachment of a file over the limit and keeps nothing of it', async () => {
    const phone = numberOf();
    const job = await photoMessage(phone);
    channel.files.set(`${job.eventId}:0`, Buffer.alloc(MEDIA_MAX_BYTES + 1));

    await fetcher([phone]).fetch(job, false);

    expect(await attachmentOf(job.attachmentId)).toMatchObject({
      status: 'failed',
      storageKey: null,
      error: `gone: the file is larger than ${MEDIA_MAX_BYTES} bytes`,
    });
    const files = await readdir(join(root, 'whatsapp', await monthOf(job.attachmentId))).catch(
      () => [],
    );
    expect(files.filter((name) => name.startsWith(job.attachmentId))).toEqual([]);
  });

  it('retries a failure of the channel, and fails the attachment on the last attempt', async () => {
    const phone = numberOf();
    const job = await photoMessage(phone);
    channel.fetchMedia = () =>
      Promise.resolve({
        stream: new Readable({
          read() {
            this.destroy(new Error('connection reset by the gateway'));
          },
        }),
      });

    await expect(fetcher([phone]).fetch(job, false)).rejects.toThrow(
      'could not fetch the file: Error',
    );
    expect(await attachmentOf(job.attachmentId)).toMatchObject({ status: 'pending' });

    await expect(fetcher([phone]).fetch(job, true)).rejects.toThrow(
      'could not fetch the file: Error',
    );
    expect(await attachmentOf(job.attachmentId)).toMatchObject({
      status: 'failed',
      error: 'the file could not be fetched',
    });
  });

  it('gives up on a file that never ends after the timeout, and keeps nothing of it', async () => {
    const phone = numberOf();
    const job = await photoMessage(phone);
    channel.fetchMedia = () => Promise.resolve({ stream: new Readable({ read() {} }) });
    const slow = fetcher([phone]);
    slow.timeoutMs = 100;

    await expect(slow.fetch(job, false)).rejects.toThrow('could not fetch the file');

    expect(await attachmentOf(job.attachmentId)).toMatchObject({ status: 'pending' });
    const files = await readdir(join(root, 'whatsapp', await monthOf(job.attachmentId))).catch(
      () => [],
    );
    expect(files.filter((name) => name.startsWith(job.attachmentId))).toEqual([]);
  });

  it('fails the attachment and goes to «Ошибки» when no file storage is configured', async () => {
    const phone = numberOf();
    const job = await photoMessage(phone);
    channel.files.set(`${job.eventId}:0`, PHOTO);

    const failure = await fetcher([phone], null)
      .fetch(job, false)
      .catch((error: unknown) => error);

    expect(failure).toBeInstanceOf(TerminalJobError);
    expect((failure as Error).message).toBe('no file storage is configured (MEDIA_DIR)');
    expect(await attachmentOf(job.attachmentId)).toMatchObject({
      status: 'failed',
      error: 'no file storage is configured',
    });
  });

  it('fails the attachment when its event is no longer stored', async () => {
    const phone = numberOf();
    const job = await photoMessage(phone);
    await db.delete(channelEvents).where(eq(channelEvents.id, job.eventId));

    await fetcher([phone]).fetch(job, false);

    expect(await attachmentOf(job.attachmentId)).toMatchObject({
      status: 'failed',
      error: 'the event of the file is no longer stored',
    });
  });

  it('skips an attachment that is gone', async () => {
    await fetcher([]).fetch({ attachmentId: randomUUID(), eventId: randomUUID() }, false);

    expect(lines.at(-1)?.message).toBe('file skipped: no such attachment');
  });
});
```

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `pnpm vitest run apps/api/test/conversation-refresh.int-spec.ts apps/api/test/worker-queue.int-spec.ts apps/api/test/queue-schema.int-spec.ts apps/api/test/media-fetcher.int-spec.ts`

Expected: FAIL. `Test Files  3 failed | 1 passed (4)` и `Tests  4 failed | 26 passed (30)`: `conversation-refresh.int-spec.ts` не загружается (`Cannot find module '../src/channels/whatsapp/conversation-refresh.js'`; его 4 теста не считаются); `worker-queue.int-spec.ts` — `starts the queue after the database and announces the handlers` (`expected [ 'catalog.sync', …(13) ] to deeply equal [ 'catalog.sync', …(14) ]`: нет `conversation.refresh`) и `keeps what a handler gives back as the output of its job, found by its id or its key` (`TypeError: queue.findJob is not a function`); `queue-schema.int-spec.ts` проходит; `media-fetcher.int-spec.ts` — два теста: `fails the attachment for good when the channel no longer has the file` и `fails the attachment of a file over the limit and keeps nothing of it` (в ошибке нет `gone: `).

- [ ] **Step 3: Написать реализацию**

Создайте `apps/api/src/channels/whatsapp/conversation-refresh.ts`:

```ts
import { Injectable } from '@nestjs/common';
import { and, desc, eq, inArray, isNull, like, lt, not, or, sql } from 'drizzle-orm';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import { ContactAllowList } from '../../conversations/contact-allow-list.js';
import { withoutCustomerData } from '../../conversations/data-error.js';
import type { Db } from '../../db/client.js';
import { InjectDb } from '../../db/database.module.js';
import { attachments, conversations, customerIdentities, messages } from '../../db/schema.js';
import type { ConversationRefreshJob } from '../../queue/queues.js';
import { TerminalJobError } from '../../queue/terminal-job-error.js';
import { SettingsService } from '../../settings/settings.service.js';
import { ChannelEventProcessor } from '../channel-event-processor.js';
import { MediaFetcher } from '../media-fetcher.js';
import { chatsOf, LostMessages } from './lost-messages.js';
import { WhatsAppContacts } from './whatsapp-contacts.js';
import { WhatsAppProfiles } from './whatsapp-profiles.js';
import { WhatsAppReconciler } from './whatsapp-reconcile.js';

/** The most failed files of one conversation one refresh fetches again (the newest first). */
export const REFRESH_FILES_MAX = 5;
/** The most conversations a refresh of all goes through (the latest first). */
export const REFRESH_ALL_MAX = 50;
/** A file waiting longer than this has lost its job (a worker fell meanwhile): fetched again. */
export const REFRESH_PENDING_STALE_MS = 5 * 60_000;

/** What a refresh did: counts only — the output of its job, shown to the manager. */
export interface RefreshCounts {
  /** Conversations refreshed. */
  conversations: number;
  /** Stored events read again (the reconcile's new ones included). */
  events: number;
  /** Messages stored now that were not. */
  messages: number;
  /** Files that had failed and are stored now. */
  files: number;
  /** Steps that failed (an event, a file, the reconcile of a number); never which. */
  failed: number;
}

/**
 * `conversation.refresh` (stage 3, part 4c; the owner's words: «кнопку рефреш чтобы все обновить
 * проверить и отобразить»): one conversation of WhatsApp, or every one of the allow-list
 * (REFRESH_ALL_MAX, one after another). Only a conversation whose customer has a number on the
 * allow-list as stored now; for it, in this order:
 *
 * 1. the reconcile of each listed number over the last day (WhatsAppReconciler.reconcileNumber —
 *    the window of the reconcile stays as it was);
 * 2. the stored events of its chats (by number and by LID) that brought no message are read again
 *    the way they were (ChannelEventProcessor.replay: the allow-list, the own chat, groups, statuses,
 *    the moment of the connection — as on arrival); nothing is stored twice;
 *    an event of a form the gateway does not read is not counted as a failure (it is in «Ошибки»
 *    already);
 * 3. its failed files, REFRESH_FILES_MAX at most, are fetched again from the event that brought them
 *    (MediaFetcher, as the file's last attempt) — not those the channel no longer has or that are
 *    too large (their error begins with `gone:`), and those waiting for over REFRESH_PENDING_STALE_MS
 *    with them (a worker that fell between the two steps left them waiting);
 * 4. the customer's WhatsApp profile — asked about now for one conversation (WhatsAppProfiles,
 *    `force`); for all of them only where it is due (once a day), as whatsapp.contacts does.
 *
 * A failing step is counted and the next goes on: the job fails only when the database does. A refresh
 * of all stops between conversations when its job is aborted (`signal`). The
 * result and the log are counts only — never a number, a LID, a text or anything of WAHA.
 */
@Injectable()
export class ConversationRefresher {
  constructor(
    @InjectDb() private readonly db: Db,
    private readonly allowList: ContactAllowList,
    private readonly settings: SettingsService,
    private readonly contacts: WhatsAppContacts,
    private readonly lost: LostMessages,
    private readonly events: ChannelEventProcessor,
    private readonly media: MediaFetcher,
    private readonly reconciler: WhatsAppReconciler,
    private readonly profiles: WhatsAppProfiles,
    @InjectPinoLogger(ConversationRefresher.name) private readonly logger: PinoLogger,
  ) {}

  async refresh(
    job: ConversationRefreshJob,
    now = new Date(),
    signal?: AbortSignal,
  ): Promise<RefreshCounts> {
    const counts: RefreshCounts = { conversations: 0, events: 0, messages: 0, files: 0, failed: 0 };
    const ids = job.conversationId === undefined ? await this.#listed() : [job.conversationId];
    for (const id of ids) {
      if (signal?.aborted === true) break;
      await this.#refreshOne(id, now, counts, job.conversationId !== undefined);
    }
    this.logger.info(
      { ...counts, all: job.conversationId === undefined },
      'conversations refreshed',
    );
    return counts;
  }

  /** The WhatsApp conversations of the customers with a number on the list, the latest first. */
  async #listed(): Promise<string[]> {
    const numbers = await this.settings.current('whatsapp.allowedNumbers');
    if (numbers.length === 0) return [];
    const rows = await withoutCustomerData('read the listed conversations', () =>
      this.db
        .selectDistinct({ id: conversations.id, lastMessageAt: conversations.lastMessageAt })
        .from(conversations)
        .innerJoin(customerIdentities, eq(customerIdentities.customerId, conversations.customerId))
        .where(
          and(
            eq(conversations.channel, 'whatsapp'),
            eq(customerIdentities.channel, 'whatsapp'),
            eq(customerIdentities.kind, 'phone'),
            inArray(customerIdentities.externalId, [...numbers]),
          ),
        )
        .orderBy(desc(conversations.lastMessageAt), conversations.id)
        .limit(REFRESH_ALL_MAX),
    );
    return rows.map((row) => row.id);
  }

  /** `one`: the refresh of this conversation alone — its profile is asked about now, due or not. */
  async #refreshOne(
    conversationId: string,
    now: Date,
    counts: RefreshCounts,
    one: boolean,
  ): Promise<void> {
    const [conversation] = await withoutCustomerData('read a conversation', () =>
      this.db
        .select({ customerId: conversations.customerId, channel: conversations.channel })
        .from(conversations)
        .where(eq(conversations.id, conversationId)),
    );
    if (conversation?.channel !== 'whatsapp') return;
    const identities = await withoutCustomerData('read the customer', () =>
      this.db
        .select({ kind: customerIdentities.kind, externalId: customerIdentities.externalId })
        .from(customerIdentities)
        .where(
          and(
            eq(customerIdentities.customerId, conversation.customerId),
            eq(customerIdentities.channel, 'whatsapp'),
          ),
        ),
    );
    const numbers = await this.allowList.listedNumbers('whatsapp', identities);
    if (numbers.length === 0) return;
    counts.conversations += 1;
    const lids = new Set(
      identities
        .filter((identity) => identity.kind === 'lid')
        .map((identity) => identity.externalId),
    );
    for (const number of numbers) {
      const lid = (await this.contacts.contactOf(number))?.lid;
      if (lid !== undefined) lids.add(lid);
    }
    const chats = chatsOf(numbers, [...lids]);

    // 1. What WhatsApp has of the last day that is not stored becomes events (read just below).
    const added: string[] = [];
    for (const number of numbers) {
      try {
        added.push(...(await this.reconciler.reconcileNumber(number, now)));
      } catch {
        counts.failed += 1;
      }
    }
    // 2. The events that brought no message, read again.
    const lost = await this.lost.events(chats, now);
    for (const eventId of [...new Set([...added, ...lost])]) {
      counts.events += 1;
      try {
        if (await this.events.replay(eventId)) counts.messages += 1;
      } catch (error) {
        // An event of a form the gateway does not read is in «Ошибки» already; no press mends it.
        if (!(error instanceof TerminalJobError)) counts.failed += 1;
      }
    }
    // 3. The failed files, fetched again.
    counts.files += await this.#fetchFailed(conversationId, chats, counts, now);
    // 4. The profile (a courtesy: it never throws) — now for one conversation; for all of them only
    // where it is due, so «Обновить все» never asks WhatsApp about 50 profiles at once.
    await this.profiles.refresh(numbers, now, one);
  }

  /** Fetches the failed files of the conversation again; how many are stored now. */
  async #fetchFailed(
    conversationId: string,
    chats: readonly string[],
    counts: RefreshCounts,
    now: Date,
  ): Promise<number> {
    const failed = await withoutCustomerData('read the failed files', () =>
      this.db
        .select({ id: attachments.id, externalId: messages.externalId })
        .from(attachments)
        .innerJoin(messages, eq(messages.id, attachments.messageId))
        .where(
          and(
            eq(messages.conversationId, conversationId),
            or(
              and(
                eq(attachments.status, 'failed'),
                or(isNull(attachments.error), not(like(attachments.error, 'gone:%'))),
              ),
              and(
                eq(attachments.status, 'pending'),
                lt(attachments.createdAt, new Date(now.getTime() - REFRESH_PENDING_STALE_MS)),
              ),
            ),
          ),
        )
        .orderBy(desc(attachments.createdAt), attachments.id)
        .limit(REFRESH_FILES_MAX),
    );
    let stored = 0;
    for (const file of failed) {
      if (file.externalId === null) continue;
      const eventId = await this.lost.eventOf(chats, file.externalId);
      if (eventId === undefined) continue;
      const [waiting] = await withoutCustomerData('fetch a file again', () =>
        this.db
          .update(attachments)
          .set({ status: 'pending', error: null })
          .where(
            and(eq(attachments.id, file.id), inArray(attachments.status, ['failed', 'pending'])),
          )
          .returning({ id: attachments.id }),
      );
      if (waiting === undefined) continue;
      try {
        await this.media.fetch({ attachmentId: file.id, eventId }, true);
      } catch {
        counts.failed += 1;
      }
      const [after] = await this.db
        .select({ stored: sql<boolean>`${attachments.status} = 'stored'` })
        .from(attachments)
        .where(eq(attachments.id, file.id));
      if (after?.stored === true) stored += 1;
    }
    return stored;
  }
}
```

Замените содержимое `apps/api/src/queue/queues.ts` целиком на:

```ts
import type { Queue } from 'pg-boss';

/** Options of a queue as `createQueue`/`updateQueue` take them: everything but the name. */
export type QueueSettings = Omit<Queue, 'name'>;

/**
 * A job that fails after all its retries is copied here, with the name of the queue it came from
 * (`sourceName`) and the error (`sourceOutput`). The admin panel shows this queue (part 6) and a
 * fixed job can be sent back with `redrive`.
 */
export const DEAD_LETTER_QUEUE = 'dead-letter';
/**
 * How long a job stays in the dead-letter queue. Nothing ever works that queue, so its jobs stay
 * `created` and pg-boss deletes them once `retentionSeconds` has passed (default 14 days, too
 * short to notice a failure over a holiday). `deleteAfterSeconds` applies to completed jobs only.
 */
export const DEAD_LETTER_RETENTION_SECONDS = 365 * 24 * 60 * 60;
/** Removes expired sessions and old login attempts; scheduled by the worker. */
export const CLEANUP_QUEUE = 'cleanup.run';
/** Every 15 minutes, UTC: as often as the login window, so the attempts table stays small. */
export const CLEANUP_CRON = '*/15 * * * *';

/**
 * What every application queue gets unless it says otherwise: three retries with growing,
 * randomised delays (5–10 s, 10–20 s, 20–40 s), a job that runs longer than five minutes is taken
 * back and retried, and whatever still fails lands in the dead-letter queue.
 */
export const QUEUE_DEFAULTS = {
  retryLimit: 3,
  retryDelay: 5,
  retryBackoff: true,
  expireInSeconds: 300,
  deadLetter: DEAD_LETTER_QUEUE,
} as const satisfies QueueSettings;

/**
 * A queue and the shape of its job data. `TData` is never stored at runtime: it is what
 * `QueueService.enqueue` and the worker's handler agree on at compile time.
 */
export interface QueueDefinition<TData extends object = object> {
  name: string;
  options: QueueSettings;
  /**
   * The migration may delete the queue, with its jobs and schedules, and create it again when its
   * policy changed (ensureQueues): only for a queue whose jobs carry nothing that is lost with them.
   */
  recreateOnPolicyChange?: boolean;
  /** Phantom marker for `TData`; always undefined. */
  readonly data?: TData;
}

/** Declares a queue with the defaults, overridden by whatever `options` names. */
export function defineQueue<TData extends object>(
  name: string,
  options: QueueSettings,
): QueueDefinition<TData> {
  return { name, options: { ...QUEUE_DEFAULTS, ...options } };
}

/** The cleanup job carries no data. */
export const cleanupQueue = defineQueue<Record<string, never>>(CLEANUP_QUEUE, {});

/** Syncs one supplier's catalog (spec, section 10): daily and when an administrator asks. */
export const CATALOG_SYNC_QUEUE = 'catalog.sync';
/** Daily: puts a `catalog.sync` job in the queue for every enabled, configured supplier. */
export const CATALOG_SYNC_ALL_QUEUE = 'catalog.sync-all';
/**
 * 22:00 UTC: 04:00 in Bishkek, 01:00 in Moscow — the night of the managers and of the suppliers'
 * own load. Spec, section 5: once a day.
 */
export const CATALOG_SYNC_CRON = '0 22 * * *';
/**
 * The longest a sync may run before pg-boss takes it back and retries it. A sync is about
 * 1 + D + 3·R requests (D departure cities, R routes), two at a time; it stops at the first request
 * that runs out of time, so this bounds a slow but healthy sync. A large supplier — 10 departure
 * cities selling 40 countries each — makes 1 211 requests: 20–30 minutes at the usual 2–3 s, about
 * 70 minutes if each hotel directory takes 15 s and the rest 3 s. Three hours leave a margin of
 * 2.5; a dead worker does not hold the supplier that long, because the job's heartbeat
 * (CATALOG_SYNC_HEARTBEAT_SECONDS) gives it away sooner.
 */
export const CATALOG_SYNC_EXPIRE_SECONDS = 3 * 60 * 60;
/**
 * The worker running a sync confirms it every 30 s (half of this); a job not confirmed for a
 * minute — its worker killed, out of memory, cut off from the database — is failed by the
 * supervisor and retried, instead of holding the supplier's one place in the queue for hours.
 */
export const CATALOG_SYNC_HEARTBEAT_SECONDS = 60;

export interface CatalogSyncJob {
  supplierId: string;
}

/**
 * One job per supplier at a time: the policy `exclusive` with the supplier's id as the
 * `singletonKey` refuses a second job while one is queued, waiting for its retry or running (a
 * second request then gets `null` from `enqueue`), and syncs of different suppliers are
 * independent. Retries are for passing failures (a lasting one goes to the dead-letter queue at
 * once, see CatalogJobs): three, 5–10, 10–20 and 20–40 minutes apart, so a supplier down for a
 * while is not hammered.
 */
export const catalogSyncQueue = defineQueue<CatalogSyncJob>(CATALOG_SYNC_QUEUE, {
  policy: 'exclusive',
  expireInSeconds: CATALOG_SYNC_EXPIRE_SECONDS,
  heartbeatSeconds: CATALOG_SYNC_HEARTBEAT_SECONDS,
  retryDelay: 300,
});

/** The daily job carries no data; it only enqueues, so the defaults fit it. */
export const catalogSyncAllQueue = defineQueue<Record<string, never>>(CATALOG_SYNC_ALL_QUEUE, {});

/** Reads one stored channel event (`channel_events`) into the conversations (stage 3, part 2). */
export const WEBHOOK_PROCESS_QUEUE = 'webhook.process';
/** Sends one outgoing message through its channel. */
export const MESSAGE_SEND_QUEUE = 'message.send';
/** Copies the file of one attachment from the channel to our storage. */
export const MEDIA_FETCH_QUEUE = 'media.fetch';

/**
 * The data of the channel jobs: ids of our rows only. A job's data is stored by pg-boss and its keys
 * and ids are shown in «Ошибки» (stage 2, part 6): never a number, a chat, an id of the channel or
 * a text.
 */
export interface WebhookProcessJob {
  /** `channel_events.id`. */
  eventId: string;
}
export interface MessageSendJob {
  /** `messages.id` of an outgoing message. */
  messageId: string;
  /** The job left for the end of a lease: it never sends, it only fails a message left hanging. */
  guard?: boolean;
}
export interface MediaFetchJob {
  /** `attachments.id`. */
  attachmentId: string;
  /** `channel_events.id` of the event that brought the file: where the channel said it is. */
  eventId: string;
}

/**
 * An event is read once the web role stored it, a minute at most per attempt (no call outside the
 * database). Three retries, 5–10, 10–20 and 20–40 s apart (the defaults): an event whose message
 * is in a transaction of another event waits it out; one that keeps failing goes to «Ошибки».
 */
export const webhookProcessQueue = defineQueue<WebhookProcessJob>(WEBHOOK_PROCESS_QUEUE, {
  expireInSeconds: 60,
});

/**
 * Up to five retries (spec, section 8), 10–20 s to 160–320 s apart, then the message is `failed`
 * and the job is in «Ошибки». A minute at most per attempt: the calls to the channel have their
 * own, shorter timeout. A message has more than one job over its life — the send after the pause of
 * typing, a later one when the pace holds it back, a guard when the lease of a send ends — and two
 * of them may run at once: the lease (`messages.sending_until`, MessageSender) lets only one send.
 * An exclusive queue does not fit: it would refuse the job of a pause while the current one runs.
 */
export const messageSendQueue = defineQueue<MessageSendJob>(MESSAGE_SEND_QUEUE, {
  retryLimit: 5,
  retryDelay: 10,
  expireInSeconds: 60,
});

/**
 * One job per attachment at a time (the attachment's id is the `singletonKey`): a repeated event
 * does not fetch a file twice at once. The channel keeps a file for minutes only, so the retries
 * are the defaults' — 5 s to 40 s apart.
 */
export const mediaFetchQueue = defineQueue<MediaFetchJob>(MEDIA_FETCH_QUEUE, {
  policy: 'exclusive',
  expireInSeconds: 60,
});

/**
 * Learns from WAHA what the listed WhatsApp numbers need (stage 3, part 3): the LID of each, and
 * whether the owner's account talked to it before the platform was connected. Every ten minutes,
 * when the session starts working and when the allow-list changes. One runs and one waits at most
 * (`stately`, one key for the schedule and for the code): a change of the list while a run is under
 * way is learnt right after it, not ten minutes later (stage 3, part 5; it was `exclusive` in part
 * 3 — the migration creates the queue again). The job carries no data: it reads the list.
 */
export const WHATSAPP_CONTACTS_QUEUE = 'whatsapp.contacts';
export const WHATSAPP_CONTACTS_CRON = '*/10 * * * *';
/** The `singletonKey` of every job of the queue, scheduled or put in by the code. */
export const WHATSAPP_CONTACTS_KEY = 'whatsapp';
export const whatsappContactsQueue: QueueDefinition<Record<string, never>> = {
  ...defineQueue<Record<string, never>>(WHATSAPP_CONTACTS_QUEUE, {
    policy: 'stately',
    expireInSeconds: 60,
  }),
  recreateOnPolicyChange: true,
};

/**
 * The jobs of the watchdog and the reconcile of a channel (stage 3, part 5): one of each waits or
 * runs at a time (`exclusive`, this `singletonKey`). WhatsApp is the only channel; the jobs carry no
 * data.
 */
export const CHANNEL_JOB_KEY = 'whatsapp';

/**
 * `channel.watchdog` (spec, sections 8 and 10): once a minute, without retries — the next minute is
 * the retry. A run asks WAHA for 15 s at most.
 */
export const CHANNEL_WATCHDOG_QUEUE = 'channel.watchdog';
export const CHANNEL_WATCHDOG_CRON = '* * * * *';
export const channelWatchdogQueue = defineQueue<Record<string, never>>(CHANNEL_WATCHDOG_QUEUE, {
  policy: 'exclusive',
  retryLimit: 0,
  expireInSeconds: 60,
});

/**
 * `channel.reconcile` (spec, sections 8 and 10): the latest messages of the listed chats, every few
 * minutes (`watchdog.reconcileMinutes`: the watchdog asks for it) and once the session works again.
 * Retried with the defaults; a minute at most per attempt.
 */
export const CHANNEL_RECONCILE_QUEUE = 'channel.reconcile';
export const channelReconcileQueue = defineQueue<Record<string, never>>(CHANNEL_RECONCILE_QUEUE, {
  policy: 'exclusive',
  expireInSeconds: 60,
});

/**
 * `conversation.refresh` (stage 3, part 4c): «Обновить» of the «Диалоги» section — one
 * conversation (`conversationId`) or all the listed ones (no data). The stored events of its chats
 * that brought no message are read again, its chats are reconciled over the last day, its failed
 * files are fetched again and the customer's profile is asked about (ConversationRefresher). One
 * job per key at a time (`exclusive`: the conversation's id, or CONVERSATION_REFRESH_ALL_KEY); the
 * web role allows one per conversation every 30 s and one for all every 2 minutes, and answers a
 * second press with the job under way. No retry: the button is the retry. Its result (counts only)
 * is the job's output, read by the panel while the job is kept (a day).
 */
export const CONVERSATION_REFRESH_QUEUE = 'conversation.refresh';
/** The `singletonKey` of a refresh of all the conversations. */
export const CONVERSATION_REFRESH_ALL_KEY = 'all';
/**
 * The longest one refresh may run: up to 50 conversations, each ~8 s of reconcile, up to 5 × 15 s
 * of files and ~8 s of profile while WAHA hangs.
 */
export const CONVERSATION_REFRESH_EXPIRE_SECONDS = 30 * 60;
export interface ConversationRefreshJob {
  /** `conversations.id`; none — every conversation of the allow-list. */
  conversationId?: string;
}
export const conversationRefreshQueue = defineQueue<ConversationRefreshJob>(
  CONVERSATION_REFRESH_QUEUE,
  {
    policy: 'exclusive',
    retryLimit: 0,
    expireInSeconds: CONVERSATION_REFRESH_EXPIRE_SECONDS,
    deleteAfterSeconds: 24 * 60 * 60,
  },
);

/**
 * Every queue the application uses, created by the migration step (`dist/migrate.js`) so that
 * neither role depends on the other having started first. A new queue is added here and nowhere
 * else; the next deployment creates it.
 */
export const APP_QUEUES: readonly QueueDefinition[] = [
  // Failed jobs are kept for inspection, never retried on their own and never dead-lettered again.
  // It comes first: every other queue names it as its dead-letter queue (a foreign key).
  {
    name: DEAD_LETTER_QUEUE,
    options: { retryLimit: 0, retentionSeconds: DEAD_LETTER_RETENTION_SECONDS },
  },
  cleanupQueue,
  catalogSyncQueue,
  catalogSyncAllQueue,
  webhookProcessQueue,
  messageSendQueue,
  mediaFetchQueue,
  whatsappContactsQueue,
  channelWatchdogQueue,
  channelReconcileQueue,
  conversationRefreshQueue,
];

export interface ScheduleDefinition {
  queue: string;
  /** Cron expression, evaluated in UTC. */
  cron: string;
  /**
   * The `singletonKey` of every job the schedule creates: the same key as a job put in the queue
   * by the code, so the queue's policy counts both as one.
   */
  key?: string;
}

/**
 * Recurring jobs. The worker writes them into pg-boss's schedule table at start (an upsert, so
 * every worker may do it); pg-boss then creates a job per occurrence.
 */
export const APP_SCHEDULES: readonly ScheduleDefinition[] = [
  { queue: CLEANUP_QUEUE, cron: CLEANUP_CRON },
  { queue: CATALOG_SYNC_ALL_QUEUE, cron: CATALOG_SYNC_CRON },
  { queue: WHATSAPP_CONTACTS_QUEUE, cron: WHATSAPP_CONTACTS_CRON, key: WHATSAPP_CONTACTS_KEY },
  { queue: CHANNEL_WATCHDOG_QUEUE, cron: CHANNEL_WATCHDOG_CRON, key: CHANNEL_JOB_KEY },
];

export function queueByName(name: string): QueueDefinition | undefined {
  return APP_QUEUES.find((queue) => queue.name === name);
}
```

Замените содержимое `apps/api/src/queue/queue.module.ts` целиком на:

```ts
import {
  type DynamicModule,
  Global,
  Inject,
  Injectable,
  Module,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import type pg from 'pg';
import { fromDrizzle, type JobOptions, type PgBoss } from 'pg-boss';
import type { AppConfig } from '../config/config.js';
import { APP_CONFIG } from '../config/config.module.js';
import type { Tx } from '../db/client.js';
import { DATABASE_POOL } from '../db/database.module.js';
import { createBoss, type QueueRole } from './pg-boss.js';
import type { QueueDefinition } from './queues.js';

/** The pg-boss instance of this process. Application code goes through `QueueService`. */
export const QUEUE = Symbol('QUEUE');
export const QUEUE_ROLE = Symbol('QUEUE_ROLE');
/**
 * How long shutdown waits for the jobs this process is running. Below the container's stop
 * grace period (20 s, part 7): a job that outlives this is released and retried elsewhere.
 */
export const QUEUE_STOP_TIMEOUT_MS = 15_000;
/** Log context of the queue's own lines; the module class is declared further down. */
const QUEUE_LOG_CONTEXT = 'QueueModule';

/** A job not finished yet: waiting for a worker, running, or waiting for its next attempt. */
export interface PendingJob {
  id: string;
  state: 'created' | 'active' | 'retry';
  /** When it was put in the queue. */
  createdOn: Date;
  /** With `retry`: when the next attempt may start. */
  startAfter: Date;
}

const PENDING_STATES: readonly string[] = ['created', 'active', 'retry'];
const isPending = (state: string): state is PendingJob['state'] => PENDING_STATES.includes(state);

/** A job as pg-boss keeps it, finished or not: what its result is read from. */
export interface KeptJob {
  id: string;
  state: 'created' | 'active' | 'retry' | 'completed' | 'cancelled' | 'failed';
  createdOn: Date;
  /** What the handler gave back (JobHandler) once completed; the error once failed; else null. */
  output: object | null;
}

const keptOf = (job: {
  id: string;
  state: KeptJob['state'];
  createdOn: Date;
  output: object | null | undefined;
}): KeptJob => ({
  id: job.id,
  state: job.state,
  createdOn: job.createdOn,
  output: job.output ?? null,
});

export interface EnqueueOptions extends JobOptions {
  /**
   * The transaction the job belongs to: it is committed or rolled back together with whatever
   * else that transaction writes. Without it the job is sent on its own.
   */
  tx?: Tx;
}

/**
 * Puts jobs in queues. Executing them is the worker role's business (`JobRunner`).
 *
 * The first job a process sends to a queue makes pg-boss read that queue's settings on a second
 * pool connection; with `tx` the transaction holds one connection meanwhile. Harmless with the
 * pool limits of this project, but a pool saturated by such transactions would wait for itself.
 */
@Injectable()
export class QueueService {
  constructor(@Inject(QUEUE) private readonly boss: PgBoss) {}

  /**
   * Returns the job id, or null when the queue's policy suppressed the job (a singleton that
   * already exists). Throws when the queue does not exist: queues are created by the migrate
   * step, never on the fly.
   */
  async enqueue<TData extends object>(
    queue: QueueDefinition<TData>,
    data: TData,
    options: EnqueueOptions = {},
  ): Promise<string | null> {
    const { tx, ...jobOptions } = options;
    return this.boss.send(queue.name, data, {
      ...jobOptions,
      ...(tx === undefined ? {} : { db: fromDrizzle(tx, sql) }),
    });
  }

  /**
   * The unfinished job of `queue` with this `singletonKey`, the oldest when there are several;
   * undefined when there is none. Reads every job of the key that pg-boss still keeps (finished
   * ones until their retention ends): a handful for a key such as a supplier's id.
   */
  async findPending(queue: QueueDefinition, key: string): Promise<PendingJob | undefined> {
    const jobs = await this.boss.findJobs(queue.name, { key });
    const oldestFirst = jobs.sort(
      (one, other) => one.createdOn.getTime() - other.createdOn.getTime(),
    );
    for (const job of oldestFirst) {
      if (!isPending(job.state)) continue;
      return { id: job.id, state: job.state, createdOn: job.createdOn, startAfter: job.startAfter };
    }
    return undefined;
  }

  /** The job of `queue` with this id, as long as pg-boss keeps it. */
  async findJob(queue: QueueDefinition, id: string): Promise<KeptJob | undefined> {
    const [job] = await this.boss.findJobs(queue.name, { id });
    return job === undefined ? undefined : keptOf(job);
  }

  /**
   * The newest job of `queue` with this `singletonKey` that pg-boss still keeps, finished or not;
   * undefined when there is none. Reads every job of the key it keeps: a handful.
   */
  async findLatest(queue: QueueDefinition, key: string): Promise<KeptJob | undefined> {
    const jobs = await this.boss.findJobs(queue.name, { key });
    const newest = jobs.sort((one, other) => other.createdOn.getTime() - one.createdOn.getTime());
    return newest[0] === undefined ? undefined : keptOf(newest[0]);
  }
}

/**
 * The worker starts the boss with the application (maintenance, schedules, and later the jobs)
 * and stops it before the pool closes. The order is not set by the dependency on `DATABASE_POOL`:
 * NestJS gives every global module the same distance, so `DatabaseModule` and `QueueModule`
 * bootstrap in the order they are listed in the root module's `imports` and shut down in reverse.
 * `QueueModule` is listed after `DatabaseModule`, so this hook runs before `DatabaseLifecycle`'s.
 *
 * The web role never starts it: `send` needs only the database, and a started boss would make
 * the web process fail to boot while the database is down — which part 2 promised it never does
 * (the pool connects lazily, readiness answers 503).
 */
@Injectable()
export class QueueLifecycle implements OnApplicationBootstrap, OnApplicationShutdown {
  constructor(
    @Inject(QUEUE) private readonly boss: PgBoss,
    @Inject(QUEUE_ROLE) private readonly role: QueueRole,
    @InjectPinoLogger(QUEUE_LOG_CONTEXT) private readonly logger: PinoLogger,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    if (this.role !== 'worker') {
      this.logger.info({ role: this.role }, 'queue ready');
      return;
    }
    // pg-boss reports failures of its own background work (maintenance, schedules) as events;
    // without a listener an 'error' event ends the process.
    this.boss.on('error', (error) => {
      this.logger.error({ err: error }, 'queue error');
    });
    this.boss.on('warning', (warning) => {
      this.logger.warn({ warning: warning.message }, 'queue warning');
    });
    await this.boss.start();
    this.logger.info({ role: this.role }, 'queue started');
  }

  async onApplicationShutdown(): Promise<void> {
    if (this.role !== 'worker') return;
    const started = performance.now();
    // graceful: lets the jobs in flight finish, up to the timeout. close: false — the pool is
    // the application's, DatabaseLifecycle closes it.
    await this.boss.stop({ graceful: true, timeout: QUEUE_STOP_TIMEOUT_MS, close: false });
    this.logger.info({ ms: Math.round(performance.now() - started) }, 'queue stopped');
  }
}

/** One pg-boss instance per process on the application pool, shared by every module. */
@Global()
@Module({})
export class QueueModule {
  static forRoot(role: QueueRole): DynamicModule {
    return {
      module: QueueModule,
      providers: [
        { provide: QUEUE_ROLE, useValue: role },
        {
          provide: QUEUE,
          inject: [DATABASE_POOL, APP_CONFIG],
          useFactory: (pool: pg.Pool, config: AppConfig): PgBoss =>
            createBoss({ pool, role, releaseCheck: config.AMIN_RELEASE_CHECK }),
        },
        QueueService,
        QueueLifecycle,
      ],
      exports: [QUEUE, QueueService],
    };
  }
}
```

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

/** The handlers this worker process runs: the application's, plus a test's own. */
export const JOB_HANDLERS = Symbol('JOB_HANDLERS');
export const JOB_RUNNER_OPTIONS = Symbol('JOB_RUNNER_OPTIONS');

/**
 * What `work()` gets. The literal `true`s give the handler `JobWithMetadata` and make it answer one
 * `JobResult` per job, which is how a job goes to the dead-letter queue without its retries.
 */
interface JobRunnerWorkOptions {
  pollingIntervalSeconds: number;
  localConcurrency: number;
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
      await this.boss.work<object, void, JobRunnerWorkOptions>(
        handler.queue.name,
        {
          pollingIntervalSeconds: this.options.queuePollSeconds,
          localConcurrency: 1,
          // The job's own retry limit (copied when it was sent), not the registry's current one.
          includeMetadata: true,
          perJobResults: true,
        },
        async (jobs: JobWithMetadata[]) => {
          const results: JobResult[] = [];
          for (const job of jobs) results.push(await this.run(handler, job));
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
   * Runs one job and says how it ended: completed, or (TerminalJobError) dead-lettered at once.
   * Any other error is thrown on, and pg-boss fails the attempt and retries it while it can.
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
      throw error;
    }
  }
}
```

Замените содержимое `apps/api/src/channels/channels-worker.module.ts` целиком на:

```ts
import { type DynamicModule, Module } from '@nestjs/common';
import type { AppConfig } from '../config/config.js';
import { APP_CONFIG } from '../config/config.module.js';
import { ConversationsModule } from '../conversations/conversations.module.js';
import { FILE_STORAGE, type FileStorage } from '../files/file-storage.js';
import { LocalFileStorage } from '../files/local-file-storage.js';
import { QueueService } from '../queue/queue.module.js';
import { SettingsService } from '../settings/settings.service.js';
import { ChannelEventProcessor } from './channel-event-processor.js';
import { CHANNEL_GATEWAYS, type ChannelGateway } from './channel-gateway.js';
import { ChannelWatch } from './channel-watch.js';
import { MediaFetcher } from './media-fetcher.js';
import { MessageSender, PACE_OF_SENDING } from './message-sender.js';
import { OutgoingMessages } from './outgoing-messages.js';
import { paceOfSettings } from './send-pace.js';
import { ConversationRefresher } from './whatsapp/conversation-refresh.js';
import { LostMessages } from './whatsapp/lost-messages.js';
import type { WahaClient } from './whatsapp/waha-client.js';
import { WahaEventReader } from './whatsapp/waha-events.js';
import { WahaGateway } from './whatsapp/waha-gateway.js';
import { WAHA_CLIENT, wahaClientProvider } from './whatsapp/waha.providers.js';
import { WhatsAppContacts } from './whatsapp/whatsapp-contacts.js';
import { WhatsAppContactsSync } from './whatsapp/whatsapp-contacts-sync.js';
import { WhatsAppProfiles } from './whatsapp/whatsapp-profiles.js';
import { WhatsAppReconciler } from './whatsapp/whatsapp-reconcile.js';
import { WhatsAppWatchdog } from './whatsapp/whatsapp-watchdog.js';

/**
 * The channels in the worker: the jobs `webhook.process`, `media.fetch`, `message.send`,
 * `whatsapp.contacts`, `channel.watchdog`, `channel.reconcile` and `conversation.refresh` (stage 3,
 * part 4c), and OutgoingMessages for the replies of the AI (stage 4). The gateways are
 * WhatsApp's through WAHA when WAHA is configured (WAHA_URL, WAHA_API_KEY), none otherwise;
 * `gateways` replaces them (the integration tests pass their own channel). The file storage is the
 * directory of `MEDIA_DIR`, or none.
 */
@Module({})
export class ChannelsWorkerModule {
  static forRoot(gateways?: readonly ChannelGateway[]): DynamicModule {
    return {
      module: ChannelsWorkerModule,
      imports: [ConversationsModule],
      providers: [
        wahaClientProvider,
        WhatsAppContacts,
        WahaEventReader,
        {
          provide: CHANNEL_GATEWAYS,
          inject: [WAHA_CLIENT, WahaEventReader, WhatsAppContacts, QueueService],
          useFactory: (
            client: WahaClient | null,
            events: WahaEventReader,
            contacts: WhatsAppContacts,
            queue: QueueService,
          ): readonly ChannelGateway[] =>
            gateways ?? (client === null ? [] : [new WahaGateway(client, events, contacts, queue)]),
        },
        {
          provide: FILE_STORAGE,
          inject: [APP_CONFIG],
          useFactory: (config: AppConfig): FileStorage | null =>
            config.MEDIA_DIR === undefined ? null : new LocalFileStorage(config.MEDIA_DIR),
        },
        {
          // The settings of the «WhatsApp» group, read for each message (stage 3, part 6).
          provide: PACE_OF_SENDING,
          inject: [SettingsService],
          useFactory: (settings: SettingsService) => paceOfSettings(settings),
        },
        ChannelEventProcessor,
        MediaFetcher,
        MessageSender,
        OutgoingMessages,
        WhatsAppProfiles,
        WhatsAppContactsSync,
        ChannelWatch,
        WhatsAppWatchdog,
        WhatsAppReconciler,
        LostMessages,
        ConversationRefresher,
      ],
      exports: [
        ChannelEventProcessor,
        MediaFetcher,
        MessageSender,
        OutgoingMessages,
        WhatsAppContactsSync,
        WhatsAppWatchdog,
        WhatsAppReconciler,
        ConversationRefresher,
        FILE_STORAGE,
      ],
    };
  }
}
```

Замените содержимое `apps/api/src/worker/worker.module.ts` целиком на:

```ts
import { type DynamicModule, Module } from '@nestjs/common';
import type { DestinationStream } from 'pino';
import { CatalogJobs } from '../catalog/catalog-jobs.js';
import { CatalogModule } from '../catalog/catalog.module.js';
import { ChannelEventProcessor } from '../channels/channel-event-processor.js';
import type { ChannelGateway } from '../channels/channel-gateway.js';
import { ChannelsWorkerModule } from '../channels/channels-worker.module.js';
import { MediaFetcher } from '../channels/media-fetcher.js';
import { MessageSender } from '../channels/message-sender.js';
import { ConversationRefresher } from '../channels/whatsapp/conversation-refresh.js';
import { WhatsAppContactsSync } from '../channels/whatsapp/whatsapp-contacts-sync.js';
import { WhatsAppReconciler } from '../channels/whatsapp/whatsapp-reconcile.js';
import { WhatsAppWatchdog } from '../channels/whatsapp/whatsapp-watchdog.js';
import type { AppConfig } from '../config/config.js';
import { ConfigModule } from '../config/config.module.js';
import { ConversationsModule } from '../conversations/conversations.module.js';
import { DatabaseModule } from '../db/database.module.js';
import { loggerModule } from '../logging/logger.js';
import { QUEUE_POLL_SECONDS } from '../queue/pg-boss.js';
import { QueueModule } from '../queue/queue.module.js';
import {
  catalogSyncAllQueue,
  catalogSyncQueue,
  channelReconcileQueue,
  channelWatchdogQueue,
  cleanupQueue,
  conversationRefreshQueue,
  mediaFetchQueue,
  messageSendQueue,
  webhookProcessQueue,
  whatsappContactsQueue,
} from '../queue/queues.js';
import { SettingsModule } from '../settings/settings.module.js';
import { SuppliersModule } from '../suppliers/suppliers.module.js';
import { CleanupService } from './cleanup.service.js';
import { HeartbeatService } from './heartbeat.service.js';
import {
  isLastAttempt,
  JOB_HANDLERS,
  JOB_RUNNER_OPTIONS,
  type JobHandler,
  jobHandler,
  JobRunner,
} from './job-runner.js';

export interface WorkerModuleOptions {
  /** Where log lines are written. Omit for stdout; integration tests pass an in-memory stream. */
  logDestination?: DestinationStream;
  /** Handlers a test adds to the application's own. */
  extraJobHandlers?: readonly JobHandler[];
  /** Between polls of an idle queue, in seconds; tests shorten it. */
  queuePollSeconds?: number;
  /** The channels' gateways instead of WAHA's (none while it is not configured): tests' own. */
  channelGateways?: readonly ChannelGateway[];
}

/** The services behind the channels' jobs. */
interface ChannelWork {
  events: ChannelEventProcessor;
  media: MediaFetcher;
  sender: MessageSender;
  contacts: WhatsAppContactsSync;
  watchdog: WhatsAppWatchdog;
  reconcile: WhatsAppReconciler;
  refresher: ConversationRefresher;
}

/** The handlers every worker runs. Later parts add theirs here. */
function appJobHandlers(
  cleanup: CleanupService,
  catalog: CatalogJobs,
  channels: ChannelWork,
): JobHandler[] {
  return [
    jobHandler(cleanupQueue, async () => {
      await cleanup.run();
    }),
    jobHandler(catalogSyncQueue, (job) => catalog.runSync(job)),
    jobHandler(catalogSyncAllQueue, async () => {
      await catalog.requestAll();
    }),
    jobHandler(webhookProcessQueue, (job) =>
      channels.events.process(job.data.eventId, isLastAttempt(job)),
    ),
    jobHandler(mediaFetchQueue, (job) => channels.media.fetch(job.data, isLastAttempt(job))),
    jobHandler(messageSendQueue, (job) =>
      channels.sender.send(job.data.messageId, isLastAttempt(job), job.data.guard === true),
    ),
    jobHandler(whatsappContactsQueue, () => channels.contacts.run()),
    jobHandler(channelWatchdogQueue, () => channels.watchdog.run()),
    jobHandler(channelReconcileQueue, () => channels.reconcile.run()),
    // Its counts are the job's output: the panel reads them (stage 3, part 4c).
    jobHandler(conversationRefreshQueue, (job) =>
      channels.refresher.refresh(job.data, new Date(), job.signal),
    ),
  ];
}

/** Root module of the worker role: background jobs. No controllers, no HTTP. */
@Module({})
export class WorkerModule {
  static forRoot(config: AppConfig, options: WorkerModuleOptions = {}): DynamicModule {
    return {
      module: WorkerModule,
      imports: [
        ConfigModule.forRoot(config),
        loggerModule(config, options.logDestination),
        // QueueModule must stay after DatabaseModule, so it shuts down before the pool closes.
        DatabaseModule.forRoot('amin-worker'),
        QueueModule.forRoot('worker'),
        SettingsModule,
        SuppliersModule,
        CatalogModule,
        ConversationsModule,
        ChannelsWorkerModule.forRoot(options.channelGateways),
      ],
      providers: [
        HeartbeatService,
        CleanupService,
        {
          provide: JOB_HANDLERS,
          inject: [
            CleanupService,
            CatalogJobs,
            ChannelEventProcessor,
            MediaFetcher,
            MessageSender,
            WhatsAppContactsSync,
            WhatsAppWatchdog,
            WhatsAppReconciler,
            ConversationRefresher,
          ],
          useFactory: (
            cleanup: CleanupService,
            catalog: CatalogJobs,
            events: ChannelEventProcessor,
            media: MediaFetcher,
            sender: MessageSender,
            contacts: WhatsAppContactsSync,
            watchdog: WhatsAppWatchdog,
            reconcile: WhatsAppReconciler,
            refresher: ConversationRefresher,
          ): JobHandler[] => [
            ...appJobHandlers(cleanup, catalog, {
              events,
              media,
              sender,
              contacts,
              watchdog,
              reconcile,
              refresher,
            }),
            ...(options.extraJobHandlers ?? []),
          ],
        },
        {
          provide: JOB_RUNNER_OPTIONS,
          useValue: { queuePollSeconds: options.queuePollSeconds ?? QUEUE_POLL_SECONDS },
        },
        JobRunner,
      ],
    };
  }
}
```

Замените содержимое `apps/api/src/channels/media-fetcher.ts` целиком на (отличие от прежнего: `GONE_PREFIX` и ошибка «навсегда» с ним):

```ts
import { Inject, Injectable } from '@nestjs/common';
import { and, eq, sql } from 'drizzle-orm';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import { ContactAllowList } from '../conversations/contact-allow-list.js';
import { MESSAGE_ERROR_MAX_LENGTH } from '../conversations/message-changes.js';
import type { Db } from '../db/client.js';
import { InjectDb } from '../db/database.module.js';
import {
  attachments,
  channelEvents,
  conversations,
  customerIdentities,
  messages,
} from '../db/schema.js';
import { FILE_STORAGE, type FileStorage, FileTooLargeError } from '../files/file-storage.js';
import type { MediaFetchJob } from '../queue/queues.js';
import { TerminalJobError } from '../queue/terminal-job-error.js';
import {
  CHANNEL_GATEWAYS,
  ChannelCallError,
  type ChannelGateway,
  MediaUnavailableError,
} from './channel-gateway.js';

/** The largest file kept: 25 MiB (a photo, a voice message, a short video, a document). */
export const MEDIA_MAX_BYTES = 25 * 1024 * 1024;
/**
 * The longest one attempt takes to fetch and store a file: within the worker's 20 s to stop
 * (stage 2, part 5), so a stop never cuts a file in half; a slower one is tried again.
 */
export const MEDIA_FETCH_TIMEOUT_MS = 15_000;

/** Begins the error of an attachment that failed for good: the file is gone or too large. */
export const GONE_PREFIX = 'gone:';

/**
 * `media.fetch` (spec, section 8): copies the file of one attachment from the channel to our
 * storage, at once — the channel keeps it for minutes. The key names the channel, the month and
 * the attachment's id, nothing of the customer. A file is fetched only while its contact is on the
 * allow-list; an attachment that is stored or failed is left alone, so a repeated job changes
 * nothing.
 *
 * A file the channel no longer has, or one over MEDIA_MAX_BYTES, fails the attachment for good
 * (the manager sees it); any other failure is retried, and the last attempt fails the attachment
 * too. Without a file storage the attachment fails and the job goes to «Ошибки». The reasons are
 * about the channel or the file — never the customer's.
 */
@Injectable()
export class MediaFetcher {
  readonly #gateways: ReadonlyMap<string, ChannelGateway>;
  /** How long one attempt may take. A test shortens it. */
  timeoutMs = MEDIA_FETCH_TIMEOUT_MS;

  constructor(
    @InjectDb() private readonly db: Db,
    @Inject(CHANNEL_GATEWAYS) gateways: readonly ChannelGateway[],
    @Inject(FILE_STORAGE) private readonly storage: FileStorage | null,
    private readonly allowList: ContactAllowList,
    @InjectPinoLogger(MediaFetcher.name) private readonly logger: PinoLogger,
  ) {
    this.#gateways = new Map(gateways.map((gateway) => [gateway.channel, gateway]));
  }

  /** `lastAttempt`: no retry follows a failure of this one. */
  async fetch(job: MediaFetchJob, lastAttempt: boolean): Promise<void> {
    const { attachmentId, eventId } = job;
    const [file] = await this.db
      .select({
        status: attachments.status,
        position: attachments.position,
        createdAt: attachments.createdAt,
        channel: messages.channel,
        customerId: conversations.customerId,
      })
      .from(attachments)
      .innerJoin(messages, eq(messages.id, attachments.messageId))
      .innerJoin(conversations, eq(conversations.id, messages.conversationId))
      .where(eq(attachments.id, attachmentId));
    if (file === undefined) {
      this.logger.warn({ attachmentId }, 'file skipped: no such attachment');
      return;
    }
    if (file.status !== 'pending') return;
    const identities = await this.db
      .select({ kind: customerIdentities.kind, externalId: customerIdentities.externalId })
      .from(customerIdentities)
      .where(
        and(
          eq(customerIdentities.customerId, file.customerId),
          eq(customerIdentities.channel, file.channel),
        ),
      );
    if (!(await this.allowList.admits(file.channel, identities))) {
      await this.#fail(attachmentId, 'the contact is not on the allow-list');
      return;
    }
    if (this.storage === null) {
      await this.#fail(attachmentId, 'no file storage is configured');
      throw new TerminalJobError(new Error('no file storage is configured (MEDIA_DIR)'));
    }
    const gateway = this.#gateways.get(file.channel);
    if (gateway === undefined) {
      throw new TerminalJobError(new Error(`the channel ${file.channel} has no gateway`));
    }
    const [event] = await this.db
      .select({ id: channelEvents.id, event: channelEvents.event, payload: channelEvents.payload })
      .from(channelEvents)
      .where(eq(channelEvents.id, eventId));
    if (event === undefined) {
      await this.#fail(attachmentId, 'the event of the file is no longer stored');
      return;
    }
    const month = file.createdAt.toISOString().slice(0, 7).replace('-', '/');
    const key = `${file.channel}/${month}/${attachmentId}`;
    let size: number;
    let mimeType: string | undefined;
    try {
      const signal = AbortSignal.timeout(this.timeoutMs);
      const download = await gateway.fetchMedia(event, file.position, signal);
      ({ size } = await this.storage.put(key, download.stream, {
        maxBytes: MEDIA_MAX_BYTES,
        signal,
      }));
      mimeType = download.mimeType;
    } catch (error) {
      if (error instanceof MediaUnavailableError || error instanceof FileTooLargeError) {
        // `gone:` marks a failure no retry mends (the refresh of the conversations leaves it alone).
        await this.#fail(attachmentId, `${GONE_PREFIX} ${error.message}`);
        return;
      }
      if (lastAttempt) await this.#fail(attachmentId, 'the file could not be fetched');
      // The error of the channel's library may repeat the address of the file, which names the chat.
      throw new ChannelCallError('fetch the file', error);
    }
    // Outside the try: a database failure is not a failure to fetch. The file is on disk now, and
    // is removed unless a row took it (the attachment may have been failed meanwhile).
    let taken = false;
    try {
      const rows = await this.db
        .update(attachments)
        .set({
          status: 'stored',
          storageKey: key,
          size,
          mimeType: sql`coalesce(${attachments.mimeType}, ${mimeType ?? null})`,
          error: null,
        })
        .where(and(eq(attachments.id, attachmentId), eq(attachments.status, 'pending')))
        .returning({ id: attachments.id });
      taken = rows.length > 0;
    } finally {
      if (!taken) await this.storage.remove(key).catch(() => undefined);
    }
    if (!taken) {
      this.logger.warn({ attachmentId }, 'file dropped: the attachment is no longer waiting');
      return;
    }
    this.logger.info({ attachmentId, size }, 'file stored');
  }

  async #fail(attachmentId: string, reason: string): Promise<void> {
    await this.db
      .update(attachments)
      .set({ status: 'failed', error: reason.slice(0, MESSAGE_ERROR_MAX_LENGTH) })
      .where(and(eq(attachments.id, attachmentId), eq(attachments.status, 'pending')));
    this.logger.warn({ attachmentId, reason }, 'file not stored');
  }
}
```

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `pnpm vitest run apps/api/test/conversation-refresh.int-spec.ts apps/api/test/worker-queue.int-spec.ts apps/api/test/queue-schema.int-spec.ts apps/api/test/media-fetcher.int-spec.ts`

Expected: PASS. `Test Files  4 passed (4)` и `Tests  34 passed (34)`.

- [ ] **Step 5: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Test Files  190 passed (190)` и `Tests  2364 passed (2364)`.

- [ ] **Step 6: Коммит**

```bash
git add apps/api/src/channels/media-fetcher.ts apps/api/test/media-fetcher.int-spec.ts apps/api/src/channels/whatsapp/conversation-refresh.ts apps/api/src/queue/queues.ts apps/api/src/queue/queue.module.ts apps/api/src/worker/job-runner.ts apps/api/src/channels/channels-worker.module.ts apps/api/src/worker/worker.module.ts apps/api/test/conversation-refresh.int-spec.ts apps/api/test/worker-queue.int-spec.ts
git commit -m "feat(channels): the job conversation.refresh, its counts kept as the job's output" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Run: `git status --short`

Expected: пустой вывод.


### Task 4: API обновления

`POST /api/conversations/:id/refresh` — обновить диалог; `POST /api/conversations/refresh` — все диалоги; оба отвечают 202 `{ refreshId }`. `GET /api/conversations/refresh/:refreshId` — `{ state: 'running' | 'done' | 'failed', result }` (`result` — числа, когда `done`). Доступ — любой вошедший менеджер, как у остальных «Диалогов». Диалог — только с номером из списка (иначе 409 `CONVERSATION_NOT_LISTED`, как у ответа); без WAHA — 409 `CONVERSATION_CHANNEL_NOT_CONFIGURED` (общая проверка теперь в `#whatsAppConfigured`, ей пользуется и ответ). Частота — в `ConversationRefreshes`: последняя задача ключа (идущая — или созданная меньше 30 с назад для диалога, 2 минут для всех) возвращается повторному нажатию; гонку двух нажатий решает очередь (`exclusive`), второе получает задачу первого. `conversations-api.int-spec.ts` запускается вместе: ответ после переноса проверки не меняется.

**Files:**
- Create: `packages/contracts/src/conversation-refresh.ts`, `apps/api/src/conversations/conversation-refreshes.ts`
- Modify: `packages/contracts/src/index.ts` (весь файл), `apps/api/src/conversations/conversations.controller.ts` (весь файл: три маршрута, `#whatsAppConfigured`), `apps/api/src/conversations/conversations-admin.module.ts` (весь файл)
- Test: `packages/contracts/src/conversation-refresh.spec.ts` (новый), `apps/api/test/conversation-refresh-api.int-spec.ts` (новый)

**Interfaces:**
- Consumes: `conversationRefreshQueue`, `CONVERSATION_REFRESH_ALL_KEY`, `QueueService.enqueue`, `findJob`, `findLatest` (задача 3); `ConversationsReader.get` (`listed`).
- Produces: `RefreshResponseSchema { refreshId }`, `RefreshResultSchema`, `RefreshStatusSchema`, `REFRESH_STATES`, `REFRESH_ONE_EVERY_SECONDS = 30`, `REFRESH_ALL_EVERY_SECONDS = 120`; `ConversationRefreshes.start(conversationId?) → string`, `status(refreshId) → RefreshStatus | undefined`.

- [ ] **Step 1: Написать падающие тесты**

Создайте `packages/contracts/src/conversation-refresh.spec.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { RefreshResponseSchema, RefreshStatusSchema } from './conversation-refresh.js';

const ID = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f01';

describe('the refresh of the conversations', () => {
  it('names the refresh under way', () => {
    expect(RefreshResponseSchema.parse({ refreshId: ID })).toEqual({ refreshId: ID });
    expect(RefreshResponseSchema.safeParse({ refreshId: 'job-1' }).success).toBe(false);
  });

  it('says how it went in counts only', () => {
    const result = { conversations: 1, events: 6, messages: 6, files: 4, failed: 0 };

    expect(RefreshStatusSchema.parse({ state: 'done', result })).toEqual({ state: 'done', result });
    expect(RefreshStatusSchema.parse({ state: 'running', result: null })).toEqual({
      state: 'running',
      result: null,
    });
    expect(
      RefreshStatusSchema.safeParse({ state: 'done', result: { ...result, messages: -1 } }).success,
    ).toBe(false);
    expect(RefreshStatusSchema.safeParse({ state: 'queued', result: null }).success).toBe(false);
  });
});
```

Создайте `apps/api/test/conversation-refresh-api.int-spec.ts`:

```ts
import { randomUUID } from 'node:crypto';
import { RefreshResponseSchema, RefreshStatusSchema } from '@amin/contracts';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { eq, inArray, sql } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { Db } from '../src/db/client.js';
import { DATABASE } from '../src/db/database.module.js';
import { conversations, customerIdentities, customers, settings } from '../src/db/schema.js';
import { signIn, type SignedInManager } from './support/auth.js';
import { createTestApp } from './support/create-test-app.js';
import { FakeWahaServer } from './support/fake-waha-server.js';

const API_KEY = 'test-waha-api-key-0123456789abcdef01234';
/** A number of this file: tests of other files never list it. */
const numberOf = () => `9967${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`;

/** «Обновить» of the «Диалоги» section (stage 3, part 4c): the API of the web role. */
describe('the refresh of the conversations', () => {
  const waha = new FakeWahaServer();
  let app: NestFastifyApplication;
  let db: Db;
  let manager: SignedInManager;
  const created: string[] = [];

  const post = (url: string, as: SignedInManager | null = manager) =>
    app.inject({
      method: 'POST',
      url,
      headers: as === null ? {} : { cookie: as.cookie },
    });
  const get = (url: string) =>
    app.inject({ method: 'GET', url, headers: { cookie: manager.cookie } });
  /** A conversation of a customer whose number is (or is not) on the list. */
  const conversationOf = async (listed: boolean) => {
    const phone = numberOf();
    if (listed) {
      await db
        .insert(settings)
        .values({ key: 'whatsapp.allowedNumbers', value: [phone] })
        .onConflictDoUpdate({ target: settings.key, set: { value: [phone] } });
    }
    const [customer] = await db.insert(customers).values({ phone }).returning();
    created.push(customer!.id);
    await db
      .insert(customerIdentities)
      .values({ customerId: customer!.id, channel: 'whatsapp', kind: 'phone', externalId: phone });
    const [conversation] = await db
      .insert(conversations)
      .values({ customerId: customer!.id, channel: 'whatsapp', mode: 'ai' })
      .returning();
    return conversation!.id;
  };
  /** What the worker would make of the job: done, with counts, `secondsAgo` after it was made. */
  const finish = async (refreshId: string, secondsAgo = 0) => {
    await db.execute(sql`UPDATE pgboss.job SET state = 'completed', completed_on = now(),
      created_on = now() - make_interval(secs => ${secondsAgo}),
      output = ${JSON.stringify({ conversations: 1, events: 6, messages: 6, files: 4, failed: 0 })}::jsonb
      WHERE name = 'conversation.refresh' AND id = ${refreshId}`);
  };

  beforeAll(async () => {
    const base = await waha.start();
    app = await createTestApp({ env: { WAHA_URL: base, WAHA_API_KEY: API_KEY } });
    db = app.get<Db>(DATABASE);
    manager = await signIn(app, { role: 'manager' });
  });

  afterEach(async () => {
    await db.execute(sql`DELETE FROM pgboss.job WHERE name = 'conversation.refresh'`);
    if (created.length > 0) {
      await db.delete(conversations).where(inArray(conversations.customerId, created));
      await db.delete(customers).where(inArray(customers.id, created));
      created.length = 0;
    }
    await db.delete(settings).where(eq(settings.key, 'whatsapp.allowedNumbers'));
  });

  afterAll(async () => {
    await app.close();
    await waha.stop();
  });

  it('starts the refresh of a conversation in the background, and answers a second press with it', async () => {
    const id = await conversationOf(true);

    const first = await post(`/api/conversations/${id}/refresh`);
    expect(first.statusCode).toBe(202);
    const { refreshId } = RefreshResponseSchema.parse(first.json());
    const { rows } = await db.execute<{ data: unknown; key: string }>(
      sql`SELECT data, singleton_key AS key FROM pgboss.job WHERE id = ${refreshId}`,
    );
    expect(rows).toEqual([{ data: { conversationId: id }, key: id }]);
    expect(
      RefreshStatusSchema.parse((await get(`/api/conversations/refresh/${refreshId}`)).json()),
    ).toEqual({ state: 'running', result: null });

    const second = await post(`/api/conversations/${id}/refresh`);
    expect(second.json()).toEqual({ refreshId });

    // Done within the 30 s: the same refresh, with its counts.
    await finish(refreshId);
    expect((await post(`/api/conversations/${id}/refresh`)).json()).toEqual({ refreshId });
    expect((await get(`/api/conversations/refresh/${refreshId}`)).json()).toEqual({
      state: 'done',
      result: { conversations: 1, events: 6, messages: 6, files: 4, failed: 0 },
    });
  });

  it('starts a new refresh of a conversation once 30 s have passed since the last', async () => {
    const id = await conversationOf(true);
    const { refreshId } = RefreshResponseSchema.parse(
      (await post(`/api/conversations/${id}/refresh`)).json(),
    );
    await finish(refreshId, 31);

    const again = RefreshResponseSchema.parse(
      (await post(`/api/conversations/${id}/refresh`)).json(),
    );

    expect(again.refreshId).not.toBe(refreshId);
  });

  it('refreshes all the conversations at most every 2 minutes', async () => {
    const first = await post('/api/conversations/refresh');
    expect(first.statusCode).toBe(202);
    const { refreshId } = RefreshResponseSchema.parse(first.json());
    const { rows } = await db.execute<{ data: unknown; key: string }>(
      sql`SELECT data, singleton_key AS key FROM pgboss.job WHERE id = ${refreshId}`,
    );
    expect(rows).toEqual([{ data: {}, key: 'all' }]);

    await finish(refreshId, 100);
    expect((await post('/api/conversations/refresh')).json()).toEqual({ refreshId });
    await finish(refreshId, 121);
    expect((await post('/api/conversations/refresh')).json()).not.toEqual({ refreshId });
  });

  it('refuses a contact off the list, a conversation it does not have, a refresh it does not know', async () => {
    const off = await post(`/api/conversations/${await conversationOf(false)}/refresh`);
    expect(off.statusCode).toBe(409);
    expect(off.json()).toMatchObject({ code: 'CONVERSATION_NOT_LISTED' });
    expect((await post(`/api/conversations/${randomUUID()}/refresh`)).statusCode).toBe(404);
    expect((await get(`/api/conversations/refresh/${randomUUID()}`)).statusCode).toBe(404);
    expect((await get('/api/conversations/refresh/job-1')).statusCode).toBe(400);
    const { rows } = await db.execute(
      sql`SELECT id FROM pgboss.job WHERE name = 'conversation.refresh'`,
    );
    expect(rows).toEqual([]);
  });

  it('is for signed-in managers only', async () => {
    expect((await post('/api/conversations/refresh', null)).statusCode).toBe(401);
    expect((await post(`/api/conversations/${randomUUID()}/refresh`, null)).statusCode).toBe(401);
  });
});
```

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `pnpm vitest run packages/contracts/src/conversation-refresh.spec.ts apps/api/test/conversation-refresh-api.int-spec.ts apps/api/test/conversations-api.int-spec.ts`

Expected: FAIL. `Test Files  2 failed | 1 passed (3)` и `Tests  5 failed | 12 passed (17)`: `conversation-refresh.spec.ts` не загружается (`Cannot find module './conversation-refresh.js'`; его 2 теста не считаются); все пять тестов `conversation-refresh-api.int-spec.ts` — маршрутов нет (`expected 404 to be 202`, `… to be 409`, `… to be 401`; второй — `Cannot read properties of undefined (reading 'parse')`: схемы ещё нет в контрактах). `conversations-api.int-spec.ts` проходит.

- [ ] **Step 3: Написать реализацию**

Создайте `packages/contracts/src/conversation-refresh.ts`:

```ts
import * as z from 'zod';

/*
 * «Обновить» of the «Диалоги» section (stage 3, part 4c): one conversation, or all of them, read
 * again — what WhatsApp has of the last day, the events that brought no message, the files that
 * failed, the customer's profile. It runs in the background; the panel asks how it went until it
 * ends. Every signed-in manager, of either role. Only counts come back.
 */

/** A conversation is refreshed at most this often; all of them, at most every REFRESH_ALL_EVERY_SECONDS. */
export const REFRESH_ONE_EVERY_SECONDS = 30;
export const REFRESH_ALL_EVERY_SECONDS = 120;

/**
 * Response of `POST /api/conversations/:id/refresh` and `POST /api/conversations/refresh`: the
 * refresh under way — a new one, or the one started less than the interval ago (a second press).
 */
export const RefreshResponseSchema = z.object({ refreshId: z.uuid() });
export type RefreshResponse = z.infer<typeof RefreshResponseSchema>;

/** What a refresh did: counts only. */
export const RefreshResultSchema = z.object({
  /** Conversations refreshed. */
  conversations: z.int().min(0),
  /** Stored events read again. */
  events: z.int().min(0),
  /** Messages stored now that were not. */
  messages: z.int().min(0),
  /** Files that had failed and are stored now. */
  files: z.int().min(0),
  /** Steps that failed. */
  failed: z.int().min(0),
});
export type RefreshResult = z.infer<typeof RefreshResultSchema>;

export const REFRESH_STATES = ['running', 'done', 'failed'] as const;
export type RefreshState = (typeof REFRESH_STATES)[number];

/** Response of `GET /api/conversations/refresh/:refreshId`: `result` once it is `done`. */
export const RefreshStatusSchema = z.object({
  state: z.enum(REFRESH_STATES),
  result: RefreshResultSchema.nullable(),
});
export type RefreshStatus = z.infer<typeof RefreshStatusSchema>;
```

Создайте `apps/api/src/conversations/conversation-refreshes.ts`:

```ts
import {
  REFRESH_ALL_EVERY_SECONDS,
  REFRESH_ONE_EVERY_SECONDS,
  RefreshResultSchema,
  type RefreshStatus,
} from '@amin/contracts';
import { Injectable } from '@nestjs/common';
import { type KeptJob, QueueService } from '../queue/queue.module.js';
import { CONVERSATION_REFRESH_ALL_KEY, conversationRefreshQueue } from '../queue/queues.js';

/** A job of the refresh that has not ended: waiting, running. */
const UNFINISHED: readonly KeptJob['state'][] = ['created', 'active', 'retry'];

/**
 * «Обновить» of the «Диалоги» section in the web role (stage 3, part 4c): puts a
 * `conversation.refresh` job in the queue — the work is the worker's (ConversationRefresher) — and
 * tells how it went. One conversation is refreshed at most every REFRESH_ONE_EVERY_SECONDS, all of
 * them every REFRESH_ALL_EVERY_SECONDS: a press within that time, or while one runs, gets the
 * refresh already made (the key of the job is the conversation's id, or `all`). The answer of a
 * refresh is its job's output: counts only.
 */
@Injectable()
export class ConversationRefreshes {
  constructor(private readonly queue: QueueService) {}

  /** Our id of the refresh of the conversation (none: of all of them) — a new one, or the recent one. */
  async start(conversationId: string | undefined, now = new Date()): Promise<string> {
    const key = conversationId ?? CONVERSATION_REFRESH_ALL_KEY;
    const every =
      (conversationId === undefined ? REFRESH_ALL_EVERY_SECONDS : REFRESH_ONE_EVERY_SECONDS) * 1000;
    const latest = await this.queue.findLatest(conversationRefreshQueue, key);
    if (
      latest !== undefined &&
      (UNFINISHED.includes(latest.state) || now.getTime() - latest.createdOn.getTime() < every)
    ) {
      return latest.id;
    }
    const id = await this.queue.enqueue(
      conversationRefreshQueue,
      conversationId === undefined ? {} : { conversationId },
      { singletonKey: key },
    );
    if (id !== null) return id;
    // Another press got its job in first (the queue is `exclusive` by the key): that one it is.
    const other = await this.queue.findLatest(conversationRefreshQueue, key);
    if (other === undefined) throw new Error('a refresh of the conversations could not be queued');
    return other.id;
  }

  /** How the refresh went; undefined for one the queue does not have (or no longer keeps). */
  async status(refreshId: string): Promise<RefreshStatus | undefined> {
    const job = await this.queue.findJob(conversationRefreshQueue, refreshId);
    if (job === undefined) return undefined;
    switch (job.state) {
      case 'completed': {
        const result = RefreshResultSchema.safeParse(job.output);
        return { state: 'done', result: result.success ? result.data : null };
      }
      case 'failed':
      case 'cancelled':
        return { state: 'failed', result: null };
      default:
        return { state: 'running', result: null };
    }
  }
}
```

Замените содержимое `packages/contracts/src/index.ts` целиком на:

```ts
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

Замените содержимое `apps/api/src/conversations/conversations.controller.ts` целиком на:

```ts
import {
  type ConversationSummary,
  ConversationsErrorCode,
  type ConversationsQuery,
  ConversationsQuerySchema,
  type ConversationsResponse,
  type EditRequest,
  EditRequestSchema,
  type EditResponse,
  type MessagesQuery,
  MessagesQuerySchema,
  type MessagesResponse,
  type RefreshResponse,
  type RefreshStatus,
  type ReplyRequest,
  ReplyRequestSchema,
  type ReplyResponse,
} from '@amin/contracts';
import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpException,
  HttpStatus,
  Inject,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import * as z from 'zod';
import type { AuthContext } from '../auth/auth-context.js';
import { CurrentAuth } from '../auth/auth.decorators.js';
import { MessageEdits } from '../channels/message-edits.js';
import { OutgoingMessages } from '../channels/outgoing-messages.js';
import type { AppConfig } from '../config/config.js';
import { APP_CONFIG } from '../config/config.module.js';
import { ZodValidationPipe } from '../http/zod-validation.pipe.js';
import { ConversationModes, type ModeOutcome } from './conversation-modes.js';
import { ConversationRefreshes } from './conversation-refreshes.js';
import { ConversationsReader } from './conversations-reader.js';

/** An id that is not a UUID is a malformed request (400), not a missing conversation. */
const IdSchema = z.uuid().transform((id) => id.toLowerCase());
const idPipe = new ZodValidationPipe(IdSchema);

const missing = () => new NotFoundException('No such conversation');

/**
 * The «Диалоги» section (spec, section 9: `GET /conversations`, `GET /conversations/:id/messages`,
 * `POST /conversations/:id/messages`, `takeover`, `return-to-ai`, `close`; stage 3, part 6; the
 * edit of a manager's own message, `PATCH /conversations/:id/messages/:messageId`, live fixes;
 * «Обновить», `POST /conversations/:id/refresh`, `POST /conversations/refresh` and
 * `GET /conversations/refresh/:refreshId`, part 4c): every
 * signed-in manager, of either role. Only what the platform stored is shown — the conversations of
 * the WhatsApp allow-list; a reply goes through the queue of message.send (its pace, its lease, its
 * check of the allow-list) and only to a contact the list has now. Each action answers with the
 * conversation as it is after it; the other open panels learn of it over WebSocket.
 */
@Controller('conversations')
export class ConversationsController {
  constructor(
    private readonly reader: ConversationsReader,
    private readonly modes: ConversationModes,
    private readonly outgoing: OutgoingMessages,
    private readonly edits: MessageEdits,
    private readonly refreshes: ConversationRefreshes,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  @Get()
  list(
    @Query(new ZodValidationPipe(ConversationsQuerySchema)) query: ConversationsQuery,
    @CurrentAuth() auth: AuthContext,
  ): Promise<ConversationsResponse> {
    return this.reader.list(query.filter, auth.manager.id, query.before);
  }

  /**
   * «Обновить» for every conversation of the allow-list: the refresh runs in the background (at
   * most every 2 minutes; a press meanwhile gets the one under way).
   */
  @Post('refresh')
  @HttpCode(HttpStatus.ACCEPTED)
  async refreshAll(): Promise<RefreshResponse> {
    this.#whatsAppConfigured();
    return { refreshId: await this.refreshes.start(undefined) };
  }

  /** How a refresh went: running, done with its counts, or failed. */
  @Get('refresh/:refreshId')
  async refreshStatus(@Param('refreshId', idPipe) refreshId: string): Promise<RefreshStatus> {
    const status = await this.refreshes.status(refreshId);
    if (status === undefined) throw new NotFoundException('No such refresh');
    return status;
  }

  @Get(':id')
  async get(@Param('id', idPipe) id: string): Promise<ConversationSummary> {
    const conversation = await this.reader.get(id);
    if (conversation === undefined) throw missing();
    return conversation;
  }

  @Get(':id/messages')
  async messages(
    @Param('id', idPipe) id: string,
    @Query(new ZodValidationPipe(MessagesQuerySchema)) query: MessagesQuery,
  ): Promise<MessagesResponse> {
    const page = await this.reader.messages(id, query.before);
    if (page === undefined) throw missing();
    return page;
  }

  /**
   * «Обновить» for one conversation: only one whose contact the allow-list has now (as a reply),
   * at most every 30 s (a press meanwhile gets the refresh under way).
   */
  @Post(':id/refresh')
  @HttpCode(HttpStatus.ACCEPTED)
  async refresh(@Param('id', idPipe) id: string): Promise<RefreshResponse> {
    this.#whatsAppConfigured();
    const conversation = await this.reader.get(id);
    if (conversation === undefined) throw missing();
    if (!conversation.listed) {
      throw new HttpException('The contact is not on the allow-list', HttpStatus.CONFLICT, {
        errorCode: ConversationsErrorCode.notListed,
      });
    }
    return { refreshId: await this.refreshes.start(id) };
  }

  /**
   * A manager's reply: queued, it hands the conversation to the manager and cancels the AI's
   * replies not sent yet (spec, section 11). Refused while WhatsApp is not configured on the server
   * (no gateway would ever send it), and for a contact the allow-list no longer has.
   */
  @Post(':id/messages')
  @HttpCode(HttpStatus.CREATED)
  async reply(
    @Param('id', idPipe) id: string,
    @Body(new ZodValidationPipe(ReplyRequestSchema)) body: ReplyRequest,
    @CurrentAuth() auth: AuthContext,
  ): Promise<ReplyResponse> {
    this.#whatsAppConfigured();
    const queued = await this.outgoing.queueReply({
      conversationId: id,
      author: 'manager',
      managerId: auth.manager.id,
      text: body.text,
      ...(body.replyToId === undefined ? {} : { replyToId: body.replyToId.toLowerCase() }),
    });
    switch (queued.outcome) {
      case 'queued':
        return { messageId: queued.messageId };
      case 'missing':
        throw missing();
      case 'refused':
        throw new HttpException('The contact is not on the allow-list', HttpStatus.CONFLICT, {
          errorCode: ConversationsErrorCode.notListed,
        });
      case 'no-target':
        throw new HttpException('The quoted message cannot be quoted', HttpStatus.CONFLICT, {
          errorCode: ConversationsErrorCode.replyTarget,
        });
      default:
        // `not-ai` and `late` refuse only the AI's replies.
        throw new Error(`a manager's reply was refused: ${queued.outcome}`);
    }
  }

  /**
   * A manager edits their own message sent from the panel, within WhatsApp's 15 minutes: it goes
   * to WAHA at once, and the message keeps its earlier text in its history. Refused (409) for a
   * message that cannot be edited, a contact off the allow-list, WhatsApp not configured, and when
   * WAHA did not take it (`MESSAGE_EDIT_FAILED`: the message is as it was).
   */
  @Patch(':id/messages/:messageId')
  async edit(
    @Param('id', idPipe) id: string,
    @Param('messageId', idPipe) messageId: string,
    @Body(new ZodValidationPipe(EditRequestSchema)) body: EditRequest,
    @CurrentAuth() auth: AuthContext,
  ): Promise<EditResponse> {
    const outcome = await this.edits.edit({
      conversationId: id,
      messageId,
      managerId: auth.manager.id,
      text: body.text,
    });
    switch (outcome) {
      case 'edited':
      case 'unchanged':
        return { messageId };
      case 'missing':
        throw new NotFoundException('No such message');
      case 'not-editable':
        throw new HttpException('The message cannot be edited', HttpStatus.CONFLICT, {
          errorCode: ConversationsErrorCode.notEditable,
        });
      case 'refused':
        throw new HttpException('The contact is not on the allow-list', HttpStatus.CONFLICT, {
          errorCode: ConversationsErrorCode.notListed,
        });
      case 'not-configured':
        throw new HttpException('WhatsApp is not configured', HttpStatus.CONFLICT, {
          errorCode: ConversationsErrorCode.channelNotConfigured,
        });
      case 'failed':
        throw new HttpException('WhatsApp did not take the edit', HttpStatus.CONFLICT, {
          errorCode: ConversationsErrorCode.editFailed,
        });
    }
  }

  /** The manager takes the conversation: `human`, assigned to them, the AI's replies cancelled. */
  @Post(':id/takeover')
  @HttpCode(HttpStatus.OK)
  async takeOver(
    @Param('id', idPipe) id: string,
    @CurrentAuth() auth: AuthContext,
  ): Promise<ConversationSummary> {
    const { outcome } = await this.modes.takeOver(id, auth.manager.id);
    return this.#after(id, outcome);
  }

  /** The AI answers the conversation again; nobody is assigned. */
  @Post(':id/return-to-ai')
  @HttpCode(HttpStatus.OK)
  async returnToAi(@Param('id', idPipe) id: string): Promise<ConversationSummary> {
    return this.#after(id, await this.modes.returnToAi(id));
  }

  /** The conversation is done; the customer's next message opens it again. */
  @Post(':id/close')
  @HttpCode(HttpStatus.OK)
  async close(@Param('id', idPipe) id: string): Promise<ConversationSummary> {
    return this.#after(id, await this.modes.close(id));
  }

  /** A manager read the conversation: its unread count goes to 0. */
  @Post(':id/read')
  @HttpCode(HttpStatus.OK)
  async markRead(@Param('id', idPipe) id: string): Promise<ConversationSummary> {
    return this.#after(id, await this.modes.markRead(id));
  }

  /** Refused (409) while WhatsApp is not configured on the server: nothing could reach it. */
  #whatsAppConfigured(): void {
    if (this.config.WAHA_URL === undefined || this.config.WAHA_API_KEY === undefined) {
      throw new HttpException('WhatsApp is not configured', HttpStatus.CONFLICT, {
        errorCode: ConversationsErrorCode.channelNotConfigured,
      });
    }
  }

  async #after(id: string, outcome: ModeOutcome): Promise<ConversationSummary> {
    const conversation = outcome === 'missing' ? undefined : await this.reader.get(id);
    if (conversation === undefined) throw missing();
    return conversation;
  }
}
```

Замените содержимое `apps/api/src/conversations/conversations-admin.module.ts` целиком на:

```ts
import { Module } from '@nestjs/common';
import { MessageEdits } from '../channels/message-edits.js';
import { OutgoingMessages } from '../channels/outgoing-messages.js';
import { wahaClientProvider } from '../channels/whatsapp/waha.providers.js';
import { fileStorageProvider } from '../files/file-storage.provider.js';
import { AttachmentsController } from './attachments.controller.js';
import { ConversationRefreshes } from './conversation-refreshes.js';
import { ConversationsController } from './conversations.controller.js';
import { ConversationsModule } from './conversations.module.js';
import { ConversationsReader } from './conversations-reader.js';
import { CustomerAvatarController } from './customer-avatar.controller.js';

/**
 * The «Диалоги» section (stage 3, part 6), in the web role only: the conversations and their
 * messages as stored, the files of the messages (the storage of `MEDIA_DIR`, read only), a
 * manager's reply put in the queue of message.send (OutgoingMessages), the manager's actions
 * (ConversationModes), a manager's edit of their own message, sent to WAHA at once (MessageEdits),
 * the customers' WhatsApp profile pictures as our storage keeps them (CustomerAvatarController),
 * «Обновить» — a job of `conversation.refresh` for the worker, and how it went (ConversationRefreshes).
 * The database, the queue and the settings come from their global modules.
 */
@Module({
  imports: [ConversationsModule],
  controllers: [ConversationsController, AttachmentsController, CustomerAvatarController],
  providers: [
    ConversationsReader,
    OutgoingMessages,
    fileStorageProvider,
    wahaClientProvider,
    MessageEdits,
    ConversationRefreshes,
  ],
})
export class ConversationsAdminModule {}
```

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `pnpm vitest run packages/contracts/src/conversation-refresh.spec.ts apps/api/test/conversation-refresh-api.int-spec.ts apps/api/test/conversations-api.int-spec.ts`

Expected: PASS. `Test Files  3 passed (3)` и `Tests  19 passed (19)`.

- [ ] **Step 5: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Test Files  192 passed (192)` и `Tests  2371 passed (2371)`.

- [ ] **Step 6: Коммит**

```bash
git add packages/contracts/src/conversation-refresh.ts apps/api/src/conversations/conversation-refreshes.ts packages/contracts/src/index.ts apps/api/src/conversations/conversations.controller.ts apps/api/src/conversations/conversations-admin.module.ts packages/contracts/src/conversation-refresh.spec.ts apps/api/test/conversation-refresh-api.int-spec.ts
git commit -m "feat(conversations): the API of the refresh: start it, one per 30 s or 2 minutes, and ask how it went" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Run: `git status --short`

Expected: пустой вывод.


### Task 5: Кнопки «Обновить» в админке

`RefreshButton` — в заголовке открытого диалога (только если номер клиента в списке: иначе API всё равно ответит 409) и над списком диалогов (все). Пока обновление идёт — индикатор на кнопке (`loading`); по окончании — строка «Добавлено сообщений: N, файлов загружено: M» (и «Не получилось шагов: K», если были сбои) и перечитывание всех запросов «Диалогов» (`CONVERSATIONS_KEY`); новые сообщения и файлы и раньше приходят живыми обновлениями. Состояние спрашивается `GET /api/conversations/refresh/:refreshId` раз в 1,5 с (`REFRESH_POLL_MS`), пока `running`. Отказ API — своим текстом («обновить нельзя»), не текстом ответа. Тексты — `conversations.refresh.*` в `ru.ts`.

**Files:**
- Create: `apps/admin/src/conversations/refresh-button.tsx`
- Modify: `apps/admin/src/api/conversations.ts` (весь файл: `startRefresh`, `getRefresh`), `apps/admin/src/conversations/use-conversations.ts` (весь файл: `useConversationsRefresh`, `refreshKey`, `REFRESH_POLL_MS`), `apps/admin/src/pages/conversations-page.tsx` (весь файл), `apps/admin/src/pages/conversation-page.tsx` (весь файл), `apps/admin/src/i18n/ru.ts` (весь файл: `conversations.refresh`)
- Test: `apps/admin/src/pages/conversation-refresh.spec.tsx` (новый)

**Interfaces:**
- Consumes: `RefreshResponseSchema`, `RefreshStatusSchema` (задача 4), `ConversationsErrorCode`, `isApiRequestError`, `conversationsErrorMessage`.
- Produces: `startRefresh(id?)`, `getRefresh(refreshId)`; `useConversationsRefresh(id?) → { start, running, result, failed, error }`; `RefreshButton({ conversationId? })`.

- [ ] **Step 1: Написать падающие тесты**

Создайте `apps/admin/src/pages/conversation-refresh.spec.tsx`:

```tsx
import { screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  calls,
  conversation,
  ID,
  message,
  signedIn,
  withConversation,
} from '../test/conversations.js';
import { renderApp } from '../test/render-app.js';

const REFRESH = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7a01';
const RESULT = { conversations: 1, events: 6, messages: 6, files: 4, failed: 0 };

/** «Обновить» of the «Диалоги» section (stage 3, part 4c). */
describe('the refresh of the conversations', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('refreshes the open conversation, waits for it, shows the counts and loads it again', async () => {
    const api = signedIn();
    withConversation(api, conversation(), [message()]);
    api.on('POST', `/conversations/${ID}/refresh`, { status: 202, body: { refreshId: REFRESH } });
    let asked = 0;
    api.on('GET', `/conversations/refresh/${REFRESH}`, () => {
      asked += 1;
      return {
        status: 200,
        body: asked === 1 ? { state: 'running', result: null } : { state: 'done', result: RESULT },
      };
    });
    const { user } = renderApp(`/conversations/${ID}`);
    const button = await screen.findByRole('button', { name: 'Обновить диалог' });
    const loads = calls(api, `GET /api/conversations/${ID}`).length;

    await user.click(button);

    expect(
      await screen.findByText(
        'Добавлено сообщений: 6, файлов загружено: 4',
        {},
        { timeout: 5_000 },
      ),
    ).toBeInTheDocument();
    expect(asked).toBe(2);
    expect(calls(api, `GET /api/conversations/${ID}`).length).toBeGreaterThan(loads);
    expect(calls(api, `POST /api/conversations/${ID}/refresh`)).toHaveLength(1);
  });

  it('refreshes all the conversations from the list', async () => {
    const api = signedIn();
    api.on('GET', '/conversations', {
      status: 200,
      body: { conversations: [conversation()], nextBefore: null },
    });
    api.on('POST', '/conversations/refresh', { status: 202, body: { refreshId: REFRESH } });
    api.on('GET', `/conversations/refresh/${REFRESH}`, {
      status: 200,
      body: {
        state: 'done',
        result: { ...RESULT, conversations: 3, messages: 0, files: 0, failed: 1 },
      },
    });
    const { user } = renderApp('/conversations');

    await user.click(await screen.findByRole('button', { name: 'Обновить все диалоги' }));

    expect(
      await screen.findByText('Добавлено сообщений: 0, файлов загружено: 0'),
    ).toBeInTheDocument();
    expect(screen.getByText('Не получилось шагов: 1 — попробуйте позже')).toBeInTheDocument();
    expect(calls(api, 'POST /api/conversations/refresh')).toHaveLength(1);
  });

  it('says when a refresh was refused or failed', async () => {
    const api = signedIn();
    withConversation(api, conversation(), [message()]);
    api.on('POST', `/conversations/${ID}/refresh`, {
      status: 409,
      body: {
        statusCode: 409,
        code: 'CONVERSATION_CHANNEL_NOT_CONFIGURED',
        message: 'WhatsApp is not configured',
      },
    });
    const { user } = renderApp(`/conversations/${ID}`);

    await user.click(await screen.findByRole('button', { name: 'Обновить диалог' }));
    expect(
      await screen.findByText('WhatsApp не настроен на сервере: обновить нельзя.'),
    ).toBeInTheDocument();

    api.on('POST', `/conversations/${ID}/refresh`, { status: 202, body: { refreshId: REFRESH } });
    api.on('GET', `/conversations/refresh/${REFRESH}`, {
      status: 200,
      body: { state: 'failed', result: null },
    });
    await user.click(screen.getByRole('button', { name: 'Обновить диалог' }));
    expect(await screen.findByText('Обновить не удалось — попробуйте ещё раз')).toBeInTheDocument();
  });

  it('offers no refresh of a conversation whose contact is off the list', async () => {
    const api = signedIn();
    withConversation(api, conversation({ listed: false }), [message()]);
    renderApp(`/conversations/${ID}`);

    expect(await screen.findByRole('heading', { name: 'Айгуль' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Обновить диалог' })).not.toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `pnpm vitest run apps/admin/src/pages/conversation-refresh.spec.tsx apps/admin/src/pages/conversations-page.spec.tsx apps/admin/src/pages/conversation-profile.spec.tsx`

Expected: FAIL. `Test Files  1 failed | 2 passed (3)` и `Tests  3 failed | 14 passed (17)`: три теста `conversation-refresh.spec.tsx` — `Unable to find role="button" and name "Обновить диалог"` (два) и `… "Обновить все диалоги"`; тест без кнопки для номера не из списка проходит и до реализации (кнопки нет вовсе).

- [ ] **Step 3: Написать реализацию**

Создайте `apps/admin/src/conversations/refresh-button.tsx`:

```tsx
import { ConversationsErrorCode } from '@amin/contracts';
import { Button, Stack, Text } from '@mantine/core';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import { isApiRequestError } from '../api/client.js';
import { conversationsErrorMessage } from './conversations-error.js';
import { useConversationsRefresh } from './use-conversations.js';

/** Why a refresh was refused: its own words for the codes a refresh shares with a reply. */
function refusal(error: unknown, t: TFunction): string {
  if (isApiRequestError(error, ConversationsErrorCode.notListed)) {
    return t('conversations.refresh.notListed');
  }
  if (isApiRequestError(error, ConversationsErrorCode.channelNotConfigured)) {
    return t('conversations.refresh.notConfigured');
  }
  return conversationsErrorMessage(error, t);
}

/**
 * «Обновить» (stage 3, part 4c; the owner's words: «кнопку рефреш чтобы все обновить проверить и
 * отобразить»): of the conversation `conversationId`, or of all of them. While it runs the button
 * waits; then the counts — messages added, files fetched — and the section loads again.
 */
export function RefreshButton({ conversationId }: { conversationId?: string }) {
  const { t } = useTranslation();
  const refresh = useConversationsRefresh(conversationId);
  return (
    <Stack gap={4} align="flex-end">
      <Button
        variant="default"
        loading={refresh.running}
        onClick={refresh.start}
        aria-label={t(
          conversationId === undefined ? 'conversations.refresh.all' : 'conversations.refresh.one',
        )}
      >
        {t('conversations.refresh.button')}
      </Button>
      {refresh.result !== null && (
        <Text size="sm" c="dimmed" role="status">
          {t('conversations.refresh.done', {
            messages: refresh.result.messages,
            files: refresh.result.files,
          })}
        </Text>
      )}
      {refresh.result !== null && refresh.result.failed > 0 && (
        <Text size="sm" c="orange">
          {t('conversations.refresh.partly', { failed: refresh.result.failed })}
        </Text>
      )}
      {refresh.failed && (
        <Text size="sm" c="red" role="alert">
          {t('conversations.refresh.failed')}
        </Text>
      )}
      {refresh.error !== null && (
        <Text size="sm" c="red" role="alert">
          {refusal(refresh.error, t)}
        </Text>
      )}
    </Stack>
  );
}
```

Замените содержимое `apps/admin/src/api/conversations.ts` целиком на:

```ts
import {
  type ConversationFilter,
  type ConversationSummary,
  ConversationSummarySchema,
  type ConversationsResponse,
  ConversationsResponseSchema,
  type EditResponse,
  EditResponseSchema,
  type MessagesResponse,
  MessagesResponseSchema,
  type RefreshResponse,
  RefreshResponseSchema,
  type RefreshStatus,
  RefreshStatusSchema,
  type ReplyResponse,
  ReplyResponseSchema,
} from '@amin/contracts';
import { apiRequest } from './client.js';

/** What a manager does to a conversation besides replying. */
export type ConversationAction = 'takeover' | 'return-to-ai' | 'close' | 'read';

/** `?a=1&b=2` of the values that are set; empty when none is. */
function queryString(values: Record<string, string | undefined>): string {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(values)) {
    if (value !== undefined) params.set(name, value);
  }
  const text = params.toString();
  return text === '' ? '' : `?${text}`;
}

/** A page of a list, newest first; `before`: the `nextBefore` of the previous page. */
export function listConversations(
  filter: ConversationFilter,
  before: string | undefined,
  signal?: AbortSignal,
): Promise<ConversationsResponse> {
  return apiRequest(`/conversations${queryString({ filter, before })}`, {
    schema: ConversationsResponseSchema,
    signal,
  });
}

export function getConversation(id: string, signal?: AbortSignal): Promise<ConversationSummary> {
  return apiRequest(`/conversations/${encodeURIComponent(id)}`, {
    schema: ConversationSummarySchema,
    signal,
  });
}

/** A page of the messages, newest first. */
export function listMessages(
  id: string,
  before: string | undefined,
  signal?: AbortSignal,
): Promise<MessagesResponse> {
  return apiRequest(`/conversations/${encodeURIComponent(id)}/messages${queryString({ before })}`, {
    schema: MessagesResponseSchema,
    signal,
  });
}

/** A manager's reply; `replyToId`: the message of the conversation it quotes. */
export function sendReply(id: string, text: string, replyToId?: string): Promise<ReplyResponse> {
  return apiRequest(`/conversations/${encodeURIComponent(id)}/messages`, {
    method: 'POST',
    body: replyToId === undefined ? { text } : { text, replyToId },
    schema: ReplyResponseSchema,
  });
}

/** A manager's new text of their own message; WhatsApp takes it at once, or the call fails. */
export function editMessage(id: string, messageId: string, text: string): Promise<EditResponse> {
  return apiRequest(
    `/conversations/${encodeURIComponent(id)}/messages/${encodeURIComponent(messageId)}`,
    { method: 'PATCH', body: { text }, schema: EditResponseSchema },
  );
}

/** Answers with the conversation as it is after the action. */
export function actOnConversation(
  id: string,
  action: ConversationAction,
): Promise<ConversationSummary> {
  return apiRequest(`/conversations/${encodeURIComponent(id)}/${action}`, {
    method: 'POST',
    schema: ConversationSummarySchema,
  });
}

/** «Обновить»: of one conversation, or (no id) of all of them; the refresh runs in the background. */
export function startRefresh(id: string | undefined): Promise<RefreshResponse> {
  return apiRequest(
    id === undefined
      ? '/conversations/refresh'
      : `/conversations/${encodeURIComponent(id)}/refresh`,
    { method: 'POST', schema: RefreshResponseSchema },
  );
}

/** How a refresh went. */
export function getRefresh(refreshId: string, signal?: AbortSignal): Promise<RefreshStatus> {
  return apiRequest(`/conversations/refresh/${encodeURIComponent(refreshId)}`, {
    schema: RefreshStatusSchema,
    signal,
  });
}

/** Where the file of an attachment is served (the session cookie goes with it). */
export function attachmentUrl(id: string): string {
  return `/api/attachments/${encodeURIComponent(id)}`;
}
```

Замените содержимое `apps/admin/src/conversations/use-conversations.ts` целиком на:

```ts
import type { ConversationFilter } from '@amin/contracts';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import {
  actOnConversation,
  type ConversationAction,
  editMessage,
  getConversation,
  getRefresh,
  listConversations,
  listMessages,
  sendReply,
  startRefresh,
} from '../api/conversations.js';

/**
 * Cache keys of the «Диалоги» section: the lists (by filter), one conversation, its messages. The
 * live updates (realtime/) refresh them by these keys.
 */
export const CONVERSATIONS_KEY = ['conversations'] as const;
export const conversationListsKey = () => [...CONVERSATIONS_KEY, 'list'] as const;
export const conversationKey = (id: string) => [...CONVERSATIONS_KEY, 'one', id] as const;
export const messagesKey = (id: string) => [...CONVERSATIONS_KEY, 'messages', id] as const;
/** How a refresh went: not under CONVERSATIONS_KEY, so the end of one does not ask it again. */
export const refreshKey = (refreshId: string) => ['conversation-refresh', refreshId] as const;

/** While a refresh runs, the panel asks how it goes this often. */
export const REFRESH_POLL_MS = 1_500;

/** A list of conversations, page by page, newest first. */
export function useConversations(filter: ConversationFilter) {
  return useInfiniteQuery({
    queryKey: [...conversationListsKey(), filter],
    queryFn: ({ pageParam, signal }) => listConversations(filter, pageParam, signal),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => page.nextBefore ?? undefined,
  });
}

export function useConversation(id: string) {
  return useQuery({
    queryKey: conversationKey(id),
    queryFn: ({ signal }) => getConversation(id, signal),
  });
}

/** The messages of a conversation, page by page, newest first. */
export function useMessages(id: string) {
  return useInfiniteQuery({
    queryKey: messagesKey(id),
    queryFn: ({ pageParam, signal }) => listMessages(id, pageParam, signal),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => page.nextBefore ?? undefined,
  });
}

/** After a reply or an action: the conversation, its messages and the lists load again. */
function useRefresh(id: string) {
  const client = useQueryClient();
  return () => {
    void client.invalidateQueries({ queryKey: conversationKey(id) });
    void client.invalidateQueries({ queryKey: messagesKey(id) });
    void client.invalidateQueries({ queryKey: conversationListsKey() });
  };
}

export function useReply(id: string) {
  const refresh = useRefresh(id);
  return useMutation({
    mutationFn: ({ text, replyToId }: { text: string; replyToId?: string }) =>
      sendReply(id, text, replyToId),
    onSuccess: refresh,
  });
}

/** A manager's edit of their own message: the messages load again once WhatsApp took it. */
export function useEditMessage(id: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ messageId, text }: { messageId: string; text: string }) =>
      editMessage(id, messageId, text),
    onSuccess: () => void client.invalidateQueries({ queryKey: messagesKey(id) }),
  });
}

/**
 * An action answers with the conversation as it is now: it is kept as is, and the lists load
 * again; the messages too, unless the action was only reading it (taking a conversation cancels the
 * AI's replies not sent yet).
 */
export function useConversationAction(id: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (action: ConversationAction) => actOnConversation(id, action),
    onSuccess: (conversation, action) => {
      client.setQueryData(conversationKey(id), conversation);
      void client.invalidateQueries({ queryKey: conversationListsKey() });
      if (action !== 'read') void client.invalidateQueries({ queryKey: messagesKey(id) });
    },
  });
}

/**
 * «Обновить» (stage 3, part 4c): of one conversation (`id`), or of all of them. `start` puts the
 * refresh in the background; while it runs, how it goes is asked every REFRESH_POLL_MS; once it
 * is done, everything of the section loads again (what the live updates did not bring already).
 * The refresh is this tab's: another conversation opened starts afresh.
 */
export function useConversationsRefresh(id: string | undefined) {
  const client = useQueryClient();
  const [refreshId, setRefreshId] = useState<{ of: string | undefined; id: string }>();
  const current = refreshId !== undefined && refreshId.of === id ? refreshId.id : undefined;
  const start = useMutation({
    mutationFn: () => startRefresh(id),
    onSuccess: (response) => setRefreshId({ of: id, id: response.refreshId }),
  });
  const status = useQuery({
    queryKey: refreshKey(current ?? ''),
    queryFn: ({ signal }) => getRefresh(current!, signal),
    enabled: current !== undefined,
    refetchInterval: (query) => (query.state.data?.state === 'running' ? REFRESH_POLL_MS : false),
  });
  const state = current === undefined ? undefined : status.data?.state;
  useEffect(() => {
    if (state === 'done') void client.invalidateQueries({ queryKey: CONVERSATIONS_KEY });
  }, [state, client]);
  return {
    start: () => start.mutate(),
    running:
      start.isPending ||
      (current !== undefined && !status.isError && (state === undefined || state === 'running')),
    result: state === 'done' ? (status.data?.result ?? null) : null,
    failed: state === 'failed' || (current !== undefined && status.isError),
    error: start.error,
  };
}
```

Замените содержимое `apps/admin/src/pages/conversations-page.tsx` целиком на:

```tsx
import {
  CONVERSATION_FILTERS,
  type ConversationFilter,
  type ConversationSummary,
  formatPhoneNumber,
} from '@amin/contracts';
import {
  Alert,
  Anchor,
  Avatar,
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
} from '@mantine/core';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useSearchParams } from 'react-router';
import { errorMessage } from '../api/error-message.js';
import { customerTitle, previewText } from '../conversations/conversation-text.js';
import { RefreshButton } from '../conversations/refresh-button.js';
import { useConversations } from '../conversations/use-conversations.js';
import { formatDateTime } from '../format.js';
import { useNotificationPermission } from '../realtime/notifications.js';

const isFilter = (value: string | null): value is ConversationFilter =>
  CONVERSATION_FILTERS.some((filter) => filter === value);

/** The badges of a conversation in the list: what a manager must see before opening it. */
export function ConversationBadges({ conversation }: { conversation: ConversationSummary }) {
  const { t } = useTranslation();
  return (
    <Group gap={6}>
      <Badge variant="light" color={conversation.mode === 'ai' ? 'violet' : 'blue'}>
        {t(`conversations.modes.${conversation.mode}`)}
      </Badge>
      {conversation.status === 'closed' && (
        <Badge variant="light" color="gray">
          {t('conversations.statuses.closed')}
        </Badge>
      )}
      {conversation.attention !== null && (
        <Badge variant="light" color="orange">
          {t(`conversations.attention.${conversation.attention}`)}
        </Badge>
      )}
      {conversation.assignedManager !== null && (
        <Badge variant="outline" color="gray">
          {t('conversations.assigned', { name: conversation.assignedManager.name })}
        </Badge>
      )}
      {!conversation.listed && (
        <Badge variant="outline" color="red">
          {t('conversations.notListed')}
        </Badge>
      )}
    </Group>
  );
}

function ConversationRow({ conversation }: { conversation: ConversationSummary }) {
  const { t } = useTranslation();
  const title = customerTitle(conversation.customer, t);
  const { phone } = conversation.customer;
  return (
    <Paper withBorder p="sm">
      <Group justify="space-between" align="flex-start" wrap="nowrap">
        <Avatar
          src={conversation.customer.avatarUrl}
          alt={t('conversations.customer.avatar')}
          radius="xl"
        />
        <Stack gap={4} style={{ minWidth: 0, flex: 1 }}>
          <Group gap="xs">
            <Anchor component={Link} to={`/conversations/${conversation.id}`} fw={600}>
              {title}
            </Anchor>
            {phone !== null && title !== formatPhoneNumber(phone) && (
              <Text size="sm" c="dimmed">
                {formatPhoneNumber(phone)}
              </Text>
            )}
          </Group>
          <Text size="sm" lineClamp={1}>
            {previewText(conversation.lastMessage, t)}
          </Text>
          <ConversationBadges conversation={conversation} />
        </Stack>
        <Stack gap={4} align="flex-end">
          <Text size="xs" c="dimmed">
            {formatDateTime(conversation.lastMessageAt)}
          </Text>
          {conversation.unreadCount > 0 && (
            <Badge
              color="red"
              circle
              aria-label={t('conversations.unread', { count: conversation.unreadCount })}
            >
              {conversation.unreadCount}
            </Badge>
          )}
        </Stack>
      </Group>
    </Paper>
  );
}

/** The way to switch on the notifications of the browser: a browser asks only after a click. */
function NotificationsButton() {
  const { t } = useTranslation();
  const { state, request } = useNotificationPermission();
  if (state === 'unsupported') return null;
  if (state === 'granted') {
    return (
      <Text size="sm" c="dimmed">
        {t('conversations.notifications.granted')}
      </Text>
    );
  }
  if (state === 'denied') {
    return (
      <Text size="sm" c="dimmed">
        {t('conversations.notifications.denied')}
      </Text>
    );
  }
  return (
    <Button variant="default" onClick={request}>
      {t('conversations.notifications.enable')}
    </Button>
  );
}

/**
 * The «Диалоги» section (spec, section 9; stage 3, part 6): the conversations of the WhatsApp
 * allow-list, newest first by their latest message, in four lists — open, mine, waiting for a
 * manager, closed. The list keeps itself up to date (the live updates, realtime/); «Обновить»
 * reads all of them again (stage 3, part 4c). Every signed-in manager; loaded on first visit
 * (app.tsx).
 */
export function ConversationsPage() {
  const { t } = useTranslation();
  const [params, setParams] = useSearchParams();
  const asked = params.get('filter');
  const filter: ConversationFilter = isFilter(asked) ? asked : 'open';
  const list = useConversations(filter);

  let content: ReactNode;
  if (list.data === undefined && !list.isError) {
    content = (
      <Center py="xl">
        <Loader aria-label={t('app.loading')} />
      </Center>
    );
  } else if (list.data === undefined) {
    content = (
      <Stack align="flex-start">
        <Alert color="red" role="alert">
          {errorMessage(list.error, t)}
        </Alert>
        <Button onClick={() => void list.refetch()}>{t('errors.retry')}</Button>
      </Stack>
    );
  } else {
    const conversations = list.data.pages.flatMap((page) => page.conversations);
    content =
      conversations.length === 0 ? (
        <Text c="dimmed">{t(`conversations.empty.${filter}`)}</Text>
      ) : (
        <Stack gap="xs">
          {conversations.map((conversation) => (
            <ConversationRow key={conversation.id} conversation={conversation} />
          ))}
          {list.isFetchNextPageError && (
            <Alert color="red" role="alert">
              {errorMessage(list.error, t)}
            </Alert>
          )}
          {list.hasNextPage && (
            <Group>
              <Button
                variant="default"
                loading={list.isFetchingNextPage}
                onClick={() => void list.fetchNextPage()}
              >
                {t('conversations.more')}
              </Button>
            </Group>
          )}
        </Stack>
      );
  }

  return (
    <Stack>
      <Group justify="space-between" align="flex-start">
        <Stack gap={4}>
          <Title order={2}>{t('conversations.title')}</Title>
          <Text c="dimmed">{t('conversations.intro')}</Text>
        </Stack>
        <Group align="flex-start">
          <NotificationsButton />
          <RefreshButton />
        </Group>
      </Group>
      <SegmentedControl
        aria-label={t('conversations.filter')}
        value={filter}
        onChange={(value) => setParams(value === 'open' ? {} : { filter: value })}
        data={CONVERSATION_FILTERS.map((value) => ({
          value,
          label: t(`conversations.filters.${value}`),
        }))}
      />
      {content}
    </Stack>
  );
}
```

Замените содержимое `apps/admin/src/pages/conversation-page.tsx` целиком на:

```tsx
import { type ConversationSummary, formatPhoneNumber, type MessageView } from '@amin/contracts';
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
import { useDocumentVisibility } from '@mantine/hooks';
import { type ReactNode, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useParams } from 'react-router';
import { isApiRequestError } from '../api/client.js';
import type { ConversationAction } from '../api/conversations.js';
import { errorMessage } from '../api/error-message.js';
import { useCurrentManager } from '../auth/session.js';
import { customerTitle } from '../conversations/conversation-text.js';
import { conversationsErrorMessage } from '../conversations/conversations-error.js';
import { MessageItem } from '../conversations/message-item.js';
import { MessageList } from '../conversations/message-list.js';
import { RefreshButton } from '../conversations/refresh-button.js';
import { ReplyForm } from '../conversations/reply-form.js';
import {
  useConversation,
  useConversationAction,
  useMessages,
} from '../conversations/use-conversations.js';
import { ConversationBadges } from './conversations-page.js';

/**
 * The actions a manager may take on the conversation as it is now: taking it, unless it is already
 * theirs; giving it back to the AI while a manager answers it; closing it while it is open.
 */
function actionsOf(conversation: ConversationSummary, managerId: string | undefined) {
  const actions: ConversationAction[] = [];
  const theirs = conversation.mode === 'human' && conversation.assignedManager?.id === managerId;
  if (!theirs) actions.push('takeover');
  if (conversation.mode === 'human') actions.push('return-to-ai');
  if (conversation.status === 'open') actions.push('close');
  return actions;
}

/**
 * The messages, oldest at the top, read as in a messenger (MessageList); `onReply` — «Ответить» on
 * a message, while the contact takes replies.
 */
function Messages({
  conversationId,
  onReply,
}: {
  conversationId: string;
  onReply: ((message: MessageView) => void) | undefined;
}) {
  const { t } = useTranslation();
  const messages = useMessages(conversationId);
  if (messages.data === undefined && !messages.isError) {
    return (
      <Center py="md">
        <Loader aria-label={t('app.loading')} />
      </Center>
    );
  }
  if (messages.data === undefined) {
    return (
      <Stack align="flex-start">
        <Alert color="red" role="alert">
          {errorMessage(messages.error, t)}
        </Alert>
        <Button onClick={() => void messages.refetch()}>{t('errors.retry')}</Button>
      </Stack>
    );
  }
  // The pages come newest first; the conversation reads from the top down.
  const ordered = messages.data.pages.flatMap((page) => page.messages).reverse();
  return (
    <MessageList
      messages={ordered}
      hasEarlier={messages.hasNextPage}
      loadingEarlier={messages.isFetchingNextPage}
      onEarlier={() => void messages.fetchNextPage()}
      notice={
        messages.isFetchNextPageError && (
          <Alert color="red" role="alert">
            {errorMessage(messages.error, t)}
          </Alert>
        )
      }
      renderMessage={(message) => (
        <MessageItem
          key={message.id}
          conversationId={conversationId}
          message={message}
          onReply={onReply}
        />
      )}
    />
  );
}

/**
 * One conversation of the «Диалоги» section: who the customer is, who answers (the AI or a
 * manager), its marks, the messages page by page, the actions — take it, give it back to the AI,
 * close it — and the reply; «Обновить» reads it again (stage 3, part 4c). Opening it marks it
 * read, and so does every new message of the customer while it is open in a tab in front. It keeps
 * itself up to date (realtime/).
 */
export function ConversationPage() {
  const { t } = useTranslation();
  const { id = '' } = useParams();
  const me = useCurrentManager();
  const conversation = useConversation(id);
  const action = useConversationAction(id);
  const visibility = useDocumentVisibility();
  /** The message the reply quotes, chosen with «Ответить» — in this conversation only. */
  const [quote, setQuote] = useState<{ conversationId: string; message: MessageView }>();
  const replyTo = quote?.conversationId === id ? quote.message : undefined;
  const setReplyTo = (message: MessageView | undefined) =>
    setQuote(message === undefined ? undefined : { conversationId: id, message });
  const unread = conversation.data?.unreadCount ?? 0;
  const { mutate: markRead, isPending: marking } = action;
  // A read that failed is not tried again at once, or it would be tried for ever.
  const readFailed = action.isError && action.variables === 'read';

  useEffect(() => {
    if (unread > 0 && !marking && !readFailed && visibility === 'visible') markRead('read');
  }, [unread, marking, readFailed, visibility, markRead]);

  let content: ReactNode;
  if (conversation.data === undefined && !conversation.isError) {
    content = (
      <Center py="xl">
        <Loader aria-label={t('app.loading')} />
      </Center>
    );
  } else if (conversation.data === undefined) {
    content = (
      <Stack align="flex-start">
        <Alert color="red" role="alert">
          {isApiRequestError(conversation.error, 'NOT_FOUND')
            ? t('conversations.conversation.notFound')
            : errorMessage(conversation.error, t)}
        </Alert>
        <Button onClick={() => void conversation.refetch()}>{t('errors.retry')}</Button>
      </Stack>
    );
  } else {
    const current = conversation.data;
    const title = customerTitle(current.customer, t);
    const { phone, whatsappName, avatarUrl } = current.customer;
    const actions = actionsOf(current, me.data?.id);
    content = (
      <Stack>
        <Group justify="space-between" align="flex-start">
          <Group align="flex-start" wrap="nowrap">
            <Avatar
              src={avatarUrl}
              alt={t('conversations.customer.avatar')}
              size="lg"
              radius="xl"
            />
            <Stack gap={4}>
              <Title order={2}>{title}</Title>
              {phone !== null && title !== formatPhoneNumber(phone) && (
                <Text c="dimmed">{formatPhoneNumber(phone)}</Text>
              )}
              {whatsappName !== null && whatsappName !== title && (
                <Text size="sm" c="dimmed">
                  {t('conversations.customer.whatsappName', { name: whatsappName })}
                </Text>
              )}
              <ConversationBadges conversation={current} />
            </Stack>
          </Group>
          <Group gap="xs" align="flex-start">
            {current.listed && <RefreshButton conversationId={current.id} />}
            {actions.map((name) => (
              <Button
                key={name}
                variant={name === 'takeover' ? 'filled' : 'default'}
                loading={action.isPending && action.variables === name}
                onClick={() => action.mutate(name)}
              >
                {t(`conversations.conversation.actions.${name}`)}
              </Button>
            ))}
          </Group>
        </Group>
        {action.error && action.variables !== 'read' && (
          <Alert color="red" role="alert">
            {conversationsErrorMessage(action.error, t)}
          </Alert>
        )}
        {current.attention !== null && (
          <Alert color="orange">{t('conversations.conversation.attention')}</Alert>
        )}
        <Messages conversationId={current.id} onReply={current.listed ? setReplyTo : undefined} />
        <ReplyForm
          conversationId={current.id}
          blocked={current.listed ? undefined : t('conversations.reply.notListed')}
          replyTo={current.listed ? replyTo : undefined}
          onCancelReply={() => setReplyTo(undefined)}
        />
      </Stack>
    );
  }

  return (
    <Stack>
      <Anchor component={Link} to="/conversations" size="sm">
        {t('conversations.conversation.back')}
      </Anchor>
      {content}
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
      search: 'Поиск',
      business: 'Бизнес',
      whatsapp: 'WhatsApp',
      watchdog: 'Сторож и сверка',
    },
    // One entry per setting of SETTINGS (@amin/contracts), by its key: `search.cacheMinutes` is
    // `items.search.cacheMinutes`. A test checks that every setting has its label and hint.
    items: {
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
    reset: 'Сбросить',
    edit: {
      open: 'Изменить',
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

Run: `pnpm vitest run apps/admin/src/pages/conversation-refresh.spec.tsx apps/admin/src/pages/conversations-page.spec.tsx apps/admin/src/pages/conversation-profile.spec.tsx`

Expected: PASS. `Test Files  3 passed (3)` и `Tests  17 passed (17)`.

- [ ] **Step 5: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Test Files  193 passed (193)` и `Tests  2375 passed (2375)`; в выводе сборки `conversation-page-….js` — около 13.4 kB, `conversations-page-….js` — около 15.9 kB (размеры для сведения; расхождение в сотых — не повод останавливаться).

- [ ] **Step 6: Коммит**

```bash
git add apps/admin/src/conversations/refresh-button.tsx apps/admin/src/api/conversations.ts apps/admin/src/conversations/use-conversations.ts apps/admin/src/pages/conversations-page.tsx apps/admin/src/pages/conversation-page.tsx apps/admin/src/i18n/ru.ts apps/admin/src/pages/conversation-refresh.spec.tsx
git commit -m "feat(admin): «Обновить» in the conversation and above the list, with the counts" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Run: `git status --short`

Expected: пустой вывод.


### Task 6: Сигнал о потерянных сообщениях

Если событие `message.any` чата номера из списка обработано, а сообщения в переписке нет, это видно. `whatsapp.contacts` (раз в 10 минут) первым делом, только по базе, считает такие сообщения за сутки (`LostMessages.countListed`: написанные после подключения, по одному на сообщение; квитанции, правки, удаления и реакции — другие виды событий и не считаются) и при числе больше 0 пишет одну строку `whatsapp messages not stored` с `{ lost }`; сбой подсчёта не роняет запуск. «Каналы» показывают то же число предупреждением с подсказкой нажать «Обновить» (`GET /api/channels/whatsapp/losses`, администратор, как весь раздел; админка спрашивает раз в минуту, пока страница открыта). Число не хранится: столбца и миграции нет. Прежние тесты `whatsapp.contacts`, «Каналов» и их API запускаются вместе: прежнее поведение не меняется (без потерь — ни строки, ни предупреждения; ответ `GET /api/channels/whatsapp` прежний).

**Files:**
- Modify: `packages/contracts/src/channels.ts` (весь файл: `WhatsAppLossesSchema`), `apps/api/src/channels/whatsapp/whatsapp-contacts-sync.ts` (весь файл: `#reportLost`), `apps/api/src/channels/channels.controller.ts` (весь файл: `GET losses`), `apps/api/src/channels/channels-web.module.ts` (весь файл: `LostMessages`), `apps/admin/src/api/channels.ts` (весь файл), `apps/admin/src/channels/use-whatsapp.ts` (весь файл: `useWhatsAppLosses`), `apps/admin/src/pages/channels-page.tsx` (весь файл: `LostMessagesNotice`), `apps/admin/src/i18n/ru.ts` (весь файл: `channels.whatsapp.lostMessages`)
- Test: `apps/api/test/whatsapp-losses.int-spec.ts` (новый), `apps/admin/src/pages/channels-losses.spec.tsx` (новый)

**Interfaces:**
- Consumes: `LostMessages.countListed` (задача 1).
- Produces: `WhatsAppLossesSchema { lostMessages }`, `GET /api/channels/whatsapp/losses`, `getWhatsAppLosses`, `useWhatsAppLosses`, `LOSSES_POLL_MS = 60_000`; `WhatsAppContactsSync` — необязательный последний параметр `LostMessages`.

- [ ] **Step 1: Написать падающие тесты**

Создайте `apps/api/test/whatsapp-losses.int-spec.ts`:

```ts
import { randomUUID } from 'node:crypto';
import { WhatsAppLossesSchema } from '@amin/contracts';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { eq, inArray } from 'drizzle-orm';
import type { PinoLogger } from 'nestjs-pino';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { LostMessages } from '../src/channels/whatsapp/lost-messages.js';
import { WhatsAppContacts } from '../src/channels/whatsapp/whatsapp-contacts.js';
import { WhatsAppContactsSync } from '../src/channels/whatsapp/whatsapp-contacts-sync.js';
import type { Db } from '../src/db/client.js';
import { DATABASE } from '../src/db/database.module.js';
import { channelEvents, settings, whatsappContacts, whatsappSession } from '../src/db/schema.js';
import { SettingsService } from '../src/settings/settings.service.js';
import { signIn, type SignedInManager } from './support/auth.js';
import { createTestApp } from './support/create-test-app.js';
import { FakeWahaServer } from './support/fake-waha-server.js';
import { wamessage } from './support/waha-events.js';

const API_KEY = 'test-waha-api-key-0123456789abcdef01234';
/** Numbers of this file: tests of other files never list them. */
const tail = () => String(Math.floor(Math.random() * 1e8)).padStart(8, '0');
const numberOf = () => `9963${tail()}`;
const lidOf = () => `22${tail()}${tail()}`.slice(0, 15);

/** The messages of the listed chats lost within the last day (stage 3, part 4c). */
describe('the lost messages of the listed chats', () => {
  const waha = new FakeWahaServer();
  let app: NestFastifyApplication;
  let db: Db;
  let admin: SignedInManager;
  let manager: SignedInManager;
  let contacts: WhatsAppContacts;
  const events: string[] = [];
  const numbers: string[] = [];

  /** A listed number with one message from the phone, by its LID, that came to nothing. */
  const lostMessage = async () => {
    const number = numberOf();
    const lid = lidOf();
    numbers.push(number);
    await db
      .insert(settings)
      .values({ key: 'whatsapp.allowedNumbers', value: [number] })
      .onConflictDoUpdate({ target: settings.key, set: { value: [number] } });
    await contacts.save({ number, lid, preexisting: false });
    await contacts.markConnected(new Date(Date.now() - 60 * 60_000));
    const [row] = await db
      .insert(channelEvents)
      .values({
        channel: 'whatsapp',
        sourceId: `evt_${randomUUID()}`,
        event: 'message.any',
        payload: {
          timestamp: Date.now(),
          payload: { ...wamessage({ chat: `${lid}@lid`, fromMe: true }), to: null },
        },
        processedAt: new Date(),
      })
      .returning({ id: channelEvents.id });
    events.push(row!.id);
    return { number, lid };
  };

  beforeAll(async () => {
    const base = await waha.start();
    app = await createTestApp({ env: { WAHA_URL: base, WAHA_API_KEY: API_KEY } });
    db = app.get<Db>(DATABASE);
    contacts = new WhatsAppContacts(db);
    admin = await signIn(app, { role: 'admin' });
    manager = await signIn(app, { role: 'manager' });
  });

  afterEach(async () => {
    if (events.length > 0) await db.delete(channelEvents).where(inArray(channelEvents.id, events));
    if (numbers.length > 0) {
      await db.delete(whatsappContacts).where(inArray(whatsappContacts.number, numbers));
    }
    await db.delete(whatsappSession).where(eq(whatsappSession.name, 'default'));
    await db.delete(settings).where(eq(settings.key, 'whatsapp.allowedNumbers'));
    events.length = 0;
    numbers.length = 0;
  });

  afterAll(async () => {
    await app.close();
    await waha.stop();
  });

  it('counts them for the «Каналы» section, to administrators only', async () => {
    const get = (as: SignedInManager) =>
      app.inject({
        method: 'GET',
        url: '/api/channels/whatsapp/losses',
        headers: { cookie: as.cookie },
      });
    expect(WhatsAppLossesSchema.parse((await get(admin)).json())).toEqual({ lostMessages: 0 });

    await lostMessage();

    expect((await get(admin)).json()).toEqual({ lostMessages: 1 });
    expect((await get(manager)).statusCode).toBe(403);
  });

  it('writes one line with their count when whatsapp.contacts runs, and nothing of the chat', async () => {
    const { number, lid } = await lostMessage();
    const lines: { fields: Record<string, unknown>; message: string }[] = [];
    const logger = {
      info: (fields: Record<string, unknown>, message: string) => lines.push({ fields, message }),
      warn: (fields: Record<string, unknown>, message: string) => lines.push({ fields, message }),
    } as unknown as PinoLogger;
    const current = new SettingsService(
      { load: () => Promise.resolve([{ key: 'whatsapp.allowedNumbers', value: [number] }]) },
      { warn: () => undefined },
    );
    const sync = new WhatsAppContactsSync(
      null,
      contacts,
      current,
      logger,
      undefined,
      new LostMessages(db, current, contacts),
    );

    await sync.run();

    expect(lines.filter((line) => line.message === 'whatsapp messages not stored')).toEqual([
      { message: 'whatsapp messages not stored', fields: { lost: 1 } },
    ]);
    expect(JSON.stringify(lines)).not.toContain(number);
    expect(JSON.stringify(lines)).not.toContain(lid);
  });
});
```

Создайте `apps/admin/src/pages/channels-losses.spec.tsx`:

```tsx
import { screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mockFetch } from '../test/fetch-mock.js';
import { MANAGER, renderApp } from '../test/render-app.js';

const WORKING = { configured: true, session: 'WORKING', connectedAt: '2026-10-10T08:00:00.000Z' };

/** The lost messages in the «Каналы» section (stage 3, part 4c). */
describe('the lost messages of WhatsApp', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('tells the administrator how many messages were lost and how to bring them back', async () => {
    const api = mockFetch();
    api.on('GET', '/auth/me', { status: 200, body: MANAGER });
    api.on('GET', '/channels/whatsapp', { status: 200, body: WORKING });
    api.on('GET', '/channels/whatsapp/losses', { status: 200, body: { lostMessages: 6 } });
    renderApp('/channels');

    expect(
      await screen.findByText(
        'За последние сутки не сохранено сообщений: 6. Откройте «Диалоги» и нажмите «Обновить».',
      ),
    ).toBeInTheDocument();
  });

  it('says nothing while none were lost', async () => {
    const api = mockFetch();
    api.on('GET', '/auth/me', { status: 200, body: MANAGER });
    api.on('GET', '/channels/whatsapp', { status: 200, body: WORKING });
    api.on('GET', '/channels/whatsapp/losses', { status: 200, body: { lostMessages: 0 } });
    renderApp('/channels');

    expect(await screen.findByText('Работает')).toBeInTheDocument();
    expect(screen.queryByText(/не сохранено сообщений/)).not.toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `pnpm vitest run apps/api/test/whatsapp-losses.int-spec.ts apps/admin/src/pages/channels-losses.spec.tsx apps/api/test/whatsapp-contacts-sync.int-spec.ts apps/api/test/channels-api.int-spec.ts apps/admin/src/pages/channels-page.spec.tsx`

Expected: FAIL. `Test Files  2 failed | 3 passed (5)` и `Tests  3 failed | 46 passed (49)`: `tells the administrator how many messages were lost …` (`Unable to find an element with the text: За последние сутки не сохранено сообщений: 6. …`), `counts them for the «Каналы» section, to administrators only` (`Cannot read properties of undefined (reading 'parse')`: `WhatsAppLossesSchema` ещё нет), `writes one line with their count when whatsapp.contacts runs …` (`expected [] to deeply equal [ { …(2) } ]`); `says nothing while none were lost` и прежние файлы проходят.

- [ ] **Step 3: Написать реализацию**

Замените содержимое `packages/contracts/src/channels.ts` целиком на:

```ts
import * as z from 'zod';

/*
 * The «Каналы» section (spec, section 9; stage 3, part 3): the state of WhatsApp, its QR code to
 * pair the number, and the restart and the unlinking of the session. Administrators only. Nothing
 * of the connected account is shown: not its number, not its name.
 */

/**
 * The state of the WhatsApp session: WAHA's own statuses, `none` — WAHA has no session yet (the
 * button «Подключить» creates it), `unavailable` — WAHA did not answer. PASSKEY_* — pairing by a
 * passkey, which the platform does not use.
 */
export const WHATSAPP_SESSION_STATES = [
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
export type WhatsAppSessionState = (typeof WHATSAPP_SESSION_STATES)[number];

export const WhatsAppChannelSchema = z.object({
  /**
   * WAHA's address and key and the key of its webhooks are set on the server: without them there
   * is no session to show and no button works.
   */
  configured: z.boolean(),
  session: z.enum(WHATSAPP_SESSION_STATES),
  /** When the session first worked with the number linked now; null before. ISO 8601. */
  connectedAt: z.iso.datetime({ offset: true }).nullable(),
});
export type WhatsAppChannel = z.infer<typeof WhatsAppChannelSchema>;

/**
 * `GET /api/channels/whatsapp/losses` (stage 3, part 4c): how many messages of the listed chats
 * were lost within the last day — WAHA's event came and was processed, no message came of it. More
 * than none: «Обновить» in the «Диалоги» section brings them back.
 */
export const WhatsAppLossesSchema = z.object({ lostMessages: z.int().min(0) });
export type WhatsAppLosses = z.infer<typeof WhatsAppLossesSchema>;

/** The largest QR image the panel takes: WAHA's are ~5 KB. */
export const QR_IMAGE_MAX_LENGTH = 200_000;

/** The QR code to scan in WhatsApp («Связанные устройства»): a PNG as a `data:` URL. */
export const WhatsAppQrSchema = z.object({
  image: z
    .string()
    .max(QR_IMAGE_MAX_LENGTH)
    .regex(/^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/),
});
export type WhatsAppQr = z.infer<typeof WhatsAppQrSchema>;

/** The codes of the section's refusals, for the panel's messages. */
export const ChannelsErrorCode = {
  /** 409: WAHA is not configured on the server. */
  notConfigured: 'CHANNEL_NOT_CONFIGURED',
  /** 424: WAHA did not answer, or refused. */
  unavailable: 'CHANNEL_UNAVAILABLE',
  /** 409: the session is not waiting for a QR code to be scanned. */
  noQr: 'CHANNEL_NO_QR',
} as const;
```

Замените содержимое `apps/api/src/channels/whatsapp/whatsapp-contacts-sync.ts` целиком на:

```ts
import { Inject, Injectable, Optional } from '@nestjs/common';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import { SettingsService } from '../../settings/settings.service.js';
import { LostMessages } from './lost-messages.js';
import type { WahaClient } from './waha-client.js';
import { WAHA_CLIENT } from './waha.providers.js';
import { WhatsAppContacts } from './whatsapp-contacts.js';
import { WhatsAppProfiles } from './whatsapp-profiles.js';

/** The longest one run asks WAHA for: within the worker's 20 s to stop. */
export const CONTACTS_SYNC_TIMEOUT_MS = 15_000;
/** What the WAHA calls of one listed number may take: a slow number does not eat the others' time. */
export const CONTACTS_SYNC_NUMBER_TIMEOUT_MS = 8_000;

/**
 * `whatsapp.contacts` (stage 3, part 3): learns from WAHA what the listed numbers need, and only
 * for them — the owner's own contacts and chats are never listed or read (stage 3 plan, section 2:
 * `preexisting` for the allowed numbers only). For each number of the allow-list as stored now:
 *
 * - its LID (`GET /api/{session}/lids/pn/{number}@c.us`), so the webhook admits its chat by LID;
 * - whether the chat has a message from before the session's first moment (one message asked
 *   for, none read): `preexisting` — a conversation it starts is a manager's. Asked once per
 *   number; the mark stays. The first run to find the session working records that moment if the
 *   webhook of the session's WORKING did not.
 *
 * Numbers taken off the list are forgotten first, whatever WAHA says, and again at the end with
 * the list as stored then: a number taken off during the run is not left behind until the next one
 * (stage 3, part 5). Nothing is asked while WAHA is not configured, does not answer (the watchdog
 * reports WAHA itself) or the session does not work: the next run, or the session's working again,
 * tries. The log names counts only. One failing WAHA call fails that number only.
 *
 * Then, while the session works, the WhatsApp profiles of the listed numbers that are due
 * (WhatsAppProfiles: names and picture, once a day at most; stage 3, live fixes) — a courtesy
 * whose failures never fail the run.
 *
 * First of all, from the database alone: how many messages of the listed chats were lost within the
 * last day (LostMessages: an event processed, no message of it — stage 3, part 4c). More than none
 * is one line of the log with the count (the «Каналы» section shows it too); never a failure of the
 * run.
 */
@Injectable()
export class WhatsAppContactsSync {
  constructor(
    @Inject(WAHA_CLIENT) private readonly client: WahaClient | null,
    private readonly contacts: WhatsAppContacts,
    private readonly settings: SettingsService,
    @InjectPinoLogger(WhatsAppContactsSync.name) private readonly logger: PinoLogger,
    @Optional() private readonly profiles?: WhatsAppProfiles,
    @Optional() private readonly lost?: LostMessages,
  ) {}

  async run(): Promise<void> {
    const numbers = await this.settings.current('whatsapp.allowedNumbers');
    let removed = await this.contacts.keepOnly(numbers);
    await this.#reportLost();
    if (this.client === null) {
      this.logger.info({ removed }, 'whatsapp contacts not resolved: WAHA is not configured');
      return;
    }
    const signal = AbortSignal.timeout(CONTACTS_SYNC_TIMEOUT_MS);
    let session: Awaited<ReturnType<WahaClient['session']>>;
    try {
      session = await this.client.session(signal);
    } catch {
      this.logger.info({ removed }, 'whatsapp contacts not resolved: WAHA did not answer');
      return;
    }
    if (session?.status !== 'WORKING') {
      this.logger.info(
        { removed, session: session?.status ?? 'none' },
        'whatsapp contacts not resolved: the session does not work',
      );
      return;
    }
    // A second writer of the moment of connection: if the webhook of the session's WORKING was
    // lost, messages wait for it (WahaEventReader) and the first run to find the session working
    // records it. The first moment recorded stays.
    if ((await this.contacts.connectedAt()) === undefined) {
      await this.contacts.markConnected(new Date());
    }
    const connectedAt = await this.contacts.connectedAt();
    const known = new Map((await this.contacts.all()).map((row) => [row.number, row]));
    let lids = 0;
    let failed = 0;
    for (const number of numbers) {
      try {
        const own = AbortSignal.timeout(CONTACTS_SYNC_NUMBER_TIMEOUT_MS);
        const lid = await this.client.lidOf(number, own);
        let preexisting = known.get(number)?.preexisting ?? null;
        if (preexisting === null && connectedAt !== undefined) {
          // GOWS may keep a 1:1 chat under the LID: both names of the chat are asked. A chat WAHA
          // does not know has no history (the client answers false for a 404).
          preexisting = await this.client.hasMessageBefore(`${number}@c.us`, connectedAt, own);
          if (!preexisting && lid !== null) {
            preexisting = await this.client.hasMessageBefore(`${lid}@lid`, connectedAt, own);
          }
        }
        await this.contacts.save({ number, lid, preexisting });
        if (lid !== null) lids += 1;
      } catch {
        // The number is never logged, nor the error (it may carry the address asked): the next
        // number goes on, and the run fails at the end so the job is tried again.
        failed += 1;
      }
    }
    // The list as stored now: a number taken off while WAHA was asked goes now, and its profile is
    // not asked about.
    const current = await this.settings.current('whatsapp.allowedNumbers');
    removed += await this.contacts.keepOnly(current);
    await this.profiles?.refresh(current);
    if (failed > 0) {
      this.logger.warn(
        { numbers: numbers.length, lids, removed, failed },
        'whatsapp contacts partly resolved',
      );
      throw new Error(`whatsapp contacts: ${failed} of ${numbers.length} numbers failed`);
    }
    this.logger.info({ numbers: numbers.length, lids, removed }, 'whatsapp contacts resolved');
  }

  /** One line with the count of the messages lost within the last day, when there are any. */
  async #reportLost(): Promise<void> {
    let lost: number;
    try {
      lost = (await this.lost?.countListed()) ?? 0;
    } catch {
      // The count is a courtesy: the run goes on (the database error says nothing of a number).
      return;
    }
    if (lost > 0) this.logger.warn({ lost }, 'whatsapp messages not stored');
  }
}
```

Замените содержимое `apps/api/src/channels/channels.controller.ts` целиком на:

```ts
import {
  ChannelsErrorCode,
  type WhatsAppChannel,
  type WhatsAppLosses,
  type WhatsAppQr,
} from '@amin/contracts';
import {
  Controller,
  ForbiddenException,
  Get,
  HttpCode,
  HttpException,
  HttpStatus,
  Post,
} from '@nestjs/common';
import type { AuthContext } from '../auth/auth-context.js';
import { CurrentAuth, Roles } from '../auth/auth.decorators.js';
import { ActorNotAdminError } from '../managers/manager-accounts.service.js';
import { LostMessages } from './whatsapp/lost-messages.js';
import {
  NoQrError,
  type SessionAction,
  WhatsAppNotConfiguredError,
  WhatsAppSessionAdmin,
  WhatsAppUnavailableError,
} from './whatsapp/whatsapp-session-admin.js';

/** The refusals of the section in the API's error shape, with codes the panel translates. */
function toHttpError(error: unknown): unknown {
  if (error instanceof ActorNotAdminError) return new ForbiddenException(error.message);
  if (error instanceof WhatsAppNotConfiguredError) {
    return new HttpException(error.message, HttpStatus.CONFLICT, {
      errorCode: ChannelsErrorCode.notConfigured,
    });
  }
  if (error instanceof NoQrError) {
    return new HttpException(error.message, HttpStatus.CONFLICT, {
      errorCode: ChannelsErrorCode.noQr,
    });
  }
  if (error instanceof WhatsAppUnavailableError) {
    // A 4xx, so its code reaches the panel (a 5xx is answered as an internal error); the message
    // names WAHA's operation and status, never an address or the account.
    return new HttpException(error.message, HttpStatus.FAILED_DEPENDENCY, {
      errorCode: ChannelsErrorCode.unavailable,
    });
  }
  return error;
}

/** The «Каналы» section: administrators only. */
@Controller('channels/whatsapp')
@Roles('admin')
export class ChannelsController {
  constructor(
    private readonly whatsapp: WhatsAppSessionAdmin,
    private readonly lost: LostMessages,
  ) {}

  @Get()
  state(): Promise<WhatsAppChannel> {
    return this.whatsapp.state();
  }

  /** The messages of the listed chats lost within the last day (stage 3, part 4c): a count. */
  @Get('losses')
  async losses(): Promise<WhatsAppLosses> {
    return { lostMessages: await this.lost.countListed() };
  }

  @Get('qr')
  async qr(): Promise<WhatsAppQr> {
    try {
      return await this.whatsapp.qr();
    } catch (error) {
      throw toHttpError(error);
    }
  }

  @Post('start')
  @HttpCode(HttpStatus.OK)
  start(@CurrentAuth() auth: AuthContext): Promise<WhatsAppChannel> {
    return this.#act(auth, 'start');
  }

  @Post('restart')
  @HttpCode(HttpStatus.OK)
  restart(@CurrentAuth() auth: AuthContext): Promise<WhatsAppChannel> {
    return this.#act(auth, 'restart');
  }

  @Post('logout')
  @HttpCode(HttpStatus.OK)
  logout(@CurrentAuth() auth: AuthContext): Promise<WhatsAppChannel> {
    return this.#act(auth, 'logout');
  }

  async #act(auth: AuthContext, action: SessionAction): Promise<WhatsAppChannel> {
    try {
      return await this.whatsapp.act(auth.manager, action);
    } catch (error) {
      throw toHttpError(error);
    }
  }
}
```

Замените содержимое `apps/api/src/channels/channels-web.module.ts` целиком на:

```ts
import { Module } from '@nestjs/common';
import { AlertsController } from './alerts.controller.js';
import { ChannelAlerts } from './channel-alerts.js';
import type { ChannelIntake } from './channel-intake.js';
import { ChannelsController } from './channels.controller.js';
import { DroppedChannelEvents } from './dropped-channel-events.js';
import { EventShapes } from './whatsapp/event-shapes.js';
import { EventShapesController } from './whatsapp/event-shapes.controller.js';
import { LidDirectory } from './whatsapp/lid-directory.js';
import { LostMessages } from './whatsapp/lost-messages.js';
import { WahaIntake } from './whatsapp/waha-intake.js';
import { wahaClientProvider } from './whatsapp/waha.providers.js';
import { WhatsAppContacts } from './whatsapp/whatsapp-contacts.js';
import { WhatsAppSessionAdmin } from './whatsapp/whatsapp-session-admin.js';
import { WebhookController } from './webhook.controller.js';
import { CHANNEL_INTAKES, WebhookReceiver } from './webhook-receiver.js';

/**
 * The channels in the web role: their webhooks (spec, section 3, module `channels`), the
 * «Каналы» section (with the count of lost messages, LostMessages; part 4c) and the alerts of the
 * watchdog (`/api/alerts`). WhatsApp comes through WAHA; a
 * new channel adds its intake to CHANNEL_INTAKES. The capture of the shapes of WAHA's webhooks
 * (EventShapes) serves the check on the live number: off unless switched on from the server.
 * The database, the queue and the settings come from their global modules.
 */
@Module({
  controllers: [WebhookController, ChannelsController, AlertsController, EventShapesController],
  providers: [
    ChannelAlerts,
    wahaClientProvider,
    WhatsAppSessionAdmin,
    WhatsAppContacts,
    LidDirectory,
    LostMessages,
    WahaIntake,
    DroppedChannelEvents,
    EventShapes,
    {
      provide: CHANNEL_INTAKES,
      inject: [WahaIntake],
      useFactory: (whatsapp: WahaIntake): ChannelIntake[] => [whatsapp],
    },
    WebhookReceiver,
  ],
})
export class ChannelsWebModule {}
```

Замените содержимое `apps/admin/src/api/channels.ts` целиком на:

```ts
import {
  type WhatsAppChannel,
  WhatsAppChannelSchema,
  type WhatsAppLosses,
  WhatsAppLossesSchema,
  type WhatsAppQr,
  WhatsAppQrSchema,
} from '@amin/contracts';
import { apiRequest } from './client.js';

/** What an administrator does to the WhatsApp session. */
export type WhatsAppAction = 'start' | 'restart' | 'logout';

export function getWhatsApp(signal?: AbortSignal): Promise<WhatsAppChannel> {
  return apiRequest('/channels/whatsapp', { schema: WhatsAppChannelSchema, signal });
}

export function getWhatsAppQr(signal?: AbortSignal): Promise<WhatsAppQr> {
  return apiRequest('/channels/whatsapp/qr', { schema: WhatsAppQrSchema, signal });
}

export function actOnWhatsApp(action: WhatsAppAction): Promise<WhatsAppChannel> {
  return apiRequest(`/channels/whatsapp/${action}`, {
    method: 'POST',
    schema: WhatsAppChannelSchema,
  });
}

/** How many messages of the listed chats were lost within the last day. */
export function getWhatsAppLosses(signal?: AbortSignal): Promise<WhatsAppLosses> {
  return apiRequest('/channels/whatsapp/losses', { schema: WhatsAppLossesSchema, signal });
}
```

Замените содержимое `apps/admin/src/channels/use-whatsapp.ts` целиком на:

```ts
import type { WhatsAppSessionState } from '@amin/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  actOnWhatsApp,
  getWhatsApp,
  getWhatsAppLosses,
  getWhatsAppQr,
  type WhatsAppAction,
} from '../api/channels.js';

export const WHATSAPP_KEY = ['channels', 'whatsapp'] as const;
const QR_KEY = ['channels', 'whatsapp', 'qr'] as const;
const LOSSES_KEY = ['channels', 'whatsapp', 'losses'] as const;
/** The count of lost messages is asked again this often while the page is open. */
export const LOSSES_POLL_MS = 60_000;

/** While the session is on its way (starting, waiting for the QR code), it is asked often. */
export const WHATSAPP_POLL_MS = 3_000;
/**
 * While WAHA does not answer, less often: a gateway that is down stays down for minutes (stage 3,
 * part 3 «Переносы»), and every question to it waits for its timeout.
 */
export const UNAVAILABLE_POLL_MS = 15_000;
/** WhatsApp changes the QR code about every 20 s: a fresh one is asked for sooner. */
export const QR_POLL_MS = 15_000;

/** States that end on their own: the page follows them. */
const MOVING: readonly WhatsAppSessionState[] = [
  'STARTING',
  'SCAN_QR_CODE',
  'PASSKEY_REQUIRED',
  'PASSKEY_CONFIRMATION_REQUIRED',
];

/** How often the state is asked again in this state of the session; false: not on its own. */
export function whatsAppPollInterval(session: WhatsAppSessionState | undefined): number | false {
  if (session === 'unavailable') return UNAVAILABLE_POLL_MS;
  return session !== undefined && MOVING.includes(session) ? WHATSAPP_POLL_MS : false;
}

export function useWhatsApp() {
  return useQuery({
    queryKey: WHATSAPP_KEY,
    queryFn: ({ signal }) => getWhatsApp(signal),
    refetchInterval: (query) => whatsAppPollInterval(query.state.data?.session),
  });
}

/** The QR code, only while the session waits for it. */
export function useWhatsAppQr(waiting: boolean) {
  return useQuery({
    queryKey: QR_KEY,
    queryFn: ({ signal }) => getWhatsAppQr(signal),
    enabled: waiting,
    refetchInterval: waiting ? QR_POLL_MS : false,
    // An old QR code no longer pairs: never shown from the cache once the session moved on.
    gcTime: 0,
  });
}

export function useWhatsAppAction() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (action: WhatsAppAction) => actOnWhatsApp(action),
    onSuccess: (state) => {
      client.setQueryData(WHATSAPP_KEY, state);
    },
  });
}

/** The messages of the listed chats lost within the last day (stage 3, part 4c). */
export function useWhatsAppLosses() {
  return useQuery({
    queryKey: LOSSES_KEY,
    queryFn: ({ signal }) => getWhatsAppLosses(signal),
    refetchInterval: LOSSES_POLL_MS,
  });
}
```

Замените содержимое `apps/admin/src/pages/channels-page.tsx` целиком на:

```tsx
import type { WhatsAppChannel, WhatsAppSessionState } from '@amin/contracts';
import {
  Alert,
  Badge,
  Button,
  Card,
  Center,
  Group,
  Image,
  Loader,
  Modal,
  Stack,
  Text,
  Title,
} from '@mantine/core';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { errorMessage } from '../api/error-message.js';
import { channelsErrorMessage } from '../channels/channels-error.js';
import {
  useWhatsApp,
  useWhatsAppAction,
  useWhatsAppLosses,
  useWhatsAppQr,
} from '../channels/use-whatsapp.js';
import { formatDateTime } from '../format.js';

const STATE_COLOR: Record<WhatsAppSessionState, string> = {
  none: 'gray',
  unavailable: 'red',
  STOPPED: 'gray',
  STARTING: 'blue',
  SCAN_QR_CODE: 'yellow',
  PASSKEY_REQUIRED: 'yellow',
  PASSKEY_CONFIRMATION_REQUIRED: 'yellow',
  WORKING: 'green',
  FAILED: 'red',
};

/** States from which «Подключить» starts the session (creating it first if WAHA has none). */
const STARTABLE: readonly WhatsAppSessionState[] = ['none', 'STOPPED', 'FAILED'];
/** States of a session WAHA has: it can be restarted and its number unlinked. */
const EXISTING: readonly WhatsAppSessionState[] = [
  'STOPPED',
  'STARTING',
  'SCAN_QR_CODE',
  'PASSKEY_REQUIRED',
  'PASSKEY_CONFIRMATION_REQUIRED',
  'WORKING',
  'FAILED',
];

/** The QR code while the session waits for it, with what to do on the phone. */
function QrCode() {
  const { t } = useTranslation();
  const qr = useWhatsAppQr(true);
  return (
    <Stack gap="xs" align="flex-start">
      <Text>{t('channels.qr.howTo')}</Text>
      {qr.data !== undefined ? (
        <Image src={qr.data.image} alt={t('channels.qr.alt')} w={264} h={264} fit="contain" />
      ) : qr.isError ? (
        <Alert color="red" role="alert">
          {channelsErrorMessage(qr.error, t)}
        </Alert>
      ) : (
        <Loader aria-label={t('app.loading')} />
      )}
      <Text size="sm" c="dimmed">
        {t('channels.qr.refresh')}
      </Text>
    </Stack>
  );
}

/** The unlinking of the number is confirmed first: the phone's own WhatsApp drops the device. */
function UnlinkDialog({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const action = useWhatsAppAction();
  return (
    <Modal opened onClose={onClose} title={t('channels.unlink.title')}>
      <Stack>
        <Text>{t('channels.unlink.message')}</Text>
        {action.error && (
          <Alert color="red" role="alert">
            {channelsErrorMessage(action.error, t)}
          </Alert>
        )}
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>
            {t('channels.unlink.cancel')}
          </Button>
          <Button
            color="red"
            loading={action.isPending}
            onClick={() => action.mutate('logout', { onSuccess: onClose })}
          >
            {t('channels.unlink.submit')}
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}

/**
 * Messages of the listed chats lost within the last day (stage 3, part 4c): «Обновить» in the
 * «Диалоги» section brings them back. Nothing while there are none, or the count did not load.
 */
function LostMessagesNotice() {
  const { t } = useTranslation();
  const losses = useWhatsAppLosses();
  const count = losses.data?.lostMessages ?? 0;
  if (count === 0) return null;
  return (
    <Alert color="orange" role="status">
      {t('channels.whatsapp.lostMessages', { count })}
    </Alert>
  );
}

function WhatsAppCard({ channel }: { channel: WhatsAppChannel }) {
  const { t } = useTranslation();
  const action = useWhatsAppAction();
  const [unlinking, setUnlinking] = useState(false);
  const { session } = channel;
  return (
    <Card withBorder padding="lg">
      <Stack>
        <Group justify="space-between">
          <Title order={3}>{t('channels.whatsapp.title')}</Title>
          {channel.configured && (
            <Badge color={STATE_COLOR[session]} variant="light">
              {t(`channels.states.${session}`)}
            </Badge>
          )}
        </Group>
        {!channel.configured ? (
          <Alert color="gray">{t('channels.whatsapp.notConfigured')}</Alert>
        ) : (
          <>
            <Text>{t(`channels.hints.${session}`)}</Text>
            {channel.connectedAt !== null && (
              <Text size="sm" c="dimmed">
                {t('channels.whatsapp.connectedAt', { date: formatDateTime(channel.connectedAt) })}
              </Text>
            )}
            <LostMessagesNotice />
            {session === 'SCAN_QR_CODE' && <QrCode />}
            {action.error && (
              <Alert color="red" role="alert">
                {channelsErrorMessage(action.error, t)}
              </Alert>
            )}
            <Group>
              {STARTABLE.includes(session) && (
                <Button loading={action.isPending} onClick={() => action.mutate('start')}>
                  {t('channels.actions.start')}
                </Button>
              )}
              {EXISTING.includes(session) && (
                <Button
                  variant="default"
                  loading={action.isPending}
                  onClick={() => action.mutate('restart')}
                >
                  {t('channels.actions.restart')}
                </Button>
              )}
              {EXISTING.includes(session) && (
                <Button color="red" variant="light" onClick={() => setUnlinking(true)}>
                  {t('channels.actions.unlink')}
                </Button>
              )}
            </Group>
          </>
        )}
      </Stack>
      {unlinking && <UnlinkDialog onClose={() => setUnlinking(false)} />}
    </Card>
  );
}

/**
 * The «Каналы» section (spec, section 9): the state of WhatsApp, the QR code to pair the number,
 * restart and unlinking. Administrators only; loaded on first visit (app.tsx). While the session
 * is starting or waits for the QR code the state refreshes itself (useWhatsApp).
 */
export function ChannelsPage() {
  const { t } = useTranslation();
  const whatsapp = useWhatsApp();

  if (whatsapp.data === undefined && !whatsapp.isError) {
    return (
      <Center py="xl">
        <Loader aria-label={t('app.loading')} />
      </Center>
    );
  }
  if (whatsapp.data === undefined) {
    return (
      <Stack align="flex-start">
        <Alert color="red" role="alert">
          {errorMessage(whatsapp.error, t)}
        </Alert>
        <Button onClick={() => void whatsapp.refetch()}>{t('errors.retry')}</Button>
      </Stack>
    );
  }
  return (
    <Stack>
      <Stack gap={4}>
        <Title order={2}>{t('channels.title')}</Title>
        <Text c="dimmed">{t('channels.intro')}</Text>
      </Stack>
      <WhatsAppCard channel={whatsapp.data} />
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
      search: 'Поиск',
      business: 'Бизнес',
      whatsapp: 'WhatsApp',
      watchdog: 'Сторож и сверка',
    },
    // One entry per setting of SETTINGS (@amin/contracts), by its key: `search.cacheMinutes` is
    // `items.search.cacheMinutes`. A test checks that every setting has its label and hint.
    items: {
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
    reset: 'Сбросить',
    edit: {
      open: 'Изменить',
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

Run: `pnpm vitest run apps/api/test/whatsapp-losses.int-spec.ts apps/admin/src/pages/channels-losses.spec.tsx apps/api/test/whatsapp-contacts-sync.int-spec.ts apps/api/test/channels-api.int-spec.ts apps/admin/src/pages/channels-page.spec.tsx`

Expected: PASS. `Test Files  5 passed (5)` и `Tests  49 passed (49)`.

- [ ] **Step 5: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Test Files  195 passed (195)` и `Tests  2379 passed (2379)`.

- [ ] **Step 6: Коммит**

```bash
git add packages/contracts/src/channels.ts apps/api/src/channels/whatsapp/whatsapp-contacts-sync.ts apps/api/src/channels/channels.controller.ts apps/api/src/channels/channels-web.module.ts apps/admin/src/api/channels.ts apps/admin/src/channels/use-whatsapp.ts apps/admin/src/pages/channels-page.tsx apps/admin/src/i18n/ru.ts apps/api/test/whatsapp-losses.int-spec.ts apps/admin/src/pages/channels-losses.spec.tsx
git commit -m "feat(channels): count the messages lost within a day: a line of the log and the «Каналы» section" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Run: `git status --short`

Expected: пустой вывод.


### Task 7: Документы

README — «Обновить» и сигнал о потерях в разделе «Диалоги». Общий план этапа — строка 4c в разделе 4; в «Переносах из части 4b» — отметки, что повторная загрузка упавших файлов и возврат потерянных сообщений (шести сообщений 2026-10-12) закрываются кнопкой «Обновить»; новый подраздел «Переносы из части 4c (план)». Этот план — в папку этапа.

**Files:**
- Modify: `README.md` (весь файл), `docs/superpowers/plans/2026-10-09-stage-3/README.md` (весь файл)
- Create: `docs/superpowers/plans/2026-10-09-stage-3/04c-refresh.md` (этот план; кладёт координатор до выполнения задачи — исправленный после проверки текст)

**Interfaces:** нет (документы).

- [ ] **Step 1: Обновить документы**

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
- Группа «Поиск»: время на запрос к поставщику (3–120 с, по умолчанию 15), одновременных запросов к поставщику (1–10, 2), предел размера ответа (1–256 МиБ, 32), запросов к поставщикам на один поиск (1–30, 6), срок кеша поиска (0–60 мин, 5; 0 — без кеша), предложений для AI (1–20, 8). Первые три действуют в каждом запросе к поставщику (раздел «Поставщики»), запросы на поиск и срок кеша — в поиске (раздел «Поиск»), предложения для AI прочитает этап 4. Группа «Бизнес»: курс сома — сомов за единицу USD, EUR, RUB, KZT (у каждой валюты свой курс или никакого; от 0,0001 до 10 000, не больше четырёх знаков после запятой); по умолчанию курсов нет: справочную цену в сомах поиск покажет только для валюты с курсом. Группа «WhatsApp»: разрешённые номера (`whatsapp.allowedNumbers`) — до 20 номеров в международном формате, хранятся цифрами без `+` (`996555123456`; `PhoneNumberSchema` и `normalizePhoneNumber` в `packages/contracts/src/phone-numbers.ts`), каждый один раз; по умолчанию список пуст (раздел «Диалоги»). В форме админки номера вводятся по одному в строке, с `+`, пробелами, скобками и дефисами; повтор убирается, строка, которая не номер, называется по её номеру. Там же — возраст сообщения, старше которого AI не отвечает (`whatsapp.maxReplyAgeMinutes`, 1–1440 мин, по умолчанию 30), и темп номера (часть 6, раздел «Диалоги»): исходящих в минуту (`whatsapp.sendsPerMinute`, 1–30, 6), сообщений одному клиенту в час (`whatsapp.sendsPerContactHour`, 1–120, 20), пауза между исходящими одного диалога (`whatsapp.pauseSeconds`, 0–600 с, 5) и случайная добавка к ней (`whatsapp.pauseJitterSeconds`, 0–600 с, 5), минимум и предел «печатает» (`whatsapp.typingMinSeconds`, 0–30 с, 2; `whatsapp.typingMaxSeconds`, 0–60 с, 8; предел 0 — ответы без «печатает»). Группа «Сторож и сверка» (раздел «Диалоги»): порог тишины канала (0–1440 мин, по умолчанию 0 — не перезапускать из-за тишины), период сверки (1–60 мин, 5), сбоев отправки подряд до перезапуска сессии (1–20, 3). Остальные группы спецификации (AI, темп ответа и другие) добавят их части и этапы.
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

Файлы `.env` и `connections.md` не попадают в Git. Реальные токены и ключи нельзя вставлять в код, тесты, документы и сообщения коммитов.
```

Замените содержимое `docs/superpowers/plans/2026-10-09-stage-3/README.md` целиком на:

```markdown
# Этап 3. Каналы и диалоги — общий план

> **Порядок работы изменён:** для всех частей и этапов действует `docs/superpowers/PROCESS.md` (план применяется один раз, без черновой сборки и повторных прогонов). Где этот документ описывает иначе — верен `PROCESS.md`.

Дата: 2026-10-09. Спецификация: `docs/superpowers/specs/2026-10-05-travel-platform-design.md` (этап 3 из раздела 16; разделы 3 «Устройство системы», 4 «Общение», 8 «Каналы», 9 «Админка», 10 «Задачи очереди», 11 «Сбои», 12 «Безопасность», 17 «Открытые вопросы»). Факты о WAHA — `docs/discovery/07-channels-refresh.md` (разделы 2–4, 6) и `04-waha-research.md`.

Этот документ заменяет черновик `stage-3-draft/README.md` (2026-10-08): этап 2 слит (`main` 3504a5b), его итоговый код известен, и владелец принял решения, которые меняют состав этапа.

**Решения владельца (2026-10-09), обязательные для этапа:**

1. **Instagram отложен** и из этапа 3 убран целиком: ни кода, ни маршрутов, ни задач документации, ни шагов владельца. Интерфейс канала остаётся общим, чтобы Instagram (или официальный API WhatsApp) добавлялся позже новым адаптером и миграцией, без переделки остального.
2. **WhatsApp — только через WAHA** (неофициальный шлюз, привязка по QR). Meta Business API в этапе не используется.
3. **Тестовый номер — личный WhatsApp владельца.** Обязательное условие — **список разрешённых номеров** (настройка администратора, по умолчанию пуст). Обрабатываются и хранятся только сообщения от этих номеров и к ним. Всё остальное — другие чаты, группы, статусы, каналы и рассылки — отбрасывается при получении: не сохраняется, не пишется в журнал с текстом или номером в открытом виде, не ставится в очередь, остаётся без ответа. Проверка списка идёт до любой записи. То же — для `message.ack`, `message.edited`, `message.revoked` и `message.reaction` чатов не из списка. Рабочий номер турфирмы подключается только на этапе 6.
4. **Риск блокировки.** Осторожный темп и пределы из спецификации остаются. **Владелец принял риск блокировки своего личного номера на время проверки** (2026-10-09).

Порядок подготовки и выполнения частей — как в этапе 2 (`../2026-10-07-stage-2/README.md`, вводная часть; `../2026-10-06-stage-1/README.md`, разделы 6–8): план пишется сразу с полным кодом; автор один раз применяет его к чистой копии `main` задача за задачей (настоящие выводы команд — в плане); затем построчная проверка; исправления по ней вносятся только правкой текста плана, без повторного прогона; затем выполнение.

## 1. Результат этапа

В конце этапа 3:

- в Compose (локально и на сервере) работает шлюз WAHA: движок GOWS, образ закреплён по хешу, порт не опубликован, обращение — только из внутренней сети; к нему один раз по QR привязан личный номер владельца;
- в разделе «Настройки» администратор ведёт список разрешённых номеров WhatsApp; пока список пуст, не обрабатывается ни один чат;
- события чатов не из списка (личная переписка владельца, группы, статусы, каналы, рассылки, а также подтверждения, правки, удаления и реакции в таких чатах) отбрасываются при получении — в базе, очереди и журналах от них остаётся только счётчик по видам событий без номеров и текста;
- сообщения разрешённых номеров сохраняются: клиенты, их идентификаторы (номер и LID), диалоги, сообщения, вложения; повтор события не создаёт второе сообщение;
- менеджер в разделе «Диалоги» видит список диалогов и переписку в реальном времени (WebSocket), отвечает из админки, берёт диалог на себя, возвращает его AI, закрывает;
- исходящие уходят через очередь в порядке «прочитано → печатает → пауза → ответ → не в сети», с темпом и повторами — и только на разрешённые номера; статусы доставки и прочтения приходят событиями и видны в переписке;
- сообщение, отправленное владельцем с телефона в разрешённый чат, сохраняется и переводит диалог в режим `human`; правки и удаления отображаются;
- раздел «Каналы» (только `admin`) показывает состояние WhatsApp, QR-код для привязки, перезапуск и отвязку сессии;
- сторож канала замечает потерю сессии и ограничения WhatsApp и оповещает администраторов в админке; сверка добирает пропущенные webhook сообщения — только разрешённых чатов.

В этап 3 не входят: Instagram (отложен владельцем), Meta Business API, ответы AI (этап 4: режим `ai` существует, диалог новых контактов создаётся в нём, но ответа нет), расшифровка голосовых и понимание фото (этап 5: вложения только сохраняются и показываются), рабочий номер турфирмы, список номеров-исключений спецификации и режим «все чаты» (этап 6).

## 2. Что известно до плана

- **Этап 2 слит** (`main` 3504a5b, 1596 тестов): реестр настроек в коде с журналом и кешем (`SETTINGS`, `SettingsService`), раздел «Ошибки» с задачами `dead-letter`, режим проверки worker при выкладке (`AMIN_RELEASE_CHECK`), ленивые разделы админки (`lazySection`), очистка `cleanup.run` раз в 15 минут.
- **WAHA проверен запуском** (`07`, раздел 4): `gows-arm-2026.9.2` стартует за ~3 с, всё бесплатно (`tier: CORE`), сессия доходит до `SCAN_QR_CODE` за ~1 с, QR меняется каждые ~20 с, без сканирования через ~2,5 мин — `FAILED`. Память в покое — 250–390 МиБ. Номер не привязывался.
- **Новое в WAHA, полезное этапу:** API ограничений (`/capping`, `/timelock`, `me.reachoutTimelock`); заранее заданный идентификатор исходящего (`id` в запросах отправки, `GET /api/{session}/new-message-id`); ключи API на сессию с областями действия.
- **Хранение сессии в PostgreSQL:** WAHA создаёт базу на каждую сессию и требует права на создание баз (`07`, раздел 3.6).
- **Что меняет личный номер владельца.** Это не «чистый» тестовый номер, а аккаунт с личной перепиской, группами и контактами. Отсюда:
  - WAHA присылает webhook по **всем** чатам аккаунта; фильтр по номеру на стороне WAHA нет. Отбрасывать нужно в нашем обработчике, до записи (решения в разделе 3);
  - у WAHA есть своё хранилище: при привязке GOWS по умолчанию синхронизирует всю доступную историю, чаты и контакты (`07`, раздел 3.2). Для личного номера глубина синхронизации ставится минимальной, хранилище сообщений GOWS выключается, если сверке оно не нужно; что WAHA всё же хранит — проверяется в части 4 и записывается;
  - по умолчанию WAHA сам скачивает медиа всех чатов во временный каталог (`WAHA_EVENTS_DOWNLOAD_MEDIA`); для личного номера автоматическое скачивание выключается или ограничивается — способ выбирается в части 3 по OpenAPI и подтверждается в части 4;
  - журнал контейнера WAHA может содержать идентификаторы чатов — уровень журнала WAHA снижается, содержимое журнала проверяется в части 4;
  - пометка `preexisting` (спецификация, раздел 8: «backend загружает список уже существующих чатов») для личного номера означает весь список контактов владельца. Поэтому список чатов целиком не загружается: проверяются только чаты разрешённых номеров;
  - в каждом событии WAHA есть поле `me` — номер самого владельца; конверт события сохраняется без `me` и `environment`.
- **LID.** Входящее может прийти от `…@lid` вместо номера. Список разрешённых — номера; поэтому LID каждого разрешённого номера узнаётся заранее (`GET /api/{session}/lids/pn/{номер}`, worker, при изменении списка и при переходе сессии в `WORKING`) и хранится рядом. Событие с LID, которого нет среди известных, отбрасывается (проверка «закрыта по умолчанию»).
- **Сервер:** `amin-prod`, IP 23.88.122.57, адрес `23-88-122-57.sslip.io`. Архитектура процессора определяет тег WAHA; проверяется по `uname -m`.

## 3. Технические решения этапа

| Что | Решение | Почему |
| --- | --- | --- |
| Каналы этапа | Только WhatsApp через WAHA. Перечень каналов в коде — `CHANNELS = ['whatsapp']`, в базе — `text` с проверкой; новый канал — адаптер за общим интерфейсом и миграция, расширяющая проверки | Решения владельца 1 и 2; общий интерфейс — спецификация, раздел 8 |
| Список разрешённых номеров | Настройка `whatsapp.allowedNumbers` (группа «WhatsApp»): до 20 номеров цифрами международного формата, без `+`; по умолчанию пуст — не обрабатывается ни один чат. Появляется в части 1 вместе с полем в разделе «Настройки» | Решение владельца 3. В части 1, а не в части первого приёма: список должен существовать, проверяться тестами и быть заполнен владельцем до того, как появится любой путь записи; слой данных сам отказывает контактам не из списка (`ConversationsStore`), и это вторая линия на случай ошибки в приёме, сверке или импорте `preexisting` |
| Проверка списка | Две линии. Первая — обработчик webhook (части 2–3): подпись по сырому телу → разбор конверта (вид события, идентификаторы чата из `payload`) → сравнение с номерами списка и известными LID этих номеров → только после этого запись события и задачи. Вторая — `ContactAllowList` в слое данных: клиент, диалог и сообщение создаются только для контакта с номером из списка. Список и LID читаются из кеша процесса (не запрос к базе на каждое событие); изменение списка действует примерно через минуту | Проверка до любой записи; ошибка одной линии не открывает хранение |
| Отброшенное событие | Ответ 200 (иначе WAHA повторяет), ничего не пишется ни в базу, ни в очередь; в журнал — раз в минуту одна строка со счётчиками по видам событий, без номеров, идентификаторов чатов и текста. Тело запроса не попадает ни в журнал, ни в текст ошибки | Решение владельца 3 |
| Виды событий | Подписка — `message.any`, `message.ack`, `message.edited`, `message.revoked`, `message.reaction`, `session.status`. На уровне WAHA игнорируются статусы, группы, каналы и рассылки (`ignore` в конфигурации сессии) — первый фильтр; наш — второй, он отбрасывает `@g.us`, `@newsletter`, `@broadcast` и `status@broadcast` сам | Защита в глубину: настройка WAHA может не сработать или измениться при обновлении |
| Шлюз WhatsApp | WAHA `gows-<версия>` под архитектуру сервера, закреплён по хешу; обновление вручную | Спецификация, раздел 8; правило выкладки этапа 1 |
| Сеть WAHA | Без опубликованных портов; backend → `http://waha:3000`; webhook WAHA → `web` по внутренней сети, мимо Caddy | Спецификация, раздел 12 |
| Конфигурация WAHA | `WAHA_PRINT_QR=false`; `WAHA_PRESENCE_AUTO_ONLINE=False`; уровень журнала — `warn`; глубина синхронизации истории GOWS минимальная; автоматическое скачивание медиа выключено или ограничено (часть 3); имя устройства — по названию турфирмы (`config.client`) | QR в журнале позволяет привязать устройство; push-уведомления на телефоне; личная переписка не копируется в WAHA сверх необходимого |
| Ключ WAHA | Ключ с наименьшими правами для backend (сессия и нужные области), если создание сессии это позволяет; главный ключ — только в `.env` для обслуживания | `/api/server/environment` и `heapsnapshot` отдают секреты владельцу главного ключа |
| Сессия WAHA | Одна сессия `default`, создаётся backend по кнопке администратора с конфигурацией в коде (проверяется тестами): `client`, `ignore`, `webhooks` (HMAC, повторы), ограничение истории | Конфигурация не настраивается руками в панели WAHA |
| Хранение сессии | PostgreSQL: отдельная роль `waha` с `CREATEDB`, без суперпользователя, с пределом соединений; база сессии не входит в копии `deploy.sh` (в ней ключи привязанного устройства личного номера). Если WAHA упирается в предел соединений — том `/app/.sessions` | `07`, раздел 3.6; потеря сессии на этапе 3 — только повторное сканирование QR |
| Приём webhook | Отдельный публичный маршрут, без проверки `Origin`; подпись HMAC SHA-512 по сырому телу до разбора JSON; предел тела; затем проверка списка; затем в одной транзакции — сырое событие (`channel_events`, без `me` и `environment`) и задача `webhook.process`; ответ 200 | Спецификация, раздел 8 «Общее»; обработчик не делает внешних вызовов |
| Разбор событий | Схемы zod на каждое используемое событие, только документированные поля; неизвестное поле или форма — запись в «Ошибки» по id события, без текста и номера | Правило этапа 2 для ответов поставщиков; `_data` движка меняется без предупреждения |
| Идентичность клиента | `customer_identities` (`phone`, `lid`); клиент находится по любому из них; LID разрешённых номеров известен заранее | Спецификация, раздел 4 |
| Ключ сообщения | `messages.external_id` — идентификатор сообщения WhatsApp без приставки чата; уникальность по (`channel`, `external_id`) | Один чат приходит то с номером, то с LID |
| Исходящие | Запись `queued` и задача `message.send` в одной транзакции; идентификатор WAHA берётся заранее (`new-message-id`) и передаётся при каждом повторе. Перед отправкой — повторная проверка: номер всё ещё в списке, сообщение всё ещё `queued`, диалог в нужном режиме | Повтор задачи не создаёт второе сообщение; номер, удалённый из списка, перестаёт получать ответы |
| Темп | Паузы «печатает» и интервалы между сообщениями — временем старта задачи (`startAfter`), не ожиданием внутри; пределы в минуту и на контакт в час — настройками группы «WhatsApp»; стартовые значения консервативные (спецификация, вопрос 7) | Задача не держит worker и укладывается в `stop_grace_period` 20 с |
| Порядок | События и отправки одного диалога — по одной (ключ — чат), разные диалоги — параллельно | Сообщения клиента и ответы не перемешиваются |
| Режим диалога | `ai` ↔ `human` — функциями `ConversationModes` с блокировкой строки диалога; сообщение менеджера (из админки или с телефона) переводит в `human` и отменяет неотправленный ответ AI (`cancelled`) | Спецификация, раздел 11 |
| Обновления в админке | WebSocket в web; worker сообщает об изменениях через `LISTEN/NOTIFY`; после переподключения админка перечитывает данные | Без внешнего брокера |
| Вложения | `media.fetch` сразу по событию, потоком в хранилище, с пределом размера и таймаутом; ссылка в админке — короткоживущая | WAHA хранит файл минуты |
| Сторож и сверка | `channel.watchdog` раз в минуту (статус сессии, `/capping`, `/timelock`, время последнего события); `channel.reconcile` — последние сообщения **только чатов разрешённых номеров**, ограниченное окно | Спецификация, раздел 8; общий список чатов личного номера не запрашивается |

## 4. Части этапа

| № | Часть | Что появится | Подробный план |
| --- | --- | --- | --- |
| 1 | Диалоги: данные и разрешённые номера | Настройка `whatsapp.allowedNumbers` и её поле в разделе «Настройки»; таблицы `customers`, `customer_identities`, `conversations`, `messages`, `attachments`, `channel_events`; `ContactAllowList`; `ConversationsStore` (сообщение клиента и сообщение с телефона без дублей, только для номеров из списка); `MessageChanges` (правка с историей, удаление, статусы только вперёд); `ConversationModes` (взять, вернуть AI, закрыть, прочитано; отмена неотправленных ответов AI); очистка `channel_events` старше 30 дней | `01-conversations-data.md` — готов |
| 2 | Конвейер каналов | Интерфейс канала (приём, проверка допуска, отправка, статусы, медиа); публичный маршрут webhook с подписью по сырому телу и проверкой допуска до записи; счётчик отброшенного; задачи `webhook.process`, `message.send` (повторы до 5, затем `failed` и «Ошибки»), `media.fetch`; хранилище файлов; тестовый канал для интеграционных тестов. **Обязательно для части 2 (из части 1):** `message.send` записывает заранее полученный идентификатор WAHA в `messages.external_id` в той же транзакции, что ставит сообщение в очередь, — иначе эхо собственной отправки (`message.any` с `fromMe`) примет вид сообщения с телефона и передаст диалог менеджеру, а ответы AI будут отменены; в транзакции захвата `message.send` блокирует сначала строку диалога, потом строку сообщения — в том же порядке, что `ConversationModes` и `recordFromPhone` (иначе возможна взаимная блокировка); ошибки задач и слоя данных — без номеров и текстов: ошибку базы слой данных заменяет `ConversationsDataError` (операция, код PostgreSQL, ограничение) | `02-channel-pipeline.md` |
| 3 | Адаптер WhatsApp (WAHA) | WAHA в Compose (локально и на сервере) с конфигурацией раздела 3; роль PostgreSQL; создание сессии из кода; разбор событий по OpenAPI 2026.9.2; проверка допуска по номеру и LID; LID разрешённых номеров (таблица и задача worker); отправка в порядке seen → typing → пауза → stop → send → `offline`; `preexisting` только для разрешённых номеров; раздел «Каналы»: состояние, QR, перезапуск, отвязка | `03-whatsapp-adapter.md` |
| 4 | Проверка WAHA на личном номере | Привязка личного номера владельца по QR; список из 1–3 тестовых номеров; прогон: формы событий GOWS, `source`, LID, правки, удаления, голосовое и фото, повтор с тем же `id`, push-уведомления на телефоне, память, соединения с базой, `/capping` и `/timelock`; проверка, что события других чатов отброшены (счётчики растут, в базе, очереди и журналах — ничего), что хранит сам WAHA и что пишет его журнал. Обезличенные образцы — только из разрешённых чатов. Исправление расхождений адаптера, решение GOWS или NOWEB | `04-waha-live-check.md` (номер привязан 2026-10-11) |
| 5 | Сторож и сверка | `channel.watchdog`, `channel.reconcile` (только разрешённые чаты), реакция на 463/475 и ограничения из API, оповещения администраторам в админке, отправка очереди после восстановления, сообщения старше срока — без ответа и с пометкой для менеджера | `05-whatsapp-watchdog.md` |
| 6 | Админка: диалоги | WebSocket и `LISTEN/NOTIFY`; раздел «Диалоги» (список с непрочитанным, переписка с подгрузкой, ответ менеджера, взять / вернуть AI / закрыть, пометки «изменено» и «удалено клиентом», вложения, статусы); настройки групп «WhatsApp» (темп, пределы) и «Сторож и сверка»; сбои доставки во вкладке «Ошибки»; оповещения в браузере | `06-admin-conversations.md` |
| 7 | Сквозная проверка на сервере | Переносы частей 4–6, не зависящие от живых форм событий (пульс WebSocket, 4429, ожидание порядка, `listed` в одном месте, свой чат и пустая сторона сообщения, ряд перезапусков); затем — вместе с отложенной задачей 7 части 4 — личный номер и список на сервере, сценарии спецификации (раздел 14, «Каналы» и «Режимы диалога»), ответ менеджера из админки, WebSocket через Caddy, замер памяти и времени приёма, `LISTEN/NOTIFY`, проверка отброшенного на настоящем потоке личных сообщений | `07-end-to-end.md` |
| 4b | Исправления по живой проверке | Сообщения с телефона снова сохраняются (свой чат не определяется по `from`: у GOWS это сам чат); фото и голосовые — по чату GOWS; сессия «не в сети» с начала работы (push); «Диалоги»: Enter, эмодзи, прокрутка как в мессенджере, правка своего сообщения (15 минут), ответ с цитатой в обе стороны, имя из адресной книги, имя WhatsApp и фото профиля (только номера списка); живая проверка — вместе с задачей 8 части 7 | `04b-live-fixes.md` |
| 4c | «Обновить» в «Диалогах» | Кнопка «Обновить» в заголовке диалога и над списком (все диалоги): задача `conversation.refresh` — сверка чата с WhatsApp за сутки, повторное чтение сохранённых событий без сообщения (индекс `channel_events_message_chat_idx`), повторная загрузка упавших файлов, профиль клиента; итог числами; сигнал о потерянных сообщениях в журнале и «Каналах»; живая проверка — возвращение 6 сообщений 2026-10-12 | `04c-refresh.md` |

Порядок: части 1 и 2 не требуют номера и начинаются сразу. Часть 3 — после части 2: адаптер пишется по OpenAPI и проверяется на образцах из документации. **Проверка на личном номере (часть 4) идёт после части 3, а не до адаптера, как в черновике:** к личному номеру нельзя подключиться, пока приём не отбрасывает чужие чаты, — без этого первое же событие из личной переписки было бы записано. Части 5 и 6 — после части 4 (сторож и сверка опираются на настоящие формы событий; часть 6 может начаться после части 2). Часть 7 — последняя.

### Переносы из части 1 (итоговая проверка)

Решения, принятые при итоговой проверке части 1 и отнесённые к более поздним частям:

- **Часть 2.** `messages.external_id` содержит идентификатор чата (номер или LID): не писать его в журналы, данные задач и тексты ошибок. Нужна одна каноническая форма — только часть `<id>` без приставки `true_/false_<чат>_` (одно сообщение приходит то с `@lid`, то с `@c.us`); нормализовать в адаптере для входящих, сообщений с телефона, ack, правок, удалений и заранее выданного идентификатора исходящего; тест эха с настоящей формой `true_…`.
- **Часть 2.** `message.send` перед отправкой проверяет, что сообщение всё ещё `queued`; эхо собственной отправки приходит как дубликат (`duplicate`), а не как сообщение с телефона.
- **Часть 2 (до этапа 6).** Индексы для запросов части 2: темп («исходящих в минуту», «на контакт в час») — например `messages (status, occurred_at) WHERE direction = 'out'`; отмена ответов AI — `messages (conversation_id) WHERE status = 'queued'`. Обычный `CREATE INDEX` после этапа 6 заблокирует запись в `messages`. Тесты одновременных событий с одним `externalId` и одновременных правок — вместе с тестами webhook.
- **Часть 3.** Телефон и LID разных клиентов: сейчас побеждает первый известный; обнаружить и писать в журнал предупреждение без данных (только UUID клиентов).
- **Часть 5.** Повтор старого сообщения с телефона (сверка) переводит диалог в `human` и отменяет ответы AI, отменяя возврат менеджером: добавить `mode_changed_at` и менять режим, только если `occurredAt > mode_changed_at`. Сверка берёт блокировку диалога на каждое повторённое сообщение: перед транзакцией — проверка дубликата без блокировок (`SELECT id … WHERE channel AND external_id`), транзакционный путь остаётся запасным.
- **Часть 6.** `conversations.last_message_at` по сути `NOT NULL` и индексирован по возрастанию: сортировать `DESC, id DESC` без `NULLS LAST` либо сделать столбец `NOT NULL`; индексы под фильтры по статусу и ответственному — тогда же. Ошибка «неверная строка» в диалоге настройки остаётся до следующей отправки (только интерфейс).

### Переносы из части 2 (проверка плана)

Решения, принятые при проверке плана части 2 и отнесённые к более поздним частям:

- **Часть 3.** Шлюз WAHA: любая ошибка `interpret`, `newMessageId`, `send` и `fetchMedia` не содержит номера, чата, текста и адресов WAHA (конвейер оборачивает чужие ошибки в `ChannelCallError`, но свои классы `ChannelEventShapeError`, `ChannelSendError` и `MediaUnavailableError` пропускает как есть — их тексты пишет шлюз). Тест на тексты ошибок шлюза.
- **Часть 3 (проверка остановки).** Вызовы канала одной задачи `message.send` делят один срок 10 с, а запрос файла — 15 с; полный срок задачи вместе с базой и порядок остановки с `stop_grace_period` 20 с измерить на настоящем шлюзе.
- **Часть 3 (маршрут).** Защиты от повтора старой подписанной доставки нет: повтор отсекается только по `channel_events (channel, source_id)`, а очистка через 30 дней удаляет строку. Вред небольшой (правки сравниваются по времени, сообщения — по `external_id`). Либо отбрасывать конверт со `timestamp` старше 7 суток причиной `stale`, либо закрыть маршрут снаружи в Caddy.
- **Часть 4.** Если канал взял сообщение, а запись `sent` не прошла (база недоступна, worker убит между вызовами), сообщение остаётся `queued` и уйдёт снова с тем же `external_id`. Проверить на живом номере, что повтор `send` с тем же id не даёт второго сообщения; если даёт — состояние `sending` до вызова канала.
- **Часть 5.** События одного сообщения могут обгонять друг друга: временный сбой `message.any` откладывает событие на 5–40 с, а правка или статус за это время получают `missing` и больше не повторяются. Сверка части 5 их не восстанавливает — либо повторять `missing` один раз, если событие моложе 2 минут.
- **Часть 5 (или этап с решением о сроке хранения).** Очистка `*.part` старше суток в `MEDIA_DIR` (остаются после SIGKILL во время записи) и удаление файла вместе со строкой `attachments`; `remove` хранилища пока нигде не вызывается.
- **Часть 6.** Файлы вложений отдаются с `X-Content-Type-Options: nosniff` и `Content-Disposition: attachment` (кроме изображений из белого списка); тип — из белого списка, а не из `mimeType` события или шлюза как есть.
- **Часть 3, ОБЯЗАТЕЛЬНО до подключения отправки через WAHA (итоговая проверка части 2).**
  - **I1: две перекрывающиеся задачи `message.send` отправляют сообщение дважды** (заявка не помечает сообщение «в отправке», статус остаётся `queued` до ответа канала). Нужны статус `sending` или колонка-аренда плюс тест двух одновременных `send()`. Исключающая очередь pg-boss не подходит из-за отсрочек.
  - **Сбой между `gateway.send` и записью `sent`** повторит отправку, если WAHA не отсекает повтор по id — проверить в части 4. Сбой записи `sent` на последней попытке не должен оставлять сообщение `queued` навсегда (`#fail`).
  - **Передача диалога менеджеру после заявки** всё ещё пропускает ответ ИИ (окно до 10 с).
  - **M1: удаление номера из списка действует до ~1 мин** (кэш настроек в каждом процессе) — ужесточить до части 4 (сброс кэша после записи; для worker — уведомление или без устаревшего значения для `whatsapp.allowedNumbers`).
  - **M4: `send` получает только номера клиента из списка**, а не все его идентификаторы; тест.
- **Часть 5.** Очистка `*.part` (см. выше).
- **Часть 6.** Тип и заголовки скачивания (см. выше); темп отправки точен только при одном worker — при нескольких общий темп.
- **Этап 4.** ИИ не отвечает в закрытом диалоге (`OutgoingMessages` этого не проверяет).
- **Этап 4 / часть 7 (m-8).** Пока `preexisting` не проверен, он читается как `false`: номер списка, написавший раньше проверки, открывает диалог в режиме `ai`, хотя история есть. До реальных клиентов или ответов AI: считать неизвестное `human` либо повторять `webhook.process` до проверки (как `WhatsAppNotConnectedYetError`).

### Переносы из части 3 (проверка плана)

- **Часть 4 (проверка на живом номере).**
  - Образ и ключ: проверить `uname -m`; заменить ключ администратора WAHA у приложения ключом сессии с областями **до** сканирования QR (сессия есть уже после «Подключить», ключ можно создать заранее). Ключ администратора открывает `/api/server/environment`, а там `WAHA_DB_PASSWORD`.
  - Исход отправки: повторяет ли WAHA отправку с тем же `id` без дубля. Если не создаёт дубль — ослабить правило «исход неизвестен → `failed`» (`ChannelSendError.outcomeUnknown`); отказ до отправки байта (ECONNREFUSED, `WahaCallError.cause`) можно считать повторяемым.
  - Хранилище: отвечает ли `lids/pn` при `contacts: false`; если нет — вернуть `true` и записать причину. Уважает ли GOWS `INITIAL_SYNC_MAX_MESSAGES_PER_CHAT=1`; какое из имён `WHATSAPP_RESTART_ALL_SESSIONS` / `WAHA_RESTART_ALL_SESSIONS` читает 2026.9.2 (оставить одно).
  - `preexisting`: хранит ли GOWS чат собеседника под `@lid` (проверяются оба имени чата); момент подключения, записанный задачей `whatsapp.contacts`, а не событием, может быть чуть позже настоящего — сообщения между ними считаются историей.
  - Выкладка: `healthcheck` у `waha` (`wget` в образе?) и `up -d --no-deps --wait waha`, чтобы код выхода 4 означал «WAHA не поднялся»; `REVOKE CONNECT ON DATABASE amin FROM PUBLIC` для роли `waha` (проверить, что другие роли не потеряют доступ); `docker compose --profile whatsapp stop waha` в README на случай удаления ключей из `.env`.
  - «Отвязать» оставляет чаты и сообщения отвязанного номера в базах роли `waha`: после `logout` — `DELETE /api/sessions/default` (конфигурация пишется заново при «Подключить») либо сказать об этом в диалоге.
  - Итоговая проверка части 3 (m-3, m-4, m-5, m-6): `lids/pn` спрашивается для каждого номера списка каждые 10 минут (до 2880 запросов в сутки) — выяснить, ходит ли он в сеть WhatsApp; если да, спрашивать только номера без LID, с паузами, и после `WORKING` и изменения списка. `redirect: 'error'` в обоих `fetch` клиента WAHA. `cap_drop: [ALL]` и, если GOWS пишет только в `/tmp` и базу, `read_only: true` у `waha`. Пароль роли `waha` убран из ошибок psql и журнала базы (`\set VERBOSITY terse`, `log_min_error_statement = panic`) — проверить на первой выкладке с ключами, что при сбое его нет в `deploy.log`.
- **Часть 5 (сторож, сверка).**
  - Повтор `missing` и сверка; охват `@lid` у чата; 463/475, `/capping`, `/timelock`.
  - Задача `whatsapp.contacts`: политика `stately` (одна в очереди и одна в работе) вместо `exclusive` и один и тот же `singletonKey` у расписания и у постановки при изменении списка: сейчас изменение списка во время запуска ждёт до 10 минут, а расписание без ключа может пересечься с запуском по ключу.
  - Итоговая проверка части 3 (m-1, m-2, m-7): `whatsapp.contacts` читает список один раз за запуск, и номер, снятый с него во время запуска, записывается обратно до следующего запуска (перечитать список в `save` или повторить `keepOnly` в конце; вместе со `stately`). «Отвязать»: `forget` выполнять и когда WAHA отвечает 4xx на `logout`; `connected_at` сбрасывать, когда сессия возвращается из `SCAN_QR_CODE` (устройство отвязано с телефона). Если ключи заданы, а WAHA не отвечает, каждый запуск `whatsapp.contacts` попадает в «Ошибки» (раз в ~10 минут) — считать «WAHA недоступен» как «сессия не работает»; о самом WAHA сообщает сторож.
  - `recordReaction`: реакция, снятая в ту же секунду, теряется (`reacted_at < reactedAt` в секундах) — `<=` с выбором более нового события; `CHECK (char_length(reaction) <= 100)`.
- **Часть 6 (админка и настройки).**
  - Темп «печатает» настройками; `unavailable` в разделе «Каналы» опрашивается так же часто, как «запускается» (при необходимости — реже).
  - `SettingsService.current(key, executor?)` и чтение списка через `tx` в захвате `MessageSender`/`ConversationsStore`/`MessageChanges`/`OutgoingMessages`: сейчас второй запрос идёт к пулу, пока транзакция держит соединение (безопасно при `localConcurrency` 1 и пуле 10, но это скрытая взаимная блокировка пула).
  - Взятие диалога между фазами «печатает» и отправки отменяет ответ без `stopTyping`: клиент видит «печатает…» до ~25 с (нужен `ChannelGateway.abandon?`).
  - Тест: два первых захвата одновременно при включённом «печатает» дают один `prepare` и одну отправку (`sends once and types once when two first attempts run at once`).

### Переносы из части 5 (план)

Решения, принятые при подготовке плана части 5 (`05-whatsapp-watchdog.md`) и отнесённые к более поздним частям:

- **Часть 4 (проверка на живом номере).**
  - Проходит ли привязанная сессия при перезапуске (`restart`, перезапуск контейнера) через `SCAN_QR_CODE`. Если да — `unpaired` (событие) и сторож сотрут момент подключения и LID работающего номера: тогда признавать отвязку только по `SCAN_QR_CODE` дольше минуты или по ответу `GET /api/sessions/default` без `me`.
  - Кого WhatsApp считает «новым контактом» для 463 и 475. Сейчас новый — диалог не `preexisting`, в котором ни одно наше сообщение не дошло (`isNewContact`, `channel-watch.ts`); клиент, написавший первым, тоже новый. По итогам проверки — сузить или расширить.
  - Формы `/timelock` и `/capping` на живом номере (`isActive`, `timeEnforcementEnds`, `cappingStatus`, `cycleEnd`), уходят ли эти запросы и `GET /api/sessions/default` в сеть WhatsApp (сторож спрашивает их раз в минуту; если да — `/capping` реже).
  - `GET /api/default/chats/{чат}/messages` у GOWS: соблюдает ли `filter.timestamp.gte`, `sortBy=timestamp`, `sortOrder=asc`; не отдаёт ли один и тот же чат под `@c.us` и `@lid` дважды (сверка отсекает повтор по `external_id`).
  - Что отвечает WAHA на `sendText`, когда сессия не `WORKING`: между проверками сторожа (до минуты) такое сообщение уходит в `failed`, а не удерживается. Если ответ узнаваем — удерживать и его (признак в `ChannelSendError`).
- **Часть 6 (админка).** Оповещения через WebSocket (`channel.status` спецификации) и в браузере вместо опроса `GET /api/alerts` раз в минуту; в «Диалогах» — пометка `attention` («ждёт менеджера: сообщение пришло поздно») и удержанные сообщения (`held_at`) в переписке.
- **Этап 4 (AI).** `ai.reply` не создаётся для диалога с `attention`; ответ AI, удержанный дольше `whatsapp.maxReplyAgeMinutes`, после восстановления отменять с пометкой для менеджера (сейчас очередь уходит после восстановления целиком — спецификация, раздел 11); при ограничении WhatsApp не начинать ход для нового контакта (сейчас его ответ удерживается до снятия).
- **Этап 6 (рабочий номер).** Порог тишины по умолчанию 0: включать вместе с часами работы менеджеров (группа «Бизнес»; спецификация считает тишину только в рабочие часы). Оповещения сейчас видят все вошедшие; разделить по ролям (ограничения — администратору) — когда менеджеров станет больше.
- **Из проверки плана части 5 (без готовой замены в плане).**
  - Ограничения WhatsApp. `/timelock` и `/capping` остаются «для сведения»: ответ «нет» не снимает ограничение, записанное отправкой, раньше часа (`restrictChannel`). После проверки части 4 формы на живом номере — решить, можно ли снимать его по их ответу раньше.
  - Потолок перезапусков (`RESTARTS_MAX`, 3 подряд). Счётчик сбрасывает только сессия в `WORKING`; ручной «Перезапустить» в «Каналах» его не трогает. Подобрать число по проверке части 4.
  - Сверка (`whatsapp-reconcile.ts`): чат, заполнивший ответ в 100 сообщений, не двигает окно, но всплеск больше 100 внутри одного окна читается, только когда окно сдвинется. Настоящее постраничное чтение — часть 4.
  - Сбои отправки для перезапуска (`#sendFailures`): текст «WhatsApp did not deliver the message» задан в `waha-events.ts` (часть 3) и повторён константой в `whatsapp-watchdog.ts`; вынести одну экспортируемую константу. Постоянные отказы одного чата (4xx) тоже не лечатся перезапуском — считать их отдельно.
  - `ConversationsStore.#stored`: быстрый путь повтора не добавляет идентификаторы и не сообщает `otherCustomers` (первое событие сообщения это сделало). Если сверка будет находить новые LID в чатах `@lid` — проверять и идентификаторы (`#stored` только когда все уже известны).
  - Порядок удержанных сообщений: `releaseHeld` ставит задачи по порядку записи, но темп считается по заявке; «по одному на чат» — часть 6.
  - `watchdog.silenceMinutes`: `integerSetting` не выражает «0 или не меньше 60»; сейчас это только подсказка в `ru.ts`. Потолок перезапусков (`RESTARTS_MAX`) теперь ограничивает и перезапуски по тишине и сбоям отправки: счётчик сбрасывается только после того, как канал принял сообщение (сбои) или пришло событие разрешённого чата (тишина).
- **Из итогового обзора части 5 (отложено).**
  - Сверка (`m2`): повторяется каждую минуту, пока `reconciled_at` не обновился, если запуск падает или упирается в 100 сообщений; дросселировать по последнему запросу (`reconcile_requested_at` или `singletonSeconds`) — часть 4 (с проверкой GOWS).
  - Сверка (`m3`): чат со 100 и более сообщений в окне читает одни и те же старые 100 — постраничное чтение по последней метке времени — часть 4.
  - `LocalFileStorage.sweep` (`m4`): раз в час перечисляет всё дерево `MEDIA_DIR` в память; обходить только `канал/год/месяц` последних двух месяцев — вместе с решением о сроке хранения вложений.
  - Выход из сессии (`m6`): отказ WAHA (5xx/таймаут) оставляет `connected_at`, и сторож может перезапустить сессию, которую администратор хотел отвязать; забывать номер при любом отказе, если сессия не `WORKING`, или не перезапускать вскоре после выхода — часть 4 (с проверками restart и `SCAN_QR_CODE`).
  - Миграция очереди `whatsapp.contacts` (`m5`): при выкладке перезапустить воркер сразу после миграции — замечание для развёртывания, кода не требуется.
- **Решение о сроке хранения вложений.** Удаление файла вместе со строкой `attachments` (`FileStorage.remove` по-прежнему нигде не вызывается: строки не удаляются); `*.part` старше суток уже убирает `cleanup.run`.

### Переносы из части 4 (план)

Решения, принятые при подготовке плана части 4 (`04-waha-live-check.md`) и отнесённые к более поздним частям или к итогам проверки на живом номере (задача 7 плана):

- **По итогам записи форм (задача 7).** Формы `message.ack`, `message.edited`, `message.revoked` и `message.reaction` у GOWS на живом номере до части ещё не видены (известны `message.any` входящего и сообщения с телефона: `to` — `null`, чат своего сообщения — только в его `id`). Если у них нет `fromMe`, `id` без чата, другой тип `timestamp` или `hasMedia` — исправление разбора отдельной правкой с образцами из записи форм (обезличенными). Если конверт webhook не несёт `me.lid`, свой чат по LID узнаётся только по номеру: брать LID аккаунта из `GET /api/sessions/default/me` (кешем в web, как LID разрешённых номеров).
- **Часть 7 (часть 6 уже выполняется без этого пункта).** Свой чат (`own-chat`) отбрасывается только при приёме. Если владелец внесёт свой номер в список, сверка прочитает чат `<свой номер>@c.us`, а `WahaEventReader` и `ConversationsStore` своего номера не знают: запретить свой номер в настройке `whatsapp.allowedNumbers` (проверка при сохранении по `me` сессии) либо передавать `me` в событие сверки. Простейшее закрытие без `me`: сообщение с `fromMe`, у которого `from` (сам аккаунт у GOWS) называет тот же чат, что `chatIdOf`, — чат с самим собой; пропускать его в `WhatsAppReconciler.#ofChat` и `WahaEventReader.#message`.
- **Часть 7 (или раньше — по итогам задачи 7).**
  - Ключ сессии с областями вместо главного ключа WAHA у приложения (перенос части 3): QR уже отсканирован, замена ключа новой привязки не требует.
  - Повтор `sendText` с тем же `id` — на первой настоящей отправке (ответ менеджера, часть 6); если дубля нет — ослабить `ChannelSendError.outcomeUnknown` (перенос частей 2 и 3).
  - Выкладка WAHA: `healthcheck` и `up -d --no-deps --wait waha` (есть ли `wget` в образе — задача 7), `cap_drop: [ALL]` и `read_only: true` (куда пишет GOWS — задача 7), `REVOKE CONNECT ON DATABASE amin FROM PUBLIC` для роли `waha`, `docker compose --profile whatsapp stop waha` в README; оставить одно из `WHATSAPP_RESTART_ALL_SESSIONS` / `WAHA_RESTART_ALL_SESSIONS`; `mem_limit` — по замеру задачи 7.
  - Сверка: постраничное чтение и пауза между запросами (m2, m3 итоговой проверки части 5) — после проверки, соблюдает ли GOWS `sortBy`, `sortOrder` и `filter.timestamp.gte`.
  - Перезапуск сессии через `SCAN_QR_CODE` и «Отвязать» при отказе WAHA (m6 части 5): пересоздание `waha` при выкладке этой части — первый настоящий перезапуск привязанной сессии, итог — в задаче 7.
  - `lids/pn` раз в 10 минут на каждый номер: уходит ли запрос в сеть WhatsApp, с сервера не видно; спрашивать только номера без LID — вместе с ключом сессии.
  - `RESTARTS_MAX`, «новый контакт» для 463/475, формы `/timelock` и `/capping` — по наблюдениям частей 6–7.
  - Запись форм событий (`EventShapes`, `dist/waha-shapes.js`) временная: убрать после сквозной проверки, когда формы всех видов событий GOWS записаны в `docs/discovery` (обезличенными).
- **Слияние с частью 6 (M4 проверки).** Части 4 и 6 заменяют `README.md` и этот общий план целиком, обе с основы a20789ab… / e631552a…. Часть 4 сливается первой; при слиянии части 6 оба файла берутся из `main`, в них заново вносятся только изменения части 6, затем проверяется, что строки части 4 (раздел 6 «I-1», эти «Переносы из части 4», строка части 4 в разделе 4, абзацы README о формах, `own-chat`, паролях WAHA и перенаправлениях) остались. Часть 6 не выкладывается во время шагов 2–6 задачи 7: перезапуск web стирает записанные формы.
- **Журнал WAHA с паролями (m3 проверки).** Если в шаге 1 задачи 7 строк с `password`/`credential` больше 0 — проверить имена переменных паролей в `deploy/compose.yaml` по документации WAHA 2026.9.2.
- **`me.lid` конверта (m6 проверки).** `me.lid` в конверте webhook GOWS никто не видел (живой факт — из `GET /api/sessions/default/me`); при записи форм (задача 7, шаг 6) прочитать форму `me` явно.
- **До этапа 6 (решение владельца 2026-10-11).** Хранилище WAHA — как есть (раздел 6): срок хранения, `chats: false` и удаление данных WAHA при «Отвязать» — до подключения рабочего номера.

### Переносы из части 6 (план)

Решения, принятые при подготовке плана части 6 (`06-admin-conversations.md`) и отнесённые к более поздним частям:

- **Часть 4 (проверка на живом номере).**
  - `abandon` (`stopTyping` и `offline`) снимает ли «печатает…» на телефоне клиента у GOWS; как выглядит ответ менеджера из админки в темпе настроек (пауза, «печатает», порядок двух ответов подряд).
  - Отвечает ли WAHA на `stopTyping` для чата, где «печатает» не показывалось (ответ AI, забранный до начала «печати», `abandon` не вызывает; забранный во время — вызывает однажды).
- **Часть 7 (сквозная проверка на сервере).**
  - WebSocket `/api/events` через Caddy: соединение живёт дольше `idle 2m` (пинг сервера раз в 30 с), при выкладке web вкладки получают 1001 и подключаются к новому процессу, во время замены — «Нет связи…» в шапке до 30 с; `encode zstd gzip` Caddy не трогает ответ `101 Switching Protocols`; Caddy при перезагрузке конфигурации закрывает WebSocket (без `stream_close_delay`) — вкладки переподключаются.
  - Нагрузка `LISTEN/NOTIFY`: объявление на каждую строку `messages` и `conversations` (в одной транзакции одинаковые объявления сливаются); замер вместе с временем приёма webhook.
- **Этап 4 (AI).**
  - Системное сообщение о каждой смене режима диалога (спецификация, раздел 7 «Передача менеджеру»: «Каждая смена режима записывается системным сообщением»): сейчас смена видна только по режиму и ответственному в «Диалогах». Автор `system` в переписке админка уже показывает («Система»).
  - Звук уведомления (спецификация, раздел 9: «звук и уведомление браузера»): сейчас только уведомление браузера, пока вкладка в фоне. Уведомления о заявках (`lead.created`, `lead.updated`) и о передаче диалога — новыми видами событий `RealtimeEvent` с их ролями в `AUDIENCE` (`realtime-server.ts`).
  - Трассировка хода AI (`GET /messages/:id/trace`) в переписке.
- **Этап 5.** Расшифровка голосовых (`messages.transcript`) в переписке: столбец есть, админка его не показывает; запросы с диапазоном (`Range`) для перемотки аудио и видео в `GET /api/attachments/:id`.
- **Этап 6 (рабочий номер).**
  - Миграция `0017_conversation_lists` создаёт индексы обычным `CREATE INDEX` (запись в `conversations` ждёт построения); на рабочих данных новые индексы — `CONCURRENTLY`, отдельной миграцией вне транзакции.
  - Диалоги номеров, убранных из списка, видны в «Диалогах» с пометкой «Номер не в списке» (ответ из админки закрыт): владельцу решить, показывать ли их вовсе (вопрос владельцу 2 части 6).
  - Уведомления и события сейчас видят все вошедшие менеджеры; разделить по ролям и по ответственному — когда менеджеров станет больше (`AUDIENCE`).
- **Часть 7 (по итогам проверки плана части 6).**
  - Последнее сообщение в списках диалогов — `LATERAL (… ORDER BY occurred_at desc, id desc LIMIT 1)` (`innerJoinLateral` Drizzle 0.45) вместо `DISTINCT ON` в `#views` (PostgreSQL читает все сообщения 50 диалогов страницы; списки перечитываются при каждом `conversation.updated`), если замер покажет (m6).
  - `listed` в `#views` повторяет правило `ContactAllowList.listedNumbers` (`kind === 'phone'` и `includes`); при изменении правила (LID, часть 4) менять в обоих местах либо передать список в `ContactAllowList` (m7).
  - Тесты `waitForPaceWaiter` (глобальный ключ темпа) и `resync` (обрыв всех `amin-web-listen` тестовой базы) могут задеть только другой процесс на той же тестовой базе (файлы интеграционных тестов и так идут по одному, `fileParallelism: false`) (m9).
- **Из подготовки плана части 6 (без готовой замены в плане).**
  - Порядок сообщений диалога: более позднее ждёт раньше записанное, пока то не начнёт «печататься», если оно записано не раньше 2 часов назад (`ORDER_WINDOW_MS`): сообщение, чья задача потерялась, держит остальные не дольше. Удержанные (`held_at`) не держат: они возвращаются сторожем вместе.
  - Сессия вкладки перечитывается раз в 30 с: после выхода или отключения менеджера его открытая вкладка до 30 с получает события (только виды и UUID; данные — через API, который уже отвечает 401).
  - Отклонённое подключение WebSocket (401, 403, 429) браузер видит как обрыв (1006) и подключается снова — 1 с, затем реже, до 30 с (с небольшим случайным добавком, чтобы вкладки не подключались разом); после трёх отказов подряд админка спрашивает, кто вошёл (`onRetrying`), и узнаёт о конце сессии по 401.

### Переносы из части 7 (план)

Решения, принятые при подготовке плана части 7 (`07-end-to-end.md`):

- **Закрыто кодом части 7 (задачи 1–6).** Пульс WebSocket — одно чтение сессии на токен (m2 итоговой проверки части 6); вкладка сверх предела подключается снова не реже раза в 30 с (m3): обычно она получает HTTP 429 до соединения и браузер видит обрыв 1006; код 4429 бывает только в гонке двух подключений, и повтор через 30 с нужен ему; ожидание порядка за раньше записанным — 2 с, затем реже, до 15 с (m4); `listed` — по правилу `ContactAllowList` (`listedContacts`, m7 проверки плана части 6); свой чат при чтении события и в сверке (`isSelfChat`; перенос части 4 — свой номер в списке); пустая сторона сообщения (`""`) читается как отсутствующая и при чтении события (итоговая проверка части 4); ряд перезапусков, начатый сбоями отправки или тишиной, не сбрасывается падением сессии между ними, если падение случилось не позже часа после перезапуска ряда (`RESTART_ROW_MS`; перенос части 5, «Итоги»).
- **Этап 6 (рабочий номер).** `LATERAL` вместо `DISTINCT ON` в `ConversationsReader.#views` (m6 проверки плана части 6) — по замеру `EXPLAIN (ANALYZE, BUFFERS)` на рабочих объёмах: на тестовом номере в базе единицы диалогов, замер ничего не скажет. Запрет своего номера в `whatsapp.allowedNumbers` (проверка при сохранении по `me` сессии) не вводится: свой чат и так не хранится ни одним путём.
- **После живой проверки (задача 8), отдельным планом** — всё, что зависит от её наблюдений: ключ сессии с областями вместо ключа администратора WAHA у приложения (какие области даёт 2026.9.2 и отвечают ли с ним `lids/pn`, `/capping`, `/timelock`, отправка); удаление записи форм (`EventShapes`, `dist/waha-shapes.js`) — после того, как формы всех видов событий GOWS записаны обезличенными в `docs/discovery`; правки разбора по записанным формам (`message.ack`, `message.edited`, `message.revoked`, `message.reaction`, `me.lid`; входящий чат против чата в id — форма группы GOWS); выкладка `waha` — `healthcheck`, `cap_drop: [ALL]`, `read_only: true`, `mem_limit` по замеру, `REVOKE CONNECT ON DATABASE amin FROM PUBLIC`, одно из `WHATSAPP_RESTART_ALL_SESSIONS` / `WAHA_RESTART_ALL_SESSIONS`; постраничная сверка и её дросселирование (m2, m3 части 5) — если GOWS соблюдает `sortBy`, `sortOrder` и `filter.timestamp.gte`; `ChannelSendError.outcomeUnknown` — если повтор `sendText` с тем же id не даёт дубля; `RESTARTS_MAX`, «новый контакт» для 463/475, снятие ограничения по ответу `/timelock` и `/capping`; перезапуск через `SCAN_QR_CODE` и «Отвязать» при отказе WAHA (m6 части 5).
- **Известный риск (сомнение автора 1, принято в виде `RESTART_ROW_MS`).** Ряд перезапусков продолжается только падением сессии не позже часа после перезапуска ряда; более позднее падение начинает свой ряд (`restartsInRow: 1`, причина `session`), и потолок `RESTARTS_MAX` его не останавливает, если последний перезапуск прежнего ряда старше часа. Поэтому потолок без исходящих держится только от падений в пределах часа; сам ряд по сбоям отправки или тишине, дошедший до потолка, не перезапускается снова, пока не будет принятой отправки (она сбрасывает ряд) или падения сессии позже часа.
- **М2 итоговой проверки части 7.** `orderWait` считает ожидание от записи сообщения, а не от возврата из удержания: после долгого простоя сторож возвращает удержанные сообщения разом, и второе сообщение диалога сразу ждёт 15 с вместо 2 с (ответы уходят на 5–13 с позже темпа, не теряются). Исправление по желанию: считать от `max(createdAt, время возврата из удержания)` (`message-sender.ts:406`).
- **М3 итоговой проверки части 7.** Если LID владельца ещё не известен (`whatsapp_contacts.lid` пуст), `isSelfChat` не узнаёт свой чат по `from` с LID, и заметка себе может сохраниться как «сообщение с телефона» в диалоге владельца (`waha-ids.ts`, `waha-events.ts:311`). Проверить на живой форме GOWS в задаче 8 (шаг 7).
- **Живая проверка не читает журнал WAHA** (решение координатора части 7): ни `grep`, ни подсчёт строк — в нём могут быть пароли запуска и идентификаторы чатов. Пункты частей 3–4 о паролях и идентификаторах в журнале WAHA (m3 проверки части 4) проверяются отдельно, по решению владельца.

### Переносы из части 4b (план)

Решения, принятые при подготовке плана `04b-live-fixes.md` (исправления по живой проверке 2026-10-12):

- **Этап 6 (рабочий номер).** Переключатель «Отвечать всем»: все личные чаты номера, кроме списка исключений (список разрешённых становится списком исключений); группы, статусы, рассылки и каналы отбрасываются всегда, как сейчас; включать только на рабочем номере. **Бот в группах не отвечает никогда** (решение владельца 2026-10-12).
- **Этап 5 или раньше, по слову владельца.** Звонки (`call.received`, `call.accepted`, `call.rejected` WAHA) сейчас не записываются вовсе — владелец видел 2 звонка, которых нет в «Диалогах»: системная отметка «звонок» в переписке, только для номеров из списка, без записи разговора (вопрос владельцу 3 плана 4b; по умолчанию — позже).
- **Закрыто частью 4c (`04c-refresh.md`): кнопка «Обновить».** Повторная загрузка упавших файлов (до 5 на диалог за нажатие) и возврат потерянных сообщений (повторное чтение сохранённых событий без сообщения, в том числе шести сообщений с телефона 2026-10-12) — «Обновить» в «Диалогах». Ниже — исходная запись.
- **Без срока (тестовые данные).** Повторная загрузка вложений, упавших 2026-10-12 (`the event names no file of WAHA`, 4 файла): нужен путь повторного `media.fetch` по старому событию (например, «Повторить» у вложения в админке — только разрешённые чаты); новые файлы после 4b загружаются.
- **После живой проверки 4b.** Сверка своего чата по `me` сессии WAHA (`GET /api/sessions/default` → `me`), если владелец внесёт свой номер в список: проверка `isSelfChat` части 7 убрана — по `from` своего сообщения GOWS свой чат не определить (у сообщения с телефона `from` — сам чат), из-за неё не сохранялись сообщения с телефона в чатах по LID. Приём по-прежнему отбрасывает свой чат по `me` (`own-chat`).
- **После живой проверки 4b.** Имена из адресной книги: хранилище контактов включено (решение владельца 2026-10-12); если имя из книги так и не пришло без повторной привязки — повторная привязка только с «да» владельца. Цитата во входящих — по форме `replyTo` GOWS, записанной на живом номере (до 4b форм с цитатой не было); сверка цитату не переносит.
- **Свой чат при сверке и чтении.** После задачи 1 своё «Избранное» отсекает только webhook по `me`; сверка (`reconcile:` события минуют приём) и чтение событий его не узнают. Если владелец внесёт свой номер в список, сверка добавит заметки себе как переписку. Исправление: `WahaClient.session()` отдаёт `me` (`GET /api/sessions/default` его содержит), сверка пропускает номер/LID, для которого `isOwnChat`.
- **Время запуска `whatsapp.contacts`.** Цикл номеров — до 15 с, профили — до 3 × 8 с, сигналы не связаны с общим `AbortSignal` запуска: запуск может идти ~40 с при 20 с на остановку worker. Передавать сигнал запуска в `refresh` (`AbortSignal.any([signal, AbortSignal.timeout(PROFILE_TIMEOUT_MS)])`).
- **Фото из кеша WAHA (`refresh=false`)** может указывать на просроченный адрес `pps.whatsapp.net` (403) → `picture()` = null → наше фото удаляется, хотя у клиента оно есть. При 403/404 один раз спросить `profilePictureUrl` с `refresh=true`, удалять только когда WhatsApp отвечает «нет фото».
- **Правка и цитата по `<номер>@c.us`**, тогда как GOWS держит чат по LID (сомнение автора). Если в живой проверке правка даст `MESSAGE_EDIT_FAILED` или цитата не отобразится — повтор по `<LID>@lid` номера списка (`whatsapp_contacts`). Частота правок к WAHA не ограничена (только 15 минут и свои сообщения) — подумать о паузе между правками одного сообщения.
- **Итоговая проверка 4b: «Избранное» в сверке.** Если владелец внесёт свой номер в список, сверка сохранит заметки себе как `out/manager` в диалоге с самим собой: запретить свой номер в `whatsapp.allowedNumbers` при сохранении настроек (номер из `GET /api/sessions/default/me`) либо читать `me` в сверке и пропускать этот чат.
- **Итоговая проверка 4b: время профилей.** 3 профиля × 8 с идут после цикла номеров и не укладываются в 20 с на остановку worker: `PROFILES_PER_RUN = 2` или общий `AbortSignal.timeout(15_000)` на `refresh`, проверяемый перед каждым профилем.
- **Итоговая проверка 4b: цитата и правка по LID на живом номере.** `reply_to` = `false_<номер>@c.us_<id>` для сообщения клиента, чей чат GOWS ведёт по LID, и правка `true_<номер>@c.us_<id>`: проверить на телефоне, что цитата показывает исходный текст, а правка помечается «изменено».
- **Итоговая проверка 4b: `avatarUrl`.** `?v=<profileCheckedAt>` меняется при каждой попытке и раз в сутки, и браузер скачивает то же фото снова: взять `v` от времени записи файла (столбец `avatar_updated_at`).
- **Итоговая проверка 4b: фото снятого с учёта номера.** `GET /customers/:id/avatar` не проверяет, что номер ещё в списке; решить вместе с политикой хранения данных снятых номеров.
- **Итоговая проверка 4b: миграция 0019 на большой таблице.** `ADD CONSTRAINT … NOT VALID` + `VALIDATE CONSTRAINT` и `CREATE INDEX CONCURRENTLY` (отдельной миграцией без транзакции). Сейчас не нужно.
- **Итоговая проверка 4b: `SESSION_CALL_TIMEOUT_MS` = 10 с** для `PUT` с перезапуском: если WAHA отвечает дольше, админка покажет «недоступен», а перезапуск пройдёт. Проверить время на живом сервере.
- **Итоговая проверка 4b: порядок событий.** Входящая цитата на сообщение, которое пришло позже цитирующего (события не по порядку), остаётся без ссылки; пока допустимо.
- **Итоговая проверка 4b: персональные данные.** Хранилище контактов GOWS держит всю адресную книгу владельца в БД WAHA (решение владельца): отразить в описании обработки персональных данных.
- **`MessageList`: «свой ответ» = любой ответ менеджера из админки** (`managerName !== null`), в том числе другого менеджера, пришедший опросом, — сдвигает вниз читающего наверху. Сравнивать `latest.managerId` с текущим менеджером.
- **Кнопка «Изменить»** вычисляет «сейчас» один раз при отрисовке сообщения — остаётся видимой и после 15 минут, пока сообщение не перерисуется (API ответит 409, менеджер увидит текст). Таймер обновления раз в минуту — позже.
- **(Закрыто частью 4c — «Обновить».)** **Шесть сообщений с телефона 2026-10-12**, отброшенных старым `isSelfChat`: после задачи 1 их события `reconcile:<id>` прочитались бы верно; повторная постановка этих `webhook.process` — решение координатора/владельца (сейчас план их не возвращает).

### Переносы из части 4c (план)

Решения, принятые при подготовке плана `04c-refresh.md` («Обновить» в «Диалогах»):

- **Этап 6 (рабочий номер).** Индекс `channel_events_message_chat_idx` строится обычным `CREATE INDEX` в транзакции мигратора (на тестовом номере — тысячи строк, доли секунды); на большой таблице — `CREATE INDEX CONCURRENTLY` отдельной миграцией без транзакции.
- **Этап 6.** «Обновить все» проходит до 50 диалогов подряд, каждый — до ~8 с на сверку и 5 × 15 с на файлы: на рабочем номере — пачками по задаче на диалог (`conversation.refresh` с ключом диалога) вместо одного прохода.
- **По наблюдению.** Задача обновления дольше 20 с прерывается остановкой worker при выкладке (повтора нет — нажатие и есть повтор; всё, что она сделала, остаётся); если это мешает — сигнал `job.signal` между шагами.
- **По наблюдению.** Сбойная задача обновления в пределах 30 с / 2 мин возвращается повторному нажатию как есть (`failed`); если это неудобно — новая задача сразу после сбоя.
- **Сторож, «тишина».** `WhatsAppWatchdog.#lastEventAt` берёт `max(received_at)` всех событий WhatsApp, включая `reconcile:%`; событие, добавленное сверкой (плановой или «Обновить»), выглядит как признак живого webhook и может скрыть тишину. Считать только события webhook: `source_id not like 'reconcile:%'`. Было и до 4c, но кнопка делает это чаще.
- **`LostMessages.events` не отсекает историю до подключения** (в отличие от `count`): такое событие обработано и сообщения не даст, но перечитывается при каждом нажатии и занимает место в пределе 200. Добавить тот же фильтр `payload.timestamp >= connectedAt`.
- **Опрос админки при ошибке.** `refetchInterval` смотрит только на последние данные (`running`); если `GET /refresh/:id` отвечает ошибкой (404, сеть), опрос раз в 1,5 с идёт, пока открыта вкладка. Останавливать при `query.state.status === 'error'`.
- **Сбой шага без следа.** `catch {}` в `ConversationRefresher` только увеличивает `failed`. Писать в журнал вид шага и `error.name` (без сообщения ошибки: в нём может быть адрес WAHA с чатом), чтобы «Не получилось шагов: N» можно было разобрать.
- **Worker остановлен.** Задача в `created` возвращается каждому нажатию, а админка опрашивает и показывает «идёт» до срока хранения pg-boss. Задать `retentionSeconds` очереди (например 30 мин) или показывать «ожидает» отдельно.
- **Индекс на рабочем номере.** Проверить `EXPLAIN` запросов `LostMessages` без `enable_seqscan = off` на реальном объёме (вместе с переносом про `CONCURRENTLY`); тест задачи 1 доказывает лишь, что индекс можно использовать.
- **Свой номер в списке.** Сверка одного номера, как и плановая, не узнаёт свой чат (запись «После живой проверки 4b» уже есть): «Обновить» сверяет по требованию, так что запись относится и к нему.
- **Вопрос владельцу (m4 итоговой проверки 4c).** Повтор старого входящего открывает закрытый диалог и добавляет непрочитанное: повтор приносит сообщения до 30 дней давности, и закрытый неделю назад диалог откроется. По умолчанию — как сейчас. Вариант — для сообщения, пришедшего до закрытия диалога, закрытый диалог не открывать (`late` в `ConversationsStore.#record`).
- **«Обновить все» и профили.** Принудительный разбор берёт все просроченные профили разом, минуя `PROFILES_PER_RUN`, и после первого нажатия они просрочиваются одновременно. Безопасно благодаря кешу WAHA (`refresh=false`); если список вырастет (этап 6), ограничить числом за запуск.
- **«Потери» и LID.** Сигнал «Потери» считает и события чата по LID, который ещё не сопоставлен номеру: это настоящая потеря, но «Обновить» её не вернёт, пока `whatsapp.contacts` не узнает LID; подсказка в «Каналах» в этом случае обещает лишнее.

## 5. Учесть из этапов 1 и 2

- **Публичные маршруты и массивы.** Схемы публичных запросов без массивов (этап 1, часть 3); у webhook WAHA массивы бывают (`messageIds`, вложения) — длина ограничивается до проверки элементов (`z.array(z.unknown()).max(N).pipe(...)`), исключение записывается явно.
- **Сырое тело** для HMAC — отдельный разборщик содержимого Fastify на маршруте webhook; **проверка `Origin`** от маршрута снимается явно, защищает подпись; **размер тела** — предел 1 МиБ этапа 1 (медиа WAHA приходит ссылкой).
- **Новые маршруты закрыты по умолчанию;** webhook — `@Public()`, «Каналы» — `@Roles('admin')`.
- **Журнал.** Ошибка — только под ключом `err`; текст сообщений, номера телефонов, идентификаторы чатов и тела событий в журнал не пишутся — ни для разрешённых, ни для отброшенных чатов. Тексты ошибок адаптера WAHA не содержат адресов с ключом.
- **Этап 2, часть 6: `Error.message` задачи показывается в разделе «Ошибки».** Все задачи этапа (`webhook.process`, `message.send`, `media.fetch`, `channel.*`) бросают ошибки без номеров, текстов и идентификаторов чатов — только UUID записей; данные задач — только UUID (`dead-letter` показывает ключи и UUID). Тесты каждой задачи проверяют текст её ошибок. Причина сбоя в `messages.error` — тоже без личных данных.
- **Этап 2, часть 6: личные данные в тексте ошибки поставщика** хранятся 30 дней. Этап 3 не передаёт поставщикам данных клиентов; правило «пояснение без параметров запроса» нужно проверить заново на этапе 4, когда поиск начнёт вызывать AI по запросу клиента.
- **Этап 2, часть 6:** сбои в worker во время мягкой остановки очереди считаются, но не пишутся — для `message.send` это значит, что сбой при остановке виден только в журнале процесса; задача повторится.
- **Этап 2, часть 3:** общий помощник «блокировка доступа + проверка администратора» — при действиях раздела «Каналы» (отвязка сессии меняет доступ к каналу): через `underAdminAccessLock`, с записью в журнал.
- **Этап 2, части 1 и 5: переменные окружения** перечислены явно в Compose и `deploy.sh`; переменные WAHA (адрес, ключ, секрет HMAC) нужны и web (приём, QR), и worker (отправка, сторож) — строки в обоих местах.
- **Режим проверки worker** (`AMIN_RELEASE_CHECK=1`): новые расписания (`channel.watchdog`, `channel.reconcile`, обновление LID) при нём не регистрируются; пробный worker не отправляет сообщений.
- **`stop_grace_period` 20 с:** ни одна задача канала не ждёт дольше; паузы — через время старта задачи; все задачи идемпотентны.
- **Настройки:** группы «WhatsApp» (темп и пределы — часть 6) и «Сторож и сверка» добавляются в реестр со схемой и диапазоном, тексты — в `ru.ts`.
- **Транзакции** короткие, без внешних вызовов; вставки `ON CONFLICT DO NOTHING`; миграции транзакционные, значения перечислений — `text` с проверкой; триггеры `updated_at` — custom-миграцией.
- **Образы по хешу** — и для WAHA; **`mem_limit`** для `waha` нужен уже в этапе 3.
- **Резервные копии во внешнее хранилище** отложены на этап 6; база сессии WAHA в копии `deploy.sh` не входит (раздел 3).
- **Сборка админки** делится по страницам; раздел «Диалоги» — самый тяжёлый.

## 6. Что нужно от владельца

| Когда | Что | Зачем |
| --- | --- | --- |
| Сейчас, одной строкой | Какое приложение на личном номере — WhatsApp или WhatsApp Business | Поведение связанного устройства и push-уведомлений проверяется на нём |
| До части 4 | **Список тестовых номеров** — 1–3 номера людей, которые согласны получать тестовые сообщения (второй телефон, родственник, коллега). Номера вносятся в «Настройки» → «WhatsApp» → «Разрешённые номера» (вы сами или по вашему списку) | Только с этими номерами платформа будет вести переписку; пустой список — ничего не обрабатывается |
| В день части 4 | **Личный телефон в сети** на время проверки (1–2 часа) и **одно сканирование QR**: WhatsApp → «Связанные устройства» → «Привязка устройства» | Привязка WAHA к номеру; повторное сканирование — только если сессия потеряна |
| Во время частей 4–7 | Телефон остаётся в сети (связанное устройство работает и без телефона до 14 дней, но push-уведомления и восстановление сессии проверяются с телефоном) | Сторож и сквозная проверка |
| До части 2 | Хранилище файлов S3 (провайдер, бакет, ключи — строками в `/opt/amin/.env`; команду пришлю, ключи я не читаю). Если его нет к началу части 2, вложения пишутся в том на сервере за тем же интерфейсом | `media.fetch` забирает файл сразу |
| Записано 2026-10-09 | Согласие с риском блокировки личного номера на время проверки | Решение владельца 4 |
| До этапа 6 | Рабочий номер турфирмы, письменное согласие турфирмы с риском, список номеров-исключений | Подключение рабочего номера (спецификация, вопрос 5) |

Для Instagram сейчас ничего не нужно: верификация Meta, приложение, тестовые аккаунты и домен для App Review отложены вместе с каналом.

**Часть 3: вопросы владельцу 1–8 — принято по умолчанию, владелец может изменить** (подробности — `03-whatsapp-adapter.md`, «Вопросы владельцу»):

1. Сообщение с неизвестным исходом отправки — `failed`, не пересылается (пересылка — после проверки части 4).
2. Имя связанного устройства — `Chrome (Amin)` (другое — `WAHA_DEVICE_NAME`).
3. История GOWS при привязке — 30 дней, 1 сообщение на чат.
4. Пока `preexisting` номера не проверен, его первое сообщение открывает диалог в режиме `ai` (номера списка — тестовые).
5. Ключ WAHA у приложения — ключ администратора; в части 4 заменить ключом сессии с областями.
6. Время «печати» — 2–8 с по длине и до 1,5 с случайно (настройкой — в части 6).
7. Хранится только последняя реакция клиента; реакции владельца с телефона не хранятся.
8. WAHA хранит у себя новые сообщения и список чатов личного номера (`messages: true`, `chats: true`) и — с решения владельца 2026-10-12 — адресную книгу (`contacts: true`).

**Решение владельца о хранилище WAHA (I-1), 2026-10-11: «оставь как есть пока что».** WAHA хранит в базах роли `waha` то, что задано в части 3 (вопрос 8: новые сообщения и список чатов личного номера — `messages: true`, `chats: true`; контакты — нет), без срока хранения; «Отвязать» эти данные не удаляет; база сессии — вне копий `deploy.sh`. Срок хранения, `chats: false` и удаление данных WAHA при «Отвязать» (`DELETE /api/sessions/default` после `logout`) не вводятся до нового решения владельца; пересмотреть до подключения рабочего номера (этап 6). Номер привязан по QR 2026-10-11.

**Решение владельца о хранилище контактов WAHA, 2026-10-12: «Включи хранение контактов и запиши это в плане».** Отменяет I-1 только для контактов: `gows.storage.contacts: true` (`waha-session-config.ts`); остальное хранилище WAHA — как в I-1 (сообщения и чаты, без срока хранения, «Отвязать» данные WAHA не удаляет). Адресная книга личного номера хранится только внутри WAHA на нашем сервере (базы роли `waha`, вне копий `deploy.sh`); платформа читает из неё имена только номеров списка, не чаще раза в сутки, и хранит у себя только их (`customers.contact_name`); содержимое хранилища не журналируется и в живой проверке не выводится. Включается одним «Перезапустить» в «Каналах» (он пишет конфигурацию кода; WAHA останавливает и запускает сессию с ней, привязка остаётся). Если для этого понадобятся QR, повторная привязка или пересоздание сессии — не делается, это вопрос владельцу.

**Решения владельца 2026-10-12 (живая проверка и план 4b):**

- Имя контакта из адресной книги телефона, имя WhatsApp и фото профиля **храним — только для номеров из списка разрешённых**; к WAHA о них — только о номерах списка, не чаще раза в сутки; о номере, убранном из списка, — не спрашивать (сохранённое остаётся). Фото — файл нашего хранилища, отдаётся через наш API; внешних ссылок в админке нет.
- «Перезапустить» в разделе «Каналы» — один раз во время живой проверки (выполняет координатор сам). «Отвязать номер» и сканирование QR — никогда.
- Бот в группах не отвечает никогда; «Отвечать всем» — только на рабочем номере, этап 6 («Переносы из части 4b»).
- Хранилище контактов WAHA — **включить** («Включи хранение контактов и запиши это в плане»); у нас — только номера списка.

## 7. Скорость, оптимизация и масштабирование

Правила этапов 1 (раздел 10) и 2 (раздел 7) действуют. Для каналов добавляется:

- **Приём за миллисекунды.** Обработчик webhook проверяет подпись, разбирает конверт, сверяет чат со списком из кеша процесса и только для разрешённого чата пишет сырое событие и задачу в одной транзакции; ответ 200. Никаких запросов к WAHA, S3 или модели внутри обработчика. Отброшенное событие не стоит ни одного запроса к базе. Цель — ответ быстрее 100 мс под нагрузкой для принятого события и единицы миллисекунд для отброшенного; замер — в части 7 на настоящем потоке личных сообщений.
- **Через очередь.** Всё, что дольше записи, — в задачах worker: разбор события (`webhook.process`), отправка (`message.send`), медиа (`media.fetch`), сторож и сверка. Задачи одного чата — по одной (ключ — чат), разных — параллельно, с пределом одновременных задач на очередь.
- **Идемпотентность на трёх уровнях.** Сырое событие уникально по (`channel`, `source_id` — `id` события WAHA); сообщение — по (`channel`, `external_id`); исходящее — по своему `id` и заранее заданному идентификатору WAHA. Повторы WAHA, pg-boss и сверка не создают дублей; клиент и диалог создаются под блокировкой идентификаторов (часть 1).
- **Повторы с потолком.** `webhook.process` и `media.fetch` — с нарастающей задержкой и пределом попыток; `message.send` — до 5, затем `failed`. Ошибки 463/475 и ограничения из `/timelock` и `/capping` не повторяются вслепую: отправка новым контактам приостанавливается до времени снятия. Повторы самого WAHA — `exponential`, несколько попыток; потерянное после них добирает сверка.
- **Темп.** Общий предел исходящих в минуту, предел на контакт в час, пауза между сообщениями одного диалога со случайным разбросом, время «печатает» по длине ответа — всё через время старта задачи (`startAfter`), worker не спит внутри задачи. Стартовые значения — консервативные (WAHA советует 30–60 с между первым и вторым сообщением и не больше 4 в час контакту, который ответил); меняются в настройках после проверки.
- **Медиа потоком**, с пределом размера и таймаутом; автоматическое скачивание медиа в WAHA для чужих чатов выключено (раздел 3).
- **Рост таблиц.** `channel_events` хранится 30 дней и чистится пачками (часть 1). `messages` и `attachments` — по сроку из закона КР (спецификация, вопрос 4); до решения не удаляются.
- **Запросы админки.** Список диалогов — по индексу (`last_message_at`, `id`); переписка — по (`conversation_id`, `occurred_at`, `id`) без `OFFSET`; непрочитанное хранится в диалоге (часть 1).
- **WebSocket.** Одно соединение на вкладку, в сообщениях — идентификаторы и короткие поля; рассылка из worker через `LISTEN/NOTIFY` работает и с несколькими экземплярами web.
- **WAHA и память.** `mem_limit` по замеру части 4; глубина синхронизации истории минимальная — это и память, и приватность личного номера.

## 8. Риски этапа

- **Блокировка личного номера владельца.** Связанное устройство на сервере в Германии и автоматические ответы — повышенный риск ограничений; при блокировке владелец теряет свой личный WhatsApp, возможно надолго. **Риск принят владельцем 2026-10-09.** Меры: только ответы на входящие и только разрешённым номерам, темп и пределы спецификации, малый объём, никаких рассылок и первых сообщений; при 463/475 сессия не перезапускается и QR не сканируется заново.
- **Приватность личной переписки.** WAHA видит все чаты аккаунта. Меры: отбрасывание при приёме до записи (две линии, тесты на каждый вид события), минимальная синхронизация и журнал WAHA, база сессии вне копий. Остаётся: само связанное устройство имеет доступ ко всей переписке — это свойство WhatsApp, а не нашего кода; часть 4 записывает, что именно хранит WAHA.
- **Ошибка в списке.** Неверно внесённый номер открывает обработку чужого чата. Меры: список короткий (до 20), каждое изменение — в журнале настроек с автором; пустой список закрывает всё.
- **LID без номера.** Если WAHA не сопоставит LID разрешённого номера, его сообщения будут отброшены (проверка закрыта по умолчанию) — это видно по счётчику отброшенного; решается в части 4.
- **Формы событий GOWS отличаются от OpenAPI.** Используем только документированные поля, проверяем схемами; адаптер пишется по OpenAPI и сверяется на живом номере в части 4.
- **Push-уведомления на телефоне владельца** могут пропасть при работе сессии; проверка — в части 4.
- **Потерянные события.** После исчерпания повторов WAHA событие не присылает; сверка добирает только последние сообщения разрешённых чатов, правки и удаления во время разрыва не восстанавливаются.
- **Память 4 ГБ.** WAHA 250–390 МиБ в покое без номера; с личным аккаунтом больше. Если не хватит — сервер с 8 ГБ (спецификация, вопрос 8).
- **Instagram отложен.** Спецификация (раздел 16) считает этап 3 готовым, когда «менеджеры ведут WhatsApp и Instagram из админки»; после решения владельца — только WhatsApp. Instagram — отдельная часть или этап позже, за тем же интерфейсом канала.
- **Переход на рабочий номер (этап 6).** Список разрешённых номеров — режим проверки. Для рабочего номера нужен явный режим «все чаты, кроме исключений», импорт `preexisting` по всему списку чатов и список исключений спецификации; это решение этапа 6, а не изменение смысла пустого списка.

## 9. Итоги частей

Заполняется по мере выполнения, как в этапе 2.

### Часть 1 — диалоги: данные и разрешённые номера (2026-10-09)

- Шесть задач по плану `01-conversations-data.md`, коммиты 3066863…ef2f0a3. План перед выполнением прошёл построчную проверку с применением; исправлены ошибка приоритета `or` в обновлении клиента (имя и номер уходили в чужие карточки) и утечка номера и текста через ошибки Drizzle в pg-boss.
- Итоговая проверка: 0 критичных, 1 важное — правки, удаления и статусы не проверяли список номеров; исправлено в 17fca96 вместе с понятным текстом не-базовых ошибок. Остальные замечания — в «Переносы из части 1».
- `pnpm check`: 119 файлов, 1699 тестов; `pnpm build && bash scripts/e2e-smoke.sh` — без ошибок. Миграция 0012 только создаёт таблицы.

### Часть 2 — конвейер каналов (2026-10-10)

- Девять задач по плану `02-channel-pipeline.md`, коммиты 023e93e…b7c9468. План перед выполнением прошёл построчную проверку с применением; исправлены запись каждого запроса webhook в журнал запросов и сырые ошибки шлюза (адрес чата — номер) в pg-boss.
- Итоговая проверка: 0 критичных, 1 важное — пересекающиеся запуски `message.send` отправляют дважды; отложено в часть 3 как обязательное до подключения отправки WAHA (на сервере отправлять пока нечем). Исправлены в 50d5a84: лишний файл при сбое записи вложения, тест удалённого из списка номера. Остальное — в «Переносы из части 2».
- `pnpm check`: 132 файла, 1841 тест; `pnpm build && bash scripts/e2e-smoke.sh` — без ошибок. Без ключа подписи webhook отвечает 401 на любой запрос.

### Часть 3 — адаптер WhatsApp через WAHA (2026-10-10)

- Десять задач по плану `03-whatsapp-adapter.md`, коммиты 951b33c…ee3402e и коммит задачи 10 (последний). Список разрешённых номеров — до любой записи и до любого вызова WAHA о контакте; решения владельца по вопросам 1–8 — в разделе 6.
- `pnpm check`: 144 файла, 2002 теста; `pnpm build && bash scripts/e2e-smoke.sh` — без ошибок. Compose с ключами WAHA и без них, `bash -n deploy/deploy.sh`, `caddy validate` — проверены без запуска контейнеров.

### Часть 3 — адаптер WhatsApp (WAHA) (2026-10-10)

- Десять задач по плану `03-whatsapp-adapter.md`, коммиты 3df7875…39637b8. Исправления по проверке плана внесены правкой текста без повторного прогона; при выполнении найдены и исправлены две ошибки плана (порядок проверок в `waha-events.ts`, ожидание теста синхронизации контактов). Отдельных проверок задач не было: сверка файлов с планом — без расхождений.
- Итоговая проверка: 0 критичных, 2 важных. Исправлены в 0311412: одна ошибка WAHA больше не останавливает синхронизацию контактов; пароль роли WAHA не попадает в `deploy.log` и журнал базы. Обязательные пункты части 2 закрыты. Хранение WAHA (I-1) — решение владельца до сканирования QR в части 4 (раздел 6).
- `pnpm check`: 144 файла, 2003 теста; `pnpm build && bash scripts/e2e-smoke.sh` — без ошибок. Без ключей WAHA стек запускается как раньше, без сервиса `waha`.

### Часть 5 — сторож и сверка (2026-10-10)

- Двенадцать задач по плану `05-watchdog-reconcile.md`, коммиты 2ec4242…f056709, по `docs/superpowers/PROCESS.md`: автор применил план один раз (до записи порядка — с отдельной сборкой; второй прогон остановлен), построчная проверка в копии автора, исправления — правкой текста. При выполнении найдены и исправлены три ошибки плана (тип в тесте, форматирование, ожидание порядка шагов); отдельных проверок задач не было — сверка файлов с планом без расхождений.
- Итоговая проверка: 0 критичных, 2 важных (предел перезапусков не покрывал перезапуски по сбоям отправки и тишине; срок ограничения можно было сократить) — исправлены в 0a05daa вместе с темпом отпущенных сообщений. Перенос в часть 4: перезапуск по сбоям отправки, за которым следует настоящее падение сессии, сбрасывает счётчик при следующем WORKING (перезапуски не чаще раза в 10 минут).
- `pnpm check`: 153 файла, 2132 теста; `pnpm build && bash scripts/e2e-smoke.sh` — без ошибок. Без WAHA новые задачи ничего не делают.

### Часть 4 — WAHA на личном номере: код (2026-10-12)

- Задачи 1–6 плана `04-waha-live-check.md`, коммиты 65272f9…2d59d6e, по `docs/superpowers/PROCESS.md`. Причина: на живом номере каждое сообщение отбрасывалось как `no-chat` — GOWS присылает `to: null`, входящее — от `<LID>@lid`, своё — только в id `true_<чат>_<id>`. Исправлено во всех путях (приём, события, сверка); свой номер и LID — не клиент. Безопасная запись форм webhook (выключена, только память, только с сервера). Пароли панели WAHA создаёт `deploy.sh`, в журнал не попадают.
- Итоговая проверка: 0 критичных, 0 важных. Мелкие — в часть 7: сверка своего чата, если владелец внесёт свой номер в список; входящий чат не сверяется с чатом в id (проверить форму группы GOWS в задаче 7); запись форм оставляет служебные слова и имена ключей (перед шагом 6 задачи 7 проверить и латиницу); пустая сторона сообщения; список слов в README.
- `pnpm check`: 158 файлов, 2180 тестов; `pnpm build && bash scripts/e2e-smoke.sh` — без ошибок. Задача 7 (проверка на живом номере) — после выкладки, без выкладки части 6 в это время.

### Часть 6 — раздел «Диалоги» в админке (2026-10-12)

- Двенадцать задач по плану `06-admin-conversations.md`, коммиты 2860497…7d3c780, по `docs/superpowers/PROCESS.md`: план применён один раз автором, построчная проверка в копии автора, исправления — правкой текста; сверка файлов с планом без расхождений. В ветку влита часть 4 (62f657c, обе записи README сохранены). Закрыты переносы части 5 в часть 6: индексы `last_message_at` по статусу и ответственному (миграция 0017), общий темп отправки при нескольких worker (блокировка темпа).
- Итоговая проверка: 0 критичных, 0 важных, 8 мелких. Исправлено: нестабильный тест сторожа (время базы против времени Node, 50693dc), README (m8). В часть 7: чтение сессий пульсом WebSocket — одно на токен (m2); 11-я вкладка после отказа 4429 подключается снова с наибольшим интервалом (m3); ожидание порядка за ответом без задачи — реже 2 с (m4); на сервере — панель подключается к `wss:` в Safari, иначе `connect-src 'self' wss://<host>` (m7). Без изменений: `abandon` и «печатает» следующего ответа (m5, проверка на живом номере); уведомления о старых сообщениях из сверки — вместе со звуком этапа 4 (m6).
- `pnpm check`: 173 файла, 2284 теста; `pnpm build && bash scripts/e2e-smoke.sh` — без ошибок. Новых переменных окружения нет; миграции только добавляют.
- Выложена до проверки на живом номере части 4 (задача 7, шаги 3–9) по решению владельца 2026-10-12 («пока нет времени»): проверка — позже, запись форм включается заново перед ней.

### Часть 7 — сквозная проверка: код (2026-10-12)

- Задачи 1–7 плана `07-end-to-end.md`, коммиты f15b3f9…c8ad9aa, по `docs/superpowers/PROCESS.md`: план применён автором один раз, построчная проверка в копии автора (1 блокер — свой чат только для `message.any`; 3 важных), исправления — правкой текста. Сверка файлов с планом — без расхождений; одно отступление плана: в задаче 6 тест падал дважды, а не один раз (`RESTART_ROW_MS` до экспорта) — исправлен текст плана. Задачу 7 (документы) выполнил координатор.
- Итоговая проверка: 0 критичных, 1 важное — падение сессии позже часа после ряда по сбоям отправки или тишине продолжало старый ряд, и потолок перезапусков мог навсегда остановить подъём сессии; исправлено в 1e3c9fa (новый ряд с 1, потолок такого ряда не держит) вместе с текстом про 4429 (М1); М2, М3 — в «Переносы из части 7», М4 — без изменений.
- `pnpm check`: 176 файлов, 2298 тестов; `pnpm build && bash scripts/e2e-smoke.sh` — без ошибок. Миграций, переменных окружения и зависимостей нет. Задача 8 (живая проверка на сервере с владельцем) — после выкладки; «Перезапустить» один раз разрешён владельцем (2026-10-12).

### Часть 4 — проверка WAHA на личном номере (2026-10-12)

- Задача 7 плана `04-waha-live-check.md` выполнена после выкладки части 6 (владелец отложил её до выкладки). Шаг 1: сессия пережила перезапуск WAHA без QR (`WORKING`, `connected 1`, `lids 1`), строк с паролями в журнале WAHA — 0. Запись форм — 09:50–10:35, затем выключена.
- Шаг 4 (окно 2 ч): события `message.any` 32, `message.ack` 33, `message.edited` 1, `message.revoked` 1, `message.reaction` 1; сообщения клиента — текст 9, фото 2, голосовые 2; ответы с телефона — 19, все `delivered` (`read` не пришло ни одного); правок 1, удалений 1, реакций 1 (реакция владельца с телефона не хранится — решение 7 части 3); повторов 0; задачи `webhook.process` 68 — все `completed`.
- **Расхождение:** все 4 вложения (фото 2, голосовые 2) — `failed`, «Файл не получен»: `fetchMedia` в `waha-gateway.ts` требует `to`, а GOWS присылает `to: null` (в части 4 исправлены приём, события и сверка, но не загрузка файла). Исправление — в плане `04b-live-fixes.md`.
- Шаг 5: отброшенного 0 — другой переписки у владельца в этот час не было (ответ владельца). В журналах web и worker — 0 номеров и идентификаторов чатов (6 совпадений шаблона — UUID событий и задач); журнал WAHA — 5 строк, 0 номеров (только подсчёт).
- Шаг 6: 41 форма, все `admitted`; цифр, кириллицы и букв в идентификаторах — 0; латиница в значениях — только маски идентификаторов. Формы сохранены у координатора (вне репозитория).
- Шаг 7: память — waha 260 МиБ из 1 ГиБ, db 133, web 85, worker 84, caddy 16; соединения `amin` 6; баз WAHA 2, 49 МБ; в образе WAHA есть `curl` и `node` (нет `wget`) — для `healthcheck`; `docker diff` WAHA пуст — запись только в тома (`read_only: true` возможен).
- Шаг 8: сверка находила 0–11 сообщений, добавила 0 — webhook ничего не потерял.
- Владелец: **push-уведомления на телефоне не приходили** (ни о тестовом номере) — исследование в `04b-live-fixes.md`. Пожелания владельца по «Диалогам» (Enter, эмодзи, прокрутка, имя и аватар, правка, ответ на сообщение) — там же.

### Часть 4b — исправления по живой проверке: код (2026-10-12)

- Десять задач по плану `04b-live-fixes.md`, коммиты 63c6e10…c33d008. План прошёл построчную проверку в копии автора (CRITICAL 0, IMPORTANT 2: хранилище контактов по решению владельца — «Перезапустить» пишет конфигурацию кода; повтор сбойного профиля через час), исправления внесены правкой текста. Сверка файлов с планом после каждой пачки — 0 расхождений; расхождения только в формулировке «не найдено» у `findByRole` и в числе тестов исправленной задачи 9 (2346 вместо 2344 в задаче 10).
- Итоговая проверка (полная: личные данные, доступ, выкладка): CRITICAL 0, IMPORTANT 1 — «Перезапустить» при остановленной сессии не писал конфигурацию (хранилище контактов осталось бы выключенным); исправлено в c6bd249 вместе с тремя мелочами (имена сохраняются при сбое фото, устаревший адрес фото не удаляет наше, ZWJ в именах остаётся). Остальное — в «Переносы из части 4b».
- 2349 тестов, 187 файлов; `pnpm build` и `e2e-smoke.sh` прошли. Миграции 0019 (`messages.reply_to_id`) и 0020 (профиль клиента).
- Шесть сообщений владельца с телефона 15:33–17:28 2026-10-12 (до исправления) сверка не досоздаёт: на них уже записаны отброшенные события сверки. Восстановление — только по слову владельца.
- Живая проверка — задача 11 плана, вместе с задачей 8 части 7.
```

- [ ] **Step 2: Проверки**

Run: `pnpm check`

Expected: код выхода 0; `Test Files  195 passed (195)` и `Tests  2379 passed (2379)`.

Run: `pnpm build && bash scripts/e2e-smoke.sh`

Expected: код выхода 0; в конце вывода — `migrate: "applied":22`, `admin served: 1`, `page: 200 text/html; charset=utf-8`, `api 404: 404 application/json; charset=utf-8`, `e2e exit: 0 3 passed`, `web exit: 0`, `error lines: 0`.

- [ ] **Step 3: Коммит**

```bash
git add README.md docs/superpowers/plans/2026-10-09-stage-3/README.md docs/superpowers/plans/2026-10-09-stage-3/04c-refresh.md
git commit -m "docs(stage-3): part 4c, the refresh of the conversations" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Run: `git status --short`

Expected: пустой вывод.


### Task 8: Живая проверка после выкладки (координатор)

**Выполняет координатор, не исполнитель задач 1–7.** После слияния ветки в `main`, зелёного CI и успешной выкладки. Функции `on_server` и `psql_server` и все правила — из задачи 8 части 7 (`07-end-to-end.md`): только числа, виды и состояния; журнал контейнера WAHA не читается; QR не сканируется, «Отвязать номер» не нажимается, «Перезапустить» не нужен. Данные меняет только сама кнопка «Обновить»; руками в базе ничего не меняется.

**Files:** нет (наблюдения; итоги — коммит документации координатора, шаг 5).

- [ ] **Step 1: Исходные числа**

Run:

```bash
psql_server <<'SQL'
select 'migrations', count(*) from drizzle.__drizzle_migrations;
select 'from phone 2026-10-12 15:30-17:30', count(*) from messages where author = 'manager' and manager_id is null and occurred_at >= '2026-10-12 15:30+06' and occurred_at < '2026-10-12 17:30+06';
select 'files', status, count(*) from attachments group by status order by status;
select 'refresh jobs', count(*) from pgboss.job where name = 'conversation.refresh';
SQL
```

Expected: `migrations 22`; `from phone …` — 0 (шесть сообщений не сохранены); `files failed` — 4 (или сколько осталось после 4b); `refresh jobs 0`. В «Каналах» (администратор) — предупреждение «За последние сутки не сохранено сообщений: N» (N — число; если 2026-10-12 уже больше суток назад — предупреждения может не быть: окно сигнала — сутки, а кнопка возвращает события за все 30 дней хранения).

- [ ] **Step 2: «Обновить» у тестового диалога**

Открыть тестовый диалог в «Диалогах», нажать «Обновить» в заголовке. Записать: индикатор на кнопке был (да/нет), строку итога («Добавлено сообщений: N, файлов загружено: M») — только числа. Сразу нажать ещё раз (в пределах 30 с): итог тот же, новой задачи нет.

Run:

```bash
psql_server <<'SQL'
select 'from phone 2026-10-12 15:30-17:30', count(*) from messages where author = 'manager' and manager_id is null and occurred_at >= '2026-10-12 15:30+06' and occurred_at < '2026-10-12 17:30+06';
select 'files', status, count(*) from attachments group by status order by status;
select 'refresh jobs', state, count(*) from pgboss.job where name = 'conversation.refresh' group by state;
SQL
on_server 'sudo -u deploy docker compose logs --no-color --since 30m worker 2>&1 | grep "conversations refreshed" | grep -o "\"conversations\":[0-9]*,\"events\":[0-9]*,\"messages\":[0-9]*,\"files\":[0-9]*,\"failed\":[0-9]*" | sort | uniq -c'
```

Expected: `from phone …` — **6** (сообщения 15:33–17:28 вернулись; в админке — на своих местах в переписке); `files stored` выросло на число загруженных (файлы 2026-10-12 могли уже исчезнуть у WhatsApp — тогда они остаются `failed` с новой причиной, это записывается числом); `refresh jobs completed 1`; строка журнала — `"messages":` не меньше 6, `"failed":0` (или число сбоев — записать).

- [ ] **Step 3: «Обновить» над списком**

В списке «Диалогов» нажать «Обновить» (все диалоги). Записать итог числами. Повторное нажатие в пределах 2 минут — тот же итог. В «Каналах» предупреждения о потерях нет (или N = 0).

- [ ] **Step 4: Повтор ничего не дублирует**

Через минуту после шага 3 снова нажать «Обновить» у тестового диалога: итог «Добавлено сообщений: 0» (если за это время ничего не терялось), `from phone …` по-прежнему 6.

- [ ] **Step 5: Записать итоги**

В README этапа, §9 — подраздел «Часть 4c — «Обновить»: живая проверка» (коммит документации координатора): только числа и да/нет из шагов 1–4 — сообщения 2026-10-12 до и после (0 → 6), файлы по состояниям до и после, итоги обоих нажатий, частота (повтор вернул ту же задачу: да/нет), предупреждение «Каналов» до и после. Ответы владельца на вопросы 1–4 — в §6.
