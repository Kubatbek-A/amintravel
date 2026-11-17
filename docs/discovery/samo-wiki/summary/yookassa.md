# Yookassa — оплата заявки через ЮKassa

Страниц: 4 (3 в папке + страница-оглавление `pages/yookassa.txt`). Исходники: `pages/yookassa/`, `pages/yookassa.txt`.

## Коротко

- Порядок (по порядку ссылок в оглавлении и ссылкам в параметрах, ⚠ вывод — словами сценарий не расписан): `PayVariant_List` (взять `merchant`; `alias` = `yookassa`) → `Yookassa_PayData` (сумма, валюта) → `Yookassa_NewPayment` (ссылка `redirect`, `transaction`, `receipt`) → `Yookassa_StatusPayment` по `RECEIPT`.
- Важно про версии: до версии 2026.02 параметр статуса назывался `RECIEPT` (с опечаткой), с 2026.02 — `RECEIPT`.
- «Не оплачено» в примере: `status` = `wait`, `statusProcessed` = `0`, `error` = «Платеж ещё не подтвержден».

## Методы

| Метод (`action`) | Что делает | Файл |
|---|---|---|
| `Yookassa_PayData` | Данные по заявке для оплаты | `pages/yookassa/paydata.txt` |
| `Yookassa_NewPayment` | Создаёт ссылку для оплаты заявки | `pages/yookassa/newpayment.txt` |
| `Yookassa_StatusPayment` | Статус оплаты | `pages/yookassa/statuspayment.txt` |

## Подробно

### `Yookassa_PayData` — данные по заявке для оплаты

- **Файл:** `pages/yookassa/paydata.txt`
- **Запрос:** `CLAIM` (обязательный) — номер заявки; `MERCHANT` (обязательный) — `merchant` из `PayVariant_List`.
- **Ответ:** объект `Yookassa_PayData`: `commissionPercent`, `minCommissionSum`, `amount`, `maxAmount`, `minAmount`, `merchant`, `paid`, `currency` (в примере `EUR`), `moduleName` (`yookassa`). Описания полей нет.
- **Ошибки и ограничения:** на странице не сказано.
- **Примеры на странице:** URL запроса (GET), JSON-ответ.
- **Связано:** `PayVariant_List`.

### `Yookassa_NewPayment` — ссылка для оплаты заявки

- **Файл:** `pages/yookassa/newpayment.txt`
- **Запрос:** `CLAIM` (обязательный) — номер заявки; `MERCHANT` (обязательный) — `merchant` из `PayVariant_List`; `AMOUNT` (обязательный) — сумма оплаты в валюте из `Yookassa_PayData`; `RETURNURL` (необязательный) — ссылка возврата клиента из платёжной системы Юкасса, по умолчанию модуль «Просмотр заявки (для частных лиц)».
- **Ответ:** объект `Yookassa_NewPayment`: `type` (в примере `redirect`), `redirect` (ссылка на оплату), `transaction`, `receipt`. Описания полей нет.
- **Ошибки и ограничения:** на странице не сказано.
- **Примеры на странице:** URL запроса (GET), JSON-ответ.
- **Связано:** `PayVariant_List`, `Yookassa_PayData`.

### `Yookassa_StatusPayment` — статус оплаты

- **Файл:** `pages/yookassa/statuspayment.txt`
- **Запрос:** `RECEIPT` (обязательный) — номер инвойса в системе САМО-Тур; до версии 2026.02 используется параметр `RECIEPT`.
- **Ответ:** объект `Yookassa_StatusPayment`: `status` (в примере `wait`), `inumber` (номер инвойса), `amount`, `currency`, `reason`, `statusProcessed` (`0`), `error` («Платеж ещё не подтвержден»). Описания полей нет.
- **Ошибки и ограничения:** смена имени параметра в версии 2026.02 (`RECIEPT` → `RECEIPT`).
- **Примеры на странице:** URL запроса (GET), JSON-ответ (без открывающей скобки).
- **Связано:** на странице ссылок нет; `RECEIPT` — это `receipt` из `Yookassa_NewPayment` (⚠ вывод).

## Страницы без метода

### `pages/yookassa.txt` — оглавление раздела «Юкасса (Yookassa)»

Только три ссылки: `paydata`, `newpayment`, `StatusPayment`. Пояснений нет.

## Неясности и противоречия

- Значения `status`, `statusProcessed`, `type`, `reason` не перечислены — `pages/yookassa/statuspayment.txt`, `pages/yookassa/newpayment.txt`.
- Не сказано, принимает ли версия 2026.02 и новее старое имя `RECIEPT`.
- В `pages/yookassa/paydata.txt` запрос с `MERCHANT=12`, в ответе `merchant` = `11`; в `newpayment.txt` `MERCHANT=36` (совпадает с `merchant` ЮКассы в примере `PayVariant_List`).
- JSON в `pages/yookassa/statuspayment.txt` оборван в начале (нет `{` и открывающей кавычки у имени метода).
- В примере `PayVariant_List` у ЮКассы `note` = «Заплатить через Яндекс.Кассу» — старое название.

## Прочитанные файлы

- `pages/yookassa.txt` — 5 строк
- `pages/yookassa/newpayment.txt` — 28 строк
- `pages/yookassa/paydata.txt` — 31 строка
- `pages/yookassa/statuspayment.txt` — 28 строк
