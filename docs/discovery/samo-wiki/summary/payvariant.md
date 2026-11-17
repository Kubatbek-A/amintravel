# PayVariant — список способов оплаты, доступных для заявки

Страниц: 2. Исходники: `pages/payvariant/`.

## Коротко

- С этого раздела начинается любая оплата: метод отдаёт список способов оплаты, у каждого есть `alias` (какой платёжный модуль) и `merchant` (идентификатор мерчанта).
- Значение `merchant` дальше передаётся параметром `MERCHANT` во все методы банковских разделов (`Alfabank_*`, `Tbank_*`, `Yookassa_*` и т. д.) — на их страницах прямо написано «merchant из PayVariant_List».
- Общий порядок оплаты готовой заявки (⚠ вывод, собран из ссылок на страницах банков; единой страницы-сценария в этих разделах нет): `PayVariant_List` → `<Банк>_PayData` (сумма, валюта, границы суммы) → `<Банк>_NewPayment` / метод QR (ссылка или QR, номер инвойса `receipt`) → метод статуса банка по `RECEIPT`.
- Есть два варианта: для уже существующей заявки (`PayVariant_List`, параметр `CLAIM`) и для оплаты во время бронирования (`PayVariant_ListForBron`, параметр `Cat_Claim`). Во втором случае дальше идут методы `*_PayDataForBron` и `*_NewPaymentForBron` (описаны только у `tbank` и `hdfcbank`).
- Поля ответа на страницах не описаны словами — есть только примеры JSON.

## Методы

| Метод (`action`) | Что делает | Файл |
|---|---|---|
| `PayVariant_List` | Список доступных вариантов оплаты по заявке | `pages/payvariant/list.txt` |
| `PayVariant_ListForBron` | Список доступных вариантов оплаты во время бронирования | `pages/payvariant/listforbron.txt` |

## Подробно

### `PayVariant_List` — список доступных вариантов оплаты по заявке

- **Файл:** `pages/payvariant/list.txt`
- **Запрос:** `CLAIM` (обязательный) — номер заявки.
- **Ответ:** массив `PayVariant_List`, у каждого элемента: `inc`, `name`, `url`, `urlText`, `note`, `alias`, `sort`, `merchant`. Описания полей на странице нет. По примеру: `name` — название способа, `note` — текст-пояснение (бывает с HTML-тегами), `alias` — код модуля, `merchant` — число или пустая строка (⚠ вывод по примеру). Значения `alias` в примере: `yookassa`, `pay_certificate`, `raifpay`, `ameria`, `psbank`, `fortebank`, `deposit`, `sberbank`, `alfabank`.
- **Ошибки и ограничения:** на странице не сказано.
- **Примеры на странице:** URL запроса (GET), JSON-ответ с 9 вариантами.
- **Связано:** на странице ссылок нет. На `merchant` из этого метода ссылаются все `*_PayData` и `*_NewPayment` банковских разделов.

### `PayVariant_ListForBron` — список вариантов оплаты во время бронирования

- **Файл:** `pages/payvariant/listforbron.txt`
- **Запрос:** `Cat_Claim` (обязательный) — идентификатор предложения (поле `id` из ответа метода `Tickets_Prices`).
- **Ответ:** массив `PayVariant_ListForBron`, у каждого элемента: `inc`, `name`, `url`, `urlText`, `note`, `alias`, `provider`, `sort`, `merchant`, `NeedPayerData`, `can_hold`, `use_before_booking`, `stamp`, `url_with_claim`. Описания полей на странице нет. В примере `alias`: `tbank`, `payriff`.
- **Ошибки и ограничения:** на странице не сказано.
- **Примеры на странице:** URL запроса (GET) с длинным шестнадцатеричным `Cat_Claim`, JSON-ответ с 2 вариантами.
- **Связано:** `Tickets_Prices` (источник `Cat_Claim`).

## Страницы без метода

Нет.

## Неясности и противоречия

- Ни одно поле ответа не объяснено (`inc`, `url`, `urlText`, `sort`, `provider`, `NeedPayerData`, `can_hold`, `use_before_booking`, `stamp`, `url_with_claim`) — `pages/payvariant/list.txt`, `pages/payvariant/listforbron.txt`.
- Набор полей у двух методов разный: в `PayVariant_ListForBron` шесть дополнительных полей, которых нет в примере `PayVariant_List`. Не сказано, есть ли они в `PayVariant_List` на самом деле.
- JSON в `pages/payvariant/listforbron.txt` не закрыт (нет `]`), в `pages/payvariant/list.txt` лишняя запятая после `]`.
- В примерах встречаются `alias` без страниц в назначенных папках: `psbank`, `sberbank`, `payriff`. Для `sberbank` есть только раздел `sberbusiness` — тот же это модуль или другой, не сказано.
- Страницы банков для бронирования (`*_ForBron`) ссылаются на `PayVariant_List`, а не на `PayVariant_ListForBron`, как на источник `merchant`.

## Прочитанные файлы

- `pages/payvariant/list.txt` — 112 строк
- `pages/payvariant/listforbron.txt` — 53 строки
