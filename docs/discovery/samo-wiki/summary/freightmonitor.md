# FreightMonitor — наличие мест на рейсах (монитор рейсов)

Страниц: 6. Исходники: `pages/freightmonitor/`.

## Коротко

- Раздел показывает наличие мест на рейсах: справочники городов вылета и назначения, авиакомпании и сам список рейсов с местами по классам.
- Порядок по смыслу параметров (⚠ вывод, сценария на страницах нет): `FreightMonitor_SOURCES` → `FreightMonitor_TARGETS` → `FreightMonitor_AIRLINES` (или всё сразу `FreightMonitor_ALL`) → `FreightMonitor_FREIGHTS`.
- Отдельный метод `FreightMonitor_FREIGHTSBYPACKET` показывает транспорт для уже найденного пакетного тура (по `id` из поиска туров, страница `onlinest:api:searchtour:prices`).
- Идентификатор пункта — либо город (`2`), либо «город.порт» через точку (`2.2`); порт `0` означает «Все» (`2.0` — «Москва - Все»).
- Параметры передаются как XML `<data>…</data>` (так в примерах). Цен в этом разделе нет — только места.
- Обязательность параметров почти нигде не указана: жирным выделен только `CATCLAIM` у `FreightMonitor_FREIGHTSBYPACKET`. Коды ошибок не описаны.

## Методы

| Метод (`action`) | Что делает | Файл |
|---|---|---|
| `FreightMonitor_SOURCES` | Все доступные города вылета | `pages/freightmonitor/sources.txt` |
| `FreightMonitor_TARGETS` | Доступные города назначения | `pages/freightmonitor/targets.txt` |
| `FreightMonitor_AIRLINES` | Доступные авиакомпании | `pages/freightmonitor/airlines.txt` |
| `FreightMonitor_ALL` | Города вылета, назначения и авиакомпании одним ответом | `pages/freightmonitor/all.txt` |
| `FreightMonitor_FREIGHTS` | Наличие мест на рейсах туда и обратно | `pages/freightmonitor/freights.txt` |
| `FreightMonitor_FREIGHTSBYPACKET` | Доступный транспорт для найденного пакетного тура | `pages/freightmonitor/freightsbypacket.txt` |

## Подробно

### `FreightMonitor_SOURCES` — все доступные города вылета

- **Файл:** `pages/freightmonitor/sources.txt`
- **Запрос:** параметров нет («Нет»).
- **Ответ:** корень `FreightMonitor_SOURCES` → `items` → `item`: `id` (вида `2.4`), `name` («Москва - Домодедово»), `portKey`, `townKey`, `stateKey`, `port`, `town`, `state`, `stateISO` (в примере трёхбуквенный: `RUS`), `townIATA`. Поля на странице не расшифрованы.
- **Ошибки и ограничения:** доступно с версии 2016.11. Коды ошибок — на странице не сказано.
- **Примеры на странице:** XML-ответ.
- **Связано:** `id` идёт в `SOURCE` остальных методов раздела (⚠ вывод, ссылок на странице нет).

### `FreightMonitor_TARGETS` — доступные города назначения

- **Файл:** `pages/freightmonitor/targets.txt`
- **Запрос:**
  - `SOURCE` (обязательность не сказана) — идентификатор города вылета, либо города и порта вылета через точку, например `2.2`.
- **Ответ:** корень `FreightMonitor_TARGETS` → `items` → `item`: `id`, `name`, `portKey`, `townKey`, `stateKey`, `port`, `town`, `state`, `stateISO`, `townIATA` — тот же набор, что у `FreightMonitor_SOURCES`. Встречаются записи с портом «Все» (`id` = `4.0`, `portKey` = 0).
- **Ошибки и ограничения:** доступно с версии 2016.11. Коды ошибок — на странице не сказано.
- **Примеры на странице:** XML-запрос, XML-ответ.
- **Связано:** `FreightMonitor_SOURCES` (⚠ вывод, ссылок на странице нет).

### `FreightMonitor_AIRLINES` — доступные авиакомпании

- **Файл:** `pages/freightmonitor/airlines.txt`
- **Запрос:**
  - `SOURCE` (обязательность не сказана) — идентификатор города вылета.
  - `TARGET` (обязательность не сказана) — идентификатор города прилёта.
- **Ответ:** корень `FreightMonitor_AIRLINES` → `items` → `item`: `id`, `name`.
- **Ошибки и ограничения:** версия появления — на странице не сказано (единственная страница раздела без пометки о версии). Коды ошибок — на странице не сказано.
- **Примеры на странице:** XML-запрос, XML-ответ.
- **Связано:** `id` идёт в `AIRLINE` метода `FreightMonitor_FREIGHTS` (⚠ вывод, ссылок на странице нет).

### `FreightMonitor_ALL` — все доступные данные в зависимости от входных параметров

- **Файл:** `pages/freightmonitor/all.txt`
- **Запрос:**
  - `SOURCE` (обязательность не сказана) — идентификатор города вылета (в примере `2.0`).
  - `TARGET` (обязательность не сказана) — идентификатор города прилёта (в примере `10.6`).
- **Ответ:** корень `FreightMonitor_ALL` с тремя группами:
  - `SOURCES` → `SOURCE`: `id`, `name`, `portKey`, `townKey`, `stateKey`, `port`, `town`, `state`, `stateISO`, `townIATA`;
  - `TARGETS` → `TARGET`: те же поля;
  - `AIRLINES` → `AIRLINE`: `id`, `name`.
- **Ошибки и ограничения:** доступно с версии 2016.11. Коды ошибок — на странице не сказано.
- **Примеры на странице:** XML-запрос, XML-ответ.
- **Связано:** объединяет `FreightMonitor_SOURCES`, `FreightMonitor_TARGETS`, `FreightMonitor_AIRLINES` (⚠ вывод по составу ответа).

### `FreightMonitor_FREIGHTS` — наличие мест на рейсах

- **Файл:** `pages/freightmonitor/freights.txt`
- **Запрос** (обязательность ни у одного параметра не сказана):
  - `SOURCE` — идентификатор города вылета.
  - `TARGET` — идентификатор города прилёта (в примере `7496.13258`, то есть город.порт).
  - `CHECKIN` — дата вылета туда (в примере `20161212`).
  - `CHECKOUT` — дата вылета обратно.
  - `AIRLINE` — идентификатор авиакомпании.
  - `PLUS_MINUS` — диапазон дней для учёта при поиске дат вылета из `SOURCE`.
  - `PLUS_MINUS_BACK` — диапазон дней для учёта при поиске дат вылета из `TARGET`; с версии 2020.04.
- **Ответ:** корень `FreightMonitor_FREIGHTS` с двумя группами: `direct` → `direct` (рейсы туда) и `back` → `back` (рейсы обратно) — внешний и внутренний теги называются одинаково. В каждом рейсе:
  - `date`, `key`, `name` (название рейса; в примере бывают служебные «ТУДА: БЕЗ ПЕРЕЛЕТА», «ОБРАТНО: БЕЗ ПЕРЕЛЕТА»), `transportCompanyKey`, `transportCompany`, `transportTypeKey`, `transportType`;
  - `departure` и `arrival`: `portKey`, `port`, `portAlias`, `time`;
  - `places` → `place` (по одному на класс): `class` (в примере `econom`, `busines`, `comfort`, `premium`), `status` (в примере `yesplace`, `noplace`), `placeTotal` (в примере пусто).
- **Ошибки и ограничения:** доступно с версии 2016.11. Полный список значений `status` и смысл `placeTotal` — на странице не сказано. Коды ошибок — на странице не сказано.
- **Примеры на странице:** XML-запрос, XML-ответ.
- **Связано:** `FreightMonitor_SOURCES`, `FreightMonitor_TARGETS`, `FreightMonitor_AIRLINES` (⚠ вывод, ссылок на странице нет).

### `FreightMonitor_FREIGHTSBYPACKET` — доступный транспорт к найденному пакетному туру

- **Файл:** `pages/freightmonitor/freightsbypacket.txt`
- **Запрос:**
  - `CATCLAIM` (жирный; ⚠ вывод: обязательный) — идентификатор пакетного тура, `id` из результатов страницы `onlinest:api:searchtour:prices` (длинная hex-строка `0x…`).
- **Ответ:** корень `FreightMonitor_FREIGHTSBYPACKET` → `routes` → `route` (в примере два: туда и обратно):
  - `info`: `date`, `sourceTown`, `targetTown`;
  - `freights` → `freight`: `key`, `name`, `transportCompanyKey`, `transportCompany`, `transportCompanyLogo`, `transportTypeKey`, `transportType`;
  - `departure` и `arrival`: `portKey` (в примере `-2147483647`), `port` (в примере `Any`), `portAlias`, `time`;
  - `places` → `place`: `class` (`econom`, `busines`, `comfort`, `premium`), `status` (`yesplace`, `noplace`), `placeTotal`, `baggage` → `baggage`, `baggageHand`, `baggageInfant` (в примере 20, 5, 3; единицы не указаны).
- **Ошибки и ограничения:** доступно с версии 2018.06. Коды ошибок — на странице не сказано.
- **Примеры на странице:** XML-запрос, XML-ответ.
- **Связано:** поиск туров, страница `onlinest:api:searchtour:prices` (раздел `searchtour`).

## Страницы без метода

Таких страниц в разделе нет: все 6 файлов описывают по одному методу.

## Неясности и противоречия

- Ни на одной странице нет расшифровки полей ответа — только примеры (все файлы).
- Обязательность параметров не указана нигде, кроме выделения `CATCLAIM` жирным (`freightsbypacket.txt`). В частности неясно, можно ли вызывать `FreightMonitor_FREIGHTS` без `CHECKOUT` или `AIRLINE` (`freights.txt`).
- `airlines.txt`: нет пометки о версии, в отличие от остальных страниц раздела.
- `all.txt`: описание «все доступные данные, в зависимости от входных параметров» не объясняет, как именно `SOURCE` / `TARGET` влияют на ответ; в примере при `SOURCE` = `2.0` возвращены и другие города вылета (Санкт-Петербург).
- Формат идентификаторов в примерах разный: `2` (`airlines.txt`, `freights.txt`, `targets.txt`), `2.0` и `10.6` (`all.txt`), `7496.13258` (`freights.txt`). Правило «город или город.порт» названо только в `targets.txt`.
- `freights.txt`: класс записан как `busines` (с одной `s`) — так же в `freightsbypacket.txt`; значения `status` полностью не перечислены; `placeTotal` и `time` в примере пустые.
- `freights.txt`: в примере запрошена авиакомпания `107541`, а в ответе рейсы компаний с ключами `1` и `10` — пример ответа с запросом не согласован.
- `freightsbypacket.txt`: `portKey` = `-2147483647` и `port` = `Any` в примере не объяснены; единицы багажа не указаны; `baggage` вложен в `baggage` (одинаковые имена).
- Примеры данных содержат явно тестовые значения: `townIATA` Мадрида — `FRU`, Мармариса — `ммм`, Даламана — пусто (`all.txt`, `targets.txt`).
- Формат `stateISO` здесь трёхбуквенный (`RUS`), а в разделе `tickets` в том же по названию поле — вида `RU-MOW` (сравнение с `pages/tickets/sources.txt`).

## Прочитанные файлы

| Файл | Строк |
|---|---|
| `pages/freightmonitor/airlines.txt` | 33 |
| `pages/freightmonitor/all.txt` | 171 |
| `pages/freightmonitor/freights.txt` | 168 |
| `pages/freightmonitor/freightsbypacket.txt` | 170 |
| `pages/freightmonitor/sources.txt` | 43 |
| `pages/freightmonitor/targets.txt` | 121 |

Всего: 6 файлов, 706 строк.
