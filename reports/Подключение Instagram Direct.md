# Instagram Direct: подключаем через собственное приложение Meta

Исследование на 2026-10-06. Источники: официальная документация Meta (developers.facebook.com), страницы тарифов и документация сервисов-посредников, отдельные сообщения сообществ. Сам API на реальном аккаунте не проверялся. Метки в тексте: **[Meta]** — официальная страница Meta; **[сторонний]** — блог, сервис или форум, может быть неточен; **[вывод]** — наше заключение, в источниках прямо не сказано.

**Коротко.** Наш сценарий — свой AI, своя админка и приложение Instagram на телефоне — официально поддерживают два способа. Первый: подключить аккаунт через сервис-посредник с API (Wazzup, Umnico и подобные). Это примерно 25–45 долларов в месяц, без проверок Meta с нашей стороны. Второй: создать собственное приложение Meta на «Instagram API with Instagram Login». Это бесплатно, без страницы Facebook и без посредника. По документации Meta приложению, которое обслуживает только собственный аккаунт компании, достаточно **Standard Access**, то есть App Review не нужна. При этом приложение обязано быть в режиме **Live**. Сообщения сообществ говорят обратное: сообщения от обычных клиентов приходят только после App Review. Это противоречие не разрешено и проверяется за один день на реальном аккаунте (раздел 6). App Review и верификация бизнеса понадобятся в любом случае, если менеджеры должны отвечать позже 24 часов: метка `HUMAN_AGENT` даёт окно 7 дней, но требует и того, и другого. Рекомендация: собственное приложение на Instagram Login. Сначала проверка на реальном аккаунте, затем App Review ради `HUMAN_AGENT`. Посредник — запасной путь за тем же интерфейсом канала. Неофициальные библиотеки не используем.

## 1. Способы — от самого лёгкого к самому сложному

| # | Способ | Наш AI и админка | Что нужно | Проверки Meta с нашей стороны | Стоимость | Риск |
|---|---|---|---|---|---|---|
| 0 | Приложение Instagram / входящие Meta Business Suite, встроенные автоответы и Business AI от Meta | Нет | Профессиональный аккаунт | Нет | Бесплатно | Не наш AI, нет связи с поставщиками и админкой |
| 1 | Посредник с API: Wazzup, Umnico, Radist.Online, SendPulse | Да: webhook к нам, отправка через их REST | Профессиональный аккаунт; у части сервисов — страница Facebook; переключатель «Разрешить доступ к сообщениям» | Нет: App Review прошло приложение посредника | 25–45 $/мес | Переписка идёт через третью сторону; зависимость от посредника |
| 2 | **Своё приложение Meta, Instagram API with Instagram Login** | Да, напрямую | Профессиональный аккаунт; аккаунт разработчика Meta; домен, HTTPS, политика конфиденциальности; режим Live | Standard Access — без App Review (по документации, требует проверки). `HUMAN_AGENT` — App Review и верификация бизнеса | API бесплатный | Сроки и отказы проверок Meta |
| 3 | Своё приложение, Instagram API with Facebook Login (через Messenger Platform) | Да | То же, плюс **страница Facebook**, связанная с Instagram, и права на неё | В старом руководстве последний шаг — App Review по всем разрешениям | Бесплатно | Больше звеньев, без выигрыша для нас |
| 4 | Неофициальный API (instagrapi и подобные) | Да | Логин и пароль аккаунта на нашем сервере, прокси | — | Бесплатно + прокси | Нарушение условий Instagram, проверки входа, блокировка главного аккаунта бренда |

### 1.1. Способ 0 — вручную и встроенные средства Meta

- В приложении и в Business Suite есть частые вопросы, сохранённые ответы, автоответ, сообщение «нет на месте», ответы по ключевым словам. Всё бесплатно ([creatorflow, сторонний](https://creatorflow.so/blog/instagram-built-in-automation/)).
- Meta Business Agent с июня 2026 доступен в WhatsApp по всему миру. Meta объявила, что выводит его и в Instagram Direct ([TechCrunch](https://techcrunch.com/2026/06/03/metas-ai-agent-for-whatsapp-business-is-now-available-globally/)). Доступность в Кыргызстане, поддержка русского и кыргызского не подтверждены.
- Для нас не подходит: это AI Meta, он не вызывает наши инструменты поиска туров и не пишет в нашу админку. Годится как временная мера, пока канал не подключён.

### 1.2. Способ 1 — посредник

- **Wazzup**: тариф Instagram Inbox — 2000 ₽ (30 $) в месяц, до 500 диалогов. Тариф Max — 4000 ₽ (45 $), диалоги без ограничений, расшифровка голосовых только на нём ([Wazzup, тарифы](https://wazzup24.ru/help/payment/price-plans-ru/), проверено 2026-10-06). Webhook о новых сообщениях с `chatType = instagram`, авторизация ключом Bearer ([Wazzup API](https://wazzup24.ru/help/api-ru/webhooks-2/)). Работает через официальный API.
- **Umnico**: 25 $ за месяц, 255 $ за год. Требует бизнес-аккаунт Instagram **и страницу Facebook**. Есть REST API и webhook ([Umnico](https://umnico.com/integrations/instagram/), [Umnico API](https://umnico.com/messaging-api/)).
- **Radist.Online**: API v2 с webhook ([changelog](https://docs.radist.online/ru/api/v2/changelog/)). Цена для Instagram не проверена.
- **respond.io**: API с тарифа Growth (199 $ в месяц), webhook — с Advanced (349 $) ([respond.io](https://respond.io/blog/respondio-pricing)). Это полноценные входящие, они дублируют нашу админку. Для нас дорого.
- ManyChat и Chatfuel построены вокруг сценариев. Как простая труба работают неудобно; цены в источниках расходятся.
- Почему без проверок: App Review проходило приложение посредника, заказчик только разрешает ему доступ через вход Instagram **[вывод]**. Правила Meta при этом те же: окно 24 часа, `HUMAN_AGENT` до 7 дней, бот не пишет первым ([respond.io, ограничения Instagram](https://respond.io/help/instagram/instagram-overview)).
- Переключатель «Разрешить доступ к сообщениям» в настройках Instagram нужно включить вручную: вход через OAuth его не включает ([customers.ai, сторонний](https://customers.ai/help/l/en/article/t7rrg4sg0g-how-do-i-enable-third-party-access-to-messages)).
- Минусы. Каждое сообщение проходит через серверы посредника; Wazzup и Umnico — российские компании, это вопрос для юриста вместе с законом КР о персональных данных. При смене посредника переписывается адаптер, а заказчик заново подключает аккаунт. Приём оплаты из Кыргызстана не проверен.
- Объём работ — адаптер того же вида, что для WAHA: webhook → наш backend → отправка через REST. Примерно 1–3 дня **[вывод]**.

### 1.3. Способ 2 — своё приложение на Instagram Login (рекомендуемый)

- Запущен в 2024 году. Не требует страницы Facebook. Токен — «Instagram User», адрес — `graph.instagram.com`. Поддерживает Direct, webhook, приветственные вопросы (ice breakers), ответы на комментарии в личку ([Meta, Overview](https://developers.facebook.com/docs/instagram-platform/overview); [Meta, changelog](https://developers.facebook.com/docs/messenger-platform/changelog)). Недоступны поиск по хэштегам, отметки товаров и партнёрская реклама — нам это не нужно.
- Разрешения: `instagram_business_basic` и `instagram_business_manage_messages` ([Meta, Messaging API](https://developers.facebook.com/docs/instagram-platform/instagram-api-with-instagram-login/messaging-api)). Старые названия `business_*` не работают с 27.01.2025 ([Meta, Business Login](https://developers.facebook.com/docs/instagram-platform/instagram-api-with-instagram-login/business-login)). Лишние разрешения — частая причина отказа в App Review ([Meta, Permissions reference](https://developers.facebook.com/docs/permissions/reference/instagram_business_manage_messages)). Поэтому запрашиваем только эти два; `instagram_business_manage_comments` — только когда дойдём до комментариев.
- Мы — прямой разработчик для собственного бизнеса, а не Tech Provider. Статус Tech Provider нужен, когда приложение обслуживает чужие компании ([Meta, Solution Partner overview](https://developers.facebook.com/documentation/business-messaging/whatsapp/solution-providers/overview)). Эта страница написана для WhatsApp, для Instagram то же правило не подтверждено дословно.

### 1.4. Способ 3 — Facebook Login / Messenger Platform

- Нужны профессиональный аккаунт, **связанная страница Facebook** и право не ниже «Moderate» на этой странице. Разрешения: `instagram_basic`, `instagram_manage_messages`, `pages_manage_metadata`. Последний шаг руководства — App Review по всем разрешениям ([Meta, Get Started](https://developers.facebook.com/docs/messenger-platform/instagram/get-started)).
- На этом варианте «приложение со Standard Access может отправлять сообщения только людям, у которых есть роль в приложении» ([Meta, Send a message](https://developers.facebook.com/docs/messenger-platform/instagram/features/send-message)).
- Выбирать его стоит, только если понадобятся функции, которых нет в Instagram Login. В v1 таких нет.

### 1.5. Способ 4 — неофициальные библиотеки

- instagrapi поддерживается: выпуск 3.0.20 вышел 4.10.2026. Но собственное описание библиотеки называет её подходящей для тестов и исследований, а работу в бою — «хрупкой». Там же совет: для бизнес-процессов собственного аккаунта брать официальный API ([instagrapi](https://github.com/subzeroid/instagrapi); [выпуски](https://github.com/subzeroid/instagrapi/releases)).
- Условия Instagram запрещают автоматический доступ без разрешения ([Instagram Terms](https://help.instagram.com/581066165581870/)).
- По сравнению с WAHA ставка выше: под угрозой главный публичный аккаунт бренда с подписчиками, а не номер телефона. Есть официальная бесплатная альтернатива, поэтому этот путь не используем.

## 2. Что требуется для своего приложения (способ 2)

### 2.1. Аккаунты и настройки

| Что | Обязательно? | Источник |
|---|---|---|
| Instagram — профессиональный аккаунт (бизнес или автор) | Да | [Meta, Overview](https://developers.facebook.com/docs/instagram-platform/overview) |
| Страница Facebook | Нет для Instagram Login; да для Facebook Login | [Meta, Overview](https://developers.facebook.com/docs/instagram-platform/overview) |
| Аккаунт разработчика Meta (через аккаунт Facebook), приложение типа Business с продуктом Instagram | Да | **[вывод]** — приложения создаются только так |
| Роль в приложении для Instagram-аккаунта турфирмы (тестировщик Instagram или администратор) | Да на этапе разработки; по документации тестировщику нужна роль и в приложении, и на аккаунте | [Meta, Messaging API](https://developers.facebook.com/docs/instagram-platform/instagram-api-with-instagram-login/messaging-api) |
| Переключатель «Разрешить доступ к сообщениям» (Настройки → Сообщения → Подключённые инструменты) | Официально обязателен для Facebook Login. В документации Instagram Login не упомянут. Сторонние сообщения: без него webhook молча не приходят | [Meta, Get Started](https://developers.facebook.com/docs/messenger-platform/instagram/get-started); [postmcpai, сторонний](https://www.postmcpai.com/instagram-messaging-api) |
| Бизнес-портфолио Meta | Только для верификации бизнеса: приложение привязывается к портфолио, затем портфолио проверяется | [Meta, Business Verification](https://developers.facebook.com/docs/development/release/business-verification/) |

### 2.2. Режим Live и настройки приложения

- «Чтобы получать уведомления webhook, приложение должно быть в режиме **Live**» ([Meta, Webhooks](https://developers.facebook.com/docs/instagram-platform/webhooks)).
- Перед переводом в Live или подачей на проверку нужны:
  1. адрес политики конфиденциальности;
  2. адрес или обработчик запроса на удаление данных;
  3. значок 1024×1024 без знаков Meta;
  4. категория;
  5. принятые условия платформы.

  Источник: [Meta, App Review submission guide](https://developers.facebook.com/docs/resp-plat-initiatives/individual-processes/app-review/submission-guide).
- «Приложения в режиме Live могут запрашивать у пользователей только одобренные разрешения» ([там же](https://developers.facebook.com/docs/resp-plat-initiatives/individual-processes/app-review/submission-guide)). При Standard Access разрешения запрашиваются только у пользователей с ролью в приложении. Аккаунт турфирмы такую роль получает.

### 2.3. Standard и Advanced Access

- **Standard Access** — для приложений, которые обслуживают профессиональные аккаунты, принадлежащие вам или управляемые вами. **Advanced Access** — для чужих аккаунтов; требует App Review и верификации бизнеса ([Meta, Messaging API](https://developers.facebook.com/docs/instagram-platform/instagram-api-with-instagram-login/messaging-api); [Meta, Overview](https://developers.facebook.com/docs/instagram-platform/overview)).
- Верификация не нужна, если приложением пользуются только люди с ролью в нём. В этом случае «все функции всегда активны» ([Meta, Business Verification](https://developers.facebook.com/docs/development/release/business-verification/)).
- Пользователь приложения в терминах Meta — тот, кто входит и выдаёт разрешения. У нас это аккаунт турфирмы, а не клиенты, которые пишут в Direct **[вывод]**. Отсюда буквальное прочтение: Standard Access + Live достаточно. Противоречие с практикой — в разделе 6.

### 2.4. App Review — когда и как

- **Нужна точно** для функции Human Agent, то есть метки `HUMAN_AGENT`: «требуются App Review и Business Verification» ([Meta, Human Agent](https://developers.facebook.com/docs/features-reference/human-agent)).
- **Возможно нужна** для `instagram_business_manage_messages` в режиме Advanced — если проверка из раздела 6 покажет, что без неё клиенты не доходят.
- Состав заявки — по каждому разрешению:
  1. описание сценария;
  2. видеозапись экрана: интерфейс на английском, не ниже 1080p, без звука, с подписями;
  3. инструкция для проверяющего — без личных учётных данных.

  Источник: [Meta, submission guide](https://developers.facebook.com/docs/resp-plat-initiatives/individual-processes/app-review/submission-guide).
- Сценарий видео **[вывод]**: вход через Instagram с выдачей разрешений → клиент пишет в Direct → сообщение появляется в админке → ответ бота и менеджера → ответ виден в Instagram. Для `HUMAN_AGENT` — отдельно: менеджер-человек отвечает из админки позже 24 часов.
- Срок по Meta — решение примерно за неделю ([Meta, submission guide](https://developers.facebook.com/docs/resp-plat-initiatives/individual-processes/app-review/submission-guide)). По сторонним сообщениям — от нескольких дней до нескольких недель, бывает до трёх отказов. Частые причины: неполное видео; разрешение не показано отдельно; webhook не работает; сценарий не выглядит как поддержка клиентов ([woopsocial](https://woopsocial.com/blog/meta-app-review-rejected-2026-fix-guide); [saurabhdhar](https://www.saurabhdhar.com/blog/why-meta-app-review-gets-rejection-how-to-get-approved) — сторонние, прочитаны только выдержки). Планируем 1–3 недели с одной повторной подачей **[вывод]**.

### 2.5. Верификация бизнеса

- Нужна только для Advanced Access или Human Agent ([Meta, Overview](https://developers.facebook.com/docs/instagram-platform/overview)). Два шага: привязать приложение к бизнес-портфолио, затем верифицировать портфолио ([Meta, Business Verification](https://developers.facebook.com/docs/development/release/business-verification/)).
- Документы — по сторонним пересказам справки Meta. Доказательство юридического названия: свидетельство о регистрации или налоговый документ. Доказательство адреса или телефона: банковская выписка или счёт за услуги. Название, адрес, телефон и сайт должны совпадать с документами буква в букву ([360dialog](https://docs.360dialog.com/docs/resources/meta-business-verification); [respond.io](https://respond.io/help/whatsapp/meta-business-verification)). **Русский язык документов принимается** ([360dialog](https://docs.360dialog.com/docs/resources/meta-business-verification)).
- Частые отказы: расхождение в названии; обрезанные или нечитаемые сканы; на сайте нет юридического названия ([360dialog](https://docs.360dialog.com/docs/resources/meta-business-verification)).
- Кыргызстан. Официальных ограничений Meta не найдено, но нет и списка документов для КР, и примеров успешной верификации. У ОсОО шансы выше, чем у ИП: у ИП юридическое название — имя человека **[вывод]**.
- Официальных сроков нет. Плата в источниках не упоминается.

### 2.6. Технические требования к нашему серверу

- Webhook: только HTTPS с сертификатом от удостоверяющего центра — самоподписанный не подходит; Let's Encrypt подходит. Проверка GET-запросом с `hub.challenge`. Подпись `X-Hub-Signature-256` — HMAC-SHA256 секретом приложения. Ответ — всегда 200 ([Meta, Webhooks](https://developers.facebook.com/docs/instagram-platform/webhooks)).
- Настроить webhook в панели мало: аккаунт подписывается отдельно, `POST /me/subscribed_apps` с `subscribed_fields` ([Meta, Webhooks](https://developers.facebook.com/docs/instagram-platform/webhooks)).
- Повторы: «сразу, затем ещё несколько раз всё реже в течение 36 часов»; до 1000 событий в одном запросе. Дубли отсекаем сами ([Meta, Webhooks](https://developers.facebook.com/docs/instagram-platform/webhooks)).
- **[сторонний]** Для Instagram Login подпись может считаться секретом приложения Instagram, который показан в настройках продукта Instagram, а не основным секретом Meta ([GitHub PR](https://github.com/lapizz-taz/ecom/pull/4)). Если подпись не сходится, сначала проверить это.
- Токен живёт 60 дней. Продлевать через `graph.instagram.com/refresh_access_token`, когда токену не меньше 24 часов и он ещё действует. Просроченный токен не продлевается — нужен новый вход владельца ([Meta, Business Login](https://developers.facebook.com/docs/instagram-platform/instagram-api-with-instagram-login/business-login)).
- Версия API: v26.0 вышла 29.07.2026, v25.0 действует до 29.07.2028 ([Meta, Graph API changelog](https://developers.facebook.com/docs/graph-api/changelog)). Фиксируем v25.0 или v26.0 в настройке.
- Ограничения запросов (на один аккаунт): отправка текста — 100 в секунду, аудио и видео — 10 в секунду, Conversations API — 2 в секунду ([Meta, Rate limiting](https://developers.facebook.com/docs/graph-api/overview/rate-limiting)). При нашем объёме это не ограничение.

## 3. Правила переписки и подводные камни

### 3.1. Окно 24 часа и `HUMAN_AGENT`

- Приложение пишет клиенту только после того, как клиент написал сам. На ответ — 24 часа с последнего сообщения клиента ([Meta, Messaging API](https://developers.facebook.com/docs/instagram-platform/instagram-api-with-instagram-login/messaging-api)). Внутри окна можно присылать рекламные сообщения ([Meta, Policy](https://developers.facebook.com/docs/messenger-platform/policy/policy-overview)).
- `HUMAN_AGENT`: живой сотрудник отвечает до **7 дней** после сообщения клиента. Только для случаев, когда вопрос не решить в обычное окно. Нужны App Review и верификация ([Meta, Human Agent](https://developers.facebook.com/docs/features-reference/human-agent)). Для Instagram метка доступна с 2021 года ([Meta, changelog](https://developers.facebook.com/docs/messenger-platform/changelog)).
- Противоречие в источниках. Автоматический пересказ страницы политики выдал «Human Agent не доступен для Instagram». Это расходится с Overview, где Human Agent указан для обеих конфигураций Instagram, и с changelog 2021 года. Страницу политики нужно перечитать вручную.
- Метку нельзя ставить на ответы бота. Пример ошибки — форк Chatwoot ставил её на все исходящие ([GitHub #674](https://github.com/fazer-ai/chatwoot/issues/674)).
- Других меток для Instagram нет. `ACCOUNT_UPDATE`, `CONFIRMED_EVENT_UPDATE` и `POST_PURCHASE_UPDATE` с 27.04.2026 возвращают ошибку 100 ([Meta, changelog](https://developers.facebook.com/docs/messenger-platform/changelog)). После 7 дней написать клиенту нельзя никак — он должен написать первым.
- Точный формат JSON метки для `graph.instagram.com` на прочитанных страницах не найден. Ожидаемо `"messaging_type":"MESSAGE_TAG","tag":"HUMAN_AGENT"` **[вывод]**.

### 3.2. Телефон и API в одном диалоге

- Ответы через API видны в приложении Instagram в той же переписке **[сторонний]**.
- Сообщения от имени аккаунта приходят в webhook с `is_echo: true`; есть поле подписки `message_echoes` ([Meta, Webhook examples](https://developers.facebook.com/docs/instagram-platform/webhooks/examples)). С 2021 года эхо содержит `app_id` отправившего приложения ([Meta, changelog](https://developers.facebook.com/docs/messenger-platform/changelog)).
- Официально **не подтверждено**, что ответ, набранный в приложении на телефоне, приходит эхом при Instagram Login. Сервисы входящих на это опираются, но проверить нужно на реальном аккаунте.
- Своё эхо отличаем по сохранённым `mid` отправленных нами сообщений. Иначе бот ответит сам себе, а свой ответ примет за ответ менеджера **[вывод]**.
- Прочитанность. Сообщения, полученные через webhook или API, в приложении не считаются прочитанными, пока не отправлен ответ ([Meta, Messaging API](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-instagram-login/messaging-api)). Следствие **[вывод]**: после ответа бота диалог на телефоне выглядит прочитанным. Менеджер не должен опираться на значок «непрочитано» в приложении — новое смотрит в админке.
- Папки:
  - сообщения от не-подписчиков попадают в «Запросы»;
  - ответ через API переносит диалог в «Общие»;
  - запросы, неактивные 30 дней, через API не возвращаются.

  Источник: [Meta, Messaging API](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-instagram-login/messaging-api).
- Handover Protocol для Instagram отключён 23.10.2025, все переведены на Conversation Routing ([Meta, changelog](https://developers.facebook.com/docs/messenger-platform/changelog)). Входящие Business Suite считаются отдельным приложением: если ответить из них или перенести диалог в «Основные», они забирают управление диалогом; управление истекает через 24 часа бездействия ([Meta, Conversation Routing](https://developers.facebook.com/docs/messenger-platform/conversation-routing)). Страница написана в основном про Messenger. Применяется ли это к Instagram Login без страницы Facebook — не подтверждено. Проверить, может ли наше приложение отправлять после ответа менеджера с телефона (`/thread_owner`, поле `is_owner`).

### 3.3. Сообщения и вложения

- Текст — до **1000 байт** UTF-8 ([Meta, Messaging API](https://developers.facebook.com/docs/instagram-platform/instagram-api-with-instagram-login/messaging-api)). Кириллица, включая кыргызские ң, ө, ү, занимает 2 байта на букву. Значит, **около 500 знаков на сообщение**. Длинный ответ AI с подборкой туров режется на несколько сообщений по границе абзаца **[вывод]**.
- Исходящие: изображения png/jpeg до 8 МБ, до 10 в сообщении; аудио aac/m4a/wav/mp4 до 25 МБ; видео до 25 МБ; PDF до 25 МБ (с 19.12.2025); реакции; ответ на конкретное сообщение; быстрые ответы; шаблоны; до 4 приветственных вопросов ([Meta, Messaging API](https://developers.facebook.com/docs/instagram-platform/instagram-api-with-instagram-login/messaging-api); [Meta, changelog](https://developers.facebook.com/docs/messenger-platform/changelog)). Групповых чатов нет.
- Индикатор «печатает» и отметка «прочитано» (`typing_on`, `mark_seen`) доступны для Instagram с 23.09.2025 ([Meta, changelog](https://developers.facebook.com/docs/messenger-platform/changelog)). Порядок «прочитано → печатает → ответ» из WAHA переносится и сюда.
- Входящие вложения: `image` (включая gif и стикеры), `audio`, `video`, `file`, `ig_post`, `ig_reel`, `story_mention`, ответы на истории; приходит только URL ([Meta, Webhook examples](https://developers.facebook.com/docs/instagram-platform/webhooks/examples)). Тип `share` удалён 27.04.2026, вместо него `ig_post` ([Meta, changelog](https://developers.facebook.com/docs/messenger-platform/changelog)).
- **Голосовые.** Официально не описаны ни формат входящего голосового, ни срок жизни ссылки. Ожидаемо приходит как `audio` со ссылкой на CDN **[вывод]**. Сторонние сервисы сообщают, что часть содержимого — репосты reels и историй, иногда голосовые — показывается как «сообщение не видно из-за ограничений API». Медиа историй со временем становится недоступным ([Gorgias](https://docs.gorgias.com/en-US/instagram-direct-messages-faqs-82034); [Sinch](https://developers.sinch.com/docs/conversation/channel-support/instagram/message-support)). Наша задача `media.fetch` должна забирать файл сразу. Если вложение не пришло, AI просит написать текстом.
- Правки и удаления: `message_edit` с `num_edit` и флаг `is_deleted` ([Meta, Webhook examples](https://developers.facebook.com/docs/instagram-platform/webhooks/examples)).
- Conversations API отдаёт подробно только **20 последних сообщений** диалога ([Meta, Conversations API](https://developers.facebook.com/docs/instagram-platform/instagram-api-with-instagram-login/conversations-api)). Полной сверки, как в WAHA, не будет. Основной источник — webhook; сверка может только проверять последние сообщения недавних диалогов **[вывод]**.

### 3.4. Политики Meta и данные

- Бот обязан сообщать, что клиент говорит с автоматом: в начале диалога, после долгого перерыва и при возврате от человека к боту. Юридически это обязательно для Калифорнии и Германии, в остальных странах — рекомендация ([Meta, Policy](https://developers.facebook.com/docs/messenger-platform/policy/policy-overview)).
- Требование отвечать боту в течение 30 секунд в источнике отнесено к Messenger ([Meta, Policy](https://developers.facebook.com/docs/messenger-platform/policy/policy-overview)). Наша оценка хода с поиском — 20–45 секунд. На случай, если требование распространяется и на Instagram, сразу показываем «печатает» **[вывод]**.
- Запрета на AI-ботов для Instagram не найдено. Запрет WhatsApp на чат-ботов «общего назначения» (с 15.01.2026 для всех) направлен на ChatGPT-подобные продукты. Боты бизнеса для заказов и бронирований разрешены, и сам запрет касается только WhatsApp ([TechCrunch](https://techcrunch.com/2025/10/18/whatssapp-changes-its-terms-to-bar-general-purpose-chatbots-from-its-platform/); [Dataslayer](https://www.dataslayer.ai/blog/meta-bans-general-purpose-ai-chatbots-on-whatsapp-business)).
- Условия платформы Meta (редакция 03.02.2026):
  - политика конфиденциальности объясняет, какие данные, как и зачем обрабатываются;
  - есть понятный способ удаления данных;
  - данные удаляются, когда больше не нужны или по запросу;
  - данные не продаются;
  - передача — только поставщикам услуг по письменному договору;
  - об инцидентах сообщать Meta.

  Источник: [Meta Platform Terms](https://developers.facebook.com/terms/dfc_platform_terms/). Передача переписки в Claude — это передача поставщику услуг. Нужны коммерческие условия или DPA Anthropic, и Anthropic указывается в политике **[вывод]**.

## 4. Сверка со спецификацией и чек-листом

| Место | Что сказано | Результат исследования |
|---|---|---|
| Спецификация §8, Instagram: «До прохождения проверки приложения канал работает только с аккаунтами-тестировщиками» | App Review обязательна для работы с клиентами | **Под вопросом.** По документации собственному аккаунту хватает Standard Access + Live без App Review. По практике — нет. Решается проверкой из раздела 6. Формулировку стоит заменить на «до проверки на реальном аккаунте» |
| Спецификация §8: «Окно 24 часа…; вне окна отправка недоступна» | Только 24 часа | **Уточнить.** Для бота — верно. Менеджер-человек может отвечать до 7 дней с `HUMAN_AGENT` после App Review и верификации. Админке нужны два счётчика: 24 часа для AI и 7 дней для менеджера, с меткой только на ручных ответах |
| Спецификация §8, Общее: менеджер с телефона переводит диалог в `human` | Для WhatsApp — через `source = app` | **Частично подтверждено.** `is_echo` и `message_echoes` есть, `app_id` в эхе есть. Что ответ с телефона приходит эхом при Instagram Login, официально не сказано — проверить. Поля `source` нет: своё эхо отличаем по сохранённым `mid` |
| Спецификация §8, Общее: голосовые → `media.fetch` → `media.transcribe` | Голосовые обрабатываются | **Риск.** Формат и срок жизни ссылки не документированы; есть сообщения о «невидимых» вложениях. Забирать сразу; запасной вариант «напишите текстом» уже есть в §11 |
| Спецификация §8: переписка до подключения не импортируется | — | **Подтверждено и вынужденно:** API отдаёт 20 последних сообщений диалога, запросы старше 30 дней не возвращает |
| Спецификация §8: нет сверки для Instagram | — | **Дополнить.** Meta повторяет доставку 36 часов, дубли по `mid`. Лёгкая сверка последних сообщений через Conversations API возможна (2 запроса в секунду) |
| Спецификация §8: нет продления токена | — | **Дополнить.** Задача продления токена раз в 1–2 недели (срок 60 дней) и оповещение при сбое |
| Спецификация: длина ответа | Не ограничена | **Дополнить.** 1000 байт ≈ 500 знаков кириллицы — резать ответ |
| Спецификация §12: проверка подписи Meta | «подпись приложения» | **Подтверждено.** HMAC-SHA256, `X-Hub-Signature-256`, нужно сырое тело запроса. Возможно, секрет Instagram, а не основной |
| Спецификация §13: webhook на нашем домене, Let's Encrypt, туннель для разработки | — | **Подтверждено.** Сторонний совет: отдельное приложение Meta для разработки с адресом туннеля, потому что адрес webhook один на приложение |
| Спецификация §16, этап 0: «Meta: аккаунты, верификация, приложение» | Верификация — стартовое условие | **Уточнить.** Для старта верификация может не понадобиться. Она нужна для `HUMAN_AGENT` и при отрицательном результате проверки. Начинать параллельно, но не блокировать ею этап 3 |
| Чек-лист 2а: «Страница компании в Facebook… (если есть)» | Необязательна | **Подтверждено** для Instagram Login. Обязательна для Facebook Login и у части посредников (Umnico) |
| Чек-лист 2а: бизнес-портфолио, верификация бизнеса | Обязательны | **Уточнить:** нужны для App Review, Advanced Access и `HUMAN_AGENT`; для минимального запуска, возможно, нет |
| Чек-лист 2а: аккаунт Facebook владельца с двухфакторной защитой | — | Аккаунт нужен для кабинета разработчика. Требование двухфакторной защиты официально не найдено; оставить как хорошую практику |
| Чек-лист 2а: нет переключателя доступа к сообщениям | — | **Добавить:** «Разрешить доступ к сообщениям» в настройках Instagram, принять приглашение тестировщика Instagram |
| Чек-лист 3: политика конфиденциальности, страница о компании | Без политики Meta не одобрит | **Подтверждено.** Плюс страница или обработчик удаления данных и значок 1024×1024; юридическое название на сайте помогает верификации |
| Чек-лист 6: как AI представляется | — | **Дополнить:** первое сообщение сообщает, что отвечает бот, и предлагает позвать менеджера |

## 5. Сроки и стоимость

| Способ | Подготовка заказчика | Наша работа | Ожидание Meta | В месяц |
|---|---|---|---|---|
| Посредник | Часы: профессиональный аккаунт, иногда страница, переключатель, оплата | 1–3 дня на адаптер **[вывод]** | Нет | 25–45 $ |
| Своё приложение, Standard Access | 1–2 дня: аккаунты, домен, политика | Webhook, отправка, токены — в рамках этапа 3 | Нет, если проверка из раздела 6 положительна | 0 $ за API |
| Своё приложение + App Review (+ `HUMAN_AGENT`) | Плюс верификация бизнеса: документы, сайт | Видео, описания, повторные подачи | Около недели по Meta; на практике 1–3 недели и больше, верификация — без официального срока | 0 $ |

## 6. Главное противоречие: нужна ли App Review собственному аккаунту

**Что говорит Meta.**

- Standard Access предназначен для аккаунтов, которыми вы владеете или управляете ([Meta, Messaging API](https://developers.facebook.com/docs/instagram-platform/instagram-api-with-instagram-login/messaging-api)).
- Верификация не нужна, если приложением пользуются только люди с ролью ([Meta, Business Verification](https://developers.facebook.com/docs/development/release/business-verification/)).
- Webhook приходят только в режиме Live ([Meta, Webhooks](https://developers.facebook.com/docs/instagram-platform/webhooks)).
- Страница webhook требует Advanced Access для `comments` и `live_comments`. Требует ли она его для `messages`, дословно подтвердить не удалось: два чтения одной страницы дали разный пересказ.

**Что говорит практика.**

- Сообщество n8n, 2025: в режиме разработки webhook приходят только от тестировщиков, после App Review — от всех ([n8n](https://community.n8n.io/t/instagram-dms-webhooks-work-only-in-test-mode/176851)).
- Chatwoot: ошибка «(#200) App does not have Advanced Access to instagram_manage_messages permission, and recipient user does not have role on app» ([GitHub #11578](https://github.com/chatwoot/chatwoot/issues/11578)). Это вариант Facebook Login и режим разработки.
- Блог 2026: всем, у кого нет роли, нужен Advanced Access ([postmcpai](https://www.postmcpai.com/instagram-messaging-api)).

Сообщения практиков смешивают «пользователя приложения» и «собеседника» и часто описывают режим разработки, а не Live **[вывод]**. Ни одного проверенного отчёта за 2026 год именно по Instagram Login + Live + Standard Access не найдено.

**Проверка (1 день разработчика после того, как заказчик выполнил шаги 1–4 из раздела 8).**

1. Приложение типа Business с продуктом Instagram, вариант Instagram Login. Instagram-аккаунт турфирмы добавлен тестировщиком Instagram, приглашение принято. Вход с `instagram_business_basic` и `instagram_business_manage_messages`, долгоживущий токен получен.
2. Webhook на нашем домене с HTTPS. Поля `messages` и `message_echoes` включены в панели. Выполнен `POST /me/subscribed_apps`. Переключатель «Разрешить доступ к сообщениям» включён.
3. Заполнены политика, удаление данных, значок, категория. Приложение переведено в **Live без App Review**.
4. С постороннего Instagram-аккаунта без роли в приложении написать в Direct дважды: один раз не будучи подписчиком (сообщение попадает в «Запросы»), второй раз — будучи подписчиком.
5. Записать: пришёл ли webhook `messages`; чем ответил `POST /me/messages` с ответом этому клиенту — успехом или ошибкой #200 про Advanced Access.
6. Ответить клиенту с телефона, из приложения Instagram. Записать: пришло ли эхо, есть ли в нём `app_id`. Затем снова отправить через API: не мешает ли Conversation Routing (`/thread_owner`).
7. Отправить голосовое, фото, репост reels, ответ на историю. Записать типы, формат аудио и через сколько перестаёт работать ссылка.

**Исходы.**

| Результат | Вывод | Что дальше |
|---|---|---|
| Webhook пришёл, отправка успешна | Standard Access достаточно | Запуск без App Review; App Review позже, только ради `HUMAN_AGENT` |
| Webhook пришёл, отправка — ошибка #200 | Для ответов нужен Advanced Access | App Review по `instagram_business_manage_messages` + верификация |
| Webhook не пришёл | Сначала исключить переключатель и подписку; если не помогло — нужен Advanced Access | App Review + верификация; на время ожидания — посредник или ручные ответы |

## 7. Рекомендация

**Основной путь — способ 2: своё приложение на Instagram Login.** Причины:

- спецификация уже выбрала официальный API Meta;
- нет третьей стороны в потоке данных — ни российской юрисдикции, ни лишнего договора;
- API бесплатный;
- страница Facebook не нужна.

Решение принимаем в два шага:

1. Сразу провести проверку из раздела 6 — она снимает главный неизвестный риск.
2. Параллельно, не блокируя разработку, начать верификацию бизнеса и подготовить App Review для `instagram_business_manage_messages` и Human Agent. Окно 7 дней для менеджеров нужно турфирме: клиент пишет вечером, менеджер отвечает через день-два после брони.

**Запасной путь — посредник (Wazzup или Umnico) за тем же интерфейсом канала.** Включается, если верификация бизнеса для кыргызской компании не проходит или App Review затягивается, а проверка показала, что без неё клиенты не доходят. Перед этим заказчику нужно решение юриста о передаче переписки российскому сервису.

**Неофициальные библиотеки — нет.**

## 8. Порядок шагов

**Заказчик (турфирма):**

1. Перевести Instagram в профессиональный аккаунт (бизнес), заполнить профиль.
2. Включить в Instagram: Настройки → Сообщения → Подключённые инструменты → «Разрешить доступ к сообщениям».
3. Сотрудник-владелец создаёт аккаунт Facebook (реальный человек, двухфакторная защита) и регистрируется как разработчик Meta. Либо разработчику выдаётся роль администратора приложения.
4. Принять приглашение «тестировщик Instagram» от приложения (в настройках Instagram на сайте или в приложении).
5. Домен; тексты политики конфиденциальности (с упоминанием Anthropic и хостинга) и страницы о компании с точным юридическим названием, адресом и телефоном.
6. Параллельно: бизнес-портфолио Meta и верификация бизнеса (свидетельство о регистрации на русском, выписка или счёт с адресом и телефоном, сайт с тем же названием). Сообщить разработчику об отказе с текстом причины.
7. Решение юриста по закону КР о персональных данных, а для запасного пути — о передаче данных посреднику.

**Разработчик:**

1. Создать два приложения Meta, тип Business, продукт Instagram, вариант Instagram Login: для разработки (туннель) и боевое (домен).
2. Поднять webhook на домене: HTTPS, проверка `hub.challenge`, подпись `X-Hub-Signature-256` по сырому телу (при несовпадении — секрет Instagram), ответ 200, дубли по `mid`.
3. Вход владельца, обмен на долгоживущий токен, задача продления раз в 1–2 недели, оповещение при сбое.
4. Подписка `POST /me/subscribed_apps`: `messages`, `message_echoes`, `messaging_seen`, `message_reactions`, `messaging_postbacks`, `messaging_referral` (названия сверить с панелью — в документации они различаются).
5. Заполнить настройки приложения, перевести боевое приложение в Live.
6. Провести проверку из раздела 6 и записать результат в документ проекта.
7. Внести в спецификацию:
   - два счётчика окна (24 часа для AI, 7 дней для менеджера с `HUMAN_AGENT`);
   - разбиение ответа по 1000 байт;
   - различение эха по сохранённым `mid`;
   - немедленное скачивание медиа;
   - продление токена;
   - лёгкую сверку через Conversations API;
   - сообщение о боте в первом ответе;
   - `typing_on` и `mark_seen` в начале хода.
8. При необходимости подготовить App Review: интерфейс админки на английском для видео, видео по каждому разрешению и Human Agent, инструкция для проверяющего с тестовым входом. Запрашивать только нужные разрешения.
9. Если проверка отрицательна и App Review недоступна — адаптер посредника за тем же интерфейсом.

## 9. Открытые вопросы — что проверить на реальном аккаунте

1. Доходят ли в Live со Standard Access сообщения и ответы для посторонних клиентов (раздел 6).
2. Приходят ли эхом ответы, набранные в приложении Instagram на телефоне, и что в них в поле `app_id`.
3. Мешает ли Conversation Routing нашему приложению отправлять после ответа менеджера с телефона или из Business Suite.
4. Голосовые: тип вложения, формат аудио (mp4/aac или другое), срок жизни ссылки; бывают ли «невидимые» вложения.
5. Каким секретом подписан webhook — основным секретом приложения или секретом Instagram.
6. Нужен ли переключатель «Разрешить доступ к сообщениям» для Instagram Login; что будет, если его выключить.
7. Точный JSON метки `HUMAN_AGENT` на `graph.instagram.com`; доступна ли Human Agent для Instagram Login (перечитать страницу политики вручную).
8. Проходит ли верификацию бизнеса кыргызское ОсОО или ИП, какие документы запросят, сколько это занимает.
9. Распространяется ли требование «ответ бота за 30 секунд» на Instagram.
10. Для запасного пути: принимают ли Wazzup и Umnico оплату из Кыргызстана; нужна ли им страница Facebook; где хранятся данные.
