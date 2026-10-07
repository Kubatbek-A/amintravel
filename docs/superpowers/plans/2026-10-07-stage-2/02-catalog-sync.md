# Этап 2, часть 2. Каталог и синхронизация — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** У каждого поставщика в базе свой каталог — города вылета, страны, направления (какая страна продаётся из какого города), курорты, группы питания и отели — и он обновляется фоновой задачей `catalog.sync` раз в сутки и по запросу из кода (кнопка раздела «Поставщики» в части 5 вызовет его). Адаптер SAMO выполняет все справочные методы (`listCountries`, `listResorts`, `listMeals`, `listHotels`). Синхронизация идёт страна за страной, держит в памяти ответы одной страны, пишет пачками и только изменившиеся строки; исчезнувшее у поставщика помечается неактивным только после полностью успешной синхронизации, причём слишком резкое сокращение откладывается на одну синхронизацию; сбой посередине оставляет прежний каталог рабочим и записывает причину у поставщика. Проходящие сбои повторяются, окончательные сразу уходят в `dead-letter`; задача убитого worker через минуту-две без пульса уходит в обычный повтор (поставщик снова свободен, когда повтор отработает, через 5–10 минут), а не держит поставщика часами. Пробный worker при выкладке (`AMIN_RELEASE_CHECK=1`) запускает очередь, но задач не берёт и расписаний не пишет. Тесты идут к тестовому серверу SAMO; живые API не вызываются.

**Architecture:** Шесть таблиц каталога (`supplier_departures`, `supplier_countries`, `supplier_routes`, `supplier_resorts`, `supplier_meals`, `supplier_hotels`; миграция `0006_catalog.sql` от drizzle-kit и написанная руками `0007_catalog_triggers.sql` с триггерами `updated_at` и суженным триггером `suppliers`) с ключом «поставщик + id у поставщика» и признаком `active`; состояние синхронизации — пять новых колонок `suppliers` (`last_sync_at`, `last_sync_attempt_at`, `last_sync_outcome`, `last_sync_error`, `last_sync_counts`). Контракт `TravelSupplier` получает справочные методы с парой «город вылета, страна» (так их принимает SAMO); `SamoAdapter` объявляет `reference` и `hotels`, читает `SearchTour_STATES` строго, а `SearchTour_TOWNS`, `SearchTour_MEALS`, `SearchTour_HOTELS` построчно (`SupplierListing`: строки и число пропущенных) и отдаёт пустой список на `no_results`; справочнику отелей транспорт даёт 60 с. В `apps/api/src/catalog/`: `CatalogStore` (пачечный `INSERT … ON CONFLICT DO UPDATE … WHERE ROW(…) IS DISTINCT FROM ROW(…)`; в конце — отключение невиданного одним `UPDATE` на таблицу в одной транзакции с записью успеха, для курортов и отелей — с удержанием резкого сокращения страны), `CatalogSync` (обход: города → страны каждого города → по стране курорты, питание, отели всех городов, откуда она продаётся; свой предел в два запроса одновременно; первый сбой отменяет остальные запросы; проверка резкого сокращения городов и стран), `CatalogJobs` (постановка `catalog.sync` с `singletonKey` поставщика, ежедневная `catalog.sync-all`, обработчик: повторяемый сбой проваливает попытку, окончательный — `TerminalJobError`) и `CatalogModule` (в web и worker). `JobRunner` регистрирует обработчики с `perJobResults` и отправляет задачу с `TerminalJobError` в `dead-letter` без повторов. Очередь `catalog.sync` — политика `exclusive`, срок задачи три часа, пульс 60 с, повторы через 5–40 минут; расписание `catalog.sync-all` — `0 22 * * *` UTC. Режим проверки: `AMIN_RELEASE_CHECK` в `AppConfig`, pg-boss пробного worker без `schedule` и под своим именем (`bossOptions`), `JobRunner` не вызывает `work()` и `schedule()`; `deploy.sh` больше не перезапускает работающий worker после отказа.

**Tech Stack:** то же, что в этапе 1 и части 1 (Node.js 24, TypeScript 6, NestJS 12 на Fastify 5, zod 4, Drizzle 0.45 и PostgreSQL 18, pg-boss 12.36, Vitest 5). Новых зависимостей нет.

**Spec:** `docs/superpowers/specs/2026-10-05-travel-platform-design.md` — раздел 4 «Каталог» (таблицы каталога, `last_sync_at`), 5 (возможности `reference` и `hotels`, общий набор ошибок, «Синхронизация каталога»: раз в сутки, сбой не останавливает поиск, используется последняя успешная версия), 10 (`catalog.sync`: раз в сутки и по кнопке, с повторами; задачи идемпотентны), 11 (IP не в списке → `auth`, поставщик помечается неработающим в админке). Общий план этапа: `docs/superpowers/plans/2026-10-07-stage-2/README.md` — разделы 3 («Синхронизация каталога»), 5 («Режим проверки worker»; задачи в `dead-letter` с `redrive` — раздел «Ошибки» части 6), 7 (запись пачками, нет запросов к поставщику внутри транзакции), 8 (объём каталога), 9 («Учесть из части 1»: для параметров запроса — обычные схемы, не `samoOptional`; вопрос 18 о `name`/`nameAlt`). Справочник SAMO: `docs/discovery/06-samo-api-reference.md`, раздел 2 (`SearchTour_STATES`, `SearchTour_TOWNS`, `SearchTour_MEALS`, `SearchTour_HOTELS`: обязательны и `TOWNFROMINC`, и `STATEINC`; у `SearchTour_HOTELS` нет страниц); примеры — `docs/discovery/samples/samo-docs/`. Правила этапа 1: `docs/superpowers/plans/2026-10-06-stage-1/README.md`, разделы 10–11; очереди, расписания и обработчики — как в `04-queue-and-worker.md` этапа 1.

**Откуда взят код плана.** Весь код собран в черновой копии репозитория. Затем этот план применён буквально к чистой копии на `07104a0` задача за задачей: файлы записаны из текста плана скриптом, команды выполнены как написаны. Выводы шагов «падают» и «проходят» и строки `Tests` ниже — из этого прогона; после каждой задачи `pnpm check` завершался с кодом 0. Если результат команды отличается от указанного — это расхождение плана с реальностью: остановитесь и сообщите. Для шагов «тесты падают» главное — какие тесты падают и почему; при другом итоговом числе сверьте список падающих тестов и сообщите о разнице.

**Решения части 2** (спецификация и общий план их не задают; выбраны здесь, легко поменять):

| Что | Значение | Где |
| --- | --- | --- |
| Разбиение | семь задач: таблицы; режим проверки worker (независим от каталога и нужен до первого настоящего расписания); справочные методы адаптера; запись каталога; обход поставщика; очередь и расписание; замер объёма и описание. У каждой задачи одна забота и свои тесты; `job-runner.ts` меняется дважды — режимом проверки (задача 2) и окончательными сбоями (задача 6) | — |
| Миграции | `0006_catalog.sql` создаёт drizzle-kit по `schema.ts`; триггеры `updated_at` шести таблиц и суженный триггер `suppliers` — в custom-миграции `0007_catalog_triggers.sql`, как в `0001` и `0005`. Обе только добавляют или сужают (таблицы, колонки, ограничения, индексы, `CREATE OR REPLACE TRIGGER`): прежний релиз работает на новой схеме, его запросы перечисляют свои колонки. Снимки и журнал drizzle-kit — те, что создаст команда (в них случайные id и время); проверка — `db:check` и `db:generate` без изменений | `apps/api/drizzle/` |
| Таблицы каталога | по одной на сущность спецификации, строки всех поставщиков вместе, ключ — уникальный индекс (`supplier_id`, `external_id`), у направлений — (`supplier_id`, `departure_external_id`, `country_external_id`). `external_id` — текст (у SAMO числа, у другого API может быть иначе). `name` — что показывать (по-русски, если поставщик даёт), `latin_name` — латинское, если есть. `supplier_id` — внешний ключ с `ON DELETE CASCADE`: каталог принадлежит поставщику, а поставщики создаются и удаляются только миграциями. `created_at`, `updated_at` с триггером, который срабатывает, только если строка действительно изменилась | `schema.ts`, `0007_catalog_triggers.sql` |
| `updated_at` поставщика | означает «изменён миграцией или администратором»: триггер `suppliers` сужен до собственных полей (`code`, `name`, `adapter`, `env_index`, `enabled`, `commission_percent`), колонки синхронизации его не двигают. Новую колонку `suppliers` (не состояние синхронизации) нужно добавить в этот список | `0007_catalog_triggers.sql` |
| Отметка «видели в этой синхронизации» | **не колонкой.** Требование «у каждой строки отметка синхронизации» и требование «повторная синхронизация того же каталога ничего не пишет» несовместимы: отметка переписывала бы каждую строку каждый день. Синхронизация держит в памяти id увиденного (только строки id: 20 000 отелей — около мегабайта) и в конце отключает остальное одним `UPDATE … WHERE active AND NOT EXISTS (SELECT 1 FROM unnest($ids) …)` на таблицу (hash anti join: 82 мс на 100 000 строк при 95 000 id). Когда строку отключили, видно по её `updated_at` | `catalog-store.ts` |
| Колонки отелей | из `SearchTour_HOTELS` — только нужное поиску и AI: `resort_external_id` (`townKey`), `country_external_id` (страна, под которой отель получен: «отели страны» без соединения с курортами; SAMO отдаёт отели по стране), `name`/`latin_name`, `stars` (`star` как у поставщика: `*****`, `HV-1`), `star_key` (`starKey`), `star_group_keys` (`starGroupList` — id групп категорий, их принимает фильтр `STARS` поиска цен, часть 4), `latitude`/`longitude` (обе или ни одной, в пределах шара — CHECK). Не хранятся: `starAlt` (тот же текст), `typeList` (типы отелей поиску не нужны), `www`, `registry_*`, `selected`; описание, фото и атрибуты — с описанием отеля позже | `schema.ts` |
| Индексы | ключ (`supplier_id`, `external_id`) обслуживает «всё поставщика»; частичные (`WHERE active`) — по родителю: курорты и отели страны, отели курорта, города вылета, откуда продаётся страна (`supplier_routes` по стране); «страны города вылета» — ключ направлений. Поиска по названию (`pg_trgm`) нет: часть 2 по названию не читает (перенос ниже) | `schema.ts` |
| Колонки курортов, стран, питания | курорт: `country_external_id`, имена; регион (`region`, `regionKey`) и районы не хранятся — фильтр поиска принимает id курорта. Страна: имена (`stateISO`, `restrict` не нужны). Питание — группы (`SearchTour_MEALS` отдаёт группы, их id принимает фильтр `MEALS`); они общие для поставщика, без страны. Курорты и отели — без измерения «город вылета»: они хранятся по поставщику и стране (перенос ниже) | `schema.ts` |
| Состояние синхронизации | на `suppliers`: `last_sync_at` (имя из спецификации; конец последней успешной), `last_sync_attempt_at` (начало последней любой), `last_sync_outcome` (`ok`, коды `SUPPLIER_ERROR_CODES`, `internal` — сбой у нас, `interrupted` — задачу остановили; текст с CHECK, как роли), `last_sync_error` (предложение для админки: у ошибки поставщика — её `message` без токена и адреса; у нашей — `internal error; the worker log has the details`, сама ошибка — только в журнале; при `ok` — что удержано от отключения или пусто), `last_sync_counts` (jsonb `CatalogSyncSummary`: сколько чего увидела последняя успешная, `skipped` — пропущенные строки, `held` — удержанное). Сбой не трогает `last_sync_at` и `last_sync_counts`. Известное: при корректной остановке worker пул закрывается сразу после провала задачи, и исход `interrupted` может не записаться (`catalog sync failure not recorded` в журнале) — тогда `last_sync_attempt_at` новее `last_sync_at`, и часть 5 показывает это как прерванную попытку | `schema.ts`, `catalog-store.ts`, `catalog-sync.ts` |
| Контракт адаптера | `listCountries(departure)`, `listResorts(departure, country)`, `listMeals(departure, country)`, `listHotels(departure, country)`. Спецификация пишет `listResorts(country)`, `listMeals()`, `listHotels(country)`, но SAMO отдаёт эти справочники только для пары «город вылета, страна» (`TOWNFROMINC` и `STATEINC` обязательны) — контракт подогнан под это. `getHotel(id)` (возможность `hotels`) в эту часть не входит: переносится в часть, где впервые показывается карточка отеля. `SamoAdapter.capabilities` = {`reference`, `hotels`}. Пустой ответ SAMO «ничего не найдено» (`no_results`) у справочного метода — пустой список. Курорты, питание и отели возвращаются как `SupplierListing` (`items`, `skipped`, `problems` — до трёх путей полей без значений) | `travel-supplier.ts`, `samo-adapter.ts` |
| Названия | правило части 1 для всех справочников: `name` результата — `nameAlt`, если он непуст, а латинское `name` — в `latinName`; без `nameAlt` (пример `SearchTour_STATES`, где `name` по-русски) — `name`. Часть 7 подтверждает (вопрос 18) | `samo-adapter.ts` |
| Чтение ответов | конверт (массив под именем метода), города вылета и страны — строго: плохая строка — `unknown` с путём поля (от них зависит весь остальной каталог). Курорты, питание и отели — построчно: строка без `id`, непустого `name` или (у отеля) `townKey` пропускается и считается; если пропущено больше `unreadableRowsAllowed(n)` = min(50, max(1, ⌊n/100⌋)), вызов — `unknown` с путём первой плохой строки (тогда неверно наше чтение, а не данные). Необязательные поля (`nameAlt`, `star`, `starKey`, `starGroupList`, координаты) с неверным форматом читаются как отсутствующие; `starGroupList` — цифры с любыми разделителями (`4,14,` → `4`, `14`). id — неотрицательное целое числом или строкой цифр, хранится текстом. Координаты вне шара, только одна из двух и `0, 0` — «места нет». Параметры запроса — id из цифр (иначе `bad_request` без запроса) — обычной проверкой, не `samoOptional` (учёт части 1) | `samo-adapter.ts` |
| Время на справочник отелей | `SearchTour_HOTELS` без страниц: вызову — 60 с (`SAMO_HOTELS_TIMEOUT_MS`, параметр вызова `timeoutMs` транспорта), остальным — 15 с транспорта. Ожидание свободного места входит в срок, но синхронизация не ставит запрос в очередь транспорта | `samo-transport.ts`, `samo-adapter.ts` |
| Образцы | `SearchTour_STATES/TOWNS/MEALS/HOTELS.json` — из XML-примеров страниц методов по правилу JSON документации (массив под именем метода, значения строками, пустой элемент — `""`, вложенный список — массив); правило и происхождение каждого файла — в README папки. Большие каталоги тесты строят сами (`test/support/samo-catalog.ts`) | `test/fixtures/samo/` |
| Тестовый сервер SAMO | ответ теста может быть функцией параметров запроса (`TOWNFROMINC`, `STATEINC`): свой справочник на каждый город и страну | `test/support/fake-samo-server.ts` |
| Порядок обхода | города вылета → страны каждого города (это и есть направления) → **по стране**: курорты, питание и отели всех городов, откуда она продаётся. Страна записывается и забывается до запроса следующей: в памяти ответы одной страны (при 3 городах × 2 000 отелей — 6 000 отелей), а не всего каталога. Одинаковые курорты и отели разных городов сливаются в памяти (первый побеждает) и пишутся один раз; питание копится по всему каталогу (единицы строк). Отель или курорт под двумя странами остаётся под первой (иначе каждая синхронизация переносила бы его туда и обратно, переписывая дважды) | `catalog-sync.ts` |
| Одновременные запросы | синхронизация держит свой предел — `CATALOG_SYNC_REQUESTS_AT_A_TIME` = предел транспорта (2): запрос стартует только при свободном месте. Транспорт держал бы лишние запросы в своей очереди, а ожидание там входит в его срок — последние запросы большой страны истекали бы, не начавшись. Первый сбой отменяет остальные запросы синхронизации (`AbortController` вместе с `job.signal`) | `catalog-sync.ts` |
| Запись | пачки по 1 000 строк (`CATALOG_WRITE_BATCH`: строка отеля — 11 параметров, до предела PostgreSQL в 65 535 далеко; пачка — миллисекунды при пределе оператора 15 с). Известная строка обновляется, только если её данные отличаются или она была выключена (`ROW(…) IS DISTINCT FROM ROW(excluded…)`): неизменная не переписывается — ни новой версии строки, ни триггера. Каждая запись — отдельный короткий оператор после ответа поставщика; транзакция одна — в конце: отключение невиданного во всех таблицах и запись успеха | `catalog-store.ts` |
| Отключение | только в конце полностью успешной синхронизации; строки не удаляются (на них сошлются предложения и заявки), а увиденная снова включается. Сбой посередине оставляет всё, что было активно, активным; уже записанное этой синхронизацией (новые и изменившиеся строки) остаётся — это верные данные | `catalog-store.ts` |
| Удержание резкого сокращения | пустой или урезанный ответ одной страны или одного города вылета (сбой оператора, `no_results` у направления, закрытого на ночь) не должен убрать страну или город из поиска на сутки. **По городу вылета:** если город ещё в `SearchTour_TOWNFROMS`, но теряет больше половины своих направлений (пустой `SearchTour_STATES`), они остаются активными. **По стране:** если страна ещё продаётся (её отдаёт `SearchTour_STATES`) и теряет больше max(20, 30 % своих активных) курортов или отелей, они остаются активными (`CATALOG_SHRINK_MIN_ROWS`, `CATALOG_SHRINK_SHARE`); один оператор с CTE на таблицу. **Целиком:** если городов вылета или стран меньше половины прежнего успеха, не отключается ничего. Исход остаётся `ok`; удержанное записано в `last_sync_counts.held` (`countries`, `departures`, `resorts`, `hotels`, `routes`, `all`) и `last_sync_error` и в журнале (`catalog shrink held`). Следующая синхронизация, увидевшая то же самое, принимает это как настоящее: страна из `held.countries` или город из `held.departures` прошлого успеха (или прошлый `held.all`) не удерживается второй раз. Страна, исчезнувшая из всех направлений, и город, исчезнувший из `SearchTour_TOWNFROMS`, отключаются сразу | `catalog-store.ts`, `catalog-sync.ts` |
| Пустой список городов | сбой `unknown` (`CatalogSyncError`), повторяемый: скорее обслуживание у оператора, чем правда; стереть весь каталог из-за пустого ответа опаснее, чем пропустить обновление | `catalog-sync.ts` |
| Очередь `catalog.sync` | данные — `{ supplierId }`; политика `exclusive` и `singletonKey` = id поставщика: на поставщика одна задача в очереди, в ожидании повтора или в работе; повторная просьба получает `null`. Синхронизации разных поставщиков независимы. `heartbeatSeconds` 60: worker подтверждает задачу каждые 30 с, задачу убитого worker (OOM, `docker kill`) супервизор проваливает за 1–2 минуты, и она идёт в обычный повтор через 5–10 минут; до него место поставщика в очереди занято (`exclusive` считает и ожидающую повтора), но не на часы. `expireInSeconds` 10 800 (3 ч): синхронизация — 1 + D + 3·R запросов (D городов, R направлений) по два одновременно и обрывается на первом истёкшем запросе, так что срок нужен под медленную, но здоровую синхронизацию: у крупного поставщика 10 городов × 40 стран — 1 211 запросов, 20–30 минут при обычных 2–3 с и около 70 минут, если каждый справочник отелей отвечает 15 с, а прочее 3 с; три часа — запас в 2,5 раза. Повторы — три, `retryDelay` 300 с с ростом: 5–10, 10–20, 20–40 минут (поставщика, который лежит, не долбим) | `queues.ts` |
| Какие сбои повторяются | `timeout`, `unavailable`, сбои у нас (база перезапускается), прерванная задача и пустой список городов — да (попытка проваливается, pg-boss повторяет). `auth`, `bad_request`, `unknown`, `narrow_range`, `no_results` — нет: следующая попытка встретит то же. Такой сбой обработчик бросает как `TerminalJobError`; `JobRunner` (`work()` с `perJobResults: true`, pg-boss 12.36) отвечает за задачу статусом `deadletter`: задача проваливается сразу, без оставшихся повторов, и попадает в `dead-letter` (раздел «Ошибки» части 6, `redrive` после исправления), строка `job failed` — уровнем error с `terminal: true`. Сбой записан у поставщика до этого | `catalog-sync.ts`, `catalog-jobs.ts`, `job-runner.ts`, `terminal-job-error.ts` |
| Расписание | `catalog.sync-all` в 22:00 UTC (04:00 в Бишкеке, 01:00 в Москве) ставит `catalog.sync` каждому включённому и настроенному поставщику; уже стоящий в очереди не дублируется. По запросу (`CatalogJobs.requestSync`) синхронизируется и выключенный администратором поставщик (каталог у него остаётся, поиск его не берёт); ненастроенный, неизвестный или без `reference`/`hotels` — пропускается со строкой журнала | `queues.ts`, `catalog-jobs.ts` |
| Одна синхронизация на worker | `JobRunner` берёт задачи очереди по одной (`localConcurrency: 1`, этап 1): два поставщика синхронизируются друг за другом. Синхронизации ждут сеть поставщика, а не процессор, и у каждого поставщика свой предел; параллельность можно добавить, если сутки станут тесны | `job-runner.ts` |
| Режим проверки | `AMIN_RELEASE_CHECK` в `AppConfig` (`1` — да; не задана, пусто, `0` — нет; иное — процесс не стартует). Пробный worker запускает pg-boss и регистрирует экземпляр под именем `amin-worker-release-check`, но без `schedule` (не создаёт задач по расписаниям; опции собирает `bossOptions`, их проверяет unit-тест), без `work()` и без записи расписаний; одна строка журнала `release check: no jobs taken and no schedules written`. Работающий worker после отказа релиза больше не перезапускается в `deploy.sh`: пробный расписаний не пишет. Ручной откат на образ до этой части: его пробный worker флага не знает и работает как обычный (README) | `config.ts`, `pg-boss.ts`, `queue.module.ts`, `job-runner.ts`, `deploy.sh` |
| Журнал синхронизации | `catalog country synced` (debug: поставщик, страна, сколько городов, курортов, отелей), `catalog rows skipped` (warn: вид, город, страна, сколько, пути полей без значений), `catalog shrink held` (warn: удержанное), `catalog synced` (info: число строк каждого вида — увиденных, записанных, отключённых, пропущенных, удержанных — и время), `catalog sync failed` (warn: исход, повторится ли, ошибка под `err`), `catalog syncs requested` (info: коды поставщиков — поставлены, уже стоят, пропущены). Данных каталога и токена в журнале нет | `catalog-sync.ts`, `catalog-jobs.ts` |
| Объём | замер на синтетическом каталоге 3 города × 10 стран × 2 000 отелей (60 000 строк отелей прочитано, 20 000 записано) через тестовый сервер на ноутбуке разработчика: первая синхронизация 1,6 с, 46 операторов SQL (отели — 20 `INSERT`; ещё один оператор — чтение прежнего итога), рост кучи около 100–110 МиБ (вместе с тестовым сервером, который строит ответы в том же процессе); повторная — 1,3 с, ни одна строка не переписана. Тест держит щедрые пределы (60 с, 30 с, 256 МиБ) | `catalog-volume.int-spec.ts` |
| Переносы в следующие части | часть 3: синхронизация читает тот же предел одновременных запросов, что транспорт (сейчас — копия константы). Этап 4: AI-поиск из worker идёт через тот же транспорт — синхронизации дать меньше мест, чем транспорту, или отдельный предел поиску. Часть 4 или 5: курорты и отели без измерения «город вылета» — форма может показать отель, который из выбранного города не продаётся (поиск ответит пусто); поиск по названию — GIN `pg_trgm` по `name`/`latin_name` отдельной миграцией. Часть 5: «прервана», если `last_sync_attempt_at` новее `last_sync_at` и задачи нет. Часть 7: время и размер `SearchTour_HOTELS` на большом направлении (вопрос 21) — подтвердить 60 с | — |

**Сколько тестов проходит после каждой задачи** (строка `Tests` в выводе `pnpm test`; до части — `Tests  734 passed (734)`, `Test Files  52 passed (52)`):

| После задачи | Tests | Test Files |
| --- | --- | --- |
| 1 | 747 passed | 53 passed |
| 2 | 759 passed | 55 passed |
| 3 | 805 passed | 57 passed |
| 4 | 823 passed | 58 passed |
| 5 | 849 passed | 60 passed |
| 6 | 862 passed | 61 passed |
| 7 | 864 passed | 62 passed |

**Часть готова, когда** все семь задач закоммичены и `pnpm check` из корня завершается с кодом 0.

## Global Constraints

Правила этапа 1 (разделы Global Constraints планов частей 1–7 и разделы 10–11 общего плана этапа 1) и части 1 этапа 2 действуют полностью. К ним добавляются:

1. **Токен поставщика** по-прежнему уходит только через транспорт: ни в каталог, ни в `last_sync_error`, ни в журнал синхронизации, ни в данные или результат задачи. Тесты используют только тестовый сервер SAMO и поддельные токены (`fake-…`); `.env` и `connections.md` не читаются.
2. **Строки каталога не удаляются.** Исчезнувшее у поставщика — `active = false`, и только в конце полностью успешной синхронизации; резкое сокращение — через одну синхронизацию.
3. **Внутри транзакции нет запросов к поставщику;** запись — пачками по `CATALOG_WRITE_BATCH`, ни одного оператора на строку; неизменная строка не переписывается.
4. **Каждый запрос синхронизации получает сигнал задачи** (`job.signal`) и стартует только при свободном месте в пределе синхронизации.
5. **Задачи идемпотентны:** повтор `catalog.sync` после сбоя на любом шаге даёт тот же каталог.
6. **Миграции только добавляют:** прежний релиз работает на новой схеме.
7. **Новых зависимостей нет.**

## Review Focus

1. **Сбой не портит каталог.** Отключение только после полной синхронизации, резкое сокращение удерживается на одну синхронизацию, пустой список городов не стирает каталог, сбой записывается у поставщика без потери последнего успеха. Тесты: Task 4 (`the end of a complete sync`, `a shrink too sharp to trust`, `the routes of a departure city still listed`, `records the start of an attempt and a failure without touching the last success`), Task 5 (`keeps the previous catalog active when a request fails mid-way, and records why`, `holds back one sync the loss of a country that is still sold, then takes it`, `holds back one sync the routes of a departure city that suddenly sells nothing`, `holds back the whole catalog once when the countries fall by more than half`, `refuses a catalog without departure cities and keeps the old one`, `stops when its signal aborts, records the interruption and switches nothing off`).
2. **Запись пачками и без лишних изменений.** Тесты: Task 4 (`writes the hotels of a large country in batches, never a statement per row`, `rewrites nothing when the same catalog comes again`, `rewrites only the rows that changed, and moves their updated_at`), Task 5 (`reads the whole catalog and writes each entity once, however many routes list it`, `writes nothing when the same catalog comes again, and still records the success`, `writes a hotel listed under two countries once per sync, under the first`), Task 7 (объём).
3. **Очередь.** Одна задача на поставщика, повторы только проходящих сбоев, окончательные — в `dead-letter` сразу, пульс задачи, расписание только включённых и настроенных. Тесты: Task 6 (`catalog-jobs.int-spec.ts`, `worker-queue.int-spec.ts`: `sends a job that fails for good to the dead-letter queue at once, without its retries`), Task 5 (`catalog-sync.spec.ts`).
4. **Режим проверки.** Пробный worker не берёт задач и не пишет расписаний, его pg-boss не создаёт задач по расписаниям, но очередь запускает. Тесты: Task 2 (`worker-release-check.int-spec.ts`, `pg-boss.spec.ts`, `config.spec.ts`).
5. **Адаптер.** Документированные параметры, пара «город, страна», строгие города и страны, построчные курорты, питание и отели с порогом, `no_results` — пустой список, минута на отели. Тесты: Task 3.

---

### Task 1: Таблицы каталога и состояние синхронизации

Шесть таблиц каталога в схеме Drizzle с ключами, признаком `active` и индексами для чтения частей 4 и 5; пять колонок состояния синхронизации у `suppliers`; миграция таблиц (drizzle-kit) и custom-миграция с триггерами `updated_at` и суженным триггером `suppliers`.

**Files:**
- Modify: `apps/api/src/db/schema.ts` (весь файл: `CATALOG_SYNC_OUTCOMES`, `CatalogCounts`, `CatalogSyncSummary`, колонки `last_sync_*` у `suppliers`, `supplierDepartures`, `supplierCountries`, `supplierRoutes`, `supplierResorts`, `supplierMeals`, `supplierHotels` и типы их строк)
- Create: `apps/api/drizzle/0006_catalog.sql`, `apps/api/drizzle/0007_catalog_triggers.sql`, `apps/api/drizzle/meta/0006_snapshot.json`, `apps/api/drizzle/meta/0007_snapshot.json` (все четыре создаёт drizzle-kit; содержимое `0007_catalog_triggers.sql` пишется руками)
- Modify: `apps/api/drizzle/meta/_journal.json` (дописывает drizzle-kit)
- Test: `apps/api/test/catalog-tables.int-spec.ts`
- Test: `apps/api/test/migrate.int-spec.ts`, `apps/api/test/schema.int-spec.ts`, `apps/api/test/database.int-spec.ts`, `apps/api/test/suppliers-table.int-spec.ts` (весь файл каждый)

**Interfaces:**
- Consumes (этап 1, часть 1): `createdAt()`, `updatedAt()`, функция `set_updated_at()` миграции `0001`, таблица `suppliers`; `SUPPLIER_ERROR_CODES`; тестовые `createPool`, `createDb`, `findPgError`, `isUniqueViolation`, `PgErrorCode`.
- Produces: `CATALOG_SYNC_OUTCOMES` (`ok`, семь кодов поставщика, `internal`, `interrupted`), `CatalogSyncOutcome`, `CatalogCounts` (`departures`, `countries`, `routes`, `resorts`, `meals`, `hotels`), `CatalogSyncSummary` (`CatalogCounts` и `skipped: { resorts, meals, hotels }`, `held: { all, countries, departures, routes, resorts, hotels }`) — тип `lastSyncCounts`; триггер `suppliers_set_updated_at` срабатывает только на собственные поля поставщика; колонки `suppliers.lastSyncAt`, `lastSyncAttemptAt`, `lastSyncOutcome`, `lastSyncError`, `lastSyncCounts` и ограничение `suppliers_last_sync_outcome_check`; таблицы `supplierDepartures`, `supplierCountries`, `supplierRoutes`, `supplierResorts`, `supplierMeals`, `supplierHotels` (ключи `supplier_<таблица>_supplier_id_external_id_key`, у направлений `supplier_routes_supplier_id_departure_country_key`; частичные индексы `supplier_hotels_supplier_id_country_idx`, `supplier_hotels_supplier_id_resort_idx`, `supplier_resorts_supplier_id_country_idx`, `supplier_routes_supplier_id_country_idx`; CHECK координат `supplier_hotels_latitude_check`, `supplier_hotels_longitude_check`, `supplier_hotels_coordinates_check`; триггеры `supplier_<таблица>_set_updated_at`); типы `SupplierDepartureRow` … `SupplierHotelRow`.

- [ ] **Step 1: Написать падающие тесты**

Создайте `apps/api/test/catalog-tables.int-spec.ts`:

```ts
import { eq, inArray, sql } from 'drizzle-orm';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, inject, it } from 'vitest';
import { loadConfig } from '../src/config/config.js';
import { createDb, createPool, type Db } from '../src/db/client.js';
import { findPgError, isUniqueViolation, PgErrorCode } from '../src/db/errors.js';
import {
  CATALOG_SYNC_OUTCOMES,
  supplierCountries,
  supplierDepartures,
  supplierHotels,
  supplierMeals,
  supplierResorts,
  supplierRoutes,
  suppliers,
} from '../src/db/schema.js';
import { SUPPLIER_ERROR_CODES } from '../src/suppliers/supplier-error.js';

/** Codes of the suppliers this file adds; the seeded rows are never changed here. */
const TEST_CODES = ['test-catalog'];

/** Rejections are the subject here: returns what an insert threw. */
async function rejection(work: Promise<unknown>): Promise<unknown> {
  try {
    await work;
  } catch (error) {
    return error;
  }
  throw new Error('the database accepted the statement');
}

describe('catalog tables', () => {
  let pool: pg.Pool;
  let db: Db;
  let supplierId: string;

  beforeAll(() => {
    const config = loadConfig({ DATABASE_URL: inject('databaseUrl') });
    pool = createPool(config, 'amin-test', () => undefined);
    db = createDb(pool);
  });

  beforeEach(async () => {
    const [row] = await db
      .insert(suppliers)
      .values({ code: 'test-catalog', name: 'Test Catalog', adapter: 'samo', envIndex: 9 })
      .returning();
    supplierId = row!.id;
  });

  afterEach(async () => {
    // The catalog rows go with the supplier (ON DELETE CASCADE).
    await db.delete(suppliers).where(inArray(suppliers.code, TEST_CODES));
  });

  afterAll(async () => {
    await pool.end();
  });

  const hotel = (overrides: Partial<typeof supplierHotels.$inferInsert> = {}) => ({
    supplierId,
    externalId: '16531',
    countryExternalId: '6',
    resortExternalId: '4302',
    name: 'Adora Golf Resort',
    ...overrides,
  });

  it('allows every outcome of a sync the code can record, and nothing else', async () => {
    expect(CATALOG_SYNC_OUTCOMES).toEqual([
      'ok',
      ...SUPPLIER_ERROR_CODES,
      'internal',
      'interrupted',
    ]);

    for (const outcome of CATALOG_SYNC_OUTCOMES) {
      await db
        .update(suppliers)
        .set({ lastSyncOutcome: outcome })
        .where(eq(suppliers.id, supplierId));
    }
    const error = await rejection(
      db
        .update(suppliers)
        .set({ lastSyncOutcome: 'broken' as 'ok' })
        .where(eq(suppliers.id, supplierId)),
    );

    expect(findPgError(error)).toMatchObject({
      code: PgErrorCode.checkViolation,
      constraint: 'suppliers_last_sync_outcome_check',
    });
  });

  it('starts a supplier with an empty sync state and keeps the counts as JSON', async () => {
    const [fresh] = await db.select().from(suppliers).where(eq(suppliers.id, supplierId));
    expect(fresh).toMatchObject({
      lastSyncAt: null,
      lastSyncAttemptAt: null,
      lastSyncOutcome: null,
      lastSyncError: null,
      lastSyncCounts: null,
    });

    const counts = {
      departures: 2,
      countries: 3,
      routes: 4,
      resorts: 5,
      meals: 6,
      hotels: 7,
      skipped: { resorts: 0, meals: 0, hotels: 1 },
      held: { all: false, countries: ['6'], departures: [], routes: 0, resorts: 0, hotels: 12 },
    };
    const [updated] = await db
      .update(suppliers)
      .set({ lastSyncCounts: counts })
      .where(eq(suppliers.id, supplierId))
      .returning();

    expect(updated?.lastSyncCounts).toEqual(counts);
  });

  it("keeps a supplier's updated_at for its own changes, not for the state of its sync", async () => {
    const earlier = new Date(Date.now() - 60_000);
    await db.execute(sql`UPDATE suppliers SET updated_at = ${earlier} WHERE id = ${supplierId}`);
    // The trigger is narrowed to the supplier's own columns, so the line above sticks.
    const [stamped] = await db.select().from(suppliers).where(eq(suppliers.id, supplierId));
    expect(stamped?.updatedAt).toEqual(earlier);

    const [synced] = await db
      .update(suppliers)
      .set({
        lastSyncAttemptAt: new Date(),
        lastSyncAt: new Date(),
        lastSyncOutcome: 'ok',
        lastSyncError: 'kept',
      })
      .where(eq(suppliers.id, supplierId))
      .returning();
    const [renamed] = await db
      .update(suppliers)
      .set({ name: 'Renamed' })
      .where(eq(suppliers.id, supplierId))
      .returning();

    expect(synced?.updatedAt).toEqual(earlier);
    expect(renamed!.updatedAt.getTime()).toBeGreaterThan(earlier.getTime() + 30_000);
  });

  it('fills in the id, the active flag and the timestamps of a catalog row', async () => {
    const [row] = await db.insert(supplierHotels).values(hotel()).returning();

    expect(row).toMatchObject({
      active: true,
      latinName: null,
      stars: null,
      starKey: null,
      starGroupKeys: [],
      latitude: null,
      longitude: null,
    });
    expect(row?.updatedAt).toEqual(row?.createdAt);
  });

  it('keeps one row per supplier and external id in every table', async () => {
    const tables = [
      [
        supplierDepartures,
        'supplier_departures_supplier_id_external_id_key',
        { externalId: '2', name: 'Москва' },
      ],
      [
        supplierCountries,
        'supplier_countries_supplier_id_external_id_key',
        { externalId: '6', name: 'Турция' },
      ],
      [
        supplierMeals,
        'supplier_meals_supplier_id_external_id_key',
        { externalId: '2', name: 'BB' },
      ],
      [
        supplierResorts,
        'supplier_resorts_supplier_id_external_id_key',
        { externalId: '5', countryExternalId: '6', name: 'Анталия' },
      ],
      [
        supplierRoutes,
        'supplier_routes_supplier_id_departure_country_key',
        { departureExternalId: '2', countryExternalId: '6' },
      ],
      [supplierHotels, 'supplier_hotels_supplier_id_external_id_key', hotel()],
    ] as const;

    for (const [table, constraint, values] of tables) {
      const row = { supplierId, ...values };
      // The tables differ in their columns; each gets the values of its own shape.
      await db.insert(table).values(row as never);
      const error = await rejection(db.insert(table).values(row as never));
      expect(isUniqueViolation(error, constraint)).toBe(true);
    }
  });

  it('keeps the same external id apart for two suppliers', async () => {
    const [other] = await db
      .insert(suppliers)
      .values({ code: 'test-catalog-2', name: 'Other', adapter: 'samo', envIndex: 8 })
      .returning();
    try {
      await db.insert(supplierHotels).values(hotel());
      await db.insert(supplierHotels).values(hotel({ supplierId: other!.id }));

      const rows = await db
        .select({ supplierId: supplierHotels.supplierId })
        .from(supplierHotels)
        .where(eq(supplierHotels.externalId, '16531'));
      expect(rows).toHaveLength(2);
    } finally {
      await db.delete(suppliers).where(eq(suppliers.id, other!.id));
    }
  });

  it.each([
    [{ latitude: 91, longitude: 30 }, 'supplier_hotels_latitude_check'],
    [{ latitude: 36, longitude: -181 }, 'supplier_hotels_longitude_check'],
    [{ latitude: 36.5, longitude: null }, 'supplier_hotels_coordinates_check'],
  ])('rejects the coordinates %o', async (coordinates, constraint) => {
    const error = await rejection(db.insert(supplierHotels).values(hotel(coordinates)));

    expect(findPgError(error)).toMatchObject({ code: PgErrorCode.checkViolation, constraint });
  });

  it('keeps the category groups as a list', async () => {
    const [row] = await db
      .insert(supplierHotels)
      .values(hotel({ stars: '*****', starKey: '5', starGroupKeys: ['484', '14'] }))
      .returning();

    expect(row).toMatchObject({ stars: '*****', starKey: '5', starGroupKeys: ['484', '14'] });
  });

  it('moves updated_at on a change and leaves it alone on a no-op update', async () => {
    const earlier = new Date(Date.now() - 60_000);
    const [created] = await db
      .insert(supplierHotels)
      .values(hotel({ createdAt: earlier, updatedAt: earlier }))
      .returning();

    const [unchanged] = await db
      .update(supplierHotels)
      .set({ name: 'Adora Golf Resort' })
      .where(eq(supplierHotels.id, created!.id))
      .returning();
    const [changed] = await db
      .update(supplierHotels)
      .set({ active: false })
      .where(eq(supplierHotels.id, created!.id))
      .returning();

    expect(unchanged?.updatedAt).toEqual(earlier);
    expect(changed!.updatedAt.getTime()).toBeGreaterThan(earlier.getTime() + 30_000);
  });

  it('gives every catalog table its updated_at trigger', async () => {
    const triggers = await db.execute<{ tgname: string }>(
      sql`SELECT tgname FROM pg_trigger WHERE tgname ~ '^supplier_[a-z]+_set_updated_at$' ORDER BY tgname`,
    );

    expect(triggers.rows.map((row) => row.tgname)).toEqual([
      'supplier_countries_set_updated_at',
      'supplier_departures_set_updated_at',
      'supplier_hotels_set_updated_at',
      'supplier_meals_set_updated_at',
      'supplier_resorts_set_updated_at',
      'supplier_routes_set_updated_at',
    ]);
  });

  it('indexes the reads of later parts: by supplier and parent, active rows only', async () => {
    const indexes = await db.execute<{ indexname: string; indexdef: string }>(
      sql`SELECT indexname, indexdef FROM pg_indexes WHERE schemaname = 'public' AND indexname ~ '^supplier_[a-z]+_.*_idx$' ORDER BY indexname`,
    );

    expect(
      indexes.rows.map((row) => `${row.indexname}: ${row.indexdef.replace(/^.* USING /, '')}`),
    ).toEqual([
      'supplier_hotels_supplier_id_country_idx: btree (supplier_id, country_external_id) WHERE active',
      'supplier_hotels_supplier_id_resort_idx: btree (supplier_id, resort_external_id) WHERE active',
      'supplier_resorts_supplier_id_country_idx: btree (supplier_id, country_external_id) WHERE active',
      'supplier_routes_supplier_id_country_idx: btree (supplier_id, country_external_id) WHERE active',
    ]);
  });
});
```

Тест добавляет своего поставщика `test-catalog` (номер 9) и удаляет его после каждого теста вместе с каталогом; записи `kompas` и `crystalbay` не меняются.

Замените содержимое `apps/api/test/migrate.int-spec.ts` целиком на:

```ts
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import pg from 'pg';
import { afterAll, describe, expect, inject, it } from 'vitest';
import { setTimeout as sleep } from 'node:timers/promises';
import {
  MIGRATIONS_FOLDER,
  MIGRATIONS_SCHEMA,
  MIGRATIONS_TABLE,
  runMigrations,
} from '../src/db/migrate.js';

import { createDatabase, dropDatabase } from './support/db-admin.js';

/** The SQLSTATE of the PostgreSQL error behind whatever the runner threw. */
function pgCode(error: unknown): string | undefined {
  let current: unknown = error;
  while (current instanceof Error) {
    if (current instanceof pg.DatabaseError) return current.code;
    current = current.cause;
  }
  return undefined;
}

/** Each test migrates a database of its own, so the order of tests does not matter. */
describe('runMigrations', () => {
  const created: string[] = [];

  async function freshDatabase(): Promise<string> {
    const { name, url } = await createDatabase(inject('adminUrl'), 'amin_migrate');
    created.push(name);
    return url;
  }

  async function query<T extends Record<string, unknown>>(url: string, sql: string): Promise<T[]> {
    const client = new pg.Client({ connectionString: url });
    await client.connect();
    try {
      return (await client.query<T>(sql)).rows;
    } finally {
      await client.end();
    }
  }

  const appliedRows = (url: string) =>
    query<{ count: string }>(
      url,
      `SELECT count(*) AS count FROM ${MIGRATIONS_SCHEMA}.${MIGRATIONS_TABLE}`,
    );

  afterAll(async () => {
    await Promise.all(created.map((name) => dropDatabase(inject('adminUrl'), name)));
  });

  it('applies every migration to an empty database and records each one', async () => {
    const url = await freshDatabase();

    const result = await runMigrations(url);

    expect(result).toEqual({ applied: 8 });
    const tables = await query<{ tablename: string }>(
      url,
      "SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename",
    );
    expect(tables.map((row) => row.tablename)).toEqual([
      'login_attempts',
      'manager_sessions',
      'managers',
      'supplier_countries',
      'supplier_departures',
      'supplier_hotels',
      'supplier_meals',
      'supplier_resorts',
      'supplier_routes',
      'suppliers',
    ]);
    const triggers = await query<{ tgname: string }>(
      url,
      "SELECT tgname FROM pg_trigger WHERE tgname LIKE '%_set_updated_at' ORDER BY tgname",
    );
    expect(triggers.map((row) => row.tgname)).toEqual([
      'managers_set_updated_at',
      'supplier_countries_set_updated_at',
      'supplier_departures_set_updated_at',
      'supplier_hotels_set_updated_at',
      'supplier_meals_set_updated_at',
      'supplier_resorts_set_updated_at',
      'supplier_routes_set_updated_at',
      'suppliers_set_updated_at',
    ]);
    const seeded = await query<{ code: string }>(
      url,
      'SELECT code FROM suppliers ORDER BY env_index',
    );
    expect(seeded.map((row) => row.code)).toEqual(['kompas', 'crystalbay']);
    expect(await appliedRows(url)).toEqual([{ count: '8' }]);
  });

  it('leaves no connection of its own behind', async () => {
    const url = await freshDatabase();

    await runMigrations(url);

    const sessions = await query<{ count: string }>(
      url,
      "SELECT count(*) AS count FROM pg_stat_activity WHERE application_name = 'amin-migrate' AND datname = current_database()",
    );
    expect(sessions).toEqual([{ count: '0' }]);
  });

  it('gives up, instead of hanging, when a table it needs is locked by another session', async () => {
    const url = await freshDatabase();
    await runMigrations(url);
    const holder = new pg.Client({ connectionString: url });
    await holder.connect();
    try {
      await holder.query('BEGIN');
      await holder.query(
        `LOCK TABLE ${MIGRATIONS_SCHEMA}.${MIGRATIONS_TABLE} IN ACCESS EXCLUSIVE MODE`,
      );

      const failed = await runMigrations(url, { lockTimeout: '200ms' }).then(
        () => undefined,
        (error: unknown) => error,
      );

      expect(pgCode(failed)).toBe('55P03');
    } finally {
      await holder.end();
    }
  });

  it('applies the lock timeout to the migration statements themselves', async () => {
    const url = await freshDatabase();
    await runMigrations(url);
    // Make the trigger migration and everything after it pending again, then hold a lock its
    // CREATE TRIGGER needs: the run stops there, before the later migrations.
    await query(url, `DELETE FROM ${MIGRATIONS_SCHEMA}.${MIGRATIONS_TABLE} WHERE id >= 2`);
    await query(url, 'DROP TRIGGER managers_set_updated_at ON managers');
    await query(url, 'DROP TABLE login_attempts');
    await query(url, 'DROP SCHEMA pgboss CASCADE');
    await query(
      url,
      'DROP TABLE supplier_departures, supplier_countries, supplier_routes, supplier_resorts, supplier_meals, supplier_hotels, suppliers',
    );
    const holder = new pg.Client({ connectionString: url });
    await holder.connect();
    try {
      await holder.query('BEGIN');
      await holder.query('LOCK TABLE managers IN ROW EXCLUSIVE MODE');

      const failed = await runMigrations(url, { lockTimeout: '200ms' }).then(
        () => undefined,
        (error: unknown) => error,
      );

      expect(pgCode(failed)).toBe('55P03');
      expect(String((failed as Error).message)).toContain('CREATE TRIGGER');
    } finally {
      await holder.end();
    }
  });

  it('reports a connection lost mid-run as an error with its cause, not as a crash', async () => {
    const url = await freshDatabase();

    const failed = await runMigrations(url, {
      onLocked: async () => {
        const admin = new pg.Client({ connectionString: url });
        await admin.connect();
        try {
          await admin.query(
            "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE application_name = 'amin-migrate' AND datname = current_database()",
          );
        } finally {
          await admin.end();
        }
      },
    }).then(
      () => undefined,
      (error: unknown) => error,
    );

    expect(failed).toBeInstanceOf(Error);
    expect(pgCode(failed)).toBe('57P01');
    expect(await appliedRows(url).catch(() => 'no table')).toBe('no table');
  });

  it('applies every migration in one transaction: a failure after the pg-boss schema undoes it all', async () => {
    const url = await freshDatabase();
    const folder = await mkdtemp(join(tmpdir(), 'amin-migrations-'));
    try {
      await cp(MIGRATIONS_FOLDER, folder, { recursive: true });
      const journalPath = join(folder, 'meta', '_journal.json');
      const journal = JSON.parse(await readFile(journalPath, 'utf8')) as {
        entries: { idx: number; when: number; tag: string }[];
      };
      const last = journal.entries.at(-1)!;
      journal.entries.push({ ...last, idx: last.idx + 1, when: last.when + 1, tag: '9999_fails' });
      await writeFile(journalPath, JSON.stringify(journal));
      await writeFile(
        join(folder, '9999_fails.sql'),
        'CREATE TABLE after_pgboss (id int);\n--> statement-breakpoint\nSELECT 1 / 0;',
      );

      const failed = await runMigrations(url, { migrationsFolder: folder }).then(
        () => undefined,
        (error: unknown) => error,
      );

      expect(pgCode(failed)).toBe('22012');
      expect(await appliedRows(url)).toEqual([{ count: '0' }]);
      const left = await query<{ name: string }>(
        url,
        "SELECT tablename AS name FROM pg_tables WHERE schemaname IN ('public', 'pgboss') UNION ALL SELECT nspname FROM pg_namespace WHERE nspname = 'pgboss'",
      );
      expect(left).toEqual([]);
    } finally {
      await rm(folder, { recursive: true, force: true });
    }
  });

  it('applies nothing the second time', async () => {
    const url = await freshDatabase();
    await runMigrations(url);

    const result = await runMigrations(url);

    expect(result).toEqual({ applied: 0 });
    expect(await appliedRows(url)).toEqual([{ count: '8' }]);
  });

  it('serialises two runners started at the same time: one applies, the other finds nothing', async () => {
    const url = await freshDatabase();
    const order: string[] = [];
    let release = (): void => {};
    const firstIsWorking = new Promise<void>((resolve) => {
      release = resolve;
    });

    const first = runMigrations(url, {
      onLocked: async () => {
        order.push('first locked');
        release();
        // Hold the lock longer than the second runner's lock timeout: that timeout applies to
        // the tables a migration touches, never to the wait for this lock.
        await sleep(400);
      },
    });
    await firstIsWorking;
    const second = runMigrations(url, {
      lockTimeout: '100ms',
      onLocked: () => {
        order.push('second locked');
      },
    });

    const results = await Promise.all([first, second]);

    expect(order).toEqual(['first locked', 'second locked']);
    expect(results).toEqual([{ applied: 8 }, { applied: 0 }]);
    expect(await appliedRows(url)).toEqual([{ count: '8' }]);
  });
});
```

Замените содержимое `apps/api/test/schema.int-spec.ts` целиком на:

```ts
import { eq, sql } from 'drizzle-orm';
import type pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it } from 'vitest';
import { loadConfig } from '../src/config/config.js';
import { createDb, createPool, type Db, withTransaction } from '../src/db/client.js';
import { findPgError, isUniqueViolation, PgErrorCode } from '../src/db/errors.js';
import { managers, managerSessions } from '../src/db/schema.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** Rejections are the subject here: returns what an insert or update threw. */
async function rejection(work: Promise<unknown>): Promise<unknown> {
  try {
    await work;
  } catch (error) {
    return error;
  }
  throw new Error('the database accepted the statement');
}

describe('schema constraints', () => {
  let pool: pg.Pool;
  let db: Db;

  beforeAll(() => {
    const config = loadConfig({ DATABASE_URL: inject('databaseUrl') });
    pool = createPool(config, 'amin-test', () => undefined);
    db = createDb(pool);
  });

  beforeEach(async () => {
    await pool.query('TRUNCATE TABLE manager_sessions, managers');
  });

  afterAll(async () => {
    await pool.end();
  });

  const newManager = (email: string) => ({
    email,
    name: 'Aiperi',
    passwordHash: 'scrypt$placeholder',
    role: 'manager' as const,
  });

  it('fills in the id (time-ordered uuid v7), the flags and the timestamps', async () => {
    const [row] = await db.insert(managers).values(newManager('a@example.test')).returning();

    expect(row?.id).toMatch(UUID);
    expect(row).toMatchObject({ active: true, mustChangePassword: true });
    expect(row?.createdAt).toBeInstanceOf(Date);
    expect(row?.updatedAt).toEqual(row?.createdAt);
  });

  it('rejects a second manager whose email differs only in case', async () => {
    await db.insert(managers).values(newManager('Aiperi@example.test'));

    const error = await rejection(db.insert(managers).values(newManager('aiperi@EXAMPLE.test')));

    expect(isUniqueViolation(error, 'managers_email_lower_key')).toBe(true);
  });

  it('rejects a role outside the allowed list', async () => {
    const error = await rejection(
      db.insert(managers).values({ ...newManager('b@example.test'), role: 'owner' as 'admin' }),
    );

    expect(findPgError(error)).toMatchObject({
      code: PgErrorCode.checkViolation,
      constraint: 'managers_role_check',
    });
  });

  it('deletes the sessions of a manager together with the manager', async () => {
    const [manager] = await db.insert(managers).values(newManager('c@example.test')).returning();
    await db.insert(managerSessions).values({
      managerId: manager!.id,
      tokenHash: 'hash-1',
      expiresAt: new Date(Date.now() + 60_000),
    });

    await db.delete(managers).where(eq(managers.id, manager!.id));

    expect(await db.select().from(managerSessions)).toEqual([]);
  });

  it('rejects two sessions with the same token hash', async () => {
    const [manager] = await db.insert(managers).values(newManager('d@example.test')).returning();
    const session = {
      managerId: manager!.id,
      tokenHash: 'hash-2',
      expiresAt: new Date(Date.now() + 60_000),
    };
    await db.insert(managerSessions).values(session);

    const error = await rejection(db.insert(managerSessions).values(session));

    expect(isUniqueViolation(error, 'manager_sessions_token_hash_key')).toBe(true);
  });

  it('moves updated_at on a change and leaves it alone on a no-op update', async () => {
    // A minute in the past, so the comparison does not depend on the clock resolution.
    const earlier = new Date(Date.now() - 60_000);
    const [created] = await db
      .insert(managers)
      .values({ ...newManager('e@example.test'), createdAt: earlier, updatedAt: earlier })
      .returning();

    const [unchanged] = await db
      .update(managers)
      .set({ name: 'Aiperi' })
      .where(eq(managers.id, created!.id))
      .returning();
    const [changed] = await db
      .update(managers)
      .set({ name: 'Aiperi A.' })
      .where(eq(managers.id, created!.id))
      .returning();

    expect(unchanged?.updatedAt).toEqual(earlier);
    expect(changed!.updatedAt.getTime()).toBeGreaterThan(earlier.getTime() + 30_000);
  });

  it('has the indexes the lookups of later parts rely on', async () => {
    const indexes = await db.execute<{ indexname: string }>(
      sql`SELECT indexname FROM pg_indexes WHERE schemaname = 'public' ORDER BY indexname`,
    );

    expect(indexes.rows.map((row) => row.indexname)).toEqual([
      'login_attempts_email_created_at_idx',
      'login_attempts_ip_created_at_idx',
      'login_attempts_pkey',
      'manager_sessions_expires_at_idx',
      'manager_sessions_manager_id_idx',
      'manager_sessions_pkey',
      'manager_sessions_token_hash_key',
      'managers_email_lower_key',
      'managers_pkey',
      'supplier_countries_pkey',
      'supplier_countries_supplier_id_external_id_key',
      'supplier_departures_pkey',
      'supplier_departures_supplier_id_external_id_key',
      'supplier_hotels_pkey',
      'supplier_hotels_supplier_id_country_idx',
      'supplier_hotels_supplier_id_external_id_key',
      'supplier_hotels_supplier_id_resort_idx',
      'supplier_meals_pkey',
      'supplier_meals_supplier_id_external_id_key',
      'supplier_resorts_pkey',
      'supplier_resorts_supplier_id_country_idx',
      'supplier_resorts_supplier_id_external_id_key',
      'supplier_routes_pkey',
      'supplier_routes_supplier_id_country_idx',
      'supplier_routes_supplier_id_departure_country_key',
      'suppliers_code_key',
      'suppliers_env_index_key',
      'suppliers_pkey',
    ]);
  });

  it('survives a connection lost in the middle of a transaction', async () => {
    const failed = await rejection(
      withTransaction(pool, async (tx) => {
        await tx.insert(managers).values(newManager('f@example.test'));
        // The server closes this very connection; the transaction cannot complete.
        await tx.execute(sql`SELECT pg_terminate_backend(pg_backend_pid())`);
      }),
    );

    // Drizzle reports the rollback it could not send; the driver's message is underneath.
    expect(failed).toBeInstanceOf(Error);
    expect((failed as Error).cause).toMatchObject({
      message: 'Connection terminated unexpectedly',
    });
    // The process is still here, the pool hands out a working connection, nothing was committed.
    expect(await db.select().from(managers)).toEqual([]);
  });

  it('keeps the connection after an error thrown by the work itself', async () => {
    const removed: unknown[] = [];
    pool.on('remove', (client) => removed.push(client));

    await rejection(
      withTransaction(pool, async (tx) => {
        await tx.insert(managers).values(newManager('g@example.test'));
        throw new Error('business rule failed');
      }),
    );

    expect(await db.select().from(managers)).toEqual([]); // rolled back
    expect(removed).toEqual([]); // the connection went back to the pool as usable
  });

  it('returns the connection to the pool even when the transaction cannot begin', async () => {
    // A pool of one: a leaked connection would make every later query wait forever.
    const config = loadConfig({ DATABASE_URL: inject('databaseUrl'), DATABASE_POOL_MAX: '1' });
    const single = createPool(config, 'amin-test-single', () => undefined);
    try {
      for (let round = 0; round < 3; round += 1) {
        // Open the pool's one connection, then have the server close it while it sits idle;
        // the very next transaction is handed that dead connection and fails at BEGIN.
        await single.query('SELECT 1');
        await pool.query(
          "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE application_name = 'amin-test-single' AND datname = current_database()",
        );
        await withTransaction(single, async (tx) => {
          await tx.execute(sql`SELECT 1`);
        }).catch(() => undefined);
      }

      expect((await single.query<{ one: number }>('SELECT 1 AS one')).rows).toEqual([{ one: 1 }]);
    } finally {
      await single.end();
    }
  });
});
```

Замените содержимое `apps/api/test/database.int-spec.ts` целиком на:

```ts
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { sql } from 'drizzle-orm';
import { randomBytes } from 'node:crypto';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it, vi } from 'vitest';
import type { Db } from '../src/db/client.js';
import { DATABASE, DATABASE_POOL } from '../src/db/database.module.js';
import { createTestApp } from './support/create-test-app.js';
import { createDatabase, dropDatabase, dropStaleDatabases } from './support/db-admin.js';
import { createLogCapture } from './support/log-capture.js';

describe('database module', () => {
  const capture = createLogCapture();
  let app: NestFastifyApplication;

  beforeAll(async () => {
    app = await createTestApp({ logLevel: 'info', logDestination: capture.destination });
  });

  afterAll(async () => {
    await app.close();
  });

  it('connects to the database of this run, with the schema migrated', async () => {
    const db = app.get<Db>(DATABASE);

    const current = await db.execute<{ name: string }>(sql`SELECT current_database() AS name`);
    expect(current.rows[0]?.name).toBe(new URL(inject('databaseUrl')).pathname.slice(1));
    expect(current.rows[0]?.name).toMatch(/^amin_test_\d+_[0-9a-f]{6}$/);

    const tables = await db.execute<{ tablename: string }>(
      sql`SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename`,
    );
    expect(tables.rows.map((row) => row.tablename)).toEqual([
      'login_attempts',
      'manager_sessions',
      'managers',
      'supplier_countries',
      'supplier_departures',
      'supplier_hotels',
      'supplier_meals',
      'supplier_resorts',
      'supplier_routes',
      'suppliers',
    ]);
  });

  it('names the process on its connections and applies the statement timeout', async () => {
    const db = app.get<Db>(DATABASE);

    const settings = await db.execute<{ name: string; timeout: string }>(
      sql`SELECT current_setting('application_name') AS name, current_setting('statement_timeout') AS timeout`,
    );
    expect(settings.rows[0]).toEqual({ name: 'amin-web', timeout: '15s' });
  });

  it('logs a lost idle connection once, at warn level, without a request, and carries on', async () => {
    const db = app.get<Db>(DATABASE);
    await db.execute(sql`SELECT 1`); // leaves one idle connection in the pool
    const admin = new pg.Client({ connectionString: inject('databaseUrl') });
    await admin.connect();
    try {
      await admin.query(
        "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE application_name = 'amin-web' AND datname = current_database()",
      );
    } finally {
      await admin.end();
    }

    const line = await vi.waitFor(() => {
      const found = capture
        .entries()
        .find((entry) => entry.msg === 'idle database connection failed');
      if (!found) throw new Error('no log line yet');
      return found;
    });
    expect(line).toMatchObject({ level: 40, context: 'DatabaseModule', err: { code: '57P01' } });
    expect(line).not.toHaveProperty('req');
    expect(capture.entries().filter((entry) => entry.level === 50)).toEqual([]);
    expect((await db.execute<{ one: number }>(sql`SELECT 1 AS one`)).rows).toEqual([{ one: 1 }]);
  });

  it('closes the pool when the application closes', async () => {
    const pool = app.get<pg.Pool>(DATABASE_POOL);
    expect(pool.ended).toBe(false);

    await app.close();

    expect(pool.ended).toBe(true);
  });

  it('survives a second close: the pool is ended once and nothing is logged as an error', async () => {
    await expect(app.close()).resolves.toBeUndefined();

    const entries = capture.entries();
    expect(entries.filter((entry) => entry.msg === 'database pool closed')).toHaveLength(1);
    expect(entries.filter((entry) => typeof entry.level === 'number' && entry.level >= 50)).toEqual(
      [],
    );
  });
});

describe('dropStaleDatabases', () => {
  it('drops only the databases of the given prefix whose timestamp is old enough', async () => {
    const adminUrl = inject('adminUrl');
    const admin = new pg.Client({ connectionString: adminUrl });
    await admin.connect();
    // A prefix of this run's own: other runs on the same server must not see these names.
    const prefix = `amin_st${randomBytes(3).toString('hex')}`;
    const twoHoursAgo = Date.now() - 2 * 60 * 60 * 1000;
    const stale = `${prefix}_${twoHoursAgo}_abc123`;
    const recent = await createDatabase(adminUrl, prefix);
    // Names that look similar but were not made by createDatabase: never dropped.
    const lookalikes = [
      `${prefix}x_${twoHoursAgo}_abc123`,
      `${prefix}_1`,
      `${prefix}_99_abc123`,
      `${prefix}_${twoHoursAgo}_backup`,
      `${prefix}_${twoHoursAgo}_abc123_copy`,
    ];
    try {
      for (const name of [stale, ...lookalikes]) {
        await admin.query(`CREATE DATABASE ${pg.escapeIdentifier(name)}`);
      }

      const dropped = await dropStaleDatabases(adminUrl, prefix, 60 * 60 * 1000);

      expect(dropped).toEqual([stale]);
      const left = await admin.query<{ datname: string }>(
        'SELECT datname FROM pg_database WHERE datname LIKE $1 ORDER BY datname',
        [`${prefix}%`],
      );
      expect(left.rows.map((row) => row.datname)).toEqual([...lookalikes, recent.name].sort());
    } finally {
      await admin.end();
      for (const name of [recent.name, stale, ...lookalikes]) await dropDatabase(adminUrl, name);
    }
  });
});
```

Замените содержимое `apps/api/test/suppliers-table.int-spec.ts` целиком на:

```ts
import { asc, eq, inArray } from 'drizzle-orm';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, inject, it } from 'vitest';
import { loadConfig } from '../src/config/config.js';
import { createDb, createPool, type Db } from '../src/db/client.js';
import { findPgError, isUniqueViolation, PgErrorCode } from '../src/db/errors.js';
import { suppliers } from '../src/db/schema.js';

/** Codes of the rows this file adds; the seeded rows are never changed here. */
const TEST_CODES = ['test-one', 'test-two'];

/** Rejections are the subject here: returns what an insert threw. */
async function rejection(work: Promise<unknown>): Promise<unknown> {
  try {
    await work;
  } catch (error) {
    return error;
  }
  throw new Error('the database accepted the statement');
}

describe('suppliers table', () => {
  let pool: pg.Pool;
  let db: Db;

  beforeAll(() => {
    const config = loadConfig({ DATABASE_URL: inject('databaseUrl') });
    pool = createPool(config, 'amin-test', () => undefined);
    db = createDb(pool);
  });

  afterEach(async () => {
    await db.delete(suppliers).where(inArray(suppliers.code, TEST_CODES));
  });

  afterAll(async () => {
    await pool.end();
  });

  const newSupplier = (overrides: Partial<typeof suppliers.$inferInsert> = {}) => ({
    code: 'test-one',
    name: 'Test One',
    adapter: 'samo' as const,
    envIndex: 9,
    ...overrides,
  });

  it('holds the two suppliers of v1, both on the SAMO adapter and enabled', async () => {
    const rows = await db
      .select({
        code: suppliers.code,
        name: suppliers.name,
        adapter: suppliers.adapter,
        envIndex: suppliers.envIndex,
        enabled: suppliers.enabled,
        commissionPercent: suppliers.commissionPercent,
      })
      .from(suppliers)
      .where(inArray(suppliers.code, ['kompas', 'crystalbay']))
      .orderBy(asc(suppliers.envIndex));

    expect(rows).toEqual([
      {
        code: 'kompas',
        name: 'Kompas',
        adapter: 'samo',
        envIndex: 1,
        enabled: true,
        commissionPercent: null,
      },
      {
        code: 'crystalbay',
        name: 'Crystal Bay',
        adapter: 'samo',
        envIndex: 2,
        enabled: true,
        commissionPercent: null,
      },
    ]);
  });

  it('has no column for an address, a token or capabilities; only the sync state besides', async () => {
    const columns = await pool.query<{ column_name: string }>(
      "SELECT column_name FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'suppliers' ORDER BY ordinal_position",
    );

    expect(columns.rows.map((row) => row.column_name)).toEqual([
      'id',
      'code',
      'name',
      'adapter',
      'env_index',
      'enabled',
      'commission_percent',
      'created_at',
      'updated_at',
      'last_sync_at',
      'last_sync_attempt_at',
      'last_sync_outcome',
      'last_sync_error',
      'last_sync_counts',
    ]);
  });

  it('keeps the commission as an exact decimal with two places', async () => {
    const [row] = await db
      .insert(suppliers)
      .values(newSupplier({ commissionPercent: '12.5' }))
      .returning();

    expect(row?.commissionPercent).toBe('12.50');
  });

  it('rejects a second supplier with the same code or the same environment number', async () => {
    await db.insert(suppliers).values(newSupplier());

    const sameCode = await rejection(
      db.insert(suppliers).values(newSupplier({ code: 'test-one', envIndex: 8 })),
    );
    const sameIndex = await rejection(
      db.insert(suppliers).values(newSupplier({ code: 'test-two', envIndex: 9 })),
    );

    expect(isUniqueViolation(sameCode, 'suppliers_code_key')).toBe(true);
    expect(isUniqueViolation(sameIndex, 'suppliers_env_index_key')).toBe(true);
  });

  it('rejects an adapter the code does not have', async () => {
    const error = await rejection(
      db.insert(suppliers).values(newSupplier({ adapter: 'xmlgate' as 'samo' })),
    );

    expect(findPgError(error)).toMatchObject({
      code: PgErrorCode.checkViolation,
      constraint: 'suppliers_adapter_check',
    });
  });

  it.each([0, 10, -1])('rejects the environment number %d', async (envIndex) => {
    const error = await rejection(db.insert(suppliers).values(newSupplier({ envIndex })));

    expect(findPgError(error)).toMatchObject({
      code: PgErrorCode.checkViolation,
      constraint: 'suppliers_env_index_check',
    });
  });

  it.each(['-0.01', '100.01'])('rejects the commission %s percent', async (commissionPercent) => {
    const error = await rejection(db.insert(suppliers).values(newSupplier({ commissionPercent })));

    expect(findPgError(error)).toMatchObject({
      code: PgErrorCode.checkViolation,
      constraint: 'suppliers_commission_percent_check',
    });
  });

  it.each(['0', '100'])(
    'accepts the commission %s percent, the edge of the range',
    async (value) => {
      const [row] = await db
        .insert(suppliers)
        .values(newSupplier({ commissionPercent: value }))
        .returning();

      expect(Number(row?.commissionPercent)).toBe(Number(value));
    },
  );

  it('moves updated_at on a change and leaves it alone on a no-op update', async () => {
    // A minute in the past, so the comparison does not depend on the clock resolution.
    const earlier = new Date(Date.now() - 60_000);
    const [created] = await db
      .insert(suppliers)
      .values(newSupplier({ createdAt: earlier, updatedAt: earlier }))
      .returning();

    const [unchanged] = await db
      .update(suppliers)
      .set({ enabled: true })
      .where(eq(suppliers.id, created!.id))
      .returning();
    const [changed] = await db
      .update(suppliers)
      .set({ enabled: false })
      .where(eq(suppliers.id, created!.id))
      .returning();

    expect(unchanged?.updatedAt).toEqual(earlier);
    expect(changed!.updatedAt.getTime()).toBeGreaterThan(earlier.getTime() + 30_000);
  });
});
```

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `pnpm test`

Expected: FAIL. Все 13 тестов `catalog-tables.int-spec.ts` падают: в схеме ещё нет таблиц каталога и `CATALOG_SYNC_OUTCOMES` (`TypeError: Cannot read properties of undefined (reading 'Symbol(drizzle:Columns)')` — шесть раз, `AssertionError: expected undefined to deeply equal [ 'ok', 'auth', 'timeout', …(7) ]`), у `suppliers` нет колонок состояния (`expected { …(9) } to match object { lastSyncAt: null, …(4) }`), триггер `suppliers` двигает `updated_at` при любой записи (`expected <время> to deeply equal <время минутой раньше>`), нет триггеров и индексов (`expected [] to deeply equal [ …(6) ]`, `expected [] to deeply equal [ …(4) ]`); в `migrate.int-spec.ts` — четыре теста (`expected { applied: 6 } to deeply equal { applied: 8 }`, `expected [ { count: '6' } ] to deeply equal [ { count: '8' } ]`, `expected [ { applied: 6 }, { applied: +0 } ] to deeply equal [ { applied: 8 }, { applied: +0 } ]`, а тест таймаута блокировки — `error: table "supplier_departures" does not exist`); в `schema.int-spec.ts` — `has the indexes the lookups of later parts rely on` (`expected [ …(12) ] to deeply equal [ …(28) ]`); в `database.int-spec.ts` — `connects to the database of this run, with the schema migrated` (`expected [ 'login_attempts', …(3) ] to deeply equal [ 'login_attempts', …(9) ]`); в `suppliers-table.int-spec.ts` — проверка колонок (`expected [ 'id', 'code', 'name', …(6) ] to deeply equal [ 'id', 'code', 'name', …(11) ]`). Строки `Test Files  5 failed | 48 passed (53)` и `Tests  20 failed | 727 passed (747)`.

- [ ] **Step 3: Схема и генерация миграций**

Замените содержимое `apps/api/src/db/schema.ts` целиком на:

```ts
import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  doublePrecision,
  index,
  jsonb,
  numeric,
  pgTable,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

/**
 * Roles are stored as text with a named CHECK constraint, not as a pgEnum: changing the allowed
 * set is then a plain DROP/ADD CONSTRAINT that drizzle-kit generates and that runs inside the
 * usual migration transaction (a pgEnum ADD VALUE cannot be used in the same transaction).
 */
export const MANAGER_ROLES = ['manager', 'admin'] as const;
export type ManagerRole = (typeof MANAGER_ROLES)[number];

const createdAt = () => timestamp('created_at', { withTimezone: true }).notNull().defaultNow();
/**
 * Kept up to date by the BEFORE UPDATE trigger of migration 0001, so every write path (Drizzle,
 * raw SQL, psql) maintains it. Drizzle's `$onUpdate` would cover only Drizzle's own update().
 */
const updatedAt = () => timestamp('updated_at', { withTimezone: true }).notNull().defaultNow();

export const managers = pgTable(
  'managers',
  {
    // PostgreSQL 18 generates time-ordered ids natively; Drizzle has no helper for uuidv7().
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    email: text('email').notNull(),
    name: text('name').notNull(),
    passwordHash: text('password_hash').notNull(),
    // `enum` narrows the TypeScript type only; the CHECK below is what the database enforces.
    role: text('role', { enum: MANAGER_ROLES }).notNull(),
    active: boolean('active').notNull().default(true),
    mustChangePassword: boolean('must_change_password').notNull().default(true),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    // Case-insensitive uniqueness. A lookup must use lower(email) = lower($1) to hit this index.
    uniqueIndex('managers_email_lower_key').on(sql`lower(${t.email})`),
    check('managers_role_check', sql`${t.role} in ('manager', 'admin')`),
  ],
);

/**
 * No `updated_at` here on purpose: the only columns that change are `last_seen_at` and
 * `expires_at`, and `last_seen_at` already says when the row was last written.
 */
export const managerSessions = pgTable(
  'manager_sessions',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    managerId: uuid('manager_id')
      .notNull()
      .references(() => managers.id, { onDelete: 'cascade' }),
    // SHA-256 of the session token, hex. The token itself is never stored.
    tokenHash: text('token_hash').notNull().unique('manager_sessions_token_hash_key'),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    createdAt: createdAt(),
    lastSeenAt: timestamp('last_seen_at', { withTimezone: true }).notNull().defaultNow(),
    ip: text('ip'),
    userAgent: text('user_agent'),
  },
  (t) => [
    index('manager_sessions_manager_id_idx').on(t.managerId),
    index('manager_sessions_expires_at_idx').on(t.expiresAt),
  ],
);

/**
 * Every login attempt, so that the limits (per email, per address, within a window) hold across
 * web processes and restarts. Rows older than the window are useless; a cleanup job (part 4)
 * removes them.
 */
export const loginAttempts = pgTable(
  'login_attempts',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    /** Lower-cased before insert, so the count per address ignores case like the managers index. */
    email: text('email').notNull(),
    ip: text('ip').notNull(),
    succeeded: boolean('succeeded').notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    index('login_attempts_email_created_at_idx').on(t.email, t.createdAt),
    index('login_attempts_ip_created_at_idx').on(t.ip, t.createdAt),
  ],
);

/**
 * How the last catalog sync of a supplier ended (`suppliers.last_sync_outcome`): `ok`, a supplier
 * error code (`SUPPLIER_ERROR_CODES`, suppliers/supplier-error.ts), `internal` (a failure on our
 * side: the database, a bug) or `interrupted` (the job was stopped: worker shutdown, expiry). Kept
 * here as plain strings, so the schema does not depend on the supplier code; a test checks that the
 * two lists agree.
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

/** Rows of each kind of a supplier's catalog. */
export interface CatalogCounts {
  departures: number;
  countries: number;
  routes: number;
  resorts: number;
  meals: number;
  hotels: number;
}

/** What the last successful sync saw (`suppliers.last_sync_counts`). */
export interface CatalogSyncSummary extends CatalogCounts {
  /** Rows of the supplier's answers that could not be read and were left out. */
  skipped: { resorts: number; meals: number; hotels: number };
  /**
   * Rows the supplier no longer listed but that stayed active: a shrink too sharp to trust at
   * once. `all` — the whole catalog (departure cities or countries fell by more than half);
   * `countries` — the countries whose resorts or hotels were kept; `departures` — the departure
   * cities whose routes were kept. The next sync that sees the same takes it as real.
   */
  held: {
    all: boolean;
    countries: string[];
    departures: string[];
    routes: number;
    resorts: number;
    hotels: number;
  };
}

/** Adapters the code has. A new one is new code plus a migration that widens the CHECK below. */
export const SUPPLIER_ADAPTERS = ['samo'] as const;
export type SupplierAdapter = (typeof SUPPLIER_ADAPTERS)[number];

/**
 * The suppliers we sell from. Rows come from migrations, not from the admin panel: a supplier is
 * adapter code plus a row. Neither its address nor its token is stored here: both live in the
 * environment under `SUPPLIER_<env_index>_*`, so a write to this table can never send the token
 * to another server. What an adapter can do is declared by its code, not stored either.
 */
export const suppliers = pgTable(
  'suppliers',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    /** Stable machine name (`kompas`): log lines and settings refer to the supplier by it. */
    code: text('code').notNull().unique('suppliers_code_key'),
    name: text('name').notNull(),
    adapter: text('adapter', { enum: SUPPLIER_ADAPTERS }).notNull(),
    /** `N` of `SUPPLIER_<N>_BASE_URL` and `SUPPLIER_<N>_API_TOKEN`, 1 to 9 (config.ts). */
    envIndex: smallint('env_index').notNull().unique('suppliers_env_index_key'),
    /** Switched off by an administrator: kept in the catalog, left out of searches. */
    enabled: boolean('enabled').notNull().default(true),
    /** Our commission on this supplier's prices, percent; unset until an administrator sets it. */
    commissionPercent: numeric('commission_percent', { precision: 5, scale: 2 }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    // The state of the catalog sync, for the «Поставщики» section (part 5). All empty until the
    // first sync.
    /** When the last successful sync finished: the catalog is as of this moment. */
    lastSyncAt: timestamp('last_sync_at', { withTimezone: true }),
    /** When the last sync, successful or not, started. */
    lastSyncAttemptAt: timestamp('last_sync_attempt_at', { withTimezone: true }),
    lastSyncOutcome: text('last_sync_outcome', { enum: CATALOG_SYNC_OUTCOMES }),
    /**
     * The failure of the last sync in a sentence, without the token or the request; on `ok`, what
     * it held back (see `CatalogSyncSummary.held`), or empty.
     */
    lastSyncError: text('last_sync_error'),
    /** What the last successful sync saw; a failed sync leaves it as it was. */
    lastSyncCounts: jsonb('last_sync_counts').$type<CatalogSyncSummary>(),
  },
  (t) => [
    check('suppliers_adapter_check', sql`${t.adapter} in ('samo')`),
    check('suppliers_env_index_check', sql`${t.envIndex} between 1 and 9`),
    check('suppliers_commission_percent_check', sql`${t.commissionPercent} between 0 and 100`),
    check(
      'suppliers_last_sync_outcome_check',
      sql`${t.lastSyncOutcome} in ('ok', 'auth', 'timeout', 'bad_request', 'narrow_range', 'no_results', 'unavailable', 'unknown', 'internal', 'interrupted')`,
    ),
  ],
);

/*
 * The catalog: each supplier's own departure cities, countries, routes, resorts, meal groups and
 * hotels, as its API numbers them (spec, section 4). A row is keyed by the supplier and the
 * supplier's id (`external_id`, text: SAMO's ids are numbers, another API's need not be). The
 * catalog sync (worker, `catalog.sync`) writes it; search and the admin panel read it.
 *
 * Rows are never deleted: a later offer or lead may refer to one. A row the supplier no longer
 * sends is switched off (`active = false`) by the first complete sync that does not see it, and
 * switched back on if it comes back. Which rows a sync saw is kept in the sync's memory (ids only),
 * not in a column: a "seen in sync N" column would rewrite every row on every sync, and an
 * unchanged catalog is meant to cost no writes at all.
 *
 * `name` is what we show (Russian where the supplier has it), `latin_name` the Latin spelling when
 * the supplier sends one besides (SAMO `name` next to `nameAlt`; reference, question 18).
 */
const catalogSupplierId = () =>
  uuid('supplier_id')
    .notNull()
    .references(() => suppliers.id, { onDelete: 'cascade' });
const catalogActive = () => boolean('active').notNull().default(true);

export const supplierDepartures = pgTable(
  'supplier_departures',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    supplierId: catalogSupplierId(),
    /** SAMO `TOWNFROMINC`. */
    externalId: text('external_id').notNull(),
    name: text('name').notNull(),
    latinName: text('latin_name'),
    active: catalogActive(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  // Also the index of "the departures of a supplier": its leading column is supplier_id.
  (t) => [
    uniqueIndex('supplier_departures_supplier_id_external_id_key').on(t.supplierId, t.externalId),
  ],
);

export const supplierCountries = pgTable(
  'supplier_countries',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    supplierId: catalogSupplierId(),
    /** SAMO `STATEINC`. */
    externalId: text('external_id').notNull(),
    name: text('name').notNull(),
    latinName: text('latin_name'),
    active: catalogActive(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex('supplier_countries_supplier_id_external_id_key').on(t.supplierId, t.externalId),
  ],
);

/** Which countries a supplier sells from which departure city (SAMO: STATES of a TOWNFROMINC). */
export const supplierRoutes = pgTable(
  'supplier_routes',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    supplierId: catalogSupplierId(),
    departureExternalId: text('departure_external_id').notNull(),
    countryExternalId: text('country_external_id').notNull(),
    active: catalogActive(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    // Also the index of "the countries from a departure city".
    uniqueIndex('supplier_routes_supplier_id_departure_country_key').on(
      t.supplierId,
      t.departureExternalId,
      t.countryExternalId,
    ),
    // "Which departure cities sell this country": search picks suppliers by it (part 4).
    index('supplier_routes_supplier_id_country_idx')
      .on(t.supplierId, t.countryExternalId)
      .where(sql`${t.active}`),
  ],
);

export const supplierResorts = pgTable(
  'supplier_resorts',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    supplierId: catalogSupplierId(),
    /** SAMO town id, the search filter `TOWNS`. */
    externalId: text('external_id').notNull(),
    countryExternalId: text('country_external_id').notNull(),
    name: text('name').notNull(),
    latinName: text('latin_name'),
    active: catalogActive(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex('supplier_resorts_supplier_id_external_id_key').on(t.supplierId, t.externalId),
    // The resorts of a country, for the search form and the AI (parts 4 and 5).
    index('supplier_resorts_supplier_id_country_idx')
      .on(t.supplierId, t.countryExternalId)
      .where(sql`${t.active}`),
  ],
);

/**
 * Meal groups (`AI`, `BB`, …): SAMO `SearchTour_MEALS` gives the groups, whose ids are what the
 * search filter `MEALS` takes; a price names its meal by another id (`mealKey`).
 */
export const supplierMeals = pgTable(
  'supplier_meals',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    supplierId: catalogSupplierId(),
    externalId: text('external_id').notNull(),
    name: text('name').notNull(),
    latinName: text('latin_name'),
    active: catalogActive(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex('supplier_meals_supplier_id_external_id_key').on(t.supplierId, t.externalId)],
);

/**
 * Hotels, from SAMO `SearchTour_HOTELS`: what search and the AI need to name, place and filter a
 * hotel. Its description, photos and attributes come later, with hotel details.
 */
export const supplierHotels = pgTable(
  'supplier_hotels',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    supplierId: catalogSupplierId(),
    /** SAMO hotel id: the search filter `HOTELS` and `hotelKey` of a price. */
    externalId: text('external_id').notNull(),
    /** The country it was listed under: "the hotels of a country" without a join over resorts. */
    countryExternalId: text('country_external_id').notNull(),
    /** SAMO `townKey`. */
    resortExternalId: text('resort_external_id').notNull(),
    name: text('name').notNull(),
    latinName: text('latin_name'),
    /** The category as the supplier writes it (`*****`, `HV-1`, `3+`); empty when it has none. */
    stars: text('stars'),
    /** SAMO `starKey`: the id of that category. */
    starKey: text('star_key'),
    /**
     * SAMO `starGroupList`: the category groups the hotel belongs to, whose ids are what the
     * search filter `STARS` takes (part 4 filters by stars with them).
     */
    starGroupKeys: text('star_group_keys')
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    /** Both or neither: a hotel on the map (the AI's "near the sea", part 4). */
    latitude: doublePrecision('latitude'),
    longitude: doublePrecision('longitude'),
    active: catalogActive(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex('supplier_hotels_supplier_id_external_id_key').on(t.supplierId, t.externalId),
    index('supplier_hotels_supplier_id_country_idx')
      .on(t.supplierId, t.countryExternalId)
      .where(sql`${t.active}`),
    index('supplier_hotels_supplier_id_resort_idx')
      .on(t.supplierId, t.resortExternalId)
      .where(sql`${t.active}`),
    check('supplier_hotels_latitude_check', sql`${t.latitude} between -90 and 90`),
    check('supplier_hotels_longitude_check', sql`${t.longitude} between -180 and 180`),
    check(
      'supplier_hotels_coordinates_check',
      sql`(${t.latitude} is null) = (${t.longitude} is null)`,
    ),
  ],
);

export type Manager = typeof managers.$inferSelect;
export type NewManager = typeof managers.$inferInsert;
export type ManagerSession = typeof managerSessions.$inferSelect;
export type NewManagerSession = typeof managerSessions.$inferInsert;
export type LoginAttempt = typeof loginAttempts.$inferSelect;
export type Supplier = typeof suppliers.$inferSelect;
export type SupplierDepartureRow = typeof supplierDepartures.$inferSelect;
export type SupplierCountryRow = typeof supplierCountries.$inferSelect;
export type SupplierRouteRow = typeof supplierRoutes.$inferSelect;
export type SupplierResortRow = typeof supplierResorts.$inferSelect;
export type SupplierMealRow = typeof supplierMeals.$inferSelect;
export type SupplierHotelRow = typeof supplierHotels.$inferSelect;
```

Run: `pnpm --filter @amin/api db:generate --name catalog`

Expected: код выхода 0; в выводе `10 tables`, строки `supplier_countries 8 columns 1 indexes 1 fks`, `supplier_departures 8 columns 1 indexes 1 fks`, `supplier_hotels 15 columns 3 indexes 1 fks`, `supplier_meals 8 columns 1 indexes 1 fks`, `supplier_resorts 9 columns 2 indexes 1 fks`, `supplier_routes 7 columns 2 indexes 1 fks`, `suppliers 14 columns 0 indexes 0 fks` и `[✓] Your SQL migration file ➜ drizzle/0006_catalog.sql 🚀`. Появились `apps/api/drizzle/0006_catalog.sql` и `apps/api/drizzle/meta/0006_snapshot.json`, в `_journal.json` — запись `0006_catalog`.

Сравните `apps/api/drizzle/0006_catalog.sql` с проверенным текстом ниже — он должен совпасть до символа, кроме перевода строки в конце: drizzle-kit пишет файл без него (сравнивайте, например, `diff <(cat apps/api/drizzle/0006_catalog.sql; echo) файл-с-текстом-ниже`). Отличие в тексте означает расхождение схемы: остановитесь и сообщите.

```sql
CREATE TABLE "supplier_countries" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"supplier_id" uuid NOT NULL,
	"external_id" text NOT NULL,
	"name" text NOT NULL,
	"latin_name" text,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "supplier_departures" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"supplier_id" uuid NOT NULL,
	"external_id" text NOT NULL,
	"name" text NOT NULL,
	"latin_name" text,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "supplier_hotels" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"supplier_id" uuid NOT NULL,
	"external_id" text NOT NULL,
	"country_external_id" text NOT NULL,
	"resort_external_id" text NOT NULL,
	"name" text NOT NULL,
	"latin_name" text,
	"stars" text,
	"star_key" text,
	"star_group_keys" text[] DEFAULT '{}'::text[] NOT NULL,
	"latitude" double precision,
	"longitude" double precision,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "supplier_hotels_latitude_check" CHECK ("supplier_hotels"."latitude" between -90 and 90),
	CONSTRAINT "supplier_hotels_longitude_check" CHECK ("supplier_hotels"."longitude" between -180 and 180),
	CONSTRAINT "supplier_hotels_coordinates_check" CHECK (("supplier_hotels"."latitude" is null) = ("supplier_hotels"."longitude" is null))
);
--> statement-breakpoint
CREATE TABLE "supplier_meals" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"supplier_id" uuid NOT NULL,
	"external_id" text NOT NULL,
	"name" text NOT NULL,
	"latin_name" text,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "supplier_resorts" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"supplier_id" uuid NOT NULL,
	"external_id" text NOT NULL,
	"country_external_id" text NOT NULL,
	"name" text NOT NULL,
	"latin_name" text,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "supplier_routes" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"supplier_id" uuid NOT NULL,
	"departure_external_id" text NOT NULL,
	"country_external_id" text NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "suppliers" ADD COLUMN "last_sync_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "suppliers" ADD COLUMN "last_sync_attempt_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "suppliers" ADD COLUMN "last_sync_outcome" text;--> statement-breakpoint
ALTER TABLE "suppliers" ADD COLUMN "last_sync_error" text;--> statement-breakpoint
ALTER TABLE "suppliers" ADD COLUMN "last_sync_counts" jsonb;--> statement-breakpoint
ALTER TABLE "supplier_countries" ADD CONSTRAINT "supplier_countries_supplier_id_suppliers_id_fk" FOREIGN KEY ("supplier_id") REFERENCES "public"."suppliers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supplier_departures" ADD CONSTRAINT "supplier_departures_supplier_id_suppliers_id_fk" FOREIGN KEY ("supplier_id") REFERENCES "public"."suppliers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supplier_hotels" ADD CONSTRAINT "supplier_hotels_supplier_id_suppliers_id_fk" FOREIGN KEY ("supplier_id") REFERENCES "public"."suppliers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supplier_meals" ADD CONSTRAINT "supplier_meals_supplier_id_suppliers_id_fk" FOREIGN KEY ("supplier_id") REFERENCES "public"."suppliers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supplier_resorts" ADD CONSTRAINT "supplier_resorts_supplier_id_suppliers_id_fk" FOREIGN KEY ("supplier_id") REFERENCES "public"."suppliers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supplier_routes" ADD CONSTRAINT "supplier_routes_supplier_id_suppliers_id_fk" FOREIGN KEY ("supplier_id") REFERENCES "public"."suppliers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "supplier_countries_supplier_id_external_id_key" ON "supplier_countries" USING btree ("supplier_id","external_id");--> statement-breakpoint
CREATE UNIQUE INDEX "supplier_departures_supplier_id_external_id_key" ON "supplier_departures" USING btree ("supplier_id","external_id");--> statement-breakpoint
CREATE UNIQUE INDEX "supplier_hotels_supplier_id_external_id_key" ON "supplier_hotels" USING btree ("supplier_id","external_id");--> statement-breakpoint
CREATE INDEX "supplier_hotels_supplier_id_country_idx" ON "supplier_hotels" USING btree ("supplier_id","country_external_id") WHERE "supplier_hotels"."active";--> statement-breakpoint
CREATE INDEX "supplier_hotels_supplier_id_resort_idx" ON "supplier_hotels" USING btree ("supplier_id","resort_external_id") WHERE "supplier_hotels"."active";--> statement-breakpoint
CREATE UNIQUE INDEX "supplier_meals_supplier_id_external_id_key" ON "supplier_meals" USING btree ("supplier_id","external_id");--> statement-breakpoint
CREATE UNIQUE INDEX "supplier_resorts_supplier_id_external_id_key" ON "supplier_resorts" USING btree ("supplier_id","external_id");--> statement-breakpoint
CREATE INDEX "supplier_resorts_supplier_id_country_idx" ON "supplier_resorts" USING btree ("supplier_id","country_external_id") WHERE "supplier_resorts"."active";--> statement-breakpoint
CREATE UNIQUE INDEX "supplier_routes_supplier_id_departure_country_key" ON "supplier_routes" USING btree ("supplier_id","departure_external_id","country_external_id");--> statement-breakpoint
CREATE INDEX "supplier_routes_supplier_id_country_idx" ON "supplier_routes" USING btree ("supplier_id","country_external_id") WHERE "supplier_routes"."active";--> statement-breakpoint
ALTER TABLE "suppliers" ADD CONSTRAINT "suppliers_last_sync_outcome_check" CHECK ("suppliers"."last_sync_outcome" in ('ok', 'auth', 'timeout', 'bad_request', 'narrow_range', 'no_results', 'unavailable', 'unknown', 'internal', 'interrupted'));
```

Run: `pnpm --filter @amin/api db:generate --custom --name catalog_triggers`

Expected: код выхода 0; `Prepared empty file for your custom SQL migration!` и `[✓] Your SQL migration file ➜ drizzle/0007_catalog_triggers.sql 🚀`. Появились `apps/api/drizzle/0007_catalog_triggers.sql` (заглушка) и `apps/api/drizzle/meta/0007_snapshot.json`, в `_journal.json` — запись `0007_catalog_triggers`.

- [ ] **Step 4: Триггеры `updated_at`**

Замените содержимое `apps/api/drizzle/0007_catalog_triggers.sql` целиком на:

```sql
-- Custom migration (`drizzle-kit generate --custom`), written by hand: drizzle-kit does not model
-- triggers. The catalog tables keep their updated_at with the function of migration 0001. The
-- trigger fires only when a row really changes, and the catalog sync updates only rows whose data
-- changed, so updated_at says when the supplier last changed the row.
-- The suppliers table now carries the state of its catalog sync, written on every attempt; its
-- updated_at keeps meaning "changed by a migration or an administrator": the trigger of 0005 is
-- narrowed to the columns that are not sync state. A column added to suppliers later must be added
-- to this list unless it is sync state too.
CREATE TRIGGER supplier_departures_set_updated_at
BEFORE UPDATE ON supplier_departures
FOR EACH ROW
WHEN (OLD.* IS DISTINCT FROM NEW.*)
EXECUTE FUNCTION set_updated_at();
--> statement-breakpoint
CREATE TRIGGER supplier_countries_set_updated_at
BEFORE UPDATE ON supplier_countries
FOR EACH ROW
WHEN (OLD.* IS DISTINCT FROM NEW.*)
EXECUTE FUNCTION set_updated_at();
--> statement-breakpoint
CREATE TRIGGER supplier_routes_set_updated_at
BEFORE UPDATE ON supplier_routes
FOR EACH ROW
WHEN (OLD.* IS DISTINCT FROM NEW.*)
EXECUTE FUNCTION set_updated_at();
--> statement-breakpoint
CREATE TRIGGER supplier_resorts_set_updated_at
BEFORE UPDATE ON supplier_resorts
FOR EACH ROW
WHEN (OLD.* IS DISTINCT FROM NEW.*)
EXECUTE FUNCTION set_updated_at();
--> statement-breakpoint
CREATE TRIGGER supplier_meals_set_updated_at
BEFORE UPDATE ON supplier_meals
FOR EACH ROW
WHEN (OLD.* IS DISTINCT FROM NEW.*)
EXECUTE FUNCTION set_updated_at();
--> statement-breakpoint
CREATE TRIGGER supplier_hotels_set_updated_at
BEFORE UPDATE ON supplier_hotels
FOR EACH ROW
WHEN (OLD.* IS DISTINCT FROM NEW.*)
EXECUTE FUNCTION set_updated_at();
--> statement-breakpoint
CREATE OR REPLACE TRIGGER suppliers_set_updated_at
BEFORE UPDATE ON suppliers
FOR EACH ROW
WHEN (
  (OLD.code, OLD.name, OLD.adapter, OLD.env_index, OLD.enabled, OLD.commission_percent)
  IS DISTINCT FROM
  (NEW.code, NEW.name, NEW.adapter, NEW.env_index, NEW.enabled, NEW.commission_percent)
)
EXECUTE FUNCTION set_updated_at();
```

Снимки и журнал остаются такими, какими их создал drizzle-kit (в них случайные `id` и время создания).

Run: `pnpm --filter @amin/api db:check && pnpm --filter @amin/api db:generate`

Expected: код выхода 0; `Everything's fine 🐶🔥`, затем `No schema changes, nothing to migrate 😴` — снимок совпадает со схемой.

- [ ] **Step 5: Убедиться, что тесты проходят**

Run: `pnpm test`

Expected: PASS. `Test Files  53 passed (53)` и `Tests  747 passed (747)`.

- [ ] **Step 6: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Tests  747 passed (747)`.

- [ ] **Step 7: Коммит**

```bash
git add apps/api/src/db/schema.ts apps/api/drizzle apps/api/test
git commit -m "feat(catalog): catalog tables and the sync state of a supplier" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Run: `git status --short`

Expected: пустой вывод.

### Task 2: Режим проверки worker при выкладке

`AMIN_RELEASE_CHECK=1` (его уже передаёт `deploy.sh` пробным web и worker): worker запускает pg-boss и регистрирует экземпляр, но не берёт задач, не создаёт задач по расписаниям и не пишет расписаний. `deploy.sh` после отказа релиза больше не перезапускает работающий worker.

**Files:**
- Modify: `apps/api/src/config/config.ts` (весь файл: `AMIN_RELEASE_CHECK`)
- Test: `apps/api/src/config/config.spec.ts` (весь файл)
- Modify: `apps/api/src/queue/pg-boss.ts` (весь файл: `BossOptions.releaseCheck`, `bossOptions`)
- Test: `apps/api/src/queue/pg-boss.spec.ts`
- Modify: `apps/api/src/queue/queue.module.ts` (весь файл: фабрика boss читает `AppConfig`)
- Modify: `apps/api/src/worker/job-runner.ts` (весь файл: ветка режима проверки)
- Test: `apps/api/test/worker-release-check.int-spec.ts`
- Modify: `deploy/deploy.sh` (весь файл: комментарий пробного запуска, без перезапуска worker в `refuse_candidates`)

**Interfaces:**
- Consumes (этап 1): `EnvSchema`, `createBoss`, `QueueModule`, `JobRunner`, `APP_CONFIG`, `InjectConfig`, `createWorkerApp`, `createLogCapture`, `defineQueue`, `jobHandler`.
- Produces: `AppConfig.AMIN_RELEASE_CHECK: boolean`; `BossOptions.releaseCheck?: boolean`, `bossOptions(options) → ConstructorOptions` (у пробного worker — без `schedule`, имя экземпляра `amin-worker-release-check`), `createBoss` строит pg-boss по ним; строка журнала `release check: no jobs taken and no schedules written` (контекст `JobRunner`, поле `queues`).

- [ ] **Step 1: Написать падающие тесты**

Замените содержимое `apps/api/src/config/config.spec.ts` целиком на:

```ts
import { inspect } from 'node:util';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ConfigValidationError, loadConfig, loadConfigOrExit } from './config.js';

/** The one variable without a default; every test that expects success sets it. */
const DATABASE_URL = 'postgres://amin:amin@127.0.0.1:55432/amin';

describe('loadConfig', () => {
  it('applies defaults when only the required variable is set', () => {
    expect(loadConfig({ DATABASE_URL })).toEqual({
      NODE_ENV: 'production',
      HOST: '127.0.0.1',
      PORT: 3000,
      LOG_LEVEL: 'info',
      WORKER_HEARTBEAT_MS: 15_000,
      DATABASE_URL,
      DATABASE_POOL_MAX: 10,
      AMIN_RELEASE_CHECK: false,
      suppliers: new Map(),
    });
  });

  it('reads values from the environment and converts numbers', () => {
    const config = loadConfig({
      NODE_ENV: 'development',
      HOST: '0.0.0.0',
      PORT: '8080',
      LOG_LEVEL: 'debug',
      WORKER_HEARTBEAT_MS: '5000',
      DATABASE_URL: 'postgresql://user:pass@db.internal:5432/amin?sslmode=require',
      DATABASE_POOL_MAX: '4',
    });

    expect(config).toEqual({
      NODE_ENV: 'development',
      HOST: '0.0.0.0',
      PORT: 8080,
      LOG_LEVEL: 'debug',
      WORKER_HEARTBEAT_MS: 5000,
      DATABASE_URL: 'postgresql://user:pass@db.internal:5432/amin?sslmode=require',
      DATABASE_POOL_MAX: 4,
      AMIN_RELEASE_CHECK: false,
      suppliers: new Map(),
    });
  });

  it('reads the release check flag: 1 is on; unset, empty and 0 are off', () => {
    expect(loadConfig({ DATABASE_URL, AMIN_RELEASE_CHECK: '1' }).AMIN_RELEASE_CHECK).toBe(true);
    expect(loadConfig({ DATABASE_URL, AMIN_RELEASE_CHECK: '0' }).AMIN_RELEASE_CHECK).toBe(false);
    expect(loadConfig({ DATABASE_URL, AMIN_RELEASE_CHECK: '' }).AMIN_RELEASE_CHECK).toBe(false);
    expect(loadConfig({ DATABASE_URL }).AMIN_RELEASE_CHECK).toBe(false);
  });

  it.each(['true', 'yes', '2'])('rejects the release check flag %s', (value) => {
    expect(() => loadConfig({ DATABASE_URL, AMIN_RELEASE_CHECK: value })).toThrow(
      /AMIN_RELEASE_CHECK/,
    );
  });

  it('takes the admin bundle directory when set and rejects an empty one', () => {
    expect(loadConfig({ DATABASE_URL, ADMIN_DIST_DIR: '/srv/admin' })).toMatchObject({
      ADMIN_DIST_DIR: '/srv/admin',
    });
    expect(loadConfig({ DATABASE_URL }).ADMIN_DIST_DIR).toBeUndefined();
    expect(() => loadConfig({ DATABASE_URL, ADMIN_DIST_DIR: '' })).toThrow(ConfigValidationError);
  });

  it('takes the heartbeat file path when set and rejects an empty one', () => {
    expect(loadConfig({ DATABASE_URL, WORKER_HEARTBEAT_FILE: '/run/amin/alive' })).toMatchObject({
      WORKER_HEARTBEAT_FILE: '/run/amin/alive',
    });
    expect(loadConfig({ DATABASE_URL }).WORKER_HEARTBEAT_FILE).toBeUndefined();
    expect(() => loadConfig({ DATABASE_URL, WORKER_HEARTBEAT_FILE: '' })).toThrow(
      ConfigValidationError,
    );
  });

  it('ignores variables it does not know and leaves the input untouched', () => {
    const env = {
      DATABASE_URL,
      PORT: '3001',
      PATH: '/usr/bin',
      SUPPLIER_1_XMLGATE_TOKEN: 'fake-xml',
    };

    const config = loadConfig(env);

    expect(config).not.toHaveProperty('PATH');
    expect(config).not.toHaveProperty('SUPPLIER_1_XMLGATE_TOKEN');
    expect(config.suppliers.size).toBe(0);
    expect(env).toEqual({
      DATABASE_URL,
      PORT: '3001',
      PATH: '/usr/bin',
      SUPPLIER_1_XMLGATE_TOKEN: 'fake-xml',
    });
  });

  it('names every invalid variable in one error', () => {
    const load = () => loadConfig({ NODE_ENV: 'prod', PORT: 'abc', LOG_LEVEL: 'loud' });

    expect(load).toThrow(ConfigValidationError);
    expect(load).toThrow(/NODE_ENV/);
    expect(load).toThrow(/PORT/);
    expect(load).toThrow(/LOG_LEVEL/);
    expect(load).toThrow(/DATABASE_URL/);
  });

  it.each(['0', '65536', '-1', '80.5', ''])('rejects PORT=%j', (port) => {
    expect(() => loadConfig({ DATABASE_URL, PORT: port })).toThrow(/PORT/);
  });

  it('rejects an empty HOST', () => {
    expect(() => loadConfig({ DATABASE_URL, HOST: '' })).toThrow(/HOST/);
  });

  it.each(['0', '-5', '1.5', 'soon', '', '999', '3600001'])(
    'rejects WORKER_HEARTBEAT_MS=%j',
    (value) => {
      expect(() => loadConfig({ DATABASE_URL, WORKER_HEARTBEAT_MS: value })).toThrow(
        /WORKER_HEARTBEAT_MS/,
      );
    },
  );

  it.each([
    ['1000', 1000],
    ['3600000', 3_600_000],
  ])('accepts WORKER_HEARTBEAT_MS=%j, the edge of the allowed range', (value, expected) => {
    expect(loadConfig({ DATABASE_URL, WORKER_HEARTBEAT_MS: value }).WORKER_HEARTBEAT_MS).toBe(
      expected,
    );
  });

  it('requires DATABASE_URL', () => {
    expect(() => loadConfig({})).toThrow(/DATABASE_URL/);
  });

  it.each([
    '',
    'amin',
    'mysql://amin@127.0.0.1/amin',
    'postgres://',
    'postgres://with space',
    'postgres://[::1',
  ])('rejects DATABASE_URL=%j', (value) => {
    expect(() => loadConfig({ DATABASE_URL: value })).toThrow(/DATABASE_URL/);
  });

  it.each(['0', '101', '2.5', 'many', ''])('rejects DATABASE_POOL_MAX=%j', (value) => {
    expect(() => loadConfig({ DATABASE_URL, DATABASE_POOL_MAX: value })).toThrow(
      /DATABASE_POOL_MAX/,
    );
  });
});

describe('loadConfig: supplier credentials', () => {
  /** Recognisable in any output it leaks into. */
  const TOKEN = 'fake-token-LEAKCHECK-1';
  const BASE_URL = 'https://samo.example.test/samo';

  /** The message of the ConfigValidationError the environment produces. */
  function failure(env: NodeJS.ProcessEnv): string {
    try {
      loadConfig({ DATABASE_URL, ...env });
    } catch (error) {
      expect(error).toBeInstanceOf(ConfigValidationError);
      return (error as Error).message;
    }
    throw new Error('the environment was accepted');
  }

  it('takes a supplier whose address and token are both set, by its number', () => {
    const config = loadConfig({
      DATABASE_URL,
      SUPPLIER_2_BASE_URL: BASE_URL,
      SUPPLIER_2_API_TOKEN: TOKEN,
      SUPPLIER_9_BASE_URL: 'https://10.0.0.5:8443',
      SUPPLIER_9_API_TOKEN: 'fake-other-token',
    });

    expect([...config.suppliers.keys()]).toEqual([2, 9]);
    expect(config.suppliers.get(2)?.baseUrl).toBe(BASE_URL);
    expect(config.suppliers.get(2)?.token.reveal()).toBe(TOKEN);
    expect(config.suppliers.get(9)?.baseUrl).toBe('https://10.0.0.5:8443');
  });

  it.each([
    ['https://online.kz.kompastour.com/', 'https://online.kz.kompastour.com'],
    ['https://booking.crystalbay.com', 'https://booking.crystalbay.com'],
    ['HTTPS://Samo.Example.TEST:443/samo//', 'https://samo.example.test/samo'],
    ['http://127.0.0.1:1234/samo', 'http://127.0.0.1:1234/samo'],
    ['http://localhost:1234/', 'http://localhost:1234'],
    ['http://[::1]:1234/samo', 'http://[::1]:1234/samo'],
  ])('keeps the address %j as %j, without the trailing slash', (value, expected) => {
    const config = loadConfig({
      DATABASE_URL,
      SUPPLIER_1_BASE_URL: value,
      SUPPLIER_1_API_TOKEN: TOKEN,
    });

    expect(config.suppliers.get(1)?.baseUrl).toBe(expected);
  });

  it('treats an empty variable as unset: the supplier is simply not configured', () => {
    const config = loadConfig({ DATABASE_URL, SUPPLIER_1_BASE_URL: '', SUPPLIER_1_API_TOKEN: '' });

    expect(config.suppliers.size).toBe(0);
  });

  it('ignores the XML Gate token', () => {
    const config = loadConfig({ DATABASE_URL, SUPPLIER_1_XMLGATE_TOKEN: TOKEN });

    expect(config.suppliers.size).toBe(0);
  });

  it('refuses an address without its token, and a token without its address', () => {
    const message = failure({
      SUPPLIER_1_BASE_URL: BASE_URL,
      SUPPLIER_2_API_TOKEN: TOKEN,
    });

    expect(message).toMatch(
      /must be set together with SUPPLIER_1_BASE_URL[\s\S]*at SUPPLIER_1_API_TOKEN/,
    );
    expect(message).toMatch(
      /must be set together with SUPPLIER_2_API_TOKEN[\s\S]*at SUPPLIER_2_BASE_URL/,
    );
    expect(message).not.toContain(TOKEN);
    expect(message).not.toContain('samo.example.test');
  });

  it.each([
    'samo.example.test/samo',
    '/samo',
    'ftp://samo.example.test/samo',
    'http://samo.example.test/LEAKCHECK',
    'http://10.0.0.5:8080/LEAKCHECK',
    'https://user:LEAKCHECK@samo.example.test/samo',
    'https://samo.example.test/samo?LEAKCHECK=1',
    'https://samo.example.test/samo?',
    'https://samo.example.test/samo#LEAKCHECK',
    'https://samo.example.test/LEAK CHECK',
    ' https://samo.example.test/LEAKCHECK',
    'https://',
  ])('refuses the address %j, naming the variable but not the value', (value) => {
    const message = failure({ SUPPLIER_3_BASE_URL: value, SUPPLIER_3_API_TOKEN: TOKEN });

    expect(message).toMatch(
      /must be an https:\/\/ URL \(http:\/\/ only for localhost\) without credentials, query or fragment[\s\S]*at SUPPLIER_3_BASE_URL/,
    );
    expect(message).not.toContain('LEAK');
    expect(message).not.toContain(TOKEN);
  });

  it.each([
    'https://samo.example.test/LEAKCHECK/export/default.php',
    'https://samo.example.test/LEAKCHECK/export/default.php/',
    'https://samo.example.test/LEAKCHECK/Export/Default.PHP',
    'http://127.0.0.1:1234/LEAKCHECK/export/default.php',
  ])('refuses the address %j, which would double the path the client adds', (value) => {
    const message = failure({ SUPPLIER_5_BASE_URL: value, SUPPLIER_5_API_TOKEN: TOKEN });

    expect(message).toMatch(
      /must not end in \/export\/default\.php: the client adds it[\s\S]*at SUPPLIER_5_BASE_URL/,
    );
    expect(message).not.toContain('LEAK');
    expect(message).not.toContain(TOKEN);
  });

  it('keeps an address whose path only mentions export elsewhere', () => {
    const config = loadConfig({
      DATABASE_URL,
      SUPPLIER_1_BASE_URL: 'https://samo.example.test/export/samo',
      SUPPLIER_1_API_TOKEN: TOKEN,
    });

    expect(config.suppliers.get(1)?.baseUrl).toBe('https://samo.example.test/export/samo');
  });

  it.each(['LEAKCHECK token', ' LEAKCHECK', 'LEAKCHECK\n', 'LEAK\tCHECK'])(
    'refuses the token %j, naming the variable but not the value',
    (token) => {
      const message = failure({ SUPPLIER_4_BASE_URL: BASE_URL, SUPPLIER_4_API_TOKEN: token });

      expect(message).toMatch(/must not contain whitespace[\s\S]*at SUPPLIER_4_API_TOKEN/);
      expect(message).not.toContain('LEAK');
    },
  );

  it('reports supplier problems together with the other variables', () => {
    const message = failure({ PORT: 'abc', SUPPLIER_1_API_TOKEN: TOKEN });

    expect(message).toMatch(/PORT/);
    expect(message).toMatch(/SUPPLIER_1_BASE_URL/);
  });

  it('never shows the token when the configuration is printed or serialized', () => {
    const config = loadConfig({
      DATABASE_URL,
      SUPPLIER_1_BASE_URL: BASE_URL,
      SUPPLIER_1_API_TOKEN: TOKEN,
    });
    const credentials = config.suppliers.get(1)!;

    expect(JSON.stringify({ ...credentials })).not.toContain(TOKEN);
    expect(inspect(config, { depth: 10 })).not.toContain(TOKEN);
    expect(String(credentials.token)).toBe('[redacted]');
    expect(JSON.stringify(credentials.token)).toBe('"[redacted]"');
  });
});

describe('loadConfigOrExit', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('returns the config when the environment is valid', () => {
    expect(loadConfigOrExit({ DATABASE_URL, PORT: '4000' }).PORT).toBe(4000);
  });

  it('prints the problem to stderr and exits with code 1 when it is not', () => {
    const exit = vi.spyOn(process, 'exit').mockImplementation(() => {
      throw new Error('process.exit called');
    });
    const stderr = vi.spyOn(process.stderr, 'write').mockReturnValue(true);

    expect(() => loadConfigOrExit({ DATABASE_URL, PORT: 'abc' })).toThrow('process.exit called');

    expect(exit).toHaveBeenCalledWith(1);
    expect(stderr).toHaveBeenCalledTimes(1);
    expect(stderr.mock.calls[0]?.[0]).toMatch(/Invalid environment configuration:[\s\S]*PORT/);
  });

  it('names a bad supplier variable on stderr without its value', () => {
    vi.spyOn(process, 'exit').mockImplementation(() => {
      throw new Error('process.exit called');
    });
    const stderr = vi.spyOn(process.stderr, 'write').mockReturnValue(true);

    expect(() =>
      loadConfigOrExit({
        DATABASE_URL,
        SUPPLIER_1_BASE_URL: 'https://samo.example.test',
        SUPPLIER_1_API_TOKEN: 'fake LEAKCHECK',
      }),
    ).toThrow('process.exit called');

    expect(stderr.mock.calls[0]?.[0]).toMatch(/SUPPLIER_1_API_TOKEN/);
    expect(stderr.mock.calls[0]?.[0]).not.toMatch(/LEAKCHECK/);
  });
});
```

Создайте `apps/api/src/queue/pg-boss.spec.ts`:

```ts
import type pg from 'pg';
import { describe, expect, it } from 'vitest';
import { bossOptions } from './pg-boss.js';

/** Never queried: the options only close over it. */
const pool = {} as pg.Pool;

describe('bossOptions', () => {
  it('lets the web role only send: no maintenance, no schedules, no registry row', () => {
    expect(bossOptions({ pool, role: 'web' })).toMatchObject({
      supervise: false,
      schedule: false,
      registerInstance: false,
      instanceName: 'amin-web',
      migrate: false,
      createSchema: false,
    });
  });

  it('lets the worker run maintenance and turn schedules into jobs', () => {
    expect(bossOptions({ pool, role: 'worker' })).toMatchObject({
      supervise: true,
      schedule: true,
      registerInstance: true,
      instanceName: 'amin-worker',
    });
  });

  it('keeps the candidate worker of a release check from creating jobs from schedules', () => {
    expect(bossOptions({ pool, role: 'worker', releaseCheck: true })).toMatchObject({
      supervise: true,
      schedule: false,
      registerInstance: true,
      instanceName: 'amin-worker-release-check',
    });
  });

  it('ignores the release check for the web role', () => {
    expect(bossOptions({ pool, role: 'web', releaseCheck: true })).toMatchObject({
      schedule: false,
      instanceName: 'amin-web',
    });
  });
});
```

Создайте `apps/api/test/worker-release-check.int-spec.ts`:

```ts
import { setTimeout as sleep } from 'node:timers/promises';
import type { INestApplicationContext } from '@nestjs/common';
import pg from 'pg';
import type { PgBoss } from 'pg-boss';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { loadConfig } from '../src/config/config.js';
import { QUEUE, QueueService } from '../src/queue/queue.module.js';
import { defineQueue } from '../src/queue/queues.js';
import { createWorkerApp } from '../src/worker/create-worker-app.js';
import { jobHandler } from '../src/worker/job-runner.js';
import { createLogCapture } from './support/log-capture.js';

const POLL_SECONDS = 0.5;

/** A queue that exists only in this test file. */
const probe = defineQueue<Record<string, never>>('test.release-check', { retryLimit: 0 });

/**
 * The candidate worker of a deployment (`AMIN_RELEASE_CHECK=1`) runs next to the live one: it must
 * start its queue and register, but take no job and leave the schedules as the live worker wrote
 * them.
 */
describe('worker in a release check', () => {
  const capture = createLogCapture();
  const handled: string[] = [];
  let admin: pg.Client;
  let app: INestApplicationContext;

  beforeAll(async () => {
    admin = new pg.Client({ connectionString: inject('databaseUrl') });
    await admin.connect();
    // What the live worker wrote; the candidate must neither add to it nor change it.
    await admin.query('DELETE FROM pgboss.schedule');
    const config = loadConfig({
      NODE_ENV: 'test',
      LOG_LEVEL: 'debug',
      DATABASE_URL: inject('databaseUrl'),
      AMIN_RELEASE_CHECK: '1',
    });
    app = await createWorkerApp(config, {
      logDestination: capture.destination,
      queuePollSeconds: POLL_SECONDS,
      extraJobHandlers: [
        jobHandler(probe, (job) => {
          handled.push(job.id);
          return Promise.resolve();
        }),
      ],
    });
    await app.get<PgBoss>(QUEUE).createQueue(probe.name, probe.options);
  });

  afterAll(async () => {
    await app.close();
    await admin.end();
  });

  it('says once that it takes no jobs, naming the queues it leaves alone', () => {
    const lines = capture
      .entries()
      .filter((entry) => entry['msg'] === 'release check: no jobs taken and no schedules written');

    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({ level: 30, context: 'JobRunner' });
    expect(lines[0]!['queues']).toContain(probe.name);
    const messages = capture.entries().map((entry) => entry['msg']);
    expect(messages).toContain('queue started');
    expect(messages).not.toContain('job handlers registered');
    expect(messages).not.toContain('schedules ensured');
  });

  it('registers its instance under a name of its own', async () => {
    const instances = await admin.query<{ name: string }>(
      'SELECT name FROM pgboss.instance WHERE stopped_on IS NULL ORDER BY name',
    );

    expect(instances.rows.map((row) => row.name)).toContain('amin-worker-release-check');
  });

  it('takes no job', async () => {
    const id = await app.get(QueueService).enqueue(probe, {});

    // Many poll intervals: a worker that polled this queue would have taken the job by now.
    await sleep(POLL_SECONDS * 1_000 * 4);

    expect(handled).toEqual([]);
    const [job] = await app.get<PgBoss>(QUEUE).findJobs(probe.name, { id: id! });
    expect(job?.state).toBe('created');
  });

  it('writes no schedule', async () => {
    const schedules = await admin.query('SELECT name FROM pgboss.schedule');

    expect(schedules.rows).toEqual([]);
  });
});
```

Тест очищает `pgboss.schedule` перед стартом: расписания, записанные worker других файлов, — это «расписания работающего релиза», которые пробный worker не должен ни дополнить, ни изменить.

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `pnpm test`

Expected: FAIL. `pg-boss.spec.ts` — все 4 теста: `TypeError: bossOptions is not a function`; в `config.spec.ts` падают 6 тестов: у результата ещё нет `AMIN_RELEASE_CHECK` (`AssertionError: expected { NODE_ENV: 'production', …(7) } to deeply equal { NODE_ENV: 'production', …(8) }`, то же для `'development'`; `expected undefined to be true // Object.is equality`), неверное значение принимается (`AssertionError: expected [Function] to throw an error` — vitest печатает его один раз на три теста `rejects the release check flag …`); в `worker-release-check.int-spec.ts` — все 4: строки режима проверки нет (`expected [] to have a length of 1 but got +0`), экземпляр зарегистрирован как `amin-worker` (`expected [ 'amin-worker' ] to include 'amin-worker-release-check'`), задачу взяли (`expected [ Array(1) ] to deeply equal []`), расписание записано (`expected [ { name: 'cleanup.run' } ] to deeply equal []`). Строки `Test Files  3 failed | 52 passed (55)` и `Tests  14 failed | 745 passed (759)`.

- [ ] **Step 3: Написать реализацию**

Замените содержимое `apps/api/src/config/config.ts` целиком на:

```ts
import * as z from 'zod';
import { Secret } from './secret.js';

const NODE_ENVS = ['development', 'test', 'production'] as const;
const LOG_LEVELS = ['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'] as const;

/**
 * Every environment variable the web and worker processes read.
 * Parsed once at startup; the rest of the code receives the typed result.
 * The web role validates worker-only variables too, on purpose: one schema, fail fast.
 */
export const EnvSchema = z.object({
  /**
   * Defaults to production: a deployment that forgets the variable must get the strict
   * behaviour, not the developer conveniences. `pnpm dev` sets `development` itself.
   */
  NODE_ENV: z.enum(NODE_ENVS).default('production'),
  /** Interface the HTTP server binds to. Containers must set 0.0.0.0. */
  HOST: z.string().min(1).default('127.0.0.1'),
  PORT: z.coerce.number().int().min(1).max(65_535).default(3000),
  LOG_LEVEL: z.enum(LOG_LEVELS).default('info'),
  /**
   * How often the worker process reports that it is alive, in milliseconds: from one second
   * to one hour. A value outside that range is a typo or a mix-up of units.
   */
  WORKER_HEARTBEAT_MS: z.coerce.number().int().min(1_000).max(3_600_000).default(15_000),
  /**
   * File the worker rewrites on every heartbeat with the current time. A container health check
   * (part 7) looks at its age. Unset: no file is written.
   */
  WORKER_HEARTBEAT_FILE: z.string().min(1).optional(),
  /**
   * Directory of the built admin panel (`apps/admin/dist`). Unset: that directory is used when it
   * has been built, and the API alone is served when it has not (development, where Vite serves
   * the panel). Set: the bundle must be there, or the web process does not start.
   */
  ADMIN_DIST_DIR: z.string().min(1).optional(),
  /** PostgreSQL connection URL. No default: every environment names its database explicitly. */
  DATABASE_URL: z.url({
    protocol: /^postgres(ql)?$/,
    hostname: /.+/,
    error: 'must be a postgres:// URL with a host',
  }),
  /**
   * Most connections one process keeps open. Web and worker both count against the server's
   * connection limit, so the sum over all processes must stay below it.
   */
  DATABASE_POOL_MAX: z.coerce.number().int().min(1).max(100).default(10),
  /**
   * `1` on the candidate web and worker that `deploy.sh` starts next to the running release before
   * it switches over. The worker then starts its queue but takes no jobs and writes no schedules:
   * the check must not run real work (a catalog sync, later messages) twice, nor put its own
   * schedules over those of the running release. Unset, empty or `0`: a normal process.
   */
  AMIN_RELEASE_CHECK: z
    .preprocess((value) => (value === '' ? undefined : value), z.enum(['0', '1']).default('0'))
    .transform((value) => value === '1'),
});

/**
 * `N` of `SUPPLIER_<N>_BASE_URL` and `SUPPLIER_<N>_API_TOKEN`. The suppliers table refers to a
 * supplier's variables by it (`env_index`, the same range).
 */
export const SUPPLIER_ENV_INDEXES = [1, 2, 3, 4, 5, 6, 7, 8, 9] as const;

const supplierBaseUrlVariable = (n: number) => `SUPPLIER_${n}_BASE_URL`;
const supplierTokenVariable = (n: number) => `SUPPLIER_${n}_API_TOKEN`;

/** Where and with what a supplier's API is called. Only the supplier client reads the token. */
export interface SupplierCredentials {
  /** Absolute http(s) URL of the supplier's SAMO installation, without a trailing slash. */
  readonly baseUrl: string;
  readonly token: Secret;
}

/** Compose passes a variable the server's .env leaves out as an empty string: the same as unset. */
const unsetWhenEmpty = <T extends z.ZodType>(schema: T) =>
  z.preprocess((value) => (value === '' ? undefined : value), schema.optional());

/** Hosts a plain-http address is allowed for: this machine only (the test SAMO server). */
const LOOPBACK_HOSTS = new Set(['127.0.0.1', '[::1]', 'localhost']);

/**
 * The installation's address, the one place the token is sent to: https, a host, an optional
 * path. The token travels in the query string, so plain http is refused except on this machine
 * (spec, section 12: HTTPS for everything). A user name or password, a query or a fragment would
 * be sent along with every request or silently dropped, so they are refused rather than guessed
 * about. The trailing slash is cut: the client appends `/export/default.php`, so an address that
 * already ends in it is refused.
 */
const SupplierBaseUrlSchema = z
  .string()
  .refine(
    (value) => {
      if (/[\s?#]/.test(value) || !URL.canParse(value)) return false;
      const url = new URL(value);
      return (
        (url.protocol === 'https:' ||
          (url.protocol === 'http:' && LOOPBACK_HOSTS.has(url.hostname))) &&
        url.hostname !== '' &&
        url.username === '' &&
        url.password === ''
      );
    },
    {
      error:
        'must be an https:// URL (http:// only for localhost) without credentials, query or fragment',
    },
  )
  // The installation's address, not the API's: given the full API path, every call would go to
  // `…/export/default.php/export/default.php` and come back as a 404 page, which says nothing
  // about the address.
  .refine(
    (value) => !URL.canParse(value) || !/\/export\/default\.php\/*$/i.test(new URL(value).pathname),
    { error: 'must not end in /export/default.php: the client adds it' },
  )
  .transform((value) => {
    const url = new URL(value);
    return `${url.origin}${url.pathname.replace(/\/+$/, '')}`;
  });

const SupplierTokenSchema = z
  .string()
  .regex(/^\S+$/, { error: 'must not contain whitespace' })
  .transform((value) => new Secret(value));

/**
 * `SUPPLIER_<N>_BASE_URL` and `SUPPLIER_<N>_API_TOKEN` for every N: both set, or both unset
 * (the supplier is then "not configured"). Messages name the variable, never its value.
 * `SUPPLIER_<N>_XMLGATE_TOKEN` is not read: XML Gate is not used.
 */
const SupplierEnvSchema = z
  .object(
    Object.fromEntries(
      SUPPLIER_ENV_INDEXES.flatMap((n) => [
        [supplierBaseUrlVariable(n), unsetWhenEmpty(SupplierBaseUrlSchema)],
        [supplierTokenVariable(n), unsetWhenEmpty(SupplierTokenSchema)],
      ]),
    ),
  )
  .superRefine((vars, ctx) => {
    for (const n of SUPPLIER_ENV_INDEXES) {
      const [urlName, tokenName] = [supplierBaseUrlVariable(n), supplierTokenVariable(n)];
      const hasUrl = vars[urlName] !== undefined;
      const hasToken = vars[tokenName] !== undefined;
      if (hasUrl === hasToken) continue;
      ctx.addIssue({
        code: 'custom',
        path: [hasUrl ? tokenName : urlName],
        message: `must be set together with ${hasUrl ? urlName : tokenName}`,
      });
    }
  })
  .transform((vars): ReadonlyMap<number, SupplierCredentials> => {
    const configured = new Map<number, SupplierCredentials>();
    for (const n of SUPPLIER_ENV_INDEXES) {
      const baseUrl = vars[supplierBaseUrlVariable(n)];
      const token = vars[supplierTokenVariable(n)];
      if (typeof baseUrl === 'string' && token instanceof Secret) {
        configured.set(n, { baseUrl, token });
      }
    }
    return configured;
  });

export type AppConfig = z.infer<typeof EnvSchema> & {
  /** Credentials of every configured supplier by its N; an unconfigured one is absent. */
  suppliers: ReadonlyMap<number, SupplierCredentials>;
};

export class ConfigValidationError extends Error {
  override readonly name = 'ConfigValidationError';
}

/** Throws ConfigValidationError listing every invalid variable. */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const result = EnvSchema.safeParse(env);
  const suppliers = SupplierEnvSchema.safeParse(env);
  if (!result.success || !suppliers.success) {
    const issues = [...(result.error?.issues ?? []), ...(suppliers.error?.issues ?? [])];
    throw new ConfigValidationError(
      `Invalid environment configuration:\n${z.prettifyError(new z.ZodError(issues))}`,
    );
  }
  return { ...result.data, suppliers: suppliers.data };
}

/** For process entrypoints: a readable message and exit code 1 instead of a stack trace. */
export function loadConfigOrExit(env: NodeJS.ProcessEnv = process.env): AppConfig {
  try {
    return loadConfig(env);
  } catch (error) {
    if (error instanceof ConfigValidationError) {
      process.stderr.write(`${error.message}\n`);
      process.exit(1);
    }
    throw error;
  }
}
```

Замените содержимое `apps/api/src/queue/pg-boss.ts` целиком на:

```ts
import type pg from 'pg';
import { type ConstructorOptions, PgBoss } from 'pg-boss';
import { MIGRATE_CONNECT_TIMEOUT_MS } from '../db/migrate.js';
import { PGBOSS_SCHEMA } from './pgboss-sql.js';
import { APP_QUEUES, type QueueDefinition, type QueueSettings } from './queues.js';

export { PGBOSS_SCHEMA, PGBOSS_SCHEMA_VERSION } from './pgboss-sql.js';
/** Between polls of a queue with no work, in seconds. */
export const QUEUE_POLL_SECONDS = 2;

export type QueueRole = 'web' | 'worker';

export interface BossOptions {
  /** The application pool: pg-boss runs its statements on it and opens no connections of its own. */
  pool: pg.Pool;
  /** web only sends; worker also runs maintenance, schedules and the jobs themselves. */
  role: QueueRole;
  /**
   * The candidate worker of a deployment (`AMIN_RELEASE_CHECK=1`): it starts and registers its
   * instance, so the check proves the queue works with the new release, but it neither creates
   * jobs from the schedules nor (JobRunner) takes jobs or writes schedules.
   */
  releaseCheck?: boolean;
}

/**
 * The options of the process's pg-boss instance: what each role (and the release check) runs.
 * A function of its own, so a test can read what an instance would do without starting one.
 */
export function bossOptions(options: BossOptions): ConstructorOptions {
  const worker = options.role === 'worker';
  const releaseCheck = worker && options.releaseCheck === true;
  return {
    db: { executeSql: (text, values) => options.pool.query(text, values) },
    schema: PGBOSS_SCHEMA,
    migrate: false,
    createSchema: false,
    supervise: worker,
    // The running release's worker turns its schedules into jobs; the candidate leaves them alone.
    schedule: worker && !releaseCheck,
    // The registry row and its heartbeat belong to a started instance; web never starts one.
    registerInstance: worker,
    instanceName: releaseCheck ? 'amin-worker-release-check' : `amin-${options.role}`,
  };
}

/**
 * One pg-boss instance per process, on the application pool. Nothing is created or migrated at
 * start: the schema comes from the migrations, the queues from `ensureQueues` in the migrate step.
 */
export function createBoss(options: BossOptions): PgBoss {
  return new PgBoss(bossOptions(options));
}

/**
 * Creates every queue of the list and brings an existing one up to its options: `createQueue`
 * alone keeps the options a queue was first created with. `policy` and `partition` are fixed at
 * creation — pg-boss refuses to update them even to the same value — so changing either means a
 * queue under a new name. A queue must come after the dead-letter queue it names (foreign key).
 */
export async function ensureQueues(
  boss: PgBoss,
  queues: readonly QueueDefinition[] = APP_QUEUES,
): Promise<number> {
  for (const queue of queues) {
    await boss.createQueue(queue.name, queue.options);
    const updatable: QueueSettings = { ...queue.options };
    delete updatable.policy;
    delete updatable.partition;
    if (Object.keys(updatable).length > 0) await boss.updateQueue(queue.name, updatable);
  }
  return queues.length;
}

/**
 * The migrate step has no pool: a short-lived pg-boss on one connection creates the queues and
 * leaves. Runs after the SQL migrations, on a database that already has the pg-boss schema.
 */
export async function ensureQueuesAt(connectionString: string): Promise<number> {
  const boss = new PgBoss({
    connectionString,
    application_name: 'amin-migrate',
    max: 1,
    schema: PGBOSS_SCHEMA,
    migrate: false,
    createSchema: false,
    supervise: false,
    schedule: false,
    registerInstance: false,
    connectionTimeoutMillis: MIGRATE_CONNECT_TIMEOUT_MS,
  });
  try {
    await boss.start();
    return await ensureQueues(boss);
  } finally {
    // Also when start() failed (schema missing, server down): close the connection, so the
    // migrate step exits at once instead of after the pool's idle timeout.
    await boss.stop({ graceful: false, close: true }).catch(() => undefined);
  }
}
```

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

Замените содержимое `apps/api/src/worker/job-runner.ts` целиком на:

```ts
import { Inject, Injectable, type OnApplicationBootstrap } from '@nestjs/common';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import type { Job, JobWithMetadata, PgBoss } from 'pg-boss';
import type { AppConfig } from '../config/config.js';
import { InjectConfig } from '../config/config.module.js';
import { QUEUE } from '../queue/queue.module.js';
import { APP_SCHEDULES, type QueueDefinition } from '../queue/queues.js';

/**
 * The code behind one queue: receives one job at a time; throwing fails the attempt. A job that
 * runs longer than its queue's `expireInSeconds` is failed and retried while this call may still
 * be running: long work checks `job.signal` (aborted at that moment) and stops. Every handler must
 * be idempotent — a retry, or a job that outlived the worker's shutdown, runs it again.
 */
export interface JobHandler<TData extends object = object> {
  queue: QueueDefinition<TData>;
  // A method, not a function-typed property: a handler of a specific data type must be
  // assignable to the list of handlers of any data type.
  handle(job: Job<TData>): Promise<void>;
}

/** Pairs a queue with its code, keeping the job data typed as the queue declares it. */
export function jobHandler<TData extends object>(
  queue: QueueDefinition<TData>,
  handle: (job: Job<TData>) => Promise<void>,
): JobHandler<TData> {
  return { queue, handle };
}

/** The handlers this worker process runs: the application's, plus a test's own. */
export const JOB_HANDLERS = Symbol('JOB_HANDLERS');
export const JOB_RUNNER_OPTIONS = Symbol('JOB_RUNNER_OPTIONS');

/** What `work()` gets; `includeMetadata: true` as a literal type gives the handler `JobWithMetadata`. */
interface JobRunnerWorkOptions {
  pollingIntervalSeconds: number;
  localConcurrency: number;
  includeMetadata: true;
}

export interface JobRunnerOptions {
  /** Between polls of an idle queue, in seconds. Tests shorten it. */
  queuePollSeconds: number;
}

/**
 * Registers every handler with the boss once the queue has started (QueueModule is global, and
 * NestJS bootstraps global modules before the others, in their `imports` order), then the
 * recurring schedules. Logs each job's outcome with its id, queue and attempt — never its data,
 * which may hold personal information.
 *
 * In a release check (`AMIN_RELEASE_CHECK=1`, the candidate worker of `deploy.sh`) it does
 * neither: the running release keeps doing the work and keeps its schedules, and the candidate
 * only proves that it starts, reaches the database and starts its queue.
 */
@Injectable()
export class JobRunner implements OnApplicationBootstrap {
  constructor(
    @Inject(QUEUE) private readonly boss: PgBoss,
    @Inject(JOB_HANDLERS) private readonly handlers: readonly JobHandler[],
    @Inject(JOB_RUNNER_OPTIONS) private readonly options: JobRunnerOptions,
    @InjectConfig() private readonly config: AppConfig,
    @InjectPinoLogger(JobRunner.name) private readonly logger: PinoLogger,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    if (this.config.AMIN_RELEASE_CHECK) {
      this.logger.info(
        { queues: this.handlers.map((handler) => handler.queue.name) },
        'release check: no jobs taken and no schedules written',
      );
      return;
    }
    for (const handler of this.handlers) {
      await this.boss.work<object, void, JobRunnerWorkOptions>(
        handler.queue.name,
        {
          pollingIntervalSeconds: this.options.queuePollSeconds,
          localConcurrency: 1,
          // The job's own retry limit (copied when it was sent), not the registry's current one.
          includeMetadata: true,
        },
        async (jobs: JobWithMetadata[]) => {
          for (const job of jobs) await this.run(handler, job);
        },
      );
    }
    this.logger.info(
      { queues: this.handlers.map((handler) => handler.queue.name) },
      'job handlers registered',
    );
    // An upsert in pg-boss's schedule table: the last worker to start writes it. A schedule removed
    // from APP_SCHEDULES stays in the table until someone calls `unschedule`.
    for (const schedule of APP_SCHEDULES) {
      await this.boss.schedule(schedule.queue, schedule.cron, null, { tz: 'UTC' });
    }
    this.logger.info({ schedules: APP_SCHEDULES.map((s) => s.queue) }, 'schedules ensured');
  }

  private async run(handler: JobHandler, job: JobWithMetadata): Promise<void> {
    const started = performance.now();
    // How many times pg-boss will run this job at most: the first run plus the retries.
    const attempts = job.retryLimit + 1;
    const attempt = job.retryCount + 1;
    const fields = { queue: job.name, jobId: job.id, attempt, attempts };
    try {
      await handler.handle(job);
      this.logger.info({ ...fields, ms: Math.round(performance.now() - started) }, 'job completed');
    } catch (error) {
      // The last attempt is an error: nothing will retry this job on its own (it goes to the
      // dead-letter queue). Earlier attempts are warnings: pg-boss retries them.
      const line = { ...fields, err: error, ms: Math.round(performance.now() - started) };
      if (attempt >= attempts) this.logger.error(line, 'job failed');
      else this.logger.warn(line, 'job failed');
      throw error;
    }
  }
}
```

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `pnpm test`

Expected: PASS. `Test Files  55 passed (55)` и `Tests  759 passed (759)`.

- [ ] **Step 5: Выкладка**

Замените содержимое `deploy/deploy.sh` целиком на:

```bash
#!/usr/bin/env bash
# Deploys one release on the server:  deploy.sh <application image> [<caddy image>]
#
# The workflow uploads the release's compose.yaml, caddy/Caddyfile and deploy.sh into
# /opt/amin/incoming/ and runs incoming/deploy.sh with both images by digest
# (name:tag@sha256:…): the exact images it built, whatever the tag in the registry points to now.
# Such an image is pulled by its digest and tagged name:tag here; from then on the script, .env,
# cleanup and manual rollbacks use the tag. By hand (a manual rollback) it is
# /opt/amin/deploy.sh <name:tag of an image that is already on the server>; a plain name:tag is
# pulled only when it is missing.
#
#   1. one deploy at a time (a lock); a dropped SSH session does not stop it (hang-ups and broken
#      pipes are ignored, everything goes to deploy.log too);
#   2. takes the uploaded files in, keeping the current ones (put back however the deploy fails);
#      checks the Caddyfile;
#   3. pulls the images it does not have yet (by digest when given one);
#   4. backs up the database (custom-format pg_dump; the last 7 are kept; refused when the disk
#      cannot hold two more);
#   5. runs the migrations with the new image;
#   6. starts the new web and worker next to the running ones, under the same runtime as the stack
#      (read-only, no capabilities), and waits until both are healthy — a release that cannot start
#      or exits is refused here at once: its files are put back and the running release keeps
#      serving (the candidate's worker took no jobs and wrote no schedules: AMIN_RELEASE_CHECK);
#   7. switches web and worker to the new image and waits for their health checks; if that fails,
#      switches back to the previous image and files;
#   8. records the images (and the Caddyfile's hash) in .env, recreates Caddy when its
#      configuration changed, removes old images (the new and the previous one stay, for a manual
#      rollback).
#
# Migrations only ever add (README, «Сервер и деплой»): the previous release keeps working on the
# new schema, so a refused or rolled-back release needs no database rollback.
#
# Exit code 0: the new release serves; 75: another deploy is running; 3: the new release serves
# but Caddy did not start with the new configuration (see deploy.log); anything else: the previous
# release still serves with its own files (or, on the very first deploy, nothing was started).
set -euo pipefail
cd "$(dirname "$0")"
# The workflow runs the uploaded script from incoming/; the application directory is its parent.
# Only that run takes the uploaded files in; a run by hand works with the files in place.
FROM_INCOMING=0
if [ "$(basename "$PWD")" = incoming ]; then
  cd ..
  FROM_INCOMING=1
fi

NEW_IMAGE=${1:?usage: deploy.sh <app image name:tag[@sha256:digest]> [<caddy image, the same>]}
NEW_CADDY_IMAGE=${2:-}
PROJECT=${COMPOSE_PROJECT_NAME:-amin}
NETWORK="${PROJECT}_default"
# Tests shorten these; on the server the defaults apply.
CANDIDATE_TIMEOUT=${CANDIDATE_TIMEOUT:-90}
SWITCH_TIMEOUT=${SWITCH_TIMEOUT:-120}
BACKUPS_KEPT=7
RELEASE_FILES=(compose.yaml caddy/Caddyfile deploy.sh)

exec 9>.deploy.lock
flock -n 9 || { echo "deploy: another deploy is running" >&2; exit 75; }
trap '' HUP PIPE
# Only the newest 5000 lines are kept; trimmed before this run starts writing to the file.
if [ -f deploy.log ]; then
  tail -n 5000 deploy.log >deploy.log.new && mv -f deploy.log.new deploy.log
fi
# tee -p: keeps writing deploy.log when the SSH side of the pipe goes away.
exec > >(tee -p -a deploy.log) 2>&1

log() { printf '%s deploy: %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$*"; }

set_env() { # set_env KEY VALUE: rewrites one line of .env
  if grep -q "^$1=" .env; then
    sed -i "s|^$1=.*|$1=$2|" .env
  else
    printf '%s=%s\n' "$1" "$2" >>.env
  fi
}

set -a
# shellcheck disable=SC1091
. ./.env
set +a
PREVIOUS_IMAGE=${APP_IMAGE:-}
CADDY_IMAGE=${NEW_CADDY_IMAGE:-${CADDY_IMAGE:?CADDY_IMAGE is not set in .env and not given}}
export CADDY_IMAGE

compose() { APP_IMAGE=$1 docker compose -p "$PROJECT" --env-file .env "${@:2}"; }

candidate_env=$(mktemp)
chmod 600 "$candidate_env"
remove_candidates() {
  # Gracefully: a job the candidate worker took is finished or handed back, not left hanging.
  docker stop --time 20 "${PROJECT}-candidate-web" "${PROJECT}-candidate-worker" >/dev/null 2>&1 || true
  docker rm "${PROJECT}-candidate-web" "${PROJECT}-candidate-worker" >/dev/null 2>&1 || true
}
# Set once the new release serves: until then, however the script ends, the files are put back.
accepted=0
files_saved=0
cleanup() {
  remove_candidates
  rm -f "$candidate_env"
  if [ "$accepted" = 0 ] && [ "$files_saved" = 1 ]; then restore_files; fi
  if [ "$FROM_INCOMING" = 1 ]; then rm -rf incoming; fi
}
trap cleanup EXIT

# --- release files ------------------------------------------------------------------------------
mkdir -p previous caddy
rm -f previous/*
for file in "${RELEASE_FILES[@]}"; do
  if [ -f "$file" ]; then cp -p "$file" "previous/${file//\//_}"; fi
done
files_saved=1
restore_files() {
  for file in "${RELEASE_FILES[@]}"; do
    if [ -f "previous/${file//\//_}" ]; then cp -p "previous/${file//\//_}" "$file"; fi
  done
}
if [ "$FROM_INCOMING" = 1 ]; then
  log "taking in the release files"
  for file in "${RELEASE_FILES[@]}"; do
    mkdir -p "$(dirname "$file")"
    # Copy, then rename: a reader never sees half a file (bash keeps reading the old deploy.sh).
    cp "incoming/$file" "$file.new" || exit 1
    mv -f "$file.new" "$file"
  done
fi
refuse() {
  log "REFUSED: $*; the running release stays"
  restore_files
  exit 1
}

# --- images -------------------------------------------------------------------------------------
pull_if_missing() {
  if ! docker image inspect "$1" >/dev/null 2>&1; then
    log "pulling $1"
    docker pull --quiet "$1" >/dev/null
  fi
}
# use_image REF: name:tag@sha256:… is pulled by that digest (a tag in the registry can be moved,
# the digest names the image that was built) and tagged name:tag here; a plain name:tag is used
# as it is. Either way the rest of the script works with name:tag.
use_image() {
  pull_if_missing "$1"
  if [[ $1 == *@* ]]; then docker tag "$1" "${1%@*}"; fi
}
use_image "$NEW_IMAGE"
NEW_IMAGE=${NEW_IMAGE%@*}
use_image "$CADDY_IMAGE"
CADDY_IMAGE=${CADDY_IMAGE%@*}

log "checking the Caddy configuration"
if ! validation=$(docker run --rm -e DOMAIN="$DOMAIN" -v "$PWD/caddy:/etc/caddy:ro" "$CADDY_IMAGE" \
  caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile 2>&1); then
  printf '%s\n' "$validation" | tail -n 5
  refuse "caddy/Caddyfile is not valid"
fi
CADDY_CONFIG_SHA=$(sha256sum caddy/Caddyfile | cut -c1-16)
export CADDY_CONFIG_SHA

# --- database -----------------------------------------------------------------------------------
log "starting the database"
# Never recreated by a deploy: a change to the db service is applied by hand (README).
compose "$NEW_IMAGE" up -d --no-recreate --wait db

if [ -n "$PREVIOUS_IMAGE" ]; then
  mkdir -p backups
  # Left over by a deploy that was killed during its backup.
  rm -f backups/*.partial
  # Newest first; room for two more copies of the size of the newest is required.
  # shellcheck disable=SC2012
  last=$(ls -1t backups/before-*.dump 2>/dev/null | head -n 1 || true)
  if [ -n "$last" ]; then
    needed_kb=$(($(du -k "$last" | cut -f1) * 2))
    free_kb=$(df -Pk backups | awk 'NR == 2 { print $4 }')
    [ "$free_kb" -ge "$needed_kb" ] || refuse "not enough disk space for a database backup"
  fi
  backup="backups/before-$(date -u +%Y%m%dT%H%M%SZ).dump"
  log "backing up the database to $backup"
  if ! compose "$NEW_IMAGE" exec -T db pg_dump -U amin -d amin --format=custom >"$backup.partial"; then
    rm -f "$backup.partial"
    refuse "the database backup failed"
  fi
  mv "$backup.partial" "$backup"
  # The names are ours (no spaces); everything after the newest $BACKUPS_KEPT goes.
  # shellcheck disable=SC2012
  ls -1t backups/before-*.dump | tail -n +$((BACKUPS_KEPT + 1)) | xargs -r rm -f
fi

log "migrating with $NEW_IMAGE"
compose "$NEW_IMAGE" run --rm --no-deps migrate || refuse "the migrations failed"

# --- the new release next to the running one ----------------------------------------------------
log "checking the new release before it serves"
printf 'DATABASE_URL=postgres://amin:%s@db:5432/amin\n' "$POSTGRES_PASSWORD" >"$candidate_env"
remove_candidates
# The stack's own runtime (compose.yaml, x-app): a release that cannot run under it is refused here,
# not rolled back after the switch. AMIN_RELEASE_CHECK=1: the candidate knows it is a pre-switch
# check; its worker starts the queue but takes no jobs and writes no schedules, so the running
# release keeps doing the work meanwhile.
# The supplier variables are passed by name only (`-e NAME`): docker takes each value from this
# script's environment (.env above) and leaves out one that is not set, so no token is written to a
# file or shown on a command line.
candidate_runtime=(--network "$NETWORK" --env-file "$candidate_env" --read-only --tmpfs /tmp
  --cap-drop ALL --security-opt no-new-privileges:true -e LOG_LEVEL="${LOG_LEVEL:-info}"
  -e SUPPLIER_1_BASE_URL -e SUPPLIER_1_API_TOKEN -e SUPPLIER_2_BASE_URL -e SUPPLIER_2_API_TOKEN
  -e AMIN_RELEASE_CHECK=1)
docker run -d --name "${PROJECT}-candidate-web" "${candidate_runtime[@]}" "$NEW_IMAGE" >/dev/null
docker run -d --name "${PROJECT}-candidate-worker" "${candidate_runtime[@]}" \
  -e WORKER_HEARTBEAT_FILE=/tmp/amin-worker-alive "$NEW_IMAGE" node dist/worker.js >/dev/null
web_ready() {
  docker exec "${PROJECT}-candidate-web" node -e \
    "fetch('http://127.0.0.1:3000/api/health/ready').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))" \
    >/dev/null 2>&1
}
worker_alive() { docker exec "${PROJECT}-candidate-worker" test -f /tmp/amin-worker-alive >/dev/null 2>&1; }
candidates_running() {
  local role
  for role in web worker; do
    [ "$(docker inspect -f '{{.State.Running}}' "${PROJECT}-candidate-$role" 2>/dev/null)" = true ] || return 1
  done
}
refuse_candidates() { # refuse_candidates REASON: the new release is not taken; the running one stays
  local role
  for role in web worker; do
    echo "--- last lines of the new $role:"
    docker logs --tail 30 "${PROJECT}-candidate-$role" 2>&1 || true
  done
  remove_candidates
  restore_files
  refuse "$1"
}
deadline=$((SECONDS + CANDIDATE_TIMEOUT))
until web_ready && worker_alive; do
  # Fail fast: a candidate that exited will not become healthy.
  candidates_running || refuse_candidates "the new release stopped during the check"
  if [ $SECONDS -ge $deadline ]; then
    refuse_candidates "the new release did not become healthy within ${CANDIDATE_TIMEOUT}s"
  fi
  sleep 2
done
remove_candidates

# --- switch -------------------------------------------------------------------------------------
log "switching web and worker to $NEW_IMAGE"
if ! compose "$NEW_IMAGE" up -d --no-deps --wait --wait-timeout "$SWITCH_TIMEOUT" web worker; then
  restore_files
  if [ -n "$PREVIOUS_IMAGE" ]; then
    log "ROLLING BACK to $PREVIOUS_IMAGE: the new release did not stay healthy"
    compose "$PREVIOUS_IMAGE" up -d --no-deps --wait --wait-timeout 300 web worker
  fi
  exit 1
fi

# The new images are the current ones from now on, for every later `docker compose` command too.
set_env APP_IMAGE "$NEW_IMAGE"
set_env CADDY_IMAGE "$CADDY_IMAGE"
# Recorded too: a `docker compose up` by hand then leaves Caddy as it is.
set_env CADDY_CONFIG_SHA "$CADDY_CONFIG_SHA"
accepted=1
# Recreated only when its image or the Caddyfile changed (CADDY_CONFIG_SHA); the configuration was
# checked above.
if ! compose "$NEW_IMAGE" up -d --no-deps --wait caddy; then
  log "the new release serves, but Caddy did not start with the new configuration: see above"
  exit 3
fi

repository=${NEW_IMAGE%:*}
docker image ls "$repository" --format '{{.Repository}}:{{.Tag}}' |
  grep -v -x -F -e "$NEW_IMAGE" -e "${PREVIOUS_IMAGE:-none}" | xargs -r docker image rm >/dev/null 2>&1 || true
# Untagged leftovers (a Caddy image replaced by a newer build of the same tag).
docker image prune -f >/dev/null 2>&1 || true
log "done: $NEW_IMAGE serves"
```

Run: `bash -n deploy/deploy.sh && echo "deploy.sh: syntax ok"; grep -c 'restart' deploy/deploy.sh`

Expected: `deploy.sh: syntax ok`, затем `0` (ни перезапуска worker, ни упоминания о нём в шапке).

Описание выкладки в `README.md` обновляет задача 7 вместе с разделом о каталоге.

- [ ] **Step 6: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Tests  759 passed (759)`.

- [ ] **Step 7: Коммит**

```bash
git add apps/api/src deploy/deploy.sh apps/api/test
git commit -m "feat(catalog): a release check worker takes no jobs and writes no schedules" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Run: `git status --short`

Expected: пустой вывод.

### Task 3: Справочные методы адаптера SAMO

Контракт `TravelSupplier` получает `listCountries`, `listResorts`, `listMeals`, `listHotels`; `SamoAdapter` выполняет их через `SearchTour_STATES`, `SearchTour_TOWNS`, `SearchTour_MEALS`, `SearchTour_HOTELS`, объявляет `reference` и `hotels` и читает `no_results` как пустой список. Города вылета и страны читаются строго, курорты, питание и отели — построчно, с порогом нечитаемых строк. Транспорт принимает срок на вызов: справочнику отелей — минута. Производные образцы четырёх методов; тестовый сервер отвечает функцией параметров запроса.

**Files:**
- Modify: `apps/api/src/suppliers/samo/samo-transport.ts` (весь файл: `SamoCallOptions.timeoutMs`)
- Modify: `apps/api/src/suppliers/travel-supplier.ts` (весь файл: `SupplierCountry`, `SupplierResort`, `SupplierMeal`, `SupplierHotel`, `SupplierListing`, методы контракта)
- Modify: `apps/api/src/suppliers/samo/samo-adapter.ts` (весь файл: схемы, методы, построчное чтение, `no_results`)
- Modify: `apps/api/test/support/fake-samo-server.ts` (весь файл: `FakeSamoResponder`)
- Create: `apps/api/test/fixtures/samo/SearchTour_STATES.json`, `SearchTour_TOWNS.json`, `SearchTour_MEALS.json`, `SearchTour_HOTELS.json`
- Modify: `apps/api/test/fixtures/samo/README.md` (весь файл)
- Test: `apps/api/src/suppliers/samo/samo-reference.spec.ts`
- Test: `apps/api/test/samo-adapter-reference.int-spec.ts`
- Test: `apps/api/test/samo-adapter.int-spec.ts` (весь файл: возможности `reference` и `hotels`)

**Interfaces:**
- Consumes (часть 1): `SamoTransport.call`, `SamoParams`, `samoDecimal`, `samoList`, `samoOptional`, `SupplierError`, `FakeSamoServer`.
- Produces: `SamoCallOptions.timeoutMs` (срок вызова вместо срока транспорта); `SupplierCountry` (`externalId`, `name`, `latinName?`), `SupplierResort` (+ `countryExternalId`), `SupplierMeal`, `SupplierHotel` (`externalId`, `countryExternalId`, `resortExternalId`, `name`, `latinName?`, `stars?`, `starKey?`, `starGroupKeys`, `latitude?`, `longitude?`), `SupplierListing<T>` (`items`, `skipped`, `problems`); `TravelSupplier.listCountries(departureId, options?) → SupplierCountry[]`, `listResorts(departureId, countryId, options?) → SupplierListing<SupplierResort>`, `listMeals(…) → SupplierListing<SupplierMeal>`, `listHotels(…) → SupplierListing<SupplierHotel>`; `SamoAdapter.capabilities` = {`reference`, `hotels`}; `SAMO_HOTELS_TIMEOUT_MS` (60 000), `unreadableRowsAllowed(rows)`; экспортируемые схемы `TownFromsSchema`, `StatesSchema` (списки) и `TownSchema`, `MealSchema`, `HotelSchema` (одна строка); ошибка `bad_request` с пояснением `<ПАРАМЕТР> must be a SAMO id`; тестовый `FakeSamoResponder` (`(params) => FakeSamoReply`), `FakeSamoServer.reply(action, reply | responder)`.

- [ ] **Step 1: Тестовый сервер, образцы и падающие тесты**

Замените содержимое `apps/api/test/support/fake-samo-server.ts` целиком на:

```ts
import { readFile } from 'node:fs/promises';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

/** `apps/api/test/fixtures/samo`: `<Action>.json` per method (see the README there). */
export const SAMO_FIXTURES_DIR = path.resolve(import.meta.dirname, '../fixtures/samo');

/** The installation's path on the fake server: the client must keep the path of its base URL. */
const BASE_PATH = '/samo';
const ENDPOINT = `${BASE_PATH}/export/default.php`;

/** What a test can make the server answer for one method, instead of its fixture. */
export interface FakeSamoReply {
  /** Before anything is sent. */
  delayMs?: number;
  /** HTTP status; 200 by default. */
  status?: number;
  /** A SAMO error code: answers `{"<Action>":{"error":code,"action":"<Action>","message":…}}`. */
  samoError?: number;
  /** The message that goes with `samoError`. */
  message?: string;
  /** A body sent as JSON. */
  json?: unknown;
  /** A body sent as is, with `contentType`. */
  raw?: string | Buffer;
  contentType?: string;
  /** Send `raw` in pieces of this many bytes, `chunkDelayMs` apart; no Content-Length unless `headers` declares one. */
  chunkBytes?: number;
  chunkDelayMs?: number;
  /** Extra response headers (a redirect's Location; with `chunkBytes`, a declared Content-Length). */
  headers?: Record<string, string>;
}

/**
 * An answer worked out per request from its parameters (`TOWNFROMINC`, `STATEINC`, …): a test that
 * needs a different directory per departure city or country. It runs after the token check.
 */
export type FakeSamoResponder = (params: Record<string, string>) => FakeSamoReply;

/** A request as the server saw it, without the token. */
export interface FakeSamoRequest {
  action: string;
  /** Every query parameter except `oauth_token`, decoded. */
  params: Record<string, string>;
  /** The query string as sent, with the token's value cut out. */
  rawQuery: string;
  /** The whole answer was written (false: the client went away first). */
  finished: boolean;
  /** The connection of this request is closed (answered in full, or the client went away). */
  closed: boolean;
}

/**
 * A stand-in for a supplier's SAMO Online API on 127.0.0.1 and a random port. It checks the fixed
 * parameters and the token like SAMO does (a wrong or missing token gets HTTP 403 with the
 * documented text), answers each method from its fixture or from what the test scripted, and
 * records requests without the token.
 */
export class FakeSamoServer {
  readonly requests: FakeSamoRequest[] = [];
  /** Requests being answered right now, and the most there ever were at once. */
  inFlight = 0;
  maxInFlight = 0;
  readonly #replies = new Map<string, FakeSamoReply | FakeSamoResponder>();
  /** Bumped by `reset`: a request from before it no longer counts in `inFlight` when it closes. */
  #generation = 0;

  private constructor(
    private readonly server: Server,
    private readonly token: string,
    readonly baseUrl: string,
  ) {}

  static async start(token: string): Promise<FakeSamoServer> {
    const server = createServer();
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address() as AddressInfo;
    const fake = new FakeSamoServer(server, token, `http://127.0.0.1:${port}${BASE_PATH}`);
    server.on('request', (req, res) => {
      fake.handle(req, res).catch(() => res.destroy());
    });
    return fake;
  }

  /**
   * From now on (until `reset`), `action` gets this answer instead of its fixture; a function gets
   * each request's parameters and returns the answer to it.
   */
  reply(action: string, reply: FakeSamoReply | FakeSamoResponder): void {
    this.#replies.set(action, reply);
  }

  /** Forgets scripted answers and recorded requests, and stops counting earlier requests. */
  reset(): void {
    this.#replies.clear();
    this.requests.length = 0;
    this.#generation += 1;
    this.inFlight = 0;
    this.maxInFlight = 0;
  }

  async close(): Promise<void> {
    this.server.closeAllConnections();
    await new Promise<void>((resolve, reject) =>
      this.server.close((error) => (error ? reject(error) : resolve())),
    );
  }

  private async handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const url = new URL(req.url ?? '/', 'http://fake-samo');
    if (url.pathname !== ENDPOINT) return send(res, 404, 'text/plain', 'Not Found');
    const query = url.searchParams;
    const action = query.get('action') ?? '';
    const params = Object.fromEntries([...query].filter(([name]) => name !== 'oauth_token'));
    const record: FakeSamoRequest = {
      action,
      params,
      rawQuery: url.search.replace(/oauth_token=[^&]*/, 'oauth_token=…'),
      finished: false,
      closed: false,
    };
    this.requests.push(record);
    this.inFlight += 1;
    this.maxInFlight = Math.max(this.maxInFlight, this.inFlight);
    const generation = this.#generation;
    res.on('close', () => {
      if (generation === this.#generation) this.inFlight -= 1;
      record.finished = res.writableFinished;
      record.closed = true;
    });

    if (query.get('samo_action') !== 'api' || query.get('version') !== '1.0') {
      return sendJson(res, 400, { error: 'unknown samo_action or version' });
    }
    if (query.get('type') !== 'json') {
      return sendJson(res, 400, { error: 'this fake answers type=json only' });
    }
    const token = query.get('oauth_token');
    if (token === null || token === '') return sendJson(res, 403, { error: 'apiKey not provided' });
    if (token !== this.token) return sendJson(res, 403, { error: 'apiKey provided, but invalid' });

    const scripted = this.#replies.get(action);
    const reply = typeof scripted === 'function' ? scripted(params) : (scripted ?? {});
    if (reply.delayMs) await sleep(reply.delayMs);
    if (res.destroyed) return;
    const status = reply.status ?? 200;
    if (reply.samoError !== undefined) {
      return sendJson(res, status, {
        [action]: { error: reply.samoError, action, message: reply.message ?? 'error' },
      });
    }
    if (reply.json !== undefined) return sendJson(res, status, reply.json, reply.headers);
    if (reply.raw !== undefined) {
      const type = reply.contentType ?? 'text/plain; charset=utf-8';
      if (reply.chunkBytes) return sendChunked(res, status, type, reply);
      return send(res, status, type, reply.raw, reply.headers);
    }
    const fixture = await readFile(
      path.join(SAMO_FIXTURES_DIR, `${path.basename(action)}.json`),
    ).catch(() => undefined);
    if (fixture === undefined) return sendJson(res, 400, { error: `no fixture for ${action}` });
    return send(res, status, 'application/json; charset=utf-8', fixture, reply.headers);
  }
}

function send(
  res: ServerResponse,
  status: number,
  contentType: string,
  body: string | Buffer,
  headers: Record<string, string> = {},
): void {
  res.writeHead(status, {
    ...headers,
    'content-type': contentType,
    'content-length': Buffer.byteLength(body),
  });
  res.end(body);
}

function sendJson(
  res: ServerResponse,
  status: number,
  body: unknown,
  headers?: Record<string, string>,
): void {
  send(res, status, 'application/json; charset=utf-8', JSON.stringify(body), headers);
}

/** Streams the body piece by piece; stops as soon as the client goes away. */
async function sendChunked(
  res: ServerResponse,
  status: number,
  contentType: string,
  reply: FakeSamoReply,
): Promise<void> {
  const body = Buffer.from(reply.raw ?? '');
  const size = reply.chunkBytes ?? body.length;
  res.writeHead(status, { ...reply.headers, 'content-type': contentType });
  for (let offset = 0; offset < body.length; offset += size) {
    if (res.destroyed) return;
    res.write(body.subarray(offset, offset + size));
    if (reply.chunkDelayMs) await sleep(reply.chunkDelayMs);
  }
  if (!res.destroyed) res.end();
}
```

Создайте `apps/api/test/fixtures/samo/SearchTour_STATES.json`:

```json
{
  "SearchTour_STATES": [
    { "id": "1867", "name": "Таиланд", "stateISO": "764", "stateISO3": "THA", "restrict": "0" },
    { "id": "6", "name": "Турция", "stateISO": "792", "stateISO3": "TUR", "restrict": "" }
  ]
}
```

Создайте `apps/api/test/fixtures/samo/SearchTour_TOWNS.json`:

```json
{
  "SearchTour_TOWNS": [
    {
      "id": "14",
      "name": "Abu-Dhabi",
      "nameAlt": "Абу Даби",
      "region": "Abu-Dhabi",
      "regionAlt": "Абу Даби",
      "regionKey": "14",
      "districts": [
        { "districtKey": "7", "districtName": "ЦАО", "districtSelected": "0" },
        { "districtKey": "8", "districtName": "ЦАО", "districtSelected": "0" }
      ]
    },
    {
      "id": "5",
      "name": "Antalya",
      "nameAlt": "Анталия",
      "region": "Antalya",
      "regionAlt": "Анталия",
      "regionKey": "6",
      "districts": []
    },
    {
      "id": "4302",
      "name": "Belek",
      "nameAlt": "Белек",
      "region": "Antalya",
      "regionAlt": "Анталия",
      "regionKey": "6",
      "districts": []
    },
    {
      "id": "6",
      "name": "Kemer",
      "nameAlt": "Кемер",
      "region": "Kemer",
      "regionAlt": "Кемер",
      "regionKey": "7",
      "districts": []
    }
  ]
}
```

Создайте `apps/api/test/fixtures/samo/SearchTour_MEALS.json`:

```json
{
  "SearchTour_MEALS": [
    { "id": "126", "name": "AI", "nameAlt": "AI", "selected": "" },
    { "id": "2", "name": "BB", "nameAlt": "BB", "selected": "" },
    { "id": "3", "name": "FB", "nameAlt": "FB", "selected": "" },
    { "id": "124", "name": "HB", "nameAlt": "HB", "selected": "" }
  ]
}
```

Создайте `apps/api/test/fixtures/samo/SearchTour_HOTELS.json`:

```json
{
  "SearchTour_HOTELS": [
    {
      "id": "16531",
      "name": "Adora Golf Resort",
      "nameAlt": "Adora Golf Resort",
      "townKey": "4302",
      "star": "*****",
      "starAlt": "*****",
      "starKey": "5",
      "starGroupList": "484",
      "typeList": "1,3,4,5,8,9,10,11,12,16,17,20,21,25,26,27,28,29,32,33,34,36,38,43,44,45,46,47,48,49,50,51,52,53,54,55,62,60,56,61,57,59,1000021",
      "selected": "",
      "www": "http://samo.ru",
      "latitude": "36.574455",
      "longitude": "30.582117",
      "registry_code": "Tst-05092025",
      "registry_url": "http://link.registry/30542",
      "registry_date": "20260403"
    },
    {
      "id": "4",
      "name": "C'Rystal Admiral Resort (A) Super Mega Club Beach Extra Hotel",
      "nameAlt": "C'Rystal Admiral Resort (A) Super Mega Club Beach Extra Hotel",
      "townKey": "5",
      "star": "HV-1",
      "starAlt": "HV-1",
      "starKey": "6",
      "starGroupList": "14",
      "typeList": "8,9,10,16,17,18,19,25,29,35,45,46,47,48,49,50,51,52,53,54,55,62,60,56,57,58,1000021",
      "selected": "",
      "www": "http://samo.ru",
      "latitude": "",
      "longitude": "",
      "registry_code": "SAMO_987123432"
    },
    {
      "id": "7",
      "name": "La Perla Beldibi (Kem)",
      "nameAlt": "La Perla Beldibi (Kem)",
      "townKey": "6",
      "star": "****",
      "starAlt": "****",
      "starKey": "4",
      "starGroupList": "4",
      "typeList": "2,8,9,10,16,17,18,19,25,29,35,45,46,47,48,49,50,51,52,53,54,55,62,59",
      "selected": "",
      "www": "",
      "latitude": "",
      "longitude": ""
    },
    {
      "id": "5",
      "name": "Lara World (Ant)",
      "nameAlt": "Lara World (Ant)",
      "townKey": "5",
      "star": "****",
      "starAlt": "****",
      "starKey": "4",
      "starGroupList": "4",
      "typeList": "8,9,10,16,17,18,19,25,29,35,45,46,47,48,49,50,51,52,53,54,55,62,60,56,2,57",
      "selected": "",
      "www": "http://samo.ru",
      "latitude": "",
      "longitude": ""
    }
  ]
}
```

Замените содержимое `apps/api/test/fixtures/samo/README.md` целиком на:

```markdown
# Ответы SAMO для тестов

Тестовый сервер SAMO (`../../support/fake-samo-server.ts`) отдаёт файл `<Action>.json` этой папки на запрос `action=<Action>`, если тест не задал ответ сам.

Все файлы здесь **производные**: собраны из примеров официальной документации SAMO (`docs/discovery/samples/samo-docs/`), а не получены от живых API поставщиков. В части 7 этапа 2 они заменяются обезличенными ответами живых API Kompas и Crystal Bay.

## Как XML-пример становится JSON

JSON-пример в документации есть только у `SearchTour_TOWNFROMS`. Для остальных справочников JSON собран из XML-примера страницы метода по правилу, которое документация показывает для JSON (страницы `onlinest:api` и `onlinest:api:processing`; справочник, раздел 1):

- список `<items><item>…</item></items>` — массив объектов прямо под именем метода, без обёртки `items`; вложенный список (`<districts><items>…`) — массив под именем элемента, пустой элемент списка (`<districts></districts>`) — пустой массив;
- каждое значение — строка, как в JSON-примере `SearchTour_TOWNFROMS` (`"id": "2"`); пустой элемент (`<restrict></restrict>`, `<latitude/>`) — пустая строка `""`;
- порядок элементов и полей — как в XML; комментарии XML (`<!-- Доступно с версии … -->`) не переносятся.

| Файл                        | Источник                                                                                                                       | Что изменено                                                                                                                                                                                                                                                   |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `SearchTour_TOWNFROMS.json` | `docs/discovery/samples/samo-docs/SearchTour_TOWNFROMS.api-page.json` — пример «Формат ответа» JSON со страницы `onlinest:api` | только отступы (Prettier); данные те же. Поля `stateFromKey` и `stateFromName` из XML-примера страницы метода (`SearchTour_TOWNFROMS.doc.xml`) не добавлены: какой набор полей отдают поставщики, покажет часть 7                                              |
| `SearchTour_STATES.json`    | `SearchTour_STATES.doc.xml` (страница `onlinest:api:searchtour:states`)                                                        | XML → JSON по правилу выше. `nameAlt` в примере нет: `name` здесь по-русски                                                                                                                                                                                    |
| `SearchTour_TOWNS.json`     | `SearchTour_TOWNS.doc.xml` (`onlinest:api:searchtour:towns`)                                                                   | XML → JSON по правилу выше                                                                                                                                                                                                                                     |
| `SearchTour_MEALS.json`     | `SearchTour_MEALS.doc.xml` (`onlinest:api:searchtour:meals`)                                                                   | XML → JSON по правилу выше                                                                                                                                                                                                                                     |
| `SearchTour_HOTELS.json`    | `SearchTour_HOTELS.doc.xml` (`onlinest:api:searchtour:hotels`)                                                                 | XML → JSON по правилу выше. В XML-примере ошибка — `<registry_date>20260403</registry_url>`: перенесено как поле `registry_date` со значением `"20260403"`. Поля `registry_*` есть не у всех отелей — у остальных ключа нет, как в XML (справочник, вопрос 21) |

Большие справочники (тысячи отелей на направление) в файлы не кладутся: тесты синхронизации и объёма строят их сами.
```

Создайте `apps/api/src/suppliers/samo/samo-reference.spec.ts`:

```ts
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import * as z from 'zod';
import {
  HotelSchema,
  MealSchema,
  StatesSchema,
  TownFromsSchema,
  TownSchema,
  unreadableRowsAllowed,
} from './samo-adapter.js';

/** The derived answers of the fake SAMO server (`apps/api/test/fixtures/samo`, see its README). */
const FIXTURES_DIR = path.resolve(import.meta.dirname, '../../../test/fixtures/samo');

function fixture(action: string): unknown {
  const body = JSON.parse(
    readFileSync(path.join(FIXTURES_DIR, `${action}.json`), 'utf8'),
  ) as Record<string, unknown>;
  return body[action];
}

const parse = <S extends z.ZodType>(schema: S, value: unknown): z.output<S> => schema.parse(value);
const rows = <S extends z.ZodType>(schema: S, value: unknown): z.output<S>[] =>
  z.array(schema).parse(value);

/** Each directory schema reads the example of its method page as the fixture carries it. */
describe('SAMO directory schemas on the documentation examples', () => {
  it('SearchTour_TOWNFROMS (onlinest:api)', () => {
    expect(parse(TownFromsSchema, fixture('SearchTour_TOWNFROMS'))).toEqual([
      { id: '2', name: 'Moscow', nameAlt: 'Москва' },
      { id: '16', name: 'St. Peterburg', nameAlt: 'Санкт-Петербург' },
    ]);
  });

  it('SearchTour_STATES (onlinest:api:searchtour:states): Russian name, no nameAlt', () => {
    expect(parse(StatesSchema, fixture('SearchTour_STATES'))).toEqual([
      { id: '1867', name: 'Таиланд' },
      { id: '6', name: 'Турция' },
    ]);
  });

  it('SearchTour_TOWNS (onlinest:api:searchtour:towns)', () => {
    expect(rows(TownSchema, fixture('SearchTour_TOWNS'))).toEqual([
      { id: '14', name: 'Abu-Dhabi', nameAlt: 'Абу Даби' },
      { id: '5', name: 'Antalya', nameAlt: 'Анталия' },
      { id: '4302', name: 'Belek', nameAlt: 'Белек' },
      { id: '6', name: 'Kemer', nameAlt: 'Кемер' },
    ]);
  });

  it('SearchTour_MEALS (onlinest:api:searchtour:meals): meal groups', () => {
    expect(rows(MealSchema, fixture('SearchTour_MEALS'))).toEqual([
      { id: '126', name: 'AI', nameAlt: 'AI' },
      { id: '2', name: 'BB', nameAlt: 'BB' },
      { id: '3', name: 'FB', nameAlt: 'FB' },
      { id: '124', name: 'HB', nameAlt: 'HB' },
    ]);
  });

  it('SearchTour_HOTELS (onlinest:api:searchtour:hotels): empty coordinates are absent', () => {
    expect(rows(HotelSchema, fixture('SearchTour_HOTELS'))).toEqual([
      {
        id: '16531',
        name: 'Adora Golf Resort',
        nameAlt: 'Adora Golf Resort',
        townKey: '4302',
        star: '*****',
        starKey: '5',
        starGroupList: ['484'],
        latitude: 36.574455,
        longitude: 30.582117,
      },
      {
        id: '4',
        name: "C'Rystal Admiral Resort (A) Super Mega Club Beach Extra Hotel",
        nameAlt: "C'Rystal Admiral Resort (A) Super Mega Club Beach Extra Hotel",
        townKey: '5',
        star: 'HV-1',
        starKey: '6',
        starGroupList: ['14'],
      },
      {
        id: '7',
        name: 'La Perla Beldibi (Kem)',
        nameAlt: 'La Perla Beldibi (Kem)',
        townKey: '6',
        star: '****',
        starKey: '4',
        starGroupList: ['4'],
      },
      {
        id: '5',
        name: 'Lara World (Ant)',
        nameAlt: 'Lara World (Ant)',
        townKey: '5',
        star: '****',
        starKey: '4',
        starGroupList: ['4'],
      },
    ]);
  });
});

describe('the departure cities and the countries are read strictly', () => {
  it.each([
    ['a negative id', { id: '-1', name: 'Москва' }],
    ['an id that is not a number', { id: 'two', name: 'Москва' }],
    ['an empty name', { id: '2', name: ' ' }],
  ])('refuses %s', (_case, item) => {
    expect(TownFromsSchema.safeParse([item]).success).toBe(false);
    expect(StatesSchema.safeParse([item]).success).toBe(false);
  });
});

describe('a SearchTour_HOTELS row', () => {
  const hotel = { id: '1', name: 'Hotel', townKey: '5' };

  it('needs only the id, the name and the resort', () => {
    expect(parse(HotelSchema, hotel)).toEqual({
      id: '1',
      name: 'Hotel',
      townKey: '5',
      starGroupList: [],
    });
  });

  it('takes the strict types of newer versions: numbers for ids and coordinates', () => {
    expect(
      parse(HotelSchema, {
        id: 1,
        name: 'Hotel',
        townKey: 5,
        starKey: 4,
        starGroupList: 4,
        latitude: 36.5,
        longitude: 30,
      }),
    ).toEqual({
      id: '1',
      name: 'Hotel',
      townKey: '5',
      starKey: '4',
      starGroupList: ['4'],
      latitude: 36.5,
      longitude: 30,
    });
  });

  it('reads null, empty and malformed optional fields as absent', () => {
    expect(
      parse(HotelSchema, {
        ...hotel,
        nameAlt: 7,
        star: '',
        starKey: '-4',
        starGroupList: null,
        latitude: '43,123',
        longitude: { degrees: 30 },
      }),
    ).toEqual({ id: '1', name: 'Hotel', townKey: '5', starGroupList: [] });
  });

  it.each([
    ['484', ['484']],
    ['4,14', ['4', '14']],
    ['4,14,', ['4', '14']],
    [' 4; 14 ', ['4', '14']],
    ['', []],
  ])('reads the category groups %j as %j', (list, keys) => {
    expect(parse(HotelSchema, { ...hotel, starGroupList: list }).starGroupList).toEqual(keys);
  });

  it.each([
    ['a resort that is not a number', { ...hotel, townKey: 'Belek' }, ['townKey']],
    ['a missing resort', { id: '1', name: 'Hotel' }, ['townKey']],
    ['a negative id', { ...hotel, id: -1 }, ['id']],
    ['an empty name', { ...hotel, name: ' ' }, ['name']],
  ])('refuses %s', (_case, item, where) => {
    const result = HotelSchema.safeParse(item);

    expect(result.success).toBe(false);
    expect(result.error!.issues[0]!.path).toEqual(where);
  });
});

describe('unreadableRowsAllowed', () => {
  it.each([
    [0, 1],
    [15, 1],
    [250, 2],
    [2_000, 20],
    [5_000, 50],
    [100_000, 50],
  ])('lets %d rows have %d unreadable', (rowCount, allowed) => {
    expect(unreadableRowsAllowed(rowCount)).toBe(allowed);
  });
});
```

Создайте `apps/api/test/samo-adapter-reference.int-spec.ts`:

```ts
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { Secret } from '../src/config/secret.js';
import { SAMO_HOTELS_TIMEOUT_MS, SamoAdapter } from '../src/suppliers/samo/samo-adapter.js';
import { SamoTransport, type SupplierLogger } from '../src/suppliers/samo/samo-transport.js';
import { SupplierError } from '../src/suppliers/supplier-error.js';
import { FakeSamoServer } from './support/fake-samo-server.js';

const TOKEN = 'fake-samo-token-reference';
const silent: SupplierLogger = { debug: () => undefined, warn: () => undefined };

/** The SupplierError a call rejected with (any other rejection fails the test). */
async function supplierError(call: Promise<unknown>): Promise<SupplierError> {
  const error: unknown = await call.then(
    () => undefined,
    (reason: unknown) => reason,
  );
  expect(error).toBeInstanceOf(SupplierError);
  return error as SupplierError;
}

/** The method parameters of a request: what the transport adds itself is left out. */
function methodParams(params: Record<string, string>): Record<string, string> {
  const own = { ...params };
  for (const name of ['samo_action', 'version', 'type', 'action']) delete own[name];
  return own;
}

describe('SamoAdapter directories of a departure city and a country', () => {
  let fake: FakeSamoServer;
  let adapter: SamoAdapter;

  beforeAll(async () => {
    fake = await FakeSamoServer.start(TOKEN);
    adapter = new SamoAdapter(
      new SamoTransport({
        supplierCode: 'kompas',
        credentials: { baseUrl: fake.baseUrl, token: new Secret(TOKEN) },
        logger: silent,
      }),
    );
  });

  afterEach(() => {
    fake.reset();
  });

  afterAll(async () => {
    await fake.close();
  });

  it('lists the countries of a departure city from SearchTour_STATES', async () => {
    const countries = await adapter.listCountries('2');

    expect(countries).toEqual([
      { externalId: '1867', name: 'Таиланд' },
      { externalId: '6', name: 'Турция' },
    ]);
    expect(fake.requests.map((request) => request.action)).toEqual(['SearchTour_STATES']);
    expect(methodParams(fake.requests[0]!.params)).toEqual({ TOWNFROMINC: '2' });
  });

  it('lists the resorts of a country from SearchTour_TOWNS, Russian names first', async () => {
    const resorts = await adapter.listResorts('2', '6');

    expect(resorts.skipped).toBe(0);
    expect(resorts.items).toEqual([
      { externalId: '14', countryExternalId: '6', name: 'Абу Даби', latinName: 'Abu-Dhabi' },
      { externalId: '5', countryExternalId: '6', name: 'Анталия', latinName: 'Antalya' },
      { externalId: '4302', countryExternalId: '6', name: 'Белек', latinName: 'Belek' },
      { externalId: '6', countryExternalId: '6', name: 'Кемер', latinName: 'Kemer' },
    ]);
    expect(methodParams(fake.requests[0]!.params)).toEqual({ TOWNFROMINC: '2', STATEINC: '6' });
  });

  it('lists the meal groups of a country from SearchTour_MEALS', async () => {
    const meals = await adapter.listMeals('2', '6');

    expect(meals.items).toEqual([
      { externalId: '126', name: 'AI', latinName: 'AI' },
      { externalId: '2', name: 'BB', latinName: 'BB' },
      { externalId: '3', name: 'FB', latinName: 'FB' },
      { externalId: '124', name: 'HB', latinName: 'HB' },
    ]);
    expect(fake.requests[0]).toMatchObject({ action: 'SearchTour_MEALS' });
    expect(methodParams(fake.requests[0]!.params)).toEqual({ TOWNFROMINC: '2', STATEINC: '6' });
  });

  it('lists the hotels of a country from SearchTour_HOTELS with category, groups and place', async () => {
    const hotels = await adapter.listHotels('2', '6');

    expect(hotels.skipped).toBe(0);
    expect(hotels.items).toEqual([
      {
        externalId: '16531',
        countryExternalId: '6',
        resortExternalId: '4302',
        name: 'Adora Golf Resort',
        latinName: 'Adora Golf Resort',
        stars: '*****',
        starKey: '5',
        starGroupKeys: ['484'],
        latitude: 36.574455,
        longitude: 30.582117,
      },
      {
        externalId: '4',
        countryExternalId: '6',
        resortExternalId: '5',
        name: "C'Rystal Admiral Resort (A) Super Mega Club Beach Extra Hotel",
        latinName: "C'Rystal Admiral Resort (A) Super Mega Club Beach Extra Hotel",
        stars: 'HV-1',
        starKey: '6',
        starGroupKeys: ['14'],
      },
      {
        externalId: '7',
        countryExternalId: '6',
        resortExternalId: '6',
        name: 'La Perla Beldibi (Kem)',
        latinName: 'La Perla Beldibi (Kem)',
        stars: '****',
        starKey: '4',
        starGroupKeys: ['4'],
      },
      {
        externalId: '5',
        countryExternalId: '6',
        resortExternalId: '5',
        name: 'Lara World (Ant)',
        latinName: 'Lara World (Ant)',
        stars: '****',
        starKey: '4',
        starGroupKeys: ['4'],
      },
    ]);
    expect(methodParams(fake.requests[0]!.params)).toEqual({ TOWNFROMINC: '2', STATEINC: '6' });
  });

  it('keeps a hotel without a category, groups or a usable place', async () => {
    fake.reply('SearchTour_HOTELS', {
      json: {
        SearchTour_HOTELS: [
          { id: '1', name: 'Villa', townKey: '5', star: '', starKey: '', starGroupList: '' },
          { id: '2', name: 'Zero', townKey: '5', latitude: '0', longitude: '0' },
          { id: '3', name: 'Half', townKey: '5', latitude: '36.5', longitude: '' },
          { id: '4', name: 'Off the globe', townKey: '5', latitude: '91', longitude: '30' },
          { id: '5', name: 'Groups', townKey: '5', starGroupList: ' 4, 14 ' },
        ],
      },
    });

    const hotels = await adapter.listHotels('2', '6');

    const base = { countryExternalId: '6', resortExternalId: '5', starGroupKeys: [] };
    expect(hotels.items).toEqual([
      { ...base, externalId: '1', name: 'Villa' },
      { ...base, externalId: '2', name: 'Zero' },
      { ...base, externalId: '3', name: 'Half' },
      { ...base, externalId: '4', name: 'Off the globe' },
      { ...base, externalId: '5', name: 'Groups', starGroupKeys: ['4', '14'] },
    ]);
  });

  it('answers each departure city and country with its own directory', async () => {
    fake.reply('SearchTour_STATES', (params) => ({
      json: {
        SearchTour_STATES: [{ id: params['TOWNFROMINC'] === '2' ? '6' : '1867', name: 'Страна' }],
      },
    }));

    expect(await adapter.listCountries('2')).toEqual([{ externalId: '6', name: 'Страна' }]);
    expect(await adapter.listCountries('16')).toEqual([{ externalId: '1867', name: 'Страна' }]);
  });

  it.each([
    ['listDepartures', () => adapter.listDepartures(), 'SearchTour_TOWNFROMS'],
    ['listCountries', () => adapter.listCountries('2'), 'SearchTour_STATES'],
  ])('%s reads "nothing found" (SAMO error 2) as an empty list', async (_name, call, action) => {
    fake.reply(action, { samoError: 2, message: 'no data' });

    expect(await call()).toEqual([]);
  });

  it.each([
    ['listResorts', () => adapter.listResorts('2', '6'), 'SearchTour_TOWNS'],
    ['listMeals', () => adapter.listMeals('2', '6'), 'SearchTour_MEALS'],
    ['listHotels', () => adapter.listHotels('2', '6'), 'SearchTour_HOTELS'],
  ])(
    '%s reads "nothing found" (SAMO error 2) as an empty directory',
    async (_name, call, action) => {
      fake.reply(action, { samoError: 2, message: 'no data' });

      expect(await call()).toEqual({ items: [], skipped: 0, problems: [] });
    },
  );

  it('passes the other supplier errors through', async () => {
    fake.reply('SearchTour_HOTELS', { status: 503, raw: 'Service Unavailable' });

    const error = await supplierError(adapter.listHotels('2', '6'));

    expect(error).toMatchObject({ code: 'unavailable', action: 'SearchTour_HOTELS' });
  });

  /** Fifteen hotels, the first `bad` of them without a resort. */
  const hotelsWithBadRows = (bad: number) => ({
    json: {
      SearchTour_HOTELS: Array.from({ length: 15 }, (_, index) =>
        index < bad
          ? { id: String(index + 1), name: `Hotel PERSONAL-${index}` }
          : { id: String(index + 1), name: `Hotel ${index}`, townKey: '5' },
      ),
    },
  });

  it('leaves out an unreadable hotel and keeps the rest', async () => {
    fake.reply('SearchTour_HOTELS', hotelsWithBadRows(1));

    const hotels = await adapter.listHotels('2', '6');

    expect(hotels.items).toHaveLength(14);
    expect(hotels.skipped).toBe(1);
    expect(hotels.problems).toEqual(['[0].townKey']);
  });

  it('fails with unknown, naming the first field, when too many hotels are unreadable', async () => {
    fake.reply('SearchTour_HOTELS', hotelsWithBadRows(10));

    const error = await supplierError(adapter.listHotels('2', '6'));

    expect(error.code).toBe('unknown');
    expect(error.detail).toMatch(
      /^unexpected answer at SearchTour_HOTELS\[0\]\.townKey: .* \(10 of 15 rows unreadable\)$/,
    );
    expect(error.message).not.toContain('PERSONAL');
  });

  it('reads the departure cities strictly: one bad row fails the call', async () => {
    fake.reply('SearchTour_TOWNFROMS', {
      json: {
        SearchTour_TOWNFROMS: [
          { id: '2', name: 'Москва' },
          { id: '-3', name: 'Ош' },
        ],
      },
    });

    const error = await supplierError(adapter.listDepartures());

    expect(error.code).toBe('unknown');
    expect(error.detail).toMatch(/^unexpected answer at SearchTour_TOWNFROMS\[1\]\.id: /);
  });

  it('fails with unknown when a directory is not a list', async () => {
    fake.reply('SearchTour_TOWNS', { json: { SearchTour_TOWNS: { items: [] } } });

    const error = await supplierError(adapter.listResorts('2', '6'));

    expect(error.code).toBe('unknown');
    expect(error.detail).toMatch(/^unexpected answer at SearchTour_TOWNS: /);
  });

  it('gives the hotel directory a minute, more than the transport gives other calls', async () => {
    const quick = new SamoAdapter(
      new SamoTransport({
        supplierCode: 'kompas',
        credentials: { baseUrl: fake.baseUrl, token: new Secret(TOKEN) },
        logger: silent,
        timeoutMs: 100,
      }),
    );
    fake.reply('SearchTour_HOTELS', { delayMs: 300 });
    fake.reply('SearchTour_TOWNS', { delayMs: 300 });

    expect((await quick.listHotels('2', '6')).items).toHaveLength(4);
    const error = await supplierError(quick.listResorts('2', '6'));
    expect(error).toMatchObject({ code: 'timeout', detail: 'no complete answer within 100 ms' });
    expect(SAMO_HOTELS_TIMEOUT_MS).toBe(60_000);
  });

  it.each([
    ['a departure city', () => adapter.listCountries('2&STATEINC=6'), 'TOWNFROMINC'],
    ['a country', () => adapter.listHotels('2', ''), 'STATEINC'],
  ])('refuses %s that is not a SAMO id without a request', async (_case, call, name) => {
    const error = await supplierError(call());

    expect(error.code).toBe('bad_request');
    expect(error.detail).toBe(`${name} must be a SAMO id`);
    expect(fake.requests).toEqual([]);
  });

  it('stops when the caller cancels a request in flight', async () => {
    fake.reply('SearchTour_HOTELS', { delayMs: 1_000 });
    const controller = new AbortController();
    const reason = new Error('cancelled by the caller');
    setTimeout(() => controller.abort(reason), 50);

    await expect(adapter.listHotels('2', '6', { signal: controller.signal })).rejects.toBe(reason);
  });
});
```

Замените содержимое `apps/api/test/samo-adapter.int-spec.ts` целиком на:

```ts
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { Secret } from '../src/config/secret.js';
import { SamoAdapter } from '../src/suppliers/samo/samo-adapter.js';
import { SamoTransport, type SupplierLogger } from '../src/suppliers/samo/samo-transport.js';
import { SupplierError } from '../src/suppliers/supplier-error.js';
import { SUPPLIER_CAPABILITIES } from '../src/suppliers/travel-supplier.js';
import { FakeSamoServer } from './support/fake-samo-server.js';

const TOKEN = 'fake-samo-token-adapter';
const silent: SupplierLogger = { debug: () => undefined, warn: () => undefined };

/** The SupplierError a call rejected with (any other rejection fails the test). */
async function supplierError(call: Promise<unknown>): Promise<SupplierError> {
  const error: unknown = await call.then(
    () => undefined,
    (reason: unknown) => reason,
  );
  expect(error).toBeInstanceOf(SupplierError);
  return error as SupplierError;
}

describe('SamoAdapter', () => {
  let fake: FakeSamoServer;
  let adapter: SamoAdapter;

  beforeAll(async () => {
    fake = await FakeSamoServer.start(TOKEN);
    adapter = new SamoAdapter(
      new SamoTransport({
        supplierCode: 'kompas',
        credentials: { baseUrl: fake.baseUrl, token: new Secret(TOKEN) },
        logger: silent,
      }),
    );
  });

  afterEach(() => {
    fake.reset();
  });

  afterAll(async () => {
    await fake.close();
  });

  it('knows the capabilities of the spec and declares reference and hotels, the ones it has so far', () => {
    expect(SUPPLIER_CAPABILITIES).toEqual(['reference', 'hotels', 'search', 'recheck', 'booking']);
    expect([...adapter.capabilities]).toEqual(['reference', 'hotels']);
  });

  it('lists the departure cities from SearchTour_TOWNFROMS by their Russian nameAlt, keeping the Latin name', async () => {
    const departures = await adapter.listDepartures();

    expect(departures).toEqual([
      { externalId: '2', name: 'Москва', latinName: 'Moscow' },
      { externalId: '16', name: 'Санкт-Петербург', latinName: 'St. Peterburg' },
    ]);
    expect(fake.requests.map((request) => request.params)).toEqual([
      { samo_action: 'api', version: '1.0', type: 'json', action: 'SearchTour_TOWNFROMS' },
    ]);
  });

  it('reads the field set of the method page and ids sent as numbers', async () => {
    fake.reply('SearchTour_TOWNFROMS', {
      json: {
        SearchTour_TOWNFROMS: [
          { id: 2, name: 'Москва', stateFromKey: 6, stateFromName: 'Россия' },
          { id: '16', name: ' Санкт-Петербург ', stateFromKey: '6', stateFromName: 'Россия' },
        ],
      },
    });

    expect(await adapter.listDepartures()).toEqual([
      { externalId: '2', name: 'Москва' },
      { externalId: '16', name: 'Санкт-Петербург' },
    ]);
  });

  it('falls back to name when nameAlt is empty or null', async () => {
    fake.reply('SearchTour_TOWNFROMS', {
      json: {
        SearchTour_TOWNFROMS: [
          { id: '2', name: 'Bishkek', nameAlt: '' },
          { id: '3', name: 'Osh', nameAlt: null },
        ],
      },
    });

    expect(await adapter.listDepartures()).toEqual([
      { externalId: '2', name: 'Bishkek' },
      { externalId: '3', name: 'Osh' },
    ]);
  });

  it('reads an empty list as no departures', async () => {
    fake.reply('SearchTour_TOWNFROMS', { json: { SearchTour_TOWNFROMS: [] } });

    expect(await adapter.listDepartures()).toEqual([]);
  });

  it('fails with unknown, naming the field, when a field it uses is missing or wrong', async () => {
    fake.reply('SearchTour_TOWNFROMS', {
      json: {
        SearchTour_TOWNFROMS: [
          { id: '2', name: 'Bishkek-PERSONAL' },
          { id: '16', nameAlt: 'Ош' },
        ],
      },
    });

    const error = await supplierError(adapter.listDepartures());

    expect(error.code).toBe('unknown');
    expect(error.detail).toMatch(/^unexpected answer at SearchTour_TOWNFROMS\[1\]\.name: /);
    expect(error.message).not.toContain('PERSONAL');
  });

  it.each([
    ['an id that is not a number', { id: 'two', name: 'Москва' }, '[0].id'],
    ['an empty name', { id: '2', name: '  ' }, '[0].name'],
  ])('fails with unknown on %s', async (_case, item, path) => {
    fake.reply('SearchTour_TOWNFROMS', { json: { SearchTour_TOWNFROMS: [item] } });

    const error = await supplierError(adapter.listDepartures());

    expect(error.code).toBe('unknown');
    expect(error.detail).toContain(`SearchTour_TOWNFROMS${path}`);
  });

  it('fails with unknown when the list is not a list', async () => {
    fake.reply('SearchTour_TOWNFROMS', { json: { SearchTour_TOWNFROMS: { items: [] } } });

    const error = await supplierError(adapter.listDepartures());

    expect(error.code).toBe('unknown');
    expect(error.detail).toMatch(/^unexpected answer at SearchTour_TOWNFROMS: /);
  });

  it('passes the supplier errors through: a refused token is auth', async () => {
    const refused = new SamoAdapter(
      new SamoTransport({
        supplierCode: 'kompas',
        credentials: { baseUrl: fake.baseUrl, token: new Secret('fake-other-token') },
        logger: silent,
      }),
    );

    const error = await supplierError(refused.listDepartures());

    expect(error).toMatchObject({ code: 'auth', action: 'SearchTour_TOWNFROMS', httpStatus: 403 });
  });

  it('stops when the caller cancels a request in flight', async () => {
    fake.reply('SearchTour_TOWNFROMS', { delayMs: 1_000 });
    const controller = new AbortController();
    const reason = new Error('cancelled by the caller');
    setTimeout(() => controller.abort(reason), 50);
    const started = performance.now();

    await expect(adapter.listDepartures({ signal: controller.signal })).rejects.toBe(reason);
    expect(performance.now() - started).toBeLessThan(800);
    expect(fake.requests).toHaveLength(1);
  });
});
```

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `pnpm test`

Expected: FAIL. `samo-reference.spec.ts` — все 26 тестов: схем и `unreadableRowsAllowed` ещё нет среди экспортов адаптера (`TypeError: Cannot read properties of undefined (reading 'parse')`, `… (reading 'safeParse')`, `… (reading '_zod')`, `TypeError: unreadableRowsAllowed is not a function`); `samo-adapter-reference.int-spec.ts` — все 20: методов ещё нет (`TypeError: adapter.listCountries is not a function` и то же для `listResorts`, `listMeals`, `listHotels`, `quick.listHotels`), `listDepartures` пока отдаёт `no_results` ошибкой (`SupplierError: supplier request SearchTour_TOWNFROMS failed: no_results (SAMO error 2; HTTP 200; no data)`), а отрицательный id города пока принимается (`AssertionError: expected undefined to be an instance of SupplierError`); в `samo-adapter.int-spec.ts` — проверка возможностей (`expected [ 'reference' ] to deeply equal [ 'reference', 'hotels' ]`). Строки `Test Files  3 failed | 54 passed (57)` и `Tests  47 failed | 758 passed (805)`.

- [ ] **Step 3: Написать контракт и адаптер**

Замените содержимое `apps/api/src/suppliers/samo/samo-transport.ts` целиком на:

```ts
import type { ReadableStreamReadResult } from 'node:stream/web';
import type * as z from 'zod';
import type { SupplierCredentials } from '../../config/config.js';
import { ConcurrencyLimit } from '../concurrency-limit.js';
import { sanitizeDetail, SupplierError, type SupplierErrorCode } from '../supplier-error.js';
import {
  httpStatusKind,
  isSamoAuthText,
  networkErrorCode,
  networkErrorKind,
  readSamoError,
  samoAuthDetail,
  samoReportKind,
} from './samo-errors.js';

/**
 * Starting values (stage 2 plan, sections 7–8): a reference answer or a page of prices comes well
 * within 15 s; two requests at a time is the conservative share of a supplier whose limits are not
 * published; a whole directory's hotels (`SearchTour_HOTELS`, no paging) can run to megabytes, so
 * the cap is generous and only stops a runaway answer. Part 3 makes them settings.
 */
export const SAMO_TRANSPORT_DEFAULTS = Object.freeze({
  timeoutMs: 15_000,
  maxConcurrency: 2,
  maxResponseBytes: 32 * 1024 * 1024,
});

/** Where the transport writes its one line per request. PinoLogger fits it. */
export interface SupplierLogger {
  debug(fields: Record<string, unknown>, message: string): void;
  warn(fields: Record<string, unknown>, message: string): void;
}

export interface SamoTransportOptions {
  /** The supplier's code (`kompas`): it names the supplier in log lines. */
  supplierCode: string;
  credentials: SupplierCredentials;
  logger: SupplierLogger;
  /** Time for one call, waiting for a free slot included. */
  timeoutMs?: number;
  /** Requests to this supplier at a time, per process. */
  maxConcurrency?: number;
  /** Longest answer read, in bytes; a longer one is cut off and fails. */
  maxResponseBytes?: number;
}

/** Method parameters; values are sent as given, so dates and flags arrive already encoded. */
export type SamoParams = Readonly<Record<string, string | number>>;

export interface SamoCallOptions {
  /** Cancels the call; a cancelled call rejects with this signal's reason. */
  signal?: AbortSignal;
  /**
   * Time for this call instead of the transport's: a method known to answer slowly (a whole
   * directory of hotels, no paging) gets more. The wait for a free slot still counts.
   */
  timeoutMs?: number;
}

/**
 * Parameters a method parameter cannot be: the ones the transport sets itself, and `callback` and
 * `error`, which would turn the answer into JSONP (reference, section 1).
 */
const RESERVED_PARAMS = new Set([
  'samo_action',
  'version',
  'oauth_token',
  'type',
  'action',
  'callback',
  'error',
]);

/**
 * The shape of a method parameter name (`TOWNFROMINC`, `CHECKIN_BEG`). PHP turns `.` and spaces
 * in a name into `_`, so `oauth.token` would arrive as `oauth_token`: any other name is refused.
 */
const PARAM_NAME = /^[A-Za-z][A-Za-z0-9_]*$/;

/**
 * One supplier's SAMO Online API: builds the request, enforces the time limit, the answer size and
 * the number of requests at a time, checks the value under the method's name against the caller's
 * schema, and turns every failure into a SupplierError. One log line per call tells how it ended.
 *
 * The request URL holds the token, so it is never logged and never put into an error; errors of
 * `fetch` are reduced to their code. Connections are reused by Node's global HTTP agent, which
 * keeps a pool per origin, so each supplier has its own.
 */
export class SamoTransport {
  readonly supplierCode: string;
  readonly #credentials: SupplierCredentials;
  readonly #logger: SupplierLogger;
  readonly #timeoutMs: number;
  readonly #maxResponseBytes: number;
  readonly #limit: ConcurrencyLimit;

  constructor(options: SamoTransportOptions) {
    this.supplierCode = options.supplierCode;
    this.#credentials = options.credentials;
    this.#logger = options.logger;
    this.#timeoutMs = options.timeoutMs ?? SAMO_TRANSPORT_DEFAULTS.timeoutMs;
    this.#maxResponseBytes = options.maxResponseBytes ?? SAMO_TRANSPORT_DEFAULTS.maxResponseBytes;
    this.#limit = new ConcurrencyLimit(
      options.maxConcurrency ?? SAMO_TRANSPORT_DEFAULTS.maxConcurrency,
    );
  }

  /**
   * Calls `action` and returns the value under its name as `schema` reads it. A value the schema
   * rejects is `unknown`, with the path of the first problem and without the value itself.
   */
  async call<S extends z.ZodType>(
    action: string,
    schema: S,
    params: SamoParams = {},
    options: SamoCallOptions = {},
  ): Promise<z.output<S>> {
    const started = performance.now();
    // Started before the wait for a slot: waiting counts against the time limit.
    const timeoutMs = options.timeoutMs ?? this.#timeoutMs;
    const deadline = AbortSignal.timeout(timeoutMs);
    const signal = options.signal ? AbortSignal.any([options.signal, deadline]) : deadline;
    const fields = () => ({
      supplier: this.supplierCode,
      action,
      // Names only: values can be personal (tourists' ages) and are never logged.
      params: Object.keys(params),
      durationMs: Math.round(performance.now() - started),
    });
    try {
      // Built (and its parameter names checked) before the wait: a bad name fails at once.
      const url = this.#url(action, params);
      const value = await this.#limit.run(() => this.#request(url, action, signal), signal);
      const parsed = schema.safeParse(value);
      if (!parsed.success) throw this.#unexpected(action, parsed.error);
      this.#logger.debug({ ...fields(), outcome: 'ok' }, 'supplier request');
      return parsed.data;
    } catch (error) {
      if (options.signal?.aborted) {
        this.#logger.debug({ ...fields(), outcome: 'cancelled' }, 'supplier request cancelled');
        throw options.signal.reason;
      }
      const failure = this.#toSupplierError(
        action,
        error,
        deadline.aborted ? timeoutMs : undefined,
      );
      this.#logger.warn(
        {
          ...fields(),
          outcome: 'failed',
          code: failure.code,
          samoCode: failure.samoCode,
          httpStatus: failure.httpStatus,
          detail: failure.detail,
        },
        'supplier request failed',
      );
      throw failure;
    }
  }

  async #request(url: string, action: string, signal: AbortSignal): Promise<unknown> {
    const response = await fetch(url, {
      headers: { accept: 'application/json' },
      // A redirect would carry the token to wherever it points: it is a failure instead.
      redirect: 'manual',
      signal,
    });
    const status = response.status;
    if (status >= 300 && status < 400) {
      await response.body?.cancel();
      throw this.#fail(action, {
        code: 'unknown',
        httpStatus: status,
        detail: 'the supplier redirects the request; check its base URL',
      });
    }
    const text = await this.#readText(action, response);
    let body: unknown;
    try {
      body = JSON.parse(text);
    } catch {
      // A plain-text access error is still an access error. The body itself never becomes the
      // detail (it can echo the token in any encoding): only the documented text it contains.
      const auth = isSamoAuthText(text);
      throw this.#fail(action, {
        code: auth ? 'auth' : notJsonKind(status),
        httpStatus: status,
        detail: auth ? samoAuthDetail(text) : 'the answer is not JSON',
      });
    }
    const report = readSamoError(action, body);
    if (report) {
      const code = samoReportKind(report, status);
      throw this.#fail(action, {
        code,
        samoCode: report.samoCode,
        httpStatus: status,
        // An access refusal keeps only its documented text, as from a plain-text body: the
        // supplier's own words could repeat the token.
        detail: code === 'auth' ? samoAuthDetail(report.message) : report.message,
      });
    }
    if (status < 200 || status >= 300) {
      throw this.#fail(action, { code: httpStatusKind(status), httpStatus: status });
    }
    if (typeof body !== 'object' || body === null || !Object.hasOwn(body, action)) {
      throw this.#fail(action, {
        code: 'unknown',
        httpStatus: status,
        detail: `the answer has no ${action}`,
      });
    }
    return (body as Record<string, unknown>)[action];
  }

  #url(action: string, params: SamoParams): string {
    const query = new URLSearchParams({
      samo_action: 'api',
      version: '1.0',
      oauth_token: this.#credentials.token.reveal(),
      type: 'json',
      action,
    });
    for (const [name, value] of Object.entries(params)) {
      if (RESERVED_PARAMS.has(name) || !PARAM_NAME.test(name)) {
        throw new SupplierError({
          code: 'bad_request',
          action,
          detail: `${name} cannot be a method parameter`,
        });
      }
      query.append(name, String(value));
    }
    return `${this.#credentials.baseUrl}/export/default.php?${query.toString()}`;
  }

  /**
   * The body as UTF-8 text, refusing (and abandoning) one longer than the cap. Decoded as it
   * arrives, so the bytes are not held next to the text; bytes that are not UTF-8 fail rather than
   * turn into `�` in the catalog.
   */
  async #readText(action: string, response: Response): Promise<string> {
    const tooLarge = () =>
      this.#fail(action, {
        code: 'unknown',
        httpStatus: response.status,
        detail: `the answer is larger than ${this.#maxResponseBytes} bytes`,
      });
    const declared = Number(response.headers.get('content-length'));
    if (Number.isFinite(declared) && declared > this.#maxResponseBytes) {
      await response.body?.cancel();
      throw tooLarge();
    }
    if (!response.body) return '';
    const reader = response.body.getReader();
    const decoder = new TextDecoder('utf-8', { fatal: true });
    const parts: string[] = [];
    let received = 0;
    try {
      for (;;) {
        // Node types the body of a global Response loosely; its chunks are bytes.
        const { done, value } = (await reader.read()) as ReadableStreamReadResult<Uint8Array>;
        if (done) break;
        received += value.byteLength;
        if (received > this.#maxResponseBytes) {
          await reader.cancel();
          throw tooLarge();
        }
        parts.push(decoder.decode(value, { stream: true }));
      }
      parts.push(decoder.decode());
    } catch (error) {
      // TextDecoder reports bytes that are not UTF-8 with a TypeError of this code.
      if ((error as { code?: unknown }).code !== 'ERR_ENCODING_INVALID_ENCODED_DATA') throw error;
      await reader.cancel();
      throw this.#fail(action, {
        code: 'unknown',
        httpStatus: response.status,
        detail: 'the answer is not UTF-8',
      });
    }
    return parts.join('');
  }

  #fail(
    action: string,
    failure: { code: SupplierErrorCode; samoCode?: number; httpStatus?: number; detail?: string },
  ): SupplierError {
    return new SupplierError({
      ...failure,
      action,
      detail:
        failure.detail === undefined
          ? undefined
          : sanitizeDetail(failure.detail, [this.#credentials.token.reveal()]),
    });
  }

  /** The first problem the schema found, by its path; the values of the answer stay out. */
  #unexpected(action: string, error: z.ZodError): SupplierError {
    const [first] = error.issues;
    const more = error.issues.length > 1 ? ` (and ${error.issues.length - 1} more)` : '';
    return this.#fail(action, {
      code: 'unknown',
      detail: `unexpected answer at ${action}${pathText(first?.path ?? [])}: ${first?.message ?? 'invalid'}${more}`,
    });
  }

  /** `timedOutAfterMs`: the call's time limit, when it ran out. */
  #toSupplierError(
    action: string,
    error: unknown,
    timedOutAfterMs: number | undefined,
  ): SupplierError {
    if (error instanceof SupplierError) return error;
    if (timedOutAfterMs !== undefined) {
      return this.#fail(action, {
        code: 'timeout',
        detail: `no complete answer within ${timedOutAfterMs} ms`,
      });
    }
    if (!isFetchFailure(error)) {
      // A bug on our side (a schema that throws, say) must not pass for a supplier outage, even
      // when it carries a Node error code (ERR_INVALID_ARG_TYPE). The error itself stays out:
      // what it holds is not known.
      return this.#fail(action, { code: 'unknown', detail: 'internal error' });
    }
    // Only now is a code in the cause chain the network's: ECONNREFUSED, UND_ERR_SOCKET, …
    const code = networkErrorCode(error);
    return this.#fail(action, {
      code: networkErrorKind(code),
      detail: code === undefined ? 'network failure' : `network failure ${code}`,
    });
  }
}

/** A body that is not JSON: a proxy's error page (5xx) or something we cannot read at all. */
function notJsonKind(status: number): SupplierErrorCode {
  return status >= 200 && status < 300 ? 'unknown' : httpStatusKind(status);
}

/**
 * How `fetch` reports a failed connection or a body cut off, when no code comes with it. Node's
 * fetch (undici) gives these TypeErrors no code or class of their own: the message is the only
 * signal.
 */
function isFetchFailure(error: unknown): boolean {
  return (
    error instanceof TypeError &&
    (error.message === 'fetch failed' || error.message === 'terminated')
  );
}

/**
 * `[1].id` for the path `[1, 'id']`. A key that does not look like a field name (a key of a
 * dictionary in the answer, such as a hotel id or a name) is data, and shows as `.<key>`.
 */
function pathText(path: readonly PropertyKey[]): string {
  return path
    .map((key) => {
      if (typeof key === 'number') return `[${key}]`;
      return typeof key === 'string' && /^[A-Za-z_][A-Za-z0-9_]{0,39}$/.test(key)
        ? `.${key}`
        : '.<key>';
    })
    .join('');
}
```

Замените содержимое `apps/api/src/suppliers/travel-supplier.ts` целиком на:

```ts
/**
 * What a supplier adapter can do (spec, section 5). An adapter declares its capabilities; the core
 * checks the declaration before it calls. `reference`, `hotels`, `search` and `recheck` are
 * required of every adapter, so their methods are required members of TravelSupplier: parts 1 and
 * 2 have `reference` and `hotels` (hotel details, `getHotel`, come with the first hotel card),
 * part 4 adds `search` and `recheck`. `booking` is optional and no adapter of v1 has it: its
 * methods, when they come, are optional members (`createBooking?`), present only on an adapter
 * that declares `booking`.
 */
export const SUPPLIER_CAPABILITIES = [
  'reference',
  'hotels',
  'search',
  'recheck',
  'booking',
] as const;
export type SupplierCapability = (typeof SUPPLIER_CAPABILITIES)[number];

export interface SupplierCallOptions {
  /** Cancels the call: the method rejects with the signal's reason. */
  signal?: AbortSignal;
}

/**
 * Names as a supplier gives them. `name` is the one to show: Russian where the supplier has it;
 * `latinName` is the Latin one, when the supplier sends one besides the Russian.
 */
interface SupplierNames {
  name: string;
  latinName?: string;
}

/** A city tours depart from, as the supplier names and numbers it. */
export interface SupplierDeparture extends SupplierNames {
  /** The supplier's id, as text (SAMO: `TOWNFROMINC`). */
  externalId: string;
}

/** A country the supplier sells tours to from a departure city. */
export interface SupplierCountry extends SupplierNames {
  /** SAMO: `STATEINC`. */
  externalId: string;
}

/** A resort (SAMO: a town) of a country. */
export interface SupplierResort extends SupplierNames {
  /** SAMO: the town id, the search filter `TOWNS`. */
  externalId: string;
  countryExternalId: string;
}

/** A meal group (`AI`, `BB`): what a search filters meals by. */
export interface SupplierMeal extends SupplierNames {
  /** SAMO: the meal group id, the search filter `MEALS`. */
  externalId: string;
}

/** A hotel of a country: what is needed to name, place and filter it. */
export interface SupplierHotel extends SupplierNames {
  /** SAMO: the hotel id, the search filter `HOTELS` and `hotelKey` of a price. */
  externalId: string;
  /** The country it was listed under. */
  countryExternalId: string;
  resortExternalId: string;
  /** The category as the supplier writes it (`*****`, `HV-1`); absent when it has none. */
  stars?: string;
  /** The id of that category. */
  starKey?: string;
  /** The category groups it belongs to (SAMO: the search filter `STARS`); may be empty. */
  starGroupKeys: string[];
  /** Both or neither, within the ranges of the globe. */
  latitude?: number;
  longitude?: number;
}

/**
 * A large directory as read: the rows that could be read, and how many could not. A row without a
 * field we need (an id, a name, a hotel's resort) is left out rather than failing the whole
 * directory; too many such rows fail the call (`unknown`): then it is our reading that is wrong.
 */
export interface SupplierListing<T> {
  items: T[];
  /** Rows left out. */
  skipped: number;
  /** Where the first few left-out rows went wrong (`[3].townKey`), without their values. */
  problems: string[];
}

/**
 * The contract every supplier adapter implements. A method fails with a SupplierError, whose
 * `code` is one of SUPPLIER_ERROR_CODES (supplier-error.ts), except a call the caller cancelled:
 * that one rejects with the reason of the caller's signal, which need not be a SupplierError.
 * A list method answers an empty list when the supplier reports that nothing matches
 * (`no_results`). The departure cities and the countries are read strictly (a bad row fails the
 * call: they decide what the rest of the catalog is); the large directories of a country are read
 * row by row (`SupplierListing`). Later parts add methods here, one group per capability; the shape stays.
 *
 * The lists of a country take the departure city too: SAMO answers them only for a pair of
 * departure city and country (`TOWNFROMINC` and `STATEINC` are both required), so the spec's
 * `listResorts(country)` and `listMeals()` became `(departure, country)`.
 */
export interface TravelSupplier {
  readonly capabilities: ReadonlySet<SupplierCapability>;

  /** `reference`: the cities tours depart from. */
  listDepartures(options?: SupplierCallOptions): Promise<SupplierDeparture[]>;

  /** `reference`: the countries sold from a departure city (the routes). */
  listCountries(departureId: string, options?: SupplierCallOptions): Promise<SupplierCountry[]>;

  /** `reference`: the resorts of a country, as sold from a departure city. */
  listResorts(
    departureId: string,
    countryId: string,
    options?: SupplierCallOptions,
  ): Promise<SupplierListing<SupplierResort>>;

  /** `reference`: the meal groups of a country, as sold from a departure city. */
  listMeals(
    departureId: string,
    countryId: string,
    options?: SupplierCallOptions,
  ): Promise<SupplierListing<SupplierMeal>>;

  /** `hotels`: the hotels of a country, as sold from a departure city; one answer, no pages. */
  listHotels(
    departureId: string,
    countryId: string,
    options?: SupplierCallOptions,
  ): Promise<SupplierListing<SupplierHotel>>;
}
```

Замените содержимое `apps/api/src/suppliers/samo/samo-adapter.ts` целиком на:

```ts
import * as z from 'zod';
import { SupplierError } from '../supplier-error.js';
import type {
  SupplierCallOptions,
  SupplierCapability,
  SupplierCountry,
  SupplierDeparture,
  SupplierHotel,
  SupplierListing,
  SupplierMeal,
  SupplierResort,
  TravelSupplier,
} from '../travel-supplier.js';
import { samoDecimal, samoList, samoOptional } from './samo-codecs.js';
import type { SamoParams, SamoTransport } from './samo-transport.js';

/**
 * `SearchTour_HOTELS` has no pages: a large country's whole hotel directory comes in one answer
 * (reference, section 2), so it gets more time than the transport's 15 s for interactive calls.
 * The sync asks for one at a time per slot, so the wait for a slot does not eat into it.
 */
export const SAMO_HOTELS_TIMEOUT_MS = 60_000;

/**
 * Rows of a directory that may be unreadable before the whole answer counts as unreadable: one in
 * a hundred, at least one, at most 50. A few odd rows are the supplier's data; more mean that our
 * reading of the answer is wrong, and a catalog read wrongly must not be written.
 */
export function unreadableRowsAllowed(rows: number): number {
  return Math.min(50, Math.max(1, Math.floor(rows / 100)));
}

/** A SAMO id: a non-negative integer, as a number or a string of digits; kept as text. */
const samoId = z.union([z.int().nonnegative(), z.string().regex(/^\d+$/)]).transform(String);

/**
 * A field we show but do not need: absent, empty, `null` or of an unexpected form, it is simply
 * absent (a malformed category must not cost the hotel).
 */
const extra = <T extends z.ZodType>(schema: T) => samoOptional(schema).catch(undefined);

/**
 * The two names of a SAMO directory entry. By the reference (section 2: towns, hotels,
 * currencies; the JSON example of `SearchTour_TOWNFROMS`) `name` is Latin and `nameAlt` Russian
 * (`Moscow` / `Москва`); some method pages show only `name`, in Russian (`SearchTour_STATES`). So
 * the Russian `nameAlt` is shown when it is there, `name` otherwise, and `name` is kept as the
 * Latin one only next to a `nameAlt`. Part 7 confirms it on the live answers (question 18).
 */
const NAMES = {
  name: z.string().trim().min(1),
  nameAlt: extra(z.string().trim()),
};

function names(entry: { name: string; nameAlt?: string | undefined }): {
  name: string;
  latinName?: string;
} {
  return entry.nameAlt ? { name: entry.nameAlt, latinName: entry.name } : { name: entry.name };
}

/**
 * The answers of the directory methods. Only the fields we use are required; any other field is
 * let through unread (the documentation shows different field sets for one method, and SAMO adds
 * fields between versions). The field tables are in the reference, section 2.
 */

/**
 * `SearchTour_TOWNFROMS`, read strictly: the documentation shows two field sets (`nameAlt`,
 * `stateKey`, `selected` on the API page; `stateFromKey`, `stateFromName` on the method page);
 * both have `id` and `name`.
 */
export const TownFromsSchema = samoList(z.object({ id: samoId, ...NAMES }));

/** `SearchTour_STATES`, read strictly: `id` is `STATEINC`; `stateISO`, `restrict` are not used. */
export const StatesSchema = samoList(z.object({ id: samoId, ...NAMES }));

/** `SearchTour_TOWNS`, one row: `id` is the search filter `TOWNS`; regions are not used. */
export const TownSchema = z.object({ id: samoId, ...NAMES });

/** `SearchTour_MEALS`, one row: `id` is a meal GROUP, the search filter `MEALS`. */
export const MealSchema = z.object({ id: samoId, ...NAMES });

/**
 * `starGroupList`: group ids (`484`, `4,14`, one number); any separator, empty pieces dropped, and
 * anything else reads as no groups.
 */
const starGroups = z
  .unknown()
  .optional()
  .transform((value): string[] => {
    if (typeof value === 'number' && Number.isSafeInteger(value) && value >= 0)
      return [String(value)];
    if (typeof value !== 'string') return [];
    return value.split(/\D+/).filter((piece) => piece !== '');
  });

/**
 * `SearchTour_HOTELS`, one row. Required: the id, the name and the resort (`townKey`: without it
 * the hotel cannot be found by resort). The category, its id, the groups and the place are
 * optional and read leniently (a villa has no category; `<latitude/>` in the example). `www`,
 * `typeList`, `registry_*`, `selected` are not used.
 */
export const HotelSchema = z.object({
  id: samoId,
  ...NAMES,
  townKey: samoId,
  star: extra(z.string().trim()),
  starKey: extra(samoId),
  starGroupList: starGroups,
  latitude: extra(samoDecimal),
  longitude: extra(samoDecimal),
});

/** The answer of a directory read row by row: a list of anything; each row checked on its own. */
const RowsSchema = samoList(z.unknown());

/** A SAMO id passed as a request parameter: digits only (`TOWNFROMINC=2`). */
const SAMO_ID = /^\d+$/;

/**
 * The adapter for SAMO Online API, the same for every supplier on it (Kompas, Crystal Bay); a
 * supplier differs only in its transport (address, token, limits).
 */
export class SamoAdapter implements TravelSupplier {
  readonly capabilities: ReadonlySet<SupplierCapability> = new Set(['reference', 'hotels']);

  constructor(private readonly transport: SamoTransport) {}

  async listDepartures(options: SupplierCallOptions = {}): Promise<SupplierDeparture[]> {
    const towns = await this.#call('SearchTour_TOWNFROMS', TownFromsSchema, {}, options);
    return towns.map((town) => ({ externalId: town.id, ...names(town) }));
  }

  async listCountries(
    departureId: string,
    options: SupplierCallOptions = {},
  ): Promise<SupplierCountry[]> {
    const states = await this.#call(
      'SearchTour_STATES',
      StatesSchema,
      this.#params('SearchTour_STATES', { TOWNFROMINC: departureId }),
      options,
    );
    return states.map((state) => ({ externalId: state.id, ...names(state) }));
  }

  async listResorts(
    departureId: string,
    countryId: string,
    options: SupplierCallOptions = {},
  ): Promise<SupplierListing<SupplierResort>> {
    return this.#rows('SearchTour_TOWNS', TownSchema, departureId, countryId, options, (town) => ({
      externalId: town.id,
      countryExternalId: countryId,
      ...names(town),
    }));
  }

  async listMeals(
    departureId: string,
    countryId: string,
    options: SupplierCallOptions = {},
  ): Promise<SupplierListing<SupplierMeal>> {
    return this.#rows('SearchTour_MEALS', MealSchema, departureId, countryId, options, (meal) => ({
      externalId: meal.id,
      ...names(meal),
    }));
  }

  async listHotels(
    departureId: string,
    countryId: string,
    options: SupplierCallOptions = {},
  ): Promise<SupplierListing<SupplierHotel>> {
    return this.#rows(
      'SearchTour_HOTELS',
      HotelSchema,
      departureId,
      countryId,
      { ...options, timeoutMs: SAMO_HOTELS_TIMEOUT_MS },
      (hotel) => {
        const result: SupplierHotel = {
          externalId: hotel.id,
          countryExternalId: countryId,
          resortExternalId: hotel.townKey,
          ...names(hotel),
          starGroupKeys: hotel.starGroupList,
        };
        if (hotel.star) result.stars = hotel.star;
        if (hotel.starKey !== undefined) result.starKey = hotel.starKey;
        const place = coordinates(hotel.latitude, hotel.longitude);
        if (place) Object.assign(result, place);
        return result;
      },
    );
  }

  /**
   * A directory of a departure city and a country, read row by row: an unreadable row is left
   * out and counted; more than `unreadableRowsAllowed` of them fail the call with `unknown`,
   * naming where the first one went wrong (never its values).
   */
  async #rows<S extends z.ZodType, T>(
    action: string,
    row: S,
    departureId: string,
    countryId: string,
    options: SupplierCallOptions & { timeoutMs?: number },
    map: (value: z.output<S>) => T,
  ): Promise<SupplierListing<T>> {
    const params = this.#params(action, { TOWNFROMINC: departureId, STATEINC: countryId });
    const values = await this.#call(action, RowsSchema, params, options);
    const items: T[] = [];
    const problems: string[] = [];
    let skipped = 0;
    let first: z.core.$ZodIssue | undefined;
    values.forEach((value, index) => {
      const parsed = row.safeParse(value);
      if (parsed.success) {
        items.push(map(parsed.data));
        return;
      }
      skipped += 1;
      const [issue] = parsed.error.issues;
      first ??= issue;
      if (problems.length < 3) problems.push(`[${index}]${fieldPath(issue?.path ?? [])}`);
    });
    if (skipped > unreadableRowsAllowed(values.length)) {
      throw new SupplierError({
        code: 'unknown',
        action,
        detail: `unexpected answer at ${action}${problems[0] ?? ''}: ${first?.message ?? 'invalid'} (${skipped} of ${values.length} rows unreadable)`,
      });
    }
    return { items, skipped, problems };
  }

  /**
   * A call whose "nothing matches" (`no_results`: a departure city with no countries left, a
   * country with no hotels on sale) is an empty directory, not a failure.
   */
  async #call<S extends z.ZodType<unknown[]>>(
    action: string,
    schema: S,
    params: SamoParams,
    options: SupplierCallOptions & { timeoutMs?: number },
  ): Promise<z.output<S>> {
    try {
      return await this.transport.call(action, schema, params, options);
    } catch (error) {
      if (error instanceof SupplierError && error.code === 'no_results') return [] as z.output<S>;
      throw error;
    }
  }

  /** Ids go into the request as they are: anything but a SAMO id is refused before a request. */
  #params(action: string, params: Record<string, string>): SamoParams {
    for (const [name, value] of Object.entries(params)) {
      if (!SAMO_ID.test(value)) {
        throw new SupplierError({
          code: 'bad_request',
          action,
          detail: `${name} must be a SAMO id`,
        });
      }
    }
    return params;
  }
}

/** `.townKey` for the path `['townKey']`; the row schemas are flat, their keys field names. */
function fieldPath(path: readonly PropertyKey[]): string {
  return path.map((key) => (typeof key === 'number' ? `[${key}]` : `.${String(key)}`)).join('');
}

/**
 * A hotel's place on the map: both coordinates within the globe's ranges. `0, 0` (a point in the
 * ocean) is how a missing place is often filled in, and one coordinate without the other places
 * nothing: both mean "no place", not a failed sync.
 */
function coordinates(
  latitude: number | undefined,
  longitude: number | undefined,
): { latitude: number; longitude: number } | undefined {
  if (latitude === undefined || longitude === undefined) return undefined;
  if (Math.abs(latitude) > 90 || Math.abs(longitude) > 180) return undefined;
  if (latitude === 0 && longitude === 0) return undefined;
  return { latitude, longitude };
}
```

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `pnpm test`

Expected: PASS. `Test Files  57 passed (57)` и `Tests  805 passed (805)`.

- [ ] **Step 5: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Tests  805 passed (805)`.

- [ ] **Step 6: Коммит**

```bash
git add apps/api/src/suppliers apps/api/test
git commit -m "feat(catalog): the SAMO adapter lists countries, resorts, meals and hotels" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Run: `git status --short`

Expected: пустой вывод.

### Task 4: Запись каталога

`CatalogStore`: пачечная запись каждой таблицы каталога, при которой неизменная строка не переписывается, а выключенная включается; конец полной синхронизации (отключение невиданного с удержанием резкого сокращения и запись успеха в одной транзакции); прежний итог синхронизации; начало попытки и запись сбоя.

**Files:**
- Create: `apps/api/src/catalog/catalog-store.ts`
- Create: `apps/api/test/support/statement-counter.ts`
- Test: `apps/api/test/catalog-store.int-spec.ts`

**Interfaces:**
- Consumes (Task 1): таблицы каталога, `suppliers.lastSync*`, `CatalogCounts`, `CatalogSyncSummary`, `CatalogSyncOutcome`; (Task 3): `SupplierDeparture`, `SupplierCountry`, `SupplierResort`, `SupplierMeal`, `SupplierHotel`; (этап 1): `Db`, `withTransaction`, `InjectDb`, `DATABASE_POOL`.
- Produces: `CATALOG_WRITE_BATCH` (1 000), `CatalogRoute` (`departureExternalId`, `countryExternalId`), `CatalogSeen`, `CatalogDeactivated`, `CATALOG_SHRINK_MIN_ROWS` (20), `CATALOG_SHRINK_SHARE` (0,3), `CatalogFinishInput` (`counts`, `skipped`, `heldBefore: { countries, departures }`, `holdAll?` — причина удержать всё), `CatalogFinish` (`deactivated`, `summary`); `CatalogStore(db, pool)` с `startAttempt(supplierId)`, `previousSummary(supplierId) → CatalogSyncSummary | undefined`, `writeDepartures`, `writeCountries`, `writeRoutes`, `writeResorts`, `writeMeals`, `writeHotels` (`(supplierId, rows) → число вставленных, изменённых или включённых строк`), `finish(supplierId, seen, input) → CatalogFinish`, `recordFailure(supplierId, outcome, error)`; текст `last_sync_error` удержания: `kept <N> hotels and <M> resorts of countries <ids> active` и/или `kept <K> routes of departure cities <ids> active`, затем `: the supplier listed far fewer than before; …`; тестовый `recordStatements(pool) → StatementLog` (`statements`, `reset()`).

- [ ] **Step 1: Написать падающий тест**

Создайте `apps/api/test/support/statement-counter.ts`:

```ts
import type pg from 'pg';

/** The SQL statements a pool's connections ran, in order (text only, never the parameters). */
export interface StatementLog {
  readonly statements: string[];
  /** Forgets what was recorded so far. */
  reset(): void;
}

/**
 * Records every statement the pool's connections send, including those of transactions (which
 * run on a checked-out client, not through `pool.query`). Install it before the pool opens its
 * first connection.
 */
export function recordStatements(pool: pg.Pool): StatementLog {
  const statements: string[] = [];
  pool.on('connect', (client) => {
    const query = client.query.bind(client) as (...args: unknown[]) => unknown;
    (client as { query: unknown }).query = (...args: unknown[]) => {
      const [first] = args;
      const text =
        typeof first === 'string' ? first : (first as { text?: unknown } | undefined)?.text;
      if (typeof text === 'string') statements.push(text);
      return query(...args);
    };
  });
  return {
    statements,
    reset: () => {
      statements.length = 0;
    },
  };
}
```

Создайте `apps/api/test/catalog-store.int-spec.ts`:

```ts
import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, inject, it } from 'vitest';
import {
  CATALOG_SHRINK_MIN_ROWS,
  CATALOG_WRITE_BATCH,
  type CatalogSeen,
  CatalogStore,
} from '../src/catalog/catalog-store.js';
import { loadConfig } from '../src/config/config.js';
import { createDb, createPool, type Db } from '../src/db/client.js';
import {
  supplierCountries,
  supplierDepartures,
  supplierHotels,
  supplierMeals,
  supplierResorts,
  supplierRoutes,
  suppliers,
} from '../src/db/schema.js';
import type { SupplierHotel } from '../src/suppliers/travel-supplier.js';
import { recordStatements, type StatementLog } from './support/statement-counter.js';

const TEST_CODES = ['test-store'];

const hotel = (id: string, overrides: Partial<SupplierHotel> = {}): SupplierHotel => ({
  externalId: id,
  countryExternalId: '6',
  resortExternalId: '5',
  name: `Отель ${id}`,
  latinName: `Hotel ${id}`,
  stars: '****',
  starKey: '4',
  starGroupKeys: ['4'],
  latitude: 36.5,
  longitude: 30.5,
  ...overrides,
});

const NOTHING_SKIPPED = { resorts: 0, meals: 0, hotels: 0 };
const NOTHING_HELD_BEFORE = { countries: [], departures: [] };

/** Inserts are what the batching is about; everything else (BEGIN, the sync state) is not. */
const inserts = (log: StatementLog) =>
  log.statements.filter((statement) => statement.startsWith('insert into'));

describe('CatalogStore', () => {
  let pool: pg.Pool;
  let db: Db;
  let log: StatementLog;
  let store: CatalogStore;
  let supplierId: string;

  beforeAll(() => {
    const config = loadConfig({ DATABASE_URL: inject('databaseUrl') });
    pool = createPool(config, 'amin-test', () => undefined);
    log = recordStatements(pool);
    db = createDb(pool);
    store = new CatalogStore(db, pool);
  });

  beforeEach(async () => {
    const [row] = await db
      .insert(suppliers)
      .values({ code: 'test-store', name: 'Test Store', adapter: 'samo', envIndex: 9 })
      .returning();
    supplierId = row!.id;
    log.reset();
  });

  afterEach(async () => {
    await db.delete(suppliers).where(inArray(suppliers.code, TEST_CODES));
  });

  afterAll(async () => {
    await pool.end();
  });

  /** Each hotel row's id and transaction stamp: a rewritten row gets a new `xmin`. */
  const hotelVersions = async () =>
    (
      await db.execute<{ external_id: string; xmin: string }>(
        sql`SELECT external_id, xmin::text AS xmin FROM supplier_hotels WHERE supplier_id = ${supplierId} ORDER BY external_id`,
      )
    ).rows;

  it('writes the hotels of a large country in batches, never a statement per row', async () => {
    const rows = Array.from({ length: 2_500 }, (_, index) => hotel(String(index + 1)));

    const written = await store.writeHotels(supplierId, rows);

    expect(written).toBe(2_500);
    expect(inserts(log)).toHaveLength(Math.ceil(2_500 / CATALOG_WRITE_BATCH));
    const [count] = (
      await db.execute<{ count: string }>(
        sql`SELECT count(*) FROM supplier_hotels WHERE supplier_id = ${supplierId}`,
      )
    ).rows;
    expect(count?.count).toBe('2500');
  });

  it('keeps every field of a hotel, absent ones as null', async () => {
    await store.writeHotels(supplierId, [
      hotel('1'),
      {
        externalId: '2',
        countryExternalId: '6',
        resortExternalId: '7',
        name: 'Вилла',
        starGroupKeys: [],
      },
    ]);

    const rows = await db
      .select()
      .from(supplierHotels)
      .where(eq(supplierHotels.supplierId, supplierId))
      .orderBy(asc(supplierHotels.externalId));
    expect(rows).toMatchObject([
      {
        externalId: '1',
        countryExternalId: '6',
        resortExternalId: '5',
        name: 'Отель 1',
        latinName: 'Hotel 1',
        stars: '****',
        starKey: '4',
        starGroupKeys: ['4'],
        latitude: 36.5,
        longitude: 30.5,
        active: true,
      },
      {
        externalId: '2',
        resortExternalId: '7',
        name: 'Вилла',
        latinName: null,
        stars: null,
        starKey: null,
        starGroupKeys: [],
        latitude: null,
        longitude: null,
        active: true,
      },
    ]);
  });

  it('rewrites nothing when the same catalog comes again', async () => {
    const rows = Array.from({ length: 1_200 }, (_, index) => hotel(String(index + 1)));
    await store.writeHotels(supplierId, rows);
    const before = await hotelVersions();

    const written = await store.writeHotels(supplierId, rows);

    expect(written).toBe(0);
    expect(await hotelVersions()).toEqual(before);
  });

  it('rewrites only the rows that changed, and moves their updated_at', async () => {
    // Written a minute ago (the trigger would set any later update of updated_at to now()).
    const earlier = new Date(Date.now() - 60_000);
    await db.insert(supplierHotels).values(
      ['1', '2', '3'].map((id) => ({
        ...hotel(id),
        supplierId,
        createdAt: earlier,
        updatedAt: earlier,
      })),
    );

    const written = await store.writeHotels(supplierId, [
      hotel('1'),
      hotel('2', { stars: '*****', starGroupKeys: ['5', '484'] }),
      hotel('3', { latitude: undefined, longitude: undefined }),
    ]);

    expect(written).toBe(2);
    const rows = await db
      .select()
      .from(supplierHotels)
      .where(eq(supplierHotels.supplierId, supplierId))
      .orderBy(asc(supplierHotels.externalId));
    expect(rows.map((row) => row.updatedAt.getTime() > earlier.getTime() + 30_000)).toEqual([
      false,
      true,
      true,
    ]);
    expect(rows[1]).toMatchObject({ stars: '*****', starGroupKeys: ['5', '484'] });
    expect(rows[2]).toMatchObject({ latitude: null, longitude: null });
  });

  it('writes departures, countries, routes, resorts and meals with the same rule', async () => {
    expect(
      await store.writeDepartures(supplierId, [
        { externalId: '2', name: 'Москва', latinName: 'Moscow' },
      ]),
    ).toBe(1);
    expect(await store.writeCountries(supplierId, [{ externalId: '6', name: 'Турция' }])).toBe(1);
    expect(
      await store.writeRoutes(supplierId, [{ departureExternalId: '2', countryExternalId: '6' }]),
    ).toBe(1);
    expect(
      await store.writeResorts(supplierId, [
        { externalId: '5', countryExternalId: '6', name: 'Анталия', latinName: 'Antalya' },
      ]),
    ).toBe(1);
    expect(
      await store.writeMeals(supplierId, [{ externalId: '2', name: 'BB', latinName: 'BB' }]),
    ).toBe(1);

    // The same again: nothing to write.
    expect(
      await store.writeDepartures(supplierId, [
        { externalId: '2', name: 'Москва', latinName: 'Moscow' },
      ]),
    ).toBe(0);
    expect(
      await store.writeRoutes(supplierId, [{ departureExternalId: '2', countryExternalId: '6' }]),
    ).toBe(0);
    // A changed name: written.
    expect(
      await store.writeCountries(supplierId, [{ externalId: '6', name: 'Турция (Анталья)' }]),
    ).toBe(1);

    const [departure] = await db
      .select()
      .from(supplierDepartures)
      .where(eq(supplierDepartures.supplierId, supplierId));
    expect(departure).toMatchObject({
      externalId: '2',
      name: 'Москва',
      latinName: 'Moscow',
      active: true,
    });
    const [resort] = await db
      .select()
      .from(supplierResorts)
      .where(eq(supplierResorts.supplierId, supplierId));
    expect(resort).toMatchObject({ externalId: '5', countryExternalId: '6', name: 'Анталия' });
  });

  it('writes nothing for an empty list', async () => {
    expect(await store.writeHotels(supplierId, [])).toBe(0);
    expect(inserts(log)).toEqual([]);
  });

  describe('the end of a complete sync', () => {
    const seen: CatalogSeen = {
      departures: ['2'],
      countries: ['6'],
      routes: [{ departureExternalId: '2', countryExternalId: '6' }],
      resorts: ['5'],
      meals: ['2'],
      hotels: ['1'],
    };
    const counts = { departures: 1, countries: 1, routes: 1, resorts: 1, meals: 1, hotels: 1 };
    const input = { counts, skipped: NOTHING_SKIPPED, heldBefore: NOTHING_HELD_BEFORE };

    beforeEach(async () => {
      await store.writeDepartures(supplierId, [
        { externalId: '2', name: 'Москва' },
        { externalId: '16', name: 'Санкт-Петербург' },
      ]);
      await store.writeCountries(supplierId, [
        { externalId: '6', name: 'Турция' },
        { externalId: '1867', name: 'Таиланд' },
      ]);
      await store.writeRoutes(supplierId, [
        { departureExternalId: '2', countryExternalId: '6' },
        { departureExternalId: '2', countryExternalId: '1867' },
        { departureExternalId: '16', countryExternalId: '6' },
      ]);
      await store.writeResorts(supplierId, [
        { externalId: '5', countryExternalId: '6', name: 'Анталия' },
        { externalId: '6', countryExternalId: '6', name: 'Кемер' },
      ]);
      await store.writeMeals(supplierId, [
        { externalId: '2', name: 'BB' },
        { externalId: '126', name: 'AI' },
      ]);
      await store.writeHotels(supplierId, [hotel('1'), hotel('2')]);
    });

    const activeIds = async (table: typeof supplierHotels | typeof supplierMeals) =>
      (
        await db
          .select({ externalId: table.externalId })
          .from(table)
          .where(and(eq(table.supplierId, supplierId), eq(table.active, true)))
          .orderBy(asc(table.externalId))
      ).map((row) => row.externalId);

    it('switches off every row it did not see, in every table, and deletes none', async () => {
      const { deactivated } = await store.finish(supplierId, seen, input);

      expect(deactivated).toEqual({
        departures: 1,
        countries: 1,
        routes: 2,
        resorts: 1,
        meals: 1,
        hotels: 1,
      });
      expect(await activeIds(supplierHotels)).toEqual(['1']);
      expect(await activeIds(supplierMeals)).toEqual(['2']);
      const routes = await db
        .select()
        .from(supplierRoutes)
        .where(eq(supplierRoutes.supplierId, supplierId))
        .orderBy(asc(supplierRoutes.departureExternalId), asc(supplierRoutes.countryExternalId));
      expect(
        routes.map((route) => [route.departureExternalId, route.countryExternalId, route.active]),
      ).toEqual([
        ['16', '6', false],
        ['2', '1867', false],
        ['2', '6', true],
      ]);
      const [allHotels] = (
        await db.execute<{ count: string }>(
          sql`SELECT count(*) FROM supplier_hotels WHERE supplier_id = ${supplierId}`,
        )
      ).rows;
      expect(allHotels?.count).toBe('2');
      const [country] = await db
        .select()
        .from(supplierCountries)
        .where(
          and(
            eq(supplierCountries.supplierId, supplierId),
            eq(supplierCountries.externalId, '1867'),
          ),
        );
      expect(country?.active).toBe(false);
    });

    it('records the success with its counts on the supplier', async () => {
      const before = new Date(Date.now() - 1_000);

      await store.finish(supplierId, seen, input);

      const [row] = await db.select().from(suppliers).where(eq(suppliers.id, supplierId));
      expect(row).toMatchObject({
        lastSyncOutcome: 'ok',
        lastSyncError: null,
        lastSyncCounts: {
          ...counts,
          skipped: NOTHING_SKIPPED,
          held: {
            all: false,
            countries: [],
            departures: [],
            routes: 0,
            resorts: 0,
            hotels: 0,
          },
        },
      });
      expect(await store.previousSummary(supplierId)).toEqual(row!.lastSyncCounts);
      expect(row!.lastSyncAt!.getTime()).toBeGreaterThan(before.getTime());
    });

    it('switches a row back on when a later sync sees it again', async () => {
      await store.finish(supplierId, seen, input);

      const written = await store.writeHotels(supplierId, [hotel('2')]);

      expect(written).toBe(1);
      expect(await activeIds(supplierHotels)).toEqual(['1', '2']);
    });

    it('leaves the rows of other suppliers alone', async () => {
      const [other] = await db
        .insert(suppliers)
        .values({ code: 'test-store-other', name: 'Other', adapter: 'samo', envIndex: 8 })
        .returning();
      try {
        await store.writeHotels(other!.id, [hotel('2')]);

        await store.finish(supplierId, seen, input);

        const [row] = await db
          .select()
          .from(supplierHotels)
          .where(eq(supplierHotels.supplierId, other!.id));
        expect(row?.active).toBe(true);
      } finally {
        await db.delete(suppliers).where(eq(suppliers.id, other!.id));
      }
    });
  });

  describe('a shrink too sharp to trust', () => {
    /** Country 6 (still sold) and country 7 (no longer sold), 40 hotels each, in one resort. */
    const forty = (country: string) =>
      Array.from({ length: 40 }, (_, index) =>
        hotel(`${country}${index}`, {
          countryExternalId: country,
          resortExternalId: `${country}0`,
        }),
      );
    const counts = { departures: 1, countries: 1, routes: 1, resorts: 0, meals: 0, hotels: 0 };
    const seenWith = (hotels: string[]): CatalogSeen => ({
      departures: [],
      countries: ['6'],
      routes: [],
      resorts: [],
      meals: [],
      hotels,
    });

    beforeEach(async () => {
      await store.writeHotels(supplierId, [...forty('6'), ...forty('7')]);
    });

    const activeOf = async (country: string) =>
      (
        await db
          .select({ externalId: supplierHotels.externalId })
          .from(supplierHotels)
          .where(
            and(
              eq(supplierHotels.supplierId, supplierId),
              eq(supplierHotels.countryExternalId, country),
              eq(supplierHotels.active, true),
            ),
          )
      ).length;

    it('keeps a still-sold country whose hotels all vanished, and records it', async () => {
      const { deactivated, summary } = await store.finish(supplierId, seenWith([]), {
        counts,
        skipped: NOTHING_SKIPPED,
        heldBefore: NOTHING_HELD_BEFORE,
      });

      expect(await activeOf('6')).toBe(40);
      // Country 7 is no longer sold at all: a whole country going is believable.
      expect(await activeOf('7')).toBe(0);
      expect(deactivated.hotels).toBe(40);
      expect(summary.held).toEqual({
        all: false,
        countries: ['6'],
        departures: [],
        routes: 0,
        resorts: 0,
        hotels: 40,
      });
      const [row] = await db.select().from(suppliers).where(eq(suppliers.id, supplierId));
      expect(row).toMatchObject({
        lastSyncOutcome: 'ok',
        lastSyncError:
          'kept 40 hotels and 0 resorts of countries 6 active: the supplier listed far fewer than before; the next sync takes it as real if it repeats',
      });
    });

    it('takes the shrink as real when the previous sync held the same country', async () => {
      await store.finish(supplierId, seenWith([]), {
        counts,
        skipped: NOTHING_SKIPPED,
        heldBefore: { countries: ['6'], departures: [] },
      });

      expect(await activeOf('6')).toBe(0);
    });

    it('switches off a loss below the threshold at once', async () => {
      const kept = forty('6')
        .slice(CATALOG_SHRINK_MIN_ROWS)
        .map((row) => row.externalId);

      const { summary } = await store.finish(supplierId, seenWith(kept), {
        counts,
        skipped: NOTHING_SKIPPED,
        heldBefore: NOTHING_HELD_BEFORE,
      });

      expect(await activeOf('6')).toBe(40 - CATALOG_SHRINK_MIN_ROWS);
      expect(summary.held.countries).toEqual([]);
    });

    it('keeps the whole catalog when told to, with the reason', async () => {
      const { deactivated, summary } = await store.finish(supplierId, seenWith([]), {
        counts,
        skipped: NOTHING_SKIPPED,
        heldBefore: NOTHING_HELD_BEFORE,
        holdAll: 'kept the whole catalog active: test',
      });

      expect(await activeOf('6')).toBe(40);
      expect(await activeOf('7')).toBe(40);
      expect(Object.values(deactivated)).toEqual([0, 0, 0, 0, 0, 0]);
      expect(summary.held.all).toBe(true);
      const [row] = await db.select().from(suppliers).where(eq(suppliers.id, supplierId));
      expect(row?.lastSyncError).toBe('kept the whole catalog active: test');
    });
  });

  describe('the routes of a departure city still listed', () => {
    const counts = { departures: 2, countries: 3, routes: 3, resorts: 0, meals: 0, hotels: 0 };
    const routes = (departure: string) =>
      ['100', '101', '102'].map((country) => ({
        departureExternalId: departure,
        countryExternalId: country,
      }));
    /** City 2 is still listed but sold nothing this time; city 1 sold all three countries. */
    const seen: CatalogSeen = {
      departures: ['1', '2'],
      countries: ['100', '101', '102'],
      routes: routes('1'),
      resorts: [],
      meals: [],
      hotels: [],
    };

    beforeEach(async () => {
      await store.writeRoutes(supplierId, [...routes('1'), ...routes('2')]);
    });

    const activeRoutes = async (departure: string) =>
      (
        await db
          .select({ id: supplierRoutes.id })
          .from(supplierRoutes)
          .where(
            and(
              eq(supplierRoutes.supplierId, supplierId),
              eq(supplierRoutes.departureExternalId, departure),
              eq(supplierRoutes.active, true),
            ),
          )
      ).length;

    it('keeps them when the city lost more than half of them at once, and records it', async () => {
      const { deactivated, summary } = await store.finish(supplierId, seen, {
        counts,
        skipped: NOTHING_SKIPPED,
        heldBefore: NOTHING_HELD_BEFORE,
      });

      expect(await activeRoutes('2')).toBe(3);
      expect(deactivated.routes).toBe(0);
      expect(summary.held).toMatchObject({ departures: ['2'], routes: 3, countries: [] });
      const [row] = await db.select().from(suppliers).where(eq(suppliers.id, supplierId));
      expect(row?.lastSyncError).toBe(
        'kept 3 routes of departure cities 2 active: the supplier listed far fewer than before; the next sync takes it as real if it repeats',
      );
    });

    it('takes the loss as real when the previous sync held the same city', async () => {
      await store.finish(supplierId, seen, {
        counts,
        skipped: NOTHING_SKIPPED,
        heldBefore: { countries: [], departures: ['2'] },
      });

      expect(await activeRoutes('2')).toBe(0);
    });

    it('switches off a loss of half or less at once', async () => {
      await store.finish(
        supplierId,
        { ...seen, routes: [...routes('1'), ...routes('2').slice(0, 2)] },
        { counts, skipped: NOTHING_SKIPPED, heldBefore: NOTHING_HELD_BEFORE },
      );

      expect(await activeRoutes('2')).toBe(2);
    });
  });

  it('records the start of an attempt and a failure without touching the last success', async () => {
    const counts = { departures: 1, countries: 1, routes: 1, resorts: 1, meals: 1, hotels: 1 };
    await store.finish(
      supplierId,
      { departures: [], countries: [], routes: [], resorts: [], meals: [], hotels: [] },
      { counts, skipped: NOTHING_SKIPPED, heldBefore: NOTHING_HELD_BEFORE },
    );
    const [succeeded] = await db.select().from(suppliers).where(eq(suppliers.id, supplierId));

    await store.startAttempt(supplierId);
    await store.recordFailure(
      supplierId,
      'unavailable',
      'supplier request SearchTour_HOTELS failed: unavailable',
    );

    const [row] = await db.select().from(suppliers).where(eq(suppliers.id, supplierId));
    expect(row).toMatchObject({
      lastSyncAt: succeeded!.lastSyncAt,
      lastSyncCounts: succeeded!.lastSyncCounts,
      lastSyncOutcome: 'unavailable',
      lastSyncError: 'supplier request SearchTour_HOTELS failed: unavailable',
    });
    expect(row!.lastSyncAttemptAt!.getTime()).toBeGreaterThanOrEqual(
      succeeded!.lastSyncAt!.getTime(),
    );
  });
});
```

Что строка не переписана, тест видит по `xmin` — номеру транзакции, записавшей версию строки: любое обновление его меняет.

- [ ] **Step 2: Убедиться, что тест падает**

Run: `pnpm test`

Expected: FAIL. `catalog-store.int-spec.ts` не загружается: `Error: Cannot find module '../src/catalog/catalog-store.js' imported from …/apps/api/test/catalog-store.int-spec.ts`. Строки `Test Files  1 failed | 57 passed (58)` и `Tests  805 passed (805)`.

- [ ] **Step 3: Написать запись каталога**

Создайте `apps/api/src/catalog/catalog-store.ts`:

```ts
import { Inject, Injectable } from '@nestjs/common';
import { eq, type SQL, sql } from 'drizzle-orm';
import type { PgColumn, PgTable } from 'drizzle-orm/pg-core';
import type pg from 'pg';
import { type Db, withTransaction } from '../db/client.js';
import { DATABASE_POOL, InjectDb } from '../db/database.module.js';
import {
  type CatalogCounts,
  type CatalogSyncOutcome,
  type CatalogSyncSummary,
  supplierCountries,
  supplierDepartures,
  supplierHotels,
  supplierMeals,
  supplierResorts,
  supplierRoutes,
  suppliers,
} from '../db/schema.js';
import type {
  SupplierCountry,
  SupplierDeparture,
  SupplierHotel,
  SupplierMeal,
  SupplierResort,
} from '../suppliers/travel-supplier.js';

/**
 * Rows per INSERT. A hotel row is 11 parameters, so a batch stays far below PostgreSQL's 65 535
 * parameters per statement, and one statement of a thousand rows takes milliseconds: the
 * statement timeout (15 s) is never near, and a large country is a handful of statements.
 */
export const CATALOG_WRITE_BATCH = 1_000;

/** A route: a country sold from a departure city. */
export interface CatalogRoute {
  departureExternalId: string;
  countryExternalId: string;
}

/** The ids one sync saw, per table: everything else of the supplier is switched off at its end. */
export interface CatalogSeen {
  departures: readonly string[];
  countries: readonly string[];
  routes: readonly CatalogRoute[];
  resorts: readonly string[];
  meals: readonly string[];
  hotels: readonly string[];
}

/** Rows each table switched off at the end of a sync. */
export type CatalogDeactivated = CatalogCounts;

/**
 * When the resorts or hotels of a country that is still sold would lose more than this many rows
 * at once — and more than `CATALOG_SHRINK_SHARE` of the country's active rows — the loss is held
 * back for one sync: an empty or cut-off answer for one country (an operator's hiccup, `no_results`
 * for a route closed for the night) must not take a country out of search for a whole day. A real
 * shrink is seen again by the next sync, which then takes it (the country is in `heldBefore`).
 */
export const CATALOG_SHRINK_MIN_ROWS = 20;
export const CATALOG_SHRINK_SHARE = 0.3;
/*
 * The same for the routes of a departure city still listed: losing more than half of them at once
 * (an empty `SearchTour_STATES`, `no_results`, for one city) is held back for one sync too. Routes
 * are few, so there is no minimum.
 */

/** What the end of a sync needs besides the ids it saw. */
export interface CatalogFinishInput {
  counts: CatalogCounts;
  skipped: CatalogSyncSummary['skipped'];
  /**
   * Keep the whole catalog active this time, with the reason for the supplier's record: the
   * departure cities or countries fell too sharply to trust (CatalogSync decides).
   */
  holdAll?: string;
  /**
   * What the previous sync held back (its `held.countries` and `held.departures`): a shrink seen
   * twice is taken as real.
   */
  heldBefore: { countries: readonly string[]; departures: readonly string[] };
}

export interface CatalogFinish {
  deactivated: CatalogDeactivated;
  summary: CatalogSyncSummary;
}

/** A country (or departure city) whose loss of rows was held back. */
interface HeldGroup {
  group: string;
  rows: number;
}

/**
 * The upsert of one table: insert new rows; update a known row only when one of `data` differs
 * or the row was switched off. An unchanged row is not written at all — no new row version, no
 * trigger, no WAL — so a sync of an unchanged catalog writes nothing.
 */
interface UpsertSpec {
  table: PgTable;
  /** The unique key: supplier and the supplier's id (routes: departure and country). */
  target: PgColumn[];
  /** The columns the supplier's data fills, by their property name in the schema. */
  data: Record<string, PgColumn>;
}

/**
 * Writes a supplier's catalog and the state of its sync. Every write is a statement over a batch
 * of rows, never one per row, and none of them waits for a supplier: the sync calls the supplier
 * first and writes after (stage 2 plan, section 7).
 */
@Injectable()
export class CatalogStore {
  constructor(
    @InjectDb() private readonly db: Db,
    @Inject(DATABASE_POOL) private readonly pool: pg.Pool,
  ) {}

  /** A sync of the supplier starts now. */
  async startAttempt(supplierId: string): Promise<void> {
    await this.db
      .update(suppliers)
      .set({ lastSyncAttemptAt: sql`now()` })
      .where(eq(suppliers.id, supplierId));
  }

  /** Each write returns how many rows it inserted, changed or switched back on. */
  writeDepartures(supplierId: string, rows: readonly SupplierDeparture[]): Promise<number> {
    return this.#upsert(
      {
        table: supplierDepartures,
        target: [supplierDepartures.supplierId, supplierDepartures.externalId],
        data: { name: supplierDepartures.name, latinName: supplierDepartures.latinName },
      },
      rows.map((row) => ({
        supplierId,
        externalId: row.externalId,
        name: row.name,
        latinName: row.latinName ?? null,
      })),
    );
  }

  writeCountries(supplierId: string, rows: readonly SupplierCountry[]): Promise<number> {
    return this.#upsert(
      {
        table: supplierCountries,
        target: [supplierCountries.supplierId, supplierCountries.externalId],
        data: { name: supplierCountries.name, latinName: supplierCountries.latinName },
      },
      rows.map((row) => ({
        supplierId,
        externalId: row.externalId,
        name: row.name,
        latinName: row.latinName ?? null,
      })),
    );
  }

  writeRoutes(supplierId: string, rows: readonly CatalogRoute[]): Promise<number> {
    return this.#upsert(
      {
        table: supplierRoutes,
        target: [
          supplierRoutes.supplierId,
          supplierRoutes.departureExternalId,
          supplierRoutes.countryExternalId,
        ],
        data: {},
      },
      rows.map((row) => ({
        supplierId,
        departureExternalId: row.departureExternalId,
        countryExternalId: row.countryExternalId,
      })),
    );
  }

  writeResorts(supplierId: string, rows: readonly SupplierResort[]): Promise<number> {
    return this.#upsert(
      {
        table: supplierResorts,
        target: [supplierResorts.supplierId, supplierResorts.externalId],
        data: {
          countryExternalId: supplierResorts.countryExternalId,
          name: supplierResorts.name,
          latinName: supplierResorts.latinName,
        },
      },
      rows.map((row) => ({
        supplierId,
        externalId: row.externalId,
        countryExternalId: row.countryExternalId,
        name: row.name,
        latinName: row.latinName ?? null,
      })),
    );
  }

  writeMeals(supplierId: string, rows: readonly SupplierMeal[]): Promise<number> {
    return this.#upsert(
      {
        table: supplierMeals,
        target: [supplierMeals.supplierId, supplierMeals.externalId],
        data: { name: supplierMeals.name, latinName: supplierMeals.latinName },
      },
      rows.map((row) => ({
        supplierId,
        externalId: row.externalId,
        name: row.name,
        latinName: row.latinName ?? null,
      })),
    );
  }

  writeHotels(supplierId: string, rows: readonly SupplierHotel[]): Promise<number> {
    return this.#upsert(
      {
        table: supplierHotels,
        target: [supplierHotels.supplierId, supplierHotels.externalId],
        data: {
          countryExternalId: supplierHotels.countryExternalId,
          resortExternalId: supplierHotels.resortExternalId,
          name: supplierHotels.name,
          latinName: supplierHotels.latinName,
          stars: supplierHotels.stars,
          starKey: supplierHotels.starKey,
          starGroupKeys: supplierHotels.starGroupKeys,
          latitude: supplierHotels.latitude,
          longitude: supplierHotels.longitude,
        },
      },
      rows.map((row) => ({
        supplierId,
        externalId: row.externalId,
        countryExternalId: row.countryExternalId,
        resortExternalId: row.resortExternalId,
        name: row.name,
        latinName: row.latinName ?? null,
        stars: row.stars ?? null,
        starKey: row.starKey ?? null,
        starGroupKeys: row.starGroupKeys,
        latitude: row.latitude ?? null,
        longitude: row.longitude ?? null,
      })),
    );
  }

  /** What the last successful sync of the supplier saw; undefined before the first one. */
  async previousSummary(supplierId: string): Promise<CatalogSyncSummary | undefined> {
    const [row] = await this.db
      .select({ counts: suppliers.lastSyncCounts })
      .from(suppliers)
      .where(eq(suppliers.id, supplierId))
      .limit(1);
    return row?.counts ?? undefined;
  }

  /**
   * The end of a complete sync, in one short transaction: every row of the supplier the sync did
   * not see is switched off (never deleted) — except a shrink too sharp to trust (`holdAll`; a
   * country losing more than `CATALOG_SHRINK_*` of its resorts or hotels; a departure city losing
   * more than half of its routes) — and the supplier
   * records the success, what the sync saw and what it held back. Only called after every
   * directory was read and written.
   */
  async finish(
    supplierId: string,
    seen: CatalogSeen,
    input: CatalogFinishInput,
  ): Promise<CatalogFinish> {
    return withTransaction(this.pool, async (tx) => {
      const deactivated: CatalogDeactivated = {
        departures: 0,
        countries: 0,
        routes: 0,
        resorts: 0,
        meals: 0,
        hotels: 0,
      };
      const heldRoutes: HeldGroup[] = [];
      const heldResorts: HeldGroup[] = [];
      const heldHotels: HeldGroup[] = [];
      if (input.holdAll === undefined) {
        const off = async (table: PgTable, unseen: SQL): Promise<number> => {
          const result = await tx.execute(
            sql`UPDATE ${table} SET active = false WHERE supplier_id = ${supplierId} AND active AND ${unseen}`,
          );
          return result.rowCount ?? 0;
        };
        const notSeen = (table: PgTable, ids: readonly string[]) =>
          sql`NOT EXISTS (SELECT 1 FROM unnest(${toArray(ids)}::text[]) AS seen(id) WHERE seen.id = ${table}.external_id)`;
        /**
         * One statement for a table whose rows belong to a group (a country, a departure city):
         * the unseen rows (`unseen`, on the alias `t`), their count per group, the groups still
         * listed whose loss is too large (`tooMany`, given the lost and the active rows) and not
         * held back before, and the update of the rest.
         */
        const offGrouped = async (spec: {
          table: PgTable;
          group: 'country_external_id' | 'departure_external_id';
          unseen: SQL;
          listed: readonly string[];
          heldBefore: readonly string[];
          tooMany: (lost: SQL, active: SQL) => SQL;
          held: HeldGroup[];
        }): Promise<number> => {
          const group = sql.raw(spec.group);
          const active = sql`(SELECT count(*) FROM ${spec.table} a WHERE a.supplier_id = ${supplierId} AND a.active AND a.${group} = shrink.grp)`;
          const result = await tx.execute<{ deactivated: number; held: HeldGroup[] }>(sql`
            WITH gone AS (
              SELECT t.id, t.${group} AS grp
              FROM ${spec.table} t
              WHERE t.supplier_id = ${supplierId} AND t.active AND ${spec.unseen}
            ),
            shrink AS (
              SELECT gone.grp, count(*)::int AS rows FROM gone GROUP BY gone.grp
            ),
            held AS (
              SELECT shrink.grp, shrink.rows FROM shrink
              WHERE shrink.grp = ANY(${toArray(spec.listed)}::text[])
                AND NOT (shrink.grp = ANY(${toArray(spec.heldBefore)}::text[]))
                AND ${spec.tooMany(sql`shrink.rows`, active)}
            ),
            off AS (
              UPDATE ${spec.table} SET active = false FROM gone
              WHERE ${spec.table}.id = gone.id AND gone.grp NOT IN (SELECT held.grp FROM held)
              RETURNING 1
            )
            SELECT
              (SELECT count(*) FROM off)::int AS deactivated,
              COALESCE(
                (SELECT json_agg(json_build_object('group', held.grp, 'rows', held.rows) ORDER BY held.grp) FROM held),
                '[]'::json
              ) AS held
          `);
          const [row] = result.rows;
          spec.held.push(...(row?.held ?? []));
          return row?.deactivated ?? 0;
        };
        const unseenIn = (ids: readonly string[]) =>
          sql`NOT EXISTS (SELECT 1 FROM unnest(${toArray(ids)}::text[]) AS seen(id) WHERE seen.id = t.external_id)`;
        const countryShrink = (lost: SQL, active: SQL) =>
          sql`${lost} > GREATEST(${CATALOG_SHRINK_MIN_ROWS}::int, ${CATALOG_SHRINK_SHARE}::numeric * ${active})`;
        deactivated.departures = await off(
          supplierDepartures,
          notSeen(supplierDepartures, seen.departures),
        );
        deactivated.countries = await off(
          supplierCountries,
          notSeen(supplierCountries, seen.countries),
        );
        deactivated.routes = await offGrouped({
          table: supplierRoutes,
          group: 'departure_external_id',
          unseen: sql`NOT EXISTS (SELECT 1 FROM unnest(${toArray(seen.routes.map((route) => route.departureExternalId))}::text[], ${toArray(seen.routes.map((route) => route.countryExternalId))}::text[]) AS seen(departure, country) WHERE seen.departure = t.departure_external_id AND seen.country = t.country_external_id)`,
          listed: seen.departures,
          heldBefore: input.heldBefore.departures,
          tooMany: (lost, active) => sql`${lost} * 2 > ${active}`,
          held: heldRoutes,
        });
        deactivated.resorts = await offGrouped({
          table: supplierResorts,
          group: 'country_external_id',
          unseen: unseenIn(seen.resorts),
          listed: seen.countries,
          heldBefore: input.heldBefore.countries,
          tooMany: countryShrink,
          held: heldResorts,
        });
        deactivated.meals = await off(supplierMeals, notSeen(supplierMeals, seen.meals));
        deactivated.hotels = await offGrouped({
          table: supplierHotels,
          group: 'country_external_id',
          unseen: unseenIn(seen.hotels),
          listed: seen.countries,
          heldBefore: input.heldBefore.countries,
          tooMany: countryShrink,
          held: heldHotels,
        });
      }
      const groups = (...held: HeldGroup[][]) =>
        [...new Set(held.flat().map((item) => item.group))].sort();
      const sum = (held: HeldGroup[]) => held.reduce((total, item) => total + item.rows, 0);
      const summary: CatalogSyncSummary = {
        ...input.counts,
        skipped: input.skipped,
        held: {
          all: input.holdAll !== undefined,
          countries: groups(heldResorts, heldHotels),
          departures: groups(heldRoutes),
          routes: sum(heldRoutes),
          resorts: sum(heldResorts),
          hotels: sum(heldHotels),
        },
      };
      await tx
        .update(suppliers)
        .set({
          lastSyncAt: sql`now()`,
          lastSyncOutcome: 'ok',
          lastSyncError: input.holdAll ?? heldText(summary.held),
          lastSyncCounts: summary,
        })
        .where(eq(suppliers.id, supplierId));
      return { deactivated, summary };
    });
  }

  /**
   * A sync that did not complete: the outcome and a sentence about it. The catalog stays as it
   * was — nothing is switched off — and so do the time and the counts of the last success.
   */
  async recordFailure(
    supplierId: string,
    outcome: Exclude<CatalogSyncOutcome, 'ok'>,
    error: string,
  ): Promise<void> {
    await this.db
      .update(suppliers)
      .set({ lastSyncOutcome: outcome, lastSyncError: error })
      .where(eq(suppliers.id, supplierId));
  }

  async #upsert(spec: UpsertSpec, rows: readonly Record<string, unknown>[]): Promise<number> {
    let written = 0;
    const columns = Object.values(spec.data);
    const set: Record<string, unknown> = { active: true };
    for (const [key, column] of Object.entries(spec.data)) {
      set[key] = sql.raw(`excluded.${quoted(column.name)}`);
    }
    // ROW(…) IS DISTINCT FROM ROW(…): null-safe, and one comparison for all the columns.
    const current = sql.join(
      [...columns.map((column) => sql`${column}`), sql`${spec.table}.active`],
      sql`, `,
    );
    const proposed = sql.join(
      [...columns.map((column) => sql.raw(`excluded.${quoted(column.name)}`)), sql`true`],
      sql`, `,
    );
    for (let start = 0; start < rows.length; start += CATALOG_WRITE_BATCH) {
      const batch = rows.slice(start, start + CATALOG_WRITE_BATCH);
      const result = await this.db
        .insert(spec.table)
        .values(batch)
        .onConflictDoUpdate({
          target: spec.target,
          set,
          setWhere: sql`ROW(${current}) IS DISTINCT FROM ROW(${proposed})`,
        });
      written += result.rowCount ?? 0;
    }
    return written;
  }
}

/** The sentence recorded for a held-back shrink of some groups; null when nothing was held. */
function heldText(held: CatalogSyncSummary['held']): string | null {
  const list = (ids: string[]) =>
    ids.slice(0, 5).join(', ') + (ids.length > 5 ? ` and ${ids.length - 5} more` : '');
  const parts: string[] = [];
  if (held.countries.length > 0) {
    parts.push(
      `kept ${held.hotels} hotels and ${held.resorts} resorts of countries ${list(held.countries)} active`,
    );
  }
  if (held.departures.length > 0) {
    parts.push(`kept ${held.routes} routes of departure cities ${list(held.departures)} active`);
  }
  if (parts.length === 0) return null;
  return `${parts.join('; ')}: the supplier listed far fewer than before; the next sync takes it as real if it repeats`;
}

/** A text array parameter: node-postgres sends a JavaScript array as a PostgreSQL array. */
function toArray(values: readonly string[]): SQL {
  return sql`${sql.param([...values])}`;
}

const quoted = (name: string) => `"${name.replaceAll('"', '""')}"`;
```

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `pnpm test`

Expected: PASS. `Test Files  58 passed (58)` и `Tests  823 passed (823)`.

- [ ] **Step 5: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Tests  823 passed (823)`.

- [ ] **Step 6: Коммит**

```bash
git add apps/api/src/catalog apps/api/test
git commit -m "feat(catalog): batched catalog writes that skip unchanged rows" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Run: `git status --short`

Expected: пустой вывод.

### Task 5: Синхронизация каталога поставщика

`CatalogSync.sync(supplier, adapter, signal?)`: обход поставщика страна за страной с пределом одновременных запросов, слияние повторов (отель под двумя странами — под первой), учёт пропущенных строк, проверка резкого сокращения городов и стран, запись через `CatalogStore`, отключение в конце, запись исхода у поставщика; `isRetryableSyncFailure` — какие сбои стоит повторить.

**Files:**
- Create: `apps/api/src/catalog/catalog-sync.ts`
- Test: `apps/api/src/catalog/catalog-sync.spec.ts`
- Create: `apps/api/test/support/samo-catalog.ts`
- Test: `apps/api/test/catalog-sync.int-spec.ts`

**Interfaces:**
- Consumes (Task 3): `TravelSupplier`, `SupplierListing`, `SamoAdapter`, `FakeSamoServer.reply` с функцией; (Task 4): `CatalogStore` (`previousSummary`, `finish` с `CatalogFinishInput`), `CatalogRoute`, `CatalogDeactivated`, `recordStatements`; (Task 1): `CatalogSyncSummary`; (часть 1): `ConcurrencyLimit`, `SAMO_TRANSPORT_DEFAULTS`, `SupplierError`, `SUPPLIER_ERROR_CODES`.
- Produces: `CATALOG_SYNC_REQUESTS_AT_A_TIME` (2), `CatalogSyncTarget` (`id`, `code`), `CatalogSyncResult` (`counts`, `written`, `deactivated`, `skipped`, `held`), `CatalogSyncLogger`, `CatalogSyncError` (`outcome`, `retryable`), `isRetryableSyncFailure(error)`, `CatalogSync(store, logger)` с `sync(supplier, adapter, signal?)`; строки журнала `catalog country synced`, `catalog rows skipped`, `catalog shrink held`, `catalog synced`, `catalog sync failed`, `catalog sync failure not recorded`; тестовые `serveSyntheticCatalog(fake, shape) → replies`, `SyntheticCatalogShape`, `departureIdOf`, `countryIdOf`, `resortIdOf`, `hotelIdOf`.

- [ ] **Step 1: Написать падающие тесты**

Создайте `apps/api/src/catalog/catalog-sync.spec.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { SUPPLIER_ERROR_CODES, SupplierError } from '../suppliers/supplier-error.js';
import { CatalogSyncError, isRetryableSyncFailure } from './catalog-sync.js';

describe('isRetryableSyncFailure', () => {
  it.each(SUPPLIER_ERROR_CODES.map((code) => [code, code === 'timeout' || code === 'unavailable']))(
    'a supplier failure %s is retried: %s',
    (code, retried) => {
      const error = new SupplierError({ code, action: 'SearchTour_HOTELS' });

      expect(isRetryableSyncFailure(error)).toBe(retried);
    },
  );

  it('retries our own failures: the database may be back on the next attempt', () => {
    expect(isRetryableSyncFailure(new Error('Connection terminated unexpectedly'))).toBe(true);
  });

  it('retries a refusal of the sync itself only when it says it may pass', () => {
    expect(
      isRetryableSyncFailure(new CatalogSyncError('unknown', 'no departure cities', true)),
    ).toBe(true);
    expect(isRetryableSyncFailure(new CatalogSyncError('unknown', 'lasting', false))).toBe(false);
  });
});
```

Создайте `apps/api/test/support/samo-catalog.ts`:

```ts
import type { FakeSamoReply, FakeSamoServer } from './fake-samo-server.js';

/** The size of a synthetic SAMO catalog. */
export interface SyntheticCatalogShape {
  departures: number;
  /** Every departure city sells the same countries: their resorts and hotels repeat per city. */
  countries: number;
  resortsPerCountry: number;
  hotelsPerCountry: number;
  meals: number;
  /** A hotel's name; change it between syncs to change the catalog. */
  hotelName?: (countryId: string, index: number) => string;
}

/** Departure city ids `1`…, country ids `100`…, resorts `<country>0<n>`, hotels `<country>9<n>`. */
export const departureIdOf = (index: number) => String(index + 1);
export const countryIdOf = (index: number) => String(100 + index);
export const resortIdOf = (countryId: string, index: number) => `${countryId}0${index}`;
export const hotelIdOf = (countryId: string, index: number) => `${countryId}9${index}`;

/**
 * Answers the directory methods of `fake` with a catalog of the given size, built per request
 * from its `TOWNFROMINC` and `STATEINC` in the JSON form the fixtures use (all values strings).
 * Large shapes are built on the fly, never stored. Returns the replies, so a test can wrap one.
 */
export function serveSyntheticCatalog(
  fake: FakeSamoServer,
  shape: SyntheticCatalogShape,
): Record<string, (params: Record<string, string>) => FakeSamoReply> {
  const hotelName = shape.hotelName ?? ((countryId, index) => `Hotel ${countryId}-${index}`);
  const replies: Record<string, (params: Record<string, string>) => FakeSamoReply> = {
    SearchTour_TOWNFROMS: () => ({
      json: {
        SearchTour_TOWNFROMS: Array.from({ length: shape.departures }, (_, index) => ({
          id: departureIdOf(index),
          name: `City ${index + 1}`,
          nameAlt: `Город ${index + 1}`,
        })),
      },
    }),
    SearchTour_STATES: () => ({
      json: {
        SearchTour_STATES: Array.from({ length: shape.countries }, (_, index) => ({
          id: countryIdOf(index),
          name: `Страна ${index + 1}`,
        })),
      },
    }),
    SearchTour_TOWNS: (params) => {
      const countryId = params['STATEINC'] ?? '';
      return {
        json: {
          SearchTour_TOWNS: Array.from({ length: shape.resortsPerCountry }, (_, index) => ({
            id: resortIdOf(countryId, index),
            name: `Resort ${countryId}-${index}`,
            nameAlt: `Курорт ${countryId}-${index}`,
            region: '',
            regionAlt: '',
            regionKey: '',
            districts: [],
          })),
        },
      };
    },
    SearchTour_MEALS: () => ({
      json: {
        SearchTour_MEALS: Array.from({ length: shape.meals }, (_, index) => ({
          id: String(index + 1),
          name: `M${index + 1}`,
          nameAlt: `M${index + 1}`,
          selected: '',
        })),
      },
    }),
    SearchTour_HOTELS: (params) => {
      const countryId = params['STATEINC'] ?? '';
      return {
        json: {
          SearchTour_HOTELS: Array.from({ length: shape.hotelsPerCountry }, (_, index) => ({
            id: hotelIdOf(countryId, index),
            name: hotelName(countryId, index),
            nameAlt: hotelName(countryId, index),
            townKey: resortIdOf(countryId, index % shape.resortsPerCountry),
            star: '****',
            starAlt: '****',
            starKey: '4',
            starGroupList: '4',
            typeList: '1,2,3',
            selected: '',
            www: '',
            latitude: (36 + (index % 1000) / 1000).toFixed(6),
            longitude: (30 + (index % 1000) / 1000).toFixed(6),
          })),
        },
      };
    },
  };
  for (const [action, reply] of Object.entries(replies)) fake.reply(action, reply);
  return replies;
}
```

Создайте `apps/api/test/catalog-sync.int-spec.ts`:

```ts
import { and, eq, inArray, sql } from 'drizzle-orm';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, inject, it } from 'vitest';
import { CatalogStore } from '../src/catalog/catalog-store.js';
import {
  CATALOG_SYNC_REQUESTS_AT_A_TIME,
  CatalogSync,
  CatalogSyncError,
  type CatalogSyncLogger,
  type CatalogSyncTarget,
} from '../src/catalog/catalog-sync.js';
import { loadConfig } from '../src/config/config.js';
import { Secret } from '../src/config/secret.js';
import { createDb, createPool, type Db } from '../src/db/client.js';
import { supplierHotels, suppliers } from '../src/db/schema.js';
import { SamoAdapter } from '../src/suppliers/samo/samo-adapter.js';
import { SamoTransport, type SupplierLogger } from '../src/suppliers/samo/samo-transport.js';
import { SupplierError } from '../src/suppliers/supplier-error.js';
import type { TravelSupplier } from '../src/suppliers/travel-supplier.js';
import { FakeSamoServer } from './support/fake-samo-server.js';
import {
  countryIdOf,
  hotelIdOf,
  serveSyntheticCatalog,
  type SyntheticCatalogShape,
} from './support/samo-catalog.js';
import { recordStatements, type StatementLog } from './support/statement-counter.js';

const TOKEN = 'fake-samo-token-sync';
const silent: SupplierLogger = { debug: () => undefined, warn: () => undefined };

/** Two departure cities selling the same three countries: every resort and hotel comes twice. */
const SHAPE: SyntheticCatalogShape = {
  departures: 2,
  countries: 3,
  resortsPerCountry: 4,
  hotelsPerCountry: 20,
  meals: 3,
};
const NOTHING_SKIPPED = { resorts: 0, meals: 0, hotels: 0 };
const NOTHING_HELD = {
  all: false,
  countries: [],
  departures: [],
  routes: 0,
  resorts: 0,
  hotels: 0,
};
const CATALOG_TABLES = [
  'supplier_departures',
  'supplier_countries',
  'supplier_routes',
  'supplier_resorts',
  'supplier_meals',
  'supplier_hotels',
];

interface LogLine {
  level: string;
  fields: Record<string, unknown>;
  message: string;
}

describe('CatalogSync', () => {
  const lines: LogLine[] = [];
  const logger: CatalogSyncLogger = {
    debug: (fields, message) => lines.push({ level: 'debug', fields, message }),
    info: (fields, message) => lines.push({ level: 'info', fields, message }),
    warn: (fields, message) => lines.push({ level: 'warn', fields, message }),
  };
  let fake: FakeSamoServer;
  let adapter: SamoAdapter;
  let pool: pg.Pool;
  let db: Db;
  let log: StatementLog;
  let sync: CatalogSync;
  let supplier: CatalogSyncTarget;

  beforeAll(async () => {
    fake = await FakeSamoServer.start(TOKEN);
    adapter = new SamoAdapter(
      new SamoTransport({
        supplierCode: 'test-sync',
        credentials: { baseUrl: fake.baseUrl, token: new Secret(TOKEN) },
        logger: silent,
      }),
    );
    pool = createPool(
      loadConfig({ DATABASE_URL: inject('databaseUrl') }),
      'amin-test',
      () => undefined,
    );
    log = recordStatements(pool);
    db = createDb(pool);
    sync = new CatalogSync(new CatalogStore(db, pool), logger);
  });

  beforeEach(async () => {
    const [row] = await db
      .insert(suppliers)
      .values({ code: 'test-sync', name: 'Test Sync', adapter: 'samo', envIndex: 9 })
      .returning();
    supplier = { id: row!.id, code: row!.code };
    serveSyntheticCatalog(fake, SHAPE);
    log.reset();
    lines.length = 0;
  });

  afterEach(async () => {
    fake.reset();
    await db.delete(suppliers).where(eq(suppliers.code, 'test-sync'));
  });

  afterAll(async () => {
    await fake.close();
    await pool.end();
  });

  /** Rows per catalog table of the supplier: [all, active]. */
  async function rowCounts(): Promise<Record<string, [number, number]>> {
    const counts: Record<string, [number, number]> = {};
    for (const table of CATALOG_TABLES) {
      const [row] = (
        await db.execute<{ total: string; active: string }>(
          sql`SELECT count(*) AS total, count(*) FILTER (WHERE active) AS active FROM ${sql.identifier(table)} WHERE supplier_id = ${supplier.id}`,
        )
      ).rows;
      counts[table] = [Number(row!.total), Number(row!.active)];
    }
    return counts;
  }

  /** Every catalog row of the supplier with its transaction stamp: a rewritten row changes it. */
  async function versions(): Promise<string[]> {
    const all: string[] = [];
    for (const table of CATALOG_TABLES) {
      const result = await db.execute<{ id: string; xmin: string }>(
        sql`SELECT id, xmin::text AS xmin FROM ${sql.identifier(table)} WHERE supplier_id = ${supplier.id} ORDER BY id`,
      );
      all.push(...result.rows.map((row) => `${table} ${row.id} ${row.xmin}`));
    }
    return all;
  }

  const supplierRow = async () =>
    (await db.select().from(suppliers).where(eq(suppliers.id, supplier.id)))[0]!;

  /** What a call threw (the test fails if it did not throw). */
  async function rejection(call: Promise<unknown>): Promise<unknown> {
    const reason: unknown = await call.then(
      () => {
        throw new Error('the sync succeeded');
      },
      (error: unknown) => error,
    );
    return reason;
  }

  it('reads the whole catalog and writes each entity once, however many routes list it', async () => {
    const result = await sync.sync(supplier, adapter);

    const counts = { departures: 2, countries: 3, routes: 6, resorts: 12, meals: 3, hotels: 60 };
    expect(result).toEqual({
      counts,
      written: counts,
      deactivated: { departures: 0, countries: 0, routes: 0, resorts: 0, meals: 0, hotels: 0 },
      skipped: NOTHING_SKIPPED,
      held: NOTHING_HELD,
    });
    expect(await rowCounts()).toEqual({
      supplier_departures: [2, 2],
      supplier_countries: [3, 3],
      supplier_routes: [6, 6],
      supplier_resorts: [12, 12],
      supplier_meals: [3, 3],
      supplier_hotels: [60, 60],
    });
    // One departure list, the countries of each city, then three directories per route.
    const actions = fake.requests.map((request) => request.action);
    expect(actions.filter((action) => action === 'SearchTour_TOWNFROMS')).toHaveLength(1);
    expect(actions.filter((action) => action === 'SearchTour_STATES')).toHaveLength(2);
    for (const action of ['SearchTour_TOWNS', 'SearchTour_MEALS', 'SearchTour_HOTELS']) {
      expect(actions.filter((name) => name === action)).toHaveLength(6);
    }
    // Hotels: one INSERT per country, each with the country's 20 hotels, not 40.
    const hotelInserts = log.statements.filter((statement) =>
      statement.startsWith('insert into "supplier_hotels"'),
    );
    expect(hotelInserts).toHaveLength(3);
    expect(await supplierRow()).toMatchObject({
      lastSyncOutcome: 'ok',
      lastSyncError: null,
      lastSyncCounts: { ...counts, skipped: NOTHING_SKIPPED, held: NOTHING_HELD },
    });
  });

  it('keeps the hotel as the supplier described it, under its country and resort', async () => {
    await sync.sync(supplier, adapter);

    const [row] = await db
      .select()
      .from(supplierHotels)
      .where(
        and(
          eq(supplierHotels.supplierId, supplier.id),
          eq(supplierHotels.externalId, hotelIdOf(countryIdOf(1), 5)),
        ),
      );
    expect(row).toMatchObject({
      countryExternalId: '101',
      resortExternalId: '10101',
      name: 'Hotel 101-5',
      stars: '****',
      starKey: '4',
      starGroupKeys: ['4'],
      latitude: 36.005,
      longitude: 30.005,
      active: true,
    });
  });

  it('logs one line per country at debug and the outcome at info', async () => {
    await sync.sync(supplier, adapter);

    const countries = lines.filter((line) => line.message === 'catalog country synced');
    expect(countries.map((line) => line.fields)).toEqual([
      { supplier: 'test-sync', country: '100', departures: 2, resorts: 4, hotels: 20 },
      { supplier: 'test-sync', country: '101', departures: 2, resorts: 4, hotels: 20 },
      { supplier: 'test-sync', country: '102', departures: 2, resorts: 4, hotels: 20 },
    ]);
    const done = lines.filter((line) => line.message === 'catalog synced');
    expect(done).toHaveLength(1);
    expect(done[0]).toMatchObject({ level: 'info', fields: { supplier: 'test-sync' } });
  });

  it('writes nothing when the same catalog comes again, and still records the success', async () => {
    await sync.sync(supplier, adapter);
    const before = await versions();
    const firstSuccess = (await supplierRow()).lastSyncAt!;

    const result = await sync.sync(supplier, adapter);

    expect(result.written).toEqual({
      departures: 0,
      countries: 0,
      routes: 0,
      resorts: 0,
      meals: 0,
      hotels: 0,
    });
    expect(await versions()).toEqual(before);
    expect((await supplierRow()).lastSyncAt!.getTime()).toBeGreaterThan(firstSuccess.getTime());
  });

  it('switches off what the supplier no longer lists, and changes what it renamed', async () => {
    await sync.sync(supplier, adapter);
    serveSyntheticCatalog(fake, {
      ...SHAPE,
      countries: 2,
      hotelsPerCountry: 15,
      hotelName: (countryId, index) =>
        index === 0 ? `Renamed ${countryId}` : `Hotel ${countryId}-${index}`,
    });

    const result = await sync.sync(supplier, adapter);

    expect(result.deactivated).toEqual({
      departures: 0,
      countries: 1,
      routes: 2,
      resorts: 4,
      meals: 0,
      hotels: 30,
    });
    expect(result.written.hotels).toBe(2);
    expect(await rowCounts()).toMatchObject({
      supplier_countries: [3, 2],
      supplier_routes: [6, 4],
      supplier_resorts: [12, 8],
      supplier_hotels: [60, 30],
    });
  });

  it('holds back one sync the loss of a country that is still sold, then takes it', async () => {
    const shape = { ...SHAPE, hotelsPerCountry: 30 };
    serveSyntheticCatalog(fake, shape);
    await sync.sync(supplier, adapter);
    // Country 101 is still sold (STATES lists it), but its hotel directory comes back empty.
    const replies = serveSyntheticCatalog(fake, shape);
    fake.reply('SearchTour_HOTELS', (params) =>
      params['STATEINC'] === '101'
        ? { json: { SearchTour_HOTELS: [] } }
        : replies['SearchTour_HOTELS']!(params),
    );

    const held = await sync.sync(supplier, adapter);

    expect(held.held).toEqual({ ...NOTHING_HELD, countries: ['101'], hotels: 30 });
    expect(held.deactivated.hotels).toBe(0);
    expect(await rowCounts()).toMatchObject({ supplier_hotels: [90, 90] });
    expect(await supplierRow()).toMatchObject({
      lastSyncOutcome: 'ok',
      lastSyncError:
        'kept 30 hotels and 0 resorts of countries 101 active: the supplier listed far fewer than before; the next sync takes it as real if it repeats',
    });
    expect(lines.find((line) => line.message === 'catalog shrink held')).toMatchObject({
      level: 'warn',
      fields: { supplier: 'test-sync', held: held.held },
    });

    const taken = await sync.sync(supplier, adapter);

    expect(taken.held).toEqual(NOTHING_HELD);
    expect(taken.deactivated.hotels).toBe(30);
    expect(await rowCounts()).toMatchObject({ supplier_hotels: [90, 60] });
    expect((await supplierRow()).lastSyncError).toBeNull();
  });

  it('holds back one sync the routes of a departure city that suddenly sells nothing', async () => {
    await sync.sync(supplier, adapter);
    // City 2 is still listed, but its countries answer "nothing found"; city 1 still sells all
    // three countries, so the country count does not fall.
    const replies = serveSyntheticCatalog(fake, SHAPE);
    fake.reply('SearchTour_STATES', (params) =>
      params['TOWNFROMINC'] === '2'
        ? { samoError: 2, message: 'no data' }
        : replies['SearchTour_STATES']!(params),
    );

    const held = await sync.sync(supplier, adapter);

    expect(held.held).toEqual({ ...NOTHING_HELD, departures: ['2'], routes: 3 });
    expect(held.deactivated.routes).toBe(0);
    expect(await rowCounts()).toMatchObject({ supplier_routes: [6, 6] });
    expect((await supplierRow()).lastSyncError).toBe(
      'kept 3 routes of departure cities 2 active: the supplier listed far fewer than before; the next sync takes it as real if it repeats',
    );

    const taken = await sync.sync(supplier, adapter);

    expect(taken.held).toEqual(NOTHING_HELD);
    expect(await rowCounts()).toMatchObject({ supplier_routes: [6, 3] });
  });

  it('holds back the whole catalog once when the countries fall by more than half', async () => {
    await sync.sync(supplier, adapter);
    serveSyntheticCatalog(fake, { ...SHAPE, countries: 1 });

    const held = await sync.sync(supplier, adapter);

    expect(held.held.all).toBe(true);
    expect(held.deactivated).toEqual({
      departures: 0,
      countries: 0,
      routes: 0,
      resorts: 0,
      meals: 0,
      hotels: 0,
    });
    expect(await rowCounts()).toMatchObject({
      supplier_countries: [3, 3],
      supplier_hotels: [60, 60],
    });
    expect((await supplierRow()).lastSyncError).toBe(
      'kept the whole catalog active: the supplier listed 2 departure cities and 1 countries, last time 2 and 3; the next sync takes it as real if it repeats',
    );

    const taken = await sync.sync(supplier, adapter);

    expect(taken.held.all).toBe(false);
    expect(await rowCounts()).toMatchObject({
      supplier_countries: [3, 1],
      supplier_hotels: [60, 20],
    });
  });

  it('leaves out an unreadable hotel, counts it and logs where, not what', async () => {
    const replies = serveSyntheticCatalog(fake, SHAPE);
    fake.reply('SearchTour_HOTELS', (params) => {
      const reply = replies['SearchTour_HOTELS']!(params);
      const hotels = (reply.json as { SearchTour_HOTELS: Record<string, unknown>[] })
        .SearchTour_HOTELS;
      if (params['STATEINC'] === '100' && params['TOWNFROMINC'] === '1') {
        hotels[0] = { id: hotels[0]!['id'], name: 'PERSONAL-NAME' };
      }
      return reply;
    });

    const result = await sync.sync(supplier, adapter);

    // The second departure city lists the same hotel whole: it is still written.
    expect(result.skipped).toEqual({ resorts: 0, meals: 0, hotels: 1 });
    expect(result.counts.hotels).toBe(60);
    expect((await supplierRow()).lastSyncCounts?.skipped).toEqual(result.skipped);
    const skippedLines = lines.filter((line) => line.message === 'catalog rows skipped');
    expect(skippedLines).toEqual([
      {
        level: 'warn',
        fields: {
          supplier: 'test-sync',
          kind: 'hotels',
          departure: '1',
          country: '100',
          skipped: 1,
          fields: ['[0].townKey'],
        },
        message: 'catalog rows skipped',
      },
    ]);
    expect(JSON.stringify(lines)).not.toContain('PERSONAL');
  });

  it('writes a hotel listed under two countries once per sync, under the first', async () => {
    const replies = serveSyntheticCatalog(fake, SHAPE);
    // Country 102 also lists the first hotel of country 100.
    fake.reply('SearchTour_HOTELS', (params) => {
      const reply = replies['SearchTour_HOTELS']!(params);
      if (params['STATEINC'] === '102') {
        const first = replies['SearchTour_HOTELS']!({ ...params, STATEINC: '100' });
        (reply.json as { SearchTour_HOTELS: unknown[] }).SearchTour_HOTELS.push(
          (first.json as { SearchTour_HOTELS: unknown[] }).SearchTour_HOTELS[0],
        );
      }
      return reply;
    });
    await sync.sync(supplier, adapter);

    const again = await sync.sync(supplier, adapter);

    expect(again.written.hotels).toBe(0);
    const [row] = await db
      .select()
      .from(supplierHotels)
      .where(
        and(
          eq(supplierHotels.supplierId, supplier.id),
          eq(supplierHotels.externalId, hotelIdOf('100', 0)),
        ),
      );
    expect(row?.countryExternalId).toBe('100');
  });

  it('keeps the previous catalog active when a request fails mid-way, and records why', async () => {
    await sync.sync(supplier, adapter);
    const succeeded = await supplierRow();
    // The next sync would drop a country, but the hotels of the second country cannot be read.
    const replies = serveSyntheticCatalog(fake, { ...SHAPE, countries: 2 });
    fake.reply('SearchTour_HOTELS', (params) =>
      params['STATEINC'] === '101'
        ? { status: 503, raw: 'Service Unavailable' }
        : replies['SearchTour_HOTELS']!(params),
    );

    const error = await rejection(sync.sync(supplier, adapter));

    expect(error).toBeInstanceOf(SupplierError);
    expect(error).toMatchObject({ code: 'unavailable', action: 'SearchTour_HOTELS' });
    expect(await rowCounts()).toMatchObject({
      supplier_countries: [3, 3],
      supplier_routes: [6, 6],
      supplier_hotels: [60, 60],
    });
    const row = await supplierRow();
    expect(row).toMatchObject({
      lastSyncAt: succeeded.lastSyncAt,
      lastSyncCounts: succeeded.lastSyncCounts,
      lastSyncOutcome: 'unavailable',
      lastSyncError:
        'supplier request SearchTour_HOTELS failed: unavailable (HTTP 503; the answer is not JSON)',
    });
    expect(row.lastSyncAttemptAt!.getTime()).toBeGreaterThan(succeeded.lastSyncAt!.getTime());
    const failed = lines.filter((line) => line.message === 'catalog sync failed');
    expect(failed).toHaveLength(1);
    expect(failed[0]).toMatchObject({
      level: 'warn',
      fields: { supplier: 'test-sync', outcome: 'unavailable', retry: true },
    });
  });

  it('records a lasting failure as not worth a retry', async () => {
    fake.reply('SearchTour_STATES', {
      status: 403,
      json: { error: 'apiKey provided, but invalid' },
    });

    const error = await rejection(sync.sync(supplier, adapter));

    expect(error).toMatchObject({ code: 'auth' });
    expect(await supplierRow()).toMatchObject({ lastSyncOutcome: 'auth', lastSyncAt: null });
    expect(lines.find((line) => line.message === 'catalog sync failed')?.fields).toMatchObject({
      outcome: 'auth',
      retry: false,
    });
  });

  it('refuses a catalog without departure cities and keeps the old one', async () => {
    await sync.sync(supplier, adapter);
    fake.reply('SearchTour_TOWNFROMS', { json: { SearchTour_TOWNFROMS: [] } });

    const error = await rejection(sync.sync(supplier, adapter));

    expect(error).toBeInstanceOf(CatalogSyncError);
    // Most likely the operator's maintenance: the queue tries again.
    expect(error).toMatchObject({ retryable: true });
    expect(await rowCounts()).toMatchObject({
      supplier_departures: [2, 2],
      supplier_hotels: [60, 60],
    });
    expect(await supplierRow()).toMatchObject({
      lastSyncOutcome: 'unknown',
      lastSyncError: 'the supplier lists no departure cities; the catalog is kept as it was',
    });
  });

  it('never has more requests under way than the supplier allows', async () => {
    fake.reply('SearchTour_HOTELS', { delayMs: 30, json: { SearchTour_HOTELS: [] } });

    await sync.sync(supplier, adapter);

    expect(fake.maxInFlight).toBeLessThanOrEqual(CATALOG_SYNC_REQUESTS_AT_A_TIME);
    expect(fake.maxInFlight).toBe(CATALOG_SYNC_REQUESTS_AT_A_TIME);
  });

  it('stops when its signal aborts, records the interruption and switches nothing off', async () => {
    await sync.sync(supplier, adapter);
    serveSyntheticCatalog(fake, { ...SHAPE, countries: 1 });
    fake.reply('SearchTour_HOTELS', { delayMs: 2_000 });
    const controller = new AbortController();
    const reason = new Error('job expired');
    setTimeout(() => controller.abort(reason), 100);
    const started = performance.now();

    const error = await rejection(sync.sync(supplier, adapter, controller.signal));

    expect(error).toBe(reason);
    expect(performance.now() - started).toBeLessThan(1_500);
    expect(await rowCounts()).toMatchObject({
      supplier_countries: [3, 3],
      supplier_hotels: [60, 60],
    });
    expect(await supplierRow()).toMatchObject({
      lastSyncOutcome: 'interrupted',
      lastSyncError: 'the sync was stopped before it finished',
    });
  });

  it('records our own failure without its text, and logs it whole', async () => {
    const bug = new TypeError('a bug with PRIVATE details');
    const failing: TravelSupplier = {
      capabilities: adapter.capabilities,
      listDepartures: (options) => adapter.listDepartures(options),
      listCountries: (departure, options) => adapter.listCountries(departure, options),
      listResorts: (departure, country, options) =>
        adapter.listResorts(departure, country, options),
      listMeals: (departure, country, options) => adapter.listMeals(departure, country, options),
      listHotels: () => Promise.reject(bug),
    };

    const error = await rejection(sync.sync(supplier, failing));

    expect(error).toBe(bug);
    expect(await supplierRow()).toMatchObject({
      lastSyncOutcome: 'internal',
      lastSyncError: 'internal error; the worker log has the details',
    });
    const failed = lines.find((line) => line.message === 'catalog sync failed');
    expect(failed?.fields).toMatchObject({ outcome: 'internal', retry: true, err: error });
  });

  it('leaves the other suppliers alone', async () => {
    const kompas = (
      await db
        .select()
        .from(suppliers)
        .where(inArray(suppliers.code, ['kompas']))
    )[0]!;

    await sync.sync(supplier, adapter);

    expect((await db.select().from(suppliers).where(eq(suppliers.id, kompas.id)))[0]).toEqual(
      kompas,
    );
  });
});
```

Синтетический каталог: два города вылета продают одни и те же три страны, поэтому каждый курорт и отель приходит дважды и должен быть записан один раз.

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `pnpm test`

Expected: FAIL. Два файла не загружаются: `Error: Cannot find module './catalog-sync.js' imported from …/apps/api/src/catalog/catalog-sync.spec.ts` и `Error: Cannot find module '../src/catalog/catalog-sync.js' imported from …/apps/api/test/catalog-sync.int-spec.ts`. Строки `Test Files  2 failed | 58 passed (60)` и `Tests  823 passed (823)`.

- [ ] **Step 3: Написать синхронизацию**

Создайте `apps/api/src/catalog/catalog-sync.ts`:

```ts
import { Injectable } from '@nestjs/common';
import { InjectPinoLogger } from 'nestjs-pino';
import type { CatalogCounts, CatalogSyncOutcome, CatalogSyncSummary } from '../db/schema.js';
import { ConcurrencyLimit } from '../suppliers/concurrency-limit.js';
import { SAMO_TRANSPORT_DEFAULTS } from '../suppliers/samo/samo-transport.js';
import { SupplierError } from '../suppliers/supplier-error.js';
import type {
  SupplierCallOptions,
  SupplierHotel,
  SupplierListing,
  SupplierMeal,
  SupplierResort,
  TravelSupplier,
} from '../suppliers/travel-supplier.js';
import { type CatalogDeactivated, type CatalogRoute, CatalogStore } from './catalog-store.js';

/**
 * Requests a sync has under way at once: the supplier transport's own limit. The transport would
 * hold any request beyond it in its queue, and the wait there counts against the request's time
 * limit, so a sync that handed it all of a country's requests at once would time out the last of
 * them on a large catalog. Part 3 makes both limits one setting.
 */
export const CATALOG_SYNC_REQUESTS_AT_A_TIME = SAMO_TRANSPORT_DEFAULTS.maxConcurrency;

/** The supplier a sync is for: its id (the catalog rows) and code (the log lines). */
export interface CatalogSyncTarget {
  id: string;
  code: string;
}

export interface CatalogSyncResult {
  /** Rows of each kind the supplier listed (each once, however many routes listed it). */
  counts: CatalogCounts;
  /** Rows inserted, changed or switched back on. */
  written: CatalogCounts;
  /** Rows switched off: the supplier no longer lists them. */
  deactivated: CatalogDeactivated;
  /** Rows of the supplier's answers that could not be read and were left out. */
  skipped: CatalogSyncSummary['skipped'];
  /** Rows the supplier no longer listed but that stayed active this time (see CatalogStore). */
  held: CatalogSyncSummary['held'];
}

/** Where the sync writes its lines. PinoLogger fits it. */
export interface CatalogSyncLogger {
  debug(fields: Record<string, unknown>, message: string): void;
  info(fields: Record<string, unknown>, message: string): void;
  warn(fields: Record<string, unknown>, message: string): void;
}

/**
 * A sync refused by the sync itself, with the outcome it records and whether another attempt may
 * go better: an answer that would wipe out the catalog (no departure cities at all) is much more
 * likely an operator's maintenance than the truth, and passes.
 */
export class CatalogSyncError extends Error {
  override readonly name = 'CatalogSyncError';

  constructor(
    readonly outcome: Exclude<CatalogSyncOutcome, 'ok'>,
    message: string,
    readonly retryable: boolean,
  ) {
    super(message);
  }
}

/**
 * Supplier failures a later attempt may not meet: no answer in time, the supplier down. A refused
 * token (`auth`), a request the supplier rejects (`bad_request`) or an answer we do not understand
 * (`unknown`) comes back the same until someone changes something, so retrying it only spends the
 * supplier's requests.
 */
const RETRYABLE_SUPPLIER_CODES: ReadonlySet<string> = new Set(['timeout', 'unavailable']);

/**
 * Whether a failed sync is worth another attempt by the queue: a passing supplier failure, our own
 * failure (the database restarting), an interrupted job and a refusal the sync marks as passing
 * are; a lasting supplier failure is not.
 */
export function isRetryableSyncFailure(error: unknown): boolean {
  if (error instanceof SupplierError) return RETRYABLE_SUPPLIER_CODES.has(error.code);
  if (error instanceof CatalogSyncError) return error.retryable;
  return true;
}

/**
 * The departure cities or the countries fell to less than half of the last successful sync's:
 * the whole catalog stays active this time (CatalogStore.finish, `holdAll`). The next sync that
 * sees the same takes it as real, since the last success then records the smaller numbers.
 */
function globalShrink(
  previous: CatalogSyncSummary | undefined,
  departures: number,
  countries: number,
): string | undefined {
  if (!previous || previous.held.all) return undefined;
  if (departures * 2 >= previous.departures && countries * 2 >= previous.countries)
    return undefined;
  return `kept the whole catalog active: the supplier listed ${departures} departure cities and ${countries} countries, last time ${previous.departures} and ${previous.countries}; the next sync takes it as real if it repeats`;
}

/**
 * Reads a supplier's whole catalog and writes it: departure cities, then the countries of each
 * (the routes), then country by country the resorts, meal groups and hotels of every departure
 * city that sells it. At most one country's answers are held at a time: they are merged, written,
 * and dropped before the next country is asked for. An entity listed under several departure
 * cities is written once; one listed under several countries keeps the first. Requests run as
 * many at a time as the supplier's transport allows; the first failure cancels the others and
 * fails the sync. Rows the supplier no longer lists are switched off only at the end of a
 * complete sync, and a shrink too sharp to trust is held back for one sync (CatalogStore.finish);
 * a failed sync changes nothing it did not write.
 */
@Injectable()
export class CatalogSync {
  constructor(
    private readonly store: CatalogStore,
    @InjectPinoLogger(CatalogSync.name) private readonly logger: CatalogSyncLogger,
  ) {}

  /**
   * Syncs the supplier's catalog through its adapter, recording the attempt and its outcome on
   * the supplier. Rejects with the failure, after recording it; with `signal` aborted, with the
   * signal's reason (outcome `interrupted`).
   */
  async sync(
    supplier: CatalogSyncTarget,
    adapter: TravelSupplier,
    signal?: AbortSignal,
  ): Promise<CatalogSyncResult> {
    const started = performance.now();
    await this.store.startAttempt(supplier.id);
    try {
      const result = await this.#sync(supplier, adapter, signal);
      this.logger.info(
        { supplier: supplier.code, ...result, ms: Math.round(performance.now() - started) },
        'catalog synced',
      );
      return result;
    } catch (error) {
      const outcome = failureOutcome(error, signal);
      this.logger.warn(
        {
          supplier: supplier.code,
          outcome,
          retry: outcome === 'interrupted' || isRetryableSyncFailure(error),
          err: error,
          ms: Math.round(performance.now() - started),
        },
        'catalog sync failed',
      );
      try {
        await this.store.recordFailure(supplier.id, outcome, failureText(error, outcome));
      } catch (recordError) {
        // The sync's own failure is what the caller must see; this one is only logged.
        this.logger.warn(
          { supplier: supplier.code, err: recordError },
          'catalog sync failure not recorded',
        );
      }
      throw error;
    }
  }

  async #sync(
    supplier: CatalogSyncTarget,
    adapter: TravelSupplier,
    outer: AbortSignal | undefined,
  ): Promise<CatalogSyncResult> {
    // Cancels the requests still running when one of their siblings fails.
    const siblings = new AbortController();
    const signal = outer ? AbortSignal.any([outer, siblings.signal]) : siblings.signal;
    const options: SupplierCallOptions = { signal };
    const limit = new ConcurrencyLimit(CATALOG_SYNC_REQUESTS_AT_A_TIME);
    /** A request that starts only when one of the sync's slots is free. */
    const call = <T>(request: () => Promise<T>): Promise<T> => limit.run(request, signal);
    const together = async <T>(calls: Promise<T>[]): Promise<T[]> => {
      try {
        return await Promise.all(calls);
      } catch (error) {
        siblings.abort(error);
        throw error;
      }
    };
    const id = supplier.id;
    const previous = await this.store.previousSummary(id);
    const skipped = { resorts: 0, meals: 0, hotels: 0 };
    /** The rows of a listing; its unreadable rows counted and logged (where, never what). */
    const readable = <T>(
      listing: SupplierListing<T>,
      kind: keyof typeof skipped,
      departureId: string,
      countryId: string,
    ): T[] => {
      if (listing.skipped > 0) {
        skipped[kind] += listing.skipped;
        this.logger.warn(
          {
            supplier: supplier.code,
            kind,
            departure: departureId,
            country: countryId,
            skipped: listing.skipped,
            fields: listing.problems,
          },
          'catalog rows skipped',
        );
      }
      return listing.items;
    };

    const departures = unique(
      await call(() => adapter.listDepartures(options)),
      (row) => row.externalId,
    );
    if (departures.length === 0) {
      throw new CatalogSyncError(
        'unknown',
        'the supplier lists no departure cities; the catalog is kept as it was',
        true,
      );
    }
    const written = { departures: 0, countries: 0, routes: 0, resorts: 0, meals: 0, hotels: 0 };
    written.departures = await this.store.writeDepartures(id, departures);
    signal.throwIfAborted();

    const listed = await together(
      departures.map((departure) =>
        call(() => adapter.listCountries(departure.externalId, options)),
      ),
    );
    const routes: CatalogRoute[] = [];
    // Country id → the departure cities that sell it, in the order the supplier lists them.
    const sellers = new Map<string, string[]>();
    const countries = unique(
      listed.flatMap((countriesOfDeparture, index) => {
        const departureId = departures[index]!.externalId;
        for (const country of unique(countriesOfDeparture, (row) => row.externalId)) {
          routes.push({ departureExternalId: departureId, countryExternalId: country.externalId });
          const known = sellers.get(country.externalId);
          if (known) known.push(departureId);
          else sellers.set(country.externalId, [departureId]);
        }
        return countriesOfDeparture;
      }),
      (row) => row.externalId,
    );
    written.countries = await this.store.writeCountries(id, countries);
    written.routes = await this.store.writeRoutes(id, routes);
    signal.throwIfAborted();
    const holdAll = globalShrink(previous, departures.length, countries.length);

    // Every resort and hotel written by this sync: one listed under a second country keeps the
    // first (otherwise each sync would move it back and forth, rewriting it twice).
    const seenResorts = new Set<string>();
    const seenHotels = new Set<string>();
    // Meal groups are the supplier's, not a country's: a handful, kept until the end.
    const meals = new Map<string, SupplierMeal>();
    for (const [countryId, departureIds] of sellers) {
      const answers = await together(
        departureIds.map((departureId) =>
          Promise.all([
            call(() => adapter.listResorts(departureId, countryId, options)),
            call(() => adapter.listMeals(departureId, countryId, options)),
            call(() => adapter.listHotels(departureId, countryId, options)),
          ]),
        ),
      );
      const resorts = new Map<string, SupplierResort>();
      const hotels = new Map<string, SupplierHotel>();
      answers.forEach(([resortList, mealList, hotelList], index) => {
        const departureId = departureIds[index]!;
        for (const resort of readable(resortList, 'resorts', departureId, countryId)) {
          if (!seenResorts.has(resort.externalId) && !resorts.has(resort.externalId)) {
            resorts.set(resort.externalId, resort);
          }
        }
        for (const meal of readable(mealList, 'meals', departureId, countryId)) {
          if (!meals.has(meal.externalId)) meals.set(meal.externalId, meal);
        }
        for (const hotel of readable(hotelList, 'hotels', departureId, countryId)) {
          if (!seenHotels.has(hotel.externalId) && !hotels.has(hotel.externalId)) {
            hotels.set(hotel.externalId, hotel);
          }
        }
      });
      written.resorts += await this.store.writeResorts(id, [...resorts.values()]);
      written.hotels += await this.store.writeHotels(id, [...hotels.values()]);
      for (const resortId of resorts.keys()) seenResorts.add(resortId);
      for (const hotelId of hotels.keys()) seenHotels.add(hotelId);
      this.logger.debug(
        {
          supplier: supplier.code,
          country: countryId,
          departures: departureIds.length,
          resorts: resorts.size,
          hotels: hotels.size,
        },
        'catalog country synced',
      );
      signal.throwIfAborted();
    }
    written.meals = await this.store.writeMeals(id, [...meals.values()]);

    const seen = {
      departures: departures.map((row) => row.externalId),
      countries: countries.map((row) => row.externalId),
      routes,
      resorts: [...seenResorts],
      meals: [...meals.keys()],
      hotels: [...seenHotels],
    };
    const counts: CatalogCounts = {
      departures: seen.departures.length,
      countries: seen.countries.length,
      routes: seen.routes.length,
      resorts: seen.resorts.length,
      meals: seen.meals.length,
      hotels: seen.hotels.length,
    };
    signal.throwIfAborted();
    const { deactivated, summary } = await this.store.finish(id, seen, {
      counts,
      skipped,
      heldBefore: {
        countries: previous?.held.countries ?? [],
        departures: previous?.held.departures ?? [],
      },
      ...(holdAll === undefined ? {} : { holdAll }),
    });
    if (
      summary.held.all ||
      summary.held.countries.length > 0 ||
      summary.held.departures.length > 0
    ) {
      this.logger.warn({ supplier: supplier.code, held: summary.held }, 'catalog shrink held');
    }
    return { counts, written, deactivated, skipped, held: summary.held };
  }
}

/** The first of each id, in order. */
function unique<T>(rows: readonly T[], key: (row: T) => string): T[] {
  const byKey = new Map<string, T>();
  for (const row of rows) if (!byKey.has(key(row))) byKey.set(key(row), row);
  return [...byKey.values()];
}

function failureOutcome(
  error: unknown,
  signal: AbortSignal | undefined,
): Exclude<CatalogSyncOutcome, 'ok'> {
  if (signal?.aborted) return 'interrupted';
  if (error instanceof SupplierError) return error.code;
  if (error instanceof CatalogSyncError) return error.outcome;
  return 'internal';
}

/**
 * The sentence the admin panel shows. A supplier error's message names the method, the code and
 * the supplier's words, never the request or the token; our own failure stays in the log, where
 * it is written whole.
 */
function failureText(error: unknown, outcome: CatalogSyncOutcome): string {
  if (outcome === 'interrupted') return 'the sync was stopped before it finished';
  if (error instanceof SupplierError || error instanceof CatalogSyncError) return error.message;
  return 'internal error; the worker log has the details';
}
```

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `pnpm test`

Expected: PASS. `Test Files  60 passed (60)` и `Tests  849 passed (849)`.

- [ ] **Step 5: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Tests  849 passed (849)`.

- [ ] **Step 6: Коммит**

```bash
git add apps/api/src/catalog apps/api/test
git commit -m "feat(catalog): sync a supplier's catalog country by country" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Run: `git status --short`

Expected: пустой вывод.

### Task 6: Задачи `catalog.sync` и ежедневное расписание

Очереди `catalog.sync` (одна задача на поставщика, срок три часа, пульс, редкие повторы) и `catalog.sync-all` с расписанием `0 22 * * *`; `TerminalJobError` и `JobRunner` с `perJobResults`: окончательный сбой — сразу в `dead-letter`; `CatalogJobs` — постановка синхронизации из кода, ежедневная постановка всем включённым и настроенным, обработчик с разделением сбоев; `CatalogModule` в web и worker.

**Files:**
- Create: `apps/api/src/queue/terminal-job-error.ts`
- Modify: `apps/api/src/worker/job-runner.ts` (весь файл: `perJobResults`, `TerminalJobError` → `deadletter`)
- Modify: `apps/api/src/queue/queues.ts` (весь файл: `catalogSyncQueue`, `catalogSyncAllQueue`, расписание)
- Test: `apps/api/src/queue/queues.spec.ts` (весь файл)
- Create: `apps/api/src/catalog/catalog-jobs.ts`
- Create: `apps/api/src/catalog/catalog.module.ts`
- Modify: `apps/api/src/web.module.ts`, `apps/api/src/worker/worker.module.ts` (весь файл каждый: `CatalogModule`, обработчики)
- Test: `apps/api/test/catalog-jobs.int-spec.ts`
- Test: `apps/api/test/worker-queue.int-spec.ts` (весь файл: очереди каталога в списке обработчиков, окончательный сбой уходит в `dead-letter`), `apps/api/test/cleanup.int-spec.ts` (весь файл: в реестре теперь два расписания)

**Interfaces:**
- Consumes (Task 5): `CatalogSync`, `isRetryableSyncFailure`; (Task 4): `CatalogStore`; (Task 2): `createBoss`; pg-boss 12.36: `work()` с `perJobResults: true` и `JobResult` (`status: 'deadletter'`), `heartbeatSeconds`, `supervise()`, `fetch()`, `unschedule()`; (часть 1): `SuppliersService` (`list`, `findById`, `adapterFor`), `SuppliersModule`; (этап 1): `defineQueue`, `QUEUE_DEFAULTS`, `APP_QUEUES`, `APP_SCHEDULES`, `QueueService.enqueue`, `jobHandler`, `appJobHandlers`.
- Produces: `TerminalJobError` (`reason`; бросивший его обработчик проваливает задачу без повторов, она — в `dead-letter`, строка `job failed` уровнем error с `terminal: true`); `CATALOG_SYNC_QUEUE` (`catalog.sync`), `CATALOG_SYNC_ALL_QUEUE` (`catalog.sync-all`), `CATALOG_SYNC_CRON` (`0 22 * * *`), `CATALOG_SYNC_EXPIRE_SECONDS` (10 800), `CATALOG_SYNC_HEARTBEAT_SECONDS` (60), `CatalogSyncJob` (`supplierId`), `catalogSyncQueue` (`exclusive`, `heartbeatSeconds` 60, `retryDelay` 300), `catalogSyncAllQueue`; `CatalogJobs` с `requestSync(supplierId) → string | null`, `requestAll() → CatalogSyncAllResult` (`queued`, `alreadyQueued`, `skipped` — коды), `runSync(job)`; строки журнала `catalog syncs requested`, `catalog sync skipped: no such supplier`, `catalog sync skipped: supplier not configured`, `catalog sync skipped: the adapter has no reference or hotels`; `CatalogModule` (экспортирует `CatalogJobs`) в `WebModule` и `WorkerModule`.

- [ ] **Step 1: Написать падающие тесты**

Замените содержимое `apps/api/src/queue/queues.spec.ts` целиком на:

```ts
import { describe, expect, it } from 'vitest';
import {
  APP_QUEUES,
  APP_SCHEDULES,
  CATALOG_SYNC_ALL_QUEUE,
  CATALOG_SYNC_CRON,
  CATALOG_SYNC_QUEUE,
  catalogSyncQueue,
  CLEANUP_QUEUE,
  DEAD_LETTER_QUEUE,
  defineQueue,
  QUEUE_DEFAULTS,
  queueByName,
} from './queues.js';

describe('queue registry', () => {
  it('names every queue once and routes failures to the dead-letter queue', () => {
    const names = APP_QUEUES.map((queue) => queue.name);

    expect(new Set(names).size).toBe(names.length);
    expect(names).toContain(DEAD_LETTER_QUEUE);
    expect(names).toContain(CLEANUP_QUEUE);
    expect(names).toContain(CATALOG_SYNC_QUEUE);
    expect(names).toContain(CATALOG_SYNC_ALL_QUEUE);
    for (const queue of APP_QUEUES) {
      if (queue.name === DEAD_LETTER_QUEUE) expect(queue.options.deadLetter).toBeUndefined();
      else expect(queue.options.deadLetter).toBe(DEAD_LETTER_QUEUE);
    }
  });

  it('retries a few times with growing delays and lets a stuck job expire', () => {
    expect(QUEUE_DEFAULTS).toEqual({
      retryLimit: 3,
      retryDelay: 5,
      retryBackoff: true,
      expireInSeconds: 300,
      deadLetter: DEAD_LETTER_QUEUE,
    });
  });

  it('finds a queue by name', () => {
    expect(queueByName(CLEANUP_QUEUE)?.name).toBe(CLEANUP_QUEUE);
    expect(queueByName('no.such.queue')).toBeUndefined();
  });

  it('defines a queue with the defaults unless told otherwise', () => {
    const plain = defineQueue<{ id: string }>('test.plain', {});
    const custom = defineQueue<{ id: string }>('test.custom', { retryLimit: 0 });

    expect(plain.options).toEqual(QUEUE_DEFAULTS);
    expect(custom.options).toEqual({ ...QUEUE_DEFAULTS, retryLimit: 0 });
  });

  it('runs one catalog sync per supplier at a time, up to three hours with a heartbeat, retrying slowly', () => {
    expect(catalogSyncQueue.options).toEqual({
      ...QUEUE_DEFAULTS,
      policy: 'exclusive',
      expireInSeconds: 3 * 60 * 60,
      heartbeatSeconds: 60,
      retryDelay: 300,
    });
  });

  it('syncs every catalog once a day, at night in Bishkek', () => {
    expect(APP_SCHEDULES).toContainEqual({
      queue: CATALOG_SYNC_ALL_QUEUE,
      cron: CATALOG_SYNC_CRON,
    });
    expect(CATALOG_SYNC_CRON).toBe('0 22 * * *');
  });
});
```

Создайте `apps/api/test/catalog-jobs.int-spec.ts`:

```ts
import type { INestApplicationContext } from '@nestjs/common';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { eq, inArray, sql } from 'drizzle-orm';
import type pg from 'pg';
import type { PgBoss } from 'pg-boss';
import { afterAll, afterEach, beforeAll, describe, expect, inject, it, vi } from 'vitest';
import { CatalogJobs } from '../src/catalog/catalog-jobs.js';
import { loadConfig } from '../src/config/config.js';
import { createDb, createPool, type Db } from '../src/db/client.js';
import { DATABASE, DATABASE_POOL } from '../src/db/database.module.js';
import { suppliers } from '../src/db/schema.js';
import { QUEUE, QueueService } from '../src/queue/queue.module.js';
import { createBoss } from '../src/queue/pg-boss.js';
import {
  CATALOG_SYNC_ALL_QUEUE,
  CATALOG_SYNC_CRON,
  CATALOG_SYNC_HEARTBEAT_SECONDS,
  CATALOG_SYNC_QUEUE,
  catalogSyncAllQueue,
  DEAD_LETTER_QUEUE,
} from '../src/queue/queues.js';
import { createWorkerApp } from '../src/worker/create-worker-app.js';
import { createTestApp } from './support/create-test-app.js';
import { FakeSamoServer } from './support/fake-samo-server.js';
import { createLogCapture } from './support/log-capture.js';
import { serveSyntheticCatalog } from './support/samo-catalog.js';

const TOKEN = 'fake-samo-token-catalog-jobs';
const SHAPE = { departures: 1, countries: 2, resortsPerCountry: 2, hotelsPerCountry: 5, meals: 2 };

/**
 * The worker with Kompas configured (on the fake SAMO server) and Crystal Bay not. The catalog of
 * Kompas and its sync state are cleared after the file: the database is shared by every file.
 */
describe('catalog sync jobs', () => {
  const capture = createLogCapture();
  let fake: FakeSamoServer;
  let app: INestApplicationContext;
  let boss: PgBoss;
  let db: Db;
  let jobs: CatalogJobs;
  let kompasId: string;
  let crystalBayId: string;
  let dailySchedule: { cron: string; timezone: string }[];

  beforeAll(async () => {
    fake = await FakeSamoServer.start(TOKEN);
    const config = loadConfig({
      NODE_ENV: 'test',
      LOG_LEVEL: 'debug',
      DATABASE_URL: inject('databaseUrl'),
      SUPPLIER_1_BASE_URL: fake.baseUrl,
      SUPPLIER_1_API_TOKEN: TOKEN,
    });
    app = await createWorkerApp(config, {
      logDestination: capture.destination,
      queuePollSeconds: 0.5,
    });
    boss = app.get<PgBoss>(QUEUE);
    db = app.get<Db>(DATABASE);
    jobs = app.get(CatalogJobs);
    // The worker wrote its schedules at start. The daily one is read here and then removed: a run
    // that crosses 22:00 UTC must not get a scheduled sync in the middle of these tests.
    dailySchedule = (
      await db.execute<{ cron: string; timezone: string }>(
        sql`SELECT cron, timezone FROM pgboss.schedule WHERE name = ${CATALOG_SYNC_ALL_QUEUE}`,
      )
    ).rows;
    await boss.unschedule(CATALOG_SYNC_ALL_QUEUE);
    const rows = await db.select().from(suppliers);
    kompasId = rows.find((row) => row.code === 'kompas')!.id;
    crystalBayId = rows.find((row) => row.code === 'crystalbay')!.id;
  });

  afterEach(async () => {
    fake.reset();
    // Jobs of one test must not be taken for the next one's (exclusive policy) or by later files.
    await db.execute(
      sql`DELETE FROM pgboss.job WHERE name IN ('catalog.sync', 'catalog.sync-all', 'dead-letter')`,
    );
    await db
      .update(suppliers)
      .set({ enabled: true })
      .where(inArray(suppliers.id, [kompasId, crystalBayId]));
  });

  afterAll(async () => {
    await app.close();
    await fake.close();
    const pool = createPool(
      loadConfig({ DATABASE_URL: inject('databaseUrl') }),
      'amin-test',
      () => undefined,
    );
    try {
      const cleanup = createDb(pool);
      for (const table of [
        'supplier_departures',
        'supplier_countries',
        'supplier_routes',
        'supplier_resorts',
        'supplier_meals',
        'supplier_hotels',
      ]) {
        await cleanup.execute(
          sql`DELETE FROM ${sql.identifier(table)} WHERE supplier_id = ${kompasId}`,
        );
      }
      await cleanup
        .update(suppliers)
        .set({
          lastSyncAt: null,
          lastSyncAttemptAt: null,
          lastSyncOutcome: null,
          lastSyncError: null,
          lastSyncCounts: null,
        })
        .where(eq(suppliers.id, kompasId));
    } finally {
      await pool.end();
    }
  });

  const job = async (id: string) => (await boss.findJobs(CATALOG_SYNC_QUEUE, { id }))[0];
  const waitForState = (id: string, state: string) =>
    vi.waitFor(
      async () => {
        expect((await job(id))?.state).toBe(state);
      },
      { timeout: 10_000, interval: 100 },
    );
  const kompas = async () =>
    (await db.select().from(suppliers).where(eq(suppliers.id, kompasId)))[0]!;

  it('runs a requested sync and records it on the supplier', async () => {
    serveSyntheticCatalog(fake, SHAPE);

    const id = await jobs.requestSync(kompasId);

    expect(id).toEqual(expect.any(String));
    await waitForState(id!, 'completed');
    expect(await kompas()).toMatchObject({
      lastSyncOutcome: 'ok',
      lastSyncCounts: { departures: 1, countries: 2, routes: 2, resorts: 4, meals: 2, hotels: 10 },
    });
  });

  it('keeps one sync per supplier queued or running: a second request gets null', async () => {
    serveSyntheticCatalog(fake, SHAPE);
    fake.reply('SearchTour_HOTELS', { delayMs: 1_000, json: { SearchTour_HOTELS: [] } });

    const first = await jobs.requestSync(kompasId);
    await waitForState(first!, 'active');
    const second = await jobs.requestSync(kompasId);
    const otherSupplier = await jobs.requestSync(crystalBayId);

    expect(second).toBeNull();
    expect(otherSupplier).toEqual(expect.any(String));
    await waitForState(first!, 'completed');
    expect(await jobs.requestSync(kompasId)).toEqual(expect.any(String));
  });

  it('fails a passing supplier failure so that pg-boss retries it', async () => {
    serveSyntheticCatalog(fake, SHAPE);
    fake.reply('SearchTour_HOTELS', { status: 503, raw: 'Service Unavailable' });

    const id = await jobs.requestSync(kompasId);

    // Waiting for its next attempt, 5–10 minutes away (retryCount counts the attempts claimed).
    await waitForState(id!, 'retry');
    expect(await job(id!)).toMatchObject({ retryLimit: 3 });
    expect(await kompas()).toMatchObject({ lastSyncOutcome: 'unavailable' });
    // The retry still holds the supplier's one place in the queue.
    expect(await jobs.requestSync(kompasId)).toBeNull();
  });

  it('sends a lasting supplier failure to the dead-letter queue at once, recorded on the supplier', async () => {
    serveSyntheticCatalog(fake, SHAPE);
    fake.reply('SearchTour_STATES', { samoError: 2104, message: 'bad tour group' });

    const id = await jobs.requestSync(kompasId);

    await waitForState(id!, 'failed');
    expect(await job(id!)).toMatchObject({ retryCount: 0 });
    const dead = await boss.findJobs(DEAD_LETTER_QUEUE);
    expect(dead.find((entry) => entry.sourceId === id)).toMatchObject({
      sourceName: CATALOG_SYNC_QUEUE,
      data: { supplierId: kompasId },
    });
    expect(await kompas()).toMatchObject({
      lastSyncOutcome: 'bad_request',
      lastSyncError:
        'supplier request SearchTour_STATES failed: bad_request (SAMO error 2104; HTTP 200; bad tour group)',
    });
    expect(
      capture.entries().filter((entry) => entry['msg'] === 'job failed' && entry['jobId'] === id),
    ).toEqual([expect.objectContaining({ level: 50, terminal: true })]);
    // The place in the queue is free again: an administrator can ask for a sync at once.
    expect(await jobs.requestSync(kompasId)).toEqual(expect.any(String));
  });

  it('skips a supplier whose variables are not set', async () => {
    const id = await jobs.requestSync(crystalBayId);

    await waitForState(id!, 'completed');
    expect(fake.requests).toEqual([]);
    expect(
      capture
        .entries()
        .filter((entry) => entry['msg'] === 'catalog sync skipped: supplier not configured'),
    ).toContainEqual(expect.objectContaining({ supplier: 'crystalbay' }));
  });

  it('asks daily for a sync of every supplier that is switched on and configured', async () => {
    serveSyntheticCatalog(fake, SHAPE);
    fake.reply('SearchTour_TOWNFROMS', { delayMs: 1_000 });

    expect(await jobs.requestAll()).toEqual({
      queued: ['kompas'],
      alreadyQueued: [],
      skipped: ['crystalbay'],
    });
    expect(await jobs.requestAll()).toEqual({
      queued: [],
      alreadyQueued: ['kompas'],
      skipped: ['crystalbay'],
    });

    await db.execute(sql`DELETE FROM pgboss.job WHERE name = 'catalog.sync'`);
    await db.update(suppliers).set({ enabled: false }).where(eq(suppliers.id, kompasId));
    expect(await jobs.requestAll()).toEqual({
      queued: [],
      alreadyQueued: [],
      skipped: ['kompas', 'crystalbay'],
    });
  });

  it('runs the daily job from its queue, on the schedule it writes', async () => {
    serveSyntheticCatalog(fake, SHAPE);

    await app.get(QueueService).enqueue(catalogSyncAllQueue, {});

    await vi.waitFor(
      async () => {
        const syncs = await boss.findJobs(CATALOG_SYNC_QUEUE);
        expect(syncs.map((sync) => sync.data)).toEqual([{ supplierId: kompasId }]);
      },
      { timeout: 10_000, interval: 100 },
    );
    expect(dailySchedule).toEqual([{ cron: CATALOG_SYNC_CRON, timezone: 'UTC' }]);
  });

  it('never writes the token into the log', () => {
    expect(capture.text()).not.toContain(TOKEN);
  });
});

describe('catalog sync from the web role', () => {
  let web: NestFastifyApplication;

  beforeAll(async () => {
    web = await createTestApp();
  });

  afterAll(async () => {
    await web.close();
  });

  it('can ask for a sync: the admin panel will (part 5)', async () => {
    const db = web.get<Db>(DATABASE);
    const [crystalBay] = await db.select().from(suppliers).where(eq(suppliers.code, 'crystalbay'));

    const id = await web.get(CatalogJobs).requestSync(crystalBay!.id);

    expect(id).toEqual(expect.any(String));
    await db.execute(sql`DELETE FROM pgboss.job WHERE name = 'catalog.sync'`);
  });

  it('retries a sync whose worker died once its heartbeat is missed, not after hours', async () => {
    const db = web.get<Db>(DATABASE);
    const [crystalBay] = await db.select().from(suppliers).where(eq(suppliers.code, 'crystalbay'));
    const id = await web.get(CatalogJobs).requestSync(crystalBay!.id);
    // A worker takes the job and is killed: no heartbeat follows. No worker runs in this test,
    // so a pg-boss of its own stands in for both the dead worker and the supervisor.
    const boss = createBoss({ pool: web.get<pg.Pool>(DATABASE_POOL), role: 'web' });
    try {
      const [taken] = await boss.fetch(CATALOG_SYNC_QUEUE);
      expect(taken).toMatchObject({ id, heartbeatSeconds: CATALOG_SYNC_HEARTBEAT_SECONDS });
      expect(await web.get(CatalogJobs).requestSync(crystalBay!.id)).toBeNull();

      // Ninety seconds without a heartbeat, and the supervisor's next pass is due.
      await db.execute(
        sql`UPDATE pgboss.job SET heartbeat_on = now() - interval '90 seconds' WHERE id = ${id}`,
      );
      await db.execute(
        sql`UPDATE pgboss.queue SET monitor_on = NULL, monitor_claim_on = NULL WHERE name = ${CATALOG_SYNC_QUEUE}`,
      );
      await boss.supervise(CATALOG_SYNC_QUEUE);

      // Failed for the missing heartbeat and back in line for a retry, not active for hours.
      const [job] = await boss.findJobs(CATALOG_SYNC_QUEUE, { id: id! });
      expect(job).toMatchObject({
        state: 'retry',
        output: { value: { message: 'job heartbeat timeout' } },
      });
    } finally {
      await db.execute(sql`DELETE FROM pgboss.job WHERE name = 'catalog.sync'`);
    }
  });
});
```

Kompas в тесте настроен и смотрит на тестовый сервер, у Crystal Bay переменных нет. Ежедневное расписание, которое worker записал при старте, тест читает и сразу снимает: прогон в 22:00 UTC иначе получил бы посреди тестов запланированную синхронизацию. После каждого теста задачи `catalog.sync`, `catalog.sync-all` и `dead-letter` удаляются (иначе политика `exclusive` отказала бы следующему тесту, а worker других файлов взял бы их), после файла — каталог и состояние синхронизации Kompas. Тест пульса обходится без worker: свой pg-boss берёт задачу (`fetch`) и «умирает», затем тот же pg-boss проходит как супервизор (`supervise`); задача после этого — в `retry`, то есть повторится через 5–10 минут.

Замените содержимое `apps/api/test/worker-queue.int-spec.ts` целиком на:

```ts
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import type { INestApplicationContext } from '@nestjs/common';
import type { PgBoss } from 'pg-boss';
import { afterAll, beforeAll, describe, expect, inject, it, vi } from 'vitest';
import { loadConfig } from '../src/config/config.js';
import { QUEUE, QueueService } from '../src/queue/queue.module.js';
import { DEAD_LETTER_QUEUE, defineQueue } from '../src/queue/queues.js';
import { TerminalJobError } from '../src/queue/terminal-job-error.js';
import { createWorkerApp } from '../src/worker/create-worker-app.js';
import { type JobHandler, jobHandler } from '../src/worker/job-runner.js';
import { createLogCapture } from './support/log-capture.js';

const HEARTBEAT_MS = 50;
const POLL_SECONDS = 0.5;

/** Queues that exist only in this test file. */
const echo = defineQueue<{ secret: string }>('test.echo', { retryLimit: 0 });
const flaky = defineQueue<{ attempt: string }>('test.flaky', { retryLimit: 1, retryDelay: 0 });
const slow = defineQueue<{ ms: number }>('test.slow', { retryLimit: 0 });
const lasting = defineQueue<{ attempt: string }>('test.lasting', { retryLimit: 3, retryDelay: 0 });

describe('worker role with the queue', () => {
  const capture = createLogCapture();
  const seen: string[] = [];
  let slowFinished = false;
  let app: INestApplicationContext;
  let boss: PgBoss;
  let queue: QueueService;
  let heartbeatFile: string;
  let closed = false;

  const handlers: JobHandler[] = [
    jobHandler(echo, (job) => {
      seen.push(job.data.secret);
      return Promise.resolve();
    }),
    jobHandler(flaky, () => Promise.reject(new Error('flaky failure'))),
    jobHandler(lasting, () =>
      Promise.reject(new TerminalJobError(new Error('the token was refused'))),
    ),
    jobHandler(slow, async (job) => {
      await sleep(job.data.ms);
      slowFinished = true;
    }),
  ];

  beforeAll(async () => {
    heartbeatFile = join(await mkdtemp(join(tmpdir(), 'amin-heartbeat-')), 'alive');
    const config = {
      ...loadConfig({
        NODE_ENV: 'test',
        LOG_LEVEL: 'debug',
        DATABASE_URL: inject('databaseUrl'),
        WORKER_HEARTBEAT_FILE: heartbeatFile,
      }),
      WORKER_HEARTBEAT_MS: HEARTBEAT_MS,
    };
    app = await createWorkerApp(config, {
      logDestination: capture.destination,
      extraJobHandlers: handlers,
      queuePollSeconds: POLL_SECONDS,
    });
    boss = app.get<PgBoss>(QUEUE);
    queue = app.get(QueueService);
    for (const definition of [echo, flaky, slow, lasting]) {
      await boss.createQueue(definition.name, definition.options);
    }
  });

  afterAll(async () => {
    if (!closed) await app.close();
    await rm(dirname(heartbeatFile), { recursive: true, force: true });
  });

  const entries = (msg: string) => capture.entries().filter((entry) => entry['msg'] === msg);

  it('starts the queue after the database and announces the handlers', () => {
    const messages = capture.entries().map((entry) => entry['msg']);

    expect(messages.indexOf('queue started')).toBeGreaterThan(-1);
    const registered = entries('job handlers registered');
    expect(registered).toHaveLength(1);
    expect(registered[0]).toMatchObject({ level: 30, context: 'JobRunner' });
    expect((registered[0]!['queues'] as string[]).sort()).toEqual(
      [
        'catalog.sync',
        'catalog.sync-all',
        'cleanup.run',
        echo.name,
        flaky.name,
        slow.name,
        lasting.name,
      ].sort(),
    );
  });

  it('runs a job and logs its outcome without its data', async () => {
    const id = await queue.enqueue(echo, { secret: 'payload-must-not-be-logged' });

    await vi.waitFor(() => expect(seen).toContain('payload-must-not-be-logged'), {
      timeout: 5_000,
    });

    const completed = entries('job completed').filter((entry) => entry['jobId'] === id);
    expect(completed).toHaveLength(1);
    expect(completed[0]).toMatchObject({ level: 30, context: 'JobRunner', queue: echo.name });
    expect(typeof completed[0]!['ms']).toBe('number');
    expect(capture.text()).not.toContain('payload-must-not-be-logged');
  });

  it('retries a failing job and then moves it to the dead-letter queue', async () => {
    const id = await queue.enqueue(flaky, { attempt: 'x' });

    await vi.waitFor(
      async () => {
        const dead = await boss.findJobs<{ attempt: string }>(DEAD_LETTER_QUEUE);
        expect(dead.some((job) => job.sourceId === id)).toBe(true);
      },
      { timeout: 15_000, interval: 200 },
    );

    const [original] = await boss.findJobs(flaky.name, { id: id! });
    expect(original).toMatchObject({ state: 'failed', retryCount: flaky.options.retryLimit });
    const failures = entries('job failed').filter((entry) => entry['jobId'] === id);
    expect(failures).toHaveLength(flaky.options.retryLimit! + 1);
    expect(failures[0]).toMatchObject({ level: 40, attempt: 1, attempts: 2, queue: flaky.name });
    expect(failures[0]!['err']).toMatchObject({ message: 'flaky failure' });
    // The last attempt is an error: nothing will retry this job on its own.
    expect(failures[1]).toMatchObject({ level: 50, attempt: 2, attempts: 2 });
  });

  it('sends a job that fails for good to the dead-letter queue at once, without its retries', async () => {
    const id = await queue.enqueue(lasting, { attempt: 'x' });

    await vi.waitFor(
      async () => {
        const dead = await boss.findJobs<{ attempt: string }>(DEAD_LETTER_QUEUE);
        expect(dead.find((job) => job.sourceId === id)).toMatchObject({
          sourceName: lasting.name,
          data: { attempt: 'x' },
        });
      },
      { timeout: 10_000, interval: 200 },
    );

    const [original] = await boss.findJobs(lasting.name, { id: id! });
    expect(original).toMatchObject({ state: 'failed', retryCount: 0 });
    const failures = entries('job failed').filter((entry) => entry['jobId'] === id);
    expect(failures).toHaveLength(1);
    expect(failures[0]).toMatchObject({ level: 50, terminal: true, attempt: 1, attempts: 4 });
    expect(failures[0]!['err']).toMatchObject({ message: 'the token was refused' });
  });

  it('writes the heartbeat file on every beat', async () => {
    await vi.waitFor(async () => {
      const written = await readFile(heartbeatFile, 'utf8');
      expect(written).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    });
  });

  it('stops the queue after the running job and before the pool closes', async () => {
    await queue.enqueue(slow, { ms: 1_500 });
    await vi.waitFor(
      async () => {
        const [job] = await boss.findJobs(slow.name);
        expect(job?.state).toBe('active');
      },
      { timeout: 5_000, interval: 100 },
    );

    const started = performance.now();
    await app.close();
    closed = true;

    expect(slowFinished).toBe(true);
    expect(performance.now() - started).toBeGreaterThan(500);
    const messages = capture.entries().map((entry) => entry['msg']);
    const queueStopped = messages.indexOf('queue stopped');
    const poolClosed = messages.indexOf('database pool closed');
    expect(queueStopped).toBeGreaterThan(-1);
    expect(poolClosed).toBeGreaterThan(queueStopped);
    expect(messages.indexOf('worker stopped')).toBeLessThan(poolClosed);
  });
});
```

Замените содержимое `apps/api/test/cleanup.int-spec.ts` целиком на:

```ts
import { randomBytes } from 'node:crypto';
import type { INestApplicationContext } from '@nestjs/common';
import { eq, inArray } from 'drizzle-orm';
import type { PgBoss } from 'pg-boss';
import { afterAll, beforeAll, describe, expect, inject, it, vi } from 'vitest';
import { LOGIN_WINDOW_MS } from '../src/auth/login-attempts.service.js';
import { hashPassword } from '../src/auth/password.js';
import { SESSION_ABSOLUTE_MS, SESSION_IDLE_MS } from '../src/auth/sessions.service.js';
import { loadConfig } from '../src/config/config.js';
import type { Db } from '../src/db/client.js';
import { DATABASE } from '../src/db/database.module.js';
import { loginAttempts, managers, managerSessions } from '../src/db/schema.js';
import { QUEUE, QueueService } from '../src/queue/queue.module.js';
import { APP_SCHEDULES, CLEANUP_CRON, CLEANUP_QUEUE, cleanupQueue } from '../src/queue/queues.js';
import { CleanupService } from '../src/worker/cleanup.service.js';
import { createWorkerApp } from '../src/worker/create-worker-app.js';
import { createLogCapture } from './support/log-capture.js';

const MINUTE_MS = 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const runId = randomBytes(3).toString('hex');
const email = (tag: string): string => `cleanup-${runId}-${tag}@example.com`;

describe('cleanup job', () => {
  const capture = createLogCapture();
  let app: INestApplicationContext;
  let db: Db;
  let boss: PgBoss;
  let cleanup: CleanupService;

  beforeAll(async () => {
    const config = loadConfig({
      NODE_ENV: 'test',
      LOG_LEVEL: 'info',
      DATABASE_URL: inject('databaseUrl'),
    });
    app = await createWorkerApp(config, {
      logDestination: capture.destination,
      queuePollSeconds: 0.5,
    });
    db = app.get<Db>(DATABASE);
    boss = app.get<PgBoss>(QUEUE);
    cleanup = app.get(CleanupService);
  });

  afterAll(async () => {
    await app.close();
  });

  const seedManager = async (tag: string, active = true): Promise<string> => {
    const [manager] = await db
      .insert(managers)
      .values({
        email: email(tag),
        name: tag,
        passwordHash: await hashPassword('irrelevant-password-1'),
        role: 'manager',
        active,
      })
      .returning({ id: managers.id });
    return manager!.id;
  };
  const seedSession = async (
    managerId: string,
    fields: { expiresAt: Date; createdAt?: Date },
  ): Promise<string> => {
    const [session] = await db
      .insert(managerSessions)
      .values({
        managerId,
        tokenHash: randomBytes(32).toString('hex'),
        expiresAt: fields.expiresAt,
        ...(fields.createdAt === undefined ? {} : { createdAt: fields.createdAt }),
      })
      .returning({ id: managerSessions.id });
    return session!.id;
  };

  it('removes old login attempts and expired, overaged or orphaned sessions, and keeps the rest', async () => {
    const now = new Date();
    const activeManager = await seedManager('active');
    const inactiveManager = await seedManager('inactive', false);
    await db.insert(loginAttempts).values([
      {
        email: email('old'),
        ip: '192.0.2.1',
        succeeded: false,
        createdAt: new Date(now.getTime() - LOGIN_WINDOW_MS - MINUTE_MS),
      },
      {
        email: email('fresh'),
        ip: '192.0.2.2',
        succeeded: false,
        createdAt: new Date(now.getTime() - MINUTE_MS),
      },
    ]);
    const expired = await seedSession(activeManager, {
      expiresAt: new Date(now.getTime() - MINUTE_MS),
    });
    const overaged = await seedSession(activeManager, {
      expiresAt: new Date(now.getTime() + DAY_MS),
      createdAt: new Date(now.getTime() - SESSION_ABSOLUTE_MS - DAY_MS),
    });
    const orphaned = await seedSession(inactiveManager, {
      expiresAt: new Date(now.getTime() + DAY_MS),
    });
    const kept = await seedSession(activeManager, {
      expiresAt: new Date(now.getTime() + SESSION_IDLE_MS),
    });

    // The persisted `*/15` schedule may run a cleanup between seeding and this call, so the
    // returned counts are not asserted: the rows below are what the test checks.
    await cleanup.run(now);

    const attempts = await db
      .select({ email: loginAttempts.email })
      .from(loginAttempts)
      .where(inArray(loginAttempts.email, [email('old'), email('fresh')]));
    expect(attempts.map((row) => row.email)).toEqual([email('fresh')]);
    const sessions = await db
      .select({ id: managerSessions.id })
      .from(managerSessions)
      .where(inArray(managerSessions.id, [expired, overaged, orphaned, kept]));
    expect(sessions.map((row) => row.id)).toEqual([kept]);
    const done = capture.entries().filter((entry) => entry['msg'] === 'cleanup done');
    expect(done.length).toBeGreaterThanOrEqual(1);
    expect(done.at(-1)).toMatchObject({ level: 30, context: 'CleanupService' });
    expect(typeof done.at(-1)!['loginAttempts']).toBe('number');
    expect(typeof done.at(-1)!['sessions']).toBe('number');
  });

  it('is registered as a scheduled job of the queue', async () => {
    const schedules = await boss.getSchedules(CLEANUP_QUEUE);

    expect(schedules).toHaveLength(1);
    expect(schedules[0]).toMatchObject({
      name: CLEANUP_QUEUE,
      cron: CLEANUP_CRON,
      timezone: 'UTC',
    });
    expect(APP_SCHEDULES).toContainEqual({ queue: CLEANUP_QUEUE, cron: CLEANUP_CRON });
    const ensured = capture.entries().filter((entry) => entry['msg'] === 'schedules ensured');
    expect(ensured).toHaveLength(1);
  });

  it('runs through the queue like any other job', async () => {
    const id = await app.get(QueueService).enqueue(cleanupQueue, {});

    await vi.waitFor(
      () => {
        const completed = capture
          .entries()
          .filter((entry) => entry['msg'] === 'job completed' && entry['jobId'] === id);
        expect(completed).toHaveLength(1);
        expect(completed[0]).toMatchObject({ queue: CLEANUP_QUEUE });
      },
      { timeout: 5_000, interval: 100 },
    );
    const [job] = await boss.findJobs(CLEANUP_QUEUE, { id: id! });
    expect(job?.state).toBe('completed');
    const inactive = await db
      .select()
      .from(managers)
      .where(eq(managers.email, email('inactive')));
    expect(inactive).toHaveLength(1);
  });
});
```

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `pnpm test`

Expected: FAIL. Два файла не загружаются: `Error: Cannot find module '../src/catalog/catalog-jobs.js' imported from …/apps/api/test/catalog-jobs.int-spec.ts` и `Error: Cannot find module '../src/queue/terminal-job-error.js' imported from …/apps/api/test/worker-queue.int-spec.ts`; в `queues.spec.ts` падают три теста (`AssertionError: expected [ 'dead-letter', 'cleanup.run' ] to include undefined`, `TypeError: Cannot read properties of undefined (reading 'options')`, `expected [ { queue: 'cleanup.run', …(1) } ] to deep equally contain { queue: undefined, cron: undefined }`). Строки `Test Files  3 failed | 58 passed (61)` и `Tests  3 failed | 843 passed (846)`.

- [ ] **Step 3: Окончательные сбои, очереди, задачи и модуль**

Создайте `apps/api/src/queue/terminal-job-error.ts`:

```ts
/**
 * A failure no retry can fix (a refused token, a request the other side rejects): thrown by a
 * handler, it fails the job at once — whatever retries are left — and moves it to the dead-letter
 * queue, where an administrator sees it and can send it back (`redrive`) once the cause is fixed.
 * Its message is the cause's, which ends up in the job's output: it must hold no secrets.
 */
export class TerminalJobError extends Error {
  override readonly name = 'TerminalJobError';

  constructor(readonly reason: Error) {
    super(reason.message);
  }
}
```

Замените содержимое `apps/api/src/worker/job-runner.ts` целиком на:

```ts
import { Inject, Injectable, type OnApplicationBootstrap } from '@nestjs/common';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import type { Job, JobResult, JobWithMetadata, PgBoss } from 'pg-boss';
import type { AppConfig } from '../config/config.js';
import { InjectConfig } from '../config/config.module.js';
import { QUEUE } from '../queue/queue.module.js';
import { APP_SCHEDULES, type QueueDefinition } from '../queue/queues.js';
import { TerminalJobError } from '../queue/terminal-job-error.js';

/**
 * The code behind one queue: receives one job at a time; throwing fails the attempt (a
 * TerminalJobError fails the job for good and dead-letters it). A job that runs longer than its
 * queue's `expireInSeconds` is failed and retried while this call may still be running: long work
 * checks `job.signal` (aborted at that moment) and stops. Every handler must be idempotent — a
 * retry, or a job that outlived the worker's shutdown, runs it again.
 */
export interface JobHandler<TData extends object = object> {
  queue: QueueDefinition<TData>;
  // A method, not a function-typed property: a handler of a specific data type must be
  // assignable to the list of handlers of any data type.
  handle(job: Job<TData>): Promise<void>;
}

/** Pairs a queue with its code, keeping the job data typed as the queue declares it. */
export function jobHandler<TData extends object>(
  queue: QueueDefinition<TData>,
  handle: (job: Job<TData>) => Promise<void>,
): JobHandler<TData> {
  return { queue, handle };
}

/** The handlers this worker process runs: the application's, plus a test's own. */
export const JOB_HANDLERS = Symbol('JOB_HANDLERS');
export const JOB_RUNNER_OPTIONS = Symbol('JOB_RUNNER_OPTIONS');

/**
 * What `work()` gets. The literal `true`s give the handler `JobWithMetadata` and make it answer one
 * `JobResult` per job, which is how a job goes to the dead-letter queue without its retries.
 */
interface JobRunnerWorkOptions {
  pollingIntervalSeconds: number;
  localConcurrency: number;
  includeMetadata: true;
  perJobResults: true;
}

export interface JobRunnerOptions {
  /** Between polls of an idle queue, in seconds. Tests shorten it. */
  queuePollSeconds: number;
}

/**
 * Registers every handler with the boss once the queue has started (QueueModule is global, and
 * NestJS bootstraps global modules before the others, in their `imports` order), then the
 * recurring schedules. Logs each job's outcome with its id, queue and attempt — never its data,
 * which may hold personal information.
 *
 * In a release check (`AMIN_RELEASE_CHECK=1`, the candidate worker of `deploy.sh`) it does
 * neither: the running release keeps doing the work and keeps its schedules, and the candidate
 * only proves that it starts, reaches the database and starts its queue.
 */
@Injectable()
export class JobRunner implements OnApplicationBootstrap {
  constructor(
    @Inject(QUEUE) private readonly boss: PgBoss,
    @Inject(JOB_HANDLERS) private readonly handlers: readonly JobHandler[],
    @Inject(JOB_RUNNER_OPTIONS) private readonly options: JobRunnerOptions,
    @InjectConfig() private readonly config: AppConfig,
    @InjectPinoLogger(JobRunner.name) private readonly logger: PinoLogger,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    if (this.config.AMIN_RELEASE_CHECK) {
      this.logger.info(
        { queues: this.handlers.map((handler) => handler.queue.name) },
        'release check: no jobs taken and no schedules written',
      );
      return;
    }
    for (const handler of this.handlers) {
      await this.boss.work<object, void, JobRunnerWorkOptions>(
        handler.queue.name,
        {
          pollingIntervalSeconds: this.options.queuePollSeconds,
          localConcurrency: 1,
          // The job's own retry limit (copied when it was sent), not the registry's current one.
          includeMetadata: true,
          perJobResults: true,
        },
        async (jobs: JobWithMetadata[]) => {
          const results: JobResult[] = [];
          for (const job of jobs) results.push(await this.run(handler, job));
          return results;
        },
      );
    }
    this.logger.info(
      { queues: this.handlers.map((handler) => handler.queue.name) },
      'job handlers registered',
    );
    // An upsert in pg-boss's schedule table: the last worker to start writes it. A schedule removed
    // from APP_SCHEDULES stays in the table until someone calls `unschedule`.
    for (const schedule of APP_SCHEDULES) {
      await this.boss.schedule(schedule.queue, schedule.cron, null, { tz: 'UTC' });
    }
    this.logger.info({ schedules: APP_SCHEDULES.map((s) => s.queue) }, 'schedules ensured');
  }

  /**
   * Runs one job and says how it ended: completed, or (TerminalJobError) dead-lettered at once.
   * Any other error is thrown on, and pg-boss fails the attempt and retries it while it can.
   */
  private async run(handler: JobHandler, job: JobWithMetadata): Promise<JobResult> {
    const started = performance.now();
    // How many times pg-boss will run this job at most: the first run plus the retries.
    const attempts = job.retryLimit + 1;
    const attempt = job.retryCount + 1;
    const fields = { queue: job.name, jobId: job.id, attempt, attempts };
    try {
      await handler.handle(job);
      this.logger.info({ ...fields, ms: Math.round(performance.now() - started) }, 'job completed');
      return { id: job.id, status: 'completed' };
    } catch (error) {
      const ms = Math.round(performance.now() - started);
      if (error instanceof TerminalJobError) {
        // Nothing will retry it: it is an error, and it waits in the dead-letter queue.
        this.logger.error({ ...fields, err: error.reason, ms, terminal: true }, 'job failed');
        return {
          id: job.id,
          status: 'deadletter',
          output: { name: error.reason.name, message: error.message },
        };
      }
      // The last attempt is an error: nothing will retry this job on its own (it goes to the
      // dead-letter queue). Earlier attempts are warnings: pg-boss retries them.
      const line = { ...fields, err: error, ms };
      if (attempt >= attempts) this.logger.error(line, 'job failed');
      else this.logger.warn(line, 'job failed');
      throw error;
    }
  }
}
```

Замените содержимое `apps/api/src/queue/queues.ts` целиком на:

```ts
import type { Queue } from 'pg-boss';

/** Options of a queue as `createQueue`/`updateQueue` take them: everything but the name. */
export type QueueSettings = Omit<Queue, 'name'>;

/**
 * A job that fails after all its retries is copied here, with the name of the queue it came from
 * (`sourceName`) and the error (`sourceOutput`). The admin panel shows this queue (part 6) and a
 * fixed job can be sent back with `redrive`.
 */
export const DEAD_LETTER_QUEUE = 'dead-letter';
/**
 * How long a job stays in the dead-letter queue. Nothing ever works that queue, so its jobs stay
 * `created` and pg-boss deletes them once `retentionSeconds` has passed (default 14 days, too
 * short to notice a failure over a holiday). `deleteAfterSeconds` applies to completed jobs only.
 */
export const DEAD_LETTER_RETENTION_SECONDS = 365 * 24 * 60 * 60;
/** Removes expired sessions and old login attempts; scheduled by the worker. */
export const CLEANUP_QUEUE = 'cleanup.run';
/** Every 15 minutes, UTC: as often as the login window, so the attempts table stays small. */
export const CLEANUP_CRON = '*/15 * * * *';

/**
 * What every application queue gets unless it says otherwise: three retries with growing,
 * randomised delays (5–10 s, 10–20 s, 20–40 s), a job that runs longer than five minutes is taken
 * back and retried, and whatever still fails lands in the dead-letter queue.
 */
export const QUEUE_DEFAULTS = {
  retryLimit: 3,
  retryDelay: 5,
  retryBackoff: true,
  expireInSeconds: 300,
  deadLetter: DEAD_LETTER_QUEUE,
} as const satisfies QueueSettings;

/**
 * A queue and the shape of its job data. `TData` is never stored at runtime: it is what
 * `QueueService.enqueue` and the worker's handler agree on at compile time.
 */
export interface QueueDefinition<TData extends object = object> {
  name: string;
  options: QueueSettings;
  /** Phantom marker for `TData`; always undefined. */
  readonly data?: TData;
}

/** Declares a queue with the defaults, overridden by whatever `options` names. */
export function defineQueue<TData extends object>(
  name: string,
  options: QueueSettings,
): QueueDefinition<TData> {
  return { name, options: { ...QUEUE_DEFAULTS, ...options } };
}

/** The cleanup job carries no data. */
export const cleanupQueue = defineQueue<Record<string, never>>(CLEANUP_QUEUE, {});

/** Syncs one supplier's catalog (spec, section 10): daily and when an administrator asks. */
export const CATALOG_SYNC_QUEUE = 'catalog.sync';
/** Daily: puts a `catalog.sync` job in the queue for every enabled, configured supplier. */
export const CATALOG_SYNC_ALL_QUEUE = 'catalog.sync-all';
/**
 * 22:00 UTC: 04:00 in Bishkek, 01:00 in Moscow — the night of the managers and of the suppliers'
 * own load. Spec, section 5: once a day.
 */
export const CATALOG_SYNC_CRON = '0 22 * * *';
/**
 * The longest a sync may run before pg-boss takes it back and retries it. A sync is about
 * 1 + D + 3·R requests (D departure cities, R routes), two at a time; it stops at the first request
 * that runs out of time, so this bounds a slow but healthy sync. A large supplier — 10 departure
 * cities selling 40 countries each — makes 1 211 requests: 20–30 minutes at the usual 2–3 s, about
 * 70 minutes if each hotel directory takes 15 s and the rest 3 s. Three hours leave a margin of
 * 2.5; a dead worker does not hold the supplier that long, because the job's heartbeat
 * (CATALOG_SYNC_HEARTBEAT_SECONDS) gives it away sooner.
 */
export const CATALOG_SYNC_EXPIRE_SECONDS = 3 * 60 * 60;
/**
 * The worker running a sync confirms it every 30 s (half of this); a job not confirmed for a
 * minute — its worker killed, out of memory, cut off from the database — is failed by the
 * supervisor and retried, instead of holding the supplier's one place in the queue for hours.
 */
export const CATALOG_SYNC_HEARTBEAT_SECONDS = 60;

export interface CatalogSyncJob {
  supplierId: string;
}

/**
 * One job per supplier at a time: the policy `exclusive` with the supplier's id as the
 * `singletonKey` refuses a second job while one is queued, waiting for its retry or running (a
 * second request then gets `null` from `enqueue`), and syncs of different suppliers are
 * independent. Retries are for passing failures (a lasting one goes to the dead-letter queue at
 * once, see CatalogJobs): three, 5–10, 10–20 and 20–40 minutes apart, so a supplier down for a
 * while is not hammered.
 */
export const catalogSyncQueue = defineQueue<CatalogSyncJob>(CATALOG_SYNC_QUEUE, {
  policy: 'exclusive',
  expireInSeconds: CATALOG_SYNC_EXPIRE_SECONDS,
  heartbeatSeconds: CATALOG_SYNC_HEARTBEAT_SECONDS,
  retryDelay: 300,
});

/** The daily job carries no data; it only enqueues, so the defaults fit it. */
export const catalogSyncAllQueue = defineQueue<Record<string, never>>(CATALOG_SYNC_ALL_QUEUE, {});

/**
 * Every queue the application uses, created by the migration step (`dist/migrate.js`) so that
 * neither role depends on the other having started first. A new queue is added here and nowhere
 * else; the next deployment creates it.
 */
export const APP_QUEUES: readonly QueueDefinition[] = [
  // Failed jobs are kept for inspection, never retried on their own and never dead-lettered again.
  // It comes first: every other queue names it as its dead-letter queue (a foreign key).
  {
    name: DEAD_LETTER_QUEUE,
    options: { retryLimit: 0, retentionSeconds: DEAD_LETTER_RETENTION_SECONDS },
  },
  cleanupQueue,
  catalogSyncQueue,
  catalogSyncAllQueue,
];

export interface ScheduleDefinition {
  queue: string;
  /** Cron expression, evaluated in UTC. */
  cron: string;
}

/**
 * Recurring jobs. The worker writes them into pg-boss's schedule table at start (an upsert, so
 * every worker may do it); pg-boss then creates a job per occurrence.
 */
export const APP_SCHEDULES: readonly ScheduleDefinition[] = [
  { queue: CLEANUP_QUEUE, cron: CLEANUP_CRON },
  { queue: CATALOG_SYNC_ALL_QUEUE, cron: CATALOG_SYNC_CRON },
];

export function queueByName(name: string): QueueDefinition | undefined {
  return APP_QUEUES.find((queue) => queue.name === name);
}
```

Создайте `apps/api/src/catalog/catalog-jobs.ts`:

```ts
import { Injectable } from '@nestjs/common';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import type { Job } from 'pg-boss';
import { QueueService } from '../queue/queue.module.js';
import { type CatalogSyncJob, catalogSyncQueue } from '../queue/queues.js';
import { TerminalJobError } from '../queue/terminal-job-error.js';
import { SuppliersService } from '../suppliers/suppliers.service.js';
import { CatalogSync, isRetryableSyncFailure } from './catalog-sync.js';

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
 * The catalog sync as queue work: asking for a sync (the daily job here, the admin panel's button
 * in part 5) and running one (the `catalog.sync` handler of the worker).
 */
@Injectable()
export class CatalogJobs {
  constructor(
    private readonly queue: QueueService,
    private readonly suppliers: SuppliersService,
    private readonly sync: CatalogSync,
    @InjectPinoLogger(CatalogJobs.name) private readonly logger: PinoLogger,
  ) {}

  /**
   * Puts a sync of the supplier in the queue. Returns the job's id, or null when a sync of this
   * supplier is already queued, waiting for a retry or running: that one will do.
   */
  requestSync(supplierId: string): Promise<string | null> {
    return this.queue.enqueue(catalogSyncQueue, { supplierId }, { singletonKey: supplierId });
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
   * our database) fails the attempt, and pg-boss retries it; a lasting one (refused token, a
   * request or an answer we get wrong) goes to the dead-letter queue at once (TerminalJobError):
   * retrying would only spend the supplier's requests, and an administrator has to act. Either
   * way the failure is recorded on the supplier first.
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
    try {
      await this.sync.sync(supplier, adapter, job.signal);
    } catch (error) {
      if (job.signal.aborted || isRetryableSyncFailure(error) || !(error instanceof Error)) {
        throw error;
      }
      throw new TerminalJobError(error);
    }
  }
}
```

Создайте `apps/api/src/catalog/catalog.module.ts`:

```ts
import { Module } from '@nestjs/common';
import { SuppliersModule } from '../suppliers/suppliers.module.js';
import { CatalogJobs } from './catalog-jobs.js';
import { CatalogStore } from './catalog-store.js';
import { CatalogSync } from './catalog-sync.js';

/**
 * The suppliers' catalogs: the sync (worker) and the request for one (web: the admin panel's
 * button in part 5; worker: the daily job). Reading the catalog for search comes with part 4.
 */
@Module({
  imports: [SuppliersModule],
  providers: [CatalogStore, CatalogSync, CatalogJobs],
  exports: [CatalogJobs],
})
export class CatalogModule {}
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
        AuthModule,
        ManagersModule,
        SuppliersModule,
        CatalogModule,
      ],
      controllers: [HealthController],
      providers: [ReadinessService, { provide: APP_FILTER, useClass: AllExceptionsFilter }],
    };
  }
}
```

Замените содержимое `apps/api/src/worker/worker.module.ts` целиком на:

```ts
import { type DynamicModule, Module } from '@nestjs/common';
import type { DestinationStream } from 'pino';
import { CatalogJobs } from '../catalog/catalog-jobs.js';
import { CatalogModule } from '../catalog/catalog.module.js';
import type { AppConfig } from '../config/config.js';
import { ConfigModule } from '../config/config.module.js';
import { DatabaseModule } from '../db/database.module.js';
import { loggerModule } from '../logging/logger.js';
import { QUEUE_POLL_SECONDS } from '../queue/pg-boss.js';
import { QueueModule } from '../queue/queue.module.js';
import { catalogSyncAllQueue, catalogSyncQueue, cleanupQueue } from '../queue/queues.js';
import { SuppliersModule } from '../suppliers/suppliers.module.js';
import { CleanupService } from './cleanup.service.js';
import { HeartbeatService } from './heartbeat.service.js';
import {
  JOB_HANDLERS,
  JOB_RUNNER_OPTIONS,
  type JobHandler,
  jobHandler,
  JobRunner,
} from './job-runner.js';

export interface WorkerModuleOptions {
  /** Where log lines are written. Omit for stdout; integration tests pass an in-memory stream. */
  logDestination?: DestinationStream;
  /** Handlers a test adds to the application's own. */
  extraJobHandlers?: readonly JobHandler[];
  /** Between polls of an idle queue, in seconds; tests shorten it. */
  queuePollSeconds?: number;
}

/** The handlers every worker runs. Later parts add theirs here. */
function appJobHandlers(cleanup: CleanupService, catalog: CatalogJobs): JobHandler[] {
  return [
    jobHandler(cleanupQueue, async () => {
      await cleanup.run();
    }),
    jobHandler(catalogSyncQueue, (job) => catalog.runSync(job)),
    jobHandler(catalogSyncAllQueue, async () => {
      await catalog.requestAll();
    }),
  ];
}

/** Root module of the worker role: background jobs. No controllers, no HTTP. */
@Module({})
export class WorkerModule {
  static forRoot(config: AppConfig, options: WorkerModuleOptions = {}): DynamicModule {
    return {
      module: WorkerModule,
      imports: [
        ConfigModule.forRoot(config),
        loggerModule(config, options.logDestination),
        // QueueModule must stay after DatabaseModule, so it shuts down before the pool closes.
        DatabaseModule.forRoot('amin-worker'),
        QueueModule.forRoot('worker'),
        SuppliersModule,
        CatalogModule,
      ],
      providers: [
        HeartbeatService,
        CleanupService,
        {
          provide: JOB_HANDLERS,
          inject: [CleanupService, CatalogJobs],
          useFactory: (cleanup: CleanupService, catalog: CatalogJobs): JobHandler[] => [
            ...appJobHandlers(cleanup, catalog),
            ...(options.extraJobHandlers ?? []),
          ],
        },
        {
          provide: JOB_RUNNER_OPTIONS,
          useValue: { queuePollSeconds: options.queuePollSeconds ?? QUEUE_POLL_SECONDS },
        },
        JobRunner,
      ],
    };
  }
}
```

Новые очереди создаёт шаг миграции (`ensureQueues` по `APP_QUEUES`); тестовый прогон делает это в `global-setup.ts`, на сервере — `deploy.sh` перед пробным запуском.

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `pnpm test`

Expected: PASS. `Test Files  61 passed (61)` и `Tests  862 passed (862)`.

- [ ] **Step 5: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Tests  862 passed (862)`.

- [ ] **Step 6: Коммит**

```bash
git add apps/api/src apps/api/test
git commit -m "feat(catalog): the catalog.sync job, daily and on request" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Run: `git status --short`

Expected: пустой вывод.

### Task 7: Объём каталога и описание

Тест синхронизации большого поставщика (3 города × 10 стран × 2 000 отелей) через тестовый сервер: обход страна за страной, пачки, время и память в пределах, повторная синхронизация ничего не переписывает. Разделы README о каталоге, очереди, адаптере и выкладке.

**Files:**
- Test: `apps/api/test/catalog-volume.int-spec.ts`
- Modify: `README.md` (весь файл: раздел «Каталог поставщиков», задачи очереди и `TerminalJobError`, адаптер SAMO, пробный worker в `deploy.sh` и ручной откат)

**Interfaces:**
- Consumes (Task 5): `CatalogSync`, `serveSyntheticCatalog`; (Task 4): `CatalogStore`, `CATALOG_WRITE_BATCH`, `recordStatements`.
- Produces: ничего нового в коде.

- [ ] **Step 1: Написать тест объёма**

Создайте `apps/api/test/catalog-volume.int-spec.ts`:

```ts
import { eq, sql } from 'drizzle-orm';
import type pg from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { CATALOG_WRITE_BATCH, CatalogStore } from '../src/catalog/catalog-store.js';
import { CatalogSync, type CatalogSyncTarget } from '../src/catalog/catalog-sync.js';
import { loadConfig } from '../src/config/config.js';
import { Secret } from '../src/config/secret.js';
import { createDb, createPool, type Db } from '../src/db/client.js';
import { suppliers } from '../src/db/schema.js';
import { SamoAdapter } from '../src/suppliers/samo/samo-adapter.js';
import { SamoTransport, type SupplierLogger } from '../src/suppliers/samo/samo-transport.js';
import type { SupplierHotel } from '../src/suppliers/travel-supplier.js';
import { FakeSamoServer } from './support/fake-samo-server.js';
import { serveSyntheticCatalog } from './support/samo-catalog.js';
import { recordStatements, type StatementLog } from './support/statement-counter.js';

const TOKEN = 'fake-samo-token-volume';
const silent: SupplierLogger = { debug: () => undefined, warn: () => undefined };
const quiet = { debug: () => undefined, info: () => undefined, warn: () => undefined };

/** A large supplier: 3 departure cities × 10 countries × 2 000 hotels (60 000 hotel rows read). */
const SHAPE = {
  departures: 3,
  countries: 10,
  resortsPerCountry: 40,
  hotelsPerCountry: 2_000,
  meals: 8,
};
const HOTELS = SHAPE.countries * SHAPE.hotelsPerCountry;

/** Generous bounds for a laptop or a CI runner; the plan records the measured values. */
const FIRST_SYNC_LIMIT_MS = 60_000;
const SECOND_SYNC_LIMIT_MS = 30_000;
const HEAP_GROWTH_LIMIT_BYTES = 256 * 1024 * 1024;

/** The catalog store, noting for each hotel write how many hotel lists had been asked for. */
class WatchedStore extends CatalogStore {
  readonly hotelWrites: { rows: number; hotelRequests: number }[] = [];

  constructor(
    db: Db,
    pool: pg.Pool,
    private readonly fake: FakeSamoServer,
  ) {
    super(db, pool);
  }

  override writeHotels(supplierId: string, rows: readonly SupplierHotel[]): Promise<number> {
    this.hotelWrites.push({
      rows: rows.length,
      hotelRequests: this.fake.requests.filter((request) => request.action === 'SearchTour_HOTELS')
        .length,
    });
    return super.writeHotels(supplierId, rows);
  }
}

describe('catalog sync of a large supplier', () => {
  let fake: FakeSamoServer;
  let pool: pg.Pool;
  let db: Db;
  let log: StatementLog;
  let store: WatchedStore;
  let sync: CatalogSync;
  let adapter: SamoAdapter;
  let supplier: CatalogSyncTarget;

  beforeAll(async () => {
    fake = await FakeSamoServer.start(TOKEN);
    serveSyntheticCatalog(fake, SHAPE);
    adapter = new SamoAdapter(
      new SamoTransport({
        supplierCode: 'test-volume',
        credentials: { baseUrl: fake.baseUrl, token: new Secret(TOKEN) },
        logger: silent,
      }),
    );
    pool = createPool(
      loadConfig({ DATABASE_URL: inject('databaseUrl') }),
      'amin-test',
      () => undefined,
    );
    log = recordStatements(pool);
    db = createDb(pool);
    store = new WatchedStore(db, pool, fake);
    sync = new CatalogSync(store, quiet);
    const [row] = await db
      .insert(suppliers)
      .values({ code: 'test-volume', name: 'Test Volume', adapter: 'samo', envIndex: 9 })
      .returning();
    supplier = { id: row!.id, code: row!.code };
  });

  afterAll(async () => {
    await db.delete(suppliers).where(eq(suppliers.code, 'test-volume'));
    await fake.close();
    await pool.end();
  });

  const hotelVersions = async () =>
    (
      await db.execute<{ xmin: string }>(
        sql`SELECT xmin::text AS xmin FROM supplier_hotels WHERE supplier_id = ${supplier.id} ORDER BY id`,
      )
    ).rows.map((row) => row.xmin);

  it('reads it country by country, in batches, within the time and memory bounds', async () => {
    const heapBefore = process.memoryUsage().heapUsed;
    let heapPeak = heapBefore;
    const sampler = setInterval(() => {
      heapPeak = Math.max(heapPeak, process.memoryUsage().heapUsed);
    }, 10);
    const started = performance.now();
    let result;
    try {
      result = await sync.sync(supplier, adapter);
    } finally {
      clearInterval(sampler);
    }
    const ms = performance.now() - started;

    expect(result.counts).toEqual({
      departures: 3,
      countries: 10,
      routes: 30,
      resorts: 400,
      meals: 8,
      hotels: HOTELS,
    });
    expect(result.written.hotels).toBe(HOTELS);
    // Country by country: the hotels of a country are written before the next country is asked
    // for, so at most one country's answers (3 × 2 000 hotels) are held at a time.
    expect(store.hotelWrites).toEqual(
      Array.from({ length: SHAPE.countries }, (_, index) => ({
        rows: SHAPE.hotelsPerCountry,
        hotelRequests: SHAPE.departures * (index + 1),
      })),
    );
    // Batches: 2 000 hotels of a country are two INSERTs, never one per row.
    const hotelInserts = log.statements.filter((statement) =>
      statement.startsWith('insert into "supplier_hotels"'),
    );
    expect(hotelInserts).toHaveLength(
      SHAPE.countries * Math.ceil(SHAPE.hotelsPerCountry / CATALOG_WRITE_BATCH),
    );
    expect(log.statements.length).toBeLessThan(150);
    expect(ms).toBeLessThan(FIRST_SYNC_LIMIT_MS);
    expect(heapPeak - heapBefore).toBeLessThan(HEAP_GROWTH_LIMIT_BYTES);
    console.info(
      `catalog volume, first sync: ${Math.round(ms)} ms, ${log.statements.length} statements, heap +${Math.round((heapPeak - heapBefore) / 1024 / 1024)} MiB`,
    );
  }, 120_000);

  it('rewrites nothing on a second sync of the same catalog', async () => {
    const before = await hotelVersions();
    log.reset();
    const started = performance.now();

    const result = await sync.sync(supplier, adapter);

    const ms = performance.now() - started;
    expect(result.written).toEqual({
      departures: 0,
      countries: 0,
      routes: 0,
      resorts: 0,
      meals: 0,
      hotels: 0,
    });
    expect(result.deactivated.hotels).toBe(0);
    expect(await hotelVersions()).toEqual(before);
    expect(ms).toBeLessThan(SECOND_SYNC_LIMIT_MS);
    console.info(
      `catalog volume, second sync: ${Math.round(ms)} ms, ${log.statements.length} statements`,
    );
  }, 120_000);
});
```

Тест не падает «до реализации» — реализация уже есть с задачи 5; он фиксирует границы, которые следующая правка не должна нарушить: в памяти одна страна (запись отелей страны k происходит, когда запрошено ровно 3·(k+1) списков отелей), 20 `INSERT` отелей, меньше 150 операторов SQL на всю синхронизацию, первая синхронизация быстрее 60 с, повторная быстрее 30 с и без переписанных строк, рост кучи меньше 256 МиБ. Строки `catalog volume, …` в выводе — замер (числа в таблице решений).

Чтобы убедиться, что тест ловит нарушение, временно удалите в `apps/api/src/catalog/catalog-store.ts` строку `setWhere: sql\`ROW(${current}) IS DISTINCT FROM ROW(${proposed})\`,` и запустите `pnpm --filter @amin/api exec vitest run test/catalog-volume.int-spec.ts`: падает `rewrites nothing on a second sync of the same catalog` (`AssertionError: expected { departures: 3, countries: 10, …(4) } to deeply equal { departures: +0, countries: +0, …(4) }`). Верните строку (`git diff apps/api/src` — пустой вывод).

- [ ] **Step 2: Убедиться, что тест проходит**

Run: `pnpm --filter @amin/api exec vitest run test/catalog-volume.int-spec.ts --silent=false`

Expected: PASS, `Tests  2 passed (2)`; строки `catalog volume, first sync: … ms, 46 statements, heap +… MiB` и `catalog volume, second sync: … ms, 46 statements` (миллисекунды и мебибайты зависят от машины; при проверке плана — 1 595 мс, 110 МиБ и 1 354 мс).

- [ ] **Step 3: Описание**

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
- Правила: действует только работающий администратор, и это проверяется заново внутри транзакции под общей блокировкой (`pg_advisory_xact_lock`), а не только при входе запроса: администратор, которого только что понизили или отключили, не завершит уже отправленный запрос (403 `FORBIDDEN`). Свою роль изменить и себя отключить нельзя (403 `CANNOT_CHANGE_OWN_ACCESS`; id сравниваются без учёта регистра), свой пароль меняется в «Сменить пароль», а не сбросом (403 `CANNOT_RESET_OWN_PASSWORD`). Вместе эти правила гарантируют, что работающий администратор есть всегда: действует только он сам, а себя он понизить не может; два администратора, одновременно понижающие друг друга, выполняются по очереди, и второй получает отказ. Почта уникальна без учёта регистра (409 `MANAGER_EMAIL_TAKEN`), неизвестный id — 404 `MANAGER_NOT_FOUND`, id не в формате UUID — 400.
- В журнал пишутся `manager created`, `manager updated` (с перечнем изменённых полей и числом завершённых сессий), `manager password reset` и отказы `manager change refused` (с действием и причиной) — с идентификаторами администратора (`actorId`) и учётной записи (`managerId`); ни почта, ни пароль туда не попадают.

## Очередь задач

- Очередь — [pg-boss](https://pgboss.io) 12 в той же базе, схема `pgboss`. Схему ставит миграция `0003_pgboss.sql` — вывод `getConstructionPlans('pgboss')` без собственной обёртки `BEGIN … COMMIT` (её `COMMIT` завершил бы транзакцию мигратора на середине); файл создаёт `pgbossInstallSql()` из `apps/api/src/queue/pgboss-sql.ts`, руками он не правится, тест сверяет их. Очереди из реестра `apps/api/src/queue/queues.ts` создаёт и обновляет шаг миграции `dist/migrate.js` (`pnpm db:migrate`, `pnpm dev`): ни один процесс не зависит от того, какой стартовал первым. При обновлении pg-boss нужна новая custom-миграция из `getMigrationPlans()`, пропущенная через ту же `withoutTransaction()`, и новое значение `PGBOSS_SCHEMA_VERSION` — иначе worker не стартует.
- Обработчик, который бросает `TerminalJobError` (`apps/api/src/queue/terminal-job-error.ts`), проваливает задачу сразу, без оставшихся повторов, и отправляет её в `dead-letter` (`work()` с `perJobResults`).
- Новая очередь объявляется в реестре через `defineQueue<Данные>(имя, параметры)`; по умолчанию три повтора с растущей случайной задержкой (5–10 с, 10–20 с, 20–40 с), задача дольше пяти минут отзывается и повторяется, исчерпавшая повторы — копируется в очередь `dead-letter` с именем исходной очереди и ошибкой и хранится там год (`DEAD_LETTER_RETENTION_SECONDS`; в админке её покажет раздел «Ошибки» с первой части этапа 2; вернуть в работу — `redrive`). `policy` и `partition` очереди задаются только при создании: изменить их — значит завести очередь под новым именем. Повторяющиеся задачи — в `APP_SCHEDULES` (cron в UTC); расписание записывает worker при старте.
- Web только ставит задачи: `QueueService.enqueue(очередь, данные, { tx })` — с `tx` задача пишется в той же транзакции, что и данные (откат убирает обе); pg-boss в web не стартует и соединений своих не открывает, поэтому web поднимается и при недоступной базе.
- Worker выполняет задачи: обработчик — `jobHandler(очередь, async (job) => …)` в списке, который возвращает `appJobHandlers()` (`apps/api/src/worker/worker.module.ts`); исключение из обработчика проваливает попытку. Задача дольше `expireInSeconds` проваливается и повторяется, пока обработчик может ещё работать: долгая работа проверяет `job.signal` и прекращается. В журнале — `job completed` / `job failed` с очередью, идентификатором задачи и номером попытки, данные задачи в журнал не пишутся. Строку `job failed` пишет только исключение из обработчика (последняя такая неудача — уровнем error); попытка, которую pg-boss провалил сам (по `expireInSeconds` или при остановке worker), получает `job failed`, только если обработчик после отмены `job.signal` бросил исключение; если он вернулся обычным образом, в журнале будет `job completed`, хотя попытка уже провалена. При остановке worker сначала ждёт текущую задачу (до 15 с, `QUEUE_STOP_TIMEOUT_MS`), потом закрывает пул; задача, не успевшая за этот срок, проваливается как попытка (`pg-boss shut down while active`): повторится, если повторы остались, иначе уйдёт в `dead-letter` — поэтому задачи идемпотентны (спецификация, раздел 10).
- Задача `cleanup.run` раз в 15 минут удаляет попытки входа старше 15 минут и сессии — истёкшие, старше 90 дней или деактивированных менеджеров.
- Задача `catalog.sync` обновляет каталог одного поставщика (раздел «Каталог поставщиков»); `catalog.sync-all` раз в сутки (22:00 UTC — 04:00 в Бишкеке) ставит её каждому включённому и настроенному поставщику.
- Признак жизни worker: при заданном `WORKER_HEARTBEAT_FILE` старт и каждый такт перезаписывают файл текущим временем; проверка состояния контейнера (часть 7) смотрит на время изменения файла (не на содержимое). Файл подтверждает, что процесс жив, но не что база отвечает. Если worker не может стартовать (база недоступна, схема pg-boss другой версии), он пишет строку `worker failed to start` и завершается с кодом 1.

## Поставщики

- Записи поставщиков — в таблице `suppliers`; их создают миграции (`0005_suppliers_seed.sql`: `kompas` — Kompas, `crystalbay` — Crystal Bay), админка поставщиков не создаёт. Адреса и токена в базе нет: поставщик с номером `N` (колонка `env_index`) берёт их из переменных `SUPPLIER_<N>_BASE_URL` и `SUPPLIER_<N>_API_TOKEN`. Заданы обе — поставщик настроен; обе не заданы или пусты — не настроен, запросов к нему нет. Адрес — `https://` (`http://` только для `localhost`, `127.0.0.1`, `[::1]` — например `http://[::1]:8080`: токен идёт в строке запроса). Одна переменная без другой, адрес не https или с логином, строкой запроса, якорем, адрес, оканчивающийся на `/export/default.php` (его добавляет клиент: нужен адрес установки), токен с пробелом — процесс не стартует и называет переменную, не печатая значения; если в старом `.env` остался адрес с пустым токеном, закомментируйте адрес. Токен, в котором есть что-то кроме букв, цифр, `-`, `_` и `.`, пишите в одинарных кавычках (`SUPPLIER_1_API_TOKEN='a$b&c'`): `deploy.sh` исполняет `/opt/amin/.env` как bash, а Compose подставляет `$` в значениях. Токен с одинарной кавычкой `'` так не записать (Compose и bash читают её по-разному) — такой токен не поддерживается, попросите у поставщика другой. При `pnpm dev` с заданными переменными процессы держат настоящие токены в памяти. `SUPPLIER_<N>_XMLGATE_TOKEN` не читается: XML Gate не используется. На сервере переменные `SUPPLIER_1_*` и `SUPPLIER_2_*` из `/opt/amin/.env` получают web и worker (и их пробный запуск при выкладке), шаг миграций — нет.
- `SuppliersService` (в web и в worker): поставщики с состоянием (`configured` — переменные заданы, `enabled` — включён администратором), поиск по id и коду, адаптер настроенного поставщика (`adapterFor`; один на поставщика и процесс). Адаптер SAMO (`apps/api/src/suppliers/samo/`) умеет справочники: `listDepartures()` (`SearchTour_TOWNFROMS`), `listCountries(город)` (`SearchTour_STATES`), `listResorts`, `listMeals`, `listHotels` (город, страна; `SearchTour_TOWNS`, `SearchTour_MEALS`, `SearchTour_HOTELS` — SAMO отдаёт их только для пары город вылета и страна); название — русское `nameAlt`, если оно есть, иначе `name`; «ничего не найдено» (`no_results`) — пустой список; курорты, питание и отели приходят с числом пропущенных строк. Поиск и перепроверку добавит часть 4, описание отеля — часть, где впервые показывается карточка отеля.
- Запрос к поставщику — GET `{адрес}/export/default.php?samo_action=api&version=1.0&oauth_token=…&type=json&action=…`: таймаут 15 с (ожидание своей очереди входит в него), ответ не больше 32 МиБ, не больше двух запросов к поставщику одновременно в процессе (остальные ждут по порядку), перенаправления не выполняются. Ответ проверяется схемой: обязательны только используемые поля. Любой сбой, кроме отмены вызывающим (тогда вызов отклоняется причиной его сигнала), — `SupplierError` с кодом из общего набора спецификации (`auth`, `timeout`, `bad_request`, `narrow_range`, `no_results`, `unavailable`, `unknown`), номером ошибки SAMO и HTTP-статусом, если они есть, и коротким пояснением без токена; адреса запроса, тела ответа и исходной ошибки в нём нет. В журнале — одна строка на запрос (`supplier request` уровнем debug, `supplier request failed` уровнем warn, `supplier request cancelled` уровнем debug, когда вызывающий отменил запрос): поставщик, метод, имена параметров (без значений), время и исход.
- Тесты запросов ходят к тестовому серверу SAMO (`apps/api/test/support/fake-samo-server.ts`): он отвечает образцами из `apps/api/test/fixtures/samo/` (производными от примеров документации; часть 7 заменит их обезличенными живыми ответами) или ответом, который задал тест. Живые API поставщиков тесты не вызывают.

## Каталог поставщиков

- У каждого поставщика свой каталог: `supplier_departures` (города вылета), `supplier_countries`, `supplier_routes` (какие страны продаются из какого города), `supplier_resorts`, `supplier_meals` (группы питания — их id принимает фильтр поиска), `supplier_hotels` (курорт, категория как у поставщика и её id, группы категорий для фильтра звёзд, координаты). Ключ строки — поставщик и id у поставщика (`external_id`). `name` — русское название, если поставщик его даёт, `latin_name` — латинское. Строки не удаляются: то, чего поставщик больше не отдаёт, получает `active = false` после первой полной синхронизации без него и включается обратно, если появится снова.
- Синхронизация (`CatalogSync`, worker): города вылета → страны каждого города → по каждой стране курорты, питание и отели всех городов, откуда она продаётся. Одновременно не больше двух запросов к поставщику; в памяти — ответы одной страны (одинаковые курорты и отели разных городов пишутся один раз); запись — пачками по 1000 строк, меняются только строки, данные которых изменились (повтор неизменного каталога ничего не пишет). Неактивными строки становятся только в конце полностью успешной синхронизации; сбой посередине оставляет прежний каталог рабочим. Слишком резкое сокращение откладывается на одну синхронизацию: если страна, которую поставщик ещё продаёт, теряет больше чем max(20, 30 % активных) своих курортов или отелей, они остаются активными; если городов вылета или стран стало меньше половины прежнего, активным остаётся весь каталог. Следующая синхронизация, увидевшая то же самое, принимает это как настоящее. Ответ без единого города вылета считается сбоем (повторяется): каталог не стирается. Города вылета и страны читаются строго (плохая строка — сбой); курорты, питание и отели — построчно: строка без нужного поля пропускается и считается (в журнале — `catalog rows skipped` с путями полей, без значений), больше 1 % строк ответа (не меньше одной, не больше 50) — сбой `unknown`. Неверный формат необязательного поля (категория, координаты, группы категорий) читается как отсутствие поля. Отель или курорт, который поставщик показывает под двумя странами, остаётся под первой.
- Состояние — в `suppliers`: `last_sync_at` (время последней успешной), `last_sync_attempt_at`, `last_sync_outcome` (`ok`, код ошибки поставщика, `internal` — сбой у нас, `interrupted` — задачу остановили), `last_sync_error` (короткий текст без токена и адреса; при `ok` — что удержано от отключения), `last_sync_counts` (сколько чего увидела последняя успешная, сколько строк пропущено и что удержано). Колонки синхронизации не двигают `updated_at` поставщика: он меняется только от его собственных полей.
- Очередь: одна задача на поставщика в очереди или в работе (`exclusive` с id поставщика как `singletonKey`); повторная просьба, пока она есть, получает `null` от `CatalogJobs.requestSync(id)` — этот метод вызовет кнопка раздела «Поставщики» (часть 5). Задача живёт до трёх часов (`expireInSeconds`) и подтверждает работу каждые 30 с (`heartbeatSeconds: 60`): задачу убитого worker супервизор проваливает через минуту-две без пульса, и она уходит в обычный повтор (через 5–10 минут) вместо того, чтобы держать поставщика часами; до повтора место поставщика в очереди занято. `timeout`, `unavailable`, сбои у нас и пустой список городов повторяются (три раза, через 5–10, 10–20, 20–40 минут); `auth`, `bad_request`, `unknown` — нет: задача сразу уходит в `dead-letter` (строка `job failed` уровнем error с `terminal: true`), ошибка записана у поставщика, вернуть задачу после исправления — `redrive`. Справочник отелей страны ждёт ответа до 60 с, остальные запросы — 15 с. Выключенный администратором поставщик по расписанию не обновляется, по просьбе — да; ненастроенный пропускается.

## Админка

- `apps/admin` — одностраничное приложение на React 19 и Mantine 9. Все тексты интерфейса — в `apps/admin/src/i18n/ru.ts`; второй язык добавляется вторым файлом с теми же ключами. Клиент API (`src/api/client.ts`) ходит на `/api` того же сайта с cookie сессии и любую неудачу превращает в `ApiRequestError` с `code` — в том числе ответ не в формате API (страница прокси, обрыв связи), поэтому страницы обрабатывают один тип ошибки. Ответ 401 на любой запрос — сессия кончилась: админка забывает менеджера и показывает форму входа, а после входа возвращает на ту же страницу. Ответ 403 `PASSWORD_CHANGE_REQUIRED` или `FORBIDDEN` заставляет заново спросить сервер о менеджере (и перейти к смене пароля или показать «Нет доступа»); разделы только для администратора скрыты из меню остальных и открываются им страницей «Нет доступа». Выход считается выполненным, только когда сервер его подтвердил: при сбое сеанс остаётся открытым, и админка говорит об этом.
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

- [ ] **Step 4: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Test Files  62 passed (62)` и `Tests  864 passed (864)`.

- [ ] **Step 5: Коммит**

```bash
git add README.md apps/api/test
git commit -m "feat(catalog): a volume test of the sync and the catalog in the README" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Run: `git status --short`

Expected: пустой вывод.
