# SberBusiness — оплата заявки через СберБизнес Онлайн (с авторизацией партнёра в банке)

Страниц: 7 (6 в папке + страница-оглавление `pages/sberbusiness.txt`). Исходники: `pages/sberbusiness/`, `pages/sberbusiness.txt`.

## Коротко

- Отличие от других банков: перед оплатой нужна авторизация партнёра в Сбере и токен.
- Порядок (⚠ вывод: собран из порядка ссылок в оглавлении и описаний параметров, сценарий словами не расписан): `PayVariant_List` (взять `merchant`) → `Sberbusiness_CheckAccess` (есть ли токен) → если нет: `Sberbusiness_Authorization` (ссылка `authUrl`; после входа банк вернёт на `RETURNURL` с параметрами `state` и `code`) → `Sberbusiness_CreateToken` (передать `STATE` и `CODE`) → `Sberbusiness_PayData` → `Sberbusiness_NewPayment` (ссылка `payUrl`) → `Sberbusiness_GetPaymentStatus` по `RECEIPT`.
- Прямо на странице сказано только одно: параметры `state` и `code` из возврата после авторизации нужно использовать в `Sberbusiness_CreateToken`.
- Статус — это статус платёжного поручения.

## Методы

| Метод (`action`) | Что делает | Файл |
|---|---|---|
| `Sberbusiness_CheckAccess` | Проверяет, существует ли токен | `pages/sberbusiness/checkaccess.txt` |
| `Sberbusiness_Authorization` | Даёт ссылку для первичной авторизации партнёра | `pages/sberbusiness/authorization.txt` |
| `Sberbusiness_CreateToken` | Создаёт токен по `state` и `code` после авторизации | `pages/sberbusiness/createtoken.txt` |
| `Sberbusiness_PayData` | Данные по заявке для оплаты | `pages/sberbusiness/paydata.txt` |
| `Sberbusiness_NewPayment` | Создаёт ссылку для оплаты заявки | `pages/sberbusiness/newpayment.txt` |
| `Sberbusiness_GetPaymentStatus` | Статус платёжного поручения | `pages/sberbusiness/getpaymentstatus.txt` |

## Подробно

### `Sberbusiness_CheckAccess` — проверка существования токена

- **Файл:** `pages/sberbusiness/checkaccess.txt`
- **Запрос:** `CLAIM` (обязательный) — номер заявки; `MERCHANT` (обязательный) — `merchant` из `PayVariant_List`.
- **Ответ:** объект `Sberbusiness_CheckAccess`: `access` (в примере `1`). Значения не описаны.
- **Ошибки и ограничения:** на странице не сказано.
- **Примеры на странице:** URL запроса (GET), JSON-ответ.
- **Связано:** `PayVariant_List`.

### `Sberbusiness_Authorization` — ссылка для первичной авторизации партнёра

- **Файл:** `pages/sberbusiness/authorization.txt`
- **Запрос:** `CLAIM` (обязательный) — номер заявки; `MERCHANT` (обязательный) — `merchant` из `PayVariant_List`; `RETURNURL` (обязательный) — URL для автоперехода после авторизации; в него будут добавлены параметры `state` и `code`, которые нужны для `Sberbusiness_CreateToken`.
- **Ответ:** объект `Sberbusiness_Authorization`: `authUrl` — ссылка для авторизации.
- **Ошибки и ограничения:** на странице не сказано.
- **Примеры на странице:** URL запроса (GET), JSON-ответ (с условной ссылкой).
- **Связано:** `PayVariant_List`, `Sberbusiness_CreateToken`.

### `Sberbusiness_CreateToken` — создание токена после авторизации

- **Файл:** `pages/sberbusiness/createtoken.txt`
- **Запрос:** `CLAIM` (обязательный) — номер заявки; `MERCHANT` (обязательный) — `merchant` из `PayVariant_List`; `STATE` (обязательный) — параметр `state`, полученный после авторизации; `CODE` (обязательный) — параметр `code`, полученный после авторизации.
- **Ответ:** объект `Sberbusiness_CreateToken`: `created` (в примере `1`). Значения не описаны.
- **Ошибки и ограничения:** на странице не сказано.
- **Примеры на странице:** URL запроса (GET), JSON-ответ.
- **Связано:** `PayVariant_List`, `Sberbusiness_Authorization` (источник `state` и `code`).

### `Sberbusiness_PayData` — данные по заявке для оплаты

- **Файл:** `pages/sberbusiness/paydata.txt`
- **Запрос:** `CLAIM` (обязательный) — номер заявки; `MERCHANT` (обязательный) — `merchant` из `PayVariant_List`.
- **Ответ:** объект `Sberbusiness_PayData`: `commissionPercent`, `minCommissionSum`, `amount`, `maxAmount`, `minAmount`, `merchant`, `paid`, `currency` (в примере `EUR`), `moduleName` (`sberbusiness`). Описания полей нет.
- **Ошибки и ограничения:** на странице не сказано.
- **Примеры на странице:** URL запроса (GET), JSON-ответ.
- **Связано:** `PayVariant_List`.

### `Sberbusiness_NewPayment` — ссылка для оплаты заявки

- **Файл:** `pages/sberbusiness/newpayment.txt`
- **Запрос:** `CLAIM` (обязательный) — номер заявки; `MERCHANT` (обязательный) — `merchant` из `PayVariant_List`; `AMOUNT` (обязательный) — сумма оплаты в валюте из PayData (ссылка на странице ведёт на `yookassa:paydata`); `RETURNURL` (обязательный) — ссылка возврата клиента из платёжной системы СберБизнес Онлайн.
- **Ответ:** объект `Sberbusiness_NewPayment`: `payUrl` — ссылка на оплату. Поля `receipt` в примере нет.
- **Ошибки и ограничения:** на странице не сказано.
- **Примеры на странице:** URL запроса (GET, без `RETURNURL`), JSON-ответ (с условной ссылкой).
- **Связано:** `PayVariant_List`, PayData.

### `Sberbusiness_GetPaymentStatus` — статус платёжного поручения

- **Файл:** `pages/sberbusiness/getpaymentstatus.txt`
- **Запрос:** `RECEIPT` (обязательный) — номер инвойса в системе САМО-Тур.
- **Ответ:** объект `Sberbusiness_GetPaymentStatus`: `status` (в примере `DELETED`), `tryAgain` (в примере `0`). Значения не описаны.
- **Ошибки и ограничения:** на странице не сказано.
- **Примеры на странице:** URL запроса (GET, `RECEIPT=SB89895`), JSON-ответ.
- **Связано:** на странице ссылок нет.

## Страницы без метода

### `pages/sberbusiness.txt` — оглавление раздела «SberBusiness Online»

Только список ссылок в таком порядке: `CheckAccess`, `Authorization`, `CreateToken`, `PayData`, `NewPayment`, `GetPaymentStatus`. Пояснений нет.

## Неясности и противоречия

- `pages/sberbusiness/createtoken.txt`: описание метода — «Получение данных по заявке для оплаты» — скопировано со страницы PayData; что метод делает на самом деле, видно только по имени и параметрам (⚠ вывод).
- `pages/sberbusiness/newpayment.txt`: ссылка для `AMOUNT` ведёт на `yookassa:paydata`, а не на `sberbusiness:paydata`. `RETURNURL` выделен как обязательный, но в примере URL его нет.
- Откуда брать `RECEIPT` для `Sberbusiness_GetPaymentStatus`, не сказано: `Sberbusiness_NewPayment` в примере возвращает только `payUrl`. В примере `RECEIPT=SB89895`, где `89895` — номер заявки из остальных примеров (⚠ вывод: возможно, инвойс строится из номера заявки, но на странице этого нет).
- Значения `status` (кроме `DELETED` из примера), `tryAgain`, `access`, `created` не описаны.
- Порядок вызовов и то, как часто нужна авторизация (один раз или для каждой заявки — `CLAIM` обязателен во всех методах авторизации), не описаны.
- В примерах разные `MERCHANT`: `12` в большинстве, `36` в `Sberbusiness_NewPayment`; в ответе `Sberbusiness_PayData` `merchant` = `11` при запросе `MERCHANT=12`.
- В примере `PayVariant_List` есть `alias` = `sberbank`, а раздел называется `sberbusiness` — связь не объяснена.

## Прочитанные файлы

- `pages/sberbusiness.txt` — 9 строк
- `pages/sberbusiness/authorization.txt` — 24 строки
- `pages/sberbusiness/checkaccess.txt` — 23 строки
- `pages/sberbusiness/createtoken.txt` — 25 строк
- `pages/sberbusiness/getpaymentstatus.txt` — 23 строки
- `pages/sberbusiness/newpayment.txt` — 25 строк
- `pages/sberbusiness/paydata.txt` — 31 строка
