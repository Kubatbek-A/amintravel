# 06 — Справочник SAMO Online API для адаптера

Статус: по официальной документации; живой API Kompas проверен 2026-10-08 (раздел 8), Crystal Bay — нет (у её токена ещё нет IP сервера). Дополняет `02-samo-research.md`, не заменяет его.

Источники (прочитаны 2026-10-07, исходник страниц через `&do=export_raw`):

- https://dokuwiki.samo.ru/doku.php?id=onlinest:api и подстраницы `onlinest:api:processing`, `onlinest:api:errors`, `onlinest:token`, `onlinest:api:searchtour:*`, `onlinest:api:hotels:*`, `onlinest:api:currency:*`;
- страницы «Что нового» `onlinest:new:versija_YYYYMM` (все версии с 2012.05 по 2026.05) — в них есть изменения API, которых нет на страницах методов.

Полная локальная копия документации (239 страниц, 2026-11-17), сводки всех разделов и указатель методов — в `samo-wiki/` (начинать с `samo-wiki/README.md`).

Примеры из документации сохранены без изменений в `samples/samo-docs/` (список — в `samples/samo-docs/README.md`).

Почти все примеры в документации — XML. JSON показан только для `SearchTour_TOWNFROMS` на главной странице, для ошибок, для `SearchTour_PRICES_COMPACT` и во фрагментах release notes. Поэтому форма JSON для большинства методов — **вывод**, а не факт. Такие места помечены «⚠».

`https://kb.samo.ru/wiki/...` (на него ссылается release note 2026.05) требует авторизации — не читался.

## 1. Общее

### Запрос

```
{BASE_URL}/export/default.php?samo_action=api&version=1.0&oauth_token={TOKEN}&type=json&action={ACTION}&ПАРАМЕТР=значение...
```

- `{BASE_URL}` — `http://{HTTP_HOST}{WWWROOT}`, например `http://touroperator.ru/samo`.
- Обязательные: `oauth_token`, `type` (`xml` или `json`), `action`. Плюс `samo_action=api`, `version=1.0`.
- Необязательные: `callback`, `error` — имена JS-функций для JSONP. Нам не нужны.
- Метод: **GET или POST**.
- Параметры метода на страницах показаны как XML-блок `<data>…</data>`. Как его передавать, не сказано. По другим местам документации:
  - GET: параметры в строке запроса (`…&DYN_SEPARATE=1&EXTERNAL_SEARCH_ID=…` — раздел двухступенчатого поиска);
  - POST: JSON-тело с `Content-Type: application/json` (`{"STATEFROM":2,"STATEINC":10953,"TOWNFROMINC":2}` — release note 2025.09).
- Списки значений — через запятую: `TOURS=2,4,6`, `STARS=4,484`.
- Даты — `YYYYMMDD` в запросе и в ответе (`CHECKIN_BEG=20140214`, `<checkIn>20140215</checkIn>`).
- В `EXTERNAL_SEARCH_ID` символ `#` нужно передавать как `%23` (прямо сказано в документации). Значит, URL-кодирование значений — на нашей стороне.
- Кодировка ответа — UTF-8 (`onlinest:api:processing`).

### Ответ

JSON: объект с одним ключом — именем метода.

| Метод | Форма значения | Источник |
|---|---|---|
| справочники (`SearchTour_TOWNFROMS`) | массив объектов, все значения — строки: `{"SearchTour_TOWNFROMS":[{"id":"2",…,"selected":"1"}]}` | `onlinest:api` |
| `SearchTour_PRICES_COMPACT` | объект `{"prices":[…],"searchKey":…,"part":…,"pager":{…},"freights":{…},"surcharge":…,"extendedInfo":{…}}` | `onlinest:api:searchtour:prices_compact` |
| `SearchTour_PRICES` | ⚠ по фрагменту 2025.11 — объект с ключами `prices`, `part`, `surcharge`, `freights` (и `searchKey`) | `onlinest:new:versija_202511` |

XML: корень `<ИмяМетода>`; списки — `<items><item>…</item></items>`. ⚠ В JSON-примере на главной странице обёртки `items` нет — массив сразу под именем метода. Как это выглядит у остальных методов в JSON, не показано.

### Логические значения

- XML: `1` / `0` или `1` / пусто (`<selected></selected>`, `<momentConfirm></momentConfirm>`).
- JSON старого формата: строки `"1"` / `""` (скрытый блок «Было» в 2025.09; пример `selected: "1"` / `""` на главной).
- 2025.11: объявлен переход на `true/false` в `Search*_PRICES` (`momentConfirm`, `stats`, `stopSale`, `stopSpog`, `bron`, `part`, `surcharge`, `freights.*`) и `Search*_ALL` (`FREIGHT`, `FILTER`, `MOMENT_CONFIRM`, `CHILD_IN_BED`, `COMFORTABLE_SEATS`). **По умолчанию не включён**, «будет снова применено в одном из ближайших релизов».
- `SearchTour_PRICES_COMPACT` (с 2026.02): строгие типы — bool как `true/false`, стоимость как float, идентификаторы как int.

Вывод для адаптера: парсер должен принимать `true/false`, `1/0`, `"1"/"0"/""`.

### Ошибки

Форма ошибки в JSON — три разных варианта в документации:

| Вариант | Пример | Источник |
|---|---|---|
| объект под именем метода с кодом | `{"Person_Create":{"error":1000204,"action":"Person_Create","message":"ADDRESS:The field is required"}}` | `onlinest:api` |
| то же без `action` | `{"SearchTour_TOURS":{"error":5000033,"message":"Search is unavailable for this route"}}` | `onlinest:new:versija_202509` |
| строка без кода | `{error: 'текст сообщения об ошибке'}` | `onlinest:api:processing` (схема) |

XML: `<error><error>1000204</error><action>Person_Create</action><message>…</message></error>` — корень `<error>`, не имя метода.

HTTP-коды ошибок в документации не описаны. Живая проверка 2026-10-05 (`02-samo-research.md`): ошибка авторизации — HTTP 403 с JSON-телом.

**Ошибки авторизации** (`onlinest:api:errors`) — текстовые, без числовых кодов:

| Текст | Значение | Наш класс |
|---|---|---|
| `apiKey not provided` | нет `oauth_token` | `auth` |
| `apiKey provided, but invalid` | такого токена нет, либо у партнёра/пользователя нет доступа в Интернет | `auth` |
| `apiKey provided, but invalid, blacklisted source` | сайт запроса не указан в токене | `auth` |
| `apiKey provided, but invalid, blacklisted address` | IP не указан в токене. С 2023.09 IP дописывается в текст: `… blacklisted address (88.33.77.99)` | `auth` |
| `apiKey provided, but invalid, unknown source` | токен для сайта, но сайт не определить | `auth` |
| `apiKey provided, but invalid, contact touroperator` | в токене не заполнено поле «Сайт» | `auth` |
| `apiKey provided, but insufficient scope` | у токена не то «Действие»; нужно «API системы онлайн бронирования» | `auth` |
| `apiKey provided, but invalid, forbidden gateway address` | не совпадают «Разрешённые сайты» партнёра | `auth` |
| `apiKey expired` | истёк токен физлица (Auth_Login) | `auth` |

Совпадение — по подстроке `apiKey`. Точная JSON-форма этих ответов не документирована (⚠). После создания токена оператор должен обновить кеш ключей API в САМО-Туре — иначе новый токен может не работать.

**Ошибки поиска цен** (`onlinest:api:searchtour:prices`, раздел «Ошибки»; уточнялись в 2022.09):

| Код | Текст | Наш класс |
|---|---|---|
| 2 | цен не найдено (первый этап отобрал цены, второй — по местам, stop-sale и прочему — ни одной) | `no_results` |
| 3 | дополнительных данных не найдено | `no_results` |
| 101 | уменьшите интервал дат | `narrow_range` |
| 102 | уменьшите интервал ночей | `narrow_range` |
| 105 | уменьшите интервал дат или количество ночей | `narrow_range` |
| 2101 | нет туров, удовлетворяющих условиям фильтрации | `no_results` |
| 2102 | тур не найден | `no_results` |
| 2103 | недопустимое значение фильтра «акция» | `bad_request` |
| 2104 | недопустимое значение фильтра «группа программ» | `bad_request` |
| 2105 | нет программ, удовлетворяющих условиям фильтрации | `no_results` |
| 2106 | недопустимое значение фильтра «валюта» | `bad_request` |
| 2107 | недопустимое значение фильтра «питание» | `bad_request` |
| 2108 | недопустимое значение фильтра «номер» | `bad_request` |
| 2109 | недопустимое значение фильтра «категория» | `bad_request` |
| 2110 | нет отелей, удовлетворяющих условиям фильтрации | `no_results` |
| 2111 | недопустимое значение фильтра «начало тура от» | `bad_request` |
| 2112 | недопустимое значение фильтра «начало тура до» | `bad_request` |
| 2113 | недопустимое значение фильтров «начало тура» | `bad_request` |
| 2114 | недопустимое значение фильтров «продолжительность» | `bad_request` |

Колонка «Наш класс» — предложение, не документация. В спеке 2 и 2101 → `no_results`, 101/102/105 → `narrow_range`; остальные коды спекой не покрыты.

Прочие коды, встреченные в документации: `1000204` (обязательное поле, Person_Create), `5000033` (поиск по направлению недоступен, Search*_TOURS, с 2025.09). Другие коды формата 1000xxx / 5000xxx не перечислены нигде. Встречен на живом API (раздел 16): `5000051` — `Booking_GetFreights`, «GDS flights search in progress» (код считает его `no_results`: ещё нет, спросить снова).

С 2026.02 сообщения при неверных параметрах поиска стали «человекопонятными», пример: «Значение параметра "Список ночей" не входит в список допустимых.» Код при этом не указан (⚠).

Не документировано: где лежит код ошибки поиска цен (в поле `error`?), максимальный диапазон дат и ночей (ограничения настраиваются оператором и сообщаются только ошибками 101/102/105), rate limits, таймауты.

### Постраничность

- Только `PRICEPAGE` в `Search*_PRICES` (и с 2025.11 в `Services_PRICES`). Пусто = 1.
- Размер страницы задаёт оператор в «Профиле ИНТЕРНЕТ» (сказано в release note 2025.09 про `Services_PRICES`: «та же настройка, что для поиска туров»). Значение по умолчанию неизвестно.
- Признак следующей страницы для `SearchTour_PRICES` **не описан**. В XML-примере ничего нет. В JSON `SearchTour_PRICES_COMPACT` есть `"pager": {"current": 1, "total": 1}` и `"part": ""`; в списке bool-полей 2025.11 есть `"part": true` для `SearchTour_PRICES`. Смысл `part` не описан (⚠).
- Справочники и `Hotels_*` постраничности не имеют.

## 2. Справочники поиска тура

Цепочка: `TOWNFROMS` → `STATES(TOWNFROMINC)` → остальные с `TOWNFROMINC` + `STATEINC`. Почти у всех методов одинаковый набор необязательных фильтров:

| Параметр | Значение | С версии |
|---|---|---|
| `FREIGHTTYPE` | тип транспорта (`SearchTour_FREIGHTTYPE`: 0 любой, 1 чартер, 2 регулярный) | 2021.05 |
| `TOURTYPE` | тип тура (`SearchTour_TOUR_TYPES`) | — |
| `TOURGROUP` | группа туров (`SearchTour_TOUR_GROUPS`) | 2020.11 |
| `TOURS` | туры через запятую (`SearchTour_TOURS`) | — |
| `PROGRAMGROUPINC` | группа типов программ | — |
| `PROGRAMINC` | тип программы | — |
| `PRODUCTTYPE` | тип продукта (`SearchTour_PRODUCT_TYPES`: 0 все, 1 статика, 2 динамика) | 2024.08 |

Ниже «общие фильтры» = эта таблица (у каждого метода отмечено, какие из них есть на странице).

Все ответы ниже — по XML-примерам. Тип «строка/число» — как выглядит значение в XML; в JSON старого формата всё, вероятно, строки (⚠).

### SearchTour_TOWNFROMS — города вылета

Страница: `onlinest:api:searchtour:townfroms`. Параметров нет.

| Поле | Тип | Значение |
|---|---|---|
| `id` | число | id города вылета → `TOWNFROMINC` |
| `name` | строка | название |
| `stateFromKey` | число | id страны отправления |
| `stateFromName` | строка | страна отправления |

⚠ Противоречие: пример на главной странице (`onlinest:api`) показывает другие поля — `id`, `name`, `nameAlt`, `stateKey`, `selected`.

Родственный метод `SearchTour_TOWNFROMSBYHOTEL` (с 2025.09): `HOTEL` (обязателен) → города вылета, откуда продаются туры в этот отель.

### SearchTour_STATES — страны

Страница: `onlinest:api:searchtour:states`.

| Параметр | Обязателен | Значение |
|---|---|---|
| `TOWNFROMINC` | да | id города вылета |

| Поле | Тип | Значение | С версии |
|---|---|---|---|
| `id` | число | id страны → `STATEINC` | |
| `name` | строка | название | |
| `stateISO` | число-строка | цифровой код ISO 3166 (`764`) | |
| `stateISO3` | строка | трёхбуквенный ISO (`THA`) | 2024.08 |
| `restrict` | 0/1/2 или пусто | ограничение въезда: 0 нет, 1 границы закрыты, 2 ожидается открытие | 2021.03 |

### SearchTour_ALL — всё для формы поиска одним запросом

Страница: `onlinest:api:searchtour:all`.

| Параметр | Обязателен | Значение |
|---|---|---|
| `TOWNFROMINC` | да | |
| `STATEINC` | да | |
| общие фильтры | нет | все из таблицы выше |

| Поле | Тип | Значение |
|---|---|---|
| `TOURS`, `TOUR_TYPES`, `TOUR_GROUPS`, `PROGRAMS`, `PROGRAM_GROUPS`, `TOWNS`, `STARS`, `HOTEL_TYPES`, `HOTELS`, `MEALS` | списки | в примере пустые — структура элементов не показана (⚠) |
| `CHECKIN_BEG` | объект | `validDates` (пусто, формат неизвестен ⚠), `startDate` YYYYMMDD, `value` YYYYMMDD — дата по умолчанию |
| `CHECKIN_END` | объект | то же |
| `NIGHTS_FROM`, `NIGHTS_TILL` | число | ночи по умолчанию (7 и 15 в примере) |
| `ADULT`, `CHILD` | число | состав по умолчанию |
| `ADULT_MIN`, `ADULT_MAX`, `CHILD_MIN`, `CHILD_MAX` | число | допустимые пределы, с 2026.02 |
| `CURRENCIES/CURRENCY` | список | `id`, `name`, `nameAlt`, `alias` (ISO), `rates`, `selected` |
| `HOTEL_ATTRIBUTES/HOTEL_ATTRIBUTE` | список | `id`, `name`, `nameAlt`, `icon` (URL), `note`, `count` |
| `FREIGHT`, `FILTER` | 0/1 | значения флагов по умолчанию; в JSON с 2025.11 — bool |
| `NOTE` | строка | заметка оператора по направлению, с 2019.08 |

Максимальный диапазон дат и ночей метод **не** возвращает.

### SearchTour_CHECKIN — доступные даты вылета

Страница: `onlinest:api:searchtour:checkin`.

| Параметр | Обязателен | Значение |
|---|---|---|
| `TOWNFROMINC`, `STATEINC` | да | |
| общие фильтры | нет | все |
| `TOWNS`, `HOTELTYPES`, `HOTELS` | нет | через запятую |
| `ADULT`, `CHILD` | нет | |

| Поле | Тип | Значение |
|---|---|---|
| `start` | YYYYMMDD | дата начала отсчёта |
| `valid` | строка цифр | один символ на день начиная с `start` |
| `place_date` | YYYYMMDD | первая дата с местами на рейсах, с 2026.02 |
| `items/item` | список | `checkin` YYYYMMDD, `selected` 0/1 |

Статусы в `valid`: 0 — нет предложений; 1 — есть, места на прямой рейс неизвестны; 2 — есть места на прямой чартер; 3 — мало мест на чартер (но хватает); 5 — места на регулярных рейсах (GDS); 7 — мест нет, разрешён овербукинг. ⚠ В примере встречается `4` — в расшифровке его нет.

В 2026.02 из ответа удалено поле `value`. Пример в документации усечён (`...`).

### SearchTour_NIGHTS — допустимые ночи

Страница: `onlinest:api:searchtour:nights`.

| Параметр | Обязателен | Значение |
|---|---|---|
| `STATEINC`, `TOWNFROMINC` | да | |
| `FREIGHTTYPE`, `TOURTYPE`, `TOURGROUP`, `TOURS`, `PRODUCTTYPE` | нет | |
| `CHECKIN_BEG` + `CHECKIN_END` **или** `CHECKIN_LIST` | нет | YYYYMMDD; `CHECKIN_LIST` с 2025.02 |
| `ADULT`, `CHILD` | нет | с 2016.08 |

| Поле | Тип | Значение |
|---|---|---|
| `nights/night` | список чисел | возможные длительности |
| `places/place` | список чисел | длительности, для которых есть нужное число мест в транспорте; с 2016.08 |
| `default/from`, `default/till` | число | ночи по умолчанию |

### SearchTour_TOWNS — курорты

Страница: `onlinest:api:searchtour:towns`. Параметры: `STATEINC`, `TOWNFROMINC` обязательны; общие фильтры — все.

| Поле | Тип | Значение |
|---|---|---|
| `id` | число | id города → `TOWNS` |
| `name` / `nameAlt` | строка | латиницей / по-русски |
| `region` / `regionAlt` | строка | регион (у Kompas — по-русски / латиницей, у ОАЭ — латиницей в обоих); с этапа 10, часть 3 — направление поиска AI, `supplier_resorts.region_*` |
| `regionKey` | число | id региона |
| `districts/items/item` | список | `districtKey`, `districtName`, `districtSelected`; часто пусто |

### SearchTour_MEALS — группы питания

Страница: `onlinest:api:searchtour:meals`.

| Параметр | Обязателен | Значение |
|---|---|---|
| `STATEINC`, `TOWNFROMINC` | да | |
| `Hotel` | нет | id отеля, с 2025.09. ⚠ Так и написано — смешанный регистр |

| Поле | Тип | Значение |
|---|---|---|
| `id` | число | id **группы** питания → `MEALS` в цене |
| `name` / `nameAlt` | строка | `AI`, `BB`… |
| `selected` | пусто/1 | |

В цене `mealKey` — id питания, а не группы; группа — `mealGroupKey` (с 2016.03; в текущем примере цены его нет ⚠).

### SearchTour_HOTELS — отели направления

Страница: `onlinest:api:searchtour:hotels`. Параметры: `STATEINC`, `TOWNFROMINC` обязательны; общие фильтры — все. Постраничности нет — ответ может быть большим.

| Поле | Тип | Значение | С версии |
|---|---|---|---|
| `id` | число | id отеля → `HOTELS`, = `hotelKey` в цене | |
| `name` / `nameAlt` | строка | латиницей / по-русски | |
| `townKey` | число | id курорта | |
| `star` / `starAlt` | строка | категория (`*****`, `HV-1`) | |
| `starKey` | число | id категории | |
| `starGroupList` | строка | id групп категорий (`SearchTour_STARS`) | |
| `typeList` | строка через запятую | id типов отеля (`SearchTour_HOTEL_TYPES`) | |
| `selected` | пусто/1 | | |
| `www` | URL | ссылка на описание | 2023.07 |
| `latitude`, `longitude` | число или пусто | координаты | |
| `registry_code` | строка | код в реестре отелей; есть не у всех | 2025.09 |
| `registry_url` | URL | страница в реестре | 2025.11 |
| `registry_date` | YYYYMMDD | срок записи в реестре; в описании тегов не упомянут | — |

⚠ XML-пример невалиден (`<registry_date>…</registry_url>`); поля `registry_*` есть не у всех элементов — в JSON, вероятно, ключ просто отсутствует.

### SearchTour_STARS — группы категорий

Страница: `onlinest:api:searchtour:stars`. Параметры: `STATEINC`, `TOWNFROMINC` обязательны; `PRODUCTTYPE` (2024.08).

Поля: `id` (id **группы** → `STARS` в цене), `name`, `nameAlt`, `selected`.

### SearchTour_CURRENCIES — валюты и курсы

Страница: `onlinest:api:searchtour:currencies`. Параметры: `STATEINC`, `TOWNFROMINC` обязательны; `FREIGHTTYPE`, `TOURTYPE`, `TOURGROUP`, `TOURS`.

| Поле | Тип | Значение |
|---|---|---|
| `id` | число | id валюты → `CURRENCY` в цене |
| `name` / `nameAlt` | строка | `euro` / `евро` |
| `rates/rate` | список | `id`, `nominal`, `value` (дробное), `currencyISO`, `alias` — курс этой валюты к каждой другой |
| `selected` | 0/1 | валюта по умолчанию |
| `currencyISO`, `alias` | строка | ISO-код |

### Прочие справочники поиска (коротко)

| Метод | Параметры (обяз.) | Поля | Страница |
|---|---|---|---|
| `SearchTour_TOURS` | `TOWNFROMINC`, `STATEINC` | `id`, `name`, `type`, `typeKey`, `partner`, `partnerKey`, `withRegularFreight` (2019.08), `gdsTransport`, `gdsHotel`, `url` (2020.02), `groups/group` (2020.11) | `onlinest:api:searchtour:tours` |
| `SearchTour_PROGRAMS` | `TOWNFROMINC`, `STATEINC` | `id`, `name`, `promo` 0/1 | `onlinest:api:searchtour:programs` |
| `SearchTour_HOTEL_TYPES` | `STATEINC`, `TOWNFROMINC` | `id`, `name`, `icon`, `selected` | `onlinest:api:searchtour:hotel_types` |
| `SearchTour_ADULT` | `STATEINC`, `TOWNFROMINC` | одно число: `<SearchTour_ADULT>2</SearchTour_ADULT>` | `onlinest:api:searchtour:adult` |
| `SearchTour_CHILD` | `STATEINC`, `TOWNFROMINC` | одно число | `onlinest:api:searchtour:child` |
| `SearchTour_FREIGHTTYPE` | `TOWNFROMINC`, `STATEINC` | `id`, `name` (с 2021.05) | `onlinest:api:searchtour:freighttype` |
| `SearchTour_PRODUCT_TYPES` | нет (на странице не выделены) | `id`, `name`, `selected` (с 2024.08) | `onlinest:api:searchtour:product_types` |

## 3. SearchTour_PRICES — поиск цен

Страница: `onlinest:api:searchtour:prices`. Описание метода на странице пустое. Пример ответа — только XML.

### Параметры

| Параметр | Обязателен | Формат | Значение | С версии |
|---|---|---|---|---|
| `STATEINC` | да | id | страна | |
| `TOWNFROMINC` | да | id | город вылета | |
| `FREIGHTTYPE` | нет | id | тип транспорта | 2021.05 |
| `TOURTYPE` | нет | id | тип тура | |
| `TOURGROUP` | нет | id | группа туров | 2020.11 |
| `TOURS` | нет | id через запятую | туры | |
| `PROGRAMGROUPINC` | нет | id | группа типов программ | |
| `PROGRAMINC` | нет | id | тип программы | |
| `CHECKIN_BEG`, `CHECKIN_END` | да* | YYYYMMDD | диапазон дат начала тура | |
| `CHECKIN_LIST` | да* | `YYYYMMDD,YYYYMMDD` | точечные даты | 2025.02 |
| `NIGHTS_FROM`, `NIGHTS_TILL` | да** | число | диапазон ночей | |
| `NIGHTS_LIST` | да** | `4,7,8` | точечные длительности | 2025.02 |
| `ADULT` | да | число | взрослые | |
| `CHILD` | да | число | дети | |
| `AGES` | при `CHILD > 0` | до трёх чисел через запятую | возрасты детей | |
| `CURRENCY` | да | id | валюта, в которой считать `convertedPrice` | |
| `COSTMIN`, `COSTMAX` | нет | число | цена от / до (⚠ в какой валюте — не сказано; вероятно в `CURRENCY`) | |
| `HOTELTYPES` | нет | id через запятую | типы отеля | |
| `MEALS` | нет | id через запятую | **группы** питания | |
| `TOWNS` | нет | id через запятую | курорты | |
| `STARS` | нет | id через запятую | **группы** категорий | |
| `HOTELS` | нет | id через запятую | отели | |
| `ROOMINC` | нет | id | номер | |
| `ROOMS` | нет | id через запятую | группы номеров | |
| `FREIGHT` | нет | 0/1 | 1 — не показывать туры с рейсами без мест | |
| `FILTER` | нет | 0/1 | 1 — не показывать отели со stop-sale | |
| `MOMENT_CONFIRM` | нет | 0/1 | 1 — только с моментальным подтверждением | |
| `WITHOUT_PROMO` | нет | 0/1 | 1 — исключить программы PROMO | |
| `CHILD_IN_BED` | нет | 0/1 | 1 — не показывать EXT BED | |
| `COMFORTABLE_SEATS` | нет | 0/1 | 1 — только классы выше эконома | |
| `PRICEPAGE` | да (выделен) | число | номер страницы; пусто = 1 | |
| `PARTITION_PRICE` | нет | битовая маска | группировка, по умолчанию 32 | |
| `CATCLAIM` | нет | id цены | раскрыть группу (`grouped = 1`) | 2019.04 |
| `SORT` | нет | `ASC`/`DESC` | сортировка по цене | 2019.12 |
| `DYN_SEPARATE` | нет | 0/1 | двухступенчатый поиск | 2024.02 |
| `EXTERNAL_SEARCH_ID` | нет | строка | `searchKey` для второго шага, `#` → `%23` | 2024.02 |

\* либо `CHECKIN_BEG` + `CHECKIN_END`, либо `CHECKIN_LIST`.
\*\* либо `NIGHTS_FROM` + `NIGHTS_TILL`, либо `NIGHTS_LIST`.

Значения по умолчанию флагов `FREIGHT`, `FILTER` и т.д. на странице не указаны; `SearchTour_ALL` отдаёт значения формы поиска (в примере `FREIGHT=0`, `FILTER=1`). Передавать их явно.

С 2026.02: при поиске через API действуют те же настройки и ограничения, что в онлайн-форме оператора (например, нельзя искать с недоступным на форме числом туристов). `ADULT`, `CHILD`, `AGES`, ночи и `CURRENCY` — строго обязательны.

### Группировка — важно

`PARTITION_PRICE` по умолчанию 32 = «минимальная цена отеля». То есть **по умолчанию выдаётся одна, самая дешёвая цена на отель**. Сумма кодов группирует по нескольким признакам:

| Признак | Код |
|---|---|
| дата начала тура | 128 |
| количество ночей | 64 |
| минимальная цена отеля | 32 |
| питание | 16 |
| тур | 8 |
| размещение | 4 |
| тип номера | 2 |
| тип программы | 1 |

Если у цены `grouped = 1`, за ней скрыты другие варианты: повторный запрос с `CATCLAIM={id}`, `HOTELS={hotelKey}` и **без** `PARTITION_PRICE`.

⚠ Как получить выдачу совсем без группировки (например, `PARTITION_PRICE=0` или сумма всех кодов = 255), не сказано.

### Ответ (XML-пример, одна цена)

`<SearchTour_PRICES><prices><price>…</price></prices></SearchTour_PRICES>`. Сведений о страницах в примере нет.

| Поле | Тип в примере | Значение | С версии |
|---|---|---|---|
| `id` | строка `0x…` (hex) | уникальный id предложения | |
| `checkIn` | YYYYMMDD | дата вылета туда | |
| `checkOut` | YYYYMMDD | дата вылета обратно | |
| `hotelCheckIn`, `hotelCheckOut` | YYYYMMDD | заселение / выезд из отеля | 2026.02 |
| `nights` | число | ночей в туре | |
| `adult`, `child` | число | состав | |
| `infant` | число | младенцы | 2019.08 |
| `childNoBed` | число | дети без отдельного места | 2019.09 |
| `tour`, `tourKey` | строка, число | тур | |
| `tourRequest` | 0/1 | ⚠ не описано | |
| `tourUrl` | URL/пусто | | |
| `programType`, `programTypeKey`, `programTypeUrl` | | тип программы | |
| `programTypeIcon`, `programTypeNote` | | иконка, примечание типа программы | ⚠ версия не указана |
| `partnerIncoming`, `partnerIncomingKey` | | принимающая сторона | |
| `town`, `townKey` | | курорт отеля | |
| `hotel`, `hotelKey` | | отель | |
| `star`, `starKey` | строка, число | категория (`*****`) | |
| `starGroupKey` | число | группа категорий | 2016.03 (⚠ в текущем примере нет) |
| `meal`, `mealKey` | строка, число | питание (`UAI`) | |
| `mealGroupKey` | число | группа питания | 2016.03 (⚠ в текущем примере нет) |
| `mealNote`, `mealUrl` | строка | | |
| `room`, `roomKey`, `roomNote` | | номер | |
| `htPlace`, `htPlaceKey` | строка, число | размещение (`SNGL`) | |
| `price` | число (`601`) | цена в валюте `currency` | |
| `currency`, `currencyKey` | строка (`USD`), число | валюта цены | |
| `convertedPrice` | **строка с валютой** `18030 RUB` | цена в валюте из `CURRENCY` | |
| `convertedCurrencyKey` | число | валюта из запроса | |
| `hotelAvailability` | строка из 4 символов (`YYFR`) | места в отеле по четвертям срока проживания | |
| `spo`, `spoKey`, `spoNote` | | спецпредложение; `spo` может содержать HTML (пример 2025.04) | |
| `spoMaxCommission`, `spoFixCommission`, `spoAddCommission` | строка/пусто | комиссии | 2015.07 |
| `spoEarlyBooking` | 0/1 | раннее бронирование | 2015.07 |
| `externalCancelDate`, `externalCancelPenalty`, `externalCancelPenaltyCurr` | YYYYMMDD, строка, строка | бесплатная отмена до / штраф внешнего (GDS) отеля | 2025.04 |
| `stopSale`, `stopSpog` | пусто/1 | stop-sale | |
| `packetType` | 0/1/2 | 0 полный пакет, 1 без отелей, 2 без рейсов | |
| `hotelUrl` | URL | `…/hotels?samo_action=hotel&HOTELINC={hotelKey}` | |
| `attributes/attribute` | список | `id`, `name`, `note`, `icon` | |
| `listTime` | строка `18:00, 22:30` | возможное время рейсов туда | |
| `bron` | 0/1 | можно бронировать | |
| `momentConfirm` | пусто/0/1 | моментальное подтверждение | |
| `crossTour` | 0/1 | переездной тур | |
| `best` | 0/1 | лучшее предложение | |
| `paymentschedule`, `stats`, `color` | | ⚠ не описано | |
| `freights` | объект | места на рейсах, см. ниже | |
| `stateFromKey` | число | страна отправления | 2018.12 |
| `townFromKey`, `stateKey` | число | город вылета, страна (вместо `townFrom`, `state`) | 2015.07 |
| `grouped` | 0/1 | 1 — нужна раскрывающая выдача через `CATCLAIM` | 2019.04 |
| `note` | строка | | |
| `freightExternal` | `N`/`Y` | есть GDS-рейсы | |
| `external` | число | не 0 — тур внешнего поставщика | 2020.11 |
| `transportCodeKey` | 1/2/3 | самолёт / автобус / поезд | 2022.04 |
| `HotelLatitude`, `HotelLongitude` | пусто | координаты (регистр — с заглавной ⚠) | |
| `hotelRegistryCode`, `hotelRegistryUrl`, `hotelRegistryDate` | | запись в реестре отелей | ⚠ версия не указана |
| `hotelCount` | число | отелей в туре | 2026.09 |

В JSON с 2025.02 может появиться объект `externalInfo` (ключ — id внешнего источника: `external`, `externalUrl`, `note`). Где он лежит — внутри цены или на верхнем уровне — не сказано (⚠).

**Коды мест** (`hotelAvailability`, `freights.*.in/out`): `Y` — есть, `N` — нет, `F` — мало, `R` — по запросу.

**`freights`**: классы `econom`, `busines` (так, с одной s), `comfort`, `premium`; у каждого `in` (туда) и `out` (обратно). У класса может быть `surcharge` — доплата `in`/`out`/`total`, каждая с `price`, `currencyAlias`, `currencyKey`, `converted` (строка `3000 RUB`).

Верхний уровень JSON, по фрагменту 2025.11: `prices`, `part`, `surcharge`, `freights` (`{econom: bool, …}` — какие классы встречаются в выдаче). Плюс `searchKey` (раздел о двухступенчатом поиске).

### SearchTour_PRICES_COMPACT (с 2026.02)

Страница: `onlinest:api:searchtour:prices_compact`. Те же параметры плюс `ID_ONLY` (ответ с пустым `extendedInfo`). Пример ответа — JSON. Строгие типы. Объём ответа примерно вдвое меньше.

Отличия от `SearchTour_PRICES`:

- названия вынесены в словари `extendedInfo` по id: `towns`, `tours`, `meals` (с `group`), `mealGroups`, `stars` (с `group`), `starGroups`, `programTypes`, `hotels` (с `url`, `latitude`, `longitude`, `registry*`), `rooms`, `htPlaces`, `currencies`, `spo`, `partnerIncoming`, `attributes`, `packetAttributes`. Ключи словарей — строки с id;
- в цене только ключи: `townKey`, `hotelKey`, `starKey`, `mealKey`, `roomKey`, `htPlaceKey`, `currencyKey`, `attributes` — массив id;
- `price` — float (`2753.72`), `convertedPrice` — число (`2754`), без валюты в строке;
- bool: `childNoBed`, `stopSale`, `bron`, `momentConfirm`, `crossTour`, `best`, `stats`, `grouped`, `external`, `daynoconfirm`, `from_the_best`;
- новые поля: `hnights`, `programTypeOldKey`, `priceOld`, `convertedPriceOld`, `StopSaleDateBeg`, `StopSaleDateEnd`, `packetAttributes`, `flightData`, `daynoconfirm`, `freights.*.class` (`ECONOM` / null);
- верхний уровень: `prices`, `searchKey`, `part`, **`pager: {current, total}`**, `freights`, `surcharge`, `extendedInfo`.

Это единственный документированный способ узнать число страниц. Но метод есть только с 2026.02.

⚠ В примере `hotelKey` = 30542, а `extendedInfo.hotels` содержит много отелей — словари, видимо, по всей выдаче, а не по странице. Пример содержит XML-комментарий внутри JSON — невалиден как есть.

### Двухступенчатый поиск (с 2024.02)

Для туров внешних (динамических) поставщиков.

1. `SearchTour_PRICES` с `DYN_SEPARATE=1` → цены только локальных туров + `searchKey` (`"CAT_1$42#dynamic_…"`). `searchKey` возвращается всегда, но используется только при `DYN_SEPARATE=1`. Поиск во внешних источниках запускается всегда.
2. Каждые X секунд (X не указан): `action=SearchHotel_SEARCH_PRICE_CHECK&EXTERNAL_SEARCH_ID={searchKey}` (`#` → `%23`). Ответ: `prc` (процент?), `message`, `status`: `1` — ждать и повторить, `2` — готово, `-2` — ошибка, `-1` — устарело, искать заново.
3. При `status = 2`: тот же `SearchTour_PRICES` + `&DYN_SEPARATE=1&EXTERNAL_SEARCH_ID={searchKey}` → **только** внешние пакеты.

У `SearchHotel_SEARCH_PRICE_CHECK` своей страницы нет; в нём `SearchHotel`, хотя используется для `SearchTour` — так в документации.

Для v1 достаточно `DYN_SEPARATE=0` (по умолчанию). ⚠ Включает ли обычный поиск внешние туры при `DYN_SEPARATE=0` и сколько ждёт — не сказано.

## 4. Каталог отелей (Hotels_*, с 2020.04)

Отдельный модуль «Отели»: страны, города и отели, для которых у оператора **есть описания**. Пример ответов — только XML. Постраничности нет.

| Метод | Параметры | Поля | Страница |
|---|---|---|---|
| `Hotels_STATES` | нет | `id`, `name` | `onlinest:api:hotels:states` |
| `Hotels_ALL` | `STATEINC` | `TOWNS/TOWN` (`id`, `name`, `regionKey`, `region`), `STARS/STAR` (`id`, `name`), `ATTRIBUTES/ATTRIBUTE` (`groupKey`, `group`, `id`, `name`) | `onlinest:api:hotels:all` |
| `Hotels_TOWNS` | `STATEINC` | `id`, `name`, `regionKey`, `region` | `onlinest:api:hotels:towns` |
| `Hotels_STARS` | `STATEINC` | `id`, `name` — группы категорий | `onlinest:api:hotels:stars` |
| `Hotels_ATTRIBUTES` | `STATEINC` | `groupKey`, `group`, `id`, `name` | `onlinest:api:hotels:attributes` |

### Hotels_RESULT — список отелей

Страница: `onlinest:api:hotels:result`.

| Параметр | Обязателен | Значение |
|---|---|---|
| `STATEINC` | да | страна (`Hotels_STATES`) |
| `TOWNS` | нет | города через запятую (`Hotels_TOWNS`) |
| `STARS` | нет | группы категорий через запятую (`Hotels_STARS`) |
| `ATTRIBUTES` | нет | флаги через запятую (`Hotels_ATTRIBUTES`) |

| Поле | Тип | Значение |
|---|---|---|
| `id` | число | id отеля → `HOTELINC` |
| `name` | строка | |
| `url` | URL | сайт отеля |
| `starKey`, `star` | число, строка | категория |
| `groupStarKey`, `groupStar` | число, строка | группа категорий |
| `regionKey`, `region`, `townKey`, `town`, `stateKey`, `state` | | география |
| `address`, `phone`, `phprefix`, `fax`, `email` | строка | контакты |
| `latitude`, `longitude` | число или пусто | |
| `attributeList/attributeList` | список чисел | id атрибутов (⚠ вложенный тег с тем же именем — форма в JSON неизвестна) |

### Hotels_DETAILS — описание отеля

Страница: `onlinest:api:hotels:details`. Параметр: `HOTELINC` (обязателен).

Поля верхнего уровня — как у `Hotels_RESULT` (без `attributeList`), плюс:

| Поле | Тип | Значение | С версии |
|---|---|---|---|
| `description`, `location`, `transfer`, `note` | строка | тексты описания; в примере пусты. ⚠ HTML или текст — не сказано | |
| `attributes/attribute` | список | `groupKey`, `group`, `id`, `name`, `type`, `value` | |
| `rooms/room` | список | `id`, `name`, `description`, `attributes/attribute` (`id`, `name`, `type`, `value`) | |
| `photos/photo` | список | `url`, `note` | |
| `registry_code`, `registry_url` | строка | реестр отелей | ⚠ не указана |
| `registry_date` | YYYYMMDD | срок записи в реестре | 2026.05 |

`type` атрибута: в примере `5` со `value` 0/1 (флаг) и `3` со `value` числом (`до аэропорта (км)` = 35). Справочника типов нет (⚠). `value = 0` означает «нет» — такие атрибуты тоже приходят.

### Hotels_PHOTOS — фото нескольких отелей

Страница: `onlinest:api:hotels:photos`. Параметр: `HOTELS` — id через запятую (обязателен). Ответ: `items/item` с `hotelKey` и `photos/photo` (`url`, `note`); у отеля без фото — пустой `<photos/>`. Предел числа отелей в запросе не указан.

⚠ Совпадают ли id отелей `Hotels_*` с `hotelKey` из `SearchTour_PRICES`: прямо не сказано. В цене `hotelUrl` ведёт на `hotels?samo_action=hotel&HOTELINC={hotelKey}`, а `Hotels_DETAILS` принимает `HOTELINC` — похоже, что совпадают. В примерах страниц `Hotels_TOWNS` и `Hotels_ALL` id одних и тех же городов разные — это просто разные тестовые базы.

## 5. Курсы валют

### Currency_RATES

Страница: `onlinest:api:currency:rates`. Ни один параметр не выделен как обязательный.

| Параметр | Значение |
|---|---|
| `CURRENCY` | id валюты; с 2025.09 — список через запятую |
| `CURRENCYBASE` | id базовой валюты |
| `DATEBEG`, `DATEEND` | YYYYMMDD; по умолчанию — текущая дата |

Ответ: `items/item` на каждую дату — `currencyKey`, `currency`, `currencyAlt`, `currencyISO`, `currencyBaseKey`, `currencyBase`, `currencyBaseAlt`, `currencyBaseISO`, `date`, `dateRate` (дата, на которую установлен курс), `rate` (дробное), `change`. Номинала в ответе нет (⚠ — у `SearchTour_CURRENCIES` он есть).

Смежные: `Currency_CURRENCIES` (с 2016.03, без параметров: `id`, `name`, `currencyISO`); `Currency_TodayRates` (с 2024.08, `CURRENCIES` через запятую + `CURRENCYBASE`; курсы на сегодня и завтра, сгруппированы по ISO-кодам как имена тегов).

Есть ли у поставщиков курс к KGS — неизвестно; в примере `Currency_CURRENCIES` KGS есть (id 7), но это пример.

## 6. Версии

Версия инсталляции у поставщиков неизвестна. Что появилось когда (по страницам методов и release notes):

| Версия | Изменение |
|---|---|
| 2015.07 | PRICES: `spoMaxCommission`, `spoFixCommission`, `spoAddCommission`, `spoEarlyBooking`; `townFromKey`, `stateKey` вместо `townFrom`, `state` |
| 2016.03 | PRICES: `starGroupKey`, `mealGroupKey`; `Currency_CURRENCIES` |
| 2016.08 | NIGHTS: параметры `ADULT`, `CHILD`, поле `places` |
| 2018.12 | PRICES: `stateFromKey` |
| 2019.04 | PRICES: `grouped`, параметр `CATCLAIM` |
| 2019.08 | PRICES: `infant`; ALL: `NOTE`; TOURS: `withRegularFreight` |
| 2019.09 | PRICES: `childNoBed` |
| 2019.12 | PRICES: параметр `SORT` |
| 2020.02 | TOURS: `url`, `gdsTransport`, `gdsHotel` |
| 2020.04 | модуль `Hotels_*` |
| 2020.11 | параметр `TOURGROUP`; PRICES: `external`; TOURS: `groups` |
| 2021.03 | STATES: `restrict` |
| 2021.05 | параметр `FREIGHTTYPE`, метод `SearchTour_FREIGHTTYPE` |
| 2022.04 | PRICES: `transportCodeKey` |
| 2022.09 | уточнён список ошибок поиска цен |
| 2023.07 | HOTELS: `www` |
| 2023.09 | IP дописывается в текст `blacklisted address` |
| 2024.02 | двухступенчатый поиск `DYN_SEPARATE` |
| 2024.08 | `PRODUCTTYPE`, `SearchTour_PRODUCT_TYPES`; STATES: `stateISO3`; `Currency_TodayRates` |
| 2025.02 | PRICES: `CHECKIN_LIST`, `NIGHTS_LIST`, `externalInfo`; NIGHTS: `CHECKIN_LIST` |
| 2025.04 | PRICES: `externalCancelDate`, `externalCancelPenalty`, `externalCancelPenaltyCurr` |
| 2025.09 | MEALS: параметр `Hotel`; `SearchTour_TOWNFROMSBYHOTEL`; `Currency_RATES` со списком валют; HOTELS: `registry_code`; ошибка 5000033 в `Search*_TOURS` |
| 2025.11 | HOTELS: `registry_url`; объявлен (но выключен) переход JSON на `true/false`; токены с IPv6 |
| 2026.02 | `SearchTour_PRICES_COMPACT`; PRICES: `hotelCheckIn`, `hotelCheckOut`; CHECKIN: `place_date`, удалён `value`; ALL: `ADULT_MIN/MAX`, `CHILD_MIN/MAX`; поиск по API подчиняется настройкам онлайн-формы, `ADULT`/`CHILD`/`AGES`/ночи/`CURRENCY` строго обязательны |
| 2026.05 | DETAILS: `registry_date` |
| 2026.09 | PRICES: `hotelCount` (версии ещё нет в списке release notes на сайте) |

Без версии: `hotelRegistry*`, `programTypeIcon`, `programTypeNote` в PRICES.

Следствие: адаптер не должен требовать полей новее ~2019. Новые поля — необязательные.

## 7. Что проверить на живых API

Ответы для Kompas — в разделе 8; для Crystal Bay вопросы открыты.

Общее:

1. Версия САМО у каждого поставщика (косвенно — по набору полей в ответах).
2. Форма JSON-ответа справочников: массив сразу под именем метода или `{items: [...]}`; строки или числа в значениях.
3. Как передавать параметры: строка запроса GET работает? POST с JSON-телом работает?
4. Форма JSON-ошибки: `{Action: {error, action, message}}`, `{Action: {error, message}}` или `{error: "..."}`. HTTP-код для ошибок поиска (2, 101…) и для ошибок авторизации (403 подтверждён для `blacklisted address`).
5. Точные тексты ошибок авторизации (`insufficient scope` и др.) и где они лежат в JSON.
6. Логические значения: `"1"/""`, `1/0` или `true/false` — по каждому полю `SearchTour_PRICES` и `SearchTour_ALL`.

`SearchTour_PRICES`:

7. Верхний уровень JSON: `prices`, `part`, `surcharge`, `freights`, `searchKey` — что из этого есть.
8. Как узнать про следующую страницу: смысл `part`; есть ли `pager` в обычном PRICES; размер страницы у каждого поставщика; что приходит на странице за последней (пусто или ошибка 2).
9. Типы: `price` — число или строка, целое или дробное; `convertedPrice` — `"18030 RUB"` или число.
10. Группировка: что даёт `PARTITION_PRICE` по умолчанию, как получить все варианты (номер, питание, размещение) по отелю; работает ли `PARTITION_PRICE=0`.
11. Какие ошибки при широком диапазоне: точный код (101/102/105) и при каких диапазонах; есть ли код у «человекопонятных» ошибок 2026.02.
12. Есть ли `starGroupKey`, `mealGroupKey`, `hotelCheckIn`, `hotelCount`, `externalCancel*`, `externalInfo`.
13. Длина и стабильность `id` предложения между двумя одинаковыми запросами (для перепроверки: искать исходное предложение по `id` или по набору ключей).
14. Значения `hotelAvailability` и `freights.*` на реальных данных (бывают ли символы кроме Y/N/F/R, всегда ли 4 символа).
15. В какой валюте `COSTMIN/COSTMAX`.
16. Влияет ли `DYN_SEPARATE=0` на время ответа (внешний поиск запускается всегда).
17. Есть ли `SearchTour_PRICES_COMPACT` (если версия ≥ 2026.02 — лучше использовать его).

Справочники:

18. Поля `SearchTour_TOWNFROMS`: `stateFromKey/stateFromName` или `nameAlt/stateKey/selected`. Если `nameAlt` есть — `name` в живом ответе латиницей, а `nameAlt` по-русски (как в примере `Moscow` / `Москва`) или наоборот, и бывают ли они одинаковыми: от этого зависит, какое название показывать (адаптер показывает `nameAlt`, если он есть, иначе `name`).
19. Что внутри `TOWNS`, `HOTELS`, `MEALS`, `STARS` в `SearchTour_ALL`; формат `validDates`.
20. Символы в `SearchTour_CHECKIN.valid` (встречается ли `4`), есть ли `place_date`.
21. Размер ответа `SearchTour_HOTELS` на большом направлении; есть ли `registry_*`.
22. Параметр `Hotel` у `SearchTour_MEALS` — регистр.

Отели и курсы:

23. Совпадают ли id отелей `Hotels_*` с `hotelKey` из цен.
24. Разрешён ли токену модуль `Hotels_*` (scope) и есть ли там описания вообще.
25. Формат `description` в `Hotels_DETAILS` (HTML?), коды `type` атрибутов, абсолютные ли URL фото и доступны ли они без авторизации.
26. Предел числа отелей в `Hotels_PHOTOS`.
27. Есть ли у поставщика KGS; что возвращает `Currency_RATES` без дат и без `CURRENCYBASE`.

## 8. Проверено на живом API Kompas (2026-10-08)

Запросы — с сервера (23.88.122.57), только читающие методы, около 170 запросов за пять прогонов; город вылета Бишкек (`912`), если не сказано иное. Образцы ответов — `apps/api/test/fixtures/samo/kompas/` (README папки). Повторить проверку: `node dist/supplier-probe.js --supplier 1` (README, раздел «Поставщики»). Crystal Bay не проверен: у её токена нет IP сервера.

### Ответы на вопросы раздела 7

| № | Ответ (Kompas) |
| --- | --- |
| 1 | Версия по полям — между 2025.11 и 2026.02: в ценах есть поля 2026.02 (`hnights`, `priceOld`, `programTypeOldKey`, `StopSaleDateBeg`, `flightData`, `from_the_best`, `convertedPriceNumber`), но нет `hotelCheckIn`, `hotelCheckOut`, `hotelCount`; у `SearchTour_CHECKIN` ещё есть `value` (удалён в 2026.02) и нет `place_date`; `SearchTour_PRICES_COMPACT` нет. Точно не определить |
| 2 | Справочник — массив прямо под именем метода, без `items`. id, ключи, ночи, `selected` — числа; цены, курсы и координаты — строки (`"1524.2"`, `"87.5"`, `"7.8901"`); пустое — `""` или `null` (`registry_date`, `externalCancelDate`) |
| 3 | GET со строкой запроса работает (так ходит транспорт). POST с JSON-телом не проверялся: не нужен |
| 4 | `{"SearchTour_PRICES":{"error":5000033,"message":"Search is unavailable for this route"}}` — HTTP 422 (неизвестная страна); 101 — внутри обычного ответа, HTTP 200, без `message`: `{"SearchTour_PRICES":{"prices":[],"searchKey":"","part":"1","error":101,"errorParam":31,"pager":{"current":1,"total":0}}}`; 2 (цен нет, в том числе при валюте, которой нет у направления) — HTTP 200; `Currency_RATES` без параметров — код 400 `Invalid parameter value - CURRENCY`, HTTP 200. Отказ доступа — HTTP 403 (`02-samo-research.md`, 2026-10-05). Транспорт распознаёт все эти формы; живые 101 и 5000033 — в тестах |
| 5 | Тексты отказа доступа не проверялись: токен работает, а другого нет. Подтверждён только `blacklisted address` (2026-10-05) |
| 6 | Вперемешку в одном ответе: `bron` — `true`; `stopSale`, `stopSpog`, `momentConfirm` — `""` и `"1"`; `grouped`, `best`, `crossTour`, `spoEarlyBooking` — числа 0 и 1; `freights` верхнего уровня — `"1"` и `""`; `selected` — 0 и 1. Разбор принимает все виды |
| 7 | `prices`, `searchKey` (всегда `""`), `part`, `pager`, `freights` (`{"econom":"1","busines":"",…}`), `surcharge` (`""`). Страница после последней — только `prices: []` и `searchKey` |
| 8 | `pager: {current, total}` есть и в обычном `SearchTour_PRICES`; страница — 100 цен; страница после последней — пустой `prices` без ошибки. `part` страницы не отмечает (`"1"` при 6 страницах и `""` при 2 и при 6) — не используется |
| 9 | `price` — строка с дробной частью (`"1524.2"`); `convertedPrice` — строка с валютой, округлённая до целых (`"1524 USD"`), рядом число `convertedPriceNumber` и `convertedCurrency` |
| 10 | Без `PARTITION_PRICE` у Kompas не 32: 30 страниц и 66 отелей на 100 строк (с 32 — 6 страниц, строка на отель); `PARTITION_PRICE=0` — так же без группировки по отелю (30 страниц, 59 отелей на 100 строк). 63 работает: суженный до отеля запрос даёт строку на вариант (4 или 8 строк, с 32 — одна) |
| 11 | 90 дней и 1–21 ночь — 101 (`errorParam: 31`); 30 дней и 3–14 ночей — ответ за 5,7 с; неделя и 7 ночей — 2–3 с. Ошибок без кода не встречено |
| 12 | Есть `starGroupKey`, `mealGroupKey` (и `starGroup`, `mealGroup`), `externalCancelDate`, `externalCancelPenalty`, `externalCancelPenaltyCurr` (пустые), `hnights`. Нет `hotelCheckIn`, `hotelCheckOut`, `hotelCount`, `externalInfo` |
| 13 | `id` — 270 символов (`0x` и hex) у каждой цены. Тот же запрос ещё раз — 99 id из 100 те же. Суженный запрос перепроверки — id того же предложения отличается в двух знаках (позиции 212–213; в другой валюте бывает и тем же): по id предложение не найти, по ключам (номер, питание, размещение, тур, программа) находится ровно одна строка с той же ценой |
| 14 | `hotelAvailability` — `RRRR`, `YYYY`, `   R` (пробел — четверть без сведений), всегда 4 символа. `freights` цены — `{"econom":{"in":"Y","out":"Y","class":""},"busines":{"in":"N",…},…}`, коды Y и N |
| 15 | В валюте `CURRENCY`: `COSTMAX=1600` при USD — 11 цен до 1 592,76 USD, при KZT — ничего (ошибка 2) |
| 16 | `DYN_SEPARATE=1` — те же цены за то же время (2,0 с против 2,7 с), `searchKey` пуст |
| 17 | `SearchTour_PRICES_COMPACT` нет: ответ без ключа метода |
| 18 | Оба набора полей сразу (`nameAlt`, `stateFromKey`, `stateFromName`, `stateFromNameAlt`, `selected`, `default`, `packet_type`). `name` — по-русски, `nameAlt` — латиницей (`Бишкек`/`BISHKEK`, `Турция`/`Turkey`, `Алания`/`Alanya`) или тот же текст (`Гянджа`); у отелей и питания оба одинаковые. Русского `nameAlt` при латинском `name` нет ни в одном справочнике Бишкека. Адаптер показывает название, написанное кириллицей, второе хранит как латинское, если оно другое |
| 19 | `SearchTour_ALL` (ОАЭ, 2,2 с, 276 КБ): `TOURS` (`id`, `name`, `type`, `typeKey`, `partner`, `gdsTransport`, `gdsHotel`, `withRegularFreight`, `groups`), `TOUR_TYPES`, `TOUR_GROUPS`, `FREIGHTTYPE`, `CHECKIN_BEG.validDates` — строка цифр по дню, как `valid` у `SearchTour_CHECKIN`. Адаптер его не использует |
| 20 | В `valid` — только 0 и 1 (ОАЭ, Азербайджан); `place_date` нет |
| 21 | Самый большой — Таиланд из Алматы: 1 418 отелей, около 550 КБ; время одного ответа — оценка: отели всех 40 стран Алматы по два одновременно пришли за 8,7 с, а замер каждого запроса включал ожидание очереди. `registry_code` и `registry_url` есть у всех (пустые), `registry_date` — `null`; координаты — строки или `""` (есть у 85 из 4 591 отеля Бишкека) |
| 22 | Не проверялся (`Hotel` у `SearchTour_MEALS` не используется) |
| 23–26 | `Hotels_STATES` токену разрешён, но описаний почти нет: 5 стран (Болгария, Венгрия, …), ни одной из проданных из Бишкека. Остальные `Hotels_*` не вызывались: описаний отелей Kompas через этот модуль не получить (вопрос поставщику) |
| 27 | KGS есть: `SearchTour_CURRENCIES` отдаёт его (id 7) и курс доллара к сому (87,5). `Currency_RATES` без параметров — ошибка 400 `Invalid parameter value - CURRENCY` |

### Что изменено в адаптере

- Название — то, что написано кириллицей (`name` у Kompas, `nameAlt` в примере документации); второе — латинское, если отличается и не кириллица.
- `id` цены — до 1 000 символов (было 200: все строки живого ответа были нечитаемы).
- Страницы цен: адаптер возвращает `pages` из `pager`; поиск по-прежнему читает первую страницу окна — 100 самых дешёвых отелей.
- Валюта запроса цен — доллары США, если направление их даёт (у Kompas — все проверенные: ОАЭ, Казахстан, Узбекистан, Турция, Таиланд, Египет, Вьетнам), иначе выбранная в форме оператора (у Kompas — тенге). Цены предложений от неё не зависят: `price` и `currency` — в валюте тура (ОАЭ — USD, Турция — EUR, Казахстан — USD и KZT вперемешку); от неё зависят `convertedPrice`, по которому SAMO упорядочивает страницу, и `COSTMIN`/`COSTMAX`.
- `hotelAvailability`: пробел — четверть без сведений, решают остальные (`   R` — «под запрос»).
- Перепроверка — как была (суженный запрос, `PARTITION_PRICE=63`, поиск по id, затем по ключам); подтверждено, что находят ключи.

### Замеры

| Метод | Время | Объём |
| --- | --- | --- |
| `SearchTour_TOWNFROMS` | 0,25–0,38 с | 40 городов вылета |
| `SearchTour_STATES` | 0,09–0,25 с; все 40 городов по два одновременно — 1,8 с | 1–40 стран на город |
| `SearchTour_TOWNS`, `SearchTour_MEALS` | 0,1–0,3 с | до 46 курортов, 6 групп питания |
| `SearchTour_HOTELS` | 0,3–3 с (оценка: замер каждого запроса включал ожидание очереди; 40 стран Алматы по два — 8,7 с) | Бишкек: 25–1 074 отеля на страну (Турция — 412 КБ) |
| `SearchTour_CURRENCIES` | 0,1 с; первый запрос процесса — до 5,8 с | 2–4 валюты |
| `SearchTour_CHECKIN`, `SearchTour_NIGHTS` | 0,25–0,8 с | 175 дней |
| `SearchTour_PRICES`, страница | 1,4–4,7 с (неделя, 7 ночей); 30 дней и 3–14 ночей — 5,7 с | 100 цен, около 270 КБ; ОАЭ на неделю — 541 отель на 6 страницах |
| `SearchTour_PRICES`, перепроверка | 0,3–0,7 с | 1–8 строк |

Каталог Kompas: 40 городов вылета, 290 маршрутов «город → страна», 44 страны. Из Бишкека — 14 стран и 4 591 отель (Турция 1 074, Таиланд 967, ОАЭ 615, Египет 318, Мальдивы 312…); из Алматы (больше всех) — 40 стран и 7 750 отелей, 2,9 МБ (по два одновременно — 8,7 с). Полная синхронизация — 1 + 40 + 3 × 290 = 911 запросов; по два одновременно при этих временах — около двух минут, запись — секунды (часть 2: 3 города × 10 стран × 2 000 отелей — 1,6 с). Срок задачи — 3 часа.

Худший поиск при этих временах — 6 запросов по два одновременно, три круга по 4,7 с, и перед ними первый за процесс `SearchTour_CURRENCIES` до 5,8 с: около 20 с из 25 с срока поиска (`SEARCH_DEADLINE_MS`) — укладывается, но запас около 5 с.

Значения по умолчанию не меняются: таймаут 15 с (самый долгий ответ — 5,8 с), два одновременных запроса (лимиты не опубликованы; за 170 запросов ни одного отказа или 429), 32 МиБ (самый большой ответ — 0,55 МБ), 6 запросов на поиск, минута на список отелей, окна по неделе, срок поиска 25 с (худший случай — около 20 с, см. выше).

### Осталось для Crystal Bay

Все вопросы раздела 7 — после того как Crystal Bay добавит IP сервера: `node dist/supplier-probe.js --supplier 2`, затем выборочные запросы, как для Kompas. Сверить в первую очередь: поля названий (правило «кириллица» покрывает обе формы, но не проверено), есть ли USD в `SearchTour_CURRENCIES`, длину `id` и `pager`, группировку без `PARTITION_PRICE`, тексты ошибок и время ответов; положить её образцы рядом (`fixtures/samo/crystalbay/`).

## 9. Время рейсов и состав пакета (этап 9, часть 3, 2026-11-13)

Просьба владельца: читать дату и время вылета и «Состав пакета», как их показывает сайт Kompas (`online.kz.kompastour.com/search_tour`: «20.12.2026, вс ✈ 01:40», «Состав пакета»: перелёт туда и обратно с маршрутом и классом, групповой трансфер, отель, страховка, экскурсии, «Гарантированный взнос (Туркод)», «Дополнительные услуги» с ценами).

**Живой вызов отсюда невозможен.** `node dist/supplier-probe.js --supplier 1` с машины разработчика: первый же `SearchTour_TOWNFROMS` — HTTP 403 `apiKey provided, but invalid, blacklisted address` (токен привязан к IP сервера, как в разделе 8). Новых живых ответов нет; ниже — по документации (разделы 3 и 7) и по живым образцам 2026-10-08 (`apps/api/test/fixtures/samo/kompas/`).

| Что | Где в ответе `SearchTour_PRICES` | Проверено | Как используется теперь |
| --- | --- | --- | --- |
| Дата вылета туда / обратно | `checkIn`, `checkOut` | да (образцы) | как и раньше |
| Время вылета туда | `listTime` («возможное время рейсов туда», `18:00, 22:30`) | в образцах 2026-10-08 (GDS) пусто; в образцах 2026-11-17 у блочных и чартерных туров заполнено (`02:00`, `06:30`, `04:15`), у GDS — пусто | `departureTimes` (до 4 значений `ЧЧ:ММ`) — в списке клиенту; в `get_offer_details` с части 5 — время рейса из `FREIGHTSBYPACKET`, `listTime` — запасное |
| Рейсы текстом | `flightData` (2026.02) | поле есть, **пустое** в образцах | как и раньше — `flight` |
| Авиакомпания | название тура `tour` («… (GDS: Flydubai)», «… а/к … block») | да | как и раньше (`airlineOf`) |
| Класс перелёта | `freights.econom.class` | поле есть, пустое в образцах | как и раньше |
| Тип пакета | `packetType` 0/1/2 | `0` во всех образцах | хранится только 1 и 2 (неполный пакет): состав «перелёт» или «проживание» |
| Время и рейс обратно | — | в `PRICES` нет поля | с части 5 — `FreightMonitor_FREIGHTSBYPACKET` (раздел 10): `flight_back`; регулярный рейс без времени — подтверждает менеджер |
| Состав пакета (трансфер, страховка с названием, экскурсии, туркод) | — | в документации метода нет; нашёлся перебором имён — `SearchTour_PACKET` (раздел 10); `packetAttributes` в `PRICES` — пустой список | с части 5 — `SearchTour_PACKET`; без ответа — по правилу владельца 2026-10-27 (перелёт, групповой трансфер, проживание, медицинская страховка) с учётом `packetType` |
| Платные доп. услуги (VIP, индивидуальный трансфер) | — | в `PRICES` только доплата за класс перелёта `freights.*.surcharge`; метод — `SearchTour_ADDITIONAL_SERVICES` (раздел 10) | с части 5 — `SearchTour_ADDITIONAL_SERVICES` в валюте цены тура или в долларах; без ответа — `paid_extras: null`, о них говорит менеджер |

**Что нужно от поставщика** (до проверки 2026-11-17; закрыто — методы нашлись, раздел 10, используются с части 5). Чтобы AI называл точный состав пакета и доп. услуги с ценами: метод экспорта состава цены (как окно «Состав пакета» на сайте) или `SearchTour_PRICES_COMPACT` с `extendedInfo.packetAttributes`, и время рейса обратно. Проверить на сервере, заполнен ли `listTime` у блочных туров: `node dist/supplier-probe.js --supplier 1 --departure <Алматы> --country <Таиланд>` и посмотреть поле в образце ответа.

## 10. Состав пакета, доп. услуги и рейсы через API (проверка 2026-11-17)

Два прогона с сервера одноразовым скриптом внутри контейнера `amin-worker-1` (`docker exec -i … node --input-type=module -`), только читающие запросы, 187 штук; на сервере ничего не менялось. Тур-образец — со скриншотов владельца: Алматы (`9`) → Таиланд (`28`), 20.12.2026, 7 ночей, 2 взрослых, отель `41018`.

### Методы, которых нет в документации, но которые отвечают

Найдены перебором имён. Имена действий сайта (`CONTENT`, `STATS`) в API не работают: `Incorrect action: Search_Tour_Api::_getCONTENT`.

| Метод | Параметры | Ответ | Kompas | Crystal Bay |
| --- | --- | --- | --- | --- |
| `SearchTour_PACKET` | `CATCLAIM` (достаточно его одного) | массив строк состава: `type` (`freight`, `service`, `hotel`, `insure`), `dateBeg`, `dateEnd`, `id`, `name`, `nameAlt`, `url`, `stopsale` — то же, что окно «Состав пакета» на сайте | да, у блочных и GDS-туров | да |
| `SearchTour_ADDITIONAL_SERVICES` | `CATCLAIM`; `CURRENCY=<id>` — валюта цен (без него — тенге) | массив групп `{id, name, services[]}`; услуга: `id`, `name`, `title` (с отелем и маршрутом), `dateBeg`, `dateEnd`, `Required`, `Packet`, `townSrc`, `townTrg`, `hotel`, `meal`, `airline`, `url`, `price`, `currency`, `currencyKey` — то же, что «Дополнительные услуги» с ценами | да; услуг нет — `[]` или `""` | отвечает, но у проверенных туров пусто (`""`) |
| `SearchTour_COMMISSIONS` | `CATCLAIM`, `CURRENCY` | `[{title: "Комиссия партнера", value: "7% (113.71 USD)"}]` | да | `[]` |
| `SearchTour_NOTE` | — | HTML-текст пояснения к поиску | да | не проверялся |
| `SearchTour_STATEFROM` | — | страны отправления | да | не проверялся |
| `FreightMonitor_BOARDING` | `boardingKey` | не проверен: у рейсов образцов `boardingKey` пуст | метод есть | не проверялся |

Цены доп. услуг совпали с сайтом: `CURRENCY=2` — 421 USD за VIP-вылет, без валюты — 190 002 KZT.

### Документированный `FreightMonitor_FREIGHTSBYPACKET`

Работает у обоих поставщиков, параметр `CATCLAIM`, GET; ответ JSON, как в документации, плюс `terminal`, `boardingKey`, `classKey`. По каждому направлению: `info.date`, `sourceTown`, `targetTown`; рейс `name` (`VSV 5202.`), `transportCompany`, `departure`/`arrival` (`port`, `terminal`, `time`; прилёт на следующий день — `03:25+1`), места по классам (`yesplace` / `noplace`), багаж.

| Вид тура | Что приходит |
| --- | --- |
| Блочный и чартер (Sunday Airlines, Air Arabia, Red Sea, SCAT, Aero Nomad) | оба рейса полностью: номер, авиакомпания, время, аэропорты, багаж |
| GDS (Pegasus, «Стамбул (GDS)») | `name: "Регулярный"`, время и аэропорты пустые; у «Стамбул (GDS)» города — заглушки `GDS TUDA` / `GDS OBRATNO` |
| GDS «Air Astana +1» | туда — «Регулярный» без времени, обратно — рейс с временем |

### Прочее

- `id` цены из API подходит и как `CATCLAIM` запросов сайта (`search_tour?samo_action=CONTENT`, `STATS`); `id` API и `CATCLAIM` сайта у одного предложения отличаются в позициях 135–138, оба принимаются.
- Динамику цены (окно сайта `STATS`) обычным поиском воспроизвести не удалось: месяц по отелю с `PARTITION_PRICE=63` дал 20 строк и другие даты, чем на графике сайта.
- Kompas обновился после 2026-10-08: в ценах появились `hotelCheckIn`, `hotelCheckOut`; `SearchTour_PRICES_COMPACT` теперь отвечает (раздел 8, пп. 1, 12, 17 устарели). У Crystal Bay `PRICES_COMPACT` с пустыми параметрами — 400, с настоящими не проверялся.
- Токен Crystal Bay теперь принимается с IP сервера: `SearchTour_TOWNFROMS` — 16 городов вылета; из Алматы (`1344`) и Бишкека (`2010`) одна страна — Вьетнам (`43`).
- Открыты токену Kompas: `FreightMonitor`, `Tickets`, `Services` (один тип — «Виза»), `Insures` (пусто), `Hotels` (5 стран), `HotelStopsale`, `TheBest`, `Currency`, `FreightChanges`, `Permissions`, `Partner` (кураторы, комиссии), `BankAccounts`, `Messages`, `Booking_GetStates`. Модуль не включён: `VisaSchedule`, `CheckPassport`, `Sale`, `Agencies`, `BonusManager`, `Favorites`.
- Права токена Kompas (`Permissions_GetPermissions`): `bron` 1, `bron_draftclaim` 1, `bron_calc` 1; Crystal Bay: `bron` 1, `bron_calc` 1, `bron_draftclaim` 0. Методы бронирования, создающие заявку, не вызывались.

### Как это используется (этап 9, часть 5)

- Все три метода спрашиваются по `CATCLAIM` одновременно, когда открывают детали предложения (`get_offer_details`, окно «Подробнее о туре» — `GET /api/offers/:id/contents`); ответ держится 10 минут в памяти процесса, в базе не хранится. Разбор — `apps/api/src/suppliers/samo/samo-offer-contents.ts`, живые образцы этой проверки — `apps/api/test/fixtures/samo/details/` (9 туров, ответы на мусорный `CATCLAIM` — `errors.json`).
- `SearchTour_PACKET`: `type` → вид строки (`freight` — перелёт, `hotel`, `insure` — страховка, `service` — по словам: «Трансфер», «Экскурсии», «Туркод» / «Tourcode», иначе услуга), `name`, `dateBeg`/`dateEnd`, `url` (только `https://`), `stopsale`. `id` не используется, `nameAlt` — запасное имя.
- `FreightMonitor_FREIGHTSBYPACKET`: два маршрута — туда и обратно; больше маршрутов (внутренний перелёт, пересадка отдельным маршрутом) — рейсы не называются, подтверждает менеджер. Один рейс в маршруте — это рейс. Несколько рейсов между одними аэропортами — рейсы одного дня на выбор (часть 5b): рейс туда — тот, чьё время вылета есть в `listTime` строки цены (`offers.raw.departureTimes`), если в `listTime` ровно одно время и оно совпало ровно с одним рейсом; иначе (несколько времён в `listTime`, ни одно не совпало), и всегда для рейса обратно (его времени в строке цены нет), рейс не называется, а отдаются варианты (`thereOptions`/`backOptions`; модели — `flight_there_options`/`flight_back_options`, менеджеру — под строкой «один из вариантов»); рейсы между разными аэропортами (пересадка) — ничего; один рейс дважды — один рейс; рейс — `name` (номер), `transportCompany`, `transportType`, `departure`/`arrival` (`port`, `portAlias` — код из трёх букв, `terminal`, `time`; `+1` — прилёт на следующий день), багаж класса `econom` и места (`yesplace`/`noplace`): места — блока монитора рейсов, у регулярного рейса продаваемой цены там `noplace` (GDS Алматы — Бангкок, KC932), поэтому клиенту и модели они не даются, только менеджеру. Строка `Регулярный` без времени — не рейс, города `GDS …` — не город (клиенту не показываются никогда); маршрут, где есть такая строка, не даёт рейсов вовсе (время и аэропорт пересадки ушли бы как вылет); багаж 0 — «не сказано». Форма `{direct, back}` (ответ на чужой `id`) тоже читается.
- `SearchTour_ADDITIONAL_SERVICES`: `CURRENCY` — `currencyKey` строки цены (EUR у Турции, USD у остальных образцов); услуги в валюте цены тура или в долларах (решение владельца 2026-11-17: «в долларах тоже можно»; доллары — как пришли, без цены в сомах: курса доллара к туру в евро нет), другая валюта (тенге) отбрасывается; цена — за весь состав (экскурсия в Каир 352 USD на двоих и 440 USD с ребёнком). `Required` → обязательная доплата; `Packet` (0 во всех образцах) не используется. `[]` и `""` — «нет данных»: у Crystal Bay `""` и на мусорный `CATCLAIM` — отличить нельзя.
- Строка цены: новые поля `hotelCheckIn`, `hotelCheckOut` (хранятся, только если не совпадают с `checkIn`/`checkOut` — GDS Алматы — Бангкок: вылет 20.12, заселение 21.12) и `currencyKey` (`offers.raw.currencyId`). `SearchTour_COMMISSIONS` и комиссии СПО не читаются (решение владельца 2026-11-17).
- Сбой любого метода пишется в журнал ошибок поставщика, как сбой любого запроса; клиенту — запасной вариант (состав по правилу владельца, время рейса — менеджер, доп. услуги — менеджер). Ответ, где упали все три запроса, не кэшируется (`unavailable`, в окне тура — «Повторить»), где упала часть — кэшируется на 1 минуту, а не на 10.

### Проверено после выкладки (этап 9, часть 5, 2026-11-17)

Образ `39ca673`, контейнеры `web` и `worker` здоровы, ошибок в журналах за 30 минут после выкладки — 0. Только читающие запросы.

- [x] `supplier-probe --contents 3`: Kompas (Алматы — Таиланд) — три тура, у каждого `items` 8, `there` 1, `back` 1, `extras` 9, 6 и 9, `failed` 0, 0,53–0,64 с на тур; Crystal Bay (Алматы — Вьетнам) — `items` 7, `there` 1, `back` 1, `extras` `null`, `failed` 0, 0,51–0,56 с. Код 0 у обоих.
- [x] Багаж — килограммы: окно сайта Kompas «Динамика цены, наличие мест» для тура-образца пишет «Багаж: 23кг», ручная кладь 5 кг; API для того же рейса `VSV 5202.` — `baggage: 23`, `baggageHand: 5`.
- [x] `ai-eval` живой моделью, диалоги ru-64…ru-67: 4 из 4 чистые, 16 запросов, доля кэша 0,87, медиана хода 5,8 с, самый долгий ход 11,7 с, около 0,005 USD.
- [x] `Required` и `Packet`: 17 туров Kompas десяти направлений (Алматы и Бишкек: Таиланд, ОАЭ, Турция, Египет, Вьетнам, Мальдивы), 53 услуги — у всех `Required: 0`, `Packet: 0`. Услуга с `Required: 1` не найдена; правило AI о ней остаётся непроверенным на живых данных.
- [x] Маршруты: у всех 17 туров ровно два маршрута. У трёх туров в маршруте два рейса — это **альтернативные рейсы одного дня, не пересадка** (Алматы — Шарм-эль-Шейх: `SM882` 10:15 и `VSV 5291` 10:50; Алматы — Фукуок: `VSV 5316` 00:05 и `VSV 5314` 23:20; Фукуок — Бишкек: `VSV 5259` 10:30 и `KA778` 15:00). Код по такому направлению отдавал «нет данных», второе направление называл. Перенос закрыт частью 5b: рейс туда выбирается по `listTime` строки цены (Алматы — Фукуок, строки с `00:05` — `VSV 5316`), иначе рейсы отдаются вариантами (Шарм-эль-Шейх с `10:15, 10:50`; обратный Фукуок — Бишкек); образцы — `apps/api/test/fixtures/samo/details/kompas.*.<N>.*`.
- [x] Валюта услуг: тур в USD — услуги в USD (50 из 50), тур в EUR (Турция) — услуги в EUR (3 из 3) при `CURRENCY` валюты тура.
- [ ] Не проверено: окно «Подробнее о туре» в админке и тестовый чат глазами (нужен вход в админку); совпадает ли рейс обратно у GDS-тура (`KC932`) с рейсом брони.

## 11. Размещения и подходящий вариант отеля для семьи (этап 9, часть 6, 2026-11-17)

Живые ответы Kompas и Crystal Bay: 4 направления × 8 составов, 50 отелей, 794 варианта (`PARTITION_PRICE=63` по отелю строки поиска; `apps/api/test/fixtures/samo/variants/`). Как поставщики пишут `htPlace`:

- **Все на местах взрослых** — мест детей `(a-b,99)` нет: `DBL`, `TRPL`, `3 PAX`, `4 PAX`, `DBL+EX.BED` (Crystal Bay), `DOUBLE+ADL(E-BED)`, `TRPL+ADL(E-BED)`, `DBL+2ADL(BUNK-BED)` (Kompas). Ребёнок посчитан взрослым (`adult` строки больше взрослых состава, `child` 0) — своё место есть.
- **Двое в номере** `1+1(…)` — ребёнок на втором основном месте (у Crystal Bay тот же номер как `DBL` дороже) — место есть.
- **Kompas** пишет пометку у каждого места ребёнка: `NO E-BED` и `ABF` — без своей кровати (`ABF` — завтрак ребёнку без кровати: в 19 из 19 номеров, где есть оба, дешевле `E-BED` того же номера, питания и рейса); `E-BED`, `BUNK-BED`, `SOFA-BED` — с кроватью; `2+2(2-11,99)E-BED(2-11,99)NO E-BED` — у второго нет. В Египте и Турции Kompas пометок не пишет (`2+1(2-5,99)`, `2+2(2-5,99)(6-11,99)`, `2+3(0-11,99)`) — неизвестно.
- **Crystal Bay** пишет доп. кровати всего номера в конце: `No EXB` — без доп. кровати (в 20 из 20 номеров, где есть оба, дешевле `1 EXB`), `1 EXB` — одна; одна на трёх детей — неизвестно.
- **Младенец** (до 2 лет) поставщиком не считается: `DBL`, `3 PAX` при 2 взрослых и ребёнке 1 года; `infant` 0 во всех строках.
- `childNoBed` не годится: он 1 и у `BUNK-BED`, и у `4+1(2-11,99)E-BED`, а у `ABF` — 1 в одном отеле и 0 в другом.

Как это используется: `suitable-variant.ts` (`childBedOf`, `chooseVariant`); для семьи (дети или от четырёх человек; семейный номер — только от двух детей) поиск AI изучает варианты 12 отелей короткого списка (`search.studyHotels`, `OfferStudy`, срок 6 с) и показывает в каждом подходящий: из вариантов с окном — со своим местом каждому ребёнку от 2 лет, от двух детей — семейный номер (`family`, `two bed`, `connect`, `suite`, `villa`), с детьми — с питанием; самый дешёвый вариант отеля модель получает как альтернативу (`room_choice.cheaper`). На образцах выбор меняется в 27 случаях из 83: Kompas, BAAN SS KARON, 2 взрослых и ребёнок 5 лет — `STANDARD ROOM / 2+1(0-9,99)NO E-BED` 2 348,77 → `FAMILY ROOM (KING+SINGLE BED) / TRPL` 2 496,56 USD; Crystal Bay, SK Boutique, дети 3 и 9 — `Superior Garden View / 2+2(…)No EXB` 2 682,30 → `FAMILY ROOM GARDEN VIEW / 4 PAX` 2 964,17 USD.

## 12. Цены отелей по списку id (этап 10, часть 2, 2026-11-18)

Живой случай владельца (Kompas, Бишкек — Турция, 24–31.12.2026, 6–8 ночей, 2 взрослых и ребёнок 6 лет; только читающие запросы при разборе на сервере):

- Обычный поиск (`PARTITION_PRICE=32`, `SORT=ASC`) — 4 страницы, 368 отелей; первая страница — 100 самых дешёвых (73 отеля Стамбула и дешёвые отели побережья). Дорогие отели (RIXOS, SPICE, TITANIC, MAXX ROYAL и т. п.) — на страницах 2–4.
- `SearchTour_PRICES` с `HOTELS=<42 id через запятую>` на те же даты и состав ответил одной страницей из 32 строк за один запрос: у 32 из 42 отелей есть цена; в строке — цена, номер, размещение, питание, наличие (`hotelAvailability`: `RRRR`, `NNNN` — без мест, такие строки поиск отбрасывает).
- Предел числа id и длины адреса в документации не указан. Наш предел — 100 id в запросе (`AGENCY_HOTELS_PER_REQUEST`): ровно страница Kompas при группировке 32; адрес длиннее примерно на 0,9 КБ (id по 5–6 цифр и `%2C`). Больше 42 id живьём не проверялось.
- Группировка: со списком id поиск отеля по датам (`find_hotel_tours`) спрашивает `PARTITION_PRICE=160` (самая дешёвая цена отеля на каждую дату), запрос отелей турфирмы — `32` (одна строка на отель за окно, `cheapestOfHotel`).
- Поставщик может прислать и другие отели — поиск оставляет только спрошенные id.

## 13. Регионы городов как направления и окна Нового года (этап 10, часть 3, 2026-11-18)

- Каждый город `SearchTour_TOWNS` имеет регион: `region`, `regionAlt`, `regionKey` (проверено на сервере координатором 2026-11-18, только чтение; живая фикстура `apps/api/test/fixtures/samo/kompas/SearchTour_TOWNS.json`). Регион — это город или курорт, районы и посёлки — его города: Kompas, Турция из Бишкека — Алания#46, Анталия#33 (Анталия, Демре, Кунду), Белек#44, Кемер#47 (Кемер, Бельдиби), Сиде#45, Стамбул#104 (Аксарай, Лалели, Султанахмет, Фатих, Таксим, Шишли и др. — 20+); ОАЭ — Abu Dhabi#67, Ajman#68, Dubai#66 (30+ районов), Fujairah#70, Ras Al Khaimah#71, Sharjah#65, Umm Al Quwain#72 (латиницей); Таиланд из Алматы — Бангкок#111, Као Лак#468, Краби#137, Паттайя#110, Пханг Нга#515, Пхукет#128, Районг#618, Хуа Хин#184; Египет — Дахаб#472, Шарм-эль-Шейх#160; Вьетнам из Алматы — Нячанг#117, Фантьет#119, Фукуок#124; Китай — о. Хайнань#113, Пекин#194, Чунцин#952; Малайзия — Куала Лумпур#23, Лангкави#25 и служебный «Экскурсионные туры#781»; Индонезия — Бали#21. Crystal Bay: Вьетнам — Фукуок#2256 (8 городов, названия иначе, чем у Kompas), Таиланд — Пхукет#1877 (один город). В строке цены `SearchTour_PRICES` региона нет — только `town`, `townKey`.
- Использование (этап 10, часть 3, задачи 7–10; решение владельца 2026-11-18 — «каждый город и курорт отдельно»): адаптер читает регион города (`samoNames`: русское — `region_name`, латинское — `region_latin_name`; нет имени или id — нет региона), синхронизация каталога пишет его в `supplier_resorts` (миграция 0054). Направление поиска AI (`search/ai-scope.ts`) — регион города предложения; регионы двух поставщиков с общим именем (русским — без регистра, `ё`, `ь`/`ъ`, «ия» = «я»; латинским; русским, записанным латиницей, — `latinKey`) — одно направление. Регион со словами «тур», «экскурс…», «круиз…», «комбинир…», «программ…» (и латинскими) — не место, без направления. Туры поставщика (`tour`) направление больше не определяют (так было в задачах 2–5 части: «TR: Стамбул из Бишкека (GDS)» и «TR: Анталия из Бишкека (…)» — два направления на всю Турцию).
- Страница поиска (`PARTITION_PRICE=32`) — самая дешёвая цена отеля за окно. В окне 24–31.12 на 6–8 ночей это вылет 24-го или 25-го на 6 ночей — возвращение до праздника. Поиск «на Новый год» спрашивает отдельно окно вылетов с 1 января минус `nights_from` по 31 декабря (у любого числа ночей запроса новогодняя ночь внутри поездки) и, если запас запросов позволяет два окна, — дни до него (их цена — «до праздника»). Вылеты после 31.12 не спрашиваются.

## 14. Время рейсов и потерянные дни (этап 10, часть 6, 2026-11-18)

- Время в `FreightMonitor_FREIGHTSBYPACKET` (`departure.time`, `arrival.time`, `+1`) — местное время аэропорта каждого конца. Проверено по живым ответам 2026-11-17 (`apps/api/test/fixtures/samo/details/`): Бишкек (UTC+6) 02:15 → Фукуок (UTC+7) 12:00 и обратно 13:00 → 21:05 — 8 ч 45 мин и 9 ч 05 мин; Алматы (UTC+5) 02:00 → Пхукет (UTC+7) 11:00 и обратно 12:20 → 18:00 — 7 ч и 7 ч 40 мин; Бишкек 04:15 → Шарджа (UTC+4) 06:55 и обратно 21:25 → 03:25+1 — 4 ч 40 мин и 4 ч. При времени одного пояса перелёты туда и обратно расходились бы на 2–3 часа.
- Прилёт туда и вылет обратно — оба по времени места отдыха, поэтому дни на месте считаются без часовых поясов (`apps/api/src/ai/flight-days.ts`): прилёт в 20:00 и позже или на следующий день — первый день отдыха теряется; вылет обратно раньше 10:00 — последний; дни отдыха — с первого непотерянного дня по последний, рядом — дни поездки (с дня вылета туда по день вылета обратно). При рейсах одного дня на выбор (`thereOptions`, `backOptions`) — только если верно для всех; рейс «Регулярный» без времени (GDS) — нет признака.
- Монитор рейсов — рейсы тура (`tourKey`) на дату и ночи; отель на них не влияет (так устроен SAMO; живых образцов двух отелей одного тура нет — проверить на сервере, перенос части 6). Поэтому список AI спрашивает `FREIGHTSBYPACKET` один раз — за первое предложение тура, который у большинства вариантов списка (`OfferContents.listFlights`, ключ — поставщик, город вылета, `tourKey`, дата, ночи, `listTime`), и переносит рейсы на все варианты этого ключа.

## 15. Расчёт брони через API: окончательная цена (проба 2026-12-01)

Поручение владельца 2026-12-01. Проба одноразовым скриптом на сервере, ключами поиска, только `Permissions_GetPermissions`, `Booking_Init` (`booking_type=packet`), `Booking_GetClaimInfo`, `Booking_GetServices`, `Booking_CalcClaim`. Данные туристов не передавались, `Booking_SaveClaim`, `Booking_UpdatePeople`, `Booking_SetService`, `Booking_SetFreight` и `Booking_Delete…` не вызывались. Voyager не трогали. Время проб - 30.11.2026 18:44-18:47 UTC (00:44-00:47 01.12 по Бишкеку).

### Вывод

- **Kompas: расчёт доступен**, но окончательную цену даёт только для туров на блочных (чартерных) рейсах. Для туров на GDS-рейсах расчёт приходит **без перелёта**.
- **Crystal Bay: расчёт недоступен.** `Booking_Init` отвечает: `Module does not exist or is not enabled: Booking;` (`error: 0`). Права ключа при этом `bron` 1, `bron_calc` 1, `bron_draftclaim` 0.

### Kompas: что отвечает

| Тур (2 взрослых, если не сказано иначе) | Рейс | Цена поиска | Обязательные доплаты | `Booking_CalcClaim.price` | Сошлось |
| --- | --- | --- | --- | --- | --- |
| Пхукет, 07.01, BAAN SS KARON | block | 2 744,73 USD | нет | 2 744,73 USD | да |
| Пхукет, 26.12, Sixteenth Naiyang | block | 2 153,86 USD | нет | 2 153,86 USD | да |
| Пхукет, 07.01, 2 взр. + ребёнок 5 лет, Lamai Apartment | block | 4 008,98 USD | нет | 4 008,98 USD | да |
| Пхукет, 26.12, Aochalong Villa | block | 2 223,30 USD | гала-ужин 178,57 USD | 2 401,87 USD | да: 2 223,30 + 178,57 |
| Фукуок, 14.01, Lucky Phu Quoc | block (Scat) | 1 885,68 USD | нет | 1 885,68 USD | да |
| Белек из Бишкека, 28.12, Innvista | GDS (Pegasus) | 1 865,66 EUR | гала-ужин 200 EUR | 1 151,66 EUR | нет: без перелёта |
| Белек, 28.12, Innvista, 1 взр. + ребёнок 9 лет | GDS | 1 572,02 EUR | гала-ужин 150 EUR | 899,02 EUR | нет: без перелёта |
| Паттайя, 27.12, Jardin Hotel | GDS (Air Astana) | 2 941,71 USD | нет | 248,71 USD | нет: без перелёта |

- Обязательную доплату поставщик прибавляет к расчёту сам: она уже стоит в черновике (`Booking_GetClaimInfo.services`, `Booking_GetServices`: `required: 1`, `selected: 1`).
- GDS-тур: в `Booking_GetClaimInfo` стоит `is_gds_freight: true` и нет списка `freights`; расчёт - наземная часть и обязательные доплаты. Чтобы получить цену с перелётом, нужны `Booking_GetFreights` и `Booking_SetFreight` - они меняют черновик и в пробу не входили. Блочный тур: `is_gds_freight: false`, `freights` заполнен (рейсы туда и обратно, время, класс).
- Поля `Booking_Init`: `claim_guid`, `is_cached` (повторный вызов с тем же `cat_claim` за несколько минут вернул тот же `claim_guid` и `is_cached: true`).
- Поля `Booking_GetClaimInfo`: `claim_guid`, `partner_id`, `partpass_id`, `tour_id`, `tour_name`, `checkin`, `is_gds_freight`, `peoples` (`key`, `type`: `ADL`/`CHD`), `hotels` (`id`, `name`, `room_name`, `htplace_name`, `meal_name`, даты), `freights` (нет у GDS), `services` (`offer_guid`, `name`, даты, `is_removable`), `insurances`.
- Поля `Booking_GetServices` (по услуге): `offer_guid`, `name`, `datebeg`, `dateend`, `packet` (1 - услуга входит в цену тура: трансфер, туркод; 0 - сверх цены), `price` (точная, с копейками: 178,57 там, где `SearchTour_ADDITIONAL_SERVICES` отдаёт округлённые 179), `currency_id`, `currency_alias`, `required`, `offered`, `selected`, `selected_peoples`, `allow_select_people`.
- Поля `Booking_CalcClaim`: `price` (число), `currency_id`, `currency_alias`, `commission`, `is_promo_applied`, `promo_sum`, `penalty_info` (`date`, `percent`, `sum`), `external_freight_*`, `messages`, `is_cached`. Комиссию не читаем и не храним (решение владельца 2026-12-01).
- Время цепочки `Booking_Init` → `Booking_GetClaimInfo` → `Booking_GetServices` → `Booking_CalcClaim`: 0,9-2,2 с (`Booking_Init` 0,2-1,0 с, расчёт 0,3-0,7 с).
- Валюта: `currency` расчёта - id валюты. У Kompas 1 - KZT, 2 - USD, 3 - EUR. Расчёт в любой из них.

### Валюта доплат в `SearchTour_ADDITIONAL_SERVICES` - найдено при пробе

Поиск Kompas вызывается с `CURRENCY=2`, а цену турецких туров отдаёт в EUR. `SearchTour_ADDITIONAL_SERVICES` с `CURRENCY=2` отдаёт доплату в USD (гала-ужин Innvista: 219 USD), с `CURRENCY=3` - в EUR (200 EUR), с `CURRENCY=1` - в тенге (102 000 KZT). Складывать доплату с ценой тура можно только в одной валюте: доплаты надо спрашивать в валюте цены (по её названию), а не по `currencyId` запроса.

### Что значит `Packet`

В `Booking_GetServices`: `packet: 1` - услуга из состава тура, её цена уже в цене тура (трансфер, туркод); `packet: 0` - услуга сверх цены тура. В `SearchTour_ADDITIONAL_SERVICES` у всех услуг `Packet: 0` - там только то, что сверх цены.

### Не проверено

- Виден ли черновик в кабинете турфирмы и сколько он живёт. Черновики пробы у Kompas: 00:44-00:47 01.12.2026 по Бишкеку, туры из таблицы выше - спросить сотрудника.
- Сверка с кнопкой «Пересчитать» на сайте Kompas на тех же турах.
- Цена GDS-тура с перелётом через `Booking_GetFreights` → `Booking_SetFreight` (нужно отдельное разрешение владельца: метод меняет черновик).

### Что запросить у поставщиков (пишет владелец)

- Crystal Bay: включить ключу модуль `Booking` (`Booking_Init` с `booking_type=packet`, `Booking_GetClaimInfo`, `Booking_GetServices`, `Booking_CalcClaim`) - только расчёт, без бронирования.
- Kompas: как получить через API цену тура на GDS-рейсе с перелётом без изменения черновика.

## 16. Рейсы тура: что отдаёт монитор и бронирование (проба 2026-12-01, этап 10, часть 51)

Поручение владельца 2026-12-01: «нужно всегда корректно отвечать по доп вопросам как еда в самолете, вес, время и т.д. просмотри документацию api чтобы правильно получить всю возможную информацию». Проба координатора с сервера ключом Kompas, только чтение и черновик без сохранения: `FreightMonitor_FREIGHTSBYPACKET`, `SearchTour_PACKET`, `Booking_Init` (`booking_type=packet`), `Booking_GetClaimInfo`, `Booking_GetFreights`, `Booking_CalcClaim`. Тур-образец: Бишкек → ОАЭ, 14.12.2026, 6 ночей, 2 взрослых, Al Seef Hotel; туры «AE: Шарджа из Бишкека (Air Arabia)» (блочный) и «AE: Дубай из Бишкека (GDS: Flydubai)». Документация метода — `docs/discovery/samo-wiki/pages/booking/getfreights.txt`. Образцы — `apps/api/test/fixtures/samo/charges/*.Booking_GetFreights*.json`.

### Монитор рейсов

| Тур | Что приходит |
| --- | --- |
| Блочный (Air Arabia) | `G9313*` / `G9312*`, `transportCompany` «AIR ARABIA PJSC SHARJAH», `transportType` «AIRBUS-320», 04:15 → 06:55 и 21:25 → `03:25+1`, BSZ/SHJ (`portAlias`), класс `econom`: места (`yesnoplace`, `placeTotal: 5`), багаж 20, ручная кладь 10 |
| GDS (Flydubai) | заглушка `name: "Регулярный"`, `transportType`, время и аэропорты пустые — как в разделе 10 |

`SearchTour_PACKET` у обоих: строки `freight` «Бишкек -> Dubai, ECONOM» без рейса и времени.

### `Booking_GetFreights`

- GET, параметр `claim_guid` черновика (после `Booking_Init` и `Booking_GetClaimInfo`); второй `Booking_Init` не нужен. Черновик не меняется.
- GDS-тур: `Booking_GetClaimInfo` — `is_gds_freight: true`, `freights: null`. Первый `Booking_GetFreights` сразу после него ответил `{"Booking_GetFreights":{"error":5000051,"action":"Booking_GetFreights","message":"GDS flights search in progress"}}` (HTTP 200) — поставщик ищет рейсы; в другой пробе ответ пришёл сразу. Затем — объект `offer_guid → [рейсы]`: у каждого предложения рейсы туда (`route_index` 0) и обратно (1). Пришло два предложения с одними рейсами: `FZ 1690` 14.12 05:55 BSZ → 08:55 DXB и `FZ 1689` 20.12 22:25 DXB → 04:55 BSZ (`dateend` 21.12), `class_name: "ECONOMY"`, `is_cached: 0` — тарифы в ответе не различить.
- Поля рейса: `claim_guid`, `offer_guid`, `id`, `guid`, `name` (номер рейса), `datebeg`, `src_time`, `src_town_name`, `src_port_name`, `src_port_alias`, `class_name`, `dateend`, `trg_time`, `trg_town_name`, `trg_port_name`, `trg_port_alias`, `allowed_peoples`, `route_index`, `is_cached`. У GDS город — код аэропорта (`src_town_name: "BSZ"`).
- Блочный тур: по ключу на рейс (`G9313*` route 0, `G9312*` route 1), города по-русски/по-латински; `dateend` обратного рейса — день вылета, хотя прилёт на следующий (монитор: `03:25+1`) — для блочного тура время берётся из монитора.
- **Нет:** авиакомпании (только код в номере: FZ), самолёта, мест, багажа, питания на борту. Багаж регулярного рейса и питание на борту — у менеджера (питание у обеих авиакомпаний зависит от тарифа билета).
- `Booking_CalcClaim` после `Booking_GetFreights` по-прежнему без перелёта (раздел 15): 285,40 USD при цене поиска 1 415,40 USD. Цену с перелётом дал бы только выбор рейса в черновике — методы, меняющие черновик, не вызываются.

### Как это используется (этап 10, часть 51)

- `SamoAdapter.calcOffer(…, flights: true)`: тур с `is_gds_freight: true` — цена расчёта не спрашивается; на том же `claim_guid` — `Booking_GetFreights`, при `5000051` снова каждые 1,5 с, не дольше 8 с от первого вопроса; другой сбой или предел — рейсов нет (подтвердит менеджер), без ошибки. Транспорт `Booking_*` сам не повторяет (часть 44). Разбор — `readDraftFlights` (`samo-offer-contents.ts`): пути туда и обратно по `route_index` и порядку вылета; несколько рейсов пути — пересадка; одинаковые пути разных предложений — один; разные пути из одного рейса — варианты одного дня; разные пересадки — ничего.
- `get_offer_details` просит рейсы черновика, только когда монитор не назвал рейс туда или обратно; сторона, о которой монитор молчит, берётся из черновика, модель получает `flight_note` («регулярного расписания на сейчас, окончательно подтвердит менеджер; багаж — менеджер»). Список клиенту время таких рейсов не получает. Заявка рейсы не ждёт.
- Модели у каждого рейса: `aircraft` (`transportType` монитора), `duration` — время в пути по часовым поясам аэропортов на дату рейса (`apps/api/src/ai/flight-duration.ts`: справочник IATA → зона IANA, `BSZ` — Манас; аэропорта нет в справочнике — длительности нет), `connection` у рейса перед пересадкой. Сверено с разделом 14; FZ 1690 — 5 ч, FZ 1689 — 4 ч 30 мин.

## 17. Цена GDS-тура с выбранным рейсом: `Booking_SetFreight` (проба 2026-12-07, этап 10, часть 60)

Поручение владельца 2026-12-07 («когда перелёты идут через GDS … в конце есть кнопка "Пересчитать". Можно ли делать пересчёт и уже отдавать конечную сумму?»), `Booking_SetFreight` разрешён владельцем. Проба координатора одноразовым скриптом на сервере, ключом Kompas: `Booking_Init` (`cat_claim`, `booking_type=packet`) → `Booking_CalcClaim` (без перелёта) → `Booking_GetFreights` (повтор при `5000051`) → по каждому предложению `Booking_SetFreight` → `Booking_CalcClaim` → в конце `Booking_GetClaimInfo`. Туристы не передавались, `Booking_SaveClaim`, `Booking_UpdatePeople`, `Booking_SetService` и удаление не вызывались, токен и комиссия в выводе скрыты.

### `Booking_SetFreight`

- POST, параметры — **JSON-телом** `{"claim_guid": …, "offer_guid": …}` (не в адресе), как в документации (`docs/discovery/samo-wiki/pages/booking/setfreight.txt`). Ответ `{"Booking_SetFreight":{"success":1}}`, 0,2–1,2 с.
- После него `Booking_CalcClaim` того же черновика даёт цену **с перелётом** (1,9–10,6 с), в ответе `external_freight_error: 0` и `external_freight_message` — текст о перелёте. `Booking_GetClaimInfo` после выбора: `freights` заполнен рейсами предложения.

### Цены

| Тур | Цена поиска | Расчёт без рейса | Расчёт с рейсом |
| --- | --- | --- | --- |
| Дубай из Бишкека, Flydubai, 14.12, 6 ночей, 2 взр., Al Seef Hotel, RO | 1 445,40 USD | 285,40 | предложение 1 (FZ 1690 / FZ 1689, 30 кг): 1 509,54; предложение 2 (те же рейсы, 20 кг): 1 405,18 |
| Анталия из Бишкека, Pegasus, 10.01, 7 ночей, 2 взр. + ребёнок 6, Kemer Star Hotel, RO | 1 569,24 EUR | 287,24 | 1 806,36 (одно предложение: туда PC 707 двумя строками, обратно PC 708 22:15 и PC 706 00:10) |
| Анталия/Белек из Бишкека, Pegasus, 28.12, 6 ночей, 2 взр., Prenses Sealine Beach, RO | 1 558,96 EUR | 334,96 | 1 548,26 (PC 709 / PC 706 и PC 708) |
| Паттайя из Алматы, Air Astana GDS +1, 15.01, 7 ночей, 2 взр., Sunday Grand Jomtien, BB | 1 881,60 USD | 207,60 | 1 882,06 (KC 8131 / KC 8132, «Тариф: Basic», «Перевозка багажа за дополнительную плату») |

Обязательных доплат у этих туров не было. Время всей цепочки — 7,3–14,9 с (`Booking_Init` 0,2–1,2 с, `Booking_GetFreights` с ожиданием 1,8–4,3 с).

### Что видно

- Предложения с одними и теми же рейсами различаются тарифом (багаж 30 или 20 кг) и ценой; различить их можно только после выбора и расчёта — по `external_freight_message`.
- Текст `external_freight_message`: у Flydubai — «<b>Time-limit: 07.12.2026 23:59</b> Может быть сокращен по усмотрению авиакомпании … Рейсы: 14.12.2026 FZ 1690 (BSZ 05:55 - DXB 08:55) 30kg …»; у Pegasus и Air Astana — «Найден перелет на 2 Взр(12-99)+1 Реб(2-11.99) … Таймлимит: … Возврат: Нет информации по возврату билета … Багаж: Включена перевозка 20 кг багажа на пассажира … Тариф: Basic». «Time-limit»/«Таймлимит» — срок тарифа у авиакомпании, клиенту не показывается.
- Расчёт с рейсом может сильно отличаться от цены поиска (Анталия +237 EUR): цена списка GDS-тура неточна.
- В одном предложении бывает несколько строк на сторону: один рейс дважды (PC 707) или разные рейсы одного дня (PC 708 и PC 706) — это не пересадка и не разные предложения.

### Как это используется (этап 10, часть 60)

- Выключатель «Считать цену регулярных рейсов» (`search.bookingCalcGds`, по умолчанию **выключен**) — вместе с `search.bookingCalc`. Выключен — как часть 51: рейсы читаются, цена поиска.
- `SamoAdapter.calcOffer(…, gdsPrice: true)`: после `Booking_GetFreights` предложения по порядку ответа, не больше трёх, по одному: `Booking_SetFreight` → `Booking_CalcClaim`; следующее не начинается позже 9 с от начала черновика. Цена берётся, только если `external_freight_error` = 0 и текст о перелёте есть; иначе или при сбое выбора/расчёта следующие предложения не спрашиваются (в черновике может остаться рейс предыдущего). Клиенту — самое дешёвое предложение с его рейсами, багажом и тарифом из текста; остальные — строкой «есть другие рейсы или тарифы, цена от … до …». Ни одного — цена поиска (причина `gds`).
- `get_offer_details` и заявка ждут расчёт 20 с; не успел — цена поиска с причиной «расчёт поставщика не получен». Расчёт GDS-тура хранится 5 минут (чартерный — 10), при заявке спрашивается заново; одновременные вопросы об одном варианте ждут один расчёт. Каждый расчёт пишет в журнал строку `the price of a scheduled flight was asked` (поставщик, исход, время, `gdsPricesToday` — число за сутки UTC), без данных клиента.

### Не проверено (за владельцем)

- Совпадает ли расчёт с кнопкой «Пересчитать» на сайте Kompas на турах из таблицы (рейсы — там же).
- Держит ли выбор рейса места у авиакомпании (в тексте есть «Time-limit», но бронь по документации создаёт только `Booking_SaveClaim`) и виден ли такой черновик в кабинете турфирмы.
