# Meta for Developers: пошаговое создание и настройка приложения для одного своего Instagram-аккаунта (Instagram API with Instagram Login) — состояние на 5 ноября 2026

Условные обозначения: **[Meta official]** — написано в документации или блоге Meta, открытых в этой сессии; **[third-party]** — сторонний источник; **[inference]** — мой вывод. Подписи кнопок и меню оставлены на английском, как в App Dashboard.

Важно для автора отчёта:
- Документация Meta переехала на адреса `developers.facebook.com/documentation/...`; старые адреса `developers.facebook.com/docs/...` по-прежнему открываются и отдают то же содержимое, а ссылки внутри ведут уже на `/documentation/` [Meta official, наблюдение сессии 2026-11-05].
- На страницах документации нет даты обновления. Дата «15 марта 2026» для страницы сценария Instagram взята из выдачи поисковика, а не со страницы.
- Ни одна открытая страница Meta не документирует адреса вида `developers.facebook.com/apps/{app-id}/...` для отдельных разделов панели. Meta даёт только пути по меню. Шаблон `developers.facebook.com/apps/{app-id}/settings/basic/` из задания **не подтверждён** ни одной открытой страницей — идти нужно по меню.
- Страницы читались через инструмент, который пересказывает текст и даёт короткие цитаты; цитаты в кавычках ниже — дословные, остальное — близкий пересказ.

### Таблица источников и статус открытия (все открывались 2026-11-05)

| Код | URL | Статус |
|---|---|---|
| S1 | https://developers.facebook.com/docs/development/register | открылась (документация) |
| S2 | https://developers.facebook.com/docs/development/create-an-app | открылась (документация) |
| S3 | https://developers.facebook.com/documentation/instagram-platform/create-an-instagram-app | открылась (документация); то же содержимое по старому адресу https://developers.facebook.com/docs/instagram-platform/create-an-instagram-app — открылась |
| S4 | https://developers.facebook.com/documentation/development/create-an-app/instagram-use-case | открылась (документация) |
| S5 | https://developers.facebook.com/documentation/development/create-an-app/other-app-types/instagram-apis | открылась (документация) |
| S6 | https://developers.facebook.com/docs/instagram-platform/instagram-api-with-instagram-login/business-login | открылась (документация) |
| S7 | https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-instagram-login/get-started | открылась (документация) |
| S8 | https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-instagram-login/messaging-api | открылась (документация) |
| S9 | https://developers.facebook.com/documentation/instagram-platform/overview | открылась (документация) |
| S10 | https://developers.facebook.com/documentation/instagram-platform/webhooks/setup | открылась (документация) |
| S11 | https://developers.facebook.com/documentation/instagram-platform/webhooks/fields | открылась (документация) |
| S12 | https://developers.facebook.com/docs/instagram-platform/webhooks | открылась (обзорная, отсылает к S10 и S11) |
| S13 | https://developers.facebook.com/documentation/development/build-and-test/app-modes | открылась (документация) |
| S14 | https://developers.facebook.com/documentation/development/build-and-test/app-roles | открылась (документация) |
| S15 | https://developers.facebook.com/documentation/development/create-an-app/app-dashboard | открылась (документация) |
| S16 | https://developers.facebook.com/documentation/development/create-an-app/app-dashboard/basic-settings | открылась (документация) |
| S17 | https://developers.facebook.com/documentation/development/create-an-app/app-dashboard/data-deletion-callback | открылась (документация) |
| S18 | https://developers.facebook.com/documentation/development/create-an-app/app-dashboard/advanced-settings | открылась (документация) |
| S19 | https://developers.facebook.com/documentation/development/create-an-app/app-dashboard/app-types | открылась (документация) |
| S20 | https://developers.facebook.com/documentation/development/release | открылась (документация) |
| S21 | https://developers.facebook.com/documentation/development/release/business-verification | открылась (документация) |
| S22 | https://developers.facebook.com/documentation/development/maintaining-data-access | открылась (документация) |
| S23 | https://developers.facebook.com/documentation/resp-plat-initiatives/individual-processes/data-use-checkup | открылась (документация) |
| S24 | https://developers.facebook.com/documentation/resp-plat-initiatives/individual-processes/data-use-checkup/faq | открылась (документация) |
| S25 | https://developers.facebook.com/documentation/instagram-platform/app-review | открылась (документация) |
| S26 | https://developers.facebook.com/documentation/instagram-platform | открылась (документация) |
| S27 | https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-unified-login | открылась (документация) |
| S28 | https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-unified-login/get-started | открылась (документация) |
| S29 | https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-unified-login/migration | открылась (документация) |
| S30 | https://developers.facebook.com/documentation/instagram-platform/changelog | открылась (журнал изменений, последняя запись 30 июля 2026) |
| S31 | https://developers.facebook.com/documentation/business-messaging/instagram-messaging/get-started | открылась (документация по варианту через Messenger Platform) |
| S32 | https://developers.facebook.com/blog/post/2025/07/08/app-use-cases-onboarding/ | открылась (блог Meta, 8 июля 2025) |
| S33 | https://developers.facebook.com/blog/post/2022/12/07/creating-apps-with-app-use-cases/ | открылась (блог Meta, 7 декабря 2022) |
| S34 | https://developers.facebook.com/documentation/instagram-platform/llms.txt | открылась (оглавление документации Instagram Platform) |
| S35 | https://developers.facebook.com/documentation/development/llms.txt | открылась (оглавление документации App Development) |
| S36 | https://developers.facebook.com/documentation/development/app-customization | открылась, но таблица сценариев пришла пустой |
| D1 | https://developers.facebook.com/async/registration | требует входа: без входа отдаёт 302 на страницу входа `business.facebook.com/business/loginpage/?next=...` (её саму не открывал); адрес документирован в S1 |
| D2 | https://developers.facebook.com/apps/creation/ | требует входа: без входа показывает «Страница не найдена - Meta for Developers»; адрес документирован в S2 |
| D3 | https://developers.facebook.com/apps/ | требует входа: без входа показывает «Страница не найдена - Meta for Developers»; адрес документирован в S3, S7, S16 |
| D4 | https://www.instagram.com/accounts/manage_access/ | требует входа: открывается форма входа Instagram с возвратом на `/accounts/manage_access/`; адрес взят из сторонних руководств, в документации Meta его нет |
| T1 | https://developers.chatwoot.com/self-hosted/configuration/features/integrations/instagram-via-instagram-business-login.md | открылась (сторонний, без даты) |
| T2 | https://tairesh.xmit.dev/blog/instagram-integration | открылась (сторонний блог разработчика, без даты; упоминает Graph API v26.0 «current since 2026-07-29») |
| T3 | https://verbb.io/craft-plugins/social-login/docs/providers/instagram | открылась (сторонний, «Last updated: Oct 10, 2026», но описывает снятый продукт Instagram Basic Display — содержимое устарело) |

---

## 1. Регистрация разработчика Meta

### Takeaway
Регистрация идёт по адресу `developers.facebook.com/async/registration` под личным аккаунтом Facebook: согласие с условиями, код подтверждения на телефон и почту, выбор рода занятий. Обязательность двухфакторной аутентификации для входа в App Dashboard документацией Meta не подтверждена.

### Cited Findings
- [Meta official] Требование: нужно быть вошедшим в аккаунт Facebook; регистрация открывает доступ к App Dashboard, SDK, API и документации — [S1](https://developers.facebook.com/docs/development/register).
- [Meta official] Шаг 1: открыть `developers.facebook.com/async/registration` либо зайти на developers.facebook.com и нажать **Get Started** — [S1](https://developers.facebook.com/docs/development/register). Статус адреса: [D1](https://developers.facebook.com/async/registration) без входа перенаправляет на страницу входа.
- [Meta official] Шаг 2: нажать **Next** — это согласие с Platform Terms и Developer Policies — [S1](https://developers.facebook.com/docs/development/register).
- [Meta official] Шаг 3, подтверждение аккаунта: «We will send a confirmation code to the phone number and email address that you provide.» Эти контакты Meta использует для уведомлений разработчику — [S1](https://developers.facebook.com/docs/development/register).
- [Meta official] Шаг 4: выбрать род занятий (occupation). Затем — создание первого приложения в App Dashboard — [S1](https://developers.facebook.com/docs/development/register).
- [Meta official] Страница регистрации двухфакторную аутентификацию не упоминает — [S1](https://developers.facebook.com/docs/development/register).
- [Meta official] В Advanced settings приложения есть настройка **Require 2-Factor Reauthorization** — «require 2-Factor authorization to change app settings through API calls»; про обязательную 2FA для администраторов страница не говорит — [S18](https://developers.facebook.com/documentation/development/create-an-app/app-dashboard/advanced-settings).
- [Meta official] Для ролей Administrator, Developer, Analytics User «a person must have a Meta Developer Account» — то есть владелец и разработчик должны зарегистрироваться каждый под своим личным аккаунтом Facebook — [S14](https://developers.facebook.com/documentation/development/build-and-test/app-roles).

### Inferences
- [inference] Владельцу агентства стоит зарегистрироваться самому (и быть Administrator приложения), а разработчика добавить вторым администратором или Developer: так приложение не окажется привязано к личному аккаунту подрядчика.
- [inference] 2FA на личном аккаунте Facebook лучше включить заранее: это не подтверждено как обязательное для App Dashboard, но требуется во многих смежных местах Meta (например, для администраторов бизнес-портфолио это может быть включено принудительно) и снимает риск остановки на середине.

### Gaps
- Обязательна ли 2FA для входа в App Dashboard в ноябре 2026 — не подтверждено: в открытых страницах Meta этого нет. В поисковой выдаче встретилась только политика верификации разработчиков Meta Horizon (устройства Quest), где 2FA — один из способов подтверждения аккаунта; к App Dashboard она не относится, страницу я не открывал и ссылку не привожу.
- Точный вид экрана регистрации проверить не удалось: адрес требует входа.

---

## 2. Создание приложения сегодня (сценарии вместо типов, бизнес-портфолио)

### Takeaway
Приложение создаётся мастером по адресу `developers.facebook.com/apps/creation/` из пяти экранов: App details → Use cases → Business → Requirements → Overview. Для Instagram в текущей документации Meta одновременно описаны ДВА пути — сценарий **Manage messaging & content on Instagram** и старый путь **Other → Business → продукт Instagram**; какой из них увидит конкретный аккаунт, из документации определить нельзя, бизнес-портфолио можно не подключать при создании.

### Cited Findings

**Мастер создания (общая документация)**
- [Meta official] Старт: `https://developers.facebook.com/apps/creation/` — [S2](https://developers.facebook.com/docs/development/create-an-app). Статус адреса: [D2](https://developers.facebook.com/apps/creation/) без входа показывает «Страница не найдена».
- [Meta official] Экран **App details**: имя приложения и контактный email, затем **Next** — [S2](https://developers.facebook.com/docs/development/create-an-app).
- [Meta official] Экран **Use cases**: выбрать один или несколько совместимых сценариев, **Next**; несовместимые сценарии показаны серыми; для потребности, которой нет в списке, — **Other** — [S2](https://developers.facebook.com/docs/development/create-an-app).
- [Meta official] «Use cases cannot be removed» после создания; совместимые можно добавить позже — [S2](https://developers.facebook.com/docs/development/create-an-app).
- [Meta official] Экран **Business**: выбрать подтверждённое или неподтверждённое бизнес-портфолио, либо **I don't want to connect a business portfolio yet.**, либо **Create a business portfolio**; затем **Next** — [S2](https://developers.facebook.com/docs/development/create-an-app).
- [Meta official] Портфолио нужно подключать, если приложение обращается к данным, которыми вы не владеете и не управляете; сделать это можно в любой момент разработки — [S2](https://developers.facebook.com/docs/development/create-an-app).
- [Meta official] Экран **Requirements**: выполнить требуемое (например, App Review), **Next**. Экран **Overview**: проверить, при необходимости вернуться через **App details / Use cases / Business / Requirements / Previous**, затем **Go to dashboard** — [S2](https://developers.facebook.com/docs/development/create-an-app).
- [Meta official] Лимит: роль разработчика или администратора можно иметь максимум в 15 приложениях, не подключённых к подтверждённому бизнесу; архивные приложения тоже считаются — [S2](https://developers.facebook.com/docs/development/create-an-app).
- [Meta official] Приложение можно создать и без сценария — оно получит App ID, но без разрешений и продуктов — [S2](https://developers.facebook.com/docs/development/create-an-app).

**Какой сценарий выбирать для Instagram**
- [Meta official] Страница «Customize the Manage messaging and content on Instagram Use Case» описывает настройку «the Instagram API use case you added to your app during the app creation process» — то есть сценарий Instagram существует и выбирается при создании — [S4](https://developers.facebook.com/documentation/development/create-an-app/instagram-use-case).
- [Meta official] Название сценария в панели — **Manage messaging & content on Instagram** (так написано в руководстве Unified Login) — [S28](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-unified-login/get-started); в заголовке страницы S4 то же название написано через «and» — [S4](https://developers.facebook.com/documentation/development/create-an-app/instagram-use-case).
- [third-party] Сторонний блог разработчика (2026) указывает путь в панели **Use cases → Manage messaging & content on Instagram** — [T2](https://tairesh.xmit.dev/blog/instagram-integration).
- [Meta official] Противоречие: руководство Instagram Platform «Create an App» по-прежнему велит: «Select the **Other** use case.», затем тип **Business** — «Your app must be a business type app to be able to add the Instagram product.», затем у продукта **Instagram** нажать **Set up** — [S3](https://developers.facebook.com/documentation/instagram-platform/create-an-instagram-app); то же в [S5](https://developers.facebook.com/documentation/development/create-an-app/other-app-types/instagram-apis).
- [Meta official] Руководство Get started для Instagram Login тоже требует тип Business: «If your current Meta app type is not a Business type app you will need to create a new app» — [S7](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-instagram-login/get-started).
- [third-party] Chatwoot описывает старый путь: **Create App → Other → Business → имя и бизнес-аккаунт → добавить продукт Instagram** (без даты) — [T1](https://developers.chatwoot.com/self-hosted/configuration/features/integrations/instagram-via-instagram-business-login.md).
- [Meta official] В старом пути порядок экранов другой: Create App → подключение бизнеса → сценарий Other → тип Business → имя и email — [S3](https://developers.facebook.com/documentation/instagram-platform/create-an-instagram-app).
- [Meta official] «App types cannot be changed.» — если тип не подходит, создаётся новое приложение — [S19](https://developers.facebook.com/documentation/development/create-an-app/app-dashboard/app-types).

**Бизнес-портфолио при создании**
- [Meta official] Старое руководство Instagram: «You're required to connect your app to a business that has completed Business Verification before you can publish your app.»; подключить можно сразу или позже в **App settings > Basic** — [S3](https://developers.facebook.com/documentation/instagram-platform/create-an-instagram-app).
- [Meta official] Противоречащее утверждение в описании Basic settings: «While verification is not required to Go Live» (дальше сказано, что подтверждение нужно для доступа к чужим данным) — [S16](https://developers.facebook.com/documentation/development/create-an-app/app-dashboard/basic-settings).

**Что изменилось в 2025–2026**
- [Meta official] 7 декабря 2022: Meta объявила переход от выбора типа приложения к сценариям использования (первым сценарием был Facebook Login) — [S33](https://developers.facebook.com/blog/post/2022/12/07/creating-apps-with-app-use-cases/).
- [Meta official] 8 июля 2025, «Understanding App Use Cases»: добавлены фильтры для поиска сценариев; «Developers can combine multiple use cases in one app during app creation or later once they access the app dashboard.»; сценарии выкатываются постепенно, поэтому экран у разных разработчиков может отличаться — [S32](https://developers.facebook.com/blog/post/2025/07/08/app-use-cases-onboarding/).
- [Meta official] У приложений на сценариях другая панель: блоки **Build your app** (Use Cases, Settings, App Roles, Testing), **Submit for review** (Verification, Data handling questions, App Review), **Publish** (Go live); у приложений «по типу» — Required Actions, Settings, App Roles, Alerts, App Review, Products, и продукты добавляются вручную — [S15](https://developers.facebook.com/documentation/development/create-an-app/app-dashboard).
- [Meta official] Появился третий вариант API — **Instagram API with Unified Login**, «the recommended setup for new integrations»; вход клиента через Instagram или Facebook, хост `graph.facebook.com`, токен Business Integration System User, страница Facebook не нужна — [S26](https://developers.facebook.com/documentation/instagram-platform), [S27](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-unified-login).
- [Meta official] «New Instagram API features are released only for this setup.» (о Unified Login) — [S27](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-unified-login).
- [Meta official] Срок отключения Instagram Login не объявлен: «This documentation does not announce a retirement date for existing Instagram API setups.» — [S29](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-unified-login/migration).
- [Meta official] Вкладка **API setup with Unified login** показывается только у приложений, принадлежащих бизнес-портфолио: «The app must be owned by a business portfolio.» — [S28](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-unified-login/get-started).
- [Meta official] Старые значения scope (`business_basic`, `business_manage_messages` и др.) отключены 27 января 2025; действуют `instagram_business_basic`, `instagram_business_manage_messages` и др. — [S6](https://developers.facebook.com/docs/instagram-platform/instagram-api-with-instagram-login/business-login).
- [Meta official] Журнал изменений Instagram Platform за 2025–2026 не содержит записей об изменениях панели, сценариев или роли тестировщика; из относящегося к делу: 10 сентября 2025 — новая подписка вебхука `message_edit`; 14 июня 2025 — параметр `force_reauth` у Business Login; 6 февраля 2026 — снова поддерживается `enable_fb_login` (по умолчанию `true`) — [S30](https://developers.facebook.com/documentation/instagram-platform/changelog).
- [Meta official] В примерах документации используется версия API v27.0 — [S10](https://developers.facebook.com/documentation/instagram-platform/webhooks/setup), [S7](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-instagram-login/get-started).

### Inferences
- [inference] Практический порядок: на экране Use cases сначала искать **Manage messaging & content on Instagram**; если его нет (постепенная выкатка), выбирать **Other → Business** и добавлять продукт **Instagram** кнопкой **Set up**. Оба пути приводят к одному и тому же экрану «API setup with Instagram login».
- [inference] Тип «Business» как отдельный экран остался только в ветке **Other**; в ветке со сценарием его не спрашивают. Требование «must be a business type app» в S3 и S7, вероятно, не обновлено после появления сценария — документация Meta здесь внутренне несогласованна.
- [inference] Для выбранного ранее подхода (Instagram Login, один свой аккаунт) портфолио при создании можно не подключать: шаг пропускается кнопкой «I don't want to connect a business portfolio yet.». Но если портфолио подключить, в панели появится и вкладка Unified login — её выбирать не нужно, так как на приложение ставится только один вариант настройки (см. раздел 3).
- [inference] Появление Unified Login как «рекомендованного» варианта и фраза о том, что новые функции выходят только для него, — существенное изменение после исследования 6–8 октября 2026; выбор подхода я не пересматривал, но автору отчёта стоит упомянуть это как риск на будущее.

### Gaps
- Точный список сценариев на экране Use cases на ноябрь 2026 не получен: таблица на странице [S36](https://developers.facebook.com/documentation/development/app-customization) пришла пустой, а сам экран требует входа.
- Не удалось установить, показывается ли сценарий Instagram всем новым аккаунтам разработчиков или часть аккаунтов всё ещё видит только путь через Other.
- Свежего (2026) поста блога Meta об изменениях мастера создания не найдено; последний найденный — 8 июля 2025.

---

## 3. Внутри приложения: «API setup with Instagram login», шаги на странице, Instagram app ID и secret

### Takeaway
Экран настройки находится в **Use cases → Manage messaging & content on Instagram → Customize** (приложение на сценарии) либо в левом меню **Instagram → API setup with Instagram login** (приложение типа Business); на нём последовательно идут: разрешения, **Generate access tokens**, **Configure webhooks**, **Set up Instagram business login**, App Review. **Instagram App ID** и **Instagram app secret** — отдельная пара, не совпадающая с App ID и App Secret в Settings → Basic.

### Cited Findings

**Где находится экран**
- [Meta official] Приложение на сценарии: в левом меню **Dashboard**, затем выбрать **Customize the Manage messaging and content on Instagram use case** — [S4](https://developers.facebook.com/documentation/development/create-an-app/instagram-use-case).
- [Meta official] Тот же экран через **Use cases** > **Manage messaging & content on Instagram** > **Customize** (формулировка из руководства Unified Login) — [S28](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-unified-login/get-started).
- [Meta official] Приложение типа Business: в левом меню **Instagram > API setup with Instagram business login** — [S7](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-instagram-login/get-started); в S3 тот же пункт назван **Instagram > API Setup with Instagram login** — [S3](https://developers.facebook.com/documentation/instagram-platform/create-an-instagram-app).
- [Meta official] «You can only add one setup per app.» «If you want to implement both setups, create an app for each setup.» — [S4](https://developers.facebook.com/documentation/development/create-an-app/instagram-use-case).
- [Meta official] После нажатия **Set up** у продукта Instagram вариант **API setup with Instagram login** добавляется по умолчанию; **API setup with Facebook login** — для аккаунтов, связанных со страницей Facebook — [S3](https://developers.facebook.com/documentation/instagram-platform/create-an-instagram-app).

**Шаги на экране (вариант Instagram Login), в порядке выполнения**
- [Meta official] Разрешения: нажать **Add all required permissions**; по умолчанию добавляются `instagram_business_basic` и `instagram_business_manage_messages` — [S4](https://developers.facebook.com/documentation/development/create-an-app/instagram-use-case).
- [Meta official] Токены: «In the Generate access tokens section click Add account.» → «Click Continue and log in to your Instagram account in the popup window.» → «Click Save then Got it to return to the App Dashboard.» — [S4](https://developers.facebook.com/documentation/development/create-an-app/instagram-use-case).
- [Meta official] Затем нажать **Generate token** рядом с нужным аккаунтом, войти в Instagram и скопировать токен — [S7](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-instagram-login/get-started).
- [Meta official] «Access tokens from the App Dashboard are long-lived and are valid for 60 days.» — [S7](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-instagram-login/get-started).
- [Meta official] Вебхуки: «In the Configure webhooks section, add your Callback URL and Verify token…» → «Click Verify and save.» → «The verification must be successful to subscribe to webhooks fields.» → подписаться на нужные поля — [S4](https://developers.facebook.com/documentation/development/create-an-app/instagram-use-case).
- [Meta official] В старом руководстве кнопки те же по смыслу, но названы **Configure** и **Save** — [S3](https://developers.facebook.com/documentation/instagram-platform/create-an-instagram-app).
- [Meta official] Вход: нажать **Set up** в блоке **Set up Instagram business login**, ввести Redirect URL, **Save**; в **Business login settings** добавить OAuth Redirect URIs, Deauthorize callback URL и Data deletion request URL, **Save** — [S4](https://developers.facebook.com/documentation/development/create-an-app/instagram-use-case), [S3](https://developers.facebook.com/documentation/instagram-platform/create-an-instagram-app).
- [Meta official] Блок входа в S3 имеет номер: «3. Set up Instagram business login» — [S5](https://developers.facebook.com/documentation/development/create-an-app/other-app-types/instagram-apis).
- [third-party] В стороннем блоге 2026 нумерация другая: «3. Configure webhooks» и «4. Set up Instagram business login → Business Login Settings» — [T2](https://tairesh.xmit.dev/blog/instagram-integration).
- [Meta official] App Review: **Complete App Review → Go to App Review**; для варианта Instagram Login: «This is only required if you are creating solutions for clients.» — [S4](https://developers.facebook.com/documentation/development/create-an-app/instagram-use-case), [S5](https://developers.facebook.com/documentation/development/create-an-app/other-app-types/instagram-apis).
- [Meta official] По желанию: **API Integration Helper** в панели для отправки тестового сообщения — [S4](https://developers.facebook.com/documentation/development/create-an-app/instagram-use-case).

**Instagram app ID и secret**
- [Meta official] Обе величины показаны в панели **Business login settings** под подписями **Instagram App ID** и **Instagram app secret** — [S6](https://developers.facebook.com/docs/instagram-platform/instagram-api-with-instagram-login/business-login).
- [Meta official] Даже если приложение обслуживает только свои аккаунты и поток входа не нужен («you do not need to implement a login flow»), настройки business login в панели всё равно нужно заполнить, чтобы получить Instagram app ID и secret и долгоживущие токены — [S9](https://developers.facebook.com/documentation/instagram-platform/overview).
- [third-party] «Instagram app» внутри сценария — отдельная сущность со своими ID и secret; у Meta-приложения свои, в **Settings → Basic**; для OAuth и подписи вебхуков нужны именно значения Instagram, с значениями Meta-приложения получаются трудно диагностируемые ошибки — [T2](https://tairesh.xmit.dev/blog/instagram-integration).
- [third-party] Chatwoot также требует копировать именно «Instagram app ID» и «Instagram app secret» — [T1](https://developers.chatwoot.com/self-hosted/configuration/features/integrations/instagram-via-instagram-business-login.md).
- [Meta official] Redirect URI должен точно совпадать с одним из адресов в списке OAuth redirect URIs; панель может дописать завершающий слэш — [S6](https://developers.facebook.com/docs/instagram-platform/instagram-api-with-instagram-login/business-login).
- [Meta official] Долгоживущий токен действует 60 дней; обновлять можно токен старше 24 часов и ещё действующий; не обновлённый за 60 дней токен истекает безвозвратно — [S6](https://developers.facebook.com/docs/instagram-platform/instagram-api-with-instagram-login/business-login).

### Inferences
- [inference] Номера блоков на экране менялись (в S5 вход — №3, в T2 вебхуки — №3, вход — №4); в инструкции для владельца лучше называть блоки по заголовкам, а не по номерам.
- [inference] Для одного своего аккаунта достаточно токена из кнопки **Generate token** (60 дней) плюс регулярное обновление; полноценный OAuth-поток можно не строить, но Redirect URL в блоке business login всё равно придётся указать, иначе не появятся Instagram app ID и secret.

### Gaps
- Не подтверждено официальным источником, что Instagram app ID отличается от основного App ID численно: Meta лишь использует отдельные подписи; различие утверждают сторонние источники T1 и T2.
- Точные адреса экранов внутри приложения Meta не документирует; проверить на живой панели не удалось (нужен вход).

---

## 4. Добавление Instagram-аккаунта компании: роль Instagram Tester

### Takeaway
Аккаунт компании добавляется кнопкой **Add account** в блоке **Generate access tokens** (или через **App roles → Roles → Add People → Instagram Tester**), после чего приглашение принимается в веб-версии Instagram: **Settings → Website permissions → Apps and websites → Tester Invites**. Meta требует, чтобы у тестировщика была роль и в приложении, и в профессиональном аккаунте Instagram.

### Cited Findings
- [Meta official] «Add an Instagram account. This account must be public.» «Multiple accounts can be added for multiple testers.» «You will be prompted to login to your Instagram account.» — [S3](https://developers.facebook.com/documentation/instagram-platform/create-an-instagram-app).
- [Meta official] Управлять добавленными аккаунтами можно в **App Roles > Roles** или в **Instagram > API Setup with Instagram login** — [S3](https://developers.facebook.com/documentation/instagram-platform/create-an-instagram-app).
- [Meta official] «Select **Add account** and invite your Instagram professional account as an **Instagram Tester**.» «Accept the invitation in Instagram on the web: **Settings** > **Website permissions** > **Apps and websites** > **Tester Invites**.» Затем «Select **Generate token** and complete the login.» — это текст руководства Unified Login, но блок Generate access tokens общий — [S28](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-unified-login/get-started).
- [Meta official] На странице сценария для Instagram Login шаг описан без слова «Tester»: **Add account → Continue → вход во всплывающем окне → Save → Got it** — [S4](https://developers.facebook.com/documentation/development/create-an-app/instagram-use-case).
- [third-party] Chatwoot: **App Roles → Roles → Add People → Enter Instagram ID**, роль **Instagram Tester**; при ошибке «Insufficient Developer Role» — добавить пользователя Instagram в роли приложения; при «Failed to exchange token» — проверить, что тестовый аккаунт добавлен — [T1](https://developers.chatwoot.com/self-hosted/configuration/features/integrations/instagram-via-instagram-business-login.md).
- [third-party] До App Review подключиться могут только аккаунты с ролью Instagram Tester; приглашение принимается в **Settings → Website permissions → Apps and websites → Tester invites** — [T2](https://tairesh.xmit.dev/blog/instagram-integration).
- [third-party] Более старое описание пути: **App Roles → Roles**, раздел **Instagram Testers**, кнопка **Add Instagram Testers**, ввод имени пользователя, **Submit**; принятие — профиль → **Edit Profile → Apps and Websites → Tester Invites**. Источник описывает снятый продукт Instagram Basic Display, поэтому подписи могут быть устаревшими — [T3](https://verbb.io/craft-plugins/social-login/docs/providers/instagram).
- [third-party / наблюдение] Прямой адрес экрана приглашений в Instagram, упоминаемый в сторонних руководствах, — `instagram.com/accounts/manage_access/`; без входа он открывает форму входа Instagram с возвратом на этот же адрес — [D4](https://www.instagram.com/accounts/manage_access/).
- [Meta official] Ограничение Messaging API: «Your app testers must have a role on your app, grant your app access to all the required permissions, and have a role on the Instagram professional account that owns the app.» — [S8](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-instagram-login/messaging-api).
- [Meta official] Требование к токену: Instagram User access token от человека, который может отправлять сообщения от имени профессионального аккаунта — [S8](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-instagram-login/messaging-api).
- [Meta official] Standard Access достаточно для аккаунтов, которыми вы владеете или управляете, либо которые добавлены в приложение в App Dashboard; Advanced Access нужен для чужих аккаунтов — [S8](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-instagram-login/messaging-api), [S9](https://developers.facebook.com/documentation/instagram-platform/overview).
- [Meta official] Общая страница App Roles перечисляет Administrator, Developer, Tester, Authorized App Tester, Analytics User и роль Instagram Tester не упоминает; приглашения отправляются из раздела **Roles**; если приложение подключено к бизнес-портфолио, ролями управляют через Business Manager — [S14](https://developers.facebook.com/documentation/development/build-and-test/app-roles).
- [Meta official] Для настроек Unified Login «Test users aren't supported» — нужен настоящий профессиональный аккаунт — [S28](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-unified-login/get-started).

### Inferences
- [inference] Кнопка **Add account** и приглашение Instagram Tester — одно и то же действие: S28 прямо называет его приглашением тестировщика, S3 называет добавленные аккаунты «testers» и отсылает к App Roles > Roles. Значит, роль тестировщика по-прежнему нужна и для собственного аккаунта, пока у приложения только Standard Access.
- [inference] Порядок для владельца: (1) убедиться, что аккаунт Instagram профессиональный и открытый; (2) Add account в панели; (3) в браузере под аккаунтом компании принять приглашение в Tester Invites; (4) вернуться в панель и нажать Generate token.
- [inference] «Роль в профессиональном аккаунте» для владельца выполняется автоматически: он входит в Instagram под самим аккаунтом компании.

### Gaps
- Официального текста Meta, где шаг Instagram Tester описан именно для варианта Instagram Login с путём принятия приглашения, не найдено: путь принятия взят из руководства Unified Login (S28) и сторонних источников.
- Не подтверждено, остаётся ли в **App roles → Roles** отдельная кнопка «Add People» с выбором роли «Instagram Tester» в приложениях на сценарии: это утверждает только Chatwoot (без даты).
- Не проверено, существует ли адрес `instagram.com/accounts/manage_access/` после входа как экран Tester Invites (нужен вход).

---

## 5. Вебхуки: где вводить адрес и токен, поля, POST subscribed_apps

### Takeaway
Callback URL и Verify token вводятся в блоке **Configure webhooks** на экране настройки Instagram, после успешной проверки выбираются поля; затем для самого аккаунта нужно вызвать `POST https://graph.instagram.com/v27.0/<INSTAGRAM_ACCOUNT_ID>/subscribed_apps` с `subscribed_fields`, и уведомления приходят только у опубликованного (Live) приложения. Имена полей в разных страницах Meta расходятся — верными считать имена из таблицы полей и списка подписок по умолчанию.

### Cited Findings
- [Meta official] Четыре шага: создать и проверить HTTPS-адрес, подписать приложение на поля, включить уведомления для аккаунта каждого пользователя, протестировать — [S12](https://developers.facebook.com/docs/instagram-platform/webhooks).
- [Meta official] «Your app must be published or Live to receive notifications for app users» (пересказ с ключевыми словами страницы) — [S10](https://developers.facebook.com/documentation/instagram-platform/webhooks/setup).
- [Meta official] «Note: Some functionality, such as webhooks, require your app to be published.» — [S4](https://developers.facebook.com/documentation/development/create-an-app/instagram-use-case).
- [third-party] «To receive web hooks, app mode should be set to "Live".» — [T1](https://developers.chatwoot.com/self-hosted/configuration/features/integrations/instagram-via-instagram-business-login.md). До публикации вход и подписка проходят успешно, но события не приходят — [T2](https://tairesh.xmit.dev/blog/instagram-integration).
- [Meta official] Адрес должен быть HTTPS с действительным сертификатом (самоподписанные не принимаются); проверка — GET с `hub.mode`, `hub.challenge`, `hub.verify_token`; нужно сверить токен и вернуть `hub.challenge` — [S10](https://developers.facebook.com/documentation/instagram-platform/webhooks/setup).
- [Meta official] Подписка аккаунта для Instagram Login: `POST https://graph.instagram.com/v27.0/<INSTAGRAM_ACCOUNT_ID>/subscribed_apps` с параметрами `subscribed_fields` и `access_token` (Instagram User access token); успешный ответ `{"success": true}` — [S10](https://developers.facebook.com/documentation/instagram-platform/webhooks/setup).
- [third-party] Тот же вызов через `/me/subscribed_apps`; вызов ЗАМЕНЯЕТ весь набор полей, а не дополняет; одно неизвестное имя поля отклоняет весь вызов; статус 200 может нести `{"success": false}`; отписка — DELETE на тот же адрес — [T2](https://tairesh.xmit.dev/blog/instagram-integration).
- [Meta official] Таблица полей для Instagram Login (везде дополнительно нужен `instagram_business_basic`): `messages`, `message_reactions`, `messaging_postbacks`, `messaging_referral`, `messaging_seen`, `messaging_handover`, `messaging_optins`, `standby` — разрешение `instagram_business_manage_messages`; `comments`, `live_comments` — `instagram_business_manage_comments`; `mentions` входит в уведомление `comments`; `story_insights` и `messaging_policy_enforcement`, `response_feedback` для Instagram Login недоступны — [S11](https://developers.facebook.com/documentation/instagram-platform/webhooks/fields).
- [Meta official] `message_echoes` для Instagram Login в таблице есть, но разрешением указано `instagram_business_manage_comments` (а не messages) — [S11](https://developers.facebook.com/documentation/instagram-platform/webhooks/fields).
- [Meta official] Подписки по умолчанию после настройки: `comments`, `live_comments`, `message_reactions`, `messages`, `messaging_optins`, `messaging_postbacks`, `messaging_referral`, `messaging_seen`; «By default you are subscribed to all available webhooks for the Instagram product.» — [S5](https://developers.facebook.com/documentation/development/create-an-app/other-app-types/instagram-apis), [S3](https://developers.facebook.com/documentation/instagram-platform/create-an-instagram-app).
- [Meta official] Расхождение: страница Messaging API перечисляет подписки как `messages`, `messaging_optins`, `messaging_postbacks`, `messaging_reactions`, `messaging_referrals`, `messaging_seen` — то есть `messaging_reactions` и `messaging_referrals` вместо `message_reactions` и `messaging_referral` — [S8](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-instagram-login/messaging-api); противоречит [S11](https://developers.facebook.com/documentation/instagram-platform/webhooks/fields) и [S3](https://developers.facebook.com/documentation/instagram-platform/create-an-instagram-app).
- [Meta official] 10 сентября 2025 добавлена подписка `message_edit` (для Business Login for Instagram и Facebook Login for Business); в таблице полей S11 её нет — [S30](https://developers.facebook.com/documentation/instagram-platform/changelog).
- [third-party] В рабочей интеграции 2026 используются поля `messages`, `message_edit`, `message_reactions`, `messaging_seen` — [T2](https://tairesh.xmit.dev/blog/instagram-integration); Chatwoot подписывается на `messages`, `messaging_seen`, `message_reactions` — [T1](https://developers.chatwoot.com/self-hosted/configuration/features/integrations/instagram-via-instagram-business-login.md).
- [Meta official] Каждое уведомление несёт заголовок `X-Hub-Signature-256` с префиксом `sha256=`; подпись считается по телу с использованием «App Secret»; на все уведомления отвечать `200 OK`; неудачные доставки повторяются до 36 часов, возможны дубликаты; истории уведомлений Meta не хранит — [S10](https://developers.facebook.com/documentation/instagram-platform/webhooks/setup), [S12](https://developers.facebook.com/docs/instagram-platform/webhooks).
- [third-party] Подпись вебхука считается секретом Instagram-приложения (Instagram app secret), а не секретом Meta-приложения и не verify token — [T2](https://tairesh.xmit.dev/blog/instagram-integration).
- [Meta official] Для mTLS: сертификат `meta-outbound-api-ca-2025-12.pem` заменил сертификат DigiCert, истёкший 15 апреля 2026; общее имя клиента `client.webhooks.fbclientcerts.com` — [S10](https://developers.facebook.com/documentation/instagram-platform/webhooks/setup).
- [Meta official] В панели есть кнопка **Test** для отправки пробного уведомления — [S10](https://developers.facebook.com/documentation/instagram-platform/webhooks/setup). [third-party] Она проверяет только разбор, но не живую доставку — [T2](https://tairesh.xmit.dev/blog/instagram-integration).
- [Meta official] Поля `comments` и `live_comments` требуют Advanced Access; аккаунт-владелец медиа должен быть открытым — [S10](https://developers.facebook.com/documentation/instagram-platform/webhooks/setup).
- [Meta official] Для варианта через Messenger Platform аккаунт должен включить переключатель: «Instagram Settings > Messages and story replies > Message controls > Connected Tools > toggle Allow Access to Messages» — [S31](https://developers.facebook.com/documentation/business-messaging/instagram-messaging/get-started). На странице Messaging API варианта Instagram Login это требование не упомянуто — [S8](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-instagram-login/messaging-api).

### Inferences
- [inference] Имена для панели и для `subscribed_fields`: `messages`, `message_echoes`, `messaging_seen`, `message_reactions`, `messaging_postbacks`, `messaging_referral` (единственное число), при желании `message_edit`, `messaging_optins`, `messaging_handover`, `standby`. Написание на странице S8 (`messaging_reactions`, `messaging_referrals`) — скорее всего ошибка документации: два других официальных источника и оба сторонних дают `message_reactions`.
- [inference] Разрешение `instagram_business_manage_comments` у `message_echoes` в S11 — вероятная опечатка в таблице; на практике эхо относится к сообщениям. Проверить живым вызовом.
- [inference] Переключатель **Allow Access to Messages** стоит включить и при Instagram Login: вреда нет, а без него сообщения могут не доходить; требование документировано только для соседнего варианта API.
- [inference] Из-за расхождения S10 («App Secret») и T2 («Instagram app secret») при проверке подписи разработчику нужно опираться на Instagram app secret и подтвердить это на первом живом уведомлении.

### Gaps
- Точный список полей, который панель показывает в блоке Configure webhooks в ноябре 2026 (в частности, есть ли там `message_echoes` и `message_edit`), проверить не удалось — нужен вход.
- Meta официально не уточняет, каким именно секретом подписываются уведомления при Instagram Login.
- Требуется ли вызов `subscribed_apps` для аккаунта, добавленного через Add account в панели, или панель делает подписку сама — в документации не сказано; S10 описывает вызов как обязательный шаг «enable notifications for each user's Instagram professional account».

---

## 6. Basic settings: что заполнить до перехода в Live

### Takeaway
По странице Meta обязательны для переключения в Live: Display Name, Contact Email, Terms of Service URL, App Icon, Category и App Purpose; Privacy Policy URL и User Data Deletion на этой странице пометки «required» не имеют, но требуются другими правилами Meta и на практике. Размер значка (1024×1024) документацией не подтверждён.

### Cited Findings
- [Meta official] Путь: **Basic Settings** в App Dashboard (в приложении на сценарии — **Settings → Basic** внутри блока Build your app); адреса вида `/apps/{app-id}/settings/basic/` документация не приводит — [S16](https://developers.facebook.com/documentation/development/create-an-app/app-dashboard/basic-settings), [S15](https://developers.facebook.com/documentation/development/create-an-app/app-dashboard).
- [Meta official] Фраза «This field is required to switch your app to Live mode.» стоит у полей: **Display Name**, **Contact Email**, **Terms of Service URL**, **App Icon**, **Category**, **App Purpose** — [S16](https://developers.facebook.com/documentation/development/create-an-app/app-dashboard/basic-settings).
- [Meta official] **Privacy Policy URL**: «The Privacy Policy URL links to your app's privacy policy that applies to your app users.» — пометки об обязательности на странице нет — [S16](https://developers.facebook.com/documentation/development/create-an-app/app-dashboard/basic-settings).
- [third-party] Ошибка «API Access Deactivated» у Chatwoot лечится проверкой, что Privacy Policy URL указан и действителен — [T1](https://developers.chatwoot.com/self-hosted/configuration/features/integrations/instagram-via-instagram-business-login.md). Для приложения нужны действующие адреса политики конфиденциальности и условий использования — [T2](https://tairesh.xmit.dev/blog/instagram-integration).
- [Meta official] **User Data Deletion**: адрес страницы с явными инструкциями для пользователей, как удалить свои данные; пометки об обязательности на странице Basic settings нет — [S16](https://developers.facebook.com/documentation/development/create-an-app/app-dashboard/basic-settings).
- [Meta official] «Developers need to specify either a data deletion callback instruction URL or a callback URL»; поле находится в Basic Settings; для обратного вызова адрес вписывается в поле **Data Deletion Request URL**; обратный вызов — POST с подписанным запросом, сервер по HTTPS начинает удаление и возвращает JSON с `url` статуса и `confirmation_code`; политика конфиденциальности тоже должна объяснять, как запросить удаление — [S17](https://developers.facebook.com/documentation/development/create-an-app/app-dashboard/data-deletion-callback).
- [Meta official] Отдельно в **Business login settings** экрана Instagram есть поля **Deauthorize callback URL** и **Data deletion request URL** — [S3](https://developers.facebook.com/documentation/instagram-platform/create-an-instagram-app), [S4](https://developers.facebook.com/documentation/development/create-an-app/instagram-use-case).
- [third-party] При App Review проверяется, что адреса deauthorize и data-deletion действительно отвечают — [T2](https://tairesh.xmit.dev/blog/instagram-integration).
- [Meta official] **App Icon**: «The App Icon represents your app in the App Center.»; запрещено использовать логотипы и товарные знаки Meta; размер в пикселях на странице не указан — [S16](https://developers.facebook.com/documentation/development/create-an-app/app-dashboard/basic-settings).
- [Meta official] **Contact Email** — адрес, на который приходят уведомления разработчику — [S16](https://developers.facebook.com/documentation/development/create-an-app/app-dashboard/basic-settings).
- [Meta official] **App Domains** — домены приложения; пометки об обязательности нет. **Namespace** — для Canvas, не нужен — [S16](https://developers.facebook.com/documentation/development/create-an-app/app-dashboard/basic-settings).
- [Meta official] **App ID** и **App Secret** показаны здесь же; секрет сбрасывается только в Basic Settings: «It is not possible to programmatically rotate the app secret.» — [S16](https://developers.facebook.com/documentation/development/create-an-app/app-dashboard/basic-settings).
- [Meta official] Контакт Data Protection Officer нужен только компаниям, подпадающим под GDPR (обслуживание лиц в ЕС) — [S16](https://developers.facebook.com/documentation/development/create-an-app/app-dashboard/basic-settings).
- [Meta official] В блоке **Publish → Go live** панель сама показывает «a list of requirements that must be met before your app can go live» — [S15](https://developers.facebook.com/documentation/development/create-an-app/app-dashboard).

### Inferences
- [inference] Заранее подготовить на сайте агентства три страницы: политика конфиденциальности, условия использования, инструкция по удалению данных; значок без символики Meta и Instagram; выбрать категорию и назначение приложения. Окончательный перечень сверять по списку требований в **Publish → Go live** — он точнее документации.
- [inference] То, что S16 помечает обязательным Terms of Service URL, но не Privacy Policy URL, выглядит как неточность страницы: исторически и по сторонним источникам обязателен именно адрес политики конфиденциальности. Заполнять оба.
- [inference] Для чат-бота одного своего аккаунта достаточно адреса с инструкцией по удалению данных; обратный вызов не обязателен.

### Gaps
- Размер значка 1024×1024 не подтверждён ни одной открытой страницей; требование нужно смотреть на самом поле загрузки в панели.
- Не подтверждено, обязателен ли Privacy Policy URL формально для Live в ноябре 2026 (страница S16 этого не говорит).
- Адрес страницы настроек для конкретного приложения не документирован.

---

## 7. Переключение приложения в Live

### Takeaway
В приложении на сценарии публикация делается через пункт левого меню **Publish** (подраздел **Go live**) и кнопку в правом нижнем углу — в одной странице Meta она названа **Publish**, в другой **Go live**; в приложениях старого типа используется переключатель **App Mode** в верхней панели. App Review и подтверждение бизнеса не нужны, если приложением пользуются только люди с ролью в нём, но одно руководство Instagram утверждает обратное про подтверждение бизнеса.

### Cited Findings
- [Meta official] Приложение на сценарии: «Click Publish in the left side menu.» «Click the Publish button in the lower-right.» — [S4](https://developers.facebook.com/documentation/development/create-an-app/instagram-use-case).
- [Meta official] Приложение на сценарии, другая формулировка: перейти в **Publish > Go live** и нажать кнопку **Go live** в правом нижнем углу — [S20](https://developers.facebook.com/documentation/development/release).
- [Meta official] Раздел **Publish → Go live** показывает список требований, которые нужно выполнить до публикации — [S15](https://developers.facebook.com/documentation/development/create-an-app/app-dashboard).
- [Meta official] Приложения старого типа: «App administrators can use the app mode toggle in the App Dashboard toolbar to switch between modes.»; новые приложения стартуют в Development — [S13](https://developers.facebook.com/documentation/development/build-and-test/app-modes), [S15](https://developers.facebook.com/documentation/development/create-an-app/app-dashboard).
- [Meta official] Противоречие для типа Business: «Business apps do not have app modes.» — они опираются на уровни доступа, а не на режимы; индикатора режима в панели у них нет — [S19](https://developers.facebook.com/documentation/development/create-an-app/app-dashboard/app-types), [S15](https://developers.facebook.com/documentation/development/create-an-app/app-dashboard).
- [third-party] Chatwoot (приложение Other → Business) тем не менее требует выставить «app mode» в **Live** для получения вебхуков — [T1](https://developers.chatwoot.com/self-hosted/configuration/features/integrations/instagram-via-instagram-business-login.md).
- [Meta official] Development: разрешения можно запрашивать только у пользователей с ролью; Live: у кого угодно, но только одобренные App Review — [S13](https://developers.facebook.com/documentation/development/build-and-test/app-modes).
- [Meta official] Если приложение «will only be used by people who have a role on the app itself», проходить App Review и Business Verification не нужно — [S20](https://developers.facebook.com/documentation/development/release), [S21](https://developers.facebook.com/documentation/development/release/business-verification).
- [Meta official] Таблица в руководстве по App Review для Instagram: «My app is only for a business I own or manage.» — Standard Access, App Review «Not required» (и для Instagram Login) — [S25](https://developers.facebook.com/documentation/instagram-platform/app-review).
- [Meta official] «Once you have completed development, and successfully completed App Review (if necessary), you can publish your app.» — [S4](https://developers.facebook.com/documentation/development/create-an-app/instagram-use-case).
- [Meta official] «While verification is not required to Go Live» — [S16](https://developers.facebook.com/documentation/development/create-an-app/app-dashboard/basic-settings).
- [Meta official] Противоречие: «You're required to connect your app to a business that has completed Business Verification before you can publish your app.» — [S3](https://developers.facebook.com/documentation/instagram-platform/create-an-instagram-app); и там же: «Instagram requires successful completion of the App Review process before your app can access live data.» — [S3](https://developers.facebook.com/documentation/instagram-platform/create-an-instagram-app).
- [Meta official] Data Use Checkup в режиме Development не требуется, но «will need to complete DUC before the app can be switched to Live mode» (для приложений, к которым он применяется) — [S23](https://developers.facebook.com/documentation/resp-plat-initiatives/individual-processes/data-use-checkup).
- [Meta official] Данные, созданные в Development, видны только пользователям с ролью; после перехода в Live — и остальным — [S13](https://developers.facebook.com/documentation/development/build-and-test/app-modes).
- [third-party] Публикация и App Review — отдельные шаги; до публикации события вебхуков не приходят — [T2](https://tairesh.xmit.dev/blog/instagram-integration).

### Inferences
- [inference] Рабочая последовательность: заполнить Basic settings → открыть **Publish** в левом меню → пройти по списку требований → нажать кнопку в правом нижнем углу (подпись **Publish** или **Go live** — в двух страницах Meta она названа по-разному, вероятно из-за разных версий панели). Если приложение создано старым путём и в верхней панели есть переключатель **App Mode: Development / Live** — использовать его.
- [inference] Для одного своего аккаунта с ролью Instagram Tester публикация возможна без App Review и без подтверждения бизнеса: это следует из S20, S21, S25 и S16. Утверждения S3 об обязательности подтверждённого бизнеса и App Review выглядят общими и рассчитанными на приложения для клиентов; но если панель в списке Go live всё же потребует подключить бизнес — действовать по разделу 8.
- [inference] Публикация нужна именно ради вебхуков: без неё бот не получит входящие сообщения, хотя токен и подписка будут выглядеть рабочими.

### Gaps
- Точный текст списка требований в Publish → Go live и подпись кнопки на ноябрь 2026 проверить не удалось (нужен вход).
- Не установлено однозначно, требует ли панель подключённого (или подтверждённого) бизнес-портфолио для публикации приложения, использующего только Standard Access: официальные страницы противоречат друг другу (S3 против S16, S20, S21).
- Процедура возврата из Live в Development документацией не описана.

---

## 8. Подключение приложения к бизнес-портфолио (для подтверждения бизнеса)

### Takeaway
Портфолио подключается либо на экране **Business** мастера создания, либо позже в **Settings → Basic → Verification** кнопкой **Start Verification** (или ссылкой **+ Business Verification**); само подтверждение запускается кнопкой **Start Business Verification** и проходит в Business Manager, завершить его может только администратор бизнеса.

### Cited Findings
- [Meta official] При создании: выбрать существующее портфолио, создать новое (**Create a business portfolio**) или отложить (**I don't want to connect a business portfolio yet.**) — [S2](https://developers.facebook.com/docs/development/create-an-app).
- [Meta official] Позже: **Settings > Basic > Verification** → кнопка Start Verification либо ссылка **+ Business Verification** (ссылка показывается, если раньше пройдено Individual Verification); если у аккаунта уже есть бизнес — выбрать его, иначе будет предложено создать; подключить может любой администратор приложения — [S21](https://developers.facebook.com/documentation/development/release/business-verification).
- [Meta official] Если бизнес не подтверждён — нажать **Start Business Verification**, процесс откроется в Business Manager; завершить его может только администратор бизнеса; затем вернуться в панель Basic Settings и убедиться, что приложение подключено к подтверждённому бизнесу; статус меняется с Pending на Verified — [S21](https://developers.facebook.com/documentation/development/release/business-verification), [S16](https://developers.facebook.com/documentation/development/create-an-app/app-dashboard/basic-settings).
- [Meta official] Подтверждение бизнеса требуется для Advanced Access (с 1 февраля 2023) и для приложений, дающих другим бизнесам доступ к их данным; приложениям, которыми пользуются только люди с ролью, оно не нужно — [S21](https://developers.facebook.com/documentation/development/release/business-verification).
- [Meta official] «You must complete Business Verification if your app requires Advanced Access.» — [S9](https://developers.facebook.com/documentation/instagram-platform/overview).
- [Meta official] Старое руководство Instagram: подключить бизнес можно «now or later» в **App settings > Basic** — [S3](https://developers.facebook.com/documentation/instagram-platform/create-an-instagram-app).
- [Meta official] После подключения к бизнес-портфолио ролями приложения управляют через Business Manager, а не через раздел Roles — [S14](https://developers.facebook.com/documentation/development/build-and-test/app-roles).
- [Meta official] Подключение подтверждённого портфолио снимает лимит в 15 приложений — [S2](https://developers.facebook.com/docs/development/create-an-app).
- [Meta official] Перечня документов и сроков на странице нет; Meta отсылает к справке Business Help Center «About Business Verification» — [S21](https://developers.facebook.com/documentation/development/release/business-verification).

### Inferences
- [inference] Для текущей цели (один свой аккаунт, Standard Access) подключать и подтверждать бизнес не обязательно; это понадобится, если бот будет обслуживать чужие аккаунты, если понадобится Advanced Access (например, вебхуки `comments`) или если панель потребует бизнес при публикации.
- [inference] Если портфолио всё же подключается, владелец должен быть администратором и приложения, и бизнес-портфолио, иначе он не сможет ни подключить, ни завершить подтверждение.

### Gaps
- Какие документы принимаются для подтверждения бизнеса из Кыргызстана и поддерживается ли страна — не исследовано: страница S21 страновых условий не содержит, а справку Business Help Center я не открывал.
- Путь «Business settings → Accounts → Apps → Add» (подключение со стороны портфолио) в открытых страницах Meta не описан.
- Подписи в блоке Verification для приложений на сценарии (блок **Submit for review → Verification**) могли измениться; S21 описывает путь через Settings > Basic.

---

## 9. Data Use Checkup и другие ежегодные обязательства Live-приложения

### Takeaway
Data Use Checkup — ежегодное подтверждение администратором приложения, обязательное для Live-приложений, «опубликованных со сценарием», или имеющих Advanced Access; приложениям только со Standard Access он, по тексту Meta, не нужен, но формулировки двусмысленны. Пропуск срока приводит к деактивации приложения; отдельно действует правило 90 дней бездействия и 60-дневный срок жизни токена.

### Cited Findings
- [Meta official] Data Use Checkup — «an annual requirement whereby you, or another app admin, must certify» соблюдение правил — [S22](https://developers.facebook.com/documentation/development/maintaining-data-access).
- [Meta official] Обязателен для разработчиков, чьи приложения «have been published live with a use case», и для приложений с Advanced Access к разрешениям или функциям — [S23](https://developers.facebook.com/documentation/resp-plat-initiatives/individual-processes/data-use-checkup).
- [Meta official] «Data Use Checkup is not required for developers whose apps have Standard Access to permissions and features.» — [S23](https://developers.facebook.com/documentation/resp-plat-initiatives/individual-processes/data-use-checkup).
- [Meta official] «Only Live Mode apps require Data Use Checkup.» — [S24](https://developers.facebook.com/documentation/resp-plat-initiatives/individual-processes/data-use-checkup/faq).
- [Meta official] Сроки: «Deadlines are unique to each app and will be displayed in your developer notification»; уведомление приходит за 60 дней до срока, напоминания — за 30, 10 и 3 дня — [S24](https://developers.facebook.com/documentation/resp-plat-initiatives/individual-processes/data-use-checkup/faq).
- [Meta official] При пропуске: «your app will be deactivated until DUC is completed. Extensions will not be provided.»; после деактивации сценарии, разрешения и функции нужно заново одобрять через App Review — [S24](https://developers.facebook.com/documentation/resp-plat-initiatives/individual-processes/data-use-checkup/faq).
- [Meta official] Уведомления: «You, or another app Administrator, will receive a developer notification in your email and Alerts Inbox.»; срок виден также в баннере и на панели приложений — [S24](https://developers.facebook.com/documentation/resp-plat-initiatives/individual-processes/data-use-checkup/faq).
- [Meta official] Где выполнять: страница **My Apps** (`developers.facebook.com/apps/`) с фильтром по приложениям с обязательными действиями либо Required Actions Dashboard — [S24](https://developers.facebook.com/documentation/resp-plat-initiatives/individual-processes/data-use-checkup/faq). Статус адреса: [D3](https://developers.facebook.com/apps/) требует входа.
- [Meta official] Содержание проверки: просмотреть разрешения, функции и продукты; подтвердить допустимое использование и соблюдение Platform Terms и Developer Policies; ответить на вопросы об обработке данных (с января 2024); дать инструкции по тестированию — [S23](https://developers.facebook.com/documentation/resp-plat-initiatives/individual-processes/data-use-checkup).
- [Meta official] Data Protection Assessment — анкета для приложений с расширенными (advanced) разрешениями — [S22](https://developers.facebook.com/documentation/development/maintaining-data-access).
- [Meta official] Правило бездействия: приложение считается неактивным, если 90 дней не было входов пользователей, вызовов Graph API или Marketing API и уведомлений вебхуков; тогда аннулируются все токены и теряется доступ к API; восстановление — администратор открывает приложение в App Dashboard, после чего версии API повышаются, вебхуки включаются, но старые токены остаются недействительными — [S22](https://developers.facebook.com/documentation/development/maintaining-data-access).
- [Meta official] Срочные уведомления о риске потери доступа приходят в Alerts inbox (значок колокольчика в левом нижнем углу панели) и на почту по настройкам разработчика — [S22](https://developers.facebook.com/documentation/development/maintaining-data-access), [S15](https://developers.facebook.com/documentation/development/create-an-app/app-dashboard).
- [Meta official] Токен Instagram действует 60 дней и должен обновляться до истечения — [S6](https://developers.facebook.com/docs/instagram-platform/instagram-api-with-instagram-login/business-login).

### Inferences
- [inference] Для приложения одного аккаунта со Standard Access формально применимы обе формулировки: «не требуется при Standard Access» и «требуется для опубликованных со сценарием». Безопасная рекомендация владельцу: раз в год ждать письма и уведомления в Alerts и выполнить проверку, если она появится в My Apps; почту в поле Contact Email держать рабочей.
- [inference] Реальные текущие обязанности, которые нельзя пропустить: обновлять токен чаще чем раз в 60 дней (автоматически, силами разработчика) и не допускать 90 дней полного бездействия — живой бот это выполняет сам.
- [inference] Владельцу нужно оставаться администратором приложения с доступом к почте и Facebook: Data Use Checkup может пройти только администратор, продлений нет.

### Gaps
- Точный путь и адрес экрана Data Use Checkup внутри панели не документированы.
- Не установлено, назначается ли Data Use Checkup приложению на сценарии Instagram, имеющему только Standard Access (противоречивые формулировки на одной странице S23).

---

## 10. Работает ли регистрация и создание приложения из Кыргызстана

### Takeaway
Ни официального списка стран, где регистрация разработчика Meta недоступна, ни сообщений о проблемах именно с номерами +996 найти не удалось — прямого подтверждения или опровержения нет. Известны массовые жалобы из разных стран на то, что SMS с кодом при регистрации не приходит.

### Cited Findings
- [Meta official] Страница регистрации не содержит ограничений по странам и требует только аккаунт Facebook, телефон и email для кода — [S1](https://developers.facebook.com/docs/development/register).
- [Meta official] Страница создания приложения ограничений по странам не содержит — [S2](https://developers.facebook.com/docs/development/create-an-app).
- [Meta official] Страновые ограничения в Advanced settings — это настройка самого разработчика (для кого доступно приложение): «If no countries have been added to this list, your app will be available worldwide.» — [S18](https://developers.facebook.com/documentation/development/create-an-app/app-dashboard/advanced-settings).
- [Meta official] Страница о подтверждении бизнеса страновых условий не содержит — [S21](https://developers.facebook.com/documentation/development/release/business-verification).
- [Meta official] Интерфейс developers.facebook.com отдаётся и на русском языке (страницы без входа показали русский заголовок «Страница не найдена - Meta for Developers») — наблюдение по [D2](https://developers.facebook.com/apps/creation/) и [D3](https://developers.facebook.com/apps/).

### Inferences
- [inference] Отсутствие Кыргызстана в каких-либо найденных ограничениях и отсутствие жалоб именно на +996 позволяет предположить, что регистрация работает, но это предположение, а не подтверждённый факт; проверить можно только попыткой.
- [inference] План на случай, если SMS не придёт (по сообщениям из других стран в поисковой выдаче): сначала добавить и подтвердить номер в самом профиле Facebook, включить 2FA через приложение-аутентификатор, повторять попытку не чаще раза в сутки. Это пользовательские советы, не официальная процедура.

### Gaps
- Официальный перечень стран или телефонных кодов, поддерживаемых при регистрации разработчика, не найден.
- Сообщений о регистрации из Кыргызстана (успешной или неуспешной) не найдено ни в англоязычном, ни в русскоязычном поиске. В выдаче были ветки форума сообщества Meta и вопрос на Хабре о том, что SMS при регистрации не приходит (другие страны); страницу форума открыть не удалось (ошибка 403), поэтому ссылки на них не привожу.
- Поддержка Кыргызстана в подтверждении бизнеса (Business Verification) не исследовалась.

### Сводная последовательность шагов (для автора отчёта; каждое звено подтверждено в разделах выше)
1. Личный аккаунт Facebook владельца → регистрация разработчика: [D1](https://developers.facebook.com/async/registration) (нужен вход) — раздел 1.
2. Создание приложения: [D2](https://developers.facebook.com/apps/creation/) (нужен вход) → App details → Use cases (**Manage messaging & content on Instagram**, запасной путь **Other → Business**) → Business (можно отложить) → Requirements → Overview → **Go to dashboard** — раздел 2.
3. **Use cases → Manage messaging & content on Instagram → Customize** (или **Instagram → API setup with Instagram login**) → **Add all required permissions** — раздел 3.
4. **Generate access tokens → Add account** → принять приглашение в Instagram (**Settings → Website permissions → Apps and websites → Tester Invites**) → **Generate token** — разделы 3 и 4.
5. **Set up Instagram business login → Set up** → Redirect URL → **Business login settings** (Deauthorize callback URL, Data deletion request URL) → записать **Instagram App ID** и **Instagram app secret** — раздел 3.
6. **Configure webhooks** → Callback URL, Verify token → **Verify and save** → выбрать поля — раздел 5.
7. **Settings → Basic**: Display Name, Contact Email, Privacy Policy URL, Terms of Service URL, User Data Deletion, App Icon, Category, App Purpose — раздел 6.
8. **Publish → Go live** → кнопка **Publish / Go live** справа внизу (или переключатель **App Mode**) — раздел 7.
9. Вызов `POST graph.instagram.com/v27.0/<INSTAGRAM_ACCOUNT_ID>/subscribed_apps` с `subscribed_fields` — раздел 5.
10. При необходимости: подключение бизнес-портфолио в **Settings → Basic → Verification** — раздел 8; ежегодно — Data Use Checkup, обновление токена раз в 60 дней — раздел 9.
