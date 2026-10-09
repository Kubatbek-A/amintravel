# 02 — Исследование SAMO Online API и XML Gate

Статус: по официальной документации; API Kompas проверен с сервера 2026-10-08 (справочник `06-samo-api-reference.md`, раздел 8), Crystal Bay — ещё нет.

Источники (прочитаны 2026-10-05):

- https://dokuwiki.samo.ru/doku.php?id=onlinest:api и подстраницы `searchtour:prices`, `searchtour:all`, `errors`, `auth:login`, `claim:documentlist`, `hotels:details`, `payvariant:listforbron`, `tickets:bron`
- https://dokuwiki.samo.ru/doku.php?id=samotour:xml_gate

Не прочитаны подстраницы остальных методов (`Hotels_RESULT`, `HotelStopsale_*`, `Currency_RATES`, `SearchTour_TOWNFROMS` и др.) — их параметры известны только по названию.

## 1. Формат запросов

```
{BASE_URL}/export/default.php?samo_action=api&version=1.0&oauth_token={TOKEN}&type=xml|json&action={ACTION}&...
```

- GET или POST.
- Ответ в XML или JSON (`type`).
- Ошибка: поля `error` (код), `action`, `message`.
- Пагинация описана только для цен: `PRICEPAGE`.
- Rate limits, таймауты и кодировка в документации не описаны (в примерах — UTF-8).

## 2. Аутентификация

- Статический `oauth_token`, создаётся туроператором в САМО-Тур.
- При создании токена оператор может привязать его к IP-адресу и/или домену сайта и задаёт область действия. Соответствующие ошибки: `blacklisted address`, `blacklisted source`, `unknown source`, `forbidden gateway address`, `insufficient scope`.
- `apiKey expired` относится к токенам физических лиц. `Auth_Login` / `Auth_RefreshToken` (с версии 2025.02) требуют B2C-токен партнёра; access-токен живёт 600 с, refresh — около 31 дня (значения из примера). В нашей модели не используется.
- Токен XML Gate — отдельный.

Следствие: запросы к поставщикам должны идти только с backend со статическим исходящим IP.

**Проверено вживую 2026-10-05.** Все три токена (API Kompas, API Crystal Bay, XML Gate Kompas) привязаны к IP: запрос с адреса, которого нет в списке токена, получает `apiKey provided, but invalid, blacklisted address {IP}`. API отвечает HTTP 403 с JSON-телом; XML Gate — HTTP 200 с `<Error>` внутри `<Response>`, то есть ошибку XML Gate нельзя определять по HTTP-коду. Отказ приходит быстро (0,07–0,3 с). Остальные методы не проверены до добавления нашего IP поставщиками.

**2026-10-08.** Kompas добавил IP сервера (23.88.122.57) к API-токену: справочники поиска, `SearchTour_PRICES`, `SearchTour_ALL`, `SearchTour_CURRENCIES`, `SearchTour_CHECKIN`, `SearchTour_NIGHTS` и `Hotels_STATES` с сервера отвечают (HTTP 200, JSON; ответы, замеры и что из них следует — `06-samo-api-reference.md`, раздел 8). С других адресов по-прежнему `blacklisted address`. XML Gate Kompas и токен Crystal Bay с сервера не проверялись.

## 3. Поиск туров

Цепочка зависимых справочников-фильтров: `SearchTour_TOWNFROMS` → `SearchTour_STATES` → `SearchTour_ALL` (допустимые даты, ночи, состав туристов, валюты, типы отелей, питание) → `TOWNS`, `HOTELS`, `STARS`, `MEALS`, `CHECKIN`, `NIGHTS`, `CURRENCIES`, `TOURS`, `PROGRAMS`.

`SearchTour_PRICES`:

- обязательные: `STATEINC`, `TOWNFROMINC`, `CHECKIN_BEG`/`CHECKIN_END` или `CHECKIN_LIST`, `NIGHTS_FROM`/`NIGHTS_TILL` или `NIGHTS_LIST`, `ADULT`, `CHILD`, `AGES` (если есть дети), `CURRENCY`, `PRICEPAGE`;
- фильтры: `TOWNS`, `STARS`, `HOTELS`, `MEALS`, `ROOMS`, `COSTMIN`/`COSTMAX`, `FILTER` (исключить stop-sale), `FREIGHT` (показывать туры без мест на рейсе), `MOMENT_CONFIRM`, `SORT`, `PARTITION_PRICE` (группировка);
- в ответе: `id` предложения, даты, ночи, отель / город / звёзды / номер / размещение / питание с ключами, `price` и `currency`, `convertedPrice`, `hotelAvailability` (Y — есть, N — нет, F — мало, R — под запрос), места на рейсах туда и обратно в `freights`, `bron` (0/1 — можно ли бронировать), `momentConfirm`, `packetType`;
- ошибки 101 / 102 / 105 — слишком широкий диапазон дат или ночей; 2 — цен не найдено;
- двухэтапный поиск `DYN_SEPARATE=1` (с 2024.02) для предложений внешних поставщиков: сначала локальные туры и `searchKey`, затем опрос готовности.

`SearchTour_PRICES_COMPACT` появился в версии 2026.02.

Аналогичные семейства: `SearchHotel_*`, `SearchExcursion_*`, `SearchWohotel_*`, `SearchCrosstour_*`.

## 4. Контент и вспомогательные данные

- `Hotels_RESULT`, `Hotels_DETAILS` (описание, адрес, координаты, атрибуты по группам, номера, фото), `Hotels_PHOTOS`.
- `HotelStopsale_*` — остановки продаж.
- `FreightMonitor_*` — рейсы и места.
- `Currency_CURRENCIES`, `Currency_RATES`, `Currency_TodayRates`.
- `Claim_DocumentList/Get/Download` (с 2025.09) — документы по номеру заявки; идентификатор документа живёт 120 с.

## 5. Жизненный цикл брони — что есть и чего нет

| Этап | В документации | Комментарий |
|---|---|---|
| Search | Есть | `SearchTour_PRICES` |
| Select | Есть косвенно | `id` предложения из выдачи |
| Price check | **Отдельного метода нет** | повторный `SearchTour_PRICES` с теми же параметрами |
| Create booking (пакетный тур) | **Нет** | есть только `Tickets_BRON` (туры «только авиабилеты»), `Services_Bron`, `Insures_Bron` |
| Confirm | **Нет** | |
| Status | **Нет** | нет метода списка или статуса заявок |
| Cancel | **Нет** | |
| Refund | **Нет** | |
| Documents | Есть | `Claim_Document*`, с 2025.09 |
| Payments | Есть, но не для нас | интеграции оператора с конкретными банками |

Вывод: по опубликованной документации полностью автоматизировать бронирование пакетного тура через этот API нельзя. Есть ли такая возможность у конкретного оператора вне документации — вопрос к поставщикам.

## 6. XML Gate

```
{BASE_URL}/export/default.php?samo_action=reference&oauth_token={XMLGATE_TOKEN}&type={TYPE}&...
```

- Назначение — выгрузка справочников и пакетных цен во внешние системы.
- Справочники: `state`, `region`, `town`, `star`, `hotel`, `hotelattributes`, `room`, `htplace`, `meal`, `class`, `port`, `freight`, `servtype`, `service`, `insure`, `visapr`, `currency`, `tour`, `spog`, `frblock`, `stopsale`, `freighttime`, `partner`.
- Инкрементальная синхронизация: `laststamp` (свой на каждый тип) и `delstamp` (общий для удалений), стартовое значение через `type=currentstamp`; до 1000 записей за запрос (500 изменённых + 500 удалённых); удалённые помечены `status="D"`.
- Цены: `type=townstate` → `type=spolist` → `type=price` c `data=0` (даты и ночи), `data=1` (цены пакетов), `data=2` (состав пакета).
- Рекомендованная документацией частота: справочники — раз в сутки; `spog`, `stopsale` — раз в час; `frblock` (места на рейсах) — раз в 10 минут.
- Цены верны только на момент запроса.

Токен XML Gate выдан только Kompas. В v1 XML Gate не используется: каталог синхронизируется методами основного API, одинаково для обоих поставщиков.

## 7. Capability-таблица

Документация общая; фактический набор методов зависит от версии инсталляции оператора и области действия токена. Kompas — по проверке 2026-10-08 (вызывались только читающие методы); Crystal Bay — после того как она добавит IP сервера.

| Capability | Документация SAMO | Kompas | Crystal Bay |
|---|---|---|---|
| Destinations / Countries | `SearchTour_STATES` | работает: 44 страны, из Бишкека — 14 | не проверено |
| Departure cities | `SearchTour_TOWNFROMS` | работает: 40 городов, есть Бишкек и Ош | не проверено |
| Resorts | `SearchTour_TOWNS` | работает | не проверено |
| Hotels | `SearchTour_HOTELS`, `Hotels_*` | `SearchTour_HOTELS` работает (до 1 418 отелей на страну); `Hotels_*`: в `Hotels_STATES` 5 стран, не наших — описаний нет | не проверено |
| Room types | в выдаче цен, `Hotels_DETAILS` | в выдаче цен (`room`, `roomKey`) | не проверено |
| Tours | `SearchTour_TOURS` | есть в `SearchTour_ALL` (не используется) | не проверено |
| Prices / Search | `SearchTour_PRICES` | работает: 100 цен на страницу, `pager`, 1,4–5,7 с | не проверено |
| Availability | поля выдачи, `HotelStopsale_*`, `FreightMonitor_*` | поля выдачи (`hotelAvailability`, `freights`, `stopSale`); `HotelStopsale_*`, `FreightMonitor_*` не вызывались | не проверено |
| Price check | нет отдельного метода | суженный `SearchTour_PRICES`: предложение находится по ключам (id меняется) | — |
| Booking | нет для пакетных туров | — | — |
| Cancellation | нет | — | — |
| Booking status | нет | — | — |
| Documents | `Claim_Document*` (2025.09+) | не проверено (методы заявок не вызываются) | не проверено |
| Payments | банковские интеграции оператора | не применимо | не применимо |
| XML Gate | есть | токен выдан, не проверялся (в v1 не используется) | токен не выдан |

## 8. Вопросы поставщикам

1. Есть ли ограничения на частоту запросов и количество параллельных запросов?
2. Привязан ли токен к IP-адресу или домену? Как добавить IP нашего сервера?
3. Какая версия САМО-Тур / онлайн-бронирования установлена?
4. Доступно ли бронирование пакетного тура через API (создание заявки, статус, аннуляция)? Если да — где документация.
5. Что означает «тестовый доступ»: отдельный стенд или тестовые заявки на боевом с аннуляцией? Какие правила?
6. Откуда брать условия аннуляции и штрафы по туру?
7. Разрешено ли кешировать цены и на какой срок?
8. Crystal Bay: можно ли получить токен XML Gate?
9. Разрешено ли использовать описания и фотографии отелей на нашем сайте?

## 9. Что кешировать (предварительно, до замеров)

| Класс | Данные | Источник истины | Подход |
|---|---|---|---|
| Статические | страны, города, курорты, отели, описания, фото, питание, типы номеров | поставщик (XML Gate или `Hotels_*`) | синхронизация раз в сутки, хранение у нас |
| Полустатические | допустимые даты и ночи, списки туров, курсы валют | поставщик | короткий кеш (часы) |
| Динамические | цена, наличие номеров и мест, stop-sale | поставщик, real-time | не источник истины у нас; выдачу поиска можно держать минуты, перед заявкой — обязательная перепроверка |

Конкретные TTL фиксируются после замеров времени ответа и ответов поставщиков на вопрос 7.
