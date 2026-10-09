# Этап 3, часть 2. Конвейер каналов — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Появляется путь сообщений между каналом и слоем данных части 1 — общий для любого канала и закрытый для всего, чего нет в списке разрешённых номеров. Webhook WhatsApp (WAHA) принимается публичным маршрутом: подпись HMAC-SHA512 проверяется по сырому телу до разбора JSON, затем конверт и чат сверяются со списком `whatsapp.allowedNumbers` из кеша настроек — и только событие разрешённого чата пишется в `channel_events` вместе с задачей `webhook.process` в одной транзакции. Чужие номера, группы, статусы, каналы, рассылки, чат по LID и их подтверждения, правки, удаления и реакции отбрасываются при получении: ответ 200, в базе, очереди и журнале — ничего, кроме счётчика по видам событий раз в минуту. Worker читает событие через шлюз канала в сообщения (`webhook.process`), копирует файлы в хранилище (`media.fetch`) и отправляет ответы (`message.send`: идентификатор канала — до отправки, блокировка диалога — до сообщения, повторная проверка `queued`, темп, до пяти повторов). Шлюза WAHA в этой части нет (часть 3): конвейер проверяется тестовым каналом.

**Architecture:** Новый модуль `apps/api/src/channels/`. Интерфейс канала — две части по ролям: `ChannelIntake` (web: `receive(delivery)` → `unauthorized` | `dropped` с причиной | `admitted` с `sourceId`, видом и тем, что хранится) и `ChannelGateway` (worker: `interpret(event)` → `ChannelUpdate[]`, `newMessageId`, `send`, `fetchMedia`). WhatsApp: `whatsapp/waha-ids.ts` (`chatOf` — вид чата по идентификатору, `canonicalMessageId` — одна форма идентификатора сообщения), `whatsapp/waha-signature.ts` (`hasValidWahaSignature`), `whatsapp/waha-intake.ts` (`WahaIntake`). Приём: `WebhookController` (`POST /api/webhooks/:channel`, `@Public()`, `@AnyOrigin()`, `@RouteConfig({ rawBody: true })`), `WebhookReceiver` (событие и задача в одной транзакции), `DroppedChannelEvents` (счётчик и строка журнала раз в минуту), `ChannelsWebModule`. Worker: `ChannelEventProcessor` (`webhook.process`), `MediaFetcher` (`media.fetch`) над `FileStorage` (`apps/api/src/files/`: интерфейс и `LocalFileStorage` в каталоге `MEDIA_DIR`), `OutgoingMessages` (`queueReply`), `send-pace.ts` (`SEND_PACE`, `nextSendAt`), `MessageSender` (`message.send`), `ChannelsWorkerModule.forRoot(gateways)`. Очереди `webhook.process`, `message.send`, `media.fetch` — в реестре `queues.ts`; обработчики — в `worker.module.ts` (`isLastAttempt(job)` из `job-runner.ts`). Миграция `0014_messages_send_indexes` — два частичных индекса `messages` под темп и отмену ответов AI. Тестовый канал — `apps/api/test/support/test-channel.ts`.

**Tech Stack:** то же, что в этапах 1 и 2 (Node.js 24, TypeScript 6, NestJS 12 на Fastify 5, zod 4, Drizzle 0.45 и PostgreSQL 18, pg-boss 12, Vitest 5). Новых зависимостей нет: HMAC — `node:crypto`, файлы — `node:fs` и `node:stream`.

**Spec:** `docs/superpowers/specs/2026-10-05-travel-platform-design.md` — раздел 3 (модуль `channels`), 8 «Каналы» (один интерфейс для каналов; HMAC WAHA; `message.any`, `fromMe` и `source`; идентификатор без приставки чата; `media.fetch` сразу; «Общее»: обработчик только сохраняет событие и ставит задачу, повтор по `external_id`, `queued` → `message.send` → `sent`, до 5 повторов, затем `failed` и «Ошибки»), 10 (задачи и идемпотентность), 11 (менеджер и AI одновременно), 12 (подпись каждого webhook). Общий план этапа: `docs/superpowers/plans/2026-10-09-stage-3/README.md` — решения владельца 1–4, разделы 3 (проверка списка, отброшенное событие, виды событий, приём, разбор, ключ сообщения, исходящие, темп, порядок, вложения), 4 (часть 2 и «Переносы из части 1»), 5, 7, 8. Факты о WAHA — `docs/discovery/07-channels-refresh.md`, раздел 3.4 (конверт, заголовки HMAC, `WAMessage`, `message.revoked`).

**Откуда взят код плана.** План написан без черновой сборки (порядок этапа 2): код набран в копии `main` eca8211 задача за задачей; SQL миграции `0014` — вывод drizzle-kit 0.31.11. Затем план применён буквально к чистой копии `main` eca8211 задача за задачей (`apply-step.mjs`: файлы — ровно как в блоках кода плана, команды — как написаны): строки `Tests`, `Test Files` и описания падений ниже — из этого прогона; после каждой задачи `pnpm check` завершался с кодом 0, после задачи 9 — `pnpm build` и `bash scripts/e2e-smoke.sh` без замечаний. До части — `Tests  1699 passed (1699)` и `Test Files  119 passed (119)`, последняя миграция `0013_conversations_triggers`; шаг 1 задачи 1 проверяет, что заменяемые целиком файлы — те же. Если результат команды отличается от указанного — это расхождение плана с реальностью: остановитесь и сообщите. Для шагов «тесты падают» главное — какие тесты падают и почему.

**Решения части 2** (общий план задаёт направление; подробности выбраны здесь, легко поменять):

| Что | Значение | Где |
| --- | --- | --- |
| Разбиение | девять задач: индексы; идентификаторы WhatsApp, подпись и ключ; приём WAHA и счётчик отброшенного; маршрут webhook и очереди; `webhook.process` с тестовым каналом; хранилище и `media.fetch`; постановка ответа и темп; `message.send`; задачи в worker и README | — |
| Интерфейс канала | две части по ролям процесса: `ChannelIntake` в web (подпись, конверт, допуск — без вызовов наружу) и `ChannelGateway` в worker (смысл события, идентификатор исходящего, отправка, файл). Новый канал (Instagram позже, официальный API WhatsApp) — свой приём и свой шлюз за теми же интерфейсами | `channel-intake.ts`, `channel-gateway.ts` |
| Что из WAHA здесь, а что в части 3 | Здесь — всё, что нужно приёму, чтобы отбрасывать чужое до записи: подпись, конверт, вид чата, сверка номера со списком, каноническая форма идентификатора. В части 3 — шлюз WAHA (разбор `payload` по OpenAPI в `ChannelUpdate`, `new-message-id`, отправка seen → typing → пауза → stop → send → offline, скачивание медиа), LID разрешённых номеров, Compose. До части 3 у worker нет шлюзов: событие `whatsapp` в `webhook.process` ушло бы в «Ошибки» («the channel whatsapp has no gateway»), но событий нет — WAHA ещё не подключён, а без `WAHA_WEBHOOK_HMAC_KEY` приём отвечает 401 всему | `channels-worker.module.ts` |
| Подпись | `X-Webhook-Hmac` — HMAC-SHA512 тела в hex (регистр не важен), `X-Webhook-Hmac-Algorithm` — `sha512` или нет заголовка; сравнение `timingSafeEqual`; ключ — `WAHA_WEBHOOK_HMAC_KEY` (`Secret`, не меньше 32 символов без пробелов). Нет ключа — 401 на всё. Формат (hex) сверяется на живом номере в части 4 | `waha-signature.ts`, `config.ts` |
| Сырое тело | разборщики тела регистрирует `configureHttpApp` (`app.useBodyParser`): маршрут с `@RouteConfig({ rawBody: true })` получает JSON-тело `Buffer`ом, остальные — разобранный JSON парсером Fastify, как раньше; urlencoded — тоже как раньше (`node:querystring`). Предел — прежний 1 МиБ. `text/plain` Fastify разбирает сам — на маршруте webhook это 401 (подпись не над нашими байтами); другой тип — 415 | `create-http-app.ts` |
| `Origin` | маршрут снимает проверку явно: `@AnyOrigin()` (метаданные `auth:anyOrigin`, `SameOriginGuard` их читает). Сессии нет (`@Public()`) | `auth.decorators.ts`, `same-origin.guard.ts` |
| Допуск | порядок: подпись → JSON → конверт (`id`, `event`, `session`, `payload`; zod, остальные поля как пришли) → сессия `default` → вид события → чат → список. Хранятся `message.any`, `message.ack`, `message.edited`, `message.revoked`; `message.reaction` (куда класть — решит часть 3) и `session.status` (сторож — часть 5) отбрасываются как `unused-event`. Чат — `from`, у своих сообщений (`fromMe`) — `to`, у удаления — из `payload.after` (или `before`). Номер — `<цифры>[:устройство]@c.us` или `@s.whatsapp.net`, проходит `PhoneNumberSchema`, есть в списке. Группа, статусы, канал, рассылка, LID (LID разрешённых номеров узнаёт часть 3; до неё — закрыто), неизвестный вид, нет полей чата, другая сессия, нечитаемый JSON — `dropped` с причиной | `waha-intake.ts`, `waha-ids.ts` |
| Ответ | 200 `{ ok: true }` — одинаково для принятого, повторного и отброшенного (WAHA повторяет всё, кроме 2xx; ответ ничего не говорит о списке); 401 — подпись; 404 — неизвестный канал | `webhook.controller.ts` |
| Отброшенное | ни одного запроса к базе (список — из кеша `SettingsService`, при пустом кеше — одно чтение на всех), ни строки в журнале на событие: `DroppedChannelEvents` считает по «канал вид причина» (вид — из списка подписки или `other`) и раз в минуту пишет `channel events dropped` с `dropped` и `total`; последние счёты — при остановке | `dropped-channel-events.ts` |
| Что хранится из события | конверт без `me` (номер самого аккаунта — владельца) и `environment`. `channel_events` уникальны по (`channel`, `source_id` = `id` события WAHA): повтор — `repeated`, ни строки, ни задачи. Запись — `withoutCustomerData` (ошибка базы без параметров запроса) | `webhook-receiver.ts` |
| Задачи и их данные | только UUID: `webhook.process` `{ eventId }`, `media.fetch` `{ attachmentId, eventId }` (ссылку на файл шлюз берёт из сохранённого события, а не из данных задачи), `message.send` `{ messageId }`. `webhook.process` — минута на попытку, повторы по умолчанию; `media.fetch` — `policy: 'exclusive'` с `singletonKey` = id вложения; `message.send` — `retryLimit: 5` («до 5 раз», спецификация), `retryDelay: 10` с ростом | `queues.ts` |
| Порядок | worker берёт задачи каждой очереди по одной (`localConcurrency: 1`, один worker) — события и отправки одного чата не перемешиваются. Группы pg-boss по чату (`group`) понадобятся, только когда worker станет больше одного; тогда же — ключ без номера (чат в pg-boss не пишется) | — |
| `webhook.process` | событие → шлюз → изменения → слой данных части 1 (вторая линия списка) → `processed_at`. Изменение несохранённого сообщения (`missing`) — в журнал, без повтора: ждать нечего, сообщение могло быть не допущено. Неизвестная форма — `ChannelEventShapeError` → `TerminalJobError`, текст называет только наш id события. Файлам — `media.fetch` для каждого вложения `pending`, и для повторного сообщения тоже | `channel-event-processor.ts` |
| Каноническая форма id | `canonicalMessageId`: голый id (`[0-9A-Za-z]{1,128}`) как есть; `true_/false_<чат>_<id>[_<участник>]` → `<id>`; иное — `undefined` (шлюз бросает `ChannelEventShapeError`). Применяет шлюз ко всем id: входящее, с телефона, ack, правка, удаление, `new-message-id` | `waha-ids.ts` |
| Хранилище | интерфейс `FileStorage` (`put` с пределом и `signal`, `read`, `remove`); пока S3 нет — `LocalFileStorage(MEDIA_DIR)`: временный файл и `rename`, ключ `[a-z0-9-]` частями через `/`. Ключ — `<канал>/<год>/<месяц>/<id вложения>` по времени создания вложения (повтор пишет туда же). Без `MEDIA_DIR` — `null` | `files/` |
| `media.fetch` | не больше 25 МиБ и 15 с на попытку (внутри 20 с остановки контейнера). Файла у канала нет (`MediaUnavailableError`) или он больше предела — `failed` с причиной, без повтора; другой сбой — повтор, последняя попытка — `failed` («the file could not be fetched»); без хранилища — `failed` и `TerminalJobError`; контакт не из списка — `failed`, файл не забирается | `media-fetcher.ts` |
| Постановка ответа | `OutgoingMessages.queueReply`: блокировка строки диалога, проверка списка, `queued` и задача `message.send` в одной транзакции; `missing` / `refused` / `not-ai` (ответ AI в диалог `human`) — ничего не пишется. Ответ менеджера — `human` и отмена неотправленных ответов AI. Нового диалога не создаёт: система не пишет первой | `outgoing-messages.ts` |
| Идентификатор до отправки | **отступление от буквы общего плана** («в той же транзакции, что ставит сообщение в очередь»): идентификатор у канала (`new-message-id` — вызов WAHA) берёт сама задача `message.send` перед захватом и сохраняет отдельной записью (`WHERE external_id IS NULL`), а не постановка. Причина: в транзакции нельзя ждать WAHA, а постановка не должна зависеть от того, жив ли WAHA (спецификация: при потере сессии исходящие остаются в очереди). Цель та же: идентификатор записан до отправки, все попытки идут с ним, эхо (`true_<чат>_<id>`) — `duplicate`. Вопрос владельцу 1 | `message-sender.ts` |
| `message.send` | 1) нет `external_id` — взять и сохранить; 2) захват: `SELECT … FOR UPDATE` строки диалога, затем строки сообщения (порядок `ConversationModes` и `recordFromPhone`), дальше — только `queued`; ответ AI в диалоге `human` — `cancelled`; контакт не из списка — `failed`; темп; `occurred_at` и `last_message_at` — момент отправки; 3) отправка вне транзакции (10 с); 4) `sent` из `queued` или `cancelled` (менеджер успел отменить, пока ответ уходил, — канал его уже получил). `ChannelSendError(retryable: false)` — `failed` и сразу «Ошибки»; иной сбой — повтор, последняя попытка — `failed` («the channel did not take the message»; без идентификатора — «the channel gave no id for the message») | `message-sender.ts` |
| Темп | `SEND_PACE`: 6 исходящих номера в минуту, 20 контакту в час, пауза 5 с + до 5 с случайно между исходящими диалога (вопрос владельцу 2). Считаются ушедшие (`sent`, `delivered`, `read`), в том числе с телефона. Сверх предела — новая задача `message.send` со `startAfter` в той же транзакции захвата, текущая завершается: worker не спит. Настройками группы «WhatsApp» станут в части 6 | `send-pace.ts` |
| Индексы | `messages_out_status_occurred_at_idx` (`status`, `occurred_at`) `WHERE direction = 'out'` — предел в минуту; `messages_queued_conversation_id_idx` (`conversation_id`) `WHERE status = 'queued'` — отмена ответов AI. Предел на контакт и пауза — по существующему (`conversation_id`, `occurred_at`, `id`). Сейчас таблица пуста — обычный `CREATE INDEX` | `schema.ts`, `0014` |
| Журнал и ошибки | только наши UUID, виды и исходы: `channel event stored` (`eventId`, `event`), `channel event applied` (`eventId`, `update`, `outcome`), `file stored` / `file not stored` (`attachmentId`, размер, причина), `message sent` / `message not sent` / `message deferred` / `message failed` (`messageId`, исход, время). Тексты ошибок задач и причины в `messages.error` и `attachments.error` — фразы о канале или файле | — |
| Переменные | `WAHA_WEBHOOK_HMAC_KEY`, `MEDIA_DIR` — в `EnvSchema` и `.env.example`. В `deploy/compose.yaml`, `deploy.sh` (пробный запуск) и `Dockerfile` (каталог для тома) их добавит часть 3 вместе с контейнером WAHA и томом файлов: до неё на сервере их некому использовать | `config.ts` |
| Не в этой части | шлюз WAHA, LID, `preexisting`, реакции, Compose и закрытие `/api/webhooks/*` в Caddy от интернета (часть 3); сторож, сверка, 463/475, `/capping` (часть 5); WebSocket, раздел «Диалоги», ответ менеджера из админки, темп настройками (часть 6); S3 (когда будет у владельца) | — |

**Сколько тестов проходит после каждой задачи.** До части — `Tests  1699 passed (1699)` и `Test Files  119 passed (119)` (`main` eca8211). Числа — из прогона плана:

| После задачи | Тестов больше на | Файлов тестов больше на | `Tests` и `Test Files` |
| --- | --- | --- | --- |
| 1 | 1 | 0 | 1700 и 119 |
| 2 | 40 | 3 | 1740 и 122 |
| 3 | 24 | 2 | 1764 и 124 |
| 4 | 17 | 1 | 1781 и 125 |
| 5 | 10 | 1 | 1791 и 126 |
| 6 | 22 | 2 | 1813 и 128 |
| 7 | 9 | 2 | 1822 и 130 |
| 8 | 13 | 1 | 1835 и 131 |
| 9 | 3 | 1 | 1838 и 132 |

**Часть готова, когда** все девять задач закоммичены, `pnpm check` из корня завершается с кодом 0 и `bash scripts/e2e-smoke.sh` проходит без замечаний.

## Global Constraints

Правила этапа 1 (разделы Global Constraints планов частей 1–7 и разделы 10–11 общего плана этапа 1), этапа 2 и части 1 этапа 3 действуют полностью. К ним добавляются:

1. **Список — до любой записи.** Приём решает по подписи, конверту и списку из кеша настроек; отброшенное событие не пишется ни в базу, ни в очередь, ни в журнал — только в счётчик. Слой данных части 1 проверяет список ещё раз; `media.fetch` и `message.send` — тоже (номер, удалённый из списка, перестаёт получать ответы и файлы не забираются).
2. **Ни номера, ни чата, ни текста** — в журнале, в данных задач (только UUID), в текстах ошибок задач, в `messages.error` и `attachments.error`, в ключах файлов. Тело webhook не попадает ни в журнал, ни в текст ошибки; ошибка базы — через `withoutCustomerData`.
3. **Транзакции короткие, без вызовов наружу**: вызовы канала (идентификатор, отправка, файл) — вне транзакций и с таймаутом внутри 20 с остановки; worker не спит внутри задачи — паузы через `startAfter`.
4. **Всё повторяемо**: повтор webhook, повтор задачи, два события одного сообщения одновременно, отправка и «взять» одновременно — без дублей, без взаимной блокировки (диалог, затем сообщение).
5. **Тесты не оставляют данных в общей базе прогона:** свои номера (`9965…` или `9967…` со случайным хвостом), удаление созданных клиентов, событий (по приставке `source_id`), задач своих очередей и своей строки настройки; файлы — во временном каталоге. Ни WAHA, ни WhatsApp, ни сеть, ни `.env` тесты не трогают; ключ подписи в тестах — выдуманная строка.
6. **Миграции только добавляют. Новых зависимостей нет. Instagram нет.**

## Review Focus

1. **Чужое не хранится.** Тесты: Task 3 (`drops %s of a number the allow-list does not have, either way`, `drops a message of %s, even with a listed number in it`, `drops every chat while the allow-list is empty`, `reads the chat of a deletion from the message that replaced the deleted one`), Task 4 (`keeps nothing of %s and answers like for any other`, `drops the receipts, edits and deletions of a chat the allow-list does not have`).
2. **Подпись до разбора.** Тесты: Task 2 (`the signature of a WAHA webhook`), Task 3 (`refuses a body without a valid signature before reading anything of it`, `refuses every webhook while no key is configured`), Task 4 (`checks the signature over the bytes that came, before reading them as JSON`, `takes a webhook whatever origin it names: the signature protects it`).
3. **Повтор и одновременность.** Тесты: Task 4 (`stores an event delivered twice once, with one job`), Task 5 (`applies an event read twice once…`, `makes one message of two events of one message read at once, by number and by LID`, `keeps the newest text when two edits of a message are read at once`), Task 8 (`sends a queued message once…`, `applies a send and a takeover at once one after the other, every time`).
4. **Эхо собственной отправки.** Тесты: Task 2 (`gives our own message, which comes back as true_…, the id it was sent with`), Task 8 (`takes the echo of our own message for a repeat, not for a message from the phone`, `sends every attempt with the same channel id`).
5. **Менеджер и AI.** Тесты: Task 7 (`hands the conversation to the manager who replies…`), Task 8 (`does not send an AI reply once a manager took the conversation`, `records a message a manager cancelled while it was on its way as sent: the channel has it`).
6. **Ничего личного в журнале и ошибках.** Тесты: Task 4 (журнал отброшенного), Task 5 (`writes no number and no text to the log`), Task 8 (`writes neither the number nor the text to the log`), Task 9 (`logs ids and outcomes, never the number or a text`); тексты ошибок — в тестах каждой задачи.

---

### Task 1: Индексы отправки

Два частичных индекса `messages`, которые нужны запросам этой части: темп номера и отмена неотправленных ответов AI.

**Files:**
- Modify: `apps/api/src/db/schema.ts` (весь файл: индексы `messages_out_status_occurred_at_idx`, `messages_queued_conversation_id_idx`)
- Create: `apps/api/drizzle/0014_messages_send_indexes.sql`, `apps/api/drizzle/meta/0014_snapshot.json` (создаёт drizzle-kit)
- Modify: `apps/api/drizzle/meta/_journal.json` (дописывает drizzle-kit)
- Test: `apps/api/test/schema.int-spec.ts`, `apps/api/test/migrate.int-spec.ts` (весь файл каждый)

**Interfaces:**
- Consumes (часть 1): таблица `messages`.
- Produces: индексы выше; миграция `0014_messages_send_indexes`.

- [ ] **Step 1: Убедиться, что основа — та, на которой написан план**

Файлы, которые план заменяет целиком, должны быть такими, как в `main` eca8211: иначе замена потеряет чужие правки.

Run:

```bash
while read -r hash file; do [ "$(git hash-object "$file")" = "$hash" ] || echo "ОТЛИЧАЕТСЯ: $file"; done <<'EOF'
bc2d8759f7f2886235d154ca0d59113ac29fa253 apps/api/src/db/schema.ts
ddd5c497ae83b6d7846f2c1735612cc4e838e841 apps/api/test/migrate.int-spec.ts
979436dd2abd6712db7014985024719e412f1d7c apps/api/test/schema.int-spec.ts
9ad1e57f9d035fb032ad4b7e29deef9374a34b6f apps/api/src/config/config.ts
cde77e671451fea6c68a81374f3b223f41b6408f .env.example
ce79aed3c581d1e0a378a22ad3b23416fddb51f0 apps/api/src/auth/auth.decorators.ts
767dd4fe554bb4e175728713dc08b1f8b8543267 apps/api/src/auth/same-origin.guard.ts
16b051b00e3f136a16070425d0aeba8fb260efd8 apps/api/src/http/create-http-app.ts
2b955dc3496aa21c6b6307a48a3848118e04a76b apps/api/src/queue/queues.ts
67a8759b2b86410669c40235493befddaf43d8bc apps/api/src/queue/queues.spec.ts
adbe4d3c81ab497ea776b903df0e8f63feba7646 apps/api/src/web.module.ts
c6aeb62618e238ad16a4b6c8f36647e2d91c17b1 apps/api/src/worker/job-runner.ts
edb06ddf13af2c784225c99819186e95ce02f8c0 apps/api/src/worker/worker.module.ts
6d362ab4f6eb70f46d710c33da23e3aab7d8e9ca apps/api/test/worker-queue.int-spec.ts
bb884f8a1a13ce06f06bb85049ca6e9685b8c53b README.md
abbee4b4eb171f8bf8969307b31c7a99740f4521 apps/api/src/logging/logger.ts
d690749bc391d8b71999e9823a3149a709165f28 apps/api/src/conversations/data-error.ts
EOF
```

Expected: пустой вывод. Иначе остановитесь и сообщите: изменения части 2 в названных файлах нужно перенести на их действующий текст вручную (они перечислены в «Files» каждой задачи).

- [ ] **Step 2: Написать падающие тесты**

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
      'channel_events_pkey',
      'channel_events_received_at_idx',
      'conversations_customer_id_channel_key',
      'conversations_last_message_at_idx',
      'conversations_pkey',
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
      'messages_out_status_occurred_at_idx',
      'messages_pkey',
      'messages_queued_conversation_id_idx',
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

    expect(result).toEqual({ applied: 15 });
    const tables = await query<{ tablename: string }>(
      url,
      "SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename",
    );
    expect(tables.map((row) => row.tablename)).toEqual([
      'attachments',
      'channel_events',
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
    const seeded = await query<{ code: string }>(
      url,
      'SELECT code FROM suppliers ORDER BY env_index',
    );
    expect(seeded.map((row) => row.code)).toEqual(['kompas', 'crystalbay']);
    expect(await appliedRows(url)).toEqual([{ count: '15' }]);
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
    expect(await appliedRows(url)).toEqual([{ count: '15' }]);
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
    expect(results).toEqual([{ applied: 15 }, { applied: 0 }]);
    expect(await appliedRows(url)).toEqual([{ count: '15' }]);
  });
});
```

- [ ] **Step 3: Убедиться, что тесты падают**

Run: `pnpm test`

Expected: FAIL. `Test Files  2 failed | 117 passed (119)` и `Tests  5 failed | 1695 passed (1700)`. В `migrate.int-spec.ts` падают три теста (`expected { applied: 14 } to deeply equal { applied: 15 }`, `expected [ { count: '14' } ] to deeply equal [ { count: '15' } ]`), в `schema.int-spec.ts` — два: список индексов (`expected [ …(55) ] to deeply equal [ …(57) ]`) и определения новых индексов (`expected [] to deeply equal [ { …(2) }, { …(2) } ]`).

- [ ] **Step 4: Схема и миграция**

Замените содержимое `apps/api/src/db/schema.ts` целиком на:

```ts
import type { SearchQuery, SearchSupplierStatus } from '@amin/contracts';
import { sql } from 'drizzle-orm';
import {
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
 * after the search (the cleanup job), except, from stage 4 on, the offers a lead refers to.
 * Stage 4: `leads.offer_id` must reference `offers` with ON DELETE RESTRICT (not CASCADE or SET
 * NULL). `offers.search_id` cascades from `searches`, so only RESTRICT makes a mistaken delete of a
 * lead's offer fail loudly instead of silently taking the offer away.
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
    /** Who searched in the admin panel; empty for a search of the AI (stage 4 adds its conversation). */
    managerId: uuid('manager_id').references(() => managers.id, { onDelete: 'set null' }),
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
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex('conversations_customer_id_channel_key').on(t.customerId, t.channel),
    // The list of the «Диалоги» section (part 6); `id` breaks ties of the paging. Part 6 orders by
    // `last_message_at desc, id desc` (NULLS FIRST, the backward scan of this index); a conversation
    // always has a message, so the column is never null in practice.
    index('conversations_last_message_at_idx').on(t.lastMessageAt, t.id),
    check('conversations_channel_check', sql`${t.channel} in ${sqlList(CHANNELS)}`),
    check('conversations_mode_check', sql`${t.mode} in ${sqlList(CONVERSATION_MODES)}`),
    check('conversations_status_check', sql`${t.status} in ${sqlList(CONVERSATION_STATUSES)}`),
    check('conversations_unread_count_check', sql`${t.unreadCount} >= 0`),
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
    /** When the message was written, by the channel's clock; the order of the conversation. */
    occurredAt: timestamp('occurred_at', { withTimezone: true }).notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex('messages_channel_external_id_key').on(t.channel, t.externalId),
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
```

Run: `pnpm --filter @amin/api db:generate --name messages_send_indexes`

Expected: код выхода 0; в выводе `21 tables`, строка `messages 18 columns 4 indexes 2 fks` и `[✓] Your SQL migration file ➜ drizzle/0014_messages_send_indexes.sql 🚀`. Появились `apps/api/drizzle/0014_messages_send_indexes.sql` и `apps/api/drizzle/meta/0014_snapshot.json`, в `_journal.json` — запись `0014_messages_send_indexes`. Снимок и журнал остаются такими, какими их создал drizzle-kit.

Сравните `apps/api/drizzle/0014_messages_send_indexes.sql` с текстом ниже (его выдал drizzle-kit 0.31.11 по этой схеме) — он должен совпасть до символа, кроме перевода строки в конце: drizzle-kit пишет файл без него (например, `diff <(cat apps/api/drizzle/0014_messages_send_indexes.sql; echo) файл-с-текстом-ниже`). Отличие означает расхождение схемы: остановитесь и сообщите.

```sql
CREATE INDEX "messages_out_status_occurred_at_idx" ON "messages" USING btree ("status","occurred_at") WHERE "messages"."direction" = 'out';--> statement-breakpoint
CREATE INDEX "messages_queued_conversation_id_idx" ON "messages" USING btree ("conversation_id") WHERE "messages"."status" = 'queued';
```

Run: `pnpm --filter @amin/api db:check && pnpm --filter @amin/api db:generate`

Expected: код выхода 0; `Everything's fine 🐶🔥`, затем `No schema changes, nothing to migrate 😴`.

- [ ] **Step 5: Убедиться, что тесты проходят**

Run: `pnpm test`

Expected: PASS. `Test Files  119 passed (119)` и `Tests  1700 passed (1700)`.

- [ ] **Step 6: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Test Files  119 passed (119)` и `Tests  1700 passed (1700)`.

- [ ] **Step 7: Коммит**

```bash
git add apps/api/src apps/api/drizzle apps/api/test
git commit -m "feat(conversations): indexes for the pace of sending and the replies still queued" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Run: `git status --short`

Expected: пустой вывод.

### Task 2: Идентификаторы WhatsApp, подпись WAHA и её ключ

Вид чата по его идентификатору, одна форма идентификатора сообщения, проверка подписи webhook и переменные `WAHA_WEBHOOK_HMAC_KEY` и `MEDIA_DIR`.

**Files:**
- Create: `apps/api/src/channels/whatsapp/waha-ids.ts`, `apps/api/src/channels/whatsapp/waha-signature.ts`
- Test: `apps/api/src/channels/whatsapp/waha-ids.spec.ts`, `apps/api/src/channels/whatsapp/waha-signature.spec.ts`, `apps/api/src/config/channel-config.spec.ts`
- Modify: `apps/api/src/config/config.ts` (весь файл: `unsetWhenEmpty` выше `EnvSchema`, `WAHA_WEBHOOK_HMAC_KEY`, `MEDIA_DIR`), `.env.example` (весь файл)

**Interfaces:**
- Consumes (часть 1): `PhoneNumberSchema` (`@amin/contracts`); (этап 2): `Secret`, `EnvSchema`.
- Produces: `chatOf(chatId): WhatsAppChat` (`phone` с `number` | `lid` с `lid` | `group` | `status` | `newsletter` | `broadcast` | `unknown`), `canonicalMessageId(id): string | undefined`; `WAHA_HMAC_HEADER`, `WAHA_HMAC_ALGORITHM_HEADER`, `hasValidWahaSignature(body, signature, algorithm, key)`; `AppConfig.WAHA_WEBHOOK_HMAC_KEY?: Secret`, `AppConfig.MEDIA_DIR?: string`.

- [ ] **Step 1: Написать падающие тесты**

Создайте `apps/api/src/channels/whatsapp/waha-ids.spec.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { canonicalMessageId, chatOf } from './waha-ids.js';

describe('WhatsApp chat ids', () => {
  it('reads a person by number, with either server and with a device', () => {
    expect(chatOf('996555123456@c.us')).toEqual({ kind: 'phone', number: '996555123456' });
    expect(chatOf('996555123456@s.whatsapp.net')).toEqual({
      kind: 'phone',
      number: '996555123456',
    });
    expect(chatOf('996555123456:12@s.whatsapp.net')).toEqual({
      kind: 'phone',
      number: '996555123456',
    });
  });

  it('reads a person by LID', () => {
    expect(chatOf('123456789012345@lid')).toEqual({ kind: 'lid', lid: '123456789012345' });
    expect(chatOf('123456789012345:3@lid')).toEqual({ kind: 'lid', lid: '123456789012345' });
  });

  it.each([
    ['120363012345678901@g.us', 'group'],
    ['996555123456-1600000000@g.us', 'group'],
    ['status@broadcast', 'status'],
    ['120363012345678901@newsletter', 'newsletter'],
    ['1600000000@broadcast', 'broadcast'],
  ] as const)('never takes %s for a person', (chatId, kind) => {
    expect(chatOf(chatId)).toEqual({ kind });
  });

  it.each([
    '0555123456@c.us',
    '996@c.us',
    '9965551234567890@c.us',
    '996555123456',
    '996555123456@c.us ',
    '+996555123456@c.us',
    'abc@c.us',
    '',
  ])('does not take %j for a number', (chatId) => {
    expect(chatOf(chatId)).toEqual({ kind: 'unknown' });
  });
});

describe('the canonical id of a WhatsApp message', () => {
  it('cuts the chat off the serialized id, whichever chat names it', () => {
    expect(canonicalMessageId('false_996555123456@c.us_3EB0C431C2E4D5F6A7B8')).toBe(
      '3EB0C431C2E4D5F6A7B8',
    );
    expect(canonicalMessageId('false_123456789012345@lid_3EB0C431C2E4D5F6A7B8')).toBe(
      '3EB0C431C2E4D5F6A7B8',
    );
  });

  it('gives our own message, which comes back as true_…, the id it was sent with', () => {
    expect(canonicalMessageId('true_996555123456@c.us_3EB0AABBCCDDEEFF0011')).toBe(
      '3EB0AABBCCDDEEFF0011',
    );
    expect(canonicalMessageId('3EB0AABBCCDDEEFF0011')).toBe('3EB0AABBCCDDEEFF0011');
  });

  it('cuts the participant of a group message too', () => {
    expect(canonicalMessageId('false_120363012345678901@g.us_3EB0C431_996555123456@c.us')).toBe(
      '3EB0C431',
    );
  });

  it.each([
    '',
    'true_',
    'maybe_996555123456@c.us_3EB0C431',
    'false_996555123456@c.us_',
    'false_996555123456_3EB0C431',
    'false_996555123456@c.us_3EB0-C431',
    '3EB0 C431',
    'x'.repeat(129),
  ])('knows no canonical form of %j', (id) => {
    expect(canonicalMessageId(id)).toBeUndefined();
  });
});
```

Создайте `apps/api/src/channels/whatsapp/waha-signature.spec.ts`:

```ts
import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { Secret } from '../../config/secret.js';
import { hasValidWahaSignature } from './waha-signature.js';

const KEY = new Secret('test-webhook-key-0123456789abcdef0123');
const body = Buffer.from('{"id":"evt_01","event":"message.any","payload":{}}');
const sign = (bytes: Buffer, key = KEY.reveal()) =>
  createHmac('sha512', key).update(bytes).digest('hex');

describe('the signature of a WAHA webhook', () => {
  it('accepts the HMAC-SHA512 of the body as it came, in either case of hex', () => {
    expect(hasValidWahaSignature(body, sign(body), 'sha512', KEY)).toBe(true);
    expect(hasValidWahaSignature(body, sign(body).toUpperCase(), 'SHA512', KEY)).toBe(true);
    expect(hasValidWahaSignature(body, sign(body), undefined, KEY)).toBe(true);
  });

  it('refuses a body changed after signing, even by a space', () => {
    const changed = Buffer.from('{"id":"evt_01", "event":"message.any","payload":{}}');

    expect(hasValidWahaSignature(changed, sign(body), 'sha512', KEY)).toBe(false);
  });

  it('refuses a body signed with another key', () => {
    expect(
      hasValidWahaSignature(body, sign(body, 'another-key-0123456789abcdef0123'), 'sha512', KEY),
    ).toBe(false);
  });

  it.each([
    ['missing', undefined],
    ['empty', ''],
    ['too short', sign(body).slice(0, 127)],
    ['not hex', `${sign(body).slice(0, 127)}z`],
    ['base64', createHmac('sha512', KEY.reveal()).update(body).digest('base64')],
  ])('refuses a signature that is %s', (_name, signature) => {
    expect(hasValidWahaSignature(body, signature, 'sha512', KEY)).toBe(false);
  });

  it('refuses another algorithm', () => {
    expect(hasValidWahaSignature(body, sign(body), 'sha256', KEY)).toBe(false);
  });
});
```

Создайте `apps/api/src/config/channel-config.spec.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { loadConfig } from './config.js';
import { Secret } from './secret.js';

const DATABASE_URL = 'postgres://amin:amin@127.0.0.1:55432/amin';
const KEY = 'test-webhook-key-0123456789abcdef0123';

describe('the channel variables', () => {
  it('leaves the webhook key and the media directory unset by default and when empty', () => {
    for (const config of [
      loadConfig({ DATABASE_URL }),
      loadConfig({ DATABASE_URL, WAHA_WEBHOOK_HMAC_KEY: '', MEDIA_DIR: '' }),
    ]) {
      expect(config.WAHA_WEBHOOK_HMAC_KEY).toBeUndefined();
      expect(config.MEDIA_DIR).toBeUndefined();
    }
  });

  it('holds the webhook key as a secret', () => {
    const config = loadConfig({ DATABASE_URL, WAHA_WEBHOOK_HMAC_KEY: KEY });

    expect(config.WAHA_WEBHOOK_HMAC_KEY).toBeInstanceOf(Secret);
    expect(config.WAHA_WEBHOOK_HMAC_KEY?.reveal()).toBe(KEY);
    expect(JSON.stringify(config)).not.toContain(KEY);
  });

  it.each([
    ['short', 'short-key'],
    ['with a space', `${KEY} x`],
  ])('refuses a webhook key that is %s, without showing it', (_name, value) => {
    let message = '';
    try {
      loadConfig({ DATABASE_URL, WAHA_WEBHOOK_HMAC_KEY: value });
    } catch (error) {
      message = (error as Error).message;
    }

    expect(message).toContain('WAHA_WEBHOOK_HMAC_KEY');
    expect(message).not.toContain(value);
  });

  it('takes an absolute media directory and refuses a relative one', () => {
    expect(loadConfig({ DATABASE_URL, MEDIA_DIR: '/var/lib/amin/media' }).MEDIA_DIR).toBe(
      '/var/lib/amin/media',
    );
    expect(() => loadConfig({ DATABASE_URL, MEDIA_DIR: 'media' })).toThrow(/MEDIA_DIR/);
  });
});
```

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `pnpm test`

Expected: FAIL. `Test Files  3 failed | 119 passed (122)` и `Tests  4 failed | 1701 passed (1705)`. `waha-ids.spec.ts` и `waha-signature.spec.ts` не загружаются (`Cannot find module './waha-ids.js'`, `Cannot find module './waha-signature.js'`); в `channel-config.spec.ts` падают четыре теста — переменных ещё нет в схеме (`expected undefined to be an instance of Secret`, `expected '' to contain 'WAHA_WEBHOOK_HMAC_KEY'`, `expected undefined to be '/var/lib/amin/media'`).

- [ ] **Step 3: Написать реализацию**

Создайте `apps/api/src/channels/whatsapp/waha-ids.ts`:

```ts
import { PhoneNumberSchema } from '@amin/contracts';

/**
 * What a WhatsApp chat id names (WAHA, docs/discovery/07-channels-refresh.md, section 3.4):
 * `phone` — a person by number (`<digits>@c.us`, GOWS also `<digits>@s.whatsapp.net`); `lid` — a
 * person by WhatsApp's hidden id (`<digits>@lid`); the rest are never a customer: a group
 * (`@g.us`), the statuses (`status@broadcast`), a channel (`@newsletter`), a broadcast list
 * (`@broadcast`), or a form we do not know.
 */
export type WhatsAppChat =
  | { kind: 'phone'; number: string }
  | { kind: 'lid'; lid: string }
  | { kind: 'group' | 'status' | 'newsletter' | 'broadcast' | 'unknown' };

/** A person's chat: digits, an optional device (`:12`), the server. */
const PERSON = /^(\d{1,20})(?::\d{1,5})?@(c\.us|s\.whatsapp\.net|lid)$/;

/** Reads a chat id. Anything that is not plainly a person's chat is not one. */
export function chatOf(chatId: string): WhatsAppChat {
  if (chatId === 'status@broadcast') return { kind: 'status' };
  const person = PERSON.exec(chatId);
  if (person !== null) {
    const [, digits, server] = person as unknown as [string, string, string];
    if (server === 'lid') return { kind: 'lid', lid: digits };
    return PhoneNumberSchema.safeParse(digits).success
      ? { kind: 'phone', number: digits }
      : { kind: 'unknown' };
  }
  if (chatId.endsWith('@g.us')) return { kind: 'group' };
  if (chatId.endsWith('@newsletter')) return { kind: 'newsletter' };
  if (chatId.endsWith('@broadcast')) return { kind: 'broadcast' };
  return { kind: 'unknown' };
}

/** WhatsApp's own id of a message: letters and digits (`3EB0C431C2E4D5F6A7B8`). */
const BARE_ID = /^[0-9A-Za-z]{1,128}$/;
/**
 * The serialized form WAHA gives a message id: `<fromMe>_<chat>_<id>`, and in a group
 * `<fromMe>_<chat>_<id>_<participant>`.
 */
const SERIALIZED_ID = /^(?:true|false)_[^_\s]+@[^_\s]+_([0-9A-Za-z]{1,128})(?:_[^_\s]+@[^_\s]+)?$/;

/**
 * The one form a message id is stored in (`messages.external_id`): WhatsApp's own id without the
 * `true_/false_<chat>_` prefix, since one message comes now with the number, now with the LID, and
 * our own message comes back as `true_…`. Undefined for a form we do not know.
 */
export function canonicalMessageId(id: string): string | undefined {
  if (BARE_ID.test(id)) return id;
  return SERIALIZED_ID.exec(id)?.[1];
}
```

Создайте `apps/api/src/channels/whatsapp/waha-signature.ts`:

```ts
import { createHmac, timingSafeEqual } from 'node:crypto';
import type { Secret } from '../../config/secret.js';

/**
 * The headers WAHA signs a webhook with (docs/discovery/07-channels-refresh.md, section 3.4): the
 * HMAC of the body in hex, and its algorithm, `sha512`.
 */
export const WAHA_HMAC_HEADER = 'x-webhook-hmac';
export const WAHA_HMAC_ALGORITHM_HEADER = 'x-webhook-hmac-algorithm';

/** A SHA-512 HMAC in hex: 128 hex digits. */
const SHA512_HEX = /^[0-9a-f]{128}$/i;

/**
 * Whether the body of a webhook is the one WAHA signed with our key: HMAC-SHA512 of the bytes as
 * they came, before any parsing, compared in constant time. An algorithm other than `sha512`, or
 * a signature that is missing or malformed, is never valid.
 */
export function hasValidWahaSignature(
  body: Buffer,
  signature: string | undefined,
  algorithm: string | undefined,
  key: Secret,
): boolean {
  if (signature === undefined || !SHA512_HEX.test(signature)) return false;
  if (algorithm !== undefined && algorithm.toLowerCase() !== 'sha512') return false;
  const expected = createHmac('sha512', key.reveal()).update(body).digest();
  return timingSafeEqual(expected, Buffer.from(signature, 'hex'));
}
```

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
export const EnvSchema = z.object({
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

Замените содержимое `.env.example` целиком на:

```sh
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

# WhatsApp through WAHA (stage 3). The key WAHA signs its webhooks with: at least 32 characters
# without whitespace, the same value in the session's webhook configuration. Unset: every webhook
# is refused and nothing is stored. Generate one with: openssl rand -hex 32
# WAHA_WEBHOOK_HMAC_KEY=
# Directory the files of messages are stored in (absolute; the worker writes, web reads). Unset:
# no file is fetched.
# MEDIA_DIR=/var/lib/amin/media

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

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `pnpm test`

Expected: PASS. `Test Files  122 passed (122)` и `Tests  1740 passed (1740)`.

- [ ] **Step 5: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Test Files  122 passed (122)` и `Tests  1740 passed (1740)`.

- [ ] **Step 6: Коммит**

```bash
git add apps/api/src .env.example
git commit -m "feat(channels): WhatsApp chat and message ids, the WAHA webhook signature and its key" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Run: `git status --short`

Expected: пустой вывод.

### Task 3: Приём WAHA и счётчик отброшенного

Решение по одному webhook — подпись, конверт, сессия, вид события, чат, список — и счётчик того, что отброшено.

**Files:**
- Create: `apps/api/src/channels/channel-intake.ts`, `apps/api/src/channels/dropped-channel-events.ts`, `apps/api/src/channels/whatsapp/waha-intake.ts`
- Test: `apps/api/src/channels/dropped-channel-events.spec.ts`, `apps/api/src/channels/whatsapp/waha-intake.spec.ts`

**Interfaces:**
- Consumes (Task 2): `chatOf`, `hasValidWahaSignature`, `AppConfig.WAHA_WEBHOOK_HMAC_KEY`; (этап 2): `SettingsService.get('whatsapp.allowedNumbers')`.
- Produces: `WebhookDelivery { body: Buffer; header(name) }`, `DROP_REASONS`, `DropReason`, `Reception`, `ChannelIntake { channel; receive(delivery) }`; `DroppedChannelEvents` (`count(channel, event, reason)`, `flush()`, `DROPPED_LOG_INTERVAL_MS`); `WahaIntake`, `WAHA_SESSION`, `WAHA_EVENTS`.

- [ ] **Step 1: Написать падающие тесты**

Создайте `apps/api/src/channels/dropped-channel-events.spec.ts`:

```ts
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DROPPED_LOG_INTERVAL_MS, DroppedChannelEvents } from './dropped-channel-events.js';

function recordingLogger() {
  const lines: { fields: Record<string, unknown>; message: string }[] = [];
  return {
    lines,
    logger: {
      info: (fields: Record<string, unknown>, message: string) => {
        lines.push({ fields, message });
      },
    },
  };
}

describe('the counts of dropped channel events', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('writes one line with the counts by channel, event and reason, then starts again', () => {
    const { logger, lines } = recordingLogger();
    const dropped = new DroppedChannelEvents(logger);

    dropped.count('whatsapp', 'message.any', 'not-listed');
    dropped.count('whatsapp', 'message.any', 'not-listed');
    dropped.count('whatsapp', 'message.ack', 'group');
    dropped.flush();
    dropped.flush();
    dropped.count('whatsapp', 'other', 'malformed');
    dropped.flush();

    expect(lines).toEqual([
      {
        message: 'channel events dropped',
        fields: {
          dropped: { 'whatsapp message.ack group': 1, 'whatsapp message.any not-listed': 2 },
          total: 3,
        },
      },
      {
        message: 'channel events dropped',
        fields: { dropped: { 'whatsapp other malformed': 1 }, total: 1 },
      },
    ]);
  });

  it('writes a minute after the start at the latest, and the rest at shutdown', () => {
    vi.useFakeTimers();
    const { logger, lines } = recordingLogger();
    const dropped = new DroppedChannelEvents(logger);
    dropped.onModuleInit();

    dropped.count('whatsapp', 'message.any', 'status');
    vi.advanceTimersByTime(DROPPED_LOG_INTERVAL_MS - 1);
    expect(lines).toHaveLength(0);
    vi.advanceTimersByTime(1);
    expect(lines).toHaveLength(1);

    vi.advanceTimersByTime(DROPPED_LOG_INTERVAL_MS);
    expect(lines).toHaveLength(1);

    dropped.count('whatsapp', 'message.any', 'group');
    dropped.onApplicationShutdown();
    expect(lines).toHaveLength(2);
    expect(lines[1]!.fields).toEqual({ dropped: { 'whatsapp message.any group': 1 }, total: 1 });
    vi.advanceTimersByTime(DROPPED_LOG_INTERVAL_MS);
    expect(lines).toHaveLength(2);
  });
});
```

Создайте `apps/api/src/channels/whatsapp/waha-intake.spec.ts`:

```ts
import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { loadConfig } from '../../config/config.js';
import { SettingsService } from '../../settings/settings.service.js';
import type { Reception } from '../channel-intake.js';
import { WahaIntake } from './waha-intake.js';

const KEY = 'test-webhook-key-0123456789abcdef0123';
const LISTED = '996555000111';
const OTHER = '996555000222';

/**
 * An intake whose allow-list has `numbers`, and how many times it read the settings; `key: null` —
 * no webhook key is configured.
 */
function intakeListing(numbers: string[], key: string | null = KEY) {
  const source = {
    reads: 0,
    load() {
      source.reads += 1;
      return Promise.resolve([{ key: 'whatsapp.allowedNumbers', value: numbers }]);
    },
  };
  const config = loadConfig({
    DATABASE_URL: 'postgres://amin:amin@127.0.0.1:55432/amin',
    ...(key === null ? {} : { WAHA_WEBHOOK_HMAC_KEY: key }),
  });
  const intake = new WahaIntake(config, new SettingsService(source, { warn: () => undefined }));
  return { intake, source };
}

/** A delivery as WAHA makes it: the body and its signature with `key`. */
function delivery(body: string, headers: Record<string, string | undefined> = {}, key = KEY) {
  const bytes = Buffer.from(body);
  const all: Record<string, string | undefined> = {
    'x-webhook-hmac': createHmac('sha512', key).update(bytes).digest('hex'),
    'x-webhook-hmac-algorithm': 'sha512',
    ...headers,
  };
  return { body: bytes, header: (name: string) => all[name] };
}

/** A WAHA event: the envelope with `me` and `environment`, which are never kept. */
function event(name: string, payload: Record<string, unknown>, session = 'default') {
  return JSON.stringify({
    id: 'evt_01K8TESTINTAKE000000000000',
    timestamp: 1_760_000_000_000,
    session,
    metadata: {},
    engine: 'GOWS',
    event: name,
    payload,
    me: { id: '996700000001@c.us', pushName: 'Owner' },
    environment: { version: '2026.9.2', engine: 'GOWS', tier: 'CORE' },
  });
}

const incoming = (from: string, extra: Record<string, unknown> = {}) => ({
  id: `false_${from}_3EB0C431C2E4D5F6A7B8`,
  timestamp: 1_760_000_000,
  from,
  to: '996700000001@c.us',
  fromMe: false,
  body: 'Здравствуйте',
  hasMedia: false,
  ...extra,
});
const outgoing = (to: string) => ({
  id: `true_${to}_3EB0AABBCCDDEEFF0011`,
  timestamp: 1_760_000_000,
  from: '996700000001@c.us',
  to,
  fromMe: true,
  source: 'app',
  body: 'Добрый день',
});

const droppedAs = (event: string, reason: string): Reception => ({
  outcome: 'dropped',
  event,
  reason: reason as never,
});

describe('the WAHA intake', () => {
  it('admits a message of a listed number, keeping the event without the account and the gateway', async () => {
    const { intake } = intakeListing([LISTED]);

    const reception = await intake.receive(
      delivery(event('message.any', incoming(`${LISTED}@c.us`))),
    );

    expect(reception).toEqual({
      outcome: 'admitted',
      sourceId: 'evt_01K8TESTINTAKE000000000000',
      event: 'message.any',
      payload: {
        id: 'evt_01K8TESTINTAKE000000000000',
        timestamp: 1_760_000_000_000,
        session: 'default',
        metadata: {},
        engine: 'GOWS',
        event: 'message.any',
        payload: incoming(`${LISTED}@c.us`),
      },
    });
  });

  it('admits what a manager wrote from the phone to a listed number, and the receipts of it', async () => {
    const { intake } = intakeListing([LISTED]);

    for (const name of ['message.any', 'message.ack', 'message.edited']) {
      const reception = await intake.receive(
        delivery(event(name, outgoing(`${LISTED}@s.whatsapp.net`))),
      );
      expect(reception.outcome).toBe('admitted');
    }
  });

  it('reads the chat of a deletion from the message that replaced the deleted one', async () => {
    const { intake } = intakeListing([LISTED]);
    const revoked = (after: unknown) =>
      intake.receive(
        delivery(event('message.revoked', { after, before: null, revokedMessageId: '3EB0' })),
      );

    expect((await revoked(incoming(`${LISTED}@c.us`))).outcome).toBe('admitted');
    expect(await revoked(incoming(`${OTHER}@c.us`))).toEqual(
      droppedAs('message.revoked', 'not-listed'),
    );
    expect(await revoked(null)).toEqual(droppedAs('message.revoked', 'no-chat'));
  });

  it.each(['message.any', 'message.ack', 'message.edited'])(
    'drops %s of a number the allow-list does not have, either way',
    async (name) => {
      const { intake } = intakeListing([LISTED]);

      expect(await intake.receive(delivery(event(name, incoming(`${OTHER}@c.us`))))).toEqual(
        droppedAs(name, 'not-listed'),
      );
      expect(await intake.receive(delivery(event(name, outgoing(`${OTHER}@c.us`))))).toEqual(
        droppedAs(name, 'not-listed'),
      );
    },
  );

  it('drops every chat while the allow-list is empty', async () => {
    const { intake } = intakeListing([]);

    expect(
      await intake.receive(delivery(event('message.any', incoming(`${LISTED}@c.us`)))),
    ).toEqual(droppedAs('message.any', 'not-listed'));
  });

  it.each([
    ['a group', '120363012345678901@g.us', 'group'],
    ['the statuses', 'status@broadcast', 'status'],
    ['a channel', '120363012345678901@newsletter', 'newsletter'],
    ['a broadcast list', '1600000000@broadcast', 'broadcast'],
    ['a LID nobody resolved', `${LISTED}@lid`, 'unknown-lid'],
    ['a chat id of an unknown form', `${LISTED}@example`, 'unknown-chat'],
  ])('drops a message of %s, even with a listed number in it', async (_name, chat, reason) => {
    const { intake } = intakeListing([LISTED]);

    expect(
      await intake.receive(
        delivery(event('message.any', incoming(chat, { participant: `${LISTED}@c.us` }))),
      ),
    ).toEqual(droppedAs('message.any', reason));
  });

  it('drops the kinds of event it does not keep, naming only the known ones', async () => {
    const { intake } = intakeListing([LISTED]);
    const sides = incoming(`${LISTED}@c.us`);

    expect(await intake.receive(delivery(event('message.reaction', sides)))).toEqual(
      droppedAs('message.reaction', 'unused-event'),
    );
    expect(await intake.receive(delivery(event('session.status', { status: 'WORKING' })))).toEqual(
      droppedAs('session.status', 'unused-event'),
    );
    expect(await intake.receive(delivery(event(`${LISTED}.typed`, sides)))).toEqual(
      droppedAs('other', 'unused-event'),
    );
  });

  it('drops an event of another session', async () => {
    const { intake } = intakeListing([LISTED]);

    expect(
      await intake.receive(delivery(event('message.any', incoming(`${LISTED}@c.us`), 'other'))),
    ).toEqual(droppedAs('message.any', 'other-session'));
  });

  it.each([
    ['not JSON', '{"id": '],
    ['JSON without an envelope', '[1, 2, 3]'],
    ['an envelope without a payload', '{"id":"evt_1","event":"message.any","session":"default"}'],
  ])('drops a signed body that is %s', async (_name, body) => {
    const { intake } = intakeListing([LISTED]);

    expect(await intake.receive(delivery(body))).toEqual(droppedAs('other', 'malformed'));
  });

  it('drops a message event that names no chat', async () => {
    const { intake } = intakeListing([LISTED]);

    expect(await intake.receive(delivery(event('message.ack', { id: '3EB0', ack: 3 })))).toEqual(
      droppedAs('message.ack', 'no-chat'),
    );
  });

  it('refuses a body without a valid signature before reading anything of it', async () => {
    const { intake, source } = intakeListing([LISTED]);
    const body = event('message.any', incoming(`${LISTED}@c.us`));

    for (const reception of [
      await intake.receive(delivery(body, { 'x-webhook-hmac': undefined })),
      await intake.receive(delivery(body, {}, 'another-key-0123456789abcdef0123')),
      await intake.receive(delivery(body, { 'x-webhook-hmac-algorithm': 'sha256' })),
      await intake.receive(delivery('not json at all', { 'x-webhook-hmac': 'ab'.repeat(64) })),
    ]) {
      expect(reception).toEqual({ outcome: 'unauthorized' });
    }
    expect(source.reads).toBe(0);
  });

  it('refuses every webhook while no key is configured', async () => {
    const { intake } = intakeListing([LISTED], null);

    expect(
      await intake.receive(delivery(event('message.any', incoming(`${LISTED}@c.us`)))),
    ).toEqual({ outcome: 'unauthorized' });
  });

  it('reads the allow-list from the settings once for many events', async () => {
    const { intake, source } = intakeListing([LISTED]);

    for (let i = 0; i < 20; i += 1) {
      await intake.receive(delivery(event('message.any', incoming(`${OTHER}@c.us`))));
      await intake.receive(delivery(event('message.any', incoming(`${LISTED}@c.us`))));
    }

    expect(source.reads).toBe(1);
  });
});
```

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `pnpm test`

Expected: FAIL. `Test Files  2 failed | 122 passed (124)` и `Tests  1740 passed (1740)`: `dropped-channel-events.spec.ts` и `waha-intake.spec.ts` не загружаются — `Cannot find module './dropped-channel-events.js'` и `Cannot find module './waha-intake.js'`.

- [ ] **Step 3: Написать реализацию**

Создайте `apps/api/src/channels/channel-intake.ts`:

```ts
import type { Channel } from '../db/schema.js';

/** A webhook as it came: the bytes of its body, before any parsing, and its headers. */
export interface WebhookDelivery {
  body: Buffer;
  /** A header by its lower-case name; the first value when it came more than once. */
  header(name: string): string | undefined;
}

/**
 * Why an event was dropped where it came in. Only a count of each is kept (DroppedChannelEvents):
 * never the number, the chat, the ids or the text of the event.
 */
export const DROP_REASONS = [
  /** Signed, but not an event we can read. */
  'malformed',
  /** Of a session of the gateway that is not ours. */
  'other-session',
  /** A kind of event the pipeline does not use (yet). */
  'unused-event',
  /** A message event that names no chat. */
  'no-chat',
  /** A person's chat whose number is not on the allow-list. */
  'not-listed',
  /** A person's chat by a LID that is not one of a listed number. */
  'unknown-lid',
  'group',
  'status',
  'newsletter',
  'broadcast',
  /** A chat id of a form we do not know. */
  'unknown-chat',
  /** A wrong or missing signature (or no key): counted by the receiver; nothing else is kept. */
  'unauthorized',
] as const;
export type DropReason = (typeof DROP_REASONS)[number];

/** What became of a delivered webhook. */
export type Reception =
  /** The signature is missing or wrong (or no key is configured): answered 401, nothing kept. */
  | { outcome: 'unauthorized' }
  /**
   * Signed, but nothing of it may be kept: answered 200 (the gateway would repeat it otherwise)
   * and only counted. `event` is one of the channel's known kinds of event, or `other`.
   */
  | { outcome: 'dropped'; event: string; reason: DropReason }
  /** A chat on the allow-list: stored with its job (`webhook.process`). */
  | {
      outcome: 'admitted';
      /** The channel's id of the event: a repeated delivery is stored once. */
      sourceId: string;
      event: string;
      /** What is stored of the event: as it came, less what we must not keep. */
      payload: Record<string, unknown>;
    };

/**
 * Where a channel's webhook comes in (spec, section 8: «приём входящего»; the web role). It checks
 * the signature over the bytes as they came, reads the envelope and decides whether the chat may be
 * kept at all — before anything is written, and without a call outside the process: the allow-list
 * comes from the settings' cache. The rest of the channel (what an event means, sending, files) is
 * its ChannelGateway, in the worker.
 */
export interface ChannelIntake {
  readonly channel: Channel;
  receive(delivery: WebhookDelivery): Promise<Reception>;
}
```

Создайте `apps/api/src/channels/dropped-channel-events.ts`:

```ts
import { Injectable, type OnApplicationShutdown, type OnModuleInit } from '@nestjs/common';
import { InjectPinoLogger } from 'nestjs-pino';
import type { Channel } from '../db/schema.js';
import type { DropReason } from './channel-intake.js';

/** How often the counts of dropped events are written: one line a minute at most. */
export const DROPPED_LOG_INTERVAL_MS = 60_000;

/** Where the counts go. PinoLogger fits it. */
export interface DroppedEventsLogger {
  info(fields: Record<string, unknown>, message: string): void;
}

/**
 * The events dropped where they came in (stage 3 plan, section 3: «Отброшенное событие»), counted
 * by channel, kind of event and reason, and written as one line a minute: `channel events
 * dropped` with the counts — never a number, a chat, an id or a text. Nothing else of a dropped
 * event is kept anywhere: not in the database, not in the queue, not in the log.
 */
@Injectable()
export class DroppedChannelEvents implements OnModuleInit, OnApplicationShutdown {
  readonly #counts = new Map<string, number>();
  #timer: NodeJS.Timeout | undefined;

  constructor(
    @InjectPinoLogger(DroppedChannelEvents.name) private readonly logger: DroppedEventsLogger,
  ) {}

  /** Counts one dropped event. `event` must be one of the channel's known kinds, or `other`. */
  count(channel: Channel, event: string, reason: DropReason): void {
    const key = `${channel} ${event} ${reason}`;
    this.#counts.set(key, (this.#counts.get(key) ?? 0) + 1);
  }

  /** Writes the counts since the last line and starts again; nothing when nothing was dropped. */
  flush(): void {
    if (this.#counts.size === 0) return;
    const dropped = Object.fromEntries([...this.#counts].sort(([a], [b]) => a.localeCompare(b)));
    const total = [...this.#counts.values()].reduce((sum, count) => sum + count, 0);
    this.#counts.clear();
    this.logger.info({ dropped, total }, 'channel events dropped');
  }

  onModuleInit(): void {
    this.#timer = setInterval(() => this.flush(), DROPPED_LOG_INTERVAL_MS);
    // The counts never keep the process alive; the shutdown writes the last ones.
    this.#timer.unref();
  }

  onApplicationShutdown(): void {
    clearInterval(this.#timer);
    this.flush();
  }
}
```

Создайте `apps/api/src/channels/whatsapp/waha-intake.ts`:

```ts
import { Injectable } from '@nestjs/common';
import * as z from 'zod';
import type { AppConfig } from '../../config/config.js';
import { InjectConfig } from '../../config/config.module.js';
import { SettingsService } from '../../settings/settings.service.js';
import type { ChannelIntake, DropReason, Reception, WebhookDelivery } from '../channel-intake.js';
import { chatOf } from './waha-ids.js';
import {
  hasValidWahaSignature,
  WAHA_HMAC_ALGORITHM_HEADER,
  WAHA_HMAC_HEADER,
} from './waha-signature.js';

/** The one WAHA session of the platform (stage 3 plan, section 3). */
export const WAHA_SESSION = 'default';

/**
 * The events the session subscribes to (stage 3 plan, section 3), the only names a count of
 * dropped events shows; any other comes as `other`.
 */
export const WAHA_EVENTS = [
  'message.any',
  'message.ack',
  'message.edited',
  'message.revoked',
  'message.reaction',
  'session.status',
] as const;

/**
 * The events that are kept for a listed chat. Reactions and the session's status come too, but
 * part 2 keeps neither: part 3 decides where a reaction goes, and the watchdog (part 5) reads the
 * session's status.
 */
const KEPT_EVENTS: readonly string[] = [
  'message.any',
  'message.ack',
  'message.edited',
  'message.revoked',
];

/**
 * The envelope of every WAHA event (docs/discovery/07-channels-refresh.md, section 3.4): only what
 * the intake reads; the rest is kept as it came.
 */
const EnvelopeSchema = z.looseObject({
  id: z.string().min(1).max(200),
  event: z.string().min(1).max(100),
  session: z.string().max(200),
  payload: z.record(z.string(), z.unknown()),
});

/** The side of a message that names its chat: the other party, whichever way it went. */
const MessageSidesSchema = z.looseObject({
  from: z.string().max(200),
  to: z.string().max(200),
  fromMe: z.boolean(),
});

/**
 * Fields of the envelope that are never stored: `me` is the connected account — the owner's own
 * number — and `environment` describes the gateway.
 */
const NOT_KEPT = ['me', 'environment'];

/**
 * The WhatsApp webhook as WAHA delivers it: the signature over the body as it came, the envelope,
 * and the chat — which must be a person whose number is on the allow-list (`whatsapp.allowedNumbers`)
 * for anything of the event to be kept. Everything else — the owner's other chats, groups,
 * statuses, channels, broadcast lists, and their receipts, edits, deletions and reactions — is
 * dropped here and only counted (stage 3, the owner's decision 3). The session's own configuration
 * filters statuses, groups, channels and broadcasts too (part 3); this check does not rely on it.
 *
 * A chat by LID is dropped for now: the LIDs of the listed numbers are resolved in part 3, and a
 * LID nobody resolved is never admitted (closed by default).
 */
@Injectable()
export class WahaIntake implements ChannelIntake {
  readonly channel = 'whatsapp' as const;

  constructor(
    @InjectConfig() private readonly config: AppConfig,
    private readonly settings: SettingsService,
  ) {}

  async receive(delivery: WebhookDelivery): Promise<Reception> {
    const key = this.config.WAHA_WEBHOOK_HMAC_KEY;
    if (
      key === undefined ||
      !hasValidWahaSignature(
        delivery.body,
        delivery.header(WAHA_HMAC_HEADER),
        delivery.header(WAHA_HMAC_ALGORITHM_HEADER),
        key,
      )
    ) {
      return { outcome: 'unauthorized' };
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(delivery.body.toString('utf8'));
    } catch {
      return dropped('other', 'malformed');
    }
    const envelope = EnvelopeSchema.safeParse(parsed);
    if (!envelope.success) return dropped('other', 'malformed');
    const { id, event, session, payload } = envelope.data;
    const label = (WAHA_EVENTS as readonly string[]).includes(event) ? event : 'other';
    if (session !== WAHA_SESSION) return dropped(label, 'other-session');
    if (!KEPT_EVENTS.includes(event)) return dropped(label, 'unused-event');

    // A deletion names the chat in the message that replaced the deleted one.
    const message = event === 'message.revoked' ? (payload['after'] ?? payload['before']) : payload;
    const sides = MessageSidesSchema.safeParse(message);
    if (!sides.success) return dropped(label, 'no-chat');
    const chat = chatOf(sides.data.fromMe ? sides.data.to : sides.data.from);
    switch (chat.kind) {
      case 'phone': {
        const allowed = await this.settings.get('whatsapp.allowedNumbers');
        if (!allowed.includes(chat.number)) return dropped(label, 'not-listed');
        break;
      }
      case 'lid':
        return dropped(label, 'unknown-lid');
      case 'unknown':
        return dropped(label, 'unknown-chat');
      default:
        return dropped(label, chat.kind);
    }
    const kept: Record<string, unknown> = { ...envelope.data };
    for (const field of NOT_KEPT) delete kept[field];
    return { outcome: 'admitted', sourceId: id, event, payload: kept };
  }
}

function dropped(event: string, reason: DropReason): Reception {
  return { outcome: 'dropped', event, reason };
}
```

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `pnpm test`

Expected: PASS. `Test Files  124 passed (124)` и `Tests  1764 passed (1764)`.

- [ ] **Step 5: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Test Files  124 passed (124)` и `Tests  1764 passed (1764)`.

- [ ] **Step 6: Коммит**

```bash
git add apps/api/src
git commit -m "feat(channels): the WAHA intake drops every chat the allow-list does not have, and counts it" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Run: `git status --short`

Expected: пустой вывод.

### Task 4: Маршрут webhook и очереди каналов

`POST /api/webhooks/:channel`: сырое тело, без сессии и `Origin`, допуск до записи, событие и задача в одной транзакции. Очереди `webhook.process`, `message.send`, `media.fetch` в реестре.

**Files:**
- Create: `apps/api/src/channels/webhook-receiver.ts`, `apps/api/src/channels/webhook.controller.ts`, `apps/api/src/channels/channels-web.module.ts`
- Test: `apps/api/test/webhook-intake.int-spec.ts`
- Modify: `apps/api/src/queue/queues.ts` (весь файл: три очереди и данные их задач), `apps/api/src/auth/auth.decorators.ts` (весь файл: `AnyOrigin`), `apps/api/src/auth/same-origin.guard.ts` (весь файл), `apps/api/src/http/create-http-app.ts` (весь файл: `registerBodyParsers`, `FastifyContextConfig.rawBody`), `apps/api/src/web.module.ts` (весь файл: `ChannelsWebModule`)
- Modify: `apps/api/src/logging/logger.ts` (весь файл: webhook канала не попадает в журнал запросов)
- Test: `apps/api/src/queue/queues.spec.ts` (весь файл)

**Interfaces:**
- Consumes (Task 3): `WahaIntake`, `DroppedChannelEvents`, `ChannelIntake`; (часть 1): `channelEvents`, `withoutCustomerData`; (этап 2): `QueueService.enqueue(…, { tx })`, `defineQueue`.
- Produces: `WEBHOOK_PROCESS_QUEUE`, `MESSAGE_SEND_QUEUE`, `MEDIA_FETCH_QUEUE`, `webhookProcessQueue`, `messageSendQueue`, `mediaFetchQueue`, `WebhookProcessJob`, `MessageSendJob`, `MediaFetchJob`; `AnyOrigin()`, `ANY_ORIGIN`; `CHANNEL_INTAKES`, `WebhookReceiver.receive(channel, delivery)` → `WebhookOutcome`; маршрут `POST /api/webhooks/:channel`.

- [ ] **Step 1: Написать падающие тесты**

Замените содержимое `apps/api/src/queue/queues.spec.ts` целиком на:

```ts
import { describe, expect, it } from 'vitest';
import {
  APP_QUEUES,
  APP_SCHEDULES,
  CATALOG_SYNC_ALL_QUEUE,
  CATALOG_SYNC_CRON,
  CATALOG_SYNC_QUEUE,
  catalogSyncQueue,
  CLEANUP_QUEUE,
  DEAD_LETTER_QUEUE,
  defineQueue,
  MEDIA_FETCH_QUEUE,
  mediaFetchQueue,
  MESSAGE_SEND_QUEUE,
  messageSendQueue,
  QUEUE_DEFAULTS,
  queueByName,
  WEBHOOK_PROCESS_QUEUE,
  webhookProcessQueue,
} from './queues.js';

describe('queue registry', () => {
  it('names every queue once and routes failures to the dead-letter queue', () => {
    const names = APP_QUEUES.map((queue) => queue.name);

    expect(new Set(names).size).toBe(names.length);
    expect(names).toContain(DEAD_LETTER_QUEUE);
    expect(names).toContain(CLEANUP_QUEUE);
    expect(names).toContain(CATALOG_SYNC_QUEUE);
    expect(names).toContain(CATALOG_SYNC_ALL_QUEUE);
    expect(names).toContain(WEBHOOK_PROCESS_QUEUE);
    expect(names).toContain(MESSAGE_SEND_QUEUE);
    expect(names).toContain(MEDIA_FETCH_QUEUE);
    for (const queue of APP_QUEUES) {
      if (queue.name === DEAD_LETTER_QUEUE) expect(queue.options.deadLetter).toBeUndefined();
      else expect(queue.options.deadLetter).toBe(DEAD_LETTER_QUEUE);
    }
  });

  it('retries a few times with growing delays and lets a stuck job expire', () => {
    expect(QUEUE_DEFAULTS).toEqual({
      retryLimit: 3,
      retryDelay: 5,
      retryBackoff: true,
      expireInSeconds: 300,
      deadLetter: DEAD_LETTER_QUEUE,
    });
  });

  it('finds a queue by name', () => {
    expect(queueByName(CLEANUP_QUEUE)?.name).toBe(CLEANUP_QUEUE);
    expect(queueByName('no.such.queue')).toBeUndefined();
  });

  it('defines a queue with the defaults unless told otherwise', () => {
    const plain = defineQueue<{ id: string }>('test.plain', {});
    const custom = defineQueue<{ id: string }>('test.custom', { retryLimit: 0 });

    expect(plain.options).toEqual(QUEUE_DEFAULTS);
    expect(custom.options).toEqual({ ...QUEUE_DEFAULTS, retryLimit: 0 });
  });

  it('runs one catalog sync per supplier at a time, up to three hours with a heartbeat, retrying slowly', () => {
    expect(catalogSyncQueue.options).toEqual({
      ...QUEUE_DEFAULTS,
      policy: 'exclusive',
      expireInSeconds: 3 * 60 * 60,
      heartbeatSeconds: 60,
      retryDelay: 300,
    });
  });

  it('syncs every catalog once a day, at night in Bishkek', () => {
    expect(APP_SCHEDULES).toContainEqual({
      queue: CATALOG_SYNC_ALL_QUEUE,
      cron: CATALOG_SYNC_CRON,
    });
    expect(CATALOG_SYNC_CRON).toBe('0 22 * * *');
  });

  it('reads a channel event within a minute, retrying with the defaults', () => {
    expect(webhookProcessQueue.options).toEqual({ ...QUEUE_DEFAULTS, expireInSeconds: 60 });
  });

  it('sends a message with up to five retries, the longest about five minutes apart', () => {
    expect(messageSendQueue.options).toEqual({
      ...QUEUE_DEFAULTS,
      retryLimit: 5,
      retryDelay: 10,
      expireInSeconds: 60,
    });
  });

  it('fetches the file of an attachment once at a time', () => {
    expect(mediaFetchQueue.options).toEqual({
      ...QUEUE_DEFAULTS,
      policy: 'exclusive',
      expireInSeconds: 60,
    });
  });
});
```

Создайте `apps/api/test/webhook-intake.int-spec.ts`:

```ts
import { createHmac, randomUUID } from 'node:crypto';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { eq, like, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DroppedChannelEvents } from '../src/channels/dropped-channel-events.js';
import type { Db } from '../src/db/client.js';
import { DATABASE } from '../src/db/database.module.js';
import { channelEvents, settings } from '../src/db/schema.js';
import { BODY_LIMIT_BYTES } from '../src/http/create-http-app.js';
import { createTestApp } from './support/create-test-app.js';
import { createLogCapture } from './support/log-capture.js';

const KEY = 'test-webhook-key-0123456789abcdef0123';
/** Numbers of this file: tests of other files never list them. */
const numberOf = () => `9965${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`;
const LISTED = numberOf();
const OTHER = numberOf();
const TEXT = 'Секретный текст клиента';
const SOURCE_PREFIX = 'evt_test_webhook_';

const sign = (body: Buffer, key = KEY) => createHmac('sha512', key).update(body).digest('hex');

/** A WAHA event of a chat, as the gateway sends it. */
function wahaEvent(chat: string, overrides: Record<string, unknown> = {}) {
  return {
    id: `${SOURCE_PREFIX}${randomUUID()}`,
    timestamp: 1_760_000_000_000,
    session: 'default',
    engine: 'GOWS',
    event: 'message.any',
    payload: {
      id: `false_${chat}_3EB0${randomUUID().replaceAll('-', '').slice(0, 16).toUpperCase()}`,
      timestamp: 1_760_000_000,
      from: chat,
      to: '996700000001@c.us',
      fromMe: false,
      body: TEXT,
      hasMedia: false,
    },
    me: { id: '996700000001@c.us', pushName: 'Owner' },
    environment: { version: '2026.9.2', engine: 'GOWS', tier: 'CORE' },
    ...overrides,
  };
}

describe('the webhook of a channel', () => {
  const capture = createLogCapture();
  let app: NestFastifyApplication;
  let db: Db;

  const post = (body: Buffer, headers: Record<string, string> = {}, channel = 'whatsapp') =>
    app.inject({
      method: 'POST',
      url: `/api/webhooks/${channel}`,
      headers: {
        'content-type': 'application/json',
        'x-webhook-hmac': sign(body),
        'x-webhook-hmac-algorithm': 'sha512',
        ...headers,
      },
      payload: body,
    });
  const deliver = (event: unknown, headers: Record<string, string> = {}) =>
    post(Buffer.from(JSON.stringify(event)), headers);
  const storedEvents = (sourceId: string) =>
    db.select().from(channelEvents).where(eq(channelEvents.sourceId, sourceId));
  const allJobs = async () =>
    (
      await db.execute<{ count: number }>(
        sql`SELECT count(*)::int AS count FROM pgboss.job WHERE name = 'webhook.process'`,
      )
    ).rows[0]!.count;
  const jobsOf = async (eventId: string) =>
    (
      await db.execute<{ data: unknown }>(
        sql`SELECT data FROM pgboss.job WHERE name = 'webhook.process' AND data ->> 'eventId' = ${eventId}`,
      )
    ).rows;

  beforeAll(async () => {
    app = await createTestApp({
      env: { WAHA_WEBHOOK_HMAC_KEY: KEY },
      logLevel: 'debug',
      logDestination: capture.destination,
    });
    db = app.get<Db>(DATABASE);
    // Stored before the application reads its settings for the first time.
    await db
      .insert(settings)
      .values({ key: 'whatsapp.allowedNumbers', value: [LISTED] })
      .onConflictDoUpdate({ target: settings.key, set: { value: [LISTED] } });
  });

  afterAll(async () => {
    const ids = (
      await db
        .select({ id: channelEvents.id })
        .from(channelEvents)
        .where(like(channelEvents.sourceId, `${SOURCE_PREFIX}%`))
    ).map((row) => row.id);
    if (ids.length > 0) {
      await db.execute(
        sql`DELETE FROM pgboss.job WHERE name = 'webhook.process' AND data ->> 'eventId' IN ${ids}`,
      );
    }
    await db.delete(channelEvents).where(like(channelEvents.sourceId, `${SOURCE_PREFIX}%`));
    await db.delete(settings).where(eq(settings.key, 'whatsapp.allowedNumbers'));
    await app.close();
  });

  it('stores an event of a listed chat with its job, without the account and the gateway', async () => {
    const event = wahaEvent(`${LISTED}@c.us`);

    const res = await deliver(event);

    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ ok: true });
    const [stored] = await storedEvents(event.id);
    expect(stored).toMatchObject({ channel: 'whatsapp', event: 'message.any', processedAt: null });
    expect(stored!.payload).toEqual({
      id: event.id,
      timestamp: event.timestamp,
      session: 'default',
      engine: 'GOWS',
      event: 'message.any',
      payload: event.payload,
    });
    expect(await jobsOf(stored!.id)).toEqual([{ data: { eventId: stored!.id } }]);
  });

  it('stores an event delivered twice once, with one job', async () => {
    const event = wahaEvent(`${LISTED}@c.us`);

    const responses = await Promise.all([deliver(event), deliver(event), deliver(event)]);

    expect(responses.map((res) => res.statusCode)).toEqual([200, 200, 200]);
    const stored = await storedEvents(event.id);
    expect(stored).toHaveLength(1);
    expect(await jobsOf(stored[0]!.id)).toHaveLength(1);
  });

  it.each([
    ['a number the allow-list does not have', `${OTHER}@c.us`, 'not-listed'],
    ['a group with a listed member', '120363012345678901@g.us', 'group'],
    ['the statuses', 'status@broadcast', 'status'],
    ['a channel', '120363012345678901@newsletter', 'newsletter'],
    ['a broadcast list', '1600000000@broadcast', 'broadcast'],
    ['a LID', `${LISTED}@lid`, 'unknown-lid'],
  ])('keeps nothing of %s and answers like for any other', async (_name, chat, reason) => {
    const dropped = app.get(DroppedChannelEvents);
    dropped.flush();
    const event = wahaEvent(chat, {
      payload: { ...wahaEvent(chat).payload, participant: `${LISTED}@c.us` },
    });
    const logged = capture.text().length;
    const jobsBefore = await allJobs();

    const res = await deliver(event);

    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ ok: true });
    expect(await storedEvents(event.id)).toEqual([]);
    expect(await allJobs()).toBe(jobsBefore);
    dropped.flush();
    const lines = capture.entries().filter((entry) => entry['msg'] === 'channel events dropped');
    expect(lines.at(-1)).toMatchObject({
      dropped: { [`whatsapp message.any ${reason}`]: 1 },
      total: 1,
    });
    const written = capture.text().slice(logged);
    for (const secret of [LISTED, OTHER, TEXT, event.id, '120363012345678901']) {
      expect(written).not.toContain(secret);
    }
    // Nothing but the count: not even a line of the request (when it came, how large it was).
    const newLines = written.split('\n').filter((line) => line.trim() !== '');
    expect(newLines.map((line) => (JSON.parse(line) as { msg?: unknown }).msg)).toEqual([
      'channel events dropped',
    ]);
  });

  it('drops the receipts, edits and deletions of a chat the allow-list does not have', async () => {
    const chat = `${OTHER}@c.us`;
    const base = wahaEvent(chat);
    const events = [
      wahaEvent(chat, { event: 'message.ack', payload: { ...base.payload, ack: 3 } }),
      wahaEvent(chat, { event: 'message.edited', payload: { ...base.payload, body: 'new' } }),
      wahaEvent(chat, {
        event: 'message.revoked',
        payload: { after: base.payload, before: null, revokedMessageId: '3EB0' },
      }),
      wahaEvent(chat, { event: 'message.reaction', payload: base.payload }),
    ];

    const jobsBefore = await allJobs();

    for (const event of events) {
      expect((await deliver(event)).statusCode).toBe(200);
      expect(await storedEvents(event.id)).toEqual([]);
    }
    expect(await allJobs()).toBe(jobsBefore);
  });

  it('refuses a delivery without a valid signature, and keeps nothing of it', async () => {
    const event = wahaEvent(`${LISTED}@c.us`);
    const body = Buffer.from(JSON.stringify(event));

    const unsigned = await post(body, { 'x-webhook-hmac': '' });
    const forged = await post(body, {
      'x-webhook-hmac': sign(body, 'another-key-0123456789abcdef0'),
    });

    for (const res of [unsigned, forged]) {
      expect(res.statusCode).toBe(401);
      expect(res.json()).toMatchObject({ statusCode: 401, message: 'Invalid signature' });
    }
    expect(await storedEvents(event.id)).toEqual([]);
  });

  it('checks the signature over the bytes that came, before reading them as JSON', async () => {
    const signedGarbage = await post(Buffer.from('{"id": not json'));
    const unsignedGarbage = await post(Buffer.from('{"id": not json'), {
      'x-webhook-hmac': 'ab'.repeat(64),
    });

    expect(signedGarbage.statusCode).toBe(200);
    expect(unsignedGarbage.statusCode).toBe(401);
  });

  it('takes a webhook whatever origin it names: the signature protects it', async () => {
    const event = wahaEvent(`${LISTED}@c.us`);

    const res = await deliver(event, { origin: 'https://elsewhere.example' });

    expect(res.statusCode).toBe(200);
    expect(await storedEvents(event.id)).toHaveLength(1);
  });

  it('answers 404 for a channel it does not have', async () => {
    const res = await post(Buffer.from(JSON.stringify(wahaEvent(`${LISTED}@c.us`))), {}, 'sms');

    expect(res.statusCode).toBe(404);
  });

  it('refuses a body over the limit, and one that is not JSON', async () => {
    const big = Buffer.alloc(BODY_LIMIT_BYTES + 1, 0x20);

    expect((await post(big)).statusCode).toBe(413);
    expect(
      (await post(Buffer.from('<a/>'), { 'content-type': 'application/xml' })).statusCode,
    ).toBe(415);
    // Fastify reads plain text itself; the signature is then over no bytes of ours, and fails.
    expect((await post(Buffer.from('text'), { 'content-type': 'text/plain' })).statusCode).toBe(
      401,
    );
  });
});
```

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `pnpm test`

Expected: FAIL. `Test Files  2 failed | 123 passed (125)` и `Tests  17 failed | 1764 passed (1781)`. В `queues.spec.ts` — четыре теста (новых очередей нет: `expected [ 'dead-letter', 'cleanup.run', …(2) ] to include undefined`, `Cannot read properties of undefined (reading 'options')`); в `webhook-intake.int-spec.ts` — 13 (маршрута нет: `expected 404 to be 200`, `expected [ 404, 404, 404 ] to deeply equal [ 200, 200, 200 ]`, `expected 404 to be 401`, `expected 404 to be 415`, `expected 400 to be 200` — подписанный «мусор» до маршрута разбирает парсер JSON; тесты отброшенного — `Nest could not find DroppedChannelEvents element`). Тест `answers 404 for a channel it does not have` проходит уже сейчас.

- [ ] **Step 3: Написать реализацию**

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
 * and the job is in «Ошибки». A minute at most per attempt: the call to the channel has its own,
 * shorter timeout. Several jobs of one message are harmless (a deferral and a retry of its job):
 * only the one that finds the message still `queued` sends it.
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
];

export interface ScheduleDefinition {
  queue: string;
  /** Cron expression, evaluated in UTC. */
  cron: string;
}

/**
 * Recurring jobs. The worker writes them into pg-boss's schedule table at start (an upsert, so
 * every worker may do it); pg-boss then creates a job per occurrence.
 */
export const APP_SCHEDULES: readonly ScheduleDefinition[] = [
  { queue: CLEANUP_QUEUE, cron: CLEANUP_CRON },
  { queue: CATALOG_SYNC_ALL_QUEUE, cron: CATALOG_SYNC_CRON },
];

export function queueByName(name: string): QueueDefinition | undefined {
  return APP_QUEUES.find((queue) => queue.name === name);
}
```

Замените содержимое `apps/api/src/auth/auth.decorators.ts` целиком на:

```ts
import type { ManagerRole } from '@amin/contracts';
import { createParamDecorator, type ExecutionContext, SetMetadata } from '@nestjs/common';
import type { FastifyRequest } from 'fastify';
import type { AuthContext } from './auth-context.js';

export const IS_PUBLIC = 'auth:public';
export const ANY_ORIGIN = 'auth:anyOrigin';
export const ALLOW_PASSWORD_CHANGE_REQUIRED = 'auth:allowPasswordChangeRequired';
export const REQUIRED_ROLES = 'auth:roles';

/** The route needs no session: health checks, sign-in. */
export const Public = (): MethodDecorator & ClassDecorator => SetMetadata(IS_PUBLIC, true);

/**
 * The route takes state-changing requests from any origin (SameOriginGuard lets them through): a
 * webhook, which a server sends and its signature protects. Never for a route a browser calls
 * with the manager's cookie.
 */
export const AnyOrigin = (): MethodDecorator & ClassDecorator => SetMetadata(ANY_ORIGIN, true);

/**
 * The route stays reachable while the manager still has to replace an issued password:
 * the routes that let them do so, see who they are, and sign out.
 */
export const AllowPasswordChangeRequired = (): MethodDecorator & ClassDecorator =>
  SetMetadata(ALLOW_PASSWORD_CHANGE_REQUIRED, true);

/**
 * Only managers with one of these roles may call the route. At least one role: `@Roles()` with
 * none would read as "admins only" but let everyone through, so it does not compile.
 */
export const Roles = (
  ...roles: [ManagerRole, ...ManagerRole[]]
): MethodDecorator & ClassDecorator => SetMetadata(REQUIRED_ROLES, roles);

/** `handler(@CurrentAuth() auth: AuthContext)`: the manager and session behind the request. */
export const CurrentAuth = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): AuthContext => {
    const { auth } = ctx.switchToHttp().getRequest<FastifyRequest>();
    // A route that is public has no session; asking for one there is a programming error.
    if (auth === undefined) throw new Error('@CurrentAuth() used on a route without a session');
    return auth;
  },
);
```

Замените содержимое `apps/api/src/auth/same-origin.guard.ts` целиком на:

```ts
import { AuthErrorCode } from '@amin/contracts';
import {
  type CanActivate,
  type ExecutionContext,
  HttpException,
  HttpStatus,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { FastifyRequest } from 'fastify';
import { ANY_ORIGIN } from './auth.decorators.js';

const STATE_CHANGING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

/**
 * Cross-site request forgery: a page on another site makes the browser send a request here
 * with the manager's cookie. SameSite=Lax already withholds the cookie from such requests;
 * this guard is the second line. Browsers send `Origin` with every cross-site request and
 * with every state-changing one, so a state-changing request whose Origin is not this site —
 * another host, another port, another scheme, or opaque (`null`) — is refused before anything
 * else looks at it. A request without Origin comes from a non-browser client or a same-origin
 * GET: both are fine. The site's own origin is what Fastify sees, proxy headers included
 * (`X-Forwarded-Proto`/`X-Forwarded-Host` from a trusted proxy), so the reverse proxy must
 * pass them and the development proxy of the admin panel must keep the browser's `Host`.
 *
 * A route marked `@AnyOrigin()` (a webhook: no cookie, a signature instead) is not checked.
 */
@Injectable()
export class SameOriginGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<FastifyRequest>();
    if (!STATE_CHANGING_METHODS.has(request.method)) return true;
    const anyOrigin = this.reflector.getAllAndOverride<boolean | undefined>(ANY_ORIGIN, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (anyOrigin === true) return true;
    const origin = request.headers.origin;
    if (origin === undefined || originOf(origin) === `${request.protocol}://${request.host}`) {
      return true;
    }
    throw new HttpException('Request from another site', HttpStatus.FORBIDDEN, {
      errorCode: AuthErrorCode.crossSiteRequest,
    });
  }
}

/** `scheme://host[:port]` of the Origin header, or nothing for an opaque or malformed one. */
function originOf(origin: string): string | undefined {
  try {
    return new URL(origin).origin;
  } catch {
    return undefined;
  }
}
```

Замените содержимое `apps/api/src/http/create-http-app.ts` целиком на:

```ts
import { randomUUID } from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import { parse as parseQueryString } from 'node:querystring';
import fastifyCookie from '@fastify/cookie';
import fastifyHelmet from '@fastify/helmet';
import { NestFactory } from '@nestjs/core';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import type { FastifyError, FastifyReply, FastifyRequest, RawServerDefault } from 'fastify';
import { Logger } from 'nestjs-pino';
import type { AppConfig } from '../config/config.js';
import { WebModule } from '../web.module.js';
import { DEFAULT_ADMIN_DIST_DIR, hasAdminBundle, registerAdminPanel } from './admin-static.js';
import { toApiError } from './all-exceptions.filter.js';

/** Every controller route lives under this prefix: `/api/...`. */
export const API_PREFIX = 'api';
export const REQUEST_ID_HEADER = 'x-request-id';
/** Largest request body the API accepts, in bytes (1 MiB). */
export const BODY_LIMIT_BYTES = 1_048_576;
/**
 * Longest a client may take to send one whole request, headers and body. A request that
 * has not arrived in full by then is answered 408 and its connection is closed. Node.js
 * checks every 30 seconds, so the cut comes within 30 seconds after the deadline.
 */
export const REQUEST_TIMEOUT_MS = 60_000;
/**
 * Who may tell us the real client address through X-Forwarded-* headers: only peers on
 * loopback or a private network (the reverse proxy on the Docker network). A request that
 * reaches the server straight from a public address cannot spoof its IP. This holds only
 * while the server's port is not published outside that network.
 */
export const TRUSTED_PROXIES = Object.freeze(['loopback', 'uniquelocal'] as const);
/**
 * How long shutdown waits for requests in flight before it cuts their connections. It has to
 * stay below the time a container runtime leaves between SIGTERM and SIGKILL (Docker: ten
 * seconds unless configured otherwise), or the process is killed in the middle of shutdown.
 */
export const SHUTDOWN_GRACE_MS = 8_000;

declare module 'fastify' {
  interface FastifyContextConfig {
    /**
     * The handler gets the body of a JSON request as the bytes that came, unparsed: a webhook's
     * signature is over those bytes (`@RouteConfig({ rawBody: true })`). Every other route gets
     * the parsed JSON.
     */
    rawBody?: boolean;
  }
}

const API_PATH = `/${API_PREFIX}/`;
const SAFE_REQUEST_ID = /^[\w-]{1,128}$/;

export function createFastifyAdapter(): FastifyAdapter {
  return new FastifyAdapter({
    // Fastify's type wants a mutable array; it gets a copy of the frozen list.
    trustProxy: [...TRUSTED_PROXIES],
    bodyLimit: BODY_LIMIT_BYTES,
    requestTimeout: REQUEST_TIMEOUT_MS,
    // Node.js applies the smaller of the two limits to the headers and the larger one to
    // the whole request. Equal values make one deadline for everything (measured).
    http: { headersTimeout: REQUEST_TIMEOUT_MS },
    // A request that is still arriving when shutdown begins is served, not answered
    // with 503: the reverse proxy would pass that 503 on to the user.
    return503OnClosing: false,
    // The request id links a response to its log lines. A well-formed id that arrives with
    // the request is kept, so the reverse proxy can stamp requests with its own id. The proxy
    // has to overwrite the header: otherwise any client on the internet chooses the id.
    genReqId: (req: IncomingMessage) => {
      const incoming = req.headers[REQUEST_ID_HEADER];
      return typeof incoming === 'string' && SAFE_REQUEST_ID.test(incoming)
        ? incoming
        : randomUUID();
    },
    // Fastify rejects a URL it cannot decode (or one with an over-long parameter) before
    // routing: no hook and no exception filter sees such a request. Answer it in the same
    // shape as every other error.
    frameworkErrors: (error: FastifyError, request: FastifyRequest, reply: FastifyReply) => {
      const body = toApiError(error, request.id);
      // Fastify's own messages repeat the URL or a part of it; say less. A 5xx already has
      // the generic message.
      if (body.statusCode < 500) body.message = 'Malformed URL';
      reply
        .header(REQUEST_ID_HEADER, request.id)
        .header('cache-control', 'no-store')
        .status(body.statusCode)
        .send(body);
    },
  });
}

export interface HttpAppOptions {
  /** Overrides SHUTDOWN_GRACE_MS. Integration tests use a short period. */
  shutdownGraceMs?: number;
  /** A built admin panel to serve next to the API; omitted, only the API is served. */
  adminDistDir?: string;
}

/**
 * Makes `app.close()` finish promptly without dropping work.
 *
 * Closing the server stops new connections and closes the idle ones, but a kept-alive
 * connection that is busy at that instant stays open after its response and would hold
 * the shutdown until the client lets go of it. So every response sent after shutdown has
 * begun tells the client to drop the connection, and whatever is still busy when the
 * grace period ends is cut.
 *
 * Requests keep arriving and running while NestJS calls `onModuleDestroy` and
 * `beforeApplicationShutdown`; `onApplicationShutdown` is called once the server has drained:
 * every request answered, or cut by the grace period. A provider must therefore release what
 * request handlers use (a database pool, a queue client) in `onApplicationShutdown`, never in
 * the earlier hooks.
 */
function closeConnectionsOnShutdown(app: NestFastifyApplication, graceMs: number): void {
  const fastify = app.getHttpAdapter().getInstance();
  let closing = false;
  let force: NodeJS.Timeout | undefined;

  fastify.addHook('onSend', async (_request, reply) => {
    if (closing) reply.header('connection', 'close');
  });
  fastify.addHook('preClose', (done) => {
    closing = true;
    force = setTimeout(() => {
      fastify.server.closeAllConnections();
    }, graceMs);
    done();
  });
  fastify.addHook('onClose', (_instance, done) => {
    clearTimeout(force);
    done();
  });
}

/**
 * The body parsers NestJS would register, with one difference: a route marked `rawBody` gets the
 * JSON body as a Buffer, not parsed — a webhook is checked against its signature before anything
 * reads it (stage 3, part 2). The limit (BODY_LIMIT_BYTES) and the parsing of every other route
 * stay as they were: Fastify's own JSON parser, and the query-string form for urlencoded bodies.
 */
function registerBodyParsers(app: NestFastifyApplication): void {
  const parseJson = app.getHttpAdapter().getInstance().getDefaultJsonParser('error', 'error');
  app.useBodyParser<RawServerDefault>(
    'application/json',
    { bodyLimit: BODY_LIMIT_BYTES },
    (request, body, done) => {
      if (request.routeOptions.config.rawBody === true) {
        done(null, body);
        return;
      }
      // Fastify's parser answers through `done`; it returns nothing to wait for.
      void parseJson(request, body.toString('utf8'), done);
    },
  );
  app.useBodyParser(
    'application/x-www-form-urlencoded',
    { bodyLimit: BODY_LIMIT_BYTES },
    (_request, body, done) => {
      done(null, parseQueryString(body.toString()));
    },
  );
}

/** Setup that must be identical in production and in integration tests. */
export async function configureHttpApp(
  app: NestFastifyApplication,
  options: HttpAppOptions = {},
): Promise<void> {
  // From here on NestJS itself logs through pino too (lines buffered during startup are flushed).
  app.useLogger(app.get(Logger));
  app.setGlobalPrefix(API_PREFIX);

  registerBodyParsers(app);
  await app.register(fastifyHelmet);
  // Parses the Cookie header into `request.cookies`; the session cookie is not signed: its
  // value is a random token that means nothing outside the sessions table.
  await app.register(fastifyCookie);
  if (options.adminDistDir !== undefined) {
    await registerAdminPanel(app, options.adminDistDir, API_PATH);
  }

  app
    .getHttpAdapter()
    .getInstance()
    .addHook('onRequest', async (request, reply) => {
      reply.header(REQUEST_ID_HEADER, request.id);
      // API responses carry personal data and change all the time: nothing may cache them.
      // Set before the handler runs, so a route that needs caching can still override it.
      // Decided by the matched route, not the raw URL: `/%61pi/...` routes to `/api/...` too.
      const path = request.routeOptions.url ?? request.url;
      if (path.startsWith(API_PATH)) reply.header('cache-control', 'no-store');
    });

  closeConnectionsOnShutdown(app, options.shutdownGraceMs ?? SHUTDOWN_GRACE_MS);
}

export async function createHttpApp(config: AppConfig): Promise<NestFastifyApplication> {
  const adminDistDir = config.ADMIN_DIST_DIR ?? DEFAULT_ADMIN_DIST_DIR;
  const serveAdmin = hasAdminBundle(adminDistDir);
  // A deployment that names the directory must have the bundle there; in development the admin
  // panel runs on Vite's own server and the API alone is enough.
  if (!serveAdmin && config.ADMIN_DIST_DIR !== undefined) {
    throw new Error(`ADMIN_DIST_DIR has no index.html: ${config.ADMIN_DIST_DIR}`);
  }
  const app = await NestFactory.create<NestFastifyApplication>(
    WebModule.forRoot(config),
    createFastifyAdapter(),
    { bufferLogs: true },
  );
  await configureHttpApp(app, serveAdmin ? { adminDistDir } : {});
  app
    .get(Logger)
    .log(
      serveAdmin ? `admin panel served from ${adminDistDir}` : 'admin panel not built: API only',
    );
  return app;
}
```

Замените содержимое `apps/api/src/logging/logger.ts` целиком на:

```ts
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { DynamicModule } from '@nestjs/common';
import { LoggerModule, type Params } from 'nestjs-pino';
import {
  type DestinationStream,
  type Logger,
  type LoggerOptions,
  pino,
  type SerializedError,
  type SerializedRequest,
  type SerializedResponse,
  stdSerializers,
} from 'pino';
import type { Options } from 'pino-http';
import type { AppConfig } from '../config/config.js';

/**
 * The log holds only what this file lists. Of a request: its id, method, path, client address
 * and the headers below. No cookie, no authorization or other header, no query string and no
 * body is written, so a credential cannot leak through a header nobody thought of.
 */
export const LOGGED_REQUEST_HEADERS = Object.freeze([
  'user-agent',
  'content-type',
  'content-length',
] as const);
export const LOGGED_RESPONSE_HEADERS = Object.freeze(['content-type', 'content-length'] as const);
/**
 * Longest header value and path the log keeps, in characters; anything longer is cut. A client
 * controls both, and a 16 KB header must not turn into a 16 KB log line on every request.
 */
export const MAX_LOGGED_HEADER_LENGTH = 256;
export const MAX_LOGGED_URL_LENGTH = 512;

const HEALTH_PATH = '/api/health';

/** Fields the HTTP stack adds to Node's request object before the logging middleware runs. */
type DecoratedRequest = IncomingMessage & { originalUrl?: string; ip?: string };

/** What pino-http is about to write for a request that failed. */
interface FailedRequestFields {
  res: ServerResponse;
  err: Error;
  responseTime: number;
}

/** The path of a URL. The query string is dropped: its values may be secret or personal. */
function pathOf(url: string | undefined): string | undefined {
  return url?.split('?', 1)[0];
}

/** Health probes arrive every few seconds; logging each one would bury real requests. */
export function isHealthProbe(url: string | undefined): boolean {
  const path = pathOf(url);
  return path === HEALTH_PATH || path?.startsWith(`${HEALTH_PATH}/`) === true;
}

/**
 * A channel's webhook (`/api/webhooks/…`): one request per event of every chat of the connected
 * account, the owner's private ones included. A line per request would log when each of them came
 * and how large it was; the intake logs what it stores and counts what it drops (stage 3 plan,
 * section 3: «Отброшенное событие»).
 */
export function isChannelWebhook(url: string | undefined): boolean {
  return pathOf(url)?.startsWith('/api/webhooks/') === true;
}

/**
 * The logging middleware is mounted under the API prefix, so inside it `req.url` has the
 * prefix cut off (`/health`). `originalUrl` still holds the full path (`/api/health`).
 */
function fullUrl(req: IncomingMessage): string | undefined {
  return (req as DecoratedRequest).originalUrl ?? req.url;
}

/** Cuts a string longer than `max` and marks the cut with `…`; other values pass through. */
function clip(value: unknown, max: number): unknown {
  return typeof value === 'string' && value.length > max ? `${value.slice(0, max)}…` : value;
}

function pickHeaders(
  headers: Readonly<Record<string, unknown>>,
  names: readonly string[],
): Record<string, unknown> {
  const picked: Record<string, unknown> = {};
  for (const name of names) {
    if (headers[name] !== undefined) picked[name] = clip(headers[name], MAX_LOGGED_HEADER_LENGTH);
  }
  return picked;
}

export function serializeRequest(req: SerializedRequest): Record<string, unknown> {
  return {
    id: req.id,
    method: req.method,
    url: clip(pathOf(req.url), MAX_LOGGED_URL_LENGTH),
    // The client address as the HTTP stack resolved it: it honours the trusted proxy.
    ip: (req.raw as DecoratedRequest).ip ?? req.remoteAddress,
    headers: pickHeaders(req.headers, LOGGED_REQUEST_HEADERS),
  };
}

export function serializeResponse(res: SerializedResponse): Record<string, unknown> {
  return {
    statusCode: res.statusCode,
    headers: pickHeaders(res.headers, LOGGED_RESPONSE_HEADERS),
  };
}

function isSerializedError(value: unknown): value is SerializedError {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as { message?: unknown }).message === 'string'
  );
}

/** How many links of a cause chain are written; deeper causes are left out. */
const MAX_CAUSE_DEPTH = 5;

/**
 * Of an error the log holds its class, message, stack and code, and the same for each cause.
 * Libraries attach much more to their errors (request options, SQL parameters, response
 * bodies); none of that is written. Each link keeps its own message and stack: the standard
 * serializer folds the causes into them, which would carry a cause's text past this filter.
 */
/**
 * The frames of a Drizzle query error's stack without its message, which may itself span
 * several lines (multi-line SQL, parameter values) and so cannot be filtered line by line.
 */
function queryErrorFrames(message: unknown, stack: unknown): string | undefined {
  if (typeof stack !== 'string') return undefined;
  const head = typeof message === 'string' ? stack.indexOf(message) : -1;
  const frames = head === -1 ? '' : stack.slice(head + (message as string).length);
  return `DrizzleQueryError: Failed query${frames.startsWith('\n') ? frames : ''}`;
}

export function serializeError(value: unknown, depth = 0): Record<string, unknown> {
  if (!isSerializedError(value)) return { type: typeof value, message: String(value) };
  const raw = value['raw'] instanceof Error ? value['raw'] : undefined;
  const cause: unknown = raw?.cause;
  // Drizzle's query error repeats the SQL and its parameters (emails, password hashes) in its
  // message. The PostgreSQL error underneath says what went wrong without them.
  if (value.type === 'DrizzleQueryError' && cause instanceof Error) {
    return serializeError(stdSerializers.err(cause), depth);
  }
  // Without a cause there is nothing safer to show: drop the message, which embeds the SQL, and
  // the head of the stack, which repeats it. Only the frames after the message stay.
  const isQueryError = value.type === 'DrizzleQueryError';
  const message = isQueryError ? 'Failed query' : (raw?.message ?? value.message);
  const ownStack = raw ? raw.stack : value.stack;
  const stack = isQueryError ? queryErrorFrames(raw?.message ?? value.message, ownStack) : ownStack;
  const code: unknown = value['code'];
  const nested: unknown = value['aggregateErrors'];
  return {
    type: value.type,
    message,
    // Own stack only: the standard serializer appends the causes' stacks to `value.stack`.
    stack,
    ...(typeof code === 'string' ? { code } : {}),
    ...(Array.isArray(nested)
      ? { aggregateErrors: nested.map((entry) => serializeError(entry, depth)) }
      : {}),
    ...(cause instanceof Error && depth < MAX_CAUSE_DEPTH
      ? { cause: serializeError(stdSerializers.err(cause), depth + 1) }
      : {}),
  };
}

/**
 * @param destination where log lines are written; omit for stdout. Integration tests pass
 *   an in-memory stream to read what was logged.
 */
export function buildLoggerParams(config: AppConfig, destination?: DestinationStream): Params {
  const options: Options = {
    ...baseOptions(config, destination === undefined),
    serializers: { req: serializeRequest, res: serializeResponse, err: serializeError },
    autoLogging: { ignore: (req) => isHealthProbe(fullUrl(req)) || isChannelWebhook(fullUrl(req)) },
    customLogLevel: (_req, res, error) =>
      error !== undefined || res.statusCode >= 500 ? 'error' : 'info',
    // pino-http adds an error it made up ("failed with status code 500") to the line of every
    // 5xx response. The real cause is logged where the exception is handled, so it is left out.
    customErrorObject: (_req, res, _error, fields: FailedRequestFields) =>
      res.statusCode >= 500 ? { res: fields.res, responseTime: fields.responseTime } : fields,
  };
  return destination ? { pinoHttp: [options, destination] } : { pinoHttp: options };
}

/** Level and output format: the same for every process of the application. */
function baseOptions(config: AppConfig, toStdout: boolean): LoggerOptions {
  const options: LoggerOptions = { level: config.LOG_LEVEL };
  if (toStdout && config.NODE_ENV === 'development') {
    // Human-readable lines for local development; JSON on stdout everywhere else.
    // pino-pretty is a devDependency and is only loaded when this branch runs.
    options.transport = {
      target: 'pino-pretty',
      options: { singleLine: true, translateTime: 'SYS:HH:MM:ss.l', ignore: 'pid,hostname' },
    };
  }
  return options;
}

/**
 * Options of a logger for a process that does not run NestJS (the migration entrypoint). Same
 * level, format and error fields as the application; `name` tells the processes apart in a
 * shared log stream.
 */
export function standaloneLoggerOptions(
  config: AppConfig,
  name: string,
  toStdout = true,
): LoggerOptions {
  return {
    ...baseOptions(config, toStdout),
    name,
    // Outside pino-http nothing pre-serializes errors, so the standard serializer runs first.
    serializers: { err: stdSerializers.wrapErrorSerializer(serializeError) },
  };
}

/** @param destination where log lines are written; omit for stdout. */
export function createStandaloneLogger(
  config: AppConfig,
  name: string,
  destination?: DestinationStream,
): Logger {
  return destination
    ? pino(standaloneLoggerOptions(config, name, false), destination)
    : pino(standaloneLoggerOptions(config, name));
}

/** One logger setup shared by the web and worker roles. Import it once, in a root module. */
export function loggerModule(config: AppConfig, destination?: DestinationStream): DynamicModule {
  return LoggerModule.forRoot(buildLoggerParams(config, destination));
}
```

Создайте `apps/api/src/channels/webhook-receiver.ts`:

```ts
import { Inject, Injectable } from '@nestjs/common';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import type pg from 'pg';
import { withoutCustomerData } from '../conversations/data-error.js';
import { withTransaction } from '../db/client.js';
import { DATABASE_POOL } from '../db/database.module.js';
import { channelEvents } from '../db/schema.js';
import { QueueService } from '../queue/queue.module.js';
import { webhookProcessQueue } from '../queue/queues.js';
import type { ChannelIntake, WebhookDelivery } from './channel-intake.js';
import { DroppedChannelEvents } from './dropped-channel-events.js';

/** The intakes of the channels the web role takes webhooks for. */
export const CHANNEL_INTAKES = Symbol('CHANNEL_INTAKES');

/**
 * What became of a webhook: `stored` — kept with its job; `repeated` — kept before, nothing
 * written; `dropped` — counted only; `unauthorized` — a wrong or missing signature;
 * `unknown-channel` — no channel of that name.
 */
export type WebhookOutcome = 'stored' | 'repeated' | 'dropped' | 'unauthorized' | 'unknown-channel';

/**
 * Takes a channel's webhook (spec, section 8 «Общее»: the handler only stores the event and queues
 * its job, then answers at once). The channel's intake checks the signature and the allow-list
 * first; only an admitted event is written — the event and its `webhook.process` job in one short
 * transaction, once whatever the channel repeats. A dropped event costs no query: it is counted.
 * The log names our id of a stored event and its kind, never anything of its content.
 */
@Injectable()
export class WebhookReceiver {
  readonly #intakes: ReadonlyMap<string, ChannelIntake>;

  constructor(
    @Inject(CHANNEL_INTAKES) intakes: readonly ChannelIntake[],
    @Inject(DATABASE_POOL) private readonly pool: pg.Pool,
    private readonly queue: QueueService,
    private readonly dropped: DroppedChannelEvents,
    @InjectPinoLogger(WebhookReceiver.name) private readonly logger: PinoLogger,
  ) {
    this.#intakes = new Map(intakes.map((intake) => [intake.channel, intake]));
  }

  async receive(channel: string, delivery: WebhookDelivery): Promise<WebhookOutcome> {
    const intake = this.#intakes.get(channel);
    if (intake === undefined) return 'unknown-channel';
    const reception = await intake.receive(delivery);
    switch (reception.outcome) {
      case 'unauthorized':
        // Counted, so a wrong key shows; the request itself is not logged (isChannelWebhook).
        this.dropped.count(intake.channel, 'other', 'unauthorized');
        return 'unauthorized';
      case 'dropped':
        this.dropped.count(intake.channel, reception.event, reception.reason);
        return 'dropped';
      case 'admitted':
        break;
    }
    const eventId = await withoutCustomerData('store a channel event', () =>
      withTransaction(this.pool, async (tx) => {
        const [row] = await tx
          .insert(channelEvents)
          .values({
            channel: intake.channel,
            sourceId: reception.sourceId,
            event: reception.event,
            payload: reception.payload,
          })
          .onConflictDoNothing({ target: [channelEvents.channel, channelEvents.sourceId] })
          .returning({ id: channelEvents.id });
        if (row === undefined) return undefined;
        await this.queue.enqueue(webhookProcessQueue, { eventId: row.id }, { tx });
        return row.id;
      }),
    );
    if (eventId === undefined) {
      this.logger.debug(
        { channel: intake.channel, event: reception.event },
        'channel event repeated',
      );
      return 'repeated';
    }
    this.logger.info(
      { channel: intake.channel, eventId, event: reception.event },
      'channel event stored',
    );
    return 'stored';
  }
}
```

Создайте `apps/api/src/channels/webhook.controller.ts`:

```ts
import {
  Controller,
  HttpCode,
  HttpStatus,
  NotFoundException,
  Param,
  Post,
  Req,
  UnauthorizedException,
} from '@nestjs/common';
import { RouteConfig } from '@nestjs/platform-fastify';
import type { FastifyRequest } from 'fastify';
import { AnyOrigin, Public } from '../auth/auth.decorators.js';
import { WebhookReceiver } from './webhook-receiver.js';

/**
 * `POST /api/webhooks/:channel` — where a channel delivers its events (WhatsApp: WAHA, over the
 * internal network). No session and no origin check: the signature over the body protects it,
 * checked before the body is parsed. Every signed delivery is answered 200 with the same body,
 * stored or dropped alike — a gateway repeats anything else, and the answer tells nothing of the
 * allow-list.
 */
@Controller('webhooks')
@Public()
@AnyOrigin()
export class WebhookController {
  constructor(private readonly receiver: WebhookReceiver) {}

  @Post(':channel')
  @HttpCode(HttpStatus.OK)
  @RouteConfig({ rawBody: true })
  async receive(
    @Param('channel') channel: string,
    @Req() request: FastifyRequest,
  ): Promise<{ ok: true }> {
    const body = Buffer.isBuffer(request.body) ? request.body : Buffer.alloc(0);
    const outcome = await this.receiver.receive(channel, {
      body,
      header: (name) => {
        const value = request.headers[name];
        return Array.isArray(value) ? value[0] : value;
      },
    });
    if (outcome === 'unknown-channel') throw new NotFoundException('No such channel');
    if (outcome === 'unauthorized') throw new UnauthorizedException('Invalid signature');
    return { ok: true };
  }
}
```

Создайте `apps/api/src/channels/channels-web.module.ts`:

```ts
import { Module } from '@nestjs/common';
import type { ChannelIntake } from './channel-intake.js';
import { DroppedChannelEvents } from './dropped-channel-events.js';
import { WahaIntake } from './whatsapp/waha-intake.js';
import { WebhookController } from './webhook.controller.js';
import { CHANNEL_INTAKES, WebhookReceiver } from './webhook-receiver.js';

/**
 * The channels in the web role: their webhooks (spec, section 3, module `channels`). WhatsApp
 * comes through WAHA; a new channel adds its intake to CHANNEL_INTAKES. The database, the queue
 * and the settings come from their global modules.
 */
@Module({
  controllers: [WebhookController],
  providers: [
    WahaIntake,
    DroppedChannelEvents,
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

Замените содержимое `apps/api/src/web.module.ts` целиком на:

```ts
import { type DynamicModule, Module } from '@nestjs/common';
import { APP_FILTER } from '@nestjs/core';
import type { DestinationStream } from 'pino';
import { AuthModule } from './auth/auth.module.js';
import { CatalogModule } from './catalog/catalog.module.js';
import { ChannelsWebModule } from './channels/channels-web.module.js';
import type { AppConfig } from './config/config.js';
import { ConfigModule } from './config/config.module.js';
import { ConversationsModule } from './conversations/conversations.module.js';
import { DatabaseModule } from './db/database.module.js';
import { ErrorLogModule } from './error-log/error-log.module.js';
import { HealthController } from './health/health.controller.js';
import { ReadinessService } from './health/readiness.service.js';
import { AllExceptionsFilter } from './http/all-exceptions.filter.js';
import { loggerModule } from './logging/logger.js';
import { ManagersModule } from './managers/managers.module.js';
import { QueueModule } from './queue/queue.module.js';
import { SearchModule } from './search/search.module.js';
import { SettingsAdminModule } from './settings/settings-admin.module.js';
import { SettingsModule } from './settings/settings.module.js';
import { SuppliersAdminModule } from './suppliers/suppliers-admin.module.js';
import { SuppliersModule } from './suppliers/suppliers.module.js';

export interface WebModuleOptions {
  /** Where log lines are written. Omit for stdout; integration tests pass an in-memory stream. */
  logDestination?: DestinationStream;
}

/** Root module of the web role: the HTTP API. */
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
      ],
      controllers: [HealthController],
      providers: [ReadinessService, { provide: APP_FILTER, useClass: AllExceptionsFilter }],
    };
  }
}
```

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `pnpm test`

Expected: PASS. `Test Files  125 passed (125)` и `Tests  1781 passed (1781)`. Очереди создаёт шаг миграции тестового прогона (`ensureQueuesAt` в `global-setup.ts`) по новому реестру.

- [ ] **Step 5: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Test Files  125 passed (125)` и `Tests  1781 passed (1781)`.

- [ ] **Step 6: Коммит**

```bash
git add apps/api/src apps/api/test
git commit -m "feat(channels): the webhook route — signature over the raw body, the allow-list before any write" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Run: `git status --short`

Expected: пустой вывод.

### Task 5: Шлюз канала и `webhook.process`

Интерфейс шлюза, чтение сохранённого события в слой данных и тестовый канал интеграционных тестов.

**Files:**
- Create: `apps/api/src/channels/channel-gateway.ts`, `apps/api/src/channels/channel-event-processor.ts`
- Modify: `apps/api/src/conversations/data-error.ts` (весь файл: `describeError` экспортируется)
- Create: `apps/api/test/support/test-channel.ts`
- Test: `apps/api/test/channel-event-processor.int-spec.ts`

**Interfaces:**
- Consumes (Task 4): `mediaFetchQueue`; (Task 2): `canonicalMessageId` (тестовый канал); (часть 1): `ConversationsStore.recordInbound` / `recordFromPhone`, `MessageChanges.recordEdit` / `recordRevoke` / `recordStatus`, `InboundMessage`, `PhoneMessage`, `MessageRef`, `DeliveryStatus`; (этап 2): `TerminalJobError`.
- Produces: `StoredChannelEvent`, `ChannelUpdate` (`inbound` | `from-phone` | `edit` | `revoke` | `status`), `OutgoingMessage`, `MediaDownload`, `ChannelEventShapeError`, `ChannelSendError(reason, retryable)`, `ChannelCallError(operation, error)`, `MediaUnavailableError`, `ChannelGateway`, `CHANNEL_GATEWAYS`; `ChannelEventProcessor.process(eventId)`; в тестах — `TestChannel`, `TestChannelEvent`.

- [ ] **Step 1: Написать падающие тесты**

Создайте `apps/api/test/support/test-channel.ts`:

```ts
import { randomBytes } from 'node:crypto';
import { Readable } from 'node:stream';
import {
  ChannelEventShapeError,
  type ChannelGateway,
  type ChannelUpdate,
  type MediaDownload,
  MediaUnavailableError,
  type OutgoingMessage,
  type StoredChannelEvent,
} from '../../src/channels/channel-gateway.js';
import { canonicalMessageId } from '../../src/channels/whatsapp/waha-ids.js';
import type { ContactIdentity } from '../../src/conversations/contact-allow-list.js';
import type { DeliveryStatus } from '../../src/conversations/message-changes.js';

/**
 * What an event of the test channel says (its payload, under `test`). Ids of messages go through
 * the canonical form of WhatsApp's ids, so a test can give them as WAHA does (`true_<chat>_<id>`).
 */
export type TestChannelEvent =
  | {
      kind: 'message';
      /** `customer` — the customer wrote it; `phone` — a manager, from the phone. */
      from: 'customer' | 'phone';
      phone?: string;
      lid?: string;
      id: string;
      text: string | null;
      at: string;
      name?: string;
      files?: { mimeType: string }[];
    }
  | { kind: 'edit'; id: string; text: string; at: string }
  | { kind: 'revoke'; id: string; at: string }
  | { kind: 'status'; id: string; status: DeliveryStatus; error?: string }
  | { kind: 'nothing' };

/**
 * The channel of the integration tests (stage 3, part 2): a ChannelGateway for `whatsapp` that
 * reads TestChannelEvent payloads, records what it sends, and serves the files a test gives it.
 * No network: WAHA's own gateway comes in part 3.
 */
export class TestChannel implements ChannelGateway {
  readonly channel = 'whatsapp' as const;
  /** Every message it was asked to send and took, in order. */
  readonly sent: OutgoingMessage[] = [];
  /** Every attempt, taken or not. */
  readonly attempts: OutgoingMessage[] = [];
  /** Failures the next attempts meet, one each, before any is taken. */
  readonly failures: Error[] = [];
  /** The ids `newMessageId` gives next, before random ones. */
  readonly nextIds: string[] = [];
  /** How many ids it gave. */
  idsGiven = 0;
  /** Files by `<event id>:<position>`. */
  readonly files = new Map<string, Buffer>();
  /** Runs inside `send`, before the message is taken: a test holds a send there. */
  beforeSend: (message: OutgoingMessage) => Promise<void> = () => Promise.resolve();

  interpret(event: StoredChannelEvent): readonly ChannelUpdate[] {
    const test = event.payload['test'] as TestChannelEvent | undefined;
    const canonical = (id: string) => {
      const found = canonicalMessageId(id);
      if (found === undefined) throw new ChannelEventShapeError(event.id);
      return found;
    };
    switch (test?.kind) {
      case 'message': {
        const identities: ContactIdentity[] = [
          ...(test.phone === undefined ? [] : [{ kind: 'phone' as const, externalId: test.phone }]),
          ...(test.lid === undefined ? [] : [{ kind: 'lid' as const, externalId: test.lid }]),
        ];
        const message = {
          channel: this.channel,
          identities,
          externalId: canonical(test.id),
          type: test.files === undefined ? ('text' as const) : ('image' as const),
          text: test.text,
          occurredAt: new Date(test.at),
          attachments: test.files?.map((file) => ({ mimeType: file.mimeType })),
        };
        return test.from === 'customer'
          ? [{ kind: 'inbound', message: { ...message, name: test.name } }]
          : [{ kind: 'from-phone', message }];
      }
      case 'edit':
        return [
          {
            kind: 'edit',
            ref: { channel: this.channel, externalId: canonical(test.id) },
            text: test.text,
            editedAt: new Date(test.at),
          },
        ];
      case 'revoke':
        return [
          {
            kind: 'revoke',
            ref: { channel: this.channel, externalId: canonical(test.id) },
            revokedAt: new Date(test.at),
          },
        ];
      case 'status':
        return [
          {
            kind: 'status',
            ref: { channel: this.channel, externalId: canonical(test.id) },
            status: test.status,
            ...(test.error === undefined ? {} : { error: test.error }),
          },
        ];
      case 'nothing':
        return [];
      default:
        throw new ChannelEventShapeError(event.id);
    }
  }

  newMessageId(): Promise<string> {
    this.idsGiven += 1;
    return Promise.resolve(
      this.nextIds.shift() ?? `3EB0${randomBytes(8).toString('hex').toUpperCase()}`,
    );
  }

  async send(message: OutgoingMessage): Promise<void> {
    this.attempts.push(message);
    await this.beforeSend(message);
    const failure = this.failures.shift();
    if (failure !== undefined) throw failure;
    this.sent.push(message);
  }

  fetchMedia(event: StoredChannelEvent, position: number): Promise<MediaDownload> {
    const file = this.files.get(`${event.id}:${position}`);
    if (file === undefined) {
      return Promise.reject(new MediaUnavailableError('the channel no longer has the file'));
    }
    return Promise.resolve({
      stream: Readable.from([file]),
      mimeType: 'image/jpeg',
      size: file.length,
    });
  }
}
```

Создайте `apps/api/test/channel-event-processor.int-spec.ts`:

```ts
import { randomUUID } from 'node:crypto';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { and, eq, inArray, like, sql } from 'drizzle-orm';
import type { PinoLogger } from 'nestjs-pino';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { ChannelEventProcessor } from '../src/channels/channel-event-processor.js';
import { ConversationsStore } from '../src/conversations/conversations-store.js';
import { MessageChanges } from '../src/conversations/message-changes.js';
import type { Db } from '../src/db/client.js';
import { DATABASE } from '../src/db/database.module.js';
import {
  attachments,
  channelEvents,
  conversations,
  customerIdentities,
  customers,
  messages,
  settings,
} from '../src/db/schema.js';
import { QueueService } from '../src/queue/queue.module.js';
import { TerminalJobError } from '../src/queue/terminal-job-error.js';
import { createTestApp } from './support/create-test-app.js';
import { TestChannel, type TestChannelEvent } from './support/test-channel.js';

/** Numbers of this file: tests of other files never list them. */
const numberOf = () => `9967${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`;
const lidOf = () => String(Math.floor(Math.random() * 1e15)).padStart(15, '1');
const idOf = () => `3EB0${randomUUID().replaceAll('-', '').slice(0, 16).toUpperCase()}`;
const LISTED = numberOf();
const SECOND = numberOf();
const OTHER = numberOf();
const TEXT = 'Хочу тур в Анталью на двоих';
const SOURCE_PREFIX = 'test-processor-';

describe('reading channel events (webhook.process)', () => {
  let app: NestFastifyApplication;
  let db: Db;
  let processor: ChannelEventProcessor;
  const lines: { fields: Record<string, unknown>; message: string }[] = [];

  const storeEvent = async (test: TestChannelEvent) => {
    const [row] = await db
      .insert(channelEvents)
      .values({
        channel: 'whatsapp',
        sourceId: `${SOURCE_PREFIX}${randomUUID()}`,
        event: 'test',
        payload: { test },
      })
      .returning({ id: channelEvents.id });
    return row!.id;
  };
  const customerMessage = (
    phone: string,
    overrides: Partial<Extract<TestChannelEvent, { kind: 'message' }>> = {},
  ): TestChannelEvent => ({
    kind: 'message',
    from: 'customer',
    phone,
    id: `false_${phone}@c.us_${idOf()}`,
    text: TEXT,
    at: '2026-10-09T08:00:00Z',
    ...overrides,
  });
  const messagesOf = (externalId: string) =>
    db.select().from(messages).where(eq(messages.externalId, externalId));
  const mediaJobs = async (eventId: string) =>
    (
      await db.execute<{ data: unknown; singleton_key: string }>(
        sql`SELECT data, singleton_key FROM pgboss.job WHERE name = 'media.fetch' AND data ->> 'eventId' = ${eventId}`,
      )
    ).rows;
  const processedAt = async (eventId: string) =>
    (
      await db
        .select({ processedAt: channelEvents.processedAt })
        .from(channelEvents)
        .where(eq(channelEvents.id, eventId))
    )[0]?.processedAt;

  beforeAll(async () => {
    app = await createTestApp();
    db = app.get<Db>(DATABASE);
    // Stored before the application reads its settings for the first time.
    await db
      .insert(settings)
      .values({ key: 'whatsapp.allowedNumbers', value: [LISTED, SECOND] })
      .onConflictDoUpdate({ target: settings.key, set: { value: [LISTED, SECOND] } });
    const logger = {
      info: (fields: Record<string, unknown>, message: string) => lines.push({ fields, message }),
      warn: (fields: Record<string, unknown>, message: string) => lines.push({ fields, message }),
    } as unknown as PinoLogger;
    processor = new ChannelEventProcessor(
      db,
      [new TestChannel()],
      app.get(ConversationsStore),
      app.get(MessageChanges),
      app.get(QueueService),
      logger,
    );
  });

  afterEach(async () => {
    const created = (
      await db
        .select({ customerId: customerIdentities.customerId })
        .from(customerIdentities)
        .where(inArray(customerIdentities.externalId, [LISTED, SECOND, OTHER]))
    ).map((row) => row.customerId);
    if (created.length > 0) {
      await db.delete(conversations).where(inArray(conversations.customerId, created));
      await db.delete(customers).where(inArray(customers.id, created));
    }
    const events = (
      await db
        .select({ id: channelEvents.id })
        .from(channelEvents)
        .where(like(channelEvents.sourceId, `${SOURCE_PREFIX}%`))
    ).map((row) => row.id);
    if (events.length > 0) {
      await db.execute(
        sql`DELETE FROM pgboss.job WHERE name = 'media.fetch' AND data ->> 'eventId' IN ${events}`,
      );
      await db.delete(channelEvents).where(inArray(channelEvents.id, events));
    }
  });

  afterAll(async () => {
    await db.delete(settings).where(eq(settings.key, 'whatsapp.allowedNumbers'));
    await app.close();
  });

  it('stores the message of an event, asks for its file and marks the event processed', async () => {
    const id = idOf();
    const eventId = await storeEvent(
      customerMessage(LISTED, {
        id: `false_${LISTED}@c.us_${id}`,
        files: [{ mimeType: 'image/jpeg' }],
        name: 'Айгуль',
      }),
    );

    await processor.process(eventId);

    const [message] = await messagesOf(id);
    expect(message).toMatchObject({
      direction: 'in',
      author: 'customer',
      text: TEXT,
      type: 'image',
    });
    const [file] = await db
      .select()
      .from(attachments)
      .where(eq(attachments.messageId, message!.id));
    expect(file).toMatchObject({ position: 0, status: 'pending', mimeType: 'image/jpeg' });
    expect(await mediaJobs(eventId)).toEqual([
      { data: { attachmentId: file!.id, eventId }, singleton_key: file!.id },
    ]);
    expect(await processedAt(eventId)).toBeInstanceOf(Date);
    expect(lines.at(-1)).toEqual({
      message: 'channel event applied',
      fields: { eventId, update: 'inbound', outcome: 'created' },
    });
  });

  it('applies an event read twice once: one message, one job for its file', async () => {
    const eventId = await storeEvent(
      customerMessage(LISTED, { files: [{ mimeType: 'image/png' }] }),
    );

    await processor.process(eventId);
    // A retry before the event was marked processed: it reads the event again.
    await db.update(channelEvents).set({ processedAt: null }).where(eq(channelEvents.id, eventId));
    await processor.process(eventId);
    await processor.process(eventId);

    expect(lines.at(-1)!.fields).toEqual({ eventId, update: 'inbound', outcome: 'duplicate' });
    expect(await mediaJobs(eventId)).toHaveLength(1);
  });

  it('makes one message of two events of one message read at once, by number and by LID', async () => {
    const id = idOf();
    const lid = lidOf();
    const byNumber = await storeEvent(
      customerMessage(LISTED, { id: `false_${LISTED}@c.us_${id}` }),
    );
    const byLid = await storeEvent(customerMessage(LISTED, { id: `false_${lid}@lid_${id}`, lid }));

    await Promise.all([processor.process(byNumber), processor.process(byLid)]);

    expect(await messagesOf(id)).toHaveLength(1);
    const outcomes = lines
      .filter((line) => [byNumber, byLid].includes(line.fields['eventId'] as string))
      .map((line) => line.fields['outcome'])
      .sort();
    expect(outcomes).toEqual(['created', 'duplicate']);
  });

  it('keeps the newest text when two edits of a message are read at once', async () => {
    const id = idOf();
    await processor.process(
      await storeEvent(customerMessage(LISTED, { id: `false_${LISTED}@c.us_${id}` })),
    );
    const older = await storeEvent({
      kind: 'edit',
      id,
      text: 'на двоих, в июле',
      at: '2026-10-09T08:01:00Z',
    });
    const newer = await storeEvent({
      kind: 'edit',
      id,
      text: 'на троих, в июле',
      at: '2026-10-09T08:02:00Z',
    });
    const again = await storeEvent({
      kind: 'edit',
      id,
      text: 'на троих, в июле',
      at: '2026-10-09T08:02:00Z',
    });

    await Promise.all([
      processor.process(newer),
      processor.process(older),
      processor.process(again),
    ]);

    const [message] = await messagesOf(id);
    expect(message).toMatchObject({
      text: 'на троих, в июле',
      editedAt: new Date('2026-10-09T08:02:00Z'),
    });
    expect(message!.editHistory.map((version) => version.text)).toContain(TEXT);
    expect(message!.editHistory.filter((version) => version.text === 'на троих, в июле')).toEqual(
      [],
    );
  });

  it('hands the conversation to the manager when a manager writes from the phone', async () => {
    await processor.process(await storeEvent(customerMessage(SECOND)));
    const id = idOf();

    await processor.process(
      await storeEvent({
        kind: 'message',
        from: 'phone',
        phone: SECOND,
        id: `true_${SECOND}@c.us_${id}`,
        text: 'Добрый день, подберу варианты',
        at: '2026-10-09T08:05:00Z',
      }),
    );

    const [message] = await messagesOf(id);
    expect(message).toMatchObject({ direction: 'out', author: 'manager', status: 'sent' });
    const [conversation] = await db
      .select({ mode: conversations.mode })
      .from(conversations)
      .where(eq(conversations.id, message!.conversationId));
    expect(conversation).toEqual({ mode: 'human' });
  });

  it('changes nothing for an edit, a deletion or a receipt of a message not stored, and marks it read', async () => {
    const id = idOf();
    const events = [
      await storeEvent({ kind: 'edit', id, text: 'x', at: '2026-10-09T08:01:00Z' }),
      await storeEvent({ kind: 'revoke', id, at: '2026-10-09T08:01:00Z' }),
      await storeEvent({ kind: 'status', id, status: 'read' }),
    ];

    for (const eventId of events) await processor.process(eventId);

    for (const eventId of events) expect(await processedAt(eventId)).toBeInstanceOf(Date);
    expect(
      lines
        .filter((line) => events.includes(line.fields['eventId'] as string))
        .map((line) => line.fields['outcome']),
    ).toEqual(['missing', 'missing', 'missing']);
    expect(await messagesOf(id)).toEqual([]);
  });

  it('writes nothing for a contact the allow-list does not have, whatever came in', async () => {
    const event = customerMessage(OTHER, { files: [{ mimeType: 'image/jpeg' }] });
    const eventId = await storeEvent(event);

    await processor.process(eventId);

    expect(lines.at(-1)!.fields).toEqual({ eventId, update: 'inbound', outcome: 'refused' });
    expect(
      await db.select().from(customerIdentities).where(eq(customerIdentities.externalId, OTHER)),
    ).toEqual([]);
    expect(await mediaJobs(eventId)).toEqual([]);
  });

  it('sends an event of a form its gateway does not read to «Ошибки» at once, named by our id', async () => {
    const eventId = await storeEvent({ kind: 'surprise', phone: LISTED, text: TEXT } as never);

    const failure = await processor.process(eventId).catch((error: unknown) => error);

    expect(failure).toBeInstanceOf(TerminalJobError);
    expect((failure as Error).message).toBe(
      `the channel event ${eventId} has a form its gateway does not read`,
    );
    expect(await processedAt(eventId)).toBeNull();
  });

  it('skips an event that is no longer stored', async () => {
    const eventId = randomUUID();

    await processor.process(eventId);

    expect(lines.at(-1)).toEqual({
      message: 'channel event skipped: not stored',
      fields: { eventId },
    });
  });

  it('writes no number and no text to the log', async () => {
    await processor.process(await storeEvent(customerMessage(LISTED)));

    const written = JSON.stringify(lines);
    for (const secret of [LISTED, SECOND, OTHER, TEXT]) expect(written).not.toContain(secret);
    expect(
      (
        await db
          .select({ id: channelEvents.id })
          .from(channelEvents)
          .where(and(like(channelEvents.sourceId, `${SOURCE_PREFIX}%`), sql`processed_at is null`))
      ).length,
    ).toBe(0);
  });
});
```

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `pnpm test`

Expected: FAIL. `Test Files  1 failed | 125 passed (126)` и `Tests  1781 passed (1781)`: `channel-event-processor.int-spec.ts` не загружается — `Cannot find module '../src/channels/channel-event-processor.js'`.

- [ ] **Step 3: Написать реализацию**

Замените содержимое `apps/api/src/conversations/data-error.ts` целиком на:

```ts
import { findPgError } from '../db/errors.js';

/**
 * A write of the conversations layer the database refused. Its message names the operation, the
 * PostgreSQL code and the constraint only: Drizzle's own error repeats the statement with its
 * parameters (the customer's number, name and text), and a job's error message is stored by pg-boss
 * and shown in «Ошибки» (stage 2, part 6).
 */
export class ConversationsDataError extends Error {
  override readonly name = 'ConversationsDataError';

  constructor(
    operation: string,
    readonly code: string | undefined,
    readonly constraint: string | undefined,
    /** Without a PostgreSQL error: the error's name and Node code (`ECONNRESET`), never its text. */
    readonly failure?: string,
  ) {
    super(
      failure === undefined
        ? `could not ${operation}: database error ${code ?? 'unknown'}${constraint === undefined ? '' : ` (${constraint})`}`
        : `could not ${operation}: ${failure}`,
    );
  }
}

/**
 * The name of an error and the Node `code` found on it or its causes (Drizzle wraps driver
 * errors): `TypeError`, `DrizzleQueryError ECONNRESET`. No message, no data.
 */
export function describeError(error: unknown): string {
  if (!(error instanceof Error)) return 'unknown error';
  const name = /^[A-Za-z0-9_]{1,60}$/.test(error.name) ? error.name : 'Error';
  let current: unknown = error;
  for (let depth = 0; depth < 5 && current instanceof Error; depth += 1) {
    const code = (current as { code?: unknown }).code;
    if (typeof code === 'string' && /^[A-Z0-9_]{1,60}$/.test(code)) return `${name} ${code}`;
    current = current.cause;
  }
  return name;
}

/** Runs `work`; any error it throws comes out as a ConversationsDataError, without the data. */
export async function withoutCustomerData<T>(
  operation: string,
  work: () => Promise<T>,
): Promise<T> {
  try {
    return await work();
  } catch (error) {
    const pgError = findPgError(error);
    if (pgError === undefined) {
      throw new ConversationsDataError(operation, undefined, undefined, describeError(error));
    }
    throw new ConversationsDataError(operation, pgError.code, pgError.constraint);
  }
}
```

Создайте `apps/api/src/channels/channel-gateway.ts`:

```ts
import type { Readable } from 'node:stream';
import type { ContactIdentity } from '../conversations/contact-allow-list.js';
import type { InboundMessage, PhoneMessage } from '../conversations/conversations-store.js';
import { describeError } from '../conversations/data-error.js';
import type { DeliveryStatus, MessageRef } from '../conversations/message-changes.js';
import type { Channel } from '../db/schema.js';

/** A stored channel event (`channel_events`), as its gateway reads it. */
export interface StoredChannelEvent {
  /** Our id of the event: the only one an error may name. */
  id: string;
  /** The channel's kind of event (WAHA: `message.any`, …). */
  event: string;
  /** The event as it was stored. */
  payload: Record<string, unknown>;
}

/**
 * What an event means for the conversations, in the words of the conversations layer: a message
 * of the customer, a message a manager wrote from the phone, an edit, a deletion, a status of an
 * outgoing message. Every id of a message is in its canonical form (`messages.external_id`).
 */
export type ChannelUpdate =
  | { kind: 'inbound'; message: InboundMessage }
  | { kind: 'from-phone'; message: PhoneMessage }
  | { kind: 'edit'; ref: MessageRef; text: string; editedAt: Date }
  | { kind: 'revoke'; ref: MessageRef; revokedAt: Date }
  | { kind: 'status'; ref: MessageRef; status: DeliveryStatus; error?: string };

/** An outgoing message as its gateway sends it. */
export interface OutgoingMessage {
  /** Our id of the message: the only one an error may name. */
  messageId: string;
  /**
   * The channel's id of the message, given before the first attempt (`newMessageId`) and stored
   * then: every attempt sends the same one, and the channel's echo of it is a repeat, not a new
   * message from the phone.
   */
  externalId: string;
  /** How the channel names the customer; the gateway picks the one it sends to. */
  identities: readonly ContactIdentity[];
  text: string;
}

/** The file of an attachment, as the channel gives it. */
export interface MediaDownload {
  /** The bytes as they come; the caller reads them once. */
  stream: Readable;
  mimeType?: string;
  /** Bytes, when the channel says. */
  size?: number;
}

/**
 * The event does not have a form the gateway knows (a field changed, a kind of message it does not
 * read). Nothing of it is applied; the job goes to «Ошибки» at once, named by our id of the event.
 */
export class ChannelEventShapeError extends Error {
  override readonly name = 'ChannelEventShapeError';

  constructor(eventId: string) {
    super(`the channel event ${eventId} has a form its gateway does not read`);
  }
}

/**
 * The channel did not take an outgoing message. `retryable`: another attempt may succeed (the
 * gateway is down, a timeout); otherwise the channel refused it for good. The reason is a sentence
 * about the channel — never the customer's number or the text: it is stored with the message and
 * shown in «Ошибки».
 */
export class ChannelSendError extends Error {
  override readonly name = 'ChannelSendError';

  constructor(
    reason: string,
    readonly retryable: boolean,
  ) {
    super(reason);
  }
}

/**
 * A call to a channel failed in a way its gateway did not describe (a socket error, a timeout, a
 * library's error). Its message is the operation and the error's name and Node code only: a
 * library's text may repeat the address or the body of the call, which name the chat. The
 * pipeline wraps every such error at the gateway's boundary, so no adapter has to remember to.
 */
export class ChannelCallError extends Error {
  override readonly name = 'ChannelCallError';

  constructor(operation: string, error: unknown) {
    super(`could not ${operation}: ${describeError(error)}`);
  }
}

/**
 * The channel no longer has the file of an attachment, or never fetched it: no retry brings it
 * back. The reason, as for ChannelSendError, says nothing of the customer.
 */
export class MediaUnavailableError extends Error {
  override readonly name = 'MediaUnavailableError';
}

/**
 * A channel as the worker uses it (spec, section 8: «приём входящего, отправка, статусы, медиа»):
 * what its stored events mean, sending, the files of messages. The webhook itself is its
 * ChannelIntake, in the web role. WhatsApp's gateway is WAHA's (part 3); tests use a channel of
 * their own (test/support/test-channel.ts).
 *
 * An error of `interpret`, `newMessageId`, `send` or `fetchMedia` holds no number, chat, text or
 * address of the channel: the pipeline passes on only ChannelEventShapeError, ChannelSendError and
 * MediaUnavailableError as they are (their texts are the gateway's own sentences) and wraps any
 * other in ChannelCallError.
 */
export interface ChannelGateway {
  readonly channel: Channel;
  /**
   * What the event means; none for an event that changes nothing. Reads the payload only — no
   * call outside the process. Throws ChannelEventShapeError for a form it does not read.
   */
  interpret(event: StoredChannelEvent): readonly ChannelUpdate[];
  /** A new id for an outgoing message, in the canonical form `messages.external_id` stores. */
  newMessageId(signal: AbortSignal): Promise<string>;
  /** Sends the message once; throws ChannelSendError when the channel did not take it. */
  send(message: OutgoingMessage, signal: AbortSignal): Promise<void>;
  /**
   * The file of the attachment at `position` of the message the event brought. Throws
   * MediaUnavailableError when the channel does not have it.
   */
  fetchMedia(
    event: StoredChannelEvent,
    position: number,
    signal: AbortSignal,
  ): Promise<MediaDownload>;
}

/** The gateways of the channels the worker runs. */
export const CHANNEL_GATEWAYS = Symbol('CHANNEL_GATEWAYS');
```

Создайте `apps/api/src/channels/channel-event-processor.ts`:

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
import {
  CHANNEL_GATEWAYS,
  ChannelEventShapeError,
  type ChannelGateway,
  type ChannelUpdate,
} from './channel-gateway.js';

/**
 * `webhook.process` (spec, section 10): reads one stored channel event into the conversations.
 * The channel's gateway says what the event means; the conversations layer writes it — once, for
 * a contact the allow-list has (its own check, the second line after the intake's). A message with
 * files gets a `media.fetch` job per file. The event is marked processed at the end; until then a
 * retry applies it again, which changes nothing that was applied (every write is idempotent).
 *
 * A change of a message that is not stored (an edit or a receipt that overtook its message, or of
 * a message never admitted) changes nothing and is not retried: the outcome is logged. An event of
 * a form the gateway does not read goes to «Ошибки» at once, named by our id. The log names our id
 * of the event, the kind of update and its outcome — nothing of the content.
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
    @InjectPinoLogger(ChannelEventProcessor.name) private readonly logger: PinoLogger,
  ) {
    this.#gateways = new Map(gateways.map((gateway) => [gateway.channel, gateway]));
  }

  async process(eventId: string): Promise<void> {
    const [event] = await this.db
      .select({
        id: channelEvents.id,
        channel: channelEvents.channel,
        event: channelEvents.event,
        payload: channelEvents.payload,
        processedAt: channelEvents.processedAt,
      })
      .from(channelEvents)
      .where(eq(channelEvents.id, eventId));
    if (event === undefined) {
      // Removed by the cleanup (30 days) while its job waited: nothing left to read.
      this.logger.warn({ eventId }, 'channel event skipped: not stored');
      return;
    }
    if (event.processedAt !== null) return;
    const gateway = this.#gateways.get(event.channel);
    if (gateway === undefined) {
      throw new TerminalJobError(new Error(`the channel ${event.channel} has no gateway`));
    }
    let updates: readonly ChannelUpdate[];
    try {
      updates = gateway.interpret({ id: event.id, event: event.event, payload: event.payload });
    } catch (error) {
      // Any other error of the gateway may repeat the event (the chat, the text): only our id stays.
      throw new TerminalJobError(
        error instanceof ChannelEventShapeError ? error : new ChannelEventShapeError(event.id),
      );
    }
    for (const update of updates) {
      const outcome = await this.#apply(event.id, update);
      this.logger.info({ eventId, update: update.kind, outcome }, 'channel event applied');
    }
    await this.db
      .update(channelEvents)
      .set({ processedAt: sql`now()` })
      .where(and(eq(channelEvents.id, eventId), isNull(channelEvents.processedAt)));
  }

  async #apply(eventId: string, update: ChannelUpdate): Promise<string> {
    switch (update.kind) {
      case 'inbound':
      case 'from-phone': {
        const result =
          update.kind === 'inbound'
            ? await this.store.recordInbound(update.message)
            : await this.store.recordFromPhone(update.message);
        if (result.outcome !== 'refused') await this.#fetchFiles(result.messageId, eventId);
        return result.outcome;
      }
      case 'edit':
        return this.changes.recordEdit(update.ref, update.text, update.editedAt);
      case 'revoke':
        return this.changes.recordRevoke(update.ref, update.revokedAt);
      case 'status':
        return this.changes.recordStatus(update.ref, update.status, update.error);
    }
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

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `pnpm test`

Expected: PASS. `Test Files  126 passed (126)` и `Tests  1791 passed (1791)`.

- [ ] **Step 5: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Test Files  126 passed (126)` и `Tests  1791 passed (1791)`.

- [ ] **Step 6: Коммит**

```bash
git add apps/api/src apps/api/test
git commit -m "feat(channels): webhook.process reads a stored event into the conversations, once" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Run: `git status --short`

Expected: пустой вывод.

### Task 6: Хранилище файлов и `media.fetch`

Файл вложения — из канала сразу в хранилище, потоком, с пределом и таймаутом.

**Files:**
- Create: `apps/api/src/files/file-storage.ts`, `apps/api/src/files/local-file-storage.ts`, `apps/api/src/channels/media-fetcher.ts`
- Test: `apps/api/src/files/local-file-storage.spec.ts`, `apps/api/test/media-fetcher.int-spec.ts`

**Interfaces:**
- Consumes (Task 5): `ChannelGateway.fetchMedia`, `MediaUnavailableError`, `CHANNEL_GATEWAYS`, `TestChannel`; (Task 4): `MediaFetchJob`; (часть 1): `attachments`, `ContactAllowList`, `MESSAGE_ERROR_MAX_LENGTH`.
- Produces: `FileStorage`, `FILE_STORAGE`, `FileTooLargeError`, `LocalFileStorage(root)`; `MediaFetcher.fetch(job, lastAttempt)`, `MEDIA_MAX_BYTES` (25 МиБ), `MEDIA_FETCH_TIMEOUT_MS` (15 с).

- [ ] **Step 1: Написать падающие тесты**

Создайте `apps/api/src/files/local-file-storage.spec.ts`:

```ts
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { buffer } from 'node:stream/consumers';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { FileTooLargeError } from './file-storage.js';
import { LocalFileStorage } from './local-file-storage.js';

const chunks = (...parts: string[]) => Readable.from(parts.map((part) => Buffer.from(part)));

describe('files in a directory of the server', () => {
  let root: string;
  let storage: LocalFileStorage;
  const options = () => ({ maxBytes: 10, signal: new AbortController().signal });

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), 'amin-files-'));
    storage = new LocalFileStorage(root);
  });

  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it('writes a file under its key, reads it back and removes it', async () => {
    expect(await storage.put('whatsapp/2026/10/abc-1', chunks('hello', ' you'), options())).toEqual(
      {
        size: 9,
      },
    );

    expect(await readFile(join(root, 'whatsapp/2026/10/abc-1'), 'utf8')).toBe('hello you');
    expect((await buffer(storage.read('whatsapp/2026/10/abc-1'))).toString()).toBe('hello you');
    await storage.remove('whatsapp/2026/10/abc-1');
    await storage.remove('whatsapp/2026/10/abc-1');
    expect(await readdir(join(root, 'whatsapp/2026/10'))).toEqual([]);
  });

  it('replaces a file written under the same key', async () => {
    await storage.put('a/b', chunks('first'), options());
    await storage.put('a/b', chunks('second'), options());

    expect(await readFile(join(root, 'a/b'), 'utf8')).toBe('second');
    expect(await readdir(join(root, 'a'))).toEqual(['b']);
  });

  it('keeps nothing of a file over the limit', async () => {
    const failure = await storage
      .put('a/big', chunks('12345', '67890', '1'), options())
      .catch((error: unknown) => error);

    expect(failure).toBeInstanceOf(FileTooLargeError);
    expect((failure as Error).message).toBe('the file is larger than 10 bytes');
    expect(await readdir(join(root, 'a'))).toEqual([]);
  });

  it('keeps nothing of a write that was aborted', async () => {
    const controller = new AbortController();
    async function* slow(): AsyncIterable<Uint8Array> {
      yield Buffer.from('12');
      controller.abort();
      await new Promise((resolve) => setTimeout(resolve, 10));
      yield Buffer.from('34');
    }

    await expect(
      storage.put('a/slow', slow(), { maxBytes: 10, signal: controller.signal }),
    ).rejects.toThrow();
    expect(await readdir(join(root, 'a'))).toEqual([]);
  });

  it.each(['../escape', '/absolute', 'a//b', 'A/b', 'a/b.txt', 'a/../b', '', 'a/'])(
    'refuses the key %j',
    async (key) => {
      await expect(storage.put(key, chunks('x'), options())).rejects.toThrow(
        'a file key must be lower-case letters, digits, - and /',
      );
      expect(() => storage.read(key)).toThrow();
    },
  );
});
```

Создайте `apps/api/test/media-fetcher.int-spec.ts`:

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

  it('fails the attachment for good when the channel no longer has the file', async () => {
    const phone = numberOf();
    const job = await photoMessage(phone);

    await fetcher([phone]).fetch(job, false);

    expect(await attachmentOf(job.attachmentId)).toMatchObject({
      status: 'failed',
      error: 'the channel no longer has the file',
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
      error: `the file is larger than ${MEDIA_MAX_BYTES} bytes`,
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

Run: `pnpm test`

Expected: FAIL. `Test Files  2 failed | 126 passed (128)` и `Tests  1791 passed (1791)`: `local-file-storage.spec.ts` и `media-fetcher.int-spec.ts` не загружаются — `Cannot find module './file-storage.js'` и `Cannot find module '../src/channels/media-fetcher.js'`.

- [ ] **Step 3: Написать реализацию**

Создайте `apps/api/src/files/file-storage.ts`:

```ts
import type { Readable } from 'node:stream';

/**
 * Where the files of messages are kept (spec, section 2: an S3-compatible storage; until the owner
 * has one, a directory on the server — stage 3 plan, section 6). A key names a file and says
 * nothing of its content or its customer (`whatsapp/2026/10/<attachment id>`).
 */
export interface FileStorage {
  /**
   * Writes the bytes under `key`, replacing a file there, and gives their size. More than
   * `maxBytes` is refused (FileTooLargeError) and nothing is kept; an aborted `signal` stops the
   * write and keeps nothing either.
   */
  put(
    key: string,
    source: AsyncIterable<Uint8Array>,
    options: { maxBytes: number; signal: AbortSignal },
  ): Promise<{ size: number }>;
  /** The bytes of the file under `key`. */
  read(key: string): Readable;
  /** Removes the file under `key`; nothing when there is none. */
  remove(key: string): Promise<void>;
}

/** The file storage of the process; null when none is configured (`MEDIA_DIR` unset). */
export const FILE_STORAGE = Symbol('FILE_STORAGE');

/** A file over the limit of a put: nothing of it was kept. */
export class FileTooLargeError extends Error {
  override readonly name = 'FileTooLargeError';

  constructor(readonly maxBytes: number) {
    super(`the file is larger than ${maxBytes} bytes`);
  }
}
```

Создайте `apps/api/src/files/local-file-storage.ts`:

```ts
import { randomBytes } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { mkdir, rename, rm } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import type { Readable } from 'node:stream';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { type FileStorage, FileTooLargeError } from './file-storage.js';

/** Lower-case letters, digits and dashes, in parts separated by single slashes. */
const KEY = /^[a-z0-9-]{1,100}(?:\/[a-z0-9-]{1,100}){0,5}$/;

/**
 * FileStorage in a directory of the server (`MEDIA_DIR`). A file is written next to its place under
 * a temporary name and renamed into it once complete, so a reader never sees half a file and two
 * writes of one key leave one whole file. Keys are checked: nothing outside the directory is ever
 * named.
 */
export class LocalFileStorage implements FileStorage {
  constructor(private readonly root: string) {}

  async put(
    key: string,
    source: AsyncIterable<Uint8Array>,
    options: { maxBytes: number; signal: AbortSignal },
  ): Promise<{ size: number }> {
    const path = this.#path(key);
    await mkdir(dirname(path), { recursive: true });
    const partial = `${path}.${randomBytes(6).toString('hex')}.part`;
    let size = 0;
    const limit = new Transform({
      transform(chunk: Buffer, _encoding, done) {
        size += chunk.length;
        if (size > options.maxBytes) done(new FileTooLargeError(options.maxBytes));
        else done(null, chunk);
      },
    });
    try {
      await pipeline(source, limit, createWriteStream(partial), { signal: options.signal });
      await rename(partial, path);
    } catch (error) {
      await rm(partial, { force: true });
      throw error;
    }
    return { size };
  }

  read(key: string): Readable {
    return createReadStream(this.#path(key));
  }

  async remove(key: string): Promise<void> {
    await rm(this.#path(key), { force: true });
  }

  #path(key: string): string {
    if (!KEY.test(key)) throw new Error('a file key must be lower-case letters, digits, - and /');
    return join(this.root, key);
  }
}
```

Создайте `apps/api/src/channels/media-fetcher.ts`:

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
    try {
      const signal = AbortSignal.timeout(this.timeoutMs);
      const download = await gateway.fetchMedia(event, file.position, signal);
      const { size } = await this.storage.put(key, download.stream, {
        maxBytes: MEDIA_MAX_BYTES,
        signal,
      });
      await this.db
        .update(attachments)
        .set({
          status: 'stored',
          storageKey: key,
          size,
          mimeType: sql`coalesce(${attachments.mimeType}, ${download.mimeType ?? null})`,
          error: null,
        })
        .where(and(eq(attachments.id, attachmentId), eq(attachments.status, 'pending')));
      this.logger.info({ attachmentId, size }, 'file stored');
    } catch (error) {
      if (error instanceof MediaUnavailableError || error instanceof FileTooLargeError) {
        await this.#fail(attachmentId, error.message);
        return;
      }
      if (lastAttempt) await this.#fail(attachmentId, 'the file could not be fetched');
      // The error of the channel's library may repeat the address of the file, which names the chat.
      throw new ChannelCallError('fetch the file', error);
    }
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

Run: `pnpm test`

Expected: PASS. `Test Files  128 passed (128)` и `Tests  1813 passed (1813)`.

- [ ] **Step 5: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Test Files  128 passed (128)` и `Tests  1813 passed (1813)`.

- [ ] **Step 6: Коммит**

```bash
git add apps/api/src apps/api/test
git commit -m "feat(channels): media.fetch copies the file of an attachment into the file storage" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Run: `git status --short`

Expected: пустой вывод.

### Task 7: Постановка ответа и темп

Ответ AI или менеджера — в очередь вместе с задачей; расчёт, когда следующее сообщение диалога может уйти.

**Files:**
- Create: `apps/api/src/channels/outgoing-messages.ts`, `apps/api/src/channels/send-pace.ts`
- Test: `apps/api/test/outgoing-messages.int-spec.ts`, `apps/api/test/send-pace.int-spec.ts`

**Interfaces:**
- Consumes (Task 4): `messageSendQueue`; (Task 1): индексы; (часть 1): `cancelQueuedAiReplies`, `ContactAllowList`, `withoutCustomerData`.
- Produces: `OutgoingReply`, `QueueOutcome`, `OutgoingMessages.queueReply(reply)`; `SendPace`, `SEND_PACE`, `nextSendAt(executor, conversationId, pace, now, random?)`.

- [ ] **Step 1: Написать падающие тесты**

Создайте `apps/api/test/outgoing-messages.int-spec.ts`:

```ts
import { randomUUID } from 'node:crypto';
import { eq, inArray, sql } from 'drizzle-orm';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, inject, it } from 'vitest';
import { OutgoingMessages } from '../src/channels/outgoing-messages.js';
import { loadConfig } from '../src/config/config.js';
import { ContactAllowList } from '../src/conversations/contact-allow-list.js';
import { ConversationModes } from '../src/conversations/conversation-modes.js';
import { ConversationsStore } from '../src/conversations/conversations-store.js';
import { createDb, createPool, type Db } from '../src/db/client.js';
import { conversations, customers, managers, messages } from '../src/db/schema.js';
import { createBoss } from '../src/queue/pg-boss.js';
import { QueueService } from '../src/queue/queue.module.js';
import { SettingsService } from '../src/settings/settings.service.js';

/** A number of this file: tests of other files never list it. */
const numberOf = () => `9967${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`;
const REPLY = 'Есть тур в Анталью на 7 ночей, 1 450 $';

describe('putting replies in the queue', () => {
  let pool: pg.Pool;
  let db: Db;
  let queue: QueueService;
  let managerId: string;
  const created = new Set<string>();

  const allowListOf = (numbers: string[]) =>
    new ContactAllowList(
      new SettingsService(
        { load: () => Promise.resolve([{ key: 'whatsapp.allowedNumbers', value: numbers }]) },
        { warn: () => undefined },
      ),
    );
  const outgoing = (numbers: string[]) => new OutgoingMessages(pool, allowListOf(numbers), queue);
  const modes = () => new ConversationModes(pool);

  /** A conversation the customer started, in `ai` mode. */
  const conversationWith = async (phone: string) => {
    const outcome = await new ConversationsStore(pool, allowListOf([phone])).recordInbound({
      channel: 'whatsapp',
      identities: [{ kind: 'phone', externalId: phone }],
      externalId: `test-outgoing-${randomUUID()}`,
      type: 'text',
      text: 'Здравствуйте',
      occurredAt: new Date('2026-10-09T08:00:00Z'),
    });
    if (outcome.outcome === 'refused') throw new Error('refused');
    created.add(outcome.customerId);
    return outcome.conversationId;
  };
  const aiReply = async (phone: string, conversationId: string) => {
    const outcome = await outgoing([phone]).queueReply({
      conversationId,
      author: 'ai',
      text: REPLY,
    });
    if (outcome.outcome !== 'queued') throw new Error(outcome.outcome);
    return outcome.messageId;
  };
  const messageOf = async (id: string) =>
    (await db.select().from(messages).where(eq(messages.id, id)))[0]!;
  const modeOf = async (id: string) =>
    (await db.select().from(conversations).where(eq(conversations.id, id)))[0]!.mode;
  const sendJobs = async (messageId: string) =>
    (
      await db.execute<{ data: unknown }>(
        sql`SELECT data FROM pgboss.job WHERE name = 'message.send' AND data ->> 'messageId' = ${messageId}`,
      )
    ).rows;

  beforeAll(async () => {
    pool = createPool(
      loadConfig({ DATABASE_URL: inject('databaseUrl') }),
      'amin-test',
      () => undefined,
    );
    db = createDb(pool);
    queue = new QueueService(createBoss({ pool, role: 'web' }));
    const [manager] = await db
      .insert(managers)
      .values({
        email: `outgoing-${randomUUID()}@example.test`,
        name: 'Менеджер',
        passwordHash: 'scrypt$placeholder',
        role: 'manager',
      })
      .returning({ id: managers.id });
    managerId = manager!.id;
  });

  afterEach(async () => {
    if (created.size > 0) {
      const ids = (
        await db
          .select({ id: messages.id })
          .from(messages)
          .innerJoin(conversations, eq(conversations.id, messages.conversationId))
          .where(inArray(conversations.customerId, [...created]))
      ).map((row) => row.id);
      if (ids.length > 0) {
        await db.execute(
          sql`DELETE FROM pgboss.job WHERE name = 'message.send' AND data ->> 'messageId' IN ${ids}`,
        );
      }
      await db.delete(conversations).where(inArray(conversations.customerId, [...created]));
      await db.delete(customers).where(inArray(customers.id, [...created]));
      created.clear();
    }
  });

  afterAll(async () => {
    await db.delete(managers).where(eq(managers.id, managerId));
    await pool.end();
  });

  it('queues a reply with its job, without the channel id yet', async () => {
    const phone = numberOf();
    const conversationId = await conversationWith(phone);

    const messageId = await aiReply(phone, conversationId);

    expect(await messageOf(messageId)).toMatchObject({
      direction: 'out',
      author: 'ai',
      status: 'queued',
      text: REPLY,
      externalId: null,
    });
    expect(await sendJobs(messageId)).toEqual([{ data: { messageId } }]);
  });

  it("queues nothing for a contact the allow-list does not have, a conversation that is not, or the AI in a manager's conversation", async () => {
    const phone = numberOf();
    const conversationId = await conversationWith(phone);
    await modes().takeOver(conversationId, managerId);

    expect(
      await outgoing([numberOf()]).queueReply({ conversationId, author: 'ai', text: REPLY }),
    ).toEqual({ outcome: 'refused' });
    expect(
      await outgoing([phone]).queueReply({
        conversationId: randomUUID(),
        author: 'ai',
        text: REPLY,
      }),
    ).toEqual({ outcome: 'missing' });
    expect(
      await outgoing([phone]).queueReply({ conversationId, author: 'ai', text: REPLY }),
    ).toEqual({ outcome: 'not-ai' });
    expect(
      await db.select().from(messages).where(eq(messages.conversationId, conversationId)),
    ).toHaveLength(1);
  });

  it("hands the conversation to the manager who replies, cancelling the AI's replies not sent yet", async () => {
    const phone = numberOf();
    const conversationId = await conversationWith(phone);
    const fromAi = await aiReply(phone, conversationId);

    const outcome = await outgoing([phone]).queueReply({
      conversationId,
      author: 'manager',
      managerId,
      text: 'Подберу варианты сам',
    });

    expect(outcome).toMatchObject({ outcome: 'queued' });
    expect(await modeOf(conversationId)).toBe('human');
    expect((await messageOf(fromAi)).status).toBe('cancelled');
  });
});
```

Создайте `apps/api/test/send-pace.int-spec.ts`:

```ts
import { inArray } from 'drizzle-orm';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, inject, it } from 'vitest';
import { nextSendAt, type SendPace } from '../src/channels/send-pace.js';
import { loadConfig } from '../src/config/config.js';
import { createDb, createPool, type Db } from '../src/db/client.js';
import { conversations, customers, type MessageStatus, messages } from '../src/db/schema.js';

/**
 * The messages of these tests are dated in 2030: no other test file writes messages that late, so
 * the limits of the whole number count only these.
 */
const NOW = new Date('2030-06-01T12:00:00Z');
const PACE: SendPace = { perMinute: 3, perContactHour: 5, gapMs: 4_000, gapJitterMs: 2_000 };
const ago = (ms: number) => new Date(NOW.getTime() - ms);

describe('the pace of sending', () => {
  let pool: pg.Pool;
  let db: Db;
  const created: string[] = [];

  /** A conversation of a new customer, without messages. */
  const conversation = async () => {
    const [customer] = await db.insert(customers).values({}).returning({ id: customers.id });
    created.push(customer!.id);
    const [row] = await db
      .insert(conversations)
      .values({ customerId: customer!.id, channel: 'whatsapp', mode: 'ai' })
      .returning({ id: conversations.id });
    return row!.id;
  };
  /** Outgoing messages of the conversation, gone out (or not) at the given times. */
  const sentAt = async (conversationId: string, times: Date[], status: MessageStatus = 'sent') => {
    await db.insert(messages).values(
      times.map((occurredAt) => ({
        conversationId,
        channel: 'whatsapp' as const,
        direction: 'out' as const,
        author: 'ai' as const,
        type: 'text' as const,
        text: 'ответ',
        status,
        occurredAt,
      })),
    );
  };
  const next = (conversationId: string, random = () => 0) =>
    nextSendAt(db, conversationId, PACE, NOW, random);

  beforeAll(() => {
    pool = createPool(
      loadConfig({ DATABASE_URL: inject('databaseUrl') }),
      'amin-test',
      () => undefined,
    );
    db = createDb(pool);
  });

  afterEach(async () => {
    if (created.length > 0) {
      await db.delete(conversations).where(inArray(conversations.customerId, created));
      await db.delete(customers).where(inArray(customers.id, created));
      created.length = 0;
    }
  });

  afterAll(async () => {
    await pool.end();
  });

  it('lets the first message of a conversation go at once', async () => {
    expect(await next(await conversation())).toBeNull();
  });

  it('keeps a pause after the last message of the conversation, with its random part', async () => {
    const id = await conversation();
    await sentAt(id, [ago(1_000)]);

    expect(await next(id)).toEqual(new Date(NOW.getTime() - 1_000 + 4_000));
    expect(await next(id, () => 0.5)).toEqual(new Date(NOW.getTime() - 1_000 + 5_000));
  });

  it('lets a message go once the pause is over', async () => {
    const id = await conversation();
    await sentAt(id, [ago(7_000)]);

    expect(await next(id, () => 0.99)).toBeNull();
  });

  it('holds the number to its messages a minute, whichever conversations they went to', async () => {
    const [first, second, third] = [
      await conversation(),
      await conversation(),
      await conversation(),
    ];
    await sentAt(first, [ago(50_000)]);
    await sentAt(second, [ago(40_000)]);
    await sentAt(third, [ago(30_000)]);
    const fourth = await conversation();

    // The third latest went out 50 s ago: the fourth goes when that one is a minute old.
    expect(await next(fourth)).toEqual(new Date(NOW.getTime() + 10_000));
  });

  it('holds a contact to its messages an hour', async () => {
    const id = await conversation();
    await sentAt(id, [ago(59 * 60_000), ago(50 * 60_000), ago(40 * 60_000), ago(30 * 60_000)]);
    await sentAt(id, [ago(20 * 60_000)]);

    // Five within the hour: the next when the oldest of them is an hour old.
    expect(await next(id)).toEqual(new Date(NOW.getTime() + 60_000));
  });

  it('counts only what went out: not the queued, failed or cancelled, nor incoming ones', async () => {
    const id = await conversation();
    await sentAt(id, [ago(1_000), ago(2_000), ago(3_000)], 'queued');
    await sentAt(id, [ago(1_000)], 'failed');
    await sentAt(id, [ago(1_000)], 'cancelled');
    await db.insert(messages).values({
      conversationId: id,
      channel: 'whatsapp',
      direction: 'in',
      author: 'customer',
      type: 'text',
      text: 'вопрос',
      status: 'received',
      occurredAt: ago(500),
    });

    expect(await next(id)).toBeNull();
  });
});
```

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `pnpm test`

Expected: FAIL. `Test Files  2 failed | 128 passed (130)` и `Tests  1813 passed (1813)`: `outgoing-messages.int-spec.ts` и `send-pace.int-spec.ts` не загружаются — `Cannot find module '../src/channels/outgoing-messages.js'` и `Cannot find module '../src/channels/send-pace.js'`.

- [ ] **Step 3: Написать реализацию**

Создайте `apps/api/src/channels/outgoing-messages.ts`:

```ts
import { Inject, Injectable } from '@nestjs/common';
import { and, eq, sql } from 'drizzle-orm';
import type pg from 'pg';
import { ContactAllowList } from '../conversations/contact-allow-list.js';
import { cancelQueuedAiReplies } from '../conversations/conversation-modes.js';
import { withoutCustomerData } from '../conversations/data-error.js';
import { type Tx, withTransaction } from '../db/client.js';
import { DATABASE_POOL } from '../db/database.module.js';
import { conversations, customerIdentities, messages } from '../db/schema.js';
import { QueueService } from '../queue/queue.module.js';
import { messageSendQueue } from '../queue/queues.js';

/** A reply to put in the queue: the AI's (stage 4) or a manager's from the panel (part 6). */
export type OutgoingReply =
  | { conversationId: string; author: 'ai'; text: string }
  | { conversationId: string; author: 'manager'; managerId: string; text: string };

/**
 * What became of a reply: `queued` — the message and its `message.send` job are stored;
 * `missing` — no such conversation; `refused` — its contact is not on the allow-list; `not-ai` — an
 * AI reply to a conversation a manager answers. Nothing is written but for `queued`.
 */
export type QueueOutcome =
  { outcome: 'queued'; messageId: string } | { outcome: 'missing' | 'refused' | 'not-ai' };

/**
 * Puts outgoing messages in the queue (spec, section 8 «Общее»: `queued` → `message.send` → the
 * channel → `sent`): the message and its job in one short transaction, under the lock of the
 * conversation's row. Only to a contact the allow-list has, and only as an answer — the system
 * never writes first (spec, section 8): a conversation exists only once the customer wrote.
 *
 * A manager's reply hands the conversation to the manager and cancels the AI's replies not sent
 * yet (spec, section 11); an AI reply to a conversation in `human` is refused.
 */
@Injectable()
export class OutgoingMessages {
  constructor(
    @Inject(DATABASE_POOL) private readonly pool: pg.Pool,
    private readonly allowList: ContactAllowList,
    private readonly queue: QueueService,
  ) {}

  async queueReply(reply: OutgoingReply): Promise<QueueOutcome> {
    return withoutCustomerData('queue a message', () =>
      withTransaction(this.pool, async (tx) => {
        const [conversation] = await tx
          .select({
            channel: conversations.channel,
            customerId: conversations.customerId,
            mode: conversations.mode,
          })
          .from(conversations)
          .where(eq(conversations.id, reply.conversationId))
          .for('update');
        if (conversation === undefined) return { outcome: 'missing' };
        const identities = await tx
          .select({ kind: customerIdentities.kind, externalId: customerIdentities.externalId })
          .from(customerIdentities)
          .where(
            and(
              eq(customerIdentities.customerId, conversation.customerId),
              eq(customerIdentities.channel, conversation.channel),
            ),
          );
        if (!(await this.allowList.admits(conversation.channel, identities))) {
          return { outcome: 'refused' };
        }
        if (reply.author === 'ai' && conversation.mode === 'human') return { outcome: 'not-ai' };
        if (reply.author === 'manager') await this.#handToManager(tx, reply.conversationId);
        const [message] = await tx
          .insert(messages)
          .values({
            conversationId: reply.conversationId,
            channel: conversation.channel,
            direction: 'out',
            author: reply.author,
            managerId: reply.author === 'manager' ? reply.managerId : null,
            type: 'text',
            text: reply.text,
            status: 'queued',
            occurredAt: sql`now()`,
          })
          .returning({ id: messages.id });
        await this.queue.enqueue(messageSendQueue, { messageId: message!.id }, { tx });
        return { outcome: 'queued', messageId: message!.id };
      }),
    );
  }

  /** A manager answers: the conversation is theirs, the AI's replies not sent yet are cancelled. */
  async #handToManager(tx: Tx, conversationId: string): Promise<void> {
    await tx
      .update(conversations)
      .set({ mode: 'human', status: 'open' })
      .where(eq(conversations.id, conversationId));
    await cancelQueuedAiReplies(tx, conversationId);
  }
}
```

Создайте `apps/api/src/channels/send-pace.ts`:

```ts
import { and, desc, eq, gt, inArray, max } from 'drizzle-orm';
import type { Db, Tx } from '../db/client.js';
import { messages } from '../db/schema.js';

/**
 * How fast the number sends (spec, section 8; stage 3 plan, section 7 «Темп»): all outgoing
 * messages of the number in a minute, those to one contact in an hour, and the pause between two
 * messages of one conversation with a random part. A message over a limit is not dropped: its job
 * starts again when the limit allows (`startAfter`), the worker never sleeps.
 */
export interface SendPace {
  perMinute: number;
  perContactHour: number;
  /** The shortest pause between two outgoing messages of one conversation. */
  gapMs: number;
  /** Up to this much is added to the pause at random. */
  gapJitterMs: number;
}

/**
 * The starting values, cautious (spec, question 7: WAHA advises 30–60 s between the first and the
 * second message and no more than 4 an hour to a contact who answered, too few for a dialog; the
 * values are tried on the test number and become settings of the «WhatsApp» group in part 6).
 */
export const SEND_PACE: SendPace = {
  perMinute: 6,
  perContactHour: 20,
  gapMs: 5_000,
  gapJitterMs: 5_000,
};

/** What counts as gone out: an outgoing message the channel took, whatever came of it after. */
const GONE_OUT = ['sent', 'delivered', 'read'] as const;
const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const DEFER_TOLERANCE_MS = 1_000;

/**
 * When the next message of the conversation may go out, at `now` or later: the latest of the
 * moments each limit allows; null when it may go now. The time of a message that went out is
 * `occurred_at` (message.send sets it when it sends). Reads by the indexes of migration 0014 and
 * by `messages (conversation_id, occurred_at, id)`.
 */
export async function nextSendAt(
  executor: Db | Tx,
  conversationId: string,
  pace: SendPace,
  now: Date,
  random: () => number = Math.random,
): Promise<Date | null> {
  const goneOut = and(eq(messages.direction, 'out'), inArray(messages.status, [...GONE_OUT]));
  /** The time of the `limit`-th latest message gone out since `from`, or undefined. */
  const nthLatest = async (limit: number, from: Date, conversation?: string) => {
    const [row] = await executor
      .select({ at: messages.occurredAt })
      .from(messages)
      .where(
        and(
          goneOut,
          gt(messages.occurredAt, from),
          conversation === undefined ? undefined : eq(messages.conversationId, conversation),
        ),
      )
      .orderBy(desc(messages.occurredAt))
      .offset(limit - 1)
      .limit(1);
    return row?.at;
  };
  const allowed: number[] = [];
  const minute = await nthLatest(pace.perMinute, new Date(now.getTime() - MINUTE_MS));
  if (minute !== undefined) allowed.push(minute.getTime() + MINUTE_MS);
  const hour = await nthLatest(
    pace.perContactHour,
    new Date(now.getTime() - HOUR_MS),
    conversationId,
  );
  if (hour !== undefined) allowed.push(hour.getTime() + HOUR_MS);
  const [latest] = await executor
    .select({ at: max(messages.occurredAt) })
    .from(messages)
    .where(and(goneOut, eq(messages.conversationId, conversationId)));
  if (latest?.at != null) {
    allowed.push(latest.at.getTime() + pace.gapMs + Math.floor(random() * pace.gapJitterMs));
  }
  const at = Math.max(...allowed, now.getTime());
  // A job that waited for its time finds the random part of the pause drawn again: a second or
  // less of it is not worth another wait (and another `message deferred` line).
  return at - now.getTime() > DEFER_TOLERANCE_MS ? new Date(at) : null;
}
```

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `pnpm test`

Expected: PASS. `Test Files  130 passed (130)` и `Tests  1822 passed (1822)`.

- [ ] **Step 5: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Test Files  130 passed (130)` и `Tests  1822 passed (1822)`.

- [ ] **Step 6: Коммит**

```bash
git add apps/api/src apps/api/test
git commit -m "feat(channels): replies are queued with their job; the pace of sending" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Run: `git status --short`

Expected: пустой вывод.

### Task 8: `message.send`

Отправка одного исходящего: идентификатор канала до отправки, захват под блокировкой диалога, затем сообщения, повторная проверка `queued`, списка и режима, темп, отправка, `sent` или `failed`.

**Files:**
- Create: `apps/api/src/channels/message-sender.ts`
- Test: `apps/api/test/message-sender.int-spec.ts`

**Interfaces:**
- Consumes (Task 7): `OutgoingMessages` (в тестах), `nextSendAt`, `SendPace`; (Task 5): `ChannelGateway.newMessageId` / `send`, `ChannelSendError`, `ChannelEventProcessor` и `TestChannel` (тест эха); (часть 1): `ConversationModes` (тесты одновременности), `MESSAGE_ERROR_MAX_LENGTH`.
- Produces: `MessageSender.send(messageId, lastAttempt)`, `CHANNEL_CALL_TIMEOUT_MS` (10 с), `PACE_OF_SENDING`.

- [ ] **Step 1: Написать падающий тест**

Создайте `apps/api/test/message-sender.int-spec.ts`:

```ts
import { randomUUID } from 'node:crypto';
import { eq, inArray, like, sql } from 'drizzle-orm';
import type { PinoLogger } from 'nestjs-pino';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, inject, it } from 'vitest';
import { ChannelSendError } from '../src/channels/channel-gateway.js';
import { ChannelEventProcessor } from '../src/channels/channel-event-processor.js';
import { MessageSender } from '../src/channels/message-sender.js';
import { OutgoingMessages } from '../src/channels/outgoing-messages.js';
import type { SendPace } from '../src/channels/send-pace.js';
import { loadConfig } from '../src/config/config.js';
import { ContactAllowList } from '../src/conversations/contact-allow-list.js';
import { ConversationModes } from '../src/conversations/conversation-modes.js';
import { ConversationsStore } from '../src/conversations/conversations-store.js';
import { MessageChanges } from '../src/conversations/message-changes.js';
import { createDb, createPool, type Db } from '../src/db/client.js';
import { channelEvents, conversations, customers, managers, messages } from '../src/db/schema.js';
import { createBoss } from '../src/queue/pg-boss.js';
import { QueueService } from '../src/queue/queue.module.js';
import { TerminalJobError } from '../src/queue/terminal-job-error.js';
import { SettingsService } from '../src/settings/settings.service.js';
import { TestChannel } from './support/test-channel.js';

/** A number of this file: tests of other files never list it. */
const numberOf = () => `9967${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`;
const REPLY = 'Есть тур в Анталью на 7 ночей, 1 450 $';
const SOURCE_PREFIX = 'test-sender-';
/** No limits: the tests of the pace say what it holds back. */
const UNLIMITED: SendPace = { perMinute: 1_000, perContactHour: 1_000, gapMs: 0, gapJitterMs: 0 };

describe('sending messages (message.send)', () => {
  let pool: pg.Pool;
  let db: Db;
  let queue: QueueService;
  let channel: TestChannel;
  let managerId: string;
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
  const outgoing = (numbers: string[]) => new OutgoingMessages(pool, allowListOf(numbers), queue);
  const sender = (numbers: string[], pace = UNLIMITED) =>
    new MessageSender(db, pool, [channel], allowListOf(numbers), queue, pace, logger);
  const modes = () => new ConversationModes(pool);

  /** A conversation the customer started, in `ai` mode. */
  const conversationWith = async (phone: string) => {
    const outcome = await new ConversationsStore(pool, allowListOf([phone])).recordInbound({
      channel: 'whatsapp',
      identities: [{ kind: 'phone', externalId: phone }],
      externalId: `test-sender-${randomUUID()}`,
      type: 'text',
      text: 'Здравствуйте',
      occurredAt: new Date('2026-10-09T08:00:00Z'),
    });
    if (outcome.outcome === 'refused') throw new Error('refused');
    created.add(outcome.customerId);
    return outcome.conversationId;
  };
  const aiReply = async (phone: string, conversationId: string) => {
    const outcome = await outgoing([phone]).queueReply({
      conversationId,
      author: 'ai',
      text: REPLY,
    });
    if (outcome.outcome !== 'queued') throw new Error(outcome.outcome);
    return outcome.messageId;
  };
  const messageOf = async (id: string) =>
    (await db.select().from(messages).where(eq(messages.id, id)))[0]!;
  const modeOf = async (id: string) =>
    (await db.select().from(conversations).where(eq(conversations.id, id)))[0]!.mode;
  /** When the jobs of the message start, earliest first. */
  const startsOf = async (messageId: string) =>
    (
      await db.execute<{ start_after: string }>(
        sql`SELECT start_after FROM pgboss.job WHERE name = 'message.send' AND data ->> 'messageId' = ${messageId} ORDER BY start_after`,
      )
    ).rows.map((row) => new Date(row.start_after).getTime());

  beforeAll(async () => {
    pool = createPool(
      loadConfig({ DATABASE_URL: inject('databaseUrl') }),
      'amin-test',
      () => undefined,
    );
    db = createDb(pool);
    queue = new QueueService(createBoss({ pool, role: 'web' }));
    const [manager] = await db
      .insert(managers)
      .values({
        email: `sender-${randomUUID()}@example.test`,
        name: 'Менеджер',
        passwordHash: 'scrypt$placeholder',
        role: 'manager',
      })
      .returning({ id: managers.id });
    managerId = manager!.id;
  });

  beforeEach(() => {
    channel = new TestChannel();
  });

  afterEach(async () => {
    if (created.size > 0) {
      const ids = (
        await db
          .select({ id: messages.id })
          .from(messages)
          .innerJoin(conversations, eq(conversations.id, messages.conversationId))
          .where(inArray(conversations.customerId, [...created]))
      ).map((row) => row.id);
      if (ids.length > 0) {
        await db.execute(
          sql`DELETE FROM pgboss.job WHERE name = 'message.send' AND data ->> 'messageId' IN ${ids}`,
        );
      }
      await db.delete(conversations).where(inArray(conversations.customerId, [...created]));
      await db.delete(customers).where(inArray(customers.id, [...created]));
      created.clear();
    }
    await db.delete(channelEvents).where(like(channelEvents.sourceId, `${SOURCE_PREFIX}%`));
  });

  afterAll(async () => {
    await db.delete(managers).where(eq(managers.id, managerId));
    await pool.end();
  });

  it('sends a queued message once, with the channel id it stored before sending', async () => {
    const phone = numberOf();
    const messageId = await aiReply(phone, await conversationWith(phone));

    await sender([phone]).send(messageId, false);
    await sender([phone]).send(messageId, false);

    const message = await messageOf(messageId);
    expect(message.status).toBe('sent');
    expect(message.externalId).toMatch(/^3EB0[0-9A-F]{16}$/);
    expect(channel.sent).toEqual([
      {
        messageId,
        externalId: message.externalId,
        identities: [{ kind: 'phone', externalId: phone }],
        text: REPLY,
      },
    ]);
    expect(channel.idsGiven).toBe(1);
  });

  it('sends every attempt with the same channel id', async () => {
    const phone = numberOf();
    const messageId = await aiReply(phone, await conversationWith(phone));
    channel.failures.push(new ChannelSendError('the gateway did not answer', true));

    await expect(sender([phone]).send(messageId, false)).rejects.toThrow(
      'the gateway did not answer',
    );
    const { externalId } = await messageOf(messageId);
    await sender([phone]).send(messageId, false);

    expect(channel.attempts.map((attempt) => attempt.externalId)).toEqual([externalId, externalId]);
    expect(channel.idsGiven).toBe(1);
    expect((await messageOf(messageId)).status).toBe('sent');
  });

  it('takes the echo of our own message for a repeat, not for a message from the phone', async () => {
    const phone = numberOf();
    const conversationId = await conversationWith(phone);
    const first = await aiReply(phone, conversationId);
    await sender([phone]).send(first, false);
    const second = await aiReply(phone, conversationId);
    const { externalId } = await messageOf(first);
    const [event] = await db
      .insert(channelEvents)
      .values({
        channel: 'whatsapp',
        sourceId: `${SOURCE_PREFIX}${randomUUID()}`,
        event: 'test',
        payload: {
          test: {
            kind: 'message',
            from: 'phone',
            phone,
            // As WAHA gives our own message back: the chat, then the id we sent it with.
            id: `true_${phone}@c.us_${externalId}`,
            text: REPLY,
            at: '2026-10-09T08:01:00Z',
          },
        },
      })
      .returning({ id: channelEvents.id });
    const allowList = allowListOf([phone]);
    const processor = new ChannelEventProcessor(
      db,
      [channel],
      new ConversationsStore(pool, allowList),
      new MessageChanges(db, pool, allowList),
      queue,
      logger,
    );

    await processor.process(event!.id);

    expect(lines.at(-1)!.fields).toEqual({
      eventId: event!.id,
      update: 'from-phone',
      outcome: 'duplicate',
    });
    expect(await modeOf(conversationId)).toBe('ai');
    expect((await messageOf(second)).status).toBe('queued');
    expect(
      await db.select().from(messages).where(eq(messages.conversationId, conversationId)),
    ).toHaveLength(3);
  });

  it('does not send an AI reply once a manager took the conversation', async () => {
    const phone = numberOf();
    const conversationId = await conversationWith(phone);
    const cancelled = await aiReply(phone, conversationId);
    const stillQueued = await aiReply(phone, conversationId);
    await modes().takeOver(conversationId, managerId);
    // A reply queued before the takeover that the takeover did not see (mode changed directly).
    await db.update(messages).set({ status: 'queued' }).where(eq(messages.id, stillQueued));

    await sender([phone]).send(cancelled, false);
    await sender([phone]).send(stillQueued, false);

    expect(channel.attempts).toEqual([]);
    expect((await messageOf(cancelled)).status).toBe('cancelled');
    expect((await messageOf(stillQueued)).status).toBe('cancelled');
  });

  it('sends nothing to a contact the allow-list no longer has', async () => {
    const phone = numberOf();
    const messageId = await aiReply(phone, await conversationWith(phone));

    await sender([numberOf()]).send(messageId, false);

    expect(channel.attempts).toEqual([]);
    expect(await messageOf(messageId)).toMatchObject({
      status: 'failed',
      error: 'the contact is not on the allow-list',
    });
  });

  it('fails a message the channel refused for good, and sends the job to «Ошибки» at once', async () => {
    const phone = numberOf();
    const messageId = await aiReply(phone, await conversationWith(phone));
    channel.failures.push(new ChannelSendError('the channel refused the message', false));

    const failure = await sender([phone])
      .send(messageId, false)
      .catch((error: unknown) => error);

    expect(failure).toBeInstanceOf(TerminalJobError);
    expect((failure as Error).message).toBe('the channel refused the message');
    expect(await messageOf(messageId)).toMatchObject({
      status: 'failed',
      error: 'the channel refused the message',
    });
  });

  it('retries a passing failure, and fails the message on the last attempt', async () => {
    const phone = numberOf();
    const messageId = await aiReply(phone, await conversationWith(phone));
    channel.failures.push(new Error('socket hang up'), new Error('socket hang up'));

    await expect(sender([phone]).send(messageId, false)).rejects.toThrow(
      'could not send the message: Error',
    );
    expect((await messageOf(messageId)).status).toBe('queued');
    await expect(sender([phone]).send(messageId, true)).rejects.toThrow(
      'could not send the message: Error',
    );

    expect(await messageOf(messageId)).toMatchObject({
      status: 'failed',
      error: 'the channel did not take the message',
    });
  });

  it('fails a message the channel gives no id for on the last attempt, and sends nothing', async () => {
    const phone = numberOf();
    const messageId = await aiReply(phone, await conversationWith(phone));
    channel.newMessageId = () => Promise.reject(new Error('the gateway did not answer'));

    await expect(sender([phone]).send(messageId, false)).rejects.toThrow(
      'could not get an id for the message: Error',
    );
    expect((await messageOf(messageId)).status).toBe('queued');
    await expect(sender([phone]).send(messageId, true)).rejects.toThrow(
      'could not get an id for the message: Error',
    );

    expect(channel.attempts).toEqual([]);
    expect(await messageOf(messageId)).toMatchObject({
      status: 'failed',
      externalId: null,
      error: 'the channel gave no id for the message',
    });
  });

  it('records a message a manager cancelled while it was on its way as sent: the channel has it', async () => {
    const phone = numberOf();
    const conversationId = await conversationWith(phone);
    const messageId = await aiReply(phone, conversationId);
    channel.beforeSend = async () => {
      await modes().takeOver(conversationId, managerId);
    };

    await sender([phone]).send(messageId, false);

    expect(channel.sent).toHaveLength(1);
    expect((await messageOf(messageId)).status).toBe('sent');
    expect(await modeOf(conversationId)).toBe('human');
  });

  it('applies a send and a takeover at once one after the other, every time', async () => {
    const phone = numberOf();
    const conversationId = await conversationWith(phone);

    for (let round = 0; round < 10; round += 1) {
      const messageId = await aiReply(phone, conversationId);
      await Promise.all([
        sender([phone]).send(messageId, false),
        modes().takeOver(conversationId, managerId),
      ]);
      const { status } = await messageOf(messageId);
      const sent = channel.sent.some((message) => message.messageId === messageId);
      expect(status).toBe(sent ? 'sent' : 'cancelled');
      await modes().returnToAi(conversationId);
    }
  });

  it('holds a message over the pace back, with a job of its own that starts when the pace allows', async () => {
    const phone = numberOf();
    const conversationId = await conversationWith(phone);
    const pace: SendPace = { ...UNLIMITED, gapMs: 60_000 };
    const first = await aiReply(phone, conversationId);
    await sender([phone], pace).send(first, false);
    const second = await aiReply(phone, conversationId);

    await sender([phone], pace).send(second, false);

    expect(channel.sent.map((message) => message.messageId)).toEqual([first]);
    expect((await messageOf(second)).status).toBe('queued');
    const until = (await messageOf(first)).occurredAt.getTime() + 60_000;
    const starts = await startsOf(second);
    expect(starts).toHaveLength(2);
    expect(starts[1]).toBe(until);
    expect(lines.at(-1)).toEqual({
      message: 'message deferred',
      fields: { messageId: second, until: new Date(until).toISOString() },
    });
  });

  it('dates a message by when it went out, and the conversation with it', async () => {
    const phone = numberOf();
    const conversationId = await conversationWith(phone);
    const messageId = await aiReply(phone, conversationId);
    const before = Date.now();

    await sender([phone]).send(messageId, false);

    const { occurredAt } = await messageOf(messageId);
    expect(occurredAt.getTime()).toBeGreaterThanOrEqual(before);
    const [conversation] = await db
      .select({ lastMessageAt: conversations.lastMessageAt })
      .from(conversations)
      .where(eq(conversations.id, conversationId));
    expect(conversation!.lastMessageAt).toEqual(occurredAt);
  });

  it('writes neither the number nor the text to the log', async () => {
    const phone = numberOf();
    const messageId = await aiReply(phone, await conversationWith(phone));
    await sender([phone]).send(messageId, false);

    const written = JSON.stringify(lines);
    expect(written).not.toContain(phone);
    expect(written).not.toContain(REPLY);
  });
});
```

- [ ] **Step 2: Убедиться, что тест падает**

Run: `pnpm test`

Expected: FAIL. `Test Files  1 failed | 130 passed (131)` и `Tests  1822 passed (1822)`: `message-sender.int-spec.ts` не загружается — `Cannot find module '../src/channels/message-sender.js'`.

- [ ] **Step 3: Написать реализацию**

Создайте `apps/api/src/channels/message-sender.ts`:

```ts
import { Inject, Injectable } from '@nestjs/common';
import { and, eq, inArray, isNull, sql } from 'drizzle-orm';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import type pg from 'pg';
import { ContactAllowList } from '../conversations/contact-allow-list.js';
import { withoutCustomerData } from '../conversations/data-error.js';
import { MESSAGE_ERROR_MAX_LENGTH } from '../conversations/message-changes.js';
import { type Db, type Tx, withTransaction } from '../db/client.js';
import { DATABASE_POOL, InjectDb } from '../db/database.module.js';
import { conversations, customerIdentities, messages } from '../db/schema.js';
import { QueueService } from '../queue/queue.module.js';
import { messageSendQueue } from '../queue/queues.js';
import { TerminalJobError } from '../queue/terminal-job-error.js';
import {
  CHANNEL_GATEWAYS,
  ChannelCallError,
  type ChannelGateway,
  ChannelSendError,
  type OutgoingMessage,
} from './channel-gateway.js';
import { nextSendAt, type SendPace } from './send-pace.js';

/**
 * The longest the calls to the channel of one job take, together (a new id, a send): within the
 * worker's 20 s to stop (stage 2, part 5). A slower call is tried again by the job's next attempt.
 */
export const CHANNEL_CALL_TIMEOUT_MS = 10_000;

/** The pace message.send keeps (SEND_PACE; settings of the «WhatsApp» group in part 6). */
export const PACE_OF_SENDING = Symbol('PACE_OF_SENDING');

/** What the claim decided: send this, or nothing (the reason is logged). */
type Claim =
  | { send: OutgoingMessage }
  | { skip: 'not-queued' | 'cancelled' | 'refused' | 'missing' }
  | { deferred: Date };

/**
 * `message.send` (spec, section 8 «Общее»): sends one outgoing message through its channel, once.
 *
 * 1. The channel's id of the message comes first and is stored before anything is sent
 *    (`external_id`): every attempt sends the same id, and the channel's echo of our own message
 *    finds it stored — a repeat, not a message a manager wrote from the phone, which would hand
 *    the conversation to the manager and cancel the AI's replies.
 * 2. The claim, one short transaction: the conversation's row is locked first, then the message's
 *    — the order of ConversationModes and of a message from the phone, so the two never wait for
 *    each other. Only a message still `queued` goes on; an AI reply to a conversation a manager
 *    took is cancelled; a contact no longer on the allow-list gets nothing (`failed`). A message
 *    over the pace (SendPace) waits: a new job of it starts when the pace allows, in the same
 *    transaction, and this one ends — the worker never sleeps.
 * 3. The send, outside any transaction, then `sent`: the channel has it, also when a manager
 *    cancelled it in the meantime.
 *
 * A failure the channel calls lasting fails the message and goes to «Ошибки» at once; any other is
 * retried, and the last attempt fails the message (spec: up to five retries). The reason stored
 * and shown is the channel's sentence, never the customer's number or the text.
 */
@Injectable()
export class MessageSender {
  readonly #gateways: ReadonlyMap<string, ChannelGateway>;

  constructor(
    @InjectDb() private readonly db: Db,
    @Inject(DATABASE_POOL) private readonly pool: pg.Pool,
    @Inject(CHANNEL_GATEWAYS) gateways: readonly ChannelGateway[],
    private readonly allowList: ContactAllowList,
    private readonly queue: QueueService,
    @Inject(PACE_OF_SENDING) private readonly pace: SendPace,
    @InjectPinoLogger(MessageSender.name) private readonly logger: PinoLogger,
  ) {
    this.#gateways = new Map(gateways.map((gateway) => [gateway.channel, gateway]));
  }

  /** `lastAttempt`: no retry follows a failure of this one. */
  async send(messageId: string, lastAttempt: boolean): Promise<void> {
    const [message] = await this.db
      .select({
        channel: messages.channel,
        status: messages.status,
        externalId: messages.externalId,
      })
      .from(messages)
      .where(and(eq(messages.id, messageId), eq(messages.direction, 'out')));
    if (message === undefined) {
      this.logger.warn({ messageId }, 'message not sent: no such outgoing message');
      return;
    }
    if (message.status !== 'queued') return;
    const gateway = this.#gateways.get(message.channel);
    if (gateway === undefined) {
      throw new TerminalJobError(new Error(`the channel ${message.channel} has no gateway`));
    }
    const deadline = AbortSignal.timeout(CHANNEL_CALL_TIMEOUT_MS);
    if (message.externalId === null) {
      try {
        await this.#giveId(messageId, gateway, deadline);
      } catch (error) {
        if (lastAttempt) await this.#fail(messageId, 'the channel gave no id for the message');
        throw error;
      }
    }

    const claim = await withoutCustomerData('claim a message', () =>
      withTransaction(this.pool, (tx) => this.#claim(tx, messageId)),
    );
    if ('skip' in claim) {
      this.logger.info({ messageId, outcome: claim.skip }, 'message not sent');
      return;
    }
    if ('deferred' in claim) {
      this.logger.info({ messageId, until: claim.deferred.toISOString() }, 'message deferred');
      return;
    }
    try {
      await gateway.send(claim.send, deadline);
    } catch (error) {
      const lasting = error instanceof ChannelSendError && !error.retryable;
      if (lasting || lastAttempt) {
        await this.#fail(
          messageId,
          error instanceof ChannelSendError
            ? error.message
            : 'the channel did not take the message',
        );
      }
      if (lasting) throw new TerminalJobError(error);
      // The error of the channel's library may repeat the chat or the text it was given.
      throw error instanceof ChannelSendError
        ? error
        : new ChannelCallError('send the message', error);
    }
    await withoutCustomerData('record a sent message', () =>
      this.db
        .update(messages)
        .set({ status: 'sent', error: null })
        .where(and(eq(messages.id, messageId), inArray(messages.status, ['queued', 'cancelled']))),
    );
    this.logger.info({ messageId }, 'message sent');
  }

  /** Asks the channel for the message's id and stores it, unless another attempt stored one. */
  async #giveId(messageId: string, gateway: ChannelGateway, signal: AbortSignal): Promise<void> {
    let externalId: string;
    try {
      externalId = await gateway.newMessageId(signal);
    } catch (error) {
      // The error of the channel's library may repeat what it was asked about.
      throw new ChannelCallError('get an id for the message', error);
    }
    await withoutCustomerData('store the id of a message', () =>
      this.db
        .update(messages)
        .set({ externalId })
        .where(and(eq(messages.id, messageId), isNull(messages.externalId))),
    );
  }

  async #claim(tx: Tx, messageId: string): Promise<Claim> {
    const [owner] = await tx
      .select({ conversationId: messages.conversationId })
      .from(messages)
      .where(eq(messages.id, messageId));
    if (owner === undefined) return { skip: 'missing' };
    // The conversation first, then the message: the order of every other writer of both.
    const [conversation] = await tx
      .select({
        mode: conversations.mode,
        customerId: conversations.customerId,
        channel: conversations.channel,
      })
      .from(conversations)
      .where(eq(conversations.id, owner.conversationId))
      .for('update');
    const [message] = await tx
      .select({
        status: messages.status,
        author: messages.author,
        externalId: messages.externalId,
        text: messages.text,
      })
      .from(messages)
      .where(eq(messages.id, messageId))
      .for('update');
    if (conversation === undefined || message === undefined) return { skip: 'missing' };
    if (message.status !== 'queued' || message.externalId === null) return { skip: 'not-queued' };
    if (message.author === 'ai' && conversation.mode === 'human') {
      await tx.update(messages).set({ status: 'cancelled' }).where(eq(messages.id, messageId));
      return { skip: 'cancelled' };
    }
    const identities = await tx
      .select({ kind: customerIdentities.kind, externalId: customerIdentities.externalId })
      .from(customerIdentities)
      .where(
        and(
          eq(customerIdentities.customerId, conversation.customerId),
          eq(customerIdentities.channel, conversation.channel),
        ),
      );
    if (!(await this.allowList.admits(conversation.channel, identities))) {
      await tx
        .update(messages)
        .set({ status: 'failed', error: 'the contact is not on the allow-list' })
        .where(eq(messages.id, messageId));
      return { skip: 'refused' };
    }
    const now = new Date();
    const deferred = await nextSendAt(tx, owner.conversationId, this.pace, now);
    if (deferred !== null) {
      await this.queue.enqueue(messageSendQueue, { messageId }, { tx, startAfter: deferred });
      return { deferred };
    }
    // The time of the message is when it goes out: the conversation shows it there, and the pace
    // counts it from then.
    await tx.update(messages).set({ occurredAt: now }).where(eq(messages.id, messageId));
    await tx
      .update(conversations)
      .set({ lastMessageAt: sql`greatest(${conversations.lastMessageAt}, ${now})` })
      .where(eq(conversations.id, owner.conversationId));
    return {
      send: {
        messageId,
        externalId: message.externalId,
        identities,
        text: message.text ?? '',
      },
    };
  }

  async #fail(messageId: string, reason: string): Promise<void> {
    await withoutCustomerData('record a failed message', () =>
      this.db
        .update(messages)
        .set({ status: 'failed', error: reason.slice(0, MESSAGE_ERROR_MAX_LENGTH) })
        .where(and(eq(messages.id, messageId), eq(messages.status, 'queued'))),
    );
    this.logger.warn({ messageId, reason }, 'message failed');
  }
}
```

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `pnpm test`

Expected: PASS. `Test Files  131 passed (131)` и `Tests  1835 passed (1835)`.

- [ ] **Step 5: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Test Files  131 passed (131)` и `Tests  1835 passed (1835)`.

- [ ] **Step 6: Коммит**

```bash
git add apps/api/src apps/api/test
git commit -m "feat(channels): message.send — the channel id before sending, the conversation locked first, the pace kept" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Run: `git status --short`

Expected: пустой вывод.

### Task 9: Задачи каналов в worker и README

Worker выполняет `webhook.process`, `media.fetch` и `message.send`; обработчик знает, последняя ли попытка; README описывает конвейер.

**Files:**
- Create: `apps/api/src/channels/channels-worker.module.ts`
- Test: `apps/api/test/channel-pipeline.int-spec.ts`
- Modify: `apps/api/src/worker/job-runner.ts` (весь файл: обработчик получает `JobWithMetadata`, `isLastAttempt`), `apps/api/src/worker/worker.module.ts` (весь файл: `ChannelsWorkerModule`, три обработчика, `channelGateways`), `README.md` (весь файл: раздел «Диалоги», «Очередь задач»), `docs/superpowers/plans/2026-10-09-stage-3/README.md` (подраздел «Переносы из части 2», Step 6)
- Test: `apps/api/test/worker-queue.int-spec.ts` (весь файл: новые очереди в списке обработчиков)

**Interfaces:**
- Consumes (Tasks 4–8): очереди, `ChannelEventProcessor`, `MediaFetcher`, `MessageSender`, `OutgoingMessages`, `SEND_PACE`, `PACE_OF_SENDING`, `FILE_STORAGE`, `LocalFileStorage`, `CHANNEL_GATEWAYS`.
- Produces: `ChannelsWorkerModule.forRoot(gateways?)`; `WorkerModuleOptions.channelGateways`; `JobHandler.handle(job: JobWithMetadata)`, `isLastAttempt(job)`.

- [ ] **Step 1: Написать падающие тесты**

Создайте `apps/api/test/channel-pipeline.int-spec.ts`:

```ts
import { randomUUID } from 'node:crypto';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { INestApplicationContext } from '@nestjs/common';
import { eq, inArray, like } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, inject, it, vi } from 'vitest';
import { OutgoingMessages } from '../src/channels/outgoing-messages.js';
import { loadConfig } from '../src/config/config.js';
import type { Db } from '../src/db/client.js';
import { DATABASE } from '../src/db/database.module.js';
import {
  attachments,
  channelEvents,
  conversations,
  customerIdentities,
  customers,
  messages,
  settings,
} from '../src/db/schema.js';
import { QueueService } from '../src/queue/queue.module.js';
import { webhookProcessQueue } from '../src/queue/queues.js';
import { createWorkerApp } from '../src/worker/create-worker-app.js';
import { createLogCapture } from './support/log-capture.js';
import { TestChannel } from './support/test-channel.js';

/** A number of this file: tests of other files never list it. */
const PHONE = `9967${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`;
const TEXT = 'Пришлю фото паспорта';
const REPLY = 'Спасибо, получили';
const SOURCE_PREFIX = 'test-pipeline-';
const PHOTO = Buffer.from('the photo of a passport page');

/** The worker with the test channel: events in, files stored, replies out, through the queue. */
describe('the channel pipeline in the worker', () => {
  const capture = createLogCapture();
  const channel = new TestChannel();
  let app: INestApplicationContext;
  let db: Db;
  let mediaDir: string;

  beforeAll(async () => {
    mediaDir = await mkdtemp(join(tmpdir(), 'amin-pipeline-'));
    const config = loadConfig({
      NODE_ENV: 'test',
      LOG_LEVEL: 'debug',
      DATABASE_URL: inject('databaseUrl'),
      MEDIA_DIR: mediaDir,
    });
    app = await createWorkerApp(config, {
      logDestination: capture.destination,
      queuePollSeconds: 0.5,
      channelGateways: [channel],
    });
    db = app.get<Db>(DATABASE);
    await db
      .insert(settings)
      .values({ key: 'whatsapp.allowedNumbers', value: [PHONE] })
      .onConflictDoUpdate({ target: settings.key, set: { value: [PHONE] } });
  });

  afterAll(async () => {
    const customerIds = (
      await db
        .select({ id: customerIdentities.customerId })
        .from(customerIdentities)
        .where(eq(customerIdentities.externalId, PHONE))
    ).map((row) => row.id);
    if (customerIds.length > 0) {
      await db.delete(conversations).where(inArray(conversations.customerId, customerIds));
      await db.delete(customers).where(inArray(customers.id, customerIds));
    }
    await db.delete(channelEvents).where(like(channelEvents.sourceId, `${SOURCE_PREFIX}%`));
    await db.delete(settings).where(eq(settings.key, 'whatsapp.allowedNumbers'));
    await app.close();
    await rm(mediaDir, { recursive: true, force: true });
  });

  it('reads an event into a message and stores its file', async () => {
    const id = `3EB0${randomUUID().replaceAll('-', '').slice(0, 16).toUpperCase()}`;
    const [event] = await db
      .insert(channelEvents)
      .values({
        channel: 'whatsapp',
        sourceId: `${SOURCE_PREFIX}${randomUUID()}`,
        event: 'test',
        payload: {
          test: {
            kind: 'message',
            from: 'customer',
            phone: PHONE,
            id: `false_${PHONE}@c.us_${id}`,
            text: TEXT,
            at: new Date().toISOString(),
            files: [{ mimeType: 'image/jpeg' }],
          },
        },
      })
      .returning({ id: channelEvents.id });
    channel.files.set(`${event!.id}:0`, PHOTO);

    // As the webhook does it: the event's job, after the event.
    await app.get(QueueService).enqueue(webhookProcessQueue, { eventId: event!.id });

    const file = await vi.waitFor(
      async () => {
        const [row] = await db
          .select({ status: attachments.status, storageKey: attachments.storageKey })
          .from(attachments)
          .innerJoin(messages, eq(messages.id, attachments.messageId))
          .where(eq(messages.externalId, id));
        expect(row?.status).toBe('stored');
        return row!;
      },
      { timeout: 10_000, interval: 200 },
    );
    expect(await readFile(join(mediaDir, file.storageKey!))).toEqual(PHOTO);
    const [stored] = await db
      .select({ processedAt: channelEvents.processedAt })
      .from(channelEvents)
      .where(eq(channelEvents.id, event!.id));
    expect(stored!.processedAt).toBeInstanceOf(Date);
  });

  it('sends a reply put in the queue, once', async () => {
    const [conversation] = await db
      .select({ id: conversations.id })
      .from(conversations)
      .innerJoin(customerIdentities, eq(customerIdentities.customerId, conversations.customerId))
      .where(eq(customerIdentities.externalId, PHONE));

    const outcome = await app
      .get(OutgoingMessages)
      .queueReply({ conversationId: conversation!.id, author: 'ai', text: REPLY });

    expect(outcome.outcome).toBe('queued');
    const messageId = (outcome as { messageId: string }).messageId;
    await vi.waitFor(
      async () => {
        const [row] = await db
          .select({ status: messages.status })
          .from(messages)
          .where(eq(messages.id, messageId));
        expect(row?.status).toBe('sent');
      },
      { timeout: 10_000, interval: 200 },
    );
    expect(channel.sent.filter((message) => message.messageId === messageId)).toHaveLength(1);
  });

  it('logs ids and outcomes, never the number or a text', async () => {
    await vi.waitFor(() =>
      expect(capture.entries().some((entry) => entry['msg'] === 'message sent')).toBe(true),
    );
    const jobs = capture
      .entries()
      .filter((entry) => entry['msg'] === 'job completed')
      .map((entry) => entry['queue']);
    expect(jobs).toEqual(
      expect.arrayContaining(['webhook.process', 'media.fetch', 'message.send']),
    );
    const written = capture.text();
    for (const secret of [PHONE, TEXT, REPLY]) expect(written).not.toContain(secret);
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
    for (const definition of [echo, flaky, slow, lasting]) {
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
        echo.name,
        flaky.name,
        slow.name,
        lasting.name,
      ].sort(),
    );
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

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `pnpm test`

Expected: FAIL. `Test Files  2 failed | 130 passed (132)` и `Tests  4 failed | 1834 passed (1838)`. В `worker-queue.int-spec.ts` — список обработчиков (`expected [ 'catalog.sync', …(6) ] to deeply equal [ 'catalog.sync', …(9) ]`); в `channel-pipeline.int-spec.ts` — все три теста: worker не берёт задачи каналов (`expected undefined to be 'stored'`, `expected false to be true`) и не знает `OutgoingMessages` (`Nest could not find OutgoingMessages element`).

- [ ] **Step 3: Написать реализацию и README**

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
 * TerminalJobError fails the job for good and dead-letters it). A job that runs longer than its
 * queue's `expireInSeconds` is failed and retried while this call may still be running: long work
 * checks `job.signal` (aborted at that moment) and stops. Every handler must be idempotent — a
 * retry, or a job that outlived the worker's shutdown, runs it again.
 */
export interface JobHandler<TData extends object = object> {
  queue: QueueDefinition<TData>;
  // A method, not a function-typed property: a handler of a specific data type must be
  // assignable to the list of handlers of any data type.
  handle(job: JobWithMetadata<TData>): Promise<void>;
}

/** Pairs a queue with its code, keeping the job data typed as the queue declares it. */
export function jobHandler<TData extends object>(
  queue: QueueDefinition<TData>,
  handle: (job: JobWithMetadata<TData>) => Promise<void>,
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
      await this.boss.schedule(schedule.queue, schedule.cron, null, { tz: 'UTC' });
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
      await handler.handle(job);
      this.logger.info({ ...fields, ms: Math.round(performance.now() - started) }, 'job completed');
      return { id: job.id, status: 'completed' };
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

Создайте `apps/api/src/channels/channels-worker.module.ts`:

```ts
import { type DynamicModule, Module } from '@nestjs/common';
import type { AppConfig } from '../config/config.js';
import { APP_CONFIG } from '../config/config.module.js';
import { ConversationsModule } from '../conversations/conversations.module.js';
import { FILE_STORAGE, type FileStorage } from '../files/file-storage.js';
import { LocalFileStorage } from '../files/local-file-storage.js';
import { ChannelEventProcessor } from './channel-event-processor.js';
import { CHANNEL_GATEWAYS, type ChannelGateway } from './channel-gateway.js';
import { MediaFetcher } from './media-fetcher.js';
import { MessageSender, PACE_OF_SENDING } from './message-sender.js';
import { OutgoingMessages } from './outgoing-messages.js';
import { SEND_PACE } from './send-pace.js';

/**
 * The channels in the worker: the jobs `webhook.process`, `media.fetch` and `message.send`, and
 * OutgoingMessages for the replies of the AI (stage 4). `gateways` — the channels' gateways: none
 * yet; WhatsApp's (WAHA) comes in part 3, and the integration tests pass their own channel. The
 * file storage is the directory of `MEDIA_DIR`, or none.
 */
@Module({})
export class ChannelsWorkerModule {
  static forRoot(gateways: readonly ChannelGateway[] = []): DynamicModule {
    return {
      module: ChannelsWorkerModule,
      imports: [ConversationsModule],
      providers: [
        { provide: CHANNEL_GATEWAYS, useValue: gateways },
        {
          provide: FILE_STORAGE,
          inject: [APP_CONFIG],
          useFactory: (config: AppConfig): FileStorage | null =>
            config.MEDIA_DIR === undefined ? null : new LocalFileStorage(config.MEDIA_DIR),
        },
        { provide: PACE_OF_SENDING, useValue: SEND_PACE },
        ChannelEventProcessor,
        MediaFetcher,
        MessageSender,
        OutgoingMessages,
      ],
      exports: [ChannelEventProcessor, MediaFetcher, MessageSender, OutgoingMessages],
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
  cleanupQueue,
  mediaFetchQueue,
  messageSendQueue,
  webhookProcessQueue,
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
  /** The channels' gateways; tests pass their own channel (part 3 adds WAHA's). */
  channelGateways?: readonly ChannelGateway[];
}

/** The services behind the channels' jobs. */
interface ChannelWork {
  events: ChannelEventProcessor;
  media: MediaFetcher;
  sender: MessageSender;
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
    jobHandler(webhookProcessQueue, (job) => channels.events.process(job.data.eventId)),
    jobHandler(mediaFetchQueue, (job) => channels.media.fetch(job.data, isLastAttempt(job))),
    jobHandler(messageSendQueue, (job) =>
      channels.sender.send(job.data.messageId, isLastAttempt(job)),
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
          inject: [CleanupService, CatalogJobs, ChannelEventProcessor, MediaFetcher, MessageSender],
          useFactory: (
            cleanup: CleanupService,
            catalog: CatalogJobs,
            events: ChannelEventProcessor,
            media: MediaFetcher,
            sender: MessageSender,
          ): JobHandler[] => [
            ...appJobHandlers(cleanup, catalog, { events, media, sender }),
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
- Новая очередь объявляется в реестре через `defineQueue<Данные>(имя, параметры)`; по умолчанию три повтора с растущей случайной задержкой (5–10 с, 10–20 с, 20–40 с), задача дольше пяти минут отзывается и повторяется, исчерпавшая повторы — копируется в очередь `dead-letter` с именем исходной очереди и ошибкой и хранится там год (`DEAD_LETTER_RETENTION_SECONDS`; в админке — раздел «Ошибки», вкладка «Задачи»: вернуть в работу — `redrive` — или удалить). `policy` и `partition` очереди задаются только при создании: изменить их — значит завести очередь под новым именем. Повторяющиеся задачи — в `APP_SCHEDULES` (cron в UTC); расписание записывает worker при старте.
- Web только ставит задачи: `QueueService.enqueue(очередь, данные, { tx })` — с `tx` задача пишется в той же транзакции, что и данные (откат убирает обе); pg-boss в web не стартует и соединений своих не открывает, поэтому web поднимается и при недоступной базе.
- Worker выполняет задачи: обработчик — `jobHandler(очередь, async (job) => …)` в списке, который возвращает `appJobHandlers()` (`apps/api/src/worker/worker.module.ts`); исключение из обработчика проваливает попытку. Обработчик получает задачу с `retryCount` и `retryLimit`: `isLastAttempt(job)` — после неудачи этой попытки повторов не будет (задача отправки, например, тогда отмечает сообщение `failed`). Задача дольше `expireInSeconds` проваливается и повторяется, пока обработчик может ещё работать: долгая работа проверяет `job.signal` и прекращается. В журнале — `job completed` / `job failed` с очередью, идентификатором задачи и номером попытки, данные задачи в журнал не пишутся. Строку `job failed` пишет только исключение из обработчика (последняя такая неудача — уровнем error); попытка, которую pg-boss провалил сам (по `expireInSeconds` или при остановке worker), получает `job failed`, только если обработчик после отмены `job.signal` бросил исключение; если он вернулся обычным образом, в журнале будет `job completed`, хотя попытка уже провалена. При остановке worker сначала ждёт текущую задачу (до 15 с, `QUEUE_STOP_TIMEOUT_MS`), потом закрывает пул; задача, не успевшая за этот срок, проваливается как попытка (`pg-boss shut down while active`): повторится, если повторы остались, иначе уйдёт в `dead-letter` — поэтому задачи идемпотентны (спецификация, раздел 10).
- Задача `cleanup.run` раз в 15 минут удаляет попытки входа старше 15 минут, сессии — истёкшие, старше 90 дней или деактивированных менеджеров — поиски старше 30 дней вместе с их предложениями (раздел «Поиск»), сбои запросов к поставщикам старше 30 дней (раздел «Ошибки») и события каналов, полученные больше 30 дней назад (раздел «Диалоги»).
- Задачи каналов (раздел «Диалоги»): `webhook.process` — прочитать сохранённое событие канала (минута на попытку, повторы по умолчанию), `media.fetch` — скопировать файл вложения (одна задача на файл за раз: `policy: 'exclusive'` по id вложения), `message.send` — отправить исходящее (до пяти повторов, от 10–20 с до 160–320 с). Данные этих задач — только UUID записей.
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
- Группа «Поиск»: время на запрос к поставщику (3–120 с, по умолчанию 15), одновременных запросов к поставщику (1–10, 2), предел размера ответа (1–256 МиБ, 32), запросов к поставщикам на один поиск (1–30, 6), срок кеша поиска (0–60 мин, 5; 0 — без кеша), предложений для AI (1–20, 8). Первые три действуют в каждом запросе к поставщику (раздел «Поставщики»), запросы на поиск и срок кеша — в поиске (раздел «Поиск»), предложения для AI прочитает этап 4. Группа «Бизнес»: курс сома — сомов за единицу USD, EUR, RUB, KZT (у каждой валюты свой курс или никакого; от 0,0001 до 10 000, не больше четырёх знаков после запятой); по умолчанию курсов нет: справочную цену в сомах поиск покажет только для валюты с курсом. Группа «WhatsApp»: разрешённые номера (`whatsapp.allowedNumbers`) — до 20 номеров в международном формате, хранятся цифрами без `+` (`996555123456`; `PhoneNumberSchema` и `normalizePhoneNumber` в `packages/contracts/src/phone-numbers.ts`), каждый один раз; по умолчанию список пуст (раздел «Диалоги»). В форме админки номера вводятся по одному в строке, с `+`, пробелами, скобками и дефисами; повтор убирается, строка, которая не номер, называется по её номеру. Остальные группы спецификации (AI, темп ответа, сторож и другие) добавят их части и этапы.
- В базе — только изменённые значения: `settings` (`key`, `value` jsonb, `updated_by`, `updated_at`) и журнал `settings_history` (`old_value` и `new_value`, NULL — сохранённого значения не было или оно удалено, то есть действует значение по умолчанию; `manager_id`, `created_at`). Изменение — одна короткая транзакция: запись значения и строки журнала вместе, под той же блокировкой, что и действия раздела «Менеджеры»; под ней администратор проверяется заново, а изменения настроек записываются по одному, поэтому старое значение каждой строки журнала — ровно то, что сохранило изменение перед ней. Изменение, после которого действующее значение то же (то же значение ещё раз, значение по умолчанию, когда ничего не сохранено, сброс несохранённого), ничего не пишет.
- Чтение — `SettingsService.get(ключ)` (`apps/api/src/settings/`, в web и в worker, один на процесс): сохранённое значение или значение по умолчанию. Процесс читает таблицу целиком не чаще раза в 30 с (`SETTINGS_CACHE_MS`). Когда 30 с прошли, вызов сразу получает прочитанное раньше, а новое чтение идёт в фоне — пока прочитанному меньше 60 с; до первого удачного чтения и после более долгого простоя вызовы ждут чтения (все — одного и того же). Поэтому изменение из админки действует во всех процессах на вызовы, сделанные не раньше чем через минуту после него. Сохранённое значение, которое больше не проходит схему (код изменился), заменяется значением по умолчанию, и в журнале один раз появляется `stored setting ignored: …` с ключом и кодом проблемы; ключ, которого код не знает, не читается. Если база не ответила, остаются прежние значения (до первого чтения — значения по умолчанию), в журнале — `settings could not be read; …`, следующая попытка — через 30 с.
- API — только для `admin` (остальным 403 `FORBIDDEN`), с проверкой `Origin` и сессии, как у остальных маршрутов: `GET /api/settings` (каждая настройка: `key`, `group`, `value` — действующее, `default`, `overridden`, `storedValueIgnored`, `input`, `updatedAt`, `updatedBy` — имя администратора), `PUT /api/settings/:key` (`{ value }` → настройка и `changed`; значение вне схемы — 400 `VALIDATION_FAILED` с путями внутри `value`), `DELETE /api/settings/:key` (сброс к значению по умолчанию), `GET /api/settings/history?before=…&limit=…` (новые сначала, по 50, не больше 200; `nextBefore` — для следующей страницы; имя администратора). Неизвестный ключ — 404 `SETTING_NOT_FOUND`. В журнал пишутся `setting changed` (действие, ключ, `actorId`) и `setting change refused`; значения — в `settings_history`.
- В админке — раздел «Настройки» (пункт меню только у `admin`): настройки по группам с действующим значением, значением по умолчанию, кем и когда изменены; «Изменить» открывает форму с проверкой по схеме, «Сбросить» возвращает значение по умолчанию; ниже — журнал изменений с подгрузкой старых записей.

## Ошибки

- Раздел «Ошибки» админки — только для `admin`: вкладка «Поставщики» (сбои запросов к поставщикам) и вкладка «Задачи» (задачи в очереди `dead-letter`). Сбои доставки сообщений и инструментов AI добавят этапы 3–4 — своими списками рядом. Страница грузится при первом открытии, как остальные разделы (`lazySection`, раздел «Админка»).
- Сбои запросов к поставщикам — таблица `supplier_errors` (миграция `0011_supplier_errors`): поставщик, метод SAMO, код ошибки из общего набора (кроме `no_results` — это пустой ответ, а не сбой), номер ошибки SAMO, HTTP-статус, короткое пояснение транспорта без токена (`SupplierError.detail`), длительность и время. Самого запроса, его параметров и тела ответа в ней нет; управляющие символы пояснения заменяются пробелами. Не пишутся: `no_results`, вызов, отменённый вызывающим, вызов, который так и не ушёл к поставщику, и `timeout` с пометкой `busy` (время вышло в нашей очереди за свободным местом, в том числе у вызова, отправленного после ожидания, — это не сбой поставщика). Пишет `SupplierErrorLog` (`apps/api/src/suppliers/`, в web и в worker): запрос не ждёт записи — сбой кладётся в память и пишется пачкой (до 200 строк одним запросом, одна запись за раз) через секунду или сразу, когда пачка полна; оставшееся записывается при остановке процесса (ожидание — до 5 с). Если база медленная или недоступна, в памяти ждут до 2 000 сбоев, а пачка, которую база не приняла, отбрасывается: запросы к поставщикам идут как раньше, а о непопавших в журнал (в том числе пришедших после остановки журнала, пока worker дорабатывает задачу) — одна строка `supplier failures not recorded` (warn, число `lost`) не чаще раза в минуту и при остановке; строка `supplier request failed` каждого сбоя остаётся в журнале процесса. Хранятся 30 дней: `cleanup.run` удаляет более старые пачками по 5 000 строк, не больше 20 пачек за запуск.
- Задачи в `dead-letter` читаются прямо из таблицы pg-boss (`DeadLetterJobs`, `apps/api/src/queue/dead-letter-jobs.ts`): очередь, откуда задача пришла, время сбоя, число попыток, ошибка последней попытки (`name` и `message`, без стека) и данные — только ключи верхнего уровня (до 10) и значения, которые являются id (id поставщика показывается его названием); остальные значения могут быть персональными и из базы не читаются. «Перезапустить» — `redrive` pg-boss: задача встаёт в свою очередь новой задачей; повторный вызов ничего не делает (`gone`). Если в очереди уже есть задача, которая может быть только одна (синхронизация того же поставщика), перезапуска нет (`conflict`): задача остаётся с пометкой, её можно перезапустить позже, а нетронутую pg-boss удаляет через 7 дней; очереди, которой больше нет, — `unroutable`. «Удалить» удаляет задачу совсем. Оба действия — после подтверждения; в журнале процесса — строки `dead-letter job redriven` и `dead-letter job deleted` с id задачи, очередью, исходом и id администратора.
- API — только для `admin`, с проверкой `Origin` и сессии: `GET /api/errors/summary` (по каждому поставщику — сбоев за сутки без `narrow_range`, его поиск сужает сам, и последний сбой; задач в `dead-letter` всего и по очередям), `GET /api/errors/suppliers?supplierId=&code=&before=&limit=` и `GET /api/errors/jobs?source=&before=&limit=` (новые первыми, по 50, до 200; `before` — `nextBefore` предыдущей страницы: время последней записи в микросекундах и её id), `POST /api/errors/jobs/:id/redrive` → 200 `{ outcome: 'redriven' | 'conflict' | 'unroutable' | 'gone' }`, `DELETE /api/errors/jobs/:id` → 200 `{ deleted }`; id не в формате UUID — 400. Контракты — `packages/contracts/src/error-log.ts`.
- Тексты кодов ошибок поставщиков (короткое название и что делать) — `errorLog.codes` в `apps/admin/src/i18n/ru.ts`. Раздел «Поставщики» (исход синхронизации каталога, `suppliers.outcomes`) и поиск (`search.errorKinds`) называют те же коды своими короткими текстами.

## Диалоги

- Клиенты, диалоги и сообщения (этап 3, часть 1; миграции `0012_conversations` и `0013_conversations_triggers` — триггеры `updated_at`): `customers` (имя, номер цифрами, язык, согласие), `customer_identities` (как канал называет клиента: `phone` — номер, `lid` — скрытый идентификатор WhatsApp; одна запись на канал, вид и значение), `conversations` (один диалог на клиента и канал; режим `ai` или `human`, `open` или `closed`, `preexisting`, ответственный менеджер, время последнего сообщения и последнего сообщения клиента, счётчик непрочитанного), `messages` (направление, автор, тип, текущий текст и прежние версии в `edit_history`, `edited_at`, `deleted_at`, идентификатор сообщения в канале `external_id` — одно сообщение на канал и идентификатор, статус, причина сбоя, `occurred_at` — время по часам канала), `attachments` (файлы сообщения по порядку; `pending`, пока `media.fetch` не скопирует файл, затем `stored` с ключом хранилища или `failed`) и `channel_events` (события каналов как пришли, одно на канал и идентификатор события; хранятся 30 дней, `cleanup.run` удаляет более старые пачками по 5 000 строк, не больше 20 пачек за запуск). Канал пока один — `whatsapp`; новый канал — миграция, расширяющая проверки (`CHECK`) столбцов `channel`.
- **Разрешённые номера.** На этапе 3 к WAHA подключён личный номер владельца, поэтому платформа имеет дело только с номерами из настройки `whatsapp.allowedNumbers` (раздел «Настройки»); пустой список — не обрабатывается ни один чат. Проверка — `ContactAllowList` (`apps/api/src/conversations/contact-allow-list.ts`): контакт WhatsApp допускается, только если среди его идентификаторов есть номер из списка; LID без номера не допускается. Список читается через `SettingsService`, поэтому изменение действует примерно через минуту; если база не ответила до первого чтения, действует пустой список. Канал проверяет список сам там, где приходит событие, до записи чего-либо (части 2–3 этапа 3: другие чаты, группы, статусы, каналы и рассылки не сохраняются, не попадают в журнал с текстом или номером, не ставятся в очередь и остаются без ответа); `ConversationsStore` проверяет ещё раз и для контакта не из списка ничего не пишет (`refused`).
- `ConversationsStore` (`apps/api/src/conversations/conversations-store.ts`, в web и в worker): `recordInbound` — сообщение клиента: клиент находится по любому известному идентификатору (новые добавляются), диалог создаётся в режиме `ai` (у контакта `preexisting` — `human`), сообщение с файлами пишется один раз (повтор события — `duplicate`, без изменений); новое сообщение открывает закрытый диалог, двигает время диалога только вперёд (события приходят в любом порядке) и прибавляет единицу к непрочитанному. `recordFromPhone` — сообщение, написанное менеджером с телефона: хранится как отправленное менеджером, диалог переходит в `human`, неотправленные ответы AI отменяются (`cancelled`); непрочитанное и время сообщения клиента не меняются; диалог, начатый с телефона, сразу менеджерский. Каждая запись — одна короткая транзакция без внешних вызовов; идентификаторы клиента блокируются (`pg_advisory_xact_lock`), поэтому два первых сообщения нового контакта одновременно дают одного клиента и один диалог.
- `MessageChanges` (`message-changes.ts`): правка — новая версия текста становится текущей, прежняя уходит в `edit_history` со временем замены; та же правка ещё раз ничего не меняет, правка старше действующей (пришла поздно) — `stale`; удаление клиентом ставит `deleted_at`, текст остаётся; статус исходящего только растёт (`queued` → `sent` → `delivered` → `read`), `failed` — только до доставки, с причиной до 300 символов; отменённое и входящее не меняются. Изменение сообщения, которого нет в базе, — `missing`, без записи. Как и `ConversationsStore`, `MessageChanges` сверяется с `ContactAllowList` до любой записи: если номера клиента сообщения уже нет в списке, правка, удаление и статус — `refused`, строка не меняется. Причина сбоя будет видна в разделе «Ошибки», поэтому в ней не должно быть номера телефона и текста клиента.
- `ConversationModes` (`conversation-modes.ts`): `takeOver` (менеджер берёт диалог: `human`, назначен он, неотправленные ответы AI отменяются), `returnToAi` (`ai`, без ответственного), `close` (закрыт и прочитан; следующее сообщение клиента открывает его снова), `markRead`. Каждое действие — одна транзакция, которая блокирует строку диалога своим обновлением; повтор ничего не меняет (`unchanged`), нет диалога — `missing`.

- **Каналы (этап 3, часть 2): общий конвейер.** Канал — это `ChannelIntake` в web (приём webhook: подпись, конверт, допуск чата) и `ChannelGateway` в worker (что значит сохранённое событие, новый идентификатор исходящего, отправка, файл вложения), `apps/api/src/channels/`. WhatsApp — только через WAHA: его приём — `WahaIntake` (часть 2), его шлюз появится в части 3; до тех пор в worker шлюзов нет, а интеграционные тесты подключают свой канал (`apps/api/test/support/test-channel.ts`).
- **Приём.** `POST /api/webhooks/:channel` (сейчас — `whatsapp`; другой канал — 404) без сессии и без проверки `Origin` (`@AnyOrigin()`): его защищает подпись. Тело JSON на этом маршруте приходит в обработчик байтами, как пришло (`@RouteConfig({ rawBody: true })`; разборщики тела — в `create-http-app.ts`, на остальных маршрутах разбор прежний), предел — 1 МиБ. Порядок: подпись WAHA (`X-Webhook-Hmac` — HMAC-SHA512 тела в hex, `X-Webhook-Hmac-Algorithm: sha512`, ключ — `WAHA_WEBHOOK_HMAC_KEY`; нет ключа, нет подписи или она неверна — 401, ничего не хранится) → конверт (`id`, `event`, `session`, `payload`) → сессия `default` → вид события (хранятся `message.any`, `message.ack`, `message.edited`, `message.revoked`; `message.reaction` и `session.status` пока отбрасываются) → чат: собеседник (`from`, у своих сообщений — `to`; у удаления — из сообщения `after`) должен быть номером из `whatsapp.allowedNumbers` (`@c.us` или `@s.whatsapp.net`). Группы, статусы, каналы, рассылки, чат по LID (LID разрешённых номеров узнает часть 3), чат неизвестного вида и номер не из списка **отбрасываются**: ответ тот же — 200 `{ ok: true }`, в базе, очереди и журнале ничего, только счётчик `DroppedChannelEvents` — раз в минуту строка `channel events dropped` со счётами по каналу, виду события и причине, без номеров, чатов и текста. Отброшенное событие не стоит ни одного запроса к базе: список читается из кеша настроек. Принятое — одна транзакция: строка `channel_events` (конверт без `me` — номера самого аккаунта — и `environment`; повтор того же `id` события ничего не пишет) и задача `webhook.process`; в журнале — `channel event stored` с нашим id события и видом.
- **Чтение события** (`webhook.process`, `ChannelEventProcessor`): шлюз канала переводит событие в изменения (сообщение клиента, сообщение с телефона, правка, удаление, статус), их записывает слой данных — со своей проверкой списка (вторая линия). Идентификатор сообщения — в одной форме: `canonicalMessageId` (`apps/api/src/channels/whatsapp/waha-ids.ts`) отрезает приставку `true_/false_<чат>_` и участника группы. Сообщению с файлами — задача `media.fetch` на каждый ещё не сохранённый файл. Изменение сообщения, которого нет, ничего не меняет и не повторяется (`missing` в журнале); событие формы, которой шлюз не знает, сразу уходит в «Ошибки» с нашим id события. Событие отмечается `processed_at` в конце: повтор до этого применяет его ещё раз, ничего не удваивая.
- **Файлы** (`media.fetch`, `MediaFetcher`): файл копируется из канала сразу, потоком, в хранилище `FileStorage` (`apps/api/src/files/`); пока S3 нет — каталог `MEDIA_DIR` на сервере (`LocalFileStorage`: запись во временный файл и переименование; ключ — `<канал>/<год>/<месяц>/<id вложения>`, без данных клиента). Не больше 25 МиБ (`MEDIA_MAX_BYTES`) и 15 с на попытку. Файл, которого у канала уже нет, и слишком большой — вложение `failed` с причиной; другой сбой повторяется, последняя попытка тоже отмечает `failed`; без `MEDIA_DIR` — `failed` и задача в «Ошибках». Для контакта не из списка файл не забирается.
- **Исходящие.** `OutgoingMessages.queueReply` (ответ AI — этап 4, ответ менеджера — часть 6): под блокировкой строки диалога, только контакту из списка и только в существующий диалог (система не пишет первой) — сообщение `queued` и задача `message.send` в одной транзакции. Ответ менеджера переводит диалог в `human` и отменяет неотправленные ответы AI; ответ AI в диалог `human` не ставится. `message.send` (`MessageSender`) сначала берёт у канала идентификатор сообщения и сохраняет его в `external_id`: каждая попытка отправляет тот же, а эхо нашей отправки от WAHA (`true_…`) находит его и считается повтором, а не сообщением с телефона. Затем короткая транзакция захвата — строка диалога, потом строка сообщения (тот же порядок, что у `ConversationModes` и сообщения с телефона): дальше идёт только сообщение, всё ещё `queued`; ответ AI в диалоге, который взял менеджер, — `cancelled`; контакт не из списка — `failed`. Отправка — вне транзакции, затем `sent` (и тогда, когда менеджер успел отменить ответ, пока тот уходил: канал его уже получил). Отказ канала навсегда — `failed` и задача сразу в «Ошибках»; другой сбой повторяется, последняя попытка отмечает `failed`. Причина сбоя — фраза о канале, без номера и текста.
- **Темп** (`send-pace.ts`, `SEND_PACE`): не больше 6 исходящих номера в минуту, 20 одному контакту в час и пауза 5–10 с между исходящими одного диалога (стартовые значения, вопрос 7 спецификации; в части 6 станут настройками группы «WhatsApp»). Сообщение сверх предела не ждёт внутри задачи: в той же транзакции захвата ставится новая задача `message.send` со временем старта, когда предел позволит. Время исходящего (`occurred_at`) — момент отправки. Запросы темпа и отмены ответов AI идут по индексам миграции `0014_messages_send_indexes` (`messages (status, occurred_at) WHERE direction = 'out'` и `messages (conversation_id) WHERE status = 'queued'`).
- Переменные: `WAHA_WEBHOOK_HMAC_KEY` — не меньше 32 символов без пробелов (`openssl rand -hex 32`), то же значение получит конфигурация сессии WAHA (часть 3); `MEDIA_DIR` — абсолютный путь. Обе описаны в `.env.example`; в Compose и `deploy.sh` их добавит часть 3 вместе с WAHA и томом для файлов.

## Админка

- `apps/admin` — одностраничное приложение на React 19 и Mantine 9. Все тексты интерфейса — в `apps/admin/src/i18n/ru.ts`; второй язык добавляется вторым файлом с теми же ключами. Клиент API (`src/api/client.ts`) ходит на `/api` того же сайта с cookie сессии и любую неудачу превращает в `ApiRequestError` с `code` — в том числе ответ не в формате API (страница прокси, обрыв связи), поэтому страницы обрабатывают один тип ошибки. Ответ 401 на любой запрос — сессия кончилась: админка забывает менеджера и показывает форму входа, а после входа возвращает на ту же страницу. Ответ 403 `PASSWORD_CHANGE_REQUIRED` или `FORBIDDEN` заставляет заново спросить сервер о менеджере (и перейти к смене пароля или показать «Нет доступа»); разделы только для администратора скрыты из меню остальных и открываются им страницей «Нет доступа». Выход считается выполненным, только когда сервер его подтвердил: при сбое сеанс остаётся открытым, и админка говорит об этом.
- Разделы («Поиск туров», «Менеджеры», «Поставщики», «Настройки», «Ошибки») загружаются отдельными файлами при первом открытии (`lazySection` в `apps/admin/src/app.tsx`; пока файл идёт — индикатор загрузки): вход и главная страница их не ждут, а новый раздел не утяжеляет основной файл. Раздел, который не открылся, не гасит админку (`SectionBoundary` в `apps/admin/src/layout/section-boundary.tsx`): меню остаётся, а на месте раздела — «Админка обновилась — обновите страницу.» с кнопкой «Обновить страницу», если его файла уже нет (вкладка, открытая до выкладки, просит файлы прежней сборки), или короткое сообщение при любой другой ошибке; другой пункт меню открывается заново. Основной файл сборки — около 390 КБ, сборка предупреждает о файле больше 1024 КБ.
- В разработке (`pnpm dev`) админку отдаёт Vite на http://127.0.0.1:5173 и передаёт запросы `/api` на backend (порт 3000) с исходным заголовком `Host` — для браузера это один сайт, как в production, поэтому cookie и проверка `Origin` работают без исключений. Открывайте админку в разработке только по адресу http://127.0.0.1:5173: backend на порту 3000 может отдавать старую сборку из `apps/admin/dist`, оставшуюся от прежнего `pnpm build`, — на неё не смотрите. Войти можно учётной записью из `pnpm create-admin`.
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

- На сервере (Hetzner, Ubuntu 26.04) в `/opt/amin` работает `deploy/compose.yaml`: Caddy — единственный сервис, открытый наружу (HTTPS с сертификатом Let's Encrypt, HTTP только для перенаправления), web и worker из одного образа приложения, миграции отдельным шагом перед ними, PostgreSQL 18.6 с данными в томе `db`. Порт web наружу не открыт. Контейнеры приложения работают с файловой системой только для чтения (кроме `/tmp`), без привилегий Linux; журналы контейнеров ограничены 5 файлами по 10 МБ.
- Caddy (`deploy/caddy/Caddyfile`, образ из `deploy/caddy.Dockerfile` с модулем `caddy-ratelimit`) подставляет свой `X-Request-Id` и свои `X-Forwarded-*` (присланные клиентом не проходят), держит простаивающие соединения к web 60 с (меньше 72 с самого web), ждёт заголовки запроса 10 с и тело 60 с, пока web перезапускается при выкладке — до 30 с повторяет попытку соединения вместо ответа 502, и ограничивает `/api/auth/login` и `/api/auth/password` 30 запросами в минуту с одного адреса — до хеширования пароля; его ответ 429 — в формате ошибки API (`TOO_MANY_ATTEMPTS`).
- Образ приложения (`Dockerfile`) один на все роли: `node dist/main.js` (web, по умолчанию), `node dist/worker.js`, `node dist/migrate.js`, `node dist/create-admin.js`, `node dist/supplier-probe.js` (проверка поставщика, раздел «Поставщики»). Внутри только рабочие зависимости; код принадлежит root, процесс работает от `node` и изменить его не может; `NODE_ENV=production`, `HOST=0.0.0.0`, `ADMIN_DIST_DIR=/app/admin`, `UV_THREADPOOL_SIZE=8`. Пул соединений с базой ждёт ответа на запрос не дольше 20 с и проверяет соединения TCP keep-alive.
- **Первичная настройка** (один раз): скопировать `deploy/setup-server.sh` на сервер и запустить от root с доменом админки (`bash setup-server.sh admin.example.com`). Скрипт ставит Docker и Compose (пакеты Ubuntu; `live-restore` — обновление Docker не останавливает контейнеры), включает автоматические обновления безопасности с перезагрузкой при необходимости в 22:30 UTC (04:30 по Бишкеку) и межсетевой экран (SSH, 80, 443), добавляет swap, создаёт пользователя `deploy` (группа `docker` — то же, что root) и `/opt/amin/.env` со случайным паролем базы, отключает вход по паролю, если у root уже есть SSH-ключ (иначе громко предупреждает). В конце печатает, что внести в GitHub — окружение `production` (Settings → Environments; развёртывание только из `main`): переменную `DEPLOY_HOST`, секреты `DEPLOY_KNOWN_HOSTS` и `DEPLOY_SSH_KEY` (ключ печатается один раз и удаляется с сервера; если вывод потерян до конца, повторный запуск напечатает его снова; если ключ потерян уже после печати — `rm /home/deploy/.ssh/authorized_keys` и запустить скрипт снова, он выдаст новый) — и запись DNS: **только A, без AAAA** (сеть Docker — IPv4: по IPv6 все клиенты были бы для приложения одним адресом, и один мог бы заблокировать вход всем).
- **Выкладка**: каждый push запускает CI — `pnpm check` и `scripts/e2e-smoke.sh` (PostgreSQL в сервис-контейнере, Chrome раннера), сборка обоих образов и запуск образа приложения (миграции, готовность, страница админки). После успешного CI на `main` workflow «Deploy» в задаче `publish` всегда собирает образы этого коммита и публикует их в GitHub Container Registry (`ghcr.io/kubatbek-a/amintravel:<коммит>`, `ghcr.io/kubatbek-a/amintravel-caddy:2.11.7-ratelimit-0.1.0`); задача `deploy` (окружение `production`, токен только на чтение пакетов) выполняется, только если этот коммит всё ещё последний в `main` (иначе в журнале запуска — замечание «not deployed», поэтому повторный запуск старой выкладки не вернёт старую версию). Она сначала проверяет блокировку выкладки на сервере и, если там ещё идёт выкладка, завершается с ошибкой, ничего не загрузив (код 75 получает запущенный вручную `./deploy.sh`); иначе кладёт `compose.yaml`, `caddy/Caddyfile` и `deploy.sh` в `/opt/amin/incoming/` и запускает их `deploy.sh` с обоими образами по хешу (`<имя>:<тег>@sha256:…`): на сервер попадают ровно собранные этой задачей образы, даже если тег в реестре потом перезаписан из другой ветки; на сервере образ получает свой обычный тег, и `.env`, очистка и ручной откат работают с тегами. Вход в реестр — во временную папку настроек Docker, которая удаляется при любом исходе. Пока `DEPLOY_HOST` не задан, «Deploy» только публикует образы. Первая выкладка после настройки сервера, когда в `main` нечего пушить: Actions → Deploy → последний запуск → Re-run all jobs (выкладывает, если его коммит всё ещё последний в `main`). Выкладку, прерванную ночной перезагрузкой (22:30 UTC), — так же перезапустить. Если сервер получает от реестра `denied`: на GitHub в настройках пакета (Package settings → Manage Actions access) добавить репозиторий с правом Read.
- **`deploy.sh`**: одна выкладка за раз (вторая получает код 75); обрыв SSH её не прерывает (журнал — `/opt/amin/deploy.log`); принимает новые файлы, сохранив прежние в `previous/`; проверяет Caddyfile; скачивает недостающие образы (заданный по хешу — именно по хешу); сохраняет копию базы в `backups/` (7 последних, `pg_dump --format=custom`; отказ, если на диске нет места на две); применяет миграции; запускает новые web и worker рядом с работающими в тех же условиях, что и стек (файловая система только для чтения, без привилегий Linux, с `AMIN_RELEASE_CHECK=1`), и ждёт, пока оба станут здоровыми — сломанный релиз отклоняется на этом шаге (остановившийся — сразу), его файлы возвращаются прежними, работающий релиз не затронут; переключает web и worker и, если они не стали здоровыми, возвращает прежний образ и файлы; записывает образы и хеш Caddyfile в `.env` (ручной `docker compose up` не пересоздаёт Caddy зря); пересоздаёт Caddy, если изменились его образ или Caddyfile. Пробный worker с `AMIN_RELEASE_CHECK=1` запускает очередь и регистрирует свой экземпляр (`amin-worker-release-check`), но задач не берёт, расписаний не пишет и задач по ним не создаёт (строка журнала `release check: no jobs taken and no schedules written`): работу во время проверки делает работающий релиз. Ручной откат (`deploy.sh` с образом релиза до части 2 этапа 2): его пробный worker о флаге не знает и во время проверки работает как обычный — берёт задачи и пишет свои расписания. Сервис `db` выкладка не пересоздаёт: его изменения применяются вручную (`docker compose up -d db` в окно обслуживания).
- **Миграции только добавляют**: новая колонка, таблица, индекс. Удаление или переименование — в два релиза (сначала код перестаёт пользоваться старым, затем отдельный релиз его удаляет): так прежний релиз работает на новой схеме, и отклонённый или откатанный релиз не требует отката базы. Миграция остаётся транзакционной (раздел «База данных»). Если выкладка отклонена на шаге миграций, причина — в выводе `migrate` в `deploy.log` (чаще всего — случай с отметкой времени журнала из раздела «База данных»); база при этом не изменена.
- **Вручную**: оператор входит на сервер как root и выполняет команды в `/opt/amin` от пользователя `deploy` (`cd /opt/amin && sudo -u deploy …`), иначе в `backups/` и `previous/` остаются файлы root. Журналы — `sudo -u deploy docker compose logs -f web worker`; первый администратор — `sudo -u deploy docker compose run --rm --no-deps migrate node dist/create-admin.js --email <почта> --name "<имя>"`; откат на прежний образ — `sudo -u deploy ./deploy.sh <образ>`, где прежний образ — второй в `docker image ls ghcr.io/kubatbek-a/amintravel` или образ из предпоследней строки `done:` в `deploy.log` (на сервере хранятся только текущий и прежний образы; к более старой версии — `git revert` в `main`, и новый коммит выкладывается обычным порядком, или вход в реестр с токеном только на чтение пакетов и `./deploy.sh <образ>`); журнал выкладок — `deploy.log` (последние 5000 строк). Код выхода 3 — новая версия работает, но Caddy не поднялся с новой конфигурацией (причина — в журнале): вернуть прежнюю — `sudo -u deploy cp previous/caddy_Caddyfile caddy/Caddyfile`, вписать в `.env` прежний `CADDY_IMAGE` и выполнить `sudo -u deploy docker compose up -d --no-deps caddy`. Восстановление копии базы: сначала сохранить текущую базу (`sudo -u deploy sh -c 'docker compose exec -T db pg_dump -U amin -d amin --format=custom > backups/before-restore-$(date -u +%Y%m%dT%H%M%SZ).dump'`) — иначе всё, что изменилось после копии, пропадёт без возврата; затем `sudo -u deploy docker compose stop web worker`, база пересоздаётся пустой (`sudo -u deploy docker compose exec -T db psql -U amin -d postgres -c 'DROP DATABASE amin WITH (FORCE)' -c 'CREATE DATABASE amin'`) и копия загружается в неё (`sudo -u deploy sh -c 'docker compose exec -T db pg_restore -U amin -d amin --exit-on-error < backups/<файл>.dump'`); затем миграции работающего образа — `sudo -u deploy docker compose run --rm --no-deps migrate` (копия снята до миграций той выкладки, что работает сейчас: без этого шага её код работал бы на прежней схеме и без её очередей), и только потом `sudo -u deploy docker compose start web worker`. Восстановление поверх существующей базы (`--clean`) не годится — оно спотыкается о секционированные таблицы pg-boss. Копии в `backups/` лежат на том же диске, что и база, — это защита от неудачной выкладки, а не резервное копирование (ежедневные копии во внешнее хранилище — этап 2).
- **Локальная проверка стека** без сервера: `docker build -t amin:local .`, `docker build -t amin-caddy:local -f deploy/caddy.Dockerfile deploy`, затем `docker compose -p amin-local --env-file <файл> -f deploy/compose.yaml up -d --wait` с файлом окружения `DOMAIN=localhost`, `POSTGRES_PASSWORD=<буквы и цифры>`, `APP_IMAGE=amin:local`, `CADDY_IMAGE=amin-caddy:local`, `HTTP_PORT=8080`, `HTTPS_PORT=8443`: админка открывается на https://localhost:8443 с тестовым сертификатом Caddy (для `pnpm e2e` — `E2E_IGNORE_HTTPS_ERRORS=1`). Имя проекта `amin-local`, чтобы не задеть базу разработки (проект `amin`). Проверять собранную админку локально — в Chrome: Safari по директиве CSP `upgrade-insecure-requests` переводит загрузки с `http://localhost` на HTTPS.

## Секреты

Файлы `.env` и `connections.md` не попадают в Git. Реальные токены и ключи нельзя вставлять в код, тесты, документы и сообщения коммитов.
```

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `pnpm test`

Expected: PASS. `Test Files  132 passed (132)` и `Tests  1838 passed (1838)`.

- [ ] **Step 5: Прогнать все проверки и проверку в браузере**

Run: `pnpm check`

Expected: код выхода 0; `Test Files  132 passed (132)` и `Tests  1838 passed (1838)`.

Собранный сервер в настоящем браузере (нужен Google Chrome и запущенная база, `pnpm db:up`): разбор тела запросов изменился (Task 4), и вход должен работать как прежде.

Run: `pnpm build && bash scripts/e2e-smoke.sh`

Expected: код выхода 0; строки `migrate: "applied":15`, `admin served: 1`, `page: 200 text/html; charset=utf-8`, `api 404: 404 application/json; charset=utf-8`, `e2e exit: 0 3 passed`, `web exit: 0`, `error lines: 0`.

- [ ] **Step 6: Записать переносы из части 2 в README этапа**

Решения итоговой проверки плана части 2, отнесённые к более поздним частям, попадают в README этапа вместе с кодом: подраздел «Переносы из части 2» встаёт сразу после «Переносы из части 1».

Run:

```bash
node - <<'EOF'
const fs = require('node:fs');
const file = 'docs/superpowers/plans/2026-10-09-stage-3/README.md';
const text = fs.readFileSync(file, 'utf8');
const section = `### Переносы из части 2 (проверка плана)

Решения, принятые при проверке плана части 2 и отнесённые к более поздним частям:

- **Часть 3.** Шлюз WAHA: любая ошибка \`interpret\`, \`newMessageId\`, \`send\` и \`fetchMedia\` не содержит номера, чата, текста и адресов WAHA (конвейер оборачивает чужие ошибки в \`ChannelCallError\`, но свои классы \`ChannelEventShapeError\`, \`ChannelSendError\` и \`MediaUnavailableError\` пропускает как есть — их тексты пишет шлюз). Тест на тексты ошибок шлюза.
- **Часть 3 (проверка остановки).** Вызовы канала одной задачи \`message.send\` делят один срок 10 с, а запрос файла — 15 с; полный срок задачи вместе с базой и порядок остановки с \`stop_grace_period\` 20 с измерить на настоящем шлюзе.
- **Часть 3 (маршрут).** Защиты от повтора старой подписанной доставки нет: повтор отсекается только по \`channel_events (channel, source_id)\`, а очистка через 30 дней удаляет строку. Вред небольшой (правки сравниваются по времени, сообщения — по \`external_id\`). Либо отбрасывать конверт со \`timestamp\` старше 7 суток причиной \`stale\`, либо закрыть маршрут снаружи в Caddy.
- **Часть 4.** Если канал взял сообщение, а запись \`sent\` не прошла (база недоступна, worker убит между вызовами), сообщение остаётся \`queued\` и уйдёт снова с тем же \`external_id\`. Проверить на живом номере, что повтор \`send\` с тем же id не даёт второго сообщения; если даёт — состояние \`sending\` до вызова канала.
- **Часть 5.** События одного сообщения могут обгонять друг друга: временный сбой \`message.any\` откладывает событие на 5–40 с, а правка или статус за это время получают \`missing\` и больше не повторяются. Сверка части 5 их не восстанавливает — либо повторять \`missing\` один раз, если событие моложе 2 минут.
- **Часть 5 (или этап с решением о сроке хранения).** Очистка \`*.part\` старше суток в \`MEDIA_DIR\` (остаются после SIGKILL во время записи) и удаление файла вместе со строкой \`attachments\`; \`remove\` хранилища пока нигде не вызывается.
- **Часть 6.** Файлы вложений отдаются с \`X-Content-Type-Options: nosniff\` и \`Content-Disposition: attachment\` (кроме изображений из белого списка); тип — из белого списка, а не из \`mimeType\` события или шлюза как есть.

`;
const marker = '## 5. Учесть из этапов 1 и 2';
if (text.split(marker).length !== 2 || text.includes('### Переносы из части 2')) throw new Error('README этапа не такой, как ожидалось');
fs.writeFileSync(file, text.replace(marker, section + marker));
EOF
git diff --stat docs
```

Expected: код выхода 0; изменён один файл `docs/superpowers/plans/2026-10-09-stage-3/README.md` (около 12 добавленных строк).

- [ ] **Step 7: Коммит**

```bash
git add apps/api/src apps/api/test README.md docs/superpowers/plans/2026-10-09-stage-3/README.md
git commit -m "feat(channels): the worker runs webhook.process, media.fetch and message.send; docs" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Run: `git status --short`

Expected: пустой вывод.
