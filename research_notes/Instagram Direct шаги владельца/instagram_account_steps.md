# Шаги владельца внутри самого Instagram для подключения своего чат-бота к Direct (Instagram API with Instagram Login), состояние на 5 ноября 2026

Условные метки: **[Meta official]** — текст страницы Meta/Instagram, открытой в этой сессии; **[third-party]** — сторонний источник; **[inference]** — мой вывод, прямого источника нет.

Как проверялись ссылки (важно для автора отчёта):

- Все ссылки ниже открывались в этой сессии 2026-11-05. Рядом с каждой написано, что вернула страница.
- Статьи справочного центра Instagram по адресу `help.instagram.com/<id>` моему инструменту отдают только пустую оболочку с заголовком «Help Center» (прямой запрос без браузера вернул HTTP 400). **Та же статья с тем же номером открывается с полным текстом по адресу `https://www.facebook.com/help/instagram/<id>`** — именно эти адреса я прочитал и привожу. Без параметра страница пришла на русском; с `?locale=en_US` — на английском. В обычном браузере адрес `help.instagram.com/<id>` должен работать, но мной это не подтверждено [inference].
- Текст страниц извлекался инструментом, который пересказывает страницу; названия пунктов меню взяты из его выдачи. Перед печатью инструкции для владельца стоит один раз пройти путь на реальном телефоне: Instagram выкатывает интерфейс постепенно, у разных аккаунтов названия могут отличаться [inference].
- Документация Meta для разработчиков переехала с `developers.facebook.com/docs/...` на `developers.facebook.com/documentation/...`. Старые адреса `/docs/instagram-platform/...` в этой сессии ещё открывались и отдавали то же содержание, но все внутренние ссылки в них уже ведут на `/documentation/...` [Meta official, наблюдение в сессии].

---

## 1. Как перевести личный аккаунт в профессиональный (Business): путь, статья, нужна ли Страница Facebook, Business или Creator

### Takeaway
Путь сейчас: профиль → меню → «Настройки и действия» (Settings and activity) → раздел «Для профессиональных аккаунтов» (For professionals) → «Тип аккаунта и инструменты» (Account type and tools) → «Переключиться на профессиональный аккаунт» (Switch to professional account) → категория → «Компания» (Business). Страницу Facebook подключать не обязательно (кнопка «Skip»), а для Instagram Login она и не нужна; для API подходят оба типа, но для турагентства брать «Компания» (Business).

### Cited Findings
- **Мобильное приложение, английский интерфейс** [Meta official]: 1) Profile icon / фото профиля внизу справа; 2) «More» → открыть «Settings and activity»; 3) под «For professionals» → «Account type and tools»; 4) «Switch to professional account»; 5) выбрать категорию; 6) снова «Switch to professional account»; 7) «Creator» или «Business»; 8) «Next». Завершение: контактные данные → «Next» или «Don't use my contact info»; затем «Login to Facebook» (подключить Страницу) **или «Skip»**. — [Set up a professional Instagram account to access business or creator tools and controls | Instagram Help Center (EN)](https://www.facebook.com/help/instagram/502981923235522?locale=en_US) — открылась, заголовок как в ссылке.
- **Мобильное приложение, русский интерфейс** [Meta official]: «Профиль» → «Ещё» → «Настройки и действия» → раздел «Для профессиональных аккаунтов» → «Тип аккаунта и инструменты» → «Переключиться на профессиональный аккаунт» → категория → ещё раз «Переключиться на профессиональный аккаунт» → «Автор» (Creator) или **«Компания» (Business)** → «Далее». — [Создание профессионального аккаунта Instagram для получения доступа к инструментам и настройкам для бизнеса или авторов | Справочный центр Instagram (RU)](https://www.facebook.com/help/instagram/502981923235522) — открылась, заголовок как в ссылке.
- **instagram.com (компьютер)** [Meta official]: EN — «More» → «Settings» → под «For professionals» → «Account type and tools» → «Switch to professional account» → «Creator»/«Business» → «Next» → категория → «Done» → «Continue». RU — «Ещё» → «Настройки» → «Для профессиональных аккаунтов» → «Тип аккаунта и инструменты» → «Переключиться на профессиональный аккаунт» → «Автор»/«Компания» → «Далее» → категория → «Готово» → «Продолжить». — те же две страницы: [EN](https://www.facebook.com/help/instagram/502981923235522?locale=en_US), [RU](https://www.facebook.com/help/instagram/502981923235522).
- Та же статья существует в справочном центре Meta для бизнеса: адрес открылся, но отдал только заголовок «Создание профессионального аккаунта Instagram для получения доступа к инструментам и настройкам для бизнеса или авторов | Справочный центр Meta для бизнеса» без текста [Meta official, только заголовок]. — [facebook.com/business/help/502981923235522](https://www.facebook.com/business/help/502981923235522)
- Категория не определяет, будет ли аккаунт «Компания» или «Автор» [Meta official]. — [Set up a professional Instagram account… (EN)](https://www.facebook.com/help/instagram/502981923235522?locale=en_US)
- Подключение Страницы Facebook — необязательный шаг («Optionally tap "Login to Facebook" to connect a Facebook Page, or tap "Skip"») [Meta official]. — [там же (EN)](https://www.facebook.com/help/instagram/502981923235522?locale=en_US)
- «Страница Facebook не обязательна, но рекомендуется» (пересказ русской статьи) [Meta official]. — [О профессиональных аккаунтах в Instagram (RU)](https://www.facebook.com/help/instagram/138925576505882) — открылась, заголовок «О профессиональных аккаунтах в Instagram».
- Для API: «The Instagram API with Unified Login and the Instagram API with Instagram Login can serve app users who don't have a Facebook Page.» и «Facebook Login serves app users whose Instagram professional account is linked to a Facebook Page.» [Meta official]. — [Instagram Platform overview](https://developers.facebook.com/docs/instagram-platform/overview) — открылась, заголовок «Instagram Platform overview».
- «To use the APIs, your app users must have an Instagram professional account.» и «An Instagram professional account can represent a business or creator.» [Meta official]. — [Instagram Platform overview](https://developers.facebook.com/docs/instagram-platform/overview)
- Поле `account_type` в API: «Can be `Business` or `Media_Creator`» — то есть API с Instagram Login работает с обоими типами [Meta official]. — [Get started with Instagram API with Instagram Login](https://developers.facebook.com/docs/instagram-platform/instagram-api-with-instagram-login/get-started) — открылась, заголовок как в ссылке.
- «Компания» — для розницы, местных компаний, брендов, организаций и поставщиков услуг; «Автор» — для публичных людей и создателей контента [Meta official]. — [Set up a professional Instagram account… (EN)](https://www.facebook.com/help/instagram/502981923235522?locale=en_US)
- **Подводные камни** [Meta official]: закрытый аккаунт при переходе становится открытым, все ожидающие запросы на подписку принимаются автоматически; «Профессиональные аккаунты нельзя сделать закрытыми»; при возврате на личный аккаунт пропадает доступ к рекламе и части инструментов, а подключённая Страница Facebook отключается. — [Set up… (EN)](https://www.facebook.com/help/instagram/502981923235522?locale=en_US); [О профессиональных аккаунтах (RU)](https://www.facebook.com/help/instagram/138925576505882)
- Смена типа позже: профиль → «Ещё» → «Тип аккаунта и инструменты» → «Тип аккаунта» → «Переключить тип аккаунта» → выбрать → «Переключиться» [Meta official]. — [Создание профессионального аккаунта… (RU)](https://www.facebook.com/help/instagram/502981923235522)
- Сторонний источник утверждает, что API сообщений доступен всем бизнес-аккаунтам, а аккаунтам авторов — только при числе подписчиков меньше 500 тыс. [third-party; статья 2023 г., поле «обновлено» 2 октября 2026, текст похож на машинный перевод — утверждение, скорее всего, осталось от запуска API в 2021 г., в текущих документах Meta я его не нашёл]. — [respond.io: Как перейти к Деловому Аккаунту в Instagram](https://respond.io/ru/blog/how-to-switch-to-business-account-on-instagram) — открылась.

### Что изменилось в 2025–2026
- Главный экран настроек в справке называется «Settings and activity» / «Настройки и действия»; в сторонних инструкциях 2024 года — «Settings and privacy» / «Настройки и конфиденциальность» [Meta official для нового названия — [EN](https://www.facebook.com/help/instagram/502981923235522?locale=en_US), [RU](https://www.facebook.com/help/instagram/502981923235522); third-party для старого, дата 03.10.2024 — [SendPulse](https://sendpulse.com/ru/knowledge-base/chatbot/instagram/troubleshooting-instagram-chatbot)].
- Пункт называется «Account type and tools» / «Тип аккаунта и инструменты» (в старых сторонних инструкциях — «Account» → «Switch to professional account») [Meta official для нового; third-party для старого — [respond.io blog](https://respond.io/ru/blog/how-to-switch-to-business-account-on-instagram)].
- В обзоре платформы появился третий вариант — «Instagram API with Unified Login»; выбор подхода не пересматривался, просто отмечаю его наличие [Meta official]. — [Instagram Platform overview](https://developers.facebook.com/docs/instagram-platform/overview)

### Inferences
- [inference] Для агентства выбирать «Компания» (Business): оба типа работают с API, но «Компания» — тот тип, который Meta сама относит к поставщикам услуг, и к нему нет спорных оговорок сторонних источников про лимит подписчиков у авторов.
- [inference] На шаге «Login to Facebook» владельцу нажимать «Skip»/пропустить: для Instagram Login Страница не нужна, а лишняя связка добавляет точку отказа (при возврате на личный аккаунт Страница отвязывается).
- [inference] Русское название кнопки пропуска («Пропустить») в русской статье не приведено — подтвердить на телефоне.

### Gaps
- Русский текст шагов «завершения настройки» (контактные данные, пропуск Facebook) в моей выдаче русской статьи отсутствует — русские названия кнопок «Don't use my contact info» и «Skip» не подтверждены.
- Не проверено на живом аккаунте, что у владельца меню называется именно так (возможна постепенная раскатка интерфейса).

---

## 2. Где сейчас переключатель «Allow access to messages», как называется по-русски, обязателен ли он для Instagram Login

### Takeaway
По справке Instagram путь сейчас: профиль → меню → «Messages and story replies» → **«Message requests»** → раздел «Connected tools» → «Allow access to messages»; по-русски: «Сообщения и ответы на истории» → **«Запросы на переписку»** → «Подключенные инструменты» → «Разрешить доступ к сообщениям». Средний шаг переименован (раньше «Message controls» / «Управление сообщениями»), и документация Meta для разработчиков до сих пор приводит старое название. В документах именно по Instagram Login переключатель не упомянут вообще, но включить его всё равно нужно — см. выводы.

### Cited Findings
- **Официальный путь (EN)** [Meta official]: 1) «Go to your profile and tap the Menu icon in the top right»; 2) «Messages and story replies»; 3) «Message requests»; 4) под «Connected tools» включить «Allow access to messages». Статья помечена для платформ Computer, Android App, iPhone App, iPad App, Mobile Browser, Facebook Lite App, но шаги даны одним списком без разделения. — [Manage access to Instagram messages across apps | Instagram Help Center (EN)](https://www.facebook.com/help/instagram/791161338412168?locale=en_US) — открылась, заголовок «Manage access to Instagram messages across apps».
- **Официальный путь (RU)** [Meta official]: 1) «Откройте свой профиль и нажмите "Меню" в правом верхнем углу»; 2) «Сообщения и ответы на истории»; 3) «Запросы на переписку»; 4) в разделе «Подключенные инструменты» включить «Разрешить доступ к сообщениям». — [Управление доступом к сообщениям в Instagram из других приложений (RU)](https://www.facebook.com/help/instagram/791161338412168) — открылась, заголовок как в ссылке.
- Та же статья в справочном центре Meta для бизнеса: адрес открылся, отдал только заголовок «Управление доступом к сообщениям в Instagram из других приложений | Справочный центр Meta для бизнеса» [Meta official, только заголовок]. — [facebook.com/business/help/791161338412168](https://www.facebook.com/business/help/791161338412168)
- Что делает переключатель [Meta official]: включён — сообщения аккаунта могут просматривать и отправлять все, у кого есть одобренный доступ через Страницы Facebook, Meta Business Suite, Business Manager **или другие подключённые сторонние приложения**; выключен — сообщения доступны только в самом Instagram. Менять можно в любой момент; тем же доступом можно управлять в Meta Business Suite. — [Manage access to Instagram messages across apps (EN)](https://www.facebook.com/help/instagram/791161338412168?locale=en_US)
- Оговорка статьи [Meta official]: эти настройки относятся только к аккаунтам Instagram, подключённым к Страницам Facebook, Meta Business Suite, Business Manager или сторонним приложениям. — [там же (EN)](https://www.facebook.com/help/instagram/791161338412168?locale=en_US)
- **Расхождение внутри Meta**: документация для разработчиков (руководство по варианту с Facebook Login) до сих пор пишет: «Instagram professional accounts will need to enable the connected tools toggle under message controls settings.» и путь «Instagram Settings > Messages and story replies >Message controls > Connected Tools > toggle Allow Access to Messages» [Meta official]. — [Get started with Instagram Messaging](https://developers.facebook.com/documentation/business-messaging/instagram-messaging/get-started) — открылась, заголовок «Get started with Instagram Messaging». Этому противоречит справка: [Manage access to Instagram messages across apps (EN)](https://www.facebook.com/help/instagram/791161338412168?locale=en_US) («Message requests»).
- Ещё одно название того же среднего шага: в русской статье про запросы на переписку (шаги для компьютерной версии) — «Сообщения и ответы на истории» → **«Настройки сообщений»** [Meta official]. — [Управление запросами на переписку в Instagram (RU)](https://www.facebook.com/help/instagram/585369912141614) — открылась, заголовок «Управление запросами на переписку в Instagram | Справочный центр Instagram».
- Сторонний источник 2026 года подтверждает новый путь: Profile → Menu → «Messages and story replies» → «Message requests» → под «Connected tools» включить «Allow access to messages»; там же сказано, что инструкции вида «Settings → Privacy → Messages» устарели [third-party; опубликовано 20.08.2026, обновлено 30.10.2026]. — [CreatorFlow: Instagram DM Automation Permissions: 7-Step Checklist](https://creatorflow.so/blog/instagram-dm-automation-permissions-checklist/) — открылась.
- Старые русские названия [third-party, дата 03.10.2024]: «Настройки и конфиденциальность» (Settings and privacy) → «Сообщения и ответы на истории» (Messages and story replies) → «Управление сообщениями» (Message controls) → «Разрешить доступ к сообщениям» (Allow access to messages). — [SendPulse: Чек-лист по решению возможных проблем при подключении Instagram и Facebook чат-бота](https://sendpulse.com/ru/knowledge-base/chatbot/instagram/troubleshooting-instagram-chatbot) — открылась.
- Ещё один сторонний вариант русских названий (перевод, вероятно машинный): «Настройки» → «Ответы на сообщения и истории» → «Управление сообщениями» → «Разрешить доступ к сообщению» [third-party; обновлено 10.09.2026]. — [respond.io: Быстрый старт Instagram](https://respond.io/ru/help/channels/instagram) — открылась.
- **Обязателен ли переключатель для Instagram Login**: в открытых мной документах именно по Instagram Login переключатель **не упоминается ни разу** [Meta official, отсутствие упоминания] — проверены: [Get started with Instagram API with Instagram Login](https://developers.facebook.com/docs/instagram-platform/instagram-api-with-instagram-login/get-started), [Send Messages](https://developers.facebook.com/docs/instagram-platform/instagram-api-with-instagram-login/messaging-api) (заголовок «Send Messages»), [Get Conversations](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-instagram-login/conversations-api) (заголовок «Get Conversations»), [Business Login for Instagram](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-instagram-login/business-login) (заголовок «Business Login for Instagram»), [Create a Meta app for the Instagram API](https://developers.facebook.com/documentation/instagram-platform/create-an-instagram-app), [Set up Instagram Webhooks](https://developers.facebook.com/documentation/instagram-platform/webhooks/setup) — все открылись.
- Сторонние сервисы, подключающие аккаунт входом через Instagram, требуют включить переключатель как шаг подготовки: respond.io — «Шаг 2: разрешить доступ к сообщениям», затем «Войдите, используя свой бизнес-аккаунт в Instagram» [third-party, обновлено 10.09.2026]. — [respond.io: Быстрый старт Instagram](https://respond.io/ru/help/channels/instagram)
- SendPulse для «прямого подключения через Instagram»: в аккаунте нужно предоставить доступ к сообщениям; проверять в «Разрешения сайтов» → «Приложения и сайты» → вкладка «Активные» → у приложения «Просмотреть и редактировать» — все разрешения должны быть выданы [third-party, 03.10.2024]. — [SendPulse: чек-лист](https://sendpulse.com/ru/knowledge-base/chatbot/instagram/troubleshooting-instagram-chatbot)
- Разработчик на форуме Meta, работающий именно через Instagram Login (graph.instagram.com, v26.0), описывает свою настройку как «"Allow access to messages" enabled under Connected Tools» — то есть настройка в этом варианте существует и её включают [third-party, сообщение на форуме Meta, «около 2 месяцев назад», ответа сотрудников Meta нет]. — [Meta Developer Community: Instagram Login messages webhook missing for real inbound DM while Conversations API sees it](https://developers.facebook.com/community/threads/2029428894384878/) — открылась.

### Inferences
- [inference] Включать переключатель нужно и при Instagram Login: формулировка справки покрывает «другие подключённые сторонние приложения», сторонние сервисы с входом через Instagram этого требуют, а вреда от включения нет. Прямого предложения Meta «для Instagram Login обязательно» я не нашёл.
- [inference] Из оговорки справки («настройки относятся только к аккаунтам, подключённым к … сторонним приложениям») следует подводный камень: у только что созданного профессионального аккаунта раздела «Подключенные инструменты» может не быть до первого подключения приложения. Тогда порядок такой: сначала вход через Instagram в приложение бота (выдача разрешений), затем проверка переключателя. Прямо это в справке не сказано.
- [inference] В инструкции для владельца стоит писать путь «по смыслу» с обоими названиями среднего шага: «Запросы на переписку» (так в справке сейчас), а если такого пункта нет — «Настройки сообщений» или «Управление сообщениями».
- [inference] Переключатель есть только у профессионального аккаунта; если его нет вовсе — сначала проверить тип аккаунта (раздел 1).

### Gaps
- Нет официального предложения Meta, что переключатель обязателен (или не обязателен) именно для Instagram Login.
- Не подтверждено, доступен ли переключатель на instagram.com (статья помечена и для «Computer», но шаги написаны как для приложения: «tap the Menu icon in the top right»).
- Какое именно название среднего шага увидит владелец («Запросы на переписку» / «Настройки сообщений» / «Управление сообщениями») — зависит от версии приложения; проверить на телефоне.

---

## 3. Как аккаунт Instagram принимает приглашение «Instagram tester» от приложения Meta

### Takeaway
В текущей документации Meta по Instagram Platform шаг «принять приглашение тестировщика» не описан нигде — официальной страницы с путём нет. Сторонние инструкции дают: instagram.com → «Settings» → «Website permissions» → «Apps and websites» → вкладка «Tester invites» → «Accept», прямая ссылка `https://www.instagram.com/accounts/manage_access/`; адрес сегодня не выдаёт ошибку, а отправляет на вход с возвратом на эту же страницу, но само содержимое без входа проверить нельзя.

### Cited Findings
- Что говорит Meta о добавлении аккаунта в приложение [Meta official]: «Add an Instagram account. This account must be public. Multiple accounts can be added for multiple testers.»; «You can add or remove accounts at any time by clicking App Roles > Roles … or Instagram > API Setup with Instagram login in the left-side menu.»; «You will be prompted to login to your Instagram account.»; «Assign an Instagram account to get access tokens for testing Instagram API calls and webhooks subscriptions.» Где пользователь Instagram принимает приглашение — страница не говорит. — [Create a Meta app for the Instagram API](https://developers.facebook.com/documentation/instagram-platform/create-an-instagram-app) — открылась, заголовок «Create a Meta app for the Instagram API».
- В оглавлении всей документации Instagram Platform нет ни одного документа со словом «tester» [Meta official, наблюдение]. — [llms.txt — индекс документации Instagram Platform](https://developers.facebook.com/documentation/instagram-platform/llms.txt) — открылся.
- Требование к тестировщикам [Meta official]: «Your app testers must have a role on your app, grant your app access to all the required permissions, and have a role on the Instagram professional account that owns the app.» — [Send Messages](https://developers.facebook.com/docs/instagram-platform/instagram-api-with-instagram-login/messaging-api)
- Уровни доступа [Meta official]: «Standard Access if your app serves Instagram professional accounts you own or manage»; «Advanced Access if your app serves Instagram professional accounts you don't own or manage». — [Send Messages](https://developers.facebook.com/docs/instagram-platform/instagram-api-with-instagram-login/messaging-api); также «Standard Access … is intended for apps that will only be used by people who have roles on them» — [Instagram Platform overview](https://developers.facebook.com/docs/instagram-platform/overview)
- Где принимать приглашение [third-party, без даты]: принять приглашение тестировщика «in the Apps and Websites section of the profile settings», ссылка `https://www.instagram.com/accounts/manage_access/`; ошибка «Insufficient developer role» означает, что аккаунт Instagram не добавлен тестировщиком в приложении Meta (или приглашение не принято). В панели Meta: App Roles → «Add People» → «Instagram Tester» → ввести имя аккаунта → «Add». — [Postiz Documentation: Instagram](https://docs.postiz.com/providers/instagram) — открылась.
- Состояние адреса `https://www.instagram.com/accounts/manage_access/` сегодня [наблюдение в сессии]: без входа открывается форма входа Instagram; в ссылках формы стоит параметр возврата `next=https://www.instagram.com/accounts/manage_access/?__coig_login=1` (итоговый адрес при прямом запросе: `https://www.instagram.com/accounts/login/?next=…/accounts/manage_access/…`, код 200). Это не ошибка 404, но содержимое страницы и наличие вкладки «Tester invites» без входа в аккаунт подтвердить нельзя. — [instagram.com/accounts/manage_access/](https://www.instagram.com/accounts/manage_access/) — открылась как страница входа «Instagram».
- Официальная статья про раздел «Приложения и сайты» (русский) [Meta official]: «Ещё» (три полоски, левый нижний угол) → «Настройки» → раздел «Ваше приложение и медиафайлы» → **«Разрешения сайта»** → **«Приложения и сайты»**; статусы приложений — «Активно», «Просрочено», «Удалено». Про приглашения тестировщиков статья ничего не говорит. — [Как управлять настройками конфиденциальности для приложений и сайтов, где для входа или подключения использовался аккаунт Instagram? (RU)](https://www.facebook.com/help/instagram/1144624522593085) — открылась, заголовок как в ссылке.
- Русские названия того же раздела у стороннего сервиса: «Настройки» → «Разрешения сайтов» → «Приложения и сайты» → вкладка «Активные» [third-party, 03.10.2024]. — [SendPulse: чек-лист](https://sendpulse.com/ru/knowledge-base/chatbot/instagram/troubleshooting-instagram-chatbot)
- Chatwoot (вход через Instagram): тестировщика добавляют кнопкой «Add People» с ролью Instagram Tester; где принимать приглашение — не сказано; «To receive web hooks, app mode should be set to "Live"» [third-party, без даты]. — [Chatwoot: Set up Instagram Business Login for Chatwoot](https://developers.chatwoot.com/self-hosted/configuration/features/integrations/instagram-via-instagram-business-login) — открылась.
- Требование режима Live у самой Meta [Meta official]: «Your app must be published or **Live** to receive notifications for app users.» — [Set up Instagram Webhooks](https://developers.facebook.com/documentation/instagram-platform/webhooks/setup) — открылась, заголовок «Set up Instagram Webhooks».

### Inferences
- [inference] Вкладка «Tester invites» исторически есть на сайте instagram.com; в мобильном приложении её наличие не подтверждено ни одним открытым мной источником. Владельцу давать путь через браузер: войти на instagram.com под аккаунтом компании и открыть `https://www.instagram.com/accounts/manage_access/`.
- [inference] Русское название вкладки «Tester invites» не подтверждено ни одним источником (вероятные варианты — «Приглашения для тестировщиков» / «Приглашения тестировщиков»). В инструкции писать: «вкладка с приглашениями тестировщиков (Tester invites)».
- [inference] Возможно, что при добавлении аккаунта через панель «Instagram → API setup with Instagram login → Add account» (где Meta пишет «You will be prompted to login to your Instagram account») отдельное принятие приглашения не требуется: вход и согласие происходят прямо в этом окне. Meta этого прямо не утверждает; запасной путь — принятие приглашения на странице manage_access.
- [inference] Аккаунт компании уже открытый (профессиональный аккаунт нельзя закрыть), поэтому требование «This account must be public» для него выполняется автоматически; оно важно для второго, личного тестового аккаунта, если его тоже будут добавлять в приложение.

### Gaps
- Нет действующей официальной страницы Meta с описанием принятия приглашения «Instagram tester» (в индексе документации слова «tester» нет).
- Не подтверждено содержимое `https://www.instagram.com/accounts/manage_access/` после входа в ноябре 2026 (нужен вход в аккаунт) и точное название вкладки на русском.
- Не подтверждено, есть ли «Tester invites» в мобильном приложении.
- Сторонние инструкции с путём «Website permissions → Apps and websites → Tester invites» найдены только в поисковой выдаче, без дат, и относятся в основном к закрытому в декабре 2024 Basic Display API; их страницы в этой сессии не открывались, поэтому ссылок на них нет.

---

## 4. Двухфакторная аутентификация: путь и статья

### Takeaway
Двухфакторная аутентификация настраивается теперь через Центр аккаунтов: «Настройки» → «Больше настроек в Центре аккаунтов» (See more in Accounts Center) → «Пароль и безопасность» (Password and security) → «Двухфакторная аутентификация» (Two-factor authentication) → выбрать аккаунт → выбрать способ. Meta рекомендует приложение для аутентификации.

### Cited Findings
- **Официальные шаги (RU, изложены для компьютерной версии)** [Meta official]: 1) «Ещё» в левом нижнем углу → «Настройки»; 2) «Больше настроек в Центре аккаунтов» → «Пароль и безопасность»; 3) «Двухфакторная аутентификация» → выбрать аккаунт; 4) выбрать способ и следовать указаниям на экране. Способы: приложение для аутентификации (рекомендуется), SMS, WhatsApp (для WhatsApp сначала должна быть включена проверка по SMS). — [Защита Аккаунта Meta с помощью двухфакторной аутентификации | Справочный центр Instagram (RU)](https://www.facebook.com/help/instagram/566810106808145) — открылась, заголовок как в ссылке.
- Английские названия тех же шагов: «Click More in the bottom left, then Settings. Click See more in Accounts Center, then Password and security. Click Two-factor authentication, then select an account.»; английский заголовок статьи — «Securing your Meta Account with two-factor authentication» [Meta official, но английский текст получен только из поисковой выдачи по этой статье, сама английская версия не открывалась]. — [та же статья](https://www.facebook.com/help/instagram/566810106808145)
- Адрес `help.instagram.com/566810106808145` моему инструменту отдал только оболочку «Help Center» [наблюдение]. — [help.instagram.com/566810106808145](https://help.instagram.com/566810106808145)

### Что изменилось в 2025–2026
- Статья теперь называется про «Аккаунт Meta» («Securing your Meta Account…»), а настройка находится в Центре аккаунтов, а не в настройках самого Instagram [Meta official]. — [Защита Аккаунта Meta… (RU)](https://www.facebook.com/help/instagram/566810106808145)

### Inferences
- [inference] В мобильном приложении путь тот же по смыслу: профиль → меню → «Настройки и действия» → блок «Центр аккаунтов» вверху → «Пароль и безопасность» → «Двухфакторная аутентификация». Точные русские названия для телефона в открытой статье не приведены (шаги даны в компьютерной раскладке).
- [inference] Для аккаунта, к которому привязан бот, лучше приложение для аутентификации, а не SMS: оно не зависит от доставки SMS в Кыргызстан и рекомендовано самой Meta. Сохранить резервные коды.
- [inference] Включение двухфакторной аутентификации само по себе не должно обрывать работу бота (бот работает по токену, а не по паролю); а вот смена пароля аккаунта может потребовать повторного входа в приложение бота — источника в этой сессии нет, считать предположением и проверить при первом случае.

### Gaps
- Английская версия статьи не открывалась напрямую; английские названия взяты из поискового фрагмента.
- Нет источника о том, что происходит с токеном Instagram Login при смене пароля или включении двухфакторной аутентификации.
- Доступность SMS-кодов для номеров Кыргызстана не проверялась.

---

## 5. Второй, личный аккаунт Instagram в роли «клиента» для тестов: ограничения

### Takeaway
Второй аккаунт создаётся из приложения: профиль → имя профиля вверху → «Добавить аккаунт Instagram» → «Создать новый аккаунт»; одновременно можно быть в 10 аккаунтах. Официальных ограничений по возрасту аккаунта для переписки я не нашёл; сообщения от аккаунта, не подписанного на компанию, попадают в «Запросы», и API их видит.

### Cited Findings
- Создание нового аккаунта (RU) [Meta official]: 1) открыть приложение, перейти в профиль; 2) нажать на имя профиля в правом верхнем углу (так в выдаче; в интерфейсе имя обычно слева вверху — проверить); 3) «Добавить аккаунт Instagram» → «Создать новый аккаунт»; 4) ввести новое имя профиля → «Далее»; 5) «Продолжить» → «Разрешить и продолжить» (профиль добавится в Центр аккаунтов) либо «Создать пароль», если добавлять в Центр аккаунтов не нужно; 6) добавить номер телефона или электронный адрес → «Далее»; 7) «Завершить регистрацию». — [Как добавить несколько профилей Instagram и переключаться между ними? (RU)](https://www.facebook.com/help/instagram/1682672155283228) — открылась, заголовок как в ссылке.
- «Вы можете войти одновременно не более чем в 10 аккаунтов.» [Meta official]. — [там же (RU)](https://www.facebook.com/help/instagram/1682672155283228); то же в английской статье о профессиональном аккаунте: «You can have up to 10 Instagram accounts logged in at once» — [Set up a professional Instagram account… (EN)](https://www.facebook.com/help/instagram/502981923235522?locale=en_US)
- Статья не содержит ограничений на повторное использование почты или телефона — сказано только, что нужно добавить одно из двух [Meta official, отсутствие упоминания]. — [там же (RU)](https://www.facebook.com/help/instagram/1682672155283228)
- Куда попадёт сообщение тестового «клиента» [Meta official]: «All new conversations from followers will initially appear in the Primary folder.»; «All new conversations from Instagram users who aren't followers of your app user will appear in the Requests folder.» — [Send Messages](https://developers.facebook.com/docs/instagram-platform/instagram-api-with-instagram-login/messaging-api)
- Бот может ответить только после того, как клиент написал первым: «Only after an Instagram user has sent your app user's Instagram professional account a message»; окно ответа: «For most user actions, it lasts 24 hours.» [Meta official]. — [Send Messages](https://developers.facebook.com/docs/instagram-platform/instagram-api-with-instagram-login/messaging-api)
- Аккаунт, добавляемый в приложение Meta как тестировщик, должен быть открытым: «This account must be public.» [Meta official]. — [Create a Meta app for the Instagram API](https://developers.facebook.com/documentation/instagram-platform/create-an-instagram-app)
- Для получения уведомлений приложение должно быть опубликовано: «Your app must be published or **Live** to receive notifications for app users.» [Meta official]. — [Set up Instagram Webhooks](https://developers.facebook.com/documentation/instagram-platform/webhooks/setup)
- Известная нерешённая проблема: при Instagram Login, приложении в режиме Live со Standard Access и включённом «Allow access to messages» уведомление о входящем сообщении от обычного аккаунта не пришло, хотя то же сообщение читалось через Conversations API; то же наблюдалось в режиме разработки; ответа Meta в ветке нет [third-party, единичное сообщение на форуме Meta, «около 2 месяцев назад»]. — [Meta Developer Community: Instagram Login messages webhook missing…](https://developers.facebook.com/community/threads/2029428894384878/)

### Inferences
- [inference] Новый тестовый аккаунт, не подписанный на компанию, будет попадать в папку «Запросы» — это нормальное поведение и для API не помеха (см. раздел 6). Чтобы проверить оба пути, один раз написать без подписки и один раз — после подписки на аккаунт компании.
- [inference] При шаге 5 для тестового аккаунта выбирать «Создать пароль», а не «Разрешить и продолжить»: тогда тестовый аккаунт не попадёт в общий Центр аккаунтов с аккаунтом компании и останется по-настоящему отдельным «клиентом».
- [inference] Свежий аккаунт без фото и публикаций Instagram может ограничить как подозрительный (проверка по телефону, временный запрет на отправку сообщений). Официального источника нет; практический совет — добавить фото, имя и подождать день до тестов.
- [inference] Если уведомления от тестового аккаунта не приходят, первым делом добавить его в приложение Meta в роли Instagram Tester и принять приглашение (раздел 3): Standard Access по описанию Meta рассчитан на людей с ролями в приложении. Прямого предложения Meta о том, что отправитель сообщения обязан иметь роль, я не нашёл.

### Gaps
- Нет официального источника об ограничениях на отправку сообщений для недавно созданных аккаунтов.
- Нет открытой в этой сессии официальной страницы о том, сколько аккаунтов можно завести на одну почту или один номер телефона (поисковый фрагмент утверждал, что одна почта привязывается к одному аккаунту, но саму страницу я не открывал — не использовать как факт).
- Не установлено официально, должен ли отправитель («клиент») иметь роль в приложении, чтобы уведомление пришло при Standard Access.

---

## 6. Папка «Запросы» у бизнес-аккаунта и настройки, которые могут не пустить сообщения неподписчиков к API

### Takeaway
Сообщения от неподписчиков попадают в папку «Запросы» и доступны API; выпадают только запросы без активности 30 дней. Единственная настройка, которая реально отсекает новых клиентов, — полное отключение приёма запросов в «Сообщения и ответы на истории» → «Настройки сообщений» / «Запросы на переписку»: её нужно оставить включённой.

### Cited Findings
- Папки входящих профессионального аккаунта (русские названия) [Meta official]: **«Основная»** — все сообщения, уведомления включены; **«Общая»** — то, что отложено «на потом», уведомления по умолчанию выключены; **«Запросы»** — запросы на переписку от аккаунтов, на которые вы не подписаны; запрос не отмечается прочитанным, пока его не приняли или не отклонили; сюда же попадают запросы, скрытые настройками скрытых слов. Если ответить человеку или принять запрос, его следующие сообщения идут сразу в «Основную». — [О функциях Входящих Instagram Direct в профессиональном аккаунте | Справочный центр Instagram (RU)](https://www.facebook.com/help/instagram/1264898753662278) — открылась, заголовок как в ссылке. (Вариант в справке для бизнеса отдал только заголовок: [facebook.com/business/help/1264898753662278](https://www.facebook.com/business/help/1264898753662278).)
- Поведение со стороны API [Meta official]: новые переписки подписчиков — в Primary; новые переписки неподписчиков — в Requests; после ответа через приложение переписка переносится в General «regardless of the inbox settings»; «Messages in the Requests folder that have not been active for 30 days will not be returned in API calls.»; «Webhooks notifications or messages delivered via the API will not be considered as Read». — [Send Messages](https://developers.facebook.com/docs/instagram-platform/instagram-api-with-instagram-login/messaging-api)
- То же ограничение для чтения переписок: «Conversations that are within the Requests folder that have not been active for 30 days will not be returned in API calls.» [Meta official]. — [Get Conversations](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-instagram-login/conversations-api)
- Где настраивается приём запросов (RU, шаги для компьютерной версии) [Meta official]: 1) «Ещё» → «Настройки»; 2) в разделе «Взаимодействие с вами» → «Сообщения и ответы на истории»; 3) «Настройки сообщений»; 4) выбрать, отправлять ли запросы в папку «Запросы на переписку», **или отключить получение таких запросов полностью**. Там же раздел «Кто может добавлять вас в группы»: «Все в Instagram» или «Только люди, на которых вы подписаны в Instagram». — [Управление запросами на переписку в Instagram (RU)](https://www.facebook.com/help/instagram/585369912141614) — открылась. (Вариант в справке для бизнеса отдал только заголовок «Управление запросами на переписку в Instagram | Справочный центр Meta для бизнеса»: [facebook.com/business/help/585369912141614](https://www.facebook.com/business/help/585369912141614).)
- Примечания той же статьи [Meta official]: изменение этих настроек не влияет на рекламу с переходом в переписку — такие сообщения всё равно приходят; заблокированные люди не могут отправлять запросы. — [там же (RU)](https://www.facebook.com/help/instagram/585369912141614)
- Сторонний совет: изменить настройки конфиденциальности так, чтобы все чаты поступали сразу во входящие [third-party, обновлено 10.09.2026; текст переводной]. — [respond.io: Быстрый старт Instagram](https://respond.io/ru/help/channels/instagram)
- Ограничения самого API: «Group messaging is not supported.»; «Your app user must own any media or posts to be used in the message.» [Meta official]. — [Send Messages](https://developers.facebook.com/docs/instagram-platform/instagram-api-with-instagram-login/messaging-api)

### Inferences
- [inference] Если приём запросов от «остальных в Instagram» отключён, новый клиент-неподписчик просто не сможет написать — сообщения не будет ни в приложении, ни в API. Для агентства это означает потерю заявок, поэтому настройку оставить в положении «получать запросы».
- [inference] Принимать запросы вручную владельцу не нужно: бот отвечает через API, и после ответа переписка переходит в «Общую». Побочный эффект: уведомления в «Общей» по умолчанию выключены, а сообщения, доставленные через API, не считаются прочитанными — владелец в приложении может не увидеть уведомлений о переписках, которые ведёт бот; при желании включить уведомления для «Общей» в настройках.
- [inference] Фильтр «скрытых слов» может прятать часть запросов; приходят ли такие скрытые запросы в уведомлениях API — не установлено. До проверки фильтр оскорбительных слов для запросов лучше оставить как есть, но свои списки слов не добавлять.
- [inference] Групповые чаты бот не увидит (API их не поддерживает), поэтому настройка «Кто может добавлять вас в группы» на работу бота не влияет.

### Gaps
- Точные названия вариантов выбора в настройке запросов (в старых сторонних инструкциях — «Others on Instagram» → «Don't receive requests») на русском в открытой официальной статье не приведены.
- Не установлено, доставляются ли через API запросы, скрытые фильтром скрытых слов.
- Английская версия статьи о запросах не открывалась; английское название пункта шага 3 в ней не подтверждено (в статье о доступе к сообщениям — «Message requests», в документации разработчика — «Message controls»).

---

## 7. Доступен ли профессиональный аккаунт и API сообщений без ограничений для аккаунтов в Кыргызстане

### Takeaway
Ни одна открытая мной страница Meta не содержит ограничений по странам для профессионального аккаунта или API сообщений Instagram, и ни один найденный источник не упоминает ограничений для Кыргызстана. Прямого официального подтверждения «доступно в Кыргызстане» тоже нет — это пробел, закрывается практической проверкой на аккаунте владельца.

### Cited Findings
- В статье о профессиональных аккаунтах ограничений по странам нет [Meta official, отсутствие упоминания]. — [О профессиональных аккаунтах в Instagram (RU)](https://www.facebook.com/help/instagram/138925576505882)
- В статье о переходе на профессиональный аккаунт ограничений по странам нет [Meta official, отсутствие упоминания]. — [Set up a professional Instagram account… (EN)](https://www.facebook.com/help/instagram/502981923235522?locale=en_US)
- В обзоре платформы единственные условия — профессиональный аккаунт, уровень доступа и (для Advanced Access) проверка приложения и бизнес-верификация: «This access level requires App Review and Business Verification.» Стран в условиях нет [Meta official]. — [Instagram Platform overview](https://developers.facebook.com/docs/instagram-platform/overview)
- Для собственного аккаунта достаточно Standard Access: «Standard Access if your app serves Instagram professional accounts you own or manage» [Meta official]. — [Send Messages](https://developers.facebook.com/docs/instagram-platform/instagram-api-with-instagram-login/messaging-api)
- В таблице требований к уведомлениям для всех трёх вариантов входа указано, что бизнес-верификация «Required for production access» [Meta official]. — [Set up Instagram Webhooks](https://developers.facebook.com/documentation/instagram-platform/webhooks/setup)

### Inferences
- [inference] Кыргызстан не входит в число стран под эмбарго США, на которые ссылаются общие коммерческие условия Meta, поэтому оснований ожидать блокировки профессионального аккаунта или API нет. Сами коммерческие условия Meta в этой сессии не открывались — это вывод, а не цитата.
- [inference] Возможное практическое препятствие — не Instagram, а бизнес-верификация Meta (документы компании из Кыргызстана), если она понадобится для «production access». Это шаг в кабинете Meta для разработчиков, а не в Instagram, и относится к соседней теме исследования.

### Gaps
- Не найдено ни официального, ни стороннего источника, прямо говорящего о доступности (или недоступности) профессиональных аккаунтов Instagram и API сообщений в Кыргызстане.
- Не проверено, принимает ли бизнес-верификация Meta документы юрлиц Кыргызстана и нужна ли она на практике для получения уведомлений при работе только со своим аккаунтом (документация одновременно говорит про Standard Access для своих аккаунтов и про «Required for production access»).

---

## Сводка проверенных ссылок (все открывались 2026-11-05)

| Ссылка | Что вернула |
|---|---|
| https://www.facebook.com/help/instagram/502981923235522 | открылась; «Создание профессионального аккаунта Instagram для получения доступа к инструментам и настройкам для бизнеса или авторов» (RU), полный текст |
| https://www.facebook.com/help/instagram/502981923235522?locale=en_US | открылась; «Set up a professional Instagram account to access business or creator tools and controls» (EN), полный текст |
| https://www.facebook.com/business/help/502981923235522 | открылась; только заголовок (Справочный центр Meta для бизнеса) |
| https://help.instagram.com/502981923235522 | открылась как пустая оболочка «Help Center»; текст не читается инструментом |
| https://www.facebook.com/help/instagram/138925576505882 | открылась; «О профессиональных аккаунтах в Instagram» (RU) |
| https://www.facebook.com/help/instagram/791161338412168 | открылась; «Управление доступом к сообщениям в Instagram из других приложений» (RU), полный текст |
| https://www.facebook.com/help/instagram/791161338412168?locale=en_US | открылась; «Manage access to Instagram messages across apps» (EN), полный текст |
| https://www.facebook.com/business/help/791161338412168 | открылась; только заголовок |
| https://help.instagram.com/791161338412168 | пустая оболочка «Help Center» |
| https://www.facebook.com/help/instagram/585369912141614 | открылась; «Управление запросами на переписку в Instagram» (RU) |
| https://www.facebook.com/business/help/585369912141614 | открылась; только заголовок |
| https://www.facebook.com/help/instagram/1264898753662278 | открылась; «О функциях Входящих Instagram Direct в профессиональном аккаунте» (RU) |
| https://www.facebook.com/business/help/1264898753662278 | открылась; только заголовок |
| https://www.facebook.com/help/instagram/1144624522593085 | открылась; «Как управлять настройками конфиденциальности для приложений и сайтов, где для входа или подключения использовался аккаунт Instagram?» (RU) |
| https://www.facebook.com/help/instagram/566810106808145 | открылась; «Защита Аккаунта Meta с помощью двухфакторной аутентификации» (RU) |
| https://help.instagram.com/566810106808145 | пустая оболочка «Help Center» |
| https://www.facebook.com/help/instagram/1682672155283228 | открылась; «Как добавить несколько профилей Instagram и переключаться между ними?» (RU) |
| https://www.instagram.com/accounts/manage_access/ | открылась как форма входа Instagram с возвратом на этот же адрес; содержимое без входа недоступно |
| https://developers.facebook.com/docs/instagram-platform/overview | открылась; «Instagram Platform overview» |
| https://developers.facebook.com/docs/instagram-platform/instagram-api-with-instagram-login/get-started | открылась; «Get started with Instagram API with Instagram Login» |
| https://developers.facebook.com/docs/instagram-platform/instagram-api-with-instagram-login/messaging-api | открылась; «Send Messages» |
| https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-instagram-login/conversations-api | открылась; «Get Conversations» |
| https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-instagram-login/business-login | открылась; «Business Login for Instagram» |
| https://developers.facebook.com/documentation/instagram-platform/create-an-instagram-app | открылась; «Create a Meta app for the Instagram API» |
| https://developers.facebook.com/documentation/instagram-platform/webhooks | открылась; «Instagram Webhooks» |
| https://developers.facebook.com/documentation/instagram-platform/webhooks/setup | открылась; «Set up Instagram Webhooks» |
| https://developers.facebook.com/documentation/instagram-platform/llms.txt | открылся; индекс документации |
| https://developers.facebook.com/documentation/business-messaging/instagram-messaging/get-started | открылась; «Get started with Instagram Messaging» (вариант с Facebook Login) |
| https://developers.facebook.com/community/threads/2029428894384878/ | открылась; ветка форума «Instagram Login messages webhook missing for real inbound DM while Conversations API sees it» |
| https://respond.io/ru/help/channels/instagram | открылась; «Быстрый старт Instagram», обновлено 10.09.2026 |
| https://respond.io/ru/blog/how-to-switch-to-business-account-on-instagram | открылась; «Как перейти к Деловому Аккаунту в Instagram [Июль 2023]», изменено 02.10.2026 |
| https://sendpulse.com/ru/knowledge-base/chatbot/instagram/troubleshooting-instagram-chatbot | открылась; чек-лист, обновлено 03.10.2024 |
| https://creatorflow.so/blog/instagram-dm-automation-permissions-checklist/ | открылась; опубликовано 20.08.2026, обновлено 30.10.2026 |
| https://docs.postiz.com/providers/instagram | открылась; «Instagram» (Postiz), без даты |
| https://developers.chatwoot.com/self-hosted/configuration/features/integrations/instagram-via-instagram-business-login | открылась; «Set up Instagram Business Login for Chatwoot», без даты |
