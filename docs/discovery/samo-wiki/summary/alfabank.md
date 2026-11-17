# Alfabank — оплата заявки через Альфа-Банк: карта, QR СБП, QR СБП для юрлиц (B2B)

Страниц: 7 (6 методов + 1 инструкция по настройке во вложенной папке `sbpqrb2b/`). Исходники: `pages/alfabank/`.

## Коротко

- Три способа: ссылка на платёжную страницу банка (`Alfabank_NewPayment`), QR-код СБП (`Alfabank_SbpQr`), платёжная ссылка и QR СБП B2B (`Alfabank_SbpQrB2B`).
- Порядок (по ссылкам на страницах): `PayVariant_List` (взять `merchant`) → `Alfabank_PayData` (сумма и валюта) → один из методов создания платежа → проверка статуса по `RECEIPT`: `Alfabank_SbpQrStatus` для QR, `Alfabank_SbpQrB2BStatus` для B2B.
- Номер инвойса `receipt` приходит в ответе метода создания платежа и передаётся в метод статуса.
- СБП работает ТОЛЬКО с рублёвыми транзакциями (выделено на страницах как важное).
- В `Alfabank_SbpQrB2B` сумма `AMOUNT` — в копейках; в остальных методах — «в валюте из `Alfabank_PayData`».
- Метода проверки статуса для оплаты по ссылке `Alfabank_NewPayment` в разделе нет.
- B2B требует настройки на сервере оператора (сертификат, идентификаторы от банка) — см. `pages/alfabank/sbpqrb2b/manual.txt`.

## Методы

| Метод (`action`) | Что делает | Файл |
|---|---|---|
| `Alfabank_PayData` | Данные по заявке для оплаты: сумма, валюта, границы, комиссия | `pages/alfabank/paydata.txt` |
| `Alfabank_NewPayment` | Создаёт ссылку на оплату заявки | `pages/alfabank/newpayment.txt` |
| `Alfabank_SbpQr` | Выдаёт QR-код СБП | `pages/alfabank/sbpqr.txt` |
| `Alfabank_SbpQrStatus` | Статус оплаты по QR СБП | `pages/alfabank/sbpqrstatus.txt` |
| `Alfabank_SbpQrB2B` | Регистрирует одноразовую платёжную ссылку и QR СБП B2B | `pages/alfabank/sbpqrb2b.txt` |
| `Alfabank_SbpQrB2BStatus` | Входящие платежи по ссылке B2B | `pages/alfabank/sbpqrb2bstatus.txt` |

## Подробно

### `Alfabank_PayData` — данные по заявке для оплаты

- **Файл:** `pages/alfabank/paydata.txt`
- **Запрос:** `CLAIM` (обязательный) — номер заявки; `MERCHANT` (обязательный) — идентификатор мерчанта (`merchant` из `PayVariant_List`).
- **Ответ:** объект `Alfabank_PayData`: `commissionPercent`, `minCommissionSum`, `amount`, `maxAmount`, `minAmount`, `merchant`, `paid`, `currency`, `moduleName`. Описания полей нет; в примере `currency` = `EUR`, `moduleName` = `alfabank`.
- **Ошибки и ограничения:** на странице не сказано.
- **Примеры на странице:** URL запроса (GET), JSON-ответ.
- **Связано:** `PayVariant_List`.

### `Alfabank_NewPayment` — ссылка для оплаты заявки

- **Файл:** `pages/alfabank/newpayment.txt`
- **Запрос:** `CLAIM` (обязательный) — номер заявки; `MERCHANT` (обязательный) — `merchant` из `PayVariant_List`; `AMOUNT` (обязательный) — сумма оплаты в валюте из `Alfabank_PayData`; `RETURNURL` (необязательный) — ссылка возврата клиента из платёжной системы АльфаБанка, по умолчанию возврат в модуль «Просмотр заявки (для частных лиц)».
- **Ответ:** объект `Alfabank_NewPayment`: `redirect` (ссылка на страницу оплаты банка), `orderId`, `receipt`. Описания полей нет.
- **Ошибки и ограничения:** на странице не сказано.
- **Примеры на странице:** URL запроса (GET), JSON-ответ.
- **Связано:** `PayVariant_List`, `Alfabank_PayData`.

### `Alfabank_SbpQr` — QR-код Системы Быстрых Платежей

- **Файл:** `pages/alfabank/sbpqr.txt`
- **Запрос:** `CLAIM` (обязательный) — номер заявки; `MERCHANT` (обязательный) — `merchant` из `PayVariant_List`; `AMOUNT` (обязательный) — сумма оплаты в валюте из `Alfabank_PayData`; `RETURNURL` (необязательный) — ссылка возврата клиента, по умолчанию модуль «Просмотр заявки (для частных лиц)».
- **Ответ:** объект `Alfabank_SbpQr`: `qrId` — идентификатор QR в СБП; `renderedQr` — QR в PNG, закодирован в Base64 (показывать как `<img src="data:image/png;base64, ...">`); `payload` — ссылка на страницу НСПК с этим QR (можно закодировать своим генератором QR, в банковских приложениях работает так же); `qrStatus` — статус платежа, при создании всегда `STARTED`; `receipt` — есть в примере, не описан.
- **Ошибки и ограничения:** СБП работает только с рублёвыми транзакциями.
- **Примеры на странице:** URL запроса (GET), JSON-ответ.
- **Связано:** `PayVariant_List`, `Alfabank_PayData`.

### `Alfabank_SbpQrStatus` — статус оплаты по QR СБП

- **Файл:** `pages/alfabank/sbpqrstatus.txt`
- **Запрос:** `RECEIPT` (обязательный) — номер инвойса в системе САМО-Тур.
- **Ответ:** объект `Alfabank_SbpQrStatus`: `qrType` — тип QR (в примере `DYNAMIC`); `qrStatus` — статус оплаты по QR; `transactionState` — статус заказа: `CREATED` (создан), `DECLINED` (отклонён), `DEPOSITED` (оплачен); `statusProcessed` — статус платежа (в примере `0`). В примере также `payload`, `transactionStateExtension` (`SBP_C2B_STARTED`), `error` («Платеж ещё не подтвержден») — не описаны.
- **Ошибки и ограничения:** на странице не сказано.
- **Примеры на странице:** URL запроса (GET), JSON-ответ (не закрыт).
- **Связано:** на странице ссылок нет; `RECEIPT` — это `receipt` из `Alfabank_SbpQr` (⚠ вывод).

### `Alfabank_SbpQrB2B` — одноразовая платёжная ссылка и QR СБП B2B

- **Файл:** `pages/alfabank/sbpqrb2b.txt`
- **Запрос:** `CLAIM` (обязательный) — номер заявки; `MERCHANT` (обязательный) — `merchant` из `PayVariant_List`; `AMOUNT` (обязательный) — сумма к зачислению в копейках; `RETURNURL` (выделен как обязательный, но описан с поведением «по умолчанию») — ссылка возврата клиента.
- **Ответ:** объект `Alfabank_SbpQrB2B`: `qrcId` — идентификатор QR в СБП; `payload` — платёжная ссылка; `name` — наименование ссылки; `payeeAccount` — счёт зачисления; `merchantId` — идентификатор ТСП; `amount` — сумма в копейках; `qrcType` — `ONETIME` (одноразовая) или `REUSABLE` (многоразовая); `paymentPurpose` — назначение платежа; `takeTax` — `true`/`false`, облагается ли НДС; `taxAmount` — сумма налога в копейках; `image` — QR в PNG, Base64; `lastPayment` — последний входящий платёж (в примере: `amount`, `taxAmount`, `paymentPurpose`, `payerAccount`, `currency`, `timestamp`, `payerInfo` с `name`, `inn`, `bik`, `accountType`, `bankName`, `bankCorrAccount`); `uip` — уникальный идентификатор платежа; `registrationDate`, `expirationDate` — регистрация и истечение ссылки, ISO 8601; `receipt` — номер инвойса в системе САМО-Тур.
- **Ошибки и ограничения:** СБП работает только с рублёвыми транзакциями. Сервис — для регистрации ссылок и QR по запросу получателя, получатель передаёт их плательщику.
- **Примеры на странице:** URL запроса (GET), JSON-ответ (не закрыт).
- **Связано:** `PayVariant_List`; настройка — `pages/alfabank/sbpqrb2b/manual.txt`.

### `Alfabank_SbpQrB2BStatus` — входящие платежи по ссылке B2B

- **Файл:** `pages/alfabank/sbpqrb2bstatus.txt`
- **Запрос:** `RECEIPT` (обязательный) — номер инвойса в системе САМО-Тур.
- **Ответ:** объект `Alfabank_SbpQrB2BStatus`: `pagination` — параметры пагинации (`limit`, `offset`, `totalCount`); `payments` — массив входящих платежей (`qrcId`, `nspkTransactionId`, `amount`, `taxAmount`, `paymentPurpose`, `payeeAccount`, `payerAccount`, `currency`, `timestamp`, `payerInfo` и `recipientInfo` с `name`, `inn`, `bik`, `accountType`, `bankName`, `bankCorrAccount`); `statusProcessed` — статус платежа (в примере `1`).
- **Ошибки и ограничения:** на странице не сказано.
- **Примеры на странице:** URL запроса (GET), JSON-ответ (не закрыт).
- **Связано:** на странице ссылок нет; `RECEIPT` — это `receipt` из `Alfabank_SbpQrB2B` (⚠ вывод).

## Страницы без метода

### `pages/alfabank/sbpqrb2b/manual.txt` — инструкция по настройке СБП B2B Альфа-Банка на стороне оператора

Заголовок страницы тот же, что у метода (`Alfabank_SbpQrB2B`), но это инструкция для администратора сервера САМО-Тур, а не описание API.

- Нужен IT-специалист (администратор веб-сервера). При обращении в Альфа-Банк сообщать, что используется ПО САМО-Тур.
- Нужен купленный модуль «Платёжные системы» для ПК «САМО-Тур»; сначала настроить платёжную систему «Альфабанк» (ссылка на `samotour:manual:administration:pay_variant`).
- В справочнике партнёров добавить расчётный счёт в Альфабанке и указать банк в настройках платёжной системы (сам расчётный счёт получателя указывать не обязательно).
- Поля настроек мерчанта: `Certificate Path` (абсолютный путь к файлу), `Certificate Password`, `clientId`, `b2bClientId`, `partnerId`, `merchantId`. `LegalId` для B2B СБП не используется. Идентификаторы `b2bClientId`, `partnerId`, `merchantId` высылает банк.
- Сертификат SSL — `.p12` или `.pfx`; лежит на Unix-системе, где развёрнуты файлы онлайна и PHP, с правами на чтение.
- ОБЯЗАТЕЛЬНО: перед получением боевого сертификата пройти тестирование с тестовым сертификатом. Даны ссылки на инструкции developers.alfabank.ru (TLS, clientId, тестовые client_id и scope).
- Тестирование: сертификат в `/etc/ssl/alfabank/`, владелец `root:<пользователь PHP-FPM>` (в примере `www-data`), права `750` на папку и `640` на файл; команды `chown`/`chmod` приведены.
- OpenSSL 3.x и выше: включить legacy-режим в `openssl.cnf` (блок настроек приведён), затем перезапустить `php-fpm`. Команды проверки версии, провайдеров, OpenSSL у PHP, пути конфига.
- Production: при создании pfx на OpenSSL 3.x — legacy-режим либо шифрование `AES-256-CBC` (пример команды `openssl pkcs12 -export`). Команды проверки чтения сертификата и пароля от имени `www-data`.
- Help: если `curl` собран с NSS, а не OpenSSL, сертификат может не читаться; обход — собрать PEM из PFX и подложить вместо pfx (команды приведены).
- Установка сертификатов Минцифры: скачивать только с gosuslugi.ru/crt, скопировать в `/usr/local/share/ca-certificates/`, `update-ca-certificates`.
- Ошибка `open_basedir restriction in effect`: добавить `/etc/ssl/alfabank/` в `php_admin_value[open_basedir]` в конфигурации веб-сервера.

## Неясности и противоречия

- `pages/alfabank/sbpqrb2b.txt`: `RETURNURL` выделен жирным как обязательный, но текст говорит «по умолчанию клиенты будут возвращаться…»; в примере URL его нет. В описании поля `image` написано подставлять `renderedQr` — такого поля в этом ответе нет.
- Единицы `AMOUNT` разные: копейки в `Alfabank_SbpQrB2B`, «валюта из PayData» в `Alfabank_SbpQr` и `Alfabank_NewPayment`. Про `Alfabank_SbpQr`: в примере `AMOUNT=1200` и в `payload` `sum=1200` — рубли это или копейки, не сказано.
- `Alfabank_PayData` в примере отдаёт валюту `EUR`, при этом СБП — только рубли; как пересчитывается, не сказано.
- Нет метода статуса для `Alfabank_NewPayment` (оплата по ссылке); поля `orderId` и `receipt` его ответа не описаны.
- Значения `statusProcessed` и `qrStatus` не перечислены (`pages/alfabank/sbpqrstatus.txt`, `pages/alfabank/sbpqrb2bstatus.txt`). Поля `payload`, `transactionStateExtension`, `error` в `Alfabank_SbpQrStatus` не описаны.
- JSON-примеры не закрыты в `sbpqrb2b.txt`, `sbpqrb2bstatus.txt`, `sbpqrstatus.txt`.
- `pages/alfabank/sbpqrb2b/manual.txt`: в разделе Help команда `cat ****.pem ****.pem` объединяет файл сам с собой (ключ `****_key_tmp.pem` не участвует) — похоже на опечатку (⚠ вывод). Ссылка «Установка сертификатов Минцифры» ведёт на якорь этой же страницы. Нет страницы-оглавления раздела `alfabank` в корне `pages/` среди назначенных файлов.

## Прочитанные файлы

- `pages/alfabank/newpayment.txt` — 28 строк
- `pages/alfabank/paydata.txt` — 32 строки
- `pages/alfabank/sbpqr.txt` — 39 строк
- `pages/alfabank/sbpqrb2b.txt` — 81 строка
- `pages/alfabank/sbpqrb2b/manual.txt` — 208 строк
- `pages/alfabank/sbpqrb2bstatus.txt` — 61 строка
- `pages/alfabank/sbpqrstatus.txt` — 34 строки
