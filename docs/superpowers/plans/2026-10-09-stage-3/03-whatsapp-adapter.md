# Этап 3, часть 3. Адаптер WhatsApp (WAHA) — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** WhatsApp подключается через WAHA — так, чтобы личный номер владельца можно было привязать в части 4, не открыв ни одного чужого чата. Сначала закрываются обязательные переносы части 2: `message.send` отправляет сообщение один раз, что бы ни шло одновременно (аренда `sending_until`, задача-сторож, повторная проверка перед вызовом канала), сообщение с неизвестным исходом не уходит повторно вслепую и не остаётся `queued` навсегда, номер, убранный из списка, перестаёт получать что-либо сразу, а канал получает только номера клиента из списка. Затем — сам адаптер: клиент API WAHA 2026.9.2 (ключ в заголовке, ошибки без адресов и номеров), разбор событий по OpenAPI (сообщение, статус, правка, удаление, реакция, состояние сессии), допуск чата по LID разрешённого номера, LID и `preexisting` только для номеров из списка (задача `whatsapp.contacts`), история до подключения не добавляется, отправка в порядке «прочитано → печатает → пауза → stop → ответ → offline», медиа — по запросу только для разрешённого сообщения. Раздел админки «Каналы» (только `admin`): состояние, QR-код, подключить, перезапустить, отвязать. В Compose — сервис `waha` (GOWS, образ по хешу, без портов, роль PostgreSQL, медиа не скачиваются сами), переменные в Compose и `deploy.sh`, том файлов; `/api/webhooks/*` закрыт в Caddy от интернета.

**Architecture:** Хранение — миграция `0015_whatsapp_channel`: `messages.typing_until`, `messages.sending_until` (аренда отправки), `messages.reaction`, `messages.reacted_at`; таблицы `whatsapp_contacts` (номер из списка → LID, `preexisting`) и `whatsapp_session` (момент первого подключения). Настройки: `SettingsService.current` (значение из базы на каждый вызов, ошибка вместо старого значения) и `invalidate`; `ContactAllowList` читает список через `current` и даёт `listedNumbers`. Отправка: `MessageSender` (две фазы через `startAfter`, аренда, сторож), `ChannelGateway.prepare`, `OutgoingMessage.numbers`, `typingTime` и учёт «печатаемого» в темпе (`send-pace.ts`). WhatsApp (`apps/api/src/channels/whatsapp/`): `WahaClient` (HTTP), `wahaSessionConfig` (конфигурация сессии в коде), `WahaEventReader` (события → `ChannelUpdate`), `WhatsAppContacts` (таблицы WhatsApp), `LidDirectory` (LID для приёма, кеш 30 с), `WahaGateway` (шлюз worker), `WhatsAppContactsSync` (задача `whatsapp.contacts`), `WhatsAppSessionAdmin` и `ChannelsController` (`/api/channels/whatsapp`). Конвейер части 2 расширяется: `interpret` асинхронный, обновления `reaction` и `connected`, `ChannelGateway.connected`. Админка — раздел «Каналы» (`apps/admin/src/pages/channels-page.tsx`), контракты — `packages/contracts/src/channels.ts`. Выкладка — `deploy/compose.yaml` (сервис `waha` в профиле `whatsapp`, `x-channel-env`, том `media`), `deploy/deploy.sh` (роль `waha`, переменные пробного запуска, запуск `waha`), `deploy/caddy/Caddyfile` (404 на `/api/webhooks`), `Dockerfile` (каталог тома), `compose.dev.yaml` (WAHA для разработки).

**Tech Stack:** то же, что в этапах 1 и 2 (Node.js 24, TypeScript 6, NestJS 12 на Fastify 5, zod 4, Drizzle 0.45 и PostgreSQL 18, pg-boss 12, Vitest 5, React 19, Mantine 9, TanStack Query 5). Новых зависимостей нет: HTTP к WAHA — встроенный `fetch`, поток файла — `node:stream`. Шлюз — WAHA 2026.9.2, движок GOWS.

**Spec:** `docs/superpowers/specs/2026-10-05-travel-platform-design.md` — разделы 8 «Каналы» (WAHA: QR в разделе «Каналы», `preexisting` при первом подключении, внутренняя сеть и HMAC, `message.any` с `fromMe`/`source`, порядок на каждый ответ — `sendSeen`, `startTyping`, минимальное время «печати» по длине, `stopTyping`, `sendText`, `offline`; LID; медиа сразу; сообщения старше первого подключения не добавляются; образ закреплён), 9 («Каналы» — администратор), 10–12. Общий план этапа: `docs/superpowers/plans/2026-10-09-stage-3/README.md` — решения владельца 1–4, разделы 2 (личный номер: хранилище и медиа WAHA, журнал WAHA, `preexisting` только для разрешённых, `me`), 3 (сеть, конфигурация, ключ, сессия, хранение сессии, приём, разбор, исходящие, темп), 4 (часть 3, «Переносы из части 1» и «Переносы из части 2» — пункты «Часть 3» и «ОБЯЗАТЕЛЬНО до подключения отправки через WAHA»), 5, 7, 8. Факты о WAHA — `docs/discovery/07-channels-refresh.md` (разделы 3–4) и OpenAPI 2026.9.2 работающего экземпляра (`/-json`, снят при проверке запуском 2026-10-08: схемы `WAHAWebhookMessageAny`, `…Ack`, `…Edited`, `…Revoked`, `…Reaction`, `…SessionStatus`, `WAMessage`, `SessionConfig`, `WebhookConfig`, `GowsStorageConfig`, `MessageTextRequest`, `SendSeenRequest`, `ChatRequest`, `WAHASessionPresence`, `LidToPhoneNumber`, `NewMessageIDResponse`, `Base64File`, `SessionInfo`) и документация waha.devlike.pro (Receive messages — `WAHA_EVENTS_DOWNLOAD_MEDIA`, `media.url` и `WAHA_BASE_URL`; Configuration — переменные окружения, ограничения истории GOWS).

**Откуда взят код плана.** Код набран в копии `main` 77e1aef задача за задачей; SQL миграции `0015` — вывод drizzle-kit 0.31.11. Затем план применён буквально к чистой копии `main` 77e1aef задача за задачей (`apply-step.mjs`: файлы — ровно как в блоках кода плана, команды — как написаны): строки `Tests`, `Test Files` и описания падений ниже — из этого прогона, кроме правок по ревью плана (неизвестный исход отправки → `failed`, сторож без отправки, защита от истории «закрыта по умолчанию», хранилище WAHA без адресной книги, одно сообщение истории на чат, `@lid` для `preexisting`, обязательный `timestamp`, мелкие правки): они внесены после прогона, их числа тестов (на 9 больше: Task 3 — 3, Task 5 — 1, Task 6 — 1, Task 7 — 3, Task 8 — 1) посчитаны, а не сняты, и ждут повторного прогона; после каждой задачи `pnpm check` завершался с кодом 0, после задачи 10 — `pnpm build` и `bash scripts/e2e-smoke.sh` без замечаний. До части — `Tests  1841 passed (1841)` и `Test Files  132 passed (132)`, последняя миграция `0014_messages_send_indexes`; шаг 1 задачи 1 проверяет, что заменяемые целиком файлы — те же. Если результат команды отличается от указанного — это расхождение плана с реальностью: остановитесь и сообщите. Для шагов «тесты падают» главное — какие тесты падают и почему. Ни один шаг не обращается к настоящему WAHA или WhatsApp: тесты используют поддельный WAHA на 127.0.0.1 (`apps/api/test/support/fake-waha-server.ts`) и формы событий из OpenAPI (`apps/api/test/support/waha-events.ts`); номер не привязывается (часть 4).

**Решения части 3** (общий план задаёт направление; подробности выбраны здесь, легко поменять):

| Что | Значение | Где |
| --- | --- | --- |
| Разбиение | десять задач: миграция; список номеров без запаздывания; `message.send` один раз; клиент и конфигурация WAHA; события WAHA; приём по LID, реакции, состояние сессии; шлюз WAHA и `whatsapp.contacts`; API «Каналы»; раздел админки; Compose, Caddy, `deploy.sh`, README | — |
| Образ WAHA | `devlikeapro/waha:gows-2026.9.2@sha256:1ae3c6a994ee97e5039bf41103193d7bf9175f1a31db73ba89bdeed6277901bc` (Docker Hub, тег опубликован 02.10.2026, платформа amd64, образ `sha256:b4a6d545…`). Почему 2026.9.2: последний выпуск на 2026-10-10 (Docker Hub: `gows` указывает на него же), тот самый, что проверен запуском и чей OpenAPI лёг в основу разбора. Почему GOWS: решение этапа (без браузера, LID, хранилище для сверки). Почему amd64: образ приложения собирается на `ubuntu-24.04` без `platforms` и работает на сервере — значит, сервер x86_64; владелец подтверждает `uname -m` (часть 4). Для Mac разработчика — `gows-arm-2026.9.2@sha256:071e2ca0…` в `compose.dev.yaml`. Обновление — вручную, сначала на тестовом номере | `deploy/compose.yaml`, `compose.dev.yaml` |
| I1: две задачи `message.send` одновременно | аренда `messages.sending_until` (60 с — не меньше срока попытки и `expireInSeconds`), берётся в транзакции захвата под блокировкой строк; захват при действующей аренде откладывает задачу до её конца (`startAfter`); снимается при `sent`, `failed` или неудаче канала. Тесты двух и пяти одновременных `send()` — один вызов канала. Статус `sending` не вводится: CHECK статусов менять не нужно, и `cancelQueuedAiReplies` продолжает видеть сообщение `queued` | `message-sender.ts`, `0015` |
| Сбой между отправкой и записью `sent`; сбой записи на последней попытке | аренда, оставшаяся после попытки (worker убит, база недоступна), означает «исход неизвестен»: следующий захват — повтор или **сторож** (задача `message.send` с пометкой `guard` на конец аренды, ставится в той же транзакции захвата; сторож никогда не отправляет, только отмечает) — отмечает сообщение `failed` с причиной `an attempt to send it ended without an answer; it is not sent again` и не отправляет его второй раз. Так сообщение никогда не остаётся `queued` навсегда и не уходит дважды вслепую. Отправит ли WAHA дубль при повторе с тем же `id` — проверка части 4; если не отправит, сторож может пересылать (вопрос владельцу 1) | `message-sender.ts` |
| Передача диалога после захвата | сразу перед вызовом канала сообщение перечитывается без блокировок: ответ AI, отменённый взятием диалога после захвата, не уходит (окно — миллисекунды, а не 10 с). Отмена во время самого вызова — по-прежнему `sent` (канал его уже получил) | `message-sender.ts` |
| M1: номер, убранный из списка | `SettingsService.current(key)` — чтение из базы на каждый вызов, ошибка базы — ошибка (закрыто по умолчанию, задача повторится); `ContactAllowList` (worker и слой данных) читает список так. Приём webhook (web, без запроса к базе на отброшенное) — кеш, который `SettingsAdmin` сбрасывает после изменения (`invalidate`; чтение, начатое до изменения, своё значение не возвращает). Нескольких экземпляров web пока нет; с ними — `LISTEN/NOTIFY` части 6 | `settings.service.ts`, `contact-allow-list.ts`, `settings-admin.service.ts` |
| M4: только номера из списка | `OutgoingMessage.numbers` вместо `identities`: захват передаёт каналу только номера клиента, которые есть в списке (`ContactAllowList.listedNumbers`); шлюз отправляет на первый | `channel-gateway.ts`, `message-sender.ts` |
| Порядок ответа | первая задача (после темпа) ставит `typing_until` = сейчас + `typingTime` (2 с + 40 мс на символ, не больше 8 с, плюс до 1,5 с случайно; `SEND_PACE.typing`), ставит задачу отправки на этот момент и вызывает `prepare` (`sendSeen`, `startTyping`; сбой — строка журнала, отправка идёт дальше); вторая — `send`: `stopTyping` (сбой не мешает), `sendText` с `id`, `presence: offline` (сбой не мешает). Пауза меньше 1 с — без отдельной задачи. Сообщение, которое «печатается», темп считает ушедшим в момент `typing_until` — два ответа подряд не уйдут вместе. Worker не спит | `message-sender.ts`, `send-pace.ts`, `waha-gateway.ts` |
| Ошибки отправки | HTTP 4xx (кроме 408 и 429) на `sendText` — отказ навсегда (`failed`, «Ошибки» сразу); 429 — повтор; нет ответа, истекло время, 5xx и 408 — исход неизвестен: `failed` с причиной «не отправляется повторно» (`ChannelSendError.outcomeUnknown`, вопрос владельцу 1), без повтора. 463/475 и `/capping`/`/timelock` — часть 5 | `waha-gateway.ts` |
| Клиент WAHA | `fetch` с `X-Api-Key` в заголовке; части пути кодируются по одной (идентификатор чата не выходит из своего места); ответы проверяются схемами по документированным полям; ошибка — `WahaCallError`: операция и HTTP-статус или имя ошибки, без адреса, тела, ключа и текста WAHA. Файлы — только с адреса самого WAHA (`<WAHA_URL>/api/files/…`): ключ другому хосту не уходит | `waha-client.ts` |
| Ключ WAHA | один ключ `WAHA_API_KEY` у WAHA и у приложения: создать сессию может только ключ администратора WAHA, а ключ с областями (`POST /api/keys`, `session: default`) создаётся, когда сессия уже есть. Опасные маршруты (`/api/server/environment`, `heapsnapshot`) доступны только из внутренней сети. Ключ с наименьшими правами — шаг части 4 (вопрос владельцу 5) | `deploy/compose.yaml` |
| Конфигурация сессии | в коде (`wahaSessionConfig`), записывается при каждом «Подключить»: `client` `Chrome (Amin)`, `ignore` статусов, групп, каналов и рассылок, `gows.storage` — сообщения, чаты, контакты (без групп и меток), один webhook (`WAHA_WEBHOOK_URL`, события подписки, HMAC, `exponential` 2 с × 5), без `metadata` (она повторялась бы в каждом webhook). Имя устройства — вопрос владельцу 2 | `waha-session-config.ts` |
| Конфигурация контейнера WAHA | `WAHA_EVENTS_DOWNLOAD_MEDIA=false` (медиа чужих чатов не скачиваются; файл разрешённого сообщения — по запросу `GET /api/default/chats/{чат}/messages/{id}?downloadMedia=true`), `WAHA_BASE_URL=http://waha:3000`, файлы живут 180 с в `tmpfs`, история GOWS — 30 дней и 1 сообщение на чат (`preexisting` нужна история разрешённого чата; глубже — личная переписка, вопрос владельцу 3), `WAHA_PRINT_QR=False`, `WAHA_PRESENCE_AUTO_ONLINE=False`, `WAHA_LOG_LEVEL=warn` в JSON, без панели и Swagger, `WHATSAPP_RESTART_ALL_SESSIONS=True` и `WAHA_RESTART_ALL_SESSIONS=True` (какое имя читает 2026.9.2 — проверяется в части 4), `mem_limit: 1g` до замера части 4 | `deploy/compose.yaml` |
| Хранение сессии | PostgreSQL: роль `waha` (`LOGIN CREATEDB NOSUPERUSER CONNECTION LIMIT 40`), её создаёт и обновляет `deploy.sh` (пароль через стандартный ввод `psql`); базы сессии создаёт WAHA, в копии `deploy.sh` (`pg_dump -d amin`) они не входят. Если WAHA упрётся в предел — том `/app/.sessions` (часть 4) | `deploy/deploy.sh` |
| Запуск WAHA | сервис в профиле `whatsapp`: `deploy.sh` включает его, только когда в `.env` есть `WAHA_API_KEY`, `WAHA_WEBHOOK_HMAC_KEY` и `WAHA_DB_PASSWORD` (все три или отказ выкладки), после переключения web и worker; пересоздаётся только при изменении. Не запустился — новый релиз остаётся, код выхода 4. До ключей на сервере всё работает как раньше, `WAHA_URL` пуст | `deploy/compose.yaml`, `deploy/deploy.sh` |
| Webhook из интернета | Caddy отвечает 404 в формате API на `/api/webhooks` и `/api/webhooks/*`; WAHA шлёт на `http://web:3000` по внутренней сети. Кроме того, приём отбрасывает подписанную доставку старше 7 суток (`stale`) — защита от повтора записанной доставки, когда строка `channel_events` уже удалена очисткой | `Caddyfile`, `waha-intake.ts` |
| LID | `whatsapp.contacts` (worker): для каждого номера из списка — `GET /api/default/lids/pn/{номер}@c.us`, номера вне списка удаляются; раз в 10 минут, при `session.status` = `WORKING` и при изменении списка (задача `exclusive` с одним ключом). Приём (web) — `LidDirectory`: карта LID → номер из `whatsapp_contacts`, перечитывается не чаще раза в 30 с на все события, затем номер сверяется со списком. Неизвестный LID — отброшен | `whatsapp-contacts-sync.ts`, `lid-directory.ts` |
| `preexisting` | только для номеров из списка (список чатов аккаунта не запрашивается): когда известен момент первого подключения (`whatsapp_session`), один раз — есть ли в чате сообщение не позже этого момента (`GET …/chats/{номер}@c.us/messages?limit=1&filter.timestamp.lte=…`, а при известном LID и `{lid}@lid`: GOWS может хранить чат под LID; сообщение не читается). Пока не проверено — диалог как с новым контактом (`ai`; вопрос владельцу 4) | `whatsapp-contacts-sync.ts`, `waha-events.ts` |
| История до подключения | сообщение (`message.any`) старше момента первого подключения не добавляется (спецификация, раздел 8), сравнение по целым секундам; пока момент неизвестен, не добавляется ничего: задача повторяется (`WhatsAppNotConnectedYetError`). Момент записывает `session.status` `WORKING` или, если его потеряли, первый запуск `whatsapp.contacts` при работающей сессии | `waha-events.ts`, `whatsapp-contacts-sync.ts` |
| Разбор событий | схемы zod по OpenAPI, только читаемые поля с пределами; `_data` не читается; чат — `from`, у своих — `to`; номер и LID клиента — оба, номер первым; `fromMe` — сообщение с телефона (эхо нашей отправки находит `external_id` — `duplicate`); статусы — только своих сообщений (`ack` −1 → `failed`, 1 → `sent`, 2 → `delivered`, 3–4 → `read`); удаление — по `revokedMessageId`, время — `after.timestamp`; реакция — только клиента; `session.status` `WORKING` → `connected`. Иная форма — `ChannelEventShapeError` по нашему id | `waha-events.ts` |
| Реакции | `messages.reaction`, `messages.reacted_at`: последняя реакция клиента на сообщение, новее — побеждает, пустая — снята; реакция с телефона не хранится (вопрос владельцу 7) | `message-changes.ts` |
| Телефон и LID разных клиентов | перенос из части 1: `ConversationsStore` возвращает `otherCustomers`, `webhook.process` пишет предупреждение `customer identities name other customers` с UUID клиентов | `conversations-store.ts`, `channel-event-processor.ts` |
| Сбой чтения события | `ChannelEventShapeError` — в «Ошибки» сразу; иная ошибка шлюза (база) — повтор, текст — `could not read the event: <имя ошибки>` | `channel-event-processor.ts` |
| Раздел «Каналы» | `GET /api/channels/whatsapp` (настроен ли WAHA, состояние сессии, момент подключения — без номера и имени аккаунта), `GET …/qr` (PNG `data:` URL, только в `SCAN_QR_CODE`), `POST …/start` (создать сессию или записать конфигурацию заново и запустить), `…/restart`, `…/logout` (отвязать номер и стереть `whatsapp_session` и `whatsapp_contacts`). Действие — после проверки администратора под `underAdminAccessLock`, вызов WAHA вне транзакции, строка журнала `whatsapp session changed` (кто, что). Отказы: 409 `CHANNEL_NOT_CONFIGURED`, 409 `CHANNEL_NO_QR`, 424 `CHANNEL_UNAVAILABLE` (4xx — чтобы код дошёл до админки: 5xx отвечает `INTERNAL_ERROR`). Админка обновляет состояние раз в 3 с, пока сессия запускается или ждёт QR, QR — раз в 15 с | `whatsapp-session-admin.ts`, `channels.controller.ts`, `channels-page.tsx` |
| Переменные | `WAHA_URL` и `WAHA_API_KEY` — вместе или ни одной (`WAHA_URL` — только origin), `WAHA_WEBHOOK_URL` (по умолчанию `http://web:3000/api/webhooks/whatsapp`), `WAHA_WEBHOOK_HMAC_KEY` и `MEDIA_DIR` (часть 2). На сервере: `x-channel-env` в Compose (`WAHA_URL` — только если задан `WAHA_API_KEY`), `MEDIA_DIR=/var/lib/amin/media` и том `media` у web и worker; пробный запуск `deploy.sh` получает те же; в `.env` — `WAHA_API_KEY`, `WAHA_WEBHOOK_HMAC_KEY`, `WAHA_DB_PASSWORD` | `config.ts`, `deploy/*` |
| Не в этой части | привязка номера и проверка форм на живом номере, замер памяти и соединений, ключ с областями (часть 4); сторож, сверка, 463/475, `/capping`/`/timelock`, повтор `missing` (часть 5); WebSocket, «Диалоги», заголовки скачивания файлов, темп настройками (часть 6); Instagram — отложен владельцем | — |

**Вопросы владельцу** (выполнение идёт с указанным значением по умолчанию):

1. Сообщение, исход отправки которого неизвестен (worker убит между отправкой и записью; WAHA не ответил, истекло время ожидания, ответ 5xx или 408), сейчас становится `failed` и не уходит повторно — менеджер видит сбой. После проверки части 4 (WAHA не создаёт второе сообщение при повторе с тем же `id`) можно пересылать. По умолчанию: не пересылать.
2. Имя связанного устройства в WhatsApp владельца — `Chrome (Amin)`. По умолчанию: так; другое — одна строка `WAHA_DEVICE_NAME`.
3. Глубина истории, которую GOWS копирует при привязке: 30 дней, 1 сообщение на чат (столько читает `preexisting`). Меньше — меньше личной переписки в WAHA, но контакт, молчавший дольше, получит диалог как новый (режим `ai`). По умолчанию: 30 дней, 1 сообщение на чат.
4. Пока `preexisting` номера не проверен (сразу после привязки), его первое сообщение начинает диалог в режиме `ai`. Альтернатива — `human` до проверки. По умолчанию: `ai` (номера списка — тестовые).
5. Ключ WAHA у приложения — ключ администратора WAHA. В части 4, когда сессия создана, — заменить на ключ сессии с областями `read`, `send`, `control`, `setting`. По умолчанию: заменить в части 4.
6. Время «печати»: 2–8 с по длине и до 1,5 с случайно. По умолчанию: так (настройкой — в части 6).
7. Реакции: хранится только последняя реакция клиента на сообщение; реакции владельца с телефона не хранятся. По умолчанию: так.
8. WAHA хранит у себя (в базе роли `waha` на сервере) все новые сообщения и список чатов личного номера — не только разрешённых: без этого нельзя скачать файл по запросу, проверить `preexisting` и сделать сверку части 5. Платформа их не читает. По умолчанию: так, контакты не хранятся; альтернатива — `messages: false` (тогда файлы только через `WAHA_EVENTS_DOWNLOAD_MEDIA` для всех чатов, `preexisting` и сверка не работают).

**Сколько тестов проходит после каждой задачи.** До части — `Tests  1841 passed (1841)` и `Test Files  132 passed (132)` (`main` 77e1aef). Числа — из прогона плана:

| После задачи | Тестов больше на | Файлов тестов больше на | `Tests` и `Test Files` |
| --- | --- | --- | --- |
| 1 | 5 | 1 | 1846 и 133 |
| 2 | 6 | 0 | 1852 и 133 |
| 3 | 14 | 0 | 1866 и 133 |
| 4 | 32 | 2 | 1898 и 135 |
| 5 | 30 | 2 | 1928 и 137 |
| 6 | 13 | 1 | 1941 и 138 |
| 7 | 29 | 3 | 1970 и 141 |
| 8 | 24 | 2 | 1994 и 143 |
| 9 | 8 | 1 | 2002 и 144 |
| 10 | 0 | 0 | 2002 и 144 |

**Часть готова, когда** все десять задач закоммичены, `pnpm check` из корня завершается с кодом 0 и `bash scripts/e2e-smoke.sh` проходит без замечаний.

## Global Constraints

Правила этапа 1 (разделы Global Constraints планов частей 1–7 и разделы 10–11 общего плана этапа 1), этапа 2, частей 1 и 2 этапа 3 действуют полностью. К ним добавляются:

1. **Список — до любой записи и до любого вызова WAHA о контакте.** Приём решает по подписи, конверту, списку и LID из кешей; отброшенное — только в счётчик. Worker и слой данных читают список таким, какой он сейчас (`current`). У WAHA про контакты спрашивается только о номерах из списка: никакого списка чатов или контактов аккаунта.
2. **Ни номера, ни чата, ни текста, ни ключа** — в журнале, в данных задач (только UUID или пусто), в текстах ошибок задач и API, в `messages.error`, в ответах «Каналы» (ни номера, ни имени аккаунта). Ошибки WAHA — `WahaCallError` (операция и статус).
3. **Транзакции короткие, без вызовов наружу**: вызовы WAHA — вне транзакций, с таймаутом (10 с на вызовы одной задачи отправки и на действие раздела, 15 с на файл и на `whatsapp.contacts`); worker не спит — паузы «печатает» и темпа через `startAfter`.
4. **Один раз**: две задачи одного сообщения одновременно, повтор после неизвестного исхода, передача диалога во время отправки — без второй отправки; эхо собственной отправки — `duplicate`.
5. **Тесты не трогают ни WAHA, ни WhatsApp, ни сеть наружу, ни `.env`:** поддельный WAHA на 127.0.0.1, формы событий из OpenAPI, ключи — выдуманные строки; свои номера (`9965…`, `9967…`, `9968…` со случайным хвостом), удаление своих клиентов, событий, задач, строк `whatsapp_contacts`, `whatsapp_session` и настроек.
6. **Миграции только добавляют. Новых зависимостей нет. Instagram нет.**

## Review Focus

1. **Отправка один раз** (обязательные переносы части 2). Тесты: Task 3 (`sends a message once when two attempts of it run at once`, `sends a message once whichever of many attempts at once wins`, `does not send again a message whose attempt ended without a word, and says why`, `leaves a guard job for the end of the lease of every send`, `does not send again a message whose send timed out, and says why`, `lets a guard job fail a message whose lease is over, and never send`, `lets a guard job leave a message alone whose lease was given back or is not over`, `does not send an AI reply a manager took between the claim and the send`, `sends only to the numbers of the customer the allow-list has`).
2. **Номер, убранный из списка, — сразу.** Тесты: Task 2 (`reads the list stored now for every check: a number taken off it is refused at once`, `fails rather than admit when the settings cannot be read`, `reads again at the next \`get\` once invalidated, not with a read that began before`, `applies a change in this process at once, not within the cache period`), Task 6 (`drops the chat of a LID at once when its number leaves the list`).
3. **Чужое не хранится и не спрашивается.** Тесты: Task 5 (`means nothing for a LID nobody resolved, a group, the statuses or a channel`, `adds nothing older than the first connection of the number`, `keeps no message while the moment of connection is unknown, and asks for a retry`), Task 6 (`drops a message of %s, even with a listed number in it`, `admits no LID while the LIDs cannot be read`, `drops %s of a number the allow-list does not have, either way`), Task 7 (`forgets the numbers taken off the list and asks WAHA about the listed ones only`, `records the moment of connection when the contacts job finds the session working`, `asks about the chat under the LID too, where GOWS keeps it`), Task 10 (Caddy: 404 на `/api/webhooks`).
4. **Формы WAHA.** Тесты: Task 4 (клиент — пути, заголовок ключа, тела по OpenAPI, ключ только WAHA), Task 5 (каждый вид события), Task 7 (`answers in the order of a person: read, typing, the pause, the reply, offline`), Task 8 (конфигурация сессии в запросе создания).
5. **Ничего личного в журнале, ошибках и ответах.** Тесты: Task 4 (`names the operation and the status only, never the address, the body or the key`), Task 5 (`warns, by ids only…`), Task 7 (`writes neither the number, nor a text, nor the key to the log`), Task 8 (`shows the state of the session…, nothing of the account`, `logs who did what, without the keys or the account`).
6. **Выкладка.** Task 10: `compose config` с ключами и без, `bash -n`, `caddy validate`, роль `waha` (проверена на одноразовом PostgreSQL при подготовке плана: создаётся и обновляется повторным запуском).

---

### Task 1: Таблицы WhatsApp и колонки отправки

Колонки сообщения для «печатает», аренды отправки и реакции; таблицы LID разрешённых номеров и момента подключения.

**Files:**
- Modify: `apps/api/src/db/schema.ts` (весь файл: `messages.typingUntil`, `sendingUntil`, `reaction`, `reactedAt`; `whatsappContacts`, `whatsappSession`)
- Create: `apps/api/drizzle/0015_whatsapp_channel.sql`, `apps/api/drizzle/meta/0015_snapshot.json` (создаёт drizzle-kit)
- Modify: `apps/api/drizzle/meta/_journal.json` (дописывает drizzle-kit)
- Test: `apps/api/test/whatsapp-tables.int-spec.ts`; `apps/api/test/schema.int-spec.ts`, `apps/api/test/migrate.int-spec.ts`, `apps/api/test/database.int-spec.ts` (весь файл каждый)

**Interfaces:**
- Consumes (часть 1): таблица `messages`, `PHONE_NUMBER_SQL`.
- Produces: колонки `messages.typing_until`, `sending_until`, `reaction`, `reacted_at`; `whatsappContacts` (`number` PK, `lid` уникальный, `preexisting`, `checked_at`), `whatsappSession` (`name` PK, `connected_at`), `WhatsappContact`; миграция `0015_whatsapp_channel`.

- [ ] **Step 1: Убедиться, что основа — та, на которой написан план**

Файлы, которые план заменяет целиком, должны быть такими, как в `main` 77e1aef: иначе замена потеряет чужие правки.

Run:

```bash
while read -r hash file; do [ "$(git hash-object "$file")" = "$hash" ] || echo "ОТЛИЧАЕТСЯ: $file"; done <<'EOF'
0e88c00b95bd5d5495d2ec0bb6ef7ccd31389dfa .env.example
e2f38870fbb81726532460bd1136b8060ec06cce Dockerfile
a66d1030c865c942bcee198fd81b9176ed5f9f38 README.md
6f6e11a26d7737a1dd135221a679f0f63c1760fa apps/admin/src/app.tsx
b62ae53e7dc4e5e5ba1cd070d7a1675e892bdac4 apps/admin/src/i18n/ru.ts
950eb13e0c9c2236e7dda26eda0ede89dbd24e7b apps/admin/src/layout/app-layout.tsx
fa7f335debb97c8bfd66aba43363c57198f19ccb apps/api/src/channels/channel-event-processor.ts
4c29d53eea799297a5cf908fbdde2376c4df721d apps/api/src/channels/channel-gateway.ts
0c992844d8bb60895c39c29adb5c49ee01190bc4 apps/api/src/channels/channel-intake.ts
e842d8351e954dfbd05711a72b1718ecec59e4c4 apps/api/src/channels/channels-web.module.ts
3e7d2b45aefb54b579f6f2c48c41b5aa749dedbe apps/api/src/channels/channels-worker.module.ts
c716bc8797702dee52fb77d79cd804ab80bd45a2 apps/api/src/channels/message-sender.ts
3af09d3d9c724cfa9167a529a7ffb50a1db1d59c apps/api/src/channels/send-pace.ts
739a19ef0a612211819404b9ae9b40f2e124e4e1 apps/api/src/channels/whatsapp/waha-intake.spec.ts
44b0dd4ed386db9f054edf42c463752321b2ff4c apps/api/src/channels/whatsapp/waha-intake.ts
009d83a21eb67835226cc9e3e7df16d31c1a9cf0 apps/api/src/config/channel-config.spec.ts
5b2f7208c9224d7036d89dd65631cb6a63068927 apps/api/src/config/config.spec.ts
c736fc3cfc88f835387aa6a779bff1650e643a04 apps/api/src/config/config.ts
632e97cd335d3aa5cdbb0e7fc82f2699e52decbd apps/api/src/conversations/contact-allow-list.spec.ts
d8d47771cc977040d04418f08f6ddcd37e24d2b1 apps/api/src/conversations/contact-allow-list.ts
76d485141e557a2a42545c1af8664cea28140e7a apps/api/src/conversations/conversations-store.ts
35de59bfa02edfcecf40ee5db906f94f14b20e76 apps/api/src/conversations/message-changes.ts
e053be56984ed0b8e184a7125c442e10a31a24af apps/api/src/db/schema.ts
78933f2d04194d5440295d30cc422e46bfd8f8e2 apps/api/src/queue/queues.spec.ts
6a474750cba6bd58d3ea0bcf4f5058afccb86ab1 apps/api/src/queue/queues.ts
d723f18636e5205d7d56a812978cf1e5d4998774 apps/api/src/settings/settings-admin.service.ts
0fc8814327fe2f901175f7ab3a47c41c4634c117 apps/api/src/settings/settings.service.spec.ts
564409fa1d41d4df51021846726f6d120603520d apps/api/src/settings/settings.service.ts
442e9ddbd321ce8ba19fd1652f447907eda3058e apps/api/src/worker/worker.module.ts
03cbf28b20523b09132946ac527fd4297c52276c apps/api/test/channel-event-processor.int-spec.ts
f75218505b4f6f87c6d0474486b55888c1cc0376 apps/api/test/channel-pipeline.int-spec.ts
fcb428dffc68e3cff57d4179fb22edd31c48d2c6 apps/api/test/conversations-store.int-spec.ts
72ea6e6ab4ee1815e4f7f746d5ecfabd815b8655 apps/api/test/database.int-spec.ts
77dd8a968bfa41dfc605c2ebf41ea0bd978204ef apps/api/test/message-changes.int-spec.ts
0fa515125268f1eafb7b788145bb4eb52c5e836e apps/api/test/message-sender.int-spec.ts
ea7e496e7e81cb15b79d497d56269816c6b9477e apps/api/test/migrate.int-spec.ts
45e5810ed0072582a6a4903c44a90eef7ca734b5 apps/api/test/schema.int-spec.ts
95915863f7ca3090952c7bbcf5599495d1120367 apps/api/test/send-pace.int-spec.ts
1cfd95aa272d57fd29d0f9e04c58cc7d77784f01 apps/api/test/settings-api.int-spec.ts
3b54680665b08674a2c37c333c53d8d84029fb5b apps/api/test/support/test-channel.ts
fd8c30578332e198fea4ca355acc37e2beef9b28 apps/api/test/webhook-intake.int-spec.ts
dc6d7741b17e8ce693fc33515a760c1bd61804b9 apps/api/test/worker-queue.int-spec.ts
457743bac8bb93a280d4c45013f6148f96c325e7 compose.dev.yaml
db83daa1eabd28e6716ad7e1dc7fabad25073840 deploy/caddy/Caddyfile
a5ff3ce1449df6a83d24988c8f2ede236619ecf3 deploy/compose.yaml
58136ee344b1b18da5db463407c76c2ffcdaffd6 deploy/deploy.sh
39c95f5a0d65cd46e93863c5957b28d82d0f1291 deploy/env.example
29060c62aa70568cf1c8f3decb596feca3a68a14 packages/contracts/src/index.ts
EOF
```

Expected: пустой вывод. Иначе остановитесь и сообщите: изменения части 3 в названных файлах нужно перенести на их действующий текст вручную (они перечислены в «Files» каждой задачи).

- [ ] **Step 2: Написать падающие тесты**

Создайте `apps/api/test/whatsapp-tables.int-spec.ts`:

```ts
import { inArray, sql } from 'drizzle-orm';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, inject, it } from 'vitest';
import { loadConfig } from '../src/config/config.js';
import { createDb, createPool, type Db } from '../src/db/client.js';
import { findPgError, PgErrorCode } from '../src/db/errors.js';
import { whatsappContacts, whatsappSession } from '../src/db/schema.js';

/** Numbers of their own, so no other file's numbers (9965…, 9966…, 9967…) can meet them. */
const tail = () => String(Math.floor(Math.random() * 1e8)).padStart(8, '0');
const numberOf = () => `9968${tail()}`;

async function violation(work: Promise<unknown>) {
  try {
    await work;
  } catch (error) {
    const found = findPgError(error);
    return { code: found?.code, constraint: found?.constraint };
  }
  throw new Error('the database accepted the statement');
}

describe('the WhatsApp tables', () => {
  let pool: pg.Pool;
  let db: Db;
  const numbers: string[] = [];

  beforeAll(() => {
    pool = createPool(
      loadConfig({ DATABASE_URL: inject('databaseUrl') }),
      'amin-test',
      () => undefined,
    );
    db = createDb(pool);
  });

  afterEach(async () => {
    if (numbers.length > 0) {
      await db.delete(whatsappContacts).where(inArray(whatsappContacts.number, numbers));
      numbers.length = 0;
    }
    await db.delete(whatsappSession).where(sql`${whatsappSession.name} like 'test-%'`);
  });

  afterAll(async () => {
    await pool.end();
  });

  const contact = (number = numberOf(), lid: string | null = null) => {
    numbers.push(number);
    return db.insert(whatsappContacts).values({ number, lid }).returning();
  };

  it('keeps a listed number with nothing known of it yet', async () => {
    const [row] = await contact();

    expect(row).toMatchObject({ lid: null, preexisting: null });
    expect(row!.checkedAt).toBeInstanceOf(Date);
  });

  it('takes a number only in the stored form of the allow-list', async () => {
    expect(await violation(contact('+996555123456'))).toEqual({
      code: PgErrorCode.checkViolation,
      constraint: 'whatsapp_contacts_number_check',
    });
  });

  it('takes a LID only as its digits, and gives one LID to one number', async () => {
    const lid = `77${tail()}`;
    await contact(numberOf(), lid);

    expect(await violation(contact(numberOf(), `${lid}@lid`))).toEqual({
      code: PgErrorCode.checkViolation,
      constraint: 'whatsapp_contacts_lid_check',
    });
    expect(await violation(contact(numberOf(), lid))).toEqual({
      code: PgErrorCode.uniqueViolation,
      constraint: 'whatsapp_contacts_lid_key',
    });
  });

  it('keeps one moment of connection per session', async () => {
    const at = new Date('2026-10-10T08:00:00.000Z');
    await db.insert(whatsappSession).values({ name: 'test-session', connectedAt: at });

    expect(
      await violation(db.insert(whatsappSession).values({ name: 'test-session', connectedAt: at })),
    ).toEqual({ code: PgErrorCode.uniqueViolation, constraint: 'whatsapp_session_pkey' });
  });

  it('gives an outgoing message no typing, no lease and no reaction until they happen', async () => {
    const columns = await db.execute<{ column_name: string; is_nullable: string }>(
      sql`SELECT column_name, is_nullable FROM information_schema.columns
        WHERE table_name = 'messages'
          AND column_name IN ('typing_until', 'sending_until', 'reaction', 'reacted_at')
        ORDER BY column_name`,
    );

    expect(columns.rows).toEqual([
      { column_name: 'reacted_at', is_nullable: 'YES' },
      { column_name: 'reaction', is_nullable: 'YES' },
      { column_name: 'sending_until', is_nullable: 'YES' },
      { column_name: 'typing_until', is_nullable: 'YES' },
    ]);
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

    expect(result).toEqual({ applied: 16 });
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
    const seeded = await query<{ code: string }>(
      url,
      'SELECT code FROM suppliers ORDER BY env_index',
    );
    expect(seeded.map((row) => row.code)).toEqual(['kompas', 'crystalbay']);
    expect(await appliedRows(url)).toEqual([{ count: '16' }]);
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
    expect(await appliedRows(url)).toEqual([{ count: '16' }]);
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
    expect(results).toEqual([{ applied: 16 }, { applied: 0 }]);
    expect(await appliedRows(url)).toEqual([{ count: '16' }]);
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

Run: `pnpm test`

Expected: FAIL. `Test Files  4 failed | 129 passed (133)` и `Tests  10 failed | 1836 passed (1846)`. В `whatsapp-tables.int-spec.ts` падают все пять тестов — таблиц ещё нет в схеме (`TypeError: Cannot read properties of undefined (reading 'Symbol(drizzle:Columns)')`, `Cannot read properties of undefined (reading 'number')`); в `migrate.int-spec.ts` — три (`expected { applied: 15 } to deeply equal { applied: 16 }`, `expected [ { count: '15' } ] to deeply equal [ { count: '16' } ]`), в `schema.int-spec.ts` — список индексов (`expected [ …(57) ] to deeply equal [ …(60) ]`), в `database.int-spec.ts` — список таблиц (`expected [ 'attachments', …(20) ] to deeply equal [ 'attachments', …(22) ]`).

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
```

Run: `pnpm --filter @amin/api db:generate --name whatsapp_channel`

Expected: код выхода 0; в выводе `23 tables`, строки `messages 22 columns 4 indexes 2 fks`, `whatsapp_contacts 4 columns 1 indexes 0 fks`, `whatsapp_session 2 columns 0 indexes 0 fks` и `[✓] Your SQL migration file ➜ drizzle/0015_whatsapp_channel.sql 🚀`. Появились `apps/api/drizzle/0015_whatsapp_channel.sql` и `apps/api/drizzle/meta/0015_snapshot.json`, в `_journal.json` — запись `0015_whatsapp_channel`. Снимок и журнал остаются такими, какими их создал drizzle-kit.

Сравните `apps/api/drizzle/0015_whatsapp_channel.sql` с текстом ниже (его выдал drizzle-kit 0.31.11 по этой схеме) — он должен совпасть до символа, кроме перевода строки в конце: drizzle-kit пишет файл без него (например, `diff <(cat apps/api/drizzle/0015_whatsapp_channel.sql; echo) файл-с-текстом-ниже`). Отличие означает расхождение схемы: остановитесь и сообщите. Миграция только добавляет: две таблицы и четыре колонки без значения по умолчанию (мгновенно и на большой таблице).

```sql
CREATE TABLE "whatsapp_contacts" (
	"number" text PRIMARY KEY NOT NULL,
	"lid" text,
	"preexisting" boolean,
	"checked_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "whatsapp_contacts_number_check" CHECK ("whatsapp_contacts"."number" ~ '^[1-9][0-9]{7,14}$'),
	CONSTRAINT "whatsapp_contacts_lid_check" CHECK ("whatsapp_contacts"."lid" ~ '^[0-9]{1,20}$')
);
--> statement-breakpoint
CREATE TABLE "whatsapp_session" (
	"name" text PRIMARY KEY NOT NULL,
	"connected_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "messages" ADD COLUMN "typing_until" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "messages" ADD COLUMN "sending_until" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "messages" ADD COLUMN "reaction" text;--> statement-breakpoint
ALTER TABLE "messages" ADD COLUMN "reacted_at" timestamp with time zone;--> statement-breakpoint
CREATE UNIQUE INDEX "whatsapp_contacts_lid_key" ON "whatsapp_contacts" USING btree ("lid");
```

Run: `pnpm --filter @amin/api db:check && pnpm --filter @amin/api db:generate`

Expected: код выхода 0; `Everything's fine 🐶🔥`, затем `No schema changes, nothing to migrate 😴`.

- [ ] **Step 5: Убедиться, что тесты проходят**

Run: `pnpm test`

Expected: PASS. `Test Files  133 passed (133)` и `Tests  1846 passed (1846)`.

- [ ] **Step 6: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Test Files  133 passed (133)` и `Tests  1846 passed (1846)`.

- [ ] **Step 7: Коммит**

```bash
git add apps/api/src apps/api/drizzle apps/api/test
git commit -m "feat(whatsapp): the tables of the WhatsApp contacts and session; typing, lease and reaction of a message" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Run: `git status --short`

Expected: пустой вывод.

### Task 2: Номер, убранный из списка, — сразу

Перенос M1 части 2: список номеров читается таким, какой хранится сейчас, в worker и слое данных; изменение в «Настройках» действует в своём процессе сразу. Помощник для M4 — номера клиента из списка.

**Files:**
- Modify: `apps/api/src/settings/settings.service.ts` (весь файл: `current`, `invalidate`, чтение с номером по порядку), `apps/api/src/conversations/contact-allow-list.ts` (весь файл: `current`, `listedNumbers`), `apps/api/src/settings/settings-admin.service.ts` (весь файл: `invalidate` после изменения)
- Test: `apps/api/src/settings/settings.service.spec.ts`, `apps/api/src/conversations/contact-allow-list.spec.ts`, `apps/api/test/settings-api.int-spec.ts`, `apps/api/test/channel-event-processor.int-spec.ts` (весь файл каждый; в последнем подставной список теперь отвечает на `current`)

**Interfaces:**
- Consumes (этап 2): `SettingsService`, `SettingsStore`, `SettingsAdmin`; (часть 1): `ContactAllowList`.
- Produces: `SettingsService.current(key)`, `SettingsService.invalidate()`; `ContactAllowList.listedNumbers(channel, identities): Promise<string[]>`; `admits` читает список через `current` и при недоступной базе бросает ошибку.

- [ ] **Step 1: Написать падающие тесты**

Замените содержимое `apps/api/src/settings/settings.service.spec.ts` целиком на:

```ts
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { StoredSetting } from './settings-store.js';
import { SETTINGS_CACHE_MS, SettingsService, type SettingsLogger } from './settings.service.js';

/** A stand-in for the database: what it holds now, and how many times it was read. */
function fakeSource(initial: StoredSetting[] = []) {
  const source = {
    rows: initial,
    reads: 0,
    failure: undefined as Error | undefined,
    /** When set, a read waits until the test resolves it. */
    gate: undefined as Promise<void> | undefined,
    async load(): Promise<StoredSetting[]> {
      source.reads += 1;
      if (source.gate) await source.gate;
      if (source.failure) throw source.failure;
      // A copy: the service must not see a later change of the test's rows until it reads again.
      return source.rows.map((row) => ({ ...row }));
    },
  };
  return source;
}

function recordingLogger() {
  const lines: { fields: Record<string, unknown>; message: string }[] = [];
  const logger: SettingsLogger = {
    warn: (fields, message) => {
      lines.push({ fields, message });
    },
  };
  return { logger, lines };
}

/** A promise that stays pending until the test opens it. */
function gate() {
  let open = (): void => {};
  const opened = new Promise<void>((resolve) => {
    open = resolve;
  });
  return { open, opened };
}

/** Lets a read started in the background finish (the timers of the test are real). */
const settle = () => new Promise<void>((resolve) => setImmediate(resolve));

describe('SettingsService', () => {
  beforeEach(() => {
    // Only the clock of the cache period is fake; setImmediate stays real for `settle`.
    vi.useFakeTimers({ toFake: ['performance'] });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('gives the default of a setting nothing is stored for', async () => {
    const service = new SettingsService(fakeSource(), recordingLogger().logger);

    expect(await service.get('search.supplierTimeoutSeconds')).toBe(15);
    expect(await service.get('business.kgsRates')).toEqual({});
  });

  it('gives a stored value that passes its schema, frozen', async () => {
    const source = fakeSource([
      { key: 'search.supplierConcurrency', value: 4 },
      { key: 'business.kgsRates', value: { USD: 87.45 } },
    ]);
    const service = new SettingsService(source, recordingLogger().logger);

    expect(await service.get('search.supplierConcurrency')).toBe(4);
    const rates = await service.get('business.kgsRates');
    expect(rates).toEqual({ USD: 87.45 });
    expect(Object.isFrozen(rates)).toBe(true);
    expect(await service.get('search.supplierTimeoutSeconds')).toBe(15);
  });

  it('reads the database once per cache period, then picks up what changed in the background', async () => {
    const source = fakeSource([{ key: 'search.supplierConcurrency', value: 4 }]);
    const service = new SettingsService(source, recordingLogger().logger);
    expect(await service.get('search.supplierConcurrency')).toBe(4);

    source.rows = [{ key: 'search.supplierConcurrency', value: 1 }];
    vi.advanceTimersByTime(SETTINGS_CACHE_MS - 1);
    expect(await service.get('search.supplierConcurrency')).toBe(4);
    expect(await service.get('search.supplierTimeoutSeconds')).toBe(15);
    expect(source.reads).toBe(1);

    vi.advanceTimersByTime(1);
    // The period is over: the values read before at once, the next read in the background.
    expect(await service.get('search.supplierConcurrency')).toBe(4);
    expect(source.reads).toBe(2);
    await settle();
    expect(await service.get('search.supplierConcurrency')).toBe(1);
    expect(source.reads).toBe(2);
  });

  it('lets callers that arrive before the first read wait for it instead of reading again', async () => {
    const source = fakeSource([{ key: 'search.offersForAi', value: 5 }]);
    const first = gate();
    source.gate = first.opened;
    const service = new SettingsService(source, recordingLogger().logger);

    const values = Array.from({ length: 10 }, () => service.get('search.offersForAi'));
    first.open();

    expect(await Promise.all(values)).toEqual(Array.from({ length: 10 }, () => 5));
    expect(source.reads).toBe(1);
  });

  it('does not wait for the database while the values read before are less than two periods old', async () => {
    const source = fakeSource([{ key: 'search.supplierConcurrency', value: 4 }]);
    const service = new SettingsService(source, recordingLogger().logger);
    await service.get('search.supplierConcurrency');
    const hanging = gate();
    source.gate = hanging.opened;
    source.rows = [{ key: 'search.supplierConcurrency', value: 1 }];
    vi.advanceTimersByTime(2 * SETTINGS_CACHE_MS - 1);

    // The read now hangs; the callers get the values read before without waiting for it.
    expect(await service.get('search.supplierConcurrency')).toBe(4);
    expect(await service.get('search.supplierConcurrency')).toBe(4);
    expect(source.reads).toBe(2);

    // Once the hung read ends, its values are in force, and the next period reads again.
    hanging.open();
    await settle();
    expect(await service.get('search.supplierConcurrency')).toBe(1);
    source.gate = undefined;
    vi.advanceTimersByTime(SETTINGS_CACHE_MS);
    await service.get('search.supplierConcurrency');
    expect(source.reads).toBe(3);
  });

  it('waits for the read after a quiet spell, so no long-replaced value is given', async () => {
    const source = fakeSource([{ key: 'search.supplierConcurrency', value: 10 }]);
    const service = new SettingsService(source, recordingLogger().logger);
    expect(await service.get('search.supplierConcurrency')).toBe(10);

    source.rows = [{ key: 'search.supplierConcurrency', value: 1 }];
    vi.advanceTimersByTime(24 * 60 * 60 * 1_000);

    expect(await service.get('search.supplierConcurrency')).toBe(1);
    expect(source.reads).toBe(2);
  });

  it('gives the default for a stored value that no longer passes its schema, and says so once', async () => {
    const source = fakeSource([
      { key: 'search.supplierTimeoutSeconds', value: 'fast' },
      { key: 'business.kgsRates', value: { USD: 87.45, GBP: 110 } },
    ]);
    const { logger, lines } = recordingLogger();
    const service = new SettingsService(source, logger);

    expect(await service.get('search.supplierTimeoutSeconds')).toBe(15);
    expect(await service.get('business.kgsRates')).toEqual({});
    vi.advanceTimersByTime(SETTINGS_CACHE_MS);
    await service.get('search.supplierTimeoutSeconds');
    await settle();
    expect(await service.get('search.supplierTimeoutSeconds')).toBe(15);
    expect(source.reads).toBe(2);

    expect(lines).toEqual([
      {
        fields: { key: 'search.supplierTimeoutSeconds', path: [], problem: 'invalid_type' },
        message: 'stored setting ignored: it does not pass its schema, the default is in force',
      },
      {
        fields: { key: 'business.kgsRates', path: [], problem: 'unrecognized_keys' },
        message: 'stored setting ignored: it does not pass its schema, the default is in force',
      },
    ]);
  });

  it('says so again for another value that does not pass, and for one that comes back', async () => {
    const source = fakeSource([{ key: 'search.supplierConcurrency', value: 0 }]);
    const { logger, lines } = recordingLogger();
    const service = new SettingsService(source, logger);
    await service.get('search.supplierConcurrency');
    /** Stores `value` and lets the next read of the service see it. */
    const store = async (value: unknown) => {
      source.rows = [{ key: 'search.supplierConcurrency', value }];
      vi.advanceTimersByTime(SETTINGS_CACHE_MS);
      await service.get('search.supplierConcurrency');
      await settle();
    };

    await store(99);
    await store(3);
    await store(0);

    expect(await service.get('search.supplierConcurrency')).toBe(2);
    expect(lines.map((line) => line.fields['problem'])).toEqual([
      'too_small',
      'too_big',
      'too_small',
    ]);
  });

  it('leaves out a stored key the code does not know', async () => {
    const source = fakeSource([
      { key: 'search.removedLongAgo', value: 1 },
      { key: 'toString', value: 1 },
    ]);
    const { logger, lines } = recordingLogger();
    const service = new SettingsService(source, logger);

    expect(await service.get('search.supplierConcurrency')).toBe(2);
    expect(lines).toEqual([]);
  });

  it('keeps the defaults when the database cannot be read, and tries again a cache period later', async () => {
    const source = fakeSource([{ key: 'search.supplierConcurrency', value: 4 }]);
    source.failure = new Error('connection refused');
    const { logger, lines } = recordingLogger();
    const service = new SettingsService(source, logger);

    expect(await service.get('search.supplierConcurrency')).toBe(2);
    expect(await service.get('search.supplierConcurrency')).toBe(2);
    expect(source.reads).toBe(1);
    expect(lines).toEqual([
      {
        fields: { err: source.failure },
        message: 'settings could not be read; the values read before stay in force',
      },
    ]);

    source.failure = undefined;
    vi.advanceTimersByTime(SETTINGS_CACHE_MS);
    // No read has succeeded yet: this caller waits for the read.
    expect(await service.get('search.supplierConcurrency')).toBe(4);
    expect(source.reads).toBe(2);
  });

  it('keeps the values read before when a later read fails', async () => {
    const source = fakeSource([{ key: 'search.supplierConcurrency', value: 4 }]);
    const service = new SettingsService(source, recordingLogger().logger);
    expect(await service.get('search.supplierConcurrency')).toBe(4);

    source.failure = new Error('connection refused');
    vi.advanceTimersByTime(SETTINGS_CACHE_MS);
    expect(await service.get('search.supplierConcurrency')).toBe(4);
    await settle();

    expect(await service.get('search.supplierConcurrency')).toBe(4);
    expect(source.reads).toBe(2);
  });

  it('reads the value stored now for `current`, whatever the cache holds, and keeps it', async () => {
    const source = fakeSource([{ key: 'whatsapp.allowedNumbers', value: ['996555000001'] }]);
    const service = new SettingsService(source, recordingLogger().logger);
    expect(await service.get('whatsapp.allowedNumbers')).toEqual(['996555000001']);

    source.rows = [{ key: 'whatsapp.allowedNumbers', value: [] }];

    expect(await service.current('whatsapp.allowedNumbers')).toEqual([]);
    expect(source.reads).toBe(2);
    // The cache took the new value: `get` gives it without another read.
    expect(await service.get('whatsapp.allowedNumbers')).toEqual([]);
    expect(source.reads).toBe(2);
  });

  it('fails `current` when the database cannot be read, instead of giving the values read before', async () => {
    const source = fakeSource([{ key: 'whatsapp.allowedNumbers', value: ['996555000001'] }]);
    const service = new SettingsService(source, recordingLogger().logger);
    expect(await service.get('whatsapp.allowedNumbers')).toEqual(['996555000001']);

    source.failure = new Error('connection refused');

    await expect(service.current('whatsapp.allowedNumbers')).rejects.toThrow('connection refused');
  });

  it('reads again at the next `get` once invalidated, not with a read that began before', async () => {
    let rows: StoredSetting[] = [{ key: 'whatsapp.allowedNumbers', value: ['996555000001'] }];
    const held = gate();
    let reads = 0;
    const source = {
      async load(): Promise<StoredSetting[]> {
        reads += 1;
        // What the database held when the read began.
        const seen = rows.map((row) => ({ ...row }));
        if (reads === 2) await held.opened;
        return seen;
      },
    };
    const service = new SettingsService(source, recordingLogger().logger);
    expect(await service.get('whatsapp.allowedNumbers')).toEqual(['996555000001']);
    // A background read begins with the old list and is held up.
    vi.advanceTimersByTime(SETTINGS_CACHE_MS);
    expect(await service.get('whatsapp.allowedNumbers')).toEqual(['996555000001']);

    // The list changes and this process forgets what it read.
    rows = [{ key: 'whatsapp.allowedNumbers', value: [] }];
    service.invalidate();

    expect(await service.get('whatsapp.allowedNumbers')).toEqual([]);
    held.open();
    await settle();
    // The read that began before the change finished last, and was not kept.
    expect(await service.get('whatsapp.allowedNumbers')).toEqual([]);
    expect(reads).toBe(3);
  });
});
```

Замените содержимое `apps/api/src/conversations/contact-allow-list.spec.ts` целиком на:

```ts
import { describe, expect, it } from 'vitest';
import type { StoredSetting } from '../settings/settings-store.js';
import { SettingsService } from '../settings/settings.service.js';
import { ContactAllowList } from './contact-allow-list.js';

const LISTED = '996555000001';

/** The allow-list over settings read from `load` (the database, in the application). */
function allowListOver(load: () => Promise<StoredSetting[]>): ContactAllowList {
  return new ContactAllowList(new SettingsService({ load }, { warn: () => undefined }));
}
const listing = (numbers: unknown) =>
  allowListOver(() => Promise.resolve([{ key: 'whatsapp.allowedNumbers', value: numbers }]));

describe('the allow-list of contacts', () => {
  it('admits a WhatsApp contact whose number is on the list, with or without its LID', async () => {
    const allowList = listing([LISTED, '77012345678']);

    expect(await allowList.admits('whatsapp', [{ kind: 'phone', externalId: LISTED }])).toBe(true);
    expect(
      await allowList.admits('whatsapp', [
        { kind: 'lid', externalId: '123456789012345' },
        { kind: 'phone', externalId: '77012345678' },
      ]),
    ).toBe(true);
  });

  it('refuses a number that is not on the list', async () => {
    expect(
      await listing([LISTED]).admits('whatsapp', [{ kind: 'phone', externalId: '996555000002' }]),
    ).toBe(false);
  });

  it('refuses a LID alone, even one spelled like a listed number', async () => {
    expect(await listing([LISTED]).admits('whatsapp', [{ kind: 'lid', externalId: LISTED }])).toBe(
      false,
    );
  });

  it('admits nobody while the list is empty, as it is by default', async () => {
    const contact = [{ kind: 'phone', externalId: LISTED }] as const;

    expect(await listing([]).admits('whatsapp', contact)).toBe(false);
    expect(await allowListOver(() => Promise.resolve([])).admits('whatsapp', contact)).toBe(false);
  });

  it('fails rather than admit when the settings cannot be read', async () => {
    const allowList = allowListOver(() => Promise.reject(new Error('database down')));

    await expect(
      allowList.admits('whatsapp', [{ kind: 'phone', externalId: LISTED }]),
    ).rejects.toThrow('database down');
  });

  it('reads the list stored now for every check: a number taken off it is refused at once', async () => {
    let numbers: string[] = [LISTED];
    const allowList = allowListOver(() =>
      Promise.resolve([{ key: 'whatsapp.allowedNumbers', value: numbers }]),
    );
    const contact = [{ kind: 'phone', externalId: LISTED }] as const;
    expect(await allowList.admits('whatsapp', contact)).toBe(true);

    numbers = [];

    expect(await allowList.admits('whatsapp', contact)).toBe(false);
  });

  it('names only the listed numbers of a contact, once each, never a LID', async () => {
    const allowList = listing([LISTED, '77012345678']);

    expect(
      await allowList.listedNumbers('whatsapp', [
        { kind: 'phone', externalId: '996555000002' },
        { kind: 'lid', externalId: LISTED },
        { kind: 'phone', externalId: '77012345678' },
        { kind: 'phone', externalId: '77012345678' },
      ]),
    ).toEqual(['77012345678']);
  });

  it('admits nobody when the stored list does not pass its schema', async () => {
    expect(
      await listing(['+996555000001']).admits('whatsapp', [{ kind: 'phone', externalId: LISTED }]),
    ).toBe(false);
  });
});
```

Замените содержимое `apps/api/test/settings-api.int-spec.ts` целиком на:

```ts
import {
  ApiErrorSchema,
  SETTING_KEYS,
  SettingChangeResponseSchema,
  SettingListResponseSchema,
  SettingsErrorCode,
  SettingsHistoryResponseSchema,
} from '@amin/contracts';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { inArray } from 'drizzle-orm';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { Db } from '../src/db/client.js';
import { DATABASE, DATABASE_POOL } from '../src/db/database.module.js';
import { settings, settingsHistory } from '../src/db/schema.js';
import { MANAGER_ACCESS_LOCK_SQL } from '../src/managers/manager-accounts.service.js';
import { SettingsService } from '../src/settings/settings.service.js';
import { signIn, type SignedInManager } from './support/auth.js';
import { createTestApp } from './support/create-test-app.js';
import { createLogCapture } from './support/log-capture.js';
import { waitForLockWaiter } from './support/lock-waiter.js';

type Method = 'GET' | 'PUT' | 'DELETE';

describe('the «Настройки» routes', () => {
  const log = createLogCapture();
  let app: NestFastifyApplication;
  let db: Db;
  let admin: SignedInManager;

  beforeAll(async () => {
    app = await createTestApp({ logLevel: 'info', logDestination: log.destination });
    db = app.get<Db>(DATABASE);
    admin = await signIn(app, { role: 'admin' });
  });

  // The settings of the application are shared by every file of the run: none stays changed.
  afterEach(async () => {
    await db.delete(settings).where(inArray(settings.key, SETTING_KEYS));
    await db.delete(settingsHistory).where(inArray(settingsHistory.key, SETTING_KEYS));
  });

  afterAll(async () => {
    await app.close();
  });

  const call = (method: Method, url: string, cookie: string | undefined, payload?: object) =>
    app.inject({
      method,
      url: `/api${url}`,
      headers: cookie === undefined ? {} : { cookie },
      ...(payload === undefined ? {} : { payload }),
    });
  const put = (key: string, value: unknown, cookie = admin.cookie) =>
    call('PUT', `/settings/${encodeURIComponent(key)}`, cookie, { value });
  const errorOf = (res: { json: () => unknown }) => ApiErrorSchema.parse(res.json());
  const settingOf = async (key: string) => {
    const res = await call('GET', '/settings', admin.cookie);
    return SettingListResponseSchema.parse(res.json()).settings.find((s) => s.key === key);
  };
  const history = async (query = '') =>
    SettingsHistoryResponseSchema.parse(
      (await call('GET', `/settings/history${query}`, admin.cookie)).json(),
    );

  describe('access', () => {
    const routes: [Method, string, object?][] = [
      ['GET', '/settings'],
      ['GET', '/settings/history'],
      ['PUT', '/settings/search.cacheMinutes', { value: 10 }],
      ['DELETE', '/settings/search.cacheMinutes'],
    ];

    it.each(routes)('%s %s needs a session', async (method, url, payload) => {
      const res = await call(method, url, undefined, payload);

      expect(res.statusCode).toBe(401);
    });

    it.each(routes)(
      '%s %s is refused to a manager without the admin role',
      async (method, url, payload) => {
        const manager = await signIn(app, { role: 'manager' });

        const res = await call(method, url, manager.cookie, payload);

        expect(res.statusCode).toBe(403);
        expect(errorOf(res).code).toBe('FORBIDDEN');
      },
    );

    it('is refused to an administrator who has not replaced an issued password yet', async () => {
      const fresh = await signIn(app, { role: 'admin', mustChangePassword: true });

      const res = await call('GET', '/settings', fresh.cookie);

      expect(res.statusCode).toBe(403);
      expect(errorOf(res).code).toBe('PASSWORD_CHANGE_REQUIRED');
    });

    it('refuses a change sent from another site', async () => {
      const res = await app.inject({
        method: 'PUT',
        url: '/api/settings/search.cacheMinutes',
        headers: { cookie: admin.cookie, origin: 'https://evil.example' },
        payload: { value: 10 },
      });

      expect(res.statusCode).toBe(403);
      expect(errorOf(res).code).toBe('CROSS_SITE_REQUEST');
      expect((await settingOf('search.cacheMinutes'))?.overridden).toBe(false);
    });

    it.each([
      ['PUT', 'update'],
      ['DELETE', 'reset'],
    ] as const)(
      '%s refuses an administrator demoted while the request is on its way',
      async (method, action) => {
        const key = 'search.cacheMinutes';
        await put(key, 10);
        const demoted = await signIn(app, { role: 'admin' });

        // Another administrator holds the access lock and is taking the role away: the request
        // has passed the role check and waits for the lock, then must see the demotion.
        const other = await app.get<pg.Pool>(DATABASE_POOL).connect();
        let committed = false;
        try {
          await other.query('BEGIN');
          await other.query(MANAGER_ACCESS_LOCK_SQL);
          await other.query(`UPDATE managers SET role = 'manager' WHERE id = $1`, [
            demoted.manager.id,
          ]);

          const pending = call(
            method,
            `/settings/${key}`,
            demoted.cookie,
            method === 'PUT' ? { value: 20 } : undefined,
          );
          await waitForLockWaiter(other);
          await other.query('COMMIT');
          committed = true;
          const res = await pending;

          expect(res.statusCode).toBe(403);
          expect(errorOf(res).code).toBe('FORBIDDEN');
        } finally {
          // Never return a connection to the pool inside a transaction that holds the lock.
          if (!committed) await other.query('ROLLBACK').catch(() => undefined);
          other.release();
        }
        expect(await settingOf(key)).toMatchObject({ value: 10, overridden: true });
        expect((await history()).entries).toHaveLength(1);
        expect(log.entries().findLast((e) => e.msg === 'setting change refused')).toMatchObject({
          actorId: demoted.manager.id,
          key,
          action,
          reason: 'ActorNotAdminError',
        });
      },
    );
  });

  describe('GET /api/settings', () => {
    it('lists every setting with its default, its range and nothing stored', async () => {
      const res = await call('GET', '/settings', admin.cookie);

      expect(res.statusCode).toBe(200);
      expect(res.headers['cache-control']).toBe('no-store');
      const { settings: list } = SettingListResponseSchema.parse(res.json());
      expect(list.map((setting) => setting.key)).toEqual(SETTING_KEYS);
      expect(list[0]).toEqual({
        key: 'search.supplierTimeoutSeconds',
        group: 'search',
        value: 15,
        default: 15,
        overridden: false,
        storedValueIgnored: false,
        input: { kind: 'integer', min: 3, max: 120, unit: 'seconds' },
        updatedAt: null,
        updatedBy: null,
      });
      expect(list.find((setting) => setting.key === 'business.kgsRates')).toMatchObject({
        group: 'business',
        value: {},
        input: { kind: 'rates', currencies: ['USD', 'EUR', 'RUB', 'KZT'] },
      });
    });

    it('shows the default, and says so, for a stored value that no longer passes', async () => {
      await db.insert(settings).values({ key: 'search.cacheMinutes', value: 'soon' });

      expect(await settingOf('search.cacheMinutes')).toMatchObject({
        value: 5,
        overridden: false,
        storedValueIgnored: true,
        updatedAt: expect.any(String) as string,
      });
    });
  });

  describe('PUT /api/settings/:key', () => {
    it('stores a value, shows who stored it, and records the change', async () => {
      const res = await put('business.kgsRates', { USD: 87.45, KZT: 0.1727 });

      expect(res.statusCode).toBe(200);
      const { setting, changed } = SettingChangeResponseSchema.parse(res.json());
      expect(changed).toBe(true);
      expect(setting).toMatchObject({
        key: 'business.kgsRates',
        value: { USD: 87.45, KZT: 0.1727 },
        default: {},
        overridden: true,
        storedValueIgnored: false,
        updatedBy: admin.manager.name,
      });
      expect(Date.parse(setting.updatedAt!)).toBeGreaterThan(Date.now() - 60_000);
      expect(await settingOf('business.kgsRates')).toEqual(setting);
      expect((await history()).entries).toMatchObject([
        {
          key: 'business.kgsRates',
          oldValue: null,
          newValue: { USD: 87.45, KZT: 0.1727 },
          managerName: admin.manager.name,
        },
      ]);
    });

    it('applies a change in this process at once, not within the cache period', async () => {
      const service = app.get(SettingsService);
      await put('whatsapp.allowedNumbers', ['996555000001']);
      expect(await service.get('whatsapp.allowedNumbers')).toEqual(['996555000001']);

      await put('whatsapp.allowedNumbers', []);

      expect(await service.get('whatsapp.allowedNumbers')).toEqual([]);
    });

    it('records nothing when the value in force stays the same', async () => {
      const unchanged = await put('search.cacheMinutes', 5);
      await put('search.cacheMinutes', 10);
      const again = await put('search.cacheMinutes', 10);

      expect(SettingChangeResponseSchema.parse(unchanged.json())).toMatchObject({
        changed: false,
        setting: { value: 5, overridden: false },
      });
      expect(SettingChangeResponseSchema.parse(again.json())).toMatchObject({
        changed: false,
        setting: { value: 10, overridden: true },
      });
      expect((await history()).entries).toHaveLength(1);
    });

    it.each([
      ['a number out of range', 'search.cacheMinutes', 61, ['value']],
      ['a fraction', 'search.supplierConcurrency', 1.5, ['value']],
      ['a number as a string', 'search.supplierConcurrency', '2', ['value']],
      ['nothing', 'search.supplierConcurrency', undefined, ['value']],
      ['a currency outside the list', 'business.kgsRates', { GBP: 110 }, ['value']],
      ['a rate with five decimals', 'business.kgsRates', { KZT: 0.17271 }, ['value', 'KZT']],
    ])('refuses %s with the issues of the value', async (_name, key, value, path) => {
      const res = await put(key, value);

      expect(res.statusCode).toBe(400);
      const error = errorOf(res);
      expect(error.code).toBe('VALIDATION_FAILED');
      expect(error.issues?.[0]?.path).toEqual(path);
      expect((await settingOf(key))?.overridden).toBe(false);
      expect((await history()).entries).toEqual([]);
    });

    it.each(['search.unknown', 'toString', '__proto__'])(
      'answers 404 for the key %s',
      async (key) => {
        const res = await put(key, 10);

        expect(res.statusCode).toBe(404);
        expect(errorOf(res).code).toBe(SettingsErrorCode.notFound);
      },
    );

    it('writes two changes made at the same time one after the other', async () => {
      const [first, second] = await Promise.all([
        put('search.offersForAi', 3),
        put('search.offersForAi', 12),
      ]);

      expect([first.statusCode, second.statusCode]).toEqual([200, 200]);
      const entries = (await history()).entries.toReversed();
      expect(entries).toHaveLength(2);
      expect(entries[0]!.oldValue).toBeNull();
      expect(entries[1]!.oldValue).toEqual(entries[0]!.newValue);
      expect((await settingOf('search.offersForAi'))?.value).toEqual(entries[1]!.newValue);
    });
  });

  describe('DELETE /api/settings/:key', () => {
    it('goes back to the default and records that, once', async () => {
      await put('search.maxRequestsPerSearch', 10);

      const reset = await call('DELETE', '/settings/search.maxRequestsPerSearch', admin.cookie);
      const again = await call('DELETE', '/settings/search.maxRequestsPerSearch', admin.cookie);

      expect(reset.statusCode).toBe(200);
      expect(SettingChangeResponseSchema.parse(reset.json())).toEqual({
        changed: true,
        setting: expect.objectContaining({
          value: 6,
          overridden: false,
          updatedAt: null,
          updatedBy: null,
        }) as object,
      });
      expect(SettingChangeResponseSchema.parse(again.json()).changed).toBe(false);
      expect((await history()).entries).toMatchObject([
        { key: 'search.maxRequestsPerSearch', oldValue: 10, newValue: null },
        { key: 'search.maxRequestsPerSearch', oldValue: null, newValue: 10 },
      ]);
    });

    it('answers 404 for an unknown key', async () => {
      const res = await call('DELETE', '/settings/search.unknown', admin.cookie);

      expect(res.statusCode).toBe(404);
      expect(errorOf(res).code).toBe(SettingsErrorCode.notFound);
    });
  });

  describe('GET /api/settings/history', () => {
    it('pages the changes newest first', async () => {
      for (const value of [1, 2, 3]) await put('search.offersForAi', value);

      const first = await history('?limit=2');
      const second = await history(`?limit=2&before=${first.nextBefore}`);

      expect(first.entries.map((entry) => entry.newValue)).toEqual([3, 2]);
      expect(second.entries.map((entry) => entry.newValue)).toEqual([1]);
      expect(second.nextBefore).toBeNull();
    });

    it('refuses a page size out of range', async () => {
      const res = await call('GET', '/settings/history?limit=0', admin.cookie);

      expect(res.statusCode).toBe(400);
      expect(errorOf(res).code).toBe('VALIDATION_FAILED');
    });
  });
});
```

Замените содержимое `apps/api/test/channel-event-processor.int-spec.ts` целиком на:

```ts
import { randomUUID } from 'node:crypto';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { and, eq, inArray, like, sql } from 'drizzle-orm';
import type { PinoLogger } from 'nestjs-pino';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { ContactAllowList } from '../src/conversations/contact-allow-list.js';
import { ChannelEventProcessor } from '../src/channels/channel-event-processor.js';
import { ConversationsStore } from '../src/conversations/conversations-store.js';
import type pg from 'pg';
import { MessageChanges } from '../src/conversations/message-changes.js';
import type { Db } from '../src/db/client.js';
import { DATABASE, DATABASE_POOL } from '../src/db/database.module.js';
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

  it('refuses every kind of event for a number removed from the list after its customer and message exist', async () => {
    let listed = [LISTED];
    const allowList = new ContactAllowList({
      current: () => Promise.resolve(listed),
    } as never);
    const pool = app.get<pg.Pool>(DATABASE_POOL);
    const strict = new ChannelEventProcessor(
      db,
      [new TestChannel()],
      new ConversationsStore(pool, allowList),
      new MessageChanges(db, pool, allowList),
      app.get(QueueService),
      {
        info: (fields: Record<string, unknown>) => strictLines.push(fields),
        warn: () => undefined,
      } as unknown as PinoLogger,
    );
    const strictLines: Record<string, unknown>[] = [];
    const id = idOf();
    const first = await storeEvent(customerMessage(LISTED, { id: `false_${LISTED}@c.us_${id}` }));
    await strict.process(first);
    const before = await messagesOf(id);
    expect(before).toHaveLength(1);
    const count = async () =>
      (
        await db
          .select({ id: messages.id })
          .from(messages)
          .innerJoin(conversations, eq(conversations.id, messages.conversationId))
          .innerJoin(
            customerIdentities,
            eq(customerIdentities.customerId, conversations.customerId),
          )
          .where(eq(customerIdentities.externalId, LISTED))
      ).length;
    const total = await count();

    listed = [];
    const events = [
      await storeEvent(customerMessage(LISTED, { files: [{ mimeType: 'image/jpeg' }] })),
      await storeEvent({ kind: 'edit', id, text: 'другой текст', at: '2026-10-09T08:03:00Z' }),
      await storeEvent({ kind: 'revoke', id, at: '2026-10-09T08:04:00Z' }),
      await storeEvent({ kind: 'status', id, status: 'read' }),
    ];
    strictLines.length = 0;
    for (const eventId of events) await strict.process(eventId);

    expect(await messagesOf(id)).toEqual(before);
    expect(await count()).toBe(total);
    for (const eventId of events) expect(await mediaJobs(eventId)).toEqual([]);
    expect(strictLines.map((line) => line['outcome'])).toEqual([
      'refused',
      'refused',
      'refused',
      'refused',
    ]);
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

Expected: FAIL. `Test Files  4 failed | 129 passed (133)` и `Tests  8 failed | 1844 passed (1852)`. `settings.service.spec.ts` — три теста (`service.current is not a function`, `service.invalidate is not a function`); `contact-allow-list.spec.ts` — три (`promise resolved "false" instead of rejecting`, `expected true to be false`, `allowList.listedNumbers is not a function`); `settings-api.int-spec.ts` — `applies a change in this process at once…` (`expected [ '996555000001' ] to deeply equal []`); `channel-event-processor.int-spec.ts` — подставной список отвечает только на `current` (`this.settings.get is not a function`).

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
  load(): Promise<StoredSetting[]>;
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
   */
  async current<K extends SettingKey>(key: K): Promise<SettingValue<K>> {
    const values = await this.#load();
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

Замените содержимое `apps/api/src/conversations/contact-allow-list.ts` целиком на:

```ts
import { Injectable } from '@nestjs/common';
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
 * list read before: the caller writes and sends nothing, and its job is retried.
 */
@Injectable()
export class ContactAllowList {
  constructor(private readonly settings: SettingsService) {}

  /** True when the channel may store, queue and answer anything of this contact. */
  async admits(channel: Channel, identities: readonly ContactIdentity[]): Promise<boolean> {
    return (await this.listedNumbers(channel, identities)).length > 0;
  }

  /**
   * The numbers of the contact that are on the list, in the order given: the only ones a message
   * may be sent to (a customer may have another number, not listed). None: the contact is refused.
   */
  async listedNumbers(channel: Channel, identities: readonly ContactIdentity[]): Promise<string[]> {
    switch (channel) {
      case 'whatsapp': {
        const allowed = await this.settings.current('whatsapp.allowedNumbers');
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

Замените содержимое `apps/api/src/settings/settings-admin.service.ts` целиком на:

```ts
import {
  type SettingKey,
  type SettingsHistoryResponse,
  type SettingView,
  SETTING_KEYS,
  settingDefinition,
} from '@amin/contracts';
import { Injectable } from '@nestjs/common';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import type { Manager } from '../db/schema.js';
import { ActorNotAdminError } from '../managers/manager-accounts.service.js';
import { SettingsStore, type StoredSettingDetail } from './settings-store.js';
import { SettingsService } from './settings.service.js';

/** The setting as the section shows it, from its description and what is stored for it. */
export function toSettingView(
  key: SettingKey,
  stored: StoredSettingDetail | undefined,
): SettingView {
  const definition = settingDefinition(key);
  const parsed = stored === undefined ? undefined : definition.schema.safeParse(stored.value);
  const overridden = parsed?.success === true;
  return {
    key,
    group: definition.group,
    value: overridden ? parsed.data : definition.default,
    default: definition.default,
    overridden,
    storedValueIgnored: stored !== undefined && !overridden,
    input: definition.input,
    updatedAt: stored?.updatedAt.toISOString() ?? null,
    updatedBy: stored?.updatedByName ?? null,
  };
}

/**
 * What an administrator does in the «Настройки» section. It reads the database directly, not the
 * cache of SettingsService: the section shows what is stored now. A change made here applies in this
 * process at once (the cache is invalidated), in the others within their cache period — or at once
 * where the code reads the stored value (`current`: the allow-list of WhatsApp). Every change and
 * every refusal is logged with the administrator's id and the key; the values are in the history.
 */
@Injectable()
export class SettingsAdmin {
  constructor(
    private readonly store: SettingsStore,
    private readonly settings: SettingsService,
    @InjectPinoLogger(SettingsAdmin.name) private readonly logger: PinoLogger,
  ) {}

  /** Every setting, in the order of SETTINGS. */
  async list(): Promise<SettingView[]> {
    const stored = new Map((await this.store.loadDetailed()).map((row) => [row.key, row]));
    return SETTING_KEYS.map((key) => toSettingView(key, stored.get(key)));
  }

  /** Stores `value`, already checked against the setting's schema. */
  async update(
    actor: Manager,
    key: SettingKey,
    value: unknown,
  ): Promise<{ setting: SettingView; changed: boolean }> {
    return this.#change(actor, key, value, 'update');
  }

  /** Removes the stored value: the default is in force again. */
  async reset(
    actor: Manager,
    key: SettingKey,
  ): Promise<{ setting: SettingView; changed: boolean }> {
    return this.#change(actor, key, undefined, 'reset');
  }

  /** A page of the history, newest first. */
  async history(options: { before?: string; limit: number }): Promise<SettingsHistoryResponse> {
    const page = await this.store.history(options);
    return {
      entries: page.entries.map((entry) => ({
        ...entry,
        createdAt: entry.createdAt.toISOString(),
      })),
      nextBefore: page.nextBefore,
    };
  }

  async #change(
    actor: Manager,
    key: SettingKey,
    value: unknown,
    action: 'update' | 'reset',
  ): Promise<{ setting: SettingView; changed: boolean }> {
    let changed: boolean;
    try {
      changed = await this.store.write(actor.id, {
        key,
        value,
        defaultValue: settingDefinition(key).default,
      });
    } catch (error) {
      if (error instanceof ActorNotAdminError) {
        this.logger.warn(
          { actorId: actor.id, key, action, reason: error.name },
          'setting change refused',
        );
      }
      throw error;
    }
    if (changed) {
      this.settings.invalidate();
      this.logger.info({ actorId: actor.id, key, action }, 'setting changed');
    }
    return { setting: toSettingView(key, await this.store.findDetailed(key)), changed };
  }
}
```

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `pnpm test`

Expected: PASS. `Test Files  133 passed (133)` и `Tests  1852 passed (1852)`.

- [ ] **Step 5: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Test Files  133 passed (133)` и `Tests  1852 passed (1852)`.

- [ ] **Step 6: Коммит**

```bash
git add apps/api/src apps/api/test
git commit -m "fix(settings): a number taken off the allow-list gets nothing more at once; a change applies in its process at once" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Run: `git status --short`

Expected: пустой вывод.

### Task 3: `message.send` — один раз, «печатает» и только номера из списка

Обязательные переносы части 2 до подключения отправки через WAHA: аренда и сторож, неизвестный исход, передача диалога после захвата, только номера клиента из списка; порядок ответа «прочитано и печатает → пауза → ответ».

**Files:**
- Modify: `apps/api/src/channels/channel-gateway.ts` (весь файл: `OutgoingMessage.numbers`, `ChannelGateway.prepare`), `apps/api/src/channels/message-sender.ts` (весь файл), `apps/api/src/channels/send-pace.ts` (весь файл: `typing`, `typingTime`, «печатаемое» в темпе), `apps/api/src/queue/queues.ts` (весь файл: описание `messageSendQueue`, `MessageSendJob.guard`), `apps/api/src/worker/worker.module.ts` (одна строка: сторож не отправляет)
- Test: `apps/api/test/message-sender.int-spec.ts`, `apps/api/test/send-pace.int-spec.ts`, `apps/api/test/channel-pipeline.int-spec.ts`, `apps/api/test/support/test-channel.ts` (весь файл каждый)

**Interfaces:**
- Consumes (Task 1): `messages.typingUntil`, `messages.sendingUntil`; (Task 2): `ContactAllowList.listedNumbers`.
- Produces: `OutgoingMessage { messageId; externalId; numbers: readonly string[]; text }`; `ChannelGateway.prepare(message, signal)`; `SEND_LEASE_MS`, `UNKNOWN_OUTCOME`; `SendPace.typing?: TypingPace`, `typingTime(text, pace, random?)`; `TestChannel.prepared`, `TestChannel.beforePrepare`.

- [ ] **Step 1: Написать падающие тесты**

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

  async prepare(message: OutgoingMessage): Promise<void> {
    await this.beforePrepare(message);
    this.prepared.push(message);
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

Замените содержимое `apps/api/test/message-sender.int-spec.ts` целиком на:

```ts
import { randomUUID } from 'node:crypto';
import { eq, inArray, like, sql } from 'drizzle-orm';
import type { PinoLogger } from 'nestjs-pino';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, inject, it } from 'vitest';
import { ChannelSendError } from '../src/channels/channel-gateway.js';
import { ChannelEventProcessor } from '../src/channels/channel-event-processor.js';
import { MessageSender, SEND_LEASE_MS, UNKNOWN_OUTCOME } from '../src/channels/message-sender.js';
import { OutgoingMessages } from '../src/channels/outgoing-messages.js';
import type { SendPace } from '../src/channels/send-pace.js';
import { loadConfig } from '../src/config/config.js';
import { ContactAllowList } from '../src/conversations/contact-allow-list.js';
import { ConversationModes } from '../src/conversations/conversation-modes.js';
import { ConversationsStore } from '../src/conversations/conversations-store.js';
import { MessageChanges } from '../src/conversations/message-changes.js';
import { createDb, createPool, type Db } from '../src/db/client.js';
import {
  channelEvents,
  conversations,
  customerIdentities,
  customers,
  managers,
  messages,
} from '../src/db/schema.js';
import { createBoss } from '../src/queue/pg-boss.js';
import { QueueService } from '../src/queue/queue.module.js';
import { TerminalJobError } from '../src/queue/terminal-job-error.js';
import { SettingsService } from '../src/settings/settings.service.js';
import { TestChannel } from './support/test-channel.js';

/** A number of this file: tests of other files never list it. */
const numberOf = () => `9967${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`;
const REPLY = 'Есть тур в Анталью на 7 ночей, 1 450 $';
const SOURCE_PREFIX = 'test-sender-';
/** Polls a condition every 10 ms, for up to 5 s. */
async function waitFor(condition: () => boolean): Promise<void> {
  for (let i = 0; i < 500 && !condition(); i += 1) {
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  if (!condition()) throw new Error('timed out');
}

/** No limits and no typing: the tests of the pace and of typing say what they hold back. */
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
        numbers: [phone],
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

  it('sends only to the numbers of the customer the allow-list has', async () => {
    const phone = numberOf();
    const conversationId = await conversationWith(phone);
    const [conversation] = await db
      .select({ customerId: conversations.customerId })
      .from(conversations)
      .where(eq(conversations.id, conversationId));
    const other = numberOf();
    await db.insert(customerIdentities).values([
      {
        customerId: conversation!.customerId,
        channel: 'whatsapp',
        kind: 'phone',
        externalId: other,
      },
      {
        customerId: conversation!.customerId,
        channel: 'whatsapp',
        kind: 'lid',
        externalId: '7700',
      },
    ]);
    const messageId = await aiReply(phone, conversationId);

    await sender([phone]).send(messageId, false);

    expect(channel.sent.map((message) => message.numbers)).toEqual([[phone]]);
  });

  it('sends a message once when two attempts of it run at once', async () => {
    const phone = numberOf();
    const messageId = await aiReply(phone, await conversationWith(phone));
    // The first attempt holds its send until the second one has made its claim.
    let release = () => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    channel.beforeSend = () => held;

    const first = sender([phone]).send(messageId, false);
    await waitFor(() => channel.attempts.length === 1);
    await sender([phone]).send(messageId, false);
    release();
    await first;

    expect(channel.attempts).toHaveLength(1);
    expect(await messageOf(messageId)).toMatchObject({ status: 'sent', sendingUntil: null });
    expect(lines.some((line) => line.message === 'message deferred')).toBe(true);
  });

  it('sends a message once whichever of many attempts at once wins', async () => {
    const phone = numberOf();
    const messageId = await aiReply(phone, await conversationWith(phone));

    await Promise.all(Array.from({ length: 5 }, () => sender([phone]).send(messageId, false)));

    expect(channel.attempts).toHaveLength(1);
    expect((await messageOf(messageId)).status).toBe('sent');
  });

  it('does not send again a message whose attempt ended without a word, and says why', async () => {
    const phone = numberOf();
    const messageId = await aiReply(phone, await conversationWith(phone));
    await sender([phone]).send(messageId, false);
    // As if the worker was killed after the channel took it, before `sent` was written.
    await db
      .update(messages)
      .set({ status: 'queued', sendingUntil: new Date(Date.now() - 1_000) })
      .where(eq(messages.id, messageId));
    channel.attempts.length = 0;

    await sender([phone]).send(messageId, true);

    expect(channel.attempts).toEqual([]);
    expect(await messageOf(messageId)).toMatchObject({
      status: 'failed',
      error: UNKNOWN_OUTCOME,
      sendingUntil: null,
    });
  });

  it('does not send again a message whose send timed out, and says why', async () => {
    const phone = numberOf();
    const messageId = await aiReply(phone, await conversationWith(phone));
    channel.failures.push(new ChannelSendError('WAHA did not answer', false, true));

    const failure = await sender([phone])
      .send(messageId, false)
      .catch((error: unknown) => error);

    expect(failure).toBeInstanceOf(TerminalJobError);
    expect(await messageOf(messageId)).toMatchObject({
      status: 'failed',
      error: UNKNOWN_OUTCOME,
      sendingUntil: null,
    });
    await sender([phone]).send(messageId, false);
    expect(channel.attempts).toHaveLength(1);
  });

  it('lets a guard job fail a message whose lease is over, and never send', async () => {
    const phone = numberOf();
    const messageId = await aiReply(phone, await conversationWith(phone));
    await db
      .update(messages)
      .set({ externalId: '3EB0AABBCCDD', sendingUntil: new Date(Date.now() - 1_000) })
      .where(eq(messages.id, messageId));

    await sender([phone]).send(messageId, false, true);

    expect(channel.attempts).toEqual([]);
    expect(await messageOf(messageId)).toMatchObject({
      status: 'failed',
      error: UNKNOWN_OUTCOME,
      sendingUntil: null,
    });
  });

  it('lets a guard job leave a message alone whose lease was given back or is not over', async () => {
    const phone = numberOf();
    const given = await aiReply(phone, await conversationWith(phone));
    const held = await aiReply(phone, await conversationWith(phone));
    await db
      .update(messages)
      .set({ externalId: '3EB0AABBCCEE', sendingUntil: new Date(Date.now() + SEND_LEASE_MS) })
      .where(eq(messages.id, held));

    await sender([phone]).send(given, false, true);
    await sender([phone]).send(held, false, true);

    expect(channel.attempts).toEqual([]);
    expect((await messageOf(given)).status).toBe('queued');
    expect((await messageOf(held)).status).toBe('queued');
  });

  it('leaves a guard job for the end of the lease of every send', async () => {
    const phone = numberOf();
    const messageId = await aiReply(phone, await conversationWith(phone));
    const before = Date.now();

    await sender([phone]).send(messageId, true);

    const starts = await startsOf(messageId);
    expect(starts).toHaveLength(2);
    expect(starts[1]).toBeGreaterThanOrEqual(before + SEND_LEASE_MS + 5_000);
    expect(starts[1]).toBeLessThanOrEqual(Date.now() + SEND_LEASE_MS + 5_000);
    // The guard finds the message sent and does nothing.
    await sender([phone]).send(messageId, false);
    expect(channel.attempts).toHaveLength(1);
  });

  it('gives the lease back when the channel did not take the message', async () => {
    const phone = numberOf();
    const messageId = await aiReply(phone, await conversationWith(phone));
    channel.failures.push(new ChannelSendError('the gateway did not answer', true));

    await expect(sender([phone]).send(messageId, false)).rejects.toThrow();

    expect(await messageOf(messageId)).toMatchObject({ status: 'queued', sendingUntil: null });
  });

  it('does not send an AI reply a manager took between the claim and the send', async () => {
    const phone = numberOf();
    const conversationId = await conversationWith(phone);
    const messageId = await aiReply(phone, conversationId);
    channel.beforePrepare = async () => {
      await modes().takeOver(conversationId, managerId);
    };
    const pace: SendPace = {
      ...UNLIMITED,
      typing: { minMs: 500, perCharMs: 0, maxMs: 500, jitterMs: 0 },
    };

    await sender([phone], pace).send(messageId, false);

    expect(channel.prepared).toHaveLength(1);
    expect(channel.attempts).toEqual([]);
    expect(await messageOf(messageId)).toMatchObject({ status: 'cancelled', sendingUntil: null });
  });

  it('shows typing first and sends when the typing is over, by a job of its own', async () => {
    const phone = numberOf();
    const messageId = await aiReply(phone, await conversationWith(phone));
    const pace: SendPace = {
      ...UNLIMITED,
      typing: { minMs: 3_000, perCharMs: 0, maxMs: 3_000, jitterMs: 0 },
    };
    const before = Date.now();

    await sender([phone], pace).send(messageId, false);

    expect(channel.prepared.map((message) => message.messageId)).toEqual([messageId]);
    expect(channel.attempts).toEqual([]);
    const { typingUntil, occurredAt } = await messageOf(messageId);
    expect(typingUntil!.getTime()).toBeGreaterThanOrEqual(before + 3_000);
    expect(occurredAt).toEqual(typingUntil);
    expect((await startsOf(messageId)).at(-1)).toBe(typingUntil!.getTime());
    // A job that comes early waits for the end of the typing.
    await sender([phone], pace).send(messageId, false);
    expect(channel.attempts).toEqual([]);

    await db
      .update(messages)
      .set({ typingUntil: new Date(Date.now() - 100) })
      .where(eq(messages.id, messageId));
    await sender([phone], pace).send(messageId, false);

    expect(channel.sent.map((message) => message.messageId)).toEqual([messageId]);
    expect(channel.prepared).toHaveLength(1);
  });

  it('sends even when the typing could not be shown, and logs no text of it', async () => {
    const phone = numberOf();
    const messageId = await aiReply(phone, await conversationWith(phone));
    channel.beforePrepare = () => Promise.reject(new Error(`chat ${phone}@c.us: no`));
    const pace: SendPace = {
      ...UNLIMITED,
      typing: { minMs: 500, perCharMs: 0, maxMs: 500, jitterMs: 0 },
    };

    await sender([phone], pace).send(messageId, false);

    expect(channel.sent).toHaveLength(1);
    expect(lines.find((line) => line.message === 'message typing not shown')).toEqual({
      message: 'message typing not shown',
      fields: { messageId, reason: 'Error' },
    });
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

Замените содержимое `apps/api/test/send-pace.int-spec.ts` целиком на:

```ts
import { inArray } from 'drizzle-orm';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, inject, it } from 'vitest';
import { nextSendAt, SEND_PACE, type SendPace, typingTime } from '../src/channels/send-pace.js';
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

  it('counts a reply being typed as gone out at the time it will go', async () => {
    const id = await conversation();
    const goesAt = new Date(NOW.getTime() + 3_000);
    await db.insert(messages).values({
      conversationId: id,
      channel: 'whatsapp',
      direction: 'out',
      author: 'ai',
      type: 'text',
      text: 'ответ',
      status: 'queued',
      typingUntil: goesAt,
      occurredAt: goesAt,
    });

    // The next reply of the conversation keeps its pause after the one being typed.
    expect(await next(id)).toEqual(new Date(goesAt.getTime() + 4_000));
  });

  it('types longer for a longer reply, within its bounds and with a random part', () => {
    expect(typingTime('да', PACE)).toBe(0);
    expect(typingTime('да', SEND_PACE, () => 0)).toBe(2_080);
    expect(typingTime('а'.repeat(1_000), SEND_PACE, () => 0)).toBe(8_000);
    expect(typingTime('да', SEND_PACE, () => 0.5)).toBe(2_830);
  });
});
```

Замените содержимое `apps/api/test/channel-pipeline.int-spec.ts` целиком на:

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

  it('sends a reply put in the queue, once, after showing typing', async () => {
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
    // Typing first, then the reply after the pause of typing, by a job of its own.
    expect(channel.prepared.filter((message) => message.messageId === messageId)).toHaveLength(1);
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

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `pnpm test`

Expected: FAIL. `Test Files  3 failed | 130 passed (133)` и `Tests  14 failed | 1852 passed (1866)`. В `message-sender.int-spec.ts` — одиннадцать тестов (три из них — новые: исход неизвестен, сторож только проваливает, сторож оставляет сообщение с возвращённой арендой): прежняя отправка не знает `numbers`, аренды, сторожа, неизвестного исхода и «печатает» (`expected [ undefined ] to deeply equal [ [ '9967…' ] ]`, `expected [ 17… ] to have a length of 2 but got 1`, `expected [ { …(4) } ] to deeply equal []`, `expected [] to have a length of 1 but got +0`), а `sends a message once when two attempts of it run at once` ждёт до таймаута (`Error: Test timed out in 15000ms.` — вторая попытка без аренды тоже доходит до канала и ждёт); в `send-pace.int-spec.ts` — два (`typingTime is not a function`, `expected null to deeply equal 2030-06-01T12:00:07.000Z`); в `channel-pipeline.int-spec.ts` — `sends a reply put in the queue, once, after showing typing` (`expected [] to have a length of 1 but got +0`).

- [ ] **Step 3: Написать реализацию**

Замените содержимое `apps/api/src/channels/channel-gateway.ts` целиком на:

```ts
import type { Readable } from 'node:stream';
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
 * message and shown in «Ошибки».
 */
export class ChannelSendError extends Error {
  override readonly name = 'ChannelSendError';

  constructor(
    reason: string,
    readonly retryable: boolean,
    /** The channel may have taken the message (no answer, a timeout, a 5xx): it is not sent again. */
    readonly outcomeUnknown = false,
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
   * What the event means; none for an event that changes nothing. Reads the payload only — no
   * call outside the process. Throws ChannelEventShapeError for a form it does not read.
   */
  interpret(event: StoredChannelEvent): readonly ChannelUpdate[];
  /** A new id for an outgoing message, in the canonical form `messages.external_id` stores. */
  newMessageId(signal: AbortSignal): Promise<string>;
  /**
   * Shows the customer that a reply is coming (WhatsApp: the chat read, then "typing…"), before the
   * pause of typing; `send` ends it. Only a courtesy: message.send logs a failure and goes on.
   */
  prepare(message: OutgoingMessage, signal: AbortSignal): Promise<void>;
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

Замените содержимое `apps/api/src/channels/send-pace.ts` целиком на:

```ts
import { and, desc, eq, gt, inArray, isNotNull, max, or } from 'drizzle-orm';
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
 * values are tried on the test number and become settings of the «WhatsApp» group in part 6).
 */
export const SEND_PACE: SendPace = {
  perMinute: 6,
  perContactHour: 20,
  gapMs: 5_000,
  gapJitterMs: 5_000,
  // 2 s for a word, 8 s for a paragraph or more, and up to 1.5 s more at random.
  typing: { minMs: 2_000, perCharMs: 40, maxMs: 8_000, jitterMs: 1_500 },
};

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

Замените содержимое `apps/api/src/channels/message-sender.ts` целиком на:

```ts
import { Inject, Injectable } from '@nestjs/common';
import { and, eq, inArray, isNull, lt, sql } from 'drizzle-orm';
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
import { nextSendAt, type SendPace, typingTime } from './send-pace.js';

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

/** The pace message.send keeps (SEND_PACE; settings of the «WhatsApp» group in part 6). */
export const PACE_OF_SENDING = Symbol('PACE_OF_SENDING');

/** What the claim decided: type, send, wait, or nothing (the reason is logged). */
type Claim =
  | { type: OutgoingMessage }
  | { send: OutgoingMessage; typeFirst: boolean }
  | { skip: 'not-queued' | 'cancelled' | 'refused' | 'missing' | 'unknown-outcome' }
  | { deferred: Date };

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
 * 3. Typing: the first claim keeps the pace (SendPace: a later job if needed), marks the message
 *    typed until a moment (`typing_until`; it counts for the pace from now on) and puts the job of
 *    the send in the queue for that moment; then the channel shows "typing…". The worker never
 *    sleeps: a pause is the start time of a job.
 * 4. The send: the claim takes a lease (`sending_until`) — no other attempt sends the message
 *    until it ends, so two attempts that overlap (a job retried while it still runs, a second
 *    worker) send it once — and puts a guard job in the queue for when it ends. Outside the
 *    transaction the message is read once more (a manager who took the conversation a moment ago
 *    cancelled it), then sent, then `sent`. An attempt that ended without a word (the worker
 *    killed, the database gone between the send and the record) leaves its lease behind: the next
 *    claim — the retry, or the guard — fails the message instead of sending it a second time.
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
      })
      .from(messages)
      .where(and(eq(messages.id, messageId), eq(messages.direction, 'out')));
    if (message === undefined) {
      this.logger.warn({ messageId }, 'message not sent: no such outgoing message');
      return;
    }
    if (message.status !== 'queued') return;
    if (guard) {
      await this.#checkLease(messageId);
      return;
    }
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
      // An unknown outcome is a failure the manager must see: it is logged as `#fail` logs one.
      const log = claim.skip === 'unknown-outcome' ? 'warn' : 'info';
      this.logger[log]({ messageId, outcome: claim.skip }, 'message not sent');
      return;
    }
    if ('deferred' in claim) {
      this.logger.info({ messageId, until: claim.deferred.toISOString() }, 'message deferred');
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
      return;
    }
    try {
      await gateway.send(claim.send, deadline);
    } catch (error) {
      if (error instanceof ChannelSendError && error.outcomeUnknown) {
        // Sent or not, nobody knows: never sent a second time blindly (owner question 1).
        await this.#fail(messageId, UNKNOWN_OUTCOME);
        throw new TerminalJobError(error);
      }
      const lasting = error instanceof ChannelSendError && !error.retryable;
      if (lasting || lastAttempt) {
        await this.#fail(
          messageId,
          error instanceof ChannelSendError
            ? error.message
            : 'the channel did not take the message',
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
        .set({ status: 'cancelled', sendingUntil: null })
        .where(eq(messages.id, messageId));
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
    const numbers = await this.allowList.listedNumbers(conversation.channel, identities);
    if (numbers.length === 0) {
      await tx
        .update(messages)
        .set({
          status: 'failed',
          error: 'the contact is not on the allow-list',
          sendingUntil: null,
        })
        .where(eq(messages.id, messageId));
      return { skip: 'refused' };
    }
    const now = new Date();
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
      const deferred = await nextSendAt(tx, owner.conversationId, this.pace, now);
      if (deferred !== null) return this.#deferTo(tx, messageId, deferred);
      const typing = typingTime(outgoing.text, this.pace);
      const until = new Date(now.getTime() + typing);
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

Затем в `apps/api/src/worker/worker.module.ts` (остальное в файле не меняется; в задаче 7 файл заменяется целиком, и там эта строка уже такая) замените обработчик `message.send`: сторож (`guard: true` в данных задачи) не отправляет, а только проверяет аренду.

Замените в `apps/api/src/worker/worker.module.ts`:

```ts
    jobHandler(messageSendQueue, (job) =>
      channels.sender.send(job.data.messageId, isLastAttempt(job)),
    ),
```

на:

```ts
    jobHandler(messageSendQueue, (job) =>
      channels.sender.send(job.data.messageId, isLastAttempt(job), job.data.guard === true),
    ),
```

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `pnpm test`

Expected: PASS. `Test Files  133 passed (133)` и `Tests  1866 passed (1866)`.

- [ ] **Step 5: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Test Files  133 passed (133)` и `Tests  1866 passed (1866)`.

- [ ] **Step 6: Коммит**

```bash
git add apps/api/src apps/api/test
git commit -m "fix(channels): message.send sends once whatever runs at once — a lease, a guard, typing first, only the listed numbers" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Run: `git status --short`

Expected: пустой вывод.

### Task 4: Клиент WAHA, его адрес и ключ, конфигурация сессии

Вызовы API WAHA 2026.9.2, которые нужны платформе, переменные `WAHA_URL`, `WAHA_API_KEY`, `WAHA_WEBHOOK_URL` и конфигурация сессии в коде.

**Files:**
- Create: `apps/api/src/channels/whatsapp/waha-client.ts`, `apps/api/src/channels/whatsapp/waha-session-config.ts`
- Test: `apps/api/src/channels/whatsapp/waha-client.spec.ts`, `apps/api/src/channels/whatsapp/waha-session-config.spec.ts`; `apps/api/src/config/channel-config.spec.ts`, `apps/api/src/config/config.spec.ts` (весь файл каждый)
- Modify: `apps/api/src/config/config.ts` (весь файл: три переменные, проверка пары), `.env.example` (весь файл)

**Interfaces:**
- Consumes (часть 2): `WAHA_SESSION`, `WAHA_EVENTS` (`waha-intake.ts`), `describeError`, `Secret`.
- Produces: `WahaClient` (`session`, `createSession`, `updateSession`, `sessionAction`, `qr`, `newMessageId`, `sendSeen`, `startTyping`, `stopTyping`, `sendText`, `presence`, `lidOf`, `hasMessageBefore`, `mediaUrlOf`, `file`), `WahaCallError` (`operation`, `status`), `WAHA_SESSION_STATUSES`, `WahaSessionStatus`, `WahaSessionConfig`; `wahaSessionConfig({ url, hmacKey })`, `WAHA_DEVICE_NAME`; `AppConfig.WAHA_URL?`, `WAHA_API_KEY?: Secret`, `WAHA_WEBHOOK_URL`.

- [ ] **Step 1: Написать падающие тесты**

Создайте `apps/api/src/channels/whatsapp/waha-client.spec.ts`:

```ts
import { text } from 'node:stream/consumers';
import { describe, expect, it } from 'vitest';
import { Secret } from '../../config/secret.js';
import { WahaCallError, WahaClient } from './waha-client.js';

const BASE = 'http://waha:3000';
const KEY = 'test-waha-api-key-0123456789abcdef01234';
const NUMBER = '996555000001';
const signal = AbortSignal.timeout(5_000);

interface Seen {
  method: string;
  url: string;
  headers: Record<string, string>;
  body: unknown;
}

/** WAHA as a function: answers each request with what `answer` gives, and records it. */
function fakeWaha(answer: (request: Seen) => Response | Promise<Response>) {
  const seen: Seen[] = [];
  const fetchStub = (async (input: string | URL | Request, init: RequestInit = {}) => {
    const request: Seen = {
      method: init.method ?? 'GET',
      url: input instanceof Request ? input.url : input.toString(),
      headers: Object.fromEntries(new Headers(init.headers).entries()),
      body: typeof init.body === 'string' ? (JSON.parse(init.body) as unknown) : undefined,
    };
    seen.push(request);
    return answer(request);
  }) as typeof fetch;
  const client = new WahaClient({ baseUrl: BASE, apiKey: new Secret(KEY), fetch: fetchStub });
  return { client, seen };
}
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

/** What a call threw. */
async function failure(work: Promise<unknown>): Promise<Error> {
  try {
    await work;
  } catch (error) {
    return error as Error;
  }
  throw new Error('the call succeeded');
}

describe('the WAHA client', () => {
  it('sends the key in the header, never in the address', async () => {
    const { client, seen } = fakeWaha(() => json({ name: 'default', status: 'WORKING' }));

    expect(await client.session(signal)).toEqual({ status: 'WORKING' });

    expect(seen).toEqual([
      {
        method: 'GET',
        url: `${BASE}/api/sessions/default`,
        headers: { 'x-api-key': KEY, accept: 'application/json' },
        body: undefined,
      },
    ]);
  });

  it('gives null for a session WAHA does not have', async () => {
    const { client } = fakeWaha(() => json({ statusCode: 404 }, 404));

    expect(await client.session(signal)).toBeNull();
  });

  it('creates the session with its configuration and starts it', async () => {
    const { client, seen } = fakeWaha(() => json({ name: 'default', status: 'STARTING' }, 201));

    await client.createSession({ client: { deviceName: 'Amin' } }, signal);

    expect(seen[0]).toMatchObject({
      method: 'POST',
      url: `${BASE}/api/sessions`,
      headers: { 'content-type': 'application/json' },
      body: { name: 'default', start: true, config: { client: { deviceName: 'Amin' } } },
    });
  });

  it.each(['start', 'restart', 'stop', 'logout'] as const)(
    'asks the session to %s',
    async (action) => {
      const { client, seen } = fakeWaha(() => json({ name: 'default', status: 'STOPPED' }, 201));

      await client.sessionAction(action, signal);

      expect(seen[0]).toMatchObject({
        method: 'POST',
        url: `${BASE}/api/sessions/default/${action}`,
      });
    },
  );

  it('asks for the QR code as an image in JSON', async () => {
    const { client, seen } = fakeWaha(() => json({ mimetype: 'image/png', data: 'iVBORw0KGgo=' }));

    expect(await client.qr(signal)).toEqual({ mimeType: 'image/png', data: 'iVBORw0KGgo=' });
    expect(seen[0]!.url).toBe(`${BASE}/api/default/auth/qr?format=image`);
  });

  it('sends a text with the id it was given, to the chat it was given', async () => {
    const { client, seen } = fakeWaha(() => json({ id: `true_${NUMBER}@c.us_3EB0AA` }, 201));

    await client.sendText({ chatId: `${NUMBER}@c.us`, text: 'Здравствуйте', id: '3EB0AA' }, signal);

    expect(seen[0]).toMatchObject({
      method: 'POST',
      url: `${BASE}/api/sendText`,
      body: { session: 'default', chatId: `${NUMBER}@c.us`, text: 'Здравствуйте', id: '3EB0AA' },
    });
  });

  it('marks the chat read, types, stops and goes offline with the calls of the OpenAPI', async () => {
    const { client, seen } = fakeWaha(() => new Response(null, { status: 201 }));
    const chatId = `${NUMBER}@c.us`;

    await client.sendSeen(chatId, signal);
    await client.startTyping(chatId, signal);
    await client.stopTyping(chatId, signal);
    await client.presence('offline', signal);

    expect(seen.map((request) => [request.method, request.url, request.body])).toEqual([
      ['POST', `${BASE}/api/sendSeen`, { session: 'default', chatId }],
      ['POST', `${BASE}/api/startTyping`, { session: 'default', chatId }],
      ['POST', `${BASE}/api/stopTyping`, { session: 'default', chatId }],
      ['POST', `${BASE}/api/default/presence`, { presence: 'offline' }],
    ]);
  });

  it('reads the LID of a number as its digits, and null when WAHA knows none', async () => {
    const answers = [
      json({ lid: '123456789012345@lid', pn: `${NUMBER}@c.us` }),
      json({ lid: null, pn: `${NUMBER}@c.us` }),
      json({ statusCode: 404 }, 404),
    ];
    const { client, seen } = fakeWaha(() => answers.shift()!);

    expect(await client.lidOf(NUMBER, signal)).toBe('123456789012345');
    expect(await client.lidOf(NUMBER, signal)).toBeNull();
    expect(await client.lidOf(NUMBER, signal)).toBeNull();
    expect(seen[0]!.url).toBe(`${BASE}/api/default/lids/pn/${NUMBER}%40c.us`);
  });

  it('asks for one message of a chat before a moment, reading none of it', async () => {
    const answers = [json([{ id: 'false_x', body: 'старое' }]), json([])];
    const { client, seen } = fakeWaha(() => answers.shift()!);
    const before = new Date('2026-10-10T08:00:00.000Z');

    expect(await client.hasMessageBefore(`${NUMBER}@c.us`, before, signal)).toBe(true);
    expect(await client.hasMessageBefore(`${NUMBER}@c.us`, before, signal)).toBe(false);
    const url = new URL(seen[0]!.url);
    expect(url.pathname).toBe(`/api/default/chats/${NUMBER}%40c.us/messages`);
    expect(Object.fromEntries(url.searchParams)).toEqual({
      limit: '1',
      downloadMedia: 'false',
      'filter.timestamp.lte': String(before.getTime() / 1000),
    });
  });

  it('keeps a chat id in its own part of the address, whatever it holds', async () => {
    const { client, seen } = fakeWaha(() => json({ hasMedia: true, media: null }));

    expect(await client.mediaUrlOf('../../sessions?x=1', '3EB0/../AA', signal)).toBeNull();
    expect(new URL(seen[0]!.url).pathname).toBe(
      '/api/default/chats/..%2F..%2Fsessions%3Fx%3D1/messages/3EB0%2F..%2FAA',
    );
  });

  it('streams a file of WAHA, with its type and size', async () => {
    const { client } = fakeWaha(
      () =>
        new Response('the photo', {
          status: 200,
          headers: { 'content-type': 'image/jpeg', 'content-length': '9' },
        }),
    );

    const file = await client.file(`${BASE}/api/files/default/3EB0AA.jpeg`, signal);

    expect(file).toMatchObject({ mimeType: 'image/jpeg', size: 9 });
    expect(await text(file!.stream)).toBe('the photo');
  });

  it.each([
    ['another host', 'http://evil.example/api/files/x.jpeg'],
    ['another path of WAHA', `${BASE}/api/server/environment`],
    ['not an address', 'files/x.jpeg'],
  ])('never sends the key to %s', async (_name, url) => {
    const { client, seen } = fakeWaha(() => new Response('x'));

    const error = await failure(client.file(url, signal));

    expect(error).toBeInstanceOf(WahaCallError);
    expect(seen).toEqual([]);
  });

  it('names the operation and the status only, never the address, the body or the key', async () => {
    const { client } = fakeWaha(() =>
      json({ message: `chat ${NUMBER}@c.us not found`, key: KEY }, 500),
    );

    const error = await failure(
      client.sendText({ chatId: `${NUMBER}@c.us`, text: 'Здравствуйте', id: '3EB0AA' }, signal),
    );

    expect(error).toBeInstanceOf(WahaCallError);
    expect(error.message).toBe('WAHA could not send the message: HTTP 500');
    expect((error as WahaCallError).status).toBe(500);
  });

  it('names the error only when WAHA did not answer, nor when its answer has another form', async () => {
    const down = fakeWaha(() => Promise.reject(new TypeError(`fetch failed ${BASE} ${NUMBER}`)));
    const odd = fakeWaha(() => json({ status: 'SLEEPING', name: NUMBER }));

    const errors = [
      await failure(down.client.newMessageId(signal)),
      await failure(odd.client.session(signal)),
    ];

    expect(errors.map((error) => error.message)).toEqual([
      'WAHA could not give a message id: TypeError',
      'WAHA could not read the session: Error',
    ]);
    for (const error of errors) {
      expect(error.message).not.toContain(NUMBER);
      expect(error.message).not.toContain('waha:3000');
    }
  });
});
```

Создайте `apps/api/src/channels/whatsapp/waha-session-config.spec.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { Secret } from '../../config/secret.js';
import { WAHA_EVENTS } from './waha-intake.js';
import { wahaSessionConfig } from './waha-session-config.js';

const KEY = 'test-webhook-key-0123456789abcdef0123';

describe('the configuration of the WAHA session', () => {
  const config = wahaSessionConfig({
    url: 'http://web:3000/api/webhooks/whatsapp',
    hmacKey: new Secret(KEY),
  });

  it('keeps statuses, groups, channels and broadcast lists away from the webhook', () => {
    expect(config['ignore']).toEqual({
      status: true,
      groups: true,
      channels: true,
      broadcast: true,
    });
  });

  it('signs one webhook to the web service with the events the intake reads, retried', () => {
    expect(config['webhooks']).toEqual([
      {
        url: 'http://web:3000/api/webhooks/whatsapp',
        events: [
          'message.any',
          'message.ack',
          'message.edited',
          'message.revoked',
          'message.reaction',
          'session.status',
        ],
        hmac: { key: KEY },
        retries: { policy: 'exponential', delaySeconds: 2, attempts: 5 },
      },
    ]);
    expect((config['webhooks'] as { events: string[] }[])[0]!.events).toEqual([...WAHA_EVENTS]);
  });

  it('names the device after the platform and keeps no address book, groups nor labels', () => {
    expect(config['client']).toEqual({ deviceName: 'Amin', browserName: 'Chrome' });
    expect(config['gows']).toEqual({
      storage: { messages: true, chats: true, contacts: false, groups: false, labels: false },
    });
  });

  it('carries no metadata: WAHA would repeat it in every webhook', () => {
    expect(Object.keys(config).sort()).toEqual(['client', 'gows', 'ignore', 'webhooks']);
  });
});
```

Замените содержимое `apps/api/src/config/channel-config.spec.ts` целиком на:

```ts
import { describe, expect, it } from 'vitest';
import { loadConfig } from './config.js';
import { Secret } from './secret.js';

const DATABASE_URL = 'postgres://amin:amin@127.0.0.1:55432/amin';
const KEY = 'test-webhook-key-0123456789abcdef0123';
const API_KEY = 'test-waha-api-key-0123456789abcdef01234';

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

  it('leaves WAHA unconfigured by default, its webhooks going to the web service', () => {
    const config = loadConfig({ DATABASE_URL, WAHA_URL: '', WAHA_API_KEY: '' });

    expect(config.WAHA_URL).toBeUndefined();
    expect(config.WAHA_API_KEY).toBeUndefined();
    expect(config.WAHA_WEBHOOK_URL).toBe('http://web:3000/api/webhooks/whatsapp');
  });

  it('takes the address of WAHA as its origin, and its key as a secret', () => {
    const config = loadConfig({
      DATABASE_URL,
      WAHA_URL: 'http://waha:3000/',
      WAHA_API_KEY: API_KEY,
    });

    expect(config.WAHA_URL).toBe('http://waha:3000');
    expect(config.WAHA_API_KEY?.reveal()).toBe(API_KEY);
    expect(JSON.stringify(config)).not.toContain(API_KEY);
  });

  it.each([
    ['a path', 'http://waha:3000/api'],
    ['credentials', 'http://admin:secret@waha:3000'],
    ['a query', 'http://waha:3000/?x-api-key=1'],
    ['another scheme', 'ftp://waha:3000'],
  ])('refuses an address of WAHA with %s', (_name, value) => {
    expect(() => loadConfig({ DATABASE_URL, WAHA_URL: value, WAHA_API_KEY: API_KEY })).toThrow(
      /WAHA_URL/,
    );
  });

  it.each([
    ['WAHA_URL', { WAHA_URL: 'http://waha:3000' }, 'WAHA_API_KEY'],
    ['WAHA_API_KEY', { WAHA_API_KEY: API_KEY }, 'WAHA_URL'],
  ])('refuses %s without the other, naming it and showing no key', (_name, env, missing) => {
    let message = '';
    try {
      loadConfig({ DATABASE_URL, ...env });
    } catch (error) {
      message = (error as Error).message;
    }

    expect(message).toContain(missing);
    expect(message).not.toContain(API_KEY);
  });

  it('refuses a short key of WAHA without showing it', () => {
    let message = '';
    try {
      loadConfig({ DATABASE_URL, WAHA_URL: 'http://waha:3000', WAHA_API_KEY: 'short' });
    } catch (error) {
      message = (error as Error).message;
    }

    expect(message).toContain('WAHA_API_KEY');
    expect(message).not.toContain('short');
  });
});
```

Замените содержимое `apps/api/src/config/config.spec.ts` целиком на:

```ts
import { inspect } from 'node:util';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ConfigValidationError, loadConfig, loadConfigOrExit } from './config.js';

/** The one variable without a default; every test that expects success sets it. */
const DATABASE_URL = 'postgres://amin:amin@127.0.0.1:55432/amin';

describe('loadConfig', () => {
  it('applies defaults when only the required variable is set', () => {
    expect(loadConfig({ DATABASE_URL })).toEqual({
      NODE_ENV: 'production',
      HOST: '127.0.0.1',
      PORT: 3000,
      LOG_LEVEL: 'info',
      WORKER_HEARTBEAT_MS: 15_000,
      DATABASE_URL,
      DATABASE_POOL_MAX: 10,
      AMIN_RELEASE_CHECK: false,
      WAHA_WEBHOOK_URL: 'http://web:3000/api/webhooks/whatsapp',
      suppliers: new Map(),
    });
  });

  it('reads values from the environment and converts numbers', () => {
    const config = loadConfig({
      NODE_ENV: 'development',
      HOST: '0.0.0.0',
      PORT: '8080',
      LOG_LEVEL: 'debug',
      WORKER_HEARTBEAT_MS: '5000',
      DATABASE_URL: 'postgresql://user:pass@db.internal:5432/amin?sslmode=require',
      DATABASE_POOL_MAX: '4',
    });

    expect(config).toEqual({
      NODE_ENV: 'development',
      HOST: '0.0.0.0',
      PORT: 8080,
      LOG_LEVEL: 'debug',
      WORKER_HEARTBEAT_MS: 5000,
      DATABASE_URL: 'postgresql://user:pass@db.internal:5432/amin?sslmode=require',
      DATABASE_POOL_MAX: 4,
      AMIN_RELEASE_CHECK: false,
      WAHA_WEBHOOK_URL: 'http://web:3000/api/webhooks/whatsapp',
      suppliers: new Map(),
    });
  });

  it('reads the release check flag: 1 is on; unset, empty and 0 are off', () => {
    expect(loadConfig({ DATABASE_URL, AMIN_RELEASE_CHECK: '1' }).AMIN_RELEASE_CHECK).toBe(true);
    expect(loadConfig({ DATABASE_URL, AMIN_RELEASE_CHECK: '0' }).AMIN_RELEASE_CHECK).toBe(false);
    expect(loadConfig({ DATABASE_URL, AMIN_RELEASE_CHECK: '' }).AMIN_RELEASE_CHECK).toBe(false);
    expect(loadConfig({ DATABASE_URL }).AMIN_RELEASE_CHECK).toBe(false);
  });

  it.each(['true', 'yes', '2'])('rejects the release check flag %s', (value) => {
    expect(() => loadConfig({ DATABASE_URL, AMIN_RELEASE_CHECK: value })).toThrow(
      /AMIN_RELEASE_CHECK/,
    );
  });

  it('takes the admin bundle directory when set and rejects an empty one', () => {
    expect(loadConfig({ DATABASE_URL, ADMIN_DIST_DIR: '/srv/admin' })).toMatchObject({
      ADMIN_DIST_DIR: '/srv/admin',
    });
    expect(loadConfig({ DATABASE_URL }).ADMIN_DIST_DIR).toBeUndefined();
    expect(() => loadConfig({ DATABASE_URL, ADMIN_DIST_DIR: '' })).toThrow(ConfigValidationError);
  });

  it('takes the heartbeat file path when set and rejects an empty one', () => {
    expect(loadConfig({ DATABASE_URL, WORKER_HEARTBEAT_FILE: '/run/amin/alive' })).toMatchObject({
      WORKER_HEARTBEAT_FILE: '/run/amin/alive',
    });
    expect(loadConfig({ DATABASE_URL }).WORKER_HEARTBEAT_FILE).toBeUndefined();
    expect(() => loadConfig({ DATABASE_URL, WORKER_HEARTBEAT_FILE: '' })).toThrow(
      ConfigValidationError,
    );
  });

  it('ignores variables it does not know and leaves the input untouched', () => {
    const env = {
      DATABASE_URL,
      PORT: '3001',
      PATH: '/usr/bin',
      SUPPLIER_1_XMLGATE_TOKEN: 'fake-xml',
    };

    const config = loadConfig(env);

    expect(config).not.toHaveProperty('PATH');
    expect(config).not.toHaveProperty('SUPPLIER_1_XMLGATE_TOKEN');
    expect(config.suppliers.size).toBe(0);
    expect(env).toEqual({
      DATABASE_URL,
      PORT: '3001',
      PATH: '/usr/bin',
      SUPPLIER_1_XMLGATE_TOKEN: 'fake-xml',
    });
  });

  it('names every invalid variable in one error', () => {
    const load = () => loadConfig({ NODE_ENV: 'prod', PORT: 'abc', LOG_LEVEL: 'loud' });

    expect(load).toThrow(ConfigValidationError);
    expect(load).toThrow(/NODE_ENV/);
    expect(load).toThrow(/PORT/);
    expect(load).toThrow(/LOG_LEVEL/);
    expect(load).toThrow(/DATABASE_URL/);
  });

  it.each(['0', '65536', '-1', '80.5', ''])('rejects PORT=%j', (port) => {
    expect(() => loadConfig({ DATABASE_URL, PORT: port })).toThrow(/PORT/);
  });

  it('rejects an empty HOST', () => {
    expect(() => loadConfig({ DATABASE_URL, HOST: '' })).toThrow(/HOST/);
  });

  it.each(['0', '-5', '1.5', 'soon', '', '999', '3600001'])(
    'rejects WORKER_HEARTBEAT_MS=%j',
    (value) => {
      expect(() => loadConfig({ DATABASE_URL, WORKER_HEARTBEAT_MS: value })).toThrow(
        /WORKER_HEARTBEAT_MS/,
      );
    },
  );

  it.each([
    ['1000', 1000],
    ['3600000', 3_600_000],
  ])('accepts WORKER_HEARTBEAT_MS=%j, the edge of the allowed range', (value, expected) => {
    expect(loadConfig({ DATABASE_URL, WORKER_HEARTBEAT_MS: value }).WORKER_HEARTBEAT_MS).toBe(
      expected,
    );
  });

  it('requires DATABASE_URL', () => {
    expect(() => loadConfig({})).toThrow(/DATABASE_URL/);
  });

  it.each([
    '',
    'amin',
    'mysql://amin@127.0.0.1/amin',
    'postgres://',
    'postgres://with space',
    'postgres://[::1',
  ])('rejects DATABASE_URL=%j', (value) => {
    expect(() => loadConfig({ DATABASE_URL: value })).toThrow(/DATABASE_URL/);
  });

  it.each(['0', '101', '2.5', 'many', ''])('rejects DATABASE_POOL_MAX=%j', (value) => {
    expect(() => loadConfig({ DATABASE_URL, DATABASE_POOL_MAX: value })).toThrow(
      /DATABASE_POOL_MAX/,
    );
  });
});

describe('loadConfig: supplier credentials', () => {
  /** Recognisable in any output it leaks into. */
  const TOKEN = 'fake-token-LEAKCHECK-1';
  const BASE_URL = 'https://samo.example.test/samo';

  /** The message of the ConfigValidationError the environment produces. */
  function failure(env: NodeJS.ProcessEnv): string {
    try {
      loadConfig({ DATABASE_URL, ...env });
    } catch (error) {
      expect(error).toBeInstanceOf(ConfigValidationError);
      return (error as Error).message;
    }
    throw new Error('the environment was accepted');
  }

  it('takes a supplier whose address and token are both set, by its number', () => {
    const config = loadConfig({
      DATABASE_URL,
      SUPPLIER_2_BASE_URL: BASE_URL,
      SUPPLIER_2_API_TOKEN: TOKEN,
      SUPPLIER_9_BASE_URL: 'https://10.0.0.5:8443',
      SUPPLIER_9_API_TOKEN: 'fake-other-token',
    });

    expect([...config.suppliers.keys()]).toEqual([2, 9]);
    expect(config.suppliers.get(2)?.baseUrl).toBe(BASE_URL);
    expect(config.suppliers.get(2)?.token.reveal()).toBe(TOKEN);
    expect(config.suppliers.get(9)?.baseUrl).toBe('https://10.0.0.5:8443');
  });

  it.each([
    ['https://online.kz.kompastour.com/', 'https://online.kz.kompastour.com'],
    ['https://booking.crystalbay.com', 'https://booking.crystalbay.com'],
    ['HTTPS://Samo.Example.TEST:443/samo//', 'https://samo.example.test/samo'],
    ['http://127.0.0.1:1234/samo', 'http://127.0.0.1:1234/samo'],
    ['http://localhost:1234/', 'http://localhost:1234'],
    ['http://[::1]:1234/samo', 'http://[::1]:1234/samo'],
  ])('keeps the address %j as %j, without the trailing slash', (value, expected) => {
    const config = loadConfig({
      DATABASE_URL,
      SUPPLIER_1_BASE_URL: value,
      SUPPLIER_1_API_TOKEN: TOKEN,
    });

    expect(config.suppliers.get(1)?.baseUrl).toBe(expected);
  });

  it('treats an empty variable as unset: the supplier is simply not configured', () => {
    const config = loadConfig({ DATABASE_URL, SUPPLIER_1_BASE_URL: '', SUPPLIER_1_API_TOKEN: '' });

    expect(config.suppliers.size).toBe(0);
  });

  it('ignores the XML Gate token', () => {
    const config = loadConfig({ DATABASE_URL, SUPPLIER_1_XMLGATE_TOKEN: TOKEN });

    expect(config.suppliers.size).toBe(0);
  });

  it('refuses an address without its token, and a token without its address', () => {
    const message = failure({
      SUPPLIER_1_BASE_URL: BASE_URL,
      SUPPLIER_2_API_TOKEN: TOKEN,
    });

    expect(message).toMatch(
      /must be set together with SUPPLIER_1_BASE_URL[\s\S]*at SUPPLIER_1_API_TOKEN/,
    );
    expect(message).toMatch(
      /must be set together with SUPPLIER_2_API_TOKEN[\s\S]*at SUPPLIER_2_BASE_URL/,
    );
    expect(message).not.toContain(TOKEN);
    expect(message).not.toContain('samo.example.test');
  });

  it.each([
    'samo.example.test/samo',
    '/samo',
    'ftp://samo.example.test/samo',
    'http://samo.example.test/LEAKCHECK',
    'http://10.0.0.5:8080/LEAKCHECK',
    'https://user:LEAKCHECK@samo.example.test/samo',
    'https://samo.example.test/samo?LEAKCHECK=1',
    'https://samo.example.test/samo?',
    'https://samo.example.test/samo#LEAKCHECK',
    'https://samo.example.test/LEAK CHECK',
    ' https://samo.example.test/LEAKCHECK',
    'https://',
  ])('refuses the address %j, naming the variable but not the value', (value) => {
    const message = failure({ SUPPLIER_3_BASE_URL: value, SUPPLIER_3_API_TOKEN: TOKEN });

    expect(message).toMatch(
      /must be an https:\/\/ URL \(http:\/\/ only for localhost\) without credentials, query or fragment[\s\S]*at SUPPLIER_3_BASE_URL/,
    );
    expect(message).not.toContain('LEAK');
    expect(message).not.toContain(TOKEN);
  });

  it.each([
    'https://samo.example.test/LEAKCHECK/export/default.php',
    'https://samo.example.test/LEAKCHECK/export/default.php/',
    'https://samo.example.test/LEAKCHECK/Export/Default.PHP',
    'http://127.0.0.1:1234/LEAKCHECK/export/default.php',
  ])('refuses the address %j, which would double the path the client adds', (value) => {
    const message = failure({ SUPPLIER_5_BASE_URL: value, SUPPLIER_5_API_TOKEN: TOKEN });

    expect(message).toMatch(
      /must not end in \/export\/default\.php: the client adds it[\s\S]*at SUPPLIER_5_BASE_URL/,
    );
    expect(message).not.toContain('LEAK');
    expect(message).not.toContain(TOKEN);
  });

  it('keeps an address whose path only mentions export elsewhere', () => {
    const config = loadConfig({
      DATABASE_URL,
      SUPPLIER_1_BASE_URL: 'https://samo.example.test/export/samo',
      SUPPLIER_1_API_TOKEN: TOKEN,
    });

    expect(config.suppliers.get(1)?.baseUrl).toBe('https://samo.example.test/export/samo');
  });

  it.each(['LEAKCHECK token', ' LEAKCHECK', 'LEAKCHECK\n', 'LEAK\tCHECK'])(
    'refuses the token %j, naming the variable but not the value',
    (token) => {
      const message = failure({ SUPPLIER_4_BASE_URL: BASE_URL, SUPPLIER_4_API_TOKEN: token });

      expect(message).toMatch(/must not contain whitespace[\s\S]*at SUPPLIER_4_API_TOKEN/);
      expect(message).not.toContain('LEAK');
    },
  );

  it('reports supplier problems together with the other variables', () => {
    const message = failure({ PORT: 'abc', SUPPLIER_1_API_TOKEN: TOKEN });

    expect(message).toMatch(/PORT/);
    expect(message).toMatch(/SUPPLIER_1_BASE_URL/);
  });

  it('never shows the token when the configuration is printed or serialized', () => {
    const config = loadConfig({
      DATABASE_URL,
      SUPPLIER_1_BASE_URL: BASE_URL,
      SUPPLIER_1_API_TOKEN: TOKEN,
    });
    const credentials = config.suppliers.get(1)!;

    expect(JSON.stringify({ ...credentials })).not.toContain(TOKEN);
    expect(inspect(config, { depth: 10 })).not.toContain(TOKEN);
    expect(String(credentials.token)).toBe('[redacted]');
    expect(JSON.stringify(credentials.token)).toBe('"[redacted]"');
  });
});

describe('loadConfigOrExit', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('returns the config when the environment is valid', () => {
    expect(loadConfigOrExit({ DATABASE_URL, PORT: '4000' }).PORT).toBe(4000);
  });

  it('prints the problem to stderr and exits with code 1 when it is not', () => {
    const exit = vi.spyOn(process, 'exit').mockImplementation(() => {
      throw new Error('process.exit called');
    });
    const stderr = vi.spyOn(process.stderr, 'write').mockReturnValue(true);

    expect(() => loadConfigOrExit({ DATABASE_URL, PORT: 'abc' })).toThrow('process.exit called');

    expect(exit).toHaveBeenCalledWith(1);
    expect(stderr).toHaveBeenCalledTimes(1);
    expect(stderr.mock.calls[0]?.[0]).toMatch(/Invalid environment configuration:[\s\S]*PORT/);
  });

  it('names a bad supplier variable on stderr without its value', () => {
    vi.spyOn(process, 'exit').mockImplementation(() => {
      throw new Error('process.exit called');
    });
    const stderr = vi.spyOn(process.stderr, 'write').mockReturnValue(true);

    expect(() =>
      loadConfigOrExit({
        DATABASE_URL,
        SUPPLIER_1_BASE_URL: 'https://samo.example.test',
        SUPPLIER_1_API_TOKEN: 'fake LEAKCHECK',
      }),
    ).toThrow('process.exit called');

    expect(stderr.mock.calls[0]?.[0]).toMatch(/SUPPLIER_1_API_TOKEN/);
    expect(stderr.mock.calls[0]?.[0]).not.toMatch(/LEAKCHECK/);
  });
});
```

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `pnpm test`

Expected: FAIL. `Test Files  4 failed | 131 passed (135)` и `Tests  11 failed | 1864 passed (1875)`. `waha-client.spec.ts` и `waha-session-config.spec.ts` не загружаются (`Cannot find module './waha-client.js'`, `Cannot find module './waha-session-config.js'`); в `channel-config.spec.ts` — семь тестов (переменных нет: `expected undefined to be 'http://web:3000/api/webhooks/whatsapp'`, `expected undefined to be 'http://waha:3000'`, `expected [Function] to throw an error`, `expected '' to contain 'WAHA_URL'`, `expected '' to contain 'WAHA_API_KEY'`), в `config.spec.ts` — два (`expected { NODE_ENV: 'production', …(8) } to deeply equal { NODE_ENV: 'production', …(9) }`).

- [ ] **Step 3: Написать реализацию**

Создайте `apps/api/src/channels/whatsapp/waha-client.ts`:

```ts
import { Readable } from 'node:stream';
import type { ReadableStream as WebReadableStream } from 'node:stream/web';
import * as z from 'zod';
import type { Secret } from '../../config/secret.js';
import { describeError } from '../../conversations/data-error.js';
import { WAHA_SESSION } from './waha-intake.js';

/**
 * The states of a WAHA session (OpenAPI 2026.9.2, `SessionInfo.status`). PASSKEY_* — pairing by a
 * passkey, which the platform does not use, but must recognise.
 */
export const WAHA_SESSION_STATUSES = [
  'STOPPED',
  'STARTING',
  'SCAN_QR_CODE',
  'PASSKEY_REQUIRED',
  'PASSKEY_CONFIRMATION_REQUIRED',
  'WORKING',
  'FAILED',
] as const;
export type WahaSessionStatus = (typeof WAHA_SESSION_STATUSES)[number];

/** The session as WAHA describes it: only what the platform reads. */
const SessionInfoSchema = z.looseObject({
  name: z.string(),
  status: z.enum(WAHA_SESSION_STATUSES),
});
const SessionDtoSchema = SessionInfoSchema;
const NewMessageIdSchema = z.looseObject({ id: z.string().min(1).max(200) });
const Base64FileSchema = z.looseObject({
  mimetype: z.string().max(100),
  data: z.string().max(1_000_000),
});
const LidSchema = z.looseObject({
  lid: z.string().max(200).nullish(),
  pn: z.string().max(200).nullish(),
});
const MessageListSchema = z.array(z.unknown()).max(100);
/** A message as WAHA gives it on request: only the file of it is read here. */
const MessageWithMediaSchema = z.looseObject({
  hasMedia: z.boolean(),
  media: z
    .looseObject({
      url: z.string().max(2_000).nullish(),
      mimetype: z.string().max(200).nullish(),
    })
    .nullish(),
});

/** The configuration of the session the platform writes (`SessionConfig` of the OpenAPI). */
export interface WahaSessionConfig {
  [field: string]: unknown;
}

/**
 * A call to WAHA failed. The message names the operation and the HTTP status or the error's name
 * only — never the address (it names the chat), the body, the key or WAHA's own text, which may
 * repeat them (stage 3, part 2: the gateway's errors are shown in «Ошибки»).
 */
export class WahaCallError extends Error {
  override readonly name = 'WahaCallError';

  constructor(
    readonly operation: string,
    /** The HTTP status WAHA answered with; undefined when it did not answer. */
    readonly status: number | undefined,
    cause?: unknown,
  ) {
    super(
      status === undefined
        ? `WAHA could not ${operation}: ${describeError(cause)}`
        : `WAHA could not ${operation}: HTTP ${status}`,
    );
  }
}

export interface WahaClientOptions {
  /** WAHA_URL: an origin, `http://waha:3000`. */
  baseUrl: string;
  apiKey: Secret;
  /** `fetch`, or a test's stand-in. */
  fetch?: typeof fetch;
}

interface Call {
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE';
  /** Path segments, each encoded on its own: a chat id never breaks out of its place. */
  path: readonly string[];
  query?: Record<string, string>;
  body?: unknown;
  signal: AbortSignal;
  /** WAHA answers 404 for a session, a LID or a message it does not have: null then. */
  notFound?: 'null';
}

/**
 * The few calls of WAHA's HTTP API (OpenAPI 2026.9.2) the platform makes, with the key in the
 * `X-Api-Key` header (never in an address). Every answer is checked against the documented fields
 * it is read for; anything else is a WahaCallError. No retry here: the jobs retry.
 */
export class WahaClient {
  readonly #baseUrl: string;
  readonly #apiKey: Secret;
  readonly #fetch: typeof fetch;

  constructor(options: WahaClientOptions) {
    this.#baseUrl = options.baseUrl;
    this.#apiKey = options.apiKey;
    this.#fetch = options.fetch ?? fetch;
  }

  /** The session, or null when WAHA has none of that name. */
  async session(signal: AbortSignal): Promise<{ status: WahaSessionStatus } | null> {
    const answer = await this.#json('read the session', SessionInfoSchema, {
      path: ['api', 'sessions', WAHA_SESSION],
      signal,
      notFound: 'null',
    });
    return answer === null ? null : { status: answer.status };
  }

  /** Creates the session with its configuration and starts it. */
  async createSession(config: WahaSessionConfig, signal: AbortSignal): Promise<void> {
    await this.#json('create the session', SessionDtoSchema, {
      method: 'POST',
      path: ['api', 'sessions'],
      body: { name: WAHA_SESSION, start: true, config },
      signal,
    });
  }

  /** Writes the configuration of the existing session (WAHA restarts a running one). */
  async updateSession(config: WahaSessionConfig, signal: AbortSignal): Promise<void> {
    await this.#json('update the session', SessionDtoSchema, {
      method: 'PUT',
      path: ['api', 'sessions', WAHA_SESSION],
      body: { config },
      signal,
    });
  }

  /** `start`, `restart`, `stop`, or `logout` (unlinks the number; the configuration stays). */
  async sessionAction(
    action: 'start' | 'restart' | 'stop' | 'logout',
    signal: AbortSignal,
  ): Promise<void> {
    await this.#json(`${action} the session`, SessionDtoSchema, {
      method: 'POST',
      path: ['api', 'sessions', WAHA_SESSION, action],
      signal,
    });
  }

  /** The QR code to pair the number, as a PNG in base64. */
  async qr(signal: AbortSignal): Promise<{ mimeType: string; data: string }> {
    const answer = await this.#json('give the QR code', Base64FileSchema, {
      path: ['api', WAHA_SESSION, 'auth', 'qr'],
      query: { format: 'image' },
      signal,
    });
    return { mimeType: answer.mimetype, data: answer.data };
  }

  /** A new id for a message we are about to send, as WAHA gives it. */
  async newMessageId(signal: AbortSignal): Promise<string> {
    const answer = await this.#json('give a message id', NewMessageIdSchema, {
      path: ['api', WAHA_SESSION, 'new-message-id'],
      signal,
    });
    return answer.id;
  }

  /** The chat read: the customer sees the blue ticks. */
  async sendSeen(chatId: string, signal: AbortSignal): Promise<void> {
    await this.#do('mark the chat read', {
      method: 'POST',
      path: ['api', 'sendSeen'],
      body: { session: WAHA_SESSION, chatId },
      signal,
    });
  }

  async startTyping(chatId: string, signal: AbortSignal): Promise<void> {
    await this.#do('start typing', {
      method: 'POST',
      path: ['api', 'startTyping'],
      body: { session: WAHA_SESSION, chatId },
      signal,
    });
  }

  async stopTyping(chatId: string, signal: AbortSignal): Promise<void> {
    await this.#do('stop typing', {
      method: 'POST',
      path: ['api', 'stopTyping'],
      body: { session: WAHA_SESSION, chatId },
      signal,
    });
  }

  /** Sends a text with the id given before (`id`): a repeat of it is the same message. */
  async sendText(
    message: { chatId: string; text: string; id: string },
    signal: AbortSignal,
  ): Promise<void> {
    await this.#do('send the message', {
      method: 'POST',
      path: ['api', 'sendText'],
      body: { session: WAHA_SESSION, chatId: message.chatId, text: message.text, id: message.id },
      signal,
    });
  }

  /** The account's presence: `offline` after a reply, so the phone keeps its notifications. */
  async presence(presence: 'offline', signal: AbortSignal): Promise<void> {
    await this.#do('set the presence', {
      method: 'POST',
      path: ['api', WAHA_SESSION, 'presence'],
      body: { presence },
      signal,
    });
  }

  /** The digits of the LID of a number, or null when WAHA does not know one. */
  async lidOf(number: string, signal: AbortSignal): Promise<string | null> {
    const answer = await this.#json('find the LID of a number', LidSchema, {
      path: ['api', WAHA_SESSION, 'lids', 'pn', `${number}@c.us`],
      signal,
      notFound: 'null',
    });
    const lid = answer?.lid ?? undefined;
    const digits = lid === undefined ? undefined : /^(\d{1,20})@lid$/.exec(lid)?.[1];
    return digits ?? null;
  }

  /**
   * Whether the chat (`<number>@c.us`, or `<lid>@lid`: GOWS stores some 1:1 chats under the LID)
   * has a message at or before `before` (seconds): the account talked to it before the platform
   * was connected. One message is asked for, none of it is read.
   */
  async hasMessageBefore(chatId: string, before: Date, signal: AbortSignal): Promise<boolean> {
    const answer = await this.#json('read the history of a chat', MessageListSchema, {
      path: ['api', WAHA_SESSION, 'chats', chatId, 'messages'],
      query: {
        limit: '1',
        downloadMedia: 'false',
        'filter.timestamp.lte': String(Math.floor(before.getTime() / 1000)),
      },
      signal,
    });
    return answer.length > 0;
  }

  /**
   * The address of the file of a message, WAHA downloading it for this request (automatic
   * downloads are off: deploy/compose.yaml). Null when WAHA has no such message or no file of it.
   */
  async mediaUrlOf(chatId: string, messageId: string, signal: AbortSignal): Promise<string | null> {
    const answer = await this.#json('fetch the file of a message', MessageWithMediaSchema, {
      path: ['api', WAHA_SESSION, 'chats', chatId, 'messages', messageId],
      query: { downloadMedia: 'true' },
      signal,
      notFound: 'null',
    });
    return answer?.media?.url ?? null;
  }

  /**
   * The file at an address WAHA gave, as a stream. Only WAHA's own files (`<WAHA_URL>/api/files/…`)
   * are fetched: the key goes with the request, so no other host ever gets it.
   */
  async file(
    url: string,
    signal: AbortSignal,
  ): Promise<{ stream: Readable; mimeType?: string; size?: number } | null> {
    const target = URL.canParse(url) ? new URL(url) : undefined;
    if (target?.origin !== this.#baseUrl || !target.pathname.startsWith('/api/files/')) {
      throw new WahaCallError('fetch a file it did not give', undefined, new Error('foreign'));
    }
    let response: Response;
    try {
      response = await this.#fetch(target, { headers: this.#headers(), signal });
    } catch (error) {
      throw new WahaCallError('fetch the file', undefined, error);
    }
    if (response.status === 404) {
      await response.body?.cancel();
      return null;
    }
    if (!response.ok || response.body === null) {
      await response.body?.cancel();
      throw new WahaCallError('fetch the file', response.status);
    }
    const length = Number(response.headers.get('content-length') ?? Number.NaN);
    return {
      stream: Readable.fromWeb(response.body as WebReadableStream<Uint8Array>),
      mimeType: response.headers.get('content-type') ?? undefined,
      size: Number.isSafeInteger(length) ? length : undefined,
    };
  }

  #headers(json = false): Record<string, string> {
    return {
      'x-api-key': this.#apiKey.reveal(),
      accept: 'application/json',
      ...(json ? { 'content-type': 'application/json' } : {}),
    };
  }

  async #json<T>(
    operation: string,
    schema: z.ZodType<T>,
    call: Call & { notFound: 'null' },
  ): Promise<T | null>;
  async #json<T>(operation: string, schema: z.ZodType<T>, call: Call): Promise<T>;
  async #json<T>(operation: string, schema: z.ZodType<T>, call: Call): Promise<T | null> {
    const response = await this.#call(operation, call);
    if (response === null) return null;
    let body: unknown;
    try {
      body = await response.json();
    } catch (error) {
      throw new WahaCallError(operation, undefined, error);
    }
    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      throw new WahaCallError(operation, undefined, new Error('an answer of another form'));
    }
    return parsed.data;
  }

  /** A call whose answer is not read: its body is let go. */
  async #do(operation: string, call: Call): Promise<void> {
    const response = await this.#call(operation, call);
    await response?.body?.cancel();
  }

  /** The response of a call that succeeded, or null for a 404 the caller expects. */
  async #call(operation: string, call: Call): Promise<Response | null> {
    const url = new URL(
      call.path.map((segment) => encodeURIComponent(segment)).join('/'),
      `${this.#baseUrl}/`,
    );
    for (const [name, value] of Object.entries(call.query ?? {})) {
      url.searchParams.set(name, value);
    }
    let response: Response;
    try {
      response = await this.#fetch(url, {
        method: call.method ?? 'GET',
        headers: this.#headers(call.body !== undefined),
        ...(call.body === undefined ? {} : { body: JSON.stringify(call.body) }),
        signal: call.signal,
      });
    } catch (error) {
      throw new WahaCallError(operation, undefined, error);
    }
    if (response.status === 404 && call.notFound === 'null') {
      await response.body?.cancel();
      return null;
    }
    if (!response.ok) {
      await response.body?.cancel();
      throw new WahaCallError(operation, response.status);
    }
    return response;
  }
}
```

Создайте `apps/api/src/channels/whatsapp/waha-session-config.ts`:

```ts
import type { Secret } from '../../config/secret.js';
import type { WahaSessionConfig } from './waha-client.js';
import { WAHA_EVENTS } from './waha-intake.js';

/**
 * How the linked device shows in the owner's WhatsApp («Связанные устройства»): `Chrome (Amin)`
 * instead of GOWS's own `Firefox (Ubuntu)`, so the owner knows which device is the platform.
 */
export const WAHA_DEVICE_NAME = 'Amin';

/**
 * The configuration of the session, written by the platform every time the «Каналы» section
 * starts it — never set by hand in WAHA's dashboard (stage 3 plan, section 3):
 *
 * - `ignore`: statuses, groups, channels and broadcast lists never reach the webhook — the first
 *   filter; the intake drops them itself as well (it does not rely on this one);
 * - `gows.storage`: GOWS keeps the messages and chats it needs for a file asked for later
 *   (automatic downloads are off), the history of a listed chat (`preexisting`) and the
 *   reconciliation (part 5). The address book (`contacts`), groups and labels are not kept: no
 *   code path of this part reads them (LIDs come from `lids/pn`; part 4 checks that it still
 *   answers with contacts off, and if it does not, turns `contacts` back on and records why);
 * - `webhooks`: one, to the web service over the internal network, with the events the intake
 *   reads, signed with WAHA_WEBHOOK_HMAC_KEY, retried by WAHA a few times (what is lost after them
 *   the reconciliation of part 5 brings back).
 */
export function wahaSessionConfig(webhook: { url: string; hmacKey: Secret }): WahaSessionConfig {
  return {
    client: { deviceName: WAHA_DEVICE_NAME, browserName: 'Chrome' },
    ignore: { status: true, groups: true, channels: true, broadcast: true },
    gows: {
      storage: { messages: true, chats: true, contacts: false, groups: false, labels: false },
    },
    webhooks: [
      {
        url: webhook.url,
        events: [...WAHA_EVENTS],
        hmac: { key: webhook.hmacKey.reveal() },
        retries: { policy: 'exponential', delaySeconds: 2, attempts: 5 },
      },
    ],
  };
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

Expected: PASS. `Test Files  135 passed (135)` и `Tests  1898 passed (1898)`.

- [ ] **Step 5: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Test Files  135 passed (135)` и `Tests  1898 passed (1898)`.

- [ ] **Step 6: Коммит**

```bash
git add apps/api/src .env.example
git commit -m "feat(whatsapp): the WAHA client, its address and key, and the configuration of the session in code" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Run: `git status --short`

Expected: пустой вывод.

### Task 5: События WAHA по OpenAPI

Что значит каждое событие WAHA для диалогов: клиент по номеру и LID, история до подключения не добавляется, `preexisting`, статусы, правки, удаления, реакции, «сессия работает». Конвейер части 2 принимает реакцию и `connected`, сообщает о клиентах с чужим LID.

**Files:**
- Create: `apps/api/src/channels/whatsapp/waha-events.ts`, `apps/api/src/channels/whatsapp/whatsapp-contacts.ts`
- Modify: `apps/api/src/channels/channel-gateway.ts` (весь файл: `reaction`, `connected`, асинхронный `interpret`, `connected?`), `apps/api/src/channels/channel-event-processor.ts` (весь файл), `apps/api/src/conversations/conversations-store.ts` (весь файл: `otherCustomers`), `apps/api/src/conversations/message-changes.ts` (весь файл: `recordReaction`)
- Test: `apps/api/test/support/waha-events.ts`, `apps/api/test/waha-events.int-spec.ts`, `apps/api/test/whatsapp-contacts.int-spec.ts`; `apps/api/test/support/test-channel.ts`, `apps/api/test/channel-event-processor.int-spec.ts`, `apps/api/test/conversations-store.int-spec.ts`, `apps/api/test/message-changes.int-spec.ts` (весь файл каждый)

**Interfaces:**
- Consumes (Task 1): `whatsappContacts`, `whatsappSession`; (Task 4): `WAHA_SESSION_STATUSES`; (часть 2): `canonicalMessageId`, `chatOf`, `WAHA_SESSION`.
- Produces: `ChannelUpdate` с `{ kind: 'reaction'; ref; emoji; reactedAt }` и `{ kind: 'connected'; at }`; `ChannelGateway.interpret(): Promise<…>`, `ChannelGateway.connected?(at)`; `WahaEventReader.read(event)`; `WhatsAppContacts` (`numberOfLid`, `contactOf`, `lids`, `all`, `save`, `keepOnly`, `connectedAt`, `markConnected`, `forget`), `ResolvedContact`; `MessageChanges.recordReaction`, `ReactionOutcome`; `InboundOutcome.otherCustomers?`.

- [ ] **Step 1: Написать падающие тесты**

Создайте `apps/api/test/support/waha-events.ts`:

```ts
import { randomBytes } from 'node:crypto';

/*
 * WAHA's webhook events as its OpenAPI 2026.9.2 documents them (`WAHAWebhookMessageAny`,
 * `…MessageAck`, `…MessageEdited`, `…MessageRevoked`, `…MessageReaction`, `…SessionStatus`, with
 * `WAMessage`, `WAMessageAckBody`, `WAMessageEditedBody`, `WAMessageRevokedBody`,
 * `WAMessageReaction`, `WASessionStatusBody`), engine GOWS. Every required field of the schema is
 * there, with values of its documented form; `_data` stands for the engine's raw message, which
 * the platform never reads. No number of a real person: the tests pass their own.
 *
 * Part 4 compares these with the events of the live number and records the differences.
 */

/** The owner's own account: the `me` of every event (never stored). */
export const ME = { id: '996700000000@c.us', lid: '100000000000001@lid', pushName: 'Владелец' };

/** WhatsApp's id of a message: 20 to 32 hex digits, upper case (`3EB0…`). */
export const messageIdOf = () => `3EB0${randomBytes(8).toString('hex').toUpperCase()}`;
/** WAHA's id of an event: `evt_` and a lower-case ULID. */
export const eventIdOf = () => `evt_01${randomBytes(12).toString('hex').slice(0, 24)}`;

/** The envelope of every event, with the time of the event in milliseconds. */
export function envelope(event: string, payload: Record<string, unknown>, at = Date.now()) {
  return {
    id: eventIdOf(),
    timestamp: at,
    session: 'default',
    metadata: {},
    engine: 'GOWS',
    event,
    payload,
    me: ME,
    environment: {
      version: '2026.9.2',
      engine: 'GOWS',
      tier: 'CORE',
      browser: null,
      platform: 'linux/x64',
      worker: { id: null },
    },
  };
}

export interface MessageOptions {
  /** The other party's chat id: `996…@c.us`, `…@lid`, `…@g.us`, `status@broadcast`, … */
  chat: string;
  fromMe?: boolean;
  /** `app` — the phone, `api` — the platform (only with `fromMe`). */
  source?: 'app' | 'api';
  id?: string;
  body?: string;
  /** Seconds. */
  timestamp?: number;
  media?: { mimetype: string; filename?: string | null };
}

/** `WAMessage`: a message either way; `to`/`from` hold the owner's chat for the other side. */
export function wamessage(options: MessageOptions) {
  const fromMe = options.fromMe ?? false;
  const id = options.id ?? messageIdOf();
  return {
    id: `${fromMe}_${options.chat}_${id}`,
    timestamp: options.timestamp ?? Math.floor(Date.now() / 1000),
    from: fromMe ? ME.id : options.chat,
    fromMe,
    source: fromMe ? (options.source ?? 'app') : 'app',
    to: fromMe ? options.chat : ME.id,
    participant: null,
    body: options.body ?? '',
    hasMedia: options.media !== undefined,
    // Automatic downloads are off: the file is described, its address is empty.
    media:
      options.media === undefined
        ? null
        : { url: null, mimetype: options.media.mimetype, filename: options.media.filename ?? null },
    mediaUrl: null,
    ack: fromMe ? 1 : 2,
    ackName: fromMe ? 'SERVER' : 'DEVICE',
    replyTo: null,
    _data: { Info: { Chat: options.chat, PushName: 'Клиент' } },
  };
}

export const messageAny = (options: MessageOptions, at?: number) =>
  envelope('message.any', wamessage(options), at);

/** `WAMessageAckBody` of a message: our own, unless `fromMe` says otherwise. */
export function messageAck(chat: string, id: string, ack: -1 | 0 | 1 | 2 | 3 | 4, fromMe = true) {
  const names = { [-1]: 'ERROR', 0: 'PENDING', 1: 'SERVER', 2: 'DEVICE', 3: 'READ', 4: 'PLAYED' };
  return envelope('message.ack', {
    id: `${fromMe}_${chat}_${id}`,
    from: fromMe ? ME.id : chat,
    to: fromMe ? chat : ME.id,
    participant: null,
    fromMe,
    ack,
    ackName: names[ack],
    _data: {},
  });
}

/** `WAMessageEditedBody`: the new version, and the id of the message it replaces. */
export function messageEdited(options: MessageOptions & { editedId: string }) {
  const fromMe = options.fromMe ?? false;
  return envelope('message.edited', {
    ...wamessage(options),
    editedMessageId: `${fromMe}_${options.chat}_${options.editedId}`,
  });
}

/** `WAMessageRevokedBody`: the deleted message's id, and the message that replaced it. */
export function messageRevoked(options: MessageOptions & { revokedId: string }) {
  return envelope('message.revoked', {
    revokedMessageId: options.revokedId,
    after: wamessage({ ...options, body: '' }),
    before: null,
    _data: {},
  });
}

/** `WAMessageReaction`: an emoji, or `''` for a reaction taken back. */
export function messageReaction(options: MessageOptions & { emoji: string; reactedTo: string }) {
  const message = wamessage(options);
  return envelope('message.reaction', {
    id: message.id,
    timestamp: message.timestamp,
    from: message.from,
    fromMe: message.fromMe,
    source: message.source,
    to: message.to,
    participant: null,
    reaction: { text: options.emoji, messageId: options.reactedTo },
  });
}

/** `WASessionStatusBody`. */
export function sessionStatus(status: string, at?: number) {
  return envelope(
    'session.status',
    { name: 'default', status, statuses: [{ status, timestamp: at ?? Date.now() }] },
    at,
  );
}
```

Создайте `apps/api/test/waha-events.int-spec.ts`:

```ts
import { randomUUID } from 'node:crypto';
import { eq, inArray } from 'drizzle-orm';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, inject, it } from 'vitest';
import { ChannelEventShapeError } from '../src/channels/channel-gateway.js';
import {
  WahaEventReader,
  WhatsAppNotConnectedYetError,
} from '../src/channels/whatsapp/waha-events.js';
import { WhatsAppContacts } from '../src/channels/whatsapp/whatsapp-contacts.js';
import { loadConfig } from '../src/config/config.js';
import { createDb, createPool, type Db } from '../src/db/client.js';
import { whatsappContacts, whatsappSession } from '../src/db/schema.js';
import {
  messageAck,
  messageAny,
  messageEdited,
  messageIdOf,
  messageReaction,
  messageRevoked,
  sessionStatus,
} from './support/waha-events.js';

/** Numbers of this file: tests of other files never list them. */
const tail = () => String(Math.floor(Math.random() * 1e8)).padStart(8, '0');
const numberOf = () => `9968${tail()}`;
const lidOf = () => `55${tail()}${tail()}`.slice(0, 15);

/** An event as the webhook stored it: the envelope without `me` and `environment`. */
function stored(envelope: Record<string, unknown> & { event: string }) {
  const kept: Record<string, unknown> = { ...envelope };
  delete kept['me'];
  delete kept['environment'];
  return { id: randomUUID(), event: envelope.event, payload: kept };
}

describe('the events of WAHA', () => {
  let pool: pg.Pool;
  let db: Db;
  let contacts: WhatsAppContacts;
  let reader: WahaEventReader;
  const numbers: string[] = [];

  /** A listed number WAHA resolved, with its LID. */
  const listed = async (options: { lid?: string | null; preexisting?: boolean | null } = {}) => {
    const number = numberOf();
    numbers.push(number);
    await contacts.save({
      number,
      lid: options.lid === undefined ? lidOf() : options.lid,
      preexisting: options.preexisting ?? false,
    });
    return { number, lid: (await contacts.contactOf(number))?.lid };
  };

  beforeAll(() => {
    pool = createPool(
      loadConfig({ DATABASE_URL: inject('databaseUrl') }),
      'amin-test',
      () => undefined,
    );
    db = createDb(pool);
    contacts = new WhatsAppContacts(db);
    reader = new WahaEventReader(contacts);
  });

  afterEach(async () => {
    if (numbers.length > 0) {
      await db.delete(whatsappContacts).where(inArray(whatsappContacts.number, numbers));
      numbers.length = 0;
    }
    await db.delete(whatsappSession).where(eq(whatsappSession.name, 'default'));
  });

  afterAll(async () => {
    await pool.end();
  });

  describe('a message (message.any)', () => {
    // The account was connected long ago, unless a test says otherwise.
    beforeEach(async () => {
      await contacts.markConnected(new Date('2020-01-01T00:00:00Z'));
    });

    it("is the customer's message, named by number and LID, in the canonical id", async () => {
      const { number, lid } = await listed();
      const id = messageIdOf();
      const at = 1_791_619_200;

      const updates = await reader.read(
        stored(
          messageAny({ chat: `${number}@c.us`, id, body: 'Нужен тур в Анталью', timestamp: at }),
        ),
      );

      expect(updates).toEqual([
        {
          kind: 'inbound',
          message: {
            channel: 'whatsapp',
            identities: [
              { kind: 'phone', externalId: number },
              { kind: 'lid', externalId: lid },
            ],
            externalId: id,
            type: 'text',
            text: 'Нужен тур в Анталью',
            occurredAt: new Date(at * 1000),
            attachments: [],
          },
        },
      ]);
    });

    it('finds the listed number of a chat by LID', async () => {
      const { number, lid } = await listed();

      const [update] = await reader.read(
        stored(messageAny({ chat: `${lid}@lid`, body: 'Привет' })),
      );

      expect(update).toMatchObject({
        kind: 'inbound',
        message: {
          identities: [
            { kind: 'phone', externalId: number },
            { kind: 'lid', externalId: lid },
          ],
        },
      });
    });

    it('means nothing for a LID nobody resolved, a group, the statuses or a channel', async () => {
      for (const chat of [
        `${lidOf()}@lid`,
        '120363000000000000@g.us',
        'status@broadcast',
        '120363000000000001@newsletter',
      ]) {
        expect(await reader.read(stored(messageAny({ chat, body: 'текст' })))).toEqual([]);
      }
    });

    it("is a message from the phone when it is ours, the platform's echo included", async () => {
      const { number } = await listed();

      for (const source of ['app', 'api'] as const) {
        const [update] = await reader.read(
          stored(messageAny({ chat: `${number}@c.us`, fromMe: true, source, body: 'Ответ' })),
        );
        expect(update?.kind).toBe('from-phone');
      }
    });

    it('describes a file WAHA did not download by its type and name', async () => {
      const { number } = await listed();

      const [photo] = await reader.read(
        stored(
          messageAny({
            chat: `${number}@c.us`,
            body: 'Паспорт',
            media: { mimetype: 'image/jpeg', filename: 'passport.jpg' },
          }),
        ),
      );
      const [voice] = await reader.read(
        stored(
          messageAny({ chat: `${number}@c.us`, media: { mimetype: 'audio/ogg; codecs=opus' } }),
        ),
      );

      expect(photo).toMatchObject({
        message: {
          type: 'image',
          text: 'Паспорт',
          attachments: [{ mimeType: 'image/jpeg', fileName: 'passport.jpg' }],
        },
      });
      expect(voice).toMatchObject({
        message: {
          type: 'audio',
          text: null,
          attachments: [{ mimeType: 'audio/ogg; codecs=opus' }],
        },
      });
    });

    it('adds nothing older than the first connection of the number', async () => {
      const { number } = await listed();
      await db.delete(whatsappSession).where(eq(whatsappSession.name, 'default'));
      await contacts.markConnected(new Date('2026-10-10T08:00:00.700Z'));

      const before = await reader.read(
        stored(
          messageAny({
            chat: `${number}@c.us`,
            timestamp: Date.parse('2026-10-09T08:00:00Z') / 1000,
          }),
        ),
      );
      const after = await reader.read(
        stored(
          messageAny({
            chat: `${number}@c.us`,
            timestamp: Date.parse('2026-10-10T08:00:01Z') / 1000,
          }),
        ),
      );

      // WAHA dates a message in whole seconds: the very second of the connection is kept.
      const sameSecond = await reader.read(
        stored(
          messageAny({
            chat: `${number}@c.us`,
            timestamp: Date.parse('2026-10-10T08:00:00Z') / 1000,
          }),
        ),
      );

      expect(before).toEqual([]);
      expect(after).toHaveLength(1);
      expect(sameSecond).toHaveLength(1);
    });

    it('keeps no message while the moment of connection is unknown, and asks for a retry', async () => {
      const { number } = await listed();
      await db.delete(whatsappSession).where(eq(whatsappSession.name, 'default'));

      await expect(
        reader.read(stored(messageAny({ chat: `${number}@c.us`, body: 'Здравствуйте' }))),
      ).rejects.toBeInstanceOf(WhatsAppNotConnectedYetError);
    });

    it('marks the message of a contact the account talked to before as preexisting', async () => {
      const { number } = await listed({ preexisting: true });

      const [update] = await reader.read(stored(messageAny({ chat: `${number}@c.us` })));

      expect(update).toMatchObject({ kind: 'inbound', message: { preexisting: true } });
    });
  });

  it("reads the receipts of our own messages into statuses, not those of the customer's", async () => {
    const { number } = await listed();
    const id = messageIdOf();
    const chat = `${number}@c.us`;

    const statuses = [];
    for (const ack of [-1, 0, 1, 2, 3, 4] as const) {
      statuses.push(await reader.read(stored(messageAck(chat, id, ack))));
    }

    expect(statuses).toEqual([
      [
        {
          kind: 'status',
          ref: { channel: 'whatsapp', externalId: id },
          status: 'failed',
          error: 'WhatsApp did not deliver the message',
        },
      ],
      [],
      [{ kind: 'status', ref: { channel: 'whatsapp', externalId: id }, status: 'sent' }],
      [{ kind: 'status', ref: { channel: 'whatsapp', externalId: id }, status: 'delivered' }],
      [{ kind: 'status', ref: { channel: 'whatsapp', externalId: id }, status: 'read' }],
      [{ kind: 'status', ref: { channel: 'whatsapp', externalId: id }, status: 'read' }],
    ]);
    expect(await reader.read(stored(messageAck(chat, id, 3, false)))).toEqual([]);
  });

  it('reads an edit as the new text of the message it names', async () => {
    const { number } = await listed();
    const editedId = messageIdOf();

    const updates = await reader.read(
      stored(
        messageEdited({
          chat: `${number}@c.us`,
          editedId,
          body: 'Нужен тур на двоих',
          timestamp: 1_791_619_260,
        }),
      ),
    );

    expect(updates).toEqual([
      {
        kind: 'edit',
        ref: { channel: 'whatsapp', externalId: editedId },
        text: 'Нужен тур на двоих',
        editedAt: new Date(1_791_619_260_000),
      },
    ]);
  });

  it('reads a deletion as the message it names, at the time of the message that replaced it', async () => {
    const { lid } = await listed();
    const revokedId = messageIdOf();

    const updates = await reader.read(
      stored(messageRevoked({ chat: `${lid}@lid`, revokedId, timestamp: 1_791_619_300 })),
    );

    expect(updates).toEqual([
      {
        kind: 'revoke',
        ref: { channel: 'whatsapp', externalId: revokedId },
        revokedAt: new Date(1_791_619_300_000),
      },
    ]);
  });

  it("reads the customer's reaction, its taking back, and leaves ours from the phone", async () => {
    const { number } = await listed();
    const chat = `${number}@c.us`;
    const reactedTo = `true_${chat}_${messageIdOf()}`;
    const timestamp = 1_791_619_400;

    const given = await reader.read(
      stored(messageReaction({ chat, emoji: '👍', reactedTo, timestamp })),
    );
    const takenBack = await reader.read(
      stored(messageReaction({ chat, emoji: '', reactedTo, timestamp })),
    );
    const ours = await reader.read(
      stored(messageReaction({ chat, fromMe: true, emoji: '❤️', reactedTo, timestamp })),
    );

    const ref = { channel: 'whatsapp', externalId: reactedTo.split('_')[2] };
    expect(given).toEqual([
      { kind: 'reaction', ref, emoji: '👍', reactedAt: new Date(timestamp * 1000) },
    ]);
    expect(takenBack).toEqual([
      { kind: 'reaction', ref, emoji: null, reactedAt: new Date(timestamp * 1000) },
    ]);
    expect(ours).toEqual([]);
  });

  it('reads a working session as connected at the time of the event, and nothing else', async () => {
    const at = Date.parse('2026-10-10T08:00:00Z');

    expect(await reader.read(stored(sessionStatus('WORKING', at)))).toEqual([
      { kind: 'connected', at: new Date(at) },
    ]);
    for (const status of ['STARTING', 'SCAN_QR_CODE', 'FAILED', 'STOPPED']) {
      expect(await reader.read(stored(sessionStatus(status, at)))).toEqual([]);
    }
  });

  it.each([
    ['a message without its sides', 'message.any', { id: 'false_x@c.us_3EB0AA', body: 'текст' }],
    [
      'a receipt WAHA does not document',
      'message.ack',
      { id: 'true_x@c.us_3EB0AA', from: 'a', to: 'b', fromMe: true, ack: 9 },
    ],
    ['a status WAHA does not document', 'session.status', { status: 'SLEEPING' }],
    ['an event it does not read', 'presence.update', {}],
  ])('refuses %s, naming only our id of the event', async (_name, event, payload) => {
    const id = randomUUID();

    const failure = await reader
      .read({ id, event, payload: { timestamp: Date.now(), payload } })
      .catch((error: unknown) => error);

    expect(failure).toBeInstanceOf(ChannelEventShapeError);
    expect((failure as Error).message).toBe(
      `the channel event ${id} has a form its gateway does not read`,
    );
  });

  it('refuses a message whose id has a form WhatsApp does not give', async () => {
    const { number } = await listed();
    const event = stored(messageAny({ chat: `${number}@c.us` }));
    (event.payload['payload'] as { id: string }).id = `false_${number}@c.us_not an id`;

    await expect(reader.read(event)).rejects.toBeInstanceOf(ChannelEventShapeError);
  });
});
```

Создайте `apps/api/test/whatsapp-contacts.int-spec.ts`:

```ts
import { eq, inArray } from 'drizzle-orm';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, inject, it } from 'vitest';
import { WhatsAppContacts } from '../src/channels/whatsapp/whatsapp-contacts.js';
import { loadConfig } from '../src/config/config.js';
import { createDb, createPool, type Db } from '../src/db/client.js';
import { whatsappContacts, whatsappSession } from '../src/db/schema.js';

const tail = () => String(Math.floor(Math.random() * 1e8)).padStart(8, '0');
const numberOf = () => `9968${tail()}`;
const lidOf = () => `66${tail()}${tail()}`.slice(0, 15);

describe('what the platform knows of the listed WhatsApp numbers', () => {
  let pool: pg.Pool;
  let db: Db;
  let contacts: WhatsAppContacts;
  const numbers: string[] = [];
  const number = () => {
    const created = numberOf();
    numbers.push(created);
    return created;
  };

  beforeAll(() => {
    pool = createPool(
      loadConfig({ DATABASE_URL: inject('databaseUrl') }),
      'amin-test',
      () => undefined,
    );
    db = createDb(pool);
    contacts = new WhatsAppContacts(db);
  });

  afterEach(async () => {
    await db.delete(whatsappContacts).where(inArray(whatsappContacts.number, numbers));
    numbers.length = 0;
    await db.delete(whatsappSession).where(eq(whatsappSession.name, 'default'));
  });

  afterAll(async () => {
    await pool.end();
  });

  it('keeps the LID and the mark of a number, and finds the number by its LID', async () => {
    const [phone, lid] = [number(), lidOf()];

    await contacts.save({ number: phone, lid, preexisting: true });

    expect(await contacts.contactOf(phone)).toEqual({ lid, preexisting: true });
    expect(await contacts.numberOfLid(lid)).toBe(phone);
    expect((await contacts.lids()).get(lid)).toBe(phone);
    expect(await contacts.numberOfLid(lidOf())).toBeUndefined();
  });

  it('gives a LID to the number WAHA named last, taking it from the one before', async () => {
    const [first, second, lid] = [number(), number(), lidOf()];
    await contacts.save({ number: first, lid, preexisting: false });

    await contacts.save({ number: second, lid, preexisting: null });

    expect(await contacts.numberOfLid(lid)).toBe(second);
    expect(await contacts.contactOf(first)).toEqual({ lid: undefined, preexisting: false });
  });

  it('forgets the numbers the allow-list no longer has', async () => {
    const [kept, dropped] = [number(), number()];
    await contacts.save({ number: kept, lid: null, preexisting: null });
    await contacts.save({ number: dropped, lid: lidOf(), preexisting: null });

    await contacts.keepOnly([kept]);

    expect((await contacts.all()).map((row) => row.number)).toContain(kept);
    expect(await contacts.contactOf(dropped)).toBeUndefined();
  });

  it('keeps the first moment the session worked, and forgets everything once unlinked', async () => {
    const phone = number();
    await contacts.save({ number: phone, lid: lidOf(), preexisting: true });
    await contacts.markConnected(new Date('2026-10-10T08:00:00Z'));
    await contacts.markConnected(new Date('2026-10-11T08:00:00Z'));

    expect(await contacts.connectedAt()).toEqual(new Date('2026-10-10T08:00:00Z'));

    await contacts.forget();

    expect(await contacts.connectedAt()).toBeUndefined();
    expect(await contacts.contactOf(phone)).toBeUndefined();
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

  /** When the channel was told its session works, each time. */
  readonly connections: Date[] = [];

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

Замените содержимое `apps/api/test/channel-event-processor.int-spec.ts` целиком на:

```ts
import { randomUUID } from 'node:crypto';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { and, eq, inArray, like, sql } from 'drizzle-orm';
import type { PinoLogger } from 'nestjs-pino';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { ContactAllowList } from '../src/conversations/contact-allow-list.js';
import { ChannelEventProcessor } from '../src/channels/channel-event-processor.js';
import { ConversationsStore } from '../src/conversations/conversations-store.js';
import type pg from 'pg';
import { MessageChanges } from '../src/conversations/message-changes.js';
import type { Db } from '../src/db/client.js';
import { DATABASE, DATABASE_POOL } from '../src/db/database.module.js';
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
  const channel = new TestChannel();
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
      [channel],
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

  it('refuses every kind of event for a number removed from the list after its customer and message exist', async () => {
    let listed = [LISTED];
    const allowList = new ContactAllowList({
      current: () => Promise.resolve(listed),
    } as never);
    const pool = app.get<pg.Pool>(DATABASE_POOL);
    const strict = new ChannelEventProcessor(
      db,
      [new TestChannel()],
      new ConversationsStore(pool, allowList),
      new MessageChanges(db, pool, allowList),
      app.get(QueueService),
      {
        info: (fields: Record<string, unknown>) => strictLines.push(fields),
        warn: () => undefined,
      } as unknown as PinoLogger,
    );
    const strictLines: Record<string, unknown>[] = [];
    const id = idOf();
    const first = await storeEvent(customerMessage(LISTED, { id: `false_${LISTED}@c.us_${id}` }));
    await strict.process(first);
    const before = await messagesOf(id);
    expect(before).toHaveLength(1);
    const count = async () =>
      (
        await db
          .select({ id: messages.id })
          .from(messages)
          .innerJoin(conversations, eq(conversations.id, messages.conversationId))
          .innerJoin(
            customerIdentities,
            eq(customerIdentities.customerId, conversations.customerId),
          )
          .where(eq(customerIdentities.externalId, LISTED))
      ).length;
    const total = await count();

    listed = [];
    const events = [
      await storeEvent(customerMessage(LISTED, { files: [{ mimeType: 'image/jpeg' }] })),
      await storeEvent({ kind: 'edit', id, text: 'другой текст', at: '2026-10-09T08:03:00Z' }),
      await storeEvent({ kind: 'revoke', id, at: '2026-10-09T08:04:00Z' }),
      await storeEvent({ kind: 'status', id, status: 'read' }),
    ];
    strictLines.length = 0;
    for (const eventId of events) await strict.process(eventId);

    expect(await messagesOf(id)).toEqual(before);
    expect(await count()).toBe(total);
    for (const eventId of events) expect(await mediaJobs(eventId)).toEqual([]);
    expect(strictLines.map((line) => line['outcome'])).toEqual([
      'refused',
      'refused',
      'refused',
      'refused',
    ]);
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

  it("records the customer's reaction to a stored message", async () => {
    const id = idOf();
    await processor.process(await storeEvent(customerMessage(LISTED, { id })));

    const eventId = await storeEvent({
      kind: 'reaction',
      id,
      emoji: '👍',
      at: '2026-10-09T08:05:00Z',
    });
    await processor.process(eventId);

    expect(await messagesOf(id)).toMatchObject([
      { reaction: '👍', reactedAt: new Date('2026-10-09T08:05:00Z') },
    ]);
    expect(lines.at(-1)!.fields).toEqual({ eventId, update: 'reaction', outcome: 'updated' });
  });

  it('tells the gateway its session works', async () => {
    const eventId = await storeEvent({ kind: 'connected', at: '2026-10-10T08:00:00Z' });

    await processor.process(eventId);

    expect(channel.connections).toContainEqual(new Date('2026-10-10T08:00:00Z'));
    expect(lines.at(-1)!.fields).toEqual({ eventId, update: 'connected', outcome: 'noted' });
    expect(await processedAt(eventId)).toBeInstanceOf(Date);
  });

  it('warns, by ids only, when a message names one customer by number and another by LID', async () => {
    const lid = lidOf();
    await processor.process(await storeEvent(customerMessage(LISTED)));
    await processor.process(await storeEvent(customerMessage(SECOND, { lid })));

    const eventId = await storeEvent(customerMessage(LISTED, { lid }));
    await processor.process(eventId);

    const warning = lines.find(
      (line) => line.message === 'customer identities name other customers',
    );
    expect(warning?.fields).toEqual({
      eventId,
      customerId: expect.any(String) as unknown,
      otherCustomers: [expect.any(String) as unknown],
    });
    expect(JSON.stringify(warning)).not.toContain(lid);
  });

  it('retries an event the gateway could not read for a passing reason, naming no content', async () => {
    const failing = new TestChannel();
    failing.interpret = () => Promise.reject(new Error(`connection lost reading ${LISTED}`));
    const retried = new ChannelEventProcessor(
      db,
      [failing],
      app.get(ConversationsStore),
      app.get(MessageChanges),
      app.get(QueueService),
      { info: () => undefined, warn: () => undefined } as unknown as PinoLogger,
    );
    const eventId = await storeEvent(customerMessage(LISTED));

    const failure = await retried.process(eventId).catch((error: unknown) => error);

    expect(failure).not.toBeInstanceOf(TerminalJobError);
    expect((failure as Error).message).toBe('could not read the event: Error');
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

Замените содержимое `apps/api/test/conversations-store.int-spec.ts` целиком на:

```ts
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { and, asc, eq, inArray } from 'drizzle-orm';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, inject, it } from 'vitest';
import { loadConfig } from '../src/config/config.js';
import { ContactAllowList } from '../src/conversations/contact-allow-list.js';
import {
  ConversationsStore,
  type InboundMessage,
  type InboundOutcome,
} from '../src/conversations/conversations-store.js';
import { createDb, createPool, type Db } from '../src/db/client.js';
import {
  attachments,
  conversations,
  customerIdentities,
  customers,
  messages,
  settings,
} from '../src/db/schema.js';
import { SettingsService } from '../src/settings/settings.service.js';
import { createTestApp } from './support/create-test-app.js';

/** A number of this run: tests of other files never list it. */
const numberOf = () => `9965${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`;
const lidOf = () => String(Math.floor(Math.random() * 1e15)).padStart(15, '1');

describe('the conversations store', () => {
  let pool: pg.Pool;
  let db: Db;
  /** Customers the tests created: their conversations, messages and identities go with them. */
  const created = new Set<string>();

  /** A store whose allow-list has exactly `numbers`. */
  const storeListing = (numbers: string[]) =>
    new ConversationsStore(
      pool,
      new ContactAllowList(
        new SettingsService(
          { load: () => Promise.resolve([{ key: 'whatsapp.allowedNumbers', value: numbers }]) },
          { warn: () => undefined },
        ),
      ),
    );
  const record = async (store: ConversationsStore, message: InboundMessage) => {
    const outcome = await store.recordInbound(message);
    if (outcome.outcome !== 'refused') created.add(outcome.customerId);
    return outcome;
  };
  const fromNumber = (phone: string, overrides: Partial<InboundMessage> = {}): InboundMessage => ({
    channel: 'whatsapp',
    identities: [{ kind: 'phone', externalId: phone }],
    externalId: `test-store-${crypto.randomUUID()}`,
    type: 'text',
    text: 'Здравствуйте, нужен тур в Анталью',
    occurredAt: new Date('2026-10-09T08:00:00Z'),
    ...overrides,
  });
  const stored = (outcome: InboundOutcome) => {
    if (outcome.outcome === 'refused') throw new Error('the message was refused');
    return outcome;
  };
  const conversationOf = async (id: string) =>
    (await db.select().from(conversations).where(eq(conversations.id, id)))[0]!;

  beforeAll(() => {
    pool = createPool(
      loadConfig({ DATABASE_URL: inject('databaseUrl') }),
      'amin-test',
      () => undefined,
    );
    db = createDb(pool);
  });

  afterEach(async () => {
    if (created.size > 0) {
      await db.delete(conversations).where(inArray(conversations.customerId, [...created]));
      await db.delete(customers).where(inArray(customers.id, [...created]));
      created.clear();
    }
  });

  afterAll(async () => {
    await pool.end();
  });

  it('refuses a contact the allow-list does not have, and writes nothing', async () => {
    const listed = numberOf();
    const other = numberOf();
    const message = fromNumber(other, {
      identities: [
        { kind: 'phone', externalId: other },
        { kind: 'lid', externalId: lidOf() },
      ],
      attachments: [{ mimeType: 'image/jpeg' }],
    });

    expect(await record(storeListing([listed]), message)).toEqual({ outcome: 'refused' });
    expect(await record(storeListing([]), fromNumber(listed))).toEqual({ outcome: 'refused' });

    expect(
      await db
        .select()
        .from(customerIdentities)
        .where(
          inArray(
            customerIdentities.externalId,
            message.identities.map((identity) => identity.externalId).concat(listed),
          ),
        ),
    ).toEqual([]);
    expect(
      await db.select().from(messages).where(eq(messages.externalId, message.externalId)),
    ).toEqual([]);
    expect(
      await db
        .select({ id: customers.id })
        .from(customers)
        .where(inArray(customers.phone, [other, listed])),
    ).toEqual([]);
  });

  it('stores the first message of a new contact with the customer, both identities and a conversation for the AI', async () => {
    const phone = numberOf();
    const lid = lidOf();
    const message = fromNumber(phone, {
      identities: [
        { kind: 'phone', externalId: phone },
        { kind: 'lid', externalId: lid },
      ],
      name: 'Айгерим',
    });

    const outcome = stored(await record(storeListing([phone]), message));

    expect(outcome.outcome).toBe('created');
    expect(
      (await db.select().from(customers).where(eq(customers.id, outcome.customerId)))[0],
    ).toMatchObject({ phone, name: 'Айгерим' });
    const identities = await db
      .select({ kind: customerIdentities.kind, externalId: customerIdentities.externalId })
      .from(customerIdentities)
      .where(eq(customerIdentities.customerId, outcome.customerId))
      .orderBy(asc(customerIdentities.kind));
    expect(identities).toEqual([
      { kind: 'lid', externalId: lid },
      { kind: 'phone', externalId: phone },
    ]);
    expect(await conversationOf(outcome.conversationId)).toMatchObject({
      customerId: outcome.customerId,
      channel: 'whatsapp',
      mode: 'ai',
      status: 'open',
      preexisting: false,
      lastMessageAt: message.occurredAt,
      lastCustomerMessageAt: message.occurredAt,
      unreadCount: 1,
    });
    expect(
      (await db.select().from(messages).where(eq(messages.id, outcome.messageId)))[0],
    ).toMatchObject({
      conversationId: outcome.conversationId,
      direction: 'in',
      author: 'customer',
      type: 'text',
      text: message.text,
      externalId: message.externalId,
      status: 'received',
      occurredAt: message.occurredAt,
    });
  });

  it('stores a message delivered twice once', async () => {
    const phone = numberOf();
    const store = storeListing([phone]);
    const message = fromNumber(phone, { attachments: [{ mimeType: 'image/jpeg' }] });

    const first = stored(await record(store, message));
    const again = stored(await record(store, message));

    expect(again).toEqual({ ...first, outcome: 'duplicate' });
    expect((await conversationOf(first.conversationId)).unreadCount).toBe(1);
    expect(
      await db
        .select({ id: messages.id })
        .from(messages)
        .where(eq(messages.externalId, message.externalId)),
    ).toHaveLength(1);
    expect(
      await db.select().from(attachments).where(eq(attachments.messageId, first.messageId)),
    ).toHaveLength(1);
  });

  it('finds the customer by any identity it knows, and adds the one that is new', async () => {
    const phone = numberOf();
    const lid = lidOf();
    const store = storeListing([phone]);

    const first = stored(await record(store, fromNumber(phone)));
    const second = stored(
      await record(
        store,
        fromNumber(phone, {
          identities: [
            { kind: 'lid', externalId: lid },
            { kind: 'phone', externalId: phone },
          ],
        }),
      ),
    );

    expect(second).toMatchObject({
      outcome: 'created',
      customerId: first.customerId,
      conversationId: first.conversationId,
    });
    expect(
      await db
        .select({ kind: customerIdentities.kind })
        .from(customerIdentities)
        .where(eq(customerIdentities.customerId, first.customerId))
        .orderBy(asc(customerIdentities.kind)),
    ).toEqual([{ kind: 'lid' }, { kind: 'phone' }]);
    expect((await conversationOf(first.conversationId)).unreadCount).toBe(2);
  });

  it('names the other customer a LID of the message is known for, and keeps to the first', async () => {
    const [phone, other] = [numberOf(), numberOf()];
    const lid = lidOf();
    const store = storeListing([phone, other]);
    const first = stored(await record(store, fromNumber(phone)));
    const second = stored(
      await record(
        store,
        fromNumber(other, {
          identities: [
            { kind: 'phone', externalId: other },
            { kind: 'lid', externalId: lid },
          ],
        }),
      ),
    );

    // WhatsApp names the number of one customer and the LID of another.
    const third = stored(
      await record(
        store,
        fromNumber(phone, {
          identities: [
            { kind: 'phone', externalId: phone },
            { kind: 'lid', externalId: lid },
          ],
        }),
      ),
    );

    expect(third).toMatchObject({
      outcome: 'created',
      customerId: first.customerId,
      otherCustomers: [second.customerId],
    });
    expect(first.otherCustomers).toBeUndefined();
  });

  it('keeps the name the customer has, and gives one to a customer who had none', async () => {
    const phone = numberOf();
    const store = storeListing([phone]);

    const first = stored(await record(store, fromNumber(phone)));
    await record(store, fromNumber(phone, { name: 'Бакыт' }));
    await record(store, fromNumber(phone, { name: 'Бакыт Т.' }));

    expect(
      (await db.select().from(customers).where(eq(customers.id, first.customerId)))[0],
    ).toMatchObject({ name: 'Бакыт', phone });
  });

  it('fills in the name of its own customer only, never of another one', async () => {
    const phone = numberOf();
    const store = storeListing([phone]);
    const [bystander] = await db.insert(customers).values({}).returning({ id: customers.id });
    created.add(bystander!.id);

    const first = stored(await record(store, fromNumber(phone)));
    await record(store, fromNumber(phone, { name: 'Бакыт' }));

    expect(
      (await db.select().from(customers).where(eq(customers.id, bystander!.id)))[0],
    ).toMatchObject({ name: null, phone: null });
    expect(
      (await db.select().from(customers).where(eq(customers.id, first.customerId)))[0],
    ).toMatchObject({ name: 'Бакыт', phone });
  });

  it("throws an error without the customer's number or text when the database refuses", async () => {
    const phone = numberOf();
    const message = fromNumber(phone, {
      name: 'Бакыт',
      identities: [
        { kind: 'phone', externalId: phone },
        { kind: 'phone', externalId: `+${phone}` },
      ],
    });

    const error = await storeListing([phone])
      .recordInbound(message)
      .catch((thrown: unknown) => thrown);

    expect(error).toBeInstanceOf(Error);
    expect((error as Error).message).toBe(
      'could not store a message: database error 23514 (customer_identities_phone_check)',
    );
    expect(`${(error as Error).message}\n${(error as Error).stack}`).not.toContain(phone);
    expect((error as Error).stack).not.toContain(message.text!);
  });

  it('starts the conversation of a preexisting contact with a manager, and leaves an existing one as it is', async () => {
    const preexisting = numberOf();
    const fresh = numberOf();
    const store = storeListing([preexisting, fresh]);

    const old = stored(await record(store, fromNumber(preexisting, { preexisting: true })));
    const now = stored(await record(store, fromNumber(fresh)));
    await record(store, fromNumber(fresh, { preexisting: true }));

    expect(await conversationOf(old.conversationId)).toMatchObject({
      mode: 'human',
      preexisting: true,
    });
    expect(await conversationOf(now.conversationId)).toMatchObject({
      mode: 'ai',
      preexisting: false,
    });
  });

  it('opens a closed conversation again, and moves its times forward only', async () => {
    const phone = numberOf();
    const store = storeListing([phone]);
    const later = new Date('2026-10-09T09:00:00Z');
    const earlier = new Date('2026-10-09T07:00:00Z');

    const first = stored(await record(store, fromNumber(phone, { occurredAt: later })));
    await db
      .update(conversations)
      .set({ status: 'closed', unreadCount: 0 })
      .where(eq(conversations.id, first.conversationId));
    // Delivered late: written before the message already stored.
    await record(store, fromNumber(phone, { occurredAt: earlier }));

    expect(await conversationOf(first.conversationId)).toMatchObject({
      status: 'open',
      lastMessageAt: later,
      lastCustomerMessageAt: later,
      unreadCount: 1,
    });
  });

  it('records the files of a message in their order, waiting to be fetched', async () => {
    const phone = numberOf();

    const outcome = stored(
      await record(
        storeListing([phone]),
        fromNumber(phone, {
          type: 'image',
          text: 'Вот этот отель',
          attachments: [
            { mimeType: 'image/jpeg', size: 120_000 },
            { mimeType: 'audio/ogg; codecs=opus', duration: 7, fileName: 'voice.ogg' },
          ],
        }),
      ),
    );

    expect(
      await db
        .select({
          position: attachments.position,
          mimeType: attachments.mimeType,
          fileName: attachments.fileName,
          size: attachments.size,
          duration: attachments.duration,
          status: attachments.status,
          storageKey: attachments.storageKey,
        })
        .from(attachments)
        .where(eq(attachments.messageId, outcome.messageId))
        .orderBy(asc(attachments.position)),
    ).toEqual([
      {
        position: 0,
        mimeType: 'image/jpeg',
        fileName: null,
        size: 120_000,
        duration: null,
        status: 'pending',
        storageKey: null,
      },
      {
        position: 1,
        mimeType: 'audio/ogg; codecs=opus',
        fileName: 'voice.ogg',
        size: null,
        duration: 7,
        status: 'pending',
        storageKey: null,
      },
    ]);
  });

  it('makes one customer and one conversation of two first messages that arrive at once', async () => {
    const phone = numberOf();
    const lid = lidOf();
    const store = storeListing([phone]);
    const both = [
      { kind: 'phone', externalId: phone },
      { kind: 'lid', externalId: lid },
    ] as const;

    const [one, two] = await Promise.all([
      record(store, fromNumber(phone, { identities: both })),
      record(store, fromNumber(phone, { identities: [both[1], both[0]] })),
    ]);

    expect(stored(two).customerId).toBe(stored(one).customerId);
    expect(stored(two).conversationId).toBe(stored(one).conversationId);
    expect(
      await db
        .select({ id: customerIdentities.id })
        .from(customerIdentities)
        .where(
          and(
            eq(customerIdentities.channel, 'whatsapp'),
            inArray(customerIdentities.externalId, [phone, lid]),
          ),
        ),
    ).toHaveLength(2);
    expect((await conversationOf(stored(one).conversationId)).unreadCount).toBe(2);
  });

  describe('in the application', () => {
    let app: NestFastifyApplication;
    const listed = numberOf();

    beforeAll(async () => {
      // Stored before the application reads its settings for the first time.
      await db.insert(settings).values({ key: 'whatsapp.allowedNumbers', value: [listed] });
      app = await createTestApp();
    });

    afterAll(async () => {
      await app.close();
      await db.delete(settings).where(eq(settings.key, 'whatsapp.allowedNumbers'));
    });

    it('reads the allow-list from the settings', async () => {
      const store = app.get(ConversationsStore);

      expect((await record(store, fromNumber(listed))).outcome).toBe('created');
      expect(await record(store, fromNumber(numberOf()))).toEqual({ outcome: 'refused' });
    });
  });
});
```

Замените содержимое `apps/api/test/message-changes.int-spec.ts` целиком на:

```ts
import { eq, inArray } from 'drizzle-orm';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, inject, it } from 'vitest';
import { loadConfig } from '../src/config/config.js';
import { ContactAllowList } from '../src/conversations/contact-allow-list.js';
import {
  MESSAGE_ERROR_MAX_LENGTH,
  MessageChanges,
  type MessageRef,
} from '../src/conversations/message-changes.js';
import { createDb, createPool, type Db } from '../src/db/client.js';
import {
  conversations,
  customerIdentities,
  customers,
  messages,
  type NewMessage,
} from '../src/db/schema.js';
import { SettingsService } from '../src/settings/settings.service.js';

describe('the changes of a stored message', () => {
  let pool: pg.Pool;
  let db: Db;
  let changes: MessageChanges;
  /** Customers the tests created: their conversations and messages go with them. */
  const created: string[] = [];
  /** The numbers of the messages the tests stored: the default allow-list has all of them. */
  const listed = new Set<string>();

  /** Changes over an allow-list that has exactly `numbers` (a real one, over real settings). */
  const changesListing = (numbers: string[]) =>
    new MessageChanges(
      db,
      pool,
      new ContactAllowList(
        new SettingsService(
          { load: () => Promise.resolve([{ key: 'whatsapp.allowedNumbers', value: numbers }]) },
          { warn: () => undefined },
        ),
      ),
    );
  const phoneOf = async (ref: MessageRef): Promise<string> =>
    (
      await db
        .select({ phone: customerIdentities.externalId })
        .from(messages)
        .innerJoin(conversations, eq(conversations.id, messages.conversationId))
        .innerJoin(customerIdentities, eq(customerIdentities.customerId, conversations.customerId))
        .where(eq(messages.externalId, ref.externalId))
    )[0]!.phone;

  /** A message of a conversation of its own; returns how its channel names it. */
  const seed = async (overrides: Partial<NewMessage> = {}): Promise<MessageRef> => {
    const [customer] = await db.insert(customers).values({}).returning({ id: customers.id });
    created.push(customer!.id);
    const phone = `9965${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`;
    listed.add(phone);
    await db
      .insert(customerIdentities)
      .values({ customerId: customer!.id, channel: 'whatsapp', kind: 'phone', externalId: phone });
    const [conversation] = await db
      .insert(conversations)
      .values({ customerId: customer!.id, channel: 'whatsapp', mode: 'ai' })
      .returning({ id: conversations.id });
    const externalId = `test-changes-${crypto.randomUUID()}`;
    await db.insert(messages).values({
      conversationId: conversation!.id,
      channel: 'whatsapp',
      direction: 'in',
      author: 'customer',
      type: 'text',
      text: 'Хотим в Анталью 12 октября',
      externalId,
      status: 'received',
      occurredAt: new Date('2026-10-09T08:00:00Z'),
      ...overrides,
    });
    return { channel: 'whatsapp', externalId };
  };
  /** An outgoing message of the AI, waiting to be sent. */
  const seedOutgoing = () =>
    seed({ direction: 'out', author: 'ai', status: 'queued', text: 'Подбираю варианты' });
  const messageOf = async (ref: MessageRef) =>
    (await db.select().from(messages).where(eq(messages.externalId, ref.externalId)))[0]!;
  const unknown: MessageRef = { channel: 'whatsapp', externalId: 'test-changes-never-stored' };

  beforeAll(() => {
    pool = createPool(
      loadConfig({ DATABASE_URL: inject('databaseUrl') }),
      'amin-test',
      () => undefined,
    );
    db = createDb(pool);
    changes = new MessageChanges(db, pool, {
      admits: (_channel, identities) =>
        Promise.resolve(identities.some((identity) => listed.has(identity.externalId))),
    } as ContactAllowList);
  });

  afterEach(async () => {
    await db.delete(conversations).where(inArray(conversations.customerId, created));
    await db.delete(customers).where(inArray(customers.id, created));
    created.length = 0;
    listed.clear();
  });

  afterAll(async () => {
    await pool.end();
  });

  describe('an edit', () => {
    it('makes the new text current and keeps each earlier one with when it was replaced', async () => {
      const ref = await seed();
      const first = new Date('2026-10-09T08:01:00Z');
      const second = new Date('2026-10-09T08:02:00Z');

      expect(await changes.recordEdit(ref, 'Хотим в Анталью 14 октября', first)).toBe('edited');
      expect(await changes.recordEdit(ref, 'Хотим в Анталью 15 октября', second)).toBe('edited');

      expect(await messageOf(ref)).toMatchObject({
        text: 'Хотим в Анталью 15 октября',
        editedAt: second,
        editHistory: [
          { text: 'Хотим в Анталью 12 октября', replacedAt: first.toISOString() },
          { text: 'Хотим в Анталью 14 октября', replacedAt: second.toISOString() },
        ],
      });
    });

    it('changes nothing for the same edit delivered again', async () => {
      const ref = await seed();
      const at = new Date('2026-10-09T08:01:00Z');
      await changes.recordEdit(ref, 'Хотим в Анталью 14 октября', at);

      expect(await changes.recordEdit(ref, 'Хотим в Анталью 14 октября', at)).toBe('unchanged');
      expect((await messageOf(ref)).editHistory).toHaveLength(1);
    });

    it('keeps the newest version when an older edit comes late', async () => {
      const ref = await seed();
      await changes.recordEdit(ref, 'Хотим в Анталью 15 октября', new Date('2026-10-09T08:02:00Z'));

      expect(
        await changes.recordEdit(
          ref,
          'Хотим в Анталью 14 октября',
          new Date('2026-10-09T08:01:00Z'),
        ),
      ).toBe('stale');
      expect(await messageOf(ref)).toMatchObject({
        text: 'Хотим в Анталью 15 октября',
        editHistory: [expect.objectContaining({ text: 'Хотим в Анталью 12 октября' })],
      });
    });

    it('says when the message is not stored', async () => {
      expect(await changes.recordEdit(unknown, 'текст', new Date())).toBe('missing');
    });
  });

  describe('a deletion', () => {
    it('marks the message deleted, keeps its text, and changes nothing the second time', async () => {
      const ref = await seed();
      const at = new Date('2026-10-09T08:05:00Z');

      expect(await changes.recordRevoke(ref, at)).toBe('revoked');
      expect(await changes.recordRevoke(ref, new Date('2026-10-09T08:06:00Z'))).toBe('unchanged');

      expect(await messageOf(ref)).toMatchObject({
        deletedAt: at,
        text: 'Хотим в Анталью 12 октября',
      });
    });

    it('says when the message is not stored', async () => {
      expect(await changes.recordRevoke(unknown, new Date())).toBe('missing');
    });
  });

  describe('a delivery status', () => {
    it('moves an outgoing message forward: sent, delivered, read', async () => {
      const ref = await seedOutgoing();

      expect(await changes.recordStatus(ref, 'sent')).toBe('updated');
      expect(await changes.recordStatus(ref, 'delivered')).toBe('updated');
      expect(await changes.recordStatus(ref, 'read')).toBe('updated');
      expect((await messageOf(ref)).status).toBe('read');
    });

    it('never moves it back, whatever order the statuses come in', async () => {
      const ref = await seedOutgoing();
      await changes.recordStatus(ref, 'read');

      expect(await changes.recordStatus(ref, 'delivered')).toBe('unchanged');
      expect(await changes.recordStatus(ref, 'sent')).toBe('unchanged');
      expect(await changes.recordStatus(ref, 'read')).toBe('unchanged');
      expect((await messageOf(ref)).status).toBe('read');
    });

    it('fails a message that was not delivered, with its reason cut short', async () => {
      const ref = await seedOutgoing();
      await changes.recordStatus(ref, 'sent');

      expect(await changes.recordStatus(ref, 'failed', 'x'.repeat(1_000))).toBe('updated');
      expect(await messageOf(ref)).toMatchObject({
        status: 'failed',
        error: 'x'.repeat(MESSAGE_ERROR_MAX_LENGTH),
      });
      expect(await changes.recordStatus(ref, 'delivered')).toBe('unchanged');
    });

    it('never fails a message that was delivered, nor revives a cancelled one', async () => {
      const delivered = await seedOutgoing();
      await changes.recordStatus(delivered, 'delivered');
      const cancelled = await seed({
        direction: 'out',
        author: 'ai',
        status: 'cancelled',
        text: 'Ответ, который менеджер опередил',
      });

      expect(await changes.recordStatus(delivered, 'failed', 'too late')).toBe('unchanged');
      expect(await changes.recordStatus(cancelled, 'sent')).toBe('unchanged');
      expect(await messageOf(delivered)).toMatchObject({ status: 'delivered', error: null });
      expect((await messageOf(cancelled)).status).toBe('cancelled');
    });

    it('leaves an incoming message as it is', async () => {
      const ref = await seed();

      expect(await changes.recordStatus(ref, 'read')).toBe('unchanged');
      expect((await messageOf(ref)).status).toBe('received');
    });

    it('says when the message is not stored', async () => {
      expect(await changes.recordStatus(unknown, 'delivered')).toBe('missing');
    });
  });

  describe('a reaction', () => {
    it("keeps the customer's newest reaction, whatever order they come in", async () => {
      const ref = await seedOutgoing();
      const first = new Date('2026-10-09T08:01:00Z');
      const second = new Date('2026-10-09T08:02:00Z');

      expect(await changes.recordReaction(ref, '👍', second)).toBe('updated');
      expect(await changes.recordReaction(ref, '❤️', first)).toBe('unchanged');
      expect(await changes.recordReaction(ref, '👍', second)).toBe('unchanged');

      expect(await messageOf(ref)).toMatchObject({ reaction: '👍', reactedAt: second });
    });

    it('takes a reaction back', async () => {
      const ref = await seedOutgoing();
      await changes.recordReaction(ref, '👍', new Date('2026-10-09T08:01:00Z'));

      expect(await changes.recordReaction(ref, null, new Date('2026-10-09T08:02:00Z'))).toBe(
        'updated',
      );

      expect((await messageOf(ref)).reaction).toBeNull();
    });

    it('is refused for a contact the allow-list no longer has, and missing for no message', async () => {
      const ref = await seedOutgoing();

      expect(await changesListing([]).recordReaction(ref, '👍', new Date())).toBe('refused');
      expect(await changes.recordReaction(unknown, '👍', new Date())).toBe('missing');
      expect((await messageOf(ref)).reaction).toBeNull();
    });
  });

  describe('a contact the allow-list no longer has', () => {
    it('is not edited, deleted or given a status: each is refused and the row stays as it was', async () => {
      const incoming = await seed();
      const outgoing = await seedOutgoing();
      const before = [await messageOf(incoming), await messageOf(outgoing)];
      const other = changesListing(['996000000000']);

      expect(await other.recordEdit(incoming, 'Новый текст', new Date())).toBe('refused');
      expect(await other.recordRevoke(incoming, new Date())).toBe('refused');
      expect(await other.recordStatus(outgoing, 'sent')).toBe('refused');
      expect(await changesListing([]).recordStatus(outgoing, 'failed', 'x')).toBe('refused');

      expect([await messageOf(incoming), await messageOf(outgoing)]).toEqual(before);
    });

    it('is changed while its number is on the list', async () => {
      const incoming = await seed();
      const outgoing = await seedOutgoing();
      const listing = changesListing([await phoneOf(incoming), await phoneOf(outgoing)]);

      expect(await listing.recordEdit(incoming, 'Новый текст', new Date())).toBe('edited');
      expect(await listing.recordRevoke(incoming, new Date())).toBe('revoked');
      expect(await listing.recordStatus(outgoing, 'sent')).toBe('updated');
    });

    it('still says missing for a message that is not stored', async () => {
      const none = changesListing([]);

      expect(await none.recordEdit(unknown, 'текст', new Date())).toBe('missing');
      expect(await none.recordRevoke(unknown, new Date())).toBe('missing');
      expect(await none.recordStatus(unknown, 'sent')).toBe('missing');
    });
  });
});
```

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `pnpm test`

Expected: FAIL. `Test Files  7 failed | 130 passed (137)` и `Tests  22 failed | 1884 passed (1906)`. `waha-events.int-spec.ts` и `whatsapp-contacts.int-spec.ts` не загружаются (`Cannot find module '../src/channels/whatsapp/waha-events.js'`, `…/whatsapp-contacts.js'`); тестовый канал уже асинхронный, а обработчик ещё нет — в `channel-event-processor.int-spec.ts`, `channel-pipeline.int-spec.ts` и `message-sender.int-spec.ts` падают тесты чтения событий (`TypeError: updates is not iterable`, 13 раз; `expected TypeError: updates is not iterable to be an instance of TerminalJobError`, `expected 'updates is not iterable' to be 'could not read the event: Error'`); в `message-changes.int-spec.ts` — три (`changes.recordReaction is not a function`), в `conversations-store.int-spec.ts` — один (`expected { outcome: 'created', …(3) } to match object { outcome: 'created', …(2) }`).

- [ ] **Step 3: Написать реализацию**

Замените содержимое `apps/api/src/channels/channel-gateway.ts` целиком на:

```ts
import type { Readable } from 'node:stream';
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
 * outgoing message, the customer's reaction to a message (an emoji; null — taken back). Every id of
 * a message is in its canonical form (`messages.external_id`). `connected`: the channel's session
 * works (again) — the gateway's own business (ChannelGateway.connected).
 */
export type ChannelUpdate =
  | { kind: 'inbound'; message: InboundMessage }
  | { kind: 'from-phone'; message: PhoneMessage }
  | { kind: 'edit'; ref: MessageRef; text: string; editedAt: Date }
  | { kind: 'revoke'; ref: MessageRef; revokedAt: Date }
  | { kind: 'status'; ref: MessageRef; status: DeliveryStatus; error?: string }
  | { kind: 'reaction'; ref: MessageRef; emoji: string | null; reactedAt: Date }
  | { kind: 'connected'; at: Date };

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
 * message and shown in «Ошибки».
 */
export class ChannelSendError extends Error {
  override readonly name = 'ChannelSendError';

  constructor(
    reason: string,
    readonly retryable: boolean,
    /** The channel may have taken the message (no answer, a timeout, a 5xx): it is not sent again. */
    readonly outcomeUnknown = false,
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
  /** A new id for an outgoing message, in the canonical form `messages.external_id` stores. */
  newMessageId(signal: AbortSignal): Promise<string>;
  /**
   * Shows the customer that a reply is coming (WhatsApp: the chat read, then "typing…"), before the
   * pause of typing; `send` ends it. Only a courtesy: message.send logs a failure and goes on.
   */
  prepare(message: OutgoingMessage, signal: AbortSignal): Promise<void>;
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
   * reaction wins whatever order they come in; the same one again is `unchanged`.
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
            sql`(${messages.reactedAt} is null or ${messages.reactedAt} < ${reactedAt})`,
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
    return (await this.allowList.admits(ref.channel, identities)) ? 'admitted' : 'refused';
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

Замените содержимое `apps/api/src/conversations/conversations-store.ts` целиком на:

```ts
import { Inject, Injectable } from '@nestjs/common';
import { and, eq, inArray, isNull, or, sql } from 'drizzle-orm';
import type pg from 'pg';
import { type Tx, withTransaction } from '../db/client.js';
import { DATABASE_POOL } from '../db/database.module.js';
import {
  attachments,
  type Channel,
  conversations,
  customerIdentities,
  customers,
  messages,
  type MessageType,
} from '../db/schema.js';
import { ContactAllowList, type ContactIdentity } from './contact-allow-list.js';
import { cancelQueuedAiReplies } from './conversation-modes.js';
import { withoutCustomerData } from './data-error.js';

/** A file of an incoming message, as the channel describes it before `media.fetch` copies it. */
export interface InboundAttachment {
  mimeType?: string;
  fileName?: string;
  /** Bytes. */
  size?: number;
  /** Seconds. */
  duration?: number;
}

/** A message a customer wrote, as a channel read it from its event. */
export interface InboundMessage {
  channel: Channel;
  /** How the channel names the sender; at least one. The first one known finds the customer. */
  identities: readonly ContactIdentity[];
  /** The name the channel shows (WhatsApp: the push name); kept only while the customer has none. */
  name?: string;
  /**
   * The contact existed in the channel before the number was connected (part 3): a conversation
   * started by this message is a manager's (`human`), not the AI's. Ignored for a conversation that
   * exists.
   */
  preexisting?: boolean;
  /** The channel's id of the message: a repeated delivery is recognised by it. */
  externalId: string;
  type: MessageType;
  /** The text, or the caption of a file; null for none. */
  text: string | null;
  /** When the customer wrote it, by the channel's clock. */
  occurredAt: Date;
  attachments?: readonly InboundAttachment[];
}

/**
 * A message a manager wrote from the phone (WhatsApp: `fromMe` with `source: app`), as the channel
 * read it: it is already sent. The identities name the customer it was written to.
 */
export type PhoneMessage = Omit<InboundMessage, 'name' | 'preexisting'>;

export type InboundOutcome =
  /** The allow-list does not have the contact: nothing was written. */
  | { outcome: 'refused' }
  /** `created` — stored now; `duplicate` — stored before, nothing changed. */
  | {
      outcome: 'created' | 'duplicate';
      customerId: string;
      conversationId: string;
      messageId: string;
      /**
       * Other customers the message's identities name (the number one customer's, the LID
       * another's): the first known decided, the rest are only reported — a manager merges them.
       */
      otherCustomers?: string[];
    };

/**
 * Customers, their conversations and their messages: the only way the channels write them (spec,
 * section 3, module `conversations`). Every write is one short transaction without calls outside
 * the database; every one is safe to repeat (a job retried, an event delivered twice).
 *
 * A contact the allow-list does not have (ContactAllowList) is refused before anything is written:
 * the channel's own check where the event comes in (parts 2–3) is the first line, this the last.
 */
@Injectable()
export class ConversationsStore {
  constructor(
    @Inject(DATABASE_POOL) private readonly pool: pg.Pool,
    private readonly allowList: ContactAllowList,
  ) {}

  /**
   * Stores a message a customer wrote: finds or creates the customer by any of the identities (and
   * adds the ones that are new), finds or creates the conversation with them in the channel — in
   * `ai` mode, or `human` for a preexisting contact — and adds the message with its files, once.
   * A new message opens a closed conversation, moves its times forward (never back: events come
   * in any order) and adds one to its unread count.
   */
  async recordInbound(message: InboundMessage): Promise<InboundOutcome> {
    return this.#record(message, 'customer');
  }

  /**
   * Stores a message a manager wrote from the phone (spec, section 8): already sent, by a manager.
   * The manager answers from now on: the conversation goes to `human` — a conversation the phone
   * starts is a manager's from the outset — and the AI's replies not sent yet are cancelled (spec,
   * section 11). The customer's unread count and time stay as they are.
   */
  async recordFromPhone(message: PhoneMessage): Promise<InboundOutcome> {
    return this.#record(message, 'phone');
  }

  async #record(message: InboundMessage, from: 'customer' | 'phone'): Promise<InboundOutcome> {
    if (message.identities.length === 0) throw new Error('a message needs an identity');
    if (!(await this.allowList.admits(message.channel, message.identities))) {
      return { outcome: 'refused' };
    }
    return withoutCustomerData('store a message', () =>
      withTransaction(this.pool, async (tx) => {
        const { customerId, otherCustomers } = await this.#customerOf(tx, message);
        const conversation = await this.#conversationOf(tx, message, customerId, from);
        const [inserted] = await tx
          .insert(messages)
          .values({
            conversationId: conversation,
            channel: message.channel,
            direction: from === 'customer' ? 'in' : 'out',
            author: from === 'customer' ? 'customer' : 'manager',
            type: message.type,
            text: message.text,
            externalId: message.externalId,
            status: from === 'customer' ? 'received' : 'sent',
            occurredAt: message.occurredAt,
          })
          .onConflictDoNothing({ target: [messages.channel, messages.externalId] })
          .returning({ id: messages.id });
        if (inserted === undefined) {
          const [existing] = await tx
            .select({ id: messages.id, conversationId: messages.conversationId })
            .from(messages)
            .where(
              and(
                eq(messages.channel, message.channel),
                eq(messages.externalId, message.externalId),
              ),
            );
          return {
            outcome: 'duplicate',
            customerId,
            conversationId: existing!.conversationId,
            messageId: existing!.id,
            ...(otherCustomers.length > 0 ? { otherCustomers } : {}),
          };
        }
        const files = message.attachments ?? [];
        if (files.length > 0) {
          await tx.insert(attachments).values(
            files.map((file, position) => ({
              messageId: inserted.id,
              position,
              mimeType: file.mimeType,
              fileName: file.fileName,
              size: file.size,
              duration: file.duration,
            })),
          );
        }
        const latest = sql`greatest(${conversations.lastMessageAt}, ${message.occurredAt})`;
        if (from === 'customer') {
          await tx
            .update(conversations)
            .set({
              status: 'open',
              lastMessageAt: latest,
              lastCustomerMessageAt: sql`greatest(${conversations.lastCustomerMessageAt}, ${message.occurredAt})`,
              unreadCount: sql`${conversations.unreadCount} + 1`,
            })
            .where(eq(conversations.id, conversation));
        } else {
          await tx
            .update(conversations)
            .set({ status: 'open', mode: 'human', lastMessageAt: latest })
            .where(eq(conversations.id, conversation));
          await cancelQueuedAiReplies(tx, conversation);
        }
        return {
          outcome: 'created',
          customerId,
          conversationId: conversation,
          messageId: inserted.id,
          ...(otherCustomers.length > 0 ? { otherCustomers } : {}),
        };
      }),
    );
  }

  /**
   * The customer one of the identities names, or a new one. The identities are locked first (a
   * transaction-level advisory lock on each, in one order), so two first messages of a new contact
   * arriving at once make one customer, not two.
   */
  async #customerOf(
    tx: Tx,
    message: InboundMessage | PhoneMessage,
  ): Promise<{ customerId: string; otherCustomers: string[] }> {
    const keys = [
      ...new Set(
        message.identities.map(
          (identity) => `${message.channel}:${identity.kind}:${identity.externalId}`,
        ),
      ),
    ].sort();
    for (const key of keys) {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0))`);
    }
    const known = await tx
      .select({
        customerId: customerIdentities.customerId,
        kind: customerIdentities.kind,
        externalId: customerIdentities.externalId,
      })
      .from(customerIdentities)
      .where(
        and(
          eq(customerIdentities.channel, message.channel),
          inArray(
            customerIdentities.externalId,
            message.identities.map((identity) => identity.externalId),
          ),
        ),
      );
    const match = (identity: ContactIdentity) =>
      known.find((row) => row.kind === identity.kind && row.externalId === identity.externalId);
    const phone = message.identities.find((identity) => identity.kind === 'phone')?.externalId;
    const name = 'name' in message ? message.name : undefined;
    // The first identity of the message that is known decides: the channel names its best first.
    const found = message.identities.map(match).find((row) => row !== undefined);
    let customerId: string;
    if (found === undefined) {
      const [created] = await tx
        .insert(customers)
        .values({ phone: phone ?? null, name: name ?? null })
        .returning({ id: customers.id });
      customerId = created!.id;
    } else {
      customerId = found.customerId;
      // What the customer did not have yet: a number, a name. Written only when there is one to
      // add; the condition is built here, so the statement never reaches another customer's row.
      const fill = [
        ...(phone === undefined ? [] : [isNull(customers.phone)]),
        ...(name === undefined ? [] : [isNull(customers.name)]),
      ];
      if (fill.length > 0) {
        await tx
          .update(customers)
          .set({
            phone: sql`coalesce(${customers.phone}, ${phone ?? null})`,
            name: sql`coalesce(${customers.name}, ${name ?? null})`,
          })
          .where(and(eq(customers.id, customerId), or(...fill)));
      }
    }
    const missing = message.identities.filter((identity) => match(identity) === undefined);
    if (missing.length > 0) {
      await tx
        .insert(customerIdentities)
        .values(
          missing.map((identity) => ({
            customerId,
            channel: message.channel,
            kind: identity.kind,
            externalId: identity.externalId,
          })),
        )
        .onConflictDoNothing();
    }
    const otherCustomers = [
      ...new Set(
        message.identities
          .map(match)
          .filter((row) => row !== undefined && row.customerId !== customerId)
          .map((row) => row!.customerId),
      ),
    ];
    return { customerId, otherCustomers };
  }

  /**
   * The conversation with the customer in the channel, or a new one — the AI's, unless the contact
   * is preexisting or a manager starts it from the phone; locked until the commit.
   */
  async #conversationOf(
    tx: Tx,
    message: InboundMessage | PhoneMessage,
    customerId: string,
    from: 'customer' | 'phone',
  ): Promise<string> {
    const preexisting = 'preexisting' in message && message.preexisting === true;
    await tx
      .insert(conversations)
      .values({
        customerId,
        channel: message.channel,
        mode: preexisting || from === 'phone' ? 'human' : 'ai',
        preexisting,
      })
      .onConflictDoNothing({ target: [conversations.customerId, conversations.channel] });
    const [row] = await tx
      .select({ id: conversations.id })
      .from(conversations)
      .where(
        and(eq(conversations.customerId, customerId), eq(conversations.channel, message.channel)),
      )
      .for('update');
    return row!.id;
  }
}
```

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
import {
  CHANNEL_GATEWAYS,
  ChannelCallError,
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
    for (const update of updates) {
      const outcome = await this.#apply(event.id, update, gateway);
      this.logger.info({ eventId, update: update.kind, outcome }, 'channel event applied');
    }
    await this.db
      .update(channelEvents)
      .set({ processedAt: sql`now()` })
      .where(and(eq(channelEvents.id, eventId), isNull(channelEvents.processedAt)));
  }

  async #apply(eventId: string, update: ChannelUpdate, gateway: ChannelGateway): Promise<string> {
    switch (update.kind) {
      case 'inbound':
      case 'from-phone': {
        const result =
          update.kind === 'inbound'
            ? await this.store.recordInbound(update.message)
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

Создайте `apps/api/src/channels/whatsapp/whatsapp-contacts.ts`:

```ts
import { Injectable } from '@nestjs/common';
import { eq, isNotNull, notInArray, sql } from 'drizzle-orm';
import { withoutCustomerData } from '../../conversations/data-error.js';
import type { Db } from '../../db/client.js';
import { InjectDb } from '../../db/database.module.js';
import { whatsappContacts, whatsappSession } from '../../db/schema.js';
import { WAHA_SESSION } from './waha-intake.js';

/** What WAHA said of a listed number: its LID (or none known), and whether it is preexisting. */
export interface ResolvedContact {
  number: string;
  lid: string | null;
  /** Unknown until the moment of connection is known and WAHA could be asked. */
  preexisting: boolean | null;
}

/**
 * What the platform knows of the listed WhatsApp numbers and of the session (tables
 * `whatsapp_contacts`, `whatsapp_session`, stage 3 part 3): the LID of each number, whether the
 * owner's account talked to it before the platform was connected, and when that was. Only numbers
 * of the allow-list are ever here. Errors of the database say nothing of the numbers
 * (withoutCustomerData).
 */
@Injectable()
export class WhatsAppContacts {
  constructor(@InjectDb() private readonly db: Db) {}

  /** The listed number a LID belongs to, as far as WAHA told. */
  async numberOfLid(lid: string): Promise<string | undefined> {
    const [row] = await withoutCustomerData('read a WhatsApp contact', () =>
      this.db
        .select({ number: whatsappContacts.number })
        .from(whatsappContacts)
        .where(eq(whatsappContacts.lid, lid)),
    );
    return row?.number;
  }

  /** The LID and the mark of a listed number. */
  async contactOf(
    number: string,
  ): Promise<{ lid: string | undefined; preexisting: boolean } | undefined> {
    const [row] = await withoutCustomerData('read a WhatsApp contact', () =>
      this.db
        .select({ lid: whatsappContacts.lid, preexisting: whatsappContacts.preexisting })
        .from(whatsappContacts)
        .where(eq(whatsappContacts.number, number)),
    );
    return row === undefined
      ? undefined
      : { lid: row.lid ?? undefined, preexisting: row.preexisting === true };
  }

  /** Every known LID with its number: what the webhook admits a chat by LID with. */
  async lids(): Promise<Map<string, string>> {
    const rows = await withoutCustomerData('read the WhatsApp contacts', () =>
      this.db
        .select({ lid: whatsappContacts.lid, number: whatsappContacts.number })
        .from(whatsappContacts)
        .where(isNotNull(whatsappContacts.lid)),
    );
    return new Map(rows.map((row) => [row.lid!, row.number]));
  }

  /** The numbers known now, with what is known of each. */
  async all(): Promise<ResolvedContact[]> {
    return withoutCustomerData('read the WhatsApp contacts', () =>
      this.db
        .select({
          number: whatsappContacts.number,
          lid: whatsappContacts.lid,
          preexisting: whatsappContacts.preexisting,
        })
        .from(whatsappContacts),
    );
  }

  /**
   * Stores what WAHA said of a number. A LID another number had before (WhatsApp moved it) goes
   * to this one: the newest answer wins.
   */
  async save(contact: ResolvedContact): Promise<void> {
    await withoutCustomerData('store a WhatsApp contact', () =>
      this.db.transaction(async (tx) => {
        if (contact.lid !== null) {
          await tx
            .update(whatsappContacts)
            .set({ lid: null })
            .where(
              sql`${whatsappContacts.lid} = ${contact.lid} and ${whatsappContacts.number} <> ${contact.number}`,
            );
        }
        await tx
          .insert(whatsappContacts)
          .values({ ...contact, checkedAt: sql`now()` })
          .onConflictDoUpdate({
            target: whatsappContacts.number,
            set: { lid: contact.lid, preexisting: contact.preexisting, checkedAt: sql`now()` },
          });
      }),
    );
  }

  /** Forgets every number the allow-list no longer has (all of them for an empty list). */
  async keepOnly(numbers: readonly string[]): Promise<number> {
    const removed = await withoutCustomerData('remove WhatsApp contacts', () =>
      this.db
        .delete(whatsappContacts)
        .where(numbers.length === 0 ? undefined : notInArray(whatsappContacts.number, [...numbers]))
        .returning({ number: whatsappContacts.number }),
    );
    return removed.length;
  }

  /** When the session first worked; undefined before. */
  async connectedAt(): Promise<Date | undefined> {
    const [row] = await withoutCustomerData('read the WhatsApp session', () =>
      this.db
        .select({ connectedAt: whatsappSession.connectedAt })
        .from(whatsappSession)
        .where(eq(whatsappSession.name, WAHA_SESSION)),
    );
    return row?.connectedAt;
  }

  /** The session works: the first time is the moment of connection, later ones change nothing. */
  async markConnected(at: Date): Promise<void> {
    await withoutCustomerData('store the WhatsApp session', () =>
      this.db
        .insert(whatsappSession)
        .values({ name: WAHA_SESSION, connectedAt: at })
        .onConflictDoNothing(),
    );
  }

  /** The number was unlinked: the next one starts afresh, its contacts resolved again. */
  async forget(): Promise<void> {
    await withoutCustomerData('forget the WhatsApp session', () =>
      this.db.transaction(async (tx) => {
        await tx.delete(whatsappContacts);
        await tx.delete(whatsappSession).where(eq(whatsappSession.name, WAHA_SESSION));
      }),
    );
  }
}
```

Создайте `apps/api/src/channels/whatsapp/waha-events.ts`:

```ts
import { Injectable } from '@nestjs/common';
import * as z from 'zod';
import type { ContactIdentity } from '../../conversations/contact-allow-list.js';
import type { InboundAttachment } from '../../conversations/conversations-store.js';
import type { DeliveryStatus, MessageRef } from '../../conversations/message-changes.js';
import type { MessageType } from '../../db/schema.js';
import {
  ChannelEventShapeError,
  type ChannelUpdate,
  type StoredChannelEvent,
} from '../channel-gateway.js';
import { WAHA_SESSION_STATUSES } from './waha-client.js';
import { canonicalMessageId, chatOf } from './waha-ids.js';
import { WhatsAppContacts } from './whatsapp-contacts.js';

/*
 * The events of WAHA as the OpenAPI of 2026.9.2 documents them (`WAHAWebhookMessageAny`,
 * `…MessageAck`, `…MessageEdited`, `…MessageRevoked`, `…MessageReaction`, `…SessionStatus`): only
 * the documented fields that are read here, with limits; the rest of an event — `_data` of the
 * engine above all, which "may be changed anytime" — is never read. A field of another type is a
 * form this gateway does not read (ChannelEventShapeError: «Ошибки», by our id of the event).
 */

const ChatIdSchema = z.string().min(1).max(200);
const MessageIdSchema = z.string().min(1).max(300);
/** Seconds since 1970, as WAHA dates a message. */
const SecondsSchema = z.number().nonnegative().max(1e11);

const MediaSchema = z
  .looseObject({
    mimetype: z.string().max(200).nullish(),
    filename: z.string().max(500).nullish(),
  })
  .nullish();

/** `WAMessage`. `body` is the text or the caption; empty for a file without one. */
const MessageSchema = z.looseObject({
  id: MessageIdSchema,
  timestamp: SecondsSchema,
  from: ChatIdSchema,
  to: ChatIdSchema,
  fromMe: z.boolean(),
  body: z.string().max(65_536).nullish(),
  hasMedia: z.boolean(),
  media: MediaSchema,
});
type WahaMessage = z.infer<typeof MessageSchema>;

/** `WAMessageAckBody`: −1 ERROR, 0 PENDING, 1 SERVER, 2 DEVICE, 3 READ, 4 PLAYED. */
const AckSchema = z.looseObject({
  id: MessageIdSchema,
  from: ChatIdSchema,
  to: ChatIdSchema,
  fromMe: z.boolean(),
  ack: z.number().int().min(-1).max(4),
});

/** `WAMessageEditedBody`: the message with its new text, and the id of the one it replaces. */
const EditedSchema = MessageSchema.extend({ editedMessageId: MessageIdSchema });

/** `WAMessageRevokedBody`: the id of the deleted message, and the message that replaced it. */
const RevokedSchema = z.looseObject({
  revokedMessageId: MessageIdSchema.nullish(),
  after: MessageSchema.partial().nullish(),
  before: MessageSchema.partial().nullish(),
});

/** `WAMessageReaction`: an emoji, or an empty string for a reaction taken back. */
const ReactionSchema = z.looseObject({
  id: MessageIdSchema,
  timestamp: SecondsSchema,
  from: ChatIdSchema,
  to: ChatIdSchema,
  fromMe: z.boolean(),
  reaction: z.looseObject({ text: z.string().max(100), messageId: MessageIdSchema }),
});

/** `WASessionStatusBody`. */
const SessionStatusSchema = z.looseObject({ status: z.enum(WAHA_SESSION_STATUSES) });

/** The envelope as it was stored (without `me` and `environment`): the time is in milliseconds. */
const EnvelopeSchema = z.looseObject({
  timestamp: z.number().nonnegative(),
  payload: z.record(z.string(), z.unknown()),
});

/** What a file's MIME type makes of a message. */
function typeOf(message: WahaMessage): MessageType {
  if (!message.hasMedia) return 'text';
  const mimeType = message.media?.mimetype ?? '';
  if (mimeType.startsWith('image/')) return 'image';
  if (mimeType.startsWith('audio/')) return 'audio';
  if (mimeType.startsWith('video/')) return 'video';
  return mimeType === '' ? 'other' : 'document';
}

const STATUS_OF_ACK: Record<number, DeliveryStatus | undefined> = {
  [-1]: 'failed',
  0: undefined,
  1: 'sent',
  2: 'delivered',
  3: 'read',
  4: 'read',
};

/**
 * A message came before the moment the platform was connected is known. A plain error, so the
 * pipeline wraps it (ChannelCallError) and `webhook.process` retries it: history is never added,
 * so the message waits for the moment instead of being stored as a new one.
 */
export class WhatsAppNotConnectedYetError extends Error {
  override readonly name = 'WhatsAppNotConnectedYetError';

  constructor() {
    super('the moment the account was connected is not known yet');
  }
}

/** The customer behind a chat: the listed number and the LID WAHA gave for it, if any. */
interface Customer {
  number: string;
  identities: ContactIdentity[];
  preexisting: boolean;
}

/**
 * What a stored WAHA event means for the conversations (the `interpret` of WhatsApp's gateway).
 * The chat is the other party: `from`, or `to` for our own message. A chat by number is that
 * number; a chat by LID is the listed number the LID was resolved for (`whatsapp_contacts`) — or
 * nothing, for a LID nobody resolved (the webhook drops those; a list changed in between ends
 * here). Both ids go to the customer, the number first.
 *
 * - `message.any`: a message of the customer, or ours (`fromMe`) — from the phone, or the echo of
 *   one the platform sent, which the conversations layer finds stored. A message older than the
 *   first connection of the number is never added (spec, section 8: history is not imported).
 * - `message.ack`: the status of our own message (the customer's receipts of theirs are not kept).
 * - `message.edited`, `message.revoked`: the change of the message they name.
 * - `message.reaction`: the customer's; ours from the phone is not kept.
 * - `session.status`: WORKING is `connected`; the other statuses are the watchdog's (part 5).
 */
@Injectable()
export class WahaEventReader {
  constructor(private readonly contacts: WhatsAppContacts) {}

  async read(event: StoredChannelEvent): Promise<ChannelUpdate[]> {
    const envelope = this.#parse(event, EnvelopeSchema, event.payload);
    const payload = envelope.payload;
    switch (event.event) {
      case 'message.any':
        return this.#message(event, this.#parse(event, MessageSchema, payload));
      case 'message.ack': {
        const ack = this.#parse(event, AckSchema, payload);
        const status = STATUS_OF_ACK[ack.ack];
        if (!ack.fromMe || status === undefined) return [];
        if ((await this.#customerOf(ack.to)) === undefined) return [];
        return [
          {
            kind: 'status',
            ref: this.#ref(event, ack.id),
            status,
            ...(status === 'failed' ? { error: 'WhatsApp did not deliver the message' } : {}),
          },
        ];
      }
      case 'message.edited': {
        const edited = this.#parse(event, EditedSchema, payload);
        if ((await this.#customerOf(edited.fromMe ? edited.to : edited.from)) === undefined) {
          return [];
        }
        return [
          {
            kind: 'edit',
            ref: this.#ref(event, edited.editedMessageId),
            text: edited.body ?? '',
            editedAt: new Date(edited.timestamp * 1000),
          },
        ];
      }
      case 'message.revoked': {
        const revoked = this.#parse(event, RevokedSchema, payload);
        const message = revoked.after ?? revoked.before;
        const id = revoked.revokedMessageId ?? revoked.before?.id;
        if (message?.from === undefined || message.to === undefined || id === undefined) {
          throw new ChannelEventShapeError(event.id);
        }
        if ((await this.#customerOf(message.fromMe ? message.to : message.from)) === undefined) {
          return [];
        }
        const at = revoked.after?.timestamp;
        return [
          {
            kind: 'revoke',
            ref: this.#ref(event, id),
            revokedAt: new Date(at === undefined ? envelope.timestamp : at * 1000),
          },
        ];
      }
      case 'message.reaction': {
        const reaction = this.#parse(event, ReactionSchema, payload);
        if (reaction.fromMe) return [];
        if ((await this.#customerOf(reaction.from)) === undefined) return [];
        return [
          {
            kind: 'reaction',
            ref: this.#ref(event, reaction.reaction.messageId),
            emoji: reaction.reaction.text === '' ? null : reaction.reaction.text,
            reactedAt: new Date(reaction.timestamp * 1000),
          },
        ];
      }
      case 'session.status': {
        const { status } = this.#parse(event, SessionStatusSchema, payload);
        return status === 'WORKING'
          ? [{ kind: 'connected', at: new Date(envelope.timestamp) }]
          : [];
      }
      default:
        throw new ChannelEventShapeError(event.id);
    }
  }

  async #message(event: StoredChannelEvent, message: WahaMessage): Promise<ChannelUpdate[]> {
    const customer = await this.#customerOf(message.fromMe ? message.to : message.from);
    if (customer === undefined) return [];
    // The form of the id is checked first: a message WhatsApp could not have sent is refused at
    // once, whether or not the moment of the connection is known yet.
    const { externalId } = this.#ref(event, message.id);
    const occurredAt = new Date(message.timestamp * 1000);
    const connectedAt = await this.contacts.connectedAt();
    // History the account had before the platform was connected is never added (spec, 8). Until
    // the moment is known, nothing is added either: the job is retried (the session's WORKING, or
    // whatsapp.contacts, records the moment within minutes).
    if (connectedAt === undefined) throw new WhatsAppNotConnectedYetError();
    // WAHA dates a message in whole seconds: compare in seconds, so a message of the very second
    // of the connection is kept.
    if (Math.floor(occurredAt.getTime() / 1000) < Math.floor(connectedAt.getTime() / 1000)) {
      return [];
    }
    const attachments: InboundAttachment[] = message.hasMedia
      ? [
          {
            ...(message.media?.mimetype ? { mimeType: message.media.mimetype } : {}),
            ...(message.media?.filename ? { fileName: message.media.filename } : {}),
          },
        ]
      : [];
    const common = {
      channel: 'whatsapp' as const,
      identities: customer.identities,
      externalId,
      type: typeOf(message),
      text:
        message.body === undefined || message.body === null || message.body === ''
          ? null
          : message.body,
      occurredAt,
      attachments,
    };
    if (message.fromMe) return [{ kind: 'from-phone', message: common }];
    return [
      {
        kind: 'inbound',
        message: { ...common, ...(customer.preexisting ? { preexisting: true } : {}) },
      },
    ];
  }

  /** The listed customer behind a chat id, or undefined for any chat that is not one. */
  async #customerOf(chatId: string): Promise<Customer | undefined> {
    const chat = chatOf(chatId);
    let number: string | undefined;
    if (chat.kind === 'phone') number = chat.number;
    else if (chat.kind === 'lid') number = await this.contacts.numberOfLid(chat.lid);
    if (number === undefined) return undefined;
    const known = await this.contacts.contactOf(number);
    const lid = chat.kind === 'lid' ? chat.lid : known?.lid;
    return {
      number,
      identities: [
        { kind: 'phone', externalId: number },
        ...(lid === undefined ? [] : [{ kind: 'lid' as const, externalId: lid }]),
      ],
      preexisting: known?.preexisting ?? false,
    };
  }

  #ref(event: StoredChannelEvent, id: string): MessageRef {
    const externalId = canonicalMessageId(id);
    if (externalId === undefined) throw new ChannelEventShapeError(event.id);
    return { channel: 'whatsapp', externalId };
  }

  #parse<T>(event: StoredChannelEvent, schema: z.ZodType<T>, value: unknown): T {
    const parsed = schema.safeParse(value);
    if (!parsed.success) throw new ChannelEventShapeError(event.id);
    return parsed.data;
  }
}
```

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `pnpm test`

Expected: PASS. `Test Files  137 passed (137)` и `Tests  1928 passed (1928)`.

- [ ] **Step 5: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Test Files  137 passed (137)` и `Tests  1928 passed (1928)`.

- [ ] **Step 6: Коммит**

```bash
git add apps/api/src apps/api/test
git commit -m "feat(whatsapp): WAHA's events read by the OpenAPI — LIDs of the listed numbers, history before the connection left out, reactions, the session working" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Run: `git status --short`

Expected: пустой вывод.

### Task 6: Приём по LID, реакции, состояние сессии, повтор старой доставки

Webhook допускает чат по LID разрешённого номера, хранит реакции разрешённых чатов и состояние сессии, отбрасывает подписанную доставку старше недели.

**Files:**
- Create: `apps/api/src/channels/whatsapp/lid-directory.ts`, `apps/api/src/channels/whatsapp/waha-names.ts`
- Modify: `apps/api/src/channels/whatsapp/waha-intake.ts` (весь файл), `apps/api/src/channels/channel-intake.ts` (весь файл: причина `stale`), `apps/api/src/channels/channels-web.module.ts` (весь файл), `apps/api/src/channels/whatsapp/whatsapp-contacts.ts` (весь файл: `WAHA_SESSION` из `waha-names.ts` — без цикла импортов)
- Test: `apps/api/src/channels/whatsapp/lid-directory.spec.ts`; `apps/api/src/channels/whatsapp/waha-intake.spec.ts`, `apps/api/test/webhook-intake.int-spec.ts` (весь файл каждый)

**Interfaces:**
- Consumes (Task 5): `WhatsAppContacts.lids`; (Task 2): `SettingsService.invalidate`.
- Produces: `LidDirectory.numberOf(lid)`, `LID_CACHE_MS`, `LidSource`; `STALE_EVENT_MS`; причина `stale`; `WahaIntake(config, settings, lids)`; `WAHA_SESSION`, `WAHA_EVENTS` — в `waha-names.ts` (их по-прежнему экспортирует и `waha-intake.ts`).

- [ ] **Step 1: Написать падающие тесты**

Создайте `apps/api/src/channels/whatsapp/lid-directory.spec.ts`:

```ts
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LID_CACHE_MS, LidDirectory } from './lid-directory.js';

const LID = '123456789012345';
const NUMBER = '996555000111';

/** Lets a read started in the background finish (the timers of the test are real). */
const settle = () => new Promise<void>((resolve) => setImmediate(resolve));

describe('the LIDs the webhook knows', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['performance'] });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('reads them once per period, and picks up a new one in the background after it', async () => {
    let known = new Map<string, string>();
    let reads = 0;
    const directory = new LidDirectory({
      lids: () => {
        reads += 1;
        return Promise.resolve(known);
      },
    });
    expect(await directory.numberOf(LID)).toBeUndefined();

    known = new Map([[LID, NUMBER]]);
    expect(await directory.numberOf(LID)).toBeUndefined();
    vi.advanceTimersByTime(LID_CACHE_MS);
    // The values read before are given at once while the next read runs.
    expect(await directory.numberOf(LID)).toBeUndefined();
    await settle();

    expect(await directory.numberOf(LID)).toBe(NUMBER);
    expect(reads).toBe(2);
  });

  it('keeps what it read when a later read fails', async () => {
    let failing = false;
    const directory = new LidDirectory({
      lids: () =>
        failing
          ? Promise.reject(new Error('database down'))
          : Promise.resolve(new Map([[LID, NUMBER]])),
    });
    expect(await directory.numberOf(LID)).toBe(NUMBER);

    failing = true;
    vi.advanceTimersByTime(LID_CACHE_MS);
    await directory.numberOf(LID);
    await settle();

    expect(await directory.numberOf(LID)).toBe(NUMBER);
  });
});
```

Замените содержимое `apps/api/src/channels/whatsapp/waha-intake.spec.ts` целиком на:

```ts
import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { loadConfig } from '../../config/config.js';
import { SettingsService } from '../../settings/settings.service.js';
import type { Reception } from '../channel-intake.js';
import { LidDirectory } from './lid-directory.js';
import { STALE_EVENT_MS, WahaIntake } from './waha-intake.js';

const KEY = 'test-webhook-key-0123456789abcdef0123';
const LISTED = '996555000111';
const OTHER = '996555000222';
/** The LID WAHA gave for LISTED, and one for OTHER. */
const LISTED_LID = '123456789012345';
const OTHER_LID = '223456789012345';
/** When the events of this file were made: now, so none of them is stale. */
const NOW = Date.now();

/**
 * An intake whose allow-list has `numbers`, and how many times it read the settings and the LIDs;
 * `key: null` — no webhook key is configured. The LIDs of LISTED and OTHER are resolved.
 */
function intakeListing(numbers: string[], key: string | null = KEY) {
  const lids = {
    reads: 0,
    lids() {
      lids.reads += 1;
      return Promise.resolve(
        new Map([
          [LISTED_LID, LISTED],
          [OTHER_LID, OTHER],
        ]),
      );
    },
  };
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
  const intake = new WahaIntake(
    config,
    new SettingsService(source, { warn: () => undefined }),
    new LidDirectory(lids),
  );
  return { intake, source, lids };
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
function event(name: string, payload: Record<string, unknown>, session = 'default', at = NOW) {
  return JSON.stringify({
    id: 'evt_01K8TESTINTAKE000000000000',
    timestamp: at,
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
        timestamp: NOW,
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

    for (const name of ['message.any', 'message.ack', 'message.edited', 'message.reaction']) {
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

  it.each(['message.any', 'message.ack', 'message.edited', 'message.reaction'])(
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
    ['the LID of a number that is not listed', `${OTHER_LID}@lid`, 'not-listed'],
    ['a chat id of an unknown form', `${LISTED}@example`, 'unknown-chat'],
  ])('drops a message of %s, even with a listed number in it', async (_name, chat, reason) => {
    const { intake } = intakeListing([LISTED]);

    expect(
      await intake.receive(
        delivery(event('message.any', incoming(chat, { participant: `${LISTED}@c.us` }))),
      ),
    ).toEqual(droppedAs('message.any', reason));
  });

  it('admits a chat by the LID WAHA gave for a listed number, either way', async () => {
    const { intake } = intakeListing([LISTED]);

    for (const message of [incoming(`${LISTED_LID}@lid`), outgoing(`${LISTED_LID}@lid`)]) {
      expect((await intake.receive(delivery(event('message.any', message)))).outcome).toBe(
        'admitted',
      );
    }
  });

  it('drops the chat of a LID at once when its number leaves the list', async () => {
    let numbers = [LISTED];
    const config = loadConfig({
      DATABASE_URL: 'postgres://amin:amin@127.0.0.1:55432/amin',
      WAHA_WEBHOOK_HMAC_KEY: KEY,
    });
    const settings = new SettingsService(
      { load: () => Promise.resolve([{ key: 'whatsapp.allowedNumbers', value: numbers }]) },
      { warn: () => undefined },
    );
    const lids = { lids: () => Promise.resolve(new Map([[LISTED_LID, LISTED]])) };
    const intake = new WahaIntake(config, settings, new LidDirectory(lids));
    const body = event('message.any', incoming(`${LISTED_LID}@lid`));
    expect((await intake.receive(delivery(body))).outcome).toBe('admitted');

    numbers = [];
    settings.invalidate();

    expect(await intake.receive(delivery(body))).toEqual(droppedAs('message.any', 'not-listed'));
  });

  it('keeps the status of the session, which names no chat', async () => {
    const { intake } = intakeListing([]);

    const reception = await intake.receive(
      delivery(event('session.status', { name: 'default', status: 'WORKING', statuses: [] })),
    );

    expect(reception).toMatchObject({ outcome: 'admitted', event: 'session.status' });
    expect(JSON.stringify(reception)).not.toContain('996700000001');
  });

  it('drops the kinds of event it does not keep, naming only the known ones', async () => {
    const { intake } = intakeListing([LISTED]);
    const sides = incoming(`${LISTED}@c.us`);

    expect(await intake.receive(delivery(event('presence.update', sides)))).toEqual(
      droppedAs('other', 'unused-event'),
    );
    expect(await intake.receive(delivery(event(`${LISTED}.typed`, sides)))).toEqual(
      droppedAs('other', 'unused-event'),
    );
  });

  it('drops a signed delivery older than a week: one played back, not one WAHA makes', async () => {
    const { intake } = intakeListing([LISTED]);
    const old = Date.now() - STALE_EVENT_MS - 60_000;

    expect(
      await intake.receive(
        delivery(event('message.any', incoming(`${LISTED}@c.us`), 'default', old)),
      ),
    ).toEqual(droppedAs('message.any', 'stale'));
  });

  it('drops a signed delivery that has no timestamp as malformed', async () => {
    const { intake } = intakeListing([LISTED]);
    const body = JSON.parse(event('message.any', incoming(`${LISTED}@c.us`))) as Record<
      string,
      unknown
    >;
    delete body['timestamp'];

    expect(await intake.receive(delivery(JSON.stringify(body)))).toEqual(
      droppedAs('other', 'malformed'),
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

  it('reads the allow-list and the LIDs once for many events', async () => {
    const { intake, source, lids } = intakeListing([LISTED]);

    for (let i = 0; i < 20; i += 1) {
      await intake.receive(delivery(event('message.any', incoming(`${OTHER}@c.us`))));
      await intake.receive(delivery(event('message.any', incoming(`${LISTED}@c.us`))));
      await intake.receive(delivery(event('message.any', incoming(`${LISTED_LID}@lid`))));
      await intake.receive(delivery(event('message.any', incoming(`${OTHER_LID}9@lid`))));
    }

    expect(source.reads).toBe(1);
    expect(lids.reads).toBe(1);
  });

  it('admits no LID while the LIDs cannot be read', async () => {
    const config = loadConfig({
      DATABASE_URL: 'postgres://amin:amin@127.0.0.1:55432/amin',
      WAHA_WEBHOOK_HMAC_KEY: KEY,
    });
    const intake = new WahaIntake(
      config,
      new SettingsService(
        { load: () => Promise.resolve([{ key: 'whatsapp.allowedNumbers', value: [LISTED] }]) },
        { warn: () => undefined },
      ),
      new LidDirectory({
        lids: () => Promise.reject(new Error('database down')),
      }),
    );

    expect(
      await intake.receive(delivery(event('message.any', incoming(`${LISTED_LID}@lid`)))),
    ).toEqual(droppedAs('message.any', 'unknown-lid'));
  });
});
```

Замените содержимое `apps/api/test/webhook-intake.int-spec.ts` целиком на:

```ts
import { createHmac, randomUUID } from 'node:crypto';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { eq, like, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DroppedChannelEvents } from '../src/channels/dropped-channel-events.js';
import type { Db } from '../src/db/client.js';
import { DATABASE } from '../src/db/database.module.js';
import { channelEvents, settings, whatsappContacts } from '../src/db/schema.js';
import { BODY_LIMIT_BYTES } from '../src/http/create-http-app.js';
import { createTestApp } from './support/create-test-app.js';
import { createLogCapture } from './support/log-capture.js';

const KEY = 'test-webhook-key-0123456789abcdef0123';
/** Numbers of this file: tests of other files never list them. */
const numberOf = () => `9965${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`;
const LISTED = numberOf();
const OTHER = numberOf();
/** The LID WAHA gave for LISTED (the worker stored it: whatsapp.contacts). */
const LISTED_LID = String(Math.floor(Math.random() * 1e14)).padStart(15, '7');
const TEXT = 'Секретный текст клиента';
const SOURCE_PREFIX = 'evt_test_webhook_';

const sign = (body: Buffer, key = KEY) => createHmac('sha512', key).update(body).digest('hex');

/** A WAHA event of a chat, as the gateway sends it. */
function wahaEvent(chat: string, overrides: Record<string, unknown> = {}) {
  return {
    id: `${SOURCE_PREFIX}${randomUUID()}`,
    timestamp: Date.now(),
    session: 'default',
    engine: 'GOWS',
    event: 'message.any',
    payload: {
      id: `false_${chat}_3EB0${randomUUID().replaceAll('-', '').slice(0, 16).toUpperCase()}`,
      timestamp: Math.floor(Date.now() / 1000),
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
    await db.insert(whatsappContacts).values({ number: LISTED, lid: LISTED_LID });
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
    await db.delete(whatsappContacts).where(eq(whatsappContacts.number, LISTED));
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

  it('stores the message of a chat by the LID WAHA gave for a listed number', async () => {
    const event = wahaEvent(`${LISTED_LID}@lid`);

    expect((await deliver(event)).statusCode).toBe(200);

    expect(await storedEvents(event.id)).toHaveLength(1);
  });

  it('stores the reactions of a listed chat and the status of the session', async () => {
    const chat = `${LISTED}@c.us`;
    const reaction = wahaEvent(chat, {
      event: 'message.reaction',
      payload: {
        ...wahaEvent(chat).payload,
        reaction: { text: '👍', messageId: `true_${chat}_3EB0AA` },
      },
    });
    const status = wahaEvent(chat, {
      event: 'session.status',
      payload: { name: 'default', status: 'WORKING', statuses: [] },
    });

    for (const event of [reaction, status]) {
      expect((await deliver(event)).statusCode).toBe(200);
      expect(await storedEvents(event.id)).toHaveLength(1);
    }
  });

  it('keeps nothing of a signed delivery played back a week later', async () => {
    const event = wahaEvent(`${LISTED}@c.us`, { timestamp: Date.now() - 8 * 24 * 60 * 60 * 1000 });

    expect((await deliver(event)).statusCode).toBe(200);

    expect(await storedEvents(event.id)).toEqual([]);
  });

  it('drops the receipts, edits, deletions and reactions of a chat the allow-list does not have', async () => {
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

Expected: FAIL. `Test Files  3 failed | 135 passed (138)` и `Tests  3 failed | 1906 passed (1909)`. `lid-directory.spec.ts` и `waha-intake.spec.ts` не загружаются (`Cannot find module './lid-directory.js'`); в `webhook-intake.int-spec.ts` — три теста: чат по LID и реакция с состоянием сессии ещё отбрасываются (`expected [] to have a length of 1 but got +0`), доставка недельной давности ещё хранится (`expected [ { …(7) } ] to deeply equal []`).

- [ ] **Step 3: Написать реализацию**

Создайте `apps/api/src/channels/whatsapp/waha-names.ts`:

```ts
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
```

Замените содержимое `apps/api/src/channels/whatsapp/whatsapp-contacts.ts` целиком на:

```ts
import { Injectable } from '@nestjs/common';
import { eq, isNotNull, notInArray, sql } from 'drizzle-orm';
import { withoutCustomerData } from '../../conversations/data-error.js';
import type { Db } from '../../db/client.js';
import { InjectDb } from '../../db/database.module.js';
import { whatsappContacts, whatsappSession } from '../../db/schema.js';
import { WAHA_SESSION } from './waha-names.js';

/** What WAHA said of a listed number: its LID (or none known), and whether it is preexisting. */
export interface ResolvedContact {
  number: string;
  lid: string | null;
  /** Unknown until the moment of connection is known and WAHA could be asked. */
  preexisting: boolean | null;
}

/**
 * What the platform knows of the listed WhatsApp numbers and of the session (tables
 * `whatsapp_contacts`, `whatsapp_session`, stage 3 part 3): the LID of each number, whether the
 * owner's account talked to it before the platform was connected, and when that was. Only numbers
 * of the allow-list are ever here. Errors of the database say nothing of the numbers
 * (withoutCustomerData).
 */
@Injectable()
export class WhatsAppContacts {
  constructor(@InjectDb() private readonly db: Db) {}

  /** The listed number a LID belongs to, as far as WAHA told. */
  async numberOfLid(lid: string): Promise<string | undefined> {
    const [row] = await withoutCustomerData('read a WhatsApp contact', () =>
      this.db
        .select({ number: whatsappContacts.number })
        .from(whatsappContacts)
        .where(eq(whatsappContacts.lid, lid)),
    );
    return row?.number;
  }

  /** The LID and the mark of a listed number. */
  async contactOf(
    number: string,
  ): Promise<{ lid: string | undefined; preexisting: boolean } | undefined> {
    const [row] = await withoutCustomerData('read a WhatsApp contact', () =>
      this.db
        .select({ lid: whatsappContacts.lid, preexisting: whatsappContacts.preexisting })
        .from(whatsappContacts)
        .where(eq(whatsappContacts.number, number)),
    );
    return row === undefined
      ? undefined
      : { lid: row.lid ?? undefined, preexisting: row.preexisting === true };
  }

  /** Every known LID with its number: what the webhook admits a chat by LID with. */
  async lids(): Promise<Map<string, string>> {
    const rows = await withoutCustomerData('read the WhatsApp contacts', () =>
      this.db
        .select({ lid: whatsappContacts.lid, number: whatsappContacts.number })
        .from(whatsappContacts)
        .where(isNotNull(whatsappContacts.lid)),
    );
    return new Map(rows.map((row) => [row.lid!, row.number]));
  }

  /** The numbers known now, with what is known of each. */
  async all(): Promise<ResolvedContact[]> {
    return withoutCustomerData('read the WhatsApp contacts', () =>
      this.db
        .select({
          number: whatsappContacts.number,
          lid: whatsappContacts.lid,
          preexisting: whatsappContacts.preexisting,
        })
        .from(whatsappContacts),
    );
  }

  /**
   * Stores what WAHA said of a number. A LID another number had before (WhatsApp moved it) goes
   * to this one: the newest answer wins.
   */
  async save(contact: ResolvedContact): Promise<void> {
    await withoutCustomerData('store a WhatsApp contact', () =>
      this.db.transaction(async (tx) => {
        if (contact.lid !== null) {
          await tx
            .update(whatsappContacts)
            .set({ lid: null })
            .where(
              sql`${whatsappContacts.lid} = ${contact.lid} and ${whatsappContacts.number} <> ${contact.number}`,
            );
        }
        await tx
          .insert(whatsappContacts)
          .values({ ...contact, checkedAt: sql`now()` })
          .onConflictDoUpdate({
            target: whatsappContacts.number,
            set: { lid: contact.lid, preexisting: contact.preexisting, checkedAt: sql`now()` },
          });
      }),
    );
  }

  /** Forgets every number the allow-list no longer has (all of them for an empty list). */
  async keepOnly(numbers: readonly string[]): Promise<number> {
    const removed = await withoutCustomerData('remove WhatsApp contacts', () =>
      this.db
        .delete(whatsappContacts)
        .where(numbers.length === 0 ? undefined : notInArray(whatsappContacts.number, [...numbers]))
        .returning({ number: whatsappContacts.number }),
    );
    return removed.length;
  }

  /** When the session first worked; undefined before. */
  async connectedAt(): Promise<Date | undefined> {
    const [row] = await withoutCustomerData('read the WhatsApp session', () =>
      this.db
        .select({ connectedAt: whatsappSession.connectedAt })
        .from(whatsappSession)
        .where(eq(whatsappSession.name, WAHA_SESSION)),
    );
    return row?.connectedAt;
  }

  /** The session works: the first time is the moment of connection, later ones change nothing. */
  async markConnected(at: Date): Promise<void> {
    await withoutCustomerData('store the WhatsApp session', () =>
      this.db
        .insert(whatsappSession)
        .values({ name: WAHA_SESSION, connectedAt: at })
        .onConflictDoNothing(),
    );
  }

  /** The number was unlinked: the next one starts afresh, its contacts resolved again. */
  async forget(): Promise<void> {
    await withoutCustomerData('forget the WhatsApp session', () =>
      this.db.transaction(async (tx) => {
        await tx.delete(whatsappContacts);
        await tx.delete(whatsappSession).where(eq(whatsappSession.name, WAHA_SESSION));
      }),
    );
  }
}
```

Создайте `apps/api/src/channels/whatsapp/lid-directory.ts`:

```ts
import { Inject, Injectable } from '@nestjs/common';
import { WhatsAppContacts } from './whatsapp-contacts.js';

/** How long the web role reuses the LIDs it read: a LID resolved by the worker counts after it. */
export const LID_CACHE_MS = 30_000;

/** Where the LIDs come from: WhatsAppContacts, or a test's stand-in. */
export interface LidSource {
  lids(): Promise<Map<string, string>>;
}

/**
 * The LIDs of the listed numbers as the webhook reads them (stage 3 plan, section 3: «LID каждого
 * разрешённого номера узнаётся заранее»): read from `whatsapp_contacts` at most once per
 * LID_CACHE_MS for all events together, never per event — a dropped event costs no query. Until
 * the first read succeeds the webhook waits for it; a read that fails leaves the LIDs read before
 * (none, before the first): a LID nobody resolved is never admitted. The number a LID gives is
 * still checked against the allow-list, so a number taken off it is dropped at once whatever this
 * cache holds.
 */
@Injectable()
export class LidDirectory {
  #lids: ReadonlyMap<string, string> = new Map();
  #loadedAt: number | undefined;
  #readAt: number | undefined;
  #reading: Promise<void> | undefined;

  constructor(@Inject(WhatsAppContacts) private readonly source: LidSource) {}

  /** The listed number a LID was resolved for, as far as this process knows. */
  async numberOf(lid: string): Promise<string | undefined> {
    const now = performance.now();
    if (this.#readAt === undefined || now - this.#readAt >= LID_CACHE_MS) {
      this.#reading ??= this.#read().finally(() => {
        this.#reading = undefined;
      });
      if (this.#loadedAt === undefined) await this.#reading;
    }
    return this.#lids.get(lid);
  }

  async #read(): Promise<void> {
    const startedAt = performance.now();
    try {
      this.#lids = await this.source.lids();
      this.#loadedAt = startedAt;
    } catch {
      // The LIDs read before stay; the next call after a period asks again.
    }
    this.#readAt = startedAt;
  }
}
```

Замените содержимое `apps/api/src/channels/channel-intake.ts` целиком на:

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
  /** Signed, but older than a week: a delivery played back, not one WAHA is making. */
  'stale',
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

Замените содержимое `apps/api/src/channels/whatsapp/waha-intake.ts` целиком на:

```ts
import { Injectable } from '@nestjs/common';
import * as z from 'zod';
import type { AppConfig } from '../../config/config.js';
import { InjectConfig } from '../../config/config.module.js';
import { SettingsService } from '../../settings/settings.service.js';
import type { ChannelIntake, DropReason, Reception, WebhookDelivery } from '../channel-intake.js';
import { LidDirectory } from './lid-directory.js';
import { WAHA_EVENTS, WAHA_SESSION } from './waha-names.js';
import { chatOf } from './waha-ids.js';
import {
  hasValidWahaSignature,
  WAHA_HMAC_ALGORITHM_HEADER,
  WAHA_HMAC_HEADER,
} from './waha-signature.js';

// Defined apart, so the modules the intake depends on can use them without an import cycle.
export { WAHA_EVENTS, WAHA_SESSION };

/** The events of a listed chat that are kept: messages, receipts, edits, deletions, reactions. */
const CHAT_EVENTS: readonly string[] = [
  'message.any',
  'message.ack',
  'message.edited',
  'message.revoked',
  'message.reaction',
];

/**
 * A signed delivery older than this is dropped as `stale`: a delivery recorded and played back
 * later would otherwise be stored again once the cleanup (30 days) removed its row. WAHA retries a
 * delivery for seconds, not days.
 */
export const STALE_EVENT_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * The envelope of every WAHA event (docs/discovery/07-channels-refresh.md, section 3.4): only what
 * the intake reads; the rest is kept as it came.
 */
const EnvelopeSchema = z.looseObject({
  id: z.string().min(1).max(200),
  /** When the event was created, in milliseconds (the OpenAPI makes it required). */
  timestamp: z.number().nonnegative(),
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
 * A chat by LID is admitted when it is the LID WAHA gave for a listed number (LidDirectory: the
 * worker resolves them, `whatsapp.contacts`) and that number is still on the list; a LID nobody
 * resolved is never admitted (closed by default). The session's status has no chat: it is kept
 * for the worker (the moment of connection, the LIDs to resolve). A delivery older than
 * STALE_EVENT_MS is dropped.
 */
@Injectable()
export class WahaIntake implements ChannelIntake {
  readonly channel = 'whatsapp' as const;

  constructor(
    @InjectConfig() private readonly config: AppConfig,
    private readonly settings: SettingsService,
    private readonly lids: LidDirectory,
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
    const { id, timestamp, event, session, payload } = envelope.data;
    const label = (WAHA_EVENTS as readonly string[]).includes(event) ? event : 'other';
    if (session !== WAHA_SESSION) return dropped(label, 'other-session');
    if (Date.now() - timestamp > STALE_EVENT_MS) return dropped(label, 'stale');
    if (event === 'session.status') return admitted(envelope.data);
    if (!CHAT_EVENTS.includes(event)) return dropped(label, 'unused-event');

    // A deletion names the chat in the message that replaced the deleted one.
    const message = event === 'message.revoked' ? (payload['after'] ?? payload['before']) : payload;
    const sides = MessageSidesSchema.safeParse(message);
    if (!sides.success) return dropped(label, 'no-chat');
    const chat = chatOf(sides.data.fromMe ? sides.data.to : sides.data.from);
    let number: string;
    switch (chat.kind) {
      case 'phone':
        number = chat.number;
        break;
      case 'lid': {
        const resolved = await this.lids.numberOf(chat.lid);
        if (resolved === undefined) return dropped(label, 'unknown-lid');
        number = resolved;
        break;
      }
      case 'unknown':
        return dropped(label, 'unknown-chat');
      default:
        return dropped(label, chat.kind);
    }
    const allowed = await this.settings.get('whatsapp.allowedNumbers');
    if (!allowed.includes(number)) return dropped(label, 'not-listed');
    return admitted({ ...envelope.data, id, event });
  }
}

/** The event as it is kept: as it came, without the fields that are never stored. */
function admitted(envelope: Record<string, unknown> & { id: string; event: string }): Reception {
  const kept: Record<string, unknown> = { ...envelope };
  for (const field of NOT_KEPT) delete kept[field];
  return { outcome: 'admitted', sourceId: envelope.id, event: envelope.event, payload: kept };
}

function dropped(event: string, reason: DropReason): Reception {
  return { outcome: 'dropped', event, reason };
}
```

Замените содержимое `apps/api/src/channels/channels-web.module.ts` целиком на:

```ts
import { Module } from '@nestjs/common';
import type { ChannelIntake } from './channel-intake.js';
import { DroppedChannelEvents } from './dropped-channel-events.js';
import { LidDirectory } from './whatsapp/lid-directory.js';
import { WahaIntake } from './whatsapp/waha-intake.js';
import { WhatsAppContacts } from './whatsapp/whatsapp-contacts.js';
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
    WhatsAppContacts,
    LidDirectory,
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

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `pnpm test`

Expected: PASS. `Test Files  138 passed (138)` и `Tests  1941 passed (1941)`.

- [ ] **Step 5: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Test Files  138 passed (138)` и `Tests  1941 passed (1941)`.

- [ ] **Step 6: Коммит**

```bash
git add apps/api/src apps/api/test
git commit -m "feat(whatsapp): the webhook admits a chat by the LID of a listed number, keeps reactions and the session's status, drops a delivery played back" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Run: `git status --short`

Expected: пустой вывод.

### Task 7: Шлюз WAHA и задача `whatsapp.contacts`

Worker отправляет через WAHA как человек и забирает файлы разрешённых сообщений; LID и `preexisting` номеров из списка узнаются по расписанию, при включении сессии и при изменении списка.

**Files:**
- Create: `apps/api/src/channels/whatsapp/waha-gateway.ts`, `apps/api/src/channels/whatsapp/waha.providers.ts`, `apps/api/src/channels/whatsapp/whatsapp-contacts-sync.ts`
- Modify: `apps/api/src/channels/channels-worker.module.ts` (весь файл), `apps/api/src/worker/worker.module.ts` (весь файл), `apps/api/src/queue/queues.ts` (весь файл: `whatsapp.contacts`), `apps/api/src/settings/settings-admin.service.ts` (весь файл: задача при изменении списка)
- Test: `apps/api/src/channels/whatsapp/waha-gateway.spec.ts`, `apps/api/test/support/fake-waha-server.ts`, `apps/api/test/whatsapp-contacts-sync.int-spec.ts`, `apps/api/test/waha-pipeline.int-spec.ts`; `apps/api/src/queue/queues.spec.ts`, `apps/api/test/worker-queue.int-spec.ts`, `apps/api/test/settings-api.int-spec.ts` (весь файл каждый)

**Interfaces:**
- Consumes (Tasks 3–6): `ChannelGateway`, `WahaClient`, `WahaEventReader`, `WhatsAppContacts`, `SettingsService.current`.
- Produces: `WahaGateway`; `WAHA_CLIENT`, `wahaClientProvider` (клиент или `null`); `WhatsAppContactsSync.run()`, `CONTACTS_SYNC_TIMEOUT_MS`; `WHATSAPP_CONTACTS_QUEUE`, `WHATSAPP_CONTACTS_CRON`, `WHATSAPP_CONTACTS_KEY`, `whatsappContactsQueue`; `ChannelsWorkerModule.forRoot(gateways?)` — без `gateways` шлюз WAHA, если он настроен; `FakeWahaServer`.

- [ ] **Step 1: Написать падающие тесты**

Создайте `apps/api/test/support/fake-waha-server.ts`:

```ts
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';

/** A request as the fake WAHA saw it. */
export interface FakeWahaRequest {
  method: string;
  /** The path with its query string, as sent. */
  url: string;
  apiKey: string | undefined;
  body: unknown;
}

/** What a route answers: a status and a JSON body, or bytes with their type. */
export interface FakeWahaReply {
  status?: number;
  json?: unknown;
  raw?: Buffer;
  contentType?: string;
}

/**
 * WAHA on 127.0.0.1 for the integration tests: answers the routes a test gives (`METHOD /path`,
 * without the query string) with their replies, 404 otherwise, and records every request. No
 * WhatsApp behind it: the shapes are those of the OpenAPI 2026.9.2.
 */
export class FakeWahaServer {
  readonly requests: FakeWahaRequest[] = [];
  readonly #routes = new Map<
    string,
    FakeWahaReply | ((request: FakeWahaRequest) => FakeWahaReply)
  >();
  #server: Server | undefined;

  on(route: string, reply: FakeWahaReply | ((request: FakeWahaRequest) => FakeWahaReply)): void {
    this.#routes.set(route, reply);
  }

  /** The origin to give as WAHA_URL. */
  async start(): Promise<string> {
    this.#server = createServer((request, response) => {
      void this.#answer(request, response);
    });
    await new Promise<void>((resolve) => this.#server!.listen(0, '127.0.0.1', resolve));
    return `http://127.0.0.1:${(this.#server.address() as AddressInfo).port}`;
  }

  async stop(): Promise<void> {
    await new Promise<void>((resolve) => this.#server?.close(() => resolve()) ?? resolve());
  }

  async #answer(request: IncomingMessage, response: ServerResponse): Promise<void> {
    const chunks: Buffer[] = [];
    for await (const chunk of request) chunks.push(chunk as Buffer);
    const text = Buffer.concat(chunks).toString('utf8');
    const seen: FakeWahaRequest = {
      method: request.method ?? 'GET',
      url: request.url ?? '/',
      apiKey: request.headers['x-api-key'] as string | undefined,
      body: text === '' ? undefined : (JSON.parse(text) as unknown),
    };
    this.requests.push(seen);
    const path = decodeURIComponent(seen.url.split('?')[0]!);
    const route = this.#routes.get(`${seen.method} ${path}`);
    const reply = typeof route === 'function' ? route(seen) : (route ?? { status: 404, json: {} });
    if (reply.raw !== undefined) {
      response.writeHead(reply.status ?? 200, {
        'content-type': reply.contentType ?? 'application/octet-stream',
        'content-length': String(reply.raw.length),
      });
      response.end(reply.raw);
      return;
    }
    response.writeHead(reply.status ?? 200, { 'content-type': 'application/json' });
    response.end(JSON.stringify(reply.json ?? {}));
  }
}
```

Создайте `apps/api/src/channels/whatsapp/waha-gateway.spec.ts`:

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
  const queued: unknown[] = [];
  const contacts = { markConnected: (at: Date) => Promise.resolve(void marked.push(at)) };
  const queue = {
    enqueue: (...args: unknown[]) => Promise.resolve(void queued.push(args)),
  };
  const gateway = new WahaGateway(
    client,
    {} as WahaEventReader,
    contacts as unknown as WhatsAppContacts,
    queue as unknown as QueueService,
  );
  return { gateway, calls, marked, queued };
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
});
```

Создайте `apps/api/test/whatsapp-contacts-sync.int-spec.ts`:

```ts
import type { INestApplicationContext } from '@nestjs/common';
import { eq, inArray } from 'drizzle-orm';
import type { PinoLogger } from 'nestjs-pino';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, inject, it } from 'vitest';
import { CHANNEL_GATEWAYS, type ChannelGateway } from '../src/channels/channel-gateway.js';
import type { WahaClient, WahaSessionStatus } from '../src/channels/whatsapp/waha-client.js';
import { WahaGateway } from '../src/channels/whatsapp/waha-gateway.js';
import { WhatsAppContacts } from '../src/channels/whatsapp/whatsapp-contacts.js';
import { WhatsAppContactsSync } from '../src/channels/whatsapp/whatsapp-contacts-sync.js';
import { loadConfig } from '../src/config/config.js';
import { createDb, createPool, type Db } from '../src/db/client.js';
import { whatsappContacts, whatsappSession } from '../src/db/schema.js';
import { SettingsService } from '../src/settings/settings.service.js';
import { createWorkerApp } from '../src/worker/create-worker-app.js';

const tail = () => String(Math.floor(Math.random() * 1e8)).padStart(8, '0');
const numberOf = () => `9968${tail()}`;
const lidOf = () => `44${tail()}${tail()}`.slice(0, 15);

/** WAHA as the sync sees it: a session in `status`, the LIDs it knows, the chats with history. */
function fakeWaha(options: {
  status?: WahaSessionStatus | null;
  lids?: Map<string, string>;
  history?: Set<string>;
}) {
  const asked: string[] = [];
  const client = {
    session: () => {
      asked.push('session');
      const status = options.status === undefined ? 'WORKING' : options.status;
      return Promise.resolve(status === null ? null : { status });
    },
    lidOf: (number: string) => {
      asked.push(`lid ${number}`);
      return Promise.resolve(options.lids?.get(number) ?? null);
    },
    hasMessageBefore: (chatId: string) => {
      const [name] = chatId.split('@');
      asked.push(`history ${chatId}`);
      return Promise.resolve(options.history?.has(name!) ?? false);
    },
  };
  return { client: client as unknown as WahaClient, asked };
}

describe('learning what the listed numbers need (whatsapp.contacts)', () => {
  let pool: pg.Pool;
  let db: Db;
  let contacts: WhatsAppContacts;
  const numbers: string[] = [];
  const lines: { fields: Record<string, unknown>; message: string }[] = [];
  const logger = {
    info: (fields: Record<string, unknown>, message: string) => lines.push({ fields, message }),
  } as unknown as PinoLogger;

  const listing = (listed: string[]) =>
    new SettingsService(
      { load: () => Promise.resolve([{ key: 'whatsapp.allowedNumbers', value: listed }]) },
      { warn: () => undefined },
    );
  const number = () => {
    const created = numberOf();
    numbers.push(created);
    return created;
  };

  beforeAll(() => {
    pool = createPool(
      loadConfig({ DATABASE_URL: inject('databaseUrl') }),
      'amin-test',
      () => undefined,
    );
    db = createDb(pool);
    contacts = new WhatsAppContacts(db);
  });

  afterEach(async () => {
    await db.delete(whatsappContacts).where(inArray(whatsappContacts.number, numbers));
    numbers.length = 0;
    await db.delete(whatsappSession).where(eq(whatsappSession.name, 'default'));
    lines.length = 0;
  });

  afterAll(async () => {
    await pool.end();
  });

  it('stores the LID of every listed number, and whether its chat is older than the connection', async () => {
    const [old, fresh] = [number(), number()];
    const lid = lidOf();
    const waha = fakeWaha({ lids: new Map([[old, lid]]), history: new Set([old]) });
    await contacts.markConnected(new Date('2026-10-10T08:00:00Z'));

    await new WhatsAppContactsSync(waha.client, contacts, listing([old, fresh]), logger).run();

    expect(await contacts.contactOf(old)).toEqual({ lid, preexisting: true });
    expect(await contacts.contactOf(fresh)).toEqual({ lid: undefined, preexisting: false });
    expect(lines.at(-1)).toEqual({
      message: 'whatsapp contacts resolved',
      fields: { numbers: 2, lids: 1, removed: 0 },
    });
  });

  it('asks about the chat under the LID too, where GOWS keeps it', async () => {
    const listed = number();
    const lid = lidOf();
    const waha = fakeWaha({ lids: new Map([[listed, lid]]), history: new Set([lid]) });
    await contacts.markConnected(new Date('2026-10-10T08:00:00Z'));

    await new WhatsAppContactsSync(waha.client, contacts, listing([listed]), logger).run();

    expect(waha.asked).toEqual([
      'session',
      `lid ${listed}`,
      `history ${listed}@c.us`,
      `history ${lid}@lid`,
    ]);
    expect((await contacts.contactOf(listed))?.preexisting).toBe(true);
  });

  it('asks about the history of a number once', async () => {
    const listed = number();
    await contacts.markConnected(new Date('2026-10-10T08:00:00Z'));
    const first = fakeWaha({ history: new Set([listed]) });
    await new WhatsAppContactsSync(first.client, contacts, listing([listed]), logger).run();
    const second = fakeWaha({ history: new Set() });

    await new WhatsAppContactsSync(second.client, contacts, listing([listed]), logger).run();

    expect(second.asked).toEqual(['session', `lid ${listed}`]);
    expect((await contacts.contactOf(listed))?.preexisting).toBe(true);
  });

  it('records the moment of connection when the contacts job finds the session working', async () => {
    const listed = number();
    const waha = fakeWaha({ history: new Set([listed]) });
    const before = Date.now();

    await new WhatsAppContactsSync(waha.client, contacts, listing([listed]), logger).run();

    const at = await contacts.connectedAt();
    expect(at!.getTime()).toBeGreaterThanOrEqual(before);
    expect(at!.getTime()).toBeLessThanOrEqual(Date.now());
    expect((await contacts.contactOf(listed))?.preexisting).toBe(true);
    // The moment recorded first stays.
    await new WhatsAppContactsSync(waha.client, contacts, listing([listed]), logger).run();
    expect(await contacts.connectedAt()).toEqual(at);
  });

  it('forgets the numbers taken off the list and asks WAHA about the listed ones only', async () => {
    const [kept, dropped] = [number(), number()];
    await contacts.save({ number: dropped, lid: lidOf(), preexisting: true });
    const waha = fakeWaha({});

    await new WhatsAppContactsSync(waha.client, contacts, listing([kept]), logger).run();

    expect(await contacts.contactOf(dropped)).toBeUndefined();
    // The job records the moment of connection itself, so the kept number's history is asked at
    // once; the dropped number is never asked about.
    expect(waha.asked).toEqual(['session', `lid ${kept}`, `history ${kept}@c.us`]);
  });

  it.each([
    ['WAHA is not configured', null, 'whatsapp contacts not resolved: WAHA is not configured'],
    [
      'the session does not work',
      'SCAN_QR_CODE',
      'whatsapp contacts not resolved: the session does not work',
    ],
  ] as const)(
    'asks nothing while %s, but forgets the numbers taken off',
    async (_name, status, message) => {
      const dropped = number();
      await contacts.save({ number: dropped, lid: null, preexisting: null });
      const waha = fakeWaha({ status });

      await new WhatsAppContactsSync(
        status === null ? null : waha.client,
        contacts,
        listing([]),
        logger,
      ).run();

      expect(await contacts.contactOf(dropped)).toBeUndefined();
      expect(waha.asked.filter((call) => call !== 'session')).toEqual([]);
      expect(lines.at(-1)?.message).toBe(message);
    },
  );

  it('writes counts only to the log', async () => {
    const listed = number();
    await new WhatsAppContactsSync(fakeWaha({}).client, contacts, listing([listed]), logger).run();

    expect(JSON.stringify(lines)).not.toContain(listed);
  });

  describe('in the worker', () => {
    let worker: INestApplicationContext | undefined;

    afterEach(async () => {
      await worker?.close();
      worker = undefined;
    });

    const gatewaysOf = async (env: Record<string, string>) => {
      worker = await createWorkerApp(
        loadConfig({
          DATABASE_URL: inject('databaseUrl'),
          LOG_LEVEL: 'silent',
          AMIN_RELEASE_CHECK: '1',
          ...env,
        }),
      );
      return worker.get<readonly ChannelGateway[]>(CHANNEL_GATEWAYS);
    };

    it('sends WhatsApp through WAHA once it is configured, and has no gateway before', async () => {
      expect(await gatewaysOf({})).toEqual([]);
      await worker!.close();

      const gateways = await gatewaysOf({
        WAHA_URL: 'http://waha:3000',
        WAHA_API_KEY: 'test-waha-api-key-0123456789abcdef01234',
      });

      expect(gateways).toHaveLength(1);
      expect(gateways[0]).toBeInstanceOf(WahaGateway);
      expect(gateways[0]!.channel).toBe('whatsapp');
    });
  });
});
```

Создайте `apps/api/test/waha-pipeline.int-spec.ts`:

```ts
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { INestApplicationContext } from '@nestjs/common';
import { eq, inArray } from 'drizzle-orm';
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
  whatsappContacts,
  whatsappSession,
} from '../src/db/schema.js';
import { QueueService } from '../src/queue/queue.module.js';
import { webhookProcessQueue } from '../src/queue/queues.js';
import { createWorkerApp } from '../src/worker/create-worker-app.js';
import { FakeWahaServer } from './support/fake-waha-server.js';
import { createLogCapture } from './support/log-capture.js';
import { messageAny, messageIdOf, sessionStatus } from './support/waha-events.js';

const API_KEY = 'test-waha-api-key-0123456789abcdef01234';
const PHONE = `9968${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`;
const CHAT = `${PHONE}@c.us`;
const LID = `33${String(Math.floor(Math.random() * 1e13)).padStart(13, '0')}`;
const TEXT = 'Вот фото паспорта';
const REPLY = 'Спасибо, получили';
const PHOTO = Buffer.from('the photo of a passport page');
const SENT_ID = messageIdOf();

/** The worker with WhatsApp through a fake WAHA: an event in, its file stored, a reply out. */
describe('WhatsApp through WAHA in the worker', () => {
  const capture = createLogCapture();
  const waha = new FakeWahaServer();
  let app: INestApplicationContext;
  let db: Db;
  let mediaDir: string;
  let base: string;
  const sourceIds: string[] = [];

  /** Stores an event as the webhook does, with its job. */
  const deliver = async (envelope: ReturnType<typeof messageAny>) => {
    const kept: Record<string, unknown> = { ...envelope };
    delete kept['me'];
    delete kept['environment'];
    sourceIds.push(envelope.id);
    const [event] = await db
      .insert(channelEvents)
      .values({ channel: 'whatsapp', sourceId: envelope.id, event: envelope.event, payload: kept })
      .returning({ id: channelEvents.id });
    await app.get(QueueService).enqueue(webhookProcessQueue, { eventId: event!.id });
    return event!.id;
  };

  beforeAll(async () => {
    base = await waha.start();
    mediaDir = await mkdtemp(join(tmpdir(), 'amin-waha-'));
    app = await createWorkerApp(
      loadConfig({
        NODE_ENV: 'test',
        LOG_LEVEL: 'debug',
        DATABASE_URL: inject('databaseUrl'),
        MEDIA_DIR: mediaDir,
        WAHA_URL: base,
        WAHA_API_KEY: API_KEY,
      }),
      { logDestination: capture.destination, queuePollSeconds: 0.5 },
    );
    db = app.get<Db>(DATABASE);
    await db
      .insert(settings)
      .values({ key: 'whatsapp.allowedNumbers', value: [PHONE] })
      .onConflictDoUpdate({ target: settings.key, set: { value: [PHONE] } });
    waha.on('GET /api/sessions/default', { json: { name: 'default', status: 'WORKING' } });
    waha.on(`GET /api/default/lids/pn/${CHAT}`, { json: { lid: `${LID}@lid`, pn: CHAT } });
    waha.on(`GET /api/default/chats/${CHAT}/messages`, { json: [] });
    waha.on(`GET /api/default/chats/${LID}@lid/messages`, { json: [] });
    waha.on('GET /api/default/new-message-id', { json: { id: SENT_ID } });
    for (const route of ['sendSeen', 'startTyping', 'stopTyping']) {
      waha.on(`POST /api/${route}`, { status: 201, json: {} });
    }
    waha.on('POST /api/sendText', { status: 201, json: { id: `true_${CHAT}_${SENT_ID}` } });
    waha.on('POST /api/default/presence', { status: 201, json: {} });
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
    await db.delete(channelEvents).where(inArray(channelEvents.sourceId, sourceIds));
    await db.delete(settings).where(eq(settings.key, 'whatsapp.allowedNumbers'));
    await db.delete(whatsappContacts).where(eq(whatsappContacts.number, PHONE));
    await db.delete(whatsappSession).where(eq(whatsappSession.name, 'default'));
    await app.close();
    await waha.stop();
    await rm(mediaDir, { recursive: true, force: true });
  });

  it('keeps the moment the session works and learns the LID of the listed number', async () => {
    await deliver(sessionStatus('WORKING'));

    await vi.waitFor(
      async () => {
        const [row] = await db
          .select()
          .from(whatsappContacts)
          .where(eq(whatsappContacts.number, PHONE));
        expect(row).toMatchObject({ lid: LID, preexisting: false });
      },
      { timeout: 10_000, interval: 200 },
    );
    const [session] = await db.select().from(whatsappSession);
    expect(session!.connectedAt).toBeInstanceOf(Date);
  });

  it('stores a message with its file, asked of WAHA by the chat and the id', async () => {
    const id = messageIdOf();
    const serialized = `false_${CHAT}_${id}`;
    waha.on(`GET /api/default/chats/${CHAT}/messages/${serialized}`, {
      json: {
        id: serialized,
        hasMedia: true,
        media: { url: `${base}/api/files/default/${id}.jpeg`, mimetype: 'image/jpeg' },
      },
    });
    waha.on(`GET /api/files/default/${id}.jpeg`, { raw: PHOTO, contentType: 'image/jpeg' });

    await deliver(messageAny({ chat: CHAT, id, body: TEXT, media: { mimetype: 'image/jpeg' } }));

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
    const [message] = await db.select().from(messages).where(eq(messages.externalId, id));
    expect(message).toMatchObject({ type: 'image', text: TEXT });
  });

  it('answers in the order of a person: read, typing, the pause, the reply, offline', async () => {
    const [conversation] = await db
      .select({ id: conversations.id })
      .from(conversations)
      .innerJoin(customerIdentities, eq(customerIdentities.customerId, conversations.customerId))
      .where(eq(customerIdentities.externalId, PHONE));
    const before = waha.requests.length;

    const outcome = await app
      .get(OutgoingMessages)
      .queueReply({ conversationId: conversation!.id, author: 'ai', text: REPLY });

    const messageId = (outcome as { messageId: string }).messageId;
    await vi.waitFor(
      async () => {
        const [row] = await db
          .select({ status: messages.status })
          .from(messages)
          .where(eq(messages.id, messageId));
        expect(row?.status).toBe('sent');
      },
      { timeout: 14_000, interval: 200 },
    );
    const calls = waha.requests.slice(before);
    expect(calls.map((call) => `${call.method} ${call.url}`)).toEqual([
      'GET /api/default/new-message-id',
      'POST /api/sendSeen',
      'POST /api/startTyping',
      'POST /api/stopTyping',
      'POST /api/sendText',
      'POST /api/default/presence',
    ]);
    expect(calls.find((call) => call.url === '/api/sendText')!.body).toEqual({
      session: 'default',
      chatId: CHAT,
      text: REPLY,
      id: SENT_ID,
    });
    expect(calls.every((call) => call.apiKey === API_KEY)).toBe(true);
    const [sent] = await db.select().from(messages).where(eq(messages.id, messageId));
    expect(sent!.externalId).toBe(SENT_ID);
  }, 20_000);

  it('writes neither the number, nor a text, nor the key to the log', () => {
    const written = capture.text();
    for (const secret of [PHONE, LID, TEXT, REPLY, API_KEY]) {
      expect(written).not.toContain(secret);
    }
  });
});
```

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
  WHATSAPP_CONTACTS_CRON,
  WHATSAPP_CONTACTS_QUEUE,
  whatsappContactsQueue,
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
    expect(names).toContain(WHATSAPP_CONTACTS_QUEUE);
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

  it('learns the LIDs of the listed WhatsApp numbers once at a time, every ten minutes', () => {
    expect(whatsappContactsQueue.options).toEqual({
      ...QUEUE_DEFAULTS,
      policy: 'exclusive',
      expireInSeconds: 60,
    });
    expect(APP_SCHEDULES).toContainEqual({
      queue: WHATSAPP_CONTACTS_QUEUE,
      cron: WHATSAPP_CONTACTS_CRON,
    });
    expect(WHATSAPP_CONTACTS_CRON).toBe('*/10 * * * *');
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
        'whatsapp.contacts',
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

Замените содержимое `apps/api/test/settings-api.int-spec.ts` целиком на:

```ts
import {
  ApiErrorSchema,
  SETTING_KEYS,
  SettingChangeResponseSchema,
  SettingListResponseSchema,
  SettingsErrorCode,
  SettingsHistoryResponseSchema,
} from '@amin/contracts';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { inArray, sql } from 'drizzle-orm';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { Db } from '../src/db/client.js';
import { DATABASE, DATABASE_POOL } from '../src/db/database.module.js';
import { settings, settingsHistory } from '../src/db/schema.js';
import { MANAGER_ACCESS_LOCK_SQL } from '../src/managers/manager-accounts.service.js';
import { SettingsService } from '../src/settings/settings.service.js';
import { signIn, type SignedInManager } from './support/auth.js';
import { createTestApp } from './support/create-test-app.js';
import { createLogCapture } from './support/log-capture.js';
import { waitForLockWaiter } from './support/lock-waiter.js';

type Method = 'GET' | 'PUT' | 'DELETE';

describe('the «Настройки» routes', () => {
  const log = createLogCapture();
  let app: NestFastifyApplication;
  let db: Db;
  let admin: SignedInManager;

  beforeAll(async () => {
    app = await createTestApp({ logLevel: 'info', logDestination: log.destination });
    db = app.get<Db>(DATABASE);
    admin = await signIn(app, { role: 'admin' });
  });

  // The settings of the application are shared by every file of the run: none stays changed.
  afterEach(async () => {
    await db.delete(settings).where(inArray(settings.key, SETTING_KEYS));
    await db.delete(settingsHistory).where(inArray(settingsHistory.key, SETTING_KEYS));
  });

  afterAll(async () => {
    await app.close();
  });

  const call = (method: Method, url: string, cookie: string | undefined, payload?: object) =>
    app.inject({
      method,
      url: `/api${url}`,
      headers: cookie === undefined ? {} : { cookie },
      ...(payload === undefined ? {} : { payload }),
    });
  const put = (key: string, value: unknown, cookie = admin.cookie) =>
    call('PUT', `/settings/${encodeURIComponent(key)}`, cookie, { value });
  const errorOf = (res: { json: () => unknown }) => ApiErrorSchema.parse(res.json());
  const settingOf = async (key: string) => {
    const res = await call('GET', '/settings', admin.cookie);
    return SettingListResponseSchema.parse(res.json()).settings.find((s) => s.key === key);
  };
  const history = async (query = '') =>
    SettingsHistoryResponseSchema.parse(
      (await call('GET', `/settings/history${query}`, admin.cookie)).json(),
    );

  describe('access', () => {
    const routes: [Method, string, object?][] = [
      ['GET', '/settings'],
      ['GET', '/settings/history'],
      ['PUT', '/settings/search.cacheMinutes', { value: 10 }],
      ['DELETE', '/settings/search.cacheMinutes'],
    ];

    it.each(routes)('%s %s needs a session', async (method, url, payload) => {
      const res = await call(method, url, undefined, payload);

      expect(res.statusCode).toBe(401);
    });

    it.each(routes)(
      '%s %s is refused to a manager without the admin role',
      async (method, url, payload) => {
        const manager = await signIn(app, { role: 'manager' });

        const res = await call(method, url, manager.cookie, payload);

        expect(res.statusCode).toBe(403);
        expect(errorOf(res).code).toBe('FORBIDDEN');
      },
    );

    it('is refused to an administrator who has not replaced an issued password yet', async () => {
      const fresh = await signIn(app, { role: 'admin', mustChangePassword: true });

      const res = await call('GET', '/settings', fresh.cookie);

      expect(res.statusCode).toBe(403);
      expect(errorOf(res).code).toBe('PASSWORD_CHANGE_REQUIRED');
    });

    it('refuses a change sent from another site', async () => {
      const res = await app.inject({
        method: 'PUT',
        url: '/api/settings/search.cacheMinutes',
        headers: { cookie: admin.cookie, origin: 'https://evil.example' },
        payload: { value: 10 },
      });

      expect(res.statusCode).toBe(403);
      expect(errorOf(res).code).toBe('CROSS_SITE_REQUEST');
      expect((await settingOf('search.cacheMinutes'))?.overridden).toBe(false);
    });

    it.each([
      ['PUT', 'update'],
      ['DELETE', 'reset'],
    ] as const)(
      '%s refuses an administrator demoted while the request is on its way',
      async (method, action) => {
        const key = 'search.cacheMinutes';
        await put(key, 10);
        const demoted = await signIn(app, { role: 'admin' });

        // Another administrator holds the access lock and is taking the role away: the request
        // has passed the role check and waits for the lock, then must see the demotion.
        const other = await app.get<pg.Pool>(DATABASE_POOL).connect();
        let committed = false;
        try {
          await other.query('BEGIN');
          await other.query(MANAGER_ACCESS_LOCK_SQL);
          await other.query(`UPDATE managers SET role = 'manager' WHERE id = $1`, [
            demoted.manager.id,
          ]);

          const pending = call(
            method,
            `/settings/${key}`,
            demoted.cookie,
            method === 'PUT' ? { value: 20 } : undefined,
          );
          await waitForLockWaiter(other);
          await other.query('COMMIT');
          committed = true;
          const res = await pending;

          expect(res.statusCode).toBe(403);
          expect(errorOf(res).code).toBe('FORBIDDEN');
        } finally {
          // Never return a connection to the pool inside a transaction that holds the lock.
          if (!committed) await other.query('ROLLBACK').catch(() => undefined);
          other.release();
        }
        expect(await settingOf(key)).toMatchObject({ value: 10, overridden: true });
        expect((await history()).entries).toHaveLength(1);
        expect(log.entries().findLast((e) => e.msg === 'setting change refused')).toMatchObject({
          actorId: demoted.manager.id,
          key,
          action,
          reason: 'ActorNotAdminError',
        });
      },
    );
  });

  describe('GET /api/settings', () => {
    it('lists every setting with its default, its range and nothing stored', async () => {
      const res = await call('GET', '/settings', admin.cookie);

      expect(res.statusCode).toBe(200);
      expect(res.headers['cache-control']).toBe('no-store');
      const { settings: list } = SettingListResponseSchema.parse(res.json());
      expect(list.map((setting) => setting.key)).toEqual(SETTING_KEYS);
      expect(list[0]).toEqual({
        key: 'search.supplierTimeoutSeconds',
        group: 'search',
        value: 15,
        default: 15,
        overridden: false,
        storedValueIgnored: false,
        input: { kind: 'integer', min: 3, max: 120, unit: 'seconds' },
        updatedAt: null,
        updatedBy: null,
      });
      expect(list.find((setting) => setting.key === 'business.kgsRates')).toMatchObject({
        group: 'business',
        value: {},
        input: { kind: 'rates', currencies: ['USD', 'EUR', 'RUB', 'KZT'] },
      });
    });

    it('shows the default, and says so, for a stored value that no longer passes', async () => {
      await db.insert(settings).values({ key: 'search.cacheMinutes', value: 'soon' });

      expect(await settingOf('search.cacheMinutes')).toMatchObject({
        value: 5,
        overridden: false,
        storedValueIgnored: true,
        updatedAt: expect.any(String) as string,
      });
    });
  });

  describe('PUT /api/settings/:key', () => {
    it('stores a value, shows who stored it, and records the change', async () => {
      const res = await put('business.kgsRates', { USD: 87.45, KZT: 0.1727 });

      expect(res.statusCode).toBe(200);
      const { setting, changed } = SettingChangeResponseSchema.parse(res.json());
      expect(changed).toBe(true);
      expect(setting).toMatchObject({
        key: 'business.kgsRates',
        value: { USD: 87.45, KZT: 0.1727 },
        default: {},
        overridden: true,
        storedValueIgnored: false,
        updatedBy: admin.manager.name,
      });
      expect(Date.parse(setting.updatedAt!)).toBeGreaterThan(Date.now() - 60_000);
      expect(await settingOf('business.kgsRates')).toEqual(setting);
      expect((await history()).entries).toMatchObject([
        {
          key: 'business.kgsRates',
          oldValue: null,
          newValue: { USD: 87.45, KZT: 0.1727 },
          managerName: admin.manager.name,
        },
      ]);
    });

    it('applies a change in this process at once, not within the cache period', async () => {
      const service = app.get(SettingsService);
      await put('whatsapp.allowedNumbers', ['996555000001']);
      expect(await service.get('whatsapp.allowedNumbers')).toEqual(['996555000001']);

      await put('whatsapp.allowedNumbers', []);

      expect(await service.get('whatsapp.allowedNumbers')).toEqual([]);
    });

    it('asks the worker to learn the LIDs of the numbers when the allow-list changes', async () => {
      const contactJobs = async () =>
        (
          await db.execute<{ count: number }>(
            sql`SELECT count(*)::int AS count FROM pgboss.job WHERE name = 'whatsapp.contacts' AND state = 'created'`,
          )
        ).rows[0]!.count;
      await db.execute(sql`DELETE FROM pgboss.job WHERE name = 'whatsapp.contacts'`);

      await put('search.cacheMinutes', 10);
      expect(await contactJobs()).toBe(0);
      await put('whatsapp.allowedNumbers', ['996555000001']);
      await put('whatsapp.allowedNumbers', ['996555000001', '996555000002']);

      // One job waits at a time, however many changes come.
      expect(await contactJobs()).toBe(1);
      await db.execute(sql`DELETE FROM pgboss.job WHERE name = 'whatsapp.contacts'`);
    });

    it('records nothing when the value in force stays the same', async () => {
      const unchanged = await put('search.cacheMinutes', 5);
      await put('search.cacheMinutes', 10);
      const again = await put('search.cacheMinutes', 10);

      expect(SettingChangeResponseSchema.parse(unchanged.json())).toMatchObject({
        changed: false,
        setting: { value: 5, overridden: false },
      });
      expect(SettingChangeResponseSchema.parse(again.json())).toMatchObject({
        changed: false,
        setting: { value: 10, overridden: true },
      });
      expect((await history()).entries).toHaveLength(1);
    });

    it.each([
      ['a number out of range', 'search.cacheMinutes', 61, ['value']],
      ['a fraction', 'search.supplierConcurrency', 1.5, ['value']],
      ['a number as a string', 'search.supplierConcurrency', '2', ['value']],
      ['nothing', 'search.supplierConcurrency', undefined, ['value']],
      ['a currency outside the list', 'business.kgsRates', { GBP: 110 }, ['value']],
      ['a rate with five decimals', 'business.kgsRates', { KZT: 0.17271 }, ['value', 'KZT']],
    ])('refuses %s with the issues of the value', async (_name, key, value, path) => {
      const res = await put(key, value);

      expect(res.statusCode).toBe(400);
      const error = errorOf(res);
      expect(error.code).toBe('VALIDATION_FAILED');
      expect(error.issues?.[0]?.path).toEqual(path);
      expect((await settingOf(key))?.overridden).toBe(false);
      expect((await history()).entries).toEqual([]);
    });

    it.each(['search.unknown', 'toString', '__proto__'])(
      'answers 404 for the key %s',
      async (key) => {
        const res = await put(key, 10);

        expect(res.statusCode).toBe(404);
        expect(errorOf(res).code).toBe(SettingsErrorCode.notFound);
      },
    );

    it('writes two changes made at the same time one after the other', async () => {
      const [first, second] = await Promise.all([
        put('search.offersForAi', 3),
        put('search.offersForAi', 12),
      ]);

      expect([first.statusCode, second.statusCode]).toEqual([200, 200]);
      const entries = (await history()).entries.toReversed();
      expect(entries).toHaveLength(2);
      expect(entries[0]!.oldValue).toBeNull();
      expect(entries[1]!.oldValue).toEqual(entries[0]!.newValue);
      expect((await settingOf('search.offersForAi'))?.value).toEqual(entries[1]!.newValue);
    });
  });

  describe('DELETE /api/settings/:key', () => {
    it('goes back to the default and records that, once', async () => {
      await put('search.maxRequestsPerSearch', 10);

      const reset = await call('DELETE', '/settings/search.maxRequestsPerSearch', admin.cookie);
      const again = await call('DELETE', '/settings/search.maxRequestsPerSearch', admin.cookie);

      expect(reset.statusCode).toBe(200);
      expect(SettingChangeResponseSchema.parse(reset.json())).toEqual({
        changed: true,
        setting: expect.objectContaining({
          value: 6,
          overridden: false,
          updatedAt: null,
          updatedBy: null,
        }) as object,
      });
      expect(SettingChangeResponseSchema.parse(again.json()).changed).toBe(false);
      expect((await history()).entries).toMatchObject([
        { key: 'search.maxRequestsPerSearch', oldValue: 10, newValue: null },
        { key: 'search.maxRequestsPerSearch', oldValue: null, newValue: 10 },
      ]);
    });

    it('answers 404 for an unknown key', async () => {
      const res = await call('DELETE', '/settings/search.unknown', admin.cookie);

      expect(res.statusCode).toBe(404);
      expect(errorOf(res).code).toBe(SettingsErrorCode.notFound);
    });
  });

  describe('GET /api/settings/history', () => {
    it('pages the changes newest first', async () => {
      for (const value of [1, 2, 3]) await put('search.offersForAi', value);

      const first = await history('?limit=2');
      const second = await history(`?limit=2&before=${first.nextBefore}`);

      expect(first.entries.map((entry) => entry.newValue)).toEqual([3, 2]);
      expect(second.entries.map((entry) => entry.newValue)).toEqual([1]);
      expect(second.nextBefore).toBeNull();
    });

    it('refuses a page size out of range', async () => {
      const res = await call('GET', '/settings/history?limit=0', admin.cookie);

      expect(res.statusCode).toBe(400);
      expect(errorOf(res).code).toBe('VALIDATION_FAILED');
    });
  });
});
```

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `pnpm test`

Expected: FAIL. `Test Files  6 failed | 135 passed (141)` и `Tests  7 failed | 1940 passed (1947)`. `waha-gateway.spec.ts` и `whatsapp-contacts-sync.int-spec.ts` не загружаются (`Cannot find module './waha-gateway.js'`, `Cannot find module '../src/channels/whatsapp/waha-gateway.js'`); в `queues.spec.ts` — два (`expected [ 'dead-letter', 'cleanup.run', …(5) ] to include undefined`, `Cannot read properties of undefined (reading 'options')`); в `worker-queue.int-spec.ts` — список обработчиков (`expected [ 'catalog.sync', …(9) ] to deeply equal [ 'catalog.sync', …(10) ]`); в `waha-pipeline.int-spec.ts` — два (у worker нет шлюза WAHA: `expected undefined to match object { lid: '33…', …(1) }`, `expected undefined to be 'stored'`; третий тест падает следом: `Cannot read properties of undefined (reading 'id')`); в `settings-api.int-spec.ts` — `asks the worker to learn the LIDs…` (`expected +0 to be 1`).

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
 * when the session starts working and when the allow-list changes; one at a time (`exclusive`).
 * The job carries no data: it reads the list.
 */
export const WHATSAPP_CONTACTS_QUEUE = 'whatsapp.contacts';
export const WHATSAPP_CONTACTS_CRON = '*/10 * * * *';
/** The `singletonKey` of every job of the queue: one waits or runs at a time. */
export const WHATSAPP_CONTACTS_KEY = 'whatsapp';
export const whatsappContactsQueue = defineQueue<Record<string, never>>(WHATSAPP_CONTACTS_QUEUE, {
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
  whatsappContactsQueue,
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
  { queue: WHATSAPP_CONTACTS_QUEUE, cron: WHATSAPP_CONTACTS_CRON },
];

export function queueByName(name: string): QueueDefinition | undefined {
  return APP_QUEUES.find((queue) => queue.name === name);
}
```

Создайте `apps/api/src/channels/whatsapp/waha.providers.ts`:

```ts
import type { Provider } from '@nestjs/common';
import type { AppConfig } from '../../config/config.js';
import { APP_CONFIG } from '../../config/config.module.js';
import { WahaClient } from './waha-client.js';

/** The client of WAHA's API, or null while WAHA is not configured (WAHA_URL, WAHA_API_KEY). */
export const WAHA_CLIENT = Symbol('WAHA_CLIENT');

export const wahaClientProvider: Provider = {
  provide: WAHA_CLIENT,
  inject: [APP_CONFIG],
  useFactory: (config: AppConfig): WahaClient | null =>
    config.WAHA_URL === undefined || config.WAHA_API_KEY === undefined
      ? null
      : new WahaClient({ baseUrl: config.WAHA_URL, apiKey: config.WAHA_API_KEY }),
};
```

Создайте `apps/api/src/channels/whatsapp/waha-gateway.ts`:

```ts
import * as z from 'zod';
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
 * lasting for a refusal (HTTP 4xx but 408 and 429), passing otherwise.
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

  async send(message: OutgoingMessage, signal: AbortSignal): Promise<void> {
    const chatId = chatOf(message);
    await this.client.stopTyping(chatId, signal).catch(() => undefined);
    try {
      await this.client.sendText({ chatId, text: message.text, id: message.externalId }, signal);
    } catch (error) {
      const status = error instanceof WahaCallError ? error.status : undefined;
      const lasting =
        status !== undefined && status >= 400 && status < 500 && status !== 408 && status !== 429;
      // Only a refusal (4xx) or "too many" (429) proves WAHA did not send it; anything else —
      // no answer, a timeout, a 5xx, a 408 — may have reached WhatsApp (owner question 1).
      const unknown = !lasting && status !== 429;
      throw new ChannelSendError(
        status === undefined
          ? 'WAHA did not answer'
          : `WAHA ${lasting ? 'refused' : 'did not take'} the message: HTTP ${status}`,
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

/** The chat a reply goes to: the first listed number of the customer. */
function chatOf(message: OutgoingMessage): string {
  const [number] = message.numbers;
  if (number === undefined) throw new ChannelSendError('the message has no number to go to', false);
  return `${number}@c.us`;
}
```

Создайте `apps/api/src/channels/whatsapp/whatsapp-contacts-sync.ts`:

```ts
import { Inject, Injectable } from '@nestjs/common';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import { SettingsService } from '../../settings/settings.service.js';
import type { WahaClient } from './waha-client.js';
import { WAHA_CLIENT } from './waha.providers.js';
import { WhatsAppContacts } from './whatsapp-contacts.js';

/** The longest one run asks WAHA for: within the worker's 20 s to stop. */
export const CONTACTS_SYNC_TIMEOUT_MS = 15_000;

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
 * Numbers taken off the list are forgotten first, whatever WAHA says. Nothing is asked while
 * WAHA is not configured or the session does not work (the next run, or the session's working
 * again, tries). The log names counts only.
 */
@Injectable()
export class WhatsAppContactsSync {
  constructor(
    @Inject(WAHA_CLIENT) private readonly client: WahaClient | null,
    private readonly contacts: WhatsAppContacts,
    private readonly settings: SettingsService,
    @InjectPinoLogger(WhatsAppContactsSync.name) private readonly logger: PinoLogger,
  ) {}

  async run(): Promise<void> {
    const numbers = await this.settings.current('whatsapp.allowedNumbers');
    const removed = await this.contacts.keepOnly(numbers);
    if (this.client === null) {
      this.logger.info({ removed }, 'whatsapp contacts not resolved: WAHA is not configured');
      return;
    }
    const signal = AbortSignal.timeout(CONTACTS_SYNC_TIMEOUT_MS);
    const session = await this.client.session(signal);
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
    for (const number of numbers) {
      const lid = await this.client.lidOf(number, signal);
      let preexisting = known.get(number)?.preexisting ?? null;
      if (preexisting === null && connectedAt !== undefined) {
        // GOWS may keep a 1:1 chat under the LID: both names of the chat are asked.
        preexisting = await this.client.hasMessageBefore(`${number}@c.us`, connectedAt, signal);
        if (!preexisting && lid !== null) {
          preexisting = await this.client.hasMessageBefore(`${lid}@lid`, connectedAt, signal);
        }
      }
      await this.contacts.save({ number, lid, preexisting });
      if (lid !== null) lids += 1;
    }
    this.logger.info({ numbers: numbers.length, lids, removed }, 'whatsapp contacts resolved');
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
import { ChannelEventProcessor } from './channel-event-processor.js';
import { CHANNEL_GATEWAYS, type ChannelGateway } from './channel-gateway.js';
import { MediaFetcher } from './media-fetcher.js';
import { MessageSender, PACE_OF_SENDING } from './message-sender.js';
import { OutgoingMessages } from './outgoing-messages.js';
import { SEND_PACE } from './send-pace.js';
import type { WahaClient } from './whatsapp/waha-client.js';
import { WahaEventReader } from './whatsapp/waha-events.js';
import { WahaGateway } from './whatsapp/waha-gateway.js';
import { WAHA_CLIENT, wahaClientProvider } from './whatsapp/waha.providers.js';
import { WhatsAppContacts } from './whatsapp/whatsapp-contacts.js';
import { WhatsAppContactsSync } from './whatsapp/whatsapp-contacts-sync.js';

/**
 * The channels in the worker: the jobs `webhook.process`, `media.fetch`, `message.send` and
 * `whatsapp.contacts`, and OutgoingMessages for the replies of the AI (stage 4). The gateways are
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
        { provide: PACE_OF_SENDING, useValue: SEND_PACE },
        ChannelEventProcessor,
        MediaFetcher,
        MessageSender,
        OutgoingMessages,
        WhatsAppContactsSync,
      ],
      exports: [
        ChannelEventProcessor,
        MediaFetcher,
        MessageSender,
        OutgoingMessages,
        WhatsAppContactsSync,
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
import { WhatsAppContactsSync } from '../channels/whatsapp/whatsapp-contacts-sync.js';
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
      channels.sender.send(job.data.messageId, isLastAttempt(job), job.data.guard === true),
    ),
    jobHandler(whatsappContactsQueue, () => channels.contacts.run()),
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
          ],
          useFactory: (
            cleanup: CleanupService,
            catalog: CatalogJobs,
            events: ChannelEventProcessor,
            media: MediaFetcher,
            sender: MessageSender,
            contacts: WhatsAppContactsSync,
          ): JobHandler[] => [
            ...appJobHandlers(cleanup, catalog, { events, media, sender, contacts }),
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

Замените содержимое `apps/api/src/settings/settings-admin.service.ts` целиком на:

```ts
import {
  type SettingKey,
  type SettingsHistoryResponse,
  type SettingView,
  SETTING_KEYS,
  settingDefinition,
} from '@amin/contracts';
import { Injectable } from '@nestjs/common';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import type { Manager } from '../db/schema.js';
import { ActorNotAdminError } from '../managers/manager-accounts.service.js';
import { QueueService } from '../queue/queue.module.js';
import { WHATSAPP_CONTACTS_KEY, whatsappContactsQueue } from '../queue/queues.js';
import { SettingsStore, type StoredSettingDetail } from './settings-store.js';
import { SettingsService } from './settings.service.js';

/** The setting as the section shows it, from its description and what is stored for it. */
export function toSettingView(
  key: SettingKey,
  stored: StoredSettingDetail | undefined,
): SettingView {
  const definition = settingDefinition(key);
  const parsed = stored === undefined ? undefined : definition.schema.safeParse(stored.value);
  const overridden = parsed?.success === true;
  return {
    key,
    group: definition.group,
    value: overridden ? parsed.data : definition.default,
    default: definition.default,
    overridden,
    storedValueIgnored: stored !== undefined && !overridden,
    input: definition.input,
    updatedAt: stored?.updatedAt.toISOString() ?? null,
    updatedBy: stored?.updatedByName ?? null,
  };
}

/**
 * What an administrator does in the «Настройки» section. It reads the database directly, not the
 * cache of SettingsService: the section shows what is stored now. A change made here applies in this
 * process at once (the cache is invalidated), in the others within their cache period — or at once
 * where the code reads the stored value (`current`: the allow-list of WhatsApp). Every change and
 * every refusal is logged with the administrator's id and the key; the values are in the history.
 */
@Injectable()
export class SettingsAdmin {
  constructor(
    private readonly store: SettingsStore,
    private readonly settings: SettingsService,
    private readonly queue: QueueService,
    @InjectPinoLogger(SettingsAdmin.name) private readonly logger: PinoLogger,
  ) {}

  /** Every setting, in the order of SETTINGS. */
  async list(): Promise<SettingView[]> {
    const stored = new Map((await this.store.loadDetailed()).map((row) => [row.key, row]));
    return SETTING_KEYS.map((key) => toSettingView(key, stored.get(key)));
  }

  /** Stores `value`, already checked against the setting's schema. */
  async update(
    actor: Manager,
    key: SettingKey,
    value: unknown,
  ): Promise<{ setting: SettingView; changed: boolean }> {
    return this.#change(actor, key, value, 'update');
  }

  /** Removes the stored value: the default is in force again. */
  async reset(
    actor: Manager,
    key: SettingKey,
  ): Promise<{ setting: SettingView; changed: boolean }> {
    return this.#change(actor, key, undefined, 'reset');
  }

  /** A page of the history, newest first. */
  async history(options: { before?: string; limit: number }): Promise<SettingsHistoryResponse> {
    const page = await this.store.history(options);
    return {
      entries: page.entries.map((entry) => ({
        ...entry,
        createdAt: entry.createdAt.toISOString(),
      })),
      nextBefore: page.nextBefore,
    };
  }

  /**
   * The LIDs of a new number are learnt at once, not at the next run of `whatsapp.contacts`: its
   * chat by LID is dropped until then. The change is stored either way; a job that cannot be queued
   * now waits for the schedule (ten minutes).
   */
  async #resolveContacts(): Promise<void> {
    try {
      await this.queue.enqueue(whatsappContactsQueue, {}, { singletonKey: WHATSAPP_CONTACTS_KEY });
    } catch (error) {
      this.logger.warn({ err: error }, 'whatsapp contacts not queued; the schedule will run them');
    }
  }

  async #change(
    actor: Manager,
    key: SettingKey,
    value: unknown,
    action: 'update' | 'reset',
  ): Promise<{ setting: SettingView; changed: boolean }> {
    let changed: boolean;
    try {
      changed = await this.store.write(actor.id, {
        key,
        value,
        defaultValue: settingDefinition(key).default,
      });
    } catch (error) {
      if (error instanceof ActorNotAdminError) {
        this.logger.warn(
          { actorId: actor.id, key, action, reason: error.name },
          'setting change refused',
        );
      }
      throw error;
    }
    if (changed) {
      this.settings.invalidate();
      this.logger.info({ actorId: actor.id, key, action }, 'setting changed');
      if (key === 'whatsapp.allowedNumbers') await this.#resolveContacts();
    }
    return { setting: toSettingView(key, await this.store.findDetailed(key)), changed };
  }
}
```

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `pnpm test`

Expected: PASS. `Test Files  141 passed (141)` и `Tests  1970 passed (1970)`. Очередь `whatsapp.contacts` создаёт шаг миграции тестового прогона (`ensureQueuesAt` в `global-setup.ts`) по новому реестру.

- [ ] **Step 5: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Test Files  141 passed (141)` и `Tests  1970 passed (1970)`.

- [ ] **Step 6: Коммит**

```bash
git add apps/api/src apps/api/test
git commit -m "feat(whatsapp): the WAHA gateway sends as a person would and fetches files; the LIDs of the listed numbers learnt by whatsapp.contacts" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Run: `git status --short`

Expected: пустой вывод.

### Task 8: API раздела «Каналы»

Состояние WhatsApp, QR-код и действия администратора над сессией WAHA.

**Files:**
- Create: `packages/contracts/src/channels.ts`, `apps/api/src/channels/whatsapp/whatsapp-session-admin.ts`, `apps/api/src/channels/channels.controller.ts`
- Modify: `packages/contracts/src/index.ts` (весь файл), `apps/api/src/channels/channels-web.module.ts` (весь файл)
- Test: `packages/contracts/src/channels.spec.ts`, `apps/api/test/channels-api.int-spec.ts`

**Interfaces:**
- Consumes (Tasks 4–7): `WahaClient`, `wahaSessionConfig`, `WhatsAppContacts.forget`/`connectedAt`, `wahaClientProvider`; (этап 2): `underAdminAccessLock`, `@Roles('admin')`.
- Produces: `WHATSAPP_SESSION_STATES`, `WhatsAppSessionState`, `WhatsAppChannelSchema`/`WhatsAppChannel`, `WhatsAppQrSchema`/`WhatsAppQr`, `QR_IMAGE_MAX_LENGTH`, `ChannelsErrorCode`; `WhatsAppSessionAdmin` (`state`, `qr`, `act`), `SessionAction`; маршруты `GET /api/channels/whatsapp`, `GET …/qr`, `POST …/start`, `…/restart`, `…/logout`.

- [ ] **Step 1: Написать падающие тесты**

Создайте `packages/contracts/src/channels.spec.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { WhatsAppChannelSchema, WhatsAppQrSchema } from './channels.js';

describe('the «Каналы» contracts', () => {
  it('takes the state of the session, and nothing of the account', () => {
    expect(
      WhatsAppChannelSchema.parse({
        configured: true,
        session: 'WORKING',
        connectedAt: '2026-10-10T08:00:00.000Z',
        me: { id: '996700000000@c.us' },
      }),
    ).toEqual({ configured: true, session: 'WORKING', connectedAt: '2026-10-10T08:00:00.000Z' });
    expect(
      WhatsAppChannelSchema.safeParse({ configured: true, session: 'SLEEPING', connectedAt: null })
        .success,
    ).toBe(false);
  });

  it('takes a QR code only as a PNG in a data URL', () => {
    expect(
      WhatsAppQrSchema.safeParse({ image: 'data:image/png;base64,iVBORw0KGgo=' }).success,
    ).toBe(true);
    for (const image of [
      'data:image/svg+xml;base64,PHN2Zz4=',
      'https://waha.example/qr.png',
      'data:image/png;base64,<script>',
      `data:image/png;base64,${'A'.repeat(200_000)}`,
    ]) {
      expect(WhatsAppQrSchema.safeParse({ image }).success).toBe(false);
    }
  });
});
```

Создайте `apps/api/test/channels-api.int-spec.ts`:

```ts
import {
  ApiErrorSchema,
  ChannelsErrorCode,
  WhatsAppChannelSchema,
  WhatsAppQrSchema,
} from '@amin/contracts';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { eq } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { Db } from '../src/db/client.js';
import { DATABASE } from '../src/db/database.module.js';
import { managers, whatsappContacts, whatsappSession } from '../src/db/schema.js';
import { signIn, type SignedInManager } from './support/auth.js';
import { createTestApp } from './support/create-test-app.js';
import { FakeWahaServer } from './support/fake-waha-server.js';
import { createLogCapture } from './support/log-capture.js';

const API_KEY = 'test-waha-api-key-0123456789abcdef01234';
const HMAC_KEY = 'test-webhook-key-0123456789abcdef0123';
const NUMBER = `9968${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`;
const QR =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

type Method = 'GET' | 'POST';

describe('the «Каналы» routes', () => {
  const capture = createLogCapture();
  const waha = new FakeWahaServer();
  let app: NestFastifyApplication;
  let bare: NestFastifyApplication;
  let db: Db;
  let admin: SignedInManager;

  const call = (
    method: Method,
    url: string,
    cookie: string | undefined,
    on: NestFastifyApplication = app,
  ) =>
    on.inject({
      method,
      url: `/api/channels/whatsapp${url}`,
      headers: cookie === undefined ? {} : { cookie },
    });
  const stateOf = (res: { json: () => unknown }) => WhatsAppChannelSchema.parse(res.json());
  const errorOf = (res: { json: () => unknown }) => ApiErrorSchema.parse(res.json());

  beforeAll(async () => {
    const base = await waha.start();
    app = await createTestApp({
      env: {
        WAHA_URL: base,
        WAHA_API_KEY: API_KEY,
        WAHA_WEBHOOK_HMAC_KEY: HMAC_KEY,
        WAHA_WEBHOOK_URL: 'http://web:3000/api/webhooks/whatsapp',
      },
      logLevel: 'info',
      logDestination: capture.destination,
    });
    bare = await createTestApp();
    db = app.get<Db>(DATABASE);
    admin = await signIn(app, { role: 'admin' });
  });

  afterEach(async () => {
    waha.requests.length = 0;
    await db.delete(whatsappSession).where(eq(whatsappSession.name, 'default'));
    await db.delete(whatsappContacts).where(eq(whatsappContacts.number, NUMBER));
  });

  afterAll(async () => {
    await app.close();
    await bare.close();
    await waha.stop();
  });

  describe('access', () => {
    const routes: [Method, string][] = [
      ['GET', ''],
      ['GET', '/qr'],
      ['POST', '/start'],
      ['POST', '/restart'],
      ['POST', '/logout'],
    ];

    it.each(routes)('%s %s needs a session', async (method, url) => {
      expect((await call(method, url, undefined)).statusCode).toBe(401);
    });

    it('refuses POST /start sent from another site (403)', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/api/channels/whatsapp/start',
        headers: { cookie: admin.cookie, origin: 'https://evil.example' },
      });

      expect(res.statusCode).toBe(403);
      expect(errorOf(res).code).toBe('CROSS_SITE_REQUEST');
      expect(waha.requests).toEqual([]);
    });

    it.each(routes)('%s %s is refused to a manager without the admin role', async (method, url) => {
      const manager = await signIn(app, { role: 'manager' });

      const res = await call(method, url, manager.cookie);

      expect(res.statusCode).toBe(403);
      expect(waha.requests).toEqual([]);
    });
  });

  it('shows WhatsApp as not configured, and refuses its actions, while WAHA is not set', async () => {
    const other = await signIn(bare, { role: 'admin' });

    expect(stateOf(await call('GET', '', other.cookie, bare))).toEqual({
      configured: false,
      session: 'none',
      connectedAt: null,
    });
    const res = await call('POST', '/start', other.cookie, bare);
    expect(res.statusCode).toBe(409);
    expect(errorOf(res).code).toBe(ChannelsErrorCode.notConfigured);
  });

  it('shows the state of the session and when it first worked, nothing of the account', async () => {
    waha.on('GET /api/sessions/default', {
      json: {
        name: 'default',
        status: 'WORKING',
        me: { id: `${NUMBER}@c.us`, pushName: 'Владелец' },
      },
    });
    await db
      .insert(whatsappSession)
      .values({ name: 'default', connectedAt: new Date('2026-10-10T08:00:00Z') });

    const res = await call('GET', '', admin.cookie);

    expect(res.json()).toEqual({
      configured: true,
      session: 'WORKING',
      connectedAt: '2026-10-10T08:00:00.000Z',
    });
    expect(res.body).not.toContain(NUMBER);
    expect(waha.requests[0]!.apiKey).toBe(API_KEY);
  });

  it('shows a session WAHA does not have, and WAHA not answering', async () => {
    waha.on('GET /api/sessions/default', { status: 404, json: {} });
    expect(stateOf(await call('GET', '', admin.cookie)).session).toBe('none');

    waha.on('GET /api/sessions/default', { status: 500, json: {} });
    expect(stateOf(await call('GET', '', admin.cookie)).session).toBe('unavailable');
  });

  it('creates the session with the configuration of the code and starts it', async () => {
    waha.on('GET /api/sessions/default', { status: 404, json: {} });
    waha.on('POST /api/sessions', { status: 201, json: { name: 'default', status: 'STARTING' } });

    const res = await call('POST', '/start', admin.cookie);

    expect(res.statusCode).toBe(200);
    const created = waha.requests.find((request) => request.url === '/api/sessions')!;
    expect(created.body).toMatchObject({
      name: 'default',
      start: true,
      config: {
        ignore: { status: true, groups: true, channels: true, broadcast: true },
        webhooks: [
          {
            url: 'http://web:3000/api/webhooks/whatsapp',
            hmac: { key: HMAC_KEY },
            events: [
              'message.any',
              'message.ack',
              'message.edited',
              'message.revoked',
              'message.reaction',
              'session.status',
            ],
          },
        ],
      },
    });
  });

  it('writes the configuration of an existing session again, and starts a stopped one', async () => {
    waha.on('GET /api/sessions/default', { json: { name: 'default', status: 'STOPPED' } });
    waha.on('PUT /api/sessions/default', { json: { name: 'default', status: 'STOPPED' } });
    waha.on('POST /api/sessions/default/start', {
      status: 201,
      json: { name: 'default', status: 'STARTING' },
    });

    expect((await call('POST', '/start', admin.cookie)).statusCode).toBe(200);

    expect(waha.requests.map((request) => `${request.method} ${request.url}`)).toEqual([
      'GET /api/sessions/default',
      'PUT /api/sessions/default',
      'POST /api/sessions/default/start',
      'GET /api/sessions/default',
    ]);
  });

  it('gives the QR code while the session waits for one, and refuses it otherwise', async () => {
    waha.on('GET /api/sessions/default', { json: { name: 'default', status: 'SCAN_QR_CODE' } });
    waha.on('GET /api/default/auth/qr', { json: { mimetype: 'image/png', data: QR } });

    const res = await call('GET', '/qr', admin.cookie);

    expect(WhatsAppQrSchema.parse(res.json())).toEqual({ image: `data:image/png;base64,${QR}` });
    expect(waha.requests.at(-1)!.url).toBe('/api/default/auth/qr?format=image');

    waha.on('GET /api/sessions/default', { json: { name: 'default', status: 'WORKING' } });
    const refused = await call('GET', '/qr', admin.cookie);
    expect(refused.statusCode).toBe(409);
    expect(errorOf(refused).code).toBe(ChannelsErrorCode.noQr);
  });

  it('restarts the session', async () => {
    waha.on('POST /api/sessions/default/restart', {
      status: 201,
      json: { name: 'default', status: 'STARTING' },
    });
    waha.on('GET /api/sessions/default', { json: { name: 'default', status: 'STARTING' } });

    const res = await call('POST', '/restart', admin.cookie);

    expect(stateOf(res).session).toBe('STARTING');
    expect(waha.requests[0]).toMatchObject({
      method: 'POST',
      url: '/api/sessions/default/restart',
    });
  });

  it('unlinks the number and forgets the moment of connection and the LIDs', async () => {
    await db
      .insert(whatsappSession)
      .values({ name: 'default', connectedAt: new Date('2026-10-10T08:00:00Z') });
    await db
      .insert(whatsappContacts)
      .values({ number: NUMBER, lid: '123456789', preexisting: true });
    waha.on('POST /api/sessions/default/logout', {
      status: 201,
      json: { name: 'default', status: 'STOPPED' },
    });
    waha.on('GET /api/sessions/default', { json: { name: 'default', status: 'SCAN_QR_CODE' } });

    const res = await call('POST', '/logout', admin.cookie);

    expect(stateOf(res)).toEqual({ configured: true, session: 'SCAN_QR_CODE', connectedAt: null });
    expect(
      await db.select().from(whatsappContacts).where(eq(whatsappContacts.number, NUMBER)),
    ).toEqual([]);
  });

  it('says WAHA did not take an action, by its operation and status only', async () => {
    waha.on('POST /api/sessions/default/restart', { status: 500, json: { url: `${NUMBER}` } });

    const res = await call('POST', '/restart', admin.cookie);

    expect(res.statusCode).toBe(424);
    expect(errorOf(res)).toMatchObject({
      code: ChannelsErrorCode.unavailable,
      message: 'WAHA could not restart the session: HTTP 500',
    });
  });

  it('refuses an administrator demoted while the request is on its way, and calls WAHA not', async () => {
    const demoted = await signIn(app, { role: 'admin' });
    await db.update(managers).set({ role: 'manager' }).where(eq(managers.id, demoted.manager.id));

    const res = await call('POST', '/restart', demoted.cookie);

    expect(res.statusCode).toBe(403);
    expect(waha.requests.filter((request) => request.method === 'POST')).toEqual([]);
  });

  it('logs who did what, without the keys or the account', async () => {
    waha.on('POST /api/sessions/default/restart', {
      status: 201,
      json: { name: 'default', status: 'STARTING' },
    });
    waha.on('GET /api/sessions/default', { json: { name: 'default', status: 'STARTING' } });

    await call('POST', '/restart', admin.cookie);

    expect(
      capture
        .entries()
        .filter((entry) => entry['msg'] === 'whatsapp session changed')
        .at(-1),
    ).toMatchObject({
      actorId: admin.manager.id,
      action: 'restart',
    });
    const written = capture.text();
    for (const secret of [API_KEY, HMAC_KEY, NUMBER]) expect(written).not.toContain(secret);
  });
});
```

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `pnpm test`

Expected: FAIL. `Test Files  2 failed | 141 passed (143)` и `Tests  22 failed | 1970 passed (1992)`. `packages/contracts/src/channels.spec.ts` не загружается (`Cannot find module './channels.js'`); в `channels-api.int-spec.ts` — 22 теста (включая проверку `Origin`): маршрута нет (`expected 404 to be 401`, `expected 404 to be 403`, `expected 404 to be 200`, `expected 404 to be 424`), контрактов нет (`Cannot read properties of undefined (reading 'parse')`).

- [ ] **Step 3: Написать реализацию**

Создайте `packages/contracts/src/channels.ts`:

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

Замените содержимое `packages/contracts/src/index.ts` целиком на:

```ts
export * from './auth.js';
export * from './channels.js';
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

Создайте `apps/api/src/channels/whatsapp/whatsapp-session-admin.ts`:

```ts
import type { WhatsAppChannel, WhatsAppQr } from '@amin/contracts';
import { Inject, Injectable } from '@nestjs/common';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import type pg from 'pg';
import type { AppConfig } from '../../config/config.js';
import { InjectConfig } from '../../config/config.module.js';
import { DATABASE_POOL } from '../../db/database.module.js';
import type { Manager } from '../../db/schema.js';
import {
  ActorNotAdminError,
  underAdminAccessLock,
} from '../../managers/manager-accounts.service.js';
import { type WahaClient, WahaCallError } from './waha-client.js';
import { wahaSessionConfig } from './waha-session-config.js';
import { WAHA_CLIENT } from './waha.providers.js';
import { WhatsAppContacts } from './whatsapp-contacts.js';

/** The longest the section waits for WAHA per call. */
export const SESSION_CALL_TIMEOUT_MS = 10_000;

/** WAHA, its key or the key of its webhooks is not set on the server. */
export class WhatsAppNotConfiguredError extends Error {
  override readonly name = 'WhatsAppNotConfiguredError';
  constructor() {
    super('WhatsApp is not configured');
  }
}

/** WAHA did not answer, or refused: the message names the operation and a status at most. */
export class WhatsAppUnavailableError extends Error {
  override readonly name = 'WhatsAppUnavailableError';
}

/** The session is not waiting for a QR code to be scanned. */
export class NoQrError extends Error {
  override readonly name = 'NoQrError';
  constructor() {
    super('The session is not waiting for a QR code');
  }
}

export type SessionAction = 'start' | 'restart' | 'logout';

/**
 * The «Каналы» section's WhatsApp (spec, section 9): the state of the WAHA session, the QR code
 * while it waits for one, and the administrator's actions — start (the session is created, or its
 * configuration written again, from the code: wahaSessionConfig), restart, and unlink (`logout`:
 * the number is unlinked and what the platform knew of it is forgotten — the moment of connection
 * and the LIDs; a next number starts afresh).
 *
 * Every action is an administrator's change of access to the channel (stage 2, part 3): the actor
 * is checked under the access lock first (underAdminAccessLock), then WAHA is called — outside
 * the transaction, it is a call outside the database. Each action and each refusal is logged with
 * the administrator's id and the action; nothing of the account.
 */
@Injectable()
export class WhatsAppSessionAdmin {
  constructor(
    @Inject(WAHA_CLIENT) private readonly client: WahaClient | null,
    @InjectConfig() private readonly config: AppConfig,
    private readonly contacts: WhatsAppContacts,
    @Inject(DATABASE_POOL) private readonly pool: pg.Pool,
    @InjectPinoLogger(WhatsAppSessionAdmin.name) private readonly logger: PinoLogger,
  ) {}

  /** The state the section shows. */
  async state(): Promise<WhatsAppChannel> {
    const connectedAt = (await this.contacts.connectedAt())?.toISOString() ?? null;
    if (this.#configured() === null) {
      return { configured: false, session: 'none', connectedAt };
    }
    try {
      const session = await this.client!.session(AbortSignal.timeout(SESSION_CALL_TIMEOUT_MS));
      return { configured: true, session: session?.status ?? 'none', connectedAt };
    } catch {
      return { configured: true, session: 'unavailable', connectedAt };
    }
  }

  /** The QR code to scan, while the session waits for one. */
  async qr(): Promise<WhatsAppQr> {
    const client = this.#client();
    const signal = AbortSignal.timeout(SESSION_CALL_TIMEOUT_MS);
    const qr = await this.#call(async () => {
      const session = await client.session(signal);
      return session?.status === 'SCAN_QR_CODE' ? client.qr(signal) : null;
    });
    if (qr === null) throw new NoQrError();
    if (qr.mimeType !== 'image/png') {
      throw new WhatsAppUnavailableError('WAHA gave the QR code in another form');
    }
    return { image: `data:image/png;base64,${qr.data}` };
  }

  async act(actor: Manager, action: SessionAction): Promise<WhatsAppChannel> {
    const client = this.#client();
    try {
      // Only an active administrator acts; the call to WAHA is made after, outside the lock.
      await underAdminAccessLock(this.pool, actor.id, () => Promise.resolve());
    } catch (error) {
      if (error instanceof ActorNotAdminError) {
        this.logger.warn(
          { actorId: actor.id, action, reason: error.name },
          'whatsapp session change refused',
        );
      }
      throw error;
    }
    const signal = AbortSignal.timeout(SESSION_CALL_TIMEOUT_MS);
    await this.#call(async () => {
      switch (action) {
        case 'start':
          return this.#start(client, signal);
        case 'restart':
          return client.sessionAction('restart', signal);
        case 'logout':
          await client.sessionAction('logout', signal);
          await this.contacts.forget();
      }
    });
    this.logger.info({ actorId: actor.id, action }, 'whatsapp session changed');
    return this.state();
  }

  /** Creates the session, or writes its configuration again, and has it start. */
  async #start(client: WahaClient, signal: AbortSignal): Promise<void> {
    const config = wahaSessionConfig({
      url: this.config.WAHA_WEBHOOK_URL,
      hmacKey: this.config.WAHA_WEBHOOK_HMAC_KEY!,
    });
    const session = await client.session(signal);
    if (session === null) {
      await client.createSession(config, signal);
      return;
    }
    await client.updateSession(config, signal);
    if (session.status === 'STOPPED' || session.status === 'FAILED') {
      await client.sessionAction('start', signal);
    }
  }

  #configured(): WahaClient | null {
    return this.config.WAHA_WEBHOOK_HMAC_KEY === undefined ? null : this.client;
  }

  #client(): WahaClient {
    const client = this.#configured();
    if (client === null) throw new WhatsAppNotConfiguredError();
    return client;
  }

  async #call<T>(work: () => Promise<T>): Promise<T> {
    try {
      return await work();
    } catch (error) {
      if (error instanceof WahaCallError) throw new WhatsAppUnavailableError(error.message);
      throw error;
    }
  }
}
```

Создайте `apps/api/src/channels/channels.controller.ts`:

```ts
import { ChannelsErrorCode, type WhatsAppChannel, type WhatsAppQr } from '@amin/contracts';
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
  constructor(private readonly whatsapp: WhatsAppSessionAdmin) {}

  @Get()
  state(): Promise<WhatsAppChannel> {
    return this.whatsapp.state();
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
import type { ChannelIntake } from './channel-intake.js';
import { ChannelsController } from './channels.controller.js';
import { DroppedChannelEvents } from './dropped-channel-events.js';
import { LidDirectory } from './whatsapp/lid-directory.js';
import { WahaIntake } from './whatsapp/waha-intake.js';
import { wahaClientProvider } from './whatsapp/waha.providers.js';
import { WhatsAppContacts } from './whatsapp/whatsapp-contacts.js';
import { WhatsAppSessionAdmin } from './whatsapp/whatsapp-session-admin.js';
import { WebhookController } from './webhook.controller.js';
import { CHANNEL_INTAKES, WebhookReceiver } from './webhook-receiver.js';

/**
 * The channels in the web role: their webhooks (spec, section 3, module `channels`) and the
 * «Каналы» section. WhatsApp comes through WAHA; a new channel adds its intake to CHANNEL_INTAKES.
 * The database, the queue and the settings come from their global modules.
 */
@Module({
  controllers: [WebhookController, ChannelsController],
  providers: [
    wahaClientProvider,
    WhatsAppSessionAdmin,
    WhatsAppContacts,
    LidDirectory,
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

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `pnpm test`

Expected: PASS. `Test Files  143 passed (143)` и `Tests  1994 passed (1994)`.

- [ ] **Step 5: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Test Files  143 passed (143)` и `Tests  1994 passed (1994)`.

- [ ] **Step 6: Коммит**

```bash
git add apps/api/src apps/api/test packages/contracts/src
git commit -m "feat(channels): the «Каналы» API — the state of WhatsApp, its QR code, start, restart and unlink, administrators only" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Run: `git status --short`

Expected: пустой вывод.

### Task 9: Раздел админки «Каналы»

Страница только для администратора: состояние WhatsApp, QR-код с подсказкой, «Подключить», «Перезапустить», «Отвязать номер» с подтверждением.

**Files:**
- Create: `apps/admin/src/api/channels.ts`, `apps/admin/src/channels/use-whatsapp.ts`, `apps/admin/src/channels/channels-error.ts`, `apps/admin/src/pages/channels-page.tsx`
- Modify: `apps/admin/src/app.tsx` (весь файл: маршрут `channels`), `apps/admin/src/layout/app-layout.tsx` (весь файл: пункт меню), `apps/admin/src/i18n/ru.ts` (весь файл: `layout.channels`, `channels`)
- Test: `apps/admin/src/pages/channels-page.spec.tsx`

**Interfaces:**
- Consumes (Task 8): контракты «Каналы», маршруты `/api/channels/whatsapp…`.
- Produces: `ChannelsPage`; `useWhatsApp`, `useWhatsAppQr`, `useWhatsAppAction`, `WHATSAPP_POLL_MS`, `QR_POLL_MS`; `getWhatsApp`, `getWhatsAppQr`, `actOnWhatsApp`, `WhatsAppAction`; `channelsErrorMessage`.

- [ ] **Step 1: Написать падающие тесты**

Создайте `apps/admin/src/pages/channels-page.spec.tsx`:

```tsx
import type { WhatsAppChannel } from '@amin/contracts';
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { formatDateTime } from '../format.js';
import { type FetchMock, mockFetch } from '../test/fetch-mock.js';
import { MANAGER, renderApp } from '../test/render-app.js';

/** A manager without the admin role. */
const STAFF = { ...MANAGER, id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d11', role: 'manager' } as const;
const AT = '2026-10-10T08:00:00.000Z';
const QR = 'data:image/png;base64,iVBORw0KGgo=';

const state = (overrides: Partial<WhatsAppChannel> = {}): WhatsAppChannel => ({
  configured: true,
  session: 'none',
  connectedAt: null,
  ...overrides,
});

function signedInAdmin(channel: WhatsAppChannel): FetchMock {
  const api = mockFetch();
  api.on('GET', '/auth/me', { status: 200, body: MANAGER });
  api.on('GET', '/channels/whatsapp', { status: 200, body: channel });
  return api;
}

const posts = (api: FetchMock) =>
  api
    .calls()
    .filter((call) => call.route.startsWith('POST'))
    .map((call) => call.route);

describe('the «Каналы» section', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('is in the menu of an administrator and connects WhatsApp with a button', async () => {
    const api = signedInAdmin(state());
    api.on('POST', '/channels/whatsapp/start', {
      status: 200,
      body: state({ session: 'STARTING' }),
    });
    const { user } = renderApp('/');

    await user.click(await screen.findByRole('link', { name: 'Каналы' }));

    expect(await screen.findByRole('heading', { name: 'Каналы' })).toBeInTheDocument();
    expect(screen.getByText('Не подключён')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Отвязать номер' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Подключить' }));

    expect(await screen.findByText('Запускается')).toBeInTheDocument();
    expect(posts(api)).toEqual(['POST /api/channels/whatsapp/start']);
  });

  it('is neither in the menu nor open to a manager without the admin role', async () => {
    const api = mockFetch();
    api.on('GET', '/auth/me', { status: 200, body: STAFF });
    renderApp('/channels');

    expect(await screen.findByRole('heading', { name: 'Нет доступа' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Каналы' })).not.toBeInTheDocument();
    expect(api.calls().some((call) => call.route.includes('/channels'))).toBe(false);
  });

  it('says WAHA is not configured on the server, and offers no action', async () => {
    signedInAdmin(state({ configured: false }));
    renderApp('/channels');

    expect(
      await screen.findByText(/WhatsApp не настроен на сервере: не заданы WAHA_URL/),
    ).toBeInTheDocument();
    for (const name of ['Подключить', 'Перезапустить', 'Отвязать номер']) {
      expect(screen.queryByRole('button', { name })).not.toBeInTheDocument();
    }
  });

  it('shows the QR code while the session waits for it, with what to do on the phone', async () => {
    const api = signedInAdmin(state({ session: 'SCAN_QR_CODE' }));
    api.on('GET', '/channels/whatsapp/qr', { status: 200, body: { image: QR } });
    renderApp('/channels');

    const image = await screen.findByRole('img', { name: 'QR-код для привязки WhatsApp' });

    expect(image).toHaveAttribute('src', QR);
    expect(screen.getByText(/«Связанные устройства» → «Привязка устройства»/)).toBeInTheDocument();
    expect(screen.getByText('Ждёт QR-код')).toBeInTheDocument();
  });

  it('shows a working session with the moment it was connected, and restarts it', async () => {
    const api = signedInAdmin(state({ session: 'WORKING', connectedAt: AT }));
    api.on('POST', '/channels/whatsapp/restart', {
      status: 200,
      body: state({ session: 'STARTING', connectedAt: AT }),
    });
    const { user } = renderApp('/channels');

    expect(await screen.findByText('Работает')).toBeInTheDocument();
    expect(screen.getByText(`Номер подключён ${formatDateTime(AT)}`)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Подключить' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Перезапустить' }));

    expect(await screen.findByText('Запускается')).toBeInTheDocument();
    expect(posts(api)).toEqual(['POST /api/channels/whatsapp/restart']);
  });

  it('unlinks the number only once confirmed', async () => {
    const api = signedInAdmin(state({ session: 'WORKING', connectedAt: AT }));
    api.on('POST', '/channels/whatsapp/logout', {
      status: 200,
      body: state({ session: 'SCAN_QR_CODE' }),
    });
    api.on('GET', '/channels/whatsapp/qr', { status: 200, body: { image: QR } });
    const { user } = renderApp('/channels');

    await user.click(await screen.findByRole('button', { name: 'Отвязать номер' }));
    const dialog = await screen.findByRole('dialog', { name: 'Отвязать номер?' });
    await user.click(within(dialog).getByRole('button', { name: 'Отмена' }));
    expect(posts(api)).toEqual([]);

    await user.click(screen.getByRole('button', { name: 'Отвязать номер' }));
    await user.click(
      within(await screen.findByRole('dialog', { name: 'Отвязать номер?' })).getByRole('button', {
        name: 'Отвязать',
      }),
    );

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(posts(api)).toEqual(['POST /api/channels/whatsapp/logout']);
    expect(await screen.findByText('Ждёт QR-код')).toBeInTheDocument();
  });

  it('says WAHA did not do what was asked', async () => {
    const api = signedInAdmin(state({ session: 'FAILED' }));
    api.on('POST', '/channels/whatsapp/start', {
      status: 424,
      body: {
        statusCode: 424,
        code: 'CHANNEL_UNAVAILABLE',
        message: 'WAHA could not create the session: HTTP 500',
      },
    });
    const { user } = renderApp('/channels');

    await user.click(await screen.findByRole('button', { name: 'Подключить' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Шлюз WAHA не выполнил действие. Повторите попытку через минуту.',
    );
  });

  it('offers to try again when the state could not be read', async () => {
    const api = mockFetch();
    api.on('GET', '/auth/me', { status: 200, body: MANAGER });
    api.on('GET', '/channels/whatsapp', {
      status: 500,
      body: { statusCode: 500, code: 'INTERNAL_ERROR', message: 'Internal server error' },
    });
    const { user } = renderApp('/channels');

    expect(await screen.findByRole('alert')).toBeInTheDocument();
    api.on('GET', '/channels/whatsapp', { status: 200, body: state({ session: 'WORKING' }) });
    await user.click(screen.getByRole('button', { name: 'Повторить' }));

    expect(await screen.findByText('Работает')).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `pnpm test`

Expected: FAIL. `Test Files  1 failed | 143 passed (144)` и `Tests  8 failed | 1994 passed (2002)`: в `channels-page.spec.tsx` — все восемь тестов, раздела нет (`Unable to find role="link" and name "Каналы"`, `Unable to find role="heading" and name "Нет доступа"`, `Unable to find role="img" and name "QR-код для привязки WhatsApp"`, `Unable to find role="button" and name "Подключить"`, `Unable to find an element with the text: Работает`).

- [ ] **Step 3: Написать реализацию**

Создайте `apps/admin/src/api/channels.ts`:

```ts
import {
  type WhatsAppChannel,
  WhatsAppChannelSchema,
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
```

Создайте `apps/admin/src/channels/use-whatsapp.ts`:

```ts
import type { WhatsAppSessionState } from '@amin/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { actOnWhatsApp, getWhatsApp, getWhatsAppQr, type WhatsAppAction } from '../api/channels.js';

export const WHATSAPP_KEY = ['channels', 'whatsapp'] as const;
const QR_KEY = ['channels', 'whatsapp', 'qr'] as const;

/** While the session is on its way (starting, waiting for the QR code), it is asked often. */
export const WHATSAPP_POLL_MS = 3_000;
/** WhatsApp changes the QR code about every 20 s: a fresh one is asked for sooner. */
export const QR_POLL_MS = 15_000;

/** States that end on their own: the page follows them. */
const MOVING: readonly WhatsAppSessionState[] = [
  'unavailable',
  'STARTING',
  'SCAN_QR_CODE',
  'PASSKEY_REQUIRED',
  'PASSKEY_CONFIRMATION_REQUIRED',
];

export function useWhatsApp() {
  return useQuery({
    queryKey: WHATSAPP_KEY,
    queryFn: ({ signal }) => getWhatsApp(signal),
    refetchInterval: (query) =>
      query.state.data !== undefined && MOVING.includes(query.state.data.session)
        ? WHATSAPP_POLL_MS
        : false,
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

Создайте `apps/admin/src/channels/channels-error.ts`:

```ts
import { ChannelsErrorCode } from '@amin/contracts';
import type { TFunction } from 'i18next';
import { isApiRequestError } from '../api/client.js';
import { errorMessage } from '../api/error-message.js';

/** The text for a refused action of the «Каналы» section, by the API's code. */
export function channelsErrorMessage(error: unknown, t: TFunction): string {
  if (isApiRequestError(error, ChannelsErrorCode.notConfigured)) {
    return t('channels.errors.notConfigured');
  }
  if (isApiRequestError(error, ChannelsErrorCode.unavailable)) {
    return t('channels.errors.unavailable');
  }
  if (isApiRequestError(error, ChannelsErrorCode.noQr)) return t('channels.errors.noQr');
  return errorMessage(error, t);
}
```

Создайте `apps/admin/src/pages/channels-page.tsx`:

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
import { useWhatsApp, useWhatsAppAction, useWhatsAppQr } from '../channels/use-whatsapp.js';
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
import { useCurrentManager, useLogout } from '../auth/session.js';
import { SectionBoundary } from './section-boundary.js';

/**
 * The frame of every signed-in page: name and sign-out on top, the menu on the left, the page —
 * or a loader while a section loaded on demand arrives, or a message if it fails — in the middle.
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
      'Сбои запросов к поставщикам за последние 30 дней и задачи, которые не выполнились. Сбои доставки сообщений и инструментов AI появятся здесь вместе с ними.',
    tabs: {
      suppliers: 'Поставщики',
      jobs: 'Задачи',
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

Expected: PASS. `Test Files  144 passed (144)` и `Tests  2002 passed (2002)`.

- [ ] **Step 5: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Test Files  144 passed (144)` и `Tests  2002 passed (2002)`.

- [ ] **Step 6: Коммит**

```bash
git add apps/admin/src
git commit -m "feat(admin): the «Каналы» section — the state of WhatsApp, the QR code, connect, restart, unlink" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Run: `git status --short`

Expected: пустой вывод.

### Task 10: WAHA в Compose, закрытый webhook, выкладка и README

Сервис `waha` с ролью PostgreSQL, ключами и томом файлов; Caddy закрывает `/api/webhooks` от интернета; `deploy.sh` создаёт роль, передаёт переменные пробному запуску и запускает WAHA; README описывает адаптер.

**Files:**
- Modify: `deploy/compose.yaml`, `deploy/caddy/Caddyfile`, `deploy/deploy.sh`, `deploy/env.example`, `Dockerfile`, `compose.dev.yaml`, `README.md` (весь файл каждый), `docs/superpowers/plans/2026-10-09-stage-3/README.md` (подраздел «Переносы из части 3» и итог части, Step 6)

**Interfaces:**
- Consumes (Tasks 4, 7, 8): переменные `WAHA_URL`, `WAHA_API_KEY`, `WAHA_WEBHOOK_HMAC_KEY`, `WAHA_WEBHOOK_URL`, `MEDIA_DIR`; конфигурация сессии из кода.
- Produces: сервис `waha` (профиль `whatsapp`), `x-channel-env`, том `media`; роль `waha`; код выхода 4 `deploy.sh`; 404 Caddy на `/api/webhooks`.

- [ ] **Step 1: Убедиться, что сейчас WAHA нет, а webhook открыт**

Run:

```bash
ENV_FILE=$(mktemp)
printf 'DOMAIN=localhost\nPOSTGRES_PASSWORD=abc123\nAPP_IMAGE=amin:check\nCADDY_IMAGE=amin-caddy:check\nWAHA_API_KEY=%s\nWAHA_WEBHOOK_HMAC_KEY=%s\nWAHA_DB_PASSWORD=%s\n' \
  k0123456789abcdef0123456789abcdef h0123456789abcdef0123456789abcdef p0123456789abcdef0123456 > "$ENV_FILE"
docker compose -p amin-plan-check --env-file "$ENV_FILE" -f deploy/compose.yaml --profile whatsapp config --services | sort | tr '\n' ' '; echo
grep -c 'api/webhooks' deploy/caddy/Caddyfile
rm -f "$ENV_FILE"
```

Expected: две строки: `caddy db migrate web worker ` (сервиса `waha` нет) и `0` (Caddyfile не знает `/api/webhooks`).

- [ ] **Step 2: Compose, Caddy, выкладка, образ**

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

Замените содержимое `deploy/caddy/Caddyfile` целиком на:

```text
# The only service reachable from outside: HTTPS (certificates from Let's Encrypt, renewed by
# Caddy), HTTP only to redirect. Everything goes to the web process; it serves both the API and
# the admin panel.
{
	# Nothing reconfigures Caddy at runtime: no admin endpoint inside the container either.
	admin off
	order rate_limit before reverse_proxy
	servers {
		timeouts {
			# A client must send its headers within 10 s and its body within 60 s (the backend's
			# own limit); a connection idle for 2 minutes is closed.
			read_header 10s
			read_body 60s
			idle 2m
		}
	}
}

{$DOMAIN} {
	encode zstd gzip

	# Sign-in and password change cost ~250 ms of CPU each (scrypt). The backend limits failures
	# per email and per address; this limits the raw rate per address before any hashing happens.
	@auth path /api/auth/login /api/auth/password
	rate_limit @auth {
		zone auth_per_address {
			key {remote_host}
			events 30
			window 1m
		}
	}

	# The webhooks of the channels come from WAHA over the internal network (http://web:3000):
	# from the internet the route does not exist, so no signed delivery can be played back to it.
	@webhooks path /api/webhooks /api/webhooks/*
	handle @webhooks {
		header Content-Type application/json
		respond `{"statusCode":404,"code":"NOT_FOUND","message":"Not found"}` 404
	}

	reverse_proxy web:3000 {
		# The request id is ours, never the client's: the backend logs it and returns it.
		header_up X-Request-Id {http.request.uuid}
		# While a deploy replaces web (a few seconds), a request waits for it instead of getting
		# 502: a connection that cannot be opened has sent nothing, so any method may be retried.
		lb_try_duration 30s
		lb_try_interval 250ms
		transport http {
			# Below the backend's 72 s keep-alive timeout: Caddy never reuses a connection the
			# backend is about to close (that would answer a POST with 502).
			keepalive 60s
		}
	}

	# The rate limit answers in the API's error shape, so the admin panel shows its own message
	# for too many attempts (the backend's 429 has the same code).
	handle_errors 429 {
		header Content-Type application/json
		respond `{"statusCode":429,"code":"TOO_MANY_ATTEMPTS","message":"Too many requests"}` 429
	}
}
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
#      PostgreSQL role `waha` (step 4, before the backup) and the `waha` service (profile
#      `whatsapp`) — started or recreated when its configuration changed; a WAHA that does not
#      start does not undo the release (code 4).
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
  # through psql's standard input, never on a command line.
  log "ensuring the database role of WAHA"
  printf '\\set pw %s\n%s\n' "$WAHA_DB_PASSWORD" "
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
docker run -d --name "${PROJECT}-candidate-worker" "${candidate_runtime[@]}" \
  -e WORKER_HEARTBEAT_FILE=/tmp/amin-worker-alive "$NEW_IMAGE" node dist/worker.js >/dev/null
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

```sh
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
```

Замените содержимое `Dockerfile` целиком на:

```dockerfile
# syntax=docker/dockerfile:1.10
# One image for every role: web (default command), worker, migrate and create-admin.

# --- build: the whole workspace with dev dependencies -------------------------------------------
FROM node:24.21.0-bookworm-slim AS build
WORKDIR /src
# pnpm in the exact version of package.json `packageManager`, without corepack downloading it later.
RUN npm install --global --no-fund --no-audit pnpm@10.34.3
# Dependencies first: this layer is reused as long as the lockfile does not change.
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/api/package.json apps/api/
COPY apps/admin/package.json apps/admin/
COPY packages/contracts/package.json packages/contracts/
RUN pnpm install --frozen-lockfile
COPY . .
RUN pnpm --filter @amin/contracts --filter @amin/api --filter @amin/admin build
# The API with production dependencies only, @amin/contracts copied in as a real package.
RUN pnpm deploy --filter @amin/api --prod --legacy /out \
 && rm -f /out/dist/tsconfig.build.tsbuildinfo

# --- runtime: what the server runs --------------------------------------------------------------
FROM node:24.21.0-bookworm-slim
ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=3000 \
    ADMIN_DIST_DIR=/app/admin \
    # A sign-in hashes a password on the libuv thread pool (~250 ms, 64 MiB each): 8 threads let
    # 8 run at once instead of 4. Memory: 8 × 64 MiB at worst.
    UV_THREADPOOL_SIZE=8
WORKDIR /app/api
# Owned by root: the process (user node) can read the code but not change it.
COPY --from=build /out ./
COPY --from=build /src/apps/admin/dist /app/admin
# The files of messages (MEDIA_DIR): a volume is mounted here; owned by node, so a new volume is too.
RUN mkdir -p /var/lib/amin/media && chown node:node /var/lib/amin/media
USER node
EXPOSE 3000
# web; the other roles override the command: node dist/worker.js | dist/migrate.js | dist/create-admin.js | dist/supplier-probe.js
CMD ["node", "dist/main.js"]
```

Замените содержимое `compose.dev.yaml` целиком на:

```yaml
# PostgreSQL for local development and tests. Not used on the server (part 7 has its own file).
# `pnpm db:up` starts it, `pnpm db:down` stops it; the data survives restarts in the volume.
# One fixed project name: every checkout and worktree of this repository shares the same server.
name: amin

services:
  db:
    image: postgres:18.6
    environment:
      POSTGRES_USER: amin
      POSTGRES_PASSWORD: amin
      POSTGRES_DB: amin
    ports:
      # Reachable from this machine only; 55432 keeps clear of other local PostgreSQL servers.
      - '127.0.0.1:55432:5432'
    volumes:
      # PostgreSQL 18 keeps its data under /var/lib/postgresql (the older /data path refuses to start).
      - amin-dev-db:/var/lib/postgresql
    healthcheck:
      test: ['CMD-SHELL', 'pg_isready -h 127.0.0.1 -U amin -d amin']
      interval: 2s
      timeout: 3s
      retries: 15

  # WhatsApp's gateway for development, only on request (it pairs a real number by QR code):
  #   WAHA_API_KEY=<key> docker compose -f compose.dev.yaml --profile whatsapp up -d waha
  # then in .env: WAHA_URL=http://127.0.0.1:3010, the same WAHA_API_KEY, a WAHA_WEBHOOK_HMAC_KEY and
  # WAHA_WEBHOOK_URL=http://host.docker.internal:3000/api/webhooks/whatsapp. The arm64 image (a Mac
  # with Apple silicon); on amd64 use the image of deploy/compose.yaml. The session is kept in the
  # container only: it is lost with it. Never link a number whose chats are not test chats.
  waha:
    image: devlikeapro/waha:gows-arm-2026.9.2@sha256:071e2ca060ad5ccff2328e197ecb5a1c32edec855ccf7bbdd680ed5ad0587e17
    profiles: [whatsapp]
    environment:
      WHATSAPP_DEFAULT_ENGINE: GOWS
      WAHA_API_KEY: ${WAHA_API_KEY:-}
      WAHA_BASE_URL: http://127.0.0.1:3010
      WAHA_EVENTS_DOWNLOAD_MEDIA: 'false'
      WAHA_PRINT_QR: 'False'
      WAHA_PRESENCE_AUTO_ONLINE: 'False'
      WAHA_LOG_LEVEL: warn
      WAHA_DASHBOARD_ENABLED: 'false'
      WHATSAPP_SWAGGER_ENABLED: 'false'
    ports:
      - '127.0.0.1:3010:3000'
    extra_hosts:
      - 'host.docker.internal:host-gateway'

volumes:
  amin-dev-db:
```

- [ ] **Step 3: Проверить выкладку без сервера**

Синтаксис `deploy.sh`, Compose с ключами WAHA и без них, Caddyfile — образом Caddy с модулем `caddy-ratelimit` (`amin-caddy:local`, собирается командой из README, «Локальная проверка стека»: `docker build -t amin-caddy:local -f deploy/caddy.Dockerfile deploy`; сборке нужен доступ к Docker Hub и прокси Go; CI проверяет Caddyfile тем же `caddy validate` на каждый push). Нужен Docker; контейнеры не запускаются, кроме одноразового Caddy для `validate`. `WAHA_URL` считается трижды: в `x-channel-env` и у web и worker.

Run:

```bash
bash -n deploy/deploy.sh && echo "deploy.sh: syntax ok"
ON=$(mktemp); OFF=$(mktemp)
printf 'DOMAIN=localhost\nPOSTGRES_PASSWORD=abc123\nAPP_IMAGE=amin:check\nCADDY_IMAGE=amin-caddy:check\n' > "$OFF"
cat "$OFF" > "$ON"
printf 'WAHA_API_KEY=%s\nWAHA_WEBHOOK_HMAC_KEY=%s\nWAHA_DB_PASSWORD=%s\n' \
  k0123456789abcdef0123456789abcdef h0123456789abcdef0123456789abcdef p0123456789abcdef0123456 >> "$ON"
echo "without keys: $(docker compose -p amin-plan-check --env-file "$OFF" -f deploy/compose.yaml config --services | sort | tr '\n' ' ')"
echo "with keys: $(docker compose -p amin-plan-check --env-file "$ON" -f deploy/compose.yaml --profile whatsapp config --services | sort | tr '\n' ' ')"
echo "WAHA_URL without keys: $(docker compose -p amin-plan-check --env-file "$OFF" -f deploy/compose.yaml config | grep -c 'WAHA_URL: ""')"
echo "WAHA_URL with keys: $(docker compose -p amin-plan-check --env-file "$ON" -f deploy/compose.yaml --profile whatsapp config | grep -c 'WAHA_URL: http://waha:3000')"
echo "media volume: $(docker compose -p amin-plan-check --env-file "$ON" -f deploy/compose.yaml config | grep -c 'target: /var/lib/amin/media')"
docker compose -f compose.dev.yaml config --quiet && echo "compose.dev.yaml: ok"
rm -f "$ON" "$OFF"
docker run --rm -e DOMAIN=example.com -v "$PWD/deploy/caddy:/etc/caddy:ro" amin-caddy:local \
  caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile 2>&1 | grep -x 'Valid configuration'
```

Expected:

```text
deploy.sh: syntax ok
without keys: caddy db migrate web worker 
with keys: caddy db migrate waha web worker 
WAHA_URL without keys: 3
WAHA_URL with keys: 3
media volume: 2
compose.dev.yaml: ok
Valid configuration
```

- [ ] **Step 4: README**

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
- Задачи каналов (раздел «Диалоги»): `webhook.process` — прочитать сохранённое событие канала (минута на попытку, повторы по умолчанию), `media.fetch` — скопировать файл вложения (одна задача на файл за раз: `policy: 'exclusive'` по id вложения), `message.send` — отправить исходящее (до пяти повторов, от 10–20 с до 160–320 с), `whatsapp.contacts` — узнать у WAHA LID разрешённых номеров и `preexisting` (раз в 10 минут, при включении сессии и при изменении списка; одна задача за раз). Данные этих задач — только UUID записей.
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
- **Разрешённые номера.** На этапе 3 к WAHA подключён личный номер владельца, поэтому платформа имеет дело только с номерами из настройки `whatsapp.allowedNumbers` (раздел «Настройки»); пустой список — не обрабатывается ни один чат. Проверка — `ContactAllowList` (`apps/api/src/conversations/contact-allow-list.ts`): контакт WhatsApp допускается, только если среди его идентификаторов есть номер из списка; LID без номера не допускается. Список читается таким, какой хранится сейчас, при каждой проверке (`SettingsService.current`): номер, убранный из списка, не получает больше ничего — ни в web, ни в worker; база не ответила — проверка завершается ошибкой, задача повторится (закрыто по умолчанию). Приём webhook читает список из кеша, который сбрасывается при изменении настройки в этом же процессе (`SettingsService.invalidate`). Канал проверяет список сам там, где приходит событие, до записи чего-либо (части 2–3 этапа 3: другие чаты, группы, статусы, каналы и рассылки не сохраняются, не попадают в журнал с текстом или номером, не ставятся в очередь и остаются без ответа); `ConversationsStore` проверяет ещё раз и для контакта не из списка ничего не пишет (`refused`).
- `ConversationsStore` (`apps/api/src/conversations/conversations-store.ts`, в web и в worker): `recordInbound` — сообщение клиента: клиент находится по любому известному идентификатору (новые добавляются), диалог создаётся в режиме `ai` (у контакта `preexisting` — `human`), сообщение с файлами пишется один раз (повтор события — `duplicate`, без изменений); новое сообщение открывает закрытый диалог, двигает время диалога только вперёд (события приходят в любом порядке) и прибавляет единицу к непрочитанному. `recordFromPhone` — сообщение, написанное менеджером с телефона: хранится как отправленное менеджером, диалог переходит в `human`, неотправленные ответы AI отменяются (`cancelled`); непрочитанное и время сообщения клиента не меняются; диалог, начатый с телефона, сразу менеджерский. Каждая запись — одна короткая транзакция без внешних вызовов; идентификаторы клиента блокируются (`pg_advisory_xact_lock`), поэтому два первых сообщения нового контакта одновременно дают одного клиента и один диалог.
- `MessageChanges` (`message-changes.ts`): правка — новая версия текста становится текущей, прежняя уходит в `edit_history` со временем замены; та же правка ещё раз ничего не меняет, правка старше действующей (пришла поздно) — `stale`; удаление клиентом ставит `deleted_at`, текст остаётся; статус исходящего только растёт (`queued` → `sent` → `delivered` → `read`), `failed` — только до доставки, с причиной до 300 символов; отменённое и входящее не меняются. Изменение сообщения, которого нет в базе, — `missing`, без записи. Как и `ConversationsStore`, `MessageChanges` сверяется с `ContactAllowList` до любой записи: если номера клиента сообщения уже нет в списке, правка, удаление и статус — `refused`, строка не меняется. Причина сбоя будет видна в разделе «Ошибки», поэтому в ней не должно быть номера телефона и текста клиента.
- `ConversationModes` (`conversation-modes.ts`): `takeOver` (менеджер берёт диалог: `human`, назначен он, неотправленные ответы AI отменяются), `returnToAi` (`ai`, без ответственного), `close` (закрыт и прочитан; следующее сообщение клиента открывает его снова), `markRead`. Каждое действие — одна транзакция, которая блокирует строку диалога своим обновлением; повтор ничего не меняет (`unchanged`), нет диалога — `missing`.

- **Каналы (этап 3, части 2–3): общий конвейер.** Канал — это `ChannelIntake` в web (приём webhook: подпись, конверт, допуск чата) и `ChannelGateway` в worker (что значит сохранённое событие, новый идентификатор исходящего, «печатает», отправка, файл вложения), `apps/api/src/channels/`. WhatsApp — только через WAHA (`apps/api/src/channels/whatsapp/`): приём — `WahaIntake`, шлюз — `WahaGateway` над `WahaClient` (вызовы API WAHA 2026.9.2 с ключом в заголовке `X-Api-Key`; ошибка называет операцию и HTTP-статус, но не адрес, чат или текст). Шлюз есть у worker, когда заданы `WAHA_URL` и `WAHA_API_KEY`; без них WhatsApp не подключён. Интеграционные тесты подключают свой канал (`apps/api/test/support/test-channel.ts`) или поддельный WAHA (`fake-waha-server.ts`, формы событий — `waha-events.ts` по OpenAPI).
- **WAHA.** Одна сессия `default`; её конфигурация — в коде (`waha-session-config.ts`): имя устройства `Chrome (Amin)`, `ignore` для статусов, групп, каналов и рассылок (первый фильтр; приём отбрасывает их и сам), хранилище GOWS — сообщения, чаты, контакты (без групп и меток), один webhook на `WAHA_WEBHOOK_URL` с событиями `message.any`, `message.ack`, `message.edited`, `message.revoked`, `message.reaction`, `session.status`, подписью `WAHA_WEBHOOK_HMAC_KEY` и повторами `exponential` (2 с, 5 попыток). LID разрешённых номеров и пометку `preexisting` хранит `whatsapp_contacts` (только номера из списка; задача `whatsapp.contacts` — `GET /lids/pn/{номер}` и одно сообщение чата до момента подключения), момент первого подключения — `whatsapp_session` (по событию `session.status` = `WORKING`; миграция `0015_whatsapp_channel`). Отвязка номера стирает оба.
- **Приём.** `POST /api/webhooks/:channel` (сейчас — `whatsapp`; другой канал — 404) без сессии и без проверки `Origin` (`@AnyOrigin()`): его защищает подпись. Тело JSON на этом маршруте приходит в обработчик байтами, как пришло (`@RouteConfig({ rawBody: true })`; разборщики тела — в `create-http-app.ts`, на остальных маршрутах разбор прежний), предел — 1 МиБ. Порядок: подпись WAHA (`X-Webhook-Hmac` — HMAC-SHA512 тела в hex, `X-Webhook-Hmac-Algorithm: sha512`, ключ — `WAHA_WEBHOOK_HMAC_KEY`; нет ключа, нет подписи или она неверна — 401, ничего не хранится) → конверт (`id`, `event`, `session`, `payload`) → сессия `default` → вид события (хранятся `message.any`, `message.ack`, `message.edited`, `message.revoked`, `message.reaction` и `session.status` — последний без чата; доставка старше 7 дней — `stale`) → чат: собеседник (`from`, у своих сообщений — `to`; у удаления — из сообщения `after`) должен быть номером из `whatsapp.allowedNumbers` (`@c.us` или `@s.whatsapp.net`). Чат по LID допускается, только если это LID разрешённого номера (`LidDirectory` читает `whatsapp_contacts` не чаще раза в 30 с на все события) и номер всё ещё в списке. Группы, статусы, каналы, рассылки, неизвестный LID, чат неизвестного вида и номер не из списка **отбрасываются**: ответ тот же — 200 `{ ok: true }`, в базе, очереди и журнале ничего, только счётчик `DroppedChannelEvents` — раз в минуту строка `channel events dropped` со счётами по каналу, виду события и причине, без номеров, чатов и текста. Отброшенное событие не стоит ни одного запроса к базе: список читается из кеша настроек. Принятое — одна транзакция: строка `channel_events` (конверт без `me` — номера самого аккаунта — и `environment`; повтор того же `id` события ничего не пишет) и задача `webhook.process`; в журнале — `channel event stored` с нашим id события и видом.
- **Чтение события** (`webhook.process`, `ChannelEventProcessor`): шлюз канала переводит событие в изменения (сообщение клиента, сообщение с телефона, правка, удаление, статус, реакция клиента, «сессия работает»); у WhatsApp — `WahaEventReader` по схемам OpenAPI (только документированные поля, `_data` движка не читается): клиент — номер и его LID, номер первым; сообщение старше первого подключения номера не добавляется (история не импортируется); контакт с перепиской до подключения начинает диалог в режиме `human` (`preexisting`); файл описывается по `media.mimetype` (WAHA сам медиа не скачивает); статусы — только наших сообщений; реакция с телефона не хранится. Если номер — одного клиента, а LID — другого, в журнал пишется предупреждение с UUID клиентов, их записывает слой данных — со своей проверкой списка (вторая линия). Идентификатор сообщения — в одной форме: `canonicalMessageId` (`apps/api/src/channels/whatsapp/waha-ids.ts`) отрезает приставку `true_/false_<чат>_` и участника группы. Сообщению с файлами — задача `media.fetch` на каждый ещё не сохранённый файл. Изменение сообщения, которого нет, ничего не меняет и не повторяется (`missing` в журнале); событие формы, которой шлюз не знает, сразу уходит в «Ошибки» с нашим id события. Событие отмечается `processed_at` в конце: повтор до этого применяет его ещё раз, ничего не удваивая.
- **Файлы** (`media.fetch`, `MediaFetcher`): файл копируется из канала сразу, потоком, в хранилище `FileStorage` (`apps/api/src/files/`); пока S3 нет — каталог `MEDIA_DIR` на сервере (`LocalFileStorage`: запись во временный файл и переименование; ключ — `<канал>/<год>/<месяц>/<id вложения>`, без данных клиента). Не больше 25 МиБ (`MEDIA_MAX_BYTES`) и 15 с на попытку. У WhatsApp файл запрашивается у WAHA для этого сообщения (`GET /api/default/chats/{чат}/messages/{id}?downloadMedia=true`), затем скачивается по его адресу — только с адреса самого WAHA (`<WAHA_URL>/api/files/…`), ключ другому хосту не уходит. Файл, которого у канала уже нет, и слишком большой — вложение `failed` с причиной; другой сбой повторяется, последняя попытка тоже отмечает `failed`; без `MEDIA_DIR` — `failed` и задача в «Ошибках». Для контакта не из списка файл не забирается.
- **Исходящие.** `OutgoingMessages.queueReply` (ответ AI — этап 4, ответ менеджера — часть 6): под блокировкой строки диалога, только контакту из списка и только в существующий диалог (система не пишет первой) — сообщение `queued` и задача `message.send` в одной транзакции. Ответ менеджера переводит диалог в `human` и отменяет неотправленные ответы AI; ответ AI в диалог `human` не ставится. `message.send` (`MessageSender`) сначала берёт у канала идентификатор сообщения и сохраняет его в `external_id`: каждая попытка отправляет тот же, а эхо нашей отправки от WAHA (`true_…`) находит его и считается повтором, а не сообщением с телефона. Затем короткая транзакция захвата — строка диалога, потом строка сообщения (тот же порядок, что у `ConversationModes` и сообщения с телефона): дальше идёт только сообщение, всё ещё `queued`; ответ AI в диалоге, который взял менеджер, — `cancelled`; клиент без номеров из списка — `failed`, а канал получает только номера клиента из списка. Ответ идёт как у человека: первая задача (после темпа) отмечает `typing_until` и показывает «прочитано» и «печатает…» (`sendSeen`, `startTyping`), вторая — в момент `typing_until` (пауза по длине ответа, 2–8 с и до 1,5 с случайно) — `stopTyping`, `sendText` с заранее выданным `id` и присутствие `offline`. Перед отправкой захват берёт аренду `sending_until` (60 с): вторая задача того же сообщения в это время ждёт её конца, поэтому пересекающиеся задачи отправляют один раз; в той же транзакции ставится задача-сторож на конец аренды. Сразу перед вызовом канала сообщение перечитывается: если менеджер взял диалог после захвата, ответ AI не уходит. Затем `sent` (и тогда, когда менеджер отменил ответ во время вызова: канал его уже получил). Аренда, оставшаяся после попытки, которая не сообщила исхода (worker убит, база недоступна между отправкой и записью), — `failed` с причиной «an attempt to send it ended without an answer; it is not sent again»: второй раз сообщение вслепую не уходит (повтор с тем же `id` в WAHA проверяется в части 4). Отказ канала навсегда — `failed` и задача сразу в «Ошибках»; другой сбой повторяется, последняя попытка отмечает `failed`. Причина сбоя — фраза о канале, без номера и текста.
- **Темп** (`send-pace.ts`, `SEND_PACE`; ответ, который «печатается», считается ушедшим в момент отправки): не больше 6 исходящих номера в минуту, 20 одному контакту в час и пауза 5–10 с между исходящими одного диалога (стартовые значения, вопрос 7 спецификации; в части 6 станут настройками группы «WhatsApp»). Сообщение сверх предела не ждёт внутри задачи: в той же транзакции захвата ставится новая задача `message.send` со временем старта, когда предел позволит. Время исходящего (`occurred_at`) — момент отправки. Запросы темпа и отмены ответов AI идут по индексам миграции `0014_messages_send_indexes` (`messages (status, occurred_at) WHERE direction = 'out'` и `messages (conversation_id) WHERE status = 'queued'`).
- **Раздел «Каналы»** (только `admin`; `GET /api/channels/whatsapp`, `GET …/qr`, `POST …/start`, `…/restart`, `…/logout`; `WhatsAppSessionAdmin`): состояние сессии WAHA и момент подключения — без номера и имени аккаунта; QR-код (PNG, пока сессия ждёт его; обновляется сам); «Подключить» создаёт сессию или заново записывает её конфигурацию из кода и запускает её; «Перезапустить»; «Отвязать номер» (`logout`, с подтверждением) стирает момент подключения и LID. Каждое действие — после проверки администратора под блокировкой доступа (`underAdminAccessLock`), вызов WAHA — вне транзакции; в журнале — кто и что, без ключей и номера. WAHA не ответил — 424 `CHANNEL_UNAVAILABLE`, не настроен — 409 `CHANNEL_NOT_CONFIGURED`.
- Переменные (`.env.example`): `WAHA_URL` и `WAHA_API_KEY` — вместе или ни одной (адрес — только схема, хост и порт); `WAHA_WEBHOOK_URL` — куда WAHA шлёт webhook (по умолчанию `http://web:3000/api/webhooks/whatsapp`, мимо Caddy); `WAHA_WEBHOOK_HMAC_KEY` — не меньше 32 символов без пробелов (`openssl rand -hex 32`); `MEDIA_DIR` — абсолютный путь. На сервере их задаёт `deploy/compose.yaml` (раздел «Сервер и деплой»).

## Админка

- `apps/admin` — одностраничное приложение на React 19 и Mantine 9. Все тексты интерфейса — в `apps/admin/src/i18n/ru.ts`; второй язык добавляется вторым файлом с теми же ключами. Клиент API (`src/api/client.ts`) ходит на `/api` того же сайта с cookie сессии и любую неудачу превращает в `ApiRequestError` с `code` — в том числе ответ не в формате API (страница прокси, обрыв связи), поэтому страницы обрабатывают один тип ошибки. Ответ 401 на любой запрос — сессия кончилась: админка забывает менеджера и показывает форму входа, а после входа возвращает на ту же страницу. Ответ 403 `PASSWORD_CHANGE_REQUIRED` или `FORBIDDEN` заставляет заново спросить сервер о менеджере (и перейти к смене пароля или показать «Нет доступа»); разделы только для администратора скрыты из меню остальных и открываются им страницей «Нет доступа». Выход считается выполненным, только когда сервер его подтвердил: при сбое сеанс остаётся открытым, и админка говорит об этом.
- Разделы («Поиск туров», «Менеджеры», «Поставщики», «Настройки», «Каналы», «Ошибки») загружаются отдельными файлами при первом открытии (`lazySection` в `apps/admin/src/app.tsx`; пока файл идёт — индикатор загрузки): вход и главная страница их не ждут, а новый раздел не утяжеляет основной файл. Раздел, который не открылся, не гасит админку (`SectionBoundary` в `apps/admin/src/layout/section-boundary.tsx`): меню остаётся, а на месте раздела — «Админка обновилась — обновите страницу.» с кнопкой «Обновить страницу», если его файла уже нет (вкладка, открытая до выкладки, просит файлы прежней сборки), или короткое сообщение при любой другой ошибке; другой пункт меню открывается заново. Основной файл сборки — около 390 КБ, сборка предупреждает о файле больше 1024 КБ.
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

- [ ] **Step 5: Прогнать все проверки и проверку в браузере**

Run: `pnpm check`

Expected: код выхода 0; `Test Files  144 passed (144)` и `Tests  2002 passed (2002)`.

Собранный сервер в настоящем браузере (нужен Google Chrome и запущенная база, `pnpm db:up`): в админке появился раздел, и вход должен работать как прежде.

Run: `pnpm build && bash scripts/e2e-smoke.sh`

Expected: код выхода 0; строки `migrate: "applied":16`, `admin served: 1`, `page: 200 text/html; charset=utf-8`, `api 404: 404 application/json; charset=utf-8`, `e2e exit: 0 3 passed`, `web exit: 0`, `error lines: 0`.

- [ ] **Step 6: Записать итог части в карту этапа**

Добавьте в `docs/superpowers/plans/2026-10-09-stage-3/README.md` после подраздела «Переносы из части 2» подраздел (текст ниже — как есть) и строку об итогах части 3 в раздел «9. Итоги частей» (задачи 1–10, число тестов `2002` в `144` файлах, решения по вопросам владельца 1–8):

```markdown
### Переносы из части 3 (проверка плана)

- **Часть 4 (проверка на живом номере).**
  - Образ и ключ: проверить `uname -m`; заменить ключ администратора WAHA у приложения ключом сессии с областями **до** сканирования QR (сессия есть уже после «Подключить», ключ можно создать заранее). Ключ администратора открывает `/api/server/environment`, а там `WAHA_DB_PASSWORD`.
  - Исход отправки: повторяет ли WAHA отправку с тем же `id` без дубля. Если не создаёт дубль — ослабить правило «исход неизвестен → `failed`» (`ChannelSendError.outcomeUnknown`); отказ до отправки байта (ECONNREFUSED, `WahaCallError.cause`) можно считать повторяемым.
  - Хранилище: отвечает ли `lids/pn` при `contacts: false`; если нет — вернуть `true` и записать причину. Уважает ли GOWS `INITIAL_SYNC_MAX_MESSAGES_PER_CHAT=1`; какое из имён `WHATSAPP_RESTART_ALL_SESSIONS` / `WAHA_RESTART_ALL_SESSIONS` читает 2026.9.2 (оставить одно).
  - `preexisting`: хранит ли GOWS чат собеседника под `@lid` (проверяются оба имени чата); момент подключения, записанный задачей `whatsapp.contacts`, а не событием, может быть чуть позже настоящего — сообщения между ними считаются историей.
  - Выкладка: `healthcheck` у `waha` (`wget` в образе?) и `up -d --no-deps --wait waha`, чтобы код выхода 4 означал «WAHA не поднялся»; `REVOKE CONNECT ON DATABASE amin FROM PUBLIC` для роли `waha` (проверить, что другие роли не потеряют доступ); `docker compose --profile whatsapp stop waha` в README на случай удаления ключей из `.env`.
  - «Отвязать» оставляет чаты и сообщения отвязанного номера в базах роли `waha`: после `logout` — `DELETE /api/sessions/default` (конфигурация пишется заново при «Подключить») либо сказать об этом в диалоге.
- **Часть 5 (сторож, сверка).**
  - Повтор `missing` и сверка; охват `@lid` у чата; 463/475, `/capping`, `/timelock`.
  - Задача `whatsapp.contacts`: политика `stately` (одна в очереди и одна в работе) вместо `exclusive` и один и тот же `singletonKey` у расписания и у постановки при изменении списка: сейчас изменение списка во время запуска ждёт до 10 минут, а расписание без ключа может пересечься с запуском по ключу.
  - `recordReaction`: реакция, снятая в ту же секунду, теряется (`reacted_at < reactedAt` в секундах) — `<=` с выбором более нового события; `CHECK (char_length(reaction) <= 100)`.
- **Часть 6 (админка и настройки).**
  - Темп «печатает» настройками; `unavailable` в разделе «Каналы» опрашивается так же часто, как «запускается» (при необходимости — реже).
  - `SettingsService.current(key, executor?)` и чтение списка через `tx` в захвате `MessageSender`/`ConversationsStore`/`MessageChanges`/`OutgoingMessages`: сейчас второй запрос идёт к пулу, пока транзакция держит соединение (безопасно при `localConcurrency` 1 и пуле 10, но это скрытая взаимная блокировка пула).
  - Взятие диалога между фазами «печатает» и отправки отменяет ответ без `stopTyping`: клиент видит «печатает…» до ~25 с (нужен `ChannelGateway.abandon?`).
  - Тест: два первых захвата одновременно при включённом «печатает» дают один `prepare` и одну отправку (`sends once and types once when two first attempts run at once`).
```

- [ ] **Step 7: Коммит**

```bash
git add Dockerfile README.md compose.dev.yaml deploy docs/superpowers/plans/2026-10-09-stage-3/README.md
git commit -m "feat(deploy): WAHA in Compose with its role, keys and the media volume; the webhooks closed to the internet; docs" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Run: `git status --short`

Expected: пустой вывод.
