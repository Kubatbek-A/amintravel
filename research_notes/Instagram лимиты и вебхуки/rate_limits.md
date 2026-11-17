# Лимиты Instagram API with Unified Login (системный токен, graph.facebook.com), состояние на ноябрь 2026

Как собрано (важно для веса цитат): все страницы открыты 2026-11-09 только через WebFetch. Этот инструмент пропускает страницу через небольшую модель и режет цитаты примерно до 125 знаков, поэтому длинные фразы приведены кусками через «…». Цитаты дословны настолько, насколько их вернул инструмент; перед юридически значимым использованием сверить в браузере. Прямое скачивание страниц не удалось (HTTP 400, затем запрет среды), обходить не стал. Часть страниц отдавалась на русском: такие цитаты помечены «(рус. версия страницы)». Ни одна открытая страница Meta не показывает дату обновления. Страницы, ответившие 404 и поэтому не использованные: `/docs/graph-api/webhooks/overview/`, `/docs/instagram-platform/reference/error-codes/`, `/docs/messenger-platform/instagram/rate-limiting/`, `/documentation/graph-api/overview/rate-limiting`.

## Что такое call_count, total_cputime, total_time; порог, окно, формула 200 × users

### Takeaway
Самое вероятное объяснение нашего случая: приложение упёрлось не в число вызовов (`call_count` 28), а в `total_time` 118 при документированном пороге 100 [inference]. Абсолютный бюджет времени, окно для `total_time` и то, кого считать пользователем при системном токене, Meta не публикует.

### Cited Findings
- [Meta official] `call_count`: "A whole number expressing the percentage of calls made by your app over a rolling one hour period." — [Rate Limits](https://developers.facebook.com/docs/graph-api/overview/rate-limiting/?locale=en_US)
- [Meta official] `total_cputime`: "A whole number expressing the percentage of CPU time allotted for query processing." — [Rate Limits](https://developers.facebook.com/docs/graph-api/overview/rate-limiting/?locale=en_US)
- [Meta official] `total_time`: "A whole number expressing the percentage of total time allotted for query processing." — [Rate Limits](https://developers.facebook.com/docs/graph-api/overview/rate-limiting/?locale=en_US)
- [Meta official] Порог: "When `total_cputime` reaches 100, calls may be throttled." и "When `total_time` reaches 100, calls may be throttled." — [Rate Limits](https://developers.facebook.com/docs/graph-api/overview/rate-limiting/?locale=en_US)
- [Meta official] Формула: "Calls within one hour = 200 * Number of Users" — [Rate Limits](https://developers.facebook.com/docs/graph-api/overview/rate-limiting/)
- [Meta official] Кто считается: "The Number of Users is based on the number of unique daily active users an app has." и для приложений с неровным трафиком "the weekly and monthly active Users are used to calculate the number of Users for your app." — [Rate Limits](https://developers.facebook.com/docs/graph-api/overview/rate-limiting/?locale=en_US)
- [Meta official] Токены: запросы с app token учитываются в счётчике приложения, с user token в счётчике пользователя: "Запросы API Graph, для которых используется маркер доступа приложения, учитываются в числе обращений приложения." (рус. версия страницы) — [Rate Limits](https://developers.facebook.com/docs/graph-api/overview/rate-limiting/)
- [Meta official] Заголовок есть не всегда: "Endpoints that receive enough requests from your app will include a `X-App-Usage` or `X-Ad-Account-Usage`" (конец фразы инструмент не вернул) — [Rate Limits](https://developers.facebook.com/docs/graph-api/overview/rate-limiting/?locale=en_US)
- [third-party, дата не указана] Для `call_count` у Meta нет такой же фразы про 100, сотню как порог читают по аналогии; при этом время может дойти до потолка, пока `call_count` однозначный; отсутствие заголовка не значит нулевого расхода — [adaptlypost](https://adaptlypost.com/blog/x-app-usage-header-facebook-graph-api)

### Inferences
- [inference] Наш заголовок `{"call_count":28,"total_cputime":0,"total_time":118}` объясняется так: `total_time` выше 100, поэтому сработало ограничение приложения (код 4), хотя вызовов израсходовано 28%. Это совпадает с фразой Meta про `total_time`, но Meta не подтверждает причину конкретного блока.
- [inference] Смотреть только на `call_count` нельзя: нужно считать максимум из трёх полей.
- [inference] Блок «чуть больше часа» согласуется со скользящим часом плюс продление за счёт повторных вызовов (см. раздел про ошибки). Окно Meta называет только для `call_count`.
- [inference] Оценка своего бюджета: число своих вызовов за час / 0,28 / 200 даст N, которое Meta применила к приложению, если формула действует для этого счётчика. При N = 1 это 200 вызовов в час, то есть 28% это 56 вызовов. Проверяется по собственному журналу.

### Gaps
- Не опубликовано: абсолютный бюджет `total_time` и `total_cputime` (в секундах), окно этих двух полей.
- Не опубликовано: кто считается «user» для токена системного пользователя и для Instagram (системный пользователь, подключённый аккаунт, собеседники). Ни на одной открытой странице этого нет.
- Не опубликовано: применяется ли формула 200 × users к токену системного пользователя вообще. Формула описана для app token; для user token Meta даёт отдельный счётчик без числа.

## Какие endpoints идут в Platform, какие в BUC; формулы для `instagram`; почему два вызова считаются по-разному

### Takeaway
Официально: все endpoints Instagram идут в BUC, кроме Business Discovery и Hashtag Search; messaging исключён из формулы 4800 × impressions и имеет свои лимиты на аккаунт. То, что `GET /<conversation-id>` у нас попал в app-level счётчик, а список `/conversations` в BUC, Meta нигде не объясняет [inference].

### Cited Findings
- [Meta official] "All endpoints are subject to Instagram Business Use Case rate limiting" … "except for Business Discovery and Hashtag Search endpoints, which are subject to Platform Rate limiting." — [Instagram Platform Overview](https://developers.facebook.com/docs/instagram-platform/overview)
- [Meta official] "Calls to the Instagram Platform endpoints, excluding messaging, are counted against the calling app's call count." — [Rate Limits](https://developers.facebook.com/docs/graph-api/overview/rate-limiting/); та же фраза на [Instagram Platform Overview](https://developers.facebook.com/documentation/instagram-platform/overview)
- [Meta official] Формула BUC `instagram`: "An app's call count is unique for each app and app user pair, and is the number of calls the app has made" … "in a rolling 24 hour window. It is calculated as follows:" … "Calls within 24 hours = 4800 * Number of Impressions" — [Rate Limits](https://developers.facebook.com/docs/graph-api/overview/rate-limiting/)
- [Meta official] "The Number of Impressions is the number of times any content from the app user's Instagram professional" … "account has entered a person's screen within the last 24 hours." — [Rate Limits](https://developers.facebook.com/docs/graph-api/overview/rate-limiting/)
- [Meta official] Messaging: "Calls to the Instagram messaging endpoints are counted against the number of calls your app can make per" … "Instagram professional account and the API used." — [Rate Limits](https://developers.facebook.com/docs/graph-api/overview/rate-limiting/)
- [Meta official] Приоритет: "If both Platform and Business Use Case rate limits can be applied to a request, BUC rate limits will be applied." — [Rate Limits](https://developers.facebook.com/docs/graph-api/overview/rate-limiting/?locale=en_US)
- [Meta official] Системный токен назван только для Pages API и Marketing API: "Pages API requests made with a system or page access token, are subject to Business Use Case (BUC) Rate Limits." — [Rate Limits](https://developers.facebook.com/docs/graph-api/overview/rate-limiting/?locale=en_US). Про Instagram и системный токен отдельной фразы нет.
- [Meta official] Поля `X-Business-Use-Case-Usage`: `type` среди значений включает `instagram`; `estimated_time_to_regain_access`: "Time, in minutes, until calls will not longer be throttled." (опечатка в оригинале) — [Rate Limits](https://developers.facebook.com/docs/graph-api/overview/rate-limiting/?locale=en_US)

### Inferences
- [inference] Два вызова одним токеном учтены по-разному, потому что учёт идёт по маршруту и объекту, а не по токену: `/<ig-id>/conversations` привязан к объекту аккаунта и получает BUC `type: instagram`, а `/<conversation-id>` это отдельный узел, для которого BUC-объекта, видимо, нет, и вызов падает в счётчик приложения. Это гипотеза: прямого подтверждения нет, она лишь объясняет наблюдаемые заголовки.
- [inference] Отсюда практическое следствие: чтение отдельных бесед с вложенным `messages` расходует общий бюджет приложения, поэтому его блок задевает и другие вызовы приложения, включая отправку (наш `POST /messages` тоже получил код 4).
- [inference] В нашем ответе `/conversations` указан `type: instagram`, а Meta пишет, что messaging исключён из формулы 4800 × impressions. Какой знаменатель стоит за этими процентами (4800 × impressions или 2 вызова в секунду), из документации не следует.

### Gaps
- Не опубликовано: разбивка по конкретным узлам (`/<conversation-id>`, `/<message-id>`, `/<ig-id>/messages`), какой из них в каком счётчике.
- Не опубликовано: почему messaging-endpoints могут отдавать заголовок app-level или BUC. Тредов сообщества с ответом Meta на такой случай не нашёл.

## Точные лимиты Conversations API, чтения сообщений, Send API; страницы; действие для Unified Login

### Takeaway
Conversations API: 2 вызова в секунду на аккаунт. Send API для текста: документы Meta расходятся (100 в Instagram Platform и Graph API Rate Limits, 300 в Messenger Platform); безопасное значение 100. Для Unified Login отдельных чисел нет, лимиты стоят на той же обзорной странице, где описан Unified Login.

### Cited Findings
- [Meta official] Conversations: "Your app can make 2 calls per second per Instagram professional account." — [Rate Limits](https://developers.facebook.com/docs/graph-api/overview/rate-limiting/); [Instagram Platform Overview](https://developers.facebook.com/documentation/instagram-platform/overview); [Messenger Platform rate limits](https://developers.facebook.com/docs/messenger-platform/overview/rate-limiting)
- [Meta official] Send API, версия 100: "Your app can make 100 calls per second per Instagram professional account for messages that contain text," … "links, reactions, and stickers" — [Rate Limits](https://developers.facebook.com/docs/graph-api/overview/rate-limiting/); то же на [Instagram Platform Overview](https://developers.facebook.com/documentation/instagram-platform/overview)
- [Meta official] Send API, версия 300 (раздел Messenger API for Instagram): "Your app can make 300 calls per second per Instagram Professional account for messages that contain text, links, reactions, and stickers." — [Messenger Platform rate limits](https://developers.facebook.com/docs/messenger-platform/overview/rate-limiting). Противоречит цифре 100 выше.
- [third-party, 2026-09-18, обновлено 2026-09-28] Разница объясняется путём: 100 для Instagram API, 300 для Messenger API for Instagram — [setscale](https://setscale.io/blog/instagram-messaging-api-rate-limits-per-client-account). [third-party, 2026-10-18] Указывает только 300 — [coldabry](https://coldabry.com/blog/instagram-messaging-api/).
- [Meta official] Аудио и видео: "Your app can make 10 calls per second per Instagram professional account for messages that contain audio or video content" — [Rate Limits](https://developers.facebook.com/docs/graph-api/overview/rate-limiting/)
- [Meta official] Private Replies: "Your app can make 100 calls per second per Instagram professional account for private replies to Instagram Live comments" и "Your app can make 750 calls per hour per Instagram professional account for private replies to comments" … "on Instagram posts and reels" — [Rate Limits](https://developers.facebook.com/docs/graph-api/overview/rate-limiting/)
- [Meta official] Один тред: "Your app may be rate limited if too many messages are sent to a single thread." Число не указано; в выдаче фраза стоит в Send API для Messenger, из выдачи не ясно, относится ли она к разделу Instagram — [Messenger Platform rate limits](https://developers.facebook.com/documentation/business-messaging/messenger-platform/overview/rate-limiting)
- [Meta official] Высокий объём на аккаунт Instagram: "If an Instagram Professional account sends and receives more than 72,000 messages," … "new messages are not displayed in the Instagram Inbox and the account cannot send new messages until the volume decreases." — [Messenger Platform rate limits](https://developers.facebook.com/docs/messenger-platform/overview/rate-limiting). Период для 72 000 в полученном тексте не назван.
- [Meta official] Высокий объём для Page: "If a Page hits the high-volume limit, API calls to get all conversations fail." и "You can still call a single conversation to get new messages for that conversation." — [Messenger Platform rate limits](https://developers.facebook.com/documentation/business-messaging/messenger-platform/overview/rate-limiting). Сказано про Page, не про Instagram.
- [Meta official] Чтение сообщений беседы: "Queries to the /<CONVERSATION_ID> endpoint will return all message IDs in a conversation." и "However, you can only get details about the 20 most recent messages in the conversation." — [Conversations API](https://developers.facebook.com/docs/instagram-platform/instagram-api-with-instagram-login/conversations-api). Сама эта страница лимитов вызовов не содержит.
- [Meta official] Unified Login: страница описывает "Instagram API with Unified Login" как рекомендованный для новых интеграций и (по таблице сравнения) с хостом `graph.facebook.com` — [Instagram Platform Overview, /documentation/](https://developers.facebook.com/documentation/instagram-platform/overview). На версии [/docs/](https://developers.facebook.com/docs/instagram-platform/overview) в полученной выдаче в таблице были только Facebook Login и Instagram Login.
- [Meta official] Messaging для Instagram через Facebook-путь: "Messenger API support for Instagram will require `instagram_manage_messages` in the Page access token" — [Instagram Messaging, Get Started](https://developers.facebook.com/documentation/business-messaging/instagram-messaging/get-started). Системные пользователи на этой странице не упомянуты.

### Inferences
- [inference] Лимиты сообщений действуют и для Unified Login: они приведены на той же обзорной странице без оговорок по типу входа. Прямой фразы «применяется к Unified Login» нет.
- [inference] Для проектирования брать 2 вызова в секунду на все чтения бесед суммарно и 100 в секунду на отправку. Для одного аккаунта турагентства отправка практически недостижима; реальная опасность это чтение и app-level время.
- [inference] Посекундные лимиты не объясняют наш блок: он пришёл с кодом 4 и `total_time` 118, а не с признаками лимита 2 в секунду.

### Gaps
- Не опубликовано: какой код ошибки возвращается при превышении 2 или 100 вызовов в секунду.
- Не опубликовано: числовой порог на один тред для Instagram.
- Не опубликовано: период для порога 72 000.
- Неясно, какая цифра Send API (100 или 300) верна для пути Unified Login; страницы Meta противоречат друг другу.

## Меняются ли лимиты от Advanced Access, App Review, Business Verification; растут ли с пользователями или размером аккаунта

### Takeaway
Meta не заявляет, что Advanced Access или верификация меняют лимиты Instagram: уровни доступа в таблице лимитов указаны только для рекламных типов. Рост опубликован только по формулам: число пользователей для Platform и показы для BUC без messaging.

### Cited Findings
- [Meta official] На странице лимитов разделы Standard и Advanced есть только для Ads Insights и Ads Management; для Instagram таких разделов нет (проверено запросом по странице, цитаты отсутствия быть не может) — [Rate Limits](https://developers.facebook.com/docs/graph-api/overview/rate-limiting/?locale=en_US)
- [Meta official] Страница уровней доступа описывает их как механизм разрешений и лимиты не упоминает: "Существует два уровня доступа: стандартный и расширенный." и "Однако чтобы получить расширенный доступ, необходимо пройти процедуру подтверждения компании." (рус. версия страницы) — [Access Levels](https://developers.facebook.com/docs/graph-api/overview/access-levels/)
- [Meta official] Changelog Instagram: записей 2025–2026 про лимиты Send API, Conversations API или messaging не найдено; единственная запись про лимиты касается Creator Marketplace: "Account-level rate limits for the Discovery API have increased from 240 to 1,000 queries per user per hour" (2026-03-30) — [Changelog](https://developers.facebook.com/docs/instagram-platform/changelog/)
- [Meta official] Рост Platform: "Calls within one hour = 200 * Number of Users"; рост BUC без messaging: "Calls within 24 hours = 4800 * Number of Impressions" — [Rate Limits](https://developers.facebook.com/docs/graph-api/overview/rate-limiting/)
- [third-party, 2026-05-11] Development Mode сильно снижает app-level лимит, Live Mode требует App Review; ссылок на Meta нет — [InstantDM](https://instantdm.com/blog/instagram-api-rate-limits-explained-2026-developer-guide). Это про режим приложения, а не про Standard или Advanced Access; подтверждения у Meta не нашёл.
- [third-party, 2026-09] Advanced Access нужен для обслуживания чужих аккаунтов (то есть про доступ, не про лимиты) — [setscale](https://setscale.io/blog/instagram-messaging-api-rate-limits-per-client-account)

### Inferences
- [inference] Перевод на Advanced Access не стоит считать способом поднять лимит: документального основания нет. Если Number of Users вырастет за счёт реальных активных пользователей, может вырасти app-level бюджет, но для бота одной компании это маловероятно.
- [inference] Лимиты messaging опубликованы как постоянные на аккаунт и API, без зависимости от размера аккаунта.

### Gaps
- Не опубликовано: влияет ли Business Verification на какие-либо лимиты Instagram.
- Не опубликовано: отличается ли app-level бюджет при Standard Access. Такой зависимости нет на открытых страницах, но и опровержения нет.

## Коды ошибок, длительность блоков, рекомендации Meta

### Takeaway
Код 4 это лимит приложения, но у Instagram тот же код с подкодом 2207051 означает ограничение активности, а не лимит. Поэтому `error_subcode` надо обязательно журналировать. Длительность блока кода 4 Meta не публикует; единственное официальное указание на длительность это `estimated_time_to_regain_access` в BUC.

### Cited Findings
- [Meta official] Код 4: "Означает, что приложение, маркер доступа которого используется в запросе, достигло ограничения числа обращений." (рус. версия страницы) — [Rate Limits](https://developers.facebook.com/docs/graph-api/overview/rate-limiting/)
- [Meta official] Код 17: "Означает, что пользователь, маркер доступа которого используется в запросе, достиг ограничения числа обращений." (рус. версия страницы) — [Rate Limits](https://developers.facebook.com/docs/graph-api/overview/rate-limiting/)
- [Meta official] Код 32: "Означает, что приложение или пользователь, маркер доступа которого используется в запросе Pages API," … "достигли ограничения числа обращений." (рус. версия страницы) — [Rate Limits](https://developers.facebook.com/docs/graph-api/overview/rate-limiting/)
- [Meta official] Код 613: "Означает, что достигнуто пользовательское ограничение числа обращений." (рус. версия страницы) — [Rate Limits](https://developers.facebook.com/docs/graph-api/overview/rate-limiting/). Подкод 1996 это резкое изменение объёма запросов (пересказ той же страницы инструментом, не цитата).
- [Meta official] Код 80002 указан как BUC-ошибка для типа Instagram — [Rate Limits](https://developers.facebook.com/docs/graph-api/overview/rate-limiting/)
- [Meta official] Messenger: код 4 "Rate Limit error: Application request limit reached." Решение: "Pause requests until current requests drop below the limit." — [Common Error Codes](https://developers.facebook.com/docs/messenger-platform/error-codes/). Коды 17, 32, 80002, 80006 и подкод 2207051 в этой таблице отсутствуют.
- [Meta official] Messenger: код 613, подкод 2534040 "Calls to this api have exceeded the rate limit." Решение: "Pause API calls and try again later." — [Common Error Codes](https://developers.facebook.com/docs/messenger-platform/error-codes/)
- [Meta official] Instagram: HTTP 400, код 4, подкод 2207051: "We restrict certain activity to protect our community. Tell us if you think we made a mistake." — [Error Codes](https://developers.facebook.com/docs/instagram-platform/instagram-graph-api/reference/error-codes). Кодов 17, 32, 613, 80002 в этой таблице нет.
- [Meta official] Общая таблица Graph API, код 4: "Временная ошибка из-за регулирования. Подождите немного и повторите попытку или проверьте количество своих запросов API." (рус. версия страницы) — [Error Handling](https://developers.facebook.com/docs/graph-api/guides/error-handling/)
- [Meta official] Главное правило: "When the limit has been reached, stop making API calls." и "which will increase the time before calls will be successful again." (о вызовах, продолжающих учитываться) — [Rate Limits](https://developers.facebook.com/docs/graph-api/overview/rate-limiting/?locale=en_US)
- [Meta official] Также Meta советует распределять запросы равномерно, ограничивать объём ответа фильтрами и смотреть заголовки (пересказ инструментом) — [Rate Limits](https://developers.facebook.com/docs/graph-api/overview/rate-limiting/)
- [third-party, 19 июня, год не указан] Пример: `"Application request limit reached"`, код 4, подкод 2207051, `"is_transient": false` при `x-app-usage` 0%; автор считает, что это не лимит и ожидание не поможет (вывод автора, на публикации медиа) — [DEV Community](https://dev.to/justjinoit/instagram-graph-api-lies-to-you-3-things-that-broke-my-automation-12n2)
- [third-party, 2026-05-11] Советует глобальную паузу минимум 5–10 минут при коде 4 и окно 60 минут (без ссылок на Meta) — [InstantDM](https://instantdm.com/blog/instagram-api-rate-limits-explained-2026-developer-guide)
- [third-party, старый тред, «примерно шесть лет назад»] Массовые коды 4 при 100% остатка в панели, один пользователь не мог собирать данные около 14 часов; ответа Meta нет — [Meta community](https://developers.facebook.com/community/threads/397753551473948/). Слабый ориентир.

### Inferences
- [inference] Наша отправка с кодом 4 без данных о подкоде неоднозначна: либо общий блок приложения, либо 2207051 (ограничение активности). Для чтения беседы лимит подтверждается `total_time` 118. Текст ошибки не различает эти случаи (см. пример DEV), нужно смотреть подкод и `is_transient`.
- [inference] HTTP 403 у нас против 400 в таблице Instagram: код состояния в документации для нашего случая не описан, ориентироваться надо на `error.code` и `error_subcode`.
- [inference] Что делать (наши рекомендации): (1) при коде 4 или 613 останавливать все вызовы приложения на этот аккаунт, включая отправку, и не повторять их до конца окна: повторы продлевают блок; (2) писать в журнал `x-app-usage`, `x-business-use-case-usage`, `error.code`, `error_subcode`, `is_transient` по каждому вызову; (3) притормаживать по максимуму из трёх полей, порог выбрать ниже 100 (InstantDM предлагает паузу при 85, это не норма Meta); (4) держать единую очередь с потолком ниже 2 вызовов в секунду на чтение бесед; (5) не запрашивать `messages` у беседы, если `updated_time` не изменился; (6) брать минимальный набор полей.

### Gaps
- Не опубликовано: длительность блока по коду 4. Для BUC есть только поле в минутах; в нашем ответе оно было 0, а в ответе app-level такого поля нет.
- Не опубликовано: в каком HTTP-статусе приходит код 4 при лимите.
- Не найдено официального пояснения подкодов для кода 4 вне таблицы с 2207051.

## Есть ли официальное заявление о polling Conversations API против webhooks

### Takeaway
Заявления именно про polling Conversations API нет. Есть общая фраза Graph API о том, что Webhooks избавляют от запросов и помогают не превысить лимиты; запрета polling не найдено.

### Cited Findings
- [Meta official] "В этом случае вам не придется через Graph API запрашивать данные об изменениях объектов" … "что поможет вам не превысить ограничение числа обращений" (рус. версия страницы; английский оригинал получить не удалось) — [Webhooks](https://developers.facebook.com/docs/graph-api/webhooks/)
- [Meta official] "Instagram Webhooks send real-time notifications to your server"; про polling и лимиты на странице ничего нет — [Instagram Webhooks](https://developers.facebook.com/docs/instagram-platform/webhooks)
- [Meta official] Страница Conversations API не упоминает ни лимиты, ни polling; Webhooks только в требованиях ("a webhooks server to receive notifications") — [Conversations API](https://developers.facebook.com/docs/instagram-platform/instagram-api-with-instagram-login/conversations-api)
- [Meta official] Get Started: "Complete the webhook setup so it can receive real time notifications" — [Instagram Messaging, Get Started](https://developers.facebook.com/documentation/business-messaging/instagram-messaging/get-started)
- [third-party, 2026-05-11] Polling раз в 60 секунд это около 1440 вызовов в сутки, входящие вебхуки "does not count against your Graph API rate limits" (без ссылки на Meta) — [InstantDM](https://instantdm.com/blog/instagram-api-rate-limits-explained-2026-developer-guide)
- [third-party, 2026-09] Рекомендует Webhooks вместо polling, чтобы снизить объём вызовов — [setscale](https://setscale.io/blog/instagram-messaging-api-rate-limits-per-client-account)

### Inferences
- [inference] Polling разрешён в том смысле, что не запрещён, но у нас он как раз расходует app-level время. Основным каналом должны быть Webhooks, а чтение списка `/conversations` (учтён в BUC) оставить редкой сверкой, с дочитыванием только изменившихся бесед.
- [inference] Для прогноза: каждый цикл вида «список, затем N бесед с `messages`» стоит 1 вызов BUC и N вызовов app-level. Именно N определяет риск повторения блока.

### Gaps
- Не найдено официального заявления, что входящие Webhooks не учитываются в лимитах; есть только утверждение третьей стороны.
- Не найдено официальной рекомендации по частоте опроса Conversations API.
