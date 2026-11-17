# Tbankcredit — оплата заявки в кредит через Т-Банк

Страниц: 3. Исходники: `pages/tbankcredit/`.

## Коротко

- Порядок (виден из ссылок в параметрах, ⚠ вывод): `PayVariant_List` (взять `merchant`) → `Tbankcredit_PayData` (сумма, валюта, минимальная сумма) → `Tbankcredit_NewPayment` (ссылка `link` на форму банка и `receipt`) → `Tbankcredit_PaymentStatus` по `RECEIPT`.
- Ссылка на оплату лежит в поле `link` (не `redirect`, как у `Tbank_NewPayment`).
- Статус возвращает подробную кредитную заявку банка (сумма, срок, платёж, данные клиента, товары) и общие поля `statusProcessed`, `error`.
- В примере `Tbankcredit_PayData` `minAmount` = `"3000"`.

## Методы

| Метод (`action`) | Что делает | Файл |
|---|---|---|
| `Tbankcredit_PayData` | Данные по заявке для оплаты | `pages/tbankcredit/paydata.txt` |
| `Tbankcredit_NewPayment` | Создаёт ссылку для оплаты заявки | `pages/tbankcredit/newpayment.txt` |
| `Tbankcredit_PaymentStatus` | Актуальный статус | `pages/tbankcredit/paymentstatus.txt` |

## Подробно

### `Tbankcredit_PayData` — данные по заявке для оплаты

- **Файл:** `pages/tbankcredit/paydata.txt`
- **Запрос:** `CLAIM` (обязательный) — номер заявки; `MERCHANT` (обязательный) — `merchant` из `PayVariant_List`.
- **Ответ:** объект `Tbankcredit_PayData`: `commissionPercent`, `minCommissionSum`, `maxCommissionSum`, `minAmount` (в примере `"3000"`), `maxAmount` (`"0"`), `amount`, `merchant`, `paid`, `currency` (`RUB`), `moduleName` (`tbankcredit`), `provider`, `needPayer`. Описания полей нет.
- **Ошибки и ограничения:** на странице не сказано.
- **Примеры на странице:** URL запроса (GET), JSON-ответ.
- **Связано:** `PayVariant_List`.

### `Tbankcredit_NewPayment` — ссылка для оплаты заявки

- **Файл:** `pages/tbankcredit/newpayment.txt`
- **Запрос:** `CLAIM` (обязательный) — номер заявки; `MERCHANT` (обязательный) — `merchant` из `PayVariant_List`; `AMOUNT` (обязательный) — сумма оплаты в валюте из `Tbankcredit_PayData`; `RETURNURL` (необязательный) — ссылка возврата клиента из платёжной системы TbankCredit.
- **Ответ:** объект `Tbankcredit_NewPayment`: `id`, `link` (ссылка на форму `forma.tbank.ru`), `receipt`. Описания полей нет.
- **Ошибки и ограничения:** на странице не сказано.
- **Примеры на странице:** URL запроса (GET), JSON-ответ (демо-режим: `id` начинается с `demo-`).
- **Связано:** `PayVariant_List`, `Tbankcredit_PayData`.

### `Tbankcredit_PaymentStatus` — актуальный статус

- **Файл:** `pages/tbankcredit/paymentstatus.txt`
- **Запрос:** `RECEIPT` (обязательный) — номер инвойса в системе САМО-Тур.
- **Ответ:** объект `Tbankcredit_PaymentStatus`: `id`, `status` (в примере `new`), `created_at`, `demo`, `committed`, `first_payment`, `order_amount`, `credit_amount`, `transfer_amount`, `product` (`credit`), `product_code`, `term`, `monthly_payment`, `first_name`, `last_name`, `middle_name`, `phone`, `loan_number`, `email`, `appropriate_signing_types` (массив: `bank`, `sms`, `ses`), `signing_type`, `chosen_bank`, `expected_overdue_at`, `items` (массив: `name`, `quantity`, `price`, `category`, `vendorCode`), `receipt_amount`, `commit_cooldown`, `commitCooldown`, `statusProcessed` (`0`), `error` («Платеж ещё не подтвержден»). Описания полей нет.
- **Ошибки и ограничения:** на странице не сказано.
- **Примеры на странице:** URL запроса (GET), JSON-ответ.
- **Связано:** на странице ссылок нет; `RECEIPT` — это `receipt` из `Tbankcredit_NewPayment` (⚠ вывод, значения в примерах совпадают: `8328`).

## Страницы без метода

Нет.

## Неясности и противоречия

- Ни одно поле ответа не описано; значения `status` и `statusProcessed` не перечислены — `pages/tbankcredit/paymentstatus.txt`.
- В ответе статуса два похожих поля: `commit_cooldown` и `commitCooldown` — зачем оба, не сказано.
- `maxAmount` = `"0"` при `minAmount` = `"3000"` — что значит ноль, не сказано (`pages/tbankcredit/paydata.txt`).
- Страницы-оглавления раздела среди назначенных файлов нет; варианта «во время бронирования» (`ForBron`) в разделе нет.

## Прочитанные файлы

- `pages/tbankcredit/newpayment.txt` — 30 строк
- `pages/tbankcredit/paydata.txt` — 35 строк
- `pages/tbankcredit/paymentstatus.txt` — 64 строки
