# Общее (корень `pages/`) — как устроен запрос к SAMO Online API, токен, ошибки и оглавление всех разделов

Страниц: 4. Исходники: `pages/index.txt`, `pages/processing.txt`, `pages/errors.txt`, `pages/_token.txt`.

## Коротко

- Весь API — один адрес `…/export/default.php?samo_action=api&version=1.0`, метод выбирается параметром `action`, запрос GET или POST.
- В каждом запросе обязательны три параметра: `oauth_token`, `type` (`xml` или `json`), `action`.
- Токен не получают через API: его создаёт туроператор в программе САМО-Тур (форма «Токены для доступа к WEB-сервисам»). Исключение — токены физических лиц: они истекают и обновляются методами `Auth_Login` / `Auth_RefreshToken`.
- Ответ — XML или JSON; с параметром `callback` — JSONP. Ошибка приходит в том же формате, с полями `error`, `action`, `message`.
- Ошибки доступа — девять текстов вида `apiKey …` (все ниже).
- Главная страница — оглавление: около 40 групп методов. Блок «Новые методы бронирования» (`Booking_*`, `Claim:UpdateOrder`) на главной закомментирован («убрать пока»), хотя папка `pages/booking/` в локальной копии есть.

## Формат запроса (`pages/index.txt`, строки 5–28)

- Отправить **GET** или **POST** по адресу `http://{HTTP_HOST}{WWWROOT}/export/default.php?samo_action=api&version=1.0`.
  - `{HTTP_HOST}` — имя сервера, на котором установлена система онлайн-бронирования, например `touroperator.ru`.
  - `{WWWROOT}` — директория системы онлайн-бронирования, например `/samo/`.
- Обязательные параметры:
  - `oauth_token` — ключ доступа; создаётся в САМО-Туре (ссылка на `onlinest:token`, локально `pages/_token.txt`).
  - `type` — формат данных ответа: `xml` или `json`.
  - `action` — метод.
- Дополнительные параметры:
  - `callback` — название JavaScript-функции, которая будет обрабатывать результат.
  - `error` — название JavaScript-функции, которая будет обрабатывать исключения.
- Пример запроса на странице (URL):
  `http://touroperator.ru/samo/export/default.php?samo_action=api&version=1.0&oauth_token={TOKEN}&type=xml&action=SearchTour_TOWNFROMS`
- Как передавать входные параметры самого метода (в строке URL, в теле POST, в виде XML) — на главной странице не сказано. На страницах методов пример запроса дан как XML `<data><ИМЯ>значение</ИМЯ></data>`.

## Формат ответа (`pages/index.txt`, строки 30–89)

- Два формата: JSON и XML.
- Успех, JSON: объект с одним ключом — именем метода, внутри массив объектов:
  `{"SearchTour_TOWNFROMS":[{"id":"2","name":"Moscow","nameAlt":"Москва","stateKey":"1895","selected":"1"}, …]}`. Значения в примере — строки.
- Успех, XML: корневой тег — имя метода, внутри `<items>` → `<item>` → поля (`id`, `name`, `nameAlt`, `stateKey`, `selected`). Заголовок `<?xml version="1.0" encoding="utf-8"?>`.
- Ошибка, JSON: `{"Person_Create": {"error": 1000204, "action": "Person_Create", "message": "ADDRESS:The field is required"}}` — ключ с именем метода, внутри `error` (числовой код), `action` (имя метода), `message` (текст).
- Ошибка, XML: корневой тег `<error>`, внутри `<error>` (код), `<action>`, `<message>`.
- После примеров — важная пометка со ссылкой на страницу ошибок (`pages/errors.txt`).

## Правила обработки результата (`pages/processing.txt`)

Страница «Обработка результата» — про параметры `callback` и `error`. Результат — JSON и/или JSONP (при наличии параметра `callback`), кодировка ответа — **utf-8**. Пять случаев:

1. Переданы `callback` и `error`, результат успешный: `callback-function({название-метода: [{ключ: значение}, {другой-ключ: другое-значение}]})`.
2. Переданы `callback` и `error`, вернулась ошибка: `error-function('текст сообщения об ошибке')`.
3. Передан `callback`, НЕ передан `error`, вернулась ошибка: `callback-function({error: 'текст сообщения об ошибке'})`.
4. НЕ передан `callback`, результат успешный: `{название-метода: [{ключ: значение}, {другой-ключ: другое-значение}]}`.
5. НЕ переданы ни `callback`, ни `error`, вернулась ошибка: `{error: 'текст сообщения об ошибке'}`.

Случай «`callback` не передан, `error` передан» на странице не описан.

## Как получить и использовать токен (`pages/_token.txt`)

Страница «Создание токенов (Token)» — инструкция для туроператора, а не метод API.

- Туроператор создаёт токены для партнёров сам, без обращения в службу поддержки.
- Где форма: САМО-Тур → Мастера → Отчёты → Автономные отчёты → Служебные отчёты → Токены для доступа к WEB-сервисам.
- Поля формы:
  - **Партнёр** — список партнёров в САМО-Туре; выбрать того, для кого токен.
  - **Логин** — список интернет-пользователей выбранного партнёра; токен работает от имени и с правами этого логина.
  - **Название** — название партнёра токена, может совпадать с полем «Партнёр».
  - **Описание** — цель использования токена.
  - **EMail** — почта ответственного лица компании.
  - **IP** — список статических IP-адресов, с которых можно использовать токен; `127.0.0.1` подставляется автоматически.
  - **Действие** — один из трёх способов использования: «Отключить капчу» (отключает капчу в модулях онлайн-бронирования); «XML Gate»; «API системы онлайн бронирования». Для этого API нужен третий (см. ошибку `insufficient scope`).
  - **Токен** — генерируется автоматически.
  - **Активен** — включение/отключение токена.
- Кнопка «Пример запроса» генерирует пример запроса, открывает его в браузере для проверки токена и может отправить его на email партнёру.
- После создания токена нужно обновить кэш ключей доступа API для нужного пользователя ИНТЕРНЕТ в Само-Туре (на странице только картинка `apikeys.png`, словами шаги не описаны).
- В тексте ошибок упоминается ещё поле «Сайт» формы токена — в списке полей на странице токена его нет.
- Использование: токен передаётся в каждом запросе параметром `oauth_token` (из `pages/index.txt`).
- На странице 5 картинок (`where_token_form.png`, `token_form.png`, `token_1.png`, `token_2.png`, `apikeys.png`) — в локальной копии только ссылки на них.

## Общие коды ошибок (`pages/errors.txt`) — все девять

Страница «Расшифровка ошибок при использовании API». Заголовок — текст ошибки, под ним объяснение.

| Текст ошибки | Что значит (дословно по странице) |
|---|---|
| `apiKey not provided` | Не передан параметр `oauth_token`. Токен создаётся в САМО-Туре. |
| `apiKey provided, but invalid` | Параметр `oauth_token` передан, но такого токена не существует. Либо партнёр/пользователь не имеют доступа в Интернет. |
| `apiKey provided, but invalid, blacklisted source` | Сайт, на котором происходит запрос с этим токеном, не был указан при создании токена. |
| `apiKey provided, but invalid, blacklisted address` | IP-адрес, с которого выполняется запрос, не был указан при создании токена. |
| `apiKey provided, but invalid, unknown source` | Токен выписан для веб-приложения (сайта), но сайт невозможно идентифицировать. |
| `apiKey provided, but invalid, contact touroperator` | При создании токена не было заполнено поле «Сайт». |
| `apiKey provided, but insufficient scope` | Неверно выставлен параметр «Действие» при создании токена. Для API требуется «API системы онлайн бронирования». |
| `apiKey provided, but invalid, forbidden gateway address` | У партнёра настроены «Разрешённые сайты» (Редактирование партнёра → Права доступа), и они не соответствуют тому, где выполняется запрос. |
| `apiKey expired` | Истёк срок действия токена. Сейчас применимо только для токенов физических лиц. Нужна повторная авторизация методами `Auth_Login` или `Auth_RefreshToken`. |

Числовых кодов у этих ошибок на странице нет. Единственный числовой код в корневых страницах — `1000204` в примере ошибки `Person_Create` на главной.

## Как главная страница группирует разделы (`pages/index.txt`, строки 95–497)

Заголовки и ссылки — в порядке страницы. Уровень 1 — заголовки `=====…=====`, уровень 2 — `====…====`.

### 1. «API» (строки 1–94)

- «Формат запроса», «Формат ответа» — см. выше.

### 2. «Методы:» (строки 95–378)

1. **«Поиск тура (SearchTour)»** — `ADULT`, `ALL`, `CHECKIN`, `CHILD`, `CURRENCIES`, `HOTELS`, `HOTEL_TYPES`, `MEALS`, `NIGHTS`, `PRICES`, `PRICES_COMPACT` (доступен с версии 2026.02), `PRODUCT_TYPES`, `PROGRAM_GROUPS`, `PROGRAMS`, `ROOMS`, `STARS`, `STATES`, `TOURS`, `TOUR_TYPES`, `TOUR_GROUPS`, `TOWNFROMS`, `TOWNFROMSBYHOTEL`, `TOWNS`.
2. **«Поиск проживания (SearchHotel)»** — одна ссылка `searchhotel:statefrom`. Методы аналогичны «Поиску тура», в имени вместо `SearchTour_XXXX` → `SearchHotel_XXXX`. Во всех методах обязателен входной параметр `STATEFROM`, значение берётся методом `searchhotel:statefrom`.
3. **«Поиск экскурсионных туров (SearchExcursion)»** — ссылок нет; аналогично «Поиску тура», имя `SearchExcursion_XXXX`.
4. **«Поиск туров без проживания (SearchWohotel)»** — ссылок нет; имя `SearchWohotel_XXXX`.
5. **«Поиск переездных туров (SearchCrosstour)»** — ссылок нет; имя `SearchCrosstour_XXXX`.
6. **«Остановки продаж (HotelStopsale)»** — `TOWNFROMS`, `STATES`, `TOWNS`, `HOTELS`, `STOP_SALES`.
7. **«Продажа авиабилетов (Tickets)»** — `ALL`, `TRANSPORTTYPES`, `SOURCES`, `TARGETS`, `AIRLINES`, `CLASSES`, `CURRENCYES`, `CHECKINS`, `CHECKOUTS`, `PRICES`, `CALC`, `BRON`, `PRICEDETAIL`, `PRICEINFO`, `PRICEUPDATE`, `priceswithsearchkey` (2024.08+).
8. *(закомментировано в HTML, на сайте не видно; пометка «От Савелова в ТГ — "убрать пока" 10.02.2026»)* **«Новые методы бронирования (2024.11)»**: `Booking:Postman` (коллекция для Postman), `Booking:Errors` (список ошибок), `Booking:FieldTypeReference` (справочник типов полей форм);
   - «Общие методы»: `Booking:Init`, `GetClaimInfo`, `UpdatePeople`, `CalcClaim`, `SaveClaim`, `CheckClaim`, `GetPeopleFields`, `GetBuyerFields`;
   - «Методы справочников»: `GetStates`, `GetPeopleDocuments`;
   - «Методы бронирования авиабилетов»: `Usecases` (правила использования), `GetFreights`, `SetFreight`, `GetFreightServices`;
   - «Методы бронирования услуг (2025.04)»: `ServiceUsecases`, `GetServices`, `SetService`, `UpdateService`, `DeleteService`;
   - «Методы бронирования страховок (2025.04)»: `InsuranceUsecases`, `GetInsurances`, `SetInsurances`, `UpdateInsurances`, `DeleteInsurances`;
   - *(второй закомментированный блок, «убрать пока», без даты)* «Методы бронирования гостиниц (2025.09)»: `HotelUsecases`, `GetHotels`, `SetHotel`;
   - *(третий закомментированный блок, 10.02.2026)* «Методы работы с заявками (2025.11)»: `Claim:UpdateOrder`.
9. **«Лучшие предложения (TheBest)»** — `ALL`, `PACKET`, `TOWNFROMS`, `STATES`, `TOWNS`, `STARS`, `CURRENCIES`, `PRICES`.
10. **«Наличие мест на рейсах(FreightMonitor)»** — `ALL`, `SOURCES`, `TARGETS`, `AIRLINES`, `FREIGHTS`, `freightsbypacket`.
11. **«Курсы валют (Currency)»** — `CURRENCIES`, `RATES`, `TodayRates` (2024.08+).
12. **«Проверка партнёра (Agencies)»** — `TOWNS`, `METROSTATIONS`, `SEARCH`.
13. **«Продажа дополнительных услуг (Services)»** — с версии 2019.06. `TYPES`, `STATEFROM`, `ALL`, `STATES`, `TOWNS`, `TRANSFERSOURCES`, `TRANSFERTARGETS`, `ATTRIBUTES`, `CURRENCIES`, `PRICES`, `CALC`, `BRON`, `DATEBEG`.
14. **«Продажа страховок (Insures)»** — с версии 2019.02. `ALL`, `STATEFROM`, `STATES`, `INSURETYPES`, `CURRENCIES`, `PRICES`, `PRICEDETAIL`, `CALC`, `BRON`.
15. **«Проверка срока действия паспорта (CheckPassport)»** — `townfroms`, `states`, `citizenships`, `bornplaces`, `result`, `all`.
16. **«Избранное (Favorites)»** — с версии 2022.09. `ADD`, `REMOVE`, `RESULT`, `TOGGLE_NOTIFY`.
17. **«Изменения расписания рейсов (Freight_Changes)»** — `ALL`, `TOWNFROMS`, `STATES`, `TOURS`, `RESULT`.
18. **«Где купить (Sale)»** — `TOWNS`, `METROSTATIONS`, `RESULT`.
19. **«Сроки подачи документов для получения визы (Visaschedule)»** — `TOWNFROMS`, `STATES`, `RESULT`.
20. **«Каталог отелей (Hotels)»** — `states`, `all`, `towns`, `stars`, `attributes`, `result`, `details`, `photos`.
21. **«Банковские счета»** — с версии 2024.02. `GetBanks`, `GetBankByBik`, `GetAccounts`, `GetAccountTypes`, `GetAccountCurrencies`, `CreateAccount`, `UpdateAccount`, `DeleteAccount`.
22. **«Права доступа»** — с версии 2024.02. `Permissions:GetPermissions`.
23. **«Сообщения»** — с версии 2024.08: `createmessage`, `getmessagetopics`, `getmessagetypes`, `gettopicmessages`, `setmessagerating`; с версии 2025.11: `setmessageread`; с версии 2026.02: `getattachment`, `downloadattachment`.

### 3. «Оплата заявки» (строки 379–447) — с версии 2024.04

1. **«Способы оплаты»** — `payvariant:list`, `payvariant:listForBron`.
2. **«Депозиты»** — список доступных депозитов `deposit:list`; использование одного из них `deposit:use`.
3. **«Оплата сертификатом»** — `paycertificate:use`.
4. **«Альфабанк»** — состояние заявки `alfabank:paydata`; новый платёж (ссылка, эквайринг) `alfabank:newpayment`; новый платёж (СБП) `alfabank:sbpqr`; статус (СБП) `alfabank:sbpqrstatus`; СБП для юрлиц (B2B), инструкция `alfabank:sbpqrb2b:manual`: регистрация одноразовой платёжной ссылки `alfabank:sbpqrb2b`, статус ссылки `alfabank:sbpqrb2bstatus`.
5. **«Т-Банк»** — состояние заявки `tbank:paydata`; новый платёж (ссылка) `tbank:newpayment`; статус платёжной ссылки `tbank:paymentstatus`; СБП: инициировать платёж `tbank:initpayment`, сформировать QR `tbank:sbpqr`; статус платежа (СБП) `tbank:sbpqrstatus`; при бронировании: `tbank:paydataforbron`, `tbank:newpaymentforbron`.
6. **«Т-Банк Рассрочка»** — `tbankcredit:paydata`, `tbankcredit:newpayment`, `tbankcredit:paymentstatus`.
7. **«HDFCBank»** — `hdfcbank:paydata`, `hdfcbank:newpayment`, `hdfcbank:paymentstatus`; при бронировании: `hdfcbank:paydataforbron`, `hdfcbank:newpaymentforbron`.
8. **«Ameria»** — одна страница `onlinest:api:Ameria`.
9. **«ForteBank»** — `onlinest:api:Fortebank`.
10. **«RaifPay»** — `onlinest:api:RaifPay`.
11. **«Юкасса»** — `onlinest:api:Yookassa`.
12. **«СберБизнес Онлайн»** — `onlinest:api:SberBusiness`.

### 4. «Физические лица» — с версии 2024.06

`Person:Create`, `Person:Update`.

### 5. «Данные партнёра»

- с версии 2024.11: `Partner:GetCurators`, `GetRatings`, `GetDiscounts`;
- с версии 2025.02: `GetActivities`, `GetCategories`, `GetDirectorPositions`, `GetOwnerShips`, `GetTaxations`;
- с версии 2025.04: `SendVerificationCode`, `CheckVerificationCode`;
- с версии 2025.11: `GetTowns`.

### 6. «Авторизация пользователя» — с версии 2025.02

`Auth:Login`, `Auth:RefreshToken`.

### 7. «Печать документов по заявке» — с версии 2025.09

`Claim:DocumentList`, `Claim:DocumentGet`, `Claim:DocumentDownload`.

### 8. «Бонусы менеджера» — с версии 2026.05

`BonusManager:Info`, `FutureBonus`, `PayData`, `Pay`.

## Страницы без метода

Все четыре корневые страницы — без метода; их содержание изложено выше:

- `pages/index.txt` — главная: формат запроса и ответа, оглавление методов.
- `pages/processing.txt` — как выглядит ответ при параметрах `callback` и `error`.
- `pages/errors.txt` — расшифровка девяти ошибок токена.
- `pages/_token.txt` — как туроператор создаёт токен в САМО-Туре.

## Неясности и противоречия

- `pages/index.txt`: не сказано, как передавать параметры самого метода (GET-строка, POST-поля или XML-тело). Примеры на страницах методов даны как XML `<data>…</data>`, а единственный пример URL — без параметров метода.
- `pages/index.txt` и `pages/processing.txt` расходятся в формате ошибки: на главной — объект под именем метода с `error` (число), `action`, `message`; в «Обработке результата» — `{error: 'текст сообщения об ошибке'}` без имени метода и кода.
- `pages/processing.txt` говорит «Результат — JSON и/или JSONP» и не упоминает XML, хотя `type=xml` — допустимый формат. Как `callback` сочетается с `type=xml` — не сказано.
- `pages/processing.txt`: случай «`error` передан без `callback`» не описан.
- `pages/index.txt`: в JSON успешный ответ — массив прямо под именем метода, в XML — через обёртку `items`/`item`. Правило соответствия не описано (⚠ вывод из двух примеров).
- `pages/index.txt`: три закомментированных блока прячут методы `Booking_*` и `Claim:UpdateOrder` («убрать пока», два с датой 10.02.2026). Почему убраны и можно ли ими пользоваться — не сказано. Локально папки `pages/booking/` и `pages/claim/` существуют.
- `pages/index.txt`: для SearchExcursion, SearchWohotel, SearchCrosstour своих страниц нет — только фраза «аналогичны Поиску тура».
- `pages/index.txt`: имя группы пишется по-разному со страницами методов: «Freight_Changes» в заголовке и `FreightChanges` в ссылках; «Visaschedule» в заголовке и `VisaSchedule_…` на страницах; ссылка `TheBest:PACKET`, а метод на странице называется `TheBest_PACKETS`; ссылка `Tickets:CURRENCYES` (с опечаткой, как на странице).
- `pages/index.txt`: у большинства старых групп (SearchTour, HotelStopsale, Tickets, TheBest, FreightMonitor, Agencies, CheckPassport, Freight_Changes, Sale, Visaschedule, Hotels) версия на главной не указана.
- `pages/errors.txt`: числовых кодов нет; общего списка числовых кодов (как `1000204`) в корневых страницах нет.
- `pages/errors.txt` ссылается на поле «Сайт» формы токена, а `pages/_token.txt` такого поля не описывает (есть только «IP»).
- `pages/_token.txt`: срок жизни обычного токена не указан; про истечение сказано только в `errors.txt` и только для токенов физических лиц.
- `pages/_token.txt`: шаг «обновить кэш ключей доступа API» показан только картинкой, которой в локальной копии нет.
- `pages/index.txt`: адрес в описании начинается с `http://`; про `https` ничего не сказано.

## Прочитанные файлы

Число строк — по `wc -l`.

| Файл | Строк |
|---|---|
| `pages/index.txt` | 497 |
| `pages/processing.txt` | 45 |
| `pages/errors.txt` | 30 |
| `pages/_token.txt` | 36 |
