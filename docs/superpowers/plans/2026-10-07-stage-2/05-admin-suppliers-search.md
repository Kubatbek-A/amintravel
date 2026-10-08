# Этап 2, часть 5. Админка: поставщики и поиск — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Администратор видит в разделе «Поставщики» каждого поставщика: настроен ли он (заданы ли переменные окружения), включён ли, его комиссию, состояние каталога — когда обновлялся успешно, когда была последняя попытка и чем она кончилась (по-русски, с исходным текстом ошибки как подробностью), сколько чего в каталоге, что пропущено и что удержано от отключения, — и стоит ли сейчас обновление в очереди, идёт ли оно или ждёт повтора и до какого времени. Он включает и отключает поставщика, задаёт комиссию и нажимает «Обновить каталог»; ответ говорит, поставлено ли обновление или уже было в очереди. Переменные `SUPPLIER_<N>_*`, на которые не ссылается ни один поставщик, раздел называет. Менеджер (и администратор) в разделе «Поиск туров» заполняет форму по спискам из каталогов (города вылета, страны выбранного города, курорты и звёзды выбранной страны, питание), видит предложения с ценой в валюте поставщика и справочно в сомах, местами в отеле и на рейсах, пометку неполного результата с ответом каждого поставщика и перепроверяет цену любого предложения. Разделы админки загружаются по требованию, основной файл сборки остаётся маленьким.

**Architecture:** В `@amin/contracts` — `suppliers.ts` (вид поставщика с состоянием каталога и задачей синхронизации, `PATCH`- и `sync`-контракты, комиссия, коды ошибок) и `search-options.ts` (запрос и ответ списков формы). В API: общий помощник `underAdminAccessLock` (блокировка изменений администратора с повторной проверкой; им пользуются «Менеджеры», «Настройки» и теперь «Поставщики»); `QueueService.findPending` и `CatalogJobs.pendingSync` — задача синхронизации поставщика в pg-boss (в очереди, идёт, ждёт повтора); `SuppliersAdmin` и `SuppliersController` (`GET /api/suppliers`, `PATCH /api/suppliers/:id`, `POST /api/suppliers/:id/sync`, только `admin`) в модуле `SuppliersAdminModule` (только web). Для формы поиска — `SuppliersService.searchable()` (поставщики, которых спрашивает поиск; переносится из `SearchService`), `distinctNames` (`search-names.ts`: одно название на нормализованную форму, общий для списков формы и вариантов ответа `unknown`), `SearchOptionsService` с кешем в процессе и `GET /api/search/options` (менеджерам и администраторам). В админке — ленивые разделы (`lazySection`, `Suspense` и `SectionBoundary` в рамке: раздел, который не загрузился или упал, показывает сообщение вместо пустой страницы), раздел «Поставщики» (`apps/admin/src/suppliers/`, `pages/suppliers-page.tsx`) и раздел «Поиск туров» (`apps/admin/src/search/`, `pages/search-page.tsx`), тексты в `ru.ts`.

**Tech Stack:** то же, что в этапе 1 и частях 1–4 (Node.js 24, TypeScript 6, NestJS 12 на Fastify 5, zod 4, Drizzle 0.45 и PostgreSQL 18, pg-boss 12, React 19, Mantine 9, TanStack Query 5, i18next, Vitest 5). Новых зависимостей нет, миграций нет.

**Spec:** `docs/superpowers/specs/2026-10-05-travel-platform-design.md` — раздел 9 «Админка» (разделы «Поставщики» — состояние подключения, время последней синхронизации, ошибки, включение и отключение — и «Поиск туров» — ручной поиск по поставщикам для менеджера; `GET /suppliers`, `PATCH /suppliers/:id`, `POST /suppliers/:id/sync`, `POST /search`; роли: `manager` ищет туры, `admin` — всё; тексты интерфейса в файлах переводов, время — по Бишкеку), раздел 11 (ошибка `auth` — поставщик помечается неработающим в админке, поиск идёт по остальным; один поставщик не ответил — пометка `partial`), раздел 12. Общий план этапа: `docs/superpowers/plans/2026-10-07-stage-2/README.md` — разделы 1, 3 (строка «Админка»: страницы грузятся по требованию), 4 (часть 5), 9 (переносы частей 1–3 в часть 5).

**Откуда взят код плана.** План написан без черновой сборки (общий план этапа, «Изменение порядка»). Основа — `main` 34849c8 (влитая часть 4 «Поиск» со всеми её исправлениями: `money.ts`, поле `busy` состояния поставщика). Каждый файл, который этот план заменяет целиком, — файл этого `main` с изменениями части 5; шаг 1 задачи 1 сверяет их хеши (21 файлов). Код плана собран и проверен в клоне `main` задача за задачей: после каждой задачи `tsc`, ESLint, Prettier и все тесты проходят, сборка админки укладывается в предел. До части тестов `1280` в `85` файлах.

**Решения части 5** (спецификация и общий план их не задают; выбраны здесь, легко поменять):

| Что | Значение | Где |
| --- | --- | --- |
| Разбиение | шесть задач: контракты; общий помощник блокировки; API поставщиков; списки формы поиска; ленивые разделы и раздел «Поставщики»; раздел «Поиск туров» и README (отдельной задачи для описания нет: README меняет последняя задача с кодом). `ru.ts`, `app.tsx` и `app-layout.tsx` меняются дважды (задачи 5 и 6), `packages/contracts/src/index.ts` — один раз | — |
| Блокировка изменений администратора | перенос из части 3: `underAdminAccessLock(pool, actorId, work)` в `manager-accounts.service.ts` рядом с `MANAGER_ACCESS_LOCK_SQL` и `ActorNotAdminError` (их импортируют и так): транзакция, блокировка, повторное чтение роли и `active` автора, затем работа. «Менеджеры» и «Настройки» переходят на него без изменения поведения (их тесты не меняются; в тестах «Настроек» — только общий `waitForLockWaiter`, см. ниже), «Поставщики» — новый пользователь | `manager-accounts.service.ts`, `settings-store.ts` |
| Состояние задачи синхронизации | не новая колонка, а сама задача pg-boss: `findJobs('catalog.sync', { key: id поставщика })`, незаконченная (`created` → «в очереди», `active` → «идёт», `retry` → «ждёт повтора до `start_after`»). Так закрыт перенос части 2: `requestSync` возвращает `null` и когда синхронизация идёт, и когда ждёт повтора (до 40 минут) — ответ кнопки и список говорят, что именно. Ключ задачи — id поставщика (`singletonKey`), законченных задач ключа — единицы (pg-boss хранит их неделю) | `queue.module.ts`, `catalog-jobs.ts` |
| «Обновить каталог» | `POST /api/suppliers/:id/sync` → 200 `{ queued, supplier }`: `queued: true` — задача поставлена; `false` — уже есть, её состояние в `supplier.catalog.job`. Если задача, из-за которой отказано, закончилась раньше, чем мы посмотрели очередь, просьба повторяется один раз. Выключенного поставщика обновить можно (обработчик так и делает), ненастроенного — нет: 409 `SUPPLIER_NOT_CONFIGURED` (задача ничего бы не спросила). Не под блокировкой: это не изменение данных (Global Constraint 2), роль проверяет охрана маршрута; понижённый за время запроса администратор может поставить в очередь одно обновление — оно ничего не меняет и пишется в журнал с его id | `suppliers-admin.service.ts` |
| Изменения | `PATCH /api/suppliers/:id` — любые из `enabled` и `commissionPercent` (число 0–100, не больше двух знаков — колонка `numeric(5, 2)`; `null` — не задана); пустое тело — 400. Под `underAdminAccessLock`: понижённый за время запроса администратор получает 403 `FORBIDDEN`, ничего не меняется. Журнала изменений в базе нет (спецификация его для поставщиков не требует): строка `supplier updated` с id администратора и новыми значениями, отказ — `supplier change refused`. Комиссия пока только хранится: применять её начнут заявки (этап 4) | `suppliers-admin.service.ts` |
| Поставщик в ответе | `id`, `code`, `name`, `envIndex`, `configured` (есть ли номер среди настроенных — сами адрес и токен не читаются), `enabled`, `commissionPercent` (число: `numeric` приходит строкой), `catalog`: `lastSuccessAt`, `lastAttemptAt`, `outcome`, `error` (английская фраза из `last_sync_error`), `summary` (`last_sync_counts`: число строк каждого вида, пропущенные, удержанные), `job`. Список `CATALOG_SYNC_OUTCOMES` повторён в контрактах; модульный тест сверяет его со списком схемы базы. Задача каждого поставщика — свой запрос `findJobs` по ключу, все одновременно (`Promise.all`): поставщиков единицы, и список читается раз в 10 с, только пока обновление в очереди | `suppliers.ts`, `suppliers-admin.spec.ts` |
| Неиспользуемые переменные | перенос из части 1: `unusedEnvIndexes` — номера из `config.suppliers`, на которые не ссылается ни один поставщик; раздел показывает предупреждение «Заданы переменные SUPPLIER_3_*, SUPPLIER_5_*, но поставщика с таким номером нет» (имена переменных собирает код, текст — в `ru.ts`) | `suppliers-admin.service.ts`, `suppliers-page.tsx` |
| Ошибка по-русски | исход последней попытки — подпись по коду (`suppliers.outcomes.*`), что увидела успешная синхронизация, что пропущено и удержано — из структурированной сводки (`summary.skipped`, `summary.held`; перенос части 2), а не из английской фразы; удержанные страны и города названы номерами поставщика («страны (номера у поставщика): 6, 7»: названий удержанных строк сводка не хранит), не больше пяти и «и ещё N»; числа — в виде «отелей: 30», без склонения по числу; фраза сбоя показывается последней строкой как «Подробности: …», фраза успешной синхронизации об удержанном не показывается (то же сказано по-русски). `auth` — значок «Не работает» (спецификация, раздел 11), другой сбой — «Сбой обновления», успех — «Работает», ничего ещё — «Каталог не загружен» | `supplier-text.ts` |
| Обновление списка | пока у кого-то задача в очереди, список поставщиков запрашивается раз в 10 с (`refetchInterval`), иначе — только после действия | `use-suppliers.ts` |
| Отключение | без окна подтверждения: в отличие от учётной записи (её отключение завершает сессии), отключение поставщика ничего не обрывает и сразу обратимо. Пока идёт одно включение или отключение, кнопки «Отключить» / «Включить» других поставщиков недоступны: нажатие в соседней строке не перехватывает индикатор первой | `suppliers-page.tsx` |
| Списки формы | один маршрут `GET /api/search/options?departure=&country=` вместо пяти: форма спрашивает его при каждом выборе города или страны и получает всё, что от выбора зависит, одним запросом и с одним кешем. Города и питание — всегда; страны — проданные из выбранного города (активные маршруты к активным странам); курорты и звёзды — выбранной страны, проданной из этого города; страна без города — 400. Только поставщики, которых спросил бы поиск (`SuppliersService.searchable()`, перенесён из `SearchService`), только активные строки условием `active` буквально (перенос части 2), чтение по индексам каталога, не больше `SEARCH_OPTIONS_MAX_ROWS` (5 000) строк на список и `SEARCH_MAX_OPTIONS` (500) названий. Пусто у всех — `unavailable` (`no_suppliers`, `no_catalog`), как у поиска | `search-options.ts` |
| Одинаковые названия | одно название на нормализованную форму (`normalizeName`: регистр, `ё`/`е`, пробелы), написанное так, как его пишет первый по номеру поставщик (у одного поставщика — первое в порядке кодов): поиск сравнивает названия так же и спрашивает каждого поставщика, который знает название, поэтому две строки списка, отличающиеся только написанием, искали бы одно и то же. Порядок — по алфавиту (`ru`). Разные написания («Анталья» и «Анталия») остаются разными: поиск тоже различает их. То же правило (`distinctNames`) теперь собирает варианты ответа `unknown`, поэтому подсказка и форма совпадают, и выбор написания не зависит от порядка строк из базы | `search-names.ts`, `search-catalog.ts` |
| Кеш списков | в процессе web, 60 с (`SEARCH_OPTIONS_CACHE_MS`; тест переводит часы), не больше 500 состояний формы (старейшее уходит первым; тест на 501 состояние); ключ — поставщики, которых спросил бы поиск, и нормализованные город и страна, поэтому включение и отключение поставщика видно сразу; одновременные одинаковые запросы ждут одного чтения; неудачное чтение не запоминается. Каталог меняется раз в сутки — минуты достаточно | `search-options.ts` |
| Ленивые разделы | все разделы, кроме входа, смены пароля, главной и «нет страницы», — `lazySection` в `app.tsx` (`lazy`, неудачная загрузка файла становится `SectionLoadError`); `Suspense` с индикатором и `SectionBoundary` — вокруг `Outlet` в `AppLayout`. После выкладки на сервере только файлы новой сборки, и вкладка, открытая раньше, при переходе в ещё не открытый раздел получает отказ загрузки: без границы ошибок React снял бы всю админку (белая страница). `SectionBoundary` показывает на месте раздела «Админка обновилась — обновите страницу.» и кнопку «Обновить страницу» (`location.reload()`), при любой другой ошибке раздела — короткое сообщение и ту же кнопку; меню остаётся, другой адрес начинает заново (граница с ключом `pathname`). Без автоматической перезагрузки: администратор может быть посреди ввода в другой вкладке, а кнопка — одно нажатие. Часть 6 (раздел «Ошибки») пользуется теми же `lazySection` и `SectionBoundary`. Основной файл сборки — около 390 КБ (было около 650 КБ), раздел «Поиск туров» — около 85 КБ, общие компоненты Mantine разделов — отдельный файл около 210 КБ; предел предупреждения сборки остаётся 1024 КБ. Пробный прогон в браузере (`pnpm e2e`) не меняется: он открывает «Менеджеры» — ленивый раздел под CSP сервера | `app.tsx`, `app-layout.tsx`, `section-boundary.tsx`, `vite.config.ts` |
| Форма поиска | город и страна — `Select` с поиском, курорты и питание — `MultiSelect` (Mantine, без новых зависимостей) с пределом выбора `SEARCH_MAX_RESORTS` и `SEARCH_MAX_MEALS` (`maxValues`: больше схема запроса не примет); даты — поля `type="date"`; ночи, бюджет — текст, взрослые, число детей, возраст каждого — выпадающие списки; звёзды — флажки по `stars` выбранной страны. Значения по умолчанию: вылет с завтрашнего дня (по Бишкеку) на неделю, 7–10 ночей, двое взрослых, бюджет в USD. Выбор другого города очищает страну, курорты и звёзды; пока грузятся списки нового выбора, страны, курорты и звёзды прежнего не показываются. Запрос проверяется `SearchQuerySchema` до отправки, отказ сервера (первая дата уже прошла, слишком далеко) показывается у поля. Пока поиск идёт, кнопка «Искать» недоступна, и Enter в поле второго поиска не начинает | `search-form.tsx`, `search-form-values.ts` |
| Результаты | как ответил каждый поставщик (под пометкой «может быть неполным», если `partial`; `busy` — «занято нашими запросами», отдельно от «не ответил»: запросы ждали мест, занятых другими нашими поисками), пометка результата из кеша, таблица: отель и категория (или «без звёзд»), курорт, номер и питание, дата вылета и ночи, цена в валюте поставщика и справочно в сомах (округлено до сома; «нет курса»), места в отеле и на рейсах туда и обратно, мгновенное подтверждение, поставщик, «Перепроверить цену» с результатом в строке. Страницы по 50 (`GET /api/searches/:id/offers?page=N`). Ответ `unknown` — что не найдено и до 30 вариантов, `unavailable` — предупреждение; при этом же состоянии в списках формы кнопка «Искать» недоступна | `search-results.tsx`, `search-page.tsx` |
| Ожидание блокировки в тестах | `waitForLockWaiter` (тесты «пониженный администратор не завершит запрос») переезжает в `test/support/lock-waiter.ts` и считает ждущих блокировку только в базе своего прогона: `pg_locks` общий на сервер, и чужой прогон на той же машине (другая копия репозитория, выполнение другой части) заканчивал ожидание раньше, чем запрос дошёл до блокировки, — тест «Настроек» части 3 так однажды упал при проверке этого плана. Им пользуются тесты «Настроек», помощника и «Поставщиков» | `test/support/lock-waiter.ts` |
| Тестовый `fetch` | обработчик маршрута получает и адрес запроса (`(init, url)`), а `calls()` — строку запроса (`search`): списки формы зависят от `?departure=…&country=…`, а маршрут сравнивается без неё | `test/fetch-mock.ts` |
| Переносы в следующие части | Часть 6: сбои запросов поставщиков в разделе «Ошибки» (в «Поставщиках» — только синхронизация каталога); `busy` в ответе перепроверки цены (`RecheckResponse` его не несёт, поэтому перепроверка, не дождавшаяся наших же мест, показывается как «поставщик не успел ответить»); перепроверка цены пока без сигнала отмены запроса (перенос части 4: клиент ушёл — запрос к поставщику всё равно доходит до конца); раздел «Ошибки» — через `lazySection` и внутри той же `SectionBoundary`. Этап 4: применение комиссии; `raw.specialOffer` (может содержать HTML) в админку не попадает — краткое предложение его не несёт, показывать как текст, когда понадобится. Часть 7: проверка на живых каталогах, сколько названий у поставщиков совпадает после нормализации и не нужна ли таблица соответствия названий (сейчас «Анталья» и «Анталия» — два варианта) | — |

**Сколько тестов проходит после каждой задачи.** До части — `Tests  1280 passed (1280)` и `Test Files  85 passed (85)`. Каждая задача добавляет:

| После задачи | Тестов больше на | Файлов тестов больше на | `Tests` и `Test Files` |
| --- | --- | --- | --- |
| 1 | 32 | 2 | 1312 и 87 |
| 2 | 6 | 1 | 1318 и 88 |
| 3 | 24 | 2 | 1342 и 90 |
| 4 | 17 | 2 | 1359 и 92 |
| 5 | 42 | 3 | 1401 и 95 |
| 6 | 34 | 3 | 1435 и 98 |

**Часть готова, когда** все шесть задач закоммичены и `pnpm check` из корня завершается с кодом 0.

## Global Constraints

Правила этапа 1 (разделы Global Constraints планов частей 1–7 и разделы 10–11 общего плана этапа 1) и частей 1–4 этапа 2 действуют полностью. К ним добавляются:

1. **Адрес и токен поставщика не покидают сервер:** ни ответы API, ни журнал, ни админка их не содержат; «настроен ли» — только есть ли номер среди настроенных.
2. **Каждое изменение данных администратором — под `underAdminAccessLock`,** с повторной проверкой автора внутри транзакции; отказ пишется в журнал с id автора и причиной. Просьба «Обновить каталог» данных не меняет: её проверяет охрана маршрута, и она пишется в журнал с id автора.
3. **Каталог читается по индексам и только активные строки, условием `active` буквально;** каждый список ограничен по длине и в базе, и в ответе.
4. **Все тексты интерфейса — в `apps/admin/src/i18n/ru.ts`;** английская фраза сервера показывается только как «Подробности».
5. **Тесты не оставляют данных в общей базе прогона:** поставщики возвращаются включёнными, без комиссии и состояния синхронизации, задачи `catalog.sync` удаляются после каждого теста, каталоги — в конце файла. Токены — только `fake-…`, живые API и `.env` не трогаются.
6. **Миграций и новых зависимостей нет.**

## Review Focus

1. **Доступ и блокировка.** Тесты: Task 2 (`underAdminAccessLock`; `support/lock-waiter.ts`), Task 3 (`access`, `refuses an administrator demoted while the request is on its way`, `refuses %s with the issues of the request`), Task 4 (`is open to a manager and to an administrator`).
2. **Состояние синхронизации и кнопка.** Тесты: Task 3 (`says that the sync is running`, `says until when the sync waits for its next attempt`, `does not queue a second sync while one is queued, and says so`, `queues a new sync once the last one has finished`, `refuses a supplier whose variables are not set, queueing nothing`), Task 5 (`says that a sync is already %s, and until when`).
3. **Списки формы и одинаковые названия.** Тесты: Task 4 (`distinctNames`, `lists the countries sold from a city, whatever the case or the alphabet of its name`, `leaves out a supplier that is switched off, at once`, `says that no supplier can be searched, or that their catalogs are empty`, `keeps the lists of a form state for a minute`, `keeps 500 form states, the oldest going first`).
4. **Тексты и состояния раздела «Поставщики»; раздел, который не открылся.** Тесты: Task 5 (`marks a supplier that refuses us as not working, in Russian, with the details`, `says which supplier variables nobody uses`, `switches one supplier at a time`, `changes the commission only within its range, and clears it with an empty field`; `section-boundary.spec.tsx`: `says the panel was updated when its file is gone, and reloads the page`, `shows a short message for any other error, without the error itself`, `keeps the menu of the panel and says it was updated, instead of a blank page`).
5. **Форма и результаты поиска.** Тесты: Task 6 (`searches with what the form says and shows the offers`, `checks the form before asking the server`, `marks partial results and says how each supplier answered`, `says that a supplier was busy with our own requests, apart from not answering`, `keeps the search button off while a search runs`, `rechecks the price of an offer and shows %s`, `reads further pages of the offers`).

---

### Task 1: Контракты раздела «Поставщики» и списков формы поиска

Вид поставщика с состоянием каталога и задачей синхронизации, изменения и запрос синхронизации, комиссия, коды ошибок; запрос и ответ списков формы поиска.

**Files:**
- Create: `packages/contracts/src/suppliers.ts`, `packages/contracts/src/search-options.ts`
- Test: `packages/contracts/src/suppliers.spec.ts`, `packages/contracts/src/search-options.spec.ts`
- Modify: `packages/contracts/src/index.ts` (весь файл: экспорт двух новых модулей)

**Interfaces:**
- Consumes (часть 4): `SearchNameSchema`, `SEARCH_UNAVAILABLE_REASONS`.
- Produces: `CATALOG_SYNC_OUTCOMES`, `CatalogSyncOutcome`, `CatalogSyncSummarySchema`, `CATALOG_SYNC_JOB_STATES`, `CatalogSyncJobState`, `CatalogSyncJobSchema`, `SupplierCatalogStateSchema`, `COMMISSION_PERCENT_MAX`, `COMMISSION_FRACTION_DIGITS`, `CommissionPercentSchema`, `SupplierViewSchema` (`SupplierView`), `SupplierListResponseSchema`, `UpdateSupplierRequestSchema`, `UpdateSupplierResponseSchema`, `SyncSupplierResponseSchema`, `SuppliersErrorCode`; `SearchOptionsQuerySchema` (`SearchOptionsQuery`), `SearchOptionsResponseSchema` (`SearchOptionsResponse`).

- [ ] **Step 1: Убедиться, что основа — та, на которой написан план**

Файлы, которые план заменяет целиком, должны быть такими, как в `main` 34849c8: иначе замена потеряет чужие правки.

Run:

```bash
while read -r hash file; do [ "$(git hash-object "$file")" = "$hash" ] || echo "ОТЛИЧАЕТСЯ: $file"; done <<'EOF'
1d8080b425a34f041562f6877820cc28c9217896 README.md
6a2f51053110d84b5ef24b08e51046058d31983f apps/admin/src/app.tsx
694a69a65452f7ca379e0b27779e0411faa054a5 apps/admin/src/format.spec.ts
ed3c60b76871090b1ea1e05a991925186c6158d2 apps/admin/src/format.ts
018c9155fdeb3bf0ab1c7291fc453114dc85c76c apps/admin/src/i18n/ru.ts
bc5874190ef3b9939719373703bfc7987c870869 apps/admin/src/layout/app-layout.tsx
61073a92827033be9e5a96edb04ba0f59096f6c6 apps/admin/src/test/fetch-mock.ts
0ad8ceabbe9f07b30e23b06aa484b6980226c161 apps/admin/vite.config.ts
1e2e800b8c69568d3032f3d0f03881b8b404cc87 apps/api/src/catalog/catalog-jobs.ts
c67d791ff7726bad486f684f901ed482bac0d353 apps/api/src/managers/manager-accounts.service.ts
8face36355fb7cced19d6e5eacc12060f5f2f274 apps/api/src/queue/queue.module.ts
ea106781bd5d7a657f2255fb8d88995fa2971da6 apps/api/src/search/search-catalog.ts
edbbd6fa662641953e2730a2ac2352ddd2645056 apps/api/src/search/search.module.ts
cf8aa0b1c7f480e1efe79f26ab85b5b23a54dfeb apps/api/src/search/search.service.ts
bffbeb69306f6795ba06a94c637ede33a80ef4fd apps/api/src/settings/settings-store.ts
1512625df0070949600141dab81513ccf136fc5a apps/api/src/suppliers/suppliers.module.ts
b40d89a3438b233184026da8a921ba011683a22d apps/api/src/suppliers/suppliers.service.ts
8772fdb0d8fdd552b0ecb976e6c1831b7527bcc1 apps/api/src/web.module.ts
fe124de6ee06ece5ba89893742cb6393cc10c6d5 apps/api/test/search.int-spec.ts
51f929b7f972c4c5b5c0b4668bac5a7d4cb3433a apps/api/test/settings-api.int-spec.ts
e46f83268018c0061e70d743e8ba52d2fa79fb05 packages/contracts/src/index.ts
EOF
```

Expected: пустой вывод. Иначе остановитесь и сообщите: изменения части 5 в названных файлах нужно перенести на их действующий текст.

- [ ] **Step 2: Написать падающие тесты**

Создайте `packages/contracts/src/suppliers.spec.ts`:

```ts
import { describe, expect, it } from 'vitest';
import {
  CommissionPercentSchema,
  SupplierListResponseSchema,
  type SupplierView,
  UpdateSupplierRequestSchema,
} from './suppliers.js';

const SUPPLIER: SupplierView = {
  id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d10',
  code: 'kompas',
  name: 'Kompas',
  envIndex: 1,
  configured: true,
  enabled: true,
  commissionPercent: 7.5,
  catalog: {
    lastSuccessAt: '2026-10-07T22:01:00.000Z',
    lastAttemptAt: '2026-10-07T22:00:00.000Z',
    outcome: 'ok',
    error: null,
    summary: {
      departures: 2,
      countries: 10,
      routes: 14,
      resorts: 120,
      meals: 8,
      hotels: 4000,
      skipped: { resorts: 0, meals: 0, hotels: 3 },
      held: { all: false, countries: [], departures: [], routes: 0, resorts: 0, hotels: 0 },
    },
    job: {
      state: 'waiting_retry',
      requestedAt: '2026-10-08T05:00:00.000Z',
      retryAt: '2026-10-08T05:07:30.000Z',
    },
  },
};

describe('CommissionPercentSchema', () => {
  it.each([0, 7.5, 12.34, 100])('accepts %s', (value) => {
    expect(CommissionPercentSchema.safeParse(value).success).toBe(true);
  });

  it.each([
    ['below zero', -0.01],
    ['above 100', 100.01],
    ['three decimals', 12.345],
    ['a string', '7.5'],
    ['not a number', Number.NaN],
  ])('refuses %s', (_name, value) => {
    expect(CommissionPercentSchema.safeParse(value).success).toBe(false);
  });
});

describe('UpdateSupplierRequestSchema', () => {
  it.each([
    [{ enabled: false }],
    [{ commissionPercent: 10 }],
    [{ commissionPercent: null }],
    [{ enabled: true, commissionPercent: 0 }],
  ])('accepts %j', (body) => {
    expect(UpdateSupplierRequestSchema.safeParse(body).success).toBe(true);
  });

  it.each([
    ['an empty body', {}],
    ['only fields it does not change', { code: 'other', envIndex: 3 }],
    ['enabled as a string', { enabled: 'false' }],
    ['a commission out of range', { commissionPercent: 101 }],
  ])('refuses %s', (_name, body) => {
    expect(UpdateSupplierRequestSchema.safeParse(body).success).toBe(false);
  });

  it('drops the fields an administrator cannot change', () => {
    const parsed = UpdateSupplierRequestSchema.parse({ enabled: false, envIndex: 3 });

    expect(parsed).toEqual({ enabled: false });
  });
});

describe('SupplierListResponseSchema', () => {
  it('reads a supplier with its catalog state and a sync waiting for a retry', () => {
    const parsed = SupplierListResponseSchema.parse({
      suppliers: [SUPPLIER],
      unusedEnvIndexes: [3],
    });

    expect(parsed.suppliers[0]).toEqual(SUPPLIER);
    expect(parsed.unusedEnvIndexes).toEqual([3]);
  });

  it('reads a supplier that has never been synced', () => {
    const never: SupplierView = {
      ...SUPPLIER,
      configured: false,
      commissionPercent: null,
      catalog: {
        lastSuccessAt: null,
        lastAttemptAt: null,
        outcome: null,
        error: null,
        summary: null,
        job: null,
      },
    };

    expect(SupplierListResponseSchema.parse({ suppliers: [never], unusedEnvIndexes: [] })).toEqual({
      suppliers: [never],
      unusedEnvIndexes: [],
    });
  });

  it('refuses an outcome it does not know', () => {
    const odd = { ...SUPPLIER, catalog: { ...SUPPLIER.catalog, outcome: 'exploded' } };

    expect(
      SupplierListResponseSchema.safeParse({ suppliers: [odd], unusedEnvIndexes: [] }).success,
    ).toBe(false);
  });
});
```

Создайте `packages/contracts/src/search-options.spec.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { SearchOptionsQuerySchema, SearchOptionsResponseSchema } from './search-options.js';
import { SEARCH_NAME_MAX_LENGTH } from './search.js';

describe('SearchOptionsQuerySchema', () => {
  it.each([[{}], [{ departure: 'Бишкек' }], [{ departure: 'Бишкек', country: 'Турция' }]])(
    'accepts %j',
    (query) => {
      expect(SearchOptionsQuerySchema.parse(query)).toEqual(query);
    },
  );

  it('trims the names', () => {
    expect(SearchOptionsQuerySchema.parse({ departure: ' Бишкек ', country: 'Турция ' })).toEqual({
      departure: 'Бишкек',
      country: 'Турция',
    });
  });

  it('refuses a country without a departure city, at the country', () => {
    const result = SearchOptionsQuerySchema.safeParse({ country: 'Турция' });

    expect(result.success).toBe(false);
    expect(result.error?.issues.map((issue) => issue.path)).toEqual([['country']]);
  });

  it.each([
    ['an empty name', { departure: '' }],
    ['a blank name', { departure: '   ' }],
    ['a name over the limit', { departure: 'x'.repeat(SEARCH_NAME_MAX_LENGTH + 1) }],
  ])('refuses %s', (_name, query) => {
    expect(SearchOptionsQuerySchema.safeParse(query).success).toBe(false);
  });
});

describe('SearchOptionsResponseSchema', () => {
  it('reads the lists of a departure city and a country', () => {
    const options = {
      departures: ['Бишкек', 'Ош'],
      countries: ['Египет', 'Турция'],
      resorts: ['Анталья', 'Кемер'],
      meals: ['AI', 'UAI'],
      stars: [4, 5],
      unavailable: null,
    };

    expect(SearchOptionsResponseSchema.parse(options)).toEqual(options);
  });

  it('reads that nothing can be searched yet', () => {
    const options = {
      departures: [],
      countries: [],
      resorts: [],
      meals: [],
      stars: [],
      unavailable: 'no_catalog',
    };

    expect(SearchOptionsResponseSchema.parse(options)).toEqual(options);
  });

  it('refuses stars outside 1 to 5', () => {
    const options = {
      departures: [],
      countries: [],
      resorts: [],
      meals: [],
      stars: [0, 6],
      unavailable: null,
    };

    expect(SearchOptionsResponseSchema.safeParse(options).success).toBe(false);
  });
});
```

В файлах 21 и 11 тестов.

- [ ] **Step 3: Убедиться, что тесты падают**

Run: `pnpm test`

Expected: FAIL. Не загружаются только два новых файла: `Error: Cannot find module './suppliers.js' imported from …/packages/contracts/src/suppliers.spec.ts` и `Error: Cannot find module './search-options.js' imported from …/packages/contracts/src/search-options.spec.ts`. Строки `Test Files  2 failed | 85 passed (87)` и `Tests  1280 passed (1280)`.

- [ ] **Step 4: Написать контракты**

Создайте `packages/contracts/src/suppliers.ts`:

```ts
import * as z from 'zod';

/*
 * The «Поставщики» section (spec, section 9): each supplier with its state, switched on and off by
 * an administrator, its commission, and the sync of its catalog asked for by a button. Suppliers
 * themselves come from migrations: the section neither creates nor removes one.
 */

/**
 * How the last catalog sync of a supplier ended: `ok`, a supplier error kind, `internal` (a failure
 * on our side: the database, a bug) or `interrupted` (stopped before it finished). The API keeps
 * the same list for its column (`CATALOG_SYNC_OUTCOMES` of apps/api/src/db/schema.ts); a test there
 * checks that the two agree.
 */
export const CATALOG_SYNC_OUTCOMES = [
  'ok',
  'auth',
  'timeout',
  'bad_request',
  'narrow_range',
  'no_results',
  'unavailable',
  'unknown',
  'internal',
  'interrupted',
] as const;
export type CatalogSyncOutcome = (typeof CATALOG_SYNC_OUTCOMES)[number];

const count = () => z.int().min(0);

/**
 * What the last successful sync saw: rows of each kind, rows of the supplier's answers it could
 * not read (`skipped`), and what it held back (`held`: rows the supplier no longer listed but that
 * stayed active, a shrink too sharp to trust at once — `all` for the whole catalog, otherwise the
 * countries and departure cities whose rows were kept, by the supplier's ids).
 */
export const CatalogSyncSummarySchema = z.object({
  departures: count(),
  countries: count(),
  routes: count(),
  resorts: count(),
  meals: count(),
  hotels: count(),
  skipped: z.object({ resorts: count(), meals: count(), hotels: count() }),
  held: z.object({
    all: z.boolean(),
    countries: z.array(z.string()),
    departures: z.array(z.string()),
    routes: count(),
    resorts: count(),
    hotels: count(),
  }),
});
export type CatalogSyncSummary = z.infer<typeof CatalogSyncSummarySchema>;

/**
 * A sync of the supplier that is in the queue: `queued` — waiting for the worker, `running` — under
 * way, `waiting_retry` — an attempt failed and the next one starts at `retryAt`. One at a time per
 * supplier: a new request for a sync waits for this one.
 */
export const CATALOG_SYNC_JOB_STATES = ['queued', 'running', 'waiting_retry'] as const;
export type CatalogSyncJobState = (typeof CATALOG_SYNC_JOB_STATES)[number];

export const CatalogSyncJobSchema = z.object({
  state: z.enum(CATALOG_SYNC_JOB_STATES),
  /** When the sync was asked for (the daily job or a button). ISO 8601 with time zone. */
  requestedAt: z.iso.datetime({ offset: true }),
  /** With `waiting_retry`: when the next attempt starts; null otherwise. */
  retryAt: z.iso.datetime({ offset: true }).nullable(),
});
export type CatalogSyncJob = z.infer<typeof CatalogSyncJobSchema>;

/** The catalog of a supplier: how its syncs went and whether one is in the queue now. */
export const SupplierCatalogStateSchema = z.object({
  /** When the last successful sync finished: the catalog is as of this moment. */
  lastSuccessAt: z.iso.datetime({ offset: true }).nullable(),
  /** When the last sync, successful or not, started. */
  lastAttemptAt: z.iso.datetime({ offset: true }).nullable(),
  /** How the last sync ended; null before the first one. */
  outcome: z.enum(CATALOG_SYNC_OUTCOMES).nullable(),
  /**
   * The failure of the last sync in a sentence (English, for the technical details), or on `ok`
   * what it held back; null when there is nothing to say.
   */
  error: z.string().nullable(),
  /** What the last successful sync saw; null before the first one. */
  summary: CatalogSyncSummarySchema.nullable(),
  /** The sync in the queue; null when none is. */
  job: CatalogSyncJobSchema.nullable(),
});
export type SupplierCatalogState = z.infer<typeof SupplierCatalogStateSchema>;

/** The largest commission, percent. */
export const COMMISSION_PERCENT_MAX = 100;
/** Decimals a commission may have: the column is `numeric(5, 2)`. */
export const COMMISSION_FRACTION_DIGITS = 2;

/** Our commission on a supplier's prices, percent: 0 to 100, at most two decimals. */
export const CommissionPercentSchema = z
  .number()
  .min(0)
  .max(COMMISSION_PERCENT_MAX)
  .refine((value) => Number(value.toFixed(COMMISSION_FRACTION_DIGITS)) === value, {
    message: `At most ${COMMISSION_FRACTION_DIGITS} decimals`,
  });

/** A supplier as the «Поставщики» section shows it. Never its address or token. */
export const SupplierViewSchema = z.object({
  id: z.uuid(),
  /** Stable machine name (`kompas`). */
  code: z.string(),
  name: z.string(),
  /** `N` of its `SUPPLIER_<N>_BASE_URL` and `SUPPLIER_<N>_API_TOKEN` variables. */
  envIndex: z.int(),
  /** Both variables are set: requests can be made. */
  configured: z.boolean(),
  /** Switched on by an administrator: searches ask it. */
  enabled: z.boolean(),
  /** Null until an administrator sets it. */
  commissionPercent: z.number().nullable(),
  catalog: SupplierCatalogStateSchema,
});
export type SupplierView = z.infer<typeof SupplierViewSchema>;

/** Response of `GET /api/suppliers`. */
export const SupplierListResponseSchema = z.object({
  /** Every supplier, in the order of their environment numbers. */
  suppliers: z.array(SupplierViewSchema),
  /**
   * Numbers `N` whose `SUPPLIER_<N>_*` variables are set while no supplier refers to them: those
   * variables are not used by anything (a supplier is code plus a migration, not a variable).
   */
  unusedEnvIndexes: z.array(z.int()),
});
export type SupplierListResponse = z.infer<typeof SupplierListResponseSchema>;

/** Body of `PATCH /api/suppliers/:id`: any of the fields, at least one. Null clears the commission. */
export const UpdateSupplierRequestSchema = z
  .object({
    enabled: z.boolean().optional(),
    commissionPercent: CommissionPercentSchema.nullable().optional(),
  })
  .refine((body) => body.enabled !== undefined || body.commissionPercent !== undefined, {
    message: 'Nothing to change',
  });
export type UpdateSupplierRequest = z.infer<typeof UpdateSupplierRequestSchema>;

/** Response of `PATCH /api/suppliers/:id`. */
export const UpdateSupplierResponseSchema = z.object({ supplier: SupplierViewSchema });
export type UpdateSupplierResponse = z.infer<typeof UpdateSupplierResponseSchema>;

/**
 * Response of `POST /api/suppliers/:id/sync`: `queued` — a sync was put in the queue now; false —
 * one was already there (queued, running or waiting for a retry: `supplier.catalog.job` says which
 * and until when), and that one will do.
 */
export const SyncSupplierResponseSchema = z.object({
  queued: z.boolean(),
  supplier: SupplierViewSchema,
});
export type SyncSupplierResponse = z.infer<typeof SyncSupplierResponseSchema>;

/** `code` values of ApiError the «Поставщики» routes answer with. The admin panel translates by code. */
export const SuppliersErrorCode = {
  /** 404: no supplier with this id. */
  notFound: 'SUPPLIER_NOT_FOUND',
  /** 409: the supplier's address and token are not set: there is nothing to sync with. */
  notConfigured: 'SUPPLIER_NOT_CONFIGURED',
} as const;
```

Создайте `packages/contracts/src/search-options.ts`:

```ts
import * as z from 'zod';
import { SEARCH_UNAVAILABLE_REASONS, SearchNameSchema } from './search.js';

/*
 * What the form of the «Поиск туров» section offers to choose from (`GET /api/search/options`):
 * the names the search understands, read from the catalogs of the suppliers that can be searched
 * now. A request is still checked by the search itself: the catalog may change in between.
 */

/**
 * Query of `GET /api/search/options`: the countries are those sold from `departure`; the resorts
 * and the stars, those of `country` sold from `departure`. A country without a departure city is
 * refused: which countries are sold depends on the city.
 */
export const SearchOptionsQuerySchema = z
  .object({
    departure: SearchNameSchema.optional(),
    country: SearchNameSchema.optional(),
  })
  .refine((query) => query.country === undefined || query.departure !== undefined, {
    path: ['country'],
    message: 'A country needs a departure city',
  });
export type SearchOptionsQuery = z.infer<typeof SearchOptionsQuerySchema>;

/**
 * Response of `GET /api/search/options`. Each list holds every name once, in Russian alphabetical
 * order, at most SEARCH_MAX_OPTIONS names (stars: in increasing order). Two suppliers' names that
 * differ only in case, `ё`/`е` or spaces are one name, written as the supplier first in order
 * (by its environment number) writes it: the search compares names the same way and asks every
 * supplier that knows the name, so one entry stands for them all.
 */
export const SearchOptionsResponseSchema = z.object({
  departures: z.array(z.string()),
  /** Empty without `departure`, or when no country is sold from it. */
  countries: z.array(z.string()),
  /** Empty without `departure` and `country`. */
  resorts: z.array(z.string()),
  /** The meal groups of every searchable supplier, whatever the country. */
  meals: z.array(z.string()),
  /** The stars (1 to 5) of the active hotels of the country; empty without a country. */
  stars: z.array(z.int().min(1).max(5)),
  /**
   * Why there is nothing to search now, whatever the form says (the reasons of the search's own
   * `unavailable` answer); null when there is.
   */
  unavailable: z.enum(SEARCH_UNAVAILABLE_REASONS).nullable(),
});
export type SearchOptionsResponse = z.infer<typeof SearchOptionsResponseSchema>;
```

Замените содержимое `packages/contracts/src/index.ts` целиком на:

```ts
export * from './auth.js';
export * from './errors.js';
export * from './health.js';
export * from './managers.js';
export * from './search-options.js';
export * from './search.js';
export * from './settings-api.js';
export * from './settings.js';
export * from './suppliers.js';
```

- [ ] **Step 5: Убедиться, что тесты проходят**

Run: `pnpm test`

Expected: PASS. `Test Files  87 passed (87)` и `Tests  1312 passed (1312)`.

- [ ] **Step 6: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Test Files  87 passed (87)` и `Tests  1312 passed (1312)`.

- [ ] **Step 7: Коммит**

```bash
git add packages/contracts/src
git commit -m "feat(contracts): the suppliers section and the lists of the search form" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Run: `git status --short`

Expected: пустой вывод.

### Task 2: Общий помощник блокировки изменений администратора

`underAdminAccessLock` — то, что «Менеджеры» и «Настройки» делали каждый сам: транзакция под общей блокировкой и повторная проверка автора. Оба раздела переходят на него, их поведение не меняется. Тестам — общий `waitForLockWaiter`, который считает только ждущих в базе своего прогона.

**Files:**
- Modify: `apps/api/src/managers/manager-accounts.service.ts` (весь файл: `underAdminAccessLock`, `ManagerAccountsService` пользуется им)
- Modify: `apps/api/src/settings/settings-store.ts` (весь файл: `write` пользуется им, `#checkActor` удалён)
- Create: `apps/api/test/support/lock-waiter.ts`
- Test: `apps/api/test/admin-access.int-spec.ts`, `apps/api/test/settings-api.int-spec.ts` (весь файл: `waitForLockWaiter` — из `support/lock-waiter.ts`)

**Interfaces:**
- Consumes (этап 1, часть 3): `MANAGER_ACCESS_LOCK_SQL`, `ActorNotAdminError`, `withTransaction`, `Tx`, таблица `managers`.
- Produces: `underAdminAccessLock<T>(pool, actorId, work: (tx: Tx) => Promise<T>): Promise<T>`; тестам — `waitForLockWaiter(client)`.

- [ ] **Step 1: Написать падающий тест**

Тесты, где запрос администратора ждёт блокировку, которую держит тест, ждали любого ждущего на всём сервере PostgreSQL; общий помощник считает только базу своего прогона.

Создайте `apps/api/test/support/lock-waiter.ts`:

```ts
import type pg from 'pg';

/**
 * Resolves once another connection to this database waits for an advisory lock: the request a
 * test sent has passed the guards and waits for the access lock the test holds. Waiters of other
 * databases do not count — the server is shared with other test runs (another checkout, a CI job
 * on the same machine), and one of theirs would end the wait before this request reached the lock.
 */
export async function waitForLockWaiter(client: pg.PoolClient): Promise<void> {
  for (let attempt = 0; attempt < 200; attempt += 1) {
    const { rows } = await client.query<{ waiting: number }>(
      `SELECT count(*)::int AS waiting FROM pg_locks
        WHERE locktype = 'advisory' AND NOT granted
          AND database = (SELECT oid FROM pg_database WHERE datname = current_database())`,
    );
    if (rows[0]!.waiting > 0) return;
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  throw new Error('No request waited for the access lock');
}
```

Замените содержимое `apps/api/test/settings-api.int-spec.ts` целиком на (своя функция `waitForLockWaiter` удалена, она импортируется; тесты не меняются):

```ts
import {
  ApiErrorSchema,
  SETTING_KEYS,
  SettingChangeResponseSchema,
  SettingListResponseSchema,
  SettingsErrorCode,
  SettingsHistoryResponseSchema,
} from '@amin/contracts';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { inArray } from 'drizzle-orm';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { Db } from '../src/db/client.js';
import { DATABASE, DATABASE_POOL } from '../src/db/database.module.js';
import { settings, settingsHistory } from '../src/db/schema.js';
import { MANAGER_ACCESS_LOCK_SQL } from '../src/managers/manager-accounts.service.js';
import { signIn, type SignedInManager } from './support/auth.js';
import { createTestApp } from './support/create-test-app.js';
import { createLogCapture } from './support/log-capture.js';
import { waitForLockWaiter } from './support/lock-waiter.js';

type Method = 'GET' | 'PUT' | 'DELETE';

describe('the «Настройки» routes', () => {
  const log = createLogCapture();
  let app: NestFastifyApplication;
  let db: Db;
  let admin: SignedInManager;

  beforeAll(async () => {
    app = await createTestApp({ logLevel: 'info', logDestination: log.destination });
    db = app.get<Db>(DATABASE);
    admin = await signIn(app, { role: 'admin' });
  });

  // The settings of the application are shared by every file of the run: none stays changed.
  afterEach(async () => {
    await db.delete(settings).where(inArray(settings.key, SETTING_KEYS));
    await db.delete(settingsHistory).where(inArray(settingsHistory.key, SETTING_KEYS));
  });

  afterAll(async () => {
    await app.close();
  });

  const call = (method: Method, url: string, cookie: string | undefined, payload?: object) =>
    app.inject({
      method,
      url: `/api${url}`,
      headers: cookie === undefined ? {} : { cookie },
      ...(payload === undefined ? {} : { payload }),
    });
  const put = (key: string, value: unknown, cookie = admin.cookie) =>
    call('PUT', `/settings/${encodeURIComponent(key)}`, cookie, { value });
  const errorOf = (res: { json: () => unknown }) => ApiErrorSchema.parse(res.json());
  const settingOf = async (key: string) => {
    const res = await call('GET', '/settings', admin.cookie);
    return SettingListResponseSchema.parse(res.json()).settings.find((s) => s.key === key);
  };
  const history = async (query = '') =>
    SettingsHistoryResponseSchema.parse(
      (await call('GET', `/settings/history${query}`, admin.cookie)).json(),
    );

  describe('access', () => {
    const routes: [Method, string, object?][] = [
      ['GET', '/settings'],
      ['GET', '/settings/history'],
      ['PUT', '/settings/search.cacheMinutes', { value: 10 }],
      ['DELETE', '/settings/search.cacheMinutes'],
    ];

    it.each(routes)('%s %s needs a session', async (method, url, payload) => {
      const res = await call(method, url, undefined, payload);

      expect(res.statusCode).toBe(401);
    });

    it.each(routes)(
      '%s %s is refused to a manager without the admin role',
      async (method, url, payload) => {
        const manager = await signIn(app, { role: 'manager' });

        const res = await call(method, url, manager.cookie, payload);

        expect(res.statusCode).toBe(403);
        expect(errorOf(res).code).toBe('FORBIDDEN');
      },
    );

    it('is refused to an administrator who has not replaced an issued password yet', async () => {
      const fresh = await signIn(app, { role: 'admin', mustChangePassword: true });

      const res = await call('GET', '/settings', fresh.cookie);

      expect(res.statusCode).toBe(403);
      expect(errorOf(res).code).toBe('PASSWORD_CHANGE_REQUIRED');
    });

    it('refuses a change sent from another site', async () => {
      const res = await app.inject({
        method: 'PUT',
        url: '/api/settings/search.cacheMinutes',
        headers: { cookie: admin.cookie, origin: 'https://evil.example' },
        payload: { value: 10 },
      });

      expect(res.statusCode).toBe(403);
      expect(errorOf(res).code).toBe('CROSS_SITE_REQUEST');
      expect((await settingOf('search.cacheMinutes'))?.overridden).toBe(false);
    });

    it.each([
      ['PUT', 'update'],
      ['DELETE', 'reset'],
    ] as const)(
      '%s refuses an administrator demoted while the request is on its way',
      async (method, action) => {
        const key = 'search.cacheMinutes';
        await put(key, 10);
        const demoted = await signIn(app, { role: 'admin' });

        // Another administrator holds the access lock and is taking the role away: the request
        // has passed the role check and waits for the lock, then must see the demotion.
        const other = await app.get<pg.Pool>(DATABASE_POOL).connect();
        let committed = false;
        try {
          await other.query('BEGIN');
          await other.query(MANAGER_ACCESS_LOCK_SQL);
          await other.query(`UPDATE managers SET role = 'manager' WHERE id = $1`, [
            demoted.manager.id,
          ]);

          const pending = call(
            method,
            `/settings/${key}`,
            demoted.cookie,
            method === 'PUT' ? { value: 20 } : undefined,
          );
          await waitForLockWaiter(other);
          await other.query('COMMIT');
          committed = true;
          const res = await pending;

          expect(res.statusCode).toBe(403);
          expect(errorOf(res).code).toBe('FORBIDDEN');
        } finally {
          // Never return a connection to the pool inside a transaction that holds the lock.
          if (!committed) await other.query('ROLLBACK').catch(() => undefined);
          other.release();
        }
        expect(await settingOf(key)).toMatchObject({ value: 10, overridden: true });
        expect((await history()).entries).toHaveLength(1);
        expect(log.entries().findLast((e) => e.msg === 'setting change refused')).toMatchObject({
          actorId: demoted.manager.id,
          key,
          action,
          reason: 'ActorNotAdminError',
        });
      },
    );
  });

  describe('GET /api/settings', () => {
    it('lists every setting with its default, its range and nothing stored', async () => {
      const res = await call('GET', '/settings', admin.cookie);

      expect(res.statusCode).toBe(200);
      expect(res.headers['cache-control']).toBe('no-store');
      const { settings: list } = SettingListResponseSchema.parse(res.json());
      expect(list.map((setting) => setting.key)).toEqual(SETTING_KEYS);
      expect(list[0]).toEqual({
        key: 'search.supplierTimeoutSeconds',
        group: 'search',
        value: 15,
        default: 15,
        overridden: false,
        storedValueIgnored: false,
        input: { kind: 'integer', min: 3, max: 120, unit: 'seconds' },
        updatedAt: null,
        updatedBy: null,
      });
      expect(list.find((setting) => setting.key === 'business.kgsRates')).toMatchObject({
        group: 'business',
        value: {},
        input: { kind: 'rates', currencies: ['USD', 'EUR', 'RUB', 'KZT'] },
      });
    });

    it('shows the default, and says so, for a stored value that no longer passes', async () => {
      await db.insert(settings).values({ key: 'search.cacheMinutes', value: 'soon' });

      expect(await settingOf('search.cacheMinutes')).toMatchObject({
        value: 5,
        overridden: false,
        storedValueIgnored: true,
        updatedAt: expect.any(String) as string,
      });
    });
  });

  describe('PUT /api/settings/:key', () => {
    it('stores a value, shows who stored it, and records the change', async () => {
      const res = await put('business.kgsRates', { USD: 87.45, KZT: 0.1727 });

      expect(res.statusCode).toBe(200);
      const { setting, changed } = SettingChangeResponseSchema.parse(res.json());
      expect(changed).toBe(true);
      expect(setting).toMatchObject({
        key: 'business.kgsRates',
        value: { USD: 87.45, KZT: 0.1727 },
        default: {},
        overridden: true,
        storedValueIgnored: false,
        updatedBy: admin.manager.name,
      });
      expect(Date.parse(setting.updatedAt!)).toBeGreaterThan(Date.now() - 60_000);
      expect(await settingOf('business.kgsRates')).toEqual(setting);
      expect((await history()).entries).toMatchObject([
        {
          key: 'business.kgsRates',
          oldValue: null,
          newValue: { USD: 87.45, KZT: 0.1727 },
          managerName: admin.manager.name,
        },
      ]);
    });

    it('records nothing when the value in force stays the same', async () => {
      const unchanged = await put('search.cacheMinutes', 5);
      await put('search.cacheMinutes', 10);
      const again = await put('search.cacheMinutes', 10);

      expect(SettingChangeResponseSchema.parse(unchanged.json())).toMatchObject({
        changed: false,
        setting: { value: 5, overridden: false },
      });
      expect(SettingChangeResponseSchema.parse(again.json())).toMatchObject({
        changed: false,
        setting: { value: 10, overridden: true },
      });
      expect((await history()).entries).toHaveLength(1);
    });

    it.each([
      ['a number out of range', 'search.cacheMinutes', 61, ['value']],
      ['a fraction', 'search.supplierConcurrency', 1.5, ['value']],
      ['a number as a string', 'search.supplierConcurrency', '2', ['value']],
      ['nothing', 'search.supplierConcurrency', undefined, ['value']],
      ['a currency outside the list', 'business.kgsRates', { GBP: 110 }, ['value']],
      ['a rate with five decimals', 'business.kgsRates', { KZT: 0.17271 }, ['value', 'KZT']],
    ])('refuses %s with the issues of the value', async (_name, key, value, path) => {
      const res = await put(key, value);

      expect(res.statusCode).toBe(400);
      const error = errorOf(res);
      expect(error.code).toBe('VALIDATION_FAILED');
      expect(error.issues?.[0]?.path).toEqual(path);
      expect((await settingOf(key))?.overridden).toBe(false);
      expect((await history()).entries).toEqual([]);
    });

    it.each(['search.unknown', 'toString', '__proto__'])(
      'answers 404 for the key %s',
      async (key) => {
        const res = await put(key, 10);

        expect(res.statusCode).toBe(404);
        expect(errorOf(res).code).toBe(SettingsErrorCode.notFound);
      },
    );

    it('writes two changes made at the same time one after the other', async () => {
      const [first, second] = await Promise.all([
        put('search.offersForAi', 3),
        put('search.offersForAi', 12),
      ]);

      expect([first.statusCode, second.statusCode]).toEqual([200, 200]);
      const entries = (await history()).entries.toReversed();
      expect(entries).toHaveLength(2);
      expect(entries[0]!.oldValue).toBeNull();
      expect(entries[1]!.oldValue).toEqual(entries[0]!.newValue);
      expect((await settingOf('search.offersForAi'))?.value).toEqual(entries[1]!.newValue);
    });
  });

  describe('DELETE /api/settings/:key', () => {
    it('goes back to the default and records that, once', async () => {
      await put('search.maxRequestsPerSearch', 10);

      const reset = await call('DELETE', '/settings/search.maxRequestsPerSearch', admin.cookie);
      const again = await call('DELETE', '/settings/search.maxRequestsPerSearch', admin.cookie);

      expect(reset.statusCode).toBe(200);
      expect(SettingChangeResponseSchema.parse(reset.json())).toEqual({
        changed: true,
        setting: expect.objectContaining({
          value: 6,
          overridden: false,
          updatedAt: null,
          updatedBy: null,
        }) as object,
      });
      expect(SettingChangeResponseSchema.parse(again.json()).changed).toBe(false);
      expect((await history()).entries).toMatchObject([
        { key: 'search.maxRequestsPerSearch', oldValue: 10, newValue: null },
        { key: 'search.maxRequestsPerSearch', oldValue: null, newValue: 10 },
      ]);
    });

    it('answers 404 for an unknown key', async () => {
      const res = await call('DELETE', '/settings/search.unknown', admin.cookie);

      expect(res.statusCode).toBe(404);
      expect(errorOf(res).code).toBe(SettingsErrorCode.notFound);
    });
  });

  describe('GET /api/settings/history', () => {
    it('pages the changes newest first', async () => {
      for (const value of [1, 2, 3]) await put('search.offersForAi', value);

      const first = await history('?limit=2');
      const second = await history(`?limit=2&before=${first.nextBefore}`);

      expect(first.entries.map((entry) => entry.newValue)).toEqual([3, 2]);
      expect(second.entries.map((entry) => entry.newValue)).toEqual([1]);
      expect(second.nextBefore).toBeNull();
    });

    it('refuses a page size out of range', async () => {
      const res = await call('GET', '/settings/history?limit=0', admin.cookie);

      expect(res.statusCode).toBe(400);
      expect(errorOf(res).code).toBe('VALIDATION_FAILED');
    });
  });
});
```

Создайте `apps/api/test/admin-access.int-spec.ts`:

```ts
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { eq, sql } from 'drizzle-orm';
import type pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Db } from '../src/db/client.js';
import { DATABASE, DATABASE_POOL } from '../src/db/database.module.js';
import { managers } from '../src/db/schema.js';
import {
  ActorNotAdminError,
  MANAGER_ACCESS_LOCK_SQL,
  underAdminAccessLock,
} from '../src/managers/manager-accounts.service.js';
import { createTestManager } from './support/auth.js';
import { createTestApp } from './support/create-test-app.js';
import { waitForLockWaiter } from './support/lock-waiter.js';

const UNKNOWN_ID = '0199a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b';

/**
 * The helper every administrator's change goes through («Менеджеры», «Настройки», «Поставщики»).
 * The managers it creates stay: their addresses are unique to the run, and other files count
 * nobody's accounts but their own.
 */
describe('underAdminAccessLock', () => {
  let app: NestFastifyApplication;
  let db: Db;
  let pool: pg.Pool;

  beforeAll(async () => {
    app = await createTestApp();
    db = app.get<Db>(DATABASE);
    pool = app.get<pg.Pool>(DATABASE_POOL);
  });

  afterAll(async () => {
    await app.close();
  });

  it('runs the work for an active administrator, holding the lock, and returns its result', async () => {
    const { manager: admin } = await createTestManager(app, { role: 'admin' });

    const held = await underAdminAccessLock(pool, admin.id, async (tx) => {
      const { rows } = await tx.execute<{ held: number }>(
        sql`SELECT count(*)::int AS held FROM pg_locks
          WHERE locktype = 'advisory' AND pid = pg_backend_pid() AND granted`,
      );
      return rows[0]?.held;
    });

    expect(held).toBe(1);
  });

  it.each([
    ['a manager without the admin role', { role: 'manager' as const }],
    ['an administrator who is switched off', { role: 'admin' as const, active: false }],
  ])('refuses %s without running the work', async (_name, options) => {
    const { manager } = await createTestManager(app, options);
    let ran = false;

    await expect(
      underAdminAccessLock(pool, manager.id, () => {
        ran = true;
        return Promise.resolve();
      }),
    ).rejects.toBeInstanceOf(ActorNotAdminError);
    expect(ran).toBe(false);
  });

  it('refuses an id that is no account', async () => {
    await expect(
      underAdminAccessLock(pool, UNKNOWN_ID, () => Promise.resolve('done')),
    ).rejects.toBeInstanceOf(ActorNotAdminError);
  });

  it('rolls the work back when it fails', async () => {
    const { manager: admin } = await createTestManager(app, { role: 'admin' });

    await expect(
      underAdminAccessLock(pool, admin.id, async (tx) => {
        await tx.update(managers).set({ name: 'Renamed' }).where(eq(managers.id, admin.id));
        throw new Error('the work failed');
      }),
    ).rejects.toThrow('the work failed');

    const [row] = await db.select().from(managers).where(eq(managers.id, admin.id));
    expect(row?.name).toBe(admin.name);
  });

  it('reads the actor after the lock: a demotion committed while it waited counts', async () => {
    const { manager: admin } = await createTestManager(app, { role: 'admin' });
    const other = await pool.connect();
    let committed = false;
    try {
      await other.query('BEGIN');
      await other.query(MANAGER_ACCESS_LOCK_SQL);
      await other.query(`UPDATE managers SET role = 'manager' WHERE id = $1`, [admin.id]);

      const pending = underAdminAccessLock(pool, admin.id, () => Promise.resolve('done'));
      await waitForLockWaiter(other);
      await other.query('COMMIT');
      committed = true;

      await expect(pending).rejects.toBeInstanceOf(ActorNotAdminError);
    } finally {
      // Never return a connection to the pool inside a transaction that holds the lock.
      if (!committed) await other.query('ROLLBACK').catch(() => undefined);
      other.release();
    }
  });
});
```

В новом файле 6 тестов: 4 вызова `it` и `it.each` по двум авторам.

- [ ] **Step 2: Убедиться, что тест падает**

Run: `pnpm test`

Expected: FAIL. В `admin-access.int-spec.ts` падают все 6 тестов: `TypeError: underAdminAccessLock is not a function`. Тесты «Настроек» с общим `waitForLockWaiter` проходят. Строки `Test Files  1 failed | 87 passed (88)` и `Tests  6 failed | 1312 passed (1318)`.

- [ ] **Step 3: Написать помощник**

Замените содержимое `apps/api/src/managers/manager-accounts.service.ts` целиком на:

```ts
import type { ManagerRole } from '@amin/contracts';
import { Inject, Injectable } from '@nestjs/common';
import { eq, sql } from 'drizzle-orm';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import type pg from 'pg';
import { generatePassword, hashPassword } from '../auth/password.js';
import { SessionsService } from '../auth/sessions.service.js';
import { type Tx, withTransaction } from '../db/client.js';
import { DATABASE_POOL } from '../db/database.module.js';
import { type Manager, managers } from '../db/schema.js';
import { type ManagerChange, ManagersService } from './managers.service.js';

/** No account with this id. */
export class ManagerNotFoundError extends Error {
  override readonly name = 'ManagerNotFoundError';
  constructor() {
    super('Manager not found');
  }
}

/** An administrator tried to change their own role or to switch themselves off. */
export class OwnAccessChangeError extends Error {
  override readonly name = 'OwnAccessChangeError';
  constructor() {
    super('You cannot change your own role or switch yourself off');
  }
}

/** An administrator tried to reset their own password instead of changing it. */
export class OwnPasswordResetError extends Error {
  override readonly name = 'OwnPasswordResetError';
  constructor() {
    super('Change your own password in your profile');
  }
}

/**
 * The administrator lost the role or was switched off after this request passed the guards
 * (another administrator's change committed in between): the request must not finish.
 */
export class ActorNotAdminError extends Error {
  override readonly name = 'ActorNotAdminError';
  constructor() {
    super('This action needs another role');
  }
}

/**
 * Every action of the section takes this lock first and re-reads the administrator under it. So
 * two administrators who demote each other at the same moment are handled one after the other —
 * the second is refused, being no longer an administrator — and an administrator who has just
 * lost the role cannot finish a request already on its way. One lock for all accounts: such
 * actions are rare, and a single lock cannot deadlock.
 */
export const MANAGER_ACCESS_LOCK_SQL =
  "SELECT pg_advisory_xact_lock(hashtextextended('amin:manager-access', 0))";

/**
 * Runs `work` in a transaction under the access lock, after reading the actor again under it:
 * an actor who is no longer an active administrator (demoted or switched off by a change that
 * committed after the request passed the guards) gets ActorNotAdminError, and `work` does not run.
 * Every change an administrator makes goes through it — accounts, settings, suppliers — so such
 * changes are made one after the other. One lock for all of them: they are rare, and a single lock
 * cannot deadlock.
 */
export async function underAdminAccessLock<T>(
  pool: pg.Pool,
  actorId: string,
  work: (tx: Tx) => Promise<T>,
): Promise<T> {
  return withTransaction(pool, async (tx) => {
    await tx.execute(sql.raw(MANAGER_ACCESS_LOCK_SQL));
    const [actor] = await tx
      .select({ role: managers.role, active: managers.active })
      .from(managers)
      .where(eq(managers.id, actorId));
    if (actor?.role !== 'admin' || !actor.active) throw new ActorNotAdminError();
    return work(tx);
  });
}

export interface NewAccountInput {
  email: string;
  name: string;
  role: ManagerRole;
}

/**
 * What an administrator does in the «Менеджеры» section, with its rules: only an active
 * administrator acts (checked under the access lock, not just when the request arrived), and
 * nobody changes their own role or switches themselves off — together these keep at least one
 * active administrator at all times. A switched-off account or a reset password ends every session
 * of that manager at once. Each outcome and each refusal is logged with the ids of the
 * administrator and the account — never the email or a password.
 */
@Injectable()
export class ManagerAccountsService {
  constructor(
    private readonly managers: ManagersService,
    private readonly sessions: SessionsService,
    @Inject(DATABASE_POOL) private readonly pool: pg.Pool,
    @InjectPinoLogger(ManagerAccountsService.name) private readonly logger: PinoLogger,
  ) {}

  /**
   * Opens an account with a generated password, returned once; the manager replaces it at first
   * sign-in.
   */
  async create(
    actor: Manager,
    input: NewAccountInput,
  ): Promise<{ manager: Manager; temporaryPassword: string }> {
    const temporaryPassword = generatePassword();
    // Hashed before the transaction: a quarter second of CPU must not hold the lock.
    const passwordHash = await hashPassword(temporaryPassword);
    const manager = await this.underAccessLock(actor, 'create', undefined, (tx) =>
      this.managers.insert({ ...input, passwordHash }, tx),
    );
    this.logger.info(
      { actorId: actor.id, managerId: manager.id, role: manager.role },
      'manager created',
    );
    return { manager, temporaryPassword };
  }

  /**
   * Renames, changes the role, switches on or off. Switching off or on ends every session of the
   * account in the same transaction (a sign-in that raced the switch-off must not come back with
   * the account); a new role applies from the manager's next request.
   */
  async update(actor: Manager, managerId: string, change: ManagerChange): Promise<Manager> {
    const changesAccess = change.role !== undefined || change.active !== undefined;
    if (sameAccount(managerId, actor.id) && changesAccess) {
      const sameRole = change.role === undefined || change.role === actor.role;
      const staysActive = change.active === undefined || change.active;
      if (!sameRole || !staysActive) {
        this.refuse(actor, managerId, new OwnAccessChangeError(), 'update');
      }
    }
    const { manager, revokedSessions } = await this.underAccessLock(
      actor,
      'update',
      managerId,
      async (tx) => {
        const current = await this.managers.findById(managerId, tx);
        if (current === undefined) throw new ManagerNotFoundError();
        const updated = (await this.managers.update(managerId, change, tx))!;
        const switched = current.active !== updated.active;
        return {
          manager: updated,
          revokedSessions: switched ? await this.sessions.revokeAll(managerId, tx) : 0,
        };
      },
    );
    this.logger.info(
      { actorId: actor.id, managerId, fields: Object.keys(change).sort(), revokedSessions },
      'manager updated',
    );
    return manager;
  }

  /**
   * Issues a new password, returned once: the manager must replace it at the next sign-in, and
   * every session they have ends now. For a manager who forgot the password, or a suspected
   * leak. An administrator changes their own password like everyone else, knowing the current one.
   */
  async resetPassword(actor: Manager, managerId: string): Promise<{ temporaryPassword: string }> {
    if (sameAccount(managerId, actor.id)) {
      this.refuse(actor, managerId, new OwnPasswordResetError(), 'reset_password');
    }
    const temporaryPassword = generatePassword();
    // Hashed before the transaction: a quarter second of CPU must not hold the lock.
    const passwordHash = await hashPassword(temporaryPassword);
    const revokedSessions = await this.underAccessLock(
      actor,
      'reset_password',
      managerId,
      async (tx) => {
        const manager = await this.managers.setIssuedPasswordHash(managerId, passwordHash, tx);
        if (manager === undefined) throw new ManagerNotFoundError();
        return this.sessions.revokeAll(managerId, tx);
      },
    );
    this.logger.info({ actorId: actor.id, managerId, revokedSessions }, 'manager password reset');
    return { temporaryPassword };
  }

  /**
   * Runs `work` under the access lock (underAdminAccessLock). A refusal is logged (who, which
   * account, why) and rethrown.
   */
  private async underAccessLock<T>(
    actor: Manager,
    action: 'create' | 'update' | 'reset_password',
    managerId: string | undefined,
    work: (tx: Tx) => Promise<T>,
  ): Promise<T> {
    try {
      return await underAdminAccessLock(this.pool, actor.id, work);
    } catch (error) {
      if (isRefusal(error)) this.logRefusal(actor, managerId, error, action);
      throw error;
    }
  }

  private refuse(actor: Manager, managerId: string, error: Error, action: string): never {
    this.logRefusal(actor, managerId, error, action);
    throw error;
  }

  private logRefusal(
    actor: Manager,
    managerId: string | undefined,
    error: Error,
    action: string,
  ): void {
    this.logger.warn(
      { actorId: actor.id, managerId, action, reason: error.name },
      'manager change refused',
    );
  }
}

/** Ids compared as UUIDs: case does not matter. */
function sameAccount(a: string, b: string): boolean {
  return a.toLowerCase() === b.toLowerCase();
}

function isRefusal(error: unknown): error is Error {
  return error instanceof ManagerNotFoundError || error instanceof ActorNotAdminError;
}
```

Замените содержимое `apps/api/src/settings/settings-store.ts` целиком на:

```ts
import { isDeepStrictEqual } from 'node:util';
import { Inject, Injectable } from '@nestjs/common';
import { desc, eq, lt } from 'drizzle-orm';
import type pg from 'pg';
import type { Db } from '../db/client.js';
import { DATABASE_POOL, InjectDb } from '../db/database.module.js';
import { managers, settings, settingsHistory } from '../db/schema.js';
import { underAdminAccessLock } from '../managers/manager-accounts.service.js';

/** A stored value, as the database has it: not yet checked against the setting's schema. */
export interface StoredSetting {
  key: string;
  value: unknown;
}

/** A stored value with when and by whom it was stored: what the «Настройки» section shows. */
export interface StoredSettingDetail extends StoredSetting {
  updatedAt: Date;
  /** The administrator's name; null for a row written outside the admin panel. */
  updatedByName: string | null;
}

/** A change to store: a new value for `key`, or none (`value` undefined) — back to the default. */
export interface SettingChange {
  key: string;
  /** The checked value to store; undefined removes the stored value. */
  value: unknown;
  /** The setting's default: storing it where nothing is stored changes nothing. */
  defaultValue: unknown;
}

/** One change of the history. */
export interface SettingsHistoryEntry {
  id: string;
  key: string;
  /** The stored value before; null: none, the default was in force. */
  oldValue: unknown;
  /** The stored value after; null: removed, the default is in force. */
  newValue: unknown;
  /** The administrator's name; null when the change was not made in the admin panel. */
  managerName: string | null;
  createdAt: Date;
}

export interface SettingsHistoryPage {
  /** Newest first. */
  entries: SettingsHistoryEntry[];
  /** Pass as `before` for the next, older page; null when there is none. */
  nextBefore: string | null;
}

/**
 * The `settings` and `settings_history` tables. Every write is one short transaction under the
 * access lock of the administrators' changes (underAdminAccessLock): the administrator is checked
 * again under it (one demoted or switched off a moment ago changes nothing), and two changes of
 * settings, of the same key or not, are written one after the other — so the old value of each
 * history row is exactly what the change before it stored, and no change is lost. Changes of
 * settings are rare: one lock for them and for the accounts costs nothing and cannot deadlock.
 */
@Injectable()
export class SettingsStore {
  constructor(
    @InjectDb() private readonly db: Db,
    @Inject(DATABASE_POOL) private readonly pool: pg.Pool,
  ) {}

  /** Every stored value. A few dozen rows at most: read whole. */
  async load(): Promise<StoredSetting[]> {
    return this.db.select({ key: settings.key, value: settings.value }).from(settings);
  }

  /** Every stored value with when and by whom it was stored. */
  async loadDetailed(): Promise<StoredSettingDetail[]> {
    return this.db
      .select({
        key: settings.key,
        value: settings.value,
        updatedAt: settings.updatedAt,
        updatedByName: managers.name,
      })
      .from(settings)
      .leftJoin(managers, eq(managers.id, settings.updatedBy));
  }

  /** The stored value of one key with when and by whom it was stored; undefined when none. */
  async findDetailed(key: string): Promise<StoredSettingDetail | undefined> {
    const [row] = await this.db
      .select({
        key: settings.key,
        value: settings.value,
        updatedAt: settings.updatedAt,
        updatedByName: managers.name,
      })
      .from(settings)
      .leftJoin(managers, eq(managers.id, settings.updatedBy))
      .where(eq(settings.key, key))
      .limit(1);
    return row;
  }

  /**
   * Stores the change made by the administrator `actorId` and records it in the history, both or
   * neither. Returns false, writing nothing, when the value in force stays the same: the same
   * value again, the default where nothing is stored, a reset where nothing is stored. Throws
   * ActorNotAdminError when the actor is no longer an active administrator.
   */
  async write(actorId: string, change: SettingChange): Promise<boolean> {
    return underAdminAccessLock(this.pool, actorId, async (tx) => {
      const [current] = await tx
        .select({ value: settings.value })
        .from(settings)
        .where(eq(settings.key, change.key));
      const unchanged =
        change.value === undefined
          ? current === undefined
          : isDeepStrictEqual(
              current === undefined ? change.defaultValue : current.value,
              change.value,
            );
      if (unchanged) return false;
      if (change.value === undefined) {
        await tx.delete(settings).where(eq(settings.key, change.key));
      } else {
        await tx
          .insert(settings)
          .values({ key: change.key, value: change.value, updatedBy: actorId })
          .onConflictDoUpdate({
            target: settings.key,
            set: { value: change.value, updatedBy: actorId },
          });
      }
      await tx.insert(settingsHistory).values({
        key: change.key,
        oldValue: current?.value ?? null,
        newValue: change.value ?? null,
        managerId: actorId,
      });
      return true;
    });
  }

  /** A page of the history, newest first: `limit` changes older than the change `before`. */
  async history(options: { before?: string; limit: number }): Promise<SettingsHistoryPage> {
    const rows = await this.db
      .select({
        id: settingsHistory.id,
        key: settingsHistory.key,
        oldValue: settingsHistory.oldValue,
        newValue: settingsHistory.newValue,
        managerName: managers.name,
        createdAt: settingsHistory.createdAt,
      })
      .from(settingsHistory)
      .leftJoin(managers, eq(managers.id, settingsHistory.managerId))
      .where(options.before === undefined ? undefined : lt(settingsHistory.id, options.before))
      .orderBy(desc(settingsHistory.id))
      // One more than asked: whether an older page exists, without counting the table.
      .limit(options.limit + 1);
    const entries = rows.slice(0, options.limit);
    return {
      entries,
      nextBefore: rows.length > options.limit ? entries.at(-1)!.id : null,
    };
  }
}
```

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `pnpm test`

Expected: PASS. `Test Files  88 passed (88)` и `Tests  1318 passed (1318)`. Тесты разделов «Менеджеры» и «Настройки» (`manager-accounts.int-spec.ts`, `managers-api.int-spec.ts`, `settings-store.int-spec.ts`, `settings-api.int-spec.ts`) проходят без изменений.

- [ ] **Step 5: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Test Files  88 passed (88)` и `Tests  1318 passed (1318)`.

- [ ] **Step 6: Коммит**

```bash
git add apps/api/src apps/api/test
git commit -m "refactor(api): one helper for the access lock of every administrator's change" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Run: `git status --short`

Expected: пустой вывод.

### Task 3: API раздела «Поставщики»

Список поставщиков с состоянием каталога и задачей синхронизации, неиспользуемые переменные, включение, отключение и комиссия под блокировкой, «Обновить каталог» с ответом о том, что в очереди.

**Files:**
- Create: `apps/api/src/suppliers/suppliers-admin.service.ts`, `apps/api/src/suppliers/suppliers.controller.ts`, `apps/api/src/suppliers/suppliers-admin.module.ts`
- Modify: `apps/api/src/queue/queue.module.ts` (весь файл: `PendingJob`, `QueueService.findPending`), `apps/api/src/catalog/catalog-jobs.ts` (весь файл: `PendingSync`, `pendingSync`), `apps/api/src/suppliers/suppliers.module.ts` (весь файл: комментарий о маршрутах), `apps/api/src/web.module.ts` (весь файл: `SuppliersAdminModule`)
- Test: `apps/api/src/suppliers/suppliers-admin.spec.ts`, `apps/api/test/suppliers-api.int-spec.ts`

**Interfaces:**
- Consumes (Tasks 1, 2; части 1–2): `SupplierView`, `SupplierListResponse`, `UpdateSupplierRequest`, схемы ответов, `SuppliersErrorCode`, `CatalogSyncJobState`; `underAdminAccessLock`, `ActorNotAdminError`, `MANAGER_ACCESS_LOCK_SQL`, `waitForLockWaiter` (тесты); `CatalogJobs.requestSync`, `catalogSyncQueue`, `CATALOG_SYNC_QUEUE`; `AppConfig.suppliers`; таблица `suppliers`, `Supplier`, `CATALOG_SYNC_OUTCOMES` схемы.
- Produces: `PendingJob`, `QueueService.findPending(queue, key)`; `PendingSync`, `CatalogJobs.pendingSync(supplierId)`; `SupplierNotFoundError`, `SupplierNotConfiguredError`, `toSupplierView(row, configured, pending)`, `SuppliersAdmin` (`list`, `update`, `requestSync`); `SuppliersController`; `SuppliersAdminModule`.

- [ ] **Step 1: Написать падающие тесты**

Создайте `apps/api/src/suppliers/suppliers-admin.spec.ts`:

```ts
import { CATALOG_SYNC_OUTCOMES as CONTRACT_OUTCOMES, SupplierViewSchema } from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import { CATALOG_SYNC_OUTCOMES, type Supplier } from '../db/schema.js';
import { toSupplierView } from './suppliers-admin.service.js';

const ROW: Supplier = {
  id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d10',
  code: 'kompas',
  name: 'Kompas',
  adapter: 'samo',
  envIndex: 1,
  enabled: true,
  commissionPercent: null,
  createdAt: new Date('2026-10-01T00:00:00Z'),
  updatedAt: new Date('2026-10-01T00:00:00Z'),
  lastSyncAt: null,
  lastSyncAttemptAt: null,
  lastSyncOutcome: null,
  lastSyncError: null,
  lastSyncCounts: null,
};

const SUMMARY = {
  departures: 1,
  countries: 2,
  routes: 2,
  resorts: 4,
  meals: 2,
  hotels: 10,
  skipped: { resorts: 0, meals: 0, hotels: 1 },
  held: { all: false, countries: ['6'], departures: [], routes: 0, resorts: 1, hotels: 3 },
};

describe('toSupplierView', () => {
  it('shows a supplier that has never been synced, nothing in the queue', () => {
    const view = toSupplierView(ROW, false, null);

    expect(view).toEqual({
      id: ROW.id,
      code: 'kompas',
      name: 'Kompas',
      envIndex: 1,
      configured: false,
      enabled: true,
      commissionPercent: null,
      catalog: {
        lastSuccessAt: null,
        lastAttemptAt: null,
        outcome: null,
        error: null,
        summary: null,
        job: null,
      },
    });
    expect(SupplierViewSchema.parse(view)).toEqual(view);
  });

  it('shows the commission as a number, the last sync and a sync waiting for a retry', () => {
    const view = toSupplierView(
      {
        ...ROW,
        commissionPercent: '7.50',
        lastSyncAt: new Date('2026-10-07T22:01:00Z'),
        lastSyncAttemptAt: new Date('2026-10-08T04:00:00Z'),
        lastSyncOutcome: 'unavailable',
        lastSyncError: 'supplier request SearchTour_HOTELS failed: unavailable (HTTP 503)',
        lastSyncCounts: SUMMARY,
      },
      true,
      {
        state: 'waiting_retry',
        requestedAt: new Date('2026-10-08T04:00:00Z'),
        retryAt: new Date('2026-10-08T04:07:30Z'),
      },
    );

    expect(view).toMatchObject({
      configured: true,
      commissionPercent: 7.5,
      catalog: {
        lastSuccessAt: '2026-10-07T22:01:00.000Z',
        lastAttemptAt: '2026-10-08T04:00:00.000Z',
        outcome: 'unavailable',
        error: 'supplier request SearchTour_HOTELS failed: unavailable (HTTP 503)',
        summary: SUMMARY,
        job: {
          state: 'waiting_retry',
          requestedAt: '2026-10-08T04:00:00.000Z',
          retryAt: '2026-10-08T04:07:30.000Z',
        },
      },
    });
    expect(SupplierViewSchema.parse(view)).toEqual(view);
  });

  it('knows the same outcomes of a sync as the contracts', () => {
    expect([...CONTRACT_OUTCOMES]).toEqual([...CATALOG_SYNC_OUTCOMES]);
  });
});
```

Создайте `apps/api/test/suppliers-api.int-spec.ts`:

```ts
import {
  ApiErrorSchema,
  SupplierListResponseSchema,
  SuppliersErrorCode,
  SyncSupplierResponseSchema,
  UpdateSupplierResponseSchema,
} from '@amin/contracts';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { eq, inArray, sql } from 'drizzle-orm';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { Db } from '../src/db/client.js';
import { DATABASE, DATABASE_POOL } from '../src/db/database.module.js';
import { suppliers } from '../src/db/schema.js';
import { MANAGER_ACCESS_LOCK_SQL } from '../src/managers/manager-accounts.service.js';
import { CATALOG_SYNC_QUEUE } from '../src/queue/queues.js';
import { signIn, type SignedInManager } from './support/auth.js';
import { createTestApp } from './support/create-test-app.js';
import { createLogCapture } from './support/log-capture.js';
import { waitForLockWaiter } from './support/lock-waiter.js';

const UNKNOWN_ID = '0199a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b';
/** Never called: no worker runs in this file, so a queued sync stays queued. */
const BASE_URL = 'http://127.0.0.1:9';

type Method = 'GET' | 'PATCH' | 'POST';

/**
 * The web application with Kompas (1) configured, Crystal Bay (2) not, and the variables of a
 * third supplier no row refers to. The rows of both suppliers and the sync jobs are put back after
 * each test: the database is shared by every file of the run.
 */
describe('the «Поставщики» routes', () => {
  const log = createLogCapture();
  let app: NestFastifyApplication;
  let db: Db;
  let admin: SignedInManager;
  let kompasId: string;
  let crystalBayId: string;

  beforeAll(async () => {
    app = await createTestApp({
      logLevel: 'info',
      logDestination: log.destination,
      env: {
        SUPPLIER_1_BASE_URL: BASE_URL,
        SUPPLIER_1_API_TOKEN: 'fake-samo-token-suppliers-api-1',
        SUPPLIER_3_BASE_URL: BASE_URL,
        SUPPLIER_3_API_TOKEN: 'fake-samo-token-suppliers-api-3',
      },
    });
    db = app.get<Db>(DATABASE);
    admin = await signIn(app, { role: 'admin' });
    const rows = await db.select().from(suppliers);
    kompasId = rows.find((row) => row.code === 'kompas')!.id;
    crystalBayId = rows.find((row) => row.code === 'crystalbay')!.id;
  });

  afterEach(async () => {
    await db.execute(sql`DELETE FROM pgboss.job WHERE name = ${CATALOG_SYNC_QUEUE}`);
    await db
      .update(suppliers)
      .set({
        enabled: true,
        commissionPercent: null,
        lastSyncAt: null,
        lastSyncAttemptAt: null,
        lastSyncOutcome: null,
        lastSyncError: null,
        lastSyncCounts: null,
      })
      .where(inArray(suppliers.id, [kompasId, crystalBayId]));
  });

  afterAll(async () => {
    await app.close();
  });

  const call = (method: Method, url: string, cookie: string | undefined, payload?: object) =>
    app.inject({
      method,
      url: `/api${url}`,
      headers: cookie === undefined ? {} : { cookie },
      ...(payload === undefined ? {} : { payload }),
    });
  const errorOf = (res: { json: () => unknown }) => ApiErrorSchema.parse(res.json());
  const list = async () =>
    SupplierListResponseSchema.parse((await call('GET', '/suppliers', admin.cookie)).json());
  const sync = (id: string) => call('POST', `/suppliers/${id}/sync`, admin.cookie);

  describe('access', () => {
    const routes = (): [Method, string, object?][] => [
      ['GET', '/suppliers'],
      ['PATCH', `/suppliers/${kompasId}`, { enabled: false }],
      ['POST', `/suppliers/${kompasId}/sync`],
    ];

    it('needs a session for each route', async () => {
      for (const [method, url, payload] of routes()) {
        const res = await call(method, url, undefined, payload);

        expect(res.statusCode, `${method} ${url}`).toBe(401);
      }
    });

    it('is refused to a manager without the admin role', async () => {
      const manager = await signIn(app, { role: 'manager' });
      for (const [method, url, payload] of routes()) {
        const res = await call(method, url, manager.cookie, payload);

        expect(res.statusCode, `${method} ${url}`).toBe(403);
        expect(errorOf(res).code).toBe('FORBIDDEN');
      }
      expect((await list()).suppliers[0]?.enabled).toBe(true);
    });

    it('refuses a change sent from another site', async () => {
      const res = await app.inject({
        method: 'PATCH',
        url: `/api/suppliers/${kompasId}`,
        headers: { cookie: admin.cookie, origin: 'https://evil.example' },
        payload: { enabled: false },
      });

      expect(res.statusCode).toBe(403);
      expect(errorOf(res).code).toBe('CROSS_SITE_REQUEST');
    });
  });

  describe('GET /api/suppliers', () => {
    it('lists both suppliers, configured or not, never synced, and the variables nobody uses', async () => {
      const res = await call('GET', '/suppliers', admin.cookie);

      expect(res.statusCode).toBe(200);
      expect(res.headers['cache-control']).toBe('no-store');
      const body = SupplierListResponseSchema.parse(res.json());
      const never = {
        lastSuccessAt: null,
        lastAttemptAt: null,
        outcome: null,
        error: null,
        summary: null,
        job: null,
      };
      expect(body).toEqual({
        suppliers: [
          {
            id: kompasId,
            code: 'kompas',
            name: 'Kompas',
            envIndex: 1,
            configured: true,
            enabled: true,
            commissionPercent: null,
            catalog: never,
          },
          {
            id: crystalBayId,
            code: 'crystalbay',
            name: 'Crystal Bay',
            envIndex: 2,
            configured: false,
            enabled: true,
            commissionPercent: null,
            catalog: never,
          },
        ],
        unusedEnvIndexes: [3],
      });
      expect(res.body).not.toContain('fake-samo-token');
      expect(res.body).not.toContain(BASE_URL);
    });

    it('shows the last sync as recorded on the supplier', async () => {
      const summary = {
        departures: 1,
        countries: 2,
        routes: 2,
        resorts: 4,
        meals: 2,
        hotels: 10,
        skipped: { resorts: 0, meals: 1, hotels: 2 },
        held: { all: false, countries: ['6'], departures: [], routes: 0, resorts: 1, hotels: 3 },
      };
      await db
        .update(suppliers)
        .set({
          lastSyncAt: new Date('2026-10-07T22:01:00Z'),
          lastSyncAttemptAt: new Date('2026-10-08T04:00:00Z'),
          lastSyncOutcome: 'auth',
          lastSyncError: 'supplier request SearchTour_TOWNFROMS failed: auth (HTTP 403)',
          lastSyncCounts: summary,
        })
        .where(eq(suppliers.id, kompasId));

      const kompas = (await list()).suppliers[0];

      expect(kompas?.catalog).toEqual({
        lastSuccessAt: '2026-10-07T22:01:00.000Z',
        lastAttemptAt: '2026-10-08T04:00:00.000Z',
        outcome: 'auth',
        error: 'supplier request SearchTour_TOWNFROMS failed: auth (HTTP 403)',
        summary,
        job: null,
      });
    });
  });

  describe('PATCH /api/suppliers/:id', () => {
    it('switches a supplier off and sets its commission, and logs who did it', async () => {
      const res = await call('PATCH', `/suppliers/${kompasId}`, admin.cookie, {
        enabled: false,
        commissionPercent: 7.5,
      });

      expect(res.statusCode).toBe(200);
      const { supplier } = UpdateSupplierResponseSchema.parse(res.json());
      expect(supplier).toMatchObject({ id: kompasId, enabled: false, commissionPercent: 7.5 });
      expect((await list()).suppliers[0]).toMatchObject({ enabled: false, commissionPercent: 7.5 });
      expect(log.entries().findLast((e) => e.msg === 'supplier updated')).toMatchObject({
        actorId: admin.manager.id,
        supplierId: kompasId,
        supplier: 'kompas',
        enabled: false,
        commissionPercent: 7.5,
      });
    });

    it('clears the commission with null and leaves what the body does not name', async () => {
      await call('PATCH', `/suppliers/${kompasId}`, admin.cookie, {
        enabled: false,
        commissionPercent: 12.34,
      });

      const res = await call('PATCH', `/suppliers/${kompasId}`, admin.cookie, {
        commissionPercent: null,
      });

      expect(UpdateSupplierResponseSchema.parse(res.json()).supplier).toMatchObject({
        enabled: false,
        commissionPercent: null,
      });
    });

    it.each([
      ['an empty body', {}, [[]]],
      ['a commission over 100', { commissionPercent: 100.5 }, [['commissionPercent']]],
      ['three decimals', { commissionPercent: 7.125 }, [['commissionPercent']]],
      ['enabled as text', { enabled: 'no' }, [['enabled']]],
    ])('refuses %s with the issues of the request', async (_name, body, paths) => {
      const res = await call('PATCH', `/suppliers/${kompasId}`, admin.cookie, body);

      expect(res.statusCode).toBe(400);
      const error = errorOf(res);
      expect(error.code).toBe('VALIDATION_FAILED');
      expect(error.issues?.map((issue) => issue.path)).toEqual(paths);
      expect((await list()).suppliers[0]).toMatchObject({ enabled: true, commissionPercent: null });
    });

    it('answers 404 for an unknown supplier and 400 for an id that is not one', async () => {
      const unknown = await call('PATCH', `/suppliers/${UNKNOWN_ID}`, admin.cookie, {
        enabled: false,
      });
      const malformed = await call('PATCH', '/suppliers/kompas', admin.cookie, { enabled: false });

      expect(unknown.statusCode).toBe(404);
      expect(errorOf(unknown).code).toBe(SuppliersErrorCode.notFound);
      expect(malformed.statusCode).toBe(400);
      expect(log.entries().findLast((e) => e.msg === 'supplier change refused')).toMatchObject({
        actorId: admin.manager.id,
        supplierId: UNKNOWN_ID,
        reason: 'SupplierNotFoundError',
      });
    });

    it('refuses an administrator demoted while the request is on its way', async () => {
      const demoted = await signIn(app, { role: 'admin' });
      // Another administrator holds the access lock and is taking the role away: the request has
      // passed the role check and waits for the lock, then must see the demotion.
      const other = await app.get<pg.Pool>(DATABASE_POOL).connect();
      let committed = false;
      try {
        await other.query('BEGIN');
        await other.query(MANAGER_ACCESS_LOCK_SQL);
        await other.query(`UPDATE managers SET role = 'manager' WHERE id = $1`, [
          demoted.manager.id,
        ]);

        const pending = call('PATCH', `/suppliers/${kompasId}`, demoted.cookie, {
          enabled: false,
        });
        await waitForLockWaiter(other);
        await other.query('COMMIT');
        committed = true;
        const res = await pending;

        expect(res.statusCode).toBe(403);
        expect(errorOf(res).code).toBe('FORBIDDEN');
      } finally {
        // Never return a connection to the pool inside a transaction that holds the lock.
        if (!committed) await other.query('ROLLBACK').catch(() => undefined);
        other.release();
      }
      expect((await list()).suppliers[0]?.enabled).toBe(true);
      expect(log.entries().findLast((e) => e.msg === 'supplier change refused')).toMatchObject({
        actorId: demoted.manager.id,
        supplierId: kompasId,
        reason: 'ActorNotAdminError',
      });
    });
  });

  describe('POST /api/suppliers/:id/sync', () => {
    it('puts a sync in the queue and shows it queued', async () => {
      const res = await sync(kompasId);

      expect(res.statusCode).toBe(200);
      const body = SyncSupplierResponseSchema.parse(res.json());
      expect(body.queued).toBe(true);
      expect(body.supplier.catalog.job).toEqual({
        state: 'queued',
        requestedAt: expect.any(String) as string,
        retryAt: null,
      });
      expect(log.entries().findLast((e) => e.msg === 'catalog sync requested')).toMatchObject({
        actorId: admin.manager.id,
        supplier: 'kompas',
        queued: true,
        state: 'queued',
      });
    });

    it('queues a sync of a switched-off supplier too: it keeps its catalog', async () => {
      await db.update(suppliers).set({ enabled: false }).where(eq(suppliers.id, kompasId));

      const res = await sync(kompasId);

      expect(SyncSupplierResponseSchema.parse(res.json()).queued).toBe(true);
    });

    it('does not queue a second sync while one is queued, and says so', async () => {
      await sync(kompasId);

      const res = await sync(kompasId);

      const body = SyncSupplierResponseSchema.parse(res.json());
      expect(body.queued).toBe(false);
      expect(body.supplier.catalog.job?.state).toBe('queued');
      expect(
        (
          await db.execute(
            sql`SELECT count(*)::int AS jobs FROM pgboss.job WHERE name = ${CATALOG_SYNC_QUEUE}`,
          )
        ).rows[0],
      ).toEqual({ jobs: 1 });
    });

    it('says that the sync is running', async () => {
      await sync(kompasId);
      await db.execute(
        sql`UPDATE pgboss.job SET state = 'active', started_on = now()
          WHERE name = ${CATALOG_SYNC_QUEUE} AND singleton_key = ${kompasId}`,
      );

      const body = SyncSupplierResponseSchema.parse((await sync(kompasId)).json());

      expect(body.queued).toBe(false);
      expect(body.supplier.catalog.job).toMatchObject({ state: 'running', retryAt: null });
      expect((await list()).suppliers[0]?.catalog.job?.state).toBe('running');
    });

    it('says until when the sync waits for its next attempt', async () => {
      await sync(kompasId);
      const retryAt = new Date(Date.now() + 7 * 60_000);
      retryAt.setMilliseconds(0);
      await db.execute(
        sql`UPDATE pgboss.job SET state = 'retry', start_after = ${retryAt.toISOString()}
          WHERE name = ${CATALOG_SYNC_QUEUE} AND singleton_key = ${kompasId}`,
      );

      const body = SyncSupplierResponseSchema.parse((await sync(kompasId)).json());

      expect(body.queued).toBe(false);
      expect(body.supplier.catalog.job).toMatchObject({
        state: 'waiting_retry',
        retryAt: retryAt.toISOString(),
      });
    });

    it('queues a new sync once the last one has finished', async () => {
      await sync(kompasId);
      await db.execute(
        sql`UPDATE pgboss.job SET state = 'completed', completed_on = now()
          WHERE name = ${CATALOG_SYNC_QUEUE} AND singleton_key = ${kompasId}`,
      );

      const body = SyncSupplierResponseSchema.parse((await sync(kompasId)).json());

      expect(body.queued).toBe(true);
      expect(body.supplier.catalog.job?.state).toBe('queued');
    });

    it('refuses a supplier whose variables are not set, queueing nothing', async () => {
      const res = await sync(crystalBayId);

      expect(res.statusCode).toBe(409);
      expect(errorOf(res).code).toBe(SuppliersErrorCode.notConfigured);
      expect((await list()).suppliers[1]?.catalog.job).toBeNull();
    });

    it('answers 404 for an unknown supplier', async () => {
      const res = await sync(UNKNOWN_ID);

      expect(res.statusCode).toBe(404);
      expect(errorOf(res).code).toBe(SuppliersErrorCode.notFound);
    });
  });
});
```

В файлах 3 и 21 тест (в интеграционном — `it.each` по четырём неверным телам).

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `pnpm test`

Expected: FAIL. `suppliers-admin.spec.ts` не загружается (`Error: Cannot find module './suppliers-admin.service.js' imported from …/apps/api/src/suppliers/suppliers-admin.spec.ts`); в `suppliers-api.int-spec.ts` падают все 21 тест — маршрутов нет, ответ 404 (`expected 404 to be 401`, `expected 404 to be 200`, `expected 'NOT_FOUND' to be 'SUPPLIER_NOT_FOUND'`, `ZodError` при разборе ответа). Строки `Test Files  2 failed | 88 passed (90)` и `Tests  21 failed | 1318 passed (1339)`.

- [ ] **Step 3: Написать API**

Замените содержимое `apps/api/src/queue/queue.module.ts` целиком на:

```ts
import {
  type DynamicModule,
  Global,
  Inject,
  Injectable,
  Module,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import type pg from 'pg';
import { fromDrizzle, type JobOptions, type PgBoss } from 'pg-boss';
import type { AppConfig } from '../config/config.js';
import { APP_CONFIG } from '../config/config.module.js';
import type { Tx } from '../db/client.js';
import { DATABASE_POOL } from '../db/database.module.js';
import { createBoss, type QueueRole } from './pg-boss.js';
import type { QueueDefinition } from './queues.js';

/** The pg-boss instance of this process. Application code goes through `QueueService`. */
export const QUEUE = Symbol('QUEUE');
export const QUEUE_ROLE = Symbol('QUEUE_ROLE');
/**
 * How long shutdown waits for the jobs this process is running. Below the container's stop
 * grace period (20 s, part 7): a job that outlives this is released and retried elsewhere.
 */
export const QUEUE_STOP_TIMEOUT_MS = 15_000;
/** Log context of the queue's own lines; the module class is declared further down. */
const QUEUE_LOG_CONTEXT = 'QueueModule';

/** A job not finished yet: waiting for a worker, running, or waiting for its next attempt. */
export interface PendingJob {
  id: string;
  state: 'created' | 'active' | 'retry';
  /** When it was put in the queue. */
  createdOn: Date;
  /** With `retry`: when the next attempt may start. */
  startAfter: Date;
}

const PENDING_STATES: readonly string[] = ['created', 'active', 'retry'];
const isPending = (state: string): state is PendingJob['state'] => PENDING_STATES.includes(state);

export interface EnqueueOptions extends JobOptions {
  /**
   * The transaction the job belongs to: it is committed or rolled back together with whatever
   * else that transaction writes. Without it the job is sent on its own.
   */
  tx?: Tx;
}

/**
 * Puts jobs in queues. Executing them is the worker role's business (`JobRunner`).
 *
 * The first job a process sends to a queue makes pg-boss read that queue's settings on a second
 * pool connection; with `tx` the transaction holds one connection meanwhile. Harmless with the
 * pool limits of this project, but a pool saturated by such transactions would wait for itself.
 */
@Injectable()
export class QueueService {
  constructor(@Inject(QUEUE) private readonly boss: PgBoss) {}

  /**
   * Returns the job id, or null when the queue's policy suppressed the job (a singleton that
   * already exists). Throws when the queue does not exist: queues are created by the migrate
   * step, never on the fly.
   */
  async enqueue<TData extends object>(
    queue: QueueDefinition<TData>,
    data: TData,
    options: EnqueueOptions = {},
  ): Promise<string | null> {
    const { tx, ...jobOptions } = options;
    return this.boss.send(queue.name, data, {
      ...jobOptions,
      ...(tx === undefined ? {} : { db: fromDrizzle(tx, sql) }),
    });
  }

  /**
   * The unfinished job of `queue` with this `singletonKey`, the oldest when there are several;
   * undefined when there is none. Reads every job of the key that pg-boss still keeps (finished
   * ones until their retention ends): a handful for a key such as a supplier's id.
   */
  async findPending(queue: QueueDefinition, key: string): Promise<PendingJob | undefined> {
    const jobs = await this.boss.findJobs(queue.name, { key });
    const oldestFirst = jobs.sort(
      (one, other) => one.createdOn.getTime() - other.createdOn.getTime(),
    );
    for (const job of oldestFirst) {
      if (!isPending(job.state)) continue;
      return { id: job.id, state: job.state, createdOn: job.createdOn, startAfter: job.startAfter };
    }
    return undefined;
  }
}

/**
 * The worker starts the boss with the application (maintenance, schedules, and later the jobs)
 * and stops it before the pool closes. The order is not set by the dependency on `DATABASE_POOL`:
 * NestJS gives every global module the same distance, so `DatabaseModule` and `QueueModule`
 * bootstrap in the order they are listed in the root module's `imports` and shut down in reverse.
 * `QueueModule` is listed after `DatabaseModule`, so this hook runs before `DatabaseLifecycle`'s.
 *
 * The web role never starts it: `send` needs only the database, and a started boss would make
 * the web process fail to boot while the database is down — which part 2 promised it never does
 * (the pool connects lazily, readiness answers 503).
 */
@Injectable()
export class QueueLifecycle implements OnApplicationBootstrap, OnApplicationShutdown {
  constructor(
    @Inject(QUEUE) private readonly boss: PgBoss,
    @Inject(QUEUE_ROLE) private readonly role: QueueRole,
    @InjectPinoLogger(QUEUE_LOG_CONTEXT) private readonly logger: PinoLogger,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    if (this.role !== 'worker') {
      this.logger.info({ role: this.role }, 'queue ready');
      return;
    }
    // pg-boss reports failures of its own background work (maintenance, schedules) as events;
    // without a listener an 'error' event ends the process.
    this.boss.on('error', (error) => {
      this.logger.error({ err: error }, 'queue error');
    });
    this.boss.on('warning', (warning) => {
      this.logger.warn({ warning: warning.message }, 'queue warning');
    });
    await this.boss.start();
    this.logger.info({ role: this.role }, 'queue started');
  }

  async onApplicationShutdown(): Promise<void> {
    if (this.role !== 'worker') return;
    const started = performance.now();
    // graceful: lets the jobs in flight finish, up to the timeout. close: false — the pool is
    // the application's, DatabaseLifecycle closes it.
    await this.boss.stop({ graceful: true, timeout: QUEUE_STOP_TIMEOUT_MS, close: false });
    this.logger.info({ ms: Math.round(performance.now() - started) }, 'queue stopped');
  }
}

/** One pg-boss instance per process on the application pool, shared by every module. */
@Global()
@Module({})
export class QueueModule {
  static forRoot(role: QueueRole): DynamicModule {
    return {
      module: QueueModule,
      providers: [
        { provide: QUEUE_ROLE, useValue: role },
        {
          provide: QUEUE,
          inject: [DATABASE_POOL, APP_CONFIG],
          useFactory: (pool: pg.Pool, config: AppConfig): PgBoss =>
            createBoss({ pool, role, releaseCheck: config.AMIN_RELEASE_CHECK }),
        },
        QueueService,
        QueueLifecycle,
      ],
      exports: [QUEUE, QueueService],
    };
  }
}
```

Замените содержимое `apps/api/src/catalog/catalog-jobs.ts` целиком на:

```ts
import type { CatalogSyncJobState } from '@amin/contracts';
import { Injectable } from '@nestjs/common';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import type { Job } from 'pg-boss';
import { type PendingJob, QueueService } from '../queue/queue.module.js';
import { type CatalogSyncJob, catalogSyncQueue } from '../queue/queues.js';
import { TerminalJobError } from '../queue/terminal-job-error.js';
import { SettingsService } from '../settings/settings.service.js';
import { SuppliersService } from '../suppliers/suppliers.service.js';
import { CatalogSync, isRetryableSyncFailure } from './catalog-sync.js';

/** A sync of a supplier that is in the queue (the «Поставщики» section shows it). */
export interface PendingSync {
  /** `queued` — waiting for the worker, `running`, `waiting_retry` — an attempt failed. */
  state: CatalogSyncJobState;
  /** When the sync was asked for. */
  requestedAt: Date;
  /** With `waiting_retry`: when the next attempt starts; null otherwise. */
  retryAt: Date | null;
}

const SYNC_STATE_OF_JOB = {
  created: 'queued',
  active: 'running',
  retry: 'waiting_retry',
} as const satisfies Record<PendingJob['state'], CatalogSyncJobState>;

/** What the daily job did with each supplier, by code. */
export interface CatalogSyncAllResult {
  /** A sync job was put in the queue. */
  queued: string[];
  /** A sync of the supplier was already queued, waiting for a retry or running. */
  alreadyQueued: string[];
  /** Switched off by an administrator, or its address and token are not in the environment. */
  skipped: string[];
}

/**
 * The catalog sync as queue work: asking for a sync (the daily job here, the button of the
 * «Поставщики» section), telling whether one is in the queue, and running one (the
 * `catalog.sync` handler of the worker).
 */
@Injectable()
export class CatalogJobs {
  constructor(
    private readonly queue: QueueService,
    private readonly suppliers: SuppliersService,
    private readonly sync: CatalogSync,
    private readonly settings: SettingsService,
    @InjectPinoLogger(CatalogJobs.name) private readonly logger: PinoLogger,
  ) {}

  /**
   * Puts a sync of the supplier in the queue. Returns the job's id, or null when a sync of this
   * supplier is already queued, waiting for a retry or running: that one will do.
   */
  requestSync(supplierId: string): Promise<string | null> {
    return this.queue.enqueue(catalogSyncQueue, { supplierId }, { singletonKey: supplierId });
  }

  /** The sync of the supplier that is queued, running or waiting for a retry; null when none is. */
  async pendingSync(supplierId: string): Promise<PendingSync | null> {
    const job = await this.queue.findPending(catalogSyncQueue, supplierId);
    if (job === undefined) return null;
    return {
      state: SYNC_STATE_OF_JOB[job.state],
      requestedAt: job.createdOn,
      retryAt: job.state === 'retry' ? job.startAfter : null,
    };
  }

  /** The daily job: a sync for every supplier that is switched on and configured. */
  async requestAll(): Promise<CatalogSyncAllResult> {
    const result: CatalogSyncAllResult = { queued: [], alreadyQueued: [], skipped: [] };
    for (const supplier of await this.suppliers.list()) {
      if (!supplier.enabled || !supplier.configured) {
        result.skipped.push(supplier.code);
        continue;
      }
      const id = await this.requestSync(supplier.id);
      (id === null ? result.alreadyQueued : result.queued).push(supplier.code);
    }
    this.logger.info(result, 'catalog syncs requested');
    return result;
  }

  /**
   * The `catalog.sync` handler. A supplier switched off by an administrator is synced too when
   * someone asks for it (it keeps its catalog; only searches leave it out); one that is gone or
   * not configured is skipped. A failure the next attempt may not meet (supplier down, timeout,
   * our database restarting) fails the attempt, and pg-boss retries it; a lasting one (refused
   * token, a request or an answer we get wrong, a constraint, data or schema error of our
   * database, a TypeError of our code) goes to the dead-letter queue at once (TerminalJobError):
   * retrying would only spend the supplier's requests, and an administrator has to act. Either
   * way the failure is recorded on the supplier first. The sync keeps as many requests under way
   * as the supplier's transport allows (`search.supplierConcurrency`, read when the sync starts).
   */
  async runSync(job: Job<CatalogSyncJob>): Promise<void> {
    const supplier = await this.suppliers.findById(job.data.supplierId);
    if (!supplier) {
      this.logger.warn(
        { supplierId: job.data.supplierId },
        'catalog sync skipped: no such supplier',
      );
      return;
    }
    const adapter = this.suppliers.adapterFor(supplier);
    if (!adapter) {
      this.logger.warn(
        { supplier: supplier.code },
        'catalog sync skipped: supplier not configured',
      );
      return;
    }
    if (!adapter.capabilities.has('reference') || !adapter.capabilities.has('hotels')) {
      this.logger.warn(
        { supplier: supplier.code },
        'catalog sync skipped: the adapter has no reference or hotels',
      );
      return;
    }
    const requestsAtATime = await this.settings.get('search.supplierConcurrency');
    try {
      await this.sync.sync(supplier, adapter, job.signal, requestsAtATime);
    } catch (error) {
      if (job.signal.aborted || isRetryableSyncFailure(error) || !(error instanceof Error)) {
        throw error;
      }
      throw new TerminalJobError(error);
    }
  }
}
```

Создайте `apps/api/src/suppliers/suppliers-admin.service.ts`:

```ts
import type { SupplierListResponse, SupplierView, UpdateSupplierRequest } from '@amin/contracts';
import { Inject, Injectable } from '@nestjs/common';
import { asc, eq } from 'drizzle-orm';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import type pg from 'pg';
import { CatalogJobs, type PendingSync } from '../catalog/catalog-jobs.js';
import type { AppConfig } from '../config/config.js';
import { InjectConfig } from '../config/config.module.js';
import type { Db } from '../db/client.js';
import { DATABASE_POOL, InjectDb } from '../db/database.module.js';
import { type Manager, type Supplier, suppliers } from '../db/schema.js';
import { ActorNotAdminError, underAdminAccessLock } from '../managers/manager-accounts.service.js';

/** No supplier with this id. */
export class SupplierNotFoundError extends Error {
  override readonly name = 'SupplierNotFoundError';
  constructor() {
    super('Supplier not found');
  }
}

/** The supplier's address and token are not in the environment: a sync could not ask anything. */
export class SupplierNotConfiguredError extends Error {
  override readonly name = 'SupplierNotConfiguredError';
  constructor() {
    super('The supplier is not configured');
  }
}

/** The supplier as the section shows it: the row, whether it is configured, its sync in the queue. */
export function toSupplierView(
  row: Supplier,
  configured: boolean,
  pending: PendingSync | null,
): SupplierView {
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    envIndex: row.envIndex,
    configured,
    enabled: row.enabled,
    // `numeric` comes back as text; two decimals at most, so a number holds it exactly.
    commissionPercent: row.commissionPercent === null ? null : Number(row.commissionPercent),
    catalog: {
      lastSuccessAt: row.lastSyncAt?.toISOString() ?? null,
      lastAttemptAt: row.lastSyncAttemptAt?.toISOString() ?? null,
      outcome: row.lastSyncOutcome,
      error: row.lastSyncError,
      summary: row.lastSyncCounts,
      job:
        pending === null
          ? null
          : {
              state: pending.state,
              requestedAt: pending.requestedAt.toISOString(),
              retryAt: pending.retryAt?.toISOString() ?? null,
            },
    },
  };
}

/**
 * What an administrator does in the «Поставщики» section. It reads the table directly, not through
 * SuppliersService: the section shows every column, the sync state included. A change (switching
 * on or off, the commission) runs under the administrators' access lock, like the changes of the
 * «Менеджеры» and «Настройки» sections, and is logged with the administrator's id and the new
 * values; so is a request for a sync. Neither the address nor the token of a supplier is read here:
 * whether one is configured comes from the numbers of the configured suppliers alone.
 */
@Injectable()
export class SuppliersAdmin {
  constructor(
    @InjectDb() private readonly db: Db,
    @Inject(DATABASE_POOL) private readonly pool: pg.Pool,
    @InjectConfig() private readonly config: AppConfig,
    private readonly jobs: CatalogJobs,
    @InjectPinoLogger(SuppliersAdmin.name) private readonly logger: PinoLogger,
  ) {}

  /**
   * Every supplier in the order of its environment number, and the numbers whose variables are set
   * while no supplier refers to them (stage 2 plan, section 9: such variables were silently unused).
   */
  async list(): Promise<SupplierListResponse> {
    const rows = await this.db.select().from(suppliers).orderBy(asc(suppliers.envIndex));
    const known = new Set(rows.map((row) => row.envIndex));
    return {
      suppliers: await Promise.all(rows.map((row) => this.#view(row))),
      unusedEnvIndexes: [...this.config.suppliers.keys()]
        .filter((index) => !known.has(index))
        .sort((one, other) => one - other),
    };
  }

  /** Switches the supplier on or off and sets or clears its commission. */
  async update(
    actor: Manager,
    supplierId: string,
    change: UpdateSupplierRequest,
  ): Promise<SupplierView> {
    const fields = {
      ...(change.enabled === undefined ? {} : { enabled: change.enabled }),
      ...(change.commissionPercent === undefined
        ? {}
        : {
            commissionPercent:
              change.commissionPercent === null ? null : String(change.commissionPercent),
          }),
    };
    let row: Supplier;
    try {
      row = await underAdminAccessLock(this.pool, actor.id, async (tx) => {
        const [updated] = await tx
          .update(suppliers)
          .set(fields)
          .where(eq(suppliers.id, supplierId))
          .returning();
        if (updated === undefined) throw new SupplierNotFoundError();
        return updated;
      });
    } catch (error) {
      if (error instanceof ActorNotAdminError || error instanceof SupplierNotFoundError) {
        this.logger.warn(
          { actorId: actor.id, supplierId, reason: error.name },
          'supplier change refused',
        );
      }
      throw error;
    }
    this.logger.info(
      { actorId: actor.id, supplierId, supplier: row.code, ...change },
      'supplier updated',
    );
    return this.#view(row);
  }

  /**
   * Puts a sync of the supplier's catalog in the queue (a switched-off supplier too: it keeps its
   * catalog, only searches leave it out). `queued` is false when a sync was already queued,
   * running or waiting for a retry: the view's `catalog.job` says which. A sync that ended between
   * the refusal and the look at the queue leaves the place free: the request is made once more.
   */
  async requestSync(
    actor: Manager,
    supplierId: string,
  ): Promise<{ queued: boolean; supplier: SupplierView }> {
    const [row] = await this.db
      .select()
      .from(suppliers)
      .where(eq(suppliers.id, supplierId))
      .limit(1);
    if (row === undefined) throw new SupplierNotFoundError();
    if (!this.config.suppliers.has(row.envIndex)) throw new SupplierNotConfiguredError();
    let jobId = await this.jobs.requestSync(row.id);
    if (jobId === null && (await this.jobs.pendingSync(row.id)) === null) {
      jobId = await this.jobs.requestSync(row.id);
    }
    const supplier = await this.#view(row);
    const queued = jobId !== null;
    this.logger.info(
      {
        actorId: actor.id,
        supplierId,
        supplier: row.code,
        queued,
        jobId,
        state: supplier.catalog.job?.state,
      },
      'catalog sync requested',
    );
    return { queued, supplier };
  }

  async #view(row: Supplier): Promise<SupplierView> {
    return toSupplierView(
      row,
      this.config.suppliers.has(row.envIndex),
      await this.jobs.pendingSync(row.id),
    );
  }
}
```

Создайте `apps/api/src/suppliers/suppliers.controller.ts`:

```ts
import {
  type SupplierListResponse,
  SuppliersErrorCode,
  type SyncSupplierResponse,
  type UpdateSupplierRequest,
  UpdateSupplierRequestSchema,
  type UpdateSupplierResponse,
} from '@amin/contracts';
import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  HttpCode,
  HttpException,
  HttpStatus,
  Param,
  Patch,
  Post,
} from '@nestjs/common';
import * as z from 'zod';
import type { AuthContext } from '../auth/auth-context.js';
import { CurrentAuth, Roles } from '../auth/auth.decorators.js';
import { ZodValidationPipe } from '../http/zod-validation.pipe.js';
import { ActorNotAdminError } from '../managers/manager-accounts.service.js';
import {
  SupplierNotConfiguredError,
  SupplierNotFoundError,
  SuppliersAdmin,
} from './suppliers-admin.service.js';

/** An id that is not a UUID is a malformed request (400), not a missing supplier. */
const SupplierIdSchema = z.uuid().transform((id) => id.toLowerCase());

/** The service's refusals as API errors with a code the admin panel translates. */
function toHttpError(error: unknown): unknown {
  if (error instanceof SupplierNotFoundError) {
    return new HttpException(error.message, HttpStatus.NOT_FOUND, {
      errorCode: SuppliersErrorCode.notFound,
    });
  }
  if (error instanceof SupplierNotConfiguredError) {
    return new HttpException(error.message, HttpStatus.CONFLICT, {
      errorCode: SuppliersErrorCode.notConfigured,
    });
  }
  // The same answer the role guard gives: the admin panel then asks who is signed in.
  if (error instanceof ActorNotAdminError) return new ForbiddenException(error.message);
  return error;
}

/** The «Поставщики» section: administrators only (spec, section 9). */
@Controller('suppliers')
@Roles('admin')
export class SuppliersController {
  constructor(private readonly suppliers: SuppliersAdmin) {}

  @Get()
  list(): Promise<SupplierListResponse> {
    return this.suppliers.list();
  }

  /** Switches the supplier on or off, sets or clears its commission. */
  @Patch(':id')
  async update(
    @Param('id', new ZodValidationPipe(SupplierIdSchema)) id: string,
    @Body(new ZodValidationPipe(UpdateSupplierRequestSchema)) body: UpdateSupplierRequest,
    @CurrentAuth() auth: AuthContext,
  ): Promise<UpdateSupplierResponse> {
    try {
      return { supplier: await this.suppliers.update(auth.manager, id, body) };
    } catch (error) {
      throw toHttpError(error);
    }
  }

  /** Asks for a sync of the supplier's catalog («Обновить каталог»). */
  @Post(':id/sync')
  @HttpCode(HttpStatus.OK)
  async sync(
    @Param('id', new ZodValidationPipe(SupplierIdSchema)) id: string,
    @CurrentAuth() auth: AuthContext,
  ): Promise<SyncSupplierResponse> {
    try {
      return await this.suppliers.requestSync(auth.manager, id);
    } catch (error) {
      throw toHttpError(error);
    }
  }
}
```

Создайте `apps/api/src/suppliers/suppliers-admin.module.ts`:

```ts
import { Module } from '@nestjs/common';
import { CatalogModule } from '../catalog/catalog.module.js';
import { SuppliersAdmin } from './suppliers-admin.service.js';
import { SuppliersController } from './suppliers.controller.js';

/** The «Поставщики» section, for administrators: web only. */
@Module({
  imports: [CatalogModule],
  controllers: [SuppliersController],
  providers: [SuppliersAdmin],
})
export class SuppliersAdminModule {}
```

Замените содержимое `apps/api/src/suppliers/suppliers.module.ts` целиком на:

```ts
import { Module } from '@nestjs/common';
import { SuppliersService } from './suppliers.service.js';

/**
 * Suppliers and their adapters, for the web role (search, the admin panel) and the worker
 * (catalog sync) alike. The routes of the «Поставщики» section are SuppliersAdminModule's (web
 * only).
 */
@Module({
  providers: [SuppliersService],
  exports: [SuppliersService],
})
export class SuppliersModule {}
```

Замените содержимое `apps/api/src/web.module.ts` целиком на:

```ts
import { type DynamicModule, Module } from '@nestjs/common';
import { APP_FILTER } from '@nestjs/core';
import type { DestinationStream } from 'pino';
import { AuthModule } from './auth/auth.module.js';
import { CatalogModule } from './catalog/catalog.module.js';
import type { AppConfig } from './config/config.js';
import { ConfigModule } from './config/config.module.js';
import { DatabaseModule } from './db/database.module.js';
import { HealthController } from './health/health.controller.js';
import { ReadinessService } from './health/readiness.service.js';
import { AllExceptionsFilter } from './http/all-exceptions.filter.js';
import { loggerModule } from './logging/logger.js';
import { ManagersModule } from './managers/managers.module.js';
import { QueueModule } from './queue/queue.module.js';
import { SearchModule } from './search/search.module.js';
import { SettingsAdminModule } from './settings/settings-admin.module.js';
import { SettingsModule } from './settings/settings.module.js';
import { SuppliersAdminModule } from './suppliers/suppliers-admin.module.js';
import { SuppliersModule } from './suppliers/suppliers.module.js';

export interface WebModuleOptions {
  /** Where log lines are written. Omit for stdout; integration tests pass an in-memory stream. */
  logDestination?: DestinationStream;
}

/** Root module of the web role: the HTTP API. */
@Module({})
export class WebModule {
  static forRoot(config: AppConfig, options: WebModuleOptions = {}): DynamicModule {
    return {
      module: WebModule,
      imports: [
        ConfigModule.forRoot(config),
        loggerModule(config, options.logDestination),
        // QueueModule must stay after DatabaseModule, so it shuts down before the pool closes.
        DatabaseModule.forRoot('amin-web'),
        QueueModule.forRoot('web'),
        SettingsModule,
        AuthModule,
        ManagersModule,
        SettingsAdminModule,
        SuppliersModule,
        CatalogModule,
        SuppliersAdminModule,
        SearchModule,
      ],
      controllers: [HealthController],
      providers: [ReadinessService, { provide: APP_FILTER, useClass: AllExceptionsFilter }],
    };
  }
}
```

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `pnpm test`

Expected: PASS. `Test Files  90 passed (90)` и `Tests  1342 passed (1342)`.

- [ ] **Step 5: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Test Files  90 passed (90)` и `Tests  1342 passed (1342)`.

- [ ] **Step 6: Коммит**

```bash
git add apps/api/src apps/api/test
git commit -m "feat(suppliers): the suppliers section API with the state of each catalog sync" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Run: `git status --short`

Expected: пустой вывод.

### Task 4: Списки формы поиска

`GET /api/search/options`: города, страны выбранного города, курорты и звёзды выбранной страны, питание — из каталогов поставщиков, которых спросил бы поиск, одно название на нормализованную форму, с кешем на минуту.

**Files:**
- Create: `apps/api/src/search/search-names.ts`, `apps/api/src/search/search-options.ts`, `apps/api/src/search/search-options.controller.ts`
- Modify: `apps/api/src/suppliers/suppliers.service.ts` (весь файл: `SearchableSupplier`, `searchable()`), `apps/api/src/search/search.service.ts` (весь файл: `#searchable` заменён на `SuppliersService.searchable()`), `apps/api/test/search.int-spec.ts` (весь файл: заглушка поставщиков теста «очередь за нашими местами» отдаёт `searchable()` вместо `list()` и `adapterFor()`), `apps/api/src/search/search-catalog.ts` (весь файл: `SearchableSupplier` из `suppliers.service.ts`, варианты `unknown` — через `distinctNames`), `apps/api/src/search/search.module.ts` (весь файл: `SearchOptionsService`, `SearchOptionsController`)
- Test: `apps/api/src/search/search-names.spec.ts`, `apps/api/test/search-options.int-spec.ts`, `apps/api/test/search.int-spec.ts` (см. выше)

**Interfaces:**
- Consumes (Task 1; часть 4): `SearchOptionsQuery`, `SearchOptionsQuerySchema`, `SearchOptionsResponse`, `SEARCH_MAX_OPTIONS`; `normalizeName`, `starsOf`, таблицы каталога; `seedSearchCatalog`, `clearSearchCatalog` (тесты).
- Produces: `SearchableSupplier`, `SuppliersService.searchable()`; `SupplierName`, `distinctNames(rows, supplierOrder)`; `SEARCH_OPTIONS_CACHE_MS`, `SEARCH_OPTIONS_CACHE_ENTRIES`, `SEARCH_OPTIONS_MAX_ROWS`, `SearchOptionsService.options(query)`; `SearchOptionsController`.

- [ ] **Step 1: Написать падающие тесты**

Создайте `apps/api/src/search/search-names.spec.ts`:

```ts
import { SEARCH_MAX_OPTIONS } from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import { distinctNames } from './search-names.js';

const KOMPAS = 'kompas-id';
const CRYSTAL = 'crystal-id';

describe('distinctNames', () => {
  it('gives each name once, in Russian alphabetical order', () => {
    const rows = [
      { supplierId: KOMPAS, name: 'Турция' },
      { supplierId: KOMPAS, name: 'Египет' },
      { supplierId: CRYSTAL, name: 'Турция' },
      { supplierId: CRYSTAL, name: 'ОАЭ' },
    ];

    expect(distinctNames(rows, [KOMPAS, CRYSTAL])).toEqual(['Египет', 'ОАЭ', 'Турция']);
  });

  it('takes names that differ in case, ё or spaces for one, written as the first supplier writes it', () => {
    const rows = [
      { supplierId: CRYSTAL, name: 'ШАРМ-ЭЛЬ-ШЕЙХ' },
      { supplierId: KOMPAS, name: ' Шарм-эль-Шейх ' },
      { supplierId: CRYSTAL, name: 'Алёнушка' },
      { supplierId: KOMPAS, name: 'Аленушка' },
    ];

    expect(distinctNames(rows, [KOMPAS, CRYSTAL])).toEqual(['Аленушка', 'Шарм-эль-Шейх']);
    expect(distinctNames(rows, [CRYSTAL, KOMPAS])).toEqual(['Алёнушка', 'ШАРМ-ЭЛЬ-ШЕЙХ']);
  });

  it('gives the same list whatever the order of the rows', () => {
    const rows = [
      { supplierId: KOMPAS, name: 'анталья' },
      { supplierId: KOMPAS, name: 'Анталья' },
      { supplierId: CRYSTAL, name: 'АНТАЛЬЯ' },
    ];

    expect(distinctNames(rows, [KOMPAS, CRYSTAL])).toEqual(['Анталья']);
    expect(distinctNames([...rows].reverse(), [KOMPAS, CRYSTAL])).toEqual(['Анталья']);
  });

  it('leaves out a name that is only spaces', () => {
    expect(distinctNames([{ supplierId: KOMPAS, name: '  ' }], [KOMPAS])).toEqual([]);
  });

  it(`gives at most ${SEARCH_MAX_OPTIONS} names`, () => {
    const rows = Array.from({ length: SEARCH_MAX_OPTIONS + 20 }, (_, index) => ({
      supplierId: KOMPAS,
      name: `Отель ${String(index).padStart(4, '0')}`,
    }));

    const names = distinctNames(rows, [KOMPAS]);

    expect(names).toHaveLength(SEARCH_MAX_OPTIONS);
    expect(names[0]).toBe('Отель 0000');
  });
});
```

Создайте `apps/api/test/search-options.int-spec.ts`:

```ts
import {
  ApiErrorSchema,
  type SearchOptionsQuery,
  SearchOptionsResponseSchema,
} from '@amin/contracts';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { and, eq, inArray } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Db } from '../src/db/client.js';
import { DATABASE } from '../src/db/database.module.js';
import { supplierDepartures, supplierMeals, suppliers } from '../src/db/schema.js';
import {
  SEARCH_OPTIONS_CACHE_ENTRIES,
  SEARCH_OPTIONS_CACHE_MS,
  SearchOptionsService,
} from '../src/search/search-options.js';
import { SuppliersService } from '../src/suppliers/suppliers.service.js';
import { signIn, type SignedInManager } from './support/auth.js';
import { createTestApp } from './support/create-test-app.js';
import {
  clearSearchCatalog,
  type SearchSuppliers,
  seedSearchCatalog,
} from './support/search-catalog.js';

/** Never called: the lists come from the catalog alone. */
const BASE_URL = 'http://127.0.0.1:9';

/**
 * The lists of the search form over the small catalog of both suppliers (support/search-catalog.ts).
 * Each test gets a service of its own, so the cache of one test does not answer the next; the
 * route is checked through the application's own service.
 */
describe('the lists of the search form', () => {
  let app: NestFastifyApplication;
  let db: Db;
  let ids: SearchSuppliers;
  let manager: SignedInManager;
  let service: SearchOptionsService;

  const options = (query: SearchOptionsQuery = {}) => service.options(query);
  const switchOff = (...supplierIds: string[]) =>
    db.update(suppliers).set({ enabled: false }).where(inArray(suppliers.id, supplierIds));

  beforeAll(async () => {
    app = await createTestApp({
      env: {
        SUPPLIER_1_BASE_URL: BASE_URL,
        SUPPLIER_1_API_TOKEN: 'fake-samo-token-search-options-1',
        SUPPLIER_2_BASE_URL: BASE_URL,
        SUPPLIER_2_API_TOKEN: 'fake-samo-token-search-options-2',
      },
    });
    db = app.get<Db>(DATABASE);
    const rows = await db.select().from(suppliers);
    ids = {
      kompas: rows.find((row) => row.code === 'kompas')!.id,
      crystalbay: rows.find((row) => row.code === 'crystalbay')!.id,
    };
    manager = await signIn(app, { role: 'manager' });
  });

  beforeEach(async () => {
    await seedSearchCatalog(db, ids);
    service = new SearchOptionsService(db, app.get(SuppliersService));
  });

  afterEach(async () => {
    await db
      .update(suppliers)
      .set({ enabled: true })
      .where(inArray(suppliers.id, [ids.kompas, ids.crystalbay]));
  });

  afterAll(async () => {
    await clearSearchCatalog(db, ids);
    await app.close();
  });

  describe('GET /api/search/options', () => {
    const get = (url: string, cookie: string | undefined) =>
      app.inject({
        method: 'GET',
        url: `/api/search/options${url}`,
        headers: cookie === undefined ? {} : { cookie },
      });

    it('needs a session', async () => {
      const res = await get('', undefined);

      expect(res.statusCode).toBe(401);
    });

    it('is open to a manager and to an administrator', async () => {
      const admin = await signIn(app, { role: 'admin' });
      for (const who of [manager, admin]) {
        const res = await get('?departure=Бишкек&country=Турция', who.cookie);

        expect(res.statusCode, who.manager.role).toBe(200);
        expect(SearchOptionsResponseSchema.parse(res.json())).toEqual({
          departures: ['Бишкек', 'Ош'],
          countries: ['Египет', 'ОАЭ', 'Турция'],
          resorts: ['Анталья', 'Кемер'],
          meals: ['AI', 'UAI'],
          stars: [4, 5],
          unavailable: null,
        });
      }
    });

    it.each([
      ['a country without a departure city', '?country=Турция', [['country']]],
      ['an empty name', '?departure=', [['departure']]],
      ['a name over the limit', `?departure=${'x'.repeat(101)}`, [['departure']]],
    ])('refuses %s with the issues of the request', async (_name, url, paths) => {
      const res = await get(url, manager.cookie);

      expect(res.statusCode).toBe(400);
      const error = ApiErrorSchema.parse(res.json());
      expect(error.code).toBe('VALIDATION_FAILED');
      expect(error.issues?.map((issue) => issue.path)).toEqual(paths);
    });
  });

  it('lists the active departure cities and meal groups of both suppliers, each name once', async () => {
    expect(await options()).toEqual({
      departures: ['Бишкек', 'Ош'],
      countries: [],
      resorts: [],
      meals: ['AI', 'UAI'],
      stars: [],
      unavailable: null,
    });
  });

  it('lists the countries sold from a city, whatever the case or the alphabet of its name', async () => {
    expect((await options({ departure: ' бишкек ' })).countries).toEqual([
      'Египет',
      'ОАЭ',
      'Турция',
    ]);
    // Kompas's route from Osh to Egypt is inactive.
    expect((await options({ departure: 'Osh' })).countries).toEqual(['Турция']);
    expect((await options({ departure: 'Алматы' })).countries).toEqual([]);
  });

  it('lists the active resorts and the stars of the hotels of a country sold from the city', async () => {
    const turkey = await options({ departure: 'Бишкек', country: 'turkey' });
    const emirates = await options({ departure: 'Бишкек', country: 'ОАЭ' });
    const fromOsh = await options({ departure: 'Ош', country: 'Египет' });

    // Kompas's Side is inactive; Antalya of both suppliers is one name.
    expect(turkey).toMatchObject({ resorts: ['Анталья', 'Кемер'], stars: [4, 5] });
    expect(emirates).toMatchObject({ resorts: [], stars: [] });
    expect(fromOsh).toMatchObject({ countries: ['Турция'], resorts: [], stars: [] });
  });

  it('leaves out a supplier that is switched off, at once', async () => {
    await options({ departure: 'Бишкек', country: 'Турция' });
    await switchOff(ids.kompas);

    expect(await options({ departure: 'Бишкек', country: 'Турция' })).toEqual({
      departures: ['Бишкек'],
      countries: ['ОАЭ', 'Турция'],
      resorts: ['Анталья'],
      meals: ['AI'],
      stars: [4],
      unavailable: null,
    });
  });

  it('says that no supplier can be searched, or that their catalogs are empty', async () => {
    await switchOff(ids.kompas);
    await db.delete(supplierDepartures).where(eq(supplierDepartures.supplierId, ids.crystalbay));

    expect(await options({ departure: 'Бишкек' })).toEqual({
      departures: [],
      countries: [],
      resorts: [],
      meals: [],
      stars: [],
      unavailable: 'no_catalog',
    });

    await switchOff(ids.crystalbay);

    expect((await options()).unavailable).toBe('no_suppliers');
  });

  describe('the cache', () => {
    const dropUai = () =>
      db
        .update(supplierMeals)
        .set({ active: false })
        .where(and(eq(supplierMeals.supplierId, ids.kompas), eq(supplierMeals.name, 'UAI')));

    afterEach(() => {
      vi.useRealTimers();
    });

    it('keeps the lists of a form state for a minute: a catalog change shows after it', async () => {
      // Only the clock is fake: the database driver keeps its real timers.
      vi.useFakeTimers({ toFake: ['Date'] });
      const first = await options();
      await dropUai();

      vi.setSystemTime(Date.now() + SEARCH_OPTIONS_CACHE_MS - 1);
      expect(await options()).toEqual(first);

      vi.setSystemTime(Date.now() + 1);
      expect((await options()).meals).toEqual(['AI']);
    });

    it(`keeps ${SEARCH_OPTIONS_CACHE_ENTRIES} form states, the oldest going first`, async () => {
      const departures = Array.from(
        { length: SEARCH_OPTIONS_CACHE_ENTRIES + 1 },
        (_, index) => `Город ${index}`,
      );
      const before = (await options({ departure: departures[0] })).meals;
      for (const departure of departures.slice(1)) await options({ departure });
      await dropUai();

      // The first state was pushed out by the last one; the second is still kept.
      expect((await options({ departure: departures[0] })).meals).toEqual(['AI']);
      expect((await options({ departure: departures[2] })).meals).toEqual(before);
    });
  });
});
```

В файлах 5 и 12 тестов. Тесты кеша переводят только часы (`vi.useFakeTimers({ toFake: ['Date'] })`): таймеры драйвера базы остаются настоящими.

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `pnpm test`

Expected: FAIL. Не загружаются оба новых файла: `Error: Cannot find module './search-names.js' imported from …/apps/api/src/search/search-names.spec.ts` и `Error: Cannot find module '../src/search/search-options.js' imported from …/apps/api/test/search-options.int-spec.ts`. Строки `Test Files  2 failed | 90 passed (92)` и `Tests  1342 passed (1342)`.

- [ ] **Step 3: Написать списки**

Создайте `apps/api/src/search/search-names.ts`:

```ts
import { SEARCH_MAX_OPTIONS } from '@amin/contracts';
import { normalizeName } from './search-plan.js';

/** A name of a catalog row and the supplier it belongs to. */
export interface SupplierName {
  supplierId: string;
  name: string;
}

/**
 * The names to offer for one field of a search — the lists of the search form and the options of
 * an unknown name alike: each name once by its normalized form (normalizeName, the form the search
 * compares), written as the first supplier in `supplierOrder` writes it (among one supplier's
 * spellings, the first in code-unit order), trimmed; in Russian alphabetical order; at most
 * SEARCH_MAX_OPTIONS. The result does not depend on the order of `rows`: the same catalog always
 * gives the same list.
 */
export function distinctNames(
  rows: readonly SupplierName[],
  supplierOrder: readonly string[],
): string[] {
  const rank = (supplierId: string) => {
    const index = supplierOrder.indexOf(supplierId);
    return index === -1 ? supplierOrder.length : index;
  };
  const ordered = [...rows].sort(
    (one, other) =>
      rank(one.supplierId) - rank(other.supplierId) ||
      (one.name < other.name ? -1 : one.name > other.name ? 1 : 0),
  );
  const byName = new Map<string, string>();
  for (const row of ordered) {
    const key = normalizeName(row.name);
    if (key !== '' && !byName.has(key)) byName.set(key, row.name.trim());
  }
  return [...byName.values()]
    .sort((one, other) => one.localeCompare(other, 'ru'))
    .slice(0, SEARCH_MAX_OPTIONS);
}
```

Замените содержимое `apps/api/src/suppliers/suppliers.service.ts` целиком на:

```ts
import { Injectable } from '@nestjs/common';
import { asc, eq } from 'drizzle-orm';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import type { AppConfig, SupplierCredentials } from '../config/config.js';
import { InjectConfig } from '../config/config.module.js';
import type { Db } from '../db/client.js';
import { InjectDb } from '../db/database.module.js';
import { type Supplier, type SupplierAdapter, suppliers } from '../db/schema.js';
import { SettingsService } from '../settings/settings.service.js';
import { SamoAdapter } from './samo/samo-adapter.js';
import { MEBIBYTE, SamoTransport, type SamoTransportLimits } from './samo/samo-transport.js';
import type { TravelSupplier } from './travel-supplier.js';

/** Log context of the supplier clients' lines (one per request). */
export const SUPPLIER_CLIENT_LOG_CONTEXT = 'SupplierClient';

/**
 * The limits of a supplier's requests from the «Поиск» settings, as the transport takes them; each
 * request asks for them anew (SettingsService keeps them for 30 s), so a change applies without a
 * restart. One set for every supplier: they differ only once part 7 measures them.
 */
export async function supplierLimits(
  settings: Pick<SettingsService, 'get'>,
): Promise<SamoTransportLimits> {
  const [timeoutSeconds, concurrency, maxMebibytes] = await Promise.all([
    settings.get('search.supplierTimeoutSeconds'),
    settings.get('search.supplierConcurrency'),
    settings.get('search.supplierMaxResponseMebibytes'),
  ]);
  return {
    timeoutMs: timeoutSeconds * 1_000,
    maxConcurrency: concurrency,
    maxResponseBytes: maxMebibytes * MEBIBYTE,
  };
}

/** A supplier as the rest of the application sees it. */
export interface SupplierState {
  id: string;
  code: string;
  name: string;
  adapter: SupplierAdapter;
  /** `N` of its `SUPPLIER_<N>_*` variables. */
  envIndex: number;
  /** Switched on by an administrator (the `enabled` column). */
  enabled: boolean;
  /** Its address and token are in the environment, so requests can be made. */
  configured: boolean;
}

/** A supplier that can be searched now, with its adapter. */
export interface SearchableSupplier {
  supplier: SupplierState;
  adapter: TravelSupplier;
}

/**
 * The suppliers of the database paired with their credentials from the environment. Rows are read
 * on every call (an administrator can switch a supplier off at any time); an adapter is made once
 * per supplier and process and kept, so its limit on requests at a time holds for the whole
 * process, and it takes its limits from the settings on every request (supplierLimits). The
 * address and the token go nowhere but into the adapter.
 */
@Injectable()
export class SuppliersService {
  readonly #adapters = new Map<string, TravelSupplier>();

  constructor(
    @InjectDb() private readonly db: Db,
    @InjectConfig() private readonly config: AppConfig,
    @InjectPinoLogger(SUPPLIER_CLIENT_LOG_CONTEXT) private readonly clientLogger: PinoLogger,
    private readonly settings: SettingsService,
  ) {}

  /** Every supplier, in the order of their environment numbers. A handful of rows: not paged. */
  async list(): Promise<SupplierState[]> {
    const rows = await this.db.select().from(suppliers).orderBy(asc(suppliers.envIndex));
    return rows.map((row) => this.#state(row));
  }

  async findById(id: string): Promise<SupplierState | undefined> {
    const [row] = await this.db.select().from(suppliers).where(eq(suppliers.id, id)).limit(1);
    return row && this.#state(row);
  }

  async findByCode(code: string): Promise<SupplierState | undefined> {
    const [row] = await this.db.select().from(suppliers).where(eq(suppliers.code, code)).limit(1);
    return row && this.#state(row);
  }

  /**
   * The suppliers a search asks, in their order: switched on, configured, with an adapter that
   * searches. The search and the lists of its form (`GET /api/search/options`) both take them from
   * here, so the form never offers what the search would not ask.
   */
  async searchable(): Promise<SearchableSupplier[]> {
    const searchable: SearchableSupplier[] = [];
    for (const supplier of await this.list()) {
      if (!supplier.enabled) continue;
      const adapter = this.adapterFor(supplier);
      if (adapter?.capabilities.has('search')) searchable.push({ supplier, adapter });
    }
    return searchable;
  }

  /**
   * The adapter of a configured supplier; undefined when its variables are not set. Whether the
   * supplier is switched on is the caller's decision (`enabled`): a search leaves a switched-off
   * supplier out, an administrator may still check it.
   */
  adapterFor(supplier: SupplierState): TravelSupplier | undefined {
    const cached = this.#adapters.get(supplier.id);
    if (cached) return cached;
    const credentials = this.config.suppliers.get(supplier.envIndex);
    if (!credentials) return undefined;
    const adapter = this.#createAdapter(supplier, credentials);
    this.#adapters.set(supplier.id, adapter);
    return adapter;
  }

  #createAdapter(supplier: SupplierState, credentials: SupplierCredentials): TravelSupplier {
    switch (supplier.adapter) {
      case 'samo':
        return new SamoAdapter(
          new SamoTransport({
            supplierCode: supplier.code,
            credentials,
            logger: this.clientLogger,
            limits: () => supplierLimits(this.settings),
          }),
        );
    }
  }

  #state(row: Supplier): SupplierState {
    return {
      id: row.id,
      code: row.code,
      name: row.name,
      adapter: row.adapter,
      envIndex: row.envIndex,
      enabled: row.enabled,
      configured: this.config.suppliers.has(row.envIndex),
    };
  }
}
```

Замените содержимое `apps/api/src/search/search-catalog.ts` целиком на:

```ts
import {
  type SearchQuery,
  type SearchSkipReason,
  type SearchUnavailable,
  type SearchUnknown,
} from '@amin/contracts';
import { Injectable } from '@nestjs/common';
import { and, eq, inArray, or, sql } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import { InjectDb } from '../db/database.module.js';
import {
  supplierCountries,
  supplierDepartures,
  supplierHotels,
  supplierMeals,
  supplierResorts,
  supplierRoutes,
} from '../db/schema.js';
import type { SearchableSupplier } from '../suppliers/suppliers.service.js';
import { distinctNames } from './search-names.js';
import { normalizeName } from './search-plan.js';
import { starsOf } from './search-results.js';

/** What one supplier is asked: the names of the request as its ids. */
export interface SupplierPlan extends SearchableSupplier {
  departureId: string;
  countryId: string;
  resortIds: string[];
  mealIds: string[];
  /** Category groups of the stars asked for (`STARS`); empty: the stars are checked on the offers. */
  starGroupIds: string[];
  /** Set when this supplier has none of the resorts or meal groups asked for: it is not asked. */
  skipReason?: Extract<SearchSkipReason, 'resorts' | 'meals'>;
}

/** The request matched: a plan per supplier that sells the country from the departure city. */
export interface CatalogMatched {
  kind: 'matched';
  plans: SupplierPlan[];
}

export type CatalogMatch = CatalogMatched | SearchUnknown | SearchUnavailable;

/** A catalog row with its names. */
interface NamedRow {
  supplierId: string;
  externalId: string;
  name: string;
  latinName: string | null;
}

const isNamed = (row: NamedRow, name: string): boolean =>
  normalizeName(row.name) === name ||
  (row.latinName !== null && normalizeName(row.latinName) === name);

/**
 * The answer to an unknown name: the names that would work there, as the search form lists them
 * (distinctNames: each once, written as the first supplier in `order` writes it).
 */
const unknown = (
  field: SearchUnknown['field'],
  values: string[],
  rows: readonly NamedRow[],
  order: readonly string[],
): SearchUnknown => ({ kind: 'unknown', field, values, options: distinctNames(rows, order) });

/**
 * The request against the suppliers' catalogs (spec, section 6, steps 1–2): which suppliers sell
 * the country from the departure city (`supplier_routes`), and the request's names as each one's
 * ids. A name no searchable supplier knows — the departure city, then the country (among the
 * countries sold from that city), then a resort (of that country), then a meal group — is the
 * answer, with the names that would work there, and nobody is asked. Names are compared normalized
 * (`normalizeName`), Russian and Latin alike. Only active rows count, by the condition `active` as
 * the partial indexes of the catalog state it (stage 2 plan, section 9, part 2). With no supplier
 * to search, or no departure city in their catalogs at all, no name can be judged: the answer is
 * `unavailable` (a technical state, not "no such city").
 */
@Injectable()
export class SearchCatalog {
  constructor(@InjectDb() private readonly db: Db) {}

  async match(query: SearchQuery, suppliers: readonly SearchableSupplier[]): Promise<CatalogMatch> {
    const ids = suppliers.map(({ supplier }) => supplier.id);
    if (ids.length === 0) return { kind: 'unavailable', reason: 'no_suppliers' };

    const departures = await this.db
      .select({
        supplierId: supplierDepartures.supplierId,
        externalId: supplierDepartures.externalId,
        name: supplierDepartures.name,
        latinName: supplierDepartures.latinName,
      })
      .from(supplierDepartures)
      .where(and(inArray(supplierDepartures.supplierId, ids), sql`${supplierDepartures.active}`));
    if (departures.length === 0) return { kind: 'unavailable', reason: 'no_catalog' };
    const departure = normalizeName(query.departure);
    const fromHere = departures.filter((row) => isNamed(row, departure));
    if (fromHere.length === 0) return unknown('departure', [query.departure], departures, ids);

    // The countries sold from the departure city: active routes to active countries.
    const routes = await this.db
      .select({
        supplierId: supplierRoutes.supplierId,
        departureId: supplierRoutes.departureExternalId,
        externalId: supplierCountries.externalId,
        name: supplierCountries.name,
        latinName: supplierCountries.latinName,
      })
      .from(supplierRoutes)
      .innerJoin(
        supplierCountries,
        and(
          eq(supplierCountries.supplierId, supplierRoutes.supplierId),
          eq(supplierCountries.externalId, supplierRoutes.countryExternalId),
          sql`${supplierCountries.active}`,
        ),
      )
      .where(
        and(
          inArray(supplierRoutes.supplierId, [...new Set(fromHere.map((row) => row.supplierId))]),
          inArray(supplierRoutes.departureExternalId, [
            ...new Set(fromHere.map((row) => row.externalId)),
          ]),
          sql`${supplierRoutes.active}`,
        ),
      );
    const sold = routes.filter((route) =>
      fromHere.some(
        (row) => row.supplierId === route.supplierId && row.externalId === route.departureId,
      ),
    );
    const country = normalizeName(query.country);
    const plans: SupplierPlan[] = [];
    for (const searchable of suppliers) {
      const [route] = sold
        .filter((row) => row.supplierId === searchable.supplier.id && isNamed(row, country))
        .sort(
          (one, other) =>
            compareIds(one.departureId, other.departureId) ||
            compareIds(one.externalId, other.externalId),
        );
      if (route === undefined) continue;
      plans.push({
        ...searchable,
        departureId: route.departureId,
        countryId: route.externalId,
        resortIds: [],
        mealIds: [],
        starGroupIds: [],
      });
    }
    if (plans.length === 0) return unknown('country', [query.country], sold, ids);

    const resorts = await this.#resorts(query, plans);
    if (resorts) return resorts;
    const meals = await this.#meals(query, plans);
    if (meals) return meals;
    await this.#starGroups(query, plans);
    return { kind: 'matched', plans };
  }

  /** The resorts asked for as each supplier's ids; an unknown one is the answer. */
  async #resorts(query: SearchQuery, plans: SupplierPlan[]): Promise<SearchUnknown | undefined> {
    if (query.resorts.length === 0) return undefined;
    const rows = await this.db
      .select({
        supplierId: supplierResorts.supplierId,
        externalId: supplierResorts.externalId,
        name: supplierResorts.name,
        latinName: supplierResorts.latinName,
      })
      .from(supplierResorts)
      .where(
        and(
          or(
            ...plans.map((plan) =>
              and(
                eq(supplierResorts.supplierId, plan.supplier.id),
                eq(supplierResorts.countryExternalId, plan.countryId),
              ),
            ),
          ),
          sql`${supplierResorts.active}`,
        ),
      );
    return this.#assign(query.resorts, rows, plans, 'resorts', (plan, ids) => {
      plan.resortIds = ids;
    });
  }

  /** The meal groups asked for as each supplier's ids; an unknown one is the answer. */
  async #meals(query: SearchQuery, plans: SupplierPlan[]): Promise<SearchUnknown | undefined> {
    if (query.meals.length === 0) return undefined;
    const rows = await this.db
      .select({
        supplierId: supplierMeals.supplierId,
        externalId: supplierMeals.externalId,
        name: supplierMeals.name,
        latinName: supplierMeals.latinName,
      })
      .from(supplierMeals)
      .where(
        and(
          inArray(
            supplierMeals.supplierId,
            plans.map((plan) => plan.supplier.id),
          ),
          sql`${supplierMeals.active}`,
        ),
      );
    return this.#assign(query.meals, rows, plans, 'meals', (plan, ids) => {
      plan.mealIds = ids;
    });
  }

  /**
   * Gives each plan the ids of the names it knows; a plan that knows none of them is not asked
   * (`skipReason`). A name no plan knows is the answer, listing every name of the rows.
   */
  #assign(
    names: readonly string[],
    rows: readonly NamedRow[],
    plans: SupplierPlan[],
    field: 'resorts' | 'meals',
    set: (plan: SupplierPlan, ids: string[]) => void,
  ): SearchUnknown | undefined {
    const wanted = names.map(normalizeName);
    const missing = names.filter((_, index) => !rows.some((row) => isNamed(row, wanted[index]!)));
    if (missing.length > 0) {
      return unknown(
        field,
        missing,
        rows,
        plans.map((plan) => plan.supplier.id),
      );
    }
    for (const plan of plans) {
      const ids = rows
        .filter(
          (row) => row.supplierId === plan.supplier.id && wanted.some((name) => isNamed(row, name)),
        )
        .map((row) => row.externalId);
      const unique = [...new Set(ids)].sort(compareIds);
      set(plan, unique);
      if (unique.length === 0) plan.skipReason ??= field;
    }
    return undefined;
  }

  /**
   * The category groups (`STARS`) of the stars asked for, per supplier: the groups of the active
   * hotels of the country whose category has those stars. A group can hold other categories too
   * (`4*+5*`), so the offers are checked by their stars after the answer anyway.
   */
  async #starGroups(query: SearchQuery, plans: SupplierPlan[]): Promise<void> {
    if (query.stars.length === 0) return;
    for (const plan of plans) {
      if (plan.skipReason !== undefined) continue;
      const rows = await this.db
        .selectDistinct({
          groupKey: sql<string>`unnest(${supplierHotels.starGroupKeys})`,
          stars: supplierHotels.stars,
        })
        .from(supplierHotels)
        .where(
          and(
            eq(supplierHotels.supplierId, plan.supplier.id),
            eq(supplierHotels.countryExternalId, plan.countryId),
            sql`${supplierHotels.active}`,
          ),
        );
      const groups = rows
        .filter((row) => {
          const stars = starsOf(row.stars ?? undefined);
          return stars !== null && query.stars.includes(stars);
        })
        .map((row) => row.groupKey);
      plan.starGroupIds = [...new Set(groups)].sort(compareIds);
    }
  }
}

/** SAMO ids are numbers written as text: `7` before `16`; other ids by their text. */
function compareIds(one: string, other: string): number {
  if (/^\d+$/.test(one) && /^\d+$/.test(other) && one.length !== other.length) {
    return one.length - other.length;
  }
  return one < other ? -1 : one > other ? 1 : 0;
}
```

Замените содержимое `apps/api/src/search/search.service.ts` целиком на:

```ts
import {
  type ApiErrorIssue,
  SEARCH_MAX_DAYS_AHEAD,
  SEARCH_PAGE_SIZE,
  type SearchOffersResponse,
  type SearchQuery,
  type SearchResponse,
  type SearchResults,
  type SearchSupplierStatus,
  type SupplierErrorKind,
} from '@amin/contracts';
import { Inject, Injectable } from '@nestjs/common';
import { InjectPinoLogger } from 'nestjs-pino';
import type { Search } from '../db/schema.js';
import { SettingsService } from '../settings/settings.service.js';
import { SupplierError } from '../suppliers/supplier-error.js';
import { SuppliersService } from '../suppliers/suppliers.service.js';
import type { SupplierOffer } from '../suppliers/travel-supplier.js';
import { SearchCatalog, type SupplierPlan } from './search-catalog.js';
import {
  addDays,
  dateIn,
  type DateWindow,
  narrowRange,
  planRequests,
  queryHash,
  type RequestRange,
  SEARCH_TIME_ZONE,
  splitDates,
} from './search-plan.js';
import { compareOffers, keepsOffer, toOfferRecord } from './search-results.js';
import { type OfferRecord, SearchStore, toOfferSummary } from './search-store.js';

/**
 * How long the suppliers of a search are waited for, all together (stage 2 plan, section 3: a
 * search answers within 30 seconds; the rest of the 30 s is for reading the catalog and storing
 * the results). A request still running then is cancelled and counts as `timeout`.
 */
export const SEARCH_DEADLINE_MS = 25_000;
/** The token of the deadline, so a test can shorten it. */
export const SEARCH_DEADLINE = Symbol('SEARCH_DEADLINE');

/** A request the server refuses after reading it (a date that has passed): an HTTP 400. */
export class SearchQueryError extends Error {
  override readonly name = 'SearchQueryError';
  constructor(readonly issues: ApiErrorIssue[]) {
    super('the search request cannot be searched');
  }
}

/** Where SearchService writes its lines. PinoLogger fits it. */
export interface SearchLogger {
  info(fields: Record<string, unknown>, message: string): void;
  warn(fields: Record<string, unknown>, message: string): void;
  error(fields: Record<string, unknown>, message: string): void;
}

export interface SearchOptions {
  /** The manager who searches; none for the AI. */
  managerId?: string;
  /** Offers in the answer; the rest are read by page. */
  pageSize?: number;
}

/** What one request to a supplier ended with. */
interface RequestOutcome {
  offers: SupplierOffer[];
  /** Requests sent: 2 when a refused range was asked again narrower. */
  requests: number;
  narrowed: boolean;
  error?: SupplierErrorKind;
  /** The `timeout` was ours: the request waited for a free slot held by our other requests. */
  busy?: boolean;
}

/** What one supplier gave a search. */
interface SupplierOutcome {
  plan: SupplierPlan;
  requests: RequestOutcome[];
}

/**
 * The search of tours (spec, section 6): checks the request against the catalogs, picks the
 * suppliers, splits the dates into windows within the limit of requests per search (no more
 * windows than a supplier takes at a time), asks every supplier at once (each request with its
 * supplier's time limit, all of them within SEARCH_DEADLINE_MS), asks again once over a narrower
 * range when a supplier says the range is too wide (the results are then partial: part of the
 * range was not searched), leaves a failing supplier out and marks the results partial, turns
 * the answers into offers with som prices, drops what cannot be sold or does not fit, sorts by
 * price and stores the search with every offer. A complete result is reused for the same request
 * for `search.cacheMinutes`.
 */
@Injectable()
export class SearchService {
  constructor(
    private readonly suppliers: SuppliersService,
    private readonly catalog: SearchCatalog,
    private readonly store: SearchStore,
    @Inject(SettingsService) private readonly settings: Pick<SettingsService, 'get'>,
    @InjectPinoLogger(SearchService.name) private readonly logger: SearchLogger,
    @Inject(SEARCH_DEADLINE) private readonly deadlineMs: number,
  ) {}

  async search(query: SearchQuery, options: SearchOptions = {}): Promise<SearchResponse> {
    const started = performance.now();
    const today = dateIn(SEARCH_TIME_ZONE, new Date());
    if (query.checkIn.from < today) {
      throw new SearchQueryError([
        { path: ['checkIn', 'from'], code: 'too_small', message: 'The first date has passed' },
      ]);
    }
    if (query.checkIn.from > addDays(today, SEARCH_MAX_DAYS_AHEAD)) {
      throw new SearchQueryError([
        {
          path: ['checkIn', 'from'],
          code: 'too_big',
          message: 'The first date is more than 18 months ahead',
        },
      ]);
    }
    const pageSize = options.pageSize ?? SEARCH_PAGE_SIZE;
    const hash = queryHash(query);
    const cacheMinutes = await this.settings.get('search.cacheMinutes');
    if (cacheMinutes > 0) {
      const earlier = await this.store.findReusable(hash, cacheMinutes * 60_000);
      if (earlier) return this.#results(earlier, true, pageSize);
    }

    const match = await this.catalog.match(query, await this.suppliers.searchable());
    if (match.kind !== 'matched') return match;
    const [limit, concurrency, rates] = await Promise.all([
      this.settings.get('search.maxRequestsPerSearch'),
      this.settings.get('search.supplierConcurrency'),
      this.settings.get('business.kgsRates'),
    ]);
    const asked = match.plans.filter((plan) => plan.skipReason === undefined);
    const share = planRequests(query.checkIn, asked.length, limit, concurrency);
    const windows = splitDates(query.checkIn, share.windows);
    const spare = { left: share.spare };
    const deadline = AbortSignal.timeout(this.deadlineMs);
    const outcomes = await Promise.all(
      asked
        .slice(0, share.suppliers)
        .map((one) => this.#askSupplier(one, query, windows, spare, deadline)),
    );

    const records: OfferRecord[] = [];
    const kept = new Map<string, number>();
    for (const outcome of outcomes) {
      for (const request of outcome.requests) {
        for (const offer of request.offers) {
          const record = toOfferRecord(offer, outcome.plan.supplier.id, query, rates);
          if (!keepsOffer(offer, record, query, rates)) continue;
          records.push(record);
          kept.set(outcome.plan.supplier.id, (kept.get(outcome.plan.supplier.id) ?? 0) + 1);
        }
      }
    }
    records.sort(compareOffers);
    const withoutRate = [
      ...new Set(
        records.filter((record) => record.fxRate === null).map((record) => record.currency),
      ),
    ];
    if (withoutRate.length > 0) {
      this.logger.warn(
        { currencies: withoutRate },
        'no som rate for a currency of the offers: they are kept without a som price',
      );
    }

    const statuses = match.plans.map((one) =>
      statusOf(
        one,
        outcomes.find((outcome) => outcome.plan === one),
        kept.get(one.supplier.id) ?? 0,
      ),
    );
    const partial = statuses.some(
      (status) =>
        status.outcome === 'partial' ||
        status.outcome === 'failed' ||
        status.skipReason === 'request_cap',
    );
    const search = await this.store.save({
      ...(options.managerId === undefined ? {} : { managerId: options.managerId }),
      query,
      queryHash: hash,
      partial,
      supplierResults: statuses,
      durationMs: Math.round(performance.now() - started),
      offers: records,
    });
    this.logger.info(
      {
        searchId: search.id,
        durationMs: search.durationMs,
        partial,
        offers: records.length,
        suppliers: statuses.map((status) => ({
          supplier: status.supplier,
          outcome: status.outcome,
          requests: status.requests,
          error: status.error,
          busy: status.busy,
        })),
      },
      'search done',
    );
    return this.#results(search, false, pageSize);
  }

  /** Page `page` of a search's offers; undefined when there is no such search. */
  async offersPage(searchId: string, page: number): Promise<SearchOffersResponse | undefined> {
    const search = await this.store.findSearch(searchId);
    if (!search) return undefined;
    const offers = await this.store.page(search.id, page, SEARCH_PAGE_SIZE);
    return {
      searchId: search.id,
      page,
      pageSize: SEARCH_PAGE_SIZE,
      total: search.resultCount,
      offers: offers.map(toOfferSummary),
    };
  }

  /** Every window of the dates at one supplier, at once (its transport keeps them in line). */
  async #askSupplier(
    plan: SupplierPlan,
    query: SearchQuery,
    windows: readonly DateWindow[],
    spare: { left: number },
    deadline: AbortSignal,
  ): Promise<SupplierOutcome> {
    const requests = await Promise.all(
      windows.map((checkIn) =>
        this.#ask(plan, query, { checkIn, nights: query.nights }, spare, deadline),
      ),
    );
    return { plan, requests };
  }

  /**
   * One window at one supplier: the first page of its offers. A range refused as too wide is
   * asked once more, narrower, if the limit of requests has room left; any other failure is the
   * window's outcome.
   */
  async #ask(
    plan: SupplierPlan,
    query: SearchQuery,
    range: RequestRange,
    spare: { left: number },
    deadline: AbortSignal,
  ): Promise<RequestOutcome> {
    const first = await this.#request(plan, query, range, deadline);
    if (first.error !== 'narrow_range') return { ...first, requests: 1, narrowed: false };
    const narrower = narrowRange(range);
    if (narrower === undefined || spare.left === 0)
      return { ...first, requests: 1, narrowed: false };
    spare.left -= 1;
    const second = await this.#request(plan, query, narrower, deadline);
    return { ...second, requests: 2, narrowed: true };
  }

  async #request(
    plan: SupplierPlan,
    query: SearchQuery,
    range: RequestRange,
    deadline: AbortSignal,
  ): Promise<{ offers: SupplierOffer[]; error?: SupplierErrorKind; busy?: boolean }> {
    try {
      const listing = await plan.adapter.searchOffers(
        {
          departureId: plan.departureId,
          countryId: plan.countryId,
          resortIds: plan.resortIds,
          mealIds: plan.mealIds,
          starGroupIds: plan.starGroupIds,
          checkIn: range.checkIn,
          nights: range.nights,
          adults: query.adults,
          childrenAges: query.childrenAges,
        },
        1,
        { signal: deadline },
      );
      return { offers: listing.items };
    } catch (error) {
      if (error instanceof SupplierError) {
        // An adapter answers "nothing matches" with no offers; one that throws it is no failure.
        if (error.code === 'no_results') return { offers: [] };
        return { offers: [], error: error.code, ...(error.busy ? { busy: true } : {}) };
      }
      if (deadline.aborted) return { offers: [], error: 'timeout' };
      // Not the supplier's failure: ours. The search goes on without this window, and says so.
      this.logger.error(
        { err: error, supplier: plan.supplier.code },
        'search request failed on our side',
      );
      return { offers: [], error: 'unknown' };
    }
  }

  async #results(search: Search, cached: boolean, pageSize: number): Promise<SearchResults> {
    const offers = await this.store.page(search.id, 1, pageSize);
    return {
      kind: 'results',
      searchId: search.id,
      partial: search.partial,
      cached,
      searchedAt: search.createdAt.toISOString(),
      suppliers: search.supplierResults,
      total: search.resultCount,
      offers: offers.map(toOfferSummary),
    };
  }
}

/** How one supplier took part, for the answer and the stored search. */
function statusOf(
  plan: SupplierPlan,
  outcome: SupplierOutcome | undefined,
  offers: number,
): SearchSupplierStatus {
  const base = { supplier: plan.supplier.code, name: plan.supplier.name, offers };
  if (outcome === undefined) {
    return {
      ...base,
      outcome: 'not_searched',
      requests: 0,
      narrowed: false,
      error: null,
      busy: false,
      skipReason: plan.skipReason ?? 'request_cap',
    };
  }
  const failed = outcome.requests.filter((request) => request.error !== undefined);
  // The supplier's own failures first: a request that only waited for our slots blames nobody.
  const own = failed.filter((request) => request.busy !== true);
  const narrowed = outcome.requests.some((request) => request.narrowed);
  // A narrowed repeat answered for part of the range only: as partial as a failed window.
  const complete = failed.length === 0 && !narrowed;
  return {
    ...base,
    outcome: complete ? 'ok' : failed.length === outcome.requests.length ? 'failed' : 'partial',
    requests: outcome.requests.reduce((sum, request) => sum + request.requests, 0),
    narrowed,
    error: (own[0] ?? failed[0])?.error ?? null,
    busy: failed.length > 0 && own.length === 0,
    skipReason: null,
  };
}
```

Тест части 4 «tells a request that ran out of time in the queue for our own slots…» подменяет `SuppliersService` заглушкой с `list()` и `adapterFor()`; поиск теперь берёт поставщиков из `searchable()`, и заглушка отдаёт его (только Kompas с адаптером теста). Остальное в файле не меняется.

Замените содержимое `apps/api/test/search.int-spec.ts` целиком на:

```ts
import type { KgsRates, SearchQuery, SearchResponse, SearchResults } from '@amin/contracts';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { eq, inArray } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { Secret } from '../src/config/secret.js';
import type { Db } from '../src/db/client.js';
import { DATABASE } from '../src/db/database.module.js';
import { offers, searches, supplierDepartures, suppliers } from '../src/db/schema.js';
import { SearchCatalog } from '../src/search/search-catalog.js';
import { addDays } from '../src/search/search-plan.js';
import { SearchStore } from '../src/search/search-store.js';
import {
  type SearchLogger,
  SearchQueryError,
  SearchService,
} from '../src/search/search.service.js';
import type { SettingsService } from '../src/settings/settings.service.js';
import { SamoAdapter } from '../src/suppliers/samo/samo-adapter.js';
import { SAMO_TRANSPORT_DEFAULTS, SamoTransport } from '../src/suppliers/samo/samo-transport.js';
import { type SupplierState, SuppliersService } from '../src/suppliers/suppliers.service.js';
import { createTestApp } from './support/create-test-app.js';
import { FakeSamoServer, type FakeSamoRequest } from './support/fake-samo-server.js';
import {
  clearSearchCatalog,
  daysFromToday,
  pricesAnswer,
  type ScriptedPrice,
  seedSearchCatalog,
  type SearchSuppliers,
} from './support/search-catalog.js';

const KOMPAS_TOKEN = 'fake-samo-token-search-kompas';
const CRYSTAL_TOKEN = 'fake-samo-token-search-crystal';

/**
 * The values of the «Поиск» and «Бизнес» settings a search reads, unless a test says otherwise.
 * No cache: the tests of the cache turn it on, so no other test gets an earlier test's results.
 */
interface SearchSettings {
  'search.cacheMinutes': number;
  'search.maxRequestsPerSearch': number;
  'search.supplierConcurrency': number;
  'business.kgsRates': KgsRates;
}
const DEFAULTS: SearchSettings = {
  'search.cacheMinutes': 0,
  'search.maxRequestsPerSearch': 6,
  'search.supplierConcurrency': 2,
  'business.kgsRates': { USD: 87.5 },
};

const KOMPAS_HOTELS: ScriptedPrice[] = [
  { hotelKey: '1001', hotel: 'Kompas Five', price: 900, star: '*****' },
  { hotelKey: '1002', hotel: 'Kompas Four', price: 700, star: '****' },
];
const CRYSTAL_HOTELS: ScriptedPrice[] = [
  { hotelKey: '2001', hotel: 'Crystal Four', price: 800, star: '4*' },
  { hotelKey: '2002', hotel: 'Crystal Roubles', price: 60_000, currency: 'RUB', star: '4*' },
];

/**
 * The search with both suppliers on fake SAMO servers and their catalogs in the database. The
 * service is built here with settings of the test's choosing and a short deadline; the one the
 * application made is checked once, at the end.
 */
describe('SearchService', () => {
  let kompasFake: FakeSamoServer;
  let crystalFake: FakeSamoServer;
  let app: NestFastifyApplication;
  let db: Db;
  let ids: SearchSuppliers;
  const lines: { level: string; fields: Record<string, unknown>; message: string }[] = [];
  const logger: SearchLogger = {
    info: (fields, message) => lines.push({ level: 'info', fields, message }),
    warn: (fields, message) => lines.push({ level: 'warn', fields, message }),
    error: (fields, message) => lines.push({ level: 'error', fields, message }),
  };
  const searchIds: string[] = [];

  /** A service reading `settings` and waiting `deadlineMs` for the suppliers. */
  const serviceWith = (
    settings: Partial<SearchSettings> = {},
    deadlineMs = 5_000,
    supplierService: SuppliersService = app.get(SuppliersService),
  ) => {
    const values: SearchSettings = { ...DEFAULTS, ...settings };
    const stub = {
      get: (key: keyof SearchSettings) => Promise.resolve(values[key]),
    } as unknown as Pick<SettingsService, 'get'>;
    return new SearchService(
      supplierService,
      app.get(SearchCatalog),
      app.get(SearchStore),
      stub,
      logger,
      deadlineMs,
    );
  };

  const QUERY: SearchQuery = {
    departure: 'Бишкек',
    country: 'Турция',
    resorts: [],
    checkIn: { from: daysFromToday(30), to: daysFromToday(36) },
    nights: { from: 7, to: 10 },
    adults: 2,
    childrenAges: [5],
    meals: [],
    stars: [],
  };

  const search = async (
    query: Partial<SearchQuery> = {},
    settings: Partial<SearchSettings> = {},
    deadlineMs?: number,
  ): Promise<SearchResponse> => {
    const response = await serviceWith(settings, deadlineMs).search({ ...QUERY, ...query });
    if (response.kind === 'results') searchIds.push(response.searchId);
    return response;
  };
  const results = async (...args: Parameters<typeof search>): Promise<SearchResults> => {
    const response = await search(...args);
    if (response.kind !== 'results') throw new Error(`expected results, got ${response.kind}`);
    return response;
  };
  const priceRequests = (fake: FakeSamoServer): FakeSamoRequest[] =>
    fake.requests.filter((request) => request.action === 'SearchTour_PRICES');
  const answer = (fake: FakeSamoServer, hotels: ScriptedPrice[]) =>
    fake.reply('SearchTour_PRICES', (params) => pricesAnswer(params, hotels));

  beforeAll(async () => {
    kompasFake = await FakeSamoServer.start(KOMPAS_TOKEN);
    crystalFake = await FakeSamoServer.start(CRYSTAL_TOKEN);
    app = await createTestApp({
      env: {
        SUPPLIER_1_BASE_URL: kompasFake.baseUrl,
        SUPPLIER_1_API_TOKEN: KOMPAS_TOKEN,
        SUPPLIER_2_BASE_URL: crystalFake.baseUrl,
        SUPPLIER_2_API_TOKEN: CRYSTAL_TOKEN,
      },
    });
    db = app.get<Db>(DATABASE);
    const rows = await db.select().from(suppliers);
    ids = {
      kompas: rows.find((row) => row.code === 'kompas')!.id,
      crystalbay: rows.find((row) => row.code === 'crystalbay')!.id,
    };
    await seedSearchCatalog(db, ids);
  });

  afterEach(() => {
    kompasFake.reset();
    crystalFake.reset();
    lines.length = 0;
    answer(kompasFake, KOMPAS_HOTELS);
    answer(crystalFake, CRYSTAL_HOTELS);
  });

  afterAll(async () => {
    if (searchIds.length > 0) await db.delete(searches).where(inArray(searches.id, searchIds));
    await clearSearchCatalog(db, ids);
    await app.close();
    await kompasFake.close();
    await crystalFake.close();
  });

  // The scripted answers of the first test; afterEach sets them for every later one.
  beforeAll(() => {
    answer(kompasFake, KOMPAS_HOTELS);
    answer(crystalFake, CRYSTAL_HOTELS);
  });

  it('asks both suppliers and gives their offers together, cheapest in som first', async () => {
    const found = await results();

    expect(found).toMatchObject({ kind: 'results', partial: false, cached: false, total: 4 });
    expect(found.offers.map((offer) => [offer.supplier, offer.hotel, offer.priceKgs])).toEqual([
      ['kompas', 'Kompas Four', 61_250],
      ['crystalbay', 'Crystal Four', 70_000],
      ['kompas', 'Kompas Five', 78_750],
      // No som rate for roubles: kept, after every offer that has a som price.
      ['crystalbay', 'Crystal Roubles', null],
    ]);
    expect(found.offers[0]).toMatchObject({
      price: 700,
      currency: 'USD',
      kgsRate: 87.5,
      checkIn: QUERY.checkIn.from,
      nights: 7,
      adults: 2,
      childrenAges: [5],
      stars: 4,
      hotelAvailability: 'yes',
      flightThere: 'yes',
      flightBack: 'yes',
    });
    expect(found.suppliers).toEqual([
      {
        supplier: 'kompas',
        name: 'Kompas',
        outcome: 'ok',
        requests: 1,
        offers: 2,
        narrowed: false,
        error: null,
        busy: false,
        skipReason: null,
      },
      {
        supplier: 'crystalbay',
        name: 'Crystal Bay',
        outcome: 'ok',
        requests: 1,
        offers: 2,
        narrowed: false,
        error: null,
        busy: false,
        skipReason: null,
      },
    ]);
    // Each supplier is asked with its own ids for the city and the country.
    expect(priceRequests(kompasFake).map((request) => request.params)).toEqual([
      expect.objectContaining({
        TOWNFROMINC: '1',
        STATEINC: '6',
        CHECKIN_BEG: QUERY.checkIn.from.replaceAll('-', ''),
        CHECKIN_END: QUERY.checkIn.to.replaceAll('-', ''),
        NIGHTS_FROM: '7',
        NIGHTS_TILL: '10',
        ADULT: '2',
        CHILD: '1',
        AGES: '5',
      }),
    ]);
    expect(priceRequests(crystalFake).map((request) => request.params)).toEqual([
      expect.objectContaining({ TOWNFROMINC: '7', STATEINC: '60' }),
    ]);
    expect(lines).toContainEqual({
      level: 'warn',
      fields: { currencies: ['RUB'] },
      message: 'no som rate for a currency of the offers: they are kept without a som price',
    });
  });

  it('stores the search with every offer, in the order of the results', async () => {
    const found = await results({ checkIn: { from: daysFromToday(31), to: daysFromToday(37) } });

    const [stored] = await db.select().from(searches).where(eq(searches.id, found.searchId));
    expect(stored).toMatchObject({
      partial: false,
      resultCount: 4,
      supplierResults: found.suppliers,
    });
    const rows = await db
      .select({ rank: offers.rank, hotel: offers.hotelName, raw: offers.raw })
      .from(offers)
      .where(eq(offers.searchId, found.searchId))
      .orderBy(offers.rank);
    expect(rows.map((row) => [row.rank, row.hotel])).toEqual([
      [1, 'Kompas Four'],
      [2, 'Crystal Four'],
      [3, 'Kompas Five'],
      [4, 'Crystal Roubles'],
    ]);
    expect(rows[0]!.raw).toMatchObject({ tour: 'Antalya for online', placement: 'SNGL' });
    expect(lines.find((line) => line.message === 'search done')?.fields).toMatchObject({
      searchId: found.searchId,
      partial: false,
      offers: 4,
    });
  });

  it('gives the results of the same request again from the cache, without asking anybody', async () => {
    const query = { checkIn: { from: daysFromToday(32), to: daysFromToday(38) } };
    const cache = { 'search.cacheMinutes': 5 };
    const first = await results(query, cache);
    kompasFake.reset();
    crystalFake.reset();

    const again = await results(
      { ...query, departure: ' бишкек ', country: 'ТУРЦИЯ', childrenAges: [5] },
      cache,
    );

    expect(again).toEqual({ ...first, cached: true });
    expect(kompasFake.requests).toEqual([]);
    expect(crystalFake.requests).toEqual([]);
  });

  it('searches again when the cache is off', async () => {
    const query = { checkIn: { from: daysFromToday(33), to: daysFromToday(39) } };
    const first = await results(query, { 'search.cacheMinutes': 5 });

    const again = await results(query, { 'search.cacheMinutes': 0 });

    expect(again.searchId).not.toBe(first.searchId);
    expect(again.cached).toBe(false);
    expect(priceRequests(kompasFake)).toHaveLength(2);
  });

  describe('a name no supplier knows', () => {
    it('answers with the departure cities, asking nobody', async () => {
      expect(await search({ departure: 'Алматы' })).toEqual({
        kind: 'unknown',
        field: 'departure',
        values: ['Алматы'],
        // Each city once; Almaty of Kompas is inactive.
        options: ['Бишкек', 'Ош'],
      });
      expect(kompasFake.requests).toEqual([]);
      expect(crystalFake.requests).toEqual([]);
    });

    it('answers with the countries sold from the departure city', async () => {
      expect(await search({ departure: 'Osh', country: 'Египет' })).toEqual({
        kind: 'unknown',
        field: 'country',
        values: ['Египет'],
        // From Osh, Kompas sells Turkey only: its route to Egypt is inactive.
        options: ['Турция'],
      });
    });

    it('answers with the resorts of the country', async () => {
      expect(await search({ resorts: ['Кемер', 'Сиде'] })).toEqual({
        kind: 'unknown',
        field: 'resorts',
        values: ['Сиде'],
        options: ['Анталья', 'Кемер'],
      });
    });

    it('answers with the meal groups', async () => {
      expect(await search({ meals: ['BB'] })).toEqual({
        kind: 'unknown',
        field: 'meals',
        values: ['BB'],
        options: ['AI', 'UAI'],
      });
      expect(kompasFake.requests).toEqual([]);
    });
  });

  it('asks only the suppliers that sell the country from the city', async () => {
    const found = await results({ country: 'Egypt' });

    expect(found.suppliers.map((status) => status.supplier)).toEqual(['kompas']);
    expect(priceRequests(kompasFake)[0]!.params).toMatchObject({ TOWNFROMINC: '1', STATEINC: '5' });
    expect(crystalFake.requests).toEqual([]);
  });

  it('leaves out a supplier that has none of the resorts asked for', async () => {
    const found = await results({ resorts: ['Kemer'] });

    expect(found.partial).toBe(false);
    expect(found.suppliers[1]).toMatchObject({
      supplier: 'crystalbay',
      outcome: 'not_searched',
      requests: 0,
      skipReason: 'resorts',
    });
    expect(priceRequests(kompasFake)[0]!.params).toMatchObject({ TOWNS: '51' });
    expect(crystalFake.requests).toEqual([]);
  });

  it('asks for the meal groups by each supplier’s ids', async () => {
    await results({ meals: ['ai'] });

    expect(priceRequests(kompasFake)[0]!.params).toMatchObject({ MEALS: '126' });
    expect(priceRequests(crystalFake)[0]!.params).toMatchObject({ MEALS: '1' });
  });

  it('asks for the stars by the category groups of the catalog and keeps only those stars', async () => {
    const found = await results({ stars: [5] });

    expect(priceRequests(kompasFake)[0]!.params).toMatchObject({ STARS: '5' });
    // Crystal Bay has no five-star hotel in its catalog: asked without STARS, its answer checked.
    expect(priceRequests(crystalFake)[0]!.params).not.toHaveProperty('STARS');
    expect(found.offers.map((offer) => offer.hotel)).toEqual(['Kompas Five']);
  });

  it('drops the offers that cannot be sold and those over the budget', async () => {
    answer(kompasFake, [
      { hotelKey: '1', hotel: 'Stopped', price: 100, fields: { stopSale: '1' } },
      { hotelKey: '2', hotel: 'No rooms', price: 110, fields: { hotelAvailability: 'YNYY' } },
      {
        hotelKey: '3',
        hotel: 'No seats back',
        price: 120,
        fields: { freights: { econom: { in: 'Y', out: 'N' } } },
      },
      { hotelKey: '4', hotel: 'On request', price: 130, fields: { hotelAvailability: 'RRRR' } },
      { hotelKey: '5', hotel: 'Too dear', price: 2_000 },
    ]);

    // 70 000 som: Crystal Four (800 USD) is one som over it.
    const found = await results({ budget: { max: 69_999, currency: 'KGS' } });

    expect(found.offers.map((offer) => offer.hotel)).toEqual(['On request', 'Crystal Roubles']);
    expect(found.offers[0]!.hotelAvailability).toBe('request');
    expect(found.suppliers.map((status) => status.offers)).toEqual([1, 1]);
  });

  it('splits the dates into windows, as many as the limit of requests and the slots allow', async () => {
    const from = daysFromToday(40);

    await results(
      { checkIn: { from, to: addDays(from, 14) } },
      { 'search.supplierConcurrency': 3 },
    );

    const windows = priceRequests(kompasFake).map((request) => [
      request.params['CHECKIN_BEG'],
      request.params['CHECKIN_END'],
    ]);
    const plain = (days: number) => addDays(from, days).replaceAll('-', '');
    expect(windows.sort()).toEqual([
      [plain(0), plain(4)],
      [plain(5), plain(9)],
      [plain(10), plain(14)],
    ]);
    expect(priceRequests(crystalFake)).toHaveLength(3);
  });

  it('gives a supplier no more windows than it takes requests at a time', async () => {
    const from = daysFromToday(60);

    await results({ checkIn: { from, to: addDays(from, 14) } });

    const windows = priceRequests(kompasFake).map((request) => [
      request.params['CHECKIN_BEG'],
      request.params['CHECKIN_END'],
    ]);
    const plain = (days: number) => addDays(from, days).replaceAll('-', '');
    // Two at a time: two windows of eight and seven days, none of them waiting for a slot.
    expect(windows.sort()).toEqual([
      [plain(0), plain(7)],
      [plain(8), plain(14)],
    ]);
  });

  it('marks the results partial when a supplier does not answer in time, and keeps the others', async () => {
    crystalFake.reply('SearchTour_PRICES', { delayMs: 1_500 });

    const found = await results({}, {}, 500);

    expect(found.partial).toBe(true);
    expect(found.suppliers[1]).toMatchObject({ outcome: 'failed', error: 'timeout', offers: 0 });
    expect(found.offers.map((offer) => offer.supplier)).toEqual(['kompas', 'kompas']);
  });

  it('tells a request that ran out of time in the queue for our own slots from a supplier that did not answer', async () => {
    // Kompas only, one request at a time, 1 s per request; each answer takes 600 ms. Two searches
    // at once: one is answered in time; the other waits 600 ms for the slot, so the supplier gets
    // only 400 ms of its second: the time ran out on our side, not the supplier's.
    const real = app.get(SuppliersService);
    const kompas = new SamoAdapter(
      new SamoTransport({
        supplierCode: 'kompas',
        credentials: { baseUrl: kompasFake.baseUrl, token: new Secret(KOMPAS_TOKEN) },
        logger: { debug: () => undefined, warn: () => undefined },
        limits: () => ({ ...SAMO_TRANSPORT_DEFAULTS, timeoutMs: 1_000, maxConcurrency: 1 }),
      }),
    );
    const onlyKompas = {
      searchable: async () =>
        (await real.list())
          .filter((supplier: SupplierState) => supplier.code === 'kompas')
          .map((supplier: SupplierState) => ({ supplier, adapter: kompas })),
    } as unknown as SuppliersService;
    kompasFake.reply('SearchTour_PRICES', (params) => ({
      ...pricesAnswer(params, KOMPAS_HOTELS),
      delayMs: 600,
    }));
    const settings = { 'search.supplierConcurrency': 1, 'search.maxRequestsPerSearch': 1 };
    const both = await Promise.all(
      [0, 1].map(() => serviceWith(settings, 5_000, onlyKompas).search(QUERY)),
    );
    for (const one of both) if (one.kind === 'results') searchIds.push(one.searchId);

    const statuses = both.map((one) => (one.kind === 'results' ? one.suppliers : []));
    expect(statuses).toContainEqual([
      expect.objectContaining({ supplier: 'kompas', outcome: 'ok', error: null, busy: false }),
    ]);
    expect(statuses).toContainEqual([
      expect.objectContaining({
        supplier: 'kompas',
        outcome: 'failed',
        error: 'timeout',
        busy: true,
      }),
    ]);
  });

  it('never reuses partial results', async () => {
    const query = { checkIn: { from: daysFromToday(34), to: daysFromToday(40) } };
    const cache = { 'search.cacheMinutes': 5 };
    crystalFake.reply('SearchTour_PRICES', { status: 503, raw: 'Service Unavailable' });
    const first = await results(query, cache);

    const again = await results(query, cache);

    expect(first.partial).toBe(true);
    expect(again.searchId).not.toBe(first.searchId);
    expect(priceRequests(kompasFake)).toHaveLength(2);
  });

  it('leaves out a supplier that refuses our token', async () => {
    crystalFake.reply('SearchTour_PRICES', {
      status: 403,
      json: { error: 'apiKey provided, but invalid, blacklisted address (192.0.2.7)' },
    });

    const found = await results();

    expect(found.partial).toBe(true);
    expect(found.suppliers[1]).toMatchObject({ outcome: 'failed', error: 'auth' });
    expect(found.total).toBe(2);
  });

  it('takes a supplier with no prices as an answer, not a failure', async () => {
    crystalFake.reply('SearchTour_PRICES', { samoError: 2, message: 'цен не найдено' });

    const found = await results();

    expect(found.partial).toBe(false);
    expect(found.suppliers[1]).toMatchObject({ outcome: 'ok', offers: 0, error: null });
  });

  describe('a range a supplier refuses as too wide', () => {
    /** Kompas refuses more than `days` departure dates with SAMO error 101. */
    const refuseWiderThan = (days: number) =>
      kompasFake.reply('SearchTour_PRICES', (params) => {
        const from = params['CHECKIN_BEG']!;
        const to = params['CHECKIN_END']!;
        const span = (Date.parse(iso(to)) - Date.parse(iso(from))) / 86_400_000 + 1;
        return span > days
          ? { samoError: 101, message: 'уменьшите интервал дат' }
          : pricesAnswer(params, KOMPAS_HOTELS);
      });
    const iso = (plain: string) => `${plain.slice(0, 4)}-${plain.slice(4, 6)}-${plain.slice(6, 8)}`;

    it('is asked once more, narrower', async () => {
      refuseWiderThan(4);

      const found = await results();

      // Part of the dates and nights was not searched: partial, and so never reused by the cache.
      expect(found.partial).toBe(true);
      expect(found.suppliers[0]).toMatchObject({
        outcome: 'partial',
        requests: 2,
        narrowed: true,
        offers: 2,
        error: null,
      });
      expect(priceRequests(kompasFake).map((request) => request.params)).toEqual([
        expect.objectContaining({
          CHECKIN_END: QUERY.checkIn.to.replaceAll('-', ''),
          NIGHTS_TILL: '10',
        }),
        expect.objectContaining({
          CHECKIN_BEG: QUERY.checkIn.from.replaceAll('-', ''),
          CHECKIN_END: addDays(QUERY.checkIn.from, 3).replaceAll('-', ''),
          NIGHTS_FROM: '7',
          NIGHTS_TILL: '8',
        }),
      ]);
    });

    it('fails the supplier when the narrower range is refused too', async () => {
      refuseWiderThan(2);

      const found = await results();

      expect(found.partial).toBe(true);
      expect(found.suppliers[0]).toMatchObject({
        outcome: 'failed',
        requests: 2,
        error: 'narrow_range',
      });
      expect(priceRequests(kompasFake)).toHaveLength(2);
    });

    it('is not asked again when the limit of requests has no room left', async () => {
      refuseWiderThan(4);

      const found = await results({}, { 'search.maxRequestsPerSearch': 2 });

      expect(found.suppliers[0]).toMatchObject({ outcome: 'failed', requests: 1, narrowed: false });
      expect(priceRequests(kompasFake)).toHaveLength(1);
    });
  });

  it('asks only as many suppliers as the limit of requests allows', async () => {
    const found = await results({}, { 'search.maxRequestsPerSearch': 1 });

    expect(found.partial).toBe(true);
    expect(found.suppliers[1]).toMatchObject({
      supplier: 'crystalbay',
      outcome: 'not_searched',
      skipReason: 'request_cap',
    });
    expect(crystalFake.requests).toEqual([]);
  });

  it('refuses dates that have passed, asking nobody', async () => {
    const error = await serviceWith()
      .search({ ...QUERY, checkIn: { from: daysFromToday(-1), to: daysFromToday(3) } })
      .then(
        () => undefined,
        (reason: unknown) => reason,
      );

    expect(error).toBeInstanceOf(SearchQueryError);
    expect((error as SearchQueryError).issues).toEqual([
      { path: ['checkIn', 'from'], code: 'too_small', message: 'The first date has passed' },
    ]);
    expect(kompasFake.requests).toEqual([]);
  });

  it('refuses a first date more than 18 months ahead', async () => {
    const error = await serviceWith()
      .search({ ...QUERY, checkIn: { from: daysFromToday(549), to: daysFromToday(550) } })
      .then(
        () => undefined,
        (reason: unknown) => reason,
      );

    expect((error as SearchQueryError).issues).toEqual([
      {
        path: ['checkIn', 'from'],
        code: 'too_big',
        message: 'The first date is more than 18 months ahead',
      },
    ]);
    expect(kompasFake.requests).toEqual([]);
  });

  describe('when nobody can be searched', () => {
    const both = () => [ids.kompas, ids.crystalbay];

    it('says so when no supplier is switched on, instead of calling the city unknown', async () => {
      await db.update(suppliers).set({ enabled: false }).where(inArray(suppliers.id, both()));
      try {
        expect(await search()).toEqual({ kind: 'unavailable', reason: 'no_suppliers' });
      } finally {
        await db.update(suppliers).set({ enabled: true }).where(inArray(suppliers.id, both()));
      }
      expect(kompasFake.requests).toEqual([]);
    });

    it('says so when the catalogs have no departure city yet', async () => {
      await db
        .update(supplierDepartures)
        .set({ active: false })
        .where(inArray(supplierDepartures.supplierId, both()));
      try {
        expect(await search()).toEqual({ kind: 'unavailable', reason: 'no_catalog' });
      } finally {
        await seedSearchCatalog(db, ids);
      }
    });
  });

  it('pages the stored offers, and finds no page of an unknown search', async () => {
    const found = await results({ checkIn: { from: daysFromToday(35), to: daysFromToday(41) } });
    const service = serviceWith();

    expect(await service.offersPage(found.searchId, 1)).toEqual({
      searchId: found.searchId,
      page: 1,
      pageSize: 50,
      total: 4,
      offers: found.offers,
    });
    expect((await service.offersPage(found.searchId, 2))?.offers).toEqual([]);
    expect(await service.offersPage('0199a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b', 1)).toBeUndefined();
  });

  it('is what the application searches with, reading the settings', async () => {
    const response = await app
      .get(SearchService)
      .search({ ...QUERY, checkIn: { from: daysFromToday(42), to: daysFromToday(48) } });

    expect(response.kind).toBe('results');
    if (response.kind !== 'results') return;
    searchIds.push(response.searchId);
    // No som rates in the settings of this run: no som prices.
    expect(response.offers.map((offer) => offer.priceKgs)).toEqual([null, null, null, null]);
    expect(response.total).toBe(4);
  });
});
```

Создайте `apps/api/src/search/search-options.ts`:

```ts
import type { SearchOptionsQuery, SearchOptionsResponse } from '@amin/contracts';
import { Injectable } from '@nestjs/common';
import { and, eq, inArray, or, sql } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import { InjectDb } from '../db/database.module.js';
import {
  supplierCountries,
  supplierDepartures,
  supplierHotels,
  supplierMeals,
  supplierResorts,
  supplierRoutes,
} from '../db/schema.js';
import { SuppliersService } from '../suppliers/suppliers.service.js';
import { distinctNames } from './search-names.js';
import { normalizeName } from './search-plan.js';
import { starsOf } from './search-results.js';

/**
 * How long the lists of one form state are reused: the catalog changes once a day, and a form
 * asks for them at every choice of a city or a country. A supplier switched on or off changes the
 * key (the searchable suppliers are part of it), so it shows at once.
 */
export const SEARCH_OPTIONS_CACHE_MS = 60_000;
/** Form states kept at most; the oldest goes first. Cities × countries: a few hundred at most. */
export const SEARCH_OPTIONS_CACHE_ENTRIES = 500;
/**
 * Catalog rows read for one list at most. Far above any real list (departure cities and meal
 * groups are dozens, the resorts of a country hundreds), it only bounds a broken catalog.
 */
export const SEARCH_OPTIONS_MAX_ROWS = 5_000;

const NOTHING: Omit<SearchOptionsResponse, 'unavailable'> = {
  departures: [],
  countries: [],
  resorts: [],
  meals: [],
  stars: [],
};

/** A catalog row with its names and the supplier it belongs to. */
interface NamedRow {
  supplierId: string;
  externalId: string;
  name: string;
  latinName: string | null;
}

const isNamed = (row: NamedRow, name: string): boolean =>
  normalizeName(row.name) === name ||
  (row.latinName !== null && normalizeName(row.latinName) === name);

/** A supplier's country: the pair the resorts and hotels of the country are read by. */
interface SupplierCountry {
  supplierId: string;
  countryId: string;
}

/**
 * The lists of the search form (`GET /api/search/options`), from the catalogs of the suppliers the
 * search would ask (SuppliersService.searchable): departure cities; the countries sold from the
 * chosen city (active routes to active countries); the resorts and the stars of the active hotels
 * of the chosen country; the meal groups. Names are matched as the search matches them
 * (normalizeName, Russian or Latin) and merged across suppliers by distinctNames, so a name of the
 * lists is one the search understands. Every read is by an index of the catalog, of active rows by
 * the condition `active` written out, and bounded (SEARCH_OPTIONS_MAX_ROWS); the lists of a form
 * state are kept SEARCH_OPTIONS_CACHE_MS in this process.
 */
@Injectable()
export class SearchOptionsService {
  readonly #cache = new Map<string, { expires: number; options: Promise<SearchOptionsResponse> }>();

  constructor(
    @InjectDb() private readonly db: Db,
    private readonly suppliers: SuppliersService,
  ) {}

  async options(query: SearchOptionsQuery): Promise<SearchOptionsResponse> {
    const ids = (await this.suppliers.searchable()).map(({ supplier }) => supplier.id);
    const departure = query.departure === undefined ? '' : normalizeName(query.departure);
    const country = query.country === undefined ? '' : normalizeName(query.country);
    const key = JSON.stringify([ids, departure, country]);
    const now = Date.now();
    const cached = this.#cache.get(key);
    if (cached !== undefined && cached.expires > now) return cached.options;

    const options = this.#read(ids, departure, country);
    this.#cache.delete(key);
    this.#cache.set(key, { expires: now + SEARCH_OPTIONS_CACHE_MS, options });
    for (const [oldest] of this.#cache) {
      if (this.#cache.size <= SEARCH_OPTIONS_CACHE_ENTRIES) break;
      this.#cache.delete(oldest);
    }
    // A failed read is not kept: the next request reads again.
    options.catch(() => {
      if (this.#cache.get(key)?.options === options) this.#cache.delete(key);
    });
    return options;
  }

  /** The lists for normalized names (empty: not chosen), from the catalogs of `ids`. */
  async #read(ids: string[], departure: string, country: string): Promise<SearchOptionsResponse> {
    if (ids.length === 0) return { ...NOTHING, unavailable: 'no_suppliers' };
    const [departures, meals] = await Promise.all([
      this.db
        .select({
          supplierId: supplierDepartures.supplierId,
          externalId: supplierDepartures.externalId,
          name: supplierDepartures.name,
          latinName: supplierDepartures.latinName,
        })
        .from(supplierDepartures)
        .where(and(inArray(supplierDepartures.supplierId, ids), sql`${supplierDepartures.active}`))
        .limit(SEARCH_OPTIONS_MAX_ROWS),
      this.db
        .select({ supplierId: supplierMeals.supplierId, name: supplierMeals.name })
        .from(supplierMeals)
        .where(and(inArray(supplierMeals.supplierId, ids), sql`${supplierMeals.active}`))
        .limit(SEARCH_OPTIONS_MAX_ROWS),
    ]);
    if (departures.length === 0) return { ...NOTHING, unavailable: 'no_catalog' };
    const options: SearchOptionsResponse = {
      ...NOTHING,
      departures: distinctNames(departures, ids),
      meals: distinctNames(meals, ids),
      unavailable: null,
    };
    if (departure === '') return options;

    const sold = await this.#countriesFrom(departures.filter((row) => isNamed(row, departure)));
    options.countries = distinctNames(sold, ids);
    if (country === '') return options;

    const chosen: SupplierCountry[] = sold
      .filter((row) => isNamed(row, country))
      .map((row) => ({ supplierId: row.supplierId, countryId: row.externalId }));
    if (chosen.length === 0) return options;
    const [resorts, stars] = await Promise.all([this.#resorts(chosen), this.#stars(chosen)]);
    options.resorts = distinctNames(resorts, ids);
    options.stars = stars;
    return options;
  }

  /** The active countries of active routes from these departure cities. */
  async #countriesFrom(fromHere: readonly NamedRow[]): Promise<NamedRow[]> {
    if (fromHere.length === 0) return [];
    const routes = await this.db
      .select({
        supplierId: supplierRoutes.supplierId,
        departureId: supplierRoutes.departureExternalId,
        externalId: supplierCountries.externalId,
        name: supplierCountries.name,
        latinName: supplierCountries.latinName,
      })
      .from(supplierRoutes)
      .innerJoin(
        supplierCountries,
        and(
          eq(supplierCountries.supplierId, supplierRoutes.supplierId),
          eq(supplierCountries.externalId, supplierRoutes.countryExternalId),
          sql`${supplierCountries.active}`,
        ),
      )
      .where(
        and(
          inArray(supplierRoutes.supplierId, [...new Set(fromHere.map((row) => row.supplierId))]),
          inArray(supplierRoutes.departureExternalId, [
            ...new Set(fromHere.map((row) => row.externalId)),
          ]),
          sql`${supplierRoutes.active}`,
        ),
      )
      .limit(SEARCH_OPTIONS_MAX_ROWS);
    // The query matches city ids across suppliers; a route counts only with its own supplier's city.
    return routes.filter((route) =>
      fromHere.some(
        (row) => row.supplierId === route.supplierId && row.externalId === route.departureId,
      ),
    );
  }

  async #resorts(chosen: readonly SupplierCountry[]) {
    return this.db
      .select({ supplierId: supplierResorts.supplierId, name: supplierResorts.name })
      .from(supplierResorts)
      .where(
        and(
          or(
            ...chosen.map((one) =>
              and(
                eq(supplierResorts.supplierId, one.supplierId),
                eq(supplierResorts.countryExternalId, one.countryId),
              ),
            ),
          ),
          sql`${supplierResorts.active}`,
        ),
      )
      .limit(SEARCH_OPTIONS_MAX_ROWS);
  }

  /** The stars (1 to 5) of the categories of the active hotels; a category without a number counts not. */
  async #stars(chosen: readonly SupplierCountry[]): Promise<number[]> {
    const rows = await this.db
      .selectDistinct({ stars: supplierHotels.stars })
      .from(supplierHotels)
      .where(
        and(
          or(
            ...chosen.map((one) =>
              and(
                eq(supplierHotels.supplierId, one.supplierId),
                eq(supplierHotels.countryExternalId, one.countryId),
              ),
            ),
          ),
          sql`${supplierHotels.active}`,
        ),
      )
      .limit(SEARCH_OPTIONS_MAX_ROWS);
    const stars = new Set<number>();
    for (const row of rows) {
      const value = starsOf(row.stars ?? undefined);
      if (value !== null) stars.add(value);
    }
    return [...stars].sort((one, other) => one - other);
  }
}
```

Создайте `apps/api/src/search/search-options.controller.ts`:

```ts
import {
  type SearchOptionsQuery,
  SearchOptionsQuerySchema,
  type SearchOptionsResponse,
} from '@amin/contracts';
import { Controller, Get, Query } from '@nestjs/common';
import { Roles } from '../auth/auth.decorators.js';
import { ZodValidationPipe } from '../http/zod-validation.pipe.js';
import { SearchOptionsService } from './search-options.js';

/** The lists of the «Поиск туров» form: whoever may search (spec, section 9). */
@Controller('search')
@Roles('manager', 'admin')
export class SearchOptionsController {
  constructor(private readonly options: SearchOptionsService) {}

  /** `?departure=…&country=…`: the lists for the city and the country chosen so far. */
  @Get('options')
  list(
    @Query(new ZodValidationPipe(SearchOptionsQuerySchema)) query: SearchOptionsQuery,
  ): Promise<SearchOptionsResponse> {
    return this.options.options(query);
  }
}
```

Замените содержимое `apps/api/src/search/search.module.ts` целиком на:

```ts
import { Module } from '@nestjs/common';
import { SuppliersModule } from '../suppliers/suppliers.module.js';
import { OfferRecheck } from './offer-recheck.service.js';
import { SearchCatalog } from './search-catalog.js';
import { SearchOptionsController } from './search-options.controller.js';
import { SearchOptionsService } from './search-options.js';
import { SearchStore } from './search-store.js';
import { SearchController } from './search.controller.js';
import { SEARCH_DEADLINE, SEARCH_DEADLINE_MS, SearchService } from './search.service.js';

/**
 * The search of tours, the recheck of a price and the lists of the search form, with their routes:
 * the web role's (the «Поиск туров» section); the AI of stage 4 uses the same services from the
 * worker.
 */
@Module({
  imports: [SuppliersModule],
  controllers: [SearchController, SearchOptionsController],
  providers: [
    SearchCatalog,
    SearchStore,
    SearchService,
    OfferRecheck,
    SearchOptionsService,
    { provide: SEARCH_DEADLINE, useValue: SEARCH_DEADLINE_MS },
  ],
  exports: [SearchService, SearchStore, OfferRecheck],
})
export class SearchModule {}
```

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `pnpm test`

Expected: PASS. `Test Files  92 passed (92)` и `Tests  1359 passed (1359)`. Тесты поиска части 4 (`search.int-spec.ts` с новой заглушкой, `search-api.int-spec.ts`) проходят: поставщики и варианты `unknown` те же.

- [ ] **Step 5: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Test Files  92 passed (92)` и `Tests  1359 passed (1359)`.

- [ ] **Step 6: Коммит**

```bash
git add apps/api/src apps/api/test
git commit -m "feat(search): the lists of the search form from the suppliers' catalogs" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Run: `git status --short`

Expected: пустой вывод.

### Task 5: Разделы по требованию и раздел «Поставщики»

Разделы админки грузятся отдельными файлами, и раздел, который не загрузился или упал, показывает сообщение вместо пустой страницы; новый раздел «Поставщики» для администратора.

**Files:**
- Create: `apps/admin/src/api/suppliers.ts`
- Create: `apps/admin/src/suppliers/use-suppliers.ts`, `apps/admin/src/suppliers/suppliers-error.ts`, `apps/admin/src/suppliers/supplier-text.ts`, `apps/admin/src/suppliers/commission-dialog.tsx`
- Create: `apps/admin/src/pages/suppliers-page.tsx`, `apps/admin/src/layout/section-boundary.tsx`
- Modify: `apps/admin/src/app.tsx` (весь файл: разделы через `lazySection`, маршрут `/suppliers`), `apps/admin/src/layout/app-layout.tsx` (весь файл: `Suspense` и `SectionBoundary`, пункт меню), `apps/admin/src/i18n/ru.ts` (весь файл: `app.updated`, `app.sectionFailed`, `app.reload`, `layout.suppliers`, `suppliers`), `apps/admin/src/format.ts` (весь файл: `formatDay`, `formatDecimal`, `parseDecimal`), `apps/admin/vite.config.ts` (весь файл: комментарий о сборке)
- Test: `apps/admin/src/suppliers/supplier-text.spec.ts`, `apps/admin/src/pages/suppliers-page.spec.tsx`, `apps/admin/src/layout/section-boundary.spec.tsx`, `apps/admin/src/format.spec.ts` (весь файл)

**Interfaces:**
- Consumes (Tasks 1, 3; этап 1, часть 3): `SupplierView`, `SupplierListResponseSchema`, `UpdateSupplierRequest`, `UpdateSupplierResponseSchema`, `SyncSupplierResponseSchema`, `CommissionPercentSchema`, `CatalogSyncJob`, `CatalogSyncSummary`, `CATALOG_SYNC_OUTCOMES`, `SuppliersErrorCode`; `apiRequest`, `isApiRequestError`, `errorMessage`, `RequireRole`, `formatDateTime`, `mockFetch`, `renderApp`, `MANAGER`.
- Produces: `SectionLoadError`, `lazySection(load)`, `SectionBoundary` (часть 6 пользуется ими для своего раздела); `listSuppliers`, `updateSupplier`, `syncSupplier`; `SUPPLIERS_KEY`, `SUPPLIERS_POLL_MS`, `useSuppliers`, `useUpdateSupplier`, `useSyncSupplier`; `suppliersErrorMessage`; `SupplierHealth`, `supplierHealth`, `catalogLines`, `syncStateText`, `syncResultText`; `CommissionDialog`; `SuppliersPage`; `formatDay`, `formatDecimal`, `parseDecimal`.

- [ ] **Step 1: Написать падающие тесты**

Замените содержимое `apps/admin/src/format.spec.ts` целиком на:

```ts
import { describe, expect, it } from 'vitest';
import { formatDate, formatDateTime, formatDay, formatDecimal, parseDecimal } from './format.js';

describe('formatDate', () => {
  it('shows the date in Bishkek, which may already be the next day', () => {
    expect(formatDate('2026-10-06T20:30:00Z')).toBe('7 октября 2026 г.');
    expect(formatDate('2026-10-06T17:59:00Z')).toBe('6 октября 2026 г.');
  });
});

describe('formatDateTime', () => {
  it('shows the date and time in Bishkek', () => {
    expect(formatDateTime('2026-10-06T20:30:00Z')).toBe('7 октября 2026 г. в 02:30');
    expect(formatDateTime('2026-10-07T05:05:00Z')).toBe('7 октября 2026 г. в 11:05');
  });
});

describe('formatDay', () => {
  it('shows a calendar date as it is, whatever the time zone', () => {
    expect(formatDay('2026-11-01')).toBe('1 нояб. 2026 г.');
    expect(formatDay('2026-12-31')).toBe('31 дек. 2026 г.');
  });
});

describe('formatDecimal', () => {
  it('groups thousands (with a no-break space) and keeps at most the decimals asked for', () => {
    expect(formatDecimal(1234.5)).toBe('1\u00a0234,5');
    expect(formatDecimal(52557.454)).toBe('52\u00a0557,45');
    expect(formatDecimal(7)).toBe('7');
    expect(formatDecimal(0.1727, 4)).toBe('0,1727');
  });
});

describe('parseDecimal', () => {
  it.each([
    ['7', 7],
    [' 7,5 ', 7.5],
    ['12.34', 12.34],
    ['', undefined],
    ['   ', undefined],
  ])('reads %j as %s', (text, value) => {
    expect(parseDecimal(text)).toBe(value);
  });

  it.each(['-1', '1e3', '7,', ',5', '1 000', 'семь'])('reads %j as not a number', (text) => {
    expect(parseDecimal(text)).toBeNaN();
  });
});
```

Создайте `apps/admin/src/suppliers/supplier-text.spec.ts`:

```ts
import { CATALOG_SYNC_OUTCOMES, type CatalogSyncSummary, type SupplierView } from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import { formatDateTime } from '../format.js';
import { createI18n } from '../i18n/i18n.js';
import { catalogLines, supplierHealth } from './supplier-text.js';

const i18n = createI18n();
const t = i18n.t;

const AT = '2026-10-07T22:01:00.000Z';
const HELD_NOTHING: CatalogSyncSummary['held'] = {
  all: false,
  countries: [],
  departures: [],
  routes: 0,
  resorts: 0,
  hotels: 0,
};
const SUPPLIER: SupplierView = {
  id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e01',
  code: 'kompas',
  name: 'Kompas',
  envIndex: 1,
  configured: true,
  enabled: true,
  commissionPercent: null,
  catalog: {
    lastSuccessAt: AT,
    lastAttemptAt: AT,
    outcome: 'ok',
    error: null,
    summary: {
      departures: 1,
      countries: 2,
      routes: 2,
      resorts: 4,
      meals: 2,
      hotels: 10,
      skipped: { resorts: 0, meals: 0, hotels: 0 },
      held: HELD_NOTHING,
    },
    job: null,
  },
};
const held = (value: Partial<CatalogSyncSummary['held']>): SupplierView => ({
  ...SUPPLIER,
  catalog: {
    ...SUPPLIER.catalog,
    summary: { ...SUPPLIER.catalog.summary!, held: { ...HELD_NOTHING, ...value } },
  },
});

describe('the texts of the «Поставщики» section', () => {
  it.each(CATALOG_SYNC_OUTCOMES)('names the outcome %s of a sync in Russian', (outcome) => {
    expect(i18n.exists(`suppliers.outcomes.${outcome}`)).toBe(true);
  });

  it('marks a supplier by its last sync: not working only when it refuses us', () => {
    const withOutcome = (outcome: SupplierView['catalog']['outcome']) => ({
      ...SUPPLIER,
      catalog: { ...SUPPLIER.catalog, outcome },
    });

    expect(supplierHealth(withOutcome('ok'))).toBe('working');
    expect(supplierHealth(withOutcome('auth'))).toBe('broken');
    expect(supplierHealth(withOutcome('timeout'))).toBe('failed');
    expect(supplierHealth(withOutcome(null))).toBe('empty');
  });

  it('shows a successful sync with what it saw, and no details', () => {
    expect(catalogLines({ ...SUPPLIER, catalog: { ...SUPPLIER.catalog, error: 'x' } }, t)).toEqual([
      `Обновлён ${formatDateTime(AT)}`,
      'Городов вылета: 1 · стран: 2 · курортов: 4 · питания: 2 · отелей: 10',
    ]);
  });

  it('says the whole catalog was held back, and nothing about its parts', () => {
    const lines = catalogLines(held({ all: true, countries: ['6'], departures: ['1'] }), t);

    expect(lines.at(-1)).toBe(
      'Поставщик прислал намного меньше прежнего: каталог оставлен как был. Если повторится при следующем обновлении, изменения примутся.',
    );
    expect(lines.some((line) => line.startsWith('Оставлены активными'))).toBe(false);
  });

  it('names at most five held countries or cities and how many more', () => {
    const lines = catalogLines(
      held({ departures: ['1', '2', '3', '4', '5', '6', '7'], routes: 12 }),
      t,
    );

    expect(lines.at(-1)).toBe(
      'Оставлены активными, хотя поставщик перестал их присылать, — направлений: 12; города вылета (номера у поставщика): 1, 2, 3, 4, 5 и ещё 2. Если повторится, изменения примутся.',
    );
  });
});
```

Создайте `apps/admin/src/pages/suppliers-page.spec.tsx`:

```tsx
import type { SupplierView } from '@amin/contracts';
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { formatDateTime } from '../format.js';
import { type FetchMock, mockFetch } from '../test/fetch-mock.js';
import { MANAGER, renderApp } from '../test/render-app.js';

/** A manager without the admin role. */
const STAFF = { ...MANAGER, id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d11', role: 'manager' } as const;

const SYNCED_AT = '2026-10-07T22:01:00.000Z';
const TRIED_AT = '2026-10-08T04:00:00.000Z';
const RETRY_AT = '2026-10-08T04:07:30.000Z';

const KOMPAS: SupplierView = {
  id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e01',
  code: 'kompas',
  name: 'Kompas',
  envIndex: 1,
  configured: true,
  enabled: true,
  commissionPercent: 7.5,
  catalog: {
    lastSuccessAt: SYNCED_AT,
    lastAttemptAt: SYNCED_AT,
    outcome: 'ok',
    error: 'kept 30 hotels and 2 resorts of countries 6 active: …',
    summary: {
      departures: 2,
      countries: 10,
      routes: 14,
      resorts: 120,
      meals: 8,
      hotels: 4000,
      skipped: { resorts: 0, meals: 0, hotels: 3 },
      held: { all: false, countries: ['6'], departures: [], routes: 0, resorts: 2, hotels: 30 },
    },
    job: null,
  },
};

const CRYSTAL: SupplierView = {
  id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e02',
  code: 'crystalbay',
  name: 'Crystal Bay',
  envIndex: 2,
  configured: false,
  enabled: true,
  commissionPercent: null,
  catalog: {
    lastSuccessAt: null,
    lastAttemptAt: null,
    outcome: null,
    error: null,
    summary: null,
    job: null,
  },
};

/** Kompas refused the token at the last attempt; its previous catalog is still there. */
const KOMPAS_REFUSED: SupplierView = {
  ...KOMPAS,
  catalog: {
    ...KOMPAS.catalog,
    lastAttemptAt: TRIED_AT,
    outcome: 'auth',
    error: 'supplier request SearchTour_TOWNFROMS failed: auth (HTTP 403)',
  },
};

const withJob = (
  supplier: SupplierView,
  job: NonNullable<SupplierView['catalog']['job']>,
): SupplierView => ({ ...supplier, catalog: { ...supplier.catalog, job } });

function signedInAdmin(list: SupplierView[] = [KOMPAS, CRYSTAL], unused: number[] = []): FetchMock {
  const api = mockFetch();
  api.on('GET', '/auth/me', { status: 200, body: MANAGER });
  api.on('GET', '/suppliers', { status: 200, body: { suppliers: list, unusedEnvIndexes: unused } });
  return api;
}

const table = () => screen.getByRole('table', { name: 'Поставщики' });
const supplierRow = (name: string) => within(table()).getByRole('row', { name: new RegExp(name) });
const requests = (api: FetchMock, route: string) =>
  api.calls().filter((call) => call.route === route);

describe('the «Поставщики» section', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('is in the menu of an administrator and shows each supplier with its state', async () => {
    signedInAdmin();
    const { user } = renderApp('/');

    await user.click(await screen.findByRole('link', { name: 'Поставщики' }));

    expect(await screen.findByRole('heading', { name: 'Поставщики' })).toBeInTheDocument();
    const kompas = supplierRow('Kompas');
    expect(within(kompas).getByText('Настроен')).toBeInTheDocument();
    expect(within(kompas).getByText('Включён')).toBeInTheDocument();
    expect(within(kompas).getByText('Работает')).toBeInTheDocument();
    expect(within(kompas).getByText(`Обновлён ${formatDateTime(SYNCED_AT)}`)).toBeInTheDocument();
    // The text matcher reads the no-break space of `4 000` as a plain one.
    expect(
      within(kompas).getByText(
        'Городов вылета: 2 · стран: 10 · курортов: 120 · питания: 8 · отелей: 4 000',
      ),
    ).toBeInTheDocument();
    expect(
      within(kompas).getByText(
        'Не прочитано строк ответа и пропущено — курортов: 0, питания: 0, отелей: 3',
      ),
    ).toBeInTheDocument();
    expect(
      within(kompas).getByText(
        'Оставлены активными, хотя поставщик перестал их присылать, — отелей: 30, курортов: 2; страны (номера у поставщика): 6. Если повторится, изменения примутся.',
      ),
    ).toBeInTheDocument();
    expect(within(kompas).getByText('7,5 %')).toBeInTheDocument();
    // A successful sync's sentence about what it held back is shown in Russian, not as is.
    expect(within(kompas).queryByText(/kept 30 hotels/)).toBeNull();

    const crystal = supplierRow('Crystal Bay');
    expect(within(crystal).getByText('Не настроен')).toBeInTheDocument();
    expect(
      within(crystal).getByText('Не заданы переменные SUPPLIER_2_BASE_URL и SUPPLIER_2_API_TOKEN'),
    ).toBeInTheDocument();
    expect(within(crystal).getByText('Каталог не загружен')).toBeInTheDocument();
    expect(within(crystal).getByText('Ещё не обновлялся')).toBeInTheDocument();
    expect(within(crystal).getByText('не задана')).toBeInTheDocument();
    expect(within(crystal).getByRole('button', { name: 'Обновить каталог' })).toBeDisabled();
  });

  it('marks a supplier that refuses us as not working, in Russian, with the details', async () => {
    signedInAdmin([KOMPAS_REFUSED, CRYSTAL]);
    renderApp('/suppliers');

    const kompas = await waitFor(() => supplierRow('Kompas'));

    expect(within(kompas).getByText('Не работает')).toBeInTheDocument();
    expect(
      within(kompas).getByText('Поставщик не пускает: не принят токен или IP сервера'),
    ).toBeInTheDocument();
    expect(
      within(kompas).getByText(`Последняя попытка ${formatDateTime(TRIED_AT)}`),
    ).toBeInTheDocument();
    expect(within(kompas).getByText(`Обновлён ${formatDateTime(SYNCED_AT)}`)).toBeInTheDocument();
    expect(
      within(kompas).getByText(
        'Подробности: supplier request SearchTour_TOWNFROMS failed: auth (HTTP 403)',
      ),
    ).toBeInTheDocument();
  });

  it('says which supplier variables nobody uses', async () => {
    signedInAdmin([KOMPAS, CRYSTAL], [3, 5]);
    renderApp('/suppliers');

    expect(
      await screen.findByText(
        'Заданы переменные SUPPLIER_3_*, SUPPLIER_5_*, но поставщика с таким номером нет: они не используются. Новый поставщик добавляется в коде.',
      ),
    ).toBeInTheDocument();
  });

  it('is neither in the menu nor open to a manager without the admin role', async () => {
    const api = mockFetch();
    api.on('GET', '/auth/me', { status: 200, body: STAFF });
    renderApp('/suppliers');

    expect(await screen.findByRole('heading', { name: 'Нет доступа' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Поставщики' })).not.toBeInTheDocument();
    expect(api.calls().some((call) => call.route.startsWith('GET /api/suppliers'))).toBe(false);
  });

  it('switches a supplier off and on', async () => {
    const api = signedInAdmin();
    api.on('PATCH', `/suppliers/${KOMPAS.id}`, {
      status: 200,
      body: { supplier: { ...KOMPAS, enabled: false } },
    });
    const { user } = renderApp('/suppliers');

    await user.click(
      within(await waitFor(() => supplierRow('Kompas'))).getByRole('button', {
        name: 'Отключить',
      }),
    );

    await waitFor(() => {
      expect(requests(api, `PATCH /api/suppliers/${KOMPAS.id}`)).toHaveLength(1);
    });
    expect(requests(api, `PATCH /api/suppliers/${KOMPAS.id}`)[0]?.body).toEqual({
      enabled: false,
    });
    // The list is asked for again: the server decides what is stored.
    await waitFor(() => {
      expect(requests(api, 'GET /api/suppliers')).toHaveLength(2);
    });
  });

  it('switches one supplier at a time', async () => {
    const api = signedInAdmin();
    let answer!: () => void;
    api.on(
      'PATCH',
      `/suppliers/${KOMPAS.id}`,
      () =>
        new Promise((resolve) => {
          answer = () =>
            resolve({ status: 200, body: { supplier: { ...KOMPAS, enabled: false } } });
        }),
    );
    const { user } = renderApp('/suppliers');
    const switchOff = (name: string) =>
      within(supplierRow(name)).getByRole('button', { name: 'Отключить' });

    await waitFor(() => supplierRow('Kompas'));
    await user.click(switchOff('Kompas'));

    await waitFor(() => {
      expect(switchOff('Crystal Bay')).toBeDisabled();
    });
    answer();
    await waitFor(() => {
      expect(switchOff('Crystal Bay')).toBeEnabled();
    });
    expect(requests(api, `PATCH /api/suppliers/${KOMPAS.id}`)).toHaveLength(1);
  });

  it('changes the commission only within its range, and clears it with an empty field', async () => {
    const api = signedInAdmin();
    api.on('PATCH', `/suppliers/${KOMPAS.id}`, {
      status: 200,
      body: { supplier: { ...KOMPAS, commissionPercent: 10.25 } },
    });
    const { user } = renderApp('/suppliers');
    await user.click(
      within(await waitFor(() => supplierRow('Kompas'))).getByRole('button', {
        name: 'Изменить комиссию',
      }),
    );
    const dialog = await screen.findByRole('dialog', { name: 'Комиссия: Kompas' });
    const field = within(dialog).getByRole('textbox', { name: 'Комиссия, %' });
    expect(field).toHaveValue('7,5');

    await user.clear(field);
    await user.type(field, '100,5');
    await user.click(within(dialog).getByRole('button', { name: 'Сохранить' }));

    expect(
      within(dialog).getByText('Число от 0 до 100, не больше двух знаков после запятой'),
    ).toBeInTheDocument();
    expect(requests(api, `PATCH /api/suppliers/${KOMPAS.id}`)).toHaveLength(0);

    await user.clear(field);
    await user.type(field, '10,25');
    await user.click(within(dialog).getByRole('button', { name: 'Сохранить' }));

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(requests(api, `PATCH /api/suppliers/${KOMPAS.id}`)[0]?.body).toEqual({
      commissionPercent: 10.25,
    });

    await user.click(
      within(supplierRow('Kompas')).getByRole('button', { name: 'Изменить комиссию' }),
    );
    const again = await screen.findByRole('dialog', { name: 'Комиссия: Kompas' });
    await user.clear(within(again).getByRole('textbox', { name: 'Комиссия, %' }));
    await user.click(within(again).getByRole('button', { name: 'Сохранить' }));

    await waitFor(() => {
      expect(requests(api, `PATCH /api/suppliers/${KOMPAS.id}`)).toHaveLength(2);
    });
    expect(requests(api, `PATCH /api/suppliers/${KOMPAS.id}`)[1]?.body).toEqual({
      commissionPercent: null,
    });
  });

  it('asks for a catalog sync and says it is queued', async () => {
    const api = signedInAdmin();
    const queued = withJob(KOMPAS, { state: 'queued', requestedAt: TRIED_AT, retryAt: null });
    api.on('POST', `/suppliers/${KOMPAS.id}/sync`, {
      status: 200,
      body: { queued: true, supplier: queued },
    });
    const { user } = renderApp('/suppliers');
    const kompas = await waitFor(() => supplierRow('Kompas'));
    api.on('GET', '/suppliers', {
      status: 200,
      body: { suppliers: [queued, CRYSTAL], unusedEnvIndexes: [] },
    });

    await user.click(within(kompas).getByRole('button', { name: 'Обновить каталог' }));

    expect(
      await screen.findByText('Обновление каталога «Kompas» поставлено в очередь.'),
    ).toBeInTheDocument();
    expect(
      await within(supplierRow('Kompas')).findByText(`В очереди с ${formatDateTime(TRIED_AT)}`),
    ).toBeInTheDocument();
  });

  it.each([
    [
      'running',
      { state: 'running' as const, requestedAt: TRIED_AT, retryAt: null },
      'Каталог «Kompas» уже обновляется.',
      `Обновляется (запрошено ${formatDateTime(TRIED_AT)})`,
    ],
    [
      'waiting for a retry',
      { state: 'waiting_retry' as const, requestedAt: TRIED_AT, retryAt: RETRY_AT },
      `Обновление каталога «Kompas» уже идёт: попытка не удалась, следующая — ${formatDateTime(RETRY_AT)}.`,
      `Попытка не удалась, следующая — ${formatDateTime(RETRY_AT)}`,
    ],
  ])('says that a sync is already %s, and until when', async (_name, job, answer, state) => {
    const pending = withJob(KOMPAS, job);
    const api = signedInAdmin([pending, CRYSTAL]);
    api.on('POST', `/suppliers/${KOMPAS.id}/sync`, {
      status: 200,
      body: { queued: false, supplier: pending },
    });
    const { user } = renderApp('/suppliers');
    const kompas = await waitFor(() => supplierRow('Kompas'));
    expect(within(kompas).getByText(state)).toBeInTheDocument();

    await user.click(within(kompas).getByRole('button', { name: 'Обновить каталог' }));

    expect(await screen.findByText(answer)).toBeInTheDocument();
  });

  it('says why a sync was refused', async () => {
    const api = signedInAdmin([{ ...KOMPAS }, CRYSTAL]);
    api.on('POST', `/suppliers/${KOMPAS.id}/sync`, {
      status: 409,
      body: { statusCode: 409, code: 'SUPPLIER_NOT_CONFIGURED', message: 'not configured' },
    });
    const { user } = renderApp('/suppliers');

    await user.click(
      within(await waitFor(() => supplierRow('Kompas'))).getByRole('button', {
        name: 'Обновить каталог',
      }),
    );

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'У поставщика не заданы адрес и токен: обновлять каталог не с кем. Их задают на сервере.',
    );
  });
});
```

Граница вокруг раздела проверяется и сама по себе (раздел, чей файл не загрузился, и раздел с ошибкой в коде), и в админке целиком: `vi.mock` делает загрузку файла раздела «Поставщики» неудачной, как после выкладки.

Создайте `apps/admin/src/layout/section-boundary.spec.tsx`:

```tsx
import { MantineProvider } from '@mantine/core';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { type ReactNode, Suspense } from 'react';
import { I18nextProvider } from 'react-i18next';
import { Link, MemoryRouter, Outlet, Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createI18n } from '../i18n/i18n.js';
import { mockFetch } from '../test/fetch-mock.js';
import { MANAGER, renderApp } from '../test/render-app.js';
import { lazySection, SectionBoundary } from './section-boundary.js';

// The file of the «Поставщики» section is gone, as after a deploy: its import fails.
vi.mock('../pages/suppliers-page.js', () => {
  throw new TypeError('Failed to fetch dynamically imported module: /assets/suppliers-page-old.js');
});

/** The browser's own failure when a file of the old build is asked for. */
const GoneSection = lazySection<object>(() =>
  Promise.reject(
    new TypeError('Failed to fetch dynamically imported module: /assets/search-page-old.js'),
  ),
);

function BrokenSection(): never {
  throw new Error('Cannot read properties of undefined (reading "name")');
}

/** A menu link and the boundary around the page, as in AppLayout. */
function Frame({ onReload }: { onReload: () => void }) {
  return (
    <>
      <Link to="/other">Другой раздел</Link>
      <Suspense fallback={null}>
        <SectionBoundary onReload={onReload}>
          <Outlet />
        </SectionBoundary>
      </Suspense>
    </>
  );
}

function renderSection(section: ReactNode) {
  const onReload = vi.fn();
  const user = userEvent.setup();
  render(
    <I18nextProvider i18n={createI18n()}>
      <MantineProvider env="test">
        <MemoryRouter initialEntries={['/']}>
          <Routes>
            <Route element={<Frame onReload={onReload} />}>
              <Route index element={section} />
              <Route path="other" element={<h1>Другой раздел открыт</h1>} />
            </Route>
          </Routes>
        </MemoryRouter>
      </MantineProvider>
    </I18nextProvider>,
  );
  return { onReload, user };
}

describe('a section that fails', () => {
  beforeEach(() => {
    // React reports every error a boundary catches; here they are expected.
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('says the panel was updated when its file is gone, and reloads the page', async () => {
    const { onReload, user } = renderSection(<GoneSection />);

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Админка обновилась — обновите страницу.',
    );
    await user.click(screen.getByRole('button', { name: 'Обновить страницу' }));

    expect(onReload).toHaveBeenCalledOnce();
  });

  it('shows a short message for any other error, without the error itself', async () => {
    const { onReload, user } = renderSection(<BrokenSection />);

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(
      'Раздел не открылся из-за ошибки. Обновите страницу; если не поможет, сообщите разработчику.',
    );
    expect(alert).not.toHaveTextContent('Cannot read');
    await user.click(screen.getByRole('button', { name: 'Обновить страницу' }));

    expect(onReload).toHaveBeenCalledOnce();
  });

  it('starts afresh at another address of the menu', async () => {
    const { user } = renderSection(<BrokenSection />);
    await screen.findByRole('alert');

    await user.click(screen.getByRole('link', { name: 'Другой раздел' }));

    expect(
      await screen.findByRole('heading', { name: 'Другой раздел открыт' }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('keeps the menu of the panel and says it was updated, instead of a blank page', async () => {
    const api = mockFetch();
    api.on('GET', '/auth/me', { status: 200, body: MANAGER });
    renderApp('/suppliers');

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Админка обновилась — обновите страницу.',
    );
    expect(screen.getByRole('button', { name: 'Обновить страницу' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Менеджеры' })).toBeInTheDocument();
  });
});
```

Новых тестов 42: в `format.spec.ts` — 13 (`formatDay`, `formatDecimal` и `parseDecimal`: `it.each` по пяти и шести строкам), в `supplier-text.spec.ts` — 14 (`it.each` по десяти исходам и четыре теста), в `suppliers-page.spec.tsx` — 11, в `section-boundary.spec.tsx` — 4.

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `pnpm test`

Expected: FAIL, в четырёх файлах: не загружаются `supplier-text.spec.ts` (`Error: Failed to resolve import "./supplier-text.js" from "apps/admin/src/suppliers/supplier-text.spec.ts". Does the file exist?`) и `section-boundary.spec.tsx` (`Error: Failed to resolve import "./section-boundary.js" from "apps/admin/src/layout/section-boundary.spec.tsx". Does the file exist?`); в `format.spec.ts` падают 13 новых тестов (`TypeError: formatDay is not a function`, то же для `formatDecimal` и `parseDecimal`), прежние два проходят; в `suppliers-page.spec.tsx` падают все 11 — маршрута `/suppliers` и пункта меню нет (`Unable to find role="table" and name "Поставщики"`, `… role="link" and name "Поставщики"`, `… role="heading" and name "Нет доступа"`: адрес отвечает «Такой страницы нет»). Строки `Test Files  4 failed | 91 passed (95)` и `Tests  24 failed | 1359 passed (1383)`.

- [ ] **Step 3: Написать раздел**

Замените содержимое `apps/admin/src/format.ts` целиком на:

```ts
/** Every date and time in the panel is Bishkek time, whatever the computer's own time zone. */
export const TIME_ZONE = 'Asia/Bishkek';

const dateFormat = new Intl.DateTimeFormat('ru-RU', {
  timeZone: TIME_ZONE,
  day: 'numeric',
  month: 'long',
  year: 'numeric',
});

/** `2026-10-06T20:30:00Z` → `7 октября 2026 г.` (already the 7th in Bishkek). */
export function formatDate(iso: string): string {
  return dateFormat.format(new Date(iso));
}

const dateTimeFormat = new Intl.DateTimeFormat('ru-RU', {
  timeZone: TIME_ZONE,
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});

/** `2026-10-06T20:30:00Z` → `7 октября 2026 г. в 02:30` (Bishkek time). */
export function formatDateTime(iso: string): string {
  return dateTimeFormat.format(new Date(iso));
}

const dayFormat = new Intl.DateTimeFormat('ru-RU', {
  timeZone: 'UTC',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});

/** A calendar date as is, without a time zone: `2026-11-01` → `1 нояб. 2026 г.` */
export function formatDay(isoDate: string): string {
  return dayFormat.format(new Date(`${isoDate}T00:00:00Z`));
}

const decimalFormats = new Map<number, Intl.NumberFormat>();

/** A number with at most `fractionDigits` decimals: `1234.5` → `1 234,5`. */
export function formatDecimal(value: number, fractionDigits = 2): string {
  let format = decimalFormats.get(fractionDigits);
  if (format === undefined) {
    format = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: fractionDigits });
    decimalFormats.set(fractionDigits, format);
  }
  return format.format(value);
}

/**
 * A number as a person types it: digits with an optional fraction after `,` or `.` (`7,5`);
 * undefined for an empty field, NaN for anything else, so the schema of the field refuses it.
 */
export function parseDecimal(text: string): number | undefined {
  const trimmed = text.trim();
  if (trimmed === '') return undefined;
  return /^\d+([.,]\d+)?$/.test(trimmed) ? Number(trimmed.replace(',', '.')) : Number.NaN;
}
```

Создайте `apps/admin/src/api/suppliers.ts`:

```ts
import {
  type SupplierListResponse,
  SupplierListResponseSchema,
  type SyncSupplierResponse,
  SyncSupplierResponseSchema,
  type UpdateSupplierRequest,
  type UpdateSupplierResponse,
  UpdateSupplierResponseSchema,
} from '@amin/contracts';
import { apiRequest } from './client.js';

export function listSuppliers(signal?: AbortSignal): Promise<SupplierListResponse> {
  return apiRequest('/suppliers', { schema: SupplierListResponseSchema, signal });
}

export function updateSupplier(
  id: string,
  body: UpdateSupplierRequest,
): Promise<UpdateSupplierResponse> {
  return apiRequest(`/suppliers/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body,
    schema: UpdateSupplierResponseSchema,
  });
}

/** Asks for a sync of the supplier's catalog; `queued` false: one was already in the queue. */
export function syncSupplier(id: string): Promise<SyncSupplierResponse> {
  return apiRequest(`/suppliers/${encodeURIComponent(id)}/sync`, {
    method: 'POST',
    schema: SyncSupplierResponseSchema,
  });
}
```

Создайте `apps/admin/src/suppliers/use-suppliers.ts`:

```ts
import type { UpdateSupplierRequest } from '@amin/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { listSuppliers, syncSupplier, updateSupplier } from '../api/suppliers.js';

/** Cache key of the supplier list. */
export const SUPPLIERS_KEY = ['suppliers'] as const;

/** While a sync is in the queue, the list is asked for again this often, to show how it goes. */
export const SUPPLIERS_POLL_MS = 10_000;

export function useSuppliers() {
  return useQuery({
    queryKey: SUPPLIERS_KEY,
    queryFn: ({ signal }) => listSuppliers(signal),
    refetchInterval: (query) =>
      query.state.data?.suppliers.some((supplier) => supplier.catalog.job !== null)
        ? SUPPLIERS_POLL_MS
        : false,
  });
}

/** A change refreshes the list in the background: the server decides what is stored. */
function useRefresh() {
  const client = useQueryClient();
  return () => {
    void client.invalidateQueries({ queryKey: SUPPLIERS_KEY });
  };
}

export function useUpdateSupplier() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: UpdateSupplierRequest }) =>
      updateSupplier(id, body),
    onSuccess: refresh,
  });
}

export function useSyncSupplier() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: (id: string) => syncSupplier(id),
    onSuccess: refresh,
  });
}
```

Создайте `apps/admin/src/suppliers/suppliers-error.ts`:

```ts
import { SuppliersErrorCode } from '@amin/contracts';
import type { TFunction } from 'i18next';
import { isApiRequestError } from '../api/client.js';
import { errorMessage } from '../api/error-message.js';

/** The text for a refused change or sync in the «Поставщики» section, by the API's code. */
export function suppliersErrorMessage(error: unknown, t: TFunction): string {
  if (isApiRequestError(error, SuppliersErrorCode.notFound)) return t('suppliers.errors.notFound');
  if (isApiRequestError(error, SuppliersErrorCode.notConfigured)) {
    return t('suppliers.errors.notConfigured');
  }
  if (isApiRequestError(error, 'VALIDATION_FAILED')) return t('suppliers.errors.invalid');
  return errorMessage(error, t);
}
```

Создайте `apps/admin/src/suppliers/supplier-text.ts`:

```ts
import type {
  CatalogSyncJob,
  CatalogSyncSummary,
  SupplierView,
  SyncSupplierResponse,
} from '@amin/contracts';
import type { TFunction } from 'i18next';
import { formatDateTime, formatDecimal } from '../format.js';

/**
 * How a supplier works, in one word: `working` — the last sync succeeded; `broken` — the supplier
 * refused us (`auth`: a token or the server's IP it does not accept; spec, section 11 — marked not
 * working); `failed` — the last sync failed otherwise; `empty` — no sync has finished yet.
 */
export type SupplierHealth = 'working' | 'broken' | 'failed' | 'empty';

export function supplierHealth(supplier: SupplierView): SupplierHealth {
  const { outcome } = supplier.catalog;
  if (outcome === null) return 'empty';
  if (outcome === 'ok') return 'working';
  return outcome === 'auth' ? 'broken' : 'failed';
}

/** Up to five ids and how many more: `6, 7, 8, 9, 10 и ещё 3`. */
function idList(ids: readonly string[], t: TFunction): string {
  const shown = ids.slice(0, 5).join(', ');
  return ids.length > 5
    ? t('suppliers.moreIds', { ids: shown, more: formatDecimal(ids.length - 5) })
    : shown;
}

/** What the last successful sync saw, read nothing of and held back, a line each. */
function summaryLines(summary: CatalogSyncSummary, t: TFunction): string[] {
  const lines: string[] = [
    t('suppliers.counts', {
      departures: formatDecimal(summary.departures),
      countries: formatDecimal(summary.countries),
      resorts: formatDecimal(summary.resorts),
      meals: formatDecimal(summary.meals),
      hotels: formatDecimal(summary.hotels),
    }),
  ];
  const { skipped, held } = summary;
  if (skipped.resorts + skipped.meals + skipped.hotels > 0) {
    lines.push(
      t('suppliers.skipped', {
        resorts: formatDecimal(skipped.resorts),
        meals: formatDecimal(skipped.meals),
        hotels: formatDecimal(skipped.hotels),
      }),
    );
  }
  if (held.all) lines.push(t('suppliers.heldAll'));
  if (!held.all && held.countries.length > 0) {
    lines.push(
      t('suppliers.heldCountries', {
        hotels: formatDecimal(held.hotels),
        resorts: formatDecimal(held.resorts),
        ids: idList(held.countries, t),
      }),
    );
  }
  if (!held.all && held.departures.length > 0) {
    lines.push(
      t('suppliers.heldDepartures', {
        routes: formatDecimal(held.routes),
        ids: idList(held.departures, t),
      }),
    );
  }
  return lines;
}

/**
 * The state of the supplier's catalog in Russian, a line each: how the last sync ended and when,
 * the last success, what it saw. The server's own sentence about a failure (English, for whoever
 * looks into it) is the last line, as details.
 */
export function catalogLines(supplier: SupplierView, t: TFunction): string[] {
  const { catalog } = supplier;
  if (catalog.outcome === null || catalog.lastAttemptAt === null) {
    return [t('suppliers.neverSynced')];
  }
  const lines: string[] = [];
  if (catalog.outcome !== 'ok') {
    lines.push(
      t(`suppliers.outcomes.${catalog.outcome}`),
      t('suppliers.lastAttempt', { date: formatDateTime(catalog.lastAttemptAt) }),
    );
  }
  if (catalog.lastSuccessAt !== null) {
    lines.push(t('suppliers.lastSuccess', { date: formatDateTime(catalog.lastSuccessAt) }));
  }
  if (catalog.summary !== null) lines.push(...summaryLines(catalog.summary, t));
  if (catalog.outcome !== 'ok' && catalog.error !== null) {
    lines.push(t('suppliers.details', { error: catalog.error }));
  }
  return lines;
}

/** The sync in the queue: queued, running, or waiting for its next attempt and until when. */
export function syncStateText(job: CatalogSyncJob, t: TFunction): string {
  switch (job.state) {
    case 'queued':
      return t('suppliers.sync.queued', { date: formatDateTime(job.requestedAt) });
    case 'running':
      return t('suppliers.sync.running', { date: formatDateTime(job.requestedAt) });
    case 'waiting_retry':
      return t('suppliers.sync.waitingRetry', {
        date: formatDateTime(job.retryAt ?? job.requestedAt),
      });
  }
}

/** What «Обновить каталог» did: queued a sync, or found one already queued, running or waiting. */
export function syncResultText(response: SyncSupplierResponse, t: TFunction): string {
  const { supplier } = response;
  const job = supplier.catalog.job;
  if (response.queued || job === null) return t('suppliers.sync.done', { name: supplier.name });
  switch (job.state) {
    case 'queued':
      return t('suppliers.sync.alreadyQueued', { name: supplier.name });
    case 'running':
      return t('suppliers.sync.alreadyRunning', { name: supplier.name });
    case 'waiting_retry':
      return t('suppliers.sync.alreadyWaiting', {
        name: supplier.name,
        date: formatDateTime(job.retryAt ?? job.requestedAt),
      });
  }
}
```

Создайте `apps/admin/src/suppliers/commission-dialog.tsx`:

```tsx
import { CommissionPercentSchema, type SupplierView } from '@amin/contracts';
import { Alert, Button, Group, Modal, Stack, TextInput } from '@mantine/core';
import { type FormEvent, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { formatDecimal, parseDecimal } from '../format.js';
import { suppliersErrorMessage } from './suppliers-error.js';
import { useUpdateSupplier } from './use-suppliers.js';

/**
 * Sets the supplier's commission, or clears it with an empty field. Checked with the schema the
 * server applies before anything is sent.
 */
export function CommissionDialog({
  supplier,
  onClose,
}: {
  supplier: SupplierView;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const update = useUpdateSupplier();
  const [text, setText] = useState(() =>
    supplier.commissionPercent === null ? '' : formatDecimal(supplier.commissionPercent),
  );
  const [refused, setRefused] = useState(false);

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    const value = parseDecimal(text);
    const parsed = value === undefined ? undefined : CommissionPercentSchema.safeParse(value);
    if (parsed !== undefined && !parsed.success) {
      setRefused(true);
      return;
    }
    setRefused(false);
    update.mutate(
      { id: supplier.id, body: { commissionPercent: parsed === undefined ? null : parsed.data } },
      { onSuccess: onClose },
    );
  };

  return (
    <Modal opened onClose={onClose} title={t('suppliers.edit.title', { name: supplier.name })}>
      <form onSubmit={onSubmit} noValidate>
        <Stack>
          <TextInput
            label={t('suppliers.edit.label')}
            description={t('suppliers.edit.hint')}
            inputMode="decimal"
            value={text}
            onChange={(event) => setText(event.currentTarget.value)}
            error={refused ? t('suppliers.edit.invalid') : undefined}
            data-autofocus
          />
          {update.error && (
            <Alert color="red" role="alert">
              {suppliersErrorMessage(update.error, t)}
            </Alert>
          )}
          <Group justify="flex-end">
            <Button variant="default" onClick={onClose}>
              {t('suppliers.edit.cancel')}
            </Button>
            <Button type="submit" loading={update.isPending}>
              {t('suppliers.edit.submit')}
            </Button>
          </Group>
        </Stack>
      </form>
    </Modal>
  );
}
```

Создайте `apps/admin/src/pages/suppliers-page.tsx`:

```tsx
import type { SupplierView } from '@amin/contracts';
import {
  Alert,
  Badge,
  Button,
  Center,
  Group,
  Loader,
  Stack,
  Table,
  Text,
  Title,
} from '@mantine/core';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { errorMessage } from '../api/error-message.js';
import { formatDecimal } from '../format.js';
import { CommissionDialog } from '../suppliers/commission-dialog.js';
import {
  catalogLines,
  type SupplierHealth,
  supplierHealth,
  syncResultText,
  syncStateText,
} from '../suppliers/supplier-text.js';
import { suppliersErrorMessage } from '../suppliers/suppliers-error.js';
import { useSuppliers, useSyncSupplier, useUpdateSupplier } from '../suppliers/use-suppliers.js';

const HEALTH_COLOR: Record<SupplierHealth, string> = {
  working: 'green',
  broken: 'red',
  failed: 'orange',
  empty: 'gray',
};

/** Configured or not, switched on or not. */
function ConnectionCell({ supplier }: { supplier: SupplierView }) {
  const { t } = useTranslation();
  return (
    <Stack gap={4} align="flex-start">
      {supplier.configured ? (
        <Badge color="green" variant="light">
          {t('suppliers.configured')}
        </Badge>
      ) : (
        <>
          <Badge color="gray" variant="light">
            {t('suppliers.notConfigured')}
          </Badge>
          <Text size="xs" c="dimmed">
            {t('suppliers.notConfiguredHint', { index: supplier.envIndex })}
          </Text>
        </>
      )}
      <Badge color={supplier.enabled ? 'blue' : 'gray'} variant="outline">
        {supplier.enabled ? t('suppliers.enabled') : t('suppliers.disabled')}
      </Badge>
    </Stack>
  );
}

/** How the catalog is: a badge, then a line for each fact; the sync in the queue, if any. */
function CatalogCell({ supplier }: { supplier: SupplierView }) {
  const { t } = useTranslation();
  const health = supplierHealth(supplier);
  const { job } = supplier.catalog;
  return (
    <Stack gap={2} align="flex-start">
      <Badge color={HEALTH_COLOR[health]} variant="light">
        {t(`suppliers.state.${health}`)}
      </Badge>
      {catalogLines(supplier, t).map((line) => (
        <Text key={line} size="sm">
          {line}
        </Text>
      ))}
      {job !== null && (
        <Text size="sm" c="blue">
          {syncStateText(job, t)}
        </Text>
      )}
    </Stack>
  );
}

/**
 * The «Поставщики» section: each supplier with its connection, its catalog and the sync in the
 * queue; switching on and off, the commission, «Обновить каталог». While a sync is in the queue
 * the list refreshes itself (useSuppliers).
 */
export function SuppliersPage() {
  const { t } = useTranslation();
  const suppliers = useSuppliers();
  const update = useUpdateSupplier();
  const sync = useSyncSupplier();
  const [editing, setEditing] = useState<SupplierView>();

  // Only a list that never loaded blocks the page: a failed background refresh keeps it.
  if (suppliers.data === undefined && !suppliers.isError) {
    return (
      <Center py="xl">
        <Loader aria-label={t('app.loading')} />
      </Center>
    );
  }
  if (suppliers.data === undefined) {
    return (
      <Stack align="flex-start">
        <Alert color="red" role="alert">
          {errorMessage(suppliers.error, t)}
        </Alert>
        <Button onClick={() => void suppliers.refetch()}>{t('errors.retry')}</Button>
      </Stack>
    );
  }
  const { unusedEnvIndexes } = suppliers.data;

  return (
    <Stack>
      <Stack gap={4}>
        <Title order={2}>{t('suppliers.title')}</Title>
        <Text c="dimmed">{t('suppliers.intro')}</Text>
      </Stack>
      {unusedEnvIndexes.length > 0 && (
        <Alert color="yellow">
          {t('suppliers.unusedEnv', {
            variables: unusedEnvIndexes.map((index) => `SUPPLIER_${index}_*`).join(', '),
          })}
        </Alert>
      )}
      {update.error && (
        <Alert color="red" role="alert" withCloseButton onClose={() => update.reset()}>
          {suppliersErrorMessage(update.error, t)}
        </Alert>
      )}
      {sync.error && (
        <Alert color="red" role="alert" withCloseButton onClose={() => sync.reset()}>
          {suppliersErrorMessage(sync.error, t)}
        </Alert>
      )}
      {sync.data && (
        <Alert color="blue" role="status" withCloseButton onClose={() => sync.reset()}>
          {syncResultText(sync.data, t)}
        </Alert>
      )}
      <Table.ScrollContainer minWidth={900}>
        <Table striped aria-label={t('suppliers.title')} verticalSpacing="sm">
          <Table.Thead>
            <Table.Tr>
              <Table.Th>{t('suppliers.supplier')}</Table.Th>
              <Table.Th>{t('suppliers.connection')}</Table.Th>
              <Table.Th>{t('suppliers.catalog')}</Table.Th>
              <Table.Th>{t('suppliers.commission')}</Table.Th>
              <Table.Th>{t('suppliers.actions')}</Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {suppliers.data.suppliers.map((supplier) => (
              <Table.Tr key={supplier.id}>
                <Table.Td>
                  <Text fw={500}>{supplier.name}</Text>
                  <Text size="xs" c="dimmed">
                    {supplier.code}
                  </Text>
                </Table.Td>
                <Table.Td>
                  <ConnectionCell supplier={supplier} />
                </Table.Td>
                <Table.Td>
                  <CatalogCell supplier={supplier} />
                </Table.Td>
                <Table.Td>
                  {supplier.commissionPercent === null
                    ? t('suppliers.noCommission')
                    : t('suppliers.percent', { value: formatDecimal(supplier.commissionPercent) })}
                </Table.Td>
                <Table.Td>
                  <Stack gap={4} align="flex-start">
                    <Button
                      size="xs"
                      variant="light"
                      disabled={!supplier.configured}
                      loading={sync.isPending && sync.variables === supplier.id}
                      onClick={() => sync.mutate(supplier.id)}
                    >
                      {t('suppliers.sync.open')}
                    </Button>
                    <Group gap={4} wrap="nowrap">
                      <Button
                        size="xs"
                        variant="subtle"
                        color={supplier.enabled ? 'red' : undefined}
                        // One change at a time: a second click elsewhere waits for the first.
                        disabled={update.isPending && update.variables.id !== supplier.id}
                        loading={update.isPending && update.variables.id === supplier.id}
                        onClick={() =>
                          update.mutate({ id: supplier.id, body: { enabled: !supplier.enabled } })
                        }
                      >
                        {supplier.enabled ? t('suppliers.switchOff') : t('suppliers.switchOn')}
                      </Button>
                      <Button size="xs" variant="subtle" onClick={() => setEditing(supplier)}>
                        {t('suppliers.edit.open')}
                      </Button>
                    </Group>
                  </Stack>
                </Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      </Table.ScrollContainer>
      {editing && (
        <CommissionDialog
          key={editing.id}
          supplier={editing}
          onClose={() => setEditing(undefined)}
        />
      )}
    </Stack>
  );
}
```

Замените содержимое `apps/admin/src/i18n/ru.ts` целиком на:

```ts
/**
 * Every text of the interface. A second language is a second file with the same keys
 * (`satisfies Messages` keeps them in step).
 */
export const ru = {
  app: {
    name: 'Amin',
    loading: 'Загрузка…',
    // A section loaded on demand that failed (layout/section-boundary.tsx).
    updated: 'Админка обновилась — обновите страницу.',
    sectionFailed:
      'Раздел не открылся из-за ошибки. Обновите страницу; если не поможет, сообщите разработчику.',
    reload: 'Обновить страницу',
  },
  login: {
    title: 'Вход в админку',
    email: 'Почта',
    password: 'Пароль',
    submit: 'Войти',
    invalidEmail: 'Введите адрес почты',
    passwordRequired: 'Введите пароль',
    passwordTooLong: 'Не длиннее {{max}} символов',
    invalidCredentials: 'Неверная почта или пароль',
    tooManyAttempts: 'Слишком много неудачных попыток. Попробуйте через {{minutes}} мин.',
  },
  changePassword: {
    title: 'Смена пароля',
    required: 'Пароль выдан администратором. Задайте свой, чтобы продолжить.',
    current: 'Текущий пароль',
    currentRequired: 'Введите текущий пароль',
    new: 'Новый пароль',
    confirm: 'Новый пароль ещё раз',
    hint: 'От {{min}} до {{max}} символов',
    submit: 'Сменить пароль',
    tooShort: 'Не короче {{min}} символов',
    tooLong: 'Не длиннее {{max}} символов',
    mismatch: 'Пароли не совпадают',
    invalidCurrent: 'Текущий пароль неверен',
    unchanged: 'Новый пароль совпадает с текущим',
    done: 'Пароль изменён. Остальные сеансы завершены.',
  },
  layout: {
    home: 'Главная',
    changePassword: 'Сменить пароль',
    managers: 'Менеджеры',
    suppliers: 'Поставщики',
    settings: 'Настройки',
    logout: 'Выйти',
    logoutFailed: 'Не удалось выйти: сеанс ещё открыт. Повторите попытку.',
    menu: 'Меню',
  },
  roles: {
    manager: 'Менеджер',
    admin: 'Администратор',
  },
  home: {
    greeting: 'Здравствуйте, {{name}}',
  },
  managers: {
    title: 'Менеджеры',
    name: 'Имя',
    email: 'Почта',
    role: 'Роль',
    status: 'Состояние',
    createdAt: 'Создан',
    you: '(вы)',
    active: 'Работает',
    inactive: 'Отключён',
    mustChangePassword: 'Ждёт смены пароля',
    actions: 'Действия',
    cancel: 'Отмена',
    form: {
      invalidEmail: 'Введите адрес почты',
      nameRequired: 'Введите имя (до {{max}} символов)',
    },
    create: {
      open: 'Добавить менеджера',
      title: 'Новый менеджер',
      submit: 'Добавить',
    },
    edit: {
      open: 'Изменить',
      title: 'Изменить учётную запись',
      submit: 'Сохранить',
      ownRole: 'Свою роль изменить нельзя',
    },
    switchOff: {
      open: 'Отключить',
      title: 'Отключить учётную запись',
      message:
        'Учётная запись «{{name}}» будет отключена: войти с ней нельзя, все её сеансы завершатся сразу. Включить её можно в любой момент.',
      submit: 'Отключить',
    },
    switchOn: 'Включить',
    reset: {
      open: 'Сбросить пароль',
      title: 'Сбросить пароль',
      message:
        'Для «{{name}}» будет выдан новый пароль: текущий перестанет действовать, все сеансы завершатся, при входе нужно будет задать свой.',
      submit: 'Выдать новый пароль',
    },
    issued: {
      title: 'Пароль выдан',
      intro: 'Пароль для «{{name}}»:',
      password: 'Выданный пароль',
      copy: 'Скопировать',
      copied: 'Скопировано',
      once: 'Пароль показывается один раз. Передайте его менеджеру: при первом входе он задаст свой.',
      done: 'Готово',
    },
    errors: {
      emailTaken: 'Эта почта уже занята',
      notFound: 'Учётная запись не найдена: возможно, её уже изменили. Обновите страницу.',
      ownAccess: 'Свою роль изменить и себя отключить нельзя',
      ownPassword: 'Свой пароль меняйте в разделе «Сменить пароль»',
    },
  },
  settings: {
    title: 'Настройки',
    intro: 'Изменение применяется без перезапуска: везде — не позже чем через минуту.',
    groups: {
      search: 'Поиск',
      business: 'Бизнес',
    },
    // One entry per setting of SETTINGS (@amin/contracts), by its key: `search.cacheMinutes` is
    // `items.search.cacheMinutes`. A test checks that every setting has its label and hint.
    items: {
      search: {
        supplierTimeoutSeconds: {
          label: 'Время на запрос к поставщику',
          hint: 'Сколько ждать ответа поставщика, считая очередь к нему. Запрос дольше считается неудачным.',
        },
        supplierConcurrency: {
          label: 'Одновременных запросов к поставщику',
          hint: 'Сколько запросов к одному поставщику идут одновременно в каждом процессе (сайт и фоновые задачи — отдельно). Остальные ждут очереди.',
        },
        supplierMaxResponseMebibytes: {
          label: 'Предел размера ответа поставщика',
          hint: 'Ответ больше этого не дочитывается, и запрос считается неудачным.',
        },
        maxRequestsPerSearch: {
          label: 'Запросов к поставщикам на один поиск',
          hint: 'Широкий диапазон дат делится на окна; запросов у всех поставщиков вместе — не больше этого числа.',
        },
        cacheMinutes: {
          label: 'Срок кеша поиска',
          hint: 'Сколько повтор того же поиска получает готовый результат без запросов к поставщикам. 0 — кеш не используется.',
        },
        offersForAi: {
          label: 'Предложений для AI',
          hint: 'Сколько лучших предложений поиска получает AI.',
        },
      },
      business: {
        kgsRates: {
          label: 'Курс сома',
          hint: 'Сколько сомов за единицу валюты поставщика. По нему считается справочная цена в сомах; у валюты без курса цены в сомах нет.',
        },
      },
    },
    units: {
      seconds: '{{value}} с',
      minutes: '{{value}} мин',
      mebibytes: '{{value}} МиБ',
      count: '{{value}}',
    },
    setting: 'Настройка',
    value: 'Значение',
    default: 'По умолчанию',
    state: 'Состояние',
    actions: 'Действия',
    byDefault: 'Как по умолчанию',
    overridden: 'Изменена',
    changedBy: '{{date}}, {{name}}',
    storedValueIgnored: 'Сохранённое значение не подходит — действует значение по умолчанию',
    noRates: 'не задан',
    reset: 'Сбросить',
    edit: {
      open: 'Изменить',
      submit: 'Сохранить',
      cancel: 'Отмена',
      integerRange: 'Целое число от {{min}} до {{max}}',
      integerInvalid: 'Введите целое число от {{min}} до {{max}}',
      ratesHint: 'Сомов за единицу валюты. Пустое поле — курса нет.',
      rateLabel: '{{currency}}',
      rateInvalid: 'Число от {{min}} до {{max}}, не больше {{digits}} знаков после запятой',
    },
    history: {
      title: 'Журнал изменений',
      when: 'Когда',
      setting: 'Настройка',
      from: 'Было',
      to: 'Стало',
      who: 'Кто',
      noManager: '—',
      default: 'по умолчанию',
      empty: 'Изменений ещё не было.',
      more: 'Показать ещё',
    },
    errors: {
      notFound: 'Такой настройки нет: возможно, админка устарела. Обновите страницу.',
      invalid: 'Сервер не принял значение. Обновите страницу и проверьте его.',
    },
  },
  suppliers: {
    title: 'Поставщики',
    intro:
      'Отключённого поставщика поиск не спрашивает, его каталог сохраняется. Каталог обновляется сам раз в сутки, ночью.',
    unusedEnv:
      'Заданы переменные {{variables}}, но поставщика с таким номером нет: они не используются. Новый поставщик добавляется в коде.',
    supplier: 'Поставщик',
    connection: 'Подключение',
    catalog: 'Каталог',
    commission: 'Комиссия',
    actions: 'Действия',
    configured: 'Настроен',
    notConfigured: 'Не настроен',
    notConfiguredHint:
      'Не заданы переменные SUPPLIER_{{index}}_BASE_URL и SUPPLIER_{{index}}_API_TOKEN',
    enabled: 'Включён',
    disabled: 'Отключён',
    switchOff: 'Отключить',
    switchOn: 'Включить',
    noCommission: 'не задана',
    percent: '{{value}} %',
    state: {
      working: 'Работает',
      broken: 'Не работает',
      failed: 'Сбой обновления',
      empty: 'Каталог не загружен',
    },
    // How the last catalog sync ended, by `outcome` (CATALOG_SYNC_OUTCOMES, @amin/contracts).
    outcomes: {
      ok: 'Обновлён',
      auth: 'Поставщик не пускает: не принят токен или IP сервера',
      timeout: 'Поставщик не ответил вовремя',
      bad_request: 'Поставщик отклонил запрос',
      narrow_range: 'Поставщик отклонил запрос как слишком широкий',
      no_results: 'Поставщик прислал пустой ответ',
      unavailable: 'Поставщик недоступен',
      unknown: 'Ответ поставщика не удалось разобрать',
      internal: 'Сбой на нашей стороне, подробности — в журнале worker',
      interrupted: 'Обновление прервано (перезапуск или превышение срока)',
    },
    neverSynced: 'Ещё не обновлялся',
    lastSuccess: 'Обновлён {{date}}',
    lastAttempt: 'Последняя попытка {{date}}',
    details: 'Подробности: {{error}}',
    counts:
      'Городов вылета: {{departures}} · стран: {{countries}} · курортов: {{resorts}} · питания: {{meals}} · отелей: {{hotels}}',
    skipped:
      'Не прочитано строк ответа и пропущено — курортов: {{resorts}}, питания: {{meals}}, отелей: {{hotels}}',
    heldAll:
      'Поставщик прислал намного меньше прежнего: каталог оставлен как был. Если повторится при следующем обновлении, изменения примутся.',
    // Countries and cities by the supplier's own ids: the catalog keeps no names for held rows.
    heldCountries:
      'Оставлены активными, хотя поставщик перестал их присылать, — отелей: {{hotels}}, курортов: {{resorts}}; страны (номера у поставщика): {{ids}}. Если повторится, изменения примутся.',
    heldDepartures:
      'Оставлены активными, хотя поставщик перестал их присылать, — направлений: {{routes}}; города вылета (номера у поставщика): {{ids}}. Если повторится, изменения примутся.',
    moreIds: '{{ids}} и ещё {{more}}',
    sync: {
      open: 'Обновить каталог',
      queued: 'В очереди с {{date}}',
      running: 'Обновляется (запрошено {{date}})',
      waitingRetry: 'Попытка не удалась, следующая — {{date}}',
      done: 'Обновление каталога «{{name}}» поставлено в очередь.',
      alreadyQueued: 'Обновление каталога «{{name}}» уже в очереди.',
      alreadyRunning: 'Каталог «{{name}}» уже обновляется.',
      alreadyWaiting:
        'Обновление каталога «{{name}}» уже идёт: попытка не удалась, следующая — {{date}}.',
    },
    edit: {
      title: 'Комиссия: {{name}}',
      label: 'Комиссия, %',
      hint: 'От 0 до 100, не больше двух знаков после запятой. Пустое поле — комиссия не задана.',
      invalid: 'Число от 0 до 100, не больше двух знаков после запятой',
      open: 'Изменить комиссию',
      submit: 'Сохранить',
      cancel: 'Отмена',
    },
    errors: {
      notFound: 'Поставщик не найден: возможно, админка устарела. Обновите страницу.',
      notConfigured:
        'У поставщика не заданы адрес и токен: обновлять каталог не с кем. Их задают на сервере.',
      invalid: 'Сервер не принял значение. Обновите страницу и проверьте его.',
    },
  },
  errors: {
    generic: 'Что-то пошло не так. Повторите попытку.',
    network: 'Нет связи с сервером. Проверьте подключение и повторите.',
    tooManyAttempts: 'Слишком много попыток. Попробуйте через {{minutes}} мин.',
    crossSite: 'Запрос отклонён: откройте админку по её основному адресу.',
    serverUnavailable: 'Сервер сейчас не отвечает. Попробуйте ещё раз через минуту.',
    retry: 'Повторить',
    notFound: 'Такой страницы нет',
    forbidden: 'Нет доступа',
    forbiddenHint: 'Этот раздел доступен только администратору.',
    toHome: 'На главную',
  },
} as const;

type Widen<T> = { [K in keyof T]: T[K] extends string ? string : Widen<T[K]> };
/** The shape every language file must have. */
export type Messages = Widen<typeof ru>;
```

Создайте `apps/admin/src/layout/section-boundary.tsx`:

```tsx
import { Alert, Button, Stack } from '@mantine/core';
import { Component, type ComponentType, lazy, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation } from 'react-router';

/**
 * The file of a section could not be loaded. After a deploy the server has only the new build's
 * files, so a tab opened before it asks for files that are gone: the page must be reloaded.
 */
export class SectionLoadError extends Error {
  override readonly name = 'SectionLoadError';
  constructor(cause: unknown) {
    super('A section of the admin panel could not be loaded', { cause });
  }
}

/**
 * A section loaded when first opened, from a file of its own. A failed load becomes a
 * SectionLoadError, so SectionBoundary tells it from a mistake in the section's code.
 */
export function lazySection<P extends object>(load: () => Promise<ComponentType<P>>) {
  return lazy(async () => {
    try {
      return { default: await load() };
    } catch (error) {
      throw new SectionLoadError(error);
    }
  });
}

const reloadPage = () => {
  window.location.reload();
};

function SectionFailed({ updated, onReload }: { updated: boolean; onReload: () => void }) {
  const { t } = useTranslation();
  return (
    <Stack align="flex-start">
      <Alert color={updated ? 'blue' : 'red'} role="alert">
        {updated ? t('app.updated') : t('app.sectionFailed')}
      </Alert>
      <Button onClick={onReload}>{t('app.reload')}</Button>
    </Stack>
  );
}

interface BoundaryProps {
  children: ReactNode;
  onReload: () => void;
}

class Boundary extends Component<BoundaryProps, { failed: boolean; updated: boolean }> {
  override state = { failed: false, updated: false };

  static getDerivedStateFromError(error: unknown) {
    return { failed: true, updated: error instanceof SectionLoadError };
  }

  override render() {
    if (!this.state.failed) return this.props.children;
    return <SectionFailed updated={this.state.updated} onReload={this.props.onReload} />;
  }
}

/**
 * Around the section of the page (AppLayout): a section that fails to render shows a message in
 * its place, and the menu stays. A file that failed to load (lazySection) says the panel was
 * updated; any other error, a short message. Both offer to reload the page; another address of
 * the menu starts afresh. `onReload` is for tests.
 */
export function SectionBoundary({
  children,
  onReload = reloadPage,
}: {
  children: ReactNode;
  onReload?: () => void;
}) {
  const { pathname } = useLocation();
  return (
    <Boundary key={pathname} onReload={onReload}>
      {children}
    </Boundary>
  );
}
```

Замените содержимое `apps/admin/src/app.tsx` целиком на:

```tsx
import '@mantine/core/styles.css';
import { MantineProvider } from '@mantine/core';
import { type QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { i18n } from 'i18next';
import { I18nextProvider } from 'react-i18next';
import { useState } from 'react';
import { Navigate, Route, Routes } from 'react-router';
import { RequireRole } from './auth/require-role.js';
import { RequireSession } from './auth/require-session.js';
import { AppLayout } from './layout/app-layout.js';
import { lazySection } from './layout/section-boundary.js';
import { ChangePasswordPage } from './pages/change-password-page.js';
import { HomePage } from './pages/home-page.js';
import { LoginPage } from './pages/login-page.js';
import { NotFoundPage } from './pages/not-found-page.js';
import { useCurrentManager } from './auth/session.js';
import { theme } from './theme.js';

/*
 * The sections are loaded when first opened, each a file of its own (stage 2 plan, section 3):
 * the first screen — sign-in, home — does not wait for them, and the bundle stays small as
 * sections are added. AppLayout shows a loader while one arrives, and a message if its file is
 * gone (section-boundary.tsx).
 */
const ManagersPage = lazySection(() =>
  import('./pages/managers-page.js').then((module) => module.ManagersPage),
);
const SettingsPage = lazySection(() =>
  import('./pages/settings-page.js').then((module) => module.SettingsPage),
);
const SuppliersPage = lazySection(() =>
  import('./pages/suppliers-page.js').then((module) => module.SuppliersPage),
);

/**
 * The password form inside the frame when chosen from the menu, alone when it is required. Once a
 * required change is done (the server says so), the manager goes home: decided from the data, so
 * it does not depend on which component is still on screen when the request finishes.
 */
function ChangePasswordRoute() {
  const me = useCurrentManager();
  const [arrivedForced] = useState(() => me.data?.mustChangePassword === true);
  if (me.data?.mustChangePassword) return <ChangePasswordPage />;
  if (arrivedForced) return <Navigate to="/" replace />;
  return <AppLayout />;
}

export function AppRoutes() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route
        path="/change-password"
        element={
          <RequireSession allowPasswordChangeRequired>
            <ChangePasswordRoute />
          </RequireSession>
        }
      >
        <Route index element={<ChangePasswordPage />} />
      </Route>
      <Route
        element={
          <RequireSession>
            <AppLayout />
          </RequireSession>
        }
      >
        <Route index element={<HomePage />} />
        <Route
          path="managers"
          element={
            <RequireRole role="admin">
              <ManagersPage />
            </RequireRole>
          }
        />
        <Route
          path="suppliers"
          element={
            <RequireRole role="admin">
              <SuppliersPage />
            </RequireRole>
          }
        />
        <Route
          path="settings"
          element={
            <RequireRole role="admin">
              <SettingsPage />
            </RequireRole>
          }
        />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}

export interface AppProps {
  i18n: i18n;
  queryClient: QueryClient;
  /** `test`: Mantine without transitions and portals, so tests see dialogs at once. */
  env?: 'default' | 'test';
}

/** Providers around the routes; the router itself comes from main.tsx (or a test). */
export function App({ i18n, queryClient, env = 'default' }: AppProps) {
  return (
    <I18nextProvider i18n={i18n}>
      <QueryClientProvider client={queryClient}>
        <MantineProvider theme={theme} env={env}>
          <AppRoutes />
        </MantineProvider>
      </QueryClientProvider>
    </I18nextProvider>
  );
}
```

Замените содержимое `apps/admin/src/layout/app-layout.tsx` целиком на:

```tsx
import {
  Alert,
  AppShell,
  Badge,
  Burger,
  Button,
  Center,
  Group,
  Loader,
  NavLink,
  Text,
  Title,
} from '@mantine/core';
import { useDisclosure } from '@mantine/hooks';
import { Suspense } from 'react';
import { useTranslation } from 'react-i18next';
import { NavLink as RouterNavLink, Outlet } from 'react-router';
import { useCurrentManager, useLogout } from '../auth/session.js';
import { SectionBoundary } from './section-boundary.js';

/**
 * The frame of every signed-in page: name and sign-out on top, the menu on the left, the page —
 * or a loader while a section loaded on demand arrives, or a message if it fails — in the middle.
 */
export function AppLayout() {
  const { t } = useTranslation();
  const me = useCurrentManager();
  const logout = useLogout();
  const [opened, { toggle, close }] = useDisclosure();

  const onLogout = () => {
    logout.mutate();
  };

  const items = [
    { to: '/', label: t('layout.home'), end: true },
    ...(me.data?.role === 'admin'
      ? [
          { to: '/managers', label: t('layout.managers'), end: false },
          { to: '/suppliers', label: t('layout.suppliers'), end: false },
          { to: '/settings', label: t('layout.settings'), end: false },
        ]
      : []),
    { to: '/change-password', label: t('layout.changePassword'), end: false },
  ];

  return (
    <AppShell
      header={{ height: 56 }}
      navbar={{ width: 240, breakpoint: 'sm', collapsed: { mobile: !opened } }}
      padding="md"
    >
      <AppShell.Header>
        <Group h="100%" px="md" justify="space-between">
          <Group>
            <Burger
              opened={opened}
              onClick={toggle}
              hiddenFrom="sm"
              size="sm"
              aria-label={t('layout.menu')}
            />
            <Title order={3}>{t('app.name')}</Title>
          </Group>
          <Group>
            {me.data && (
              <>
                <Text>{me.data.name}</Text>
                <Badge variant="light">{t(`roles.${me.data.role}`)}</Badge>
              </>
            )}
            <Button variant="default" onClick={onLogout} loading={logout.isPending}>
              {t('layout.logout')}
            </Button>
          </Group>
        </Group>
      </AppShell.Header>
      <AppShell.Navbar p="xs" aria-label={t('layout.menu')}>
        {items.map((item) => (
          <NavLink
            key={item.to}
            component={RouterNavLink}
            to={item.to}
            end={item.end}
            label={item.label}
            onClick={close}
          />
        ))}
      </AppShell.Navbar>
      <AppShell.Main>
        {logout.isError && (
          <Alert color="red" role="alert" mb="md">
            {t('layout.logoutFailed')}
          </Alert>
        )}
        {/*
          A section loaded on demand (app.tsx) shows the loader while its file arrives; a section
          that fails — its file gone after a deploy, or an error — a message in its place.
        */}
        <Suspense
          fallback={
            <Center py="xl">
              <Loader aria-label={t('app.loading')} />
            </Center>
          }
        >
          <SectionBoundary>
            <Outlet />
          </SectionBoundary>
        </Suspense>
      </AppShell.Main>
    </AppShell>
  );
}
```

Замените содержимое `apps/admin/vite.config.ts` целиком на:

```ts
import react from '@vitejs/plugin-react';
import { defaultClientConditions, defineConfig } from 'vite';

/** Where `pnpm dev` runs the API (apps/api, PORT=3000). */
const API_ORIGIN = 'http://127.0.0.1:3000';

export default defineConfig({
  plugins: [react()],
  resolve: {
    // @amin/contracts is read from its TypeScript source: no build of it is needed first.
    conditions: ['@amin/source', ...defaultClientConditions],
  },
  server: {
    host: '127.0.0.1',
    port: 5173,
    strictPort: true,
    proxy: {
      // The panel and the API look like one site to the browser, as they do in production: the
      // session cookie and the same-origin check need nothing extra. `changeOrigin: false` keeps
      // the browser's Host, which the API compares with Origin.
      '/api': { target: API_ORIGIN, changeOrigin: false },
    },
  },
  build: {
    // Hashed bundles go to dist/assets: the API caches that folder for good.
    assetsDir: 'assets',
    // No source maps in the bundle: the API would serve them to anyone, with the full source and
    // its comments. Turn on locally (`--sourcemap`) when debugging a build.
    sourcemap: false,
    // The sections are separate files loaded when first opened (app.tsx); the main file — React,
    // Mantine, sign-in and the frame — stays under this limit, and the build warns past it.
    chunkSizeWarningLimit: 1024,
  },
});
```

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `pnpm test`

Expected: PASS. `Test Files  95 passed (95)` и `Tests  1401 passed (1401)`. Тесты разделов «Менеджеры» и «Настройки» проходят без изменений: они ждут страницу (`findBy…`), а ленивый раздел появляется после загрузки своего файла. React сообщает в консоль об ошибках, пойманных границей; `section-boundary.spec.tsx` их ожидает и глушит.

- [ ] **Step 5: Прогнать все проверки и посмотреть размер сборки**

Run: `pnpm check`

Expected: код выхода 0; `Test Files  95 passed (95)` и `Tests  1401 passed (1401)`. В выводе сборки админки — отдельные файлы `managers-page-….js`, `settings-page-….js`, `suppliers-page-….js`; основной `index-….js` — около 370 КБ, предупреждения о размере нет.

- [ ] **Step 6: Коммит**

```bash
git add apps/admin
git commit -m "feat(admin): sections load on demand; the suppliers section" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Run: `git status --short`

Expected: пустой вывод.

### Task 6: Раздел «Поиск туров»

Форма по спискам каталога, результаты с пометкой неполноты и ответом каждого поставщика, страницы, перепроверка цены. README описывает всё, что добавила часть.

**Files:**
- Create: `apps/admin/src/api/search.ts`
- Create: `apps/admin/src/search/use-search.ts`, `apps/admin/src/search/search-form-values.ts`, `apps/admin/src/search/search-text.ts`, `apps/admin/src/search/search-form.tsx`, `apps/admin/src/search/search-results.tsx`
- Create: `apps/admin/src/pages/search-page.tsx`
- Modify: `apps/admin/src/app.tsx` (весь файл: маршрут `/search`), `apps/admin/src/layout/app-layout.tsx` (весь файл: пункт меню для всех), `apps/admin/src/i18n/ru.ts` (весь файл: `layout.search`, `search`)
- Modify: `apps/admin/src/test/fetch-mock.ts` (весь файл: обработчик получает адрес, `calls()` — строку запроса)
- Modify: `README.md` (весь файл: разделы «Поставщики» и «Поиск», блокировка в «Менеджерах», очередь в «Каталоге поставщиков», ленивые разделы и `SectionBoundary` в «Админке»)
- Test: `apps/admin/src/search/search-form-values.spec.ts`, `apps/admin/src/search/search-text.spec.ts`, `apps/admin/src/pages/search-page.spec.tsx`

**Interfaces:**
- Consumes (Tasks 1, 4, 5; часть 4): `SearchOptionsQuery`, `SearchOptionsResponseSchema`, `SearchQuery`, `SearchQuerySchema`, `SearchQueryInput`, `SearchResponseSchema`, `SearchResults`, `SearchUnknown`, `SearchSupplierStatus`, `OfferSummary`, `SearchOffersResponseSchema`, `RecheckResponse`, `RecheckResponseSchema`, `SearchErrorCode`, `SearchSupplierStatus.busy`, `BUDGET_CURRENCIES`, `BudgetCurrency`, `SEARCH_MAX_ADULTS`, `SEARCH_MAX_RESORTS`, `SEARCH_MAX_MEALS`, `SEARCH_MAX_CHILDREN`, `SEARCH_MAX_CHILD_AGE`, `SEARCH_PAGE_SIZE`, списки видов (`SUPPLIER_ERROR_KINDS`, `SEARCH_SKIP_REASONS`, `OFFER_AVAILABILITY`, `SEARCH_UNAVAILABLE_REASONS`, `SEARCH_UNKNOWN_FIELDS`); `formatDay`, `formatDecimal`, `parseDecimal`, `formatDateTime`, `TIME_ZONE`, `Messages`, `lazySection`.
- Produces: `getSearchOptions`, `searchTours`, `getSearchOffers`, `recheckOffer`; `useSearchOptions`, `useSearchTours`, `useSearchOffersPage`, `useRecheckOffer`; `SearchFormValues`, `SearchFormField`, `SearchInvalidMessage`, `SearchFormErrors`, `bishkekDate`, `initialSearchForm`, `formErrorsOf`, `toSearchQuery`; `UNKNOWN_OPTIONS_SHOWN`, `priceText`, `supplierStatusText`, `unknownText`, `recheckText`; `SearchForm`, `SearchResultsView`, `SearchPage`.

- [ ] **Step 1: Написать падающие тесты**

Тестовый `fetch` отвечает по маршруту без строки запроса, а списки формы зависят от неё: обработчик теперь получает и адрес. Прежние обработчики второй аргумент не берут, их тесты не меняются.

Замените содержимое `apps/admin/src/test/fetch-mock.ts` целиком на:

```ts
import { vi } from 'vitest';

export interface MockResponse {
  status: number;
  body?: unknown;
  /** Raw text instead of JSON, e.g. a proxy's HTML error page. */
  text?: string;
  headers?: Record<string, string>;
}

/**
 * A function may answer later: return a promise and resolve it when the test wants. It gets the
 * request's URL too, for an answer that depends on the query string.
 */
type Handler =
  MockResponse | ((init: RequestInit, url: URL) => MockResponse | Promise<MockResponse>);

export interface FetchMock {
  /** Answers `METHOD /api/path`; later calls for the same route replace earlier ones. */
  on: (method: string, path: string, handler: Handler) => void;
  /**
   * Every request made so far, as `METHOD /api/path` (without the query string), with its query
   * string (`?page=2`, or empty) and its parsed JSON body.
   */
  calls: () => { route: string; search: string; body: unknown; init: RequestInit }[];
}

/** Replaces `fetch` for one test file: unknown routes answer 404 in the API's error shape. */
export function mockFetch(): FetchMock {
  const routes = new Map<string, Handler>();
  const calls: { route: string; search: string; body: unknown; init: RequestInit }[] = [];
  const fetchMock = vi.fn(async (input: string | URL | Request, init: RequestInit = {}) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const parsed = new URL(url, 'http://localhost');
    const route = `${init.method ?? 'GET'} ${parsed.pathname}`;
    calls.push({
      route,
      search: parsed.search,
      body: typeof init.body === 'string' ? (JSON.parse(init.body) as unknown) : undefined,
      init,
    });
    const handler = routes.get(route);
    const reply =
      handler === undefined
        ? {
            status: 404,
            body: { statusCode: 404, code: 'NOT_FOUND', message: `No mock for ${route}` },
          }
        : typeof handler === 'function'
          ? await handler(init, parsed)
          : handler;
    const body = reply.text ?? (reply.body === undefined ? null : JSON.stringify(reply.body));
    return new Response(reply.status === 204 ? null : body, {
      status: reply.status,
      headers: {
        ...(reply.text === undefined ? { 'content-type': 'application/json' } : {}),
        ...reply.headers,
      },
    });
  });
  vi.stubGlobal('fetch', fetchMock);
  return {
    on: (method, path, handler) => {
      routes.set(`${method} /api${path}`, handler);
    },
    calls: () => calls,
  };
}
```

Создайте `apps/admin/src/search/search-form-values.spec.ts`:

```ts
import { describe, expect, it } from 'vitest';
import {
  bishkekDate,
  formErrorsOf,
  initialSearchForm,
  type SearchFormValues,
  toSearchQuery,
} from './search-form-values.js';

/** 00:30 on 7 October in Bishkek: already the 7th there, still the 6th in UTC. */
const NOW = new Date('2026-10-06T18:30:00Z');

const FILLED: SearchFormValues = {
  ...initialSearchForm(NOW),
  departure: 'Бишкек',
  country: 'Турция',
};

describe('bishkekDate', () => {
  it('counts days from today in Bishkek', () => {
    expect(bishkekDate(0, NOW)).toBe('2026-10-07');
    expect(bishkekDate(1, NOW)).toBe('2026-10-08');
    expect(bishkekDate(30, NOW)).toBe('2026-11-06');
  });
});

describe('toSearchQuery', () => {
  it('starts with departures from tomorrow for a week, 7 to 10 nights and two adults', () => {
    expect(toSearchQuery(FILLED)).toEqual({
      query: {
        departure: 'Бишкек',
        country: 'Турция',
        resorts: [],
        checkIn: { from: '2026-10-08', to: '2026-10-14' },
        nights: { from: 7, to: 10 },
        adults: 2,
        childrenAges: [],
        meals: [],
        stars: [],
      },
    });
  });

  it('reads the numbers, the children, the stars and a budget with a comma', () => {
    const result = toSearchQuery({
      ...FILLED,
      resorts: ['Кемер'],
      childrenAges: ['0', '12'],
      meals: ['AI'],
      stars: ['4', '5'],
      budget: '1500,50',
      budgetCurrency: 'EUR',
    });

    expect(result).toMatchObject({
      query: {
        resorts: ['Кемер'],
        childrenAges: [0, 12],
        meals: ['AI'],
        stars: [4, 5],
        budget: { max: 1500.5, currency: 'EUR' },
      },
    });
  });

  it.each<[string, Partial<SearchFormValues>, ReturnType<typeof formErrorsOf>]>([
    [
      'no city and no country',
      { departure: null, country: null },
      { departure: 'departure', country: 'country' },
    ],
    ['the last date before the first', { checkInTo: '2026-10-01' }, { checkIn: 'checkIn' }],
    ['a cleared date', { checkInFrom: '' }, { checkIn: 'checkIn' }],
    ['more nights first than last', { nightsFrom: '12' }, { nights: 'nights' }],
    ['nights that are not a number', { nightsTo: 'десять' }, { nights: 'nights' }],
    ['a child without an age', { childrenAges: ['5', ''] }, { children: 'children' }],
    ['a budget of zero', { budget: '0' }, { budget: 'budget' }],
    ['a budget that is not a number', { budget: '1 000' }, { budget: 'budget' }],
  ])('refuses %s', (_name, change, errors) => {
    expect(toSearchQuery({ ...FILLED, ...change })).toEqual({ errors });
  });
});

describe('formErrorsOf', () => {
  it('names the first date that has passed or is too far ahead, as the server says', () => {
    expect(formErrorsOf([{ path: ['checkIn', 'from'], code: 'too_small' }])).toEqual({
      checkIn: 'checkInPassed',
    });
    expect(formErrorsOf([{ path: ['checkIn', 'from'], code: 'too_big' }])).toEqual({
      checkIn: 'checkInTooFar',
    });
  });

  it('keeps the first issue of a field and puts what it does not know under «other»', () => {
    expect(
      formErrorsOf([
        { path: ['nights', 'to'], code: 'custom' },
        { path: ['nights', 'from'], code: 'too_big' },
        { path: ['resorts'], code: 'too_big' },
      ]),
    ).toEqual({ nights: 'nights', other: 'other' });
  });
});
```

Создайте `apps/admin/src/search/search-text.spec.ts`:

```ts
import {
  OFFER_AVAILABILITY,
  SEARCH_SKIP_REASONS,
  SEARCH_UNAVAILABLE_REASONS,
  SEARCH_UNKNOWN_FIELDS,
  SUPPLIER_ERROR_KINDS,
} from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import { createI18n } from '../i18n/i18n.js';
import { UNKNOWN_OPTIONS_SHOWN, unknownText } from './search-text.js';

const i18n = createI18n();
const t = i18n.t;

describe('the texts of the «Поиск туров» section', () => {
  it('names every kind of supplier failure, reason to skip one, availability, and reason not to search', () => {
    for (const kind of SUPPLIER_ERROR_KINDS) {
      expect(i18n.exists(`search.errorKinds.${kind}`), kind).toBe(true);
    }
    for (const reason of SEARCH_SKIP_REASONS) {
      expect(i18n.exists(`search.skipReasons.${reason}`), reason).toBe(true);
    }
    for (const value of OFFER_AVAILABILITY) {
      expect(i18n.exists(`search.availability.${value}`), value).toBe(true);
    }
    for (const reason of SEARCH_UNAVAILABLE_REASONS) {
      expect(i18n.exists(`search.unavailable.${reason}`), reason).toBe(true);
    }
    for (const field of SEARCH_UNKNOWN_FIELDS) {
      expect(i18n.exists(`search.unknown.${field}`), field).toBe(true);
    }
  });

  it(`shows at most ${UNKNOWN_OPTIONS_SHOWN} names in place of an unknown one, and counts the rest`, () => {
    const options = Array.from({ length: UNKNOWN_OPTIONS_SHOWN + 4 }, (_, index) => `К${index}`);

    const lines = unknownText(
      { kind: 'unknown', field: 'departure', values: ['Караганда'], options },
      t,
    );

    expect(lines[0]).toBe('Такого города вылета у поставщиков нет: Караганда.');
    expect(lines[1]).toMatch(/^Есть: К0, К1, .* К29 и ещё 4$/);
  });

  it('shows no list when there is nothing to offer', () => {
    expect(
      unknownText({ kind: 'unknown', field: 'meals', values: ['HB', 'FB'], options: [] }, t),
    ).toEqual(['Такого питания нет: HB, FB.']);
  });
});
```

Создайте `apps/admin/src/pages/search-page.spec.tsx`:

```tsx
import type {
  OfferSummary,
  RecheckResponse,
  SearchOptionsResponse,
  SearchResults,
} from '@amin/contracts';
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { formatDateTime, formatDay } from '../format.js';
import { bishkekDate } from '../search/search-form-values.js';
import { type FetchMock, mockFetch } from '../test/fetch-mock.js';
import { MANAGER, renderApp } from '../test/render-app.js';

/** A manager without the admin role: the search is theirs too. */
const STAFF = { ...MANAGER, id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d11', role: 'manager' } as const;

const SEARCH_ID = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f00';
const SEARCHED_AT = '2026-10-08T05:00:00.000Z';
const CHECKED_AT = '2026-10-08T05:10:00.000Z';
const CHECK_IN = bishkekDate(30);

const offer = (n: number, fields: Partial<OfferSummary> = {}): OfferSummary => ({
  id: `019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f${String(n).padStart(2, '0')}`,
  supplier: 'kompas',
  hotel: `Hotel ${n}`,
  resort: 'Анталья',
  stars: 5,
  category: '*****',
  room: 'Standard Room',
  meal: 'AI',
  checkIn: CHECK_IN,
  nights: 7,
  adults: 2,
  childrenAges: [],
  price: 1000 + n,
  currency: 'USD',
  priceKgs: (1000 + n) * 87.5,
  kgsRate: 87.5,
  hotelAvailability: 'yes',
  flightThere: 'few',
  flightBack: 'request',
  instantConfirmation: true,
  ...fields,
});

const RESULTS: SearchResults = {
  kind: 'results',
  searchId: SEARCH_ID,
  partial: false,
  cached: false,
  searchedAt: SEARCHED_AT,
  suppliers: [
    {
      supplier: 'kompas',
      name: 'Kompas',
      outcome: 'ok',
      requests: 1,
      offers: 1,
      narrowed: false,
      busy: false,
      error: null,
      skipReason: null,
    },
    {
      supplier: 'crystalbay',
      name: 'Crystal Bay',
      outcome: 'ok',
      requests: 1,
      offers: 1,
      narrowed: false,
      busy: false,
      error: null,
      skipReason: null,
    },
  ],
  total: 2,
  offers: [
    offer(1),
    offer(2, {
      supplier: 'crystalbay',
      hotel: 'Crystal Rubles',
      category: null,
      stars: null,
      price: 60000,
      currency: 'RUB',
      priceKgs: null,
      kgsRate: null,
      instantConfirmation: null,
    }),
  ],
};

const NO_LISTS: SearchOptionsResponse = {
  departures: [],
  countries: [],
  resorts: [],
  meals: [],
  stars: [],
  unavailable: null,
};

/** The lists the server gives for the city and the country of the query string. */
function optionsFor(url: URL): SearchOptionsResponse {
  const departure = url.searchParams.get('departure');
  const country = url.searchParams.get('country');
  return {
    ...NO_LISTS,
    departures: ['Бишкек', 'Ош'],
    meals: ['AI', 'UAI'],
    ...(departure === 'Бишкек' ? { countries: ['Египет', 'Турция'] } : {}),
    ...(departure === 'Бишкек' && country === 'Турция'
      ? { resorts: ['Анталья', 'Кемер'], stars: [4, 5] }
      : {}),
  };
}

function signedIn(who: typeof MANAGER | typeof STAFF = STAFF): FetchMock {
  const api = mockFetch();
  api.on('GET', '/auth/me', { status: 200, body: who });
  api.on('GET', '/search/options', (_init, url) => ({ status: 200, body: optionsFor(url) }));
  return api;
}

const requests = (api: FetchMock, route: string) =>
  api.calls().filter((call) => call.route === route);

/** Opens the section and chooses Bishkek and Turkey. */
async function chooseTurkey(user: ReturnType<typeof renderApp>['user']) {
  await user.click(await screen.findByRole('combobox', { name: /^Город вылета/ }));
  await user.click(await screen.findByRole('option', { name: 'Бишкек' }));
  await user.click(screen.getByRole('combobox', { name: /^Страна/ }));
  await user.click(await screen.findByRole('option', { name: 'Турция' }));
}

const offersTable = () => screen.findByRole('table', { name: 'Предложения' });

describe('the «Поиск туров» section', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('is in the menu of a manager without the admin role, and of an administrator', async () => {
    for (const who of [STAFF, MANAGER]) {
      signedIn(who);
      const { user, unmount } = renderApp('/');

      await user.click(await screen.findByRole('link', { name: 'Поиск туров' }));

      expect(await screen.findByRole('heading', { name: 'Поиск туров' })).toBeInTheDocument();
      unmount();
      vi.unstubAllGlobals();
    }
  });

  it('offers the countries of the chosen city, then the resorts and stars of the country', async () => {
    const api = signedIn();
    const { user } = renderApp('/search');

    await chooseTurkey(user);
    await user.click(screen.getByRole('combobox', { name: 'Курорты' }));

    expect(await screen.findByRole('option', { name: 'Кемер' })).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: '4★' })).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: '5★' })).toBeInTheDocument();
    expect(requests(api, 'GET /api/search/options').map((call) => call.search)).toEqual([
      '',
      `?departure=${encodeURIComponent('Бишкек')}`,
      `?departure=${encodeURIComponent('Бишкек')}&country=${encodeURIComponent('Турция')}`,
    ]);
  });

  it('searches with what the form says and shows the offers', async () => {
    const api = signedIn();
    api.on('POST', '/search', { status: 200, body: RESULTS });
    const { user } = renderApp('/search');
    await chooseTurkey(user);
    await user.click(screen.getByRole('combobox', { name: 'Курорты' }));
    await user.click(await screen.findByRole('option', { name: 'Кемер' }));
    await user.click(screen.getByRole('checkbox', { name: '5★' }));
    await user.selectOptions(screen.getByRole('combobox', { name: 'Детей' }), '1');
    await user.selectOptions(screen.getByRole('combobox', { name: 'Возраст ребёнка 1' }), '6');
    await user.clear(screen.getByRole('textbox', { name: 'Ночей до' }));
    await user.type(screen.getByRole('textbox', { name: 'Ночей до' }), '9');
    await user.type(screen.getByRole('textbox', { name: 'Бюджет, не дороже' }), '2500');

    await user.click(screen.getByRole('button', { name: 'Искать' }));

    const table = await offersTable();
    expect(requests(api, 'POST /api/search')[0]?.body).toEqual({
      departure: 'Бишкек',
      country: 'Турция',
      resorts: ['Кемер'],
      checkIn: { from: bishkekDate(1), to: bishkekDate(7) },
      nights: { from: 7, to: 9 },
      adults: 2,
      childrenAges: [6],
      meals: [],
      stars: [5],
      budget: { max: 2500, currency: 'USD' },
    });
    expect(screen.getByText('Найдено предложений: 2')).toBeInTheDocument();
    expect(screen.getByText('Kompas: ответил, предложений: 1')).toBeInTheDocument();
    const first = within(table).getByRole('row', { name: /Hotel 1/ });
    expect(within(first).getByText('*****')).toBeInTheDocument();
    expect(within(first).getByText('Standard Room')).toBeInTheDocument();
    expect(within(first).getByText(formatDay(CHECK_IN))).toBeInTheDocument();
    expect(within(first).getByText('7 ноч.')).toBeInTheDocument();
    // The text matcher reads the no-break spaces of the numbers as plain ones.
    expect(within(first).getByText('1 001 USD')).toBeInTheDocument();
    expect(within(first).getByText('≈ 87 588 сом')).toBeInTheDocument();
    expect(within(first).getByText('Отель: есть')).toBeInTheDocument();
    expect(within(first).getByText('Туда: мало')).toBeInTheDocument();
    expect(within(first).getByText('Обратно: под запрос')).toBeInTheDocument();
    expect(within(first).getByText('Мгновенное подтверждение')).toBeInTheDocument();
    expect(within(first).getByText('Kompas')).toBeInTheDocument();
    const second = within(table).getByRole('row', { name: /Crystal Rubles/ });
    expect(within(second).getByText('без звёзд')).toBeInTheDocument();
    expect(within(second).getByText('60 000 RUB')).toBeInTheDocument();
    expect(within(second).getByText('нет курса')).toBeInTheDocument();
    expect(within(second).getByText('Crystal Bay')).toBeInTheDocument();
  });

  it('checks the form before asking the server', async () => {
    const api = signedIn();
    const { user } = renderApp('/search');
    await screen.findByRole('combobox', { name: /^Город вылета/ });
    await user.clear(screen.getByRole('textbox', { name: 'Ночей от' }));
    await user.type(screen.getByRole('textbox', { name: 'Ночей от' }), '12');
    await user.type(screen.getByRole('textbox', { name: 'Бюджет, не дороже' }), 'много');

    await user.click(screen.getByRole('button', { name: 'Искать' }));

    expect(await screen.findByText('Выберите город вылета')).toBeInTheDocument();
    expect(screen.getByText('Выберите страну')).toBeInTheDocument();
    expect(screen.getByText('Ночей от 1 до 30, «от» не больше «до»')).toBeInTheDocument();
    expect(screen.getByText('Бюджет — число больше нуля')).toBeInTheDocument();
    expect(requests(api, 'POST /api/search')).toHaveLength(0);
  });

  it('says that the first date has passed when the server says so', async () => {
    const api = signedIn();
    api.on('POST', '/search', {
      status: 400,
      body: {
        statusCode: 400,
        code: 'VALIDATION_FAILED',
        message: 'Validation failed',
        issues: [{ path: ['checkIn', 'from'], code: 'too_small', message: 'passed' }],
      },
    });
    const { user } = renderApp('/search');
    await chooseTurkey(user);

    await user.click(screen.getByRole('button', { name: 'Искать' }));

    expect(await screen.findByText('Первая дата вылета уже прошла')).toBeInTheDocument();
    expect(requests(api, 'POST /api/search')).toHaveLength(1);
  });

  it('marks partial results and says how each supplier answered', async () => {
    const api = signedIn();
    api.on('POST', '/search', {
      status: 200,
      body: {
        ...RESULTS,
        partial: true,
        cached: true,
        suppliers: [
          { ...RESULTS.suppliers[0]!, outcome: 'partial', narrowed: true },
          { ...RESULTS.suppliers[1]!, outcome: 'failed', offers: 0, error: 'timeout' },
        ],
      },
    });
    const { user } = renderApp('/search');
    await chooseTurkey(user);

    await user.click(screen.getByRole('button', { name: 'Искать' }));

    expect(
      await screen.findByText(
        'Результат может быть неполным: не все поставщики ответили полностью.',
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        'Kompas: ответил не полностью (диапазон слишком широкий, искали в его части), предложений: 1',
      ),
    ).toBeInTheDocument();
    expect(screen.getByText('Crystal Bay: не ответил (не успел ответить)')).toBeInTheDocument();
    expect(
      screen.getByText(
        `Тот же запрос недавно уже искали: показан результат от ${formatDateTime(SEARCHED_AT)}.`,
      ),
    ).toBeInTheDocument();
  });

  it('says that a supplier was busy with our own requests, apart from not answering', async () => {
    const api = signedIn();
    api.on('POST', '/search', {
      status: 200,
      body: {
        ...RESULTS,
        partial: true,
        suppliers: [
          RESULTS.suppliers[0]!,
          {
            ...RESULTS.suppliers[1]!,
            outcome: 'failed',
            offers: 0,
            error: 'timeout',
            busy: true,
          },
        ],
      },
    });
    const { user } = renderApp('/search');
    await chooseTurkey(user);

    await user.click(screen.getByRole('button', { name: 'Искать' }));

    expect(
      await screen.findByText(
        'Crystal Bay: не спрошен вовремя — занято нашими запросами (другие поиски в это же время). Повторите поиск.',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Crystal Bay: не ответил/)).toBeNull();
  });

  it('keeps the search button off while a search runs', async () => {
    const api = signedIn();
    let answer: (response: { status: number; body: unknown }) => void = () => undefined;
    api.on(
      'POST',
      '/search',
      () =>
        new Promise((resolve) => {
          answer = resolve;
        }),
    );
    const { user } = renderApp('/search');
    await chooseTurkey(user);

    await user.click(screen.getByRole('button', { name: 'Искать' }));

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Искать' })).toBeDisabled();
    });
    expect(screen.getByText('Ищем у поставщиков…')).toBeInTheDocument();
    await user.type(screen.getByRole('textbox', { name: 'Ночей до' }), '{Enter}');
    expect(requests(api, 'POST /api/search')).toHaveLength(1);

    answer({ status: 200, body: RESULTS });

    expect(await offersTable()).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Искать' })).toBeEnabled();
  });

  it('says when nothing was found', async () => {
    const api = signedIn();
    api.on('POST', '/search', { status: 200, body: { ...RESULTS, total: 0, offers: [] } });
    const { user } = renderApp('/search');
    await chooseTurkey(user);

    await user.click(screen.getByRole('button', { name: 'Искать' }));

    expect(
      await screen.findByText('Ничего не найдено. Попробуйте другие даты, ночи или условия.'),
    ).toBeInTheDocument();
  });

  it('shows the names that would work in place of one nobody knows', async () => {
    const api = signedIn();
    api.on('POST', '/search', {
      status: 200,
      body: { kind: 'unknown', field: 'resorts', values: ['Сиде'], options: ['Анталья', 'Кемер'] },
    });
    const { user } = renderApp('/search');
    await chooseTurkey(user);

    await user.click(screen.getByRole('button', { name: 'Искать' }));

    expect(await screen.findByText('Таких курортов в этой стране нет: Сиде.')).toBeInTheDocument();
    expect(screen.getByText('Есть: Анталья, Кемер')).toBeInTheDocument();
  });

  it('says that nothing can be searched while the catalogs are empty', async () => {
    const api = mockFetch();
    api.on('GET', '/auth/me', { status: 200, body: STAFF });
    api.on('GET', '/search/options', {
      status: 200,
      body: { ...NO_LISTS, unavailable: 'no_catalog' },
    });
    renderApp('/search');

    expect(
      await screen.findByText(
        'Каталоги поставщиков ещё не загружены: поиск заработает после первого обновления каталога.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Искать' })).toBeDisabled();
  });

  it('reads further pages of the offers', async () => {
    const api = signedIn();
    const firstPage = Array.from({ length: 50 }, (_, index) => offer(index + 1));
    api.on('POST', '/search', {
      status: 200,
      body: { ...RESULTS, total: 51, offers: firstPage },
    });
    api.on('GET', `/searches/${SEARCH_ID}/offers`, {
      status: 200,
      body: { searchId: SEARCH_ID, page: 2, pageSize: 50, total: 51, offers: [offer(51)] },
    });
    const { user } = renderApp('/search');
    await chooseTurkey(user);
    await user.click(screen.getByRole('button', { name: 'Искать' }));
    await offersTable();

    await user.click(screen.getByRole('button', { name: '2' }));

    expect(
      await within(await offersTable()).findByRole('row', { name: /Hotel 51/ }),
    ).toBeInTheDocument();
    expect(requests(api, `GET /api/searches/${SEARCH_ID}/offers`)[0]?.search).toBe('?page=2');
  });

  it.each<[string, Partial<RecheckResponse>, string]>([
    [
      'the same price',
      { status: 'same', newPrice: 1001, newCurrency: 'USD' },
      'Цена та же: 1 001 USD',
    ],
    [
      'a new price',
      { status: 'changed', newPrice: 1100, newCurrency: 'USD', newPriceKgs: 96250, kgsRate: 87.5 },
      'Цена изменилась: 1 100 USD (≈ 96 250 сом)',
    ],
    ['that the offer is gone', { status: 'unavailable' }, 'Предложение больше недоступно'],
    [
      'that the supplier did not answer',
      { status: 'unconfirmed', error: 'timeout' },
      'Не удалось проверить: поставщик не успел ответить',
    ],
  ])('rechecks the price of an offer and shows %s', async (_name, result, text) => {
    const api = signedIn();
    api.on('POST', '/search', { status: 200, body: RESULTS });
    const first = RESULTS.offers[0]!;
    api.on('POST', `/offers/${first.id}/recheck`, {
      status: 200,
      body: {
        offerId: first.id,
        status: 'same',
        price: first.price,
        currency: first.currency,
        newPrice: null,
        newCurrency: null,
        newPriceKgs: null,
        kgsRate: null,
        error: null,
        checkedAt: CHECKED_AT,
        ...result,
      },
    });
    const { user } = renderApp('/search');
    await chooseTurkey(user);
    await user.click(screen.getByRole('button', { name: 'Искать' }));
    const row = within(await offersTable()).getByRole('row', { name: /Hotel 1/ });

    await user.click(within(row).getByRole('button', { name: 'Перепроверить цену' }));

    expect(await within(row).findByText(text)).toBeInTheDocument();
    expect(requests(api, `POST /api/offers/${first.id}/recheck`)).toHaveLength(1);
  });

  it('says that a rechecked offer is no longer kept', async () => {
    const api = signedIn();
    api.on('POST', '/search', { status: 200, body: RESULTS });
    api.on('POST', `/offers/${RESULTS.offers[0]!.id}/recheck`, {
      status: 404,
      body: { statusCode: 404, code: 'OFFER_NOT_FOUND', message: 'Offer not found' },
    });
    const { user } = renderApp('/search');
    await chooseTurkey(user);
    await user.click(screen.getByRole('button', { name: 'Искать' }));
    const row = within(await offersTable()).getByRole('row', { name: /Hotel 1/ });

    await user.click(within(row).getByRole('button', { name: 'Перепроверить цену' }));

    expect(
      await within(row).findByText(
        'Предложение не найдено: результаты поиска хранятся 30 дней. Повторите поиск.',
      ),
    ).toBeInTheDocument();
  });

  it('keeps the form usable when the search fails', async () => {
    const api = signedIn();
    api.on('POST', '/search', { status: 502, text: '<html>Bad Gateway</html>' });
    const { user } = renderApp('/search');
    await chooseTurkey(user);

    await user.click(screen.getByRole('button', { name: 'Искать' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Сервер сейчас не отвечает. Попробуйте ещё раз через минуту.',
    );
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Искать' })).toBeEnabled();
    });
  });
});
```

Новых тестов 34: в `search-form-values.spec.ts` — 13 (`it.each` по восьми неверным формам и пять тестов), в `search-text.spec.ts` — 3, в `search-page.spec.tsx` — 18 (`it.each` по четырём результатам перепроверки).

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `pnpm test`

Expected: FAIL. Не загружаются три новых файла: `Error: Failed to resolve import "./search-form-values.js" from "apps/admin/src/search/search-form-values.spec.ts". Does the file exist?`, то же для `./search-text.js` из `search-text.spec.ts` и для `../search/search-form-values.js` из `search-page.spec.tsx`. Прежние тесты админки с новым `fetch-mock.ts` проходят. Строки `Test Files  3 failed | 95 passed (98)` и `Tests  1401 passed (1401)`.

- [ ] **Step 3: Написать раздел**

Создайте `apps/admin/src/api/search.ts`:

```ts
import {
  type RecheckResponse,
  RecheckResponseSchema,
  type SearchOffersResponse,
  SearchOffersResponseSchema,
  type SearchOptionsQuery,
  type SearchOptionsResponse,
  SearchOptionsResponseSchema,
  type SearchQueryInput,
  type SearchResponse,
  SearchResponseSchema,
} from '@amin/contracts';
import { apiRequest } from './client.js';

/** The lists of the search form for the city and the country chosen so far. */
export function getSearchOptions(
  query: SearchOptionsQuery,
  signal?: AbortSignal,
): Promise<SearchOptionsResponse> {
  const params = new URLSearchParams();
  if (query.departure !== undefined) params.set('departure', query.departure);
  if (query.country !== undefined) params.set('country', query.country);
  const search = params.size === 0 ? '' : `?${params.toString()}`;
  return apiRequest(`/search/options${search}`, { schema: SearchOptionsResponseSchema, signal });
}

/** Searches: up to about 30 seconds, the suppliers are asked while the request waits. */
export function searchTours(body: SearchQueryInput): Promise<SearchResponse> {
  return apiRequest('/search', { method: 'POST', body, schema: SearchResponseSchema });
}

/** A further page of a search's offers. */
export function getSearchOffers(
  searchId: string,
  page: number,
  signal?: AbortSignal,
): Promise<SearchOffersResponse> {
  return apiRequest(`/searches/${encodeURIComponent(searchId)}/offers?page=${page}`, {
    schema: SearchOffersResponseSchema,
    signal,
  });
}

/** Asks the supplier for the offer's price again; nothing is stored. */
export function recheckOffer(offerId: string): Promise<RecheckResponse> {
  return apiRequest(`/offers/${encodeURIComponent(offerId)}/recheck`, {
    method: 'POST',
    schema: RecheckResponseSchema,
  });
}
```

Создайте `apps/admin/src/search/use-search.ts`:

```ts
import type { SearchQueryInput } from '@amin/contracts';
import { keepPreviousData, useMutation, useQuery } from '@tanstack/react-query';
import { getSearchOffers, getSearchOptions, recheckOffer, searchTours } from '../api/search.js';

/** The server keeps the lists a minute; the panel does not ask again sooner. */
const OPTIONS_STALE_MS = 60_000;

/** The lists of the form for the city and the country chosen so far (null: not chosen). */
export function useSearchOptions(departure: string | null, country: string | null) {
  return useQuery({
    queryKey: ['search', 'options', departure, country],
    queryFn: ({ signal }) =>
      getSearchOptions(
        {
          ...(departure === null ? {} : { departure }),
          ...(departure === null || country === null ? {} : { country }),
        },
        signal,
      ),
    staleTime: OPTIONS_STALE_MS,
    // The lists of the previous choice stay on screen while the next ones load.
    placeholderData: keepPreviousData,
  });
}

/** A search. Its result is kept by the page; nothing is cached by the panel. */
export function useSearchTours() {
  return useMutation({ mutationFn: (query: SearchQueryInput) => searchTours(query) });
}

/** Page `page` of a search's offers; page 1 comes with the search, so it is never asked for. */
export function useSearchOffersPage(searchId: string, page: number) {
  return useQuery({
    queryKey: ['search', 'offers', searchId, page],
    queryFn: ({ signal }) => getSearchOffers(searchId, page, signal),
    enabled: page > 1,
    staleTime: Infinity,
    placeholderData: keepPreviousData,
  });
}

/** The recheck of one offer's price. */
export function useRecheckOffer() {
  return useMutation({ mutationFn: (offerId: string) => recheckOffer(offerId) });
}
```

Создайте `apps/admin/src/search/search-form-values.ts`:

```ts
import { type BudgetCurrency, type SearchQuery, SearchQuerySchema } from '@amin/contracts';
import { parseDecimal, TIME_ZONE } from '../format.js';
import type { Messages } from '../i18n/ru.js';

/** What the form holds, as the fields have it: texts and choices. */
export interface SearchFormValues {
  departure: string | null;
  country: string | null;
  resorts: string[];
  /** ISO dates, `YYYY-MM-DD`; empty when cleared. */
  checkInFrom: string;
  checkInTo: string;
  nightsFrom: string;
  nightsTo: string;
  adults: string;
  /** One age per child, as text. */
  childrenAges: string[];
  meals: string[];
  /** The stars chosen, as text (`4`). */
  stars: string[];
  /** Empty: no budget. */
  budget: string;
  budgetCurrency: BudgetCurrency;
}

/** The fields a refusal can point at; each has one message (`search.invalid.*`). */
export type SearchFormField =
  'departure' | 'country' | 'checkIn' | 'nights' | 'adults' | 'children' | 'budget' | 'other';

/** The key of a message under `search.invalid`. */
export type SearchInvalidMessage = keyof Messages['search']['invalid'];

/** The fields refused, each with its message. */
export type SearchFormErrors = Partial<Record<SearchFormField, SearchInvalidMessage>>;

const isoDayFormat = new Intl.DateTimeFormat('en-CA', {
  timeZone: TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** Today in Bishkek, `days` later: `YYYY-MM-DD`. */
export function bishkekDate(days: number, now = new Date()): string {
  const today = isoDayFormat.format(now);
  const date = new Date(`${today}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/** A fresh form: departures from tomorrow for a week, 7 to 10 nights, two adults. */
export function initialSearchForm(now = new Date()): SearchFormValues {
  return {
    departure: null,
    country: null,
    resorts: [],
    checkInFrom: bishkekDate(1, now),
    checkInTo: bishkekDate(7, now),
    nightsFrom: '7',
    nightsTo: '10',
    adults: '2',
    childrenAges: [],
    meals: [],
    stars: [],
    budget: '',
    budgetCurrency: 'USD',
  };
}

/** A whole number as typed; NaN for anything else, so the schema refuses it. */
function integerOf(text: string): number {
  return /^\s*\d+\s*$/.test(text) ? Number(text) : Number.NaN;
}

/** The field of the form an issue of the request points at (`["checkIn", "to"]` → `checkIn`). */
function fieldOf(path: readonly PropertyKey[]): SearchFormField {
  switch (path[0]) {
    case 'departure':
    case 'country':
    case 'checkIn':
    case 'nights':
    case 'adults':
    case 'budget':
      return path[0];
    case 'childrenAges':
      return 'children';
    default:
      return 'other';
  }
}

/**
 * The message key of each refused field (under `search.invalid`), from the issues of the schema or
 * of the server's 400. A first date the server refuses (`too_small`: it has passed; `too_big`: too
 * far ahead) has a message of its own.
 */
export function formErrorsOf(
  issues: readonly { path: readonly PropertyKey[]; code: string }[],
): SearchFormErrors {
  const errors: SearchFormErrors = {};
  for (const issue of issues) {
    const field = fieldOf(issue.path);
    if (errors[field] !== undefined) continue;
    const firstDate = issue.path[0] === 'checkIn' && issue.path[1] === 'from';
    errors[field] =
      firstDate && issue.code === 'too_small'
        ? 'checkInPassed'
        : firstDate && issue.code === 'too_big'
          ? 'checkInTooFar'
          : field;
  }
  return errors;
}

/**
 * The request the form makes, read by the schema the server applies (names trimmed, lists always
 * there); or the fields it refuses. An empty budget is no budget.
 */
export function toSearchQuery(
  values: SearchFormValues,
): { query: SearchQuery } | { errors: SearchFormErrors } {
  const budget = parseDecimal(values.budget);
  const parsed = SearchQuerySchema.safeParse({
    departure: values.departure ?? '',
    country: values.country ?? '',
    resorts: values.resorts,
    checkIn: { from: values.checkInFrom, to: values.checkInTo },
    nights: { from: integerOf(values.nightsFrom), to: integerOf(values.nightsTo) },
    adults: integerOf(values.adults),
    childrenAges: values.childrenAges.map(integerOf),
    meals: values.meals,
    stars: values.stars.map(integerOf),
    ...(budget === undefined ? {} : { budget: { max: budget, currency: values.budgetCurrency } }),
  });
  return parsed.success ? { query: parsed.data } : { errors: formErrorsOf(parsed.error.issues) };
}
```

Создайте `apps/admin/src/search/search-text.ts`:

```ts
import type { RecheckResponse, SearchSupplierStatus, SearchUnknown } from '@amin/contracts';
import type { TFunction } from 'i18next';
import { formatDecimal } from '../format.js';

/** Names of an unknown answer shown at most; the rest are counted. */
export const UNKNOWN_OPTIONS_SHOWN = 30;

/** `1234.5` and `USD` → `1 234,5 USD`. */
export function priceText(price: number, currency: string): string {
  return `${formatDecimal(price)} ${currency}`;
}

/**
 * How a supplier took part in the search, in a sentence. A supplier whose every failure was our own
 * queue (`busy`: the requests waited for slots our other searches held) did not fail to answer:
 * that is said apart from «не ответил».
 */
export function supplierStatusText(status: SearchSupplierStatus, t: TFunction): string {
  const { name, offers } = status;
  if (status.busy && status.outcome === 'failed') return t('search.suppliers.busyFailed', { name });
  const reason = status.busy
    ? t('search.suppliers.busy')
    : status.narrowed
      ? t('search.suppliers.narrowed')
      : status.error === null
        ? ''
        : t(`search.errorKinds.${status.error}`);
  switch (status.outcome) {
    case 'ok':
      return t('search.suppliers.ok', { name, offers });
    case 'partial':
      return t('search.suppliers.partial', { name, offers, reason });
    case 'failed':
      return t('search.suppliers.failed', { name, reason });
    case 'not_searched':
      return t('search.suppliers.notSearched', {
        name,
        reason: status.skipReason === null ? '' : t(`search.skipReasons.${status.skipReason}`),
      });
  }
}

/** A name no supplier knows: what was not found, and the names that would work there. */
export function unknownText(unknown: SearchUnknown, t: TFunction): string[] {
  const lines: string[] = [
    t(`search.unknown.${unknown.field}`, { values: unknown.values.join(', ') }),
  ];
  if (unknown.options.length > 0) {
    const shown = unknown.options.slice(0, UNKNOWN_OPTIONS_SHOWN).join(', ');
    const rest = unknown.options.length - UNKNOWN_OPTIONS_SHOWN;
    lines.push(
      t('search.unknown.options', {
        options: rest > 0 ? t('search.unknown.more', { options: shown, count: rest }) : shown,
      }),
    );
  }
  return lines;
}

/** What a recheck found, in a sentence, and the colour to show it in. */
export function recheckText(
  result: RecheckResponse,
  t: TFunction,
): { text: string; color: string } {
  switch (result.status) {
    case 'same':
      return {
        text: t('search.recheck.same', { price: priceText(result.price, result.currency) }),
        color: 'green',
      };
    case 'changed': {
      const price = priceText(
        result.newPrice ?? result.price,
        result.newCurrency ?? result.currency,
      );
      const kgs =
        result.newPriceKgs === null
          ? ''
          : ` (${t('search.results.priceKgs', { value: formatDecimal(result.newPriceKgs, 0) })})`;
      return { text: t('search.recheck.changed', { price: price + kgs }), color: 'orange' };
    }
    case 'unavailable':
      return { text: t('search.recheck.unavailable'), color: 'red' };
    case 'unconfirmed':
      return {
        text:
          result.error === null
            ? t('search.recheck.unconfirmedOff')
            : t('search.recheck.unconfirmed', { reason: t(`search.errorKinds.${result.error}`) }),
        color: 'gray',
      };
  }
}
```

Создайте `apps/admin/src/search/search-form.tsx`:

```tsx
import {
  BUDGET_CURRENCIES,
  SEARCH_MAX_ADULTS,
  SEARCH_MAX_CHILD_AGE,
  SEARCH_MAX_CHILDREN,
  SEARCH_MAX_MEALS,
  SEARCH_MAX_RESORTS,
  type SearchQuery,
} from '@amin/contracts';
import {
  Alert,
  Button,
  Checkbox,
  Group,
  MultiSelect,
  NativeSelect,
  Select,
  SimpleGrid,
  Stack,
  Text,
  TextInput,
} from '@mantine/core';
import { type FormEvent, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { errorMessage } from '../api/error-message.js';
import {
  initialSearchForm,
  type SearchFormErrors,
  type SearchFormField,
  type SearchFormValues,
  toSearchQuery,
} from './search-form-values.js';
import { useSearchOptions } from './use-search.js';

/** `0` to `n` as the options of a native select. */
const numbers = (from: number, to: number): string[] =>
  Array.from({ length: to - from + 1 }, (_, index) => String(from + index));

/**
 * The search form. Its lists come from the catalogs (`GET /api/search/options`): the departure
 * cities and meal groups at once, the countries once a city is chosen, the resorts and the stars
 * once a country is. Choosing another city clears the country and what depends on it. The request
 * is checked with the server's schema before it is sent; `serverErrors` are the fields the server
 * refused all the same (a first date that has passed meanwhile).
 */
export function SearchForm({
  pending,
  serverErrors,
  onSearch,
}: {
  pending: boolean;
  serverErrors: SearchFormErrors;
  onSearch: (query: SearchQuery) => void;
}) {
  const { t } = useTranslation();
  const [values, setValues] = useState<SearchFormValues>(() => initialSearchForm());
  const [errors, setErrors] = useState<SearchFormErrors>({});
  const options = useSearchOptions(values.departure, values.country);
  const lists = options.data;
  // While the lists of a new choice load, the previous ones stay (keepPreviousData): the cities and
  // the meal groups do not depend on the choice, the countries, resorts and stars do — those wait.
  const chosenLists = options.isPlaceholderData ? undefined : lists;
  const shown = { ...serverErrors, ...errors };
  const errorOf = (field: SearchFormField) => {
    const key = shown[field];
    return key === undefined ? undefined : t(`search.invalid.${key}`);
  };

  const set = (change: Partial<SearchFormValues>) => {
    setValues((current) => ({ ...current, ...change }));
  };

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    // One search at a time: the button is off while one runs, and Enter in a field must not start
    // a second one either.
    if (pending) return;
    const result = toSearchQuery(values);
    if ('errors' in result) {
      setErrors(result.errors);
      return;
    }
    setErrors({});
    onSearch(result.query);
  };

  return (
    <form onSubmit={onSubmit} noValidate aria-label={t('search.title')}>
      <Stack>
        {options.isError && lists === undefined && (
          <Group>
            <Alert color="red" role="alert">
              {errorMessage(options.error, t)}
            </Alert>
            <Button variant="default" onClick={() => void options.refetch()}>
              {t('errors.retry')}
            </Button>
          </Group>
        )}
        {lists?.unavailable != null && (
          <Alert color="yellow">{t(`search.unavailable.${lists.unavailable}`)}</Alert>
        )}
        <SimpleGrid cols={{ base: 1, sm: 3 }}>
          <Select
            label={t('search.form.departure')}
            data={lists?.departures ?? []}
            value={values.departure}
            onChange={(departure) => set({ departure, country: null, resorts: [], stars: [] })}
            searchable
            required
            error={errorOf('departure')}
          />
          <Select
            label={t('search.form.country')}
            data={values.departure === null ? [] : (chosenLists?.countries ?? [])}
            value={values.country}
            onChange={(country) => set({ country, resorts: [], stars: [] })}
            disabled={values.departure === null}
            searchable
            required
            error={errorOf('country')}
          />
          <MultiSelect
            label={t('search.form.resorts')}
            placeholder={values.resorts.length === 0 ? t('search.form.anyResort') : undefined}
            data={values.country === null ? [] : (chosenLists?.resorts ?? [])}
            value={values.resorts}
            onChange={(resorts) => set({ resorts })}
            maxValues={SEARCH_MAX_RESORTS}
            disabled={values.country === null}
            searchable
          />
        </SimpleGrid>
        <SimpleGrid cols={{ base: 2, sm: 4 }}>
          <TextInput
            type="date"
            label={t('search.form.checkInFrom')}
            value={values.checkInFrom}
            onChange={(event) => set({ checkInFrom: event.currentTarget.value })}
            error={errorOf('checkIn')}
          />
          <TextInput
            type="date"
            label={t('search.form.checkInTo')}
            value={values.checkInTo}
            onChange={(event) => set({ checkInTo: event.currentTarget.value })}
          />
          <TextInput
            label={t('search.form.nightsFrom')}
            inputMode="numeric"
            value={values.nightsFrom}
            onChange={(event) => set({ nightsFrom: event.currentTarget.value })}
            error={errorOf('nights')}
          />
          <TextInput
            label={t('search.form.nightsTo')}
            inputMode="numeric"
            value={values.nightsTo}
            onChange={(event) => set({ nightsTo: event.currentTarget.value })}
          />
        </SimpleGrid>
        <Group align="flex-start">
          <NativeSelect
            label={t('search.form.adults')}
            data={numbers(1, SEARCH_MAX_ADULTS)}
            value={values.adults}
            onChange={(event) => set({ adults: event.currentTarget.value })}
            error={errorOf('adults')}
          />
          <NativeSelect
            label={t('search.form.children')}
            data={numbers(0, SEARCH_MAX_CHILDREN)}
            value={String(values.childrenAges.length)}
            onChange={(event) => {
              const count = Number(event.currentTarget.value);
              set({
                childrenAges: Array.from(
                  { length: count },
                  (_, index) => values.childrenAges[index] ?? '',
                ),
              });
            }}
            error={errorOf('children')}
          />
          {values.childrenAges.map((age, index) => (
            <NativeSelect
              // A child is its place in the list: the list grows and shrinks only at its end.
              key={index}
              label={t('search.form.childAge', { number: index + 1 })}
              data={[{ value: '', label: '—' }, ...numbers(0, SEARCH_MAX_CHILD_AGE)]}
              value={age}
              onChange={(event) => {
                const childrenAges = [...values.childrenAges];
                childrenAges[index] = event.currentTarget.value;
                set({ childrenAges });
              }}
            />
          ))}
        </Group>
        <SimpleGrid cols={{ base: 1, sm: 3 }}>
          <MultiSelect
            label={t('search.form.meals')}
            placeholder={values.meals.length === 0 ? t('search.form.anyMeal') : undefined}
            data={lists?.meals ?? []}
            value={values.meals}
            onChange={(meals) => set({ meals })}
            maxValues={SEARCH_MAX_MEALS}
            searchable
          />
          <TextInput
            label={t('search.form.budget')}
            inputMode="decimal"
            value={values.budget}
            onChange={(event) => set({ budget: event.currentTarget.value })}
            error={errorOf('budget')}
          />
          <NativeSelect
            label={t('search.form.budgetCurrency')}
            data={[...BUDGET_CURRENCIES]}
            value={values.budgetCurrency}
            onChange={(event) => {
              const chosen = event.currentTarget.value;
              set({
                budgetCurrency: BUDGET_CURRENCIES.find((currency) => currency === chosen) ?? 'USD',
              });
            }}
          />
        </SimpleGrid>
        {values.country !== null && (chosenLists?.stars.length ?? 0) > 0 && (
          <Checkbox.Group
            label={t('search.form.stars')}
            value={values.stars}
            onChange={(stars) => set({ stars })}
          >
            <Group mt="xs">
              {chosenLists?.stars.map((stars) => (
                <Checkbox
                  key={stars}
                  value={String(stars)}
                  label={t('search.form.star', { value: stars })}
                />
              ))}
            </Group>
          </Checkbox.Group>
        )}
        {shown.other !== undefined && (
          <Text c="red" size="sm">
            {t('search.invalid.other')}
          </Text>
        )}
        <Group>
          <Button type="submit" loading={pending} disabled={pending || lists?.unavailable != null}>
            {t('search.form.submit')}
          </Button>
          {pending && <Text c="dimmed">{t('search.form.searching')}</Text>}
        </Group>
      </Stack>
    </form>
  );
}
```

Создайте `apps/admin/src/search/search-results.tsx`:

```tsx
import {
  type OfferSummary,
  SEARCH_PAGE_SIZE,
  SearchErrorCode,
  type SearchResults,
} from '@amin/contracts';
import { Alert, Badge, Button, Group, Pagination, Stack, Table, Text } from '@mantine/core';
import type { TFunction } from 'i18next';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { isApiRequestError } from '../api/client.js';
import { errorMessage } from '../api/error-message.js';
import { formatDateTime, formatDay, formatDecimal } from '../format.js';
import { priceText, recheckText, supplierStatusText } from './search-text.js';
import { useRecheckOffer, useSearchOffersPage } from './use-search.js';

/** The text of a failed request of the results: a search or an offer that is gone has its own. */
function resultsErrorMessage(error: unknown, t: TFunction): string {
  if (isApiRequestError(error, SearchErrorCode.offerNotFound)) {
    return t('search.errors.offerNotFound');
  }
  if (isApiRequestError(error, SearchErrorCode.searchNotFound)) {
    return t('search.errors.searchNotFound');
  }
  return errorMessage(error, t);
}

/** Places in the hotel and on the flights, and an instant confirmation. */
function PlacesCell({ offer }: { offer: OfferSummary }) {
  const { t } = useTranslation();
  const place = (key: 'hotelPlaces' | 'flightThere' | 'flightBack', value: string) => (
    <Text size="xs">{t(`search.results.${key}`, { value })}</Text>
  );
  return (
    <Stack gap={0}>
      {place('hotelPlaces', t(`search.availability.${offer.hotelAvailability}`))}
      {place('flightThere', t(`search.availability.${offer.flightThere}`))}
      {place('flightBack', t(`search.availability.${offer.flightBack}`))}
      {offer.instantConfirmation === true && (
        <Badge size="xs" color="green" variant="light">
          {t('search.results.instant')}
        </Badge>
      )}
    </Stack>
  );
}

/** «Перепроверить цену» and what it found. Each offer has its own. */
function RecheckCell({ offer }: { offer: OfferSummary }) {
  const { t } = useTranslation();
  const recheck = useRecheckOffer();
  const found = recheck.data === undefined ? undefined : recheckText(recheck.data, t);
  return (
    <Stack gap={4} align="flex-start">
      <Button
        size="xs"
        variant="light"
        loading={recheck.isPending}
        onClick={() => recheck.mutate(offer.id)}
      >
        {t('search.recheck.open')}
      </Button>
      {found && (
        <Text size="xs" c={found.color}>
          {found.text}
        </Text>
      )}
      {recheck.error && (
        <Text size="xs" c="red" role="alert">
          {resultsErrorMessage(recheck.error, t)}
        </Text>
      )}
    </Stack>
  );
}

function OfferRow({ offer, supplierName }: { offer: OfferSummary; supplierName: string }) {
  const { t } = useTranslation();
  return (
    <Table.Tr>
      <Table.Td>
        <Text fw={500}>{offer.hotel}</Text>
        <Text size="xs" c="dimmed">
          {offer.category ?? t('search.results.noStars')}
        </Text>
      </Table.Td>
      <Table.Td>{offer.resort}</Table.Td>
      <Table.Td>
        <Text size="sm">{offer.room}</Text>
        <Text size="xs" c="dimmed">
          {offer.meal}
        </Text>
      </Table.Td>
      <Table.Td>
        <Text size="sm">{formatDay(offer.checkIn)}</Text>
        <Text size="xs" c="dimmed">
          {t('search.results.nights', { value: offer.nights })}
        </Text>
      </Table.Td>
      <Table.Td>
        <Text fw={500}>{priceText(offer.price, offer.currency)}</Text>
        <Text size="xs" c="dimmed">
          {offer.priceKgs === null
            ? t('search.results.noKgs')
            : t('search.results.priceKgs', { value: formatDecimal(offer.priceKgs, 0) })}
        </Text>
      </Table.Td>
      <Table.Td>
        <PlacesCell offer={offer} />
      </Table.Td>
      <Table.Td>{supplierName}</Table.Td>
      <Table.Td>
        <RecheckCell offer={offer} />
      </Table.Td>
    </Table.Tr>
  );
}

/**
 * The results of a search: whether they may be incomplete and how each supplier answered, then
 * the offers by price, a page at a time (the first came with the search, the others are asked
 * for), each with its recheck.
 */
export function SearchResultsView({ results }: { results: SearchResults }) {
  const { t } = useTranslation();
  const [page, setPage] = useState(1);
  const later = useSearchOffersPage(results.searchId, page);
  const pages = Math.max(1, Math.ceil(results.total / SEARCH_PAGE_SIZE));
  const offers = page === 1 ? results.offers : (later.data?.offers ?? []);
  const names = new Map(results.suppliers.map((status) => [status.supplier, status.name]));

  return (
    <Stack>
      {results.partial && (
        <Alert color="yellow" title={t('search.results.partial')}>
          <Stack gap={2}>
            {results.suppliers.map((status) => (
              <Text key={status.supplier} size="sm">
                {supplierStatusText(status, t)}
              </Text>
            ))}
          </Stack>
        </Alert>
      )}
      {!results.partial && (
        <Stack gap={2}>
          {results.suppliers.map((status) => (
            <Text key={status.supplier} size="sm" c="dimmed">
              {supplierStatusText(status, t)}
            </Text>
          ))}
        </Stack>
      )}
      {results.cached && (
        <Text size="sm" c="dimmed">
          {t('search.results.cached', { date: formatDateTime(results.searchedAt) })}
        </Text>
      )}
      {results.total === 0 ? (
        <Text>{t('search.results.empty')}</Text>
      ) : (
        <>
          <Text fw={500}>{t('search.results.found', { value: results.total })}</Text>
          {later.isError && page > 1 && (
            <Alert color="red" role="alert">
              {resultsErrorMessage(later.error, t)}
            </Alert>
          )}
          <Table.ScrollContainer minWidth={1100}>
            <Table striped aria-label={t('search.results.title')}>
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>{t('search.results.hotel')}</Table.Th>
                  <Table.Th>{t('search.results.resort')}</Table.Th>
                  <Table.Th>{t('search.results.room')}</Table.Th>
                  <Table.Th>{t('search.results.dates')}</Table.Th>
                  <Table.Th>{t('search.results.price')}</Table.Th>
                  <Table.Th>{t('search.results.places')}</Table.Th>
                  <Table.Th>{t('search.results.supplier')}</Table.Th>
                  <Table.Th>{t('search.results.recheck')}</Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {offers.map((offer) => (
                  <OfferRow
                    key={offer.id}
                    offer={offer}
                    supplierName={names.get(offer.supplier) ?? offer.supplier}
                  />
                ))}
              </Table.Tbody>
            </Table>
          </Table.ScrollContainer>
          {pages > 1 && (
            <Group justify="center">
              <Pagination total={pages} value={page} onChange={setPage} />
            </Group>
          )}
        </>
      )}
    </Stack>
  );
}
```

Создайте `apps/admin/src/pages/search-page.tsx`:

```tsx
import type { SearchQuery, SearchResponse } from '@amin/contracts';
import { Alert, Stack, Text, Title } from '@mantine/core';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { isApiRequestError } from '../api/client.js';
import { errorMessage } from '../api/error-message.js';
import { SearchForm } from '../search/search-form.js';
import { formErrorsOf, type SearchFormErrors } from '../search/search-form-values.js';
import { SearchResultsView } from '../search/search-results.js';
import { unknownText } from '../search/search-text.js';
import { useSearchTours } from '../search/use-search.js';

/** What a search answered, other than results: a name nobody knows, or nobody to ask. */
function SearchNotice({ response }: { response: Exclude<SearchResponse, { kind: 'results' }> }) {
  const { t } = useTranslation();
  if (response.kind === 'unavailable') {
    return <Alert color="yellow">{t(`search.unavailable.${response.reason}`)}</Alert>;
  }
  return (
    <Alert color="yellow">
      <Stack gap={2}>
        {unknownText(response, t).map((line) => (
          <Text key={line} size="sm">
            {line}
          </Text>
        ))}
      </Stack>
    </Alert>
  );
}

/**
 * The «Поиск туров» section, for every signed-in manager: the form, then what the search found.
 * The form keeps what was typed; the results show until the next search starts, and the search
 * button stays off while one runs.
 */
export function SearchPage() {
  const { t } = useTranslation();
  const search = useSearchTours();
  const [serverErrors, setServerErrors] = useState<SearchFormErrors>({});

  const onSearch = (query: SearchQuery) => {
    setServerErrors({});
    search.mutate(query, {
      onError: (error) => {
        if (isApiRequestError(error, 'VALIDATION_FAILED')) {
          setServerErrors(formErrorsOf(error.body?.issues ?? []));
        }
      },
    });
  };

  const response = search.data;
  return (
    <Stack>
      <Stack gap={4}>
        <Title order={2}>{t('search.title')}</Title>
        <Text c="dimmed">{t('search.intro')}</Text>
      </Stack>
      <SearchForm pending={search.isPending} serverErrors={serverErrors} onSearch={onSearch} />
      {search.error && !isApiRequestError(search.error, 'VALIDATION_FAILED') && (
        <Alert color="red" role="alert">
          {errorMessage(search.error, t)}
        </Alert>
      )}
      {response?.kind === 'results' && (
        <SearchResultsView key={response.searchId} results={response} />
      )}
      {response !== undefined && response.kind !== 'results' && (
        <SearchNotice response={response} />
      )}
    </Stack>
  );
}
```

Замените содержимое `apps/admin/src/i18n/ru.ts` целиком на:

```ts
/**
 * Every text of the interface. A second language is a second file with the same keys
 * (`satisfies Messages` keeps them in step).
 */
export const ru = {
  app: {
    name: 'Amin',
    loading: 'Загрузка…',
    // A section loaded on demand that failed (layout/section-boundary.tsx).
    updated: 'Админка обновилась — обновите страницу.',
    sectionFailed:
      'Раздел не открылся из-за ошибки. Обновите страницу; если не поможет, сообщите разработчику.',
    reload: 'Обновить страницу',
  },
  login: {
    title: 'Вход в админку',
    email: 'Почта',
    password: 'Пароль',
    submit: 'Войти',
    invalidEmail: 'Введите адрес почты',
    passwordRequired: 'Введите пароль',
    passwordTooLong: 'Не длиннее {{max}} символов',
    invalidCredentials: 'Неверная почта или пароль',
    tooManyAttempts: 'Слишком много неудачных попыток. Попробуйте через {{minutes}} мин.',
  },
  changePassword: {
    title: 'Смена пароля',
    required: 'Пароль выдан администратором. Задайте свой, чтобы продолжить.',
    current: 'Текущий пароль',
    currentRequired: 'Введите текущий пароль',
    new: 'Новый пароль',
    confirm: 'Новый пароль ещё раз',
    hint: 'От {{min}} до {{max}} символов',
    submit: 'Сменить пароль',
    tooShort: 'Не короче {{min}} символов',
    tooLong: 'Не длиннее {{max}} символов',
    mismatch: 'Пароли не совпадают',
    invalidCurrent: 'Текущий пароль неверен',
    unchanged: 'Новый пароль совпадает с текущим',
    done: 'Пароль изменён. Остальные сеансы завершены.',
  },
  layout: {
    home: 'Главная',
    search: 'Поиск туров',
    changePassword: 'Сменить пароль',
    managers: 'Менеджеры',
    suppliers: 'Поставщики',
    settings: 'Настройки',
    logout: 'Выйти',
    logoutFailed: 'Не удалось выйти: сеанс ещё открыт. Повторите попытку.',
    menu: 'Меню',
  },
  roles: {
    manager: 'Менеджер',
    admin: 'Администратор',
  },
  home: {
    greeting: 'Здравствуйте, {{name}}',
  },
  managers: {
    title: 'Менеджеры',
    name: 'Имя',
    email: 'Почта',
    role: 'Роль',
    status: 'Состояние',
    createdAt: 'Создан',
    you: '(вы)',
    active: 'Работает',
    inactive: 'Отключён',
    mustChangePassword: 'Ждёт смены пароля',
    actions: 'Действия',
    cancel: 'Отмена',
    form: {
      invalidEmail: 'Введите адрес почты',
      nameRequired: 'Введите имя (до {{max}} символов)',
    },
    create: {
      open: 'Добавить менеджера',
      title: 'Новый менеджер',
      submit: 'Добавить',
    },
    edit: {
      open: 'Изменить',
      title: 'Изменить учётную запись',
      submit: 'Сохранить',
      ownRole: 'Свою роль изменить нельзя',
    },
    switchOff: {
      open: 'Отключить',
      title: 'Отключить учётную запись',
      message:
        'Учётная запись «{{name}}» будет отключена: войти с ней нельзя, все её сеансы завершатся сразу. Включить её можно в любой момент.',
      submit: 'Отключить',
    },
    switchOn: 'Включить',
    reset: {
      open: 'Сбросить пароль',
      title: 'Сбросить пароль',
      message:
        'Для «{{name}}» будет выдан новый пароль: текущий перестанет действовать, все сеансы завершатся, при входе нужно будет задать свой.',
      submit: 'Выдать новый пароль',
    },
    issued: {
      title: 'Пароль выдан',
      intro: 'Пароль для «{{name}}»:',
      password: 'Выданный пароль',
      copy: 'Скопировать',
      copied: 'Скопировано',
      once: 'Пароль показывается один раз. Передайте его менеджеру: при первом входе он задаст свой.',
      done: 'Готово',
    },
    errors: {
      emailTaken: 'Эта почта уже занята',
      notFound: 'Учётная запись не найдена: возможно, её уже изменили. Обновите страницу.',
      ownAccess: 'Свою роль изменить и себя отключить нельзя',
      ownPassword: 'Свой пароль меняйте в разделе «Сменить пароль»',
    },
  },
  settings: {
    title: 'Настройки',
    intro: 'Изменение применяется без перезапуска: везде — не позже чем через минуту.',
    groups: {
      search: 'Поиск',
      business: 'Бизнес',
    },
    // One entry per setting of SETTINGS (@amin/contracts), by its key: `search.cacheMinutes` is
    // `items.search.cacheMinutes`. A test checks that every setting has its label and hint.
    items: {
      search: {
        supplierTimeoutSeconds: {
          label: 'Время на запрос к поставщику',
          hint: 'Сколько ждать ответа поставщика, считая очередь к нему. Запрос дольше считается неудачным.',
        },
        supplierConcurrency: {
          label: 'Одновременных запросов к поставщику',
          hint: 'Сколько запросов к одному поставщику идут одновременно в каждом процессе (сайт и фоновые задачи — отдельно). Остальные ждут очереди.',
        },
        supplierMaxResponseMebibytes: {
          label: 'Предел размера ответа поставщика',
          hint: 'Ответ больше этого не дочитывается, и запрос считается неудачным.',
        },
        maxRequestsPerSearch: {
          label: 'Запросов к поставщикам на один поиск',
          hint: 'Широкий диапазон дат делится на окна; запросов у всех поставщиков вместе — не больше этого числа.',
        },
        cacheMinutes: {
          label: 'Срок кеша поиска',
          hint: 'Сколько повтор того же поиска получает готовый результат без запросов к поставщикам. 0 — кеш не используется.',
        },
        offersForAi: {
          label: 'Предложений для AI',
          hint: 'Сколько лучших предложений поиска получает AI.',
        },
      },
      business: {
        kgsRates: {
          label: 'Курс сома',
          hint: 'Сколько сомов за единицу валюты поставщика. По нему считается справочная цена в сомах; у валюты без курса цены в сомах нет.',
        },
      },
    },
    units: {
      seconds: '{{value}} с',
      minutes: '{{value}} мин',
      mebibytes: '{{value}} МиБ',
      count: '{{value}}',
    },
    setting: 'Настройка',
    value: 'Значение',
    default: 'По умолчанию',
    state: 'Состояние',
    actions: 'Действия',
    byDefault: 'Как по умолчанию',
    overridden: 'Изменена',
    changedBy: '{{date}}, {{name}}',
    storedValueIgnored: 'Сохранённое значение не подходит — действует значение по умолчанию',
    noRates: 'не задан',
    reset: 'Сбросить',
    edit: {
      open: 'Изменить',
      submit: 'Сохранить',
      cancel: 'Отмена',
      integerRange: 'Целое число от {{min}} до {{max}}',
      integerInvalid: 'Введите целое число от {{min}} до {{max}}',
      ratesHint: 'Сомов за единицу валюты. Пустое поле — курса нет.',
      rateLabel: '{{currency}}',
      rateInvalid: 'Число от {{min}} до {{max}}, не больше {{digits}} знаков после запятой',
    },
    history: {
      title: 'Журнал изменений',
      when: 'Когда',
      setting: 'Настройка',
      from: 'Было',
      to: 'Стало',
      who: 'Кто',
      noManager: '—',
      default: 'по умолчанию',
      empty: 'Изменений ещё не было.',
      more: 'Показать ещё',
    },
    errors: {
      notFound: 'Такой настройки нет: возможно, админка устарела. Обновите страницу.',
      invalid: 'Сервер не принял значение. Обновите страницу и проверьте его.',
    },
  },
  search: {
    title: 'Поиск туров',
    intro:
      'Поиск спрашивает всех включённых поставщиков сразу и может занять до 30 секунд. Цена — в валюте поставщика, в сомах — справочно, по курсу из настроек.',
    form: {
      departure: 'Город вылета',
      country: 'Страна',
      resorts: 'Курорты',
      anyResort: 'Любой',
      checkInFrom: 'Вылет с',
      checkInTo: 'Вылет по',
      nightsFrom: 'Ночей от',
      nightsTo: 'Ночей до',
      adults: 'Взрослых',
      children: 'Детей',
      childAge: 'Возраст ребёнка {{number}}',
      meals: 'Питание',
      anyMeal: 'Любое',
      stars: 'Звёзды',
      star: '{{value}}★',
      budget: 'Бюджет, не дороже',
      budgetCurrency: 'Валюта бюджета',
      submit: 'Искать',
      searching: 'Ищем у поставщиков…',
    },
    invalid: {
      departure: 'Выберите город вылета',
      country: 'Выберите страну',
      checkIn: 'Даты вылета: первая не позже последней, не больше 31 дня',
      checkInPassed: 'Первая дата вылета уже прошла',
      checkInTooFar: 'Первая дата вылета — не дальше чем через 18 месяцев',
      nights: 'Ночей от 1 до 30, «от» не больше «до»',
      adults: 'Взрослых от 1 до 9',
      children: 'Не больше трёх детей от 0 до 17 лет',
      budget: 'Бюджет — число больше нуля',
      other: 'Проверьте поля формы',
    },
    unavailable: {
      no_suppliers:
        'Искать сейчас не у кого: ни один поставщик не включён и не настроен (раздел «Поставщики»).',
      no_catalog:
        'Каталоги поставщиков ещё не загружены: поиск заработает после первого обновления каталога.',
    },
    unknown: {
      departure: 'Такого города вылета у поставщиков нет: {{values}}.',
      country: 'Из этого города не продают: {{values}}.',
      resorts: 'Таких курортов в этой стране нет: {{values}}.',
      meals: 'Такого питания нет: {{values}}.',
      options: 'Есть: {{options}}',
      more: '{{options}} и ещё {{count}}',
    },
    results: {
      title: 'Предложения',
      found: 'Найдено предложений: {{value}}',
      empty: 'Ничего не найдено. Попробуйте другие даты, ночи или условия.',
      cached: 'Тот же запрос недавно уже искали: показан результат от {{date}}.',
      partial: 'Результат может быть неполным: не все поставщики ответили полностью.',
      hotel: 'Отель',
      resort: 'Курорт',
      room: 'Номер и питание',
      dates: 'Вылет',
      nights: '{{value}} ноч.',
      price: 'Цена',
      priceKgs: '≈ {{value}} сом',
      noKgs: 'нет курса',
      places: 'Места',
      supplier: 'Поставщик',
      recheck: 'Перепроверка',
      noStars: 'без звёзд',
      hotelPlaces: 'Отель: {{value}}',
      flightThere: 'Туда: {{value}}',
      flightBack: 'Обратно: {{value}}',
      instant: 'Мгновенное подтверждение',
    },
    // Places left (OFFER_AVAILABILITY, @amin/contracts).
    availability: {
      yes: 'есть',
      few: 'мало',
      request: 'под запрос',
      no: 'нет',
      unknown: 'неизвестно',
    },
    suppliers: {
      ok: '{{name}}: ответил, предложений: {{offers}}',
      partial: '{{name}}: ответил не полностью ({{reason}}), предложений: {{offers}}',
      failed: '{{name}}: не ответил ({{reason}})',
      notSearched: '{{name}}: не спрошен ({{reason}})',
      narrowed: 'диапазон слишком широкий, искали в его части',
      busy: 'занято нашими запросами',
      busyFailed:
        '{{name}}: не спрошен вовремя — занято нашими запросами (другие поиски в это же время). Повторите поиск.',
    },
    // Why a supplier was not asked (SEARCH_SKIP_REASONS, @amin/contracts).
    skipReasons: {
      resorts: 'у него нет этих курортов',
      meals: 'у него нет такого питания',
      request_cap: 'не хватило предела запросов на поиск',
    },
    // A supplier's failure (SUPPLIER_ERROR_KINDS, @amin/contracts).
    errorKinds: {
      auth: 'не пускает нас',
      timeout: 'не успел ответить',
      bad_request: 'отклонил запрос',
      narrow_range: 'диапазон слишком широкий',
      no_results: 'нет результатов',
      unavailable: 'недоступен',
      unknown: 'непонятный ответ',
    },
    recheck: {
      open: 'Перепроверить цену',
      same: 'Цена та же: {{price}}',
      changed: 'Цена изменилась: {{price}}',
      unavailable: 'Предложение больше недоступно',
      unconfirmed: 'Не удалось проверить: поставщик {{reason}}',
      unconfirmedOff: 'Не удалось проверить: поставщик отключён или не настроен',
    },
    errors: {
      offerNotFound: 'Предложение не найдено: результаты поиска хранятся 30 дней. Повторите поиск.',
      searchNotFound: 'Поиск не найден: результаты хранятся 30 дней. Повторите поиск.',
    },
  },
  suppliers: {
    title: 'Поставщики',
    intro:
      'Отключённого поставщика поиск не спрашивает, его каталог сохраняется. Каталог обновляется сам раз в сутки, ночью.',
    unusedEnv:
      'Заданы переменные {{variables}}, но поставщика с таким номером нет: они не используются. Новый поставщик добавляется в коде.',
    supplier: 'Поставщик',
    connection: 'Подключение',
    catalog: 'Каталог',
    commission: 'Комиссия',
    actions: 'Действия',
    configured: 'Настроен',
    notConfigured: 'Не настроен',
    notConfiguredHint:
      'Не заданы переменные SUPPLIER_{{index}}_BASE_URL и SUPPLIER_{{index}}_API_TOKEN',
    enabled: 'Включён',
    disabled: 'Отключён',
    switchOff: 'Отключить',
    switchOn: 'Включить',
    noCommission: 'не задана',
    percent: '{{value}} %',
    state: {
      working: 'Работает',
      broken: 'Не работает',
      failed: 'Сбой обновления',
      empty: 'Каталог не загружен',
    },
    // How the last catalog sync ended, by `outcome` (CATALOG_SYNC_OUTCOMES, @amin/contracts).
    outcomes: {
      ok: 'Обновлён',
      auth: 'Поставщик не пускает: не принят токен или IP сервера',
      timeout: 'Поставщик не ответил вовремя',
      bad_request: 'Поставщик отклонил запрос',
      narrow_range: 'Поставщик отклонил запрос как слишком широкий',
      no_results: 'Поставщик прислал пустой ответ',
      unavailable: 'Поставщик недоступен',
      unknown: 'Ответ поставщика не удалось разобрать',
      internal: 'Сбой на нашей стороне, подробности — в журнале worker',
      interrupted: 'Обновление прервано (перезапуск или превышение срока)',
    },
    neverSynced: 'Ещё не обновлялся',
    lastSuccess: 'Обновлён {{date}}',
    lastAttempt: 'Последняя попытка {{date}}',
    details: 'Подробности: {{error}}',
    counts:
      'Городов вылета: {{departures}} · стран: {{countries}} · курортов: {{resorts}} · питания: {{meals}} · отелей: {{hotels}}',
    skipped:
      'Не прочитано строк ответа и пропущено — курортов: {{resorts}}, питания: {{meals}}, отелей: {{hotels}}',
    heldAll:
      'Поставщик прислал намного меньше прежнего: каталог оставлен как был. Если повторится при следующем обновлении, изменения примутся.',
    // Countries and cities by the supplier's own ids: the catalog keeps no names for held rows.
    heldCountries:
      'Оставлены активными, хотя поставщик перестал их присылать, — отелей: {{hotels}}, курортов: {{resorts}}; страны (номера у поставщика): {{ids}}. Если повторится, изменения примутся.',
    heldDepartures:
      'Оставлены активными, хотя поставщик перестал их присылать, — направлений: {{routes}}; города вылета (номера у поставщика): {{ids}}. Если повторится, изменения примутся.',
    moreIds: '{{ids}} и ещё {{more}}',
    sync: {
      open: 'Обновить каталог',
      queued: 'В очереди с {{date}}',
      running: 'Обновляется (запрошено {{date}})',
      waitingRetry: 'Попытка не удалась, следующая — {{date}}',
      done: 'Обновление каталога «{{name}}» поставлено в очередь.',
      alreadyQueued: 'Обновление каталога «{{name}}» уже в очереди.',
      alreadyRunning: 'Каталог «{{name}}» уже обновляется.',
      alreadyWaiting:
        'Обновление каталога «{{name}}» уже идёт: попытка не удалась, следующая — {{date}}.',
    },
    edit: {
      title: 'Комиссия: {{name}}',
      label: 'Комиссия, %',
      hint: 'От 0 до 100, не больше двух знаков после запятой. Пустое поле — комиссия не задана.',
      invalid: 'Число от 0 до 100, не больше двух знаков после запятой',
      open: 'Изменить комиссию',
      submit: 'Сохранить',
      cancel: 'Отмена',
    },
    errors: {
      notFound: 'Поставщик не найден: возможно, админка устарела. Обновите страницу.',
      notConfigured:
        'У поставщика не заданы адрес и токен: обновлять каталог не с кем. Их задают на сервере.',
      invalid: 'Сервер не принял значение. Обновите страницу и проверьте его.',
    },
  },
  errors: {
    generic: 'Что-то пошло не так. Повторите попытку.',
    network: 'Нет связи с сервером. Проверьте подключение и повторите.',
    tooManyAttempts: 'Слишком много попыток. Попробуйте через {{minutes}} мин.',
    crossSite: 'Запрос отклонён: откройте админку по её основному адресу.',
    serverUnavailable: 'Сервер сейчас не отвечает. Попробуйте ещё раз через минуту.',
    retry: 'Повторить',
    notFound: 'Такой страницы нет',
    forbidden: 'Нет доступа',
    forbiddenHint: 'Этот раздел доступен только администратору.',
    toHome: 'На главную',
  },
} as const;

type Widen<T> = { [K in keyof T]: T[K] extends string ? string : Widen<T[K]> };
/** The shape every language file must have. */
export type Messages = Widen<typeof ru>;
```

Замените содержимое `apps/admin/src/app.tsx` целиком на:

```tsx
import '@mantine/core/styles.css';
import { MantineProvider } from '@mantine/core';
import { type QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { i18n } from 'i18next';
import { I18nextProvider } from 'react-i18next';
import { useState } from 'react';
import { Navigate, Route, Routes } from 'react-router';
import { RequireRole } from './auth/require-role.js';
import { RequireSession } from './auth/require-session.js';
import { AppLayout } from './layout/app-layout.js';
import { lazySection } from './layout/section-boundary.js';
import { ChangePasswordPage } from './pages/change-password-page.js';
import { HomePage } from './pages/home-page.js';
import { LoginPage } from './pages/login-page.js';
import { NotFoundPage } from './pages/not-found-page.js';
import { useCurrentManager } from './auth/session.js';
import { theme } from './theme.js';

/*
 * The sections are loaded when first opened, each a file of its own (stage 2 plan, section 3):
 * the first screen — sign-in, home — does not wait for them, and the bundle stays small as
 * sections are added. AppLayout shows a loader while one arrives, and a message if its file is
 * gone (section-boundary.tsx).
 */
const ManagersPage = lazySection(() =>
  import('./pages/managers-page.js').then((module) => module.ManagersPage),
);
const SettingsPage = lazySection(() =>
  import('./pages/settings-page.js').then((module) => module.SettingsPage),
);
const SuppliersPage = lazySection(() =>
  import('./pages/suppliers-page.js').then((module) => module.SuppliersPage),
);
const SearchPage = lazySection(() =>
  import('./pages/search-page.js').then((module) => module.SearchPage),
);

/**
 * The password form inside the frame when chosen from the menu, alone when it is required. Once a
 * required change is done (the server says so), the manager goes home: decided from the data, so
 * it does not depend on which component is still on screen when the request finishes.
 */
function ChangePasswordRoute() {
  const me = useCurrentManager();
  const [arrivedForced] = useState(() => me.data?.mustChangePassword === true);
  if (me.data?.mustChangePassword) return <ChangePasswordPage />;
  if (arrivedForced) return <Navigate to="/" replace />;
  return <AppLayout />;
}

export function AppRoutes() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route
        path="/change-password"
        element={
          <RequireSession allowPasswordChangeRequired>
            <ChangePasswordRoute />
          </RequireSession>
        }
      >
        <Route index element={<ChangePasswordPage />} />
      </Route>
      <Route
        element={
          <RequireSession>
            <AppLayout />
          </RequireSession>
        }
      >
        <Route index element={<HomePage />} />
        <Route path="search" element={<SearchPage />} />
        <Route
          path="managers"
          element={
            <RequireRole role="admin">
              <ManagersPage />
            </RequireRole>
          }
        />
        <Route
          path="suppliers"
          element={
            <RequireRole role="admin">
              <SuppliersPage />
            </RequireRole>
          }
        />
        <Route
          path="settings"
          element={
            <RequireRole role="admin">
              <SettingsPage />
            </RequireRole>
          }
        />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}

export interface AppProps {
  i18n: i18n;
  queryClient: QueryClient;
  /** `test`: Mantine without transitions and portals, so tests see dialogs at once. */
  env?: 'default' | 'test';
}

/** Providers around the routes; the router itself comes from main.tsx (or a test). */
export function App({ i18n, queryClient, env = 'default' }: AppProps) {
  return (
    <I18nextProvider i18n={i18n}>
      <QueryClientProvider client={queryClient}>
        <MantineProvider theme={theme} env={env}>
          <AppRoutes />
        </MantineProvider>
      </QueryClientProvider>
    </I18nextProvider>
  );
}
```

Замените содержимое `apps/admin/src/layout/app-layout.tsx` целиком на:

```tsx
import {
  Alert,
  AppShell,
  Badge,
  Burger,
  Button,
  Center,
  Group,
  Loader,
  NavLink,
  Text,
  Title,
} from '@mantine/core';
import { useDisclosure } from '@mantine/hooks';
import { Suspense } from 'react';
import { useTranslation } from 'react-i18next';
import { NavLink as RouterNavLink, Outlet } from 'react-router';
import { useCurrentManager, useLogout } from '../auth/session.js';
import { SectionBoundary } from './section-boundary.js';

/**
 * The frame of every signed-in page: name and sign-out on top, the menu on the left, the page —
 * or a loader while a section loaded on demand arrives, or a message if it fails — in the middle.
 */
export function AppLayout() {
  const { t } = useTranslation();
  const me = useCurrentManager();
  const logout = useLogout();
  const [opened, { toggle, close }] = useDisclosure();

  const onLogout = () => {
    logout.mutate();
  };

  const items = [
    { to: '/', label: t('layout.home'), end: true },
    { to: '/search', label: t('layout.search'), end: false },
    ...(me.data?.role === 'admin'
      ? [
          { to: '/managers', label: t('layout.managers'), end: false },
          { to: '/suppliers', label: t('layout.suppliers'), end: false },
          { to: '/settings', label: t('layout.settings'), end: false },
        ]
      : []),
    { to: '/change-password', label: t('layout.changePassword'), end: false },
  ];

  return (
    <AppShell
      header={{ height: 56 }}
      navbar={{ width: 240, breakpoint: 'sm', collapsed: { mobile: !opened } }}
      padding="md"
    >
      <AppShell.Header>
        <Group h="100%" px="md" justify="space-between">
          <Group>
            <Burger
              opened={opened}
              onClick={toggle}
              hiddenFrom="sm"
              size="sm"
              aria-label={t('layout.menu')}
            />
            <Title order={3}>{t('app.name')}</Title>
          </Group>
          <Group>
            {me.data && (
              <>
                <Text>{me.data.name}</Text>
                <Badge variant="light">{t(`roles.${me.data.role}`)}</Badge>
              </>
            )}
            <Button variant="default" onClick={onLogout} loading={logout.isPending}>
              {t('layout.logout')}
            </Button>
          </Group>
        </Group>
      </AppShell.Header>
      <AppShell.Navbar p="xs" aria-label={t('layout.menu')}>
        {items.map((item) => (
          <NavLink
            key={item.to}
            component={RouterNavLink}
            to={item.to}
            end={item.end}
            label={item.label}
            onClick={close}
          />
        ))}
      </AppShell.Navbar>
      <AppShell.Main>
        {logout.isError && (
          <Alert color="red" role="alert" mb="md">
            {t('layout.logoutFailed')}
          </Alert>
        )}
        {/*
          A section loaded on demand (app.tsx) shows the loader while its file arrives; a section
          that fails — its file gone after a deploy, or an error — a message in its place.
        */}
        <Suspense
          fallback={
            <Center py="xl">
              <Loader aria-label={t('app.loading')} />
            </Center>
          }
        >
          <SectionBoundary>
            <Outlet />
          </SectionBoundary>
        </Suspense>
      </AppShell.Main>
    </AppShell>
  );
}
```

Текст ниже — README основы с изменениями части 5 (основа проверена в шаге 1 задачи 1).

Замените содержимое `README.md` целиком на:

```markdown
# amin

Платформа продажи туров через WhatsApp и Instagram: AI-ассистент подбирает туры у поставщиков и оформляет заявку, менеджеры работают в админке.

- Что и зачем строим: `docs/superpowers/specs/2026-10-05-travel-platform-design.md`
- Требования и журнал решений: `docs/discovery/01-requirements.md`
- Планы реализации: `docs/superpowers/plans/`

## Что нужно на компьютере

- [pnpm](https://pnpm.io) 10.34.3.
- Docker Desktop — для локальной базы PostgreSQL.
- Версию Node.js для проекта подбирать не нужно: при `pnpm install` pnpm сам скачивает Node.js 24.21.0, закреплённый в `package.json`, и запускает им все команды проекта. Системный Node.js может быть другой версии.

## Команды

Все команды запускаются из корня репозитория.

| Команда             | Что делает                                                                                         |
| ------------------- | -------------------------------------------------------------------------------------------------- |
| `pnpm install`      | Ставит зависимости                                                                                 |
| `pnpm db:up`        | Запускает PostgreSQL для разработки в Docker (порт 55432, только локально)                         |
| `pnpm db:down`      | Останавливает её (данные остаются в томе Docker)                                                   |
| `pnpm db:migrate`   | Собирает backend и применяет миграции к базе из `DATABASE_URL` (из окружения или `.env`)           |
| `pnpm db:generate`  | Создаёт файл миграции по изменениям в `apps/api/src/db/schema.ts`                                  |
| `pnpm dev`          | Запускает backend (web и worker) и админку (Vite, http://127.0.0.1:5173) с пересборкой при правках |
| `pnpm e2e`          | Проверка админки в браузере (Chrome) против запущенного сервера — см. раздел «Админка»             |
| `pnpm create-admin` | Создаёт администратора: `pnpm create-admin --email <почта> --name <имя>`, пароль печатает один раз |
| `pnpm check`        | Все проверки подряд: типы, линтер, форматирование, тесты, сборка                                   |
| `pnpm typecheck`    | Проверка типов                                                                                     |
| `pnpm lint`         | ESLint                                                                                             |
| `pnpm format`       | Форматирует код Prettier                                                                           |
| `pnpm format:check` | Проверяет форматирование, ничего не меняя                                                          |
| `pnpm test`         | Все тесты                                                                                          |
| `pnpm build`        | Сборка в `dist/`                                                                                   |

Перед каждым коммитом `pnpm check` должен проходить.

## Структура

| Папка                | Что в ней                                                                                   |
| -------------------- | ------------------------------------------------------------------------------------------- |
| `apps/api`           | Backend на NestJS. Один код, два процесса: web (HTTP API) и worker (фоновые задачи)         |
| `apps/admin`         | Админка: React, Mantine, React Router, TanStack Query; тексты на русском в `src/i18n/ru.ts` |
| `packages/contracts` | Схемы и типы запросов и ответов API, общие для backend и админки                            |
| `deploy`             | Сервер: Compose, Caddy (`caddy/`), скрипт выкладки, скрипт первичной настройки              |
| `scripts`            | `e2e-smoke.sh` — собранный сервер в настоящем браузере (так же его запускает CI)            |
| `.github/workflows`  | CI на каждый push, выкладка после CI на `main`                                              |
| `docs`               | Спецификация, исследования, планы                                                           |

## База данных

- Локальный PostgreSQL 18.6 описан в `compose.dev.yaml`: пользователь, пароль и база — `amin`, порт `127.0.0.1:55432`. Перед `pnpm dev` и `pnpm test` база должна быть запущена: `pnpm db:up`. Проект Compose называется `amin` независимо от папки, поэтому все копии репозитория и рабочие копии git используют один и тот же сервер.
- Адрес базы приложение берёт из `DATABASE_URL` — переменная обязательна, значения по умолчанию нет. Для разработки скопируйте `.env.example` в `.env`: там указан адрес локальной базы.
- Интеграционные тесты создают на каждый прогон отдельную базу `amin_test_…` на том же сервере, применяют к ней миграции и удаляют её после прогона; адрес сервера для этого — `TEST_DATABASE_ADMIN_URL` (по умолчанию локальная база).
- Схема описана в `apps/api/src/db/schema.ts` (Drizzle); миграции лежат в `apps/api/drizzle/` и применяются скриптом `apps/api/dist/migrate.js` под блокировкой, поэтому его можно запускать с любого числа процессов и при каждом деплое. `pnpm dev` применяет миграции при старте; если миграция упала, `pnpm dev` печатает ошибку мигратора и завершается целиком: web и worker не запускаются, а успевший стартовать Vite останавливается вместе с ним — устраните причину (обычно база не запущена или случай с журналом и отметкой времени, описанный ниже) и запустите заново. Порядок изменения схемы: правка `schema.ts` → `pnpm db:generate --name <что_изменилось>` → проверка SQL в новом файле → `pnpm db:migrate`. Триггеры и другое, чего Drizzle не описывает, добавляются файлом `pnpm db:generate --custom --name <имя>`. Все копии репозитория делят одну базу `amin`; если ветки расходятся по миграциям, задайте ветке свою базу через `DATABASE_URL` в `.env` и сначала создайте её на сервере (например, `docker exec amin-db-1 psql -U amin -d postgres -c 'CREATE DATABASE amin_<ветка>'`), иначе `pnpm dev` остановится на миграциях с ошибкой `3D000`. Почему ветке нужна своя база: мигратор применяет файлы по отметке времени в журнале — файл старше последней применённой миграции он молча пропустит, а более новый с теми же таблицами упадёт с `42P07`.
- Из кода база доступна через `DatabaseModule`: `@InjectDb() db: Db` — типизированный Drizzle; пул подключений — `DATABASE_POOL`. Транзакции — только через `withTransaction(pool, async (tx) => …)` из `apps/api/src/db/client.ts` (не `db.transaction()`: в drizzle-orm 0.45 соединение с неудавшимся `BEGIN` не возвращается в пул). Пул закрывается в `onApplicationShutdown`, после ответа на текущие запросы. Ошибки базы различаются по коду через `findPgError` и `isUniqueViolation` из `apps/api/src/db/errors.ts`.

## Вход и сессии

- Учётные записи менеджеров лежат в таблице `managers`; роли — `manager` и `admin`. Первого администратора создаёт команда `pnpm create-admin --email <почта> --name <имя>`: пароль генерируется, печатается один раз и при первом входе его обязательно нужно заменить (`must_change_password`). Пока пароль не заменён, доступны только `GET /api/auth/me`, `POST /api/auth/password` и `POST /api/auth/logout`; остальные маршруты отвечают 403 `PASSWORD_CHANGE_REQUIRED`.
- Пароли хранятся как scrypt (N=2^16, r=8, p=2) в виде `scrypt$N$r$p$соль$ключ`: параметры записаны в самом хеше, поэтому их можно поднять без сброса паролей. Единственное правило для пароля — длина от 12 до 128 символов.
- `POST /api/auth/login` (`{ email, password }`) открывает сессию: в ответе — менеджер, в cookie `amin_session` (HttpOnly, Secure, SameSite=Lax; без Secure только в режиме разработки) — случайный токен, в базе (`manager_sessions`) — его SHA-256. Сессия живёт 14 дней с момента последнего использования и не дольше 90 дней с момента входа; продление записывается не чаще раза в 10 минут. `POST /api/auth/logout` завершает сессию, смена пароля завершает все остальные сессии менеджера, деактивация (`active = false`) делает все его сессии недействительными сразу.
- Неверная почта, неверный пароль и деактивированная учётная запись дают один и тот же ответ 401 `INVALID_CREDENTIALS` за одно и то же время (для неизвестной почты пароль сверяется с подставным хешем). После 5 неудач на одну почту или 20 с одного адреса за 15 минут вход отвечает 429 `TOO_MANY_ATTEMPTS` с `Retry-After`; попытки хранятся в таблице `login_attempts` (чистит задача части 4). Неверный текущий пароль в `POST /api/auth/password` считается такой же неудачей, поэтому через украденную сессию пароль не подобрать; этот маршрут отвечает 429 `TOO_MANY_ATTEMPTS`, 403 `INVALID_CURRENT_PASSWORD` или 400 `PASSWORD_UNCHANGED` (новый пароль совпал с текущим).
- Все маршруты, кроме помеченных `@Public()` (проверки состояния, вход), требуют сессию и отвечают 401 без неё; `@Roles('admin')` ограничивает маршрут ролью (403 `FORBIDDEN`); обработчик получает менеджера и сессию через `@CurrentAuth()`. Запрос, меняющий данные (POST, PUT, PATCH, DELETE), чей заголовок `Origin` указывает не на этот сайт (другая схема, хост или порт — сравнивается с тем, что видит Fastify за доверенным прокси), отклоняется с 403 `CROSS_SITE_REQUEST` ещё до проверки сессии; запросы без `Origin` (не из браузера) проходят.
- В журнал пишутся только исходы: `manager signed in`, `sign-in refused` (с причиной `locked` или `invalid_credentials`), `manager signed out`, `password changed` (с числом отозванных сессий) и `password change refused` (с причиной) — всё с идентификатором менеджера; ни почта, ни пароль, ни cookie туда не попадают.

## Менеджеры

- Учётными записями управляет администратор в разделе «Менеджеры» админки (пункт меню виден только роли `admin`, остальным страница отвечает «Нет доступа»). API — только для `admin`, остальным 403 `FORBIDDEN`: `GET /api/managers` (все учётные записи: сначала работающие, затем по имени; постраничной выдачи нет — команда маленькая), `POST /api/managers` (`{ email, name, role }` → учётная запись и `temporaryPassword`), `PATCH /api/managers/:id` (любые из `name`, `role`, `active`), `POST /api/managers/:id/password-reset` (→ `temporaryPassword`).
- Пароль при создании и при сбросе генерирует сервер; он есть только в этом ответе (админка показывает его один раз и не даёт закрыть окно с ним иначе как кнопкой «Готово»), в базе — только хеш, и при первом входе менеджер обязан заменить его своим. Сброс пароля и отключение учётной записи завершают все сессии менеджера сразу; новая роль действует со следующего запроса менеджера; включение тоже завершает сессии, поэтому вход, совпавший по времени с отключением, не оживает после включения. Смена пароля самим менеджером, начатая до сброса, сброс не отменяет: новый пароль записывается, только если хеш в базе всё ещё тот, с которым сверяли текущий.
- Правила: действует только работающий администратор, и это проверяется заново внутри транзакции под общей блокировкой (`pg_advisory_xact_lock`, `underAdminAccessLock` в `apps/api/src/managers/manager-accounts.service.ts`; ей же пользуются изменения разделов «Настройки» и «Поставщики»), а не только при входе запроса: администратор, которого только что понизили или отключили, не завершит уже отправленный запрос (403 `FORBIDDEN`). Свою роль изменить и себя отключить нельзя (403 `CANNOT_CHANGE_OWN_ACCESS`; id сравниваются без учёта регистра), свой пароль меняется в «Сменить пароль», а не сбросом (403 `CANNOT_RESET_OWN_PASSWORD`). Вместе эти правила гарантируют, что работающий администратор есть всегда: действует только он сам, а себя он понизить не может; два администратора, одновременно понижающие друг друга, выполняются по очереди, и второй получает отказ. Почта уникальна без учёта регистра (409 `MANAGER_EMAIL_TAKEN`), неизвестный id — 404 `MANAGER_NOT_FOUND`, id не в формате UUID — 400.
- В журнал пишутся `manager created`, `manager updated` (с перечнем изменённых полей и числом завершённых сессий), `manager password reset` и отказы `manager change refused` (с действием и причиной) — с идентификаторами администратора (`actorId`) и учётной записи (`managerId`); ни почта, ни пароль туда не попадают.

## Очередь задач

- Очередь — [pg-boss](https://pgboss.io) 12 в той же базе, схема `pgboss`. Схему ставит миграция `0003_pgboss.sql` — вывод `getConstructionPlans('pgboss')` без собственной обёртки `BEGIN … COMMIT` (её `COMMIT` завершил бы транзакцию мигратора на середине); файл создаёт `pgbossInstallSql()` из `apps/api/src/queue/pgboss-sql.ts`, руками он не правится, тест сверяет их. Очереди из реестра `apps/api/src/queue/queues.ts` создаёт и обновляет шаг миграции `dist/migrate.js` (`pnpm db:migrate`, `pnpm dev`): ни один процесс не зависит от того, какой стартовал первым. При обновлении pg-boss нужна новая custom-миграция из `getMigrationPlans()`, пропущенная через ту же `withoutTransaction()`, и новое значение `PGBOSS_SCHEMA_VERSION` — иначе worker не стартует.
- Обработчик, который бросает `TerminalJobError` (`apps/api/src/queue/terminal-job-error.ts`), проваливает задачу сразу, без оставшихся повторов, и отправляет её в `dead-letter` (`work()` с `perJobResults`).
- Новая очередь объявляется в реестре через `defineQueue<Данные>(имя, параметры)`; по умолчанию три повтора с растущей случайной задержкой (5–10 с, 10–20 с, 20–40 с), задача дольше пяти минут отзывается и повторяется, исчерпавшая повторы — копируется в очередь `dead-letter` с именем исходной очереди и ошибкой и хранится там год (`DEAD_LETTER_RETENTION_SECONDS`; в админке её покажет раздел «Ошибки» с первой части этапа 2; вернуть в работу — `redrive`). `policy` и `partition` очереди задаются только при создании: изменить их — значит завести очередь под новым именем. Повторяющиеся задачи — в `APP_SCHEDULES` (cron в UTC); расписание записывает worker при старте.
- Web только ставит задачи: `QueueService.enqueue(очередь, данные, { tx })` — с `tx` задача пишется в той же транзакции, что и данные (откат убирает обе); pg-boss в web не стартует и соединений своих не открывает, поэтому web поднимается и при недоступной базе.
- Worker выполняет задачи: обработчик — `jobHandler(очередь, async (job) => …)` в списке, который возвращает `appJobHandlers()` (`apps/api/src/worker/worker.module.ts`); исключение из обработчика проваливает попытку. Задача дольше `expireInSeconds` проваливается и повторяется, пока обработчик может ещё работать: долгая работа проверяет `job.signal` и прекращается. В журнале — `job completed` / `job failed` с очередью, идентификатором задачи и номером попытки, данные задачи в журнал не пишутся. Строку `job failed` пишет только исключение из обработчика (последняя такая неудача — уровнем error); попытка, которую pg-boss провалил сам (по `expireInSeconds` или при остановке worker), получает `job failed`, только если обработчик после отмены `job.signal` бросил исключение; если он вернулся обычным образом, в журнале будет `job completed`, хотя попытка уже провалена. При остановке worker сначала ждёт текущую задачу (до 15 с, `QUEUE_STOP_TIMEOUT_MS`), потом закрывает пул; задача, не успевшая за этот срок, проваливается как попытка (`pg-boss shut down while active`): повторится, если повторы остались, иначе уйдёт в `dead-letter` — поэтому задачи идемпотентны (спецификация, раздел 10).
- Задача `cleanup.run` раз в 15 минут удаляет попытки входа старше 15 минут, сессии — истёкшие, старше 90 дней или деактивированных менеджеров — и поиски старше 30 дней вместе с их предложениями (раздел «Поиск»).
- Задача `catalog.sync` обновляет каталог одного поставщика (раздел «Каталог поставщиков»); `catalog.sync-all` раз в сутки (22:00 UTC — 04:00 в Бишкеке) ставит её каждому включённому и настроенному поставщику.
- Признак жизни worker: при заданном `WORKER_HEARTBEAT_FILE` старт и каждый такт перезаписывают файл текущим временем; проверка состояния контейнера (часть 7) смотрит на время изменения файла (не на содержимое). Файл подтверждает, что процесс жив, но не что база отвечает. Если worker не может стартовать (база недоступна, схема pg-boss другой версии), он пишет строку `worker failed to start` и завершается с кодом 1.

## Поставщики

- Записи поставщиков — в таблице `suppliers`; их создают миграции (`0005_suppliers_seed.sql`: `kompas` — Kompas, `crystalbay` — Crystal Bay), админка поставщиков не создаёт. Адреса и токена в базе нет: поставщик с номером `N` (колонка `env_index`) берёт их из переменных `SUPPLIER_<N>_BASE_URL` и `SUPPLIER_<N>_API_TOKEN`. Заданы обе — поставщик настроен; обе не заданы или пусты — не настроен, запросов к нему нет. Адрес — `https://` (`http://` только для `localhost`, `127.0.0.1`, `[::1]` — например `http://[::1]:8080`: токен идёт в строке запроса). Одна переменная без другой, адрес не https или с логином, строкой запроса, якорем, адрес, оканчивающийся на `/export/default.php` (его добавляет клиент: нужен адрес установки), токен с пробелом — процесс не стартует и называет переменную, не печатая значения; если в старом `.env` остался адрес с пустым токеном, закомментируйте адрес. Токен, в котором есть что-то кроме букв, цифр, `-`, `_` и `.`, пишите в одинарных кавычках (`SUPPLIER_1_API_TOKEN='a$b&c'`): `deploy.sh` исполняет `/opt/amin/.env` как bash, а Compose подставляет `$` в значениях. Токен с одинарной кавычкой `'` так не записать (Compose и bash читают её по-разному) — такой токен не поддерживается, попросите у поставщика другой. При `pnpm dev` с заданными переменными процессы держат настоящие токены в памяти. `SUPPLIER_<N>_XMLGATE_TOKEN` не читается: XML Gate не используется. На сервере переменные `SUPPLIER_1_*` и `SUPPLIER_2_*` из `/opt/amin/.env` получают web и worker (и их пробный запуск при выкладке), шаг миграций — нет. Переменные номера, на который не ссылается ни один поставщик, ничем не используются — раздел «Поставщики» их называет.
- `SuppliersService` (в web и в worker): поставщики с состоянием (`configured` — переменные заданы, `enabled` — включён администратором), поиск по id и коду, адаптер настроенного поставщика (`adapterFor`; один на поставщика и процесс). Адаптер SAMO (`apps/api/src/suppliers/samo/`) умеет справочники: `listDepartures()` (`SearchTour_TOWNFROMS`), `listCountries(город)` (`SearchTour_STATES`), `listResorts`, `listMeals`, `listHotels` (город, страна; `SearchTour_TOWNS`, `SearchTour_MEALS`, `SearchTour_HOTELS` — SAMO отдаёт их только для пары город вылета и страна); название — русское `nameAlt`, если оно есть, иначе `name`; «ничего не найдено» (`no_results`) — пустой список; курорты, питание и отели приходят с числом пропущенных строк. Поиск цен (`searchOffers`) и перепроверку предложения (`recheckOffer`) адаптер делает методом `SearchTour_PRICES` (раздел «Поиск»), описание отеля добавит часть, где впервые показывается карточка отеля.
- Запрос к поставщику — GET `{адрес}/export/default.php?samo_action=api&version=1.0&oauth_token=…&type=json&action=…`: таймаут (ожидание своей очереди входит в него), предел размера ответа и предел одновременных запросов к поставщику в процессе (остальные ждут по порядку) берутся из раздела «Настройки», группа «Поиск» (по умолчанию 15 с, 32 МиБ и два запроса); перенаправления не выполняются. Пределы транспорт спрашивает в начале каждого запроса (`SamoTransportOptions.limits`; `SuppliersService` отдаёт их из настроек), поэтому изменённая настройка действует на запросы, начатые не раньше чем через минуту после неё (раздел «Настройки»); чтение пределов в таймаут запроса не входит — оно ограничено таймаутами базы (до 25 с, и только до первого удачного чтения настроек или после минуты простоя процесса), а отмена вызывающим прерывает и его; меньший предел одновременных запросов не прерывает идущие, а ждущие запросы сохраняют очередь (`ConcurrencyLimit.setMax`). Ответ проверяется схемой: обязательны только используемые поля. Любой сбой, кроме отмены вызывающим (тогда вызов отклоняется причиной его сигнала), — `SupplierError` с кодом из общего набора спецификации (`auth`, `timeout`, `bad_request`, `narrow_range`, `no_results`, `unavailable`, `unknown`), номером ошибки SAMO и HTTP-статусом, если они есть, и коротким пояснением без токена; адреса запроса, тела ответа и исходной ошибки в нём нет. В журнале — одна строка на запрос (`supplier request` уровнем debug, `supplier request failed` уровнем warn, `supplier request cancelled` уровнем debug, когда вызывающий отменил запрос): поставщик, метод, имена параметров (без значений), время и исход.
- Раздел «Поставщики» админки (пункт меню только у `admin`): каждый поставщик — настроен ли (без адреса и токена: только есть ли переменные), включён ли, комиссия, состояние каталога и задача его обновления. Состояние: «Работает» (последняя синхронизация успешна), «Не работает» (поставщик нас не пускает — `auth`: не принят токен или IP сервера; спецификация, раздел 11), «Сбой обновления» (другой сбой), «Каталог не загружен»; ниже по-русски — исход последней попытки и её время, время последней успешной, что она увидела, сколько строк пропустила и что удержала от отключения, а при сбое — исходный текст ошибки («Подробности»). Задача в очереди: «В очереди», «Обновляется» или «Попытка не удалась, следующая — <время>»; пока она есть, список обновляется сам раз в 10 с. Кнопки: «Обновить каталог» (у ненастроенного недоступна), «Отключить» / «Включить», «Изменить комиссию» (0–100 %, не больше двух знаков после запятой; пустое поле — не задана). Комиссия пока только хранится: применять её будут заявки (этап 4).
- API раздела — только для `admin` (остальным 403 `FORBIDDEN`), с проверкой `Origin` и сессии: `GET /api/suppliers` (поставщики в порядке номеров и `unusedEnvIndexes` — номера `N`, у которых заданы `SUPPLIER_<N>_*`, но нет поставщика), `PATCH /api/suppliers/:id` (любые из `enabled`, `commissionPercent` — число или `null`; под общей блокировкой изменений администратора с повторной проверкой, что он ещё администратор; в журнале `supplier updated` с новыми значениями или `supplier change refused`), `POST /api/suppliers/:id/sync` (→ `queued` и поставщик: `true` — задача поставлена; `false` — задача уже есть, и `catalog.job` говорит, ждёт ли она worker, идёт или ждёт повтора и до какого времени; выключенного поставщика обновить можно, ненастроенного — нет: 409 `SUPPLIER_NOT_CONFIGURED`; в журнале `catalog sync requested`). Нет поставщика — 404 `SUPPLIER_NOT_FOUND`, id не UUID — 400. Ни адрес, ни токен в ответы не попадают.
- Тесты запросов ходят к тестовому серверу SAMO (`apps/api/test/support/fake-samo-server.ts`): он отвечает образцами из `apps/api/test/fixtures/samo/` (производными от примеров документации; часть 7 заменит их обезличенными живыми ответами) или ответом, который задал тест. Живые API поставщиков тесты не вызывают.

## Каталог поставщиков

- У каждого поставщика свой каталог: `supplier_departures` (города вылета), `supplier_countries`, `supplier_routes` (какие страны продаются из какого города), `supplier_resorts`, `supplier_meals` (группы питания — их id принимает фильтр поиска), `supplier_hotels` (курорт, категория как у поставщика и её id, группы категорий для фильтра звёзд, координаты). Ключ строки — поставщик и id у поставщика (`external_id`). `name` — русское название, если поставщик его даёт, `latin_name` — латинское. Строки не удаляются: то, чего поставщик больше не отдаёт, получает `active = false` после первой полной синхронизации без него и включается обратно, если появится снова.
- Синхронизация (`CatalogSync`, worker): города вылета → страны каждого города → по каждой стране курорты, питание и отели всех городов, откуда она продаётся. Одновременно — не больше запросов к поставщику, чем разрешает настройка «Одновременных запросов к поставщику» (по умолчанию два; читается в начале синхронизации); в памяти — ответы одной страны (одинаковые курорты и отели разных городов пишутся один раз); запись — пачками по 1000 строк, меняются только строки, данные которых изменились (повтор неизменного каталога ничего не пишет). Неактивными строки становятся только в конце полностью успешной синхронизации; сбой посередине оставляет прежний каталог рабочим. Слишком резкое сокращение откладывается на одну синхронизацию: если страна, которую поставщик ещё продаёт, теряет больше чем max(20, 30 % активных) своих курортов или отелей, они остаются активными; если город вылета, который поставщик ещё отдаёт, теряет больше половины своих маршрутов (например, пустой ответ `SearchTour_STATES` для одного города), маршруты остаются активными, а с ними и страны, которые продаются только из этого города, с их курортами и отелями (активный маршрут никогда не ведёт в неактивную страну); если городов вылета или стран стало меньше половины прежнего или группы питания пропали совсем, активным остаётся весь каталог (частичная потеря питания принимается сразу: групп мало). Следующая синхронизация, увидевшая то же самое, принимает это как настоящее. Синхронизация, удержавшая весь каталог, всё равно записывает, какие города и страны сами потеряли слишком много: следующая принимает только их, а резкое сокращение другого города или страны, впервые замеченное ею, удерживает один раз. Ответ без единого города вылета считается сбоем (повторяется): каталог не стирается. Города вылета и страны читаются строго (плохая строка — сбой); курорты, питание и отели — построчно: строка без нужного поля пропускается и считается (в журнале — `catalog rows skipped` с путями полей, без значений), больше 1 % строк ответа (не меньше одной, не больше 50) — сбой `unknown`. Неверный формат необязательного поля (категория, координаты, группы категорий) читается как отсутствие поля. Отель или курорт, который поставщик показывает под двумя странами, остаётся под первой.
- Состояние — в `suppliers`: `last_sync_at` (время последней успешной), `last_sync_attempt_at`, `last_sync_outcome` (`ok`, код ошибки поставщика, `internal` — сбой у нас, `interrupted` — задачу остановили), `last_sync_error` (короткий текст без токена и адреса; при `ok` — что удержано от отключения), `last_sync_counts` (сколько чего увидела последняя успешная, сколько строк пропущено и что удержано). Колонки синхронизации не двигают `updated_at` поставщика: он меняется только от его собственных полей.
- Очередь: одна задача на поставщика в очереди или в работе (`exclusive` с id поставщика как `singletonKey`); повторная просьба, пока она есть, получает `null` от `CatalogJobs.requestSync(id)` (его вызывает кнопка «Обновить каталог» раздела «Поставщики»); где задача сейчас — `CatalogJobs.pendingSync(id)` (по `QueueService.findPending`). Задача живёт до трёх часов (`expireInSeconds`) и подтверждает работу каждые 30 с (`heartbeatSeconds: 60`): задачу убитого worker супервизор проваливает через минуту-две без пульса, и она уходит в обычный повтор (через 5–10 минут) вместо того, чтобы держать поставщика часами; до повтора место поставщика в очереди занято. `timeout`, `unavailable`, проходящие сбои у нас (`internal`: база перезапускается, соединение потеряно или не дождалось ответа) и пустой список городов повторяются (три раза, через 5–10, 10–20, 20–40 минут); `auth`, `bad_request`, `unknown`, `narrow_range`, `no_results` и устойчивые сбои у нас (`internal`: ошибка PostgreSQL классов SQLSTATE 21, 22, 23, 42 — нарушение ограничения, неверные данные, схема — где угодно в цепочке `cause`, или `TypeError` в нашем коде) — нет: задача сразу уходит в `dead-letter` (строка `job failed` уровнем error с `terminal: true`), ошибка записана у поставщика, вернуть задачу после исправления — `redrive`. Поставщик с токеном, но без разрешённого IP, даёт раз в сутки одну задачу в `dead-letter` (`auth`, строка `job failed` уровня error); до разрешения IP его можно отключить в разделе «Поставщики». Запросы ждут ответа столько, сколько разрешает настройка «Время на запрос к поставщику» (по умолчанию 15 с); справочник отелей страны — не меньше 60 с (больше, если настройка больше). Выключенный администратором поставщик по расписанию не обновляется, по просьбе — да; ненастроенный пропускается.

## Поиск

- Запрос в общей модели (`packages/contracts/src/search.ts`, `SearchQuerySchema`): город вылета и страна по названию, необязательные курорты и группы питания по названию, даты вылета диапазоном (не больше 31 дня, первая — не раньше сегодняшнего дня в Бишкеке и не дальше 18 месяцев), ночи диапазоном (1–30), взрослые (1–9), возрасты детей (до трёх, 0–17), звёзды (1–5) и бюджет (в сомах или в валюте, у которой может быть курс). Названия сравниваются без учёта регистра, лишних пробелов и `ё`, по-русски и латиницей.
- `SearchService` (`apps/api/src/search/`): названия переводятся в id каждого поставщика по его каталогу (только активные строки); поставщики — включённые и настроенные, у которых есть маршрут «город вылета → страна» (`supplier_routes`). Название, которого не знает ни один такой поставщик (город, страна среди стран этого города, курорт, питание), — ответ `kind: 'unknown'` с подходящими вариантами, поставщики не спрашиваются. Если искать не у кого (ни одного включённого и настроенного поставщика) или в их каталогах ещё нет ни одного города вылета, ответ — `kind: 'unavailable'` (`no_suppliers`, `no_catalog`): это техническое состояние, а не «такого города нет». Поставщик без запрошенных курортов или питания не спрашивается (`not_searched`). Звёзды переводятся в группы категорий `STARS` по отелям каталога; предложения потом всё равно проверяются по звёздам.
- Даты делятся на окна (по неделе, пока позволяет настройка «Запросов к поставщикам на один поиск» и пока окон у поставщика не больше, чем его одновременных запросов — ожидание места входит в таймаут запроса; иначе окна длиннее); поставщик, которому не хватило запросов, не спрашивается, и результат неполный. Все окна всех поставщиков спрашиваются сразу — каждый запрос со своим таймаутом и в пределах одновременных запросов поставщика; поставщиков ждут не дольше 25 с (`SEARCH_DEADLINE_MS`), запрос, не успевший к этому сроку, считается `timeout`. Запрос, которому пришлось ждать места (его занимали наши же запросы — например, другого поиска в то же время) и у которого кончилось время, — тоже `timeout`, но с пометкой `busy`: поставщику не досталось всё время, это наша очередь, а не его сбой; в журнале — строка `outcome: 'busy'`, у поставщика в результате — `busy: true` («занято нашими запросами», а не «не ответил»), если других сбоев у него не было. Ответ «диапазон слишком широк» (`narrow_range`, SAMO 101, 102, 105) — один повтор с первой половиной дат и ночей, если в пределе запросов осталось место (`narrowed: true`); часть диапазона при этом не искалась, поэтому поставщик `partial` и результат неполный. Остальные ошибки — поставщик (или его окно) пропускается, результат помечается `partial`; «ничего не найдено» (`no_results`) — не ошибка. Читается только первая страница каждого запроса (признака следующей страницы в SAMO нет; до части 7).
- Предложения: цена поставщика в его валюте и справочно в сомах по курсу из настроек (курс сохраняется в предложении; у валюты без курса цены в сомах нет, предложение остаётся, в журнале — `no som rate for a currency of the offers …`); без мест в отеле или на рейсе туда или обратно и со stop-sale отбрасываются, как и предложения не тех звёзд и дороже бюджета; сортировка — по цене в сомах, предложения без неё — после, по валюте и цене. Поиск и все его предложения пишутся одной транзакцией, пачками по 1000 строк (`searches`: запрос, хеш запроса, `partial`, состояние поставщиков, время; `offers`: снимок предложения, параметры для перепроверки, место в выдаче); предложения не меняются. Полный (не `partial`) результат того же запроса используется повторно в течение настройки «Срок кеша поиска» (по умолчанию 5 минут; 0 — без кеша); в журнале — `search done`.
- Адаптер SAMO: валюта направления — из `SearchTour_CURRENCIES` (выбранная в форме оператора; адаптер помнит её сутки, одновременные окна делят один запрос; этот запрос — раз в сутки на направление — в предел запросов на поиск не входит), цены — `SearchTour_PRICES` с самой низкой ценой отеля (`PARTITION_PRICE=32`), по возрастанию цены (`SORT=ASC`), с явными флагами (`FREIGHT=1`, `FILTER=1`, остальные 0). Ответ разбирается по строкам: строка без нужного поля пропускается, слишком много таких строк — `unknown`. 2 000 цен (около 5 МБ) разбираются за несколько десятков миллисекунд (время печатает тест `a large answer`: `pnpm exec vitest run apps/api/src/suppliers/samo/samo-prices.spec.ts --silent=false`). Признак `bron` («можно бронировать») сохраняется в `raw.bookable`, но предложение не отбрасывает (до части 7). Перепроверка — тот же запрос на дату, ночи, отель и состав предложения с группировкой по вариантам отеля (`PARTITION_PRICE=63`); предложение ищется по id, иначе по ключам номера, питания, размещения, тура и программы.
- API — для менеджеров и администраторов, с проверкой `Origin` и сессии: `POST /api/search` (запрос → `kind: 'results'` с `searchId`, `partial`, `cached`, состоянием каждого поставщика, `total` и первыми 50 предложениями, `kind: 'unknown'` или `kind: 'unavailable'` — искать не у кого (`no_suppliers`) или каталог ещё пуст (`no_catalog`); ошибки запроса — 400 `VALIDATION_FAILED`), `GET /api/searches/:id/offers?page=N` (следующие страницы по 50; нет поиска — 404 `SEARCH_NOT_FOUND`), `POST /api/offers/:id/recheck` (`same`, `changed` с новой ценой, `unavailable`, `unconfirmed` — поставщик выключен или не ответил; кеш не используется, ничего не записывается; нет предложения — 404 `OFFER_NOT_FOUND`).
- Списки формы поиска — `GET /api/search/options?departure=…&country=…` (менеджерам и администраторам): города вылета и группы питания поставщиков, которых спросил бы поиск (`SuppliersService.searchable()`: включены, настроены, адаптер ищет), страны, которые продаются из выбранного города, курорты и звёзды отелей выбранной страны; страна без города — 400. Только активные строки каталога, чтение по индексам, не больше 5 000 строк на список и 500 названий. Названия разных поставщиков, которые отличаются только регистром, `ё` или пробелами, — одно название (так, как его пишет первый по номеру поставщик): поиск сравнивает названия так же и спрашивает каждого, кто его знает. По тому же правилу (`distinctNames`) собираются варианты ответа `kind: 'unknown'`. Списки одного состояния формы процесс хранит минуту; включение и отключение поставщика видны сразу. Искать не у кого или каталоги пусты — `unavailable` (`no_suppliers`, `no_catalog`), как у поиска.
- Раздел «Поиск туров» админки (пункт меню у всех): форма по спискам каталога (город вылета, страна, курорты, даты вылета и ночи диапазоном, взрослые, дети с возрастами, питание, звёзды, бюджет с валютой); запрос проверяется той же схемой, что на сервере, до отправки. Пока поиск идёт, кнопка «Искать» недоступна. Результаты: пометка неполного результата и как ответил каждый поставщик (отдельно — «занято нашими запросами»: запросы ждали мест, занятых другими нашими поисками, поставщик не виноват), пометка результата из кеша, таблица предложений по цене (отель и категория, курорт, номер и питание, дата вылета и ночи, цена в валюте поставщика и справочно в сомах или «нет курса», места в отеле и на рейсах туда и обратно, мгновенное подтверждение, поставщик) с переходом по страницам и «Перепроверить цену» у каждого предложения (та же цена, новая цена, предложения больше нет, не удалось проверить). Неизвестное название — подсказка с вариантами; искать не у кого или каталоги не загружены — предупреждение, кнопка «Искать» недоступна.
- Поиски и предложения хранятся 30 дней: задача `cleanup.run` удаляет более старые пачками по 20 поисков, не больше 50 пачек за запуск. С этапа 4 предложения, на которые ссылается заявка, не удаляются.

## Настройки

- Каждая настройка описана в коде, в `packages/contracts/src/settings.ts` (`SETTINGS`): ключ `<группа>.<имя>`, группа, схема zod с допустимым диапазоном, значение по умолчанию и вид поля для админки (`input`: целое число с единицей или курсы валют). Описание общее для backend и админки: значение проверяется одной и той же схемой в форме и на сервере. Подписи и пояснения — в `apps/admin/src/i18n/ru.ts` (`settings.items`, названия групп — `settings.groups`). Новая настройка — запись в `SETTINGS` (новая группа — ещё и в `SETTING_GROUPS`) и её строки в `ru.ts`; тест админки проверяет, что они есть у каждой.
- Группа «Поиск»: время на запрос к поставщику (3–120 с, по умолчанию 15), одновременных запросов к поставщику (1–10, 2), предел размера ответа (1–256 МиБ, 32), запросов к поставщикам на один поиск (1–30, 6), срок кеша поиска (0–60 мин, 5; 0 — без кеша), предложений для AI (1–20, 8). Первые три действуют в каждом запросе к поставщику (раздел «Поставщики»), запросы на поиск и срок кеша — в поиске (раздел «Поиск»), предложения для AI прочитает этап 4. Группа «Бизнес»: курс сома — сомов за единицу USD, EUR, RUB, KZT (у каждой валюты свой курс или никакого; от 0,0001 до 10 000, не больше четырёх знаков после запятой); по умолчанию курсов нет: справочную цену в сомах поиск покажет только для валюты с курсом. Остальные группы спецификации (AI, WhatsApp и другие) добавят их этапы.
- В базе — только изменённые значения: `settings` (`key`, `value` jsonb, `updated_by`, `updated_at`) и журнал `settings_history` (`old_value` и `new_value`, NULL — сохранённого значения не было или оно удалено, то есть действует значение по умолчанию; `manager_id`, `created_at`). Изменение — одна короткая транзакция: запись значения и строки журнала вместе, под той же блокировкой, что и действия раздела «Менеджеры»; под ней администратор проверяется заново, а изменения настроек записываются по одному, поэтому старое значение каждой строки журнала — ровно то, что сохранило изменение перед ней. Изменение, после которого действующее значение то же (то же значение ещё раз, значение по умолчанию, когда ничего не сохранено, сброс несохранённого), ничего не пишет.
- Чтение — `SettingsService.get(ключ)` (`apps/api/src/settings/`, в web и в worker, один на процесс): сохранённое значение или значение по умолчанию. Процесс читает таблицу целиком не чаще раза в 30 с (`SETTINGS_CACHE_MS`). Когда 30 с прошли, вызов сразу получает прочитанное раньше, а новое чтение идёт в фоне — пока прочитанному меньше 60 с; до первого удачного чтения и после более долгого простоя вызовы ждут чтения (все — одного и того же). Поэтому изменение из админки действует во всех процессах на вызовы, сделанные не раньше чем через минуту после него. Сохранённое значение, которое больше не проходит схему (код изменился), заменяется значением по умолчанию, и в журнале один раз появляется `stored setting ignored: …` с ключом и кодом проблемы; ключ, которого код не знает, не читается. Если база не ответила, остаются прежние значения (до первого чтения — значения по умолчанию), в журнале — `settings could not be read; …`, следующая попытка — через 30 с.
- API — только для `admin` (остальным 403 `FORBIDDEN`), с проверкой `Origin` и сессии, как у остальных маршрутов: `GET /api/settings` (каждая настройка: `key`, `group`, `value` — действующее, `default`, `overridden`, `storedValueIgnored`, `input`, `updatedAt`, `updatedBy` — имя администратора), `PUT /api/settings/:key` (`{ value }` → настройка и `changed`; значение вне схемы — 400 `VALIDATION_FAILED` с путями внутри `value`), `DELETE /api/settings/:key` (сброс к значению по умолчанию), `GET /api/settings/history?before=…&limit=…` (новые сначала, по 50, не больше 200; `nextBefore` — для следующей страницы; имя администратора). Неизвестный ключ — 404 `SETTING_NOT_FOUND`. В журнал пишутся `setting changed` (действие, ключ, `actorId`) и `setting change refused`; значения — в `settings_history`.
- В админке — раздел «Настройки» (пункт меню только у `admin`): настройки по группам с действующим значением, значением по умолчанию, кем и когда изменены; «Изменить» открывает форму с проверкой по схеме, «Сбросить» возвращает значение по умолчанию; ниже — журнал изменений с подгрузкой старых записей.

## Админка

- `apps/admin` — одностраничное приложение на React 19 и Mantine 9. Все тексты интерфейса — в `apps/admin/src/i18n/ru.ts`; второй язык добавляется вторым файлом с теми же ключами. Клиент API (`src/api/client.ts`) ходит на `/api` того же сайта с cookie сессии и любую неудачу превращает в `ApiRequestError` с `code` — в том числе ответ не в формате API (страница прокси, обрыв связи), поэтому страницы обрабатывают один тип ошибки. Ответ 401 на любой запрос — сессия кончилась: админка забывает менеджера и показывает форму входа, а после входа возвращает на ту же страницу. Ответ 403 `PASSWORD_CHANGE_REQUIRED` или `FORBIDDEN` заставляет заново спросить сервер о менеджере (и перейти к смене пароля или показать «Нет доступа»); разделы только для администратора скрыты из меню остальных и открываются им страницей «Нет доступа». Выход считается выполненным, только когда сервер его подтвердил: при сбое сеанс остаётся открытым, и админка говорит об этом.
- Разделы («Поиск туров», «Менеджеры», «Поставщики», «Настройки») загружаются отдельными файлами при первом открытии (`lazySection` в `apps/admin/src/app.tsx`; пока файл идёт — индикатор загрузки): вход и главная страница их не ждут, а новый раздел не утяжеляет основной файл. Раздел, который не открылся, не гасит админку (`SectionBoundary` в `apps/admin/src/layout/section-boundary.tsx`): меню остаётся, а на месте раздела — «Админка обновилась — обновите страницу.» с кнопкой «Обновить страницу», если его файла уже нет (вкладка, открытая до выкладки, просит файлы прежней сборки), или короткое сообщение при любой другой ошибке; другой пункт меню открывается заново. Основной файл сборки — около 390 КБ, сборка предупреждает о файле больше 1024 КБ.
- В разработке (`pnpm dev`) админку отдаёт Vite на http://127.0.0.1:5173 и передаёт запросы `/api` на backend (порт 3000) с исходным заголовком `Host` — для браузера это один сайт, как в production, поэтому cookie и проверка `Origin` работают без исключений. Открывайте админку в разработке только по адресу http://127.0.0.1:5173: backend на порту 3000 может отдавать старую сборку из `apps/admin/dist`, оставшуюся от прежнего `pnpm build`, — на неё не смотрите. Войти можно учётной записью из `pnpm create-admin`.
- В production админку отдаёт сам web-процесс: собранная `apps/admin/dist` (`pnpm build`) раздаётся рядом с API — файлы из `assets/` с кешем на год (в имени хеш содержимого), `index.html` без кеша, любой другой путь вне `/api` (`/managers`, перезагрузка страницы) получает `index.html`, а неизвестный путь под `/api` и отсутствующий файл — ошибку 404 в формате API. Каталог задаёт `ADMIN_DIST_DIR`; без неё используется `apps/admin/dist`, если она собрана. Файлы сборки web находит при старте: после новой сборки админки перезапустите web. Файлы, чьё имя начинается с точки, не раздаются; карты исходников в сборку не попадают.
- Тесты админки — `apps/admin/src/**/*.spec.{ts,tsx}` в happy-dom, входят в `pnpm test`. Проверка в настоящем браузере — `pnpm e2e` (Playwright в установленном Google Chrome): нужен запущенный собранный сервер и учётная запись администратора с выданным паролем (сценарий ещё создаёт через раздел «Менеджеры» учётную запись менеджера и отключает её), адрес и данные передаются через `E2E_BASE_URL`, `E2E_EMAIL`, `E2E_PASSWORD` (всё вместе — свежая база, миграции, администратор, собранный web на порту 3100 и `pnpm e2e` — делает `bash scripts/e2e-smoke.sh`, его же запускает CI). Проверка меняет выданный пароль на новый, поэтому для каждого запуска `pnpm e2e` нужна новая учётная запись из `pnpm create-admin`.

## Backend

- `apps/api/src/main.ts` — процесс web: HTTP API на `http://127.0.0.1:3000/api`. Проверка, что он жив: `GET /api/health`; что готов обслуживать запросы (база доступна): `GET /api/health/ready` — 200 или 503 с одинаковым телом `{ status, database }`.
- `apps/api/src/worker.ts` — процесс worker: порт не открывает; выполняет задачи очереди (см. выше).
- `pnpm dev` запускает оба процесса в режиме разработки (`NODE_ENV=development`) и перезапускает тот из них, чей код изменился. Останавливать только Ctrl-C: сигнал одному лишь `pnpm` оставляет дочерние процессы работать.
- Собранный код без режима разработки: после `pnpm build` — `pnpm --filter @amin/api start` (web) и `pnpm --filter @amin/api start:worker` (worker).
- Настройки берутся из переменных окружения; при `pnpm dev` они читаются из файла `.env` в корне. Список переменных и значения по умолчанию — в `.env.example`. При неверном значении процесс не стартует и пишет, какая переменная неправильная. Если `NODE_ENV` не задан, процесс работает как в production.
- Журнал — JSON-строки в stdout (при `pnpm dev` — в читаемом виде). О запросе пишется только то, что перечислено в `apps/api/src/logging/logger.ts`: идентификатор запроса, метод, путь без строки запроса, адрес клиента, статус, время и несколько заголовков; об ошибке — класс, сообщение, стек и код. Это действует для полей `req`, `res` и `err`; другие объекты (ответы библиотек, настройки запросов) в журнал не передаются. Секреты и персональные данные нельзя передавать в пути URL и добавлять в сообщения журнала и тексты ошибок.
- Тесты: модульные лежат рядом с кодом (`src/**/*.spec.ts`), интеграционные — в `apps/api/test/**/*.int-spec.ts` и поднимают настоящее приложение. Порт открывают только тесты, которым нужно настоящее соединение (остановка сервера, обрыв соединения клиентом).

## Сервер и деплой

- На сервере (Hetzner, Ubuntu 26.04) в `/opt/amin` работает `deploy/compose.yaml`: Caddy — единственный сервис, открытый наружу (HTTPS с сертификатом Let's Encrypt, HTTP только для перенаправления), web и worker из одного образа приложения, миграции отдельным шагом перед ними, PostgreSQL 18.6 с данными в томе `db`. Порт web наружу не открыт. Контейнеры приложения работают с файловой системой только для чтения (кроме `/tmp`), без привилегий Linux; журналы контейнеров ограничены 5 файлами по 10 МБ.
- Caddy (`deploy/caddy/Caddyfile`, образ из `deploy/caddy.Dockerfile` с модулем `caddy-ratelimit`) подставляет свой `X-Request-Id` и свои `X-Forwarded-*` (присланные клиентом не проходят), держит простаивающие соединения к web 60 с (меньше 72 с самого web), ждёт заголовки запроса 10 с и тело 60 с, пока web перезапускается при выкладке — до 30 с повторяет попытку соединения вместо ответа 502, и ограничивает `/api/auth/login` и `/api/auth/password` 30 запросами в минуту с одного адреса — до хеширования пароля; его ответ 429 — в формате ошибки API (`TOO_MANY_ATTEMPTS`).
- Образ приложения (`Dockerfile`) один на все роли: `node dist/main.js` (web, по умолчанию), `node dist/worker.js`, `node dist/migrate.js`, `node dist/create-admin.js`. Внутри только рабочие зависимости; код принадлежит root, процесс работает от `node` и изменить его не может; `NODE_ENV=production`, `HOST=0.0.0.0`, `ADMIN_DIST_DIR=/app/admin`, `UV_THREADPOOL_SIZE=8`. Пул соединений с базой ждёт ответа на запрос не дольше 20 с и проверяет соединения TCP keep-alive.
- **Первичная настройка** (один раз): скопировать `deploy/setup-server.sh` на сервер и запустить от root с доменом админки (`bash setup-server.sh admin.example.com`). Скрипт ставит Docker и Compose (пакеты Ubuntu; `live-restore` — обновление Docker не останавливает контейнеры), включает автоматические обновления безопасности с перезагрузкой при необходимости в 22:30 UTC (04:30 по Бишкеку) и межсетевой экран (SSH, 80, 443), добавляет swap, создаёт пользователя `deploy` (группа `docker` — то же, что root) и `/opt/amin/.env` со случайным паролем базы, отключает вход по паролю, если у root уже есть SSH-ключ (иначе громко предупреждает). В конце печатает, что внести в GitHub — окружение `production` (Settings → Environments; развёртывание только из `main`): переменную `DEPLOY_HOST`, секреты `DEPLOY_KNOWN_HOSTS` и `DEPLOY_SSH_KEY` (ключ печатается один раз и удаляется с сервера; если вывод потерян до конца, повторный запуск напечатает его снова; если ключ потерян уже после печати — `rm /home/deploy/.ssh/authorized_keys` и запустить скрипт снова, он выдаст новый) — и запись DNS: **только A, без AAAA** (сеть Docker — IPv4: по IPv6 все клиенты были бы для приложения одним адресом, и один мог бы заблокировать вход всем).
- **Выкладка**: каждый push запускает CI — `pnpm check` и `scripts/e2e-smoke.sh` (PostgreSQL в сервис-контейнере, Chrome раннера), сборка обоих образов и запуск образа приложения (миграции, готовность, страница админки). После успешного CI на `main` workflow «Deploy» в задаче `publish` всегда собирает образы этого коммита и публикует их в GitHub Container Registry (`ghcr.io/kubatbek-a/amintravel:<коммит>`, `ghcr.io/kubatbek-a/amintravel-caddy:2.11.7-ratelimit-0.1.0`); задача `deploy` (окружение `production`, токен только на чтение пакетов) выполняется, только если этот коммит всё ещё последний в `main` (иначе в журнале запуска — замечание «not deployed», поэтому повторный запуск старой выкладки не вернёт старую версию). Она сначала проверяет блокировку выкладки на сервере и, если там ещё идёт выкладка, завершается с ошибкой, ничего не загрузив (код 75 получает запущенный вручную `./deploy.sh`); иначе кладёт `compose.yaml`, `caddy/Caddyfile` и `deploy.sh` в `/opt/amin/incoming/` и запускает их `deploy.sh` с обоими образами по хешу (`<имя>:<тег>@sha256:…`): на сервер попадают ровно собранные этой задачей образы, даже если тег в реестре потом перезаписан из другой ветки; на сервере образ получает свой обычный тег, и `.env`, очистка и ручной откат работают с тегами. Вход в реестр — во временную папку настроек Docker, которая удаляется при любом исходе. Пока `DEPLOY_HOST` не задан, «Deploy» только публикует образы. Первая выкладка после настройки сервера, когда в `main` нечего пушить: Actions → Deploy → последний запуск → Re-run all jobs (выкладывает, если его коммит всё ещё последний в `main`). Выкладку, прерванную ночной перезагрузкой (22:30 UTC), — так же перезапустить. Если сервер получает от реестра `denied`: на GitHub в настройках пакета (Package settings → Manage Actions access) добавить репозиторий с правом Read.
- **`deploy.sh`**: одна выкладка за раз (вторая получает код 75); обрыв SSH её не прерывает (журнал — `/opt/amin/deploy.log`); принимает новые файлы, сохранив прежние в `previous/`; проверяет Caddyfile; скачивает недостающие образы (заданный по хешу — именно по хешу); сохраняет копию базы в `backups/` (7 последних, `pg_dump --format=custom`; отказ, если на диске нет места на две); применяет миграции; запускает новые web и worker рядом с работающими в тех же условиях, что и стек (файловая система только для чтения, без привилегий Linux, с `AMIN_RELEASE_CHECK=1`), и ждёт, пока оба станут здоровыми — сломанный релиз отклоняется на этом шаге (остановившийся — сразу), его файлы возвращаются прежними, работающий релиз не затронут; переключает web и worker и, если они не стали здоровыми, возвращает прежний образ и файлы; записывает образы и хеш Caddyfile в `.env` (ручной `docker compose up` не пересоздаёт Caddy зря); пересоздаёт Caddy, если изменились его образ или Caddyfile. Пробный worker с `AMIN_RELEASE_CHECK=1` запускает очередь и регистрирует свой экземпляр (`amin-worker-release-check`), но задач не берёт, расписаний не пишет и задач по ним не создаёт (строка журнала `release check: no jobs taken and no schedules written`): работу во время проверки делает работающий релиз. Ручной откат (`deploy.sh` с образом релиза до части 2 этапа 2): его пробный worker о флаге не знает и во время проверки работает как обычный — берёт задачи и пишет свои расписания. Сервис `db` выкладка не пересоздаёт: его изменения применяются вручную (`docker compose up -d db` в окно обслуживания).
- **Миграции только добавляют**: новая колонка, таблица, индекс. Удаление или переименование — в два релиза (сначала код перестаёт пользоваться старым, затем отдельный релиз его удаляет): так прежний релиз работает на новой схеме, и отклонённый или откатанный релиз не требует отката базы. Миграция остаётся транзакционной (раздел «База данных»). Если выкладка отклонена на шаге миграций, причина — в выводе `migrate` в `deploy.log` (чаще всего — случай с отметкой времени журнала из раздела «База данных»); база при этом не изменена.
- **Вручную**: оператор входит на сервер как root и выполняет команды в `/opt/amin` от пользователя `deploy` (`cd /opt/amin && sudo -u deploy …`), иначе в `backups/` и `previous/` остаются файлы root. Журналы — `sudo -u deploy docker compose logs -f web worker`; первый администратор — `sudo -u deploy docker compose run --rm --no-deps migrate node dist/create-admin.js --email <почта> --name "<имя>"`; откат на прежний образ — `sudo -u deploy ./deploy.sh <образ>`, где прежний образ — второй в `docker image ls ghcr.io/kubatbek-a/amintravel` или образ из предпоследней строки `done:` в `deploy.log` (на сервере хранятся только текущий и прежний образы; к более старой версии — `git revert` в `main`, и новый коммит выкладывается обычным порядком, или вход в реестр с токеном только на чтение пакетов и `./deploy.sh <образ>`); журнал выкладок — `deploy.log` (последние 5000 строк). Код выхода 3 — новая версия работает, но Caddy не поднялся с новой конфигурацией (причина — в журнале): вернуть прежнюю — `sudo -u deploy cp previous/caddy_Caddyfile caddy/Caddyfile`, вписать в `.env` прежний `CADDY_IMAGE` и выполнить `sudo -u deploy docker compose up -d --no-deps caddy`. Восстановление копии базы: сначала сохранить текущую базу (`sudo -u deploy sh -c 'docker compose exec -T db pg_dump -U amin -d amin --format=custom > backups/before-restore-$(date -u +%Y%m%dT%H%M%SZ).dump'`) — иначе всё, что изменилось после копии, пропадёт без возврата; затем `sudo -u deploy docker compose stop web worker`, база пересоздаётся пустой (`sudo -u deploy docker compose exec -T db psql -U amin -d postgres -c 'DROP DATABASE amin WITH (FORCE)' -c 'CREATE DATABASE amin'`) и копия загружается в неё (`sudo -u deploy sh -c 'docker compose exec -T db pg_restore -U amin -d amin --exit-on-error < backups/<файл>.dump'`); затем миграции работающего образа — `sudo -u deploy docker compose run --rm --no-deps migrate` (копия снята до миграций той выкладки, что работает сейчас: без этого шага её код работал бы на прежней схеме и без её очередей), и только потом `sudo -u deploy docker compose start web worker`. Восстановление поверх существующей базы (`--clean`) не годится — оно спотыкается о секционированные таблицы pg-boss. Копии в `backups/` лежат на том же диске, что и база, — это защита от неудачной выкладки, а не резервное копирование (ежедневные копии во внешнее хранилище — этап 2).
- **Локальная проверка стека** без сервера: `docker build -t amin:local .`, `docker build -t amin-caddy:local -f deploy/caddy.Dockerfile deploy`, затем `docker compose -p amin-local --env-file <файл> -f deploy/compose.yaml up -d --wait` с файлом окружения `DOMAIN=localhost`, `POSTGRES_PASSWORD=<буквы и цифры>`, `APP_IMAGE=amin:local`, `CADDY_IMAGE=amin-caddy:local`, `HTTP_PORT=8080`, `HTTPS_PORT=8443`: админка открывается на https://localhost:8443 с тестовым сертификатом Caddy (для `pnpm e2e` — `E2E_IGNORE_HTTPS_ERRORS=1`). Имя проекта `amin-local`, чтобы не задеть базу разработки (проект `amin`). Проверять собранную админку локально — в Chrome: Safari по директиве CSP `upgrade-insecure-requests` переводит загрузки с `http://localhost` на HTTPS.

## Секреты

Файлы `.env` и `connections.md` не попадают в Git. Реальные токены и ключи нельзя вставлять в код, тесты, документы и сообщения коммитов.
```

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `pnpm test`

Expected: PASS. `Test Files  98 passed (98)` и `Tests  1435 passed (1435)`.

- [ ] **Step 5: Прогнать все проверки и посмотреть размер сборки**

Run: `pnpm check`

Expected: код выхода 0; `Test Files  98 passed (98)` и `Tests  1435 passed (1435)`. В выводе сборки админки появляется `search-page-….js` (около 85 КБ); основной `index-….js` — около 390 КБ, предупреждения о размере нет.

- [ ] **Step 6: Коммит**

```bash
git add apps/admin README.md
git commit -m "feat(admin): the search section with its form, results and price recheck" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Run: `git status --short`

Expected: пустой вывод.
