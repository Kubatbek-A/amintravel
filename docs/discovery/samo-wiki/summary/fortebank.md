# Fortebank — оплата заявки через ForteBank (Казахстан)

Страниц: 3 (2 в папке + страница-оглавление `pages/fortebank.txt`). Исходники: `pages/fortebank/`, `pages/fortebank.txt`.

## Коротко

- Порядок (по порядку ссылок в оглавлении и ссылкам в параметрах, ⚠ вывод): `PayVariant_List` (взять `merchant`; `alias` = `fortebank`) → `Fortebank_PayData` (сумма, валюта) → `Fortebank_NewPayment` (ссылка `redirectUrl`).
- Метода проверки статуса оплаты в разделе нет.
- Ответ `Fortebank_NewPayment` — одно поле `redirectUrl`; номера инвойса нет.

## Методы

| Метод (`action`) | Что делает | Файл |
|---|---|---|
| `Fortebank_PayData` | Данные по заявке для оплаты | `pages/fortebank/paydata.txt` |
| `Fortebank_NewPayment` | Создаёт ссылку для оплаты заявки | `pages/fortebank/newpayment.txt` |

## Подробно

### `Fortebank_PayData` — данные по заявке для оплаты

- **Файл:** `pages/fortebank/paydata.txt`
- **Запрос:** `CLAIM` (обязательный) — номер заявки; `MERCHANT` (обязательный) — `merchant` из `PayVariant_List`.
- **Ответ:** объект `Fortebank_PayData`: `commissionPercent`, `minCommissionSum`, `amount`, `maxAmount`, `minAmount`, `merchant`, `paid`, `currency` (в примере `EUR`), `moduleName` (в примере `ameria`). Описания полей нет.
- **Ошибки и ограничения:** на странице не сказано.
- **Примеры на странице:** URL запроса (GET), JSON-ответ.
- **Связано:** `PayVariant_List`.

### `Fortebank_NewPayment` — ссылка для оплаты заявки

- **Файл:** `pages/fortebank/newpayment.txt`
- **Запрос:** `CLAIM` (обязательный) — номер заявки; `MERCHANT` (обязательный) — `merchant` из `PayVariant_List`; `AMOUNT` (обязательный) — сумма оплаты в валюте из `Fortebank_PayData`; `RETURNURL` (необязательный) — ссылка возврата клиента из платёжной системы Фортебанк, по умолчанию модуль «Просмотр заявки (для частных лиц)».
- **Ответ:** объект `Fortebank_NewPayment`: `redirectUrl` — ссылка на страницу оплаты банка (в примере в ней параметры `id` и `password`).
- **Ошибки и ограничения:** на странице не сказано.
- **Примеры на странице:** URL запроса (GET), JSON-ответ.
- **Связано:** `PayVariant_List`, `Fortebank_PayData`.

## Страницы без метода

### `pages/fortebank.txt` — оглавление раздела «Fortebank (Казахстан)»

Только две ссылки: `paydata`, `newpayment`. Пояснений нет.

## Неясности и противоречия

- `pages/fortebank/paydata.txt`: в примере ответа `moduleName` = `ameria` — пример скопирован со страницы Ameria (⚠ вывод); настоящее значение на странице не показано.
- Нет метода статуса оплаты и нет `receipt` в ответе — как узнать, что заявка оплачена, не сказано.
- В примерах разные номера мерчанта: `MERCHANT=17` в запросе `Fortebank_PayData` и `merchant` = `11` в ответе; `MERCHANT=26` в `Fortebank_NewPayment` (совпадает с примером `PayVariant_List`).
- Ни одно поле ответа не описано.

## Прочитанные файлы

- `pages/fortebank.txt` — 4 строки
- `pages/fortebank/newpayment.txt` — 25 строк
- `pages/fortebank/paydata.txt` — 31 строка
