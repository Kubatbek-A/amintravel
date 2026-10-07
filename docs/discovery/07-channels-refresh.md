# 07 — Каналы: обновление фактов перед этапом 3

Дата: 2026-10-08. Обновляет `04-waha-research.md` (2026-10-05) и `05-instagram-research.md` (2026-10-06) перед планированием этапа 3 «Каналы и диалоги».

Источники: официальная документация WAHA (waha.devlike.pro), Docker Hub `devlikeapro/waha`, OpenAPI работающего экземпляра WAHA, официальная документация Meta (developers.facebook.com). Метки: **[док]** — сказано в официальном источнике; **[запуск]** — проверено запуском WAHA на этом компьютере; **[вывод]** — наше заключение, прямо в источниках не сказано; **[неясно]** — источники расходятся или молчат.

Ни один номер WhatsApp и ни один аккаунт Instagram при этом не подключались.

## 1. Коротко

1. **Instagram: для работы с клиентами, по-видимому, нужны App Review и верификация бизнеса — это уже не запасной вариант.** Таблица требований на странице webhook Meta для Business Login for Instagram прямо указывает: уровень доступа — Advanced Access, верификация бизнеса — обязательна. Страница Messaging API по-прежнему допускает Standard Access для собственного аккаунта, но теперь с оговоркой «часть функций может работать неправильно до получения Advanced Access». Итог: верификацию бизнеса и App Review нужно начинать сейчас, а не после проверки на реальном аккаунте. Канал разрабатывается и проверяется на аккаунтах-тестировщиках; клиентов он получит после одобрения. Формулировка спецификации (§8: «до прохождения проверки приложения канал работает только с аккаунтами-тестировщиками») оказывается верной.
2. **WAHA 2026.9.2 — отдельные образы на каждый движок, всё бесплатно (Apache-2.0).** Запуск подтвердил: тег `gows-arm-2026.9.2` поднимается за ~3 секунды, сообщает `tier: CORE`, весь API закрыт ключом. В покое занимает 250–390 МиБ. QR-код выдаётся сразу; если его не отсканировать, сессия через ~2,5 минуты переходит в `FAILED`, и её нужно перезапускать. Появились три вещи, полезные этапу 3: API ограничений WhatsApp (`/capping`, `/timelock`), заранее заданный идентификатор исходящего сообщения (идемпотентная отправка) и scoped-ключи API.
3. **Хранение сессии WAHA в PostgreSQL устроено не так, как записано в спецификации.** WAHA сам создаёт отдельную базу на каждую сессию (`waha_{namespace}_{session}`), поэтому его пользователю нужны права на создание баз. Документация при этом советует поднять `max_connections` до 3000. Решение нужно принять до Compose (раздел 3.6).

## 2. Что изменилось по сравнению с 04 и 05

| Тема | Было записано | Сейчас | Следствие |
|---|---|---|---|
| Образ WAHA | `devlikeapro/waha`, движок задаётся переменной | Отдельные теги на движок и архитектуру: `gows-2026.9.2` (amd64), `gows-arm-2026.9.2` (arm64), `noweb-…`, `chrome-…`. `latest` — браузерный WEBJS **[док, Docker Hub]** | Берём тег `gows-<версия>` под архитектуру сервера и закрепляем по хешу (digest), как образы приложения |
| Лицензия | «С 2026.6.1 всё бесплатно» | Подтверждено: все функции бывшего Plus — в Core, «a single Community tier». Репозиторий — Apache-2.0. Образ `waha-plus` больше не нужен **[док]**. README на GitHub всё ещё описывает Plus с паролем — устарел **[неясно]** | Платы нет; ограничений на число сессий нет |
| Ограничения WhatsApp | Только ошибки 463 и 475 при отправке | С 2026.8: `GET /api/sessions/{session}/capping` и `/timelock`; в `me` — `reachoutTimelock` и `messageCapping`; в `session.status` для `WORKING` — `data.reachoutTimelock` **[запуск: OpenAPI]** | Сторож читает состояние ограничения напрямую и знает время его снятия (`timeEnforcementEnds`), а не угадывает по ошибкам |
| Идемпотентная отправка | Не было | В запросах отправки есть поле `id` (заранее сгенерированный идентификатор), `GET /api/{session}/new-message-id` (с 2026.4, NOWEB/GOWS) **[док, запуск: OpenAPI]** | Идентификатор исходящего создаётся до отправки и хранится в `messages.external_id`; повтор задачи идёт с тем же `id`. Защищает ли повтор с тем же `id` от второй копии у клиента — **[неясно]**, проверяется на тестовом номере |
| Ключи API | Один ключ `WAHA_API_KEY` | Ключи на сессию (`/api/keys`, с 2026.1), области действия ключа (2026.4), scoped-ключи для медиа и управления (2026.7) **[док]** | Можно выдать backend ключ только на нужную сессию. Нужен ли главный ключ для создания сессии — проверяется по OpenAPI в части плана |
| QR-код | «Обновляется примерно каждые 20 секунд» | «Первый код действует 60 секунд, следующие — по 20, всего до 6 кодов», затем `FAILED` **[док]**. Запуск: код меняется каждые ~20 с, `FAILED` наступил через ~2,5 мин **[запуск]** | Раздел «Каналы» показывает кнопку «Получить новый код» (перезапуск сессии), когда сессия в `FAILED` |
| QR в журнале | Не упоминалось | По умолчанию WAHA печатает QR-код в журнал контейнера (`WAHA_PRINT_QR`) **[запуск]** | `WAHA_PRINT_QR=false`: QR в журнале позволяет любому, кто читает журналы, привязать устройство к номеру |
| Имя устройства | `WAHA_CLIENT_DEVICE_NAME` | В конфигурации сессии: `config.client.deviceName` и `browserName`; без них GOWS представляется как `Ubuntu` / `Firefox` **[запуск]**. Работает только при входе по QR, не по коду **[док]** | Задаём при создании сессии |
| Хранение сессии в PostgreSQL | «Отдельная база в нашем PostgreSQL» | WAHA создаёт базу на каждую сессию, пользователю нужны права create/drop database, совет — `max_connections=3000` **[док]** | Решение в разделе 3.6 |
| Медиа | Файлы локально 180 с (`WHATSAPP_FILES_LIFETIME`) | Документация: локально `/app/.media`, 180 с. Запуск GOWS: проверка `/health` показывает каталог медиа `/tmp/whatsapp-files` **[запуск]**. Управление скачиванием: `WAHA_EVENTS_DOWNLOAD_MEDIA`, `WAHA_EVENTS_DOWNLOAD_MEDIA_MIMETYPES`; `hasMedia: true` при `media.url: null` — файл не скачан по настройке **[док]** | Файл забираем сразу по событию; при `media.url: null` и `hasMedia: true` — запись об ошибке вложения, а не тихий пропуск |
| Наблюдаемость | Метрики Prometheus | `GET /metrics`, трассировка OpenTelemetry (2026.8) **[док]** | Не нужно в этапе 3; пригодится на этапе 6 |
| Движки | GOWS основной, NOWEB запасной | Без изменений. GOWS — «future replacement for NOWEB». Все нужные нам события и методы помечены ✔️ у обоих; у NOWEB история, чаты и LID требуют включённого хранилища **[док]**. Официального сравнения стабильности нет **[неясно]** | Оставляем GOWS; проверка на тестовом номере остаётся |
| Instagram: доступ | Standard Access + Live, возможно, достаточно | Страница webhook: для Business Login for Instagram — Advanced Access и обязательная верификация бизнеса **[док]**. Страница Messaging API: Standard Access для своих аккаунтов, «Some features may not work properly until your app has been granted Advanced Access» **[док]** | Раздел 1, пункт 1 |
| Instagram: версия API | v25.0 или v26.0 | v26.0 вышла 29.07.2026, v25.0 действует до 29.07.2028 **[док]** | Фиксируем v26.0 в настройке кода |
| Instagram: медиа | Видео до 25 МБ | Видео: mp4, ogg, avi, mov, webm до 25 МБ; изображения можно отправлять по attachment ID (13.03.2026) **[док]** | Не влияет на этап 3 (в нём только текст от менеджера) |
| Instagram: Human Agent | Противоречие: «недоступен для Instagram» | Страница Messaging API для Instagram Login прямо описывает метку для ответа вне 24 часов; на странице политики запрета для Instagram нет; Overview указывает Human Agent для обеих конфигураций **[док]**. Противоречие снято | Остаётся требование App Review и верификации |
| Instagram: новое после апреля 2026 | — | В changelog Messenger Platform записей про Instagram после 27.04.2026 не найдено **[док]** | — |

## 3. WAHA: подтверждённые факты

### 3.1. Версия и образы

- Последний выпуск — **2026.9.2**, 02.10.2026. Предыдущие: 2026.9.1 (22.09), 2026.8.2 (01.09), 2026.8.1 (14.08) **[Docker Hub]**.
- Теги одного выпуска: `latest-…`, `chrome-…` (браузерные), `noweb-…`, `gows-…` — amd64; `arm-…`, `gows-arm-…`, `noweb-arm-…` — arm64. Плавающие теги без версии (`gows`, `gows-arm`) указывают на последний выпуск **[Docker Hub]**.
- Образ `gows-arm-2026.9.2`: 746 МБ распакованный, digest `sha256:071e2ca060ad5ccff2328e197ecb5a1c32edec855ccf7bbdd680ed5ad0587e17` **[запуск]**. Для сервера берётся digest тега под его архитектуру.
- Лицензия Core — Apache-2.0 ([GitHub](https://github.com/devlikeapro/waha)); с 2026.6 «all features that used to be in WAHA Plus … are available in WAHA Core - 100% free and open source» ([WAHA Plus](https://waha.devlike.pro/docs/how-to/waha-plus/)).
- Ссылки: [Changelog](https://waha.devlike.pro/docs/overview/changelog/), [Docker Hub](https://hub.docker.com/r/devlikeapro/waha/tags), [Engines](https://waha.devlike.pro/docs/how-to/engines/), [GOWS](https://waha.devlike.pro/docs/engines/gows/).

### 3.2. Движки

| | GOWS | NOWEB | WEBJS |
|---|---|---|---|
| Основа | Go, WebSocket, без браузера | Node.js (Baileys), WebSocket, без браузера | Chromium через Puppeteer |
| Положение по документации | «new generation engine… future replacement for NOWEB» | «Lightweight, fast, and flexible» | «Stable, reliable, and predictable»; движок по умолчанию |
| `message.any`, `message.ack`, `message.edited`, `message.revoked`, `message.reaction`, `session.status` | ✔️ | ✔️ | ✔️ |
| `sendSeen`, `startTyping`/`stopTyping`, `sendText`/`Image`/`File`/`Voice`, `presence` | ✔️ | ✔️ | ✔️ |
| LID, чаты, сообщения чата (для сверки) | ✔️ | ✔️ только с включённым хранилищем | ✔️ |
| Глубина истории | `WAHA_GOWS_DEVICE_HISTORY_SYNC_FULL_SYNC_DAYS_LIMIT`, `…_RECENT_SYNC_DAYS_LIMIT`, `…_INITIAL_SYNC_MAX_MESSAGES_PER_CHAT`; по умолчанию — вся доступная история | `noweb.store.fullSync`; без него — 90 дней | — |
| Хранилище | `config.gows.storage.*` (сообщения, чаты, контакты и др.) — по умолчанию включено | `config.noweb.store.enabled` — по умолчанию выключено, после QR не меняется | — |

Источник — [Engines](https://waha.devlike.pro/docs/how-to/engines/) и OpenAPI 2026.9.2. Цифр по памяти на сессию на текущих страницах нет; в `04` записано 200 МБ для GOWS и NOWEB. Официального сравнения стабильности GOWS и NOWEB нет **[неясно]**.

Для нас: GOWS. Глубину истории ограничиваем (сверке нужны дни, а не годы), иначе первая синхронизация раздувает хранилище **[док: GOWS]**.

### 3.3. Сессия и QR

- Статусы: `STOPPED`, `STARTING`, `SCAN_QR_CODE`, `PASSKEY_REQUIRED`, `PASSKEY_CONFIRMATION_REQUIRED`, `WORKING`, `FAILED` **[док, запуск: OpenAPI]**. Привязка через passkey (WebAuthn) появилась для GOWS в 2026.7; нам она не нужна, но статусы нужно распознавать.
- QR: `GET /api/{session}/auth/qr` — PNG по умолчанию, base64 в JSON при `Accept: application/json`, исходная строка при `?format=raw` **[док, запуск]**.
- Срок QR: первый код — 60 с, затем по 20 с, всего до 6 кодов, затем `FAILED` ([Sessions](https://waha.devlike.pro/docs/how-to/sessions/)).
- Привязка по коду: `POST /api/{session}/auth/request-code`. Документация советует оставлять QR запасным путём: код доступен не всегда **[док]**.
- `stop` — остановить с сохранением данных; `logout` — выйти и стереть данные авторизации, конфигурация остаётся; `DELETE` — удалить всё; `restart` — остановить и сразу запустить **[док]**.
- Конфигурация сессии (`SessionConfig`): `metadata` (приходит в каждом webhook), `proxy`, `ignore` (`status`, `groups`, `channels`, `broadcast`), `client` (`deviceName`, `browserName`), `gows.storage`, `noweb`, `webhooks[]` **[запуск: OpenAPI]**.

### 3.4. События webhook

- Конверт: `id` (ULID с приставкой `evt_`), `timestamp` (мс), `session`, `metadata`, `engine`, `event`, `payload`, `me`, `environment` **[док, OpenAPI]**.
- Заголовки: `X-Webhook-Request-Id`, `X-Webhook-Timestamp` (мс); при HMAC — `X-Webhook-Hmac` (SHA-512) и `X-Webhook-Hmac-Algorithm: sha512` ([Events](https://waha.devlike.pro/docs/how-to/events/)).
- Повторы: `retries.policy` — `constant`, `linear` (2, 4, 6, 8), `exponential` (с разбросом 20 %), `delaySeconds`, `attempts`. Глобальные переменные: `WHATSAPP_HOOK_URL`, `…_EVENTS`, `…_HMAC_KEY`, `…_RETRIES_POLICY`, `…_RETRIES_DELAY_SECONDS`, `…_RETRIES_ATTEMPTS`, `…_CUSTOM_HEADERS` **[док]**.
- Полный список событий 2026.9.2: `session.status`, `message`, `message.reaction`, `message.any`, `message.ack`, `message.ack.group`, `message.waiting`, `message.revoked`, `message.edited`, `state.change`, `group.*`, `group.v2.*`, `presence.update`, `poll.vote`, `poll.vote.failed`, `chat.archive`, `call.received`, `call.accepted`, `call.rejected`, `label.*`, `event.response`, `event.response.failed`, `engine.event` **[запуск: OpenAPI]**.
- Сообщение (`WAMessage`): `id` (вида `false_<чат>_<ид>`; `true_` — наше), `timestamp` (секунды), `from`, `to`, `fromMe`, `source` (`api` | `app`, только в событиях и только при `fromMe: true`), `participant`, `body`, `hasMedia`, `media` (`url`, `mimetype`, `filename`, `s3`, `error`), `ack`, `ackName`, `replyTo`, `_data` (сырые данные движка, «may be changed anytime») **[запуск: OpenAPI]**.
- `message.ack`: −1 ERROR, 0 PENDING, 1 SERVER, 2 DEVICE, 3 READ, 4 PLAYED **[док]**.
- `message.revoked`: `revokedMessageId`, `before`, `after`. `message.edited`: тело как у сообщения плюс идентификатор изменённого **[OpenAPI]**. Точные поля по GOWS сверяются на тестовом номере.
- Порядок доставки событий документация не обещает **[неясно]**.

### 3.5. Отправка

- `POST /api/sendText`: `session`, `chatId`, `text`, необязательные `id` (заранее сгенерированный), `reply_to`, `linkPreview`, `linkPreviewHighQuality`, `mentions` **[OpenAPI]**.
- `sendImage` (JPEG), `sendFile`, `sendVideo` (MP4, `convert`), `sendVoice` (OPUS в OGG, `convert: true` — перекодирование через ffmpeg). Файл — `{url}` или `{data, mimetype}` ([Send messages](https://waha.devlike.pro/docs/how-to/send-messages/)).
- `POST /api/sendSeen` (`chatId`, `messageIds[]`), `POST /api/startTyping`, `POST /api/stopTyping`, `POST /api/{session}/presence` (`offline` | `online` | `typing` | `recording` | `paused`) **[OpenAPI]**.
- Против блокировки — без изменений ([How to avoid blocking](https://waha.devlike.pro/docs/overview/how-to-avoid-blocking/)): только отвечать; порядок seen → typing → пауза по длине → stop typing → отправка; 30–60 с случайной задержки между первым и вторым сообщением; не больше 4 сообщений в час контакту, который ответил, затем час паузы; 5–10 отметок «спам» ведут к блокировке; при 463 и 475 сессию не перезапускать и QR заново не сканировать.

### 3.6. Хранение сессии

- По умолчанию — файлы в `/app/.sessions`; для переживания перезапуска нужен том ([Storages](https://waha.devlike.pro/docs/how-to/storages/)). Запуск без тома подтвердил: «Using local storage for session info» **[запуск]**.
- PostgreSQL: `WHATSAPP_SESSIONS_POSTGRESQL_URL`; WAHA создаёт базу на каждую сессию по образцу `waha_{session_namespace}_{session}`; пользователю нужны права create/drop database; «you may need to increase `max_connections=3000`» **[док]**.
- Медиа: `LOCAL` (по умолчанию, срок 180 с, `WHATSAPP_FILES_LIFETIME=0` — без срока), `POSTGRESQL`, `S3` **[док]**.

**[вывод]** Для одной сессии 3000 соединений не нужно: совет рассчитан на сотни сессий. Но сколько соединений держит WAHA на одну сессию — неизвестно, а пул нашего приложения и PostgreSQL на 4 ГБ рассчитаны на десятки соединений. Варианты для этапа 3:
1. **Том `/app/.sessions`** и копия тома в ежедневной резервной копии. Просто, не трогает PostgreSQL. Минус: копия файлов работающей сессии может оказаться несогласованной.
2. **PostgreSQL** с отдельной ролью `waha` с правом `CREATEDB` (без суперпользователя), с пределом соединений на роль (`ALTER ROLE … CONNECTION LIMIT`); число соединений замеряется на тестовом номере.

Рекомендация — вариант 2, как в спецификации, но с ограниченной ролью и замером. Вариант 1 — запасной, если WAHA упирается в предел соединений.

### 3.7. Безопасность

- С 2025.10 WAHA сам генерирует ключ и пароли, если они не заданы, и считает небезопасными `00..00`, `123`, `admin` **[док: changelog]**.
- Без ключа API отвечает 401; `/ping` открыт; Swagger и OpenAPI (`/-json`) закрыты базовой авторизацией `WHATSAPP_SWAGGER_*` **[запуск]**.
- `GET /api/server/environment` отдаёт переменные окружения, `GET /api/server/debug/heapsnapshot` — снимок памяти процесса (в нём есть секреты) **[запуск: OpenAPI]**. **[вывод]** Ключ backend должен быть ограничен сессией и нужными областями, если WAHA это позволяет; главный ключ на сервере не используется приложением.
- Медиа скачивается с `X-Api-Key`; ключ в адресе (`?x-api-key=`) документация не советует **[док]**.

## 4. WAHA: проверка запуском

Проверено 2026-10-08 на этом компьютере (Docker 28.5.1, macOS, arm64, 8 ядер, 7,65 ГиБ для Docker). Телефон не привязывался, QR не сканировался.

**Команды** (ключ и пароли — одноразовые случайные значения, после проверки удалены):

```sh
docker pull devlikeapro/waha:gows-arm-2026.9.2
docker run -d --name waha-probe -p 127.0.0.1:3999:3000 \
  -e WHATSAPP_DEFAULT_ENGINE=GOWS -e WAHA_API_KEY=<случайный> \
  -e WAHA_DASHBOARD_USERNAME=admin -e WAHA_DASHBOARD_PASSWORD=<случайный> \
  -e WHATSAPP_SWAGGER_USERNAME=admin -e WHATSAPP_SWAGGER_PASSWORD=<случайный> \
  -e WAHA_PRESENCE_AUTO_ONLINE=False -e WAHA_LOG_FORMAT=JSON -e TZ=Asia/Bishkek \
  devlikeapro/waha:gows-arm-2026.9.2

curl http://127.0.0.1:3999/ping
curl -H "X-Api-Key: $K" http://127.0.0.1:3999/api/server/version
curl -H "X-Api-Key: $K" http://127.0.0.1:3999/health
curl -u admin:<пароль> http://127.0.0.1:3999/-json          # OpenAPI

curl -X POST -H "X-Api-Key: $K" -H 'Content-Type: application/json' \
  http://127.0.0.1:3999/api/sessions -d '{"name":"default","start":true,"config":{
    "client":{"deviceName":"Probe","browserName":"Chrome"},
    "ignore":{"status":true,"groups":true,"channels":true,"broadcast":true},
    "webhooks":[{"url":"http://127.0.0.1:9/hook",
      "events":["message.any","message.ack","message.edited","message.revoked","session.status"],
      "hmac":{"key":"probe-secret"},
      "retries":{"policy":"exponential","delaySeconds":2,"attempts":3}}]}}'
curl -H "X-Api-Key: $K" http://127.0.0.1:3999/api/sessions/default
curl -H "X-Api-Key: $K" "http://127.0.0.1:3999/api/default/auth/qr?format=raw"
curl -H "X-Api-Key: $K" "http://127.0.0.1:3999/api/default/auth/qr?format=image"
curl -X POST -H "X-Api-Key: $K" http://127.0.0.1:3999/api/sessions/default/restart

curl -X DELETE -H "X-Api-Key: $K" http://127.0.0.1:3999/api/sessions/default
docker stop waha-probe && docker rm waha-probe
```

Адрес webhook заведомо недоступен: так видно поведение повторов без своего приёмника.

**Результаты:**

| Что | Результат |
|---|---|
| Запуск | API отвечает через ~3 с: `/ping` → `{"message":"pong"}`; версия `{"version":"2026.9.2","engine":"GOWS","tier":"CORE","platform":"linux/arm64"}` |
| Авторизация | `/api/sessions` без ключа — 401; OpenAPI доступен по `/-json` только с базовой авторизацией Swagger (`/api-json`, `/docs-json` — 404 или 401) |
| `/health` | `status: ok`; проверка места под медиа (`/tmp/whatsapp-files`) и сессии (`/app/.sessions`), порог 100 МБ |
| OpenAPI | 3.1.0, версия 2026.9.2: 163 пути, 192 операции, 213 схем. Группы: Pairing 7, Api Keys 6, Sessions 15, Chatting 26, Chats 16, Contacts 13, Groups 35, Presence 4, Observability 10, Media 2 и др. |
| Создание сессии | `POST /api/sessions` → `STARTING`, через ~1 с `SCAN_QR_CODE` |
| QR | `format=raw` → `{"value": "<строка 277 символов>"}`; `format=image` → PNG ~5 КБ; с `Accept: application/json` — JSON. Значение менялось каждые ~20 с |
| Без сканирования | Вторая попытка: `FAILED` через ~2,5 мин (60 + 5 × 20 с по документации). Первая попытка: `FAILED` уже через ~15 с после закрытия WebSocket со стороны WhatsApp (`failed to read frame header: EOF`, `Failed QR item event`); после `restart` всё прошло штатно. Причина первого сбоя не установлена **[неясно]** |
| QR в журнале | Печатается в журнал контейнера псевдографикой; WAHA сам подсказывает `WAHA_PRINT_QR=false` |
| Имя устройства по умолчанию | GOWS: `Ubuntu` / `Firefox` |
| Повторы webhook | `exponential`, 2 с, 3 попытки: повторы примерно через 3, 9 и 19 с, затем `POST request failed` — событие потеряно. Каждая смена статуса сессии отправлялась двумя запросами с разницей в миллисекунды **[неясно: два события или повтор]** |
| Память и CPU | ~385 МиБ сразу после старта; 248–265 МиБ в покое (сессия ждёт QR или в `FAILED`); CPU 0,03 %. Без данных аккаунта; с привязанным номером и историей больше — замер на тестовом номере |
| Очистка | Сессия удалена (`200`), контейнер остановлен и удалён |

## 5. Instagram: подтверждённые факты

### 5.1. Путь подключения

- Две конфигурации: Instagram API with Instagram Login (вход Instagram, токен Instagram User, `graph.instagram.com`, страница Facebook не нужна) и with Facebook Login (страница Facebook обязательна). Явной рекомендации одной из них на странице нет. Human Agent указан для обеих ([Overview](https://developers.facebook.com/docs/instagram-platform/overview)).
- Наш путь не меняется: Instagram Login.

### 5.2. Уровни доступа, App Review, верификация

- Overview: «Advanced Access is the access level required if your app serves Instagram professional accounts that you don't own or manage»; Advanced Access требует App Review и верификации бизнеса.
- Messaging API: «Standard Access if your app serves Instagram professional accounts you own or manage or have added to your app in the App Dashboard; Some features may not work properly until your app has been granted Advanced Access». Там же: роль в приложении и роль на профессиональном аккаунте для тестировщиков ([Messaging API](https://developers.facebook.com/docs/instagram-platform/instagram-api-with-instagram-login/messaging-api)).
- Webhooks, таблица требований (дословно), столбец Business Login for Instagram: «Access level — Advanced Access», «Business Verification — Required»; «Apps must be set to **Live** in the App Dashboard to receive webhook notifications» ([Webhooks](https://developers.facebook.com/docs/instagram-platform/webhooks)).
- **[неясно]** Страницы Meta расходятся: одна допускает Standard Access для своего аккаунта, другая требует Advanced Access и верификацию для webhook. Однодневная проверка из `05`, раздел 6, остаётся полезной (она показывает, что работает до одобрения). Но планировать нужно по строгому прочтению: верификация бизнеса и App Review по `instagram_business_manage_messages` (и Human Agent) — обязательный путь к клиентам.

### 5.3. Webhook

- Проверка адреса: GET с `hub.mode=subscribe`, `hub.challenge`, `hub.verify_token`; ответить значением `hub.challenge` **[док]**.
- Подпись: `X-Hub-Signature-256: sha256=<HMAC-SHA256 тела секретом приложения>` **[док]**. Каким секретом при Instagram Login — основным секретом приложения или секретом Instagram из настроек продукта — по-прежнему **[неясно]** (`05`, раздел 2.6).
- Подписка аккаунта: `POST /me/subscribed_apps` с `subscribed_fields` **[док]**.
- Поля. Страница webhook: `messages`, `message_echoes`, `message_reactions`, `messaging_handover`, `messaging_postbacks`, `messaging_referral`, `messaging_seen`. Страница Messaging API: `messages`, `messaging_optins`, `messaging_postbacks`, `messaging_reactions`, `messaging_referrals`, `messaging_seen`. С 10.09.2025 — `message_edit` ([changelog](https://developers.facebook.com/docs/messenger-platform/changelog)). Названия на двух страницах различаются **[неясно]** — сверять с панелью приложения.
- Пачки до 1000 обновлений; повтор сразу, затем всё реже в течение 36 часов; отвечать 200 на всё; дубли отсекать самим **[док]**.
- Доступен mTLS: проверка клиентского сертификата Meta, общее имя `client.webhooks.fbclientcerts.com` **[док]**. **[вывод]** Не обязателен; подпись достаточна.
- Формы событий ([Examples](https://developers.facebook.com/docs/instagram-platform/webhooks/examples)): конверт `{"object":"instagram","entry":[{"id","time","messaging":[…]}]}`; в `messaging[]` — `sender.id`, `recipient.id`, `timestamp` и одно из: `message` (`mid`, `text`, `attachments[]` с `type` и `payload.url`, `is_echo`, `is_deleted`), `message_edit` (`mid`, `text`, `num_edit`), `read` (`mid`), `reaction` (`mid`, `action`, `reaction`, `emoji`).

### 5.4. Отправка и окно

- `POST graph.instagram.com/v26.0/<IG_ID>/messages` (или `/me/messages`), тело `{"recipient":{"id":"<IGSID>"},"message":{…}}` **[док]**.
- «Your app has 24 hours to respond to any message sent from an Instagram user to your app user» **[док]**. Внутри окна допустимы рекламные сообщения ([Policy](https://developers.facebook.com/documentation/business-messaging/messenger-platform/policy)).
- Human Agent: метка позволяет человеку ответить до 7 дней после сообщения клиента; требует App Review и верификации бизнеса ([Human Agent](https://developers.facebook.com/docs/features-reference/human-agent)). Точный JSON метки для `graph.instagram.com` на прочитанных страницах не приведён **[неясно]**.
- Текст — UTF-8, не больше 1000 байт. Медиа: изображения png/jpeg до 8 МБ; аудио aac/m4a/wav/mp4 до 25 МБ; видео mp4/ogg/avi/mov/webm до 25 МБ; PDF до 25 МБ **[док]**.
- Групповых чатов нет; запросы, неактивные 30 дней, не возвращаются **[док]**.
- Sender actions `typing_on` и `mark_seen` — с 23.09.2025; реакции через Send API — с 02.12.2025; ответ на конкретное сообщение (`reply_to`) и PDF — с 19.12.2025; `share` заменён на `ig_post` — 27.04.2026 **[док: changelog]**.
- Автоматический собеседник должен сообщать, что он автомат («Automated chat experiences must disclose…») **[док: policy]**.

### 5.5. Токен

- Авторизация: `https://www.instagram.com/oauth/authorize` с `instagram_business_basic` и `instagram_business_manage_messages`. Обмен на долгоживущий токен: `GET graph.instagram.com/access_token?grant_type=ig_exchange_token`. Срок — 60 дней. Продление: `GET graph.instagram.com/refresh_access_token?grant_type=ig_refresh_token`, если токену не меньше 24 часов и он ещё действует; просроченный не продлевается ([Business Login](https://developers.facebook.com/docs/instagram-platform/instagram-api-with-instagram-login/business-login)).
- Переключатель «Разрешить доступ к сообщениям» в документации Instagram Login по-прежнему не упомянут **[неясно]**.

## 6. Открытые вопросы

WhatsApp — закрываются на тестовом номере в начале этапа 3:

1. Формы событий GOWS на живом номере: `message.any` с `source`, `message.edited`, `message.revoked`, `message.ack`, голосовое и фото, `@lid` вместо номера, поля `_data`.
2. Защищает ли повтор отправки с тем же заранее заданным `id` от второй копии у клиента.
3. Сколько соединений с PostgreSQL держит WAHA на одну сессию; хватает ли роли с `CREATEDB` и пределом соединений.
4. Память WAHA с привязанным номером и историей; ограничение глубины истории GOWS.
5. Приходят ли push-уведомления на телефон при `WAHA_PRESENCE_AUTO_ONLINE=False` и `presence: offline` после ответа.
6. Что показывают `/capping` и `/timelock` на новом номере.
7. Отчего первая попытка получить QR закончилась `FAILED` через 15 с; повторяется ли это с сервера в Германии.
8. Почему смена статуса пришла двумя запросами: два события с разными `id` или повтор.
9. Тег под архитектуру сервера (amd64 или arm64) — по `uname -m` на `amin-prod`.

Из спецификации остаются открытыми: письменное согласие турфирмы с риском (вопрос 5), темп ответов (вопрос 7), достаточность 4 ГБ (вопрос 8), прокси ближе к Кыргызстану (`04`, раздел 9).

Instagram:

1. Что на самом деле работает до App Review: доходят ли webhook и ответы для посторонних клиентов в Live со Standard Access (проверка `05`, раздел 6).
2. Каким секретом подписан webhook при Instagram Login.
3. Точные названия полей подписки и поле `message_edit`.
4. Приходит ли эхом ответ, набранный в приложении на телефоне; мешает ли Conversation Routing.
5. Точный JSON метки `HUMAN_AGENT` на `graph.instagram.com`.
6. Проходит ли верификацию бизнеса кыргызское ОсОО или ИП, сколько это занимает.
7. Голосовые: тип вложения, формат, срок жизни ссылки.

## 7. Что нужно от владельца

| Что | Когда | Зачем |
|---|---|---|
| **Отдельный тестовый номер WhatsApp**: SIM-карта, телефон, который постоянно в сети, с тем же приложением, что на рабочем номере (WhatsApp или WhatsApp Business) **[вывод]**, и сотрудник рядом с ним, который сканирует QR | Первым, до начала этапа 3 | Проверка движка, форм событий и темпа; вся разработка WhatsApp идёт на нём. Рабочий номер в этапе 3 не подключается |
| Какое приложение на рабочем номере — WhatsApp или WhatsApp Business | Сейчас, одной строкой | Тестовый номер должен быть таким же |
| **Начать верификацию бизнеса в Meta**: бизнес-портфолио, документы компании (свидетельство, выписка или счёт с адресом и телефоном), сайт или страница с тем же юридическим названием | Сейчас | По документации Meta без неё webhook Instagram для клиентов не работают; срок у Meta не опубликован |
| Аккаунт Facebook владельца с регистрацией разработчика Meta, либо роль администратора приложения для разработчика | До части Instagram | Создание приложения Meta |
| Instagram-аккаунт компании в профессиональном режиме и **второй Instagram-аккаунт для тестов** (личный, без роли в бизнесе) | До части Instagram | Канал работает с тестировщиками до одобрения; второй аккаунт пишет в Direct как клиент |
| Свой домен с доступом к DNS | До подачи App Review | Политика конфиденциальности, страница удаления данных, страница о компании; адрес webhook. `sslip.io` технически работает, но для проверки Meta нужен домен компании |
| Тексты политики конфиденциальности и страницы о компании | До подачи App Review | Требование Meta к приложению в режиме Live |
| Хранилище файлов S3 (аккаунт у провайдера, бакет, ключи в `.env` на сервере) | До части с вложениями | Вложения WhatsApp живут в WAHA минуты, ссылки Instagram — недолго |
| Письменное согласие с риском по WhatsApp и список номеров-исключений | До этапа 6 (подключение рабочего номера) | Спецификация, вопрос 5 |
