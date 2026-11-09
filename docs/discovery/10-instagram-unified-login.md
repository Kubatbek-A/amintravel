# Instagram API с единым входом (Unified Login): факты для этапа 7

Дата: 2026-11-05. Для кого: авторы планов этапа 7 (`docs/superpowers/plans/2026-11-05-stage-7/README.md`). Страницы Meta читались 2026-11-05 без входа в кабинеты; цитаты — дословные отрывки (Meta отдаёт страницы по частям, поэтому часть цитат короткая). Метки: **[док]** — сказано на странице Meta; **[сторонний]** — не Meta; **[вывод]** — наше заключение из документов; **[неясно]** — документация молчит или противоречит себе, решается на живом аккаунте (раздел 12).

Что известно про приложение владельца (живой экран 2026-11-05): сценарий «Instagram API», приложение принадлежит бизнес-портфолио владельца; в панели есть только «API setup with Unified login» и «Настройка API для входа на Facebook»; выбрана конфигурация «Instagram API (единый вход)» с пометкой «Совместимость со входом в Instagram». Подключён тестовым аккаунтом Instagram личный профессиональный аккаунт владельца `kubatabdrakhmanov` (заменил `cloqa.app`). Маркер ещё не сгенерирован; «Подписка на Webhooks» выключена; «URL переадресации» и Webhooks не заполнены. Решение владельца 2026-11-05: **подтверждения компании (Business Verification) сейчас нет и не будет**, App Review и Human Agent — позже, по его сигналу.

## 0. Минимальный бот «текст пришёл — текст ушёл» (сводка; подробности и цитаты — разделы 1–12)

1. **Проверка адреса и подпись.** GET `?hub.mode=subscribe&hub.challenge=<int>&hub.verify_token=<наш>` → сверить `hub.verify_token`, ответить 200 телом = `hub.challenge`. POST: заголовок `X-Hub-Signature-256: sha256=<hex HMAC-SHA256 сырого тела>`, ключ — App Secret приложения Meta («Настройки → Основное», `META_APP_SECRET`); отдельного секрета Instagram у Unified Login нет — [Webhooks: setup](https://developers.facebook.com/documentation/instagram-platform/webhooks/setup) **[док]**; совпадение на живом событии — **[неясно]**, проверить.
2. **Входящий текст** — `{"object":"instagram","entry":[{"id":"<IG_ID>","time":…,"messaging":[{"sender":{"id":"<IGSID>"},"recipient":{"id":"<IG_ID>"},"timestamp":…,"message":{"mid":"<MID>","text":"…"}}]}]}`. **Эхо** — то же, но `"message":{"mid":…,"text":…,"is_echo":true}`, `sender` — наш аккаунт, `recipient` — клиент; признака «отправлено нашим приложением» нет, только сравнение `mid` с `message_id` ответа отправки — [Instagram Messaging: Webhooks](https://developers.facebook.com/documentation/business-messaging/instagram-messaging/webhooks) **[док]**. Для Unified Login примеров сообщений нет, комментарии там в `entry[].changes[]` — форма **[неясно]**, принимать обе. Ключ дубля — `mid` (эхо — `echo:<mid>`) **[вывод]**; повторы до 36 ч, пачки до 1000 **[док]**.
3. **Подписка аккаунта.** `POST https://graph.facebook.com/v27.0/<IG_ID>/subscribed_apps?subscribed_fields=messages&access_token=<маркер>` → `{"success":true}` — [Webhooks: setup](https://developers.facebook.com/documentation/instagram-platform/webhooks/setup) **[док]**. Переключатель «Подписка на Webhooks» в панели — по смыслу тот же вызов **[вывод]**, достаточно ли его одного — **[неясно]**: после включения проверить `GET …/<IG_ID>/subscribed_apps`, при пустом ответе — сделать POST. Поле `messages` в блоке 3 тоже отметить.
4. **Ответ текстом.** `POST https://graph.facebook.com/v27.0/<IG_ID>/messages`, тело `{"recipient":{"id":"<IGSID>"},"message":{"text":"…"}}`, ответ `{"recipient_id":…,"message_id":…}`. Маркер — параметр `access_token` (так во всех примерах Meta) или заголовок `Authorization: Bearer <маркер>` (общее правило Graph API) **[вывод]**. Путь `<IG_ID>/messages` на `graph.facebook.com` для Unified Login прямо не написан: запросы идут к `graph.facebook.com/v27.0/<INSTAGRAM_ACCOUNT_ID>` ([Authentication](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-unified-login/authentication) **[док]**), отправка у Instagram Login — `…/<IG_ID>/messages` ([Messaging](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-instagram-login/messaging-api) **[док]**) → **[неясно]**, проверить. `IG_ID` — из `GET https://graph.facebook.com/v27.0/me/assigned_instagram_accounts?fields=id,username&access_token=…` **[док]** (`/me` с этим маркером — системный пользователь, не аккаунт). Текст — UTF-8, ≤ 1000 байт (другая страница — «less than 1,000 characters»; резать по байтам) **[док]**. Ошибки ([Error codes](https://developers.facebook.com/documentation/business-messaging/messenger-platform/error-codes) **[док]**): окно закрыто — `code 10, error_subcode 2534022`; маркер — `code 190`; клиент недоступен — `551`; отправитель без роли при ограниченном доступе — `200` «Cannot message users who are not admins, developers or testers of the app»; темп — `613`/`4`.
5. **Маркер.** Business Integration System User Access Token (в панели — SUAT), принадлежит портфолио. «Сгенерировать маркер» — «to test with your own Instagram account while your app is in Development mode»; «It's shown only once»; тип маркера кнопки не назван — **[неясно]**, вероятно тот же. Срок: «Whether the access token expires depends on your configuration»; системные по умолчанию «never expire»; продление — `/<CLIENT_BUSINESS_ID>/system_user_access_tokens` (нужен `business_management`). Ломается, если приложение убрали из портфолио или аккаунт перенесли в другое — [Authentication](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-unified-login/authentication), [Facebook Login for Business](https://developers.facebook.com/documentation/facebook-login/facebook-login-for-business) **[док]**. Хранить в `.env` сервера (`INSTAGRAM_ACCESS_TOKEN`), вводить скрытым вводом, не через чат.
6. **Имя отправителя по IGSID.** `GET https://graph.facebook.com/v27.0/<IGSID>?fields=username,name&access_token=<маркер>`; «User consent is required» (согласие = клиент написал сам) — [User profile](https://developers.facebook.com/documentation/business-messaging/instagram-messaging/features/user-profile) **[док]** (страница варианта с маркером страницы; с маркером BISU — **[неясно]**). Для списка разрешённых по имени: событие неизвестного IGSID держать в памяти, спросить `username`, сверить со списком; не из списка — не хранить ничего (личные переписки `kubatabdrakhmanov`). Запасной путь, если запрос профиля не работает: список по IGSID, который узнаётся кодом привязки.
7. **Неопубликованное приложение.** «Your app must be published, regardless of app review status, to receive webhooks» ([Instagram Messaging: Webhooks](https://developers.facebook.com/documentation/business-messaging/instagram-messaging/webhooks)); «must be published or Live to receive notifications for app users» ([Webhooks: setup](https://developers.facebook.com/documentation/instagram-platform/webhooks/setup)); «Development mode … features will only be active for role users» ([App modes](https://developers.facebook.com/documentation/development/build-and-test/app-modes)); данные людей без роли — «your app must have been approved in App Review» (Messenger); публикация без подтверждения компании — «required … before you can publish» ([Create an app](https://developers.facebook.com/documentation/instagram-platform/create-an-instagram-app)) против «verification is not required to Go Live» ([Basic settings](https://developers.facebook.com/documentation/development/create-an-app/app-dashboard/basic-settings)) **[док, противоречие]**. Доходят ли события в режиме разработки от аккаунта с ролью и без роли — **[неясно]**, проверить первым; запасной путь — второй аккаунт владельца тестировщиком Instagram (публичный, приглашение принято).
8. **Печатает / прочитано.** `POST …/<IG_ID>/messages` с `{"recipient":{"id":"<IGSID>"},"sender_action":"typing_on"}` (`typing_off`, `mark_seen`), только эти два поля — [Sender actions](https://developers.facebook.com/documentation/business-messaging/instagram-messaging/features/sender-actions) **[док]** (там путь `PAGE-ID/messages`; для Unified Login — `IG_ID` **[неясно]**).

Октябрьские документы (`reports/Подключение Instagram Direct.md`, `docs/discovery/07-channels-refresh.md` §5, `stage-3-draft`) написаны для варианта Instagram Login. Отличия — раздел 11.

## 1. Что такое Unified Login и почему он наш

- «The Instagram API with Unified Login lets your business clients connect their Instagram professional account … by logging in with either Instagram or Facebook»; «the recommended setup for new integrations» — [Unified Login](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-unified-login) **[док]**.
- «New Instagram API features are released only for this setup» — [Migration](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-unified-login/migration) **[док]** (цитата по исследованию владельца, `reports/Instagram Direct шаги владельца.md`).
- Страница Facebook не нужна: «Your clients don't need a Facebook Page» **[док]**.
- Построен на Facebook Login for Business: «The Instagram API with Unified Login is built on Facebook Login for Business» — [Get started](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-unified-login/get-started) **[док]**.
- Вкладка есть только у приложения в портфолио: «No API setup with Unified login tab in the App Dashboard» → приложение не принадлежит портфолио — [Eligibility and troubleshooting](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-unified-login/eligibility-and-troubleshooting) **[док]**. У владельца вкладка есть — условие выполнено.
- Аккаунт должен быть профессиональным: ошибка «(#10) Access is denied because the instagram account type is not business or creator.» — там же **[док]**. «Личный» аккаунт владельца — личный по владению, по типу он профессиональный (иначе панель его не добавила бы) **[вывод]**.
- Тестовые пользователи Meta не поддерживаются: «Test users aren't supported» — [Get started](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-unified-login/get-started) **[док]**.

## 2. Хост, версия, маркер

| Что | Факт | Источник |
| --- | --- | --- |
| Хост | `graph.facebook.com` (у Instagram Login — `graph.instagram.com`) | [Unified Login](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-unified-login), [Migration](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-unified-login/migration) **[док]** |
| Версия | Во всех примерах — `v27.0` (`https://graph.facebook.com/v27.0/oauth/access_token`, `…/v27.0/me/assigned_instagram_accounts`). Закрепить `v27.0` константой; срок жизни версии на страницах не назван | [Get started](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-unified-login/get-started) **[док]**; срок **[неясно]** |
| Тип маркера | «Your app receives a Business Integration System User Access Token.» В панели — «System-user access token (SUAT)». Маркер «belongs to your client's business portfolio, not to the person who logged in» | [Authentication](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-unified-login/authentication) **[док]** |
| Маркер из панели («Сгенерировать маркер») | «Open **Generate access tokens** to test with your own Instagram account while your app is in Development mode.» … «Copy the access token. It's shown only once.» Тип маркера кнопки страница не называет | [Get started](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-unified-login/get-started) **[док]**; тип — **[неясно]**, вероятно тот же BISU **[вывод]** |
| Маркер из входа | Вход по ссылке `https://www.facebook.com/dialog/oauth?client_id=…&config_id=…&redirect_uri=…&response_type=code`; «Your app doesn't receive an access token directly from the login flow»: `code` меняется на сервере `GET https://graph.facebook.com/v27.0/oauth/access_token?client_id=<META_APP_ID>&client_secret=<META_APP_SECRET>&code=<CODE>`; «Use your Meta app ID and app secret, not your Instagram app ID and secret» | [Authentication](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-unified-login/authentication) **[док]** |
| Срок жизни | «Whether the access token expires depends on your configuration.» Срок виден в предпросмотре конфигурации. Для системных маркеров Facebook Login for Business: «Defaults to never expire for the common offline server-to-server communication»; 60 дней — только по явному параметру API | [Authentication](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-unified-login/authentication), [Facebook Login for Business](https://developers.facebook.com/documentation/facebook-login/facebook-login-for-business) **[док]**; срок нашей конфигурации — **[неясно]** |
| Продление | «You can manage and refresh access tokens with the Business Integration System User Access Token Management API» — `/<CLIENT_BUSINESS_ID>/system_user_access_tokens`, нужен `business_management` и `appsecret_proof`; `client_business_id` — `GET /v27.0/me?fields=client_business_id` | [Authentication](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-unified-login/authentication), [Facebook Login for Business](https://developers.facebook.com/documentation/facebook-login/facebook-login-for-business) **[док]** |
| Что ломает маркер | «An access token also stops working if your client removes your app from their business portfolio» или «moves the Instagram account to another business portfolio»; тогда «stop retrying» и подключать заново. Смена пароля, сброс секрета приложения — не описаны | [Authentication](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-unified-login/authentication) **[док]**; остальное **[неясно]** |
| Бездействие | 90 дней без входов, вызовов и уведомлений — Meta аннулирует доступ | [Maintaining data access](https://developers.facebook.com/documentation/development/maintaining-data-access) — по исследованию владельца **[док, не перечитано]** |
| ID аккаунта | «To get the Instagram account IDs, call `/me/assigned_instagram_accounts`»; `/me` с этим маркером — системный пользователь, не аккаунт Instagram. Ответ — `data[]` с `id`, `username` (нужен `instagram_basic`) | [Get started](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-unified-login/get-started), [Authentication](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-unified-login/authentication) **[док]** |
| Журналы | Не писать маркеры, секреты и пароли в журналы и обращения в поддержку | [Eligibility and troubleshooting](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-unified-login/eligibility-and-troubleshooting) **[док]** |

**Вывод для одного своего аккаунта [вывод].** Вход клиентов (ссылка входа, обмен `code`) нам не нужен: подключается один аккаунт, маркер даёт кнопка «Сгенерировать маркер». «URL переадресации» указан в требованиях («An HTTPS redirect URL that your app controls») и вводится в шаге 1 до шага 2, но прямо не сказано, что без него кнопка не работает — **[неясно]**, проверить вживую. Если панель потребует адрес — даём страницу нашего домена, которая ничего не обменивает (этап 7, часть 4). Если маркер окажется со сроком — путь «вход → `code` → обмен на сервере → маркер в базе» становится нужным (вопрос владельцу в карте этапа).

**Разрешения конфигурации по умолчанию** — `instagram_basic`, `instagram_manage_messages` (обязательные), а также `instagram_manage_comments`, `instagram_content_publish`, `ads_management`, `ads_read` — [Get started](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-unified-login/get-started) **[док]**. Для сообщений нужен `instagram_manage_messages` — [Permissions](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-unified-login/permissions) **[док]**. Имена разрешений Unified Login — семейство `instagram_*`, не `instagram_business_*` (то — Instagram Login) — [Migration](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-unified-login/migration) **[док]**. `business_management` — «a dependency for the `instagram_manage_messages` permission» в руководстве App Review своих компаний — [Apps for your own business](https://developers.facebook.com/documentation/business-messaging/instagram-messaging/app-review/apps-for-your-own-business) **[док]**; нужен ли он в конфигурации Unified Login — **[неясно]**.

## 3. Доступ: Standard, Advanced, публикация, подтверждение компании

Это главный вопрос этапа: владелец не подтверждает компанию. Что говорят страницы Meta (все — **[док]**):

| Страница | Дословно | Что значит для нас |
| --- | --- | --- |
| [Unified Login: Get started](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-unified-login/get-started) | «When you save your configuration, your app gets Standard Access to its permissions.» «Standard Access is enough to test with people who have a role on your app.» «To connect other clients, your app needs Advanced Access to each permission in your configuration, … and it must be in Live mode.» | «Клиенты» здесь — бизнесы, подключающие свои аккаунты. Свой аккаунт с ролью тестировщика — Standard Access достаточно **[вывод]**. Про отправителей сообщений без роли — ни слова |
| [Unified Login: Permissions](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-unified-login/permissions) | Standard Access «lets you test with people who have a role on your app»; Advanced Access «granted through App Review, and your app must be in Live mode» | То же |
| [Webhooks: setup](https://developers.facebook.com/documentation/instagram-platform/webhooks/setup), таблица требований, столбец Unified Login | Access level: «Depends on the requested API and webhook field»; Business verification: «Required for production access»; маркер — Business Integration System User; хост `graph.facebook.com`. Ниже: приложение «must be published or **Live**» to receive notifications for app users | Без подтверждения компании «production access» нет; что такое production access для своего аккаунта — не определено **[неясно]** |
| [Instagram Messaging: Webhooks](https://developers.facebook.com/documentation/business-messaging/instagram-messaging/webhooks) (вариант Facebook Login, тот же Facebook Login for Business) | «Your app must be published, regardless of app review status, to receive webhooks.» «To get webhooks notification that include data owned or managed by people who do not have a role on your app, your app must have been approved in App Review.» | Самое строгое прочтение: сообщения посторонних — только после App Review |
| [Create an app for Instagram API](https://developers.facebook.com/documentation/instagram-platform/create-an-instagram-app) | «You're required to connect your app to a business that has completed Business Verification before you can publish your app.» «Instagram requires successful completion of the App Review process before your app can access live data.» Тестовый аккаунт: «This account must be public.» | Публикация без подтверждения компании невозможна — по этой странице |
| [Basic settings](https://developers.facebook.com/documentation/development/create-an-app/app-dashboard/basic-settings) | «While verification is not required to Go Live, you will not be able to access data you do not own until verification is complete.» Для Live обязательны: Display name, Contact email, Terms of Service URL, App icon, Category, App purpose | Публикация без подтверждения возможна — по этой странице. Противоречит предыдущей |
| [Instagram Platform overview](https://developers.facebook.com/documentation/instagram-platform/overview) | Standard Access is all your app needs, когда «your app only serves your Instagram professional account or an account you manage»; Standard Access «intended for apps that will only be used by people who have roles on them»; «You must complete Business Verification if your app requires Advanced Access» | Своему аккаунту — Standard Access и без подтверждения |
| [App Review for Instagram](https://developers.facebook.com/documentation/instagram-platform/app-review) | «My app is only for a business I own or manage» — Standard Access, App Review «Not required» (строки для Instagram Login и Facebook Login; Unified Login в таблице нет) | То же |
| [App modes](https://developers.facebook.com/documentation/development/build-and-test/app-modes) | «Apps in Development mode can only request permissions from role users»; «features will only be active for role users». Про webhooks — ничего | В режиме разработки работают только люди с ролью |

**Итог [вывод].** Документация не отвечает, получит ли приложение **без подтверждения компании** сообщения **от отправителя без роли в приложении** — ни в режиме разработки, ни в опубликованном. Две страницы говорят «опубликовать нельзя без подтверждения» и «можно»; одна требует App Review для данных людей без роли; три говорят, что своему аккаунту хватает Standard Access. Это пункт 1 списка «проверить вживую» (раздел 12). Для этапа 7 без подтверждения гарантированно работает только путь «отправитель — второй аккаунт владельца с ролью тестировщика Instagram» (публичный, приглашение принято).

Human Agent: «This permission or feature requires successful completion of the App Review process before your app can access live data.» и «This permission or feature is only available with business verification.» — [Human Agent](https://developers.facebook.com/docs/features-reference/human-agent) **[док]**. Значит, по решению владельца — не в этапе 7.

## 4. Webhook: адрес, проверка, подпись, повторы, подписка

- **Проверка адреса** (кнопка «Подтвердить и сохранить»): GET с `hub.mode` (всегда `subscribe`), `hub.challenge` («An `int` you must pass back to us»), `hub.verify_token` (совпадает с «Подтверждение маркера» в панели); ответ — значение `hub.challenge` — [Webhooks: setup](https://developers.facebook.com/documentation/instagram-platform/webhooks/setup) **[док]**. Наш маршрут сейчас принимает только POST, а Caddy отвечает 404 на `/api/webhooks*` снаружи — оба меняются (карта этапа, часть 3) **[вывод]**.
- **Подпись**: заголовок `X-Hub-Signature-256`, значение `sha256=<HMAC-SHA256 тела>`; «We sign all Event Notification payloads with a **SHA256** signature»; ключ — **App Secret** приложения — там же **[док]**. Отдельного секрета Instagram у Unified Login нет: обмен `code` тоже идёт «Meta app ID and app secret, not your Instagram app ID and secret» **[док]**. Значит, ключ подписи — «Секрет приложения» из «Настройки → Основное» (`META_APP_SECRET`) **[вывод]**; подтвердить на первом живом событии (раздел 12).
- **mTLS**: Meta предъявляет клиентский сертификат своего центра (`meta-outbound-api-ca-2025-12.pem`, общее имя `client.webhooks.fbclientcerts.com`); прежний сертификат DigiCert истёк 15.04.2026 — там же **[док]**. Переключатель «Прикрепите сертификат клиента к запросам Webhooks» оставляем выключенным: подписи достаточно **[вывод]**.
- **Повторы**: «immediately, then try a few more times with decreasing frequency over the next 36 hours»; «Unacknowledged responses will be dropped after 36 hours» **[док]**.
- **Пачки**: до 1000 обновлений в одном запросе («**maximum** of 1000 updates»), пачка не гарантирована; дубли отсекать самим — там же **[док]**. Ключ дубля документация не задаёт **[вывод]**: для сообщения — `mid`; для правки — `mid` + `num_edit`; для реакции — `mid` + `action` + `timestamp` + `sender`; для «прочитано» — `mid` + `sender`; для эха — `mid` с пометкой `echo`.
- **Подписка аккаунта**: `POST https://graph.facebook.com/v27.0/<INSTAGRAM_ACCOUNT_ID>/subscribed_apps` с `subscribed_fields=<поля через запятую>` и маркером Business Integration System User, ответ `"success": true` — [Webhooks: setup](https://developers.facebook.com/documentation/instagram-platform/webhooks/setup) **[док]**. «After a client connects, subscribe each of their Instagram accounts to your app» — [Get started](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-unified-login/get-started) **[док]**. Переключатель «Подписка на Webhooks» в строке аккаунта панели — по смыслу тот же вызов **[вывод]**; совпадают ли поля переключателя с отмеченными в блоке 3 — **[неясно]**.
- **Поля для Unified Login** (таблица [Webhooks: fields](https://developers.facebook.com/documentation/instagram-platform/webhooks/fields), столбец UL, все — `instagram_manage_messages`) **[док]**: `messages`, `message_reactions`, `messaging_postbacks`, `messaging_referral`, `messaging_seen`. В столбце UL **нет** `message_echoes`, `messaging_handover`, `standby`, `messaging_optins`; для варианта Messaging API сказано, что эхо «Included in the `messages` webhook notification» **[док]**. `message_edit` на странице полей нет вовсе; в примерах есть (раздел 5) **[неясно]**. Нам нужны: `messages` (с эхом), `message_reactions`, `messaging_seen`, `message_edit`, если панель его покажет **[вывод]**.

## 5. Формы событий

Конверт ([Instagram Messaging: Webhooks](https://developers.facebook.com/documentation/business-messaging/instagram-messaging/webhooks), [Webhooks: examples](https://developers.facebook.com/documentation/instagram-platform/webhooks/examples)) **[док]**:

```json
{"object":"instagram","entry":[{"id":"<IG_ID нашего аккаунта>","time":1569262486134,
  "messaging":[{"sender":{"id":"<IGSID>"},"recipient":{"id":"<IG_ID>"},"timestamp":1569262485349,
                "message":{"mid":"<MID>","text":"…"}}]}]}
```

**[неясно] — форма для Unified Login.** Страница примеров: «Apps that use Instagram API with Unified Login receive Facebook Login for Business objects»; «Use the Unified Login and Facebook Login for Business examples for Unified Login integrations». Примеры «Unified Login and Facebook Login for Business objects» даны только для `comments`, `live_comments`, `mentions` — в форме `entry[].changes[{field, value}]`; примеров сообщений для Unified Login нет. Сообщения Facebook Login for Business (Messenger Platform для Instagram) приходят в `entry[].messaging[]` **[док, страница Instagram Messaging]**. Разбор принимает обе формы (`messaging[]` и `changes[]` с `field` = `messages` и т. п.) и записывает, какая пришла; живая форма — пункт раздела 12.

| Событие | Поля | Источник |
| --- | --- | --- |
| Текст | `message.mid`, `message.text` | **[док]** |
| Вложения | `message.attachments[]` с `type` и `payload.url`; типы: «audio, file, image (image or sticker), share, story_mention, video, ig_reel or reel»; в примерах ещё `ig_post`, `story`, `ig_story`, `media` | **[док]** |
| Голосовое | `type: "audio"`; отдельного типа «voice» нет; формат файла не назван | **[док]**; формат **[неясно]** |
| Поделился публикацией | «Only the URL for the shared media or post is included»; с 27.04.2026 `share` заменён на `ig_post` (changelog, `07-channels-refresh.md` §5.4; [переход](https://developers.facebook.com/documentation/instagram-platform/webhooks/new)) | **[док]** |
| Ответ на историю | `message.reply_to.story` (`url`, `id`) | **[док]** |
| Ответ на сообщение | `message.reply_to.mid` | **[док]** |
| Упоминание в истории | `type: "story_mention"`, `payload.url` | **[док]** |
| Исчезающее фото/видео | `type: "ephemeral"`, без URL; «Disappearing media … is not supported» | **[док]** |
| Неподдерживаемое | `message.is_unsupported: true` | **[док]** |
| Удалено клиентом | `message.is_deleted: true` | **[док]** |
| Эхо | `message.is_echo: true` — «included when the message was sent by your app user»; «A notification is also sent when your business sends a message to a customer». В эхе `sender` — наш аккаунт, `recipient` — клиент **[вывод по смыслу]**. Поля `app_id` или `metadata` (как в Messenger) в примерах **нет** | **[док]** |
| Своё эхо или с телефона | Документация не даёт признака. Единственный способ — сравнить `mid` эха с `message_id`, который вернул наш вызов отправки **[вывод]**. Гонка: эхо может прийти раньше, чем мы запишем `message_id` (раздел 7 карты) | **[неясно]** |
| Правка | `message_edit` (`mid`, `text`, `num_edit`) | **[док]** |
| Реакция | `reaction` (`mid`, `action` `react`/`unreact`, `reaction` `"love"`, `emoji`); для `unreact` нет `reaction` и `emoji`; эха наших реакций нет | **[док]** |
| Прочитано | `read.mid` | **[док]** |
| Свой тест | `message.is_self: true` — сообщение аккаунта самому себе; окно 24 ч к нему не применяется; страница перечисляет Instagram Login и Facebook Login, Unified Login не называет | [Self messaging](https://developers.facebook.com/documentation/instagram-platform/self-messaging) **[док]** |
| Прочее | `postback`, `referral`, `quick_reply`, `admin_text`/`handoff_reason` — нам не нужны (не подписываемся) | **[док]** |

Ссылки на файлы вложений — адреса CDN; срок жизни ссылки не назван **[неясно]**; забирать сразу (`media.fetch`) **[вывод]**. Аватар: «The URL expires after a few days» **[док, User profile]**.

## 6. Отправка

| Что | Факт | Источник |
| --- | --- | --- |
| Адрес | Для Unified Login прямо не написан. Запросы — `https://graph.facebook.com/v27.0/<INSTAGRAM_ACCOUNT_ID>` **[док]**; отправка у Instagram Login — `POST …/<IG_ID>/messages` **[док]**; значит, `POST https://graph.facebook.com/v27.0/<IG_ID>/messages` с маркером BISU **[вывод]** — проверить вживую | [Authentication](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-unified-login/authentication), [Messaging (IG Login)](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-instagram-login/messaging-api) |
| Тело | `{"recipient":{"id":"<IGSID>"},"message":{"text":"…"}}`; ответ — `recipient_id`, `message_id` | **[док]** |
| Длина текста | «Message text must be UTF-8 and be a 1000 bytes or less» (IG Login); на странице Messaging API — и «1,000 bytes or less», и «less than 1,000 characters». Резать по **1000 байт UTF-8** (кириллица — 2 байта: ≈ 500 букв) | **[док]**, противоречие — берём строгое |
| Картинка | `message.attachment` `{"type":"image","payload":{"url":"…"}}` (или `attachments[]` до 10); png, jpeg, до 8 МБ; подписи к картинке нет — текст отдельным сообщением **[вывод]** | **[док]** |
| Аудио, видео, файл | `type` `audio` (aac, m4a, wav, mp4, 25 МБ), `video` (mp4, ogg, avi, mov, webm, 25 МБ), `file` (pdf, 25 МБ) | **[док]** |
| Цитата | `reply_to: {"mid": "…"}` | **[док]** |
| Реакция | `sender_action: "react"` / `"unreact"` с `payload.message_id` | **[док]** |
| Печатает / прочитано | `{"recipient":{"id":"<IGSID>"},"sender_action":"typing_on"}` (`typing_off`, `mark_seen`); только `recipient` и `sender_action`; «The recipient must be signed in for sender actions to be displayed»; срок «печатает» не назван | [Sender actions](https://developers.facebook.com/documentation/business-messaging/instagram-messaging/features/sender-actions) **[док]** |
| Правка и удаление своего | В документации отправки нет **[неясно]** → в админке для Instagram выключить «изменить» **[вывод]** |
| Окно | «For most user actions this is 24 hours»; после рекламы Click-to-Direct — до 7 дней | [Messaging (IG Login)](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-instagram-login/messaging-api) **[док]** |
| Human Agent | 7 дней, App Review и подтверждение компании (раздел 3). JSON метки на страницах Meta для Instagram не найден; по Messenger и сторонним: `"messaging_type":"MESSAGE_TAG","tag":"HUMAN_AGENT"` | **[сторонний]** ([Sinch](https://developers.sinch.com/docs/conversation/channel-support/instagram/properties)); не в этапе 7 |
| Папки | Разговор переходит в «Общие» только после ответа через приложение; папки через API не поддерживаются; полученное через API не отмечается прочитанным в приложении, пока нет ответа | **[док]** |
| Ограничения | Групп нет; запросы, неактивные 30 дней, через API не возвращаются; тестировщикам нужна роль в приложении и на профессиональном аккаунте | **[док]** |
| Темп | Messenger Platform (2026-03-23): Send API текст — 300 вызовов/с на аккаунт, аудио и видео — 10/с; «may be rate limited if too many messages are sent to a single thread». Сторонние называют 100/с для Instagram Login | [Rate limiting](https://developers.facebook.com/documentation/business-messaging/messenger-platform/overview/rate-limiting) — по выдаче поиска **[док, не открыто]**; для нашего объёма не важно **[вывод]** |
| Автомат | «Automated chat experiences must disclose…» — бот должен сказать, что он автомат | `07-channels-refresh.md` §5.4 **[док, октябрь]** |

**Ошибки** ([Messenger Platform: Error codes](https://developers.facebook.com/documentation/business-messaging/messenger-platform/error-codes)) **[док]**:

| Код / подкод | Текст Meta | Как обрабатываем [вывод] |
| --- | --- | --- |
| 10 / 2534022 | «This message is sent outside of allowed window.» | `failed`, не повторять, причина «окно 24 часа закрыто» |
| 551, 551 / 1545041 | «This person isn't receiving messages from you right now.» / «This person isn't available right now.» | `failed`, не повторять, «клиент недоступен (заблокировал?)» |
| 100 / 2534014 | «No matching Instagram user.» | `failed`, не повторять |
| 100 / 2534015 | «Invalid message data.» | `failed`, не повторять (ошибка нашего тела — в «Ошибки») |
| 100 / 2018109 | attachment size exceeds allowable limit | `failed`, не повторять |
| 613 / 2534040, 4 | «Calls to this api have exceeded the rate limit.» / «Application request limit reached.» | повторять с паузой |
| 190 | «Invalid OAuth access token.» | держать исходящие, тревога «маркер Instagram не принят» |
| 200 / 2534041 | account owner disabled Instagram direct message access | держать, тревога «включите „Разрешить доступ к сообщениям“» |
| 200 | «Cannot message users who are not admins, developers or testers of the app.» | `failed`, тревога «нужен App Review» — прямой признак ограничения доступа |
| 100 / 2534029 | business blocked from sending via the IG Messaging API | держать, тревога |
| 5xx, таймаут | — | исход неизвестен: не повторять сразу, ждать эха (раздел 7 карты) |

Коды взяты со страницы Messenger Platform (Instagram-подкоды отмечены там же); для Unified Login отдельного списка нет **[неясно]**.

## 7. Клиент: идентификатор и профиль

- Клиент приходит как **IGSID** (`sender.id`), «Instagram-scoped ID»; «is specific to the person and the Instagram account they are interacting with» и представляет «that person on that app» — [Overview](https://developers.facebook.com/documentation/instagram-platform/overview) **[док]**. Значит, у аккаунта турфирмы при запуске будут **другие** IGSID тех же людей **[вывод]**.
- Номера телефона Instagram не даёт ни в одном событии **[док: поля событий раздела 5]**.
- Профиль: `GET https://graph.facebook.com/v27.0/<IGSID>?fields=name,username,profile_pic,…` (поля также `is_verified_user`, `follower_count`, `is_user_follow_business`, `is_business_follow_user`); «User consent is required to access the user profile» — согласие = клиент написал сам; «The URL expires after a few days» (аватар); заблокировавшего не видно — [User profile](https://developers.facebook.com/documentation/business-messaging/instagram-messaging/features/user-profile) **[док]** (страница варианта с маркером страницы; работает ли с маркером BISU и `graph.facebook.com/<IGSID>` — **[неясно]**).

## 8. Разговоры (Conversations API)

- `/<IG_ID>/conversations`, `/<CONVERSATION_ID>?fields=messages`, `/<MESSAGE_ID>?fields=id,created_time,from,to,message`; «you can only get details about the 20 most recent messages in the conversation»; запросы, неактивные 30 дней, не возвращаются; хост — `graph.instagram.com` (страница Instagram Login) — [Conversations API](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-instagram-login/conversations-api) **[док]**.
- Для Unified Login страницы нет; у Facebook Login — `GET /{page-id}/conversations?platform=instagram` — [Instagram Messaging: get started](https://developers.facebook.com/documentation/business-messaging/instagram-messaging/get-started) **[док]**. Путь для Unified Login — **[неясно]**.
- Предел — 2 вызова в секунду на аккаунт (Messenger Platform, по выдаче поиска) **[док, не открыто]**.
- Для этапа 7: сверка и проверка «писал ли до подключения» опираются на этот API только в части запуска (аккаунт турфирмы); в тесте — не используются **[вывод]**.

## 9. App Review и Human Agent (на будущее)

- Для своего аккаунта: «My app is only for a business I own or manage» → App Review «Not required» ([App Review](https://developers.facebook.com/documentation/instagram-platform/app-review)) **[док]**; но см. противоречия раздела 3.
- Руководство «Apps for your own business»: разрешение `instagram_manage_messages` (зависимость `business_management`), видео: как начать разговор, как приложение обрабатывает сообщение, медиа, отозванные сообщения; Human Agent — «optional», если агентам нужно до 7 дней, с объяснением зачем — [Apps for your own business](https://developers.facebook.com/documentation/business-messaging/instagram-messaging/app-review/apps-for-your-own-business) **[док]**.
- «Your app can implement an escalation path to a human agent using a custom inbox only or using an automated experience» — [Human agent escalation](https://developers.facebook.com/documentation/business-messaging/instagram-messaging/features/human-agent-escalation) **[док]**. Наша админка — и есть «custom inbox» **[вывод]**.
- Не запрашивать лишние разрешения — частая причина отказа (исследование владельца) **[сторонний/док]**. Конфигурация по умолчанию просит 6 разрешений, в том числе рекламу и публикацию — при App Review это лишнее **[вывод]**.

## 10. Что на экране владельца соответствует документации

| Блок панели | Документация | Когда |
| --- | --- | --- |
| «1. Настройте приложение»: «URL переадресации», «URL страницы для входа в аккаунт» | Redirect URL и Login URL (`facebook.com/dialog/oauth?…config_id…`) | Не нужен для одного своего аккаунта, если «Сгенерировать маркер» работает без него (раздел 12, п. 3) |
| «2. Сгенерируйте маркеры доступа»: «Сгенерировать маркер», «Подписка на Webhooks» | Generate token (режим разработки, показывается один раз); подписка = `subscribed_apps` | После выкладки кода приёма; маркер — сразу в `.env` сервера командой, не через чат |
| «3. Настройте Webhooks»: «URL обратного вызова», «Подтверждение маркера», сертификат клиента, «Подтвердить и сохранить» | GET-проверка `hub.challenge`; после сохранения — выбор полей | Первым из живых шагов: проверка адреса не требует маркера |
| «4. Пройдите проверку приложения» с пометкой «можно пропустить, если … создаете решения только для собственных компаний» | Совпадает с таблицей App Review (своя компания — не требуется) | Пропускаем (решение владельца) |

## 11. Чем Unified Login отличается от октябрьских документов (Instagram Login)

| Тема | Октябрь (Instagram Login) | Unified Login |
| --- | --- | --- |
| Хост | `graph.instagram.com` | `graph.facebook.com` **[док]** |
| Версия | `v26.0` | `v27.0` в примерах **[док]** |
| Маркер | Instagram User, 60 дней, продление `ig_refresh_token`, просроченный не продлевается | BISU (системный пользователь портфолио); срок — по конфигурации, по умолчанию системные «never expire»; продление — Token Management API **[док]** |
| Где хранить маркер | stage-3-draft: в базе зашифрованным, продление задачей раз в неделю | Если срока нет — переменная окружения сервера, без задачи продления **[вывод]** |
| Пара ключей | Отдельные Instagram App ID и Instagram app secret | Только Meta App ID и App Secret **[док]** |
| Ключ подписи webhook | [неясно]: секрет приложения или секрет Instagram | App Secret — один на приложение **[док + вывод]** |
| Разрешения | `instagram_business_basic`, `instagram_business_manage_messages` | `instagram_basic`, `instagram_manage_messages` (+ возможно `business_management`) **[док]** |
| Поля webhook | `messages`, `message_echoes`, `message_reactions`, `messaging_seen`, … | Нет `message_echoes` в столбце UL — эхо внутри `messages` **[док для Messaging API, вывод для UL]** |
| Подписка аккаунта | `POST graph.instagram.com/…/me/subscribed_apps` | `POST graph.facebook.com/v27.0/<IG_ID>/subscribed_apps` + переключатель в панели **[док]** |
| `/me` | Аккаунт Instagram | Системный пользователь; ID аккаунта — `/me/assigned_instagram_accounts` **[док]** |
| Формы событий | `messaging[]` | Примеры сообщений для UL не даны; комментарии — `changes[]` **[неясно]** |
| Тестовые пользователи | Можно | «Test users aren't supported» — только настоящий профессиональный аккаунт **[док]** |
| Портфолио | Необязательно | Обязательно (у владельца есть) **[док]** |
| Страница Facebook | Не нужна | Не нужна **[док]** |

## 12. Проверить вживую

Номер — порядок проверки в части «Проверка на живом аккаунте» карты этапа.

1. **Доходят ли сообщения отправителя без роли в приложении — без подтверждения компании.** Шаги: (а) приложение в режиме разработки, «Подписка на Webhooks» включена, со второго аккаунта владельца **без роли** написать в Direct `kubatabdrakhmanov` → пришло ли событие (счётчик отброшенного `not-listed` у приёмника растёт — значит, доставка есть); (б) попытаться опубликовать приложение («Publish» / «Go live») — записать дословно, требует ли список подтверждённую компанию; если опубликовалось — повторить (а). **Запасной путь**, если ни (а), ни (б) не дали события: добавить второй аккаунт владельца в «Роли» приложения **тестировщиком Instagram** (аккаунт должен быть **публичным**: «This account must be public»), принять приглашение на instagram.com → «Настройки» → «Разрешения сайта» → «Приложения и сайты» → «Tester Invites», написать снова. Если с ролью доходит, а без роли нет — весь этап проверяется на тестировщике, а клиенты без роли появятся только после подтверждения компании и App Review (по сигналу владельца). Тот же вопрос для отправки: ответ без роли может вернуть `200` «Cannot message users who are not admins, developers or testers of the app».
2. Ключ подписи: `X-Hub-Signature-256` первого живого события сходится с `META_APP_SECRET` (секрет из «Настройки → Основное»).
3. Работает ли «Сгенерировать маркер» без «URL переадресации»; тип и срок маркера (предпросмотр конфигурации и ответ `GET /debug_token`, если доступен; иначе — `GET /v27.0/me?fields=client_business_id` проходит); какие разрешения в маркере.
4. `GET /v27.0/me/assigned_instagram_accounts` возвращает `kubatabdrakhmanov` и его `id`.
5. Форма событий сообщений для Unified Login: `messaging[]` или `changes[]`; `entry[].id` — наш IG_ID.
6. Какие поля показывает блок 3 после «Подтвердить и сохранить» (есть ли `message_edit`, `message_echoes`); совпадает ли переключатель «Подписка на Webhooks» с `GET /<IG_ID>/subscribed_apps`.
7. Эхо: приходит ли эхо **наших** отправок; есть ли в нём что-то, кроме `mid`, отличающее его от сообщения с телефона; что приходит раньше — эхо или ответ отправки (задержка в мс).
8. Отправка: `POST graph.facebook.com/v27.0/<IG_ID>/messages` принимает маркер BISU; предел текста — 1000 байт или 1000 знаков (кириллица 600 и 999 знаков); `typing_on`, `mark_seen` видны в приложении клиента.
9. Вложения: какие `type` и форматы приходят для голосового, фото, видео, файла, «поделился публикацией» (`ig_post`/`share`), Reels, ответа на историю, упоминания в истории; как долго живёт ссылка CDN; размер голосового; принимает ли его `gpt-transcribe`.
10. Правка, удаление, реакция клиента, «прочитано» — приходят ли и в какой форме.
11. Профиль: `GET /v27.0/<IGSID>?fields=name,username,profile_pic` с маркером BISU.
12. Окно 24 часа: ответ на следующий день даёт `10 / 2534022`.
13. Сообщения в папке «Запросы» (отправитель не подписан) доходят так же, как в «Основной».
14. Самому себе (`is_self`) — приходит ли при Unified Login (удобно для проверки без второго аккаунта).
15. Что ломает маркер: после проверки — нет; записать, если маркер перестанет работать за время этапа (код 190).
16. Conversations API для Unified Login (`/<IG_ID>/conversations` на `graph.facebook.com`) — нужен части запуска, в тесте только пробный вызов.

## 13. Что сказали владельцу 2026-11-05 и что меняется

| Сказано | По документации | Изменение |
| --- | --- | --- |
| Оставить Unified login | Да: рекомендованный вариант, у приложения в портфолио он есть | — |
| Не генерировать маркер, не заполнять «URL переадресации» и Webhooks, пока нет кода сервера | Да. Добавить: маркер «It's shown only once» — генерировать в момент, когда команда записи в `.env` открыта в терминале | Порядок живых шагов — в карте этапа, часть 6 |
| App Review можно пропустить для своей компании; ответы менеджера после 24 часов требуют его | Да; плюс Human Agent требует подтверждения компании («only available with business verification») | Владелец отказался от подтверждения → Human Agent и App Review — позже, по его сигналу |
| (Не обсуждалось) публикация и доставка без подтверждения | Страницы противоречат: «required … before you can publish» и «verification is not required to Go Live»; webhooks — только у опубликованного приложения; данные людей без роли — после App Review (страница Messenger) | Главный риск этапа; пункт 1 раздела 12; запасной путь — второй аккаунт тестировщиком |
| (Не обсуждалось) конфигурация | Конфигурация по умолчанию просит рекламу и публикацию (`ads_management`, `ads_read`, `instagram_content_publish`, `instagram_manage_comments`) | Без App Review это не мешает; если App Review когда-нибудь понадобится — создать узкую конфигурацию до него |
| (Не обсуждалось) тестовый аккаунт должен быть публичным | «This account must be public» | Касается второго аккаунта, если понадобится роль тестировщика |
| (Не обсуждалось) личный аккаунт | Приходят события **всех** личных переписок `kubatabdrakhmanov` | Строгий фильтр до записи (карта этапа, раздел 3) |

## 14. Опрос переписки вместо уведомлений

- **Почему.** Приложению со Standard Access Meta не присылает webhook `messages` о настоящих сообщениях в Direct — даже от тестировщиков; доходит только тестовое событие из панели (проверено вживую 2026-11-09). Чтение переписки (Conversations API) и отправка с тем же маркером работают.
- **Что опрашивается.** Воркер каждые `INSTAGRAM_POLL_SECONDS` секунд (по умолчанию 15, `0` — выключено) просит `GET /<ACCOUNT_ID>/conversations?platform=instagram` (25 последних разговоров) и только у разговоров с разрешённым username (`INSTAGRAM_ALLOWED_USERNAMES`), изменившихся с прошлого раза, — 10 последних сообщений (`messages{id,from,created_time,message}`).
- **Что сохраняется.** Новое сообщение человека — тем же событием, что сохранил бы webhook (`channel_events`, id события = id сообщения), дальше всё как раньше: ИИ отвечает через `POST /<ACCOUNT_ID>/messages`. Повтор (webhook и опрос, перезапуск) сохраняется один раз.
- **Что пропускается.** Сообщения самого аккаунта — наши ответы и ответы владельца с телефона; сообщения без текста (фото, голосовое, публикация); разговоры остальных людей — их id и username не сохраняются и не пишутся в журнал.
- **Пределы.** Не больше 1 + число изменившихся разрешённых разговоров вызовов за круг; круг — не дольше 20 с. После перезапуска берутся сообщения за последние 2 минуты; если между кругами пришло больше 10 сообщений одного человека, старшие не прочтутся.
- **Ошибки.** Ошибка Graph API завершает круг (в журнале — только HTTP-статус и код Meta); код 190 — маркер надо сгенерировать заново; после 3 неудач подряд — один круг в 5 минут, пока не пройдёт.
- **Переменная.** `INSTAGRAM_POLL_SECONDS` в `.env` сервера (необязательна).
- **Отвечать всем (`INSTAGRAM_ALLOWED_USERNAMES=*`).** Одна звёздочка — без списка: берутся все разговоры одного человека с аккаунтом, с username или без него (тогда клиент известен только по IGSID, без имени). Пропускаются разговоры без собеседника и групповые (больше двух участников) — ответ идёт одному человеку. Звёздочка вместе с именами — ошибка конфигурации. Вызовов за круг не больше, чем при списке: одна страница из 25 разговоров и сообщения только изменившихся. Webhook при звёздочке принимает любого отправителя (кроме самого аккаунта), username спрашивается только чтобы подписать клиента, неудача не отбрасывает сообщение. **Приватность:** в этом режиме каждое личное сообщение аккаунта читается, сохраняется и получает ответ ИИ — только для рабочего аккаунта агентства, не для личного.
