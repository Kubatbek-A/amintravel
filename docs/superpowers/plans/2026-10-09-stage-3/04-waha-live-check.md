# Этап 3, часть 4. Проверка WAHA на личном номере — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Сообщения разрешённого номера, которые сейчас теряются, доходят до платформы. Личный номер владельца привязан к WAHA (GOWS 2026.9.2) 2026-10-11, сессия `WORKING`, в списке один тестовый номер, его LID известен — но первое же сообщение с этого номера отброшено при приёме как `no-chat`: у GOWS в сообщении `to` всегда `null` (OpenAPI обещает строку), а чат своего сообщения есть только в его идентификаторе (`true_<чат>_<id>`). Часть делает четыре вещи. (1) **Запись форм событий** — временная, выключенная по умолчанию диагностика: пока владелец её включил (не дольше часа), web запоминает форму каждого подписанного webhook WAHA — имена полей, типы, идентификаторы с цифрами, заменёнными на `9`, — и что с ним стало; ни номера, ни текста; читается командой на сервере. Так видно, какие формы на самом деле шлёт GOWS, а не угадывается. (2) **Разбор под GOWS**: чат сообщения — `from` входящего, `to` своего, а где `to` пуст, — чат из идентификатора; `from` своего сообщения (сам аккаунт) чатом не бывает; чат с самим аккаунтом (номер или LID из `me`) отбрасывается всегда; то же — для подтверждений, правок, удалений, реакций и сверки. (3) **Переносы части 4, которые не ждут живого номера**: WAHA больше не печатает в журнал придуманные пароли панели и Swagger; клиент WAHA не идёт по перенаправлениям; решение владельца о хранилище WAHA («оставь как есть пока что», 2026-10-11) записано в общий план. (4) **Проверка на живом номере** — после выкладки, по списку команд, которые печатают только числа: сообщения, фото, голосовое, правка, удаление, реакция, повтор, чужие чаты (счётчики растут, ничего не хранится), память и соединения с базой.

**Architecture:** Запись форм — `apps/api/src/channels/whatsapp/event-shapes.ts` (`shapeOf` — форма значения; `EventShapes` — память процесса web: включение на 1–60 минут, не больше 100 разных форм, каждая забывается через час) и `event-shapes.controller.ts` (`POST /api/webhooks/whatsapp/shapes`: только с 127.0.0.1, подпись ключом `WAHA_WEBHOOK_HMAC_KEY` как у webhook, не старше минуты; из интернета закрыт Caddy, в журнал не пишется); команда сервера — `apps/api/src/waha-shapes.ts` → `node dist/waha-shapes.js on [минуты] | off | show` внутри контейнера web; разбор аргументов и подпись — `event-shapes-command.ts`. `WahaIntake` после подписи отдаёт `EventShapes` тело и исход (при выключенной записи — ничего не вычисляется). Разбор GOWS: `waha-ids.ts` — `chatOfMessageId`, `chatIdOf` (чат сообщения по сторонам и идентификатору), `isOwnChat` (свой аккаунт по номеру и LID); `WahaIntake` — стороны сообщения необязательны, `me` конверта, новая причина отбрасывания `own-chat` (`channel-intake.ts`); `WahaEventReader` (`waha-events.ts`) и `WhatsAppReconciler` (`whatsapp-reconcile.ts`) читают чат так же. WAHA: `deploy/compose.yaml` передаёт `WAHA_DASHBOARD_PASSWORD` и `WHATSAPP_SWAGGER_PASSWORD`, `deploy/deploy.sh` один раз создаёт их в `.env` (случайные, нигде не показываются); `WahaClient` — `redirect: 'error'` в обоих `fetch`. Документы: `README.md`, общий план этапа (раздел 4 — строка части, раздел 6 — решение о хранилище, «Переносы из части 4»). Миграций нет.

**Tech Stack:** то же, что в частях 1–3 и 5 (Node.js 24, TypeScript 6, NestJS 12 на Fastify 5, zod 4, Drizzle 0.45 и PostgreSQL 18, pg-boss 12, Vitest 5). Новых зависимостей нет. Шлюз — WAHA 2026.9.2, движок GOWS.

**Spec:** `docs/superpowers/specs/2026-10-05-travel-platform-design.md` — разделы 8 («Приём входящего», «Сверка»), 12 (секреты не в журналах). Общий план этапа: `docs/superpowers/plans/2026-10-09-stage-3/README.md` — решения владельца 1–4 (решение 3: список разрешённых номеров, всё остальное отбрасывается до записи), разделы 2 («Что меняет личный номер владельца», LID), 3 (строки «Проверка списка», «Отброшенное событие», «Разбор событий»), 4 (часть 4; «Переносы из части 2», «из части 3», «из части 5» — пункты «Часть 4»), 6 (решение I-1), 8 («Формы событий GOWS отличаются от OpenAPI»). Порядок работы — `docs/superpowers/PROCESS.md`. Факты живого номера (2026-10-11, координатор, обезличено: цифры заменены): входящее — `{"id":"false_<14 цифр>@lid_<hex>","from":"<14 цифр>@lid","to":null,"fromMe":false,"participant":null,"source":"app"}`; своё с телефона — `{"id":"true_<12 цифр>@c.us_<hex>","from":"<12 цифр>@c.us","to":null,"fromMe":true}`; `GET /api/sessions/default/me` — `{"id":"<12 цифр>@c.us","lid":"<14 цифр>@lid"}`; WAHA при запуске печатает в журнал сгенерированные учётные данные панели и Swagger. Это ответы API WAHA, а не тела webhook: формы webhook план не угадывает — их покажет запись форм (задачи 1–2, задача 7).

**Откуда взят код плана.** План написан сразу с полным кодом по `docs/superpowers/PROCESS.md`: отдельной сборки кода до плана не было. Затем текст плана применён **один раз** к чистой копии `main` 2b9d768 задача за задачей (`apply-step.mjs`: файлы — ровно как в блоках кода плана, команды — как написаны); строки `Tests`, `Test Files` и описания падений ниже — из этого прогона; после каждой задачи `pnpm check` завершался с кодом 0, после задачи 6 — `pnpm build` и `bash scripts/e2e-smoke.sh` без замечаний. При применении шаги, которые не прошли, исправлены правкой текста плана и применены заново с того же шага: форматирование Prettier (задачи 1–4), два ошибочных ожидания теста задачи 4 (чтение события не проверяет список — это делает слой данных; клиент сверки — с LID) и тип в тесте задачи 5 (`RequestInit['redirect']`). Кроме того, после задачи 6 команда `node dist/waha-shapes.js` проверена на настоящем сокете: собранный web на 127.0.0.1 со своей временной базой — `on 2` → `"capturing": true`, `"secondsLeft": 120`; `off` → `false`; неверный аргумент — usage и код 1; чужой ключ — `HTTP 401` и код 1. До части — `Tests  2132 passed (2132)` и `Test Files  153 passed (153)`, последняя миграция `0016_channel_watch`; шаг 1 задачи 1 проверяет, что заменяемые целиком файлы — те же. Если результат команды отличается от указанного — это расхождение плана с реальностью: остановитесь и сообщите. Для шагов «тесты падают» главное — какие тесты падают и почему. Ни один шаг задач 1–6 не обращается к настоящему WAHA, WhatsApp или серверу: тесты используют подставной клиент WAHA и формы из OpenAPI (`apps/api/test/support/waha-events.ts`), изменённые так, как GOWS отдал их на живом номере; ключи — выдуманные строки. **Задачу 7 выполняет координатор после слияния и выкладки**, с телефоном владельца; исполнители задач 1–6 её не выполняют. **Правки после построчной проверки** (M1, m5 — код `event-shapes.ts` и ожидания его теста; M2, M3, M4, m1–m4, m7 — текст и команды): внесены только правкой текста, план после них не прогонялся. Вычислено после проверки: M1 добавляет `expect` в существующий тест, новых тестов и файлов нет, поэтому числа `Tests` и `Test Files` в таблице не меняются (9 / 2141 и далее как есть); точечный прогон проверяющего подтвердил `event-shapes.spec.ts` — 9 passed, `event-shapes.int-spec.ts` — 4 passed. Правка m5 не покрыта тестом.

**Решения части 4** (общий план задаёт направление; подробности выбраны здесь, легко поменять):

| Что | Значение | Где |
| --- | --- | --- |
| Разбиение | семь задач: форма и память записи; включение командой на сервере; чат сообщения GOWS при приёме и свой аккаунт; чат GOWS при чтении события и в сверке; пароли WAHA и перенаправления клиента; документы; проверка на живом номере (координатор, после выкладки) | — |
| Где хранить формы | только в памяти процесса web: не в базе (ни таблицы, ни миграции, ни записи на каждое событие), не в журнале (он хранится долго, а ошибка обезличивания осталась бы в нём). Выключено по умолчанию и после перезапуска web; включение — на 1–60 минут (по умолчанию 15), потом выключается само; форма забывается через час после последнего появления, всё — по `off`; не больше 100 разных форм, события остальных только считаются (`overflow`). Пока запись выключена, приём не вычисляет форм вовсе | `event-shapes.ts` |
| Что такое форма | имена полей (цифры в именах → `9`, не больше 80 полей на объект, глубина до 8), тип значения (`number`, `string`, `""` для пустой строки, `null`, `true`/`false` как есть), массив — длина и форма первого элемента. Строка сохраняется (цифры → `9`; в идентификаторе и буквы → `x`, кроме `true`/`false` и сервера после `@`) только в двух случаях: поле идентификатора (`id`, `from`, `to`, `participant`, `author`, `chatId`, `lid`, `pn`, `messageId`, `messageIds`, `editedMessageId`, `revokedMessageId` и поля GOWS `ID`, `Chat`, `Sender`, `SenderAlt`, `RecipientAlt`) со значением без пробелов, где есть цифра, `@` или `_`; поле слова закрытого набора (`event`, `session`, `engine`, `tier`, `version`, `source`, `ackName`, `mimetype`, `MediaType`) с коротким значением без пробелов. Всё остальное — `string`: тексты, подписи, имена (`pushName`, `PushName`), адреса файлов, имена файлов. Рядом — вид события, исход (`admitted` или `dropped` с причиной) и число событий этой формы. Тело не JSON — `not-json` | `event-shapes.ts` |
| Кто включает и читает | команда на сервере внутри контейнера web: `sudo -u deploy docker compose exec -T web node dist/waha-shapes.js on [минуты]`, затем `… show` и `… off`. Команда идёт в web этого же контейнера (`http://127.0.0.1:<PORT>`) запросом `POST /api/webhooks/whatsapp/shapes`, подписанным ключом webhook (`WAHA_WEBHOOK_HMAC_KEY`, как WAHA подписывает webhook), с временем создания. Маршрут отвечает только адресу самого контейнера (`127.0.0.1`, `::1`; иначе 404 — WAHA и Caddy приходят с других адресов), только с верной подписью (иначе 401) и только команде не старше минуты (иначе 401); из интернета `/api/webhooks/…` закрыт Caddy; запросы этого пути не пишутся в журнал (`isChannelWebhook`). Раздела в админке нет: запись нужна координатору на время проверки, а не менеджерам | `event-shapes.controller.ts`, `event-shapes-command.ts`, `waha-shapes.ts` |
| Чат сообщения | `chatIdOf`: у входящего — `from`, у своего — `to`; если эта сторона пуста (`null`, нет поля, `""`), — чат из идентификатора `true_/false_<чат>_<id>` (в группе — до участника). `from` своего сообщения никогда не чат (у GOWS это сам аккаунт). Нет ни стороны, ни чата в идентификаторе — `no-chat` при приёме и `ChannelEventShapeError` при чтении события. Одно правило — для `message.any`, `message.ack`, `message.edited`, `message.revoked` (по сообщению `after`, иначе `before`; без `fromMe` — как входящее), `message.reaction` и сверки | `waha-ids.ts`, `waha-intake.ts`, `waha-events.ts`, `whatsapp-reconcile.ts` |
| Свой аккаунт | `me` конверта (`id` — номер, `lid` — LID, если GOWS его передаёт): чат с самим собой (по номеру — с устройством или без, по LID) отбрасывается при приёме причиной `own-chat` раньше проверки списка — даже если номер владельца внесён в список. Конверт без `me` — проверка не срабатывает, дальше обычный список. Сохраняемое событие по-прежнему без `me`. Сверка и чтение события своего номера не знают: до части 7 свой номер не вносится в список. | `waha-ids.ts` (`isOwnChat`), `waha-intake.ts`, `channel-intake.ts` |
| LID | без изменений: чат `…@lid` допускается, только если это LID номера из списка, который worker узнал заранее (`whatsapp_contacts`, `LidDirectory`), и номер всё ещё в списке. Живое входящее приходит именно так (`from` — `<LID>@lid`) | `waha-intake.ts`, `lid-directory.ts` |
| Пароли панели и Swagger WAHA | обе выключены, но без заданных паролей WAHA при каждом запуске придумывает их и печатает в свой журнал. Теперь `compose.yaml` передаёт `WAHA_DASHBOARD_USERNAME`/`PASSWORD` и `WHATSAPP_SWAGGER_USERNAME`/`PASSWORD`; пароли создаёт `deploy.sh` при первой выкладке с ключами WAHA (`openssl rand -hex 24` → `.env`, нигде не печатаются); заданный вручную должен быть не короче 24 букв и цифр, иначе отказ. Изменение окружения пересоздаёт контейнер `waha` при выкладке (сессия запускается заново из PostgreSQL; старый журнал с паролями уходит вместе со старым контейнером). Локальный `compose.dev.yaml` не меняется (на машине разработчика нет личного номера) | `deploy/compose.yaml`, `deploy/deploy.sh`, `deploy/env.example` |
| Перенаправления (перенос части 3) | `WahaClient` не идёт по перенаправлениям ни в вызовах API, ни при скачивании файла (`redirect: 'error'`): ключ в заголовке ушёл бы туда, куда ведёт перенаправление | `waha-client.ts` |
| Хранилище WAHA | решение владельца 2026-10-11 «оставь как есть пока что»: без срока хранения, без `chats: false`, без удаления данных WAHA при «Отвязать». Записано в разделе 6 общего плана; пересмотреть до этапа 6 | общий план этапа |
| Не в этой части | всё, что можно решить только по живым наблюдениям задачи 7 (ключ сессии с областями, `healthcheck` и `read_only` у `waha`, `mem_limit`, постраничная сверка, повтор `sendText` с тем же `id`, перезапуск через `SCAN_QR_CODE`), — в «Переносах из части 4» (задача 6) | — |

**Вопросы владельцу** (выполнение идёт с указанным значением по умолчанию):

1. Запись форм событий: только в памяти web, не дольше часа, включается и читается командой на сервере. По умолчанию: так; удалить после части 7.
2. Чат с самим собой («Избранное» в WhatsApp) при приёме webhook отбрасывается всегда, даже если ваш номер окажется в списке. Сверка (раз в 5 минут) пока этого не различает: **не вносите свой номер в список** до части 7. По умолчанию: так.
3. Пароли выключенных панели и Swagger WAHA создаются автоматически при выкладке и хранятся в `/opt/amin/.env`. По умолчанию: так; от вас ничего не нужно.
4. Хранилище WAHA — как есть (ваше решение 2026-10-11). Пересмотр — до подключения рабочего номера.

**Сколько тестов проходит после каждой задачи.** До части — `Tests  2132 passed (2132)` и `Test Files  153 passed (153)` (`main` 2b9d768). Числа — из прогона плана:

| После задачи | Тестов больше на | Файлов тестов больше на | `Tests` и `Test Files` |
| --- | --- | --- | --- |
| 1 | 9 | 1 | 2141 и 154 |
| 2 | 15 | 2 | 2156 и 156 |
| 3 | 17 | 0 | 2173 и 156 |
| 4 | 6 | 1 | 2179 и 157 |
| 5 | 1 | 1 | 2180 и 158 |
| 6 | 0 | 0 | 2180 и 158 |

**Часть готова, когда** задачи 1–6 закоммичены, `pnpm check` из корня завершается с кодом 0 и `bash scripts/e2e-smoke.sh` проходит без замечаний; после слияния и выкладки координатор выполняет задачу 7 и записывает итоги в общий план этапа.

Часть 6 выполняется параллельно с той же основы и в задаче 12 тоже заменяет целиком `README.md` и общий план этапа. Часть 4 сливается первой. При слиянии части 6 оба файла берутся из `main` (с частью 4), и в них заново вносятся только изменения части 6 (её подраздел «Переносы из части 6 (план)», строка части 6 в разделе 4, её абзацы README). Затем проверяется, что остались:
- раздел 6 «Решение владельца о хранилище WAHA (I-1)»;
- «Переносы из части 4 (план)»;
- строка части 4 в разделе 4;
- в README — «Запись форм событий», `own-chat`, пароли WAHA в `deploy.sh`, «без перенаправлений».

Часть 6 не сливается и не выкладывается, пока не пройдены шаги 2–6 задачи 7: перезапуск web стирает записанные формы.

## Global Constraints

Правила этапа 1 (разделы Global Constraints планов частей 1–7 и разделы 10–11 общего плана этапа 1), этапа 2, частей 1–3 и 5 этапа 3 действуют полностью. К ним добавляются:

1. **Запись форм не хранит личных данных — по устройству, а не по договорённости.** Форма строится белым списком: строка сохраняется только в поле идентификатора (цифры → `9`, буквы → `x`, кроме `true`/`false` и сервера после `@`) или в поле слова закрытого набора; всё остальное — `string`. Только память процесса web, выключено по умолчанию, не дольше 60 минут, форма живёт не больше часа после последнего появления. Никакой записи форм в журнал, базу, очередь или файл. Команда — только с адреса самого контейнера, с подписью и не старше минуты.
2. **Порядок приёма не меняется:** подпись → конверт → сессия → давность → вид события → чат → свой аккаунт → LID и список → запись. Запись формы — после решения и ничего не меняет в нём; отброшенное событие по-прежнему не стоит ни одного запроса к базе.
3. **Свой аккаунт — никогда не клиент при приёме.** `from` своего сообщения не считается чатом; чат с самим аккаунтом отбрасывается (`own-chat`) раньше списка. Сверка и чтение события своего номера не знают — свой номер в список не вносится (закрывается в части 7, «Переносы из части 4»).
4. **Ни номера, ни чата, ни текста, ни пароля** — в журнале, в ответе команды записи, в текстах ошибок; ни одна команда задачи 7 не печатает номера, текста или ключа — только числа, имена видов и обезличенные формы.
5. **Тесты не трогают ни WAHA, ни WhatsApp, ни сервер, ни `.env`:** подставной клиент, формы OpenAPI, изменённые как у GOWS; свои номера (`9963…`, `9964…` со случайным хвостом); каждый файл убирает свои события, задачи, строки `whatsapp_contacts`, `whatsapp_session`, `channel_watch` и настроек.
6. **Миграций нет. Новых зависимостей нет. Instagram нет.**

## Review Focus

1. **Живая поломка исправлена.** Тесты: Task 3 (`admits the customer's message by the LID of a listed number, with no \`to\``, `admits a message from the phone by the chat its id names, never the account it came from`, `reads the chat of %s with no \`to\` the same way`, `reads the chat of a deletion with no \`to\` from the message that replaced the deleted one`), Task 4 (`reads the customer's message by the LID of a listed number, with no \`to\`: the message the webhook dropped live`, `reads a message from the phone as the listed customer's, by the chat its id names, never the account's`, `reads the receipt, the edit, the deletion and the reaction with no \`to\``, `adds a message from the phone that WAHA lists with no \`to\`, read as the customer's`).
2. **Чужое по-прежнему отбрасывается.** Тесты: Task 3 (`still drops %s, either way`, `drops the chat with the account itself, by number or by LID, even when the list has it`, `drops a message whose chat neither a side nor the id names`; все прежние тесты `waha-intake.spec.ts`), Task 4 (`means nothing for a group, the statuses or a channel, either way`).
3. **Запись форм без личных данных.** Тесты: Task 1 (`keeps the form of the ids and the types, and nothing of a number, a name, a text or a file`, `takes no word, sentence or name for an id`, `keeps nothing until switched on, and stops on its own`, `forgets a shape an hour after it was last seen, and every shape when switched off`), Task 2 (`keeps nothing while it is off, which it is from the start`, `keeps the shape of every signed webhook while on, and never a number or a text`, `takes a command only from inside its own machine, signed with the webhook key, and fresh`).
4. **Пароли и ключ.** Task 5: проверки `docker compose config` и `bash -n`, тест `never follows a redirect, for a call or a file: the key would go where it points`.

---

### Task 1: Форма webhook и память записи

Что такое форма события и где она живёт, пока владелец включил запись: только память, только то, что не может быть личными данными.

**Files:**
- Create: `apps/api/src/channels/whatsapp/event-shapes.ts` (`shapeOf`, `NOT_JSON`, `EventShapes`, `ShapeOutcome`, `CapturedShape`, `ShapeReport`, пределы `SHAPES_*`, `SHAPE_*`)
- Test: `apps/api/src/channels/whatsapp/event-shapes.spec.ts`

**Interfaces:**
- Consumes (части 2–3): `DropReason` (`channel-intake.ts`).
- Produces: `shapeOf(value, key?, depth?)`; `NOT_JSON`; `EventShapes.start(minutes, now?)`, `stop()`, `capturing(now?)`, `record(body, outcome, now?)`, `report(now?)`; `SHAPES_MINUTES_DEFAULT` (15), `SHAPES_MINUTES_MAX` (60), `SHAPES_KEPT_MS` (час), `SHAPES_MAX` (100), `SHAPE_DEPTH_MAX` (8), `SHAPE_KEYS_MAX` (80). Задача 2 подключает `EventShapes` к приёму и к команде.

- [ ] **Step 1: Убедиться, что основа — та, на которой написан план**

Файлы, которые план заменяет целиком, должны быть такими, как в `main` 2b9d768: иначе замена потеряет чужие правки.

Run:

```bash
while read -r hash file; do [ "$(git hash-object "$file")" = "$hash" ] || echo "ОТЛИЧАЕТСЯ: $file"; done <<'EOF'
a20789ab23373887ec21a2c72cc57c74efaada24 README.md
99ed515298024c81cb7325db4eedf2f42f63a700 apps/api/src/channels/channel-intake.ts
df488f7f6ef653c5704018c94934b563a5fcf99d apps/api/src/channels/channels-web.module.ts
64d14485b45223ee37fee8c7d23fd166a4668b44 apps/api/src/channels/whatsapp/waha-client.ts
61b38b0e9684a7291d5fee16d626c9300a095adb apps/api/src/channels/whatsapp/waha-events.ts
a9088ae674842dadc39631a41553e02e2b370f1a apps/api/src/channels/whatsapp/waha-ids.spec.ts
fffbb1f61897612de331af9928981fe2899d7d7d apps/api/src/channels/whatsapp/waha-ids.ts
966876f1e2cf89c468776de078f4b08a92e348f4 apps/api/src/channels/whatsapp/waha-intake.spec.ts
e065b9fd5c06d91647d079c9ea3493c5edae8cc5 apps/api/src/channels/whatsapp/waha-intake.ts
5ffafe46068fd8dcdbec9043ee21dbca43b6568a apps/api/src/channels/whatsapp/whatsapp-reconcile.ts
47187bee3a4f02e38c0bace85ab825e70eb83cc7 deploy/compose.yaml
c863f2fe0add0bdc4d61a156d2b258db45905b23 deploy/deploy.sh
ebc1b431fc23bbc089b7e22c2bdce83e96174f2b deploy/env.example
e631552adfa454e3d26f95253c57b39100f961b6 docs/superpowers/plans/2026-10-09-stage-3/README.md
EOF
```

Expected: пустой вывод. Иначе остановитесь и сообщите: изменения части 4 в названных файлах нужно перенести на их действующий текст вручную (они перечислены в «Files» каждой задачи).

- [ ] **Step 2: Написать падающие тесты**

Создайте `apps/api/src/channels/whatsapp/event-shapes.spec.ts`:

```ts
import { describe, expect, it } from 'vitest';
import {
  EventShapes,
  NOT_JSON,
  SHAPE_DEPTH_MAX,
  SHAPE_KEYS_MAX,
  SHAPES_KEPT_MS,
  SHAPES_MAX,
  shapeOf,
} from './event-shapes.js';

/** A message from the phone with a photo, as GOWS delivers it (`to` null), names and all. */
const LIVE = {
  id: 'evt_01k7abcdef0123456789abcdef',
  timestamp: 1_760_000_000_123,
  session: 'default',
  engine: 'GOWS',
  event: 'message.any',
  me: { id: '996700123456@c.us', lid: '12345678901234@lid', pushName: 'Кубат' },
  payload: {
    id: 'true_996555123456@c.us_3EB0C431C2E4D5F6A7B8',
    timestamp: 1_760_000_000,
    from: '996700123456@c.us',
    to: null,
    fromMe: true,
    participant: null,
    source: 'app',
    body: 'Паспорт 996555123456, Иван Петров',
    hasMedia: true,
    media: {
      url: 'http://waha:3000/api/files/default/3EB0C431.jpeg',
      mimetype: 'image/jpeg',
      filename: 'pasport-ivan.jpg',
    },
    _data: {
      Info: {
        Chat: '996555123456@s.whatsapp.net',
        Sender: '12345678901234@lid',
        PushName: 'Иван',
        ID: '3EB0C431C2E4D5F6A7B8',
      },
    },
  },
};

/** A field name of letters only: the shape keeps it as it is. */
const fieldName = (i: number) =>
  `k${String.fromCharCode(97 + Math.floor(i / 26))}${String.fromCharCode(97 + (i % 26))}`;

const T0 = 1_760_000_000_000;
const admitted = { outcome: 'admitted', event: 'message.any' } as const;
const dropped = { outcome: 'dropped', event: 'message.any', reason: 'not-listed' } as const;

describe('the shape of a webhook', () => {
  it('keeps the form of the ids and the types, and nothing of a number, a name, a text or a file', () => {
    expect(shapeOf(LIVE)).toEqual({
      engine: 'GOWS',
      event: 'message.any',
      id: 'xxx_99x9xxxxxx9999999999xxxxxx',
      me: { id: '999999999999@c.us', lid: '99999999999999@lid', pushName: 'string' },
      payload: {
        _data: {
          Info: {
            Chat: '999999999999@s.whatsapp.net',
            ID: '9xx9x999x9x9x9x9x9x9',
            PushName: 'string',
            Sender: '99999999999999@lid',
          },
        },
        body: 'string',
        from: '999999999999@c.us',
        fromMe: true,
        hasMedia: true,
        id: 'true_999999999999@c.us_9xx9x999x9x9x9x9x9x9',
        media: { filename: 'string', mimetype: 'image/jpeg', url: 'string' },
        participant: null,
        source: 'app',
        timestamp: 'number',
        to: null,
      },
      session: 'default',
      timestamp: 'number',
    });
    expect(JSON.stringify(shapeOf(LIVE))).not.toMatch(/[0-8]|Иван|Кубат|Паспорт|pasport|files/);
  });

  it('takes no word, sentence or name for an id', () => {
    expect(shapeOf({ id: 'Ivan', from: 'Иван Петров 996555', to: 'abc def_1', body: '' })).toEqual({
      id: 'string',
      from: 'string',
      to: 'string',
      body: '',
    });
    expect(
      shapeOf({ id: 'Ivan_Petrov', from: 'ivan.petrov@mail.ru', to: 'status@broadcast' }),
    ).toEqual({ id: 'xxxx_xxxxxx', from: 'xxxx.xxxxxx@xxxx.xx', to: 'status@broadcast' });
  });

  it('names an array by its length and its first item, and stops at its limits', () => {
    expect(shapeOf({ messageIds: ['true_996555123456@c.us_3EB0', 'x'], list: [] })).toEqual({
      list: { $array: 0 },
      messageIds: { $array: 2, $first: 'true_999999999999@c.us_9xx9' },
    });

    let deep: unknown = 'bottom';
    for (let i = 0; i < SHAPE_DEPTH_MAX + 4; i += 1) deep = { a: deep };
    let cut: unknown = '…';
    for (let i = 0; i < SHAPE_DEPTH_MAX; i += 1) cut = { a: cut };
    expect(shapeOf(deep)).toEqual(cut);

    const wide = Object.fromEntries(
      Array.from({ length: SHAPE_KEYS_MAX + 5 }, (_, i) => [fieldName(i), true]),
    );
    const shape = shapeOf(wide) as Record<string, unknown>;
    expect(Object.keys(shape)).toHaveLength(SHAPE_KEYS_MAX + 1);
    expect(shape['$more']).toBe(5);
  });

  it('marks a body that is not JSON', () => {
    expect(shapeOf(NOT_JSON)).toBe('not-json');
  });
});

describe('the capture of shapes', () => {
  it('keeps nothing until switched on, and stops on its own', () => {
    const shapes = new EventShapes();
    shapes.record(LIVE, admitted, T0);
    expect(shapes.report(T0)).toEqual({
      capturing: false,
      secondsLeft: 0,
      overflow: 0,
      shapes: [],
    });

    shapes.start(15, T0);
    shapes.record(LIVE, admitted, T0 + 1_000);
    shapes.record(LIVE, admitted, T0 + 15 * 60_000);

    expect(shapes.report(T0 + 1_000)).toMatchObject({
      capturing: true,
      secondsLeft: 899,
      shapes: [{ event: 'message.any', outcome: 'admitted', count: 1 }],
    });
    expect(shapes.report(T0 + 15 * 60_000)).toMatchObject({
      capturing: false,
      secondsLeft: 0,
      shapes: [{ count: 1 }],
    });
  });

  it('counts the events of one shape and outcome together, the most frequent first', () => {
    const shapes = new EventShapes();
    shapes.start(5, T0);

    shapes.record(LIVE, dropped, T0);
    shapes.record(LIVE, admitted, T0);
    shapes.record(LIVE, admitted, T0);

    const { shapes: kept } = shapes.report(T0);
    expect(kept.map(({ outcome, reason, count }) => ({ outcome, reason, count }))).toEqual([
      { outcome: 'admitted', reason: undefined, count: 2 },
      { outcome: 'dropped', reason: 'not-listed', count: 1 },
    ]);
    expect(kept[0]).not.toHaveProperty('reason');
    expect(kept[0]!.shape).toEqual(shapeOf(LIVE));
  });

  it('forgets a shape an hour after it was last seen, and every shape when switched off', () => {
    const shapes = new EventShapes();
    shapes.start(60, T0);
    shapes.record(LIVE, admitted, T0);
    shapes.record({ other: true }, admitted, T0 + 30 * 60_000);

    expect(shapes.report(T0 + SHAPES_KEPT_MS).shapes.map((kept) => kept.shape)).toEqual([
      { other: true },
    ]);

    shapes.stop();
    expect(shapes.report(T0 + SHAPES_KEPT_MS)).toEqual({
      capturing: false,
      secondsLeft: 0,
      overflow: 0,
      shapes: [],
    });
  });

  it('keeps SHAPES_MAX shapes at most and counts the events of the others', () => {
    const shapes = new EventShapes();
    shapes.start(60, T0);

    for (let i = 0; i < SHAPES_MAX + 3; i += 1) {
      shapes.record({ [fieldName(i)]: true }, admitted, T0);
    }

    expect(shapes.report(T0)).toMatchObject({ overflow: 3 });
    expect(shapes.report(T0).shapes).toHaveLength(SHAPES_MAX);
  });

  it('lasts 1 to 60 whole minutes', () => {
    const shapes = new EventShapes();

    for (const minutes of [0, 61, 1.5, -1]) {
      expect(() => shapes.start(minutes, T0)).toThrow(RangeError);
    }
    shapes.start(60, T0);
    expect(shapes.report(T0)).toMatchObject({ capturing: true, secondsLeft: 3600 });
  });
});
```

- [ ] **Step 3: Убедиться, что тесты падают**

Run: `pnpm test apps/api/src/channels/whatsapp/event-shapes.spec.ts`

Expected: FAIL. `Test Files  1 failed (1)` и `Tests  no tests`: модуля ещё нет — `Error: Cannot find module './event-shapes.js' imported from …/event-shapes.spec.ts`.

- [ ] **Step 4: Написать реализацию**

Создайте `apps/api/src/channels/whatsapp/event-shapes.ts`:

```ts
import { Injectable } from '@nestjs/common';
import type { DropReason } from '../channel-intake.js';

/*
 * The shapes of WAHA's webhooks, for the check on the live number (stage 3, part 4): which fields
 * the events of the engine (GOWS) really have and of what type — the forms the OpenAPI documents
 * are not always the ones the engine sends (`to` is null in GOWS). A shape keeps the names of the
 * fields, the types of their values, the yes/no values, the words of closed sets, and the ids of
 * chats and messages with every digit made `9` and every letter `x` (but `true`/`false` and the server after `@`); never a number, a name, a text, an address or a
 * file.
 *
 * Off unless switched on (`node dist/waha-shapes.js on`), for at most SHAPES_MINUTES_MAX minutes,
 * then off on its own. Kept in the memory of the web process only: a shape is forgotten an hour
 * after it was last seen, every shape when the capture is switched off, and all with the process.
 */

/** How long a capture lasts when the command does not say. */
export const SHAPES_MINUTES_DEFAULT = 15;
/** The longest capture. */
export const SHAPES_MINUTES_MAX = 60;
/** A shape is forgotten this long after it was last seen. */
export const SHAPES_KEPT_MS = 60 * 60_000;
/** How many different shapes are kept; the events of any other are only counted. */
export const SHAPES_MAX = 100;
/** How deep a shape follows nested objects and arrays. */
export const SHAPE_DEPTH_MAX = 8;
/** How many fields of one object a shape names (in order of their names); the rest are counted. */
export const SHAPE_KEYS_MAX = 80;
/** What stands for a body that is not JSON. */
export const NOT_JSON = Symbol('not JSON');

/**
 * Fields whose string is an id of a chat, a message or an account (WAHA's, and GOWS's own in
 * `_data.Info`): kept with every digit made `9` and every letter `x` (maskedId) — the form (`true_…@c.us_…`, `…@lid`) is what the
 * check needs, never the number.
 */
const ID_FIELDS: ReadonlySet<string> = new Set([
  'id',
  'from',
  'to',
  'participant',
  'author',
  'chatId',
  'lid',
  'pn',
  'messageId',
  'messageIds',
  'editedMessageId',
  'revokedMessageId',
  'ID',
  'Chat',
  'Sender',
  'SenderAlt',
  'RecipientAlt',
]);
/** Fields whose string is a word of a closed set: kept as it is, digits made `9`. */
const WORD_FIELDS: ReadonlySet<string> = new Set([
  'event',
  'session',
  'engine',
  'tier',
  'version',
  'source',
  'ackName',
  'mimetype',
  'MediaType',
]);
/** An id: no space, and a digit, `@` or `_` in it — never a word or a name. */
const ID = /^(?=.*[\d@_])[\w.@:+-]{1,200}$/;
/** A word of a closed set: short, no space. */
const WORD = /^[\w./+;=-]{1,60}$/;

const nines = (value: string) => value.replace(/\d/g, '9');

/**
 * An id keeps its form and nothing else: every digit `9`, every letter `x`, except `true`/`false`
 * before its first `_`, the server after `@` (`c.us`, `lid`, `g.us`, `s.whatsapp.net`,
 * `newsletter`, `broadcast`) and `status@broadcast` — so a name or an address that only looks like
 * an id keeps none of its letters.
 */
const ID_MASK =
  /@(?:c\.us|lid|g\.us|s\.whatsapp\.net|newsletter|broadcast)(?![A-Za-z0-9.])|^(?:true|false)(?=_)|^status(?=@broadcast$)|[A-Za-z]/g;
const maskedId = (value: string) =>
  nines(value.replace(ID_MASK, (match) => (match.length > 1 ? match : 'x')));

/**
 * The shape of a value of a webhook (see above). `field` is the name of the field the value is
 * in: it decides whether a string is an id, a word, or only `string`.
 */
export function shapeOf(value: unknown, field?: string, depth = 0): unknown {
  if (value === NOT_JSON) return 'not-json';
  if (value === null || typeof value === 'boolean') return value;
  if (typeof value === 'number') return 'number';
  if (typeof value === 'string') return stringShape(value, field);
  if (typeof value !== 'object') return typeof value;
  if (depth >= SHAPE_DEPTH_MAX) return '…';
  if (Array.isArray(value)) {
    return value.length === 0
      ? { $array: 0 }
      : { $array: value.length, $first: shapeOf(value[0], field, depth + 1) };
  }
  const names = Object.keys(value).sort();
  const shape: Record<string, unknown> = {};
  for (const name of names.slice(0, SHAPE_KEYS_MAX)) {
    shape[(name.includes('@') ? maskedId(name) : nines(name)).slice(0, 60)] = shapeOf(
      (value as Record<string, unknown>)[name],
      name,
      depth + 1,
    );
  }
  if (names.length > SHAPE_KEYS_MAX) shape['$more'] = names.length - SHAPE_KEYS_MAX;
  return shape;
}

function stringShape(value: string, field: string | undefined): string {
  if (value === '') return '';
  if (field !== undefined && ID_FIELDS.has(field) && ID.test(value)) return maskedId(value);
  if (field !== undefined && WORD_FIELDS.has(field) && WORD.test(value)) return nines(value);
  return 'string';
}

/** What became of an event whose shape is kept: as the intake decided. */
export type ShapeOutcome =
  | { outcome: 'admitted'; event: string }
  | { outcome: 'dropped'; event: string; reason: DropReason };

/** One shape: of which kind of event, what became of it, how many events had it. */
export interface CapturedShape {
  event: string;
  outcome: 'admitted' | 'dropped';
  reason?: DropReason;
  count: number;
  shape: unknown;
}

/** What the capture holds now. */
export interface ShapeReport {
  capturing: boolean;
  /** Seconds until the capture ends on its own; 0 when it is off. */
  secondsLeft: number;
  /** Events of a shape that was not kept: SHAPES_MAX others were kept already. */
  overflow: number;
  /** The most frequent first. */
  shapes: CapturedShape[];
}

/**
 * The capture of the shapes of WAHA's webhooks in the web process (see above). One per process:
 * the intake records into it, the command of the server (EventShapesController) switches it and
 * reads it.
 */
@Injectable()
export class EventShapes {
  #until = 0;
  #overflow = 0;
  readonly #kept = new Map<string, { shape: CapturedShape; seenAt: number }>();

  /** Captures for `minutes` from `now` (again from `now` when it already does). */
  start(minutes: number, now = Date.now()): void {
    if (!Number.isInteger(minutes) || minutes < 1 || minutes > SHAPES_MINUTES_MAX) {
      throw new RangeError(`a capture lasts 1 to ${SHAPES_MINUTES_MAX} minutes`);
    }
    this.#until = now + minutes * 60_000;
  }

  /** Stops capturing and forgets every shape. */
  stop(): void {
    this.#until = 0;
    this.#overflow = 0;
    this.#kept.clear();
  }

  capturing(now = Date.now()): boolean {
    return now < this.#until;
  }

  /** Keeps the shape of a webhook's body while capturing; does nothing at all otherwise. */
  record(body: unknown, outcome: ShapeOutcome, now = Date.now()): void {
    if (!this.capturing(now)) return;
    this.#forget(now);
    const shape = shapeOf(body);
    const reason = outcome.outcome === 'dropped' ? outcome.reason : undefined;
    const signature = JSON.stringify([outcome.event, outcome.outcome, reason ?? null, shape]);
    const kept = this.#kept.get(signature);
    if (kept !== undefined) {
      kept.shape.count += 1;
      kept.seenAt = now;
      return;
    }
    if (this.#kept.size >= SHAPES_MAX) {
      this.#overflow += 1;
      return;
    }
    this.#kept.set(signature, {
      shape: {
        event: outcome.event,
        outcome: outcome.outcome,
        ...(reason === undefined ? {} : { reason }),
        count: 1,
        shape,
      },
      seenAt: now,
    });
  }

  report(now = Date.now()): ShapeReport {
    this.#forget(now);
    return {
      capturing: this.capturing(now),
      secondsLeft: Math.max(0, Math.ceil((this.#until - now) / 1000)),
      overflow: this.#overflow,
      shapes: [...this.#kept.values()]
        .map((kept) => ({ ...kept.shape }))
        .sort((a, b) => b.count - a.count),
    };
  }

  #forget(now: number): void {
    for (const [signature, kept] of this.#kept) {
      if (now - kept.seenAt >= SHAPES_KEPT_MS) this.#kept.delete(signature);
    }
  }
}
```

- [ ] **Step 5: Убедиться, что тесты проходят**

Run: `pnpm test apps/api/src/channels/whatsapp/event-shapes.spec.ts`

Expected: PASS. `Test Files  1 passed (1)` и `Tests  9 passed (9)`.

- [ ] **Step 6: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Test Files  154 passed (154)` и `Tests  2141 passed (2141)`.

- [ ] **Step 7: Коммит**

```bash
git add apps/api/src/channels/whatsapp/event-shapes.ts apps/api/src/channels/whatsapp/event-shapes.spec.ts
git commit -m "feat(whatsapp): the shapes of WAHA's webhooks, kept in memory for the live check, never a number or a text" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Run: `git status --short`

Expected: пустой вывод.

### Task 2: Запись форм — включение командой на сервере

Приём отдаёт записи форму каждого подписанного webhook и что с ним стало; команда внутри контейнера web включает запись, показывает её и выключает.

**Files:**
- Create: `apps/api/src/channels/whatsapp/event-shapes-command.ts` (`SHAPES_PATH`, `SHAPE_COMMAND_MAX_AGE_MS`, `ShapeCommand`, `ShapeCommandSchema`, `SHAPES_USAGE`, `parseShapeArgs`, `shapeRequest`), `apps/api/src/channels/whatsapp/event-shapes.controller.ts` (`EventShapesController`), `apps/api/src/waha-shapes.ts` (команда `node dist/waha-shapes.js`)
- Modify: `apps/api/src/channels/whatsapp/waha-intake.ts` (весь файл: `EventShapes` — необязательная зависимость; `#read`; запись формы после решения), `apps/api/src/channels/channels-web.module.ts` (весь файл: `EventShapes`, `EventShapesController`)
- Test: `apps/api/src/channels/whatsapp/event-shapes-command.spec.ts`, `apps/api/test/event-shapes.int-spec.ts`

**Interfaces:**
- Consumes: `EventShapes`, `NOT_JSON`, `ShapeReport`, `SHAPES_MINUTES_DEFAULT`, `SHAPES_MINUTES_MAX` (задача 1); `hasValidWahaSignature`, `WAHA_HMAC_HEADER`, `WAHA_HMAC_ALGORITHM_HEADER` (часть 3); `Public`, `AnyOrigin`, `InjectConfig`, `loadConfigOrExit`, `Secret`.
- Produces: `POST /api/webhooks/whatsapp/shapes` (тело `{ command: 'on', minutes, at } | { command: 'off', at } | { command: 'show', at }`, подпись как у webhook; ответ — `ShapeReport`); `node dist/waha-shapes.js on [минуты] | off | show`; `WahaIntake` с четвёртым необязательным параметром `shapes`.

- [ ] **Step 1: Написать падающие тесты**

Создайте `apps/api/src/channels/whatsapp/event-shapes-command.spec.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { Secret } from '../../config/secret.js';
import {
  parseShapeArgs,
  SHAPES_USAGE,
  ShapeCommandSchema,
  shapeRequest,
} from './event-shapes-command.js';
import { hasValidWahaSignature } from './waha-signature.js';

const KEY = 'test-webhook-key-0123456789abcdef0123';

describe('the command of the capture of shapes', () => {
  it('reads on with its minutes, off and show', () => {
    expect(parseShapeArgs(['on'])).toEqual({ ok: true, command: { command: 'on', minutes: 15 } });
    expect(parseShapeArgs(['on', '60'])).toEqual({
      ok: true,
      command: { command: 'on', minutes: 60 },
    });
    expect(parseShapeArgs(['off'])).toEqual({ ok: true, command: { command: 'off' } });
    expect(parseShapeArgs(['show'])).toEqual({ ok: true, command: { command: 'show' } });
  });

  it.each([
    [[]],
    [['on', '0']],
    [['on', '61']],
    [['on', '1.5']],
    [['on', 'ten']],
    [['off', '5']],
    [['show', 'all']],
    [['start']],
    [['on', '5', 'more']],
  ])('refuses %j with the usage', (args) => {
    expect(parseShapeArgs(args)).toEqual({ ok: false, message: SHAPES_USAGE });
  });

  it('signs the command with its time, as WAHA signs a webhook', () => {
    const { body, headers } = shapeRequest(
      { command: 'on', minutes: 5 },
      new Secret(KEY),
      1_760_000_000_000,
    );

    expect(JSON.parse(body)).toEqual({ command: 'on', minutes: 5, at: 1_760_000_000_000 });
    expect(ShapeCommandSchema.safeParse(JSON.parse(body)).success).toBe(true);
    expect(headers['content-type']).toBe('application/json');
    expect(
      hasValidWahaSignature(
        Buffer.from(body),
        headers['x-webhook-hmac'],
        headers['x-webhook-hmac-algorithm'],
        new Secret(KEY),
      ),
    ).toBe(true);
  });
});
```

Создайте `apps/api/test/event-shapes.int-spec.ts`:

```ts
import { createHmac, randomUUID } from 'node:crypto';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { eq, like, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  type ShapeCommand,
  SHAPES_PATH,
  shapeRequest,
} from '../src/channels/whatsapp/event-shapes-command.js';
import type { ShapeReport } from '../src/channels/whatsapp/event-shapes.js';
import { Secret } from '../src/config/secret.js';
import type { Db } from '../src/db/client.js';
import { DATABASE } from '../src/db/database.module.js';
import { channelEvents, settings } from '../src/db/schema.js';
import { createTestApp } from './support/create-test-app.js';

const KEY = 'test-webhook-key-0123456789abcdef0123';
/** Numbers of this file: tests of other files never list them. */
const numberOf = () => `9964${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`;
const LISTED = numberOf();
const OTHER = numberOf();
const TEXT = 'Паспорт серии AN, Иван Петров';
const SOURCE_PREFIX = 'evt_test_shapes_';

/** A message event of a chat, as WAHA sends it. */
function wahaEvent(chat: string) {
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
  };
}

describe('the capture of the shapes of the webhooks (the check on the live number)', () => {
  let app: NestFastifyApplication;
  let db: Db;

  const signed = (body: Buffer) => ({
    'content-type': 'application/json',
    'x-webhook-hmac': createHmac('sha512', KEY).update(body).digest('hex'),
    'x-webhook-hmac-algorithm': 'sha512',
  });
  const deliver = (body: string) =>
    app.inject({
      method: 'POST',
      url: '/api/webhooks/whatsapp',
      headers: signed(Buffer.from(body)),
      payload: Buffer.from(body),
    });
  const command = (
    what: ShapeCommand,
    options: { remoteAddress?: string; key?: string; at?: number } = {},
  ) => {
    const { body, headers } = shapeRequest(what, new Secret(options.key ?? KEY), options.at);
    return app.inject({
      method: 'POST',
      url: SHAPES_PATH,
      headers,
      payload: body,
      ...(options.remoteAddress === undefined ? {} : { remoteAddress: options.remoteAddress }),
    });
  };
  const report = async () => {
    const res = await command({ command: 'show' });
    expect(res.statusCode).toBe(200);
    return res.json<ShapeReport>();
  };

  beforeAll(async () => {
    app = await createTestApp({ env: { WAHA_WEBHOOK_HMAC_KEY: KEY } });
    db = app.get<Db>(DATABASE);
    // Stored before the application reads its settings for the first time.
    await db
      .insert(settings)
      .values({ key: 'whatsapp.allowedNumbers', value: [LISTED] })
      .onConflictDoUpdate({ target: settings.key, set: { value: [LISTED] } });
  });

  afterAll(async () => {
    await command({ command: 'off' });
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

  it('keeps nothing while it is off, which it is from the start', async () => {
    expect((await deliver(JSON.stringify(wahaEvent(`${LISTED}@c.us`)))).statusCode).toBe(200);

    expect(await report()).toEqual({ capturing: false, secondsLeft: 0, overflow: 0, shapes: [] });
  });

  it('keeps the shape of every signed webhook while on, and never a number or a text', async () => {
    const on = await command({ command: 'on', minutes: 5 });
    expect(on.statusCode).toBe(200);
    expect(on.json()).toMatchObject({ capturing: true, secondsLeft: 300, shapes: [] });

    for (const chat of [`${LISTED}@c.us`, `${OTHER}@c.us`]) {
      expect((await deliver(JSON.stringify(wahaEvent(chat)))).statusCode).toBe(200);
    }
    expect((await deliver('{"id": ')).statusCode).toBe(200);

    const { shapes } = await report();
    expect(shapes.map(({ event, outcome, reason }) => [event, outcome, reason ?? null])).toEqual([
      ['message.any', 'admitted', null],
      ['message.any', 'dropped', 'not-listed'],
      ['other', 'dropped', 'malformed'],
    ]);
    expect(shapes.map((kept) => kept.count)).toEqual([1, 1, 1]);
    expect(shapes[0]!.shape).toMatchObject({
      event: 'message.any',
      me: { id: '999999999999@c.us', pushName: 'string' },
      payload: { from: '999999999999@c.us', fromMe: false, body: 'string' },
    });
    expect(shapes[2]!.shape).toBe('not-json');
    const text = JSON.stringify(shapes.map((kept) => kept.shape));
    expect(text).not.toMatch(/[0-8]/);
    for (const secret of [LISTED, OTHER, TEXT, 'Owner']) expect(text).not.toContain(secret);
  });

  it('forgets every shape when switched off', async () => {
    const off = await command({ command: 'off' });

    expect(off.statusCode).toBe(200);
    expect(off.json()).toEqual({ capturing: false, secondsLeft: 0, overflow: 0, shapes: [] });
  });

  it('takes a command only from inside its own machine, signed with the webhook key, and fresh', async () => {
    const on = { command: 'on', minutes: 5 } as const;

    const outside = await command(on, { remoteAddress: '172.18.0.5' });
    const wrongKey = await command(on, { key: 'another-key-0123456789abcdef01234567' });
    const stale = await command(on, { at: Date.now() - 2 * 60_000 });
    const tooLong = Buffer.from(JSON.stringify({ command: 'on', minutes: 600, at: Date.now() }));
    const unknown = await app.inject({
      method: 'POST',
      url: SHAPES_PATH,
      headers: signed(tooLong),
      payload: tooLong,
    });

    expect([outside, wrongKey, stale, unknown].map((res) => res.statusCode)).toEqual([
      404, 401, 401, 400,
    ]);

    expect((await report()).capturing).toBe(false);
  });
});
```

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `pnpm test apps/api/src/channels/whatsapp/event-shapes-command.spec.ts apps/api/test/event-shapes.int-spec.ts`

Expected: FAIL. `Test Files  2 failed (2)` и `Tests  no tests`: модулей ещё нет — `Error: Cannot find module './event-shapes-command.js'` (юнит-тест) и `Error: Cannot find module '../src/channels/whatsapp/event-shapes-command.js'` (интеграционный).

- [ ] **Step 3: Написать реализацию**

Создайте `apps/api/src/channels/whatsapp/event-shapes-command.ts`:

```ts
import { createHmac } from 'node:crypto';
import * as z from 'zod';
import type { Secret } from '../../config/secret.js';
import { SHAPES_MINUTES_DEFAULT, SHAPES_MINUTES_MAX } from './event-shapes.js';
import { WAHA_HMAC_ALGORITHM_HEADER, WAHA_HMAC_HEADER } from './waha-signature.js';

/** Where the web process takes the commands of the capture of shapes (closed to the internet). */
export const SHAPES_PATH = '/api/webhooks/whatsapp/shapes';
/** How long a signed command is good for: one copied from somewhere cannot be played back later. */
export const SHAPE_COMMAND_MAX_AGE_MS = 60_000;

/** What the command line asks the capture to do. */
export type ShapeCommand =
  { command: 'on'; minutes: number } | { command: 'off' } | { command: 'show' };

/** A command as the web process reads it: with the time it was made, in milliseconds. */
export const ShapeCommandSchema = z.discriminatedUnion('command', [
  z.strictObject({
    command: z.literal('on'),
    minutes: z.number().int().min(1).max(SHAPES_MINUTES_MAX),
    at: z.number(),
  }),
  z.strictObject({ command: z.literal('off'), at: z.number() }),
  z.strictObject({ command: z.literal('show'), at: z.number() }),
]);

export const SHAPES_USAGE =
  `usage: node dist/waha-shapes.js on [minutes, 1 to ${SHAPES_MINUTES_MAX}; ` +
  `${SHAPES_MINUTES_DEFAULT} by default] | off | show`;

/** The command the arguments of `waha-shapes.js` name, or the usage. */
export function parseShapeArgs(
  args: readonly string[],
): { ok: true; command: ShapeCommand } | { ok: false; message: string } {
  const [name, minutes, ...rest] = args;
  if (rest.length === 0) {
    if ((name === 'off' || name === 'show') && minutes === undefined) {
      return { ok: true, command: { command: name } };
    }
    if (name === 'on' && minutes === undefined) {
      return { ok: true, command: { command: 'on', minutes: SHAPES_MINUTES_DEFAULT } };
    }
    if (name === 'on' && minutes !== undefined && /^\d{1,2}$/.test(minutes)) {
      const value = Number(minutes);
      if (value >= 1 && value <= SHAPES_MINUTES_MAX) {
        return { ok: true, command: { command: 'on', minutes: value } };
      }
    }
  }
  return { ok: false, message: SHAPES_USAGE };
}

/**
 * The request of a command: JSON with the time it was made, signed with the webhook key as WAHA
 * signs a webhook (HMAC-SHA512 of the body in hex).
 */
export function shapeRequest(
  command: ShapeCommand,
  key: Secret,
  now = Date.now(),
): { body: string; headers: Record<string, string> } {
  const body = JSON.stringify({ ...command, at: now });
  return {
    body,
    headers: {
      'content-type': 'application/json',
      [WAHA_HMAC_HEADER]: createHmac('sha512', key.reveal()).update(body).digest('hex'),
      [WAHA_HMAC_ALGORITHM_HEADER]: 'sha512',
    },
  };
}
```

Создайте `apps/api/src/channels/whatsapp/event-shapes.controller.ts`:

```ts
import {
  BadRequestException,
  Controller,
  HttpCode,
  HttpStatus,
  NotFoundException,
  Post,
  Req,
  UnauthorizedException,
} from '@nestjs/common';
import { RouteConfig } from '@nestjs/platform-fastify';
import type { FastifyRequest } from 'fastify';
import { AnyOrigin, Public } from '../../auth/auth.decorators.js';
import type { AppConfig } from '../../config/config.js';
import { InjectConfig } from '../../config/config.module.js';
import { SHAPE_COMMAND_MAX_AGE_MS, ShapeCommandSchema } from './event-shapes-command.js';
import { EventShapes, type ShapeReport } from './event-shapes.js';
import {
  hasValidWahaSignature,
  WAHA_HMAC_ALGORITHM_HEADER,
  WAHA_HMAC_HEADER,
} from './waha-signature.js';

/** The addresses of the machine itself: the command line runs inside the web container. */
const LOOPBACK: ReadonlySet<string> = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);

/**
 * `POST /api/webhooks/whatsapp/shapes` — the commands of the capture of shapes (EventShapes): `on`
 * with its minutes, `off`, `show`; the answer is the report. Only from the machine itself
 * (`node dist/waha-shapes.js` in the web container; any other address — 404: WAHA and Caddy come
 * from others), signed with the webhook key as WAHA signs a webhook (401 otherwise), and made within
 * the last minute (401 otherwise). From the internet the route does not exist (Caddy closes
 * `/api/webhooks/…`), and its requests are not logged (isChannelWebhook).
 */
@Controller('webhooks/whatsapp/shapes')
@Public()
@AnyOrigin()
export class EventShapesController {
  constructor(
    @InjectConfig() private readonly config: AppConfig,
    private readonly shapes: EventShapes,
  ) {}

  @Post()
  @HttpCode(HttpStatus.OK)
  @RouteConfig({ rawBody: true })
  command(@Req() request: FastifyRequest): ShapeReport {
    if (!LOOPBACK.has(request.socket.remoteAddress ?? '')) {
      throw new NotFoundException('Not found');
    }
    const body = Buffer.isBuffer(request.body) ? request.body : Buffer.alloc(0);
    const header = (name: string) => {
      const value = request.headers[name];
      return Array.isArray(value) ? value[0] : value;
    };
    const key = this.config.WAHA_WEBHOOK_HMAC_KEY;
    if (
      key === undefined ||
      !hasValidWahaSignature(
        body,
        header(WAHA_HMAC_HEADER),
        header(WAHA_HMAC_ALGORITHM_HEADER),
        key,
      )
    ) {
      throw new UnauthorizedException('Invalid signature');
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(body.toString('utf8'));
    } catch {
      throw new BadRequestException('Not a command');
    }
    const command = ShapeCommandSchema.safeParse(parsed);
    if (!command.success) throw new BadRequestException('Not a command');
    if (Math.abs(Date.now() - command.data.at) > SHAPE_COMMAND_MAX_AGE_MS) {
      throw new UnauthorizedException('A stale command');
    }
    if (command.data.command === 'on') this.shapes.start(command.data.minutes);
    if (command.data.command === 'off') this.shapes.stop();
    return this.shapes.report();
  }
}
```

Создайте `apps/api/src/waha-shapes.ts`:

```ts
import {
  parseShapeArgs,
  SHAPES_PATH,
  shapeRequest,
} from './channels/whatsapp/event-shapes-command.js';
import { loadConfigOrExit } from './config/config.js';

// The capture of the shapes of WAHA's webhooks (stage 3, part 4), inside the web container:
// `docker compose exec -T web node dist/waha-shapes.js on [minutes] | off | show`. It asks the web
// process of this container (127.0.0.1), signed with WAHA_WEBHOOK_HMAC_KEY, and prints its answer:
// shapes, never a number or a text. Exit code 1 when the web process refused or did not answer.
const parsed = parseShapeArgs(process.argv.slice(2));
if (!parsed.ok) {
  process.stderr.write(`${parsed.message}\n`);
  process.exit(1);
}
const config = loadConfigOrExit();
const key = config.WAHA_WEBHOOK_HMAC_KEY;
if (key === undefined) {
  process.stderr.write('WAHA_WEBHOOK_HMAC_KEY is not set: the web process takes no command\n');
  process.exit(1);
}
const { body, headers } = shapeRequest(parsed.command, key);
try {
  const response = await fetch(`http://127.0.0.1:${config.PORT}${SHAPES_PATH}`, {
    method: 'POST',
    headers,
    body,
    redirect: 'error',
    signal: AbortSignal.timeout(10_000),
  });
  if (response.ok) {
    process.stdout.write(`${JSON.stringify(await response.json(), null, 2)}\n`);
  } else {
    process.stderr.write(`the web process answered HTTP ${response.status}\n`);
    process.exitCode = 1;
  }
} catch (error) {
  process.stderr.write(
    `the web process did not answer: ${error instanceof Error ? error.name : 'unknown'}\n`,
  );
  process.exitCode = 1;
}
```

Замените содержимое `apps/api/src/channels/whatsapp/waha-intake.ts` целиком на:

```ts
import { Inject, Injectable, Optional } from '@nestjs/common';
import * as z from 'zod';
import type { AppConfig } from '../../config/config.js';
import { InjectConfig } from '../../config/config.module.js';
import { SettingsService } from '../../settings/settings.service.js';
import type { ChannelIntake, DropReason, Reception, WebhookDelivery } from '../channel-intake.js';
import { EventShapes, NOT_JSON } from './event-shapes.js';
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
 *
 * While the owner switched it on, the shape of every signed delivery — never its content — is kept
 * for the check on the live number (EventShapes, stage 3 part 4); off, nothing of it is kept.
 */
@Injectable()
export class WahaIntake implements ChannelIntake {
  readonly channel = 'whatsapp' as const;

  constructor(
    @InjectConfig() private readonly config: AppConfig,
    private readonly settings: SettingsService,
    private readonly lids: LidDirectory,
    @Optional() @Inject(EventShapes) private readonly shapes?: EventShapes,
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
    let parsed: unknown = NOT_JSON;
    try {
      parsed = JSON.parse(delivery.body.toString('utf8'));
    } catch {
      // Not JSON: dropped as malformed below.
    }
    const reception =
      parsed === NOT_JSON ? dropped('other', 'malformed') : await this.#read(parsed);
    // While the owner switched the capture on: the shape of the delivery, never its content.
    if (reception.outcome !== 'unauthorized') this.shapes?.record(parsed, reception);
    return reception;
  }

  /** What becomes of a signed delivery: read from its envelope and the chat it names. */
  async #read(parsed: unknown): Promise<Reception> {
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
import { AlertsController } from './alerts.controller.js';
import { ChannelAlerts } from './channel-alerts.js';
import type { ChannelIntake } from './channel-intake.js';
import { ChannelsController } from './channels.controller.js';
import { DroppedChannelEvents } from './dropped-channel-events.js';
import { EventShapes } from './whatsapp/event-shapes.js';
import { EventShapesController } from './whatsapp/event-shapes.controller.js';
import { LidDirectory } from './whatsapp/lid-directory.js';
import { WahaIntake } from './whatsapp/waha-intake.js';
import { wahaClientProvider } from './whatsapp/waha.providers.js';
import { WhatsAppContacts } from './whatsapp/whatsapp-contacts.js';
import { WhatsAppSessionAdmin } from './whatsapp/whatsapp-session-admin.js';
import { WebhookController } from './webhook.controller.js';
import { CHANNEL_INTAKES, WebhookReceiver } from './webhook-receiver.js';

/**
 * The channels in the web role: their webhooks (spec, section 3, module `channels`), the
 * «Каналы» section and the alerts of the watchdog (`/api/alerts`). WhatsApp comes through WAHA; a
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

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `pnpm test apps/api/src/channels/whatsapp/event-shapes-command.spec.ts apps/api/test/event-shapes.int-spec.ts`

Expected: PASS. `Test Files  2 passed (2)` и `Tests  15 passed (15)`.

- [ ] **Step 5: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Test Files  156 passed (156)` и `Tests  2156 passed (2156)`.

- [ ] **Step 6: Коммит**

```bash
git add apps/api/src apps/api/test/event-shapes.int-spec.ts
git commit -m "feat(whatsapp): switch the capture of shapes on and read it from inside the web container" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Run: `git status --short`

Expected: пустой вывод.

### Task 3: Чат сообщения GOWS при приёме и свой аккаунт

Живая поломка: у GOWS `to` всегда `null`, и приём отбрасывал каждое сообщение как `no-chat`. Чат своего сообщения берётся из его идентификатора, `from` своего сообщения (сам аккаунт) чатом не бывает, чат с самим аккаунтом отбрасывается всегда.

**Files:**
- Modify: `apps/api/src/channels/whatsapp/waha-ids.ts` (весь файл: `SERIALIZED_ID` с группой чата, `chatOfMessageId`, `MessageSides`, `chatIdOf`, `OwnAccount`, `isOwnChat`), `apps/api/src/channels/whatsapp/waha-intake.ts` (весь файл: стороны и `id` необязательны, `chatIdOf`, `me` конверта, `own-chat`), `apps/api/src/channels/channel-intake.ts` (весь файл: причина `own-chat`)
- Test: `apps/api/src/channels/whatsapp/waha-ids.spec.ts`, `apps/api/src/channels/whatsapp/waha-intake.spec.ts` (весь файл каждый: свой аккаунт в конверте, формы GOWS)

**Interfaces:**
- Consumes: `chatOf`, `canonicalMessageId` (часть 3); `WahaIntake` (задача 2).
- Produces: `chatOfMessageId(id)`, `chatIdOf(sides)`, `isOwnChat(chat, me)`, типы `MessageSides`, `OwnAccount`; `DropReason` `own-chat`. Задача 4 читает чат событий и сверки тем же `chatIdOf`.

- [ ] **Step 1: Написать падающие тесты**

Замените содержимое `apps/api/src/channels/whatsapp/waha-ids.spec.ts` целиком на:

```ts
import { describe, expect, it } from 'vitest';
import { canonicalMessageId, chatIdOf, chatOf, isOwnChat } from './waha-ids.js';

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

describe('the chat of a message', () => {
  it("is the other party: `from` of the customer's message, `to` of ours", () => {
    expect(
      chatIdOf({ id: '3EB0AA', from: '996555123456@c.us', to: '996700000001@c.us', fromMe: false }),
    ).toBe('996555123456@c.us');
    expect(
      chatIdOf({ id: '3EB0AA', from: '996700000001@c.us', to: '996555123456@c.us', fromMe: true }),
    ).toBe('996555123456@c.us');
  });

  it('is the chat the id names where GOWS leaves the side empty, never the account', () => {
    expect(
      chatIdOf({
        id: 'true_996555123456@c.us_3EB0AA',
        from: '996700000001@c.us',
        to: null,
        fromMe: true,
      }),
    ).toBe('996555123456@c.us');
    expect(chatIdOf({ id: 'false_123456789012345@lid_3EB0AA', from: null, fromMe: false })).toBe(
      '123456789012345@lid',
    );
    expect(
      chatIdOf({ id: 'true_120363012345678901@g.us_3EB0AA_996555123456@c.us', fromMe: true }),
    ).toBe('120363012345678901@g.us');
  });

  it('is none when neither a side nor the id names it', () => {
    expect(
      chatIdOf({ id: '3EB0AA', from: '996700000001@c.us', to: null, fromMe: true }),
    ).toBeUndefined();
    expect(chatIdOf({ to: '', fromMe: true })).toBeUndefined();
    expect(chatIdOf({ id: null, from: null, fromMe: false })).toBeUndefined();
  });
});

describe("the connected account's own chat", () => {
  const me = { id: '996700000001@c.us', lid: '100000000000009@lid' };

  it('is its number and its LID, with or without a device', () => {
    expect(isOwnChat(chatOf('996700000001@c.us'), me)).toBe(true);
    expect(isOwnChat(chatOf('996700000001:3@s.whatsapp.net'), me)).toBe(true);
    expect(isOwnChat(chatOf('100000000000009@lid'), me)).toBe(true);
    expect(isOwnChat(chatOf('996700000001@c.us'), { id: '996700000001:12@s.whatsapp.net' })).toBe(
      true,
    );
  });

  it('is no other chat, and none when the event does not name the account', () => {
    expect(isOwnChat(chatOf('996555123456@c.us'), me)).toBe(false);
    expect(isOwnChat(chatOf('123456789012345@lid'), me)).toBe(false);
    expect(isOwnChat(chatOf('120363012345678901@g.us'), me)).toBe(false);
    expect(isOwnChat(chatOf('996700000001@c.us'), undefined)).toBe(false);
    expect(isOwnChat(chatOf('996700000001@c.us'), { id: null, lid: null })).toBe(false);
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
/** The connected account: its number and its LID, as the envelope (`me`) names them. */
const OWNER = '996700000001';
const OWNER_LID = '100000000000009';
/** When the events of this file were made: now, so none of them is stale. */
const NOW = Date.now();

/**
 * An intake whose allow-list has `numbers`, and how many times it read the settings and the LIDs;
 * `key: null` — no webhook key is configured. The LIDs of LISTED, OTHER and the account itself
 * are resolved.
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
          [OWNER_LID, OWNER],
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
    me: { id: `${OWNER}@c.us`, lid: `${OWNER_LID}@lid`, pushName: 'Owner' },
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

/** A message as GOWS gave it on the live number (2026-10-11): `to` is null either way. */
const gows = (message: Record<string, unknown>) => ({
  ...message,
  to: null,
  participant: null,
  source: 'app',
});

describe('the WAHA intake and the forms GOWS gives (seen on the live number, 2026-10-11)', () => {
  it("admits the customer's message by the LID of a listed number, with no `to`", async () => {
    const { intake } = intakeListing([LISTED]);

    const reception = await intake.receive(
      delivery(event('message.any', gows(incoming(`${LISTED_LID}@lid`)))),
    );

    expect(reception.outcome).toBe('admitted');
  });

  it('admits a message from the phone by the chat its id names, never the account it came from', async () => {
    const { intake } = intakeListing([LISTED]);
    const fromPhone = (chat: string) => gows({ ...outgoing(chat), from: `${OWNER}@c.us` });

    for (const chat of [`${LISTED}@c.us`, `${LISTED_LID}@lid`]) {
      expect((await intake.receive(delivery(event('message.any', fromPhone(chat))))).outcome).toBe(
        'admitted',
      );
    }
    expect(
      await intake.receive(delivery(event('message.any', fromPhone(`${OTHER}@c.us`)))),
    ).toEqual(droppedAs('message.any', 'not-listed'));
  });

  it.each(['message.ack', 'message.edited', 'message.reaction'])(
    'reads the chat of %s with no `to` the same way',
    async (name) => {
      const { intake } = intakeListing([LISTED]);

      for (const message of [outgoing(`${LISTED}@c.us`), incoming(`${LISTED_LID}@lid`)]) {
        expect((await intake.receive(delivery(event(name, gows(message))))).outcome).toBe(
          'admitted',
        );
      }
      expect(await intake.receive(delivery(event(name, gows(outgoing(`${OTHER}@c.us`)))))).toEqual(
        droppedAs(name, 'not-listed'),
      );
    },
  );

  it('reads the chat of a deletion with no `to` from the message that replaced the deleted one', async () => {
    const { intake } = intakeListing([LISTED]);
    const revoked = (after: unknown) =>
      intake.receive(
        delivery(event('message.revoked', { after, before: null, revokedMessageId: '3EB0' })),
      );

    expect((await revoked(gows(outgoing(`${LISTED_LID}@lid`)))).outcome).toBe('admitted');
    expect(await revoked(gows(outgoing(`${OTHER}@c.us`)))).toEqual(
      droppedAs('message.revoked', 'not-listed'),
    );
  });

  it('drops the chat with the account itself, by number or by LID, even when the list has it', async () => {
    const { intake } = intakeListing([LISTED, OWNER]);

    for (const message of [
      gows(outgoing(`${OWNER}@c.us`)),
      gows(incoming(`${OWNER}@c.us`)),
      gows(incoming(`${OWNER_LID}@lid`)),
    ]) {
      expect(await intake.receive(delivery(event('message.any', message)))).toEqual(
        droppedAs('message.any', 'own-chat'),
      );
    }
  });

  it('drops a message whose chat neither a side nor the id names', async () => {
    const { intake } = intakeListing([LISTED]);
    const bare = gows({ ...outgoing(`${LISTED}@c.us`), id: '3EB0AABBCCDDEEFF0011' });

    expect(await intake.receive(delivery(event('message.any', bare)))).toEqual(
      droppedAs('message.any', 'no-chat'),
    );
  });

  it.each([
    ['a group', '120363012345678901@g.us', 'group'],
    ['the statuses', 'status@broadcast', 'status'],
    ['a channel', '120363012345678901@newsletter', 'newsletter'],
    ['a broadcast list', '1600000000@broadcast', 'broadcast'],
  ])('still drops %s, either way', async (_name, chat, reason) => {
    const { intake } = intakeListing([LISTED]);

    for (const message of [incoming(chat), outgoing(chat)]) {
      expect(await intake.receive(delivery(event('message.any', gows(message))))).toEqual(
        droppedAs('message.any', reason),
      );
    }
  });
});
```

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `pnpm test apps/api/src/channels/whatsapp/waha-ids.spec.ts apps/api/src/channels/whatsapp/waha-intake.spec.ts`

Expected: FAIL. `Test Files  2 failed (2)` и `Tests  16 failed | 57 passed (73)`. В `waha-ids.spec.ts` падают пять новых тестов — функций ещё нет (`TypeError: chatIdOf is not a function`, `TypeError: isOwnChat is not a function`); в `waha-intake.spec.ts` — одиннадцать новых: формы GOWS отбрасываются (`AssertionError: expected 'dropped' to be 'admitted'`; у своего чата и групп в форме GOWS — `expected { outcome: 'dropped', …(2) } to deeply equal { outcome: 'dropped', …(2) }`: причина `no-chat` вместо `own-chat`, `group`, `status`, `newsletter`, `broadcast`). Тест `drops a message whose chat neither a side nor the id names` уже проходит (`no-chat`), прежние тесты — тоже.

- [ ] **Step 3: Написать реализацию**

Замените содержимое `apps/api/src/channels/whatsapp/waha-ids.ts` целиком на:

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
const SERIALIZED_ID =
  /^(?:true|false)_([^_\s]+@[^_\s]+)_([0-9A-Za-z]{1,128})(?:_[^_\s]+@[^_\s]+)?$/;

/**
 * The one form a message id is stored in (`messages.external_id`): WhatsApp's own id without the
 * `true_/false_<chat>_` prefix, since one message comes now with the number, now with the LID, and
 * our own message comes back as `true_…`. Undefined for a form we do not know.
 */
export function canonicalMessageId(id: string): string | undefined {
  if (BARE_ID.test(id)) return id;
  return SERIALIZED_ID.exec(id)?.[2];
}

/** The chat a serialized message id names (`<fromMe>_<chat>_<id>`); none for a bare id. */
export function chatOfMessageId(id: string): string | undefined {
  return SERIALIZED_ID.exec(id)?.[1];
}

/** What names the chat of a message as WAHA gives it: its sides and its id. */
export interface MessageSides {
  id?: string | null | undefined;
  from?: string | null | undefined;
  to?: string | null | undefined;
  fromMe: boolean;
}

/**
 * The chat of a message: the other party, whichever way it went — `from` of the customer's
 * message, `to` of ours. Where the engine leaves that side empty (GOWS leaves `to` null either
 * way: seen on the live number, 2026-10-11), the chat the serialized id names
 * (`true_<chat>_<id>`). `from` of our own message is the account itself, never the chat. None
 * when neither names it.
 */
export function chatIdOf(sides: MessageSides): string | undefined {
  const side = sides.fromMe ? sides.to : sides.from;
  if (side !== undefined && side !== null && side !== '') return side;
  return sides.id === undefined || sides.id === null ? undefined : chatOfMessageId(sides.id);
}

/** The connected account as an event names it (`me`): its number and its LID. */
export interface OwnAccount {
  id?: string | null | undefined;
  lid?: string | null | undefined;
}

/**
 * Whether a chat is the connected account itself — by its number or by its LID, with or without
 * a device — which is never a customer. False when the event does not name the account.
 */
export function isOwnChat(chat: WhatsAppChat, me: OwnAccount | undefined): boolean {
  for (const own of [me?.id, me?.lid]) {
    if (own === undefined || own === null) continue;
    const mine = chatOf(own);
    if (chat.kind === 'phone' && mine.kind === 'phone' && mine.number === chat.number) return true;
    if (chat.kind === 'lid' && mine.kind === 'lid' && mine.lid === chat.lid) return true;
  }
  return false;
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
  /** The chat with the connected account itself (`me`): never a customer, whatever the list says. */
  'own-chat',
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
import { Inject, Injectable, Optional } from '@nestjs/common';
import * as z from 'zod';
import type { AppConfig } from '../../config/config.js';
import { InjectConfig } from '../../config/config.module.js';
import { SettingsService } from '../../settings/settings.service.js';
import type { ChannelIntake, DropReason, Reception, WebhookDelivery } from '../channel-intake.js';
import { EventShapes, NOT_JSON } from './event-shapes.js';
import { LidDirectory } from './lid-directory.js';
import { WAHA_EVENTS, WAHA_SESSION } from './waha-names.js';
import { chatIdOf, chatOf, isOwnChat } from './waha-ids.js';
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

/**
 * What names the chat of a message: its sides and its id. GOWS leaves `to` null either way (seen
 * on the live number, 2026-10-11): the chat of our own message is then only in its id (chatIdOf).
 */
const MessageSidesSchema = z.looseObject({
  id: z.string().max(300).nullish(),
  from: z.string().max(200).nullish(),
  to: z.string().max(200).nullish(),
  fromMe: z.boolean(),
});

/** The connected account as the envelope names it (`me`): its number and, in GOWS, its LID. */
const OwnAccountSchema = z.looseObject({
  id: z.string().max(200).nullish(),
  lid: z.string().max(200).nullish(),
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
 * The chat is the other party: `from` of the customer's message, `to` of ours — or, where the
 * engine leaves `to` empty (GOWS), the chat the message's id names (chatIdOf). The chat with the
 * account itself (`me` of the envelope: its number or its LID) is never a customer's, whatever the
 * list says (`own-chat`).
 *
 * A chat by LID is admitted when it is the LID WAHA gave for a listed number (LidDirectory: the
 * worker resolves them, `whatsapp.contacts`) and that number is still on the list; a LID nobody
 * resolved is never admitted (closed by default). The session's status has no chat: it is kept
 * for the worker (the moment of connection, the LIDs to resolve). A delivery older than
 * STALE_EVENT_MS is dropped.
 *
 * While the owner switched it on, the shape of every signed delivery — never its content — is kept
 * for the check on the live number (EventShapes, stage 3 part 4); off, nothing of it is kept.
 */
@Injectable()
export class WahaIntake implements ChannelIntake {
  readonly channel = 'whatsapp' as const;

  constructor(
    @InjectConfig() private readonly config: AppConfig,
    private readonly settings: SettingsService,
    private readonly lids: LidDirectory,
    @Optional() @Inject(EventShapes) private readonly shapes?: EventShapes,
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
    let parsed: unknown = NOT_JSON;
    try {
      parsed = JSON.parse(delivery.body.toString('utf8'));
    } catch {
      // Not JSON: dropped as malformed below.
    }
    const reception =
      parsed === NOT_JSON ? dropped('other', 'malformed') : await this.#read(parsed);
    // While the owner switched the capture on: the shape of the delivery, never its content.
    if (reception.outcome !== 'unauthorized') this.shapes?.record(parsed, reception);
    return reception;
  }

  /** What becomes of a signed delivery: read from its envelope and the chat it names. */
  async #read(parsed: unknown): Promise<Reception> {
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
    const chatId = sides.success ? chatIdOf(sides.data) : undefined;
    if (chatId === undefined) return dropped(label, 'no-chat');
    const chat = chatOf(chatId);
    const me = OwnAccountSchema.safeParse(envelope.data['me']);
    if (isOwnChat(chat, me.success ? me.data : undefined)) return dropped(label, 'own-chat');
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

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `pnpm test apps/api/src/channels/whatsapp/waha-ids.spec.ts apps/api/src/channels/whatsapp/waha-intake.spec.ts`

Expected: PASS. `Test Files  2 passed (2)` и `Tests  73 passed (73)`.

- [ ] **Step 5: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Test Files  156 passed (156)` и `Tests  2173 passed (2173)`.

- [ ] **Step 6: Коммит**

```bash
git add apps/api/src/channels
git commit -m "fix(whatsapp): read the chat of a GOWS message from its id when to is null; the account's own chat is never a customer's" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Run: `git status --short`

Expected: пустой вывод.

### Task 4: Чат GOWS при чтении события и в сверке

То же правило — во второй линии: `WahaEventReader` читает сообщения, подтверждения, правки, удаления и реакции без `to`, сверка — сообщения, которые WAHA отдаёт без `to`.

**Files:**
- Modify: `apps/api/src/channels/whatsapp/waha-events.ts` (весь файл: `from` и `to` необязательны в `WahaMessageSchema`, `AckSchema`, `ReactionSchema`; `#chatOf`), `apps/api/src/channels/whatsapp/whatsapp-reconcile.ts` (весь файл: `#ofChat` через `chatIdOf`, пустые стороны события сверки — `null`)
- Test: `apps/api/test/waha-gows-forms.int-spec.ts`

**Interfaces:**
- Consumes: `chatIdOf`, `MessageSides` (задача 3); `WahaEventReader`, `WhatsAppReconciler`, `WhatsAppContacts`, `ChannelWatch`, `wamessage`, `messageAny`, `messageAck`, `messageEdited`, `messageRevoked`, `messageReaction`, `ME` (части 3 и 5).
- Produces: `WahaMessage` с `from` и `to` типа `string | null | undefined` (сверка и чтение события).

- [ ] **Step 1: Написать падающие тесты**

Создайте `apps/api/test/waha-gows-forms.int-spec.ts`:

```ts
import { randomUUID } from 'node:crypto';
import { eq, inArray, like, sql } from 'drizzle-orm';
import type { PinoLogger } from 'nestjs-pino';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, inject, it } from 'vitest';
import { ChannelEventShapeError } from '../src/channels/channel-gateway.js';
import { ChannelWatch } from '../src/channels/channel-watch.js';
import type { WahaClient } from '../src/channels/whatsapp/waha-client.js';
import { WahaEventReader } from '../src/channels/whatsapp/waha-events.js';
import { WhatsAppContacts } from '../src/channels/whatsapp/whatsapp-contacts.js';
import {
  RECONCILE_SOURCE_PREFIX,
  WhatsAppReconciler,
} from '../src/channels/whatsapp/whatsapp-reconcile.js';
import { loadConfig } from '../src/config/config.js';
import { createDb, createPool, type Db } from '../src/db/client.js';
import {
  channelEvents,
  channelWatch,
  whatsappContacts,
  whatsappSession,
} from '../src/db/schema.js';
import { createBoss } from '../src/queue/pg-boss.js';
import { QueueService } from '../src/queue/queue.module.js';
import { SettingsService } from '../src/settings/settings.service.js';
import {
  ME,
  messageAck,
  messageAny,
  messageEdited,
  messageIdOf,
  messageReaction,
  messageRevoked,
  wamessage,
} from './support/waha-events.js';

/** Numbers of this file: tests of other files never list them. */
const tail = () => String(Math.floor(Math.random() * 1e8)).padStart(8, '0');
const numberOf = () => `9963${tail()}`;
const lidOf = () => `66${tail()}${tail()}`.slice(0, 15);

/** An event as the webhook stored it: the envelope without `me` and `environment`. */
function stored(envelope: Record<string, unknown> & { event: string }) {
  const kept: Record<string, unknown> = { ...envelope };
  delete kept['me'];
  delete kept['environment'];
  return { id: randomUUID(), event: envelope.event, payload: kept };
}

/**
 * The documented event as GOWS gave it on the live number (2026-10-11): `to` is null either way —
 * the chat of our own message is only in its id — and our own message is `from` the account itself.
 */
function gows<T extends { payload: Record<string, unknown> }>(envelope: T): T {
  return { ...envelope, payload: { ...envelope.payload, to: null } };
}

/** A deletion as GOWS gives it: the message that replaced the deleted one has no `to`. */
function gowsRevoked<T extends { payload: Record<string, unknown> }>(envelope: T): T {
  const after = envelope.payload['after'] as Record<string, unknown>;
  return { ...envelope, payload: { ...envelope.payload, after: { ...after, to: null } } };
}

describe('the events of WAHA in the forms GOWS gives (seen on the live number, 2026-10-11)', () => {
  let pool: pg.Pool;
  let db: Db;
  let contacts: WhatsAppContacts;
  let reader: WahaEventReader;
  let queue: QueueService;
  let watch: ChannelWatch;
  const numbers: string[] = [];

  /** A listed number WAHA resolved, with its LID. */
  const listed = async () => {
    const number = numberOf();
    const lid = lidOf();
    numbers.push(number);
    await contacts.save({ number, lid, preexisting: false });
    return { number, lid };
  };

  beforeAll(async () => {
    pool = createPool(
      loadConfig({ DATABASE_URL: inject('databaseUrl') }),
      'amin-test',
      () => undefined,
    );
    db = createDb(pool);
    contacts = new WhatsAppContacts(db);
    reader = new WahaEventReader(contacts);
    queue = new QueueService(createBoss({ pool, role: 'web' }));
    watch = new ChannelWatch(db, queue);
    // What a worker of another file recorded (its watchdog runs every minute) is not this file's.
    await db.delete(channelWatch).where(eq(channelWatch.channel, 'whatsapp'));
  });

  // The account was connected long ago.
  beforeEach(async () => {
    await contacts.markConnected(new Date('2020-01-01T00:00:00Z'));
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
    if (numbers.length > 0) {
      await db.delete(whatsappContacts).where(inArray(whatsappContacts.number, numbers));
      numbers.length = 0;
    }
    await db.delete(whatsappSession).where(eq(whatsappSession.name, 'default'));
    await db.delete(channelWatch).where(eq(channelWatch.channel, 'whatsapp'));
  });

  afterAll(async () => {
    await pool.end();
  });

  it("reads the customer's message by the LID of a listed number, with no `to`: the message the webhook dropped live", async () => {
    const { number, lid } = await listed();
    const id = messageIdOf();

    const updates = await reader.read(
      stored(gows(messageAny({ chat: `${lid}@lid`, id, body: 'Здравствуйте' }))),
    );

    expect(updates).toMatchObject([
      {
        kind: 'inbound',
        message: {
          identities: [
            { kind: 'phone', externalId: number },
            { kind: 'lid', externalId: lid },
          ],
          externalId: id,
          text: 'Здравствуйте',
        },
      },
    ]);
  });

  it("reads a message from the phone as the listed customer's, by the chat its id names, never the account's", async () => {
    const { number, lid } = await listed();

    for (const chat of [`${number}@c.us`, `${lid}@lid`]) {
      const id = messageIdOf();
      const [update] = await reader.read(
        stored(gows(messageAny({ chat, id, fromMe: true, body: 'Ответ с телефона' }))),
      );
      expect(update).toMatchObject({
        kind: 'from-phone',
        message: {
          externalId: id,
          identities: [
            { kind: 'phone', externalId: number },
            { kind: 'lid', externalId: lid },
          ],
        },
      });
      expect(JSON.stringify(update)).not.toContain(ME.id.split('@')[0]);
    }
  });

  it('reads the receipt, the edit, the deletion and the reaction with no `to`', async () => {
    const { number, lid } = await listed();
    const chat = `${number}@c.us`;
    const id = messageIdOf();
    const ref = { channel: 'whatsapp', externalId: id };

    expect(await reader.read(stored(gows(messageAck(chat, id, 3))))).toEqual([
      { kind: 'status', ref, status: 'read' },
    ]);
    expect(
      await reader.read(
        stored(
          gows(
            messageEdited({
              chat: `${lid}@lid`,
              editedId: id,
              body: 'Нужен тур на двоих',
              timestamp: 1_791_619_260,
            }),
          ),
        ),
      ),
    ).toEqual([
      { kind: 'edit', ref, text: 'Нужен тур на двоих', editedAt: new Date(1_791_619_260_000) },
    ]);
    expect(
      await reader.read(
        stored(gowsRevoked(messageRevoked({ chat, revokedId: id, timestamp: 1_791_619_300 }))),
      ),
    ).toEqual([{ kind: 'revoke', ref, revokedAt: new Date(1_791_619_300_000) }]);
    expect(
      await reader.read(
        stored(
          gows(
            messageReaction({
              chat: `${lid}@lid`,
              emoji: '👍',
              reactedTo: `true_${chat}_${id}`,
              timestamp: 1_791_619_400,
            }),
          ),
        ),
      ),
    ).toEqual([{ kind: 'reaction', ref, emoji: '👍', reactedAt: new Date(1_791_619_400_000) }]);
  });

  it('refuses a message from the phone whose id names no chat, naming only our id of the event', async () => {
    const { number } = await listed();
    const event = stored(gows(messageAny({ chat: `${number}@c.us`, fromMe: true })));
    (event.payload['payload'] as { id: string }).id = messageIdOf();

    const failure = await reader.read(event).catch((error: unknown) => error);

    expect(failure).toBeInstanceOf(ChannelEventShapeError);
    expect((failure as Error).message).toBe(
      `the channel event ${event.id} has a form its gateway does not read`,
    );
  });

  // A number not on the list is the data layer's to refuse (ContactAllowList), as in part 3.
  it('means nothing for a group, the statuses or a channel, either way', async () => {
    for (const chat of [
      '120363000000000000@g.us',
      'status@broadcast',
      '120363000000000001@newsletter',
    ]) {
      for (const fromMe of [false, true]) {
        expect(
          await reader.read(stored(gows(messageAny({ chat, fromMe, body: 'текст' })))),
        ).toEqual([]);
      }
    }
  });

  it("adds a message from the phone that WAHA lists with no `to`, read as the customer's", async () => {
    const { number, lid } = await listed();
    const chat = `${number}@c.us`;
    const id = messageIdOf();
    const message = {
      ...wamessage({ chat, id, fromMe: true, body: 'Ответ с телефона' }),
      to: null,
    };
    const client = {
      session: () => Promise.resolve({ status: 'WORKING' }),
      recentMessages: (chatId: string) => Promise.resolve(chatId === chat ? [message] : []),
    } as unknown as WahaClient;
    const logger = { info: () => undefined, warn: () => undefined } as unknown as PinoLogger;
    const settings = new SettingsService(
      { load: () => Promise.resolve([{ key: 'whatsapp.allowedNumbers', value: [number] }]) },
      { warn: () => undefined },
    );

    await new WhatsAppReconciler(client, db, watch, contacts, settings, queue, logger).run();

    const [event] = await db
      .select()
      .from(channelEvents)
      .where(eq(channelEvents.sourceId, `${RECONCILE_SOURCE_PREFIX}${id}`));
    expect(event).toBeDefined();
    expect(
      await reader.read({ id: event!.id, event: event!.event, payload: event!.payload }),
    ).toMatchObject([
      {
        kind: 'from-phone',
        message: {
          externalId: id,
          identities: [
            { kind: 'phone', externalId: number },
            { kind: 'lid', externalId: lid },
          ],
        },
      },
    ]);
  });
});
```

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `pnpm test apps/api/test/waha-gows-forms.int-spec.ts`

Expected: FAIL. `Test Files  1 failed (1)` и `Tests  5 failed | 1 passed (6)`. Четыре теста чтения события — `ChannelEventShapeError: the channel event <uuid> has a form its gateway does not read` (схемы требуют строку `to`); тест сверки — `AssertionError: expected undefined to be defined` (сверка не узнаёт сообщение без `to` и не добавляет его). Тест `refuses a message from the phone whose id names no chat, naming only our id of the event` уже проходит.

- [ ] **Step 3: Написать реализацию**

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
import { canonicalMessageId, chatIdOf, chatOf, type MessageSides } from './waha-ids.js';
import { WhatsAppContacts } from './whatsapp-contacts.js';

/*
 * The events of WAHA as the OpenAPI of 2026.9.2 documents them (`WAHAWebhookMessageAny`,
 * `…MessageAck`, `…MessageEdited`, `…MessageRevoked`, `…MessageReaction`, `…SessionStatus`): only
 * the documented fields that are read here, with limits; the rest of an event — `_data` of the
 * engine above all, which "may be changed anytime" — is never read. A field of another type is a
 * form this gateway does not read (ChannelEventShapeError: «Ошибки», by our id of the event).
 *
 * GOWS differs from the OpenAPI in one documented field (seen on the live number, 2026-10-11):
 * `to` is null either way, so the chat of our own message is only in its id (chatIdOf).
 */

/** What a message WhatsApp did not deliver (ack −1) stores; no restart mends it. */
export const NOT_DELIVERED = 'WhatsApp did not deliver the message';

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
  from: ChatIdSchema.nullish(),
  to: ChatIdSchema.nullish(),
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
  from: ChatIdSchema.nullish(),
  to: ChatIdSchema.nullish(),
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
  from: ChatIdSchema.nullish(),
  to: ChatIdSchema.nullish(),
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
 * The chat is the other party: `from`, or `to` for our own message — or, where GOWS leaves `to`
 * empty, the chat its id names (chatIdOf); an event that names no chat is a form this gateway does
 * not read. `from` of our own message is the account itself. A chat by number is that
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
        if ((await this.#customerOf(this.#chatOf(event, ack))) === undefined) return [];
        return [
          {
            kind: 'status',
            ref: this.#ref(event, ack.id),
            status,
            ...(status === 'failed' ? { error: NOT_DELIVERED } : {}),
          },
        ];
      }
      case 'message.edited': {
        const edited = this.#parse(event, EditedSchema, payload);
        if ((await this.#customerOf(this.#chatOf(event, edited))) === undefined) return [];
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
        if (message === undefined || message === null || id === undefined) {
          throw new ChannelEventShapeError(event.id);
        }
        const chat = this.#chatOf(event, { ...message, fromMe: message.fromMe ?? false });
        if ((await this.#customerOf(chat)) === undefined) return [];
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
        if ((await this.#customerOf(this.#chatOf(event, reaction))) === undefined) return [];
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
    const customer = await this.#customerOf(this.#chatOf(event, message));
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

  /** The chat of a message (chatIdOf); an event that names none is not one this gateway reads. */
  #chatOf(event: StoredChannelEvent, sides: MessageSides): string {
    const chat = chatIdOf(sides);
    if (chat === undefined) throw new ChannelEventShapeError(event.id);
    return chat;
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
   * number, or by its LID): anything else in an answer is not read further. The chat of a message
   * is read as the webhook reads it (chatIdOf: GOWS leaves `to` null).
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
   * gateway reads of a `message.any`: never `_data`. False when the reconcile added it before and
   * it is still on its way.
   */
  async #add(message: WahaMessage, externalId: string, now: Date): Promise<boolean> {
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
        if (event === undefined) return false;
        await this.queue.enqueue(webhookProcessQueue, { eventId: event.id }, { tx });
        return true;
      }),
    );
  }
}
```

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `pnpm test apps/api/test/waha-gows-forms.int-spec.ts`

Expected: PASS. `Test Files  1 passed (1)` и `Tests  6 passed (6)`.

- [ ] **Step 5: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Test Files  157 passed (157)` и `Tests  2179 passed (2179)`.

- [ ] **Step 6: Коммит**

```bash
git add apps/api/src/channels/whatsapp apps/api/test/waha-gows-forms.int-spec.ts
git commit -m "fix(whatsapp): the events and the reconcile read the chat of a GOWS message the way the webhook does" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Run: `git status --short`

Expected: пустой вывод.

### Task 5: Пароли WAHA не попадают в журнал, ключ — не по перенаправлению

Переносы части 4, которые не ждут живого номера: WAHA при каждом запуске печатает придуманные пароли панели и Swagger (обе выключены) — теперь пароли заданы; клиент WAHA не идёт по перенаправлениям (перенос итоговой проверки части 3).

**Files:**
- Modify: `apps/api/src/channels/whatsapp/waha-client.ts` (весь файл: `redirect: 'error'` в обоих `fetch`), `deploy/compose.yaml` (весь файл: `WAHA_DASHBOARD_USERNAME`, `WAHA_DASHBOARD_PASSWORD`, `WHATSAPP_SWAGGER_USERNAME`, `WHATSAPP_SWAGGER_PASSWORD` у `waha`), `deploy/deploy.sh` (весь файл: пароли создаются один раз в `.env`), `deploy/env.example` (весь файл: две строки о паролях)
- Test: `apps/api/src/channels/whatsapp/waha-client-redirect.spec.ts`

**Interfaces:**
- Consumes: `WahaClient` (часть 3), `set_env` и `refuse` (`deploy.sh`).
- Produces: переменные `.env` сервера `WAHA_DASHBOARD_PASSWORD`, `WHATSAPP_SWAGGER_PASSWORD` (создаёт `deploy.sh`).

- [ ] **Step 1: Написать падающий тест**

Создайте `apps/api/src/channels/whatsapp/waha-client-redirect.spec.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { Secret } from '../../config/secret.js';
import { WahaClient } from './waha-client.js';

const BASE = 'http://waha:3000';

describe('the WAHA client and redirects', () => {
  it('never follows a redirect, for a call or a file: the key would go where it points', async () => {
    const seen: RequestInit['redirect'][] = [];
    const fetchStub = ((_input: string | URL | Request, init: RequestInit = {}) => {
      seen.push(init.redirect);
      return Promise.resolve(
        new Response(JSON.stringify({ name: 'default', status: 'WORKING' }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        }),
      );
    }) as typeof fetch;
    const client = new WahaClient({
      baseUrl: BASE,
      apiKey: new Secret('test-waha-api-key-0123456789abcdef01234'),
      fetch: fetchStub,
    });
    const signal = AbortSignal.timeout(5_000);

    await client.session(signal);
    const file = await client.file(`${BASE}/api/files/default/3EB0AABB.jpeg`, signal);
    file?.stream.destroy();

    expect(seen).toEqual(['error', 'error']);
  });
});
```

- [ ] **Step 2: Убедиться, что тест падает**

Run: `pnpm test apps/api/src/channels/whatsapp/waha-client-redirect.spec.ts`

Expected: FAIL. `Test Files  1 failed (1)` и `Tests  1 failed (1)`: `AssertionError: expected [ undefined, undefined ] to deeply equal [ 'error', 'error' ]`.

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
 * it is read for; anything else is a WahaCallError. No retry here: the jobs retry. No redirect is
 * followed (`redirect: 'error'`): the key would go along to wherever it points.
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
      response = await this.#fetch(target, { headers: this.#headers(), signal, redirect: 'error' });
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
        redirect: 'error',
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
```

- [ ] **Step 4: Убедиться, что тест проходит, а Compose и скрипт выкладки — в порядке**

Run: `pnpm test apps/api/src/channels/whatsapp/waha-client-redirect.spec.ts`

Expected: PASS. `Test Files  1 passed (1)` и `Tests  1 passed (1)`.

Run (Compose только разбирает файл, контейнеры не запускаются; значения выдуманные):

```bash
bash -n deploy/deploy.sh && echo "deploy.sh: syntax ok"
env -i PATH="$PATH" HOME="$HOME" APP_IMAGE=a CADDY_IMAGE=c DOMAIN=example.com POSTGRES_PASSWORD=p \
  WAHA_API_KEY=k WAHA_DB_PASSWORD=p WAHA_DASHBOARD_PASSWORD=dash0000 WHATSAPP_SWAGGER_PASSWORD=swag0000 \
  docker compose -f deploy/compose.yaml --env-file /dev/null --profile whatsapp config 2>/dev/null |
  grep -c -E 'WAHA_DASHBOARD_USERNAME: amin|WAHA_DASHBOARD_PASSWORD: dash0000|WHATSAPP_SWAGGER_USERNAME: amin|WHATSAPP_SWAGGER_PASSWORD: swag0000'
```

Expected: `deploy.sh: syntax ok`, затем `4`.

Run (кусок `deploy.sh` с паролями — отдельно, на временном `.env`; `openssl` должен быть на машине):

```bash
tmp=$(mktemp -d) && printf 'WAHA_DASHBOARD_PASSWORD=kept0123456789kept0123456789\n' >"$tmp/.env"
( cd "$tmp" && set -euo pipefail
  eval "$(sed -n '/^set_env() {/,/^}/p' "$OLDPWD/deploy/deploy.sh")"
  refuse() { echo "REFUSED: $*"; exit 1; }
  set -a; . ./.env; set +a
  eval "$(sed -n '/  for name in WAHA_DASHBOARD_PASSWORD WHATSAPP_SWAGGER_PASSWORD; do/,/^  done/p' "$OLDPWD/deploy/deploy.sh")"
  grep -c -E '^WAHA_DASHBOARD_PASSWORD=kept0123456789kept0123456789$' .env
  grep -c -E '^WHATSAPP_SWAGGER_PASSWORD=[0-9a-f]{48}$' .env )
( cd "$tmp" && printf 'WAHA_DASHBOARD_PASSWORD=short\n' >.env && set -euo pipefail
  eval "$(sed -n '/^set_env() {/,/^}/p' "$OLDPWD/deploy/deploy.sh")"
  refuse() { echo "REFUSED: $*"; exit 1; }
  set -a; . ./.env; set +a
  eval "$(sed -n '/  for name in WAHA_DASHBOARD_PASSWORD WHATSAPP_SWAGGER_PASSWORD; do/,/^  done/p' "$OLDPWD/deploy/deploy.sh")" )
rm -rf "$tmp"
```

Expected: `1`, `1` (заданный пароль сохранён, недостающий создан — 48 шестнадцатеричных знаков), затем `REFUSED: WAHA_DASHBOARD_PASSWORD must be at least 24 letters and digits` (слишком короткий заданный вручную).

- [ ] **Step 5: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Test Files  158 passed (158)` и `Tests  2180 passed (2180)`.

- [ ] **Step 6: Коммит**

```bash
git add apps/api/src/channels/whatsapp deploy
git commit -m "fix(waha): fixed passwords of the disabled dashboard and Swagger, so none is printed; no redirect for the key" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Run: `git status --short`

Expected: пустой вывод.

### Task 6: Документы — README, решение о хранилище WAHA, переносы части 4

README описывает запись форм, чат сообщения GOWS, свой аккаунт, пароли WAHA и перенаправления; общий план этапа — строку части 4, решение владельца о хранилище WAHA (раздел 6) и «Переносы из части 4».

**Files:**
- Modify: `README.md` (весь файл: раздел «Диалоги» — `WahaClient` без перенаправлений, приём — чат GOWS и `own-chat`, новый пункт «Запись форм событий», чтение события; раздел «Сервер и деплой» — `node dist/waha-shapes.js`, пароли WAHA в `deploy.sh`), `docs/superpowers/plans/2026-10-09-stage-3/README.md` (весь файл: раздел 4 — строка части 4; раздел 6 — решение I-1; «Переносы из части 4 (план)»)

**Interfaces:** нет (только документы).

- [ ] **Step 1: Обновить README**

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

- **Каналы (этап 3, части 2–3): общий конвейер.** Канал — это `ChannelIntake` в web (приём webhook: подпись, конверт, допуск чата) и `ChannelGateway` в worker (что значит сохранённое событие, новый идентификатор исходящего, «печатает», отправка, файл вложения), `apps/api/src/channels/`. WhatsApp — только через WAHA (`apps/api/src/channels/whatsapp/`): приём — `WahaIntake`, шлюз — `WahaGateway` над `WahaClient` (вызовы API WAHA 2026.9.2 с ключом в заголовке `X-Api-Key`, без перенаправлений — ключ не уходит туда, куда они ведут; ошибка называет операцию и HTTP-статус, но не адрес, чат или текст). Шлюз есть у worker, когда заданы `WAHA_URL` и `WAHA_API_KEY`; без них WhatsApp не подключён. Интеграционные тесты подключают свой канал (`apps/api/test/support/test-channel.ts`) или поддельный WAHA (`fake-waha-server.ts`, формы событий — `waha-events.ts` по OpenAPI).
- **WAHA.** Одна сессия `default`; её конфигурация — в коде (`waha-session-config.ts`): имя устройства `Chrome (Amin)`, `ignore` для статусов, групп, каналов и рассылок (первый фильтр; приём отбрасывает их и сам), хранилище GOWS — сообщения, чаты, контакты (без групп и меток), один webhook на `WAHA_WEBHOOK_URL` с событиями `message.any`, `message.ack`, `message.edited`, `message.revoked`, `message.reaction`, `session.status`, подписью `WAHA_WEBHOOK_HMAC_KEY` и повторами `exponential` (2 с, 5 попыток). LID разрешённых номеров и пометку `preexisting` хранит `whatsapp_contacts` (только номера из списка; задача `whatsapp.contacts` — `GET /lids/pn/{номер}` и одно сообщение чата до момента подключения), момент первого подключения — `whatsapp_session` (по событию `session.status` = `WORKING`; миграция `0015_whatsapp_channel`). Отвязка номера стирает оба.
- **Приём.** `POST /api/webhooks/:channel` (сейчас — `whatsapp`; другой канал — 404) без сессии и без проверки `Origin` (`@AnyOrigin()`): его защищает подпись. Тело JSON на этом маршруте приходит в обработчик байтами, как пришло (`@RouteConfig({ rawBody: true })`; разборщики тела — в `create-http-app.ts`, на остальных маршрутах разбор прежний), предел — 1 МиБ. Порядок: подпись WAHA (`X-Webhook-Hmac` — HMAC-SHA512 тела в hex, `X-Webhook-Hmac-Algorithm: sha512`, ключ — `WAHA_WEBHOOK_HMAC_KEY`; нет ключа, нет подписи или она неверна — 401, ничего не хранится) → конверт (`id`, `event`, `session`, `payload`) → сессия `default` → вид события (хранятся `message.any`, `message.ack`, `message.edited`, `message.revoked`, `message.reaction` и `session.status` — последний без чата; доставка старше 7 дней — `stale`) → чат: собеседник — `from`, у своих сообщений `to`, а где движок оставляет его пустым (GOWS: `to` всегда `null`, проверено на живом номере 2026-10-11), — чат из идентификатора сообщения `true_<чат>_<id>` (`chatIdOf`; `from` своего сообщения — сам аккаунт и чатом не бывает); у удаления — из сообщения `after`. Чат с самим аккаунтом (номер или LID из `me` конверта) отбрасывается всегда (`own-chat`), даже если номер в списке; сверка этого пока не различает — свой номер в список не вносится (часть 7). Чат должен быть номером из `whatsapp.allowedNumbers` (`@c.us` или `@s.whatsapp.net`). Чат по LID допускается, только если это LID разрешённого номера (`LidDirectory` читает `whatsapp_contacts` не чаще раза в 30 с на все события) и номер всё ещё в списке. Группы, статусы, каналы, рассылки, неизвестный LID, чат неизвестного вида и номер не из списка **отбрасываются**: ответ тот же — 200 `{ ok: true }`, в базе, очереди и журнале ничего, только счётчик `DroppedChannelEvents` — раз в минуту строка `channel events dropped` со счётами по каналу, виду события и причине, без номеров, чатов и текста. Отброшенное событие не стоит ни одного запроса к базе: список читается из кеша настроек. Принятое — одна транзакция: строка `channel_events` (конверт без `me` — номера самого аккаунта — и `environment`; повтор того же `id` события ничего не пишет) и задача `webhook.process`; в журнале — `channel event stored` с нашим id события и видом.
- **Запись форм событий** (этап 3, часть 4; `EventShapes`, `apps/api/src/channels/whatsapp/event-shapes.ts`): временная диагностика проверки на живом номере — какие поля и каких типов на самом деле приходят в webhook WAHA (формы OpenAPI и GOWS расходятся). По умолчанию выключена. Включается на сервере командой внутри контейнера web: `cd /opt/amin && sudo -u deploy docker compose exec -T web node dist/waha-shapes.js on [минуты]` (по умолчанию 15, не больше 60, потом выключается сама); `… show` — что записано, `… off` — выключить и забыть. Хранится только в памяти процесса web: не больше 100 разных форм (события остальных только считаются), форма забывается через час после последнего появления, всё — при `off` и перезапуске web. Форма — имена полей, типы значений, «да/нет», слова закрытых наборов (вид события, движок, `source`, MIME-тип) и идентификаторы чатов и сообщений, где каждая цифра заменена на `9`, а каждая буква — на `x` (кроме `true`/`false` и сервера после `@`); ни номера, ни имени, ни текста, ни адреса файла; рядом — что стало с событием (принято или причина отбрасывания) и сколько таких пришло. Команда — `POST /api/webhooks/whatsapp/shapes`: только с адреса самого контейнера (127.0.0.1; другой адрес — 404), с подписью ключом `WAHA_WEBHOOK_HMAC_KEY`, как у webhook (иначе 401), и не старше минуты; из интернета маршрут закрыт Caddy (`/api/webhooks/…`), в журнал запрос не пишется.
- **Чтение события** (`webhook.process`, `ChannelEventProcessor`): шлюз канала переводит событие в изменения (сообщение клиента, сообщение с телефона, правка, удаление, статус, реакция клиента, «сессия работает»); у WhatsApp — `WahaEventReader` по схемам OpenAPI (только документированные поля, `_data` движка не читается; `from` и `to` могут быть пустыми — GOWS, — чат берётся так же, как при приёме, `chatIdOf`, а событие без чата — форма, которую шлюз не читает): клиент — номер и его LID, номер первым; сообщение старше первого подключения номера не добавляется (история не импортируется); контакт с перепиской до подключения начинает диалог в режиме `human` (`preexisting`); файл описывается по `media.mimetype` (WAHA сам медиа не скачивает); статусы — только наших сообщений; реакция с телефона не хранится. Если номер — одного клиента, а LID — другого, в журнал пишется предупреждение с UUID клиентов, их записывает слой данных — со своей проверкой списка (вторая линия). Идентификатор сообщения — в одной форме: `canonicalMessageId` (`apps/api/src/channels/whatsapp/waha-ids.ts`) отрезает приставку `true_/false_<чат>_` и участника группы. Сообщению с файлами — задача `media.fetch` на каждый ещё не сохранённый файл. Изменение сообщения, которого ещё нет (правка, удаление, статус или реакция обогнали своё сообщение), повторяется, пока событию меньше 2 минут (`ChannelEventNotReadyError`), но не на последней попытке; потом ничего не меняет (`missing` в журнале). Сообщение клиента старше `whatsapp.maxReplyAgeMinutes` к моменту записи (WAHA доставил поздно, нашла сверка) — «позднее»: диалог в режиме `ai` получает пометку `attention = 'late_message'`, ответ AI в него не ставится (`late`), пометку снимает менеджер — взяв диалог, вернув его AI, закрыв или ответив из админки. Сообщение с телефона старше последней смены режима (`conversations.mode_changed_at`: менеджер вернул диалог AI позже) записывается, но режим не меняет и ответы AI не отменяет. Повтор сообщения (повтор доставки, эхо нашей отправки, сверка) узнаётся по `external_id` без блокировок. Событие формы, которой шлюз не знает, сразу уходит в «Ошибки» с нашим id события; `session.status` = `SCAN_QR_CODE` (номер отвязан, в том числе с телефона) стирает момент подключения и LID, известные до этого события. Событие отмечается `processed_at` в конце: повтор до этого применяет его ещё раз, ничего не удваивая.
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

- [ ] **Step 2: Обновить общий план этапа**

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

**Решение владельца о хранилище WAHA (I-1), 2026-10-11: «оставь как есть пока что».** WAHA хранит в базах роли `waha` то, что задано в части 3 (вопрос 8: новые сообщения и список чатов личного номера — `messages: true`, `chats: true`; контакты — нет), без срока хранения; «Отвязать» эти данные не удаляет; база сессии — вне копий `deploy.sh`. Срок хранения, `chats: false` и удаление данных WAHA при «Отвязать» (`DELETE /api/sessions/default` после `logout`) не вводятся до нового решения владельца; пересмотреть до подключения рабочего номера (этап 6). Номер привязан по QR 2026-10-11.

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

- [ ] **Step 3: Прогнать все проверки, сборку и проверку админки**

Run: `pnpm check`

Expected: код выхода 0; `Test Files  158 passed (158)` и `Tests  2180 passed (2180)`.

Run: `pnpm build && bash scripts/e2e-smoke.sh`

Expected: код выхода 0; в выводе `migrate: "applied":17`, `admin served: 1`, `page: 200 text/html; charset=utf-8`, `api 404: 404 application/json; charset=utf-8`, `e2e exit: 0 3 passed`, `web exit: 0`, `error lines: 0`.

- [ ] **Step 4: Коммит**

```bash
git add README.md docs/superpowers/plans/2026-10-09-stage-3/README.md
git commit -m "docs: the capture of shapes, the chat of a GOWS message, WAHA's passwords; the owner's decision on WAHA's storage; carry-overs of part 4" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Run: `git status --short`

Expected: пустой вывод.

### Task 7: Проверка на живом номере (координатор, после слияния и выкладки)

**Перед слиянием предупредить владельца: выкладка перезапустит WAHA; телефон — в сети; QR не сканировать.** Часть 6 не сливается и не выкладывается, пока не пройдены шаги 2–6 (перезапуск web стирает формы); часть 6 сливается после части 4 и сохраняет её строки README (см. заголовок плана).

**Выполняет координатор, не исполнитель задач 1–6.** После слияния ветки части в `main`, зелёного CI и успешной выкладки (`Deploy`). Нужен телефон владельца (личный номер, привязанный к WAHA) и телефон с номером из списка (тестовый). Каждая команда печатает только числа, имена видов событий и причин, состояния и обезличенные формы — **никогда номер, LID, текст, имя или ключ**. `.env` и `connections.md` не читаются. Ни одна команда не меняет данные, кроме включения и выключения записи форм. Итоги — в раздел «Итоги частей» общего плана этапа (шаг 9).

**Files:** нет (наблюдения; итоги записывает координатор отдельным коммитом документации).

Во всех шагах:

```bash
on_server() { ssh -o BatchMode=yes root@23.88.122.57 "cd /opt/amin && $1"; }
psql_server() { ssh -o BatchMode=yes root@23.88.122.57 'cd /opt/amin && sudo -u deploy docker compose exec -T db psql -U amin -d amin -tA -F " " -v ON_ERROR_STOP=1'; }
```

- [ ] **Step 1: Выкладка прошла, WAHA пересоздан без паролей в журнале, сессия пережила перезапуск**

Изменение окружения `waha` (пароли) пересоздаёт контейнер при выкладке: это первый настоящий перезапуск привязанной сессии (перенос части 5: проходит ли она через `SCAN_QR_CODE`).

Run:

```bash
on_server 'tail -n 1 deploy.log | grep -c "deploy: done:"; sudo -u deploy docker compose --profile whatsapp ps --format "{{.Service}} {{.State}}"; sudo -u deploy docker compose --profile whatsapp logs --no-color waha 2>&1 | grep -c -i -E "password|credential"'
psql_server <<'SQL'
select 'session', session, (now() - checked_at) < interval '3 minutes' from channel_watch where channel = 'whatsapp';
select 'connected', count(*) from whatsapp_session where connected_at is not null;
select 'lids', count(*) from whatsapp_contacts where lid is not null;
SQL
```

Expected: `1`; `caddy running`, `db running`, `waha running`, `web running`, `worker running` (порядок может отличаться); `0` строк журнала WAHA с `password`/`credential`; `session WORKING t`, `connected 1`, `lids 1`. Если `connected 0` или `lids 0` — сессия прошла через `SCAN_QR_CODE` и момент подключения стёрт (перенос части 5): записать в итоги; QR **не** сканировать без решения владельца; сообщения номера будут отброшены как `unknown-lid` до следующего запуска `whatsapp.contacts` (до 10 минут).

Если строк с `password`/`credential` больше 0 — не выводить их; записать число и проверить имена переменных в `deploy/compose.yaml` по документации WAHA 2026.9.2 (перенос в «Переносы из части 4»).

- [ ] **Step 2: Включить запись форм и снять исходные числа**

Run:

```bash
on_server 'sudo -u deploy docker compose exec -T web node dist/waha-shapes.js on 60 | grep -c "\"capturing\": true"'
psql_server <<'SQL'
select 'events', count(*) from channel_events;
select 'messages', count(*) from messages;
select 'attachments', count(*) from attachments;
select 'customers', count(*) from customers;
select 'identities', kind, count(*) from customer_identities group by kind order by kind;
SQL
```

Expected: `1`; затем пять-шесть строк чисел — записать как «до».

- [ ] **Step 3: Владелец и тестовый номер выполняют сценарий**

Попросить владельца (между действиями — 10–20 секунд, не быстрее):

1. С тестового номера — текст личному номеру владельца.
2. С тестового номера — фото с подписью.
3. С тестового номера — голосовое на несколько секунд.
4. С тестового номера — изменить текст из п. 1.
5. С тестового номера — удалить у всех фото из п. 2.
6. С телефона владельца — ответить тестовому номеру текстом (сообщение с телефона).
7. С тестового номера — реакция на ответ из п. 6; с телефона владельца — реакция на сообщение из п. 3.
8. Владелец пишет кому-нибудь не из списка или получает сообщение в группе (обычная личная переписка) — это и есть проверка отброшенного; ничего специально отправлять не нужно, если за время проверки личные сообщения и так приходят.
9. Владелец говорит: приходили ли на телефон push-уведомления о сообщениях тестового номера и личной переписки (да/нет), остался ли телефон «в сети».

Подождать 5 минут после п. 7: за это время пройдёт сверка (`channel.reconcile`, раз в 5 минут) — повтор тех же сообщений.

- [ ] **Step 4: Что сохранено — только числа**

Run:

```bash
psql_server <<'SQL'
select 'events', event, count(*) from channel_events where received_at > now() - interval '2 hours' group by event order by event;
select 'messages', direction, author, type, status, count(*) from messages where occurred_at > now() - interval '2 hours' group by 1, 2, 3, 4, 5 order by 1, 2, 3, 4, 5;
select 'changes', count(*) filter (where edited_at is not null), count(*) filter (where deleted_at is not null), count(*) filter (where reaction is not null) from messages where occurred_at > now() - interval '2 hours';
select 'attachments', a.status, count(*) from attachments a join messages m on m.id = a.message_id where m.occurred_at > now() - interval '2 hours' group by a.status order by a.status;
select 'repeats', count(*) from (select external_id from messages where channel = 'whatsapp' and external_id is not null group by external_id having count(*) > 1) d;
select 'customers', count(*) from customers;
select 'identities', kind, count(*) from customer_identities group by kind order by kind;
select 'conversations', mode, status, count(*) from conversations group by mode, status order by mode, status;
select 'jobs', name, state, count(*) from pgboss.job where name in ('webhook.process', 'media.fetch') and created_on > now() - interval '2 hours' group by name, state order by name, state;
SQL
```

Expected: события `message.any` (≥ 5), `message.edited` (≥ 1), `message.revoked` (≥ 1), `message.reaction` (≥ 1), `message.ack` — сколько пришло; сообщения: `in customer text`, `in customer image`, `in customer audio`, `out manager text` (с телефона); его `status` — `delivered` или `read` (тестовый телефон открыл чат), если только `sent` — подтверждения не доходят: сравнить форму `message.ack` (шаг 6) и записать; `changes` — правок ≥ 1, удалений ≥ 1, реакций ≥ 1; вложения `stored` — 2 (фото, голосовое); `repeats 0`; клиентов больше на 1 (или столько же, если тестовый номер писал раньше), `identities lid` и `phone` — по одному на тестового клиента; задачи `completed`, ни одной `failed`. Любая `failed` или нулевое число там, где ждали больше нуля, — расхождение: смотреть шаг 6 (формы) и записать.

- [ ] **Step 5: Отброшенное считается, но не хранится**

Run:

```bash
on_server 'sudo -u deploy docker compose logs --no-color --since 2h web 2>&1 | grep "channel events dropped" | grep -o "\"whatsapp [a-z.]* [a-z-]*\":[0-9]*" | awk -F"\":" "{s[\$1]+=\$2} END {for (k in s) print s[k], k\"\\\"\"}" | sort -rn | head -30'
on_server 'sudo -u deploy docker compose logs --no-color --since 2h web worker 2>&1 | grep -c -E "(^|[^0-9])([0-9]{11,12}|[0-9]{14,15})([^0-9]|$)|@lid|@c\.us|@s\.whatsapp\.net"'
on_server 'sudo -u deploy docker compose --profile whatsapp logs --no-color --since 2h waha 2>&1 | wc -l; sudo -u deploy docker compose --profile whatsapp logs --no-color --since 2h waha 2>&1 | grep -c -E "(^|[^0-9])([0-9]{11,12}|[0-9]{14,15})([^0-9]|$)|@lid|@c\.us|@s\.whatsapp\.net"'
```

Expected: строки `K "whatsapp message.any not-listed"` — сумма за 2 часа по каждому виду и причине (и `group`, `status`, `own-chat`, … — сколько пришло личной переписки), **ни одной** `no-chat` для `message.any`; `0` строк журнала web и worker с номером или идентификатором чата; для WAHA — число строк и `0` строк с номером или чатом (иначе записать: журнал WAHA содержит идентификаторы чатов — перенос части 3). Число клиентов в шаге 4 выросло не больше чем на тестового.

- [ ] **Step 6: Формы событий — проверить обезличенность, сохранить, выключить**

Run:

```bash
on_server 'sudo -u deploy docker compose exec -T web node dist/waha-shapes.js show | grep -c "\"outcome\""'
on_server 'sudo -u deploy docker compose exec -T web node dist/waha-shapes.js show | grep -v -E "^ *\"(count|secondsLeft|overflow|.array|.more)\": [0-9]+,?$" | grep -c "[0-8]"'
on_server 'sudo -u deploy docker compose exec -T web node dist/waha-shapes.js show | grep -c "[А-Яа-яЁё]"'
on_server 'sudo -u deploy docker compose exec -T web node dist/waha-shapes.js show | grep -o ": \"[^\"]*[@_][^\"]*\"" | sed -E "s/^: \"status@broadcast\"/: \"\"/; s/@(c\.us|lid|g\.us|s\.whatsapp\.net|newsletter|broadcast)//g; s/^: \"(true|false)_/: \"_/" | grep -c "[A-Za-wyz]"'
```

Expected: число записанных форм (больше 0), затем `0`, `0`, `0`: ни одной цифры, кроме `9`, вне счётчиков; ни одной кириллической буквы; ни одной буквы, кроме `x`, в значениях-идентификаторах (с `@` или `_`), не считая `true`/`false` и сервера после `@`. Если хоть одно из трёх чисел не `0` — **не** сохранять формы: выключить запись (`… waha-shapes.js off`) и записать расхождение (только число, не вывод).

Только если все три числа `0` — сохранить формы в рабочий каталог координатора (они обезличены) и выключить запись:

```bash
on_server 'sudo -u deploy docker compose exec -T web node dist/waha-shapes.js show' >s3p4-live-shapes.json
on_server 'sudo -u deploy docker compose exec -T web node dist/waha-shapes.js off | grep -c "\"capturing\": false"'
```

Expected: `1`. Сравнить формы `message.ack`, `message.edited`, `message.revoked`, `message.reaction` и конверта (`me.lid`) с тестами задач 3–4; расхождения — правка разбора (первый пункт «Переносов из части 4»).

- [ ] **Step 7: Память, соединения, что хранит WAHA, что есть в образе**

Run:

```bash
on_server 'docker stats --no-stream --format "{{.Name}} {{.MemUsage}}" | sort'
psql_server <<'SQL'
select 'connections', coalesce(usename, '-'), count(*) from pg_stat_activity group by usename order by usename;
select 'waha databases', count(*), pg_size_pretty(coalesce(sum(pg_database_size(datname)), 0)::bigint) from pg_database where datname not in ('amin', 'postgres', 'template0', 'template1');
SQL
on_server 'sudo -u deploy docker compose --profile whatsapp exec -T waha sh -c "for c in wget curl node; do command -v \$c >/dev/null && echo has-\$c; done; true"'
on_server 'docker diff $(sudo -u deploy docker compose --profile whatsapp ps -q waha) | awk "{print \$2}" | cut -d/ -f1-3 | sort | uniq -c | sort -rn | head -10'
```

Expected: память каждого контейнера (у `waha` — для `mem_limit`, сейчас 1 ГиБ); соединения по ролям (`amin`, `waha`; у `waha` не больше 40); число баз WAHA и их общий размер; какие из `wget`, `curl`, `node` есть в образе WAHA (для `healthcheck`); каталоги, в которые WAHA писал внутри контейнера (для `read_only: true`). Всё — в итоги и в «Переносы из части 4».

- [ ] **Step 8: Повтор — одно сообщение один раз**

Сверка за шаги 3–4 уже прошла хотя бы раз и нашла те же сообщения.

Run:

```bash
on_server 'sudo -u deploy docker compose logs --no-color --since 2h worker 2>&1 | grep "whatsapp reconciled" | grep -o "\"found\":[0-9]*,\"added\":[0-9]*" | sort | uniq -c'
```

Expected: строки `N "found":K,"added":0` (сверка видит сообщения, но ничего не добавляет: все уже есть); `"added"` больше 0 означает, что webhook что-то потерял, — записать. Вместе с `repeats 0` шага 4 это проверка «повтор не создаёт второе сообщение».

- [ ] **Step 9: Записать итоги**

В `docs/superpowers/plans/2026-10-09-stage-3/README.md`, раздел 9 «Итоги частей», — пункт «Часть 4 — проверка WAHA на личном номере (дата)»: коммиты, числа `pnpm check`, итог каждого шага 1–8 (числами), формы GOWS для `message.ack`, `message.edited`, `message.revoked`, `message.reaction` и `me` (обезличенные, по `s3p4-live-shapes.json`), ответ владельца о push-уведомлениях, память WAHA, решение по каждому пункту «Переносов из части 4», который закрыли наблюдения. Коммит документации с подписью `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`, push.

Expected: итоги записаны, ни одного номера, LID, текста или ключа в коммите (`git show --stat` и просмотр текста перед коммитом). Проверка командой, до коммита:

```bash
git diff --cached | grep -c -E "^\+.*(([0-9]{11,12}|[0-9]{14,15})|[0-8][0-9]*@(c\.us|lid|s\.whatsapp\.net))"
```

Expected `0`.
