# Этап 3, часть 6. Админка: диалоги — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

> **Правки после проверки (только текст плана, без прогона):** M1, M2, m1–m5, m7 (комментарий), m8, m9 (комментарии), m10 внесены в текст; m6, m7, m9 — ещё и пункты «Переносов из части 6» в README этапа. Тесты не добавлялись (m8 дополняет существующий тест), поэтому числа тестов и файлов (таблица, шаги 4–5) не менялись — посчитано после проверки, не прогонялось.

**Goal:** Менеджеры ведут WhatsApp из админки. Раздел «Диалоги» (у всех вошедших менеджеров): списки «Открытые», «Мои», «Ждут менеджера», «Закрытые» с непрочитанным, режимом, ответственным и пометками; переписка с подгрузкой ранних сообщений, пометками «изменено» (прежние версии раскрываются), «удалено клиентом», реакцией, файлами, статусами, удержанием «ждёт канала» и причиной сбоя; ответ менеджера — через ту же очередь `message.send` с её темпом, арендой и проверкой списка, и только номеру из списка; «Взять себе», «Вернуть AI», «Закрыть диалог»; открытый диалог отмечается прочитанным. Всё обновляется само: база объявляет каждое изменение (`LISTEN/NOTIFY`), web передаёт его вошедшим вкладкам по WebSocket — только вид и UUID, данные идут через API с проверкой сессии. Оповещения каналов — по этим событиям и уведомлением браузера; новое сообщение клиента — уведомлением браузера, пока вкладка в фоне. Темп номера и «печатает» — настройки группы «WhatsApp». Сбои доставки — вкладка «Доставка» раздела «Ошибки». Заодно закрываются переносы, отнесённые к части 6: сортировка и индексы списков, тип и заголовки скачивания файлов, общий темп нескольких worker, чтение списка через транзакцию захвата, снятие «печатает» у ответа, забранного менеджером, тест двух первых захватов, порядок сообщений диалога (и отпущенных сторожем), сообщение формы настройки, опрос «WAHA не отвечает».

**Architecture:** База — миграции `0017_conversation_lists` (drizzle-kit: индексы `conversations` по статусу, по ответственному, ждущих менеджера) и рукописная `0018_change_notifications` (функции и триггеры `*_notify_change` на `conversations`, `messages`, `attachments`, `channel_watch`: `pg_notify('amin_changes', JSON)` при фиксации, без изменений, которые ничего не показывают). Web: `ChangeListener` (отдельное соединение `LISTEN`, переподключение, `resync`) и `RealtimeServer` (`ws` на `upgrade` HTTP-сервера web, путь `/api/events`, проверка `Origin` как у `SameOriginGuard` с доверенным прокси, cookie сессии, пинг и перечитывание сессии раз в 30 с, до 10 вкладок на менеджера) в `apps/api/src/realtime/`; `ConversationsReader` и `ConversationsController` (`/api/conversations…`), `AttachmentsController` (`/api/attachments/:id`) в `ConversationsAdminModule` (только web); `DeliveryFailures` и `GET /api/errors/deliveries`. Отправка: `paceOfSettings` (`send-pace.ts`), `MessageSender` — порядок диалога, `pg_advisory_xact_lock` темпа, `ChannelGateway.abandon` (`WahaGateway`: `stopTyping`, `offline`), список через `tx`; `SettingsService.current(key, executor?)`, `ContactAllowList(…, executor?)`. Контракты — `conversations.ts`, `realtime.ts`, `deliveries.ts`. Админка — `apps/admin/src/pages/conversations-page.tsx`, `conversation-page.tsx`, `apps/admin/src/conversations/`, `apps/admin/src/realtime/` (соединение, хук, уведомления), вкладка `error-log/delivery-failures-tab.tsx`.

**Tech Stack:** то же, что в частях 1–5 (Node.js 24, TypeScript 6, NestJS 12 на Fastify 5, zod 4, Drizzle 0.45 и PostgreSQL 18, pg-boss 12, Vitest 5, React 19, Mantine 9, TanStack Query 5, React Router 8). Новая зависимость backend — `ws` 8.22.0 (и `@types/ws` 8.18.2): обе версии уже есть в `pnpm-lock.yaml` (их тянет `happy-dom`), поэтому `pnpm install` их не скачивает. WebSocket в браузере — встроенный.

**Spec:** `docs/superpowers/specs/2026-10-05-travel-platform-design.md` — раздел 4 «Настройки» (группа «WhatsApp»: пределы исходящих), 7 «Передача менеджеру», 8 «Общее» (`failed` и «Ошибки»), «WhatsApp — шлюз WAHA» (правка — «изменено» с прежними версиями, удаление — «удалено клиентом»; темп), 9 «Админка» (раздел «Диалоги»; уведомления браузера; HTTP API `GET /conversations`, `GET /conversations/:id/messages`, `POST /conversations/:id/messages`, `takeover`, `return-to-ai`, `close`; «WebSocket»: события `message.created`, `message.updated`, `message.status`, `conversation.updated`, `channel.status`, соединение требует действующей сессии), 11 «Сбои», 12 «Безопасность». Общий план этапа: `docs/superpowers/plans/2026-10-09-stage-3/README.md` — решения владельца 1–4, раздел 3 (строки «Обновления в админке», «Темп», «Порядок», «Режим диалога»), 4 (часть 6; «Переносы из частей 1, 2, 3 и 5» — пункты «Часть 6»), 5, 7 («Запросы админки», «WebSocket»), 8.

**Откуда взят код плана.** Текст плана написан сразу с полным кодом каждого файла, по `main` 2b9d768 (`docs/superpowers/PROCESS.md`); код не собирался отдельно до плана. Затем план применён **один раз** к чистой копии `main` 2b9d768 задача за задачей (`apply-step.mjs`: файлы — ровно как в блоках кода плана, команды — как написаны); строки `Tests`, `Test Files` и описания падений ниже — из этого прогона; после каждой задачи `pnpm check` завершался с кодом 0, после задачи 12 — `pnpm build` и `bash scripts/e2e-smoke.sh` без замечаний. Отступления прогона: (1) машина в части прогона была перегружена чужими процессами (база в Docker отставала по часам до 15 минут, вход scrypt — до 900 с), поэтому в задачах 6, 7 и 8 строка «тесты падают» для всего набора посчитана арифметикой: падения своего файла сняты отдельным прогоном этого файла (`pnpm vitest run <файл>`), а число остальных — из предыдущей задачи; в прогонах `pnpm check` задач 5 и 6 под той же нагрузкой упали только тесты времени других файлов (`updated_at`, вход, синхронизация каталога) — каждый из них прошёл при повторе отдельно, остальная часть проверки (типы, линтер, формат, сборка) — с кодом 0; с задачи 7 нагрузка ушла и проверки шли целиком. (2) Поправки текста плана после шага «тесты падают» (поведение тестов не меняют): `beforeAll` без `async` в `settings-in-transaction.int-spec.ts` (линтер `require-await`), `ROLLBACK` перед возвратом соединения в тесте блокировки темпа (иначе упавший тест оставлял транзакцию открытой), счётчик позиций вложений в `attachments-api.int-spec.ts`, идентификатор вложения без промежуточной константы (`no-useless-assignment`), `Buffer#toString` вместо `String(data)` в `realtime.int-spec.ts` (`no-base-to-string`). До части — `Tests  2132 passed (2132)` и `Test Files  153 passed (153)`, последняя миграция `0016_channel_watch`; шаг 1 задачи 1 проверяет, что заменяемые целиком файлы — те же. Если результат команды отличается от указанного — это расхождение плана с реальностью: остановитесь и сообщите. Для шагов «тесты падают» главное — какие тесты падают и почему. Ни один шаг не обращается к настоящему WAHA или WhatsApp: тесты используют тестовый канал (`apps/api/test/support/test-channel.ts`), подставной клиент WAHA и поддельный адрес WAHA (`http://127.0.0.1:9`); ключи — выдуманные строки; WebSocket тестов — `ws` к своему же web на 127.0.0.1 или подставной класс в happy-dom.

**Решения части 6** (общий план задаёт направление; подробности выбраны здесь, легко поменять):

| Что | Значение | Где |
| --- | --- | --- |
| Разбиение | двенадцать задач: индексы и объявления базы; настройки темпа и тексты; список через транзакцию; отправка (темп из настроек, порядок, блокировка, `abandon`); API «Диалогов»; файлы; WebSocket; API сбоев доставки; раздел «Диалоги» в админке; живые обновления и уведомления; вкладка «Доставка»; переносы интерфейса и документация | — |
| Откуда берутся события | триггеры базы, а не код каждого писателя: `ConversationsStore`, `MessageChanges`, `ConversationModes`, `OutgoingMessages`, `MessageSender`, `MediaFetcher`, сторож и сверка пишут в разных процессах; триггер видит каждую запись, и `pg_notify` уходит только при фиксации (откат не объявляется, повтор в одной транзакции сливается). Объявляются только изменения, которые админка показывает: столбцы аренды, «печати» и `external_id` молчат, `checked_at` сторожа тоже | `0018_change_notifications.sql` |
| Что несёт событие | вид и UUID (`conversationId`, `messageId`, автор сообщения — чтобы сказать о новом сообщении клиента), без номера, имени и текста; админка читает данные через API, где сессия и роль проверяются как всегда. Неизвестная форма объявления не передаётся (`RealtimeEventSchema`) | `realtime.ts`, `change-listener.ts` |
| Кому | всем вошедшим менеджерам, которым не нужно сменить пароль: «Диалоги» и оповещения видят обе роли (решение 6 части 5). Таблица `AUDIENCE` по видам — чтобы будущие события (заявки) получили свои роли | `realtime-server.ts` |
| Подключение | `GET /api/events` с `Upgrade` на том же HTTP-сервере web (через Caddy — как обычный запрос; в разработке — прокси Vite с `ws: true`). Отказ — обычным HTTP-ответом: 404 другой путь, 403 чужой `Origin` или его нет, 401 нет сессии, 403 нужна смена пароля, 429 больше 10 вкладок менеджера, 503 остановка. Клиент ничего не присылает: сообщение закрывает соединение (1003); предел кадра — 1 КиБ | `realtime-server.ts`, `request-origin.ts` |
| Конец сессии | раз в 30 с: пинг (не ответил на прошлый — обрыв) и `findActive` сессии; кончилась или менеджер отключён — закрытие 4401, нужна смена пароля — 4403, роль сменилась — применяется к событиям. Админка после 4401/4403/4429 не переподключается; после трёх отказов подряд спрашивает, кто вошёл | `realtime-server.ts`, `realtime-connection.ts` |
| Разрыв | админка: переподключение через 1 с, затем вдвое дольше, до 30 с; после восстановления перечитывает «Диалоги» и оповещения. Сервер: соединение `LISTEN` потеряно — снова через 1 с … 30 с, после каждого подключения всем вкладкам `resync`. В шапке админки — «Нет связи: обновления придут, когда она вернётся» | `use-realtime.ts`, `change-listener.ts` |
| Списки | `open` (все открытые), `mine` (открытые, назначенные мне), `attention` (ждут менеджера), `closed`; новые первыми по `last_message_at desc, id desc`, по 50, курсор — время в микросекундах и id (как «Ошибки»), без `OFFSET`; строка без `last_message_at` не показывается (перенос части 1: столбец не делается `NOT NULL` — тесты частей 1–5 пишут диалоги без него). Индексы: `(status, last_message_at, id)`, `(assigned_manager_id, last_message_at, id)`, частичный `(last_message_at, id) WHERE attention IS NOT NULL` | `conversations-reader.ts`, `schema.ts`, `0017` |
| Номер, убранный из списка | его диалог остаётся виден (это хранимые данные) с пометкой «Номер не в списке» (`listed`, по списку как он хранится сейчас — `SettingsService.current`), поле ответа выключено, сервер отвечает 409 `CONVERSATION_NOT_LISTED` | `conversations-reader.ts`, `conversations.controller.ts` |
| Ответ менеджера | `OutgoingMessages.queueReply` (часть 2) — под блокировкой диалога, только контакту из списка, `queued` и задача `message.send` в одной транзакции; до 4 096 символов, пробелы по краям убираются; диалог — `human`, назначается писавший, если никто не назначен (взять у другого — только «Взять себе»), пометка `attention` снимается, неотправленные ответы AI отменяются. Без WAHA на сервере — 409 `CONVERSATION_CHANNEL_NOT_CONFIGURED` (иначе сообщение висело бы `queued`, а задача уходила бы в «Ошибки») | `conversations.controller.ts`, `outgoing-messages.ts` |
| Прочитано | открытый в видимой вкладке диалог с непрочитанным отмечается (`POST …/read`) — и при каждом новом сообщении клиента, пока он открыт; неудачная отметка не повторяется сама | `conversation-page.tsx` |
| Файлы | `GET /api/attachments/:id`, любой вошедший менеджер, только `stored`; JPEG, PNG, WebP, GIF — `inline`; аудио (OGG, MPEG, MP4, AAC, AMR), видео (MP4, 3GPP), PDF — своим типом, `attachment`; остальное (SVG, HTML, неизвестное) — `application/octet-stream`, `attachment`; всегда `nosniff` и `Content-Security-Policy: default-src 'none'; sandbox`; имя файла без управляющих символов, кавычек и слешей, ASCII-копия и `filename*` (RFC 5987). Файла нет в хранилище — 404, не обрыв | `attachments.controller.ts` |
| Темп | настройки группы «WhatsApp»: исходящих в минуту 1–30 (6), клиенту в час 1–120 (20), пауза 0–600 с (5) и случайная добавка 0–600 с (5), минимум «печатает» 0–30 с (2) и предел 0–60 с (8; 0 — без «печатает»; предел меньше минимума читается как минимум); 40 мс на символ и до 1,5 с случайно — в коде. Значения по умолчанию равны `SEND_PACE` части 2 | `settings.ts`, `send-pace.ts` |
| Несколько worker | темп читается и занимается в транзакции захвата под `pg_advisory_xact_lock(hashtextextended('amin:send-pace:<канал>', 0))`: захваты канала идут по одному (миллисекунды), каждый видит «печатающиеся» сообщения предыдущих | `message-sender.ts` |
| Порядок диалога | захват, который начал бы «печать», ждёт 2 с, а если темп диалога позже — до этого времени (новая задача), пока в диалоге есть раньше записанное исходящее `queued`, ещё не «печатающееся» и не удержанное, записанное не раньше 2 часов назад (перенос части 5: отпущенные сторожем; два ответа менеджера подряд) | `message-sender.ts` |
| Ответ, забранный во время «печати» | задача конца «печати» находит его `cancelled` и, если «печать» кончилась меньше минуты назад, снимает индикатор (`abandon`: `stopTyping`, `offline`) — только номерам клиента из списка; сбой — строка журнала. Забранный до начала «печати» — ничего | `message-sender.ts`, `waha-gateway.ts` |
| Список в захвате | `SettingsService.current(ключ, tx)`, `ContactAllowList.admits/listedNumbers(…, tx)`: `MessageSender`, `OutgoingMessages`, `MessageChanges.recordEdit` читают список через свою транзакцию; прочитанное так не кешируется (транзакция может откатиться) | `settings.service.ts`, `contact-allow-list.ts` |
| Оповещения | по событию `channel.status` (смена состояния сессии, ограничения, перезапуска, удержанных сообщений) и раз в 5 минут (то, что меняет только время: «сторож молчит»); новое оповещение, пока вкладка в фоне, — уведомление браузера | `use-alerts.ts`, `channel-alerts.tsx` |
| Уведомления браузера | разрешение — кнопкой «Включить уведомления» в «Диалогах» (браузер спрашивает только после нажатия); только пока вкладка в фоне; без имени и текста клиента («Новое сообщение клиента — откройте раздел «Диалоги»»), щелчок открывает диалог | `notifications.ts`, `use-realtime.ts` |
| Сбои доставки | `GET /api/errors/deliveries` (только `admin`): исходящие `failed`, новые первыми, по 50; когда, диалог и клиент, кто писал, причина; без текста | `delivery-failures.ts` |
| Не в этой части | системное сообщение о смене режима, звук уведомления, трассировка хода AI (этап 4); расшифровка голосовых (этап 5); проверки на живом номере и на сервере — в «Переносах из части 6» | — |

**Вопросы владельцу** (выполнение идёт с указанным значением по умолчанию):

1. Раздел «Диалоги» и ответ из админки — у обеих ролей (`manager` и `admin`), как в спецификации (раздел 9: роль `manager` — «диалоги»). По умолчанию: так.
2. Диалог номера, убранного из списка «Разрешённые номера», остаётся виден в «Диалогах» с пометкой «Номер не в списке»; ответить из админки нельзя. Альтернатива — скрывать такие диалоги. По умолчанию: показывать.
3. Ответ менеджера назначает диалог ему, если диалог ничей; диалог другого менеджера остаётся за тем (взять — только «Взять себе»). По умолчанию: так.
4. Уведомления браузера — без имени и текста клиента (экран могут видеть другие); звука нет до этапа 4. По умолчанию: так.
5. Темп по умолчанию — значения части 2 (6 в минуту, 20 клиенту в час, пауза 5–10 с, «печатает» 2–8 с); менять в «Настройках» после проверки части 4. По умолчанию: так.
6. Файлы клиентов (кроме картинок JPEG, PNG, WebP, GIF) открываются только скачиванием. По умолчанию: так.

**Сколько тестов проходит после каждой задачи.** До части — `Tests  2132 passed (2132)` и `Test Files  153 passed (153)` (`main` 2b9d768). Числа — из прогона плана:

| После задачи | `Tests` и `Test Files` |
| --- | --- |
| 1 | 2138 и 154 |
| 2 | 2150 и 154 |
| 3 | 2154 и 155 |
| 4 | 2163 и 156 |
| 5 | 2176 и 158 |
| 6 | 2181 и 159 |
| 7 | 2209 и 162 |
| 8 | 2212 и 163 |
| 9 | 2223 и 164 |
| 10 | 2230 и 165 |
| 11 | 2232 и 166 |
| 12 | 2236 и 168 |

**Часть готова, когда** все двенадцать задач закоммичены, `pnpm check` из корня завершается с кодом 0, а `pnpm build && bash scripts/e2e-smoke.sh` — без замечаний.

## Global Constraints

Правила этапа 1 (разделы Global Constraints планов частей 1–7 и разделы 10–11 общего плана этапа 1), этапа 2, частей 1–5 этапа 3 действуют полностью. К ним добавляются:

1. **Только хранимое и только из списка.** Админка показывает только то, что лежит в базе (а там только номера списка); WAHA о чатах и контактах ни один маршрут части не спрашивает. Ответ менеджера — только через `OutgoingMessages` и `message.send` (очередь, темп, аренда, проверка списка «как сейчас» в захвате), только номерам клиента из списка.
2. **WebSocket закрыт по умолчанию.** Соединение — только со страницы своего сайта (`Origin`) и с cookie действующей сессии; менеджер, которому нужно сменить пароль, не подключается; сессия перечитывается раз в 30 с. Событие — только вид и UUID; данных другой роли, чем им положено, не несёт ни одно событие и ни один маршрут.
3. **Ни номера, ни чата, ни текста** — в журнале, в объявлениях базы, в событиях WebSocket, в текстах ошибок и в уведомлениях браузера. Причина сбоя доставки — фраза о канале из `messages.error`.
4. **Транзакции короткие, без вызовов наружу**: `abandon` и все вызовы WAHA — вне транзакций; блокировка темпа — `pg_advisory_xact_lock` внутри короткой транзакции захвата.
5. **Тесты не трогают ни WAHA, ни WhatsApp, ни сеть наружу, ни `.env`:** тестовый канал, подставной клиент WAHA, адрес WAHA `http://127.0.0.1:9`; свои номера (`9967…`, `9968…` со случайным хвостом); каждый файл убирает своих клиентов, диалоги, задачи `message.send`, строки `channel_watch` и настроек; диалоги и сбои тестов списков датируются 2099 годом, чтобы стоять первыми.
6. **Миграции только добавляют. Instagram нет.** Новая зависимость — только `ws` (и её типы), уже закреплённая в `pnpm-lock.yaml`.

## Review Focus

1. **Кто что видит.** Тесты: Task 7 (`refuses a connection without a session, from another site, at another path, or of a manager who must change the password`, `accepts the site a trusted proxy reports, and nothing else through it`, `closes the connection of a session that ended, and of a manager switched off`, `tells every signed-in manager what changed, by ids only, once it is committed`), Task 1 (`announces a new conversation and its first message, by their ids only`), Task 5 (`needs a session, and no admin role`, `refuses an action sent from another site`), Task 8 (`is for administrators only`, текст сообщения не выдаётся).
2. **Ответ только через очередь и только из списка.** Тесты: Task 5 (`queues a reply of the manager: …`, `refuses a reply to a contact not on the list, …`), Task 3 (`queues a reply with a pool of one connection: …`), Task 9 (`offers no reply to a contact off the allow-list`).
3. **Файлы.** Тесты: Task 6 (`serves a stored image in place, as its type, never sniffed nor run`, `offers any other file as a download under its own name, and a type off the lists as bytes`).
4. **Темп и порядок.** Тесты: Task 4 (`reads and takes the pace of the number under one lock, so that workers count each other`, `sends the replies of a conversation in the order they were written`, `types once and sends once when two first attempts run at once`, `stops the typing of a reply a manager took while the customer saw it`).
5. **Живые обновления.** Тесты: Task 1 (каждый вид объявления; откат не объявляется), Task 7 (`tells the panels to read everything again once its own connection to the database is back`, `tells every tab it goes away when the server stops, and stops at once`), Task 10 (`says when the updates are lost, and reads everything again once they are back`, `does not connect again once the server ended the session, and asks who is signed in`).

---


### Task 1: Индексы списков диалогов и объявления об изменениях

Списки раздела «Диалоги» по индексам (перенос части 1); база сама объявляет каждое изменение того, что показывают «Диалоги» и оповещения, — какой бы процесс его ни сделал.

**Files:**
- Modify: `apps/api/src/db/schema.ts` (весь файл: индексы `conversations_status_last_message_at_idx`, `conversations_assigned_manager_id_idx`, `conversations_attention_idx`)
- Create: `apps/api/drizzle/0017_conversation_lists.sql`, `apps/api/drizzle/meta/0017_snapshot.json`, `apps/api/drizzle/0018_change_notifications.sql`, `apps/api/drizzle/meta/0018_snapshot.json` (создаёт drizzle-kit; `0018` затем пишется руками), `apps/api/src/db/change-notifications.ts`
- Modify: `apps/api/drizzle/meta/_journal.json` (дописывает drizzle-kit)
- Test: `apps/api/test/change-notifications.int-spec.ts`; `apps/api/test/schema.int-spec.ts`, `apps/api/test/migrate.int-spec.ts` (весь файл каждый: три индекса, 19 миграций, четыре триггера `*_notify_change`)

**Interfaces:**
- Consumes (части 1, 5): `conversations`, `messages`, `attachments`, `channel_watch`.
- Produces: `CHANGES_CHANNEL` (`'amin_changes'`); функции `notify_conversation_change`, `notify_message_change`, `notify_attachment_change`, `notify_channel_change` и триггеры `conversations_notify_change`, `messages_notify_change`, `attachments_notify_change`, `channel_watch_notify_change`; уведомление — JSON `RealtimeEvent` (задача 6): `{type: 'conversation.updated', conversationId}`, `{type: 'message.created' | 'message.updated' | 'message.status', conversationId, messageId, author}`, `{type: 'channel.status', channel}`.

- [ ] **Step 1: Убедиться, что основа — та, на которой написан план**

Файлы, которые план заменяет целиком, должны быть такими, как в `main` 2b9d768: иначе замена потеряет чужие правки.

Run:

```bash
while read -r hash file; do [ "$(git hash-object "$file")" = "$hash" ] || echo "ОТЛИЧАЕТСЯ: $file"; done <<'EOF'
a20789ab23373887ec21a2c72cc57c74efaada24 README.md
2f59865735084687101b87844169689e99c07a2c apps/admin/src/alerts/channel-alerts.tsx
f1f918d5023f9b067a90d06f206739bc68e86e76 apps/admin/src/alerts/use-alerts.ts
a8c9e5d8d5280323e6b1a4e47cbd3b952d6feb30 apps/admin/src/api/error-log.ts
44c2d3bc35fc5cec97a0cb059be7ce3abbb2001c apps/admin/src/app.tsx
6198c1dffa83b45107f0caec85698929eb9de217 apps/admin/src/channels/use-whatsapp.ts
81aacce979da3f54cac1d0f99f4ffef25fa8cbdd apps/admin/src/error-log/use-error-log.ts
925c1f2d81c1153af93c84929d7872f6c49086e5 apps/admin/src/i18n/ru.ts
86cdc184ecc528624bb6186fb9448a7188164a29 apps/admin/src/layout/app-layout.tsx
44deacb258b51406733c17a952a26dbefafd65bd apps/admin/src/pages/errors-page.tsx
bd32a6e86c95b44ff5f64d5c1b695dac216824cc apps/admin/src/settings/edit-setting-dialog.tsx
0d74b7352a99c7370a7510805feb18466ba01707 apps/admin/src/test/setup.ts
cd2bedecefba6cf83d6ce73ea3291167dc70e5f5 apps/admin/vite.config.ts
43eede42912e70a9b293edc0092993a27f7a2207 apps/api/package.json
0addee84f7340cfa3c0e614cabc0460fe15fd0e8 apps/api/src/channels/channel-gateway.ts
5f72feb3741af2c8f9dea7f1f8c6570ba17d9ea7 apps/api/src/channels/channels-worker.module.ts
c14b913ef74054a4b12d5f94d887c7069630b132 apps/api/src/channels/message-sender.ts
63fb3bcba24a875fb55166d194431f989622a31b apps/api/src/channels/outgoing-messages.ts
d7ac8454b4d98f20f2cee78b79728dcd324ed8e0 apps/api/src/channels/send-pace.ts
7aa275cc893190c0f6a2532deb2851ba9531e77f apps/api/src/channels/whatsapp/waha-gateway.spec.ts
a7525587cbc0fee313937c3acc7b709e28d8ac20 apps/api/src/channels/whatsapp/waha-gateway.ts
f42bfd6bf717940c50f0f9877a290a46539a5558 apps/api/src/conversations/contact-allow-list.ts
f0e7b420e841fd5761d9fc3c74384f52031a7f1d apps/api/src/conversations/message-changes.ts
16eb5e9e1b569b1a6465af9eed891cdd5933eb2d apps/api/src/db/schema.ts
74638a7749adc548924eddf69f1442e29fd7a45e apps/api/src/error-log/error-log.controller.ts
742fd3146195f70ae6244e6647f1ea9364fba2c1 apps/api/src/error-log/error-log.module.ts
a804d208bdd891a088cc9d520385ab67681b15f2 apps/api/src/settings/settings-store.ts
b7d8b99f3a2ace3c31721cda79fa3321a3876ddb apps/api/src/settings/settings.service.ts
3963bbd52bba141c9af5b656730555b3de3bdaa2 apps/api/src/web.module.ts
fa06a836ce9eb0d88f3c0e86d0f2e3aa4552ca00 apps/api/test/migrate.int-spec.ts
35c7ecc286c17bea408326bbc6d60456bc95fb15 apps/api/test/schema.int-spec.ts
b3845cf3d630a47fff5a402a025082ac38143f54 apps/api/test/support/test-channel.ts
e631552adfa454e3d26f95253c57b39100f961b6 docs/superpowers/plans/2026-10-09-stage-3/README.md
123102041aaacb823324cae13f87c75027a7d8ff packages/contracts/src/index.ts
89166d9313b8503d1ed20f9e875c71a55d77006f packages/contracts/src/settings.spec.ts
74e739818404da2ad5ed593e541e5c48d091fa22 packages/contracts/src/settings.ts
EOF
```

Expected: пустой вывод. Иначе остановитесь и сообщите: изменения части 6 в названных файлах нужно перенести на их действующий текст вручную (они перечислены в «Files» каждой задачи).

- [ ] **Step 2: Написать падающие тесты**

Создайте `apps/api/test/change-notifications.int-spec.ts`:

```ts
import { randomUUID } from 'node:crypto';
import { eq, inArray } from 'drizzle-orm';
import pg from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, inject, it, vi } from 'vitest';
import { loadConfig } from '../src/config/config.js';
import { CHANGES_CHANNEL } from '../src/db/change-notifications.js';
import { createDb, createPool, type Db, withTransaction } from '../src/db/client.js';
import { attachments, channelWatch, conversations, customers, messages } from '../src/db/schema.js';

/** A number of this file: tests of other files never use it. */
const numberOf = () => `9968${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`;

/** The changes the database announces for the admin panels (migration 0018, stage 3 part 6). */
describe('the notifications of changes', () => {
  let pool: pg.Pool;
  let db: Db;
  let listener: pg.Client;
  const received: unknown[] = [];
  const created: string[] = [];

  /**
   * The notifications of the changes committed so far, in order, and only those: a marker sent
   * after them arrives after them, since notifications come in the order of the commits.
   */
  const announced = async (): Promise<unknown[]> => {
    const marker = randomUUID();
    await pool.query('SELECT pg_notify($1, $2)', [CHANGES_CHANNEL, JSON.stringify({ marker })]);
    await vi.waitFor(() => expect(received).toContainEqual({ marker }));
    const all = received.splice(0);
    return all.slice(
      0,
      all.findIndex((entry) => isEqual(entry, { marker })),
    );
  };
  const isEqual = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

  /** A customer and their conversation, written in one transaction as the store writes them. */
  const conversation = async () => {
    const [customer] = await db.insert(customers).values({ phone: numberOf() }).returning();
    created.push(customer!.id);
    const [row] = await db
      .insert(conversations)
      .values({
        customerId: customer!.id,
        channel: 'whatsapp',
        mode: 'ai',
        lastMessageAt: new Date('2026-10-10T08:00:00Z'),
      })
      .returning();
    return row!.id;
  };
  const outgoing = async (
    conversationId: string,
    values: Partial<typeof messages.$inferInsert>,
  ) => {
    const [row] = await db
      .insert(messages)
      .values({
        conversationId,
        channel: 'whatsapp',
        direction: 'out',
        author: 'ai',
        type: 'text',
        text: 'Есть тур в Анталью',
        status: 'queued',
        occurredAt: new Date('2026-10-10T08:01:00Z'),
        ...values,
      })
      .returning();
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
      received.push(JSON.parse(notification.payload ?? 'null'));
    });
    await listener.query(`LISTEN ${CHANGES_CHANNEL}`);
    // What a worker of another file recorded is not this file's.
    await db.delete(channelWatch).where(eq(channelWatch.channel, 'whatsapp'));
    await announced();
  });

  afterEach(async () => {
    if (created.length > 0) {
      await db.delete(conversations).where(inArray(conversations.customerId, created));
      await db.delete(customers).where(inArray(customers.id, created));
      created.length = 0;
    }
    await db.delete(channelWatch).where(eq(channelWatch.channel, 'whatsapp'));
    received.length = 0;
  });

  afterAll(async () => {
    await listener.end();
    await pool.end();
  });

  it('announces a new conversation and its first message, by their ids only', async () => {
    const conversationId = await conversation();
    const [message] = await db
      .insert(messages)
      .values({
        conversationId,
        channel: 'whatsapp',
        direction: 'in',
        author: 'customer',
        type: 'text',
        text: 'Здравствуйте, хочу в Турцию',
        externalId: `test-notify-${randomUUID()}`,
        status: 'received',
        occurredAt: new Date('2026-10-10T08:00:00Z'),
      })
      .returning();

    const events = await announced();

    expect(events).toEqual([
      { type: 'conversation.updated', conversationId },
      {
        type: 'message.created',
        conversationId,
        messageId: message!.id,
        author: 'customer',
      },
    ]);
    // Neither the number nor the text: ids and kinds only.
    expect(JSON.stringify(events)).not.toMatch(/9968|Турци/);
  });

  it('tells a new status from another change of a message, and says nothing of an update that shows nothing new', async () => {
    const conversationId = await conversation();
    const messageId = await outgoing(conversationId, {});
    await announced();

    await db.update(messages).set({ status: 'sent' }).where(eq(messages.id, messageId));
    await db.update(messages).set({ status: 'sent' }).where(eq(messages.id, messageId));
    await db
      .update(messages)
      .set({ sendingUntil: new Date(), typingUntil: new Date(), externalId: randomUUID() })
      .where(eq(messages.id, messageId));
    await db
      .update(messages)
      .set({ reaction: '👍', reactedAt: new Date() })
      .where(eq(messages.id, messageId));

    expect(await announced()).toEqual([
      { type: 'message.status', conversationId, messageId, author: 'ai' },
      { type: 'message.updated', conversationId, messageId, author: 'ai' },
    ]);
  });

  it('tells the alerts too when a message is held for the channel or given back', async () => {
    const conversationId = await conversation();
    const messageId = await outgoing(conversationId, {});
    await announced();

    await db.update(messages).set({ heldAt: new Date() }).where(eq(messages.id, messageId));
    await db.update(messages).set({ heldAt: null }).where(eq(messages.id, messageId));

    const held = [
      { type: 'message.updated', conversationId, messageId, author: 'ai' },
      { type: 'channel.status', channel: 'whatsapp' },
    ];
    expect(await announced()).toEqual([...held, ...held]);
  });

  it('announces a file of a message once it is stored, and not when it is added', async () => {
    const conversationId = await conversation();
    const messageId = await outgoing(conversationId, {
      direction: 'in',
      author: 'customer',
      status: 'received',
      externalId: `test-notify-${randomUUID()}`,
    });
    const [file] = await db
      .insert(attachments)
      .values({ messageId, position: 0, mimeType: 'image/jpeg' })
      .returning();
    await announced();

    await db
      .update(attachments)
      .set({ status: 'stored', storageKey: `whatsapp/2026/10/${file!.id}` })
      .where(eq(attachments.id, file!.id));

    expect(await announced()).toEqual([
      { type: 'message.updated', conversationId, messageId, author: 'customer' },
    ]);
  });

  it('announces what the alerts show of a channel, and not the checks of every minute', async () => {
    await db.insert(channelWatch).values({
      channel: 'whatsapp',
      session: 'WORKING',
      sessionSince: new Date(),
      checkedAt: new Date(),
    });
    await db
      .update(channelWatch)
      .set({ checkedAt: new Date(), reconciledAt: new Date() })
      .where(eq(channelWatch.channel, 'whatsapp'));
    await db
      .update(channelWatch)
      .set({ session: 'FAILED', sessionSince: new Date() })
      .where(eq(channelWatch.channel, 'whatsapp'));

    expect(await announced()).toEqual([
      { type: 'channel.status', channel: 'whatsapp' },
      { type: 'channel.status', channel: 'whatsapp' },
    ]);
  });

  it('announces a change of a conversation once it commits, and nothing of one rolled back', async () => {
    const conversationId = await conversation();
    await announced();

    await db.update(conversations).set({ mode: 'ai' }).where(eq(conversations.id, conversationId));
    await withTransaction(pool, async (tx) => {
      await tx
        .update(conversations)
        .set({ unreadCount: 1 })
        .where(eq(conversations.id, conversationId));
      await tx
        .update(conversations)
        .set({ unreadCount: 2 })
        .where(eq(conversations.id, conversationId));
    });
    await withTransaction(pool, async (tx) => {
      await tx
        .update(conversations)
        .set({ mode: 'human' })
        .where(eq(conversations.id, conversationId));
      throw new Error('rolled back');
    }).catch(() => undefined);

    expect(await announced()).toEqual([{ type: 'conversation.updated', conversationId }]);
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

    expect(result).toEqual({ applied: 19 });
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
    expect(await appliedRows(url)).toEqual([{ count: '19' }]);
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
    expect(await appliedRows(url)).toEqual([{ count: '19' }]);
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
    expect(results).toEqual([{ applied: 19 }, { applied: 0 }]);
    expect(await appliedRows(url)).toEqual([{ count: '19' }]);
  });
});
```

- [ ] **Step 3: Убедиться, что тесты падают**

Run: `pnpm test`

Expected: FAIL. `Test Files  3 failed | 151 passed (154)` и `Tests  4 failed | 2128 passed (2132)`. Файл `change-notifications.int-spec.ts` не загружается — модуля ещё нет (`Error: Cannot find module '../src/db/change-notifications.js'`); в `migrate.int-spec.ts` падают три теста (`expected { applied: 17 } to deeply equal { applied: 19 }`, `expected [ { count: '17' } ] to deeply equal [ { count: '19' } ]`, `expected [ { applied: 17 }, { applied: +0 } ] to deeply equal [ { applied: 19 }, { applied: +0 } ]`), в `schema.int-spec.ts` — список индексов (`expected [ …(62) ] to deeply equal [ …(65) ]`).

- [ ] **Step 4: Схема, миграции и имя канала**

Создайте `apps/api/src/db/change-notifications.ts`:

```ts
/**
 * The channel of PostgreSQL's `LISTEN/NOTIFY` on which the database announces every change of what
 * the «Диалоги» section and the alerts of the channels show (migration 0018: triggers on
 * `conversations`, `messages`, `attachments` and `channel_watch`). A notification is sent when its
 * transaction commits, by whichever process wrote, and names rows by their UUIDs only: its payload
 * is a `RealtimeEvent` of @amin/contracts (`conversation.updated`, `message.created`,
 * `message.updated`, `message.status`, `channel.status`). The web role listens (ChangeListener) and
 * passes the events on to the open admin panels (stage 3, part 6).
 */
export const CHANGES_CHANNEL = 'amin_changes';
```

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
```

Run: `pnpm --filter @amin/api db:generate --name conversation_lists`

Expected: код выхода 0; `24 tables`, строка `conversations 15 columns 5 indexes 2 fks` и `[✓] Your SQL migration file ➜ drizzle/0017_conversation_lists.sql 🚀`.

Сравните `apps/api/drizzle/0017_conversation_lists.sql` с текстом ниже (его выдал drizzle-kit 0.31.11 по этой схеме) — он должен совпасть до символа, кроме перевода строки в конце: drizzle-kit пишет файл без него (например, `diff <(cat apps/api/drizzle/0017_conversation_lists.sql; echo) файл-с-текстом-ниже`). Отличие означает расхождение схемы: остановитесь и сообщите. Миграция только добавляет три индекса к `conversations` (таблица до этапа 6 невелика: обычный `CREATE INDEX` блокирует запись в неё на доли секунды).

```sql
CREATE INDEX "conversations_status_last_message_at_idx" ON "conversations" USING btree ("status","last_message_at","id");--> statement-breakpoint
CREATE INDEX "conversations_assigned_manager_id_idx" ON "conversations" USING btree ("assigned_manager_id","last_message_at","id");--> statement-breakpoint
CREATE INDEX "conversations_attention_idx" ON "conversations" USING btree ("last_message_at","id") WHERE "conversations"."attention" is not null;
```

Run: `pnpm --filter @amin/api db:generate --custom --name change_notifications`

Expected: код выхода 0; `Prepared empty file for your custom SQL migration!` и `[✓] Your SQL migration file ➜ drizzle/0018_change_notifications.sql 🚀`. Появились `apps/api/drizzle/0018_change_notifications.sql` (заглушка) и `apps/api/drizzle/meta/0018_snapshot.json`, в `_journal.json` — запись `0018_change_notifications`.

- [ ] **Step 5: Триггеры объявлений**

Только после команд шага 4 (иначе `--custom` встретит готовый файл и заменит его заглушкой):

Замените содержимое `apps/api/drizzle/0018_change_notifications.sql` целиком на:

```sql
-- Custom migration (`drizzle-kit generate --custom`), written by hand: drizzle-kit does not model
-- functions or triggers. Every change of what the «Диалоги» section and the alerts of the channels
-- show is announced on the channel `amin_changes` (src/db/change-notifications.ts) when its
-- transaction commits — whichever process made it, web or worker, and whatever the path (Drizzle,
-- raw SQL, psql). The web role listens and tells the open admin panels over WebSocket (stage 3,
-- part 6). A notification names rows by their UUIDs only, never a number, a name or a text: the
-- panel reads the rows themselves through the API, which checks the session. A rolled-back
-- transaction announces nothing; one that repeats the same notification announces it once.
CREATE FUNCTION notify_conversation_change() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF OLD IS NOT DISTINCT FROM NEW THEN
      RETURN NULL;
    END IF;
  END IF;
  PERFORM pg_notify(
    'amin_changes',
    json_build_object('type', 'conversation.updated', 'conversationId', NEW.id)::text
  );
  RETURN NULL;
END;
$$;
--> statement-breakpoint
-- A message: `message.created` when stored, `message.status` when its status moves, and
-- `message.updated` when anything else the conversation shows changes. The columns message.send
-- keeps for itself (the lease, the time of typing, the id of the channel) announce nothing: a column
-- the panel shows that is added later must be added to this list. A message held for the channel
-- or given back changes the count of the alerts too (`channel.status`).
CREATE FUNCTION notify_message_change() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  kind text;
  held_changed boolean := false;
BEGIN
  IF TG_OP = 'INSERT' THEN
    kind := 'message.created';
    held_changed := NEW.held_at IS NOT NULL;
  ELSE
    held_changed := OLD.held_at IS DISTINCT FROM NEW.held_at;
    IF OLD.status IS DISTINCT FROM NEW.status THEN
      kind := 'message.status';
    ELSIF (OLD.text, OLD.edited_at, OLD.deleted_at, OLD.reaction, OLD.held_at, OLD.occurred_at,
           OLD.error, OLD.transcript)
        IS DISTINCT FROM (NEW.text, NEW.edited_at, NEW.deleted_at, NEW.reaction, NEW.held_at,
           NEW.occurred_at, NEW.error, NEW.transcript) THEN
      kind := 'message.updated';
    ELSE
      RETURN NULL;
    END IF;
  END IF;
  PERFORM pg_notify(
    'amin_changes',
    json_build_object(
      'type', kind,
      'conversationId', NEW.conversation_id,
      'messageId', NEW.id,
      'author', NEW.author
    )::text
  );
  IF held_changed THEN
    PERFORM pg_notify(
      'amin_changes',
      json_build_object('type', 'channel.status', 'channel', NEW.channel)::text
    );
  END IF;
  RETURN NULL;
END;
$$;
--> statement-breakpoint
-- A file of a message is stored or fails (media.fetch): its message changed. A file is added
-- together with its message, which already announces `message.created`.
CREATE FUNCTION notify_attachment_change() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  owner record;
BEGIN
  IF OLD.status IS NOT DISTINCT FROM NEW.status THEN
    RETURN NULL;
  END IF;
  SELECT conversation_id, author INTO owner FROM messages WHERE id = NEW.message_id;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;
  PERFORM pg_notify(
    'amin_changes',
    json_build_object(
      'type', 'message.updated',
      'conversationId', owner.conversation_id,
      'messageId', NEW.message_id,
      'author', owner.author
    )::text
  );
  RETURN NULL;
END;
$$;
--> statement-breakpoint
-- What the watchdog saw of a channel, as far as the alerts show it: the session, a restriction,
-- a restart. Its checks every minute (`checked_at`) and the reconcile's progress announce nothing.
CREATE FUNCTION notify_channel_change() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF (OLD.session, OLD.session_since, OLD.restriction, OLD.restricted_until, OLD.restarted_at)
        IS NOT DISTINCT FROM (NEW.session, NEW.session_since, NEW.restriction,
        NEW.restricted_until, NEW.restarted_at) THEN
      RETURN NULL;
    END IF;
  END IF;
  PERFORM pg_notify(
    'amin_changes',
    json_build_object('type', 'channel.status', 'channel', NEW.channel)::text
  );
  RETURN NULL;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER conversations_notify_change
AFTER INSERT OR UPDATE ON conversations
FOR EACH ROW
EXECUTE FUNCTION notify_conversation_change();
--> statement-breakpoint
CREATE TRIGGER messages_notify_change
AFTER INSERT OR UPDATE ON messages
FOR EACH ROW
EXECUTE FUNCTION notify_message_change();
--> statement-breakpoint
CREATE TRIGGER attachments_notify_change
AFTER UPDATE ON attachments
FOR EACH ROW
EXECUTE FUNCTION notify_attachment_change();
--> statement-breakpoint
CREATE TRIGGER channel_watch_notify_change
AFTER INSERT OR UPDATE ON channel_watch
FOR EACH ROW
EXECUTE FUNCTION notify_channel_change();
```

Run: `pnpm --filter @amin/api db:check && pnpm --filter @amin/api db:generate`

Expected: код выхода 0; `Everything's fine 🐶🔥`, затем `No schema changes, nothing to migrate 😴`.

- [ ] **Step 6: Убедиться, что тесты проходят**

Run: `pnpm test`

Expected: PASS. `Test Files  154 passed (154)` и `Tests  2138 passed (2138)`.

- [ ] **Step 7: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Test Files  154 passed (154)` и `Tests  2138 passed (2138)`.

- [ ] **Step 8: Коммит**

```bash
git add apps/api/src apps/api/drizzle apps/api/test
git commit -m "feat(conversations): indexes of the lists of conversations; the database announces every change the panel shows" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Run: `git status --short`

Expected: пустой вывод.


### Task 2: Темп номера — настройки группы «WhatsApp»; тексты админки части 6

Темп отправки становится настройками (перенос части 3: «печатает» — настройками); заодно в `ru.ts` — все тексты части 6 (раздел «Диалоги», живые обновления, вкладка «Доставка»): дальше `ru.ts` не меняется.

**Files:**
- Modify: `packages/contracts/src/settings.ts` (весь файл: `whatsapp.sendsPerMinute`, `whatsapp.sendsPerContactHour`, `whatsapp.pauseSeconds`, `whatsapp.pauseJitterSeconds`, `whatsapp.typingMinSeconds`, `whatsapp.typingMaxSeconds`), `apps/admin/src/i18n/ru.ts` (весь файл: подписи новых настроек; `layout.conversations`, `conversations.*`, `realtime.*`, `errorLog.tabs.deliveries`, `errorLog.deliveries.*`, новый `errorLog.intro`)
- Test: `packages/contracts/src/settings.spec.ts` (весь файл)

**Interfaces:**
- Consumes (этап 2, часть 5): `SETTINGS`, `integerSetting`; тест админки `setting-text.spec.ts` проверяет подписи каждой настройки.
- Produces: шесть настроек темпа (диапазоны и значения по умолчанию — в «Решениях части 6»); их значения по умолчанию — `SEND_PACE` части 2. Тексты, которые используют задачи 9–12.

- [ ] **Step 1: Написать падающие тесты**

Замените содержимое `packages/contracts/src/settings.spec.ts` целиком на:

```ts
import { describe, expect, it } from 'vitest';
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
      'search.supplierTimeoutSeconds': 15,
      'search.supplierConcurrency': 2,
      'search.supplierMaxResponseMebibytes': 32,
      'search.maxRequestsPerSearch': 6,
      'search.cacheMinutes': 5,
      'search.offersForAi': 8,
      'business.kgsRates': {},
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
    expect(SETTING_GROUPS).toEqual(['search', 'business', 'whatsapp', 'watchdog']);
    for (const group of SETTING_GROUPS) {
      expect(SETTING_KEYS.some((key) => SETTINGS[key].group === group)).toBe(true);
    }
  });

  it('pins the input of every setting, and its schema takes exactly that range', () => {
    // The ranges reach the live suppliers: changing one is a decision, not an edit in passing.
    expect(Object.fromEntries(SETTING_KEYS.map((key) => [key, SETTINGS[key].input]))).toEqual({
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
      // A list of numbers has a length, not a range: its own test is below.
      if (input.kind === 'phones') continue;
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

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `pnpm test`

Expected: FAIL. `Test Files  1 failed | 153 passed (154)` и `Tests  2 failed | 2136 passed (2138)`. В `settings.spec.ts` падают два теста — новых настроек ещё нет в реестре (`expected { …(12) } to deeply equal { …(18) }`: значения по умолчанию и поля ввода).

- [ ] **Step 3: Написать реализацию**

Замените содержимое `packages/contracts/src/settings.ts` целиком на:

```ts
import * as z from 'zod';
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

/** Groups in the order the «Настройки» section shows them. Later stages add theirs (AI, …). */
export const SETTING_GROUPS = ['search', 'business', 'whatsapp', 'watchdog'] as const;
export type SettingGroup = (typeof SETTING_GROUPS)[number];

/** What the number of an integer setting counts; the panel names the unit. */
export const SETTING_UNITS = ['seconds', 'minutes', 'mebibytes', 'count'] as const;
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

/**
 * Every setting, by key: `<group>.<name>`, in the order the section shows them. The defaults of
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
    },
    conversation: {
      back: '← Все диалоги',
      notFound: 'Такого диалога нет: возможно, ссылка устарела.',
      earlier: 'Показать ранние сообщения',
      empty: 'Сообщений пока нет.',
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
      hint: 'Ответ уходит в темпе номера: сначала клиент видит «печатает…». Диалог переходит к вам — AI перестаёт отвечать, его неотправленные ответы отменяются.',
      empty: 'Введите текст сообщения',
      tooLong: 'Не длиннее {{max}} символов',
      notListed:
        'Номера клиента больше нет в списке «Разрешённые номера» — ответить из админки нельзя.',
    },
    errors: {
      notListed: 'Номера клиента нет в списке разрешённых: ответ не отправлен.',
      channelNotConfigured: 'WhatsApp не настроен на сервере: ответ не отправлен.',
      notFound: 'Диалог не найден. Обновите список диалогов.',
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

Run: `pnpm test`

Expected: PASS. `Test Files  154 passed (154)` и `Tests  2150 passed (2150)`.

- [ ] **Step 5: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Test Files  154 passed (154)` и `Tests  2150 passed (2150)`.

- [ ] **Step 6: Коммит**

```bash
git add packages/contracts/src apps/admin/src
git commit -m "feat(settings): the pace of the number in the WhatsApp group; the texts of the conversations section" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Run: `git status --short`

Expected: пустой вывод.


### Task 3: Список номеров — через транзакцию вызывающего; ответ менеджера назначает его

Перенос части 3: `SettingsService.current(ключ, executor?)` и чтение списка через `tx` в захвате: второй запрос больше не ждёт соединения пула, пока транзакция держит своё. Ответ менеджера из админки (задача 5) назначает диалог ему, если диалог ничей.

**Files:**
- Modify: `apps/api/src/settings/settings.service.ts` (весь файл: `SettingsSource.load(executor?)`, `current(key, executor?)`), `apps/api/src/settings/settings-store.ts` (весь файл: `load(executor)`), `apps/api/src/conversations/contact-allow-list.ts` (весь файл: `admits`, `listedNumbers` с `executor`), `apps/api/src/conversations/message-changes.ts` (весь файл: проверка списка через `executor`), `apps/api/src/channels/outgoing-messages.ts` (весь файл: проверка через `tx`; ответ менеджера назначает его)
- Test: `apps/api/test/settings-in-transaction.int-spec.ts`

**Interfaces:**
- Consumes (этап 2, части 1–5): `SettingsService`, `SettingsStore`, `ContactAllowList`, `MessageChanges`, `OutgoingMessages`, `withTransaction`.
- Produces: `SettingsService.current(key, executor?: Db | Tx)` (прочитанное через транзакцию не кешируется), `SettingsSource.load(executor?)`, `ContactAllowList.admits(channel, identities, executor?)`, `listedNumbers(channel, identities, executor?)`; `OutgoingMessages.queueReply` для `manager` — `assigned_manager_id = coalesce(текущий, автор)`.

- [ ] **Step 1: Написать падающие тесты**

Создайте `apps/api/test/settings-in-transaction.int-spec.ts`:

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
import { MessageChanges } from '../src/conversations/message-changes.js';
import { createDb, createPool, type Db, type Tx, withTransaction } from '../src/db/client.js';
import { conversations, customers, managers, messages, settings } from '../src/db/schema.js';
import { createBoss } from '../src/queue/pg-boss.js';
import { QueueService } from '../src/queue/queue.module.js';
import { SettingsService } from '../src/settings/settings.service.js';
import { SettingsStore } from '../src/settings/settings-store.js';

/** A number of this file: tests of other files never list it. */
const numberOf = () => `9967${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`;

/**
 * Settings read inside a transaction go through it (stage 3, part 6; «Переносы из части 3»): a
 * caller that holds a connection of the pool never waits for a second one. With a pool of one
 * connection, a read through the pool would wait until the pool gives up (5 s) and fail.
 */
describe('settings read inside a transaction', () => {
  let pool: pg.Pool;
  let db: Db;
  /** A pool of one connection: whatever a transaction of it reads must go through it. */
  let single: pg.Pool;
  let singleDb: Db;
  let queue: QueueService;
  const created = new Set<string>();
  const managerIds: string[] = [];

  /**
   * An allow-list of `numbers` whose read touches the database the way a stored one does: through
   * the transaction it is given, or through the pool of one connection.
   */
  const allowListOf = (numbers: string[]) =>
    new ContactAllowList(
      new SettingsService(
        {
          load: async (executor?: Db | Tx) => {
            await (executor ?? singleDb).execute(sql`SELECT 1`);
            return [{ key: 'whatsapp.allowedNumbers', value: numbers }];
          },
        },
        { warn: () => undefined },
      ),
    );

  const conversationWith = async (phone: string) => {
    const outcome = await new ConversationsStore(pool, allowListOf([phone])).recordInbound({
      channel: 'whatsapp',
      identities: [{ kind: 'phone', externalId: phone }],
      externalId: `test-settings-tx-${randomUUID()}`,
      type: 'text',
      text: 'Здравствуйте',
      occurredAt: new Date('2026-10-10T08:00:00Z'),
    });
    if (outcome.outcome === 'refused') throw new Error('refused');
    created.add(outcome.customerId);
    return outcome;
  };
  const newManager = async () => {
    const [manager] = await db
      .insert(managers)
      .values({
        email: `settings-tx-${randomUUID()}@example.test`,
        name: 'Менеджер',
        passwordHash: 'scrypt$placeholder',
        role: 'manager',
      })
      .returning();
    managerIds.push(manager!.id);
    return manager!.id;
  };
  const conversationOf = async (id: string) =>
    (await db.select().from(conversations).where(eq(conversations.id, id)))[0]!;

  beforeAll(() => {
    const url = inject('databaseUrl');
    pool = createPool(loadConfig({ DATABASE_URL: url }), 'amin-test', () => undefined);
    db = createDb(pool);
    single = createPool(
      loadConfig({ DATABASE_URL: url, DATABASE_POOL_MAX: '1' }),
      'amin-test',
      () => undefined,
    );
    singleDb = createDb(single);
    queue = new QueueService(createBoss({ pool, role: 'web' }));
  });

  afterEach(async () => {
    const customerIds = [...created];
    if (customerIds.length > 0) {
      const ids = (
        await db
          .select({ id: messages.id })
          .from(messages)
          .innerJoin(conversations, eq(conversations.id, messages.conversationId))
          .where(inArray(conversations.customerId, customerIds))
      ).map((row) => row.id);
      if (ids.length > 0) {
        await db.execute(
          sql`DELETE FROM pgboss.job WHERE name = 'message.send' AND data ->> 'messageId' IN ${ids}`,
        );
      }
      await db.delete(conversations).where(inArray(conversations.customerId, customerIds));
      await db.delete(customers).where(inArray(customers.id, customerIds));
    }
    created.clear();
  });

  afterAll(async () => {
    if (managerIds.length > 0) await db.delete(managers).where(inArray(managers.id, managerIds));
    await single.end();
    await pool.end();
  });

  it('reads a stored setting through the transaction it is given, its own write included', async () => {
    const phone = numberOf();
    const service = new SettingsService(new SettingsStore(singleDb, single), {
      warn: () => undefined,
    });

    const read = await withTransaction(single, async (tx) => {
      await tx
        .insert(settings)
        .values({ key: 'whatsapp.allowedNumbers', value: [phone] })
        .onConflictDoUpdate({ target: settings.key, set: { value: [phone] } });
      const value = await service.current('whatsapp.allowedNumbers', tx);
      // Nothing of this test is kept: the change is undone with the transaction.
      throw Object.assign(new Error('undo'), { value });
    }).catch((error: { value?: unknown }) => error.value);

    expect(read).toEqual([phone]);
  });

  it('queues a reply with a pool of one connection: the allow-list is read in its transaction', async () => {
    const phone = numberOf();
    const { conversationId } = await conversationWith(phone);
    const managerId = await newManager();

    const outcome = await new OutgoingMessages(single, allowListOf([phone]), queue).queueReply({
      conversationId,
      author: 'manager',
      managerId,
      text: 'Добрый день! Подберу тур.',
    });

    expect(outcome.outcome).toBe('queued');
  });

  it('records an edit with a pool of one connection: the allow-list is read in its transaction', async () => {
    const phone = numberOf();
    const { messageId } = await conversationWith(phone);
    const [stored] = await db.select().from(messages).where(eq(messages.id, messageId));

    const outcome = await new MessageChanges(singleDb, single, allowListOf([phone])).recordEdit(
      { channel: 'whatsapp', externalId: stored!.externalId! },
      'Здравствуйте! Хочу в Турцию',
      new Date('2026-10-10T08:05:00Z'),
    );

    expect(outcome).toBe('edited');
  });

  it('hands the conversation to the manager who replies, and leaves it with another who holds it', async () => {
    const phone = numberOf();
    const first = await conversationWith(phone);
    const writer = await newManager();
    const holder = await newManager();
    const outgoing = new OutgoingMessages(pool, allowListOf([phone]), queue);

    await outgoing.queueReply({
      conversationId: first.conversationId,
      author: 'manager',
      managerId: writer,
      text: 'Добрый день!',
    });
    expect(await conversationOf(first.conversationId)).toMatchObject({
      mode: 'human',
      assignedManagerId: writer,
    });

    await new ConversationModes(pool).takeOver(first.conversationId, holder);
    await outgoing.queueReply({
      conversationId: first.conversationId,
      author: 'manager',
      managerId: writer,
      text: 'Уточню цену.',
    });
    expect((await conversationOf(first.conversationId)).assignedManagerId).toBe(holder);
  });
});
```

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `pnpm test`

Expected: FAIL. `Test Files  1 failed | 154 passed (155)` и `Tests  4 failed | 2150 passed (2154)`. В `settings-in-transaction.int-spec.ts` падают все четыре теста: чтение через пул из одного соединения ждёт его, пока транзакция держит единственное, и через 5 с сдаётся (`expected undefined to deeply equal [ '9967…' ]`, `ConversationsDataError: could not queue a message: Error`, `ConversationsDataError: could not record an edit: Error`); ответ менеджера не назначает диалог (`expected { …(15) } to match object { mode: 'human', …(1) }`).

- [ ] **Step 3: Написать реализацию**

Замените содержимое `apps/api/src/settings/settings.service.ts` целиком на:

```ts
import {
  isSettingKey,
  type SettingKey,
  type SettingValue,
  settingDefinition,
  SETTINGS,
} from '@amin/contracts';
import { Inject, Injectable } from '@nestjs/common';
import { InjectPinoLogger } from 'nestjs-pino';
import type { Db, Tx } from '../db/client.js';
import { SettingsStore, type StoredSetting } from './settings-store.js';

/**
 * How long a process reuses what it read without asking the database again (spec: up to 30
 * seconds). Values up to twice as old are still given at once while the next read runs in the
 * background; older ones make the caller wait for that read. So a change an administrator makes
 * reaches every call, in web and worker, made a minute or later after it.
 */
export const SETTINGS_CACHE_MS = 30_000;

/** Where SettingsService reads the stored values: SettingsStore, or a test's stand-in. */
export interface SettingsSource {
  /** `executor`: the transaction to read in; omitted, the source's own connections. */
  load(executor?: Db | Tx): Promise<StoredSetting[]>;
}

/** Where SettingsService writes its lines. PinoLogger fits it. */
export interface SettingsLogger {
  warn(fields: Record<string, unknown>, message: string): void;
}

/**
 * The settings as the code uses them: `await settings.get('search.supplierConcurrency')` gives the
 * value in force — the stored one, or the default. One process reads the stored values at most once
 * per SETTINGS_CACHE_MS, all of them in one query. When the period is over, a call gets the values
 * read before at once and starts the next read in the background, as long as those values are less
 * than two periods old (a supplier request does not wait on a slow database); before the first
 * successful read, and after a quiet spell longer than that, callers wait — all for the same read —
 * so nobody gets a value an administrator replaced long ago. A read never fails: a stored value
 * that no longer passes its schema (the code changed under it) gives the default and is logged once
 * while it stays stored; a database that cannot be read leaves the values read before in force (the
 * defaults, before the first read) until the next attempt, one cache period later. Values are
 * frozen: every caller gets the same object.
 */
@Injectable()
export class SettingsService {
  /** The stored values that passed their schemas, as the schemas give them. */
  #values: ReadonlyMap<SettingKey, unknown> = new Map();
  /** When the values in #values were read (performance.now()); undefined: no read succeeded yet. */
  #loadedAt: number | undefined;
  /** When the database was last asked (performance.now()), with success or not; undefined: never. */
  #readAt: number | undefined;
  #reading: Promise<void> | undefined;
  /** How many reads started, and which of them gave the values kept (the latest one so far). */
  #started = 0;
  #kept = 0;
  /** The stored values reported as not passing their schema (key and value), while stored. */
  #reported = new Set<string>();

  constructor(
    @Inject(SettingsStore) private readonly source: SettingsSource,
    @InjectPinoLogger(SettingsService.name) private readonly logger: SettingsLogger,
  ) {}

  /** The value in force for `key`. */
  async get<K extends SettingKey>(key: K): Promise<SettingValue<K>> {
    const now = performance.now();
    if (this.#readAt === undefined || now - this.#readAt >= SETTINGS_CACHE_MS) {
      const reading = (this.#reading ??= this.#read().finally(() => {
        if (this.#reading === reading) this.#reading = undefined;
      }));
      const tooOld = this.#loadedAt === undefined || now - this.#loadedAt >= 2 * SETTINGS_CACHE_MS;
      if (tooOld) await reading;
    }
    return this.#valueOf(key);
  }

  /**
   * The value stored now, read from the database for this call — never one from the cache: for a
   * setting whose old value must not be used a moment longer than it is stored (the allow-list of
   * WhatsApp: a number taken off it gets nothing more). The cache takes what was read. A database
   * that cannot be read is an error here, not the values read before: the caller fails closed.
   *
   * `executor`: a caller inside a transaction reads through it (stage 3, part 6). Otherwise the read
   * would wait for a second connection of the pool while the transaction holds one — with a small
   * pool and several such callers at once, for ever. What is read through a transaction is not
   * kept: the transaction may still roll back.
   */
  async current<K extends SettingKey>(key: K, executor?: Db | Tx): Promise<SettingValue<K>> {
    const values =
      executor === undefined ? await this.#load() : this.#check(await this.source.load(executor));
    return (values.has(key) ? values.get(key) : SETTINGS[key].default) as SettingValue<K>;
  }

  /**
   * Forgets what was read: the next `get` waits for a new read, started after this call (a read
   * already under way may have missed the change). Called after this process changed a setting
   * (the «Настройки» section), so the change applies here at once and not within the cache period.
   * Another process sees it within its own period, or at once through `current`.
   */
  invalidate(): void {
    // A read already under way, even one that ends before the next `get`, is never kept.
    this.#kept = this.#started;
    this.#loadedAt = undefined;
    this.#readAt = undefined;
    this.#reading = undefined;
  }

  #valueOf<K extends SettingKey>(key: K): SettingValue<K> {
    const value = this.#values.has(key) ? this.#values.get(key) : SETTINGS[key].default;
    return value as SettingValue<K>;
  }

  /**
   * Reads the stored values and keeps them, unless a read started later was kept first: a slow
   * read never puts older values back. Throws when the database cannot be read.
   */
  async #load(): Promise<ReadonlyMap<SettingKey, unknown>> {
    const startedAt = performance.now();
    const sequence = ++this.#started;
    const values = this.#check(await this.source.load());
    if (sequence > this.#kept) {
      this.#kept = sequence;
      this.#values = values;
      this.#loadedAt = startedAt;
      this.#readAt = startedAt;
    }
    return values;
  }

  async #read(): Promise<void> {
    const startedAt = performance.now();
    try {
      await this.#load();
    } catch (error) {
      this.logger.warn(
        { err: error },
        'settings could not be read; the values read before stay in force',
      );
      // Counted from the start of the read after a failure too: a database that is down is asked
      // again in a cache period, not on every call.
      this.#readAt = startedAt;
    }
  }

  /** The stored values that pass their schemas; a key the code does not know is left out. */
  #check(rows: StoredSetting[]): Map<SettingKey, unknown> {
    const values = new Map<SettingKey, unknown>();
    const reported = new Set<string>();
    for (const row of rows) {
      if (!isSettingKey(row.key)) continue;
      const parsed = settingDefinition(row.key).schema.safeParse(row.value);
      if (parsed.success) {
        values.set(row.key, Object.freeze(parsed.data));
        continue;
      }
      const id = `${row.key}\n${JSON.stringify(row.value)}`;
      reported.add(id);
      if (this.#reported.has(id)) continue;
      const [issue] = parsed.error.issues;
      this.logger.warn(
        { key: row.key, path: issue?.path.map(String) ?? [], problem: issue?.code },
        'stored setting ignored: it does not pass its schema, the default is in force',
      );
    }
    // A value fixed and stored again later is reported again.
    this.#reported = reported;
    return values;
  }
}
```

Замените содержимое `apps/api/src/settings/settings-store.ts` целиком на:

```ts
import { isDeepStrictEqual } from 'node:util';
import { Inject, Injectable } from '@nestjs/common';
import { desc, eq, lt } from 'drizzle-orm';
import type pg from 'pg';
import type { Db, Tx } from '../db/client.js';
import { DATABASE_POOL, InjectDb } from '../db/database.module.js';
import { managers, settings, settingsHistory } from '../db/schema.js';
import { underAdminAccessLock } from '../managers/manager-accounts.service.js';

/** A stored value, as the database has it: not yet checked against the setting's schema. */
export interface StoredSetting {
  key: string;
  value: unknown;
}

/** A stored value with when and by whom it was stored: what the «Настройки» section shows. */
export interface StoredSettingDetail extends StoredSetting {
  updatedAt: Date;
  /** The administrator's name; null for a row written outside the admin panel. */
  updatedByName: string | null;
}

/** A change to store: a new value for `key`, or none (`value` undefined) — back to the default. */
export interface SettingChange {
  key: string;
  /** The checked value to store; undefined removes the stored value. */
  value: unknown;
  /** The setting's default: storing it where nothing is stored changes nothing. */
  defaultValue: unknown;
}

/** One change of the history. */
export interface SettingsHistoryEntry {
  id: string;
  key: string;
  /** The stored value before; null: none, the default was in force. */
  oldValue: unknown;
  /** The stored value after; null: removed, the default is in force. */
  newValue: unknown;
  /** The administrator's name; null when the change was not made in the admin panel. */
  managerName: string | null;
  createdAt: Date;
}

export interface SettingsHistoryPage {
  /** Newest first. */
  entries: SettingsHistoryEntry[];
  /** Pass as `before` for the next, older page; null when there is none. */
  nextBefore: string | null;
}

/**
 * The `settings` and `settings_history` tables. Every write is one short transaction under the
 * access lock of the administrators' changes (underAdminAccessLock): the administrator is checked
 * again under it (one demoted or switched off a moment ago changes nothing), and two changes of
 * settings, of the same key or not, are written one after the other — so the old value of each
 * history row is exactly what the change before it stored, and no change is lost. Changes of
 * settings are rare: one lock for them and for the accounts costs nothing and cannot deadlock.
 */
@Injectable()
export class SettingsStore {
  constructor(
    @InjectDb() private readonly db: Db,
    @Inject(DATABASE_POOL) private readonly pool: pg.Pool,
  ) {}

  /**
   * Every stored value. A few dozen rows at most: read whole. `executor`: the transaction to read
   * in (SettingsService.current); omitted, the pool.
   */
  async load(executor: Db | Tx = this.db): Promise<StoredSetting[]> {
    return executor.select({ key: settings.key, value: settings.value }).from(settings);
  }

  /** Every stored value with when and by whom it was stored. */
  async loadDetailed(): Promise<StoredSettingDetail[]> {
    return this.db
      .select({
        key: settings.key,
        value: settings.value,
        updatedAt: settings.updatedAt,
        updatedByName: managers.name,
      })
      .from(settings)
      .leftJoin(managers, eq(managers.id, settings.updatedBy));
  }

  /** The stored value of one key with when and by whom it was stored; undefined when none. */
  async findDetailed(key: string): Promise<StoredSettingDetail | undefined> {
    const [row] = await this.db
      .select({
        key: settings.key,
        value: settings.value,
        updatedAt: settings.updatedAt,
        updatedByName: managers.name,
      })
      .from(settings)
      .leftJoin(managers, eq(managers.id, settings.updatedBy))
      .where(eq(settings.key, key))
      .limit(1);
    return row;
  }

  /**
   * Stores the change made by the administrator `actorId` and records it in the history, both or
   * neither. Returns false, writing nothing, when the value in force stays the same: the same
   * value again, the default where nothing is stored, a reset where nothing is stored. Throws
   * ActorNotAdminError when the actor is no longer an active administrator.
   */
  async write(actorId: string, change: SettingChange): Promise<boolean> {
    return underAdminAccessLock(this.pool, actorId, async (tx) => {
      const [current] = await tx
        .select({ value: settings.value })
        .from(settings)
        .where(eq(settings.key, change.key));
      const unchanged =
        change.value === undefined
          ? current === undefined
          : isDeepStrictEqual(
              current === undefined ? change.defaultValue : current.value,
              change.value,
            );
      if (unchanged) return false;
      if (change.value === undefined) {
        await tx.delete(settings).where(eq(settings.key, change.key));
      } else {
        await tx
          .insert(settings)
          .values({ key: change.key, value: change.value, updatedBy: actorId })
          .onConflictDoUpdate({
            target: settings.key,
            set: { value: change.value, updatedBy: actorId },
          });
      }
      await tx.insert(settingsHistory).values({
        key: change.key,
        oldValue: current?.value ?? null,
        newValue: change.value ?? null,
        managerId: actorId,
      });
      return true;
    });
  }

  /** A page of the history, newest first: `limit` changes older than the change `before`. */
  async history(options: { before?: string; limit: number }): Promise<SettingsHistoryPage> {
    const rows = await this.db
      .select({
        id: settingsHistory.id,
        key: settingsHistory.key,
        oldValue: settingsHistory.oldValue,
        newValue: settingsHistory.newValue,
        managerName: managers.name,
        createdAt: settingsHistory.createdAt,
      })
      .from(settingsHistory)
      .leftJoin(managers, eq(managers.id, settingsHistory.managerId))
      .where(options.before === undefined ? undefined : lt(settingsHistory.id, options.before))
      .orderBy(desc(settingsHistory.id))
      // One more than asked: whether an older page exists, without counting the table.
      .limit(options.limit + 1);
    const entries = rows.slice(0, options.limit);
    return {
      entries,
      nextBefore: rows.length > options.limit ? entries.at(-1)!.id : null,
    };
  }
}
```

Замените содержимое `apps/api/src/conversations/contact-allow-list.ts` целиком на:

```ts
import { Injectable } from '@nestjs/common';
import type { Db, Tx } from '../db/client.js';
import type { Channel, IdentityKind } from '../db/schema.js';
import { SettingsService } from '../settings/settings.service.js';

/** How a channel names a contact: `{ kind: 'phone', externalId: '996555123456' }`. */
export interface ContactIdentity {
  kind: IdentityKind;
  externalId: string;
}

/**
 * Which contacts the platform deals with at all (stage 3 plan, section 3: the owner's own WhatsApp
 * number is connected for testing). WhatsApp: a contact one of whose identities is a number of the
 * setting `whatsapp.allowedNumbers`; a LID alone is not enough — the channel resolves the LIDs of
 * the listed numbers itself and names both. An empty list admits nobody.
 *
 * The list is the one stored now (SettingsService.current), read for every check: a number taken
 * off it gets nothing more from the next check on, in every process (stage 3, part 3; before, the
 * cache let it through for up to a minute). A database that cannot be read is an error, never the
 * list read before: the caller writes and sends nothing, and its job is retried. A caller inside a
 * transaction passes it (`executor`): the list is read through it, not through a second connection
 * of the pool (SettingsService.current).
 */
@Injectable()
export class ContactAllowList {
  constructor(private readonly settings: SettingsService) {}

  /** True when the channel may store, queue and answer anything of this contact. */
  async admits(
    channel: Channel,
    identities: readonly ContactIdentity[],
    executor?: Db | Tx,
  ): Promise<boolean> {
    return (await this.listedNumbers(channel, identities, executor)).length > 0;
  }

  /**
   * The numbers of the contact that are on the list, in the order given: the only ones a message
   * may be sent to (a customer may have another number, not listed). None: the contact is refused.
   */
  async listedNumbers(
    channel: Channel,
    identities: readonly ContactIdentity[],
    executor?: Db | Tx,
  ): Promise<string[]> {
    switch (channel) {
      case 'whatsapp': {
        const allowed = await this.settings.current('whatsapp.allowedNumbers', executor);
        return [
          ...new Set(
            identities
              .filter((identity) => identity.kind === 'phone')
              .map((identity) => identity.externalId)
              .filter((number) => allowed.includes(number)),
          ),
        ];
      }
    }
  }
}
```

Замените содержимое `apps/api/src/conversations/message-changes.ts` целиком на:

```ts
import { Inject, Injectable } from '@nestjs/common';
import { and, eq, sql } from 'drizzle-orm';
import type pg from 'pg';
import { type Db, type Tx, withTransaction } from '../db/client.js';
import { DATABASE_POOL, InjectDb } from '../db/database.module.js';
import {
  type Channel,
  conversations,
  customerIdentities,
  type MessageStatus,
  type MessageVersion,
  messages,
} from '../db/schema.js';
import { ContactAllowList, type ContactIdentity } from './contact-allow-list.js';
import { withoutCustomerData } from './data-error.js';

/** Names a stored message the way its channel does. */
export interface MessageRef {
  channel: Channel;
  externalId: string;
}

/**
 * What became of a change: `missing` — no such message is stored (yet, or ever); `refused` — the
 * allow-list no longer has the message's contact, nothing was written.
 */
export type EditOutcome = 'edited' | 'unchanged' | 'stale' | 'missing' | 'refused';
export type RevokeOutcome = 'revoked' | 'unchanged' | 'missing' | 'refused';
export type StatusOutcome = 'updated' | 'unchanged' | 'missing' | 'refused';
export type ReactionOutcome = 'updated' | 'unchanged' | 'missing' | 'refused';

/** The statuses a channel reports of an outgoing message. */
export type DeliveryStatus = Extract<MessageStatus, 'sent' | 'delivered' | 'read' | 'failed'>;

/** The order of the statuses of an outgoing message that is on its way. */
const PROGRESS: readonly MessageStatus[] = ['queued', 'sent', 'delivered', 'read'];
const PROGRESS_SQL = sql.raw(`ARRAY[${PROGRESS.map((status) => `'${status}'`).join(', ')}]`);

/** The longest reason of a failure kept with a message: a sentence, not a dump. */
export const MESSAGE_ERROR_MAX_LENGTH = 300;

/**
 * What happens to a stored message after it is stored, as the channel reports it (spec, section 8):
 * the author edits it, the customer deletes it or reacts to it, an outgoing message is sent,
 * delivered and read.
 * Every change names the message by the channel's id and is safe to repeat; a change of a message
 * that is not stored changes nothing — it was never admitted (the allow-list), or its own event has
 * not come yet, which the caller may retry. A message of a contact the allow-list no longer has
 * (ContactAllowList) is not changed either: the last line of defence, as in ConversationsStore.
 */
@Injectable()
export class MessageChanges {
  constructor(
    @InjectDb() private readonly db: Db,
    @Inject(DATABASE_POOL) private readonly pool: pg.Pool,
    private readonly allowList: ContactAllowList,
  ) {}

  /**
   * A new version of the message's text, written at `editedAt`: the current text goes to the
   * history, the new one becomes current. The same text again is `unchanged`; an edit older than the
   * one in force (events come in any order) is `stale` and changes nothing, so the newest version
   * always wins. A deleted message is edited too: the manager sees both marks.
   */
  async recordEdit(ref: MessageRef, text: string, editedAt: Date): Promise<EditOutcome> {
    return withoutCustomerData('record an edit', () =>
      withTransaction(this.pool, async (tx) => {
        const admitted = await this.#admitted(tx, ref);
        if (admitted !== 'admitted') return admitted;
        const [message] = await tx
          .select({
            id: messages.id,
            text: messages.text,
            editHistory: messages.editHistory,
            editedAt: messages.editedAt,
          })
          .from(messages)
          .where(and(eq(messages.channel, ref.channel), eq(messages.externalId, ref.externalId)))
          .for('update');
        if (message === undefined) return 'missing';
        if (message.editedAt !== null && editedAt.getTime() <= message.editedAt.getTime()) {
          return message.text === text ? 'unchanged' : 'stale';
        }
        if (message.text === text) return 'unchanged';
        const previous: MessageVersion = { text: message.text, replacedAt: editedAt.toISOString() };
        await tx
          .update(messages)
          .set({ text, editedAt, editHistory: [...message.editHistory, previous] })
          .where(eq(messages.id, message.id));
        return 'edited';
      }),
    );
  }

  /** The customer deleted the message at `revokedAt`: it is marked, its text stays. */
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

  /**
   * What the channel says of an outgoing message. Statuses only move forward — `queued` → `sent`
   * → `delivered` → `read` — whatever order they come in; `failed` (with its reason, cut to
   * MESSAGE_ERROR_MAX_LENGTH) only before delivery. A failed or cancelled message, and an incoming
   * one, never change. The reason must not carry the customer's data: the «Ошибки» section shows
   * it (stage 2, part 6).
   */
  async recordStatus(
    ref: MessageRef,
    status: DeliveryStatus,
    error?: string,
  ): Promise<StatusOutcome> {
    return withoutCustomerData('record a status', async () => {
      const admitted = await this.#admitted(this.db, ref);
      if (admitted !== 'admitted') return admitted;
      const allowed =
        status === 'failed'
          ? sql`${messages.status} in ('queued', 'sent')`
          : sql`array_position(${PROGRESS_SQL}, ${messages.status}::text) < array_position(${PROGRESS_SQL}, ${status}::text)`;
      const updated = await this.db
        .update(messages)
        .set({
          status,
          error: status === 'failed' ? (error?.slice(0, MESSAGE_ERROR_MAX_LENGTH) ?? null) : null,
        })
        .where(
          and(
            eq(messages.channel, ref.channel),
            eq(messages.externalId, ref.externalId),
            eq(messages.direction, 'out'),
            allowed,
          ),
        )
        .returning({ id: messages.id });
      if (updated.length > 0) return 'updated';
      return (await this.#exists(ref)) ? 'unchanged' : 'missing';
    });
  }

  /**
   * The customer's reaction to the message at `reactedAt` (an emoji; null — taken back). The newest
   * reaction wins whatever order they come in; of two at the same instant (WhatsApp dates them in
   * seconds) the one applied last — a reaction taken back in the second it was given is not lost.
   * The same one again is `unchanged`.
   */
  async recordReaction(
    ref: MessageRef,
    emoji: string | null,
    reactedAt: Date,
  ): Promise<ReactionOutcome> {
    return withoutCustomerData('record a reaction', async () => {
      const admitted = await this.#admitted(this.db, ref);
      if (admitted !== 'admitted') return admitted;
      const updated = await this.db
        .update(messages)
        .set({ reaction: emoji, reactedAt })
        .where(
          and(
            eq(messages.channel, ref.channel),
            eq(messages.externalId, ref.externalId),
            sql`(${messages.reactedAt} is null or ${messages.reactedAt} < ${reactedAt} or (${messages.reactedAt} = ${reactedAt} and ${messages.reaction} is distinct from ${emoji}))`,
          ),
        )
        .returning({ id: messages.id });
      return updated.length > 0 ? 'updated' : 'unchanged';
    });
  }

  /**
   * Whether the allow-list still has the contact the message belongs to, judged by the customer's
   * identities in the channel. `missing` — no such message; `refused` — the contact is not on the
   * list (a customer without identities is never admitted): the caller writes nothing.
   */
  async #admitted(executor: Db | Tx, ref: MessageRef): Promise<'admitted' | 'missing' | 'refused'> {
    const rows = await executor
      .select({ kind: customerIdentities.kind, externalId: customerIdentities.externalId })
      .from(messages)
      .innerJoin(conversations, eq(conversations.id, messages.conversationId))
      .innerJoin(
        customerIdentities,
        and(
          eq(customerIdentities.customerId, conversations.customerId),
          eq(customerIdentities.channel, messages.channel),
        ),
      )
      .where(and(eq(messages.channel, ref.channel), eq(messages.externalId, ref.externalId)));
    if (rows.length === 0) return (await this.#exists(ref, executor)) ? 'refused' : 'missing';
    const identities: ContactIdentity[] = rows;
    // Through the caller's transaction, when it has one: not a second connection of the pool.
    return (await this.allowList.admits(ref.channel, identities, executor))
      ? 'admitted'
      : 'refused';
  }

  async #exists(ref: MessageRef, executor: Db | Tx = this.db): Promise<boolean> {
    const [row] = await executor
      .select({ id: messages.id })
      .from(messages)
      .where(and(eq(messages.channel, ref.channel), eq(messages.externalId, ref.externalId)));
    return row !== undefined;
  }
}
```

Замените содержимое `apps/api/src/channels/outgoing-messages.ts` целиком на:

```ts
import { Inject, Injectable } from '@nestjs/common';
import { and, eq, sql } from 'drizzle-orm';
import type pg from 'pg';
import { ContactAllowList } from '../conversations/contact-allow-list.js';
import { cancelQueuedAiReplies, modeChangedAtFor } from '../conversations/conversation-modes.js';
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
 * AI reply to a conversation a manager answers; `late` — an AI reply to a conversation marked for a
 * manager (a message of the customer came too late for the AI: spec, section 8 «Сверка»). Nothing
 * is written but for `queued`.
 */
export type QueueOutcome =
  { outcome: 'queued'; messageId: string } | { outcome: 'missing' | 'refused' | 'not-ai' | 'late' };

/**
 * Puts outgoing messages in the queue (spec, section 8 «Общее»: `queued` → `message.send` → the
 * channel → `sent`): the message and its job in one short transaction, under the lock of the
 * conversation's row. Only to a contact the allow-list has, and only as an answer — the system
 * never writes first (spec, section 8): a conversation exists only once the customer wrote.
 *
 * A manager's reply hands the conversation to the manager — to the one who wrote, unless another
 * holds it — and cancels the AI's replies not sent yet (spec, section 11); an AI reply to a
 * conversation in `human` is refused. The allow-list is read through the transaction (stage 3,
 * part 6): not through a second connection of the pool while this one is held.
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
            attention: conversations.attention,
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
        if (!(await this.allowList.admits(conversation.channel, identities, tx))) {
          return { outcome: 'refused' };
        }
        if (reply.author === 'ai' && conversation.mode === 'human') return { outcome: 'not-ai' };
        if (reply.author === 'ai' && conversation.attention !== null) return { outcome: 'late' };
        if (reply.author === 'manager') {
          await this.#handToManager(tx, reply.conversationId, reply.managerId);
        }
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

  /**
   * A manager answers: the conversation is theirs (assigned to them, unless another manager holds
   * it: only «Взять себе» takes it from them), the AI's replies not sent yet are cancelled, and it
   * no longer waits for a manager.
   */
  async #handToManager(tx: Tx, conversationId: string, managerId: string): Promise<void> {
    await tx
      .update(conversations)
      .set({
        mode: 'human',
        status: 'open',
        assignedManagerId: sql`coalesce(${conversations.assignedManagerId}, ${managerId}::uuid)`,
        modeChangedAt: modeChangedAtFor('human'),
        attention: null,
        attentionAt: null,
      })
      .where(eq(conversations.id, conversationId));
    await cancelQueuedAiReplies(tx, conversationId);
  }
}
```

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `pnpm test`

Expected: PASS. `Test Files  155 passed (155)` и `Tests  2154 passed (2154)`.

- [ ] **Step 5: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Test Files  155 passed (155)` и `Tests  2154 passed (2154)`.

- [ ] **Step 6: Коммит**

```bash
git add apps/api/src apps/api/test
git commit -m "fix(settings): a caller inside a transaction reads the allow-list through it; a manager's reply assigns the conversation to them" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Run: `git status --short`

Expected: пустой вывод.


### Task 4: Отправка — темп из настроек, порядок диалога, общий темп нескольких worker, «печатает» отменённого ответа

Переносы частей 2, 3 и 5: темп и «печатает» — из настроек задачи 2; сообщения одного диалога уходят по порядку записи (два ответа менеджера подряд, удержанные, отпущенные сторожем); темп считается под блокировкой канала, поэтому верен при любом числе worker; ответ, забранный менеджером во время «печати», снимает индикатор; два первых захвата одновременно — одна «печать» и одна отправка (тест).

**Files:**
- Modify: `apps/api/src/channels/send-pace.ts` (весь файл: `paceOfSettings`, `paceLockName`), `apps/api/src/channels/message-sender.ts` (весь файл: `PaceSource`, `ORDER_WAIT_MS`, порядок, блокировка темпа, `#abandon`, список через `tx`), `apps/api/src/channels/channel-gateway.ts` (весь файл: `abandon?`), `apps/api/src/channels/whatsapp/waha-gateway.ts` (весь файл: `abandon`), `apps/api/src/channels/channels-worker.module.ts` (весь файл: `PACE_OF_SENDING` из настроек), `apps/api/test/support/test-channel.ts` (весь файл: `abandon`, `abandoned`)
- Test: `apps/api/test/message-sender-pace.int-spec.ts`; `apps/api/src/channels/whatsapp/waha-gateway.spec.ts` (весь файл: тест `abandon`)

**Interfaces:**
- Consumes (задачи 2–3, части 2–5): настройки темпа, `SettingsService.get`, `listedNumbers(…, tx)`, `nextSendAt`, `typingTime`, `holdOf`, `WahaClient.stopTyping`, `presence`.
- Produces: `paceOfSettings(settings): () => Promise<SendPace>`; `paceLockName(channel)` (`amin:send-pace:<канал>`, ключ `hashtextextended(…, 0)`); `PaceSource = SendPace | (() => Promise<SendPace>)` у `PACE_OF_SENDING`; `ORDER_WAIT_MS` (2 с); `ChannelGateway.abandon?(message: Pick<OutgoingMessage, 'messageId' | 'numbers'>, signal)`; строки журнала `message typing stopped` и `message typing not stopped`.

- [ ] **Step 1: Написать падающие тесты**

Создайте `apps/api/test/message-sender-pace.int-spec.ts`:

```ts
import { randomUUID } from 'node:crypto';
import { eq, inArray, sql } from 'drizzle-orm';
import type { PinoLogger } from 'nestjs-pino';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, inject, it } from 'vitest';
import { MessageSender, ORDER_WAIT_MS, type PaceSource } from '../src/channels/message-sender.js';
import { OutgoingMessages } from '../src/channels/outgoing-messages.js';
import { paceOfSettings, SEND_PACE, type SendPace } from '../src/channels/send-pace.js';
import { loadConfig } from '../src/config/config.js';
import { ContactAllowList } from '../src/conversations/contact-allow-list.js';
import { ConversationModes } from '../src/conversations/conversation-modes.js';
import { ConversationsStore } from '../src/conversations/conversations-store.js';
import { createDb, createPool, type Db } from '../src/db/client.js';
import { channelWatch, conversations, customers, managers, messages } from '../src/db/schema.js';
import { createBoss } from '../src/queue/pg-boss.js';
import { QueueService } from '../src/queue/queue.module.js';
import { SettingsService } from '../src/settings/settings.service.js';
import { TestChannel } from './support/test-channel.js';

/** A number of this file: tests of other files never list it. */
const numberOf = () => `9967${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`;
const REPLY = 'Есть тур в Анталью на 7 ночей, 1 450 $';
/** No limits and no typing: each test says what it holds back. */
const UNLIMITED: SendPace = { perMinute: 1_000, perContactHour: 1_000, gapMs: 0, gapJitterMs: 0 };
/** Typing of three seconds, whatever the length of the reply. */
const TYPING: SendPace = {
  ...UNLIMITED,
  typing: { minMs: 3_000, perCharMs: 0, maxMs: 3_000, jitterMs: 0 },
};

/**
 * The pace of the settings, the order of the replies of a conversation, the typing of a reply a
 * manager took, the pace of several workers (stage 3, part 6; «Переносы из частей 2, 3 и 5»).
 */
describe('the pace and the order of sending (message.send)', () => {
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

  const settingsOf = (values: Record<string, unknown>) =>
    new SettingsService(
      {
        load: () => Promise.resolve(Object.entries(values).map(([key, value]) => ({ key, value }))),
      },
      { warn: () => undefined },
    );
  const allowListOf = (numbers: string[]) =>
    new ContactAllowList(settingsOf({ 'whatsapp.allowedNumbers': numbers }));
  const outgoing = (numbers: string[]) => new OutgoingMessages(pool, allowListOf(numbers), queue);
  const sender = (numbers: string[], pace: PaceSource) =>
    new MessageSender(db, pool, [channel], allowListOf(numbers), queue, pace, logger);

  const conversationWith = async (phone: string) => {
    const outcome = await new ConversationsStore(pool, allowListOf([phone])).recordInbound({
      channel: 'whatsapp',
      identities: [{ kind: 'phone', externalId: phone }],
      externalId: `test-pace-${randomUUID()}`,
      type: 'text',
      text: 'Здравствуйте',
      occurredAt: new Date('2026-10-10T08:00:00Z'),
    });
    if (outcome.outcome === 'refused') throw new Error('refused');
    created.add(outcome.customerId);
    return outcome.conversationId;
  };
  const reply = async (
    phone: string,
    conversationId: string,
    author: 'ai' | 'manager' = 'ai',
    text = REPLY,
  ) => {
    const outcome = await outgoing([phone]).queueReply(
      author === 'ai'
        ? { conversationId, author, text }
        : { conversationId, author, managerId, text },
    );
    if (outcome.outcome !== 'queued') throw new Error(outcome.outcome);
    return outcome.messageId;
  };
  const messageOf = async (id: string) =>
    (await db.select().from(messages).where(eq(messages.id, id)))[0]!;
  /** When the jobs of the message start, earliest first. */
  const startsOf = async (messageId: string) =>
    (
      await db.execute<{ start_after: string }>(
        sql`SELECT start_after FROM pgboss.job WHERE name = 'message.send' AND data ->> 'messageId' = ${messageId} ORDER BY start_after`,
      )
    ).rows.map((row) => new Date(row.start_after).getTime());
  /** The typing of the message is over: its next job has come. */
  const typingOver = (messageId: string) =>
    db
      .update(messages)
      .set({ typingUntil: new Date(Date.now() - 100) })
      .where(eq(messages.id, messageId));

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
        email: `pace-${randomUUID()}@example.test`,
        name: 'Менеджер',
        passwordHash: 'scrypt$placeholder',
        role: 'manager',
      })
      .returning({ id: managers.id });
    managerId = manager!.id;
    // What a watchdog of another file recorded would hold the messages of this one.
    await db.delete(channelWatch).where(eq(channelWatch.channel, 'whatsapp'));
  });

  beforeEach(() => {
    channel = new TestChannel();
    lines.length = 0;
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

  it('reads the pace from the settings of WhatsApp, whose defaults are the starting values', async () => {
    expect(await paceOfSettings(settingsOf({}))()).toEqual(SEND_PACE);
    expect(
      await paceOfSettings(
        settingsOf({
          'whatsapp.sendsPerMinute': 3,
          'whatsapp.sendsPerContactHour': 10,
          'whatsapp.pauseSeconds': 30,
          'whatsapp.pauseJitterSeconds': 0,
          'whatsapp.typingMinSeconds': 4,
          'whatsapp.typingMaxSeconds': 2,
        }),
      )(),
    ).toEqual({
      perMinute: 3,
      perContactHour: 10,
      gapMs: 30_000,
      gapJitterMs: 0,
      typing: { minMs: 4_000, perCharMs: 40, maxMs: 4_000, jitterMs: 1_500 },
    });
    expect(
      (await paceOfSettings(settingsOf({ 'whatsapp.typingMaxSeconds': 0 }))()).typing,
    ).toBeUndefined();
  });

  it('holds the next reply of a conversation back by the pause the settings give', async () => {
    const phone = numberOf();
    const conversationId = await conversationWith(phone);
    const pace = paceOfSettings(
      settingsOf({
        'whatsapp.pauseSeconds': 60,
        'whatsapp.pauseJitterSeconds': 0,
        'whatsapp.typingMaxSeconds': 0,
      }),
    );
    const first = await reply(phone, conversationId);
    await sender([phone], pace).send(first, false);
    const second = await reply(phone, conversationId);

    await sender([phone], pace).send(second, false);

    expect(channel.sent.map((message) => message.messageId)).toEqual([first]);
    expect((await startsOf(second)).at(-1)).toBe(
      (await messageOf(first)).occurredAt.getTime() + 60_000,
    );
  });

  it('shows typing for as long as the settings say', async () => {
    const phone = numberOf();
    const messageId = await reply(phone, await conversationWith(phone));
    const pace = paceOfSettings(
      settingsOf({ 'whatsapp.typingMinSeconds': 5, 'whatsapp.typingMaxSeconds': 5 }),
    );
    const before = Date.now();

    await sender([phone], pace).send(messageId, false);

    expect(channel.prepared.map((message) => message.messageId)).toEqual([messageId]);
    const typing = (await messageOf(messageId)).typingUntil!.getTime() - before;
    expect(typing).toBeGreaterThanOrEqual(5_000);
    expect(typing).toBeLessThan(5_000 + 1_500 + 1_000);
  });

  it('types once and sends once when two first attempts run at once', async () => {
    const phone = numberOf();
    const messageId = await reply(phone, await conversationWith(phone));

    await Promise.all([
      sender([phone], TYPING).send(messageId, false),
      sender([phone], TYPING).send(messageId, false),
    ]);
    expect(channel.prepared).toHaveLength(1);
    expect(channel.attempts).toEqual([]);

    await typingOver(messageId);
    await Promise.all([
      sender([phone], TYPING).send(messageId, false),
      sender([phone], TYPING).send(messageId, false),
    ]);

    expect(channel.prepared).toHaveLength(1);
    expect(channel.sent.map((message) => message.messageId)).toEqual([messageId]);
    expect(channel.attempts).toHaveLength(1);
  });

  it('sends the replies of a conversation in the order they were written', async () => {
    const phone = numberOf();
    const conversationId = await conversationWith(phone);
    const first = await reply(phone, conversationId, 'manager', 'Добрый день!');
    const second = await reply(phone, conversationId, 'manager', 'Подберу тур.');
    const before = Date.now();

    await sender([phone], UNLIMITED).send(second, false);

    expect(channel.attempts).toEqual([]);
    expect((await messageOf(second)).typingUntil).toBeNull();
    expect((await startsOf(second)).at(-1)).toBeGreaterThanOrEqual(before + ORDER_WAIT_MS);

    await sender([phone], UNLIMITED).send(first, false);
    await sender([phone], UNLIMITED).send(second, false);

    expect(channel.sent.map((message) => message.messageId)).toEqual([first, second]);
  });

  it('stops the typing of a reply a manager took while the customer saw it', async () => {
    const phone = numberOf();
    const conversationId = await conversationWith(phone);
    const messageId = await reply(phone, conversationId);
    await sender([phone], TYPING).send(messageId, false);
    expect(channel.prepared).toHaveLength(1);

    await new ConversationModes(pool).takeOver(conversationId, managerId);
    await typingOver(messageId);
    await sender([phone], TYPING).send(messageId, false);

    expect(channel.abandoned).toEqual([{ messageId, numbers: [phone] }]);
    expect(channel.attempts).toEqual([]);
    expect(lines.at(-1)).toEqual({ message: 'message typing stopped', fields: { messageId } });
  });

  it('stops nothing for a reply taken before it was typed', async () => {
    const phone = numberOf();
    const conversationId = await conversationWith(phone);
    const messageId = await reply(phone, conversationId);
    await new ConversationModes(pool).takeOver(conversationId, managerId);

    await sender([phone], TYPING).send(messageId, false);

    expect(channel.prepared).toEqual([]);
    expect(channel.abandoned).toEqual([]);
  });

  it('reads and takes the pace of the number under one lock, so that workers count each other', async () => {
    const phone = numberOf();
    const messageId = await reply(phone, await conversationWith(phone));
    const holder = await pool.connect();
    try {
      await holder.query('BEGIN');
      await holder.query(
        "SELECT pg_advisory_xact_lock(hashtextextended('amin:send-pace:whatsapp', 0))",
      );

      const sending = sender([phone], UNLIMITED).send(messageId, false);
      await waitForPaceWaiter(holder);
      expect(channel.attempts).toEqual([]);
      await holder.query('ROLLBACK');
      await sending;
    } finally {
      // A connection given back inside its transaction would keep the lock, and every later query
      // of the pool would run uncommitted in it.
      await holder.query('ROLLBACK').catch(() => undefined);
      holder.release();
    }

    expect(channel.sent.map((message) => message.messageId)).toEqual([messageId]);
  });
});

/**
 * Resolves once another connection of this database waits for the lock of the pace of WhatsApp. It
 * counts any waiter of the global key `amin:send-pace:whatsapp`: a claim of another test file
 * running in parallel satisfies it too. If a flake shows, run the file with `--no-file-parallelism`.
 */
async function waitForPaceWaiter(client: pg.PoolClient): Promise<void> {
  const key = "hashtextextended('amin:send-pace:whatsapp', 0)";
  for (let attempt = 0; attempt < 200; attempt += 1) {
    const { rows } = await client.query<{ waiting: number }>(
      `SELECT count(*)::int AS waiting FROM pg_locks
        WHERE locktype = 'advisory' AND NOT granted
          AND database = (SELECT oid FROM pg_database WHERE datname = current_database())
          AND objsubid = 1
          AND classid::text::bigint = (${key} >> 32) & 4294967295
          AND objid::text::bigint = ${key} & 4294967295`,
    );
    if (rows[0]!.waiting > 0) return;
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  throw new Error('No claim waited for the lock of the pace');
}
```

Замените содержимое `apps/api/src/channels/whatsapp/waha-gateway.spec.ts` целиком на:

```ts
import { Readable } from 'node:stream';
import { describe, expect, it } from 'vitest';
import type { QueueService } from '../../queue/queue.module.js';
import {
  ChannelSendError,
  MediaUnavailableError,
  type OutgoingMessage,
} from '../channel-gateway.js';
import { WahaCallError, type WahaClient } from './waha-client.js';
import type { WahaEventReader } from './waha-events.js';
import { WahaGateway } from './waha-gateway.js';
import type { WhatsAppContacts } from './whatsapp-contacts.js';

const NUMBER = '996555000111';
const CHAT = `${NUMBER}@c.us`;
const signal = AbortSignal.timeout(5_000);
const MESSAGE: OutgoingMessage = {
  messageId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d10',
  externalId: '3EB0AABBCCDDEEFF0011',
  numbers: [NUMBER, '996555000222'],
  text: 'Есть тур в Анталью',
};

/** WAHA's client as a list of the calls made, each answered by `answers` or nothing. */
function gatewayOver(
  answers: Partial<Record<keyof WahaClient, (...args: unknown[]) => unknown>> = {},
) {
  const calls: [string, ...unknown[]][] = [];
  const client = new Proxy(
    {},
    {
      get:
        (_target, name: string) =>
        (...args: unknown[]) => {
          calls.push([name, ...args.filter((arg) => !(arg instanceof AbortSignal))]);
          const answer = answers[name as keyof WahaClient];
          // A throw of the answer is the promise's rejection, as for an async call.
          return new Promise((resolve) =>
            resolve(answer === undefined ? undefined : answer(...args)),
          );
        },
    },
  ) as WahaClient;
  const marked: Date[] = [];
  const forgotten: Date[] = [];
  const queued: unknown[] = [];
  const contacts = {
    markConnected: (at: Date) => Promise.resolve(void marked.push(at)),
    forgetBefore: (at: Date) => Promise.resolve(void forgotten.push(at)),
  };
  const queue = {
    enqueue: (...args: unknown[]) => Promise.resolve(void queued.push(args)),
  };
  const gateway = new WahaGateway(
    client,
    {} as WahaEventReader,
    contacts as unknown as WhatsAppContacts,
    queue as unknown as QueueService,
  );
  return { gateway, calls, marked, forgotten, queued };
}

const rejecting = (error: Error) => () => {
  throw error;
};

describe('the gateway of WhatsApp (WAHA)', () => {
  it('reads the chat, then types, to the first listed number', async () => {
    const { gateway, calls } = gatewayOver();

    await gateway.prepare(MESSAGE, signal);

    expect(calls).toEqual([
      ['sendSeen', CHAT],
      ['startTyping', CHAT],
    ]);
  });

  it('stops typing, sends the text with the id given before, and goes offline', async () => {
    const { gateway, calls } = gatewayOver();

    await gateway.send(MESSAGE, signal);

    expect(calls).toEqual([
      ['stopTyping', CHAT],
      ['sendText', { chatId: CHAT, text: MESSAGE.text, id: MESSAGE.externalId }],
      ['presence', 'offline'],
    ]);
  });

  it('sends the text even when typing could not be stopped nor the presence set', async () => {
    const { gateway, calls } = gatewayOver({
      stopTyping: rejecting(new WahaCallError('stop typing', 500)),
      presence: rejecting(new WahaCallError('set the presence', 500)),
    });

    await gateway.send(MESSAGE, signal);

    expect(calls.map(([name]) => name)).toEqual(['stopTyping', 'sendText', 'presence']);
  });

  it.each([
    [422, 'WAHA refused the message: HTTP 422', false, false],
    [401, 'WAHA refused the message: HTTP 401', false, false],
    [429, 'WAHA did not take the message: HTTP 429', true, false],
    [408, 'WAHA did not take the message: HTTP 408', false, true],
    [500, 'WAHA did not take the message: HTTP 500', false, true],
  ])(
    'fails a send answered %i, saying whether another attempt may help or the outcome is unknown',
    async (status, text, retryable, outcomeUnknown) => {
      const { gateway } = gatewayOver({
        sendText: rejecting(new WahaCallError('send the message', status)),
      });

      const failure = await gateway.send(MESSAGE, signal).catch((error: unknown) => error);

      expect(failure).toBeInstanceOf(ChannelSendError);
      expect(failure).toMatchObject({ message: text, retryable, outcomeUnknown });
    },
  );

  it.each([
    [463, 'timelock'],
    [475, 'capping'],
  ] as const)(
    'calls a send answered %i a restriction of WhatsApp, neither lasting nor of unknown outcome',
    async (status, restriction) => {
      const { gateway } = gatewayOver({
        sendText: rejecting(new WahaCallError('send the message', status)),
      });

      await expect(gateway.send(MESSAGE, signal)).rejects.toMatchObject({
        message: `WhatsApp restricts messages to new contacts: HTTP ${status}`,
        retryable: false,
        outcomeUnknown: false,
        restriction,
      });
    },
  );

  it('stops typing and goes offline for a reply that will not go, at the first listed number', async () => {
    const { gateway, calls } = gatewayOver();

    await gateway.abandon({ messageId: MESSAGE.messageId, numbers: MESSAGE.numbers }, signal);

    expect(calls).toEqual([
      ['stopTyping', CHAT],
      ['presence', 'offline'],
    ]);
  });

  it('calls a send WAHA did not answer one of unknown outcome, never to be sent again', async () => {
    const { gateway } = gatewayOver({
      sendText: rejecting(new WahaCallError('send the message', undefined, new Error('x'))),
    });

    await expect(gateway.send(MESSAGE, signal)).rejects.toMatchObject({
      message: 'WAHA did not answer',
      retryable: false,
      outcomeUnknown: true,
    });
  });

  it('calls a send that ran into its deadline one of unknown outcome', async () => {
    const aborted = new DOMException('The operation was aborted due to timeout', 'TimeoutError');
    const { gateway } = gatewayOver({
      sendText: rejecting(new WahaCallError('send the message', undefined, aborted)),
    });

    await expect(gateway.send(MESSAGE, signal)).rejects.toMatchObject({ outcomeUnknown: true });
  });

  it('gives the id of a new message in its canonical form', async () => {
    const answers = [`true_${CHAT}_3EB0AA11`, '3EB0BB22', 'not an id'];
    const { gateway } = gatewayOver({ newMessageId: () => answers.shift() });

    expect(await gateway.newMessageId(signal)).toBe('3EB0AA11');
    expect(await gateway.newMessageId(signal)).toBe('3EB0BB22');
    await expect(gateway.newMessageId(signal)).rejects.toThrow(
      'WAHA gave a message id of another form',
    );
  });

  it('fetches the file of a message by its chat and its id, as WAHA gave them', async () => {
    const stream = Readable.from([Buffer.from('photo')]);
    const { gateway, calls } = gatewayOver({
      mediaUrlOf: () => 'http://waha:3000/api/files/default/3EB0AA.jpeg',
      file: () => ({ stream, mimeType: 'image/jpeg', size: 5 }),
    });
    const id = `false_${CHAT}_3EB0AA`;

    const file = await gateway.fetchMedia(
      {
        id: 'e',
        event: 'message.any',
        payload: { payload: { id, from: CHAT, to: 'me@c.us', fromMe: false } },
      },
      0,
      signal,
    );

    expect(file).toEqual({ stream, mimeType: 'image/jpeg', size: 5 });
    expect(calls).toEqual([
      ['mediaUrlOf', CHAT, id],
      ['file', 'http://waha:3000/api/files/default/3EB0AA.jpeg'],
    ]);
  });

  it('says the file is gone when WAHA has it no longer, or the event names none', async () => {
    const { gateway } = gatewayOver({ mediaUrlOf: () => null });
    const event = {
      id: 'e',
      event: 'message.any',
      payload: { payload: { id: 'false_x@c.us_3EB0', from: CHAT, to: 'me', fromMe: false } },
    };

    await expect(gateway.fetchMedia(event, 0, signal)).rejects.toBeInstanceOf(
      MediaUnavailableError,
    );
    await expect(gateway.fetchMedia(event, 1, signal)).rejects.toBeInstanceOf(
      MediaUnavailableError,
    );
    await expect(
      gateway.fetchMedia({ id: 'e', event: 'message.any', payload: {} }, 0, signal),
    ).rejects.toBeInstanceOf(MediaUnavailableError);
  });

  it('keeps the moment the session works and asks for the listed numbers to be resolved', async () => {
    const { gateway, marked, queued } = gatewayOver();
    const at = new Date('2026-10-10T08:00:00Z');

    await gateway.connected(at);

    expect(marked).toEqual([at]);
    expect(queued).toEqual([
      [expect.objectContaining({ name: 'whatsapp.contacts' }), {}, { singletonKey: 'whatsapp' }],
    ]);
  });

  it('forgets what it knew of the number once the session waits for a QR code again', async () => {
    const { gateway, forgotten } = gatewayOver();
    const at = new Date('2026-10-10T09:00:00Z');

    await gateway.unpaired(at);

    expect(forgotten).toEqual([at]);
  });
});
```

Замените содержимое `apps/api/test/support/test-channel.ts` целиком на:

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
  | { kind: 'reaction'; id: string; emoji: string | null; at: string }
  | { kind: 'connected'; at: string }
  | { kind: 'unpaired'; at: string }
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
  /** Every message it showed typing for, in order. */
  readonly prepared: OutgoingMessage[] = [];
  /** Runs inside `prepare`; what it throws, `prepare` throws. */
  beforePrepare: (message: OutgoingMessage) => Promise<void> = () => Promise.resolve();
  /** Every reply whose typing it was told to stop, in order. */
  readonly abandoned: Pick<OutgoingMessage, 'messageId' | 'numbers'>[] = [];

  /** When the channel was told its session works, each time. */
  readonly connections: Date[] = [];
  /** When the channel was told its session waits to be paired again, each time. */
  readonly unpairings: Date[] = [];

  interpret(event: StoredChannelEvent): Promise<readonly ChannelUpdate[]> {
    // A throw of `#read` becomes the promise's rejection, as for any async gateway.
    return new Promise((resolve) => resolve(this.#read(event)));
  }

  #read(event: StoredChannelEvent): readonly ChannelUpdate[] {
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
      case 'reaction':
        return [
          {
            kind: 'reaction',
            ref: { channel: this.channel, externalId: canonical(test.id) },
            emoji: test.emoji,
            reactedAt: new Date(test.at),
          },
        ];
      case 'connected':
        return [{ kind: 'connected', at: new Date(test.at) }];
      case 'unpaired':
        return [{ kind: 'unpaired', at: new Date(test.at) }];
      case 'nothing':
        return [];
      default:
        throw new ChannelEventShapeError(event.id);
    }
  }

  connected(at: Date): Promise<void> {
    this.connections.push(at);
    return Promise.resolve();
  }

  unpaired(at: Date): Promise<void> {
    this.unpairings.push(at);
    return Promise.resolve();
  }

  newMessageId(): Promise<string> {
    this.idsGiven += 1;
    return Promise.resolve(
      this.nextIds.shift() ?? `3EB0${randomBytes(8).toString('hex').toUpperCase()}`,
    );
  }

  async prepare(message: OutgoingMessage): Promise<void> {
    await this.beforePrepare(message);
    this.prepared.push(message);
  }

  abandon(message: Pick<OutgoingMessage, 'messageId' | 'numbers'>): Promise<void> {
    this.abandoned.push(message);
    return Promise.resolve();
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

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `pnpm test`

Expected: FAIL. `Test Files  2 failed | 154 passed (156)` и `Tests  7 failed | 2156 passed (2163)`. В `waha-gateway.spec.ts` — `TypeError: gateway.abandon is not a function`; в `message-sender-pace.int-spec.ts` шесть: `TypeError: paceOfSettings is not a function` (три теста настроек), более поздний ответ ушёл раньше раннего (`expected [ { …(4) } ] to deeply equal []`), «печатает» не снимается (`expected [] to deeply equal [ { …(2) } ]`), захват не ждёт блокировки темпа (`Error: No claim waited for the lock of the pace`). Тесты двух первых захватов и ответа, забранного до «печати», проходят и до реализации: они стерегут то, что уже верно.

- [ ] **Step 3: Написать реализацию**

Замените содержимое `apps/api/src/channels/send-pace.ts` целиком на:

```ts
import { and, desc, eq, gt, inArray, isNotNull, max, or } from 'drizzle-orm';
import type { Db, Tx } from '../db/client.js';
import { type Channel, messages } from '../db/schema.js';
import type { SettingsService } from '../settings/settings.service.js';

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
  /**
   * How long the customer sees "typing…" before a reply (spec, section 8: a minimum that grows with
   * the length of the reply, with a random part). None: the reply goes at once, without typing.
   */
  typing?: TypingPace;
}

/** The time of typing: `minMs` plus `perCharMs` for each character, at most `maxMs`, plus jitter. */
export interface TypingPace {
  minMs: number;
  perCharMs: number;
  maxMs: number;
  jitterMs: number;
}

/**
 * The starting values, cautious (spec, question 7: WAHA advises 30–60 s between the first and the
 * second message and no more than 4 an hour to a contact who answered, too few for a dialog; the
 * values are tried on the test number). The defaults of the settings of the «WhatsApp» group
 * (stage 3, part 6) are these; paceOfSettings reads them.
 */
export const SEND_PACE: SendPace = {
  perMinute: 6,
  perContactHour: 20,
  gapMs: 5_000,
  gapJitterMs: 5_000,
  // 2 s for a word, 8 s for a paragraph or more, and up to 1.5 s more at random.
  typing: { minMs: 2_000, perCharMs: 40, maxMs: 8_000, jitterMs: 1_500 },
};

/** What lengthens typing for each character of a reply, and its random part: code, not settings. */
const TYPING_PER_CHAR_MS = 40;
const TYPING_JITTER_MS = 1_500;

/**
 * The pace as the settings of the «WhatsApp» group give it, read for each message from the
 * settings' cache (stage 3, part 6; «Переносы из части 3»): a change applies within a minute. The
 * longest typing 0 — replies go at once, without "typing…"; a longest typing shorter than the
 * shortest is read as the shortest.
 */
export function paceOfSettings(settings: Pick<SettingsService, 'get'>): () => Promise<SendPace> {
  return async () => {
    const [perMinute, perContactHour, pause, pauseJitter, typingMin, typingMax] = await Promise.all(
      [
        settings.get('whatsapp.sendsPerMinute'),
        settings.get('whatsapp.sendsPerContactHour'),
        settings.get('whatsapp.pauseSeconds'),
        settings.get('whatsapp.pauseJitterSeconds'),
        settings.get('whatsapp.typingMinSeconds'),
        settings.get('whatsapp.typingMaxSeconds'),
      ],
    );
    return {
      perMinute,
      perContactHour,
      gapMs: pause * 1_000,
      gapJitterMs: pauseJitter * 1_000,
      typing:
        typingMax === 0
          ? undefined
          : {
              minMs: typingMin * 1_000,
              perCharMs: TYPING_PER_CHAR_MS,
              maxMs: Math.max(typingMin, typingMax) * 1_000,
              jitterMs: TYPING_JITTER_MS,
            },
    };
  };
}

/**
 * The name of the advisory lock under which a claim of message.send reads and takes the pace of
 * the channel's number (one per channel): the pace holds with any number of workers.
 */
export function paceLockName(channel: Channel): string {
  return `amin:send-pace:${channel}`;
}

/** How long typing shows before a reply of this text (0 without typing). */
export function typingTime(
  text: string,
  pace: SendPace,
  random: () => number = Math.random,
): number {
  if (pace.typing === undefined) return 0;
  const { minMs, perCharMs, maxMs, jitterMs } = pace.typing;
  return Math.min(maxMs, minMs + perCharMs * text.length) + Math.floor(random() * jitterMs);
}

/**
 * What counts as gone out: an outgoing message the channel took, whatever came of it after — and
 * one that is being typed (`queued` with `typing_until`), at the time it will go. Otherwise two
 * replies typed at once would both pass the pace and go out together.
 */
const TAKEN = ['sent', 'delivered', 'read'] as const;
const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const DEFER_TOLERANCE_MS = 1_000;

/**
 * When the next message of the conversation may go out, at `now` or later: the latest of the
 * moments each limit allows; null when it may go now. The time of a message that went out is
 * `occurred_at` (message.send sets it when typing begins — to when it will go — and again when it
 * sends). Reads by the indexes of migration 0014 and
 * by `messages (conversation_id, occurred_at, id)`.
 */
export async function nextSendAt(
  executor: Db | Tx,
  conversationId: string,
  pace: SendPace,
  now: Date,
  random: () => number = Math.random,
): Promise<Date | null> {
  const goneOut = and(
    eq(messages.direction, 'out'),
    or(
      inArray(messages.status, [...TAKEN]),
      and(eq(messages.status, 'queued'), isNotNull(messages.typingUntil)),
    ),
  );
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

Замените содержимое `apps/api/src/channels/channel-gateway.ts` целиком на:

```ts
import type { Readable } from 'node:stream';
import type { InboundMessage, PhoneMessage } from '../conversations/conversations-store.js';
import { describeError } from '../conversations/data-error.js';
import type { DeliveryStatus, MessageRef } from '../conversations/message-changes.js';
import type { Channel, ChannelRestriction } from '../db/schema.js';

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
 * outgoing message, the customer's reaction to a message (an emoji; null — taken back). Every id of
 * a message is in its canonical form (`messages.external_id`). `connected`: the channel's session
 * works (again) — the gateway's own business (ChannelGateway.connected); `unpaired`: the session
 * waits to be paired again — the number was unlinked, from the phone too (ChannelGateway.unpaired).
 */
export type ChannelUpdate =
  | { kind: 'inbound'; message: InboundMessage }
  | { kind: 'from-phone'; message: PhoneMessage }
  | { kind: 'edit'; ref: MessageRef; text: string; editedAt: Date }
  | { kind: 'revoke'; ref: MessageRef; revokedAt: Date }
  | { kind: 'status'; ref: MessageRef; status: DeliveryStatus; error?: string }
  | { kind: 'reaction'; ref: MessageRef; emoji: string | null; reactedAt: Date }
  | { kind: 'connected'; at: Date }
  | { kind: 'unpaired'; at: Date };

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
  /**
   * The customer's numbers that are on the allow-list, at least one — never another of the
   * customer's ids (stage 3, part 3): the gateway sends to the first.
   */
  numbers: readonly string[];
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
 * gateway is down, it said "too many"); otherwise the channel refused it for good. The reason is a
 * sentence about the channel — never the customer's number or the text: it is stored with the
 * message and shown in «Ошибки». `restriction`: WhatsApp restricts the number's messages to new
 * contacts (errors 463, 475) — the message is not failed but held until the restriction ends
 * (message.send, part 5).
 */
export class ChannelSendError extends Error {
  override readonly name = 'ChannelSendError';

  constructor(
    reason: string,
    readonly retryable: boolean,
    /** The channel may have taken the message (no answer, a timeout, a 5xx): it is not sent again. */
    readonly outcomeUnknown = false,
    readonly restriction?: ChannelRestriction,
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
 * An error of `interpret`, `newMessageId`, `prepare`, `send` or `fetchMedia` holds no number, chat, text or
 * address of the channel: the pipeline passes on only ChannelEventShapeError, ChannelSendError and
 * MediaUnavailableError as they are (their texts are the gateway's own sentences) and wraps any
 * other in ChannelCallError.
 */
export interface ChannelGateway {
  readonly channel: Channel;
  /**
   * What the event means; none for an event that changes nothing. Reads the payload and what the
   * platform knows of the channel's contacts (WhatsApp: the LIDs of the listed numbers) — no call
   * outside the process and the database. Throws ChannelEventShapeError for a form it does not read.
   */
  interpret(event: StoredChannelEvent): Promise<readonly ChannelUpdate[]>;
  /** The session works (an update `connected`): what the gateway does then, if anything. */
  connected?(at: Date): Promise<void>;
  /** The session waits to be paired again (an update `unpaired`): what the gateway does then. */
  unpaired?(at: Date): Promise<void>;
  /** A new id for an outgoing message, in the canonical form `messages.external_id` stores. */
  newMessageId(signal: AbortSignal): Promise<string>;
  /**
   * Shows the customer that a reply is coming (WhatsApp: the chat read, then "typing…"), before the
   * pause of typing; `send` ends it. Only a courtesy: message.send logs a failure and goes on.
   */
  prepare(message: OutgoingMessage, signal: AbortSignal): Promise<void>;
  /**
   * Stops showing the customer that a reply is coming: the reply `prepare` began will not go (a
   * manager took the conversation; stage 3, part 6). Only a courtesy, as `prepare`; a channel
   * without "typing…" has none.
   */
  abandon?(
    message: Pick<OutgoingMessage, 'messageId' | 'numbers'>,
    signal: AbortSignal,
  ): Promise<void>;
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

Замените содержимое `apps/api/src/channels/message-sender.ts` целиком на:

```ts
import { Inject, Injectable } from '@nestjs/common';
import { and, eq, gt, inArray, isNull, lt, sql } from 'drizzle-orm';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import type pg from 'pg';
import { ContactAllowList } from '../conversations/contact-allow-list.js';
import { describeError, withoutCustomerData } from '../conversations/data-error.js';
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
import { type HoldReason, holdOf, restrictChannel } from './channel-watch.js';
import { nextSendAt, paceLockName, type SendPace, typingTime } from './send-pace.js';

/**
 * The longest the calls to the channel of one job take, together (a new id, typing, a send): within
 * the worker's 20 s to stop (stage 2, part 5). A slower call is tried again by the job's next
 * attempt.
 */
export const CHANNEL_CALL_TIMEOUT_MS = 10_000;

/**
 * How long one attempt holds the message while it sends it (`sending_until`): longer than the
 * attempt can take (CHANNEL_CALL_TIMEOUT_MS, then one write), as long as pg-boss lets a job run
 * before it retries it (`expireInSeconds` of message.send). No other attempt sends the message
 * before this time.
 */
export const SEND_LEASE_MS = 60_000;

/** A pause shorter than this is not worth a job of its own: the attempt goes on at once. */
const WAIT_TOLERANCE_MS = 1_000;

/** Why a message whose attempt ended without a word is not sent again (stored, shown). */
export const UNKNOWN_OUTCOME =
  'an attempt to send it ended without an answer; it is not sent again';

/** Why a message the channel's library failed to send (not a refusal it explains) is stored as failed. */
export const CHANNEL_NOT_TAKEN = 'the channel did not take the message';

/** Why a message to a contact taken off the allow-list is not sent (stored, shown). */
export const NOT_LISTED = 'the contact is not on the allow-list';

/**
 * The pace message.send keeps: the settings of the «WhatsApp» group, read for each message
 * (paceOfSettings, stage 3 part 6), or a fixed one (the tests).
 */
export const PACE_OF_SENDING = Symbol('PACE_OF_SENDING');
export type PaceSource = SendPace | (() => Promise<SendPace>);

/**
 * How long a message waits for an earlier one of its conversation that is still to go: the
 * messages of a conversation go one by one, in the order they were written (a manager who sends two
 * replies in a row; part 5 «Переносы»: held messages given back at once).
 */
export const ORDER_WAIT_MS = 2_000;
/**
 * An earlier message still to go counts only this long after it was written: one that hangs longer
 * (its job lost) holds back nothing — the conversation is not stuck for ever behind it.
 */
const ORDER_WINDOW_MS = 2 * 60 * 60_000;
/**
 * A reply cancelled while the customer sees "typing…" (a manager took the conversation): its job
 * that comes at the end of the typing stops it, if it comes within this time.
 */
const ABANDON_WITHIN_MS = 60_000;

/** What the claim decided: type, send, wait, hold for the channel, or nothing (the reason is logged). */
type Claim =
  | { type: OutgoingMessage }
  | { send: OutgoingMessage; typeFirst: boolean }
  | {
      skip: 'not-queued' | 'cancelled' | 'refused' | 'missing' | 'unknown-outcome';
      /** The customer saw "typing…" for it: the channel stops showing it. */
      abandon?: boolean;
    }
  | { deferred: Date }
  | { held: HoldReason };

/**
 * `message.send` (spec, section 8 «Общее» and «Порядок на каждый ответ»): sends one outgoing message
 * through its channel, once, as a person would — the chat read and "typing…" first, the reply after
 * a pause that grows with its length.
 *
 * 1. The channel's id of the message comes first and is stored before anything is sent
 *    (`external_id`): every attempt sends the same id, and the channel's echo of our own message
 *    finds it stored — a repeat, not a message a manager wrote from the phone.
 * 2. The claim, one short transaction: the conversation's row is locked first, then the message's
 *    — the order of ConversationModes and of a message from the phone. Only a message still
 *    `queued` goes on; an AI reply to a conversation a manager took is cancelled; a contact whose
 *    numbers are all off the allow-list (read as stored now) gets nothing (`failed`), and the
 *    channel gets only the listed numbers.
 * 3. Typing: the first claim waits for an earlier message of the conversation still to go (the
 *    order of writing), keeps the pace (SendPace, read from the settings: a later job if needed) —
 *    under a lock of the channel's pace, so two workers count each other's messages — marks the
 *    message typed until a moment (`typing_until`; it counts for the pace from now on) and puts the
 *    job of the send in the queue for that moment; then the channel shows "typing…". The worker
 *    never sleeps: a pause is the start time of a job. A reply cancelled meanwhile (a manager took
 *    the conversation) has its typing stopped by that job (ChannelGateway.abandon).
 * 4. The send: the claim takes a lease (`sending_until`) — no other attempt sends the message
 *    until it ends, so two attempts that overlap (a job retried while it still runs, a second
 *    worker) send it once — and puts a guard job in the queue for when it ends. Outside the
 *    transaction the message is read once more (a manager who took the conversation a moment ago
 *    cancelled it), then sent, then `sent`. An attempt that ended without a word (the worker
 *    killed, the database gone between the send and the record) leaves its lease behind: the next
 *    claim — the retry, or the guard — fails the message instead of sending it a second time.
 *
 * A message the channel cannot take now is held, not failed (stage 3, part 5; spec, section 11):
 * while its session does not work as the watchdog last saw it, or while WhatsApp restricts messages
 * to new contacts and this one goes to a new contact (also when a send runs into errors 463 and 475:
 * the restriction is recorded for the channel). A held message keeps its status `queued` and has no
 * job; the watchdog gives it back (ChannelWatch.releaseHeld) once the channel can take it.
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
    @Inject(PACE_OF_SENDING) private readonly pace: PaceSource,
    @InjectPinoLogger(MessageSender.name) private readonly logger: PinoLogger,
  ) {
    this.#gateways = new Map(gateways.map((gateway) => [gateway.channel, gateway]));
  }

  /**
   * `lastAttempt`: no retry follows a failure of this one. `guard`: the job the end of a lease
   * left in the queue — it never sends, it only fails a message whose attempt ended without a word.
   */
  async send(messageId: string, lastAttempt: boolean, guard = false): Promise<void> {
    const [message] = await this.db
      .select({
        channel: messages.channel,
        status: messages.status,
        externalId: messages.externalId,
        typingUntil: messages.typingUntil,
      })
      .from(messages)
      .where(and(eq(messages.id, messageId), eq(messages.direction, 'out')));
    if (message === undefined) {
      this.logger.warn({ messageId }, 'message not sent: no such outgoing message');
      return;
    }
    const gateway = this.#gateways.get(message.channel);
    if (message.status !== 'queued') {
      // A reply cancelled while the customer saw "typing…": this job came at the end of the typing.
      if (!guard && gateway !== undefined && message.status === 'cancelled') {
        const typed = message.typingUntil;
        if (typed !== null && Date.now() - typed.getTime() < ABANDON_WITHIN_MS) {
          await this.#abandon(messageId, gateway);
        }
      }
      return;
    }
    if (guard) {
      await this.#checkLease(messageId);
      return;
    }
    if (gateway === undefined) {
      throw new TerminalJobError(new Error(`the channel ${message.channel} has no gateway`));
    }
    // Read before the claim, not inside its transaction: the settings come from the cache.
    const pace = typeof this.pace === 'function' ? await this.pace() : this.pace;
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
      withTransaction(this.pool, (tx) => this.#claim(tx, messageId, pace)),
    );
    if ('skip' in claim) {
      // An unknown outcome is a failure the manager must see: it is logged as `#fail` logs one.
      const log = claim.skip === 'unknown-outcome' ? 'warn' : 'info';
      this.logger[log]({ messageId, outcome: claim.skip }, 'message not sent');
      if (claim.abandon === true) await this.#abandon(messageId, gateway);
      return;
    }
    if ('deferred' in claim) {
      this.logger.info({ messageId, until: claim.deferred.toISOString() }, 'message deferred');
      return;
    }
    if ('held' in claim) {
      this.logger.info({ messageId, reason: claim.held }, 'message held');
      return;
    }
    if ('type' in claim) {
      await this.#prepare(gateway, claim.type, deadline);
      this.logger.info({ messageId }, 'message typing');
      return;
    }
    if (claim.typeFirst) await this.#prepare(gateway, claim.send, deadline);
    if (!(await this.#stillToSend(messageId))) {
      await this.#release(messageId);
      this.logger.info({ messageId, outcome: 'cancelled' }, 'message not sent');
      await this.#abandon(messageId, gateway);
      return;
    }
    try {
      await gateway.send(claim.send, deadline);
    } catch (error) {
      if (error instanceof ChannelSendError && error.restriction !== undefined) {
        // WhatsApp refused it for now, not for good: held until the restriction ends.
        // The restriction first: a watchdog run between the two never finds the message free to go.
        await restrictChannel(this.db, message.channel, error.restriction);
        await this.#hold(messageId);
        this.logger.warn({ messageId, reason: error.restriction }, 'message held');
        return;
      }
      if (error instanceof ChannelSendError && error.outcomeUnknown) {
        // Sent or not, nobody knows: never sent a second time blindly (owner question 1).
        await this.#fail(messageId, UNKNOWN_OUTCOME);
        throw new TerminalJobError(error);
      }
      const lasting = error instanceof ChannelSendError && !error.retryable;
      if (lasting || lastAttempt) {
        await this.#fail(
          messageId,
          error instanceof ChannelSendError ? error.message : CHANNEL_NOT_TAKEN,
        );
      } else {
        // The channel did not take it: the next attempt may send it at once.
        await this.#release(messageId).catch(() => undefined);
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
        .set({ status: 'sent', error: null, sendingUntil: null })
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

  async #claim(tx: Tx, messageId: string, pace: SendPace): Promise<Claim> {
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
        typingUntil: messages.typingUntil,
        sendingUntil: messages.sendingUntil,
      })
      .from(messages)
      .where(eq(messages.id, messageId))
      .for('update');
    if (conversation === undefined || message === undefined) return { skip: 'missing' };
    if (message.status !== 'queued' || message.externalId === null) return { skip: 'not-queued' };
    if (message.author === 'ai' && conversation.mode === 'human') {
      await tx
        .update(messages)
        .set({ status: 'cancelled', sendingUntil: null, heldAt: null })
        .where(eq(messages.id, messageId));
      return {
        skip: 'cancelled',
        abandon:
          message.typingUntil !== null &&
          Date.now() - message.typingUntil.getTime() < ABANDON_WITHIN_MS,
      };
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
    // Through this transaction: not a second connection of the pool while this one is held.
    const numbers = await this.allowList.listedNumbers(conversation.channel, identities, tx);
    if (numbers.length === 0) {
      await tx
        .update(messages)
        .set({
          status: 'failed',
          error: NOT_LISTED,
          sendingUntil: null,
        })
        .where(eq(messages.id, messageId));
      return { skip: 'refused' };
    }
    const now = new Date();
    if (message.sendingUntil === null) {
      // The channel cannot take it now: it waits, without a job, for the watchdog to give it back.
      const held = await holdOf(tx, conversation.channel, owner.conversationId, now);
      if (held !== null) {
        await tx.update(messages).set({ heldAt: now }).where(eq(messages.id, messageId));
        return { held };
      }
    }
    if (message.sendingUntil !== null) {
      if (message.sendingUntil.getTime() > now.getTime()) {
        // Another attempt is sending it: this one looks again once that one's lease is over.
        return this.#deferTo(tx, messageId, new Date(message.sendingUntil.getTime() + 1_000));
      }
      // An attempt took the lease and never said how it ended: the channel may have the message.
      await tx
        .update(messages)
        .set({ status: 'failed', error: UNKNOWN_OUTCOME, sendingUntil: null })
        .where(eq(messages.id, messageId));
      return { skip: 'unknown-outcome' };
    }
    const outgoing: OutgoingMessage = {
      messageId,
      externalId: message.externalId,
      numbers,
      text: message.text ?? '',
    };
    let typeFirst = false;
    if (message.typingUntil === null) {
      // The messages of a conversation go in the order they were written: an earlier one still to
      // go (not typed yet, not held for the channel) goes first.
      const [earlier] = await tx
        .select({ id: messages.id })
        .from(messages)
        .where(
          and(
            eq(messages.conversationId, owner.conversationId),
            eq(messages.direction, 'out'),
            eq(messages.status, 'queued'),
            isNull(messages.typingUntil),
            isNull(messages.heldAt),
            gt(messages.createdAt, new Date(now.getTime() - ORDER_WINDOW_MS)),
            sql`(${messages.createdAt}, ${messages.id}) < (SELECT m.created_at, m.id FROM messages m WHERE m.id = ${messageId}::uuid)`,
          ),
        )
        .limit(1);
      if (earlier !== undefined) {
        // It cannot go before the pace lets the conversation's next message go either: one look
        // then, not one every 2 s meanwhile (a reply over the hourly limit waits long).
        const paceAt = await nextSendAt(tx, owner.conversationId, pace, now);
        const at = Math.max(now.getTime() + ORDER_WAIT_MS, paceAt?.getTime() ?? 0);
        return this.#deferTo(tx, messageId, new Date(at));
      }
      // One claim of the channel reads and takes the pace at a time, whichever worker runs it:
      // otherwise two would both find the minute free and go out together.
      await tx.execute(
        sql`SELECT pg_advisory_xact_lock(hashtextextended(${paceLockName(conversation.channel)}, 0))`,
      );
      const paced = new Date();
      const deferred = await nextSendAt(tx, owner.conversationId, pace, paced);
      if (deferred !== null) return this.#deferTo(tx, messageId, deferred);
      const typing = typingTime(outgoing.text, pace);
      const until = new Date(paced.getTime() + typing);
      // From now on the message counts for the pace, at the time it will go.
      await tx
        .update(messages)
        .set({ typingUntil: until, occurredAt: until })
        .where(eq(messages.id, messageId));
      if (typing > WAIT_TOLERANCE_MS) {
        await this.queue.enqueue(messageSendQueue, { messageId }, { tx, startAfter: until });
        return { type: outgoing };
      }
      typeFirst = typing > 0;
    } else if (message.typingUntil.getTime() - now.getTime() > WAIT_TOLERANCE_MS) {
      // A job that came before the typing is over (a retry, the guard): it waits for its time.
      return this.#deferTo(tx, messageId, message.typingUntil);
    }
    const leaseEnd = new Date(now.getTime() + SEND_LEASE_MS);
    // The time of the message is when it goes out: the conversation shows it there, and the pace
    // counts it from then.
    await tx
      .update(messages)
      .set({ sendingUntil: leaseEnd, occurredAt: now })
      .where(eq(messages.id, messageId));
    await tx
      .update(conversations)
      .set({ lastMessageAt: sql`greatest(${conversations.lastMessageAt}, ${now})` })
      .where(eq(conversations.id, owner.conversationId));
    // The guard: once the lease is over it finds the message `sent`, or tells an attempt that
    // ended without a word — also after the last attempt, when no retry would come.
    await this.queue.enqueue(
      messageSendQueue,
      { messageId, guard: true },
      { tx, startAfter: new Date(leaseEnd.getTime() + 5_000) },
    );
    return { send: outgoing, typeFirst };
  }

  async #deferTo(tx: Tx, messageId: string, at: Date): Promise<Claim> {
    await this.queue.enqueue(messageSendQueue, { messageId }, { tx, startAfter: at });
    return { deferred: at };
  }

  /** "Typing…" for the customer: a failure is logged without its text, and sending goes on. */
  async #prepare(
    gateway: ChannelGateway,
    message: OutgoingMessage,
    signal: AbortSignal,
  ): Promise<void> {
    try {
      await gateway.prepare(message, signal);
    } catch (error) {
      this.logger.warn(
        { messageId: message.messageId, reason: describeError(error) },
        'message typing not shown',
      );
    }
  }

  /**
   * Whether the message is still to be sent right before it goes: a manager who took the
   * conversation after the claim cancelled it. Read without locks, a moment before the call.
   */
  async #stillToSend(messageId: string): Promise<boolean> {
    const [row] = await withoutCustomerData('read a message', () =>
      this.db.select({ status: messages.status }).from(messages).where(eq(messages.id, messageId)),
    );
    return row?.status === 'queued';
  }

  /**
   * The guard's whole work: a message still `queued` whose lease is over was taken by an attempt
   * that never said how it ended, so it is failed, not sent. A guard never sends — a guard job
   * that found a message the failed attempt gave back would otherwise send it with retries of its
   * own, each leaving a guard of its own.
   */
  async #checkLease(messageId: string): Promise<void> {
    const failed = await withoutCustomerData('check the lease of a message', () =>
      this.db
        .update(messages)
        .set({ status: 'failed', error: UNKNOWN_OUTCOME, sendingUntil: null })
        .where(
          and(
            eq(messages.id, messageId),
            eq(messages.status, 'queued'),
            lt(messages.sendingUntil, sql`now()`),
          ),
        )
        .returning({ id: messages.id }),
    );
    if (failed.length > 0) {
      this.logger.warn({ messageId, reason: UNKNOWN_OUTCOME }, 'message failed');
    }
  }

  /**
   * Stops the "typing…" the customer sees for a reply that will not go (stage 3, part 6): the
   * conversation was taken by a manager while it was typed. Only to the contact's listed numbers,
   * as stored now — none, nothing is called. A courtesy: a failure is logged, nothing more.
   */
  async #abandon(messageId: string, gateway: ChannelGateway): Promise<void> {
    if (gateway.abandon === undefined) return;
    try {
      const [owner] = await this.db
        .select({
          conversationId: conversations.id,
          customerId: conversations.customerId,
          channel: conversations.channel,
        })
        .from(messages)
        .innerJoin(conversations, eq(conversations.id, messages.conversationId))
        .where(eq(messages.id, messageId));
      if (owner === undefined) return;
      // Another reply of the conversation is typed or sent now: its "typing…" stays.
      const [busy] = await this.db
        .select({ id: messages.id })
        .from(messages)
        .where(
          and(
            eq(messages.conversationId, owner.conversationId),
            eq(messages.direction, 'out'),
            eq(messages.status, 'queued'),
            sql`${messages.typingUntil} is not null and ${messages.id} <> ${messageId}::uuid`,
          ),
        )
        .limit(1);
      if (busy !== undefined) return;
      const identities = await this.db
        .select({ kind: customerIdentities.kind, externalId: customerIdentities.externalId })
        .from(customerIdentities)
        .where(
          and(
            eq(customerIdentities.customerId, owner.customerId),
            eq(customerIdentities.channel, owner.channel),
          ),
        );
      const numbers = await this.allowList.listedNumbers(owner.channel, identities);
      if (numbers.length === 0) return;
      await gateway.abandon({ messageId, numbers }, AbortSignal.timeout(CHANNEL_CALL_TIMEOUT_MS));
      this.logger.info({ messageId }, 'message typing stopped');
    } catch (error) {
      this.logger.warn({ messageId, reason: describeError(error) }, 'message typing not stopped');
    }
  }

  /** Holds the message for the channel, giving its lease back: it was not taken. */
  async #hold(messageId: string): Promise<void> {
    await withoutCustomerData('hold a message', () =>
      this.db
        .update(messages)
        .set({ heldAt: sql`now()`, sendingUntil: null })
        .where(and(eq(messages.id, messageId), eq(messages.status, 'queued'))),
    );
  }

  /** Gives the lease back: the message was not handed to the channel. */
  async #release(messageId: string): Promise<void> {
    await withoutCustomerData('release a message', () =>
      this.db.update(messages).set({ sendingUntil: null }).where(eq(messages.id, messageId)),
    );
  }

  async #fail(messageId: string, reason: string): Promise<void> {
    await withoutCustomerData('record a failed message', () =>
      this.db
        .update(messages)
        .set({
          status: 'failed',
          error: reason.slice(0, MESSAGE_ERROR_MAX_LENGTH),
          sendingUntil: null,
        })
        .where(and(eq(messages.id, messageId), eq(messages.status, 'queued'))),
    );
    this.logger.warn({ messageId, reason }, 'message failed');
  }
}
```

Замените содержимое `apps/api/src/channels/whatsapp/waha-gateway.ts` целиком на:

```ts
import * as z from 'zod';
import type { ChannelRestriction } from '../../db/schema.js';
import type { QueueService } from '../../queue/queue.module.js';
import { WHATSAPP_CONTACTS_KEY, whatsappContactsQueue } from '../../queue/queues.js';
import {
  type ChannelGateway,
  type ChannelUpdate,
  ChannelSendError,
  type MediaDownload,
  MediaUnavailableError,
  type OutgoingMessage,
  type StoredChannelEvent,
} from '../channel-gateway.js';
import { WahaCallError, type WahaClient } from './waha-client.js';
import type { WahaEventReader } from './waha-events.js';
import { canonicalMessageId } from './waha-ids.js';
import type { WhatsAppContacts } from './whatsapp-contacts.js';

/** The message of a stored `message.any` whose file is fetched: its id and its chat. */
const StoredMessageSchema = z.looseObject({
  payload: z.looseObject({
    id: z.string().min(1).max(300),
    from: z.string().min(1).max(200),
    to: z.string().min(1).max(200),
    fromMe: z.boolean(),
  }),
});

/** What a send stores when WAHA did not answer (a restart may mend it). */
export const WAHA_NO_ANSWER = 'WAHA did not answer';
/** The start of what a send stores when WAHA did not take the message (5xx, 408; a restart may mend it). */
export const WAHA_NOT_TAKEN = 'WAHA did not take the message:';

/**
 * WhatsApp's gateway: WAHA (spec, section 8), the worker's side of the channel. The webhook is
 * WahaIntake; what an event means is WahaEventReader; this sends, and fetches files.
 *
 * A reply goes as a person's would (spec, section 8 «Порядок на каждый ответ»): `prepare` — the
 * chat read (`sendSeen`), then "typing…" (`startTyping`); after the pause of typing (a job of its
 * own, MessageSender), `send` — `stopTyping`, `sendText` with the id given before (`id`: a repeat
 * is the same message), then the presence `offline`, so the owner's phone keeps its notifications.
 * Only to the first listed number of the customer, as `<number>@c.us`. The steps around the text
 * are a courtesy: their failures do not stop the text; a failure of the text is a ChannelSendError —
 * a restriction of WhatsApp for 463 and 475, lasting for another refusal (HTTP 4xx but 408 and
 * 429), passing otherwise.
 *
 * Every error names the operation and an HTTP status at most (WahaCallError): never the number,
 * the chat, the text or an address of WAHA.
 */
export class WahaGateway implements ChannelGateway {
  readonly channel = 'whatsapp' as const;

  constructor(
    private readonly client: WahaClient,
    private readonly events: WahaEventReader,
    private readonly contacts: WhatsAppContacts,
    private readonly queue: QueueService,
  ) {}

  interpret(event: StoredChannelEvent): Promise<readonly ChannelUpdate[]> {
    return this.events.read(event);
  }

  /** The session works: its first moment is kept, and the listed numbers are resolved again. */
  async connected(at: Date): Promise<void> {
    await this.contacts.markConnected(at);
    await this.queue.enqueue(whatsappContactsQueue, {}, { singletonKey: WHATSAPP_CONTACTS_KEY });
  }

  /**
   * The session waits for a QR code again: the number was unlinked (from the phone, or WhatsApp
   * dropped the device). What the platform knew of it before that moment is forgotten — the moment
   * of connection and the LIDs — so a number paired next starts afresh (its history is not added).
   */
  async unpaired(at: Date): Promise<void> {
    await this.contacts.forgetBefore(at);
  }

  async newMessageId(signal: AbortSignal): Promise<string> {
    const id = canonicalMessageId(await this.client.newMessageId(signal));
    if (id === undefined) throw new Error('WAHA gave a message id of another form');
    return id;
  }

  async prepare(message: OutgoingMessage, signal: AbortSignal): Promise<void> {
    const chatId = chatOf(message);
    await this.client.sendSeen(chatId, signal);
    await this.client.startTyping(chatId, signal);
  }

  /** "Typing…" stops, and the presence goes back to `offline`, for a reply that will not go. */
  async abandon(
    message: Pick<OutgoingMessage, 'messageId' | 'numbers'>,
    signal: AbortSignal,
  ): Promise<void> {
    const chatId = chatOf(message);
    await this.client.stopTyping(chatId, signal);
    await this.client.presence('offline', signal).catch(() => undefined);
  }

  async send(message: OutgoingMessage, signal: AbortSignal): Promise<void> {
    const chatId = chatOf(message);
    await this.client.stopTyping(chatId, signal).catch(() => undefined);
    try {
      await this.client.sendText({ chatId, text: message.text, id: message.externalId }, signal);
    } catch (error) {
      const status = error instanceof WahaCallError ? error.status : undefined;
      const restriction = status === undefined ? undefined : RESTRICTION_OF_STATUS[status];
      if (restriction !== undefined) {
        // WhatsApp refused it, and says why: the number may not write to new contacts for now.
        throw new ChannelSendError(
          `WhatsApp restricts messages to new contacts: HTTP ${status}`,
          false,
          false,
          restriction,
        );
      }
      const lasting =
        status !== undefined && status >= 400 && status < 500 && status !== 408 && status !== 429;
      // Only a refusal (4xx) or "too many" (429) proves WAHA did not send it; anything else —
      // no answer, a timeout, a 5xx, a 408 — may have reached WhatsApp (owner question 1).
      const unknown = !lasting && status !== 429;
      throw new ChannelSendError(
        status === undefined
          ? WAHA_NO_ANSWER
          : lasting
            ? `WAHA refused the message: HTTP ${status}`
            : `${WAHA_NOT_TAKEN} HTTP ${status}`,
        !lasting && !unknown,
        unknown,
      );
    }
    await this.client.presence('offline', signal).catch(() => undefined);
  }

  async fetchMedia(
    event: StoredChannelEvent,
    position: number,
    signal: AbortSignal,
  ): Promise<MediaDownload> {
    const parsed = StoredMessageSchema.safeParse(event.payload);
    // A WhatsApp message has one file at most.
    if (!parsed.success || position !== 0) {
      throw new MediaUnavailableError('the event names no file of WAHA');
    }
    const { id, from, to, fromMe } = parsed.data.payload;
    const url = await this.client.mediaUrlOf(fromMe ? to : from, id, signal);
    if (url === null) throw new MediaUnavailableError('WAHA no longer has the file');
    const file = await this.client.file(url, signal);
    if (file === null) throw new MediaUnavailableError('WAHA no longer has the file');
    return file;
  }
}

/**
 * WhatsApp's limits on new contacts as WAHA answers a send (spec, section 8; 07-channels-refresh):
 * 463 — the reachout timelock, 475 — the quota of new chats is used up.
 */
const RESTRICTION_OF_STATUS: Record<number, ChannelRestriction | undefined> = {
  463: 'timelock',
  475: 'capping',
};

/** The chat a reply goes to: the first listed number of the customer. */
function chatOf(message: Pick<OutgoingMessage, 'numbers'>): string {
  const [number] = message.numbers;
  if (number === undefined) throw new ChannelSendError('the message has no number to go to', false);
  return `${number}@c.us`;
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
import type { WahaClient } from './whatsapp/waha-client.js';
import { WahaEventReader } from './whatsapp/waha-events.js';
import { WahaGateway } from './whatsapp/waha-gateway.js';
import { WAHA_CLIENT, wahaClientProvider } from './whatsapp/waha.providers.js';
import { WhatsAppContacts } from './whatsapp/whatsapp-contacts.js';
import { WhatsAppContactsSync } from './whatsapp/whatsapp-contacts-sync.js';
import { WhatsAppReconciler } from './whatsapp/whatsapp-reconcile.js';
import { WhatsAppWatchdog } from './whatsapp/whatsapp-watchdog.js';

/**
 * The channels in the worker: the jobs `webhook.process`, `media.fetch`, `message.send`,
 * `whatsapp.contacts`, `channel.watchdog` and `channel.reconcile`, and OutgoingMessages for the replies of the AI (stage 4). The gateways are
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
        WhatsAppContactsSync,
        ChannelWatch,
        WhatsAppWatchdog,
        WhatsAppReconciler,
      ],
      exports: [
        ChannelEventProcessor,
        MediaFetcher,
        MessageSender,
        OutgoingMessages,
        WhatsAppContactsSync,
        WhatsAppWatchdog,
        WhatsAppReconciler,
        FILE_STORAGE,
      ],
    };
  }
}
```

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `pnpm test`

Expected: PASS. `Test Files  156 passed (156)` и `Tests  2163 passed (2163)`.

- [ ] **Step 5: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Test Files  156 passed (156)` и `Tests  2163 passed (2163)`.

- [ ] **Step 6: Коммит**

```bash
git add apps/api/src apps/api/test
git commit -m "feat(channels): the pace of the settings, one lock for every worker, a conversation in the order written; the typing of a reply taken back stops" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Run: `git status --short`

Expected: пустой вывод.


### Task 5: API раздела «Диалоги»

Списки диалогов, диалог, переписка постранично, ответ менеджера через очередь, «взять», «вернуть AI», «закрыть», «прочитано» (спецификация, раздел 9).

**Files:**
- Create: `packages/contracts/src/conversations.ts`, `apps/api/src/conversations/conversations-reader.ts`, `apps/api/src/conversations/conversations.controller.ts`, `apps/api/src/conversations/conversations-admin.module.ts`
- Modify: `packages/contracts/src/index.ts` (весь файл), `apps/api/src/web.module.ts` (весь файл: `ConversationsAdminModule`)
- Test: `packages/contracts/src/conversations.spec.ts`, `apps/api/test/conversations-api.int-spec.ts`

**Interfaces:**
- Consumes (задачи 1, 3; части 1–5): индексы `0017`, `ConversationModes`, `OutgoingMessages`, `SettingsService.current`, `time-cursor.ts` (`microsOf`, `olderThan`, `readTimeCursor`, `writeTimeCursor`), `ErrorLogCursorSchema`.
- Produces: контракты `CONVERSATION_MODES`, `CONVERSATION_STATUSES`, `CONVERSATION_ATTENTIONS`, `MESSAGE_DIRECTIONS`, `MESSAGE_AUTHORS`, `MESSAGE_TYPES`, `MESSAGE_STATUSES`, `ATTACHMENT_STATUSES`, `CONVERSATION_FILTERS`, `ConversationsQuerySchema`, `ConversationSummarySchema`, `ConversationsResponseSchema`, `MessagesQuerySchema`, `MessageViewSchema`, `AttachmentViewSchema`, `MessagesResponseSchema`, `ReplyRequestSchema` (`REPLY_MAX_LENGTH` 4096), `ReplyResponseSchema`, `ConversationsErrorCode`; маршруты `GET /api/conversations`, `GET /api/conversations/:id`, `GET /api/conversations/:id/messages`, `POST /api/conversations/:id/messages` (201), `POST …/takeover`, `…/return-to-ai`, `…/close`, `…/read` (200, диалог после действия); `ConversationsReader.list/get/messages`.

- [ ] **Step 1: Написать падающие тесты**

Создайте `packages/contracts/src/conversations.spec.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { ConversationsQuerySchema, REPLY_MAX_LENGTH, ReplyRequestSchema } from './conversations.js';

describe('the requests of the «Диалоги» section', () => {
  it('lists the open conversations unless a list is asked for, and no list it does not have', () => {
    expect(ConversationsQuerySchema.parse({})).toEqual({ filter: 'open' });
    expect(ConversationsQuerySchema.parse({ filter: 'mine' })).toEqual({ filter: 'mine' });
    expect(ConversationsQuerySchema.safeParse({ filter: 'all' }).success).toBe(false);
    expect(ConversationsQuerySchema.safeParse({ before: '1' }).success).toBe(false);
  });

  it('takes a reply without the spaces around it, neither empty nor too long', () => {
    expect(ReplyRequestSchema.parse({ text: '  Добрый день!\n' })).toEqual({
      text: 'Добрый день!',
    });
    expect(ReplyRequestSchema.safeParse({ text: ' \n ' }).success).toBe(false);
    expect(ReplyRequestSchema.safeParse({ text: 'а'.repeat(REPLY_MAX_LENGTH) }).success).toBe(true);
    expect(ReplyRequestSchema.safeParse({ text: 'а'.repeat(REPLY_MAX_LENGTH + 1) }).success).toBe(
      false,
    );
  });
});
```

Создайте `apps/api/test/conversations-api.int-spec.ts`:

```ts
import { randomUUID } from 'node:crypto';
import {
  ATTACHMENT_STATUSES,
  CONVERSATION_ATTENTIONS,
  CONVERSATION_MODES,
  CONVERSATION_STATUSES,
  ConversationSummarySchema,
  ConversationsResponseSchema,
  MESSAGE_AUTHORS,
  MESSAGE_DIRECTIONS,
  MESSAGE_STATUSES,
  MESSAGE_TYPES,
  MessagesResponseSchema,
} from '@amin/contracts';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { eq, inArray, sql } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { Db } from '../src/db/client.js';
import { DATABASE } from '../src/db/database.module.js';
import * as schema from '../src/db/schema.js';
import {
  attachments,
  conversations,
  customerIdentities,
  customers,
  messages,
  settings,
} from '../src/db/schema.js';
import { signIn, type SignedInManager } from './support/auth.js';
import { createTestApp } from './support/create-test-app.js';

/** A number of this file: tests of other files never list it. */
const numberOf = () => `9968${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`;
/** Later than anything other files store: this file's conversations head every list. */
const FUTURE = Date.parse('2099-01-01T00:00:00Z');
const MINUTE = 60_000;
const WAHA = {
  WAHA_URL: 'http://127.0.0.1:9',
  WAHA_API_KEY: 'test-waha-api-key-0123456789abcdef01234',
};

/** `GET`/`POST /api/conversations…` (stage 3, part 6). */
describe('the conversations of the admin panel', () => {
  let app: NestFastifyApplication;
  let bare: NestFastifyApplication;
  let db: Db;
  let manager: SignedInManager;
  let other: SignedInManager;
  const created: string[] = [];

  const call = async (
    method: 'GET' | 'POST',
    url: string,
    options: { as?: SignedInManager; body?: unknown; on?: NestFastifyApplication } = {},
  ) =>
    (options.on ?? app).inject({
      method,
      url: `/api${url}`,
      headers: { cookie: (options.as ?? manager).cookie },
      ...(options.body === undefined ? {} : { payload: options.body as object }),
    });
  const list = async (query = '', as?: SignedInManager) => {
    const res = await call('GET', `/conversations${query}`, { as });
    expect(res.statusCode).toBe(200);
    return ConversationsResponseSchema.parse(res.json());
  };
  /** The allow-list as stored: the settings an administrator would save. */
  const listNumbers = async (numbers: string[]) => {
    await db
      .insert(settings)
      .values({ key: 'whatsapp.allowedNumbers', value: numbers })
      .onConflictDoUpdate({ target: settings.key, set: { value: numbers } });
  };

  /** A customer with a number and a conversation, its latest message `minutes` after FUTURE. */
  const conversation = async (
    minutes: number,
    values: Partial<typeof conversations.$inferInsert> = {},
    phone = numberOf(),
  ) => {
    const [customer] = await db
      .insert(customers)
      .values({ phone, name: `Клиент ${minutes}` })
      .returning();
    created.push(customer!.id);
    await db
      .insert(customerIdentities)
      .values({ customerId: customer!.id, channel: 'whatsapp', kind: 'phone', externalId: phone });
    const [row] = await db
      .insert(conversations)
      .values({
        customerId: customer!.id,
        channel: 'whatsapp',
        mode: 'ai',
        lastMessageAt: new Date(FUTURE + minutes * MINUTE),
        ...values,
      })
      .returning();
    return { id: row!.id, customerId: customer!.id, phone };
  };
  const message = async (
    conversationId: string,
    minutes: number,
    values: Partial<typeof messages.$inferInsert> = {},
  ) => {
    const [row] = await db
      .insert(messages)
      .values({
        conversationId,
        channel: 'whatsapp',
        direction: 'in',
        author: 'customer',
        type: 'text',
        text: `Сообщение ${minutes}`,
        externalId: `test-conversations-${randomUUID()}`,
        status: 'received',
        occurredAt: new Date(FUTURE + minutes * MINUTE),
        ...values,
      })
      .returning();
    return row!.id;
  };

  beforeAll(async () => {
    app = await createTestApp({ env: WAHA });
    bare = await createTestApp();
    db = app.get<Db>(DATABASE);
    manager = await signIn(app, { role: 'manager' });
    other = await signIn(app, { role: 'manager' });
  });

  afterEach(async () => {
    if (created.length > 0) {
      const ids = (
        await db
          .select({ id: messages.id })
          .from(messages)
          .innerJoin(conversations, eq(conversations.id, messages.conversationId))
          .where(inArray(conversations.customerId, created))
      ).map((row) => row.id);
      if (ids.length > 0) {
        await db.execute(
          sql`DELETE FROM pgboss.job WHERE name = 'message.send' AND data ->> 'messageId' IN ${ids}`,
        );
      }
      await db.delete(conversations).where(inArray(conversations.customerId, created));
      await db.delete(customers).where(inArray(customers.id, created));
      created.length = 0;
    }
    await db.delete(settings).where(eq(settings.key, 'whatsapp.allowedNumbers'));
  });

  afterAll(async () => {
    await app.close();
    await bare.close();
  });

  it('knows the values the tables know', () => {
    expect([...CONVERSATION_MODES]).toEqual([...schema.CONVERSATION_MODES]);
    expect([...CONVERSATION_STATUSES]).toEqual([...schema.CONVERSATION_STATUSES]);
    expect([...CONVERSATION_ATTENTIONS]).toEqual([...schema.CONVERSATION_ATTENTIONS]);
    expect([...MESSAGE_DIRECTIONS]).toEqual([...schema.MESSAGE_DIRECTIONS]);
    expect([...MESSAGE_AUTHORS]).toEqual([...schema.MESSAGE_AUTHORS]);
    expect([...MESSAGE_TYPES]).toEqual([...schema.MESSAGE_TYPES]);
    expect([...MESSAGE_STATUSES]).toEqual([...schema.MESSAGE_STATUSES]);
    expect([...ATTACHMENT_STATUSES]).toEqual([...schema.ATTACHMENT_STATUSES]);
  });

  it('needs a session, and no admin role', async () => {
    expect((await app.inject({ method: 'GET', url: '/api/conversations' })).statusCode).toBe(401);
    expect((await call('GET', '/conversations')).statusCode).toBe(200);
  });

  it('lists the open conversations newest first by their latest message, page by page', async () => {
    const ours: string[] = [];
    for (let minutes = 0; minutes < 52; minutes += 1) ours.push((await conversation(minutes)).id);
    const newest = [...ours].reverse();

    const first = await list();
    expect(first.conversations.map((entry) => entry.id)).toEqual(newest.slice(0, 50));
    expect(first.nextBefore).not.toBeNull();
    const second = await list(`?before=${first.nextBefore}`);
    expect(second.conversations.slice(0, 2).map((entry) => entry.id)).toEqual(newest.slice(50));
  });

  it('shows a conversation with its customer, its latest message, who holds it and whether it is listed', async () => {
    const listed = await conversation(1, { unreadCount: 2 });
    const unlisted = await conversation(2, {
      mode: 'human',
      assignedManagerId: manager.manager.id,
    });
    await message(listed.id, 0, { text: 'Первое' });
    await message(listed.id, 1, { text: 'Хочу в Турцию на неделю'.repeat(10) });
    await message(unlisted.id, 2, { deletedAt: new Date() });
    await listNumbers([listed.phone]);

    const entries = (await list()).conversations;

    expect(entries.find((entry) => entry.id === listed.id)).toEqual({
      id: listed.id,
      channel: 'whatsapp',
      customer: { id: listed.customerId, name: 'Клиент 1', phone: listed.phone },
      mode: 'ai',
      status: 'open',
      preexisting: false,
      assignedManager: null,
      unreadCount: 2,
      attention: null,
      attentionAt: null,
      lastMessageAt: new Date(FUTURE + MINUTE).toISOString(),
      lastMessage: {
        author: 'customer',
        type: 'text',
        text: 'Хочу в Турцию на неделю'.repeat(10).slice(0, 120),
        deleted: false,
      },
      listed: true,
    });
    expect(entries.find((entry) => entry.id === unlisted.id)).toMatchObject({
      mode: 'human',
      assignedManager: { id: manager.manager.id, name: manager.manager.name },
      lastMessage: { deleted: true },
      listed: false,
    });
  });

  it('lists the open conversations of the manager, those waiting for a manager, and the closed ones', async () => {
    const mine = await conversation(1, { assignedManagerId: manager.manager.id });
    const theirs = await conversation(2, { assignedManagerId: other.manager.id });
    const waiting = await conversation(3, {
      attention: 'late_message',
      attentionAt: new Date(),
    });
    const closed = await conversation(4, { status: 'closed' });
    const ours = new Set([mine.id, theirs.id, waiting.id, closed.id]);
    const idsOf = async (query: string, as?: SignedInManager) =>
      (await list(query, as)).conversations.map((entry) => entry.id).filter((id) => ours.has(id));

    expect(await idsOf('?filter=open')).toEqual([waiting.id, theirs.id, mine.id]);
    expect(await idsOf('?filter=mine')).toEqual([mine.id]);
    expect(await idsOf('?filter=mine', other)).toEqual([theirs.id]);
    expect(await idsOf('?filter=attention')).toEqual([waiting.id]);
    expect(await idsOf('?filter=closed')).toEqual([closed.id]);
    expect((await call('GET', '/conversations?filter=all')).statusCode).toBe(400);
  });

  it('shows one conversation, 404 for one that is not there and 400 for an id that is not one', async () => {
    const { id } = await conversation(1);

    const res = await call('GET', `/conversations/${id}`);
    expect(res.statusCode).toBe(200);
    expect(ConversationSummarySchema.parse(res.json()).id).toBe(id);
    expect((await call('GET', `/conversations/${randomUUID()}`)).statusCode).toBe(404);
    expect((await call('GET', '/conversations/not-an-id')).statusCode).toBe(400);
    expect((await call('GET', `/conversations/${randomUUID()}/messages`)).statusCode).toBe(404);
  });

  it('shows the messages newest first, page by page, with their files, edits, deletion, status and hold', async () => {
    const { id } = await conversation(100);
    const ids: string[] = [];
    for (let minutes = 0; minutes < 51; minutes += 1) ids.push(await message(id, minutes));
    const edited = await message(id, 60, {
      text: 'Хочу в Анталью',
      editedAt: new Date(FUTURE + 61 * MINUTE),
      editHistory: [
        { text: 'Хочу в Турцию', replacedAt: new Date(FUTURE + 61 * MINUTE).toISOString() },
      ],
      deletedAt: new Date(FUTURE + 62 * MINUTE),
      reaction: '👍',
      reactedAt: new Date(),
      type: 'image',
    });
    const [file] = await db
      .insert(attachments)
      .values({
        messageId: edited,
        position: 0,
        mimeType: 'image/jpeg',
        size: 2048,
        status: 'pending',
      })
      .returning();
    const held = await message(id, 70, {
      direction: 'out',
      author: 'manager',
      managerId: manager.manager.id,
      status: 'queued',
      externalId: null,
      heldAt: new Date(FUTURE + 70 * MINUTE),
    });
    const failed = await message(id, 80, {
      direction: 'out',
      author: 'ai',
      status: 'failed',
      error: 'WAHA refused the message: HTTP 422',
      externalId: null,
    });

    const res = await call('GET', `/conversations/${id}/messages`);
    expect(res.statusCode).toBe(200);
    const first = MessagesResponseSchema.parse(res.json());

    expect(first.messages.slice(0, 3).map((entry) => entry.id)).toEqual([failed, held, edited]);
    expect(first.messages[0]).toMatchObject({
      status: 'failed',
      error: 'WAHA refused the message: HTTP 422',
    });
    expect(first.messages[1]).toMatchObject({
      direction: 'out',
      author: 'manager',
      managerName: manager.manager.name,
      status: 'queued',
      heldAt: new Date(FUTURE + 70 * MINUTE).toISOString(),
    });
    expect(first.messages[2]).toEqual({
      id: edited,
      direction: 'in',
      author: 'customer',
      managerName: null,
      type: 'image',
      text: 'Хочу в Анталью',
      editHistory: [
        { text: 'Хочу в Турцию', replacedAt: new Date(FUTURE + 61 * MINUTE).toISOString() },
      ],
      editedAt: new Date(FUTURE + 61 * MINUTE).toISOString(),
      deletedAt: new Date(FUTURE + 62 * MINUTE).toISOString(),
      status: 'received',
      error: null,
      heldAt: null,
      reaction: '👍',
      occurredAt: new Date(FUTURE + 60 * MINUTE).toISOString(),
      attachments: [
        {
          id: file!.id,
          mimeType: 'image/jpeg',
          fileName: null,
          size: 2048,
          duration: null,
          status: 'pending',
        },
      ],
    });
    expect(first.messages).toHaveLength(50);
    const second = MessagesResponseSchema.parse(
      (await call('GET', `/conversations/${id}/messages?before=${first.nextBefore}`)).json(),
    );
    expect(second.messages.map((entry) => entry.id)).toEqual(ids.slice(0, 4).reverse());
    expect(second.nextBefore).toBeNull();
  });

  it('queues a reply of the manager: the conversation becomes theirs, the AI replies not sent are cancelled', async () => {
    const { id, phone } = await conversation(1);
    await message(id, 1);
    const aiReply = await message(id, 2, {
      direction: 'out',
      author: 'ai',
      status: 'queued',
      externalId: null,
    });
    await listNumbers([phone]);

    const res = await call('POST', `/conversations/${id}/messages`, {
      body: { text: '  Добрый день! Подберу тур.  ' },
    });

    expect(res.statusCode).toBe(201);
    const { messageId } = res.json<{ messageId: string }>();
    const [stored] = await db.select().from(messages).where(eq(messages.id, messageId));
    expect(stored).toMatchObject({
      direction: 'out',
      author: 'manager',
      managerId: manager.manager.id,
      text: 'Добрый день! Подберу тур.',
      status: 'queued',
    });
    const [cancelled] = await db.select().from(messages).where(eq(messages.id, aiReply));
    expect(cancelled!.status).toBe('cancelled');
    const [jobs] = (
      await db.execute<{ count: number }>(
        sql`SELECT count(*)::int AS count FROM pgboss.job WHERE name = 'message.send' AND data ->> 'messageId' = ${messageId}`,
      )
    ).rows;
    expect(jobs!.count).toBe(1);
    expect(
      ConversationSummarySchema.parse((await call('GET', `/conversations/${id}`)).json()),
    ).toMatchObject({ mode: 'human', assignedManager: { id: manager.manager.id } });
  });

  it('refuses a reply to a contact not on the list, an empty or too long one, and one while WhatsApp is not configured', async () => {
    const { id, phone } = await conversation(1);

    const refused = await call('POST', `/conversations/${id}/messages`, {
      body: { text: 'Здравствуйте' },
    });
    expect(refused.statusCode).toBe(409);
    expect(refused.json()).toMatchObject({ code: 'CONVERSATION_NOT_LISTED' });

    await listNumbers([phone]);
    expect(
      (await call('POST', `/conversations/${id}/messages`, { body: { text: '   ' } })).statusCode,
    ).toBe(400);
    expect(
      (await call('POST', `/conversations/${id}/messages`, { body: { text: 'а'.repeat(4097) } }))
        .statusCode,
    ).toBe(400);
    expect(
      (await call('POST', `/conversations/${randomUUID()}/messages`, { body: { text: 'Да' } }))
        .statusCode,
    ).toBe(404);

    const bareManager = await signIn(bare, { role: 'manager' });
    const notConfigured = await call('POST', `/conversations/${id}/messages`, {
      on: bare,
      as: bareManager,
      body: { text: 'Здравствуйте' },
    });
    expect(notConfigured.statusCode).toBe(409);
    expect(notConfigured.json()).toMatchObject({ code: 'CONVERSATION_CHANNEL_NOT_CONFIGURED' });
    const sent = await db.select().from(messages).where(eq(messages.conversationId, id));
    expect(sent).toEqual([]);
  });

  it('takes a conversation, gives it back to the AI, closes it and marks it read, each time answering it as it is now', async () => {
    const { id } = await conversation(1, {
      unreadCount: 3,
      attention: 'late_message',
      attentionAt: new Date(),
    });
    const act = async (action: string) => {
      const res = await call('POST', `/conversations/${id}/${action}`);
      expect(res.statusCode).toBe(200);
      return ConversationSummarySchema.parse(res.json());
    };

    expect(await act('takeover')).toMatchObject({
      mode: 'human',
      assignedManager: { id: manager.manager.id },
      attention: null,
    });
    expect(await act('read')).toMatchObject({ unreadCount: 0 });
    expect(await act('return-to-ai')).toMatchObject({ mode: 'ai', assignedManager: null });
    expect(await act('close')).toMatchObject({ status: 'closed' });
    expect((await call('POST', `/conversations/${randomUUID()}/takeover`)).statusCode).toBe(404);
  });

  it('refuses an action sent from another site', async () => {
    const { id } = await conversation(1);

    const res = await app.inject({
      method: 'POST',
      url: `/api/conversations/${id}/takeover`,
      headers: { cookie: manager.cookie, origin: 'https://evil.example' },
    });

    expect(res.statusCode).toBe(403);
    const [row] = await db.select().from(conversations).where(eq(conversations.id, id));
    expect(row!.mode).toBe('ai');
  });
});
```

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `pnpm test`

Expected: FAIL. `Test Files  2 failed | 156 passed (158)` и `Tests  11 failed | 2163 passed (2174)`. `conversations.spec.ts` не загружается (`Error: Cannot find module './conversations.js'`); в `conversations-api.int-spec.ts` падают все одиннадцать тестов — маршрутов ещё нет (`expected 404 to be 200`, `… to be 201`, `… to be 401`, `… to be 403`, `… to be 409`), списков значений в контрактах нет (`TypeError: CONVERSATION_MODES is not iterable`).

- [ ] **Step 3: Написать реализацию**

Создайте `packages/contracts/src/conversations.ts`:

```ts
import * as z from 'zod';
import { ErrorLogCursorSchema } from './error-log.js';

/*
 * The «Диалоги» section (spec, section 9; stage 3, part 6): the conversations the platform stored —
 * only those of the WhatsApp allow-list, since nothing else is ever stored — their messages, a
 * manager's reply and the manager's actions (take, give back to the AI, close). Every signed-in
 * manager, of either role. The lists of values are the API's tables' own (a test checks that the
 * two agree).
 */

export const CONVERSATION_MODES = ['ai', 'human'] as const;
export type ConversationMode = (typeof CONVERSATION_MODES)[number];
export const CONVERSATION_STATUSES = ['open', 'closed'] as const;
export type ConversationStatus = (typeof CONVERSATION_STATUSES)[number];
/** Why a conversation waits for a manager: `late_message` — a message came too late for the AI. */
export const CONVERSATION_ATTENTIONS = ['late_message'] as const;
export type ConversationAttention = (typeof CONVERSATION_ATTENTIONS)[number];
export const MESSAGE_DIRECTIONS = ['in', 'out'] as const;
export type MessageDirection = (typeof MESSAGE_DIRECTIONS)[number];
/** The customer, the AI, a manager (in the panel, or from the phone), the platform itself. */
export const MESSAGE_AUTHORS = ['customer', 'ai', 'manager', 'system'] as const;
export type MessageAuthor = (typeof MESSAGE_AUTHORS)[number];
export const MESSAGE_TYPES = ['text', 'image', 'audio', 'video', 'document', 'other'] as const;
export type MessageType = (typeof MESSAGE_TYPES)[number];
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
export const ATTACHMENT_STATUSES = ['pending', 'stored', 'failed'] as const;
export type AttachmentStatus = (typeof ATTACHMENT_STATUSES)[number];

/**
 * The lists of the section: `open` — every open conversation; `mine` — the open ones assigned to
 * the manager asking; `attention` — those that wait for a manager (a message came too late for the
 * AI); `closed` — the closed ones.
 */
export const CONVERSATION_FILTERS = ['open', 'mine', 'attention', 'closed'] as const;
export type ConversationFilter = (typeof CONVERSATION_FILTERS)[number];

/** Conversations on a page of a list, and messages on a page of a conversation. */
export const CONVERSATIONS_PAGE_SIZE = 50;
export const MESSAGES_PAGE_SIZE = 50;
/** The longest reply a manager sends from the panel. */
export const REPLY_MAX_LENGTH = 4096;
/** The latest message of a conversation is shown in its list cut to this many characters. */
export const PREVIEW_MAX_LENGTH = 120;

const Iso = z.iso.datetime({ offset: true });

/** Query of `GET /api/conversations`: newest first (by the latest message), page by page. */
export const ConversationsQuerySchema = z.object({
  filter: z.enum(CONVERSATION_FILTERS).default('open'),
  before: ErrorLogCursorSchema.optional(),
});
export type ConversationsQuery = z.infer<typeof ConversationsQuerySchema>;

/** One conversation as the list and the header of the conversation show it. */
export const ConversationSummarySchema = z.object({
  id: z.uuid(),
  channel: z.literal('whatsapp'),
  customer: z.object({
    id: z.uuid(),
    /** As the customer gave it, or as the channel showed it; null until known. */
    name: z.string().nullable(),
    /** Digits of the international number (`formatPhoneNumber` shows them); null until known. */
    phone: z.string().nullable(),
  }),
  mode: z.enum(CONVERSATION_MODES),
  status: z.enum(CONVERSATION_STATUSES),
  /** The contact existed in WhatsApp before the number was connected. */
  preexisting: z.boolean(),
  assignedManager: z.object({ id: z.uuid(), name: z.string() }).nullable(),
  /** The customer's messages since a manager last read the conversation. */
  unreadCount: z.int().min(0),
  attention: z.enum(CONVERSATION_ATTENTIONS).nullable(),
  attentionAt: Iso.nullable(),
  lastMessageAt: Iso,
  /** The latest message, its text cut to PREVIEW_MAX_LENGTH; null when none is stored. */
  lastMessage: z
    .object({
      author: z.enum(MESSAGE_AUTHORS),
      type: z.enum(MESSAGE_TYPES),
      text: z.string().nullable(),
      deleted: z.boolean(),
    })
    .nullable(),
  /**
   * The contact is on the allow-list as it is stored now: only then can a reply go (a number taken
   * off the list keeps its stored conversation, and gets nothing more).
   */
  listed: z.boolean(),
});
export type ConversationSummary = z.infer<typeof ConversationSummarySchema>;

/** Response of `GET /api/conversations`. */
export const ConversationsResponseSchema = z.object({
  conversations: z.array(ConversationSummarySchema),
  /** Pass as `before` for the next, older page; null when there is none. */
  nextBefore: ErrorLogCursorSchema.nullable(),
});
export type ConversationsResponse = z.infer<typeof ConversationsResponseSchema>;

/** Query of `GET /api/conversations/:id/messages`: newest first, page by page. */
export const MessagesQuerySchema = z.object({
  before: ErrorLogCursorSchema.optional(),
});
export type MessagesQuery = z.infer<typeof MessagesQuerySchema>;

/** A file of a message: what the panel shows of it; the file itself is `GET /api/attachments/:id`. */
export const AttachmentViewSchema = z.object({
  id: z.uuid(),
  mimeType: z.string().nullable(),
  fileName: z.string().nullable(),
  /** Bytes; null until known. */
  size: z.int().min(0).nullable(),
  /** Seconds of a voice message or a video. */
  duration: z.int().min(0).nullable(),
  status: z.enum(ATTACHMENT_STATUSES),
});
export type AttachmentView = z.infer<typeof AttachmentViewSchema>;

/** One message of a conversation. */
export const MessageViewSchema = z.object({
  id: z.uuid(),
  direction: z.enum(MESSAGE_DIRECTIONS),
  author: z.enum(MESSAGE_AUTHORS),
  /** The manager who wrote it in the panel; null for every other message (from the phone too). */
  managerName: z.string().nullable(),
  type: z.enum(MESSAGE_TYPES),
  /** The current version of the text, or the caption of a file. */
  text: z.string().nullable(),
  /** The versions before the current one, oldest first (the message was edited). */
  editHistory: z.array(z.object({ text: z.string().nullable(), replacedAt: Iso })),
  editedAt: Iso.nullable(),
  /** The customer deleted it; its text stays for the manager. */
  deletedAt: Iso.nullable(),
  status: z.enum(MESSAGE_STATUSES),
  /** Why sending failed; never the customer's data. */
  error: z.string().nullable(),
  /** It waits for the channel (the session does not work, or WhatsApp restricts the number). */
  heldAt: Iso.nullable(),
  /** The customer's reaction (an emoji). */
  reaction: z.string().nullable(),
  /** When it was written, or when it goes out (an outgoing message). */
  occurredAt: Iso,
  attachments: z.array(AttachmentViewSchema),
});
export type MessageView = z.infer<typeof MessageViewSchema>;

/** Response of `GET /api/conversations/:id/messages`: newest first. */
export const MessagesResponseSchema = z.object({
  messages: z.array(MessageViewSchema),
  nextBefore: ErrorLogCursorSchema.nullable(),
});
export type MessagesResponse = z.infer<typeof MessagesResponseSchema>;

/** Body of `POST /api/conversations/:id/messages`: a manager's reply. */
export const ReplyRequestSchema = z.object({
  text: z.string().trim().min(1).max(REPLY_MAX_LENGTH),
});
export type ReplyRequest = z.infer<typeof ReplyRequestSchema>;

/** Response of the reply: the message is queued; it goes out at the pace of the number. */
export const ReplyResponseSchema = z.object({ messageId: z.uuid() });
export type ReplyResponse = z.infer<typeof ReplyResponseSchema>;

/** The codes of the section's refusals, for the panel's messages. */
export const ConversationsErrorCode = {
  /** 409: the contact is no longer on the allow-list: no reply goes to it. */
  notListed: 'CONVERSATION_NOT_LISTED',
  /** 409: WhatsApp is not configured on the server: no reply can go. */
  channelNotConfigured: 'CONVERSATION_CHANNEL_NOT_CONFIGURED',
} as const;
```

Замените содержимое `packages/contracts/src/index.ts` целиком на:

```ts
export * from './alerts.js';
export * from './auth.js';
export * from './channels.js';
export * from './conversations.js';
export * from './error-log.js';
export * from './errors.js';
export * from './health.js';
export * from './managers.js';
export * from './phone-numbers.js';
export * from './search-options.js';
export * from './search.js';
export * from './settings-api.js';
export * from './settings.js';
export * from './suppliers.js';
```

Создайте `apps/api/src/conversations/conversations-reader.ts`:

```ts
import {
  CONVERSATIONS_PAGE_SIZE,
  type ConversationFilter,
  type ConversationSummary,
  type ConversationsResponse,
  MESSAGES_PAGE_SIZE,
  type MessagesResponse,
  type MessageView,
  PREVIEW_MAX_LENGTH,
} from '@amin/contracts';
import { Injectable } from '@nestjs/common';
import { and, asc, desc, eq, inArray, isNotNull, type SQL, sql } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import { InjectDb } from '../db/database.module.js';
import {
  attachments,
  conversations,
  customerIdentities,
  customers,
  managers,
  messages,
} from '../db/schema.js';
import { microsOf, olderThan, readTimeCursor, writeTimeCursor } from '../db/time-cursor.js';
import { SettingsService } from '../settings/settings.service.js';
import { withoutCustomerData } from './data-error.js';

const iso = (date: Date) => date.toISOString();
const isoOrNull = (date: Date | null) => date?.toISOString() ?? null;

/** The columns of a conversation the section shows, with its customer and assigned manager. */
const SUMMARY = {
  id: conversations.id,
  channel: conversations.channel,
  customerId: customers.id,
  customerName: customers.name,
  customerPhone: customers.phone,
  mode: conversations.mode,
  status: conversations.status,
  preexisting: conversations.preexisting,
  assignedId: managers.id,
  assignedName: managers.name,
  unreadCount: conversations.unreadCount,
  attention: conversations.attention,
  attentionAt: conversations.attentionAt,
  lastMessageAt: conversations.lastMessageAt,
  createdAt: conversations.createdAt,
  cursorMicros: microsOf(conversations.lastMessageAt),
};

/** Conversations with their customer and assigned manager, newest first by the latest message. */
function summariesOf(db: Db, where: SQL | undefined, limit: number) {
  return db
    .select(SUMMARY)
    .from(conversations)
    .innerJoin(customers, eq(customers.id, conversations.customerId))
    .leftJoin(managers, eq(managers.id, conversations.assignedManagerId))
    .where(where)
    .orderBy(desc(conversations.lastMessageAt), desc(conversations.id))
    .limit(limit);
}
type SummaryRow = Awaited<ReturnType<typeof summariesOf>>[number];

/**
 * What the «Диалоги» section reads (stage 3, part 6): the lists of conversations, newest first by
 * the latest message, and the messages of one, newest first — both page by page by a cursor of the
 * time and the id, without OFFSET, by the indexes of migrations 0012 and 0017. Only what the
 * platform stored: the conversations of the WhatsApp allow-list (nothing else is ever stored); a
 * contact taken off the list keeps its conversation, shown as not listed (no reply goes to it).
 * Nothing here calls WAHA.
 */
@Injectable()
export class ConversationsReader {
  constructor(
    @InjectDb() private readonly db: Db,
    private readonly settings: SettingsService,
  ) {}

  /** A page of a list; `mine` is the open conversations assigned to `managerId`. */
  async list(
    filter: ConversationFilter,
    managerId: string,
    before?: string,
  ): Promise<ConversationsResponse> {
    const of: Record<ConversationFilter, SQL | undefined> = {
      open: eq(conversations.status, 'open'),
      mine: and(eq(conversations.status, 'open'), eq(conversations.assignedManagerId, managerId)),
      attention: isNotNull(conversations.attention),
      closed: eq(conversations.status, 'closed'),
    };
    const rows = await withoutCustomerData('read the conversations', () =>
      summariesOf(
        this.db,
        and(
          of[filter],
          isNotNull(conversations.lastMessageAt),
          before === undefined
            ? undefined
            : olderThan(conversations.lastMessageAt, conversations.id, readTimeCursor(before)),
        ),
        // One more than a page: whether an older page exists, without counting.
        CONVERSATIONS_PAGE_SIZE + 1,
      ),
    );
    const page = rows.slice(0, CONVERSATIONS_PAGE_SIZE);
    const last = page.at(-1);
    return {
      conversations: await this.#views(page),
      nextBefore:
        rows.length > CONVERSATIONS_PAGE_SIZE && last !== undefined
          ? writeTimeCursor({ micros: last.cursorMicros, id: last.id })
          : null,
    };
  }

  /** One conversation; undefined when there is none. */
  async get(id: string): Promise<ConversationSummary | undefined> {
    const rows = await withoutCustomerData('read a conversation', () =>
      summariesOf(this.db, eq(conversations.id, id), 1),
    );
    const [view] = await this.#views(rows);
    return view;
  }

  /** A page of the messages of a conversation, newest first; undefined when there is none. */
  async messages(conversationId: string, before?: string): Promise<MessagesResponse | undefined> {
    return withoutCustomerData('read the messages', async () => {
      const [exists] = await this.db
        .select({ id: conversations.id })
        .from(conversations)
        .where(eq(conversations.id, conversationId));
      if (exists === undefined) return undefined;
      const rows = await this.db
        .select({
          message: messages,
          managerName: managers.name,
          cursorMicros: microsOf(messages.occurredAt),
        })
        .from(messages)
        .leftJoin(managers, eq(managers.id, messages.managerId))
        .where(
          and(
            eq(messages.conversationId, conversationId),
            before === undefined
              ? undefined
              : olderThan(messages.occurredAt, messages.id, readTimeCursor(before)),
          ),
        )
        .orderBy(desc(messages.occurredAt), desc(messages.id))
        .limit(MESSAGES_PAGE_SIZE + 1);
      const page = rows.slice(0, MESSAGES_PAGE_SIZE);
      const files =
        page.length === 0
          ? []
          : await this.db
              .select()
              .from(attachments)
              .where(
                inArray(
                  attachments.messageId,
                  page.map((row) => row.message.id),
                ),
              )
              .orderBy(asc(attachments.messageId), asc(attachments.position));
      const last = page.at(-1);
      return {
        messages: page.map(({ message, managerName }): MessageView => ({
          id: message.id,
          direction: message.direction,
          author: message.author,
          managerName,
          type: message.type,
          text: message.text,
          editHistory: message.editHistory.map((version) => ({
            text: version.text,
            replacedAt: version.replacedAt,
          })),
          editedAt: isoOrNull(message.editedAt),
          deletedAt: isoOrNull(message.deletedAt),
          status: message.status,
          error: message.error,
          heldAt: isoOrNull(message.heldAt),
          reaction: message.reaction,
          occurredAt: iso(message.occurredAt),
          attachments: files
            .filter((file) => file.messageId === message.id)
            .map((file) => ({
              id: file.id,
              mimeType: file.mimeType,
              fileName: file.fileName,
              size: file.size,
              duration: file.duration,
              status: file.status,
            })),
        })),
        nextBefore:
          rows.length > MESSAGES_PAGE_SIZE && last !== undefined
            ? writeTimeCursor({ micros: last.cursorMicros, id: last.message.id })
            : null,
      };
    });
  }

  /**
   * The rows as the section shows them: with the latest message of each (one query, by the index
   * of a conversation's messages) and whether its contact is on the allow-list as stored now.
   */
  async #views(rows: readonly SummaryRow[]): Promise<ConversationSummary[]> {
    if (rows.length === 0) return [];
    const ids = rows.map((row) => row.id);
    const [latest, phones, allowed] = await withoutCustomerData('read the conversations', () =>
      Promise.all([
        this.db
          .selectDistinctOn([messages.conversationId], {
            conversationId: messages.conversationId,
            author: messages.author,
            type: messages.type,
            text: sql<string | null>`left(${messages.text}, ${PREVIEW_MAX_LENGTH})`,
            deletedAt: messages.deletedAt,
          })
          .from(messages)
          .where(inArray(messages.conversationId, ids))
          .orderBy(messages.conversationId, desc(messages.occurredAt), desc(messages.id)),
        this.db
          .select({
            customerId: customerIdentities.customerId,
            number: customerIdentities.externalId,
          })
          .from(customerIdentities)
          .where(
            and(
              inArray(
                customerIdentities.customerId,
                rows.map((row) => row.customerId),
              ),
              eq(customerIdentities.channel, 'whatsapp'),
              eq(customerIdentities.kind, 'phone'),
            ),
          ),
        this.settings.current('whatsapp.allowedNumbers'),
      ]),
    );
    return rows.map((row) => {
      const message = latest.find((entry) => entry.conversationId === row.id);
      return {
        id: row.id,
        channel: row.channel,
        customer: { id: row.customerId, name: row.customerName, phone: row.customerPhone },
        mode: row.mode,
        status: row.status,
        preexisting: row.preexisting,
        assignedManager:
          row.assignedId === null || row.assignedName === null
            ? null
            : { id: row.assignedId, name: row.assignedName },
        unreadCount: row.unreadCount,
        attention: row.attention,
        attentionAt: isoOrNull(row.attentionAt),
        lastMessageAt: iso(row.lastMessageAt ?? row.createdAt),
        lastMessage:
          message === undefined
            ? null
            : {
                author: message.author,
                type: message.type,
                text: message.text,
                deleted: message.deletedAt !== null,
              },
        // The same check as ContactAllowList.listedNumbers (kind 'phone', in the list).
        listed: phones.some(
          (phone) => phone.customerId === row.customerId && allowed.includes(phone.number),
        ),
      };
    });
  }
}
```

Создайте `apps/api/src/conversations/conversations.controller.ts`:

```ts
import {
  type ConversationSummary,
  ConversationsErrorCode,
  type ConversationsQuery,
  ConversationsQuerySchema,
  type ConversationsResponse,
  type MessagesQuery,
  MessagesQuerySchema,
  type MessagesResponse,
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
  Post,
  Query,
} from '@nestjs/common';
import * as z from 'zod';
import type { AuthContext } from '../auth/auth-context.js';
import { CurrentAuth } from '../auth/auth.decorators.js';
import { OutgoingMessages } from '../channels/outgoing-messages.js';
import type { AppConfig } from '../config/config.js';
import { APP_CONFIG } from '../config/config.module.js';
import { ZodValidationPipe } from '../http/zod-validation.pipe.js';
import { ConversationModes, type ModeOutcome } from './conversation-modes.js';
import { ConversationsReader } from './conversations-reader.js';

/** An id that is not a UUID is a malformed request (400), not a missing conversation. */
const IdSchema = z.uuid().transform((id) => id.toLowerCase());
const idPipe = new ZodValidationPipe(IdSchema);

const missing = () => new NotFoundException('No such conversation');

/**
 * The «Диалоги» section (spec, section 9: `GET /conversations`, `GET /conversations/:id/messages`,
 * `POST /conversations/:id/messages`, `takeover`, `return-to-ai`, `close`; stage 3, part 6): every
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
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  @Get()
  list(
    @Query(new ZodValidationPipe(ConversationsQuerySchema)) query: ConversationsQuery,
    @CurrentAuth() auth: AuthContext,
  ): Promise<ConversationsResponse> {
    return this.reader.list(query.filter, auth.manager.id, query.before);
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
    if (this.config.WAHA_URL === undefined || this.config.WAHA_API_KEY === undefined) {
      throw new HttpException('WhatsApp is not configured', HttpStatus.CONFLICT, {
        errorCode: ConversationsErrorCode.channelNotConfigured,
      });
    }
    const queued = await this.outgoing.queueReply({
      conversationId: id,
      author: 'manager',
      managerId: auth.manager.id,
      text: body.text,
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
      default:
        // `not-ai` and `late` refuse only the AI's replies.
        throw new Error(`a manager's reply was refused: ${queued.outcome}`);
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

  async #after(id: string, outcome: ModeOutcome): Promise<ConversationSummary> {
    const conversation = outcome === 'missing' ? undefined : await this.reader.get(id);
    if (conversation === undefined) throw missing();
    return conversation;
  }
}
```

Создайте `apps/api/src/conversations/conversations-admin.module.ts`:

```ts
import { Module } from '@nestjs/common';
import { OutgoingMessages } from '../channels/outgoing-messages.js';
import { ConversationsController } from './conversations.controller.js';
import { ConversationsModule } from './conversations.module.js';
import { ConversationsReader } from './conversations-reader.js';

/**
 * The «Диалоги» section (stage 3, part 6), in the web role only: the conversations and their
 * messages as stored, a manager's reply put in the queue of message.send (OutgoingMessages), the
 * manager's actions (ConversationModes). The database, the queue and the settings come from their
 * global modules.
 */
@Module({
  imports: [ConversationsModule],
  controllers: [ConversationsController],
  providers: [ConversationsReader, OutgoingMessages],
})
export class ConversationsAdminModule {}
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
        ConversationsAdminModule,
      ],
      controllers: [HealthController],
      providers: [ReadinessService, { provide: APP_FILTER, useClass: AllExceptionsFilter }],
    };
  }
}
```

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `pnpm test`

Expected: PASS. `Test Files  158 passed (158)` и `Tests  2176 passed (2176)`.

- [ ] **Step 5: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Test Files  158 passed (158)` и `Tests  2176 passed (2176)`.

- [ ] **Step 6: Коммит**

```bash
git add packages/contracts/src apps/api/src apps/api/test
git commit -m "feat(conversations): the API of the conversations section: lists, messages page by page, a manager's reply through the queue, take, give back, close, read" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Run: `git status --short`

Expected: пустой вывод.


### Task 6: Файлы сообщений для админки

Перенос части 2: файл вложения отдаётся с `X-Content-Type-Options: nosniff`, `Content-Disposition: attachment` (кроме картинок из списка) и типом из списка, а не из события канала как есть.

**Files:**
- Create: `apps/api/src/files/file-storage.provider.ts`, `apps/api/src/conversations/attachments.controller.ts`
- Modify: `apps/api/src/conversations/conversations-admin.module.ts` (весь файл: `AttachmentsController`, хранилище файлов в web)
- Test: `apps/api/test/attachments-api.int-spec.ts`

**Interfaces:**
- Consumes (часть 2): `FILE_STORAGE`, `FileStorage.read`, `LocalFileStorage`, `attachments`.
- Produces: `GET /api/attachments/:id` (любой вошедший менеджер); `servedAs(mimeType)`, `downloadName(fileName, id)`; `fileStorageProvider` (каталог `MEDIA_DIR`, в web только чтение).

- [ ] **Step 1: Написать падающие тесты**

Создайте `apps/api/test/attachments-api.int-spec.ts`:

```ts
import { randomUUID } from 'node:crypto';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { inArray } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { downloadName, servedAs } from '../src/conversations/attachments.controller.js';
import type { Db } from '../src/db/client.js';
import { DATABASE } from '../src/db/database.module.js';
import { attachments, conversations, customers, messages } from '../src/db/schema.js';
import { signIn, type SignedInManager } from './support/auth.js';
import { createTestApp } from './support/create-test-app.js';

/** A number of this file: tests of other files never use it. */
const numberOf = () => `9968${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`;
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46]);

/** `GET /api/attachments/:id`: the files of messages for the «Диалоги» section (part 6). */
describe('the files of messages', () => {
  let app: NestFastifyApplication;
  let db: Db;
  let manager: SignedInManager;
  let mediaDir: string;
  let messageId: string;
  const created: string[] = [];
  /** The place of the next file among the message's files. */
  let position = 0;

  /** An attachment of the message; `bytes` — its file, stored under its key. */
  const attachment = async (values: Partial<typeof attachments.$inferInsert>, bytes?: Buffer) => {
    const [row] = await db
      .insert(attachments)
      .values({ messageId, position: (position += 1), ...values })
      .returning();
    if (bytes !== undefined && row!.storageKey !== null) {
      const path = join(mediaDir, row!.storageKey);
      await mkdir(dirname(path), { recursive: true });
      await writeFile(path, bytes);
    }
    return row!.id;
  };
  const stored = (mimeType: string | null, fileName: string | null = null) => ({
    mimeType,
    fileName,
    status: 'stored' as const,
    storageKey: `whatsapp/2026/10/${randomUUID()}`,
  });
  const get = (id: string, cookie = manager.cookie) =>
    app.inject({ method: 'GET', url: `/api/attachments/${id}`, headers: { cookie } });

  beforeAll(async () => {
    mediaDir = await mkdtemp(join(tmpdir(), 'amin-attachments-'));
    app = await createTestApp({ env: { MEDIA_DIR: mediaDir } });
    db = app.get<Db>(DATABASE);
    manager = await signIn(app, { role: 'manager' });
    const [customer] = await db.insert(customers).values({ phone: numberOf() }).returning();
    created.push(customer!.id);
    const [conversation] = await db
      .insert(conversations)
      .values({
        customerId: customer!.id,
        channel: 'whatsapp',
        mode: 'ai',
        lastMessageAt: new Date(),
      })
      .returning();
    const [message] = await db
      .insert(messages)
      .values({
        conversationId: conversation!.id,
        channel: 'whatsapp',
        direction: 'in',
        author: 'customer',
        type: 'image',
        text: null,
        externalId: `test-attachments-${randomUUID()}`,
        status: 'received',
        occurredAt: new Date(),
      })
      .returning();
    messageId = message!.id;
  });

  afterAll(async () => {
    await db.delete(conversations).where(inArray(conversations.customerId, created));
    await db.delete(customers).where(inArray(customers.id, created));
    await app.close();
    await rm(mediaDir, { recursive: true, force: true });
  });

  it('serves a stored image in place, as its type, never sniffed nor run', async () => {
    const id = await attachment(stored('image/jpeg'), JPEG);

    const res = await get(id);

    expect(res.statusCode).toBe(200);
    expect(res.rawPayload).toEqual(JPEG);
    expect(res.headers).toMatchObject({
      'content-type': 'image/jpeg',
      'content-disposition': 'inline',
      'x-content-type-options': 'nosniff',
      'content-security-policy': "default-src 'none'; sandbox",
    });
  });

  it('offers any other file as a download under its own name, and a type off the lists as bytes', async () => {
    const voice = await attachment(stored('audio/ogg; codecs=opus', 'voice.ogg'), JPEG);
    const drawing = await attachment(stored('image/svg+xml', 'план "тура".svg'), JPEG);

    const played = await get(voice);
    expect(played.headers).toMatchObject({
      'content-type': 'audio/ogg',
      'content-disposition': `attachment; filename="voice.ogg"; filename*=UTF-8''voice.ogg`,
    });
    const downloaded = await get(drawing);
    expect(downloaded.statusCode).toBe(200);
    expect(downloaded.headers).toMatchObject({
      'content-type': 'application/octet-stream',
      'content-disposition': `attachment; filename="____ ____.svg"; filename*=UTF-8''${encodeURIComponent('план тура.svg')}`,
    });
  });

  it('answers 404 for a file not stored, not there or gone from the storage', async () => {
    const pending = await attachment({ mimeType: 'image/jpeg' });
    const gone = await attachment(stored('image/jpeg'));

    expect((await get(pending)).statusCode).toBe(404);
    expect((await get(gone)).statusCode).toBe(404);
    expect((await get(randomUUID())).statusCode).toBe(404);
    expect((await get('not-an-id')).statusCode).toBe(400);
  });

  it('needs a session, and no admin role', async () => {
    const id = await attachment(stored('image/png'), JPEG);

    expect((await app.inject({ method: 'GET', url: `/api/attachments/${id}` })).statusCode).toBe(
      401,
    );
    expect((await get(id)).statusCode).toBe(200);
  });

  it('chooses the type from its lists and cleans the name of a download', () => {
    expect(servedAs('IMAGE/PNG')).toEqual({ type: 'image/png', inline: true });
    expect(servedAs('application/pdf')).toEqual({ type: 'application/pdf', inline: false });
    expect(servedAs('text/html')).toEqual({ type: 'application/octet-stream', inline: false });
    expect(servedAs(null)).toEqual({ type: 'application/octet-stream', inline: false });
    expect(downloadName('../../etc/passwd', 'x')).toBe('....etcpasswd');
    expect(downloadName('  \u0000‮ ', 'abc')).toBe('file-abc');
  });
});
```

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `pnpm test`

Expected: FAIL. `Test Files  1 failed | 158 passed (159)` и `Tests  2176 passed (2176)`. `attachments-api.int-spec.ts` не загружается — контроллера ещё нет (`Error: Cannot find module '../src/conversations/attachments.controller.js'`).

- [ ] **Step 3: Написать реализацию**

Создайте `apps/api/src/files/file-storage.provider.ts`:

```ts
import type { Provider } from '@nestjs/common';
import type { AppConfig } from '../config/config.js';
import { APP_CONFIG } from '../config/config.module.js';
import { FILE_STORAGE, type FileStorage } from './file-storage.js';
import { LocalFileStorage } from './local-file-storage.js';

/**
 * The file storage of the web role: the directory of `MEDIA_DIR` (the same volume the worker
 * writes to), or none. The web role only reads it: the files of messages for the «Диалоги» section.
 */
export const fileStorageProvider: Provider = {
  provide: FILE_STORAGE,
  inject: [APP_CONFIG],
  useFactory: (config: AppConfig): FileStorage | null =>
    config.MEDIA_DIR === undefined ? null : new LocalFileStorage(config.MEDIA_DIR),
};
```

Создайте `apps/api/src/conversations/attachments.controller.ts`:

```ts
import { once } from 'node:events';
import {
  Controller,
  Get,
  Inject,
  NotFoundException,
  Param,
  Res,
  StreamableFile,
} from '@nestjs/common';
import { eq } from 'drizzle-orm';
import type { FastifyReply } from 'fastify';
import * as z from 'zod';
import type { Db } from '../db/client.js';
import { InjectDb } from '../db/database.module.js';
import { attachments } from '../db/schema.js';
import { FILE_STORAGE, type FileStorage } from '../files/file-storage.js';
import { ZodValidationPipe } from '../http/zod-validation.pipe.js';
import { withoutCustomerData } from './data-error.js';

/**
 * Images the panel shows in place (`inline`); nothing else ever is. SVG is not among them: it is a
 * document that can carry scripts.
 */
const INLINE_IMAGES: ReadonlySet<string> = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
]);
/** Kinds a browser plays or opens itself, served as they are but only as a download. */
const KNOWN_FILES: ReadonlySet<string> = new Set([
  'audio/ogg',
  'audio/mpeg',
  'audio/mp4',
  'audio/aac',
  'audio/amr',
  'video/mp4',
  'video/3gpp',
  'application/pdf',
]);

/**
 * How a file is served, from the type the channel named (stage 3, part 2 «Переносы»: never the
 * type of the event or of the gateway as it came): an image of the list in place, a known kind as
 * a download, anything else as bytes to download.
 */
export function servedAs(mimeType: string | null): { type: string; inline: boolean } {
  const base = mimeType?.split(';')[0]?.trim().toLowerCase() ?? '';
  if (INLINE_IMAGES.has(base)) return { type: base, inline: true };
  if (KNOWN_FILES.has(base)) return { type: base, inline: false };
  return { type: 'application/octet-stream', inline: false };
}

/** The name a download is saved under: the channel's own, without what a header cannot carry. */
export function downloadName(fileName: string | null, id: string): string {
  const cleaned = (fileName ?? '')
    .replace(/[\p{Cc}\p{Cf}"\\/]/gu, '')
    .trim()
    .slice(0, 150);
  return cleaned === '' ? `file-${id}` : cleaned;
}

/** The name as an RFC 5987 value: what encodeURIComponent leaves, but `'()*` too, escaped. */
function extValue(name: string): string {
  return encodeURIComponent(name).replace(
    /['()*]/g,
    (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`,
  );
}

/**
 * `GET /api/attachments/:id`: the file of a message, for every signed-in manager (the «Диалоги»
 * section shows images in place and offers the rest as downloads). Only a stored file; the type is
 * chosen from lists (servedAs), never sniffed by the browser (`nosniff`), and a page opened from a
 * file runs nothing (`sandbox`).
 */
@Controller('attachments')
export class AttachmentsController {
  constructor(
    @InjectDb() private readonly db: Db,
    @Inject(FILE_STORAGE) private readonly storage: FileStorage | null,
  ) {}

  @Get(':id')
  async download(
    // An id that is not a UUID is a malformed request (400), not a missing file.
    @Param('id', new ZodValidationPipe(z.uuid().transform((id) => id.toLowerCase()))) id: string,
    @Res({ passthrough: true }) reply: FastifyReply,
  ): Promise<StreamableFile> {
    const [file] = await withoutCustomerData('read an attachment', () =>
      this.db
        .select({
          status: attachments.status,
          storageKey: attachments.storageKey,
          mimeType: attachments.mimeType,
          fileName: attachments.fileName,
        })
        .from(attachments)
        .where(eq(attachments.id, id)),
    );
    if (
      file === undefined ||
      file.status !== 'stored' ||
      file.storageKey === null ||
      this.storage === null
    ) {
      throw new NotFoundException('No such file');
    }
    const stream = this.storage.read(file.storageKey);
    try {
      // A file the storage no longer has is a 404, not a response cut short.
      await once(stream, 'readable');
    } catch {
      stream.destroy();
      throw new NotFoundException('No such file');
    }
    const { type, inline } = servedAs(file.mimeType);
    const name = downloadName(file.fileName, id);
    reply
      .header('content-type', type)
      .header('x-content-type-options', 'nosniff')
      .header('content-security-policy', "default-src 'none'; sandbox")
      .header('cache-control', 'private, no-store')
      .header(
        'content-disposition',
        inline
          ? 'inline'
          : `attachment; filename="${name.replace(/[^\x20-\x7e]/g, '_')}"; filename*=UTF-8''${extValue(name)}`,
      );
    return new StreamableFile(stream);
  }
}
```

Замените содержимое `apps/api/src/conversations/conversations-admin.module.ts` целиком на:

```ts
import { Module } from '@nestjs/common';
import { OutgoingMessages } from '../channels/outgoing-messages.js';
import { fileStorageProvider } from '../files/file-storage.provider.js';
import { AttachmentsController } from './attachments.controller.js';
import { ConversationsController } from './conversations.controller.js';
import { ConversationsModule } from './conversations.module.js';
import { ConversationsReader } from './conversations-reader.js';

/**
 * The «Диалоги» section (stage 3, part 6), in the web role only: the conversations and their
 * messages as stored, the files of the messages (the storage of `MEDIA_DIR`, read only), a
 * manager's reply put in the queue of message.send (OutgoingMessages), the manager's actions
 * (ConversationModes). The database, the queue and the settings come from their global modules.
 */
@Module({
  imports: [ConversationsModule],
  controllers: [ConversationsController, AttachmentsController],
  providers: [ConversationsReader, OutgoingMessages, fileStorageProvider],
})
export class ConversationsAdminModule {}
```

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `pnpm test`

Expected: PASS. `Test Files  159 passed (159)` и `Tests  2181 passed (2181)`.

- [ ] **Step 5: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Test Files  159 passed (159)` и `Tests  2181 passed (2181)`.

- [ ] **Step 6: Коммит**

```bash
git add apps/api/src apps/api/test
git commit -m "feat(conversations): the files of messages for the panel: images in place, the rest to download, never sniffed" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Run: `git status --short`

Expected: пустой вывод.


### Task 7: WebSocket админки и `LISTEN/NOTIFY`

Web слушает объявления базы (задача 1) и передаёт их вошедшим вкладкам по WebSocket (спецификация, раздел 9 «WebSocket»): со своего сайта, по cookie сессии, только виды и UUID.

**Files:**
- Modify: `apps/api/package.json` (весь файл: `ws` 8.22.0, `@types/ws` 8.18.2 — обе версии уже в `pnpm-lock.yaml`), `pnpm-lock.yaml` (пишет `pnpm install`), `packages/contracts/src/index.ts` (весь файл), `apps/api/src/web.module.ts` (весь файл: `RealtimeModule`)
- Create: `packages/contracts/src/realtime.ts`, `apps/api/src/realtime/request-origin.ts`, `apps/api/src/realtime/change-listener.ts`, `apps/api/src/realtime/realtime-server.ts`, `apps/api/src/realtime/realtime.module.ts`
- Test: `packages/contracts/src/realtime.spec.ts`, `apps/api/src/realtime/request-origin.spec.ts`, `apps/api/test/realtime.int-spec.ts`

**Interfaces:**
- Consumes (задача 1, этап 1): `CHANGES_CHANNEL`, `SessionsService.findActive`, `SESSION_COOKIE`, `TRUSTED_PROXIES` (те же сети), `HttpAdapterHost`.
- Produces: `REALTIME_PATH` (`/api/events`), `RealtimeCloseCode` (4401, 4403, 4429), `RealtimeEventSchema`/`RealtimeEvent` (`conversation.updated`, `message.created`, `message.updated`, `message.status`, `channel.status`, `resync`); `ChangeListener.subscribe(sink)`; `RealtimeServer` (`check()`, `size`; `HEARTBEAT_MS` 30 с, `MAX_CONNECTIONS_PER_MANAGER` 10); `isTrustedProxy`, `siteOrigin`, `comesFromSite`.

- [ ] **Step 1: Зависимость `ws`**

Замените содержимое `apps/api/package.json` целиком на:

```json
{
  "name": "@amin/api",
  "version": "0.0.0",
  "private": true,
  "type": "module",
  "files": [
    "dist",
    "drizzle"
  ],
  "scripts": {
    "build": "tsc -b tsconfig.build.json --force",
    "dev": "trap 'exit 0' INT; export NODE_ENV=\"${NODE_ENV:-development}\"; tsc -b tsconfig.build.json --force && node --env-file-if-exists=../../.env dist/migrate.js && { tsc -b tsconfig.build.json --watch --preserveWatchOutput & node --env-file-if-exists=../../.env --watch --watch-preserve-output dist/main.js & node --env-file-if-exists=../../.env --watch --watch-preserve-output dist/worker.js & wait; }",
    "db:generate": "drizzle-kit generate",
    "db:check": "drizzle-kit check",
    "migrate": "node dist/migrate.js",
    "migrate:local": "node --env-file-if-exists=../../.env dist/migrate.js",
    "create-admin": "node --env-file-if-exists=../../.env dist/create-admin.js",
    "start": "node dist/main.js",
    "start:worker": "node dist/worker.js",
    "typecheck": "tsc -p tsconfig.json --noEmit"
  },
  "dependencies": {
    "@amin/contracts": "workspace:*",
    "@fastify/cookie": "11.1.2",
    "@fastify/helmet": "13.1.1",
    "@fastify/static": "10.1.5",
    "@nestjs/common": "12.1.2",
    "@nestjs/core": "12.1.2",
    "@nestjs/platform-fastify": "12.1.2",
    "drizzle-orm": "0.45.3",
    "fastify": "5.12.5",
    "nestjs-pino": "5.3.1",
    "pg": "8.23.1",
    "pg-boss": "12.36.0",
    "pino": "10.4.0",
    "pino-http": "11.0.0",
    "reflect-metadata": "0.2.2",
    "rxjs": "7.8.2",
    "ws": "8.22.0",
    "zod": "catalog:"
  },
  "devDependencies": {
    "@nestjs/testing": "12.1.2",
    "@types/node": "catalog:",
    "@types/pg": "8.23.1",
    "@types/ws": "8.18.2",
    "drizzle-kit": "0.31.11",
    "pino-pretty": "13.2.0",
    "typescript": "catalog:",
    "vite": "catalog:",
    "vitest": "catalog:"
  }
}
```

Run: `pnpm install`

Expected: код выхода 0; `Already up to date`, `downloaded 0`; в `pnpm-lock.yaml` у `apps/api` добавились только `ws: 8.22.0` и `'@types/ws': 8.18.2`.

- [ ] **Step 2: Написать падающие тесты**

Создайте `packages/contracts/src/realtime.spec.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { RealtimeEventSchema } from './realtime.js';

const ID = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d10';

describe('the events of the live updates', () => {
  it.each([
    { type: 'conversation.updated', conversationId: ID },
    { type: 'message.created', conversationId: ID, messageId: ID, author: 'customer' },
    { type: 'message.updated', conversationId: ID, messageId: ID, author: 'ai' },
    { type: 'message.status', conversationId: ID, messageId: ID, author: 'manager' },
    { type: 'channel.status', channel: 'whatsapp' },
    { type: 'resync' },
  ])('reads $type', (event) => {
    expect(RealtimeEventSchema.parse(event)).toEqual(event);
  });

  it('keeps ids and kinds only, and refuses what it does not know', () => {
    expect(
      RealtimeEventSchema.parse({
        type: 'conversation.updated',
        conversationId: ID,
        text: 'Привет',
      }),
    ).toEqual({ type: 'conversation.updated', conversationId: ID });
    expect(RealtimeEventSchema.safeParse({ type: 'lead.created', leadId: ID }).success).toBe(false);
    expect(
      RealtimeEventSchema.safeParse({ type: 'conversation.updated', conversationId: '996555' })
        .success,
    ).toBe(false);
  });
});
```

Создайте `apps/api/src/realtime/request-origin.spec.ts`:

```ts
import type { IncomingMessage } from 'node:http';
import { describe, expect, it } from 'vitest';
import { comesFromSite, isTrustedProxy, siteOrigin } from './request-origin.js';

/** A request as the HTTP server gives it to the upgrade: headers and the peer's address. */
const request = (remoteAddress: string, headers: Record<string, string>) =>
  ({ headers, socket: { remoteAddress } }) as unknown as IncomingMessage;

describe('the origin of a WebSocket request', () => {
  it.each([
    ['127.0.0.1', true],
    ['::1', true],
    ['::ffff:172.18.0.5', true],
    ['10.1.2.3', true],
    ['192.168.1.20', true],
    ['fd12:3456::1', true],
    ['172.32.0.1', false],
    ['203.0.113.7', false],
    ['::ffff:203.0.113.7', false],
    ['2001:db8::1', false],
    ['not an address', false],
  ])('trusts %s as a proxy: %s', (address, trusted) => {
    expect(isTrustedProxy(address)).toBe(trusted);
  });

  it('takes the scheme and host a trusted proxy forwards, the last of each', () => {
    const forwarded = {
      host: 'web:3000',
      'x-forwarded-proto': 'http, https',
      'x-forwarded-host': 'evil.example, admin.example',
    };

    expect(siteOrigin(request('172.18.0.5', forwarded))).toBe('https://admin.example');
    expect(siteOrigin(request('203.0.113.7', forwarded))).toBe('http://web:3000');
  });

  it('admits a page of this site only, and nothing without an Origin', () => {
    const site = { host: '127.0.0.1:3000' };

    expect(comesFromSite(request('127.0.0.1', { ...site, origin: 'http://127.0.0.1:3000' }))).toBe(
      true,
    );
    expect(comesFromSite(request('127.0.0.1', { ...site, origin: 'https://evil.example' }))).toBe(
      false,
    );
    expect(comesFromSite(request('127.0.0.1', { ...site, origin: 'null' }))).toBe(false);
    expect(comesFromSite(request('127.0.0.1', site))).toBe(false);
  });
});
```

Создайте `apps/api/test/realtime.int-spec.ts`:

```ts
import { randomUUID } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { RealtimeCloseCode, RealtimeEventSchema } from '@amin/contracts';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { eq, inArray, sql } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { WebSocket } from 'ws';
import { SessionsService } from '../src/auth/sessions.service.js';
import type { Db } from '../src/db/client.js';
import { DATABASE } from '../src/db/database.module.js';
import { conversations, customers, managers, messages } from '../src/db/schema.js';
import { MAX_CONNECTIONS_PER_MANAGER, RealtimeServer } from '../src/realtime/realtime-server.js';
import { signIn, type SignedInManager } from './support/auth.js';
import { createTestApp } from './support/create-test-app.js';

/** A number of this file: tests of other files never use it. */
const numberOf = () => `9968${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`;

/** An open connection: what it received, and how it ended. */
interface Client {
  socket: WebSocket;
  received: unknown[];
  closed: Promise<{ code: number }>;
}

/** The WebSocket of the admin panel (stage 3, part 6). */
describe('the live updates of the admin panel', () => {
  let app: NestFastifyApplication;
  let db: Db;
  let manager: SignedInManager;
  let base: string;
  let origin: string;
  const open: WebSocket[] = [];
  const created: string[] = [];

  /** Opens a connection; rejects with the HTTP status of a refused upgrade. */
  const connect = (
    headers: Record<string, string> = { cookie: manager.cookie, origin },
    path = '/api/events',
  ): Promise<Client> =>
    new Promise((resolve, reject) => {
      const socket = new WebSocket(`${base}${path}`, { headers });
      open.push(socket);
      const received: unknown[] = [];
      const closed = new Promise<{ code: number }>((done) =>
        socket.on('close', (code) => done({ code })),
      );
      socket.on('message', (data) => received.push(JSON.parse((data as Buffer).toString('utf8'))));
      socket.on('open', () => resolve({ socket, received, closed }));
      socket.on('unexpected-response', (request, response) => {
        request.destroy();
        reject(new Error(`HTTP ${response.statusCode}`));
      });
      socket.on('error', reject);
    });
  /** Opens the connection, and waits until the server counts it: it hears what comes next. */
  const connected = async (headers?: Record<string, string>) => {
    const before = app.get(RealtimeServer).size;
    const client = await connect(headers);
    await vi.waitFor(() => expect(app.get(RealtimeServer).size).toBe(before + 1));
    return client;
  };

  beforeAll(async () => {
    app = await createTestApp();
    await app.listen({ port: 0, host: '127.0.0.1' });
    const { port } = app.getHttpServer().address() as AddressInfo;
    base = `ws://127.0.0.1:${port}`;
    origin = `http://127.0.0.1:${port}`;
    db = app.get<Db>(DATABASE);
    manager = await signIn(app, { role: 'manager' });
  });

  afterEach(async () => {
    for (const socket of open.splice(0)) socket.terminate();
    await vi.waitFor(() => expect(app.get(RealtimeServer).size).toBe(0));
    if (created.length > 0) {
      await db.delete(conversations).where(inArray(conversations.customerId, created));
      await db.delete(customers).where(inArray(customers.id, created));
      created.length = 0;
    }
  });

  afterAll(async () => {
    await app.close();
  });

  it('refuses a connection without a session, from another site, at another path, or of a manager who must change the password', async () => {
    const forced = await signIn(app, { mustChangePassword: true });

    await expect(connect({ origin })).rejects.toThrow('HTTP 401');
    await expect(connect({ origin, cookie: 'amin_session=not-a-session' })).rejects.toThrow(
      'HTTP 401',
    );
    await expect(
      connect({ cookie: manager.cookie, origin: 'https://evil.example' }),
    ).rejects.toThrow('HTTP 403');
    await expect(connect({ cookie: manager.cookie })).rejects.toThrow('HTTP 403');
    await expect(connect({ cookie: forced.cookie, origin })).rejects.toThrow('HTTP 403');
    await expect(connect({ cookie: manager.cookie, origin }, '/api/other')).rejects.toThrow(
      'HTTP 404',
    );
  });

  it('accepts the site a trusted proxy reports, and nothing else through it', async () => {
    const forwarded = { 'x-forwarded-proto': 'https', 'x-forwarded-host': 'admin.example' };

    const client = await connect({
      ...forwarded,
      cookie: manager.cookie,
      origin: 'https://admin.example',
    });
    expect(client.socket.readyState).toBe(WebSocket.OPEN);
    await expect(connect({ ...forwarded, cookie: manager.cookie, origin })).rejects.toThrow(
      'HTTP 403',
    );
  });

  it('tells every signed-in manager what changed, by ids only, once it is committed', async () => {
    const staff = await connected();
    const admin = await signIn(app, { role: 'admin' });
    const other = await connected({ cookie: admin.cookie, origin });
    const phone = numberOf();
    const [customer] = await db.insert(customers).values({ phone, name: 'Айгуль' }).returning();
    created.push(customer!.id);
    const [conversation] = await db
      .insert(conversations)
      .values({
        customerId: customer!.id,
        channel: 'whatsapp',
        mode: 'ai',
        lastMessageAt: new Date(),
      })
      .returning();
    const [message] = await db
      .insert(messages)
      .values({
        conversationId: conversation!.id,
        channel: 'whatsapp',
        direction: 'in',
        author: 'customer',
        type: 'text',
        text: 'Хочу в Турцию',
        externalId: `test-realtime-${randomUUID()}`,
        status: 'received',
        occurredAt: new Date(),
      })
      .returning();

    const expected = [
      { type: 'conversation.updated', conversationId: conversation!.id },
      {
        type: 'message.created',
        conversationId: conversation!.id,
        messageId: message!.id,
        author: 'customer',
      },
    ];
    for (const client of [staff, other]) {
      await vi.waitFor(() => expect(client.received).toEqual(expect.arrayContaining(expected)));
      for (const event of client.received) RealtimeEventSchema.parse(event);
      expect(JSON.stringify(client.received)).not.toMatch(/Айгуль|Турци|9968/);
    }
  });

  // The query below ends the `amin-web-listen` connections of every app of the test database, other
  // files' too (they get a harmless `resync`); if a flake shows, run with `--no-file-parallelism`.
  it('tells the panels to read everything again once its own connection to the database is back', async () => {
    const client = await connected();

    await db.execute(
      sql`SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE application_name = 'amin-web-listen' AND datname = current_database()`,
    );

    await vi.waitFor(() => expect(client.received).toContainEqual({ type: 'resync' }), {
      timeout: 10_000,
    });
  });

  it('closes the connection of a session that ended, and of a manager switched off', async () => {
    const ending = await signIn(app);
    const leaving = await signIn(app);
    const first = await connected({ cookie: ending.cookie, origin });
    const second = await connected({ cookie: leaving.cookie, origin });
    const forced = await signIn(app);
    const third = await connected({ cookie: forced.cookie, origin });
    const staying = await connected();

    await app.get(SessionsService).revoke(ending.session.id);
    await db.update(managers).set({ active: false }).where(eq(managers.id, leaving.manager.id));
    await db
      .update(managers)
      .set({ mustChangePassword: true })
      .where(eq(managers.id, forced.manager.id));
    await app.get(RealtimeServer).check();

    expect(await first.closed).toEqual({ code: RealtimeCloseCode.sessionEnded });
    expect(await second.closed).toEqual({ code: RealtimeCloseCode.sessionEnded });
    expect(await third.closed).toEqual({ code: RealtimeCloseCode.passwordChangeRequired });
    expect(staying.socket.readyState).toBe(WebSocket.OPEN);
  });

  it('reads nothing a client sends: a message closes the connection', async () => {
    const client = await connected();

    client.socket.send('hello');

    expect(await client.closed).toEqual({ code: 1003 });
  });

  it('keeps one manager to a few tabs at once', async () => {
    const busy = await signIn(app);
    for (let tab = 0; tab < MAX_CONNECTIONS_PER_MANAGER; tab += 1) {
      await connected({ cookie: busy.cookie, origin });
    }

    await expect(connect({ cookie: busy.cookie, origin })).rejects.toThrow('HTTP 429');
    expect((await connected()).socket.readyState).toBe(WebSocket.OPEN);
  });

  it('tells every tab it goes away when the server stops, and stops at once', async () => {
    const other = await createTestApp();
    await other.listen({ port: 0, host: '127.0.0.1' });
    const { port } = other.getHttpServer().address() as AddressInfo;
    const signedIn = await signIn(other);
    const socket = new WebSocket(`ws://127.0.0.1:${port}/api/events`, {
      headers: { cookie: signedIn.cookie, origin: `http://127.0.0.1:${port}` },
    });
    const closed = new Promise<number>((done) => socket.on('close', (code) => done(code)));
    await new Promise((resolve, reject) => {
      socket.on('open', resolve);
      socket.on('error', reject);
    });
    await vi.waitFor(() => expect(other.get(RealtimeServer).size).toBe(1));

    const started = Date.now();
    await other.close();

    expect(await closed).toBe(1001);
    expect(Date.now() - started).toBeLessThan(3_000);
  });
});
```

- [ ] **Step 3: Убедиться, что тесты падают**

Run: `pnpm test`

Expected: FAIL. `Test Files  3 failed | 159 passed (162)` и `Tests  2181 passed (2181)`. Три новых файла не загружаются — модулей ещё нет (`Cannot find module './realtime.js'`, `'./request-origin.js'`, `'../src/realtime/realtime-server.js'`).

- [ ] **Step 4: Написать реализацию**

Создайте `packages/contracts/src/realtime.ts`:

```ts
import * as z from 'zod';
import { MESSAGE_AUTHORS } from './conversations.js';

/*
 * The live updates of the admin panel (spec, section 9 «WebSocket»; stage 3, part 6): one
 * WebSocket per tab at REALTIME_PATH, opened with the session cookie from the panel's own origin.
 * An event says what changed by ids only — never a number, a name or a text: the panel reads the
 * rows through the API, which checks the session and the role as for any request. Nothing goes from
 * the panel to the server over it.
 */

/** Where the panel opens its WebSocket (same origin as the panel). */
export const REALTIME_PATH = '/api/events';

/**
 * Close codes the server uses beyond the standard ones: the session is gone (signed out, expired,
 * switched off) — sign in again; the manager must change the password first; too many tabs of one
 * manager. The panel does not reconnect after these.
 */
export const RealtimeCloseCode = {
  sessionEnded: 4401,
  passwordChangeRequired: 4403,
  tooManyConnections: 4429,
} as const;

const MessageEvent = <T extends 'message.created' | 'message.updated' | 'message.status'>(
  type: T,
) =>
  z.object({
    type: z.literal(type),
    conversationId: z.uuid(),
    messageId: z.uuid(),
    /** Who wrote the message: the panel tells a manager of a new message of a customer. */
    author: z.enum(MESSAGE_AUTHORS),
  });

/**
 * - `conversation.updated` — the conversation changed (a new message, its mode, status, unread
 *   count, assignment, mark);
 * - `message.created`, `message.updated` (text, deletion, reaction, file, hold), `message.status`;
 * - `channel.status` — what the alerts show changed (the session, a restriction, held messages);
 * - `resync` — the server may have missed changes (its connection to the database was lost): the
 *   panel reads everything again, as after a reconnection of its own.
 */
export const RealtimeEventSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('conversation.updated'), conversationId: z.uuid() }),
  MessageEvent('message.created'),
  MessageEvent('message.updated'),
  MessageEvent('message.status'),
  z.object({ type: z.literal('channel.status'), channel: z.literal('whatsapp') }),
  z.object({ type: z.literal('resync') }),
]);
export type RealtimeEvent = z.infer<typeof RealtimeEventSchema>;
```

Замените содержимое `packages/contracts/src/index.ts` целиком на:

```ts
export * from './alerts.js';
export * from './auth.js';
export * from './channels.js';
export * from './conversations.js';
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

Создайте `apps/api/src/realtime/request-origin.ts`:

```ts
import type { IncomingMessage } from 'node:http';
import { BlockList, isIPv4, isIPv6 } from 'node:net';
import type { TLSSocket } from 'node:tls';

/**
 * The peers allowed to say through X-Forwarded-* headers what the browser asked for: loopback and
 * private networks (the reverse proxy on the Docker network) — the same as TRUSTED_PROXIES of the
 * HTTP application (`loopback`, `uniquelocal`), which Fastify applies to every other request.
 */
const TRUSTED = new BlockList();
TRUSTED.addSubnet('127.0.0.0', 8, 'ipv4');
TRUSTED.addSubnet('10.0.0.0', 8, 'ipv4');
TRUSTED.addSubnet('172.16.0.0', 12, 'ipv4');
TRUSTED.addSubnet('192.168.0.0', 16, 'ipv4');
TRUSTED.addAddress('::1', 'ipv6');
TRUSTED.addSubnet('fc00::', 7, 'ipv6');

/** True for an address the reverse proxy may have: loopback or a private network. */
export function isTrustedProxy(address: string | undefined): boolean {
  if (address === undefined) return false;
  // An IPv4 peer of a dual-stack socket: `::ffff:172.18.0.5`.
  const mapped = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/i.exec(address)?.[1];
  if (mapped !== undefined) return TRUSTED.check(mapped, 'ipv4');
  if (isIPv4(address)) return TRUSTED.check(address, 'ipv4');
  if (isIPv6(address)) return TRUSTED.check(address, 'ipv6');
  return false;
}

/** The last value of a header a proxy may have appended to: `a, b` → `b`. */
function lastValue(header: string | string[] | undefined): string | undefined {
  const text = Array.isArray(header) ? header.at(-1) : header;
  const value = text?.split(',').at(-1)?.trim();
  return value === '' ? undefined : value;
}

/**
 * The origin of this site as the browser sees it, the way Fastify reads `request.protocol` and
 * `request.host` for any other request (SameOriginGuard): the forwarded scheme and host when a
 * trusted proxy sent the request, the connection's own otherwise.
 */
export function siteOrigin(request: IncomingMessage): string {
  const trusted = isTrustedProxy(request.socket.remoteAddress);
  const encrypted = (request.socket as Partial<TLSSocket>).encrypted === true;
  const scheme =
    (trusted ? lastValue(request.headers['x-forwarded-proto']) : undefined) ??
    (encrypted ? 'https' : 'http');
  const host =
    (trusted ? lastValue(request.headers['x-forwarded-host']) : undefined) ??
    request.headers.host ??
    '';
  return `${scheme}://${host}`;
}

/**
 * True when the request comes from a page of this site. A browser sends `Origin` with every
 * WebSocket it opens: a request without one is not the admin panel's, and a page of another site
 * (Cross-Site WebSocket Hijacking — the browser would send the manager's cookie) is refused.
 */
export function comesFromSite(request: IncomingMessage): boolean {
  const origin = request.headers.origin;
  if (origin === undefined) return false;
  try {
    return new URL(origin).origin === new URL(siteOrigin(request)).origin;
  } catch {
    return false;
  }
}
```

Создайте `apps/api/src/realtime/change-listener.ts`:

```ts
import { type RealtimeEvent, RealtimeEventSchema } from '@amin/contracts';
import {
  Inject,
  Injectable,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from '@nestjs/common';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import pg from 'pg';
import type { AppConfig } from '../config/config.js';
import { APP_CONFIG } from '../config/config.module.js';
import { CHANGES_CHANNEL } from '../db/change-notifications.js';
import { CONNECTION_TIMEOUT_MS, KEEP_ALIVE_INITIAL_DELAY_MS } from '../db/client.js';

/** The first wait before connecting again after a failure; it doubles up to the longest. */
const RETRY_FIRST_MS = 1_000;
const RETRY_LONGEST_MS = 30_000;

/** What receives the changes: the WebSocket server. */
export type ChangeSink = (event: RealtimeEvent) => void;

/**
 * Listens to the changes the database announces (`LISTEN amin_changes`, migration 0018) on a
 * connection of its own, outside the pool: a listening session holds its connection for good.
 * Each announcement is checked (RealtimeEventSchema) and passed to the sinks. A connection lost —
 * the database restarted, the network failed — is opened again, sooner first, then every 30 s at
 * most; changes made meanwhile were not heard, so after every (re)connection the sinks get
 * `resync`: the panels read everything again. The web process starts and serves without it.
 */
@Injectable()
export class ChangeListener implements OnApplicationBootstrap, OnApplicationShutdown {
  readonly #sinks = new Set<ChangeSink>();
  #client: pg.Client | undefined;
  #retry: NodeJS.Timeout | undefined;
  #failures = 0;
  #stopped = false;

  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @InjectPinoLogger(ChangeListener.name) private readonly logger: PinoLogger,
  ) {}

  /** Adds a sink; the function returned removes it. */
  subscribe(sink: ChangeSink): () => void {
    this.#sinks.add(sink);
    return () => {
      this.#sinks.delete(sink);
    };
  }

  onApplicationBootstrap(): void {
    // Not awaited: the web process serves while the database is away.
    void this.#connect();
  }

  async onApplicationShutdown(): Promise<void> {
    this.#stopped = true;
    clearTimeout(this.#retry);
    const client = this.#client;
    this.#client = undefined;
    await client?.end().catch(() => undefined);
  }

  async #connect(): Promise<void> {
    if (this.#stopped) return;
    const client = new pg.Client({
      connectionString: this.config.DATABASE_URL,
      application_name: 'amin-web-listen',
      connectionTimeoutMillis: CONNECTION_TIMEOUT_MS,
      keepAlive: true,
      keepAliveInitialDelayMillis: KEEP_ALIVE_INITIAL_DELAY_MS,
    });
    client.on('error', (error) => this.#lost(client, error));
    client.on('end', () => this.#lost(client));
    client.on('notification', (notification) => {
      if (notification.channel === CHANGES_CHANNEL) this.#deliver(notification.payload);
    });
    try {
      await client.connect();
      await client.query(`LISTEN ${CHANGES_CHANNEL}`);
    } catch (error) {
      client.removeAllListeners();
      client.on('error', () => undefined);
      await client.end().catch(() => undefined);
      this.logger.warn({ err: error }, 'change listener could not connect; it tries again');
      this.#again();
      return;
    }
    if (this.#stopped) {
      client.removeAllListeners();
      await client.end().catch(() => undefined);
      return;
    }
    this.#client = client;
    this.#failures = 0;
    this.logger.debug('change listener connected');
    // Whatever changed while nobody listened was not heard: the panels read it all again.
    this.#emit({ type: 'resync' });
  }

  /** The connection in use failed or ended (not one being opened, not on shutdown). */
  #lost(client: pg.Client, error?: Error): void {
    if (this.#client !== client || this.#stopped) return;
    this.#client = undefined;
    client.removeAllListeners();
    client.on('error', () => undefined);
    void client.end().catch(() => undefined);
    this.logger.warn({ err: error }, 'change listener lost its connection; it connects again');
    this.#again();
  }

  #again(): void {
    if (this.#stopped) return;
    const wait = Math.min(RETRY_LONGEST_MS, RETRY_FIRST_MS * 2 ** this.#failures);
    this.#failures += 1;
    this.#retry = setTimeout(() => void this.#connect(), wait);
    // A process that is otherwise done does not stay up for the next attempt.
    this.#retry.unref();
  }

  #deliver(payload: string | undefined): void {
    let parsed: ReturnType<typeof RealtimeEventSchema.safeParse> | undefined;
    try {
      parsed = RealtimeEventSchema.safeParse(JSON.parse(payload ?? ''));
    } catch {
      parsed = undefined;
    }
    if (parsed?.success !== true) {
      // Nothing of the payload is logged: it is not ours to trust.
      this.logger.warn('change announcement of an unknown form ignored');
      return;
    }
    this.#emit(parsed.data);
  }

  #emit(event: RealtimeEvent): void {
    for (const sink of this.#sinks) {
      try {
        sink(event);
      } catch (error) {
        this.logger.warn({ err: error }, 'a change could not be passed on');
      }
    }
  }
}
```

Создайте `apps/api/src/realtime/realtime-server.ts`:

```ts
import type { IncomingMessage, Server } from 'node:http';
import type { Duplex } from 'node:stream';
import {
  type ManagerRole,
  REALTIME_PATH,
  RealtimeCloseCode,
  type RealtimeEvent,
} from '@amin/contracts';
import {
  type BeforeApplicationShutdown,
  Injectable,
  type OnApplicationBootstrap,
} from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';
import { fastifyCookie } from '@fastify/cookie';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import { WebSocket, WebSocketServer } from 'ws';
import { SESSION_COOKIE } from '../auth/session-cookie.js';
import { SessionsService } from '../auth/sessions.service.js';
import { ChangeListener } from './change-listener.js';
import { comesFromSite } from './request-origin.js';

/** How often each connection is pinged and its session read again. */
export const HEARTBEAT_MS = 30_000;
/** The tabs one manager may have open at once. */
export const MAX_CONNECTIONS_PER_MANAGER = 10;
/** The most a client may send in one message: nothing is read, a close frame fits. */
const MAX_PAYLOAD_BYTES = 1_024;
/** A client that falls this far behind in reading is dropped, not buffered for. */
const MAX_BUFFERED_BYTES = 1_048_576;
/** How long the shutdown waits for clients to answer the close, before it cuts them. */
const CLOSE_WAIT_MS = 1_000;

/**
 * Who receives each kind of event. Every signed-in manager may see the conversations and the
 * alerts of the channels (stage 3, part 6; part 5: the alerts are everyone's): a kind for one role
 * only (a lead of stage 5, say) is listed here with that role.
 */
const AUDIENCE: Record<RealtimeEvent['type'], readonly ManagerRole[]> = {
  'conversation.updated': ['manager', 'admin'],
  'message.created': ['manager', 'admin'],
  'message.updated': ['manager', 'admin'],
  'message.status': ['manager', 'admin'],
  'channel.status': ['manager', 'admin'],
  resync: ['manager', 'admin'],
};

/** A connection and whose it is. */
interface Connection {
  managerId: string;
  role: ManagerRole;
  /** The session token of the cookie it was opened with: its session is read again. */
  token: string;
  /** It answered the last ping. */
  alive: boolean;
}

/**
 * The WebSocket of the admin panel (spec, section 9 «WebSocket»; stage 3, part 6) at REALTIME_PATH
 * of the web role's own HTTP server: the changes the database announces (ChangeListener), passed
 * on to every open tab as they come. The upgrade is refused unless it comes from a page of this
 * site (`Origin`, as SameOriginGuard checks it) with the cookie of an active session whose manager
 * need not change the password first; at most MAX_CONNECTIONS_PER_MANAGER per manager. Every
 * HEARTBEAT_MS each connection is pinged (one that did not answer the last ping is dropped) and its
 * session is read again: a session signed out, expired or switched off closes it (4401), and a role
 * changed since applies to what it receives. Nothing a client sends is read: a message closes the
 * connection. Events carry ids only; a panel reads the rows through the API.
 */
@Injectable()
export class RealtimeServer implements OnApplicationBootstrap, BeforeApplicationShutdown {
  readonly #server = new WebSocketServer({
    noServer: true,
    maxPayload: MAX_PAYLOAD_BYTES,
    perMessageDeflate: false,
  });
  readonly #connections = new Map<WebSocket, Connection>();
  #heartbeat: NodeJS.Timeout | undefined;
  #unsubscribe: (() => void) | undefined;
  #http: Server | undefined;
  #closing = false;

  constructor(
    private readonly adapterHost: HttpAdapterHost,
    private readonly sessions: SessionsService,
    private readonly changes: ChangeListener,
    @InjectPinoLogger(RealtimeServer.name) private readonly logger: PinoLogger,
  ) {}

  onApplicationBootstrap(): void {
    this.#http = this.adapterHost.httpAdapter.getHttpServer() as Server;
    this.#http.on('upgrade', this.#onUpgrade);
    this.#unsubscribe = this.changes.subscribe((event) => this.#broadcast(event));
    this.#heartbeat = setInterval(() => void this.check(), HEARTBEAT_MS);
    this.#heartbeat.unref();
  }

  /** Every tab is told the server goes away (1001) — it connects to the next one — then cut. */
  async beforeApplicationShutdown(): Promise<void> {
    this.#closing = true;
    clearInterval(this.#heartbeat);
    this.#unsubscribe?.();
    this.#http?.off('upgrade', this.#onUpgrade);
    const open = [...this.#connections.keys()];
    for (const socket of open) socket.close(1001, 'server shutting down');
    const deadline = Date.now() + CLOSE_WAIT_MS;
    while (open.some((socket) => socket.readyState !== WebSocket.CLOSED) && Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    for (const socket of open) socket.terminate();
    this.#server.close();
  }

  /** How many connections are open now. */
  get size(): number {
    return this.#connections.size;
  }

  /**
   * The heartbeat: drops a connection that did not answer the last ping, pings the others, and
   * reads every session again. Called every HEARTBEAT_MS; a test calls it at once.
   */
  async check(): Promise<void> {
    await Promise.all(
      [...this.#connections].map(async ([socket, connection]) => {
        if (!connection.alive) {
          socket.terminate();
          return;
        }
        connection.alive = false;
        socket.ping();
        let active: Awaited<ReturnType<SessionsService['findActive']>>;
        try {
          active = await this.sessions.findActive(connection.token);
        } catch (error) {
          // The database is away: the connection stays until the next check can tell.
          this.logger.warn({ err: error }, 'realtime session not checked');
          return;
        }
        if (active === undefined) {
          socket.close(RealtimeCloseCode.sessionEnded, 'session ended');
        } else if (active.manager.mustChangePassword) {
          socket.close(RealtimeCloseCode.passwordChangeRequired, 'password change required');
        } else {
          connection.role = active.manager.role;
        }
      }),
    );
  }

  readonly #onUpgrade = (request: IncomingMessage, socket: Duplex, head: Buffer): void => {
    socket.on('error', () => socket.destroy());
    void this.#upgrade(request, socket, head).catch((error: unknown) => {
      this.logger.warn({ err: error }, 'realtime connection not opened');
      refuse(socket, 503, 'Service Unavailable');
    });
  };

  async #upgrade(request: IncomingMessage, socket: Duplex, head: Buffer): Promise<void> {
    if (request.url?.split('?')[0] !== REALTIME_PATH) return refuse(socket, 404, 'Not Found');
    if (this.#closing) return refuse(socket, 503, 'Service Unavailable');
    if (!comesFromSite(request)) return refuse(socket, 403, 'Forbidden');
    const token = fastifyCookie.parse(request.headers.cookie ?? '')[SESSION_COOKIE];
    if (token === undefined || token === '') return refuse(socket, 401, 'Unauthorized');
    const active = await this.sessions.findActive(token);
    if (active === undefined) return refuse(socket, 401, 'Unauthorized');
    if (active.manager.mustChangePassword) return refuse(socket, 403, 'Forbidden');
    const open = [...this.#connections.values()].filter(
      (connection) => connection.managerId === active.manager.id,
    ).length;
    if (open >= MAX_CONNECTIONS_PER_MANAGER) return refuse(socket, 429, 'Too Many Requests');
    if (socket.destroyed || this.#closing) return;
    this.#server.handleUpgrade(request, socket, head, (ws) => {
      const opened = [...this.#connections.values()].filter(
        (connection) => connection.managerId === active.manager.id,
      ).length;
      if (opened >= MAX_CONNECTIONS_PER_MANAGER) {
        ws.close(RealtimeCloseCode.tooManyConnections, 'too many tabs');
        return;
      }
      const connection: Connection = {
        managerId: active.manager.id,
        role: active.manager.role,
        token,
        alive: true,
      };
      this.#connections.set(ws, connection);
      ws.on('pong', () => {
        connection.alive = true;
      });
      ws.on('message', () => ws.close(1003, 'nothing is read'));
      ws.on('error', () => ws.terminate());
      ws.on('close', () => this.#connections.delete(ws));
      this.logger.debug({ managerId: connection.managerId }, 'realtime connection opened');
    });
  }

  #broadcast(event: RealtimeEvent): void {
    const audience = AUDIENCE[event.type];
    const data = JSON.stringify(event);
    for (const [socket, connection] of this.#connections) {
      if (socket.readyState !== WebSocket.OPEN || !audience.includes(connection.role)) continue;
      if (socket.bufferedAmount > MAX_BUFFERED_BYTES) {
        socket.terminate();
        continue;
      }
      socket.send(data);
    }
  }
}

/** Answers an upgrade with a plain HTTP refusal and closes the connection. */
function refuse(socket: Duplex, status: number, text: string): void {
  if (socket.destroyed) return;
  socket.end(`HTTP/1.1 ${status} ${text}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
}
```

Создайте `apps/api/src/realtime/realtime.module.ts`:

```ts
import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { ChangeListener } from './change-listener.js';
import { RealtimeServer } from './realtime-server.js';

/**
 * The live updates of the admin panel, in the web role (stage 3, part 6): the changes the database
 * announces, passed on over WebSocket to every signed-in tab. Works with any number of web
 * processes: each listens to the database itself.
 */
@Module({
  imports: [AuthModule],
  providers: [ChangeListener, RealtimeServer],
  exports: [RealtimeServer],
})
export class RealtimeModule {}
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
      ],
      controllers: [HealthController],
      providers: [ReadinessService, { provide: APP_FILTER, useClass: AllExceptionsFilter }],
    };
  }
}
```

- [ ] **Step 5: Убедиться, что тесты проходят**

Run: `pnpm test`

Expected: PASS. `Test Files  162 passed (162)` и `Tests  2209 passed (2209)`.

- [ ] **Step 6: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Test Files  162 passed (162)` и `Tests  2209 passed (2209)`.

- [ ] **Step 7: Коммит**

```bash
git add apps/api/package.json pnpm-lock.yaml packages/contracts/src apps/api/src apps/api/test
git commit -m "feat(realtime): the WebSocket of the panel: the changes the database announces, to every signed-in tab of this site, ids only" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Run: `git status --short`

Expected: пустой вывод.


### Task 8: Сбои доставки в «Ошибках» — API

Сообщения клиентам, которые не ушли (спецификация, раздел 8 «Общее»: «затем `failed` и запись в раздел «Ошибки»»), — список администратора без текста сообщения.

**Files:**
- Create: `packages/contracts/src/deliveries.ts`, `apps/api/src/error-log/delivery-failures.ts`
- Modify: `packages/contracts/src/index.ts` (весь файл), `apps/api/src/error-log/error-log.controller.ts` (весь файл: `GET /api/errors/deliveries`), `apps/api/src/error-log/error-log.module.ts` (весь файл: `DeliveryFailures`)
- Test: `apps/api/test/delivery-failures-api.int-spec.ts`

**Interfaces:**
- Consumes (этап 2, задача 5): `ErrorLogCursorSchema`, `ERROR_LOG_PAGE_SIZE`, `ERROR_LOG_MAX_PAGE_SIZE`, `MESSAGE_AUTHORS`, индекс `messages_out_status_occurred_at_idx`.
- Produces: `DeliveryFailuresQuerySchema`, `DeliveryFailureSchema`, `DeliveryFailuresResponseSchema`; `GET /api/errors/deliveries?before=&limit=` (только `admin`).

- [ ] **Step 1: Написать падающие тесты**

Создайте `apps/api/test/delivery-failures-api.int-spec.ts`:

```ts
import { randomUUID } from 'node:crypto';
import { DeliveryFailuresResponseSchema } from '@amin/contracts';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { inArray } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Db } from '../src/db/client.js';
import { DATABASE } from '../src/db/database.module.js';
import { conversations, customers, messages } from '../src/db/schema.js';
import { signIn, type SignedInManager } from './support/auth.js';
import { createTestApp } from './support/create-test-app.js';

/** A number of this file: tests of other files never use it. */
const numberOf = () => `9968${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`;
/** Later than anything other files store: this file's failures head the list. */
const FUTURE = Date.parse('2099-02-01T00:00:00Z');
const MINUTE = 60_000;
const TEXT = 'Тур в Анталью за 1 450 $';

/** `GET /api/errors/deliveries`: the failures of message delivery in «Ошибки» (part 6). */
describe('the failures of message delivery', () => {
  let app: NestFastifyApplication;
  let db: Db;
  let admin: SignedInManager;
  let conversationId: string;
  let customerId: string;
  let phone: string;
  const ids: Record<string, string> = {};

  const page = async (query = '') => {
    const res = await app.inject({
      method: 'GET',
      url: `/api/errors/deliveries${query}`,
      headers: { cookie: admin.cookie },
    });
    expect(res.statusCode).toBe(200);
    return DeliveryFailuresResponseSchema.parse(res.json());
  };

  beforeAll(async () => {
    app = await createTestApp();
    db = app.get<Db>(DATABASE);
    admin = await signIn(app, { role: 'admin' });
    phone = numberOf();
    const [customer] = await db.insert(customers).values({ phone, name: 'Нурлан' }).returning();
    customerId = customer!.id;
    const [conversation] = await db
      .insert(conversations)
      .values({ customerId, channel: 'whatsapp', mode: 'human', lastMessageAt: new Date(FUTURE) })
      .returning();
    conversationId = conversation!.id;
    const add = async (
      name: string,
      minutes: number,
      values: Partial<typeof messages.$inferInsert>,
    ) => {
      const [row] = await db
        .insert(messages)
        .values({
          conversationId,
          channel: 'whatsapp',
          direction: 'out',
          author: 'ai',
          type: 'text',
          text: TEXT,
          status: 'failed',
          occurredAt: new Date(FUTURE + minutes * MINUTE),
          ...values,
        })
        .returning();
      ids[name] = row!.id;
    };
    await add('refused', 1, { error: 'WAHA refused the message: HTTP 422' });
    await add('byManager', 2, {
      author: 'manager',
      managerId: admin.manager.id,
      error: 'the contact is not on the allow-list',
    });
    await add('unknown', 3, { error: null });
    await add('sent', 4, { status: 'sent' });
    await add('incoming', 5, {
      direction: 'in',
      author: 'customer',
      status: 'received',
      externalId: `test-deliveries-${randomUUID()}`,
    });
  });

  afterAll(async () => {
    await db.delete(conversations).where(inArray(conversations.customerId, [customerId]));
    await db.delete(customers).where(inArray(customers.id, [customerId]));
    await app.close();
  });

  it('is for administrators only', async () => {
    const manager = await signIn(app, { role: 'manager' });

    expect((await app.inject({ method: 'GET', url: '/api/errors/deliveries' })).statusCode).toBe(
      401,
    );
    expect(
      (
        await app.inject({
          method: 'GET',
          url: '/api/errors/deliveries',
          headers: { cookie: manager.cookie },
        })
      ).statusCode,
    ).toBe(403);
  });

  it('lists the outgoing messages that did not go out, newest first, with whose conversation and who wrote', async () => {
    const { failures } = await page();

    expect(failures.slice(0, 3)).toEqual([
      {
        messageId: ids['unknown'],
        conversationId,
        customer: { name: 'Нурлан', phone },
        author: 'ai',
        managerName: null,
        error: null,
        occurredAt: new Date(FUTURE + 3 * MINUTE).toISOString(),
      },
      {
        messageId: ids['byManager'],
        conversationId,
        customer: { name: 'Нурлан', phone },
        author: 'manager',
        managerName: admin.manager.name,
        error: 'the contact is not on the allow-list',
        occurredAt: new Date(FUTURE + 2 * MINUTE).toISOString(),
      },
      {
        messageId: ids['refused'],
        conversationId,
        customer: { name: 'Нурлан', phone },
        author: 'ai',
        managerName: null,
        error: 'WAHA refused the message: HTTP 422',
        occurredAt: new Date(FUTURE + MINUTE).toISOString(),
      },
    ]);
    // The text of a message stays in its conversation.
    expect(JSON.stringify(failures)).not.toContain('Анталью');
  });

  it('goes page by page', async () => {
    const first = await page('?limit=2');
    const second = await page(`?limit=2&before=${first.nextBefore}`);

    expect(first.failures.map((failure) => failure.messageId)).toEqual([
      ids['unknown'],
      ids['byManager'],
    ]);
    expect(second.failures[0]!.messageId).toBe(ids['refused']);
  });
});
```

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `pnpm test`

Expected: FAIL. `Test Files  1 failed | 162 passed (163)` и `Tests  3 failed | 2209 passed (2212)`. В `delivery-failures-api.int-spec.ts` падают три теста — маршрута ещё нет (`expected 404 to be 401`, `expected 404 to be 200`).

- [ ] **Step 3: Написать реализацию**

Создайте `packages/contracts/src/deliveries.ts`:

```ts
import * as z from 'zod';
import { MESSAGE_AUTHORS } from './conversations.js';
import { ERROR_LOG_MAX_PAGE_SIZE, ERROR_LOG_PAGE_SIZE, ErrorLogCursorSchema } from './error-log.js';

/*
 * The failures of message delivery in the «Ошибки» section (spec, sections 8 «Общее» and 9; stage
 * 3, part 6): outgoing messages the channel did not take — refused, the retries spent, the outcome
 * unknown, the contact taken off the allow-list. Administrators only. The text of a message is
 * never here: the conversation shows it.
 */

/** Query of `GET /api/errors/deliveries`: newest first. */
export const DeliveryFailuresQuerySchema = z.object({
  before: ErrorLogCursorSchema.optional(),
  limit: z.coerce.number().int().min(1).max(ERROR_LOG_MAX_PAGE_SIZE).default(ERROR_LOG_PAGE_SIZE),
});
export type DeliveryFailuresQuery = z.infer<typeof DeliveryFailuresQuerySchema>;

/** One message that did not go out. */
export const DeliveryFailureSchema = z.object({
  messageId: z.uuid(),
  conversationId: z.uuid(),
  customer: z.object({ name: z.string().nullable(), phone: z.string().nullable() }),
  /** Who wrote it: the AI, or a manager (`managerName`: in the panel; null: from the phone). */
  author: z.enum(MESSAGE_AUTHORS),
  managerName: z.string().nullable(),
  /** Why it did not go, in the channel's words; never the customer's data. */
  error: z.string().nullable(),
  /** When it was to go. */
  occurredAt: z.iso.datetime({ offset: true }),
});
export type DeliveryFailure = z.infer<typeof DeliveryFailureSchema>;

/** Response of `GET /api/errors/deliveries`. */
export const DeliveryFailuresResponseSchema = z.object({
  failures: z.array(DeliveryFailureSchema),
  nextBefore: ErrorLogCursorSchema.nullable(),
});
export type DeliveryFailuresResponse = z.infer<typeof DeliveryFailuresResponseSchema>;
```

Замените содержимое `packages/contracts/src/index.ts` целиком на:

```ts
export * from './alerts.js';
export * from './auth.js';
export * from './channels.js';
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

Создайте `apps/api/src/error-log/delivery-failures.ts`:

```ts
import type { DeliveryFailuresQuery, DeliveryFailuresResponse } from '@amin/contracts';
import { Injectable } from '@nestjs/common';
import { and, desc, eq } from 'drizzle-orm';
import { withoutCustomerData } from '../conversations/data-error.js';
import type { Db } from '../db/client.js';
import { InjectDb } from '../db/database.module.js';
import { conversations, customers, managers, messages } from '../db/schema.js';
import { microsOf, olderThan, readTimeCursor, writeTimeCursor } from '../db/time-cursor.js';

/**
 * The failures of message delivery (stage 3, part 6): the outgoing messages that ended `failed`,
 * newest first, page by page by the index of sending (`messages (status, occurred_at) WHERE
 * direction = 'out'`, migration 0014). The reason is the one stored with the message (message.send,
 * the channel's status): a sentence about the channel, never the customer's data or the text.
 */
@Injectable()
export class DeliveryFailures {
  constructor(@InjectDb() private readonly db: Db) {}

  async page(query: DeliveryFailuresQuery): Promise<DeliveryFailuresResponse> {
    const rows = await withoutCustomerData('read the failures of delivery', () =>
      this.db
        .select({
          messageId: messages.id,
          conversationId: messages.conversationId,
          customerName: customers.name,
          customerPhone: customers.phone,
          author: messages.author,
          managerName: managers.name,
          error: messages.error,
          occurredAt: messages.occurredAt,
          cursorMicros: microsOf(messages.occurredAt),
        })
        .from(messages)
        .innerJoin(conversations, eq(conversations.id, messages.conversationId))
        .innerJoin(customers, eq(customers.id, conversations.customerId))
        .leftJoin(managers, eq(managers.id, messages.managerId))
        .where(
          and(
            eq(messages.direction, 'out'),
            eq(messages.status, 'failed'),
            query.before === undefined
              ? undefined
              : olderThan(messages.occurredAt, messages.id, readTimeCursor(query.before)),
          ),
        )
        .orderBy(desc(messages.occurredAt), desc(messages.id))
        // One more than asked: whether an older page exists, without counting.
        .limit(query.limit + 1),
    );
    const page = rows.slice(0, query.limit);
    const last = page.at(-1);
    return {
      failures: page.map((row) => ({
        messageId: row.messageId,
        conversationId: row.conversationId,
        customer: { name: row.customerName, phone: row.customerPhone },
        author: row.author,
        managerName: row.managerName,
        error: row.error,
        occurredAt: row.occurredAt.toISOString(),
      })),
      nextBefore:
        rows.length > query.limit && last !== undefined
          ? writeTimeCursor({ micros: last.cursorMicros, id: last.messageId })
          : null,
    };
  }
}
```

Замените содержимое `apps/api/src/error-log/error-log.controller.ts` целиком на:

```ts
import {
  type DeadLetterJobsQuery,
  type DeliveryFailuresQuery,
  DeliveryFailuresQuerySchema,
  type DeliveryFailuresResponse,
  DeadLetterJobsQuerySchema,
  type DeadLetterJobsResponse,
  type DeleteDeadLetterJobResponse,
  type ErrorLogSummary,
  type RedriveResponse,
  type SupplierErrorsQuery,
  SupplierErrorsQuerySchema,
  type SupplierErrorsResponse,
} from '@amin/contracts';
import { Controller, Delete, Get, HttpCode, HttpStatus, Param, Post, Query } from '@nestjs/common';
import * as z from 'zod';
import type { AuthContext } from '../auth/auth-context.js';
import { CurrentAuth, Roles } from '../auth/auth.decorators.js';
import { ZodValidationPipe } from '../http/zod-validation.pipe.js';
import { DeadLetterJobs } from '../queue/dead-letter-jobs.js';
import { SupplierErrorStore } from '../suppliers/supplier-error-store.js';
import { DeliveryFailures } from './delivery-failures.js';

/** An id that is not a UUID is a malformed request (400), not a missing job. */
const IdSchema = z.uuid().transform((id) => id.toLowerCase());

/**
 * The «Ошибки» section (spec, section 9, `GET /errors`): administrators only. Failed requests to
 * suppliers, the jobs of the dead-letter queue, with their redrive and deletion, and the failures
 * of message delivery (stage 3, part 6). Stage 4 adds the failures of the AI's tools here.
 */
@Controller('errors')
@Roles('admin')
export class ErrorLogController {
  constructor(
    private readonly supplierErrors: SupplierErrorStore,
    private readonly deadLetter: DeadLetterJobs,
    private readonly deliveries: DeliveryFailures,
  ) {}

  /** What the tabs count: each supplier's failures of the last day, the waiting jobs by queue. */
  @Get('summary')
  async summary(): Promise<ErrorLogSummary> {
    const [suppliers, sources] = await Promise.all([
      this.supplierErrors.summary(),
      this.deadLetter.sources(),
    ]);
    return {
      suppliers,
      jobs: { total: sources.reduce((sum, source) => sum + source.count, 0), sources },
    };
  }

  @Get('suppliers')
  suppliers(
    @Query(new ZodValidationPipe(SupplierErrorsQuerySchema)) query: SupplierErrorsQuery,
  ): Promise<SupplierErrorsResponse> {
    return this.supplierErrors.page(query);
  }

  @Get('jobs')
  jobs(
    @Query(new ZodValidationPipe(DeadLetterJobsQuerySchema)) query: DeadLetterJobsQuery,
  ): Promise<DeadLetterJobsResponse> {
    return this.deadLetter.page(query);
  }

  /** The outgoing messages that did not go out, newest first. */
  @Get('deliveries')
  deliveryFailures(
    @Query(new ZodValidationPipe(DeliveryFailuresQuerySchema)) query: DeliveryFailuresQuery,
  ): Promise<DeliveryFailuresResponse> {
    return this.deliveries.page(query);
  }

  /** Sends the job back to its queue; repeating it is harmless (`gone`). */
  @Post('jobs/:id/redrive')
  @HttpCode(HttpStatus.OK)
  async redrive(
    @Param('id', new ZodValidationPipe(IdSchema)) id: string,
    @CurrentAuth() auth: AuthContext,
  ): Promise<RedriveResponse> {
    return { outcome: await this.deadLetter.redrive(id, auth.manager.id) };
  }

  /** Deletes the job for good; repeating it is harmless (`deleted: false`). */
  @Delete('jobs/:id')
  async remove(
    @Param('id', new ZodValidationPipe(IdSchema)) id: string,
    @CurrentAuth() auth: AuthContext,
  ): Promise<DeleteDeadLetterJobResponse> {
    return { deleted: await this.deadLetter.remove(id, auth.manager.id) };
  }
}
```

Замените содержимое `apps/api/src/error-log/error-log.module.ts` целиком на:

```ts
import { Module } from '@nestjs/common';
import { DeadLetterJobs } from '../queue/dead-letter-jobs.js';
import { SuppliersModule } from '../suppliers/suppliers.module.js';
import { DeliveryFailures } from './delivery-failures.js';
import { ErrorLogController } from './error-log.controller.js';

/**
 * The «Ошибки» section, for administrators: web only. The supplier error log is written by both
 * processes (SuppliersModule); the dead-letter queue is pg-boss's, read through the web's boss,
 * which never starts but reads and moves jobs like any client; the failures of message delivery
 * are read from the messages themselves.
 */
@Module({
  imports: [SuppliersModule],
  controllers: [ErrorLogController],
  providers: [DeadLetterJobs, DeliveryFailures],
})
export class ErrorLogModule {}
```

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `pnpm test`

Expected: PASS. `Test Files  163 passed (163)` и `Tests  2212 passed (2212)`.

- [ ] **Step 5: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Test Files  163 passed (163)` и `Tests  2212 passed (2212)`.

- [ ] **Step 6: Коммит**

```bash
git add packages/contracts/src apps/api/src apps/api/test
git commit -m "feat(errors): the failures of message delivery, without the text of a message" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Run: `git status --short`

Expected: пустой вывод.


### Task 9: Раздел «Диалоги» в админке

Списки с непрочитанным и пометками, переписка с подгрузкой, пометки сообщений («изменено», «удалено клиентом», реакция, файлы, удержание, сбой с причиной), «Взять себе», «Вернуть AI», «Закрыть диалог», ответ менеджера.

**Files:**
- Create: `apps/admin/src/api/conversations.ts`, `apps/admin/src/conversations/use-conversations.ts`, `apps/admin/src/conversations/conversation-text.ts`, `apps/admin/src/conversations/conversations-error.ts`, `apps/admin/src/conversations/message-item.tsx`, `apps/admin/src/conversations/reply-form.tsx`, `apps/admin/src/realtime/notifications.ts`, `apps/admin/src/pages/conversations-page.tsx`, `apps/admin/src/pages/conversation-page.tsx`
- Modify: `apps/admin/src/app.tsx` (весь файл: маршруты `conversations` и `conversations/:id`), `apps/admin/src/layout/app-layout.tsx` (весь файл: пункт меню «Диалоги» у всех)
- Test: `apps/admin/src/pages/conversations-page.spec.tsx`

**Interfaces:**
- Consumes (задачи 2, 5, 6): тексты `conversations.*`, API раздела, `GET /api/attachments/:id`.
- Produces: `listConversations`, `getConversation`, `listMessages`, `sendReply`, `actOnConversation`, `attachmentUrl`; ключи кеша `CONVERSATIONS_KEY`, `conversationListsKey()`, `conversationKey(id)`, `messagesKey(id)`; `useConversations`, `useConversation`, `useMessages`, `useReply`, `useConversationAction`; `showNotification`, `useNotificationPermission`; страницы `ConversationsPage`, `ConversationPage`, `ConversationBadges`.

- [ ] **Step 1: Написать падающие тесты**

Создайте `apps/admin/src/pages/conversations-page.spec.tsx`:

```tsx
import type { ConversationSummary, MessageView } from '@amin/contracts';
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { formatDateTime } from '../format.js';
import { type FetchMock, mockFetch } from '../test/fetch-mock.js';
import { MANAGER, renderApp } from '../test/render-app.js';

/** A manager without the admin role: the section is theirs too. */
const STAFF = { ...MANAGER, id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d11', role: 'manager' } as const;
const ID = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f01';
const OTHER = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f02';
const AT = '2026-10-10T08:00:00.000Z';
const CURSOR = `1791435600000000_${OTHER}`;

const conversation = (overrides: Partial<ConversationSummary> = {}): ConversationSummary => ({
  id: ID,
  channel: 'whatsapp',
  customer: { id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f11', name: 'Айгуль', phone: '996555123456' },
  mode: 'ai',
  status: 'open',
  preexisting: false,
  assignedManager: null,
  unreadCount: 0,
  attention: null,
  attentionAt: null,
  lastMessageAt: AT,
  lastMessage: { author: 'customer', type: 'text', text: 'Хочу в Турцию', deleted: false },
  listed: true,
  ...overrides,
});

const message = (overrides: Partial<MessageView> = {}): MessageView => ({
  id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e01',
  direction: 'in',
  author: 'customer',
  managerName: null,
  type: 'text',
  text: 'Здравствуйте',
  editHistory: [],
  editedAt: null,
  deletedAt: null,
  status: 'received',
  error: null,
  heldAt: null,
  reaction: null,
  occurredAt: AT,
  attachments: [],
  ...overrides,
});

function signedIn(manager: typeof MANAGER | typeof STAFF = STAFF): FetchMock {
  const api = mockFetch();
  api.on('GET', '/auth/me', { status: 200, body: manager });
  api.on('GET', '/alerts', { status: 200, body: { alerts: [], heldMessages: 0 } });
  return api;
}

/** One conversation open in the section, with its messages. */
function withConversation(
  api: FetchMock,
  current: ConversationSummary,
  messages: MessageView[],
): void {
  api.on('GET', `/conversations/${current.id}`, { status: 200, body: current });
  api.on('GET', `/conversations/${current.id}/messages`, {
    status: 200,
    body: { messages, nextBefore: null },
  });
  api.on('POST', `/conversations/${current.id}/read`, {
    status: 200,
    body: { ...current, unreadCount: 0 },
  });
}

const calls = (api: FetchMock, route: string) => api.calls().filter((call) => call.route === route);

describe('the «Диалоги» section', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('is in the menu of every manager and lists the open conversations with what to see first', async () => {
    const api = signedIn();
    api.on('GET', '/conversations', {
      status: 200,
      body: {
        conversations: [
          conversation({ unreadCount: 2 }),
          conversation({
            id: OTHER,
            customer: { id: OTHER, name: null, phone: '77012345678' },
            mode: 'human',
            assignedManager: { id: MANAGER.id, name: 'Анна' },
            attention: 'late_message',
            attentionAt: AT,
            lastMessage: { author: 'ai', type: 'image', text: null, deleted: false },
            listed: false,
          }),
        ],
        nextBefore: null,
      },
    });
    const { user } = renderApp('/');

    await user.click(await screen.findByRole('link', { name: 'Диалоги' }));

    expect(await screen.findByRole('heading', { name: 'Диалоги' })).toBeInTheDocument();
    const first = (await screen.findByRole('link', { name: 'Айгуль' })).closest(
      'div.mantine-Paper-root',
    );
    expect(within(first as HTMLElement).getByText('+996555123456')).toBeInTheDocument();
    expect(within(first as HTMLElement).getByText('Хочу в Турцию')).toBeInTheDocument();
    expect(within(first as HTMLElement).getByLabelText('Непрочитанных: 2')).toHaveTextContent('2');
    expect(within(first as HTMLElement).getByText('Отвечает AI')).toBeInTheDocument();
    expect(within(first as HTMLElement).getByText(formatDateTime(AT))).toBeInTheDocument();
    const second = screen
      .getByRole('link', { name: '+77012345678' })
      .closest('div.mantine-Paper-root');
    expect(within(second as HTMLElement).getByText('AI: Фото')).toBeInTheDocument();
    for (const badge of [
      'Отвечает менеджер',
      'Ждёт менеджера',
      'Ведёт: Анна',
      'Номер не в списке',
    ]) {
      expect(within(second as HTMLElement).getByText(badge)).toBeInTheDocument();
    }
    expect(calls(api, 'GET /api/conversations')[0]!.search).toBe('?filter=open');
  });

  it('switches between the lists and goes page by page', async () => {
    const api = signedIn();
    api.on('GET', '/conversations', (_init, url) => ({
      status: 200,
      body: url.searchParams.has('before')
        ? {
            conversations: [
              conversation({ id: OTHER, customer: { id: OTHER, name: 'Бакыт', phone: null } }),
            ],
            nextBefore: null,
          }
        : { conversations: [conversation()], nextBefore: CURSOR },
    }));
    const { user } = renderApp('/conversations');

    await user.click(await screen.findByRole('button', { name: 'Показать ещё' }));
    expect(await screen.findByRole('link', { name: 'Бакыт' })).toBeInTheDocument();
    expect(calls(api, 'GET /api/conversations').at(-1)!.search).toBe(
      `?filter=open&before=${CURSOR}`,
    );

    await user.click(screen.getByText('Мои'));
    await waitFor(() =>
      expect(calls(api, 'GET /api/conversations').at(-1)!.search).toBe('?filter=mine'),
    );
    await user.click(screen.getByText('Ждут менеджера'));
    await waitFor(() =>
      expect(calls(api, 'GET /api/conversations').at(-1)!.search).toBe('?filter=attention'),
    );
  });

  it('says when a list is empty', async () => {
    const api = signedIn();
    api.on('GET', '/conversations', { status: 200, body: { conversations: [], nextBefore: null } });
    renderApp('/conversations?filter=closed');

    expect(await screen.findByText('Закрытых диалогов нет.')).toBeInTheDocument();
  });

  it('opens a conversation with its messages, oldest at the top, and marks it read', async () => {
    const api = signedIn();
    const current = conversation({ unreadCount: 1 });
    withConversation(api, current, [
      message({
        id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e02',
        direction: 'out',
        author: 'manager',
        managerName: 'Анна',
        text: 'Добрый день!',
        status: 'read',
        occurredAt: '2026-10-10T08:05:00.000Z',
      }),
      message(),
    ]);
    renderApp(`/conversations/${ID}`);

    expect(await screen.findByRole('heading', { name: 'Айгуль' })).toBeInTheDocument();
    const articles = await screen.findAllByRole('article');
    expect(articles.map((article) => article.getAttribute('aria-label'))).toEqual([
      `Клиент, ${formatDateTime(AT)}`,
      `Анна, ${formatDateTime('2026-10-10T08:05:00.000Z')}`,
    ]);
    expect(within(articles[1]!).getByText('Прочитано')).toBeInTheDocument();
    await waitFor(() => expect(calls(api, `POST /api/conversations/${ID}/read`)).toHaveLength(1));
  });

  it('shows the marks of the messages: edited, deleted, a reaction, files, held, failed with its reason', async () => {
    const api = signedIn();
    withConversation(api, conversation(), [
      message({
        id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e05',
        direction: 'out',
        author: 'ai',
        text: 'Есть тур',
        status: 'failed',
        error: 'WAHA refused the message: HTTP 422',
      }),
      message({
        id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e04',
        direction: 'out',
        author: 'manager',
        managerName: null,
        text: 'Сейчас уточню',
        status: 'queued',
        heldAt: AT,
      }),
      message({
        id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e03',
        type: 'image',
        text: 'Хочу в Анталью',
        editHistory: [{ text: 'Хочу в Турцию', replacedAt: AT }],
        editedAt: AT,
        deletedAt: AT,
        reaction: '👍',
        attachments: [
          {
            id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7a01',
            mimeType: 'image/jpeg',
            fileName: null,
            size: 2048,
            duration: null,
            status: 'stored',
          },
          {
            id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7a02',
            mimeType: 'application/pdf',
            fileName: 'путёвка.pdf',
            size: 4096,
            duration: null,
            status: 'stored',
          },
          {
            id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7a03',
            mimeType: 'audio/ogg',
            fileName: null,
            size: null,
            duration: 7,
            status: 'pending',
          },
        ],
      }),
    ]);
    const { user } = renderApp(`/conversations/${ID}`);

    const [edited, held, failed] = await screen.findAllByRole('article');
    const inside = within(edited!);
    expect(inside.getByText('изменено')).toBeInTheDocument();
    expect(inside.getByText('удалено клиентом')).toBeInTheDocument();
    expect(inside.getByText('Реакция клиента: 👍')).toBeInTheDocument();
    expect(inside.getByRole('img', { name: 'Фото клиента' })).toHaveAttribute(
      'src',
      '/api/attachments/019244c8-9f2e-7f1a-8a5b-6d6a5e2c7a01',
    );
    expect(inside.getByRole('link', { name: 'Скачать: путёвка.pdf' })).toHaveAttribute(
      'href',
      '/api/attachments/019244c8-9f2e-7f1a-8a5b-6d6a5e2c7a02',
    );
    expect(inside.getByText('Файл загружается…')).toBeInTheDocument();
    await user.click(inside.getByRole('button', { name: 'Прежние версии: 1' }));
    expect(inside.getByText(`${formatDateTime(AT)}: Хочу в Турцию`)).toBeInTheDocument();
    expect(within(held!).getByText('Менеджер с телефона')).toBeInTheDocument();
    expect(within(held!).getByText(/Ждёт канала/)).toBeInTheDocument();
    expect(
      within(failed!).getByText('Не отправлено. Причина: WAHA refused the message: HTTP 422'),
    ).toBeInTheDocument();
  });

  it('loads the earlier messages on demand', async () => {
    const api = signedIn();
    withConversation(api, conversation(), []);
    api.on('GET', `/conversations/${ID}/messages`, (_init, url) => ({
      status: 200,
      body: url.searchParams.has('before')
        ? { messages: [message({ id: OTHER, text: 'Самое первое' })], nextBefore: null }
        : { messages: [message()], nextBefore: CURSOR },
    }));
    const { user } = renderApp(`/conversations/${ID}`);

    await user.click(await screen.findByRole('button', { name: 'Показать ранние сообщения' }));

    expect(await screen.findByText('Самое первое')).toBeInTheDocument();
    const texts = screen.getAllByRole('article').map((article) => article.textContent);
    expect(texts[0]).toContain('Самое первое');
    expect(
      screen.queryByRole('button', { name: 'Показать ранние сообщения' }),
    ).not.toBeInTheDocument();
  });

  it('sends a reply and clears the field, and refuses an empty one', async () => {
    const api = signedIn();
    withConversation(api, conversation(), [message()]);
    api.on('POST', `/conversations/${ID}/messages`, {
      status: 201,
      body: { messageId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e09' },
    });
    const { user } = renderApp(`/conversations/${ID}`);
    const field = await screen.findByRole('textbox', { name: 'Ответ клиенту' });

    await user.click(screen.getByRole('button', { name: 'Отправить' }));
    expect(screen.getByText('Введите текст сообщения')).toBeInTheDocument();
    await user.type(field, '  Добрый день!  ');
    await user.click(screen.getByRole('button', { name: 'Отправить' }));

    await waitFor(() => expect(field).toHaveValue(''));
    expect(calls(api, `POST /api/conversations/${ID}/messages`).map((call) => call.body)).toEqual([
      { text: 'Добрый день!' },
    ]);
  });

  it('says why the server refused a reply', async () => {
    const api = signedIn();
    withConversation(api, conversation(), [message()]);
    api.on('POST', `/conversations/${ID}/messages`, {
      status: 409,
      body: { statusCode: 409, code: 'CONVERSATION_NOT_LISTED', message: 'Not listed' },
    });
    const { user } = renderApp(`/conversations/${ID}`);

    await user.type(await screen.findByRole('textbox', { name: 'Ответ клиенту' }), 'Да');
    await user.click(screen.getByRole('button', { name: 'Отправить' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Номера клиента нет в списке разрешённых: ответ не отправлен.',
    );
  });

  it('offers no reply to a contact off the allow-list', async () => {
    const api = signedIn();
    withConversation(api, conversation({ listed: false }), [message()]);
    renderApp(`/conversations/${ID}`);

    expect(await screen.findByRole('textbox', { name: 'Ответ клиенту' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Отправить' })).toBeDisabled();
    expect(screen.getByText(/ответить из админки нельзя/)).toBeInTheDocument();
  });

  it('takes the conversation, gives it back to the AI and closes it', async () => {
    const api = signedIn();
    withConversation(api, conversation(), [message()]);
    const taken = conversation({
      mode: 'human',
      assignedManager: { id: STAFF.id, name: 'Анна' },
    });
    api.on('POST', `/conversations/${ID}/takeover`, { status: 200, body: taken });
    api.on('POST', `/conversations/${ID}/return-to-ai`, { status: 200, body: conversation() });
    api.on('POST', `/conversations/${ID}/close`, {
      status: 200,
      body: conversation({ status: 'closed' }),
    });
    const { user } = renderApp(`/conversations/${ID}`);

    await user.click(await screen.findByRole('button', { name: 'Взять себе' }));
    expect(await screen.findByText('Отвечает менеджер')).toBeInTheDocument();
    // Theirs now: nothing to take, the AI can have it back.
    expect(screen.queryByRole('button', { name: 'Взять себе' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Вернуть AI' }));
    expect(await screen.findByText('Отвечает AI')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Закрыть диалог' }));

    expect(await screen.findByText('Закрыт')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Закрыть диалог' })).not.toBeInTheDocument();
  });

  it('says a conversation is not there', async () => {
    const api = signedIn();
    api.on('GET', `/conversations/${ID}`, {
      status: 404,
      body: { statusCode: 404, code: 'NOT_FOUND', message: 'No such conversation' },
    });
    renderApp(`/conversations/${ID}`);

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Такого диалога нет: возможно, ссылка устарела.',
    );
  });
});
```

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `pnpm test`

Expected: FAIL. `Test Files  1 failed | 163 passed (164)` и `Tests  11 failed | 2212 passed (2223)`. В `conversations-page.spec.tsx` падают все одиннадцать тестов — раздела ещё нет (`Unable to find role="link" and name "Диалоги"`, `Unable to find role="article"`, `Unable to find role="textbox" and name "Ответ клиенту"` и т. п.).

- [ ] **Step 3: Написать реализацию**

Создайте `apps/admin/src/api/conversations.ts`:

```ts
import {
  type ConversationFilter,
  type ConversationSummary,
  ConversationSummarySchema,
  type ConversationsResponse,
  ConversationsResponseSchema,
  type MessagesResponse,
  MessagesResponseSchema,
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

export function sendReply(id: string, text: string): Promise<ReplyResponse> {
  return apiRequest(`/conversations/${encodeURIComponent(id)}/messages`, {
    method: 'POST',
    body: { text },
    schema: ReplyResponseSchema,
  });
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

/** Where the file of an attachment is served (the session cookie goes with it). */
export function attachmentUrl(id: string): string {
  return `/api/attachments/${encodeURIComponent(id)}`;
}
```

Создайте `apps/admin/src/conversations/use-conversations.ts`:

```ts
import type { ConversationFilter } from '@amin/contracts';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  actOnConversation,
  type ConversationAction,
  getConversation,
  listConversations,
  listMessages,
  sendReply,
} from '../api/conversations.js';

/**
 * Cache keys of the «Диалоги» section: the lists (by filter), one conversation, its messages. The
 * live updates (realtime/) refresh them by these keys.
 */
export const CONVERSATIONS_KEY = ['conversations'] as const;
export const conversationListsKey = () => [...CONVERSATIONS_KEY, 'list'] as const;
export const conversationKey = (id: string) => [...CONVERSATIONS_KEY, 'one', id] as const;
export const messagesKey = (id: string) => [...CONVERSATIONS_KEY, 'messages', id] as const;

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
  return useMutation({ mutationFn: (text: string) => sendReply(id, text), onSuccess: refresh });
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
```

Создайте `apps/admin/src/conversations/conversation-text.ts`:

```ts
import { type ConversationSummary, formatPhoneNumber, type MessageView } from '@amin/contracts';
import type { TFunction } from 'i18next';

/** How a customer is named: the name, else the number, else «Без имени». */
export function customerTitle(
  customer: { name: string | null; phone: string | null },
  t: TFunction,
): string {
  if (customer.name !== null && customer.name.trim() !== '') return customer.name;
  if (customer.phone !== null) return formatPhoneNumber(customer.phone);
  return t('conversations.noName');
}

/** The line of the list under a conversation: who wrote its latest message, and what. */
export function previewText(message: ConversationSummary['lastMessage'], t: TFunction): string {
  if (message === null) return '';
  if (message.deleted) return t('conversations.preview.deleted');
  const prefix =
    message.author === 'customer' ? '' : t(`conversations.preview.by.${message.author}`);
  const body =
    message.text !== null && message.text.trim() !== ''
      ? message.text
      : t(`conversations.preview.types.${message.type}`);
  return `${prefix}${body}`;
}

/** Who wrote a message, as the conversation shows it. */
export function authorLabel(message: MessageView, t: TFunction): string {
  switch (message.author) {
    case 'customer':
      return t('conversations.authors.customer');
    case 'ai':
      return t('conversations.authors.ai');
    case 'manager':
      return message.managerName ?? t('conversations.authors.phone');
    case 'system':
      return t('conversations.authors.system');
  }
}

/** Images the panel shows in place (the API serves only these inline). */
const INLINE_IMAGES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];

/** True for a file the panel shows as a picture. */
export function isInlineImage(mimeType: string | null): boolean {
  return INLINE_IMAGES.includes(mimeType?.split(';')[0]?.trim().toLowerCase() ?? '');
}

/** True for a voice message or other sound the browser plays in place. */
export function isAudio(mimeType: string | null): boolean {
  return mimeType?.toLowerCase().startsWith('audio/') === true;
}
```

Создайте `apps/admin/src/conversations/conversations-error.ts`:

```ts
import { ConversationsErrorCode } from '@amin/contracts';
import type { TFunction } from 'i18next';
import { isApiRequestError } from '../api/client.js';
import { errorMessage } from '../api/error-message.js';

/** The text for a refused request of the «Диалоги» section, by the API's code. */
export function conversationsErrorMessage(error: unknown, t: TFunction): string {
  if (isApiRequestError(error, ConversationsErrorCode.notListed)) {
    return t('conversations.errors.notListed');
  }
  if (isApiRequestError(error, ConversationsErrorCode.channelNotConfigured)) {
    return t('conversations.errors.channelNotConfigured');
  }
  if (isApiRequestError(error, 'NOT_FOUND')) return t('conversations.errors.notFound');
  return errorMessage(error, t);
}
```

Создайте `apps/admin/src/conversations/message-item.tsx`:

```tsx
import type { AttachmentView, MessageView } from '@amin/contracts';
import { Anchor, Badge, Button, Group, Image, Paper, Stack, Text } from '@mantine/core';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { attachmentUrl } from '../api/conversations.js';
import { formatDateTime } from '../format.js';
import { authorLabel, isAudio, isInlineImage } from './conversation-text.js';

/** A file of a message: a picture in place, a voice message to play, anything else to download. */
function Attachment({ file }: { file: AttachmentView }) {
  const { t } = useTranslation();
  if (file.status === 'pending') {
    return (
      <Text size="sm" c="dimmed">
        {t('conversations.files.pending')}
      </Text>
    );
  }
  if (file.status === 'failed') {
    return (
      <Text size="sm" c="red">
        {t('conversations.files.failed')}
      </Text>
    );
  }
  const url = attachmentUrl(file.id);
  if (isInlineImage(file.mimeType)) {
    return <Image src={url} alt={t('conversations.files.image')} maw={320} radius="sm" />;
  }
  return (
    <Stack gap={4}>
      {isAudio(file.mimeType) && (
        <audio controls preload="none" src={url} aria-label={t('conversations.files.audio')} />
      )}
      <Anchor href={url} download size="sm">
        {t('conversations.files.download', {
          name: file.fileName ?? t('conversations.files.file'),
        })}
      </Anchor>
    </Stack>
  );
}

/** What became of an outgoing message, in words; nothing for an incoming one. */
function StatusLine({ message }: { message: MessageView }) {
  const { t } = useTranslation();
  if (message.direction === 'in') return null;
  if (message.status === 'queued' && message.heldAt !== null) {
    return (
      <Text size="xs" c="orange">
        {t('conversations.message.held')}
      </Text>
    );
  }
  if (message.status === 'failed') {
    return (
      <Text size="xs" c="red">
        {t('conversations.message.statuses.failed')}
        {message.error !== null &&
          ` ${t('conversations.message.reason', { reason: message.error })}`}
      </Text>
    );
  }
  return (
    <Text size="xs" c="dimmed">
      {t(`conversations.message.statuses.${message.status}`)}
    </Text>
  );
}

/**
 * One message of a conversation: who wrote it and when, its text and files, and its marks — edited
 * (the earlier versions open on a click), deleted by the customer (the text stays for the manager),
 * the customer's reaction, and for an outgoing message what became of it (held for the channel,
 * failed and why).
 */
export function MessageItem({ message }: { message: MessageView }) {
  const { t } = useTranslation();
  const [history, setHistory] = useState(false);
  const outgoing = message.direction === 'out';
  return (
    <Paper
      component="article"
      withBorder
      p="sm"
      maw="80%"
      ml={outgoing ? 'auto' : 0}
      bg={outgoing ? 'var(--mantine-color-blue-light)' : undefined}
      aria-label={t('conversations.message.label', {
        author: authorLabel(message, t),
        date: formatDateTime(message.occurredAt),
      })}
    >
      <Stack gap={4}>
        <Group gap="xs">
          <Text size="xs" fw={600}>
            {authorLabel(message, t)}
          </Text>
          <Text size="xs" c="dimmed">
            {formatDateTime(message.occurredAt)}
          </Text>
          {message.editedAt !== null && (
            <Badge size="xs" variant="light" color="gray">
              {t('conversations.message.edited')}
            </Badge>
          )}
          {message.deletedAt !== null && (
            <Badge size="xs" variant="light" color="red">
              {t('conversations.message.deleted')}
            </Badge>
          )}
        </Group>
        {message.text !== null && message.text !== '' && (
          <Text size="sm" style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
            {message.text}
          </Text>
        )}
        {message.attachments.map((file) => (
          <Attachment key={file.id} file={file} />
        ))}
        {message.editHistory.length > 0 && (
          <Stack gap={2} align="flex-start">
            <Button size="compact-xs" variant="subtle" onClick={() => setHistory(!history)}>
              {t('conversations.message.history', { count: message.editHistory.length })}
            </Button>
            {history &&
              message.editHistory.map((version) => (
                <Text key={version.replacedAt} size="xs" c="dimmed">
                  {t('conversations.message.version', {
                    date: formatDateTime(version.replacedAt),
                    text: version.text ?? t('conversations.message.noText'),
                  })}
                </Text>
              ))}
          </Stack>
        )}
        {message.reaction !== null && (
          <Text size="xs">{t('conversations.message.reaction', { emoji: message.reaction })}</Text>
        )}
        <StatusLine message={message} />
      </Stack>
    </Paper>
  );
}
```

Создайте `apps/admin/src/conversations/reply-form.tsx`:

```tsx
import { REPLY_MAX_LENGTH } from '@amin/contracts';
import { Alert, Button, Group, Stack, Text, Textarea } from '@mantine/core';
import { type FormEvent, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { conversationsErrorMessage } from './conversations-error.js';
import { useReply } from './use-conversations.js';

/**
 * A manager's reply. It goes through the queue of the number, at its pace (a few seconds of
 * "typing…" first): the message shows at once as queued, then sent. Replying hands the
 * conversation to the manager — the AI stops answering it, its replies not sent yet are cancelled.
 * `blocked`: why no reply can go (the contact is no longer on the allow-list); the form is off.
 */
export function ReplyForm({
  conversationId,
  blocked,
}: {
  conversationId: string;
  blocked: string | undefined;
}) {
  const { t } = useTranslation();
  const reply = useReply(conversationId);
  const [text, setText] = useState('');
  const [invalid, setInvalid] = useState<string>();

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    const trimmed = text.trim();
    if (trimmed === '') {
      setInvalid(t('conversations.reply.empty'));
      return;
    }
    if (trimmed.length > REPLY_MAX_LENGTH) {
      setInvalid(t('conversations.reply.tooLong', { max: REPLY_MAX_LENGTH }));
      return;
    }
    reply.mutate(trimmed, { onSuccess: () => setText('') });
  };

  return (
    <form onSubmit={onSubmit} noValidate>
      <Stack gap="xs">
        {blocked !== undefined && <Alert color="gray">{blocked}</Alert>}
        <Textarea
          label={t('conversations.reply.label')}
          placeholder={t('conversations.reply.placeholder')}
          rows={3}
          value={text}
          disabled={blocked !== undefined}
          onChange={(event) => {
            setText(event.currentTarget.value);
            setInvalid(undefined);
          }}
          error={invalid}
        />
        {reply.error && (
          <Alert color="red" role="alert">
            {conversationsErrorMessage(reply.error, t)}
          </Alert>
        )}
        <Group justify="space-between" wrap="nowrap">
          <Text size="xs" c="dimmed">
            {t('conversations.reply.hint')}
          </Text>
          <Button type="submit" loading={reply.isPending} disabled={blocked !== undefined}>
            {t('conversations.reply.submit')}
          </Button>
        </Group>
      </Stack>
    </form>
  );
}
```

Создайте `apps/admin/src/realtime/notifications.ts`:

```ts
import { useState } from 'react';

/** What the browser allows: `unsupported` — it has no notifications at all. */
export type NotificationState = NotificationPermission | 'unsupported';

function current(): NotificationState {
  return typeof Notification === 'undefined' ? 'unsupported' : Notification.permission;
}

/**
 * A notification of the browser while the panel's tab is hidden (spec, section 9: a sound and a
 * notification of the browser while the tab is open). Nothing when the manager looks at the panel
 * or did not allow notifications. It names no customer and holds no text: the screen of the
 * computer may be seen by others. A click brings the tab forward and runs `onClick`.
 */
export function showNotification(
  title: string,
  options: { body: string; tag: string; onClick?: () => void },
): void {
  if (current() !== 'granted' || document.visibilityState === 'visible') return;
  let notification: Notification;
  try {
    notification = new Notification(title, { body: options.body, tag: options.tag });
  } catch {
    // A browser that shows notifications only through a service worker (Chrome on Android).
    return;
  }
  notification.onclick = () => {
    window.focus();
    options.onClick?.();
    notification.close();
  };
}

/** Whether notifications are allowed, and the way to ask (a browser asks only after a click). */
export function useNotificationPermission() {
  const [state, setState] = useState<NotificationState>(current);
  const request = () => {
    if (typeof Notification === 'undefined') return;
    void Notification.requestPermission().then(setState);
  };
  return { state, request };
}
```

Создайте `apps/admin/src/pages/conversations-page.tsx`:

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
        <Stack gap={4} style={{ minWidth: 0 }}>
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
 * manager, closed. The list keeps itself up to date (the live updates, realtime/). Every signed-in
 * manager; loaded on first visit (app.tsx).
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
        <NotificationsButton />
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

Создайте `apps/admin/src/pages/conversation-page.tsx`:

```tsx
import { type ConversationSummary, formatPhoneNumber } from '@amin/contracts';
import { Alert, Anchor, Button, Center, Group, Loader, Stack, Text, Title } from '@mantine/core';
import { useDocumentVisibility } from '@mantine/hooks';
import { type ReactNode, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useParams } from 'react-router';
import { isApiRequestError } from '../api/client.js';
import type { ConversationAction } from '../api/conversations.js';
import { errorMessage } from '../api/error-message.js';
import { useCurrentManager } from '../auth/session.js';
import { customerTitle } from '../conversations/conversation-text.js';
import { conversationsErrorMessage } from '../conversations/conversations-error.js';
import { MessageItem } from '../conversations/message-item.js';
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

/** The messages, oldest at the top, with the way to the earlier ones. */
function Messages({ conversationId }: { conversationId: string }) {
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
    <Stack gap="xs">
      {messages.hasNextPage && (
        <Group justify="center">
          <Button
            variant="subtle"
            loading={messages.isFetchingNextPage}
            onClick={() => void messages.fetchNextPage()}
          >
            {t('conversations.conversation.earlier')}
          </Button>
        </Group>
      )}
      {messages.isFetchNextPageError && (
        <Alert color="red" role="alert">
          {errorMessage(messages.error, t)}
        </Alert>
      )}
      {ordered.length === 0 ? (
        <Text c="dimmed">{t('conversations.conversation.empty')}</Text>
      ) : (
        ordered.map((message) => <MessageItem key={message.id} message={message} />)
      )}
    </Stack>
  );
}

/**
 * One conversation of the «Диалоги» section: who the customer is, who answers (the AI or a
 * manager), its marks, the messages page by page, the actions — take it, give it back to the AI,
 * close it — and the reply. Opening it marks it read, and so does every new message of the
 * customer while it is open in a tab in front. It keeps itself up to date (realtime/).
 */
export function ConversationPage() {
  const { t } = useTranslation();
  const { id = '' } = useParams();
  const me = useCurrentManager();
  const conversation = useConversation(id);
  const action = useConversationAction(id);
  const visibility = useDocumentVisibility();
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
    const { phone } = current.customer;
    const actions = actionsOf(current, me.data?.id);
    content = (
      <Stack>
        <Group justify="space-between" align="flex-start">
          <Stack gap={4}>
            <Title order={2}>{title}</Title>
            {phone !== null && title !== formatPhoneNumber(phone) && (
              <Text c="dimmed">{formatPhoneNumber(phone)}</Text>
            )}
            <ConversationBadges conversation={current} />
          </Stack>
          <Group gap="xs">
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
        <Messages conversationId={current.id} />
        <ReplyForm
          conversationId={current.id}
          blocked={current.listed ? undefined : t('conversations.reply.notListed')}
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

Замените содержимое `apps/admin/src/app.tsx` целиком на:

```tsx
import '@mantine/core/styles.css';
import { MantineProvider } from '@mantine/core';
import { type QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { i18n } from 'i18next';
import { I18nextProvider } from 'react-i18next';
import { useState } from 'react';
import { Navigate, Route, Routes } from 'react-router';
import { RequireRole } from './auth/require-role.js';
import { RequireSession } from './auth/require-session.js';
import { AppLayout } from './layout/app-layout.js';
import { lazySection } from './layout/section-boundary.js';
import { ChangePasswordPage } from './pages/change-password-page.js';
import { HomePage } from './pages/home-page.js';
import { LoginPage } from './pages/login-page.js';
import { NotFoundPage } from './pages/not-found-page.js';
import { useCurrentManager } from './auth/session.js';
import { theme } from './theme.js';

/*
 * The sections are loaded when first opened, each a file of its own (stage 2 plan, section 3):
 * the first screen — sign-in, home — does not wait for them, and the bundle stays small as
 * sections are added. AppLayout shows a loader while one arrives, and a message if its file is
 * gone (section-boundary.tsx).
 */
const ManagersPage = lazySection(() =>
  import('./pages/managers-page.js').then((module) => module.ManagersPage),
);
const SettingsPage = lazySection(() =>
  import('./pages/settings-page.js').then((module) => module.SettingsPage),
);
const SuppliersPage = lazySection(() =>
  import('./pages/suppliers-page.js').then((module) => module.SuppliersPage),
);
const SearchPage = lazySection(() =>
  import('./pages/search-page.js').then((module) => module.SearchPage),
);
const ErrorsPage = lazySection(() =>
  import('./pages/errors-page.js').then((module) => module.ErrorsPage),
);
const ChannelsPage = lazySection(() =>
  import('./pages/channels-page.js').then((module) => module.ChannelsPage),
);
const ConversationsPage = lazySection(() =>
  import('./pages/conversations-page.js').then((module) => module.ConversationsPage),
);
const ConversationPage = lazySection(() =>
  import('./pages/conversation-page.js').then((module) => module.ConversationPage),
);

/**
 * The password form inside the frame when chosen from the menu, alone when it is required. Once a
 * required change is done (the server says so), the manager goes home: decided from the data, so
 * it does not depend on which component is still on screen when the request finishes.
 */
function ChangePasswordRoute() {
  const me = useCurrentManager();
  const [arrivedForced] = useState(() => me.data?.mustChangePassword === true);
  if (me.data?.mustChangePassword) return <ChangePasswordPage />;
  if (arrivedForced) return <Navigate to="/" replace />;
  return <AppLayout />;
}

export function AppRoutes() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route
        path="/change-password"
        element={
          <RequireSession allowPasswordChangeRequired>
            <ChangePasswordRoute />
          </RequireSession>
        }
      >
        <Route index element={<ChangePasswordPage />} />
      </Route>
      <Route
        element={
          <RequireSession>
            <AppLayout />
          </RequireSession>
        }
      >
        <Route index element={<HomePage />} />
        <Route path="conversations" element={<ConversationsPage />} />
        <Route path="conversations/:id" element={<ConversationPage />} />
        <Route path="search" element={<SearchPage />} />
        <Route
          path="managers"
          element={
            <RequireRole role="admin">
              <ManagersPage />
            </RequireRole>
          }
        />
        <Route
          path="suppliers"
          element={
            <RequireRole role="admin">
              <SuppliersPage />
            </RequireRole>
          }
        />
        <Route
          path="settings"
          element={
            <RequireRole role="admin">
              <SettingsPage />
            </RequireRole>
          }
        />
        <Route
          path="channels"
          element={
            <RequireRole role="admin">
              <ChannelsPage />
            </RequireRole>
          }
        />
        <Route
          path="errors"
          element={
            <RequireRole role="admin">
              <ErrorsPage />
            </RequireRole>
          }
        />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}

export interface AppProps {
  i18n: i18n;
  queryClient: QueryClient;
  /** `test`: Mantine without transitions and portals, so tests see dialogs at once. */
  env?: 'default' | 'test';
}

/** Providers around the routes; the router itself comes from main.tsx (or a test). */
export function App({ i18n, queryClient, env = 'default' }: AppProps) {
  return (
    <I18nextProvider i18n={i18n}>
      <QueryClientProvider client={queryClient}>
        <MantineProvider theme={theme} env={env}>
          <AppRoutes />
        </MantineProvider>
      </QueryClientProvider>
    </I18nextProvider>
  );
}
```

Замените содержимое `apps/admin/src/layout/app-layout.tsx` целиком на:

```tsx
import {
  Alert,
  AppShell,
  Badge,
  Burger,
  Button,
  Center,
  Group,
  Loader,
  NavLink,
  Text,
  Title,
} from '@mantine/core';
import { useDisclosure } from '@mantine/hooks';
import { Suspense } from 'react';
import { useTranslation } from 'react-i18next';
import { NavLink as RouterNavLink, Outlet } from 'react-router';
import { ChannelAlerts } from '../alerts/channel-alerts.js';
import { useCurrentManager, useLogout } from '../auth/session.js';
import { SectionBoundary } from './section-boundary.js';

/**
 * The frame of every signed-in page: name and sign-out on top, the menu on the left, the alerts of
 * the channels and the page — or a loader while a section loaded on demand arrives, or a message if
 * it fails — in the middle.
 */
export function AppLayout() {
  const { t } = useTranslation();
  const me = useCurrentManager();
  const logout = useLogout();
  const [opened, { toggle, close }] = useDisclosure();

  const onLogout = () => {
    logout.mutate();
  };

  const items = [
    { to: '/', label: t('layout.home'), end: true },
    { to: '/conversations', label: t('layout.conversations'), end: false },
    { to: '/search', label: t('layout.search'), end: false },
    ...(me.data?.role === 'admin'
      ? [
          { to: '/managers', label: t('layout.managers'), end: false },
          { to: '/suppliers', label: t('layout.suppliers'), end: false },
          { to: '/settings', label: t('layout.settings'), end: false },
          { to: '/channels', label: t('layout.channels'), end: false },
          { to: '/errors', label: t('errorLog.menu'), end: false },
        ]
      : []),
    { to: '/change-password', label: t('layout.changePassword'), end: false },
  ];

  return (
    <AppShell
      header={{ height: 56 }}
      navbar={{ width: 240, breakpoint: 'sm', collapsed: { mobile: !opened } }}
      padding="md"
    >
      <AppShell.Header>
        <Group h="100%" px="md" justify="space-between">
          <Group>
            <Burger
              opened={opened}
              onClick={toggle}
              hiddenFrom="sm"
              size="sm"
              aria-label={t('layout.menu')}
            />
            <Title order={3}>{t('app.name')}</Title>
          </Group>
          <Group>
            {me.data && (
              <>
                <Text>{me.data.name}</Text>
                <Badge variant="light">{t(`roles.${me.data.role}`)}</Badge>
              </>
            )}
            <Button variant="default" onClick={onLogout} loading={logout.isPending}>
              {t('layout.logout')}
            </Button>
          </Group>
        </Group>
      </AppShell.Header>
      <AppShell.Navbar p="xs" aria-label={t('layout.menu')}>
        {items.map((item) => (
          <NavLink
            key={item.to}
            component={RouterNavLink}
            to={item.to}
            end={item.end}
            label={item.label}
            onClick={close}
          />
        ))}
      </AppShell.Navbar>
      <AppShell.Main>
        <ChannelAlerts />
        {logout.isError && (
          <Alert color="red" role="alert" mb="md">
            {t('layout.logoutFailed')}
          </Alert>
        )}
        {/*
          A section loaded on demand (app.tsx) shows the loader while its file arrives; a section
          that fails — its file gone after a deploy, or an error — a message in its place.
        */}
        <Suspense
          fallback={
            <Center py="xl">
              <Loader aria-label={t('app.loading')} />
            </Center>
          }
        >
          <SectionBoundary>
            <Outlet />
          </SectionBoundary>
        </Suspense>
      </AppShell.Main>
    </AppShell>
  );
}
```

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `pnpm test`

Expected: PASS. `Test Files  164 passed (164)` и `Tests  2223 passed (2223)`.

- [ ] **Step 5: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Test Files  164 passed (164)` и `Tests  2223 passed (2223)`.

- [ ] **Step 6: Коммит**

```bash
git add apps/admin/src
git commit -m "feat(admin): the conversations section: lists, messages with their marks and files, take, give back, close, a manager's reply" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Run: `git status --short`

Expected: пустой вывод.


### Task 10: Живые обновления и уведомления браузера в админке

Одна WebSocket на вкладку: событие — перечитать то, что оно называет; после разрыва — перечитать всё; оповещения каналов — по событиям (перенос части 5), уведомления браузера о новом сообщении клиента и новом оповещении, пока вкладка в фоне.

**Files:**
- Create: `apps/admin/src/realtime/realtime-connection.ts`, `apps/admin/src/realtime/use-realtime.ts`
- Modify: `apps/admin/src/layout/app-layout.tsx` (весь файл: `useRealtime`, «Нет связи…»), `apps/admin/src/alerts/use-alerts.ts` (весь файл: опрос раз в 5 минут), `apps/admin/src/alerts/channel-alerts.tsx` (весь файл: уведомление о новом оповещении), `apps/admin/src/test/setup.ts` (весь файл: WebSocket тестов, который никуда не подключается), `apps/admin/vite.config.ts` (весь файл: `ws: true`)
- Test: `apps/admin/src/realtime/realtime.spec.tsx`

**Interfaces:**
- Consumes (задачи 7, 9): `REALTIME_PATH`, `RealtimeEventSchema`, `RealtimeCloseCode`, ключи кеша «Диалогов», `ALERTS_KEY`, `CURRENT_MANAGER_KEY`, `showNotification`.
- Produces: `connectRealtime(handlers): () => void` (`RECONNECT_FIRST_MS` 1 с, `RECONNECT_LONGEST_MS` 30 с), `useRealtime(enabled): RealtimeStatus`; `ALERTS_POLL_MS` — 5 минут.

- [ ] **Step 1: Написать падающие тесты**

Создайте `apps/admin/src/realtime/realtime.spec.tsx`:

```tsx
import type { AlertsResponse } from '@amin/contracts';
import { screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type FetchMock, mockFetch } from '../test/fetch-mock.js';
import { MANAGER, renderApp } from '../test/render-app.js';

const STAFF = { ...MANAGER, id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d11', role: 'manager' } as const;
const ID = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f01';
const MESSAGE = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e01';

/** A WebSocket the test drives: it opens, delivers and drops when told. */
class FakeSocket {
  static instances: FakeSocket[] = [];
  onopen: ((event: Event) => void) | null = null;
  onmessage: ((event: MessageEvent) => void) | null = null;
  onclose: ((event: CloseEvent) => void) | null = null;
  onerror: ((event: Event) => void) | null = null;
  closedWith: number | undefined;

  constructor(readonly url: string) {
    FakeSocket.instances.push(this);
  }

  close(code?: number): void {
    this.closedWith = code;
  }

  send(): void {}

  open(): void {
    this.onopen?.(new Event('open'));
  }

  deliver(data: unknown): void {
    this.onmessage?.({ data: JSON.stringify(data) } as MessageEvent);
  }

  drop(code = 1006): void {
    this.onclose?.({ code } as CloseEvent);
  }
}

/** A notification of the browser, allowed. */
class FakeNotification {
  static permission: NotificationPermission = 'granted';
  static shown: { title: string; body: string | undefined }[] = [];
  onclick: (() => void) | null = null;

  constructor(title: string, options?: NotificationOptions) {
    FakeNotification.shown.push({ title, body: options?.body });
  }

  close(): void {}
}

const latest = () => FakeSocket.instances.at(-1)!;
const count = (api: FetchMock, route: string) =>
  api.calls().filter((call) => call.route === route).length;

function signedIn(manager: typeof MANAGER | typeof STAFF = STAFF, alerts?: () => AlertsResponse) {
  const api = mockFetch();
  api.on('GET', '/auth/me', { status: 200, body: manager });
  api.on('GET', '/alerts', () => ({
    status: 200,
    body: alerts?.() ?? { alerts: [], heldMessages: 0 },
  }));
  api.on('GET', '/conversations', { status: 200, body: { conversations: [], nextBefore: null } });
  return api;
}

/** The tab is in the background: the notifications of the browser are for it. */
function hidden(value: boolean): void {
  Object.defineProperty(document, 'visibilityState', {
    configurable: true,
    get: () => (value ? 'hidden' : 'visible'),
  });
}

describe('the live updates of the panel', () => {
  beforeEach(() => {
    FakeSocket.instances = [];
    FakeNotification.shown = [];
    vi.stubGlobal('WebSocket', FakeSocket);
    vi.stubGlobal('Notification', FakeNotification);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    hidden(false);
  });

  it('opens one connection for a signed-in manager, at the address of the panel', async () => {
    signedIn();
    renderApp('/');

    await waitFor(() => expect(FakeSocket.instances).toHaveLength(1));
    expect(latest().url).toMatch(/^ws:\/\/[^/]+\/api\/events$/);
  });

  it('opens none for a manager who must change the password first', async () => {
    signedIn({ ...STAFF, mustChangePassword: true } as never);
    renderApp('/change-password');

    expect(await screen.findByRole('heading', { name: 'Смена пароля' })).toBeInTheDocument();
    expect(FakeSocket.instances).toEqual([]);
  });

  it('reads the conversations again when the server says one changed', async () => {
    const api = signedIn();
    renderApp('/conversations');
    await screen.findByText('Открытых диалогов нет.');
    await waitFor(() => expect(FakeSocket.instances).toHaveLength(1));
    latest().open();
    const before = count(api, 'GET /api/conversations');

    latest().deliver({ type: 'conversation.updated', conversationId: ID });

    await waitFor(() => expect(count(api, 'GET /api/conversations')).toBe(before + 1));
    // Anything else, or a malformed event, changes nothing.
    latest().deliver({ type: 'conversation.updated', conversationId: 'not-an-id' });
    latest().deliver('not json');
    expect(count(api, 'GET /api/conversations')).toBe(before + 1);
  });

  it('says when the updates are lost, and reads everything again once they are back', async () => {
    const api = signedIn();
    renderApp('/conversations');
    await screen.findByText('Открытых диалогов нет.');
    await waitFor(() => expect(FakeSocket.instances).toHaveLength(1));
    latest().open();

    latest().drop();

    expect(
      await screen.findByText('Нет связи: обновления придут, когда она вернётся'),
    ).toBeInTheDocument();
    await waitFor(() => expect(FakeSocket.instances).toHaveLength(2), { timeout: 3_000 });
    const lists = count(api, 'GET /api/conversations');
    const alerts = count(api, 'GET /api/alerts');
    latest().open();

    await waitFor(() => expect(count(api, 'GET /api/conversations')).toBe(lists + 1));
    await waitFor(() => expect(count(api, 'GET /api/alerts')).toBe(alerts + 1));
    expect(
      screen.queryByText('Нет связи: обновления придут, когда она вернётся'),
    ).not.toBeInTheDocument();
  });

  it('does not connect again once the server ended the session, and asks who is signed in', async () => {
    const api = signedIn();
    renderApp('/');
    await waitFor(() => expect(FakeSocket.instances).toHaveLength(1));
    latest().open();
    const asked = count(api, 'GET /api/auth/me');

    latest().drop(4401);

    await waitFor(() => expect(count(api, 'GET /api/auth/me')).toBe(asked + 1));
    await new Promise((resolve) => setTimeout(resolve, 1_500));
    expect(FakeSocket.instances).toHaveLength(1);
  });

  it('tells a tab in the background of a new message of a customer, and of nothing else', async () => {
    signedIn();
    renderApp('/');
    await waitFor(() => expect(FakeSocket.instances).toHaveLength(1));
    latest().open();
    hidden(true);

    latest().deliver({
      type: 'message.created',
      conversationId: ID,
      messageId: MESSAGE,
      author: 'ai',
    });
    latest().deliver({
      type: 'message.created',
      conversationId: ID,
      messageId: MESSAGE,
      author: 'customer',
    });

    await waitFor(() =>
      expect(FakeNotification.shown).toEqual([
        { title: 'Новое сообщение клиента', body: 'Откройте раздел «Диалоги».' },
      ]),
    );
  });

  it('tells a tab in the background of a new alert of the channels', async () => {
    let alerts: AlertsResponse = { alerts: [], heldMessages: 0 };
    const api = signedIn(STAFF, () => alerts);
    renderApp('/');
    await waitFor(() => expect(count(api, 'GET /api/alerts')).toBe(1));
    await waitFor(() => expect(FakeSocket.instances).toHaveLength(1));
    latest().open();
    hidden(true);
    alerts = {
      alerts: [
        { channel: 'whatsapp', kind: 'session_down', since: null, until: null, reason: null },
      ],
      heldMessages: 0,
    };

    latest().deliver({ type: 'channel.status', channel: 'whatsapp' });

    await waitFor(() =>
      expect(FakeNotification.shown).toEqual([
        { title: 'WhatsApp не работает', body: 'Откройте админку, чтобы узнать, что делать.' },
      ]),
    );
  });
});
```

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `pnpm test`

Expected: FAIL. `Test Files  1 failed | 164 passed (165)` и `Tests  6 failed | 2224 passed (2230)`. В `realtime.spec.tsx` падают шесть тестов — админка ещё не открывает WebSocket (`expected [] to have a length of 1 but got +0`); тест менеджера, который должен сменить пароль, проходит и до реализации.

- [ ] **Step 3: Написать реализацию**

Создайте `apps/admin/src/realtime/realtime-connection.ts`:

```ts
import {
  REALTIME_PATH,
  RealtimeCloseCode,
  type RealtimeEvent,
  RealtimeEventSchema,
} from '@amin/contracts';

/** The first wait before connecting again; it doubles up to the longest. */
export const RECONNECT_FIRST_MS = 1_000;
export const RECONNECT_LONGEST_MS = 30_000;

/** `open` — updates come; `offline` — the connection is lost and is being opened again. */
export type RealtimeStatus = 'connecting' | 'open' | 'offline';

/** Codes after which the server will not take the connection again as it is. */
const FINAL: readonly number[] = Object.values(RealtimeCloseCode);

export interface RealtimeHandlers {
  onEvent: (event: RealtimeEvent) => void;
  /** The connection opened; `again` — it was open before and was lost meanwhile. */
  onOpen: (again: boolean) => void;
  onStatus: (status: RealtimeStatus) => void;
  /** The server closed it for good (the session ended, a password to change, too many tabs). */
  onEnded: (code: number) => void;
  /** Three attempts in a row ended before the connection opened (a refusal shows as 1006). */
  onRetrying?: () => void;
}

/**
 * The WebSocket of the panel (`/api/events`, the panel's own origin: the session cookie goes with
 * it). A connection lost is opened again — after 1 s, then twice as long each time, 30 s at most;
 * one the server ended for good is not. What comes is checked (RealtimeEventSchema): anything else
 * is ignored. Returns the function that closes it for good.
 */
export function connectRealtime(handlers: RealtimeHandlers): () => void {
  const url = `${window.location.protocol === 'https:' ? 'wss:' : 'ws:'}//${window.location.host}${REALTIME_PATH}`;
  let socket: WebSocket | undefined;
  let retry: ReturnType<typeof setTimeout> | undefined;
  let failures = 0;
  let opened = false;
  let stopped = false;

  const open = () => {
    if (stopped) return;
    const current = new WebSocket(url);
    socket = current;
    current.onopen = () => {
      if (socket !== current) return;
      failures = 0;
      handlers.onStatus('open');
      handlers.onOpen(opened);
      opened = true;
    };
    current.onmessage = (message: MessageEvent) => {
      if (socket !== current || typeof message.data !== 'string') return;
      let data: unknown;
      try {
        data = JSON.parse(message.data);
      } catch {
        return;
      }
      const parsed = RealtimeEventSchema.safeParse(data);
      if (parsed.success) handlers.onEvent(parsed.data);
    };
    current.onclose = (event: CloseEvent) => {
      if (socket !== current || stopped) return;
      socket = undefined;
      handlers.onStatus('offline');
      if (FINAL.includes(event.code)) {
        handlers.onEnded(event.code);
        return;
      }
      const wait =
        Math.min(RECONNECT_LONGEST_MS, RECONNECT_FIRST_MS * 2 ** failures) +
        Math.floor(Math.random() * RECONNECT_FIRST_MS);
      failures += 1;
      // Refused before it opened again and again (the session ended meanwhile: HTTP 401, which a
      // browser shows only as 1006): the panel asks who is signed in.
      if (failures === 3) handlers.onRetrying?.();
      retry = setTimeout(open, wait);
    };
  };

  open();
  return () => {
    stopped = true;
    clearTimeout(retry);
    const current = socket;
    socket = undefined;
    current?.close(1000);
  };
}
```

Создайте `apps/admin/src/realtime/use-realtime.ts`:

```ts
import type { RealtimeEvent } from '@amin/contracts';
import { type QueryClient, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { ALERTS_KEY } from '../alerts/use-alerts.js';
import { CURRENT_MANAGER_KEY } from '../auth/session.js';
import {
  CONVERSATIONS_KEY,
  conversationKey,
  conversationListsKey,
  messagesKey,
} from '../conversations/use-conversations.js';
import { showNotification } from './notifications.js';
import { connectRealtime, type RealtimeStatus } from './realtime-connection.js';

/** Everything the live updates keep fresh loads again: after a gap nobody knows what changed. */
function refreshAll(client: QueryClient): void {
  void client.invalidateQueries({ queryKey: CONVERSATIONS_KEY });
  void client.invalidateQueries({ queryKey: ALERTS_KEY });
}

/** Events of one moment are read as one: a burst asks each list once, and cancels nothing. */
const BATCH_MS = 200;

function batcher(client: QueryClient) {
  const keys = new Map<string, readonly unknown[]>();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const flush = () => {
    timer = undefined;
    const all = [...keys.values()];
    keys.clear();
    for (const queryKey of all) void client.invalidateQueries({ queryKey });
  };
  return {
    add: (queryKey: readonly unknown[]) => {
      keys.set(JSON.stringify(queryKey), queryKey);
      timer ??= setTimeout(flush, BATCH_MS);
    },
    stop: () => clearTimeout(timer),
  };
}

/** What an event makes the panel read again: only the data it names. */
function apply(add: (queryKey: readonly unknown[]) => void, event: RealtimeEvent): void {
  switch (event.type) {
    case 'conversation.updated':
      add(conversationListsKey());
      add(conversationKey(event.conversationId));
      return;
    case 'message.created':
    case 'message.updated':
    case 'message.status':
      add(messagesKey(event.conversationId));
      return;
    case 'channel.status':
      add(ALERTS_KEY);
      return;
    case 'resync':
      add(CONVERSATIONS_KEY);
      add(ALERTS_KEY);
  }
}

/**
 * The live updates of the panel (stage 3, part 6), while `enabled` (a signed-in manager who need
 * not change the password first): one WebSocket for the tab. An event makes the panel read again
 * what it names — the server sends ids only, the data comes through the API as always. After the
 * connection was lost and came back, and on `resync`, everything is read again. A new message of a
 * customer is told by a notification of the browser while the tab is hidden. The server ending the
 * connection for good (the session is over) makes the panel ask who is signed in. Returns the state
 * of the connection, for the frame to show.
 */
export function useRealtime(enabled: boolean): RealtimeStatus {
  const client = useQueryClient();
  const navigate = useNavigate();
  const { t } = useTranslation();
  const [status, setStatus] = useState<RealtimeStatus>('connecting');
  // Read when an event comes, not when the connection opens: a navigation changes them, and must
  // not open the connection again.
  const latest = useRef({ navigate, t });
  useEffect(() => {
    latest.current = { navigate, t };
  });

  useEffect(() => {
    if (!enabled) return undefined;
    const batch = batcher(client);
    const close = connectRealtime({
      onEvent: (event) => {
        apply(batch.add, event);
        if (event.type === 'message.created' && event.author === 'customer') {
          const { navigate: go, t: text } = latest.current;
          showNotification(text('realtime.newMessage.title'), {
            body: text('realtime.newMessage.body'),
            tag: `conversation-${event.conversationId}`,
            onClick: () => void go(`/conversations/${event.conversationId}`),
          });
        }
      },
      onOpen: (again) => {
        if (again) refreshAll(client);
      },
      onStatus: setStatus,
      onEnded: () => {
        void client.invalidateQueries({ queryKey: CURRENT_MANAGER_KEY });
      },
      onRetrying: () => {
        void client.invalidateQueries({ queryKey: CURRENT_MANAGER_KEY });
      },
    });
    return () => {
      close();
      batch.stop();
    };
  }, [enabled, client]);

  return status;
}
```

Замените содержимое `apps/admin/src/layout/app-layout.tsx` целиком на:

```tsx
import {
  Alert,
  AppShell,
  Badge,
  Burger,
  Button,
  Center,
  Group,
  Loader,
  NavLink,
  Text,
  Title,
} from '@mantine/core';
import { useDisclosure } from '@mantine/hooks';
import { Suspense } from 'react';
import { useTranslation } from 'react-i18next';
import { NavLink as RouterNavLink, Outlet } from 'react-router';
import { ChannelAlerts } from '../alerts/channel-alerts.js';
import { useCurrentManager, useLogout } from '../auth/session.js';
import { useRealtime } from '../realtime/use-realtime.js';
import { SectionBoundary } from './section-boundary.js';

/**
 * The frame of every signed-in page: name and sign-out on top, the menu on the left, the alerts of
 * the channels and the page — or a loader while a section loaded on demand arrives, or a message if
 * it fails — in the middle. It keeps the live updates of the tab open (useRealtime) for a manager
 * who may use the panel, and says when they are lost.
 */
export function AppLayout() {
  const { t } = useTranslation();
  const me = useCurrentManager();
  const logout = useLogout();
  const [opened, { toggle, close }] = useDisclosure();
  const live = useRealtime(
    me.data !== undefined && me.data !== null && !me.data.mustChangePassword,
  );

  const onLogout = () => {
    logout.mutate();
  };

  const items = [
    { to: '/', label: t('layout.home'), end: true },
    { to: '/conversations', label: t('layout.conversations'), end: false },
    { to: '/search', label: t('layout.search'), end: false },
    ...(me.data?.role === 'admin'
      ? [
          { to: '/managers', label: t('layout.managers'), end: false },
          { to: '/suppliers', label: t('layout.suppliers'), end: false },
          { to: '/settings', label: t('layout.settings'), end: false },
          { to: '/channels', label: t('layout.channels'), end: false },
          { to: '/errors', label: t('errorLog.menu'), end: false },
        ]
      : []),
    { to: '/change-password', label: t('layout.changePassword'), end: false },
  ];

  return (
    <AppShell
      header={{ height: 56 }}
      navbar={{ width: 240, breakpoint: 'sm', collapsed: { mobile: !opened } }}
      padding="md"
    >
      <AppShell.Header>
        <Group h="100%" px="md" justify="space-between">
          <Group>
            <Burger
              opened={opened}
              onClick={toggle}
              hiddenFrom="sm"
              size="sm"
              aria-label={t('layout.menu')}
            />
            <Title order={3}>{t('app.name')}</Title>
          </Group>
          <Group>
            {live === 'offline' && (
              <Badge color="gray" variant="outline">
                {t('realtime.offline')}
              </Badge>
            )}
            {me.data && (
              <>
                <Text>{me.data.name}</Text>
                <Badge variant="light">{t(`roles.${me.data.role}`)}</Badge>
              </>
            )}
            <Button variant="default" onClick={onLogout} loading={logout.isPending}>
              {t('layout.logout')}
            </Button>
          </Group>
        </Group>
      </AppShell.Header>
      <AppShell.Navbar p="xs" aria-label={t('layout.menu')}>
        {items.map((item) => (
          <NavLink
            key={item.to}
            component={RouterNavLink}
            to={item.to}
            end={item.end}
            label={item.label}
            onClick={close}
          />
        ))}
      </AppShell.Navbar>
      <AppShell.Main>
        <ChannelAlerts />
        {logout.isError && (
          <Alert color="red" role="alert" mb="md">
            {t('layout.logoutFailed')}
          </Alert>
        )}
        {/*
          A section loaded on demand (app.tsx) shows the loader while its file arrives; a section
          that fails — its file gone after a deploy, or an error — a message in its place.
        */}
        <Suspense
          fallback={
            <Center py="xl">
              <Loader aria-label={t('app.loading')} />
            </Center>
          }
        >
          <SectionBoundary>
            <Outlet />
          </SectionBoundary>
        </Suspense>
      </AppShell.Main>
    </AppShell>
  );
}
```

Замените содержимое `apps/admin/src/alerts/use-alerts.ts` целиком на:

```ts
import { useQuery } from '@tanstack/react-query';
import { getAlerts } from '../api/alerts.js';

export const ALERTS_KEY = ['alerts'] as const;
/**
 * The live updates tell every change of what the alerts show (`channel.status`, stage 3 part 6);
 * the panel still asks now and then for what only time changes — the watchdog that went silent.
 */
export const ALERTS_POLL_MS = 5 * 60_000;

/**
 * The alerts of the channels: read again when the live updates say they changed, and every five
 * minutes while a page is open. `enabled`: only for a manager who may use the panel (not one who
 * must change the password first).
 */
export function useAlerts(enabled: boolean) {
  return useQuery({
    queryKey: ALERTS_KEY,
    queryFn: ({ signal }) => getAlerts(signal),
    enabled,
    refetchInterval: ALERTS_POLL_MS,
  });
}
```

Замените содержимое `apps/admin/src/alerts/channel-alerts.tsx` целиком на:

```tsx
import type { Alert as ChannelAlert } from '@amin/contracts';
import { Alert, Anchor, Stack, Text } from '@mantine/core';
import type { TFunction } from 'i18next';
import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { useCurrentManager } from '../auth/session.js';
import { formatDateTime } from '../format.js';
import { showNotification } from '../realtime/notifications.js';
import { useAlerts } from './use-alerts.js';

const COLOR: Record<ChannelAlert['kind'], string> = {
  waha_unavailable: 'red',
  session_down: 'red',
  session_unpaired: 'red',
  restricted: 'orange',
  restarted: 'yellow',
  watchdog_silent: 'orange',
};

/** The sentence of an alert: what happened and what to do. */
function messageOf(alert: ChannelAlert, t: TFunction): string {
  const text = t(`alerts.kinds.${alert.kind}`);
  if (alert.kind === 'restricted') {
    return `${text} ${alert.until === null ? t('alerts.untilUnknown') : t('alerts.until', { date: formatDateTime(alert.until) })}`;
  }
  if (alert.kind === 'restarted' && alert.reason !== null) {
    return `${text} ${t(`alerts.reasons.${alert.reason}`)}`;
  }
  return text;
}

/**
 * A notification of the browser for each alert that appears while the tab is hidden (spec, section
 * 9: a failure of a channel is told by the browser too). Not for the alerts in force when the
 * panel opens: the page shows those.
 */
function useAlertNotifications(alerts: readonly ChannelAlert[] | undefined) {
  const { t } = useTranslation();
  const known = useRef<ReadonlySet<string> | undefined>(undefined);
  useEffect(() => {
    if (alerts === undefined) return;
    const kinds = new Set(alerts.map((alert) => alert.kind));
    if (known.current !== undefined) {
      for (const alert of alerts) {
        if (known.current.has(alert.kind)) continue;
        showNotification(t(`alerts.titles.${alert.kind}`), {
          body: t('realtime.alertBody'),
          tag: `alert-${alert.kind}`,
        });
      }
    }
    known.current = kinds;
  }, [alerts, t]);
}

/**
 * The alerts of the channels above every page (spec, section 8: when WhatsApp does not work, the
 * people answering customers answer from the phone). Nothing while all is well, or while the alerts
 * cannot be read: the page itself is not held up by them. An administrator gets the way to
 * «Каналы».
 */
export function ChannelAlerts() {
  const { t } = useTranslation();
  const me = useCurrentManager();
  const alerts = useAlerts(
    me.data !== undefined && me.data !== null && !me.data.mustChangePassword,
  );
  const data = alerts.data;
  useAlertNotifications(data?.alerts);
  if (data === undefined || (data.alerts.length === 0 && data.heldMessages === 0)) return null;
  return (
    <Stack gap="xs" mb="md">
      {data.alerts.map((alert) => (
        <Alert key={alert.kind} color={COLOR[alert.kind]} title={t(`alerts.titles.${alert.kind}`)}>
          <Text size="sm">{messageOf(alert, t)}</Text>
          {alert.since !== null && (
            <Text size="xs" c="dimmed">
              {t('alerts.since', { date: formatDateTime(alert.since) })}
            </Text>
          )}
        </Alert>
      ))}
      {data.heldMessages > 0 && (
        <Text size="sm">{t('alerts.held', { count: data.heldMessages })}</Text>
      )}
      {me.data?.role === 'admin' && data.alerts.length > 0 && (
        <Anchor component={Link} to="/channels" size="sm">
          {t('alerts.openChannels')}
        </Anchor>
      )}
    </Stack>
  );
}
```

Замените содержимое `apps/admin/src/test/setup.ts` целиком на:

```ts
import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';

/**
 * The live updates of the panel open a WebSocket (realtime/): in the tests it connects nowhere and
 * never opens — a test of the live updates puts its own in place (`vi.stubGlobal`), and
 * `vi.unstubAllGlobals` brings this one back.
 */
class QuietWebSocket extends EventTarget {
  static readonly CONNECTING = 0;
  static readonly OPEN = 1;
  static readonly CLOSING = 2;
  static readonly CLOSED = 3;
  readonly readyState = 0;
  onopen: ((event: Event) => void) | null = null;
  onmessage: ((event: MessageEvent) => void) | null = null;
  onclose: ((event: CloseEvent) => void) | null = null;
  onerror: ((event: Event) => void) | null = null;
  constructor(readonly url: string) {
    super();
  }
  close(): void {}
  send(): void {}
}
globalThis.WebSocket = QuietWebSocket as unknown as typeof WebSocket;

afterEach(() => {
  cleanup();
});
```

Замените содержимое `apps/admin/vite.config.ts` целиком на:

```ts
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defaultClientConditions, defineConfig, type Plugin } from 'vite';

/** Where `pnpm dev` runs the API (apps/api, PORT=3000). */
const API_ORIGIN = 'http://127.0.0.1:3000';

const ZOD_SETUP = fileURLToPath(new URL('./src/zod-setup.ts', import.meta.url));

/**
 * Sends every `import ... from 'zod'` to src/zod-setup.ts, which sets zod to jitless and re-exports
 * it, so the setting runs before any module that builds a schema: a module always runs after its
 * imports, whichever chunks the build puts them in. The API keeps zod's default. Other zod entry
 * points (`zod/v4`, `zod/mini`) would get past the setting and stop the build.
 */
function zodJitless(): Plugin {
  return {
    name: 'amin:zod-jitless',
    enforce: 'pre',
    resolveId(source, importer) {
      if (source !== 'zod' && !source.startsWith('zod/')) return null;
      const fromZod = importer !== undefined && /[\\/]node_modules[\\/]zod[\\/]/.test(importer);
      if (importer === ZOD_SETUP || fromZod) return null;
      if (source !== 'zod')
        this.error(`import from 'zod' instead of '${source}' (src/zod-setup.ts)`);
      return ZOD_SETUP;
    },
  };
}

export default defineConfig({
  plugins: [zodJitless(), react()],
  resolve: {
    // @amin/contracts is read from its TypeScript source: no build of it is needed first.
    conditions: ['@amin/source', ...defaultClientConditions],
  },
  server: {
    host: '127.0.0.1',
    port: 5173,
    strictPort: true,
    proxy: {
      // The panel and the API look like one site to the browser, as they do in production: the
      // session cookie and the same-origin check need nothing extra. `changeOrigin: false` keeps
      // the browser's Host, which the API compares with Origin.
      // `ws`: the live updates of the panel (`/api/events`) go through the same proxy.
      '/api': { target: API_ORIGIN, changeOrigin: false, ws: true },
    },
  },
  build: {
    // Hashed bundles go to dist/assets: the API caches that folder for good.
    assetsDir: 'assets',
    // No source maps in the bundle: the API would serve them to anyone, with the full source and
    // its comments. Turn on locally (`--sourcemap`) when debugging a build.
    sourcemap: false,
    // The sections are separate files loaded when first opened (app.tsx); the main file — React,
    // Mantine, sign-in and the frame — stays under this limit, and the build warns past it.
    chunkSizeWarningLimit: 1024,
  },
});
```

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `pnpm test`

Expected: PASS. `Test Files  165 passed (165)` и `Tests  2230 passed (2230)`.

- [ ] **Step 5: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Test Files  165 passed (165)` и `Tests  2230 passed (2230)`.

- [ ] **Step 6: Коммит**

```bash
git add apps/admin
git commit -m "feat(admin): live updates over WebSocket, the alerts by them, notifications of the browser while the tab is hidden" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Run: `git status --short`

Expected: пустой вывод.


### Task 11: Вкладка «Доставка» раздела «Ошибки»

Сообщения клиентам, которые не ушли: когда, чей диалог (ссылка), кто писал, причина.

**Files:**
- Create: `apps/admin/src/error-log/delivery-failures-tab.tsx`
- Modify: `apps/admin/src/api/error-log.ts` (весь файл: `listDeliveryFailures`), `apps/admin/src/error-log/use-error-log.ts` (весь файл: `useDeliveryFailures`), `apps/admin/src/pages/errors-page.tsx` (весь файл: третья вкладка)
- Test: `apps/admin/src/error-log/delivery-failures-tab.spec.tsx`

**Interfaces:**
- Consumes (задачи 8, 9): `GET /api/errors/deliveries`, `DeliveryFailuresResponseSchema`, `customerTitle`, тексты `errorLog.deliveries.*`.
- Produces: `listDeliveryFailures(before, signal)`, `useDeliveryFailures()`, `DeliveryFailuresTab`.

- [ ] **Step 1: Написать падающие тесты**

Создайте `apps/admin/src/error-log/delivery-failures-tab.spec.tsx`:

```tsx
import type { DeliveryFailure, ErrorLogSummary } from '@amin/contracts';
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { formatDateTime } from '../format.js';
import { type FetchMock, mockFetch } from '../test/fetch-mock.js';
import { MANAGER, renderApp } from '../test/render-app.js';

const AT = '2026-10-10T08:00:00.000Z';
const CONVERSATION = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f01';
const CURSOR = `1791435600000000_${'019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e02'}`;
const SUMMARY: ErrorLogSummary = { suppliers: [], jobs: { total: 0, sources: [] } };

const failure = (overrides: Partial<DeliveryFailure> = {}): DeliveryFailure => ({
  messageId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e01',
  conversationId: CONVERSATION,
  customer: { name: 'Айгуль', phone: '996555123456' },
  author: 'ai',
  managerName: null,
  error: 'WAHA refused the message: HTTP 422',
  occurredAt: AT,
  ...overrides,
});

function signedInAdmin(): FetchMock {
  const api = mockFetch();
  api.on('GET', '/auth/me', { status: 200, body: MANAGER });
  api.on('GET', '/errors/summary', { status: 200, body: SUMMARY });
  api.on('GET', '/errors/suppliers', { status: 200, body: { entries: [], nextBefore: null } });
  return api;
}

describe('the failures of message delivery in «Ошибки»', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('lists the messages that did not go out: when, whose conversation, who wrote, why', async () => {
    const api = signedInAdmin();
    api.on('GET', '/errors/deliveries', (_init, url) => ({
      status: 200,
      body: url.searchParams.has('before')
        ? {
            failures: [
              failure({
                messageId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e03',
                customer: { name: null, phone: '77012345678' },
                author: 'manager',
                managerName: null,
                error: null,
              }),
            ],
            nextBefore: null,
          }
        : {
            failures: [
              failure(),
              failure({
                messageId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e02',
                author: 'manager',
                managerName: 'Анна',
                error: 'the contact is not on the allow-list',
              }),
            ],
            nextBefore: CURSOR,
          },
    }));
    const { user } = renderApp('/errors');

    await user.click(await screen.findByRole('tab', { name: 'Доставка' }));
    const table = await screen.findByRole('table', { name: 'Сбои доставки сообщений' });
    const [first, second] = within(table).getAllByRole('row').slice(1);
    expect(within(first!).getByText(formatDateTime(AT))).toBeInTheDocument();
    expect(within(first!).getByRole('link', { name: 'Айгуль' })).toHaveAttribute(
      'href',
      `/conversations/${CONVERSATION}`,
    );
    expect(within(first!).getByText('AI')).toBeInTheDocument();
    expect(within(first!).getByText('WAHA refused the message: HTTP 422')).toBeInTheDocument();
    expect(within(second!).getByText('Анна')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Показать ещё' }));

    const third = await waitFor(() => within(table).getAllByRole('row')[3]!);
    expect(within(third).getByRole('link', { name: '+77012345678' })).toBeInTheDocument();
    expect(within(third).getByText('Менеджер с телефона')).toBeInTheDocument();
    expect(within(third).getByText('причина не записана')).toBeInTheDocument();
    const asked = api.calls().filter((call) => call.route === 'GET /api/errors/deliveries');
    expect(asked.map((call) => call.search)).toEqual(['', `?before=${CURSOR}`]);
  });

  it('says when every message went out', async () => {
    const api = signedInAdmin();
    api.on('GET', '/errors/deliveries', { status: 200, body: { failures: [], nextBefore: null } });
    const { user } = renderApp('/errors');

    await user.click(await screen.findByRole('tab', { name: 'Доставка' }));

    expect(await screen.findByText('Сбоев доставки нет.')).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `pnpm test`

Expected: FAIL. `Test Files  1 failed | 165 passed (166)` и `Tests  2 failed | 2230 passed (2232)`. В `delivery-failures-tab.spec.tsx` оба теста — вкладки ещё нет (`Unable to find role="tab" and name "Доставка"`).

- [ ] **Step 3: Написать реализацию**

Замените содержимое `apps/admin/src/api/error-log.ts` целиком на:

```ts
import {
  type DeadLetterJobsResponse,
  DeadLetterJobsResponseSchema,
  type DeleteDeadLetterJobResponse,
  DeleteDeadLetterJobResponseSchema,
  type DeliveryFailuresResponse,
  DeliveryFailuresResponseSchema,
  type ErrorLogSummary,
  ErrorLogSummarySchema,
  type LoggedSupplierErrorCode,
  type RedriveResponse,
  RedriveResponseSchema,
  type SupplierErrorsResponse,
  SupplierErrorsResponseSchema,
} from '@amin/contracts';
import { apiRequest } from './client.js';

export interface SupplierErrorsFilter {
  supplierId?: string;
  code?: LoggedSupplierErrorCode;
}

export interface DeadLetterJobsFilter {
  source?: string;
}

/** `?a=1&b=2` of the values that are set; empty when none is. */
function queryString(values: Record<string, string | undefined>): string {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(values)) {
    if (value !== undefined) params.set(name, value);
  }
  const text = params.toString();
  return text === '' ? '' : `?${text}`;
}

export function getErrorLogSummary(signal?: AbortSignal): Promise<ErrorLogSummary> {
  return apiRequest('/errors/summary', { schema: ErrorLogSummarySchema, signal });
}

/** A page of the failed requests, newest first; `before`: the `nextBefore` of the previous page. */
export function listSupplierErrors(
  filter: SupplierErrorsFilter,
  before: string | undefined,
  signal?: AbortSignal,
): Promise<SupplierErrorsResponse> {
  return apiRequest(`/errors/suppliers${queryString({ ...filter, before })}`, {
    schema: SupplierErrorsResponseSchema,
    signal,
  });
}

/** A page of the jobs that failed for good, newest first. */
export function listDeadLetterJobs(
  filter: DeadLetterJobsFilter,
  before: string | undefined,
  signal?: AbortSignal,
): Promise<DeadLetterJobsResponse> {
  return apiRequest(`/errors/jobs${queryString({ ...filter, before })}`, {
    schema: DeadLetterJobsResponseSchema,
    signal,
  });
}

/** A page of the messages that did not go out, newest first. */
export function listDeliveryFailures(
  before: string | undefined,
  signal?: AbortSignal,
): Promise<DeliveryFailuresResponse> {
  return apiRequest(`/errors/deliveries${queryString({ before })}`, {
    schema: DeliveryFailuresResponseSchema,
    signal,
  });
}

export function redriveJob(id: string): Promise<RedriveResponse> {
  return apiRequest(`/errors/jobs/${encodeURIComponent(id)}/redrive`, {
    method: 'POST',
    schema: RedriveResponseSchema,
  });
}

export function deleteJob(id: string): Promise<DeleteDeadLetterJobResponse> {
  return apiRequest(`/errors/jobs/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    schema: DeleteDeadLetterJobResponseSchema,
  });
}
```

Замените содержимое `apps/admin/src/error-log/use-error-log.ts` целиком на:

```ts
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  type DeadLetterJobsFilter,
  deleteJob,
  getErrorLogSummary,
  listDeadLetterJobs,
  listDeliveryFailures,
  listSupplierErrors,
  redriveJob,
  type SupplierErrorsFilter,
} from '../api/error-log.js';

/** Cache key of everything in the «Ошибки» section: an action refreshes all of it. */
export const ERROR_LOG_KEY = ['errors'] as const;

export function useErrorLogSummary() {
  return useQuery({
    queryKey: [...ERROR_LOG_KEY, 'summary'],
    queryFn: ({ signal }) => getErrorLogSummary(signal),
  });
}

/** The failed requests of the filter, page by page, newest first. */
export function useSupplierErrors(filter: SupplierErrorsFilter) {
  return useInfiniteQuery({
    queryKey: [...ERROR_LOG_KEY, 'suppliers', filter],
    queryFn: ({ pageParam, signal }) => listSupplierErrors(filter, pageParam, signal),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => page.nextBefore ?? undefined,
  });
}

/** The jobs that failed for good, of the filter, page by page, newest first. */
export function useDeadLetterJobs(filter: DeadLetterJobsFilter) {
  return useInfiniteQuery({
    queryKey: [...ERROR_LOG_KEY, 'jobs', filter],
    queryFn: ({ pageParam, signal }) => listDeadLetterJobs(filter, pageParam, signal),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => page.nextBefore ?? undefined,
  });
}

/** The messages that did not go out, page by page, newest first. */
export function useDeliveryFailures() {
  return useInfiniteQuery({
    queryKey: [...ERROR_LOG_KEY, 'deliveries'],
    queryFn: ({ pageParam, signal }) => listDeliveryFailures(pageParam, signal),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => page.nextBefore ?? undefined,
  });
}

/** After an action the server decides what is left: the lists and counts load again. */
function useRefresh() {
  const client = useQueryClient();
  return () => {
    void client.invalidateQueries({ queryKey: ERROR_LOG_KEY });
  };
}

export function useRedriveJob() {
  const refresh = useRefresh();
  return useMutation({ mutationFn: (id: string) => redriveJob(id), onSuccess: refresh });
}

export function useDeleteJob() {
  const refresh = useRefresh();
  return useMutation({ mutationFn: (id: string) => deleteJob(id), onSuccess: refresh });
}
```

Создайте `apps/admin/src/error-log/delivery-failures-tab.tsx`:

```tsx
import type { DeliveryFailure } from '@amin/contracts';
import { Alert, Anchor, Button, Center, Loader, Stack, Table, Text } from '@mantine/core';
import type { TFunction } from 'i18next';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { errorMessage } from '../api/error-message.js';
import { customerTitle } from '../conversations/conversation-text.js';
import { formatDateTime } from '../format.js';
import { useDeliveryFailures } from './use-error-log.js';

/** Who wrote the message: the AI, a manager in the panel, a manager from the phone. */
function writerOf(failure: DeliveryFailure, t: TFunction): string {
  if (failure.author === 'ai') return t('conversations.authors.ai');
  if (failure.author === 'manager') return failure.managerName ?? t('conversations.authors.phone');
  return t(`conversations.authors.${failure.author}`);
}

/**
 * The messages to customers that did not go out (stage 3, part 6), newest first: when, in whose
 * conversation, who wrote it and why it failed. The text stays in the conversation, a click away.
 */
export function DeliveryFailuresTab() {
  const { t } = useTranslation();
  const failures = useDeliveryFailures();

  let list: ReactNode;
  if (failures.data === undefined && !failures.isError) {
    list = (
      <Center py="md">
        <Loader aria-label={t('app.loading')} />
      </Center>
    );
  } else if (failures.data === undefined) {
    list = (
      <Stack align="flex-start">
        <Alert color="red" role="alert">
          {errorMessage(failures.error, t)}
        </Alert>
        <Button onClick={() => void failures.refetch()}>{t('errors.retry')}</Button>
      </Stack>
    );
  } else {
    const entries = failures.data.pages.flatMap((page) => page.failures);
    list =
      entries.length === 0 ? (
        <Text c="dimmed">{t('errorLog.deliveries.empty')}</Text>
      ) : (
        <Stack align="flex-start">
          <Table.ScrollContainer minWidth={720} w="100%">
            <Table striped aria-label={t('errorLog.deliveries.table')}>
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>{t('errorLog.deliveries.when')}</Table.Th>
                  <Table.Th>{t('errorLog.deliveries.conversation')}</Table.Th>
                  <Table.Th>{t('errorLog.deliveries.author')}</Table.Th>
                  <Table.Th>{t('errorLog.deliveries.reason')}</Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {entries.map((failure) => (
                  <Table.Tr key={failure.messageId}>
                    <Table.Td>{formatDateTime(failure.occurredAt)}</Table.Td>
                    <Table.Td>
                      <Anchor component={Link} to={`/conversations/${failure.conversationId}`}>
                        {customerTitle(failure.customer, t)}
                      </Anchor>
                    </Table.Td>
                    <Table.Td>{writerOf(failure, t)}</Table.Td>
                    <Table.Td>{failure.error ?? t('errorLog.deliveries.noReason')}</Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
          </Table.ScrollContainer>
          {failures.isFetchNextPageError && (
            <Alert color="red" role="alert">
              {errorMessage(failures.error, t)}
            </Alert>
          )}
          {failures.hasNextPage && (
            <Button
              variant="default"
              loading={failures.isFetchingNextPage}
              onClick={() => void failures.fetchNextPage()}
            >
              {t('errorLog.deliveries.more')}
            </Button>
          )}
        </Stack>
      );
  }

  return (
    <Stack>
      <Text c="dimmed">{t('errorLog.deliveries.intro')}</Text>
      {list}
    </Stack>
  );
}
```

Замените содержимое `apps/admin/src/pages/errors-page.tsx` целиком на:

```tsx
import { Alert, Badge, Button, Center, Loader, Stack, Tabs, Text, Title } from '@mantine/core';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { errorMessage } from '../api/error-message.js';
import { DeadLetterTab } from '../error-log/dead-letter-tab.js';
import { DeliveryFailuresTab } from '../error-log/delivery-failures-tab.js';
import { SupplierErrorsTab } from '../error-log/supplier-errors-tab.js';
import { useErrorLogSummary } from '../error-log/use-error-log.js';

type Tab = 'suppliers' | 'jobs' | 'deliveries';
const TABS: readonly Tab[] = ['suppliers', 'jobs', 'deliveries'];

/**
 * The «Ошибки» section: failed requests to suppliers, jobs that failed for good and messages that
 * did not go out, a tab each. Loaded on first visit (app.tsx): its code is not in the main bundle.
 */
export function ErrorsPage() {
  const { t } = useTranslation();
  const summary = useErrorLogSummary();
  const [tab, setTab] = useState<Tab>('suppliers');

  // Only a summary that never loaded blocks the page: a failed background refresh keeps it.
  if (summary.data === undefined && !summary.isError) {
    return (
      <Center py="xl">
        <Loader aria-label={t('app.loading')} />
      </Center>
    );
  }
  if (summary.data === undefined) {
    return (
      <Stack align="flex-start">
        <Alert color="red" role="alert">
          {errorMessage(summary.error, t)}
        </Alert>
        <Button onClick={() => void summary.refetch()}>{t('errors.retry')}</Button>
      </Stack>
    );
  }
  const lastDay = summary.data.suppliers.reduce((sum, supplier) => sum + supplier.lastDay, 0);

  return (
    <Stack>
      <Stack gap={4}>
        <Title order={2}>{t('errorLog.title')}</Title>
        <Text c="dimmed">{t('errorLog.intro')}</Text>
      </Stack>
      <Tabs
        value={tab}
        onChange={(value) => setTab(TABS.find((tab) => tab === value) ?? 'suppliers')}
        // Each list loads when its tab is opened, not both at once.
        keepMounted={false}
      >
        <Tabs.List>
          <Tabs.Tab
            value="suppliers"
            rightSection={
              lastDay > 0 ? (
                <Badge size="sm" variant="light" color="red">
                  {lastDay}
                </Badge>
              ) : undefined
            }
          >
            {t('errorLog.tabs.suppliers')}
          </Tabs.Tab>
          <Tabs.Tab
            value="jobs"
            rightSection={
              summary.data.jobs.total > 0 ? (
                <Badge size="sm" variant="light" color="red">
                  {summary.data.jobs.total}
                </Badge>
              ) : undefined
            }
          >
            {t('errorLog.tabs.jobs')}
          </Tabs.Tab>
          <Tabs.Tab value="deliveries">{t('errorLog.tabs.deliveries')}</Tabs.Tab>
        </Tabs.List>
        <Tabs.Panel value="suppliers" pt="md">
          <SupplierErrorsTab suppliers={summary.data.suppliers} />
        </Tabs.Panel>
        <Tabs.Panel value="jobs" pt="md">
          <DeadLetterTab sources={summary.data.jobs.sources} />
        </Tabs.Panel>
        <Tabs.Panel value="deliveries" pt="md">
          <DeliveryFailuresTab />
        </Tabs.Panel>
      </Tabs>
    </Stack>
  );
}
```

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `pnpm test`

Expected: PASS. `Test Files  166 passed (166)` и `Tests  2232 passed (2232)`.

- [ ] **Step 5: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Test Files  166 passed (166)` и `Tests  2232 passed (2232)`.

- [ ] **Step 6: Коммит**

```bash
git add apps/admin/src
git commit -m "feat(admin): the failures of message delivery in the errors section" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Run: `git status --short`

Expected: пустой вывод.


### Task 12: Переносы интерфейса и документация

Перенос части 1: сообщение «неверная строка» (и «вне диапазона») в форме настройки уходит, как только поле меняется. Перенос части 3: «WAHA не отвечает» в «Каналах» опрашивается реже, чем «запускается». README — раздел «Диалоги», живые обновления, темп из настроек, вкладка «Доставка»; в карте этапа — «Переносы из части 6 (план)».

**Files:**
- Modify: `apps/admin/src/settings/edit-setting-dialog.tsx` (весь файл: `setText` снимает сообщения поля), `apps/admin/src/channels/use-whatsapp.ts` (весь файл: `UNAVAILABLE_POLL_MS`, `whatsAppPollInterval`), `README.md` (весь файл), `docs/superpowers/plans/2026-10-09-stage-3/README.md` (весь файл: подраздел «Переносы из части 6 (план)»)
- Test: `apps/admin/src/settings/edit-setting-dialog.spec.tsx`, `apps/admin/src/channels/use-whatsapp.spec.ts`

**Interfaces:**
- Consumes: `EditSettingDialog`, `readPhoneLines`, `useWhatsApp`.
- Produces: `whatsAppPollInterval(session)`, `UNAVAILABLE_POLL_MS` (15 с).

- [ ] **Step 1: Написать падающие тесты**

Создайте `apps/admin/src/settings/edit-setting-dialog.spec.tsx`:

```tsx
import { SETTING_KEYS, SETTINGS, type SettingView } from '@amin/contracts';
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mockFetch } from '../test/fetch-mock.js';
import { MANAGER, renderApp } from '../test/render-app.js';

const LIST = {
  settings: SETTING_KEYS.map((key): SettingView => ({
    key,
    group: SETTINGS[key].group,
    value: SETTINGS[key].default,
    default: SETTINGS[key].default,
    overridden: false,
    storedValueIgnored: false,
    input: SETTINGS[key].input,
    updatedAt: null,
    updatedBy: null,
  })),
};

/** The dialog of one setting, opened from its row in the table of its group. */
async function openDialog(group: string, label: string) {
  const api = mockFetch();
  api.on('GET', '/auth/me', { status: 200, body: MANAGER });
  api.on('GET', '/settings', { status: 200, body: LIST });
  api.on('GET', '/settings/history', { status: 200, body: { entries: [], nextBefore: null } });
  const { user } = renderApp('/settings');
  const row = await waitFor(() =>
    within(screen.getByRole('table', { name: group })).getByRole('row', {
      name: new RegExp(label),
    }),
  );
  await user.click(within(row).getByRole('button', { name: 'Изменить' }));
  return { user, dialog: await screen.findByRole('dialog', { name: label }) };
}

/** The dialog of a setting forgets what was wrong with a text once the text changes. */
describe('the dialog of a setting', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('drops the message about a wrong line of numbers once the list changes', async () => {
    const { user, dialog } = await openDialog('WhatsApp', 'Разрешённые номера');
    const field = within(dialog).getByRole('textbox', { name: 'Номера, по одному в строке' });

    await user.type(field, '0555 123 456');
    await user.click(within(dialog).getByRole('button', { name: 'Сохранить' }));
    expect(within(dialog).getByText(/Строка 1: «0555 123 456»/)).toBeInTheDocument();

    await user.type(field, '7');

    expect(within(dialog).queryByText(/Строка 1/)).not.toBeInTheDocument();
  });

  it('drops the message about a number out of range once the number changes', async () => {
    const { user, dialog } = await openDialog('Поиск', 'Время на запрос к поставщику');
    const field = within(dialog).getByRole('textbox', { name: 'Время на запрос к поставщику' });

    await user.clear(field);
    await user.type(field, '500');
    await user.click(within(dialog).getByRole('button', { name: 'Сохранить' }));
    expect(within(dialog).getByText('Введите целое число от 3 до 120')).toBeInTheDocument();

    await user.type(field, '{Backspace}');

    expect(within(dialog).queryByText('Введите целое число от 3 до 120')).not.toBeInTheDocument();
  });
});
```

Создайте `apps/admin/src/channels/use-whatsapp.spec.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { UNAVAILABLE_POLL_MS, WHATSAPP_POLL_MS, whatsAppPollInterval } from './use-whatsapp.js';

describe('how often the «Каналы» section asks for the state of WhatsApp', () => {
  it('asks often while the session is on its way, less often while WAHA does not answer', () => {
    expect(whatsAppPollInterval('STARTING')).toBe(WHATSAPP_POLL_MS);
    expect(whatsAppPollInterval('SCAN_QR_CODE')).toBe(WHATSAPP_POLL_MS);
    expect(whatsAppPollInterval('unavailable')).toBe(UNAVAILABLE_POLL_MS);
    expect(UNAVAILABLE_POLL_MS).toBeGreaterThan(WHATSAPP_POLL_MS);
  });

  it('does not ask on its own while the session works, is stopped or there is none', () => {
    expect(whatsAppPollInterval('WORKING')).toBe(false);
    expect(whatsAppPollInterval('STOPPED')).toBe(false);
    expect(whatsAppPollInterval('none')).toBe(false);
    expect(whatsAppPollInterval(undefined)).toBe(false);
  });
});
```

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `pnpm test`

Expected: FAIL. `Test Files  2 failed | 166 passed (168)` и `Tests  4 failed | 2232 passed (2236)`. В `use-whatsapp.spec.ts` — `TypeError: whatsAppPollInterval is not a function` (два теста); в `edit-setting-dialog.spec.tsx` сообщение остаётся после правки поля (`expect(element).not.toBeInTheDocument()`, два теста).

- [ ] **Step 3: Написать реализацию и документацию**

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
 * per line, with the plus sign), one per currency for the som rates (empty: no rate).
 */
function textsOf(input: SettingInput, value: unknown): Record<string, string> {
  if (input.kind === 'integer') {
    return { value: typeof value === 'number' ? numberText(value) : '' };
  }
  if (input.kind === 'phones') {
    const numbers = Array.isArray(value) ? value.filter((item) => typeof item === 'string') : [];
    return { value: numbers.map(formatPhoneNumber).join('\n') };
  }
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

Замените содержимое `apps/admin/src/channels/use-whatsapp.ts` целиком на:

```ts
import type { WhatsAppSessionState } from '@amin/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { actOnWhatsApp, getWhatsApp, getWhatsAppQr, type WhatsAppAction } from '../api/channels.js';

export const WHATSAPP_KEY = ['channels', 'whatsapp'] as const;
const QR_KEY = ['channels', 'whatsapp', 'qr'] as const;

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

- **Каналы (этап 3, части 2–3): общий конвейер.** Канал — это `ChannelIntake` в web (приём webhook: подпись, конверт, допуск чата) и `ChannelGateway` в worker (что значит сохранённое событие, новый идентификатор исходящего, «печатает», отправка, файл вложения), `apps/api/src/channels/`. WhatsApp — только через WAHA (`apps/api/src/channels/whatsapp/`): приём — `WahaIntake`, шлюз — `WahaGateway` над `WahaClient` (вызовы API WAHA 2026.9.2 с ключом в заголовке `X-Api-Key`; ошибка называет операцию и HTTP-статус, но не адрес, чат или текст). Шлюз есть у worker, когда заданы `WAHA_URL` и `WAHA_API_KEY`; без них WhatsApp не подключён. Интеграционные тесты подключают свой канал (`apps/api/test/support/test-channel.ts`) или поддельный WAHA (`fake-waha-server.ts`, формы событий — `waha-events.ts` по OpenAPI).
- **WAHA.** Одна сессия `default`; её конфигурация — в коде (`waha-session-config.ts`): имя устройства `Chrome (Amin)`, `ignore` для статусов, групп, каналов и рассылок (первый фильтр; приём отбрасывает их и сам), хранилище GOWS — сообщения, чаты, контакты (без групп и меток), один webhook на `WAHA_WEBHOOK_URL` с событиями `message.any`, `message.ack`, `message.edited`, `message.revoked`, `message.reaction`, `session.status`, подписью `WAHA_WEBHOOK_HMAC_KEY` и повторами `exponential` (2 с, 5 попыток). LID разрешённых номеров и пометку `preexisting` хранит `whatsapp_contacts` (только номера из списка; задача `whatsapp.contacts` — `GET /lids/pn/{номер}` и одно сообщение чата до момента подключения), момент первого подключения — `whatsapp_session` (по событию `session.status` = `WORKING`; миграция `0015_whatsapp_channel`). Отвязка номера стирает оба.
- **Приём.** `POST /api/webhooks/:channel` (сейчас — `whatsapp`; другой канал — 404) без сессии и без проверки `Origin` (`@AnyOrigin()`): его защищает подпись. Тело JSON на этом маршруте приходит в обработчик байтами, как пришло (`@RouteConfig({ rawBody: true })`; разборщики тела — в `create-http-app.ts`, на остальных маршрутах разбор прежний), предел — 1 МиБ. Порядок: подпись WAHA (`X-Webhook-Hmac` — HMAC-SHA512 тела в hex, `X-Webhook-Hmac-Algorithm: sha512`, ключ — `WAHA_WEBHOOK_HMAC_KEY`; нет ключа, нет подписи или она неверна — 401, ничего не хранится) → конверт (`id`, `event`, `session`, `payload`) → сессия `default` → вид события (хранятся `message.any`, `message.ack`, `message.edited`, `message.revoked`, `message.reaction` и `session.status` — последний без чата; доставка старше 7 дней — `stale`) → чат: собеседник (`from`, у своих сообщений — `to`; у удаления — из сообщения `after`) должен быть номером из `whatsapp.allowedNumbers` (`@c.us` или `@s.whatsapp.net`). Чат по LID допускается, только если это LID разрешённого номера (`LidDirectory` читает `whatsapp_contacts` не чаще раза в 30 с на все события) и номер всё ещё в списке. Группы, статусы, каналы, рассылки, неизвестный LID, чат неизвестного вида и номер не из списка **отбрасываются**: ответ тот же — 200 `{ ok: true }`, в базе, очереди и журнале ничего, только счётчик `DroppedChannelEvents` — раз в минуту строка `channel events dropped` со счётами по каналу, виду события и причине, без номеров, чатов и текста. Отброшенное событие не стоит ни одного запроса к базе: список читается из кеша настроек. Принятое — одна транзакция: строка `channel_events` (конверт без `me` — номера самого аккаунта — и `environment`; повтор того же `id` события ничего не пишет) и задача `webhook.process`; в журнале — `channel event stored` с нашим id события и видом.
- **Чтение события** (`webhook.process`, `ChannelEventProcessor`): шлюз канала переводит событие в изменения (сообщение клиента, сообщение с телефона, правка, удаление, статус, реакция клиента, «сессия работает»); у WhatsApp — `WahaEventReader` по схемам OpenAPI (только документированные поля, `_data` движка не читается): клиент — номер и его LID, номер первым; сообщение старше первого подключения номера не добавляется (история не импортируется); контакт с перепиской до подключения начинает диалог в режиме `human` (`preexisting`); файл описывается по `media.mimetype` (WAHA сам медиа не скачивает); статусы — только наших сообщений; реакция с телефона не хранится. Если номер — одного клиента, а LID — другого, в журнал пишется предупреждение с UUID клиентов, их записывает слой данных — со своей проверкой списка (вторая линия). Идентификатор сообщения — в одной форме: `canonicalMessageId` (`apps/api/src/channels/whatsapp/waha-ids.ts`) отрезает приставку `true_/false_<чат>_` и участника группы. Сообщению с файлами — задача `media.fetch` на каждый ещё не сохранённый файл. Изменение сообщения, которого ещё нет (правка, удаление, статус или реакция обогнали своё сообщение), повторяется, пока событию меньше 2 минут (`ChannelEventNotReadyError`), но не на последней попытке; потом ничего не меняет (`missing` в журнале). Сообщение клиента старше `whatsapp.maxReplyAgeMinutes` к моменту записи (WAHA доставил поздно, нашла сверка) — «позднее»: диалог в режиме `ai` получает пометку `attention = 'late_message'`, ответ AI в него не ставится (`late`), пометку снимает менеджер — взяв диалог, вернув его AI, закрыв или ответив из админки. Сообщение с телефона старше последней смены режима (`conversations.mode_changed_at`: менеджер вернул диалог AI позже) записывается, но режим не меняет и ответы AI не отменяет. Повтор сообщения (повтор доставки, эхо нашей отправки, сверка) узнаётся по `external_id` без блокировок. Событие формы, которой шлюз не знает, сразу уходит в «Ошибки» с нашим id события; `session.status` = `SCAN_QR_CODE` (номер отвязан, в том числе с телефона) стирает момент подключения и LID, известные до этого события. Событие отмечается `processed_at` в конце: повтор до этого применяет его ещё раз, ничего не удваивая.
- **Файлы** (`media.fetch`, `MediaFetcher`): файл копируется из канала сразу, потоком, в хранилище `FileStorage` (`apps/api/src/files/`); пока S3 нет — каталог `MEDIA_DIR` на сервере (`LocalFileStorage`: запись во временный файл и переименование; ключ — `<канал>/<год>/<месяц>/<id вложения>`, без данных клиента). Не больше 25 МиБ (`MEDIA_MAX_BYTES`) и 15 с на попытку. У WhatsApp файл запрашивается у WAHA для этого сообщения (`GET /api/default/chats/{чат}/messages/{id}?downloadMedia=true`), затем скачивается по его адресу — только с адреса самого WAHA (`<WAHA_URL>/api/files/…`), ключ другому хосту не уходит. Файл, которого у канала уже нет, и слишком большой — вложение `failed` с причиной; другой сбой повторяется, последняя попытка тоже отмечает `failed`; без `MEDIA_DIR` — `failed` и задача в «Ошибках». Для контакта не из списка файл не забирается.
- **Исходящие.** `OutgoingMessages.queueReply` (ответ AI — этап 4, ответ менеджера — часть 6): под блокировкой строки диалога, только контакту из списка и только в существующий диалог (система не пишет первой) — сообщение `queued` и задача `message.send` в одной транзакции. Ответ менеджера переводит диалог в `human` и отменяет неотправленные ответы AI; ответ AI в диалог `human` не ставится. `message.send` (`MessageSender`) сначала берёт у канала идентификатор сообщения и сохраняет его в `external_id`: каждая попытка отправляет тот же, а эхо нашей отправки от WAHA (`true_…`) находит его и считается повтором, а не сообщением с телефона. Затем короткая транзакция захвата — строка диалога, потом строка сообщения (тот же порядок, что у `ConversationModes` и сообщения с телефона): дальше идёт только сообщение, всё ещё `queued`; ответ AI в диалоге, который взял менеджер, — `cancelled`; клиент без номеров из списка — `failed`, а канал получает только номера клиента из списка. Ответ идёт как у человека: первая задача (после темпа) отмечает `typing_until` и показывает «прочитано» и «печатает…» (`sendSeen`, `startTyping`), вторая — в момент `typing_until` (пауза по длине ответа, 2–8 с и до 1,5 с случайно) — `stopTyping`, `sendText` с заранее выданным `id` и присутствие `offline`. Перед отправкой захват берёт аренду `sending_until` (60 с): вторая задача того же сообщения в это время ждёт её конца, поэтому пересекающиеся задачи отправляют один раз; в той же транзакции ставится задача-сторож на конец аренды. Сразу перед вызовом канала сообщение перечитывается: если менеджер взял диалог после захвата, ответ AI не уходит. Затем `sent` (и тогда, когда менеджер отменил ответ во время вызова: канал его уже получил). Аренда, оставшаяся после попытки, которая не сообщила исхода (worker убит, база недоступна между отправкой и записью), — `failed` с причиной «an attempt to send it ended without an answer; it is not sent again»: второй раз сообщение вслепую не уходит (повтор с тем же `id` в WAHA проверяется в части 4). Отказ канала навсегда — `failed` и задача сразу в «Ошибках»; другой сбой повторяется, последняя попытка отмечает `failed`. Причина сбоя — фраза о канале, без номера и текста. **Удержание** (часть 5): пока сессия по последней проверке сторожа не работает — или WhatsApp ограничил номер (ошибки 463, 475, `/timelock`, `/capping`), а диалог с новым контактом (не `preexisting` и ни одно наше сообщение до него не дошло), — сообщение не отправляется и не проваливается: остаётся `queued` с `held_at` и без задачи; ответ WAHA 463 или 475 на отправку тоже удерживает сообщение и записывает ограничение. Сторож возвращает удержанные сообщения в очередь, когда канал снова может их принять (спецификация, раздел 11: «после нового QR-кода очередь отправляется»).
- **Темп** (`send-pace.ts`; ответ, который «печатается», считается ушедшим в момент отправки): настройки группы «WhatsApp» (часть 6; `paceOfSettings`, из кеша настроек для каждого сообщения) — по умолчанию не больше 6 исходящих номера в минуту, 20 одному контакту в час, пауза 5–10 с между исходящими одного диалога и «печатает» 2–8 с по длине ответа и до 1,5 с случайно (стартовые значения `SEND_PACE`, вопрос 7 спецификации). Темп читается и занимается под блокировкой канала (`pg_advisory_xact_lock`, `paceLockName`): несколько worker считают сообщения друг друга. Сообщения одного диалога уходят по порядку записи: более позднее ждёт (по 2 с), пока раньше записанное, ещё не начатое и не удержанное, не начнёт «печататься». Сообщение сверх предела не ждёт внутри задачи: в той же транзакции захвата ставится новая задача `message.send` со временем старта, когда предел позволит. Ответ AI, который менеджер забрал, пока клиент видел «печатает…», — задача конца «печати» снимает индикатор (`ChannelGateway.abandon`: `stopTyping` и `offline`). Список номеров в захвате читается через его же транзакцию (`SettingsService.current(ключ, tx)`), а не вторым соединением пула. Время исходящего (`occurred_at`) — момент отправки. Запросы темпа и отмены ответов AI идут по индексам миграции `0014_messages_send_indexes` (`messages (status, occurred_at) WHERE direction = 'out'` и `messages (conversation_id) WHERE status = 'queued'`).
- **Раздел «Каналы»** (только `admin`; `GET /api/channels/whatsapp`, `GET …/qr`, `POST …/start`, `…/restart`, `…/logout`; `WhatsAppSessionAdmin`): состояние сессии WAHA и момент подключения — без номера и имени аккаунта; QR-код (PNG, пока сессия ждёт его; обновляется сам); «Подключить» создаёт сессию или заново записывает её конфигурацию из кода и запускает её; «Перезапустить»; «Отвязать номер» (`logout`, с подтверждением) стирает момент подключения и LID — и тогда, когда WAHA отказал в отвязке (4xx). Каждое действие — после проверки администратора под блокировкой доступа (`underAdminAccessLock`), вызов WAHA — вне транзакции; в журнале — кто и что, без ключей и номера. WAHA не ответил — 424 `CHANNEL_UNAVAILABLE`, не настроен — 409 `CHANNEL_NOT_CONFIGURED`.
- **Сторож** (`channel.watchdog`, `WhatsAppWatchdog`, раз в минуту): спрашивает у WAHA состояние сессии, а когда она работает — ограничения WhatsApp на новые контакты (`GET /api/sessions/default/timelock` и `…/capping`), и записывает увиденное в `channel_watch` (миграция `0016_channel_watch`: состояние и с какого момента, ограничение и время его снятия, последний перезапуск и причина, докуда дошла сверка). WAHA не ответил — состояние `unavailable`, не сбой задачи. Сессию привязанного номера перезапускает (`restart`), если она `STOPPED` или `FAILED`, запускается дольше 3 минут, отправки не прошли подряд `watchdog.sendFailuresBeforeRestart` раз после последней принятой (отказ из-за списка номеров не считается) или событий разрешённых чатов нет дольше `watchdog.silenceMinutes` (0 — никогда); не чаще раза в 10 минут, никогда при ограничении WhatsApp и никогда в ожидании QR-кода (это работа для человека с телефоном). Сессия в ожидании QR-кода при известном моменте подключения — номер отвязан: момент подключения и LID стираются. Пока сессия работает, сторож возвращает удержанные сообщения (новым контактам — только без ограничения) и ставит сверку: сразу после восстановления и раз в `watchdog.reconcileMinutes`. В журнале — состояния, причины и счёты, без номеров.
- **Сверка** (`channel.reconcile`, `WhatsAppReconciler`): читает последние сообщения только чатов номеров из списка — `<номер>@c.us` и `<LID>@lid`, если WAHA дал номеру LID (`GET /api/default/chats/{чат}/messages`, до 100, по времени, без файлов), за окно от конца прошлой сверки минус 10 минут (первая — час назад), не раньше первого подключения номера и не дальше суток. Сообщение, которого нет в базе (сравнение по `external_id` без блокировок), становится событием `message.any` с `source_id` `reconcile:<id>` (только читаемые поля, без `_data`) и задачей `webhook.process` в одной транзакции — дальше оно читается как любое: снова список, история до подключения не добавляется, «позднее» получает пометку для менеджера, файл забирается. Сверка только добавляет: правки и удаления во время разрыва не восстанавливаются. Сбой одного номера не мешает остальным; задача проваливается в конце и повторяется, окно не сдвигается.
- **Оповещения** (`GET /api/alerts`, любой вошедший менеджер; `ChannelAlerts`): из `channel_watch`, без вызова WAHA и без данных аккаунта — WAHA не отвечает, сессия не работает (остановлена, сбой, запускается дольше 3 минут), номер не привязан, ограничение WhatsApp со временем снятия, перезапуск сторожем за последние 15 минут с причиной, сторож не проверял дольше 3 минут; плюс число удержанных сообщений. Админка показывает их над каждой страницей и перечитывает, когда живые обновления говорят, что они изменились, и раз в 5 минут (раздел «Админка»).
- **Раздел «Диалоги»** (часть 6; любой вошедший менеджер, `apps/api/src/conversations/conversations.controller.ts`, `ConversationsReader`; контракты — `packages/contracts/src/conversations.ts`): только то, что хранится, то есть диалоги номеров из списка; WAHA не спрашивается. `GET /api/conversations?filter=open|mine|attention|closed&before=` — новые первыми по последнему сообщению, по 50, без `OFFSET` (индексы миграции `0017_conversation_lists`: по статусу, по ответственному, ждущие менеджера): клиент (имя, номер), режим, статус, ответственный, непрочитанное, пометка `attention`, последнее сообщение (до 120 символов) и `listed` — в списке ли номер сейчас (номер, убранный из списка, оставляет свой диалог, но ответить ему нельзя). `GET /api/conversations/:id`, `GET /api/conversations/:id/messages?before=` — новые первыми, по 50: текст, прежние версии, «изменено», «удалено клиентом», статус и причина сбоя, удержание (`heldAt`), реакция, файлы. `POST /api/conversations/:id/messages` `{ text }` (до 4 096 символов) — ответ менеджера: через `OutgoingMessages` и очередь `message.send` с её темпом, арендой и проверкой списка; диалог переходит к менеджеру (назначается он, если никто не назначен), неотправленные ответы AI отменяются; номер не из списка — 409 `CONVERSATION_NOT_LISTED`, WhatsApp не настроен — 409 `CONVERSATION_CHANNEL_NOT_CONFIGURED`. `POST /api/conversations/:id/takeover`, `…/return-to-ai`, `…/close`, `…/read` — ответ: диалог как есть после действия; нет диалога — 404. Файлы — `GET /api/attachments/:id` (только сохранённый файл): картинки JPEG, PNG, WebP, GIF — на месте (`inline`), известные виды (аудио, видео, PDF) — своим типом и только скачиванием, остальное — `application/octet-stream` скачиванием; всегда `X-Content-Type-Options: nosniff` и `Content-Security-Policy: default-src 'none'; sandbox`; тип — из списков, а не из события канала как есть. Web читает файлы из того же `MEDIA_DIR`.
- **Живые обновления** (часть 6): база сама объявляет каждое изменение того, что показывают «Диалоги» и оповещения, — триггеры миграции `0018_change_notifications` на `conversations`, `messages`, `attachments`, `channel_watch` шлют `pg_notify('amin_changes', …)` при фиксации транзакции, какой бы процесс её ни сделал; в объявлении — только вид и UUID (`conversation.updated`, `message.created`, `message.updated`, `message.status`, `channel.status`), без номеров и текста. Web слушает их своим отдельным соединением (`ChangeListener`, `apps/api/src/realtime/`; соединение потеряно — снова через 1 с, потом реже, до 30 с, после восстановления всем вкладкам `resync`) и передаёт по WebSocket `/api/events` (`RealtimeServer`, библиотека `ws`): соединение принимается только со страницы своего сайта (`Origin`, как у `SameOriginGuard`, с учётом заголовков доверенного прокси) и с cookie действующей сессии менеджера, которому не нужно сменить пароль; не больше 10 вкладок одного менеджера. Раз в 30 с каждое соединение пингуется и его сессия перечитывается: сессия кончилась — закрытие с кодом 4401. Клиент ничего не присылает (сообщение закрывает соединение). Работает с любым числом процессов web.
- Переменные (`.env.example`): `WAHA_URL` и `WAHA_API_KEY` — вместе или ни одной (адрес — только схема, хост и порт); `WAHA_WEBHOOK_URL` — куда WAHA шлёт webhook (по умолчанию `http://web:3000/api/webhooks/whatsapp`, мимо Caddy); `WAHA_WEBHOOK_HMAC_KEY` — не меньше 32 символов без пробелов (`openssl rand -hex 32`); `MEDIA_DIR` — абсолютный путь. На сервере их задаёт `deploy/compose.yaml` (раздел «Сервер и деплой»).

## Админка

- `apps/admin` — одностраничное приложение на React 19 и Mantine 9. Все тексты интерфейса — в `apps/admin/src/i18n/ru.ts`; второй язык добавляется вторым файлом с теми же ключами. Клиент API (`src/api/client.ts`) ходит на `/api` того же сайта с cookie сессии и любую неудачу превращает в `ApiRequestError` с `code` — в том числе ответ не в формате API (страница прокси, обрыв связи), поэтому страницы обрабатывают один тип ошибки. Ответ 401 на любой запрос — сессия кончилась: админка забывает менеджера и показывает форму входа, а после входа возвращает на ту же страницу. Ответ 403 `PASSWORD_CHANGE_REQUIRED` или `FORBIDDEN` заставляет заново спросить сервер о менеджере (и перейти к смене пароля или показать «Нет доступа»); разделы только для администратора скрыты из меню остальных и открываются им страницей «Нет доступа». Выход считается выполненным, только когда сервер его подтвердил: при сбое сеанс остаётся открытым, и админка говорит об этом.
- Разделы («Диалоги», «Поиск туров», «Менеджеры», «Поставщики», «Настройки», «Каналы», «Ошибки») загружаются отдельными файлами при первом открытии (`lazySection` в `apps/admin/src/app.tsx`; пока файл идёт — индикатор загрузки): вход и главная страница их не ждут, а новый раздел не утяжеляет основной файл. Раздел, который не открылся, не гасит админку (`SectionBoundary` в `apps/admin/src/layout/section-boundary.tsx`): меню остаётся, а на месте раздела — «Админка обновилась — обновите страницу.» с кнопкой «Обновить страницу», если его файла уже нет (вкладка, открытая до выкладки, просит файлы прежней сборки), или короткое сообщение при любой другой ошибке; другой пункт меню открывается заново. Основной файл сборки — около 390 КБ, сборка предупреждает о файле больше 1024 КБ.
- Над каждой страницей — оповещения каналов (`apps/admin/src/alerts/channel-alerts.tsx`, `GET /api/alerts` по живым обновлениям и раз в 5 минут): WhatsApp не работает — отвечайте с телефона, номер не привязан, ограничение WhatsApp с временем снятия, перезапуск сторожем, число исходящих, ждущих канала; администратору — ссылка на «Каналы». Пока всё в порядке или оповещения не прочитались — ничего; менеджеру, который должен сменить пароль, оповещения не запрашиваются.
- Раздел «Диалоги» (`apps/admin/src/pages/conversations-page.tsx`, `conversation-page.tsx`, `apps/admin/src/conversations/`) — у всех менеджеров: списки «Открытые», «Мои», «Ждут менеджера», «Закрытые» с непрочитанным, режимом, ответственным и пометками; диалог — сообщения сверху вниз с подгрузкой ранних, пометки «изменено» (прежние версии раскрываются), «удалено клиентом», реакция, файлы (картинки на месте, голосовые — проигрыватель, остальное — ссылка), статусы исходящих, «ждёт канала» и причина сбоя; «Взять себе», «Вернуть AI», «Закрыть диалог»; ответ менеджера. Открытый диалог отмечается прочитанным. Номер не из списка — поле ответа выключено.
- Живые обновления (`apps/admin/src/realtime/`): одна WebSocket на вкладку (`/api/events`) у вошедшего менеджера; событие заставляет перечитать то, что оно называет, через API; после разрыва — переподключение (1 с, дальше реже, до 30 с) и перечитывание всего; сервер закрыл соединение навсегда (сессия кончилась) — админка заново спрашивает, кто вошёл. Пока связи нет, в шапке — «Нет связи: обновления придут, когда она вернётся». Уведомления браузера (кнопка «Включить уведомления» в «Диалогах») — о новом сообщении клиента и о новом оповещении канала, только пока вкладка в фоне, без имени и текста клиента.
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
- Образ приложения (`Dockerfile`) один на все роли: `node dist/main.js` (web, по умолчанию), `node dist/worker.js`, `node dist/migrate.js`, `node dist/create-admin.js`, `node dist/supplier-probe.js` (проверка поставщика, раздел «Поставщики»). Внутри только рабочие зависимости; код принадлежит root, процесс работает от `node` и изменить его не может; `NODE_ENV=production`, `HOST=0.0.0.0`, `ADMIN_DIST_DIR=/app/admin`, `UV_THREADPOOL_SIZE=8`. Пул соединений с базой ждёт ответа на запрос не дольше 20 с и проверяет соединения TCP keep-alive.
- **Первичная настройка** (один раз): скопировать `deploy/setup-server.sh` на сервер и запустить от root с доменом админки (`bash setup-server.sh admin.example.com`). Скрипт ставит Docker и Compose (пакеты Ubuntu; `live-restore` — обновление Docker не останавливает контейнеры), включает автоматические обновления безопасности с перезагрузкой при необходимости в 22:30 UTC (04:30 по Бишкеку) и межсетевой экран (SSH, 80, 443), добавляет swap, создаёт пользователя `deploy` (группа `docker` — то же, что root) и `/opt/amin/.env` со случайным паролем базы, отключает вход по паролю, если у root уже есть SSH-ключ (иначе громко предупреждает). В конце печатает, что внести в GitHub — окружение `production` (Settings → Environments; развёртывание только из `main`): переменную `DEPLOY_HOST`, секреты `DEPLOY_KNOWN_HOSTS` и `DEPLOY_SSH_KEY` (ключ печатается один раз и удаляется с сервера; если вывод потерян до конца, повторный запуск напечатает его снова; если ключ потерян уже после печати — `rm /home/deploy/.ssh/authorized_keys` и запустить скрипт снова, он выдаст новый) — и запись DNS: **только A, без AAAA** (сеть Docker — IPv4: по IPv6 все клиенты были бы для приложения одним адресом, и один мог бы заблокировать вход всем).
- **Выкладка**: каждый push запускает CI — `pnpm check` и `scripts/e2e-smoke.sh` (PostgreSQL в сервис-контейнере, Chrome раннера), сборка обоих образов и запуск образа приложения (миграции, готовность, страница админки). После успешного CI на `main` workflow «Deploy» в задаче `publish` всегда собирает образы этого коммита и публикует их в GitHub Container Registry (`ghcr.io/kubatbek-a/amintravel:<коммит>`, `ghcr.io/kubatbek-a/amintravel-caddy:2.11.7-ratelimit-0.1.0`); задача `deploy` (окружение `production`, токен только на чтение пакетов) выполняется, только если этот коммит всё ещё последний в `main` (иначе в журнале запуска — замечание «not deployed», поэтому повторный запуск старой выкладки не вернёт старую версию). Она сначала проверяет блокировку выкладки на сервере и, если там ещё идёт выкладка, завершается с ошибкой, ничего не загрузив (код 75 получает запущенный вручную `./deploy.sh`); иначе кладёт `compose.yaml`, `caddy/Caddyfile` и `deploy.sh` в `/opt/amin/incoming/` и запускает их `deploy.sh` с обоими образами по хешу (`<имя>:<тег>@sha256:…`): на сервер попадают ровно собранные этой задачей образы, даже если тег в реестре потом перезаписан из другой ветки; на сервере образ получает свой обычный тег, и `.env`, очистка и ручной откат работают с тегами. Вход в реестр — во временную папку настроек Docker, которая удаляется при любом исходе. Пока `DEPLOY_HOST` не задан, «Deploy» только публикует образы. Первая выкладка после настройки сервера, когда в `main` нечего пушить: Actions → Deploy → последний запуск → Re-run all jobs (выкладывает, если его коммит всё ещё последний в `main`). Выкладку, прерванную ночной перезагрузкой (22:30 UTC), — так же перезапустить. Если сервер получает от реестра `denied`: на GitHub в настройках пакета (Package settings → Manage Actions access) добавить репозиторий с правом Read.
- **`deploy.sh`**: одна выкладка за раз (вторая получает код 75); обрыв SSH её не прерывает (журнал — `/opt/amin/deploy.log`); принимает новые файлы, сохранив прежние в `previous/`; проверяет Caddyfile; скачивает недостающие образы (заданный по хешу — именно по хешу); сохраняет копию базы в `backups/` (7 последних, `pg_dump --format=custom`; отказ, если на диске нет места на две); применяет миграции; запускает новые web и worker рядом с работающими в тех же условиях, что и стек (файловая система только для чтения, без привилегий Linux, с `AMIN_RELEASE_CHECK=1`), и ждёт, пока оба станут здоровыми — сломанный релиз отклоняется на этом шаге (остановившийся — сразу), его файлы возвращаются прежними, работающий релиз не затронут; переключает web и worker и, если они не стали здоровыми, возвращает прежний образ и файлы; записывает образы и хеш Caddyfile в `.env` (ручной `docker compose up` не пересоздаёт Caddy зря); пересоздаёт Caddy, если изменились его образ или Caddyfile. Пробный worker с `AMIN_RELEASE_CHECK=1` запускает очередь и регистрирует свой экземпляр (`amin-worker-release-check`), но задач не берёт, расписаний не пишет и задач по ним не создаёт (строка журнала `release check: no jobs taken and no schedules written`): работу во время проверки делает работающий релиз. Ручной откат (`deploy.sh` с образом релиза до части 2 этапа 2): его пробный worker о флаге не знает и во время проверки работает как обычный — берёт задачи и пишет свои расписания. Сервис `db` выкладка не пересоздаёт: его изменения применяются вручную (`docker compose up -d db` в окно обслуживания). WhatsApp: когда в `.env` заданы `WAHA_API_KEY`, `WAHA_WEBHOOK_HMAC_KEY` и `WAHA_DB_PASSWORD` (все три или ни одного, иначе отказ), выкладка создаёт или обновляет роль `waha` (пароль — через стандартный ввод `psql`), передаёт пробным web и worker переменные WAHA и `MEDIA_DIR` и после переключения запускает `waha` (`COMPOSE_PROFILES=whatsapp`; пересоздаётся только при изменении образа или конфигурации — привязанный номер остаётся, сессия в PostgreSQL запускается сама); если `waha` не запустился, новый релиз остаётся, код выхода 4.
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
| 4 | Проверка WAHA на личном номере | Привязка личного номера владельца по QR; список из 1–3 тестовых номеров; прогон: формы событий GOWS, `source`, LID, правки, удаления, голосовое и фото, повтор с тем же `id`, push-уведомления на телефоне, память, соединения с базой, `/capping` и `/timelock`; проверка, что события других чатов отброшены (счётчики растут, в базе, очереди и журналах — ничего), что хранит сам WAHA и что пишет его журнал. Обезличенные образцы — только из разрешённых чатов. Исправление расхождений адаптера, решение GOWS или NOWEB | `04-waha-live-check.md`; ждёт телефона владельца и списка номеров |
| 5 | Сторож и сверка | `channel.watchdog`, `channel.reconcile` (только разрешённые чаты), реакция на 463/475 и ограничения из API, оповещения администраторам в админке, отправка очереди после восстановления, сообщения старше срока — без ответа и с пометкой для менеджера | `05-whatsapp-watchdog.md` |
| 6 | Админка: диалоги | WebSocket и `LISTEN/NOTIFY`; раздел «Диалоги» (список с непрочитанным, переписка с подгрузкой, ответ менеджера, взять / вернуть AI / закрыть, пометки «изменено» и «удалено клиентом», вложения, статусы); настройки групп «WhatsApp» (темп, пределы) и «Сторож и сверка»; сбои доставки во вкладке «Ошибки»; оповещения в браузере | `06-admin-conversations.md` |
| 7 | Сквозная проверка на сервере | Личный номер и список на сервере, сценарии спецификации (раздел 14, «Каналы» и «Режимы диалога»), замер памяти и времени приёма, проверка отброшенного на настоящем потоке личных сообщений | `07-end-to-end.md` |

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
  - Тесты `waitForPaceWaiter` (глобальный ключ темпа) и `resync` (обрыв всех `amin-web-listen` тестовой базы) задевают параллельные файлы; при нестабильности запускать эти файлы с `--no-file-parallelism` (m9).
  - **Решение владельца 2026-10-11 о хранении WAHA:** хранение WAHA оставлено как есть (без срока и без удаления при «Отвязать»); вернуться перед этапом 6.
- **Из подготовки плана части 6 (без готовой замены в плане).**
  - Порядок сообщений диалога: более позднее ждёт раньше записанное, пока то не начнёт «печататься», если оно записано не раньше 2 часов назад (`ORDER_WINDOW_MS`): сообщение, чья задача потерялась, держит остальные не дольше. Удержанные (`held_at`) не держат: они возвращаются сторожем вместе.
  - Сессия вкладки перечитывается раз в 30 с: после выхода или отключения менеджера его открытая вкладка до 30 с получает события (только виды и UUID; данные — через API, который уже отвечает 401).
  - Отклонённое подключение WebSocket (401, 403, 429) браузер видит как обрыв (1006) и подключается снова — 1 с, затем реже, до 30 с (с небольшим случайным добавком, чтобы вкладки не подключались разом); после трёх отказов подряд админка спрашивает, кто вошёл (`onRetrying`), и узнаёт о конце сессии по 401.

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
8. WAHA хранит у себя новые сообщения и список чатов личного номера (`messages: true`, `chats: true`); контакты не хранятся.

**Открытое решение владельца, обязательное до сканирования QR в части 4 (итоговая проверка, I-1).** По вопросу 8 WAHA без срока хранит в базе роли `waha` на сервере все новые сообщения всех чатов личного номера (не только разрешённых) и список чатов; «Отвязать» эти данные не удаляет; данные лежат в том же томе `db`, но вне резервных копий `amin`. Это отступление от требования «WAHA хранит минимум», и согласия владельца на него пока нет. Часть 4 до привязки: проверить `chats: false` (ответят ли `lids/pn`, `chats/{id}/messages`, `messages/{id}?downloadMedia`); оставить `chats: true` только с записанной причиной; удалять данные WAHA при «Отвязать» (`DELETE /api/sessions/default` после `logout`); задать срок хранения либо владелец явно принимает его отсутствие. Привязка номера без этого решения не выполняется.

**Решение владельца 2026-10-11 о хранении WAHA:** хранение WAHA оставлено как есть (без срока и без удаления при «Отвязать»); вернуться перед этапом 6.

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
```

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `pnpm test`

Expected: PASS. `Test Files  168 passed (168)` и `Tests  2236 passed (2236)`.

- [ ] **Step 5: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Test Files  168 passed (168)` и `Tests  2236 passed (2236)`.

- [ ] **Step 6: Сборка и проверка в браузере**

Run: `pnpm build && bash scripts/e2e-smoke.sh`

Expected: код выхода 0; строки `migrate: "applied":19`, `admin served: 1`, `page: 200 text/html; charset=utf-8`, `api 404: 404 application/json; charset=utf-8`, `e2e exit: 0 3 passed`, `web exit: 0`, `error lines: 0`.

- [ ] **Step 7: Коммит**

```bash
git add apps/admin/src README.md docs/superpowers/plans/2026-10-09-stage-3/README.md
git commit -m "fix(admin): a refused value's message goes once the field changes; WAHA that does not answer is asked less often; docs: the conversations section, live updates, carry-overs of part 6" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Run: `git status --short`

Expected: пустой вывод.
