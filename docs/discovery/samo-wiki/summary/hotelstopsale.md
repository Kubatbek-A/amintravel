# HotelStopsale — остановки продаж в гостиницах

Страниц: 5. Исходники: `pages/hotelstopsale/`.

## Коротко

- Раздел показывает, где и на какие даты туроператор остановил продажу мест в гостиницах.
- Четыре справочника сужают выбор, пятый метод отдаёт сами остановки. Порядок на главной странице API: `HotelStopsale_TOWNFROMS` → `HotelStopsale_STATES` → `HotelStopsale_TOWNS` → `HotelStopsale_HOTELS` → `HotelStopsale_STOP_SALES`.
- Справочники возвращают только те значения, по которым остановки продаж есть.
- Ни один параметр в разделе не выделен жирным и не назван обязательным. Версий и кодов ошибок на страницах нет.
- Примеры только в XML.

## Методы

| Метод (`action`) | Что делает | Файл |
|---|---|---|
| `HotelStopsale_TOWNFROMS` | Города вылета, из которых есть туры в страну с остановкой продаж | `pages/hotelstopsale/townfroms.txt` |
| `HotelStopsale_STATES` | Страны для города вылета, в которых есть остановки продаж | `pages/hotelstopsale/states.txt` |
| `HotelStopsale_TOWNS` | Города, в отелях которых есть остановка продаж | `pages/hotelstopsale/towns.txt` |
| `HotelStopsale_HOTELS` | Отели, по которым есть остановки продаж | `pages/hotelstopsale/hotels.txt` |
| `HotelStopsale_STOP_SALES` | Все остановки продаж для гостиницы, города или страны | `pages/hotelstopsale/stop_sales.txt` |

## Подробно

### `HotelStopsale_TOWNFROMS` — города вылета, из которых есть туры в страну с остановкой продаж в гостинице

- **Файл:** `pages/hotelstopsale/townfroms.txt`
- **Запрос:** входных параметров нет.
- **Ответ:** `HotelStopsale_TOWNFROMS` → `items` → `item`: `id`, `name` (латиницей, `Moscow`), `nameAlt` (кириллицей, «Москва»), `stateKey`, `selected` (`1` или пусто).
- **Ошибки и ограничения:** на странице не сказано.
- **Примеры на странице:** XML-ответ.
- **Связано:** `id` идёт в `TOWNFROMINC` остальных методов (⚠ вывод по имени параметра; ссылок на странице нет).

### `HotelStopsale_STATES` — страны, доступные для города вылета, в которых есть остановки продаж

- **Файл:** `pages/hotelstopsale/states.txt`
- **Запрос:** `TOWNFROMINC` (не сказано) — идентификатор города вылета.
- **Ответ:** `HotelStopsale_STATES` → `items` → `item`: `id`, `name` («Турция»), `selected` (`0`/`1`), `stateISO` (`TUR`), `nameAlt` (`Turkey`).
- **Ошибки и ограничения:** на странице не сказано.
- **Примеры на странице:** XML-запрос, XML-ответ.
- **Связано:** на странице не сказано. ⚠ вывод: `id` идёт в `STATEINC`.

### `HotelStopsale_TOWNS` — города, в отелях которых есть остановка продаж

- **Файл:** `pages/hotelstopsale/towns.txt`
- **Запрос:**
  - `STATEINC` (не сказано) — идентификатор страны назначения;
  - `TOWNFROMINC` (не сказано) — идентификатор города вылета.
- **Ответ:** `HotelStopsale_TOWNS` → `items` → `item`: `id`, `name` (`Antalya`), `selected`.
- **Ошибки и ограничения:** на странице не сказано.
- **Примеры на странице:** XML-запрос, XML-ответ.
- **Связано:** на странице не сказано. ⚠ вывод: `id` идёт в `TOWNTO`.

### `HotelStopsale_HOTELS` — отели, по которым есть остановки продаж

- **Файл:** `pages/hotelstopsale/hotels.txt`
- **Запрос:**
  - `STATEINC` (не сказано) — идентификатор страны назначения;
  - `TOWNFROMINC` (не сказано) — идентификатор города вылета;
  - `TOWNTO` (не сказано) — город, в котором находятся гостиницы.
- **Ответ:** `HotelStopsale_HOTELS` → `items` → `item`: `id`, `name` (`Adora Golf Resort`), `town` («Анталия»), `star` (`*****`), `starKey`, `enable` (в примере `1`), `selected`.
- **Ошибки и ограничения:** на странице не сказано.
- **Примеры на странице:** XML-запрос, XML-ответ.
- **Связано:** на странице не сказано. ⚠ вывод: `id` идёт в `HOTELINC`.

### `HotelStopsale_STOP_SALES` — все остановки продаж для гостиницы, города или страны

- **Файл:** `pages/hotelstopsale/stop_sales.txt`
- **Запрос:**
  - `STATEINC` (не сказано) — идентификатор страны назначения;
  - `TOWNFROMINC` (не сказано) — идентификатор города вылета;
  - `TOWNTO` (не сказано) — идентификатор города с отелями;
  - `HOTELINC` (не сказано) — идентификатор отеля.
- **Ответ:** `HotelStopsale_STOP_SALES` → `items` → `item`:
  - остановка: `id`, `type` (в примере `1`), `dateBeg`, `dateEnd` (формат в примере `20140219` — ГГГГММДД), `note` (текст, «Тест остановки»);
  - гостиница: `hotel`, `hotelKey`, `hotelUrl` (ссылка на страницу отеля в системе бронирования);
  - условия, к которым относится остановка: `spo` (в примере `SPO--MOW`), `nights` (в примере `0`), `room`, `htPlace`, `meal`, `mealKey` (в примере `-2147483647`), `partner`, `programType` (в примере пустые).
- **Ошибки и ограничения:** на странице не сказано.
- **Примеры на странице:** XML-запрос (все четыре параметра), XML-ответ.
- **Связано:** на странице не сказано.

## Страницы без метода

В разделе нет.

## Неясности и противоречия

- Во всех пяти файлах не сказано, какие параметры обязательны. В `pages/hotelstopsale/stop_sales.txt` описание «для: гостиницы, города или страны» намекает, что `TOWNTO` и `HOTELINC` можно не передавать (⚠ вывод), но прямо этого нет.
- `pages/hotelstopsale/stop_sales.txt`: поле `type` не расшифровано; значение `mealKey` = `-2147483647` и `nights` = `0` не объяснены (⚠ вывод: «любое питание», «любое число ночей»).
- `pages/hotelstopsale/stop_sales.txt`: поля `room`, `htPlace`, `meal`, `partner`, `programType`, `spo` не описаны словами.
- `pages/hotelstopsale/hotels.txt`: поле `enable` не объяснено.
- `pages/hotelstopsale/townfroms.txt`: у Москвы и Санкт-Петербурга `stateKey` = `6`, а в `pages/hotelstopsale/states.txt` `id` 6 — Турция. Что значит `stateKey` у города вылета — не сказано.
- `pages/hotelstopsale/hotels.txt` называет `TOWNTO` «город», а `pages/hotelstopsale/stop_sales.txt` — «идентификатор города»; в примерах значения разные (22 и 15) при одном и том же отеле.
- `name`/`nameAlt` непоследовательны: в `townfroms.txt` `name` латиницей и `nameAlt` кириллицей, в `states.txt` наоборот.
- Версия, с которой раздел доступен, не указана; кодов ошибок и JSON-примеров нет.

## Прочитанные файлы

Число строк — по `wc -l`.

| Файл | Строк |
|---|---|
| `pages/hotelstopsale/hotels.txt` | 38 |
| `pages/hotelstopsale/states.txt` | 39 |
| `pages/hotelstopsale/stop_sales.txt` | 49 |
| `pages/hotelstopsale/townfroms.txt` | 31 |
| `pages/hotelstopsale/towns.txt` | 32 |
