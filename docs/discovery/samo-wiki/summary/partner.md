# Partner — данные агентства-партнёра: справочники, комиссии, рейтинги, кураторы, вход в Телеграм-бот

Страниц: 11. Исходники: `pages/partner/`.

## Коротко

- В разделе три группы методов:
  1. сведения о самом агентстве: кураторы, комиссии, рейтинги (с версии 2024.11);
  2. справочники для анкеты партнёра: направления деятельности, категории, должности руководителей, формы собственности, схемы налогообложения (с версии 2025.02), города (с версии 2025.11);
  3. одноразовый код для авторизации в Телеграм-боте: отправка и проверка (с версии 2025.04).
- Методы с кодом (`Partner_SendVerificationCode`, `Partner_CheckVerificationCode`) доступны только для служебных токенов самого туроператора, сторонним клиентам недоступны.
- Методов регистрации или изменения данных партнёра в этих 11 файлах нет — только справочники к ним (в `gettowns.txt` сказано «для регистрации/изменения данных партнеров»).
- Формат запроса на страницах не показан ни разу: примеров запроса нет, только XML-ответы.
- Регистр имён полей разный: в справочниках `Inc` / `Name`, у кураторов `id` / `name`, у комиссий `inc`.
- Коды ошибок не описаны.

## Методы

| Метод (`action`) | Что делает | Файл |
|---|---|---|
| `Partner_GetCurators` | Список кураторов агентства | `pages/partner/getcurators.txt` |
| `Partner_GetDiscounts` | Список комиссий агентства | `pages/partner/getdiscounts.txt` |
| `Partner_GetRatings` | Список рейтингов, в которые попало агентство | `pages/partner/getratings.txt` |
| `Partner_GetActivities` | Справочник направлений деятельности | `pages/partner/getactivities.txt` |
| `Partner_GetCategories` | Справочник категорий партнёров | `pages/partner/getcategories.txt` |
| `Partner_GetDirectorPositions` | Справочник должностей руководящего состава | `pages/partner/getdirectorpositions.txt` |
| `Partner_GetOwnerShips` | Справочник форм собственности | `pages/partner/getownerships.txt` |
| `Partner_GetTaxations` | Справочник схем налогообложения | `pages/partner/gettaxations.txt` |
| `Partner_GetTowns` | Города, доступные для регистрации/изменения данных партнёров | `pages/partner/gettowns.txt` |
| `Partner_SendVerificationCode` | Отправляет агенту на e-mail одноразовый код для Телеграм-бота | `pages/partner/sendverificationcode.txt` |
| `Partner_CheckVerificationCode` | Проверяет код и выдаёт токены | `pages/partner/checkverificationcode.txt` |

## Подробно

### `Partner_GetCurators` — список кураторов агентства

- **Файл:** `pages/partner/getcurators.txt`
- **Запрос:** параметров нет («Нет»).
- **Ответ:** корень `Partner_GetCurators` → `items` → `item`: `id`, `name`, `alias`, `mobile1`, `mobile2`, `business`, `local`, `email1`, `email2`, `www`, `office_name`. Поля на странице не расшифрованы (⚠ вывод по именам: телефоны мобильные, рабочий, внутренний; почта; сайт; офис).
- **Ошибки и ограничения:** доступно с версии 2024.11. Коды ошибок — на странице не сказано.
- **Примеры на странице:** XML-ответ.
- **Связано:** на странице не сказано.

### `Partner_GetDiscounts` — список комиссий агентства

- **Файл:** `pages/partner/getdiscounts.txt`
- **Запрос:** параметров нет («Нет»).
- **Ответ:** корень `Partner_GetDiscounts` → `items` → `item` (поля не расшифрованы, группировка ниже — ⚠ вывод по именам):
  - запись: `inc`, `priority`, `note`;
  - на что действует (пусто + `_name` = «Все» означает без ограничения): `statefrom`, `statefrom_name`, `townfrom`, `townfrom_name`, `state`, `state_name`, `tour`, `tour_name`, `hotel`, `hotel_name`, `hotelgroup`, `hotelgroup_name`, `tourtype`, `tourtype_name`, `ptype`, `ptype_name`;
  - кому: `parttype`, `partnergroup`, `partnergroup_name`, `partner`;
  - когда: `datebeg`, `dateend` (формат `20180101`), `cdatebeg`, `cdateend`, `minlentour`, `maxlentour`, `mindaysbeforetour`, `maxdaysbeforetour`;
  - размер: `commissdisc`, `commission` (в примере 12), `ignorespocom`, `summa`, `adult`, `child`, `infant`, `currency`, `currency_alias`;
  - тип: `type` (в примере 0), `commiss_type_name` (в примере «Комиссия партнера»).
- **Ошибки и ограничения:** доступно с версии 2024.11. Коды ошибок — на странице не сказано.
- **Примеры на странице:** XML-ответ (одна запись).
- **Связано:** на странице не сказано.

### `Partner_GetRatings` — список рейтингов, в которые попало агентство

- **Файл:** `pages/partner/getratings.txt`
- **Запрос:** параметров нет («Нет»).
- **Ответ:** корень `Partner_GetRatings` → `items` → `item`: `Inc`, `GroupName`, `GroupLName`, `RatingName`, `RatingLName`, `RatingCreateDate` (формат `20220810`), `Note`, `Color`, `Private`, `Position`, `Pax`, `Amount`, `Paid`, `IClaims`, `ITotalClaims`, `IClaimsPercent`, `Depth`, `RCount`. Поля на странице не расшифрованы.
- **Ошибки и ограничения:** доступно с версии 2024.11. Коды ошибок — на странице не сказано.
- **Примеры на странице:** XML-ответ (две записи).
- **Связано:** на странице не сказано.

### `Partner_GetActivities` — список направлений деятельности

- **Файл:** `pages/partner/getactivities.txt`
- **Запрос:** параметров нет («Нет»).
- **Ответ:** корень `Partner_GetActivities` → `items` → `item`: `Inc`, `Name` (в примере 1 «Туризм», 2 «Другое»).
- **Ошибки и ограничения:** доступно с версии 2025.02. Коды ошибок — на странице не сказано.
- **Примеры на странице:** XML-ответ.
- **Связано:** на странице не сказано.

### `Partner_GetCategories` — список категорий партнёров

- **Файл:** `pages/partner/getcategories.txt`
- **Запрос:**
  - `PartnerCategory` (необязательный, хотя выделен жирным) — фильтр по категории.
- **Ответ:** корень `Partner_GetCategories` → `items` → `item`: `Inc`, `Name`, `Color` (в примере десятичное число: `15726016`, `255`, `0`), `Private`.
- **Ошибки и ограничения:** доступно с версии 2025.02. Коды ошибок — на странице не сказано.
- **Примеры на странице:** XML-ответ.
- **Связано:** на странице не сказано.

### `Partner_GetDirectorPositions` — список возможных должностей руководящего состава

- **Файл:** `pages/partner/getdirectorpositions.txt`
- **Запрос:** параметров нет («Нет»).
- **Ответ:** корень `Partner_GetDirectorPositions` → `items` → `item`: `Inc`, `Name`. В примере 12 должностей: 1 Директор, 2 Генеральный директор, 3 Заместитель директора, 4 Финансовый директор, 5 Коммерческий директор, 6 Главный бухгалтер, 7 Бухгалтер, 8 Индивидуальный предприниматель, 9 Иное должностное лицо, 10 Менеджер, 11 Исполнительный директор, 12 Президент.
- **Ошибки и ограничения:** доступно с версии 2025.02. Коды ошибок — на странице не сказано.
- **Примеры на странице:** XML-ответ.
- **Связано:** на странице не сказано.

### `Partner_GetOwnerShips` — список форм собственности

- **Файл:** `pages/partner/getownerships.txt`
- **Запрос:**
  - `PartnerOwnership` (необязательный, хотя выделен жирным) — фильтр по форме собственности.
  - `StateFrom` (необязательный, хотя выделен жирным) — фильтр по коду государства.
- **Ответ:** корень `Partner_GetOwnerShips` → `items` → `item`: `Inc`, `Name` (в примере «ЗАО», «ЧП»), `Private`.
- **Ошибки и ограничения:** доступно с версии 2025.02. Коды ошибок — на странице не сказано.
- **Примеры на странице:** XML-ответ.
- **Связано:** на странице не сказано.

### `Partner_GetTaxations` — список схем налогообложения

- **Файл:** `pages/partner/gettaxations.txt`
- **Запрос:**
  - `StateFrom` (необязательный, хотя выделен жирным) — фильтр по коду государства.
- **Ответ:** корень `Partner_GetTaxations` → `items` → `item`: `Inc`, `Name` (в примере 1 «Общая схема налогообложения», 2 «Упрощенная схема налогообложения»).
- **Ошибки и ограничения:** доступно с версии 2025.02. Коды ошибок — на странице не сказано.
- **Примеры на странице:** XML-ответ.
- **Связано:** на странице не сказано.

### `Partner_GetTowns` — города, доступные для регистрации/изменения данных партнёров

- **Файл:** `pages/partner/gettowns.txt`
- **Запрос:** параметров нет («Нет»).
- **Ответ:** корень `Partner_GetTowns` → `items` → `item`: `Inc`, `Name`, `IsDefault` (с версии 2026.05; в примере 0/1).
- **Ошибки и ограничения:** доступно с версии 2025.11. Коды ошибок — на странице не сказано.
- **Примеры на странице:** XML-ответ.
- **Связано:** на странице не сказано (методы регистрации/изменения партнёра упомянуты в описании, но без ссылки).

### `Partner_SendVerificationCode` — отправка агенту на e-mail одноразового кода для Телеграм-бота

- **Файл:** `pages/partner/sendverificationcode.txt`
- **Запрос:**
  - `login` (жирный) — логин пользователя в системе онлайн-бронирования туроператора.
  - `external_id` (не жирный) — идентификатор для выполнения последующих запросов во внешние системы Телеграм-бота.
- **Ответ:** корень `Partner_SendVerificationCode` → `items` → `item`: `success` (в примере 1).
- **Ошибки и ограничения:** доступно с версии 2025.04. Только для служебных токенов самого туроператора, не для сторонних клиентов. Срок жизни кода, лимиты отправки, коды ошибок — на странице не сказано.
- **Примеры на странице:** XML-ответ.
- **Связано:** `Partner_CheckVerificationCode` (⚠ вывод по смыслу; на этой странице ссылки нет).

### `Partner_CheckVerificationCode` — проверка одноразового кода и выдача токенов

- **Файл:** `pages/partner/checkverificationcode.txt`
- **Запрос:**
  - `login` (жирный) — логин пользователя в системе онлайн-бронирования туроператора.
  - `verification_code` (жирный) — проверочный код из письма.
- **Ответ:** корень `Partner_CheckVerificationCode` → `items` → `item`:
  - `success` (в примере 1);
  - `token` — токен авторизации (`{TOKEN}`);
  - `token_expires_in` — длительность жизни токена в секундах (в примере 600);
  - `token_expires_at` — дата-время истечения токена, ISO8601 с временной зоной;
  - `refresh_token` — рефреш-токен для получения нового токена авторизации (`{TOKEN}`);
  - `refresh_token_expires_at` — дата-время истечения рефреш-токена, ISO8601 с временной зоной;
  - `refresh_token_expires_in` — длительность жизни рефреш-токена в секундах (в примере 2592000, то есть 30 дней — ⚠ пересчёт мой).
- **Ошибки и ограничения:** доступно с версии 2025.04. Только для служебных токенов самого туроператора, не для сторонних клиентов. Что возвращается при неверном коде — на странице не сказано.
- **Примеры на странице:** XML-ответ и расшифровка полей.
- **Связано:** `Partner_SendVerificationCode` (⚠ вывод; на странице ссылка ведёт на саму себя, см. «Неясности»). Каким методом обменять `refresh_token` на новый токен — на странице не сказано.

## Страницы без метода

Таких страниц в разделе нет: все 11 файлов описывают по одному методу.

## Неясности и противоречия

- `checkverificationcode.txt`: в описании и в параметре `verification_code` сказано, что код прислан методом `Partner:CheckVerificationCode` — то есть страница ссылается сама на себя. По смыслу должен быть `Partner_SendVerificationCode` (⚠ вывод).
- `checkverificationcode.txt`: не сказано, как и где дальше использовать `token` и `refresh_token`, и каким методом обновлять токен.
- `sendverificationcode.txt`: назначение `external_id` описано туманно; обязателен ли — не сказано.
- Оба метода с кодом закрыты для сторонних клиентов — для внешней интеграции (не от имени туроператора) они недоступны (`sendverificationcode.txt`, `checkverificationcode.txt`).
- `getcategories.txt`, `getownerships.txt`, `gettaxations.txt`: параметры выделены жирным и одновременно названы «Необязательный параметр» — в этом разделе жирный шрифт обязательность не означает.
- Ни на одной из 11 страниц нет примера запроса; формат передачи параметров не показан.
- `getdiscounts.txt`, `getratings.txt`, `getcurators.txt`: десятки полей без единого пояснения. В частности не объяснены `commissdisc`, `ignorespocom`, `type`, `ptype`, `Depth`, `RCount`, `IClaims`, `Pax`.
- `getratings.txt`: пример с тестовыми данными (`GroupName` = `11`, `RatingName` = `11`), по нему смысл полей не восстановить.
- Формат цвета разный: в `getcategories.txt` `Color` — десятичное число (`15726016`), в `getratings.txt` — шестнадцатеричная строка (`000000`).
- Регистр полей несогласован между методами одного раздела: `Inc` / `Name` (справочники, рейтинги), `inc` (`getdiscounts.txt`), `id` / `name` (`getcurators.txt`).
- `Private` в `getcategories.txt`, `getownerships.txt`, `getratings.txt` не объяснён.
- `gettowns.txt`, `getactivities.txt` и другие справочники явно обслуживают регистрацию/изменение партнёра, но самих этих методов в папке `partner/` нет и ссылок на них нет.
- Название метода `Partner_GetOwnerShips` — с заглавной `S`, а его параметр — `PartnerOwnership` со строчной (`getownerships.txt`).

## Прочитанные файлы

| Файл | Строк |
|---|---|
| `pages/partner/checkverificationcode.txt` | 37 |
| `pages/partner/getactivities.txt` | 25 |
| `pages/partner/getcategories.txt` | 35 |
| `pages/partner/getcurators.txt` | 30 |
| `pages/partner/getdirectorpositions.txt` | 65 |
| `pages/partner/getdiscounts.txt` | 61 |
| `pages/partner/getownerships.txt` | 28 |
| `pages/partner/getratings.txt` | 57 |
| `pages/partner/gettaxations.txt` | 26 |
| `pages/partner/gettowns.txt` | 27 |
| `pages/partner/sendverificationcode.txt` | 22 |

Всего: 11 файлов, 413 строк.
