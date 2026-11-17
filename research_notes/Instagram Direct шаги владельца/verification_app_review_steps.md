# Бизнес-портфолио Meta, подтверждение компании (Business Verification) и App Review для instagram_business_manage_messages + Human Agent — пошагово, состояние на 5 ноября 2026

Условные метки: **[Meta official]** — текст со страницы Meta, открытой в этой сессии; **[third-party]** — сторонний источник; **[inference]** — мой вывод. После каждой ссылки в скобках: открылась ли страница 2026-11-05 и её заголовок.

Ограничения сессии, влияющие на достоверность (важно для автора отчёта):
- Страницы developers.facebook.com читались через инструмент, который пересказывает страницу и даёт только короткие дословные цитаты (до ~120 знаков). Всё, что ниже стоит в кавычках на английском, — дословно; длинные предложения составлены из идущих подряд фрагментов. Остальное — пересказ.
- Статьи Справочного центра Meta для бизнеса (facebook.com/business/help/…) открываются, но отдают анонимному читателю только заголовок, тело статьи не читается. Их содержание ниже взято из выдачи поиска (сниппеты Meta) и сторонних пересказов и помечено соответственно.
- Все адреса business.facebook.com/… без входа показывают только «Войти в аккаунт Meta Business Suite», поэтому названия кнопок внутри кабинета в этой сессии НЕ проверены на экране.
- Stack Overflow и Reddit недоступны поисковому инструменту; web.archive.org недоступен.

---

## 1. Уровень доступа сегодня: точные формулировки Meta (Standard / Advanced Access, Business Verification, Live) и отчёты из первых рук

### Takeaway
Противоречие между страницами Meta на 5 ноября 2026 сохраняется: «Overview», «Send Messages» и «App Review for Instagram API» говорят, что приложению для собственного аккаунта достаточно Standard Access и App Review не требуется; таблица требований к вебхукам (теперь на отдельной странице «Set up Instagram Webhooks») для Instagram Login по-прежнему требует «Advanced Access» и «Business verification: Required for production access». Новое по сравнению с тем, что описано в задании: (1) раздел Requirements переехал со страницы Webhooks на страницу webhooks/setup, появился третий столбец «Unified Login»; (2) страница создания приложения прямо требует подключить приложение к компании с пройденным Business Verification, чтобы его опубликовать. Отчётов 2026 года из первых рук именно про «Instagram Login + Live + Standard Access» не найдено.

### Cited Findings

**Overview** — [Instagram Platform overview](https://developers.facebook.com/docs/instagram-platform/overview) (открылась; заголовок «Instagram Platform overview»; тот же текст по новому адресу [overview.md](https://developers.facebook.com/documentation/instagram-platform/overview.md) — открылась):
- [Meta official] "There are two access levels available to your app: Standard Access and Advanced Access."
- [Meta official] "Standard Access is the default access level for all apps and limits the data your app can get." "It is intended for apps that will only be used by people who have roles on them," "during app development, or for testing your app."
- [Meta official] "If your app only serves your Instagram professional account or an account you manage," "Standard Access is all your app needs."
- [Meta official] "Advanced Access is the access level required if your app serves Instagram professional accounts" "that you don't own or manage" "and can be used by app users who do not have a role on your app" "or a role on a business portfolio that has claimed your app." "This access level requires App Review and Business Verification."
- [Meta official] "Because of the limited scope of Standard Access, some features might not work properly" "until your app has been granted Advanced Access." "This might limit the functionality of any test apps you use."
- [Meta official] "Your app must complete Meta App Review to be granted Advanced Access."
- [Meta official] "You must complete Business Verification if your app requires Advanced Access;" "if your app will be used by app users who do not have a Role on the app itself," "or a Role in a Business that has claimed the app."
- [Meta official] О Human Agent на той же странице: "The Human Agent feature allows your app to have a human agent respond to user messages" "using the human_agent tag within 7 days of a user's message."
- [Meta official] Слова «Live mode» на странице Overview нет (слово Live встречается только про Instagram Live comments).
- [Meta official] Разрешения и функции для Instagram Login, перечисленные на странице: instagram_business_basic, instagram_business_content_publish, instagram_business_manage_comments, instagram_business_manage_messages, Human Agent.

**Messaging API** — [Send Messages](https://developers.facebook.com/docs/instagram-platform/instagram-api-with-instagram-login/messaging-api) (открылась; заголовок «Send Messages»; тот же текст: [messaging-api.md](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-instagram-login/messaging-api.md) — открылась):
- [Meta official] Раздел Requirements → Access Level: "Advanced Access if your app serves Instagram professional accounts you don't own or manage"; "Standard Access if your app serves Instagram professional accounts you own or manage" "or have added to your app in the App Dashboard;" "Some features may not work properly until your app has been granted Advanced Access".
- [Meta official] "Your app testers must have a role on your app, grant your app access to all the required permissions" "and have a role on the Instagram professional account that owns the app".
- [Meta official] "your app can tag the response to use the separate 7-day Human Agent window"; стандартное окно: "For most user actions, it lasts 24 hours".
- [Meta official] Business Verification, App Review и Live mode на этой странице не упоминаются.

**Webhooks** — [Instagram Webhooks](https://developers.facebook.com/docs/instagram-platform/webhooks) (открылась; заголовок «Instagram Webhooks»):
- [Meta official] Таблицы требований на этой странице больше нет: "The following sections moved to the Webhooks setup guide:" — среди них «Requirements».
- Новая страница: [Set up Instagram Webhooks](https://developers.facebook.com/documentation/instagram-platform/webhooks/setup) (открылась; заголовок «Set up Instagram Webhooks»; также [setup.md](https://developers.facebook.com/documentation/instagram-platform/webhooks/setup.md) — открылась):
  - [Meta official] "Your app must be published or Live to receive notifications for app users."
  - [Meta official] Таблица Requirements, столбцы: Unified Login / Instagram Login / Facebook Login. Столбец «Instagram Login»: строка Access level — "Advanced Access"; строка Business verification — "Required for production access" (то же значение во всех трёх столбцах). Столбец Facebook Login: "Advanced Access for `comments` and `live_comments`".
  - [Meta official] Слов "Standard Access" и "app role" на странице нет; сносок, смягчающих требование Advanced Access для Instagram Login, нет.
  - [Meta official] Включение подписки: POST на ребро `/subscribed_apps` аккаунта на хосте graph.instagram.com с Instagram User access token; успешный ответ `{"success": true}` (пересказ).

**App Review для Instagram** — [App Review for Instagram API](https://developers.facebook.com/docs/instagram-platform/app-review) (открылась; заголовок «App Review for Instagram API»; также [app-review.md](https://developers.facebook.com/documentation/instagram-platform/app-review.md) — открылась):
- [Meta official] Таблица сценариев, заголовок: "| Development scenario | Login type | Access level | App Review |"; строка: "My app is only for a business I own or manage. | No login or Instagram Login | Standard Access | Not required".
- [Meta official] "Your app must complete App Review before it can request permissions with Advanced Access" (… "from any app user").
- [Meta official] Для сценария Tech Provider (обслуживание многих компаний) — Advanced Access и App Review обязательны (пересказ таблицы).

**Создание приложения** — [Create a Meta app for the Instagram API](https://developers.facebook.com/documentation/instagram-platform/create-an-instagram-app) (открылась; заголовок «Create a Meta app for the Instagram API»):
- [Meta official] "You're required to connect your app to a business that has completed Business Verification" "before you can publish your app." и "you can connect a business now or at any time during the development process".
- [Meta official] "Instagram requires successful completion of the App Review process before your app can access live data."
- [Meta official] "If you have requested the instagram_business_manage_messages permission" "the Human Agent feature is added automatically."

**Режимы приложения** — [App Modes](https://developers.facebook.com/documentation/development/build-and-test/app-modes) (открылась; заголовок «App Modes»):
- [Meta official] Development: "can only request permissions from role users". Live: "Apps in Live mode can request permissions from anyone" — но "only permissions approved through App Review"; "only features approved through App Review are active for app users".
- [Meta official] "permissions with Standard Access can only be requested from role users"; "Standard Access features are only active for role users" (инструмент отнёс эти фразы к подразделу про consumer-приложения; точную привязку к типу приложения я не проверил).
- [Meta official] "You should only switch the app to Live mode after you have completed app development and have completed App Review." Переключатель: "App administrators can use the app mode toggle in the App Dashboard toolbar to switch between modes."

**Уровни доступа (общая страница Graph API)** — [Уровни доступа](https://developers.facebook.com/docs/graph-api/overview/access-levels) (открылась в русской версии; заголовок «Уровни доступа - Разработка приложений с Meta»):
- [Meta official] «Стандартный доступ предназначен для приложений, которые будут использоваться только людьми, имеющими в них какую-либо роль.»
- [Meta official] «Приложения могут запрашивать разрешения расширенного уровня доступа у любого своего пользователя»; «Однако чтобы получить расширенный доступ, необходимо пройти процедуру подтверждения компании.»

**Отчёты из первых рук (все — third-party):**
- [third-party] n8n Community, тема «Instagram DMs webhooks work only in test mode», 27–30 августа 2025 (не 2026): приложение в Live, разрешения одобрены ревьюерами, но вебхук срабатывал "only triggered when I send direct messages from my Instagram account designated as a tester"; причина оказалась в том, что подписка вебхука не была привязана ("I thought that having the advanced Facebook permissions requests approved was enough, but I didn't know"). Тип входа не указан. — [n8n thread](https://community.n8n.io/t/instagram-dms-webhooks-work-only-in-test-mode/176851) (открылась)
- [third-party] Chatwoot issue #11578 (открыт 25 мая 2025, закрыт 19 сентября 2025 «not planned»): приложение в Development, путь через Facebook Login/Messenger; вебхук приходил (POST 200 OK), но вызов API падал с ошибкой: "App does not have Advanced Access to instagram_manage_messages permission" … "recipient user does not have role on app". 1 августа 2025 второй пользователь сообщил ту же ошибку. Исправление не зафиксировано. — [chatwoot #11578](https://github.com/chatwoot/chatwoot/issues/11578) (открылась)
- [third-party] Chatwoot discussion #7916, пост ZenDevMaster от 29 мая 2025 (с оговоркой «I believe», т.е. не подтверждённый тест): "it's possible to use Chatwoot - in Facebook App Live Mode - on your own facebook/whatsapp/insta accounts"; "You don't need to register as a Tech Provider or go through full advanced verification on all these permissions". — [chatwoot discussion #7916](https://github.com/orgs/chatwoot/discussions/7916) (открылась)
- [third-party] Chatwoot discussion #12191 (13 августа 2025 – 25 февраля 2026): автор 6 февраля 2026: "i was never able get meta to accept my app and i want to off load the process to someone"; причин отказа Meta не цитирует. — [chatwoot discussion #12191](https://github.com/orgs/chatwoot/discussions/12191) (открылась)
- [third-party] Chatwoot discussion #14428 (11 мая 2026, ответ 7 июля 2026): про старую схему через Facebook Page; про Standard/Advanced Access и роли ничего нет. — [chatwoot discussion #14428](https://github.com/orgs/chatwoot/discussions/14428) (открылась)
- [third-party] Conferbot, статья от 14 августа 2026 («Last verified August 2026»), общий совет продавца сервиса, не тест: "Public use of any of the messaging permissions requires Advanced Access."; Standard Access "only covers roles on the app."; "An app in Development mode only exchanges messages with people who have a role on the app." — [conferbot](https://www.conferbot.com/blog/instagram-messaging-api-not-working) (открылась)
- [third-party] singhamandeep.com (2026, продавец услуг App Review, общий совет): Standard Access покрывает аккаунты, которыми вы владеете/управляете или добавили в приложение; "Advanced Access for any permission also requires Business Verification." — [singhamandeep](https://singhamandeep.com/instagram-messaging-api-approval-getting-instagram_business_manage_messages-2026/) (открылась)

### Inferences
- [inference] Формулировки Overview и Messaging API по существу совпадают с тем, что было найдено 6–8 октября 2026 (как описано в задании). Изменилось размещение и состав таблицы вебхуков: она теперь на странице webhooks/setup, столбец называется «Instagram Login» (а не «Business Login for Instagram»), ячейка Business verification звучит как «Required for production access», добавлен столбец «Unified Login». Точный текст октябрьской версии у меня в этой сессии не открыт, сравнение сделано с описанием из задания.
- [inference] Документация Meta переехала с адресов /docs/… на /documentation/…; старые адреса /docs/instagram-platform/… по-прежнему открываются.
- [inference] Самая осторожная трактовка для владельца: рассчитывать, что для приёма сообщений от посторонних людей (без роли в приложении) в боевом режиме понадобятся и Business Verification (он нужен даже просто для публикации приложения — см. цитату со страницы создания приложения), и App Review на Advanced Access. Три страницы Meta говорят, что это необязательно, две — что обязательно; подтверждённого теста 2026 года нет.
- [inference] Все найденные сообщения «вебхуки приходят только от тестировщиков» относятся к 2025 году и либо к пути через Facebook Login, либо без указания типа входа; прямо на вопрос «Instagram Login + Live + Standard Access» они не отвечают.

### Gaps
- Отчётов 2026 года из первых рук про Instagram Login + Live + Standard Access (приходят или не приходят вебхуки messages от людей без роли) не найдено. Stack Overflow и Reddit поисковому инструменту недоступны; форум разработчиков Meta в выдаче не появился.
- Не удалось прочитать полный дословный текст страниц Meta (только короткие цитаты); возможны мелкие примечания, которые инструмент опустил.
- Страница FAQ по App Review [AR-FAQs](https://developers.facebook.com/documentation/resp-plat-initiatives/individual-processes/app-review/AR-FAQs) открылась, но отдала только навигацию без текста.

---

## 2. Бизнес-портфолио: где создать, поля, как добавить Instagram и разработчика, где подключить приложение

### Takeaway
Портфолио создаётся в Meta Business Suite на business.facebook.com (выпадающее меню слева вверху → «Create a business portfolio»); нужны название компании, имя и фамилия владельца, рабочий email, затем подтверждение письма. Приложение привязывается к портфолио со стороны App Dashboard: Settings → Basic → Verification. Названия кнопок внутри кабинета в этой сессии на экране не проверены (нужен вход).

### Cited Findings
- [Meta official] Официальная статья: «Как создать бизнес-портфолио в Meta Business Suite?» — [help/1710077379203657](https://www.facebook.com/business/help/1710077379203657) (открылась; заголовок на русском; тело статьи анонимно не читается). В выдаче поиска английский заголовок той же статьи: «Create a Business Portfolio in Meta Business Suite».
- [third-party] Шаги (360dialog, пересказ статьи Meta): 1) открыть business.facebook.com и войти личным профилем Facebook; 2) нажать выпадающее меню под Home слева вверху; 3) «Create a business portfolio»; 4) ввести название (должно совпадать с публичным названием компании, без спецсимволов); 5) имя, фамилия, рабочий email; 6) «Create» / «Create portfolio»; придёт письмо для подтверждения email. Один человек может создать не более двух портфолио; у каждого портфолио есть уникальный Business ID. — [360dialog: Meta Business Portfolio](https://docs.360dialog.com/docs/resources/meta-business-manager) (открылась)
- [Meta official] Адреса [business.facebook.com/overview](https://business.facebook.com/overview), [business.facebook.com/create](https://business.facebook.com/create) открываются, но без входа показывают только «Войти в аккаунт Meta Business Suite» (требуют входа; что именно за ними — не проверено).
- [Meta official] Статья про добавление Instagram: «Как добавить аккаунт Instagram в бизнес-портфолио?» — [help/620548115562686](https://www.facebook.com/business/help/620548115562686) (открылась; только заголовок).
- [Meta official, через сниппет поиска — тело статьи не открыто] Путь в Business settings: Accounts → Instagram accounts → синяя кнопка Add → «Connect your Instagram account» → ввести логин и пароль Instagram; добавлять могут только администраторы; аккаунт Instagram может принадлежать только одному портфолио.
- [Meta official] Статья про людей: «Добавление людей в бизнес-портфолио и назначение им объектов компании» — [help/2169003770027706](https://www.facebook.com/business/help/2169003770027706) (открылась; только заголовок). [через сниппет поиска] Приглашение: выбрать права в портфолио, затем объекты и права на них, отправить приглашение; ни у приглашающего, ни у приглашаемого аккаунт не должен быть отключён или ограничен.
- [Meta official] Привязка приложения к портфолио — со стороны разработчика: в App Dashboard открыть приложение → «Settings» > «Basic» > «Verification» → кнопка «Start Verification» (или ссылка «+ Business Verification») → шаг «Connect your app to a Business»: выбрать существующую компанию или создать новую. Подключить может любой с ролью Administrator в приложении; завершить подтверждение компании может только Admin в самой компании (пересказ). — [Business Verification (dev docs)](https://developers.facebook.com/docs/development/release/business-verification/) (открылась; заголовок «Business Verification»)
- [Meta official] "you can connect a business now or at any time during the development process" — [Create a Meta app for the Instagram API](https://developers.facebook.com/documentation/instagram-platform/create-an-instagram-app) (открылась)
- [Meta official] Список приложений разработчика [developers.facebook.com/apps/](https://developers.facebook.com/apps/) анонимно отдаёт «Страница не найдена - Meta for Developers» — т.е. работает только после входа.
- [Meta official] Создание приложения: "If you are on the App Dashboard, click Create App in the upper-right"; "Select the Other use case."; найти продукт Instagram → "Click Set up."; "API setup with Instagram login is automatically added to your app."; "Add an Instagram account. This account must be public."; вебхуки: "Click Configure." "Add your Callback URL." — [Create a Meta app for the Instagram API](https://developers.facebook.com/documentation/instagram-platform/create-an-instagram-app) (открылась)
- [Meta official] Меню в App Dashboard: "Instagram > API setup with Instagram business login"; кнопка "Generate token"; токен из App Dashboard живёт 60 дней (пересказ). — [Get started](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-instagram-login/get-started.md) (открылась; заголовок «Get started with Instagram API with Instagram Login»)

### Inferences
- [inference] Чтобы разработчик мог привязать приложение и чтобы владелец прошёл подтверждение, нужны две роли: разработчик — Administrator приложения; владелец (или разработчик) — человек с полным доступом (full control / Admin) в портфолио. Проще всего: владелец создаёт портфолио, приглашает разработчика с полным доступом, разработчик привязывает приложение, владелец проходит подтверждение.
- [inference] Русские названия в интерфейсе: «бизнес-портфолио», «Центр безопасности», «Подтверждение компании» — по заголовкам русских статей Meta; точные подписи кнопок («Создать бизнес-портфолио» и т.п.) в этой сессии не подтверждены.

### Gaps
- Тела статей Справочного центра не прочитаны; обязательные поля формы создания портфолио известны только из стороннего пересказа.
- Не подтверждён путь «Business settings → Accounts → Apps → Add» (добавление приложения по App ID со стороны портфолио) — источник в этой сессии не открыт.
- Не подтверждено, какой адрес сейчас основной для создания портфолио (overview, create или главная business.facebook.com): все три требуют входа.

---

## 3. Business Verification: где начинается, доступна ли кнопка заранее, шаги мастера, документы, языки, способы подтверждения, сроки, отказы, Кыргызстан

### Takeaway
Подтверждение запускается в Meta Business Suite → Security Center («Центр безопасности») → «Start verification», либо из App Dashboard приложения (Settings → Basic → Verification). Кнопка появляется только у «подходящего» портфолио — обычно после заполнения Business Info и привязки приложения; официальный срок решения — до 14 рабочих дней. Русский язык входит в список языков документов по стороннему пересказу статьи Meta; кыргызского в списке нет; отдельного списка документов для Кыргызстана и отчётов кыргызских ОсОО/ИП не найдено.

### Cited Findings

**Где начинается и когда доступна кнопка**
- [Meta official] Статьи: «О подтверждении компании в Meta Business Suite» — [help/1095661473946872](https://www.facebook.com/business/help/1095661473946872) (открылась; только заголовок); «Подтверждение компании в Meta Business Suite» — [help/2058515294227817](https://www.facebook.com/business/help/2058515294227817) (открылась; только заголовок; английская версия [en-gb](https://en-gb.facebook.com/business/help/2058515294227817) — открылась, заголовок «Verifying your business in Meta Business Suite»); «О Центре безопасности» — [help/216940652189296](https://www.facebook.com/business/help/216940652189296) (открылась; только заголовок).
- [Meta official, через сниппеты поиска — тела статей не открыты] Начать подтверждение в Meta Business Suite можно только если портфолио «eligible» и у вас полный доступ (full control); шаги начинаются в Security Center с кнопки «Start verification». Если в Security Center написано «Ineligible for verification», проходить подтверждение там не нужно — запрос может прийти от другого продукта. Если кнопки нет или она неактивна: портфолио сейчас не подходит, либо разработчик ещё не создал и не подключил приложение. Решение — до 14 рабочих дней.
- [Meta official] Запуск со стороны приложения: App Dashboard → "Settings" > "Basic" > "Verification" → «Start Verification» (или «+ Business Verification») → подключить приложение к компании; если компания уже подтверждена — процесс завершён, если нет — «Start Business Verification» в Business Manager, затем вернуться в Basic Settings (пересказ). Заголовок раздела: "Advanced Access now requires Business Verification."; "if your app requires advanced level access to permissions, you might need to complete" Business Verification; до завершения "all features will be inactive" для пользователей других компаний. — [Business Verification (dev docs)](https://developers.facebook.com/docs/development/release/business-verification/) (открылась)
- [Meta official] Адреса [business.facebook.com/settings/security](https://business.facebook.com/settings/security), [business.facebook.com/latest/settings/security_center](https://business.facebook.com/latest/settings/security_center) и [business.facebook.com/settings/info](https://business.facebook.com/settings/info) открываются, но показывают только «Войти в аккаунт Meta Business Suite» (нужен вход; какой из адресов действующий после входа — не проверено).
- [third-party] respond.io (dateModified 18 августа 2026): Business Settings > Security Center (business.facebook.com/settings/security) → «Start Verification»; если кнопки нет — заполнить на странице Business Info (business.facebook.com/settings/info) Legal name, Address, Website, Business phone number, после чего кнопка появляется. Нужны права администратора. — [respond.io](https://respond.io/help/whatsapp/meta-business-verification) (открылась)
- [third-party] 360dialog: «Meta Business Suite → Security Centre → Start Verification», ссылка на business.facebook.com/settings/security; кнопка появляется только у подходящего портфолио; сначала заполнить Business Info (legal name, address, phone, website). — [360dialog: Classic Business Verification](https://docs.360dialog.com/docs/resources/meta-business-verification/classic-business-verification) (открылась)

**Шаги мастера** — [third-party] [360dialog: Classic Business Verification](https://docs.360dialog.com/docs/resources/meta-business-verification/classic-business-verification) (открылась):
1. Security Center → «Start Verification».
2. Выбрать свою компанию из предложенного списка; если её нет — «None of these match» и переход к загрузке документов. Если есть — подтвердить данные, выбрать телефон, к которому есть доступ, «Next». После отправки данные править нельзя.
3. Получить код: SMS, звонок или email. Телефон доступен не во всех странах. Email должен быть на домене сайта (name@business.com для www.business.com; gmail не подходит).
4. Альтернатива: «Use Domain Verification», если домен уже подтверждён.
5. Ввести код → «Submit».
6. (Если компании не было в списке) загрузить документ, подтверждающий юридическое название: лицензия, учредительные документы, налоговая регистрация.
7. Загрузить документ с юридическим названием и адресом или телефоном: счёт за коммунальные услуги/связь, банковская выписка.
8. Ожидание — «up to 14 business days»; статус в Security Center.
9. Уведомление о результате.
- [third-party] Вариант шагов у respond.io: Start Verification → данные организации (name, address, phone, website) → выбрать способ получения кода → загрузить документы → ввести код → «Done». — [respond.io](https://respond.io/help/whatsapp/meta-business-verification) (открылась)
- [third-party] У Saurabh Dhar (10 сентября 2026) варианты кнопки: «My business isn't listed» или «None of these match». — [saurabhdhar: Business Verification Guide 2026](https://www.saurabhdhar.com/blog/meta-business-verification-guide-2026) (открылась)

**Документы и языки**
- [Meta official] Статья со списком: «Официальные документы, которые нужно загрузить для подтверждения компании» — [help/159334372093366](https://www.facebook.com/business/help/159334372093366) (открылась; только заголовок, списка не видно).
- [third-party, со ссылкой на эту статью Meta] Языки документов: "Arabic, Bengali, English, French, German, Greek, Hebrew, Hindi, Indonesian, Italian," "Japanese, Korean, Malaysian, Mandarin, Polish, Portuguese, Russian, Spanish, Thai, Turkish, Vietnamese." (21 язык; русский есть, кыргызского нет). "Supporting business documents must be in one of the following supported languages." Списки документов даны по странам (упомянуты США, ОАЭ) плюс общий список «Other countries»: "Certificate of formation or incorporation", "Utility bill like a phone or electricity bill". "Documents must be official, valid, and not expired." — [360dialog: Meta Business Verification](https://docs.360dialog.com/docs/resources/meta-business-verification) (открылась)
- [third-party] Для документов на других языках — английский перевод с официальными печатями бюро переводов; основные типы: Certificate/Articles of Incorporation, документ о регистрации или лицензия, государственный налоговый документ, выписка с банковского счёта компании, счёт за коммунальные услуги (только для адреса/телефона, название компании должно быть на нём). — [saurabhdhar: Business Verification Guide 2026](https://www.saurabhdhar.com/blog/meta-business-verification-guide-2026) (открылась)
- [third-party] Другие сторонние списки языков короче и русского не содержат (сведение из выдачи поиска, страницы не открывались) — т.е. источники расходятся.
- [third-party] Woztell: лицензия, документ о регистрации, налоговый документ с ИНН, свежий счёт или банковская выписка с названием и адресом, удостоверение личности подающего ("a government-issued ID such as a passport or driver's license"). — [woztell](https://support.woztell.com/portal/en/kb/articles/prepare-for-meta-business-verification) (открылась)

**Сроки**
- [Meta official, через сниппет поиска] до 14 рабочих дней.
- [third-party] respond.io: от 10 минут до 14 рабочих дней. — [respond.io](https://respond.io/help/whatsapp/meta-business-verification) (открылась)
- [third-party] Saurabh Dhar (наблюдения по 25+ случаям, не гарантия): простые случаи — часы; с доп. проверкой — 3–7 дней; сложные — 15 дней и более. — [saurabhdhar](https://www.saurabhdhar.com/blog/meta-business-verification-guide-2026) (открылась)
- [third-party] wab.kz (Казахстан): 3–4 рабочих дня, в другом месте «обычно от 1 до 2 рабочих дней». — [wab.kz](https://wab.kz/verifywb) (открылась)

**Причины отказа и обжалование**
- [Meta official] Статья: «Troubleshoot why your business can't be verified» (английский заголовок из выдачи поиска) — [help/2342133782492969](https://www.facebook.com/business/help/2342133782492969) (открылась; заголовок на русском, в пересказе инструмента: «Почему запрос на подтверждение компании отклонён в Центре безопасности Meta Business Suite»; тело не читается).
- [Meta official, через сниппет поиска] Типичные причины: неподходящий тип документа, самостоятельно составленные документы без официальной печати, несовпадение названия или адреса с Business settings; при отказе может быть доступно обжалование (appeal).
- [third-party] Перечень причин со ссылкой на документацию Meta: ложные сведения; нет полномочий представлять компанию; попытки обойти проверку; проблемы сайта (не открывается, нет HTTPS, битые ссылки); несовпадение названия/данных; несовпадение владельца юрлица и того, кто управляет портфолио; просроченные, нечитаемые, чужие документы. — [saurabhdhar](https://www.saurabhdhar.com/blog/meta-business-verification-guide-2026) (открылась)
- [third-party] respond.io: неполные данные организации; документы не открываются; данные в документах не совпадают с заявкой. Решение — посмотреть причину в Security Center, привести Business Info в соответствие, подать снова. — [respond.io](https://respond.io/help/whatsapp/meta-business-verification) (открылась)
- [third-party] 360dialog: после отказа — письмо от Meta; Security Center → «Contact Facebook» под сообщением об отказе, записать номер обращения, «Read More» открывает переписку с поддержкой. Документы должен загружать уполномоченный представитель самой компании, а не подрядчик. — [360dialog: Classic Business Verification](https://docs.360dialog.com/docs/resources/meta-business-verification/classic-business-verification) (открылась)

**Кыргызстан / Центральная Азия**
- [third-party] KulpunAi (кыргызский провайдер WhatsApp API, статья от 23 августа 2026, общий совет, не кейс): «Данные для верификации бизнеса: свидетельство о регистрации, ИНН, сайт с реквизитами и контактами»; Meta «сверяет название компании и реквизиты с публичными источниками»; путь с нуля «от нескольких дней до пары недель». Про язык документов, ОсОО/ИП ничего. — [kulpunai](https://kulpunai.com/blog/kak-podklyuchit-whatsapp-business-api) (открылась)
- [third-party] wab.kz (Казахстан, без даты, инструкция провайдера): ТОО — «Свидетельство о государственной регистрации юридического лица»; ИП — «Уведомление о начале деятельности»; адрес — свидетельство, банковская справка/выписка, счёт за коммунальные услуги; телефон — договор или счёт оператора связи, справка из банка; «Все документы должны быть чётко читаемыми», PDF/PNG/JPG; код — email, телефон, SMS или подтверждение домена. — [wab.kz](https://wab.kz/verifywb) (открылась)

### Inferences
- [inference] Кыргызстан, вероятнее всего, попадает под общий список «Other countries» (отдельные списки названы только для нескольких стран); прямого подтверждения нет.
- [inference] Документы на русском (свидетельство о госрегистрации юрлица от Минюста КР, документ о налоговой регистрации с ИНН, справка/выписка банка с названием и адресом) формально подходят по языку, если верен сторонний пересказ списка из 21 языка. Документы только на кыргызском надо сопровождать английским переводом с печатью бюро переводов.
- [inference] Кнопка «Start verification» до привязки приложения может быть недоступна; самый надёжный порядок: создать портфолио → заполнить Business Info → разработчик привязывает приложение через Settings → Basic → Verification → после этого владелец запускает подтверждение. Запросит ли Meta сначала заявку на Advanced Access, чтобы кнопка появилась, — источниками не подтверждено; страница разработчиков описывает запуск прямо из настроек приложения без такого условия.
- [inference] Звонок/SMS на кыргызский номер может быть недоступен («Phone may not be available in every country»), поэтому стоит заранее завести почту на домене сайта компании или подтвердить домен.

### Gaps
- Официальный список документов Meta и список языков дословно не прочитаны (статья 159334372093366 отдаёт только заголовок); есть ли в ней отдельная строка для Кыргызстана — неизвестно.
- Нет ни одного отчёта из первых рук о подтверждении ОсОО или ИП из Кыргызстана; по ИП неясно, принимает ли Meta индивидуальных предпринимателей без «названия компании».
- Русские подписи кнопок («Начать подтверждение» и т.п.) в кабинете не подтверждены.
- Официальная формулировка процедуры обжалования не прочитана.

---

## 4. Обязателен ли сайт на собственном домене и что на нём должно быть

### Takeaway
Официального текста Meta «сайт обязателен» в этой сессии не прочитано, но на практике сайт нужен: поле Website входит в Business Info и в мастер, подтверждение по email требует почту на домене сайта, а отсутствие юридического названия на сайте — частая причина отказа. Для App Review Meta тоже просит указать адрес сайта компании.

### Cited Findings
- [third-party] respond.io: Website — обязательное поле Business Info, без заполнения которого кнопка «Start Verification» не появляется; название, адрес, телефон, email и сайт должны совпадать с документами. — [respond.io](https://respond.io/help/whatsapp/meta-business-verification) (открылась)
- [third-party] 360dialog: сайт должен работать, быть с SSL и показывать те же название, адрес и телефон, что в Business Info; рабочий email — на том же домене; если торговое название отличается от юридического, показать связь в подвале сайта («Company ABC powered by Company D»). Частая причина отказа: "The legal business name not being present or visible on the business website." — [360dialog: Classic](https://docs.360dialog.com/docs/resources/meta-business-verification/classic-business-verification) (открылась); [360dialog: Meta Business Verification](https://docs.360dialog.com/docs/resources/meta-business-verification) (открылась)
- [third-party] Woztell: сайт должен быть рабочим и актуальным и "displays the legal name, address, and an email with the same domain"; почта на Gmail/Yahoo — причина отказа. — [woztell](https://support.woztell.com/portal/en/kb/articles/prepare-for-meta-business-verification) (открылась)
- [third-party] KulpunAi (Кыргызстан): если на сайте нет адреса, телефона или юридического лица, заявку отклоняют; готовить сайт «стоит начинать раньше, чем подключение канала». — [kulpunai](https://kulpunai.com/blog/kak-podklyuchit-whatsapp-business-api) (открылась)
- [Meta official] В App Review для приложения собственной компании: "Set the platform to Website" "(click the Add Platform button if you haven't set a platform yet)" "and use your business's website URL." — [Apps For Your Own Business](https://developers.facebook.com/documentation/business-messaging/instagram-messaging/app-review/apps-for-your-own-business) (открылась)
- [Meta official] Для App Review нужен адрес политики конфиденциальности: "The privacy policy URL that your app users can visit to view your privacy policy". — [App Review for Instagram API](https://developers.facebook.com/docs/instagram-platform/app-review) (открылась)

### Inferences
- [inference] Сайт на собственном домене с HTTPS, где в подвале или на странице «Контакты» указаны полное юридическое название (ОсОО «…»), адрес, телефон и email на этом же домене, плюс страница политики конфиденциальности, закрывает сразу три требования: Business Info, подтверждение по email/домену, поля App Review.

### Gaps
- Нет прочитанного официального текста Meta о том, можно ли вместо сайта указать страницу в соцсети и считается ли сайт строго обязательным.

---

## 5. App Review: где подаётся, что требуется по каждому разрешению, что должно быть готово заранее, сроки, типичные отказы

### Takeaway
Заявка подаётся в App Dashboard: App Review → Permissions and Features («Проверка приложения» → «Разрешения и функции») → «Request advanced access» → «Continue the Request» → данные о компании, вопросы об обработке данных, настройки приложения, инструкция для проверяющих, описание и видео по каждому разрешению → «Submit for Review». Заранее нужен как минимум один успешный вызов API по каждому разрешению в последние 30 дней; Meta обещает решение «within a week», сторонние источники в 2026 году говорят о 10–20 днях.

### Cited Findings

**Порядок подачи** — [Meta official] [App Review Submission Walkthrough](https://developers.facebook.com/documentation/resp-plat-initiatives/individual-processes/app-review/submission-guide) (открылась; заголовок «App Review Submission Walkthrough»):
- Предусловия: "Make sure you have completed app development and that it is ready for us to test."; иконка 1024x1024 в Settings > Basic > App Icon; минимум один успешный вызов API на каждое запрашиваемое разрешение — "Calls must be made within 30 days of submitting for App Review." (можно через приложение или Graph API Explorer).
- Шаг 1: App Review > Permissions and Features → найти разрешение → **Request advanced access**. Кнопка серая, "until a successful API has been logged in our system."; данные о вызове появляются "within 2 days of your successful API call." Затем **Continue the Request**.
- Шаг 1.5: если компания не подтверждена, может появиться требование пройти Business Verification.
- Шаг 2: вопросы об обработке данных (Data Handling Questions) — появляются, если подтверждение компании уже одобрено; оценка ответов "could take up to 30 seconds."
- Шаг 3: **Complete App Settings** — App Icon (без товарных знаков Meta), Privacy Policy URL, App Purpose («Yourself or your own business» или «Clients»), App Category, Primary Contact.
- Шаг 4: **Complete App Verification** — как проверяющим попасть в приложение; "Do not include your personal Meta Technologies app account's credentials."
- Шаг 5: в **Requested Permissions and Features** по каждому пункту — описание и видео; "Each permission and feature must have its own description. **Do not copy and paste.**"; "Any requested permission or feature missing a screen recording will not be approved."
- Шаг 6: **Submit for Review**, принять Platform Onboarding Terms.
- Срок: решение "within a week". После одобрения: "Any app user will be able to grant your app any permissions for which you have been approved." В Live переводить после App Review.
- [Meta official] Русские названия пунктов: панель «Проверка приложения» > «Разрешения и функции», кнопки «Получить стандартный уровень доступа» / «Получить расширенный уровень доступа». — [Уровни доступа](https://developers.facebook.com/docs/graph-api/overview/access-levels) (открылась)
- [third-party] Путь через продукт Instagram (шаблон Chatwoot): Basic settings → добавить платформу Website с адресом сайта; открыть продукт Instagram → «Go to App Review» → «Continue» → выбрать instagram_business_basic, instagram_business_manage_messages, human_agent → «Continue to App Review» → на странице заявок «Edit» → данные Business Account → Data Handling → настройки приложения → инструкция проверяющему → по каждому разрешению описание и видео → «Submit for Review». — [Chatwoot: Instagram App Review](https://developers.chatwoot.com/self-hosted/instagram-app-review.md) (открылась)

**Что требуется для Instagram** — [Meta official] [App Review for Instagram API](https://developers.facebook.com/docs/instagram-platform/app-review) (открылась):
- "App icon (1024x1024) – The icon for your app"; "The privacy policy URL that your app users can visit to view your privacy policy"; "App Category – The app category that best represents your app's functionality"; "The email, set in your Developer Settings, where App Review results and developer alert emails are sent".
- "Web or mobile Web is the only platform that currently supports Instagram API with Instagram Login."
- "If needed, provide any required test credentials for Meta reviewers to log into your app or website."
- "Upload a screencast showing the end-to-end user experience for that specific permission or feature."
- "To request Advanced Access to certain permissions, you need to make at least 1 successful API call".
- "Explain the meaning of buttons and other UI elements that are not immediately obvious"; интерфейс по возможности на английском, иначе подписи и подсказки (пересказ).

**Разрешение instagram_business_manage_messages** — [Meta official] [Permissions Reference](https://developers.facebook.com/docs/permissions/reference/instagram_business_manage_messages) (открылась; заголовок «Permissions Reference for Meta Technologies APIs»):
- Описание: "allows an app to access messages on an Instagram professional account." Допустимое использование: "The allowed usage for this permission is to view, manage and respond to messages" …
- Что писать: "Explain the messaging functionality your app offers to business customers who are onboarded onto the platform".
- Что показать в видео: "Demonstrate the complete Instagram login process on your app platform"; "Demonstrate your app sending a message to an Instagram user"; "Generate a cURL request that you can integrate into your app platform to send a message".
- Зависимость: "instagram_business_basic". Business Verification "is required for all apps making requests for Advanced Access".
- Для instagram_business_basic: "Demonstrate getting basic metadata, such as the username and ID, of an Instagram Business account profile"; "Selecting unneeded permissions is a common reason for rejection during app review."

**Приложение только для своей компании** — [Meta official] [Apps For Your Own Business](https://developers.facebook.com/documentation/business-messaging/instagram-messaging/app-review/apps-for-your-own-business) (открылась; заголовок «Apps For Your Own Business»). Внимание: страница относится к разделу «Messenger API support for Instagram» и называет разрешение instagram_manage_messages (путь через Facebook Login), а не instagram_business_manage_messages:
- "If your app is an automated experience or a custom inbox solution" "that can only process messages sent to your own Instagram Professional account" "follow these guidelines when completing App Review."
- Видео: "How to initiate a conversation with your app"; "How your app processes a message"; "How your app processes quick replies, ice breakers, or generic templates" "if you have implemented them"; "How your app processes rich media"; "How your app processes messages the sender unsent". "Make sure that the app you are recording is the same app that you are submitting for review," "otherwise your submission will be rejected."
- "Providing verification details is optional."; Credentials: "Leave this section blank."
- Описание: "Tell us if your app is an automated experience, a custom inbox solution, or both."; "Tell us how to initiate a conversation with your app."; "If your app is an automated experience, provide a set of commands we can test."; "Enter your Instagram profile handle."; Primary experience: «Automated» или «Live Agent».
- Обзорная страница раздела: "Before your app can be used by anyone other than people who have a direct role on the app itself," "it must first undergo App Review." — [App Review for Messenger API support for Instagram Apps](https://developers.facebook.com/documentation/business-messaging/instagram-messaging/app-review) (открылась)

**Требования к видео** — [Meta official] [Скринкасты](https://developers.facebook.com/docs/app-review/submission-guide/screen-recordings) (открылась в русской версии; заголовок «Скринкасты»):
- «Записывайте видео в высоком разрешении, в идеале 1080p или выше.»; «уменьшите разрешение монитора до 1440 и менее пикселей в ширину.»
- «Измените язык приложения на английский.»; «Добавьте субтитры и подсказки.»
- «Не записывайте звук. Наши проверяющие его не слушают.»
- «Запишите процесс входа от начала до конца.» (перед записью выйти из тестовых аккаунтов); показать выдачу разрешений целиком.
- «Убедитесь, что в записи экрана показано использование в приложении всех разрешений и функций в заявке.»
- Инструменты: Camtasia или Snagit; бесплатно — QuickTime или OBS (пересказ). Длина и формат файла на странице не указаны.

**Типичные ошибки (официально)** — [Meta official] [Распространенные ошибки](https://developers.facebook.com/docs/app-review/submission-guide/common-mistakes) (открылась в русской версии): приложение недоступно («Поэтому заранее убедитесь, что приложение работает и общедоступно.»); нет записи («Если для какого-либо разрешения (функции) такой записи не будет, оно будет отклонено.»); приложение не закончено («Если вы всё ещё работаете над приложением, заявка будет отклонена.»); запрошены разрешения «на будущее»; не работает кнопка входа; фиктивные аккаунты («…использовать фиктивные аккаунты запрещено.»).
- [Meta official] Если проверяющие "are unable to access your app to test it, your entire submission will be rejected."; если не смогут проверить отдельное разрешение — "you will not be approved for that permission or feature". — [App Review process](https://developers.facebook.com/documentation/resp-plat-initiatives/individual-processes/app-review) (открылась; заголовок «App Review process - Responsible Platform Initiatives»)

**Сроки и отказы по сторонним данным 2026 года**
- [third-party] singhamandeep.com (продавец услуг, общий совет): в панели App Review указано, что большинство заявок рассматривают в течение 20 дней; собственный срок автора — около 3 дней на подготовку и 10–20 дней на проверку; после нескольких отказов подряд «широко сообщается» о паузе около 7 дней (без источника). Причины отказа в его формулировке: не то семейство входа (Facebook Login вместо Instagram Login); в записи не видно переписки; аккаунт уже подключён и экран согласия не показан; автоматизация не объяснена; проверяющий не может протестировать; лишние разрешения. Рекомендуемая запись: начать разлогиненным → подключить Instagram → экран согласия → DM с другого аккаунта → ответ из приложения → ответ виден в Instagram. — [singhamandeep](https://singhamandeep.com/instagram-messaging-api-approval-getting-instagram_business_manage_messages-2026/) (открылась)
- [third-party] Chatwoot discussion #7916: 28 августа 2024 — "They are currently requiring a visual demonstration."; 7 января 2026 — "Meta is asking for a screencast."; 17 марта 2025 — "This app review process from Meta is a complete blocker for everyone trying to use Chatwoot." — [chatwoot discussion #7916](https://github.com/orgs/chatwoot/discussions/7916) (открылась)
- [third-party] Шаблон Chatwoot: проверяющему дают тестовую учётную запись панели (не супер-админа) и нумерованную инструкцию; учётные данные Instagram не передавать; записывать каждое разрешение отдельно. — [Chatwoot: Instagram App Review](https://developers.chatwoot.com/self-hosted/instagram-app-review.md) (открылась)

### Inferences
- [inference] У чат-бота без пользовательского интерфейса проверяющему нечего «открыть»: нужно показать в видео (а) вход через Instagram Login и экран согласия, (б) входящее сообщение от другого аккаунта, (в) ответ бота, (г) интерфейс, где сотрудник читает переписку и отвечает вручную — иначе Human Agent не одобрят (см. раздел 6).
- [inference] Практический порядок: Business Verification → тестовые вызовы API по каждому разрешению (подождать до 2 дней, пока кнопка «Request advanced access» станет активной) → заполнить настройки → записать видео → подать. Закладывать 2–4 недели на App Review и возможность 1–2 повторных подач.
- [inference] Официальное «within a week» и «20 дней» из панели (по стороннему источнику) расходятся; ориентироваться на больший срок.

### Gaps
- Страница FAQ App Review не отдала текст; официальные правила повторной подачи/обжалования и «паузы» после отказов не прочитаны.
- Официальных текстов отказов 2026 года именно по instagram_business_manage_messages не найдено — только пересказы продавцов услуг.
- Не подтверждено на экране, как сейчас выглядит вход в App Review из продукта Instagram («Go to App Review») — только по шаблону Chatwoot.

---

## 6. Human Agent для Instagram Login: страница, требования, как запрашивается

### Takeaway
Human Agent — отдельная «функция» (feature), а не разрешение; даёт человеку-оператору 7 дней на ответ с тегом human_agent. По официальной странице она доступна только после App Review и только при подтверждённой компании; при запросе instagram_business_manage_messages добавляется в приложение автоматически. Запрашивать её Meta советует, только если есть интерфейс, где отвечает живой сотрудник.

### Cited Findings
- [Meta official] Страница функции: [Human Agent](https://developers.facebook.com/docs/features-reference/human-agent) (открылась; русский заголовок «Живой агент», перевод не готов, английская версия обновлена 16 июля 2024; английский заголовок «Human Agent - App Development with Meta»):
  - "The Human Agent feature allows your app to have a human agent respond to user messages" "using the human_agent tag within 7 days of a user's message."
  - "Examples include when the business is closed for the weekend, or if the issue requires more than 24 hours to resolve."
  - Allowed Usage: "Provide human agent support in cases where a user's issue cannot be resolved in the standard messaging window."
  - "This permission or feature requires successful completion of the App Review process before your app can access live data."
  - "This permission or feature is only available with business verification."
  - "You may also need to sign additional contracts before your app can access data."
  - Instagram и Messenger на странице отдельно не названы.
- [Meta official] Human Agent входит в список разрешений и функций Instagram Login. — [Instagram Platform overview](https://developers.facebook.com/docs/instagram-platform/overview) (открылась); [App Review for Instagram API](https://developers.facebook.com/docs/instagram-platform/app-review) (открылась)
- [Meta official] "If you have requested the instagram_business_manage_messages permission" "the Human Agent feature is added automatically." — [Create a Meta app for the Instagram API](https://developers.facebook.com/documentation/instagram-platform/create-an-instagram-app) (открылась)
- [Meta official] "your app can tag the response to use the separate 7-day Human Agent window". — [Send Messages](https://developers.facebook.com/docs/instagram-platform/instagram-api-with-instagram-login/messaging-api) (открылась)
- [Meta official] Руководство для приложения своей компании (раздел Messenger API for Instagram): "The Human Agent feature is optional." "Only request this feature if you have a custom inbox solution to process human agent escalations" "and your agents need up to 7 days to respond to escalations using message tags." Описание: "Explain why it can take someone up to 7 days to reply to a direct message instead of 24 hours." Видео: если запрашивается вместе с разрешением на сообщения — та же запись, иначе "capture a new screen recording that shows a human agent responding to a message." — [Apps For Your Own Business](https://developers.facebook.com/documentation/business-messaging/instagram-messaging/app-review/apps-for-your-own-business) (открылась)
- [third-party] Шаблон Chatwoot: human_agent выбирается в списке вместе с двумя разрешениями; пример описания — сообщение пришло в пятницу вечером, ответ в понедельник утром; в видео — открыть переписку старше 24 часов и показать ответ оператора. — [Chatwoot: Instagram App Review](https://developers.chatwoot.com/self-hosted/instagram-app-review.md) (открылась)
- [third-party] Saurabh Dhar (2 июля 2026, обновлено 10 сентября 2026; продавец услуг, заявляет 11+ подач за два года и 6 одобрений в 2026): формулировки отказов — "inadequate demonstration", "screencast not aligned with use case details"; в 2026 обычно 2–3 попытки; проходит запись, где видно: сообщение со стороны клиента → появление в инбоксе операторов → именованный сотрудник входит и печатает ответ → переписка с последним сообщением клиента старше 24 часов и читаемыми отметками времени → ответ доходит в Instagram. Только ответы человека; бот, рассылки и маркетинг — вне допустимого использования. Параметры отправки: `messaging_type` = `MESSAGE_TAG`, `tag` = `HUMAN_AGENT`. Предусловие — пройденный Business Verification. Про Instagram Login отдельно не пишет. — [saurabhdhar: Human Agent](https://www.saurabhdhar.com/blog/human-agent-permission-meta-app-review) (открылась)
- [third-party] Conferbot (14 августа 2026): "Automations that stamp every message with the tag to dodge the window are a policy violation." — [conferbot](https://www.conferbot.com/blog/instagram-messaging-api-not-working) (открылась)

### Inferences
- [inference] Human Agent — единственный пункт, для которого App Review и Business Verification нужны по всем источникам без противоречий. Значит, даже если для базовой переписки хватило бы Standard Access, ради 7-дневного окна проходить оба процесса всё равно придётся.
- [inference] Источники расходятся в том, нужно ли отмечать Human Agent вручную (Chatwoot) или он добавляется сам (Meta); на экране выбора разрешений надо проверить, что он есть в заявке.
- [inference] Для одобрения в приложении должен быть экран оператора (инбокс), а в видео — ответ человека на сообщение старше 24 часов; значит, тестовую переписку надо начать минимум за сутки до записи.

### Gaps
- Отдельной страницы Meta «Human Agent для Instagram Login» нет: в индексе документации Instagram Platform (88 адресов) такой страницы нет — [llms.txt](https://developers.facebook.com/documentation/instagram-platform/llms.txt) (открылась).
- Какие «additional contracts» могут потребоваться — не раскрыто.
- Нет отчётов из первых рук об одобрении Human Agent именно через Instagram Login.

---

## 7. Access Verification / Tech Provider: нужно ли

### Takeaway
Не нужно. На странице Meta теперь прямо написано, что Access Verification больше не требуется; а требование статуса Tech Provider относилось только к приложениям, которыми пользуются другие компании.

### Cited Findings
- [Meta official] "Access Verification is no longer required." Страница сохранена как описание прежнего процесса: компании, чьим приложением пользуются другие компании, "must be verified as a Tech Provider before other businesses can use the app."; решение принималось "within approximately 5 days." — [Access Verification](https://developers.facebook.com/docs/development/release/access-verification/) (открылась; заголовок «Access Verification»)
- [Meta official] В таблице сценариев App Review Tech Provider упоминается только для обслуживания нескольких компаний; для «My app is only for a business I own or manage.» — Standard Access, App Review «Not required». — [App Review for Instagram API](https://developers.facebook.com/docs/instagram-platform/app-review) (открылась)
- [Meta official] В пошаговом руководстве по подаче всё ещё есть оговорка, что некоторые разрешения требуют access verification (пересказ, без дословной цитаты). — [App Review Submission Walkthrough](https://developers.facebook.com/documentation/resp-plat-initiatives/individual-processes/app-review/submission-guide) (открылась)
- [third-party] ZenDevMaster, 29 мая 2025: "You don't need to register as a Tech Provider or go through full advanced verification on all these permissions". — [chatwoot discussion #7916](https://github.com/orgs/chatwoot/discussions/7916) (открылась)

### Inferences
- [inference] В шаге «App Purpose» при подаче надо выбрать «Yourself or your own business», а не «Clients» — иначе Meta может отнести приложение к обслуживающим другие компании.

### Gaps
- Дата, с которой Access Verification отменён, на странице не указана. В выдаче поиска встретился сторонний GitHub-issue 2026 года, утверждающий обратное для приложений, обслуживающих чужие компании (страница не открывалась); к приложению для одного своего аккаунта это не относится.

---

## 8. Стоимость

### Takeaway
Ни на одной из открытых официальных страниц Meta плата за бизнес-портфолио, Business Verification, App Review или Human Agent не упоминается; платной является только отдельная подписка Meta Verified (синяя галочка), которая к этим процедурам не относится. Прямой фразы Meta «это бесплатно» не найдено.

### Cited Findings
- [Meta official] На страницах Business Verification, App Review, Submission Walkthrough, Human Agent, Create an app упоминаний оплаты нет. — [Business Verification](https://developers.facebook.com/docs/development/release/business-verification/) (открылась); [App Review Submission Walkthrough](https://developers.facebook.com/documentation/resp-plat-initiatives/individual-processes/app-review/submission-guide) (открылась); [Human Agent](https://developers.facebook.com/docs/features-reference/human-agent) (открылась)
- [third-party] Meta Verified — отдельный продукт, "available at any time through a paid subscription"; на странице о подтверждении компании цена подтверждения не указана. — [360dialog: Meta Business Verification](https://docs.360dialog.com/docs/resources/meta-business-verification) (открылась)
- [third-party] Существуют платные посредники, продающие «прохождение» App Review и подтверждения (авторы singhamandeep.com, saurabhdhar.com сами продают такие услуги). — [singhamandeep](https://singhamandeep.com/instagram-messaging-api-approval-getting-instagram_business_manage_messages-2026/) (открылась); [saurabhdhar](https://www.saurabhdhar.com/blog/human-agent-permission-meta-app-review) (открылась)

### Inferences
- [inference] Сами процедуры Meta бесплатны; косвенные расходы: домен и сайт с HTTPS, почта на домене, при необходимости перевод документов на английский с печатью бюро переводов.
- [inference] Письма и объявления с предложением «оплатить подтверждение компании» — не от Meta; подписку Meta Verified покупать для этих целей не нужно.

### Gaps
- Нет официальной цитаты Meta о бесплатности Business Verification и App Review.

---

## 9. Реестр адресов, которые не дали содержания (чтобы не тратить на них время)

### Takeaway
Часть адресов открывается, но бесполезна без входа или блокирует автоматическое чтение; владельцу их надо открывать в своём браузере после входа в Facebook.

### Cited Findings
- Все статьи facebook.com/business/help/… — открываются, отдают только заголовок (проверено на 1095661473946872, 1710077379203657, 2058515294227817, 159334372093366, 2342133782492969, 2169003770027706, 620548115562686, 216940652189296). Заголовки приходят на русском, т.е. русские версии статей существуют.
- [business.facebook.com/overview](https://business.facebook.com/overview), [/create](https://business.facebook.com/create), [/settings/security](https://business.facebook.com/settings/security), [/settings/info](https://business.facebook.com/settings/info), [/latest/settings/security_center](https://business.facebook.com/latest/settings/security_center) — требуют входа («Войти в аккаунт Meta Business Suite»).
- [developers.facebook.com/apps/](https://developers.facebook.com/apps/) — без входа «Страница не найдена».
- [AR-FAQs](https://developers.facebook.com/documentation/resp-plat-initiatives/individual-processes/app-review/AR-FAQs) — открылась без текста.
- Прямое скачивание страниц Meta (curl) возвращает ошибку 400; web.archive.org инструменту недоступен; статья Chatwoot в их справочном центре по старому адресу вернула 404 (адрес не приводится).

### Inferences
- [inference] Точные подписи кнопок на русском в Business Suite и App Dashboard надо снять с экрана владельца или разработчика при первом входе; в заметках они даны по-английски и по русским заголовкам статей Meta.

### Gaps
- Экранная проверка всех шагов в кабинете (после входа) в этой сессии невозможна.
