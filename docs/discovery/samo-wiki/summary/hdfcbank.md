# HDFCBank — оплата заявки через HDFC Bank: ссылка на оплату, в том числе во время бронирования

Страниц: 5. Исходники: `pages/hdfcbank/`.

## Коротко

- Оплата готовой заявки (порядок виден из ссылок в параметрах, ⚠ вывод): `PayVariant_List` (взять `merchant`) → `Hdfcbank_PayData` → `Hdfcbank_NewPayment` (ссылка `paymentLink`, номер `orderId`) → `Hdfcbank_PaymentStatus` по `RECEIPT`.
- Оплата во время бронирования: `Hdfcbank_PayDataForBron` → `Hdfcbank_NewPaymentForBron`; вместо `CLAIM` — `Cat_Claim` (из `Tickets_Prices`) и `Claim_Guid` (из `Booking_Init` или `Booking_GetClaimInfo`).
- В заголовках страниц метод пишется `HDFCBank_...`, а в примерах URL и в ключах ответа — `Hdfcbank_...`.
- Ответ `NewPayment` не содержит поля `receipt`; в примерах в статус передаётся значение `orderId`.

## Методы

| Метод (`action`) | Что делает | Файл |
|---|---|---|
| `Hdfcbank_PayData` (заголовок: `HDFCBank_PayData`) | Данные по заявке для оплаты | `pages/hdfcbank/paydata.txt` |
| `Hdfcbank_NewPayment` (заголовок: `HDFCBank_NewPayment`) | Создаёт ссылку для оплаты заявки | `pages/hdfcbank/newpayment.txt` |
| `Hdfcbank_PaymentStatus` (заголовок: `HDFCBank_PaymentStatus`) | Актуальный статус | `pages/hdfcbank/paymentstatus.txt` |
| `Hdfcbank_PayDataForBron` (заголовок: `HDFCBank_PayDataForBron`) | Данные для оплаты во время бронирования | `pages/hdfcbank/paydataforbron.txt` |
| `Hdfcbank_NewPaymentForBron` (заголовок: `HDFCBank_NewPaymentForBron`) | Ссылка для оплаты во время бронирования | `pages/hdfcbank/newpaymentforbron.txt` |

## Подробно

### `Hdfcbank_PayData` — данные по заявке для оплаты

- **Файл:** `pages/hdfcbank/paydata.txt`
- **Запрос:** `CLAIM` (обязательный) — номер заявки; `MERCHANT` (обязательный) — `merchant` из `PayVariant_List`.
- **Ответ:** объект `Hdfcbank_PayData`: `ratio`, `commissionPercent`, `minCommissionSum`, `maxCommissionSum`, `minAmount`, `maxAmount`, `amount`, `merchant`, `paid`, `currency` (в примере `RUB`), `moduleName` (`hdfcbank`), `provider`, `needPayer`, `claim`. Описания полей нет.
- **Ошибки и ограничения:** на странице не сказано.
- **Примеры на странице:** URL запроса (GET), JSON-ответ.
- **Связано:** `PayVariant_List`.

### `Hdfcbank_NewPayment` — ссылка для оплаты заявки

- **Файл:** `pages/hdfcbank/newpayment.txt`
- **Запрос:** `CLAIM` (обязательный) — номер заявки; `MERCHANT` (обязательный) — `merchant` из `PayVariant_List`; `AMOUNT` (обязательный) — сумма оплаты в валюте из `Hdfcbank_PayData`; `RETURNURL` (необязательный) — ссылка возврата клиента из платёжной системы HDFCBank.
- **Ответ:** объект `Hdfcbank_NewPayment`: `id`, `status` (в примере `NEW`), `orderId`, `paymentLink` (ссылка на страницу оплаты). Описания полей нет.
- **Ошибки и ограничения:** на странице не сказано.
- **Примеры на странице:** URL запроса (GET), JSON-ответ.
- **Связано:** `PayVariant_List`, `Hdfcbank_PayData`.

### `Hdfcbank_PaymentStatus` — актуальный статус

- **Файл:** `pages/hdfcbank/paymentstatus.txt`
- **Запрос:** `RECEIPT` (обязательный) — номер инвойса в системе САМО-Тур.
- **Ответ:** объект `Hdfcbank_PaymentStatus`: вложенный `response` (`orderId`, `status` — в примере `NEW`, `statusId` — `10`, `txnUuid`, `amount`, `refunded`, `amountRefunded`), `processedStatus` (`0`), `error` («Платеж ещё не подтвержден»). Описания полей нет.
- **Ошибки и ограничения:** на странице не сказано.
- **Примеры на странице:** URL запроса (GET), JSON-ответ.
- **Связано:** на странице ссылок нет; в примере `RECEIPT=19402` совпадает с `orderId` из примера `Hdfcbank_NewPayment` (⚠ вывод: `RECEIPT` = `orderId`).

### `Hdfcbank_PayDataForBron` — данные для оплаты во время бронирования

- **Файл:** `pages/hdfcbank/paydataforbron.txt`
- **Запрос:** `Cat_Claim` (обязательный) — идентификатор предложения (поле `id` из ответа `Tickets_Prices`); `MERCHANT` (обязательный) — `merchant` из `PayVariant_List`; `Claim_Guid` (обязательный) — GUID заявки (`claim_guid` из `Booking_Init` или из `Booking_GetClaimInfo`).
- **Ответ:** объект `Hdfcbank_PayDataForBron`: `ratio`, `commissionPercent`, `minCommissionSum`, `maxCommissionSum`, `amount`, `maxAmount`, `minAmount` (в примере все три суммы равны), `merchant`, `paid`, `currency`, `moduleName`, `hiddenFields` (`claimGuid`, `catClaim`), `provider`, `needPayer`, `claim` (пустая строка), `payers` (пустой массив). Описания полей нет.
- **Ошибки и ограничения:** на странице не сказано.
- **Примеры на странице:** URL запроса (GET), JSON-ответ.
- **Связано:** `Tickets_Prices`, `PayVariant_List`, `Booking_Init`, `Booking_GetClaimInfo`.

### `Hdfcbank_NewPaymentForBron` — ссылка для оплаты во время бронирования

- **Файл:** `pages/hdfcbank/newpaymentforbron.txt`
- **Запрос:** `Cat_Claim` (обязательный) — идентификатор предложения (поле `id` из `Tickets_Prices`); `MERCHANT` (обязательный) — `merchant` из `PayVariant_List`; `AMOUNT` (обязательный) — сумма оплаты в валюте из `Hdfcbank_PayData`; `Claim_Guid` (обязательный) — GUID заявки (`claim_guid` из `Booking_Init` или `Booking_GetClaimInfo`); `RETURNURL` (необязательный) — ссылка возврата клиента из платёжной системы HDFCbank.
- **Ответ:** объект `Hdfcbank_NewPaymentForBron`: `id`, `status` (`NEW`), `orderId`, `paymentLink`.
- **Ошибки и ограничения:** на странице не сказано.
- **Примеры на странице:** URL запроса (GET) с `RETURNURL` и `Claim_Guid`, JSON-ответ.
- **Связано:** `Tickets_Prices`, `PayVariant_List`, `Hdfcbank_PayData`, `Booking_Init`, `Booking_GetClaimInfo`.

## Страницы без метода

Нет.

## Неясности и противоречия

- Регистр имени метода: в заголовках `HDFCBank_*`, в примерах URL и ответах `Hdfcbank_*` — все пять страниц. Какой вариант принимает сервер и важен ли регистр, не сказано.
- В статусе поле называется `processedStatus`, а у других банков (`tbank`, `alfabank`, `yookassa`, `tbankcredit`) — `statusProcessed` (`pages/hdfcbank/paymentstatus.txt`).
- `RECEIPT` описан как «номер инвойса в системе САМО-Тур», но `NewPayment` поля `receipt` не возвращает; только по совпадению значений в примерах видно, что это `orderId`.
- `Hdfcbank_NewPaymentForBron` ссылается на `Hdfcbank_PayData`, а не на `Hdfcbank_PayDataForBron`; источником `merchant` назван `PayVariant_List`, а не `PayVariant_ListForBron`.
- Ни одно поле ответа не описано (`ratio`, `statusId`, `needPayer`, `provider`, `payers`, `hiddenFields`); значения статусов не перечислены. `maxAmount` = `"0"` в `Hdfcbank_PayData` при сумме 566033.92 — что значит ноль, не сказано.
- Валюта в примерах — `RUB`, хотя адрес платёжной страницы индийского банка; пересчёт (`ratio`) не объяснён.
- Страницы-оглавления раздела среди назначенных файлов нет.

## Прочитанные файлы

- `pages/hdfcbank/newpayment.txt` — 31 строка
- `pages/hdfcbank/newpaymentforbron.txt` — 32 строки
- `pages/hdfcbank/paydata.txt` — 37 строк
- `pages/hdfcbank/paydataforbron.txt` — 43 строки
- `pages/hdfcbank/paymentstatus.txt` — 34 строки
