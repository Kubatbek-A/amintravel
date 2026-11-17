# Insures — поиск, расчёт и бронирование страховок отдельной заявкой

Страниц: 9. Исходники: `pages/insures/`.

## Коротко

- Раздел продаёт страховку как самостоятельную заявку: справочники → поиск цен → детали с доп. рисками → предварительный расчёт → бронирование.
- Порядок: `Insures_StateFrom` → `Insures_States`, `Insures_InsureTypes`, `Insures_Currencies` (или всё сразу `Insures_All`) → `Insures_Prices` (получаем `id` предложения) → `Insures_PriceDetail` (доп. риски) → `Insures_Calc` → `Insures_Bron` (получаем номер заявки `claim`).
- `id` предложения из `Insures_Prices` — это `catalogKey` в `Insures_Calc` и `Insures_Bron` и `INSURE` в `Insures_PriceDetail`.
- Все методы — с версии 2019.02. Примеры — XML. Расчёт и бронирование — POST с `Content-Type text/xml`.
- Формат покупателя и туристов в `Insures_Calc` и `Insures_Bron` описан по-разному (в `Insures_Calc` — старые слитные `NAME` / `name`, в `Insures_Bron` — раздельные ФИО). Регистр имён атрибутов важен.
- URL с `action` в примерах нет — имена методов взяты из заголовков страниц; корневые теги ответов пишутся иначе (`Insures_ALL`, `Insures_PRICES`, `Insures_BRON` и т. д.).

## Методы

| Метод (`action`) | Что делает | Файл |
|---|---|---|
| `Insures_All` | Все фильтры поиска одним ответом: страны, страны отправления, типы страховок, валюты | `pages/insures/all.txt` |
| `Insures_StateFrom` | Страны отправления, возможные при бронировании страховок | `pages/insures/statefrom.txt` |
| `Insures_States` | Страны страхования | `pages/insures/states.txt` |
| `Insures_InsureTypes` | Типы страховок | `pages/insures/insuretypes.txt` |
| `Insures_Currencies` | Валюты цен страховок | `pages/insures/currencies.txt` |
| `Insures_Prices` | Поиск цен на страховки по стране, типу, датам и возрастам | `pages/insures/prices.txt` |
| `Insures_PriceDetail` | Детали одного предложения, включая дополнительные риски и их цены | `pages/insures/pricedetail.txt` |
| `Insures_Calc` | Предварительный расчёт перед бронированием | `pages/insures/calc.txt` |
| `Insures_Bron` | Бронирование заявки на страховку | `pages/insures/bron.txt` |

## Подробно

### `Insures_All` — все фильтры поиска страховок

- **Файл:** `pages/insures/all.txt`
- **Запрос:**
  - `STATEFROM` (не сказано; не выделен жирным) — идентификатор страны отправления.
- **Ответ:** XML, корень `Insures_ALL`:
  - `STATES` → `STATE`: `id`, `name`, `stateISO`;
  - `STATEFROM` → `STATEFROM`: `id`, `name`, `stateISO`;
  - `INSURETYPES` → `INSURETYPE`: `id`, `name`, `isMedical`;
  - `CURRENCIES` → `CURRENCY`: `id`, `name`.
- **Ошибки и ограничения:** с версии 2019.02. Остальное — на странице не сказано.
- **Примеры на странице:** только XML-ответ.
- **Связано:** на странице не сказано.

### `Insures_StateFrom` — страны отправления

- **Файл:** `pages/insures/statefrom.txt`
- **Запрос:** параметров нет.
- **Ответ:** XML, `Insures_STATEFROM` → `items` → `item`: `id`, `name`, `stateISO`.
- **Ошибки и ограничения:** с версии 2019.02.
- **Примеры на странице:** только XML-ответ.
- **Связано:** на странице не сказано.

### `Insures_States` — страны страхования

- **Файл:** `pages/insures/states.txt`
- **Запрос:**
  - `STATEFROM` (не сказано; не выделен жирным) — идентификатор страны отправления.
- **Ответ:** XML, `Insures_STATES` → `items` → `item`: `id`, `name`, `stateISO`.
- **Ошибки и ограничения:** с версии 2019.02.
- **Примеры на странице:** только XML-ответ.
- **Связано:** на странице не сказано.

### `Insures_InsureTypes` — типы страховок

- **Файл:** `pages/insures/insuretypes.txt`
- **Запрос:**
  - `STATEFROM` (не сказано; не выделен жирным) — идентификатор страны отправления.
- **Ответ:** XML, `Insures_INSURETYPES` → `items` → `item`: `id`, `name`, `isMedical`.
- **Ошибки и ограничения:** с версии 2019.02.
- **Примеры на странице:** только XML-ответ.
- **Связано:** на странице не сказано.

### `Insures_Currencies` — валюты цен страховок

- **Файл:** `pages/insures/currencies.txt`
- **Запрос:** параметров нет.
- **Ответ:** XML, `Insures_CURRENCIES` → `items` → `item`: `id`, `name`, `currencyISO`.
- **Ошибки и ограничения:** с версии 2019.02.
- **Примеры на странице:** только XML-ответ.
- **Связано:** на странице не сказано.

### `Insures_Prices` — поиск цен на страховки

- **Файл:** `pages/insures/prices.txt`
- **Запрос:** слов «обязательный» на странице нет; жирным выделены все параметры, кроме `CHILD_AGES` (⚠ вывод: жирный = обязательный).
  - `STATEFROM` (жирный) — идентификатор страны отправления.
  - `STATEINC` (жирный) — идентификатор страны страхования.
  - `INSURETYPES` (жирный) — идентификатор типа страховки; через запятую, если несколько.
  - `DATEBEG` (жирный) — дата начала страхования, YYYYMMDD.
  - `DATEEND` (жирный) — дата окончания страхования, YYYYMMDD.
  - `ADULT_AGES` (жирный) — возраст взрослых; через запятую, если несколько.
  - `CHILD_AGES` (не выделен) — возраст детей; через запятую, если несколько.
  - `CURRENCY` (жирный) — идентификатор валюты.
- **Ответ:** XML, `Insures_PRICES` → `items` → `item`:
  - `id` — идентификатор предложения (нужен дальше);
  - `dateBeg`, `dateEnd`, `tourNights`;
  - `insureKey`, `name` (название страховки), `url` (ссылка на описание);
  - `stateKey`, `state` (страна страхования);
  - `partnerKey`, `partner` (страховая компания);
  - `insureTypeKey`, `insureType` (тип страховки), `isMedical`;
  - `zoneKey`, `zone` (зона страхования), `zoneSumMedical` (сумма покрытия медицинских расходов зоны), `zoneSumFransh` (сумма франшизы зоны), `zoneCurrencyKey`, `zoneCurrency` (валюта зоны);
  - `price` (стоимость), `currencyKey`, `currency` (валюта стоимости).
- **Ошибки и ограничения:** с версии 2019.02. Остальное — на странице не сказано.
- **Примеры на странице:** только XML-ответ с комментариями.
- **Связано:** на странице не сказано (на неё ссылаются `Insures_Calc` и `Insures_Bron`).

### `Insures_PriceDetail` — детали предложения и дополнительные риски

- **Файл:** `pages/insures/pricedetail.txt`
- **Запрос:**
  - `INSURE` (жирный; ⚠ вывод: обязательный) — идентификатор предложения.
- **Ответ:** XML, корень `Insures_PRICEDETAIL`:
  - `id` (идентификатор предложения), `name` (название страховки), `url` (ссылка на описание);
  - `dateBeg`, `dateEnd`;
  - `price` (стоимость), `currencyKey`, `currency`;
  - `typeKey`, `type`, `isMedical`;
  - `stateKey`, `state` (страна страхования); `note`;
  - `sum` (сумма покрытия медицинских расходов зоны), `sumCurrencyKey`, `sumCurrency`;
  - `risks` → `risk` (дополнительные риски): `id` (идентификатор риска), `name`, `price`, `currencyKey`, `currency`, `percent`, `required` (если 1 — входит в стоимость и будет забронирован).
- **Ошибки и ограничения:** с версии 2019.02.
- **Примеры на странице:** только XML-ответ с комментариями.
- **Связано:** на странице не сказано (⚠ вывод: `id` рисков идут в атрибут `risks` в `Insures_Calc` / `Insures_Bron`).

### `Insures_Calc` — предварительный расчёт перед бронированием

- **Файл:** `pages/insures/calc.txt`
- **Запрос:** POST, `Content-Type text/xml`, корень `<Insures_CALC>` → `<claimDocument>` → `<buyer/>` и `<peoples>` → `<people/>`. Всё передаётся атрибутами; регистр имён — как на странице. Обязательность словами не указана.
  - `claimDocument`: `catalogKey` (жирный) — идентификатор ценового предложения (`id` из `Insures_Prices`); `risks` (не выделен) — идентификаторы дополнительных рисков через запятую.
  - `buyer` (страхователь): `NAME` — ФИО; `ADDRESS` — адрес; `PSERIE`, `PNUMBER` — серия и номер общегражданского паспорта; `PGIVEN` — дата выдачи (YYYY-MM-DD); `PGIVENORG` — кем выдан; `PGIVENCODE` — код организации; `MOBILE` — телефон; `EMAIL`; `BORN` — дата рождения (YYYY-MM-DD); `SMSMAILING` — согласие на sms-рассылки (0/1); `EMAILING` — согласие на email-рассылки (0/1).
  - `people` (турист): `key` — порядковый номер; `sex` — `MALE`/`FEMALE`; `human` — `MR`/`MRS`/`CHD`/`INF`; `name` — ФИО по-русски; `lname` — ФИО по-латински; `born` (YYYY-MM-DD); `pserie`, `pnumber` — серия и номер паспорта; `pexpire` — окончание действия паспорта; `pgiven` — дата выдачи; `pgivenorg` — кем выдан; `nationalityKey` — код страны гражданства; `bornplaceKey` — код страны рождения (оба списка — через «XML-шлюз и WEB-сервисы», ссылка `samotour:xml_gate`); `phone` — домашний телефон; `mobile`; `email`; `identity_document` — тип документа (1 — паспорт, 2 — свидетельство о рождении, 3 — заграничный паспорт; не передан = «иной»).
- **Ответ:** XML, `Insures_CALC`: `price` (итоговая стоимость), `currency` (краткое название валюты), `currencyKey` (код валюты), `guid` («GUID заявки», с версии 2022.06).
- **Ошибки и ограничения:** с версии 2019.02. В зависимости от настроек обязательных полей тура могут потребоваться дополнительные поля. Коды ошибок — на странице не сказано.
- **Примеры на странице:** XML-запрос (2 туриста), XML-ответ.
- **Связано:** `Insures_Prices`; `samotour:xml_gate`.

### `Insures_Bron` — бронирование заявки на страховку

- **Файл:** `pages/insures/bron.txt`
- **Запрос:** POST, `Content-Type text/xml`, корень `<Insures_Bron>` → `<claimDocument>` (внутри `<buyer/>` и `<peoples>` → `<people/>`), плюс теги `<note>` и `<claimNote>`. Регистр имён атрибутов — как на странице. Обязательность словами не указана.
  - `claimDocument`: `catalogKey` (жирный) — `id` из `Insures_Prices`; `risks` (не выделен) — идентификаторы дополнительных рисков через запятую.
  - `buyer` (страхователь): `BUYER_TYPE` — 0 физическое лицо, 1 юридическое лицо, 2 ИП; `FIRSTNAME_NAME`, `LASTNAME_NAME`, `PATRONYMIC_NAME` — ФИО; `ADDRESS`; `IDENTITY_DOCUMENT` — 0 иной, 1 паспорт, 2 свидетельство о рождении, 3 заграничный паспорт, 4 ID карта, 5 дипломатический паспорт, 6 служебный паспорт (набор зависит от настроек ТО); `PSERIE`, `PNUMBER`; `PGIVEN` (YYYY-MM-DD); `PGIVENORG`; `PGIVENCODE`; `MOBILE`; `EMAIL`; `BORN` (YYYY-MM-DD); `SMSMAILING` (0/1); `EMAILING` (0/1). В примере есть ещё `NATIONALITY` — в списке не описан.
  - `people` (турист): `key`; `sex` (`MALE`/`FEMALE`); `human` (`MR`/`MRS`/`CHD`/`INF`); `firstname_name`, `lastname_name`, `patronymic_name` — ФИО на национальном языке; `firstname_lname`, `lastname_lname`, `patronymic_lname` — ФИО латиницей; `born`; `pserie`; `pnumber`; `pexpire`; `pgiven`; `pgivenorg`; `nationalityKey`; `bornplaceKey`; `phone`; `mobile`; `email`; `identity_document` (1 паспорт, 2 свидетельство о рождении, 3 заграничный паспорт; не передан = «иной документ»).
  - `note` — любое текстовое примечание.
  - `claimNote` — id предустановленного туроператором примечания (например, чтобы связать заявку с ранее созданными); с версии 2025.11. В примере: `1{2000410,2000411,2000412}`.
- **Ответ:** XML, `Insures_BRON`: `claim` (номер заявки), `price` (итоговая стоимость), `currency`, `currencyKey`, `guid` (GUID заявки, с версии 2022.06).
- **Ошибки и ограничения:** с версии 2019.02; `claimNote` с 2025.11; `guid` с 2022.06. В зависимости от настроек обязательных полей тура могут потребоваться дополнительные поля. Коды ошибок — на странице не сказано.
- **Примеры на странице:** XML-запрос (2 туриста, `note`, `claimNote`), XML-ответ с комментариями.
- **Связано:** `Insures_Prices`; `samotour:xml_gate`.

## Страницы без метода

Нет.

## Неясности и противоречия

- `pages/insures/calc.txt` против `pages/insures/bron.txt`: расчёт описан в старом формате (`buyer NAME`, `people name` / `lname`), бронирование — в новом (раздельные ФИО, `BUYER_TYPE`, `IDENTITY_DOCUMENT` у покупателя). Принимает ли `Insures_Calc` новый формат — не сказано.
- `pages/insures/calc.txt`: строка про `identity_document` оборвана («…соответствует документу "иной»), список не закрыт.
- `pages/insures/calc.txt`: ответ содержит `guid` с подписью «GUID заявки», хотя расчёт заявку не создаёт.
- Регистр корневого тега: запрос бронирования `<Insures_Bron>`, ответ `<Insures_BRON>`; запрос расчёта `<Insures_CALC>`; заголовки страниц — `Insures_Calc`, `Insures_All` и т. д.
- `pages/insures/bron.txt`: атрибут `NATIONALITY` у `buyer` есть в примере, но не описан; формат `claimNote` (`1{…}`) не объяснён.
- `pages/insures/bron.txt`: значения `identity_document` даны двумя разными списками (0–6 у покупателя, 1–3 у туриста).
- Битый XML в примерах: `<id>6689/id>` в `pages/insures/all.txt`; `<items>` вместо `</items>` в `pages/insures/currencies.txt`, `pages/insures/insuretypes.txt`, `pages/insures/states.txt`.
- `pages/insures/all.txt`: в `CURRENCY` нет `currencyISO`, который есть в `Insures_Currencies`; id Турции `6689` против `689` на других страницах.
- `pages/insures/pricedetail.txt`: описание — «Возвращает цены на страховки» (копия с `prices.txt`); у рисков `currencyKey` то `400`, то `1` при одной валюте RUB; поле `percent` не объяснено.
- `pages/insures/prices.txt`: единицы `ADULT_AGES` / `CHILD_AGES` (годы) не названы; поля `tourNights`, `insureKey`, `zoneKey` не объяснены.
- Ни на одной странице нет URL с `action`, примера запроса для справочников и кодов ошибок.
- Значение жирного шрифта в параметрах нигде в разделе не объяснено.
- Как отменить или оплатить забронированную страховку — в разделе не описано.

## Прочитанные файлы

- `pages/insures/all.txt` — 59 строк
- `pages/insures/bron.txt` — 89 строк
- `pages/insures/calc.txt` — 74 строки
- `pages/insures/currencies.txt` — 31 строка
- `pages/insures/insuretypes.txt` — 31 строка
- `pages/insures/pricedetail.txt` — 64 строки
- `pages/insures/prices.txt` — 52 строки
- `pages/insures/statefrom.txt` — 30 строк
- `pages/insures/states.txt` — 31 строка
