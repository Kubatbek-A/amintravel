# Tbank — оплата заявки через Т-Банк: ссылка на оплату, QR СБП, оплата во время бронирования

Страниц: 8. Исходники: `pages/tbank/`.

## Коротко

- Оплата готовой заявки по ссылке: `PayVariant_List` (взять `merchant`) → `Tbank_PayData` (сумма, валюта) → `Tbank_NewPayment` (ссылка `redirect`, `transaction`, `receipt`) → `Tbank_PaymentStatus` по `RECEIPT` и `TRANSACTION`.
- Оплата через QR СБП: `Tbank_InitiatePayment` → `Tbank_SbpQr` (страница прямо говорит: «вызывается после» `Tbank_InitiatePayment`) → `Tbank_SbpQrStatus`.
- Оплата во время бронирования (заявки ещё нет): `Tbank_PayDataForBron` → `Tbank_NewPaymentForBron`; вместо `CLAIM` передаются `Cat_Claim` (предложение из `Tickets_Prices`) и `Claim_Guid` (из `Booking_Init` или `Booking_GetClaimInfo`).
- Порядок «PayData → NewPayment → статус» целиком нигде не расписан — он виден из ссылок в параметрах (⚠ вывод), кроме связки `InitiatePayment` → `SbpQr`.
- Статус «не оплачено» в примерах: `status` = `wait`, `statusProcessed` = `0`, `error` = «Платеж ещё не подтвержден».

## Методы

| Метод (`action`) | Что делает | Файл |
|---|---|---|
| `Tbank_PayData` | Данные по заявке для оплаты | `pages/tbank/paydata.txt` |
| `Tbank_NewPayment` | Создаёт ссылку для оплаты заявки | `pages/tbank/newpayment.txt` |
| `Tbank_InitiatePayment` | Инициирует платёж (шаг перед QR) | `pages/tbank/initpayment.txt` |
| `Tbank_PaymentStatus` | Актуальный статус платежа | `pages/tbank/paymentstatus.txt` |
| `Tbank_SbpQr` | Регистрирует QR СБП и возвращает данные о нём | `pages/tbank/sbpqr.txt` |
| `Tbank_SbpQrStatus` | Актуальный статус платежа по QR | `pages/tbank/sbpqrstatus.txt` |
| `Tbank_PayDataForBron` | Данные для оплаты во время бронирования | `pages/tbank/paydataforbron.txt` |
| `Tbank_NewPaymentForBron` | Ссылка для оплаты во время бронирования | `pages/tbank/newpaymentforbron.txt` |

## Подробно

### `Tbank_PayData` — данные по заявке для оплаты

- **Файл:** `pages/tbank/paydata.txt`
- **Запрос:** `CLAIM` (обязательный) — номер заявки; `MERCHANT` (обязательный) — `merchant` из `PayVariant_List`.
- **Ответ:** объект `Tbank_PayData`: `commissionPercent`, `minCommissionSum`, `maxCommissionSum`, `minAmount`, `maxAmount`, `amount`, `merchant`, `paid`, `currency` (в примере `RUB`), `moduleName` (`tbank`), `provider`, `needPayer`, `claim`. Описания полей нет.
- **Ошибки и ограничения:** на странице не сказано.
- **Примеры на странице:** URL запроса (GET), JSON-ответ.
- **Связано:** `PayVariant_List`.

### `Tbank_NewPayment` — ссылка для оплаты заявки

- **Файл:** `pages/tbank/newpayment.txt`
- **Запрос:** `CLAIM` (обязательный) — номер заявки; `MERCHANT` (обязательный) — `merchant` из `PayVariant_List`; `AMOUNT` (обязательный) — сумма оплаты в валюте из `Tbank_PayData`; `RETURNURL` (необязательный) — ссылка возврата клиента из платёжной системы Tbank.
- **Ответ:** объект `Tbank_NewPayment`: `transaction`, `redirect` (ссылка на оплату), `receipt`. Описания полей нет.
- **Ошибки и ограничения:** на странице не сказано.
- **Примеры на странице:** URL запроса (GET), JSON-ответ.
- **Связано:** `PayVariant_List`, `Tbank_PayData`.

### `Tbank_InitiatePayment` — инициирует платёж

- **Файл:** `pages/tbank/initpayment.txt`
- **Запрос:** `CLAIM` (обязательный) — номер заявки; `MERCHANT` (обязательный) — `merchant` из `PayVariant_List`; `AMOUNT` (обязательный) — сумма оплаты в валюте из `Tbank_PayData`.
- **Ответ:** объект `Tbank_InitiatePayment`: `transaction`, `redirect`, `receipt`. Описания полей нет.
- **Ошибки и ограничения:** на странице не сказано.
- **Примеры на странице:** URL запроса (GET), JSON-ответ.
- **Связано:** `PayVariant_List`, `Tbank_PayData`; после него вызывается `Tbank_SbpQr`.

### `Tbank_PaymentStatus` — актуальный статус

- **Файл:** `pages/tbank/paymentstatus.txt`
- **Запрос:** `RECEIPT` (обязательный) — номер инвойса в системе САМО-Тур; `TRANSACTION` (обязательный) — идентификатор платежа в системе Т‑Бизнес.
- **Ответ:** объект `Tbank_PaymentStatus`: `status` (в примере `wait`), `Params` (массив пар `Key`/`Value`, в примере `Route` = `ACQ`), `statusProcessed` (`0`), `error` («Платеж ещё не подтвержден»). Описания полей и перечня статусов нет.
- **Ошибки и ограничения:** на странице не сказано.
- **Примеры на странице:** URL запроса (GET), JSON-ответ.
- **Связано:** на странице ссылок нет; `RECEIPT` и `TRANSACTION` — это `receipt` и `transaction` из `Tbank_NewPayment` (⚠ вывод, значения в примерах совпадают).

### `Tbank_SbpQr` — регистрирует QR и возвращает данные о нём

- **Файл:** `pages/tbank/sbpqr.txt`
- **Запрос:** `RECEIPT` (обязательный) — номер инвойса в системе САМО-Тур; `TRANSACTION` (обязательный) — идентификатор платежа в системе Т‑Бизнес.
- **Ответ:** объект `Tbank_SbpQr`: `paymentId`, `data` (ссылка `qr.nspk.ru/...`), `receipt`. Описания полей нет.
- **Ошибки и ограничения:** вызывается после `Tbank_InitiatePayment`.
- **Примеры на странице:** URL запроса (GET), JSON-ответ.
- **Связано:** `Tbank_InitiatePayment`.

### `Tbank_SbpQrStatus` — актуальный статус платежа по QR

- **Файл:** `pages/tbank/sbpqrstatus.txt`
- **Запрос:** `RECEIPT` (обязательный) — номер инвойса в системе САМО-Тур; `PaymentId` (обязательный) — идентификатор платежа в системе Т‑Бизнес.
- **Ответ:** объект `Tbank_SbpQrStatus`: `status` (`wait`), `Params` (`Key`/`Value`), `statusProcessed` (`0`), `error`. Описания полей нет.
- **Ошибки и ограничения:** на странице не сказано.
- **Примеры на странице:** URL запроса (GET) — в нём `action=Tbank_PaymentStatus`, а не `Tbank_SbpQrStatus`; JSON-ответ.
- **Связано:** на странице ссылок нет; `PaymentId` — это `paymentId` из `Tbank_SbpQr` (⚠ вывод).

### `Tbank_PayDataForBron` — данные для оплаты во время бронирования

- **Файл:** `pages/tbank/paydataforbron.txt`
- **Запрос:** `Cat_Claim` (обязательный) — идентификатор предложения (поле `id` из ответа `Tickets_Prices`); `MERCHANT` (обязательный) — `merchant` из `PayVariant_List`; `Claim_Guid` (обязательный) — GUID заявки (`claim_guid` из `Booking_Init` или из `Booking_GetClaimInfo`).
- **Ответ:** объект `Tbank_PayDataForBron`: `commissionPercent`, `minCommissionSum`, `maxCommissionSum`, `amount`, `maxAmount`, `minAmount` (в примере все три суммы равны), `merchant`, `paid`, `currency`, `moduleName`, `hiddenFields` (`claimGuid`, `catClaim`), `provider`, `needPayer`, `claim` (пустая строка), `payers` (пустой массив). Описания полей нет.
- **Ошибки и ограничения:** на странице не сказано.
- **Примеры на странице:** URL запроса (GET), JSON-ответ.
- **Связано:** `Tickets_Prices`, `PayVariant_List`, `Booking_Init`, `Booking_GetClaimInfo`.

### `Tbank_NewPaymentForBron` — ссылка для оплаты во время бронирования

- **Файл:** `pages/tbank/newpaymentforbron.txt`
- **Запрос:** `Cat_Claim` (обязательный) — идентификатор предложения (поле `id` из `Tickets_Prices`); `MERCHANT` (обязательный) — `merchant` из `PayVariant_List`; `AMOUNT` (обязательный) — сумма оплаты в валюте из `Tbank_PayData`; `Claim_Guid` (обязательный) — GUID заявки (`claim_guid` из `Booking_Init` или `Booking_GetClaimInfo`); `RETURNURL` (необязательный) — ссылка возврата клиента из платёжной системы Tbank.
- **Ответ:** объект `Tbank_NewPaymentForBron`: `transaction`, `redirect`. Поля `receipt` в примере нет.
- **Ошибки и ограничения:** на странице не сказано.
- **Примеры на странице:** URL запроса (GET) с `RETURNURL` и `Claim_Guid`, JSON-ответ.
- **Связано:** `Tickets_Prices`, `PayVariant_List`, `Tbank_PayData`, `Booking_Init`, `Booking_GetClaimInfo`.

## Страницы без метода

Нет.

## Неясности и противоречия

- `pages/tbank/sbpqrstatus.txt`: в примере URL стоит `action=Tbank_PaymentStatus` с параметром `PaymentId`, хотя страница про `Tbank_SbpQrStatus`; у `Tbank_PaymentStatus` тот же идентификатор называется `TRANSACTION`. Какое имя действует на самом деле — не ясно.
- Разница между `Tbank_InitiatePayment` и `Tbank_NewPayment` не объяснена: параметры (кроме `RETURNURL`) и ответ одинаковые. Нужен ли `Tbank_SbpQr` обязательно после `InitiatePayment` или можно после `NewPayment` — в примере `Tbank_SbpQr` использованы `receipt` и `transaction` из примера `Tbank_NewPayment` (`TN16527`, `8377872359`), а не из `InitiatePayment`.
- `Tbank_NewPaymentForBron` не возвращает `receipt`, а `Tbank_PaymentStatus` требует `RECEIPT` — как проверять статус оплаты при бронировании, не сказано.
- `Tbank_NewPaymentForBron` ссылается на `Tbank_PayData` как источник валюты, а не на `Tbank_PayDataForBron`; источником `merchant` назван `PayVariant_List`, а не `PayVariant_ListForBron`.
- В примерах URL после `RECEIPT=` стоит пробел (`RECEIPT= TN16527`) — `paymentstatus.txt`, `sbpqr.txt`, `sbpqrstatus.txt`.
- Имя файла `initpayment.txt` не совпадает с именем метода `Tbank_InitiatePayment`.
- Ни одно поле ответа не описано; возможные значения `status` и `statusProcessed` не перечислены; смысл `needPayer`, `provider`, `payers`, `hiddenFields` не объяснён. `maxAmount` = `"0"` в `Tbank_PayData` при сумме 212921.25 — что значит ноль, не сказано.
- Страницы-оглавления раздела среди назначенных файлов нет.

## Прочитанные файлы

- `pages/tbank/initpayment.txt` — 27 строк
- `pages/tbank/newpayment.txt` — 30 строк
- `pages/tbank/newpaymentforbron.txt` — 30 строк
- `pages/tbank/paydata.txt` — 36 строк
- `pages/tbank/paydataforbron.txt` — 42 строки
- `pages/tbank/paymentstatus.txt` — 33 строки
- `pages/tbank/sbpqr.txt` — 27 строк
- `pages/tbank/sbpqrstatus.txt` — 33 строки
