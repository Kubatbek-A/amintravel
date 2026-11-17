# SearchTour — поиск пакетных туров: справочники для формы поиска и сам поиск цен

Страниц: 24. Исходники: `pages/searchtour/`.

## Коротко

- Раздел даёт всё для формы «поиск тура»: 21 метод-справочник (города вылета, страны, туры, отели, даты, ночи, валюты и т. д.), один сборный метод `SearchTour_ALL` и два метода поиска цен: `SearchTour_PRICES` (пример ответа в XML) и `SearchTour_PRICES_COMPACT` (с версии 2026.02, пример ответа в JSON, названия вынесены в общий блок `extendedInfo`).
- Порядок из ссылок между страницами: `SearchTour_TOWNFROMS` (без параметров) → `SearchTour_STATES` (нужен `TOWNFROMINC`) → остальные справочники (почти всем обязательны `TOWNFROMINC` + `STATEINC`) → `SearchTour_PRICES`. Отдельной страницы-сценария в разделе нет, это ⚠ вывод из ссылок в описаниях параметров.
- Поиск цен требует: страну, город вылета, даты (диапазон или список), ночи (диапазон или список), взрослых, детей (и возрасты, если дети есть), валюту, номер страницы.
- Постраничность: параметр `PRICEPAGE` (пусто = 1). Сколько страниц всего — видно только в JSON-ответе `SearchTour_PRICES_COMPACT` (`pager.current`, `pager.total`). Размер страницы нигде не назван.
- Группировка: по умолчанию `PARTITION_PRICE` = 32 (одна минимальная цена на отель). У сгруппированной цены `grouped` = 1; чтобы раскрыть группу, нужен второй запрос с `CATCLAIM` + `HOTELS`.
- Двухступенчатый поиск (`DYN_SEPARATE=1`): сначала локальные туры и `searchKey`, потом опрос `SearchHotel_SEARCH_PRICE_CHECK`, потом второй запрос цен с `EXTERNAL_SEARCH_ID` — только туры внешних поставщиков. В `EXTERNAL_SEARCH_ID` символ `#` надо заменить на `%23`.
- Обозначения наличия мест (рейсы и отели): `Y` — есть, `N` — нет, `F` — мало, `R` — по запросу.
- Во всех примерах параметры запроса показаны как XML `<data>…</data>`. Адрес вызова виден только в одном примере (см. `SearchTour_PRICES`, двухступенчатый поиск): `.../export/default.php?action=<метод>&samo_action=api&type=xml&oauth_token={TOKEN}&version=1.0&…`.

### Откуда брать значения параметров (зависимости справочников)

| Параметр | Откуда значение (как сказано на страницах) |
|---|---|
| `TOWNFROMINC` | `id` из `SearchTour_TOWNFROMS` |
| `STATEINC` | `id` из `SearchTour_STATES` (ему нужен `TOWNFROMINC`) |
| `FREIGHTTYPE` | `id` из `SearchTour_FREIGHTTYPE` |
| `TOURTYPE` | `id` из `SearchTour_TOUR_TYPES` |
| `TOURGROUP` | `id` из `SearchTour_TOUR_GROUPS` |
| `TOURS` | `id` из `SearchTour_TOURS` |
| `PRODUCTTYPE` | `id` из `SearchTour_PRODUCT_TYPES` |
| `PROGRAMGROUPINC` | `id` из `SearchTour_PROGRAM_GROUPS` (сказано только в `programs.txt`) |
| `PROGRAMINC` | источник нигде не назван; ⚠ вывод: `id` из `SearchTour_PROGRAMS` |
| `TOWNS` | `id` из `SearchTour_TOWNS` (сказано в `checkin.txt`) |
| `HOTELTYPES` | `id` из `SearchTour_HOTEL_TYPES` (сказано в `checkin.txt`) |
| `HOTELS` | `id` из `SearchTour_HOTELS` (сказано в `checkin.txt`) |
| `HOTEL` (в `SearchTour_TOWNFROMSBYHOTEL`) | `id` из `SearchTour_HOTELS` |
| `STARS` | «группа категорий отеля»; источник не назван; ⚠ вывод: `id` из `SearchTour_STARS` (он возвращает группы категорий) |
| `MEALS` | «группа питаний»; источник не назван; ⚠ вывод: `id` из `SearchTour_MEALS` |
| `ROOMS` | «группа номеров»; источник не назван; ⚠ вывод: `id` из `SearchTour_ROOMS` |
| `ROOMINC` | «идентификатор номера»; источник не назван |
| `CURRENCY` | источник не назван; ⚠ вывод: `id` из `SearchTour_CURRENCIES` |
| `CHECKIN_BEG` / `CHECKIN_END` / `CHECKIN_LIST` | допустимые даты — из `SearchTour_CHECKIN` (⚠ вывод, ссылки нет) |
| `NIGHTS_FROM` / `NIGHTS_TILL` / `NIGHTS_LIST` | допустимые ночи — из `SearchTour_NIGHTS` (⚠ вывод, ссылки нет) |
| `CATCLAIM` | `id` найденной цены, у которой `grouped` = 1 |
| `EXTERNAL_SEARCH_ID` | `searchKey` из ответа первого поиска цен |

## Методы

| Метод (`action`) | Что делает | Файл |
|---|---|---|
| `SearchTour_TOWNFROMS` | Города вылета, на которые рассчитаны цены | `pages/searchtour/townfroms.txt` |
| `SearchTour_TOWNFROMSBYHOTEL` | Города отправления, из которых есть готовые туры с указанной гостиницей | `pages/searchtour/townfromsbyhotel.txt` |
| `SearchTour_STATES` | Страны пребывания для туров из выбранного города | `pages/searchtour/states.txt` |
| `SearchTour_FREIGHTTYPE` | Типы транспорта (любой / чартер / регулярный) | `pages/searchtour/freighttype.txt` |
| `SearchTour_PRODUCT_TYPES` | Типы продукта (все / статика / динамика) | `pages/searchtour/product_types.txt` |
| `SearchTour_TOUR_TYPES` | Типы тура со списком туров каждого типа | `pages/searchtour/tour_types.txt` |
| `SearchTour_TOUR_GROUPS` | Группы туров со списком туров каждой группы | `pages/searchtour/tour_groups.txt` |
| `SearchTour_TOURS` | Доступные туры | `pages/searchtour/tours.txt` |
| `SearchTour_PROGRAM_GROUPS` | Группы типов программ (описание на странице пустое) | `pages/searchtour/program_groups.txt` |
| `SearchTour_PROGRAMS` | Типы программ | `pages/searchtour/programs.txt` |
| `SearchTour_TOWNS` | Города (курорты) с регионом и районами | `pages/searchtour/towns.txt` |
| `SearchTour_STARS` | Группы категорий гостиниц | `pages/searchtour/stars.txt` |
| `SearchTour_HOTEL_TYPES` | Типы (атрибуты) отелей (описание на странице пустое) | `pages/searchtour/hotel_types.txt` |
| `SearchTour_HOTELS` | Гостиницы, доступные для тура, с основной информацией | `pages/searchtour/hotels.txt` |
| `SearchTour_MEALS` | Группы питаний | `pages/searchtour/meals.txt` |
| `SearchTour_ROOMS` | Группы номеров | `pages/searchtour/rooms.txt` |
| `SearchTour_CHECKIN` | Доступные даты начала тура со статусом мест на каждую дату | `pages/searchtour/checkin.txt` |
| `SearchTour_NIGHTS` | Возможное число ночей | `pages/searchtour/nights.txt` |
| `SearchTour_ADULT` | Число взрослых по умолчанию | `pages/searchtour/adult.txt` |
| `SearchTour_CHILD` | Число детей по умолчанию | `pages/searchtour/child.txt` |
| `SearchTour_CURRENCIES` | Валюты и курсы | `pages/searchtour/currencies.txt` |
| `SearchTour_ALL` | Все данные формы поиска одним ответом | `pages/searchtour/all.txt` |
| `SearchTour_PRICES` | Поиск цен (туров) | `pages/searchtour/prices.txt` |
| `SearchTour_PRICES_COMPACT` | Тот же поиск, компактный ответ со словарями `extendedInfo` (с 2026.02) | `pages/searchtour/prices_compact.txt` |
| `SearchHotel_SEARCH_PRICE_CHECK` | Проверка готовности внешних туров (описан только внутри страниц цен) | `pages/searchtour/prices.txt`, `pages/searchtour/prices_compact.txt` |

## Подробно

### `SearchTour_TOWNFROMS` — города вылета

- **Файл:** `pages/searchtour/townfroms.txt`
- **Запрос:** параметров нет (пример: пустой `<data/>`).
- **Ответ:** `items` → `item`: `id`, `name`, `stateFromKey`, `stateFromName` (поля на странице не расшифрованы).
- **Ошибки и ограничения:** на странице не сказано.
- **Примеры на странице:** XML-запрос, XML-ответ.
- **Связано:** на странице ссылок нет; `id` отсюда нужен почти всем методам как `TOWNFROMINC`.

### `SearchTour_TOWNFROMSBYHOTEL` — города отправления для гостиницы

- **Файл:** `pages/searchtour/townfromsbyhotel.txt`
- **Запрос:** `HOTEL` (обязательный) — идентификатор гостиницы, `id` из `SearchTour_HOTELS`.
- **Ответ:** `items` → `item`: `TownInc`, `TownName` (не расшифрованы; имена другие, чем в `SearchTour_TOWNFROMS`).
- **Ошибки и ограничения:** доступен с версии 2025.09.
- **Примеры на странице:** XML-запрос, XML-ответ.
- **Связано:** `SearchTour_HOTELS`.

### `SearchTour_STATES` — страны пребывания

- **Файл:** `pages/searchtour/states.txt`
- **Запрос:** `TOWNFROMINC` (обязательный) — город начала тура, `id` из `SearchTour_TOWNFROMS`.
- **Ответ:** `items` → `item`: `id`, `name`, `stateISO` (в примере числовой код: 764, 792), `stateISO3` (с 2024.08, буквенный код: THA, TUR), `restrict` (с 2021.03, ограничения на въезд: 0 — нет, 1 — границы закрыты, 2 — ожидается открытие; в примере бывает пустым).
- **Ошибки и ограничения:** на странице не сказано.
- **Примеры на странице:** XML-запрос, XML-ответ.
- **Связано:** `SearchTour_TOWNFROMS`.

### `SearchTour_FREIGHTTYPE` — типы транспорта

- **Файл:** `pages/searchtour/freighttype.txt`
- **Запрос:** `TOWNFROMINC` (обязательный) — `id` из `SearchTour_TOWNFROMS`; `STATEINC` (обязательный) — `id` из `SearchTour_STATES`; `TOURTYPE` (необязательный) — `id` из `SearchTour_TOUR_TYPES`.
- **Ответ:** `items` → `item`: `id`, `name`. В примере: 0 — Любой, 1 — Чартер, 2 — Регулярный.
- **Ошибки и ограничения:** доступен с версии 2021.05.
- **Примеры на странице:** XML-запрос, XML-ответ.
- **Связано:** `SearchTour_TOWNFROMS`, `SearchTour_STATES`, `SearchTour_TOUR_TYPES`.

### `SearchTour_PRODUCT_TYPES` — типы продукта

- **Файл:** `pages/searchtour/product_types.txt`
- **Запрос:** `TOWNFROMINC` (обязательность не сказана) — `id` из `SearchTour_TOWNFROMS`; `STATEINC` (обязательность не сказана) — `id` из `SearchTour_STATES`. На этой странице нет ни жирного выделения, ни фразы про него.
- **Ответ:** `items` → `item`: `id`, `name`, `selected`. В примере: 0 — Все, 1 — Статика (`selected` = 1), 2 — Динамика.
- **Ошибки и ограничения:** доступен с версии 2024.08. Описание метода пустое.
- **Примеры на странице:** XML-запрос, XML-ответ.
- **Связано:** `SearchTour_TOWNFROMS`, `SearchTour_STATES`.

### `SearchTour_TOUR_TYPES` — типы тура

- **Файл:** `pages/searchtour/tour_types.txt`
- **Запрос:** `TOWNFROMINC` (обязательный) — `id` из `SearchTour_TOWNFROMS`; `STATEINC` (обязательный) — `id` из `SearchTour_STATES`; `FREIGHTTYPE` (необязательный, с 2021.05) — `id` из `SearchTour_FREIGHTTYPE`.
- **Ответ:** `items` → `item`: `id`, `name`, `tours` → `tour` (идентификаторы туров этого типа).
- **Ошибки и ограничения:** на странице не сказано.
- **Примеры на странице:** XML-запрос, XML-ответ.
- **Связано:** `SearchTour_TOWNFROMS`, `SearchTour_STATES`, `SearchTour_FREIGHTTYPE`.

### `SearchTour_TOUR_GROUPS` — группы туров

- **Файл:** `pages/searchtour/tour_groups.txt`
- **Запрос:** `TOWNFROMINC` (обязательный) — `id` из `SearchTour_TOWNFROMS`; `STATEINC` (обязательный) — `id` из `SearchTour_STATES`; `FREIGHTTYPE` (необязательный, с 2021.05) — `id` из `SearchTour_FREIGHTTYPE`; `TOURTYPE` (необязательный) — `id` из `SearchTour_TOUR_TYPES`.
- **Ответ:** `items` → `item`: `id`, `name`, `tours` → `tour` (идентификаторы туров группы).
- **Ошибки и ограничения:** доступен с версии 2020.11.
- **Примеры на странице:** XML-запрос, XML-ответ.
- **Связано:** `SearchTour_TOWNFROMS`, `SearchTour_STATES`, `SearchTour_FREIGHTTYPE`, `SearchTour_TOUR_TYPES`.

### `SearchTour_TOURS` — доступные туры

- **Файл:** `pages/searchtour/tours.txt`
- **Запрос:** `TOWNFROMINC` (обязательный) — `id` из `SearchTour_TOWNFROMS`; `STATEINC` (обязательный) — `id` из `SearchTour_STATES`; `FREIGHTTYPE` (необязательный, с 2021.05); `TOURTYPE` (необязательный) — `id` из `SearchTour_TOUR_TYPES`; `TOURGROUP` (необязательный, с 2020.11) — `id` из `SearchTour_TOUR_GROUPS`; `PRODUCTTYPE` (необязательный, с 2024.08) — `id` из `SearchTour_PRODUCT_TYPES`.
- **Ответ:** `items` → `item`: `id`, `name`, `type`, `typeKey`, `partner`, `partnerKey`, `withRegularFreight` (1 — возможен заказ регулярных рейсов, с 2019.08), `gdsTransport` (1 — возможен заказ регулярных рейсов, с 2020.02), `gdsHotel` (1 — возможен заказ гостиниц в ГДС, с 2020.02), `url` (с 2020.02), `groups` → `group` (в какие группы туров входит тур, с 2020.11).
- **Ошибки и ограничения:** на странице не сказано.
- **Примеры на странице:** XML-запрос, XML-ответ.
- **Связано:** `SearchTour_TOWNFROMS`, `SearchTour_STATES`, `SearchTour_FREIGHTTYPE`, `SearchTour_TOUR_TYPES`, `SearchTour_TOUR_GROUPS`, `SearchTour_PRODUCT_TYPES`.

### `SearchTour_PROGRAM_GROUPS` — группы типов программ

- **Файл:** `pages/searchtour/program_groups.txt`
- **Запрос:** `TOWNFROMINC` (обязательный) — `id` из `SearchTour_TOWNFROMS`; `STATEINC` (обязательный) — `id` из `SearchTour_STATES`; `FREIGHTTYPE` (необязательный, с 2021.05); `TOURTYPE` (необязательный); `TOURGROUP` (необязательный, с 2020.11); `TOURS` (необязательный) — `id` из `SearchTour_TOURS`, несколько через запятую; `PRODUCTTYPE` (необязательный, с 2024.08).
- **Ответ:** `items` → `item`: `id`, `name`.
- **Ошибки и ограничения:** на странице не сказано. Описание метода пустое.
- **Примеры на странице:** XML-запрос, XML-ответ.
- **Связано:** `SearchTour_TOWNFROMS`, `SearchTour_STATES`, `SearchTour_FREIGHTTYPE`, `SearchTour_TOUR_TYPES`, `SearchTour_TOUR_GROUPS`, `SearchTour_TOURS`, `SearchTour_PRODUCT_TYPES`.

### `SearchTour_PROGRAMS` — типы программ

- **Файл:** `pages/searchtour/programs.txt`
- **Запрос:** `TOWNFROMINC` (обязательный); `STATEINC` (обязательный); `FREIGHTTYPE` (необязательный, с 2021.05); `TOURTYPE` (необязательный); `TOURGROUP` (необязательный, с 2020.11); `TOURS` (необязательный), несколько через запятую; `PROGRAMGROUPINC` (необязательный) — `id` из `SearchTour_PROGRAM_GROUPS`; `PRODUCTTYPE` (необязательный, с 2024.08); `HOTELINC` (необязательный, с 2026.09) — идентификатор гостиницы.
- **Ответ:** `items` → `item`: `id`, `name`, `promo` (принадлежность программы к PROMO).
- **Ошибки и ограничения:** на странице не сказано.
- **Примеры на странице:** XML-запрос, XML-ответ.
- **Связано:** `SearchTour_TOWNFROMS`, `SearchTour_STATES`, `SearchTour_FREIGHTTYPE`, `SearchTour_TOUR_TYPES`, `SearchTour_TOUR_GROUPS`, `SearchTour_TOURS`, `SearchTour_PROGRAM_GROUPS`, `SearchTour_PRODUCT_TYPES`.

### `SearchTour_TOWNS` — города проживания

- **Файл:** `pages/searchtour/towns.txt`
- **Запрос:** `STATEINC` (обязательный) — страна; `TOWNFROMINC` (обязательный) — город вылета; `FREIGHTTYPE` (необязательный, с 2021.05); `TOURTYPE` (необязательный); `TOURGROUP` (необязательный, с 2020.11); `TOURS` (необязательный), несколько через запятую; `PROGRAMGROUPINC` (необязательный); `PROGRAMINC` (необязательный); `PRODUCTTYPE` (необязательный, с 2024.08).
- **Ответ:** `items` → `item`: `id`, `name`, `nameAlt`, `region`, `regionAlt`, `regionKey`, `districts` → `items` → `item`: `districtKey`, `districtName`, `districtSelected`. Поля на странице не расшифрованы; `districts` бывает пустым.
- **Ошибки и ограничения:** на странице не сказано.
- **Примеры на странице:** XML-запрос, XML-ответ.
- **Связано:** `SearchTour_FREIGHTTYPE`, `SearchTour_TOUR_TYPES`, `SearchTour_TOUR_GROUPS`, `SearchTour_TOURS`, `SearchTour_PRODUCT_TYPES`.

### `SearchTour_STARS` — группы категорий гостиниц

- **Файл:** `pages/searchtour/stars.txt`
- **Запрос:** `STATEINC` (обязательный); `TOWNFROMINC` (обязательный); `PRODUCTTYPE` (необязательный, с 2024.08) — `id` из `SearchTour_PRODUCT_TYPES`.
- **Ответ:** `items` → `item`: `id`, `name`, `nameAlt`, `selected`.
- **Ошибки и ограничения:** на странице не сказано.
- **Примеры на странице:** XML-запрос, XML-ответ.
- **Связано:** `SearchTour_PRODUCT_TYPES`. На эти группы ссылается поле `starGroupList` в `SearchTour_HOTELS`.

### `SearchTour_HOTEL_TYPES` — типы отелей

- **Файл:** `pages/searchtour/hotel_types.txt`
- **Запрос:** `STATEINC` (обязательный); `TOWNFROMINC` (обязательный); `FREIGHTTYPE` (необязательный, с 2021.05); `TOURTYPE` (необязательный); `TOURGROUP` (необязательный, с 2020.11); `TOURS` (необязательный), несколько через запятую; `PROGRAMGROUPINC` (необязательный); `PROGRAMINC` (необязательный).
- **Ответ:** `items` → `item`: `id` — идентификатор типа отеля, `name` — название, `icon` — путь к иконке, `selected` (не расшифрован).
- **Ошибки и ограничения:** на странице не сказано. Описание метода пустое.
- **Примеры на странице:** XML-запрос, XML-ответ.
- **Связано:** `SearchTour_FREIGHTTYPE`, `SearchTour_TOUR_TYPES`, `SearchTour_TOUR_GROUPS`, `SearchTour_TOURS`. На эти типы ссылается поле `typeList` в `SearchTour_HOTELS`.

### `SearchTour_HOTELS` — гостиницы

- **Файл:** `pages/searchtour/hotels.txt`
- **Запрос:** `STATEINC` (обязательный); `TOWNFROMINC` (обязательный); `FREIGHTTYPE` (необязательный, с 2021.05); `TOURTYPE` (необязательный); `TOURGROUP` (необязательный, с 2020.11); `TOURS` (необязательный), несколько через запятую; `PROGRAMGROUPINC` (необязательный); `PROGRAMINC` (необязательный); `PRODUCTTYPE` (необязательный, с 2024.08).
- **Ответ:** `items` → `item`: `id` — идентификатор отеля; `name` — название по-латински; `nameAlt` — по-русски; `townKey` — город отеля; `star` / `starAlt` — название категории по-латински / по-русски; `starKey` — идентификатор категории; `starGroupList` — идентификаторы групп категорий (см. `SearchTour_STARS`); `typeList` — идентификаторы типов отеля через запятую (см. `SearchTour_HOTEL_TYPES`); `latitude`, `longitude` — координаты; `www` — ссылка на описание (с 2023.07); `registry_code` — код в реестре отелей (с 2025.09); `registry_url` — ссылка на страницу в реестре (с 2025.11); `registry_date` (есть в примере, не расшифрован); `selected` (не расшифрован).
- **Ошибки и ограничения:** на странице не сказано.
- **Примеры на странице:** XML-запрос, XML-ответ (4 отеля).
- **Связано:** `SearchTour_STARS`, `SearchTour_HOTEL_TYPES`, `SearchTour_FREIGHTTYPE`, `SearchTour_TOUR_TYPES`, `SearchTour_TOUR_GROUPS`, `SearchTour_TOURS`, `SearchTour_PRODUCT_TYPES`.

### `SearchTour_MEALS` — группы питаний

- **Файл:** `pages/searchtour/meals.txt`
- **Запрос:** `STATEINC` (обязательный) — страна пребывания; `TOWNFROMINC` (обязательный) — город отправления; `Hotel` (необязательный, с 2025.09; именно так, с маленькими буквами) — идентификатор отеля.
- **Ответ:** `items` → `item`: `id`, `name`, `nameAlt`, `selected`.
- **Ошибки и ограничения:** на странице не сказано.
- **Примеры на странице:** XML-запрос, XML-ответ.
- **Связано:** на странице не сказано.

### `SearchTour_ROOMS` — группы номеров

- **Файл:** `pages/searchtour/rooms.txt`
- **Запрос:** `TOWNFROMINC` (обязательный) — `id` из `SearchTour_TOWNFROMS`; `STATEINC` (обязательный) — `id` из `SearchTour_STATES`; `HOTELS` (необязательный, с 2026.09) — отели через запятую; фильтр по отелям работает для тех номеров, на которые есть цены.
- **Ответ:** `items` → `item`: `id`, `name`, `nameAlt`, `selected`.
- **Ошибки и ограничения:** на странице не сказано.
- **Примеры на странице:** XML-запрос, XML-ответ.
- **Связано:** `SearchTour_TOWNFROMS`, `SearchTour_STATES`.

### `SearchTour_CHECKIN` — доступные даты начала тура

- **Файл:** `pages/searchtour/checkin.txt`
- **Запрос:** `TOWNFROMINC` (обязательный) — `id` из `SearchTour_TOWNFROMS`; `STATEINC` (обязательный) — `id` из `SearchTour_STATES`; `FREIGHTTYPE` (необязательный); `TOURTYPE` (необязательный); `TOURGROUP` (необязательный); `TOURS` (необязательный), несколько через запятую; `PROGRAMGROUPINC` (необязательный); `PROGRAMINC` (необязательный); `PRODUCTTYPE` (необязательный, с 2024.08); `TOWNS` (необязательный) — города проживания, `id` из `SearchTour_TOWNS`, через запятую; `HOTELTYPES` (необязательный) — атрибуты гостиницы, `id` из `SearchTour_HOTEL_TYPES`, через запятую; `HOTELS` (необязательный) — `id` из `SearchTour_HOTELS`, через запятую; `ADULT` (необязательный) — взрослых; `CHILD` (необязательный) — детей.
- **Ответ:** `start` — дата начала отсчёта; `valid` — строка, каждый символ — статус одной даты, начиная со `start`; `place_date` — первая дата, на которую есть места на рейсах (с 2026.02); `items` → `item`: `checkin` (дата), `selected` — массив дат, соответствующий символам `valid`.
  Статусы в `valid`: 0 — нет предложений; 1 — есть предложения, статус мест на прямой рейс неизвестен; 2 — есть предложения и места на прямой чартер (для указанного числа пассажиров); 3 — мало мест на прямой чартер (но достаточно); 5 — есть места на регулярных рейсах (GDS); 7 — места закончились, но разрешён овербукинг.
- **Ошибки и ограничения:** на странице не сказано.
- **Примеры на странице:** XML-запрос, XML-ответ (список дат обрезан многоточием).
- **Связано:** `SearchTour_TOWNFROMS`, `SearchTour_STATES`, `SearchTour_FREIGHTTYPE`, `SearchTour_TOUR_TYPES`, `SearchTour_TOUR_GROUPS`, `SearchTour_TOURS`, `SearchTour_PRODUCT_TYPES`, `SearchTour_TOWNS`, `SearchTour_HOTEL_TYPES`, `SearchTour_HOTELS`.

### `SearchTour_NIGHTS` — возможное число ночей

- **Файл:** `pages/searchtour/nights.txt`
- **Запрос:** `STATEINC` (обязательный); `TOWNFROMINC` (обязательный); `FREIGHTTYPE` (необязательный, с 2021.05); `TOURTYPE` (необязательный); `TOURGROUP` (необязательный, с 2020.11); `TOURS` (необязательный), несколько через запятую; `PRODUCTTYPE` (необязательный, с 2024.08); `CHECKIN_BEG` — дата вылета от; `CHECKIN_END` — дата вылета до; `CHECKIN_LIST` — список дат «YYYYMMDD,YYYYMMDD» (с 2025.02); `ADULT` (с 2016.08) — взрослых; `CHILD` (с 2016.08) — детей. Про даты сказано: «должны быть переданы ИЛИ `CHECKIN_BEG` и `CHECKIN_END`, ИЛИ `CHECKIN_LIST`», хотя жирным они не выделены.
- **Ответ:** `nights` → `night` — возможные длительности; `places` → `place` (с 2016.08) — длительности, для которых в наличии указанное число мест в транспорте; `default` → `from`, `till` — диапазон по умолчанию.
- **Ошибки и ограничения:** на странице не сказано.
- **Примеры на странице:** XML-запрос, XML-ответ.
- **Связано:** `SearchTour_FREIGHTTYPE`, `SearchTour_TOUR_TYPES`, `SearchTour_TOUR_GROUPS`, `SearchTour_TOURS`, `SearchTour_PRODUCT_TYPES`.

### `SearchTour_ADULT` — число взрослых по умолчанию

- **Файл:** `pages/searchtour/adult.txt`
- **Запрос:** `STATEINC` (обязательный); `TOWNFROMINC` (обязательный); `FREIGHTTYPE` (необязательный, с 2021.05); `TOURTYPE` (необязательный); `TOURGROUP` (необязательный, с 2020.11); `TOURS` (необязательный), несколько через запятую.
- **Ответ:** одно число прямо в корневом теге: `<SearchTour_ADULT>2</SearchTour_ADULT>`.
- **Ошибки и ограничения:** на странице не сказано.
- **Примеры на странице:** XML-запрос, XML-ответ.
- **Связано:** `SearchTour_FREIGHTTYPE`, `SearchTour_TOUR_TYPES`, `SearchTour_TOUR_GROUPS`, `SearchTour_TOURS`.

### `SearchTour_CHILD` — число детей по умолчанию

- **Файл:** `pages/searchtour/child.txt`
- **Запрос:** тот же набор, что у `SearchTour_ADULT`: `STATEINC` (обязательный); `TOWNFROMINC` (обязательный); `FREIGHTTYPE` (необязательный, с 2021.05); `TOURTYPE` (необязательный); `TOURGROUP` (необязательный, с 2020.11); `TOURS` (необязательный).
- **Ответ:** одно число: `<SearchTour_CHILD>0</SearchTour_CHILD>`.
- **Ошибки и ограничения:** на странице не сказано.
- **Примеры на странице:** XML-запрос, XML-ответ.
- **Связано:** `SearchTour_FREIGHTTYPE`, `SearchTour_TOUR_TYPES`, `SearchTour_TOUR_GROUPS`, `SearchTour_TOURS`.

### `SearchTour_CURRENCIES` — валюты и курсы

- **Файл:** `pages/searchtour/currencies.txt`
- **Запрос:** `STATEINC` (обязательный); `TOWNFROMINC` (обязательный); `FREIGHTTYPE` (необязательный, с 2021.05); `TOURTYPE` (необязательный); `TOURGROUP` (необязательный, с 2020.11); `TOURS` (необязательный), несколько через запятую.
- **Ответ:** `items` → `item`: `id`, `name`, `nameAlt`, `selected`, `currencyISO`, `alias`, `rates` → `rate`: `id`, `nominal`, `value`, `currencyISO`, `alias` (курс этой валюты к каждой из валют; поля на странице не расшифрованы).
- **Ошибки и ограничения:** на странице не сказано.
- **Примеры на странице:** XML-запрос, XML-ответ (EUR и RUB).
- **Связано:** `SearchTour_FREIGHTTYPE`, `SearchTour_TOUR_TYPES`, `SearchTour_TOUR_GROUPS`, `SearchTour_TOURS`.

### `SearchTour_ALL` — все данные формы поиска одним ответом

- **Файл:** `pages/searchtour/all.txt`
- **Запрос:** `TOWNFROMINC` (обязательный) — `id` из `SearchTour_TOWNFROMS`; `STATEINC` (обязательный) — `id` из `SearchTour_STATES`; `FREIGHTTYPE` (необязательный, с 2021.05); `TOURTYPE` (необязательный); `TOURGROUP` (необязательный, с 2020.11); `TOURS` (необязательный), несколько через запятую; `PROGRAMGROUPINC` (необязательный); `PROGRAMINC` (необязательный); `PRODUCTTYPE` (необязательный, с 2024.08).
- **Ответ:** блоки, по одному на справочник: `TOURS`, `TOUR_TYPES`, `TOUR_GROUPS`, `CHECKIN_BEG` и `CHECKIN_END` (в каждом `validDates`, `startDate`, `value`), `NIGHTS_FROM`, `NIGHTS_TILL`, `ADULT`, `ADULT_MIN`, `ADULT_MAX`, `CHILD`, `CHILD_MIN`, `CHILD_MAX` (четыре `_MIN`/`_MAX` — с 2026.02), `CURRENCIES` → `CURRENCY` (`id`, `name`, `nameAlt`, `alias`, `rates`, `selected`), `PROGRAMS`, `PROGRAM_GROUPS`, `TOWNS`, `STARS`, `HOTEL_TYPES`, `HOTEL_ATTRIBUTES` → `HOTEL_ATTRIBUTE` (`id`, `name`, `nameAlt`, `icon`, `note`, `count`), `HOTELS`, `MEALS`, `FREIGHT`, `FILTER`, `NOTE` (полезная информация туроператора о направлении, с 2019.08). В примере большинство блоков пустые; поля не расшифрованы.
- **Ошибки и ограничения:** на странице не сказано.
- **Примеры на странице:** XML-запрос, XML-ответ.
- **Связано:** `SearchTour_TOWNFROMS`, `SearchTour_STATES`, `SearchTour_FREIGHTTYPE`, `SearchTour_TOUR_TYPES`, `SearchTour_TOUR_GROUPS`, `SearchTour_TOURS`, `SearchTour_PRODUCT_TYPES`.

### `SearchTour_PRICES` — поиск цен

- **Файл:** `pages/searchtour/prices.txt`
- **Запрос:**
  - `STATEINC` (обязательный) — страна.
  - `TOWNFROMINC` (обязательный) — город вылета.
  - `FREIGHTTYPE` (необязательный) — тип транспорта, `id` из `SearchTour_FREIGHTTYPE`.
  - `TOURTYPE` (необязательный) — тип тура, `id` из `SearchTour_TOUR_TYPES`.
  - `TOURGROUP` (необязательный) — группа туров, `id` из `SearchTour_TOUR_GROUPS`.
  - `TOURS` (необязательный) — тур, `id` из `SearchTour_TOURS`; несколько через запятую.
  - `PROGRAMGROUPINC` (необязательный) — группа типов программ.
  - `PROGRAMINC` (необязательный) — тип программы.
  - `CHECKIN_BEG`, `CHECKIN_END` (обязательные) — диапазон дат начала тура, формат YYYYMMDD.
  - `CHECKIN_LIST` (обязательный, с 2025.02) — точечный список дат «YYYYMMDD,YYYYMMDD,YYYYMMDD». Правило: передать ИЛИ `CHECKIN_BEG` + `CHECKIN_END`, ИЛИ `CHECKIN_LIST`.
  - `NIGHTS_FROM`, `NIGHTS_TILL` (обязательные) — диапазон ночей.
  - `NIGHTS_LIST` (обязательный, с 2025.02) — точечный список, например «4,7,8,9». Правило: ИЛИ `NIGHTS_FROM` + `NIGHTS_TILL`, ИЛИ `NIGHTS_LIST`.
  - `ADULT` (обязательный) — взрослых.
  - `CHILD` (обязательный) — детей.
  - `AGES` (обязательный при `CHILD` > 0) — возрасты детей, до трёх значений через запятую.
  - `CURRENCY` (обязательный) — идентификатор валюты.
  - `COSTMIN`, `COSTMAX` (необязательные) — цена от / до.
  - `HOTELTYPES` (необязательный) — тип отеля, через запятую.
  - `MEALS` (необязательный) — группа питаний, через запятую.
  - `TOWNS` (необязательный) — город гостиницы, через запятую.
  - `STARS` (необязательный) — группа категорий отеля, через запятую.
  - `HOTELS` (необязательный) — отель, через запятую.
  - `ROOMINC` (необязательный) — идентификатор номера.
  - `ROOMS` (необязательный) — группа номеров, через запятую.
  - `FREIGHT` (необязательный) — 0: показывать туры с рейсами без мест; 1: не показывать.
  - `FILTER` (необязательный) — 0: показывать гостиницы с остановкой продаж; 1: не показывать.
  - `MOMENT_CONFIRM` (необязательный) — 0: показывать и без моментального подтверждения; 1: только с ним.
  - `WITHOUT_PROMO` (необязательный) — 0: показывать программы PROMO; 1: исключить.
  - `CHILD_IN_BED` (необязательный) — 0: показывать результаты с EXT BED; 1: не показывать.
  - `COMFORTABLE_SEATS` (необязательный) — 0: все классы мест; 1: классы выше эконома.
  - `PRICEPAGE` (обязательный) — номер страницы с ценами; пустое значение = 1.
  - `PARTITION_PRICE` (необязательный, по умолчанию 32) — группировка. Коды: дата начала тура = 128, ночи = 64, минимальная цена отеля = 32, питание = 16, тур = 8, размещение = 4, тип номера = 2, тип программы = 1. Для нескольких группировок передать сумму (дата + ночи = 192).
  - `CATCLAIM` (необязательный, с 2019.04) — `id` найденного предложения с `grouped` = 1, чтобы раскрыть группу. Если передан — `PARTITION_PRICE` должен отсутствовать, и нужно передать `HOTELS` со значением `hotelKey` из сгруппированного ответа.
  - `SORT` (необязательный, с 2019.12) — `ASC` / `DESC`, сортировка цен.
  - `DYN_SEPARATE` (необязательный, с 2024.02, по умолчанию 0) — флаг двухступенчатого поиска «локальные + внешние туры».
  - `EXTERNAL_SEARCH_ID` — в списке параметров его нет, описан только в тексте про двухступенчатый поиск: `searchKey` из первого ответа, `#` заменить на `%23`.
- **Ответ:** `prices` → `price`, поля:
  - идентификатор и даты: `id` (уникальный идентификатор тура, длинная hex-строка), `checkIn` (вылет из точки отправления), `checkOut` (вылет обратно), `hotelCheckIn`, `hotelCheckOut` (заселение / выезд, с 2026.02), `nights`;
  - состав: `adult`, `child`, `infant` (с 2019.08), `childNoBed` (детей без места, с 2019.09);
  - тур и программа: `tour`, `tourKey`, `tourRequest`, `tourUrl`, `programType`, `programTypeKey`, `programTypeUrl`, `programTypeIcon`, `programTypeNote`, `partnerIncoming` (туроператор), `partnerIncomingKey`;
  - отель: `town`, `townKey`, `hotel`, `hotelKey`, `star`, `starKey`, `hotelUrl`, `HotelLatitude`, `HotelLongitude`, `hotelRegistryCode`, `hotelRegistryUrl`, `hotelRegistryDate` (срок действия записи в реестре), `hotelCount` (число отелей в туре, с 2026.09), `hotelAvailability` (4 символа: наличие мест в гостинице, разбитое на 4 части по длительности проживания);
  - питание и номер: `meal`, `mealKey`, `mealNote`, `mealUrl`, `room`, `roomKey`, `roomNote`, `htPlace` (тип размещения), `htPlaceKey`;
  - цена: `price` (в валюте `currency`), `currency`, `currencyKey`, `convertedPrice` (строка вида «18030 RUB»), `convertedCurrencyKey`;
  - СПО и отмена: `spo`, `spoKey`, `spoNote`, `spoMaxCommission`, `spoFixCommission`, `spoAddCommission`, `spoEarlyBooking`, `externalCancelDate`, `externalCancelPenalty`, `externalCancelPenaltyCurr`, `stopSale`, `stopSpog` (в примере пустые, не расшифрованы);
  - признаки: `packetType` (0 — полный пакет, 1 — без отелей, 2 — без рейсов), `bron` (доступно для бронирования 0/1), `momentConfirm` (0/1), `crossTour` (переездной тур, несколько отелей), `best` (лучшее предложение), `paymentschedule`, `stats`, `color`, `grouped` (1 — нужен дополнительный запрос с `id` пакета, с 2019.04), `note`, `freightExternal` (N / Y — есть ли GDS-рейсы), `external` (не 0 — тур стороннего поставщика, с 2020.11), `transportCodeKey` (1 — самолёт, 2 — автобус, 3 — поезд, с 2022.04);
  - `attributes` → `attribute`: `id`, `name`, `note`, `icon`;
  - рейсы: `listTime` (возможное время рейсов из точки отправления), `freights` → `econom`, `busines`, `comfort`, `premium`, в каждом `in` и `out` (наличие мест туда / обратно: Y / N / F / R); в классе может быть `surcharge` → `in`, `out`, `total`, в каждом `price`, `currencyAlias`, `currencyKey`, `converted`;
  - география: `stateFromKey` (страна отправления, с 2018.12), `townFromKey`, `stateKey`.
  - `searchKey` — ключ для внешних туров; упомянут в тексте в виде `"searchKey": "CAT_1$42#dynamic_…"`, в XML-примере ответа его нет.
- **Двухступенчатый поиск (как написано на странице):**
  1. Запрос `SearchTour_PRICES` с `DYN_SEPARATE=1` — в ответе цены только локальных туров, готовые к обработке, и `searchKey`.
  2. Предварительный поиск во внешних источниках запускается всегда, при любом `DYN_SEPARATE`; `searchKey` возвращается всегда, но используется только при `DYN_SEPARATE=1`.
  3. Каждые X секунд (X не назван) вызывать `SearchHotel_SEARCH_PRICE_CHECK` с `EXTERNAL_SEARCH_ID` = `searchKey` (`#` → `%23`). Ответ: `prc` (в примере 99), `message`, `status`: 1 — ждать и повторить; 2 — результаты готовы; -2 — ошибка; -1 — результаты устарели, нужен новый поиск.
  4. При `status` = 2 — снова `SearchTour_PRICES` с теми же параметрами плюс `DYN_SEPARATE=1` и `EXTERNAL_SEARCH_ID`. Этот ответ содержит ТОЛЬКО пакеты динамических поставщиков.
- **Ошибки и ограничения:** коды: 2 — цен не найдено (первый этап отобрал цены, второй не нашёл ни одной с местами, без остановок продаж и т. п.); 3 — дополнительных данных не найдено; 101 — уменьшите интервал дат; 102 — уменьшите интервал ночей; 105 — уменьшите интервал дат или количество ночей; 2101 — нет туров по условиям; 2102 — тур не найден; 2103 — недопустимое значение фильтра «акция»; 2104 — «группа программ»; 2105 — нет программ по условиям; 2106 — «валюта»; 2107 — «питание»; 2108 — «номер»; 2109 — «категория»; 2110 — нет отелей по условиям; 2111 — «начало тура от»; 2112 — «начало тура до»; 2113 — «начало тура»; 2114 — «продолжительность». Допустимые размеры интервалов дат и ночей не названы.
- **Примеры на странице:** XML-запрос; XML-ответ с одной ценой и комментариями к полям; URL вызова `SearchHotel_SEARCH_PRICE_CHECK`; XML-ответ `SearchHotel_SEARCH_PRICE_CHECK`.
- **Связано:** `SearchTour_FREIGHTTYPE`, `SearchTour_TOUR_TYPES`, `SearchTour_TOUR_GROUPS`, `SearchTour_TOURS`, `SearchHotel_SEARCH_PRICE_CHECK`.

### `SearchTour_PRICES_COMPACT` — поиск цен, компактный ответ

- **Файл:** `pages/searchtour/prices_compact.txt`
- **Запрос:** тот же список, что у `SearchTour_PRICES`, с той же обязательностью и теми же правилами «или-или», без пометок версий: `STATEINC`, `TOWNFROMINC`, `FREIGHTTYPE`, `TOURTYPE`, `TOURGROUP`, `TOURS`, `PROGRAMGROUPINC`, `PROGRAMINC`, `CHECKIN_BEG`, `CHECKIN_END`, `CHECKIN_LIST`, `NIGHTS_FROM`, `NIGHTS_TILL`, `NIGHTS_LIST`, `ADULT`, `CHILD`, `AGES`, `CURRENCY`, `COSTMIN`, `COSTMAX`, `HOTELTYPES`, `MEALS`, `TOWNS`, `STARS`, `HOTELS`, `ROOMINC`, `ROOMS`, `FREIGHT`, `FILTER`, `MOMENT_CONFIRM`, `WITHOUT_PROMO`, `CHILD_IN_BED`, `COMFORTABLE_SEATS`, `PRICEPAGE`, `PARTITION_PRICE`, `CATCLAIM`, `SORT`, `DYN_SEPARATE`. Плюс один новый: `ID_ONLY` (необязательный) — «ответ с пустым массивом `extendedInfo`»; какие значения передавать, не сказано.
- **Ответ:** (пример в JSON, корень `SearchTour_PRICES_COMPACT`)
  - `prices[]` — цены, в них только идентификаторы и значения, без названий: `id`, `checkIn`, `checkOut`, `hotelCheckIn`, `hotelCheckOut`, `nights`, `hnights`, `adult`, `child`, `infant`, `childNoBed`, `tourKey`, `programTypeKey`, `programTypeOldKey`, `partnerIncomingKey`, `townKey`, `hotelKey`, `hotelAvailability`, `starKey`, `mealKey`, `roomKey`, `htPlaceKey`, `priceOld`, `price`, `currencyKey`, `convertedPriceOld`, `convertedPrice`, `convertedCurrencyKey`, `spo`, `spoKey`, `externalCancelDate`, `externalCancelPenalty`, `externalCancelPenaltyCurr`, `stopSale`, `StopSaleDateBeg`, `StopSaleDateEnd`, `packetType`, `attributes` (массив идентификаторов), `listTime`, `bron`, `momentConfirm`, `crossTour`, `best`, `stats`, `color`, `freights` (`econom`, `busines`, `comfort`, `premium`, в каждом `in`, `class`, `out`), `stateFromKey`, `townFromKey`, `stateKey`, `note`, `from_the_best`, `packetAttributes`, `freightExternal`, `grouped`, `external`, `transportCodeKey`, `hotelCount` (с 2026.09), `flightData`, `daynoconfirm`.
  - Типы строже, чем в `SearchTour_PRICES`: числа — числами (`price`: 2753.72, `convertedPrice`: 2754 без буквенного кода валюты), признаки — `true` / `false` (`bron`, `stopSale`, `grouped`, `external`, `childNoBed` и др.), пустое — `null`.
  - Рядом с `prices`: `searchKey`, `part`, `pager` (`current`, `total`), `freights` (`econom`, `busines`, `comfort`, `premium` — `true` / `false`), `surcharge`.
  - `extendedInfo` — словари «идентификатор → данные», общие для всех цен ответа: `towns` (`name`); `tours` (`name`, `url`, `hasIcon`, `stamp`, `request`); `meals` (`name`, `note`, `url`, `group`); `mealGroups` (`name`); `stars` (`name`, `group`); `starGroups` (`name`); `programTypes` (`name`, `note`, `url`, `icon`); `hotels` (`name`, `url`, `latitude`, `longitude`, `registryCode`, `registryUrl`, `registryDate`); `rooms` (`name`, `note`); `htPlaces` (`name`); `currencies` (`name`); `spo` (`note`, `maxCommission`, `fixCommission`, `addCommission`, `earlyBooking`, `valid`, `dateEnd`); `partnerIncoming` (`name`); `attributes` (`name`, `icon`, `note`, `version`); `packetAttributes` (`name`, `url`, `online_ufilter_inc`, `note`, `stamp`, `selected`).
  - Ни одно поле ответа на странице не расшифровано (кроме `hotelCount`); обозначения Y / N / F / R те же.
- **Двухступенчатый поиск:** текст дословно тот же, что в `prices.txt` (шаги 1–4 выше), включая фразу, что второй запрос делается к методу `SearchTour_PRICES`.
- **Ошибки и ограничения:** метод доступен с версии 2026.02. Таблицы кодов ошибок на странице нет.
- **Примеры на странице:** XML-запрос; JSON-ответ с одной ценой и полным `extendedInfo`; URL и XML-ответ `SearchHotel_SEARCH_PRICE_CHECK`.
- **Связано:** `SearchTour_PRICES`, `SearchTour_FREIGHTTYPE`, `SearchTour_TOUR_TYPES`, `SearchTour_TOUR_GROUPS`, `SearchTour_TOURS`, `SearchHotel_SEARCH_PRICE_CHECK`.

### `SearchHotel_SEARCH_PRICE_CHECK` — готовы ли внешние туры

- **Файл:** своей страницы в назначенных папках нет; описан внутри `pages/searchtour/prices.txt` (строки 284–306) и `pages/searchtour/prices_compact.txt` (строки 459–481).
- **Запрос:** `EXTERNAL_SEARCH_ID` (обязательность прямо не сказана, без него метод не имеет смысла — ⚠ вывод) — `searchKey` из ответа поиска цен; `#` заменить на `%23`.
- **Ответ:** `prc` (в примере 99; не расшифрован), `message` (текст), `status`: 1 — ждать X секунд и повторить; 2 — результаты готовы к выдаче; -2 — ошибка; -1 — результаты устарели, нужен новый поиск.
- **Ошибки и ограничения:** интервал опроса («X секунд») не назван.
- **Примеры на странице:** URL вызова (токен в примере — заглушка, в сводке `{TOKEN}`), XML-ответ.
- **Связано:** `SearchTour_PRICES`, `SearchTour_PRICES_COMPACT`.

## Страницы без метода

Таких страниц в разделе нет: все 24 файла описывают по одному методу. Обзорной страницы, сценария и справочника типов в папке нет.

## Неясности и противоречия

- `prices.txt`, `prices_compact.txt`: жирным («обязательные») выделены сразу `CHECKIN_BEG`, `CHECKIN_END` и `CHECKIN_LIST` (и так же три параметра ночей), хотя по тексту нужна одна из двух пар. `AGES` выделен жирным, но обязателен только при `CHILD` > 0. `PRICEPAGE` выделен жирным, но «пустое значение = 1».
- `prices.txt`: раздел «Описание» пуст.
- `prices.txt`: в XML-примере ответа нет ни `searchKey`, ни сведений о страницах; `searchKey` показан только в записи JSON. Как узнать число страниц в XML-ответе `SearchTour_PRICES`, не сказано. Размер страницы не назван ни там, ни там.
- `prices.txt`, `prices_compact.txt`: `EXTERNAL_SEARCH_ID` не включён в список входных параметров.
- `prices_compact.txt` (строка 485): второй шаг двухступенчатого поиска отправляет в `SearchTour_PRICES`, а не в `SearchTour_PRICES_COMPACT` — похоже на перенос текста без правки (⚠ вывод). Пример опроса там же идёт с `type=xml`, хотя ответ метода показан в JSON.
- `prices_compact.txt`: `ID_ONLY` — не сказано, какое значение передавать. Сказано «пустой массив `extendedInfo`», хотя в примере `extendedInfo` — объект.
- `prices_compact.txt`: в JSON-примере стоит комментарий `<!-- Доступно с версии 2026.09 -->` (строка 206) — буквально это не JSON. Пример запроса дан в XML, ответ — в JSON; как выбрать формат, на странице не сказано.
- `prices_compact.txt`: в примере словари `extendedInfo` шире единственной цены: кроме записей, на которые она ссылается (отель 30542, атрибуты 57 и 64, СПО 0), там лежат ещё отели, звёзды, питания, номера и СПО 3803, которых в цене нет. Не сказано, что именно попадает в словари (только текущая страница или весь поиск).
- `prices_compact.txt`: нет таблицы ошибок; действуют ли коды из `prices.txt` — не сказано. Новые поля (`hnights`, `programTypeOldKey`, `priceOld`, `convertedPriceOld`, `StopSaleDateBeg`, `StopSaleDateEnd`, `from_the_best`, `flightData`, `daynoconfirm`, `part`, `surcharge`, `class`) не объяснены.
- `prices.txt`: комментарий к `convertedPrice` — «в валюту из параметра `CURRENCY`», но в примере запрос с `CURRENCY` = 2, а `currencyKey` = 2 (USD) и `convertedCurrencyKey` = 1 (RUB). Комментарий к `programTypeKey` — «идентификатор категории тура». `hotelAvailability`: «4 части по длительности проживания» — как делится срок, не сказано.
- `prices.txt`: ошибка 2103 про фильтр «акция», но параметра с таким смыслом в списке нет. Ошибки 101 / 102 / 105 требуют уменьшить интервалы, пределы не названы.
- `prices.txt`: параметра `PRODUCTTYPE` в поиске цен нет, хотя в справочниках он есть. Источники значений `PROGRAMGROUPINC`, `PROGRAMINC`, `CURRENCY`, `STARS`, `MEALS`, `ROOMS`, `ROOMINC` на странице не названы.
- Имя параметра «отель» разное в разных методах: `HOTELS` (`rooms.txt`, `checkin.txt`, цены), `HOTEL` (`townfromsbyhotel.txt`), `Hotel` (`meals.txt`), `HOTELINC` (`programs.txt`).
- `checkin.txt`: в примере строка `valid` содержит цифру 4, а в расшифровке статусов есть только 0, 1, 2, 3, 5, 7 (4 и 6 не объяснены). Поле `selected` не объяснено.
- `hotels.txt` (строка 55): тег `<registry_date>` закрыт как `</registry_url>` — пример невалиден; `registry_date` и `selected` нет в расшифровке тегов.
- `rooms.txt` (строка 49): ответ `<SearchTour_ROOMS>` закрыт тегом `</SearchTour_STATES>`.
- `townfroms.txt`: в примере `stateFromKey` = 6 с названием «Россия», а в `states.txt` и в примерах запросов 6 — это Турция. Примеры между страницами не согласованы, опираться на конкретные числа нельзя.
- `townfromsbyhotel.txt`: заголовок «Входные параметры» повторён дважды; поля ответа названы `TownInc` / `TownName`, а не `id` / `name`, как в `townfroms.txt`.
- `currencies.txt`: в описании «для тура с идентификатором {TOURINC}», но параметра `TOURINC` нет (есть `TOURS`). Смысл `nominal` и направление курса `value` не объяснены.
- `tours.txt`: у `withRegularFreight` и `gdsTransport` одинаковое пояснение («возможен заказ регулярных рейсов»), разница не объяснена.
- `nights.txt`: правило «ИЛИ диапазон, ИЛИ список дат» записано как обязательное, но сами параметры дат не выделены жирным.
- `all.txt`: в примере почти все блоки пустые, структура вложенных списков (`TOURS`, `TOWNS`, `HOTELS` и др.) не показана и не описана; блоков `ROOMS`, `FREIGHTTYPE`, `PRODUCT_TYPES` в ответе нет.
- Пустые описания метода: `hotel_types.txt`, `program_groups.txt`, `product_types.txt`, `prices.txt`. В `product_types.txt` обязательность параметров не указана вовсе.
- Нигде в разделе не описаны: общий формат вызова (адрес, способ передачи параметров, выбор XML / JSON), формат ответа с ошибкой, права доступа. Поле `selected` встречается почти везде и нигде не объяснено. `name` / `nameAlt` объяснены только в `hotels.txt` (латиница / русский); в примерах `rooms.txt` оба поля на русском, а в `pages/searchhotel/statefrom.txt` — наоборот (`name` русский, `nameAlt` английский).

## Прочитанные файлы

Число строк — по `wc -l`.

| Файл | Строк |
|---|---|
| `pages/searchtour/adult.txt` | 33 |
| `pages/searchtour/all.txt` | 121 |
| `pages/searchtour/checkin.txt` | 78 |
| `pages/searchtour/child.txt` | 33 |
| `pages/searchtour/currencies.txt` | 83 |
| `pages/searchtour/freighttype.txt` | 43 |
| `pages/searchtour/hotel_types.txt` | 85 |
| `pages/searchtour/hotels.txt` | 119 |
| `pages/searchtour/meals.txt` | 53 |
| `pages/searchtour/nights.txt` | 78 |
| `pages/searchtour/prices_compact.txt` | 492 |
| `pages/searchtour/prices.txt` | 338 |
| `pages/searchtour/product_types.txt` | 43 |
| `pages/searchtour/program_groups.txt` | 40 |
| `pages/searchtour/programs.txt` | 42 |
| `pages/searchtour/rooms.txt` | 49 |
| `pages/searchtour/stars.txt` | 48 |
| `pages/searchtour/states.txt` | 41 |
| `pages/searchtour/tour_groups.txt` | 47 |
| `pages/searchtour/tour_types.txt` | 45 |
| `pages/searchtour/tours.txt` | 51 |
| `pages/searchtour/townfroms.txt` | 35 |
| `pages/searchtour/townfromsbyhotel.txt` | 39 |
| `pages/searchtour/towns.txt` | 88 |
