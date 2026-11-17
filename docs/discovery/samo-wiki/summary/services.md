# Services — поиск, расчёт и бронирование дополнительных услуг (трансферы, экскурсии) отдельной заявкой

Страниц: 13. Исходники: `pages/services/`.

## Коротко

- Раздел продаёт отдельные услуги (в примерах типы — Transfer, Excursion) как самостоятельную заявку: справочники → поиск цен → расчёт → бронирование.
- Порядок: `Services_Types` (тип услуги нужен почти везде) → `Services_Statefrom` → `Services_States` → `Services_Towns`; для трансферов ещё `Services_Transfersources` → `Services_Transfertargets`; доп. фильтры `Services_Attributes`; валюты `Services_Currencies` (или всё сразу `Services_All`) → `Services_Datebeg` (по каким дням есть цены) → `Services_Prices` (получаем `id` предложения) → `Services_Calc` → `Services_Bron` (получаем номер заявки `claim`).
- `id` предложения из `Services_Prices` — это `catalogKey` в `Services_Calc` и `Services_Bron`.
- Значение `-2147483647` с именем `All` в справочниках стран и городов означает «все» (⚠ вывод по примерам; словами не сказано).
- Версии: большинство методов с 2019.06, `Services_Types` — с 2020.09, `Services_Datebeg` — с 2024.08; постраничный вывод в `Services_Prices` и `claimNote` в `Services_Bron` — с 2025.11.
- Примеры — XML. Расчёт и бронирование — POST с `Content-Type text/xml`; регистр имён атрибутов важен. URL с `action` в примерах нет — имена методов взяты из заголовков страниц (корневые теги ответов пишутся иначе: `Services_ALL`, `Services_PRICES` и т. д.).

## Методы

| Метод (`action`) | Что делает | Файл |
|---|---|---|
| `Services_Types` | Список типов услуг | `pages/services/types.txt` |
| `Services_All` | Все фильтры поиска услуг одним ответом | `pages/services/all.txt` |
| `Services_Statefrom` | Страны отправления | `pages/services/statefrom.txt` |
| `Services_States` | Страны оказания услуг | `pages/services/states.txt` |
| `Services_Towns` | Города оказания услуг в указанной стране | `pages/services/towns.txt` |
| `Services_Transfersources` | Города отправления трансферов в указанной стране | `pages/services/transfersources.txt` |
| `Services_Transfertargets` | Города прибытия трансферов | `pages/services/transfertargets.txt` |
| `Services_Attributes` | Дополнительные фильтры поиска услуг | `pages/services/attributes.txt` |
| `Services_Currencies` | Валюты для поиска цен на услуги | `pages/services/currencies.txt` |
| `Services_Datebeg` | По дням: есть цены на услуги или нет | `pages/services/datebeg.txt` |
| `Services_Prices` | Поиск ценовых предложений на услуги | `pages/services/prices.txt` |
| `Services_Calc` | Предварительный расчёт перед бронированием | `pages/services/calc.txt` |
| `Services_Bron` | Бронирование заявки на услугу | `pages/services/bron.txt` |

Про обязательность: слов «обязательный» в разделе нет; часть параметров выделена жирным, часть нет. Ниже помечено «жирный» / «не выделен» (⚠ вывод: жирный = обязательный; раздел этого не объясняет).

## Подробно

### `Services_Types` — список типов услуг

- **Файл:** `pages/services/types.txt`
- **Запрос:** параметры отсутствуют.
- **Ответ:** XML, `Services_TYPES` → `items` → `item`: `id`, `name` (в примере 1 — Transfer, 2 — Excursion).
- **Ошибки и ограничения:** с версии 2020.09.
- **Примеры на странице:** только XML-ответ.
- **Связано:** на странице не сказано (её `id` — параметр `TYPE` в остальных методах).

### `Services_All` — все фильтры поиска услуг

- **Файл:** `pages/services/all.txt`
- **Запрос:**
  - `TYPE` (жирный) — идентификатор типа услуги (`id` из `Services_Types`).
  - `STATEFROM` (жирный) — идентификатор страны отправления.
  - `STATEINC` (жирный) — идентификатор страны оказания услуги.
- **Ответ:** XML, корень `Services_ALL`:
  - `TYPES` → `TYPE`: `id`, `name`;
  - `CURRENCIES` → `CURRENCY`: `id`, `name`, `currencyISO`;
  - `STATEFROM` → `STATEFROM`: `id`, `name`, `stateISO`;
  - `STATES` → `STATE`: `id`, `name`, `stateISO`;
  - `ATTRIBUTES` → `ATTRIBUTE`: `id`, `name`;
  - `TOWNS` → `TOWN`: `id`, `name`;
  - `TRANSFERSOURCES`: `id`, `name`, `pointtype`, `pointtypeName` (в примере без вложенного тега элемента);
  - `TRANSFERTARGETS`: `id`, `name`, `pointtype`, `pointtypeName` (так же).
- **Ошибки и ограничения:** с версии 2019.06.
- **Примеры на странице:** только XML-ответ.
- **Связано:** `Services_Types`.

### `Services_Statefrom` — страны отправления

- **Файл:** `pages/services/statefrom.txt`
- **Запрос:**
  - `TYPE` (жирный) — идентификатор типа услуги (`id` из `Services_Types`).
- **Ответ:** XML, `Services_STATEFROM` → `items` → `item`: `id`, `name`, `stateISO`.
- **Ошибки и ограничения:** с версии 2019.06.
- **Примеры на странице:** только XML-ответ.
- **Связано:** `Services_Types`.

### `Services_States` — страны оказания услуг

- **Файл:** `pages/services/states.txt`
- **Запрос:**
  - `TYPE` (жирный) — идентификатор типа услуги (`id` из `Services_Types`).
  - `STATEFROM` (жирный) — идентификатор страны отправления.
- **Ответ:** XML, `Services_STATES` → `items` → `item`: `id`, `name`, `stateISO` (первый элемент примера — `-2147483647` / `All`).
- **Ошибки и ограничения:** с версии 2019.06.
- **Примеры на странице:** только XML-ответ.
- **Связано:** `Services_Types`.

### `Services_Towns` — города оказания услуг

- **Файл:** `pages/services/towns.txt`
- **Запрос:**
  - `TYPE` (жирный) — идентификатор типа услуги (`id` из `Services_Types`).
  - `STATEFROM` (жирный) — идентификатор страны отправления.
  - `STATEINC` (жирный) — идентификатор страны оказания услуг.
- **Ответ:** XML, `Services_TOWNS` → `items` → `item`: `id`, `name` (первый элемент примера — `-2147483647` / `All`).
- **Ошибки и ограничения:** с версии 2019.06.
- **Примеры на странице:** только XML-ответ.
- **Связано:** `Services_Types`.

### `Services_Transfersources` — города отправления трансферов

- **Файл:** `pages/services/transfersources.txt`
- **Запрос:**
  - `STATEFROM` (жирный) — идентификатор страны отправления.
  - `STATEINC` (жирный) — идентификатор страны оказания услуг.
- **Ответ:** XML, `Services_TRANSFERSOURCES` → `items` → `item`: `id`, `name`.
- **Ошибки и ограничения:** с версии 2019.06.
- **Примеры на странице:** только XML-ответ.
- **Связано:** на странице не сказано.

### `Services_Transfertargets` — города прибытия трансферов

- **Файл:** `pages/services/transfertargets.txt`
- **Запрос:**
  - `STATEFROM` (жирный) — идентификатор страны отправления.
  - `STATEINC` (жирный) — идентификатор страны оказания услуг.
  - `TRANSFERSOURCE` (жирный) — идентификатор города отправления трансфера.
- **Ответ:** XML, `Services_TRANSFERTARGETS` → `items` → `item`: `id`, `name`.
- **Ошибки и ограничения:** с версии 2019.06.
- **Примеры на странице:** только XML-ответ.
- **Связано:** на странице не сказано (⚠ вывод: `TRANSFERSOURCE` — из `Services_Transfersources`).

### `Services_Attributes` — дополнительные фильтры поиска

- **Файл:** `pages/services/attributes.txt`
- **Запрос:**
  - `TYPE` (жирный) — идентификатор типа услуги (`id` из `Services_Types`).
- **Ответ:** XML, `Services_ATTRIBUTES` → `items` → `item`: `id`, `name` (в примере «Airport - Hotel», «Hotel - Airport»).
- **Ошибки и ограничения:** с версии 2019.06.
- **Примеры на странице:** только XML-ответ.
- **Связано:** `Services_Types`.

### `Services_Currencies` — валюты

- **Файл:** `pages/services/currencies.txt`
- **Запрос:** параметры отсутствуют.
- **Ответ:** XML, `Services_CURRENCIES` → `items` → `item`: `id`, `name`, `currencyISO`.
- **Ошибки и ограничения:** с версии 2019.06.
- **Примеры на странице:** только XML-ответ.
- **Связано:** на странице не сказано.

### `Services_Datebeg` — по каким дням есть цены

- **Файл:** `pages/services/datebeg.txt`
- **Запрос:** XML, корень `<data>`.
  - `TYPE` (жирный) — идентификатор типа услуги (`id` из `Services_Types`).
  - `STATEFROM` (не выделен) — идентификатор страны вылета (`id` из `Services_Statefrom`).
  - `STATE` (не выделен) — идентификатор страны пребывания (`id` из `Services_States`).
  - `TOWN` (не выделен) — идентификатор города пребывания (`id` из `Services_Towns`).
- **Ответ:** XML, корень `Services_DATEBEG`:
  - `validDates` — строка, где каждый символ — статус одного дня, начиная с `startDate`: `0` — нет цен, `1` — есть цены;
  - `startDate` — дата отсчёта (в примере `20240821`);
  - `validFirst`, `value` — в примере та же дата; на странице не описаны.
- **Ошибки и ограничения:** с версии 2024.08.
- **Примеры на странице:** XML-запрос, XML-ответ.
- **Связано:** `Services_Types`, `Services_Statefrom`, `Services_States`, `Services_Towns`.

### `Services_Prices` — поиск ценовых предложений на услуги

- **Файл:** `pages/services/prices.txt`
- **Запрос:**
  - `TYPE` (жирный) — идентификатор типа услуги (`id` из `Services_Types`).
  - `STATEFROM` (жирный) — идентификатор страны отправления.
  - `STATEINC` (жирный) — идентификатор страны оказания услуги.
  - `DATEBEG` (жирный) — начало диапазона дат оказания услуги, YYYYMMDD.
  - `DATEEND` (жирный) — окончание диапазона дат, YYYYMMDD.
  - `TOWN` (жирный) — идентификатор города оказания услуги.
  - `CURRENCY` (жирный) — идентификатор валюты, в которой вернуть стоимость.
  - `ADULT` (жирный) — количество взрослых туристов.
  - `TRANSFERSOURCE` (не выделен) — идентификатор города отправления (для услуг категории «Трансфер»).
  - `TRANSFERTARGET` (не выделен) — идентификатор города назначения (для «Трансфер»).
  - `INDIVIDUAL` (не выделен) — услуга индивидуальная (1) или групповая (0).
  - `CHILD_AGES` (не выделен) — возраст ребёнка; через запятую, если несколько.
  - `ATTRIBUTES` (не выделен) — идентификатор дополнительного фильтра; через запятую, если несколько.
  - `PRICEPAGE` (не выделен) — номер страницы с отобранными ценами; пустое значение = 1; с версии 2025.11.
  - `REC_ON_PAGE` (не выделен) — количество результатов на страницу; пустое значение = 200; с версии 2025.11.
- **Ответ:** XML, `Services_PRICES` → `items` → `item`:
  - `id` — идентификатор ценового предложения (нужен дальше);
  - `dateBeg`, `dateEnd` — даты начала и окончания действия услуги;
  - `serviceKey` (идентификатор услуги), `name`;
  - `stateKey`, `state`, `townKey`, `town`;
  - `individual`, `url`, `note`, `description`, `minPeopleCount`, `maxPeopleCount`;
  - `transportKey`, `transport`;
  - `partnerKey`, `partner` — партнёр, оказывающий услугу;
  - `serviceTypeKey`, `serviceType` — тип услуги;
  - `price`, `currencyKey`, `currency`;
  - `srcportKey`, `srcport` — код и название порта начала услуги (с 2025.09);
  - `trgportKey`, `trgport` — код и название порта окончания услуги (с 2025.09).
- **Ошибки и ограничения:** с версии 2019.06; постраничный вывод с 2025.11; поля портов с 2025.09. Коды ошибок — на странице не сказано.
- **Примеры на странице:** только XML-ответ с комментариями.
- **Связано:** `Services_Types`.

### `Services_Calc` — предварительный расчёт перед бронированием

- **Файл:** `pages/services/calc.txt`
- **Запрос:** POST, `Content-Type text/xml`, корень `<Services_CALC>` → `<claimDocument>` → `<buyer/>` и `<peoples>` → `<people/>`. Всё атрибутами, регистр имён — как на странице.
  - `claimDocument`: `catalogKey` (жирный) — идентификатор ценового предложения (`id` из `Services_Prices`); `risks` (не выделен) — «идентификатор дополнительного риска (через запятую, если несколько)».
  - `buyer` (покупатель): `NAME` — ФИО; `ADDRESS`; `PSERIE`, `PNUMBER` — серия и номер общегражданского паспорта; `PGIVEN` (YYYY-MM-DD); `PGIVENORG`; `PGIVENCODE`; `MOBILE`; `EMAIL`; `BORN` (YYYY-MM-DD); `SMSMAILING` (0/1); `EMAILING` (0/1).
  - `people` (турист): `key` — порядковый номер; `sex` (`MALE`/`FEMALE`); `human` (`MR`/`MRS`/`CHD`/`INF`); `name` — ФИО по-русски; `lname` — ФИО по-латински; `born`; `pserie`; `pnumber`; `pexpire`; `pgiven`; `pgivenorg`; `nationalityKey`; `bornplaceKey` (оба списка — через «XML-шлюз и WEB-сервисы», ссылка `samotour:xml_gate`); `phone`; `mobile`; `email`; `identity_document` (1 паспорт, 2 свидетельство о рождении, 3 заграничный паспорт; не передан = «иной»).
- **Ответ:** XML, `Services_CALC`: `price`, `currency`, `currencyKey`, `guid` («GUID заявки», с версии 2022.06).
- **Ошибки и ограничения:** с версии 2019.06. В зависимости от настроек обязательных полей тура могут потребоваться дополнительные поля. Коды ошибок — на странице не сказано.
- **Примеры на странице:** XML-запрос (1 турист), XML-ответ.
- **Связано:** `Services_Prices`; `samotour:xml_gate`.

### `Services_Bron` — бронирование заявки на услугу

- **Файл:** `pages/services/bron.txt`
- **Запрос:** POST, `Content-Type text/xml`, корень `<Services_BRON>` → `<claimDocument>` (внутри `<buyer/>` и `<peoples>` → `<people/>`), плюс теги `<note>` и `<claimNote>`. Регистр имён атрибутов — как на странице.
  - `claimDocument`: `catalogKey` (жирный) — `id` из `Services_Prices`.
  - `buyer` — опциональный тег (покупатель): `BUYER_TYPE` — 0 физическое лицо, 1 юридическое лицо, 2 ИП; `FIRSTNAME_NAME`, `LASTNAME_NAME`, `PATRONYMIC_NAME` — ФИО; `ADDRESS`; `IDENTITY_DOCUMENT` — 0 иной, 1 паспорт, 2 свидетельство о рождении, 3 заграничный паспорт, 4 ID карта, 5 дипломатический паспорт, 6 служебный паспорт (набор зависит от настроек ТО); `PSERIE`, `PNUMBER`; `PGIVEN` (YYYY-MM-DD); `PGIVENORG`; `PGIVENCODE`; `MOBILE`; `EMAIL`; `BORN` (YYYY-MM-DD); `SMSMAILING` (0/1); `EMAILING` (0/1). Список обязательных полей может настраивать туроператор. В примере есть ещё `NATIONALITY` — в списке не описан.
  - `people` (турист): `key`; `sex` (`MALE`/`FEMALE`); `human` (`MR`/`MRS`/`CHD`/`INF`); `firstname_name`, `lastname_name`, `patronymic_name` — ФИО на национальном языке; `firstname_lname`, `lastname_lname`, `patronymic_lname` — ФИО латиницей; `born`; `identity_document` (те же значения 0–6; не передан = «иной»); `pserie`; `pnumber`; `pexpire`; `pgiven`; `pgivenorg`; `nationalityKey`; `bornplaceKey`; `phone`; `mobile`; `email`.
  - `note` — любое текстовое примечание.
  - `claimNote` — id предустановленного туроператором примечания (например, чтобы связать заявку с ранее созданными); с версии 2025.11. В примере: `1{122478,122258}`.
- **Ответ:** XML, `Services_BRON`: `claim` (в примере 93295), `price`, `currency`, `currencyKey`, `guid` (GUID заявки, с версии 2022.06).
- **Ошибки и ограничения:** с версии 2019.06; `claimNote` с 2025.11; `guid` с 2022.06. В зависимости от настроек обязательных полей тура могут потребоваться дополнительные поля. Коды ошибок — на странице не сказано.
- **Примеры на странице:** XML-запрос (1 турист, `note`, `claimNote`), XML-ответ.
- **Связано:** `Services_Prices`; `samotour:xml_gate`.

## Страницы без метода

Нет.

## Неясности и противоречия

- Версии: `Services_Types` доступен с 2020.09 (`pages/services/types.txt`), но остальные методы «с 2019.06» требуют `TYPE` именно из `Services_Types`.
- Имя параметра страны разное: `STATEINC` в `Services_All`, `Services_Towns`, `Services_Prices`, `Services_Transfersources`, `Services_Transfertargets`, но `STATE` в `Services_Datebeg` (`pages/services/datebeg.txt`).
- `pages/services/calc.txt` против `pages/services/bron.txt`: расчёт описан в старом формате (`buyer NAME`, `people name` / `lname`), бронирование — в новом (раздельные ФИО, `BUYER_TYPE`). Принимает ли `Services_Calc` новый формат — не сказано.
- `pages/services/calc.txt`: описан атрибут `risks` («дополнительный риск») — похоже на копию со страницы страховок, в `Services_Bron` его нет; строка про `identity_document` оборвана («…документу "иной»); ответ содержит «GUID заявки», хотя расчёт заявку не создаёт.
- `pages/services/bron.txt`: в примере запроса закрывающий тег `</Services_BRON>` стоит дважды; `NATIONALITY` у `buyer` есть в примере, но не описан; формат `claimNote` (`1{…}`) не объяснён.
- `pages/services/all.txt`: `TRANSFERSOURCES` и `TRANSFERTARGETS` в примере без вложенного тега элемента и с полями `pointtype`, `pointtypeName`, которых нет в отдельных методах `Services_Transfersources` / `Services_Transfertargets`; смысл `pointtype` не описан (в примере у цели `pointtypeName` — «Antalya Airport, код IATA: AYT»).
- `pages/services/datebeg.txt`: поля `validFirst` и `value` не объяснены; на сколько дней вперёд идёт `validDates` — не сказано.
- `pages/services/prices.txt`: `TOWN` выделен жирным, а значение «все» (`-2147483647`) словами нигде не описано; как узнать общее число страниц при `PRICEPAGE` — не сказано; поля `individual`, `minPeopleCount`, `maxPeopleCount`, `transport`, `description` не объяснены.
- `Services_Transfersources` описан как «города отправления трансферов в указанной стране», но в `Services_All` источник — аэропорт (`pointtypeName` = airport): это города или точки — неясно.
- Ни на одной странице нет URL с `action`, примеров запроса для справочников (кроме `Services_Datebeg`) и кодов ошибок.
- Значение жирного шрифта в параметрах в разделе не объяснено.

## Прочитанные файлы

- `pages/services/all.txt` — 93 строки
- `pages/services/attributes.txt` — 28 строк
- `pages/services/bron.txt` — 86 строк
- `pages/services/calc.txt` — 73 строки
- `pages/services/currencies.txt` — 30 строк
- `pages/services/datebeg.txt` — 40 строк
- `pages/services/prices.txt` — 64 строки
- `pages/services/statefrom.txt` — 25 строк
- `pages/services/states.txt` — 31 строка
- `pages/services/towns.txt` — 31 строка
- `pages/services/transfersources.txt` — 26 строк
- `pages/services/transfertargets.txt` — 27 строк
- `pages/services/types.txt` — 28 строк
