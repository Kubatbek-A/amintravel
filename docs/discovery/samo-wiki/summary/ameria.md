# Ameria — оплата заявки через AmeriaBank (Армения)

Страниц: 3 (2 в папке + страница-оглавление `pages/ameria.txt`). Исходники: `pages/ameria/`, `pages/ameria.txt`.

## Коротко

- Порядок (по порядку ссылок в оглавлении и ссылкам в параметрах, ⚠ вывод): `PayVariant_List` (взять `merchant`; `alias` = `ameria`) → `Ameria_PayData` (сумма, валюта) → `Ameria_NewPayment` (ссылка `redirectUrl`).
- Метода проверки статуса оплаты в разделе нет.
- Ссылка на оплату лежит в поле `redirectUrl`; номера инвойса (`receipt`) в ответе нет.

## Методы

| Метод (`action`) | Что делает | Файл |
|---|---|---|
| `Ameria_PayData` | Данные по заявке для оплаты | `pages/ameria/paydata.txt` |
| `Ameria_NewPayment` | Создаёт ссылку для оплаты заявки | `pages/ameria/newpayment.txt` |

## Подробно

### `Ameria_PayData` — данные по заявке для оплаты

- **Файл:** `pages/ameria/paydata.txt`
- **Запрос:** `CLAIM` (обязательный) — номер заявки; `MERCHANT` (обязательный) — `merchant` из `PayVariant_List`.
- **Ответ:** объект `Ameria_PayData`: `commissionPercent`, `minCommissionSum`, `amount`, `maxAmount`, `minAmount`, `merchant`, `paid`, `currency` (в примере `EUR`), `moduleName` (`ameria`). Описания полей нет.
- **Ошибки и ограничения:** на странице не сказано.
- **Примеры на странице:** URL запроса (GET), JSON-ответ.
- **Связано:** `PayVariant_List`.

### `Ameria_NewPayment` — ссылка для оплаты заявки

- **Файл:** `pages/ameria/newpayment.txt`
- **Запрос:** `CLAIM` (обязательный) — номер заявки; `MERCHANT` (обязательный) — `merchant` из `PayVariant_List`; `AMOUNT` (обязательный) — сумма оплаты в валюте из `Ameria_PayData`; `RETURNURL` (необязательный) — ссылка возврата клиента из платёжной системы Америа, по умолчанию модуль «Просмотр заявки (для частных лиц)».
- **Ответ:** объект `Ameria_NewPayment`: `PaymentID`, `ResponseCode` (в примере `1`), `ResponseMessage` (`OK`), `redirectUrl` (ссылка на страницу оплаты банка). Описания полей нет.
- **Ошибки и ограничения:** на странице не сказано.
- **Примеры на странице:** URL запроса (GET), JSON-ответ.
- **Связано:** `PayVariant_List`, `Ameria_PayData`.

## Страницы без метода

### `pages/ameria.txt` — оглавление раздела «Ameria (Армения)»

Только две ссылки: `paydata`, `newpayment`. Пояснений нет.

## Неясности и противоречия

- Нет метода статуса оплаты и нет `receipt` в ответе — как узнать, что заявка оплачена, не сказано.
- Значения `ResponseCode` не описаны (в примере `1` при `ResponseMessage` = `OK`) — `pages/ameria/newpayment.txt`.
- В примерах разные номера мерчанта: `MERCHANT=17` в запросе `Ameria_PayData` и `merchant` = `11` в ответе; `MERCHANT=36` в `Ameria_NewPayment`; в примере `PayVariant_List` у `ameria` `merchant` = `38`.
- Ни одно поле ответа не описано.

## Прочитанные файлы

- `pages/ameria.txt` — 4 строки
- `pages/ameria/newpayment.txt` — 28 строк
- `pages/ameria/paydata.txt` — 31 строка
