# Этап 3, часть 5. Сторож и сверка — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Канал WhatsApp перестаёт молча ломаться. Раз в минуту сторож (`channel.watchdog`) спрашивает у WAHA состояние сессии и ограничения WhatsApp на новые контакты (`/timelock`, `/capping`), записывает увиденное (`channel_watch`), сам перезапускает остановившуюся сессию привязанного номера (никогда — при ограничениях 463/475 и в ожидании QR-кода), а все вошедшие менеджеры видят над каждой страницей админки оповещение «WhatsApp не работает — отвечайте с телефона». Исходящие, которые канал сейчас не примет, не проваливаются, а ждут (`held_at`) и уходят после восстановления; ответы новым контактам при ограничении WhatsApp ждут его снятия. Сверка (`channel.reconcile`) добирает сообщения, потерянные webhook, — только из чатов номеров списка, в ограниченном окне, через тот же путь, что и webhook; сообщение клиента, пришедшее слишком поздно, AI не отвечает — диалог помечается для менеджера. Заодно закрываются переносы, отнесённые к части 5: время смены режима диалога (старое сообщение с телефона не отнимает диалог у AI), повтор без блокировок, повтор изменения, обогнавшего своё сообщение, реакция, снятая в ту же секунду, `whatsapp.contacts` (`stately`, один ключ у расписания и кода, перечитывание списка, WAHA не ответил — не сбой), «Отвязать» при отказе WAHA, отвязка номера с телефона, очистка недописанных файлов.

**Architecture:** Хранение — миграция `0016_channel_watch`: таблица `channel_watch` (одна строка на канал: состояние сессии и с какого момента, ограничение и время снятия, последний перезапуск и причина, докуда дошла сверка), `messages.held_at` (с частичным индексом), `conversations.mode_changed_at`, `conversations.attention` и `attention_at`, `CHECK (char_length(reaction) <= 100)`. Настройки — группа «Сторож и сверка» (`watchdog.silenceMinutes`, `watchdog.reconcileMinutes`, `watchdog.sendFailuresBeforeRestart`) и `whatsapp.maxReplyAgeMinutes`. Слой данных: `ConversationsStore` (повтор без блокировок, `late` → `attention`, режим с телефона только новее `mode_changed_at`), `ConversationModes` и `OutgoingMessages` (время смены режима, снятие пометки, ответ AI в помеченный диалог — `late`), `MessageChanges.recordReaction` (`<=`). Конвейер: `ChannelEventProcessor` (повтор `missing` моложе 2 минут, `late`, обновление `unpaired`), `ChannelGateway.unpaired`, `ChannelSendError.restriction`. WhatsApp: `WahaClient.timelock`, `capping`, `recentMessages`; `WahaGateway` (463/475 — ограничение, `unpaired` → `WhatsAppContacts.forgetBefore`), `WahaEventReader` (`SCAN_QR_CODE` → `unpaired`, миллисекунды реакции); `channel-watch.ts` (`ChannelWatch`, `holdOf`, `restrictChannel`) и удержание в `MessageSender`; `WhatsAppWatchdog` (`channel.watchdog`), `WhatsAppReconciler` (`channel.reconcile`); `ChannelAlerts` и `GET /api/alerts`. Очереди: `channel.watchdog` (раз в минуту, `exclusive`, без повторов), `channel.reconcile` (`exclusive`, ставит сторож), `whatsapp.contacts` — `stately` (`recreateOnPolicyChange` в `ensureQueues`), `key` расписаний (`singletonKey`). Админка — оповещения над каждой страницей (`apps/admin/src/alerts/`), контракты — `packages/contracts/src/alerts.ts`. `cleanup.run` убирает `*.part` старше суток (`FileStorage.sweep`).

**Tech Stack:** то же, что в частях 1–3 (Node.js 24, TypeScript 6, NestJS 12 на Fastify 5, zod 4, Drizzle 0.45 и PostgreSQL 18, pg-boss 12, Vitest 5, React 19, Mantine 9, TanStack Query 5). Новых зависимостей нет. Шлюз — WAHA 2026.9.2, движок GOWS.

**Spec:** `docs/superpowers/specs/2026-10-05-travel-platform-design.md` — раздел 4 «Настройки» (группа «Сторож и сверка»: порог тишины канала, период сверки, число сбоев отправки до перезапуска сессии; группа «WhatsApp»: возраст сообщения, старше которого AI не отвечает), раздел 8 («Потеря сессии…», «Сторож канала», «Сверка»), 10 (`channel.watchdog` — раз в минуту, без повторов; `channel.reconcile` — раз в несколько минут и после восстановления, с повторами), 11 («Сессия WhatsApp потеряна: … исходящие ждут в очереди; оповещение администраторам; после нового QR-кода очередь отправляется»). Общий план этапа: `docs/superpowers/plans/2026-10-09-stage-3/README.md` — решения владельца 1–4, разделы 3 (строка «Сторож и сверка»), 4 (часть 5; «Переносы из части 1», «из части 2», «из части 3» — пункты «Часть 5»), 5, 6, 7 (повторы с потолком, 463/475 не повторяются вслепую), 8 (риск блокировки: при 463/475 сессия не перезапускается и QR заново не сканируется). Факты о WAHA — `docs/discovery/07-channels-refresh.md` (раздел 2: `/capping`, `/timelock`, `me.reachoutTimelock`), `04-waha-research.md` (п. 7: 463 и 475) и OpenAPI 2026.9.2 работающего экземпляра (снят 2026-10-08: `GET /api/sessions/{session}/timelock` → `ReachoutTimelockData` — `isActive`, `timeEnforcementEnds` в секундах, `enforcementType` «только для сведения»; `GET /api/sessions/{session}/capping` → `MessageCappingData` — `cappingStatus` `NONE | FIRST_WARNING | SECOND_WARNING | CAPPED` «открытый набор», `cycleEnd`; `GET /api/{session}/chats/{chatId}/messages` — `limit`, `downloadMedia`, `sortBy`, `sortOrder`, `filter.timestamp.gte`; `WASessionStatusBody.status`; `WAMessage` — те же поля, что уже читает `waha-events.ts`).

**Откуда взят код плана.** Код набран в копии `main` 8b12203 задача за задачей; SQL миграции `0016` — вывод drizzle-kit 0.31.11. Затем план применён буквально к чистой копии `main` 8b12203 (текущий `main` 3c34180 отличается от неё только документацией и тестом `waha-pipeline.int-spec.ts` (хотфикс 8bcf833), которые план не меняет, кроме строки «Порядок работы изменён» общего плана — она перенесена в задачу 12) задача за задачей (`apply-step.mjs`: файлы — ровно как в блоках кода плана, команды — как написаны): строки `Tests`, `Test Files` и описания падений ниже — из этого прогона, **кроме чисел задач 6–12: после проверки плана в него внесены поправки (+5 тестов), и эти числа посчитаны арифметикой, не измерены**; после каждой задачи `pnpm check` завершался с кодом 0, после задачи 12 — `pnpm build` и `bash scripts/e2e-smoke.sh` без замечаний. До части — `Tests  2003 passed (2003)` и `Test Files  144 passed (144)`, последняя миграция `0015_whatsapp_channel`; шаг 1 задачи 1 проверяет, что заменяемые целиком файлы — те же. Если результат команды отличается от указанного — это расхождение плана с реальностью: остановитесь и сообщите. Для шагов «тесты падают» главное — какие тесты падают и почему. Ни один шаг не обращается к настоящему WAHA или WhatsApp: тесты используют поддельный WAHA на 127.0.0.1 (`apps/api/test/support/fake-waha-server.ts`), подставной клиент WAHA и формы из OpenAPI (`apps/api/test/support/waha-events.ts`); ключи — выдуманные строки.

**Решения части 5** (общий план задаёт направление; подробности выбраны здесь, легко поменять):

| Что | Значение | Где |
| --- | --- | --- |
| Разбиение | двенадцать задач: миграция; настройки; слой данных (время смены режима, повтор без блокировок, позднее сообщение, реакция); повтор `missing` и `late` в конвейере; WAHA (ограничения, последние сообщения чата, 463/475, отвязка); удержание исходящих; сторож; сверка; `whatsapp.contacts` и «Отвязать»; API оповещений; оповещения в админке; недописанные файлы и документация | — |
| Где сторож держит увиденное | таблица `channel_watch`, строка на канал: `session` (состояние WAHA, `none`, `unavailable`) и `session_since`, `restriction` (`timelock` / `capping`) и `restricted_until`, `restarted_at` и `restart_reason` (`session` / `send_failures` / `silence`), `restarts_in_row` (перезапуски подряд без восстановления), `reconciled_at`, `checked_at`. Ни номера, ни имени аккаунта, ни чата. Оповещения админки и удержание читают её, а не WAHA | `schema.ts`, `0016`, `channel-watch.ts` |
| Исходящие, которые канал не примет | не `failed`, а удержание: `messages.held_at`, статус остаётся `queued`, задачи нет. `message.send` удерживает сообщение в транзакции захвата, если сессия по последней проверке сторожа не `WORKING` или действует ограничение WhatsApp, а диалог — с новым контактом; ответ WAHA 463/475 тоже удерживает и записывает ограничение. Сторож, пока сессия работает, возвращает удержанные в очередь (`releaseHeld`: снимает пометку и ставит `message.send` в одной транзакции); новым контактам — только без ограничения. Канал, которого сторож ещё не видел (строки нет), считается работающим | `message-sender.ts`, `channel-watch.ts` |
| «Новый контакт» для 463/475 | диалог не `preexisting`, в котором ни одно наше сообщение не дошло (`sent`, `delivered`, `read`). Клиент, написавший первым, тоже новый (осторожнее); проверка формы на живом номере — часть 4 | `channel-watch.ts` (`isNewContact`) |
| Ограничения WhatsApp | при `WORKING` сторож читает `/timelock` (`isActive` → `timelock` до `timeEnforcementEnds`), затем `/capping` (`CAPPED` → `capping` до `cycleEnd`; другие значения — не ограничение, набор открыт). WAHA не ответил на них — остаётся прежнее; срок прошёл — снято. Ошибка 463/475 на отправку записывает ограничение не меньше чем на час (тот же вид — срок не сокращается); ответ WAHA «ограничений нет» не снимает его до записанного срока | `whatsapp-watchdog.ts`, `waha-client.ts`, `waha-gateway.ts` |
| Перезапуск | `POST /api/sessions/default/restart`, только у привязанного номера (`whatsapp_session` есть), не чаще раза в 10 минут: сессия `STOPPED` / `FAILED`; `STARTING` дольше 3 минут; `watchdog.sendFailuresBeforeRestart` (по умолчанию 3) сбоев отправки за час после последнего принятого каналом сообщения и после прошлого перезапуска (отказ из-за списка не считается); тишина дольше `watchdog.silenceMinutes` при непустом списке. **Никогда** при ограничении 463/475 и в ожидании QR-кода (`SCAN_QR_CODE`, `PASSKEY_*`). Не больше `RESTARTS_MAX` (3) перезапусков подряд без возврата сессии в `WORKING` (`channel_watch.restarts_in_row`): потом — только оповещение и кнопка «Перезапустить» в «Каналах». Отказ WAHA — строка журнала, перезапуск не записывается | `whatsapp-watchdog.ts` |
| Тишина | по умолчанию 0 — не перезапускать: на личном номере с 1–3 тестовыми номерами тишина часами — норма, а перезапуск — лишний риск. Время последнего события — `max(channel_events.received_at)`, то есть только разрешённых чатов (отброшенное не пишется никуда) | `settings.ts` |
| Отвязка с телефона | событие `session.status` = `SCAN_QR_CODE` → обновление `unpaired` → `WhatsAppContacts.forgetBefore(время события)`: стираются момент подключения и LID, известные до него (события сессии могут прийти не по порядку); сторож делает то же, увидев ожидание QR при известном моменте подключения (перенос части 3) | `waha-events.ts`, `waha-gateway.ts`, `whatsapp-watchdog.ts` |
| Сверка | только чаты номеров из списка «как сейчас»: `<номер>@c.us` и `<LID>@lid` (если WAHA дал LID); `GET /api/default/chats/{чат}/messages?limit=100&downloadMedia=false&sortBy=timestamp&sortOrder=asc&filter.timestamp.gte=…`. Окно: от конца прошлой полной сверки минус 10 минут (первая — час назад), не раньше первого подключения, не дальше суток. Повтор — по `external_id` без блокировок; новое — событие `message.any` с `source_id` `reconcile:<id>` (только читаемые поля, без `_data`) и задача `webhook.process` в одной транзакции: дальше — путь webhook (список, история до подключения, `late`, файл). Ставит сверку сторож: после восстановления и раз в `watchdog.reconcileMinutes` (5); сбой номера — задача повторится, окно не двигается | `whatsapp-reconcile.ts` |
| Позднее сообщение | сообщение клиента старше `whatsapp.maxReplyAgeMinutes` (30) к моменту записи — `late`: диалог в режиме `ai` получает `attention = 'late_message'` (первое время пометки остаётся), ответ AI в него — `late`, не ставится. Пометку снимают `takeOver`, `returnToAi`, `close` и ответ менеджера из админки; «прочитано» — нет | `channel-event-processor.ts`, `conversations-store.ts`, `conversation-modes.ts`, `outgoing-messages.ts` |
| Время смены режима (перенос части 1) | `conversations.mode_changed_at`: менеджер — `now()`, только когда режим меняется; сообщение с телефона — его время, и только если оно новее `mode_changed_at` (иначе записывается без смены режима и без отмены ответов AI) | `conversations-store.ts`, `conversation-modes.ts` |
| Повтор без блокировок (перенос части 1) | `ConversationsStore` после проверки списка ищет сообщение по (`channel`, `external_id`) без транзакции; найдено — `duplicate` сразу; транзакционный путь остаётся запасным для гонки | `conversations-store.ts` |
| Повтор `missing` (перенос части 2) | правка, удаление, статус или реакция сообщения, которого ещё нет, — `ChannelEventNotReadyError` (повтор задачи), пока событию меньше 2 минут и попытка не последняя; потом — `missing` в журнале, событие обработано | `channel-event-processor.ts` |
| Реакция в ту же секунду (перенос части 3) | время реакции — секунда WhatsApp с миллисекундами конверта, если они в этой секунде; запись при `reacted_at < t` или `reacted_at = t` и другой реакции; `CHECK (char_length(reaction) <= 100)` | `waha-events.ts`, `message-changes.ts`, `0016` |
| `whatsapp.contacts` (перенос части 3) | политика `stately` (одна в работе и одна ждёт): изменение списка во время запуска выполняется сразу после него. Политику pg-boss не меняет — `ensureQueues` удаляет очередь с задачами и расписаниями и создаёт заново, только если у определения `recreateOnPolicyChange` (иначе — отказ миграции). У расписания тот же `singletonKey`, что у постановки из кода (`ScheduleDefinition.key`). Список перечитывается в конце (`keepOnly`), WAHA не ответил — не сбой задачи | `pg-boss.ts`, `queues.ts`, `job-runner.ts`, `whatsapp-contacts-sync.ts` |
| «Отвязать» при отказе WAHA (перенос части 3) | ответ 4xx на `logout` — момент подключения и LID стираются всё равно, администратор видит отказ (424); нет ответа или 5xx — ничего не стирается | `whatsapp-session-admin.ts` |
| Оповещения | `GET /api/alerts` — любому вошедшему (спецификация: «отвечать нужно с телефона» — всем, кто отвечает клиентам): виды `waha_unavailable`, `session_down` (`STOPPED`, `FAILED`, `STARTING` дольше 3 минут), `session_unpaired`, `restricted` (со временем снятия), `restarted` (15 минут, с причиной), `watchdog_silent` (сторож не проверял дольше 3 минут) и число удержанных сообщений. Читает `channel_watch`, к WAHA не ходит; без WAHA — пусто. Админка — над каждой страницей, опрос раз в минуту; администратору — ссылка на «Каналы» | `channel-alerts.ts`, `alerts.controller.ts`, `apps/admin/src/alerts/` |
| Недописанные файлы (перенос части 2) | `cleanup.run` удаляет `<ключ>.<12 hex>.part` в `MEDIA_DIR` старше суток (`FileStorage.sweep`, необязательный у хранилища). Удаление файла вместе со строкой `attachments` — с решением о сроке хранения (строки не удаляются) | `local-file-storage.ts`, `cleanup.service.ts` |
| Не в этой части | WebSocket и уведомления в браузере, пометка `attention` и удержанные сообщения в «Диалогах» (часть 6); отказ AI начинать ход для диалога с пометкой и для нового контакта при ограничении, отмена удержанного ответа AI старше срока (этап 4); рабочие часы для тишины (этап 6); проверки на живом номере — в «Переносах из части 5» | — |

**Вопросы владельцу** (выполнение идёт с указанным значением по умолчанию):

1. Сторож сам перезапускает сессию привязанного номера (`STOPPED`, `FAILED`, долгий запуск, 3 сбоя отправки подряд) — не чаще раза в 10 минут и никогда при ограничениях 463/475; после трёх перезапусков подряд без восстановления — только оповещение. Альтернатива — только оповещение, перезапуск руками в «Каналах». По умолчанию: перезапускать (спецификация, раздел 8).
2. Порог тишины — 0 (сторож не перезапускает сессию из-за тишины): на личном номере тишина — норма. По умолчанию: 0 до рабочего номера (этап 6).
3. Сообщение клиента старше 30 минут к моменту записи AI не отвечает, диалог помечается для менеджера. По умолчанию: 30 минут (настройка «Возраст сообщения без ответа AI»).
4. Пока WhatsApp не работает, исходящие ждут и уходят после восстановления — даже через часы (ответы менеджера из админки тоже). По умолчанию: так (спецификация, раздел 11); отмену устаревших ответов AI сделает этап 4.
5. При ограничении WhatsApp «новым контактом» считается диалог без `preexisting`, в котором ни одно наше сообщение не дошло, — даже если клиент написал первым. Ответы таким клиентам ждут снятия ограничения. По умолчанию: так до проверки части 4.
6. Оповещения видят все вошедшие менеджеры (не только администраторы). По умолчанию: так.
7. Сверка — раз в 5 минут, окно не дальше суток, до 100 сообщений на чат. По умолчанию: так (настройка «Период сверки»).

**Сколько тестов проходит после каждой задачи.** До части — `Tests  2003 passed (2003)` и `Test Files  144 passed (144)` (`main` 8b12203). Числа задач 6–12 **посчитаны после проверки плана арифметикой, не измерены**: к числам прогона плана добавлены тесты, которые внесла проверка (задача 6 — 1, задача 7 — 3, задача 10 — 1; файлов тестов столько же); числа задач 1–5 — из прогона плана:

| После задачи | Тестов больше на | Файлов тестов больше на | `Tests` и `Test Files` |
| --- | --- | --- | --- |
| 1 | 10 | 1 | 2013 и 145 |
| 2 | 8 | 0 | 2021 и 145 |
| 3 | 13 | 1 | 2034 и 146 |
| 4 | 3 | 0 | 2037 и 146 |
| 5 | 9 | 0 | 2046 и 146 |
| 6 | 8 | 1 | 2054 и 147 |
| 7 | 25 | 1 | 2079 и 148 |
| 8 | 13 | 1 | 2092 и 149 |
| 9 | 7 | 0 | 2099 и 149 |
| 10 | 17 | 2 | 2116 и 151 |
| 11 | 5 | 1 | 2121 и 152 |
| 12 | 3 | 1 | 2124 и 153 |

**Часть готова, когда** все двенадцать задач закоммичены, `pnpm check` из корня завершается с кодом 0 и `bash scripts/e2e-smoke.sh` проходит без замечаний.

## Global Constraints

Правила этапа 1 (разделы Global Constraints планов частей 1–7 и разделы 10–11 общего плана этапа 1), этапа 2, частей 1–3 этапа 3 действуют полностью. К ним добавляются:

1. **Список — до любой записи и до любого вызова WAHA о контакте.** Сверка читает только чаты номеров из списка, каким он хранится сейчас (`current`), и их LID из `whatsapp_contacts`; найденное проходит обычный путь `webhook.process` (вторая и третья линии — `WahaEventReader` и `ConversationsStore`). Сторож о контактах и чатах WAHA не спрашивает: только состояние сессии, `/timelock`, `/capping`, `restart`.
2. **Ни номера, ни чата, ни текста, ни ключа** — в журнале, в данных задач (`channel.watchdog`, `channel.reconcile` — пусто), в текстах ошибок задач, в `channel_watch`, в ответе `/api/alerts`, в событии сверки (только поля, которые читает шлюз; `_data` не копируется).
3. **Транзакции короткие, без вызовов наружу**: вызовы WAHA — вне транзакций; на один запуск сторожа и сверки — 15 с, на номер в сверке — 8 с (укладываются в `stop_grace_period` 20 с); worker не спит.
4. **Риск блокировки:** при ограничении 463/475 сессия не перезапускается и сообщения новым контактам не отправляются; в ожидании QR-кода сторож ничего не перезапускает; перезапуск — не чаще раза в 10 минут.
5. **Тесты не трогают ни WAHA, ни WhatsApp, ни сеть наружу, ни `.env`:** поддельный WAHA на 127.0.0.1 или подставной клиент; свои номера (`9967…`, `9968…` со случайным хвостом); каждый файл убирает своих клиентов, события, задачи, строки `channel_watch`, `whatsapp_contacts`, `whatsapp_session` и настроек (а файлы, которые читают `channel_watch`, сначала убирают строку, записанную сторожем worker другого файла).
6. **Миграции только добавляют. Новых зависимостей нет. Instagram нет.**

## Review Focus

1. **Чужое не читается и не хранится.** Тесты: Task 8 (`reads the chats of the listed numbers only, by the number and by the LID, from its window`, `adds one message once, whichever chat names it, and nothing stored, older or of another chat`, `adds a message the webhook lost as an event of its own, with its job, read as any message`, `never reads back before the first connection of the number`, `writes neither a number nor a text to the log`), Task 9 (`forgets a number taken off the list while the run asked WAHA`).
2. **Риск блокировки.** Тесты: Task 7 (`never while WhatsApp restricts the number`, `not a session that never worked with a number, nor one waiting for a QR code`, `not twice within its interval`), Task 6 (`holds a reply to a new contact while WhatsApp restricts the number, and not to a known one`, `holds a message the channel refused for a restriction (%s), and records it for the channel`), Task 5 (`calls a send answered %i a restriction of WhatsApp, neither lasting nor of unknown outcome`).
3. **Очередь после восстановления.** Тесты: Task 6 (`holds a message while the session does not work, then sends it once given back`), Task 7 (`gives the held messages back, and asks for the reconcile once it came back`, `keeps holding the messages to new contacts while WhatsApp restricts the number`).
4. **Переносы.** Тесты: Task 3 (`leaves the AI its conversation when it is older than the return to the AI`, `tells a repeat without waiting for the lock of its conversation`, `keeps a reaction taken back in the instant it was given`), Task 4 (`asks for a retry of a change that overtook its message while the event is young`), Task 5 (`orders two reactions of one second by the milliseconds of their events`, `forgets what was learnt before the session waited for a QR code, and keeps what came after`), Task 9 (`creates a queue again whose policy changed, when its definition allows it`, `writes the schedule of %s with the key of its jobs`, `forgets the number all the same when WAHA refuses to unlink it`), Task 12 (`removes those older than a day from MEDIA_DIR, and keeps the files and the fresh ones`).
5. **Оповещения без данных аккаунта.** Тесты: Task 10 (каждый вид оповещения, `shows none while WAHA is not configured, whatever is recorded`), Task 11 (`tells every manager that WhatsApp does not work and to answer from the phone`, `shows nothing while all is well, nor when the alerts cannot be read`).

---

### Task 1: Таблица сторожа и новые колонки

Где сторож держит увиденное; пометка удержанного сообщения; время смены режима и пометка диалога для менеджера; предел длины реакции.

**Files:**
- Modify: `apps/api/src/db/schema.ts` (весь файл: `CONVERSATION_ATTENTIONS`, `conversations.modeChangedAt`, `attention`, `attentionAt`; `messages.heldAt` и индекс `messages_held_at_idx`, `messages_reaction_check`; `CHANNEL_SESSION_STATES`, `CHANNEL_RESTRICTIONS`, `RESTART_REASONS`, `channelWatch`, `ChannelWatchRow`)
- Create: `apps/api/drizzle/0016_channel_watch.sql`, `apps/api/drizzle/meta/0016_snapshot.json` (создаёт drizzle-kit)
- Modify: `apps/api/drizzle/meta/_journal.json` (дописывает drizzle-kit)
- Test: `apps/api/test/channel-watch-tables.int-spec.ts`; `apps/api/test/schema.int-spec.ts`, `apps/api/test/migrate.int-spec.ts`, `apps/api/test/database.int-spec.ts` (весь файл каждый: таблица `channel_watch`, индексы `channel_watch_pkey` и `messages_held_at_idx`, 17 миграций)

**Interfaces:**
- Consumes (части 1–3): `conversations`, `messages`, `CHANNELS`, `sqlList`.
- Produces: `channelWatch` (`channel` PK, `session`, `sessionSince`, `restriction`, `restrictedUntil`, `restartedAt`, `restartReason`, `restartsInRow`, `reconciledAt`, `checkedAt`), `ChannelWatchRow`, `ChannelSessionState`, `ChannelRestriction`, `RestartReason`, `ConversationAttention`; колонки `conversations.mode_changed_at`, `attention`, `attention_at`, `messages.held_at`; миграция `0016_channel_watch`.

- [ ] **Step 1: Убедиться, что основа — та, на которой написан план**

Файлы, которые план заменяет целиком, должны быть такими, как в `main` 3c34180: иначе замена потеряет чужие правки.

Run:

```bash
while read -r hash file; do [ "$(git hash-object "$file")" = "$hash" ] || echo "ОТЛИЧАЕТСЯ: $file"; done <<'EOF'
b5c469113c60edd45fe40fb2c2fabc7cea7109c4 README.md
4583cf02908eff3a3b998d3e55bbce83e7bec501 apps/admin/src/i18n/ru.ts
237723175604e162cc6149f7d4928638788b5b77 apps/admin/src/layout/app-layout.tsx
44848bff4ca731f339f46b650537c31e53d45b41 apps/api/src/channels/channel-event-processor.ts
6c5bf8477796fc66668cad9a310684605ba95d6d apps/api/src/channels/channel-gateway.ts
0826f194d3a8bb663bf6ff65c17f08795c7a6240 apps/api/src/channels/channels-web.module.ts
cda793bed20b36078cce0425f0498c7b052a2d80 apps/api/src/channels/channels-worker.module.ts
fcc82b126108a5a59dff2e3b0732f7dbf4fbf432 apps/api/src/channels/message-sender.ts
5cd1cf09de4db21b52b984a68bfd060706d7b710 apps/api/src/channels/outgoing-messages.ts
c981bb8cbe79b635d31ba75a43ea0e363663adaf apps/api/src/channels/whatsapp/waha-client.spec.ts
b3a88669af4e75a9c51118787e816de7948f638b apps/api/src/channels/whatsapp/waha-client.ts
06f0ec0be530c681d8aeb2c142a2571d050bc6c6 apps/api/src/channels/whatsapp/waha-events.ts
62244b5021bbb4e61bc8970d1bd51fefa2089033 apps/api/src/channels/whatsapp/waha-gateway.spec.ts
3160691f852105cd14c54ad51f8a799086227ca4 apps/api/src/channels/whatsapp/waha-gateway.ts
59350268d96c4bd8d0ff2602cd49f3a1668904ac apps/api/src/channels/whatsapp/whatsapp-contacts-sync.ts
7d2eedd8130b04ce4c1deff3407d642a94c3bbea apps/api/src/channels/whatsapp/whatsapp-contacts.ts
48337dd2eebfdb7510404677e06bc1a4245deb9c apps/api/src/channels/whatsapp/whatsapp-session-admin.ts
fce7e459476feadc977836a5a6d7398461afc1c7 apps/api/src/conversations/conversation-modes.ts
dd8a1b77134a5163e754a06a9512c6b68ed35da8 apps/api/src/conversations/conversations-store.ts
3ec6e8851cb3f16f78a7a520a18aeaffbb37a4f0 apps/api/src/conversations/message-changes.ts
3c0c83583dc5aa9b2fabe98555a7b7d841841af8 apps/api/src/db/schema.ts
1a747155899f8cb7a29c0fb5c505568111107992 apps/api/src/files/file-storage.ts
e0dec8fe68c171f4f1ff6fd47d9c02eee9d6d0d5 apps/api/src/files/local-file-storage.spec.ts
3774a7e8067d3b25de7c4c10c5a0fb059a9fec24 apps/api/src/files/local-file-storage.ts
b1a95f7bd35980535849bb300d2410ba973534db apps/api/src/queue/pg-boss.ts
e293a0fe1aee03d45d5c9a9ce547e9e90d75aabe apps/api/src/queue/queues.spec.ts
5a12a48067bf91a272bdc6a55f288cbf82b80344 apps/api/src/queue/queues.ts
70036bfd42f488466fb687ea6ba7d5037cf2a6b9 apps/api/src/worker/cleanup.service.ts
e5a67e5063320d1d9e2d5c46ae5df5de79f9fcf9 apps/api/src/worker/job-runner.ts
b582bc10c3191d68f3c16fdf3fd94bc0e39c66a3 apps/api/src/worker/worker.module.ts
43c8e08215b78f234bd13d83ea7ebdbba3f37773 apps/api/test/channel-event-processor.int-spec.ts
07719eaf627bd71bf956fd6b7b3db066ba77cec6 apps/api/test/channels-api.int-spec.ts
b0b8938e80e019cb36741dc435f386c544819918 apps/api/test/database.int-spec.ts
31188e974ff8f59c806ecf7f9a2b12f20a89c165 apps/api/test/message-sender.int-spec.ts
cd260f81a22c4a53bec5aaa530bcdabd95c73530 apps/api/test/migrate.int-spec.ts
97cd58ffe431bb34673cdf1e67d6ffb84406e63b apps/api/test/queue-schema.int-spec.ts
1cddae69a02f898d83d7810ef4ab397f696aed5b apps/api/test/schema.int-spec.ts
0cb5678c9bd4e254a91af44bb14f38461e62a556 apps/api/test/support/test-channel.ts
111c5335ba5892617578418dc3d6b76f48f21b74 apps/api/test/waha-events.int-spec.ts
72a4f3ae81562ad98c398e063eb7045ae86cb220 apps/api/test/whatsapp-contacts-sync.int-spec.ts
afaca8f8680540a61505876827be93ab4182da55 apps/api/test/whatsapp-contacts.int-spec.ts
4f015027640fb08875ff68d47dbb2c4959008f0a apps/api/test/worker-queue.int-spec.ts
44b1cbacd079c573e73087eb8792c3a245390447 docs/superpowers/plans/2026-10-09-stage-3/README.md
21ddc9627d0772fb3f878e6b4d7e396bcfc40d65 packages/contracts/src/index.ts
ea2f61f3cf665c51d847b771e6bac736e54af4d6 packages/contracts/src/settings.spec.ts
a1016a1747f369dd1575f3ccebcf3984074ca79e packages/contracts/src/settings.ts
EOF
```

Expected: пустой вывод. Иначе остановитесь и сообщите: изменения части 5 в названных файлах нужно перенести на их действующий текст вручную (они перечислены в «Files» каждой задачи).

- [ ] **Step 2: Написать падающие тесты**

Создайте `apps/api/test/channel-watch-tables.int-spec.ts`:

```ts
import { randomUUID } from 'node:crypto';
import { WHATSAPP_SESSION_STATES } from '@amin/contracts';
import { eq, inArray, sql } from 'drizzle-orm';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, inject, it } from 'vitest';
import { loadConfig } from '../src/config/config.js';
import { createDb, createPool, type Db } from '../src/db/client.js';
import { findPgError } from '../src/db/errors.js';
import {
  CHANNEL_SESSION_STATES,
  channelWatch,
  conversations,
  customers,
  messages,
} from '../src/db/schema.js';

async function violation(work: Promise<unknown>) {
  try {
    await work;
  } catch (error) {
    return findPgError(error)?.constraint;
  }
  throw new Error('the database accepted the statement');
}

/** The tables and columns of the watchdog (stage 3, part 5). */
describe('the watchdog in the database', () => {
  let pool: pg.Pool;
  let db: Db;
  const created: string[] = [];

  beforeAll(() => {
    pool = createPool(
      loadConfig({ DATABASE_URL: inject('databaseUrl') }),
      'amin-test',
      () => undefined,
    );
    db = createDb(pool);
  });

  afterEach(async () => {
    await db.delete(channelWatch).where(eq(channelWatch.channel, 'whatsapp'));
    if (created.length > 0) {
      await db.delete(conversations).where(inArray(conversations.customerId, created));
      await db.delete(customers).where(inArray(customers.id, created));
      created.length = 0;
    }
  });

  afterAll(async () => {
    await pool.end();
  });

  const conversation = async () => {
    const [customer] = await db.insert(customers).values({}).returning({ id: customers.id });
    created.push(customer!.id);
    const [row] = await db
      .insert(conversations)
      .values({ customerId: customer!.id, channel: 'whatsapp', mode: 'ai' })
      .returning({ id: conversations.id });
    return row!.id;
  };

  const watch = (values: Partial<typeof channelWatch.$inferInsert> = {}) =>
    db.insert(channelWatch).values({
      channel: 'whatsapp',
      session: 'WORKING',
      sessionSince: new Date(),
      checkedAt: new Date(),
      ...values,
    });

  it('knows the states of a session the contracts know', () => {
    expect([...CHANNEL_SESSION_STATES]).toEqual([...WHATSAPP_SESSION_STATES]);
  });

  it('keeps one row per channel, with a restriction and its end, and a restart with its reason', async () => {
    await watch({
      restriction: 'timelock',
      restrictedUntil: new Date('2026-10-11T08:00:00Z'),
      restartedAt: new Date('2026-10-10T08:00:00Z'),
      restartReason: 'send_failures',
    });

    expect(await violation(watch())).toBe('channel_watch_pkey');
    const [row] = await db.select().from(channelWatch).where(eq(channelWatch.channel, 'whatsapp'));
    expect(row).toMatchObject({ restriction: 'timelock', restartReason: 'send_failures' });
  });

  it.each([
    ['a state of the session nobody knows', { session: 'SLEEPING' }, 'channel_watch_session_check'],
    ['a restriction nobody knows', { restriction: 'banned' }, 'channel_watch_restriction_check'],
    [
      'an end without a restriction',
      { restrictedUntil: new Date() },
      'channel_watch_restricted_until_check',
    ],
    [
      'a restart without its reason',
      { restartedAt: new Date() },
      'channel_watch_restarted_at_check',
    ],
    [
      'a reason nobody knows',
      { restartedAt: new Date(), restartReason: 'boredom' },
      'channel_watch_restart_reason_check',
    ],
  ] as const)('refuses %s', async (_name, values, constraint) => {
    expect(await violation(watch(values as Partial<typeof channelWatch.$inferInsert>))).toBe(
      constraint,
    );
  });

  it('marks a conversation for a manager only with a known reason and its time', async () => {
    const id = await conversation();

    await db
      .update(conversations)
      .set({ attention: 'late_message', attentionAt: new Date(), modeChangedAt: new Date() })
      .where(eq(conversations.id, id));

    expect(
      await violation(
        db
          .update(conversations)
          .set({ attention: 'bored' as 'late_message' })
          .where(eq(conversations.id, id)),
      ),
    ).toBe('conversations_attention_check');
    expect(
      await violation(
        db.update(conversations).set({ attentionAt: null }).where(eq(conversations.id, id)),
      ),
    ).toBe('conversations_attention_at_check');
  });

  it('keeps a reaction of an emoji, not of a text', async () => {
    const id = await conversation();
    const message = (reaction: string) =>
      db.insert(messages).values({
        conversationId: id,
        channel: 'whatsapp',
        direction: 'out',
        author: 'manager',
        type: 'text',
        text: 'Добрый день',
        externalId: `test-watch-${randomUUID()}`,
        status: 'sent',
        occurredAt: new Date(),
        reaction,
      });

    await message('👍🏽');

    expect(await violation(message('x'.repeat(101)))).toBe('messages_reaction_check');
  });

  it('finds the held messages by an index of their own, empty at most times', async () => {
    const indexes = await db.execute<{ indexdef: string }>(
      sql`SELECT indexdef FROM pg_indexes WHERE indexname = 'messages_held_at_idx'`,
    );

    expect(indexes.rows).toEqual([
      {
        indexdef:
          'CREATE INDEX messages_held_at_idx ON public.messages USING btree (held_at) WHERE (held_at IS NOT NULL)',
      },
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
      'channel_watch_pkey',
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

    expect(result).toEqual({ applied: 17 });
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
    const seeded = await query<{ code: string }>(
      url,
      'SELECT code FROM suppliers ORDER BY env_index',
    );
    expect(seeded.map((row) => row.code)).toEqual(['kompas', 'crystalbay']);
    expect(await appliedRows(url)).toEqual([{ count: '17' }]);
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
    expect(await appliedRows(url)).toEqual([{ count: '17' }]);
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
    expect(results).toEqual([{ applied: 17 }, { applied: 0 }]);
    expect(await appliedRows(url)).toEqual([{ count: '17' }]);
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

Expected: FAIL. `Test Files  4 failed | 141 passed (145)` и `Tests  15 failed | 1998 passed (2013)`. В `channel-watch-tables.int-spec.ts` падают десять тестов — таблицы и столбцов ещё нет в схеме (`TypeError: Cannot read properties of undefined (reading 'Symbol(drizzle:Columns)')`, `TypeError: Cannot read properties of undefined (reading 'channel')`, `TypeError: CHANNEL_SESSION_STATES is not iterable`, `Error: the database accepted the statement`, `Failed query: update "conversations" set  where ...`); в `migrate.int-spec.ts` — три (`expected { applied: 16 } to deeply equal { applied: 17 }`, `expected [ { count: '16' } ] to deeply equal [ { count: '17' } ]`), в `schema.int-spec.ts` — список индексов (`expected [ …(60) ] to deeply equal [ …(62) ]`), в `database.int-spec.ts` — список таблиц (`expected [ 'attachments', …(22) ] to deeply equal [ 'attachments', …(23) ]`).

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
    // The list of the «Диалоги» section (part 6); `id` breaks ties of the paging. Part 6 orders by
    // `last_message_at desc, id desc` (NULLS FIRST, the backward scan of this index); a conversation
    // always has a message, so the column is never null in practice.
    index('conversations_last_message_at_idx').on(t.lastMessageAt, t.id),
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

Run: `pnpm --filter @amin/api db:generate --name channel_watch`

Expected: код выхода 0; в выводе `24 tables`, строки `channel_watch 10 columns 0 indexes 0 fks`, `messages 23 columns 5 indexes 2 fks`, `conversations 15 columns 2 indexes 2 fks` и `[✓] Your SQL migration file ➜ drizzle/0016_channel_watch.sql 🚀`.

Сравните `apps/api/drizzle/0016_channel_watch.sql` с текстом ниже (его выдал drizzle-kit 0.31.11 по этой схеме) — он должен совпасть до символа, кроме перевода строки в конце: drizzle-kit пишет файл без него (например, `diff <(cat apps/api/drizzle/0016_channel_watch.sql; echo) файл-с-текстом-ниже`). Отличие означает расхождение схемы: остановитесь и сообщите. Миграция только добавляет: таблицу, четыре колонки без значения по умолчанию (мгновенно; в новой таблице `restarts_in_row` имеет `DEFAULT 0`), частичный индекс по `held_at` (пустой: колонка новая) и три `CHECK` (проверяют строки при добавлении; `messages` до этапа 6 невелика).

```sql
CREATE TABLE "channel_watch" (
	"channel" text PRIMARY KEY NOT NULL,
	"session" text NOT NULL,
	"session_since" timestamp with time zone NOT NULL,
	"restriction" text,
	"restricted_until" timestamp with time zone,
	"restarted_at" timestamp with time zone,
	"restart_reason" text,
	"restarts_in_row" integer DEFAULT 0 NOT NULL,
	"reconciled_at" timestamp with time zone,
	"checked_at" timestamp with time zone NOT NULL,
	CONSTRAINT "channel_watch_channel_check" CHECK ("channel_watch"."channel" in ('whatsapp')),
	CONSTRAINT "channel_watch_session_check" CHECK ("channel_watch"."session" in ('none', 'unavailable', 'STOPPED', 'STARTING', 'SCAN_QR_CODE', 'PASSKEY_REQUIRED', 'PASSKEY_CONFIRMATION_REQUIRED', 'WORKING', 'FAILED')),
	CONSTRAINT "channel_watch_restriction_check" CHECK ("channel_watch"."restriction" in ('timelock', 'capping')),
	CONSTRAINT "channel_watch_restricted_until_check" CHECK ("channel_watch"."restricted_until" is null or "channel_watch"."restriction" is not null),
	CONSTRAINT "channel_watch_restart_reason_check" CHECK ("channel_watch"."restart_reason" in ('session', 'send_failures', 'silence')),
	CONSTRAINT "channel_watch_restarted_at_check" CHECK (("channel_watch"."restarted_at" is null) = ("channel_watch"."restart_reason" is null)),
	CONSTRAINT "channel_watch_restarts_in_row_check" CHECK ("channel_watch"."restarts_in_row" >= 0)
);
--> statement-breakpoint
ALTER TABLE "conversations" ADD COLUMN "mode_changed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "conversations" ADD COLUMN "attention" text;--> statement-breakpoint
ALTER TABLE "conversations" ADD COLUMN "attention_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "messages" ADD COLUMN "held_at" timestamp with time zone;--> statement-breakpoint
CREATE INDEX "messages_held_at_idx" ON "messages" USING btree ("held_at") WHERE "messages"."held_at" is not null;--> statement-breakpoint
ALTER TABLE "conversations" ADD CONSTRAINT "conversations_attention_check" CHECK ("conversations"."attention" in ('late_message'));--> statement-breakpoint
ALTER TABLE "conversations" ADD CONSTRAINT "conversations_attention_at_check" CHECK (("conversations"."attention" is null) = ("conversations"."attention_at" is null));--> statement-breakpoint
ALTER TABLE "messages" ADD CONSTRAINT "messages_reaction_check" CHECK (char_length("messages"."reaction") <= 100);
```

Run: `pnpm --filter @amin/api db:check && pnpm --filter @amin/api db:generate`

Expected: код выхода 0; `Everything's fine 🐶🔥`, затем `No schema changes, nothing to migrate 😴`.

- [ ] **Step 5: Убедиться, что тесты проходят**

Run: `pnpm test`

Expected: PASS. `Test Files  145 passed (145)` и `Tests  2013 passed (2013)`.

- [ ] **Step 6: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Test Files  145 passed (145)` и `Tests  2013 passed (2013)`.

- [ ] **Step 7: Коммит**

```bash
git add apps/api/src apps/api/drizzle apps/api/test
git commit -m "feat(watchdog): the channel_watch table; held messages, the attention and the mode time of a conversation; a reaction is an emoji" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Run: `git status --short`

Expected: пустой вывод.

### Task 2: Настройки «Сторож и сверка» и возраст сообщения без ответа AI

Группа настроек спецификации (раздел 4) и настройка группы «WhatsApp», которые читают задачи 4, 7 и 8.

**Files:**
- Modify: `packages/contracts/src/settings.ts` (весь файл: группа `watchdog`, `whatsapp.maxReplyAgeMinutes`, `watchdog.silenceMinutes`, `watchdog.reconcileMinutes`, `watchdog.sendFailuresBeforeRestart`), `apps/admin/src/i18n/ru.ts` (весь файл: `settings.groups.watchdog`, подписи и подсказки новых настроек)
- Test: `packages/contracts/src/settings.spec.ts` (весь файл)

**Interfaces:**
- Consumes (этап 2): `SETTINGS`, `integerSetting`, `SETTING_GROUPS`; тест админки `setting-text.spec.ts` проверяет подписи каждой настройки и группы.
- Produces: `whatsapp.maxReplyAgeMinutes` (1–1440 мин, 30), `watchdog.silenceMinutes` (0–1440 мин, 0), `watchdog.reconcileMinutes` (1–60 мин, 5), `watchdog.sendFailuresBeforeRestart` (1–20, 3); группа `watchdog` — «Сторож и сверка».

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

Expected: FAIL. `Test Files  1 failed | 144 passed (145)` и `Tests  3 failed | 2010 passed (2013)`. Все три падения — в `settings.spec.ts` пакета contracts: нет настроек `watchdog.reconcileMinutes`, `watchdog.sendFailuresBeforeRestart`, `watchdog.silenceMinutes` и `whatsapp.maxReplyAgeMinutes` (`expected { …(8) } to deeply equal { …(12) }` — в списке значений по умолчанию и в диапазонах ввода), нет группы `watchdog` (`expected [ 'search', 'business', 'whatsapp' ] to deeply equal [ 'search', 'business', …(2) ]`).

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

Expected: PASS. `Test Files  145 passed (145)` и `Tests  2021 passed (2021)`.

- [ ] **Step 5: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Test Files  145 passed (145)` и `Tests  2021 passed (2021)`.

- [ ] **Step 6: Коммит**

```bash
git add packages/contracts/src apps/admin/src
git commit -m "feat(settings): the «Сторож и сверка» group and the age of a message the AI does not answer" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Run: `git status --short`

Expected: пустой вывод.

### Task 3: Слой данных под сверку

Перенос части 1: старое сообщение с телефона не отнимает диалог у AI (`mode_changed_at`), повтор узнаётся без блокировок. Позднее сообщение клиента ждёт менеджера (`attention`). Перенос части 3: реакция, снятая в ту же секунду, не теряется.

**Files:**
- Modify: `apps/api/src/conversations/conversations-store.ts` (весь файл: `InboundMessage.late`, `#stored`, режим с телефона по `mode_changed_at`, пометка `late_message`), `apps/api/src/conversations/conversation-modes.ts` (весь файл: `modeChangedAtFor`, снятие пометки), `apps/api/src/channels/outgoing-messages.ts` (весь файл: исход `late`, время смены режима и снятие пометки при ответе менеджера), `apps/api/src/conversations/message-changes.ts` (весь файл: реакция `<=`)
- Test: `apps/api/test/conversation-attention.int-spec.ts`

**Interfaces:**
- Consumes (часть 1): `ConversationsStore`, `ConversationModes`, `MessageChanges`, `OutgoingMessages`, `cancelQueuedAiReplies`; (задача 1): `conversations.modeChangedAt`, `attention`, `attentionAt`.
- Produces: `InboundMessage.late?: boolean`; `modeChangedAtFor(mode): SQL`; `QueueOutcome` — `{ outcome: 'late' }`; `PhoneMessage` без `late`.

- [ ] **Step 1: Написать падающие тесты**

Создайте `apps/api/test/conversation-attention.int-spec.ts`:

```ts
import { randomUUID } from 'node:crypto';
import { eq, inArray, sql } from 'drizzle-orm';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, inject, it } from 'vitest';
import { OutgoingMessages } from '../src/channels/outgoing-messages.js';
import { loadConfig } from '../src/config/config.js';
import { ContactAllowList } from '../src/conversations/contact-allow-list.js';
import { ConversationModes } from '../src/conversations/conversation-modes.js';
import {
  ConversationsStore,
  type InboundMessage,
  type InboundOutcome,
} from '../src/conversations/conversations-store.js';
import { MessageChanges } from '../src/conversations/message-changes.js';
import { createDb, createPool, type Db } from '../src/db/client.js';
import { conversations, customers, managers, messages } from '../src/db/schema.js';
import { createBoss } from '../src/queue/pg-boss.js';
import { QueueService } from '../src/queue/queue.module.js';
import { SettingsService } from '../src/settings/settings.service.js';

/** A number of this file: tests of other files never list it. */
const numberOf = () => `9967${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`;
const idOf = () => `3EB0${randomUUID().replaceAll('-', '').slice(0, 16).toUpperCase()}`;

/**
 * What the reconcile of part 5 needs of the conversations layer: an old message from the phone does
 * not take a conversation back from the AI, a repeat is told without a lock, a late message of the
 * customer waits for a manager, and a reaction taken back in its own second is kept.
 */
describe('conversations under the reconcile (stage 3, part 5)', () => {
  let pool: pg.Pool;
  let db: Db;
  let queue: QueueService;
  let managerId: string;
  const created = new Set<string>();

  const allowList = (numbers: string[]) =>
    new ContactAllowList(
      new SettingsService(
        { load: () => Promise.resolve([{ key: 'whatsapp.allowedNumbers', value: numbers }]) },
        { warn: () => undefined },
      ),
    );
  const store = (phone: string) => new ConversationsStore(pool, allowList([phone]));
  const stored = (outcome: InboundOutcome) => {
    if (outcome.outcome === 'refused') throw new Error('the message was refused');
    created.add(outcome.customerId);
    return outcome;
  };
  const message = (phone: string, overrides: Partial<InboundMessage> = {}): InboundMessage => ({
    channel: 'whatsapp',
    identities: [{ kind: 'phone', externalId: phone }],
    externalId: idOf(),
    type: 'text',
    text: 'Есть туры на 7 ночей?',
    occurredAt: new Date('2026-10-10T08:00:00Z'),
    ...overrides,
  });
  const conversationOf = async (id: string) =>
    (await db.select().from(conversations).where(eq(conversations.id, id)))[0]!;
  const aiReply = (phone: string, conversationId: string) =>
    new OutgoingMessages(pool, allowList([phone]), queue).queueReply({
      conversationId,
      author: 'ai',
      text: 'Есть, на 7 и на 10 ночей',
    });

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
        email: `attention-${randomUUID()}@example.test`,
        name: 'Менеджер',
        passwordHash: 'scrypt$placeholder',
        role: 'manager',
      })
      .returning({ id: managers.id });
    managerId = manager!.id;
  });

  afterEach(async () => {
    if (created.size === 0) return;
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
  });

  afterAll(async () => {
    await db.delete(managers).where(eq(managers.id, managerId));
    await pool.end();
  });

  describe('a message from the phone', () => {
    it('leaves the AI its conversation when it is older than the return to the AI', async () => {
      const phone = numberOf();
      const { conversationId } = stored(await store(phone).recordInbound(message(phone)));
      const modes = new ConversationModes(pool);
      await modes.takeOver(conversationId, managerId);
      await modes.returnToAi(conversationId);
      const returnedAt = (await conversationOf(conversationId)).modeChangedAt!;
      const reply = await aiReply(phone, conversationId);

      const old = stored(
        await store(phone).recordFromPhone(
          message(phone, { occurredAt: new Date(returnedAt.getTime() - 60_000) }),
        ),
      );

      expect(old.outcome).toBe('created');
      expect(await conversationOf(conversationId)).toMatchObject({
        mode: 'ai',
        modeChangedAt: returnedAt,
      });
      const [queued] = await db
        .select({ status: messages.status })
        .from(messages)
        .where(eq(messages.id, reply.outcome === 'queued' ? reply.messageId : ''));
      expect(queued?.status).toBe('queued');
    });

    it('takes the conversation for the manager when it is newer, and cancels the AI replies', async () => {
      const phone = numberOf();
      const { conversationId } = stored(await store(phone).recordInbound(message(phone)));
      const reply = await aiReply(phone, conversationId);
      const at = new Date(Date.now() + 1_000);

      stored(await store(phone).recordFromPhone(message(phone, { occurredAt: at })));

      expect(await conversationOf(conversationId)).toMatchObject({
        mode: 'human',
        modeChangedAt: at,
      });
      const [cancelled] = await db
        .select({ status: messages.status })
        .from(messages)
        .where(eq(messages.id, reply.outcome === 'queued' ? reply.messageId : ''));
      expect(cancelled?.status).toBe('cancelled');
    });
  });

  it('records when a manager changed the mode, and not when an action changed nothing', async () => {
    const phone = numberOf();
    const { conversationId } = stored(await store(phone).recordInbound(message(phone)));
    const modes = new ConversationModes(pool);
    expect((await conversationOf(conversationId)).modeChangedAt).toBeNull();

    await modes.takeOver(conversationId, managerId);
    const taken = (await conversationOf(conversationId)).modeChangedAt;
    expect(taken).toBeInstanceOf(Date);
    await modes.markRead(conversationId);
    await modes.takeOver(conversationId, managerId);

    expect((await conversationOf(conversationId)).modeChangedAt).toEqual(taken);
  });

  it('tells a repeat without waiting for the lock of its conversation', async () => {
    const phone = numberOf();
    const first = message(phone);
    const { conversationId, messageId } = stored(await store(phone).recordInbound(first));
    const holder = await pool.connect();
    try {
      await holder.query('BEGIN');
      await holder.query('SELECT id FROM conversations WHERE id = $1 FOR UPDATE', [conversationId]);

      const repeat = await Promise.race([
        store(phone).recordInbound(first),
        new Promise<'blocked'>((resolve) => setTimeout(() => resolve('blocked'), 2_000)),
      ]);

      expect(repeat).toMatchObject({ outcome: 'duplicate', conversationId, messageId });
    } finally {
      await holder.query('ROLLBACK');
      holder.release();
    }
  });

  it('refuses a repeat of a contact the allow-list no longer has before telling it is one', async () => {
    const phone = numberOf();
    const first = message(phone);
    stored(await store(phone).recordInbound(first));

    expect(await new ConversationsStore(pool, allowList([])).recordInbound(first)).toEqual({
      outcome: 'refused',
    });
  });

  describe('a message that came too late for the AI', () => {
    it('marks a conversation the AI answers for a manager, and the AI answers it no more', async () => {
      const phone = numberOf();
      const { conversationId } = stored(
        await store(phone).recordInbound(message(phone, { late: true })),
      );

      const conversation = await conversationOf(conversationId);
      expect(conversation.attention).toBe('late_message');
      expect(conversation.attentionAt).toBeInstanceOf(Date);
      expect(await aiReply(phone, conversationId)).toEqual({ outcome: 'late' });
    });

    it('leaves a conversation a manager answers as it is', async () => {
      const phone = numberOf();
      const { conversationId } = stored(
        await store(phone).recordInbound(message(phone, { preexisting: true, late: true })),
      );

      expect(await conversationOf(conversationId)).toMatchObject({
        mode: 'human',
        attention: null,
      });
    });

    it('keeps the first time a conversation began to wait', async () => {
      const phone = numberOf();
      const { conversationId } = stored(
        await store(phone).recordInbound(message(phone, { late: true })),
      );
      const since = (await conversationOf(conversationId)).attentionAt;

      stored(await store(phone).recordInbound(message(phone, { late: true })));

      expect((await conversationOf(conversationId)).attentionAt).toEqual(since);
    });

    it.each(['takes it', 'gives it back to the AI', 'closes it'] as const)(
      'no longer waits once a manager %s',
      async (action) => {
        const phone = numberOf();
        const { conversationId } = stored(
          await store(phone).recordInbound(message(phone, { late: true })),
        );
        const modes = new ConversationModes(pool);

        if (action === 'takes it') await modes.takeOver(conversationId, managerId);
        else if (action === 'closes it') await modes.close(conversationId);
        else await modes.returnToAi(conversationId);

        expect(await conversationOf(conversationId)).toMatchObject({
          attention: null,
          attentionAt: null,
        });
      },
    );

    it('no longer waits once a manager answers from the panel, and stays as it is when only read', async () => {
      const phone = numberOf();
      const { conversationId } = stored(
        await store(phone).recordInbound(message(phone, { late: true })),
      );
      await new ConversationModes(pool).markRead(conversationId);
      expect((await conversationOf(conversationId)).attention).toBe('late_message');

      const answer = await new OutgoingMessages(pool, allowList([phone]), queue).queueReply({
        conversationId,
        author: 'manager',
        managerId,
        text: 'Добрый день! Сейчас подберу',
      });

      expect(answer.outcome).toBe('queued');
      expect(await conversationOf(conversationId)).toMatchObject({
        mode: 'human',
        attention: null,
      });
      expect((await conversationOf(conversationId)).modeChangedAt).toBeInstanceOf(Date);
    });
  });

  it('keeps a reaction taken back in the instant it was given', async () => {
    const phone = numberOf();
    const { messageId } = stored(await store(phone).recordInbound(message(phone)));
    const [row] = await db
      .select({ externalId: messages.externalId })
      .from(messages)
      .where(eq(messages.id, messageId));
    const ref = { channel: 'whatsapp' as const, externalId: row!.externalId! };
    const changes = new MessageChanges(db, pool, allowList([phone]));
    const at = new Date('2026-10-10T08:01:00Z');

    expect(await changes.recordReaction(ref, '👍', at)).toBe('updated');
    expect(await changes.recordReaction(ref, null, at)).toBe('updated');
    expect(await changes.recordReaction(ref, null, at)).toBe('unchanged');

    const [after] = await db
      .select({ reaction: messages.reaction })
      .from(messages)
      .where(eq(messages.id, messageId));
    expect(after?.reaction).toBeNull();
  });
});
```

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `pnpm test`

Expected: FAIL. `Test Files  1 failed | 145 passed (146)` и `Tests  7 failed | 2027 passed (2034)`. Все семь падений — в `conversation-attention.int-spec.ts`: `expected null to be 'late_message'` (два теста), `expected null to be an instance of Date`, `expected 'blocked' to match object { outcome: 'duplicate', …(2) }` (повтор ждёт блокировки диалога), `expected 'unchanged' to be 'updated'` (снятая реакция в тот же момент), `expected { …(15) } to match object { mode: 'human', …(1) }` и `Cannot read properties of null (reading 'getTime')` (время смены режима и сообщение с телефона).

- [ ] **Step 3: Написать реализацию**

Замените содержимое `apps/api/src/conversations/conversations-store.ts` целиком на:

```ts
import { Inject, Injectable } from '@nestjs/common';
import { and, eq, inArray, isNull, or, sql } from 'drizzle-orm';
import type pg from 'pg';
import { createDb, type Db, type Tx, withTransaction } from '../db/client.js';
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
  /**
   * The message came too late for the AI to answer it (older than `whatsapp.maxReplyAgeMinutes`
   * when it is stored: the reconcile found it after an outage). A conversation the AI answers is
   * marked for a manager (`attention`); the AI answers none of its messages until a manager acts.
   */
  late?: boolean;
}

/**
 * A message a manager wrote from the phone (WhatsApp: `fromMe` with `source: app`), as the channel
 * read it: it is already sent. The identities name the customer it was written to.
 */
export type PhoneMessage = Omit<InboundMessage, 'name' | 'preexisting' | 'late'>;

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
  readonly #db: Db;

  constructor(
    @Inject(DATABASE_POOL) private readonly pool: pg.Pool,
    private readonly allowList: ContactAllowList,
  ) {
    this.#db = createDb(pool);
  }

  /**
   * Stores a message a customer wrote: finds or creates the customer by any of the identities (and
   * adds the ones that are new), finds or creates the conversation with them in the channel — in
   * `ai` mode, or `human` for a preexisting contact — and adds the message with its files, once.
   * A new message opens a closed conversation, moves its times forward (never back: events come
   * in any order) and adds one to its unread count. A late message (`late`) marks a conversation
   * the AI answers for a manager.
   */
  async recordInbound(message: InboundMessage): Promise<InboundOutcome> {
    return this.#record(message, 'customer');
  }

  /**
   * Stores a message a manager wrote from the phone (spec, section 8): already sent, by a manager.
   * The manager answers from now on: the conversation goes to `human` — a conversation the phone
   * starts is a manager's from the outset — and the AI's replies not sent yet are cancelled (spec,
   * section 11). The customer's unread count and time stay as they are. A message older than the
   * conversation's last change of mode (`mode_changed_at`: a manager gave it back to the AI after
   * it; the reconcile brings old messages) is stored and changes neither the mode nor the replies.
   */
  async recordFromPhone(message: PhoneMessage): Promise<InboundOutcome> {
    return this.#record(message, 'phone');
  }

  async #record(message: InboundMessage, from: 'customer' | 'phone'): Promise<InboundOutcome> {
    if (message.identities.length === 0) throw new Error('a message needs an identity');
    if (!(await this.allowList.admits(message.channel, message.identities))) {
      return { outcome: 'refused' };
    }
    // A repeat — the channel's retry, the echo of our own message, the reconcile finding what the
    // webhook brought — is told without a lock: the transaction below locks the identities and the
    // conversation, which a repeat need not wait for. It stays the fallback for a race.
    const stored = await this.#stored(message);
    if (stored !== undefined) return stored;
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
          if ('late' in message && message.late === true) {
            await tx
              .update(conversations)
              .set({ attention: 'late_message', attentionAt: sql`now()` })
              .where(
                and(
                  eq(conversations.id, conversation),
                  eq(conversations.mode, 'ai'),
                  isNull(conversations.attention),
                ),
              );
          }
        } else {
          // The manager's decision of this moment, unless the mode changed after it.
          const handed = await tx
            .update(conversations)
            .set({
              status: 'open',
              mode: 'human',
              modeChangedAt: message.occurredAt,
              lastMessageAt: latest,
            })
            .where(
              and(
                eq(conversations.id, conversation),
                sql`(${conversations.modeChangedAt} is null or ${conversations.modeChangedAt} < ${message.occurredAt})`,
              ),
            )
            .returning({ id: conversations.id });
          if (handed.length > 0) {
            await cancelQueuedAiReplies(tx, conversation);
          } else {
            await tx
              .update(conversations)
              .set({ lastMessageAt: latest })
              .where(eq(conversations.id, conversation));
          }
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
   * The message as stored before, with its conversation and customer; undefined when it is new.
   * A repeat found here adds no identity and reports no other customer: the first event of the
   * message did.
   */
  async #stored(message: InboundMessage | PhoneMessage): Promise<InboundOutcome | undefined> {
    const [row] = await withoutCustomerData('find a message', () =>
      this.#db
        .select({
          messageId: messages.id,
          conversationId: messages.conversationId,
          customerId: conversations.customerId,
        })
        .from(messages)
        .innerJoin(conversations, eq(conversations.id, messages.conversationId))
        .where(
          and(eq(messages.channel, message.channel), eq(messages.externalId, message.externalId)),
        ),
    );
    return row === undefined ? undefined : { outcome: 'duplicate', ...row };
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

Замените содержимое `apps/api/src/conversations/conversation-modes.ts` целиком на:

```ts
import { Inject, Injectable } from '@nestjs/common';
import { and, eq, type SQL, sql } from 'drizzle-orm';
import type pg from 'pg';
import { type Tx, withTransaction } from '../db/client.js';
import { DATABASE_POOL } from '../db/database.module.js';
import { type ConversationMode, conversations, messages } from '../db/schema.js';
import { withoutCustomerData } from './data-error.js';

/** What an action did: `missing` — no such conversation. */
export type ModeOutcome = 'changed' | 'unchanged' | 'missing';

/**
 * `mode_changed_at` for an update that sets the mode to `mode`: now when it changes, as it was when
 * the mode stays.
 */
export function modeChangedAtFor(mode: ConversationMode): SQL {
  return sql`case when ${conversations.mode} is distinct from ${mode} then now() else ${conversations.modeChangedAt} end`;
}

/**
 * Cancels the AI's replies of a conversation that are not sent yet: a manager answers now (spec,
 * section 11, «Менеджер и AI отвечают одновременно»). Runs in the caller's transaction, after the
 * conversation's row is locked by its update. Returns how many were cancelled.
 *
 * Part 2: `message.send` sends only a message that is still `queued`, checked in the transaction
 * that claims it, so a reply cancelled here is never sent. Lock order: the conversation's row
 * first, then its messages; `message.send` (part 2) takes them in the same order.
 */
export async function cancelQueuedAiReplies(tx: Tx, conversationId: string): Promise<number> {
  const cancelled = await tx
    .update(messages)
    .set({ status: 'cancelled', heldAt: null })
    .where(
      and(
        eq(messages.conversationId, conversationId),
        eq(messages.author, 'ai'),
        eq(messages.status, 'queued'),
      ),
    )
    .returning({ id: messages.id });
  return cancelled.length;
}

/** The values of a conversation a manager's action sets. */
type ModeValues = Partial<
  Pick<
    typeof conversations.$inferInsert,
    'mode' | 'status' | 'assignedManagerId' | 'unreadCount' | 'attention' | 'attentionAt'
  >
>;

/** A manager acted on the conversation: it no longer waits for one (`attention`). */
const ACTED = { attention: null, attentionAt: null } as const;

/**
 * Who answers a conversation, and the manager's marks on it (spec, section 9: «взять», «вернуть
 * AI», закрыть): each change is one short transaction that locks the conversation's row with its
 * update, so two managers acting at once are applied one after the other, and repeating an action
 * changes nothing. A change of the mode records its time (`mode_changed_at`): a message from the
 * phone older than it does not take the conversation back (ConversationsStore). Taking the
 * conversation, giving it back to the AI and closing it are a manager's answer to its mark for a
 * manager (`attention`): the mark goes.
 */
@Injectable()
export class ConversationModes {
  constructor(@Inject(DATABASE_POOL) private readonly pool: pg.Pool) {}

  /**
   * A manager takes the conversation: it goes to `human`, assigned to them, and the AI's replies
   * not sent yet are cancelled. Taking a conversation another manager holds reassigns it.
   */
  async takeOver(
    conversationId: string,
    managerId: string,
  ): Promise<{ outcome: ModeOutcome; cancelled: number }> {
    return withoutCustomerData('change a conversation', () =>
      withTransaction(this.pool, async (tx) => {
        const outcome = await this.#change(tx, conversationId, {
          mode: 'human',
          assignedManagerId: managerId,
          ...ACTED,
        });
        if (outcome === 'missing') return { outcome, cancelled: 0 };
        return { outcome, cancelled: await cancelQueuedAiReplies(tx, conversationId) };
      }),
    );
  }

  /** The AI answers the conversation again; nobody is assigned. */
  async returnToAi(conversationId: string): Promise<ModeOutcome> {
    return withoutCustomerData('change a conversation', () =>
      withTransaction(this.pool, (tx) =>
        this.#change(tx, conversationId, { mode: 'ai', assignedManagerId: null, ...ACTED }),
      ),
    );
  }

  /** The conversation is done: closed and read. The customer's next message opens it again. */
  async close(conversationId: string): Promise<ModeOutcome> {
    return withoutCustomerData('change a conversation', () =>
      withTransaction(this.pool, (tx) =>
        this.#change(tx, conversationId, { status: 'closed', unreadCount: 0, ...ACTED }),
      ),
    );
  }

  /** A manager read the conversation. */
  async markRead(conversationId: string): Promise<ModeOutcome> {
    return withoutCustomerData('change a conversation', () =>
      withTransaction(this.pool, (tx) => this.#change(tx, conversationId, { unreadCount: 0 })),
    );
  }

  /**
   * Sets `values` on the conversation if any of them differs; `unchanged` when all are as given.
   * The update itself locks the row until the commit. A mode that changes records the time.
   */
  async #change(tx: Tx, conversationId: string, values: ModeValues): Promise<ModeOutcome> {
    const columns = Object.keys(values) as (keyof typeof values)[];
    const differs = sql.join(
      columns.map((column) => sql`${conversations[column]} is distinct from ${values[column]}`),
      sql` or `,
    );
    const updated = await tx
      .update(conversations)
      .set({
        ...values,
        ...(values.mode === undefined ? {} : { modeChangedAt: modeChangedAtFor(values.mode) }),
      })
      .where(and(eq(conversations.id, conversationId), sql`(${differs})`))
      .returning({ id: conversations.id });
    if (updated.length > 0) return 'changed';
    const [exists] = await tx
      .select({ id: conversations.id })
      .from(conversations)
      .where(eq(conversations.id, conversationId))
      .for('update');
    return exists === undefined ? 'missing' : 'unchanged';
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
        if (!(await this.allowList.admits(conversation.channel, identities))) {
          return { outcome: 'refused' };
        }
        if (reply.author === 'ai' && conversation.mode === 'human') return { outcome: 'not-ai' };
        if (reply.author === 'ai' && conversation.attention !== null) return { outcome: 'late' };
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

  /**
   * A manager answers: the conversation is theirs, the AI's replies not sent yet are cancelled, and
   * it no longer waits for a manager.
   */
  async #handToManager(tx: Tx, conversationId: string): Promise<void> {
    await tx
      .update(conversations)
      .set({
        mode: 'human',
        status: 'open',
        modeChangedAt: modeChangedAtFor('human'),
        attention: null,
        attentionAt: null,
      })
      .where(eq(conversations.id, conversationId));
    await cancelQueuedAiReplies(tx, conversationId);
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

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `pnpm test`

Expected: PASS. `Test Files  146 passed (146)` и `Tests  2034 passed (2034)`.

- [ ] **Step 5: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Test Files  146 passed (146)` и `Tests  2034 passed (2034)`.

- [ ] **Step 6: Коммит**

```bash
git add apps/api/src apps/api/test
git commit -m "feat(conversations): an old message from the phone keeps the mode; a repeat is told without a lock; a late message waits for a manager" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Run: `git status --short`

Expected: пустой вывод.

### Task 4: Изменение, обогнавшее своё сообщение, и позднее сообщение в конвейере

Перенос части 2: правка, удаление, статус или реакция сообщения, которого ещё нет, повторяются, пока событию меньше 2 минут. `webhook.process` отмечает позднее сообщение клиента (`whatsapp.maxReplyAgeMinutes`).

**Files:**
- Modify: `apps/api/src/channels/channel-event-processor.ts` (весь файл: `MISSING_RETRY_WINDOW_MS`, `ChannelEventNotReadyError`, `process(eventId, lastAttempt)`, `late`, `SettingsService` в конструкторе), `apps/api/src/worker/worker.module.ts` (весь файл: `isLastAttempt` для `webhook.process`)
- Test: `apps/api/test/channel-event-processor.int-spec.ts`, `apps/api/test/message-sender.int-spec.ts` (весь файл каждый; в обоих конструктор обработчика получает `SettingsService`)

**Interfaces:**
- Consumes (часть 2): `ChannelEventProcessor`, `isLastAttempt`; (задача 2): `whatsapp.maxReplyAgeMinutes`; (задача 3): `InboundMessage.late`.
- Produces: `ChannelEventProcessor.process(eventId: string, lastAttempt = false)`; `ChannelEventNotReadyError`; `MISSING_RETRY_WINDOW_MS` (2 мин); конструктор `ChannelEventProcessor(db, gateways, store, changes, queue, settings, logger)`.

- [ ] **Step 1: Написать падающие тесты**

Замените содержимое `apps/api/test/channel-event-processor.int-spec.ts` целиком на:

```ts
import { randomUUID } from 'node:crypto';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { and, eq, inArray, like, sql } from 'drizzle-orm';
import type { PinoLogger } from 'nestjs-pino';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { ContactAllowList } from '../src/conversations/contact-allow-list.js';
import {
  ChannelEventNotReadyError,
  ChannelEventProcessor,
  MISSING_RETRY_WINDOW_MS,
} from '../src/channels/channel-event-processor.js';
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
import { SettingsService } from '../src/settings/settings.service.js';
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
      app.get(SettingsService),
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

  it('changes nothing for an edit, a deletion or a receipt of a message not stored on its last attempt, and marks it read', async () => {
    const id = idOf();
    const events = [
      await storeEvent({ kind: 'edit', id, text: 'x', at: '2026-10-09T08:01:00Z' }),
      await storeEvent({ kind: 'revoke', id, at: '2026-10-09T08:01:00Z' }),
      await storeEvent({ kind: 'status', id, status: 'read' }),
    ];

    for (const eventId of events) await processor.process(eventId, true);

    for (const eventId of events) expect(await processedAt(eventId)).toBeInstanceOf(Date);
    expect(
      lines
        .filter((line) => events.includes(line.fields['eventId'] as string))
        .map((line) => line.fields['outcome']),
    ).toEqual(['missing', 'missing', 'missing']);
    expect(await messagesOf(id)).toEqual([]);
  });

  it('asks for a retry of a change that overtook its message while the event is young', async () => {
    const id = idOf();
    const edit = await storeEvent({
      kind: 'edit',
      id,
      text: 'Новый текст',
      at: new Date().toISOString(),
    });

    const failure = await processor.process(edit).catch((error: unknown) => error);

    expect(failure).toBeInstanceOf(ChannelEventNotReadyError);
    expect(failure).not.toBeInstanceOf(TerminalJobError);
    expect((failure as Error).message).toBe(
      `the message the channel event ${edit} changes is not stored yet`,
    );
    expect(await processedAt(edit)).toBeNull();
    await processor.process(
      await storeEvent(
        customerMessage(LISTED, { id, at: new Date(Date.now() - 1_000).toISOString() }),
      ),
    );
    await processor.process(edit);
    expect(await messagesOf(id)).toMatchObject([{ text: 'Новый текст' }]);
    expect(await processedAt(edit)).toBeInstanceOf(Date);
  });

  it('gives up on a change of a message that never came once its event is older than two minutes', async () => {
    const eventId = await storeEvent({
      kind: 'reaction',
      id: idOf(),
      emoji: '👍',
      at: '2026-10-09T08:05:00Z',
    });
    await db
      .update(channelEvents)
      .set({ receivedAt: new Date(Date.now() - MISSING_RETRY_WINDOW_MS - 1_000) })
      .where(eq(channelEvents.id, eventId));

    await processor.process(eventId);

    expect(await processedAt(eventId)).toBeInstanceOf(Date);
    expect(lines.at(-1)!.fields).toEqual({ eventId, update: 'reaction', outcome: 'missing' });
  });

  it('marks the conversation for a manager when the message is older than the AI answers', async () => {
    const late = idOf();
    await processor.process(
      await storeEvent(
        customerMessage(LISTED, { id: late, at: new Date(Date.now() - 31 * 60_000).toISOString() }),
      ),
    );
    const [message] = await messagesOf(late);
    const conversationOf = async (id: string) =>
      (await db.select().from(conversations).where(eq(conversations.id, id)))[0]!;

    expect(await conversationOf(message!.conversationId)).toMatchObject({
      attention: 'late_message',
    });

    const fresh = idOf();
    await processor.process(
      await storeEvent(customerMessage(SECOND, { id: fresh, at: new Date().toISOString() })),
    );
    const [other] = await messagesOf(fresh);
    expect(await conversationOf(other!.conversationId)).toMatchObject({ attention: null });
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
      app.get(SettingsService),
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
      app.get(SettingsService),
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
      new SettingsService({ load: () => Promise.resolve([]) }, { warn: () => undefined }),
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

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `pnpm test`

Expected: FAIL — новые тесты этой задачи падают (точный вывод не снимался). Допустимы падения только в файлах тестов, которые создаёт или меняет эта задача; причина — отсутствующий модуль, функция, колонка или маршрут, которые задача добавляет.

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
    let notYet = false;
    for (const update of updates) {
      const outcome = await this.#apply(event.id, update, gateway);
      this.logger.info({ eventId, update: update.kind, outcome }, 'channel event applied');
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
    jobHandler(webhookProcessQueue, (job) =>
      channels.events.process(job.data.eventId, isLastAttempt(job)),
    ),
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

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `pnpm test`

Expected: PASS. `Test Files  146 passed (146)` и `Tests  2037 passed (2037)`.

- [ ] **Step 5: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Test Files  146 passed (146)` и `Tests  2037 passed (2037)`.

- [ ] **Step 6: Коммит**

```bash
git add apps/api/src apps/api/test
git commit -m "feat(channels): a change that overtook its message is retried while young; a late message of the customer is not the AI's" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Run: `git status --short`

Expected: пустой вывод.

### Task 5: WAHA — ограничения, последние сообщения чата, 463/475, отвязка

Вызовы OpenAPI 2026.9.2, которые нужны сторожу и сверке; ответы 463 и 475 на отправку — ограничение, а не отказ навсегда; ожидание QR-кода — номер отвязан (перенос части 3); реакции одной секунды — по миллисекундам конверта.

**Files:**
- Modify: `apps/api/src/channels/whatsapp/waha-client.ts` (весь файл: `timelock`, `capping`, `recentMessages`, `WahaLimit`, `RECENT_MESSAGES_MAX`), `apps/api/src/channels/channel-gateway.ts` (весь файл: обновление `unpaired`, `ChannelGateway.unpaired`, `ChannelSendError.restriction`), `apps/api/src/channels/channel-event-processor.ts` (весь файл: `unpaired`), `apps/api/src/channels/whatsapp/waha-gateway.ts` (весь файл: 463/475, `unpaired`), `apps/api/src/channels/whatsapp/waha-events.ts` (весь файл: `WahaMessageSchema`, `SCAN_QR_CODE` → `unpaired`, `withinSecond`), `apps/api/src/channels/whatsapp/whatsapp-contacts.ts` (весь файл: `forgetBefore`)
- Test: `apps/api/src/channels/whatsapp/waha-client.spec.ts`, `apps/api/src/channels/whatsapp/waha-gateway.spec.ts`, `apps/api/test/support/test-channel.ts`, `apps/api/test/channel-event-processor.int-spec.ts`, `apps/api/test/waha-events.int-spec.ts`, `apps/api/test/whatsapp-contacts.int-spec.ts` (весь файл каждый)

**Interfaces:**
- Consumes (часть 3): `WahaClient`, `WahaGateway`, `WahaEventReader`, `WhatsAppContacts`; (задача 1): `ChannelRestriction`.
- Produces: `WahaClient.timelock(signal)`, `WahaClient.capping(signal)` → `WahaLimit { active, until }`; `WahaClient.recentMessages(chatId, since, limit, signal): Promise<unknown[]>`; `WahaMessageSchema`, `WahaMessage`; `ChannelUpdate` `{ kind: 'unpaired'; at }`; `ChannelGateway.unpaired?(at)`; `new ChannelSendError(reason, retryable, outcomeUnknown, restriction?)`; `WhatsAppContacts.forgetBefore(at)`.

- [ ] **Step 1: Написать падающие тесты**

Замените содержимое `apps/api/src/channels/whatsapp/waha-client.spec.ts` целиком на:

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
    const answers = [json([{ id: 'false_x', body: 'старое' }]), json([]), json({}, 404)];
    const { client, seen } = fakeWaha(() => answers.shift()!);
    const before = new Date('2026-10-10T08:00:00.000Z');

    expect(await client.hasMessageBefore(`${NUMBER}@c.us`, before, signal)).toBe(true);
    expect(await client.hasMessageBefore(`${NUMBER}@c.us`, before, signal)).toBe(false);
    // A chat WAHA does not know: no history.
    expect(await client.hasMessageBefore(`${NUMBER}@c.us`, before, signal)).toBe(false);
    const url = new URL(seen[0]!.url);
    expect(url.pathname).toBe(`/api/default/chats/${NUMBER}%40c.us/messages`);
    expect(Object.fromEntries(url.searchParams)).toEqual({
      limit: '1',
      downloadMedia: 'false',
      'filter.timestamp.lte': String(before.getTime() / 1000),
    });
  });

  it('reads the reachout timelock of the account and when it ends', async () => {
    const answers = [
      json({
        enforcementType: 'RESTRICT_ALL_COMPANIONS',
        isActive: true,
        timeEnforcementEnds: 1784477333,
      }),
      json({ enforcementType: 'DEFAULT', isActive: false, timeEnforcementEnds: null }),
    ];
    const { client, seen } = fakeWaha(() => answers.shift()!);

    expect(await client.timelock(signal)).toEqual({
      active: true,
      until: new Date(1784477333 * 1000),
    });
    expect(await client.timelock(signal)).toEqual({ active: false, until: null });
    expect(seen[0]!.url).toBe(`${BASE}/api/sessions/default/timelock`);
  });

  it('reads the quota of new chats: only CAPPED blocks them, whatever else WhatsApp says', async () => {
    const capping = (cappingStatus: string) =>
      json({
        cappingStatus,
        totalQuota: 1000,
        usedQuota: 1000,
        cycleStart: 1782874800,
        cycleEnd: 1785553199,
        mvStatus: null,
        oteStatus: null,
      });
    const answers = [capping('CAPPED'), capping('SECOND_WARNING'), capping('A_NEW_STATUS')];
    const { client, seen } = fakeWaha(() => answers.shift()!);

    expect(await client.capping(signal)).toEqual({
      active: true,
      until: new Date(1785553199 * 1000),
    });
    expect((await client.capping(signal)).active).toBe(false);
    expect((await client.capping(signal)).active).toBe(false);
    expect(seen[0]!.url).toBe(`${BASE}/api/sessions/default/capping`);
  });

  it('asks for the latest messages of a chat since a moment, oldest first and without files', async () => {
    const answers = [json([{ id: 'false_x' }, { id: 'false_y' }]), json({}, 404)];
    const { client, seen } = fakeWaha(() => answers.shift()!);
    const since = new Date('2026-10-10T08:00:00.500Z');

    expect(await client.recentMessages(`${NUMBER}@c.us`, since, 500, signal)).toEqual([
      { id: 'false_x' },
      { id: 'false_y' },
    ]);
    // A chat WAHA does not know has none.
    expect(await client.recentMessages(`${NUMBER}@c.us`, since, 50, signal)).toEqual([]);
    const url = new URL(seen[0]!.url);
    expect(url.pathname).toBe(`/api/default/chats/${NUMBER}%40c.us/messages`);
    expect(Object.fromEntries(url.searchParams)).toEqual({
      limit: '100',
      downloadMedia: 'false',
      sortBy: 'timestamp',
      sortOrder: 'asc',
      'filter.timestamp.gte': String(Math.floor(since.getTime() / 1000)),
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
import {
  ChannelEventNotReadyError,
  ChannelEventProcessor,
  MISSING_RETRY_WINDOW_MS,
} from '../src/channels/channel-event-processor.js';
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
import { SettingsService } from '../src/settings/settings.service.js';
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
      app.get(SettingsService),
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

  it('changes nothing for an edit, a deletion or a receipt of a message not stored on its last attempt, and marks it read', async () => {
    const id = idOf();
    const events = [
      await storeEvent({ kind: 'edit', id, text: 'x', at: '2026-10-09T08:01:00Z' }),
      await storeEvent({ kind: 'revoke', id, at: '2026-10-09T08:01:00Z' }),
      await storeEvent({ kind: 'status', id, status: 'read' }),
    ];

    for (const eventId of events) await processor.process(eventId, true);

    for (const eventId of events) expect(await processedAt(eventId)).toBeInstanceOf(Date);
    expect(
      lines
        .filter((line) => events.includes(line.fields['eventId'] as string))
        .map((line) => line.fields['outcome']),
    ).toEqual(['missing', 'missing', 'missing']);
    expect(await messagesOf(id)).toEqual([]);
  });

  it('asks for a retry of a change that overtook its message while the event is young', async () => {
    const id = idOf();
    const edit = await storeEvent({
      kind: 'edit',
      id,
      text: 'Новый текст',
      at: new Date().toISOString(),
    });

    const failure = await processor.process(edit).catch((error: unknown) => error);

    expect(failure).toBeInstanceOf(ChannelEventNotReadyError);
    expect(failure).not.toBeInstanceOf(TerminalJobError);
    expect((failure as Error).message).toBe(
      `the message the channel event ${edit} changes is not stored yet`,
    );
    expect(await processedAt(edit)).toBeNull();
    await processor.process(
      await storeEvent(
        customerMessage(LISTED, { id, at: new Date(Date.now() - 1_000).toISOString() }),
      ),
    );
    await processor.process(edit);
    expect(await messagesOf(id)).toMatchObject([{ text: 'Новый текст' }]);
    expect(await processedAt(edit)).toBeInstanceOf(Date);
  });

  it('gives up on a change of a message that never came once its event is older than two minutes', async () => {
    const eventId = await storeEvent({
      kind: 'reaction',
      id: idOf(),
      emoji: '👍',
      at: '2026-10-09T08:05:00Z',
    });
    await db
      .update(channelEvents)
      .set({ receivedAt: new Date(Date.now() - MISSING_RETRY_WINDOW_MS - 1_000) })
      .where(eq(channelEvents.id, eventId));

    await processor.process(eventId);

    expect(await processedAt(eventId)).toBeInstanceOf(Date);
    expect(lines.at(-1)!.fields).toEqual({ eventId, update: 'reaction', outcome: 'missing' });
  });

  it('marks the conversation for a manager when the message is older than the AI answers', async () => {
    const late = idOf();
    await processor.process(
      await storeEvent(
        customerMessage(LISTED, { id: late, at: new Date(Date.now() - 31 * 60_000).toISOString() }),
      ),
    );
    const [message] = await messagesOf(late);
    const conversationOf = async (id: string) =>
      (await db.select().from(conversations).where(eq(conversations.id, id)))[0]!;

    expect(await conversationOf(message!.conversationId)).toMatchObject({
      attention: 'late_message',
    });

    const fresh = idOf();
    await processor.process(
      await storeEvent(customerMessage(SECOND, { id: fresh, at: new Date().toISOString() })),
    );
    const [other] = await messagesOf(fresh);
    expect(await conversationOf(other!.conversationId)).toMatchObject({ attention: null });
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
      app.get(SettingsService),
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

  it('tells the gateway its session waits to be paired again', async () => {
    const eventId = await storeEvent({ kind: 'unpaired', at: '2026-10-10T09:00:00Z' });

    await processor.process(eventId);

    expect(channel.unpairings).toContainEqual(new Date('2026-10-10T09:00:00Z'));
    expect(lines.at(-1)!.fields).toEqual({ eventId, update: 'unpaired', outcome: 'noted' });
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
      app.get(SettingsService),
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

Замените содержимое `apps/api/test/waha-events.int-spec.ts` целиком на:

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

  it('orders two reactions of one second by the milliseconds of their events', async () => {
    const { number } = await listed();
    const chat = `${number}@c.us`;
    const reactedTo = `true_${chat}_${messageIdOf()}`;
    const timestamp = 1_791_619_500;

    const [given] = await reader.read(
      stored({
        ...messageReaction({ chat, emoji: '👍', reactedTo, timestamp }),
        timestamp: timestamp * 1000 + 120,
      }),
    );
    const [takenBack] = await reader.read(
      stored({
        ...messageReaction({ chat, emoji: '', reactedTo, timestamp }),
        timestamp: timestamp * 1000 + 870,
      }),
    );

    expect(given).toMatchObject({ reactedAt: new Date(timestamp * 1000 + 120) });
    expect(takenBack).toMatchObject({ emoji: null, reactedAt: new Date(timestamp * 1000 + 870) });
  });

  it('reads a working session as connected, and one waiting for a QR code as unpaired, at the time of the event', async () => {
    const at = Date.parse('2026-10-10T08:00:00Z');

    expect(await reader.read(stored(sessionStatus('WORKING', at)))).toEqual([
      { kind: 'connected', at: new Date(at) },
    ]);
    expect(await reader.read(stored(sessionStatus('SCAN_QR_CODE', at)))).toEqual([
      { kind: 'unpaired', at: new Date(at) },
    ]);
    for (const status of ['STARTING', 'FAILED', 'STOPPED']) {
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

Замените содержимое `apps/api/test/whatsapp-contacts.int-spec.ts` целиком на:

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

  it('forgets what was learnt before the session waited for a QR code, and keeps what came after', async () => {
    const [before, after] = [number(), number()];
    const unpairedAt = new Date('2026-10-10T09:00:00Z');
    await contacts.markConnected(new Date('2026-10-10T08:00:00Z'));
    await contacts.save({ number: before, lid: lidOf(), preexisting: true });
    await contacts.save({ number: after, lid: lidOf(), preexisting: false });
    // When each was learnt, around the moment the session waited for a QR code.
    const learnt = (phone: string, at: string) =>
      db
        .update(whatsappContacts)
        .set({ checkedAt: new Date(at) })
        .where(eq(whatsappContacts.number, phone));
    await learnt(before, '2026-10-10T08:30:00Z');
    await learnt(after, '2026-10-10T09:00:01Z');

    await contacts.forgetBefore(unpairedAt);

    expect(await contacts.connectedAt()).toBeUndefined();
    expect(await contacts.contactOf(before)).toBeUndefined();
    expect(await contacts.contactOf(after)).toMatchObject({ preexisting: false });

    // A pairing after the moment is kept.
    await contacts.markConnected(new Date('2026-10-10T09:00:05Z'));
    await contacts.forgetBefore(unpairedAt);
    expect(await contacts.connectedAt()).toEqual(new Date('2026-10-10T09:00:05Z'));
  });
});
```

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `pnpm test`

Expected: FAIL — новые тесты этой задачи падают (точный вывод не снимался). Допустимы падения только в файлах тестов, которые создаёт или меняет эта задача; причина — отсутствующий модуль, функция, колонка или маршрут, которые задача добавляет.

- [ ] **Step 3: Написать реализацию**

Замените содержимое `apps/api/src/channels/whatsapp/waha-client.ts` целиком на:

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
/** The most messages of one chat the reconcile asks for at once (WAHA's `limit`). */
export const RECENT_MESSAGES_MAX = 100;
/**
 * `ReachoutTimelockData`: whether WhatsApp keeps the account from writing to new contacts (the
 * cause of error 463), and until when (seconds). `enforcementType` is "informational only" and not
 * read.
 */
const TimelockSchema = z.looseObject({
  isActive: z.boolean(),
  timeEnforcementEnds: z.number().nonnegative().max(1e11).nullish(),
});
/**
 * `MessageCappingData`: how close the account is to its quota of new chats (`CAPPED` — new chats
 * are blocked, the cause of error 475) and when the cycle ends (seconds). WhatsApp "may introduce
 * new values" of the status: any string is read, only `CAPPED` blocks.
 */
const CappingSchema = z.looseObject({
  cappingStatus: z.string().max(100),
  cycleEnd: z.number().nonnegative().max(1e11).nullish(),
});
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

/** A limit of WhatsApp on new contacts as WAHA reports it: in force or not, and until when. */
export interface WahaLimit {
  active: boolean;
  /** When it ends; null when WhatsApp did not say. */
  until: Date | null;
}

const dateOfSeconds = (seconds: number | null | undefined): Date | null =>
  seconds === null || seconds === undefined ? null : new Date(seconds * 1000);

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

  /** The reachout timelock of the account (`GET /api/sessions/{session}/timelock`): error 463. */
  async timelock(signal: AbortSignal): Promise<WahaLimit> {
    const answer = await this.#json('read the reachout timelock', TimelockSchema, {
      path: ['api', 'sessions', WAHA_SESSION, 'timelock'],
      signal,
    });
    return { active: answer.isActive, until: dateOfSeconds(answer.timeEnforcementEnds) };
  }

  /** The quota of new chats of the account (`GET /api/sessions/{session}/capping`): error 475. */
  async capping(signal: AbortSignal): Promise<WahaLimit> {
    const answer = await this.#json('read the message capping', CappingSchema, {
      path: ['api', 'sessions', WAHA_SESSION, 'capping'],
      signal,
    });
    return { active: answer.cappingStatus === 'CAPPED', until: dateOfSeconds(answer.cycleEnd) };
  }

  /**
   * The messages of one chat written at `since` or later (seconds), oldest first, at most `limit`
   * (RECENT_MESSAGES_MAX) and without their files: what the reconcile compares with what is stored.
   * Each comes as WAHA gave it (`WAMessage`); the caller reads the fields it needs. A chat WAHA
   * does not know has none.
   */
  async recentMessages(
    chatId: string,
    since: Date,
    limit: number,
    signal: AbortSignal,
  ): Promise<unknown[]> {
    const answer = await this.#json('read the latest messages of a chat', MessageListSchema, {
      path: ['api', WAHA_SESSION, 'chats', chatId, 'messages'],
      query: {
        limit: String(Math.min(limit, RECENT_MESSAGES_MAX)),
        downloadMedia: 'false',
        sortBy: 'timestamp',
        sortOrder: 'asc',
        'filter.timestamp.gte': String(Math.floor(since.getTime() / 1000)),
      },
      signal,
      notFound: 'null',
    });
    return answer ?? [];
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
   * has a message at or before `before` (seconds; a chat WAHA does not know has none): the account talked to it before the platform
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
      notFound: 'null',
    });
    return (answer?.length ?? 0) > 0;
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
    let notYet = false;
    for (const update of updates) {
      const outcome = await this.#apply(event.id, update, gateway);
      this.logger.info({ eventId, update: update.kind, outcome }, 'channel event applied');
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

/**
 * WhatsApp's limits on new contacts as WAHA answers a send (spec, section 8; 07-channels-refresh):
 * 463 — the reachout timelock, 475 — the quota of new chats is used up.
 */
const RESTRICTION_OF_STATUS: Record<number, ChannelRestriction | undefined> = {
  463: 'timelock',
  475: 'capping',
};

/** The chat a reply goes to: the first listed number of the customer. */
function chatOf(message: OutgoingMessage): string {
  const [number] = message.numbers;
  if (number === undefined) throw new ChannelSendError('the message has no number to go to', false);
  return `${number}@c.us`;
}
```

Замените содержимое `apps/api/src/channels/whatsapp/waha-events.ts` целиком на:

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

/**
 * `WAMessage`. `body` is the text or the caption; empty for a file without one. The reconcile reads
 * the messages WAHA lists with it too (part 5).
 */
export const WahaMessageSchema = z.looseObject({
  id: MessageIdSchema,
  timestamp: SecondsSchema,
  from: ChatIdSchema,
  to: ChatIdSchema,
  fromMe: z.boolean(),
  body: z.string().max(65_536).nullish(),
  hasMedia: z.boolean(),
  media: MediaSchema,
});
const MessageSchema = WahaMessageSchema;
export type WahaMessage = z.infer<typeof WahaMessageSchema>;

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
 * The time of an event WhatsApp dates in `seconds`: that second, with the milliseconds of `ms` (the
 * envelope's time) when `ms` falls in it — two reactions of one second keep their order.
 */
function withinSecond(seconds: number, ms: number): Date {
  const start = seconds * 1000;
  return new Date(ms >= start && ms < start + 1000 ? ms : start);
}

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
 * - `message.reaction`: the customer's; ours from the phone is not kept. WhatsApp dates it in
 *   seconds; the milliseconds of the envelope within that second order two of one second.
 * - `session.status`: WORKING is `connected`; SCAN_QR_CODE — the number was unlinked — `unpaired`;
 *   the other statuses are the watchdog's (part 5).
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
            reactedAt: withinSecond(reaction.timestamp, envelope.timestamp),
          },
        ];
      }
      case 'session.status': {
        const { status } = this.#parse(event, SessionStatusSchema, payload);
        const at = new Date(envelope.timestamp);
        if (status === 'WORKING') return [{ kind: 'connected', at }];
        if (status === 'SCAN_QR_CODE') return [{ kind: 'unpaired', at }];
        return [];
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

Замените содержимое `apps/api/src/channels/whatsapp/whatsapp-contacts.ts` целиком на:

```ts
import { Injectable } from '@nestjs/common';
import { and, eq, isNotNull, lte, notInArray, sql } from 'drizzle-orm';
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

  /**
   * The session waited for a QR code at `at`: what was learnt before then goes (the moment of
   * connection, the LIDs), what a pairing after it recorded stays — the events of a session may be
   * read out of order.
   */
  async forgetBefore(at: Date): Promise<void> {
    await withoutCustomerData('forget the WhatsApp session', () =>
      this.db.transaction(async (tx) => {
        await tx.delete(whatsappContacts).where(lte(whatsappContacts.checkedAt, at));
        await tx
          .delete(whatsappSession)
          .where(and(eq(whatsappSession.name, WAHA_SESSION), lte(whatsappSession.connectedAt, at)));
      }),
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

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `pnpm test`

Expected: PASS. `Test Files  146 passed (146)` и `Tests  2046 passed (2046)`.

- [ ] **Step 5: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Test Files  146 passed (146)` и `Tests  2046 passed (2046)`.

- [ ] **Step 6: Коммит**

```bash
git add apps/api/src apps/api/test
git commit -m "feat(whatsapp): WhatsApp's limits on new contacts and the latest messages of a chat from WAHA; 463 and 475 are restrictions; an unlinked number is forgotten" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Run: `git status --short`

Expected: пустой вывод.

### Task 6: Удержание исходящих

`message.send` не отправляет и не проваливает сообщение, которое канал сейчас не примет: оно ждёт (`held_at`), пока сторож не вернёт его в очередь.

**Files:**
- Create: `apps/api/src/channels/channel-watch.ts` (`ChannelWatch`: `read`, `record`, `markReconciled`, `releaseHeld`, `heldCount`; `holdOf`, `restrictChannel`, `isRestricted`)
- Modify: `apps/api/src/channels/message-sender.ts` (весь файл: удержание в захвате, 463/475, `NOT_LISTED`)
- Test: `apps/api/test/message-hold.int-spec.ts`

**Interfaces:**
- Consumes (часть 3): `MessageSender`, захват и аренда; (задача 1): `channelWatch`, `messages.heldAt`; (задача 5): `ChannelSendError.restriction`.
- Produces: `ChannelWatch` (provider, worker — задача 7, web — нет); `holdOf(tx, channel, conversationId, now): Promise<'session' | 'restriction' | null>`; `restrictChannel(db, channel, restriction)`; `isRestricted(row, now)`; `WatchedState`; `NOT_LISTED`; строка журнала `message held` (`messageId`, `reason`).

- [ ] **Step 1: Написать падающие тесты**

Создайте `apps/api/test/message-hold.int-spec.ts`:

```ts
import { randomUUID } from 'node:crypto';
import { eq, inArray, sql } from 'drizzle-orm';
import type { PinoLogger } from 'nestjs-pino';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, inject, it } from 'vitest';
import { ChannelSendError } from '../src/channels/channel-gateway.js';
import { ChannelWatch } from '../src/channels/channel-watch.js';
import { MessageSender } from '../src/channels/message-sender.js';
import { OutgoingMessages } from '../src/channels/outgoing-messages.js';
import type { SendPace } from '../src/channels/send-pace.js';
import { loadConfig } from '../src/config/config.js';
import { ContactAllowList } from '../src/conversations/contact-allow-list.js';
import { ConversationsStore } from '../src/conversations/conversations-store.js';
import { createDb, createPool, type Db } from '../src/db/client.js';
import { channelWatch, conversations, customers, messages } from '../src/db/schema.js';
import { createBoss } from '../src/queue/pg-boss.js';
import { QueueService } from '../src/queue/queue.module.js';
import { SettingsService } from '../src/settings/settings.service.js';
import { TestChannel } from './support/test-channel.js';

/** A number of this file: tests of other files never list it. */
const numberOf = () => `9967${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`;
const UNLIMITED: SendPace = { perMinute: 1_000, perContactHour: 1_000, gapMs: 0, gapJitterMs: 0 };
const HOUR = 60 * 60_000;

/** message.send while the channel cannot take a message (stage 3, part 5). */
describe('holding messages for the channel', () => {
  let pool: pg.Pool;
  let db: Db;
  let queue: QueueService;
  let watch: ChannelWatch;
  let channel: TestChannel;
  const created = new Set<string>();
  const lines: { fields: Record<string, unknown>; message: string }[] = [];
  const logger = {
    info: (fields: Record<string, unknown>, message: string) => lines.push({ fields, message }),
    warn: (fields: Record<string, unknown>, message: string) => lines.push({ fields, message }),
  } as unknown as PinoLogger;

  const allowList = (numbers: string[]) =>
    new ContactAllowList(
      new SettingsService(
        { load: () => Promise.resolve([{ key: 'whatsapp.allowedNumbers', value: numbers }]) },
        { warn: () => undefined },
      ),
    );
  const sender = (phone: string) =>
    new MessageSender(db, pool, [channel], allowList([phone]), queue, UNLIMITED, logger);

  /** A conversation the customer started; `preexisting` — the account knew them before. */
  const conversationWith = async (phone: string, preexisting = false) => {
    const outcome = await new ConversationsStore(pool, allowList([phone])).recordInbound({
      channel: 'whatsapp',
      identities: [{ kind: 'phone', externalId: phone }],
      externalId: `3EB0${randomUUID().replaceAll('-', '').slice(0, 16).toUpperCase()}`,
      type: 'text',
      text: 'Здравствуйте',
      occurredAt: new Date(),
      ...(preexisting ? { preexisting } : {}),
    });
    if (outcome.outcome === 'refused') throw new Error('refused');
    created.add(outcome.customerId);
    // The AI answers it here, a preexisting contact's too (its conversation starts as a manager's).
    await db
      .update(conversations)
      .set({ mode: 'ai' })
      .where(eq(conversations.id, outcome.conversationId));
    return outcome.conversationId;
  };
  const reply = async (phone: string, conversationId: string) => {
    const outcome = await new OutgoingMessages(pool, allowList([phone]), queue).queueReply({
      conversationId,
      author: 'ai',
      text: 'Есть тур в Анталью',
    });
    if (outcome.outcome !== 'queued') throw new Error(outcome.outcome);
    return outcome.messageId;
  };
  const messageOf = async (id: string) =>
    (await db.select().from(messages).where(eq(messages.id, id)))[0]!;
  const jobsOf = async (messageId: string) =>
    (
      await db.execute<{ id: string }>(
        sql`SELECT id FROM pgboss.job WHERE name = 'message.send' AND state = 'created' AND data ->> 'messageId' = ${messageId}`,
      )
    ).rows.length;
  const watched = (values: Partial<typeof channelWatch.$inferInsert>) =>
    db
      .insert(channelWatch)
      .values({
        channel: 'whatsapp',
        session: 'WORKING',
        sessionSince: new Date(),
        checkedAt: new Date(),
        ...values,
      })
      .onConflictDoUpdate({
        target: channelWatch.channel,
        set: { session: 'WORKING', restriction: null, restrictedUntil: null, ...values },
      });

  beforeAll(() => {
    pool = createPool(
      loadConfig({ DATABASE_URL: inject('databaseUrl') }),
      'amin-test',
      () => undefined,
    );
    db = createDb(pool);
    queue = new QueueService(createBoss({ pool, role: 'web' }));
    watch = new ChannelWatch(db, queue);
  });

  beforeEach(() => {
    channel = new TestChannel();
    lines.length = 0;
  });

  afterEach(async () => {
    await db.delete(channelWatch).where(eq(channelWatch.channel, 'whatsapp'));
    if (created.size === 0) return;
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
  });

  afterAll(async () => {
    await pool.end();
  });

  it('holds a message while the session does not work, then sends it once given back', async () => {
    const phone = numberOf();
    const messageId = await reply(phone, await conversationWith(phone));
    await watched({ session: 'SCAN_QR_CODE' });

    await sender(phone).send(messageId, false);

    expect(channel.attempts).toEqual([]);
    const held = await messageOf(messageId);
    expect(held).toMatchObject({ status: 'queued', sendingUntil: null });
    expect(held.heldAt).toBeInstanceOf(Date);
    expect(lines.at(-1)).toEqual({
      message: 'message held',
      fields: { messageId, reason: 'session' },
    });

    await watched({ session: 'WORKING' });
    const before = await jobsOf(messageId);
    expect(await watch.releaseHeld('whatsapp', false)).toBeGreaterThanOrEqual(1);
    expect(await jobsOf(messageId)).toBe(before + 1);
    expect((await messageOf(messageId)).heldAt).toBeNull();
    await sender(phone).send(messageId, false);

    expect(channel.sent.map((sent) => sent.messageId)).toEqual([messageId]);
    expect((await messageOf(messageId)).status).toBe('sent');
  });

  it('holds a reply to a new contact while WhatsApp restricts the number, and not to a known one', async () => {
    const [fresh, known, old] = [numberOf(), numberOf(), numberOf()];
    const freshReply = await reply(fresh, await conversationWith(fresh));
    const knownConversation = await conversationWith(known);
    await sender(known).send(await reply(known, knownConversation), false);
    const knownReply = await reply(known, knownConversation);
    const oldReply = await reply(old, await conversationWith(old, true));
    await watched({ restriction: 'timelock', restrictedUntil: new Date(Date.now() + HOUR) });

    await sender(fresh).send(freshReply, false);
    await sender(known).send(knownReply, false);
    await sender(old).send(oldReply, false);

    expect((await messageOf(freshReply)).heldAt).toBeInstanceOf(Date);
    expect(channel.sent.map((sent) => sent.messageId)).toContain(knownReply);
    expect(channel.sent.map((sent) => sent.messageId)).toContain(oldReply);
    expect(channel.sent.map((sent) => sent.messageId)).not.toContain(freshReply);

    // Still restricted: the held reply to the new contact stays held.
    expect(await watch.releaseHeld('whatsapp', true)).toBe(0);
    expect((await messageOf(freshReply)).heldAt).toBeInstanceOf(Date);
  });

  it('holds nothing for a restriction that ended', async () => {
    const phone = numberOf();
    const messageId = await reply(phone, await conversationWith(phone));
    await watched({ restriction: 'capping', restrictedUntil: new Date(Date.now() - 1_000) });

    await sender(phone).send(messageId, false);

    expect((await messageOf(messageId)).status).toBe('sent');
  });

  it.each(['timelock', 'capping'] as const)(
    'holds a message the channel refused for a restriction (%s), and records it for the channel',
    async (restriction) => {
      const phone = numberOf();
      const messageId = await reply(phone, await conversationWith(phone));
      channel.failures.push(
        new ChannelSendError(
          'WhatsApp restricts messages to new contacts: HTTP 463',
          false,
          false,
          restriction,
        ),
      );

      await sender(phone).send(messageId, false);

      expect(channel.attempts).toHaveLength(1);
      const held = await messageOf(messageId);
      expect(held).toMatchObject({ status: 'queued', sendingUntil: null, error: null });
      expect(held.heldAt).toBeInstanceOf(Date);
      expect(await watch.read('whatsapp')).toMatchObject({
        session: 'WORKING',
        restriction,
        restrictedUntil: expect.any(Date) as Date,
      });
      expect(lines.at(-1)).toEqual({
        message: 'message held',
        fields: { messageId, reason: restriction },
      });
    },
  );

  it('keeps the known end of a restriction a send runs into again', async () => {
    const phone = numberOf();
    const messageId = await reply(phone, await conversationWith(phone));
    const until = new Date(Date.now() + 2 * HOUR);
    await watched({ restriction: 'timelock', restrictedUntil: until });
    // A contact the account knew before: the restriction holds nothing of theirs ahead of the send.
    await db
      .update(conversations)
      .set({ preexisting: true })
      .where(eq(conversations.id, (await messageOf(messageId)).conversationId));
    channel.failures.push(new ChannelSendError('restricted', false, false, 'timelock'));

    await sender(phone).send(messageId, false);

    expect(await watch.read('whatsapp')).toMatchObject({
      restriction: 'timelock',
      restrictedUntil: until,
    });
  });

  it('records a restriction a send ran into for an hour at least', async () => {
    const phone = numberOf();
    const messageId = await reply(phone, await conversationWith(phone));
    channel.failures.push(new ChannelSendError('restricted', false, false, 'capping'));
    const before = Date.now();

    await sender(phone).send(messageId, false);

    // A minute of margin: the clock of the database is not this process's.
    const row = await watch.read('whatsapp');
    expect(row?.restrictedUntil?.getTime()).toBeGreaterThanOrEqual(before + HOUR - 60_000);
  });

  it('counts the held messages of the channel', async () => {
    const phone = numberOf();
    const messageId = await reply(phone, await conversationWith(phone));
    await watched({ session: 'FAILED' });
    const before = await watch.heldCount('whatsapp');

    await sender(phone).send(messageId, false);

    expect(await watch.heldCount('whatsapp')).toBe(before + 1);
  });
});
```

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `pnpm test`

Expected: FAIL — новые тесты этой задачи падают (точный вывод не снимался). Допустимы падения только в файлах тестов, которые создаёт или меняет эта задача; причина — отсутствующий модуль, функция, колонка или маршрут, которые задача добавляет.

- [ ] **Step 3: Написать реализацию**

Создайте `apps/api/src/channels/channel-watch.ts`:

```ts
import { Injectable } from '@nestjs/common';
import { type AnyColumn, and, eq, inArray, isNotNull, type SQL, sql } from 'drizzle-orm';
import { withoutCustomerData } from '../conversations/data-error.js';
import type { Db, Tx } from '../db/client.js';
import { InjectDb } from '../db/database.module.js';
import {
  type Channel,
  type ChannelRestriction,
  type ChannelSessionState,
  type ChannelWatchRow,
  channelWatch,
  conversations,
  messages,
  type RestartReason,
} from '../db/schema.js';
import { QueueService } from '../queue/queue.module.js';
import { messageSendQueue } from '../queue/queues.js';

/** Why message.send holds a message instead of sending it. */
export type HoldReason = 'session' | 'restriction';

/** What the watchdog saw of a channel, to record. */
export interface WatchedState {
  session: ChannelSessionState;
  restriction: ChannelRestriction | null;
  restrictedUntil: Date | null;
  /** A restart the watchdog made now, and why. */
  restart?: RestartReason;
}

/**
 * A conversation with a new contact, in WhatsApp's sense: one the account had no chat with before
 * it was connected (`preexisting`), and that none of our messages reached yet. WhatsApp's limits of
 * errors 463 and 475 are on messages to such contacts (stage 3, part 5: checked on the live number
 * in part 4).
 */
function isNewContact(conversationId: AnyColumn | string): SQL {
  return sql`not exists (
    select 1 from ${conversations} c
    where c.id = ${conversationId} and (c.preexisting or exists (
      select 1 from ${messages} m
      where m.conversation_id = c.id and m.direction = 'out'
        and m.status in ('sent', 'delivered', 'read')
    ))
  )`;
}

/** Whether a restriction is in force at `now`: no end known, or an end still to come. */
export function isRestricted(
  row: Pick<ChannelWatchRow, 'restriction' | 'restrictedUntil'>,
  now: Date,
): boolean {
  return (
    row.restriction !== null &&
    (row.restrictedUntil === null || row.restrictedUntil.getTime() > now.getTime())
  );
}

/**
 * Whether message.send holds the message of a conversation now, and why: the channel's session
 * does not work (as the watchdog last saw it), or WhatsApp restricts messages to new contacts and
 * the conversation is with one. Null: it goes. A channel the watchdog never saw is taken as working.
 * Read in the claim's transaction; nothing is locked.
 */
export async function holdOf(
  tx: Tx,
  channel: Channel,
  conversationId: string,
  now: Date,
): Promise<HoldReason | null> {
  const [row] = await tx
    .select({
      session: channelWatch.session,
      restriction: channelWatch.restriction,
      restrictedUntil: channelWatch.restrictedUntil,
    })
    .from(channelWatch)
    .where(eq(channelWatch.channel, channel));
  if (row === undefined) return null;
  if (row.session !== 'WORKING') return 'session';
  if (!isRestricted(row, now)) return null;
  const { rows } = await tx.execute<{ fresh: boolean }>(
    sql`select ${isNewContact(conversationId)} as fresh`,
  );
  return rows[0]?.fresh === true ? 'restriction' : null;
}

/**
 * A send ran into a restriction of WhatsApp: it is in force for an hour at least
 * (RESTRICTION_AFTER_SEND), longer when the watchdog reads a later end. A restriction of the same
 * kind keeps the end already known when it is later.
 */
export async function restrictChannel(
  db: Db,
  channel: Channel,
  restriction: ChannelRestriction,
): Promise<void> {
  await withoutCustomerData('record a restriction of a channel', () =>
    db
      .insert(channelWatch)
      .values({
        channel,
        session: 'WORKING',
        sessionSince: sql`now()`,
        restriction,
        // WhatsApp refused a send: held for an hour at least, whatever /timelock and /capping say
        // meanwhile (they are informational) — a 463/475 is never retried blindly.
        restrictedUntil: sql`now() + interval '1 hour'`,
        checkedAt: sql`now()`,
      })
      .onConflictDoUpdate({
        target: channelWatch.channel,
        set: {
          restriction,
          restrictedUntil: sql`greatest(case when ${channelWatch.restriction} = ${restriction} then ${channelWatch.restrictedUntil} end, now() + interval '1 hour')`,
        },
      }),
  );
}

/**
 * What the watchdog knows of each channel (`channel_watch`, stage 3 part 5) and the messages held
 * for it. The watchdog records what it saw; message.send records a restriction a send ran into
 * (restrictChannel); the reconcile records how far it read; the alerts of the admin panel read it. Errors of the
 * database say nothing of the customers (withoutCustomerData).
 */
@Injectable()
export class ChannelWatch {
  constructor(
    @InjectDb() private readonly db: Db,
    private readonly queue: QueueService,
  ) {}

  /** What the watchdog last saw of the channel; undefined before its first run. */
  async read(channel: Channel): Promise<ChannelWatchRow | undefined> {
    const [row] = await withoutCustomerData('read the watch of a channel', () =>
      this.db.select().from(channelWatch).where(eq(channelWatch.channel, channel)),
    );
    return row;
  }

  /**
   * Records what the watchdog saw at `now`: the session (its time kept while it stays the same), a
   * restriction, a restart made now. Gives the row as written.
   */
  async record(channel: Channel, state: WatchedState, now: Date): Promise<ChannelWatchRow> {
    return withoutCustomerData('record the watch of a channel', () =>
      this.db.transaction(async (tx) => {
        const [before] = await tx
          .select()
          .from(channelWatch)
          .where(eq(channelWatch.channel, channel))
          .for('update');
        // A restriction recorded meanwhile (a send ran into 463/475 while WAHA was asked) whose end
        // is still ahead is not lifted by a reading that says none.
        const kept =
          state.restriction === null &&
          before !== undefined &&
          isRestricted(before, now) &&
          before.restrictedUntil !== null;
        const values = {
          session: state.session,
          sessionSince:
            before !== undefined && before.session === state.session ? before.sessionSince : now,
          restriction: kept ? before.restriction : state.restriction,
          restrictedUntil: kept
            ? before.restrictedUntil
            : state.restriction === null
              ? null
              : state.restrictedUntil,
          restartedAt: state.restart === undefined ? (before?.restartedAt ?? null) : now,
          restartReason:
            state.restart === undefined ? (before?.restartReason ?? null) : state.restart,
          restartsInRow:
            state.session === 'WORKING'
              ? 0
              : (before?.restartsInRow ?? 0) + (state.restart === undefined ? 0 : 1),
          checkedAt: now,
        };
        await tx
          .insert(channelWatch)
          .values({ channel, ...values })
          .onConflictDoUpdate({ target: channelWatch.channel, set: values });
        return { channel, ...values, reconciledAt: before?.reconciledAt ?? null };
      }),
    );
  }

  /** The reconcile read everything up to `at`. */
  async markReconciled(channel: Channel, at: Date): Promise<void> {
    await withoutCustomerData('record the reconcile of a channel', () =>
      this.db
        .update(channelWatch)
        .set({ reconciledAt: at })
        .where(eq(channelWatch.channel, channel)),
    );
  }

  /**
   * Gives the held messages of the channel back to message.send (spec, section 11: the queue is
   * sent once the session works again): a job each, in the transaction that clears their mark.
   * `exceptNewContacts`: WhatsApp still restricts messages to new contacts — theirs stay held.
   * Returns how many were given back.
   */
  async releaseHeld(channel: Channel, exceptNewContacts: boolean): Promise<number> {
    return withoutCustomerData('release the held messages', () =>
      this.db.transaction(async (tx) => {
        const released = await tx
          .update(messages)
          .set({ heldAt: null })
          .where(
            and(
              isNotNull(messages.heldAt),
              eq(messages.channel, channel),
              eq(messages.status, 'queued'),
              exceptNewContacts ? sql`not ${isNewContact(messages.conversationId)}` : undefined,
            ),
          )
          .returning({ id: messages.id });
        // In the order they were written: the update gives its rows in no order.
        const ordered = await tx
          .select({ id: messages.id })
          .from(messages)
          .where(
            inArray(
              messages.id,
              released.map((m) => m.id),
            ),
          )
          .orderBy(messages.occurredAt, messages.id);
        for (const message of ordered) {
          await this.queue.enqueue(messageSendQueue, { messageId: message.id }, { tx });
        }
        return released.length;
      }),
    );
  }

  /** How many messages of the channel are held now. */
  async heldCount(channel: Channel): Promise<number> {
    const [row] = await withoutCustomerData('count the held messages', () =>
      this.db
        .select({ count: sql<number>`count(*)::int` })
        .from(messages)
        .where(
          and(
            isNotNull(messages.heldAt),
            eq(messages.channel, channel),
            eq(messages.status, 'queued'),
          ),
        ),
    );
    return row?.count ?? 0;
  }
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
import { type HoldReason, holdOf, restrictChannel } from './channel-watch.js';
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

/** Why a message to a contact taken off the allow-list is not sent (stored, shown). */
export const NOT_LISTED = 'the contact is not on the allow-list';

/** The pace message.send keeps (SEND_PACE; settings of the «WhatsApp» group in part 6). */
export const PACE_OF_SENDING = Symbol('PACE_OF_SENDING');

/** What the claim decided: type, send, wait, hold for the channel, or nothing (the reason is logged). */
type Claim =
  | { type: OutgoingMessage }
  | { send: OutgoingMessage; typeFirst: boolean }
  | { skip: 'not-queued' | 'cancelled' | 'refused' | 'missing' | 'unknown-outcome' }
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
        .set({ status: 'cancelled', sendingUntil: null, heldAt: null })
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

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `pnpm test`

Expected: PASS. `Test Files  147 passed (147)` и `Tests  2054 passed (2054)`.

- [ ] **Step 5: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Test Files  147 passed (147)` и `Tests  2054 passed (2054)`.

- [ ] **Step 6: Коммит**

```bash
git add apps/api/src apps/api/test
git commit -m "feat(channels): message.send holds a message while the session is down or WhatsApp restricts new contacts; the watch of a channel gives held messages back" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Run: `git status --short`

Expected: пустой вывод.

### Task 7: Сторож `channel.watchdog`

Раз в минуту: состояние сессии и ограничения WhatsApp, перезапуск по правилам, забытый отвязанный номер, возврат удержанных сообщений и постановка сверки.

**Files:**
- Create: `apps/api/src/channels/whatsapp/whatsapp-watchdog.ts` (`WhatsAppWatchdog`, `WATCHDOG_TIMEOUT_MS`, `RESTART_INTERVAL_MS`, `STARTING_TOO_LONG_MS`, `SEND_FAILURES_WINDOW_MS`, `RESTARTS_MAX`)
- Modify: `apps/api/src/queue/queues.ts` (весь файл: `CHANNEL_JOB_KEY`, `channel.watchdog`, `channel.reconcile`, `ScheduleDefinition.key`), `apps/api/src/worker/job-runner.ts` (весь файл: `singletonKey` расписания), `apps/api/src/channels/channels-worker.module.ts` (весь файл: `ChannelWatch`, `WhatsAppWatchdog`), `apps/api/src/worker/worker.module.ts` (весь файл: обработчик `channel.watchdog`)
- Test: `apps/api/test/whatsapp-watchdog.int-spec.ts`; `apps/api/src/queue/queues.spec.ts`, `apps/api/test/worker-queue.int-spec.ts` (весь файл каждый)

**Interfaces:**
- Consumes (задачи 1, 2, 5, 6): `ChannelWatch`, `WahaClient.session`, `timelock`, `capping`, `sessionAction('restart')`, `WhatsAppContacts.connectedAt`, `forgetBefore`, настройки `watchdog.*`, `whatsapp.allowedNumbers`, `NOT_LISTED`.
- Produces: `WhatsAppWatchdog.run(now?)`; очереди `channelWatchdogQueue` (`exclusive`, `retryLimit: 0`, 60 с), `channelReconcileQueue` (`exclusive`, повторы по умолчанию, 60 с; обработчик — задача 8); `CHANNEL_JOB_KEY = 'whatsapp'`; расписание `channel.watchdog` `* * * * *` с ключом; строки журнала `whatsapp session changed` (`from`, `to`), `whatsapp restriction changed`, `whatsapp session restarted` / `… not restarted: WAHA refused` (`session`, `reason`), `whatsapp number unlinked: …`, `held messages given back` (`released`).

- [ ] **Step 1: Написать падающие тесты**

Создайте `apps/api/test/whatsapp-watchdog.int-spec.ts`:

```ts
import { randomUUID } from 'node:crypto';
import { eq, inArray, sql } from 'drizzle-orm';
import type { PinoLogger } from 'nestjs-pino';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, inject, it } from 'vitest';
import { ChannelWatch, restrictChannel } from '../src/channels/channel-watch.js';
import { NOT_LISTED } from '../src/channels/message-sender.js';
import type { WahaClient, WahaLimit } from '../src/channels/whatsapp/waha-client.js';
import { WhatsAppContacts } from '../src/channels/whatsapp/whatsapp-contacts.js';
import {
  RESTART_INTERVAL_MS,
  RESTARTS_MAX,
  STARTING_TOO_LONG_MS,
  WhatsAppWatchdog,
} from '../src/channels/whatsapp/whatsapp-watchdog.js';
import { loadConfig } from '../src/config/config.js';
import { createDb, createPool, type Db } from '../src/db/client.js';
import {
  type ChannelSessionState,
  channelWatch,
  conversations,
  customers,
  messages,
  whatsappContacts,
  whatsappSession,
} from '../src/db/schema.js';
import { createBoss } from '../src/queue/pg-boss.js';
import { QueueService } from '../src/queue/queue.module.js';
import { SettingsService } from '../src/settings/settings.service.js';

const MINUTE = 60_000;
const NONE: WahaLimit = { active: false, until: null };

/** WAHA as the watchdog sees it: a session's state, its limits, what it was asked. */
function fakeWaha(options: {
  status?: ChannelSessionState | 'down';
  timelock?: WahaLimit | 'down';
  capping?: WahaLimit;
  restart?: 'refuse';
}) {
  const asked: string[] = [];
  const client = {
    session: () => {
      asked.push('session');
      const status = options.status ?? 'WORKING';
      if (status === 'down') return Promise.reject(new Error('fetch failed http://waha:3000'));
      return Promise.resolve(status === 'none' ? null : { status });
    },
    timelock: () => {
      asked.push('timelock');
      const limit = options.timelock ?? NONE;
      return limit === 'down' ? Promise.reject(new Error('boom')) : Promise.resolve(limit);
    },
    capping: () => {
      asked.push('capping');
      return Promise.resolve(options.capping ?? NONE);
    },
    sessionAction: (action: string) => {
      asked.push(action);
      return options.restart === 'refuse'
        ? Promise.reject(new Error('HTTP 422'))
        : Promise.resolve();
    },
  };
  return { client: client as unknown as WahaClient, asked };
}

describe('the watchdog of WhatsApp (channel.watchdog)', () => {
  let pool: pg.Pool;
  let db: Db;
  let queue: QueueService;
  let watch: ChannelWatch;
  let contacts: WhatsAppContacts;
  let stored: { key: string; value: unknown }[] = [];
  const created = new Set<string>();
  const lines: { fields: Record<string, unknown>; message: string }[] = [];
  const logger = {
    info: (fields: Record<string, unknown>, message: string) => lines.push({ fields, message }),
    warn: (fields: Record<string, unknown>, message: string) => lines.push({ fields, message }),
  } as unknown as PinoLogger;

  const watchdog = (client: WahaClient | null) =>
    new WhatsAppWatchdog(
      client,
      db,
      watch,
      contacts,
      new SettingsService({ load: () => Promise.resolve(stored) }, { warn: () => undefined }),
      queue,
      logger,
    );
  const watched = () => watch.read('whatsapp');
  const reconcileJobs = async () =>
    (
      await db.execute<{ id: string }>(
        sql`SELECT id FROM pgboss.job WHERE name = 'channel.reconcile' AND state = 'created'`,
      )
    ).rows.length;
  /** An outgoing message of a conversation of its own, in `status`, `at` minutes ago. */
  const outgoing = async (
    status: 'sent' | 'failed' | 'queued',
    minutesAgo: number,
    values: Partial<typeof messages.$inferInsert> = {},
  ) => {
    const [customer] = await db.insert(customers).values({}).returning({ id: customers.id });
    created.add(customer!.id);
    const [conversation] = await db
      .insert(conversations)
      .values({ customerId: customer!.id, channel: 'whatsapp', mode: 'ai' })
      .returning({ id: conversations.id });
    const [row] = await db
      .insert(messages)
      .values({
        conversationId: conversation!.id,
        channel: 'whatsapp',
        direction: 'out',
        author: 'ai',
        type: 'text',
        text: 'Ответ',
        status,
        externalId: `3EB0${randomUUID().replaceAll('-', '').slice(0, 16).toUpperCase()}`,
        occurredAt: new Date(Date.now() - minutesAgo * MINUTE),
        ...(status === 'failed' ? { error: 'WAHA did not answer' } : {}),
        ...values,
      })
      .returning({ id: messages.id });
    return row!.id;
  };

  beforeAll(async () => {
    pool = createPool(
      loadConfig({ DATABASE_URL: inject('databaseUrl') }),
      'amin-test',
      () => undefined,
    );
    db = createDb(pool);
    queue = new QueueService(createBoss({ pool, role: 'web' }));
    watch = new ChannelWatch(db, queue);
    contacts = new WhatsAppContacts(db);
    // What a worker of another file recorded (its watchdog runs every minute), and the jobs it
    // asked for, are not this file's.
    await db.delete(channelWatch).where(eq(channelWatch.channel, 'whatsapp'));
    await db.execute(sql`DELETE FROM pgboss.job WHERE name = 'channel.reconcile'`);
  });

  afterEach(async () => {
    await db.delete(channelWatch).where(eq(channelWatch.channel, 'whatsapp'));
    await db.delete(whatsappSession).where(eq(whatsappSession.name, 'default'));
    await db.execute(
      sql`DELETE FROM pgboss.job WHERE name IN ('channel.reconcile', 'message.send')`,
    );
    if (created.size > 0) {
      await db.delete(conversations).where(inArray(conversations.customerId, [...created]));
      await db.delete(customers).where(inArray(customers.id, [...created]));
      created.clear();
    }
    stored = [];
    lines.length = 0;
  });

  afterAll(async () => {
    await pool.end();
  });

  it('watches nothing while WAHA is not configured', async () => {
    await watchdog(null).run();

    expect(await watched()).toBeUndefined();
  });

  it('records the state of the session, and keeps its time while it stays', async () => {
    const first = new Date(Date.now() - MINUTE);
    await watchdog(fakeWaha({ status: 'SCAN_QR_CODE' }).client).run(first);
    await watchdog(fakeWaha({ status: 'SCAN_QR_CODE' }).client).run();

    expect(await watched()).toMatchObject({
      session: 'SCAN_QR_CODE',
      sessionSince: first,
      restriction: null,
      restartedAt: null,
    });
    expect(lines.filter((line) => line.message === 'whatsapp session changed')).toEqual([
      { message: 'whatsapp session changed', fields: { from: null, to: 'SCAN_QR_CODE' } },
    ]);
  });

  it('takes WAHA that does not answer for a state, not a failure, and restarts nothing', async () => {
    await contacts.markConnected(new Date(Date.now() - 60 * MINUTE));
    const waha = fakeWaha({ status: 'down' });

    await watchdog(waha.client).run();

    expect(await watched()).toMatchObject({ session: 'unavailable' });
    expect(waha.asked).toEqual(['session']);
    expect(JSON.stringify(lines)).not.toContain('waha:3000');
  });

  describe("WhatsApp's limits on new contacts", () => {
    it('records a reachout timelock with its end, and the quota of new chats used up', async () => {
      const until = new Date(Date.now() + 60 * MINUTE);
      await watchdog(fakeWaha({ timelock: { active: true, until } }).client).run();
      expect(await watched()).toMatchObject({ restriction: 'timelock', restrictedUntil: until });

      await watchdog(fakeWaha({ capping: { active: true, until: null } }).client).run();
      expect(await watched()).toMatchObject({ restriction: 'capping', restrictedUntil: null });
      expect(lines.filter((line) => line.message === 'whatsapp restriction changed')).toHaveLength(
        2,
      );
    });

    it('lifts a restriction WhatsApp no longer has, or whose end passed', async () => {
      await watchdog(
        fakeWaha({ timelock: { active: true, until: new Date(Date.now() + MINUTE) } }).client,
      ).run();

      await watchdog(fakeWaha({ status: 'STARTING' }).client).run(
        new Date(Date.now() + 2 * MINUTE),
      );
      expect(await watched()).toMatchObject({ restriction: null, restrictedUntil: null });
    });

    it('keeps what it knew when WAHA cannot say', async () => {
      const until = new Date(Date.now() + 60 * MINUTE);
      await watchdog(fakeWaha({ timelock: { active: true, until } }).client).run();

      await watchdog(fakeWaha({ timelock: 'down' }).client).run();

      expect(await watched()).toMatchObject({ restriction: 'timelock', restrictedUntil: until });
    });
  });

  describe('restarts', () => {
    it.each(['FAILED', 'STOPPED'] as const)('a linked session %s', async (status) => {
      await contacts.markConnected(new Date(Date.now() - 60 * MINUTE));
      const waha = fakeWaha({ status });

      await watchdog(waha.client).run();

      expect(waha.asked).toContain('restart');
      expect(await watched()).toMatchObject({ session: status, restartReason: 'session' });
      expect(lines).toContainEqual({
        message: 'whatsapp session restarted',
        fields: { session: status, reason: 'session' },
      });
    });

    it('a session starting too long, not one that has just begun', async () => {
      await contacts.markConnected(new Date(Date.now() - 60 * MINUTE));
      const start = new Date(Date.now() - STARTING_TOO_LONG_MS - MINUTE);
      const early = fakeWaha({ status: 'STARTING' });
      await watchdog(early.client).run(start);
      expect(early.asked).not.toContain('restart');

      const late = fakeWaha({ status: 'STARTING' });
      await watchdog(late.client).run();

      expect(late.asked).toContain('restart');
    });

    it('not a session that never worked with a number, nor one waiting for a QR code', async () => {
      const failed = fakeWaha({ status: 'FAILED' });
      await watchdog(failed.client).run();
      await contacts.markConnected(new Date(Date.now() - 60 * MINUTE));
      const unpaired = fakeWaha({ status: 'SCAN_QR_CODE' });
      await watchdog(unpaired.client).run();

      expect([...failed.asked, ...unpaired.asked]).not.toContain('restart');
    });

    it('not twice within its interval', async () => {
      await contacts.markConnected(new Date(Date.now() - 60 * MINUTE));
      await watchdog(fakeWaha({ status: 'FAILED' }).client).run(
        new Date(Date.now() - RESTART_INTERVAL_MS + MINUTE),
      );
      const again = fakeWaha({ status: 'FAILED' });

      await watchdog(again.client).run();

      expect(again.asked).not.toContain('restart');
    });

    it('never while WhatsApp restricts the number', async () => {
      await contacts.markConnected(new Date(Date.now() - 60 * MINUTE));
      await watchdog(
        fakeWaha({ timelock: { active: true, until: new Date(Date.now() + 60 * MINUTE) } }).client,
      ).run();
      for (let i = 0; i < 3; i += 1) await outgoing('failed', 1);
      const waha = fakeWaha({ status: 'FAILED' });

      await watchdog(waha.client).run();

      expect(waha.asked).not.toContain('restart');
    });

    it('a session whose sends failed in a row since the last one taken, counting no refusal of the list', async () => {
      await contacts.markConnected(new Date(Date.now() - 60 * MINUTE));
      await outgoing('failed', 20);
      await outgoing('sent', 10);
      await outgoing('failed', 3);
      await outgoing('failed', 2, { error: NOT_LISTED });
      await outgoing('failed', 1);
      const two = fakeWaha({});
      await watchdog(two.client).run();
      expect(two.asked).not.toContain('restart');

      await outgoing('failed', 0);
      const three = fakeWaha({});
      await watchdog(three.client).run();

      expect(three.asked).toContain('restart');
      expect(await watched()).toMatchObject({ session: 'WORKING', restartReason: 'send_failures' });
    });

    it('counts no message WhatsApp did not deliver among the failures', async () => {
      await contacts.markConnected(new Date(Date.now() - 60 * MINUTE));
      for (let i = 0; i < 3; i += 1) {
        await outgoing('failed', 1, { error: 'WhatsApp did not deliver the message' });
      }
      const waha = fakeWaha({});

      await watchdog(waha.client).run();

      expect(waha.asked).not.toContain('restart');
    });

    it('a session quiet longer than the setting allows, and never by default', async () => {
      await contacts.markConnected(new Date(Date.now() - 120 * MINUTE));
      // Events of other files may be stored: a run in the future is past all of them.
      const later = new Date(Date.now() + 100 * 24 * 60 * MINUTE);
      const byDefault = fakeWaha({});
      await watchdog(byDefault.client).run(later);
      expect(byDefault.asked).not.toContain('restart');

      stored = [
        { key: 'watchdog.silenceMinutes', value: 30 },
        { key: 'whatsapp.allowedNumbers', value: ['996700000001'] },
      ];
      const quiet = fakeWaha({});
      await watchdog(quiet.client).run(later);

      expect(quiet.asked).toContain('restart');
      expect(await watched()).toMatchObject({ restartReason: 'silence' });
    });

    it('stops restarting a session that three restarts did not bring back, until it works again', async () => {
      await contacts.markConnected(new Date(Date.now() - 600 * MINUTE));
      const at = (n: number) => new Date(Date.now() + n * (RESTART_INTERVAL_MS + MINUTE));
      for (let n = 0; n < RESTARTS_MAX; n += 1) {
        const waha = fakeWaha({ status: 'FAILED' });
        await watchdog(waha.client).run(at(n));
        expect(waha.asked).toContain('restart');
      }

      const refused = fakeWaha({ status: 'FAILED' });
      await watchdog(refused.client).run(at(RESTARTS_MAX));

      expect(refused.asked).not.toContain('restart');
      expect(await watched()).toMatchObject({ session: 'FAILED', restartsInRow: RESTARTS_MAX });
      await watchdog(fakeWaha({}).client).run(at(RESTARTS_MAX + 1));
      expect(await watched()).toMatchObject({ session: 'WORKING', restartsInRow: 0 });
      const again = fakeWaha({ status: 'FAILED' });
      await watchdog(again.client).run(at(RESTARTS_MAX + 2));
      expect(again.asked).toContain('restart');
    });

    it('records no restart WAHA refused', async () => {
      await contacts.markConnected(new Date(Date.now() - 60 * MINUTE));

      await watchdog(fakeWaha({ status: 'FAILED', restart: 'refuse' }).client).run();

      expect(await watched()).toMatchObject({ restartedAt: null, restartReason: null });
      expect(lines).toContainEqual({
        message: 'whatsapp session not restarted: WAHA refused',
        fields: { session: 'FAILED', reason: 'session' },
      });
    });
  });

  it('forgets what it knew of a number unlinked from the phone', async () => {
    await contacts.markConnected(new Date(Date.now() - 60 * MINUTE));
    await contacts.save({ number: '996800000001', lid: null, preexisting: true });

    await watchdog(fakeWaha({ status: 'SCAN_QR_CODE' }).client).run();

    expect(await contacts.connectedAt()).toBeUndefined();
    expect(
      await db.select().from(whatsappContacts).where(eq(whatsappContacts.number, '996800000001')),
    ).toEqual([]);
  });

  describe('a session that works', () => {
    it('gives the held messages back, and asks for the reconcile once it came back', async () => {
      await watchdog(fakeWaha({ status: 'FAILED' }).client).run();
      const held = await outgoing('queued', 1, { heldAt: new Date() });

      await watchdog(fakeWaha({}).client).run();

      const [row] = await db.select().from(messages).where(eq(messages.id, held));
      expect(row!.heldAt).toBeNull();
      expect(await reconcileJobs()).toBe(1);
      expect(lines).toContainEqual({
        message: 'held messages given back',
        fields: { released: 1 },
      });
    });

    it('gives back no message held for a refused send within the hour, even when WAHA reports no restriction', async () => {
      await restrictChannel(db, 'whatsapp', 'timelock');
      const held = await outgoing('queued', 1, { heldAt: new Date() });

      await watchdog(fakeWaha({ timelock: NONE, capping: NONE }).client).run();

      const [row] = await db.select().from(messages).where(eq(messages.id, held));
      expect(row!.heldAt).toBeInstanceOf(Date);
      expect(await watched()).toMatchObject({ restriction: 'timelock' });
      const jobs = await db.execute<{ id: string }>(
        sql`SELECT id FROM pgboss.job WHERE name = 'message.send' AND data->>'messageId' = ${held}`,
      );
      expect(jobs.rows).toHaveLength(0);
    });

    it('keeps holding the messages to new contacts while WhatsApp restricts the number', async () => {
      const until = new Date(Date.now() + 60 * MINUTE);
      const held = await outgoing('queued', 1, { heldAt: new Date() });

      await watchdog(fakeWaha({ timelock: { active: true, until } }).client).run();

      const [row] = await db.select().from(messages).where(eq(messages.id, held));
      expect(row!.heldAt).toBeInstanceOf(Date);
    });

    it('asks for the reconcile every period, not more often', async () => {
      await watchdog(fakeWaha({}).client).run();
      expect(await reconcileJobs()).toBe(1);
      await db.execute(sql`DELETE FROM pgboss.job WHERE name = 'channel.reconcile'`);
      await watch.markReconciled('whatsapp', new Date());

      await watchdog(fakeWaha({}).client).run();
      expect(await reconcileJobs()).toBe(0);

      await watchdog(fakeWaha({}).client).run(new Date(Date.now() + 5 * MINUTE));
      expect(await reconcileJobs()).toBe(1);
    });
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
  CHANNEL_JOB_KEY,
  CHANNEL_RECONCILE_QUEUE,
  CHANNEL_WATCHDOG_CRON,
  CHANNEL_WATCHDOG_QUEUE,
  channelReconcileQueue,
  channelWatchdogQueue,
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
    expect(names).toContain(CHANNEL_WATCHDOG_QUEUE);
    expect(names).toContain(CHANNEL_RECONCILE_QUEUE);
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

  it('watches the channel every minute, one run at a time and without retries', () => {
    expect(channelWatchdogQueue.options).toEqual({
      ...QUEUE_DEFAULTS,
      policy: 'exclusive',
      retryLimit: 0,
      expireInSeconds: 60,
    });
    expect(APP_SCHEDULES).toContainEqual({
      queue: CHANNEL_WATCHDOG_QUEUE,
      cron: CHANNEL_WATCHDOG_CRON,
      key: CHANNEL_JOB_KEY,
    });
    expect(CHANNEL_WATCHDOG_CRON).toBe('* * * * *');
  });

  it('reconciles one run at a time, retrying with the defaults, with no schedule of its own', () => {
    expect(channelReconcileQueue.options).toEqual({
      ...QUEUE_DEFAULTS,
      policy: 'exclusive',
      expireInSeconds: 60,
    });
    expect(APP_SCHEDULES.map((schedule) => schedule.queue)).not.toContain(CHANNEL_RECONCILE_QUEUE);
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
        'channel.watchdog',
        echo.name,
        flaky.name,
        slow.name,
        lasting.name,
      ].sort(),
    );
  });

  it('writes the schedule of the watchdog with the key of its jobs', async () => {
    const [schedule] = await boss.getSchedules('channel.watchdog');

    expect(schedule).toMatchObject({
      name: 'channel.watchdog',
      cron: '* * * * *',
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

Expected: FAIL — новые тесты этой задачи падают (точный вывод не снимался). Допустимы падения только в файлах тестов, которые создаёт или меняет эта задача; причина — отсутствующий модуль, функция, колонка или маршрут, которые задача добавляет.

- [ ] **Step 3: Написать реализацию**

Создайте `apps/api/src/channels/whatsapp/whatsapp-watchdog.ts`:

```ts
import { Inject, Injectable } from '@nestjs/common';
import { and, eq, gt, inArray, max, sql } from 'drizzle-orm';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import type { Db } from '../../db/client.js';
import { InjectDb } from '../../db/database.module.js';
import {
  type ChannelRestriction,
  type ChannelSessionState,
  type ChannelWatchRow,
  channelEvents,
  messages,
  type RestartReason,
} from '../../db/schema.js';
import { QueueService } from '../../queue/queue.module.js';
import { CHANNEL_JOB_KEY, channelReconcileQueue } from '../../queue/queues.js';
import { SettingsService } from '../../settings/settings.service.js';
import { ChannelWatch, isRestricted } from '../channel-watch.js';
import { NOT_LISTED } from '../message-sender.js';
import type { WahaClient } from './waha-client.js';
import { WAHA_CLIENT } from './waha.providers.js';
import { WhatsAppContacts } from './whatsapp-contacts.js';

/** The longest one run asks WAHA for: within the worker's 20 s to stop. */
export const WATCHDOG_TIMEOUT_MS = 15_000;
/** The watchdog restarts a session at most this often: a restart takes WhatsApp a while. */
export const RESTART_INTERVAL_MS = 10 * 60_000;
/** A session still starting after this is taken as one that does not work. */
export const STARTING_TOO_LONG_MS = 3 * 60_000;
/** Failures of the channel older than this do not count towards a restart. */
export const SEND_FAILURES_WINDOW_MS = 60 * 60_000;
/** Restarts in a row without the session working again, after which only a person restarts it. */
export const RESTARTS_MAX = 3;
/** What the channel says of a message WhatsApp did not deliver; no restart mends it. */
const NOT_DELIVERED = 'WhatsApp did not deliver the message';

/** The states of a session that waits for a person to pair the number again. */
const UNPAIRED: readonly ChannelSessionState[] = [
  'SCAN_QR_CODE',
  'PASSKEY_REQUIRED',
  'PASSKEY_CONFIRMATION_REQUIRED',
];

/** A restriction of WhatsApp and its end, as WAHA reports them; null — none. */
interface Limits {
  restriction: ChannelRestriction | null;
  until: Date | null;
}

/**
 * `channel.watchdog` (spec, section 8 «Сторож канала»; stage 3, part 5), once a minute: what the
 * WhatsApp session is doing, and what to do about it. Nothing of an account or a chat is asked:
 * the session's state, WhatsApp's limits on new contacts (`/timelock`, `/capping`), and from the
 * database the times of the latest event and of the failures of sending.
 *
 * - The session's state, a restriction and a restart are recorded (`channel_watch`): the alerts of
 *   the admin panel are read from there, message.send holds messages by it.
 * - A session waiting for a QR code again had its number unlinked (from the phone too): what the
 *   platform knew of it is forgotten (WhatsAppContacts.forgetBefore).
 * - A restart (`restart` of WAHA), at most every RESTART_INTERVAL_MS and never while WhatsApp
 *   restricts the number (errors 463, 475 — a restart or a new QR code does not lift them and may
 *   make them worse): a linked session STOPPED or FAILED, or STARTING for STARTING_TOO_LONG_MS;
 *   `watchdog.sendFailuresBeforeRestart` failures of the channel in a row since the last message it
 *   took; no event of a listed chat for `watchdog.silenceMinutes` (0 — never). Never a session
 *   that waits to be paired: that needs a person and the phone. After RESTARTS_MAX restarts in a
 *   row that did not bring the session back, it only alerts, until the session works again.
 * - While the session works: the messages held for it are given back (those to new contacts only
 *   once no restriction is in force), and the reconcile is asked for when the session has just come
 *   back, or every `watchdog.reconcileMinutes`.
 *
 * WAHA that does not answer is a state (`unavailable`), not a failure of the job. The log names
 * states, reasons and counts only.
 */
@Injectable()
export class WhatsAppWatchdog {
  constructor(
    @Inject(WAHA_CLIENT) private readonly client: WahaClient | null,
    @InjectDb() private readonly db: Db,
    private readonly watch: ChannelWatch,
    private readonly contacts: WhatsAppContacts,
    private readonly settings: SettingsService,
    private readonly queue: QueueService,
    @InjectPinoLogger(WhatsAppWatchdog.name) private readonly logger: PinoLogger,
  ) {}

  async run(now = new Date()): Promise<void> {
    // Nothing to watch while WAHA is not configured: no session, no alert.
    if (this.client === null) return;
    const client = this.client;
    const signal = AbortSignal.timeout(WATCHDOG_TIMEOUT_MS);
    const before = await this.watch.read('whatsapp');
    let session: ChannelSessionState;
    try {
      session = (await client.session(signal))?.status ?? 'none';
    } catch {
      session = 'unavailable';
    }
    let limits: Limits = {
      restriction: before?.restriction ?? null,
      until: before?.restrictedUntil ?? null,
    };
    if (session === 'WORKING') {
      const read = await this.#limits(client, signal);
      // "None" from WAHA does not lift a restriction before its recorded end (a send's 463/475).
      const ahead = limits.until !== null && limits.until.getTime() > now.getTime();
      if (read !== undefined && (read.restriction !== null || !ahead)) limits = read;
    }
    if (limits.until !== null && limits.until.getTime() <= now.getTime()) {
      limits = { restriction: null, until: null };
    }
    if (UNPAIRED.includes(session) && (await this.contacts.connectedAt()) !== undefined) {
      await this.contacts.forgetBefore(now);
      this.logger.warn({ session }, 'whatsapp number unlinked: what was known of it is forgotten');
    }
    let restart =
      limits.restriction === null ? await this.#restartReason(session, before, now) : undefined;
    if (restart !== undefined) {
      try {
        await client.sessionAction('restart', signal);
        this.logger.warn({ session, reason: restart }, 'whatsapp session restarted');
      } catch {
        this.logger.warn(
          { session, reason: restart },
          'whatsapp session not restarted: WAHA refused',
        );
        restart = undefined;
      }
    }
    const written = await this.watch.record(
      'whatsapp',
      {
        session,
        restriction: limits.restriction,
        restrictedUntil: limits.until,
        ...(restart ? { restart } : {}),
      },
      now,
    );
    if (before?.session !== session) {
      this.logger.info({ from: before?.session ?? null, to: session }, 'whatsapp session changed');
    }
    if (before?.restriction !== limits.restriction) {
      this.logger.warn(
        { restriction: limits.restriction, until: limits.until?.toISOString() ?? null },
        'whatsapp restriction changed',
      );
    }
    if (session !== 'WORKING') return;
    const released = await this.watch.releaseHeld('whatsapp', isRestricted(written, now));
    if (released > 0) this.logger.info({ released }, 'held messages given back');
    if (await this.#reconcileDue(before, now)) {
      await this.queue.enqueue(channelReconcileQueue, {}, { singletonKey: CHANNEL_JOB_KEY });
    }
  }

  /** WhatsApp's limits as WAHA reports them; undefined when WAHA could not say. */
  async #limits(client: WahaClient, signal: AbortSignal): Promise<Limits | undefined> {
    try {
      const timelock = await client.timelock(signal);
      if (timelock.active) return { restriction: 'timelock', until: timelock.until };
      const capping = await client.capping(signal);
      if (capping.active) return { restriction: 'capping', until: capping.until };
      return { restriction: null, until: null };
    } catch {
      return undefined;
    }
  }

  async #restartReason(
    session: ChannelSessionState,
    before: ChannelWatchRow | undefined,
    now: Date,
  ): Promise<RestartReason | undefined> {
    if ((before?.restartsInRow ?? 0) >= RESTARTS_MAX) return undefined;
    const restartedAt = before?.restartedAt ?? null;
    if (restartedAt !== null && now.getTime() - restartedAt.getTime() < RESTART_INTERVAL_MS) {
      return undefined;
    }
    const connectedAt = await this.contacts.connectedAt();
    // A session that never worked with a number (a QR code not scanned in time) is the
    // administrator's to start again from «Каналы».
    if (connectedAt === undefined) return undefined;
    if (session === 'STOPPED' || session === 'FAILED') return 'session';
    if (
      session === 'STARTING' &&
      before?.session === 'STARTING' &&
      now.getTime() - before.sessionSince.getTime() >= STARTING_TOO_LONG_MS
    ) {
      return 'session';
    }
    if (session !== 'WORKING') return undefined;
    const since = new Date(
      Math.max(now.getTime() - SEND_FAILURES_WINDOW_MS, restartedAt?.getTime() ?? 0),
    );
    const threshold = await this.settings.get('watchdog.sendFailuresBeforeRestart');
    if ((await this.#sendFailures(since)) >= threshold) return 'send_failures';
    const silence = await this.settings.get('watchdog.silenceMinutes');
    if (silence > 0) {
      const quietSince = new Date(now.getTime() - silence * 60_000);
      const last = Math.max(
        (await this.#lastEventAt())?.getTime() ?? 0,
        connectedAt.getTime(),
        restartedAt?.getTime() ?? 0,
      );
      const listed = await this.settings.current('whatsapp.allowedNumbers');
      if (listed.length > 0 && last < quietSince.getTime()) return 'silence';
    }
    return undefined;
  }

  /**
   * Failures of the channel since `since` and since the last message it took: what the channel
   * refused, or did not answer. A contact taken off the allow-list is no failure of the channel.
   */
  async #sendFailures(since: Date): Promise<number> {
    const outgoing = and(eq(messages.direction, 'out'), eq(messages.channel, 'whatsapp'));
    const [taken] = await this.db
      .select({ at: max(messages.occurredAt) })
      .from(messages)
      .where(and(outgoing, inArray(messages.status, ['sent', 'delivered', 'read'])));
    const from = taken?.at != null && taken.at.getTime() > since.getTime() ? taken.at : since;
    const [row] = await this.db
      .select({ count: sql<number>`count(*)::int` })
      .from(messages)
      .where(
        and(
          outgoing,
          eq(messages.status, 'failed'),
          sql`${messages.error} is distinct from ${NOT_LISTED}`,
          // A message WhatsApp did not deliver (ack −1) or a lasting refusal of one chat is no fault a restart mends.
          sql`${messages.error} is distinct from ${NOT_DELIVERED}`,
          gt(messages.occurredAt, from),
        ),
      );
    return row?.count ?? 0;
  }

  /** When the latest event of a listed chat came in. */
  async #lastEventAt(): Promise<Date | undefined> {
    const [row] = await this.db
      .select({ at: max(channelEvents.receivedAt) })
      .from(channelEvents)
      .where(eq(channelEvents.channel, 'whatsapp'));
    return row?.at ?? undefined;
  }

  /** The reconcile is due: the session has just come back, or the period since the last one passed. */
  async #reconcileDue(before: ChannelWatchRow | undefined, now: Date): Promise<boolean> {
    if (before === undefined || before.session !== 'WORKING') return true;
    if (before.reconciledAt === null) return true;
    const minutes = await this.settings.get('watchdog.reconcileMinutes');
    return now.getTime() - before.reconciledAt.getTime() >= minutes * 60_000;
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
  { queue: WHATSAPP_CONTACTS_QUEUE, cron: WHATSAPP_CONTACTS_CRON },
  { queue: CHANNEL_WATCHDOG_QUEUE, cron: CHANNEL_WATCHDOG_CRON, key: CHANNEL_JOB_KEY },
];

export function queueByName(name: string): QueueDefinition | undefined {
  return APP_QUEUES.find((queue) => queue.name === name);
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
import { ChannelWatch } from './channel-watch.js';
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
import { WhatsAppWatchdog } from './whatsapp/whatsapp-watchdog.js';

/**
 * The channels in the worker: the jobs `webhook.process`, `media.fetch`, `message.send`,
 * `whatsapp.contacts` and `channel.watchdog`, and OutgoingMessages for the replies of the AI (stage 4). The gateways are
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
        ChannelWatch,
        WhatsAppWatchdog,
      ],
      exports: [
        ChannelEventProcessor,
        MediaFetcher,
        MessageSender,
        OutgoingMessages,
        WhatsAppContactsSync,
        WhatsAppWatchdog,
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
  channelWatchdogQueue,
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
  watchdog: WhatsAppWatchdog;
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
          ],
          useFactory: (
            cleanup: CleanupService,
            catalog: CatalogJobs,
            events: ChannelEventProcessor,
            media: MediaFetcher,
            sender: MessageSender,
            contacts: WhatsAppContactsSync,
            watchdog: WhatsAppWatchdog,
          ): JobHandler[] => [
            ...appJobHandlers(cleanup, catalog, { events, media, sender, contacts, watchdog }),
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

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `pnpm test`

Expected: PASS. `Test Files  148 passed (148)` и `Tests  2079 passed (2079)`.

- [ ] **Step 5: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Test Files  148 passed (148)` и `Tests  2079 passed (2079)`.

- [ ] **Step 6: Коммит**

```bash
git add apps/api/src apps/api/test
git commit -m "feat(watchdog): channel.watchdog watches the WhatsApp session once a minute, restarts it, records WhatsApp's limits and gives held messages back" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Run: `git status --short`

Expected: пустой вывод.

### Task 8: Сверка `channel.reconcile`

Сообщения разрешённых чатов, которые потерял webhook, добираются через путь webhook — и только они.

**Files:**
- Create: `apps/api/src/channels/whatsapp/whatsapp-reconcile.ts` (`WhatsAppReconciler`, `RECONCILE_*`)
- Modify: `apps/api/src/channels/channels-worker.module.ts` (весь файл: `WhatsAppReconciler`), `apps/api/src/worker/worker.module.ts` (весь файл: обработчик `channel.reconcile`)
- Test: `apps/api/test/whatsapp-reconcile.int-spec.ts`; `apps/api/test/worker-queue.int-spec.ts` (весь файл)

**Interfaces:**
- Consumes (задачи 5–7): `WahaClient.session`, `recentMessages`, `WahaMessageSchema`, `canonicalMessageId`, `chatOf`, `ChannelWatch.read`, `markReconciled`, `WhatsAppContacts.connectedAt`, `all`, `channelReconcileQueue`; (часть 2): `webhookProcessQueue`.
- Produces: `WhatsAppReconciler.run(now?)`; события `channel_events` с `source_id` `reconcile:<id>`; строки журнала `whatsapp reconciled` (`numbers`, `chats`, `found`, `added`), `whatsapp partly reconciled`, `whatsapp not reconciled: …`; ошибка задачи `whatsapp reconcile: <k> of <n> numbers failed`.

- [ ] **Step 1: Написать падающие тесты**

Создайте `apps/api/test/whatsapp-reconcile.int-spec.ts`:

```ts
import { eq, inArray, like, sql } from 'drizzle-orm';
import type { PinoLogger } from 'nestjs-pino';
import type pg from 'pg';
import type { INestApplicationContext } from '@nestjs/common';
import { afterAll, afterEach, beforeAll, describe, expect, inject, it, vi } from 'vitest';
import { ChannelWatch } from '../src/channels/channel-watch.js';
import type { WahaClient } from '../src/channels/whatsapp/waha-client.js';
import { WahaEventReader } from '../src/channels/whatsapp/waha-events.js';
import { WhatsAppContacts } from '../src/channels/whatsapp/whatsapp-contacts.js';
import {
  RECONCILE_MARGIN_MS,
  RECONCILE_SOURCE_PREFIX,
  WhatsAppReconciler,
} from '../src/channels/whatsapp/whatsapp-reconcile.js';
import { loadConfig } from '../src/config/config.js';
import { createDb, createPool, type Db } from '../src/db/client.js';
import {
  channelEvents,
  channelWatch,
  conversations,
  customerIdentities,
  customers,
  messages,
  settings,
  whatsappContacts,
  whatsappSession,
} from '../src/db/schema.js';
import { createBoss } from '../src/queue/pg-boss.js';
import { QueueService } from '../src/queue/queue.module.js';
import { CHANNEL_JOB_KEY, channelReconcileQueue } from '../src/queue/queues.js';
import { SettingsService } from '../src/settings/settings.service.js';
import { createWorkerApp } from '../src/worker/create-worker-app.js';
import { FakeWahaServer } from './support/fake-waha-server.js';
import { messageIdOf, wamessage } from './support/waha-events.js';

const tail = () => String(Math.floor(Math.random() * 1e8)).padStart(8, '0');
const numberOf = () => `9968${tail()}`;
const lidOf = () => `77${tail()}${tail()}`.slice(0, 15);
const MINUTE = 60_000;
const TEXT = 'Добрый день, есть туры в Турцию?';

/** WAHA as the reconcile sees it: a session's state, and the messages of each chat it knows. */
function fakeWaha(options: {
  /** A state of WAHA's session, or `down`: WAHA does not answer. */
  status?: string;
  chats?: Record<string, unknown[]>;
  failing?: Set<string>;
}) {
  const asked: { chatId: string; since: Date; limit: number }[] = [];
  const client = {
    session: () => {
      const status = options.status ?? 'WORKING';
      if (status === 'down') return Promise.reject(new Error('fetch failed'));
      return Promise.resolve({ status });
    },
    recentMessages: (chatId: string, since: Date, limit: number) => {
      asked.push({ chatId, since, limit });
      if (options.failing?.has(chatId)) return Promise.reject(new Error(`boom ${chatId}`));
      return Promise.resolve(options.chats?.[chatId] ?? []);
    },
  };
  return { client: client as unknown as WahaClient, asked };
}

describe('the reconcile of WhatsApp (channel.reconcile)', () => {
  let pool: pg.Pool;
  let db: Db;
  let queue: QueueService;
  let watch: ChannelWatch;
  let contacts: WhatsAppContacts;
  let listed: string[] = [];
  const numbers: string[] = [];
  const lines: { fields: Record<string, unknown>; message: string }[] = [];
  const logger = {
    info: (fields: Record<string, unknown>, message: string) => lines.push({ fields, message }),
    warn: (fields: Record<string, unknown>, message: string) => lines.push({ fields, message }),
  } as unknown as PinoLogger;

  const reconciler = (client: WahaClient | null) =>
    new WhatsAppReconciler(
      client,
      db,
      watch,
      contacts,
      new SettingsService(
        { load: () => Promise.resolve([{ key: 'whatsapp.allowedNumbers', value: listed }]) },
        { warn: () => undefined },
      ),
      queue,
      logger,
    );
  /** A listed number, with a LID when given one. */
  const number = async (lid: string | null = null) => {
    const created = numberOf();
    numbers.push(created);
    listed.push(created);
    await contacts.save({ number: created, lid, preexisting: false });
    return created;
  };
  const eventsOf = (id: string) =>
    db
      .select()
      .from(channelEvents)
      .where(eq(channelEvents.sourceId, `${RECONCILE_SOURCE_PREFIX}${id}`));
  const jobOf = async (eventId: string) =>
    (
      await db.execute<{ id: string }>(
        sql`SELECT id FROM pgboss.job WHERE name = 'webhook.process' AND data ->> 'eventId' = ${eventId}`,
      )
    ).rows.length;
  const nowSeconds = () => Math.floor(Date.now() / 1000);

  beforeAll(async () => {
    pool = createPool(
      loadConfig({ DATABASE_URL: inject('databaseUrl') }),
      'amin-test',
      () => undefined,
    );
    db = createDb(pool);
    queue = new QueueService(createBoss({ pool, role: 'web' }));
    watch = new ChannelWatch(db, queue);
    contacts = new WhatsAppContacts(db);
    // What a worker of another file recorded (its watchdog runs every minute) is not this file's.
    await db.delete(channelWatch).where(eq(channelWatch.channel, 'whatsapp'));
  });

  afterEach(async () => {
    const events = (
      await db
        .select({ id: channelEvents.id })
        .from(channelEvents)
        .where(like(channelEvents.sourceId, `${RECONCILE_SOURCE_PREFIX}%`))
    ).map((row) => row.id);
    if (events.length > 0) {
      await db.execute(
        sql`DELETE FROM pgboss.job WHERE name = 'webhook.process' AND data ->> 'eventId' IN ${events}`,
      );
      await db.delete(channelEvents).where(inArray(channelEvents.id, events));
    }
    await db.delete(whatsappContacts).where(inArray(whatsappContacts.number, numbers));
    await db.delete(whatsappSession).where(eq(whatsappSession.name, 'default'));
    await db.delete(channelWatch).where(eq(channelWatch.channel, 'whatsapp'));
    numbers.length = 0;
    listed = [];
    lines.length = 0;
  });

  afterAll(async () => {
    await pool.end();
  });

  /** The session works since an hour ago, as the watchdog saw it. */
  const working = async () => {
    await contacts.markConnected(new Date(Date.now() - 60 * MINUTE));
    await watch.record(
      'whatsapp',
      { session: 'WORKING', restriction: null, restrictedUntil: null },
      new Date(),
    );
  };

  it('adds a message the webhook lost as an event of its own, with its job, read as any message', async () => {
    await working();
    const listedNumber = await number();
    const id = messageIdOf();
    const chat = `${listedNumber}@c.us`;
    const waha = fakeWaha({
      chats: { [chat]: [wamessage({ chat, id, body: TEXT, timestamp: nowSeconds() - 120 })] },
    });

    await reconciler(waha.client).run();

    const [event] = await eventsOf(id);
    expect(event).toMatchObject({ channel: 'whatsapp', event: 'message.any', processedAt: null });
    expect(JSON.stringify(event!.payload)).not.toContain('_data');
    expect(await jobOf(event!.id)).toBe(1);
    const updates = await new WahaEventReader(contacts).read({
      id: event!.id,
      event: event!.event,
      payload: event!.payload,
    });
    expect(updates).toMatchObject([
      { kind: 'inbound', message: { externalId: id, text: TEXT, type: 'text' } },
    ]);
    expect(lines.at(-1)).toEqual({
      message: 'whatsapp reconciled',
      fields: { numbers: 1, chats: 1, found: 1, added: 1 },
    });
  });

  it('reads the chats of the listed numbers only, by the number and by the LID, from its window', async () => {
    await working();
    const lid = lidOf();
    const [withLid, withoutLid] = [await number(lid), await number()];
    const ended = new Date(Date.now() - 30 * MINUTE);
    await watch.markReconciled('whatsapp', ended);

    const waha = fakeWaha({});
    await reconciler(waha.client).run();

    expect(waha.asked.map((call) => call.chatId).sort()).toEqual(
      [`${withLid}@c.us`, `${lid}@lid`, `${withoutLid}@c.us`].sort(),
    );
    for (const call of waha.asked) {
      expect(call.since).toEqual(new Date(ended.getTime() - RECONCILE_MARGIN_MS));
      expect(call.limit).toBe(100);
    }
  });

  it('never reads back before the first connection of the number', async () => {
    const connectedAt = new Date(Date.now() - 5 * MINUTE);
    await contacts.markConnected(connectedAt);
    await number();
    const waha = fakeWaha({});

    await reconciler(waha.client).run();

    expect(waha.asked[0]!.since).toEqual(connectedAt);
  });

  it('adds one message once, whichever chat names it, and nothing stored, older or of another chat', async () => {
    await working();
    const lid = lidOf();
    const listedNumber = await number(lid);
    const [twice, old, foreign] = [messageIdOf(), messageIdOf(), messageIdOf()];
    const byNumber = `${listedNumber}@c.us`;
    const byLid = `${lid}@lid`;
    const stored = messageIdOf();
    const [customer] = await db.insert(customers).values({}).returning({ id: customers.id });
    const [conversation] = await db
      .insert(conversations)
      .values({ customerId: customer!.id, channel: 'whatsapp', mode: 'ai' })
      .returning({ id: conversations.id });
    await db.insert(messages).values({
      conversationId: conversation!.id,
      channel: 'whatsapp',
      direction: 'in',
      author: 'customer',
      type: 'text',
      text: 'уже есть',
      externalId: stored,
      status: 'received',
      occurredAt: new Date(),
    });
    const waha = fakeWaha({
      chats: {
        [byNumber]: [
          wamessage({ chat: byNumber, id: twice, timestamp: nowSeconds() - 60 }),
          wamessage({ chat: byNumber, id: stored, timestamp: nowSeconds() - 50 }),
          wamessage({ chat: byNumber, id: old, timestamp: nowSeconds() - 3 * 60 * 60 }),
          wamessage({ chat: '996700999999@c.us', id: foreign, timestamp: nowSeconds() - 40 }),
          { id: 'not a message' },
        ],
        [byLid]: [wamessage({ chat: byLid, id: twice, timestamp: nowSeconds() - 60 })],
      },
    });

    try {
      await reconciler(waha.client).run();

      expect(await eventsOf(twice)).toHaveLength(1);
      for (const id of [stored, old, foreign]) expect(await eventsOf(id)).toEqual([]);
      expect(lines.at(-1)!.fields).toMatchObject({ found: 2, added: 1 });
    } finally {
      await db.delete(conversations).where(eq(conversations.id, conversation!.id));
      await db.delete(customers).where(eq(customers.id, customer!.id));
    }
  });

  it('adds a message from the phone too, and an event it added before only once', async () => {
    await working();
    const listedNumber = await number();
    const chat = `${listedNumber}@c.us`;
    const id = messageIdOf();
    const waha = fakeWaha({
      chats: { [chat]: [wamessage({ chat, id, fromMe: true, body: 'Ответ с телефона' })] },
    });

    await reconciler(waha.client).run();
    await reconciler(waha.client).run();

    const events = await eventsOf(id);
    expect(events).toHaveLength(1);
    expect(
      await new WahaEventReader(contacts).read({
        id: events[0]!.id,
        event: 'message.any',
        payload: events[0]!.payload,
      }),
    ).toMatchObject([{ kind: 'from-phone', message: { externalId: id } }]);
  });

  it('moves its window to the start of a complete run', async () => {
    await working();
    await number();
    const at = new Date();

    await reconciler(fakeWaha({}).client).run(at);

    expect((await watch.read('whatsapp'))?.reconciledAt).toEqual(at);
  });

  it.each([
    ['WAHA is not configured', null, undefined],
    [
      'the session does not work',
      'SCAN_QR_CODE',
      'whatsapp not reconciled: the session does not work',
    ],
    ['WAHA does not answer', 'down', 'whatsapp not reconciled: the session does not work'],
  ] as const)('reads nothing while %s', async (_name, status, message) => {
    await working();
    await number();
    const waha = fakeWaha({ status: status ?? 'WORKING' });

    await reconciler(status === null ? null : waha.client).run();

    expect(waha.asked).toEqual([]);
    expect(lines.at(-1)?.message).toBe(message);
  });

  it('reads nothing before the moment of connection is known', async () => {
    await number();
    const waha = fakeWaha({});

    await reconciler(waha.client).run();

    expect(waha.asked).toEqual([]);
    expect(lines.at(-1)?.message).toBe(
      'whatsapp not reconciled: the moment of connection is not known',
    );
  });

  it('goes on past a number that fails, then fails the run without moving its window', async () => {
    await working();
    const [bad, good] = [await number(), await number()];
    const id = messageIdOf();
    const waha = fakeWaha({
      failing: new Set([`${bad}@c.us`]),
      chats: { [`${good}@c.us`]: [wamessage({ chat: `${good}@c.us`, id })] },
    });

    const failure = await reconciler(waha.client)
      .run()
      .catch((error: unknown) => error);

    expect((failure as Error).message).toBe('whatsapp reconcile: 1 of 2 numbers failed');
    expect(await eventsOf(id)).toHaveLength(1);
    expect((await watch.read('whatsapp'))?.reconciledAt).toBeNull();
    expect(JSON.stringify(lines)).not.toContain(bad);
  });

  it('writes neither a number nor a text to the log', async () => {
    await working();
    const listedNumber = await number();
    const chat = `${listedNumber}@c.us`;

    await reconciler(
      fakeWaha({ chats: { [chat]: [wamessage({ chat, id: messageIdOf(), body: TEXT })] } }).client,
    ).run();

    const written = JSON.stringify(lines);
    expect(written).not.toContain(listedNumber);
    expect(written).not.toContain(TEXT);
  });

  describe('in the worker', () => {
    const waha = new FakeWahaServer();
    let app: INestApplicationContext;
    const phone = numberOf();
    const chat = `${phone}@c.us`;
    const id = messageIdOf();

    beforeAll(async () => {
      const base = await waha.start();
      waha.on('GET /api/sessions/default', { json: { name: 'default', status: 'WORKING' } });
      waha.on(`GET /api/default/chats/${chat}/messages`, {
        json: [wamessage({ chat, id, body: TEXT })],
      });
      app = await createWorkerApp(
        loadConfig({
          NODE_ENV: 'test',
          LOG_LEVEL: 'silent',
          DATABASE_URL: inject('databaseUrl'),
          WAHA_URL: base,
          WAHA_API_KEY: 'test-waha-api-key-0123456789abcdef01234',
        }),
        { queuePollSeconds: 0.5 },
      );
      await db
        .insert(settings)
        .values({ key: 'whatsapp.allowedNumbers', value: [phone] })
        .onConflictDoUpdate({ target: settings.key, set: { value: [phone] } });
    });

    afterAll(async () => {
      await app.close();
      await waha.stop();
      const owners = (
        await db
          .select({ id: customerIdentities.customerId })
          .from(customerIdentities)
          .where(eq(customerIdentities.externalId, phone))
      ).map((row) => row.id);
      if (owners.length > 0) {
        await db.delete(conversations).where(inArray(conversations.customerId, owners));
        await db.delete(customers).where(inArray(customers.id, owners));
      }
      await db.delete(settings).where(eq(settings.key, 'whatsapp.allowedNumbers'));
    });

    it('stores the message the webhook lost, through its job', async () => {
      await contacts.markConnected(new Date(Date.now() - 60 * MINUTE));

      await app
        .get(QueueService)
        .enqueue(channelReconcileQueue, {}, { singletonKey: CHANNEL_JOB_KEY });

      const stored = await vi.waitFor(
        async () => {
          const [row] = await db.select().from(messages).where(eq(messages.externalId, id));
          expect(row).toBeDefined();
          return row!;
        },
        { timeout: 10_000, interval: 200 },
      );
      expect(stored).toMatchObject({ direction: 'in', text: TEXT, status: 'received' });
      expect(waha.requests.map((request) => request.url.split('?')[0])).not.toContain(
        '/api/default/chats',
      );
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
        'channel.watchdog',
        'channel.reconcile',
        echo.name,
        flaky.name,
        slow.name,
        lasting.name,
      ].sort(),
    );
  });

  it('writes the schedule of the watchdog with the key of its jobs', async () => {
    const [schedule] = await boss.getSchedules('channel.watchdog');

    expect(schedule).toMatchObject({
      name: 'channel.watchdog',
      cron: '* * * * *',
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

Expected: FAIL — новые тесты этой задачи падают (точный вывод не снимался). Допустимы падения только в файлах тестов, которые создаёт или меняет эта задача; причина — отсутствующий модуль, функция, колонка или маршрут, которые задача добавляет.

- [ ] **Step 3: Написать реализацию**

Создайте `apps/api/src/channels/whatsapp/whatsapp-reconcile.ts`:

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
import { canonicalMessageId, chatOf } from './waha-ids.js';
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
    const counts = { chats: 0, found: 0, added: 0 };
    let failed = 0;
    let full = false;
    for (const number of numbers) {
      try {
        const own = AbortSignal.any([signal, AbortSignal.timeout(RECONCILE_NUMBER_TIMEOUT_MS)]);
        const lid = known.get(number) ?? null;
        for (const chatId of [`${number}@c.us`, ...(lid === null ? [] : [`${lid}@lid`])]) {
          counts.chats += 1;
          const items = await client.recentMessages(chatId, from, RECENT_MESSAGES_MAX, own);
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
            if (await this.#add(message, externalId, now)) counts.added += 1;
          }
          if (items.length >= RECENT_MESSAGES_MAX) full = true;
        }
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
   * The message, when WAHA gave one of the form the gateway reads, of this number's chat (by the
   * number, or by its LID): anything else in an answer is not read further.
   */
  #ofChat(item: unknown, number: string, lid: string | null): WahaMessage | undefined {
    const parsed = WahaMessageSchema.safeParse(item);
    if (!parsed.success) return undefined;
    const chat = chatOf(parsed.data.fromMe ? parsed.data.to : parsed.data.from);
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
   * gateway reads of a `message.any`: never `_data`. False when the reconcile added it before and
   * it is still on its way.
   */
  async #add(message: WahaMessage, externalId: string, now: Date): Promise<boolean> {
    const payload = {
      id: message.id,
      timestamp: message.timestamp,
      from: message.from,
      to: message.to,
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
        if (event === undefined) return false;
        await this.queue.enqueue(webhookProcessQueue, { eventId: event.id }, { tx });
        return true;
      }),
    );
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
import { ChannelWatch } from './channel-watch.js';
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
        { provide: PACE_OF_SENDING, useValue: SEND_PACE },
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
          ): JobHandler[] => [
            ...appJobHandlers(cleanup, catalog, {
              events,
              media,
              sender,
              contacts,
              watchdog,
              reconcile,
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

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `pnpm test`

Expected: PASS. `Test Files  149 passed (149)` и `Tests  2092 passed (2092)`.

- [ ] **Step 5: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Test Files  149 passed (149)` и `Tests  2092 passed (2092)`.

- [ ] **Step 6: Коммит**

```bash
git add apps/api/src apps/api/test
git commit -m "feat(watchdog): channel.reconcile adds the messages of the listed chats the webhook lost" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Run: `git status --short`

Expected: пустой вывод.

### Task 9: `whatsapp.contacts` и «Отвязать» — переносы части 3

Изменение списка во время запуска выполняется сразу после него (`stately`, один ключ у расписания и кода); номер, снятый во время запуска, не остаётся; WAHA не ответил — не сбой; «Отвязать» стирает номер и при отказе WAHA.

**Files:**
- Modify: `apps/api/src/queue/pg-boss.ts` (весь файл: `recreateOnPolicyChange` в `ensureQueues`), `apps/api/src/queue/queues.ts` (весь файл: `QueueDefinition.recreateOnPolicyChange`, `whatsapp.contacts` — `stately` с ключом расписания), `apps/api/src/channels/whatsapp/whatsapp-contacts-sync.ts` (весь файл), `apps/api/src/channels/whatsapp/whatsapp-session-admin.ts` (весь файл: `logout` при 4xx)
- Test: `apps/api/src/queue/queues.spec.ts`, `apps/api/test/queue-schema.int-spec.ts`, `apps/api/test/whatsapp-contacts-sync.int-spec.ts`, `apps/api/test/channels-api.int-spec.ts`, `apps/api/test/worker-queue.int-spec.ts` (весь файл каждый)

**Interfaces:**
- Consumes (часть 3): `WhatsAppContactsSync`, `WhatsAppSessionAdmin`, `ensureQueues`; (задача 7): `ScheduleDefinition.key`.
- Produces: `QueueDefinition.recreateOnPolicyChange?: boolean`; `whatsappContactsQueue` (`stately`); отказ миграции `the policy of the queue <name> changed from <a> to <b>: give the queue a new name`; строка журнала `whatsapp contacts not resolved: WAHA did not answer`.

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
  CHANNEL_JOB_KEY,
  CHANNEL_RECONCILE_QUEUE,
  CHANNEL_WATCHDOG_CRON,
  CHANNEL_WATCHDOG_QUEUE,
  channelReconcileQueue,
  channelWatchdogQueue,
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
  WHATSAPP_CONTACTS_KEY,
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
    expect(names).toContain(CHANNEL_WATCHDOG_QUEUE);
    expect(names).toContain(CHANNEL_RECONCILE_QUEUE);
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

  it('learns the LIDs of the listed WhatsApp numbers, one run and one waiting at most, every ten minutes', () => {
    expect(whatsappContactsQueue.options).toEqual({
      ...QUEUE_DEFAULTS,
      policy: 'stately',
      expireInSeconds: 60,
    });
    expect(whatsappContactsQueue.recreateOnPolicyChange).toBe(true);
    expect(APP_SCHEDULES).toContainEqual({
      queue: WHATSAPP_CONTACTS_QUEUE,
      cron: WHATSAPP_CONTACTS_CRON,
      key: WHATSAPP_CONTACTS_KEY,
    });
    expect(WHATSAPP_CONTACTS_CRON).toBe('*/10 * * * *');
  });

  it('watches the channel every minute, one run at a time and without retries', () => {
    expect(channelWatchdogQueue.options).toEqual({
      ...QUEUE_DEFAULTS,
      policy: 'exclusive',
      retryLimit: 0,
      expireInSeconds: 60,
    });
    expect(APP_SCHEDULES).toContainEqual({
      queue: CHANNEL_WATCHDOG_QUEUE,
      cron: CHANNEL_WATCHDOG_CRON,
      key: CHANNEL_JOB_KEY,
    });
    expect(CHANNEL_WATCHDOG_CRON).toBe('* * * * *');
  });

  it('reconciles one run at a time, retrying with the defaults, with no schedule of its own', () => {
    expect(channelReconcileQueue.options).toEqual({
      ...QUEUE_DEFAULTS,
      policy: 'exclusive',
      expireInSeconds: 60,
    });
    expect(APP_SCHEDULES.map((schedule) => schedule.queue)).not.toContain(CHANNEL_RECONCILE_QUEUE);
  });
});
```

Замените содержимое `apps/api/test/queue-schema.int-spec.ts` целиком на:

```ts
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { sql } from 'drizzle-orm';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Db } from '../src/db/client.js';
import { DATABASE, DATABASE_POOL } from '../src/db/database.module.js';
import {
  createBoss,
  ensureQueues,
  PGBOSS_SCHEMA,
  PGBOSS_SCHEMA_VERSION,
} from '../src/queue/pg-boss.js';
import {
  APP_QUEUES,
  CLEANUP_QUEUE,
  DEAD_LETTER_QUEUE,
  DEAD_LETTER_RETENTION_SECONDS,
  QUEUE_DEFAULTS,
} from '../src/queue/queues.js';
import { createTestApp } from './support/create-test-app.js';

describe('queue storage', () => {
  let app: NestFastifyApplication;
  let db: Db;
  let pool: pg.Pool;

  beforeAll(async () => {
    app = await createTestApp();
    db = app.get<Db>(DATABASE);
    pool = app.get<pg.Pool>(DATABASE_POOL);
  });

  afterAll(async () => {
    await app.close();
  });

  it('is installed by the migrations, at the version this pg-boss expects', async () => {
    const version = await db.execute<{ version: number }>(
      sql`SELECT version FROM ${sql.identifier(PGBOSS_SCHEMA)}.version`,
    );

    expect(version.rows[0]?.version).toBe(PGBOSS_SCHEMA_VERSION);
  });

  it('starts a boss over the application pool without migrating', async () => {
    const boss = createBoss({ pool, role: 'web' });

    await boss.start();
    try {
      await expect(boss.isInstalled()).resolves.toBe(true);
      await expect(boss.schemaVersion()).resolves.toBe(PGBOSS_SCHEMA_VERSION);
    } finally {
      await boss.stop({ graceful: true, close: false });
    }
  });

  it('creates every queue of the registry with its options, and again without changing them', async () => {
    const boss = createBoss({ pool, role: 'web' });
    await boss.start();
    try {
      await ensureQueues(boss);
      await ensureQueues(boss);

      // Other test files create queues of their own in the shared run database: the registry's
      // queues must all be there, whatever else is.
      const queues = await boss.getQueues();
      const names = queues.map((queue) => queue.name);
      for (const queue of APP_QUEUES) expect(names).toContain(queue.name);
      const cleanup = queues.find((queue) => queue.name === CLEANUP_QUEUE);
      expect(cleanup).toMatchObject({
        retryLimit: QUEUE_DEFAULTS.retryLimit,
        retryDelay: QUEUE_DEFAULTS.retryDelay,
        retryBackoff: QUEUE_DEFAULTS.retryBackoff,
        expireInSeconds: QUEUE_DEFAULTS.expireInSeconds,
        deadLetter: QUEUE_DEFAULTS.deadLetter,
      });
    } finally {
      await boss.stop({ graceful: true, close: false });
    }
  });

  it('brings an existing queue up to the registry options', async () => {
    const boss = createBoss({ pool, role: 'web' });
    await boss.start();
    try {
      await boss.updateQueue(CLEANUP_QUEUE, { retryLimit: 9 });

      await ensureQueues(boss);

      const cleanup = await boss.getQueue(CLEANUP_QUEUE);
      expect(cleanup?.retryLimit).toBe(QUEUE_DEFAULTS.retryLimit);
    } finally {
      await boss.stop({ graceful: true, close: false });
    }
  });

  it('keeps failed jobs in the dead-letter queue for a year, not the default two weeks', async () => {
    const boss = createBoss({ pool, role: 'web' });
    await boss.start();
    try {
      const deadLetter = await boss.getQueue(DEAD_LETTER_QUEUE);
      expect(deadLetter).toMatchObject({
        retryLimit: 0,
        retentionSeconds: DEAD_LETTER_RETENTION_SECONDS,
      });
    } finally {
      await boss.stop({ graceful: true, close: false });
    }
  });

  it('ensures a queue with a creation-only policy again without failing', async () => {
    const boss = createBoss({ pool, role: 'web' });
    await boss.start();
    try {
      const singleton = { name: 'test.singleton', options: { policy: 'singleton' as const } };

      await ensureQueues(boss, [singleton]);
      await ensureQueues(boss, [singleton]);

      expect((await boss.getQueue('test.singleton'))?.policy).toBe('singleton');
    } finally {
      await boss.stop({ graceful: true, close: false });
    }
  });

  it('creates a queue again whose policy changed, when its definition allows it', async () => {
    const boss = createBoss({ pool, role: 'web' });
    await boss.start();
    try {
      const name = 'test.recreated';
      await ensureQueues(boss, [{ name, options: { policy: 'exclusive' } }]);
      await boss.schedule(name, '*/10 * * * *', null, { tz: 'UTC' });
      await boss.send(name, {});

      await ensureQueues(boss, [
        { name, options: { policy: 'stately' }, recreateOnPolicyChange: true },
      ]);

      expect((await boss.getQueue(name))?.policy).toBe('stately');
      // Its jobs and schedules went with the old queue; the worker writes its schedules again.
      expect(await boss.getSchedules(name)).toEqual([]);
      expect((await boss.getQueue(name))?.queuedCount).toBe(0);
    } finally {
      await boss.deleteQueue('test.recreated');
      await boss.stop({ graceful: true, close: false });
    }
  });

  it('refuses to migrate a queue whose policy changed under the same name otherwise', async () => {
    const boss = createBoss({ pool, role: 'web' });
    await boss.start();
    try {
      const name = 'test.renamed';
      await ensureQueues(boss, [{ name, options: { policy: 'exclusive' } }]);

      await expect(ensureQueues(boss, [{ name, options: { policy: 'stately' } }])).rejects.toThrow(
        'the policy of the queue test.renamed changed from exclusive to stately: give the queue a new name',
      );
      expect((await boss.getQueue(name))?.policy).toBe('exclusive');
    } finally {
      await boss.deleteQueue('test.renamed');
      await boss.stop({ graceful: true, close: false });
    }
  });

  it('opens no connection of its own: pg-boss works through the application pool', async () => {
    const boss = createBoss({ pool, role: 'web' });
    await boss.start();
    await boss.stop({ graceful: true, close: false });

    // pg-boss names the connections of a pool it creates itself `pgboss…`; there must be none.
    const own = await pool.query<{ count: string }>(
      "SELECT count(*) FROM pg_stat_activity WHERE datname = current_database() AND application_name LIKE 'pgboss%'",
    );
    expect(own.rows[0]!.count).toBe('0');
  });
});
```

Замените содержимое `apps/api/test/whatsapp-contacts-sync.int-spec.ts` целиком на:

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
  status?: WahaSessionStatus | null | 'down';
  lids?: Map<string, string>;
  history?: Set<string>;
  failing?: Set<string>;
}) {
  const asked: string[] = [];
  const client = {
    session: () => {
      asked.push('session');
      const status = options.status === undefined ? 'WORKING' : options.status;
      if (status === 'down') return Promise.reject(new Error('fetch failed http://waha:3000'));
      return Promise.resolve(status === null ? null : { status });
    },
    lidOf: (number: string) => {
      asked.push(`lid ${number}`);
      if (options.failing?.has(number)) return Promise.reject(new Error(`boom ${number}`));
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
    warn: (fields: Record<string, unknown>, message: string) => lines.push({ fields, message }),
  } as unknown as PinoLogger;

  const listing = (listed: string[] | (() => string[])) =>
    new SettingsService(
      {
        load: () =>
          Promise.resolve([
            {
              key: 'whatsapp.allowedNumbers',
              value: typeof listed === 'function' ? listed() : listed,
            },
          ]),
      },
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

  it('goes on to the next number when one fails, then fails the run so it is tried again', async () => {
    const [bad, good] = [number(), number()];
    const lid = lidOf();
    const waha = fakeWaha({ failing: new Set([bad]), lids: new Map([[good, lid]]) });
    await contacts.markConnected(new Date('2026-10-10T08:00:00Z'));

    await expect(
      new WhatsAppContactsSync(waha.client, contacts, listing([bad, good]), logger).run(),
    ).rejects.toThrow('1 of 2 numbers failed');

    expect(await contacts.contactOf(bad)).toBeUndefined();
    expect(await contacts.contactOf(good)).toEqual({ lid, preexisting: false });
    expect(lines.at(-1)).toEqual({
      message: 'whatsapp contacts partly resolved',
      fields: { numbers: 2, lids: 1, removed: 0, failed: 1 },
    });
    expect(JSON.stringify(lines)).not.toContain(bad);
  });

  it('takes WAHA that does not answer for a session that does not work, not for a failure', async () => {
    const listed = number();
    const waha = fakeWaha({ status: 'down' });

    await new WhatsAppContactsSync(waha.client, contacts, listing([listed]), logger).run();

    expect(waha.asked).toEqual(['session']);
    expect(lines.at(-1)).toEqual({
      message: 'whatsapp contacts not resolved: WAHA did not answer',
      fields: { removed: 0 },
    });
  });

  it('forgets a number taken off the list while the run asked WAHA', async () => {
    const [kept, dropped] = [number(), number()];
    let list = [kept, dropped];
    const waha = fakeWaha({});
    const asking = waha.client.lidOf.bind(waha.client);
    waha.client.lidOf = (phone: string, signal: AbortSignal) => {
      // An administrator takes the number off the list while WAHA is asked about it.
      if (phone === dropped) list = [kept];
      return asking(phone, signal);
    };

    await new WhatsAppContactsSync(
      waha.client,
      contacts,
      listing(() => list),
      logger,
    ).run();

    expect(await contacts.contactOf(dropped)).toBeUndefined();
    expect(await contacts.contactOf(kept)).toBeDefined();
    expect(lines.at(-1)!.fields).toMatchObject({ numbers: 2, removed: 1 });
  });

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

Замените содержимое `apps/api/test/channels-api.int-spec.ts` целиком на:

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

  it('forgets the number all the same when WAHA refuses to unlink it', async () => {
    await db
      .insert(whatsappSession)
      .values({ name: 'default', connectedAt: new Date('2026-10-10T08:00:00Z') });
    waha.on('POST /api/sessions/default/logout', { status: 422, json: { message: 'no session' } });

    const res = await call('POST', '/logout', admin.cookie);

    expect(res.statusCode).toBe(424);
    expect(errorOf(res).message).toBe('WAHA could not logout the session: HTTP 422');
    expect(await db.select().from(whatsappSession)).toEqual([]);
  });

  it('keeps what it knew of the number when WAHA did not answer the unlinking', async () => {
    await db
      .insert(whatsappSession)
      .values({ name: 'default', connectedAt: new Date('2026-10-10T08:00:00Z') });
    waha.on('POST /api/sessions/default/logout', { status: 502, json: {} });

    expect((await call('POST', '/logout', admin.cookie)).statusCode).toBe(424);

    expect(await db.select().from(whatsappSession)).toHaveLength(1);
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
        'channel.watchdog',
        'channel.reconcile',
        echo.name,
        flaky.name,
        slow.name,
        lasting.name,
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

Expected: FAIL — новые тесты этой задачи падают (точный вывод не снимался). Допустимы падения только в файлах тестов, которые создаёт или меняет эта задача; причина — отсутствующий модуль, функция, колонка или маршрут, которые задача добавляет.

- [ ] **Step 3: Написать реализацию**

Замените содержимое `apps/api/src/queue/pg-boss.ts` целиком на:

```ts
import type pg from 'pg';
import { type ConstructorOptions, PgBoss } from 'pg-boss';
import { MIGRATE_CONNECT_TIMEOUT_MS } from '../db/migrate.js';
import { PGBOSS_SCHEMA } from './pgboss-sql.js';
import { APP_QUEUES, type QueueDefinition, type QueueSettings } from './queues.js';

export { PGBOSS_SCHEMA, PGBOSS_SCHEMA_VERSION } from './pgboss-sql.js';
/** Between polls of a queue with no work, in seconds. */
export const QUEUE_POLL_SECONDS = 2;

export type QueueRole = 'web' | 'worker';

export interface BossOptions {
  /** The application pool: pg-boss runs its statements on it and opens no connections of its own. */
  pool: pg.Pool;
  /** web only sends; worker also runs maintenance, schedules and the jobs themselves. */
  role: QueueRole;
  /**
   * The candidate worker of a deployment (`AMIN_RELEASE_CHECK=1`): it starts and registers its
   * instance, so the check proves the queue works with the new release, but it neither creates
   * jobs from the schedules nor (JobRunner) takes jobs or writes schedules.
   */
  releaseCheck?: boolean;
}

/**
 * The options of the process's pg-boss instance: what each role (and the release check) runs.
 * A function of its own, so a test can read what an instance would do without starting one.
 */
export function bossOptions(options: BossOptions): ConstructorOptions {
  const worker = options.role === 'worker';
  const releaseCheck = worker && options.releaseCheck === true;
  return {
    db: { executeSql: (text, values) => options.pool.query(text, values) },
    schema: PGBOSS_SCHEMA,
    migrate: false,
    createSchema: false,
    supervise: worker,
    // The running release's worker turns its schedules into jobs; the candidate leaves them alone.
    schedule: worker && !releaseCheck,
    // The registry row and its heartbeat belong to a started instance; web never starts one.
    registerInstance: worker,
    instanceName: releaseCheck ? 'amin-worker-release-check' : `amin-${options.role}`,
  };
}

/**
 * One pg-boss instance per process, on the application pool. Nothing is created or migrated at
 * start: the schema comes from the migrations, the queues from `ensureQueues` in the migrate step.
 */
export function createBoss(options: BossOptions): PgBoss {
  return new PgBoss(bossOptions(options));
}

/**
 * Creates every queue of the list and brings an existing one up to its options: `createQueue`
 * alone keeps the options a queue was first created with. `policy` and `partition` are fixed at
 * creation — pg-boss refuses to update them even to the same value. A queue whose policy changed is
 * deleted with its jobs and schedules and created again when its definition allows it
 * (`recreateOnPolicyChange`: its jobs carry nothing a run of its schedule does not bring back);
 * any other refuses the migration: such a change means a queue under a new name. A queue must come
 * after the dead-letter queue it names (foreign key).
 */
export async function ensureQueues(
  boss: PgBoss,
  queues: readonly QueueDefinition[] = APP_QUEUES,
): Promise<number> {
  for (const queue of queues) {
    const existing = await boss.getQueue(queue.name);
    const policy = queue.options.policy ?? 'standard';
    if (existing !== null && (existing.policy ?? 'standard') !== policy) {
      if (queue.recreateOnPolicyChange !== true) {
        throw new Error(
          `the policy of the queue ${queue.name} changed from ${existing.policy ?? 'standard'} to ${policy}: give the queue a new name`,
        );
      }
      await boss.deleteQueue(queue.name);
    }
    await boss.createQueue(queue.name, queue.options);
    const updatable: QueueSettings = { ...queue.options };
    delete updatable.policy;
    delete updatable.partition;
    if (Object.keys(updatable).length > 0) await boss.updateQueue(queue.name, updatable);
  }
  return queues.length;
}

/**
 * The migrate step has no pool: a short-lived pg-boss on one connection creates the queues and
 * leaves. Runs after the SQL migrations, on a database that already has the pg-boss schema.
 */
export async function ensureQueuesAt(connectionString: string): Promise<number> {
  const boss = new PgBoss({
    connectionString,
    application_name: 'amin-migrate',
    max: 1,
    schema: PGBOSS_SCHEMA,
    migrate: false,
    createSchema: false,
    supervise: false,
    schedule: false,
    registerInstance: false,
    connectionTimeoutMillis: MIGRATE_CONNECT_TIMEOUT_MS,
  });
  try {
    await boss.start();
    return await ensureQueues(boss);
  } finally {
    // Also when start() failed (schema missing, server down): close the connection, so the
    // migrate step exits at once instead of after the pool's idle timeout.
    await boss.stop({ graceful: false, close: true }).catch(() => undefined);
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

Замените содержимое `apps/api/src/channels/whatsapp/whatsapp-contacts-sync.ts` целиком на:

```ts
import { Inject, Injectable } from '@nestjs/common';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import { SettingsService } from '../../settings/settings.service.js';
import type { WahaClient } from './waha-client.js';
import { WAHA_CLIENT } from './waha.providers.js';
import { WhatsAppContacts } from './whatsapp-contacts.js';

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
    let removed = await this.contacts.keepOnly(numbers);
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
    // The list as stored now: a number taken off while WAHA was asked goes now.
    removed += await this.contacts.keepOnly(await this.settings.current('whatsapp.allowedNumbers'));
    if (failed > 0) {
      this.logger.warn(
        { numbers: numbers.length, lids, removed, failed },
        'whatsapp contacts partly resolved',
      );
      throw new Error(`whatsapp contacts: ${failed} of ${numbers.length} numbers failed`);
    }
    this.logger.info({ numbers: numbers.length, lids, removed }, 'whatsapp contacts resolved');
  }
}
```

Замените содержимое `apps/api/src/channels/whatsapp/whatsapp-session-admin.ts` целиком на:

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
 * and the LIDs, also when WAHA refuses the unlinking; a next number starts afresh).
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
          try {
            await client.sessionAction('logout', signal);
          } catch (error) {
            // WAHA refused (the number was unlinked already, the session is gone): what the
            // platform knew of the number goes all the same; the administrator sees the refusal.
            const status = error instanceof WahaCallError ? error.status : undefined;
            if (status !== undefined && status >= 400 && status < 500) {
              await this.contacts.forget();
            }
            throw error;
          }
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

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `pnpm test`

Expected: PASS. `Test Files  149 passed (149)` и `Tests  2099 passed (2099)`.

- [ ] **Step 5: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Test Files  149 passed (149)` и `Tests  2099 passed (2099)`.

- [ ] **Step 6: Коммит**

```bash
git add apps/api/src apps/api/test
git commit -m "fix(whatsapp): whatsapp.contacts runs again right after a change of the list and forgets a number taken off during a run; WAHA down is no failure; unlinking forgets the number when WAHA refuses" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Run: `git status --short`

Expected: пустой вывод.

### Task 10: API оповещений

`GET /api/alerts` — что нашёл сторож, для каждого вошедшего менеджера, без данных аккаунта.

**Files:**
- Create: `packages/contracts/src/alerts.ts`, `apps/api/src/channels/channel-alerts.ts` (`ChannelAlerts`), `apps/api/src/channels/alerts.controller.ts`
- Modify: `packages/contracts/src/index.ts` (весь файл), `apps/api/src/channels/channels-web.module.ts` (весь файл)
- Test: `packages/contracts/src/alerts.spec.ts`, `apps/api/test/alerts-api.int-spec.ts`

**Interfaces:**
- Consumes (задачи 1, 6): `channelWatch`, `isRestricted`, `messages.heldAt`; (часть 3): `WAHA_CLIENT`.
- Produces: `ALERT_KINDS`, `ALERT_RESTART_REASONS`, `AlertSchema`, `Alert`, `AlertsResponseSchema`, `AlertsResponse` (`@amin/contracts`); `GET /api/alerts` → 200 `{ alerts, heldMessages }` (без сессии — 401); `WATCHDOG_SILENT_AFTER_MS`, `RESTART_SHOWN_MS`, `STARTING_SHOWN_AFTER_MS` (3, 15, 3 мин).

- [ ] **Step 1: Написать падающие тесты**

Создайте `packages/contracts/src/alerts.spec.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { AlertsResponseSchema } from './alerts.js';

describe('the alerts contracts', () => {
  it('takes the kind of an alert and its times, and nothing of the account', () => {
    expect(
      AlertsResponseSchema.parse({
        alerts: [
          {
            channel: 'whatsapp',
            kind: 'restricted',
            since: null,
            until: '2026-10-11T08:00:00.000Z',
            reason: null,
            me: { id: '996700000000@c.us' },
          },
        ],
        heldMessages: 2,
      }),
    ).toEqual({
      alerts: [
        {
          channel: 'whatsapp',
          kind: 'restricted',
          since: null,
          until: '2026-10-11T08:00:00.000Z',
          reason: null,
        },
      ],
      heldMessages: 2,
    });
  });

  it('refuses a kind or a reason nobody knows', () => {
    const alert = { channel: 'whatsapp', since: null, until: null };
    expect(
      AlertsResponseSchema.safeParse({
        alerts: [{ ...alert, kind: 'banned', reason: null }],
        heldMessages: 0,
      }).success,
    ).toBe(false);
    expect(
      AlertsResponseSchema.safeParse({
        alerts: [{ ...alert, kind: 'restarted', reason: 'boredom' }],
        heldMessages: 0,
      }).success,
    ).toBe(false);
  });
});
```

Создайте `apps/api/test/alerts-api.int-spec.ts`:

```ts
import { randomUUID } from 'node:crypto';
import { ALERT_RESTART_REASONS, AlertsResponseSchema } from '@amin/contracts';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { eq } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { Db } from '../src/db/client.js';
import { DATABASE } from '../src/db/database.module.js';
import {
  channelWatch,
  conversations,
  customers,
  messages,
  RESTART_REASONS,
} from '../src/db/schema.js';
import { signIn, type SignedInManager } from './support/auth.js';
import { createTestApp } from './support/create-test-app.js';

const MINUTE = 60_000;

/** `GET /api/alerts`: what the watchdog found, for everyone answering customers (part 5). */
describe('the alerts of the channels', () => {
  let app: NestFastifyApplication;
  let bare: NestFastifyApplication;
  let db: Db;
  let manager: SignedInManager;

  const alerts = async (on = app) => {
    const res = await on.inject({
      method: 'GET',
      url: '/api/alerts',
      headers: { cookie: manager.cookie },
    });
    expect(res.statusCode).toBe(200);
    return AlertsResponseSchema.parse(res.json());
  };
  const watched = (values: Partial<typeof channelWatch.$inferInsert>) =>
    db.insert(channelWatch).values({
      channel: 'whatsapp',
      session: 'WORKING',
      sessionSince: new Date(Date.now() - 10 * MINUTE),
      checkedAt: new Date(),
      ...values,
    });

  beforeAll(async () => {
    app = await createTestApp({
      env: {
        WAHA_URL: 'http://127.0.0.1:9',
        WAHA_API_KEY: 'test-waha-api-key-0123456789abcdef01234',
      },
    });
    bare = await createTestApp();
    db = app.get<Db>(DATABASE);
    manager = await signIn(app, { role: 'manager' });
    // What a worker of another file recorded (its watchdog runs every minute) is not this file's.
    await db.delete(channelWatch).where(eq(channelWatch.channel, 'whatsapp'));
  });

  afterEach(async () => {
    await db.delete(channelWatch).where(eq(channelWatch.channel, 'whatsapp'));
  });

  afterAll(async () => {
    await app.close();
    await bare.close();
  });

  it('knows the reasons of a restart the database knows', () => {
    expect([...ALERT_RESTART_REASONS]).toEqual([...RESTART_REASONS]);
  });

  it('needs a session, and no admin role', async () => {
    expect((await app.inject({ method: 'GET', url: '/api/alerts' })).statusCode).toBe(401);
    expect((await alerts()).alerts).toEqual([]);
  });

  it('shows none while WAHA is not configured, whatever is recorded', async () => {
    await watched({ session: 'FAILED' });

    expect((await alerts(bare)).alerts).toEqual([]);
  });

  it('shows none for a session that works', async () => {
    await watched({});

    expect((await alerts()).alerts).toEqual([]);
  });

  it.each([
    ['unavailable', 'waha_unavailable'],
    ['FAILED', 'session_down'],
    ['STOPPED', 'session_down'],
    ['none', 'session_unpaired'],
    ['SCAN_QR_CODE', 'session_unpaired'],
    ['PASSKEY_REQUIRED', 'session_unpaired'],
  ] as const)('tells a session %s as %s, since it was seen so', async (session, kind) => {
    const since = new Date(Date.now() - 5 * MINUTE);
    await watched({ session, sessionSince: since });

    expect((await alerts()).alerts).toEqual([
      { channel: 'whatsapp', kind, since: since.toISOString(), until: null, reason: null },
    ]);
  });

  it('tells a session starting for minutes as down, and not one that has just begun', async () => {
    await watched({ session: 'STARTING', sessionSince: new Date(Date.now() - MINUTE) });
    expect((await alerts()).alerts).toEqual([]);

    await db
      .update(channelWatch)
      .set({ sessionSince: new Date(Date.now() - 5 * MINUTE) })
      .where(eq(channelWatch.channel, 'whatsapp'));
    expect((await alerts()).alerts.map((alert) => alert.kind)).toEqual(['session_down']);
  });

  it('tells a restriction of WhatsApp with its end, and none once it ended', async () => {
    const until = new Date(Date.now() + 60 * MINUTE);
    await watched({ restriction: 'timelock', restrictedUntil: until });
    expect((await alerts()).alerts).toEqual([
      {
        channel: 'whatsapp',
        kind: 'restricted',
        since: null,
        until: until.toISOString(),
        reason: null,
      },
    ]);

    await db
      .update(channelWatch)
      .set({ restrictedUntil: new Date(Date.now() - MINUTE) })
      .where(eq(channelWatch.channel, 'whatsapp'));
    expect((await alerts()).alerts).toEqual([]);
  });

  it('tells a restart of lately with its reason, and not one of an hour ago', async () => {
    const restartedAt = new Date(Date.now() - 2 * MINUTE);
    await watched({ restartedAt, restartReason: 'send_failures' });
    expect((await alerts()).alerts).toEqual([
      {
        channel: 'whatsapp',
        kind: 'restarted',
        since: restartedAt.toISOString(),
        until: null,
        reason: 'send_failures',
      },
    ]);

    await db
      .update(channelWatch)
      .set({ restartedAt: new Date(Date.now() - 60 * MINUTE) })
      .where(eq(channelWatch.channel, 'whatsapp'));
    expect((await alerts()).alerts).toEqual([]);
  });

  it('tells a watchdog that has not looked for minutes', async () => {
    const checkedAt = new Date(Date.now() - 5 * MINUTE);
    await watched({ checkedAt });

    expect((await alerts()).alerts).toEqual([
      {
        channel: 'whatsapp',
        kind: 'watchdog_silent',
        since: checkedAt.toISOString(),
        until: null,
        reason: null,
      },
    ]);
  });

  it('counts the messages held for the channel', async () => {
    const [customer] = await db.insert(customers).values({}).returning({ id: customers.id });
    const [conversation] = await db
      .insert(conversations)
      .values({ customerId: customer!.id, channel: 'whatsapp', mode: 'ai' })
      .returning({ id: conversations.id });
    try {
      const before = (await alerts()).heldMessages;
      await db.insert(messages).values({
        conversationId: conversation!.id,
        channel: 'whatsapp',
        direction: 'out',
        author: 'ai',
        type: 'text',
        text: 'Ответ',
        externalId: `3EB0${randomUUID().replaceAll('-', '').slice(0, 16).toUpperCase()}`,
        status: 'queued',
        heldAt: new Date(),
        occurredAt: new Date(),
      });

      expect((await alerts()).heldMessages).toBe(before + 1);
    } finally {
      await db.delete(conversations).where(eq(conversations.id, conversation!.id));
      await db.delete(customers).where(eq(customers.id, customer!.id));
    }
  });
});
```

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `pnpm test`

Expected: FAIL — новые тесты этой задачи падают (точный вывод не снимался). Допустимы падения только в файлах тестов, которые создаёт или меняет эта задача; причина — отсутствующий модуль, функция, колонка или маршрут, которые задача добавляет.

- [ ] **Step 3: Написать реализацию**

Создайте `packages/contracts/src/alerts.ts`:

```ts
import * as z from 'zod';

/*
 * The alerts of the admin panel (spec, sections 8 and 11; stage 3, part 5): what the watchdog of a
 * channel found that the people answering customers must know — WhatsApp does not work, answer from
 * the phone; WhatsApp restricts the number. Every signed-in manager sees them; nothing of the
 * account or of a chat is in them.
 */

/**
 * - `waha_unavailable` — the WhatsApp gateway (WAHA) does not answer;
 * - `session_down` — the session stopped, failed or does not start: nothing comes in or goes out;
 * - `session_unpaired` — the session waits for a QR code: the number is not linked;
 * - `restricted` — WhatsApp restricts messages to new contacts (errors 463, 475): until `until`;
 * - `restarted` — the watchdog restarted the session lately, for `reason`;
 * - `watchdog_silent` — the watchdog itself has not looked for a while (the worker is down).
 */
export const ALERT_KINDS = [
  'waha_unavailable',
  'session_down',
  'session_unpaired',
  'restricted',
  'restarted',
  'watchdog_silent',
] as const;
export type AlertKind = (typeof ALERT_KINDS)[number];

/** Why the watchdog restarted the session (`restarted`). */
export const ALERT_RESTART_REASONS = ['session', 'send_failures', 'silence'] as const;
export type AlertRestartReason = (typeof ALERT_RESTART_REASONS)[number];

/** One alert. Times are ISO 8601. */
export const AlertSchema = z.object({
  channel: z.literal('whatsapp'),
  kind: z.enum(ALERT_KINDS),
  /** Since when it holds; null when not known. */
  since: z.iso.datetime({ offset: true }).nullable(),
  /** `restricted`: when WhatsApp lifts it; null when it did not say, and for other kinds. */
  until: z.iso.datetime({ offset: true }).nullable(),
  /** `restarted`: why; null for other kinds. */
  reason: z.enum(ALERT_RESTART_REASONS).nullable(),
});
export type Alert = z.infer<typeof AlertSchema>;

/** `GET /api/alerts`: the alerts in force, and how many outgoing messages wait for the channel. */
export const AlertsResponseSchema = z.object({
  alerts: z.array(AlertSchema).max(20),
  heldMessages: z.int().min(0),
});
export type AlertsResponse = z.infer<typeof AlertsResponseSchema>;
```

Замените содержимое `packages/contracts/src/index.ts` целиком на:

```ts
export * from './alerts.js';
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

Создайте `apps/api/src/channels/channel-alerts.ts`:

```ts
import type { Alert, AlertsResponse } from '@amin/contracts';
import { Inject, Injectable } from '@nestjs/common';
import { and, eq, isNotNull, sql } from 'drizzle-orm';
import { withoutCustomerData } from '../conversations/data-error.js';
import type { Db } from '../db/client.js';
import { InjectDb } from '../db/database.module.js';
import { type ChannelWatchRow, channelWatch, messages } from '../db/schema.js';
import { isRestricted } from './channel-watch.js';
import type { WahaClient } from './whatsapp/waha-client.js';
import { WAHA_CLIENT } from './whatsapp/waha.providers.js';

/** The watchdog runs every minute: one that has not looked for this long is not running. */
export const WATCHDOG_SILENT_AFTER_MS = 3 * 60_000;
/** A restart is shown this long after it was made. */
export const RESTART_SHOWN_MS = 15 * 60_000;
/** A session starting for longer than this is shown as down. */
export const STARTING_SHOWN_AFTER_MS = 3 * 60_000;

const iso = (date: Date | null) => date?.toISOString() ?? null;

/**
 * The alerts of the admin panel (spec, sections 8 and 11), read from what the watchdog recorded
 * (`channel_watch`) — no call to WAHA, nothing of the account or of a chat. None while WAHA is not
 * configured, or before the watchdog first looked.
 */
@Injectable()
export class ChannelAlerts {
  constructor(
    @InjectDb() private readonly db: Db,
    @Inject(WAHA_CLIENT) private readonly client: WahaClient | null,
  ) {}

  async list(now = new Date()): Promise<AlertsResponse> {
    if (this.client === null) return { alerts: [], heldMessages: 0 };
    const [row] = await withoutCustomerData('read the watch of a channel', () =>
      this.db.select().from(channelWatch).where(eq(channelWatch.channel, 'whatsapp')),
    );
    const [held] = await withoutCustomerData('count the held messages', () =>
      this.db
        .select({ count: sql<number>`count(*)::int` })
        .from(messages)
        .where(
          and(
            isNotNull(messages.heldAt),
            eq(messages.channel, 'whatsapp'),
            eq(messages.status, 'queued'),
          ),
        ),
    );
    return {
      alerts: row === undefined ? [] : alertsOf(row, now),
      heldMessages: held?.count ?? 0,
    };
  }
}

/** What the watchdog's record means for the people answering customers. */
function alertsOf(row: ChannelWatchRow, now: Date): Alert[] {
  const alerts: Alert[] = [];
  const alert = (
    kind: Alert['kind'],
    since: Date | null,
    extra: Partial<Pick<Alert, 'until' | 'reason'>> = {},
  ) =>
    alerts.push({
      channel: 'whatsapp',
      kind,
      since: iso(since),
      until: null,
      reason: null,
      ...extra,
    });
  if (now.getTime() - row.checkedAt.getTime() > WATCHDOG_SILENT_AFTER_MS) {
    alert('watchdog_silent', row.checkedAt);
  }
  switch (row.session) {
    case 'unavailable':
      alert('waha_unavailable', row.sessionSince);
      break;
    case 'none':
    case 'SCAN_QR_CODE':
    case 'PASSKEY_REQUIRED':
    case 'PASSKEY_CONFIRMATION_REQUIRED':
      alert('session_unpaired', row.sessionSince);
      break;
    case 'STOPPED':
    case 'FAILED':
      alert('session_down', row.sessionSince);
      break;
    case 'STARTING':
      if (now.getTime() - row.sessionSince.getTime() > STARTING_SHOWN_AFTER_MS) {
        alert('session_down', row.sessionSince);
      }
      break;
    default:
      break;
  }
  if (isRestricted(row, now)) {
    alert('restricted', null, { until: iso(row.restrictedUntil) });
  }
  if (
    row.restartedAt !== null &&
    row.restartReason !== null &&
    now.getTime() - row.restartedAt.getTime() <= RESTART_SHOWN_MS
  ) {
    alert('restarted', row.restartedAt, { reason: row.restartReason });
  }
  return alerts;
}
```

Создайте `apps/api/src/channels/alerts.controller.ts`:

```ts
import type { AlertsResponse } from '@amin/contracts';
import { Controller, Get } from '@nestjs/common';
import { ChannelAlerts } from './channel-alerts.js';

/**
 * `GET /api/alerts`: the alerts of the channels for every signed-in manager (spec, section 8: when
 * WhatsApp does not work, everyone answering customers must know to answer from the phone).
 */
@Controller('alerts')
export class AlertsController {
  constructor(private readonly alerts: ChannelAlerts) {}

  @Get()
  list(): Promise<AlertsResponse> {
    return this.alerts.list();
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
import { LidDirectory } from './whatsapp/lid-directory.js';
import { WahaIntake } from './whatsapp/waha-intake.js';
import { wahaClientProvider } from './whatsapp/waha.providers.js';
import { WhatsAppContacts } from './whatsapp/whatsapp-contacts.js';
import { WhatsAppSessionAdmin } from './whatsapp/whatsapp-session-admin.js';
import { WebhookController } from './webhook.controller.js';
import { CHANNEL_INTAKES, WebhookReceiver } from './webhook-receiver.js';

/**
 * The channels in the web role: their webhooks (spec, section 3, module `channels`), the
 * «Каналы» section and the alerts of the watchdog (`/api/alerts`). WhatsApp comes through WAHA; a new channel adds its intake to CHANNEL_INTAKES.
 * The database, the queue and the settings come from their global modules.
 */
@Module({
  controllers: [WebhookController, ChannelsController, AlertsController],
  providers: [
    ChannelAlerts,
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

Expected: PASS. `Test Files  151 passed (151)` и `Tests  2116 passed (2116)`.

- [ ] **Step 5: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Test Files  151 passed (151)` и `Tests  2116 passed (2116)`.

- [ ] **Step 6: Коммит**

```bash
git add apps/api/src apps/api/test packages/contracts/src
git commit -m "feat(alerts): GET /api/alerts tells every manager what the watchdog found, nothing of the account" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Run: `git status --short`

Expected: пустой вывод.

### Task 11: Оповещения в админке

Над каждой страницей: что не так с WhatsApp и что делать; администратору — ссылка на «Каналы».

**Files:**
- Create: `apps/admin/src/api/alerts.ts`, `apps/admin/src/alerts/use-alerts.ts`, `apps/admin/src/alerts/channel-alerts.tsx`
- Modify: `apps/admin/src/layout/app-layout.tsx` (весь файл: `ChannelAlerts` над страницей), `apps/admin/src/i18n/ru.ts` (весь файл: `alerts.*`)
- Test: `apps/admin/src/alerts/channel-alerts.spec.tsx`

**Interfaces:**
- Consumes (задача 10): `GET /api/alerts`, `AlertsResponseSchema`; (этап 1): `apiRequest`, `useCurrentManager`, `formatDateTime`.
- Produces: `getAlerts(signal)`, `useAlerts(enabled)` (`ALERTS_KEY`, `ALERTS_POLL_MS` — 60 с), `ChannelAlerts`.

- [ ] **Step 1: Написать падающие тесты**

Создайте `apps/admin/src/alerts/channel-alerts.spec.tsx`:

```tsx
import type { Alert, AlertsResponse } from '@amin/contracts';
import { screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { formatDateTime } from '../format.js';
import { type FetchMock, mockFetch } from '../test/fetch-mock.js';
import { MANAGER, renderApp } from '../test/render-app.js';

/** A manager without the admin role. */
const STAFF = { ...MANAGER, id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d11', role: 'manager' } as const;
const SINCE = '2026-10-10T08:00:00.000Z';
const UNTIL = '2026-10-11T08:00:00.000Z';

const alert = (overrides: Partial<Alert>): Alert => ({
  channel: 'whatsapp',
  kind: 'session_down',
  since: SINCE,
  until: null,
  reason: null,
  ...overrides,
});

function signedIn(manager: typeof MANAGER | typeof STAFF, alerts: AlertsResponse): FetchMock {
  const api = mockFetch();
  api.on('GET', '/auth/me', { status: 200, body: manager });
  api.on('GET', '/alerts', { status: 200, body: alerts });
  return api;
}

describe('the alerts of the channels', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('tells every manager that WhatsApp does not work and to answer from the phone', async () => {
    signedIn(STAFF, { alerts: [alert({})], heldMessages: 2 });
    renderApp('/');

    expect(await screen.findByText('WhatsApp не работает')).toBeInTheDocument();
    expect(screen.getByText(/Отвечайте клиентам с телефона/)).toBeInTheDocument();
    expect(screen.getByText(`С ${formatDateTime(SINCE)}`)).toBeInTheDocument();
    expect(screen.getByText(/Исходящих ждут канала: 2/)).toBeInTheDocument();
    // «Каналы» are an administrator's.
    expect(screen.queryByRole('link', { name: 'Открыть «Каналы»' })).not.toBeInTheDocument();
  });

  it('gives an administrator the way to «Каналы»', async () => {
    const api = signedIn(MANAGER, {
      alerts: [alert({ kind: 'session_unpaired' })],
      heldMessages: 0,
    });
    api.on('GET', '/channels/whatsapp', {
      status: 200,
      body: { configured: true, session: 'SCAN_QR_CODE', connectedAt: null },
    });
    api.on('GET', '/channels/whatsapp/qr', {
      status: 200,
      body: { image: 'data:image/png;base64,iVBORw0KGgo=' },
    });
    const { user } = renderApp('/');

    await user.click(await screen.findByRole('link', { name: 'Открыть «Каналы»' }));

    expect(await screen.findByRole('heading', { name: 'Каналы' })).toBeInTheDocument();
  });

  it('tells a restriction of WhatsApp with its end, and a restart with its reason', async () => {
    signedIn(STAFF, {
      alerts: [
        alert({ kind: 'restricted', since: null, until: UNTIL }),
        alert({ kind: 'restarted', reason: 'send_failures' }),
      ],
      heldMessages: 0,
    });
    renderApp('/');

    expect(await screen.findByText('WhatsApp ограничил номер')).toBeInTheDocument();
    expect(screen.getByText(new RegExp(`Снимется ${formatDateTime(UNTIL)}`))).toBeInTheDocument();
    expect(screen.getByText(/Причина: несколько отправок подряд не прошли/)).toBeInTheDocument();
  });

  it('shows nothing while all is well, nor when the alerts cannot be read', async () => {
    const api = signedIn(STAFF, { alerts: [], heldMessages: 0 });
    renderApp('/');

    await waitFor(() =>
      expect(api.calls().some((call) => call.route === 'GET /api/alerts')).toBe(true),
    );
    expect(screen.queryByText(/WhatsApp/)).not.toBeInTheDocument();

    vi.unstubAllGlobals();
    const failing = mockFetch();
    failing.on('GET', '/auth/me', { status: 200, body: STAFF });
    failing.on('GET', '/alerts', {
      status: 500,
      body: { statusCode: 500, code: 'INTERNAL_ERROR', message: 'Internal server error' },
    });
    renderApp('/');

    expect(await screen.findAllByText(/Анна/)).not.toHaveLength(0);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('asks nothing of a manager who must change the password first', async () => {
    const api = signedIn({ ...STAFF, mustChangePassword: true } as never, {
      alerts: [alert({})],
      heldMessages: 0,
    });
    renderApp('/change-password');

    expect(await screen.findByRole('heading', { name: 'Смена пароля' })).toBeInTheDocument();
    expect(api.calls().some((call) => call.route === 'GET /api/alerts')).toBe(false);
  });
});
```

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `pnpm test`

Expected: FAIL — новые тесты этой задачи падают (точный вывод не снимался). Допустимы падения только в файлах тестов, которые создаёт или меняет эта задача; причина — отсутствующий модуль, функция, колонка или маршрут, которые задача добавляет.

- [ ] **Step 3: Написать реализацию**

Создайте `apps/admin/src/api/alerts.ts`:

```ts
import { type AlertsResponse, AlertsResponseSchema } from '@amin/contracts';
import { apiRequest } from './client.js';

export function getAlerts(signal?: AbortSignal): Promise<AlertsResponse> {
  return apiRequest('/alerts', { schema: AlertsResponseSchema, signal });
}
```

Создайте `apps/admin/src/alerts/use-alerts.ts`:

```ts
import { useQuery } from '@tanstack/react-query';
import { getAlerts } from '../api/alerts.js';

export const ALERTS_KEY = ['alerts'] as const;
/** The watchdog looks once a minute: the panel asks as often. */
export const ALERTS_POLL_MS = 60_000;

/**
 * The alerts of the channels, asked for again every minute while a page is open. `enabled`: only
 * for a manager who may use the panel (not one who must change the password first).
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

Создайте `apps/admin/src/alerts/channel-alerts.tsx`:

```tsx
import type { Alert as ChannelAlert } from '@amin/contracts';
import { Alert, Anchor, Stack, Text } from '@mantine/core';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { useCurrentManager } from '../auth/session.js';
import { formatDateTime } from '../format.js';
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

Expected: PASS. `Test Files  152 passed (152)` и `Tests  2121 passed (2121)`.

- [ ] **Step 5: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Test Files  152 passed (152)` и `Tests  2121 passed (2121)`.

- [ ] **Step 6: Коммит**

```bash
git add apps/admin/src
git commit -m "feat(admin): the alerts of the channels above every page: answer from the phone while WhatsApp does not work" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Run: `git status --short`

Expected: пустой вывод.

### Task 12: Недописанные файлы и документация

Перенос части 2: `cleanup.run` убирает `*.part` старше суток. README — сторож, сверка, удержание, оповещения; в карте этапа — «Переносы из части 5».

**Files:**
- Modify: `apps/api/src/files/file-storage.ts` (весь файл: `sweep?`), `apps/api/src/files/local-file-storage.ts` (весь файл: `sweep`), `apps/api/src/worker/cleanup.service.ts` (весь файл: `partialFiles`, `PARTIAL_FILE_MAX_AGE_MS`, хранилище — необязательная зависимость), `apps/api/src/channels/channels-worker.module.ts` (весь файл: экспорт `FILE_STORAGE`), `README.md` (весь файл), `docs/superpowers/plans/2026-10-09-stage-3/README.md` (весь файл: подраздел «Переносы из части 5 (план)»)
- Test: `apps/api/src/files/local-file-storage.spec.ts` (весь файл), `apps/api/test/media-cleanup.int-spec.ts`

**Interfaces:**
- Consumes (часть 2): `FileStorage`, `LocalFileStorage`, `CleanupService`, `FILE_STORAGE`.
- Produces: `FileStorage.sweep?(before): Promise<number>`; `CleanupResult.partialFiles`; `PARTIAL_FILE_MAX_AGE_MS` (сутки).

- [ ] **Step 1: Написать падающие тесты**

Замените содержимое `apps/api/src/files/local-file-storage.spec.ts` целиком на:

```ts
import { mkdir, mkdtemp, readdir, readFile, rm, utimes, writeFile } from 'node:fs/promises';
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

  it('sweeps the temporary files of writes older than a moment, and nothing else', async () => {
    const day = 24 * 60 * 60_000;
    await mkdir(join(root, 'whatsapp/2026/10'), { recursive: true });
    const write = async (name: string, ageMs: number) => {
      const path = join(root, 'whatsapp/2026/10', name);
      await writeFile(path, 'x');
      const at = new Date(Date.now() - ageMs);
      await utimes(path, at, at);
    };
    await write('abc-1.0123456789ab.part', 2 * day);
    await write('abc-2.ba9876543210.part', 60_000);
    await write('abc-3', 2 * day);
    await write('notes.part', 2 * day);

    expect(await storage.sweep(new Date(Date.now() - day))).toBe(1);

    expect((await readdir(join(root, 'whatsapp/2026/10'))).sort()).toEqual([
      'abc-2.ba9876543210.part',
      'abc-3',
      'notes.part',
    ]);
  });

  it('sweeps nothing before anything was written', async () => {
    expect(await new LocalFileStorage(join(root, 'not-yet')).sweep(new Date())).toBe(0);
  });
});
```

Создайте `apps/api/test/media-cleanup.int-spec.ts`:

```ts
import { mkdir, mkdtemp, readdir, rm, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { INestApplicationContext } from '@nestjs/common';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { loadConfig } from '../src/config/config.js';
import { CleanupService, PARTIAL_FILE_MAX_AGE_MS } from '../src/worker/cleanup.service.js';
import { createWorkerApp } from '../src/worker/create-worker-app.js';

/** The cleanup of the files of messages a killed worker left half-written (stage 3, part 5). */
describe('the cleanup of half-written files', () => {
  let app: INestApplicationContext;
  let mediaDir: string;

  beforeAll(async () => {
    mediaDir = await mkdtemp(join(tmpdir(), 'amin-media-cleanup-'));
    app = await createWorkerApp(
      loadConfig({
        NODE_ENV: 'test',
        LOG_LEVEL: 'silent',
        DATABASE_URL: inject('databaseUrl'),
        MEDIA_DIR: mediaDir,
        AMIN_RELEASE_CHECK: '1',
      }),
    );
  });

  afterAll(async () => {
    await app.close();
    await rm(mediaDir, { recursive: true, force: true });
  });

  it('removes those older than a day from MEDIA_DIR, and keeps the files and the fresh ones', async () => {
    const month = join(mediaDir, 'whatsapp/2026/10');
    await mkdir(month, { recursive: true });
    const old = new Date(Date.now() - PARTIAL_FILE_MAX_AGE_MS - 60_000);
    await writeFile(join(month, 'abc-1.0123456789ab.part'), 'half');
    await utimes(join(month, 'abc-1.0123456789ab.part'), old, old);
    await writeFile(join(month, 'abc-2.0123456789ab.part'), 'being written');
    await writeFile(join(month, 'abc-3'), 'whole');
    await utimes(join(month, 'abc-3'), old, old);

    // The sweep runs in the first quarter of an hour only: the next whole hour is such a time.
    const hour = new Date(Math.ceil(Date.now() / 3_600_000) * 3_600_000);
    const result = await app.get(CleanupService).run(hour);

    expect(result.partialFiles).toBe(1);
    expect((await readdir(month)).sort()).toEqual(['abc-2.0123456789ab.part', 'abc-3']);
  });
});
```

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `pnpm test`

Expected: FAIL — новые тесты этой задачи падают (точный вывод не снимался). Допустимы падения только в файлах тестов, которые создаёт или меняет эта задача; причина — отсутствующий модуль, функция, колонка или маршрут, которые задача добавляет.

- [ ] **Step 3: Написать реализацию**

Замените содержимое `apps/api/src/files/file-storage.ts` целиком на:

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
  /**
   * Removes what writes left half-done before `before` (a worker killed in the middle of a `put`:
   * its temporary file stays) and says how many. Whole files are never touched. A storage that
   * leaves nothing half-done has none.
   */
  sweep?(before: Date): Promise<number>;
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

Замените содержимое `apps/api/src/files/local-file-storage.ts` целиком на:

```ts
import { randomBytes } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { mkdir, readdir, rename, rm, stat } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import type { Readable } from 'node:stream';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { type FileStorage, FileTooLargeError } from './file-storage.js';

/** Lower-case letters, digits and dashes, in parts separated by single slashes. */
const KEY = /^[a-z0-9-]{1,100}(?:\/[a-z0-9-]{1,100}){0,5}$/;
/** The temporary file of a write: the key's file name, a random part, `.part`. */
const PARTIAL = /(?:^|\/)[a-z0-9-]{1,100}\.[0-9a-f]{12}\.part$/;

/**
 * FileStorage in a directory of the server (`MEDIA_DIR`). A file is written next to its place under
 * a temporary name and renamed into it once complete, so a reader never sees half a file and two
 * writes of one key leave one whole file; a write the process did not live to finish leaves its
 * temporary file, which `sweep` removes. Keys are checked: nothing outside the directory is ever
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

  /** Removes the temporary files (`<key>.<random>.part`) last written before `before`. */
  async sweep(before: Date): Promise<number> {
    let names: string[];
    try {
      names = await readdir(this.root, { recursive: true });
    } catch (error) {
      // Nothing was ever written: the directory is not there yet.
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return 0;
      throw error;
    }
    let removed = 0;
    for (const name of names) {
      if (!PARTIAL.test(name)) continue;
      const path = join(this.root, name);
      const file = await stat(path).catch(() => undefined);
      if (file?.isFile() !== true || file.mtime.getTime() >= before.getTime()) continue;
      await rm(path, { force: true });
      removed += 1;
    }
    return removed;
  }

  #path(key: string): string {
    if (!KEY.test(key)) throw new Error('a file key must be lower-case letters, digits, - and /');
    return join(this.root, key);
  }
}
```

Замените содержимое `apps/api/src/worker/cleanup.service.ts` целиком на:

```ts
import { Inject, Injectable, Optional } from '@nestjs/common';
import { eq, lt, or, sql } from 'drizzle-orm';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import { LOGIN_WINDOW_MS } from '../auth/login-attempts.service.js';
import { SESSION_ABSOLUTE_MS } from '../auth/sessions.service.js';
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
 * more than 30 days ago (`removeOldChannelEvents`), and the files of messages a killed worker left
 * half-written more than a day ago (FileStorage.sweep; none without a storage; in the first quarter
 * of every hour only).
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
      partialFiles,
    };
    this.logger.info(result, 'cleanup done');
    return result;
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
import { ChannelWatch } from './channel-watch.js';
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
        { provide: PACE_OF_SENDING, useValue: SEND_PACE },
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

- [ ] **Step 4: Документация**

README: очереди (`recreateOnPolicyChange`, ключ расписания, `channel.watchdog`, `channel.reconcile`, `stately`), `cleanup.run` (`*.part`), настройки (группа «Сторож и сверка», возраст сообщения без ответа AI), «Диалоги» (повтор `missing`, позднее сообщение и пометка, время смены режима, повтор без блокировок, `unpaired`, удержание, сторож, сверка, оповещения, «Отвязать» при отказе WAHA), «Админка» (оповещения). Карта этапа — подраздел «Переносы из части 5 (план)» после «Переносов из части 3»; раздел «Итоги частей» заполняется после выполнения.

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
- Группа «Поиск»: время на запрос к поставщику (3–120 с, по умолчанию 15), одновременных запросов к поставщику (1–10, 2), предел размера ответа (1–256 МиБ, 32), запросов к поставщикам на один поиск (1–30, 6), срок кеша поиска (0–60 мин, 5; 0 — без кеша), предложений для AI (1–20, 8). Первые три действуют в каждом запросе к поставщику (раздел «Поставщики»), запросы на поиск и срок кеша — в поиске (раздел «Поиск»), предложения для AI прочитает этап 4. Группа «Бизнес»: курс сома — сомов за единицу USD, EUR, RUB, KZT (у каждой валюты свой курс или никакого; от 0,0001 до 10 000, не больше четырёх знаков после запятой); по умолчанию курсов нет: справочную цену в сомах поиск покажет только для валюты с курсом. Группа «WhatsApp»: разрешённые номера (`whatsapp.allowedNumbers`) — до 20 номеров в международном формате, хранятся цифрами без `+` (`996555123456`; `PhoneNumberSchema` и `normalizePhoneNumber` в `packages/contracts/src/phone-numbers.ts`), каждый один раз; по умолчанию список пуст (раздел «Диалоги»). В форме админки номера вводятся по одному в строке, с `+`, пробелами, скобками и дефисами; повтор убирается, строка, которая не номер, называется по её номеру. Там же — возраст сообщения, старше которого AI не отвечает (`whatsapp.maxReplyAgeMinutes`, 1–1440 мин, по умолчанию 30). Группа «Сторож и сверка» (раздел «Диалоги»): порог тишины канала (0–1440 мин, по умолчанию 0 — не перезапускать из-за тишины), период сверки (1–60 мин, 5), сбоев отправки подряд до перезапуска сессии (1–20, 3). Остальные группы спецификации (AI, темп ответа и другие) добавят их части и этапы.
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
- **Чтение события** (`webhook.process`, `ChannelEventProcessor`): шлюз канала переводит событие в изменения (сообщение клиента, сообщение с телефона, правка, удаление, статус, реакция клиента, «сессия работает»); у WhatsApp — `WahaEventReader` по схемам OpenAPI (только документированные поля, `_data` движка не читается): клиент — номер и его LID, номер первым; сообщение старше первого подключения номера не добавляется (история не импортируется); контакт с перепиской до подключения начинает диалог в режиме `human` (`preexisting`); файл описывается по `media.mimetype` (WAHA сам медиа не скачивает); статусы — только наших сообщений; реакция с телефона не хранится. Если номер — одного клиента, а LID — другого, в журнал пишется предупреждение с UUID клиентов, их записывает слой данных — со своей проверкой списка (вторая линия). Идентификатор сообщения — в одной форме: `canonicalMessageId` (`apps/api/src/channels/whatsapp/waha-ids.ts`) отрезает приставку `true_/false_<чат>_` и участника группы. Сообщению с файлами — задача `media.fetch` на каждый ещё не сохранённый файл. Изменение сообщения, которого ещё нет (правка, удаление, статус или реакция обогнали своё сообщение), повторяется, пока событию меньше 2 минут (`ChannelEventNotReadyError`), но не на последней попытке; потом ничего не меняет (`missing` в журнале). Сообщение клиента старше `whatsapp.maxReplyAgeMinutes` к моменту записи (WAHA доставил поздно, нашла сверка) — «позднее»: диалог в режиме `ai` получает пометку `attention = 'late_message'`, ответ AI в него не ставится (`late`), пометку снимает менеджер — взяв диалог, вернув его AI, закрыв или ответив из админки. Сообщение с телефона старше последней смены режима (`conversations.mode_changed_at`: менеджер вернул диалог AI позже) записывается, но режим не меняет и ответы AI не отменяет. Повтор сообщения (повтор доставки, эхо нашей отправки, сверка) узнаётся по `external_id` без блокировок. Событие формы, которой шлюз не знает, сразу уходит в «Ошибки» с нашим id события; `session.status` = `SCAN_QR_CODE` (номер отвязан, в том числе с телефона) стирает момент подключения и LID, известные до этого события. Событие отмечается `processed_at` в конце: повтор до этого применяет его ещё раз, ничего не удваивая.
- **Файлы** (`media.fetch`, `MediaFetcher`): файл копируется из канала сразу, потоком, в хранилище `FileStorage` (`apps/api/src/files/`); пока S3 нет — каталог `MEDIA_DIR` на сервере (`LocalFileStorage`: запись во временный файл и переименование; ключ — `<канал>/<год>/<месяц>/<id вложения>`, без данных клиента). Не больше 25 МиБ (`MEDIA_MAX_BYTES`) и 15 с на попытку. У WhatsApp файл запрашивается у WAHA для этого сообщения (`GET /api/default/chats/{чат}/messages/{id}?downloadMedia=true`), затем скачивается по его адресу — только с адреса самого WAHA (`<WAHA_URL>/api/files/…`), ключ другому хосту не уходит. Файл, которого у канала уже нет, и слишком большой — вложение `failed` с причиной; другой сбой повторяется, последняя попытка тоже отмечает `failed`; без `MEDIA_DIR` — `failed` и задача в «Ошибках». Для контакта не из списка файл не забирается.
- **Исходящие.** `OutgoingMessages.queueReply` (ответ AI — этап 4, ответ менеджера — часть 6): под блокировкой строки диалога, только контакту из списка и только в существующий диалог (система не пишет первой) — сообщение `queued` и задача `message.send` в одной транзакции. Ответ менеджера переводит диалог в `human` и отменяет неотправленные ответы AI; ответ AI в диалог `human` не ставится. `message.send` (`MessageSender`) сначала берёт у канала идентификатор сообщения и сохраняет его в `external_id`: каждая попытка отправляет тот же, а эхо нашей отправки от WAHA (`true_…`) находит его и считается повтором, а не сообщением с телефона. Затем короткая транзакция захвата — строка диалога, потом строка сообщения (тот же порядок, что у `ConversationModes` и сообщения с телефона): дальше идёт только сообщение, всё ещё `queued`; ответ AI в диалоге, который взял менеджер, — `cancelled`; клиент без номеров из списка — `failed`, а канал получает только номера клиента из списка. Ответ идёт как у человека: первая задача (после темпа) отмечает `typing_until` и показывает «прочитано» и «печатает…» (`sendSeen`, `startTyping`), вторая — в момент `typing_until` (пауза по длине ответа, 2–8 с и до 1,5 с случайно) — `stopTyping`, `sendText` с заранее выданным `id` и присутствие `offline`. Перед отправкой захват берёт аренду `sending_until` (60 с): вторая задача того же сообщения в это время ждёт её конца, поэтому пересекающиеся задачи отправляют один раз; в той же транзакции ставится задача-сторож на конец аренды. Сразу перед вызовом канала сообщение перечитывается: если менеджер взял диалог после захвата, ответ AI не уходит. Затем `sent` (и тогда, когда менеджер отменил ответ во время вызова: канал его уже получил). Аренда, оставшаяся после попытки, которая не сообщила исхода (worker убит, база недоступна между отправкой и записью), — `failed` с причиной «an attempt to send it ended without an answer; it is not sent again»: второй раз сообщение вслепую не уходит (повтор с тем же `id` в WAHA проверяется в части 4). Отказ канала навсегда — `failed` и задача сразу в «Ошибках»; другой сбой повторяется, последняя попытка отмечает `failed`. Причина сбоя — фраза о канале, без номера и текста. **Удержание** (часть 5): пока сессия по последней проверке сторожа не работает — или WhatsApp ограничил номер (ошибки 463, 475, `/timelock`, `/capping`), а диалог с новым контактом (не `preexisting` и ни одно наше сообщение до него не дошло), — сообщение не отправляется и не проваливается: остаётся `queued` с `held_at` и без задачи; ответ WAHA 463 или 475 на отправку тоже удерживает сообщение и записывает ограничение. Сторож возвращает удержанные сообщения в очередь, когда канал снова может их принять (спецификация, раздел 11: «после нового QR-кода очередь отправляется»).
- **Темп** (`send-pace.ts`, `SEND_PACE`; ответ, который «печатается», считается ушедшим в момент отправки): не больше 6 исходящих номера в минуту, 20 одному контакту в час и пауза 5–10 с между исходящими одного диалога (стартовые значения, вопрос 7 спецификации; в части 6 станут настройками группы «WhatsApp»). Сообщение сверх предела не ждёт внутри задачи: в той же транзакции захвата ставится новая задача `message.send` со временем старта, когда предел позволит. Время исходящего (`occurred_at`) — момент отправки. Запросы темпа и отмены ответов AI идут по индексам миграции `0014_messages_send_indexes` (`messages (status, occurred_at) WHERE direction = 'out'` и `messages (conversation_id) WHERE status = 'queued'`).
- **Раздел «Каналы»** (только `admin`; `GET /api/channels/whatsapp`, `GET …/qr`, `POST …/start`, `…/restart`, `…/logout`; `WhatsAppSessionAdmin`): состояние сессии WAHA и момент подключения — без номера и имени аккаунта; QR-код (PNG, пока сессия ждёт его; обновляется сам); «Подключить» создаёт сессию или заново записывает её конфигурацию из кода и запускает её; «Перезапустить»; «Отвязать номер» (`logout`, с подтверждением) стирает момент подключения и LID — и тогда, когда WAHA отказал в отвязке (4xx). Каждое действие — после проверки администратора под блокировкой доступа (`underAdminAccessLock`), вызов WAHA — вне транзакции; в журнале — кто и что, без ключей и номера. WAHA не ответил — 424 `CHANNEL_UNAVAILABLE`, не настроен — 409 `CHANNEL_NOT_CONFIGURED`.
- **Сторож** (`channel.watchdog`, `WhatsAppWatchdog`, раз в минуту): спрашивает у WAHA состояние сессии, а когда она работает — ограничения WhatsApp на новые контакты (`GET /api/sessions/default/timelock` и `…/capping`), и записывает увиденное в `channel_watch` (миграция `0016_channel_watch`: состояние и с какого момента, ограничение и время его снятия, последний перезапуск и причина, докуда дошла сверка). WAHA не ответил — состояние `unavailable`, не сбой задачи. Сессию привязанного номера перезапускает (`restart`), если она `STOPPED` или `FAILED`, запускается дольше 3 минут, отправки не прошли подряд `watchdog.sendFailuresBeforeRestart` раз после последней принятой (отказ из-за списка номеров не считается) или событий разрешённых чатов нет дольше `watchdog.silenceMinutes` (0 — никогда); не чаще раза в 10 минут, никогда при ограничении WhatsApp и никогда в ожидании QR-кода (это работа для человека с телефоном). Сессия в ожидании QR-кода при известном моменте подключения — номер отвязан: момент подключения и LID стираются. Пока сессия работает, сторож возвращает удержанные сообщения (новым контактам — только без ограничения) и ставит сверку: сразу после восстановления и раз в `watchdog.reconcileMinutes`. В журнале — состояния, причины и счёты, без номеров.
- **Сверка** (`channel.reconcile`, `WhatsAppReconciler`): читает последние сообщения только чатов номеров из списка — `<номер>@c.us` и `<LID>@lid`, если WAHA дал номеру LID (`GET /api/default/chats/{чат}/messages`, до 100, по времени, без файлов), за окно от конца прошлой сверки минус 10 минут (первая — час назад), не раньше первого подключения номера и не дальше суток. Сообщение, которого нет в базе (сравнение по `external_id` без блокировок), становится событием `message.any` с `source_id` `reconcile:<id>` (только читаемые поля, без `_data`) и задачей `webhook.process` в одной транзакции — дальше оно читается как любое: снова список, история до подключения не добавляется, «позднее» получает пометку для менеджера, файл забирается. Сверка только добавляет: правки и удаления во время разрыва не восстанавливаются. Сбой одного номера не мешает остальным; задача проваливается в конце и повторяется, окно не сдвигается.
- **Оповещения** (`GET /api/alerts`, любой вошедший менеджер; `ChannelAlerts`): из `channel_watch`, без вызова WAHA и без данных аккаунта — WAHA не отвечает, сессия не работает (остановлена, сбой, запускается дольше 3 минут), номер не привязан, ограничение WhatsApp со временем снятия, перезапуск сторожем за последние 15 минут с причиной, сторож не проверял дольше 3 минут; плюс число удержанных сообщений. Админка показывает их над каждой страницей и обновляет раз в минуту (раздел «Админка»).
- Переменные (`.env.example`): `WAHA_URL` и `WAHA_API_KEY` — вместе или ни одной (адрес — только схема, хост и порт); `WAHA_WEBHOOK_URL` — куда WAHA шлёт webhook (по умолчанию `http://web:3000/api/webhooks/whatsapp`, мимо Caddy); `WAHA_WEBHOOK_HMAC_KEY` — не меньше 32 символов без пробелов (`openssl rand -hex 32`); `MEDIA_DIR` — абсолютный путь. На сервере их задаёт `deploy/compose.yaml` (раздел «Сервер и деплой»).

## Админка

- `apps/admin` — одностраничное приложение на React 19 и Mantine 9. Все тексты интерфейса — в `apps/admin/src/i18n/ru.ts`; второй язык добавляется вторым файлом с теми же ключами. Клиент API (`src/api/client.ts`) ходит на `/api` того же сайта с cookie сессии и любую неудачу превращает в `ApiRequestError` с `code` — в том числе ответ не в формате API (страница прокси, обрыв связи), поэтому страницы обрабатывают один тип ошибки. Ответ 401 на любой запрос — сессия кончилась: админка забывает менеджера и показывает форму входа, а после входа возвращает на ту же страницу. Ответ 403 `PASSWORD_CHANGE_REQUIRED` или `FORBIDDEN` заставляет заново спросить сервер о менеджере (и перейти к смене пароля или показать «Нет доступа»); разделы только для администратора скрыты из меню остальных и открываются им страницей «Нет доступа». Выход считается выполненным, только когда сервер его подтвердил: при сбое сеанс остаётся открытым, и админка говорит об этом.
- Разделы («Поиск туров», «Менеджеры», «Поставщики», «Настройки», «Каналы», «Ошибки») загружаются отдельными файлами при первом открытии (`lazySection` в `apps/admin/src/app.tsx`; пока файл идёт — индикатор загрузки): вход и главная страница их не ждут, а новый раздел не утяжеляет основной файл. Раздел, который не открылся, не гасит админку (`SectionBoundary` в `apps/admin/src/layout/section-boundary.tsx`): меню остаётся, а на месте раздела — «Админка обновилась — обновите страницу.» с кнопкой «Обновить страницу», если его файла уже нет (вкладка, открытая до выкладки, просит файлы прежней сборки), или короткое сообщение при любой другой ошибке; другой пункт меню открывается заново. Основной файл сборки — около 390 КБ, сборка предупреждает о файле больше 1024 КБ.
- Над каждой страницей — оповещения каналов (`apps/admin/src/alerts/channel-alerts.tsx`, `GET /api/alerts` раз в минуту): WhatsApp не работает — отвечайте с телефона, номер не привязан, ограничение WhatsApp с временем снятия, перезапуск сторожем, число исходящих, ждущих канала; администратору — ссылка на «Каналы». Пока всё в порядке или оповещения не прочитались — ничего; менеджеру, который должен сменить пароль, оповещения не запрашиваются.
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
  - `watchdog.silenceMinutes`: `integerSetting` не выражает «0 или не меньше 60»; сейчас это только подсказка в `ru.ts`. Потолок перезапусков ограничивает вред значения 1.
- **Решение о сроке хранения вложений.** Удаление файла вместе со строкой `attachments` (`FileStorage.remove` по-прежнему нигде не вызывается: строки не удаляются); `*.part` старше суток уже убирает `cleanup.run`.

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
```

- [ ] **Step 5: Убедиться, что тесты проходят**

Run: `pnpm test`

Expected: PASS. `Test Files  153 passed (153)` и `Tests  2124 passed (2124)`.

- [ ] **Step 6: Прогнать все проверки и проверку в браузере**

Run: `pnpm check`

Expected: код выхода 0; `Test Files  153 passed (153)` и `Tests  2124 passed (2124)`.

Нужен запущенный PostgreSQL разработки (`pnpm db:up`) и Google Chrome.

Run: `pnpm build && bash scripts/e2e-smoke.sh`

Expected: `pnpm build` и `bash scripts/e2e-smoke.sh` завершаются с кодом 0, `e2e exit: 0 3 passed`, `error lines: 0`.

- [ ] **Step 7: Коммит**

```bash
git add README.md docs apps/api/src apps/api/test
git commit -m "feat(cleanup): files left half-written are removed after a day; docs: the watchdog and the reconcile, carry-overs of part 5" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Run: `git status --short`

Expected: пустой вывод.
