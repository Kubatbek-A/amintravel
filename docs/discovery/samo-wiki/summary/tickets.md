# Tickets — поиск, расчёт и бронирование в турах вида «только авиабилеты»

Страниц: 16. Исходники: `pages/tickets/`.

## Коротко

- Раздел работает с турами вида «только авиабилеты»: справочники для фильтров (откуда, куда, классы, валюты, авиакомпании, типы транспорта), календарь доступности дат, поиск цен, выбор тарифа, расчёт и бронирование заявки.
- Порядок по ссылкам между страницами (⚠ вывод, отдельной страницы-сценария в разделе нет): `Tickets_TRANSPORTTYPES` → `Tickets_SOURCES` → `Tickets_TARGETS` → (`Tickets_AIRLINES`, `Tickets_CLASSES`, `Tickets_CURRENCIES` или всё сразу `Tickets_ALL`) → `Tickets_CHECKINS` / `Tickets_CHECKOUTS` → `Tickets_PRICES` (или `Tickets_PricesWithSearchKey`) → по желанию `Tickets_PRICEINFO`, `Tickets_PRICEDETAIL` + `Tickets_PRICEUPDATE` → `Tickets_CALC` → `Tickets_BRON`.
- Справочные методы и поиск принимают параметры как XML `<data>…</data>` (так в примерах). `Tickets_CALC` и `Tickets_BRON` — POST с `Content-type: application/xml` и своим корневым элементом.
- Обязательность параметров словами почти нигде не названа. На страницах часть параметров выделена жирным, часть нет. Ниже это передано как «жирный» / «не жирный». ⚠ вывод: жирным, по-видимому, помечены обязательные (на `prices.txt` про не жирный `AGES` прямо сказано «Обязателен, если…», про не жирный `CHECKOUT` — «если не указывать…»).
- Идентификатор аэропорта в `Tickets_SOURCES` / `Tickets_TARGETS` — составной, вида `2.2` (город.порт, ⚠ вывод по примерам: `townKey`=2, `portKey`=2 → `id`=2.2).
- С версии 2026.05 в `Tickets_CHECKINS`, `Tickets_CHECKOUTS`, `Tickets_PRICES` вместо id можно передавать алиасы: `SOURCE_ALIAS` / `TARGET_ALIAS`.
- Коды ошибок ни на одной странице раздела не описаны.

## Методы

| Метод (`action`) | Что делает | Файл |
|---|---|---|
| `Tickets_TRANSPORTTYPES` | Типы транспорта (самолёт, поезд) | `pages/tickets/transporttypes.txt` |
| `Tickets_SOURCES` | Аэропорты отправления | `pages/tickets/sources.txt` |
| `Tickets_TARGETS` | Аэропорты прибытия для выбранного отправления | `pages/tickets/targets.txt` |
| `Tickets_AIRLINES` | Авиакомпании на маршруте | `pages/tickets/airlines.txt` |
| `Tickets_CLASSES` | Классы мест | `pages/tickets/classes.txt` |
| `Tickets_CURRENCIES` | Валюты цен | `pages/tickets/currencyes.txt` |
| `Tickets_ALL` | Данные для всех фильтров по направлению одним запросом | `pages/tickets/all.txt` |
| `Tickets_CHECKINS` | Календарь доступности билетов «туда» | `pages/tickets/checkins.txt` |
| `Tickets_CHECKOUTS` | Календарь доступности «обратных» билетов | `pages/tickets/checkouts.txt` |
| `Tickets_PRICES` | Поиск цен на билеты | `pages/tickets/prices.txt` |
| `Tickets_PricesWithSearchKey` | То же, плюс ключ поиска `searchKey` | `pages/tickets/priceswithsearchkey.txt` |
| `Tickets_PRICEINFO` | Описание выбранного предложения (рейсы, места, багаж) | `pages/tickets/priceinfo.txt` |
| `Tickets_PRICEDETAIL` | Варианты цены (тарифы) выбранного предложения | `pages/tickets/pricedetail.txt` |
| `Tickets_PRICEUPDATE` | Сохраняет выбранный тариф для последующего бронирования | `pages/tickets/priceupdate.txt` |
| `Tickets_CALC` | Итоговая стоимость заявки без бронирования | `pages/tickets/calc.txt` |
| `Tickets_BRON` | Бронирует заявку | `pages/tickets/bron.txt` |

## Подробно

### `Tickets_TRANSPORTTYPES` — доступные типы транспортных средств

- **Файл:** `pages/tickets/transporttypes.txt`
- **Запрос:**
  - `WITH_CHARTER` (не жирный) — результат включает чартерные рейсы, по умолчанию 1.
  - `WITH_REGULAR` (не жирный) — результат включает регулярные рейсы, по умолчанию 1.
- **Ответ:** корень `Tickets_TRANSPORTTYPES` → `items` → `item`: `id`, `name` (в примере 301 «Самолет», 302 «Поезд»).
- **Ошибки и ограничения:** доступно с версии 2021.03. Коды ошибок — на странице не сказано.
- **Примеры на странице:** XML-ответ. Примера запроса нет.
- **Связано:** `id` отсюда идёт в параметр `TRANSPORTTYPE` почти всех методов раздела.

### `Tickets_SOURCES` — все возможные аэропорты отправления

- **Файл:** `pages/tickets/sources.txt`
- **Запрос:**
  - `SUGGEST` (не жирный) — подстрока для поиска названия аэропорта, не менее трёх символов; с версии 2019.12.
  - `WITH_CHARTER` (не жирный) — включать чартерные, по умолчанию 1; с версии 2020.04.
  - `WITH_REGULAR` (не жирный) — включать регулярные, по умолчанию 1; с версии 2020.04.
  - `TRANSPORTTYPE` (не жирный) — тип транспорта, `id` из `Tickets_TRANSPORTTYPES`; с версии 2021.03.
- **Ответ:** корень `Tickets_SOURCES` → `items` → `item`: `id` (вида `2.2`), `name`, `townKey`, `townIATA`, `stateKey`, `stateISO` (в третьем элементе примера отсутствует), `portKey`, `port`, `portAlias` (с версии 2018.02), `stateName`, `townName`, `portName`, `townPortName`. Значения полей на странице не расшифрованы.
- **Ошибки и ограничения:** на странице не сказано.
- **Примеры на странице:** XML-ответ. Примера запроса нет.
- **Связано:** `Tickets_TRANSPORTTYPES`; `id` используется как `SOURCE` в остальных методах.

### `Tickets_TARGETS` — все возможные аэропорты прибытия

- **Файл:** `pages/tickets/targets.txt`
- **Запрос:**
  - `SOURCE` (жирный) — идентификатор аэропорта вылета, `id` из `Tickets_SOURCES`.
  - `SUGGEST` (не жирный) — подстрока для поиска названия аэропорта, не менее трёх символов; «с версии 2019.1».
  - `WITH_CHARTER` (не жирный) — по умолчанию 1; с версии 2020.04.
  - `WITH_REGULAR` (не жирный) — по умолчанию 1; с версии 2020.04.
  - `TRANSPORTTYPE` (не жирный) — `id` из `Tickets_TRANSPORTTYPES`; с версии 2021.03.
- **Ответ:** корень `Tickets_TARGETS` → `items` → `item`: `id`, `name`, `townKey`, `townIATA`, `stateKey`, `stateISO`, `portKey`, `portAlias` (с версии 2018.02), `is_port`, `stateName`, `townName`, `portName`, `townPortName`. Поля `port`, которое есть в `Tickets_SOURCES`, здесь нет; зато есть `is_port`. Значения полей не расшифрованы.
- **Ошибки и ограничения:** на странице не сказано.
- **Примеры на странице:** XML-запрос, XML-ответ.
- **Связано:** `Tickets_SOURCES`, `Tickets_TRANSPORTTYPES`.

### `Tickets_AIRLINES` — авиакомпании рейсов на установленном маршруте

- **Файл:** `pages/tickets/airlines.txt`
- **Запрос:**
  - `SOURCE` (жирный) — идентификатор аэропорта вылета, `id` из `Tickets_SOURCES`.
  - `TARGET` (жирный) — идентификатор аэропорта прибытия, `id` из `Tickets_TARGETS`.
  - `WITH_CHARTER` (не жирный) — по умолчанию 1; с версии 2020.04.
  - `WITH_REGULAR` (не жирный) — по умолчанию 1; с версии 2020.04.
  - `TRANSPORTTYPE` (не жирный) — `id` из `Tickets_TRANSPORTTYPES`; с версии 2021.03.
- **Ответ:** корень `Tickets_AIRLINES` → `items` → `item`: `id`, `name`, `transportCompanyAlias` (IATA-код авиакомпании, с версии 2022.02).
- **Ошибки и ограничения:** метод доступен с версии 2018.3. Коды ошибок — на странице не сказано.
- **Примеры на странице:** XML-запрос, XML-ответ.
- **Связано:** `Tickets_SOURCES`, `Tickets_TARGETS`, `Tickets_TRANSPORTTYPES`; `id` идёт в `AIRLINE` метода `Tickets_PRICES`.

### `Tickets_CLASSES` — все возможные классы мест

- **Файл:** `pages/tickets/classes.txt`
- **Запрос:**
  - `WITH_CHARTER` (не жирный) — по умолчанию 1; с версии 2020.04.
  - `WITH_REGULAR` (не жирный) — по умолчанию 1; с версии 2020.04.
  - `TRANSPORTTYPE` (не жирный) — `id` из `Tickets_TRANSPORTTYPES`; с версии 2021.03.
- **Ответ:** корень `Tickets_CLASSES` → `items` → `item`: `id`, `name`, `selected` (в примере только у первого элемента, значение 1; смысл не расшифрован). В примере: 0 «Эконом», 1 «Бизнес», 2 «Комфорт», 3 «Премиум».
- **Ошибки и ограничения:** на странице не сказано.
- **Примеры на странице:** XML-ответ. Примера запроса нет.
- **Связано:** `Tickets_TRANSPORTTYPES`; `id` идёт в `CLASS` метода `Tickets_PRICES`.

### `Tickets_CURRENCIES` — все возможные валюты цен авиабилетов

- **Файл:** `pages/tickets/currencyes.txt` (имя файла с опечаткой, метод — `Tickets_CURRENCIES`)
- **Запрос:**
  - `WITH_CHARTER` (не жирный) — по умолчанию 1; с версии 2020.04.
  - `WITH_REGULAR` (не жирный) — по умолчанию 1; с версии 2020.04.
  - `TRANSPORTTYPE` (не жирный) — `id` из `Tickets_TRANSPORTTYPES`; с версии 2021.03.
- **Ответ:** в примере корень называется `currency_CURRENCIES` (не `Tickets_CURRENCIES`) → `items` → `item`: `id`, `name`, `currencyISO`. В примере: 1 RUB, 2 USD, 3 EUR, 7 KGS.
- **Ошибки и ограничения:** на странице не сказано.
- **Примеры на странице:** XML-ответ. Примера запроса нет.
- **Связано:** `Tickets_TRANSPORTTYPES`; `id` идёт в `CURRENCYINC` (`Tickets_PRICES`), `CURRENCY` (`Tickets_PRICEINFO`), `currencyKey` (`Tickets_CALC`, `Tickets_BRON`).

### `Tickets_ALL` — данные для всех фильтров по выбранному направлению

- **Файл:** `pages/tickets/all.txt`
- **Запрос:**
  - `SOURCE` (жирный) — идентификатор аэропорта вылета, `id` из `Tickets_SOURCES`.
  - `TARGET` (жирный) — идентификатор аэропорта прибытия, `id` из `Tickets_TARGETS`.
  - `FREIGHTBACK` (не жирный) — `1`: доступные даты для туров с перелётами в обе стороны; `0`: в одну сторону. По умолчанию 1; с версии 2018.07.
  - `WITH_CHARTER` (не жирный) — по умолчанию 1; с версии 2020.04.
  - `WITH_REGULAR` (не жирный) — по умолчанию 1; с версии 2020.04.
  - `TRANSPORTTYPE` (не жирный) — `id` из `Tickets_TRANSPORTTYPES`; с версии 2021.03.
- **Ответ:** корень `Tickets_ALL` с группами:
  - `TRANSPORTTYPES` → `TRANSPORTTYPE`: `id`, `name`;
  - `CHECKINS`: `validDates`, `startDate`;
  - `CHECKOUTS`: `validDates`, `startDate`;
  - `CLASSES` → `CLASS`: `id`, `name`;
  - `CURRENCIES` → `CURRENCY`: `id`, `name`.
  Поля на этой странице не расшифрованы (смысл `validDates` / `startDate` описан на `checkins.txt`). Групп `SOURCES`, `TARGETS`, `AIRLINES` в примере нет.
- **Ошибки и ограничения:** на странице не сказано.
- **Примеры на странице:** XML-ответ. Примера запроса нет.
- **Связано:** `Tickets_SOURCES`, `Tickets_TARGETS`, `Tickets_TRANSPORTTYPES`.

### `Tickets_CHECKINS` — доступность билетов по дням на маршруте

- **Файл:** `pages/tickets/checkins.txt`
- **Запрос:**
  - `SOURCE` / `SOURCE_ALIAS` (жирный) — идентификатор пункта или алиас города/аэропорта вылета: `id` либо `townIATA` / `portAlias` из `Tickets_SOURCES`.
  - `TARGET` / `TARGET_ALIAS` (жирный) — то же для прибытия, из `Tickets_TARGETS`.
  - `FREIGHTBACK` (не жирный) — `1`: даты для туров с перелётами в обе стороны, `0`: в одну сторону. По умолчанию 1; с версии 2018.07.
  - `TRANSPORTTYPE` (не жирный) — `id` из `Tickets_TRANSPORTTYPES`; с версии 2021.03.
  - `SOURCE_ALIAS` / `TARGET_ALIAS` доступны с версии 2026.05.
- **Ответ:** корень `Tickets_CHECKINS`:
  - `validDates` — строка, каждый символ = статус мест в один день, начиная с `startDate`. Статусы: `0` нет цен; `1` места «по запросу» (есть цены); `2` мест «много»; `3` мест «мало»; `5` места на регулярных рейсах (GDS); `6` остановка продажи на рейс или кончились места.
  - `startDate` — дата «отсчёта» (в примере `20250530`).
  - `validFirst` — ближайшая дата с доступными билетами; не возвращается, если таких дат нет.
- **Ошибки и ограничения:** метод с версии 2018.06. Максимум дней, для которых определяется доступность, — 365. Коды ошибок — на странице не сказано.
- **Примеры на странице:** XML-запрос, XML-ответ.
- **Связано:** `Tickets_SOURCES`, `Tickets_TARGETS`, `Tickets_TRANSPORTTYPES`, `Tickets_CHECKOUTS`.

### `Tickets_CHECKOUTS` — доступность «обратных» билетов по дням

- **Файл:** `pages/tickets/checkouts.txt`
- **Запрос:**
  - `SOURCE` / `SOURCE_ALIAS` (жирный) — идентификатор пункта или алиас города/аэропорта вылета (`id` или `townIATA` / `portAlias` из `Tickets_SOURCES`).
  - `TARGET` / `TARGET_ALIAS` (жирный) — то же для прибытия (из `Tickets_TARGETS`).
  - `TRANSPORTTYPE` (не жирный) — `id` из `Tickets_TRANSPORTTYPES`; с версии 2021.03.
  - `SOURCE_ALIAS` / `TARGET_ALIAS` доступны с версии 2026.05.
  - Параметра `FREIGHTBACK` здесь нет. Параметра с датой вылета «туда» тоже нет.
- **Ответ:** корень `Tickets_CHECKOUTS`: `validDates`, `startDate`, `validFirst` — смысл и статусы те же, что у `Tickets_CHECKINS` (список статусов на странице повторён дословно).
- **Ошибки и ограничения:** метод с версии 2018.06. Максимум 365 дней. Коды ошибок — на странице не сказано.
- **Примеры на странице:** XML-запрос, XML-ответ.
- **Связано:** `Tickets_SOURCES`, `Tickets_TARGETS`, `Tickets_TRANSPORTTYPES`, `Tickets_CHECKINS`.

### `Tickets_PRICES` — цены на билеты

- **Файл:** `pages/tickets/prices.txt`
- **Запрос:**
  - `SOURCE` / `SOURCE_ALIAS` (жирный) — идентификатор пункта или алиас города/аэропорта вылета (`id` или `townIATA` / `portAlias` из `Tickets_SOURCES`).
  - `TARGET` / `TARGET_ALIAS` (жирный) — то же для прибытия (из `Tickets_TARGETS`).
  - `CLASS` (жирный) — идентификатор класса рейса, `id` из `Tickets_CLASSES`.
  - `CURRENCYINC` (жирный) — идентификатор валюты цены, `id` из `Tickets_CURRENCIES`.
  - `ADULT` (жирный) — количество взрослых.
  - `CHILD` (не жирный) — количество детей. Сумма `CHILD` и `INFANT` не должна превышать 3.
  - `INFANT` (не жирный) — количество младенцев. То же ограничение.
  - `AGES` (не жирный) — возраст детей (включая младенцев) через запятую. Обязателен, если `CHILD` + `INFANT` > 0.
  - `CHECKIN` (жирный) — дата вылета (в примере `20140722`).
  - `CHECKOUT` (не жирный) — дата прилёта. Если не указывать — поиск рейса в один конец.
  - `YESPLACES` (не жирный) — `1`: только рейсы, на которые места есть; `0`: цены на все рейсы.
  - `CHECKIN_DELTA` (не жирный) — integer, период дней до/после даты `CHECKIN`; с версии 2018.03.
  - `CHECKOUT_DELTA` (не жирный) — integer, период дней до/после даты `CHECKOUT`; с версии 2018.03.
  - `AIRLINE` (не жирный) — идентификатор авиакомпании, `id` из `Tickets_AIRLINES`; с версии 2018.03.
  - `DIRECT_FLIGHT` (не жирный) — `1`: только рейсы без пересадок; `0`: все рейсы. С версии 2018.07 и при наличии интеграции с GDS.
  - `WITH_CHARTER` (не жирный) — по умолчанию 1; с версии 2020.04.
  - `WITH_REGULAR` (не жирный) — по умолчанию 1; с версии 2020.04.
  - `TRANSPORTTYPE` (не жирный) — `id` из `Tickets_TRANSPORTTYPES`; с версии 2021.03.
  - `SHOW_SEGMENT_DETAILS` (не жирный) — добавлять информацию о стыковочных рейсах при поиске GDS-рейсов (0 — нет, 1 — да); при 1 заполняется поле `segment_details`. С версии 2025.04.
  - `SOURCE_ALIAS` / `TARGET_ALIAS` доступны с версии 2026.05.
- **Ответ:** корень `Tickets_PRICES` → `items` → `item`:
  - идентификация: `id` (идентификатор записи — он же `TICKET` и `catalogKey` в других методах), `name` (строка-описание обоих рейсов);
  - рейс «туда»: `FreightInc`, `FreightName`, `PartnerInInc`, `PartnerInName` (авиакомпания), `TranTypeNameIn` (транспорт), `SrcTownInc`, `SrcTownName`, `SrcPortInc`, `SrcPortName`, `SrcPortAlias`, `TrgTownInc`, `TrgTownName`, `TrgPortInc`, `TrgPortName`, `TrgPortAlias`, `SrcTime`, `TrgTime`, `FlyTimeTo`, `FlyTimeSpanTo` (чч:мм:сс, с версии 2019.08);
  - рейс «обратно»: `FreightIncBack`, `FreightNameBack`, `PartnerOutInc`, `PartnerOutName`, `TranTypeNameOut`, `SrcTownIncBack`, `SrcTownNameBack`, `SrcPortIncBack`, `SrcPortNameBack`, `SrcPortAliasBack`, `TrgTownIncBack`, `TrgTownNameBack`, `TrgPortIncBack`, `TrgPortNameBack`, `TrgPortAliasBack`, `SrcTimeBack`, `TrgTimeBack`, `FlyTimeBack` (в примере `07:25:00 (+1)`), `FlyTimeSpanBack` (с версии 2019.08);
  - цена: `CostTO` (стоимость «туда»), `CostBACK` (стоимость «обратно»), `TotalCost` (итоговая стоимость), `CurrencyInc`, `CurrencyAlias`, `Currencyname`, `price` (тоже подписано «итоговая стоимость»);
  - места: `BlockStatusIn`, `BlockStatusOut` — 0 мест нет / 1 места есть / 2 по запросу / 3 мест мало; `BlockCountIn`, `BlockCountOut` — текст статуса мест;
  - даты и класс: `checkIn` (дата вылета «туда»), `checkOut` (дата вылета «обратно»), `classKey`, `className`;
  - тариф: `UseFareOption` — возможность изменить тариф (см. `Tickets_PRICEDETAIL`, `Tickets_PRICEUPDATE`), с версии 2019.08;
  - без пояснений на странице (в примере пустые или только значение): `Spog`, `PortSrcHtmlMemo`, `PortTrgHtmlMemo`, `PortSrcHtmlMemoBack`, `PortTrgHtmlMemoBack`, `MostRelevant`, `offer_id`, `variant_id`, `StopInfoTo`, `StopInfoBack`, `StopsTo`, `StopsBack`, `external`, `FlyTimeMinTo`, `FlyTimeMinBack`, `baggage`, `baggageInfoTo`, `baggageInfoBack`, `HandLuggageInfoTo`, `HandLuggageInfoback`;
  - `segment_details` → `segment_detail` (детализация по сегментам для GDS-рейсов, все стыковочные рейсы): `DepartureAirportCode`, `ArrivalAirportCode`, `airline`, `marketing_airline`, `FlightNumber`, `datebeg`, `dateend` (формат `2016-07-13T10:00:00`).
- **Ошибки и ограничения:** `CHILD` + `INFANT` ≤ 3; `AGES` обязателен при детях; `DIRECT_FLIGHT` работает только при интеграции с GDS. Коды ошибок — на странице не сказано.
- **Примеры на странице:** XML-запрос, XML-ответ с комментариями к полям.
- **Связано:** `Tickets_SOURCES`, `Tickets_TARGETS`, `Tickets_CLASSES`, `Tickets_CURRENCIES`, `Tickets_AIRLINES`, `Tickets_TRANSPORTTYPES`, `Tickets_PRICEDETAIL`, `Tickets_PRICEUPDATE`.

### `Tickets_PricesWithSearchKey` — цены на билеты и ключ поиска

- **Файл:** `pages/tickets/priceswithsearchkey.txt`
- **Запрос:** тот же набор, что у `Tickets_PRICES`, но без алиасов и без `SHOW_SEGMENT_DETAILS`:
  - `SOURCE` (жирный) — идентификатор аэропорта вылета, `id` из `Tickets_SOURCES`.
  - `TARGET` (жирный) — идентификатор аэропорта прибытия, `id` из `Tickets_TARGETS`.
  - `CLASS` (жирный) — `id` из `Tickets_CLASSES`.
  - `CURRENCYINC` (жирный) — `id` из `Tickets_CURRENCIES`.
  - `ADULT` (жирный) — количество взрослых.
  - `CHILD` (не жирный) — количество детей; `CHILD` + `INFANT` не больше 3.
  - `INFANT` (не жирный) — количество младенцев; то же ограничение.
  - `AGES` (не жирный) — возраст детей (включая младенцев) через запятую; обязателен, если `CHILD` + `INFANT` > 0.
  - `CHECKIN` (жирный) — дата вылета.
  - `CHECKOUT` (не жирный) — дата прилёта; без него — поиск в один конец.
  - `YESPLACES` (не жирный) — `1`: только рейсы с местами; `0`: все.
  - `CHECKIN_DELTA` (не жирный) — integer, дней до/после `CHECKIN`; с версии 2018.03.
  - `CHECKOUT_DELTA` (не жирный) — integer, дней до/после `CHECKOUT`; с версии 2018.03.
  - `AIRLINE` (не жирный) — `id` из `Tickets_AIRLINES`; с версии 2018.03.
  - `DIRECT_FLIGHT` (не жирный) — `1`: без пересадок; `0`: все. С версии 2018.07 и при интеграции с GDS.
  - `WITH_CHARTER` (не жирный) — по умолчанию 1; с версии 2020.04.
  - `WITH_REGULAR` (не жирный) — по умолчанию 1; с версии 2020.04.
  - `TRANSPORTTYPE` (не жирный) — `id` из `Tickets_TRANSPORTTYPES`; с версии 2021.03.
- **Ответ:** корень в примере — `Tickets_PRICES` (не `Tickets_PricesWithSearchKey`). Внутри: `prices` → `items` → `item` и рядом с `prices` — `searchKey` (в примере GUID). Поля `item` те же, что у `Tickets_PRICES`, с отличиями: есть `DateBegBack` (дата вылета рейса «обратно») и `DateEndBack` (дата прилёта рейса «обратно»); блока `segment_details` нет.
- **Ошибки и ограничения:** версия появления метода — на странице не сказано. Для чего нужен `searchKey` и куда его передавать — на странице не сказано. Коды ошибок — на странице не сказано.
- **Примеры на странице:** XML-запрос, XML-ответ с комментариями к полям.
- **Связано:** те же справочники, что у `Tickets_PRICES`; `Tickets_PRICEDETAIL`, `Tickets_PRICEUPDATE` (упомянуты в комментарии к `UseFareOption`).

### `Tickets_PRICEINFO` — описание выбранного предложения

- **Файл:** `pages/tickets/priceinfo.txt`
- **Запрос:**
  - `TICKET` (жирный) — идентификатор предложения, поле `id` из ответа `Tickets_PRICES`.
  - `CURRENCY` (не жирный) — идентификатор валюты, поле `id` из ответа `Tickets_CURRENCIES`.
- **Ответ:** корень `Tickets_PRICEINFO`:
  - `id`, `price`, `currency`, `currencyKey`, `adult`, `child`, `infant`;
  - `freights` → `freight` (по одному на рейс): `date` (формат `04.05.2021`), `key`, `name`, `transportCompanyKey`, `transportCompany`, `transportCompanyAlias` (IATA-код перевозчика, с версии 2022.02), `transportTypeKey`, `transportType`, `durationMinutes` (время в пути, с версии 2022.02);
  - `departure` и `arrival`: `portKey`, `port`, `portAlias`, `time`, `townKey`, `town`;
  - `places` → `place`: `class`, `classKey` (идентификатор класса мест, с версии 2022.02), `status` (в примере `yesplace`), `placeTotal`, `baggage`;
  - `stops`: `count` (количество пересадок, с версии 2022.02), `info` (примечание о пересадках, с версии 2022.02).
- **Ошибки и ограничения:** метод с версии 2020.04. Коды ошибок — на странице не сказано.
- **Примеры на странице:** XML-ответ. Примера запроса нет.
- **Связано:** `Tickets_PRICES`, `Tickets_CURRENCIES`.

### `Tickets_PRICEDETAIL` — варианты цены (тарифы) для выбранного предложения

- **Файл:** `pages/tickets/pricedetail.txt`
- **Запрос:**
  - `TICKET` (жирный) — идентификатор предложения, поле `id` из ответа `Tickets_PRICES`.
- **Ответ:** корень `Tickets_PRICEDETAIL` → `items` → `item`: `id` (идёт в `FARE` метода `Tickets_PRICEUPDATE`), `name`, `fare_name`, `price` (в примере — разница: `-4000.00`, `4000.00` или текст «Без доплат»), `currency` (пусто у варианта «Без доплат»), `baggage`, `fare`, `service`, `seats`, `checked` (в примере 1 у варианта «Без доплат»), `refund`, `fare_price`, `current_price`. Значения полей на странице не расшифрованы.
- **Ошибки и ограничения:** метод с версии 2019.08. Коды ошибок — на странице не сказано.
- **Примеры на странице:** XML-ответ (три тарифа). Примера запроса нет.
- **Связано:** `Tickets_PRICES` (поле `UseFareOption`), `Tickets_PRICEUPDATE`.

### `Tickets_PRICEUPDATE` — сохраняет выбранный тариф для последующего бронирования

- **Файл:** `pages/tickets/priceupdate.txt`
- **Запрос:**
  - `FARE` (жирный) — идентификатор варианта, поле `id` из ответа `Tickets_PRICEDETAIL`.
- **Ответ:** корень `Tickets_PRICEUPDATE`: `price`, `baggage`, `baggageInfoTo`, `baggageInfoBack` (в примере `1PC`). Поля не расшифрованы.
- **Ошибки и ограничения:** метод с версии 2019.08. Коды ошибок — на странице не сказано.
- **Примеры на странице:** XML-ответ. Примера запроса нет.
- **Связано:** `Tickets_PRICEDETAIL`; затем бронирование (`Tickets_BRON` — ⚠ вывод, на странице сказано только «для последующего бронирования»).

### `Tickets_CALC` — итоговая стоимость заявки

- **Файл:** `pages/tickets/calc.txt`
- **Запрос:** POST с `Content-type: application/xml`, корень `Tickets_CALC` → `claimDocument` → `peoples` → `people`. Обязательность атрибутов словами не названа; все имена на странице выделены жирным.
  - Атрибуты `claimDocument`:
    - `catalogKey` — id предложения из результатов `Tickets_PRICES`;
    - `currencyKey` — id валюты из `Tickets_CURRENCIES`, в которой ожидаются результаты (с версии 2020.02).
  - Атрибуты `people`:
    - `key` — порядковый номер туриста;
    - `sex` — пол, `MALE` / `FEMALE` в верхнем регистре;
    - `human` — определение, `MR` / `MRS` / `CHD` / `INF` в верхнем регистре;
    - `name` — ФИО по-русски;
    - `lname` — ФИО по-латински;
    - `born` — дата рождения (в примере `1959-06-24`);
    - `pserie` — серия паспорта;
    - `pnumber` — номер паспорта;
    - `pexpire` — дата окончания действия паспорта;
    - `pgiven` — дата выдачи паспорта;
    - `pgivenorg` — кем выдан паспорт;
    - `nationalityKey` — код страны гражданства (список — через «XML-шлюз и WEB-сервисы», ссылка `samotour:xml_gate`);
    - `bornplaceKey` — код страны рождения (список — там же);
    - `address` — адрес туриста;
    - `phone` — номер телефона;
    - `mobile` — номер мобильного телефона;
    - `email` — адрес электронной почты;
    - `inn` — ИНН туриста;
    - `identity_document` — тип документа: 1 паспорт, 2 свидетельство о рождении, 3 заграничный паспорт, 0 иной документ.
  - В зависимости от настроек обязательных полей тура могут потребоваться дополнительные поля.
- **Ответ:** корень `Tickets_CALC`: `price` (итоговая стоимость), `currency` (краткое название валюты), `currencyKey` (код валюты), `gdsTransport` (доп. информация о бронировании регулярных рейсов, с версии 2020.04): `note` (информация от поставщика), `errorKey` (код ошибки от поставщика), `error` (текст ошибки от поставщика); `commission` (сумма комиссии, с версии 2021.01); `guid` (GUID заявки, с версии 2022.06).
- **Ошибки и ограничения:** итоговая стоимость включает стоимость рейсов и обязательных дополнительных услуг (например доплаты). Ошибки поставщика приходят в `gdsTransport/errorKey` и `gdsTransport/error`. Собственные коды ошибок метода — на странице не сказано.
- **Примеры на странице:** XML-запрос, XML-ответ с комментариями.
- **Связано:** `Tickets_PRICES`, `Tickets_CURRENCIES`, `Tickets_BRON` (тот же формат запроса).

### `Tickets_BRON` — бронирует заявку с выбранными авиабилетами

- **Файл:** `pages/tickets/bron.txt`
- **Запрос:** POST с `Content-type: application/xml`, корень `Tickets_BRON` → `claimDocument` → `peoples` → `people`, плюс элементы `note` и `claimNote`. Обязательность словами не названа; все имена выделены жирным.
  - Атрибуты `claimDocument`:
    - `catalogKey` — id предложения из результатов `Tickets_PRICES`;
    - `currencyKey` — id валюты из `Tickets_CURRENCIES`, в которой ожидаются результаты (здесь указано «с версии 2021.01»).
  - Атрибуты `people` — те же 19, что у `Tickets_CALC`: `key`, `sex` (`MALE` / `FEMALE`), `human` (`MR` / `MRS` / `CHD` / `INF`), `name`, `lname`, `born`, `pserie`, `pnumber`, `pexpire`, `pgiven`, `pgivenorg`, `nationalityKey`, `bornplaceKey`, `address`, `phone`, `mobile`, `email`, `inn`, `identity_document` (1 паспорт, 2 свидетельство о рождении, 3 заграничный паспорт, 0 иной документ).
  - Другие элементы:
    - `note` — любое примечание (в примере «Примечание заказчика»);
    - `claimNote` — если нужно связать текущую заявку с ранее созданной(ыми), с версии 2025.04. В примере значение `1{2000410,2000411,2000412}`; формат на странице не объяснён.
  - В зависимости от настроек обязательных полей тура могут потребоваться дополнительные поля.
- **Ответ:** корень `Tickets_BRON`: `claim` (номер заявки), `price` (итоговая стоимость), `currency` (краткое название валюты), `currencyKey` (код валюты), `gdsTransport` (с версии 2020.04): `note`, `errorKey`, `error`; `guid` (GUID заявки, с версии 2022.06). Поля `commission`, которое есть у `Tickets_CALC`, здесь нет.
- **Ошибки и ограничения:** после сохранения итоговая стоимость включает стоимость рейсов и обязательных дополнительных услуг (например доплаты). Ошибки поставщика — в `gdsTransport/errorKey` и `gdsTransport/error`. Собственные коды ошибок — на странице не сказано.
- **Примеры на странице:** XML-запрос, XML-ответ с комментариями.
- **Связано:** `Tickets_PRICES`, `Tickets_CURRENCIES`, `Tickets_CALC`.

## Страницы без метода

Таких страниц в разделе нет: все 16 файлов описывают по одному методу.

## Неясности и противоречия

- Обязательность параметров нигде не названа словами, только выделение жирным (все файлы). В `calc.txt` и `bron.txt` жирным выделены все атрибуты подряд, включая явно дополнительные (`inn`, `address`), так что там выделение обязательность не показывает.
- `currencyKey`: в `calc.txt` — «появился в версии 2020.02», в `bron.txt` — «появился в версии 2021.01».
- `SUGGEST`: в `sources.txt` — «с версии 2019.12», в `targets.txt` — «с версии 2019.1».
- `airlines.txt`: версия метода записана как «2018.3» (в других местах формат «2018.03»); закрывающий тег в примере ответа — `</HTickets_AIRLINES>` (опечатка).
- `currencyes.txt`: имя страницы с опечаткой; корневой тег ответа в примере — `currency_CURRENCIES`, а не `Tickets_CURRENCIES`.
- `priceswithsearchkey.txt`: корневой тег ответа — `Tickets_PRICES`; назначение `searchKey` не объяснено; версия метода не указана; нет параметров `SOURCE_ALIAS` / `TARGET_ALIAS` и `SHOW_SEGMENT_DETAILS`, которые есть в `prices.txt`.
- `prices.txt`: два поля подписаны «итоговая стоимость» с разными значениями в примере — `TotalCost` = 469.54 и `price` = 2469.54; разница не объяснена. Около 20 полей ответа без пояснений (перечислены выше). Незакрытые/несовпадающие теги в примере: `<baggageInfoBack></baggageInfoback>`; имена `HandLuggageInfoback` и `Currencyname` с нестандартным регистром.
- `prices.txt` / `priceswithsearchkey.txt`: статусы мест `BlockStatusIn` / `BlockStatusOut` (0 нет / 1 есть / 2 по запросу / 3 мало) не совпадают с кодами календаря в `checkins.txt` (0 нет цен / 1 по запросу / 2 много / 3 мало / 5 GDS / 6 стоп) — это разные шкалы.
- `checkins.txt`, `checkouts.txt`: в примерах `validDates` встречается символ `4`, которого нет в списке статусов. Код `4` не описан.
- `checkouts.txt`: неясно, относительно какой даты «туда» считается доступность обратных билетов — параметра даты нет.
- `all.txt`: описание обещает «данные для всех фильтров», но в примере нет авиакомпаний, а `CLASSES` / `CURRENCIES` / `TRANSPORTTYPES` от маршрута не зависят; поля не расшифрованы.
- `priceinfo.txt`: в примере несовпадающие теги `<transportCompanyAlias>XX</transportCompany>`; `stops/info` в примере равно `0`, хотя подписано «примечание о пересадках»; возможные значения `status` (кроме `yesplace`) не перечислены.
- `pricedetail.txt`: поле `price` в примере бывает числом и текстом («Без доплат»); смысл `checked`, `fare_price`, `current_price`, `seats`, `refund`, `service` не объяснён.
- `calc.txt`: в тексте перед примером стоит оборванное слово «bron» (строка 11) — похоже на остаток правки.
- `calc.txt`: ответ содержит `guid` «GUID заявки», хотя метод только считает стоимость и заявку не создаёт (по описанию).
- `bron.txt`: формат `claimNote` (`1{2000410,2000411,2000412}`) не объяснён.
- `transporttypes.txt`: в описании сказано «на установленном маршруте», но параметров маршрута у метода нет.
- `sources.txt` / `targets.txt`: набор полей различается (`port` только в sources, `is_port` только в targets); в примерах IATA Паттайи записан по-разному — `UTP` и `UPT`.

## Прочитанные файлы

| Файл | Строк |
|---|---|
| `pages/tickets/airlines.txt` | 41 |
| `pages/tickets/all.txt` | 68 |
| `pages/tickets/bron.txt` | 83 |
| `pages/tickets/calc.txt` | 73 |
| `pages/tickets/checkins.txt` | 48 |
| `pages/tickets/checkouts.txt` | 46 |
| `pages/tickets/classes.txt` | 37 |
| `pages/tickets/currencyes.txt` | 39 |
| `pages/tickets/pricedetail.txt` | 64 |
| `pages/tickets/priceinfo.txt` | 107 |
| `pages/tickets/prices.txt` | 160 |
| `pages/tickets/priceswithsearchkey.txt` | 142 |
| `pages/tickets/priceupdate.txt` | 21 |
| `pages/tickets/sources.txt` | 64 |
| `pages/tickets/targets.txt` | 60 |
| `pages/tickets/transporttypes.txt` | 26 |

Всего: 16 файлов, 1079 строк.
