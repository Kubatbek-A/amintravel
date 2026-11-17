# CheckPassport — проверка, годится ли паспорт туриста для поездки (срок действия, виза)

Страниц: 6. Исходники: `pages/check_passport/`.

## Коротко

- Раздел отвечает на вопрос: можно ли с таким паспортом въехать в страну на заданные даты, до какой даты паспорт должен действовать и нужна ли виза.
- Порядок: сначала справочники (`CheckPassport_TOWNFROMS`, `CheckPassport_STATES`, `CheckPassport_CITIZENSHIPS`, `CheckPassport_BORNPLACES` или всё сразу через `CheckPassport_ALL`) → затем `CheckPassport_RESULT` с выбранными идентификаторами, датой заезда, числом ночей и датой окончания паспорта.
- Все примеры — XML; запрос справочников — пустой `<data/>`.
- Версия, с которой доступен раздел, на страницах не указана. URL с `action` в примерах нет — имена методов взяты из заголовков страниц.

## Методы

| Метод (`action`) | Что делает | Файл |
|---|---|---|
| `CheckPassport_ALL` | Все четыре справочника одним ответом: города вылета, страны назначения, гражданства, страны рождения | `pages/check_passport/all.txt` |
| `CheckPassport_TOWNFROMS` | Список доступных городов вылета | `pages/check_passport/townfroms.txt` |
| `CheckPassport_STATES` | Список стран (назначения) | `pages/check_passport/states.txt` |
| `CheckPassport_CITIZENSHIPS` | Список гражданств | `pages/check_passport/citizenships.txt` |
| `CheckPassport_BORNPLACES` | Список стран рождения | `pages/check_passport/bornplaces.txt` |
| `CheckPassport_RESULT` | Сама проверка: возможен ли въезд, до какой даты должен действовать паспорт, нужна ли виза | `pages/check_passport/result.txt` |

## Подробно

### `CheckPassport_ALL` — все справочники раздела одним запросом

- **Файл:** `pages/check_passport/all.txt`
- **Запрос:** параметров нет; в примере пустой `<data/>`.
- **Ответ:** XML, корень `CheckPassport_ALL`, четыре группы:
  - `TOWNFROMS` → `TOWNFROM`: `id`, `name`, `stateFromKey`, `stateFromName`, `packet_type`, `selected`, `default`, `nameAlt`, `stateFromNameAlt`;
  - `STATES` → `STATE`: `id`, `name`, `stateISO`;
  - `CITIZENSHIPS` → `CITIZENSHIP`: `id`, `name`, `searchTerms`, `selected`;
  - `BORNPLACES` → `BORNPLACE`: `id`, `name`, `searchTerms`, `selected`.
  - Значение полей на странице не описано.
- **Ошибки и ограничения:** на странице не сказано.
- **Примеры на странице:** XML-запрос (пустой), XML-ответ.
- **Связано:** на странице не сказано (⚠ вывод: идентификаторы идут в `CheckPassport_RESULT`).

### `CheckPassport_TOWNFROMS` — города вылета

- **Файл:** `pages/check_passport/townfroms.txt`
- **Запрос:** входные параметры отсутствуют.
- **Ответ:** XML, `CheckPassport_TOWNFROMS` → `items` → `item`: `id`, `name`, `stateFromKey`, `stateFromName`.
- **Ошибки и ограничения:** на странице не сказано.
- **Примеры на странице:** только XML-ответ.
- **Связано:** на странице не сказано.

### `CheckPassport_STATES` — страны

- **Файл:** `pages/check_passport/states.txt`
- **Запрос:** параметров нет; пустой `<data/>`.
- **Ответ:** XML, `CheckPassport_STATES` → `items` → `item`: `id`, `name`, `stateISO`.
- **Ошибки и ограничения:** на странице не сказано.
- **Примеры на странице:** XML-запрос (пустой), XML-ответ (одна страна).
- **Связано:** на странице не сказано.

### `CheckPassport_CITIZENSHIPS` — гражданства

- **Файл:** `pages/check_passport/citizenships.txt`
- **Запрос:** параметров нет; пустой `<data/>`.
- **Ответ:** XML, `CheckPassport_CITIZENSHIPS` → `items` → `item`: `id`, `name`, `searchTerms`, `selected`.
- **Ошибки и ограничения:** на странице не сказано.
- **Примеры на странице:** XML-запрос (пустой), XML-ответ.
- **Связано:** на странице не сказано.

### `CheckPassport_BORNPLACES` — страны рождения

- **Файл:** `pages/check_passport/bornplaces.txt`
- **Запрос:** параметров нет; пустой `<data/>`.
- **Ответ:** XML, `CheckPassport_BORNPLACES` → `items` → `item`: `id`, `name`, `searchTerms`, `selected`.
- **Ошибки и ограничения:** на странице не сказано.
- **Примеры на странице:** XML-запрос (пустой), XML-ответ (18 стран).
- **Связано:** на странице не сказано.

### `CheckPassport_RESULT` — результат проверки паспорта

- **Файл:** `pages/check_passport/result.txt`
- **Запрос:** XML, корень `<data>`. Страница говорит: жирным выделены обязательные параметры — и жирным выделены все семь.
  - `TOWNFROMINC` (обязательный) — идентификатор города вылета.
  - `STATEINC` (обязательный) — идентификатор страны назначения.
  - `CHECKIN` (обязательный) — дата заезда; в примере `20220303`.
  - `BORNPLACE` (обязательный) — идентификатор страны рождения.
  - `CITIZENSHIP` (обязательный) — идентификатор страны гражданства.
  - `NIGHTS` (обязательный) — количество ночей.
  - `PVALIDDATE` (обязательный) — дата окончания действия паспорта; в примере `20250101`.
- **Ответ:** XML, корень `CheckPassport_RESULT`:
  - `allow` — въезд возможен (в примере `1`);
  - `validDate` — паспорт должен действовать не менее чем до этой даты (в примере `20220310`);
  - `ruleNote` — примечание;
  - `visaRequired` — требуется виза (в примере `0`).
- **Ошибки и ограничения:** на странице не сказано.
- **Примеры на странице:** XML-запрос, XML-ответ.
- **Связано:** на странице не сказано (⚠ вывод: идентификаторы берутся из справочников этого же раздела).

## Страницы без метода

Нет.

## Неясности и противоречия

- `pages/check_passport/result.txt`: описание метода — «Возвращает список стран рождения», это копия со страницы `bornplaces.txt`; настоящее назначение видно только по параметрам и ответу.
- Ни на одной странице нет версии, URL с `action`, кодов ошибок и ссылок на другие методы.
- Формат дат (`CHECKIN`, `PVALIDDATE`, `validDate`) словами не описан; в примерах YYYYMMDD.
- `pages/check_passport/all.txt`: у `TOWNFROM` полей больше, чем в отдельном методе `CheckPassport_TOWNFROMS` (`packet_type`, `selected`, `default`, `nameAlt`, `stateFromNameAlt`); их смысл не описан.
- Поля `searchTerms`, `selected`, `stateISO`, `stateFromKey` нигде не объяснены.
- `pages/check_passport/states.txt`: описание — просто «Возвращает страны»; что это страны назначения, сказано только в `all.txt`.
- В примерах списки неполные и разные (например, Россия есть в `bornplaces.txt`, но не в `citizenships.txt`) — это обрезанные примеры, не полные справочники (⚠ вывод).
- Не сказано, откуда берутся правила проверки и зависят ли они от настроек туроператора.

## Прочитанные файлы

- `pages/check_passport/all.txt` — 171 строка
- `pages/check_passport/bornplaces.txt` — 133 строки
- `pages/check_passport/citizenships.txt` — 49 строк
- `pages/check_passport/result.txt` — 50 строк
- `pages/check_passport/states.txt` — 29 строк
- `pages/check_passport/townfroms.txt` — 29 строк
