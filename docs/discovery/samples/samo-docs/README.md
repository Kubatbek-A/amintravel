# Образцы из документации SAMO Online API

Примеры ответов и запросов, скопированные из публичной документации https://dokuwiki.samo.ru (исходник страниц через `&do=export_raw`), прочитано 2026-10-07. Содержимое блоков перенесено без изменений. Единственная замена — значения `oauth_token` в примерах URL заменены на `{TOKEN}`.

Это **не** ответы живых API поставщиков. Описание полей и неясности — в `../../06-samo-api-reference.md`.

## Как читать

- `<Action>.doc.xml` / `.json` — пример «Результат» со страницы метода.
- `<Action>.doc.request.xml` — пример «Пример» (входные параметры) со страницы метода. Документация показывает параметры как XML-блок `<data>`; как именно его передавать, документация не говорит (см. справочник, раздел 1). В URL параметры передаются как `&ИМЯ=значение`.
- `*.release-YYYYMM*` — фрагменты из страниц «Что нового» (`onlinest:new:versija_YYYYMM`).
- `*-fragment*` — фрагмент, а не полный ответ. Так он показан в документации; не дополнялся.
- `*-hidden*` — блок есть в исходнике страницы, но закомментирован (`<html><!-- ... --></html>`) и на сайте не отображается.

Ни одного примера ответа `SearchTour_PRICES` в JSON в документации нет — только XML. JSON-формат цен виден только по `SearchTour_PRICES_COMPACT` и фрагментам из release notes.

## Общие примеры (страница `onlinest:api`)

| Файл | Что это | Запрос из документации |
|---|---|---|
| `SearchTour_TOWNFROMS.api-page.json` | пример «Формат ответа» JSON | `http://touroperator.ru/samo/export/default.php?samo_action=api&version=1.0&oauth_token={TOKEN}&type=xml&action=SearchTour_TOWNFROMS` (в документации `type=xml`, хотя показан и JSON-ответ) |
| `SearchTour_TOWNFROMS.api-page.xml` | то же в XML | то же |
| `Person_Create.error-1000204.json` | пример ответа с ошибкой, JSON | запрос не показан |
| `Person_Create.error-1000204.xml` | то же в XML | запрос не показан |

Страница `onlinest:api:processing` показывает только схемы (не JSON): `{название-метода: [{ключ: значение}, ...]}`, `{error: 'текст сообщения об ошибке'}`, `callback-function(...)`, `error-function('...')`. В файлы не сохранены — это шаблоны, а не примеры.

Страница `onlinest:api:errors` примеров ответов не содержит, только тексты ошибок авторизации.

## Справочники поиска тура

Все примеры — только XML. Запрос — `{BASE_URL}/export/default.php?samo_action=api&version=1.0&oauth_token={TOKEN}&type=xml&action=<Action>` плюс параметры из файла `*.doc.request.xml`.

| Файл ответа | Файл запроса | Страница |
|---|---|---|
| `SearchTour_TOWNFROMS.doc.xml` | `SearchTour_TOWNFROMS.doc.request.xml` (пустой `<data/>`) | `onlinest:api:searchtour:townfroms` |
| `SearchTour_STATES.doc.xml` | `SearchTour_STATES.doc.request.xml` | `onlinest:api:searchtour:states` |
| `SearchTour_ALL.doc.xml` | `SearchTour_ALL.doc.request.xml` | `onlinest:api:searchtour:all` |
| `SearchTour_CHECKIN.doc.xml` — **усечён в документации** (`...` внутри `<items>`), XML невалиден | `SearchTour_CHECKIN.doc.request.xml` | `onlinest:api:searchtour:checkin` |
| `SearchTour_NIGHTS.doc.xml` | `SearchTour_NIGHTS.doc.request.xml` | `onlinest:api:searchtour:nights` |
| `SearchTour_TOWNS.doc.xml` | `SearchTour_TOWNS.doc.request.xml` | `onlinest:api:searchtour:towns` |
| `SearchTour_MEALS.doc.xml` | `SearchTour_MEALS.doc.request.xml` | `onlinest:api:searchtour:meals` |
| `SearchTour_HOTELS.doc.xml` — **невалидный XML**: `<registry_date>20260403</registry_url>`; строка `<typeList>` без отступа | `SearchTour_HOTELS.doc.request.xml` | `onlinest:api:searchtour:hotels` |
| `SearchTour_STARS.doc.xml` | `SearchTour_STARS.doc.request.xml` | `onlinest:api:searchtour:stars` |
| `SearchTour_CURRENCIES.doc.xml` | `SearchTour_CURRENCIES.doc.request.xml` | `onlinest:api:searchtour:currencies` |
| `SearchTour_ADULT.doc.xml` | `SearchTour_ADULT.doc.request.xml` | `onlinest:api:searchtour:adult` |
| `SearchTour_CHILD.doc.xml` | `SearchTour_CHILD.doc.request.xml` | `onlinest:api:searchtour:child` |
| `SearchTour_HOTEL_TYPES.doc.xml` | `SearchTour_HOTEL_TYPES.doc.request.xml` | `onlinest:api:searchtour:hotel_types` |
| `SearchTour_TOURS.doc.xml` | `SearchTour_TOURS.doc.request.xml` | `onlinest:api:searchtour:tours` |
| `SearchTour_PROGRAMS.doc.xml` | `SearchTour_PROGRAMS.doc.request.xml` | `onlinest:api:searchtour:programs` |
| `SearchTour_FREIGHTTYPE.doc.xml` | `SearchTour_FREIGHTTYPE.doc.request.xml` | `onlinest:api:searchtour:freighttype` |
| `SearchTour_PRODUCT_TYPES.doc.xml` | `SearchTour_PRODUCT_TYPES.doc.request.xml` | `onlinest:api:searchtour:product_types` |
| `SearchTour_TOWNFROMSBYHOTEL.doc.xml` | `SearchTour_TOWNFROMSBYHOTEL.doc.request.xml` | `onlinest:api:searchtour:townfromsbyhotel` |
| `SearchTour_CHECKIN.release-202602.xml` — **усечён** (`...`) | — | `onlinest:new:versija_202602` |
| `SearchTour_ALL.bool-fragment.release-202511.json` — фрагмент, **невалидный JSON** (висячая запятая) | — | `onlinest:new:versija_202511` |
| `SearchTour_TOURS.error-5000033.release-202509.json` — ошибка «направление недоступно» | см. ниже | `onlinest:new:versija_202509` |

Запрос к `SearchTour_TOURS.error-5000033` в документации (адрес и токен заменены):

```
curl --request POST \
  --url '{BASE_URL}/export/default.php?samo_action=api&version=1.0&type=json&oauth_token={TOKEN}&action=SearchTour_TOURS' \
  --header 'Content-Type: application/json' \
  --data '{"STATEFROM":2,
"STATEINC":10953,
"TOWNFROMINC":2}'
```

## Поиск цен

| Файл | Что это | Страница |
|---|---|---|
| `SearchTour_PRICES.doc.xml` | полный пример ответа, одна цена; XML с комментариями | `onlinest:api:searchtour:prices` |
| `SearchTour_PRICES.doc.request.xml` | пример входных параметров | `onlinest:api:searchtour:prices` |
| `SearchTour_PRICES_COMPACT.doc.json` | пример ответа JSON. **Невалидный JSON**: внутри есть XML-комментарий `<!-- Доступно с версии 2026.09 -->` после `"hotelCount": 1,` | `onlinest:api:searchtour:prices_compact` |
| `SearchTour_PRICES_COMPACT.doc.request.xml` | пример входных параметров (совпадает с PRICES) | `onlinest:api:searchtour:prices_compact` |
| `SearchHotel_SEARCH_PRICE_CHECK.doc.xml` | ответ опроса двухступенчатого поиска | `onlinest:api:searchtour:prices` (раздел «Двухступенчатый поиск»); собственной страницы у метода нет |
| `SearchHotel_SEARCH_PRICE_CHECK.doc.request.txt` | URL запроса как в документации (токен `xxxxxxxxx` заменён на `{TOKEN}`; начало URL в документации само сокращено до `...`) | то же |
| `SearchTour_PRICES.bool-fragment.release-202511.json` | фрагмент: какие поля станут `true/false`. **Невалидный JSON** (висячая запятая) | `onlinest:new:versija_202511` |
| `SearchTour_PRICES.bool-before.release-202509-hidden.json` | фрагмент «Было»: логические поля как строки `"1"` / `""`. Скрыт на странице. Невалидный JSON | `onlinest:new:versija_202509` |
| `SearchTour_PRICES.bool-after.release-202509-hidden.json` | фрагмент «Стало»: `true/false`. Скрыт на странице. Невалидный JSON | `onlinest:new:versija_202509` |
| `SearchTour_PRICES.externalInfo-fragment.release-202502.json` | фрагмент: объект `externalInfo` | `onlinest:new:versija_202502` |
| `SearchTour_PRICES.externalCancel-fragment.release-202504.json` | фрагмент с `...`: поля штрафа внешнего отеля в JSON (значения — строки) | `onlinest:new:versija_202504` |
| `SearchTour_PRICES.groupKeys-fragment.release-201603.xml` | фрагмент: `starGroupKey`, `mealGroupKey` | `onlinest:new:versija_201603` |
| `SearchTour_PRICES.childNoBed-fragment.release-201909.xml` | фрагмент: `childNoBed` | `onlinest:new:versija_201909` |
| `SearchTour_PRICES.hotelCheckIn-fragment.release-202602.xml` | фрагмент: `hotelCheckIn`, `hotelCheckOut` | `onlinest:new:versija_202602` |

## Каталог отелей (Hotels, с версии 2020.04)

| Файл | Запрос | Страница |
|---|---|---|
| `Hotels_STATES.doc.xml` | без параметров; пример запроса не показан | `onlinest:api:hotels:states` |
| `Hotels_ALL.doc.xml` | `STATEINC`; пример запроса не показан | `onlinest:api:hotels:all` |
| `Hotels_TOWNS.doc.xml` | `STATEINC`; пример запроса не показан | `onlinest:api:hotels:towns` |
| `Hotels_STARS.doc.xml` | `STATEINC`; пример запроса не показан | `onlinest:api:hotels:stars` |
| `Hotels_ATTRIBUTES.doc.xml` | `STATEINC`; пример запроса не показан | `onlinest:api:hotels:attributes` |
| `Hotels_RESULT.doc.xml` | `Hotels_RESULT.doc.request.xml` | `onlinest:api:hotels:result` |
| `Hotels_DETAILS.doc.xml` | `HOTELINC`; пример запроса не показан | `onlinest:api:hotels:details` |
| `Hotels_DETAILS.registry-fragment.release-202605.xml` — **усечён** (`...`) | — | `onlinest:new:versija_202605` |
| `Hotels_PHOTOS.doc.xml` | `HOTELS`; пример запроса не показан | `onlinest:api:hotels:photos` |

## Курсы валют

| Файл | Запрос | Страница |
|---|---|---|
| `Currency_CURRENCIES.doc.xml` (без XML-декларации) | без параметров | `onlinest:api:currency:currencies` |
| `Currency_RATES.doc.xml` (без XML-декларации) | `Currency_RATES.doc.request.xml` | `onlinest:api:currency:rates` |
| `Currency_RATES.multi-currency.release-202509.request.xml` | список валют через запятую (с 2025.09) | `onlinest:new:versija_202509` |
| `Currency_TodayRates.doc.xml` | `Currency_TodayRates.doc.request.xml` — **невалидный XML** в документации: `<CURRENCIES>2,3</CURRENCY>` | `onlinest:api:currency:todayrates` |

## Чего в документации нет

- JSON-ответа `SearchTour_PRICES` целиком; JSON-ответов всех справочников поиска и `Hotels_*`.
- Ответов с ошибками 2, 101, 102, 105, 2101 и ошибок авторизации (`blacklisted address` и др.) — есть только тексты и коды.
- Примера ответа с несколькими страницами цен.
