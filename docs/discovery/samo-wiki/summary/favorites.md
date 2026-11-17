# Favorites — избранное: сохранить найденный тур, получить список, удалить, включить оповещение о цене

Страниц: 4. Исходники: `pages/favorites/`.

## Коротко

- Раздел хранит «избранные» результаты поиска туров и следит за изменением их цены.
- Порядок: найти тур через `SearchTour_PRICES` → `Favorites_ADD` с его `id` → `Favorites_RESULT` (список) → `Favorites_REMOVE` или `Favorites_TOGGLE_NOTIFY` по `id` записи избранного.
- У записи избранного свой идентификатор — GUID вида `4E618771-FA4E-41BD-8472-BD34CCF20B05`; это не то же, что `CATCLAIM`.
- Доступно с версии 2022.09.
- Обязательность словами не названа; часть параметров выделена жирным. ⚠ вывод: жирный = обязательный.
- Цены в ответах — строки с запятой (`1000,00`). Чьё это избранное (какого пользователя) — на страницах не сказано.

## Методы

| Метод (`action`) | Что делает | Файл |
|---|---|---|
| `Favorites_ADD` | Добавляет результат поиска в избранное | `pages/favorites/add.txt` |
| `Favorites_REMOVE` | Удаляет результат поиска из избранного | `pages/favorites/remove.txt` |
| `Favorites_RESULT` | Возвращает список избранных предложений | `pages/favorites/result.txt` |
| `Favorites_TOGGLE_NOTIFY` | Переключает флаг «Оповещение об изменении цены» | `pages/favorites/toggle_notify.txt` |

## Подробно

### `Favorites_ADD` — добавление результата поиска в избранное

- **Файл:** `pages/favorites/add.txt`
- **Запрос:**
  - `CATCLAIM` (выделен жирным; обязательность словами не сказана) — идентификатор пакетного тура, `id` из ответа `SearchTour_PRICES` (длинная строка `0x…`);
  - `SUBSCRIBE` (не выделен; есть значение по умолчанию) — флаг подписки на уведомления об изменении цены, `1`/`0`; по умолчанию `0`.
- **Ответ:** `Favorites_ADD` (один объект): `id` (GUID записи избранного), `autoUpdate` (в примере `1`), `validTill` (`20240501`, ГГГГММДД), `packetType` (`0`), `packetKey` (длинная строка `0x…`), `price` (`1000,00`).
- **Ошибки и ограничения:** с версии 2022.09. Коды ошибок не названы.
- **Примеры на странице:** XML-запрос, XML-ответ.
- **Связано:** `SearchTour_PRICES` (`pages/searchtour/prices.txt`) — источник `CATCLAIM`.

### `Favorites_REMOVE` — удаление результата поиска из избранного

- **Файл:** `pages/favorites/remove.txt`
- **Запрос:** `FAVORITEID` (выделен жирным; обязательность словами не сказана) — идентификатор результата поиска, `id` из ответа `Favorites_RESULT`.
- **Ответ:** `Favorites_REMOVE` (один объект): `id`, `validTill`, `autoUpdate`, `packetType`, `packetKey`, `previousPrice` (`1000,00`), `deleted` (`1`).
- **Ошибки и ограничения:** с версии 2022.09. Коды ошибок не названы.
- **Примеры на странице:** XML-запрос, XML-ответ.
- **Связано:** `Favorites_RESULT`.

### `Favorites_RESULT` — получение списка избранных предложений

- **Файл:** `pages/favorites/result.txt`
- **Запрос:** на странице не сказано (раздела «Входные параметры» нет вообще).
- **Ответ:** `Favorites_RESULT` → `items` → `item`:
  - запись избранного: `id` (GUID), `validTill`, `autoUpdate`, `packetType`, `packetKey`;
  - цены: `initialPrice` (`1000,00`), `previousPrice` (`1500,00`), `priceOld` (`1200,00`), `currencyKey`, `currency` (`USD`), `convertedPrice` (`18030 RUB`);
  - направление: `stateFromKey`, `townFromKey`, `stateKey`;
  - даты: `checkIn`, `checkOut`, `nights` (`13`), `hnights` (`10`);
  - тур: `tourKey`, `tour`, `tourUrl`, `spoKey`, `programTypeKey`;
  - отель: `hotelKey`, `hotel`, `hotelUrl`, `starKey`, `star`;
  - номер и питание: `roomKey`, `room`, `htPlaceKey`, `htPlace` (`SNGL`), `mealKey`, `meal` (`UAI`), `mealUrl`, `mealNote`;
  - туристы: `PeopleCount` (`6`), `adult` (`2`), `child` (`3`), `infant` (`1`).
- **Ошибки и ограничения:** с версии 2022.09. Коды ошибок не названы.
- **Примеры на странице:** XML-ответ (две записи).
- **Связано:** `id` записи идёт в `FAVORITEID` методов `Favorites_REMOVE` и `Favorites_TOGGLE_NOTIFY`.

### `Favorites_TOGGLE_NOTIFY` — переключение флага «Оповещение об изменении цены»

- **Файл:** `pages/favorites/toggle_notify.txt`
- **Запрос:**
  - `FAVORITEID` (выделен жирным; обязательность словами не сказана) — идентификатор результата поиска, `id` из ответа `Favorites_RESULT`;
  - `NOTIFYVALUE` (выделен жирным; обязательность словами не сказана) — значение флага, `1`/`0`.
- **Ответ:** `Favorites_TOGGLE_NOTIFY` (один объект): `id`, `validTill`, `autoUpdate` (`1`), `packetType`, `packetKey`, `previousPrice` (`1000,00`), `deleted` (`0`).
- **Ошибки и ограничения:** с версии 2022.09. Коды ошибок не названы.
- **Примеры на странице:** XML-запрос, XML-ответ.
- **Связано:** `Favorites_RESULT`.

## Страницы без метода

В разделе нет.

## Неясности и противоречия

- Ни на одной странице не сказано, чьё это избранное и какой токен нужен (партнёра или физического лица), и куда приходят оповещения о цене.
- `pages/favorites/result.txt`: нет раздела «Входные параметры» — неясно, параметров нет или они не описаны.
- Флаг оповещения в запросах называется `SUBSCRIBE` (`add.txt`) и `NOTIFYVALUE` (`toggle_notify.txt`), а в ответах есть только `autoUpdate`. ⚠ вывод: `autoUpdate` и есть этот флаг; документация этого не говорит.
- `pages/favorites/result.txt`: три цены `initialPrice`, `previousPrice`, `priceOld` не объяснены; текущей цены под именем `price` в списке нет, хотя `Favorites_ADD` возвращает `price`.
- `pages/favorites/result.txt`: в примере `checkIn` = `checkOut` = `20240215` при `nights` = 13; поле `hnights` не объяснено (⚠ вывод: ночей в отеле).
- `pages/favorites/result.txt`: `PeopleCount` с заглавной буквы, остальные поля — со строчной.
- Поля `validTill`, `packetKey`, `packetType`, `deleted` нигде не описаны словами.
- `pages/favorites/toggle_notify.txt`: в примере запрос с `NOTIFYVALUE` = 1 и ответ с `autoUpdate` = 1 — по примеру не видно, что флаг меняется.
- Кодов ошибок (например, для несуществующего `FAVORITEID` или повторного добавления) и JSON-примеров нет.

## Прочитанные файлы

Число строк — по `wc -l`.

| Файл | Строк |
|---|---|
| `pages/favorites/add.txt` | 33 |
| `pages/favorites/remove.txt` | 32 |
| `pages/favorites/result.txt` | 99 |
| `pages/favorites/toggle_notify.txt` | 34 |
