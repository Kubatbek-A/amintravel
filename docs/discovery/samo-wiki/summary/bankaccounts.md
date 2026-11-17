# BankAccounts — банковские счета партнёра: список, создание, изменение, удаление

Страниц: 8. Исходники: `pages/bankaccounts/`.

## Коротко

- Раздел ведёт банковские счета партнёра (агентства): посмотреть, создать, изменить, удалить, плюс три справочника — валюты счетов, типы счетов, банки.
- Порядок для создания счёта (по ссылкам на страницах): `BankAccounts_GetAccountCurrencies` (взять `Currency`) → `BankAccounts_GetAccountTypes` (взять `AccountType`) → `BankAccounts_GetBanks` или `BankAccounts_GetBankByBik` (взять `Inc` банка) → `BankAccounts_CreateAccount` → получить `AccountId`.
- `AccountId` затем идёт в `BankAccounts_GetAccounts`, `BankAccounts_UpdateAccount`, `BankAccounts_DeleteAccount`.
- Создание, изменение и удаление требуют права `edit_partner = 1`; значение права узнаётся из `Permissions_GetPermissions` (раздел `Permissions`). В ответе `BankAccounts_GetAccounts` есть поле `change_permission`.
- Весь раздел доступен с версии 2024.02.
- Параметры — XML `<data>…</data>` с именами в верхнем регистре (`ACCOUNT_ID`); поля ответов — в стиле `AccountId`. Коды ошибок не описаны.

## Методы

| Метод (`action`) | Что делает | Файл |
|---|---|---|
| `BankAccounts_GetAccounts` | Список счетов или один счёт по идентификатору | `pages/bankaccounts/getaccounts.txt` |
| `BankAccounts_CreateAccount` | Создаёт банковский счёт | `pages/bankaccounts/createaccount.txt` |
| `BankAccounts_UpdateAccount` | Изменяет банковский счёт | `pages/bankaccounts/updateaccount.txt` |
| `BankAccounts_DeleteAccount` | Удаляет банковский счёт | `pages/bankaccounts/deleteaccount.txt` |
| `BankAccounts_GetAccountCurrencies` | Справочник валют для счетов | `pages/bankaccounts/getaccountcurrencies.txt` |
| `BankAccounts_GetAccountTypes` | Справочник типов счетов | `pages/bankaccounts/getaccounttypes.txt` |
| `BankAccounts_GetBanks` | Список банков | `pages/bankaccounts/getbanks.txt` |
| `BankAccounts_GetBankByBik` | Данные банка по БИК | `pages/bankaccounts/getbankbybik.txt` |

## Подробно

### `BankAccounts_GetAccounts` — список банковских счетов или данные одного счёта

- **Файл:** `pages/bankaccounts/getaccounts.txt`
- **Запрос:**
  - `ACCOUNT_ID` (необязательный, хотя выделен жирным) — идентификатор счёта, `AccountId` из результата `BankAccounts_CreateAccount` или `BankAccounts_GetAccounts`.
- **Ответ:** два вида.
  - Без `ACCOUNT_ID`: корень `BankAccounts_GetAccounts` → `bank_accounts` → `bank_account` (несколько): `AccountId`, `Name`, `Partner`, `Bank`, `BankName`, `AccountNumber`, `Currency`, `CurrencyName`, `AccountType`, `AccountTypeName`, `Active`, `OpenDate`, `CloseDate`; рядом с `bank_accounts` — `change_permission` (в примере 1).
  - С `ACCOUNT_ID`: те же поля лежат прямо в `bank_accounts`, без вложенного `bank_account`; поля `change_permission` в этом примере нет.
  - Поля на странице не расшифрованы.
- **Ошибки и ограничения:** доступно с версии 2024.02. Права для чтения — на странице не сказано. Коды ошибок — на странице не сказано.
- **Примеры на странице:** два XML-ответа (список и один счёт). Примера запроса нет.
- **Связано:** `BankAccounts_CreateAccount`.

### `BankAccounts_CreateAccount` — создание банковского счёта

- **Файл:** `pages/bankaccounts/createaccount.txt`
- **Запрос** (все параметры выделены жирным; ⚠ вывод: обязательные):
  - `ACCOUNT_NAME` — название счёта.
  - `ACCOUNT_NUMBER` — расчётный счёт.
  - `ACCOUNT_CURRENCY` — валюта счёта, `Currency` из результатов `BankAccounts_GetAccountCurrencies`.
  - `ACCOUNT_TYPE` — тип счёта, `AccountType` из результатов `BankAccounts_GetAccountTypes`.
  - `ACCOUNT_BANK` — идентификатор банка, `Inc` из результатов `BankAccounts_GetBanks` или `BankAccounts_GetBankByBik`.
- **Ответ:** корень `BankAccounts_CreateAccount`: `AccountId` — идентификатор созданного счёта.
- **Ошибки и ограничения:** доступно с версии 2024.02. Нужно право `edit_partner = 1` (узнать — `Permissions_GetPermissions`). Проверки номера счёта и коды ошибок — на странице не сказано.
- **Примеры на странице:** XML-запрос, XML-ответ.
- **Связано:** `BankAccounts_GetAccountCurrencies`, `BankAccounts_GetAccountTypes`, `BankAccounts_GetBanks`, `BankAccounts_GetBankByBik`, `Permissions_GetPermissions`.

### `BankAccounts_UpdateAccount` — внесение изменений в банковский счёт

- **Файл:** `pages/bankaccounts/updateaccount.txt`
- **Запрос** (все параметры выделены жирным; ⚠ вывод: обязательные):
  - `ACCOUNT_ID` — идентификатор счёта, `AccountId` из результата `BankAccounts_CreateAccount` или `BankAccounts_GetAccounts`.
  - `ACCOUNT_NAME` — название счёта.
  - `ACCOUNT_NUMBER` — расчётный счёт.
  - `ACCOUNT_CURRENCY` — валюта счёта, `Currency` из `BankAccounts_GetAccountCurrencies`.
  - `ACCOUNT_TYPE` — тип счёта, `AccountType` из `BankAccounts_GetAccountTypes`.
  - `ACCOUNT_BANK` — идентификатор банка, `Inc` из `BankAccounts_GetBanks` или `BankAccounts_GetBankByBik`.
- **Ответ:** корень `BankAccounts_UpdateAccount`: `AccountId` — идентификатор изменённого счёта.
- **Ошибки и ограничения:** доступно с версии 2024.02. Нужно право `edit_partner = 1` (узнать — `Permissions_GetPermissions`). Можно ли передать только изменяемые поля — на странице не сказано. Коды ошибок — на странице не сказано.
- **Примеры на странице:** XML-запрос, XML-ответ.
- **Связано:** `BankAccounts_CreateAccount`, `BankAccounts_GetAccounts`, `BankAccounts_GetAccountCurrencies`, `BankAccounts_GetAccountTypes`, `BankAccounts_GetBanks`, `BankAccounts_GetBankByBik`, `Permissions_GetPermissions`.

### `BankAccounts_DeleteAccount` — удаление банковского счёта

- **Файл:** `pages/bankaccounts/deleteaccount.txt`
- **Запрос:**
  - `ACCOUNT_ID` (жирный; ⚠ вывод: обязательный) — идентификатор счёта, `AccountId` из результата `BankAccounts_CreateAccount` или `BankAccounts_GetAccounts`.
- **Ответ:** корень `BankAccounts_DeleteAccount`: `AccountId` — идентификатор удалённого счёта.
- **Ошибки и ограничения:** доступно с версии 2024.02. Нужно право `edit_partner = 1` (узнать — `Permissions_GetPermissions`). Коды ошибок — на странице не сказано.
- **Примеры на странице:** XML-ответ. Примера запроса нет.
- **Связано:** `BankAccounts_CreateAccount`, `BankAccounts_GetAccounts`, `Permissions_GetPermissions`.

### `BankAccounts_GetAccountCurrencies` — список возможных валют для банковских счетов

- **Файл:** `pages/bankaccounts/getaccountcurrencies.txt`
- **Запрос:** параметров нет («Отсутствуют»).
- **Ответ:** корень `BankAccounts_GetAccountCurrencies` → `account_currencies` → `account_currency`: `Currency` (идентификатор), `CurrencyName`, `CurrencyISO`, `default` (в примере 1 у рубля). В примере: 1 рубль RUB, 2 доллар США USD, 3 евро EUR.
- **Ошибки и ограничения:** доступно с версии 2024.02. Коды ошибок — на странице не сказано.
- **Примеры на странице:** XML-ответ.
- **Связано:** `Currency` идёт в `ACCOUNT_CURRENCY` методов `BankAccounts_CreateAccount` и `BankAccounts_UpdateAccount`.

### `BankAccounts_GetAccountTypes` — список возможных типов банковских счетов

- **Файл:** `pages/bankaccounts/getaccounttypes.txt`
- **Запрос:** параметров нет («Отсутствуют»).
- **Ответ:** корень `BankAccounts_GetAccountTypes` → `account_types` → `account_type`: `AccountType`, `AccountTypeName`. В примере: 1 «Основной», 2 «Дополнительный».
- **Ошибки и ограничения:** доступно с версии 2024.02. Коды ошибок — на странице не сказано.
- **Примеры на странице:** XML-ответ.
- **Связано:** `AccountType` идёт в `ACCOUNT_TYPE` методов `BankAccounts_CreateAccount` и `BankAccounts_UpdateAccount`.

### `BankAccounts_GetBanks` — список банков

- **Файл:** `pages/bankaccounts/getbanks.txt`
- **Запрос:** параметров нет («Отсутствуют»).
- **Ответ:** корень `BankAccounts_GetBanks` → `banks` → `bank`: `Inc`, `Name`, `LName`, `bik`, `ks`, `Private`. Поля на странице не расшифрованы (⚠ вывод по примеру: `ks` — корреспондентский счёт).
- **Ошибки и ограничения:** доступно с версии 2024.02. Постраничной выдачи и фильтров нет. Коды ошибок — на странице не сказано.
- **Примеры на странице:** XML-ответ.
- **Связано:** `Inc` идёт в `ACCOUNT_BANK`; `bik` — в `BANK_BIK` метода `BankAccounts_GetBankByBik`.

### `BankAccounts_GetBankByBik` — данные банка по его БИК

- **Файл:** `pages/bankaccounts/getbankbybik.txt`
- **Запрос:**
  - `BANK_BIK` (жирный; ⚠ вывод: обязательный) — БИК банка, `bik` из результата `BankAccounts_GetBanks`.
- **Ответ:** корень `BankAccounts_GetBankByBik` → `bank`: `Inc`, `Name`, `LName`, `bik`, `ks`, `Private`.
- **Ошибки и ограничения:** доступно с версии 2024.02. Что возвращается, если банк не найден, — на странице не сказано.
- **Примеры на странице:** XML-ответ. Примера запроса нет.
- **Связано:** `BankAccounts_GetBanks`; `Inc` идёт в `ACCOUNT_BANK`.

## Страницы без метода

Таких страниц в разделе нет: все 8 файлов описывают по одному методу.

## Неясности и противоречия

- `getaccounts.txt`: структура ответа меняется в зависимости от `ACCOUNT_ID` — для списка счёт лежит в `bank_accounts/bank_account`, для одного счёта поля лежат прямо в `bank_accounts`. Разбор ответа должен учитывать оба вида. В варианте с `ACCOUNT_ID` нет `change_permission`.
- `getaccounts.txt`: `ACCOUNT_ID` выделен жирным и при этом назван «Необязательный параметр» — в этом файле жирный шрифт обязательность не означает. Поэтому пометки «обязательные» у других методов раздела — вывод, а не слова документации.
- `getaccounts.txt`: поле `change_permission` не объяснено; по смыслу связано с правом `edit_partner` (⚠ вывод). Поля `Partner`, `Active`, `OpenDate`, `CloseDate` не расшифрованы, а в методах создания/изменения нет параметров, чтобы их задать.
- `getbankbybik.txt`: БИК предлагается брать из `BankAccounts_GetBanks`, то есть метод находит только банки, уже заведённые у туроператора; что будет для неизвестного БИК — не сказано. Как добавить новый банк — в разделе нет.
- `updateaccount.txt`: неясно, нужно ли передавать все поля или только изменяемые.
- `deleteaccount.txt`: неясно, удаляется счёт физически или закрывается (в `getaccounts.txt` есть `Active` и `CloseDate`).
- Чьи это счета — на страницах прямо не сказано; в ответе есть `Partner` (⚠ вывод: счета партнёра, от имени которого сделан запрос; право называется `edit_partner`).
- Регистр полей несогласован: `Inc`, `Name`, `LName`, `Private` — с заглавной, `bik`, `ks`, `default` — со строчной (`getbanks.txt`, `getbankbybik.txt`, `getaccountcurrencies.txt`).
- Ссылки на странице `Permissions_GetPermissions` ведут в другой раздел (`onlinest:api:Permissions:GetPermissions`), которого в этой папке нет.

## Прочитанные файлы

| Файл | Строк |
|---|---|
| `pages/bankaccounts/createaccount.txt` | 44 |
| `pages/bankaccounts/deleteaccount.txt` | 27 |
| `pages/bankaccounts/getaccountcurrencies.txt` | 37 |
| `pages/bankaccounts/getaccounts.txt` | 74 |
| `pages/bankaccounts/getaccounttypes.txt` | 27 |
| `pages/bankaccounts/getbankbybik.txt` | 24 |
| `pages/bankaccounts/getbanks.txt` | 34 |
| `pages/bankaccounts/updateaccount.txt` | 45 |

Всего: 8 файлов, 312 строк.
