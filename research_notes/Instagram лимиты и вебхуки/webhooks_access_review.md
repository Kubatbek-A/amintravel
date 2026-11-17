# Когда Meta присылает настоящие `messages`-вебхуки Instagram Direct и что требует App Review (Instagram API with Unified Login, состояние на ноябрь 2026)

Как читать цитаты. Все страницы открыты 2026-11-09. Прямая загрузка `curl` с developers.facebook.com вернула HTTP 400, поэтому текст снят через WebFetch: цитаты дословные, но инструмент режет их на куски до 125 символов; где куски склеены, стоит « … ». Таблицы Meta инструмент дословно отдал не везде: такие места помечены «пересказ таблицы». Перед тем как ссылаться на формулировку в споре с Meta, её стоит сверить глазами. Сама панель (dashboard) снаружи не видна: всё про неё взято из вводных данных заказчика или из чужих отчётов.

Метки: [Meta official] — страница Meta, [third-party] — чужой отчёт или продавец услуг, с датой, [inference] — мой вывод.

## Итог: почему настоящие `messages` не приходят и что делать

### Takeaway
Ни одна страница Meta не называет причину для Unified Login, поэтому вопрос словами Meta не закрывается. Лучшее объяснение [inference]: приложение типа Business только со Standard Access попадает в тупик: вебхукам нужен Live, а в Live активно только то, что прошло App Review; надёжный путь — Business Verification, затем Advanced Access на `instagram_manage_messages` и `instagram_basic`, затем Live и повторная подписка. Подтверждения, что именно это чинит текстовые вебхуки в нашей связке, не найдено, поэтому до одобрения нужен опрос Conversations API.

### Cited Findings
- [Meta official] Вебхукам нужен Live: «Your app must be published or **Live** to receive notifications for app users.» — [Set up Webhooks](https://developers.facebook.com/documentation/instagram-platform/webhooks/setup)
- [Meta official] В Live для приложений вне типа Consumer действует общее правило: «Apps in Live mode can request permissions from anyone, but only permissions approved through App Review.» и «Similarly, only features approved through App Review are active for app users.» Смягчение про Standard Access написано только для Consumer: «Consumer apps behave a little differently since they also rely on access levels.» — [App modes](https://developers.facebook.com/docs/development/build-and-test/app-modes)
- [Meta official] Продукт Instagram доступен только приложениям типа Business: «Your app must be a business type app to be able to add the Instagram product.» — [Create a Meta App for Instagram Platform](https://developers.facebook.com/documentation/development/create-an-app/other-app-types/instagram-apis)
- [Meta official] В Development «features will only be active for role users, and only features with standard or advanced access levels.» и «Any data generated while an app is in Development mode, such as test posts, can only be seen by role users.» — [App modes](https://developers.facebook.com/docs/development/build-and-test/app-modes)
- [third-party, вопрос на форуме Meta, дата на странице только «около 2 мес. назад», то есть примерно сентябрь 2026] Почти наш случай, но на Instagram Login: приложение Published/Live, Standard Access, свой профессиональный аккаунт, «Allow access to messages» включён, подписка есть, тест из панели проходит. От обычного аккаунта: «No real webhook request arrived.», при этом «The same inbound DM was nevertheless returned by Conversations API on two independent reads.» То же было в Development: «Publishing Live did not change real webhook delivery.» Ответов нет, решения нет. — [Community thread](https://developers.facebook.com/community/threads/2029428894384878/)
- [third-party, n8n, 2026-08-31 — 2026-10-16] Тот же симптом: тест и curl срабатывают, настоящие сообщения нет. Участник Yazan (2026-09-08): «Four different root causes proposed and none confirmed.» Решения нет. Artyom_Shin (2026-09-04) идёт в App Review как в обходной путь: «Still unresolved on my end too.» — [n8n 310460](https://community.n8n.io/t/instagram-dm-webhook-verified-and-subscribed-but-real-dms-never-reach-n8n-curl-works/310460)
- [third-party, GitHub, 2026-10-17] «Two real-DM attempts from tester accounts in this session produced zero webhook hits.» Причина не найдена, задача открыта. — [SweepOS #27](https://github.com/SweepAILLC/SweepOS-backend/issues/27)
- [third-party, GitHub, 2026-07-19 — 2026-10-16, про комментарии, не про сообщения] Владелец проекта: при Standard Access вебхуки приходят только по комментаторам с ролью в приложении, публике нужен Advanced Access. Автор вопроса 2026-10-16 сообщил об одобрении разрешения на комментарии, но то, что доставка после этого пошла, в ветке явно не подтверждено. — [issue #33](https://github.com/im-anishraj/instagram-comment-to-dm/issues/33)
- [third-party, n8n, 2025-08-27 — 2025-08-30] Приложение в Live с одобренными разрешениями получало события только от тестера. Автор нашёл причину сам: он «didn't know that I then had to link those permissions to the webhooks». — [n8n 176851](https://community.n8n.io/t/instagram-dms-webhooks-work-only-in-test-mode/176851)
- [third-party, n8n, 2026-06-22] При пропусках советуют опрос Conversations API раз в 5–10 минут; ссылок на Meta нет. — [n8n 300521](https://community.n8n.io/t/instagram-webhook-events-missing-intermittently-some-dms-not-triggering-workflow-executions/300521)

### Inferences
- [inference] Тупик Standard Access: в Development не выполнено условие «published or Live», в Live не выполнено условие «only permissions approved through App Review». Это объясняет отсутствие `messages` в обоих режимах и согласуется с тем, что режим ничего не менял (у нас и у автора ветки Meta). Не объясняет, почему что-то без текста всё же приходит в Development; см. раздел про `messaging_seen`.
- [inference] Работа Conversations API и `POST /<id>/messages` при отсутствии вебхука не противоречит этому: подписка, токен и переключатель сообщений исправны, значит чинить настройки на нашей стороне бессмысленно. Отсутствует именно доставка `messages`.
- [inference] Порядок действий. 1) В журнале имён полей подтвердить, что безтекстовые события — действительно `messaging_seen`, и проверить, приходят ли эхо наших ответов: Meta пишет, что `messages` шлётся и при отправке сообщения бизнесом («A notification is also sent when your business sends a message to a customer.», [Messaging webhooks](https://developers.facebook.com/documentation/business-messaging/instagram-messaging/webhooks)). Эхо есть — поле живое, фильтруются именно входящие. 2) Убедиться, что тестер принял приглашение в самом Instagram. 3) Пройти Business Verification. 4) Подать App Review на Advanced Access. 5) После одобрения перевести в Live и заново выполнить `POST /subscribed_apps` с `messages` (случай n8n 176851). 6) До этого забирать сообщения опросом Conversations API. 7) Параллельно отправить отчёт об ошибке в Meta, сославшись на ветку 2029428894384878.

### Gaps
- Нет ни одной страницы Meta и ни одного отчёта с подтверждением, что Advanced Access включил `messages` у приложения, которое получало только события без текста.
- Не найдено отчётов о работающей доставке текстов на Unified Login при Standard Access: ни успехов, ни неудач именно на этой связке; ближайшая ветка Meta — про Instagram Login.
- Не исключена ошибка на стороне Meta: ветка без ответа сотрудников этого не проясняет.

## Формулировки Meta: уровень доступа, верификация, режимы, отправители

### Takeaway
Страницы расходятся: Overview говорит, что для своего аккаунта Standard Access достаточно, настройка вебхуков требует для Instagram Login Advanced Access, а для Unified Login пишет «Depends on the requested API and webhook field» и нигде это не раскрывает. Матрица полей про уровень доступа молчит.

### Cited Findings
**Уровень доступа для вебхуков**
- [Meta official] Unified Login, Access level: «Depends on the requested API and webhook field». Instagram Login: «Advanced Access». Facebook Login: «Advanced Access for `comments` and `live_comments`». Строка Business verification: «Required for production access» (пересказ таблицы: одинаково для всех трёх). В Limitations: «Advanced Access is required for `comments` and `live_comments` notifications.» Про Standard Access, Development mode и роли на странице нет ни слова. — [Set up Webhooks](https://developers.facebook.com/documentation/instagram-platform/webhooks/setup)
- [Meta official] Матрица полей: `messages` и `messaging_seen` на Unified Login требуют одно и то же разрешение, `instagram_manage_messages`. Об уровне доступа, режиме, верификации и отправителях заметок нет. — [Webhook fields](https://developers.facebook.com/documentation/instagram-platform/webhooks/fields)
- [Meta official] Страница Messenger-стека (не Unified Login): «To get webhooks notification that include data owned or managed by people who do not have a role on your app, … your app must have been approved in App Review.» Далее: «If your app has not been approved, pending, or review is not needed, Webhooks will only be sent … if the person using your app has a role on the app.» Также: «You can only access data you own or administer.» и «Your app must be published, regardless of app review status, to receive webhooks.» — [Instagram Messaging webhooks](https://developers.facebook.com/documentation/business-messaging/instagram-messaging/webhooks)

**Standard и Advanced Access**
- [Meta official] «If your app only serves your Instagram professional account or an account you manage, … Standard Access is all your app needs.» и рядом «Because of the limited scope of Standard Access, some features might not work properly … until your app has been granted Advanced Access.» Advanced: «This access level requires App Review and Business Verification.» — [Overview](https://developers.facebook.com/documentation/instagram-platform/overview)
- [Meta official] Unified Login: «When you save your configuration, your app gets Standard Access to its permissions.», «Standard Access is enough to test with people who have a role on your app.», а для других клиентов нужен Advanced Access к каждому разрешению и «it must be in Live mode.» — [Get started](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-unified-login/get-started)
- [Meta official] «Standard Access lets you test with people who have a role on your app.» и «To connect clients who don't have a role on your app, your app needs Advanced Access to each permission» — [Unified Login permissions](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-unified-login/permissions)
- [Meta official] Отдельно для подключения клиентов без роли: «Advanced Access» к разрешениям конфигурации через App Review и «Your app in Live mode». — [Eligibility and troubleshooting](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-unified-login/eligibility-and-troubleshooting)
- [Meta official] Таблица App Review: «My app is only for a business I own or manage.» — No login or Instagram Login — Standard Access — Not required. Строки про Unified Login нет. — [App Review for Instagram](https://developers.facebook.com/documentation/instagram-platform/app-review)
- [Meta official] Страница Send Messages: «Standard Access if your app serves Instagram professional accounts you own or manage or have added to your app», «Some features may not work properly until your app has been granted Advanced Access» — [Send Messages](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-instagram-login/messaging-api)

**Режимы**
- [Meta official] «Your app must be published or **Live** to receive notifications for app users.» — [Set up Webhooks](https://developers.facebook.com/documentation/instagram-platform/webhooks/setup)
- [Meta official] «Open Generate access tokens to test with your own Instagram account while your app is in Development mode.» и «Your server receives a test webhook notification.» — [Get started](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-unified-login/get-started)
- [Meta official] Страница App modes вебхуки не упоминает. — [App modes](https://developers.facebook.com/docs/development/build-and-test/app-modes)

**Роли отправителя и получателя**
- [Meta official] Единственное условие про тестеров: «Your app testers must have a role on your app, grant your app access to all the required permissions, … and have a role on the Instagram professional account that owns the app.» Как обрабатываются сообщения от людей без роли, страница не говорит. — [Send Messages](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-instagram-login/messaging-api)
- [Meta official] Триггер описан без условия на отправителя: «When an Instagram user sends a message to your app user, an event is triggered, … a webhook notification is sent to your webhook server.» — [Send Messages](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-instagram-login/messaging-api)
- [third-party, 2026-08-14, продавец] «An app in Development mode only exchanges messages with people who have a role on the app.»; «inbound events for them are not delivered, and outbound sends fail.» Ссылки на конкретную страницу Meta в этом месте нет. — [Conferbot](https://www.conferbot.com/blog/instagram-messaging-api-not-working)
- [third-party, 2026-08-31, n8n] Участник kjooleng: «Development mode does restrict Instagram Messaging webhooks to app-role users.» Без ссылки. — [n8n 310460](https://community.n8n.io/t/instagram-dm-webhook-verified-and-subscribed-but-real-dms-never-reach-n8n-curl-works/310460)
- [third-party, 2025-05-25, Chatwoot, приложение в Development] Встречный факт: вебхук по сообщению от личного аккаунта пришёл (роль отправителя не указана), а следующий запрос упал с «App does not have Advanced Access to instagram_manage_messages permission, and recipient user does not have role on app.» — [Chatwoot #11578](https://github.com/chatwoot/chatwoot/issues/11578)

### Расхождения между страницами
- Overview («Standard Access is all your app needs») против Set up Webhooks (Instagram Login: «Advanced Access»; Unified Login: «Depends…»).
- Messenger-стек («Webhooks will only be sent if the person using your app has a role») допускает вебхуки при Standard Access при наличии роли, а Set up Webhooks для Instagram Login требует Advanced Access вообще.
- Instagram-apis: «You're required to connect your app to a business that has completed Business Verification before you can publish your app.» ([ссылка](https://developers.facebook.com/documentation/development/create-an-app/other-app-types/instagram-apis)) против [Publish](https://developers.facebook.com/documentation/development/release): если приложением пользуются только люди с ролью, «you do not need to complete any of these processes.» Наше неверифицированное приложение опубликовалось, то есть первая формулировка на практике не применяется как запрет.

### Inferences
- [inference] По буквальному чтению Messenger-страницы при получателе с ролью и Published вебхук должен прийти; у нас не приходит. Значит, либо эта страница к Unified Login не относится, либо её правило неполно.
- [inference] Фраза «the person using your app» скорее про подключённый аккаунт (получателя), но Meta это не уточняет; фраза про «data owned or managed by people who do not have a role» может покрывать текст сообщения отправителя без роли.
- [inference] Слабая, но дешёвая гипотеза для тестера: условие «have a role on the Instagram professional account that owns the app» из Send Messages. Если отправитель-тестер не имеет роли на нашем аккаунте, он формально не «тестер» в смысле этой страницы. Похоже, что фраза относится к тому, кто тестирует отправку, а не к отправителю сообщения.

### Gaps
- Нет таблицы Meta вида «уровень доступа × режим × роль отправителя × роль получателя» для `messages` на Unified Login. Раскрытия фразы «Depends on the requested API and webhook field» не найдено.

## Почему `messaging_seen` приходит, а `messages` нет

### Takeaway
Официального объяснения нет. Прямых отчётов 2025–2026 с этой же картиной на настоящих событиях не найдено.

### Cited Findings
- [Meta official] Определение: «A notification is sent when a message has been read by the recipient» — [Instagram Messaging webhooks](https://developers.facebook.com/documentation/business-messaging/instagram-messaging/webhooks)
- [Meta official] Для обоих полей одно и то же разрешение — [Webhook fields](https://developers.facebook.com/documentation/instagram-platform/webhooks/fields)
- [third-party, форум Meta, дата на странице только «около 2 лет назад»] Похожее название, но другой случай: тестовые события из панели, Development, без Advanced Access; тест `messaging_seen` приходит, тест `messages` нет. Отмеченный ответ (не сотрудник Meta) про другую проблему: «This problem is in Instagram.» Сам автор возражает: «aren't we having opposite issues?» Решения нет. — [thread 811105494307214](https://developers.secure.facebook.com/community/threads/811105494307214)
- [Meta official] Вебхуки не помечают сообщение прочитанным: «Webhooks notifications or messages delivered via the API will not be considered as Read in the Instagram app inbox.» — [Send Messages](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-instagram-login/messaging-api)

### Inferences
- [inference] Событие без текста не несёт содержимого сообщения, а `messages` несёт. Это согласуется с разграничением Messenger-страницы по «data owned or managed by people who do not have a role». Подтверждения Meta нет.
- [inference] Приход такого события показывает, что адрес, подпись, подписка и аккаунт исправны: дело в фильтре по типу события или ошибке Meta.
- [inference] То, что это именно `messaging_seen`, пока предположение заказчика; журнал имён полей должен его подтвердить, а отправитель и `recipient.id` покажут, чьё прочтение пришло.

### Gaps
- Отчётов о том, что починило именно картину «seen есть, messages нет», не найдено. Ветка Meta с похожим названием решения не содержит.

## Меняет ли доставку профессиональный отправитель или отправитель, подключённый к тому же приложению

### Takeaway
Никакой формулировки Meta и ни одного подтверждённого отчёта нет. Документация условий на тип отправителя не ставит.

### Cited Findings
- [Meta official] «Meta can send you a notification when a customer sends your Instagram Professional account a message.» — [Instagram Messaging webhooks](https://developers.facebook.com/documentation/business-messaging/instagram-messaging/webhooks)
- [Meta official] Self Messaging: при сообщении самому себе «an echo webhook is triggered, including the Instagram-scoped ID of the account», поле `is_self` равно `true`. Доступность: «The feature is available for IG business users onboarded through either of these flows.» — перечислены Instagram Login и Facebook Login, Unified Login нет. Требует `instagram_business_basic` и `instagram_business_manage_messages`; перечислены и Advanced, и Standard Access. — [Self Messaging](https://developers.facebook.com/documentation/instagram-platform/self-messaging)
- [third-party, 2026-10-17, GitHub] Проверка «a Professional account with the messaging webhook eligibility Meta requires» лишь записана как непроверенный следующий шаг. — [SweepOS #27](https://github.com/SweepAILLC/SweepOS-backend/issues/27)

### Inferences
- [inference] Self Messaging на Unified Login официально не описан, и его разрешения называются иначе, поэтому как проверка нашей связки он ненадёжен.
- [inference] Дешёвый опыт: написать с профессионального аккаунта, подключённого к приложению; отрицательный результат ничего не докажет, положительный покажет зависимость от отправителя.

### Gaps
- Отчётов о сравнении доставки от личного и профессионального отправителя, а также от отправителя, подключённого к тому же приложению, не найдено.

## Обязательна ли Business Verification для App Review на `instagram_manage_messages`

### Takeaway
Для получения Advanced Access — да, и это сказано прямо. Блокирует ли панель саму отправку без верификации, в текстах Meta сказано мягко («may be prompted»); отчётов о том, что неверифицированная компания прошла, не найдено.

### Cited Findings
- [Meta official] «This access level requires App Review and Business Verification.» и «You must complete Business Verification if your app requires Advanced Access; if your app will be used by app users who do not have a Role on the app itself, or a Role in a Business that has claimed the app.» — [Overview](https://developers.facebook.com/documentation/instagram-platform/overview)
- [Meta official] Business Verification «is required for all apps making requests for Advanced Access» — [Permissions](https://developers.facebook.com/docs/permissions)
- [Meta official] Русская версия: «Для получения расширенного доступа теперь необходимо пройти проверку компании» — [Access levels](https://developers.facebook.com/docs/graph-api/overview/access-levels)
- [Meta official, 2023-02-01] «мы просим разработчиков подтверждать свои компании, прежде чем запрашивать расширенный уровень доступа» — [блог Meta](https://developers.facebook.com/blog/post/2023/02/01/developer-platform-requiring-business-verification-for-advanced-access/)
- [Meta official] В процессе подачи: «After selecting your permissions and features, you may be prompted to complete business verification»; шаг 2: «If your business verification status has already been approved, you may be prompted to answer data handling questions.»; «Some permissions will also require access verification before you can apply for them.» — [Submission guide](https://developers.facebook.com/documentation/resp-plat-initiatives/individual-processes/app-review/submission-guide.md)
- [Meta official] Business Verification: если приложением пользуются только люди с ролью, «do not need to complete verification». — [Business verification](https://developers.facebook.com/documentation/development/release/business-verification)
- [third-party, 2026-10-01, GitHub, со слов владельца] «Unverified» в портфолио, access verification «blocked pending business verification», Insights Advanced Access «disabled behind verification», заявка не подана. Это косвенное подтверждение: речь не об `instagram_manage_messages`. — [CG-Dynamics #591](https://github.com/CGProductionHouse/CG-Dynamics/issues/591)
- [third-party, примерно июль 2026 (дата по пути изображения), продавец услуг] Среди причин отказа: запрос Advanced Access до завершения Business Verification. — [singhamandeep playbook](https://singhamandeep.com/instagram-dm-app-review-playbook/)

### Inferences
- [inference] Практически верификацию надо начать до подачи: без неё шаг data handling, судя по условию в тексте Meta, может не открыться, а Advanced Access формально не выдаётся.

### Gaps
- Не найдено ни одного прямого отчёта о том, что неверифицированная компания прошла App Review на `instagram_manage_messages`, и ни одного точного текста панели при блокировке для этого разрешения. Точно узнать можно только в App Review → Requests нашего приложения.

## Что должна содержать заявка, сроки, отказы, нужна ли публикация

### Takeaway
Нужны видео на каждое разрешение (показ входа и согласия; отправка сообщения и его появление в Instagram), инструкции для проверяющих, настройки приложения и успешный вызов API за последние 30 дней. Публикация для подачи не требуется, Live включается после одобрения. Срок Meta — неделя, отчёты 2026 — до трёх недель и более. Исключения для одного своего аккаунта не найдено.

### Cited Findings
**Состав**
- [Meta official] Unified Login: «Open Complete App Review, select Go to app review, and request Advanced Access.» — [Get started](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-unified-login/get-started)
- [Meta official] «To request Advanced Access to certain permissions, you need to make at least 1 successful API call»; настройки приложения (пересказ): иконка 1024x1024, Privacy Policy URL, App Category, Business Email; на каждое разрешение: описание, screencast, согласие с allowed usage, зависимые разрешения. — [App Review for Instagram](https://developers.facebook.com/documentation/instagram-platform/app-review)
- [Meta official] Вызов должен быть «made within 30 days of submitting for App Review»; данные появляются «within 2 days of your successful API call». — [Submission guide](https://developers.facebook.com/documentation/resp-plat-initiatives/individual-processes/app-review/submission-guide.md)
- [Meta official] `instagram_manage_messages`, описание случая: «Explain the messaging functionality your app offers to business customers who are onboarded onto the platform,» и далее «and describe how they perform these functions.» Screencast (пересказ): показать отправку сообщения приложением и получение его во входящих Instagram; записью, не скриншотами. — [Permissions](https://developers.facebook.com/docs/permissions)
- [Meta official] `instagram_basic`: «Include the specific Professional Instagram Account profile information your use case will require.» Screencast (пересказ): показать вход, включая выбор Instagram-аккаунта. — [Permissions](https://developers.facebook.com/docs/permissions)

**Правила видео и доступ проверяющих**
- [Meta official] «Upload a screencast showing the end-to-end user experience for that specific permission or feature.»; «Verify that the login button or link is visible in your app and screencast, and adheres to our brand guidelines»; «detailed step-by-step instructions for Meta reviewers to log in and test your app». — [App Review for Instagram](https://developers.facebook.com/documentation/instagram-platform/app-review)
- [Meta official] 1080p или выше, «Record only what we need to see.», «Omit audio; our reviewers will not listen to it.», «Do not include your personal Meta Technologies app account's credentials.» — [Submission guide](https://developers.facebook.com/documentation/resp-plat-initiatives/individual-processes/app-review/submission-guide.md)

**Вход для одного своего аккаунта**
- [Meta official] Исключение Private apps: «If reviewers are unable to test your app because it is behind a private intranet, has no user interface, or has not implemented Facebook Login for Business, you can request approval only for the following permissions:» `instagram_basic`, `instagram_manage_comments`. — [Overview](https://developers.facebook.com/documentation/instagram-platform/overview)

**Публикация**
- [Meta official] «Your app must be publicly available or you must provide instructions on how to access it.»; Live рекомендуется только после завершения App Review. — [Submission guide](https://developers.facebook.com/documentation/resp-plat-initiatives/individual-processes/app-review/submission-guide.md)
- [Meta official] «You must switch your app to Live mode before it can request App Review approved permissions.» — [Publish](https://developers.facebook.com/documentation/development/release)

**Сроки**
- [Meta official] «receive a decision within a week» — [Submission guide](https://developers.facebook.com/documentation/resp-plat-initiatives/individual-processes/app-review/submission-guide.md)
- [third-party, примерно июль 2026, продавец] Одобрение на 22-й день без вопросов; обещанный срок «10–20 days (less or more)». — [singhamandeep playbook](https://singhamandeep.com/instagram-dm-app-review-playbook/)
- [third-party, GitHub, запись 2026-10-31] Заявка от 2026-10-24 (другие разрешения, Pages/Ads) спустя 7 дней «Review in progress»; access verification тоже всё ещё «In review», оценка Meta в 5 рабочих дней прошла. — [adbrain #517](https://github.com/vanshulgoyal101/adbrain/issues/517)
- [third-party, 2026-10-16, GitHub, комментарии] Разрешение на комментарии одобрено после одной-двух отказов. — [issue #33](https://github.com/im-anishraj/instagram-comment-to-dm/issues/33)

**Отказы**
- [Meta official] «Any requested permission or feature missing a screen recording will not be approved.»; описания: «Do not copy and paste.» — [Submission guide](https://developers.facebook.com/documentation/resp-plat-initiatives/individual-processes/app-review/submission-guide.md)
- [third-party, примерно июль 2026, продавец] Видео без живого сообщения, неполные privacy/terms/data-deletion, неработающий доступ проверяющих, изменения во время проверки. — [singhamandeep playbook](https://singhamandeep.com/instagram-dm-app-review-playbook/)
- [third-party, 2026-10-16] Совет по комментариям: проверяющему важно видеть экран входа Meta с разрешением и названием приложения. — [issue #33](https://github.com/im-anishraj/instagram-comment-to-dm/issues/33)

### Inferences
- [inference] Исключение Private apps на `instagram_manage_messages` не распространяется: разрешения нет в списке. Значит, вход через Unified Login (Facebook Login for Business) надо показать в видео, даже если подключён один аккаунт.
- [inference] Видео требует настоящего обмена в обе стороны; входящее можно показать через Conversations API и наш интерфейс, если вебхуки не работают, но Meta не уточняет, примут ли это; продавец называет отсутствие живого сообщения причиной отказа.
- [inference] Если приложение сейчас Published, это не мешает подаче, но правила Meta советуют Live только после одобрения; проверять, не теряют ли доступ люди с ролью, придётся на практике.

### Gaps
- Страница App Review написана для Instagram Login и строки про Unified Login не содержит; отдельного описания заявки для Unified Login не найдено.
- Прямых отчётов о сроках проверки именно `instagram_manage_messages` за 2026 год от разработчиков, а не от продавцов, не найдено.

## Доступен ли Human Agent без Business Verification

### Takeaway
Нет: на официальной странице прямо сказано, что функция доступна только с верификацией, и также нужна App Review.

### Cited Findings
- [Meta official] «This permission or feature is only available with business verification.» и «This permission or feature requires successful completion of the App Review process before your app can access live data.» Также: «You may also need to sign additional contracts before your app can access data.» Instagram на странице не упомянут. — [Human Agent](https://developers.facebook.com/docs/features-reference/human-agent)
- [Meta official] Для Instagram окно существует: «your app can tag the response to use the separate 7-day Human Agent window.» — [Send Messages](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-instagram-login/messaging-api)
- [third-party, 2026-07-02, обновлено 2026-09-10] Нужна завершённая верификация и уже работающая интеграция; функция одобряется в том же потоке App Review, что и разрешения. — [saurabhdhar](https://www.saurabhdhar.com/blog/human-agent-permission-meta-app-review)

### Gaps
- Отчётов о выдаче Human Agent неверифицированной компании не найдено; прямой формулировки Meta про Unified Login тоже нет.

## Advanced Access для приложения только своей компании; что даёт пропуск проверки

### Takeaway
Фразу панели про «direct developer building only for your own businesses» ни на одной открытой странице Meta для Instagram найти не удалось. Пропуск проверки оставляет приложение на Standard Access: этого по Overview «достаточно», но наши данные показывают, что входящие `messages` при этом не приходят.

### Cited Findings
- [Meta official] Таблица App Review: своё приложение — Standard Access — Not required. — [App Review for Instagram](https://developers.facebook.com/documentation/instagram-platform/app-review)
- [Meta official] «If your app only serves your Instagram professional account or an account you manage, … Standard Access is all your app needs.» — [Overview](https://developers.facebook.com/documentation/instagram-platform/overview)
- [Meta official, другой продукт] Единственная найденная близкая формулировка, про WhatsApp: «if you are using the API for yourself as a Direct Developer, you do not need Advanced access or app review.» — [WhatsApp Embedded Signup App Review](https://developers.secure.facebook.com/docs/whatsapp/embedded-signup/app-review)
- [Meta official] Advanced Access определяется через чужие аккаунты («that you don't own or manage») и пользователей без роли; отдельного пути Advanced Access для своей компании не описано. — [Overview](https://developers.facebook.com/documentation/instagram-platform/overview)
- [third-party, 2026-10-30, GitHub, со слов команды] «App Review is not required for an app used only by the business that owns/manages it.» — это цитирование документации, опыта доставки нет; `can_submit=true` авторы советуют не считать необходимостью подавать. — [ishikeit #169](https://github.com/ishinaillab/ishikeit/issues/169)
- [third-party, 2026-10-29, GitHub, вопрос без проверки] Подача на Advanced Access по «own business» пути упомянута как предположение. — [social-kit #25](https://github.com/eukosh/social-kit/issues/25)

### Inferences
- [inference] Пропуск проверки даёт работу со Standard Access: тестирование с людьми, имеющими роль, и (по нашим данным) Conversations API и ответы. Не даёт Advanced Access и, судя по нашим наблюдениям и ветке 2029428894384878, не даёт доставки настоящих `messages`.
- [inference] Ничто в документации не мешает заявке на Advanced Access для одного своего аккаунта, но описание случая должно честно называть бизнес, а заявка всё равно требует верификации.
- [inference] Обещание панели, что шаг можно пропустить, относится к разрешению работать без App Review, а не к обещанию доставки вебхуков; Meta нигде не утверждает обратного.

### Gaps
- Текст панели нигде не опубликован; что именно она включает и выключает при пропуске, снаружи не проверить.
- Отчётов о заявке на Advanced Access для одного собственного аккаунта и её результате не найдено.
- Требования для «direct developer» в Instagram отдельно от Tech Provider Meta не описывает, кроме строки в таблице App Review.
