# BonusManager — бонусы агентства: баланс, детализация, оплата заявки бонусами

Страниц: 4. Исходники: `pages/bonusmanager/`.

## Коротко

- Весь раздел доступен с версии 2026.05 (отмечено на каждой странице как важное).
- Четыре метода: общая информация по бонусам агентства (`BonusManager_GetInfo`), сколько бонусов доступно для оплаты конкретной заявки (`BonusManager_GetBonusByClaim`), оплата заявки бонусами (`BonusManager_PayClaim`), возможный бонус за своевременную оплату (`BonusManager_GetFutureBonus`).
- Порядок оплаты бонусами (⚠ вывод, на страницах связи между методами не указаны): `BonusManager_GetBonusByClaim` (узнать `available_amount`) → `BonusManager_PayClaim` (списать `amount`).
- Имена файлов не совпадают с именами методов: `info.txt` → `GetInfo`, `paydata.txt` → `GetBonusByClaim`, `pay.txt` → `PayClaim`, `futurebonus.txt` → `GetFutureBonus`.
- Параметры здесь пишутся строчными буквами (`claim`, `amount`, `currency_id`), в отличие от банковских разделов (`CLAIM`, `AMOUNT`). `BonusManager_PayClaim` вызывается POST с JSON-телом.
- Через `PayVariant_List` и `MERCHANT` раздел не проходит — параметра `MERCHANT` нет.

## Методы

| Метод (`action`) | Что делает | Файл |
|---|---|---|
| `BonusManager_GetInfo` | Вся информация по бонусам агентства, по каждому пользователю | `pages/bonusmanager/info.txt` |
| `BonusManager_GetBonusByClaim` | Сколько бонусов доступно для оплаты заявки | `pages/bonusmanager/paydata.txt` |
| `BonusManager_PayClaim` | Оплачивает заявку бонусами | `pages/bonusmanager/pay.txt` |
| `BonusManager_GetFutureBonus` | Возможный бонус при своевременной оплате заявки | `pages/bonusmanager/futurebonus.txt` |

## Подробно

### `BonusManager_GetInfo` — вся информация по бонусам агентства

- **Файл:** `pages/bonusmanager/info.txt`
- **Запрос:** `currency_id` (необязательный, int) — идентификатор валюты из метода справочника валют (ссылка `onlinest:api:currency:currencies`); нужен для суммарных данных `total_available`.
- **Ответ:** объект `BonusManager_GetInfo` — словарь, ключ — идентификатор пользователя в бонусной программе (`partpass.id`), значение — набор:
  - `expiring` (массив) — бонусы, истекающие в ближайшее время: `total_value` (сумма, которая скоро сгорит), `currency_id`, `currency_alias`, `valid_till` (дата сгорания, ISO 8601).
  - `available` (массив) — доступные балансы, сгруппированы по валюте и бонусной программе: `earned_value` (начислено за всё время), `spent_value` (потрачено), `expired_value` (сгорело), `total_value` (активные = `earned_value` − `spent_value` − `expired_value`), `available_value` (доступно к списанию = `total_value` − `pending_value`), `pending_value` (будут начислены, условия выполнены), `potential_value` (могут быть начислены при выполнении условий, например при своевременной оплате), `currency_id`, `currency_alias`, `bonus_programm_name` (или `null`).
  - `total_available` (объект) — общий баланс в валюте `currency_id`; пусто, если валюта не передана: `earned_value`, `spent_value`, `total_value`, `available_value`, `expired_value`, `pending_value`, `currency_id`, `currency_alias`.
  - `details` (массив) — детализация по заявкам: `claim` (заявка или `null`), `value`, `currency_id` (в примере поле называется `currency`), `currency_alias`, `type` (1 — приход, 2 — расход), `issued_date`, `status` (`null` — расход, `0` — приход, не доступный для списания, `1` — приход, доступный для списания), `note`, `is_valid`, `valid_till`, `is_canceled`, `canceled_date`, `bonus_programm_name`.
  - `fullname` (строка или `null`) — полное имя пользователя; `has_available_value` (bool) — есть ли бонусы для списания.
- **Ошибки и ограничения:** доступно с версии 2026.05.
- **Примеры на странице:** curl (GET), JSON-ответ, таблицы полей.
- **Связано:** справочник валют (`onlinest:api:currency:currencies`).

### `BonusManager_GetBonusByClaim` — бонусы, доступные для оплаты заявки

- **Файл:** `pages/bonusmanager/paydata.txt`
- **Запрос:** `claim` (обязательный, int) — номер заявки.
- **Ответ:** объект `BonusManager_GetBonusByClaim`: `total_amount` (всего бонусов), `available_amount` (доступно к использованию), `currency_id`, `currency_alias` (ISO-код валюты); в таблице — `requires_positive_integer` (bool, можно использовать только целое число бонусов), в примере JSON вместо него `require_whole_number` = `0`.
- **Ошибки и ограничения:** доступно с версии 2026.05.
- **Примеры на странице:** curl (GET), JSON-ответ, таблица полей.
- **Связано:** на странице не сказано.

### `BonusManager_PayClaim` — оплата заявки бонусами

- **Файл:** `pages/bonusmanager/pay.txt`
- **Запрос:** `claim` (обязательный, int) — номер заявки; `amount` (обязательный, int/float) — количество бонусов для списания. В примере передаются JSON-телом POST-запроса (`content-type: application/json`).
- **Ответ:** объект `BonusManager_PayClaim`: `success` (bool) — операция выполнена.
- **Ошибки и ограничения:** доступно с версии 2026.05. Коды ошибок на странице не сказаны.
- **Примеры на странице:** curl (POST с JSON-телом, токен в URL — `{TOKEN}`), JSON-ответ, таблица полей.
- **Связано:** на странице не сказано.

### `BonusManager_GetFutureBonus` — возможный бонус при своевременной оплате

- **Файл:** `pages/bonusmanager/futurebonus.txt`
- **Запрос:** `claim` (обязательный, int) — номер заявки.
- **Ответ:** объект `BonusManager_GetFutureBonus`: `bonus_value` (float, количество бонусов), `bonus_currency` (int, идентификатор валюты), `bonus_currency_alias` (ISO-код валюты).
- **Ошибки и ограничения:** доступно с версии 2026.05.
- **Примеры на странице:** curl (GET), JSON-ответ, таблица полей.
- **Связано:** на странице не сказано.

## Страницы без метода

Нет.

## Неясности и противоречия

- `pages/bonusmanager/paydata.txt`: поле в примере — `require_whole_number` (значение `0`), в таблице — `requires_positive_integer` (bool). Какое имя настоящее, не ясно.
- `pages/bonusmanager/info.txt`: в `details[]` пример содержит `currency`, а таблица — `currency_id`. В `available[]` типы указаны как `int`, а в примере дробные значения (`2315.66`). Заголовок «Доступны баланс бонусов» — опечатка.
- `pages/bonusmanager/info.txt`: в примере `total_available` формула `earned_value − spent_value − expired_value` даёт 245145.11 − 4032.83 − 118421.39 = 122690.89 при указанном `total_value` = `122690.88` — расхождение в копейку (округление, ⚠ вывод). В строке `available` для USD формула сходится точно.
- Не сказано, чьи бонусы видит токен в `BonusManager_GetInfo` (всего агентства или только своего пользователя) и какие нужны права.
- Не сказано, что возвращает `BonusManager_PayClaim` при нехватке бонусов или нецелом числе, и в какой валюте `amount` (⚠ вывод: в валюте из `BonusManager_GetBonusByClaim`).
- В `pages/bonusmanager/pay.txt` в примере curl стоит токен, похожий на настоящий (32 шестнадцатеричных символа), а не заглушка `your_token`, как на остальных страницах. В сводку не перенесён.
- Формат страниц (таблицы, строчные параметры, curl) отличается от банковских разделов; регистр параметров, возможно, важен — на страницах об этом не сказано.

## Прочитанные файлы

- `pages/bonusmanager/futurebonus.txt` — 35 строк
- `pages/bonusmanager/info.txt` — 170 строк
- `pages/bonusmanager/pay.txt` — 37 строк
- `pages/bonusmanager/paydata.txt` — 38 строк
