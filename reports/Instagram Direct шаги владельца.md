# Владелец подключает бота к Direct за восемь этапов

Состояние на 5 ноября 2026. Способ подключения: собственное приложение Meta на Instagram API.

> **Поправка по живому экрану (5 ноября 2026, снимок панели вашего приложения).** Исследование велось для варианта «Instagram Login», но в панели вашего приложения его нет: в меню только «API setup with Unified login» и «Настройка API для входа на Facebook», и конфигурация «Instagram API (единый вход)» уже выбрана. Работаем через **Unified login** — это вариант, который Meta рекомендует новым подключениям; страница Facebook для него не нужна. Ваши шаги от этого почти не меняются; отличия отмечены в шагах 13 и 15 и в разделе про Unified Login. Экран состоит из четырёх блоков: «1. Настройте приложение», «2. Сгенерируйте маркеры доступа», «3. Настройте Webhooks», «4. Пройдите проверку приложения».

Вам лично нужно пройти восемь этапов в таком порядке: перевести Instagram компании в профессиональный аккаунт типа «Компания», зарегистрироваться разработчиком Meta под своим личным Facebook, создать бизнес-портфолио, вместе с разработчиком создать приложение и подключить к нему Instagram компании, подтвердить компанию документами, опубликовать приложение (режим Live), проверить бота вторым аккаунтом и подать заявку App Review вместе с функцией Human Agent. Всё техническое — адрес сервера, ключи, подписки на сообщения — делает разработчик; от вас нужны входы в аккаунты, документы компании и сайт с реквизитами. Долгих шагов два: **подтверждение компании (до 14 рабочих дней)** и **App Review (Meta обещает неделю, практики 2026 года называют 10–20 дней и 2–3 попытки)**. Поэтому сегодня начинайте с того, что их разблокирует: сайт на своём домене с юридическим названием, сканы документов, бизнес-портфолио, регистрация разработчика. Страницы Meta противоречат друг другу в двух местах: хватает ли собственному аккаунту уровня Standard Access и нужна ли подтверждённая компания, чтобы опубликовать приложение. Рекомендация одна: планировать по строгому прочтению — подтверждать компанию и подавать App Review в любом случае, потому что оба шага всё равно обязательны для ответов менеджера позже 24 часов; тест со вторым аккаунтом покажет только, заработает ли бот с клиентами раньше одобрения. Meta теперь называет рекомендованным третий вариант, «Unified Login», и выпускает новые функции только для него; именно его и предлагает панель вашего приложения, поэтому подключаемся через него. Всё ниже сверено со страницами, открытыми 5 ноября 2026; экраны кабинетов Meta после входа проверить было нельзя, поэтому часть названий кнопок дана по документации и требует сверки на вашем экране.

## Начните сегодня с четырёх дел: они держат самые долгие шаги

Ожидание у Meta нельзя ускорить, но можно не терять дни до него. Подтверждение компании упирается в сайт и документы, App Review — в подтверждение компании, а разработчик не может начать ничего, пока у вас нет аккаунта разработчика.

| Что сделать сегодня | Кто | Зачем именно сейчас |
|---|---|---|
| Сайт на своём домене с HTTPS: в подвале или в «Контактах» полное юридическое название (ОсОО «…»), адрес, телефон, почта на этом же домене; три страницы — политика конфиденциальности, условия использования, инструкция по удалению данных | Вместе: вы даёте реквизиты и тексты, разработчик публикует | Без заполненного сайта кнопка подтверждения компании не появляется, а отсутствие юридического названия на сайте — частая причина отказа ([respond.io](https://respond.io/help/whatsapp/meta-business-verification); [360dialog](https://docs.360dialog.com/docs/resources/meta-business-verification/classic-business-verification)). Эти же адреса нужны для публикации и App Review |
| Сканы документов компании: свидетельство о государственной регистрации, документ о налоговой регистрации с ИНН, банковская выписка или счёт с названием и адресом компании | Владелец | Проверка идёт до 14 рабочих дней, документы загружает представитель компании, а не подрядчик ([360dialog](https://docs.360dialog.com/docs/resources/meta-business-verification/classic-business-verification)) |
| Шаги 1–5 в Instagram, включая второй аккаунт для тестов | Владелец | 20–30 минут; новому тестовому аккаунту полезно «отлежаться» до тестов |
| Шаги 6–8: личный Facebook, регистрация разработчика, бизнес-портфолио | Владелец | Код подтверждения приходит на ваш телефон и почту; без этого разработчику не с чем работать |

| Долгий шаг | Сколько ждать | Источник |
|---|---|---|
| Подтверждение компании | До 14 рабочих дней; бывает от 10 минут; у казахстанского посредника — 3–4 рабочих дня | [360dialog](https://docs.360dialog.com/docs/resources/meta-business-verification/classic-business-verification); [respond.io](https://respond.io/help/whatsapp/meta-business-verification); [wab.kz](https://wab.kz/verifywb) |
| Кнопка «Request advanced access» становится активной после пробного вызова API | До 2 дней | [Meta, порядок подачи App Review](https://developers.facebook.com/documentation/resp-plat-initiatives/individual-processes/app-review/submission-guide) |
| Переписка для видео Human Agent должна быть старше 24 часов | Не меньше суток до записи | [Saurabh Dhar](https://www.saurabhdhar.com/blog/human-agent-permission-meta-app-review) |
| App Review | «Within a week» по Meta; 10–20 дней и 2–3 попытки по сторонним данным 2026 года | [Meta](https://developers.facebook.com/documentation/resp-plat-initiatives/individual-processes/app-review/submission-guide); [singhamandeep](https://singhamandeep.com/instagram-messaging-api-approval-getting-instagram_business_manage_messages-2026/); [Saurabh Dhar](https://www.saurabhdhar.com/blog/human-agent-permission-meta-app-review) |

Платить Meta ни за один из этих шагов не нужно: ни одна открытая официальная страница плату не упоминает, а подписка Meta Verified (синяя галочка) — отдельный продукт и к подключению бота не относится ([Meta, Business Verification](https://developers.facebook.com/docs/development/release/business-verification/); [360dialog](https://docs.360dialog.com/docs/resources/meta-business-verification)). Прямой фразы Meta «это бесплатно» нет. Ограничений для Кыргызстана не найдено ни на одной открытой странице Meta, но и прямого подтверждения «в Кыргызстане работает» тоже нет ([Meta, регистрация разработчика](https://developers.facebook.com/docs/development/register); [Meta, обзор платформы](https://developers.facebook.com/docs/instagram-platform/overview)).

## Чек-лист: 21 шаг в порядке выполнения

Ссылки на справку Instagram даны в виде `facebook.com/help/instagram/…`: в таком виде статьи открылись с полным текстом. Пометка «нужен вход» означает, что адрес взят из документации Meta, но без входа в аккаунт показывает только страницу входа или «Страница не найдена» — что за ним, проверить было нельзя.

### Этап 1. Instagram компании становится профессиональным аккаунтом с открытыми запросами (шаги 1–5, владелец)

**Шаг 1. Перевести аккаунт в тип «Компания» (Business). Владелец.**

В приложении на телефоне: профиль → «Ещё» (меню) → «Настройки и действия» (Settings and activity) → раздел «Для профессиональных аккаунтов» (For professionals) → «Тип аккаунта и инструменты» (Account type and tools) → «Переключиться на профессиональный аккаунт» (Switch to professional account) → выбрать категорию → ещё раз «Переключиться на профессиональный аккаунт» → **«Компания» (Business)** → «Далее» (Next). Дальше Instagram спросит контактные данные («Next» или «Don't use my contact info») и предложит «Login to Facebook» — **нажмите «Skip» (пропустить)**: Страница Facebook для нашего способа не нужна ([справка Instagram, RU](https://www.facebook.com/help/instagram/502981923235522); [справка Instagram, EN](https://www.facebook.com/help/instagram/502981923235522?locale=en_US); [Meta, обзор платформы](https://developers.facebook.com/docs/instagram-platform/overview)).

**Что получится:** в профиле появятся инструменты для бизнеса. Учтите: закрытый аккаунт станет открытым, все ожидающие запросы на подписку примутся автоматически, и закрыть профессиональный аккаунт обратно нельзя ([справка Instagram, RU](https://www.facebook.com/help/instagram/138925576505882)).

**Не проверено:** русские подписи кнопок «Skip» и «Don't use my contact info»; в старых инструкциях экран называется «Настройки и конфиденциальность» — у вас может быть так.

**Шаг 2. Включить двухфакторную аутентификацию. Владелец.**

«Ещё» → «Настройки» → «Больше настроек в Центре аккаунтов» (See more in Accounts Center) → «Пароль и безопасность» (Password and security) → «Двухфакторная аутентификация» (Two-factor authentication) → выбрать аккаунт компании → выбрать способ. Берите приложение для аутентификации — его рекомендует сама Meta, и оно не зависит от доставки SMS ([справка Instagram, RU](https://www.facebook.com/help/instagram/566810106808145)).

**Что получится:** вход в аккаунт потребует код из приложения. Сохраните резервные коды.

**Не проверено:** шаги в статье даны для компьютера, на телефоне путь тот же по смыслу; английские названия взяты из поисковой выдачи, английская версия статьи не открывалась.

**Шаг 3. Убедиться, что запросы на переписку не отключены. Владелец.**

«Ещё» → «Настройки» → раздел «Взаимодействие с вами» → «Сообщения и ответы на истории» → «Настройки сообщений» (шаги в справке даны для компьютерной версии; английские названия для этой статьи не подтверждены). Запросы от людей, на которых вы не подписаны, должны приходить в папку «Запросы на переписку»; вариант «отключить получение запросов» не выбирать ([справка Instagram, RU](https://www.facebook.com/help/instagram/585369912141614)).

**Что получится:** новый клиент, не подписанный на вас, сможет написать, и бот увидит его сообщение. Сообщения из папки «Запросы» боту доступны; пропадают только запросы без активности 30 дней ([Meta, отправка сообщений](https://developers.facebook.com/docs/instagram-platform/instagram-api-with-instagram-login/messaging-api)).

**Шаг 4. Включить «Разрешить доступ к сообщениям». Владелец.**

Профиль → «Меню» в правом верхнем углу → «Сообщения и ответы на истории» (Messages and story replies) → «Запросы на переписку» (Message requests) → раздел «Подключенные инструменты» (Connected tools) → включить **«Разрешить доступ к сообщениям» (Allow access to messages)** ([справка Instagram, RU](https://www.facebook.com/help/instagram/791161338412168); [справка Instagram, EN](https://www.facebook.com/help/instagram/791161338412168?locale=en_US)).

Если пункта «Запросы на переписку» нет, ищите на его месте «Настройки сообщений» или «Управление сообщениями» (Message controls): документация Meta для разработчиков до сих пор приводит старое название ([Meta, Instagram Messaging](https://developers.facebook.com/documentation/business-messaging/instagram-messaging/get-started)).

**Что получится:** переключатель включён. В документах по нашему способу он не упомянут вообще, но включать нужно: справка относит его ко всем «подключённым сторонним приложениям», сервисы с входом через Instagram требуют его как шаг подготовки, вреда от него нет ([respond.io](https://respond.io/ru/help/channels/instagram)).

**Не проверено:** у нового профессионального аккаунта раздела «Подключенные инструменты» может не быть до первого подключения приложения. Тогда вернитесь к этому шагу после шага 13.

**Шаг 5. Завести второй, личный аккаунт Instagram для тестов. Владелец или сотрудник.**

В приложении: профиль → нажать на имя профиля вверху → «Добавить аккаунт Instagram» → «Создать новый аккаунт» → ввести имя → «Далее» → выбрать **«Создать пароль»**, а не «Разрешить и продолжить» (так тестовый аккаунт не попадёт в один Центр аккаунтов с аккаунтом компании) → телефон или почта → «Завершить регистрацию» ([справка Instagram, RU](https://www.facebook.com/help/instagram/1682672155283228)).

**Что получится:** отдельный «клиент», которым вы напишете боту на шаге 18. В приложение Meta его не добавляйте — он должен остаться посторонним. Добавьте фото и имя и не начинайте тесты в первый же день: официального источника об ограничениях свежих аккаунтов нет, это мера предосторожности.

### Этап 2. Личный Facebook владельца превращается в аккаунт разработчика (шаги 6–7, владелец)

**Шаг 6. Личный аккаунт Facebook владельца. Владелец.**

Регистрация разработчика идёт только под личным аккаунтом Facebook ([Meta, регистрация](https://developers.facebook.com/docs/development/register)). Регистрируйтесь сами, а не через аккаунт разработчика: приложение не должно оказаться привязанным к личному аккаунту подрядчика. Включите двухфакторную защиту и здесь. Meta на странице регистрации её не требует, но это снимает риск остановки посреди настройки.

**Не проверено:** путь к двухфакторной защите в самом Facebook в этой работе не открывался.

**Шаг 7. Зарегистрироваться разработчиком Meta. Владелец; разработчик отдельно делает то же под своим Facebook.**

Откройте [developers.facebook.com/async/registration](https://developers.facebook.com/async/registration) (нужен вход) или зайдите на developers.facebook.com и нажмите **Get Started**. Дальше: **Next** (это согласие с условиями платформы) → ввести телефон и почту, получить и ввести код подтверждения → выбрать род занятий ([Meta, регистрация](https://developers.facebook.com/docs/development/register)).

**Что получится:** откроется панель приложений (App Dashboard). На эти телефон и почту Meta будет слать уведомления разработчику — указывайте рабочие и постоянные.

**Не проверено:** приходит ли SMS с кодом на номера +996. Ограничений по странам на странице нет, сообщений именно о Кыргызстане не найдено. Если код не пришёл — сообщите разработчику и повторите позже; официальной процедуры на этот случай Meta не описывает.

### Этап 3. Бизнес-портфолио получает реквизиты, совпадающие с документами (шаги 8–10)

**Шаг 8. Создать бизнес-портфолио. Владелец.**

Откройте business.facebook.com и войдите личным Facebook → выпадающее меню слева вверху под «Home» → **«Create a business portfolio»** → название компании (как публичное название, без спецсимволов) → имя, фамилия, рабочая почта → **«Create»** → подтвердить почту по ссылке из письма ([360dialog](https://docs.360dialog.com/docs/resources/meta-business-manager)). Официальная статья Meta называется «Как создать бизнес-портфолио в Meta Business Suite?» ([справка Meta для бизнеса](https://www.facebook.com/business/help/1710077379203657)).

**Что получится:** портфолио с собственным номером (Business ID). Один человек может создать не больше двух портфолио. Почту указывайте на домене сайта компании — она пригодится на шаге 16.

**Не проверено:** статья Meta отдала без входа только заголовок, шаги взяты из стороннего пересказа; русские подписи кнопок на экране не подтверждены. Адреса [business.facebook.com/overview](https://business.facebook.com/overview) и [business.facebook.com/create](https://business.facebook.com/create) открываются, но без входа показывают только «Войти в аккаунт Meta Business Suite».

**Шаг 9. Подготовить сайт. Вместе.**

На сайте на своём домене с HTTPS должны быть видны полное юридическое название, адрес, телефон и почта на этом же домене — те же, что в документах и в портфолио; если торговое название отличается от юридического, покажите связь в подвале ([360dialog](https://docs.360dialog.com/docs/resources/meta-business-verification/classic-business-verification); [Woztell](https://support.woztell.com/portal/en/kb/articles/prepare-for-meta-business-verification); [KulpunAi](https://kulpunai.com/blog/kak-podklyuchit-whatsapp-business-api)). Плюс три страницы: политика конфиденциальности, условия использования, инструкция, как клиенту удалить свои данные ([Meta, Basic settings](https://developers.facebook.com/documentation/development/create-an-app/app-dashboard/basic-settings); [Meta, удаление данных](https://developers.facebook.com/documentation/development/create-an-app/app-dashboard/data-deletion-callback)).

**Что получится:** три адреса страниц и адрес сайта, которые разработчик впишет в приложение, а вы — в портфолио. Почта на Gmail вместо почты на домене — причина отказа в подтверждении ([Woztell](https://support.woztell.com/portal/en/kb/articles/prepare-for-meta-business-verification)).

**Шаг 10. Заполнить сведения о компании и пригласить разработчика. Владелец.**

На странице Business Info ([business.facebook.com/settings/info](https://business.facebook.com/settings/info), нужен вход) заполните Legal name (юридическое название), Address, Website, Business phone number — буква в букву как в документах ([respond.io](https://respond.io/help/whatsapp/meta-business-verification)). Затем пригласите разработчика в портфолио с полным доступом; статья Meta — «Добавление людей в бизнес-портфолио и назначение им объектов компании» ([справка Meta для бизнеса](https://www.facebook.com/business/help/2169003770027706)).

**Что получится:** портфолио готово к подтверждению, разработчик видит его у себя.

**Не проверено:** точный путь к приглашению людей (статья отдала только заголовок). Добавлять сам Instagram компании в портфолио для нашего способа не требуется — ни одна открытая страница по Instagram Login этого не просит.

### Этап 4. Приложение создаётся под аккаунтом владельца и получает Instagram компании (шаги 11–14, вместе)

**Шаг 11. Создать приложение. Вместе: вы за своим аккаунтом, разработчик подсказывает.**

Откройте [developers.facebook.com/apps/creation/](https://developers.facebook.com/apps/creation/) (нужен вход). Мастер состоит из пяти экранов ([Meta, создание приложения](https://developers.facebook.com/docs/development/create-an-app)):

| Экран | Что выбрать или ввести |
|---|---|
| App details | Название приложения и контактная почта → Next |
| Use cases | **«Manage messaging & content on Instagram»** → Next. Если такого сценария в списке нет — **«Other»**, затем тип **«Business»**, а уже в панели у продукта Instagram нажать **«Set up»** |
| Business | Ваше бизнес-портфолио из шага 8. Если что-то мешает — «I don't want to connect a business portfolio yet.» и привязка на шаге 15 |
| Requirements | Next |
| Overview | Проверить и нажать **«Go to dashboard»** |

**Что получится:** приложение в панели. Сценарий после создания удалить нельзя, а тип приложения нельзя сменить — при ошибке создаётся новое приложение ([Meta, создание приложения](https://developers.facebook.com/docs/development/create-an-app); [Meta, типы приложений](https://developers.facebook.com/documentation/development/create-an-app/app-dashboard/app-types)).

**Где Meta расходится сама с собой:** одна её страница описывает сценарий «Manage messaging & content on Instagram», другая до сих пор велит выбирать «Other» и тип «Business» ([Meta, сценарий Instagram](https://developers.facebook.com/documentation/development/create-an-app/instagram-use-case); [Meta, приложение для Instagram API](https://developers.facebook.com/documentation/instagram-platform/create-an-instagram-app)). Сценарии выкатываются постепенно, поэтому экран у разных людей разный ([блог Meta, 8 июля 2025](https://developers.facebook.com/blog/post/2025/07/08/app-use-cases-onboarding/)). Оба пути ведут к одному экрану настройки.

**Шаг 12. Дать разработчику роль администратора приложения. Владелец.**

Приглашения отправляются из раздела **App roles → Roles**; приглашаемый должен быть зарегистрированным разработчиком Meta. Если приложение уже привязано к портфолио, ролями управляют через кабинет портфолио ([Meta, роли приложения](https://developers.facebook.com/documentation/development/build-and-test/app-roles)).

**Что получится:** разработчик настраивает приложение сам, а вы остаётесь администратором. Не отдавайте эту роль целиком: ежегодные подтверждения Meta может пройти только администратор.

**Не проверено:** подписи кнопок в разделе Roles.

**Шаг 13. Подключить Instagram компании к приложению. Вместе: разработчик ведёт, вы входите в Instagram.**

На вашем экране (проверено по снимку 5 ноября 2026): **«Сценарии использования» → Instagram API → «API setup with Unified login»**. Сначала по ссылке **«Роли»** в описании блока 2 назначьте Instagram-аккаунту компании роль **тестировщика Instagram** — панель прямо требует сделать это до добавления аккаунта. Затем примите приглашение (следующий абзац), вернитесь в блок **«2. Сгенерируйте маркеры доступа»** и добавьте аккаунт, войдя в Instagram компании во всплывающем окне. По документации Meta кнопки называются «Add account» → «Continue» → «Save» → «Got it» ([Meta, сценарий Instagram](https://developers.facebook.com/documentation/development/create-an-app/instagram-use-case)); русские подписи на вашем экране могут отличаться.

Примите приглашение тестировщика: в браузере войдите на instagram.com под аккаунтом компании → «Настройки» (Settings) → «Разрешения сайта» (Website permissions) → «Приложения и сайты» (Apps and websites) → вкладка приглашений тестировщиков (**Tester Invites**) → принять. Прямой адрес из сторонних инструкций — [instagram.com/accounts/manage_access/](https://www.instagram.com/accounts/manage_access/) (нужен вход) ([Meta, Unified Login: начало работы](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-unified-login/get-started); [справка Instagram, RU](https://www.facebook.com/help/instagram/1144624522593085); [Postiz](https://docs.postiz.com/providers/instagram)).

Кнопку генерации маркера (**«Generate token»**) нажимайте только тогда, когда сервер готов его сохранить: маркер вносится прямо в настройки сервера ([Meta, Unified Login: начало работы](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-unified-login/get-started)).

**Что получится:** аккаунт компании в списке приложения. Маркер — как пароль от переписки: не пересылайте его в чат и не делайте с ним снимков экрана.

**Важно:** не выбирайте «Настройка API для входа на Facebook» — ему нужна страница Facebook. На одно приложение ставится только один вариант настройки ([Meta, сценарий Instagram](https://developers.facebook.com/documentation/development/create-an-app/instagram-use-case)); у вас уже выбран единый вход.

**Блоки 1, 3 и 4 на этом экране** («URL переадресации», Webhooks, проверка приложения) заполняются позже: первым двум нужен адрес нашего сервера с готовым кодом, последнему — работающий бот.

**Не проверено:** нужен ли отдельный шаг принятия приглашения после входа во всплывающем окне; русское название вкладки «Tester Invites»; есть ли она в мобильном приложении. Официальной страницы Meta с этим шагом именно для нашего варианта нет — путь взят из руководства по соседнему варианту и из сторонних инструкций.

**Шаг 14. Техническая настройка приложения. Разработчик.**

Блоки «Set up Instagram business login» и «Configure webhooks» и страница Settings → Basic — работа разработчика; перечень в разделе «Что делает разработчик». От вас: значок приложения без символики Meta и Instagram, адреса трёх страниц из шага 9.

### Этап 5. Компания подтверждается документами, пока разработчик настраивает сервер (шаги 15–16)

**Шаг 15. Привязать приложение к портфолио (если не сделали на шаге 11). Владелец или разработчик — любой администратор приложения.**

В панели приложения: **Settings → Basic → Verification → «Start Verification»** (или ссылка «+ Business Verification») → выбрать портфолио ([Meta, Business Verification](https://developers.facebook.com/docs/development/release/business-verification/)).

**Что получится:** приложение числится за портфолио. Вкладка «API setup with Unified login» показывается только у таких приложений; у вас она уже есть, значит, этот шаг выполнен.

**Шаг 16. Подтвердить компанию. Владелец — завершить может только администратор портфолио.**

Из панели приложения: в том же блоке Verification кнопка **«Start Business Verification»**. Или из кабинета: Meta Business Suite → **«Центр безопасности» (Security Center) → «Start verification»**, адрес [business.facebook.com/settings/security](https://business.facebook.com/settings/security) (нужен вход) ([Meta, Business Verification](https://developers.facebook.com/docs/development/release/business-verification/); [360dialog](https://docs.360dialog.com/docs/resources/meta-business-verification/classic-business-verification)). Статья Meta — «Подтверждение компании в Meta Business Suite» ([справка Meta для бизнеса](https://www.facebook.com/business/help/2058515294227817)).

Шаги мастера по стороннему пересказу ([360dialog](https://docs.360dialog.com/docs/resources/meta-business-verification/classic-business-verification); [Saurabh Dhar](https://www.saurabhdhar.com/blog/meta-business-verification-guide-2026)):

| Экран | Что делать |
|---|---|
| Выбор компании | Найти свою в списке; если её нет — «None of these match» или «My business isn't listed» |
| Данные компании | Проверить название, адрес, телефон, сайт. После отправки править нельзя |
| Способ получения кода | Почта на домене сайта или «Use Domain Verification». SMS и звонок доступны не во всех странах |
| Код | Ввести → «Submit» |
| Документы | Первый — с юридическим названием (свидетельство о регистрации, налоговая регистрация). Второй — с названием и адресом или телефоном (банковская выписка, счёт) |
| Ожидание | До 14 рабочих дней; статус виден в Центре безопасности |

**Что получится:** статус компании меняется с Pending на Verified ([Meta, Basic settings](https://developers.facebook.com/documentation/development/create-an-app/app-dashboard/basic-settings)).

Если кнопки «Start verification» нет или она серая: заполните Business Info (шаг 10) и убедитесь, что приложение привязано (шаг 15) ([respond.io](https://respond.io/help/whatsapp/meta-business-verification)).

**Язык документов:** по стороннему пересказу списка Meta русский входит в 21 принимаемый язык, кыргызского в списке нет ([360dialog](https://docs.360dialog.com/docs/resources/meta-business-verification)). Рекомендация: подавайте документы на русском; к документам только на кыргызском приложите английский перевод с печатью бюро переводов ([Saurabh Dhar](https://www.saurabhdhar.com/blog/meta-business-verification-guide-2026)).

**При отказе:** причина видна в Центре безопасности; там же под сообщением об отказе — «Contact Facebook». Перешлите разработчику точный текст причины.

**Не проверено:** официальный список документов Meta (статья «Официальные документы, которые нужно загрузить для подтверждения компании» отдала только заголовок — [справка Meta для бизнеса](https://www.facebook.com/business/help/159334372093366)); есть ли в нём строка для Кыргызстана; ни одного отчёта о подтверждении кыргызского ОсОО или ИП не найдено.

### Этап 6. Публикация включает доставку сообщений боту (шаг 17, разработчик при вашем участии)

**Шаг 17. Перевести приложение в Live. Разработчик; вы рядом, если панель попросит действие администратора.**

В панели: левое меню **Publish → Go live** → пройти список требований → кнопка в правом нижнем углу. В одной странице Meta она подписана **«Publish»**, в другой **«Go live»**; в приложении старого вида вместо этого переключатель **App Mode** в верхней панели ([Meta, сценарий Instagram](https://developers.facebook.com/documentation/development/create-an-app/instagram-use-case); [Meta, выпуск приложения](https://developers.facebook.com/documentation/development/release); [Meta, режимы приложения](https://developers.facebook.com/documentation/development/build-and-test/app-modes)).

До этого в Settings → Basic должны быть заполнены Display Name, Contact Email, Terms of Service URL, App Icon, Category, App Purpose; заполняйте также Privacy Policy URL и User Data Deletion. В поле App Purpose выбирайте **«Yourself or your own business»** ([Meta, Basic settings](https://developers.facebook.com/documentation/development/create-an-app/app-dashboard/basic-settings); [Meta, порядок подачи App Review](https://developers.facebook.com/documentation/resp-plat-initiatives/individual-processes/app-review/submission-guide)).

**Что получится:** приложение опубликовано. Без этого бот не получает входящие сообщения, хотя ключ и подписка выглядят рабочими: «Your app must be published or Live to receive notifications for app users» ([Meta, настройка уведомлений](https://developers.facebook.com/documentation/instagram-platform/webhooks/setup)).

Если список требований попросит подтверждённую компанию — дождитесь шага 16; это одно из двух противоречий Meta, разобранных ниже.

**Не проверено:** точный список требований и подпись кнопки на вашем экране.

### Этап 7. Второй аккаунт показывает, доходят ли до бота обычные клиенты (шаг 18, вместе)

**Шаг 18. Написать боту как посторонний клиент. Вместе.**

Со второго аккаунта из шага 5 напишите в Direct компании дважды: сначала не подписываясь (сообщение попадёт в «Запросы»), потом подписавшись (попадёт в «Основную»). Бот отвечает только после сообщения клиента и только в течение 24 часов ([Meta, отправка сообщений](https://developers.facebook.com/docs/instagram-platform/instagram-api-with-instagram-login/messaging-api)). Разработчик записывает: дошло ли сообщение до сервера и ушёл ли ответ.

| Что увидели | Что это значит | Что дальше |
|---|---|---|
| Бот получил сообщение и ответил | Для обычной переписки хватает Standard Access | Бот работает с клиентами уже сейчас; App Review идёт ради ответов менеджера до 7 дней |
| Сообщение не дошло до бота | Сначала проверить шаг 4 и подписку разработчика. Затем добавить второй аккаунт в приложение тестировщиком (он должен быть открытым — [Meta](https://developers.facebook.com/documentation/instagram-platform/create-an-instagram-app)) и написать снова | Если после добавления роли сообщение дошло — доступ ограничен людьми с ролью, клиенты пойдут после одобрения App Review |

Известен неразрешённый случай ровно такого рода: приложение в Live со Standard Access, переключатель включён, а уведомление о входящем сообщении от обычного аккаунта не пришло; сотрудники Meta в ветке не ответили ([форум разработчиков Meta](https://developers.facebook.com/community/threads/2029428894384878/)).

На что не опираться в приложении Instagram: после ответа бота переписка уходит в папку «Общая», где уведомления по умолчанию выключены, а сообщения, полученные ботом, не отмечаются прочитанными ([Meta, отправка сообщений](https://developers.facebook.com/docs/instagram-platform/instagram-api-with-instagram-login/messaging-api); [справка Instagram, RU](https://www.facebook.com/help/instagram/1264898753662278)). Новое смотрите в своей админке.

### Этап 8. App Review открывает бота всем клиентам и даёт менеджеру семь дней на ответ (шаги 19–21)

**Шаг 19. Подготовить заявку. Разработчик; вы участвуете в записи видео.**

Нужно заранее ([Meta, порядок подачи App Review](https://developers.facebook.com/documentation/resp-plat-initiatives/individual-processes/app-review/submission-guide); [Meta, App Review для Instagram](https://developers.facebook.com/docs/instagram-platform/app-review); [Meta, скринкасты](https://developers.facebook.com/docs/app-review/submission-guide/screen-recordings)): подтверждённая компания (шаг 16); законченное работающее приложение; хотя бы один успешный вызов API по каждому разрешению за последние 30 дней; значок 1024×1024; адрес политики конфиденциальности. Видео — отдельное на каждое разрешение, 1080p, интерфейс на английском, без звука, с подписями: вход через Instagram с экраном согласия с самого начала, сообщение с другого аккаунта, ответ, ответ виден в Instagram ([Meta, справочник разрешений](https://developers.facebook.com/docs/permissions/reference/instagram_business_manage_messages)).

Для Human Agent в видео должен быть экран, где живой сотрудник читает переписку и сам печатает ответ на сообщение клиента **старше 24 часов** с читаемыми отметками времени ([Saurabh Dhar](https://www.saurabhdhar.com/blog/human-agent-permission-meta-app-review); [Meta, приложения для своей компании](https://developers.facebook.com/documentation/business-messaging/instagram-messaging/app-review/apps-for-your-own-business)). Значит, тестовую переписку начните минимум за сутки до записи.

**Шаг 20. Подать заявку. Разработчик.**

В панели: **App Review → Permissions and Features** («Проверка приложения» → «Разрешения и функции») → у `instagram_business_manage_messages` и `instagram_business_basic` нажать **«Request advanced access»** («Получить расширенный уровень доступа») → **«Continue the Request»** → вопросы об обработке данных → настройки приложения → инструкция для проверяющих (без личных логинов и паролей) → описание и видео по каждому пункту, каждое описание своё → **«Submit for Review»** ([Meta, порядок подачи App Review](https://developers.facebook.com/documentation/resp-plat-initiatives/individual-processes/app-review/submission-guide); [Meta, уровни доступа, RU](https://developers.facebook.com/docs/graph-api/overview/access-levels)). Убедитесь, что в заявке есть **Human Agent**: Meta пишет, что он добавляется автоматически вместе с разрешением на сообщения, а сторонний шаблон отмечает его вручную ([Meta, приложение для Instagram API](https://developers.facebook.com/documentation/instagram-platform/create-an-instagram-app); [Chatwoot](https://developers.chatwoot.com/self-hosted/instagram-app-review.md)).

**Что получится:** после одобрения приложению может выдать разрешения любой пользователь, а менеджер получает 7 дней на ответ с меткой `human_agent` вместо 24 часов. Метку ставят только на ответы человека; ставить её на ответы бота — нарушение ([Meta, Human Agent](https://developers.facebook.com/docs/features-reference/human-agent); [Conferbot](https://www.conferbot.com/blog/instagram-messaging-api-not-working)).

**Чего не делать:** не запрашивать лишние разрешения — это частая причина отказа ([Meta, справочник разрешений](https://developers.facebook.com/docs/permissions/reference/instagram_business_manage_messages)); не покупать «прохождение» у посредников. Статус Tech Provider и Access Verification не нужны: Meta прямо пишет «Access Verification is no longer required» ([Meta, Access Verification](https://developers.facebook.com/docs/development/release/access-verification/)).

Закладывайте 2–4 недели и одну-две повторные подачи.

**Шаг 21. Раз в год — подтверждение использования данных. Владелец.**

Meta может назначить опубликованному приложению ежегодный Data Use Checkup. Уведомление приходит на почту и в колокольчик панели за 60 дней до срока; пройти может только администратор; при пропуске приложение отключают, продлений нет ([Meta, Data Use Checkup: вопросы](https://developers.facebook.com/documentation/resp-plat-initiatives/individual-processes/data-use-checkup/faq)). Держите рабочей почту из поля Contact Email и оставайтесь администратором приложения. Назначат ли проверку приложению со Standard Access — не установлено: на одной странице Meta сказано и «не требуется при Standard Access», и «требуется опубликованным со сценарием» ([Meta, Data Use Checkup](https://developers.facebook.com/documentation/resp-plat-initiatives/individual-processes/data-use-checkup)).

## Meta противоречит себе в двух местах и рекомендует третий вариант

**Standard Access или Advanced Access.** Три страницы Meta говорят, что приложению для собственного аккаунта достаточно обычного уровня и App Review не нужен: «If your app only serves your Instagram professional account or an account you manage, Standard Access is all your app needs»; в таблице сценариев для строки «My app is only for a business I own or manage» стоит «Standard Access», App Review — «Not required» ([Meta, обзор платформы](https://developers.facebook.com/docs/instagram-platform/overview); [Meta, отправка сообщений](https://developers.facebook.com/docs/instagram-platform/instagram-api-with-instagram-login/messaging-api); [Meta, App Review для Instagram](https://developers.facebook.com/docs/instagram-platform/app-review)). Четвёртая страница — таблица требований к уведомлениям о сообщениях — для нашего варианта требует **«Advanced Access»** и **«Business verification: Required for production access»**, без оговорок ([Meta, настройка уведомлений](https://developers.facebook.com/documentation/instagram-platform/webhooks/setup)). Проверенного отчёта 2026 года о том, как это работает на деле, нет. Решение: планировать по строгой странице. Подтверждение компании и App Review вы проходите в любом случае — они обязательны для Human Agent по всем источникам без исключения ([Meta, Human Agent](https://developers.facebook.com/docs/features-reference/human-agent)) — поэтому противоречие влияет только на дату, когда бот начнёт отвечать клиентам, и эту дату определяет шаг 18.

**Нужна ли подтверждённая компания для публикации.** Страница о создании приложения для Instagram: «You're required to connect your app to a business that has completed Business Verification before you can publish your app» ([Meta, приложение для Instagram API](https://developers.facebook.com/documentation/instagram-platform/create-an-instagram-app)). Страница настроек приложения: «While verification is not required to Go Live», и страницы о выпуске говорят, что приложению, которым пользуются только люди с ролью в нём, не нужны ни App Review, ни подтверждение компании ([Meta, Basic settings](https://developers.facebook.com/documentation/development/create-an-app/app-dashboard/basic-settings); [Meta, выпуск приложения](https://developers.facebook.com/documentation/development/release)). Решение: запускайте подтверждение сразу (шаги 15–16), а публикацию пробуйте, не дожидаясь его. Истину покажет список требований в Publish → Go live на вашем экране.

**Unified Login — теперь наш вариант.** В документации появился третий вариант, «Instagram API with Unified Login»; Meta называет его «the recommended setup for new integrations» и пишет: «New Instagram API features are released only for this setup» ([Meta, Unified Login](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-unified-login); [Meta, переход на Unified Login](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-unified-login/migration)). Панель вашего приложения предлагает именно его, а варианта «Instagram Login» в ней нет (снимок 5 ноября 2026). Что это меняет: для вас — ничего, кроме названия вкладки; страница Facebook по-прежнему не нужна, приложение должно принадлежать бизнес-портфолио (у вас так и есть), а тестовые пользователи не поддерживаются — нужен настоящий профессиональный аккаунт ([Meta, Unified Login: начало работы](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-unified-login/get-started)). Для разработчика меняются адрес API (`graph.facebook.com` вместо `graph.instagram.com`) и вид маркера. Всё, что в этом документе сказано про «Instagram Login» — оба противоречия выше, срок жизни маркера 60 дней, отдельная пара ключей Instagram, — исследовано для соседнего варианта и для Unified Login **не перепроверено**: это выяснится при первом живом подключении.

## Что делает разработчик без вашего участия

| Работа | Где | На что обратить внимание |
|---|---|---|
| Настройка входа: Redirect URL, Deauthorize callback URL, Data deletion request URL; записать **Instagram App ID** и **Instagram app secret** | Блок «Set up Instagram business login» → «Business login settings» | Это отдельная пара ключей, не та, что в Settings → Basic; заполнить нужно, даже если вход клиентов не строится ([Meta, Business Login](https://developers.facebook.com/docs/instagram-platform/instagram-api-with-instagram-login/business-login); [Meta, обзор платформы](https://developers.facebook.com/docs/instagram-platform/overview)) |
| Адрес сервера для уведомлений: Callback URL и Verify token → «Verify and save» → выбрать поля | Блок «Configure webhooks» | Только HTTPS с настоящим сертификатом. Имена полей брать из таблицы полей: `messages`, `message_reactions`, `messaging_seen`, `messaging_postbacks`, `messaging_referral`; на странице отправки сообщений часть имён написана иначе ([Meta, сценарий Instagram](https://developers.facebook.com/documentation/development/create-an-app/instagram-use-case); [Meta, поля уведомлений](https://developers.facebook.com/documentation/instagram-platform/webhooks/fields)) |
| Подписка самого аккаунта: `POST graph.instagram.com/v27.0/<ID аккаунта>/subscribed_apps` | Сервер | Без неё уведомления не идут, ответ должен быть `{"success": true}` ([Meta, настройка уведомлений](https://developers.facebook.com/documentation/instagram-platform/webhooks/setup)) |
| Проверка подписи уведомлений | Сервер | Meta пишет «App Secret», практик 2026 года — что нужен именно Instagram app secret; сверить на первом живом сообщении ([tairesh](https://tairesh.xmit.dev/blog/instagram-integration)) |
| Продление ключа | Сервер | Ключ живёт 60 дней; непродлённый истекает безвозвратно, и вам придётся снова пройти «Generate token» ([Meta, Business Login](https://developers.facebook.com/docs/instagram-platform/instagram-api-with-instagram-login/business-login)) |
| Settings → Basic: название, почта, адреса трёх страниц, значок, категория, назначение | Панель приложения | Список обязательного сверять по экрану Publish → Go live ([Meta, Basic settings](https://developers.facebook.com/documentation/development/create-an-app/app-dashboard/basic-settings)) |
| Публикация, пробные вызовы API, видео, описания и подача App Review | Панель приложения | Шаги 17, 19, 20 |
| Живучесть приложения | Сервер | 90 дней без входов, вызовов и уведомлений — Meta аннулирует ключи; работающий бот это условие выполняет сам ([Meta, сохранение доступа](https://developers.facebook.com/documentation/development/maintaining-data-access)) |

## Что нельзя было проверить без входа в аккаунт

Проверка шла по открытым страницам, без входа в кабинеты. На экране остаются неподтверждёнными следующие вещи.

| Что не проверено | Где это выяснится |
|---|---|
| Экраны регистрации разработчика, мастера создания приложения и панели приложения; адреса отдельных разделов панели Meta не документирует | Шаги 7, 11–14 |
| Какой путь покажет мастер: сценарий Instagram или «Other → Business» | Шаг 11 |
| Экраны бизнес-портфолио, Business Info и Центра безопасности; тексты статей справки Meta для бизнеса (без входа видны только заголовки) | Шаги 8, 10, 16 |
| Русские подписи кнопок в кабинетах Meta и кнопок «Skip», «Tester Invites» в Instagram | Шаги 1, 8, 13, 16 |
| Содержимое страницы приглашений тестировщика в Instagram и нужен ли отдельный шаг принятия | Шаг 13 |
| Есть ли раздел «Подключенные инструменты» до первого подключения приложения и как называется пункт перед ним | Шаг 4 |
| Требует ли список Go live подтверждённую компанию; подпись кнопки публикации | Шаг 17 |
| Доходят ли до бота сообщения людей без роли в приложении при Live и Standard Access | Шаг 18 |
| Принимает ли Meta документы кыргызского ОсОО или ИП, какие именно; приходит ли SMS на +996 | Шаги 7, 16 |
| Каким ключом подписаны уведомления; какие поля показывает панель; назначат ли Data Use Checkup | Разработчик; шаг 21 |

При первом проходе записывайте настоящие названия пунктов со своего экрана — так чек-лист станет точным для вашего аккаунта и пригодится при повторной настройке.

## Вывод

Подключение упирается не в код, а в бумаги компании: сайт с реквизитами, документы и совпадение названия во всех трёх местах определяют срок сильнее любой работы разработчика. Тест со вторым аккаунтом не меняет список дел — он меняет только день, когда бот начнёт отвечать клиентам: сразу после публикации или после одобрения App Review.

Два условия держат канал живым после запуска: вы остаётесь администратором приложения и портфолио с рабочей почтой, а разработчик следит за продлением ключа. Подключение идёт через Unified Login — вариант, который показывает панель вашего приложения; технические подробности в таблице разработчика написаны для Instagram Login и будут уточнены при первом живом подключении.
