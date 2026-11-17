# Как продукты с большим потоком Instagram Direct живут с лимитами Meta (состояние на ноябрь 2026)

Все страницы открыты 2026-11-09, если не указано иное. Метки: [Meta official], [vendor docs], [open source code], [third-party], [inference]. Цитаты со страниц вендоров и Meta короткие: страницы читались через инструмент, который пересказывает их и отдаёт только небольшие фрагменты. Код Chatwoot прочитан напрямую. Страницы, которые не открылись, вынесены в Gaps и как факты не используются.

## 1. Как платформы получают и отправляют сообщения: только вебхуки, сверка, хранение истории

### Takeaway
Единственная платформа, у которой можно проверить реализацию, Chatwoot, работает только на вебхуках, без опроса и без сверки, и за это платит потерянными сообщениями (открытые issue 2026 года). Остальные вендоры архитектуру не описывают. Meta прямо рекомендует вебхуки и прямо говорит, что историю событий надо хранить у себя.

### Cited Findings

**Meta: правила приёма**
- [Meta official] «We strongly recommend using webhooks to receive notifications about your app users' media objects or messages» и «Using webhooks will reduce the number of needed API calls made by your app» — [Instagram Platform overview](https://developers.facebook.com/documentation/instagram-platform/overview).
- [Meta official] Повторы доставки: «we will retry immediately, then try a few more times with decreasing frequency over the next 36 hours»; «Unacknowledged responses will be dropped after 36 hours»; «Your server should handle deduplication in these cases» — [Set up Instagram Webhooks](https://developers.facebook.com/documentation/instagram-platform/webhooks/setup).
- [Meta official] Пакеты: «aggregated and sent in a batch with a maximum of 1000 updates», при этом «batching cannot be guaranteed». Ответ сервера: «200 OK HTTPS», причём успех надо вернуть до медленной работы («returns a success response before it starts slow work»). Гарантий порядка событий страница не даёт — там же.
- [Meta official] «Webhooks do not provide a historical notification store», нужно «retain the event data required by your product»; конечная точка обязана «handle duplicate deliveries» — [Instagram webhooks](https://developers.facebook.com/docs/instagram-platform/webhooks).
- [Meta official] Глубина сверки ограничена: «you can only get details about the 20 most recent messages in the conversation»; более старое сообщение отдаёт ошибку «has been deleted»; «Queries to the /<CONVERSATION_ID> endpoint will return all message IDs». Беседы в папке Requests, неактивные 30 дней, в API не возвращаются — [Conversations API](https://developers.facebook.com/docs/instagram-platform/instagram-api-with-instagram-login/conversations-api).

**Chatwoot (ветка develop, коммит d262508 от 2026-11-09) [open source code]**
- Приём: `Webhooks::InstagramController#events` проверяет подпись (`verify_meta_signature!`), ставит задачу в очередь и сразу отвечает `render json: :ok` — [instagram_controller.rb](https://github.com/chatwoot/chatwoot/blob/develop/app/controllers/webhooks/instagram_controller.rb).
- Гонка эха: события `is_echo` откладываются на 2 секунды, комментарий в коде: «Add delay to prevent race condition where echo arrives before send message API completes» — там же.
- Порядок и блокировки: `InstagramEventsJob` берёт мьютекс на пару отправитель + аккаунт с TTL 3 секунды, до 3 повторов при конфликте, затем обработка без блокировки, чтобы не потерять вебхук. Комментарий: «ActiveJob retries are not FIFO, so a longer retry window does not preserve message order» — [instagram_events_job.rb](https://github.com/chatwoot/chatwoot/blob/develop/app/jobs/webhooks/instagram_events_job.rb).
- Дедупликация: перед созданием сообщения `return if message_already_exists?`; комментарий: «Duplicate webhook events may be sent for the same message» — [base_message_builder.rb](https://github.com/chatwoot/chatwoot/blob/develop/app/builders/messages/instagram/base_message_builder.rb).
- Подписка: только `messages message_reactions messaging_seen` — [channel/instagram.rb](https://github.com/chatwoot/chatwoot/blob/develop/app/models/channel/instagram.rb).
- Опроса нет: в каталогах `app/services/instagram`, `app/builders/messages/instagram` и в модели канала нет обращений к Conversations API. GET-запросы к Graph API идут только за профилем отправителя, деталями поста/сторис и токеном — [app/services/instagram](https://github.com/chatwoot/chatwoot/tree/develop/app/services/instagram).
- Отправка: `SendReplyJob` в очереди `:high`, один `HTTParty.post` на `graph.instagram.com/{версия}/{instagram_id}/messages`, версия по умолчанию `v22.0`. Вложения и текст уходят отдельными запросами — [send_on_instagram_service.rb](https://github.com/chatwoot/chatwoot/blob/develop/app/services/instagram/send_on_instagram_service.rb), [send_reply_job.rb](https://github.com/chatwoot/chatwoot/blob/develop/app/jobs/send_reply_job.rb).
- Цена «только вебхуков»: issue [#14584](https://github.com/chatwoot/chatwoot/issues/14584) (2026-05-27, открыт): сообщения одних пользователей не доходят, «no webhook event is received by Chatwoot», поведение постоянное для конкретного пользователя; в сентябре 2026 другой участник пишет о том же для диалогов из рекламы. Issue [#16539](https://github.com/chatwoot/chatwoot/issues/16539) (2026-11-04, открыт): сообщение есть в Direct, но нет в Chatwoot; задача эха завершилась до появления контакта, и авторы спрашивают, есть ли «a supported way to recover the missing message». Issue [#15664](https://github.com/chatwoot/chatwoot/issues/15664) (2026-09-03): неудачная загрузка вложения молча теряет всё входящее сообщение (прочитан только заголовок).

**Другие вендоры [vendor docs]**
- respond.io: Instagram не присылает событие на запросы сообщений, поэтому совет «Change your privacy settings to make sure all chats go directly to your Inbox» — [Instagram Overview](https://respond.io/help/instagram/instagram-overview). Об импорте истории страница молчит.
- Sunshine Conversations (Zendesk): статусы доставки приходят вебхуками `conversation:message:delivery:channel/user/failure`; про историю и лимиты ничего — [Instagram guide](https://docs.smooch.io/guide/instagram/) (без даты).
- Intercom: про приём и историю API ничего; новое сообщение через 5 и более дней после закрытия создаёт новую беседу; лимит 1000 символов на сообщение из инбокса — [Connect your Instagram channel](https://www.intercom.com/help/en/articles/6139045-connect-your-instagram-channel) (обновлено 2026-07-09).
- Wazzup: окно 7 дней, «Каждое входящее от клиента сообщение продлевает диалоговое окно еще на 7 дней»; про приём, историю и лимиты ничего — [Переписка в Instagram](https://wazzup24.ru/help/how-to-use/kommentarii-v-instagram/) (без даты).

### Inferences
- [inference] Схема для копирования: вебхук проверяет подпись, пишет сырое событие в свою таблицу с уникальным ключом по `mid` и отвечает 200; дальше очередь. Это снимает повторы Meta за 36 часов и одновременно даёт «историю», которой у Meta нет.
- [inference] Очередь ответов лучше делать последовательной на диалог. Chatwoot отказался от порядка («not FIFO»), но у него оператор, а у бота ответ зависит от предыдущих сообщений.
- [inference] Точечная сверка полезна именно потому, что реальные потери есть (#14584, #16539). Разумный вариант: при активном диалоге или после сбоя запросить последние сообщения одной беседы, а не обходить все беседы. Ограничение: только 20 последних сообщений с деталями.
- [inference] Эхо надо связывать с исходящим сообщением через сохранённый `message_id`, с учётом того, что эхо может прийти раньше ответа Send API (комментарий Chatwoot).

### Gaps
- Инженерных описаний приёма и сверки у respond.io, ManyChat, Zendesk, Intercom, Freshchat, Sinch, SendPulse, Wazzup, Umnico не найдено. Есть ли у них сверка, неизвестно.
- Freshchat: [статья об Instagram](https://crmsupport.freshworks.com/en/support/solutions/articles/50000004435-instagram-integration-for-freshchat) редиректит на логин, не прочитана.
- Twilio: документа по Instagram не найдено.

## 2. Какие лимиты вендоры публикуют клиентам и как говорят об обработке лимитов Meta

### Takeaway
Числа лимитов Meta вендоры почти не публикуют: respond.io ссылается на Meta, Intercom, Zendesk и Wazzup молчат. О пейсинге говорят ManyChat и Inrō, причём заявленный Inrō и SendPulse предел «200 в час» в таблице Meta не значится. Чтение `x-app-usage` / `x-business-use-case-usage` ни один вендор не описывает, и в коде Chatwoot его нет.

### Cited Findings

**Официальные лимиты Meta (база для сравнения) [Meta official]**
- Instagram API with Instagram Login: Send API 100 вызовов/с на аккаунт для текста, ссылок, реакций, стикеров; 10/с для аудио и видео; Conversations API 2/с; Private Replies 750/час для постов и Reels, 100/с для Live. «counted against the number of calls your app can make per Instagram professional account and the API used» — [Instagram Platform overview](https://developers.facebook.com/documentation/instagram-platform/overview).
- Страница Messenger Platform для Instagram: Send API 300 вызовов/с на аккаунт, аудио и видео 10/с, Conversations 2/с, Private Replies 750/час и 100/с для Live — [Messenger Platform rate limits](https://developers.facebook.com/documentation/business-messaging/messenger-platform/overview/rate-limiting).
- Рост до 300: 2024-10-08, «300 (up from 100) calls per second per Instagram professional account»; записей об изменении лимитов Instagram за 2025–2026 в этом changelog нет — [Messenger changelog](https://developers.facebook.com/docs/messenger-platform/changelog/).
- Обзор указывает, что счётчик BUC ведётся на пару приложение + пользователь, формула 4800 × показы за 24 часа. При этом Graph API уточняет: «Calls to the Instagram Platform endpoints, excluding messaging» — сообщения в эту формулу не входят — [Graph API Rate Limiting](https://developers.facebook.com/docs/graph-api/overview/rate-limiting), [overview](https://developers.facebook.com/documentation/instagram-platform/overview).
- Заголовок `X-Business-Use-Case-Usage`: может содержать до 32 объектов; регулировка может начаться, когда `total_cputime` или `total_time` доходит до 100; `estimated_time_to_regain_access` в минутах — [Graph API Rate Limiting](https://developers.facebook.com/docs/graph-api/overview/rate-limiting). Там же в русской версии Private Replies для постов указаны как 750 вызовов в секунду, а английская и другие страницы говорят о 750 в час; это ошибка перевода страницы.

**Вендоры**
- [vendor docs] ManyChat, сотрудник Cansu, 2026-06-04: «Manychat does have a throttling mechanism in place precisely for viral posts», приложение «spaces them out to stay within Meta's rate limits»; «Manychat caps Comment Triggers at 12 requests per 60 seconds»; называет «750 private reply API calls per hour» — [ManyChat Community](https://community.manychat.com/general-q-a-43/instagram-business-account-disabled-due-to-automation-10161). Форум, но ответ от сотрудника. Сказано только про комментарии.
- [vendor docs] respond.io: общее определение лимита и ссылка на Meta, своего числа нет — [Instagram Overview](https://respond.io/help/instagram/instagram-overview). Рассылки в Instagram не поддерживаются: «Email, Instagram, Google Business Messages, WeChat and Website Chat do not support broadcasts» — [Simple Broadcast](https://respond.io/help/broadcasts/sending-a-simple-broadcast).
- [vendor docs] Окна: Intercom 7 дней для людей и 24 часа для ботов — [Intercom](https://www.intercom.com/help/en/articles/6139045-connect-your-instagram-channel). respond.io: после 24 часов сообщения идут с `HUMAN_AGENT`, после 7 дней отправка запрещена — [respond.io](https://respond.io/help/instagram/instagram-overview). Sunshine: тег human agent применяется к ответам с 24 часов до 7 дней — [Sunshine](https://docs.smooch.io/guide/instagram/).
- [open source code] Chatwoot не читает лимитные заголовки, не делает backoff и не имеет специальной ветки для кодов 4/613/80002. Единственный особый код при отправке: 190 → `channel.authorization_error!`. Любая другая ошибка: запись в лог, сообщение становится `failed`, повтора нет — [base_send_service.rb](https://github.com/chatwoot/chatwoot/blob/develop/app/services/instagram/base_send_service.rb). `grep` по `rate.?limit|throttl|x-app-usage|x-business|613|80002` в коде Instagram дал ноль совпадений.
- [vendor docs] Inrō: «up to 200 automated DMs per hour, per account», при превышении «queues the rest and keeps sending as the hour resets»; кампании идут партиями по 1000 контактов; при замедлении со стороны Instagram сообщения помечаются «Paused by Instagram», и после снятия отправляются те, что не старше 24 часов, а более старые отменяются — [Inrō help](https://help.inro.social/en/articles/15632344-my-messages-aren-t-sending-rate-limits-what-to-do) (без даты, «Updated over 3 weeks ago»).
- [vendor docs] SendPulse в блоге: «hard-limited to 200 per hour per account», со ссылкой на обзор Instagram Platform — [SendPulse, 2026-05-05](https://sendpulse.com/blog/instagram-automation). В таблице лимитов этого обзора (см. выше) предела 200 в час нет.
- [third-party] «The "200 DMs per hour" figure quoted on many sites is not in Meta's messaging docs» — [SuperProfile, 2026-11-06](https://superprofile.bio/guides/instagram-dm-limits). Согласуется с нашим чтением таблицы Meta.
- [third-party] Inrō утверждает, что Meta снизила лимит с 5000 до 200 в октябре 2024. Официальный changelog за 2024-10-08 говорит обратное: повышение 100 → 300 вызовов/с.

### Inferences
- [inference] 100 и 300 вызовов/с, скорее всего, относятся к разным путям: 100 к Instagram Login (`graph.instagram.com`, это страница Instagram Platform), 300 к Messenger API for Instagram (Facebook Login, страница и changelog Messenger Platform). Прямой фразы Meta об этом не найдено. Закладываться стоит на 100.
- [inference] Предел «200 в час» лучше считать пользовательским порогом, а не правилом Meta. Для бота реактивных ответов при сотнях диалогов в день (например, 300 диалогов × 10 сообщений = 3000 в день, в пиковый час условно 20% = 600/час, это 0,17/с) запас до 100/с огромный. Но если 200/час окажется реальным антиспам-порогом, такой пик его превысит. Поэтому нужен настраиваемый предел на аккаунт и журнал скорости, чтобы увидеть порог, если он сработает.
- [inference] Можно взять у Inrō правило для очереди: при блокировке сообщения старше окна не досылать, а отменять. Для бота окно 24 часа это и так требует.

### Gaps
- Sinch: [статья о TPS](https://support.sinch.com/hc/en-us/articles/52843580905363-What-number-of-Transactions-Per-Second-TPS-is-supported-by-the-Sinch-Instagram-service) вернула 403. В выдаче поиска было видно «Facebook supports 5 TPS» и дата июнь 2026, но страница не прочитана, число не подтверждено.
- Wazzup: [API отправки](https://wazzup24.com/help/api-ru/otpravka-soobshhenij/) вернул 403. Umnico: числовых лимитов нет, страница [тарифов](https://umnico.com/payment/) заявляет только «UNLIMITED amount of messages, comments, files & traffic». SendPulse: [раздел знаний](https://sendpulse.com/knowledge-base/chatbot/instagram) содержит только оглавление.
- ManyChat [troubleshooting](https://help.manychat.com/hc/en-us/articles/14281308423452-Instagram-automation-troubleshooting) вернул 403.
- Лимит очередей и драйна в цифрах никто не публикует.
- CreatorFlow и KeyAPI упоминают 200/час только в выдаче поиска; не открывались.

## 3. Инциденты с лимитами, коды 4 / 613, длительность блокировок

### Takeaway
Официально Meta даёт только «пауза, пока запросов не станет меньше лимита» и поле `estimated_time_to_regain_access` в минутах. Измеренных сроков блокировок для Direct не найдено; есть один эпизод на ~14 часов (не про Direct) и неподтверждённые оценки вендоров. Важно различать лимит вызовов и антиспам-ограничение: второе ожиданием не лечится.

### Cited Findings
- [Meta official] Таблица кодов Messenger Platform: `4` «Application request limit reached», действие «Pause requests until current requests drop below the limit»; `613 – 2534040` «Calls to this api have exceeded the rate limit», действие «Pause API calls and try again later»; `10 – 1893063` «You are temporarily restricted from sending messages» (нарушение Messaging Policies); `100 – 2534029` «The business has been blocked from sending messages via the IG Messaging API» (устранить нарушения); `10 – 2534022` отправка вне окна; `190` токен — [Common Error Codes](https://developers.facebook.com/docs/messenger-platform/error-codes).
- [Meta official] 80002 — ошибка BUC Instagram, 80006 — BUC Messenger, 17 — лимит пользователя, 32 — Pages, 613 — пользовательский лимит — [Graph API Rate Limiting](https://developers.facebook.com/docs/graph-api/overview/rate-limiting).
- [Meta official] «If a Page hits the high-volume limit, API calls to get all conversations fail»; запросы по одной беседе продолжают работать — [Messenger Platform rate limits](https://developers.facebook.com/documentation/business-messaging/messenger-platform/overview/rate-limiting).
- [third-party] Форум разработчиков Meta, `(#4) Application request limit reached`, при этом в кабинете «100% Remaining»; участник пишет «we can't collect data since 14hours», другой «We are seeing the same thing»; ответа Meta нет; заведён баг; дата «Dec/15», год не показан — [тред](https://developers.facebook.com/community/threads/397753551473948/). Это сбор данных, не Direct, и похоже на массовый сбой.
- [third-party] Автор бота публикации: код 4, подкод 2207051, `is_transient: false` при `x-app-usage` 0%; вывод: это ограничение поведения, а не лимит, и `is_transient: false` значит, что ждать бесполезно; 13 публикаций за час; ретраи дали 12 дублей — [DEV, «Jun 19», год не показан](https://dev.to/justjinoit/instagram-graph-api-lies-to-you-3-things-that-broke-my-automation-12n2). Про публикацию, не про сообщения.
- [third-party] ManyChat, 2026-07-19: рассылка в Instagram на 23 контакта не запускается с текстом «Mass sendings within 24 hour are limited by Meta, avoid restrictions by using Instagram DM List»; ответ участника форума (не сотрудника) называет это «a gate on the feature» и говорит «Nothing to wait for»; не подтверждено ManyChat — [тред](https://community.manychat.com/general-q-a-43/instagram-broadcast-blocked-mass-sendings-within-24-hour-are-limited-by-meta-even-for-23-contacts-10575).
- [third-party] InstantDM: блокировки действий «24–72 hours», отдых 24–48 часов, половина объёма первую неделю; источник чисел «aggregate testing data from Meta Business Partners», без данных и выборки; там же заявления «zero risk» — [InstantDM](https://instantdm.com/guides/instagram-ai-agent-rate-limits-safety) (без даты, 2026). Как факт не использовать.

### Inferences
- [inference] Классификация ошибок на отправке: (a) 4, 613, 80002 и `is_transient: true` — пауза аккаунта и backoff с учётом `estimated_time_to_regain_access`, если заголовок есть; (b) 10/1893063, 100/2534029, 4/2207051 с `is_transient: false` — остановить отправку на аккаунт и позвать человека; (c) окно 10/2534022 — не повторять; (d) 190 — пометить канал требующим повторной авторизации, как Chatwoot.
- [inference] Повторы делать только при наличии идемпотентности или проверки по эху: случай с дублями на DEV показывает, что запрос с ошибкой мог выполниться.
- [inference] Отдельный паузный флаг на аккаунт, а не глобальный: лимиты считаются на аккаунт.

### Gaps
- Официальных сроков снятия блокировок по коду 4/613 для Send API нет; измеренных данных не найдено.
- Публичных постмортемов вендоров об инцидентах Instagram Send API не найдено.

## 4. Опубликованные измерения реальной пропускной способности Send API

### Takeaway
Измерений не найдено. Есть только документированные потолки Meta и самоограничения вендоров; ни одного теста с методикой на аккаунт или на приложение.

### Cited Findings
- [Meta official] Потолки на аккаунт: 100/с (Instagram Platform overview), 300/с (Messenger Platform). Лимита на приложение для сообщений на этих страницах нет, счёт на аккаунт и API — [overview](https://developers.facebook.com/documentation/instagram-platform/overview), [Messenger](https://developers.facebook.com/documentation/business-messaging/messenger-platform/overview/rate-limiting).
- [vendor docs] Самоограничения: ManyChat 12 триггеров комментариев за 60 секунд — [ManyChat](https://community.manychat.com/general-q-a-43/instagram-business-account-disabled-due-to-automation-10161). Inrō 200/час и партии по 1000 — [Inrō](https://help.inro.social/en/articles/15632344-my-messages-aren-t-sending-rate-limits-what-to-do).
- [third-party] InstantDM: около 50 DM/час на комментарии, зависимость от возраста аккаунта (15/30/50/80), без методики — [InstantDM](https://instantdm.com/guides/instagram-ai-agent-rate-limits-safety). Сам текст арифметически противоречив (1 сообщение/с на беседу приравнено к 3600/час на все беседы).
- [third-party] Обзор bundle.social (2026-08-23) сверяется с документацией Meta и даёт те же числа, собственных замеров длительности блокировок и `x-app-usage` нет — [bundle.social](https://bundle.social/blog/instagram-api-rate-limits).

### Inferences
- [inference] Свои измерения придётся снимать самим: логировать задержку Send API, коды ошибок и заголовки использования с первого дня. При наших объёмах потолок вызовов/с не будет ограничением, риск лежит в поведенческих фильтрах.

### Gaps
- Нет данных по реальному насыщению 100/с или 300/с. Нет данных, срабатывает ли лимит на приложение при большом числе аккаунтов.

## 5. Опрос Conversations API в продакшене: практика или плохая практика

### Takeaway
Прямо «запрещено» Meta не пишет, но рекомендует вебхуки и задаёт лимит 2/с на аккаунт. Опроса как основного механизма в продукте не найдено; Chatwoot его не делает. Есть один открытый исследовательский issue, называющий опрос технически возможным, и ни одного свидетельства из первых рук о блокировке именно за опрос.

### Cited Findings
- [Meta official] Рекомендация вебхуков и снижение числа вызовов — [overview](https://developers.facebook.com/documentation/instagram-platform/overview). Слова «polling» на этой странице нет.
- [Meta official] Conversations API: 2 вызова/с на аккаунт — [overview](https://developers.facebook.com/documentation/instagram-platform/overview). Детали только 20 последних сообщений; страница не сравнивает вебхуки и опрос и указывает сервер вебхуков как необходимый компонент — [Conversations API](https://developers.facebook.com/docs/instagram-platform/instagram-api-with-instagram-login/conversations-api).
- [Meta official] При высоком объёме падают именно запросы всего списка бесед, а не одной беседы — [Messenger Platform rate limits](https://developers.facebook.com/documentation/business-messaging/messenger-platform/overview/rate-limiting). Страница говорит про Page; применимость к Instagram — вывод.
- [open source code] Chatwoot не использует Conversations API в коде канала Instagram (см. раздел 1).
- [third-party] eukosh, 2026-10-27, GitHub issue об обработке без вебхуков: «No doc makes a webhook subscription a precondition for the Conversations API or the Send API»; опрос признан возможным для своих аккаунтов; ограничения: 20 сообщений, у беседы нет поля непрочитанности, read receipts только через вебхуки — [social-kit #7](https://github.com/eukosh/social-kit/issues/7). Это исследование по документации, не опыт эксплуатации.

### Inferences
- [inference] Опрос как замена вебхукам не окупается: 2/с на аккаунт дают потолок 7200 вызовов/час, и опрос тратит их впустую, пока ничего не меняется.
- [inference] Допустимый вариант: редкая сверка только активных бесед, по одной, с ограничением скорости сильно ниже 2/с, запуск при сбое вебхуков или по таймеру. Обход всего списка бесед лучше избегать из-за оговорки Meta о high-volume.

### Gaps
- Свидетельств из первых рук о блокировке именно за опрос не найдено. Форумы (Stack Overflow) поиск не отдал, Meta community дал только общие треды про код 4.
- Сверка у коммерческих вендоров не описана, поэтому нельзя сказать, что никто её не делает.

## 6. Меняет ли лимиты посредник (провайдер с Advanced Access), что говорит Meta, сколько стоит

### Takeaway
Отдельного уровня лимитов для провайдера в документации Meta не найдено: счёт идёт на аккаунт и API, поэтому чужое приложение верхнюю границу не поднимает. Meta не советует посредника вместо своего приложения; для своего бизнеса App Review в таблице Meta не требуется. Посредник покупает готовый инбокс и прохождение Review, а не лимиты.

### Cited Findings
- [Meta official] Лимиты считаются на «Instagram professional account and the API used» — [overview](https://developers.facebook.com/documentation/instagram-platform/overview). На странице [Tech Providers](https://developers.secure.facebook.com/docs/development/release/tech-providers/) про лимиты ничего нет.
- [Meta official] Таблица App Review: «My app is only for a business I own or manage» → Standard Access, App Review Not required; «I am a Tech Provider and my app serves multiple businesses» → Advanced Access, App Review Required — [App Review](https://developers.facebook.com/documentation/instagram-platform/app-review).
- [Meta official] Advanced Access нужен, когда «your app serves Instagram professional accounts that you don't own»; требует App Review и Business Verification — [overview](https://developers.facebook.com/documentation/instagram-platform/overview).
- [Meta official] Standard Access: разрешения можно запрашивать «только у тех пользователей, у которых в нем есть роль» — [Access Levels](https://developers.facebook.com/docs/graph-api/overview/access-levels).
- [third-party] Иная трактовка: eukosh пишет, что беседы с посторонними требуют Advanced Access, и цитирует «Apps with Standard Access can only interact with people who have a role on the app»; вопрос он сам помечает для живой проверки — [social-kit #7](https://github.com/eukosh/social-kit/issues/7).
- [Meta official] Tech Provider: компании с законной необходимостью использовать данные других компаний; подтверждение статуса отдельно от App Review; без роли приложения компании не могут использоваться другими компаниями — [Tech Providers](https://developers.secure.facebook.com/docs/development/release/tech-providers/).
- [vendor docs] Цены (2026-11-09):
  - Chatwoot Cloud: Hacker $0 (2 агента, 500 бесед/мес), Startups $19, Business $39, Enterprise $99 за агента в месяц — [pricing](https://www.chatwoot.com/pricing). Self-hosted Community $0, «Free forever»; поддержка $19, Enterprise $99 — [self-hosted](https://www.chatwoot.com/pricing/self-hosted-plans). Канал Instagram есть в коде Community, страница цен об этом не говорит.
  - respond.io: Starter $79, Growth $159, Advanced $279 в месяц при годовой оплате; $99 / $199 / $349 при помесячной; Instagram в плане страницей не подтверждён — [pricing](https://respond.io/pricing).
  - Intercom: Instagram только на планах Advanced или Expert — [Intercom](https://www.intercom.com/help/en/articles/6139045-connect-your-instagram-channel).
  - Wazzup: «от 800 руб в месяц», отдельной цены на Instagram не видно — [pricing](https://wazzup24.ru/pricing/).
  - Umnico: зависит от каналов, срока и операторов, 3 дня бесплатно, чисел на странице нет — [payment](https://umnico.com/payment/).

### Inferences
- [inference] Посредник имеет смысл только чтобы не проходить App Review или не строить инбокс. Лимитов и защиты от поведенческих блокировок это не добавляет: блокируется Instagram-аккаунт клиента, а не приложение провайдера.
- [inference] Чтение таблицы App Review и страницы Access Levels: «роль» относится к тому, кто выдаёт токен приложению (владелец IG-аккаунта), а не к отправителю в Direct. Если так, своё приложение на Standard Access может отвечать незнакомым людям. Трактовка eukosh противоречит этому, и формулировка Meta не однозначна; проверять надо живым сообщением с постороннего аккаунта.
- [inference] Есть плюс своего приложения при множестве аккаунтов: счётчик раздельный и зависит от нас. У посредника тоже счётчик на аккаунт, но очередь, повторы и реакция на ошибки становятся чёрным ящиком (см. открытые issue у Chatwoot и отсутствие описаний у коммерческих вендоров).

### Gaps
- Термин «Business Solution Provider» в открытых страницах Meta по Instagram не встретился; это термин WhatsApp. Страницы Meta с прямым сравнением «своё приложение против провайдера» не найдено.
- Плата Meta за сообщения Instagram: официальной страницы с ценами не найдено. Несколько сторонних сайтов в поисковой выдаче пишут о нулевой плате за сообщения, не открывались.
- ManyChat: [страница цен](https://manychat.com/pricing) вернула 403. В выдаче поиска видно Pro $39/мес или $29/мес при годовой оплате, 2500 Active Contacts, но страница не прочитана. Bird (pay-per-message, около $0,005 за DM) и прайс Umnico на Instagram ($25/мес) тоже только в выдаче поиска.
- Отдельные цены Intercom и SendPulse не проверялись.
