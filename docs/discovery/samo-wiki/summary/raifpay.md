# RaifPay — оплата заявки через Райффайзен: QR СБП, виджет, платёжная страница

Страниц: 6 (5 в папке + страница-оглавление `pages/raifpay.txt`). Исходники: `pages/raifpay/`, `pages/raifpay.txt`.

## Коротко

- Порядок (по оглавлению и ссылкам в параметрах): `PayVariant_List` (взять `merchant`) → `Raifpay_PayData` (сумма, валюта и `moduleType`) → метод, соответствующий типу модуля.
- Тип модуля определяет метод (из оглавления): `sbpQr` → `Raifpay_NewQr`; `widget` → `Raifpay_WidgetParams`; `paymentPage` → `Raifpay_PaymentPage` (добавлен в версии 2026.02) вместо `Raifpay_PaymentPageParams` (удалён в версии 2026.02).
- Метода проверки статуса оплаты в разделе нет. В параметрах виджета есть адреса возврата `successUrl`/`failUrl` с `RESULT=OK`/`RESULT=FAIL`.
- `Raifpay_WidgetParams` отдаёт данные для js-библиотеки RaifPay (github.com/Raiffeisen-DGTL/ecom-sdk-javascript).
- В `Raifpay_PaymentPage` переходить нужно по ссылке из `payformUrl`.

## Методы

| Метод (`action`) | Что делает | Файл |
|---|---|---|
| `Raifpay_PayData` | Данные по заявке для оплаты, включая тип модуля | `pages/raifpay/paydata.txt` |
| `Raifpay_NewQr` | Создаёт QR СБП / ссылку для оплаты (тип `sbpQr`) | `pages/raifpay/newqr.txt` |
| `Raifpay_WidgetParams` | Параметры для js-виджета RaifPay (тип `widget`) | `pages/raifpay/widgetparams.txt` |
| `Raifpay_PaymentPage` | Данные заказа со ссылкой на платёжную форму (тип `paymentPage`, с 2026.02) | `pages/raifpay/paymentpage.txt` |
| `Raifpay_PaymentPageParams` | Данные для отправки формы на `formAction` (тип `paymentPage`, удалён в 2026.02) | `pages/raifpay/paymentpageparams.txt` |

## Подробно

### `Raifpay_PayData` — данные по заявке для оплаты

- **Файл:** `pages/raifpay/paydata.txt`
- **Запрос:** `CLAIM` (обязательный) — номер заявки; `MERCHANT` (обязательный) — `merchant` из `PayVariant_List`.
- **Ответ:** объект `Raifpay_PayData`: `commissionPercent`, `minCommissionSum`, `amount`, `maxAmount`, `minAmount`, `merchant`, `paid`, `currency` (в примере `EUR`), `moduleName` (`raifpay`), `moduleType` (в примере `sbpQr`). Описания полей нет.
- **Ошибки и ограничения:** на странице не сказано.
- **Примеры на странице:** URL запроса (GET), JSON-ответ.
- **Связано:** `PayVariant_List`.

### `Raifpay_NewQr` — ссылка/QR для оплаты заявки

- **Файл:** `pages/raifpay/newqr.txt`
- **Запрос:** `CLAIM` (обязательный) — номер заявки; `MERCHANT` (обязательный) — `merchant` из `PayVariant_List`; `AMOUNT` (обязательный) — сумма оплаты в валюте из `Raifpay_PayData`; `RETURNURL` (необязательный) — ссылка возврата клиента из платёжной системы, по умолчанию модуль «Просмотр заявки (для частных лиц)».
- **Ответ:** объект `Raifpay_NewQr`: `qrId`, `qrStatus` (в примере `NEW`), `payload` (ссылка `qr.nspk.ru/...`), `qrUrl` (адрес картинки QR на стороне банка), `receipt`. Описания полей нет.
- **Ошибки и ограничения:** на странице не сказано.
- **Примеры на странице:** URL запроса (GET), JSON-ответ.
- **Связано:** `PayVariant_List`, `Raifpay_PayData`.

### `Raifpay_WidgetParams` — параметры для js-библиотеки RaifPay

- **Файл:** `pages/raifpay/widgetparams.txt`
- **Запрос:** `CLAIM` (обязательный) — номер заявки; `MERCHANT` (обязательный) — `merchant` из `PayVariant_List`; `AMOUNT` (обязательный) — сумма оплаты в валюте из `Raifpay_PayData`; `RETURNURL` (необязательный) — ссылка возврата клиента из виджета, по умолчанию модуль «Просмотр заявки (для частных лиц)».
- **Ответ:** объект `Raifpay_WidgetParams`: `isTest`, `publicId`, `amount`, `comment`, `locale`, `style` (вложенно `header`: `logo`, `titlePlace`), `successSbpUrl`, `successUrl`, `failUrl`, `orderId`. Описания полей нет. В адресах возврата из примера — параметры `CLAIM`, `RECEIPT`, `PROVIDER=raifpay`, `RESULT=OK`/`FAIL`.
- **Ошибки и ограничения:** на странице не сказано.
- **Примеры на странице:** URL запроса (GET), JSON-ответ; ссылка на SDK на GitHub.
- **Связано:** `PayVariant_List`, `Raifpay_PayData`.

### `Raifpay_PaymentPage` — данные заказа и ссылка на платёжную форму

- **Файл:** `pages/raifpay/paymentpage.txt`
- **Запрос:** `CLAIM` (обязательный) — номер заявки; `MERCHANT` (обязательный) — `merchant` из `PayVariant_List`; `AMOUNT` (обязательный) — сумма оплаты в валюте из `Raifpay_PayData`. Параметра `RETURNURL` на странице нет.
- **Ответ:** в примере без обёртки с именем метода: `id`, `amount`, `comment`, `extra` (`property1`, `property2`), `expirationDate`, `paymentDetails`, `status` (вложенно `value` — в примере `NEW`, `date`), `payformUrl` (на неё нужно переходить). Описания полей нет.
- **Ошибки и ограничения:** по оглавлению — добавлен в версии 2026.02.
- **Примеры на странице:** URL запроса (GET), JSON-ответ (с заглушками `string`, синтаксически неверный).
- **Связано:** `PayVariant_List`, `Raifpay_PayData`.

### `Raifpay_PaymentPageParams` — данные для отправки формы на `formAction`

- **Файл:** `pages/raifpay/paymentpageparams.txt`
- **Запрос:** `CLAIM` (обязательный) — номер заявки; `MERCHANT` (обязательный) — `merchant` из `PayVariant_List`; `AMOUNT` (обязательный) — сумма оплаты в валюте из `Raifpay_PayData`; `RETURNURL` (необязательный) — ссылка возврата клиента из платёжной системы, по умолчанию модуль «Просмотр заявки (для частных лиц)».
- **Ответ:** объект `Raifpay_PaymentPageParams`: `isTest`, `publicId`, `amount`, `comment`, `locale`, `style` (`header`: `logo`, `titlePlace`), `successSbpUrl`, `successUrl`, `failUrl`, `orderId`, `formAction` (адрес, на который отправляется форма). Описания полей нет.
- **Ошибки и ограничения:** по оглавлению — удалён в версии 2026.02.
- **Примеры на странице:** URL запроса (GET) — в нём `action=Raifpay_WidgetParams`; JSON-ответ.
- **Связано:** `PayVariant_List`, `Raifpay_PayData`.

## Страницы без метода

### `pages/raifpay.txt` — оглавление раздела RaifPay

- Данные для оплаты по заявке — `Raifpay_PayData`.
- Тип модуля `sbpQr` — `Raifpay_NewQr`.
- Тип модуля `widget` — `Raifpay_WidgetParams`.
- Тип модуля `paymentPage` (удалён в версии 2026.02) — `Raifpay_PaymentPageParams`.
- Тип модуля `paymentPage` (добавлен в версии 2026.02) — `Raifpay_PaymentPage`.

## Неясности и противоречия

- Нет метода проверки статуса оплаты; как узнать об оплате по QR (`Raifpay_NewQr` отдаёт `receipt`), не сказано.
- `pages/raifpay/paymentpageparams.txt`: в примере URL стоит `action=Raifpay_WidgetParams`, а не `Raifpay_PaymentPageParams`.
- `pages/raifpay/paymentpage.txt`: ответ в примере без ключа `Raifpay_PaymentPage`, с заглушками и лишней закрывающей скобкой — похоже на копию примера из документации банка (⚠ вывод). Параметра `RETURNURL` нет, в отличие от остальных методов.
- Суммы в примерах не сходятся: запрос `AMOUNT=10`, в ответах `Raifpay_WidgetParams`/`Raifpay_PaymentPageParams` `amount` = `"100"`, в `payload` из `Raifpay_NewQr` `sum=10000`. Единицы измерения не объяснены.
- `pages/raifpay/paydata.txt`: запрос с `MERCHANT=17`, в ответе `merchant` = `11`; в JSON нет запятой после `moduleName`; валюта в примере `EUR`, хотя QR — СБП.
- Формулировка оглавления «тип модуля paymentPage (Удалён в версии 2026.02)» относится к методу `Raifpay_PaymentPageParams`, а не к самому типу — тип остался с новым методом (⚠ вывод).
- Ни одно поле ответа не описано.

## Прочитанные файлы

- `pages/raifpay.txt` — 7 строк
- `pages/raifpay/newqr.txt` — 29 строк
- `pages/raifpay/paydata.txt` — 32 строки
- `pages/raifpay/paymentpage.txt` — 37 строк
- `pages/raifpay/paymentpageparams.txt` — 40 строк
- `pages/raifpay/widgetparams.txt` — 40 строк
